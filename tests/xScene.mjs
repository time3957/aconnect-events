import test from 'node:test';
import assert from 'node:assert/strict';
import {rotation} from '../frontend/src/xmas/rotation.js';
import {anchors,ornamentKey,treeSlots,rotationSeconds} from '../frontend/src/xmas/scene.js';
import {ornaments} from '../frontend/src/xmas/assets.js';

for(const n of [0,10,25,100,1000,5000]){
  test('Christmas fair rotation '+n,async()=>{
    const seen=new Set();
    const feed=rotation(anchors(),async(cursor,limit)=>{
      const start=cursor||0;
      assert.ok(limit<=24);
      return {releases:Array.from({length:Math.min(limit,n-start)},(_,i)=>({id:'r'+(start+i)})),
        nextCursor:start+limit<n?start+limit:null};
    },()=>{});
    await feed.refresh();
    for(let i=0;i<Math.ceil(n/4)+2;i++){
      assert.equal(feed.visible.length,Math.min(n,24));
      const ids=feed.visible.map(v=>v.release.id);
      assert.equal(new Set(ids).size,ids.length);
      assert.equal(new Set(feed.visible.map(v=>v.slot)).size,ids.length);
      ids.forEach(id=>seen.add(id));
      await feed.advance();
      assert.ok(feed.visible.filter(v=>!ids.includes(v.release.id)).length<=4);
    }
    assert.equal(seen.size,n);
  });
}
test('isolated removal during request, single-slot highlight and resize',async()=>{
  let done,now=0;
  const feed=rotation(anchors(),()=>new Promise(resolve=>{done=resolve;}),()=>{},()=>now);
  const page=feed.refresh();
  feed.remove('gone');
  done({releases:[{id:'gone'}]});
  await page;
  assert.equal(feed.visible.length,0);
  feed.resize(1);
  feed.show({id:'mine'},true);
  feed.show({id:'other'},false);
  assert.equal(feed.visible[0].release.id,'mine');
  now=7000;
  feed.show({id:'other'},false);
  assert.equal(feed.visible[0].release.id,'other');
});
test('all eight assets and anchors',()=>{
  const ids=['red_christmas_ball','blue_christmas_ball','gold_christmas_ball','christmas_star','christmas_bell','gift_box','snowflake','candy_cane'];
  assert.deepEqual(new Set(ids.map(id=>ornamentKey('ornament_'+id))),new Set(ornaments));
  for(const r of [0,.5,1]){
    const slots=anchors(()=>r);
    for(const a of slots)for(const b of slots)if(a!==b)assert.ok(Math.hypot(a.x-b.x,1.5*(a.y-b.y))>.11);
  }
});

test('responsive slots, full shuffled pass and return of older wishes',async()=>{
  assert.deepEqual([10,20,25,30,31].map(rotationSeconds),[25,20,25,30,25]);
  for(const n of [28,32,40,48,60,80]){
    const slots=treeSlots(n);
    assert.equal(slots.length,n);
    const rows=Array.from({length:1000},(_,i)=>({id:String(i)}));
    const feed=rotation(slots,async(cursor,size)=>{
      const start=cursor||0,end=start+size;
      return {releases:rows.slice(start,end),nextCursor:end<rows.length?end:null};
    },()=>{});
    await feed.refresh();
    const seen=new Set();
    let returns=0,wasVisible=false;
    for(let i=0;i<2*Math.ceil(1000/Math.ceil(n/6))+4;i++){
      const ids=feed.visible.map(v=>v.release.id);
      assert.equal(new Set(ids).size,n);
      assert.equal(new Set(feed.visible.map(v=>v.slot)).size,n);
      ids.forEach(id=>seen.add(id));
      if(!wasVisible && ids.includes('999'))returns++;
      wasVisible=ids.includes('999');
      await feed.advance();
    }
    assert.equal(seen.size,1000);
    assert.ok(returns>=2);
  }
});

import {fireworkRhythm} from '../frontend/src/xmas/fireworks.js';

test('ambient rhythms leave room for fading shells and preserve the classic interval',()=>{
  assert.deepEqual(fireworkRhythm('classic'),[6]);
  assert.equal(fireworkRhythm(),fireworkRhythm('mixed'));
  assert.ok(fireworkRhythm('continuous').every(n=>n>=1.35 && n<=1.65));
  assert.ok(fireworkRhythm('pairs').every((n,i)=>i%2?n>=3:n<.5));
  assert.ok(fireworkRhythm('mixed').some(n=>n<.5));
  assert.ok(fireworkRhythm('mixed').some(n=>n>1 && n<2));
  for(const mode of ['mixed','continuous','pairs','classic']){
    const gaps=fireworkRhythm(mode);
    for(let i=0;i<gaps.length;i++){
      assert.ok(gaps[i]+gaps[(i+1)%gaps.length]+gaps[(i+2)%gaps.length]>3.2);
    }
  }
});
