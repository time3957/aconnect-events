const assert = require('node:assert/strict');
const { projectReleaseForViewer, validateReleasePayload } = require('../backend/src/models/schemas');

const templates = new Map([
  ['krathong_test', { id: 'krathong_test', type: 'KRATHONG', isActive: true }],
  ['lantern_test', { id: 'lantern_test', type: 'LANTERN', isActive: true }],
]);
const base = { type: 'KRATHONG', templateId: 'krathong_test', wishText: 'ขอให้มีความสุข', nickname: 'ผู้ทดสอบ' };
const validate = (employeeId, include = true, fields = {}) => validateReleasePayload({
  ...base, ...fields, ...(include ? { employeeId } : {}),
}, templates);

assert.equal(validate(undefined, false).valid, true, 'employee ID is optional');
assert.equal(validate(undefined, false).sanitized.employeeId, null, 'omitted employee ID normalizes to null');
assert.equal(validate(' 0012345 ').sanitized.employeeId, '0012345', 'leading zeroes are preserved after trimming');
assert.equal(validate('  EMP-ก/42  ').sanitized.employeeId, 'EMP-ก/42', 'letters and punctuation remain strings');
assert.equal(validate('').sanitized.employeeId, null);
assert.equal(validate('x'.repeat(51)).valid, false, 'IDs longer than 50 characters are rejected');
assert.equal(validate(12345).valid, false, 'numeric JSON values are rejected rather than coerced');
assert.equal(validate('AB\n12').valid, false, 'control characters are rejected');
assert.equal(validate('A123', true, { type: 'LANTERN', templateId: 'lantern_test' }).valid, true);

const release = {
  id: 'rel_schema_test', guestId: 'gst_schema_test_123456', visibility: 'PUBLIC',
  moderationStatus: 'APPROVED', nickname: 'Test', wishText: 'Wish', type: 'KRATHONG',
  employeeId: '0012345', avatarConsent: false,
};
for (const [viewer, isAdmin] of [[null, false], ['gst_other_123456', false], [release.guestId, false], [null, true]]) {
  const projection = projectReleaseForViewer(release, viewer, isAdmin);
  assert.equal(Object.hasOwn(projection, 'employeeId'), false, 'guest and general Admin projections never expose employee ID');
}
console.log('PASS optional Employee ID validation and guest projection privacy');
