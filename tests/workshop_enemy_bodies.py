"""Capture real Enemy draws at the board's art resolution, and the training battlefield in Chromium."""
import argparse
import base64
import io
import json
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont
from playwright.sync_api import sync_playwright
from gpu_chrome import launch_gpu_chrome

OUT = Path(__file__).resolve().parents[1] / 'docs/design/workshop-emplacement/enemies'
CAPTURE = """async stage => {
    const {Enemy} = await import('/src/entities/enemy.js');
    const {CONFIG}=await import('/src/config.js');
    const g=window.game, tg=g.trainingGround;
    tg.enter(); tg.loadScenario('enemy_shield');
    const host=document.querySelector('#gameCanvas'), scale=host.width/g.width;
    const core=['armorSpore','jump','haste','berserk'];
    const groups=Array.from({length:16},(_,mask)=>core.filter((_,i)=>mask & (1<<i)));

    const singles=['shield','regen','healer','haste','jump','clone','devour','berserk','radiantAegis','livingArmor','armorSpore','siegeBreaker','deflectShell','energyArmor','phaseShield','overloadReactor','lowDamageImmune','runeBearer','adaptiveRune'];
    function entity(aff){
        const e=new Enemy(90,110,g.enemyWidth,g.enemyHeight,120,120,'elite',[...aff]);
        e.visualSeed=.35; e.alpha=1;e.justSpawned=false;e.actionPhase='waiting';e.type='elite';
        return e;
    }
    function shot(e){
        const c=document.createElement('canvas');c.width=Math.round(e.width*scale)+6;c.height=Math.round(e.height*scale)+6;
        const ctx=c.getContext('2d');ctx.fillStyle='#15141d';ctx.fillRect(0,0,c.width,c.height);
        ctx.setTransform(scale,0,0,scale,c.width/2-e.pos.x*scale,c.height/2-e.pos.y*scale);
        e.draw(ctx);return c.toDataURL();
    }
    const reads=sets=>sets.map(aff=>({id:aff.join('+')||'plain',url:shot(entity(aff))}));
    const combos=reads(groups), individual=reads(singles.map(t=>[t]));
    // Same cached body consumed by Enemy.draw, before defense/state/HP UI.

    const bare=async sets=>{
        const {captureEnemyDeathBody}=await import('/src/pixel/enemy_render.js');
        return sets.map(aff=>{
            const e=entity(aff),spr=captureEnemyDeathBody(e,scale).canvas,w=spr.width,h=spr.height;
            const c=document.createElement('canvas');c.width=w+6;c.height=h+6;
            const ctx=c.getContext('2d');ctx.fillStyle='#15141d';ctx.fillRect(0,0,c.width,c.height);ctx.drawImage(spr,3,3);
            return {id:aff.join('+')||'plain',url:c.toDataURL()};
        });
    };
    const bareCombos=stage==='after'?await bare(groups):[],bareIndividual=stage==='after'?await bare(singles.map(t=>[t])):[];
    const unique=sets=>new Set(sets.map(a=>a.url)).size;
    if(stage==='after' && (unique(bareCombos)!==16 || unique(bareIndividual)!==singles.length))throw Error('Merged body variants');
    g.enemies.length=0;
    const placed=[[],['armorSpore'],['jump'],['haste'],['berserk'],core,['healer','clone'],['energyArmor','lowDamageImmune']];
    placed.forEach((aff,i)=>{const e=entity(aff); e.pos.x=g.sys_getCombatColumnCenterX(1+i%4);e.dropTargetY=e.pos.y=g.combatGridTopY+g.enemyHeight*(1.5+Math.floor(i/4));g.enemies.push(e);});
    await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
    return {scale,w:host.width,h:host.height,cell:g.enemyWidth,combos,individual,bareCombos,bareIndividual,battle:host.toDataURL()};
}"""

def decoded(url):
    return Image.open(io.BytesIO(base64.b64decode(url.partition(',')[2]))).convert('RGB')

def sheet(items, name, z=3):
    first=decoded(items[0]['url']); bw,bh=first.size
    col=max(145 if z==1 else 154,bw*z+12);row=bh*z+(24 if z==1 else 40)
    img=Image.new('RGB',(col*4,row*((len(items)+3)//4)), '#101016');d=ImageDraw.Draw(img)
    for i,entry in enumerate(items):
        bit=decoded(entry['url']);x=(i%4)*col;y=(i//4)*row
        img.paste(bit.resize((bw*z,bh*z),Image.Resampling.NEAREST),(x+(col-bw*z)//2,y))
        text=entry['id'].replace('armorSpore','spore').replace('overloadReactor','overload')
        d.text((x+5,y+bh*z+2),text,fill='#e6dec9')
    img.save(OUT / name)

if __name__=='__main__':
    parser=argparse.ArgumentParser();parser.add_argument('--stage',choices=['before','after'],default='after')
    parser.add_argument('--url',default='http://127.0.0.1:3002');args=parser.parse_args()
    with sync_playwright() as pw:
        browser=launch_gpu_chrome(pw.chromium, channel='chrome',headless=True)
        page=browser.new_page(viewport={'width':420,'height':760},device_scale_factor=2)
        page.goto(args.url+'/?art=pixel&nosw',wait_until='domcontentloaded');page.wait_for_function('window.game && game.enemyWidth>0 && game.trainingGround')
        result=page.evaluate(CAPTURE,args.stage);browser.close()
    sheet(result.pop('combos'),f'{args.stage}-16.png')
    sheet(result.pop('individual'),f'{args.stage}-traits.png')
    for key,suffix in [('bareCombos','16-bodies'),('bareIndividual','trait-bodies')]:
        values=result.pop(key)
        if values:
            sheet(values,f'{args.stage}-{suffix}.png')
            if key=='bareCombos':
                sheet(values,'after-16-native.png',z=1)
    decoded(result.pop('battle')).save(OUT/f'{args.stage}-battle.png')
    print(json.dumps(result))
