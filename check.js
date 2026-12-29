#!/usr/bin/env node
'use strict';
const {parseArgs}=require('node:util');
const {resolve}=require('node:path');
const {readFileSync}=require('node:fs');
const {circle,demoHash}=require('./fixtures');
const {run}=require('./runner');
const reference=require('./adapters/reference'),buggy=require('./adapters/buggy');
function describe(side){
 return '['+side.count+' credits] '+side.events.map(rows=>rows.map(a=>a.status==='credit'?
  a.customer+' '+a.amount+' '+a.asset+(a.issuer===circle?'@Circle':a.issuer?'@'+a.issuer:'')+' ('+a.operationId+')':a.status+' ('+a.reason+')').join(' + ')||'no entry').join(' / ');
}
function render(report,name){
 console.log('Adapter: '+name+' | Simulated journal entries');
 for(const r of report.results){
  console.log((r.pass?'PASS ':'FAIL ')+String(r.id).padStart(2,'0')+' '+r.name+' ['+r.group+']');
  for(const label of ['expected','actual']){
   const side=r[label],total=side.totals.map(t=>t.amount+' '+t.asset).join(', ')||'0';
   console.log('  '+label.padEnd(8)+' '+describe(side)+' | total '+total);
  }
  if(r.reasonCodes.length)console.log('  reasons  '+r.reasonCodes.join(', '));
  if(r.error)console.log('  error    '+r.error);
 }
 console.log(report.passed+'/'+report.total+' passed, '+report.failed+' failed');
}
async function main(){
 const {values}=parseArgs({options:{adapter:{type:'string'},policy:{type:'string'},json:{type:'boolean'},demo:{type:'boolean'},help:{type:'boolean'}}});
 if(values.help){console.log('node check.js [--adapter file.js] [--policy file.json] [--json] | --demo');return 0;}
 if(values.demo){
  if(Object.keys(values).length!==1)throw Error('Use --demo alone');
  console.log('Xetlo | Replaying the public USDC evidence locally (synthetic customers)\n'+demoHash);
  const good=await run(reference,undefined,true),bad=await run(buggy,undefined,true);
  render(good,'reference / operation ID');console.log();render(bad,'negative control / transaction hash');
  let detected=!good.failed&&bad.failed===1&&bad.results[0].reasonCodes.includes('HASH_COLLISION_SKIPPED');
  const proofPath=resolve(__dirname,'evidence/testnet.json');
  if(require('node:fs').existsSync(proofPath)){
   const proof=JSON.parse(readFileSync(proofPath,'utf8'));
   const example=await require('./evidence').replayProof(proof);
   const pack=row=>({results:[row],total:1,passed:Number(row.pass),failed:Number(!row.pass)});
   console.log('\nXetlo | Verified testnet XLM payments; simulated ledger replay\n'+proof.hash);
   render(pack(example.operation),'reference / operation ID');
   render(pack(example.hash),'negative control / transaction hash');
   detected=detected&&example.operation.pass&&!example.hash.pass&&example.hash.reasonCodes.includes('HASH_COLLISION_SKIPPED');
  }
  console.log(detected?'Negative control detected: 0.93 USDC missing (expected failure); testnet replay matches. DEMO PASS':'DEMO FAIL');
  return detected?0:1;
 }
 const create=values.adapter?require(resolve(values.adapter)):reference;
 if(typeof create!=='function')throw Error('Adapter must export a factory function');
 const overrides=values.policy?JSON.parse(readFileSync(values.policy,'utf8')):undefined;
 const report=await run(create,overrides);
 if(values.json)console.log(JSON.stringify(report,null,2));else render(report,values.adapter??'reference');
 return report.failed?1:0;
}
main().then(code=>{process.exitCode=code}).catch(e=>{console.error(String(e));process.exitCode=2});
