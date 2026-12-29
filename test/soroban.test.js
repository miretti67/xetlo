'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {NATIVE:contract,readEvents,decode,PAGE}=require('../web/soroban');
const example=require('../evidence/soroban-testnet.json').response.result.events[0];
const end=example.ledger+50;
const rpc=result=>Response.json({jsonrpc:'2.0',id:1,result});
function mock(result,requests=[]){
  return async(url,init)=>{
    const request=JSON.parse(init.body);
    requests.push(request);
    assert.equal(url,'https://soroban-testnet.stellar.org');
    assert.equal(init.method,'POST');
    if(request.method==='getLatestLedger')return rpc({sequence:end});
    return rpc(result);
  };
}
test('contract shape and checksum validated before requests',async()=>{
  for(const id of ['C123','G'+contract.slice(1),contract.slice(0,-1)+'A']){
    await assert.rejects(readEvents({contract:id,fetcher:()=>assert.fail()}),/contract ID/);
  }
});
test('getEvents filters by contract over latest 100 ledgers and parses a real event',async()=>{
  const requests=[];
  const r=await readEvents({contract,fetcher:mock({events:[example]},requests)});
  assert.deepEqual(requests.map(q=>q.method),['getLatestLedger','getEvents']);
  assert.deepEqual(requests[1].params,{startLedger:end-99,endLedger:end+1,filters:[{type:'contract',contractIds:[contract]}],pagination:{limit:PAGE}});
  assert.deepEqual(r.events,[example]);
});
test('cursor omits incompatible ledger ranges, retains filters and excludes later ledgers',async()=>{
  const previous=await readEvents({contract,transfers:true,fetcher:mock({events:Array(PAGE).fill(example),cursor:'next'})});
  const requests=[];
  const r=await readEvents({contract,transfers:true,previous,fetcher:mock({events:[example,{...example,ledger:end+1}]},requests)});
  assert.equal(requests.length,1);
  assert.deepEqual(requests[0].params,{filters:require('../evidence/soroban-testnet.json').request.params.filters,pagination:{limit:PAGE,cursor:'next'}});
  assert.deepEqual(r.events,[example]);
  assert.equal(r.cursor,null);
});
test('empty window terminates even when RPC returns an end cursor',async()=>{
  const r=await readEvents({contract,fetcher:mock({events:[],cursor:'end'})});
  assert.deepEqual(r.events,[]);
  assert.equal(r.cursor,null);
});
test('reject malformed or mismatched event pages and retention gaps',async()=>{
  for(const result of [{},{events:[{}]},{events:[{...example,contractId:'unexpected'}]},{oldestLedger:end,events:[]}]){
    await assert.rejects(readEvents({contract,fetcher:mock(result)}),/Invalid|retention/);
  }
});
test('RPC error, HTTP, malformed JSON and offline errors are distinct',async()=>{
  for(const [fetcher,re] of [[async()=>Response.json({error:{message:'ledger out of range'}}),/retention/],
    [async()=>new Response('down',{status:503}),/HTTP 503/],[async()=>new Response('bad'),/non-JSON/],
    [async()=>{throw Error()},/could not reach/],[async()=>rpc({}),/Invalid latest ledger/]]){
    await assert.rejects(readEvents({contract,fetcher}),re);
  }
});
test('decode exact SCVals and preserve unsupported or malformed XDR',()=>{
  assert.equal(decode(example.topic[0]),'symbol · transfer');
  assert.equal(decode(example.topic[3]),'string · "native"');
  assert.equal(decode(example.value),'i128 · 1000000000');
  assert.match(decode(example.topic[1]),/^G[A-Z2-7]{55}$/);
  for(const x of ['AAAADwAAAAh0','AAAAEQ==','!invalid'])assert.equal(decode(x),'XDR · '+x);
});
