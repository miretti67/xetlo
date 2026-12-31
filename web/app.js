'use strict';
(()=>{
 const $=id=>document.getElementById(id);
 function selectTheme(dark){
  document.documentElement.dataset.theme=dark?'dark':'light';
  $('themeToggle').setAttribute('aria-pressed',String(dark));
  $('themeToggle').setAttribute('aria-label',dark?'Switch to light mode':'Switch to dark mode');
  $('themeToggle').title=dark?'Switch to light mode':'Switch to dark mode';
  $('themeLabel').textContent=dark?'Light':'Dark';
  document.querySelector('[name=theme-color]').content=dark?'#0F0F0F':'#F5F5F7';
 }
 $('themeToggle').addEventListener('click',()=>selectTheme(document.documentElement.dataset.theme!=='dark'));
 const navMenu=$('navMenu'), links=$('navLinks');
 const setMenu=open=>navMenu.setAttribute('aria-expanded',String(open));
 navMenu.addEventListener('click',()=>setMenu(navMenu.getAttribute('aria-expanded')!=='true'));
 links.addEventListener('click',()=>setMenu(false));
 document.addEventListener('click',event=>{if(!navMenu.contains(event.target))setMenu(false)});
 document.addEventListener('focusin',event=>{if(!links.contains(event.target)&&event.target!==navMenu)setMenu(false)});
 document.addEventListener('keydown',event=>{
  if(event.key==='Escape'&&navMenu.getAttribute('aria-expanded')==='true'){setMenu(false);navMenu.focus()}
 });
 const motion=matchMedia('(prefers-reduced-motion: reduce)');
 function stopLoader(){const p=$('loaderPreview');p.classList.remove('is-playing');p.setAttribute('aria-pressed','false');$('loaderLabel').textContent='Start preview'}
 $('loaderPreview').addEventListener('click',()=>{if(motion.matches){stopLoader();$('loaderLabel').textContent='Motion disabled by system preference';return;}const on=$('loaderPreview').classList.toggle('is-playing');$('loaderPreview').setAttribute('aria-pressed',String(on));$('loaderLabel').textContent=on?'Checking deposits… (preview)':'Start preview';});
 $('loaderDemo').addEventListener('toggle',()=>{if(!$('loaderDemo').open)stopLoader()});
 motion.addEventListener('change',()=>{if(motion.matches)stopLoader()});
 const data=window.XETLO_REPORT;
 const replay=window.XetloReplay;
 if(!data||!replay){document.querySelectorAll('[data-mode],#heroStart').forEach(b=>b.disabled=true);$('verdict').textContent='Static example';$('resultNote').textContent='Interactive replay data could not be loaded. The fixed example shows 102.55 USDC credited and 0.93 USDC missing; operation-ID crediting gives 103.48 USDC.';return;}
 const examples=[...data.proofs];
 const defaultExample=Math.max(0,examples.findIndex(x=>x.proof.network==='public' && x.proof.operations[0].asset_code==='USDC'));
 let exampleIndex=defaultExample,mode='hash',coverageAdapter='reference',caseId=9,imported=null;
 const modeButtons=[...document.querySelectorAll('[data-mode]')];
 const coverageButtons=[...document.querySelectorAll('[data-coverage]')];
 const labels={Identify:'Right customer',Validate:'Right amount and asset',Protect:'Each payment exactly once'};
 const el=(tag,text,className)=>{const x=document.createElement(tag);if(text!==undefined)x.textContent=text;if(className)x.className=className;return x;};
 const current=()=>examples[exampleIndex];
 function groupButtons(){
  $('proofChoices').replaceChildren(...examples.map((example,i)=>{
   const {proof,origin}=example;
   const name=origin==='imported'?'Imported '+proof.operations[0].asset_code:proof.network==='testnet'?'Testnet XLM':'Public USDC';
   const b=el('button',name);b.type='button';b.dataset.example=String(i);b.setAttribute('aria-pressed',String(i===exampleIndex));
   b.addEventListener('click',()=>{exampleIndex=i;renderReplay();renderEvidence();});return b;
  }));
 }
 function renderReplay(){
  let m;
  try{m=replay.model(current(),mode);}
  catch(error){$('simTitle').textContent='Replay unavailable';$('creditEvidence').textContent='Rebuild the report.';$('verdict').className='verdict fail';$('verdict').textContent='Unavailable';for(const id of ['actualTotal','currency','expectedTotal','missingTotal','creditCount'])$(id).textContent='N/A';$('operationRows').replaceChildren();$('resultNote').textContent='Inconsistent journal data. Rebuild the report before evaluation.';return;}
  const {proof,origin}=current();
  [...$('proofChoices').children].forEach((b,i)=>b.setAttribute('aria-pressed',String(i===exampleIndex)));
  modeButtons.forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.mode===mode)));
  $('networkTag').textContent=origin==='imported'?'Imported':proof.network==='testnet'?'Testnet':'Public';
  $('assetLabel').textContent=m.asset==='XLM'?'Native XLM':'Circle USDC';
  $('modeHint').textContent=mode==='hash'?'Faulty example':'Corrected example';
  $('verdict').className='verdict '+(m.passed?'pass':'fail');
  $('verdict').textContent=m.passed?'Passed':'Failed';
  $('creditCount').textContent=m.count+' of '+m.operations.length+' credits';
  $('actualTotal').textContent=m.actual;$('currency').textContent=m.asset;
  $('expectedTotal').textContent=m.expected+' '+m.asset;
  $('missingTotal').textContent=m.missing+' '+m.asset;
  $('missingTotal').className=m.passed?'good-text':'bad-text';
  const rows=m.operations.map((op,i)=>{
   const row=el('div',undefined,'operation');row.setAttribute('role','listitem');
   const left=el('div');left.append(el('span','Payment '+(i+1),'op-label'),el('code',op.id));
   const right=el('div',undefined,'op-right');right.append(el('strong',op.amount+' '+op.asset),el('span',op.label,'op-state '+(op.credited?'good-text':'bad-text')));
   right.title=op.reason;row.append(left,right);return row;
  });
  $('operationRows').replaceChildren(...rows);
  const text=m.passed?'Both payments were credited once.':'The second payment was skipped because the app treated both payments as the same transaction.';
  $('resultNote').replaceChildren(el('span',text),document.createElement('br'),el('code',m.passed?'CREDIT_POSTED':m.reasons[0]||'ENTRY_MISMATCH'));
  $('simTitle').textContent='Customer A · '+m.actual+' '+m.asset+' credited';
  $('creditEvidence').textContent=(m.passed?'Operation ID':'Transaction hash')+' · '+m.count+' of '+m.operations.length+' credits. '+text;
  $('announcement').textContent=(m.passed?'Passed: ':'Failed: ')+m.actual+' '+m.asset+' recorded. '+m.missing+' '+m.asset+' missing. '+text;
 }
 function renderEvidence(){
  const {proof,origin}=current(),asset=proof.operations[0].asset_code,issuer=proof.operations[0].asset_issuer;
  $('evidenceNetwork').textContent=origin==='imported'?'Imported · '+proof.network:proof.network==='testnet'?'Verified testnet data':'Verified public-network data';
  $('evidenceAsset').textContent='Two '+(asset==='XLM'?'native XLM':'Circle USDC')+' payments';
  $('evidenceDate').textContent=proof.createdAt.replace('T',' ').replace('Z',' UTC')+(proof.ledger?' · ledger '+proof.ledger:'');
  $('horizonLink').href=proof.horizon;$('explorerLink').href=proof.explorer;
  $('txHash').textContent=proof.hash;$('txHash').title=proof.hash;
  $('issuerAsset').textContent=asset;
  $('issuer').textContent=issuer||'Native asset, no issuer';
  $('issuer').title=issuer||'Native asset, no issuer';
  $('destination').textContent=proof.destination;$('destination').title=proof.destination;
  $('evidenceOperations').replaceChildren(...proof.operations.map(op=>{
   const r=el('div',undefined,'evidence-op');r.append(el('code',op.id),el('b',op.amount.replace(/(\.\d{2})0+$/,'$1')+' '+op.asset_code));return r;
  }));
  $('evidenceScope').textContent=(origin==='imported'?'These payment records were imported directly from Horizon.':proof.network==='testnet'?'Both payments used free testnet XLM. Horizon records the operations on Stellar.':'Existing public transaction retrieved read-only. Parties and memo are replaced only in the local replay. No claim about actual recipient accounting.');
 }
 function activateReplay(nextMode){mode=nextMode;renderReplay();}
 modeButtons.forEach(b=>b.addEventListener('click',()=>activateReplay(b.dataset.mode)));
 $('resetReplay').disabled=false;
 $('resetReplay').addEventListener('click',()=>{exampleIndex=defaultExample;mode='hash';renderReplay();renderEvidence();$('announcement').textContent='Replay reset to Public USDC and transaction hash. '+$('announcement').textContent;});
 function scrollReplay(){const r=$('replay');r.scrollIntoView({behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth',block:'start'});r.focus({preventScroll:true});}
 $('heroStart').addEventListener('click',()=>{activateReplay('operation');scrollReplay()});
 document.querySelectorAll('[data-try]').forEach(button=>button.addEventListener('click',()=>{
  activateReplay(mode==='hash'?'operation':'hash');
  scrollReplay();
 }));
 async function copy(button,value){
  try{await navigator.clipboard.writeText(value);button.textContent='Copied';}
  catch{button.textContent='Copy failed';}
  window.setTimeout(()=>button.textContent=button.id==='copyCommand'?'Copy demo command':'Copy',1600);
 }
 $('copyHash').addEventListener('click',()=>copy($('copyHash'),current().proof.hash));
 $('copyCommand').addEventListener('click',()=>copy($('copyCommand'),'node check.js --demo'));
 const caseNodes=new Map(),groupCounts=new Map();
 function initCoverage(){
  for(const group of ['Identify','Validate','Protect']){
   const section=el('div',undefined,'case-group'),head=el('div',undefined,'group-head'),label=el('div'),count=el('span',undefined,'group-count');
   label.append(el('h3',group),el('p',labels[group],'small muted'));head.append(label,count);section.append(head);groupCounts.set(group,count);
   for(const item of data.reference.results.filter(x=>x.group===group)){
    const b=el('button',undefined,'case-btn');b.type='button';b.dataset.case=String(item.id);b.setAttribute('aria-pressed','false');
    const status=el('span',undefined,'case-status');b.append(el('span',item.name),status);
    b.addEventListener('click',()=>{caseId=item.id;renderCoverage();});
    section.append(b);caseNodes.set(item.id,{b,status});
   }
   $('caseGroups').append(section);
  }
 }
 function sideRows(side){
  const rows=[];
  side.events.forEach((actions,i)=>{
   if(!actions.length){const r=el('div',undefined,'entry-row');r.append(el('strong','Delivery '+(i+1)+' · No journal entry'));rows.push(r);}
   actions.forEach(a=>{
    const r=el('div',undefined,'entry-row');r.append(el('strong',a.status==='credit'?a.customer+' · '+a.amount+' '+a.asset:'Delivery '+(i+1)+' · '+a.status),el('code','Operation '+a.operationId));
    if(a.status==='credit')r.append(el('code',a.issuer?'Issuer '+a.issuer:'Native asset, no issuer'));
    r.append(el('code',a.reason,'entry-reason'));rows.push(r);
   });
  });return rows;
 }
 function renderCoverage(){
  const report=data[coverageAdapter],row=report.results.find(x=>x.id===caseId);
  coverageButtons.forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.coverage===coverageAdapter)));
  $('coverageSummary').textContent=report.passed+' passed · '+report.failed+' failed';
  for(const item of report.results){
   const {b,status}=caseNodes.get(item.id);
   b.setAttribute('aria-pressed',String(item.id===caseId));
   status.textContent=item.pass?'✓ Pass':'× Fail';status.className='case-status'+(item.pass?'':' fail');
  }
  for(const group of groupCounts.keys()){
   const rows=report.results.filter(x=>x.group===group);
   groupCounts.get(group).textContent=rows.filter(x=>x.pass).length+'/'+rows.length;
  }
  $('caseGroup').textContent=row.group+(row.id===9?' · Public USDC fixture':' · Synthetic fixture');$('caseTitle').textContent=row.name;
  $('caseVerdict').textContent=row.pass?'Passed':'Failed';$('caseVerdict').className='verdict '+(row.pass?'pass':'fail');
  $('caseExpected').replaceChildren(...sideRows(row.expected));$('caseActual').replaceChildren(...sideRows(row.actual));
  const codes=row.pass?[...new Set(row.actual.events.flat().map(x=>x.reason))]:row.reasonCodes;
  $('caseReasons').replaceChildren(...codes.map(c=>el('code',c,'reason-chip')));
 }
 coverageButtons.forEach(b=>b.addEventListener('click',()=>{coverageAdapter=b.dataset.coverage;renderCoverage()}));
 $('statFixtures').textContent=data.reference.passed+'/'+data.reference.total;
 $('statNegative').textContent=data.negative.passed+'/'+data.negative.total;
 $('refCount').textContent=data.reference.passed+'/'+data.reference.total;
 $('badCount').textContent=data.negative.passed+'/'+data.negative.total;
 const localImport = ['localhost','127.0.0.1','[::1]'].includes(location.hostname);
 if (!localImport) {
  $('importFetch').disabled=true;
  $('importFetch').textContent='Local server only';
 }
 function clearImport(){
  imported=null;
  $('importPreview').hidden=true;
  $('importDetails').replaceChildren();
  $('importMessage').textContent='Choose the transaction’s network and enter its 64-character hash.';
 }
 $('importHash').addEventListener('input',clearImport);
 $('importNetwork').addEventListener('change',clearImport);
 $('importForm').addEventListener('submit',async event=>{
  event.preventDefault();
  clearImport();
  if(!/^[a-fA-F0-9]{64}$/.test($('importHash').value.trim())){
   $('importMessage').textContent='Invalid hash. Enter exactly 64 hexadecimal characters.';
   $('importHash').focus();return;
  }
  if(!localImport){$('importMessage').textContent='Start node scripts/serve.js, then open the local URL to import.';return;}
  $('importHash').disabled=$('importNetwork').disabled=true;
  const submit=$('importFetch');submit.disabled=true;submit.textContent='Fetching…';$('importMessage').textContent='Fetching public operation data via Horizon…';
  try{
   const params=new URLSearchParams({network:$('importNetwork').value,hash:$('importHash').value.trim()});
   const response=await fetch('api/import?'+params);
   const type=response.headers.get('content-type')||'';
   if(!type.includes('application/json'))throw Error('Import requires the local Node server (node scripts/serve.js).');
   const body=await response.json();
   if(!response.ok||!body.example)throw Error(body.error||'Import failed.');
   imported=body.example;
   const p=imported.proof;
   $('importDetails').replaceChildren(el('strong','Two '+p.operations[0].asset_code+' payments found'),el('code',p.hash),...p.operations.map(op=>el('code',op.id+' · '+op.amount+' '+op.asset_code)));
   $('importMessage').textContent='Horizon records loaded. The replay will simulate customer credits in the local journal.';
   $('importPreview').hidden=false;
  }catch(error){$('importMessage').textContent=error.message??'Horizon import failed.'}
  finally{$('importHash').disabled=$('importNetwork').disabled=false;submit.disabled=false;submit.textContent='Fetch operations';}
 });
 $('importReplay').addEventListener('click',()=>{
  if(!imported || imported.proof.hash!==$('importHash').value.trim().toLowerCase() || imported.proof.network!==$('importNetwork').value){clearImport();return;}
  const i=examples.findIndex(x=>x.origin==='imported');
  if(i>=0){examples[i]=imported;exampleIndex=i}else{examples.push(imported);exampleIndex=examples.length-1}
  mode='hash';groupButtons();renderReplay();renderEvidence();scrollReplay();
 });
 groupButtons();renderReplay();renderEvidence();initCoverage();renderCoverage();
})();
