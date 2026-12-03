"""Real Enemy shield replay, using the June archive, pre-replica pixel commit and working game."""
import argparse
import base64
import hashlib
import io
import json
import mimetypes
from pathlib import Path
import subprocess
from urllib.parse import unquote, urlparse
import zipfile

from PIL import Image, ImageChops, ImageDraw, ImageFont, ImageSequence
from playwright.sync_api import sync_playwright
from gpu_chrome import launch_gpu_chrome
from combat_magazine_play import read_storage

ROOT = Path(__file__).resolve().parents[1]
HISTORY = ROOT/'docs/design/workshop-emplacement/history'
OUT = HISTORY.parent/'shields/evidence'
BEFORE = '9accbc0477a7ab48c6de217c7a2e3ee8bbf96fae'
TIERS = ('high', 'medium', 'low')
SHAPES = [('deflector',2,1),('prism',1,3),('carrier',3,2)]
MATERIALS = ('shield','phaseShield','radiantAegis','ward','energyArmor','livingArmor','lowDamageImmune')
MATERIAL_NAMES = ('能量','相位','流彩','偏折','蓄能金属','活体','低伤免疫')
JUNE_BLOCK_TICKS = dict(zip(MATERIALS,(26,26,26,18,16,28,14)))
JUNE_BREAK_TICKS = {'shield':28,'phaseShield':28,'radiantAegis':30,'ward':20,'livingArmor':30}
FRAMES = (2,14,50,86)
FONT = ImageFont.truetype('C:/Windows/Fonts/msyh.ttc',16)


def bitmap(uri):
    return Image.open(io.BytesIO(base64.b64decode(uri.split(',',1)[1]))).convert('RGB')


def archive():
    with zipfile.ZipFile(HISTORY/'june29-shield-source.zip') as z:
        manifest=json.loads(z.read('source-manifest.json'))['files']
        for name,item in manifest.items():
            data=z.read(name)
            assert hashlib.sha1(b'blob '+str(len(data)).encode()+b'\0'+data).hexdigest()==item['gitBlob'], name
        assert sum(p.endswith('.png') for p in manifest)==280
    trace=json.loads((HISTORY.parent/'review/证据/june29-playback-readings.json').read_text('utf-8'))
    assert [v[1:4] for v in trace['values']]==[[1,130,20],[0,110,20]]
    assert trace['end']==[0,0,0]
    gif=Image.open(HISTORY/'june29-shield-in-motion.gif')
    for frame in FRAMES:
        gif.seek(frame//2)
        gif.convert('RGB').save(OUT/f'june-{frame}.png')


def read_probe(browser, url, stage):
    context=browser.new_context(viewport={'width':420,'height':760},service_workers='block')
    page=context.new_page()
    if stage=='before':
        # The archived baseline is served only inside this isolated browser. No extra HTTP server.
        url='http://shield-before.test'
        old_sources={path:subprocess.check_output(['git','-C',str(ROOT),'show',f'{BEFORE}:{path}'])
                     for path in ('src/entities/enemy.js','src/pixel/enemy_render.js','src/pixel/enemy_defenses.js','src/pixel/enemy_abilities.js')}
        def local_asset(route):
            rel=unquote(urlparse(route.request.url).path).lstrip('/') or 'index.html'
            if rel in old_sources:
                return route.fulfill(body=old_sources[rel],content_type='text/javascript')
            asset=(ROOT/rel).resolve()
            if not asset.is_relative_to(ROOT) or not asset.is_file():
                return route.fulfill(status=404,body=b'')
            content_type='text/javascript' if asset.suffix=='.js' else mimetypes.guess_type(asset.name)[0]
            route.fulfill(path=asset,content_type=content_type or 'application/octet-stream')
        page.route(url+'/**',local_asset)
    page.goto(url+'/?art=pixel&nosw',wait_until='domcontentloaded')
    page.wait_for_function('window.game?.enemyWidth>0')
    probe=(Path(__file__).with_name('workshop_shield_probe.js')).read_text('utf-8')
    records=[]
    for tier in (('high',) if stage=='before' else TIERS):
        row=page.evaluate(probe,{'tier':tier,'shapes':SHAPES})
        playback=row.pop('playback')
        if playback:
            save_motion(stage,[subject_view(bitmap(img),row) for img in playback])
        poses={}
        for group in ('frames','contacts'):
            for item in row[group]:
                img=bitmap(item.pop('url'))
                key=str(item['frame']) if group=='frames' else item['label']
                poses[key]=img
                if tier=='high' and group=='frames' and item['frame'] in FRAMES:
                    img.save(OUT/f'{stage}-{key}.png')
        assert [[t['layers'],t['hp'],t['blocked']] for t in row['impacts']]==[[1,130,20],[0,110,20]],row['impacts']
        frames={v['frame']:v for v in row['frames']}
        assert frames[14]['pix']>0 and frames[50]['pix']>0 and frames[86]['pix']==0, frames
        if stage=='after':
            assert [entry['duration'] for entry in row['impacts']]==[26,28],row['impacts']
            assert frames[34]['hitClock']==1 and frames[35]['hitClock']==frames[35]['pix']==0
            assert frames[73]['breakClock']==frames[73]['pix']==0
        contacts={v['label']:v for v in row['contacts']}
        assert contacts['right']['dx']>0 and contacts['left']['dx']<0,contacts
        assert contacts['diagonal']['dx']>0 and contacts['diagonal']['dy']>0
        back=contacts['back']
        assert (back['pix'],back['layers'],back['blocked'],back['after'])==(0,2,0,110),back
        front=contacts['front']
        assert front['mode']=='front' and min(front['left'],front['right'])>front['pix']*.23
        for kind in MATERIALS:
            c=contacts['material-'+kind]
            assert c['by']==kind and c['blocked']>0 and c['pix']>0,c
            if stage=='after':
                assert c['duration']==JUNE_BLOCK_TICKS[kind],c
        for kind,ticks in JUNE_BREAK_TICKS.items():
            c=contacts['break-'+kind]
            assert c['by']==kind and c['blocked']>0 and c['breaking'] and c['pix']>0,c
            if stage=='after':
                assert c['duration']==ticks,c
        for key,_,_ in SHAPES:
            c=contacts['shape-'+key]
            assert c['shape']==key and c['shapeCollision']=='polygon' and c['worldWidth']!=c['worldHeight'] and c['pix']>0,c
        assert contacts['shape-carrier']['footprint']==[[1,1,1],[1,0,1]]
        sheet([(poses['material-'+k],label) for k,label in zip(MATERIALS,MATERIAL_NAMES)],
              OUT/f'{stage}-{tier}-materials.png',4)
        sheet([(poses['break-'+k],dict(zip(MATERIALS,MATERIAL_NAMES))[k]) for k in JUNE_BREAK_TICKS],
              OUT/f'{stage}-{tier}-breaks.png',5)
        sheet([(poses[k],label) for k,label in [('left','左侧来弹'),('right','右侧来弹'),('diagonal','右下斜击'),
            ('back','从上绕盾'),('front','无向触发'),('shape-deflector','2×1 棱盾兽'),('shape-prism','1×3 折光棱柱'),
            ('shape-carrier','3×2 铸巢母架')]],OUT/f'{stage}-{tier}-angles-and-bases.png',4)
        records.append(row)
        (OUT/f'{stage}-readings.json').write_text(json.dumps(records,ensure_ascii=False,indent=2),'utf-8')
    context.close()


def sheet(items,path,columns):
    tw,th=190,164
    canvas=Image.new('RGB',(columns*tw,((len(items)+columns-1)//columns)*(th+29)),'#11141b')
    draw=ImageDraw.Draw(canvas)
    for i,(image,label) in enumerate(items):
        x=(i%columns)*tw;y=(i//columns)*(th+29)
        ratio=min(tw/image.width,th/image.height)
        size=(round(image.width*ratio),round(image.height*ratio))
        canvas.paste(image.resize(size,Image.Resampling.NEAREST),(x+(tw-size[0])//2,y+(th-size[1])//2))
        draw.text((x+5,y+th+2),label,font=FONT,fill='#ebeded')
    canvas.save(path)


def subject_view(im,series):
    unit=series['nativeScale']*max(series['cellW'],series['cellH'])
    x,y=im.width/2,im.height/2
    rect=(x-unit*174/178,y-unit*149/178,x+unit*174/178,y+unit*149/178)
    return im.crop(tuple(round(p) for p in rect))


def save_motion(stage,playback):
    # Restore the archive's actual logical sampling/cadence. GIF encoders can coalesce identical poses.
    if stage=='before':
        playback[0].save(OUT/'before-motion.gif',save_all=True,append_images=playback[1:],
                         duration=60,loop=0,disposal=2,optimize=False)
        return
    def read_ticks(path):
        with Image.open(path) as gif:
            frames=[]
            for frame in ImageSequence.Iterator(gif):
                ticks=frame.info['duration']//60
                frames.extend([frame.convert('RGB')]*ticks)
            return frames
    original=read_ticks(HISTORY/'june29-shield-in-motion.gif')
    wrong=read_ticks(OUT/'before-motion.gif')
    assert len(original)==len(wrong)==len(playback)==45
    joined=[]
    for trio in zip(original,wrong,playback):
        full=Image.new('RGB',(660,213),'#11141b')
        draw=ImageDraw.Draw(full)
        for i,(im,title) in enumerate(zip(trio,('六月原版','复刻前','复刻后'))):
            full.paste(im.resize((220,188),Image.Resampling.NEAREST),(220*i,0))
            draw.text((220*i+6,190),title,font=FONT,fill='#ebeded')
        joined.append(full)
    joined[0].save(OUT/'june-before-after.gif',save_all=True,append_images=joined[1:],duration=60,
                   loop=0,disposal=2,optimize=False)


def compare():
    items=[]
    states=('待机 · 2 层','截击 · 1 层','末层破裂','膜面消失')
    for stage,name in [('june','六月原版'),('before','复刻前'),('after','复刻后')]:
        series=None if stage=='june' else json.loads((OUT/f'{stage}-readings.json').read_text('utf-8'))[0]
        for frame,state in zip(FRAMES,states):
            im=Image.open(OUT/f'{stage}-{frame}.png')
            if series:
                im=subject_view(im,series)
            items.append((im,f'{name}　{state}'))
    sheet(items,OUT/'june-before-after.png',4)


def fracture_envelope():
    # A body-attached break may fade inward. An edge travelling away from the body is the old counterexample.
    june=Image.open(HISTORY/'june29-shield-in-motion.gif')
    edges=[]
    for frame in (50,66):
        june.seek(frame//2)
        im=june.convert('RGB')
        delta=ImageChops.difference(im,Image.new('RGB',im.size,im.getpixel((0,0))))
        r,g,b=delta.split()
        mask=ImageChops.lighter(ImageChops.lighter(r,g),b).point(lambda v:255 if v>13 else 0)
        edges.append(mask.getbbox()[2]-1)
    source_drift=(edges[1]-edges[0])/178
    rows=[dict(version='june',edge50=edges[0],edge66=edges[1],bodyWidth=178,drift=source_drift)]
    for stage in ('before','after'):
        for tier in json.loads((OUT/f'{stage}-readings.json').read_text('utf-8')):
            edge={v['frame']:v['visibleRight'] for v in tier['frames']}
            width=tier['nativeScale']*tier['cellW']
            drift=(edge[66]-edge[50])/width
            rows.append(dict(version=stage,tier=tier['tier'],edge50=edge[50],edge66=edge[66],bodyWidth=width,drift=drift))
            # Tolerance of ~5 pixels at the actual game scale, compared with the old >20 px departure.
            assert (drift-source_drift <= .09)==(stage=='after'),rows
    (OUT/'fracture-envelope.json').write_text(json.dumps(rows,indent=2),'utf-8')


def fire_on_board(browser,url,touch):
    mode='touch' if touch else 'mouse'
    saved=read_storage(ROOT/'tests/fixtures/magazine-legacy-v2.json.gz',url)
    context=browser.new_context(viewport={'width':390,'height':844} if touch else {'width':1280,'height':800},
        is_mobile=touch,has_touch=touch,device_scale_factor=1,service_workers='block',storage_state=saved)
    page=context.new_page()
    errors=[]
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.goto(url+'/?art=pixel&nosw',wait_until='domcontentloaded')
    resume=page.locator('#meta-continue-btn')
    resume.tap() if touch else resume.click()
    page.wait_for_function("game.phase==='combat'&&!game._roundStartBannerActive")
    page.evaluate("""async () => {
        const {Enemy}=await import('/src/entities/enemy.js');
        const e=new Enemy(game.width*.5,game.height*.46,game.enemyWidth,game.enemyHeight,150,150,'elite',['shield']);
        e.shieldCharges=2; e.visualSeed=.32;e.justSpawned=false;e.alpha=1;e.dropTargetY=e.pos.y;
        window.shieldTarget=e; game.enemies=[e]; game.ammoQueue=Array.from({length:3},()=>({type:'normal',damage:40}));
        game.ownedRelics=[];game.activeRunewordEffects={};game.activeElementResonances={};game.flatDamageBonus=0;
        game.ui_updateAmmoUI();game.ui_renderRecipeHUD();
        window.shieldHits=[]; window.shieldFlight=[]; window.shieldPictures=[];
        const damage=e.takeDamage;
        e.takeDamage=function(amount,source,...args) {
            const before=this.hp,src=source?.pos?{x:source.pos.x,y:source.pos.y}:null;
            const res=damage.call(this,amount,source,...args);
            const hit={before,after:this.hp,amount,blocked:res.blockedDamage,by:res.blockedBy,layers:this.shieldCharges,
                shotId:source?.shotId,projectile:game.projectiles.includes(source),src,target:{x:this.pos.x,y:this.pos.y}};
            shieldHits.push(hit);
            requestAnimationFrame(()=>{
                hit.captureClocks={block:this.shieldHitTimer,fracture:this._shieldBreakTimer};
                shieldPictures.push(document.querySelector('#gameCanvas').toDataURL());
            });
            return res;
        };
        function track() {
            const p=game.projectiles.find(v=>v.active&&!v.isCopy);
            if(p && shieldFlight.length<1200)shieldFlight.push({x:p.pos.x,y:p.pos.y,id:p.shotId});
            requestAnimationFrame(track);
        }
        requestAnimationFrame(track);
    }""")
    box=page.locator('#gameCanvas').bounding_box()
    x=box['x']+box['width']*.5;s=box['y']+box['height']*.65;t=box['y']+box['height']*.45
    page.wait_for_timeout(1750)
    cdp=context.new_cdp_session(page) if touch else None
    frames=[]
    for n in range(2):
        if touch:
            for kind,pts in [('touchStart',[{'x':x,'y':s}]),('touchMove',[{'x':x,'y':t}]),('touchEnd',[])]:
                cdp.send('Input.dispatchTouchEvent',{'type':kind,'touchPoints':pts})
        else:
            page.mouse.move(x,s);page.mouse.down();page.mouse.move(x,t,steps=6);page.mouse.up()
        page.wait_for_function('n=>shieldPictures.length>n',arg=n,timeout=17000)
        frames.append(bitmap(page.evaluate('n=>shieldPictures[n]',n)))
        page.wait_for_function('!game.burstQueue.length&&!game.pendingFireVelocity&&!game.isChargingShot&&!game.projectiles.length',timeout=30000)
    page.wait_for_function("shieldTarget._shieldBreakTimer===0&&shieldTarget.shieldHitTimer===0")
    frames.append(bitmap(page.evaluate("document.querySelector('#gameCanvas').toDataURL()")))
    trace=page.evaluate("""()=>({hits:shieldHits,flight:shieldFlight,end:{hp:shieldTarget.hp,layers:shieldTarget.shieldCharges,
        breakTimer:shieldTarget._shieldBreakTimer,shieldHitTimer:shieldTarget.shieldHitTimer},w:game.width,h:game.height,
        target:{x:shieldTarget.pos.x,y:shieldTarget.pos.y,w:shieldTarget.width,h:shieldTarget.height}})""")
    assert [h['layers'] for h in trace['hits']]==[1,0] and all(h['projectile'] and h['blocked']>0 for h in trace['hits']),trace['hits']
    flight_ids={f['id'] for f in trace['flight']}
    assert len(flight_ids)==2 and flight_ids=={hit['shotId'] for hit in trace['hits']},trace['hits']
    for shot_id in flight_ids:
        y=[f['y'] for f in trace['flight'] if f['id']==shot_id]
        assert max(y)-min(y)>trace['target']['h'],y
    assert trace['hits'][0]['captureClocks']['block']>0 and trace['hits'][1]['captureClocks']['fracture']>0
    assert trace['end']['hp']==110 and trace['end']['layers']==trace['end']['breakTimer']==trace['end']['shieldHitTimer']==0
    assert not errors,errors
    for i,img in enumerate(frames):
        if not touch or i==0:img.save(OUT/f'board-{mode}-{i+1}.png')
    target=trace['target']; strips=[]
    for im,label in zip(frames,['首次截击','末层破裂','膜面消失']):
        scale=im.width/trace['w']
        cx=target['x']*scale;cy=target['y']*scale
        radius=max(target['w'],target['h'])*1.12*scale
        crop=im.crop((round(cx-radius),round(cy-radius),round(cx+radius),round(cy+radius)))
        strips.append((crop,label))
    sheet(strips,OUT/f'board-{mode}-sequence.png',3)
    (OUT/f'board-{mode}-readings.json').write_text(json.dumps(trace,indent=2),'utf-8')
    context.close()


def main():
    parser=argparse.ArgumentParser()
    parser.add_argument('--stage',choices=['archive','before','after'],required=True)
    parser.add_argument('--url',default='http://127.0.0.1:3002')
    args=parser.parse_args()
    OUT.mkdir(parents=True,exist_ok=True)
    archive()
    if args.stage=='archive':
        print('Verified 283 archive objects; extracted four actual playback frames.')
        return
    with sync_playwright() as pw:
        browser=launch_gpu_chrome(pw.chromium, channel='chrome',headless=True)
        if args.stage=='after' and not all((OUT/name).is_file() for name in ('before-readings.json','before-motion.gif')):
            read_probe(browser,args.url,'before')
        read_probe(browser,args.url,args.stage)
        if args.stage=='after':
            compare()
            fracture_envelope()
            for touch in (False,True):
                fire_on_board(browser,args.url,touch)
        browser.close()
    print('Passed',args.stage)


if __name__=='__main__':
    main()
