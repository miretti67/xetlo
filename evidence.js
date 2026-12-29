'use strict';
const {pool,circle,customers}=require('./fixtures');
const {units}=require('./journal');
const {run}=require('./runner');
const reference=require('./adapters/reference'),buggy=require('./adapters/buggy');
const HOSTS=Object.freeze({testnet:'https://horizon-testnet.stellar.org',public:'https://horizon.stellar.org'});
const HASH=/^[a-fA-F0-9]{64}$/;
function validateProof(proof){
 if(!proof||!Object.hasOwn(HOSTS,proof.network)||!HASH.test(proof.hash)||proof.successful!==true)throw Error('Invalid or unsuccessful Stellar transaction');
 const ops=proof.operations;
 if(!Array.isArray(ops)||ops.length!==2)throw Error('Only transactions with exactly two payment operations are supported');
 const [a,b]=ops;
 for(const op of ops){
  if(op.transaction_hash!==proof.hash||op.transaction_successful!==true||op.type!=='payment'||typeof op.id!=='string'||!/^\d+$/.test(op.id)||!/^G[A-Z2-7]{55}$/.test(op.to)||!/^G[A-Z2-7]{55}$/.test(op.from)||units(op.amount)<=0n)throw Error('Unsupported or malformed payment operation');
  if(!((op.asset_type==='native'&&op.asset_code==='XLM'&&op.asset_issuer===null)||(proof.network==='public'&&op.asset_type==='credit_alphanum4'&&op.asset_code==='USDC'&&op.asset_issuer===circle)))throw Error('Only native XLM or the configured public-network Circle USDC asset is supported');
 }
 if(a.id===b.id||a.to!==b.to||a.asset_code!==b.asset_code||a.asset_issuer!==b.asset_issuer)throw Error('Payments must have distinct operation IDs, the same destination and the same asset');
 return proof;
}
function toCase(proof){
 validateProof(proof);
 return {id:9,name:'Two operations / one hash',group:'Protect',events:proof.operations.map(x=>({
  id:x.id,paging_token:x.id,transaction_hash:proof.hash,transaction_successful:true,
  type:'payment',type_i:1,to:pool,amount:x.amount,asset_type:x.asset_type,
  ...(x.asset_type==='native'?{}:{asset_code:x.asset_code,asset_issuer:x.asset_issuer}),
  transaction:{hash:proof.hash,successful:true,memo_type:'text',memo:customers[0].text,operation_count:2}
 })),expected:proof.operations.map(x=>({status:'credit',customer:'Customer A',asset:x.asset_code,issuer:x.asset_issuer,amount:x.amount,reason:'CREDIT_POSTED'}))};
}
async function replayProof(proof,origin='verified'){
 const scenario=toCase(proof);
 const [good,bad]=await Promise.all([run(reference,undefined,false,[scenario]),run(buggy,undefined,false,[scenario])]);
 return {origin,proof,operation:good.results[0],hash:bad.results[0]};
}
async function fetchProof(network,hash,fetcher=fetch){
 if(!Object.hasOwn(HOSTS,network)||typeof hash!=='string'||!HASH.test(hash))throw Error('Choose Testnet or Public and enter a 64-character hexadecimal transaction hash');
 hash=hash.toLowerCase();
 const host=HOSTS[network],get=async path=>{
  let res;
  try {res=await fetcher(host+path,{signal:AbortSignal.timeout(12000),redirect:'error',headers:{accept:'application/json'}});}
  catch(err){throw Error(err.name==='TimeoutError'?'Horizon lookup timed out. Retry the request.':'Horizon network request failed. Check connectivity and network selection.')}
  if(!res.ok)throw Error('Horizon HTTP '+res.status+(res.status===404?' — transaction not found on selected network':''));
  try {return await res.json();}
  catch(err){throw Error(err.name==='TimeoutError'?'Horizon lookup timed out. Retry the request.':'Horizon returned invalid JSON.')}
 };
 const [tx,page]=await Promise.all([get('/transactions/'+hash),get('/transactions/'+hash+'/operations?limit=3&order=asc')]);
 if(!tx||tx.hash!==hash||tx.successful!==true||tx.operation_count!==2)throw Error('A successful transaction with exactly two operations is required');
 if(typeof tx.created_at!=='string'||!Number.isFinite(Date.parse(tx.created_at)))throw Error('Horizon returned an invalid transaction timestamp');
 const raw=page?._embedded?.records;
 if(!Array.isArray(raw)||raw.some(op=>!op||typeof op!=='object'))throw Error('Horizon returned no operations');
 const operations=raw.map(x=>({id:x.id,transaction_hash:x.transaction_hash,transaction_successful:x.transaction_successful,type:x.type,amount:x.amount,asset_type:x.asset_type,asset_code:x.asset_type==='native'?(x.asset_code??'XLM'):x.asset_code,asset_issuer:x.asset_issuer??null,from:x.from,to:x.to,created_at:x.created_at}));
 const proof={network,hash,successful:true,createdAt:tx.created_at,ledger:tx.ledger,source:operations[0]?.from,destination:operations[0]?.to,operations,horizon:host+'/transactions/'+hash+'/operations',explorer:'https://stellar.expert/explorer/'+network+'/tx/'+hash,verifiedAt:new Date().toISOString()};
 return validateProof(proof);
}
module.exports={validateProof,toCase,replayProof,fetchProof};
