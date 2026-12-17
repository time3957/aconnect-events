// One page of pending releases and a FIFO of occupied anchors. A complete pass
// wraps to the newest page only after the oldest page has been consumed.
export function rotation(slots,loadPage,changed,now=()=>performance.now()){
  const visible=[];
  let pending=[], cursor=null, generation=0, busy=false, focus, limit=slots.length;
  function freeSlot(id){
    // Stable spread with linear probing when two wishes prefer the same anchor.
    let hash=2166136261;
    for(let i=0;i<id.length;i++)hash=Math.imul(hash^id.charCodeAt(i),16777619);
    const start=(hash>>>0)%slots.length;
    for(let i=0;i<slots.length;i++){
      const slot=slots[(start+i)%slots.length];
      if(!visible.some(item=>item.slot===slot))return slot;
    }
  }
  function put(release,priority=false){
    if(!release?.id)return;
    const existing=visible.find(v=>v.release.id===release.id);
    if(existing){
      existing.release=release;
      if(priority)focus=existing;
      return existing;
    }
    let old;
    if(visible.length>=limit){
      const index=visible.findIndex(v=>priority || v!==focus || v.until<=now());
      if(index<0)return;
      old=visible.splice(index,1)[0];
    }
    const slot=old?.slot || freeSlot(release.id);
    const item={slot,release,previous:old?.release,start:now()};
    visible.push(item);
    if(priority)focus=item;
    return item;
  }
  async function advance(){
    if(busy)return;
    busy=true;
    const token=generation;
    try{
      let batch=Math.max(limit-visible.length,Math.ceil(limit/6));
      let added=0;
      for(let page=0;page<3 && added<batch;page++){
        if(!pending.length){
          const result=await loadPage(cursor,slots.length<=24?24:60);
          if(token!==generation)return;
          batch=Math.min(batch,added+Math.max(limit-visible.length,Math.ceil(limit/6)));
          pending=result.releases.slice();
          // Shuffle bounded pages, draining each before requesting the next.
          // Small trees keep deterministic arrival order across reloads.
          if(!cursor && !result.nextCursor && pending.length<=limit){
            pending.reverse();
          }else{
            for(let i=pending.length-1;i>0;i--){
              const j=Math.floor(Math.random()*(i+1));
              [pending[i],pending[j]]=[pending[j],pending[i]];
            }
          }
          cursor=result.nextCursor || null;
        }
        while(pending.length && added<batch){
          if(visible.length===1 && limit===1 && focus===visible[0] && focus.until>now())break;
          const r=pending.shift();
          if(!visible.some(v=>v.release.id===r.id) && put(r))added++;
        }
        if(!cursor || pending.length)break;
      }
    }finally{
      if(token===generation){busy=false;changed();}
    }
  }
  function reset(){
    generation++;busy=false;pending=[];cursor=null;visible.length=0;focus=null;
    changed();
  }
  return {
    visible,advance,reset,
    refresh(){reset();return advance();},
    resize(n,nextSlots){
      if(nextSlots)slots=nextSlots;
      limit=Math.min(slots.length,Math.max(1,n));
      if(visible.indexOf(focus)>=limit && focus.until>now())visible[limit-1]=focus;
      visible.splice(limit);
      if(nextSlots){
        for(const item of visible)item.slot=null;
        for(const item of visible)item.slot=freeSlot(item.release.id);
      }
      changed();
    },
    remove(id){
      generation++;busy=false;
      pending=pending.filter(r=>r.id!==id);
      for(const v of visible)if(v.previous?.id===id)v.previous=null;
      const index=visible.findIndex(v=>v.release.id===id);
      if(index>=0)visible.splice(index,1);
      if(focus?.release.id===id)focus=null;
      changed();
    },
    show(release,priority){
      const v=put(release,priority);
      if(v){v.until=now()+(priority?6000:1800);changed();}
      return v;
    }
  };
}
