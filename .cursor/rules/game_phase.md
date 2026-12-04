---
description: "阶段转换逻辑与状态机规范"
globs: ["src/game_phase.js"]
---
# 游戏阶段规范 (Game Phase)

## 1. 状态机概述
普通局开局从遗物选择和首包研磨进入战斗。每轮守住防线后，先处理回合奖励。满足加工条件时可进入工作台，其余回合沿用已有配方守线。教学局与试炼场有独立的结束规则。[玩家循环与入口](../../docs/design/player-experience/features/README.md)
- 阶段流转由 `game_phase.js` 统一管理。
- 严禁跨阶段直接调用生命周期方法，必须通过标准状态机接口切换。

### 1.1 Run 生命周期与异步所有权（2026-07-18）

- `game_system.js` 用 `_runLifecycleEpoch` 标识整局所有权；abandon、gameover、清档和新局重置必须通过 `sys_invalidateRunLifecycle(reason)` 让上一局的 timer、rAF、banner、resolver 与动画回调失效。清除原生 timer 只是优化，回调执行前仍必须校验 token。
- `phase_switchPhase(newPhase)` 仅在阶段真实变化时递增 `_phaseLifecycleEpoch`。阶段内异步使用 run token；不得跨阶段存活的回调使用 `{ phaseBound: true }`。
- gameplay 延迟回调统一通过 `sys_scheduleLifecycleTimeout()` / `sys_scheduleLifecycleFrame()` 注册，并提供取消清理。新代码不得在阶段推进、奖励结算或 overlay 返回路径新增无守卫的 `setTimeout` / `requestAnimationFrame`。
- `sys_runOrDeferLifecycleContinuation()` 只允许两类暂存：当前 gameplay phase 被 pause lease 冻结，或当前处于 `truth_book` 且 `truthBookReturnState.phase` 明确等于回调的预期 phase。真实换阶段、返回目标不匹配或 run token 失效时必须取消，不得在新流程背后推进旧状态机。
- 暂停是可嵌套所有权，不是布尔开关。每个 overlay 通过 `sys_acquirePauseLease(ownerId)` 获取不透明 token，只能用 `sys_releasePauseLease(token)` 释放自己的 lease；最后一个 lease 释放后才恢复模拟。
- 阶段切换与 run 失效必须调用 `input_cancelActiveInteraction()`。`touchcancel` / `pointercancel` 与普通结束共用幂等清理，但取消路径绝不能提交待发射输入。
- gameover 首次命中必须先写终局状态并 invalidate run；`phase_combat_update()` 在 `gameOver` 后立即返回，禁止后续帧重复排队终局 callback。结算页的 50ms 安全延迟必须通过 `sys_scheduleLifecycleTimeout()` 注册，reset/new-run 即使被 fake clock 强制执行旧 callback 也不得复活 gameover。
- 若进入战斗被未完成药剂炼成拒绝，必须由 run-token 约束的单一 continuation 持有重试；替换子弹、混沌升级和 gathering 收尾不得先清上下文或写入 selection 存档。药剂处理后的保存边界只重试一次，abandon/reset 必须取消该 owner。

## 2. 各阶段职责与出入口条件

### 2.0 研磨台的投放输入

在待投状态，点击盘面或拖动标记只选择横向投放位置。玩家按「投下 3 枚」才会启动这一批弹珠。确认按钮以外的 DOM 触摸由对应控件完成，画布接管并结束从画布起手的手势。珠在飞行或能量球正在入瓶时锁定编辑和再次投放。全部收齐后留在台面审阅成品，再由玩家确认装填。

### 2.1 回合奖励结算阶段 (Round-Start Reward Resolution)
- **职责**: 玩家在回合开始前处理 round-start resolver 结算后的遗物线索与弹珠包研磨入口。当前主循环不再投放精华奖励；`marble_pack` 是显式研磨入口，`run_resource_pack` 仅用于旧存档兜底。
- 回合奖励处理完后更新商人排期。普通局已有旧弹时默认沿回合开始横幅进入战斗，研磨台在首发前提供队首包和借磨入口。空仓建匣、教学和混沌契约沿原安全边界处理包。
- **[杂色包开局]**：`sys_initGameStart()` 在队列遗物奖励后，额外队列一个 `marble_pack`（`packId: 'mixed'`, `source: 'run_start'`）奖励。遗物选完后，resolver 播放弹珠包飞行动画并调用 `sys_startMarblePackGrind()` 直接进入研磨。
- **入口**: `sys_startRoundStartResolver()` 只窥视 `pendingRoundStartRewards[0]`，不得在异步动画或 overlay 成功回调前移出队列。每项奖励必须有稳定 `id`，仅 `sys_completeRoundStartReward(id)` 能原子消费一次；若命中 `relic`，进入遗物事件；若命中 `marble_pack`，消费成功后生成 3 枚包内弹珠并进入 `phase_startGatheringPhase()`；若命中旧 `run_resource_pack`，消费成功后只发放局内碎片并自动继续 resolver。新主循环不得主动队列 `chaos_essence` / `pure_essence`。
- **幂等边界**: 同一 reward ID 的动画回调、`sys_continueRoundStartResolver(id)`、遗物 close/skip 与商店购买可被重复触发，但副作用只能提交一次。遗物跳过后进入商店购买 `marble_pack` 时，购买流接管并原子消费队列中原有 pack，禁止同一动作进入两次 gathering。
- **队列顺序与落盘边界**：跳过遗物后的商店 pack 必须原位替换队列中待处理的 `marble_pack`，保留更早奖励与原稳定 ID，不得插队。`run_resource_pack` 必须在碎片发放和 reward ID 消费都完成后、打开下一项 overlay 前写入 round-start checkpoint。
- 买包锁定三枚原料及次序并记录来源。战斗中购买会回到原敌阵。自下一回合起，已有弹匣的普通玩家可在首发前从战场「研磨台」开启队首包，也可继续射击。开包时从队列移走，投前封存后回到队首。混沌契约按其规则自动将包转为弹药。
- 研磨结果结算后玩家先看实际属性、伤害和连射。有旧弹时点「对比并装填」打开 sys_initReplaceAmmoPhase()，无旧弹时点「装填并出战」。既有历史精华兼容流程保留自己的入口。
  - `replaceAmmoContext`：替换阶段上下文，包含 `active`、`newRecipes`（本回合新研磨，左侧）、`chargedRecipes`（上回合充能子弹，右侧）、`selectedIndices`（多选索引数组，默认全选右侧充能子弹）。
  - UI：`ui_renderReplaceAmmoUI()` 展示两行卡片（NEW GRIND / CHARGED），每张卡片显示属性值、Tier 徽章（C/B/A/S）和主属性主题色。玩家可逐张切换选中，必须选 `min(子弹上限, newRecipes.length + chargedRecipes.length)` 张；纯净精华跳过研磨时即使只有 1-2 枚充能子弹，也可以正常确认。
  - 替换确认：`sys_confirmReplaceAmmo()` 按 `selectedIndices` 从 `allRecipes = [...newRecipes, ...chargedRecipes]` 中取出子弹写入 `ammoQueue`，清空 `replaceAmmoContext` 和 `_chargedAmmoQueue`，恢复 gridEl CSS 布局后进入战斗。
  - 跳过：`sys_skipReplaceAmmo()` 直接使用 `newRecipes` 进入战斗，丢弃充能子弹。
  - **纯净精华特殊分支（跳过研磨）**：在纯净精华界面点击“跳过研磨”（`sys_skipGrindGetRune`）时，系统会随机补偿一个符文，并**优先使用 `_chargedAmmoQueue` 作为可保留弹药**（若无则编译当前 `marbleQueue`），随后清空新研磨子弹并进入只展示 CHARGED 行的替换界面。若没有任何可用充能子弹，系统回到标准弹珠选择，避免空弹药进入战斗。
- **模式分支**: `chaos_essence` 模式沿用标准 3 选流程，但 UI 需显式标记为"混沌精华"；`pure_essence` 模式要求只选择 `1` 枚弹珠，**符文合成为可选项**：有合成时把符文元素追加到该弹珠的 `MarbleDefinition.collected`，并享受同化率加成；无合成时直接进入研磨（单弹珠，无同化加成）。
- **出口**: 玩家做出选择并确认，触发转场动画进入研磨阶段。纯净精华模式下，确认时必须先完成合法性校验，把合成属性写回 `MarbleDefinition.collected`；研磨发射时必须把弹珠已有 `collected` 拷贝进本次 `currentSession.collected`，确保最终子弹 recipe 获得对应属性，并为对应 `marble.type` 写入 `doubleAssimilationBoostRounds`。

### 2.5 回合开始提示与充能特效 (Round Start Banner)
- 顶栏和回合横幅读取同一个 `getBossPreviewInfo`。在场的存活首领显示「交战中」，等待登场者按本次实体与原有发现记录预告，过期排期不产生倒计时。
- 回合奖励和商人调度完成后，普通局已有弹匣时进入开战横幅，已购包留待玩家决定。研磨台处于选择、待投、飞行或成品审阅时，由研磨台持有本次交互。
- **局内商人调度**: 在奖励队列清空后、`sys_showRoundStartBanner()` 之前，`sys_maybeOfferRunShopBeforeRoundStart()` 只负责更新商人到访调度并返回 `false`，不得阻塞回合开始横幅。首访固定第 3 回合，后续由 `sys_rollNextRunShopRound()` 按 3..当前回合数随机等待；每次到访停留 2 回合，由右上角紧凑 `#run-shop-status-dock` 在研磨/战斗阶段显示到访/离开倒计时并打开商店。
- **充能触发条件**: 普通回合开始横幅不触发子弹充能；`ammoQueue` 只来自当前保留的最多 3 枚弹珠或显式替换确认。三发上限来自三枚晶石核心充能位，禁止通过遗物或存档字段扩大选择数量。
- **旧资源包边界**。`run_resource_pack` 只增加 `runFragments` 并播放资源反馈。普通局的三种研磨来源是开局包、在商人处购买的实包、按最近一次真正投珠轮次成熟的单槽借磨。
- **弹珠符文槽**: 选择阶段的弹珠预览面板允许把符文直接融合进已选弹珠；每颗弹珠最多 3 个 `runeSlots`，融合会立即消耗 `runeInventory` 中的符文。进入研磨/编译时槽位以 `source: 'rune_slot'` 临时加入属性，结算写回 `marble.collected` 时必须过滤，避免重复叠层。
- **实现**: 默认路径先调用 `phase_switchPhase('combat')` 切换背景，然后显示 `#round-start-banner` 游戏容器内大字提示（「第 X 回合開始」），持续约 2.2 秒后自动调用 `phase_startCombatPhase()` 进入战斗。弹珠包开包/历史精华兼容等显式研磨入口仍必须直接调用 `phase_startGatheringPhase()`，但可以把横幅作为非阻塞 overlay 播放，不得为了横幅把弹珠包重新路由到战斗入口。
- **终点提交**: resolver 的 terminal key 与 banner flow key 只有在横幅实际启动后才能提交。若药剂炼成中断确认被取消，必须保留可重试状态，不能提前占用 key 导致回合永久停在横幅前。
- **下一 Boss 威胁预告**: `#round-start-banner` 内的 `#round-start-threat` 必须显示下一 Boss 倒计时；未遭遇 Boss 只能显示未知 Boss + 剪影预告，已遭遇 Boss 才显示名称。预告数据统一来自 `src/utils/boss_schedule_utils.js`，不得调用会写入 `bossHistory` 的 `spawn_selectBossForRound()`。
- 横幅结束后由 `phase_startCombatPhase()` 装填。普通局优先使用已确认的本局配方。旧局缺少基础配方时，可从已有原料与收集结果重新编译。清屏奖励依实际留弹和弹仓上限处理。
- **空弹珠兜底（2026-06-19）**: `phase_startGatheringPhase()` 只允许由精华/命运选择等显式研磨入口调用，并必须在真正初始化时确认 `marbleQueue` 非空；若存档恢复、overlay 返回或特殊流程清空了队列，应通过 `buildFallbackMarbleQueue()` 从选择池/当前权重补齐可发射弹珠，禁止进入没有弹珠的研磨阶段。
- **充能特效**: 同时为 `#pc-left-sidebar` 添加 CSS 动画类 `.ammo-panel-charging`（high/medium 档：边框光流扫过）或 `.ammo-panel-charging-simple`（low 档：简单淡入淡出）。
- **性能门控**: 特效等级由 `CONFIG.performance[perfQualityLevel].roundStartBannerGlow` 控制（high/medium: `true`，low: `false`）。
- **DOM 元素**: `#round-start-banner`（`#game-container` 内绝对定位覆盖层，z-index: 9500，禁止使用 `100vw/100vh` 作为居中基准）、`#round-start-banner-text`（大字文本）。
- **CSS 类**: `.round-banner-hide`（隐藏）、`.round-banner-show`（显示）、`.round-banner-glow`（光晕动画，需 high/medium 档）。

### 2.2 研磨阶段 (Gathering Phase)
- 研磨台把已取得的三枚珠加工为弹药。玩家能查看来源、调整钉板、选择落点，再将珠投下。
- 实际碰撞、能量球到达和连射充能写入本包配方。结果会留在工作台，直到玩家确认装填或进入新旧弹对比。

### 2.2.1 模块化钉盘属性生成契约

- **生成入口**：模块化钉盘由 `phase_gathering_initPachinko_v2()` 调用 `buildModuleEntities()` 构造各模块实体。
- **默认钉盘**：缺失或长度不匹配的 `currentModuleLayout` 必须通过 `createDefaultModuleLayout(totalSlots, CONFIG.gameplay.moduleDefaultSlots)` 初始化；当前初始盘面只开放首行 5 个 `dense_stagger` 1x1 模块，全部为普通交错钉板，不包含默认转盘、弹力角或异形机关；后续通过局内商店按 `moduleUnlockOrder` 扩展剩余槽位。
- **技能点槽退役**：`skill_point` 不再作为钉盘特殊槽生成。`phase_gathering_initPachinko_v2()` / legacy 入口必须过滤旧存档或旧逻辑带入的 `skill_point`；SP 的稳定来源统一为战斗技能充能条。
- **居中解锁顺序**：模块化钉盘使用 `CONFIG.gameplay.moduleCols = 5` 与 `moduleUnlockOrder` 控制可编辑/可构建槽位。业务层与编辑器不得再假设“前 N 个 row-major 槽已解锁”；必须通过 `getActiveModuleSlots()` / `getActiveModuleSlotSet()` 获取激活槽。
- **模块接缝**：`moduleSpacingX/Y` 默认为 `0`；默认 `dense_stagger` 依靠同一交错节奏跨模块连续铺排。新增默认组件时必须按倍化弹珠半径审计圆钉两两中心距，挡板/杯口/导流翼必须使用 barrier，不能用近距离圆钉硬拼。
- **组件实例**：`currentModuleLayout` 的管理单位是钉盘组件实例 `{ id, uid, pegStates, pluginStates }`；多格组件的非锚点槽位使用 `{ ref: anchorIdx }`。旧版字符串布局只允许在 `ensureModuleLayoutInstances()` 中兼容升级。
- **组件库存**：可替换来源必须是 `ownedModuleComponents` 中的组件实例。商店或遗物获得组件时只能向该库存加入 1 个实例，禁止通过 `unlockedModuleTypes` 形成“解锁一次即可无限替换”的模板仓库。
- 符文赋能的范围由消耗的符文决定，落在范围内的任一实装盘均可承载。老存档遗留的地点选择按其已存编辑队列结算。
- **模块扩展池**：商店可出售的组件可组合现有 Peg / `SpecialSlot` 能力形成新玩法，如 `split_gate_module`（分裂槽）、`recall_loop_module`（召回槽）、`cascade_bank_module`（弹钉斜坡）、`crucible_core_module`（固定属性三角）、`double_wheel_module`（双轮盘）、`fusion_garden_module`（2x1 融合承载）、`split_yoke_module`（Y 字分流）、`hourglass_gate_module`（1x2 聚焦/分流）、`crescent_bank_module`（2x1 横移导流）、`spiral_return_module`（2x2 回收）、`prism_splitter_module`（固定属性分光）、`twin_wheel_bridge_module`（3x1 双轮盘横桥）、`launcher_gate_module`（旋向高速发射槽）、`pinwheel_capacitor_module`（5 杆连射蓄能轮）、`turbine_loop_module`（杆轮 + 发射器回路）和 `swerve_cannon_module`（定向斜炮）。
- **机关槽位语义**：`SpecialSlot` 可使用 `launcher` 与 `energy_wheel` 两种可重复触发机关。两者必须设置 `persistent: true`、`activationCooldown` 和 `maxCharges`，通过 `tryActivate()` 控制同一研磨会话的触发上限；旧 `recall` / `multicast` / `split` / `wheel` 槽仍保持触发后消失。`launcher` 只改变当前弹珠速度与位置，`energy_wheel` 只向最多 3 个当前 `gatheringSessions` 增加 `multicast`，不得直接改写 `ammoQueue` 或跨阶段状态。
- **组件路线元数据**：组件可通过 `shape` 声明 `footprint`、`entry`、`exit`。该元数据只用于商店/编辑器说明与后续轻量轮廓绘制，不参与物理结算。
- **编辑器轮廓**：`render_moduleEditorOverlay()` 会根据 `shape.footprint` 绘制轻量组件轮廓（导流翼、菱格、杯形、沙漏、螺旋、桥形等）。轮廓仅使用平面 `stroke` / 曲线，不得新增粒子、渐变或额外 `shadowBlur`。
- 待投时可进「编辑钉板」或「钉盘商店」。换装和卸下先预览草稿，应用后改变已装备实例。符文施放与清洗独立确认并保存。
- **密度参数**：模块内部最小钉距由 `CONFIG.physics.pegRadius`、`CONFIG.physics.marbleRadius` 与 `CONFIG.physics.pinboardSpacingBuffer` 共同决定；不得在模块生成器里重新硬编码旧版大弹珠间距。
- 新局先生成白色实钉，在三个随机位置各落增幅、弹射、穿透之一。普通局和教学首盘共用处理，重复进场、刷新及改形读取已有属性。
- 密集交错盘根据实例身份决定是否自带连射槽，约四分之一具备候选资格。场上优先使用盘型原有连射机关，每批最多补一个，位置在同一模块的两个真实相邻钉之间。瞄准只改变投放列，收益取决于碰撞。
- **底部奖励分栏**：`phase_gathering_initPachinko_v2()` 会按 `CONFIG.gameplay.bottomRewardZoneChance` 小概率在底部生成 1 个窄奖励区，宽度由 `bottomRewardZoneWidthMultiplier` 按倍化弹珠直径换算，两侧使用 `shape='barrier'` 的竖直 Peg 挡板。弹珠进入分栏时返回 `reward_zone`，向当前收集列表写入 `{ type, level: 1, source: 'bottom_reward_zone' }`，用于提供 `explosive` / `laser` 等奖励专属属性。
- **覆盖边界**：只允许随机覆盖模块生成出的 `normal` 钉子；模块预置的 `pink`、固定 `cryo` / `pyro` 等特殊钉子必须保留，以免破坏模块本身定位。
- 移动圆心可预览半径、逐钉概率及白钉数量。确认扣一枚符文，逐钉抽取，一次保存同批结果。确认后由圆心扩散的波揭晓抽中的实体。旧档待交付的 pendingFusions 仍可兑现。
- 编辑器暂停物理时，由独立透明画布在同一逻辑坐标画预览圆和合格白钉。取消、退出或切换圆心时更新表现。
- **空槽契约（2026-06-23）**：`ensureModuleLayoutInstances()` 只能规范化已有布局，不得把已解锁但为 `null` 的槽位重新补成默认 `dense_stagger`。玩家在编辑器中卸下组件后，该槽位必须保持为空，避免重复向 `ownedModuleComponents` 生成同一默认组件。
- **第二行解锁遗物（2026-06-23）**：`pinboard_second_row` 使用 `effect: 'module_row_unlock'` 将 `unlockedModuleSlots` 提升到 `targetSlots: 10`。只有这次新解锁的槽位允许一次性填入 `dense_stagger` 起始组件；之后玩家可卸下并保持为空。
- 换形保留同一块盘的属性，已有属性暂时无位置时由盘内溢出记录保管。卸下实例时，属性随盘归仓。清洗作用于实装盘及其溢出记录。具体字段与事务见[钉盘规范](pinboard_collection.md)。

### 2.3 战斗阶段 (Combat Phase)
- 玩家可在瞄准前轮换剩余弹药。每次将当前配方移至队尾，原有发射、套娃与清场结算继续消费同一队列。充能快照仅轮换尚未发射的尾段。拖动、松手蓄力、弹丸/连射飞行及敌方回合时同时锁定新瞄准和换弹。像素与位图 HUD 共用 `src/combat/ammo_magazine.js`。
- **职责**: 使用收集到的弹药队列攻击敌人，进行回合制结算。
- **入口**: 研磨阶段结束，弹药队列生成，敌人刷新。
- **出口**: 
  - 普通局升轮时可以有存活敌人。弹仓、在飞弹丸和连发队列清空后结算敌方行动与奖励，`phase_finalizeRound()` 保存安全检查点并启动下一轮。弹尽提示只报告当前弹仓。教学局守过第五回合进入胜利战报。
  - 失败: 玩家防线被突破，调用 `sys_clearRunState()` 清除局内存档，游戏结束 (Game Over)。

### 2.4 局内存档与刷新恢复
- v2 存档可带 `worldViewport`，记录开局逻辑宽高、网格顶和防线。继续、转屏和浏览器缩放沿用同一套物理坐标，显示尺寸只影响画布缓冲和输入换算。老档用至少两列普通敌人和整套格宽规则校验原宽度。无法确定、且已有对象越界时按最大标准场地展示原坐标；老档缺少的顶部与防线位置沿用当前布局的边距。
- **格式合同**: `echo_alchemist_run_state` 必须带固定 `schema`、整数 `version`、`resumePoint` 与 `savedAt`。解析失败、版本不兼容、重复/缺失 reward ID、非法 phase/resumePoint 或关键队列缺失时，继续入口必须隐藏并安全丢弃坏档。
- **安全点**: 只允许保存 `round_start`、`selection`、`gathering_idle`、`combat_idle`。resolver/banner/relic hook 正在推进、遗物/商店 overlay 打开、弹射物/爆发/待发射/充能仍活动、研磨球体/能量球/session/转盘仍活动或敌人回合进行中时，`sys_saveRunState()` 必须返回 `false`，且不得覆盖上一个有效 checkpoint。
- `round_start` 只能由显式 `_roundStartCheckpointReady` 判定，禁止因为 combat 中仍有 pending reward 就推断为回合起点；`combat_idle` 也只能在战斗初始化完成后的短暂 `_combatCheckpointReady` 窗口写入。
- **存档内容**: `phase`、round、score、enemies、pegs、`ammoQueue`、`marbleQueue`、ownedRelics、runeInventory、runeGrid、unlockedWeights、`pendingRoundStartRewards`（稳定 ID）、已消费 reward IDs/序号、selection/replace-ammo 上下文、Boss/难度/钉盘、run shop、技能和统计数据。安全点不序列化活动 projectile 或 overlay；这两类运行态必须在恢复时为空。

雷光充能首次发放时，单次写回同一战局、同一回合的 `combat_idle` 检查点，增加其实际条并写入 `shopChargeUsedRound`。普通战斗进度仍从检查点续玩，临时条仍清零。写入失败时，下一次有效命中可以再次尝试。旧档缺少领取标记时视为未领取。

局内商人的免费应急包和收费符文复用工坊购买日志。日志绑定当前战局和回合的安全点，写入成功后才改动实时库存、货架、碎片和应急增益。收费符文必须有足够的可恢复碎片。续玩重放一次，普通安全点写入后清除日志。应急包的剩余回合数保存在运行存档，无法因重放再次领取或重置已经消耗的回合。
- `selection` 必须保留完整 `MarbleDefinition`（含 `collected`、`runeSlots`、`maxRuneSlots`）和 `persistentThreshold`；恢复期间禁止 `spawn_generateMarbleOptions()` 等 UI 重建路径回写存档。`gathering_idle` 必须保存并恢复确切 Peg/挡板、粉钉、special slot 与底部奖励区几何，禁止刷新重掷盘面。
- 成品审阅也是 `gathering_idle`。结算存档需同时保留非空的 `ammoQueue` 和同批同序的 `workshopState.recipes`。恢复后玩家可直接读成品并确认装填。投掷期间继续沿用上一个安全存档。
- 永久同化增益不得直接 JSON 序列化 `Infinity`，必须使用 `permanent` sentinel 并在 load 时还原；enemy 毒层/解冻边沿、风锚/风暴核心、跨回合清屏标志和 runeword kill count 必须成组 save/load/reset。
- **恢复入口**: Meta 页面「繼續上次游戲」按钮（`#meta-continue-btn`），调用 `meta_continueRun()`。
- **恢复流程**: 先深度校验 payload，再在 restore-write guard 下执行 `sys_resetGame()` + `meta_applyUpgrades()` 与状态注入。`selection` 重建候选/替换 UI；`gathering_idle` 直接恢复稳定钉盘与队列；`combat_idle` 恢复 `ammoQueue`/敌人后进入战斗但不得重放 round 初始化；`round_start` 重新进入 resolver。恢复不得重放上次安全点之后未提交的 overlay 或动画副作用；任一 hydration 异常必须二次 reset、清档并回到 meta。
- **继续入口**: `meta_updateContinueButton()` 只能读取已校验摘要，并显示存档真实 `Round N`；坏档或不兼容版本不得显示伪继续按钮。
- **清档时机**: 游戏结束（`_gameover_triggerPhase`）或新开一局（`meta_startRun`）时自动清除。
- 永久工坊等级在加载账号和进局时从发行默认值重算。待用临时强化在新局第一次成功存档时从账号交给该局，继续此局重放同一份效果；下次新开局只接收新购买。旧 v2 局保留其实际棋盘，账号里的新购买留给下一局。

## 3. 阶段转换规范
- **清理与重置**: 每次阶段切换（`phase_switchPhase`）时，必须彻底清理上一个阶段的残留状态（如清空粒子特效容器、重置物理引擎状态）。
- **UI 同步**: 阶段切换必须同步触发相应的 UI 更新事件，确保界面展现与内部状态一致。

## 3.1 暂停机制 (Pause)
- 暂停**不是阶段切换**，而是以 DOM-only overlay 方式叠加在当前阶段上方。
- `ui_openPause()`、遗物 overlay、局内商店和模块编辑器各自持有独立 pause lease；重复打开同一 overlay 不得重复申请或覆盖已有 token/close callback。
- 重复打开同一 overlay/module editor 只能聚焦已有 session；card、购买、Escape 和 close handler 必须捕获 session ID，旧 session 的事件不得作用于后继 session。
- 关闭路径必须先把 session 标记为 settled/closed，再释放自身 token；禁止直接写 `this.isPaused = false`。只有 pause registry 为空时 `sys_releasePauseLease()` 才恢复模拟。
- abandon/gameover/reset 会让旧 lease 失效；旧 token 的重复或乱序释放必须返回 `false`，不能解除新局 owner。
- launcher、pause、run-shop、module-editor 等 lease 可任意顺序关闭；各 overlay 必须先清本地 token 再释放共享 lease。terminal phase、abandon 与 reset 强制关闭移动端炼金台，且不把焦点还给被丢弃流程的 opener。
- 仅允许在 `gathering`、`combat`、`training` 阶段暂停；其他阶段调用 `ui_openPause()` 无效。
- `sys_resetGame()` 会清空 lease registry 与所有 overlay token 兼容字段。

## 4. 敌人回合逻辑与温度结算
### 4.1 扫描波与行动
- 敌人回合通过扫描波自下而上触发。
- 只有未被冰冻（`isFrozenCurrentTurn === false`）且存活的敌人才能执行行动。

### 4.2 温度结算与冰冻判定
- 当敌人温度 `< 0` 时，进行冰冻判定：
  - `temp <= -100`：强制冰冻（100%）。
  - `-100 < temp <= -50`：根据温度概率冰冻（0% ~ 100% 线性增加）。
- **冰冻衰减机制**：若判定被冰冻，则 `e.isFrozenCurrentTurn = true` 且 `e.frozenCount` 增加 1。该计数用于在 `Enemy.applyTemp` 中衰减后续的降温效果（系数为 `0.9 ^ frozenCount`）。
- **温度回暖**：每回合结算时，负温度减半（`Math.ceil(e.temp / 2)`），正温度自然衰减或造成燃烧伤害。
- **毒素 DoT（2026-06-26）**：`phase_enemy_processTurn()` 通过 `phase_calcVenomEffectiveStacks()` 计算有效毒层，读取 `CONFIG.mechanics.venom.linearStacks` 与 `overflowSqrtScale`：前段线性，溢出层按 `sqrt` 边际递减。过热仍结算 2 次，冻结仍暂停但保留层数；敌人回合扫描波命中时若检测到刚解冻，必须先调用 `phase_playThawFeedback()` 清除冻结行动标记并播放解冻反馈，再额外结算 1 次毒素回合伤害，并乘以冰霜共鸣的 `frozenPhysDmgBonus`。毒素 DoT 伤害统计必须记录为 `venom`。
- **Ignis 温压例外（2026-06-22）**：`bossType === 'ignis'` 时，100℃以上的正温结算不得调用普通燃烧 DoT。`phase_enemy_processTurn()` 会把 `temp - 100` 加上 `bossConfigs.ignis.furnacePressureBaseGain` 转为 `furnacePressure`，温压达到 `furnacePressureThreshold` 时触发 `Enemy._grantRadiantAegisPulse()`；cryo 命中和负温结算按配置比例泄压。该逻辑只属于 Ignis，不得影响普通敌人的过热路径。
- **Tesla 导体网络（2026-06-22）**：`Enemy.startTurnAction()` 在 Tesla 未暴露破绽、未被冻结时调用 `_tickTeslaNetwork(game)`。该 tick 会先电击随机非 Boss 敌人并转为导体，再按导体数量/充能状态结算 `teslaFieldPower`、召唤进度和非重叠导体生成。`phase_enemy_startLogic()` 同时递减导体 `_teslaChargedTurns`，到期移除由 Tesla 机制授予的临时 `haste`。

## 5. Boss 系统规范

### 4.1 Boss 回合触发规则
- **第一个 Boss**：固定在 Round 5
- **后续 Boss**：基础间隔为 7-9 回合（均匀随机），并根据玩家击杀上个 Boss 的速度动态延期
- **延期规则**：快速击杀（≤ 2 回合）延期 2 回合；中速（3 回合）延期 1 回合；慢速（≥ 4 回合）不延期
- **延期限制**：第三个 Boss 之后（已生成数量 >= 3）不再延期，固定使用 7-9 回合基础间隔
- **Boss 类型**：第 1-3 个为 Mini-Boss，第 4 个起为大 Boss

### 4.2 Boss 生成流程
1. `phase_finalizeRound` 在 `round++` 之前检测下一回合是否为 Boss 回合（与 `_nextBossRound` 匹配）
2. 若是 Boss 回合，将生成信息存入 `this._pendingBossSpawn`
3. `round++` 执行后，检查 `_pendingBossSpawn` 并调用 `spawn_spawnBoss`
4. Boss 生成后记录 `_lastBossSpawnRound`（生成回合）和 `_bossSpawnCount`（已生成数量）
5. Boss 回合不生成普通敌人行
6. **选择性清场**：`spawn_spawnBoss` 出场时，仅移除与 Boss 最终落点区域（AABB）发生重叠的敌人，保留其余敌人。这确保了玩家前期战斗对场面的影响（如冻结、血量耗损）仍有意义。Boss 占据区域：水平中心为 `centerX`，宽 `bossW = enemyWidth * 3`，高 `bossH = enemyHeight * 2`，垂直中心为 `spawnY`。

**Boss 调度相关状态变量**：
| 变量名 | 说明 | 初始化位置 |
|---|---|---|
| `_nextBossRound` | 下一个 Boss 预定出现的回合数 | `sys_resetGame` 中置 null，首次调用 `spawn_checkBossRoundFor` 时自动初始化 |
| `_lastBossSpawnRound` | 上一个 Boss 生成时的回合数 | `sys_resetGame` 中置 null，在 Boss 生成后由 `game_phase.js` 设置 |
| `_bossSpawnCount` | 本局已生成的 Boss 数量 | `sys_resetGame` 中置 0，在 Boss 生成后由 `game_phase.js` 自增 |

### 4.2.1 Boss 出场演出时机（重要）

**问题背景**：原来 `spawn_spawnBoss()` 在生成 Boss 时立即发射 `boss:spawned` 事件并设置 `entranceTimer = 90`，导致全部演出在研磨阶段就播放完毕，进入战斗阶段时完全看不到任何演出。

**修复方案**：引入 `_pendingEntrance` 标志位，将演出触发时机延迟到进入战斗阶段时。

**实现细节**：
- `spawn_spawnBoss()`：设置 `boss.entranceTimer = 0`，`boss._pendingEntrance = true`，不发射事件和 showToast
- `entities/enemy.js` `update()`：当 `_pendingEntrance === true` 时，将 Boss 保持在 `_entranceStartY`（屏幕外）不移动
- `phase_startCombatPhase()`：检测到 `_pendingEntrance` 后，设置 `entranceTimer = 90`、清除标志、延迟 100ms 发射 `boss:spawned` 事件和 showToast
- `phase_combat_update()` 中活跃敌人计数：将 `_pendingEntrance` 状态的 Boss 也计入活跃敌人，防止误判完美清场

### 4.3 Boss 阶段变化
- **狂暴阶段**: Boss HP < 50% 时自动触发，通过 `combat_triggerBossEnrage` 处理
- 狂暴状态存储在 `boss.berserked` 属性中，防止重复触发
- 狂暴触发后通过 EventBus 广播 `boss:phase_change` 事件
- **破绽暴露停摆**: 当 Boss 存在 `_bossVulnerabilityExposedTurns > 0` 时，敌人回合仍会进入 `startTurnAction()` 以消费 1 个暴露回合，但必须跳过 Boss 物理状态机、预警、特殊行动、移动和 Ouroboros 轮转；`_willMoveThisTurn` 预计算应为 `false`，避免 UI 误报本回合移动。

### 4.4 Boss 事件类型
| 事件名 | 触发时机 | 数据字段 |
|---|---|---|
| `boss:spawned` | Boss 生成时 | `boss`, `bossId`, `bossName`, `isBigBoss`, `round` |
| `boss:phase_change` | Boss 狂暴时 | `boss`, `bossId`, `bossName`, `phase`, `round` |
| `boss:defeated` | Boss 被击杀时 | `boss`, `bossId`, `bossName`, `round` |
| `boss:rotation` | 奥罗波罗斯词缀轮转时 | `boss`, `newAffixes`, `rotationIndex` |

### 4.5 8 个 Boss 特性摘要
| Boss ID | 名称 | 类型 | 核心特性 |
|---|---|---|---|
| `ignis` | 烈焰之心 | Mini-Boss | 护盾+狂暴，狂暴后护盾翻倍，每回合温度急剧上升并对周围敌人造成火焰溅射伤害 |
| `glacies` | 冰封山峡 | Mini-Boss | 跳跃+再生，回合 tick / 跳跃落地在战斗场内制造霜缝；霜缝缝住专属随从或周围敌人，提供短暂减伤、回血与护盾，cryo / pierce 可反制；不再影响 Peg |
| `mikro` | 细胞山峡 | Mini-Boss | 分裂+极速，狂暴后分裂概率 100% |
| `devourer` | 噬神者 | Mini-Boss | 深渊胃域拉拽并召唤 `maw_thrall`，吞噬胃域内敌人转化为护盾；狂暴后全屏候选 |
| `viridis` | 绿色山峡 | 大 Boss | 孢子活甲网络，治疗与专属侍体累积孢甲资源；狂暴后集中自疗并强化孢甲循环 |
| `tesla` | 特斯拉山峡 | 大 Boss | 导体网络场强：每回合电击并转化导体，场强提升行动与召唤压力，cryo / bounce 可反制 |
| `chimera` | 奇美拉 | 大 Boss | 每回合先吞噬两个目标，左侧倾向低温、右侧倾向高温；吞噬结算后召唤 2-3 名不带 `berserk` 的热核养料，左侧低温、右侧高温；温度按绝对值一比一转热核/冰核，冷热抵消时 100% 生成流彩护盾，狂暴后护盾量翻倍 |
| `ouroboros` | 奥罗波罗斯 | 大 Boss | 六附体每回合轮转，当前附体决定词缀、主机制和动态破绽谱 |

## 6. Boss 遗物与 round-start 延迟奖励处理

普通敌人生成时可被标记为携带遗物线索，击破后进回合奖励队列，下一轮由 `sys_startRoundStartResolver()` 结算。首领有独立的符文掉落。旧档中的精华奖励有兼容分支。当前生成条件见[遗物掉落与保底](../../docs/core_mechanics.md)。

- 当 `pendingRoundStartRewards` 同时存在多个奖励时，resolver 必须显示“回合奖励 X/Y：奖励类型”的进度提示；单个奖励保持原有类型提示即可，避免 Toast 噪声。
- 奖励队列清空后，局内商人只能作为右上角状态入口出现；`sys_maybeOfferRunShopBeforeRoundStart()` 不得打开 overlay 或打断横幅。调度状态由 `runShopNextOfferRound`、`runShopActiveUntilRound`、`runShopLastArrivalRound`、`runShopScheduleStartRound`、`runShopScheduleGap` 共同描述；首访第 3 回合固定生成免费 `starter_boost` 占位援助包（护盾/碎片即时发放，基础伤害按 `runShopStarterBoostDamageRounds` 临时衰减），后续商人按 3..当前回合数随机等待并停留 2 回合。放弃遗物进入商店时仍必须先发放 `runShopSkipRelicBonus`。
- `phase_finalizeRound()` 不再计算 `isRelicRound`，只负责存档并启动 round-start resolver。
- `sys_initGameStart()` 的首个遗物也通过 `pendingRoundStartRewards` 进入统一流程，不再直接调用 `ui_showRelicSelection()`。
- `ui_closeRelicSelection()` 在 `resumeTarget === 'round_start_resolver'` 时必须回到 `sys_continueRoundStartResolver()`，而不是默认进入 `selection`/`gathering`。
- 若遗物 overlay 是从 `selection` 阶段中途打开，则关闭时必须按 `relicOverlayReturnState` 恢复原有命运抉择界面，并执行 `ui_refreshSelectionModeUI()`，禁止重新跑 `sys_initSelectionPhase()` 覆盖特殊选择态。
- 命运时刻一旦由 resolver 触发，就应写入 `fateMomentContext`，并与 `selectionPreviewState` / `relicOverlayReturnState` 一起进入存档；只有当玩家确认选择并进入研磨阶段后，才允许清空这些上下文字段。
- `_pendingBossRelic` 和 `_pendingRelicEvent` 仅作为旧存档兼容字段保留；加载旧存档时应迁移为 `pendingRoundStartRewards` 中的 `relic` 条目。

## 7. 清屏奖励规则 (Full-Clear Bonus)

**规则描述**：若玩家在上一回合战斗阶段结束时完成了全场清屏（`activeEnemies.length === 0`），则本回合普通敌人行生成数量至少为 3 行。

**实现机制**：
- **标志位**：`this._prevRoundCleared`（布尔型）
  - 在 `phase_finalizeRound` 结尾将 `clearedThisRound` 写入该标志位。
  - 在 `sys_resetGame` 中初始化为 `false`。
- **应用时机**：在 `phase_finalizeRound` 的普通敌人行生成逻辑中，若 `this._prevRoundCleared === true` 且当前计算得到的 `spawnCount < 3`，则强制将 `spawnCount` 提升至 3。
- **反馈要求**：触发该规则时必须给出“清屏反扑”提示，避免玩家误以为清屏成功后被无提示惩罚。
- **与 Boss 回合的关系**：该规则仅在普通回合（非 Boss 回合）下生效，Boss 回合不生成普通敌人行，不受此规则影响。

## 7.1 命运时刻相关回合衰减约束
- `phase_finalizeRound()` 结束时除了旧的 `assimilationBoostRounds` 外，还必须同步递减 `doubleAssimilationBoostRounds`。
- 只要任一同化增益字段对某个 `marbleType` 仍大于 0，该类型在下一轮实体同化判定中都应被视为处于 `x2` 模式。
- 纯净精华不是持续 Buff；`pendingSelectionMode` 在 `sys_initSelectionPhase()` 被消费后应立即清空，避免多回合串味。
- 纯净精华确认后必须把 `doubleAssimilationBoostRounds[marble.type]` 至少写为 `1`（仅覆盖当前命运时刻产出的这次研磨会话；若已有更高层数则保留更高值），并由 `phase_finalizeRound()` 在回合结束时统一递减，禁止只改 UI 文案而不落实际倍率。

## 8. 难度平衡系统 (Difficulty Balance System)
### 8.1 战后高压因子 (Post-Boss Surge)
- **触发时机**: 击杀 Boss 时（监听 `boss:defeated` 事件）
- **机制**: 
  - Boss 击杀后，激活战后高压因子 `postBossMultiplier = 1.3`，持续 `postBossSurgeRoundsLeft = 3` 回合。
  - 在高压期间，普通敌人的基础血量 `finalBaseHP` 会乘以 `postBossMultiplier`。
  - 在高压期间，双词缀精英怪的生成概率临时提升 25%。
- **反馈要求**: Boss 击杀时必须提示“Boss 余波 / 高压反扑”，让玩家明确接下来 3 回合的压力来自战后事件。
- **衰减逻辑**: 
  - 在 `phase_finalizeRound` 中，每回合结束时 `postBossSurgeRoundsLeft` 减 1。
  - `postBossMultiplier` 每次减 0.1，直到恢复至 1.0。

### 8.2 Boss 底线怜悯掉落 (Pity Drop)
- **触发时机**: 敌人在没有防线屏障保护时越过失败线（`input_checkDefeat` 检测到越线）
- **防线屏障前置规则**:
  - `playerShield > 0` 时，守护者结界不是越线后抵消失败，而是在失败线前形成能量屏障。
  - 敌人移动到屏障前的当回合只会被拦停；下一次移动尝试会撞击屏障并消耗 `占格数 × 词缀倍率` 层 `playerShield`，本次不再移动。
  - `siegeBreaker`（撞城者）会让屏障伤害再乘以 `CONFIG.balance.affixes.siegeBreakerDamageMult`；非 1×1 大型敌人默认按 `gridCols × gridRows` 计算防线伤害。
  - `input_checkDefeat` 只负责兜底把越线敌人夹回屏障位置，不得扣盾或删除敌人。
- **怜悯掉落机制**:
  - 如果越线的敌人是 Boss（`e.type === 'boss'`），触发 `_triggerPityDrop` 怜悯掉落。
  - 系统分析玩家近期的伤害历史，找出主属性（占比最高的属性）。
  - 将该主属性作为 `themeWeights` 注入 `loot_calcRuneDrop`。
  - 有可用伤害历史时，终局按既有主题加权生成一枚 1 级符文，直接收入本局背包，战报列出其名称。检测越线本身不会发奖，同一 Boss 只发放一次。

终局快照接收实际越线者与刚结束的回合。逐帧失守采用当前回合，升轮后决定的终局采用升轮前的回合。新手胜利使用「通关回合」。战报同时列出装备孔和背包中的符文。

### 8.3 掉落权重边际递减 (Marginal Decay)
- **触发时机**: 计算符文掉落权重时（`loot_system.js` 中的 `_calcBuildVector`）

## 2026-06-23 技能充能阶段契约

- 进入战斗阶段时，`phase_startCombat()` 调用 `combat_skillCharge_init()` 初始化技能充能状态与顶部 HUD。
- 战斗 / 训练阶段的逐帧更新调用 `combat_skillCharge_decay(timeScale)`，只衰减临时条；实际条保留到满条或战斗重置。
- 敌人动作后的 `phase_claimPendingRunes()` 只负责场地掉落符文入库与飞行动画，不再检查或领取 `runeChargeCurrentRune`。
- 旧 `combat_runeCharge_*` 方法仅作为兼容代理存在；新增阶段逻辑必须使用 `combat_skillCharge_*`。
- **机制**: 
  - 统计玩家近期伤害占比 `buildVector` 时，如果某一属性的伤害占比超过阈值（默认 60%），则对超出部分进行衰减。
  - 衰减系数为 0.5，即超出部分减半。
  - 衰减后重新归一化 `buildVector`，防止玩家过度依赖单一属性导致掉落过于单一。
## 2026-06-21 Simultaneous Marble Charge

- Gathering now launches the selected marble queue as one charge batch instead of one marble per click.
- `phase_gathering_createSession()` creates one independent session per marble. The compatibility field `currentSession` may point to the first session, but gameplay settlement must read `gatheringSessions`.
- `phase_gathering_attemptComplete()` waits until all drop balls, energy orbs, side wheels, and session `activeBalls` are finished, then compiles each session into one ammo recipe.
- Result handling inside `phase_gathering_update()` must use `ball.session` for collected stats, multicast, split clones, mirror clones, and rainbow shards.
- Normal gathering sessions must initialize `session.multicast` from `marbleDef.multicast`; otherwise the second round silently drops stored multicast layers and every bullet fires only once. Essence charged ammo may still reset multicast/finalHits by design.
- Peg-hit energy feedback must carry the triggering marble `session` into `spawn_createHitFeedback()`. Energy-orb arrival and level-up callbacks may only fall back to `currentSession` for legacy single-marble flows.
- When several sessions level up in one simultaneous batch, `persistentThreshold` must be written back as the max observed session threshold so late-arriving orbs cannot roll the global threshold backward.
- Do not add new sequential-click dependencies to gathering. One player click should produce the final bullet list for the current charge batch.

## 2026-06-21 Combat Aim Guide Scatter Parity

- `buildCombatAimGuides()` must not treat `recipe.scatter` as the direct number of preview branches.
- The scatter preview must mirror `spawn_spawnBullet()` branch semantics: `floor(scatterCount / 2) + (scatterCount % 2)`, with non-laser scatter resonance adding `extraScatterShots` and applying `scatterAngleReduction`.
- The main guide remains separate from scatter guides; wind recipes stay single-shot in the preview.

## 2026-06-21 Combat Arena Bounds

- Combat uses an inset arena inside the canvas because the left and right side bands are decorative.
- `sys_resize()` derives `combatGridLeftX`, `combatGridRightX`, `combatGridWidth`, and `enemyWidth` from `CONFIG.gameplay.combatSideInsetRatio`, `combatSideInsetMin`, and `combatSideInsetMax`.
- Use `sys_getCombatBounds()` for left/right wall positions and `sys_getCombatColumnCenterX(col, spanCols)` for enemy column centers.
- Visible walls, projectile wall bounce, laser wall reflection, enemy movement bounds, Boss center, and row/preset spawning must share these bounds.
- Do not use `0` or `this.width` as combat side walls unless the code is explicitly drawing decorative side bands.

### 研磨台的借磨与已购包

- R1 三珠实投建匣。普通局 R4 至 R8 距上次实际加工满三轮，R9 起满六轮时，备好一次借磨。最多保有一次。已经成熟的机会跨阈值、跨轮和刷新保留。买包、查看、择槽和存包不算加工。带着已成熟机会实投队首包时，包重计间隔，已成熟机会下轮还能用。
- 有旧弹时，从首发前的安全战斗空闲点主动进台。实际首发以炮发出的配方为准，回合标记单独保存，刷新不能恢复本轮开台资格。预约只要求下轮在安全点提醒。教学局、试炼场、混沌契约没有借磨资格。
- 借磨按装填顺序选择一个有来源的原槽。恢复原料类型和绑定符文，重新建立单珠碰撞会话。组合件、内芯与来源不明的旧槽继续可射击。新旧比较按拟装填的出膛值和发数显示。
- 同一回合只实投一批。进入飞行前将原战场结点、原槽、盘面、投位和物理随机种子持久化。再次打开该结点完成同一次投放。成品安全点保留真实配方及碰撞回看。研磨台不发新碎片、符文、旧弹或研磨包。
- 首包与付费包的自由投位仍可拖握柄。投放后只收真实握柄的拖动和释放，以固定物理步平滑倾角。恢复时重现每步已经生效的倾角，再从最后的未量化倾角和有效目标继续。当前指针位置、刷新页面的时间及点击继续都不参与飞行物理。
- 从研磨台或付费比较返回原战场时，先把战场与确认结果写为 `combat_idle`。写入失败留在当前界面，不发阶段变化事件。写入成功才调用 `sys_resumeCombatCheckpoint()`，发布一次进入战斗的阶段变化。
- 借磨选新按原料身份更新本局基础配方和本轮该槽。之后每次补弹沿用已确认配方，直到再次换装。投后留旧也结清这次机会。三珠包按玩家最终选中的卡片装填。已换掉的槽退出本轮与后续补弹，保留的旧槽可延续本轮已经领到的清场留弹。全部留旧或取消时保持整匣原样。
- 旧存档中仍在原两轮期限内的借磨结果随原槽转为本局配方。已过期的原槽沿用基础配方。迁移保留未发射的余量、已升级的单次留弹和未开的包。恢复 `combat_idle` 只激活存档里的剩余槽，重复的本轮开战回调不得重发弹药、取消连射或重置首发。
- 本地诊断保留最近 32 次发射、换序、换装、补弹、读档和清空记录。正常弹尽推进敌方行动。正式局首发前意外空仓时按实际出战、已确认配方、可编译原料及已有合法续玩入口恢复。全部不可用时记录控制台错误并显示可复制报告，剪贴板拒绝时选中报告全文。正式发射前也核对当前队列。若有损坏槽，记录并移除它，按原顺序发射其余弹。若该轮已经出手且剩余槽全部损坏，只报一次错误；普通局与教学局均可复制，累计出手数不增加。专项回归使用 `node tests/validate_workshop_ammo_persistence.mjs`。
- 同一已开战回合返回时复用 combat 安全恢复入口，保留现有敌人、回合、战斗序列和战场输入资格，无需重新执行回合初始化。
- 战场的敌方快照保留异形敌人的占格数与掩码。运输敌占用 `3×2` 外框中的五格，将 `footprintCells: 5` 写入存档。读取时接受正整数及既有数组记录，`footprintMask` 仍须是二维数组。验证高回合续局时包含一只实际生成的运输敌，在暂停保存、首页继续和研磨返回后复核其形状与血量。
