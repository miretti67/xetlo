// Disposable localhost demo only. Run with node sample-handler.cjs
const http = require('node:http');
const origin = process.env.XETLO_ORIGIN || 'http://127.0.0.1:4173';
const runs = new Map();

http.createServer(async (req, res) => {
  const reply = (status, data) => {
    res.writeHead(status, {
      'Content-Type': 'application/json',
      'Access-Control-Allow-Origin': origin,
      'Access-Control-Allow-Methods': 'POST, GET, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
      'Cache-Control': 'no-store'
    });
    res.end(JSON.stringify(data));
  };
  if (req.headers.origin && req.headers.origin !== origin) return reply(403, 'Origin denied');
  if (req.method === 'OPTIONS') return reply(204);
  const url = new URL(req.url, 'http://127.0.0.1');
  if (req.method === 'POST' && url.pathname === '/test/deposit-event') {
    try {
      let body = '';
      req.setEncoding('utf8');
      for await (const chunk of req) {
        body += chunk;
        if (body.length > 8192) return reply(413, 'Too large');
      }
      const event = JSON.parse(body);
      if (event.synthetic !== true || event.network !== 'testnet') return reply(400, 'Synthetic testnet only');
      const { run_id, operation_id, tx_hash, customer_ref, amount, asset_code } = event;
      if (!runs.has(run_id)) runs.set(run_id, new Map());
      const credits = runs.get(run_id);
      const key = operation_id; // Faulty version: const key = tx_hash;
      if (!credits.has(key)) credits.set(key, { operation_id, tx_hash, customer_ref, amount, asset_code });
      return reply(200, { received: true });
    } catch { return reply(400, 'Invalid deposit'); }
  }
  if (req.method === 'GET' && url.pathname === '/test/credits') {
    const run_id = url.searchParams.get('run_id');
    return reply(200, { run_id, credits: Array.from(runs.get(run_id)?.values() || []) });
  }
  reply(404, 'Unknown route');
}).listen(Number(process.env.XETLO_PORT || 3000), '127.0.0.1', function () {
  console.log('Sample listening at http://127.0.0.1:' + this.address().port);
});
