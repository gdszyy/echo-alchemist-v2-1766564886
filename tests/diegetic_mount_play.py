"""Replay manual magazine rotation through the real combat canvas and its physical controls."""
import argparse
import base64
import io
import json
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont
from playwright.sync_api import sync_playwright
from gpu_chrome import launch_gpu_chrome
from combat_magazine_play import read_storage

ROOT=Path(__file__).resolve().parents[1]
OUT=ROOT/'docs/design/diegetic-combat-ui/emplacement'
FONT=ImageFont.truetype('C:/Windows/Fonts/msyh.ttc',16)

def save_for(url,kind):
    storage=read_storage(ROOT/'tests/fixtures/magazine-legacy-v2.json.gz',url)
    entry=next(i for i in storage['origins'][0]['localStorage'] if i['name']=='echo_alchemist_run_state')
    saved=json.loads(entry['value'])
    red={'type':'normal','damage':9,'pyro':2}
    blue={'type':'normal','damage':15,'cryo':2,'multicast':1}
    green={'type':'normal','damage':5,'venom':1}
    saved['ammoQueue']=[red,{**red} if kind=='twins' else blue,green]
    if kind=='nested': red['isMatryoshka']=True
    saved['_lastFiredAmmoSnapshot']=saved['ammoQueue']
    saved['runeGrid']=[None,'rune_pyro_1',None,None,'rune_pyro_2',None,'rune_cryo_1','rune_pyro_1',None]
    saved['flatDamageBonus']=0
    saved['ownedRelics']=[]
    entry['value']=json.dumps(saved,ensure_ascii=False)
    return storage

def decode(raw):
    return Image.open(io.BytesIO(base64.b64decode(raw.split(',',1)[1]))).convert('RGB')

def sheet(frames,path):
    size=(352,126); canvas=Image.new('RGB',(size[0]*3,(size[1]+27)*2),'#11141b')
    draw=ImageDraw.Draw(canvas)
    for i,(im,label) in enumerate(zip(frames,['原装填','开启弹闩','退出旧弹','进入供弹位','新弹入膛','闭锁'])):
        x=i%3*size[0]; y=i//3*(size[1]+27)
        s=min(size[0]/im.width,size[1]/im.height)
        im=im.resize((round(im.width*s),round(im.height*s)),Image.Resampling.NEAREST)
        canvas.paste(im,(x,y+size[1]-im.height))
        draw.text((x+5,y+size[1]+2),label,font=FONT,fill='#f0f3f5')
    canvas.save(path)

def lights_before_after(a,b,path):
    assert a.size==b.size
    w,h=a.size; lit=set()
    for y in range(h):
        for x in range(w):
            c=a.getpixel((x,y)); d=b.getpixel((x,y))
            if c[0]-d[0]>45 and c[0]-c[2]>30:lit.add((x,y))
    groups=[]
    while lit:
        todo=[lit.pop()]; group=[]
        while todo:
            x,y=todo.pop();group.append((x,y))
            for nxt in ((x-1,y),(x+1,y),(x,y-1),(x,y+1)):
                if nxt in lit:lit.remove(nxt);todo.append(nxt)
        if len(group)>=4:groups.append(len(group))
    if path:
        display=Image.new('RGB',(w*4,h*2+24),'#11141b')
        for i,(im,label) in enumerate(((a,'熔毁激活'),(b,'取下炎核后'))):
            display.paste(im.resize((w*2,h*2),Image.Resampling.NEAREST),(i*w*2,0))
            ImageDraw.Draw(display).text((i*w*2,h*2),label,font=FONT,fill='#e7e8ed')
        display.save(path)
    assert len(groups)==2,groups
    return sorted(groups)

def exercise(browser,url,width,kind,reduce=False):
    mobile=width<600
    name=f'{kind}-{width}'+('-reduced' if reduce else '')
    context=browser.new_context(viewport={'width':width,'height':844 if mobile else 900},
        is_mobile=mobile,has_touch=mobile,device_scale_factor=1,service_workers='block',
        reduced_motion='reduce' if reduce else 'no-preference',storage_state=save_for(url,kind))
    page=context.new_page()
    errors=[]
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.goto(url+'/?nosw&art=pixel',wait_until='commit',timeout=65000)
    def press(loc):
        if mobile:loc.tap()
        else:loc.click()
    page.wait_for_function("window.game && !document.querySelector('#meta-continue-btn')?.disabled",timeout=65000)
    press(page.locator('#meta-continue-btn'))
    page.wait_for_function("game.phase==='combat'&&!game._roundStartBannerActive")
    cycle=page.locator('[data-hotspot=cycleAmmo]')
    page.wait_for_function("document.querySelector('[data-hotspot=cycleAmmo]')?.ariaDisabled==='false'")
    page.evaluate("""async()=>{
        const {readChamberCycle}=await import('/src/pixel/emplacement_reload.js');
        const {readEmplacement}=await import('/src/combat/emplacement_load.js');
        window.mountState=()=>readEmplacement(game);
        window.motionState=()=>readChamberCycle(game,performance.now());
        window.original=[...game.ammoQueue];
        window.captureRing=()=>{
            const src=game.canvas, r=src.getBoundingClientRect(), hot=document.querySelector('[data-hotspot=runes]').getBoundingClientRect();
            const x=Math.round((hot.x-r.x)*src.width/r.width), y=Math.round((hot.y-r.y)*src.height/r.height);
            const cv=document.createElement('canvas');cv.width=Math.round(hot.width*src.width/r.width);cv.height=Math.round(hot.height*src.height/r.height);
            cv.getContext('2d').drawImage(src,x,y,cv.width,cv.height,0,0,cv.width,cv.height);return cv.toDataURL();
        };
        window.captureMount=()=>{
            const src=document.querySelector('#gameCanvas');
            const y=Math.max(0,Math.floor(game.defeatLineY*game.pixelLayout.sy-40*game.pixelLayout.sx));
            const cv=document.createElement('canvas');cv.width=Math.floor(src.width*.74);cv.height=src.height-y;
            cv.getContext('2d').drawImage(src,0,y,cv.width,cv.height,0,0,cv.width,cv.height);
            return cv.toDataURL();
        };
        window.phases=[];window.frames=[captureMount()];window.roll=[];
        const thresholds=[.12,.31,.51,.76];
        function tick(){
            const pose=motionState();
            if(pose && (!roll.length || pose.progress-roll.at(-1).p>.045))
                roll.push({p:pose.progress,frame:captureMount()});
            if(pose && phases.length<4 && pose.progress>=thresholds[phases.length]){
                phases.push({p:pose.progress,out:original.indexOf(pose.outgoing.raw),
                    incoming:original.indexOf(pose.incoming.raw),core:pose.fromCore});
                frames.push(captureMount());
            }
            if(phases.length<4 || pose)requestAnimationFrame(tick);
        }
        requestAnimationFrame(tick);
    }""")
    state=page.evaluate("""()=>({holes:mountState().sockets.holes.map(h=>[h.id,h.count,h.active]),controls:
        Object.fromEntries(['cycleAmmo','chamber','chamberGlass','runes'].map(id=>{
            let e=document.querySelector('[data-hotspot='+id+']'),r=e.getBoundingClientRect();
            return [id,{x:r.x,y:r.y,w:r.width,h:r.height}]}))})""")
    assert len(state['holes'])==17
    assert [(id,n) for id,n,lit in state['holes'] if lit]==[('rune_pyro_1',2),('rune_pyro_2',1)],state['holes']
    assert ['rune_cryo_1',1,False] in state['holes']
    if kind=='normal' and not reduce:
        page.wait_for_function("!document.querySelector('#toast')?.classList.contains('toast-visible')")
        page.wait_for_timeout(250)
        page.screenshot(path=OUT/f'mount-{width}.png')
    if mobile:press(cycle)
    else:cycle.focus();page.keyboard.press('Enter')
    assert page.evaluate('game.ammoQueue.every((r,i)=>r===original[(i+1)%original.length])')
    if reduce:
        assert page.evaluate('!motionState()')
    else:
        page.wait_for_function('phases.length===4&&!motionState()',timeout=7000)
        state['phases']=page.evaluate('phases')
        assert all(p['out']==0 and p['incoming']==1 and p['core']==(kind=='nested') for p in state['phases'])
        frames=[decode(f) for f in page.evaluate('[...frames,captureMount()]')]
        assert all(frames[i].tobytes()!=frames[i+1].tobytes() for i in range(5))
        sheet(frames,OUT/f'reload-{name}.png')
        if width==390:
            clips=page.evaluate('roll')
            assert len(clips)>=9
            movie=[frames[0]]+[decode(v['frame']) for v in clips]+[frames[-1]]
            intervals=[200]+[max(10,round((b['p']-a['p'])*840)) for a,b in zip(clips,clips[1:])]+[45,450]
            movie[0].save(OUT/f'reload-{kind}.gif',save_all=True,append_images=movie[1:],
                          duration=intervals,loop=0,disposal=2,optimize=False)
    frame_on=decode(page.evaluate('captureRing()'))
    press(page.locator('[data-hotspot=runes]'))
    page.locator('#rune-cell-4').wait_for()
    press(page.locator('#rune-cell-4'))
    state['afterRemoving']=page.evaluate('mountState().sockets.holes.filter(h=>h.active).map(h=>h.id)')
    assert not state['afterRemoving']
    if mobile:
        press(page.locator('#phase-rune-launcher .rune-launcher-close-btn'))
    else:
        assert page.locator('#phase-rune-launcher').get_attribute('role')=='region'
    page.wait_for_function('!game.isPaused')
    page.evaluate('()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))')
    frame_off=decode(page.evaluate('captureRing()'))
    if not reduce:
        state['extinguishedPixelGroups']=lights_before_after(frame_on,frame_off,OUT/f'holes-{width}.png' if kind=='normal' else None)
    if kind=='normal' and not reduce:
        # A second rapid rotation supersedes the previous visual. Immediately aim and fire the committed order.
        press(cycle);press(cycle)
        assert page.evaluate('game.ammoQueue.every((r,i)=>r===original[i])')
        press(cycle)
        state['rapid']=page.evaluate('({head:original.indexOf(game.ammoQueue[0]),target:original.indexOf(motionState()?.incoming.raw)})')
        assert state['rapid']=={'head':1,'target':1}
        page.evaluate("""()=>{
            window.firedRounds=[];const seen=new Set();
            function watch(){
                for(const p of game.projectiles) if(!p.isCopy && !seen.has(p)){
                    seen.add(p);firedRounds.push({damage:p.config.damage,cryo:p.config.cryo,id:p.shotId});
                }
                if(!seen.size || game.burstQueue.length || game.projectiles.length)requestAnimationFrame(watch);
            }
            requestAnimationFrame(watch);
        }""")
        b=page.locator('#gameCanvas').bounding_box(); x=b['x']+b['width']*.5; y=b['y']+b['height']*.62
        up=b['y']+b['height']*.23
        if mobile:
            cdp=context.new_cdp_session(page)
            for t,pts in [('touchStart',[{'x':x,'y':y}]),('touchMove',[{'x':x,'y':up}]),('touchEnd',[])]:
                cdp.send('Input.dispatchTouchEvent',{'type':t,'touchPoints':pts})
        else:
            page.mouse.move(x,y);page.mouse.down();page.mouse.move(x,up,steps=4);page.mouse.up()
        page.wait_for_function('game.projectiles.some(p=>p.config.cryo===2)')
        state['shot']=page.evaluate("""()=>({damage:game.projectiles.find(p=>p.config.cryo===2).config.damage,
            kind:game.projectiles.find(p=>p.config.cryo===2).config.cryo,visual:!!motionState(),
            queued:game.ammoQueue.map(r=>original.indexOf(r))})""")
        assert state['shot']['damage']==15 and not state['shot']['visual'],state['shot']
        page.wait_for_function('firedRounds.length>=2 && !game.burstQueue.length',timeout=12000)
        state['shot']['burst']=page.evaluate('firedRounds')
        assert len(state['shot']['burst'])==2 and all(p['damage']==15 and p['cryo']==2 for p in state['shot']['burst'])
    assert not errors,errors
    context.close()
    return name,state

def main():
    parser=argparse.ArgumentParser()
    parser.add_argument('--url',default='http://127.0.0.1:3002')
    parser.add_argument('--one',action='store_true')
    args=parser.parse_args();OUT.mkdir(parents=True,exist_ok=True)
    records={}
    with sync_playwright() as p:
        b=launch_gpu_chrome(p.chromium, channel='chrome',headless=True)
        cases=[(390,'normal',False)] if args.one else [(390,'normal',False),(375,'normal',False),
            (1366,'normal',False),(390,'twins',False),(390,'nested',False),(375,'normal',True)]
        for w,k,r in cases:
            name,state=exercise(b,args.url,w,k,r);records[name]=state
            print(name,'passed',flush=True)
        b.close()
    if not args.one:
        (OUT/'readings.json').write_text(json.dumps(records,ensure_ascii=False,indent=2),'utf8')

if __name__=='__main__':main()
