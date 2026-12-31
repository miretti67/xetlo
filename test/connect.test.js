'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {makeDeposits, verdict, normalizeCredits, validateBase, runCheck, sampleHandler} = require('../web/connect');
const expected = makeDeposits();
const [one,two] = expected;
const base = 'https://staging.example.com';
const options = {base, confirmed:true, origin:'http://127.0.0.1:4173'};
test('synthetic pair has fresh identifiers and one shared hash and customer',()=>{
  const next = makeDeposits();
  assert.notEqual(one.run_id,next[0].run_id);
  assert.notEqual(one.tx_hash,next[0].tx_hash);
  assert.match(one.tx_hash,/^[a-f0-9]{64}$/);
  assert.notEqual(one.operation_id,two.operation_id);
  assert.deepEqual({...two,operation_id:one.operation_id,amount:one.amount},one);
  assert.deepEqual(expected.map(e=>e.amount),['102.55','0.93']);
  assert.equal(one.memo,one.customer_ref);
  assert.equal(one.synthetic,true);
  assert.equal(one.network,'testnet');
  assert.equal(one.asset_issuer,null);
});
test('exact, unordered decimal strings with trailing zeros pass',()=>{
  assert.equal(verdict(expected,[{...two,amount:'0.9300000'},one]).pass,true);
});
for(const [issue,rows] of [
  ['missing',[one]], ['duplicate',[one,two,two]], ['wrong customer',[one,{...two,customer_ref:'other'}]],
  ['wrong amount',[one,{...two,amount:'0.93000000000000001'}]], ['wrong asset',[one,{...two,asset_code:'USDC'}]],
  ['wrong asset issuer',[one,{...two,asset_issuer:'G'}]], ['wrong transaction',[one,{...two,tx_hash:'other'}]],
  ['extra',[one,two,{...two,operation_id:'3'}]], ['zero',[]]
]) test('verdict rejects '+issue,()=>{
  const result=verdict(expected,rows);
  assert.equal(result.pass,false);
  assert.match(result.issues.join(' '),new RegExp(issue.replace(' issuer',''),'i'));
});
test('credits envelope and bare array normalize identically',()=>{
  assert.deepEqual(normalizeCredits({run_id:one.run_id,credits:expected},one.run_id),normalizeCredits(expected,one.run_id));
});
test('reject a different run, unsafe numeric types and incomplete credit fields',()=>{
  for(const data of [{run_id:'old',credits:[]},[{...one,run_id:'old'}],[{...one,amount:102.55}],
    [{...one,operation_id:1}],[{...one,amount:'0.93e0'}],[null],{},null,{credits:[]},[{}]]) {
    assert.throws(()=>normalizeCredits(data,one.run_id),/schema|run_id/);
  }
});
for(const sample of ['correct','faulty']) test('sample '+sample+' follows the full protocol',async()=>{
  const r=await runCheck({sample,fetcher:()=>assert.fail('external call')});
  assert.equal(r.pass,sample==='correct');
  assert.deepEqual(r.trace.map(t=>t.method),['POST','POST','POST','GET']);
  assert.equal(r.actual.length,r.pass?2:1);
  assert.equal(r.actual[0].amount,'102.55');
  if(!r.pass) assert.match(r.issues.join(' '),/0.93.*hash collision/);
});
test('external protocol uses exact routes, no credentials and isolates repeat runs',async()=>{
  const mock=sampleHandler('correct');
  const fetcher=async(url,init)=>{
    assert.equal(init.credentials,'omit');
    assert.equal(init.redirect,'error');
    if(init.method==='POST') assert.equal(init.headers['Content-Type'],'application/json');
    return mock(url,init);
  };
  for(let i=0;i<2;i++){
    const r=await runCheck({...options,fetcher});
    assert.equal(r.pass,true);
    assert.deepEqual(r.trace.map(t=>t.url),[base+'/test/deposit-event',base+'/test/deposit-event',base+'/test/deposit-event',base+'/test/credits?run_id='+r.expected[0].run_id]);
  }
});
test('URL validation accepts HTTPS and exact HTTP loopback hosts only',()=>{
  for(const url of [base,base+'/v1','http://localhost:3000','http://127.0.0.1']) assert.equal(validateBase(url+'/'),url);
  for(const url of ['http://staging.example.com','http://localhost.evil','http://127.1','http://[::1]']) assert.throws(()=>validateBase(url),/HTTPS/);
  for(const url of ['bad','ftp://host','https://','https://user:secret@host',base+'?key=1',base+'#token']) assert.throws(()=>validateBase(url),/Invalid URL/);
});
test('no requests before consent or for invalid endpoints',async()=>{
  for(const overrides of [{confirmed:false},{base:'bad'},{base:'http://example.com'}]){
    const r=await runCheck({...options,...overrides});
    assert.equal(r.trace.length,0);
    assert.equal(r.pass,undefined);
    assert.ok(r.error);
  }
});
for(const [index,step] of ['POST operation 1','POST operation 2','POST retry operation 1','GET credits'].entries()){
  test('timeout at '+step+' aborts and yields no verdict',async()=>{
    let i=0;
    const fetcher=async(url,{signal})=>i++===index?new Promise((resolve,reject)=>signal.addEventListener('abort',()=>reject(signal.reason))):Response.json({});
    const r=await runCheck({...options,fetcher,timeout:10});
    assert.match(r.error,new RegExp(step+': .*Timed out'));
    assert.equal(r.pass,undefined);
    assert.equal(r.trace.length,index+1);
  });
}
test('network error explains CORS with page origin',async()=>{
  const r=await runCheck({...options,fetcher:async()=>{throw TypeError('fetch failed')}});
  assert.match(r.error,/browser blocked/);
  for(const value of [options.origin,'OPTIONS','Access-Control-Allow-Headers: Content-Type','POST, GET, OPTIONS']) assert.ok(r.error.includes(value));
  assert.equal(r.pass,undefined);
});
test('HTTP status with truncated body',async()=>{
  const r=await runCheck({...options,fetcher:async()=>new Response('bad'.repeat(200),{status:503})});
  assert.match(r.error,/HTTP 503: .*bad.*…/);
  assert.equal(r.trace[0].response.length,301);
  assert.equal(r.pass,undefined);
});
for(const [body,error] of [['oops',/Non-JSON/],['{"bad":1}',/schema/],['[]',null]]){
  test('GET credits handles '+body,async()=>{
    const fetcher=async(url,{method})=>method==='POST'?new Response(null,{status:204}):new Response(body);
    const r=await runCheck({...options,fetcher});
    if(error){assert.match(r.error,error);assert.equal(r.pass,undefined);}
    else {assert.equal(r.pass,false);assert.match(r.issues[0],/Zero credits/);}
  });
}

test('1, 2, 1 retry uses the identical serialized event and keeps two expectations',async()=>{
  const writes=[];
  const handle=sampleHandler('correct');
  const r=await runCheck({...options,fetcher:(url,init)=>{
    if(init.method==='POST') writes.push(init.body);
    else assert.equal(writes.length,3);
    return handle(url,init);
  }});
  assert.equal(r.pass,true);
  assert.equal(writes[0],writes[2]);
  assert.notEqual(writes[0],writes[1]);
  assert.equal(r.expected.length,2);
  assert.equal(r.actual.length,2);
});
test('append-only external adapter fails despite successful acknowledgments',async()=>{
  const ledger=[];
  const r=await runCheck({...options,fetcher:async(url,init)=>{
    if(init.method==='GET') return Response.json(ledger);
    ledger.push(JSON.parse(init.body));
    return new Response(null,{status:204});
  }});
  assert.equal(r.actual.length,3);
  assert.equal(r.pass,false);
  assert.match(r.issues.join(' '),/Operation 1 has duplicate credits/);
});
test('blind sample overcredits while hash-only sample loses the second payment',async()=>{
  const blind=await runCheck({sample:'blind'});
  const faulty=await runCheck({sample:'faulty'});
  assert.deepEqual([blind.pass,blind.actual.length,faulty.pass,faulty.actual.length],[false,3,false,1]);
  assert.match(blind.issues.join(' '),/duplicate/);
  assert.match(faulty.issues.join(' '),/missing/);
});
test('credit comparison accepts reordered rows but rejects duplicate substitution at count two',()=>{
  assert.equal(verdict(expected,[two,one]).pass,true);
  assert.equal(verdict(expected,[one,one]).pass,false);
});

test('built-in sample inputs, outcomes and request traces are exactly reproducible', async () => {
  for (const sample of ['correct', 'faulty', 'blind']) {
    const first = await runCheck({sample, fetcher: () => assert.fail('external call')});
    const second = await runCheck({sample, fetcher: () => assert.fail('external call')});
    assert.deepEqual(second, first);
    assert.deepEqual(second.expected.map(op => op.amount), ['102.55', '0.93']);
    assert.equal(second.pass, sample === 'correct');
    assert.equal(second.actual.length, {correct:2,faulty:1,blind:3}[sample]);
  }
});
