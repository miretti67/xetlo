"""Read-only testnet verification using stellar-sdk 17.1.0."""
import json,requests
from pathlib import Path
from stellar_sdk import Network, SorobanServer, TransactionBuilder, scval, xdr

r=json.loads(Path('web/deposits.json').read_text())
url='https://soroban-testnet.stellar.org'
s=SorobanServer(url)
assert s.get_network().passphrase==Network.TESTNET_NETWORK_PASSPHRASE
events=requests.post(url,json=dict(id=1,jsonrpc='2.0',method='getEvents',params=r['params']),timeout=30).json()['result']['events']
assert events==r['response']['result']['events']
for e,h in zip(events,r['hashes'],strict=True):
    tx=s.get_transaction(h)
    assert e['txHash']==h and tx.status.value=='SUCCESS' and tx.ledger==e['ledger']
    print(h,tx.status.value,tx.ledger)
b=TransactionBuilder(s.load_account(r['customer']),Network.TESTNET_NETWORK_PASSPHRASE,1000)
tx=b.append_invoke_contract_function_op(r['contract'],'balance',[scval.to_address(r['customer'])]).set_timeout(60).build()
sim=s.simulate_transaction(tx)
balance=scval.from_int128(xdr.SCVal.from_xdr(sim.results[0].xdr))
print('Simulated balance read',balance,'ledger',sim.latest_ledger)
assert balance==200
