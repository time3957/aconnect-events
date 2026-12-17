const crypto = require('crypto');
const { isChristmas, FESTIVAL_IDS, festivalFilter } = require('./eventContextService');

const TYPES = new Set(['KRATHONG', 'LANTERN']);
const CHRISTMAS_TYPES = new Set(['ORNAMENT', 'FIREWORK']);
const VISIBILITIES = new Set(['PUBLIC', 'AVATAR_ONLY', 'ANONYMOUS', 'PRIVATE']);
const MODERATION = new Set(['APPROVED', 'PENDING', 'HIDDEN', 'DELETED']);
const DAY_MS = 24 * 60 * 60 * 1000;

function bangkokDate(value) {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return new Date(date.getTime() + 7 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

function validDateOnly(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value || '')) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function parseEnum(query, name, valid) {
  const value = (query.get(name) || '').trim().toUpperCase();
  if (value && !valid.has(value)) throw new Error('ตัวกรองรายงานไม่ถูกต้อง');
  return value || null;
}

function parseInteger(value, fallback, max) {
  if (!value) return fallback;
  if (!/^\d+$/.test(value)) throw new Error('ค่าหน้า/จำนวนรายการไม่ถูกต้อง');
  return Math.min(max, Math.max(1, Number(value)));
}

function parseParticipationFilters(query, festivalId, festivalStartAt, now = new Date()) {
  const currentDay = bangkokDate(now);
  const festivalDay = festivalStartAt ? bangkokDate(festivalStartAt) : null;
  const defaultFrom = festivalDay && festivalDay <= currentDay ? festivalDay : `${currentDay.slice(0, 8)}01`;
  const from = query.get('from') || defaultFrom;
  const to = query.get('to') || currentDay;
  if (!validDateOnly(from) || !validDateOnly(to) || from > to) throw new Error('วันที่รายงานไม่ถูกต้อง');
  const christmas = isChristmas(festivalId);
  const type = parseEnum(query, 'type', christmas ? CHRISTMAS_TYPES : TYPES);
  const privacy = parseEnum(query, 'privacy', VISIBILITIES);
  const moderation = parseEnum(query, 'moderation', MODERATION);
  const testData = query.get('testData') || 'all';
  if (!['all', 'exclude', 'only'].includes(testData)) throw new Error('ตัวกรองข้อมูลทดสอบไม่ถูกต้อง');

  const fromTime = new Date(`${from}T00:00:00.000+07:00`);
  const toExclusive = new Date(`${to}T00:00:00.000+07:00`).getTime() + DAY_MS;
  const filter = {
    ...festivalFilter(festivalId),
    createdAt: { $gte: fromTime.toISOString(), $lt: new Date(toExclusive).toISOString() },
  };
  if (type) filter.type = type;
  else if (christmas) filter.type = { $in: [...CHRISTMAS_TYPES] };
  if (privacy) filter.visibility = privacy;
  if (moderation) filter.moderationStatus = moderation;
  for (const [param, field] of [['employeeId', 'employeeId'], ['nickname', 'nickname']]) {
    const value = (query.get(param) || '').trim().slice(0, 80);
    if (value) filter[field] = { $regex: escapeRegex(value), $options: 'i' };
  }
  if (christmas && query.get('hasEmployeeId') === 'true') {
    filter.employeeId = { ...filter.employeeId, $type:'string', $not:/^\s*$/ };
  }
  if (testData === 'exclude') filter.testRunId = { $in: [null, ''] };
  if (testData === 'only') filter.testRunId = { $type: 'string', $ne: '' };

  return {
    filter,
    from,
    to,
    type,
    privacy,
    moderation,
    testData,
    page: parseInteger(query.get('page'), 1, 1_000_000),
    pageSize: parseInteger(query.get('pageSize'), 25, 100),
  };
}

function buildSummaryPipeline(filter) {
  const nonEmptyEmployee = { $and: [
    { $eq: [{ $type: '$employeeId' }, 'string'] },
    { $ne: [{ $trim: { input: '$employeeId' } }, ''] },
  ] };
  return [
    { $match: filter },
    { $facet: {
      totals: [{ $group: { _id: null,
        totalSubmissions: { $sum: 1 },
        krathongSubmissions: { $sum: { $cond: [{ $eq: ['$type', 'KRATHONG'] }, 1, 0] } },
        lanternSubmissions: { $sum: { $cond: [{ $eq: ['$type', 'LANTERN'] }, 1, 0] } },
        submissionsWithEmployeeId: { $sum: { $cond: [nonEmptyEmployee, 1, 0] } },
        totalHearts: { $sum: { $ifNull: ['$heartCount', 0] } },
      } }],
      distinctGuests: [
        { $match: { guestId: { $type: 'string', $ne: '' } } },
        { $group: { _id: '$guestId' } }, { $count: 'count' },
      ],
      distinctEmployeeIds: [
        { $match: { employeeId: { $type: 'string', $ne: '' } } },
        { $group: { _id: { $trim: { input: '$employeeId' } } } },
        { $match: { _id: { $ne: '' } } }, { $count: 'count' },
      ],
      byVisibility: [{ $group: { _id: '$visibility', count: { $sum: 1 } } }],
      byModerationStatus: [{ $group: { _id: '$moderationStatus', count: { $sum: 1 } } }],
    } },
  ];
}

function buildParticipantPipeline(filter, groupBy, page = 1, pageSize = 25, paginated = true) {
  if (!['guest', 'employee'].includes(groupBy)) throw new Error('รูปแบบการจัดกลุ่มไม่ถูกต้อง');
  const pipeline = [{ $match: filter }];
  if (groupBy === 'employee') {
    pipeline.push(
      { $addFields: { _reportEmployeeId: { $cond: [
        { $eq: [{ $type: '$employeeId' }, 'string'] }, { $trim: { input: '$employeeId' } }, '',
      ] } } },
      { $match: { _reportEmployeeId: { $ne: '' } } },
    );
  }
  pipeline.push(
    { $sort: { createdAt: 1, _id: 1 } },
    { $group: {
      _id: groupBy === 'guest' ? '$guestId' : '$_reportEmployeeId',
      employeeIds: { $addToSet: '$employeeId' },
      guestIds: { $addToSet: '$guestId' },
      nickname: { $last: '$nickname' },
      krathongCount: { $sum: { $cond: [{ $eq: ['$type', 'KRATHONG'] }, 1, 0] } },
      lanternCount: { $sum: { $cond: [{ $eq: ['$type', 'LANTERN'] }, 1, 0] } },
      totalSubmissions: { $sum: 1 },
      firstSubmissionAt: { $min: '$createdAt' },
      latestSubmissionAt: { $max: '$createdAt' },
    } },
    { $sort: { latestSubmissionAt: -1, _id: 1 } },
  );
  if (paginated) pipeline.push({ $facet: {
    items: [{ $skip: (page - 1) * pageSize }, { $limit: pageSize }],
    total: [{ $count: 'count' }],
  } });
  return pipeline;
}

function guestReference(guestId, secret) {
  return `guest-${crypto.createHmac('sha256', secret).update(String(guestId)).digest('hex').slice(0, 16)}`;
}

function csvCell(value, employeeId = false) {
  let text = value === undefined || value === null ? '' : String(value);
  if (/^[\s\u0000-\u001f]*[=+\-@]/u.test(text)) text = `'${text}`;
  else if (employeeId && text) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}

function csvRow(values, employeeIdColumns = []) {
  return `${values.map((value, index) => Array.isArray(value)
    ? csvCell(value.join(', '))
    : csvCell(value, employeeIdColumns.includes(index) && String(value || '') !== '-')
  ).join(',')}\r\n`;
}

function formatBkkDate(value) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Asia/Bangkok', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
  }).format(date);
}

module.exports = {
  validDateOnly,
  escapeRegex,
  parseParticipationFilters,
  buildSummaryPipeline,
  buildParticipantPipeline,
  guestReference,
  csvCell,
  csvRow,
  formatBkkDate,
};
