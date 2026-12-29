'use strict';
// The adapter writes to the harness ledger. Its return value is not evidence.
module.exports=function create({pool,circle,customers,policy,ledger}) {
  const decide=(op,status,reason)=>ledger.decision({operationId:op.id,status,reason});
  return async function deliver(op) {
    if(!op.transaction_successful||op.to!==pool||!['payment','path_payment_strict_send','path_payment_strict_receive'].includes(op.type))
      return decide(op,policy.unsupported,'UNSUPPORTED_OPERATION');
    if(ledger.hasCredit(op.id))return decide(op,'duplicate','OPERATION_ALREADY_CREDITED');
    const native=op.asset_type==='native';
    if(!native&&(op.asset_code!=='USDC'||op.asset_issuer!==circle))return decide(op,policy.issuer,'ISSUER_NOT_ALLOWED');
    const {memo_type,memo}=op.transaction;
    let customer;
    if(op.to_muxed_id!=null) customer=customers.find(c=>c.muxed===op.to_muxed_id);
    else if(memo_type==='text')customer=customers.find(c=>c.text===memo);
    else if(memo_type==='id'){
      if(policy.numeric!=='credit')return decide(op,policy.numeric,'NUMERIC_MEMO_POLICY');
      customer=customers.find(c=>c.numeric===memo);
    } else return decide(op,policy.missing,'MISSING_REFERENCE');
    if(!customer)return decide(op,policy.unknown,'UNKNOWN_REFERENCE');
    ledger.credit({operationId:op.id,customer:customer.id,asset:native?'XLM':op.asset_code,issuer:native?null:op.asset_issuer,amount:op.amount});
  };
};
