'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const { fetchProof, replayProof } = require('../evidence');
const { model } = require('../web/replay-model');
const { readEvents, NATIVE, PAGE, decode } = require('../web/soroban');
const { runCheck, verdict, makeDeposits } = require('../web/connect');
const proof = require('../evidence/testnet.json');
const event = require('../evidence/soroban-testnet.json').response.result.events[0];
const root = path.resolve(__dirname, '..');
const source = file => fs.readFileSync(path.join(root, file), 'utf8');

test('version, navigation, real evidence, adapter and flow agree', () => {
  const html = source('web/index.html');
  assert.match(html, /local testing toolkit for Stellar fintech developers/);
  assert.ok(html.includes('Xetlo v' + require('../package.json').version));
  assert.doesNotMatch(html, /in development|Two deposits/i);
  assert.match(html, /proposed HTTP adapter/);
  const links = html.match(/id="navLinks">(.+?)<\/div>/)[1];
  assert.deepEqual([...links.matchAll(/<a href="#(.*?)">(.*?)<\/a>/g)].map(m => m[2]),
    ['Overview', 'Demo', 'Get started', 'Docs']);
  assert.deepEqual([...html.matchAll(/<section class="[^"]+" id="(.*?)"/g)].map(m => m[1]),
    ['top', 'how', 'demo', 'start-testing', 'local', 'integration', 'connect', 'technical', 'coverage', 'evidence', 'import', 'soroban']);
  for (const [, id] of html.matchAll(/href="#([^"]+)"/g)) assert.ok(html.includes('id="' + id + '"'), id);
  const ids = [...html.matchAll(/\bid="([^"]+)"/g)].map(m => m[1]);
  assert.equal(new Set(ids).size, ids.length);
});

test('replay refuses hidden duplicate credits, wrong asset totals and fabricated amounts', async () => {
  const original = await replayProof(proof);
  for (const modify of [
    data => data.events[0].push(data.events[0][0]),
    data => data.events.push([]),
    data => data.totals.push(data.totals[0]),
    data => data.totals[0].asset = 'USDC',
    data => data.totals[0].issuer = 'G'
  ]) {
    const example = structuredClone(original);
    modify(example.operation.actual);
    assert.throws(() => model(example, 'operation'), /Inconsistent/);
  }
  const example = structuredClone(original);
  example.operation.expected.totals[0].amount = example.operation.actual.totals[0].amount = '1.00';
  assert.throws(() => model(example, 'operation'), /Inconsistent/);
});

function lookup(transaction = {}, operations = proof.operations) {
  const tx = {hash:proof.hash, successful:true, operation_count:2, created_at:proof.createdAt, ...transaction};
  return fetchProof('testnet', proof.hash, async url => Response.json(url.includes('/operations?')
    ? {_embedded:{records:operations}} : tx));
}
test('Horizon rejects malformed timestamps, missing records, failed tx and wrong operation count', async () => {
  for (const change of [{operation_count:1}, {operation_count:3}, {successful:false}, {hash:'wrong'}]) {
    await assert.rejects(lookup(change), /successful transaction with exactly two/);
  }
  await assert.rejects(lookup({created_at:null}), /timestamp/);
  await assert.rejects(lookup({}, [null, null]), /no operations/);
  await assert.rejects(lookup({}, [proof.operations[0]]), /exactly two payment/);
  await assert.rejects(lookup({}, [{...proof.operations[0],asset_code:'USD'},proof.operations[1]]), /native XLM/);
});
test('Horizon distinguishes wrong network, upstream errors, timeout and malformed JSON', async () => {
  for (const [response, pattern] of [
    [new Response(null,{status:404}), /not found on selected network/],
    [new Response(null,{status:429}), /HTTP 429/],
    [new Response('html'), /invalid JSON/],
    [new DOMException('timeout','TimeoutError'), /timed out/],
    [new TypeError('offline'), /network request failed/]
  ]) {
    await assert.rejects(fetchProof('public',proof.hash,async url => {
      assert.ok(url.startsWith('https://horizon.stellar.org/'));
      if (response instanceof Error) throw response;
      return response.clone();
    }),pattern);
  }
});
test('numeric precision and cross-run data cannot pass even at verdict boundary', () => {
  const ops = makeDeposits();
  for (const change of [{amount:102.55},{amount:'102.55.0'},{amount:'102.5499999999999999'},{run_id:'old'}]) {
    assert.equal(verdict(ops, [{...ops[0],...change},ops[1]]).pass, false);
  }
});
test('credits lookup refuses a mismatched envelope, including zero rows', async () => {
  const result = await runCheck({base:'https://example.test', confirmed:true,
    fetcher:async () => Response.json({run_id:'different', credits:[]})});
  assert.equal(result.pass, undefined);
  assert.match(result.error,/GET credits.*different run_id/);
});
test('a non-JSON POST response stops before any additional writes', async () => {
  const result = await runCheck({base:'https://example.test', confirmed:true,
    fetcher:async () => new Response('<html>unexpected login</html>')});
  assert.equal(result.pass, undefined);
  assert.match(result.error,/POST operation 1.*Non-JSON/);
  assert.equal(result.trace.length, 1);
});
test('body read timeout aborts even when response headers have arrived', async () => {
  const result = await runCheck({base:'https://example.test', confirmed:true, timeout:15,
    fetcher:async (url, {signal}) => ({ok:true,status:200,text:() => new Promise((resolve,reject) => {
      signal.addEventListener('abort',() => reject(signal.reason));
    })})});
  assert.match(result.error,/POST operation 1.*Timed out/);
  assert.equal(result.pass, undefined);
});
test('real Node sample, preflight, run isolation and operation idempotency', {timeout:8000}, async t => {
  const context = {window:{}};
  vm.runInNewContext(source('web/handler-source.js'), context);
  assert.equal(context.window.XETLO_HANDLER, source('sample-handler.cjs'));
  const origin = 'http://127.0.0.1:4173';
  const child = spawn(process.execPath,['sample-handler.cjs'], {cwd:root,env:{...process.env,XETLO_PORT:'0',XETLO_ORIGIN:origin}});
  t.after(() => child.kill());
  const [ready] = await once(child.stdout,'data');
  const base = ready.toString().match(/http:\/\/127\.0\.0\.1:\d+/)[0];
  const preflight = await fetch(base+'/test/deposit-event',{method:'OPTIONS',headers:{origin}});
  assert.equal(preflight.status,204);
  for (const [header,value] of Object.entries({'origin':origin,methods:'POST, GET, OPTIONS',headers:'Content-Type'})) {
    assert.equal(preflight.headers.get('access-control-allow-'+header),value);
  }
  const fetcher = (url,init) => fetch(url,{...init,headers:{...init.headers,origin}});
  const first = await runCheck({base,confirmed:true,origin,fetcher});
  assert.equal(first.pass,true,first.error);
  const second = await runCheck({base,confirmed:true,origin,fetcher});
  assert.equal(second.pass,true,second.error);
  const post = body => fetcher(first.trace[0].url,{method:'POST',body:JSON.stringify(body)});
  assert.equal((await post(first.expected[0])).status,200);
  assert.equal((await post({...first.expected[0],synthetic:false})).status,400);
  const data = await (await fetcher(first.trace[3].url,{})).json();
  assert.deepEqual(data.credits,first.actual);
  assert.notEqual(data.run_id,second.expected[0].run_id);
  assert.equal((await fetch(base+'/test/credits',{headers:{origin:'https://wrong.example'}})).status,403);
});
test('Soroban rejects stalled cursors, changed filters and mismatched RPC ids', async () => {
  const previous={contract:NATIVE,start:event.ledger-10,end:event.ledger+10,transfers:false,cursor:'stuck'};
  const result={events:Array(PAGE).fill(event),cursor:'stuck'};
  const fetcher=async()=>Response.json({jsonrpc:'2.0',id:1,result});
  await assert.rejects(readEvents({contract:NATIVE,previous,fetcher}),/same cursor/);
  await assert.rejects(readEvents({contract:NATIVE,previous,fetcher,transfers:true}),/fresh query/);
  await assert.rejects(readEvents({contract:NATIVE,fetcher:async()=>Response.json({jsonrpc:'2.0',id:2,result})}),/Invalid RPC/);
});
test('Soroban displays signed integers losslessly and malformed text as XDR', () => {
  const bytes = Buffer.alloc(20,255);
  bytes.writeUInt32BE(10);
  assert.equal(decode(bytes.toString('base64')),'i128 · -1');
  bytes.fill(0,4,5);
  assert.equal(decode(bytes.toString('base64')),'i128 · '+(2n**120n-1n));
  for(const raw of ['AAAADgAAAAH/AAAA','AAAADwAAAAFhAAAB','AAAAAQAAAAE='])assert.equal(decode(raw),'XDR · '+raw);
});
