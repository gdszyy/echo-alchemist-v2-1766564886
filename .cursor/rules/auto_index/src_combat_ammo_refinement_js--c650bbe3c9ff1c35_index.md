# src/combat/ammo_refinement.js 函数索引

> code-indexer 2.3.0 | 总行数: 1230 | 函数数: 40 | 语言: javascript
> Source SHA256: `3c50e9970e10e551a230103bf757d472f50fd7e53fa7414828fb9fa50970acf3`
> **本文件由 code-indexer 脚本自动生成，严禁手动编辑。**

## 函数列表

> 定位方式：先按“模块”搜索 `@section`，再在源文件中搜索函数名。

| 模块 | 函数名 | 类型 | 签名 | 备注 |
|------|--------|------|------|------|
| `（未分组）` | safeRefineStorage | function | `safeRefineStorage()` |  |
| `（未分组）` | readPersistedDiscoveredForms | function | `readPersistedDiscoveredForms()` |  |
| `（未分组）` | writePersistedDiscoveredForms | function | `writePersistedDiscoveredForms(formKeys)` |  |
| `（未分组）` | getDiscoveredRefinementForms | function | `getDiscoveredRefinementForms(game = null)` |  |
| `（未分组）` | isRefinementFormDiscovered | function | `isRefinementFormDiscovered(game, formKey, recipe = null)` |  |
| `（未分组）` | markRefinementFormDiscovered | function | `markRefinementFormDiscovered(game, formKey)` |  |
| `（未分组）` | isRefinementFeatureUnlocked | function | `isRefinementFeatureUnlocked(game, context = null)` |  |
| `（未分组）` | round4 | function | `round4(n)` |  |
| `（未分组）` | clamp | function | `clamp(v, lo, hi)` |  |
| `（未分组）` | freezeTiers | function | `freezeTiers(t1, t2, t3)` |  |
| `（未分组）` | normalizeRefineFormKey | function | `normalizeRefineFormKey(formKey)` |  |
| `（未分组）` | ensureVaultArray | function | `ensureVaultArray(game)` |  |
| `（未分组）` | safeLayer | function | `safeLayer(recipe, key)` |  |
| `（未分组）` | isRefinableBulletObject | function | `isRefinableBulletObject(recipe)` |  |
| `（未分组）` | ensureRefineStruct | function | `ensureRefineStruct(recipe)` |  |
| `（未分组）` | getRefineRank | function | `getRefineRank(recipe, formKey)` |  |
| `（未分组）` | getRefinePity | function | `getRefinePity(recipe, formKey)` |  |
| `（未分组）` | getAllRefinedForms | function | `getAllRefinedForms(recipe)` |  |
| `（未分组）` | getMaxRefineRank | function | `getMaxRefineRank(recipe)` |  |
| `（未分组）` | hasAnyRefinement | function | `hasAnyRefinement(recipe)` |  |
| `（未分组）` | hasAnyRefinePity | function | `hasAnyRefinePity(recipe)` |  |
| `（未分组）` | isRefinedThisRound | function | `isRefinedThisRound(recipe, round)` |  |
| `（未分组）` | inheritRefinementOnReplace | function | `inheritRefinementOnReplace(oldRecipe, newRecipe)` |  |
| `（未分组）` | inspectSourceLayers | function | `inspectSourceLayers(recipe, def)` |  |
| `（未分组）` | computePrismSuccessDeduction | function | `computePrismSuccessDeduction(recipe, targetSpend)` |  |
| `（未分组）` | computeFailureDeduction | function | `computeFailureDeduction(recipe, def)` |  |
| `（未分组）` | resolveTicketFlag | function | `resolveTicketFlag(opts = {}, nextRank = 1)` |  |
| `（未分组）` | calcRefinementChance | function | `calcRefinementChance(recipe, formKey, opts = {})` |  |
| `（未分组）` | evaluateRefinementStatus | function | `evaluateRefinementStatus(recipe, formKey, opts = {})` |  |
| `（未分组）` | previewRefinement | function | `previewRefinement(recipe, formKey, opts = {})` |  |
| `（未分组）` | getEligibleRefinements | function | `getEligibleRefinements(recipe, opts = {})` |  |
| `（未分组）` | getStandaloneMagazine | function | `getStandaloneMagazine(game)` |  |
| `（未分组）` | collectRefinementTargets | function | `collectRefinementTargets(game, context = null)` |  |
| `（未分组）` | pushTarget | arrow | `pushTarget(ref, label, recipe)` |  |
| `（未分组）` | resolveTargetSlot | function | `resolveTargetSlot(game, ref)` |  |
| `（未分组）` | commit | method | `commit(nextRecipe)` |  |
| `（未分组）` | commit | method | `commit(nextRecipe)` |  |
| `（未分组）` | commit | method | `commit(nextRecipe)` |  |
| `（未分组）` | commit | method | `commit(nextRecipe)` |  |
| `（未分组）` | applyRefinementToBullet | function | `applyRefinementToBullet(game, targetRef, formKey, opts = {})` |  |
