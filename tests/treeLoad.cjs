const assert=require('node:assert/strict');
const fs=require('node:fs');
const {setTimeout:delay}=require('node:timers/promises');
module.exports=async function load(ctx,run,guest){
  const fixture=require('./treeData.cjs')(ctx,run);
  const sizes=[['desktop',1366,768,60],['mobile',390,844,32],['tablet',768,1024,48],['wide',1920,1080,80]];
  let previous=0,oldest;
  try {
    for(const n of [10,100,300,1000]){
      const rows=await fixture.add(previous,n);
      oldest??=rows[0];previous=n;
      if(n===300){
        const snapshot=await fixture.snapshot();
        assert.equal(new Set(snapshot.map(row=>row.templateId)).size,8);
        fs.writeFileSync('evidence/tree-display/sample-300.json',JSON.stringify(snapshot,null,2));
      }
      for(const [name,w,h,capacity] of sizes.slice(0,n===300?4:2)){
        const user=await guest(name,w,h);
        try{
          const expected=Math.min(n,capacity);
          await user.count(expected);
          await user.shot(String(n));
          const points=await user.evaluate('dots');
          assert.equal(points.length,expected);
          for(const [x,y,width] of points) for(const [a,b,other] of points){
            if(x!==a||y!==b)assert.ok(Math.hypot(x-a,y-b)>=(width+other)/2);
          }
          if(n<=100)assert.equal(Object.keys(await user.read()).length,expected);
          console.log(name,n,'shown',expected,n<=100?'all clicked':'spacing OK');
          if(n!==1000)continue;
          const start=await user.evaluate('[framesDrawn,performance.now()]');
          await delay(2500);
          const fps=await user.evaluate(`(framesDrawn-${start[0]})*1000/(performance.now()-${start[1]})`);
          assert.ok(fps>=30);
          const signature="dots.map(([x,y,w,kind])=>[x,y,kind]).sort().map(v=>v.join(':'))";
          const initial=await user.evaluate(signature);
          await user.wait("performance.now()>20000",35000);
          assert.deepEqual(await user.evaluate(signature),initial);
          await user.wait("performance.now()>27000",12000);
          await user.count(expected);
          const next=await user.evaluate(signature);
          const replaced=next.filter(v=>!initial.includes(v)).length;
          assert.ok(replaced>0);
          await user.shot('1000-rotated');
          await user.click('#winter-find');
          await user.evaluate(`document.querySelector('[name=code]').value='${oldest.lookupCode}'`);
          await user.click('#winter-dialog form button');
          await user.wait('!!document.querySelector("#winter-highlight")');
          assert.equal(await user.evaluate('document.querySelector("dialog blockquote").textContent'),oldest.wishText);
          await user.shot('lookup');
          console.log(name,'FPS',fps.toFixed(1),'stable at 20s, different artwork at 27s:',replaced,'oldest lookup PASS');
        }finally{await user.close();}
      }
    }
  }finally{await fixture.cleanup();}
};
