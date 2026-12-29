'use strict';
(() => {
  const RPC = 'https://soroban-testnet.stellar.org';
  const NATIVE = 'CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC';
  const WINDOW = 100;
  const PAGE = 10;
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

  // Stellar StrKey encodes a version byte, payload and little-endian CRC16-XModem.
  function strKey(version, payload) {
    const bytes = [version, ...payload];
    let crc = 0;
    for (const b of bytes) {
      crc ^= b << 8;
      for (let i = 0; i < 8; i++) crc = ((crc << 1) ^ (crc & 0x8000 ? 0x1021 : 0)) & 65535;
    }
    bytes.push(crc & 255, crc >> 8);
    let bits = 0, n = 0, out = '';
    for (const b of bytes) {
      bits = (bits << 8) | b;
      n += 8;
      while (n >= 5) {
        n -= 5;
        out += alphabet[(bits >> n) & 31];
      }
    }
    return out;
  }

  function validContract(id) {
    if (!/^C[A-Z2-7]{55}$/.test(id)) return false;
    const bytes = [];
    let bits = 0, n = 0;
    for (const ch of id) {
      bits = (bits << 5) | alphabet.indexOf(ch);
      n += 5;
      if (n >= 8) {
        n -= 8;
        bytes.push((bits >> n) & 255);
      }
    }
    return strKey(16, bytes.slice(1, 33)) === id;
  }

  // Only decode standalone SCVals with the exact expected XDR length.
  function decode(raw) {
    const fallback = 'XDR · ' + raw;
    try {
      const bytes = Uint8Array.from(atob(raw), c => c.charCodeAt(0));
      const d = new DataView(bytes.buffer);
      const type = d.getUint32(0);
      if (type === 0 && bytes.length === 8 && d.getUint32(4) <= 1) return 'bool · ' + Boolean(d.getUint32(4));
      if (type === 1 && bytes.length === 4) return 'void';
      const integers = { 3: 'u32', 4: 'i32', 5: 'u64', 6: 'i64', 9: 'u128', 10: 'i128', 11: 'u256', 12: 'i256' };
      const label = integers[type];
      if (label && bytes.length === 4 + Number(label.slice(1)) / 8) {
        let value = 0n;
        for (const b of bytes.slice(4)) value = (value << 8n) + BigInt(b);
        if (label.startsWith('i')) value = BigInt.asIntN(Number(label.slice(1)), value);
        return label + ' · ' + value;
      }
      if (type === 14 || type === 15) {
        const size = d.getUint32(4);
        if (bytes.length !== 8 + Math.ceil(size / 4) * 4 || bytes.slice(8 + size).some(Boolean)) return fallback;
        const value = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes.slice(8, 8 + size));
        if (type === 15 && (size > 32 || /[^a-zA-Z0-9_]/.test(value))) return fallback;
        return type === 14 ? 'string · ' + JSON.stringify(value) : 'symbol · ' + value;
      }
      if (type === 18) {
        if (bytes.length === 40 && d.getUint32(4) === 1) return strKey(16, bytes.slice(8));
        if (bytes.length === 44 && d.getUint32(4) === 0 && d.getUint32(8) === 0) return strKey(48, bytes.slice(12));
      }
    } catch { /* Preserve unknown or invalid values verbatim. */ }
    return fallback;
  }

  function eventParams({ contract, start, end, cursor, transfers }) {
    const filter = { type: 'contract', contractIds: [contract] };
    if (transfers) filter.topics = [['AAAADwAAAAh0cmFuc2Zlcg==', '*', '*', '*']];
    return {
      ...(cursor ? {} : { startLedger: start, endLedger: end + 1 }),
      filters: [filter], pagination: { limit: PAGE, ...(cursor && { cursor }) }
    };
  }

  async function rpc(fetcher, method, params) {
    const signal = AbortSignal.timeout(15000);
    let response, body;
    try {
      response = await fetcher(RPC, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, signal, credentials: 'omit',
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params })
      });
      body = await response.text();
    } catch {
      throw Error(method + (signal.aborted ? ' timed out.' : ' could not reach Stellar testnet RPC. Check network and browser access.'));
    }
    if (!response.ok) throw Error(method + ' returned HTTP ' + response.status + ' — ' + body.slice(0, 200));
    let data;
    try { data = JSON.parse(body); } catch { throw Error(method + ' returned a non-JSON response.'); }
    if (data?.error) {
      const message = String(data.error.message || data.error.code);
      const help = /range|oldest|retention|before|ledger/i.test(message)
        ? ' The window may be outside RPC retention. Start a fresh query.' : '';
      throw Error(method + ' — ' + message + help);
    }
    if (!data?.result || data.id !== 1 || data.jsonrpc !== '2.0') throw Error('Invalid RPC response for ' + method + '.');
    return data.result;
  }

  function parsePage(result, query) {
    if (!Array.isArray(result.events) || (result.cursor != null && typeof result.cursor !== 'string')) {
      throw Error('Invalid getEvents response.');
    }
    if (result.oldestLedger > query.start) throw Error('The window is outside RPC retention. Start a fresh query.');
    if (result.latestLedger < query.end) throw Error('RPC is behind the requested window. Retry the query.');
    const events = [];
    for (const e of result.events) {
      if (!Number.isSafeInteger(e?.ledger) || e.ledger < query.start || e.contractId !== query.contract ||
          e.type !== 'contract' || typeof e.txHash !== 'string' || !/^[0-9a-f]{64}$/i.test(e.txHash) ||
          !Array.isArray(e.topic) || !e.topic.every(t => typeof t === 'string') || typeof e.value !== 'string') {
        throw Error('Invalid or mismatched event in getEvents response.');
      }
      // Cursor requests cannot specify ledger bounds. Keep the original snapshot.
      if (e.ledger <= query.end) events.push(e);
    }
    if (events.length === PAGE && result.cursor && result.cursor === query.cursor) {
      throw Error('RPC returned the same cursor. Start a fresh query.');
    }
    const more = events.length === PAGE && result.cursor;
    return { ...query, events, cursor: more ? result.cursor : null };
  }

  async function readEvents({ contract, transfers = false, previous, fetcher = globalThis.fetch }) {
    if (!validContract(contract)) throw Error('Enter a valid 56-character C… contract ID with a valid Stellar checksum.');
    let query;
    if (previous) {
      if (contract !== previous.contract || transfers !== previous.transfers || !previous.cursor) {
        throw Error('Start a fresh query for this filter.');
      }
      query = previous;
    } else {
      const { sequence: end } = await rpc(fetcher, 'getLatestLedger', {});
      if (!Number.isSafeInteger(end) || end < 1) throw Error('Invalid latest ledger from Stellar RPC.');
      query = { contract, transfers, start: Math.max(1, end - WINDOW + 1), end };
    }
    const result = await rpc(fetcher, 'getEvents', eventParams(query));
    return parsePage(result, query);
  }

  const api = { NATIVE, WINDOW, PAGE, rpc, validContract, decode, eventParams, parsePage, readEvents };
  if (typeof module !== 'undefined') module.exports = api;
  else window.XetloSoroban = api;
})();
