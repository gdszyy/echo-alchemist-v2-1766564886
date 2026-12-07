# src/game_system.js 函数索引

> code-indexer 2.3.0 | 总行数: 5966 | 函数数: 147 | 语言: javascript
> Source SHA256: `191e6478beb70a7d0b5287683826395e0393eedec64b85d9024c3484c4db722c`
> **本文件由 code-indexer 脚本自动生成，严禁手动编辑。**

**巨型函数警告**: 本文件包含 7 个超过 200 行的函数。

## 模块导航 (@section)

> AI 定位顺序：先搜索模块锚点，再在该模块的函数范围内搜索具体函数；索引不固化行号。

| 模块 | 职责 | 函数范围 | 函数数 | 定位锚点 |
|------|------|----------|--------|----------|
| `resolver_reward_animation` | 奖励动画与延迟续接 | `deactivateFieldLoot` → `_calcDesperationMult` | 63 | `@section:resolver_reward_animation` |

## 函数列表

> 定位方式：先按“模块”搜索 `@section`，再在源文件中搜索函数名。

| 模块 | 函数名 | 类型 | 签名 | 备注 |
|------|--------|------|------|------|
| `（未分组）` | createRunId | function | `createRunId()` |  |
| `（未分组）` | getSavedRunId | function | `getSavedRunId(state)` |  |
| `（未分组）` | _encodeRoundBoostMap | function | `_encodeRoundBoostMap(source)` |  |
| `（未分组）` | _decodeRoundBoostMap | function | `_decodeRoundBoostMap(source)` |  |
| `（未分组）` | _isValidRoundBoostMap | function | `_isValidRoundBoostMap(source)` |  |
| `（未分组）` | _potionAlchemyFingerprint | function | `_potionAlchemyFingerprint(state)` |  |
| `（未分组）` | runeKeys | arrow | `runeKeys(entries)` |  |
| `（未分组）` | _getRoundStartBossThreat | function | `_getRoundStartBossThreat(game)` |  |
| `（未分组）` | sys_captureLifecycleToken | method | `sys_captureLifecycleToken(options = {})` |  |
| `（未分组）` | sys_isLifecycleTokenCurrent | method | `sys_isLifecycleTokenCurrent(token)` |  |
| `（未分组）` | sys_scheduleLifecycleTimeout | method | `sys_scheduleLifecycleTimeout(callback, delayMs = 0, options = {})` |  |
| `（未分组）` | sys_scheduleLifecycleFrame | method | `sys_scheduleLifecycleFrame(callback, options = {})` |  |
| `（未分组）` | sys_cancelLifecycleTimeout | method | `sys_cancelLifecycleTimeout(timeoutId)` |  |
| `（未分组）` | sys_runOrDeferLifecycleContinuation | method | `sys_runOrDeferLifecycleContinuation(key, callback, options = {})` |  |
| `（未分组）` | cancel | arrow | `cancel()` |  |
| `（未分组）` | sys_flushDeferredLifecycleContinuations | method | `sys_flushDeferredLifecycleContinuations()` |  |
| `（未分组）` | sys_invalidateRunLifecycle | method | `sys_invalidateRunLifecycle(reason = 'reset')` |  |
| `（未分组）` | sys_acquirePauseLease | method | `sys_acquirePauseLease(ownerId)` |  |
| `（未分组）` | sys_releasePauseLease | method | `sys_releasePauseLease(token)` |  |
| `（未分组）` | sys_hasPendingPotionAlchemyDraft | method | `sys_hasPendingPotionAlchemyDraft()` |  |
| `（未分组）` | sys_deferPotionBlockedContinuation | method | `sys_deferPotionBlockedContinuation(key, callback, options = {})` |  |
| `（未分组）` | sys_retryPotionBlockedContinuation | method | `sys_retryPotionBlockedContinuation()` |  |
| `（未分组）` | sys_loop | method | `sys_loop()` | ⚠️ 巨型函数，暂无内部节点 |
| `（未分组）` | sys_setupVisibilityHandling | method | `sys_setupVisibilityHandling()` |  |
| `（未分组）` | sys_resize | method | `sys_resize({ measureCombatEntry = false } = {})` |  |
| `（未分组）` | sys_getCombatBounds | method | `sys_getCombatBounds()` |  |
| `（未分组）` | sys_getCombatColumnCenterX | method | `sys_getCombatColumnCenterX(col, spanCols = 1)` |  |
| `（未分组）` | sys_initGameStart | method | `sys_initGameStart()` |  |
| `（未分组）` | sys_resetGame | method | `sys_resetGame()` | ⚠️ 巨型函数，见下方内部节点 |
| `（未分组）` | sys_loadSaveData | method | `sys_loadSaveData()` |  |
| `（未分组）` | sys_saveData | method | `sys_saveData(account = this.saveData)` |  |
| `（未分组）` | sys_migrateLegacyElementRunes | method | `sys_migrateLegacyElementRunes()` |  |
| `（未分组）` | sys_settleRunElementRunes | method | `sys_settleRunElementRunes({ round, outcome, fragmentCredit = 0 })` |  |
| `（未分组）` | sys_setPerfQuality | method | `sys_setPerfQuality(level)` |  |
| `（未分组）` | sys_setupInputs | method | `sys_setupInputs()` |  |
| `（未分组）` | getPos | arrow | `getPos(e)` |  |
| `（未分组）` | contact | arrow | `contact(e.touches && e.touches.length > 0)` |  |
| `（未分组）` | syncSpeedButton | arrow | `syncSpeedButton()` |  |
| `（未分组）` | enableGyro | arrow | `async enableGyro()` |  |
| `（未分组）` | initialClickHandler | arrow | `initialClickHandler()` |  |
| `（未分组）` | applyPegboardKeyTilt | arrow | `applyPegboardKeyTilt()` |  |
| `（未分组）` | sys_initSelectionPhase | method | `sys_initSelectionPhase()` |  |
| `（未分组）` | sys_initReplaceAmmoPhase | method | `sys_initReplaceAmmoPhase()` |  |
| `（未分组）` | newRecipes | arrow | `newRecipes(this.ammoQueue || [])` |  |
| `（未分组）` | chargedRecipes | arrow | `chargedRecipes(this._chargedAmmoQueue || [])` |  |
| `（未分组）` | bulletCap | arrow | `bulletCap(CONFIG.gameplay.selectionReq || 3)` |  |
| `（未分组）` | _signatureOf | arrow | `_signatureOf(r)` |  |
| `（未分组）` | sys_confirmReplaceAmmo | method | `sys_confirmReplaceAmmo()` |  |
| `（未分组）` | _sigOf | arrow | `_sigOf(r)` |  |
| `（未分组）` | sys_skipReplaceAmmo | method | `sys_skipReplaceAmmo()` |  |
| `（未分组）` | _sigOf | arrow | `_sigOf(r)` |  |
| `（未分组）` | _proceedToFateMomentSelection | method | `_proceedToFateMomentSelection()` |  |
| `（未分组）` | sys_skipGrindGetRune | method | `sys_skipGrindGetRune()` |  |
| `（未分组）` | sys_skipChaosEssenceUpgrade | method | `sys_skipChaosEssenceUpgrade()` |  |
| `（未分组）` | applyUpgrade | arrow | `applyUpgrade(chosenPlan = 'focus')` |  |
| `（未分组）` | sys_runInWallClearLottery | method | `sys_runInWallClearLottery(chargedSnapshot, bonusCount = 0, onComplete)` |  |
| `（未分组）` | applyUpgrade | arrow | `applyUpgrade(chosenPlan = 'focus')` |  |
| `（未分组）` | sys_queueRoundStartReward | method | `sys_queueRoundStartReward(reward = {})` |  |
| `（未分组）` | sys_completeRoundStartReward | method | `sys_completeRoundStartReward(rewardId)` |  |
| `（未分组）` | sys_rollMarblePackTypes | method | `sys_rollMarblePackTypes(packId = 'mixed', count = CONFIG.gameplay.selectionReq || 3)` |  |
| `（未分组）` | sys_startMarblePackGrind | method | `sys_startMarblePackGrind(reward = {})` |  |
| `（未分组）` | sys_grantRunResourcePack | method | `sys_grantRunResourcePack(reward = {})` |  |
| `（未分组）` | sys_determineEnemyReward | method | `sys_determineEnemyReward(enemy, isRowRepresentative = false)` | ⚠️ 巨型函数，见下方内部节点 |
| `（未分组）` | sys_preCalcEnemyRewardType | method | `sys_preCalcEnemyRewardType(enemy)` |  |
| `（未分组）` | sys_dispatchEnemyDeathLoot | method | `sys_dispatchEnemyDeathLoot(enemy)` |  |
| `（未分组）` | sys_tryQueueEnemyRoundReward | method | `sys_tryQueueEnemyRoundReward(enemy)` |  |
| `（未分组）` | sys_initRunShopSchedule | method | `sys_initRunShopSchedule()` |  |
| `（未分组）` | sys_rollNextRunShopRound | method | `sys_rollNextRunShopRound(fromRound = this.round || 1)` |  |
| `（未分组）` | sys_activateRunShopVisit | method | `sys_activateRunShopVisit(round = this.round || 1)` |  |
| `（未分组）` | sys_updateRunShopScheduleForRound | method | `sys_updateRunShopScheduleForRound()` |  |
| `（未分组）` | sys_isRunShopActive | method | `sys_isRunShopActive()` |  |
| `（未分组）` | sys_getRunShopScheduleState | method | `sys_getRunShopScheduleState()` |  |
| `（未分组）` | combat_clearSlowMotion | method | `combat_clearSlowMotion()` |  |
| `（未分组）` | combat_triggerBigDamageSlowMo | method | `combat_triggerBigDamageSlowMo(burstDamage = 0, attrType = 'damage', customLabel = null, options = null)` |  |
| `（未分组）` | sys_maybeOfferRunShopBeforeRoundStart | method | `sys_maybeOfferRunShopBeforeRoundStart()` |  |
| `（未分组）` | sys_getUpcomingBossIntel | method | `sys_getUpcomingBossIntel()` |  |
| `（未分组）` | sys_pickCounterRuneForBoss | method | `sys_pickCounterRuneForBoss(intel = null)` |  |
| `（未分组）` | sys_grantCounterRuneForUpcomingBoss | method | `sys_grantCounterRuneForUpcomingBoss(preferredRune = null)` |  |
| `（未分组）` | sys_getStandaloneAmmoFusionContext | method | `sys_getStandaloneAmmoFusionContext()` |  |
| `（未分组）` | sys_openStandaloneAmmoFusion | method | `sys_openStandaloneAmmoFusion(options = {})` |  |
| `（未分组）` | sys_checkGrantFirstRefineTicket | method | `sys_checkGrantFirstRefineTicket(completedRound = null)` |  |
| `（未分组）` | sys_startRoundStartResolver | method | `sys_startRoundStartResolver()` | ⚠️ 巨型函数，见下方内部节点 |
| `（未分组）` | isCurrent | arrow | `isCurrent()` |  |
| `（未分组）` | finishReward | arrow | `finishReward()` |  |
| `resolver_reward_animation` | deactivateFieldLoot | arrow | `deactivateFieldLoot()` |  |
| `resolver_reward_animation` | item | arrow | `item(this.fieldLootItems || [])` |  |
| `resolver_reward_animation` | playRewardAnimation | arrow | `playRewardAnimation(callback)` |  |
| `resolver_reward_animation` | cancelRewardContinuation | arrow | `cancelRewardContinuation()` |  |
| `resolver_reward_animation` | continueAfterAnimation | arrow | `continueAfterAnimation()` |  |
| `resolver_reward_animation` | showRelic | arrow | `showRelic()` |  |
| `resolver_reward_animation` | sys_continueRoundStartResolver | method | `sys_continueRoundStartResolver(rewardId = null)` |  |
| `resolver_reward_animation` | sys_showRoundStartBanner | method | `sys_showRoundStartBanner()` |  |
| `resolver_reward_animation` | cleanupBanner | arrow | `cleanupBanner()` |  |
| `resolver_reward_animation` | cancelBanner | arrow | `cancelBanner()` |  |
| `resolver_reward_animation` | finishBanner | arrow | `finishBanner()` |  |
| `resolver_reward_animation` | runFinishBanner | arrow | `runFinishBanner()` |  |
| `resolver_reward_animation` | sys_toggleMarbleSelection | method | `sys_toggleMarbleSelection(idx, cardEl)` |  |
| `resolver_reward_animation` | sys_resetMultiplier | method | `sys_resetMultiplier()` |  |
| `resolver_reward_animation` | sys_initRecipeHUD | method | `sys_initRecipeHUD()` |  |
| `resolver_reward_animation` | sys_toggleHud | method | `sys_toggleHud()` |  |
| `resolver_reward_animation` | data_clearProjectiles | method | `data_clearProjectiles()` |  |
| `resolver_reward_animation` | triggerScreenShake | method | `triggerScreenShake(amount)` |  |
| `resolver_reward_animation` | triggerScreenShakeAdvanced | method | `triggerScreenShakeAdvanced(amplitude, duration)` |  |
| `resolver_reward_animation` | drawWindTunnelFlow | method | `drawWindTunnelFlow(rect, isHorizontal)` |  |
| `resolver_reward_animation` | checkLineIntersection | method | `checkLineIntersection(a, b, c, d)` |  |
| `resolver_reward_animation` | cross | arrow | `cross(x, y, z)` |  |
| `resolver_reward_animation` | isBowtieShape | method | `isBowtieShape(anchors)` |  |
| `resolver_reward_animation` | getLineIntersectionPoint | method | `getLineIntersectionPoint(a, b, c, d)` |  |
| `resolver_reward_animation` | input_getTiltOffset | method | `input_getTiltOffset()` |  |
| `resolver_reward_animation` | input_handleOrientation | method | `input_handleOrientation(e)` |  |
| `resolver_reward_animation` | sys_syncPegboard3DTilt | method | `sys_syncPegboard3DTilt()` |  |
| `resolver_reward_animation` | stopDockLeak | arrow | `stopDockLeak(e)` |  |
| `resolver_reward_animation` | setManualTilt | arrow | `setManualTilt(nx)` |  |
| `resolver_reward_animation` | updateFromClientX | arrow | `updateFromClientX(cx)` |  |
| `resolver_reward_animation` | norm | arrow | `norm((cx - r.left) / r.width)` |  |
| `resolver_reward_animation` | endTrack | arrow | `endTrack(e)` |  |
| `resolver_reward_animation` | down | arrow | `down(e)` |  |
| `resolver_reward_animation` | up | arrow | `up()` |  |
| `resolver_reward_animation` | _isRuneLauncherOpen | method | `_isRuneLauncherOpen()` |  |
| `resolver_reward_animation` | input_getEventIdentity | method | `input_getEventIdentity(e)` |  |
| `resolver_reward_animation` | input_isMatchingActiveInteraction | method | `input_isMatchingActiveInteraction(e)` |  |
| `resolver_reward_animation` | input_finishActiveInteraction | method | `input_finishActiveInteraction(pos, e, options = {})` |  |
| `resolver_reward_animation` | input_cancelActiveInteraction | method | `input_cancelActiveInteraction(e, options = {})` |  |
| `resolver_reward_animation` | input_handleInputStart | method | `input_handleInputStart(pos, e)` |  |
| `resolver_reward_animation` | input_handleInputMove | method | `input_handleInputMove(pos, e)` |  |
| `resolver_reward_animation` | input_handleInputEnd | method | `input_handleInputEnd(pos, e)` |  |
| `resolver_reward_animation` | input_handleInputCancel | method | `input_handleInputCancel(e)` |  |
| `resolver_reward_animation` | input_checkDefeat | method | `input_checkDefeat()` |  |
| `resolver_reward_animation` | input_findBreachingEnemy | method | `input_findBreachingEnemy()` |  |
| `resolver_reward_animation` | _triggerPityDrop | method | `_triggerPityDrop(bossEnemy)` |  |
| `resolver_reward_animation` | _sys_hasRunSaveBlockers | method | `_sys_hasRunSaveBlockers()` |  |
| `resolver_reward_animation` | sys_getRunSavePoint | method | `sys_getRunSavePoint({ pauseMenu = false, resumeWorkshopCombat = false } = {})` |  |
| `resolver_reward_animation` | sys_resumeCombatCheckpoint | method | `sys_resumeCombatCheckpoint()` |  |
| `resolver_reward_animation` | sys_validateRunStatePayload | method | `sys_validateRunStatePayload(state)` | ⚠️ 巨型函数，暂无内部节点 |
| `resolver_reward_animation` | sys_getRunStateSummary | method | `sys_getRunStateSummary(options = {})` |  |
| `resolver_reward_animation` | sys_commitFirstShotCharge | method | `sys_commitFirstShotCharge(retainedBonus)` |  |
| `resolver_reward_animation` | sys_commitWorkshopPurchase | method | `sys_commitWorkshopPurchase(operation = {})` |  |
| `resolver_reward_animation` | sys_discardWorkshopPurchase | method | `sys_discardWorkshopPurchase(operationId)` |  |
| `resolver_reward_animation` | sys_applyWorkshopPurchaseJournal | method | `sys_applyWorkshopPurchaseJournal(checkpointState)` |  |
| `resolver_reward_animation` | _sys_saveLauncherAtCombatCheckpoint | method | `_sys_saveLauncherAtCombatCheckpoint({ runeLoadoutBefore, potionAlchemyBefore, equippedSkillsBefore })` |  |
| `resolver_reward_animation` | sys_saveRunState | method | `sys_saveRunState(options = {})` | ⚠️ 巨型函数，见下方内部节点 |
| `resolver_reward_animation` | sys_clearRunState | method | `sys_clearRunState()` |  |
| `resolver_reward_animation` | sys_hasRunState | method | `sys_hasRunState()` |  |
| `resolver_reward_animation` | sys_loadRunState | method | `sys_loadRunState()` | ⚠️ 巨型函数，见下方内部节点 |
| `resolver_reward_animation` | restoreRuneGrid | arrow | `restoreRuneGrid()` |  |
| `resolver_reward_animation` | input_checkEnemyHover | method | `input_checkEnemyHover(pos)` |  |
| `resolver_reward_animation` | _calcDesperationMult | method | `_calcDesperationMult()` |  |

## 巨型函数内部节点 (@section 标记)

### sys_loop

> **缺少 @section 标记**：建议补充内部导航节点。

### sys_resetGame

| 节点标记 | 说明 |
|----------|------|
| `@section:reset_lifecycle_pause` | 生命周期与暂停清理 |
| `@section:reset_run_progression` | 局内进度与选择态重置 |
| `@section:reset_runtime_entities` | 实体与运行态清空 |
| `@section:reset_rune_skill_state` | 符文技能状态重置 |
| `@section:reset_boss_difficulty` | Boss与难度状态重置 |
| `@section:reset_stats_modules_shop` | 统计模块与商店重置 |

### sys_determineEnemyReward

| 节点标记 | 说明 |
|----------|------|
| `@section:field_reward_density` | 第一步：统计场上奖励数量，达硬上限时直接返回 |
| `@section:power_pressure_eval` | 第二步：计算玩家战力比和踪迹血量，评估生存压力 |
| `@section:emergency_relief` | 第三步：生存压力超阈时强制标记遗物线索（紧急救援） |
| `@section:base_drop_chance` | 第四步：基础概率 = 基础值 + 回合加成 + 词缀加成 |
| `@section:dynamic_multiplier` | 第五步：战力/血量/密度四维动态倍率修正 |
| `@section:pity_guarantee` | 第六步：三回合平均伤害 vs 威胁HP保底判定（V3算法） |
| `@section:final_reward_type` | 第七步：随机判定奖励类型（遗物线索） |

### sys_startRoundStartResolver

| 节点标记 | 说明 |
|----------|------|
| `@section:resolver_preflight` | 重入守卫与队列清理 |
| `@section:resolver_terminal_route` | 空队列终点与横幅 |
| `@section:resolver_reward_identity` | 奖励身份与进度上下文 |
| `@section:resolver_atomic_commit` | 生命周期守卫与原子消费 |
| `@section:resolver_reward_routes` | 各奖励类型提交路由 |

### sys_validateRunStatePayload

> **缺少 @section 标记**：建议补充内部导航节点。

### sys_saveRunState

| 节点标记 | 说明 |
|----------|------|
| `@section:save_checkpoint_guard` | 安全点与恢复写守卫 |
| `@section:save_enemy_snapshot` | 敌人与碰撞状态快照 |
| `@section:save_board_snapshot` | 确定性钉盘几何快照 |
| `@section:save_queue_snapshot` | 弹珠与弹药队列快照 |
| `@section:save_state_payload` | 版本化运行态载荷 |
| `@section:save_atomic_commit` | 原子写入与结果反馈 |

### sys_loadRunState

| 节点标记 | 说明 |
|----------|------|
| `@section:load_preflight_reset` | 校验与安全重置 |
| `@section:load_core_progression` | 基础遗物符文选择态 |
| `@section:load_reward_director` | 奖励队列与导演状态 |
| `@section:load_modules_economy` | 模块商店技能与统计 |
| `@section:load_enemy_hydration` | 敌人与碰撞对象重建 |
| `@section:load_board_hydration` | 弹珠与确定性钉盘重建 |
| `@section:load_resume_route` | 安全点分流与界面恢复 |
| `@section:load_failure_recovery` | 失败后二次重置清档 |
