const test = require('node:test');
const assert = require('node:assert/strict');
const { db } = require('../backend/src/db/database');
const ctx = require('../backend/src/services/eventContextService');
const page = require('../backend/src/services/eventPageService');
const { closeDueFestivals } = require('../backend/src/services/festivalScheduleService');
const { socketService } = require('../backend/src/services/socketService');
const loy = { id: 'fest_loy_krathong_v1', activeEventId: 'xmas-2027', status: 'OPEN', endAt: '2020-01-01' };
const xmas = { id: 'fest_xmas_2027', eventId: 'xmas-2027', status: 'OPEN', endAt: '2099-01-01' };
const rows = [xmas, loy];
db.findAll = async () => rows;
db.findById = async (_, id) => rows.find(row => row.id === id);
test('global settings ignore order and never fall back to another festival', async () => {
  assert.equal(await page.getActiveEventId(), 'xmas-2027');
  rows.pop();
  try { await assert.rejects(page.getActiveEventId(), {code:'ACTIVE_EVENT_NOT_CONFIGURED'}); }
  finally { rows.push(loy); }
});
test('management is independent, placeholder is closed even with a fixture', async () => {
  assert.equal((await ctx.resolveManagementContext({}, new URLSearchParams('eventId=loykrathong'))).festival, loy);
  await assert.rejects(ctx.resolveActiveContext(), {statusCode:409,code:'EVENT_MODULE_INACTIVE'});
  await assert.rejects(ctx.resolveManagementContext({}, new URLSearchParams('eventId=unknown')), {statusCode:400});
  assert.equal(await ctx.resolveFestival('xmas-2027'), xmas);
  rows.shift();
  try { await assert.rejects(ctx.resolveFestival('xmas-2027'), {code:'EVENT_CONFIG_NOT_FOUND'}); }
  finally { rows.unshift(xmas); }
});
test('conflicting headers, body, duplicate query and foreign festival rejected', () => {
  for (const [req,q,body] of [[{headers:{'x-expected-event-id':'xmas-2027'}},''],[{},'eventId=loykrathong&eventId=xmas-2027'],[{},'',{expectedEventId:'xmas-2027'}],[{},'',{festivalId:xmas.id}]]) {
    assert.throws(() => ctx.assertExpectedEvent(req,new URLSearchParams(q),'loykrathong',body), {statusCode:409});
  }
});
test('legacy belongs to Loy only; explicit null or foreign scope fails closed', () => {
  assert.ok(ctx.matchesFestival({},loy.id));
  assert.ok(!ctx.matchesFestival({},xmas.id));
  assert.ok(!ctx.matchesFestival({festivalId:null},loy.id));
  assert.ok(!ctx.matchesFestival({eventId:'xmas-2027'},loy.id));
});
test('scheduler closes only due festival, leaves active event intact and notifies only its channel', async () => {
  const calls = [];
  db.collection = () => ({ findOneAndUpdate: async filter => {
    assert.equal(filter._id,loy.id);
    return {...loy,status:'CLOSED'};
  }});
  socketService.emit = (...args) => calls.push(args);
  await closeDueFestivals();
  assert.deepEqual(calls,[['festival:settings:updated',{status:'CLOSED'},loy.id]]);
  assert.equal(xmas.status,'OPEN');
  assert.equal(loy.activeEventId,'xmas-2027');
});
