"""Raster regression for combat projectiles. Run against a served checkout."""
import argparse
import base64
import json
from pathlib import Path

from playwright.sync_api import sync_playwright
from gpu_chrome import launch_gpu_chrome


PROBE = """async () => {
    const {Projectile} = await import('/src/entities/projectile.js');
    const {beginPixelFrame, computePixelLayout} = await import('/src/render/pixel_canvas.js');
    const {render_system: render} = await import('/src/render_system.js');
    const {Vec2} = await import('/src/utils/math_utils.js');
    const {calcCombatLauncherGeometry} = await import('/src/utils/emitter_geometry.js');
    const {LaserBeam, Particle} = await import('/src/effects/particles.js');
    const {spawn_system: spawn} = await import('/src/spawn_system.js');
    const game = window.game = {hasCombatWall:true, pixelArtMode:true, ammoQueue:[]};
    const c = document.createElement('canvas');
    const ctx = c.getContext('2d', {willReadFrequently:true});
    const reports = [], frames = [];
    const recipe = {damage:3, pyro:2};
    function reset() { ctx.resetTransform(); ctx.clearRect(0,0,c.width,c.height); }
    function countNear(x,y,dist) {
        const data = ctx.getImageData(Math.round(x)-dist,Math.round(y)-dist,2*dist+1,2*dist+1).data;
        let count=0;
        for (let i=3;i<data.length;i+=4) if (data[i]) count++;
        return count;
    }
    for (const [w,h,dpr] of [[480,854,1],[390,844,2],[288,640,1]]) {
        const layout=computePixelLayout(w,h,dpr);
        c.width=layout.bufW; c.height=layout.bufH;
        for (const quality of ['high','medium','low']) {
            game.perfQualityLevel=quality;
            for (const [vx,vy] of [[18,0],[-18,0],[0,18],[0,-18],[13,-13],[-13,13],[13,13],[-13,-13]]) {
                const p=new Projectile(w*0.5,h*0.5,{x:vx,y:vy},recipe);
                for (let f=0;f<6;f++) {
                    reset(); beginPixelFrame(ctx,layout);
                    ctx.translate(4.125+f*0.7,-3.33+f*0.4); // camera shake + entity layer translation
                    const m=ctx.getTransform();
                    const start={x:p.pos.x,y:p.pos.y};
                    p.update(w,h,[],()=>{},1);
                    p.draw(ctx);
                    const samples=[];
                    for(const u of [0.12,0.32,0.52,0.72,1]) {
                        const xy = m.transformPoint(new DOMPoint(start.x+(p.pos.x-start.x)*u,start.y+(p.pos.y-start.y)*u));
                        samples.push(countNear(xy.x,xy.y,1)>0);
                    }
                    const mid=m.transformPoint(new DOMPoint((p.pos.x+start.x)/2,(p.pos.y+start.y)/2));
                    const head=m.transformPoint(new DOMPoint(p.pos.x,p.pos.y));
                    const data=ctx.getImageData(0,0,c.width,c.height).data;
                    let stray=0; // all visible pixels must lie near the recent path, never in untransformed world space
                    const oldest=p.trail[0], tail=m.transformPoint(new DOMPoint(oldest.x,oldest.y));
                    const dx=head.x-tail.x,dy=head.y-tail.y, len2=dx*dx+dy*dy;
                    for(let y=0;y<c.height;y++) for(let x=0;x<c.width;x++){
                        if(!data[4*(y*c.width+x)+3]) continue;
                        const t=Math.max(0,Math.min(1,((x-tail.x)*dx+(y-tail.y)*dy)/len2));
                        if(Math.hypot(x-tail.x-t*dx,y-tail.y-t*dy)>p.radius*layout.sx+2) stray++;
                    }
                    reports.push({w,dpr,quality,vx,vy,f,samples,stray});
                    if(w===480 && quality==='high' && vx===13 && vy===-13 && f<4)
                        frames.push({f,head:[head.x,head.y],mid:[mid.x,mid.y],image:c.toDataURL()});
                }
                p.active=false; reset(); p.draw(ctx);
                if(ctx.getImageData(0,0,c.width,c.height).data.some(v=>v)) throw Error('Inactive shot still drew');
            }
        }
    }
    c.width=240;c.height=320;
    // The mounted launcher reads the real art-space canvas and defeat line from its host.
    Object.assign(game,{canvas:c,pixelLayout:{sx:.5,sy:.5,cssPerArtPx:1},defeatLineY:370});
    const muzzle=[];
    const drawGun=(angle,fx) => {
        reset(); ctx.scale(0.5,0.5);
        game._launcherBarrelFireFx=fx;
        render.render_combat_launcherEmitterBase.call(game,ctx,240,410,false,0,0,angle);
        return ctx.getImageData(0,0,c.width,c.height).data;
    };
    for(const angle of [-Math.PI/2,-0.8,-2.23]){
        const dir=new Vec2(Math.cos(angle),Math.sin(angle));
        const m=calcCombatLauncherGeometry(480,490,dir).muzzle;
        const still=drawGun(angle,[]);
        const atMuzzle=countNear(m.x/2,m.y/2,1);
        render.render_queueLauncherBarrelFireEffect.call(game,dir,recipe);
        const queued=game._launcherBarrelFireFx[0];
        const firing=drawGun(angle,[queued]);
        let changed=0;
        for(let i=0;i<still.length;i+=4) if(still[i]!==firing[i] || still[i+3]!==firing[i+3]) changed++;
        queued.born-=1100;
        drawGun(angle,[queued]);
        muzzle.push({angle,atMuzzle,changed,expired:game._launcherBarrelFireFx.length===0});
    }
    const feedback=[];
    for(const quality of ['high','medium','low']) {
        game.perfQualityLevel=quality;
        game.shockwaves=[];
        spawn.spawn_createImpactWave.call(game,160,180,'#dd6c19',{damageRadius:30,maxRadius:40,
            coverageRing:true,impactDirection:new Vec2(-1,0)});
        const wave=game.shockwaves[0];
        wave.radius=wave.maxRadius;
        reset(); ctx.scale(.5,.5); wave.draw(ctx);
        const ring=[[-15,0],[15,0],[0,15],[0,-15]].every(([x,y])=>countNear(80+x,90+y,0));
        const trueRange=countNear(80+19,90,1)===0;
        const direction=wave.directionAngle===Math.PI;
        const beam=new LaserBeam([{x:80,y:80},{x:130,y:100},{x:64,y:150}],4,'#509fec',true);
        reset(); ctx.scale(.5,.5); beam.draw(ctx);
        const beamNodes=[[40,40],[65,50],[32,75],[53,45],[49,63]].every(([x,y])=>countNear(x,y,1));
        beam.startFadeOut(); beam.update(30); reset(); beam.draw(ctx);
        const beamEnded=!ctx.getImageData(0,0,c.width,c.height).data.some(v=>v);
        const modes=['normal','spark','ember','shard','line','wind_slash','venom','mist','smoke'];
        const visible=modes.filter(mode=>{
            const p=new Particle(82,120,'#d29c2a',mode);
            reset(); ctx.setTransform(.5,0,0,.6,2,-3); p.draw(ctx);
            return countNear(43,69,3)>0;
        });
        feedback.push({quality,ring,trueRange,direction,beamNodes,beamEnded,visible:visible.length});
    }
    // Independent affine/turn test: the GL-free pixel renderer accepts one arbitrary CTM.
    game.perfQualityLevel='high';
    const p=new Projectile(150,145,{x:5,y:-8},recipe);
    p.trail=[{x:120,y:147},{x:140,y:155},{x:150,y:145}];
    reset();
    ctx.setTransform(-.67,.12,.07,.70,160,-4);
    const m=ctx.getTransform();
    p.draw(ctx);
    const bend=p.trail.every(q=>{
        const s=m.transformPoint(q);
        return countNear(s.x,s.y,1)>0;
    });
    const gallery=[];
    c.width=64; c.height=52;
    let index=0;
    for(const config of [{pyro:2},{cryo:2},{pierce:3},{type:'flying_sword'},{scatter:3},{explosive:true},{bounce:3}]) {
        reset();
        const shot=new Projectile(40,25,{x:10,y:-5},{damage:5,...config});
        shot.trail=[{x:5,y:42},{x:25,y:32},{x:40,y:25}];
        shot.draw(ctx);
        gallery.push({name:'shape-'+index++,image:c.toDataURL()});
    }
    for(const t of [0,0.3,0.65,1]) {
        reset();
        const wave=game.shockwaves[0];
        wave.x=32; wave.y=26; wave.damageRadius=22; wave.radius=Math.max(1,t*wave.maxRadius);
        wave.alpha=1-t*0.65;
        wave.draw(ctx);
        gallery.push({name:'impact-'+t,image:c.toDataURL()});
    }
    c.width=78; c.height=78; game.ammoQueue=[recipe];
    for(const age of [-1,10,110,340]) {
        reset(); ctx.scale(.5,.5);
        game._launcherBarrelFireFx=[];
        const dir=new Vec2(.52,-.85).norm();
        if(age>=0) {
            render.render_queueLauncherBarrelFireEffect.call(game,dir,recipe);
            game._launcherBarrelFireFx[0].born=performance.now()-age;
        }
        render.render_combat_launcherEmitterBase.call(game,ctx,62,120,age<0,.68,0,Math.atan2(dir.y,dir.x));
        gallery.push({name:'barrel-'+age,image:c.toDataURL()});
    }
    return {reports,frames,muzzle,feedback,bend,gallery};
}"""


def verify_webgl(page, url, library):
    page.route('**/__projectile_gpu*', lambda r: r.fulfill(content_type='text/html',
               body='<div id="game-container" style="width:480px;height:854px"></div>'))
    page.goto(url.rstrip('/') + '/__projectile_gpu?art=bitmap')
    page.add_script_tag(path=str(library.resolve()))
    result = page.evaluate("""async () => {
        const bridge = await import('/src/render/pixi_bridge.js');
        const {Projectile} = await import('/src/entities/projectile.js');
        const g = window.game = {hasCombatWall:true};
        if (!bridge.pixiInit()) throw Error('WebGL failed to initialize');
        const ctx = document.createElement('canvas').getContext('2d');
        const p = new Projectile(180,380,{x:11,y:-8},{damage:3,cryo:2});
        const rows = [];
        for (const quality of ['high','medium','low','high']) {
            g.perfQualityLevel=quality;
            p.update(480,854,[],()=>{},1);
            ctx.setTransform(1,0,0,1,10,-1); // (7,4) parallax + (3,-5) camera shake
            p.draw(ctx,7,4);
            bridge.pixiTick(3,-5);
            const s=p._trailV2Sprites?.at(-1), mid=s?.getGlobalPosition();
            const a=p.trail.at(-2),h=p.pos, glow=p._bulletGlowSprite?.getGlobalPosition();
            rows.push({quality,segments:p._trailV2Sprites?.length || 0,
                anchor:s ? [s.anchor.x,s.anchor.y] : null,
                midError:mid ? Math.hypot(mid.x-(a.x+h.x)/2-10,mid.y-(a.y+h.y)/2+1) : null,
                glowError:glow ? Math.hypot(glow.x-h.x-10,glow.y-h.y+1) : null});
        }
        p.destroy(()=>{}); p.draw(ctx,7,4);
        const released=!p._trailV2Sprites?.length && !p._bulletGlowSprite;
        bridge.pixiDestroy();
        return {webgl:true, rows, released};
    }""")
    assert result['released'] and len(result['rows']) == 4, result
    for row in result['rows']:
        if row['quality'] == 'low':
            assert row['segments'] == 0 and row['glowError'] is None, row
        else:
            assert row['segments'] and row['anchor']==[0.5,0.5] and row['glowError']==row['midError']==0, row
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--url', default='http://127.0.0.1:3002')
    parser.add_argument('--output', type=Path, required=True)
    parser.add_argument('--pixi-js', type=Path, help='Optional local copy of the PixiJS 7.4.2 production build')
    args = parser.parse_args()
    args.output.mkdir(parents=True, exist_ok=True)
    with sync_playwright() as p:
        browser = launch_gpu_chrome(p.chromium)
        page = browser.new_page()
        # Blank same-origin document keeps unrelated scene pixels out of the measurements.
        page.route('**/__projectile_probe', lambda route: route.fulfill(content_type='text/html', body='<html></html>'))
        page.goto(args.url.rstrip('/') + '/__projectile_probe')
        result = page.evaluate(PROBE)
        if args.pixi_js:
            result['webgl'] = verify_webgl(page, args.url, args.pixi_js)
        browser.close()
    for row in result['frames']:
        file = f"frame-{row['f']}.png"
        (args.output / file).write_bytes(base64.b64decode(row.pop('image').split(',')[1]))
        row['file'] = file
    for tile in result.pop('gallery'):
        (args.output / (tile['name']+'.png')).write_bytes(base64.b64decode(tile['image'].split(',')[1]))
    (args.output / 'frames.json').write_text(json.dumps(result, separators=(',', ':')), encoding='utf-8')
    bad = [row for row in result['reports'] if row['stray'] or not all(row['samples'])]
    print(json.dumps({'frames':len(result['reports']), 'bad':len(bad), 'maxStrayPixels':max(r['stray'] for r in result['reports']), 'muzzle':result['muzzle']}))
    assert not bad, bad[:2]
    assert all(m['atMuzzle'] and m['changed'] and m['expired'] for m in result['muzzle']), result['muzzle']
    assert result['bend'] and all(all(v for k,v in f.items() if k != 'quality') and f['visible']==9
                                  for f in result['feedback']), result['feedback']


if __name__ == '__main__':
    main()
