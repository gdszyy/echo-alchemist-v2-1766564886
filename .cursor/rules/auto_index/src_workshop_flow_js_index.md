# src\workshop_flow.js 函数索引

> 自动生成于 2026-12-04 | 总行数: 526 | 函数数: 23 | 语言: javascript
> **本文件由 code-indexer 脚本自动生成，严禁手动编辑。**

## 函数列表

> 定位方式：在源文件中 `grep -n "函数名"` 即可跳转，行号不在此列出（行号随代码变化而失效）。

| 函数名 | 类型 | 签名 | 备注 |
|--------|------|------|------|
| cloneJson | function | `cloneJson(value)` |  |
| finitePositiveInt | function | `finitePositiveInt(value, fallback)` |  |
| cloneRecipe | function | `cloneRecipe(recipe)` |  |
| workshopCloneRecipes | function | `workshopCloneRecipes(recipes)` |  |
| workshopNormalizeMarbleTypes | function | `workshopNormalizeMarbleTypes(types)` |  |
| workshopSourceLabel | function | `workshopSourceLabel(source)` |  |
| workshopMarbleDisplay | function | `workshopMarbleDisplay(type)` |  |
| workshopDescribeRecipe | function | `workshopDescribeRecipe(recipe, index = 0, game = {})` |  |
| workshopNormalizePack | function | `workshopNormalizePack(pack = {}, options = {})` |  |
| workshopNormalizePersistedState | function | `workshopNormalizePersistedState(raw, options = {})` |  |
| workshopBuildActiveState | function | `workshopBuildActiveState(pack, options = {})` |  |
| workshopGetUsableOldAmmo | function | `workshopGetUsableOldAmmo(game)` |  |
| workshopCanDeferBoundary | function | `workshopCanDeferBoundary(game)` |  |
| workshopIsAwaitingThrow | function | `workshopIsAwaitingThrow(state)` |  |
| workshopIsSettled | function | `workshopIsSettled(state)` |  |
| workshopGetCheckpointBinding | function | `workshopGetCheckpointBinding(state)` |  |
| workshopCheckpointBindingsMatch | function | `workshopCheckpointBindingsMatch(left, right)` |  |
| normalizeRunShopResourcePurchase | function | `normalizeRunShopResourcePurchase(raw)` |  |
| applyRunShopResourcePurchase | function | `applyRunShopResourcePurchase(state, operation)` |  |
| workshopNormalizePurchaseOperation | function | `workshopNormalizePurchaseOperation(raw)` |  |
| workshopNormalizePurchaseJournal | function | `workshopNormalizePurchaseJournal(raw)` |  |
| workshopCreatePurchaseJournal | function | `workshopCreatePurchaseJournal(baseState, existingJournal, operation)` |  |
| workshopApplyPurchaseJournal | function | `workshopApplyPurchaseJournal(baseState, rawJournal)` |  |
