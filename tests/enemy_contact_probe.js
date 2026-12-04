/** Browser fixture for arcade_enemy_contacts.py. Measure against pixels submitted to Canvas by Enemy.draw. */
async ({fixed,quality}) => {
    const {Enemy, Projectile, Vec2} = await import('/src/entities.js');
    const {ENEMY_V2_METADATA} = await import('/src/data/enemy_v2_metadata.js');
    const {buildCombatAimGuides} = await import('/src/game_phase.js');
    const {CollisionSystem} = await import('/src/combat/collision.js');
    const g=window.game, tg=g.trainingGround, host=g.canvas;
    tg.enter(); tg.loadScenario('enemy_shield'); g.perfQualityLevel=quality;
    const {sx,sy}=g.pixelLayout;
    const ids=['ignis','glacies','mikro','devourer','viridis','tesla','chimera','ouroboros'];
    const makeEnemy=(cols,rows,type,aff) => new Enemy(g.width/2,g.height*.55,
        cols*g.enemyWidth,rows*g.enemyHeight,2000,2000,type,aff);
    const cases=[];
    for (const id of ids) cases.push([id,g.spawn_spawnBoss(id,false)]);
    for (const meta of ENEMY_V2_METADATA) {
        const enemy=makeEnemy(meta.cols,meta.rows,'elite',meta.affixes);
        enemy.baseArchetype=meta.baseArchetype; enemy.gridCols=meta.cols; enemy.gridRows=meta.rows;
        g.spawn_applyArchetypeShape(enemy,meta.baseArchetype);
        cases.push([meta.baseArchetype,enemy]);
    }
    cases.push(['residue',makeEnemy(1,1,'normal',[])], ['golem',makeEnemy(1,1,'elite',['jump','shield'])]);
    const results=[], images=[];
    let boardShot;
    for (const [id,e] of cases) {
        g.enemies=[e];
        e.pos=new Vec2(g.width/2,g.height*.55); e.dropTargetY=e.pos.y; e.active=true; e.alpha=1;
        e.entranceTimer=0; e._pendingEntrance=false; e.visualSeed=.32; e.actionPhase='waiting';
        e.hp=e.maxHp=15000;
        // Disable gravitational acceleration only in this straight-line measurement of the furnace.
        if (id==='gravityWell') e.affixes=e.affixes.filter(tag=>tag!=='gravityWell');
        const stage=document.createElement('canvas'); stage.width=host.width; stage.height=host.height;
        const ctx=stage.getContext('2d'); ctx.setTransform(sx,0,0,sy,0,0);
        let stamp;
        const draw=ctx.drawImage;
        ctx.drawImage=function(source,bx,by,...args) {
            // Boss entrance may paint a crushed enemy snapshot first, stretched from its previous slot.
            if (!stamp && args.length===0 && source.width===Math.max(8,Math.round((e.width-2)*sx))) stamp={source,bx,by};
            return draw.call(this,source,bx,by,...args);
        };
        e.draw(ctx);
        if (!stamp) throw Error('No material plate submitted for '+id);
        const {source,bx,by}=stamp, w=source.width,h=source.height;
        const rgba=source.getContext('2d').getImageData(0,0,w,h).data;
        const boxes=[];
        for (let y=0;y<h;y++) for(let x=0;x<w;x++) {
            if (rgba[(y*w+x)*4+3]>=128) boxes.push([(bx+x)/sx,(by+y)/sy,(bx+x+1)/sx,(by+y+1)/sy]);
        }
        if (!boxes.length) throw Error('Empty material plate for '+id);
        const actualContacts=[];
        function shoot(label,start,dir,length) {
            const recipe={type:'normal',damage:2,bounce:0,pierce:0};
            const shot=new Projectile(start.x,start.y,dir.mult(14),recipe,false);
            const horizontal=dir.x===1;
            // Independent axis-ray first contact with the union of all opaque source-pixel rectangles.
            function firstMaterialContact(radius) {
                let first=null;
                for(const [l,t,r,b] of boxes) {
                    const gap=horizontal ? Math.max(t-start.y,0,start.y-b) : Math.max(l-start.x,0,start.x-r);
                    if (gap>radius) continue;
                    const cap=Math.sqrt(radius**2-gap**2);
                    const near=horizontal?l-cap-start.x:start.y-b-cap;
                    const far=horizontal?r+cap-start.x:start.y-t+cap;
                    if (far<0 || near>length) continue;
                    const dist=Math.max(0,near);
                    if (first===null || dist<first) first=dist;
                }
                return first;
            }
            const expected=firstMaterialContact(shot.radius);
            let actual=null, hpBefore=e.hp;
            const onHit=shot.onHit;
            shot.onHit=function(target,enemies) {
                actual=horizontal?this.pos.x-start.x:start.y-this.pos.y;
                return onHit.call(this,target,enemies);
            };
            let travelled=0;
            while (shot.active && actual===null && travelled<length) {
                const step=Math.min(14,length-travelled);
                shot.update(g.width,g.height,[e],()=>{},step/14); travelled+=step;
            }
            function previewContact(ammo) {
                if (!fixed) return null;
                const main=buildCombatAimGuides(g,start,dir,ammo)[0].guide;
                if (!main.enemyBouncePoints.includes(main.points[1])) return null;
                const travel=main.points[1].dist(start);
                return travel<=length ? travel : null;
            }
            const guide=previewContact(recipe);
            const beamRecipe={damage:2,laser:1,isLaser:true,bounce:0,pierce:0};
            const beamExpected=firstMaterialContact(3.5), beamGuide=previewContact(beamRecipe);
            let beamHit=false;
            const laserGame={enemies:[e], spawn_createParticle(){}, combatRandom:()=>1,
                combat_damageEnemy(target){beamHit=target===e;}};
            CollisionSystem.combat_laser_processPenetration.call(laserGame,start,start.add(dir.mult(length)),
                beamRecipe);
            actualContacts.push({label,expected,actual,guide,hpBefore,hpAfter:e.hp,
                beamExpected,beamGuide,beamHit,x:start.x,y:start.y,horizontal,radius:shot.radius});
        }
        const up=new Vec2(0,-1),right=new Vec2(1,0);
        const yBottom=(by+h)/sy+17;
        for (const u of [-.09,.03,.15,.28,.5,.72,.85,.97,1.09]) {
            shoot('up '+u,new Vec2((bx+w*u)/sx,yBottom),up,h/sy+32);
        }
        for (const v of [.22,.5,.84]) {
            shoot('right '+v,new Vec2(bx/sx-17,(by+h*v)/sy),right,w/sx+32);
        }
        if (id==='ouroboros') shoot('from ring hole',new Vec2((bx+w*.5)/sx,(by+h*.5)/sy),right,w/sx*.5);
        results.push({id,w,h,rows:actualContacts});
        if (['tesla','ignis','ouroboros','carrier'].includes(id)) {
            const example=actualContacts.find(row=>row.label===(id==='ouroboros'?'from ring hole':id==='tesla'?'up 0.28':'up 0.5'));
            ctx.save(); ctx.resetTransform(); ctx.fillStyle='#15141d'; ctx.fillRect(0,0,stage.width,stage.height);
            draw.call(ctx,source,bx,by);
            function stroke(distance,color) {
                if (distance===null) return;
                const x=(example.x+(example.horizontal?distance:0))*sx;
                const y=(example.y-(example.horizontal?0:distance))*sy;
                ctx.strokeStyle=color;ctx.lineWidth=1;ctx.beginPath();ctx.arc(x,y,example.radius*sx,0,Math.PI*2);ctx.stroke();
            }
            ctx.strokeStyle='#6d7385';ctx.beginPath();ctx.moveTo(example.x*sx,example.y*sy);
            const travel=example.actual??example.expected??24;
            ctx.lineTo((example.x+(example.horizontal?travel:0))*sx,(example.y-(example.horizontal?0:travel))*sy);ctx.stroke();
            stroke(example.expected,'#65e8d1');stroke(example.actual,'#fbd577');ctx.restore();
            const crop=document.createElement('canvas');crop.width=w+34;crop.height=h+38;
            crop.getContext('2d').drawImage(stage,bx-17,by-16,crop.width,crop.height,0,0,crop.width,crop.height);
            images.push({id,url:crop.toDataURL()});
        }
        if (id==='tesla') {
            // Let the live arena render the placed Boss and fire an actual launcher shot before capturing it.
            tg.loadScenario('enemy_shield');
            const live=g.spawn_spawnBoss('tesla',false);
            g.enemies=[live]; live.alpha=1; live.active=true; live.entranceTimer=0; live._pendingEntrance=false;
            live.pos=new Vec2(g.width/2,g.height*.44); live.dropTargetY=live.pos.y;
            live.hp=live.maxHp=240; live.actionPhase='waiting';
            for(let i=0;i<12;i++) await new Promise(r=>requestAnimationFrame(r));
            const {calcCombatLauncherGeometryToTarget}=await import('/src/utils/emitter_geometry.js');
            tg.bulletConfig={...tg.bulletConfig,type:'normal',damage:2,laser:0,isLaser:false,bounce:0,pierce:0};
            const aim=new Vec2(live.pos.x-live.width*.24,live.pos.y);
            tg.fireBullet();g.pendingFireVelocity=calcCombatLauncherGeometryToTarget(g.width,g.height,aim).aimDir.mult(15);
            let flight=0, last, hit=false;
            const hp=live.hp;
            for (let i=0;i<180;i++) {
                await new Promise(r=>requestAnimationFrame(r));
                if (g.projectiles.length) { flight++; last=host.toDataURL(); }
                if(live.hp<hp) {hit=true;break;}
            }
            if (!flight || !last || (fixed && !hit)) throw Error('Launcher failed to reach the visible Tesla edge');
            boardShot={flight,hit,url:last};
        }
    }
    return {results,images,boardShot,sx,sy,quality};
}
