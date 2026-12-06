# src/ui/workshop_regrind_runtime.js 函数索引

> code-indexer 2.3.0 | 总行数: 575 | 函数数: 39 | 语言: javascript
> Source SHA256: `e3968c9a47fd8875bd8dd2048f7da1e46d0cde006d18ab2daf01f98de7dcbc0b`
> **本文件由 code-indexer 脚本自动生成，严禁手动编辑。**

## 函数列表

> 定位方式：先按“模块”搜索 `@section`，再在源文件中搜索函数名。

| 模块 | 函数名 | 类型 | 签名 | 备注 |
|------|--------|------|------|------|
| `（未分组）` | workshopCheckpointStore | function | `workshopCheckpointStore()` |  |
| `（未分组）` | readWorkshopTiltTrace | function | `readWorkshopTiltTrace(identity)` |  |
| `（未分组）` | saveWorkshopTiltTrace | function | `saveWorkshopTiltTrace(trace)` |  |
| `（未分组）` | saveOriginalPegs | function | `saveOriginalPegs(pegs)` |  |
| `（未分组）` | restoreOriginalPegs | function | `restoreOriginalPegs(saved)` |  |
| `（未分组）` | serializeMarble | function | `serializeMarble(marble)` |  |
| `（未分组）` | hydrateMarble | function | `hydrateMarble(raw)` |  |
| `（未分组）` | migrateLegacyStarter | function | `migrateLegacyStarter(state)` |  |
| `（未分组）` | isWorkshopLockedThrow | function | `isWorkshopLockedThrow(state)` |  |
| `（未分组）` | normalizeWorkshopBattle | function | `normalizeWorkshopBattle(raw, round)` |  |
| `（未分组）` | workshop_resetRegrindState | method | `workshop_resetRegrindState()` |  |
| `（未分组）` | workshop_restoreRun | method | `workshop_restoreRun(raw, rawBattle, savedAt, checkpoint)` |  |
| `（未分组）` | workshop_publishAvailability | method | `workshop_publishAvailability()` |  |
| `（未分组）` | workshop_getRegrindAvailability | method | `workshop_getRegrindAvailability()` |  |
| `（未分组）` | workshop_markRoundShot | method | `workshop_markRoundShot()` |  |
| `（未分组）` | workshop_reserveRegrind | method | `workshop_reserveRegrind()` |  |
| `（未分组）` | workshop_cancelRegrindReservation | method | `workshop_cancelRegrindReservation()` |  |
| `（未分组）` | workshop_rechargeOldAmmo | method | `workshop_rechargeOldAmmo()` |  |
| `（未分组）` | workshop_recordPackGrind | method | `workshop_recordPackGrind()` |  |
| `（未分组）` | workshop_finishPackOverlay | method | `workshop_finishPackOverlay(ammo = this.ammoQueue, oldCards = [], retained = [])` |  |
| `（未分组）` | workshop_getBaseMagazineForPack | method | `workshop_getBaseMagazineForPack()` |  |
| `（未分组）` | workshop_returnAfterPack | method | `workshop_returnAfterPack(ammo, oldCards = [], retained = [])` |  |
| `（未分组）` | workshop_keepLegacyAmmoAfterPack | method | `workshop_keepLegacyAmmoAfterPack()` |  |
| `（未分组）` | workshop_captureBattle | method | `workshop_captureBattle()` |  |
| `（未分组）` | workshop_returnToBattle | method | `workshop_returnToBattle(ammo = this._workshopBattleReturn?.ammo, confirmedRun = this.workshopRun, source = 'bench-return')` |  |
| `（未分组）` | workshop_openRegrind | method | `workshop_openRegrind()` |  |
| `（未分组）` | workshop_selectRegrindSlot | method | `workshop_selectRegrindSlot(index)` |  |
| `（未分组）` | workshop_cancelRegrind | method | `workshop_cancelRegrind()` |  |
| `（未分组）` | workshop_finishRegrind | method | `workshop_finishRegrind(useNew)` |  |
| `（未分组）` | workshop_openPendingPack | method | `workshop_openPendingPack()` |  |
| `（未分组）` | workshop_addsPackGuidance | method | `workshop_addsPackGuidance()` |  |
| `（未分组）` | workshop_buildRegrindBoard | method | `workshop_buildRegrindBoard()` |  |
| `（未分组）` | workshop_regrindTargets | method | `workshop_regrindTargets()` |  |
| `（未分组）` | workshop_regrindLaunches | method | `workshop_regrindLaunches()` |  |
| `（未分组）` | workshop_startLockedThrow | method | `workshop_startLockedThrow()` |  |
| `（未分组）` | workshop_resumeRegrindThrow | method | `workshop_resumeRegrindThrow({ restored = false } = {})` |  |
| `（未分组）` | workshop_setManualTiltTarget | method | `workshop_setManualTiltTarget(x, y)` |  |
| `（未分组）` | workshop_simulationTilt | method | `workshop_simulationTilt()` |  |
| `（未分组）` | workshop_fastForwardRegrind | method | `workshop_fastForwardRegrind()` |  |
