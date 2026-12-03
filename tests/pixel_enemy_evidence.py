"""Exercise the actual Enemy draw/damage lifecycle in Chromium. Each mode opens an isolated tab."""
import argparse
import base64
import io
import json
import subprocess
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont
from playwright.sync_api import sync_playwright
from gpu_chrome import launch_gpu_chrome

ROOT = Path(__file__).resolve().parents[1]
FRAME = """async ({mode,quality}) => {
 const {Enemy}=await import('/src/entities/enemy.js');
 const g=window.game;
 g.perfQualityLevel=quality;
 const board=document.querySelector('#gameCanvas');
 const scale=board.width/g.width;
 const shot=(e,w=144,h=112)=>{
    const out=document.createElement('canvas'); out.width=w;out.height=h;
    const ctx=out.getContext('2d');
    ctx.fillStyle='#12141c';ctx.fillRect(0,0,w,h);
    ctx.setTransform(scale,0,0,scale,w/2-e.pos.x*scale,h/2-e.pos.y*scale);
    e.draw(ctx);
    return out.toDataURL();
 };
 const target=(id,aff=[])=>{
   const e=new Enemy(115,150,g.enemyWidth,g.enemyHeight,120,120,'elite',aff);
   e.visualSeed=.31;e.actionPhase='waiting';e.justSpawned=false;e.alpha=1;
   return e;
 };
 const shield=target('shield',['shield']);shield.shieldCharges=2;
 // First draw warms asynchronous bitmap assets. Pixel mode needs none.
 shot(shield);
 const source={pos:{x:shield.pos.x+30,y:shield.pos.y+12},vel:{x:-6,y:-2}};
 if(mode==='bitmap') await new Promise(res=>setTimeout(res,450));
 const before=shot(shield);
 const advance=(frames)=>{for(let i=0;i<frames;i++) shield.update(1,g);};
 const state=()=>({hp:shield.hp,charges:shield.shieldCharges,block:shield.shieldHitTimer,
     fracture:shield._shieldBreakTimer,theta:shield._defenseImpactFx?.shield?.sideAngle,
     facets:shield._defenseImpactFx?.shield?.break||false});
 const blocked=shield.takeDamage(10,source);
 const first=state();
 if(mode==='bitmap') {
    shot(shield);await new Promise(res=>setTimeout(res,350));
 }
 const hit=shot(shield);
 advance(20);
 const broken=shield.takeDamage(10,source);
 advance(9);const second=state(),crack=shot(shield);
 advance(32);const third=state(),clear=shot(shield);
 const back=target('shield',['shield']);back.shieldCharges=2;
 back.takeDamage(10,{pos:{x:back.pos.x,y:back.pos.y-15}});
 if(first.charges!==1 || !(blocked.blockedDamage>0) || !first.block || !second.facets || second.charges!==0
     || !(broken.blockedDamage>0) || third.fracture!==0 || back.shieldCharges!==2 || back.shieldHitTimer!==0)
     throw Error('Defense lifecycle '+JSON.stringify({first,second,third,back:back.shieldCharges,blocked,broken}));
 const result={shield:[before,hit,crack,clear],state:{first,second,third,back:back.shieldCharges}, scale,canvas:[board.width,board.height]};
 if(mode!=='pixel'||quality!=='high') return result;
 result.boss={};result.bases={};
 for(const id of ['ignis','glacies','mikro','devourer','viridis','tesla','chimera','ouroboros']){
    const e=g.spawn_spawnBoss(id,false);e.pos.x=120;e.pos.y=150;e.dropTargetY=e.pos.y;e.entranceTimer=0;e.visualSeed=.31;
    e.actionPhase='waiting';e.alpha=1;e.justSpawned=false;
    result.boss[id]=shot(e,176,168);
 }
 for(const [id,cols,rows,aff] of [['residue',1,1,''],['eliteGolem',1,1,'regen'],['bastion',3,1,'heavyArmor'],
   ['maw',2,2,'devour'],['deflector',2,1,'deflectionWard'],['echoSpire',1,2,'echoRelay'],['prism',1,3,'prism'],
   ['hive',2,3,'hive'],['siege',3,2,'siege'],['carrier',3,2,'carrier'],['gravityWell',3,3,'gravityWell']]){
    const e=target(id,aff?[aff]:[]);e.type=id==='residue'?'normal':'elite';
    if(id!=='eliteGolem'&&id!=='residue'){e.width*=cols;e.height*=rows;e.baseArchetype=id;g.spawn_applyArchetypeShape(e,id);}
    result.bases[id]=shot(e,176,164);
 }
 result.retinue={};
 for(const id of ['ignis','glacies','mikro','devourer','viridis','tesla','chimera','ouroboros']){
    const e=target(id);const profile=g.spawn_getBossMinionProfile(id);
    g.spawn_applyBossMinionMetadata(e,id,profile);
    result.retinue[profile.role]=shot(e,84,72);
 }
 for(const [id,key] of [['hive larva','_isHiveLarva'],['carrier drone','_isCarrierDrone']]){
    const e=target(id);e.type='normal';e[key]=true;result.retinue[id]=shot(e,84,72);
 }
 result.states={};
 for(const [id,aff] of [['charged','energyArmor'],['phase active','phaseShield'],['phase open','phaseShield'],
   ['spore','armorSpore'],['lamellae','livingArmor'],['fractured plates','livingArmor'],['last plate','livingArmor'],
   ['full reactor','overloadReactor'],['low threshold','lowDamageImmune'],['deflection','deflectShell'],
   ['ram','siegeBreaker'],['rainbow film','radiantAegis'],['adaptive','adaptiveRune'],['relic',null]]){
    const e=target(id,aff?[aff]:[]);
    if(aff==='phaseShield'){e.shieldCharges=3;e.phaseShieldDisabledThisTurn=id==='phase open';}
    if(aff==='livingArmor'){e.livingArmorMax=100;e.livingArmorHp=id==='last plate'?10:id==='fractured plates'?40:100;e.livingArmorStacked=true;}
    if(aff==='energyArmor')e.energyArmorShield=60;
    if(aff==='radiantAegis')e.radiantAegis=60;
    if(aff==='overloadReactor')e._overloadBonusThisTurn=3;
    if(aff==='adaptiveRune')e.adaptiveRuneElement='pyro';
    if(id==='relic')e.rewardType='relic';
    result.states[id]=shot(e,84,72);
 }

 return result;
}"""

COURT = """async () => {
 const {calcCombatLauncherGeometryToTarget}=await import('/src/utils/emitter_geometry.js');
 const g=window.game,tg=g.trainingGround;
 tg.enter(); tg.loadScenario('enemy_shield');
 const e=g.enemies[0];
 const c=document.querySelector('#gameCanvas'), scale=c.width/g.width;
 const frame=()=>new Promise(resolve=>requestAnimationFrame(resolve));
 const snap=()=>c.toDataURL();
 for(let i=0;i<6;i++) await frame();
 const initial=e.shieldCharges,oldHP=e.hp;
 if(!(initial>0)) throw Error('training shield entered without real layers');
 const imgs=[['training / ready',snap()]], traces=[];
 // Training-ground's ordinary projectile control. Aim only changes the permitted launch vector.
 tg.bulletConfig={...tg.bulletConfig,isLaser:false,laser:0,pierce:0,damage:10};
 for(let j=0;j<initial && j<3;j++){
    const previous=e.shieldCharges;
    tg.fireBullet();
    g.pendingFireVelocity=calcCombatLauncherGeometryToTarget(g.width,g.height,e.pos).aimDir.mult(15);
    const start=performance.now();let visited=0;
    while(e.shieldCharges===previous && performance.now()-start<6000) {
        await frame(); if(g.projectiles.length) visited++;
    }
    if(e.shieldCharges===previous || !visited || !e._defenseImpactFx.shield)
        throw Error('real projectile did not intercept '+JSON.stringify({j,previous,visited,hp:e.hp,phase:g.phase}));
    traces.push({from:previous,to:e.shieldCharges,hp:e.hp,flightFrames:visited,side:e._defenseImpactFx.shield.sideAngle});
    for(let i=0;i<(e.shieldCharges===0?3:2);i++) await frame();
    imgs.push([e.shieldCharges?'training / intercept':'training / fracture',snap()]);
    for(let i=0;i<34;i++) await frame();
 }
 imgs.push(['training / expired',snap()]);
 return {imgs,initial,oldHP,traces,final:e.shieldCharges,width:c.width,height:c.height,scale};
}"""


def decode(uri):
    return Image.open(io.BytesIO(base64.b64decode(uri.partition(',')[2]))).convert('RGB')

def sheet(entries, cols, dest, zoom=1, font=None):
    width,height=decode(entries[0][1]).size
    w,h=width*zoom,height*zoom+25
    sheet=Image.new('RGB',(w*cols,h*((len(entries)+cols-1)//cols)), '#1a1c28')
    draw=ImageDraw.Draw(sheet)
    for index,(label,uri) in enumerate(entries):
        x,y=(index%cols)*w,(index//cols)*h
        im=decode(uri).resize((width*zoom,height*zoom),Image.Resampling.NEAREST)
        sheet.paste(im,(x,y))
        draw.text((x+8,y+im.height+4),label,fill='#e9dfd4',font=font)
    sheet.save(dest)

def main():
    parser=argparse.ArgumentParser()
    parser.add_argument('--url',default='http://127.0.0.1:3002')
    parser.add_argument('--baseline-ref',help='Optional original pixel build for the shield comparison')
    parser.add_argument('--out',type=Path,required=True)
    args=parser.parse_args();args.out.mkdir(parents=True,exist_ok=True)
    font=ImageFont.truetype('segoeui.ttf',13) if Path('C:/Windows/Fonts/segoeui.ttf').exists() else None
    with sync_playwright() as pw:
        browser=launch_gpu_chrome(pw.chromium, channel='chrome',headless=True)
        context=browser.new_context(viewport={'width':430,'height':765},device_scale_factor=2,service_workers='block')
        rows=[];states=[]
        modes=[('bitmap','high')]+([('before','high')] if args.baseline_ref else [])+[('pixel','high'),('pixel','low')]
        for mode,quality in modes:
            page=context.new_page()
            if mode=='before':
                for file in ['enemy_render.js','enemy_sprites.js']:
                    src=subprocess.check_output(['git','show',f'{args.baseline_ref}:src/pixel/{file}'],cwd=ROOT)
                    page.route(f'**/src/pixel/{file}',lambda route,request,body=src:route.fulfill(body=body,content_type='text/javascript'))
            page.goto(f"{args.url}/?art={'bitmap' if mode=='bitmap' else 'pixel'}&nosw",wait_until='domcontentloaded',timeout=60000)
            page.wait_for_function('window.game && game.enemyWidth>0 && game.enemyHeight>0',timeout=60000)
            result=page.evaluate(FRAME,{'mode':mode,'quality':quality})
            rows.extend((f'{mode} {quality}  /  {stage}',img) for stage,img in zip(['ready','intercept','fracture','expired'],result['shield']))
            counts=[]
            if mode in ('pixel','before'):
                # Real rendered pixels on the incident side, outside the 1x1 stone. A bypassed draw fails here.
                film={(62,198,204),(10,104,120),(210,255,251),(134,236,234)}
                for uri in result['shield']:
                    snap=decode(uri)
                    counts.append(sum(snap.getpixel((x,y)) in film for x in range(94,139) for y in range(27,93)))
                visible=counts[0]==0 and counts[1]>8 and counts[2]>8 and counts[3]==0
                if mode=='pixel' and not visible: raise AssertionError(f'{quality} missing contact/expiry: {counts}')
            states.append({'filmPixels':counts,'mode':mode,'quality':quality,'canvas':result['canvas'],'scale':result['scale'],**result['state']})
            if 'boss' in result:
                sheet(list(result['boss'].items()),4,args.out/'boss-roster.png',2,font)
                sheet(list(result['bases'].items()),4,args.out/'enemy-roster.png',2,font)
                sheet(list(result['retinue'].items()),5,args.out/'retinue-roster.png',2,font)
                sheet(list(result['states'].items()),5,args.out/'enemy-states.png',2,font)
            page.close()
        live=context.new_page()
        live.goto(args.url+'/?art=pixel&nosw',wait_until='domcontentloaded')
        live.wait_for_function('window.game && game.trainingGround && game.enemyWidth>0')
        court=live.evaluate(COURT)
        sheet(court.pop('imgs'),4,args.out/'shield-training-board.png',1,font)
        states.append({'mode':'training / actual launched projectile',**court})
        live.close()
        sheet(rows,4,args.out/'shield-lifecycle.png',2,font)
        (args.out/'enemy-readings.json').write_text(json.dumps(states,indent=2)+'\n',encoding='utf8')
        print(json.dumps(states,indent=2))
        browser.close()

if __name__=='__main__':
    main()
