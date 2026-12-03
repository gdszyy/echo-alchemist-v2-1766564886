"""Render formal sword, potion and wind runtime entities under the three performance tiers."""
import argparse
import base64
import io
import json
from pathlib import Path

from PIL import Image, ImageDraw
from playwright.sync_api import sync_playwright
from gpu_chrome import launch_gpu_chrome

PROBE = """async (quality) => {
    let seed=67;
    Math.random=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296);
    const {Enemy,Vec2,CloneSpore} = await import('/src/entities.js');
    const {RAMPS,INK} = await import('/src/pixel/palette.js');
    const g = window.game, frames = {}, state = {};
    const pos = (x,y) => new Vec2(x,y);
    const palette = [INK,...Object.values(RAMPS).flat()].map(c=>parseInt(c.slice(1),16));
    const pigment = new Set(palette);
    Object.assign(g,{phase:'combat',isEnemyTurn:false,potionAlchemyUnlocked:true,perfQualityLevel:quality,
        sonSwords:[],swordQis:[],_potionOrbCarriers:[],_potionTowers:[],projectiles:[],enemies:[]});
    const target = new Enemy(g.width*0.5,g.height*0.4,38,44,50000,50000);
    g.enemies=[target];
    const targetXY=()=>({x:target.pos.x,y:target.pos.y});
    const c=document.createElement('canvas'); c.width=128;c.height=108;
    const ctx=c.getContext('2d',{willReadFrequently:true}), scale=0.7, cx=64,cy=55;
    let vectors=0;
    for(const method of ['arc','ellipse','bezierCurveTo','quadraticCurveTo','stroke','createRadialGradient','createLinearGradient','fillText']){
        const raw=ctx[method].bind(ctx);
        ctx[method]=(...args)=>{vectors++;return raw(...args);};
    }
    function snap(name,center,paint,barY=null) {
        ctx.resetTransform();ctx.clearRect(0,0,c.width,c.height); vectors=0;
        ctx.setTransform(scale,0,0,scale,cx-center.x*scale,cy-center.y*scale);
        paint(ctx);
        const data=ctx.getImageData(0,0,c.width,c.height).data;
        let count=0, exact=0, near=0, green=0;
        for(let i=0;i<data.length;i+=4){
            if (!data[i+3]) continue;
            count++;
            if(pigment.has((data[i]<<16)+(data[i+1]<<8)+data[i+2])) {exact++;near++;}
            else if(palette.some(v=>Math.max(Math.abs((v>>16)-data[i]),Math.abs(((v>>8)&255)-data[i+1]),Math.abs((v&255)-data[i+2]))<=2)) near++;
            if (barY!==null && Math.floor(i/4/c.width)===barY && data[i]===100 && data[i+1]===223 && data[i+2]===180) green++;
        }
        frames[name]={count,exact,near,green,vectors,image:c.toDataURL()};
    }
    const recipe={type:'flying_sword',flying_sword:true,pierce:2,damage:2,level:2,laser:1,multicast:3,scatter:0};
    g.spawn_spawnBullet(target.pos.x-40,target.pos.y,new Vec2(18,0),recipe,'pixel-sword-test',false);
    const mother=g.projectiles.at(-1), qi=g.swordQis.at(-1);
    for(let i=0;i<5 && !g.sonSwords.length;i++) mother.update(g.width,g.height,[target],()=>{},1);
    const sword=g.sonSwords[0];
    if(!sword || !qi) throw Error('Flying sword, pierce and light orb did not spawn their classes');
    state.sons=g.sonSwords.length; state.qis=g.swordQis.length;
    snap('qi',qi.pos,ctx=>qi.draw(ctx));
    snap('blade',sword.pos,ctx=>sword.draw(ctx));
    sword.startDelay=0;sword.currentTarget=target;
    sword.handleHit(target,g);
    const slash=g.particles.findLast(p=>p.constructor.name==='SlashAnim');
    const cut=g.particles.findLast(p=>p.constructor.name==='PierceCutEffect');
    if(!slash || !cut) throw Error('Sword hit did not dispatch both effects');
    snap('slash',slash.pos,ctx=>slash.draw(ctx));
    cut.update(3);snap('pierce',cut,ctx=>cut.draw(ctx));
    sword.update(1,[target],g);
    state.dash=!!sword.passingThroughEnemy;
    state.dashSample=sword.trail.at(-1)?.x===sword.pos.x && sword.trail.at(-1)?.y===sword.pos.y;
    snap('dash',sword.pos,ctx=>sword.draw(ctx));
    sword.stickToEnemy(target,g);target.pos.x+=3;
    const embedded=target.pos.add(sword.stuckOffset);
    snap('embedded',embedded,ctx=>sword.draw(ctx));
    sword.triggerRecall(pos(g.width/2,g.height-80));sword.update(1,[],g);
    snap('recall',sword.pos,ctx=>sword.draw(ctx));
    state.recall=sword.state;
    const spore=new CloneSpore(90,145,180,240,()=>{});spore.update(2);
    snap('spore',spore.pos,ctx=>spore.draw(ctx));
    g.windAnchors=[pos(110,140),pos(260,140),pos(260,280),pos(110,280)];
    g.combat_wind_triggerButterflyCircle();
    const circle=g.butterflyCircles.at(-1);
    circle.startAnim=35;snap('wind-circle',circle.center,ctx=>g.combat_wind_drawButterflyCircles(ctx));
    g.combat_wind_fireButterflyBlades(circle);
    const blade=g.butterflyBlades.at(-1);g.butterflyBlades=[blade];
    state.finiteWind=Number.isFinite(blade.angle);
    snap('wind-blade',blade.pos,ctx=>g.combat_wind_drawButterflyBlades(ctx));
    const core={pos:pos(100,125),radius:35,energy:2,energyRequired:5,chargeTimer:24,alpha:1,pulsePhase:1};
    g.stormCores=[core];snap('storm-core',core.pos,ctx=>g.combat_wind_drawStormCores(ctx));

    function release(formId,slotType=null){
        const potionId=slotType==='active'?'potion_venom_mist':'potion_molten_flask';
        g.preparedPotionSpell={potionId,charges:1,maxCharges:1,quality:2,spellTree:{root:{potionId,
            formId,slotType,spellType:slotType==='active'?'status':'burst',children:[],
            nestingMode:formId==='orb'?'rupture':formId==='tower'?'tower_'+slotType:'shatter'}}};
        g.combat_activatePotionSpell();
        if(g.preparedPotionSpell.charges!==0) throw Error('Did not release '+formId+'/'+slotType);
    }
    g.particles=[];g.shockwaves=[];release('bottle');
    const bottle=g.particles.find(p=>p.potionBottle);
    const wave=g.shockwaves.find(w=>w.kind==='impact');
    if(!wave) throw Error('Bottle did not shatter');
    snap('bottle',bottle?.pos||target.pos,ctx=>bottle?.draw(ctx));
    if(bottle){bottle.reset(0,0,'#ffffff','spark');state.poolReset=!bottle.potionBottle;}
    wave.update(2);snap('shatter',wave,ctx=>wave.draw(ctx));
    const hp=target.hp;
    release('orb');const orb=g._potionOrbCarriers.at(-1);
    snap('orb-release',orb.pos,ctx=>g.combat_updatePotionRuntime(1,ctx));
    for(let i=1;i<15;i++) g.combat_updatePotionRuntime(1,null);
    snap('orb-flight',orb.pos,ctx=>g.combat_updatePotionRuntime(1,ctx));
    state.held=hp===target.hp;
    while(orb.age<33)g.combat_updatePotionRuntime(1,null);
    snap('orb-land',orb.target,ctx=>g.combat_updatePotionRuntime(1,ctx));
    state.ruptured=orb.arrived && g._potionOrbCarriers.length===0 && target.hp<hp;
    release('tower','active');
    const tower=g._potionTowers.at(-1);
    const tCenter={x:tower.pos.x,y:tower.pos.y-tower.height*0.5};
    const barY=Math.round(cy+(tower.pos.y+7-tCenter.y)*scale);
    snap('tower-ready',tCenter,ctx=>g.combat_updatePotionRuntime(1,ctx),barY);
    tower.hp=tower.maxHp/2;
    snap('tower-hurt',tCenter,ctx=>g.combat_updatePotionRuntime(1,ctx),barY);
    const beforeHP=target.hp;g.shockwaves=[];
    while(tower.pulseTimer>1) g.combat_updatePotionRuntime(1,null);
    snap('tower-trigger',tCenter,ctx=>g.combat_updatePotionRuntime(1,ctx));
    const pulse=g.shockwaves.find(w=>w.kind==='assimilation');state.activeHit=target.hp<beforeHP && !!pulse;
    pulse.update(5);snap('pulse',pulse,ctx=>pulse.draw(ctx));
    g._potionTowers=[];release('tower','death');
    const death=g._potionTowers.at(-1), dc={x:death.pos.x,y:death.pos.y-death.height*0.5};
    snap('tower-sealed',dc,ctx=>g.combat_updatePotionRuntime(1,ctx));
    g.shockwaves=[];const deathHP=target.hp;death.hp=0;g.combat_updatePotionRuntime(1,null);
    state.deathHit=target.hp<deathHP && death.triggeredDeath && !g._potionTowers.length;
    return {quality,frames,state};
}"""


LIVE = """async () => {
    const {SonSword,SwordQi,Vec2}=await import('/src/entities.js');
    const {POTION_SPELL_DB}=await import('/src/config.js');
    const g=window.game, tg=g.trainingGround, board=document.querySelector('#gameCanvas');
    tg.enter(); tg.loadScenario('attr_pierce');
    const tick=()=>new Promise(resolve=>requestAnimationFrame(resolve));
    for(let i=0;i<5;i++) await tick();
    const results={}, images={};
    function record(name,ctx,fn) {
        if(ctx!==g.ctx || results[name]?.length>=3) return fn();
        const width=board.width, height=board.height;
        const before=new Uint32Array(ctx.getImageData(0,0,width,height).data.buffer);
        const ret=fn();
        const after=new Uint32Array(ctx.getImageData(0,0,width,height).data.buffer);
        let changed=0; for(let i=0;i<before.length;i++) if(before[i]!==after[i]) changed++;
        if(changed){ (results[name]||=[]).push(changed); images[name]=board.toDataURL(); }
        return ret;
    }
    for(const [name,type] of [['son',SonSword],['qi',SwordQi]]){
        const orig=type.prototype.draw;
        type.prototype.draw=function(ctx){return record(name,ctx,()=>orig.call(this,ctx));};
    }
    for(const [name,method] of [['orb','combat_updatePotionOrbCarrier'],['tower','combat_updatePotionTower']]){
        const orig=g[method];g[method]=function(obj,dt,ctx){return record(name,ctx,()=>orig.call(g,obj,dt,ctx));};
    }
    const e=g.enemies.find(e=>e.active);
    g.spawn_spawnBullet(e.pos.x,e.pos.y+e.height/2+28,new Vec2(0,-18),
        {type:'flying_sword',flying_sword:true,level:2,pierce:3,damage:2,lightOrb:true,multicast:3},'special-art-live',false);
    const deadline=performance.now()+7000;
    while(!(results.son?.length===3 && results.qi?.length===3) && performance.now()<deadline) await tick();
    g.potionAlchemyUnlocked=true;
    for(const [potionId,formId,nestingMode,slotType,spellType] of [
        ['potion_molten_flask','orb','rupture',null,'burst'],['potion_venom_mist','tower','tower_active','active','status']]){
        const prepared={potionId,charges:1,quality:2,spellTree:{root:{potionId,formId,nestingMode,slotType,spellType,children:[]}}};
        if(!g.combat_applyPotionSpell(POTION_SPELL_DB.find(p=>p.id===potionId),prepared)) throw Error('Training form refused '+formId);
    }
    const end=performance.now()+5000;
    while(!(results.orb?.length===3 && results.tower?.length===3) && performance.now()<end) await tick();
    return {results,images};
}"""


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--url',default='http://127.0.0.1:3002')
    parser.add_argument('--output',type=Path,required=True)
    parser.add_argument('--before-dir',type=Path,help='Optional saved pre-change sources for the three entity consumers')
    args=parser.parse_args()
    args.output.mkdir(parents=True,exist_ok=True)
    report=[]
    with sync_playwright() as p:
        browser=launch_gpu_chrome(p.chromium)
        for tier in ('high','medium','low'):
            context=browser.new_context(viewport={'width':430,'height':765},service_workers='block')
            page=context.new_page()
            page.on('pageerror',lambda error:print('Browser:',error,flush=True))
            if args.before_dir:
                for path in ['src/entities.js','src/combat_system.js','src/effects/particles.js']:
                    data=(args.before_dir/Path(path).name).read_bytes()
                    page.route('**/'+path,lambda route,request,body=data:route.fulfill(body=body,content_type='text/javascript'))
            page.goto(args.url+'/?art=pixel&nosw',wait_until='domcontentloaded',timeout=60000)
            page.wait_for_function('()=>window.game?.enemyWidth>0',polling=100,timeout=60000)
            result=page.evaluate(PROBE,tier)
            context.close()
            frames=result['frames']
            sheet=Image.new('RGB',(4*256,((len(frames)+3)//4)*236),'#151923')
            labels=ImageDraw.Draw(sheet)
            for index,(name,frame) in enumerate(frames.items()):
                raw=base64.b64decode(frame.pop('image').split(',')[1])
                im=Image.open(io.BytesIO(raw)).convert('RGBA')
                tile=im.resize((256,216),Image.Resampling.NEAREST)
                x,y=(index%4)*256,(index//4)*236
                sheet.paste(tile,(x,y),tile)
                labels.text((x+10,y+211),name,fill='#efc75a')
            sheet.save(args.output/('specials-'+tier+'.png'))
            report.append(result)
        if not args.before_dir:
            context=browser.new_context(viewport={'width':430,'height':765},service_workers='block')
            live=context.new_page()
            live.goto(args.url+'/?art=pixel&nosw',wait_until='domcontentloaded',timeout=60000)
            live.wait_for_function('()=>window.game?.trainingGround && game.enemyWidth>0')
            board=live.evaluate(LIVE)
            for name,url in board['images'].items():
                (args.output/(name+'-board.png')).write_bytes(base64.b64decode(url.partition(',')[2]))
            for name in ['son','qi','orb','tower']:
                assert len(board['results'].get(name,[]))==3,board['results']
            (args.output/'specials-board.json').write_text(json.dumps(board['results'],indent=2)+'\n',encoding='utf8')
        browser.close()
    (args.output/'specials.json').write_text(json.dumps(report,indent=2)+'\n',encoding='utf8')
    for result in report:
        f,s=result['frames'],result['state']
        print(result['quality'],s,'vector calls',sum(v['vectors'] for v in f.values()))
        if args.before_dir:
            assert f['embedded']['count']==f['bottle']['count']==0 and f['orb-flight']['vectors']>0
            continue
        assert all(s[k] for k in ['sons','qis','dash','dashSample','poolReset','held','ruptured','activeHit','deathHit','finiteWind']) and s['recall']=='recalling',s
        assert all(v['count']>=6 and v['near']>=5 and v['vectors']==0 for v in f.values()),f
        assert 0<f['embedded']['count']<f['dash']['count']
        assert 0<f['tower-hurt']['green']<f['tower-ready']['green']
        assert f['tower-sealed']['count']!=f['tower-ready']['count']
        assert f['bottle']['count']<f['orb-flight']['count'] and f['qi']['count']>f['blade']['count']


if __name__=='__main__':
    main()
