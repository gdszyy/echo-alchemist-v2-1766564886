"""Record real first-round flight from the main canvas after normal player input."""
import argparse
import base64
import json
from pathlib import Path

from playwright.sync_api import sync_playwright
from gpu_chrome import launch_gpu_chrome

READ_FLIGHT = """async () => {
    const {ammoRamp} = await import('/src/pixel/launcher_render.js');
    const {RAMPS} = await import('/src/pixel/palette.js');
    const c = document.querySelector('#gameCanvas'), ctx=c.getContext('2d');
    const frames=[], shots=[];
    const start=performance.now();
    return new Promise(resolve=>{
        let prev=null;
        const tick = () => {
            const p=game.projectiles.find(p=>p.active);
            if(p && p.trail.length>=2) {
                const h=p.pos, previous=p.trail[p.trail.length-2];
                if(!prev || h.x!==prev.x || h.y!==prev.y) {
                    const layout=game.pixelLayout;
                    const tilt=game.boardTilt.current;
                    const xy = pt=>[Math.round((pt.x-15*tilt.x)*layout.sx),Math.round((pt.y-10*tilt.y)*layout.sy)];
                    const [x,y]=xy(h), [a,b]=xy(previous);
                    const R=RAMPS[ammoRamp(p.config)];
                    const colors=new Set(R.map(hex=>parseInt(hex.slice(1),16)));
                    function hitsAt(px,py){
                        const data=ctx.getImageData(px-2,py-2,5,5).data; let count=0;
                        for(let i=0;i<data.length;i+=4)
                            if(colors.has(data[i]*65536+data[i+1]*256+data[i+2])) count++;
                        return count;
                    }
                    frames.push({x,y,a,b,quality:game.perfQualityLevel,
                                 head:hitsAt(x,y),tail:hitsAt(a,b),muzzleFx:game._launcherBarrelFireFx?.length || 0});
                    if(frames.length<=6) {
                        const crop=document.createElement('canvas');crop.width=56;crop.height=56;
                        crop.getContext('2d').drawImage(c,x-28,y-28,56,56,0,0,56,56);
                        shots.push(crop.toDataURL().split(',')[1]);
                    }
                    prev={x:h.x,y:h.y};
                }
            }
            if(frames.length>=8 || performance.now()-start>24000) resolve({frames,shots,pixi:game._pixiReady});
            else requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
    });
}"""


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--url', default='http://127.0.0.1:3002')
    parser.add_argument('--output', type=Path, required=True)
    args = parser.parse_args()
    args.output.mkdir(parents=True, exist_ok=True)
    with sync_playwright() as p:
        browser = launch_gpu_chrome(p.chromium)
        page = browser.new_page(viewport={'width': 1366, 'height': 900}, ignore_https_errors=True)
        page.goto(args.url, wait_until='domcontentloaded', timeout=90000)
        page.wait_for_function('()=>window.game?.phase==="meta"')
        page.locator('#tutorial-skip-btn').click()
        page.locator('[onclick*="meta_startRun"]').first.click()
        relic = page.locator('#relic-container .relic-card').first
        relic.wait_for()
        if page.locator('#tutorial-skip-btn').is_visible():
            page.locator('#tutorial-skip-btn').click()
        relic.click()
        page.wait_for_function('()=>game.phase==="gathering"')
        box = page.locator('#gameCanvas').bounding_box()
        def point(fx, fy):
            return (box['x']+box['width']*fx, box['y']+box['height']*fy)
        page.wait_for_function('''()=>game.workshopState?.active
            && ['choice','ready'].includes(game.workshopState.status)''')
        grind = page.locator('#workshop-hud [data-workshop-action="grind"]')
        if grind.is_visible():
            grind.click()
        page.mouse.click(*point(.48,.32))
        page.wait_for_function('''()=>game.workshopState?.status==="ready"
            && Number.isFinite(game.workshopState.launchX)''')
        page.locator('#workshop-hud [data-workshop-action="launch"]').click()
        page.wait_for_function('()=>game.workshopState?.status==="settled"',timeout=70000)
        assert page.evaluate('()=>game.phase') == 'gathering'
        results = page.locator('#workshop-hud .workshop-results .workshop-result')
        results.first.wait_for(state='visible')
        assert results.count() == page.evaluate('()=>game.ammoQueue.length')
        page.locator('#workshop-hud [data-workshop-action="emplace"]').click()
        page.wait_for_function('()=>game.phase==="combat" && game.ammoQueue.length>0',timeout=70000)
        page.wait_for_function("""async()=> (await import('/src/combat/ammo_magazine.js')).canAimCombatShot(game)""",timeout=35000)
        box = page.locator('#gameCanvas').bounding_box()
        # Start the read-only observer before the actual drag; retain its Promise handle.
        probe = page.evaluate_handle('()=>({p:('+READ_FLIGHT+')()})')
        page.mouse.move(*point(.50,.67)); page.mouse.down()
        page.mouse.move(*point(.35,.25), steps=6); page.mouse.up()
        result = probe.evaluate('v=>v.p')
        result['endState'] = page.evaluate("""()=>({phase:game.phase,queue:game.ammoQueue.map(q=>q.type),
            shooting:game.isChargingShot,enemyTurn:game.isEnemyTurn,shots:game.projectiles.length})""")
        for index, encoded in enumerate(result.pop('shots')):
            (args.output/f'live-{index}.png').write_bytes(base64.b64decode(encoded))
        page.screenshot(path=args.output/'live-board.png')
        browser.close()
    (args.output/'live.json').write_text(json.dumps(result, indent=2), encoding='utf-8')
    print(json.dumps(result))
    assert len(result['frames'])>=4 and not result['pixi'], result
    assert all(row['head'] and row['tail'] for row in result['frames']), result


if __name__ == '__main__':
    main()
