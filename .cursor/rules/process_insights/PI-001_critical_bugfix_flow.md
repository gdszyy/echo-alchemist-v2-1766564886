---
id: "PI-001"
version: "v1.12"
last_updated: "2026-12-04"
author: "tsk-b1def027-9d1"
related_modules: ["game_phase", "ui_system", "game_system", "entities/enemy", "entities/projectile"]
status: "active"
---

# PI-001: 核心 Bug 修复流程与高频陷阱

研磨成品进入当前弹膛后，还要核对下轮实际补弹的基础配方。相同原料 ID 的新旧成品可能只有数值不同，验收应记录三槽伤害、实际发射、已用余量和刷新后的下一轮。正常弹尽已有敌方行动路径。重复的回合入口曾同时补回旧弹、清除在途连射、重置首发。比较队列仅供确认，不能在空仓时拿来自动补弹。[弹仓回归](../../../tests/validate_workshop_ammo_persistence.mjs)

更换首领精灵后，旧存档里的多边形可以继续通过形状合法性检查，却让实弹在腿间的空隙提前爆开。碰撞复验应采集当前帧真正提交给画布的躯体，用侧翼、腿间、环内向外、空舱向上四种弹道比较接触坐标。显示掩码应取加盾膜和状态覆层前的实体，位移与取整则取该帧最终绘制坐标。[实弹回归](../../../tests/arcade_enemy_contacts.py)

同一终局可以从战斗帧或回合自增之后到达。回合、越线敌人、补偿和装备都在真实终点取快照。近五轮的发射历史用于配装分析，无法重建所有战斗伤害。验总伤害时还应提供全额和部分格挡的敌人，逐轮与整局能同时高估同一次被格挡的打击。[可复核的游玩记录](../../../docs/design/player-experience/README.md)

## 流程概述

本洞察记录了在 `game_phase.js`、`ui_system.js`、`game_system.js` 三个核心文件中修复 Bug 时反复出现的隐蔽逻辑陷阱。这些问题在代码表面上看似独立，但实际上都源于同一类根因：**状态赋值的重复执行**或**条件判断的顺序依赖**。

## 核心防坑指南

### 坑 1: `phase_switchPhase` 内外的双重赋值

**现象**：修改游戏阶段切换逻辑后，`this.phase` 的值与预期不符，或某些阶段初始化逻辑被执行两次。

**根因**：`phase_switchPhase('combat')` 内部已执行 `this.phase = newPhase`，但历史代码中在调用处之后还有一行 `this.phase = 'combat'` 的冗余赋值。两次赋值在大多数情况下结果相同，但在阶段切换逻辑被重构后，可能导致状态不一致。

**正确做法**：所有阶段切换**必须且只能**通过调用 `phase_switchPhase(phaseName)` 完成，调用处不得再手动赋值 `this.phase`。

**关键位置**：`src/game_phase.js` → `phase_startCombatPhase` 约第 280 行

---

### 坑 2: `round++` 在两处执行导致回合计数翻倍

**现象**：游戏回合数异常跳跃（如从第 1 回合直接跳到第 3 回合），或某些依赖 `this.round` 的难度曲线计算出现偏差。

**根因**：`round++` 同时存在于 `phase_advanceWave` 和 `phase_finalizeRound` 中，导致每次波次推进时回合数被递增两次。

**正确做法**：`round++` 的**唯一执行位置**是 `phase_finalizeRound`。在 `phase_advanceWave` 中严禁出现 `round++` 或任何对 `this.round` 的递增操作。

**关键位置**：`src/game_phase.js` → `phase_advanceWave` 约第 26 行 / `phase_finalizeRound`

---

### 坑 3: `meta_buyUpgrade` 中 `setDeepValue` 的双重调用

**现象**：购买临时升级后，效果数值变为预期的 2 倍（如应加 10 点攻击力，实际加了 20 点）。

**根因**：`isTemporary` 分支内外各调用了一次 `setDeepValue`，导致临时升级的数值被应用两次。

**正确做法**：将 `effectValue` 的计算提取到 `if/else` 分支之外，确保 `setDeepValue` 只被调用一次，由 `if/else` 控制的仅是"是否记录到临时升级列表"的逻辑。

**关键位置**：`src/ui_system.js` → `meta_buyUpgrade` 约第 1173 行

---

### 坑 4: `multicast` 徽章颜色条件判断顺序

**现象**：多重射击数量达到 10 次及以上时，徽章仍显示紫色而非金色。

**根因**：条件判断顺序为 `if (item.multicast >= 5)` 在前，`>= 10` 在后，导致金色条件永远无法到达。

**正确做法**：多条件的阈值判断**必须从大到小排列**（先判断 `>= 10`，再判断 `>= 5`），确保高阈值优先匹配。这是一个通用的编程规范，在所有类似的分级显示逻辑中均须遵守。

**关键位置**：`src/ui_system.js` 约第 930 行

---

### 坑 5: `specialSlots` 初始化类型错误

**现象**：游戏重置后，调用 `specialSlots.forEach(s => s.draw())` 时抛出 `TypeError: s.draw is not a function`。

**根因**：`sys_resetGame` 中将 `this.specialSlots` 初始化为字符串数组 `["skill_point"]`，而非 `SpecialSlot` 实例数组。后续的 `forEach` 遍历到字符串时无法调用 `.draw()` 方法。

**正确做法**：`sys_resetGame` 中 `this.specialSlots` 必须初始化为**空数组 `[]`**。`SpecialSlot` 实例的创建和推入由 `phase_gathering_initPachinko` 在每次进入研磨阶段时动态完成。

**关键位置**：`src/game_system.js` → `sys_resetGame` 约第 253 行

### 坑 6: `phase_handleInputStart` 研磨阶段点击区域阈值过小

**现象**：研磨阶段点击钉盘中下部区域时，没有弹珠发射出来。

**根因**：`phase_handleInputStart` 中的点击区域判断为 `pos.y < this.height * 0.4`，仅覆盖屏幕上方 40%。钉盘分布在屏幕 20%~70% 高度，点击钉盘中下部区域时 `pos.y >= this.height * 0.4`，被错误路由到"倾斜模式"（`isTiltingGrip = true`）而非发射弹珠。

**正确做法**：将阈值改为 `pos.y < this.height * 0.85`，覆盖屏幕上方 85% 的区域。底部手柄区域已在 `game_system.js` 的 `input_handleInputStart` 中提前拦截，无需在 `phase_handleInputStart` 中重复判断。

**关键位置**：`src/game_phase.js` → `phase_handleInputStart` 第 723 行（修复后）

### 坑 7: `_isRuneLauncherOpen` PC 模式下永远返回 `true`，屏蔽所有 PC 端输入

**现象**：移动端可以正常释放弹珠，PC 端（横屏宽屏布局）点击 canvas 完全无响应。

**根因**：`_isRuneLauncherOpen()` 函数中，PC 模式下符文发射器被迁移到右侧边栏后，`panel.dataset.pcMigrated` 被设置为 `'true'`，函数直接 `return true`。这导致 `input_handleInputStart`、`input_handleInputMove`、`input_handleInputEnd` 三个函数的第一行 `if (this._isRuneLauncherOpen()) return;` 在 PC 端**永远提前 return**，所有鼠标事件被完全屏蔽。

**正确做法**：PC 模式下符文发射器常驻在 `#pc-right-sidebar`（canvas 之外的独立容器），不会遮挡 canvas，不应视为"发射器打开"状态，应返回 `false`。将 `return true` 改为 `return false`。

**关键位置**：`src/game_system.js` → `_isRuneLauncherOpen` 函数（修复后第 699 行）

### 坑 8: 替换子弹阶段跳过后 `confirmBtn.onclick` 未恢复，导致无法发射子弹

**现象**：纯净精华（`pure_essence`）命运时刻触发且 `ammoQueue` 非空时，玩家在「替换当前子弹」阶段点击「跳過」后，进入正常的纯净精华弹珠选择界面。选好弹珠并注入符文后，点击「注入後開始煉金」按钮无响应，游戏直接以空 `ammoQueue` 进入战斗阶段，触发「彈藥耗盡」→ 敌人回合无限循环。

**根因**：`ui_renderReplaceAmmoUI()` 在渲染替换阶段 UI 时，将 `confirmBtn.onclick` 覆盖为 `sys_confirmReplaceAmmo`。玩家跳过后，`sys_skipReplaceAmmo()` 调用 `_proceedToFateMomentSelection()` 进入正常选择界面，但该函数**没有恢复 `confirmBtn.onclick` 为 `ui_confirmSelection`**。`sys_confirmReplaceAmmo` 在 `replaceAmmoContext.active === false` 时直接 `return`，导致 `marbleQueue` 始终为空，`phase_startGatheringPhase()` 从未被调用。

**正确做法**：在 `_proceedToFateMomentSelection()` 中，设置 `confirmBtn.disabled = true` 的同时，**必须恢复** `confirmBtn.onclick = () => this.ui_confirmSelection()`，确保后续正常选择确认流程能正确执行。

**关键位置**：`src/game_system.js` → `_proceedToFateMomentSelection` → `confirmBtn` 处理块

---

### 坑 9: `ui_confirmSelection` 调用不存在的 `sys_confirmSelection`，导致“开始炼金”按鈕完全无响应

**现象**：选中三个弹珠后，点击“开始炼金”（`#confirm-selection-btn`）按鈕没有任何反应，游戏停留在弹珠选择界面，无法进入研磨阶段。

**根因**：`ui_confirmSelection()` 函数体只有一行 `if (typeof this.sys_confirmSelection === 'function') this.sys_confirmSelection()`，而 `sys_confirmSelection` 在整个代码库中**从未被定义**。`typeof` 检查为 `false`，函数直接返回，`marbleQueue` 永远不会被填充，`phase_startGatheringPhase()` 永远不会被调用。

**正确做法**：`ui_confirmSelection()` 必须自行完成完整的确认逻辑：
1. 检查 `selectedMarbles.length === ui_getSelectionRequirement()`
2. `this.marbleQueue = this.selectedMarbles.map(i => this.marblesPool[i])`
3. 处理 `pure_essence` 分支（符文注入、`doubleAssimilationBoostRounds` 写入）
4. 清理 `selectionMode`、`selectionInjectedRune`、`selectionPreviewState`、`fateMomentContext`、`replaceAmmoContext`
5. 调用 `this.phase_startGatheringPhase()`

**关键位置**：`src/ui_system.js` → `ui_confirmSelection`

---

### 坑 10: `sys_skipGrindGetRune` 未充能 `ammoQueue`，跳过研磨后子弹列表为空

**现象**：纯净符文（`pure_essence`）命运时刻触发时，玩家在选择界面点击「跳过研磨，随机符文」后，直接进入战斗阶段。战斗阶段展示「弹藥耗尽」，玩家无法发射，游戏直接进入敌人回合循环。

**根因**：`sys_skipGrindGetRune()` 在清理状态时将 `ammoQueue` 直接设为 `[]`，没有用 `_chargedAmmoQueue`（上回合保留的充能子弹）或 `marbleQueue`（当前弹珠队列）编译充能子弹。跳过后 `phase_startCombatPhase()` 被调用，但 `ammoQueue` 为空，战斗阶段立即显示「弹藥耗尽」。

**正确做法**：在 `sys_skipGrindGetRune()` 中，在清空 `marbleQueue` 之前，必须先将子弹充能到 `ammoQueue`：
1. 优先使用 `_chargedAmmoQueue`（上回合充能子弹）直接赋値给 `ammoQueue`。
2. 如果 `_chargedAmmoQueue` 为空，则遍历 `marbleQueue`，调用 `calc_compileCollectionToRecipe` 编译并 `push` 到 `ammoQueue`。
3. 最后才清空 `_chargedAmmoQueue`、`marbleQueue`。

**关键位置**：`src/game_system.js` → `sys_skipGrindGetRune` 第 801 行左右

---

---

### 坑 11: `fieldLootItems` 渲染放在 `sys_loop` 全局循环（无阶段限制），导致宝石泄漏到 `selection` 阶段且无入场动画

**现象**：纯净弹珠（`pure_essence`）或混沌弹珠（`chaos_essence`）掉落后，宝石（`FieldLootItem`）在战斗阶段没有入场动画（宝石直接显示在纯黑背景上），且在命运抟择（`selection`）阶段仍然显示在屏幕上。

**根因**：`sys_loop` 第6步的 `fieldLootItems` 渲染没有阶段限制，在所有阶段（包括 `selection`）都会执行 `update` 和 `draw`。同时，该渲染在 `phase_combat_update` 的 LAYER 2（实体层）的 `ctx.restore()` 之外，没有 `entityShiftX/Y` 视差偏移。当战斗阶段结束、切换到 `selection` 阶段时，`phase_combat_update` 不再被调用，战斗背景消失，宝石渲染在纯黑 canvas 上，看起来像“没有动画”。另外，`phase-selection` DOM 没有背景色（透明），宝石透过 DOM 层显示在 canvas 上，造成“一直停留在屏幕上”的视觉效果。

**正确做法**：将 `fieldLootItems` 的 `update`/`draw` 循环移入 `phase_combat_update` 的 LAYER 2 内部（紧跟 `runeLootItems` 渲染块之后，在 `ctx.restore()` 之前），并从 `sys_loop` 第6步移除该渲染。这样宝石就能：
1. 享有与敌人相同的视差偏移（`entityShiftX/Y`），位置正确
2. 只在 `combat`/`training` 阶段渲染，不会泄漏到 `selection` 等其他阶段

**关键位置**：`src/game_phase.js` → `phase_combat_update` LAYER 2 结尾（`runeLootItems` 渲染块之后，`ctx.restore()` 之前）；`src/game_system.js` → `sys_loop` 第6步（已替换为注释）

---

### 高回合遇到运输敌后首页缺少「继续」

从普通 R39 打进 R40 时，运输敌会把五格占地写成 `footprintCells: 5`，另存 `[[1,1,1],[1,0,1]]` 表示实心位置。旧校验只接受数组，因而把刚写成的战场档判为 `payload_shape`。只用 1×1 敌人做保存测试会漏掉这个问题。保留出错的原档，用同一档走首页继续、暂停保存、刷新、打开研磨台与回到战场，并重查运输敌生命、掩码和首领。老档已在旧版首页被清除时，新代码只能读取仍存在的副本。

## 关键耦合点

- `phase_advanceWave` 和 `phase_finalizeRound` 共同维护 `this.round`，修改任一函数时必须检查另一个。
- `meta_buyUpgrade` 依赖 `CONFIG` 中的升级配置结构，修改配置格式时需同步检查此函数。
- `specialSlots` 的生命周期横跨 `game_system.js`（重置）和 `game_phase.js`（初始化），两处必须保持一致。
- `fieldLootItems` 必须在 `phase_combat_update` 的 LAYER 2 内渲染，不能放在 `sys_loop` 的全局渲染循环中（无阶段限制）。

同一只怪连续受击时，单看盾层或一张截图均无法判断膜的时长是否正确。取实际弹体重复接触，再换一颗独立弹并调用两次无来源伤害，各自核对层数和生命。用末个可见刻、下一刻归零检验盾膜。同一时长表同时驱动命中和绘制，部分吸收也要覆盖。[七种盾的实际结算](../../../docs/design/workshop-emplacement/review/护盾终验.md)

## 版本变更日志

**转屏与恢复。** 窗口监听和 `sys_resize` 以前都会重建研磨盘，改一次尺寸会重掷已保存的钉子。战斗中直接以新显示宽度替代世界宽度也会裁掉旧敌人。固定一局的物理场地后，检查 Canvas 缓冲、Pixi 叠层、透明按钮和指针四者对同一舞台矩形的映射。用异宽旧档对照裁切数量，并在投珠前后转屏校验钉子、触点和队列。[实测](../../../docs/design/full-pixel/gameplay.md)

| 版本 | 日期 | 变更内容 | 作者 |
|------|------|---------|------|
| v1.0 | 2026-04-16 | 初始记录，整合 tsk-b1def027-9d1 的 5 个致命 Bug 修复经验 | repo-indexer |
| v1.1 | 2026-04-16 | 新增坑 6：研磨阶段点击区域阈值过小（`phase_handleInputStart` `pos.y < height * 0.4` 导致弹珠无法发射） | echo-developer |
| v1.2 | 2026-04-16 | 新增坑 7：PC 端 `_isRuneLauncherOpen` 返回 `true` 屏蔽所有 PC 端鼠标输入 | echo-developer |
| v1.3 | 2026-04-20 | 新增坑 8：替换子弹阶段跳过后 `confirmBtn.onclick` 未恢复，导致纯净精华选择后无法发射子弹、直接循环敌人回合 | echo-developer |
| v1.4 | 2026-04-21 | 新增坑 9：`ui_confirmSelection` 调用不存在的 `sys_confirmSelection`，导致“开始炼金”按鈕完全无响应 | echo-developer |
| v1.5 | 2026-04-22 | 新增坑 10：`sys_skipGrindGetRune` 未充能 `ammoQueue`，跳过研磨后子弹列表为空导致敌人回合循环 | echo-developer |
| v1.6 | 2026-04-25 | 新增坑 11：`fieldLootItems` 渲染放在 `sys_loop` 全局循环（无阶段限制），导致宝石在 `selection` 阶段泄漏显示且无入场动画 | echo-developer |
| v1.7 | 2026-12-03 | 记录转屏重掷钉盘、异宽存档裁切敌人及触点复验 | Codex |
| v1.8 | 2026-12-03 | 补充盾膜时长、连续碰撞与超额蓄能的实弹检查 | Codex |
| v1.9 | 2026-12-03 | 补充越线现场快照、回合与整局伤害对账、全额和部分格挡的反例 | Codex |
| v1.10 | 2026-12-04 | 追溯运输敌实际占格数引发的高回合续局失败 | Codex |
| v1.11 | 2026-12-04 | 用当前实体像素独立复算首领边缘、环孔与母架空舱的真实弹道 | Codex |
| v1.12 | 2026-12-04 | 核对研磨确认与下一轮的实际配方，记录合法弹尽及重复开战回调的反例 | Codex |
