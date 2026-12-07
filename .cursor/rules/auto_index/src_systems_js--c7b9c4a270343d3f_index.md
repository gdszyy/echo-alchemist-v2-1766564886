# src/systems.js 函数索引

> code-indexer 2.3.0 | 总行数: 6797 | 函数数: 153 | 语言: javascript
> Source SHA256: `9330d31c119a46932c6feca4e0b8323f6777c45573acf82fcada76da507986bb`
> **本文件由 code-indexer 脚本自动生成，严禁手动编辑。**

**巨型函数警告**: 本文件包含 2 个超过 200 行的函数。

## 模块导航 (@section)

> AI 定位顺序：先搜索模块锚点，再在该模块的函数范围内搜索具体函数；索引不固化行号。

| 模块 | 职责 | 函数范围 | 函数数 | 定位锚点 |
|------|------|----------|--------|----------|
| `drawer_state_save` | 关闭前状态保存与动画准备 | `closeDrawer` → `makeEnemy` | 9 | `@section:drawer_state_save` |
| `drawer_rune_grid_finalize` | 符文网格最终化与合成判断 | （无函数） | 0 | `@section:drawer_rune_grid_finalize` |
| `drawer_reward_calc` | 奖励计算：属性汇总与等级提升 | （无函数） | 0 | `@section:drawer_reward_calc` |
| `drawer_session_commit` | 会话数据提交与存档写入 | （无函数） | 0 | `@section:drawer_session_commit` |
| `drawer_ui_transition` | UI 过渡动画与阶段切换触发 | （无函数） | 0 | `@section:drawer_ui_transition` |
| `drawer_event_emit` | 事件总线通知与后续流程触发 | `buildV2MatrixScenarios` → `tagFor` | 10 | `@section:drawer_event_emit` |
| `enemy_v2_targeting_fallback` | 敌人针对兜底验收 | `setupTargetingFallbackAcceptance` → `livingArmorState` | 4 | `@section:enemy_v2_targeting_fallback` |
| `enemy_v2_targeting_footprints` | 多尺寸 targeting overlay 验收 | `setupTargetingFootprintAcceptance` → `constructor` | 11 | `@section:enemy_v2_targeting_footprints` |
| `ui_canvas_setup` | Canvas 尺寸与 DPI 初始化 | `initUI` → `createCombatContext` | 85 | `@section:ui_canvas_setup` |
| `demo_state_seed` | 演示状态初始化 | `triggerScreenShake` → `ui_updateRoundDamage` | 11 | `@section:demo_state_seed` |

## 函数列表

> 定位方式：先按“模块”搜索 `@section`，再在源文件中搜索函数名。

| 模块 | 函数名 | 类型 | 签名 | 备注 |
|------|--------|------|------|------|
| `（未分组）` | buildV2BestiaryEntries | function | `buildV2BestiaryEntries()` |  |
| `（未分组）` | buildSkillCodexEntries | function | `buildSkillCodexEntries()` |  |
| `（未分组）` | rwName | arrow | `rwName(id)` |  |
| `（未分组）` | relicName | arrow | `relicName(id)` |  |
| `（未分组）` | setupTruthBookBossDemo | function | `setupTruthBookBossDemo(game, bossId, isBigBoss = false)` |  |
| `（未分组）` | normalizeTruthBookEntry | function | `normalizeTruthBookEntry(entry, categoryId)` |  |
| `（未分组）` | buildTruthBookEntries | function | `buildTruthBookEntries()` |  |
| `（未分组）` | UIManager | class | `UIManager()` |  |
| `（未分组）` | constructor | method | `constructor()` |  |
| `（未分组）` | renderAttributeControls | method | `renderAttributeControls()` |  |
| `（未分组）` | updateBulletPreview | method | `updateBulletPreview()` |  |
| `（未分组）` | switchTab | method | `switchTab(tabName)` |  |
| `（未分组）` | renderRecipeVisualCodex | method | `renderRecipeVisualCodex()` |  |
| `（未分组）` | _stopSkillBarTurnWatch | method | `_stopSkillBarTurnWatch()` |  |
| `（未分组）` | _syncSkillBarTurnWatch | method | `_syncSkillBarTurnWatch()` |  |
| `（未分组）` | watchEnemyTurn | arrow | `watchEnemyTurn()` |  |
| `（未分组）` | updateSkillBar | method | `updateSkillBar(currentSP, activeSkills)` |  |
| `（未分组）` | stopProp | arrow | `stopProp(e)` |  |
| `（未分组）` | stopProp | arrow | `stopProp(e)` |  |
| `（未分组）` | updateSkillPoints | method | `updateSkillPoints(current, max = null)` |  |
| `（未分组）` | updateInspectedHealth | method | `updateInspectedHealth()` |  |
| `（未分组）` | showEnemyInfo | method | `showEnemyInfo(enemy)` |  |
| `（未分组）` | addStatusItem | method | `addStatusItem(container, title, desc, colorClass)` |  |
| `drawer_state_save` | closeDrawer | method | `closeDrawer()` |  |
| `drawer_state_save` | resolveBossVulnerabilityAttrs | function | `resolveBossVulnerabilityAttrs(bossId, rotationIndex = 0)` |  |
| `drawer_state_save` | setupBossVulnerabilityVisualState | function | `setupBossVulnerabilityVisualState(boss, bossId, state, rotationIndex = 0)` |  |
| `drawer_state_save` | getOuroborosOrbitAttachmentSlots | function | `getOuroborosOrbitAttachmentSlots()` |  |
| `drawer_state_save` | clearOuroborosOrbitEchoes | function | `clearOuroborosOrbitEchoes(game)` |  |
| `drawer_state_save` | setupOuroborosAttachmentSlotAcceptance | function | `setupOuroborosAttachmentSlotAcceptance(game, slotIndex = 0)` |  |
| `drawer_state_save` | advanceOuroborosAttachmentSlotAcceptance | function | `advanceOuroborosAttachmentSlotAcceptance(game)` |  |
| `drawer_state_save` | setupSkillTrainingTargets | function | `setupSkillTrainingTargets(game)` |  |
| `drawer_state_save` | makeEnemy | arrow | `makeEnemy(col, row, hp, type = 'normal', affixes = [])` |  |
| `drawer_event_emit` | buildV2MatrixScenarios | function | `buildV2MatrixScenarios()` |  |
| `drawer_event_emit` | setupMatrix | arrow | `setupMatrix(game, onlyId = null)` |  |
| `drawer_event_emit` | afx | arrow | `afx(CONFIG && CONFIG.balance && CONFIG.balance.affixes)` |  |
| `drawer_event_emit` | centerX | arrow | `centerX(place.col + (def.cols - 1) / 2)` |  |
| `drawer_event_emit` | triggerBehaviors | arrow | `triggerBehaviors(game)` |  |
| `drawer_event_emit` | buildEnemyV2Scenarios | function | `buildEnemyV2Scenarios()` | ⚠️ 巨型函数，见下方内部节点 |
| `drawer_event_emit` | resourceStatusFor | arrow | `resourceStatusFor({ type, archetype, cols, rows, affixes, archetypeIdForPlaceholder })` |  |
| `drawer_event_emit` | mkDesc | arrow | `mkDesc(footprint, archetype, affixList, behavior, resourceLine)` |  |
| `drawer_event_emit` | lineFor | arrow | `lineFor(opts)` |  |
| `drawer_event_emit` | tagFor | arrow | `tagFor(opts)` |  |
| `enemy_v2_targeting_fallback` | setupTargetingFallbackAcceptance | arrow | `setupTargetingFallbackAcceptance(game)` |  |
| `enemy_v2_targeting_fallback` | placeEnemy | arrow | `placeEnemy({ col, row, cols = 1, rows = 1, name, affixes = [], hp = 240, type = 'elite', baseArchetype = null, setup = null, })` |  |
| `enemy_v2_targeting_fallback` | centerX | arrow | `centerX(col + (cols - 1) / 2)` |  |
| `enemy_v2_targeting_fallback` | livingArmorState | arrow | `livingArmorState(hp, max, stacked = false)` |  |
| `enemy_v2_targeting_footprints` | setupTargetingFootprintAcceptance | arrow | `setupTargetingFootprintAcceptance(game)` |  |
| `enemy_v2_targeting_footprints` | placeEnemy | arrow | `placeEnemy({ col, row, cols, rows, name, affixes, hp = 800, baseArchetype = null, setup = null, })` |  |
| `enemy_v2_targeting_footprints` | centerX | arrow | `centerX(col + (cols - 1) / 2)` |  |
| `enemy_v2_targeting_footprints` | livingArmorState | arrow | `livingArmorState(hp, max, stacked = false)` |  |
| `enemy_v2_targeting_footprints` | setupEliteGolemAffixComboPreview | arrow | `setupEliteGolemAffixComboPreview(game)` |  |
| `enemy_v2_targeting_footprints` | afx | arrow | `afx(CONFIG && CONFIG.balance && CONFIG.balance.affixes)` |  |
| `enemy_v2_targeting_footprints` | afx | arrow | `afx(CONFIG && CONFIG.balance && CONFIG.balance.affixes)` |  |
| `enemy_v2_targeting_footprints` | afx | arrow | `afx(CONFIG && CONFIG.balance && CONFIG.balance.affixes)` |  |
| `enemy_v2_targeting_footprints` | afx | arrow | `afx(CONFIG && CONFIG.balance && CONFIG.balance.affixes)` |  |
| `enemy_v2_targeting_footprints` | TrainingGround | class | `TrainingGround()` |  |
| `enemy_v2_targeting_footprints` | constructor | method | `constructor(game)` |  |
| `ui_canvas_setup` | initUI | method | `initUI()` | ⚠️ 巨型函数，见下方内部节点 |
| `ui_canvas_setup` | clearEnemies | method | `clearEnemies()` |  |
| `ui_canvas_setup` | BULLET_ATTR_META | method | `BULLET_ATTR_META()` |  |
| `ui_canvas_setup` | setBullet | method | `setBullet(key, rawVal, opts = {})` |  |
| `ui_canvas_setup` | adjustBullet | method | `adjustBullet(key, delta)` |  |
| `ui_canvas_setup` | renderAttributeControls | method | `renderAttributeControls()` |  |
| `ui_canvas_setup` | ENEMY_AFFIX_OPTIONS | method | `ENEMY_AFFIX_OPTIONS()` |  |
| `ui_canvas_setup` | renderEnemyControls | method | `renderEnemyControls()` |  |
| `ui_canvas_setup` | getSkillTestMaxSP | method | `getSkillTestMaxSP()` |  |
| `ui_canvas_setup` | getSelectedSkill | method | `getSelectedSkill()` |  |
| `ui_canvas_setup` | _getSkillSourceLabel | method | `_getSkillSourceLabel(source)` |  |
| `ui_canvas_setup` | renderSkillControls | method | `renderSkillControls()` |  |
| `ui_canvas_setup` | esc | arrow | `esc(value)` |  |
| `ui_canvas_setup` | selectSkill | method | `selectSkill(skillId)` |  |
| `ui_canvas_setup` | setSkillPoints | method | `setSkillPoints(rawVal)` |  |
| `ui_canvas_setup` | adjustSkillPoints | method | `adjustSkillPoints(delta)` |  |
| `ui_canvas_setup` | refillSkillPoints | method | `refillSkillPoints()` |  |
| `ui_canvas_setup` | _syncSkillTestLoadout | method | `_syncSkillTestLoadout(skillId = this.selectedSkillId, opts = {})` |  |
| `ui_canvas_setup` | _prepareSkillTestAmmo | method | `_prepareSkillTestAmmo()` |  |
| `ui_canvas_setup` | activateSkillForTest | method | `activateSkillForTest(skillId = this.selectedSkillId)` |  |
| `ui_canvas_setup` | _captureSkillSandboxState | method | `_captureSkillSandboxState()` |  |
| `ui_canvas_setup` | _restoreSkillSandboxState | method | `_restoreSkillSandboxState()` |  |
| `ui_canvas_setup` | setEnemyBase | method | `setEnemyBase(id)` |  |
| `ui_canvas_setup` | setEnemyHp | method | `setEnemyHp(rawVal)` |  |
| `ui_canvas_setup` | adjustEnemyHp | method | `adjustEnemyHp(delta)` |  |
| `ui_canvas_setup` | toggleEnemyAffix | method | `toggleEnemyAffix(id)` |  |
| `ui_canvas_setup` | clearEnemyAffixes | method | `clearEnemyAffixes()` |  |
| `ui_canvas_setup` | _initCustomEnemyAffixes | method | `_initCustomEnemyAffixes(e, hp)` |  |
| `ui_canvas_setup` | spawnCustomEnemy | method | `spawnCustomEnemy()` |  |
| `ui_canvas_setup` | updateBulletPreview | method | `updateBulletPreview()` |  |
| `ui_canvas_setup` | initSidebar | method | `initSidebar()` |  |
| `ui_canvas_setup` | switchCategory | method | `switchCategory(categoryId)` |  |
| `ui_canvas_setup` | renderScenarioList | method | `renderScenarioList()` |  |
| `ui_canvas_setup` | assetTagColor | arrow | `assetTagColor(tag)` |  |
| `ui_canvas_setup` | loadScenario | method | `loadScenario(scenarioId)` |  |
| `ui_canvas_setup` | triggerScenarioAction | method | `triggerScenarioAction()` |  |
| `ui_canvas_setup` | resetCurrentScenario | method | `resetCurrentScenario()` |  |
| `ui_canvas_setup` | toggleSidebar | method | `toggleSidebar()` |  |
| `ui_canvas_setup` | collapseSidebar | method | `collapseSidebar()` |  |
| `ui_canvas_setup` | _clearV2MatrixOverlay | method | `_clearV2MatrixOverlay()` |  |
| `ui_canvas_setup` | _renderV2MatrixLabels | method | `_renderV2MatrixLabels(labelData)` |  |
| `ui_canvas_setup` | _clearBattlefield | method | `_clearBattlefield()` |  |
| `ui_canvas_setup` | spawnEnemy | method | `spawnEnemy()` |  |
| `ui_canvas_setup` | fireBullet | method | `fireBullet()` |  |
| `ui_canvas_setup` | fireBulletWithEffects | method | `fireBulletWithEffects(recipe)` |  |
| `ui_canvas_setup` | resetBullet | method | `resetBullet()` |  |
| `ui_canvas_setup` | update | method | `update()` |  |
| `ui_canvas_setup` | _moveTrainingNode | method | `_moveTrainingNode(nodeId, mountId)` |  |
| `ui_canvas_setup` | _restoreTrainingNode | method | `_restoreTrainingNode(nodeId, homeId)` |  |
| `ui_canvas_setup` | _mountTrainingCombatStatus | method | `_mountTrainingCombatStatus()` |  |
| `ui_canvas_setup` | _restoreTrainingCombatStatus | method | `_restoreTrainingCombatStatus()` |  |
| `ui_canvas_setup` | _captureTrainingLayoutState | method | `_captureTrainingLayoutState()` |  |
| `ui_canvas_setup` | _setTrainingPanelExpanded | method | `_setTrainingPanelExpanded()` |  |
| `ui_canvas_setup` | _syncTrainingResponsiveLayout | method | `_syncTrainingResponsiveLayout()` |  |
| `ui_canvas_setup` | _bindTrainingLayoutResize | method | `_bindTrainingLayoutResize()` |  |
| `ui_canvas_setup` | _unbindTrainingLayoutResize | method | `_unbindTrainingLayoutResize()` |  |
| `ui_canvas_setup` | _restoreTrainingResponsiveLayout | method | `_restoreTrainingResponsiveLayout()` |  |
| `ui_canvas_setup` | _restoreTrainingLayoutState | method | `_restoreTrainingLayoutState()` |  |
| `ui_canvas_setup` | enter | method | `enter()` |  |
| `ui_canvas_setup` | exit | method | `exit()` |  |
| `ui_canvas_setup` | toggleMainPanel | method | `toggleMainPanel()` |  |
| `ui_canvas_setup` | switchTab | method | `switchTab(tab)` |  |
| `ui_canvas_setup` | TruthBook | class | `TruthBook()` |  |
| `ui_canvas_setup` | constructor | method | `constructor(mainGame)` |  |
| `ui_canvas_setup` | initUI | method | `initUI()` |  |
| `ui_canvas_setup` | getEntries | method | `getEntries()` |  |
| `ui_canvas_setup` | getCategories | method | `getCategories()` |  |
| `ui_canvas_setup` | renderCategoryTabs | method | `renderCategoryTabs()` |  |
| `ui_canvas_setup` | renderEntryList | method | `renderEntryList()` |  |
| `ui_canvas_setup` | createListButton | method | `createListButton(entry)` |  |
| `ui_canvas_setup` | badgeText | arrow | `badgeText(entry.tags && entry.tags[0])` |  |
| `ui_canvas_setup` | getEntryById | method | `getEntryById(entryId)` |  |
| `ui_canvas_setup` | selectEntryById | method | `selectEntryById(entryId)` |  |
| `ui_canvas_setup` | openEntryFromAlchemyTable | method | `openEntryFromAlchemyTable(entryId = 'truth_core_alchemy_table')` |  |
| `ui_canvas_setup` | openAlchemyTableFromTruthBook | method | `openAlchemyTableFromTruthBook()` |  |
| `ui_canvas_setup` | showEntry | method | `showEntry(entry, btnElement)` |  |
| `ui_canvas_setup` | resetDemo | method | `resetDemo()` |  |
| `ui_canvas_setup` | startDemo | method | `startDemo(entry)` |  |
| `ui_canvas_setup` | resize | method | `resize()` |  |
| `ui_canvas_setup` | update | method | `update()` |  |
| `ui_canvas_setup` | filterAndRelease | arrow | `filterAndRelease(arr, keep, release)` |  |
| `ui_canvas_setup` | executeInstruction | method | `executeInstruction(inst)` |  |
| `ui_canvas_setup` | addLog | method | `addLog(text, colorClass = 'text-cyan-400')` |  |
| `ui_canvas_setup` | draw | method | `draw()` |  |
| `ui_canvas_setup` | createCombatContext | function | `createCombatContext(mainGame, canvas)` |  |
| `demo_state_seed` | triggerScreenShake | method | `triggerScreenShake(amount)` |  |
| `demo_state_seed` | ui_triggerScreenShake | method | `ui_triggerScreenShake()` |  |
| `demo_state_seed` | sys_getCombatBounds | method | `sys_getCombatBounds()` |  |
| `demo_state_seed` | spawn_addScore | method | `spawn_addScore()` |  |
| `demo_state_seed` | spawn_addSkillPoint | method | `spawn_addSkillPoint()` |  |
| `demo_state_seed` | spawn_createHitFeedback | method | `spawn_createHitFeedback()` |  |
| `demo_state_seed` | combat_runeCharge_update | method | `combat_runeCharge_update()` |  |
| `demo_state_seed` | combat_runeCharge_draw | method | `combat_runeCharge_draw()` |  |
| `demo_state_seed` | combat_skillCharge_updateUI | method | `combat_skillCharge_updateUI()` |  |
| `demo_state_seed` | ui_updateUI | method | `ui_updateUI()` |  |
| `demo_state_seed` | ui_updateRoundDamage | method | `ui_updateRoundDamage()` |  |

## 巨型函数内部节点 (@section 标记)

### buildEnemyV2Scenarios

| 节点标记 | 说明 |
|----------|------|
| `@section:enemy_v2_asset_status` | 资源命中状态文本 |
| `@section:enemy_v2_scene_list` | 验收场景列表 |

### initUI

| 节点标记 | 说明 |
|----------|------|
| `@section:training_responsive_styles` | 训练场响应式布局样式 |
| `@section:training_accessible_markup` | 训练场可达控制结构 |
