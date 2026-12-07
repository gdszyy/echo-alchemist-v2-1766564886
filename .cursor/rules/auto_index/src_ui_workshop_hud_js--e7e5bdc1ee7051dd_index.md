# src/ui/workshop_hud.js 函数索引

> code-indexer 2.3.0 | 总行数: 914 | 函数数: 35 | 语言: javascript
> Source SHA256: `fd0938e84de9d7fdf5b848dd313096b8858fdf227de2d9dde9254c9eef2006a8`
> **本文件由 code-indexer 脚本自动生成，严禁手动编辑。**

## 函数列表

> 定位方式：先按“模块”搜索 `@section`，再在源文件中搜索函数名。

| 模块 | 函数名 | 类型 | 签名 | 备注 |
|------|--------|------|------|------|
| `（未分组）` | escapeHtml | function | `escapeHtml(value)` |  |
| `（未分组）` | isEditableTarget | function | `isEditableTarget(target)` |  |
| `（未分组）` | clonePack | function | `clonePack(pack)` |  |
| `（未分组）` | workshopEffectiveOldAmmo | function | `workshopEffectiveOldAmmo(game, state)` |  |
| `（未分组）` | workshopPackageOwnership | function | `workshopPackageOwnership(state)` |  |
| `（未分组）` | workshopLaunchLabel | function | `workshopLaunchLabel(state, width)` |  |
| `（未分组）` | runWithVariableMarbleCap | function | `runWithVariableMarbleCap(marbleCount, fn)` |  |
| `（未分组）` | scoreRecipeForAutoEquip | function | `scoreRecipeForAutoEquip(recipe)` |  |
| `（未分组）` | partitionExcessRecipesForMagazine | function | `partitionExcessRecipesForMagazine(recipes, cap = 3)` |  |
| `（未分组）` | workshop_resetRunState | method | `workshop_resetRunState()` |  |
| `（未分组）` | workshop_restorePersistedState | method | `workshop_restorePersistedState(pending, active, options = {})` |  |
| `（未分组）` | workshop_enqueuePack | method | `workshop_enqueuePack(pack = {}, options = {})` |  |
| `（未分组）` | workshop_hasPendingPacks | method | `workshop_hasPendingPacks()` |  |
| `（未分组）` | workshop_ensureActiveForGathering | method | `workshop_ensureActiveForGathering(source = 'legacy_save')` |  |
| `（未分组）` | workshop_resolvePotionBeforeCombat | method | `workshop_resolvePotionBeforeCombat(key, retry)` |  |
| `（未分组）` | workshop_startPack | method | `workshop_startPack(pack, options = {})` |  |
| `（未分组）` | workshop_startNextPack | method | `workshop_startNextPack(options = {})` |  |
| `（未分组）` | workshop_handleSafeBoundary | method | `workshop_handleSafeBoundary()` |  |
| `（未分组）` | workshop_acceptBoundaryGrind | method | `workshop_acceptBoundaryGrind()` |  |
| `（未分组）` | workshop_deferAndContinue | method | `workshop_deferAndContinue()` |  |
| `（未分组）` | workshop_selectLaunchX | method | `workshop_selectLaunchX(x, guide = null)` |  |
| `（未分组）` | workshop_finishAimSelection | method | `workshop_finishAimSelection()` |  |
| `（未分组）` | workshop_skipInitialRevealAndLaunch | method | `workshop_skipInitialRevealAndLaunch()` |  |
| `（未分组）` | workshop_resumeRegrindThrow | method | `workshop_resumeRegrindThrow(options = {})` |  |
| `（未分组）` | workshop_requestLaunch | method | `workshop_requestLaunch()` |  |
| `（未分组）` | workshop_markSettled | method | `workshop_markSettled()` |  |
| `（未分组）` | workshop_confirmEmplace | method | `workshop_confirmEmplace()` |  |
| `（未分组）` | workshop_openEditor | method | `workshop_openEditor()` |  |
| `（未分组）` | workshop_syncEditorAvailability | method | `workshop_syncEditorAvailability()` |  |
| `（未分组）` | workshop_isInteractionLocked | method | `workshop_isInteractionLocked({ allowInitialReveal = false } = {})` |  |
| `（未分组）` | workshop_drawLaunchMarker | method | `workshop_drawLaunchMarker(ctx = this.ctx)` |  |
| `（未分组）` | workshop_hideHud | method | `workshop_hideHud()` |  |
| `（未分组）` | workshop_handleAction | method | `workshop_handleAction(action)` |  |
| `（未分组）` | workshop_ensureHudBinding | method | `workshop_ensureHudBinding()` |  |
| `（未分组）` | workshop_renderHud | method | `workshop_renderHud()` |  |
