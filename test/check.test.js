'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {spawnSync}=require('node:child_process'),{resolve}=require('node:path');
const {readFileSync}=require('node:fs'),vm=require('node:vm');
const {run}=require('../runner'),{policy,scenarios,circle,demoHash,pool}=require('../fixtures');
const good=require('../adapters/reference'),bad=require('../adapters/buggy');
const {units,decimal,makeJournal}=require('../journal');
const {build}=require('../scripts/build-web');
const {model}=require('../web/replay-model');
const {fetchProof,replayProof,validateProof}=require('../evidence');
const {makeServer}=require('../scripts/serve');
const proof=require('../evidence/testnet.json'),publicProof=require('../evidence/mainnet.json');
function cli(...args){const child=spawnSync(process.execPath,['check.js',...args],{cwd:resolve(__dirname,'..'),encoding:'utf8',timeout:10000});assert.ifError(child.error);return child;}
test('P0d — reference passes all 12 independent fixtures; counts from journal',async()=>{
 const r=await run(good);
 assert.deepEqual([r.total,r.passed,r.failed],[12,12,0]);
 assert.deepEqual(r.results.map(x=>x.actual.count),[1,1,0,2,2,0,0,1,2,1,2,0]);
 assert.deepEqual([...new Set(r.results.map(x=>x.group))].sort(),['Identify','Protect','Validate']);
});
test('P0a — faulty hash adapter misses second operation for precise reason',async()=>{
 const r=await run(bad),row=r.results[8];
 assert.deepEqual(r.results.filter(x=>!x.pass).map(x=>x.id),[9]);
 assert.deepEqual([row.expected.count,row.actual.count],[2,1]);
 assert.deepEqual([row.expected.totals[0].amount,row.actual.totals[0].amount],['103.48','102.55']);
 assert.deepEqual(row.actual.events[1],[{status:'duplicate',operationId:'283661119359664130',reason:'TX_HASH_ALREADY_CREDITED'}]);
 assert.ok(row.reasonCodes.includes('HASH_COLLISION_SKIPPED'));assert.ok(row.reasonCodes.includes('MISSING_CREDIT'));
});
test('P0b — correct adapter posts two distinct operation IDs and both amounts',async()=>{
 const row=(await run(good)).results[8];
 assert.equal(row.pass,true);assert.equal(row.actual.count,2);
 assert.deepEqual(row.actual.events.flat().map(x=>[x.operationId,x.amount,x.customer,x.status]),[['283661119359664129','102.55','Customer A','credit'],['283661119359664130','0.93','Customer A','credit']]);
 assert.equal(row.actual.totals[0].amount,'103.48');
});
test('P0c — repeated delivery records one 50 USDC entry and no additional credit',async()=>{
 const row=(await run(good)).results[9];
 assert.equal(row.pass,true);assert.equal(row.actual.count,1);assert.equal(row.actual.totals[0].amount,'50.00');
 assert.equal(row.actual.events[1][0].reason,'OPERATION_ALREADY_CREDITED');assert.equal(row.actual.events[1][0].status,'duplicate');
});
test('issuer must match exact configured asset',async()=>{
 const {results}=await run(good);assert.equal(results[1].actual.events[0][0].issuer,circle);assert.equal(results[2].actual.events[0][0].reason,'ISSUER_NOT_ALLOWED');
});
test('text and large numeric memo pairs route to different customers; muxed route supported',async()=>{
 const {results}=await run(good);
 for(const i of [3,4])assert.deepEqual(results[i].actual.events.flat().map(x=>x.customer),['Customer A','Customer B']);
 assert.equal(results[7].actual.events[0][0].customer,'Customer B');
 assert.equal(scenarios(policy())[4].events[0].transaction.memo,'9007199254740993');
});
test('public fixture preserves observed IDs, amounts, asset issuer, hash but maps to synthetic pool',()=>{
 const ops=scenarios(policy())[8].events;
 assert.deepEqual(ops.map(x=>x.id),publicProof.operations.map(x=>x.id));
 assert.deepEqual(ops.map(x=>x.amount),publicProof.operations.map(x=>x.amount));
 for(const op of ops){assert.equal(op.transaction_hash,demoHash);assert.equal(op.to,pool);assert.equal(op.asset_issuer,circle);}
});
test('strict send and strict receive use received amounts/assets',async()=>{
 assert.deepEqual((await run(good)).results[10].actual.totals,[{amount:'8.72',asset:'USDC',issuer:circle},{amount:'13.01',asset:'XLM',issuer:null}]);
});
test('policy changes declared decisions without crediting invalid deposits',async()=>{
 const r=await run(good,{numeric:'review',issuer:'review',unknown:'reject',missing:'reject',unsupported:'review'});
 assert.equal(r.failed,0);assert.deepEqual([3,5,6,7,12].map(i=>r.results[i-1].actual.events[0][0].status),['review','review','reject','reject','review']);
});
test('invalid policies rejected',()=>{for(const invalid of [null,[],{typo:'reject'},{numeric:'ignore'},{issuer:'credit'},{unknown:'credit'}])assert.throws(()=>policy(invalid),/policy/i);});
test('decimal math does not use floating point or lose seven decimal places',()=>{
 assert.equal(decimal(units('9007199254740993.0000001')+units('0.0000002')),'9007199254740993.0000003');
 for(const x of [1,'1.00000001','1e-7','-1','0.1.1'])assert.throws(()=>units(x));
});
test('P2 — claimed return without journal entry cannot pass',async()=>{
 const r=await run(ctx=>async op=>({status:'credit',operationId:op.id,customer:'Customer A',asset:'XLM',issuer:null,amount:op.amount}));
 assert.equal(r.passed,0);assert.ok(r.results[0].reasonCodes.includes('MISSING_JOURNAL_ENTRY'));assert.equal(r.results[0].actual.count,0);
});
test('P2 — recorded ledger entry, not optimistic return, decides actual',async()=>{
 const r=await run(ctx=>{const deliver=good(ctx);return async op=>{await deliver(op);return {status:'reject'};}});
 assert.equal(r.failed,0); // misleading claimed return ignored
});
test('P2 — writes outside active delivery rejected and snapshots cannot mutate journal',()=>{
 const j=makeJournal();assert.throws(()=>j.ledger.credit({}),/active/);
 const mark=j.begin({transaction_hash:'x'});
 j.ledger.credit({operationId:'1',customer:'Customer A',asset:'XLM',issuer:null,amount:'1.0000001'});
 const snapshot=j.snapshot();snapshot[0].amount='999.00';
 assert.equal(j.end(mark)[0].amount,'1.0000001');
});
const original=op=>({operationId:op.id,customer:'Customer A',asset:'XLM',issuer:null,amount:op.amount});
const mutations={
 wrongCustomer:x=>({...x,customer:'Customer B'}),
 wrongOperation:x=>({...x,operationId:'99'}),
 wrongAsset:x=>({...x,asset:'BAD'}),
 wrongIssuer:x=>({...x,issuer:'wrong'}),
 wrongAmount:x=>({...x,amount:'1.0000002'}),
 duplicate:x=>[x,x],
 missing:()=>[],
 precision:x=>({...x,amount:'0.00000001'}),
 number:x=>({...x,amount:1}),
 zero:x=>({...x,amount:'0'}),
 exception:()=>{throw Error('adapter fault')}
};
for(const [label,mutate] of Object.entries(mutations)){
 test('P2 — detects recorded journal error: '+label,async()=>{
  const r=await run(ctx=>{const deliver=good(ctx);return async op=>{
   if(op.amount!=='1.0000001')return deliver(op);
   const m=mutate(original(op));for(const x of Array.isArray(m)?m:[m])ctx.ledger.credit(x);
  }});
  assert.deepEqual(r.results.filter(x=>!x.pass).map(x=>x.id),[1]);
 });
}
test('adapter cannot mutate independent expected policy',async()=>{
 const r=await run(ctx=>{ctx.policy.missing='reject';return good(ctx);});
 assert.deepEqual(r.results.filter(x=>!x.pass).map(x=>x.id),[6]);assert.equal(r.policy.missing,'review');
});
test('CLI default and negative exit codes and evidence',()=>{
 const normal=cli(),broken=cli('--adapter','./adapters/buggy.js');
 assert.equal(normal.status,0);assert.equal(normal.stdout.match(/^PASS /gm).length,12);
 assert.equal(broken.status,1);assert.match(broken.stdout,/FAIL 09/);assert.match(broken.stdout,/HASH_COLLISION_SKIPPED/);
});
test('CLI one-command demo detects deliberate failure and exits 0',()=>{
 const result=cli('--demo');assert.equal(result.status,0);assert.match(result.stdout,/103\.48 USDC/);assert.match(result.stdout,/102\.55 USDC/);assert.match(result.stdout,/0\.93 USDC missing.*DEMO PASS/);
});
test('CLI reports valid JSON for both adapters',()=>{
 for(const [adapter,failed] of [['reference',0],['buggy',1]]){
  const r=cli('--json','--adapter','./adapters/'+adapter+'.js');assert.equal(r.status,failed);assert.equal(r.stderr,'');
  const data=JSON.parse(r.stdout);assert.deepEqual([data.total,data.passed,data.failed],[12,12-failed,failed]);
  for(const row of data.results){assert.equal(row.actual.count,row.actual.events.flat().filter(x=>x.status==='credit').length);if(row.pass)assert.deepEqual(row.expected,row.actual);}
 }
});
test('CLI policy and usage errors',()=>{
 assert.equal(cli('--policy','test/policy.json').status,0);
 for(const args of [['--unknown'],['--demo','--json'],['--adapter','./missing.js'],['--policy','package.json']]){const r=cli(...args);assert.equal(r.status,2);assert.ok(r.stderr);}
});
test('P1 — testnet and public proof data replay both adapters',async()=>{
 for(const p of [proof,publicProof]){
  const example=await replayProof(p);assert.equal(example.operation.pass,true);assert.equal(example.hash.pass,false);
  assert.deepEqual(example.operation.actual.events.flat().map(x=>x.operationId),p.operations.map(x=>x.id));
  assert.equal(example.hash.actual.events[1][0].reason,'TX_HASH_ALREADY_CREDITED');
 }
});
test('UI replay single source: both themes use same model; rapid mode switching never contradicts',async()=>{
 for(const p of [proof,publicProof]){
  const example=await replayProof(p);
  for(const mode of ['operation','hash','operation','hash','operation']){
   const m=model(example,mode);
   assert.equal(m.passed,mode==='operation');
   assert.deepEqual(m.operations.map(x=>x.label),mode==='operation'?['Credited','Credited']:['Credited','Skipped']);
   assert.deepEqual([m.expected,m.actual,m.missing,m.count],mode==='operation'?['103.48','103.48','0.00',2]:['103.48','102.55','0.93',1]);
  }
 }
});
test('UI refuses inconsistent passing report instead of rendering contradictory state',async()=>{
 const example=await replayProof(proof);example.operation.actual.events[1]=example.hash.actual.events[1];
 assert.throws(()=>model(example,'operation'),/Inconsistent/);
});
test('generated browser report matches freshly computed journal data exactly',async()=>{
 const box={window:{}};
 vm.runInNewContext(readFileSync(resolve(__dirname,'../web/report-data.js'),'utf8'),box);
 assert.deepEqual(JSON.parse(JSON.stringify(box.window.XETLO_REPORT)),await build());
});
function mockFetcher(p){
 return async url=>{assert.ok(url.startsWith('https://horizon-testnet.stellar.org/transactions/'+p.hash));
  return new Response(JSON.stringify(url.includes('/operations?')?{_embedded:{records:p.operations}}:{hash:p.hash,successful:true,operation_count:2,created_at:p.createdAt,ledger:p.ledger}),{status:200});};
}
test('P3 — import validates hash/network, fetches exact Horizon URLs and replays',async()=>{
 const imported=await fetchProof('testnet',proof.hash,mockFetcher(proof));const example=await replayProof(imported,'imported');
 assert.equal(example.origin,'imported');assert.equal(model(example,'hash').missing,'0.93');
});
test('P3 — invalid inputs never make a network request',async()=>{
 let calls=0;const f=async()=>{calls++;throw Error('unexpected')};
 for(const [n,h] of [['http://evil.test',proof.hash],['testnet','invalid'],['testnet',proof.hash+'/operations']])await assert.rejects(fetchProof(n,h,f));
 assert.equal(calls,0);
});
test('P3 — unsupported/mismatched asset, destination, op IDs and non-payment rejected',()=>{
 for(const mutate of [p=>{p.operations[1].type='invoke_host_function'},p=>{p.operations[1].to=p.operations[1].from},p=>{p.operations[1].id=p.operations[0].id},p=>{p.operations[1].asset_type='credit_alphanum4'},p=>{p.operations.push(p.operations[0])}]){
  const p=structuredClone(proof);mutate(p);assert.throws(()=>validateProof(p));
 }
});
test('P3 — Horizon 404 returns a clear error',async()=>{
 await assert.rejects(fetchProof('testnet',proof.hash,async()=>new Response('{}',{status:404})),/Horizon HTTP 404/);
});
test('P3 — local import endpoint is read-only and returns generated replay',async()=>{
 const server=makeServer(mockFetcher(proof));
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 try{const url='http://127.0.0.1:'+server.address().port;
  const res=await fetch(url+'/api/import?network=testnet&hash='+proof.hash);assert.equal(res.status,200);
  assert.equal(model((await res.json()).example,'hash').actual,'102.55');
  assert.equal((await fetch(url+'/api/import?network=testnet&hash=bad')).status,400);
  assert.equal((await fetch(url+'/api/import',{method:'POST'})).status,405);
 }finally{await new Promise(r=>server.close(r));}
});
