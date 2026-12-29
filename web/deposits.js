'use strict';
(() => {
  const api = typeof window === 'undefined' ? require('./soroban') : window.XetloSoroban;
  function verify(record, events) {
    if (events.length !== 2 || !api.validContract(record.contract)) throw Error('Expected two deposits');
    let total = 0n;
    return events.map((e,i) => {
      if (e.contractId !== record.contract || e.type !== 'contract' || e.txHash !== record.hashes[i] ||
          e.ledger !== record.response.result.events[i].ledger || e.topic.length !== 2 ||
          api.decode(e.topic[0]) !== 'symbol · deposit' || api.decode(e.topic[1]) !== record.customer)
        throw Error('Unexpected event identity');
      // SCV_VEC, present, two SCV_I128 values (amount, running balance).
      const raw = atob(e.value);
      if (raw.length !== 52 || btoa(raw.slice(0,12)) !== 'AAAAEAAAAAEAAAAC') throw Error('Invalid deposit tuple');
      const [amount,balance] = [12,32].map(offset => {
        const val = api.decode(btoa(raw.slice(offset,offset+20)));
        if (!val.startsWith('i128 · ')) throw Error('Invalid deposit integer');
        return BigInt(val.slice(7));
      });
      total += amount;
      if (amount <= 0n || total !== balance || e.value !== record.response.result.events[i].value)
        throw Error('Deposit or balance mismatch');
      return {...e, amount, balance};
    });
  }
  async function checkLive(record, local, fetcher) {
    let result;
    if (local) {
      const response = await fetcher('/api/deposits', {cache:'no-store', signal:AbortSignal.timeout(18000)});
      if (!response.headers.get('content-type')?.includes('application/json'))
        throw Error('Local RPC route unavailable. Start node scripts/serve.js.');
      result = await response.json();
      if (!response.ok) throw Error(result.error || 'Local RPC request failed.');
    } else {
      result = await api.rpc(fetcher, 'getEvents', record.params);
    }
    if (!Array.isArray(result?.events) || result.events.length !== 2)
      throw Error('Both events were not returned. History may have expired or testnet may have reset.');
    verify(record, result.events);
    return result.events;
  }
  if (typeof window === 'undefined') { module.exports = Object.assign(verify, {checkLive}); return; }
  const local = ['localhost','127.0.0.1','[::1]'].includes(location.hostname);
  const status = document.querySelector('#depositStatus');
  const button = document.querySelector('#refreshDeposits');
  button.textContent = local ? 'Check live RPC via local Node server' : 'Check live testnet RPC in browser';
  const receipt = document.querySelector('#receipt');
  function add(parent,tag,text,path) {
    const el = document.createElement(tag);
    el.textContent = text;
    if (path) el.href = 'https://stellar.expert/explorer/testnet/' + path;
    parent.append(el);
    return el;
  }
  function render(record,events) {
    const rows = verify(record,events);
    receipt.replaceChildren();
    add(receipt,'code','RPC  '+record.rpc);
    add(add(receipt,'code','Contract  '),'a',record.contract,'contract/'+record.contract);
    add(receipt,'code','Customer  '+record.customer);
    for (const e of rows) {
      const row = add(receipt,'section','');
      add(row,'strong','deposit  +'+e.amount+'   ·   Balance '+e.balance+'   ·   Ledger '+e.ledger);
      add(add(row,'code','Tx  '),'a',e.txHash,'tx/'+e.txHash);
    }
  }
  fetch('deposits.json').then(r=>r.json()).then(record=>{
    render(record, record.response.result.events);
    status.textContent = 'Saved RPC snapshot · '+record.response.result.events[1].ledgerClosedAt;
    button.disabled = false;
    button.onclick = async ()=>{
      button.disabled = true;
      status.textContent = 'Checking Stellar testnet…';
      try {
        const events = await checkLive(record, local, fetch);
        render(record, events);
        status.textContent = 'Live RPC · Both counter events match the saved receipt.';
      } catch (err) {
        render(record, record.response.result.events);
        status.textContent = 'Saved snapshot only · Live check unsuccessful. ' +
          (err.message.includes('<') ? 'Unexpected RPC response.' : err.message);
      } finally { button.disabled = false; }
    };
  }).catch(err=>{status.textContent='Snapshot unavailable. '+err.message;});
})();
