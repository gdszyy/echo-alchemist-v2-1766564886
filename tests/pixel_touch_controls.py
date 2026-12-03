"""Exercise tutorial spotlight and hit-tested controls on a real saved run."""
import argparse
import json
from pathlib import Path
from PIL import Image, ImageChops
from io import BytesIO
from playwright.sync_api import sync_playwright
from gpu_chrome import launch_gpu_chrome
from combat_magazine_play import read_storage

def spotlight(browser, width, height, url, out):
    ctx = browser.new_context(viewport={'width':width,'height':height},has_touch=width<500,is_mobile=width<500)
    page = ctx.new_page()
    page.goto(url,wait_until='networkidle')
    page.add_style_tag(content='*,*::before,*::after {animation:none!important;transition:none!important;}')
    page.locator('[onclick*="tutorial_restartFromHome"]').click()
    page.locator('#tutorial-next-btn').click()
    page.wait_for_function("document.querySelector('#tutorial-highlight')?.style.display === 'block'")
    page.wait_for_timeout(450)
    target = page.locator('button[onclick="game.meta_startRun()"]').first
    rect = target.bounding_box()
    frame = Image.open(BytesIO(page.screenshot())).convert('RGB')
    # Freeze the real page and remove only the ring in a second readback.
    page.add_style_tag(content='#tutorial-highlight { visibility:hidden !important; }')
    without = Image.open(BytesIO(page.screenshot())).convert('RGB')
    diff = ImageChops.difference(frame,without)
    inset=(int(rect['x']+10),int(rect['y']+10),int(rect['x']+rect['width']-10),int(rect['y']+rect['height']-10))
    # Sample the workshop behind and beside the button, excluding black letterbox margins.
    outer=(int(rect['x']),max(0,int(rect['y'])-90),int(rect['x']+rect['width']),int(rect['y'])-12)
    assert max(v[1] for v in diff.crop(outer).getextrema())>12, 'no contrast outside tutorial focus'
    assert not diff.crop(inset).getbbox(), 'start button darkened'
    target.click()
    page.locator('#relic-container .relic-card').first.wait_for()
    assert page.locator('#tutorial-highlight').is_hidden(), 'relic cards need unobstructed interaction'
    frame.save(out/f'tutorial-{width}.png')
    ctx.close()

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('url')
    parser.add_argument('output',type=Path)
    args=parser.parse_args()
    args.output.mkdir(exist_ok=True,parents=True)
    with sync_playwright() as play:
        browser=launch_gpu_chrome(play.chromium)
        for width,height in [(390,844),(1366,900)]:
            spotlight(browser,width,height,args.url,args.output)
        ctx=browser.new_context(viewport={'width':390,'height':844},has_touch=True,is_mobile=True,
            storage_state=read_storage(Path(__file__).parent/'fixtures/magazine-legacy-v2.json.gz',args.url))
        page=ctx.new_page()
        page.goto(args.url,wait_until='networkidle')
        page.locator('#meta-continue-btn').tap()
        page.wait_for_function("game.phase==='combat' && !game._roundStartBannerActive")
        page.wait_for_timeout(1800)
        rects=page.locator('.px-hotspot').evaluate_all("""nodes => nodes.map(n => {const r=n.getBoundingClientRect();
          return {id:n.dataset.hotspot,w:Math.round(r.width),h:Math.round(r.height),
            hit:document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)===n};})""")
        for item in rects:
            assert item['hit'], item
            if item['id'] in ('pause','speed','cycleAmmo','shop'):
                assert min(item['w'],item['h'])>=44,item
        first=page.locator('[data-hotspot="speed"]').get_attribute('aria-label')
        speed=page.locator('[data-hotspot="speed"]')
        speed.tap()
        page.wait_for_function("label=>document.querySelector('[data-hotspot=speed]').ariaLabel!==label",arg=first)
        page.locator('[data-hotspot="pause"]').tap()
        page.wait_for_function("!!game.isPaused")
        print(json.dumps(rects))
        (args.output/'touch-controls.json').write_text(json.dumps(rects,indent=2),encoding='utf8')
        browser.close()

if __name__=='__main__':
    main()
