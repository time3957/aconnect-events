const assert=require('node:assert/strict');
const {randomBytes}=require('node:crypto');
const {initialTemplates}=require('../backend/src/services/christmasConfig');

const thai=['สุขสันต์วันคริสต์มาส','ส่งความสุขถึงทุกคน','สวัสดีปีใหม่ 2027','ขอบคุณที่อยู่เคียงข้างกัน','ขอให้ทุกเช้าเป็นวันดี','ขอให้ปีนี้เต็มไปด้วยสีสัน','ขอให้มีเวลาพักผ่อน','ขอให้ทุกความฝันเป็นจริง','ยินดีกับทุกก้าวที่ผ่านมา','ส่งกำลังใจให้เสมอ'];
const english=['Merry Christmas','Happy New Year','Cheers to 2027','Warm wishes from afar','Season’s greetings','To a bright new chapter','Sending joy your way','Thank you for a wonderful year','Happy holidays','Here’s to new adventures'];
const ends=['ขอให้สุขภาพแข็งแรง','ขอให้หัวเราะได้ทุกวัน','ขอให้พบเพื่อนดี ๆ','เดินทางปลอดภัยนะ','ขอให้มีแต่ข่าวดี','สุขใจตลอดปี','ขอให้ได้ลองสิ่งใหม่','ขอให้ได้ทำสิ่งที่รัก','Enjoy every little moment','May your home be full of laughter','Wishing you health and peace','Take time to celebrate','May kindness find you','May your dreams come true','Stay curious and brave'];
const types=initialTemplates().filter(t=>t.type==='ORNAMENT');
module.exports=function treeData(ctx,run){
  const {db,festivalId}=ctx;
  assert.equal(db.database.databaseName,'phase2_isolated');
  assert.match(ctx.base,/^http:\/\/127\.0\.0\.1:\d+\/events$/);
  assert.equal(festivalId,'fest_xmas_2027');
  assert.match(run,/^TREE\d+$/);
  const records=db.collection('releases');
  const scope={festivalId,testRunId:run,type:'ORNAMENT'};
  const epoch=Date.now()-2000000;
  return {
    async add(start,n){
      const rows=[];
      for(let i=start;i<n;i++){
        const id=run+'-'+String(i+1).padStart(4,'0'),guestId='fixture-'+id;
        const greeting=(i%2?english:thai)[Math.floor(i/2)%10];
        const createdAt=new Date(epoch+i*1000).toISOString();
        rows.push({...scope,id,_id:id,guestId,createdAt,updatedAt:createdAt,
          templateId:types[i%types.length].id,defaultAvatarId:'avatar_star',
          nickname:'Winter '+(i+1),wishText:greeting+' · '+ends[Math.floor(i/20)%ends.length]+' #'+(i+1),
          lookupCode:randomBytes(16).toString('hex'),visibility:'PUBLIC',moderationStatus:'APPROVED',
          christmasQuotaHeld:true,christmasQuotaSubject:'guest:'+guestId});
      }
      await records.insertMany(rows);
      assert.equal(await records.countDocuments(scope),n);
      return rows;
    },
    async snapshot(){return records.find(scope).sort({createdAt:1}).toArray();},
    async cleanup(){
      const {deletedCount}=await records.deleteMany(scope);
      assert.equal(await records.countDocuments(scope),0);
      console.log('Removed',deletedCount,'ornaments for',run);
    }
  };
};
