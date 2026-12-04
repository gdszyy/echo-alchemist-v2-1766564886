# src\ui\workshop_hud.js 函数索引

> 自动生成于 2026-12-05 | 总行数: 758 | 函数数: 31 | 语言: javascript
> **本文件由 code-indexer 脚本自动生成，严禁手动编辑。**

## 函数列表

> 定位方式：在源文件中 `grep -n "函数名"` 即可跳转，行号不在此列出（行号随代码变化而失效）。

| 函数名 | 类型 | 签名 | 备注 |
|--------|------|------|------|
| escapeHtml | function | `escapeHtml(value)` |  |
| isEditableTarget | function | `isEditableTarget(target)` |  |
| clonePack | function | `clonePack(pack)` |  |
| workshopEffectiveOldAmmo | function | `workshopEffectiveOldAmmo(game, state)` |  |
| workshopPackageOwnership | function | `workshopPackageOwnership(state)` |  |
| workshopLaunchLabel | function | `workshopLaunchLabel(state, width)` |  |
| workshop_resetRunState | method | `workshop_resetRunState()` |  |
| workshop_restorePersistedState | method | `workshop_restorePersistedState(pending, active, options = {})` |  |
| workshop_enqueuePack | method | `workshop_enqueuePack(pack = {}, options = {})` |  |
| workshop_hasPendingPacks | method | `workshop_hasPendingPacks()` |  |
| workshop_ensureActiveForGathering | method | `workshop_ensureActiveForGathering(source = 'legacy_save')` |  |
| workshop_resolvePotionBeforeCombat | method | `workshop_resolvePotionBeforeCombat(key, retry)` |  |
| workshop_startPack | method | `workshop_startPack(pack, options = {})` |  |
| workshop_startNextPack | method | `workshop_startNextPack(options = {})` |  |
| workshop_handleSafeBoundary | method | `workshop_handleSafeBoundary()` |  |
| workshop_acceptBoundaryGrind | method | `workshop_acceptBoundaryGrind()` |  |
| workshop_deferAndContinue | method | `workshop_deferAndContinue()` |  |
| workshop_selectLaunchX | method | `workshop_selectLaunchX(x, guide = null)` |  |
| workshop_finishAimSelection | method | `workshop_finishAimSelection()` |  |
| workshop_skipInitialRevealAndLaunch | method | `workshop_skipInitialRevealAndLaunch()` |  |
| workshop_requestLaunch | method | `workshop_requestLaunch()` |  |
| workshop_markSettled | method | `workshop_markSettled()` |  |
| workshop_confirmEmplace | method | `workshop_confirmEmplace()` |  |
| workshop_openEditor | method | `workshop_openEditor()` |  |
| workshop_syncEditorAvailability | method | `workshop_syncEditorAvailability()` |  |
| workshop_isInteractionLocked | method | `workshop_isInteractionLocked({ allowInitialReveal = false } = {})` |  |
| workshop_drawLaunchMarker | method | `workshop_drawLaunchMarker(ctx = this.ctx)` |  |
| workshop_hideHud | method | `workshop_hideHud()` |  |
| workshop_handleAction | method | `workshop_handleAction(action)` |  |
| workshop_ensureHudBinding | method | `workshop_ensureHudBinding()` |  |
| workshop_renderHud | method | `workshop_renderHud()` |  |
