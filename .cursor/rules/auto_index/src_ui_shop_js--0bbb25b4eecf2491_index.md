# src/ui/shop.js 函数索引

> code-indexer 2.3.0 | 总行数: 1124 | 函数数: 31 | 语言: javascript
> Source SHA256: `fcf8f3e6b21ca067c4a67333ee6d07abddae9f98072aa801b796f23131b38b2b`
> **本文件由 code-indexer 脚本自动生成，严禁手动编辑。**

**巨型函数警告**: 本文件包含 3 个超过 200 行的函数。

## 模块导航 (@section)

> AI 定位顺序：先搜索模块锚点，再在该模块的函数范围内搜索具体函数；索引不固化行号。

| 模块 | 职责 | 函数范围 | 函数数 | 定位锚点 |
|------|------|----------|--------|----------|
| `shop_category_navigation` | 渲染分类与预览 | `renderShopPreview` → `_grantRunesByRarity` | 6 | `@section:shop_category_navigation` |

## 函数列表

> 定位方式：先按“模块”搜索 `@section`，再在源文件中搜索函数名。

| 模块 | 函数名 | 类型 | 签名 | 备注 |
|------|--------|------|------|------|
| `（未分组）` | firstShotChargeDescription | function | `firstShotChargeDescription(upgrade, level)` |  |
| `（未分组）` | _scoreRecipeStrength | function | `_scoreRecipeStrength(r)` |  |
| `（未分组）` | _doubleRecipeAttrs | function | `_doubleRecipeAttrs(r)` |  |
| `（未分组）` | recipe_countAttributeKinds | function | `recipe_countAttributeKinds(r)` |  |
| `（未分组）` | _isCoarsePointerInput | function | `_isCoarsePointerInput()` |  |
| `（未分组）` | _getDialogFocusable | function | `_getDialogFocusable(container)` |  |
| `（未分组）` | _trapDialogFocus | function | `_trapDialogFocus(event, container, onEscape)` |  |
| `（未分组）` | _isVisibleFocusTarget | function | `_isVisibleFocusTarget(target)` |  |
| `（未分组）` | _resolveOverlayCloseFocusTarget | function | `_resolveOverlayCloseFocusTarget(target)` |  |
| `（未分组）` | _restoreFocusAfterOverlayClose | function | `_restoreFocusAfterOverlayClose(game, target)` |  |
| `（未分组）` | _grantRelicResourcePack | function | `_grantRelicResourcePack(game)` |  |
| `（未分组）` | ui_showRelicSelection | method | `ui_showRelicSelection(options = {})` | ⚠️ 巨型函数，暂无内部节点 |
| `（未分组）` | renderRelicPreview | arrow | `renderRelicPreview(relic, cardEl)` |  |
| `（未分组）` | count | arrow | `count(this.ownedRelics || [])` |  |
| `（未分组）` | tagsHtml | arrow | `tagsHtml(relic.tags || [])` |  |
| `（未分组）` | skipBonus | arrow | `skipBonus((CONFIG.gameplay || {}).runShopSkipRelicBonus || 0)` |  |
| `（未分组）` | hasRerollRelic | arrow | `hasRerollRelic(this.ownedRelics || [])` |  |
| `（未分组）` | ui_rerollRelicSelection | method | `ui_rerollRelicSelection()` |  |
| `（未分组）` | ui_selectRelic | method | `ui_selectRelic(relic, options = {})` | ⚠️ 巨型函数，暂无内部节点 |
| `（未分组）` | ui_resumeRelicReturnState | method | `ui_resumeRelicReturnState(returnState = {}, options = {})` |  |
| `（未分组）` | ui_skipRelic | method | `ui_skipRelic(options = {})` |  |
| `（未分组）` | ui_closeRelicSelection | method | `ui_closeRelicSelection(options = {})` |  |
| `（未分组）` | ui_renderShop | method | `ui_renderShop(options = {})` | ⚠️ 巨型函数，见下方内部节点 |
| `（未分组）` | fragments | arrow | `fragments(typeof this.meta_getResourceCount === 'function')` |  |
| `（未分组）` | amount | arrow | `amount(typeof this.meta_getResourceCount === 'function')` |  |
| `shop_category_navigation` | renderShopPreview | arrow | `renderShopPreview(upgrade, state, cardEl)` |  |
| `shop_category_navigation` | cost | arrow | `cost(typeof this.meta_calculateUpgradeCost === 'function')` |  |
| `shop_category_navigation` | rawPlayerHas | arrow | `rawPlayerHas(typeof this.meta_getResourceCount === 'function')` |  |
| `shop_category_navigation` | playerHas | arrow | `playerHas(typeof this.meta_getResourceCount === 'function')` |  |
| `shop_category_navigation` | selectPreview | arrow | `selectPreview()` |  |
| `shop_category_navigation` | _grantRunesByRarity | method | `_grantRunesByRarity(rarity, count)` |  |

## 巨型函数内部节点 (@section 标记)

### ui_showRelicSelection

> **缺少 @section 标记**：建议补充内部导航节点。

### ui_selectRelic

> **缺少 @section 标记**：建议补充内部导航节点。

### ui_renderShop

| 节点标记 | 说明 |
|----------|------|
| `@section:shop_resource_summary` | 刷新商店资源摘要 |
| `@section:shop_upgrade_cards` | 渲染升级商品卡 |
| `@section:shop_initial_preview` | 保留所查看或购买的商品 |
