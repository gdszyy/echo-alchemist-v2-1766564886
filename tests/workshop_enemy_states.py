"""Record actual enemy-attached effect objects through the same Enemy.draw branch as live play."""
import json
from PIL import Image, ImageDraw
from playwright.sync_api import sync_playwright
from gpu_chrome import launch_gpu_chrome
from workshop_enemy_bodies import OUT, decoded

RUN="""async tier=>{
 const {Enemy}=await import('/src/entities/enemy.js');
 const fx=await import('/src/effects/particles.js');
 const g=window.game;g.trainingGround.enter();g.trainingGround.loadScenario('enemy_haste');g.perfQualityLevel=tier;
 const scale=g.ctx.canvas.width/g.width;
 const e=new Enemy(77,68,g.enemyWidth,g.enemyHeight,120,120,'elite',['haste']);
 e.visualSeed=.32;e.actionPhase='waiting';e.alpha=1;
 const c=document.createElement('canvas');c.width=100;c.height=86;
 const ctx=c.getContext('2d',{willReadFrequently:true});
 const frame=()=>{
     ctx.resetTransform();ctx.fillStyle='#17171e';ctx.fillRect(0,0,c.width,c.height);
     ctx.setTransform(scale,0,0,scale,Math.round(c.width/2-e.pos.x*scale),Math.round(c.height/2-e.pos.y*scale));
     e.draw(ctx);return Array.from(ctx.getImageData(0,0,c.width,c.height).data);
 };
 const read=()=>c.toDataURL();
 const pixels=(a,b)=>{let n=0;for(let i=0;i<a.length;i+=4)if(a[i]!==b[i]||a[i+1]!==b[i+1]||a[i+2]!==b[i+2])n++;return n;};
 const base=frame(),rows=[{id:'bare',url:read()}],summary={};
 let seed=125;Math.random=()=>{seed=(seed*48271)%2147483647;return seed/2147483647;};
 const specs=[
     ['electric','_electrocuteEffect',new fx.ElectrocuteEffect(e)],
     ['wind','_windMarkEffect',new fx.WindMarkEffect(e,5)],
     ['bounce','_bounceArcEffect',new fx.BounceArcEffect(e),v=>v.addArc(e.pos.x+e.width*.35,e.pos.y,0,true)],
     ['scatter','_scatterBurstEffect',new fx.ScatterBurstEffect(e),v=>v.addBurst(e.pos.x+e.width*.35,e.pos.y,true)],
     ['echo','_echoRippleEffect',new fx.EchoRippleEffect(e),v=>v.addRipple(e.pos.x+e.width*.35,e.pos.y,true)]
 ];
 for (const [kind,slot,instance,init] of specs){
     e[slot]=instance;init?.(instance);
     for(let i=0;i<4;i++)instance.update(e.pos,1);
     const delta=pixels(base,frame());if(delta===0)throw Error('lost '+kind+' '+tier);
     rows.push({id:kind,url:read()});
     instance.update(e.pos,160);
     const remaining=pixels(base,frame());
     if(remaining>0)throw Error('stale '+kind+' '+tier+' '+remaining);
     delete e[slot];summary[kind]={pixels:delta,afterExpiry:remaining};
 }
 return {rows,summary};
}"""
if __name__=='__main__':
    logs={}
    with sync_playwright() as pw:
        br=launch_gpu_chrome(pw.chromium, channel='chrome',headless=True)
        for tier in ['high','medium','low']:
            p=br.new_page(viewport={'width':420,'height':760},device_scale_factor=2)
            p.goto('http://127.0.0.1:3002/?art=pixel&nosw',wait_until='domcontentloaded')
            p.wait_for_function('window.game && game.trainingGround && game.enemyWidth>0')
            result=p.evaluate(RUN,tier);p.close();logs[tier]=result['summary']
            image=Image.new('RGB',(600,2*194),'#121118');d=ImageDraw.Draw(image)
            for i,row in enumerate(result['rows']):
                x=i%3*200;y=i//3*194;img=decoded(row['url']);image.paste(img.resize((200,172),Image.Resampling.NEAREST),(x,y))
                d.text((x+4,y+174),row['id'],fill='#e2d9c4')
            image.save(OUT/f'states-{tier}.png')
        br.close()
    (OUT/'state-results.json').write_text(json.dumps(logs,indent=2),encoding='utf8')
    print(logs)
