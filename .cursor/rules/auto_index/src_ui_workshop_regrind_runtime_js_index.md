# src\ui\workshop_regrind_runtime.js 函数索引

> 自动生成于 2026-12-04 | 总行数: 572 | 函数数: 40 | 语言: javascript
> **本文件由 code-indexer 脚本自动生成，严禁手动编辑。**

## 函数列表

> 定位方式：在源文件中 `grep -n "函数名"` 即可跳转，行号不在此列出（行号随代码变化而失效）。

| 函数名 | 类型 | 签名 | 备注 |
|--------|------|------|------|
| workshopCheckpointStore | function | `workshopCheckpointStore()` |  |
| readWorkshopTiltTrace | function | `readWorkshopTiltTrace(identity)` |  |
| saveWorkshopTiltTrace | function | `saveWorkshopTiltTrace(trace)` |  |
| saveOriginalPegs | function | `saveOriginalPegs(pegs)` |  |
| restoreOriginalPegs | function | `restoreOriginalPegs(saved)` |  |
| serializeMarble | function | `serializeMarble(marble)` |  |
| hydrateMarble | function | `hydrateMarble(raw)` |  |
| migrateLegacyStarter | function | `migrateLegacyStarter(state)` |  |
| isWorkshopLockedThrow | function | `isWorkshopLockedThrow(state)` |  |
| normalizeWorkshopBattle | function | `normalizeWorkshopBattle(raw, round)` |  |
| workshop_resetRegrindState | method | `workshop_resetRegrindState()` |  |
| workshop_restoreRun | method | `workshop_restoreRun(raw, rawBattle, savedAt, checkpoint)` |  |
| workshop_publishAvailability | method | `workshop_publishAvailability()` |  |
| workshop_getRegrindAvailability | method | `workshop_getRegrindAvailability()` |  |
| workshop_markRoundShot | method | `workshop_markRoundShot()` |  |
| workshop_reserveRegrind | method | `workshop_reserveRegrind()` |  |
| workshop_cancelRegrindReservation | method | `workshop_cancelRegrindReservation()` |  |
| workshop_rechargeOldAmmo | method | `workshop_rechargeOldAmmo()` |  |
| workshop_applyRegrindToMagazine | method | `workshop_applyRegrindToMagazine()` |  |
| workshop_recordPackGrind | method | `workshop_recordPackGrind()` |  |
| workshop_finishPackOverlay | method | `workshop_finishPackOverlay(ammo = this.ammoQueue)` |  |
| workshop_getBaseMagazineForPack | method | `workshop_getBaseMagazineForPack()` |  |
| workshop_returnAfterPack | method | `workshop_returnAfterPack(ammo)` |  |
| workshop_keepLegacyAmmoAfterPack | method | `workshop_keepLegacyAmmoAfterPack()` |  |
| workshop_getDurableAmmo | method | `workshop_getDurableAmmo(recipes)` |  |
| workshop_captureBattle | method | `workshop_captureBattle()` |  |
| workshop_returnToBattle | method | `workshop_returnToBattle(ammo = this._workshopBattleReturn?.ammo, confirmedRun = this.workshopRun)` |  |
| workshop_openRegrind | method | `workshop_openRegrind()` |  |
| workshop_selectRegrindSlot | method | `workshop_selectRegrindSlot(index)` |  |
| workshop_cancelRegrind | method | `workshop_cancelRegrind()` |  |
| workshop_finishRegrind | method | `workshop_finishRegrind(useNew)` |  |
| workshop_openPendingPack | method | `workshop_openPendingPack()` |  |
| workshop_addsPackGuidance | method | `workshop_addsPackGuidance()` |  |
| workshop_buildRegrindBoard | method | `workshop_buildRegrindBoard()` |  |
| workshop_regrindLaunches | method | `workshop_regrindLaunches()` |  |
| workshop_startLockedThrow | method | `workshop_startLockedThrow()` |  |
| workshop_resumeRegrindThrow | method | `workshop_resumeRegrindThrow({ restored = false } = {})` |  |
| workshop_setManualTiltTarget | method | `workshop_setManualTiltTarget(x, y)` |  |
| workshop_simulationTilt | method | `workshop_simulationTilt()` |  |
| workshop_fastForwardRegrind | method | `workshop_fastForwardRegrind()` |  |
