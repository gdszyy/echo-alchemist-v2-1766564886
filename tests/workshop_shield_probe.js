// Executed by Playwright in the loaded game. Only setup is fixed. Combat, clocks and Enemy.draw run normally.
async ({tier, shapes}) => {
    const {Enemy} = await import('/src/entities/enemy.js');
    const g = window.game;
    g.perfQualityLevel = tier;
    const cellW = g.enemyWidth, cellH = g.enemyHeight;
    const fixture = (affixes) => {
        const e = new Enemy(160, 150, cellW, cellH, 150, 150, 'elite', [...affixes]);
        e.visualSeed = .32;
        e.actionPhase = 'idle';
        e.justSpawned = false;
        e.alpha = 1;
        return e;
    };
    const source = (e, dx, dy, config = {}) => ({
        pos: {x:e.pos.x+dx, y:e.pos.y+dy}, vel:{x:-dx/10,y:-dy/10}, config
    });
    const nativeScale = document.querySelector('#gameCanvas').width/g.width;
    function paint(e) {
        const cv = document.createElement('canvas');
        cv.width = Math.ceil(Math.max(cellW*2.45,e.width*1.6)*nativeScale/2)*2;
        cv.height = Math.ceil(Math.max(cellH*2.45,e.height*1.6)*nativeScale/2)*2;
        const c = cv.getContext('2d', {willReadFrequently:true});
        c.fillStyle = '#11141b'; c.fillRect(0,0,cv.width,cv.height);
        c.setTransform(nativeScale,0,0,nativeScale,cv.width/2-e.pos.x*nativeScale,cv.height/2-e.pos.y*nativeScale);
        e.draw(c);
        return cv;
    }
    // Render an adjacent control of the same body, charges, HP and timers, suppressing only the hit record.
    // Keep changed pixels that agree in two bracketing renders, rejecting any independently animated pixels.
    function sample(e, frame) {
        const now = performance.now();
        Object.defineProperty(performance,'now',{value:()=>now,configurable:true});
        try {
            const a=paint(e), impact=e._defenseImpactFx;
            e._defenseImpactFx={};
            let b;
            try { b=paint(e); } finally { e._defenseImpactFx=impact; }
            const c=paint(e), w=a.width, h=a.height;
            const rgb = x=>x.getContext('2d').getImageData(0,0,w,h).data;
            const aa=rgb(a),bb=rgb(b),cc=rgb(c);
            let pix=0,sumX=0,sumY=0,right=0,left=0,visibleRight=0;
            for(let i=0;i<w*h;i++){
                const j=i*4;
                if(Math.max(Math.abs(aa[j]-aa[0]),Math.abs(aa[j+1]-aa[1]),Math.abs(aa[j+2]-aa[2]))>13)
                    visibleRight=Math.max(visibleRight,i%w);
                if(aa[j]!==cc[j]||aa[j+1]!==cc[j+1]||aa[j+2]!==cc[j+2])continue;
                if(Math.abs(aa[j]-bb[j])+Math.abs(aa[j+1]-bb[j+1])+Math.abs(aa[j+2]-bb[j+2])<12)continue;
                const x=i%w+.5-w/2,y=Math.floor(i/w)+.5-h/2;
                pix++;sumX+=x;sumY+=y;if(x>=0)right++;else left++;
            }
            return {frame,hp:e.hp,layers:e.shieldCharges,hitClock:e.shieldHitTimer,breakClock:e._shieldBreakTimer,
                pix,dx:pix?sumX/pix:0,dy:pix?sumY/pix:0,right,left,w,h,visibleRight,url:a.toDataURL()};
        } finally { delete performance.now; }
    }
    async function warm(e) {
        paint(e); // Warm any browser-decoded material for the real impact.
        await new Promise(resolve=>setTimeout(resolve,100));
    }
    const series=fixture(['shield']);
    series.shieldCharges=2;
    const frames=[], impacts=[], playback=[];
    for(let f=0;f<=88;f++){
        if(f===9||f===45){
            const result=series.takeDamage(40,source(series,80,10));
            impacts.push({frame:f,hp:series.hp,layers:series.shieldCharges,blocked:result.blockedDamage,
                by:result.blockedBy,duration:series._defenseImpactFx?.shield?.duration});
            await warm(series);
        }
        if([2,14,20,34,35,50,58,66,73,86].includes(f))frames.push(sample(series,f));
        if(tier==='high' && f%2===0)playback.push(paint(series).toDataURL());
        series.update(1,g);
    }
    const contacts=[];
    async function hit(e, label, src, amount, expected) {
        const before=e.hp;
        const r=e.takeDamage(amount,src),fx=e._defenseImpactFx?.[expected];
        await warm(e);
        for(let k=0;k<4;k++)e.update(1,g);
        const rendered=sample(e,4);
        contacts.push({label,expected,before,after:e.hp,blocked:r.blockedDamage,by:r.blockedBy,
            mode:fx?.mode??null,angle:fx?.sideAngle??null,breaking:fx?.break??null,duration:fx?.duration??0,
            shape:e.baseArchetype||e.type,
            footprint:e.footprintMask||null,
            shapeCollision:e.collisionShape||null,worldWidth:e.width,worldHeight:e.height, ...rendered});
    }
    for(const [name,dx,dy] of [['left',-80,10],['right',80,10],['diagonal',60,60],['back',10,-80],['front',0,0]]){
        const e=fixture(['shield']); e.shieldCharges=2;
        await hit(e,name,dx||dy?source(e,dx,dy):null,40,'shield');
    }
    const kinds=[
        ['shield',['shield'],{shieldCharges:2},40,{}],
        ['phaseShield',['phaseShield','shield'],{shieldCharges:1},40,{}],
        ['radiantAegis',['radiantAegis'],{radiantAegis:90,radiantAegisMax:90},18,{}],
        ['ward',['deflectionWard'],{wardBarrier:90},18,{pierce:1}],
        ['energyArmor',['energyArmor'],{energyArmorShield:90},18,{}],
        ['livingArmor',['livingArmor'],{livingArmorHp:90,livingArmorMax:90},18,{}],
        ['lowDamageImmune',['lowDamageImmune'],{},2,{}]
    ];
    for(const [kind,attrs,stats,amount,config] of kinds){
        const e=Object.assign(fixture(attrs),stats);
        await hit(e,'material-'+kind,source(e,80,10,config),amount,kind);
    }
    for(const [kind,attrs,stats,amount,config] of [
        ['shield',['shield'],{shieldCharges:1},40,{}],
        ['phaseShield',['phaseShield','shield'],{shieldCharges:1},40,{}],
        ['radiantAegis',['radiantAegis'],{radiantAegis:18,radiantAegisMax:18},18,{}],
        ['ward',['deflectionWard'],{wardBarrier:18},18,{pierce:1}],
        ['livingArmor',['livingArmor'],{livingArmorHp:18,livingArmorMax:18},18,{}]
    ]){
        const e=Object.assign(fixture(attrs),stats);
        // The phase affix doubles the initial one-layer setup on first contact. Consume that first layer normally.
        if(kind==='phaseShield')e.takeDamage(amount,source(e,80,10,config));
        await hit(e,'break-'+kind,source(e,80,10,config),amount,kind);
    }
    for(const [id,cols,rows] of shapes){
        g.spawn_spawnWavePresetSlot({slot:{archetype:id,affixes:['shield']},startCol:1,cols,rows,
            centerX:160,centerY:150,widthPx:cellW*cols,heightPx:cellH*rows},150,cellW);
        const e=g.enemies.at(-1);
        if(e.baseArchetype!==id||!e.affixes.includes('shield'))throw Error('Invalid spawn '+id);
        e.shieldCharges=2;
        e.justSpawned=false;e.alpha=1;
        await hit(e,'shape-'+id,source(e,70,40),40,'shield');
    }
    return {tier,nativeScale,cellW,cellH,frames,impacts,contacts,playback};
}
