(function(root,factory){
 const api=factory();
 if(typeof module==='object'&&module.exports)module.exports=api;else root.XetloReplay=api;
})(typeof window!=='undefined'?window:globalThis,function(){
 'use strict';
 const units=amount=>{const [whole,frac='']=amount.split('.');return BigInt(whole+frac.padEnd(7,'0'))};
 const decimal=n=>{const s=n.toString().padStart(8,'0');return s.slice(0,-7)+'.'+s.slice(-7,-5)+s.slice(-5).replace(/0+$/,'')};
 function model(example,mode){
  const result=example[mode];
  if(!result)throw Error('Invalid replay mode');
  const asset=example.proof.operations[0].asset_code;
  const expected=result.expected.totals[0]?.amount||'0.00',actual=result.actual.totals[0]?.amount||'0.00';
  const missing=decimal(units(expected)-units(actual));
  const operations=example.proof.operations.map((op,index)=>{
    const rows=result.actual.events[index]||[];
    const credit=rows.length===1&&rows.find(x=>x.status==='credit'&&x.operationId===op.id&&x.customer==='Customer A'&&x.asset===op.asset_code&&x.issuer===op.asset_issuer&&units(x.amount)===units(op.amount));
    const duplicate=rows.find(x=>x.status==='duplicate');
    return {id:op.id,amount:decimal(units(op.amount)),asset:op.asset_code,credited:!!credit,reason:credit?credit.reason:duplicate?.reason||'MISSING_JOURNAL_ENTRY',label:credit?'Credited':duplicate?'Skipped':'Not credited'};
  });
  // A pass is never presented unless actual verdict, totals, and rows reconcile.
  const total=example.proof.operations.reduce((sum,op)=>sum+units(op.amount),0n);
  const validTotal=side=>side.totals.length===1 && side.totals[0].asset===asset &&
    side.totals[0].issuer===example.proof.operations[0].asset_issuer && units(side.totals[0].amount)===total;
  if(result.pass&&(!validTotal(result.actual)||!validTotal(result.expected)||
    result.actual.events.length!==operations.length||!operations.every(x=>x.credited)||
    result.actual.count!==operations.length))throw Error('Inconsistent report: refusing to display verdict');
  return {passed:result.pass,asset,expected,actual,missing,count:result.actual.count,operations,reasons:result.reasonCodes};
 }
 return {model};
});
