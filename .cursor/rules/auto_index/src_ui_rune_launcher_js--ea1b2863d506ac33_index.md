# src/ui/rune_launcher.js 函数索引

> code-indexer 2.3.0 | 总行数: 3752 | 函数数: 102 | 语言: javascript
> Source SHA256: `4daf1246d4b26711d2704e47f196555275fa9222595faa2bc1e54442d2537b98`
> **本文件由 code-indexer 脚本自动生成，严禁手动编辑。**

**巨型函数警告**: 本文件包含 2 个超过 200 行的函数。

## 模块导航 (@section)

> AI 定位顺序：先搜索模块锚点，再在该模块的函数范围内搜索具体函数；索引不固化行号。

| 模块 | 职责 | 函数范围 | 函数数 | 定位锚点 |
|------|------|----------|--------|----------|
| `rune_grid_remove_audio` | 符文格移除音效（400Hz，轻柔确认） | `ui_openRunePicker` → `ui_doRuneMerge` | 19 | `@section:rune_grid_remove_audio` |
| `rune_merge_audio` | 符文合成成功音效（880Hz 较响，强调成功感） | `ui_doRuneReforge` → `ui_doRuneReforge` | 1 | `@section:rune_merge_audio` |
| `rune_reforge_audio` | 符文重铸完成音效（660Hz triangle，柔和质感） | `_ui_playMergeShardFlyEffect` → `ui_renderSkillEditor` | 64 | `@section:rune_reforge_audio` |

## 函数列表

> 定位方式：先按“模块”搜索 `@section`，再在源文件中搜索函数名。

| 模块 | 函数名 | 类型 | 签名 | 备注 |
|------|--------|------|------|------|
| `（未分组）` | _ui_buildRuneIconHTML | function | `_ui_buildRuneIconHTML(runeDef, runeLevel, extraClass = '')` |  |
| `（未分组）` | _ui_escapeHtml | function | `_ui_escapeHtml(value)` |  |
| `（未分组）` | _ui_getRunewordPreviewLevels | function | `_ui_getRunewordPreviewLevels(activeLevel)` |  |
| `（未分组）` | _ui_getRunewordBaseDescription | function | `_ui_getRunewordBaseDescription(rw)` |  |
| `（未分组）` | _ui_getStatInfo | function | `_ui_getStatInfo(key)` |  |
| `（未分组）` | _ui_getDialogFocusable | method | `_ui_getDialogFocusable(container)` |  |
| `（未分组）` | _ui_trapDialogFocus | method | `_ui_trapDialogFocus(container, event)` |  |
| `（未分组）` | _ui_focusFirstDialogControl | method | `_ui_focusFirstDialogControl(container)` |  |
| `（未分组）` | _ui_releaseRuneLauncherPauseLease | method | `_ui_releaseRuneLauncherPauseLease()` |  |
| `（未分组）` | _ui_restoreRuneLauncherFocus | method | `_ui_restoreRuneLauncherFocus(returnFocus, panel, options = {})` |  |
| `（未分组）` | _ui_applyRuneLauncherSemantics | method | `_ui_applyRuneLauncherSemantics(panel, isPCMode)` |  |
| `（未分组）` | ui_openRuneLauncher | method | `ui_openRuneLauncher()` |  |
| `（未分组）` | _ui_updateLauncherShardCount | method | `_ui_updateLauncherShardCount()` |  |
| `（未分组）` | ui_closeRuneLauncher | method | `ui_closeRuneLauncher(options = {})` |  |
| `（未分组）` | ui_closeRunePicker | method | `ui_closeRunePicker(options = {})` |  |
| `（未分组）` | _ui_commitRuneLoadoutChange | method | `_ui_commitRuneLoadoutChange(commit, { requireSave = false } = {})` |  |
| `（未分组）` | ui_initRuneGrid | method | `ui_initRuneGrid()` |  |
| `（未分组）` | activateCell | arrow | `activateCell()` |  |
| `rune_grid_remove_audio` | ui_openRunePicker | method | `ui_openRunePicker(cellIndex)` | ⚠️ 巨型函数，见下方内部节点 |
| `rune_grid_remove_audio` | renderPickerDetail | arrow | `renderPickerDetail(runeEntry, runeDef, runeLevel, newRunewords, btn)` |  |
| `rune_grid_remove_audio` | runeLevel | arrow | `runeLevel(typeof runeEntry === 'object' && runeEntry.level)` |  |
| `rune_grid_remove_audio` | handleSelect | arrow | `handleSelect()` |  |
| `rune_grid_remove_audio` | showPreview | arrow | `showPreview()` |  |
| `rune_grid_remove_audio` | hidePreview | arrow | `hidePreview()` |  |
| `rune_grid_remove_audio` | startPress | arrow | `startPress(touch = null)` |  |
| `rune_grid_remove_audio` | endPress | arrow | `endPress()` |  |
| `rune_grid_remove_audio` | suppressSyntheticClick | arrow | `suppressSyntheticClick()` |  |
| `rune_grid_remove_audio` | ui_updateRuneGrid | method | `ui_updateRuneGrid({ announceUnlocks = true } = {})` |  |
| `rune_grid_remove_audio` | _ui_updateRuneInventoryDisplay | method | `_ui_updateRuneInventoryDisplay()` |  |
| `rune_grid_remove_audio` | _ui_renderLauncherInventory | method | `_ui_renderLauncherInventory()` |  |
| `rune_grid_remove_audio` | _ui_renderManagementInventory | method | `_ui_renderManagementInventory()` |  |
| `rune_grid_remove_audio` | _ui_updateActivatedRunewordsDisplay | method | `_ui_updateActivatedRunewordsDisplay(activatedRunewords)` |  |
| `rune_grid_remove_audio` | calcParam | arrow | `calcParam(key)` |  |
| `rune_grid_remove_audio` | _ui_updateRuneStatsDisplay | method | `_ui_updateRuneStatsDisplay(baseStats = {})` |  |
| `rune_grid_remove_audio` | _ui_updateResonanceDisplay | method | `_ui_updateResonanceDisplay()` |  |
| `rune_grid_remove_audio` | _ui_updateRuneActionButtons | method | `_ui_updateRuneActionButtons()` |  |
| `rune_grid_remove_audio` | ui_doRuneMerge | method | `ui_doRuneMerge()` |  |
| `rune_merge_audio` | ui_doRuneReforge | method | `ui_doRuneReforge()` |  |
| `rune_reforge_audio` | _ui_playMergeShardFlyEffect | method | `_ui_playMergeShardFlyEffect(startX, startY, amount)` |  |
| `rune_reforge_audio` | _ui_showRuneActionResult | method | `_ui_showRuneActionResult(message, type)` |  |
| `rune_reforge_audio` | _ui_isPotionAlchemyUnlocked | method | `_ui_isPotionAlchemyUnlocked()` |  |
| `rune_reforge_audio` | _ui_hasSageApothecaryEnhancement | method | `_ui_hasSageApothecaryEnhancement()` |  |
| `rune_reforge_audio` | _ui_getPotionAlchemyBonusCharges | method | `_ui_getPotionAlchemyBonusCharges()` |  |
| `rune_reforge_audio` | _ui_getPotionAlchemyFailRefundRatio | method | `_ui_getPotionAlchemyFailRefundRatio()` |  |
| `rune_reforge_audio` | _ui_getPotionRuneEntry | method | `_ui_getPotionRuneEntry(idx)` |  |
| `rune_reforge_audio` | _ui_getSelectedPotionRunes | method | `_ui_getSelectedPotionRunes()` |  |
| `rune_reforge_audio` | _ui_estimatePotionRuneValue | method | `_ui_estimatePotionRuneValue(runeInfo)` |  |
| `rune_reforge_audio` | _ui_hydratePotionRuneRecord | method | `_ui_hydratePotionRuneRecord(runeInfo)` |  |
| `rune_reforge_audio` | _ui_clonePotionNode | method | `_ui_clonePotionNode(node)` |  |
| `rune_reforge_audio` | _ui_countPotionSpellNodes | method | `_ui_countPotionSpellNodes(node)` |  |
| `rune_reforge_audio` | _ui_resetPotionNodeForm | method | `_ui_resetPotionNodeForm(draft = null)` |  |
| `rune_reforge_audio` | _ui_buildPotionResultFromSpellTree | method | `_ui_buildPotionResultFromSpellTree(spellTree, extras = {})` |  |
| `rune_reforge_audio` | _ui_buildPotionTreeCandidate | method | `_ui_buildPotionTreeCandidate(node)` |  |
| `rune_reforge_audio` | _ui_commitPotionAlchemyNode | method | `_ui_commitPotionAlchemyNode(result)` |  |
| `rune_reforge_audio` | _ui_resolvePotionRecipe | method | `_ui_resolvePotionRecipe(selectedRunes)` |  |
| `rune_reforge_audio` | choose | arrow | `choose(id)` |  |
| `rune_reforge_audio` | _ui_getPotionAlchemyDraft | method | `_ui_getPotionAlchemyDraft()` |  |
| `rune_reforge_audio` | _ui_resetPotionAlchemyDraft | method | `_ui_resetPotionAlchemyDraft()` |  |
| `rune_reforge_audio` | _ui_getPotionDraftRunes | method | `_ui_getPotionDraftRunes()` |  |
| `rune_reforge_audio` | _ui_getPotionAlchemyLedgerRunes | method | `_ui_getPotionAlchemyLedgerRunes()` |  |
| `rune_reforge_audio` | _ui_renderPotionDraftRunes | method | `_ui_renderPotionDraftRunes()` |  |
| `rune_reforge_audio` | _ui_renderPotionFormControls | method | `_ui_renderPotionFormControls(result = null)` |  |
| `rune_reforge_audio` | _ui_commitPotionAlchemyChange | method | `_ui_commitPotionAlchemyChange(change)` |  |
| `rune_reforge_audio` | ui_selectPotionForm | method | `ui_selectPotionForm(formId, slotType = null)` |  |
| `rune_reforge_audio` | _ui_getPotionInterruptMessage | method | `_ui_getPotionInterruptMessage(context = 'manual')` |  |
| `rune_reforge_audio` | _ui_abortPotionAlchemyDraft | method | `_ui_abortPotionAlchemyDraft(context = 'manual')` |  |
| `rune_reforge_audio` | ui_handlePotionAlchemyInterrupt | method | `ui_handlePotionAlchemyInterrupt(context = 'manual', options = {})` |  |
| `rune_reforge_audio` | _ui_calcPotionDraftRefund | method | `_ui_calcPotionDraftRefund(runes, result = null)` |  |
| `rune_reforge_audio` | _ui_consumePotionRune | method | `_ui_consumePotionRune(idx)` |  |
| `rune_reforge_audio` | ui_updatePotionAlchemyPanel | method | `ui_updatePotionAlchemyPanel()` |  |
| `rune_reforge_audio` | _ui_renderPotionCurrent | method | `_ui_renderPotionCurrent()` |  |
| `rune_reforge_audio` | _ui_renderAlchemyNotes | method | `_ui_renderAlchemyNotes()` |  |
| `rune_reforge_audio` | _ui_renderPotionAlchemyInventory | method | `_ui_renderPotionAlchemyInventory()` |  |
| `rune_reforge_audio` | ui_continuePotionAlchemy | method | `ui_continuePotionAlchemy()` |  |
| `rune_reforge_audio` | _ui_updatePinboardFusionDisplay | method | `_ui_updatePinboardFusionDisplay()` |  |
| `rune_reforge_audio` | _ui_updatePotionAlchemyPreview | method | `_ui_updatePotionAlchemyPreview()` |  |
| `rune_reforge_audio` | setContinueVisible | arrow | `setContinueVisible(visible)` |  |
| `rune_reforge_audio` | ui_clearPotionSelection | method | `ui_clearPotionSelection()` |  |
| `rune_reforge_audio` | ui_confirmPotionAlchemy | method | `ui_confirmPotionAlchemy()` |  |
| `rune_reforge_audio` | _ui_showPotionActionResult | method | `_ui_showPotionActionResult(message, type)` |  |
| `rune_reforge_audio` | ui_switchRuneTab | method | `ui_switchRuneTab(tab)` |  |
| `rune_reforge_audio` | setActive | arrow | `setActive(btn, on)` |  |
| `rune_reforge_audio` | ui_showRunewordDetail | method | `ui_showRunewordDetail(runewordId, level)` |  |
| `rune_reforge_audio` | dynamicDesc | arrow | `dynamicDesc(typeof this._ui_calcRunewordDynamicDesc === 'function')` |  |
| `rune_reforge_audio` | _ui_renderCodexMiniMatrix | method | `_ui_renderCodexMiniMatrix(rw, availableRuneCounts, opts = {})` |  |
| `rune_reforge_audio` | ui_renderRuneCodex | method | `ui_renderRuneCodex()` | ⚠️ 巨型函数，暂无内部节点 |
| `rune_reforge_audio` | discovered | arrow | `discovered(this.saveData && this.saveData.discoveredRunewords)` |  |
| `rune_reforge_audio` | getMaterialStatus | arrow | `getMaterialStatus(rw)` |  |
| `rune_reforge_audio` | renderRuneIconCountChips | arrow | `renderRuneIconCountChips(items, locked = false)` |  |
| `rune_reforge_audio` | _ui_renderCodexFilterBar | method | `_ui_renderCodexFilterBar()` |  |
| `rune_reforge_audio` | makeChip | arrow | `makeChip(label, runeId, iconHTML)` |  |
| `rune_reforge_audio` | ui_switchRunewordCodexLevel | method | `ui_switchRunewordCodexLevel(runewordId, level)` |  |
| `rune_reforge_audio` | _ui_calcRunewordDynamicDesc | method | `_ui_calcRunewordDynamicDesc(rw, level)` |  |
| `rune_reforge_audio` | calc | arrow | `calc(key)` |  |
| `rune_reforge_audio` | _ui_checkRunewordBubble | method | `_ui_checkRunewordBubble()` |  |
| `rune_reforge_audio` | _ui_showRunewordBubble | method | `_ui_showRunewordBubble(formableRunewords)` |  |
| `rune_reforge_audio` | _ui_hideRunewordBubble | method | `_ui_hideRunewordBubble()` |  |
| `rune_reforge_audio` | ui_autoArrangeRunes | method | `ui_autoArrangeRunes()` |  |
| `rune_reforge_audio` | ui_openSkillEditor | method | `ui_openSkillEditor(opts = {})` |  |
| `rune_reforge_audio` | ui_closeSkillEditor | method | `ui_closeSkillEditor()` |  |
| `rune_reforge_audio` | ui_toggleEquipSkill | method | `ui_toggleEquipSkill(skillId)` |  |
| `rune_reforge_audio` | ui_renderSkillEditor | method | `ui_renderSkillEditor()` |  |

## 巨型函数内部节点 (@section 标记)

### ui_openRunePicker

| 节点标记 | 说明 |
|----------|------|
| `@section:rune_picker_place_audio` | 符文从选择器放入格子的确认音效（600Hz） |
| `@section:rune_hover_audio` | 符文词条悬停预览音效（880Hz 极轻，仅提示） |

### ui_renderRuneCodex

> **缺少 @section 标记**：建议补充内部导航节点。
