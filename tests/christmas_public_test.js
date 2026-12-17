const test = require('node:test');
const assert = require('node:assert/strict');
const { db } = require('../backend/src/db/database');
const { resolveManagementContext, resolveActiveContext } = require('../backend/src/services/eventContextService');
const { projectReleaseForViewer } = require('../backend/src/models/schemas');
const { SocketService } = require('../backend/src/services/socketService');
const eventId = 'xmas-2027', festivalId = 'fest_xmas_2027';
test('configured management and active context resolve to the same Christmas festival',async t=>{
  t.mock.method(db,'findById',async (_,id)=>id===festivalId ? {id,eventId,settings:{activities:{ORNAMENT:{},FIREWORK:{}}}} : {id,activeEventId:eventId});
  assert.equal((await resolveManagementContext({},new URLSearchParams({eventId}))).festivalId,festivalId);
  assert.equal((await resolveActiveContext()).festivalId,festivalId);
});
test('changing photo policy cannot retroactively publish a pending Christmas photo',()=>{
  const release={festivalId,guestId:'owner',avatarAssetId:'image',avatarConsent:true,visibility:'PUBLIC',moderationStatus:'APPROVED'};
  for (const avatarModerationStatus of ['PENDING','REJECTED']) {
    const projected=projectReleaseForViewer({...release,avatarModerationStatus},'other',false,false,true);
    assert.equal(projected.hasCustomAvatar,false);
    assert.equal(projected.avatarThumb128Url,null);
  }
});
test('replay invalidates stale Christmas creation when hidden or deleted',()=>{
  const hub = new SocketService();
  hub.emit('festival:release:created',{releaseId:'a',type:'FIREWORK'},festivalId);
  hub.emit('festival:release:moderated',{releaseId:'a',type:'FIREWORK',action:'HIDDEN'},festivalId);
  assert.deepEqual(hub.getEventsSince(0,festivalId).events.map(e=>e.event),['festival:release:moderated']);
});
