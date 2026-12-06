# src/game_phase.js 函数索引

> code-indexer 2.3.0 | 总行数: 4729 | 函数数: 71 | 语言: javascript
> Source SHA256: `d315b1570ee01768c715796e8c3113551fef9e7ed8d4006d5ab629acb3d2f305`
> **本文件由 code-indexer 脚本自动生成，严禁手动编辑。**

**巨型函数警告**: 本文件包含 5 个超过 200 行的函数。

## 模块导航 (@section)

> AI 定位顺序：先搜索模块锚点，再在该模块的函数范围内搜索具体函数；索引不固化行号。

| 模块 | 职责 | 函数范围 | 函数数 | 定位锚点 |
|------|------|----------|--------|----------|
| `pachinko_board_layout` | 弹珠台布局计算与钉子生成 | `phase_gathering_initPachinko_v2` → `phase_handleGreedyWheelQueueEvent` | 34 | `@section:pachinko_board_layout` |
| `combat_update_timescale` | 时间缩放与暂停状态检查 | `phase_combat_update` → `phase_gathering_attemptComplete` | 6 | `@section:combat_update_timescale` |
| `gathering_update_balls` | 弹珠物理更新与碰撞处理 | `phase_gathering_update` → `phase_isEnemyClearable` | 4 | `@section:gathering_update_balls` |

## 函数列表

> 定位方式：先按“模块”搜索 `@section`，再在源文件中搜索函数名。

| 模块 | 函数名 | 类型 | 签名 | 备注 |
|------|--------|------|------|------|
| `（未分组）` | getCombatAimEnemyHit | function | `getCombatAimEnemyHit(game, start, dir, maxDist, radius, pierced, includeStart)` |  |
| `（未分组）` | buildCombatAimGuide | function | `buildCombatAimGuide(game, start, dir, bounceCount = 3, options = {})` |  |
| `（未分组）` | buildCombatAimGuides | function | `buildCombatAimGuides(game, start, dir, recipe)` |  |
| `（未分组）` | beamRadius | arrow | `beamRadius(recipe?.isLaser || recipe?.laser > 0)` |  |
| `（未分组）` | radiusFor | arrow | `radiusFor(isCopy)` |  |
| `（未分组）` | buildCombatAimScatterOffsets | function | `buildCombatAimScatterOffsets(game, recipe)` |  |
| `（未分组）` | drawModuleFootprintOutline | function | `drawModuleFootprintOutline(ctx, rect, footprint, color, pulse = 0)` |  |
| `（未分组）` | px | arrow | `px(v)` |  |
| `（未分组）` | py | arrow | `py(v)` |  |
| `（未分组）` | getV12BottomRewardGates | function | `getV12BottomRewardGates()` |  |
| `（未分组）` | getZoneTierForRound | function | `getZoneTierForRound(zoneChanceByRound, round)` |  |
| `（未分组）` | isHighTierSlotUnlocked | function | `isHighTierSlotUnlocked(game, slotType)` |  |
| `（未分组）` | filterAllowedSpecialSlots | function | `filterAllowedSpecialSlots(game, slotTypes = [])` |  |
| `（未分组）` | getAllowedBottomRewardTypes | function | `getAllowedBottomRewardTypes(game)` |  |
| `（未分组）` | seedScarceStarterPinboard | function | `seedScarceStarterPinboard(game, random = Math.random)` |  |
| `（未分组）` | assignPeg | arrow | `assignPeg(peg, type, isGuaranteed)` |  |
| `（未分组）` | pickBottomRewardType | function | `pickBottomRewardType(game, allowedTypes = null)` |  |
| `（未分组）` | makeBottomRewardBarrier | function | `makeBottomRewardBarrier(x, y1, y2, rewardType)` |  |
| `（未分组）` | buildBottomRewardZones | function | `buildBottomRewardZones(game, maxPegY, canvasWidth, canvasHeight)` |  |
| `（未分组）` | drawBottomRewardZones | function | `drawBottomRewardZones(ctx, zones)` |  |
| `（未分组）` | buildFallbackMarbleQueue | function | `buildFallbackMarbleQueue(game)` |  |
| `（未分组）` | pickType | arrow | `pickType()` |  |
| `（未分组）` | phase_advanceWave | method | `phase_advanceWave()` |  |
| `（未分组）` | phase_switchPhase | method | `phase_switchPhase(newPhase)` |  |
| `（未分组）` | phase_startGatheringPhase | method | `phase_startGatheringPhase()` |  |
| `（未分组）` | baseDmg | arrow | `baseDmg(CONFIG && CONFIG.gameplay && CONFIG.gameplay.baseDamage)` |  |
| `（未分组）` | defaultRecipe | arrow | `defaultRecipe()` |  |
| `pachinko_board_layout` | phase_gathering_initPachinko_v2 | method | `phase_gathering_initPachinko_v2(shouldInherit = false)` |  |
| `pachinko_board_layout` | phase_gathering_initPachinko | method | `phase_gathering_initPachinko(shouldInherit = false)` |  |
| `pachinko_board_layout` | render_moduleEditorOverlay | method | `render_moduleEditorOverlay()` |  |
| `pachinko_board_layout` | phase_gathering_initPachinko_legacy | method | `phase_gathering_initPachinko_legacy(shouldInherit = false)` | ⚠️ 巨型函数，见下方内部节点 |
| `pachinko_board_layout` | replaceWithSpecial | arrow | `replaceWithSpecial(count, type)` |  |
| `pachinko_board_layout` | phase_startCombatPhase | method | `phase_startCombatPhase()` |  |
| `pachinko_board_layout` | announceBoss | arrow | `announceBoss()` |  |
| `pachinko_board_layout` | phase_gathering_createSession | method | `phase_gathering_createSession(marbleDef, marbleIndex)` |  |
| `pachinko_board_layout` | phase_recordPegAssimilation | method | `phase_recordPegAssimilation(peg, ballType, opts = {})` |  |
| `pachinko_board_layout` | phase_gathering_launchMarbleBatch | method | `phase_gathering_launchMarbleBatch(pos)` |  |
| `pachinko_board_layout` | phase_handleInputStart | method | `phase_handleInputStart(pos)` |  |
| `pachinko_board_layout` | phase_calcVenomEffectiveStacks | method | `phase_calcVenomEffectiveStacks(rawStacks)` |  |
| `pachinko_board_layout` | phase_playThawFeedback | method | `phase_playThawFeedback(enemy)` |  |
| `pachinko_board_layout` | phase_enemy_processTurn | method | `phase_enemy_processTurn(e)` | ⚠️ 巨型函数，暂无内部节点 |
| `pachinko_board_layout` | _applyIgnisPressurePulse | arrow | `_applyIgnisPressurePulse(label = '温压流彩')` |  |
| `pachinko_board_layout` | _addIgnisPressure | arrow | `_addIgnisPressure(rawAmount)` |  |
| `pachinko_board_layout` | _ventIgnisPressure | arrow | `_ventIgnisPressure()` |  |
| `pachinko_board_layout` | _processTempOnce | arrow | `_processTempOnce()` |  |
| `pachinko_board_layout` | phase_claimPendingRunes | method | `phase_claimPendingRunes()` |  |
| `pachinko_board_layout` | showRunewordHint | arrow | `showRunewordHint()` |  |
| `pachinko_board_layout` | phase_inWallClearTrigger | method | `phase_inWallClearTrigger()` |  |
| `pachinko_board_layout` | phase_enemy_startLogic | method | `phase_enemy_startLogic()` |  |
| `pachinko_board_layout` | phase_finalizeRound | method | `phase_finalizeRound()` | ⚠️ 巨型函数，见下方内部节点 |
| `pachinko_board_layout` | cancelHookContinuation | arrow | `cancelHookContinuation()` |  |
| `pachinko_board_layout` | continueAfterHooks | arrow | `continueAfterHooks()` |  |
| `pachinko_board_layout` | runContinuation | arrow | `runContinuation()` |  |
| `pachinko_board_layout` | phase_continueFinalizeRoundAfterRelicHooks | method | `phase_continueFinalizeRoundAfterRelicHooks()` |  |
| `pachinko_board_layout` | phase_playChargeUpgradeFX | method | `phase_playChargeUpgradeFX(leftoverCount = 1)` |  |
| `pachinko_board_layout` | secondWave | arrow | `secondWave()` |  |
| `pachinko_board_layout` | thirdWave | arrow | `thirdWave()` |  |
| `pachinko_board_layout` | smartScientific | method | `smartScientific(num, fractionDigits = 2)` |  |
| `pachinko_board_layout` | phase_tickRunShopStarterBoost | method | `phase_tickRunShopStarterBoost()` |  |
| `pachinko_board_layout` | phase_queueGreedyWheelPrelude | method | `phase_queueGreedyWheelPrelude(shot, spawnX, spawnY)` |  |
| `pachinko_board_layout` | phase_handleGreedyWheelQueueEvent | method | `phase_handleGreedyWheelQueueEvent(shot)` |  |
| `combat_update_timescale` | phase_combat_update | method | `phase_combat_update(timeScale)` | ⚠️ 巨型函数，见下方内部节点 |
| `combat_update_timescale` | cancelRuneFinalize | arrow | `cancelRuneFinalize()` |  |
| `combat_update_timescale` | finalizeAfterRuneClaim | arrow | `finalizeAfterRuneClaim()` |  |
| `combat_update_timescale` | runFinalize | arrow | `runFinalize()` |  |
| `combat_update_timescale` | render_combat_launcher | method | `render_combat_launcher(timeScale, entityShiftX, entityShiftY, idle = false)` |  |
| `combat_update_timescale` | phase_gathering_attemptComplete | method | `phase_gathering_attemptComplete()` |  |
| `gathering_update_balls` | phase_gathering_update | method | `phase_gathering_update(timeScale = 1)` | ⚠️ 巨型函数，见下方内部节点 |
| `gathering_update_balls` | _updateDropDistribution | method | `_updateDropDistribution(entryX)` |  |
| `gathering_update_balls` | _drawDropHeatmap | method | `_drawDropHeatmap(ctx)` |  |
| `gathering_update_balls` | phase_isEnemyClearable | method | `phase_isEnemyClearable(e)` |  |

## 巨型函数内部节点 (@section 标记)

### phase_gathering_initPachinko_legacy

| 节点标记 | 说明 |
|----------|------|
| `@section:pachinko_slot_setup` | 底部槽位配置与属性分配 |
| `@section:pachinko_inherit_state` | 继承上局状态（符文/弹珠/加成） |
| `@section:pachinko_special_pegs` | 特殊钉子生成（布局角色分配） |
| `@section:pachinko_ui_init` | 弹珠台 UI 初始化与事件绑定 |

### phase_enemy_processTurn

> **缺少 @section 标记**：建议补充内部导航节点。

### phase_finalizeRound

| 节点标记 | 说明 |
|----------|------|
| `@section:finalize_guard_snapshot` | 幂等闸门与战场快照 |
| `@section:finalize_pressure_relief` | 劣势补偿与敌军增援 |
| `@section:finalize_next_wave` | 下一回合波次生成 |
| `@section:finalize_round_decay` | 跨回合增益递减 |
| `@section:finalize_round_hooks` | 回合递增与遗物钩子 |

### phase_combat_update

| 节点标记 | 说明 |
|----------|------|
| `@section:combat_update_entities` | 实体批量更新（敌人/子弹/特效） |
| `@section:combat_update_collision` | 碰撞检测与伤害结算调度 |
| `@section:combat_update_wave_logic` | 波次推进与 Boss 生成判断 |
| `@section:combat_update_ui_sync` | 战斗 HUD 同步更新 |
| `@section:combat_update_phase_end` | 战斗结束条件检查与阶段切换 |

### phase_gathering_update

| 节点标记 | 说明 |
|----------|------|
| `@section:gathering_update_slots` | 槽位触发检测与属性收集 |
| `@section:gathering_update_complete` | 收集完成判断与结算触发 |
| `@section:gathering_update_ui` | 收集阶段 HUD 实时更新 |
