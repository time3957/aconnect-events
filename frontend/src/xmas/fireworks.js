const styles=['golden_bloom','rainbow_burst','blue_star','heart_fireworks',
  'shooting_star','golden_rain','double_ring','snowflake_fireworks'];
const palette=['#ffaf35','#ff315d','#249eff','#19e7ae','#bb54ff','#ffe7a2'];
const turn=Math.PI*2;

// Seconds between launches. Each rocket rises for 0.55 s and retires at 3.2 s.
// Leave room for the tails of a pair before firing the next one.
const rhythms={
  mixed:[1.65,1.45,.38,2.15,1.55,1.75,.28,2.65],
  continuous:[1.35,1.55,1.4,1.65],
  pairs:[.28,3.12,.42,3.1],
  // Use three launch zones per side so a volley does not look pinned to two spots.
  classic:[6],
};
export function fireworkRhythm(mode){
  return Object.hasOwn(rhythms,mode) ? rhythms[mode] : rhythms.mixed;
}

// Reuse soft light textures instead of computing a blur for each spark per frame.
function glow(color){
  const tile=document.createElement('canvas');
  tile.width=tile.height=64;
  const ctx=tile.getContext('2d'),gradient=ctx.createRadialGradient(32,32,0,32,32,32);
  gradient.addColorStop(0,'#fffdea');
  gradient.addColorStop(.1,color);
  gradient.addColorStop(.28,color+'66');
  gradient.addColorStop(1,color+'00');
  ctx.fillStyle=gradient;
  ctx.fillRect(0,0,64,64);
  return tile;
}

const zones={
  desktop:[
    {x:[.15,.30],y:[.18,.38]},{x:[.40,.60],y:[.18,.38]},{x:[.70,.85],y:[.18,.38]},
  ],
  mobile:[
    {x:[.18,.30],y:[.20,.35]},{x:[.70,.82],y:[.20,.35]},
  ],
};
const between=(low,high)=>low+Math.random()*(high-low);
const tiers={small:[.65,.80],medium:[.85,1.05],large:[1.15,1.30]};
const styleScale={
  golden_bloom:[1.10,1.18],golden_rain:[1.10,1.18],
  rainbow_burst:[.92,1],double_ring:[.92,1],snowflake_fireworks:[.92,1],
  blue_star:[.80,.88],shooting_star:[.80,.88],heart_fireworks:[1,1],
};

export function fireworks({preview=false}={}){
  const rockets=[],lights=palette.map(glow);
  const compact=navigator.deviceMemory<=2;
  const rays=Array.from({length:compact?8:14},(_,i)=>{
    const a=turn*i/(compact?8:14);
    return {x:Math.cos(a),y:Math.sin(a)};
  });
  const bag=[];
  let lastStyle=-1,lastZone=-1,lastTier;
  function nextStyle(){
    if(!bag.length){
      bag.push(...styles.keys());
      for(let i=bag.length-1;i>0;i--){
        const j=Math.floor(Math.random()*(i+1));
        [bag[i],bag[j]]=[bag[j],bag[i]];
      }
    }
    const end=bag.length-1;
    if(end>0 && bag[end]===lastStyle){
      const j=Math.floor(Math.random()*end);
      [bag[end],bag[j]]=[bag[j],bag[end]];
    }
    return bag.pop();
  }

  function position(zoneSet){
    // Subtract occupied bands before sampling, even for rapid volleys.
    const slots=[];
    zoneSet.forEach((zone,index)=>{
      let [low,high]=zone.x;
      for(const r of rockets){
        if(r.shape)continue;
        if(r.x<=low)low=Math.max(low,r.x+.20001);
        else high=Math.min(high,r.x-.20001);
      }
      // Each zone is at most .20 wide, so an occupied center blocks it.
      if(low<=high)slots.push({index,low,high});
    });
    const other=slots.filter(slot=>slot.index!==lastZone);
    const choices=other.length?other:slots;
    if(!choices.length)return null;
    const {index,low,high}=choices[Math.floor(Math.random()*choices.length)];
    lastZone=index;
    return {x:between(low,high),y:between(...zoneSet[index].y)};
  }

  function launch(templateId,ambient=false,viewport={width:innerWidth,height:innerHeight},manual=false){
    const isMobile=viewport.width<768;
    const zoneSet=isMobile?zones.mobile:zones.desktop;
    let spot=rockets.length<3 && position(zoneSet);
    while(!spot){
      if(ambient)return false;
      // Give participant launches priority over ambient shells.
      const index=rockets.findIndex(r=>r.ambient);
      rockets.splice(index<0?0:index,1);
      spot=position(zoneSet);
    }
    const {x,y}=spot;
    const chosen=styles.indexOf(templateId?.replace(/^(?:s\d{4}_)?firework_/,''));
    const style=chosen<0?(templateId?0:nextStyle()):chosen;
    lastStyle=style;
    const roll=Math.random();
    const tier=lastTier==='large'?'medium':roll<.30?'small':roll<.80?'medium':'large';
    lastTier=tier;
    const depth=between(...tiers[tier])*between(...styleScale[styles[style]]);
    const scale=Math.min(depth*(manual?1.12:1),y<.22?.82:Infinity)*(isMobile?.68:1);
    const brightness=Math.min(1,.75+.25*scale);
    const lifetime=1+.15*(scale-1);
    let duration=2.65;
    const sparks=[];
    const count=isMobile?Math.round((compact?60:96)*.72):(compact?60:96);
    const main=[0,4,2,1,0,0,3,2][style];
    // A shaped outer shell followed by a smaller, contrasting core.
    for(let i=0;i<count*1.5;i++){
      const inner=i>=count;
      const a=turn*i/(inner?count/2:count)-Math.PI/2;
      let speed=inner ? .22+Math.random()*.23 : .72+Math.random()*.28;
      let color=inner?5:main;
      if(style===1)color=Math.floor(i*5/count)%5;
      if(!inner){
        if(style===2 || style===4)speed=(style===2 ? .48 : .38)+.5*Math.pow(.5+.5*Math.cos(5*(a+Math.PI/2)),3);
        if(style===6)speed=i%2 ? .95 : .64;
        if(style===7)speed=.32+.65*Math.pow(Math.cos(a*3),8);
        if(style===6 && i%2===0)color=4;
      }
      let dx=Math.cos(a)*speed,dy=Math.sin(a)*speed;
      if(style===3 && !inner){
        dx=.94*Math.sin(a)**3;
        dy=-(13*Math.cos(a)-5*Math.cos(2*a)-2*Math.cos(3*a)-Math.cos(4*a)+2)/18;
      }
      const split=!inner && i%(count/6)===0 && style!==3 && style!==6;
      sparks.push({dx,dy,color,split,delay:inner ? .18 : 0,phase:Math.random()*turn,
        life:((style===5?2.05:1.55)+Math.random()*.4)*lifetime});
      duration=Math.max(duration,sparks[i].delay+sparks[i].life);
    }
    rockets.push({ambient,x,y,scale,brightness,duration,main,style,sparks,age:0});
    return true;
  }

  function launchShape(sparks,left){
    rockets.length=0;
    rockets.push({shape:true,left,main:0,sparks,age:0});
  }

  function draw(ctx,dt,w,h){
    if(!rockets.length)return;
    const normalRadius=(preview?Math.min(w,h)*.39:Math.min(w*.188,h*.202));
    ctx.save();
    ctx.globalCompositeOperation='lighter';
    ctx.lineCap='round';
    for(let i=rockets.length-1;i>=0;i--){
      const r=rockets[i],mobile=w<768;
      const radius=r.shape ? Math.min(w*(mobile?.24:.155),h*(mobile?.155:.215)) : normalRadius*r.scale;
      const side=mobile?.25:.24;
      const x=preview?w/2:w*(r.shape ? (r.left?side:1-side) : r.x);
      const y=preview?h*.43:h*(r.shape ? (mobile?.28:.38) : r.y);
      r.age+=dt;
      const t=r.age-.55;
      if(t>=(r.duration??2.65)){rockets.splice(i,1);continue;}
      // Keep the ascending trail briefly visible under the opening bloom.
      if(t<.32){
        for(let j=0;j<32;j++){
          const u=(j*.01-t)/.55;
          if(u<0 || u>1)continue;
          const px=x+(w<768?(x<w/2?1:-1):0)*radius*.16*u,py=y+radius*1.6*u*u;
          const size=15-j*.35;
          ctx.globalAlpha=(1-j/32)*.8;
          ctx.drawImage(lights[0],px-size/2,py-size/2,size,size);
        }
      }
      if(t<0)continue;
      const halo=radius*(.45+Math.min(t,1));
      ctx.globalAlpha=.55*Math.exp(-3*t)*(r.brightness??1);
      ctx.drawImage(lights[r.main],x-halo,y-halo,halo*2,halo*2);
      const gravity=radius*(r.style===5 ? .24 : .115);
      const size=r.shape ? Math.min(11,Math.max(6,radius*.068)) : Math.min(16,Math.max(9,radius*.105))*(mobile?.68:1);
      for(const s of r.sparks){
        const age=t-s.delay;
        if(age<0 || age>=s.life)continue;
        const fade=Math.min(1,(s.life-age)*1.6)*(r.brightness??1);
        const dist=radius*(1-Math.exp(-3.7*age));
        const px=x+s.dx*dist,py=y+s.dy*dist+gravity*age*age;
        // Stretch the early rays, then let their tails catch up as the embers fall.
        const trail=r.style===5 ? .72 : .48;
        const past=Math.max(age*.24,age-trail);
        const tail=radius*(1-Math.exp(-3.7*past));
        const tx=x+s.dx*tail,ty=y+s.dy*tail+gravity*past*past;
        ctx.globalAlpha=fade*.42;
        ctx.strokeStyle=palette[s.color];
        ctx.lineWidth=radius>110?1.5:1;
        ctx.beginPath();
        ctx.moveTo(tx,ty);
        ctx.quadraticCurveTo((tx+px)/2,ty+(py-ty)*.5-gravity*(age-past)**2,px,py);
        ctx.stroke();
        ctx.globalAlpha=fade*.6;
        ctx.beginPath();
        ctx.moveTo(tx*.32+px*.68,ty*.32+py*.68);
        ctx.lineTo(px,py);
        ctx.stroke();
        const flicker=.72+.28*Math.sin(24*age+s.phase);
        ctx.globalAlpha=fade*flicker;
        ctx.drawImage(lights[s.color],px-size/2,py-size/2,size,size);
        ctx.fillStyle='#fff6cf';
        const core=r.shape ? size*.065 : 1.2;
        ctx.fillRect(px-core,py-core,core*2,core*2);
        const secondary=age-.58-s.phase*.045;
        if(s.split && secondary>0 && secondary<.72){
          const spread=radius*.19*(1-Math.exp(-5*secondary));
          ctx.globalAlpha=(1-secondary/.72)*.95;
          for(const ray of rays){
            const sx=px+spread*ray.x,sy=py+spread*ray.y;
            ctx.drawImage(lights[5],sx-5,sy-5,10,10);
          }
        }
        if(!compact && age>.15){
          ctx.globalAlpha=fade*.38;
          ctx.drawImage(lights[s.color],(px+tx-size)/2,(py+ty-size)/2,size,size);
        }
      }
    }
    ctx.restore();
  }
  return {launch,launchShape,draw,clear(){rockets.length=0;},get active(){return rockets.length;}};
}
