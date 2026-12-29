"""Disposable native XLM test receiver. Run once per mode."""
import json, sqlite3, sys
from http.server import BaseHTTPRequestHandler, HTTPServer
from urllib.parse import urlsplit, parse_qs

fault = sys.argv[1:] == ['--fault']
db = sqlite3.connect(':memory:')
db.row_factory = sqlite3.Row
db.execute('create table postings(run_id text, operation_id text, tx_hash text, customer_ref text, amount text, asset_code text, primary key(run_id,operation_id))')

class Receiver(BaseHTTPRequestHandler):
    def reply(self, status, data=None):
        self.send_response(status)
        self.send_header('Access-Control-Allow-Origin','http://127.0.0.1:4173')
        self.send_header('Access-Control-Allow-Headers','Content-Type')
        self.send_header('Access-Control-Allow-Methods','POST, GET, OPTIONS')
        self.send_header('Content-Type','application/json')
        self.end_headers()
        if data is not None:
            print('response',data,flush=True)
            self.wfile.write(json.dumps(data).encode())

    def do_OPTIONS(self):
        self.reply(204)

    def do_POST(self):
        if self.path != '/test/deposit-event':
            return self.reply(404)
        try:
            event = json.loads(self.rfile.read(int(self.headers['Content-Length'])))
            if event['synthetic'] is not True or event['network']!='testnet' or event['asset_code']!='XLM' or event.get('asset_issuer'):
                return self.reply(400)
            print('received',event,flush=True)
            if fault:
                event['amount']='0.01'
            with db:
                db.execute('insert or ignore into postings values(:run_id,:operation_id,:tx_hash,:customer_ref,:amount,:asset_code)',event)
        except (ValueError,TypeError,KeyError,sqlite3.Error):
            return self.reply(400)
        self.reply(204)

    def do_GET(self):
        url=urlsplit(self.path)
        runs=parse_qs(url.query).get('run_id',[])
        if url.path!='/test/credits' or len(runs)!=1:
            return self.reply(400)
        self.reply(200, [dict(row) for row in db.execute('select * from postings where run_id=?',runs)])

HTTPServer(('127.0.0.1',4312 if fault else 4311), Receiver).serve_forever()
