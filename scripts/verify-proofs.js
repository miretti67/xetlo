'use strict';
// Read-only online verification. No account creation, keys, signing or submissions.
const assert=require('node:assert/strict');
const {fetchProof}=require('../evidence');
(async()=>{
 for(const local of [require('../evidence/testnet.json'),require('../evidence/mainnet.json')]){
  const observed=await fetchProof(local.network,local.hash);
  assert.deepEqual(observed.operations,local.operations);
  console.log('VERIFIED '+local.network+' '+local.hash+' — '+observed.operations.map(op=>op.id+' '+op.amount+' '+op.asset_code).join(' + '));
 }
})().catch(e=>{console.error('Verification stopped: '+e.message);process.exitCode=1});
