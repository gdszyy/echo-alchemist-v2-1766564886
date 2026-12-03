"""390 CSS-pixel battlefield, native enemy plates and the actual codex viewfinder."""
import base64
import io
import json
import subprocess
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageFont
from playwright.sync_api import sync_playwright
from gpu_chrome import launch_gpu_chrome

ROOT=Path(__file__).resolve().parents[1]
OUT=ROOT/'docs/design/diegetic-combat-ui/vitality'
URL='http://127.0.0.1:3002/?art=pixel&nosw'
BOSS=['ignis','glacies','mikro','devourer','viridis','tesla','chimera','ouroboros']
STEPS=[100,75,50,25,3,75]
FONT=ImageFont.truetype('C:/Windows/Fonts/msyh.ttc',15)

def rgba(url):
    return Image.open(io.BytesIO(base64.b64decode(url.partition(',')[2]))).convert('RGBA')

def start(browser,old=False):
    p=browser.new_page(viewport={'width':390,'height':844},device_scale_factor=2,is_mobile=True,has_touch=True)
    p.route('https://**/*',lambda r:r.abort())
    if old:
        module=subprocess.check_output(['git','show','ab05a34:src/pixel/enemy_render.js'],cwd=ROOT)
        p.route('**/src/pixel/enemy_render.js',lambda r:r.fulfill(status=200,content_type='text/javascript',body=module))
    p.goto(URL,wait_until='commit')
    p.wait_for_function('window.game && game.enemyWidth>0 && game.trainingGround',timeout=90000)
    p.wait_for_function("""async()=>Boolean((await import('/src/pixel/enemy_boss_plates.js')).getBossPlates({bossType:'ignis'},40,38))""")
    return p

ANATOMY="""async ([bossIds,steps,quality])=>{
 const {Enemy}=await import('/src/entities/enemy.js');
 const {ENEMY_V2_METADATA}=await import('/src/data/enemy_v2_metadata.js');
 const {CONFIG}=await import('/src/config.js');
 const {captureEnemyDeathBody}=await import('/src/pixel/enemy_render.js');
 const g=window.game,c=document.querySelector('#gameCanvas');g.trainingGround.enter();g.trainingGround.loadScenario('enemy_shield');
 g.perfQualityLevel=quality;const s=c.width/g.width;
 const entries=[],mk=(aff=[],t='normal',w=g.enemyWidth,h=g.enemyHeight)=>new Enemy(120,160,w,h,100,100,t,aff);
 function add(id,e) {e.alpha=1;e.actionPhase='waiting';e.entranceTimer=0;e.visualSeed=.34;e.temp=-120;entries.push([id,e]);}
 add('residue',mk());add('eliteGolem',mk([],'elite'));add('elite-combined',mk(['armorSpore','jump','haste','berserk'],'elite'));
 const babies=[];
 for(const a of ENEMY_V2_METADATA){
  g.enemies.length=0;
  g.spawn_spawnWavePresetSlot({slot:{archetype:a.baseArchetype,affixes:a.affixes},startCol:0,cols:a.cols,rows:a.rows,centerX:130,centerY:200,widthPx:g.enemyWidth*a.cols,heightPx:g.enemyHeight*a.rows},70,g.enemyWidth);
  const e=g.enemies.at(-1);if(e.baseArchetype!==a.baseArchetype)throw Error('wrong spawn '+a.id);
  add(a.baseArchetype,e);
  if(a.id==='hive'){Enemy._hiveSpawnLarva(e,g,CONFIG.balance.affixes);babies.push(['larva',g.enemies.find(z=>z._isHiveLarva)]);}
  if(a.id==='carrier'){Enemy._carrierSpawnDrone(e,g,CONFIG.balance.affixes);babies.push(['drone',g.enemies.find(z=>z._isCarrierDrone)]);}
 }
 let wheel;
 for(const id of bossIds){g.enemies.length=0;const e=g.spawn_spawnBoss(id,false);add(id,e);if(id==='ouroboros')wheel=e;}
 for(const id of bossIds){const p=g.spawn_getBossMinionProfile(id);const e=mk(p.affixes,'elite');g.spawn_applyBossMinionMetadata(e,id,p);add(id+'-retinue',e);}
 babies.forEach(([name,e])=>add(name,e));
 for(const slot of wheel._getOuroborosAttachments()){
    g.enemies=[wheel];if(wheel._ouroborosSpawnEchoes(g,1,slot)!==1)throw Error('no orbit '+slot.id);
    const e=g.enemies.find(z=>z.visualAssetKey==='orbitEcho:'+slot.id);add('orbit-'+slot.id,e);
 }
 function snap(e,canvasOnly=false){
    const src=captureEnemyDeathBody(e,s).canvas;if(canvasOnly)return src;
    const c=document.createElement('canvas');c.width=src.width;c.height=src.height;c.getContext('2d').drawImage(src,0,0);return c.toDataURL();
 }
 let result=[];
 for(const [id,e] of entries){const poses=steps.map(n=>{e.hp=e.maxHp*n/100;return snap(e);});
   const prior=e.shieldCharges;e.shieldCharges=(!prior?4:0);if(snap(e)!==poses[5])throw Error('changing shield changed life '+id);e.shieldCharges=prior;
   const cached=snap(e,true), t=performance.now();
   for(let j=0;j<100;j++)if(cached!==snap(e,true))throw Error('reallocated stable HP '+id);
   result.push({id,poses,warm100ms:performance.now()-t});}
 return {scale:s,quality,entries:result};
}"""

# The same normal Enemy.draw at each HP. A live board overlay or old animated displayHp cannot fake this test.
DETACHED="""async ()=>{
 const {Enemy}=await import('/src/entities/enemy.js');
 const {captureEnemyDeathBody}=await import('/src/pixel/enemy_render.js');
 const g=game,s=g.ctx.canvas.width/g.width,r={};
 for(const type of ['normal','elite']){
  const e=new Enemy(80,90,g.enemyWidth,g.enemyHeight,73,100,type,[]);e.alpha=1;e.temp=0;e.hitTimer=0;e.actionPhase='waiting';e._moveCooldown=undefined;e.visualSeed=.31;
  const spr=captureEnemyDeathBody(e,s).canvas;
  function draw(n,only){const c=document.createElement('canvas');c.width=spr.width+16;c.height=spr.height+16;const ctx=c.getContext('2d');
   e.displayHp=n;ctx.translate(c.width/2,c.height/2);if(!only){ctx.scale(s,s);ctx.translate(-e.pos.x,-e.pos.y);e.draw(ctx);}
   else {ctx.setTransform(1,0,0,1,0,0);ctx.drawImage(spr,Math.round((c.width-spr.width)/2),Math.round((c.height-spr.height)/2));}return c.toDataURL();}
  r[type]=[draw(11,false),draw(99,false),draw(99,true)];
 }
 return r;
}"""

BATTLE="""async old=>{
 const {calcCombatLauncherGeometryToTarget}=await import('/src/utils/emitter_geometry.js');
 const g=game,tg=g.trainingGround;tg.enter();tg.loadScenario('enemy_healer');g.perfQualityLevel='low';g.tutorial_skipAll();if(!document.getElementById('train-control-panel').classList.contains('collapsed'))tg.toggleMainPanel();
 const [e,h]=g.enemies;e.visualSeed=.35;h.visualSeed=.09;
 const canvas=document.querySelector('#gameCanvas'),next=()=>new Promise(r=>requestAnimationFrame(r)),wait=async n=>{for(let i=0;i<n;i++)await next();};
 const toPos=()=>{const r=canvas.getBoundingClientRect();return [r.x+e.pos.x*r.width/g.width,r.y+e.pos.y*r.height/g.height];};
 await wait(8);const shot=()=>canvas.toDataURL(), states=[{label:'before',hp:e.hp,image:shot()}], before=e.hp;
 tg.bulletConfig={...tg.bulletConfig,type:'normal',damage:53,crit:0,isLaser:false,laser:0,pyro:0,cryo:0,venom:0,scatter:0,multicast:0,bounce:0,pierce:0};
 tg.fireBullet();g.pendingFireVelocity=calcCombatLauncherGeometryToTarget(g.width,g.height,e.pos).aimDir.mult(15);
 let flights=0;const until=performance.now()+6500;
 while(e.hp===before && performance.now()<until){if(g.projectiles.length)flights++;await next();}
 if(!flights||e.hp>=before||e.hp<=0)throw Error('Missing finite nonfatal projectile hit: '+[before,e.hp,flights]);
 await wait(42);states.push({label:'hit',hp:e.hp,image:shot()});const damaged=e.hp;
 h.executeTurnAction(g,{skipMove:true});
 await wait(42);states.push({label:'healed',hp:e.hp,image:shot()});
 if(e.hp<=damaged)throw Error('Actual healer did not restore HP');
 return {states,coords:toPos(),hp:e.hp,max:e.maxHp,flight:flights,canvas:[canvas.width,canvas.height],world:[g.width,g.height],target:[e.pos.x,e.pos.y],scale:canvas.width/g.width};
}"""

FIELD="""async ()=>{
 const {Enemy}=await import('/src/entities/enemy.js');
 const g=window.game, sample=g.enemies.slice(0,3);
 g.trainingGround.exit();g.phase_switchPhase('combat');
 g.isEnemyTurn=false;g.ammoQueue=[{type:'normal',damage:15}];
 const xs=n=>g.sys_getCombatColumnCenterX(n),ys=n=>g.combatGridTopY+g.enemyHeight*n;
 g.enemies.length=0;
 const amounts=[100,75,50,25,3];
 amounts.forEach((hp,i)=>{
    const e=new Enemy(xs(i+1),ys(1.45),g.enemyWidth,g.enemyHeight,hp,100,'elite',['jump','armorSpore','haste','berserk']);
    e.visualSeed=.35;e.alpha=1;e.dropTargetY=e.pos.y;e.justSpawned=false;g.enemies.push(e);
 });
 sample.forEach((e,i)=>{e.pos.x=xs(i+1);e.pos.y=ys(3.2);e.dropTargetY=e.pos.y;e.alpha=1;g.enemies.push(e);});
 const target=sample[0];const c=g.ctx.canvas;
 await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
 const rect=c.getBoundingClientRect();
 return {coords:[rect.x+target.pos.x*rect.width/g.width,rect.y+target.pos.y*rect.height/g.height], hp:target.hp,max:target.maxHp,phase:g.phase};
}"""

CODEX="""async ()=>{
 game.ui.closeDrawer();game.ui_openTruthBook();const b=game.truthBook;
 if(!b.selectEntryById('truth_boss_ignis'))throw Error('No codex entry');b.waitTimer=999;
 const e=b.demoGame.enemies.find(e=>e.type==='boss');
 if(!e)throw Error('Missing codex boss');
 e.alpha=1;e.entranceTimer=0;e.shieldCharges=0;e.radiantAegis=0;e.actionPhase='waiting';e.visualSeed=.34;
 const hp=e.hp;e.takeDamage(Math.round(hp*.7),null,true);
 e.hitTimer=0;e._hitImpact=0;b.draw();
 return {hpBefore:hp,hpAfter:e.hp,image:b.canvas.toDataURL(),size:[b.canvas.width,b.canvas.height]};
}"""

def metrics(ent):
    arr=[np.array(rgba(url)).astype('int16') for url in ent['poses']]
    source=arr[0];solid=source[:,:,3]>0
    delta=[]; gray=[]; areas=[]
    for a,b in zip(arr[:4],arr[1:5]):
        assert np.array_equal(a[:,:,3],b[:,:,3]),ent['id']+' silhouette changed'
        lum=lambda v:v[:,:,:3]@np.array([.2126,.7152,.0722])
        diff=np.abs(lum(a)-lum(b))
        visible=int((diff>=12).sum())
        delta.append(int((np.max(np.abs(a[:,:,:3]-b[:,:,:3]),axis=2)>=15).sum()))
        gray.append(visible)
    assert np.array_equal(arr[1],arr[5]),ent['id']+' recovery did not restore identical tissue'
    return {'id':ent['id'],'size':list(source.shape[1::-1]),'solid':int(solid.sum()),'warm100ms':ent['warm100ms'],'changed':delta,'gray':gray}

def panel(entries,path,scale=1):
    label=140
    sizes=[rgba(e['poses'][0]).size for e in entries];w=max(s[0] for s in sizes)*scale+8
    h=[max(41,s[1]*scale+8) for s in sizes]
    board=Image.new('RGB',(label+w*6,sum(h)+35),'#14151d');d=ImageDraw.Draw(board)
    for n,txt in enumerate(['满血','75%','50%','25%','濒死 3%','回升至 75%']):
        d.text((label+w*n+4,6),txt,font=FONT,fill='#e3dbce')
    y=34
    for i,e in enumerate(entries):
        d.text((5,y+h[i]//2-10),e['id'],font=FONT,fill='#ded4c9')
        for j,url in enumerate(e['poses']):
            a=rgba(url);a=a.resize((a.width*scale,a.height*scale),Image.Resampling.NEAREST)
            board.paste(a,(label+j*w+(w-a.width)//2,y+(h[i]-a.height)//2),a)
        y+=h[i]
    board.save(OUT/path)

def run():
    OUT.mkdir(exist_ok=True,parents=True)
    report={}; every=[]
    with sync_playwright() as pw:
        browser=launch_gpu_chrome(pw.chromium, channel='chrome',headless=True)
        for old in [True,False]:
            p=start(browser,old);states= p.evaluate(DETACHED);part={}
            for t,frames in states.items():
                a,b,raw=[np.asarray(rgba(s)).astype('int16') for s in frames]
                part[t]={'displayHpChangingPixels':int(np.any(a!=b,axis=2).sum()),'wholeDrawVsBare':int(np.any(b!=raw,axis=2).sum())}
            label='before' if old else 'after';report['overlay-'+label]=part
            battle=p.evaluate(BATTLE,old);vals=battle.pop('states'); crop=[]
            for s in vals:
                frame=rgba(s.pop('image'));x,y=[round(v*battle['scale']) for v in battle['target']]
                crop.append(frame.crop((x-38,y-32,x+38,y+34)))
                frame.save(OUT/(label+'-'+s['label']+'-field.png'))
            field=p.evaluate(FIELD)
            p.screenshot(path=OUT/('390-battlefield-before.png' if old else '390-battlefield.png'),scale='css',timeout=20000)
            if not old:
                before_click=p.locator('#info-hp').text_content()
                p.touchscreen.tap(*field['coords']);p.wait_for_timeout(180)
                report['tapDetail']={'value':p.locator('#info-hp').text_content(),'expected':str(field['hp'])+'/'+str(field['max']),'phase':field['phase'],'before':before_click}
                p.screenshot(path=OUT/'390-tap-detail.png',scale='css',timeout=20000)
                book=p.evaluate(CODEX);rgba(book.pop('image')).save(OUT/'codex-ignis.png');report['codex']=book
                p.locator('#truth-demo-canvas').evaluate("e=>e.scrollIntoView({block:'center',behavior:'instant'})");p.wait_for_timeout(200)
                p.screenshot(path=OUT/'390-codex.png',scale='css',timeout=20000)
            battle['sequence']=vals;report['combat-'+label]=battle
            frames=Image.new('RGB',(len(crop)*228,226),'#14151d');d=ImageDraw.Draw(frames)
            for n,z in enumerate(crop):
                frames.paste(z.resize((228,198),Image.Resampling.NEAREST),(228*n,0));d.text((228*n+6,200),['命中前','真实弹丸命中后','治愈魔像回合行动后'][n]+' '+str(vals[n]['hp'])+'/'+str(battle['max']),font=FONT,fill='#e5d9c6')
            frames.save(OUT/(label+'-combat-crops.png'))
            p.close()
        for quality in ['low','medium','high']:
            p=start(browser);result=p.evaluate(ANATOMY,[BOSS,STEPS,quality]);entries=result.pop('entries')
            measured=[metrics(e) for e in entries];report[quality]={'scale':result['scale'],'entries':measured}
            if quality=='low':
                panel(entries[:12],'ordinary-and-v2.png');panel(entries[12:20],'eight-bosses.png')
                panel(entries[20:],'retinue.png')
                panel([entries[n] for n in [0,2,10,15,19]],'organs-enlarged.png',2)
            p.close()
        browser.close()
    (OUT/'readings.json').write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding='utf-8')
    for qual in ['low','medium','high']:
        small=[(e['id'],min(e['gray'])) for e in report[qual]['entries']]
        print(qual,'minimum visible grayscale pixel counts',sorted(small,key=lambda r:r[1])[:5])
        assert all(min(e['gray'])>=max(8,.025*e['solid']) for e in report[qual]['entries']),small
    assert all(x['displayHpChangingPixels']>0 for x in report['overlay-before'].values())
    assert all(x['displayHpChangingPixels']==0 and x['wholeDrawVsBare']==0 for x in report['overlay-after'].values()),report['overlay-after']
    assert report['tapDetail']['value'].strip()=='HP: '+report['tapDetail']['expected'],report['tapDetail']
    assert report['codex']['hpAfter']<report['codex']['hpBefore'],report['codex']
    print(report['tapDetail'],report['codex'],report['overlay-before'],report['overlay-after'])
    print('Completed browser checks in',OUT)
if __name__=='__main__':run()
