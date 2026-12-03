"""Fire two real training bullets at the same full-health target. Capture the real board and crop at native scale."""
import json
from PIL import Image, ImageDraw
from playwright.sync_api import sync_playwright
from gpu_chrome import launch_gpu_chrome
from workshop_enemy_bodies import OUT, decoded

SHOT="""async tier=>{
 const {calcCombatLauncherGeometryToTarget}=await import('/src/utils/emitter_geometry.js');
 const g=window.game,tg=g.trainingGround,c=document.querySelector('#gameCanvas');
 const next=()=>new Promise(r=>requestAnimationFrame(r));
 const frame=()=>c.toDataURL(), scale=c.width/g.width;
 tg.enter();tg.loadScenario('enemy_haste');g.perfQualityLevel=tier;
 const e=g.enemies[0];const first=e.hp;
 for(let i=0;i<6;i++)await next();
 const images=[['ready',frame()]];const trace=[];
 const shoot=async(fatal)=>{
    const hp=e.hp;tg.bulletConfig={...tg.bulletConfig,type:'normal',damage:fatal?e.maxHp*4:Math.max(1,Math.floor(e.maxHp*.10)),isLaser:false,laser:0,pyro:0,cryo:0,venom:0,scatter:0,multicast:0,bounce:0,pierce:0};
    tg.fireBullet();g.pendingFireVelocity=calcCombatLauncherGeometryToTarget(g.width,g.height,e.pos).aimDir.mult(15);
    const deadline=performance.now()+6500;let seen=0,prior=null,lastHp=hp;
    while(performance.now()<deadline){
        if(g.projectiles.length){seen++;if(fatal)prior=frame();}
        await next();
        if(fatal?!e.active:e.hp<hp)break;
    }
    if(!seen || (fatal?e.active:(!e.active||e.hp>=hp)))throw Error('shot did not resolve '+JSON.stringify({tier,fatal,seen,hp,after:e.hp,phase:g.phase}));
    trace.push({fatal,flight:seen,hpBefore:hp,hpAfter:e.hp,active:e.active});
    if(!fatal){images.push(['hit',frame()]);return;}
    const effect=g.deathExplosions?.at(-1);
    if(!effect?.sourceSnapshot?.captureCanvas)throw Error('Missing real source capture on fatal bullet');
    if(prior)images.push(['last live',prior]);images.push(['death +1',frame()]);
    for(let i=2;i<=17;i++){
        await next();if([5,10,17].includes(i))images.push(['death +'+i,frame()]);
    }
 };
 await shoot(false);
 for(let i=0;i<32;i++)await next();
 await shoot(true);
 return {tier,first,trace,images,scale,cx:e.pos.x*scale,cy:e.pos.y*scale,w:e.width*scale,h:e.height*scale};
}"""

if __name__=='__main__':
    results=[];sources=[];labels=[]
    with sync_playwright() as pw:
        b=launch_gpu_chrome(pw.chromium, channel='chrome',headless=True)
        for quality in ['high','medium','low']:
            page=b.new_page(viewport={'width':420,'height':760},device_scale_factor=2)
            page.goto('http://127.0.0.1:3002/?art=pixel&nosw',wait_until='domcontentloaded')
            page.wait_for_function('window.game && game.trainingGround && game.enemyWidth>0')
            result=page.evaluate(SHOT,quality);page.close()
            cx,cy=round(result['cx']),round(result['cy'])
            poses=result.pop('images');labels=[l for l,_ in poses]
            row=[]
            for label,uri in poses:
                img=decoded(uri)
                if quality=='high' and label in ['hit','last live','death +5']:
                    img.save(OUT/('real-shot-'+label.replace(' ','-').replace('+','')+'.png'))
                row.append(img.crop((cx-42,cy-43,cx+42,cy+44)))
            sources.append(row);results.append(result)
        b.close()
    w,h=168,193;sheet=Image.new('RGB',(w*len(labels),h*3),'#18171e');d=ImageDraw.Draw(sheet)
    for y,row in enumerate(sources):
        for x,img in enumerate(row):
            sheet.paste(img.resize((168,174),Image.Resampling.NEAREST),(x*w,y*h))
            d.text((x*w+4,y*h+176),results[y]['tier']+' / '+labels[x],fill='#f2dfcf')
    sheet.save(OUT/'real-shot-hit-and-death.png')
    (OUT/'real-shot-results.json').write_text(json.dumps(results,indent=2),encoding='utf8')
    print(json.dumps(results))
