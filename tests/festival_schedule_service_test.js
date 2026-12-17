const assert = require('node:assert/strict');
const test = require('node:test');
const { isFestivalDueToClose } = require('../backend/src/services/festivalScheduleService');

const now = new Date('2026-12-01T00:00:00.000Z');

test('closes an open festival when its endAt has passed', () => {
  assert.equal(isFestivalDueToClose({ status: 'OPEN', endAt: '2026-11-25T23:59:59.000Z' }, now), true);
});

test('keeps an open festival open before its endAt', () => {
  assert.equal(isFestivalDueToClose({ status: 'OPEN', endAt: '2026-12-31T23:59:59.000Z' }, now), false);
});

test('keeps a manually forced open festival open after its endAt', () => {
  assert.equal(isFestivalDueToClose({ status: 'OPEN', statusSource: 'MANUAL', endAt: '2026-11-25T23:59:59.000Z' }, now), false);
});

test('does not alter a manually closed festival', () => {
  assert.equal(isFestivalDueToClose({ status: 'CLOSED', endAt: '2026-11-25T23:59:59.000Z' }, now), false);
});
