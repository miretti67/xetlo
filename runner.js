'use strict';
const {isDeepStrictEqual}=require('node:util');
const {pool,circle,customers,policy,scenarios}=require('./fixtures');
const {makeJournal,units,decimal}=require('./journal');
function summarize(events) {
  let count=0; const totals=new Map();
  for(const entry of events.flat()){
    if(entry.status!=='credit')continue;
    count++;
    const key=JSON.stringify([entry.asset,entry.issuer]);
    totals.set(key,(totals.get(key)||0n)+units(entry.amount));
  }
  return {count,totals:[...totals].map(([key,sum])=>{const [asset,issuer]=JSON.parse(key);return {asset,issuer,amount:decimal(sum)}}),events};
}
function expectedEntry(action,op){
  return {status:action.status,operationId:op.id,...(action.status==='credit'?{customer:action.customer,asset:action.asset,issuer:action.issuer,amount:decimal(units(action.amount))}:{}),reason:action.reason};
}
function reasons(expected,actual,error) {
  const codes=new Set();
  if(error)codes.add('ADAPTER_ERROR');
  expected.events.forEach((rows,index)=>{
    const got=actual.events[index]||[];
    if(isDeepStrictEqual(rows,got))return;
    if(got.some(x=>x.reason==='TX_HASH_ALREADY_CREDITED')&&rows.some(x=>x.status==='credit'))codes.add('HASH_COLLISION_SKIPPED');
    if(!got.length)codes.add('MISSING_JOURNAL_ENTRY');
    if(got.filter(x=>x.status==='credit').length<rows.filter(x=>x.status==='credit').length)codes.add('MISSING_CREDIT');
    if(got.filter(x=>x.status==='credit').length>rows.filter(x=>x.status==='credit').length)codes.add('EXTRA_CREDIT');
    for(const row of rows){
      const credit=got.find(x=>x.status==='credit');
      if(row.status==='credit'&&credit){
        if(row.operationId!==credit.operationId)codes.add('WRONG_OPERATION');
        if(row.customer!==credit.customer)codes.add('WRONG_CUSTOMER');
        if(row.amount!==credit.amount)codes.add('WRONG_AMOUNT');
        if(row.asset!==credit.asset||row.issuer!==credit.issuer)codes.add('WRONG_ASSET_OR_ISSUER');
      }
    }
    codes.add('ENTRY_MISMATCH');
  });
  return [...codes];
}
async function run(create,overrides,demo=false,customCases=null) {
  const p=policy(overrides);
  const selected=customCases||scenarios(p).filter(s=>!demo||s.id===9);
  const results=[];
  for(const s of selected){
    const expected=summarize(s.expected.map((e,i)=>[expectedEntry(e,s.events[i])]));
    const events=[]; let error=null;const journal=makeJournal();
    try {
      const ctx={...structuredClone({pool,circle,customers,policy:p}),ledger:journal.ledger};
      const deliver=await create(ctx);
      if(typeof deliver!=='function')throw Error('Adapter factory must return a delivery function');
      for(const op of s.events){
        const mark=journal.begin(op);
        try{await deliver(structuredClone(op));}finally{events.push(journal.end(mark));}
      }
    }catch(e){error=String(e)}
    const actual=summarize(events);
    const pass=error===null&&isDeepStrictEqual(actual,expected);
    results.push({id:s.id,name:s.name,group:s.group,inputs:s.events.map(op=>({operationId:op.id,transactionHash:op.transaction_hash,amount:op.amount??null,asset:op.asset_type==='native'?'XLM':op.asset_code??null,issuer:op.asset_issuer??null,type:op.type})),pass,expected,actual,reasonCodes:pass?[]:reasons(expected,actual,error),error});
  }
  const passed=results.filter(r=>r.pass).length;
  return {policy:p,total:results.length,passed,failed:results.length-passed,results,source:'runner-owned simulated ledger journal'};
}
module.exports={run};
