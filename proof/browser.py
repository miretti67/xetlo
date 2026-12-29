import sys
from playwright.sync_api import sync_playwright, expect
import shutil
from pathlib import Path

with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=shutil.which('chromium'))
    p=browser.new_page(viewport={'width':1350,'height':1100},reduced_motion='reduce')
    p.set_default_timeout(6000)
    p.goto('http://127.0.0.1:4173/#connect')
    for port,result in [(4311,'PASS'),(4312,'FAIL')]:
        p.fill('#baseUrl',f'http://127.0.0.1:{port}')
        p.check('#stagingConsent')
        p.click('#sendStaging')
        expect(p.locator('#checkStatus .verdict')).to_have_text(result)
        expect(p.locator('.delivery-summary')).to_contain_text('3 deliveries · 2 credits')
        assert p.locator('#payloads h4').count()==4
        print(port,p.inner_text('#creditPanel'))
        p.locator('#connect').screenshot(path=f'proof/{result}.png')
    if '--live' in sys.argv:
        p.click('#refreshDeposits')
        expect(p.locator('#depositStatus')).to_contain_text('Live RPC',timeout=20000)
        print(p.inner_text('#deposits'))
        p.locator('#deposits').screenshot(path='proof/deposits.png')
    browser.close()
