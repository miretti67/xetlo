"""Fresh testnet demonstration. Run from project root."""
import hashlib, json, os, time, requests
from pathlib import Path
from stellar_sdk import Keypair, SorobanServer, Network, TransactionBuilder, scval, xdr

rpc='https://soroban-testnet.stellar.org'
server=SorobanServer(rpc)
network=Network.TESTNET_NETWORK_PASSPHRASE
if server.get_network().passphrase!=network:
    raise RuntimeError('Unexpected network')
wasm=Path('contract/target/wasm32v1-none/release/xetlo.wasm').read_bytes()
key=Keypair.from_secret(os.environ['XETLO_TEST_SECRET']) if 'XETLO_TEST_SECRET' in os.environ else Keypair.random()
customer=key.public_key
if 'XETLO_TEST_SECRET' not in os.environ:
    requests.get('https://friendbot.stellar.org/',params={'addr':customer},timeout=90).raise_for_status()
    time.sleep(5)

def builder():
    return TransactionBuilder(server.load_account(customer), network, 1000).set_timeout(120)

def submit(label,b):
    tx=server.prepare_transaction(b.build())
    tx.sign(key)
    print(label,tx.hash_hex(),flush=True)
    sent=server.send_transaction(tx)
    if sent.status.value not in ('PENDING','DUPLICATE'):
        raise RuntimeError(sent.status,sent.error_result_xdr)
    for _ in range(45):
        time.sleep(2)
        r=server.get_transaction(sent.hash)
        if r.status.value=='NOT_FOUND': continue
        if r.status.value!='SUCCESS': raise RuntimeError(r.status)
        Path(f'proof/{label}.json').write_text(r.model_dump_json(by_alias=True,exclude_none=True,indent=2))
        meta=xdr.TransactionMeta.from_xdr(r.result_meta_xdr)
        return sent.hash,r.ledger,(meta.v4 or meta.v3).soroban_meta.return_value
    raise TimeoutError(sent.hash)

submit('upload',builder().append_upload_contract_wasm_op(wasm))
_,_,value=submit('create',builder().append_create_contract_op(hashlib.sha256(wasm).digest(),customer))
cid=scval.from_address(value).address
print(cid,flush=True)
hashes=[]
ledgers=[]
for i,amount in enumerate([125,75],1):
    h,l,v=submit(f'deposit{i}',builder().append_invoke_contract_function_op(cid,'deposit',[scval.to_address(customer),scval.to_int128(amount)]))
    hashes.append(h)
    ledgers.append(l)
    print(l,scval.from_int128(v),flush=True)
params=dict(startLedger=ledgers[0],endLedger=ledgers[-1]+1,filters=[dict(type='contract',contractIds=[cid])])
r=requests.post(rpc,json=dict(jsonrpc='2.0',id=1,method='getEvents',params=params),timeout=30).json()
if 'error' in r: raise RuntimeError(r)
assert [e['txHash'] for e in r['result']['events']]==hashes
Path('web/deposits.json').write_text(json.dumps(dict(rpc=rpc,contract=cid,customer=customer,hashes=hashes,params=params,response=r),indent=2))
