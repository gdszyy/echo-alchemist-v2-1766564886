"""Open populated Truth Book entries and operate training controls on phone and desktop."""
import argparse
import base64
import io
import json
from pathlib import Path

from PIL import Image, ImageDraw
from playwright.sync_api import sync_playwright
from gpu_chrome import launch_gpu_chrome


def png(url):
    return Image.open(io.BytesIO(base64.b64decode(url.split(',', 1)[1]))).convert('RGB')


def contact(frames, dest):
    w, h = png(frames[0][1]).size
    out = Image.new('RGB', (w * 2, (h + 19) * ((len(frames) + 1) // 2)), '#141921')
    draw = ImageDraw.Draw(out)
    for i, (name, url) in enumerate(frames):
        x, y = (i % 2) * w, (i // 2) * (h + 19)
        out.paste(png(url), (x, y))
        draw.text((x + 5, y + h + 2), name, fill='#efc75a')
    out.resize((out.width * 2, out.height * 2), Image.Resampling.NEAREST).save(dest)


SHIELD = """()=>{const t=game.truthBook;t.resetDemo();const frames=[],states=[];
 for(let i=0;i<164;i++){
  t.update();const e=t.demoGame.enemies[0],p=t.demoGame.projectiles[0];
  let n='';
  if(frames.length===0 && e.shieldCharges===2) n='ready / 2';
  if(frames.length===1 && p) n='incoming';
  if(frames.length===2 && e.shieldCharges===1 && e.shieldHitTimer>0) n='intercept / 1';
  if(frames.length===3 && e.shieldCharges===0 && e._shieldBreakTimer===17) n='fracture / 0';
  if(n){frames.push([n,t.canvas.toDataURL()]);states.push([e.shieldCharges,e.hp,e.shieldHitTimer,e._shieldBreakTimer]);}
 }
 if(frames.length!==4)throw Error(JSON.stringify(states));
 return {frames,states}}"""

SWEEP = """()=>{const t=game.truthBook,count=t.getEntries().length;
 const before=[game.enemies.length,game.projectiles.length,game.particles.length];
 for(const entry of t.getEntries()){
  try{t.currentEntry=entry;t.startDemo(entry);for(let i=0;i<214;i++) t.update();}
  catch(e){throw Error(entry.id+' '+ e.stack);}
 }
 const after=[game.enemies.length,game.projectiles.length,game.particles.length];
 if(before.toString()!==after.toString())throw Error('live run changed: '+[before,after]);
 return {entries:count,framesPerEntry:214,before,after}}"""


def run(browser, name, size, url, out):
    page = browser.new_page(viewport=size, device_scale_factor=2)
    page.add_init_script("localStorage.setItem('echo_alchemist_save', JSON.stringify({tutorialCompleted:true}))")
    errors = []
    page.on('pageerror', lambda err: errors.append(str(err)))
    page.goto(url + '/?art=pixel&nosw', wait_until='domcontentloaded')
    page.wait_for_function('window.game && game.truthBook && game.enemyWidth>0', timeout=60000)
    page.locator('button[onclick="game.ui_openTruthBook()"]').click()
    page.locator('[data-entry-id="truth_boss_ouroboros"]').click()
    page.wait_for_function("game.truthBook.demoGame?.enemies[0]?.bossType==='ouroboros' && game.truthBook.simFrame>=3")
    page.locator('#truth-detail-panel').scroll_into_view_if_needed()
    page.screenshot(path=out / ('truth-' + name + '.png'), scale='css')
    measure = page.evaluate("""()=>{const t=game.truthBook,c=t.canvas,r=c.getBoundingClientRect();
      return {scene:[t.demoGame.width,t.demoGame.height],buffer:[c.width,c.height],css:[r.width,r.height],
      physicalScale:t.pixelLayout.k,smoothing:t.ctx.imageSmoothingEnabled,nearest:getComputedStyle(c).imageRendering,
      patched:!!t.ctx.__pixelPatched,bookBoss:t.demoGame.enemies[0]?.bossType,liveBosses:game.enemies.length,
      crest:document.querySelector('#truth-item-icon img').naturalWidth}}""")
    assert measure['physicalScale'] >= 2 and measure['patched'] and measure['nearest'] == 'pixelated'
    assert not measure['smoothing'] and measure['bookBoss'] == 'ouroboros' and measure['liveBosses'] == 0 and measure['crest'] > 0
    page.locator('.truth-category-btn').filter(has_text='敌人词缀').click()
    page.locator('#truth-search').fill('护盾')
    page.locator('[data-entry-id="shield"]').click()
    assert page.locator('[aria-current="true"][data-entry-id="shield"]').count() == 1
    shield = page.evaluate(SHIELD)
    page.locator('.truth-demo-reset').click()
    assert page.evaluate('game.truthBook.demoGame.enemies[0].shieldCharges') == 2
    page.locator('#truth-search').fill('')
    page.locator('.truth-category-btn').filter(has_text='属性百科').click()
    page.locator('[data-entry-id="laser"]').click()
    attr = page.evaluate("""()=>{const t=game.truthBook;t.resetDemo();
      const frames=[],ink=[];let beam;
      for(let i=0;i<155;i++){t.update();const d=t.demoGame;
       if(!beam)beam=d.particles.find(p=>p.constructor.name==='LaserBeam');
       if(!beam)continue;
       const first=frames.length===0,mid=frames.length===1 && beam.life<0.56,expired=frames.length===2 && !d.particles.includes(beam);
       if(!(first||mid||expired))continue;
       frames.push([first?'laser / first':mid?'laser / decay':'laser / expired',t.canvas.toDataURL()]);
       const c=document.createElement('canvas');c.width=t.canvas.width;c.height=t.canvas.height;const ctx=c.getContext('2d');
       ctx.scale(c.width/d.width,c.height/d.height);beam.draw(ctx);
       const bytes=ctx.getImageData(0,0,c.width,c.height).data;let count=0;
       for(let j=3;j<bytes.length;j+=4)if(bytes[j])count++;
       ink.push(count);if(expired)break;
      }return {frames,ink}}""")
    assert len(attr['frames']) == 3 and min(attr['ink'][:2])>0 and attr['ink'][2]==0, attr['ink']
    if name == 'mobile':
        contact(shield['frames'] + attr['frames'], out / 'truth-demo-events.png')
    sweep = page.evaluate(SWEEP)
    page.locator('.truth-book-close').click()
    page.locator('button[onclick="game.trainingGround.enter()"]').click()
    toggle = page.locator('#train-toggle-main')
    if toggle.is_visible() and toggle.get_attribute('aria-expanded') == 'false':
        toggle.click()
    page.locator('#tab-btn-bullet').click()
    damage = page.locator('#train-attr-num-damage')
    damage.fill('33')
    damage.press('Tab')
    assert page.evaluate('game.trainingGround.bulletConfig.damage') == 33
    page.locator('#tab-btn-enemy').click()
    before = page.evaluate('game.enemies.length')
    page.locator('button[onclick="game.trainingGround.spawnCustomEnemy()"]').filter(has_text='召唤敌人').click()
    assert page.evaluate('game.enemies.length') == before + 1
    page.locator('#tab-btn-skill').click()
    skill = page.locator('.train-skill-card').nth(1)
    skill.click()
    assert 'active' in (skill.get_attribute('class') or '')
    selected_skill = page.evaluate('game.trainingGround.selectedSkillId')
    page.locator('#train-control-panel').scroll_into_view_if_needed()
    page.screenshot(path=out / ('training-' + name + '.png'), scale='css')
    if not page.locator('#scat-btn-boss').is_visible():
        page.locator('#train-sidebar-toggle').click()
    page.locator('#scat-btn-boss').click()
    page.locator('#scenario-btn-boss_tesla').click()
    assert page.evaluate("game.enemies.some(e=>e.bossType==='tesla')")
    assert page.locator('#scenario-btn-boss_tesla img').count() == 1
    skin = page.locator('#scenario-btn-boss_tesla').evaluate("e=>({border:getComputedStyle(e).borderImageSource.startsWith('url('),corner:getComputedStyle(e).borderRadius})")
    assert skin['border'] and skin['corner'] == '0px' and not errors, (skin, errors)
    page.locator('#train-exit-button').click()
    assert page.evaluate('!game.trainingGround.active')
    page.close()
    return {'view': measure, 'shield': shield['states'], 'laserForegroundPixels': attr['ink'], 'sweep': sweep, 'selectedSkill': selected_skill, 'scenario': 'boss_tesla', 'button': skin}


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--url', default='http://127.0.0.1:3002')
    parser.add_argument('--out', type=Path, default=Path('tmp/codex/book-training'))
    args = parser.parse_args()
    args.out.mkdir(parents=True, exist_ok=True)
    with sync_playwright() as pw:
        browser = launch_gpu_chrome(pw.chromium, channel='chrome')
        results = {name: run(browser, name, {'width': w, 'height': h}, args.url, args.out)
                   for name, w, h in [('mobile',390,844),('desktop',1280,840)]}
        browser.close()
    (args.out/'book-training-readings.json').write_text(json.dumps(results, indent=2, ensure_ascii=False)+'\n', encoding='utf-8')
    print(json.dumps(results, ensure_ascii=False))
