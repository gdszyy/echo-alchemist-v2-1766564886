"""Capture cold first hit, material family, break and disappearance in the actual Enemy.draw pixel path."""
import argparse
import base64
import io
import json
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont
from playwright.sync_api import sync_playwright
from gpu_chrome import launch_gpu_chrome

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'docs/design/workshop-emplacement/shields'
RUN = """async (tier)=>{
 const {Enemy}=await import('/src/entities/enemy.js');
 const {defenseContacts,drawDefenseContacts,defenseShapeKey}=await import('/src/pixel/enemy_defenses.js');
 const g=window.game;g.trainingGround.enter();g.trainingGround.loadScenario('enemy_shield');g.perfQualityLevel=tier;
 const s=g.ctx.canvas.width/g.width;const cell=g.enemyWidth;
 const src=(e,position,config={})=>({pos:{x:e.pos.x+position[0],y:e.pos.y+position[1]},vel:{x:-position[0],y:-position[1]},config});
 const create=(aff,stats)=>Object.assign(new Enemy(120,100,cell,g.enemyHeight,150,150,'elite',aff),{visualSeed:.32,alpha:1,actionPhase:'waiting',justSpawned:false},stats);
 function shot(e){
   const c=document.createElement('canvas');c.width=Math.max(74,2*Math.ceil(.72*e.width*s));c.height=Math.max(72,2*Math.ceil(.72*e.height*s));
   const hw=c.width/2,hh=c.height/2;
   const paint=(screen)=>{
     const ctx=screen.getContext('2d',{willReadFrequently:true});ctx.fillStyle='#13151c';ctx.fillRect(0,0,c.width,c.height);
     ctx.setTransform(s,0,0,s,hw-e.pos.x*s,hh-e.pos.y*s);e.draw(ctx);
     return ctx.getImageData(0,0,c.width,c.height).data;
   };
   const control=document.createElement('canvas');control.width=c.width;control.height=c.height;
   const tick=performance.now(),clock=Object.getOwnPropertyDescriptor(performance,'now'),fx=e._defenseImpactFx;
   let actualChanged=0;
   try{
     Object.defineProperty(performance,'now',{configurable:true,value:()=>tick});
     const original=paint(c);e._defenseImpactFx={};const baseline=paint(control);
     for(let k=0;k<original.length;k+=4)if(original[k]!==baseline[k]||original[k+1]!==baseline[k+1]||original[k+2]!==baseline[k+2])actualChanged++;
   }finally{
     e._defenseImpactFx=fx;
     if(clock)Object.defineProperty(performance,'now',clock);else delete performance.now;
   }
   const shield=document.createElement('canvas');shield.width=c.width;shield.height=c.height;
   const only=shield.getContext('2d',{willReadFrequently:true});
   const w=Math.round((e.width-2)*s),h=Math.round((e.height-2)*s);
   drawDefenseContacts(only,e,hw-Math.round(w/2),hh-Math.round(h/2),w,h,tier);
   const data=only.getImageData(0,0,c.width,c.height).data;let left=0,right=0,alpha=0;
   for(let y=0;y<c.height;y++)for(let x=0;x<c.width;x++){
     const a=data[(y*c.width+x)*4+3];if(a>3){if(x<hw)left++;else right++;alpha+=a;}
   }
   return {body:c.toDataURL(),shield:shield.toDataURL(),left,right,alpha,actualChanged};
 }
 const materials=[
   ['shield',['shield'],{shieldCharges:2},40,{}],['phaseShield',['phaseShield','shield'],{shieldCharges:2},40,{}],
   ['radiantAegis',['radiantAegis'],{radiantAegis:90,radiantAegisMax:90},18,{}],
   ['ward',['deflectionWard'],{wardBarrier:90},18,{pierce:1}],['energyArmor',['energyArmor'],{energyArmorShield:90},18,{}],
   ['livingArmor',['livingArmor'],{livingArmorHp:90,livingArmorMax:90},18,{}],['lowDamageImmune',['lowDamageImmune'],{},2,{}],
 ];
 const contacts=[];const series=[];
 for(const [kind,attrs,stats,damage,config] of materials){
   const e=create(attrs,stats);e.takeDamage(damage,src(e,[80,10],config));const evt=defenseContacts(e).find(c=>c.kind===kind);
   if(!evt)throw Error('missing material '+kind);
   // No warm draw, image decode, animation frame or timeout between hit and paint.
   const frame=shot(e);if(!frame.right||frame.left)throw Error('first hit direction '+kind+' '+JSON.stringify([frame.right,frame.left]));
   contacts.push({kind,shape:defenseShapeKey(e),...frame});
 }
 const target=create(['shield'],{shieldCharges:2});let outcomes=[];
 for(let t=0;t<=85;t++){
   if(t===9||t===45){
     const hit=target.takeDamage(40,src(target,[80,10]));
     outcomes.push([t,target.hp,target.shieldCharges,hit.blockedDamage]);
   }
   if([2,9,14,34,35,45,50,72,73,85].includes(t))series.push({t,hp:target.hp,charges:target.shieldCharges,block:target.shieldHitTimer,fracture:target._shieldBreakTimer,...shot(target)});
   target.update(1,g);
 }
 if(outcomes[0][1]!==130||outcomes[1][1]!==110||series.at(-1).alpha!==0)throw Error('wrong two hit replay');
 for(const [t,key,remaining] of [[9,'block',26],[34,'block',1],[35,'block',0],[45,'fracture',28],[72,'fracture',1],[73,'fracture',0]]){
   const row=series.find(v=>v.t===t);
   if(row[key]!==remaining || (row.actualChanged>0)!==(remaining>0))throw Error('final frame mismatch '+JSON.stringify([tier,t,key,remaining,row[key],row.actualChanged]));
 }
 const charged=create(['energyArmor'],{energyArmorShield:0});
 const dynamics=[{phase:'起始',shieldHP:0,hp:charged.hp,clock:0,...shot(charged)}];
 const incoming=charged.takeDamage(45,src(charged,[80,10]));
 const event=defenseContacts(charged).find(c=>c.kind==='energyArmor');
 if(charged.hp!==120||charged.energyArmorShield!==15||incoming.blockedDamage!==15||event?.absorbed!==15||event.remaining!==16)throw Error('incorrect dynamic armor overflow');
 for(let t=0;t<=16;t++){
   if([0,15,16].includes(t)){
      const pic=shot(charged);
      if((pic.actualChanged>0)!==(t<16)||pic.left>0)throw Error('energy armor film lifecycle '+tier+'/'+t);
      dynamics.push({phase:t===0?'受击':('第 '+t+' 刻'),shieldHP:charged.energyArmorShield,hp:charged.hp,absorbed:event.absorbed,clock:charged._energyArmorBlockTimer,...pic});
   }
   charged.update(1,g);
 }
 const shapes=[];
 for (const [id,cols,rows] of [['deflector',2,1],['prism',1,3],['carrier',3,2]]){
    g.enemies.length=0;
    g.spawn_spawnWavePresetSlot({slot:{archetype:id,affixes:[id==='deflector'?'deflectionWard':id]},startCol:0,cols,rows,
       centerX:150,centerY:170,widthPx:cell*cols,heightPx:g.enemyHeight*rows},70,cell);
    const e=g.enemies.at(-1);
    if(!e||e.baseArchetype!==id)throw Error('wrong shape '+id);
    if(!e.affixes.includes('shield'))e.affixes.push('shield');
    e.shieldCharges=2;e.alpha=1;e.justSpawned=false;e.actionPhase='waiting';
    e.takeDamage(40,src(e,[70,40]));const picture=shot(e);
    if(!picture.right||!defenseShapeKey(e).startsWith('shape_'+id+'_'))throw Error('wrong material on '+id);
    shapes.push({name:id,key:defenseShapeKey(e),...picture});
 }
 const ward=create(['deflectionWard'],{wardBarrier:26});
 const cutFrames=[{phase:'待机',...shot(ward)}];
 ward.takeDamage(10,src(ward,[80,10],{pierce:1}));
 cutFrames.push({phase:'拦截',...shot(ward)});
 for(let i=0;i<32;i++)ward.update(1,g);
 ward.takeDamage(32,src(ward,[80,10],{pierce:1}));
 if(!defenseContacts(ward).find(c=>c.kind==='ward' && c.breaking))throw Error('deflector did not break');
 cutFrames.push({phase:'破裂',...shot(ward)});
 for(let i=0;i<34;i++)ward.update(1,g);
 cutFrames.push({phase:'消散',...shot(ward)});
 return {tier,s,outcomes,contacts,series,shapes,cutFrames,dynamics};
}"""


def decode(url):
    return Image.open(io.BytesIO(base64.b64decode(url.split(',',1)[1]))).convert('RGBA')


def grid(rows, columns, name):
    width, height, scale = 158, 166, 2
    canvas=Image.new('RGB',(columns*width,((len(rows)+columns-1)//columns)*height),'#13151c')
    draw=ImageDraw.Draw(canvas)
    font=ImageFont.truetype('C:/Windows/Fonts/msyh.ttc',13)
    for i,(title,source) in enumerate(rows):
        x=(i%columns)*width;y=(i//columns)*height
        src=decode(source);src=src.resize((src.width*scale,src.height*scale),Image.Resampling.NEAREST)
        canvas.paste(src,(x,y),src);draw.text((x+4,y+144),title,font=font,fill='#ede0cc')
    canvas.save(OUT/name)


if __name__=='__main__':
    parser=argparse.ArgumentParser();parser.add_argument('--url',default='http://127.0.0.1:3002')
    args=parser.parse_args();labels=['能量','相位','流彩','偏折','金属','活体','低伤硬壳']
    measures=[]
    with sync_playwright() as pw:
        b=launch_gpu_chrome(pw.chromium, channel='chrome',headless=True)
        for tier in ['high','medium','low']:
            p=b.new_page(viewport={'width':420,'height':760},device_scale_factor=2)
            # Pixel Canvas is the tested runtime. Third-party CDNs can hold DOMContentLoaded on an offline host.
            p.route('https://**/*',lambda route: route.abort())
            p.goto(args.url+'/?art=pixel&nosw',wait_until='commit',timeout=60000)
            p.wait_for_function('window.game && game.trainingGround && game.enemyWidth>0',timeout=90000)
            result=p.evaluate(RUN,tier);p.close()
            grid([(labels[i],v['body']) for i,v in enumerate(result['contacts'])]+[(labels[i]+' · 膜',v['shield']) for i,v in enumerate(result['contacts'])],7,f'artist-{tier}-materials.png')
            grid([(f"第 {v['t']} 帧  ·  {v['charges']} 层",v['body']) for v in result['series'] if v['t']!=85],3,f'artist-{tier}-two-hits.png')
            if tier=='high':
                images = Image.new('RGB',(1020,2*345),'#13151c');d=ImageDraw.Draw(images)
                font=ImageFont.truetype('C:/Windows/Fonts/msyh.ttc',16)
                for i,row in enumerate(result['shapes']):
                    for r,field in enumerate(['body','shield']):
                        src=decode(row[field]);src=src.resize((src.width*2,src.height*2),Image.Resampling.NEAREST)
                        x=i*340+(340-src.width)//2;y=r*345+(320-src.height)//2
                        images.paste(src,(x,y),src);d.text((i*340+12,r*345+318),row['key']+('' if r==0 else '  ·  膜'),font=font,fill='#ede0cc')
                images.save(OUT/'artist-nonrectangular.png')
            if tier=='high':
                grid([(v['phase'],v['body']) for v in result['cutFrames']]+[(v['phase']+' · 膜',v['shield']) for v in result['cutFrames']],4,'artist-ward-break.png')
            if tier=='high':
                timeline=[(next(v for v in result['series'] if v['t']==t),label) for t,label in [(34,'拦截后第 25 刻'),(35,'拦截后第 26 刻'),(72,'破裂后第 27 刻'),(73,'破裂后第 28 刻')]]
                grid([(label,v['body']) for v,label in timeline]+[(f"膜面变化 {v['actualChanged']} 像素",v['shield']) for v,label in timeline],4,'artist-clock-boundaries.png')
                grid([(v['phase']+' · 甲 '+str(v['shieldHP']),v['body']) for v in result['dynamics']]+[(v['phase']+' · 膜',v['shield']) for v in result['dynamics']],4,'artist-energy-overflow.png')
            for key in ['series','contacts','shapes','cutFrames','dynamics']:
                for row in result[key]:
                    del row['body'],row['shield']
            measures.append(result)
        b.close()
    (OUT/'artist-runtime.json').write_text(json.dumps(measures,indent=2),encoding='utf8')
    print([(r['tier'],[(v['kind'],v['right']) for v in r['contacts']],r['outcomes']) for r in measures])
