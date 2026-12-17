const styles=['golden_bloom','rainbow_burst','blue_star','heart_fireworks',
  'shooting_star','golden_rain','double_ring','snowflake_fireworks'];
const palette=['#ffaf35','#ff315d','#249eff','#19e7ae','#bb54ff','#ffe7a2'];
const turn=Math.PI*2;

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

export function fireworks({preview=false}={}){
  const rockets=[],lights=palette.map(glow);
  const compact=navigator.deviceMemory<=2;
  const rays=Array.from({length:compact?8:14},(_,i)=>{
    const a=turn*i/(compact?8:14);
    return {x:Math.cos(a),y:Math.sin(a)};
  });
  let serial=0;
  function launch(templateId){
    if(rockets.length>=3)return;
    const chosen=styles.indexOf(templateId?.replace(/^(?:s\d{4}_)?firework_/,''));
    const style=chosen<0?serial%styles.length:chosen;
    const sparks=[],side=serial++%2?1:-1;
    const count=compact?60:96;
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
        life:(style===5?2.05:1.55)+Math.random()*.4});
    }
    rockets.push({side,main,style,sparks,age:0,y:.302+Math.random()*.034});
  }

  function draw(ctx,dt,w,h){
    if(!rockets.length)return;
    const radius=preview?Math.min(w,h)*.39:Math.min(w*.188,h*.202);
    ctx.save();
    ctx.globalCompositeOperation='lighter';
    ctx.lineCap='round';
    for(let i=rockets.length-1;i>=0;i--){
      const r=rockets[i],x=preview?w/2:w*(.5+r.side*.292),y=preview?h*.47:h*r.y;
      r.age+=dt;
      const t=r.age-.55;
      if(t>=2.65){rockets.splice(i,1);continue;}
      // Keep the ascending trail briefly visible under the opening bloom.
      if(t<.32){
        for(let j=0;j<32;j++){
          const u=(j*.01-t)/.55;
          if(u<0 || u>1)continue;
          const px=x-r.side*radius*.32*u,py=y+radius*1.6*u*u;
          const size=15-j*.35;
          ctx.globalAlpha=(1-j/32)*.8;
          ctx.drawImage(lights[0],px-size/2,py-size/2,size,size);
        }
      }
      if(t<0)continue;
      const halo=radius*(.45+Math.min(t,1));
      ctx.globalAlpha=.55*Math.exp(-3*t);
      ctx.drawImage(lights[r.main],x-halo,y-halo,halo*2,halo*2);
      const gravity=radius*(r.style===5 ? .24 : .115);
      const size=Math.min(16,Math.max(9,radius*.105));
      for(const s of r.sparks){
        const age=t-s.delay;
        if(age<0 || age>=s.life)continue;
        const fade=Math.min(1,(s.life-age)*1.6);
        const dist=radius*(1-Math.exp(-3.7*age));
        const px=x+s.dx*dist,py=y+s.dy*dist+gravity*age*age;
        // Stretch the early rays, then let their tails catch up as the embers fall.
        const past=Math.max(age*.24,age-(r.style===5 ? .72 : .48));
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
        ctx.fillRect(px-1.2,py-1.2,2.4,2.4);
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
  return {launch,draw,clear(){rockets.length=0;}};
}
