"""Observe production turn handlers, V2 spawn, inherited organs, and per-quality draw in Chromium."""
import json
from pathlib import Path

from PIL import Image, ImageDraw
from playwright.sync_api import sync_playwright
from gpu_chrome import launch_gpu_chrome
from workshop_enemy_bodies import OUT, decoded, sheet

RUN = """async tier=>{
 const {Enemy}=await import('/src/entities/enemy.js');
 const {CONFIG}=await import('/src/config.js');
 const {ENEMY_V2_METADATA}=await import('/src/data/enemy_v2_metadata.js');
 const {captureEnemyDeathBody}=await import('/src/pixel/enemy_render.js');
 const g=window.game,tg=g.trainingGround;tg.enter();tg.loadScenario('enemy_shield');g.perfQualityLevel=tier;
 const scale=document.querySelector('#gameCanvas').width/g.width,cell=g.enemyWidth;
 const summary={},pairs=[],families=[],followers=[],orbits=[];
 const wipe=()=>{g.enemies.length=0;g.affixSkillVFXList=[];};
 const ent=(xx,yy,aff)=>{const e=new Enemy(xx,yy,cell,cell,100,100,'elite',[...aff]);e.alpha=1;e.visualSeed=.4;e.actionPhase='waiting';g.enemies.push(e);return e;};
 const body=e=>{
     const {canvas}=captureEnemyDeathBody(e,scale);
     const c=document.createElement('canvas');c.width=142;c.height=110;
     const ctx=c.getContext('2d');ctx.fillStyle='#15141d';ctx.fillRect(0,0,c.width,c.height);ctx.drawImage(canvas,Math.round((142-canvas.width)/2),Math.round((110-canvas.height)/2));
     return c.toDataURL();
 };
 function frame(es,fx){
     const c=document.createElement('canvas');c.width=208;c.height=154;
     const ctx=c.getContext('2d');ctx.fillStyle='#17171e';ctx.fillRect(0,0,c.width,c.height);
     const left=Math.min(...es.map(e=>e.pos.x-e.width/2)),right=Math.max(...es.map(e=>e.pos.x+e.width/2));
     const top=Math.min(...es.map(e=>e.pos.y-e.height/2)),bottom=Math.max(...es.map(e=>e.pos.y+e.height/2));
     const ox=Math.round((c.width-scale*(left+right))/2),oy=Math.round((c.height-scale*(top+bottom))/2);
     ctx.setTransform(scale,0,0,scale,ox,oy);
     es.forEach(e=>e.draw(ctx));fx?.draw(ctx);return c.toDataURL();
 }
 function checkLink(kind,source,target){
     const f=g.affixSkillVFXList.find(e=>e.kind===kind);
     if(!f || f.ax!==source.pos.x || f.ay!==source.pos.y || f.bx!==target.pos.x || f.by!==target.pos.y)throw Error('wrong endpoint '+kind);
     for(let i=0;i<10;i++){source.update(1,g);target.update(1,g);f.update(1);}
     const idle=frame([source,target]),wave=frame([source,target],f);
     if(idle===wave)throw Error('no rendered '+kind);
     pairs.push({id:kind+' / '+(source.bossType||source.affixes.join('+'))+' > '+(target.affixes.join('+')||'plain'),url:wave});summary[kind]={source:source.bossType || source.affixes.join('+'),target:target.bossType || target.affixes.join('+') || 'bare elite',coordinates:[f.ax,f.ay,f.bx,f.by],stamps:f.stops};f.update(50);if(!f.dead)throw Error('stale '+kind);
 }
 wipe();
 const healer=ent(62,76,['healer']),patient=ent(146,91,['regen']);
 patient.hp=30;healer.executeTurnAction(g,{skipMove:true});if(patient.hp<=30)throw Error('heal');checkLink('heal',healer,patient);
 wipe();const spire=ent(58,70,['echoRelay']),receiver=ent(148,88,['regen']);receiver.hp=44;
 Enemy._echoRelayRetrigger(spire,g,CONFIG.balance.affixes);if(receiver.hp<=44 || !receiver._echoedThisTurn)throw Error('relay');
 checkLink('relay',spire,receiver);
 wipe();const isolated=ent(62,76,['healer']);const healthy=ent(146,91,[]);isolated.executeTurnAction(g,{skipMove:true});
 if(g.affixSkillVFXList.some(e=>e.kind==='heal'))throw Error('healed healthy target');
 wipe();
 const boss=(id)=>{const e=g.spawn_spawnBoss(id,false);e.pos.x=83;e.pos.y=87;e.dropTargetY=87;e.entranceTimer=0;e._pendingEntrance=false;e.active=true;e.alpha=1;e.actionPhase='waiting';return e;};
 const glacier=boss('glacies'),seam=ent(234,96,[]);glacier._applyGlaciesFrostSeam(g,seam);if(!seam.frostSeamTurns)throw Error('seam');checkLink('frost',glacier,seam);
 wipe();const tesla=boss('tesla'),coil=ent(232,94,[]);tesla._teslaShockRandomEnemies(g);if(coil.hp>=100)throw Error('no shock');checkLink('shock',tesla,coil);
 wipe();for(const m of ENEMY_V2_METADATA){
     let e=g.spawn_spawnWavePresetSlot({slot:{archetype:m.baseArchetype,affixes:m.affixes},startCol:0,cols:m.cols,rows:m.rows,centerX:130,centerY:200,widthPx:cell*m.cols,heightPx:cell*m.rows},70,cell);
     e=g.enemies.at(-1);if(!e || e.baseArchetype!==m.baseArchetype)throw Error('bad V2 '+m.id);
     e.visualSeed=.4;families.push({id:m.id+' '+m.cols+'x'+m.rows,url:body(e)});
     if(m.id==='hive'){Enemy._hiveSpawnLarva(e,g,CONFIG.balance.affixes);const young=g.enemies.find(v=>v._isHiveLarva);if(!young || young.affixes.length)throw Error('larva inheritance');
         followers.push({id:'hive larva (bare)',url:body(young)});}
     if(m.id==='carrier'){
         e.affixes.push('energyArmor');Enemy._carrierSpawnDrone(e,g,CONFIG.balance.affixes);
         const young=g.enemies.find(v=>v._isCarrierDrone);if(!young || !['haste','jump','energyArmor'].every(k=>young.affixes.includes(k)))throw Error('drone inheritance');
         followers.push({id:'carrier drone: haste/jump/cell',url:body(young)});}
     wipe();
 }
 for(const id of ['ignis','glacies','mikro','devourer','viridis','tesla','chimera','ouroboros']){
     const profile=g.spawn_getBossMinionProfile(id);
     const e=ent(90,100,profile.affixes);g.spawn_applyBossMinionMetadata(e,id,profile);followers.push({id:profile.role,url:body(e)});wipe();
 }
 const wheel=boss('ouroboros');
 for(const slot of wheel._getOuroborosAttachments()){
     g.enemies=[wheel];const n=wheel._ouroborosSpawnEchoes(g,1,slot);
     const echo=g.enemies.find(e=>e.visualAssetKey==='orbitEcho:'+slot.id);
     if(n!==1||!echo)throw Error('no orbital echo '+slot.id);orbits.push({id:slot.id,url:body(echo)});
 }
 if(new Set(orbits.map(i=>i.url)).size!==6)throw Error('merged orbit bodies');
 return {tier,scale,summary,pairs,families,followers,orbits};
}"""

def grid(items, name, columns=3, scale=2):
    if not items:return
    src=decoded(items[0]['url']);w,h=src.width*scale,src.height*scale
    img=Image.new('RGB',(w*columns,(h+23)*((len(items)+columns-1)//columns)),'#101016');d=ImageDraw.Draw(img)
    for i,entry in enumerate(items):
        x=i%columns*w;y=i//columns*(h+23)
        img.paste(decoded(entry['url']).resize((w,h),Image.Resampling.NEAREST),(x,y))
        d.text((x+3,y+h+2),entry['id'],fill='#e6dec9')
    img.save(OUT/name)

if __name__=='__main__':
    out=[]
    with sync_playwright() as pw:
        b=launch_gpu_chrome(pw.chromium, channel='chrome',headless=True)
        for tier in ['high','medium','low']:
            p=b.new_page(viewport={'width':420,'height':760},device_scale_factor=2)
            p.goto('http://127.0.0.1:3002/?art=pixel&nosw',wait_until='domcontentloaded')
            p.wait_for_function('window.game && game.enemyWidth && game.trainingGround')
            # An actual successful atlas draw prevents the fallback sprite from entering evidence.
            p.wait_for_function("""async ()=>Boolean((await import('/src/pixel/enemy_boss_plates.js')).getBossPlates({bossType:'tesla'},40,38))""")
            result=p.evaluate(RUN,tier);p.close()
            for key in ['pairs','families','followers','orbits']:
                items=result.pop(key)
                if tier=='high' or key=='pairs':
                    grid(items,f'{key}-{tier}.png',columns=2 if key=='pairs' else 3)
            out.append(result)
        b.close()
    (OUT/'action-results.json').write_text(json.dumps(out,indent=2),encoding='utf8')
    print(json.dumps(out))
