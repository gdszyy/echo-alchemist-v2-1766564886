# src/workshop_regrind.js 函数索引

> code-indexer 2.3.0 | 总行数: 260 | 函数数: 23 | 语言: javascript
> Source SHA256: `2338f030218e895814ae1d280974aecdd6ed004144ec3b675071fbe447811f74`
> **本文件由 code-indexer 脚本自动生成，严禁手动编辑。**

## 函数列表

> 定位方式：先按“模块”搜索 `@section`，再在源文件中搜索函数名。

| 模块 | 函数名 | 类型 | 签名 | 备注 |
|------|--------|------|------|------|
| `（未分组）` | clone | function | `clone(value)` |  |
| `（未分组）` | savedRound | function | `savedRound(value, maximum)` |  |
| `（未分组）` | newWorkshopRunId | function | `newWorkshopRunId()` |  |
| `（未分组）` | normalizeWorkshopRun | function | `normalizeWorkshopRun(raw, round, scope = null)` |  |
| `（未分组）` | readWorkshopProgress | function | `readWorkshopProgress(store, runId)` |  |
| `（未分组）` | writeWorkshopProgress | function | `writeWorkshopProgress(store, run)` |  |
| `（未分组）` | nextWorkshopOpportunity | function | `nextWorkshopOpportunity(lastActualRound)` |  |
| `（未分组）` | workshopOpportunityRound | function | `workshopOpportunityRound(run)` |  |
| `（未分组）` | recordWorkshopOpportunity | function | `recordWorkshopOpportunity(run, round)` |  |
| `（未分组）` | recordWorkshopGrind | function | `recordWorkshopGrind(run, round, preserveAvailable = false)` |  |
| `（未分组）` | getWorkshopOrigin | function | `getWorkshopOrigin(recipe)` |  |
| `（未分组）` | setWorkshopOrigin | function | `setWorkshopOrigin(recipe, workshop, marble, index)` |  |
| `（未分组）` | workshopInstallRegrind | function | `workshopInstallRegrind(run, issued, result)` |  |
| `（未分组）` | issueWorkshopSelection | function | `issueWorkshopSelection(selected, oldCards, retained, previouslyIssued)` |  |
| `（未分组）` | migrateLegacyWorkshopOverlay | function | `migrateLegacyWorkshopOverlay(game, checkpoint)` |  |
| `（未分组）` | migrate | function | `migrate(recipes, includeBase = false, carries = false)` |  |
| `（未分组）` | workshopAllowsRegrind | function | `workshopAllowsRegrind(game)` |  |
| `（未分组）` | workshopHasShot | function | `workshopHasShot(game)` |  |
| `（未分组）` | workshopCanSuspendCombat | function | `workshopCanSuspendCombat(game)` |  |
| `（未分组）` | getWorkshopAvailability | function | `getWorkshopAvailability(game)` |  |
| `（未分组）` | getWorkshopStableBase | function | `getWorkshopStableBase(magazine, recipe)` |  |
| `（未分组）` | getWorkshopRegrindSlotReason | function | `getWorkshopRegrindSlotReason(recipe, previous, baseMagazine)` |  |
| `（未分组）` | workshopSeedRandom | function | `workshopSeedRandom(seed)` |  |
