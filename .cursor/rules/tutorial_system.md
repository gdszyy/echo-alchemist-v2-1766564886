# 新手教程系统规范 (tutorial_system.md)

## 1. 模块概述
`tutorial_system.js` 负责管理《回声炼金师》的新手引导流程。首页以紧邻「开始炼成」的文流提示介绍开局，局内按当前操作显示步骤卡片。

## 2. 核心架构与设计原则
- **独立子系统**：遵循全局规范的组合模式，通过 `bind(this)` 注入到 `Game` 实例。
- **无侵入性**：教程逻辑完全独立，不修改任何现有业务代码的执行流程。
- **事件驱动同步**：通过监听 `EventBus` 的阶段切换（`PHASE_CHANGED`）等事件，实现跨阶段的自动步骤推进。
- **真实首局链路**：当前首局 resolver 固定为“遗物 overlay → `marble_pack` → `gathering` → `combat`”；遗物 overlay 不会把 `game.phase` 切成 `relic`，`marble_pack` 也不会进入普通 `selection`。
- **无漏事件延迟**：等待事件命中后同步切换到下一教程步骤，使下一步监听在后续 phase 事件发生前就位；禁止重新引入固定 600ms 步骤延迟。
- **动态 DOM 生成**：教程所需的遮罩层、高亮框和提示卡片均在运行时动态创建，不污染原始的 `index.html` 结构。

## 3. 状态管理
- **全局状态**：`saveData.tutorialCompleted`（布尔值）。用于记录教程是否已完成。
  - 在 `sys_loadSaveData` 中做了向下兼容：若该字段不存在（老存档），默认设为 `true` 以避免打扰老玩家。
- **内部状态**：
  - `_tutorialActive`：当前是否处于教程进行中。
  - `_tutorialStepIndex`：当前进行的步骤索引。
  - `_tutorialUnsubscribers`：保存当前步骤注册的 `EventBus` 监听器清理函数。
  - `_tutorialStartCancel` / `_tutorialPendingStartUnsubscribe`：下一绘制启动句柄与 pending phase 监听；重排启动、跳过、结束或离开 `meta` 时必须成对取消。
  - `_tutorialStartEpoch` / `_tutorialStepEpoch`：隔离旧启动调度与旧步骤监听，防止重开后的旧回调推进新会话。

`tutorialCompleted = true` 只能由 `tutorial_complete()` 写入；`tutorial_end()` 只负责清理。跳过与正常完成都调用同一个幂等完成入口，重复调用不得重复保存。

账号是否已学会首发与存档是否仍是五回合教学局分别记录。续玩时，未完成首发的教学局恢复遗物、研磨或开火处对应步骤；已经发射则只恢复教学局规则。旧 v2 只在能识别教学特有的首领排期时迁移。教学赠送的风和飞剑钉各三枚、三级，购买的下一局强化另加一级钉。

## 4. 教程步骤配置 (TUTORIAL_STEPS)
所有教程步骤通过常量数组 `TUTORIAL_STEPS` 静态配置，每个步骤对象包含以下属性：
- `id` (string): 步骤唯一标识。
- `homeHint` (boolean): 将提示卡放到首页真实开始按钮前，随首页容器显隐。
- `nextLabel` (string|null): 首页主动查看下一条提示的次要按钮文案。
- `phase` (string|null): 触发该步骤所需的游戏阶段。
- `targetId` (string|null): 需要高亮的 DOM 元素 ID（为 `null` 时显示全屏半透明遮罩）。
- `highlightSelector` (string|null): 优先使用的高亮元素 CSS 选择器。
- `title` (string): 卡片标题。
- `content` (string|Function): 卡片内容（支持 HTML 标签），或接收 `{ coarsePointer }` 后返回 HTML 的函数。
- `position` (string): 卡片相对高亮元素的位置（`top`, `bottom`, `center`），或无高亮操作步骤使用的 `bottom-fixed`。
- `waitForEvent` (string|null): 如果设置了事件名（如 `EVENT_TYPES.PHASE_CHANGED`），将隐藏「下一步」按钮，等待该事件触发。
- `waitForEventFilter` (Function|null): 过滤事件数据，返回 `true` 时才算满足条件。
- `autoAdvance` (boolean): 事件触发后是否自动进入下一步。

当前教程共有五步。

1. `welcome` 显示首次炼成提示，可直接开始，也可主动查看开局提示。
2. `start_run` 在同一位置显示开局说明。两步都等待 `tutorial:relic_shown`，只有当前处于 `meta` 且遗物选择来源为 `run_start` 才进入遗物步。
3. `relic_selection`（等待 `PHASE_CHANGED -> gathering`）
4. `gathering_intro`（等待 `PHASE_CHANGED -> combat`）
5. `combat_intro` 在实际消耗弹药并发出 `UI_AMMO_FIRED` 时调用 `tutorial_complete()`，当帧移除教学卡，让玩家看见第一发命中。新手局继续按五回合规则运行。

不得恢复已失效的 `marble_selection` / `confirm_selection` 步骤；首局 `marble_pack` 已自动生成三枚弹珠并直接进入研磨。

## 5. 对外接口 (API)
- `tutorial_checkAndStart()`：在游戏初始化（`sys_loadSaveData` 后）调用，检查是否需要启动教程。
- `tutorial_start()`：启动教程（从第一步开始）。**仅供可取消的初始化调度调用**，不应直接由 UI 按钮调用；非 `meta` 或已完成状态必须拒绝启动。
- `tutorial_restartFromHome()`：仅在首页设置中启动五步演示。先记录 `_onboardingDemoSnapshot`，再开启 `_isOnboardingReplay`。演示保留在首页，使用独立弹匣和遗物选择，不进入正式开局、发奖或结算流程。
- `tutorial_end()`：清理待启动任务、监听与界面。演示退出时还原原账户、局外货币和战役引用，释放快照；正式续局只读，不用旧快照覆盖更新的存档。
- `tutorial_complete()`：原教程的幂等持久化入口。演示完成、跳过、关闭或返回首页只清理会话，不改写完成标志。
- `tutorial_nextStep()`：前进到下一步。
- `tutorial_skipAll()`：通过 `tutorial_complete()` 跳过当前教程，演示不记完成。

## 6. 注意事项与修改规范
- **重开教程入口边界**：重开教程入口仅限**从首页打开的设置面板**（`pause-home-only`）；战斗、工坊及其他局内暂停菜单不提供该入口。重玩采用隔离无经济结算的演示会话，严禁覆盖正式续局、局外货币、永久升级、解锁标志或战役世界。
- **设置按钮调用规范**：首页设置按钮调用 `tutorial_restartFromHome()`，不得调用正式开局或清档方法。演示沿用五个步骤 ID，操作只推进演示，不绑定真实开始按钮。
- **原教程首页提示**：前两步使用真实开始按钮前的文流卡片；该布局不适用于隔离演示。
- **启动竞态**：禁止使用未持有句柄的固定 800ms/400ms `setTimeout`。初始化与重开均由 `_tutorial_scheduleStart()` 安排到下一次绘制，并由 `_tutorial_cancelPendingStart()` 统一取消。
- **设备文案**：遗物卡在桌面是单击确认；`(pointer: coarse)` 设备是首次轻触预览、再次轻触确认。步骤内容允许使用函数按设备生成 HTML，不得用同一条“两次点击”文案覆盖桌面。
- 研磨教学使用台面的真实落点标记和「投下 3 枚」按钮。点击盘面选位后玩家仍可打开编辑器，只有明确投下才能启动弹珠。首发教学需为弹膛、供弹轨、符文槽和实际瞄准留出空间。
- **修改步骤文本**：修改 `tutorial_system.js` 顶部的 `TUTORIAL_STEPS` 数组；动态内容由 `_tutorial_resolveContent()` 解析。
- **新增高亮目标**：确保目标元素在对应阶段是可见的（`display !== 'none'` 且 `opacity > 0`），否则高亮框可能定位失败。
- **清理监听器**：步骤切换或教程结束时，必须调用 `_tutorial_cleanupListeners()`，防止内存泄漏或多次触发。
- **旧存档兼容**：账号分流由 `sys_loadSaveData()` 在合并前判定，标准首局使用独立的 `onboardingRun`。重玩不重置 `tutorialCompleted`，不改变 `onboarding` 或正式局资格。

## 7. 验证

修改教程子系统后至少运行：

```bash
node --check src/tutorial_system.js
node tests/validate_tutorial_flow.mjs
node tests/validate_phase_contracts.mjs
```

专项 T1 覆盖启动取消、来回切换首页容器并保留步骤、错误来源和阶段拒绝、两个首页步骤各自直达遗物一次、重复重开、跳过、监听幂等清理、设备文案、落点选择与投放的区分、单一完成写入。桌面与 390×844 的全新存档均须经研磨到首次发射，并检查完成教程后的持久化。

首页提示及遗物选择步均隐藏遮罩。桌面和触屏的真实点击与前后像素采样见 `tests/pixel_touch_controls.py`。

首发提示以卡片实测高度判断上、下留白。短屏优先选首波敌人与炮台之间的空行，按实际敌人边缘和当前视口重新定位。瞄准期间盘面尺寸固定，正文允许触摸穿过。
