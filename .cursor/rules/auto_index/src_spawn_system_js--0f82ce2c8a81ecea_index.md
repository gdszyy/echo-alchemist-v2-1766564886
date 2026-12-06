# src/spawn_system.js 函数索引

> code-indexer 2.3.0 | 总行数: 3999 | 函数数: 73 | 语言: javascript
> Source SHA256: `3dd34168d745d62893972def89a57cbf917b9de8faf3d3cf4e830b6449dc35a1`
> **本文件由 code-indexer 脚本自动生成，严禁手动编辑。**

**巨型函数警告**: 本文件包含 4 个超过 200 行的函数。

## 模块导航 (@section)

> AI 定位顺序：先搜索模块锚点，再在该模块的函数范围内搜索具体函数；索引不固化行号。

| 模块 | 职责 | 函数范围 | 函数数 | 定位锚点 |
|------|------|----------|--------|----------|
| `spawn_row_config` | 行配置读取：波次参数与难度缩放 | `spawn_spawnEnemyRowAt` → `spawn_pushParticleWithLimit` | 15 | `@section:spawn_row_config` |
| `bullet_recipe_parse` | 弹药配方解析与属性提取 | `spawn_spawnBullet` → `spawn_createHitFeedback` | 17 | `@section:bullet_recipe_parse` |
| `energy_orb_collect_audio` | 能量球收集进度音效（500~750Hz 随进度升调，营造蓄力感） | `spawn_triggerLevelUpEvent` → `spawn_triggerLevelUpEvent` | 1 | `@section:energy_orb_collect_audio` |
| `levelup_audio` | 能量槽满触发多播升级爆发音（pitch = multicast 等级，越高越尖锐） | `spawn_scheduleNextBoss` → `guarded` | 26 | `@section:levelup_audio` |

## 函数列表

> 定位方式：先按“模块”搜索 `@section`，再在源文件中搜索函数名。

| 模块 | 函数名 | 类型 | 签名 | 备注 |
|------|--------|------|------|------|
| `（未分组）` | normalizeDamageFloatDisplay | function | `normalizeDamageFloatDisplay(rawText, rawColor)` |  |
| `（未分组）` | isDamageFloatingText | function | `isDamageFloatingText(text)` |  |
| `（未分组）` | looksLikeFloatingTextOptions | function | `looksLikeFloatingTextOptions(value)` |  |
| `（未分组）` | resolveEnemySpawnRound | function | `resolveEnemySpawnRound(game, options = {})` |  |
| `（未分组）` | findFloatingTextOwner | function | `findFloatingTextOwner(enemies, x, y)` |  |
| `（未分组）` | spawn_windSkillParticles | method | `spawn_windSkillParticles(type, rect, progress)` |  |
| `（未分组）` | spawn_createFloatingText | method | `spawn_createFloatingText(x, y, text, color, fontSize, iconImg, options = {})` |  |
| `（未分组）` | spawn_generateAffixes | method | `spawn_generateAffixes()` |  |
| `（未分组）` | spawn_getBossMinionProfile | method | `spawn_getBossMinionProfile(bossId)` |  |
| `（未分组）` | spawn_applyBossMinionMetadata | method | `spawn_applyBossMinionMetadata(e, bossId, profile = null, roleOverride = null)` |  |
| `（未分组）` | spawn_applyTeachingGate | method | `spawn_applyTeachingGate(weights, round)` |  |
| `（未分组）` | spawn_markAffixSeenIfNew | method | `spawn_markAffixSeenIfNew(affix)` |  |
| `（未分组）` | spawn_getNextBossPreTeach | method | `spawn_getNextBossPreTeach(round)` |  |
| `（未分组）` | spawn_estimateFieldStrength | method | `spawn_estimateFieldStrength()` |  |
| `spawn_row_config` | spawn_spawnEnemyRowAt | method | `spawn_spawnEnemyRowAt(yPos, options = {})` | ⚠️ 巨型函数，见下方内部节点 |
| `spawn_row_config` | addPreset | arrow | `addPreset(col, hpMult, forceAffixes, extraInit)` |  |
| `spawn_row_config` | spawn_addSkillPoint | method | `spawn_addSkillPoint(amount = 1)` |  |
| `spawn_row_config` | spawn_spawnEnemyRow | method | `spawn_spawnEnemyRow(count = 1, options = {})` |  |
| `spawn_row_config` | spawn_spawnEnemyRowOffScreen | method | `spawn_spawnEnemyRowOffScreen(count = 1, options = {})` |  |
| `spawn_row_config` | spawn_spawnEliteJumperRows | method | `spawn_spawnEliteJumperRows(count = 3)` |  |
| `spawn_row_config` | spawn_triggerCloneSpawn | method | `spawn_triggerCloneSpawn(sourceEnemy)` |  |
| `spawn_row_config` | spawn_smallWhirlwind | method | `spawn_smallWhirlwind(x, y)` |  |
| `spawn_row_config` | spawn_stormCore | method | `spawn_stormCore(x, y, radius, bulletDamage, bulletConfig)` |  |
| `spawn_row_config` | spawn_addScore | method | `spawn_addScore(amount, enemy)` |  |
| `spawn_row_config` | spawn_dropRuneFragments | method | `spawn_dropRuneFragments(x, y, count, tier)` |  |
| `spawn_row_config` | spawn_generateMarbleOptions | method | `spawn_generateMarbleOptions()` | ⚠️ 巨型函数，暂无内部节点 |
| `spawn_row_config` | spawn_showMarblePreview | method | `spawn_showMarblePreview(m, tbEntry, supplementDesc)` |  |
| `spawn_row_config` | spawn_createParticle | method | `spawn_createParticle(x, y, color, mode = 'normal')` |  |
| `spawn_row_config` | spawn_pushParticleWithLimit | method | `spawn_pushParticleWithLimit(p)` |  |
| `bullet_recipe_parse` | spawn_spawnBullet | method | `spawn_spawnBullet(x, y, vel, recipe, shotId = null, isLast = false)` | ⚠️ 巨型函数，见下方内部节点 |
| `bullet_recipe_parse` | createScatterRecipe | arrow | `createScatterRecipe(base, factor)` |  |
| `bullet_recipe_parse` | spawn_createProjectileExplosion | method | `spawn_createProjectileExplosion(x, y, theme = {}, opts = {})` |  |
| `bullet_recipe_parse` | spawn_createExplosionHitGust | method | `spawn_createExplosionHitGust(target, originX, originY, opts = {})` |  |
| `bullet_recipe_parse` | spawn_createExplosion | method | `spawn_createExplosion(x, y, color)` |  |
| `bullet_recipe_parse` | spawn_createAssimilationPulse | method | `spawn_createAssimilationPulse(x, y, color, opts = {})` |  |
| `bullet_recipe_parse` | spawn_createSlotBurst | method | `spawn_createSlotBurst(x, y, color, opts = {})` |  |
| `bullet_recipe_parse` | spawn_createImpactBlast | method | `spawn_createImpactBlast(x, y, color, opts = {})` |  |
| `bullet_recipe_parse` | spawn_createSkillIgnition | method | `spawn_createSkillIgnition(x, y, color, opts = {})` |  |
| `bullet_recipe_parse` | spawn_createImpactWave | method | `spawn_createImpactWave(x, y, color = null, opts = {})` |  |
| `bullet_recipe_parse` | spawn_createAssimilationWave | method | `spawn_createAssimilationWave(x, y, color = null, opts = {})` |  |
| `bullet_recipe_parse` | spawn_createShockwave | method | `spawn_createShockwave(x, y, color = null)` |  |
| `bullet_recipe_parse` | spawn_createHealWave | method | `spawn_createHealWave(x, y, range = 120)` |  |
| `bullet_recipe_parse` | spawn_createGreedyWheelEffect | method | `spawn_createGreedyWheelEffect(x, y, mode = 'prelude')` |  |
| `bullet_recipe_parse` | spawn_createDoomsdayClock | method | `spawn_createDoomsdayClock(x, y, chainIndex = 0)` |  |
| `bullet_recipe_parse` | spawn_createAffixSkillVFX | method | `spawn_createAffixSkillVFX(x, y, skillType, opts = {})` |  |
| `bullet_recipe_parse` | spawn_createHitFeedback | method | `spawn_createHitFeedback(x, y, velocity, type = 'normal', options = {})` |  |
| `energy_orb_collect_audio` | spawn_triggerLevelUpEvent | method | `spawn_triggerLevelUpEvent(uiX, uiY, session = this.currentSession)` |  |
| `levelup_audio` | spawn_scheduleNextBoss | method | `spawn_scheduleNextBoss(extraDelay = 0)` |  |
| `levelup_audio` | spawn_checkBossRoundFor | method | `spawn_checkBossRoundFor(round)` |  |
| `levelup_audio` | spawn_checkBossRound | method | `spawn_checkBossRound()` |  |
| `levelup_audio` | spawn_calculateBossHP | method | `spawn_calculateBossHP(isBigBoss)` |  |
| `levelup_audio` | spawn_spawnBoss | method | `spawn_spawnBoss(bossId, isBigBoss)` | ⚠️ 巨型函数，暂无内部节点 |
| `levelup_audio` | buildEllipseVertices | arrow | `buildEllipseVertices(rx, ry, count = 12, phase = -Math.PI / 2)` |  |
| `levelup_audio` | spawn_selectBossForRound | method | `spawn_selectBossForRound(isBigBoss)` |  |
| `levelup_audio` | spawn_applyMinionShape | method | `spawn_applyMinionShape(e)` |  |
| `levelup_audio` | spawn_getDirectorPressureProfile | method | `spawn_getDirectorPressureProfile()` |  |
| `levelup_audio` | spawn_scoreWavePresetForDirector | method | `spawn_scoreWavePresetForDirector(preset, profile)` |  |
| `levelup_audio` | spawn_getDirectorScriptMeta | method | `spawn_getDirectorScriptMeta(scriptId)` |  |
| `levelup_audio` | spawn_collectPresetActorAffixes | method | `spawn_collectPresetActorAffixes(preset)` |  |
| `levelup_audio` | spawn_getPresetActorProfile | method | `spawn_getPresetActorProfile(preset, round = this.round || 1)` |  |
| `levelup_audio` | spawn_canUseDirectorScript | method | `spawn_canUseDirectorScript(preset, actorProfile, round = this.round || 1)` |  |
| `levelup_audio` | spawn_scoreDirectorScriptForRound | method | `spawn_scoreDirectorScriptForRound(preset, actorProfile, round = this.round || 1)` |  |
| `levelup_audio` | spawn_pickWavePreset | method | `spawn_pickWavePreset(options = {})` |  |
| `levelup_audio` | spawn_countActiveArchetypes | method | `spawn_countActiveArchetypes()` |  |
| `levelup_audio` | spawn_canUseWavePreset | method | `spawn_canUseWavePreset(preset, counts)` |  |
| `levelup_audio` | spawn_trySpawnWavePreset | method | `spawn_trySpawnWavePreset(yPos, baseHP, occupiedCols, w, options = {})` |  |
| `levelup_audio` | spawn_findWavePresetPlacement | method | `spawn_findWavePresetPlacement(slot, yPos, occupiedCols, w)` |  |
| `levelup_audio` | spawn_spawnWavePresetSlot | method | `spawn_spawnWavePresetSlot(placement, baseHP, w, options = {})` |  |
| `levelup_audio` | spawn_trySpawnArchetypes | method | `spawn_trySpawnArchetypes(yPos, baseHP, occupiedCols, w, options)` |  |
| `levelup_audio` | spawn_applyArchetypeShape | method | `spawn_applyArchetypeShape(e, archetypeId)` |  |
| `levelup_audio` | spawn_triggerBossEntranceShockwave | method | `spawn_triggerBossEntranceShockwave(boss)` |  |
| `levelup_audio` | scheduleEntrance | arrow | `scheduleEntrance(callback, delay)` |  |
| `levelup_audio` | guarded | arrow | `guarded()` |  |

## 巨型函数内部节点 (@section 标记)

### spawn_spawnEnemyRowAt

| 节点标记 | 说明 |
|----------|------|
| `@section:spawn_enemy_type_select` | 敌人类型选择与词缀分配 |
| `@section:spawn_position_calc` | 生成位置计算与间距分布 |
| `@section:spawn_entity_init` | 敌人实体初始化与注入游戏状态 |

### spawn_generateMarbleOptions

> **缺少 @section 标记**：建议补充内部导航节点。

### spawn_spawnBullet

| 节点标记 | 说明 |
|----------|------|
| `@section:bullet_velocity_calc` | 子弹速度与方向计算 |
| `@section:bullet_entity_create` | 子弹实体创建与属性注入 |
| `@section:bullet_pool_push` | 子弹推入对象池与粒子预热 |

### spawn_spawnBoss

> **缺少 @section 标记**：建议补充内部导航节点。
