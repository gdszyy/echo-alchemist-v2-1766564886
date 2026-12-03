# src\workshop_regrind.js 函数索引

> 自动生成于 2026-12-04 | 总行数: 225 | 函数数: 23 | 语言: javascript
> **本文件由 code-indexer 脚本自动生成，严禁手动编辑。**

## 函数列表

> 定位方式：在源文件中 `grep -n "函数名"` 即可跳转，行号不在此列出（行号随代码变化而失效）。

| 函数名 | 类型 | 签名 | 备注 |
|--------|------|------|------|
| clone | function | `clone(value)` |  |
| savedRound | function | `savedRound(value, maximum)` |  |
| newWorkshopRunId | function | `newWorkshopRunId()` |  |
| normalizeWorkshopRun | function | `normalizeWorkshopRun(raw, round, scope = null)` |  |
| readWorkshopProgress | function | `readWorkshopProgress(store, runId)` |  |
| writeWorkshopProgress | function | `writeWorkshopProgress(store, run)` |  |
| nextWorkshopOpportunity | function | `nextWorkshopOpportunity(lastActualRound)` |  |
| workshopOpportunityRound | function | `workshopOpportunityRound(run)` |  |
| recordWorkshopOpportunity | function | `recordWorkshopOpportunity(run, round)` |  |
| recordWorkshopGrind | function | `recordWorkshopGrind(run, round, preserveAvailable = false)` |  |
| getWorkshopOrigin | function | `getWorkshopOrigin(recipe)` |  |
| setWorkshopOrigin | function | `setWorkshopOrigin(recipe, workshop, marble, index)` |  |
| workshopBaseRecipes | function | `workshopBaseRecipes(run, recipes)` |  |
| workshopEffectiveRecipes | function | `workshopEffectiveRecipes(run, recipes, round)` |  |
| workshopInstallRegrind | function | `workshopInstallRegrind(run, round, base, result)` |  |
| workshopEndOverlay | function | `workshopEndOverlay(game)` |  |
| workshopAllowsRegrind | function | `workshopAllowsRegrind(game)` |  |
| workshopHasShot | function | `workshopHasShot(game)` |  |
| workshopCanSuspendCombat | function | `workshopCanSuspendCombat(game)` |  |
| getWorkshopAvailability | function | `getWorkshopAvailability(game)` |  |
| getWorkshopStableBase | function | `getWorkshopStableBase(magazine, recipe)` |  |
| getWorkshopRegrindSlotReason | function | `getWorkshopRegrindSlotReason(recipe, previous, baseMagazine)` |  |
| workshopSeedRandom | function | `workshopSeedRandom(seed)` |  |
