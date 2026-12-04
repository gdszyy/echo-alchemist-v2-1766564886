"""Compare actual projectile contacts with Enemy.draw's submitted pixels on hardware Chrome."""
import argparse
import base64
import gzip
import io
import json
import math
import mimetypes
import subprocess
from pathlib import Path
from urllib.parse import unquote, urlsplit

from PIL import Image, ImageDraw
from playwright.sync_api import sync_playwright
from gpu_chrome import launch_gpu_chrome

ROOT = Path(__file__).resolve().parents[1]
CASES = [('phone', 390, 844, 3, 'low'), ('desktop', 1366, 768, 1, 'high'),
         ('tablet', 768, 1024, 2, 'medium')]
DEFAULT_OUT = ROOT/'tmp/codex/REQ-20261204-arcade-workshop/collision'


def attach(context, revision):
    changed = set()
    tracked = set()
    if revision:
        changed = set(subprocess.check_output(['git','diff','--name-only',revision],cwd=ROOT,text=True).splitlines())
        names = subprocess.check_output(['git','ls-tree','-r','--name-only','-z',revision],cwd=ROOT)
        tracked = {name.decode('utf8') for name in names.split(b'\0') if name}

    def serve(route):
        address = urlsplit(route.request.url)
        if address.netloc != 'localhost:3002':
            return route.abort('blockedbyclient')
        name = unquote(address.path).lstrip('/') or 'index.html'
        path = (ROOT/name).resolve()
        if not path.is_relative_to(ROOT) or (revision and name not in tracked):
            return route.fulfill(status=404, body='')
        kind = 'text/javascript; charset=utf-8' if path.suffix in ('.js','.mjs') else mimetypes.guess_type(name)[0] or 'application/octet-stream'
        if revision and (name in changed or not path.is_file()):
            data = subprocess.check_output(['git','show',f'{revision}:{name}'],cwd=ROOT)
            return route.fulfill(body=data,content_type=kind)
        if not path.is_file():
            return route.fulfill(status=404, body='')
        return route.fulfill(body=path.read_bytes(),content_type=kind)
    context.route('**/*',serve)


def save_png(data,path):
    path.write_bytes(base64.b64decode(data.partition(',')[2]))


def verify_saved_devourer(page):
    fixtures = ROOT/'tests/fixtures'
    archived = json.loads((fixtures/'devourer-arc-dfd69f2.json').read_text(encoding='utf8'))
    with gzip.open(fixtures/'magazine-legacy-v2.json.gz', 'rt', encoding='utf8') as file:
        storage = json.load(file)['origins'][0]['localStorage']
    checkpoint = json.loads(next(item['value'] for item in storage if item['name'] == 'echo_alchemist_run_state'))
    checkpoint['enemies'] = archived['enemies']
    result = page.evaluate("""async ({archived, checkpoint}) => {
        const g = window.game, key = 'echo_alchemist_run_state';
        const saved = checkpoint.enemies[0];
        const oldFormat = g.sys_validateRunStatePayload(archived).reason;
        localStorage.setItem(key, JSON.stringify(checkpoint));
        if (!g.sys_hasRunState() || !g.sys_loadRunState()) throw Error('V2 failed to restore archived enemy');
        const boss = g.enemies.find(e => e.bossType === 'devourer');
        const {circleEnemyContact} = await import('/src/combat/collision_shapes.js');
        const declared = {pos:boss.pos, width:boss.width, height:boss.height,
            collisionShape:boss.collisionShape, collisionData:boss.collisionData};
        const solid = !!circleEnemyContact(declared,boss.pos,1);
        const cornerClear = !circleEnemyContact(declared,{x:boss.pos.x+boss.width/2, y:boss.pos.y+boss.height/2},1);
        g.ui_openPause();
        if (!g.ui_savePausedRun()) throw Error('Could not save settled battle from pause menu');
        const next = JSON.parse(localStorage.getItem(key)).enemies.find(e => e.bossType === 'devourer');
        g.ui_closePause();
        return {oldFormat,initial:saved.collisionShape,shape:next.collisionShape,vertices:next.collisionData.vertices.length,
            hp:next.hp,shield:next.shieldCharges,solid,cornerClear};
    }""", {'archived':archived, 'checkpoint':checkpoint})
    assert result == {'oldFormat':'schema','initial':'arc','shape':'polygon','vertices':8,
                      'hp':archived['enemies'][0]['hp'],'shield':archived['enemies'][0]['shieldCharges'],
                      'solid':True,'cornerClear':True}, result
    return result


def capture_drawn_aim(page, stage, device, quality, output):
    probe=(ROOT/'tests/enemy_contact_aim.js').read_text(encoding='utf8')
    target=page.evaluate(probe,{'quality':quality})
    start,aim=target['start'],target['aim']
    session=page.context.new_cdp_session(page) if device!='desktop' else None
    if session:
        session.send('Input.dispatchTouchEvent',{'type':'touchStart','touchPoints':[start]})
        session.send('Input.dispatchTouchEvent',{'type':'touchMove','touchPoints':[aim]})
    else:
        page.mouse.move(start['x'],start['y'])
        page.mouse.down()
        page.mouse.move(aim['x'],aim['y'],steps=4)
    try:
        page.wait_for_function('contactAimProbe.ready()',timeout=6000)
    except Exception:
        overlay=page.evaluate("""p=>document.elementsFromPoint(p.x,p.y).slice(0,8).map(e=>e.id || e.className)""", start)
        print('Aiming input',target,overlay,page.evaluate('contactAimProbe.status()'),flush=True)
        raise
    held=page.evaluate('contactAimProbe.aim()')
    save_png(held.pop('canvas'),output/f'{stage}-{device}-aim.png')
    assert held['dragging'] and held['paintedContact'] and held['dots']>=10 and held['nearestDot']<=8, held
    red,green,blue,alpha=held['contactRgba']
    assert red>200 and green>180 and blue<100 and alpha==255, held
    if session:
        session.send('Input.dispatchTouchEvent',{'type':'touchEnd','touchPoints':[]})
        session.detach()
    else:
        page.mouse.up()
    page.wait_for_function('contactAimProbe.hit()',timeout=8000)
    released=page.evaluate('contactAimProbe.result()')
    impact,marker=released['impact'],held['contact']
    released['error']=math.hypot(impact['x']-marker['x'],impact['y']-marker['y'])
    a,b,c,d,e,f=marker['projection']
    dx=math.floor(a*impact['x']+c*impact['y']+e+.5)-marker['bx']
    dy=math.floor(b*impact['x']+d*impact['y']+f+.5)-marker['by']
    released['markerPixelDelta']=[dx,dy]
    # The held screenshot contains a 3x3 material pixel reticle. Test its actually painted area.
    assert released['hpAfter']<impact['hpBefore'] and max(abs(dx),abs(dy))<=1, (held,released)
    held.update(released)
    held['input']='touch' if device!='desktop' else 'mouse'
    return held


def main():
    parser=argparse.ArgumentParser()
    parser.add_argument('--baseline',help='Replay an existing Git revision and record its measured errors')
    parser.add_argument('--output',type=Path,default=DEFAULT_OUT)
    args=parser.parse_args()
    args.output.mkdir(parents=True,exist_ok=True)
    stage='before' if args.baseline else 'after'
    probe=(ROOT/'tests/enemy_contact_probe.js').read_text(encoding='utf8')
    failures=[]
    with sync_playwright() as pw:
        browser=launch_gpu_chrome(pw.chromium,headless=True)
        for name,width,height,dpr,quality in CASES:
            context=browser.new_context(viewport={'width':width,'height':height},device_scale_factor=dpr,
                                        has_touch=name!='desktop',service_workers='block')
            attach(context,args.baseline)
            page=context.new_page()
            page.goto('http://localhost:3002/?art=pixel&nosw',wait_until='domcontentloaded')
            page.wait_for_function('window.game?.trainingGround && game.enemyWidth > 0')
            page.wait_for_function("""async ()=>Boolean((await import('/src/pixel/enemy_boss_plates.js')).getBossPlates({bossType:'ignis'},40,38))""")
            held=None
            if not args.baseline:
                restored=verify_saved_devourer(page)
                if name=='phone':
                    (args.output/'restored-devourer.json').write_text(json.dumps(restored,indent=2)+'\n',encoding='utf8')
                held=capture_drawn_aim(page,stage,name,quality,args.output)
                page.reload(wait_until='domcontentloaded')
                page.wait_for_function('window.game?.trainingGround && game.enemyWidth > 0')
                page.wait_for_function("""async ()=>Boolean((await import('/src/pixel/enemy_boss_plates.js')).getBossPlates({bossType:'ignis'},40,38))""")
            data=page.evaluate(probe,{'fixed':not args.baseline,'quality':quality})
            source=data.pop('boardShot')
            save_png(source.pop('url'),args.output/f'{stage}-{name}-battle.png')
            data['battle']=source
            if held:
                data['draggedAim']=held
            material=[]
            for entry in data.pop('images'):
                image=Image.open(io.BytesIO(base64.b64decode(entry['url'].partition(',')[2]))).convert('RGB')
                material.append((entry['id'],image.resize((image.width*2,image.height*2),Image.Resampling.NEAREST)))
            sheet=Image.new('RGB',(sum(im.width for _,im in material),max(im.height for _,im in material)+25),'#15141d')
            draw=ImageDraw.Draw(sheet);left=0
            for label,im in material:
                sheet.paste(im,(left,0));draw.text((left+4,sheet.height-18),label,fill='#e8dcbd');left+=im.width
            sheet.save(args.output/f'{stage}-{name}-contacts.png')
            count=0
            for enemy in data['results']:
                for row in enemy['rows']:
                    count+=1
                    for key in (('actual',) if args.baseline else ('actual','guide','beamGuide')):
                        observed=row[key]; wanted=row['beamExpected' if key=='beamGuide' else 'expected']
                        if (observed is None)!=(wanted is None) or (wanted is not None and observed is not None and abs(observed-wanted)>.08):
                            failures.append((name,enemy['id'],row['label'],key,wanted,observed))
                    if not args.baseline and row['beamHit'] != (row['beamExpected'] is not None):
                        failures.append((name,enemy['id'],row['label'],'beam',row['beamExpected'],row['beamHit']))
            print(name,count,'paths;',sum(f[0]==name for f in failures),'differences;',source,flush=True)
            (args.output/f'{stage}-{name}.json').write_text(json.dumps(data,indent=2)+'\n',encoding='utf8')
            context.close()
        browser.close()
    if failures and not args.baseline:
        raise AssertionError(f'{len(failures)} differences: {failures[:14]}')


if __name__=='__main__':
    main()
