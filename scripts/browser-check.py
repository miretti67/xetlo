"""Optional end-to-end checks. Run against the local Xetlo server, never a staging app."""
import argparse
import json
from pathlib import Path
import shutil
import zipfile
from playwright.sync_api import sync_playwright, expect

root = Path(__file__).resolve().parents[1]
args = argparse.ArgumentParser()
args.add_argument('--port', type=int, default=4173)
args.add_argument('--sample-port', type=int, default=3000)
args.add_argument('--live', action='store_true', help='Also read Horizon and testnet RPC')
config = args.parse_args()
origin = f'http://127.0.0.1:{config.port}'
sample = f'http://127.0.0.1:{config.sample_port}'
proof = json.loads((root/'evidence/testnet.json').read_text())
tx = proof['hash']

with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=shutil.which('chromium'))
    ctx = browser.new_context(reduced_motion='reduce', viewport={'width':1440,'height':900})
    ctx.grant_permissions(['clipboard-read','clipboard-write'],origin=origin)
    page = ctx.new_page()
    page.set_default_timeout(6000)
    errors = []
    page.on('pageerror',lambda err:errors.append(str(err)))
    page.goto(origin)
    loc = page.locator
    click = page.click
    page.evaluate('document.fonts.ready')
    assert loc('#navLinks a').all_inner_texts() == ['Replay','Connect','Evidence','Coverage','Run locally']
    for item in loc('#navLinks a').all():
        item.click()
        target = item.get_attribute('href')
        assert page.url.endswith(target)
        assert loc(target).bounding_box()['y'] >= 0
    click('.nav-cta')
    expect(loc('#actualTotal')).to_have_text('103.48')
    expect(loc('#simTitle')).to_contain_text('103.48 XLM')
    click('.hero-actions [data-try]')
    expect(loc('#missingTotal')).to_have_text('0.93 XLM')
    loc('#heroStart').press('Enter')
    expect(loc('#replay')).to_be_focused()
    expect(loc('#verdict')).to_have_text('Passed')
    expect(loc('#txHash')).to_have_text(tx)
    expect(loc('#horizonLink')).to_have_attribute('href',proof['horizon'])
    expect(loc('#explorerLink')).to_have_attribute('href',proof['explorer'])
    click('[data-example="1"]')
    expect(loc('#simTitle')).to_contain_text('USDC')
    click('[data-example="0"]')
    for mode, count in [('negative',11),('reference',12)]:
        click(f'[data-coverage="{mode}"]')
        assert loc('.case-btn').count()==12
        assert loc('.case-status.fail').count()==12-count
        for case in loc('.case-btn').all():
            case.click()
            expect(case).to_have_attribute('aria-pressed','true')
            assert loc('#caseTitle').inner_text() in case.inner_text()
    print('Replay, evidence, anchors and 24 coverage selections passed')
    click('#nodeExample summary')
    for selector,value in [('#copyHash',tx),('#copyCommand','node check.js --demo'),('#copyHandler',loc('#handlerCode').text_content())]:
        click(selector)
        expect(loc(selector)).to_have_text('Copied')
        assert page.evaluate('navigator.clipboard.readText()')==value
    with page.expect_download() as d:
        click('a[download]')
    with zipfile.ZipFile(d.value.path()) as archive:
        assert archive.testzip() is None
        assert json.loads(archive.read('xetlo/package.json'))==json.loads((root/'package.json').read_text())
    print('Three clipboard actions and the source download passed')
    for mode in ['correct','faulty','blind','correct']:
        click(f'[data-sample="{mode}"]')
        click('#trySample')
        expect(loc('#checkStatus .verdict')).to_have_text('FAIL' if mode!='correct' else 'PASS')
        expect(loc('#checkStatus')).to_contain_text('SAMPLE')
        click('#trace summary')
        assert loc('#payloads h4').count()==4
        assert 'retry operation 1' in loc('#payloads h4').nth(2).inner_text()
        assert '0.93' in loc('#payloads').inner_text()
    for url,reason in [('bad','Invalid URL'),('http://staging.example.com','require HTTPS'),(sample,'Confirm this is')]:
        loc('#baseUrl').fill(url)
        click('#sendStaging')
        expect(loc('#checkStatus')).to_contain_text(reason)
        expect(loc('#checkStatus .verdict')).to_have_count(0)
    loc('#stagingConsent').check()
    click('#sendStaging')
    expect(loc('#checkStatus .verdict')).to_have_text('PASS')
    assert 'SAMPLE' not in loc('#checkStatus').inner_text()
    loc('#baseUrl').fill(origin+'/no-route')
    expect(loc('#stagingConsent')).not_to_be_checked()
    loc('#stagingConsent').check()
    click('#sendStaging')
    expect(loc('#checkStatus')).to_contain_text('HTTP 405')
    page.route(sample+'/blocked/**',lambda route:route.abort('failed'))
    loc('#baseUrl').fill(sample+'/blocked')
    loc('#stagingConsent').check()
    click('#sendStaging')
    expect(loc('#checkStatus')).to_contain_text('Access-Control-Allow-Origin: '+origin)
    print('Sample PASS/FAIL, inspector, URL, consent, localhost HTTP, CORS and status checks passed')
    # Exercise the browser's status panel with intercepted loopback responses.
    def mock_credits(route):
        if route.request.method == 'POST':
            route.fulfill(status=204)
        else:
            route.fulfill(content_type='application/json',body=body)
    page.route(origin+'/mock/**', mock_credits)
    loc('#baseUrl').fill(origin+'/mock')
    loc('#stagingConsent').check()
    for body, message in [('oops', 'Non-JSON'),('{"credits":5}', 'Invalid credits schema'),
                          ('{"run_id":"old","credits":[]}', 'different run_id'),('[]','Zero credits')]:
        click('#sendStaging')
        expect(loc('#checkStatus')).to_contain_text(message)
        if body=='[]':
            expect(loc('#checkStatus .verdict')).to_have_text('FAIL')
            expect(loc('.credit-table .missing')).to_have_count(2)
        else:
            expect(loc('#checkStatus .verdict')).to_have_count(0)
            expect(loc('#checkStatus')).to_contain_text('Could not verify')
    print('Non-JSON, invalid schema, mismatched run and zero-credit UI passed')
    loc('#importHash').fill('a'*65)
    click('#importFetch')
    expect(loc('#importMessage')).to_contain_text('Invalid hash')
    loc('#contract').fill('C-invalid')
    click('#fetchEvents')
    expect(loc('#rpcMessage')).to_contain_text('valid')
    click('#useNative')
    if config.live:
        loc('#importHash').fill(tx)
        click('#importFetch')
        expect(loc('#importPreview')).to_be_visible(timeout=20000)
        click('#importReplay')
        expect(loc('#networkTag')).to_have_text('Imported')
        expect(loc('#txHash')).to_have_text(tx)
        loc('#importNetwork').select_option('public')
        expect(loc('#importPreview')).to_be_hidden()
        click('#importFetch')
        expect(loc('#importMessage')).to_contain_text('not found on selected network',timeout=20000)
        click('#fetchEvents')
        expect(loc('#fetchEvents')).to_be_enabled(timeout=35000)
        print('Testnet RPC',loc('#rpcMessage').inner_text())
        expect(loc('#eventRows article')).to_have_count(10)
        click('#eventRows article:first-child summary')
        assert 'symbol · transfer' in loc('#eventRows article').first.inner_text()
        print('First event',loc('#eventRows article').first.locator('code').first.inner_text())
        click('#moreEvents')
        expect(loc('#eventRows article')).to_have_count(20,timeout=18000)
        print('Live import, wrong network and two Soroban pages passed')
    rpc = 'https://soroban-testnet.stellar.org/'
    def mock_rpc(route):
        request = route.request.post_data_json
        answer = {'result':{'sequence':999}} if request['method']=='getLatestLedger' else response
        route.fulfill(json={'jsonrpc':'2.0','id':1,**answer},headers={'Access-Control-Allow-Origin':origin})
    page.route(rpc, mock_rpc)
    for response, msg in [({'result':{'events':[]}}, 'No matching events in the last 100 ledgers'),
                          ({'error':{'message':'ledger out of range'}}, 'retention'),
                          ({'error':{'message':'RPC unavailable'}}, 'RPC unavailable')]:
        click('#fetchEvents')
        expect(loc('#rpcMessage')).to_contain_text(msg)
        expect(loc('#eventRows article')).to_have_count(0)
        expect(loc('#moreEvents')).to_be_hidden()
    print('RPC empty, retention and server error UI passed')
    page.set_viewport_size({'width':390,'height':844})
    loc('#navMenu').press('Enter')
    page.keyboard.press('Tab')
    expect(loc('#navLinks a').first).to_be_focused()
    page.keyboard.press('Escape')
    expect(loc('#navMenu')).to_be_focused()
    expect(loc('#navLinks')).to_be_hidden()
    click('#navMenu')
    click('#navLinks a[href="#connect"]')
    expect(loc('#navLinks')).to_be_hidden()
    click('#themeToggle')
    expect(loc('html')).to_have_attribute('data-theme','dark')
    click('[data-sample="faulty"]')
    click('#trySample')
    click('#trace summary')
    for width in [320,360,375,390,414,480,740,761,800,901,950,951,1024,1440]:
        page.set_viewport_size({'width':width,'height':844})
        overflow = page.evaluate("""[...document.querySelectorAll('body *')].filter(e=>e.clientWidth &&
          e.scrollWidth>e.clientWidth+2 && !['INPUT','SELECT'].includes(e.tagName) &&
          e.className!=='sr-only').map(e=>[e.tagName,e.id,e.className])""")
        assert not overflow,(width,overflow)
    assert not errors,errors
    print('Mobile menu, keyboard, theme and layout checks passed at 14 widths')
    browser.close()
