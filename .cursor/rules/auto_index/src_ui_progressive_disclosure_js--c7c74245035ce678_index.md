# src/ui/progressive_disclosure.js 函数索引

> code-indexer 2.3.0 | 总行数: 497 | 函数数: 22 | 语言: javascript
> Source SHA256: `6bb35fe0ec0d2b7d8f5e0c1bef91d5f3237d2f46358748ae767ace1503b6e63a`
> **本文件由 code-indexer 脚本自动生成，严禁手动编辑。**

## 函数列表

> 定位方式：先按“模块”搜索 `@section`，再在源文件中搜索函数名。

| 模块 | 函数名 | 类型 | 签名 | 备注 |
|------|--------|------|------|------|
| `（未分组）` | safeStorage | function | `safeStorage()` |  |
| `（未分组）` | readPersistedSeenSet | function | `readPersistedSeenSet()` |  |
| `（未分组）` | writePersistedSeenSet | function | `writePersistedSeenSet(seenSet)` |  |
| `（未分组）` | ensureRunSeenMap | function | `ensureRunSeenMap(game)` |  |
| `（未分组）` | isAttributedAmmo | function | `isAttributedAmmo(recipe, baseDamage = (CONFIG?.gameplay?.baseDamage || 1))` |  |
| `（未分组）` | countAttributedAmmo | function | `countAttributedAmmo(recipes, baseDamage = (CONFIG?.gameplay?.baseDamage || 1))` |  |
| `（未分组）` | getActiveMagazine | function | `getActiveMagazine(game)` |  |
| `（未分组）` | shouldShowAmmoVault | function | `shouldShowAmmoVault(game)` |  |
| `（未分组）` | shouldShowPlinkoFusion | function | `shouldShowPlinkoFusion(game, { canFuse = true } = {})` |  |
| `（未分组）` | shouldShowPinboardEdit | function | `shouldShowPinboardEdit(game)` |  |
| `（未分组）` | shouldShowRuneInfusion | function | `shouldShowRuneInfusion(game)` |  |
| `（未分组）` | shouldShowRefinement | function | `shouldShowRefinement(game, context = null)` |  |
| `（未分组）` | getFeatureDisclosureState | function | `getFeatureDisclosureState(game, { canFuse = true } = {})` |  |
| `（未分组）` | hasSeenFeatureTip | function | `hasSeenFeatureTip(game, key)` |  |
| `（未分组）` | markFeatureTipSeen | function | `markFeatureTipSeen(game, key, { persist = true } = {})` |  |
| `（未分组）` | resetFeatureTips | function | `resetFeatureTips(game = null, { clearStorage = false } = {})` |  |
| `（未分组）` | ensureDisclosureStyles | function | `ensureDisclosureStyles()` |  |
| `（未分组）` | escapeHtml | function | `escapeHtml(text)` |  |
| `（未分组）` | dismissFeatureTip | function | `dismissFeatureTip()` |  |
| `（未分组）` | pumpTipQueue | function | `pumpTipQueue()` |  |
| `（未分组）` | stopLeak | arrow | `stopLeak(e)` |  |
| `（未分组）` | triggerFeatureTip | function | `triggerFeatureTip(game, key, options = {})` |  |
