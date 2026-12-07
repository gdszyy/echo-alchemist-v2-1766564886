# src/entities/enemy.js 函数索引

> code-indexer 2.3.0 | 总行数: 12866 | 函数数: 273 | 语言: javascript
> Source SHA256: `d500b7e600a6560c40ef48bf4895f7730282d9231af9c6b630ec8c67f57f23d6`
> **本文件由 code-indexer 脚本自动生成，严禁手动编辑。**

**巨型函数警告**: 本文件包含 12 个超过 200 行的函数。

## 模块导航 (@section)

> AI 定位顺序：先搜索模块锚点，再在该模块的函数范围内搜索具体函数；索引不固化行号。

| 模块 | 职责 | 函数范围 | 函数数 | 定位锚点 |
|------|------|----------|--------|----------|
| `enemy_telegraph_audio` | 敌人特殊动作预警蓄力音（低频 200Hz，区别于玩家蓄力 800Hz） | `executeTurnAction` → `clamp01` | 38 | `@section:enemy_telegraph_audio` |
| `defense_fx_helpers` | 防御反馈绘制工具函数 | `drawDirectionalPlate` → `playScanFeedback` | 23 | `@section:defense_fx_helpers` |
| `draw_entry_and_perf_check` | 绘制入口与性能等级检查 | `draw` → `addSwordMark` | 2 | `@section:draw_entry_and_perf_check` |
| `damage_shield_check` | 护盾吸收与穿透判断 | `takeDamage` → `_drawFootprintCue` | 7 | `@section:damage_shield_check` |
| `targeting_fallback_setup` | 计算绘制参数 | `_drawThreatTierBadge` → `perf` | 4 | `@section:targeting_fallback_setup` |
| `boss_vuln_draw_helpers` | 低成本弱点绘制工具 | `strokePath` → `_drawBossRainbowBorder` | 17 | `@section:boss_vuln_draw_helpers` |
| `boss_deco_phase_check` | Boss 阶段检查与装饰基础参数 | `_drawBossDecoration` → `commitVortexGridSnap` | 49 | `@section:boss_deco_phase_check` |

## 函数列表

> 定位方式：先按“模块”搜索 `@section`，再在源文件中搜索函数名。

| 模块 | 函数名 | 类型 | 签名 | 备注 |
|------|--------|------|------|------|
| `（未分组）` | setEnemyAudioProvider | function | `setEnemyAudioProvider(provider)` |  |
| `（未分组）` | _getAffixOverlayImage | function | `_getAffixOverlayImage(src)` |  |
| `（未分组）` | _getEnemyFrameImage | function | `_getEnemyFrameImage(src)` |  |
| `（未分组）` | _preloadDefenseShieldMembranes | function | `_preloadDefenseShieldMembranes()` |  |
| `（未分组）` | _measureImageAlphaBounds | function | `_measureImageAlphaBounds(img)` |  |
| `（未分组）` | _createDefenseFlowShieldMembraneStack | function | `_createDefenseFlowShieldMembraneStack(kind = 'shield', randomize = true)` |  |
| `（未分组）` | _hexToRgba | function | `_hexToRgba(hex, alpha)` |  |
| `（未分组）` | _getBossHpThemePalette | function | `_getBossHpThemePalette(bossType)` |  |
| `（未分组）` | Enemy | class | `Enemy()` |  |
| `（未分组）` | constructor | method | `constructor(x, y, width, height, hp, maxHp = hp, type = 'normal', affixes = [], combatHost = null)` | ⚠️ 巨型函数，暂无内部节点 |
| `（未分组）` | initSprite | method | `initSprite()` |  |
| `（未分组）` | _initTexture | method | `_initTexture(width, height)` |  |
| `（未分组）` | seededRand | arrow | `seededRand(s)` |  |
| `（未分组）` | applyExplosionKnockback | method | `applyExplosionKnockback(cx, cy, radius = 100, maxOffset = 12)` |  |
| `（未分组）` | _tickExplosionKnockback | method | `_tickExplosionKnockback(timeScale)` |  |
| `（未分组）` | isFrozen | method | `isFrozen()` |  |
| `（未分组）` | update | method | `update(timeScale, game)` | ⚠️ 巨型函数，暂无内部节点 |
| `（未分组）` | releasePersistentEffects | method | `releasePersistentEffects()` |  |
| `（未分组）` | addSwordCrack | method | `addSwordCrack(relPos, angle)` |  |
| `（未分组）` | updateTempParticles | method | `updateTempParticles(timeScale, gameArg = null)` |  |
| `（未分组）` | _findBlockingIcePillars | method | `_findBlockingIcePillars(game, amount)` |  |
| `（未分组）` | advance | method | `advance(amount, game = null)` |  |
| `（未分组）` | _getDevourTargets | method | `_getDevourTargets(game, afx)` |  |
| `（未分组）` | _isMoveBlocked | method | `_isMoveBlocked(game, rows = 1)` |  |
| `（未分组）` | _getFootprintCells | method | `_getFootprintCells(game)` |  |
| `（未分组）` | _getDefenseBarrierDamage | method | `_getDefenseBarrierDamage(game)` |  |
| `（未分组）` | _areShieldsDisabledThisTurn | method | `_areShieldsDisabledThisTurn()` |  |
| `（未分组）` | _getAdaptiveRuneAllowedElements | method | `_getAdaptiveRuneAllowedElements()` |  |
| `（未分组）` | _clearRuneBearerTempAffix | method | `_clearRuneBearerTempAffix()` |  |
| `（未分组）` | _tickRuneBearerForTurn | method | `_tickRuneBearerForTurn(gameRef = null)` |  |
| `（未分组）` | _resolveAdaptiveRuneElementFromSource | method | `_resolveAdaptiveRuneElementFromSource(source)` |  |
| `（未分组）` | normalize | arrow | `normalize(value)` |  |
| `（未分组）` | _recordAdaptiveRuneElement | method | `_recordAdaptiveRuneElement(element, gameRef = null, reason = 'damage')` |  |
| `（未分组）` | _recordAdaptiveRuneElementFromSource | method | `_recordAdaptiveRuneElementFromSource(source, gameRef = null, reason = 'damage')` |  |
| `（未分组）` | _getAdaptiveRuneDropElement | method | `_getAdaptiveRuneDropElement()` |  |
| `（未分组）` | _tickRuneRewardVisualTimers | method | `_tickRuneRewardVisualTimers(timeScale = 1)` |  |
| `（未分组）` | _applyPhaseShieldInitialBonus | method | `_applyPhaseShieldInitialBonus()` |  |
| `（未分组）` | _grantShieldCharges | method | `_grantShieldCharges(amount)` |  |
| `（未分组）` | _ensureLivingArmor | method | `_ensureLivingArmor(sourceMaxHp = null)` |  |
| `（未分组）` | _grantLivingArmor | method | `_grantLivingArmor(sourceMaxHp, stackMult = 1)` |  |
| `（未分组）` | _restoreLivingArmorForTurn | method | `_restoreLivingArmorForTurn()` |  |
| `（未分组）` | _tickPhaseShieldForTurn | method | `_tickPhaseShieldForTurn(game)` |  |
| `（未分组）` | _tickArmorSporeForTurn | method | `_tickArmorSporeForTurn(game)` |  |
| `（未分组）` | _tickCarrierForTurn | method | `_tickCarrierForTurn(game)` |  |
| `（未分组）` | _tryResolveDefenseBarrierMove | method | `_tryResolveDefenseBarrierMove(game, moveAmount)` |  |
| `（未分组）` | _selectTurnIntent | method | `_selectTurnIntent(game, afx)` |  |
| `（未分组）` | _getRadiantAegisConfig | method | `_getRadiantAegisConfig()` |  |
| `（未分组）` | _initRadiantAegis | method | `_initRadiantAegis()` |  |
| `（未分组）` | _grantShieldLayer | method | `_grantShieldLayer(amount = 1, options = {})` |  |
| `（未分组）` | _grantRadiantAegisPulse | method | `_grantRadiantAegisPulse(game, amount = null, options = {})` |  |
| `（未分组）` | _consumeBossVulnerabilityExposedTurn | method | `_consumeBossVulnerabilityExposedTurn(game)` |  |
| `（未分组）` | _growBossVulnerabilityThreshold | method | `_growBossVulnerabilityThreshold(game = null)` |  |
| `（未分组）` | _getRadiantAegisTargets | method | `_getRadiantAegisTargets(game)` |  |
| `（未分组）` | _tickRadiantAegis | method | `_tickRadiantAegis(game)` |  |
| `（未分组）` | _getTeslaConfig | method | `_getTeslaConfig()` |  |
| `（未分组）` | _isTeslaBoss | method | `_isTeslaBoss()` |  |
| `（未分组）` | _isTeslaConductor | method | `_isTeslaConductor()` |  |
| `（未分组）` | _ensureTeslaConductorMetadata | method | `_ensureTeslaConductorMetadata()` |  |
| `（未分组）` | _findTeslaBoss | method | `_findTeslaBoss(game)` |  |
| `（未分组）` | _addTeslaFieldPower | method | `_addTeslaFieldPower(amount, game = null, label = null)` |  |
| `（未分组）` | _applyTeslaConductorCharge | method | `_applyTeslaConductorCharge(game, turns = null, fieldGain = null)` |  |
| `（未分组）` | _tickTeslaConductorForTurn | method | `_tickTeslaConductorForTurn()` |  |
| `（未分组）` | _getTeslaConductors | method | `_getTeslaConductors(game)` |  |
| `（未分组）` | _findTeslaConductorSpawnPositions | method | `_findTeslaConductorSpawnPositions(game, count)` |  |
| `（未分组）` | _teslaSpawnConductors | method | `_teslaSpawnConductors(game, count = 1)` |  |
| `（未分组）` | _teslaShockRandomEnemies | method | `_teslaShockRandomEnemies(game)` |  |
| `（未分组）` | _tickTeslaNetwork | method | `_tickTeslaNetwork(game)` |  |
| `（未分组）` | _getGlaciesConfig | method | `_getGlaciesConfig()` |  |
| `（未分组）` | _isGlaciesBoss | method | `_isGlaciesBoss()` |  |
| `（未分组）` | _isGlaciesFrostStitch | method | `_isGlaciesFrostStitch()` |  |
| `（未分组）` | _findGlaciesBoss | method | `_findGlaciesBoss(game)` |  |
| `（未分组）` | _getGlaciesGridMetrics | method | `_getGlaciesGridMetrics(game)` |  |
| `（未分组）` | _getGlaciesGridCol | method | `_getGlaciesGridCol(game, x, metrics = null)` |  |
| `（未分组）` | _getGlaciesGridRow | method | `_getGlaciesGridRow(y, metrics)` |  |
| `（未分组）` | _getGlaciesFrostSeamTargets | method | `_getGlaciesFrostSeamTargets(game, bonusTargets = 0)` |  |
| `（未分组）` | _markGlaciesFrostSeamTarget | method | `_markGlaciesFrostSeamTarget(target)` |  |
| `（未分组）` | _clearGlaciesFrostSeamTarget | method | `_clearGlaciesFrostSeamTarget(target)` |  |
| `（未分组）` | _applyGlaciesFrostSeam | method | `_applyGlaciesFrostSeam(game, target, options = {})` |  |
| `（未分组）` | _tickGlaciesFrostSeams | method | `_tickGlaciesFrostSeams(game, options = {})` |  |
| `（未分组）` | _tickGlaciesFrostSeamForTurn | method | `_tickGlaciesFrostSeamForTurn(game)` |  |
| `（未分组）` | _breakGlaciesFrostSeam | method | `_breakGlaciesFrostSeam(source = null, gameRef = null)` |  |
| `（未分组）` | _getViridisConfig | method | `_getViridisConfig()` |  |
| `（未分组）` | _isViridisBoss | method | `_isViridisBoss()` |  |
| `（未分组）` | _isViridisSporeVassal | method | `_isViridisSporeVassal()` |  |
| `（未分组）` | _findViridisBoss | method | `_findViridisBoss(game)` |  |
| `（未分组）` | _markViridisSporeTarget | method | `_markViridisSporeTarget(target)` |  |
| `（未分组）` | _getViridisArmorTargets | method | `_getViridisArmorTargets(game, maxTargets = 2)` |  |
| `（未分组）` | _addViridisSporeBloom | method | `_addViridisSporeBloom(amount, game = null, label = null)` |  |
| `（未分组）` | _viridisRecordHeal | method | `_viridisRecordHeal(game, healedCount = 1)` |  |
| `（未分组）` | _tickViridisSporeArmor | method | `_tickViridisSporeArmor(game)` |  |
| `（未分组）` | _viridisApplyCounterHit | method | `_viridisApplyCounterHit(source, gameRef = null)` |  |
| `（未分组）` | _onLivingArmorBroken | method | `_onLivingArmorBroken(gameRef = null, source = null, options = {})` |  |
| `（未分组）` | _getDevourerConfig | method | `_getDevourerConfig()` |  |
| `（未分组）` | _isDevourerBoss | method | `_isDevourerBoss()` |  |
| `（未分组）` | _isDevourerFeed | method | `_isDevourerFeed()` |  |
| `（未分组）` | _getDevourerMawPrey | method | `_getDevourerMawPrey(game)` |  |
| `（未分组）` | _devourerAttractPrey | method | `_devourerAttractPrey(game)` |  |
| `（未分组）` | score | arrow | `score(enemy)` |  |
| `（未分组）` | _devourerDevourTargets | method | `_devourerDevourTargets(game, options = {})` |  |
| `（未分组）` | _getDevourerFeeders | method | `_getDevourerFeeders(game)` |  |
| `（未分组）` | _findDevourerFeederSpawnPositions | method | `_findDevourerFeederSpawnPositions(game, count)` |  |
| `（未分组）` | _devourerSpawnThralls | method | `_devourerSpawnThralls(game, count = 1)` |  |
| `（未分组）` | _tickDevourerMawField | method | `_tickDevourerMawField(game)` |  |
| `（未分组）` | _getChimeraConfig | method | `_getChimeraConfig()` |  |
| `（未分组）` | _isChimeraBoss | method | `_isChimeraBoss()` |  |
| `（未分组）` | _isChimeraFeed | method | `_isChimeraFeed()` |  |
| `（未分组）` | _getChimeraGridMetrics | method | `_getChimeraGridMetrics(game)` |  |
| `（未分组）` | _getChimeraGridCol | method | `_getChimeraGridCol(game, x, metrics = null)` |  |
| `（未分组）` | _getChimeraGridRow | method | `_getChimeraGridRow(y, metrics)` |  |
| `（未分组）` | _getChimeraPrey | method | `_getChimeraPrey(game)` |  |
| `（未分组）` | _isChimeraThermalPrey | method | `_isChimeraThermalPrey(enemy)` |  |
| `（未分组）` | _getChimeraPreySide | method | `_getChimeraPreySide(enemy)` |  |
| `（未分组）` | _scoreChimeraSidePrey | method | `_scoreChimeraSidePrey(enemy, side)` |  |
| `（未分组）` | _chimeraPickSidePrey | method | `_chimeraPickSidePrey(game, side, excluded = [])` |  |
| `（未分组）` | _findChimeraPullCell | method | `_findChimeraPullCell(game, target)` |  |
| `（未分组）` | clampCol | arrow | `clampCol(col)` |  |
| `（未分组）` | clampRow | arrow | `clampRow(row)` |  |
| `（未分组）` | _chimeraAttractPrey | method | `_chimeraAttractPrey(game)` |  |
| `（未分组）` | _chimeraPickRandomPrey | method | `_chimeraPickRandomPrey(game, excluded = [])` |  |
| `（未分组）` | _grantChimeraRadiantShield | method | `_grantChimeraRadiantShield(game, amount = 0)` |  |
| `（未分组）` | _chimeraNormalizeThermalStacks | method | `_chimeraNormalizeThermalStacks(game)` |  |
| `（未分组）` | _chimeraAbsorbThermalStacks | method | `_chimeraAbsorbThermalStacks(victim, game = null)` |  |
| `（未分组）` | _chimeraAbsorbNegativeStates | method | `_chimeraAbsorbNegativeStates(victim, game = null)` |  |
| `（未分组）` | _chimeraDevourTargets | method | `_chimeraDevourTargets(game, options = {})` |  |
| `（未分组）` | _getChimeraFeeders | method | `_getChimeraFeeders(game)` |  |
| `（未分组）` | _findChimeraFeederSpawnPositions | method | `_findChimeraFeederSpawnPositions(game, count)` |  |
| `（未分组）` | _chimeraSpawnFeeders | method | `_chimeraSpawnFeeders(game, count = 1)` |  |
| `（未分组）` | _chimeraSummonFeedersForTurn | method | `_chimeraSummonFeedersForTurn(game)` |  |
| `（未分组）` | _tickChimeraMawField | method | `_tickChimeraMawField(game, options = {})` |  |
| `（未分组）` | _ensureDevourerBodyCollisionShape | method | `_ensureDevourerBodyCollisionShape()` |  |
| `（未分组）` | _tickBossPhysicsForTurn | method | `_tickBossPhysicsForTurn()` |  |
| `（未分组）` | _tickBossMechanicsForTurn | method | `_tickBossMechanicsForTurn(game)` |  |
| `（未分组）` | startTurnAction | method | `startTurnAction(game)` |  |
| `enemy_telegraph_audio` | executeTurnAction | method | `executeTurnAction(game, options = {})` | ⚠️ 巨型函数，见下方内部节点 |
| `enemy_telegraph_audio` | _doMove | arrow | `_doMove()` |  |
| `enemy_telegraph_audio` | triggerImmediateAction | method | `triggerImmediateAction(game)` |  |
| `enemy_telegraph_audio` | performTurnActionAndMove | method | `performTurnActionAndMove(game)` | ⚠️ 巨型函数，见下方内部节点 |
| `enemy_telegraph_audio` | _doMoveP | arrow | `_doMoveP()` |  |
| `enemy_telegraph_audio` | _overlapsProjected | arrow | `_overlapsProjected(ax, ay, aw, ah, other, otherY = null)` |  |
| `enemy_telegraph_audio` | _findProjectedBlockers | arrow | `_findProjectedBlockers(mover, moverTargetY, pushedSet)` |  |
| `enemy_telegraph_audio` | _trySiegePushChain | arrow | `_trySiegePushChain()` |  |
| `enemy_telegraph_audio` | canPush | arrow | `canPush(mover)` |  |
| `enemy_telegraph_audio` | _getBossActionCount | method | `_getBossActionCount(baseCount)` |  |
| `enemy_telegraph_audio` | _getOuroborosConfig | method | `_getOuroborosConfig()` |  |
| `enemy_telegraph_audio` | _isOuroborosBoss | method | `_isOuroborosBoss()` |  |
| `enemy_telegraph_audio` | _getOuroborosAttachments | method | `_getOuroborosAttachments()` |  |
| `enemy_telegraph_audio` | _ensureOuroborosOrbitState | method | `_ensureOuroborosOrbitState()` |  |
| `enemy_telegraph_audio` | _getOuroborosCurrentAttachment | method | `_getOuroborosCurrentAttachment()` |  |
| `enemy_telegraph_audio` | _getOuroborosNextActiveIndex | method | `_getOuroborosNextActiveIndex(startIndex = (this.rotationIndex || 0) + 1)` |  |
| `enemy_telegraph_audio` | _applyOuroborosAttachment | method | `_applyOuroborosAttachment(index, game = null, options = {})` |  |
| `enemy_telegraph_audio` | _getOuroborosEchoes | method | `_getOuroborosEchoes(game)` |  |
| `enemy_telegraph_audio` | _findOuroborosEchoSpawnPositions | method | `_findOuroborosEchoSpawnPositions(game, count)` |  |
| `enemy_telegraph_audio` | _ouroborosSpawnEchoes | method | `_ouroborosSpawnEchoes(game, count = 1, slot = null)` |  |
| `enemy_telegraph_audio` | _performOuroborosAttachmentAction | method | `_performOuroborosAttachmentAction(game, slot)` |  |
| `enemy_telegraph_audio` | _getOuroborosDamageGateThreshold | method | `_getOuroborosDamageGateThreshold()` |  |
| `enemy_telegraph_audio` | _recordOuroborosDamageGate | method | `_recordOuroborosDamageGate(actualDamage = 0, gameRef = null)` |  |
| `enemy_telegraph_audio` | _triggerOuroborosDamageGate | method | `_triggerOuroborosDamageGate(gameRef = null)` |  |
| `enemy_telegraph_audio` | _tickOuroborosOrbit | method | `_tickOuroborosOrbit(game)` |  |
| `enemy_telegraph_audio` | _interruptOuroborosAttachment | method | `_interruptOuroborosAttachment(gameRef = null, matchedAttr = null)` |  |
| `enemy_telegraph_audio` | _performOuroborosRotation | method | `_performOuroborosRotation(game)` |  |
| `enemy_telegraph_audio` | _glaciesPulseFrostSeamsOnLanding | method | `_glaciesPulseFrostSeamsOnLanding(game)` |  |
| `enemy_telegraph_audio` | playFreezeBlockEffect | method | `playFreezeBlockEffect(game)` |  |
| `enemy_telegraph_audio` | triggerLaserHitShake | method | `triggerLaserHitShake()` |  |
| `enemy_telegraph_audio` | _resolveDefenseImpactVector | method | `_resolveDefenseImpactVector(source = null)` |  |
| `enemy_telegraph_audio` | _triggerDefenseImpactFx | method | `_triggerDefenseImpactFx(kind, source = null, duration = 16, options = {})` |  |
| `enemy_telegraph_audio` | _triggerShieldAssimilationFx | method | `_triggerShieldAssimilationFx(source = null, duration = 22)` |  |
| `enemy_telegraph_audio` | _getDefenseImpactFx | method | `_getDefenseImpactFx(kind, duration = 16)` |  |
| `enemy_telegraph_audio` | _drawDefenseImpactFeedback | method | `_drawDefenseImpactFeedback(ctx, w, h, r)` | ⚠️ 巨型函数，见下方内部节点 |
| `enemy_telegraph_audio` | perfLevel | arrow | `perfLevel(typeof game !== 'undefined' && game.perfQualityLevel)` |  |
| `enemy_telegraph_audio` | shadow | arrow | `shadow(value)` |  |
| `enemy_telegraph_audio` | clamp01 | arrow | `clamp01(value)` |  |
| `defense_fx_helpers` | drawDirectionalPlate | arrow | `drawDirectionalPlate(fx, alpha, palette, options = {})` | ⚠️ 巨型函数，暂无内部节点 |
| `defense_fx_helpers` | traceEnergyCurtain | arrow | `traceEnergyCurtain(xOffset = 0, spanScale = 1, depthScale = 1)` |  |
| `defense_fx_helpers` | drawEnergyCurtain | arrow | `drawEnergyCurtain(fillAlpha = 0.42)` |  |
| `defense_fx_helpers` | drawWavefront | arrow | `drawWavefront(offset, spanScale, alphaMult, color, lineMult = 1)` |  |
| `defense_fx_helpers` | drawImpactRidge | arrow | `drawImpactRidge()` |  |
| `defense_fx_helpers` | drawImpactCore | arrow | `drawImpactCore()` |  |
| `defense_fx_helpers` | drawShieldMembraneAsset | arrow | `drawShieldMembraneAsset()` |  |
| `defense_fx_helpers` | slide | arrow | `slide(progress - 0.5)` |  |
| `defense_fx_helpers` | drawOvershieldEcho | arrow | `drawOvershieldEcho()` |  |
| `defense_fx_helpers` | drawFrontPlate | arrow | `drawFrontPlate(alpha, palette, options = {})` |  |
| `defense_fx_helpers` | drawDefensePlate | arrow | `drawDefensePlate(kind, timer, duration, palette, options = {})` |  |
| `defense_fx_helpers` | drawBreakCuts | arrow | `drawBreakCuts(kind, timer, duration, color, count = 5)` |  |
| `defense_fx_helpers` | _drawShieldAssimilationFeedback | method | `_drawShieldAssimilationFeedback(ctx, w, h, r, perfLevel = 'high')` |  |
| `defense_fx_helpers` | clamp01 | arrow | `clamp01(value)` |  |
| `defense_fx_helpers` | _tickVisualFxTimers | method | `_tickVisualFxTimers(timeScale)` |  |
| `defense_fx_helpers` | _startJumpFx | method | `_startJumpFx(rows = 1, startY = this.dropTargetY, targetY = this.dropTargetY)` |  |
| `defense_fx_helpers` | _drawRelicMaterialFrame | method | `_drawRelicMaterialFrame(ctx, w, h, r, options = {})` |  |
| `defense_fx_helpers` | strokeFrame | arrow | `strokeFrame(dx, dy, width, height, radius)` |  |
| `defense_fx_helpers` | drawPlate | arrow | `drawPlate(x, y, width, height, radius = 2)` |  |
| `defense_fx_helpers` | drawRivet | arrow | `drawRivet(x, y, size = 2.1)` |  |
| `defense_fx_helpers` | drawCorner | arrow | `drawCorner(sx, sy)` |  |
| `defense_fx_helpers` | playBurnTickEffect | method | `playBurnTickEffect(game, dmg)` |  |
| `defense_fx_helpers` | playScanFeedback | method | `playScanFeedback()` |  |
| `draw_entry_and_perf_check` | draw | method | `draw(ctx)` | ⚠️ 巨型函数，见下方内部节点 |
| `draw_entry_and_perf_check` | addSwordMark | method | `addSwordMark(amount = 1)` |  |
| `damage_shield_check` | takeDamage | method | `takeDamage(amount, source = null, bypassShield = false, { enemyAttack = false } = {})` | ⚠️ 巨型函数，见下方内部节点 |
| `damage_shield_check` | recordDefenseBlock | arrow | `recordDefenseBlock(kind, blocked = 0)` |  |
| `damage_shield_check` | makeDamageResult | arrow | `makeDamageResult(hpDamage, extra = {})` |  |
| `damage_shield_check` | applyVenom | method | `applyVenom(stacks)` |  |
| `damage_shield_check` | applyTemp | method | `applyTemp(amount)` |  |
| `damage_shield_check` | getBounds | method | `getBounds()` |  |
| `damage_shield_check` | _drawFootprintCue | method | `_drawFootprintCue(ctx, w, h, r)` |  |
| `targeting_fallback_setup` | _drawThreatTierBadge | method | `_drawThreatTierBadge(ctx, w, h)` |  |
| `targeting_fallback_setup` | _drawBossVulnerabilityAssetOverlay | method | `_drawBossVulnerabilityAssetOverlay(ctx, w, h, stateId, ratio)` |  |
| `targeting_fallback_setup` | _drawBossVulnerabilityOverlay | method | `_drawBossVulnerabilityOverlay(ctx, w, h)` | ⚠️ 巨型函数，见下方内部节点 |
| `targeting_fallback_setup` | perf | arrow | `perf(typeof window !== 'undefined' && window.game && window.game.perfQualityLevel)` |  |
| `boss_vuln_draw_helpers` | strokePath | arrow | `strokePath(points, color, widthScale = 1, localAlpha = alpha)` |  |
| `boss_vuln_draw_helpers` | weakCore | arrow | `weakCore(x, y, rw, rh, color = primary)` |  |
| `boss_vuln_draw_helpers` | exposeRing | arrow | `exposeRing(x, y, rw, rh)` |  |
| `boss_vuln_draw_helpers` | _drawOuroborosOrbitAttachments | method | `_drawOuroborosOrbitAttachments(ctx, w, h, radius, thickness, isBerserk = false)` |  |
| `boss_vuln_draw_helpers` | _drawRuneRewardFallback | method | `_drawRuneRewardFallback(ctx, w, h)` |  |
| `boss_vuln_draw_helpers` | pulse | arrow | `pulse(this._runeBearerRollTimer || this._adaptiveRuneShiftTimer || 0)` |  |
| `boss_vuln_draw_helpers` | setDash | arrow | `setDash(dash)` |  |
| `boss_vuln_draw_helpers` | _drawDefenseHudBadges | method | `_drawDefenseHudBadges(ctx, w, h)` |  |
| `boss_vuln_draw_helpers` | formatDefenseValue | arrow | `formatDefenseValue(value)` |  |
| `boss_vuln_draw_helpers` | pushDefenseItem | arrow | `pushDefenseItem(id, value, colorOverride = null)` |  |
| `boss_vuln_draw_helpers` | _drawStatusBadges | method | `_drawStatusBadges(ctx, w, h)` |  |
| `boss_vuln_draw_helpers` | _drawEliteDecoration | method | `_drawEliteDecoration(ctx, w, h)` |  |
| `boss_vuln_draw_helpers` | _drawBossSpriteOutsideCollisionClip | method | `_drawBossSpriteOutsideCollisionClip(ctx, w, h)` |  |
| `boss_vuln_draw_helpers` | idleScale | arrow | `idleScale(this.actionPhase === 'idle' && this._hitImpact <= 0.001 && this.hitTimer <= 0 && !this.isFrozen)` |  |
| `boss_vuln_draw_helpers` | seedPhase | arrow | `seedPhase(this.visualSeed || 0)` |  |
| `boss_vuln_draw_helpers` | sampleWave | arrow | `sampleWave(hz, phase = 0)` |  |
| `boss_vuln_draw_helpers` | _drawBossRainbowBorder | method | `_drawBossRainbowBorder(ctx, w, h)` |  |
| `boss_deco_phase_check` | _drawBossDecoration | method | `_drawBossDecoration(ctx, w, h)` | ⚠️ 巨型函数，见下方内部节点 |
| `boss_deco_phase_check` | _drawArchetypeBody | method | `_drawArchetypeBody(ctx, w, h)` | ⚠️ 巨型函数，暂无内部节点 |
| `boss_deco_phase_check` | drawCell | arrow | `drawCell(col, row, tint = 1)` |  |
| `boss_deco_phase_check` | _getAffixTintColor | method | `_getAffixTintColor()` |  |
| `boss_deco_phase_check` | _resolveMinionCollisionFrameAsset | method | `_resolveMinionCollisionFrameAsset()` |  |
| `boss_deco_phase_check` | _syncCollisionFrameImage | method | `_syncCollisionFrameImage()` |  |
| `boss_deco_phase_check` | _clipSpriteForHpWindows | method | `_clipSpriteForHpWindows(ctx, w, h)` |  |
| `boss_deco_phase_check` | _drawHpReadabilityOverlay | method | `_drawHpReadabilityOverlay(ctx, w, h, hpRatio, whiteRatio, greenRatio, baseColor)` |  |
| `boss_deco_phase_check` | drawGaugeFill | arrow | `drawGaugeFill(ratio, color)` |  |
| `boss_deco_phase_check` | _drawCollisionFrameBitmap | method | `_drawCollisionFrameBitmap(ctx, w, h)` |  |
| `boss_deco_phase_check` | _syncAffixOverlayImages | method | `_syncAffixOverlayImages()` |  |
| `boss_deco_phase_check` | _drawEnemyTargetingFallback | method | `_drawEnemyTargetingFallback(ctx, w, h)` | ⚠️ 巨型函数，见下方内部节点 |
| `boss_deco_phase_check` | hasAffix | arrow | `hasAffix(id)` |  |
| `boss_deco_phase_check` | hasReadyOverlay | arrow | `hasReadyOverlay(id)` |  |
| `boss_deco_phase_check` | gameRef | arrow | `gameRef(typeof game !== 'undefined')` |  |
| `boss_deco_phase_check` | setDash | arrow | `setDash(dash)` |  |
| `boss_deco_phase_check` | colorAlpha | arrow | `colorAlpha(color, alpha)` |  |
| `boss_deco_phase_check` | drawEdgeSegment | arrow | `drawEdgeSegment(edge, a, b, color, width = line, alpha = 0.78, dash = [])` |  |
| `boss_deco_phase_check` | drawCornerBracket | arrow | `drawCornerBracket(corner, color, scale = 1, alpha = 0.80)` |  |
| `boss_deco_phase_check` | drawArrowHead | arrow | `drawArrowHead(x, y, angle, size, color, alpha = 0.86)` |  |
| `boss_deco_phase_check` | drawRivet | arrow | `drawRivet(x, y, size, color, alpha = 0.78)` |  |
| `boss_deco_phase_check` | drawVentTicks | arrow | `drawVentTicks(edge, count, color, alpha = 0.70)` |  |
| `boss_deco_phase_check` | p | arrow | `p(i + 1)` |  |
| `boss_deco_phase_check` | drawArmorPlates | arrow | `drawArmorPlates(edge, count, color, alpha = 0.66, stacked = false)` |  |
| `boss_deco_phase_check` | p | arrow | `p(i + 1)` |  |
| `boss_deco_phase_check` | edgePointToward | arrow | `edgePointToward(sx, sy)` |  |
| `boss_deco_phase_check` | _drawAffixBitmapOverlays | method | `_drawAffixBitmapOverlays(ctx, w, h)` |  |
| `boss_deco_phase_check` | _drawAffixSigil | method | `_drawAffixSigil(ctx, w, h)` |  |
| `boss_deco_phase_check` | getProjectileContactFrame | method | `getProjectileContactFrame()` |  |
| `boss_deco_phase_check` | getAbsoluteVertices | method | `getAbsoluteVertices()` |  |
| `boss_deco_phase_check` | _hiveSpawnLarva | method | `_hiveSpawnLarva(host, game, afx)` |  |
| `boss_deco_phase_check` | _getCarrierBayPosition | method | `_getCarrierBayPosition(host, game)` |  |
| `boss_deco_phase_check` | _getFootprintRectsForOccupancy | method | `_getFootprintRectsForOccupancy(enemy)` |  |
| `boss_deco_phase_check` | _rectsOverlap | method | `_rectsOverlap(a, b)` |  |
| `boss_deco_phase_check` | _findCarrierBayOccupant | method | `_findCarrierBayOccupant(host, game, bay)` |  |
| `boss_deco_phase_check` | _pushCarrierBayOccupant | method | `_pushCarrierBayOccupant(host, game, occupant, afx)` |  |
| `boss_deco_phase_check` | _carrierLaunchDroneMovement | method | `_carrierLaunchDroneMovement(drone, game, afx)` |  |
| `boss_deco_phase_check` | doMove | arrow | `doMove()` |  |
| `boss_deco_phase_check` | _carrierSpawnDrone | method | `_carrierSpawnDrone(host, game, afx)` |  |
| `boss_deco_phase_check` | _echoRelayRetrigger | method | `_echoRelayRetrigger(spire, game, afx)` |  |
| `boss_deco_phase_check` | _getCombatGridMetrics | function | `_getCombatGridMetrics(game)` |  |
| `boss_deco_phase_check` | _getGridColCenterX | function | `_getGridColCenterX(game, col, metrics)` |  |
| `boss_deco_phase_check` | _getGridColFromX | function | `_getGridColFromX(game, x, metrics)` |  |
| `boss_deco_phase_check` | _getGridRowFromY | function | `_getGridRowFromY(y, metrics)` |  |
| `boss_deco_phase_check` | isGridPullEligibleEnemy | function | `isGridPullEligibleEnemy(enemy)` |  |
| `boss_deco_phase_check` | _isSingleCellGridPullEligible | function | `_isSingleCellGridPullEligible(enemy, metrics)` |  |
| `boss_deco_phase_check` | allocateVortexGridSlots | function | `allocateVortexGridSlots(game, enemiesToPull, centerX, centerY)` |  |
| `boss_deco_phase_check` | applyVortexPullVisual | function | `applyVortexPullVisual(enemy, cx, cy, pullRatio = 0.45)` |  |
| `boss_deco_phase_check` | commitVortexGridSnap | function | `commitVortexGridSnap(enemy, slot)` |  |

## 巨型函数内部节点 (@section 标记)

### constructor

> **缺少 @section 标记**：建议补充内部导航节点。

### update

> **缺少 @section 标记**：建议补充内部导航节点。

### executeTurnAction

| 节点标记 | 说明 |
|----------|------|
| `@section:enemy_action_audio` | 敌人行动音效分发：regen/split/freeze 按词缀类型路由 |

### performTurnActionAndMove

| 节点标记 | 说明 |
|----------|------|
| `@section:enemy_move_audio` | 敌人移动时的状态音效（regen/split/devour 词缀） |

### _drawDefenseImpactFeedback

| 节点标记 | 说明 |
|----------|------|
| `@section:defense_fx_type_dispatch` | 各防御层样式分发 |

### drawDirectionalPlate

> **缺少 @section 标记**：建议补充内部导航节点。

### draw

| 节点标记 | 说明 |
|----------|------|
| `@section:draw_shadow_and_base` | 软阴影与敌人基础形体绘制 |
| `@section:draw_status_effects` | 状态效果视觉（冻结/灼烧/眩晕等） |
| `@section:draw_boss_aura` | Boss 专属光环与粒子特效 |
| `@section:draw_health_bar` | 血条与护盾条绘制 |
| `@section:draw_affix_icons` | 词缀图标与状态标记 |
| `@section:draw_boss_name_plate` | Boss 名牌与阶段指示器 |
| `@section:draw_attack_indicators` | 攻击预警指示器绘制 |
| `@section:draw_special_projectiles` | 特殊投射物与技能特效绘制 |
| `@section:draw_death_animation` | 死亡动画与消散特效 |

### takeDamage

| 节点标记 | 说明 |
|----------|------|
| `@section:damage_element_reaction` | 属性反应触发（克制/共鸣/温度系统） |
| `@section:damage_apply_and_feedback` | 伤害应用、浮动文字与击退效果 |
| `@section:damage_death_trigger` | 死亡判断与掉落物触发 |

### _drawBossVulnerabilityOverlay

| 节点标记 | 说明 |
|----------|------|
| `@section:boss_vuln_state_resolve` | 解析破绽状态与资产 |
| `@section:boss_vuln_boss_shapes` | 各 Boss 弱点形态 |
| `@section:boss_vuln_break_burst` | 爆开残光绘制 |

### _drawBossDecoration

| 节点标记 | 说明 |
|----------|------|
| `@section:boss_deco_crown_and_wings` | 皇冠/翅膀/触手等 Boss 专属装饰 |
| `@section:boss_deco_aura_rings` | 光环圆环动画绘制 |
| `@section:boss_deco_rune_symbols` | 符文符号与能量纹路绘制 |

### _drawArchetypeBody

> **缺少 @section 标记**：建议补充内部导航节点。

### _drawEnemyTargetingFallback

| 节点标记 | 说明 |
|----------|------|
| `@section:targeting_fallback_border_frame` | border-only fallback art |
