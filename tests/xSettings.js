const test=require('node:test'), assert=require('node:assert/strict');
const {schedule,forecast,validateWish}=require('../frontend/src/xSettings');
test('Bangkok automatic dates, manual override, invalid ranges and preset validation',()=>{
  const auto=schedule('AUTO','OPEN','2026-12-01T08:00','2027-01-01T00:00');
  assert.equal(auto.startAt,'2026-12-01T01:00:00.000Z');
  assert.equal(auto.status,undefined);
  assert.match(forecast(schedule('MANUAL','OPEN','','')),/Manual Override/);
  assert.throws(()=>schedule('AUTO','OPEN','2026-02-30T10:00','2026-04-01T10:00'));
  assert.throws(()=>schedule('AUTO','OPEN','2027-01-01T00:00','2026-12-01T08:00'));
  assert.throws(()=>validateWish('a'.repeat(201)));
  assert.throws(()=>validateWish('<script>alert(1)</script>'));
});
