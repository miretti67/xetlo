'use strict';
const CREDIT_REASON='CREDIT_POSTED';
const DECISION_REASONS=Object.freeze(['OPERATION_ALREADY_CREDITED','TX_HASH_ALREADY_CREDITED','ISSUER_NOT_ALLOWED','NUMERIC_MEMO_POLICY','MISSING_REFERENCE','UNKNOWN_REFERENCE','UNSUPPORTED_OPERATION']);
function units(amount) {
  if (typeof amount !== 'string' || !/^\d+(\.\d{1,7})?$/.test(amount)) throw Error('Amounts must be decimal strings with at most seven places');
  const [whole, fraction = ''] = amount.split('.');
  return BigInt(whole + fraction.padEnd(7,'0'));
}
function decimal(n) {
  const s=n.toString().padStart(8,'0');
  return s.slice(0,-7)+'.'+s.slice(-7,-5)+s.slice(-5).replace(/0+$/,'');
}
function makeJournal() {
  const entries=[]; let active=null;
  function ensureActive() { if(!active)throw Error('Journal writes require an active delivery'); }
  function credit(data) {
    ensureActive();
    if(!data || typeof data.operationId!=='string'||!/^\d+$/.test(data.operationId)||typeof data.customer!=='string'||!data.customer||typeof data.asset!=='string'||!data.asset||!(data.issuer===null||typeof data.issuer==='string'))throw Error('Invalid credit entry');
    const amount=decimal(units(data.amount));
    if(units(amount)<=0n)throw Error('Credit amount must be positive');
    entries.push(Object.freeze({status:'credit',operationId:data.operationId,customer:data.customer,asset:data.asset,issuer:data.issuer,amount,reason:CREDIT_REASON,transactionHash:active.transaction_hash}));
  }
  function decision(data) {
    ensureActive();
    if(!data||typeof data.operationId!=='string'||!/^\d+$/.test(data.operationId)||!['review','reject','duplicate'].includes(data.status)||!DECISION_REASONS.includes(data.reason))throw Error('Invalid decision entry');
    entries.push(Object.freeze({status:data.status,operationId:data.operationId,reason:data.reason,transactionHash:active.transaction_hash}));
  }
  const ledger=Object.freeze({
    credit,decision,
    hasCredit: id=>entries.some(x=>x.status==='credit'&&x.operationId===id),
    hasTransactionCredit: hash=>entries.some(x=>x.status==='credit'&&x.transactionHash===hash)
  });
  // Only the runner controls delivery checkpoints and reads the append-only record.
  return Object.freeze({ledger,begin(op){if(active)throw Error('Delivery already active');active=op;return entries.length},end(mark){active=null;return entries.slice(mark).map(({transactionHash,...entry})=>entry)}, snapshot(){return entries.map(x=>({...x}))}});
}
module.exports={makeJournal,units,decimal};
