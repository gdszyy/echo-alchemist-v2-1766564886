async () => {
  const {Enemy}=await import('/src/entities/enemy.js');
  const {Vec2}=await import('/src/utils/math_utils.js');
  const {CONFIG}=await import('/src/config.js');
  const {parseRuneGrid}=await import('/src/rune_system.js');
  const {RUNEWORD_DB}=await import('/src/rune_config.js');
  const originalNow=Date.now;
  window.runBalance=({scenario,seed,build})=>{
    let state=seed>>>0, calls=0;
    Math.random=()=>{calls++;state=(1664525*state+1013904223)>>>0;return state/4294967296;};
    Date.now=()=>1800000000000;
    const g=game;
    g.sys_resetGame();
    g.phase_switchPhase('training');
    g.width=480;g.height=720;g.defeatLineY=600;g.combatGridTopY=80;g.enemyWidth=72;g.enemyHeight=48;
    g.timeScale=1;g.round=({early:3,armored:16,haste:32,boss:21})[scenario];
    g.ownedRelics=[];g.activeRunewordEffects={};g.activeElementResonances={};g.playerShield=0;
    g._roundStartCheckpointReady=false;g._roundStartResolverActive=false;g._roundStartBannerActive=false;
    g.isVisualEffectActive=false;g._chargeUpgradeApplied=true;g._inWallClearTriggered=true;
    g._roundStartRelicHookDelayActive=false;g._roundFirstShotId=null;
    g.perfQualityLevel='low';
    let runeActivation=null;
    if(build.startsWith('word_')){
      const edge=build==='word_focused'?'rune_cryo_1':'rune_bounce_1';
      g.runeGrid=Array(9).fill(null);
      [3,4,5].forEach((index,i)=>g.runeGrid[index]={id:i===1?'rune_pierce_1':edge,level:1});
      g.ui_updateRuneGrid();
      const parsed=parseRuneGrid(g.runeGrid,RUNEWORD_DB);
      runeActivation={grid:structuredClone(g.runeGrid),words:parsed.activatedRunewords.map(w=>({id:w.id,name:w.name,level:w.level})),effects:structuredClone(g.activeRunewordEffects),runeShopCost:116,slots:3};
      if(!g.activeRunewordEffects[build==='word_focused'?'focused_fire':'kinetic_decay'])throw Error('runeword did not activate');
    }
    const upgraded=build.startsWith('upgraded_');
    const special=build.startsWith('word_')?'bounce':upgraded?build.slice(9):build;
    const damageCollected=upgraded?24:6,specialCollected=upgraded?30:6;
    const stats=[...Array(damageCollected).fill('damage'),...Array(specialCollected).fill(special)];
    const recipe=g.calc_compileCollectionToRecipe({type:'white'},stats,false);
    const recipes=Array.from({length:3},()=>structuredClone(recipe));
    g.ammoQueue=structuredClone(recipes);g._lastFiredAmmoSnapshot=structuredClone(recipes);
    const shift=Math.floor(Math.random()*3)*24-24;
    if(scenario==='boss') {
      g.spawn_spawnBoss('glacies',false);
      for(const e of g.enemies){e.pos.y=160;e.dropTargetY=160;e._pendingEntrance=false;e.entranceTimer=0;}
    } else {
      const hp=({early:14,armored:55,haste:100})[scenario];
      for(let r=0;r<2;r++)for(let c=0;c<3;c++){
        const affixes=scenario==='early'?[]:scenario==='armored'?(r===0?['healer','regen']:['shield']):(r===0?['livingArmor']:['haste']);
        const e=new Enemy(150+c*72+shift,220+r*64,58,44,hp,hp,affixes.length?'elite':'normal',affixes);
        e.baseType='square';g.enemies.push(e);
      }
    }
    const originalEnemies=[...g.enemies];
    const snapshot=()=>g.enemies.map(e=>({x:e.pos.x,y:e.pos.y,hp:e.hp,maxHp:e.maxHp,active:e.active,affixes:e.affixes,boss:e.bossType||null,temp:e.temp||0,shield:e.shieldLayers||0}));
    const initial=snapshot();
    let damage=0,hits=0,blocked=0,enemyTurns=0,freezeTurns=0,healing=0,fired=0,ticks=0,shotRows=[],breached=false;
    const damageOriginal=g.combat_recordDamage;
    g.combat_recordDamage=(amount,...args)=>{if(amount>0){damage+=amount;hits++;}return damageOriginal(amount,...args);};
    function tick(){
      // Real phase, projectile collision, damage and enemy update. The training
      // branch prevents campaign generation and automatic reward UI.
      const previousHP=new Map(g.enemies.map(e=>[e,e.hp]));
      g.phase_combat_update(1);ticks++;
      for(const e of g.enemies)healing+=Math.max(0,e.hp-(previousHP.get(e)??e.hp));
      breached ||= originalEnemies.some(e=>e.active&&e.pos.y>g.defeatLineY);
    }
    for(let turn=0;turn<4&&!g.gameOver;turn++){
      g.isEnemyTurn=false;g.enemyWaveActive=false;g.isVisualEffectActive=false;
      g.ammoQueue=structuredClone(recipes);g._roundFirstShotId=null;
      for(let shot=0;shot<3&&!g.gameOver;shot++){
        const targets=g.enemies.filter(e=>e.active).sort((a,b)=>b.pos.y-a.pos.y||Math.abs(a.pos.x-240)-Math.abs(b.pos.x-240));
        if(!targets.length)break;
        const target=targets[0], origin={x:240,y:650};
        const dx=target.pos.x-origin.x,dy=target.pos.y-origin.y,len=Math.hypot(dx,dy);
        const before=damage, ammoBefore=g.ammoQueue.length;
        g.combat_fireNextShot(new Vec2(dx/len*16,dy/len*16),origin);fired++;
        let frame=0;
        do{tick();frame++;}while(frame<2000&&!g.gameOver&&(g.projectiles.length||g.burstQueue.length||g.sonSwordQueue.length||g._continuousLaserFiring));
        shotRows.push({turn:turn+1,shot:shot+1,target:[target.pos.x,target.pos.y],ammoBefore,ammoAfter:g.ammoQueue.length,frames:frame,damage:damage-before});
        if(frame>=2000)throw Error('flight did not settle');
      }
      if(!g.enemies.some(e=>e.active))break;
      const beforeHP=new Map(g.enemies.map(e=>[e,e.hp]));
      g.phase_enemy_startLogic();enemyTurns++;
      for(const e of [...g.enemies])g.phase_enemy_processTurn(e);
      for(const e of g.enemies){if(e.active&&e.isFrozenCurrentTurn)freezeTurns++;}
      for(const e of g.enemies)healing+=Math.max(0,e.hp-(beforeHP.get(e)??e.hp));
      // Resolve real movement and defeat check, without spawning a replacement wave.
      for(let f=0;f<90&&!g.gameOver;f++)tick();
      g.isEnemyTurn=false;g.enemyWaveActive=false;
      if(breached)break;
    }
    const row={scenario,seed,build,budget:{ammo:3,damageCollected,specialCollected,turnCap:4,relics:0},runeActivation,recipe,initial,final:snapshot(),damage:+damage.toFixed(3),hits,healing,enemyTurns,freezeTurns,fired,ticks,kills:originalEnemies.filter(e=>!e.active||e.hp<=0).length,initialCount:originalEnemies.length,breached,gameOver:g.gameOver,playerShield:g.playerShield,randomCalls:calls,shotRows};
    g.combat_recordDamage=damageOriginal;
    Date.now=originalNow;
    return row;
  };
  window.sampleSupply=()=>{
    const rows=[];
    for(const round of [3,16,32])for(const seed of [101,211,307,401,503,601,701,809]){
      let state=seed>>>0;
      Math.random=()=>{state=(1664525*state+1013904223)>>>0;return state/4294967296;};
      const g=game;g.sys_resetGame();g.phase_switchPhase('training');
      g.width=480;g.height=720;g.defeatLineY=600;g.enemyWidth=72;g.enemyHeight=48;g.combatGridTopY=80;
      g.round=round;g._isTutorialRun=false;g.ownedRelics=[];g.difficultyGrowthFactor=1;g.nextRoundHpMultiplier=1;
      g.ammoQueue=Array.from({length:3},()=>g.calc_compileCollectionToRecipe({type:'white'},Array(6).fill('damage'),false));
      g.spawn_spawnEnemyRowAt(100);
      const enemies=g.enemies.map(e=>({type:e.type,base:e.baseType,hp:e.hp,affixes:e.affixes,rewardType:e.rewardType||null}));
      const before=g.runFragments||0;
      for(const e of g.enemies)g.spawn_addScore(1,e);
      rows.push({round,seed,enemies,killAllRowFragments:g.runFragments-before,dropPity:structuredClone(g.dropPity)});
    }
    return {rows,configured:{baseHp:CONFIG.balance.enemyBaseHp,hpPerRound:CONFIG.balance.enemyHpPerRound,hpExponent:CONFIG.balance.hpExponent,firstShop:CONFIG.gameplay.runShopFirstOfferRound,shopInterval:CONFIG.gameplay.runShopOfferInterval,starterShield:CONFIG.gameplay.runShopStarterBoostShield,starterFragments:CONFIG.gameplay.runShopStarterBoostFragments,packPrice:CONFIG.gameplay.runShopMixedMarblePackPrice,resourcePackCompatibilityOnly:CONFIG.gameplay.runResourcePackFragments}};
  };
}
