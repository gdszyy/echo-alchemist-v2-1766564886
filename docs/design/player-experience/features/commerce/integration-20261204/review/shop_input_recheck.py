"""Independent natural-input shop probes. All UI activation goes through browser input."""
import argparse
import importlib.util
import json
from pathlib import Path
import traceback
from PIL import Image, ImageChops
from playwright.sync_api import sync_playwright

parser = argparse.ArgumentParser()
parser.add_argument('--root', type=Path, required=True)
parser.add_argument('--out', type=Path, required=True)
parser.add_argument('--only', choices=['direct','browse','failure','desktop','failure_feedback'])
args = parser.parse_args()
args.out.mkdir(parents=True, exist_ok=True)
base = args.root / 'docs/design/player-experience/features/commerce/evidence/browser/commerce_browser.py'
spec = importlib.util.spec_from_file_location('commerce_browser_support', base)
support = importlib.util.module_from_spec(spec)
spec.loader.exec_module(support)
checks = []
def record(name, actual, expected):
    ok = actual == expected
    checks.append(dict(check=name, actual=actual, expected=expected, passed=ok))
    print(('PASS ' if ok else 'FAIL ') + name, flush=True)
def dump(name, value):
    (args.out/name).write_text(json.dumps(value, ensure_ascii=False, indent=2), encoding='utf-8')

def open_shop(browser, mobile=True):
    context = browser.new_context(is_mobile=mobile, has_touch=mobile,
        viewport={'width':390,'height':844} if mobile else {'width':1280,'height':900},
        service_workers='block', storage_state=support.storage_state(support.base_account(
            resources={'rune_lightning':11,'rune_fragments':20})))
    support.StaticRoute(context,args.root,None)
    page = context.new_page()
    support.load_game(page)
    support.click_meta_shop(page)
    support.click_shop_category(page,'资源')
    return context,page

def wallet(page):
    return page.evaluate("""() => {const row=a=>[a.resources.rune_lightning||0,a.upgrades.sp_regen||0];return [row(game.saveData),row(JSON.parse(localStorage.getItem('echo_alchemist_save')))];}""")
def preview(page):return page.locator('.shop-preview-name').inner_text()
def card(page,name='雷光充能'):return support.find_shop_card(page,name)
def heading(page,name):return card(page,name).get_by_text(name,exact=True)
def capture(page,name):page.screenshot(path=str(args.out/(name+'.png')),timeout=10000)

TRACE = """
button => {
  window.reviewEvents = []; window.reviewWrites = []; window.reviewReject = false;
  const write = Storage.prototype.setItem;
  Storage.prototype.setItem=function(key,v) {
    if(key==='echo_alchemist_save'){
      const row={result:'attempt',resources:JSON.parse(v).resources,levels:JSON.parse(v).upgrades};
      reviewWrites.push(row);
      if(reviewReject){row.result='refused';throw new DOMException('review quota','QuotaExceededError');}
      const receipt=write.call(this,key,v); row.result='durable'; return receipt;
    }return write.call(this,key,v);
  };
  const pane=document.querySelector('#shop-upgrade-preview');
  const list=document.querySelector('#shop-items-container');
  for(const type of ['pointerdown','pointerup','pointercancel','touchstart','touchend','touchcancel','click']){
    document.addEventListener(type,e=>{
      const x=e.changedTouches?.[0]?.clientX ?? e.clientX;
      const y=e.changedTouches?.[0]?.clientY ?? e.clientY;
      const top=button.getBoundingClientRect().top;
      const hit=document.elementFromPoint(x,y);
      reviewEvents.push({type:e.type,trusted:e.isTrusted,x,y,pointer:e.pointerType||null,
        target:e.target.tagName, targetText:e.target.textContent?.slice(0,45),
        originalButton:button.contains(e.target),atPoint:button.contains(hit),top,
        scroll:list.scrollTop,preview:pane.querySelector('.shop-preview-name').textContent,
        h:pane.getBoundingClientRect().height});
    },true);
  }
}
"""
def trace(page):
    b=card(page).locator('button')
    b.scroll_into_view_if_needed()
    b.evaluate(TRACE)
    return b
def input_results(page):return page.evaluate('()=>({events:reviewEvents,writes:reviewWrites})')

def direct(page):
    b=trace(page)
    record('first tap starts on another preview',preview(page),'博学多才')
    record('mobile viewport and minimum button height',b.evaluate("el=>[innerWidth,innerHeight,el.getBoundingClientRect().height>=44]"),[390,844,True])
    capture(page,'direct-before')
    b.tap(timeout=5000)
    result=input_results(page);dump('direct-events.json',result)
    seq=[e for e in result['events'] if e['type'] in ('pointerdown','pointerup','click')]
    record('first trusted physical tap ends on same purchase target',[(e['type'],e['trusted'],e['originalButton'],e['atPoint']) for e in seq],
           [(t,True,True,True) for t in ('pointerdown','pointerup','click')])
    if seq:
        spread=lambda key:max(e[key] for e in seq)-min(e[key] for e in seq)
        record('finger point, buyer geometry, shelf and preview stable through click',
            [spread('x')<=1,spread('y')<=1,spread('top')<=1,spread('h')<=1,spread('scroll')<=1,
             {e['preview'] for e in seq}=={'博学多才'}],[True]*6)
    record('direct tap purchases level one once',[wallet(page),[w['result'] for w in result['writes']]],[[[9,1],[9,1]],['durable']])
    desc=page.locator('#shop-upgrade-preview').inner_text()
    record('purchase shows lightning next price and effect', [preview(page),'3 闪电符文' in desc,'6%' in desc],['雷光充能',True,True])
    capture(page,'direct-after')
    page.reload(wait_until='domcontentloaded')
    support.wait_loaded(page)
    record('cold refresh keeps tapped purchase',wallet(page),[[9,1],[9,1]])

def browse(page):
    trace(page)
    expected=[]
    for name in ('雷光充能','博学多才','雷光充能','博学多才'):
        heading(page,name).tap()
        expected.append(preview(page))
    record('short and long preview alternate twice after completed taps',expected,['雷光充能','博学多才']*2)
    card(page).get_by_text('2 闪电符文',exact=True).tap()
    record('card headings and price select without payment', [preview(page),wallet(page),len(input_results(page)['writes'])],['雷光充能',[[11,0],[11,0]],0])
    full=page.locator('.shop-preview-desc').evaluate("""e=>{const r=e.getBoundingClientRect();const p=e.closest('#shop-upgrade-preview').getBoundingClientRect();
        const cs=getComputedStyle(e);return {text:e.textContent,allText:(e.scrollHeight<=e.clientHeight+1 && r.top>=p.top-1 && r.bottom<=p.bottom+1),
         wrap:cs.whiteSpace,scrollH:e.scrollHeight,h:e.clientHeight,top:r.top,bottom:r.bottom,panelBottom:p.bottom};}""")
    dump('full-preview.json',full);record('full long preview fits',full['allText'] and '3%' in full['text'],True)
    capture(page,'long-preview')
    shelf=page.locator('#shop-items-container')
    heading(page,'博学多才').scroll_into_view_if_needed()
    def scroll():return shelf.evaluate('e=>[e.scrollTop,e.scrollHeight-e.clientHeight]')
    session=page.context.new_cdp_session(page)
    def swipe(cancel=False):
        box=shelf.bounding_box()
        x=box['x']+max(15,box['width']*.15)
        start=box['y']+box['height']*.82
        end=box['y']+box['height']*.22
        session.send('Input.dispatchTouchEvent',{'type':'touchStart','touchPoints':[{'x':x,'y':start}]})
        if not cancel:
            for step in range(1,7):
                session.send('Input.dispatchTouchEvent',{'type':'touchMove','touchPoints':[{'x':x,'y':start+(end-start)*step/6}]})
        session.send('Input.dispatchTouchEvent',{'type':'touchCancel' if cancel else 'touchEnd','touchPoints':[]})
        page.wait_for_timeout(180)
    before=scroll();swipe(True)
    for step in range(8):
        s=scroll()
        if step and s[0]>=s[1]-1:break
        swipe()
    after=scroll();session.detach()
    r=input_results(page);dump('swipe-and-cancel.json',{'before':before,'after':after,**r})
    record('trusted cancel and swipe cause zero transactions and preserve preview',
        [any(e['type']=='touchcancel' and e['trusted'] for e in r['events']),len(r['writes']),preview(page),wallet(page)],
        [True,0,'雷光充能',[[11,0],[11,0]]])
    record('shelf reached its scroll end with native gestures',after[1]>0 and after[0]>=after[1]-1 and after[0]>before[0],True)
    card(page).locator('button').tap()
    record('tap after preview purchases once',wallet(page),[[9,1],[9,1]])

def failure(page, keyboard=False):
    prefix='keyboard-' if keyboard else ''
    def check(name,value,expected):record(prefix+name,value,expected)
    b=trace(page);page.evaluate('()=>{reviewReject=true;}')
    def activate():
        if keyboard:
            for _ in range(45):
                if b.evaluate('e=>e===document.activeElement'):break
                page.keyboard.press('Tab')
            assert b.evaluate('e=>e===document.activeElement'),'keyboard did not reach actual buyer'
            page.keyboard.press('Enter')
        else:b.tap()
    if keyboard:
        heading(page,'博学多才').click()
    activate()
    rows=input_results(page)
    toast=page.locator('#toast')
    visible=toast.inner_text()
    page.wait_for_function("""()=>{const e=document.querySelector('#toast');return e.classList.contains('toast-visible') && Number(getComputedStyle(e).opacity)>=0.95}""",timeout=900)
    box=toast.bounding_box()
    text_bounds=toast.evaluate("""e=>{const range=document.createRange();range.selectNodeContents(e);return range.getBoundingClientRect().toJSON()}""")
    state=wallet(page)
    capture(page,prefix+'refused')
    stacking=toast.evaluate("""e=>{const panel=document.querySelector('#phase-shop');
        const rect=e.getBoundingClientRect();const prior=e.style.pointerEvents;
        e.style.pointerEvents='auto';
        try {const hit=document.elementFromPoint(rect.x+rect.width/2,rect.y+rect.height/2);
            return {noticeZ:getComputedStyle(e).zIndex,shopZ:getComputedStyle(panel).zIndex,
              noticeOpacity:getComputedStyle(e).opacity,shopBackground:getComputedStyle(panel).backgroundColor,
              topAtCenter:hit?.id||hit?.tagName,noticeWinsHit:e===hit||e.contains(hit)};
        }finally{e.style.pointerEvents=prior}}""")
    page.wait_for_function("""()=>Number(getComputedStyle(document.querySelector('#toast')).opacity)<0.01""",timeout=2500)
    capture(page,prefix+'refused-after-fade')
    area=tuple(round(text_bounds[k]) for k in ('left','top','right','bottom'))
    image_now=Image.open(args.out/(prefix+'refused.png')).convert('RGB').crop(area)
    image_gone=Image.open(args.out/(prefix+'refused-after-fade.png')).convert('RGB').crop(area)
    delta=ImageChops.difference(image_now,image_gone).get_flattened_data()
    visible_pixels=sum(max(p)>=40 for p in delta)
    min_visible_pixels=max(50,int(image_now.width*image_now.height*.02))
    viewport=page.viewport_size
    on_screen=area[0]>=0 and area[1]>=0 and area[2]<=viewport['width'] and area[3]<=viewport['height']
    dump(prefix+'refused.json',{'wallet':state,'toast':visible,'toastBounds':box,'textBounds':area,'stacking':stacking,
        'visiblePixels':visible_pixels,'requiredPixels':min_visible_pixels,'inViewport':on_screen,**rows})
    check('refused trusted click reaches one storage attempt',[len([e for e in rows['events'] if e['type']=='click' and e['originalButton'] and e['trusted']]),[w['result'] for w in rows['writes']]],[1,['refused']])
    check('refusal leaves both balances and levels unchanged',state,[[11,0],[11,0]])
    check('rendered failure text differs from same area after natural fade',
        on_screen and stacking['noticeWinsHit'] and visible_pixels>=min_visible_pixels and visible=='购买未保存，余额和等级已恢复。',True)
    page.evaluate('()=>{reviewReject=false;}')
    activate()
    final=input_results(page)
    dump(prefix+'retried.json',{'wallet':wallet(page),**final})
    check('same product retry charges the original price exactly once', [wallet(page),[w['result'] for w in final['writes']]],[[[9,1],[9,1]],['refused','durable']])
    page.get_by_role('button',name='返回主菜单',exact=True).click()
    page.wait_for_function("()=>game.phase==='meta'")
    check('outside shop toast returns to original stacking',toast.evaluate('e=>getComputedStyle(e).zIndex'),'200')

def failure_keyboard(page):
    failure(page,keyboard=True)

def desktop(page):
    b=card(page).locator('button')
    b.evaluate(TRACE)
    heading(page,'雷光充能').hover()
    p=preview(page)
    page.wait_for_timeout(250)
    record('desktop real mouse preview stable at rest',[p,preview(page)],['雷光充能','雷光充能'])
    heading(page,'博学多才').hover()
    record('desktop hover selects short description',preview(page),'博学多才')
    heading(page,'博学多才').click()
    def active():
        return page.evaluate("""()=>{const e=document.activeElement,c=e?.closest('.shop-upgrade-card');return {tag:e?.tagName,card:c?.querySelector('.text-sm.font-bold')?.textContent||null,isCard:e===c,preview:document.querySelector('.shop-preview-name')?.textContent};}""")
    def tab_to_charge_button():
        for j in range(45):
            s=active()
            if s['card']=='雷光充能' and s['tag']=='BUTTON':return s
            page.keyboard.press('Tab')
        raise AssertionError('keyboard could not reach charge purchase')
    first=tab_to_charge_button()
    record('Tab into charge button shows its own preview',first['preview'],'雷光充能')
    page.keyboard.press('Shift+Tab')
    charge_focus=active()
    record('reverse Tab from buyer first reaches its parent card',[charge_focus['card'],charge_focus['isCard']],['雷光充能',True])
    page.keyboard.press('Shift+Tab')
    prev=active()
    record('reverse Tab to preceding enabled buyer previews its own product',
        [prev['tag'],bool(prev['card'] and prev['card']!='雷光充能'),prev['preview']==prev['card']],['BUTTON',True,True])
    tab_to_charge_button();page.keyboard.press('Enter')
    record('native Enter purchase persists',wallet(page),[[9,1],[9,1]])
    tab_to_charge_button();page.keyboard.press('Space')
    record('native Space purchase persists',wallet(page),[[6,2],[6,2]])
    dump('desktop.json',{'charge':first,'retreated':prev,'state':wallet(page),**input_results(page)})

with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=str(support.DEFAULT_CHROME),headless=True)
    try:
        cases=(failure,failure_keyboard) if args.only=='failure_feedback' else (direct,browse,failure,desktop)
        for case in cases:
            if args.only and args.only!='failure_feedback' and case.__name__!=args.only:continue
            ctx=None
            try:
                print('Starting input case '+case.__name__,flush=True)
                ctx,page=open_shop(browser,mobile=case not in (desktop,failure_keyboard))
                case(page)
            except Exception:
                error=traceback.format_exc()
                dump(case.__name__+'-error.json',{'error':error})
                record(case.__name__+' completed',error,'success')
            finally:
                if ctx:ctx.close()
                dump('checks.json',checks)
    finally:
        browser.close()
if any(not c['passed'] for c in checks) or not checks:raise SystemExit(1)
