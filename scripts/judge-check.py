"""Run from project root with Chromium and Playwright. --live adds read-only RPC."""
import json, shutil, sys
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

out = Path('artifacts/screenshots')
record = json.loads(Path('web/deposits.json').read_text())
with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=shutil.which('chromium'))
    page = browser.new_page(viewport={'width':1350, 'height':1080}, reduced_motion='reduce')
    loc = page.locator
    def static(route):
        file = Path('web') / (route.request.url.split('/')[-1] or 'index.html')
        if file.is_file():
            route.fulfill(path=file)
        else:
            route.fulfill(content_type='text/html',body='<!doctype html>')
    page.route('https://review.invalid/**',static)
    page.goto('https://review.invalid/')
    page.evaluate('document.fonts.ready')
    for mode, count in [('correct',2),('faulty',1),('blind',3)]:
        page.click(f'[data-sample={mode}]')
        page.click('#trySample')
        expect(loc('#checkStatus .verdict')).to_have_text('PASS' if count==2 else 'FAIL')
        expect(loc('.delivery-summary')).to_contain_text(f'{count} credit')
        assert loc('#payloads h4').count()==4
        loc('#connect').screenshot(path=out/f'{mode}.png')
        if mode=='correct':
            loc('#connect').screenshot(path=out/'connect-desktop-light.png')
    print('PASS: 3 sample modes and 4 inspector entries')
    expect(loc('#importFetch')).to_be_disabled()
    expect(loc('#refreshDeposits')).to_have_text('Check live testnet RPC in browser')
    expect(loc('#refreshDeposits')).to_be_enabled()
    loc('#import').screenshot(path=out/'import.png')
    loc('#soroban').screenshot(path=out/'supplemental.png')
    def check():
        page.click('#refreshDeposits')
        expect(loc('#refreshDeposits')).to_be_enabled(timeout=21000)
        return loc('#depositStatus').inner_text()
    if '--live' in sys.argv:
        print('Browser direct:',check())
    rpc='https://soroban-testnet.stellar.org/'
    def mock(route):
        data=route.request.post_data_json
        assert data['params']==record['params'] and data['method']=='getEvents'
        route.fulfill(json={'jsonrpc':'2.0','id':1,**answer},headers={'Access-Control-Allow-Origin':'*'})
    page.route(rpc,mock)
    answer={'result':record['response']['result']}
    assert check().startswith('Live RPC')
    answer={'error':{'message':'ledger outside retention'}}
    status=check()
    assert 'Saved snapshot only' in status and 'retention' in status
    expect(loc('#receipt')).to_contain_text('Balance 200')
    print('PASS: static origin, local-only import, simulated live match then retention failure')
    if '--live' in sys.argv:
        page.goto('http://127.0.0.1:4174/')
        expect(loc('#refreshDeposits')).to_contain_text('local Node')
        message=check()
        print('Local Node:',message)
        assert message.startswith('Live RPC')
        loc('#deposits').screenshot(path='proof/deposits.png')
    browser.close()
