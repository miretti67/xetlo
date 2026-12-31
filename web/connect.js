'use strict';
(() => {
  function validateBase(input) {
    const raw = input.trim();
    const invalid = 'Invalid URL. Enter an absolute base URL without credentials, query strings or fragments.';
    if (!/^https?:\/\/[^/]/i.test(raw) || /[\s\\?#]/.test(raw) || raw.split('/')[2].includes('@')) {
      throw Error(invalid);
    }
    let url;
    try { url = new URL(raw); } catch { throw Error(invalid); }
    if (url.protocol === 'http:' && !/^(localhost|127\.0\.0\.1)(:\d+)?$/i.test(raw.split('/')[2])) {
      throw Error('Remote endpoints require HTTPS. HTTP is allowed only for localhost or 127.0.0.1.');
    }
    return url.href.replace(/\/+$/, '');
  }

  const randomHex = size => Array.from(crypto.getRandomValues(new Uint8Array(size)),
    byte => byte.toString(16).padStart(2, '0')).join('');

  function makeDeposits({ fixed = false } = {}) {
    // Only the disposable in-browser sample uses a reproducible fixture.
    // Staging requests need unique IDs to avoid mixing test ledgers.
    const run_id = fixed ? '00000000000000000000000000000001' : randomHex(16);
    const tx_hash = fixed ? '1'.repeat(64) : randomHex(32);
    const first = fixed ? 283000000000000001n : BigInt('0x' + randomHex(6)) * 2n + 1n;
    const customer_ref = 'customer-42';
    return ['102.55', '0.93'].map((amount, index) => ({
      run_id, tx_hash, operation_id: String(first + BigInt(index)), customer_ref,
      amount, asset_code: 'XLM', asset_issuer: null, memo: customer_ref,
      network: 'testnet', synthetic: true
    }));
  }

  const nonEmpty = value => typeof value === 'string' && value.trim().length > 0;

  function normalizeCredits(payload, runId) {
    const bare = Array.isArray(payload);
    const rows = bare ? payload : payload?.credits;
    const invalid = 'Invalid credits schema. Expected {run_id, credits: [...]} or a credit array.';
    if (!Array.isArray(rows) || (!bare && !nonEmpty(payload.run_id))) throw Error(invalid);
    if (!bare && payload.run_id !== runId) throw Error('Credits belong to a different run_id.');
    return rows.map((row, i) => {
      if (!row || !['operation_id', 'tx_hash', 'customer_ref', 'asset_code'].every(k => nonEmpty(row[k]))
        || typeof row.amount !== 'string' || !/^-?\d+([.]\d+)?$/.test(row.amount)) {
        throw Error('Invalid credits schema at credit ' + (i + 1) + '. Use string fields and a decimal amount string.');
      }
      if ('run_id' in row && row.run_id !== runId) throw Error('Credit belongs to a different run_id.');
      return row;
    });
  }

  // Decimal strings avoid rounding a near match into a pass.
  function decimal(value) {
    const [whole, fraction = ''] = value.split('.');
    return whole.replace(/^0+(?=\d)/, '') + '.' + fraction.replace(/0+$/, '');
  }

  function verdict(expected, actual) {
    const issues = [];
    if (actual.some(c => c.run_id !== undefined && c.run_id !== expected[0].run_id)) issues.push('Wrong run_id.');
    if (!actual.length) issues.push('Zero credits recorded for this run.');
    expected.forEach((op, i) => {
      const label = 'Operation ' + (i + 1);
      const credits = actual.filter(c => c.operation_id === op.operation_id);
      if (!credits.length) {
        issues.push(label + ' is missing (' + op.amount + ' XLM).');
        if (i === 1 && actual.some(c => c.operation_id === expected[0].operation_id)) {
          issues.push('Check for a hash collision. Both operations share one transaction hash.');
        }
      }
      if (credits.length > 1) issues.push(label + ' has duplicate credits (' + credits.length + ').');
      for (const c of credits) {
        if (typeof c.amount !== 'string' || !/^-?\d+([.]\d+)?$/.test(c.amount) || decimal(c.amount) !== decimal(op.amount)) issues.push(label + ' has the wrong amount.');
        if (c.customer_ref !== op.customer_ref) issues.push(label + ' has the wrong customer.');
        if (c.tx_hash !== op.tx_hash) issues.push(label + ' has the wrong transaction hash.');
        if (c.asset_code !== op.asset_code || c.asset_issuer != null) issues.push(label + ' has the wrong asset.');
      }
    });
    for (const c of actual) {
      if (!expected.some(op => op.operation_id === c.operation_id)) issues.push('Extra credit for operation ' + c.operation_id + '.');
    }
    if (actual.length !== expected.length) issues.push('Expected ' + expected.length + ' credits, received ' + actual.length + '.');
    return { pass: issues.length === 0, issues };
  }

  function sampleHandler(mode) {
    const runs = new Map();
    return async (url, { method, body }) => {
      const { pathname, searchParams } = new URL(url);
      if (method === 'POST' && pathname === '/test/deposit-event') {
        const { run_id, tx_hash, operation_id, customer_ref, amount, asset_code } = JSON.parse(body);
        if (!runs.has(run_id)) runs.set(run_id, new Map());
        const ledger = runs.get(run_id);
        const key = mode === 'blind' ? ledger.size : mode === 'faulty' ? tx_hash : operation_id;
        if (!ledger.has(key)) ledger.set(key, { operation_id, tx_hash, customer_ref, amount, asset_code });
        return Response.json({ received: true });
      }
      if (method === 'GET' && pathname === '/test/credits') {
        const run_id = searchParams.get('run_id');
        return Response.json({ run_id, credits: Array.from(runs.get(run_id)?.values() ?? []) });
      }
      return new Response('Unknown sample route', { status: 404 });
    };
  }

  function corsGuide(origin) {
    return 'Respond to OPTIONS preflight with 204. Send these headers on preflight and actual responses:\n' +
      'Access-Control-Allow-Origin: ' + origin + '\n' +
      'Access-Control-Allow-Methods: POST, GET, OPTIONS\n' +
      'Access-Control-Allow-Headers: Content-Type';
  }

  async function request(fetcher, entry, timeout, origin) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeout);
    let response, text;
    try {
      response = await fetcher(entry.url, {
        method: entry.method, signal: controller.signal, credentials: 'omit', redirect: 'error',
        cache: 'no-store', referrerPolicy: 'no-referrer',
        ...(entry.body && { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(entry.body) })
      });
      entry.status = response.status;
      text = await response.text();
    } catch {
      if (controller.signal.aborted) throw Error('Timed out after ' + timeout / 1000 + ' seconds.');
      throw Error('The browser blocked the request or could not reach the server. Most likely the CORS headers are missing or the server is down. Redirects are disabled.\n' + corsGuide(origin));
    } finally {
      clearTimeout(timer);
    }
    entry.response = text;
    if (!response.ok) {
      entry.response = text.length > 300 ? text.slice(0, 300) + '…' : text;
      throw Error('HTTP ' + response.status + ': ' + (entry.response || 'empty response body'));
    }
    if (entry.method === 'POST' && !text.trim()) return;
    try { return JSON.parse(text); } catch { throw Error('Non-JSON response. Expected valid JSON.'); }
  }

  async function runCheck({ base, confirmed, sample, origin = globalThis.location?.origin,
    fetcher = globalThis.fetch, timeout = 10000, onStep = () => {} }) {
    const trace = [];
    let expected, step = 'Endpoint';
    try {
      const builtIn = ['correct', 'faulty', 'blind'].includes(sample);
      if (builtIn) {
        base = 'https://sample.invalid';
        fetcher = sampleHandler(sample);
      } else {
        base = validateBase(base);
        if (confirmed !== true) throw Error('Confirm this is a staging/test endpoint before sending.');
        if (origin === 'null') throw Error('Start node scripts/serve.js and open the local URL before connecting an endpoint.');
      }
      expected = makeDeposits({ fixed: builtIn });
      const id = expected[0].run_id;
      async function send(label, method, path, body) {
        step = label;
        onStep(step);
        const entry = { label, method, url: base + path, body };
        trace.push(entry);
        return request(fetcher, entry, timeout, origin);
      }
      await send('POST operation 1', 'POST', '/test/deposit-event', expected[0]);
      await send('POST operation 2', 'POST', '/test/deposit-event', expected[1]);
      // Reuse the original event. A delivery is not a third expected credit.
      await send('POST retry operation 1', 'POST', '/test/deposit-event', expected[0]);
      const payload = await send('GET credits', 'GET', '/test/credits?run_id=' + id);
      const actual = normalizeCredits(payload, id);
      return { expected, actual, trace, ...verdict(expected, actual) };
    } catch (error) {
      return { expected, trace, error: step + ': ' + error.message };
    }
  }

  const api = { validateBase, makeDeposits, normalizeCredits, verdict, sampleHandler, corsGuide, runCheck };
  if (typeof module !== 'undefined') module.exports = api;
  else window.XetloConnect = api;
})();
