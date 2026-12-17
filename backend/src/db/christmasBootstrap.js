const {db}=require('./database');
const {createChristmasFestival,initialTemplates}=require('../services/christmasConfig');

// Called only by the scoped server entry point after its validated connection.
module.exports=async function christmasBootstrap(){
  const festival=createChristmasFestival();
  await db.ensureChristmasIndexes();
  const now=new Date().toISOString();
  const session=db.client.startSession();
  try{
    await session.withTransaction(async()=>{
      const add=(collection,row,scope)=>db.collection(collection).updateOne(
        {_id:row.id,...scope},
        {$setOnInsert:{...row,createdAt:now,updatedAt:now,bootstrapVersion:'christmas-2027-v1'}},
        {upsert:true,session});
      await add('festivals',festival,{eventId:festival.eventId});
      for(const item of initialTemplates())await add('templates',item,{festivalId:festival.id,type:item.type});
    });
  }finally{await session.endSession();}
};
