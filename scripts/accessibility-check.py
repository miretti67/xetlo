from playwright.sync_api import sync_playwright
from pathlib import Path
import argparse,json,subprocess,time,os,tempfile,urllib.request
parser=argparse.ArgumentParser(description='Local Xetlo browser regression checks, no network calls needed.')
parser.add_argument('--port',type=int,default=4174)
parser.add_argument('--chromium',default=None,help='Optional system Chromium path; otherwise use Playwright Chromium')
parser.add_argument('--output',type=Path,default=None,help='Optional output directory for results and captures')
args=parser.parse_args()
R=Path(__file__).resolve().parents[1]
OUT=args.output or Path(tempfile.mkdtemp(prefix='xetlo-accessibility-'))
OUT.mkdir(parents=True,exist_ok=True)
result={}
log=(OUT/'server.log').open('w')
URL=f'http://127.0.0.1:{args.port}/'
server=subprocess.Popen(['node','scripts/serve.js','--port',str(args.port)],cwd=R,stdout=log,stderr=subprocess.STDOUT)
BROWSER=args.chromium
def check(cond,msg):
 if not cond:raise AssertionError(msg)
def open_doc(pg,id):
 d=pg.locator('details[data-doc]').filter(has=pg.locator(id))
 if d.get_attribute('open') is None:d.locator('summary').first.click()
def click(pg,sel,mobile=False):
 loc=pg.locator(sel).first
 if mobile: loc.tap()
 else: loc.click()
def checks(pg,w,mobile):
 errs=[];pg.on('pageerror',lambda e: errs.append(str(e)))
 pg.goto(URL,wait_until='load');pg.evaluate('document.fonts.ready')
 check(pg.title()=='Xetlo: Catch deposit bugs before release','title')
 assert pg.locator('#actualTotal').inner_text()=='102.55'
 assert pg.locator('#missingTotal').inner_text()=='0.93 USDC'
 pg.wait_for_timeout(120)
 # explicit stop while intro is running; final numbers remain visible
 click(pg,'#replayIntro',mobile)
 check(pg.locator('#pauseIntro').is_enabled(),'pause intro enabled')
 click(pg,'#pauseIntro',mobile)
 check(not pg.locator('.front-visual').evaluate("(e)=>e.classList.contains('intro-playing')"),'hero paused')
 check(pg.locator('.visual-amount').is_visible(),'static hero value')
 # real click/tap for usual flow
 click(pg,'#themeToggle',mobile)
 assert pg.locator('html').get_attribute('data-theme')=='dark'
 click(pg,'#themeToggle',mobile)
 assert pg.locator('html').get_attribute('data-theme')=='light'
 click(pg,'.hero-actions a[href="#demo"]',mobile)
 click(pg,'[data-mode="operation"]',mobile)
 assert pg.locator('#actualTotal').inner_text()=='103.48'
 assert pg.locator('#missingTotal').inner_text()=='0.00 USDC'
 assert pg.locator('#verdict').inner_text()=='Passed'
 pg.get_by_role('button',name='Testnet XLM').click() if not mobile else pg.get_by_role('button',name='Testnet XLM').tap()
 assert pg.locator('#currency').inner_text()=='XLM'
 click(pg,'#resetReplay',mobile)
 assert pg.locator('#actualTotal').inner_text()=='102.55'
 assert pg.locator('#currency').inner_text()=='USDC'
 assert pg.locator('#verdict').inner_text()=='Failed'
 assert pg.get_by_role('button',name='Public USDC').get_attribute('aria-pressed')=='true'
 assert pg.locator('[data-mode="hash"]').get_attribute('aria-pressed')=='true'
 # repeat reset and check results remain deterministic
 click(pg,'#resetReplay',mobile)
 assert pg.locator('#actualTotal').inner_text()=='102.55'
 for mode in ['light','dark']:
  if pg.locator('html').get_attribute('data-theme')!=mode:click(pg,'#themeToggle',mobile)
  pg.locator('#replay').scroll_into_view_if_needed();pg.screenshot(path=str(OUT/f'{w}-{mode}-replay.png'))
  assert pg.evaluate('document.documentElement.scrollWidth-innerWidth')<=1
 # rendered dynamic native asset labels and journals have no em dash
 pg.get_by_role('button',name='Testnet XLM').click()
 open_doc(pg,'#evidence')
 assert pg.locator('#issuer').inner_text()=='Native asset, no issuer'
 open_doc(pg,'#coverage')
 pg.locator('#caseGroups button').filter(has_text='Standard XLM').click()
 assert 'Native asset, no issuer' in pg.locator('#inspector').inner_text()
 # Connect all modes, repeat byte-for-byte visible trace
 open_doc(pg,'#connect')
 for sample,expect in [('correct','PASS'),('faulty','FAIL'),('blind','FAIL')]:
  click(pg,f'[data-sample="{sample}"]',mobile)
  traces=[]
  for _ in range(2):
   click(pg,'#trySample',mobile)
   pg.locator('#checkStatus .verdict').wait_for()
   assert pg.locator('#checkStatus .verdict').inner_text()==expect
   traces.append(pg.locator('#payloads').text_content())
  assert traces[0]==traces[1],f'{sample}: varying trace'
 click(pg,'#resetSample',mobile)
 assert pg.locator('[data-sample="correct"]').get_attribute('aria-pressed')=='true'
 assert 'Expected credits' in pg.locator('#checkStatus').inner_text()
 # start link lands on accessible step list
 if mobile:click(pg,'#navMenu',True)
 click(pg,'#navLinks a[href="#start-testing"]',mobile)
 assert pg.url.endswith('#start-testing')
 assert pg.locator('.walkthrough-steps li').count()==3
 # all primary visible controls big enough on mobile
 sizes={}
 for selector in ['#themeToggle','#resetReplay','[data-mode="hash"]','[data-mode="operation"]','#replayIntro','#pauseIntro','#trySample','#resetSample','.walkthrough-steps a','.demo-evidence']:
  loc=pg.locator(selector).first;loc.scroll_into_view_if_needed()
  bb=loc.bounding_box(); sizes[selector]=[round(bb['width'],1),round(bb['height'],1)]
  assert bb['width']>=44-0.1 and bb['height']>=44-0.1,(w,selector,bb)
 assert chr(0x2014) not in pg.locator('body').inner_text()
 assert not errs,errs
 return {'width':w,'touch':mobile,'light_dark':'pass','intro_pause':'pass','replay_reset':'pass','connect_repeat_and_reset':'pass','no_overflow':'pass','tap_sizes':sizes}
try:
 for _ in range(40):
  if server.poll() is not None: raise RuntimeError('Local server exited; try a different --port')
  try:
   with urllib.request.urlopen(URL,timeout=0.5) as response: 
    if response.status==200: break
  except Exception: time.sleep(0.25)
 else: raise RuntimeError('Local server did not respond')
 with sync_playwright() as p:
  b=p.chromium.launch(executable_path=BROWSER,args=['--no-sandbox','--disable-dev-shm-usage','--disable-gpu','--autoplay-policy=no-user-gesture-required'])
  for w,h in [(360,800),(390,844),(430,932),(1440,1000)]:
   mobile=w<600
   page=b.new_page(viewport={'width':w,'height':h},device_scale_factor=1,is_mobile=mobile,has_touch=mobile)
   result[str(w)]=checks(page,w,mobile);print('PASS width',w,flush=True);page.close()
  page=b.new_page(viewport={'width':1440,'height':1000},reduced_motion='no-preference')
  page.goto(URL+'#start-testing',wait_until='load')
  page.locator('.xetlo-motion-frame').scroll_into_view_if_needed()
  page.wait_for_function("!document.querySelector('#xetlo-motion video').paused",timeout=12000)
  page.locator('.xetlo-motion-control').click()
  assert page.locator('.xetlo-motion-control').inner_text()=='Play walkthrough'
  assert page.locator('#xetlo-motion video').evaluate('(v)=>v.paused')
  page.emulate_media(reduced_motion='reduce');page.wait_for_timeout(200)
  assert page.locator('#xetlo-motion video').evaluate('(v)=>v.paused')
  assert not page.locator('.xetlo-motion-control').is_visible()
  assert not page.locator('#replayIntro').is_visible()
  assert page.locator('.walkthrough-steps').is_visible()
  page.emulate_media(reduced_motion='no-preference');page.wait_for_timeout(200)
  assert page.locator('.xetlo-motion-control').is_visible() and page.locator('.xetlo-motion-control').inner_text()=='Play walkthrough'
  assert page.locator('#xetlo-motion video').evaluate('(v)=>v.paused')
  page.locator('.xetlo-motion-control').click()
  page.wait_for_function("!document.querySelector('#xetlo-motion video').paused",timeout=12000)
  page.locator('.xetlo-motion-control').click()
  page.screenshot(path=str(OUT/'walkthrough-paused.png'))
  result['motion']='pause, reduced motion on/off, resume, pause: pass';print('PASS video motion',flush=True);page.close()
  # blocked data and media separately, not conflated
  page=b.new_page(viewport={'width':390,'height':844},is_mobile=True,has_touch=True)
  page.route('**/report-data.js',lambda r:r.abort())
  page.goto(URL,wait_until='load')
  assert page.locator('#verdict').inner_text()=='Static example'
  assert '103.48 USDC' in page.locator('#resultNote').inner_text()
  page.locator('#themeToggle').tap();assert page.locator('html').get_attribute('data-theme')=='dark'
  page.locator('#navMenu').tap();assert page.locator('#navMenu').get_attribute('aria-expanded')=='true'
  page.locator('#navLinks a[href="#demo"]').tap();assert page.url.endswith('#demo')
  assert page.locator('#actualTotal').inner_text()=='102.55'
  page.screenshot(path=str(OUT/'report-blocked.png'));page.close()
  page=b.new_page(viewport={'width':390,'height':844},reduced_motion='reduce')
  page.route('**/media/xetlo/**',lambda r:r.abort())
  page.goto(URL+'#start-testing',wait_until='load')
  assert page.locator('.walkthrough-steps').inner_text().count('Try the replay')==1
  assert page.locator('.walkthrough-steps a[href="#local"]').is_visible()
  assert page.locator('.walkthrough-steps a[href="#integration"]').is_visible()
  page.locator('#xetlo-motion').scroll_into_view_if_needed()
  page.locator('.xetlo-motion-frame').wait_for(state='hidden',timeout=8000)
  page.screenshot(path=str(OUT/'media-blocked.png'));page.close()
  page=b.new_page(viewport={'width':390,'height':844},java_script_enabled=False)
  page.goto(URL+'#demo',wait_until='load')
  assert '103.48 USDC' in page.locator('#resultNote').inner_text()
  assert page.locator('#actualTotal').inner_text()=='102.55'
  assert 'Static example only' in page.locator('noscript').first.inner_text()
  assert page.locator('.walkthrough-steps').count()==1
  page.close();result['fallback']='media blocked, report-data blocked, JS disabled: pass';print('PASS fallbacks',flush=True)
  b.close()
finally:
 server.terminate()
 (OUT/'results.json').write_text(json.dumps(result,indent=2)+'\n');print('Results:',OUT/'results.json')
