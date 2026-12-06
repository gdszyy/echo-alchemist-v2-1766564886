# src/pinboard_modules.js 函数索引

> code-indexer 2.3.0 | 总行数: 1820 | 函数数: 81 | 语言: javascript
> Source SHA256: `f360981cae3c8a5a66af3b0b95e572fe93d9f3c6dce6c506e7b143a10b3ac8b5`
> **本文件由 code-indexer 脚本自动生成，严禁手动编辑。**

## 函数列表

> 定位方式：先按“模块”搜索 `@section`，再在源文件中搜索函数名。

| 模块 | 函数名 | 类型 | 签名 | 备注 |
|------|--------|------|------|------|
| `（未分组）` | createModuleUid | function | `createModuleUid(moduleId)` |  |
| `（未分组）` | createModuleInstance | function | `createModuleInstance(moduleId, seed = {})` |  |
| `（未分组）` | createModuleRef | function | `createModuleRef(anchorIdx)` |  |
| `（未分组）` | isModuleRef | function | `isModuleRef(entry)` |  |
| `（未分组）` | getModuleIdFromEntry | function | `getModuleIdFromEntry(entry)` |  |
| `（未分组）` | getModuleInstance | function | `getModuleInstance(entry)` |  |
| `（未分组）` | normalizeModuleEntry | function | `normalizeModuleEntry(entry)` |  |
| `（未分组）` | normalizeModuleInventory | function | `normalizeModuleInventory(inventory)` |  |
| `（未分组）` | addModuleComponentToInventory | function | `addModuleComponentToInventory(inventory, moduleId)` |  |
| `（未分组）` | getDefaultSlotOrder | function | `getDefaultSlotOrder(totalSlots, cfg = CONFIG.gameplay || {})` |  |
| `（未分组）` | getActiveModuleSlots | function | `getActiveModuleSlots(unlockedSlots, totalSlots, cfg = CONFIG.gameplay || {})` |  |
| `（未分组）` | getActiveModuleSlotSet | function | `getActiveModuleSlotSet(unlockedSlots, totalSlots, cfg = CONFIG.gameplay || {})` |  |
| `（未分组）` | migrateModuleLayoutToCurrentGrid | function | `migrateModuleLayoutToCurrentGrid(layout, totalSlots, defaultSlots)` |  |
| `（未分组）` | shouldResetLegacyStarterLayout | function | `shouldResetLegacyStarterLayout(layout, totalSlots, defaultSlots)` |  |
| `（未分组）` | ensureModuleLayoutInstances | function | `ensureModuleLayoutInstances(layout, totalSlots, defaultSlots = CONFIG.gameplay.moduleDefaultSlots || 3)` |  |
| `（未分组）` | getRandomPegTypeFromWeights | function | `getRandomPegTypeFromWeights(weights)` |  |
| `（未分组）` | applyWeightedPegTypes | function | `applyWeightedPegTypes(pegs, ctx)` |  |
| `（未分组）` | rollStarterPegType | function | `rollStarterPegType(random = Math.random)` |  |
| `（未分组）` | generateStaggeredPegs | function | `generateStaggeredPegs(originX, originY, w, h, cols, rows, type = 'normal')` |  |
| `（未分组）` | generateFunnelPegs | function | `generateFunnelPegs(originX, originY, w, h, topCols, rows)` |  |
| `（未分组）` | markFusionFocus | function | `markFusionFocus(pegs, originX, originY, w, h, maxPriority = 3)` |  |
| `（未分组）` | makePegAt | function | `makePegAt(ox, oy, w, h, px, py, type = 'normal', row = 0, col = 0)` |  |
| `（未分组）` | makeBarrierAt | function | `makeBarrierAt(ox, oy, w, h, ax, ay, bx, by, type = 'pink', row = 0, col = 0)` |  |
| `（未分组）` | hasNearbyPeg | function | `hasNearbyPeg(pegs, x, y, minDistance)` |  |
| `（未分组）` | addModuleSeamPegs | function | `addModuleSeamPegs(pegs, ox, oy, w, h, moduleId)` |  |
| `（未分组）` | enforceCirclePegSpacing | function | `enforceCirclePegSpacing(pegs, minDistance = MIN_PEG_SPACING)` |  |
| `（未分组）` | buildGuideFin | function | `buildGuideFin(ox, oy, w, h, mirror = false)` |  |
| `（未分组）` | build | method | `build(ox, oy, w, h)` |  |
| `（未分组）` | build | method | `build(ox, oy, w, h)` |  |
| `（未分组）` | build | method | `build(ox, oy, w, h)` |  |
| `（未分组）` | build | method | `build(ox, oy, w, h)` |  |
| `（未分组）` | build | method | `build(ox, oy, w, h)` |  |
| `（未分组）` | build | method | `build(ox, oy, w, h)` |  |
| `（未分组）` | build | method | `build(ox, oy, w, h)` |  |
| `（未分组）` | build | method | `build(ox, oy, w, h, ctx, slotIdx)` |  |
| `（未分组）` | build | method | `build(ox, oy, w, h)` |  |
| `（未分组）` | build | method | `build(ox, oy, w, h)` |  |
| `（未分组）` | build | method | `build(ox, oy, w, h)` |  |
| `（未分组）` | build | method | `build(ox, oy, w, h)` |  |
| `（未分组）` | build | method | `build(ox, oy, w, h)` |  |
| `（未分组）` | build | method | `build(ox, oy, w, h)` |  |
| `（未分组）` | build | method | `build(ox, oy, w, h)` |  |
| `（未分组）` | build | method | `build(ox, oy, w, h)` |  |
| `（未分组）` | build | method | `build(ox, oy, w, h)` |  |
| `（未分组）` | build | method | `build(ox, oy, w, h)` |  |
| `（未分组）` | build | method | `build(ox, oy, w, h)` |  |
| `（未分组）` | build | method | `build(ox, oy, w, h)` |  |
| `（未分组）` | build | method | `build(ox, oy, w, h)` |  |
| `（未分组）` | build | method | `build(ox, oy, w, h)` |  |
| `（未分组）` | build | method | `build(ox, oy, w, h)` |  |
| `（未分组）` | build | method | `build(ox, oy, w, h)` |  |
| `（未分组）` | build | method | `build(ox, oy, w, h)` |  |
| `（未分组）` | build | method | `build(ox, oy, w, h)` |  |
| `（未分组）` | build | method | `build(ox, oy, w, h)` |  |
| `（未分组）` | build | method | `build(ox, oy, w, h)` |  |
| `（未分组）` | build | method | `build(ox, oy, w, h)` |  |
| `（未分组）` | build | method | `build(ox, oy, w, h)` |  |
| `（未分组）` | build | method | `build(ox, oy, w, h)` |  |
| `（未分组）` | build | method | `build(ox, oy, w, h)` |  |
| `（未分组）` | build | method | `build(ox, oy, w, h)` |  |
| `（未分组）` | build | method | `build(ox, oy, w, h)` |  |
| `（未分组）` | build | method | `build(ox, oy, w, h)` |  |
| `（未分组）` | build | method | `build(ox, oy, w, h)` |  |
| `（未分组）` | build | method | `build(ox, oy, w, h)` |  |
| `（未分组）` | build | method | `build(ox, oy, w, h)` |  |
| `（未分组）` | build | method | `build(ox, oy, w, h)` |  |
| `（未分组）` | build | method | `build(ox, oy, w, h)` |  |
| `（未分组）` | build | method | `build(ox, oy, w, h)` |  |
| `（未分组）` | build | method | `build(ox, oy, w, h)` |  |
| `（未分组）` | createDefaultModuleLayout | function | `createDefaultModuleLayout(totalSlots, activeSlots = CONFIG.gameplay.moduleDefaultSlots || 3)` |  |
| `（未分组）` | selectFusionTargetPegs | function | `selectFusionTargetPegs(pegs, fusion, canvasWidth, canvasHeight, randomize = false)` |  |
| `（未分组）` | applyModulePegStates | function | `applyModulePegStates(pegs, ctx, moduleInstance)` |  |
| `（未分组）` | setModulePegState | function | `setModulePegState(moduleEntry, peg, state)` |  |
| `（未分组）` | remapModulePegStates | function | `remapModulePegStates(instance, newModuleId)` |  |
| `（未分组）` | collectModuleLayoutOverflow | function | `collectModuleLayoutOverflow(layout, inventory = [])` |  |
| `（未分组）` | initializeStarterPinboard | function | `initializeStarterPinboard(game, random = Math.random)` |  |
| `（未分组）` | buildModuleEntities | function | `buildModuleEntities(moduleEntry, originX, originY, width, height, ctx, slotIdx)` |  |
| `（未分组）` | calcModuleSlotRect | function | `calcModuleSlotRect(slotIdx, canvasWidth, canvasHeight, cfg, span)` |  |
| `（未分组）` | getModuleSpan | function | `getModuleSpan(moduleId)` |  |
| `（未分组）` | getModuleMetaSummary | function | `getModuleMetaSummary(moduleId)` |  |
| `（未分组）` | getCoveredSlots | function | `getCoveredSlots(anchorIdx, span, totalCols, totalRows)` |  |
