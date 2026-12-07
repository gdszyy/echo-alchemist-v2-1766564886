# src/combat_system.js 函数索引

> code-indexer 2.3.0 | 总行数: 8718 | 函数数: 184 | 语言: javascript
> Source SHA256: `93b01ff18acd59ca65e32fecb13a20667fd253d6795e8bef32d9dece68d318dd`
> **本文件由 code-indexer 脚本自动生成，严禁手动编辑。**

**巨型函数警告**: 本文件包含 7 个超过 200 行的函数。

## 模块导航 (@section)

> AI 定位顺序：先搜索模块锚点，再在该模块的函数范围内搜索具体函数；索引不固化行号。

| 模块 | 职责 | 函数范围 | 函数数 | 定位锚点 |
|------|------|----------|--------|----------|
| `skill_type_dispatch` | 技能类型分发：主动/被动/触发分支 | `combat_activateSkill` → `combat_wind_triggerMagicCircle` | 20 | `@section:skill_type_dispatch` |
| `wind_circle_geometry` | 风圈几何计算与碰撞范围确定 | `combat_wind_executeCircleEffect` → `safeUiBitmap` | 39 | `@section:wind_circle_geometry` |
| `damage_pre_calc` | 伤害前置计算：基础值、暴击、穿透 | `combat_damageEnemy` → `combat_applyExplosionKnockback` | 4 | `@section:damage_pre_calc` |
| `fire_ammo_selection` | 弹药选择与配方读取 | `combat_fireNextShot` → `pullNext` | 2 | `@section:fire_ammo_selection` |
| `fire_post_effects` | 射击后效果：后坐力/音效/HUD更新 | `combat_calcContinuousLaserPlan` → `combat_calcContinuousLaserPlan` | 1 | `@section:fire_post_effects` |
| `laser_ray_cast` | 激光射线投射与穿透检测 | `combat_laser_fire` → `combat_skillCharge_tryAward` | 25 | `@section:laser_ray_cast` |
| `rune_charge_levelup_audio` | 充能满条发放技能点音效（520Hz sine，轻柔上升感） | `combat_skillCharge_decay` → `_triggerVenomDeathFX` | 15 | `@section:rune_charge_levelup_audio` |

## 函数列表

> 定位方式：先按“模块”搜索 `@section`，再在源文件中搜索函数名。

| 模块 | 函数名 | 类型 | 签名 | 备注 |
|------|--------|------|------|------|
| `（未分组）` | _getRefineFormRank | function | `_getRefineFormRank(config, formKey)` |  |
| `（未分组）` | _getBulletActiveElements | function | `_getBulletActiveElements(config)` |  |
| `（未分组）` | _getCombatGridMetrics | function | `_getCombatGridMetrics(game)` |  |
| `（未分组）` | _posToGridCell | function | `_posToGridCell(game, x, y)` |  |
| `（未分组）` | _isEnemyFrozenState | function | `_isEnemyFrozenState(enemy)` |  |
| `（未分组）` | _isEnemyChilledOrFrozenState | function | `_isEnemyChilledOrFrozenState(enemy)` |  |
| `（未分组）` | _pointToSegmentDist | function | `_pointToSegmentDist(px, py, x1, y1, x2, y2)` |  |
| `（未分组）` | _findOrthogonalNeighbors | function | `_findOrthogonalNeighbors(game, sourceEnemy)` |  |
| `（未分组）` | _findNearbyNeighbors | function | `_findNearbyNeighbors(game, sourceEnemy, maxDistCells = 1.65)` |  |
| `（未分组）` | _stripEnemyShieldLayer | function | `_stripEnemyShieldLayer(enemy)` |  |
| `（未分组）` | _isGridPullEligibleSafe | function | `_isGridPullEligibleSafe(enemy)` |  |
| `（未分组）` | _allocateVortexGridSlotsSafe | function | `_allocateVortexGridSlotsSafe(game, enemiesToPull, centerX, centerY)` |  |
| `（未分组）` | _applyVortexPullVisualSafe | function | `_applyVortexPullVisualSafe(enemy, cx, cy, pullRatio = 0.45)` |  |
| `（未分组）` | _commitVortexGridSnapSafe | function | `_commitVortexGridSnapSafe(enemy, slot)` |  |
| `（未分组）` | immutableDeathBitmap | function | `immutableDeathBitmap(source)` |  |
| `（未分组）` | buildDeathSourceSnapshot | function | `buildDeathSourceSnapshot(enemy, supplied = null)` |  |
| `（未分组）` | combat_createFloatingText | method | `combat_createFloatingText(x, y, text, color)` |  |
| `（未分组）` | combat_spreadVenomStacks | method | `combat_spreadVenomStacks(sourceEnemy, targets, totalStacks)` |  |
| `（未分组）` | combat_activatePotionSpell | method | `combat_activatePotionSpell()` |  |
| `（未分组）` | combat_getPotionVfxProfile | method | `combat_getPotionVfxProfile(potionDef)` |  |
| `（未分组）` | combat_resolvePotionVfxPoint | method | `combat_resolvePotionVfxPoint(targets = [], opts = {})` |  |
| `（未分组）` | combat_getPotionVfxBudget | method | `combat_getPotionVfxBudget(targetMode = 'cluster_center')` |  |
| `（未分组）` | combat_spawnPotionVfxParticle | method | `combat_spawnPotionVfxParticle(x, y, color, mode = 'spark', opts = {})` |  |
| `（未分组）` | combat_emitPotionRadialParticles | method | `combat_emitPotionRadialParticles(point, color, mode, count, opts = {})` |  |
| `（未分组）` | combat_emitPotionArcingTrail | method | `combat_emitPotionArcingTrail(profile, origin, point, color, targetMode)` |  |
| `（未分组）` | combat_emitPotionTargetAccents | method | `combat_emitPotionTargetAccents(profile, targets, color, targetMode)` |  |
| `（未分组）` | combat_emitPotionShortBolts | method | `combat_emitPotionShortBolts(point, count, radius = 46)` |  |
| `（未分组）` | combat_playPotionShatterVFX | method | `combat_playPotionShatterVFX(profile, targets, ctx)` |  |
| `（未分组）` | explosion | arrow | `explosion(extra = {})` |  |
| `（未分组）` | emitChromaticTension | arrow | `emitChromaticTension(ringScale = 0.86)` |  |
| `（未分组）` | combat_playPotionBottleVFX | method | `combat_playPotionBottleVFX(potionDef, targets = [], opts = {})` |  |
| `（未分组）` | combat_buildSpellFormVfxContext | method | `combat_buildSpellFormVfxContext(profile, spellDef, targets = [], opts = {})` |  |
| `（未分组）` | combat_emitSpellFormCastCue | method | `combat_emitSpellFormCastCue(profile, ctx)` |  |
| `（未分组）` | combat_emitSpellFormLabel | method | `combat_emitSpellFormLabel(profile, ctx, offset = 32)` |  |
| `（未分组）` | combat_resolveSpellReleaseProfile | method | `combat_resolveSpellReleaseProfile(profile, preferred = null)` |  |
| `（未分组）` | combat_playSpellOrbVFX | method | `combat_playSpellOrbVFX(profile, targets = [], ctx)` |  |
| `（未分组）` | combat_playSpellMineVFX | method | `combat_playSpellMineVFX(profile, targets = [], ctx)` |  |
| `（未分组）` | combat_playSpellOrbitVFX | method | `combat_playSpellOrbitVFX(profile, targets = [], ctx)` |  |
| `（未分组）` | combat_playSpellSlashVFX | method | `combat_playSpellSlashVFX(profile, targets = [], ctx)` |  |
| `（未分组）` | combat_playSpellBeamVFX | method | `combat_playSpellBeamVFX(profile, targets = [], ctx)` |  |
| `（未分组）` | combat_playSpellMeteorVFX | method | `combat_playSpellMeteorVFX(profile, targets = [], ctx)` |  |
| `（未分组）` | combat_playSpellSweepingLaserVFX | method | `combat_playSpellSweepingLaserVFX(profile, targets = [], ctx)` |  |
| `（未分组）` | combat_playSpellTowerVFX | method | `combat_playSpellTowerVFX(profile, targets = [], ctx)` |  |
| `（未分组）` | combat_playSpellFormVFX | method | `combat_playSpellFormVFX(spellDef, targets = [], opts = {})` |  |
| `（未分组）` | combat_getPotionSpellTreeRoot | method | `combat_getPotionSpellTreeRoot(potionDef, prepared = {})` |  |
| `（未分组）` | combat_buildPotionSpellDef | method | `combat_buildPotionSpellDef(potionDef, node = null)` |  |
| `（未分组）` | combat_applyPotionSpellTree | method | `combat_applyPotionSpellTree(potionDef, prepared)` |  |
| `（未分组）` | combat_spawnPotionOrbCarrier | method | `combat_spawnPotionOrbCarrier(spellDef, targets = [], opts = {})` |  |
| `（未分组）` | combat_updatePotionOrbCarrier | method | `combat_updatePotionOrbCarrier(carrier, timeScale = 1, ctx = null)` |  |
| `（未分组）` | combat_releasePotionOrbCarrier | method | `combat_releasePotionOrbCarrier(carrier)` |  |
| `（未分组）` | combat_getPotionTowerStats | method | `combat_getPotionTowerStats(prepared = {}, root = {})` |  |
| `（未分组）` | combat_getPotionTowerHitbox | method | `combat_getPotionTowerHitbox(tower)` |  |
| `（未分组）` | combat_isEnemyTouchingPotionTower | method | `combat_isEnemyTouchingPotionTower(enemy, tower)` |  |
| `（未分组）` | combat_getPotionTowerContactDamage | method | `combat_getPotionTowerContactDamage(tower, enemy)` |  |
| `（未分组）` | combat_applyPotionTowerBlocker | method | `combat_applyPotionTowerBlocker(tower, enemy, timeScale = 1)` |  |
| `（未分组）` | combat_spawnPotionTower | method | `combat_spawnPotionTower(potionDef, prepared, root)` |  |
| `（未分组）` | combat_selectPotionTowerTargets | method | `combat_selectPotionTowerTargets(tower, limit = 1)` |  |
| `（未分组）` | combat_potionTowerPulse | method | `combat_potionTowerPulse(tower, reason = 'active')` |  |
| `（未分组）` | combat_destroyPotionTower | method | `combat_destroyPotionTower(tower, reason = 'expired')` |  |
| `（未分组）` | combat_updatePotionTower | method | `combat_updatePotionTower(tower, timeScale = 1, ctx = null)` |  |
| `（未分组）` | combat_updatePotionRuntime | method | `combat_updatePotionRuntime(timeScale = 1, ctx = null)` |  |
| `（未分组）` | combat_applyPotionSpell | method | `combat_applyPotionSpell(potionDef, prepared)` |  |
| `（未分组）` | combat_applyPotionSpellContent | method | `combat_applyPotionSpellContent(potionDef, prepared, opts = {})` |  |
| `（未分组）` | list | arrow | `list(this.enemies || [])` |  |
| `（未分组）` | playReleaseVfx | arrow | `playReleaseVfx(targets, releaseOpts = {})` |  |
| `（未分组）` | damage | arrow | `damage(mult = 1)` |  |
| `（未分组）` | dealTo | arrow | `dealTo(e, dmg, attr = 'skill')` |  |
| `（未分组）` | flash | arrow | `flash(duration = 180)` |  |
| `（未分组）` | impact | arrow | `impact(targets, opts = {})` |  |
| `（未分组）` | requireEnemies | arrow | `requireEnemies()` |  |
| `（未分组）` | requireAmmo | arrow | `requireAmmo()` |  |
| `（未分组）` | combat_updateMulticastDisplay | method | `combat_updateMulticastDisplay(bonusAmount = 0)` |  |
| `（未分组）` | combat_playMulticastTransferEffect | method | `combat_playMulticastTransferEffect(multicastValue)` |  |
| `（未分组）` | combat_getSkillVisualTier | method | `combat_getSkillVisualTier(skill)` |  |
| `（未分组）` | combat_getSkillVisualColor | method | `combat_getSkillVisualColor(skill)` |  |
| `（未分组）` | combat_playOverloadChamberVFX | method | `combat_playOverloadChamberVFX(attrColor = '#fbbf24', level = 1)` |  |
| `（未分组）` | combat_playSkillCastVFX | method | `combat_playSkillCastVFX(skill, opts = {})` |  |
| `（未分组）` | combat_playSkillImpactVFX | method | `combat_playSkillImpactVFX(skill, targets, opts = {})` |  |
| `skill_type_dispatch` | combat_activateSkill | method | `combat_activateSkill(skill)` | ⚠️ 巨型函数，见下方内部节点 |
| `skill_type_dispatch` | combat_getSkillLevel | method | `combat_getSkillLevel(skillId)` |  |
| `skill_type_dispatch` | combat_getSkillLevelMultiplier | method | `combat_getSkillLevelMultiplier(skillId)` |  |
| `skill_type_dispatch` | combat_getSkillUpgradeInfo | method | `combat_getSkillUpgradeInfo(skillId)` |  |
| `skill_type_dispatch` | combat_upgradeSkill | method | `combat_upgradeSkill(skillId)` |  |
| `skill_type_dispatch` | combat_getSkillSlotStatus | method | `combat_getSkillSlotStatus()` |  |
| `skill_type_dispatch` | combat_recomputeActiveSkills | method | `combat_recomputeActiveSkills(opts = {})` |  |
| `skill_type_dispatch` | findSkill | arrow | `findSkill(id)` |  |
| `skill_type_dispatch` | cap | arrow | `cap(CONFIG.gameplay && CONFIG.gameplay.maxEquippedSkills)` |  |
| `skill_type_dispatch` | detectDominantResonanceId | arrow | `detectDominantResonanceId()` |  |
| `skill_type_dispatch` | combat_activateSkillExtended | method | `combat_activateSkillExtended(skill, p, method)` | ⚠️ 巨型函数，暂无内部节点 |
| `skill_type_dispatch` | refund | arrow | `refund(msg)` |  |
| `skill_type_dispatch` | activeEnemies | arrow | `activeEnemies()` |  |
| `skill_type_dispatch` | dealTo | arrow | `dealTo(e, dmg, color)` |  |
| `skill_type_dispatch` | playImpact | arrow | `playImpact(targets, options = {})` |  |
| `skill_type_dispatch` | combat_flyingSword_assignTarget | method | `combat_flyingSword_assignTarget(enemy)` |  |
| `skill_type_dispatch` | combat_flyingSword_addSon | method | `combat_flyingSword_addSon(x, y, mother, level, config, delay = 0)` |  |
| `skill_type_dispatch` | combat_wind_addAnchor | method | `combat_wind_addAnchor(x, y, bulletDamage = 2, bulletConfig = { wind: 1 }, opts = {})` |  |
| `skill_type_dispatch` | combat_wind_triggerSmallWhirlwindDamage | method | `combat_wind_triggerSmallWhirlwindDamage(centerX, centerY, bulletDamage = 2, bulletConfig = { wind: true }, opts = {})` |  |
| `skill_type_dispatch` | combat_wind_triggerMagicCircle | method | `combat_wind_triggerMagicCircle(opts = {})` | ⚠️ 巨型函数，暂无内部节点 |
| `wind_circle_geometry` | combat_wind_executeCircleEffect | method | `combat_wind_executeCircleEffect(x, y, w, h, size, shape, element, tunnelVector = null, bulletDamage = 2, bulletConfig = null, type = 'burst', opts = {})` | ⚠️ 巨型函数，见下方内部节点 |
| `wind_circle_geometry` | windDamageCfg | arrow | `windDamageCfg(dmg)` |  |
| `wind_circle_geometry` | combat_wind_triggerButterflyCircle | method | `combat_wind_triggerButterflyCircle(opts = {})` |  |
| `wind_circle_geometry` | combat_wind_updateButterflyCircles | method | `combat_wind_updateButterflyCircles(timeScale)` |  |
| `wind_circle_geometry` | combat_wind_fireButterflyBlades | method | `combat_wind_fireButterflyBlades(bc)` |  |
| `wind_circle_geometry` | combat_wind_updateButterflyBlades | method | `combat_wind_updateButterflyBlades(timeScale)` |  |
| `wind_circle_geometry` | combat_wind_drawButterflyCircles | method | `combat_wind_drawButterflyCircles(ctx)` |  |
| `wind_circle_geometry` | combat_wind_drawButterflyBlades | method | `combat_wind_drawButterflyBlades(ctx)` |  |
| `wind_circle_geometry` | combat_wind_updateStormCores | method | `combat_wind_updateStormCores(timeScale)` |  |
| `wind_circle_geometry` | combat_wind_releaseStormCoreCyclone | method | `combat_wind_releaseStormCoreCyclone(core)` |  |
| `wind_circle_geometry` | combat_wind_updateActiveCyclones | method | `combat_wind_updateActiveCyclones(timeScale)` |  |
| `wind_circle_geometry` | combat_wind_updateActiveStrangles | method | `combat_wind_updateActiveStrangles(timeScale)` |  |
| `wind_circle_geometry` | combat_wind_updateActiveTunnels | method | `combat_wind_updateActiveTunnels(timeScale)` |  |
| `wind_circle_geometry` | combat_wind_drawStormCores | method | `combat_wind_drawStormCores(ctx)` |  |
| `wind_circle_geometry` | combat_wind_mergeStormCores | method | `combat_wind_mergeStormCores()` |  |
| `wind_circle_geometry` | combat_wind_decayStormCoresEnergy | method | `combat_wind_decayStormCoresEnergy()` |  |
| `wind_circle_geometry` | combat_refine_onSwordPierce | method | `combat_refine_onSwordPierce(enemy, projectile = null, rank = 0)` |  |
| `wind_circle_geometry` | combat_refine_spawnSwordWall | method | `combat_refine_spawnSwordWall(x1, y1, x2, y2, dmg = 2, shotId = null)` |  |
| `wind_circle_geometry` | combat_refine_updateSwordWalls | method | `combat_refine_updateSwordWalls(timeScale = 1)` |  |
| `wind_circle_geometry` | combat_refine_scheduleClusterMeteor | method | `combat_refine_scheduleClusterMeteor(recipe = null, shotId = null)` |  |
| `wind_circle_geometry` | combat_refine_executeClusterMeteor | method | `combat_refine_executeClusterMeteor(entry)` |  |
| `wind_circle_geometry` | combat_refine_updateClusterMeteors | method | `combat_refine_updateClusterMeteors(timeScale = 1)` |  |
| `wind_circle_geometry` | combat_refine_syncLightningRods | method | `combat_refine_syncLightningRods()` |  |
| `wind_circle_geometry` | combat_refine_triggerLightningFence | method | `combat_refine_triggerLightningFence(shotId = null)` |  |
| `wind_circle_geometry` | combat_refine_updateLightningFences | method | `combat_refine_updateLightningFences(timeScale = 1)` |  |
| `wind_circle_geometry` | combat_refine_spreadPlagueContagion | method | `combat_refine_spreadPlagueContagion(enemy, sourceRank = 1)` |  |
| `wind_circle_geometry` | combat_refine_onEnemyTurnAction | method | `combat_refine_onEnemyTurnAction(enemy)` |  |
| `wind_circle_geometry` | combat_refine_checkScorchedCells | method | `combat_refine_checkScorchedCells()` |  |
| `wind_circle_geometry` | combat_refine_decayFieldTurns | method | `combat_refine_decayFieldTurns()` |  |
| `wind_circle_geometry` | combat_refine_updateRuntime | method | `combat_refine_updateRuntime(timeScale = 1, ctx = null)` |  |
| `wind_circle_geometry` | combat_refine_onDamageResolved | method | `combat_refine_onDamageResolved(enemy, projectile, config = {}, ctx = {})` | ⚠️ 巨型函数，暂无内部节点 |
| `wind_circle_geometry` | combat_getProjectileVulnerabilityAttrs | method | `combat_getProjectileVulnerabilityAttrs(config = {}, projectile = null)` |  |
| `wind_circle_geometry` | add | arrow | `add(attr, value = 0)` |  |
| `wind_circle_geometry` | combat_getBossVulnerabilityProfile | method | `combat_getBossVulnerabilityProfile(boss)` |  |
| `wind_circle_geometry` | makeProfile | arrow | `makeProfile(attrs, label, mode, hitThreshold, damageRatio)` |  |
| `wind_circle_geometry` | combat_applyBossVulnerability | method | `combat_applyBossVulnerability(enemy, config = {}, projectile = null, dmg = 0)` |  |
| `wind_circle_geometry` | combat_updateBossVulnerabilityProgress | method | `combat_updateBossVulnerabilityProgress(enemy, bossVulnerability, actualDamage = 0)` |  |
| `wind_circle_geometry` | combat_getHitFeedbackLabel | method | `combat_getHitFeedbackLabel(enemy, config = {}, projectile = null, damageResult = null, context = {})` |  |
| `wind_circle_geometry` | safeUiBitmap | arrow | `safeUiBitmap(key)` |  |
| `damage_pre_calc` | combat_damageEnemy | method | `combat_damageEnemy(enemy, projectile, damageOverride = null)` | ⚠️ 巨型函数，见下方内部节点 |
| `damage_pre_calc` | spawnPrimaryHitImpact | arrow | `spawnPrimaryHitImpact()` |  |
| `damage_pre_calc` | combat_finalizeEnemyKill | method | `combat_finalizeEnemyKill(enemy, hpDamage, shotId = null, isRelicChainKill = false)` |  |
| `damage_pre_calc` | combat_applyExplosionKnockback | method | `combat_applyExplosionKnockback(cx, cy, radius = 100, maxOffset = 12)` |  |
| `fire_ammo_selection` | combat_fireNextShot | method | `combat_fireNextShot(vel, origin = null)` |  |
| `fire_ammo_selection` | pullNext | arrow | `pullNext(nested = false)` |  |
| `fire_post_effects` | combat_calcContinuousLaserPlan | method | `combat_calcContinuousLaserPlan(recipe = {})` |  |
| `laser_ray_cast` | combat_laser_fire | method | `combat_laser_fire(startX, startY, vel, recipe, shotId = null, isTickFire = false)` | ⚠️ 巨型函数，见下方内部节点 |
| `laser_ray_cast` | toFiniteNumber | arrow | `toFiniteNumber(value, fallback = 0)` |  |
| `laser_ray_cast` | combat_triggerFrostNova | method | `combat_triggerFrostNova(centerPos, sourceConfig, novaParams, probMult = 1.0, chainDepth = 0)` |  |
| `laser_ray_cast` | combat_bladeStorm_update | method | `combat_bladeStorm_update(timeScale)` |  |
| `laser_ray_cast` | _bladeStorm_killVortex | method | `_bladeStorm_killVortex()` |  |
| `laser_ray_cast` | combat_continuousLaser_update | method | `combat_continuousLaser_update(timeScale = 1)` |  |
| `laser_ray_cast` | emitters | arrow | `emitters(Array.isArray(state.emitters) && state.emitters.length > 0)` |  |
| `laser_ray_cast` | fireNextPulse | arrow | `fireNextPulse()` |  |
| `laser_ray_cast` | _laser_blendRefractionColor | method | `_laser_blendRefractionColor(baseColor)` |  |
| `laser_ray_cast` | parseHex | arrow | `parseHex(hex)` |  |
| `laser_ray_cast` | toHex | arrow | `toHex(r, g, b)` |  |
| `laser_ray_cast` | combat_updateHitProgress | method | `combat_updateHitProgress(val, target)` |  |
| `laser_ray_cast` | relic_runRoundStartHooks | method | `relic_runRoundStartHooks()` |  |
| `laser_ray_cast` | dmg | arrow | `dmg(this.round || 1)` |  |
| `laser_ray_cast` | playDoomsdayStrike | arrow | `playDoomsdayStrike(target, chainIndex = 0)` |  |
| `laser_ray_cast` | scheduleDoomsdayRetrigger | arrow | `scheduleDoomsdayRetrigger(usedRetriggers)` |  |
| `laser_ray_cast` | combat_skillCharge_init | method | `combat_skillCharge_init(preservePersistent = false)` |  |
| `laser_ray_cast` | combat_skillCharge_initUI | method | `combat_skillCharge_initUI()` |  |
| `laser_ray_cast` | combat_skillCharge_onHit | method | `combat_skillCharge_onHit(hitX, hitY, isKill = false)` |  |
| `laser_ray_cast` | combat_skillCharge_awardFirstShotBonus | method | `combat_skillCharge_awardFirstShotBonus()` |  |
| `laser_ray_cast` | combat_skillCharge_onShot | method | `combat_skillCharge_onShot()` |  |
| `laser_ray_cast` | combat_skillCharge_onBreak | method | `combat_skillCharge_onBreak()` |  |
| `laser_ray_cast` | combat_skillCharge_getRetainRatio | method | `combat_skillCharge_getRetainRatio()` |  |
| `laser_ray_cast` | combat_skillCharge_add | method | `combat_skillCharge_add(chargeAmount)` |  |
| `laser_ray_cast` | combat_skillCharge_tryAward | method | `combat_skillCharge_tryAward()` |  |
| `rune_charge_levelup_audio` | combat_skillCharge_decay | method | `combat_skillCharge_decay(timeScale)` |  |
| `rune_charge_levelup_audio` | combat_selectV10SkillSlot | method | `combat_selectV10SkillSlot(slotIdx, skillId)` |  |
| `rune_charge_levelup_audio` | combat_skillCharge_updateUI | method | `combat_skillCharge_updateUI()` |  |
| `rune_charge_levelup_audio` | combat_skillCharge_syncLegacyState | method | `combat_skillCharge_syncLegacyState()` |  |
| `rune_charge_levelup_audio` | combat_runeCharge_init | method | `combat_runeCharge_init(preservePersistent = false)` |  |
| `rune_charge_levelup_audio` | combat_runeCharge_initUI | method | `combat_runeCharge_initUI()` |  |
| `rune_charge_levelup_audio` | combat_runeCharge_onHit | method | `combat_runeCharge_onHit(hitX, hitY, isKill = false)` |  |
| `rune_charge_levelup_audio` | combat_runeCharge_levelUp | method | `combat_runeCharge_levelUp()` |  |
| `rune_charge_levelup_audio` | combat_runeCharge_decay | method | `combat_runeCharge_decay(timeScale)` |  |
| `rune_charge_levelup_audio` | combat_runeCharge_updateUI | method | `combat_runeCharge_updateUI()` |  |
| `rune_charge_levelup_audio` | combat_runeCharge_claimReward | method | `combat_runeCharge_claimReward()` |  |
| `rune_charge_levelup_audio` | combat_checkBossPhaseChange | method | `combat_checkBossPhaseChange()` |  |
| `rune_charge_levelup_audio` | combat_triggerBossEnrage | method | `combat_triggerBossEnrage(boss)` |  |
| `rune_charge_levelup_audio` | _triggerDeathFX | method | `_triggerDeathFX(enemy, shotId, options = {})` |  |
| `rune_charge_levelup_audio` | _triggerVenomDeathFX | method | `_triggerVenomDeathFX(enemy, x, y, tier, sourceSnapshot = null)` |  |

## 巨型函数内部节点 (@section 标记)

### combat_activateSkill

| 节点标记 | 说明 |
|----------|------|
| `@section:skill_cooldown_and_cost` | 冷却时间检查与能量消耗 |
| `@section:skill_effect_apply` | 技能效果应用（伤害/增益/召唤） |
| `@section:skill_visual_feedback` | 技能视觉反馈与音效触发 |

### combat_activateSkillExtended

> **缺少 @section 标记**：建议补充内部导航节点。

### combat_wind_triggerMagicCircle

> **缺少 @section 标记**：建议补充内部导航节点。

### combat_wind_executeCircleEffect

| 节点标记 | 说明 |
|----------|------|
| `@section:wind_circle_hit_detection` | 风圈范围内敌人命中检测 |

### combat_refine_onDamageResolved

> **缺少 @section 标记**：建议补充内部导航节点。

### combat_damageEnemy

| 节点标记 | 说明 |
|----------|------|
| `@section:damage_element_bonus` | 属性加成与共鸣倍率计算 |
| `@section:damage_runeword_hooks` | 符文词条 Hook 注入点 |
| `@section:damage_apply_to_enemy` | 伤害写入敌人并触发属性反应 |
| `@section:damage_kill_check` | 击杀判断与掉落物/经验触发 |
| `@section:damage_visual_and_audio` | 伤害视觉反馈与音效播放 |

### combat_laser_fire

| 节点标记 | 说明 |
|----------|------|
| `@section:laser_hit_processing` | 激光命中处理与连锁反应 |
| `@section:laser_visual_beam` | 激光光束视觉渲染 |
| `@section:laser_audio` | 激光束发射音效（首帧厚重起束 + 持续高频脉冲滋滋声） |
