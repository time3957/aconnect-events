const assert = require('node:assert/strict');
const {
  parseParticipationFilters,
  buildSummaryPipeline,
  buildParticipantPipeline,
  csvCell,
  formatBkkDate,
  guestReference,
} = require('../backend/src/services/participationReportService');

const parsed = parseParticipationFilters(new URLSearchParams(
  'from=2026-11-06&to=2026-11-06&type=KRATHONG&privacy=PRIVATE&moderation=APPROVED&employeeId=0012&nickname=Alice&testData=exclude&page=2&pageSize=25',
), 'festival-1', '2026-11-01T00:00:00.000Z', new Date('2026-11-06T02:00:00.000Z'));
assert.deepEqual(parsed.filter.createdAt, { $gte: '2026-11-05T17:00:00.000Z', $lt: '2026-11-06T17:00:00.000Z' });
assert.equal(parsed.filter.festivalId, 'festival-1');
assert.equal(parsed.filter.type, 'KRATHONG');
assert.equal(parsed.filter.visibility, 'PRIVATE');
assert.equal(parsed.filter.moderationStatus, 'APPROVED');
assert.equal(parsed.page, 2);
assert.equal(parsed.pageSize, 25);
assert.deepEqual(parsed.filter.testRunId.$in, [null, '']);
assert.match(parsed.filter.employeeId.$regex, /0012/);
assert.match(parsed.filter.nickname.$regex, /Alice/);
assert.throws(() => parseParticipationFilters(new URLSearchParams('from=2026-02-30'), 'festival-1', null, new Date()), /วันที่/);
assert.throws(() => parseParticipationFilters(new URLSearchParams('type=OTHER'), 'festival-1', null, new Date()), /ตัวกรอง/);
const futureEvent = parseParticipationFilters(new URLSearchParams(), 'festival-1', '2027-01-01T00:00:00.000Z', new Date('2026-11-06T02:00:00.000Z'));
assert.equal(futureEvent.from, '2026-11-01', 'future festival dates use the current Bangkok month as a usable default');

const summary = buildSummaryPipeline(parsed.filter);
assert.equal(summary[0].$match, parsed.filter);
assert.ok(summary[1].$facet.distinctGuests);
assert.ok(summary[1].$facet.distinctEmployeeIds);
assert.ok(summary[1].$facet.byVisibility);
assert.ok(summary[1].$facet.byModerationStatus);
const guestGroups = buildParticipantPipeline(parsed.filter, 'guest', 2, 25, false);
const employeeGroups = buildParticipantPipeline(parsed.filter, 'employee', 1, 25, true);
assert.equal(guestGroups.find((stage) => stage.$group).$group._id, '$guestId');
assert.equal(employeeGroups.find((stage) => stage.$group).$group._id, '$_reportEmployeeId');
assert.ok(employeeGroups.some((stage) => stage.$facet && stage.$facet.total));
assert.ok(!buildParticipantPipeline(parsed.filter, 'employee', 1, 25, false).some((stage) => stage.$facet));

assert.equal(csvCell('0012345', true), `"'0012345"`);
assert.equal(csvCell('  =1+1 '), `"'  =1+1 "`);
assert.equal(csvCell('Thai, "quote"\nnext'), '"Thai, ""quote""\nnext"');
assert.equal(formatBkkDate('2026-11-06T12:30:00.000Z'), '2026-11-06 19:30:00');
const ref = guestReference('gst_internal_private_123', 'unit-test-secret');
assert.match(ref, /^guest-[a-f0-9]{16}$/);
assert.ok(!ref.includes('gst_internal_private_123'));
assert.notEqual(ref, guestReference('gst_internal_private_123', 'another-secret'));
console.log('PASS participation report filters, aggregation, pseudonyms and CSV safety');
