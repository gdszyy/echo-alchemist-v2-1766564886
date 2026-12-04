/** Install read-only observers on the actual combat canvas and the incoming projectile. */
async ({quality}) => {
    const g=window.game;
    const {Projectile, Vec2}=await import('/src/entities.js');
    const {RAMPS}=await import('/src/pixel/palette.js');
    const {canAimCombatShot}=await import('/src/combat/ammo_magazine.js');
    g.sys_setPerfQuality(quality);
    const enemy=g.spawn_spawnBoss('tesla',false);
    enemy._pendingEntrance=false;
    enemy.entranceTimer=0;
    enemy.pos=new Vec2(g.width/2,g.height*.44);
    enemy.dropTargetY=enemy.pos.y;
    enemy.alpha=1;
    enemy.hp=enemy.maxHp=240;
    enemy.isFrozenCurrentTurn=true; // Keep the collider on one real idle plate throughout its flight.
    g.enemies=[enemy];
    g.ammoQueue=[{type:'normal',damage:2,bounce:0,pierce:0}];
    g.ui_updateAmmoUI();
    for (let frame=0;frame<10;frame++) await new Promise(resolve=>requestAnimationFrame(resolve));
    if (!canAimCombatShot(g)) throw Error('Restored battle failed to accept aiming input');
    const ctx=g.ctx, dots=[], gold=[];
    const stamp=ctx.fillRect, clear=g.render_clearCanvas, node=g.render_combat_aimGuideNode, onHit=Projectile.prototype.onHit;
    let origin, contact, impact;
    g.render_clearCanvas=function(...args) {
        if (g.isDragging) {
            origin=null;
            contact=null;
            dots.length=0;
            gold.length=0;
        }
        return clear.apply(this,args);
    };
    g.render_combat_aimGuideNode=function(context,x,y,kind,...args) {
        if (g.isDragging) {
            const m=context.getTransform();
            const point={x,y,bx:Math.round(m.a*x+m.c*y+m.e),by:Math.round(m.b*x+m.d*y+m.f),
                projection:[m.a,m.b,m.c,m.d,m.e,m.f]};
            if (kind==='origin') origin=point;
            else if (kind==='enemy' && !contact) contact=point;
        }
        return node.call(this,context,x,y,kind,...args);
    };
    ctx.fillRect=function(x,y,w,h) {
        if (g.isDragging && this.fillStyle===RAMPS.slate[7] && w===1 && h===1) dots.push({x,y});
        if (g.isDragging && this.fillStyle==='#f8e34a' && w===3 && h===3) gold.push({x:x+1,y:y+1});
        return stamp.call(this,x,y,w,h);
    };
    Projectile.prototype.onHit=function(target,...args) {
        if (target===enemy && !impact) impact={x:this.pos.x,y:this.pos.y,radius:this.radius,hpBefore:enemy.hp,
            velocity:{x:this.vel.x,y:this.vel.y},enemy:{x:enemy.pos.x,y:enemy.pos.y}};
        return onHit.call(this,target,...args);
    };
    const rect=g.canvas.getBoundingClientRect();
    function client(pt) {
        return {x:rect.left+pt.x*rect.width/g.width,y:rect.top+pt.y*rect.height/g.height};
    }
    window.contactAimProbe={
        ready:()=>Boolean(contact && origin && dots.length && gold.length),
        hit:()=>Boolean(impact),
        status:()=>({phase:g.phase,dragging:g.isDragging,last:g.lastMousePos,
            nodes:[origin,contact],dots:dots.length,gold:gold.length,rect:rect.toJSON(),paused:g.isPaused,
            drawer:g.ui.isOpen,target:g._activeInputType}),
        aim() {
            const dx=contact.bx-origin.bx,dy=contact.by-origin.by,distSq=dx*dx+dy*dy;
            const samples=new Map();
            for (const p of dots) {
                const ax=p.x-origin.bx,ay=p.y-origin.by,t=(ax*dx+ay*dy)/distSq;
                if (t <=0 || t >=1 || Math.abs(ax*dy-ay*dx)>1.5*Math.sqrt(distSq)) continue;
                samples.set(p.x+','+p.y,Math.sqrt((p.x-contact.bx)**2+(p.y-contact.by)**2));
            }
            return {origin,contact,dots:samples.size,nearestDot:Math.min(...samples.values()),
                pointer:{x:g.lastMousePos.x,y:g.lastMousePos.y},enemy:{x:enemy.pos.x,y:enemy.pos.y},
                paintedContact:gold.some(p=>p.x===contact.bx && p.y===contact.by),
                contactRgba:[...ctx.getImageData(contact.bx,contact.by,1,1).data],
                dragging:g.isDragging,canvas:g.canvas.toDataURL()};
        },
        result() {
            return {impact,hpAfter:enemy.hp,quality:g.perfQualityLevel};
        }
    };
    return {start:client({x:g.width*.43,y:g.height*.72}),
        aim:client({x:enemy.pos.x-enemy.width*.24,y:enemy.pos.y})};
}
