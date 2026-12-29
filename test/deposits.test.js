const test = require('node:test');
const assert = require('node:assert/strict');
const verify = require('../web/deposits');
const record = require('../web/deposits.json');
const events = record.response.result.events;
test('Soroban receipts reconcile to successful transactions',()=>{
  let sum = 0n;
  for(const [i,e] of verify(record,events).entries()){
    const tx = require('../proof/deposit'+(i+1)+'.json');
    assert.equal(tx.status,'SUCCESS');
    assert.equal(tx.txHash,e.txHash);
    assert.equal(tx.ledger,e.ledger);
    sum += e.amount;
    assert.equal(e.balance,sum);
  }
});
test('Refuse missing, malformed or unrelated deposits',()=>{
  assert.throws(()=>verify(record,events.slice(1)));
  for(const change of [{value:'AAAA'},{txHash:'x'},{contractId:'x'},{topic:[]},{value:events[1].value}]){
    assert.throws(()=>verify(record,[{...events[0],...change},events[1]]));
  }
});
test('Server uses fixed testnet filter and never serves cached success on RPC error',async t=>{
  let offline=false, request;
  const server=require('../scripts/serve').makeServer(async (url,options)=>{
    request=[url,JSON.parse(options.body)];
    if(offline) throw Error('offline');
    return Response.json(record.response);
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  t.after(()=>server.close());
  const url='http://127.0.0.1:'+server.address().port+'/api/deposits?contract=ignored';
  assert.deepEqual((await (await fetch(url)).json()).events,events);
  assert.equal(request[0],'https://soroban-testnet.stellar.org');
  assert.equal(request[1].method,'getEvents');
  assert.deepEqual(request[1].params,record.params);
  offline=true;
  assert.equal((await fetch(url)).status,502);
});
test('static site reads exact historical filter directly with no local backend',async()=>{
  const rows=await verify.checkLive(record,false,async(url,init)=>{
    assert.equal(url,'https://soroban-testnet.stellar.org');
    assert.deepEqual(JSON.parse(init.body),{jsonrpc:'2.0',id:1,method:'getEvents',params:record.params});
    return Response.json({jsonrpc:'2.0',id:1,result:{events}});
  });
  assert.deepEqual(rows,events);
});
test('static RPC rejects expired history, offline, HTML and mismatched receipts',async()=>{
  for(const [res,reason] of [
    [()=>Response.json({error:{message:'ledger outside retention'}}),/retention/],
    [()=>{throw Error('offline')},/could not reach/],
    [()=>new Response('<!doctype html>'),/non-JSON/],
    [()=>Response.json({jsonrpc:'2.0',id:1,result:{events:[]}}),/expired/],
    [()=>Response.json({jsonrpc:'2.0',id:1,result:{events:events.slice().reverse()}}),/identity/]
  ]) await assert.rejects(verify.checkLive(record,false,res),reason);
});
test('missing local backend explains HTML fallback without a JSON parse error',async()=>{
  await assert.rejects(verify.checkLive(record,true,async()=>new Response('<!doctype html>')),/Local RPC route unavailable/);
});
