import {mascotFirework} from './mascot-firework.js';
import {rotation} from './rotation.js';
import {fireworks,fireworkRhythm} from './fireworks.js';
import { companyLogo, backgrounds, catalog, ornaments, previewImage } from './assets.js';
// Artwork is relative to this module, including when hosted below /events.
const folder = new URL('../../assets/events/xmas/', import.meta.url);
// Normalized anchors are independent of the releases assigned to them.
export function anchors(random=Math.random) {
  const slots=[];
  for(const [y,n,span] of [[.225,2,.068],[.34,3,.13],[.46,4,.194],[.58,4,.26],[.7,5,.32],[.818,6,.37]]){
    for(let i=0;i<n;i++){
      slots.push({x:.5+span*(2*i/(n-1)-1)+(random()-.5)*.018,
        y:y+(random()-.5)*.024+(i%2 ? .01 : -.01)});
    }
  }
  return slots;
}

// Widths are fractions of the tree bitmap, with space above for the topper.
const tiers = {
  28:[2,3,4,5,6,8],
  32:[2,3,4,4,5,6,8],
  40:[2,3,4,4,5,6,7,9],
  48:[2,3,4,4,5,6,7,8,9],
  60:[2,3,4,5,6,6,7,8,9,10],
  80:[2,3,4,5,5,6,7,8,9,9,10,12],
};

export function displayTier(width,height,treeWidth,lowMemory){
  const short=Math.min(width,height);
  if(short<600)return lowMemory || treeWidth<340 ? 28 : treeWidth<400 ? 32 : 40;
  if(width<1100 || short<720)return lowMemory ? 40 : treeWidth<500 ? 48 : 60;
  return lowMemory || treeWidth<410 ? 60 : 80;
}

export function treeSlots(tier){
  const rows=tiers[tier], result=[];
  const step=.62/(rows.length-1);
  rows.forEach((n,i)=>{
    const t=i/(rows.length-1), span=.065+.298*t;
    const size=Math.min(1.38*step,1.88*span/(n-1),.096);
    for(let j=0;j<n;j++){
      const x=2*j/(n-1)-1;
      result.push({x:.5+x*span,y:.2+i*step+.009*(1-x*x),size});
    }
  });
  return result;
}

export function rotationSeconds(value){
  return value>=20 && value<=30 ? value : 25;
}

const keys=new Map([
  ['ornament_red_christmas_ball','ball-red'],['ornament_blue_christmas_ball','ball-blue'],
  ['ornament_gold_christmas_ball','ball-gold'],['ornament_christmas_star','star'],
  ['ornament_christmas_bell','bell'],['ornament_gift_box','gift'],
  ['ornament_snowflake','snowflake'],['ornament_candy_cane','candy-cane']
]);
export function ornamentKey(templateId){return keys.get(templateId?.replace(/^s\d{4}_/,''))||'ball-gold';}

function glow(color) {
  const sprite=document.createElement('canvas');
  sprite.width=sprite.height=64;
  const pen=sprite.getContext('2d');
  const gradient=pen.createRadialGradient(32,32,0,32,32,32);
  for(const [stop,tint] of [[0,'#ffffff'],[.11,'#fffbd4'],[.18,color+'ed'],[.4,color+'63'],[1,color+'00']])gradient.addColorStop(stop,tint);
  pen.fillStyle=gradient;
  pen.fillRect(0,0,64,64);
  return sprite;
}

export async function mount(stage,signal,{settings={},onSelect,loadPage,onSound,mediaUrl,device,preview=false}) {
  const design=settings.scene||{},layers=design.layers||[];
  const extra=new Map((design.ornaments||[]).map(item=>[item.id,item]));
  const keyFor=id=>extra.has(id)?id:ornamentKey(id);
  const asset=(key,path)=>design[key] && mediaUrl ? mediaUrl(design[key]) : preview ? 'preview/'+path : path;
  const style=document.createElement('link');
  style.rel='stylesheet';
  style.href=new URL('./scene.css',import.meta.url);
  const styled=new Promise((resolve,reject)=>{
    style.onload=resolve;
    style.onerror=reject;
    signal.addEventListener('abort',()=>{style.remove();resolve();},{once:true});
  });
  document.head.append(style);
  const village=new Image();
  village.alt='';
  const scene=document.createElement('canvas'), weather=document.createElement('canvas');
  scene.id=preview?'studio-art':'x-scene';
  weather.id=preview?'studio-effects':'x-weather';
  const brand=new Image();
  brand.className='x-company-logo';
  brand.alt=design.logo?'โลโก้บริษัท':'ACONNECT';
  brand.onerror=()=>{brand.onerror=null;brand.src=companyLogo;};
  brand.src=design.logo && mediaUrl ? mediaUrl(design.logo) : companyLogo;
  stage.replaceChildren(village,scene,weather,brand);
  const ctx=scene.getContext('2d'), fx=weather.getContext('2d');
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  // Keep anchor geometry identical across browsers; the release ID picks a slot.
  const slots=anchors(()=>.5), art=new Map(), sky=fireworks(), mascot=mascotFirework();
  let tier,started=false;
  const feed=rotation(slots,loadPage,redraw);
  const animate=()=>settings.animationEnabled!==false && !reduced.matches && !document.hidden;
  const sound=name=>{if(settings.soundEnabled!==false)onSound?.(name);};
  let timer,sequence,recentTimer,glowTimer;
  const incoming=new Map();
  const warm=glow('#ffa124'), snow=glow('#dcefff');
  const lights=[], flakes=[];
  let width,height,tree,frame=0,last=0,clock=0,ready=false,portrait,observer,dpr;
  // Use the normal display cadence unless a low-memory device needs a lighter load.
  const interval=1000/(navigator.deviceMemory && navigator.deviceMemory<=2 ? 30 : 60);
  let nextPaint=0;
  signal.addEventListener('abort',()=>{
    cancelAnimationFrame(frame);
    observer?.disconnect();
    clearInterval(timer);
    clearTimeout(recentTimer);
    clearTimeout(glowTimer);
    incoming.clear();
    feed.reset();
    finish();
    sky.clear();mascot.clear();
    village.removeAttribute('src');
    stage.replaceChildren();
    art.forEach(bitmap=>bitmap.close());
    art.clear();
  },{once:true});

  function background(){
    const mobile=stage.clientWidth<stage.clientHeight;
    const focus=mobile?design.mobileFocus:design.desktopFocus;
    village.style.objectPosition=focus?focus.x+'% '+focus.y+'%':'50% 50%';
    village.style.transformOrigin=village.style.objectPosition;
    village.style.transform='scale('+((design[mobile?'mobileZoom':'desktopZoom']||100)/100)+')';
    if(mobile===portrait)return;
    portrait=mobile;
    brand.classList.toggle('portrait',mobile);
    const original=new URL(mobile?backgrounds.mobile:backgrounds.desktop,folder).href;
    village.onerror=()=>{if(!signal.aborted && village.src!==original)village.src=original;};
    village.src=new URL(asset(mobile?'mobile':'desktop',mobile ? backgrounds.mobile : backgrounds.desktop),folder);
  }
  await styled;
  if(signal.aborted)return;
  background();
  village.onload=()=>{if(ready && !signal.aborted)layout();};


  // Limit simultaneous decodes and keep small ornaments as downsampled bitmaps.
  const queue=Object.entries(catalog).map(([key,path])=>[key,asset(key,path)]);
  for(const item of [...layers,...extra.values()])queue.push([item.id,mediaUrl(item.asset)]);
  async function decode(){
    while(queue.length && !signal.aborted){
      const [key,path,retry]=queue.shift();
      try{
      const url=new URL(path,folder);
      let source;
      if(preview && path.startsWith('preview/')){
        source=previewImage(url.href);
        await source.decode();
      }else if(url.protocol==='file:'){
        // The standalone ZIP runs without a server. Browsers block fetch(file:).
        source=new Image();
        source.src=url;
        await source.decode();
      }else{
        const response=await fetch(url,{signal});
        if(!response.ok)throw Error(path);
        source=await response.blob();
      }
      if(signal.aborted)return;
      const options=ornaments.includes(key) || extra.has(key) ? {resizeWidth:144,resizeQuality:'high'} :
        key==='tree' || key==='topper' ? {} : key.startsWith('art_') ? {resizeWidth:660,resizeQuality:'high'} : {resizeWidth:key==='gifts'?768:448,resizeQuality:'high'};
      const bitmap=await createImageBitmap(source,preview && source instanceof Image ? {} : options);
      if(signal.aborted){bitmap.close();return;}
      art.set(key,bitmap);
      }catch(error){
        if(signal.aborted)return;
        if(layers.some(item=>item.id===key))continue;
        const fallback=extra.has(key)?catalog['ball-gold']:catalog[key];
        if(!fallback || retry || path===fallback)throw error;
        queue.push([key,fallback,true]);
      }
    }
  }
  await Promise.all([decode(),decode(),decode(),village.decode().catch(async error=>{
    if(signal.aborted)return;
    const original=new URL(portrait?backgrounds.mobile:backgrounds.desktop,folder).href;
    if(village.src!==original)village.src=original;
    await village.decode();
  })]);
  if(signal.aborted)return;

  function draw(key,x,y,w,target=ctx){
    const img=art.get(key);
    if(!img)return;
    const h=w*img.height/img.width;
    target.drawImage(img,x-w/2,y-h/2,w,h);
  }
  function drawLayers(behind){
    const profile=device || (width<600?'mobile':width<1100?'tablet':'desktop');
    for(const item of layers){
      const pos=item[profile];
      if(!pos || pos.hidden || !!item.behind!==behind)continue;
      ctx.globalAlpha=pos.opacity/100;
      draw(item.id,width*pos.x/100,height*pos.y/100,width*pos.size/100);
    }
    ctx.globalAlpha=1;
  }
  function shadow(x,y,w){
    ctx.save();
    ctx.translate(x,y);
    ctx.scale(w,w*.14);
    const g=ctx.createRadialGradient(0,0,0,0,0,1);
    g.addColorStop(0,'#091138bb');g.addColorStop(1,'#09113800');
    ctx.fillStyle=g;
    ctx.fillRect(-1,-1,2,2);
    ctx.restore();
  }
  const controls=stage.parentElement.querySelector('.winter-actions');
  let clearance;
  function layout(){
    if(signal.aborted)return;
    // Reserve the measured HUD, including the mobile ticker and safe area.
    const inset=controls ? stage.getBoundingClientRect().bottom-controls.getBoundingClientRect().top+5 : 0;
    if(inset===clearance && width===stage.clientWidth && height===stage.clientHeight && dpr===devicePixelRatio){
      if(village.complete && village.naturalWidth)scene.dataset.viewport=width+'x'+height;
      return;
    }
    clearance=inset;
    background();
    dpr=devicePixelRatio;
    width=stage.clientWidth;height=stage.clientHeight;
    if(!width || !height)return;
    for(const c of [scene,weather]){
      const scale=Math.min(dpr||1,c===scene?2:1.5,Math.sqrt((c===scene?2400000:2100000)/(width*height)));
      c.width=Math.round(width*scale);c.height=Math.round(height*scale);
      c.getContext('2d').setTransform(c.width/width,0,0,c.height/height,0,0);
    }
    const minTop=height*(portrait ? .2255 : .219);
    const aspect=design.tree?art.get('tree').height/art.get('tree').width:1.5;
    const w=Math.min(width*.91,height*(portrait ? .433 : .442),Math.max(1,height-inset-minTop)/(aspect*1.08))*(design.treeScale||100)/100, h=w*aspect;
    const cx=width*(design.treePosition?.x??50)/100;
    const bottom=Math.min(height*(portrait ? .875 : .882),height-inset-.08*h)+height*((design.treePosition?.y??50)-50)/100;
    drawLayers(true);
    const top=bottom-h;
    tree={cx,top,w,h};
    const giftWidth=w*.61, snowWidth=Math.min(w*.34,width*.233);
    const sx=Math.min(width*.967-snowWidth/2,cx+w*.62);
    shadow(cx,bottom,w*.57);
    shadow(sx,bottom+.04*h,snowWidth*.65);
    draw('tree',cx,top+h/2,w);
    draw('topper',cx,top+.008*h,w*.161);
    lights.length=0;
    for(let row=0;row<7;row++){
      const radius=.078+row*.057;
      const count=6+row*3;
      for(let i=0;i<count;i++){
        const t=2*i/(count-1)-1;
        const x=cx+radius*w*t;
        const y=top+h*(.118+row*.116+.055*(1-t*t)+.014*Math.sin(t*5+row));
        lights.push({x,y,phase:Math.random()*6.28});
      }
    }
    draw('snowman',sx,bottom+.042*h-snowWidth*.585,snowWidth);
    shadow(cx-w*.142,bottom+.07*h,giftWidth*.54);
    draw('gifts',cx-w*.142,bottom-.024*h,giftWidth);
    drawLayers(false);
    flakes.length=0;
    const count=Math.min(185,Math.round(50+width*height/12000));
    for(let i=0;i<count;i++){
      const depth=Math.random();
      flakes.push({x:Math.random()*width,y:Math.random()*height,r:.55+depth**3*2.5,
        speed:11+depth*35,phase:i,near:i%11===0});
    }
    capacity();
    if(village.complete && village.naturalWidth)scene.dataset.viewport=width+'x'+height;
    else delete scene.dataset.viewport;
  }
  function capacity(){
    // The old maximum (24) represents the automatic device profile.
    const next=displayTier(width,height,tree.w,navigator.deviceMemory<=2);
    const limit=settings.maxVisibleDecorations<24 ? settings.maxVisibleDecorations : next;
    const grow=limit>Number(scene.dataset.capacity);
    feed.resize(limit,next===tier?undefined:treeSlots(next));
    tier=next;
    scene.dataset.capacity=String(limit);
    if(started && grow && !document.hidden)feed.advance().catch(()=>{});

  }
  function redraw(){
    if(signal.aborted || !tree)return;
    scene.dataset.count=feed.visible.length;
    paint(0);
    if(!animate()){
      clearTimeout(glowTimer);
      const now=performance.now();
      const next=Math.min(...feed.visible.filter(v=>v.until>now).map(v=>v.until));
      if(Number.isFinite(next))glowTimer=setTimeout(redraw,Math.ceil(next-now));
    }
  }
  function finish(){
    sequence?.resolve();
    sequence=null;
  }
  // Scene time pauses with the tab. Ambient bursts never submit a wish or play audio.
  let rhythm=fireworkRhythm(design.fireworkRhythm);
  let beat=0,nextBurst=2,nextMascot=Infinity; // Automatic mascot show paused (previously 35s).
  function resetShow(){
    beat=0;
    nextBurst=clock+(rhythm.length===1?6:2);
  }
  function launch(templateId,manual=false){
    if(animate() && (manual || settings.fireworksEnabled!==false)){
      mascot.clear();

      sky.launch(templateId,false,{width,height},manual);
      resetShow();
      sound('fireworks');
      return true;
    }
  }
  function step(){
    if(!sequence)return 0;
    const age=clock-sequence.start;
    if(age>=1 && !sequence.hung){
      sequence.hung=true;
      sound('hang');
    }
    if(age>=1.24 && !sequence.launched){
      sequence.launched=true;
      launch();
    }
    if(age>=1.6 && !sequence.second){
      sequence.second=true;
      if(settings.fireworksEnabled!==false)sky.launch();
    }
    if(age>=(settings.fireworksEnabled===false?1.55:3.15))finish();
    return age>=1 ? Math.max(0,2-age) : 0;
  }
  function decorations(){
    const now=performance.now();
    for(const v of feed.visible){
      const {slot,release}=v;
      let x=tree.cx+(slot.x-.5)*tree.w, y=tree.top+slot.y*tree.h;
      let w=tree.w*slot.size*(extra.get(release.templateId)?.scale||100)/100;
      const age=sequence?.item===v?clock-sequence.start:2;
      if(age<1){
        const t=Math.max(0,(age-.17)/.83), k=t*t*(3-2*t);
        x+=(tree.cx-x)*(1-k)+tree.w*.19*Math.sin(k*Math.PI);
        y+=(height*.71-y)*(1-k)-tree.h*.22*Math.sin(k*Math.PI);
        w*=3-2*k;
      }
      v.x=x;v.y=y;v.r=Math.max(21,w*.65);
      if(v.until>now){
        const r=w*(1.45+.14*Math.sin(clock*6));
        fx.globalAlpha=.85;
        fx.drawImage(warm,x-r,y-r,2*r,2*r);
        fx.strokeStyle='#ffe697';fx.lineWidth=1.5;
        fx.beginPath();fx.arc(x,y,w*.64,0,Math.PI*2);fx.stroke();
        if(age>=1 && age<2){
          fx.globalAlpha=2-age;fx.fillStyle='#fff4a8';
          for(let i=0;i<24;i++){
            const d=w*(age-.55)*(1+i%3*.28);
            fx.fillRect(x+d*Math.cos(i*2.4),y+d*Math.sin(i*2.4),3,3);
          }
        }
      }
      const fade=animate()?Math.min(1,(now-v.start)/550):1;
      if(v.previous && fade<1){
        fx.globalAlpha=1-fade;
        draw(keyFor(v.previous.templateId),x,y,w,fx);
      }else v.previous=null;
      fx.globalAlpha=fade;
      draw(keyFor(release.templateId),x,y,w,fx);
    }
    fx.globalAlpha=1;
  }
  function paint(dt){
    const flash=step();
    clock+=dt;
    fx.clearRect(0,0,width,height);
    fx.globalCompositeOperation='lighter';
    for(let i=0;i<lights.length;i++){
      const {x,y,phase}=lights[i];
      const pulse=.5+.5*Math.sin(phase+clock*2.4);
      const r=tree.w*(.016+.014*pulse+.035*flash);
      fx.globalAlpha=Math.min(1,.42+.56*pulse+flash);
      fx.drawImage(warm,x-r,y-r,r*2,r*2);
    }
    const halo=tree.w*(.12+.015*Math.sin(clock*1.7));
    fx.globalAlpha=.42;
    fx.drawImage(warm,tree.cx-halo,tree.top-halo,halo*2,halo*2);
    fx.globalCompositeOperation='source-over';
    fx.fillStyle='#fff';
    decorations();
    if(dt>0 && !sequence && settings.fireworksEnabled!==false && clock>=nextMascot){
      sky.clear();
      mascot.launch();
      nextMascot=clock+45;
      weather.dataset.mascotBursts=String(Number(weather.dataset.mascotBursts||0)+1);

      nextBurst=clock+rhythm[beat];
    }
    if(dt>0 && !sequence && !mascot.active && settings.fireworksEnabled!==false && clock>=nextBurst){
      if(sky.launch(undefined,true)){
        nextBurst=clock+rhythm[beat];
        beat=(beat+1)%rhythm.length;
      }else nextBurst=clock+.35;
    }
    sky.draw(fx,dt,width,height);
    mascot.draw(fx,dt,width,height);
    if(settings.snowEnabled!==false)for(let i=0;i<flakes.length;i++){
      const f=flakes[i];
      f.y=(f.y+dt*f.speed)%height;
      const x=f.x+Math.sin(clock*.7+f.phase)*11;
      fx.globalAlpha=.48+.25*Math.sin(f.phase+clock);
      if(f.near){
        const r=f.r*6;
        fx.drawImage(snow,x-r,f.y-r,r*2,r*2);
        if(Math.sin(clock*2+f.phase)>.85){
          fx.fillRect(x-r*.5,f.y,r,1);
          fx.fillRect(x,f.y-r*.5,1,r);
        }
      }else{
        fx.beginPath();fx.arc(x,f.y,f.r,0,Math.PI*2);fx.fill();
      }
    }
    fx.globalAlpha=1;
  }
  function tick(now){
    if(signal.aborted)return;
    if(!animate())return motion();
    // Carry the deadline forward to avoid halving FPS on slightly early frames.
    if(now+1>=nextPaint){
      nextPaint=nextPaint && now-nextPaint<interval ? nextPaint+interval : now+interval;
      paint(last?Math.min((now-last)/1000,.08):0);
      last=now;
    }
    frame=requestAnimationFrame(tick);
  }
  function motion(){
    cancelAnimationFrame(frame);
    last=nextPaint=0;
    const active=animate();
    if(!active){finish();sky.clear();mascot.clear();}
    redraw();
    weather.dataset.running=String(active);
    if(active)frame=requestAnimationFrame(tick);
  }
  ready=true;
  if(document.getElementById('x-note'))document.getElementById('x-note').textContent='';
  layout();
  observer=new ResizeObserver(layout);
  observer.observe(stage);
  if(controls)observer.observe(controls);
  window.addEventListener('resize',layout,{signal});
  document.addEventListener('visibilitychange',()=>{motion();schedule();},{signal});
  reduced.addEventListener('change',motion,{signal});

  weather.style.pointerEvents='auto';
  function hit(e){
    const rect=weather.getBoundingClientRect();
    let closest, distance=Infinity;
    for(const item of feed.visible){
      const d=Math.hypot(e.clientX-rect.left-item.x,e.clientY-rect.top-item.y);
      if(d<=item.r && d<distance){closest=item;distance=d;}
    }
    return closest?.release;
  }
  weather.addEventListener('pointermove',e=>{weather.style.cursor=hit(e)?'pointer':'';},{signal});
  weather.addEventListener('click',e=>{
    const release=hit(e);
    if(release){sound('bell');onSelect?.(release);}
  },{signal});
  function update(next){
    if(signal.aborted)return;
    const wasEnabled=settings.fireworksEnabled;
    settings={...settings,...next};
    const nextRhythm=fireworkRhythm(settings.scene?.fireworkRhythm);
    if(nextRhythm!==rhythm){
      rhythm=nextRhythm;
      beat=0;
      nextBurst=clock+.35;
    }
    weather.dataset.rhythm=settings.scene?.fireworkRhythm||'mixed';
    if(wasEnabled!==false && settings.fireworksEnabled===false){sky.clear();mascot.clear();}
    if(tree)capacity();
    motion();
    schedule();
  }
  function schedule(){
    clearInterval(timer);
    if(document.hidden)return;
    timer=setInterval(()=>{
      if(!document.hidden && !sequence)feed.advance().catch(()=>{/* Retry on next interval. */});
    },rotationSeconds(settings.rotationInterval)*1000);
  }
  function drain(){
    recentTimer=null;
    if(!incoming.size)return;
    if(!sequence && !document.hidden){
      const release=incoming.values().next().value;
      incoming.delete(release.id);
      feed.show(release,false);
      launch();
    }
    recentTimer=setTimeout(drain,1100);
  }
  update(settings);
  return {
    update,
    refresh(){
      if(signal.aborted)return;
      finish();
      incoming.clear();
      started=true;
      return feed.refresh();
    },
    replay:id=>launch(id,true),
    repaint(){clearance=null;layout();},
    bounds(id){
      const image=art.get(id);
      return image?image.height/image.width:1;
    },
    highlight(release){feed.show(release,true);sound('bell');},
    celebrate(release){
      if(signal.aborted)return Promise.resolve();
      finish();
      incoming.delete(release.id);
      const item=feed.show(release,true);
      if(!animate() || !item)return Promise.resolve();
      return new Promise(resolve=>{sequence={item,start:clock,resolve};});
    },
    recent(release){
      if(!release?.id || signal.aborted || feed.visible.some(v=>v.release.id===release.id))return;
      incoming.set(release.id,release);
      if(incoming.size>6)incoming.delete(incoming.keys().next().value);
      if(!recentTimer)drain();
    },
    remove(id){
      incoming.delete(id);
      if(sequence?.item.release.id===id)finish();
      feed.remove(id);
    }
  };
}
