# src/ui/hud.js 函数索引

> code-indexer 2.3.0 | 总行数: 2082 | 函数数: 44 | 语言: javascript
> Source SHA256: `8a127b4a58235c36f2ada08dd600ac7daf63b501403a9b3b98cf69c2dcf56bbc`
> **本文件由 code-indexer 脚本自动生成，严禁手动编辑。**

**巨型函数警告**: 本文件包含 2 个超过 200 行的函数。

## 函数列表

> 定位方式：先按“模块”搜索 `@section`，再在源文件中搜索函数名。

| 模块 | 函数名 | 类型 | 签名 | 备注 |
|------|--------|------|------|------|
| `（未分组）` | _buildRuneIconEl | function | `_buildRuneIconEl(runeDef, runeLevel)` |  |
| `（未分组）` | _safeAttributeKey | function | `_safeAttributeKey(key)` |  |
| `（未分组）` | _attributeChipAssetUrl | function | `_attributeChipAssetUrl(key)` |  |
| `（未分组）` | _attributeIconAssetUrl | function | `_attributeIconAssetUrl(key)` |  |
| `（未分组）` | _buildAttributeChip | function | `_buildAttributeChip(entry, className = '')` |  |
| `（未分组）` | _buildCombatAttributePlaceholder | function | `_buildCombatAttributePlaceholder(slotIndex)` |  |
| `（未分组）` | _buildCombatAttributeMoreSlot | function | `_buildCombatAttributeMoreSlot(hiddenEntries)` |  |
| `（未分组）` | _buildCombatAttributeSlots | function | `_buildCombatAttributeSlots(profile, maxSlots = 4)` |  |
| `（未分组）` | _buildCombatQueueAttributeIcon | function | `_buildCombatQueueAttributeIcon(entry, className = '')` |  |
| `（未分组）` | _buildCombatQueueAttributeMoreIcon | function | `_buildCombatQueueAttributeMoreIcon(hiddenEntries)` |  |
| `（未分组）` | _buildCombatQueueAttributeIcons | function | `_buildCombatQueueAttributeIcons(profile, maxIcons = 4)` |  |
| `（未分组）` | _playRuneAcquireReveal | function | `_playRuneAcquireReveal(runeDef, runeLevel, delay = 0)` |  |
| `（未分组）` | ui_openCombatRunes | method | `ui_openCombatRunes(event)` |  |
| `（未分组）` | ui_cycleCombatAmmo | method | `ui_cycleCombatAmmo()` |  |
| `（未分组）` | ui_updateMultiplierUI | method | `ui_updateMultiplierUI()` |  |
| `（未分组）` | ui_saveShotDamage | method | `ui_saveShotDamage()` |  |
| `（未分组）` | ui_updateRoundDamage | method | `ui_updateRoundDamage()` |  |
| `（未分组）` | ui_scheduleDamageStatsRefresh | method | `ui_scheduleDamageStatsRefresh()` |  |
| `（未分组）` | run | arrow | `run()` |  |
| `（未分组）` | ui_updateDamageStats | method | `ui_updateDamageStats()` | ⚠️ 巨型函数，暂无内部节点 |
| `（未分组）` | getAttrConf | arrow | `getAttrConf(dtype)` |  |
| `（未分组）` | ui_switchDamageRound | method | `ui_switchDamageRound(direction)` |  |
| `（未分组）` | ui_toggleDamagePanel | method | `ui_toggleDamagePanel()` |  |
| `（未分组）` | ui_renderRecipeHUD | method | `ui_renderRecipeHUD()` |  |
| `（未分组）` | ui_renderRecipeCard | method | `ui_renderRecipeCard(container, item, isActive, statusClass)` |  |
| `（未分组）` | _hud_getGatheringSessionViewModels | method | `_hud_getGatheringSessionViewModels()` |  |
| `（未分组）` | _hud_renderSessionChargeStack | method | `_hud_renderSessionChargeStack()` |  |
| `（未分组）` | _hud_updateLegacyHitProgress | method | `_hud_updateLegacyHitProgress(val, target)` |  |
| `（未分组）` | ui_getCanvasPointForElement | method | `ui_getCanvasPointForElement(el, options = {})` |  |
| `（未分组）` | ui_updateUICache | method | `ui_updateUICache()` |  |
| `（未分组）` | ui_updateGatheringQueueUI | method | `ui_updateGatheringQueueUI()` |  |
| `（未分组）` | ui_swapAmmoToChamber | method | `ui_swapAmmoToChamber(targetIndex)` |  |
| `（未分组）` | ui_openMobileSkillGuide | method | `ui_openMobileSkillGuide()` |  |
| `（未分组）` | renderUpgradeControl | arrow | `renderUpgradeControl(sk)` |  |
| `（未分组）` | renderLockedCard | arrow | `renderLockedCard(slotInfo, hintTitle)` |  |
| `（未分组）` | renderSection | arrow | `renderSection(title, items, slotIdx, slotInfo, lockedTitle)` |  |
| `（未分组）` | close | arrow | `close(e)` |  |
| `（未分组）` | stopLeak | arrow | `stopLeak(e)` |  |
| `（未分组）` | ui_renderMobileCombatDock | method | `ui_renderMobileCombatDock()` |  |
| `（未分组）` | ui_updateChapterIntel | method | `ui_updateChapterIntel()` |  |
| `（未分组）` | ui_updateAmmoUI | method | `ui_updateAmmoUI()` |  |
| `（未分组）` | ui_renderAmmoIcon | method | `ui_renderAmmoIcon(container, recipe, isCurrent)` |  |
| `（未分组）` | hud_initEventListeners | method | `hud_initEventListeners()` | ⚠️ 巨型函数，见下方内部节点 |
| `（未分组）` | _buildInheritanceCard | method | `_buildInheritanceCard()` |  |

## 巨型函数内部节点 (@section 标记)

### ui_updateDamageStats

> **缺少 @section 标记**：建议补充内部导航节点。

### hud_initEventListeners

| 节点标记 | 说明 |
|----------|------|
| `@section:hud_multicast_listeners` | 连射倍率显示与飞行特效事件监听器 |
| `@section:hud_ammo_listeners` | 弹药发射动画与命中进度条事件监听器 |
| `@section:hud_rune_charge_listeners` | 技能充能初始化/升级/进度更新事件监听器 |
| `@section:hud_rune_claim_listeners` | 符文领取飞入背包动画事件监听器（回局结束与敌人动作后） |
