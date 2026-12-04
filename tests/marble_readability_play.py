"""Compare the chambered recipe with live projectiles against the same stationary enemy."""
import argparse
import base64
import json
from pathlib import Path

from playwright.sync_api import sync_playwright
from combat_magazine_play import read_storage
from gpu_chrome import launch_gpu_chrome


PROBE = """async () => {
    const {Enemy} = await import('/src/entities/enemy.js');
    const {Vec2} = await import('/src/utils/math_utils.js');
    const {readEmplacement} = await import('/src/combat/emplacement_load.js');
    const {getAmmoTokenCanvas} = await import('/src/pixel/ammo_token.js');
    const {LaserBeam} = await import('/src/effects/particles.js');
    const g = window.game;
    const target = new Enemy(g.width/2, g.height*.46, 44,44,5000);
    const near = new Enemy(target.pos.x+47, target.pos.y,24,24,5000);
    const origin = {x:target.pos.x, y:target.pos.y+160};
    g.hasCombatWall = true;
    g.ownedRelics = [];
    g.activeRunewordEffects = {};
    g.activeElementResonances = {};
    g.chaosPactDamageMult = 1;
    g.flatDamageBonus = 2;
    const examples = [
        ['plain',{}], ['ice1',{cryo:1}], ['ice3',{cryo:3}], ['ice6',{cryo:6}],
        ['pierce',{pierce:2,multicast:1}], ['shell',{explosive:true}], ['beam',{isLaser:true,laser:6}]
    ];
    const rows = [];
    for (const quality of ['high','medium','low']) {
        for (const [name, attributes] of examples) {
            g.perfQualityLevel = quality;
            Object.assign(target,{hp:5000,active:true,temp:0,shieldCharges:0,hitTimer:0});
            Object.assign(near,{hp:5000,active:true,temp:0,shieldCharges:0,hitTimer:0});
            g.enemies=[target,near];
            g.projectiles=[]; g.burstQueue=[]; g.particles=[]; g.shockwaves=[];
            g.ammoQueue=[{damage:6,...attributes}];
            const shot=readEmplacement(g).current;
            const row={quality,name,damage:shot.power,hits:shot.maxHits,burst:shot.count,hitLabel:shot.hitLabel,
                entries:shot.entries.map(e=>[e.key,e.value]),tier:shot.appearance.tier,direct:0,liveHits:[],shapePixels:0};
            const token=getAmmoTokenCanvas(shot.projectile);
            const tokenData=token.getContext('2d').getImageData(0,0,token.width,token.height).data;
            row.tokenPixels=Array.from(tokenData).filter((v,i)=>i%4===3 && v).length;
            const output=document.createElement('canvas');
            output.width=86; output.height=60;
            const paint=output.getContext('2d',{willReadFrequently:true});
            const velocity=new Vec2(0,-15);
            g.combat_fireNextShot(velocity,origin);
            const scheduled=g.burstQueue.splice(0);
            row.scheduled=scheduled.map(s=>s.recipe.damage);
            const take=target.takeDamage;
            target.takeDamage=function(...args){row.direct++; return take.apply(this,args);};
            for (let frame=0; frame<600; frame++) {
                for (const s of scheduled.filter(s=>s.delay===frame))
                    g.spawn_spawnBullet(origin.x,origin.y,s.vel,s.recipe,s.shotId,s.isLast);
                for (const p of g.projectiles) if (p.active)
                    p.update(g.width,g.height,g.enemies,()=>{},1);
                g.projectiles=g.projectiles.filter(p=>p.active);
                if (frame < 2 && g.projectiles.length) {
                    const inAir=readEmplacement(g).live;
                    if (inAir) row.liveHits.push(inAir.hitsLeft);
                }
                if (frame===4 && g.projectiles.length) {
                    const p=g.projectiles[0];
                    paint.setTransform(1,0,0,1,43-p.pos.x,18-p.pos.y);
                    p.draw(paint);
                }
                if (name==='beam' && frame===0) {
                    const beam=g.particles.find(p=>p instanceof LaserBeam);
                    if (!beam) throw Error('A real beam did not reach the particle renderer');
                    paint.setTransform(1,0,0,1,43-origin.x,50-origin.y);
                    beam.draw(paint);
                    const line=paint.getImageData(0,25,86,1).data;
                    row.beamPixels=Array.from({length:86},(_,i)=>i).filter(i=>line[i*4+3]);
                    row.beamWidth=beam.initialWidth;
                }
                if (!g.projectiles.length && frame>=scheduled.at(-1).delay) break;
            }
            target.takeDamage=take;
            row.targetDamage=5000-target.hp;
            row.nearDamage=5000-near.hp;
            row.shapePixels=Array.from(paint.getImageData(0,0,86,60).data).filter((v,i)=>i%4===3 && v).length;
            if (quality==='high') {row.token=token.toDataURL(); row.flight=output.toDataURL();}
            rows.push(row);
        }
    }
    return rows;
}"""


def run(browser, url, output, attach=None):
    output.mkdir(parents=True, exist_ok=True)
    fixture = Path(__file__).parent / 'fixtures/magazine-legacy-v2.json.gz'
    context = browser.new_context(viewport={'width':390,'height':844}, service_workers='block',
                                  storage_state=read_storage(fixture, url))
    if attach:
        attach(context)
    page = context.new_page()
    errors = []
    page.on('pageerror', lambda err: errors.append(str(err)))
    page.goto(url, wait_until='domcontentloaded')
    page.locator('#meta-continue-btn').click()
    page.wait_for_function('game.phase==="combat" && !game._roundStartBannerActive')
    page.locator('[data-hotspot="chamber"]').click()
    inspection = page.locator('#emplacement-inspection')
    text = inspection.inner_text()
    assert '出膛伤害' in text and '主弹最多' in text and '层' in text, text
    size=inspection.locator('.load-token').first.bounding_box()
    assert size and size['width']==size['height']==25, size
    page.screenshot(path=output/'chamber.png')
    page.keyboard.press('Escape')
    page.evaluate("""async()=>{
        const {Enemy}=await import('/src/entities/enemy.js');
        const {readEmplacement}=await import('/src/combat/emplacement_load.js');
        const e=new Enemy(game.width*.5,game.height*.46,44,44,120);
        game.enemies=[e]; game.ownedRelics=[]; game.activeRunewordEffects={};
        game.activeElementResonances={}; game.flatDamageBonus=2;
        game.ammoQueue=[{damage:6,cryo:3},{damage:4,explosive:true}];
        const before=readEmplacement(game).current;
        const aim=window.ammoAim={readout:before.power,hpBefore:e.hp,live:null,hpAfter:null};
        const trace=()=>{
            const live=readEmplacement(game).live;
            if (live) aim.live={power:live.power,hits:live.hitsLeft};
            if(e.hp<aim.hpBefore) aim.hpAfter=e.hp;
            else requestAnimationFrame(trace);
        };
        requestAnimationFrame(trace);
    }""")
    box=page.locator('#gameCanvas').bounding_box()
    x=box['x']+box['width']/2
    page.mouse.move(x,box['y']+box['height']*.65)
    page.mouse.down()
    page.mouse.move(x,box['y']+box['height']*.28,steps=5)
    page.mouse.up()
    page.wait_for_function('ammoAim.hpAfter !== null',timeout=18000)
    pointer=page.evaluate('ammoAim')
    assert pointer['live']=={'power':8,'hits':1} and pointer['readout']==8, pointer
    rows = page.evaluate(PROBE)
    for row in rows:
        for key in ('token', 'flight'):
            if key in row:
                image = row.pop(key).split(',')[1]
                (output/f"{row['name']}-{key}.png").write_bytes(base64.b64decode(image))
    (output/'readings.json').write_text(json.dumps({'inspection':text,'pointer':pointer,'rows':rows,'errors':errors},
        indent=2,ensure_ascii=False),encoding='utf8')
    for row in rows:
        assert row['shapePixels'] > 0 and row['damage'] == 8 and row['targetDamage'] > 0, row
        assert len(row['scheduled']) == row['burst'] and set(row['scheduled']) == {8}, row
        if row['name'] == 'beam':
            pixels=row['beamPixels']
            assert len(pixels)<row['beamWidth']/2 and max(pixels)-min(pixels)>=row['beamWidth']-2, row
            assert row['direct']==1 and row['hits'] is None and '沿途' in row['hitLabel'], row
        else:
            assert row['liveHits'] and row['liveHits'][0]==row['hits'], row
            assert row['direct'] == row['hits']*row['burst'], row
        assert (row['nearDamage'] > 0) == (row['name']=='shell'), row
    assert len(rows)==21 and not errors, errors
    for quality in ('high','medium','low'):
        ice=[r for r in rows if r['quality']==quality and r['name'].startswith('ice')]
        for metric in ('tokenPixels','shapePixels'):
            sizes=[r[metric] for r in ice]
            assert sizes[1]>1.1*sizes[0] and sizes[2]>1.1*sizes[1], (quality,metric,sizes)
    context.close()
    return rows


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--url',default='http://localhost:3002')
    parser.add_argument('--output',type=Path,required=True)
    args=parser.parse_args()
    with sync_playwright() as playwright:
        browser=launch_gpu_chrome(playwright.chromium)
        rows=run(browser,args.url,args.output)
        browser.close()
    print(f'{len(rows)} chamber / flight / direct damage comparisons passed.')
