'use strict';
// Negative control: distinct operations may share a transaction hash.
module.exports=context=>{
  const deliver=require('./reference')(context);
  return async op=>{
    if(context.ledger.hasTransactionCredit(op.transaction_hash)){
      if(context.ledger.hasCredit(op.id))return context.ledger.decision({operationId:op.id,status:'duplicate',reason:'OPERATION_ALREADY_CREDITED'});
      return context.ledger.decision({operationId:op.id,status:'duplicate',reason:'TX_HASH_ALREADY_CREDITED'});
    }
    await deliver(op);
  };
};
