# 02　统一实施路线图

**实施顺序是先保住同一局的钱与世界，再贯通一辆车的四个阶段，最后扩 UI、剧情和生物。** 这是给后续 Codex 的工程交付约定，不是本轮已经完成的改造。M0–M4 采用 [总框架的 288 项归属](00_MASTER_FRAMEWORK_CHARTER.md)，冲突处理按 [逐项裁决与 Owner 分歧](01_CONFLICT_RESOLUTION_AND_GAP_CLOSURE.md)。概念项目 M2A–M6 仍以概念 00 的 AC-01～AC-18 验收，不把同名阶段合并。

| 里程碑 | 进入条件 | 出站时能亲自验证什么 |
|---|---|---|
| M0 止血与仓内卫生 | 冻结原话、现有轨道清单和当前工作树可读 | 生产候选可单独重建；同一笔晶萃只能兑一次，断网不再白送两项炉天赋。 |
| M1 世界与核心玩法 | 对应生产模块归属清楚，余额/网络相关入口先过 M0.B | 同一座岛可连续行军、停靠、战斗、暂停、真死跨世；玩家能自然开启双门、获得并兑现工位收益。 |
| M2 单内核四阶段 | M1 已提供真实世界、战斗、设施与库存接口 | 从正式入口走一圈，四阶段共用 3-RT，Beta 从岩中长出且不自发光，真实敌弹同屏可读，帧率、整帧耗时和 draw 次数均达标。 |
| M3 全套 UI 解禁与门禁迁移 | 样板可提前制作；全套实施须 M2 同屏/连续证据、M3.A 样板和主理人确认 | 首页到普通局、商店、图鉴、地图及跨世能靠真实触控完成；旧断言逐项有新去向，5A 真机读数和签字齐。 |
| M4 剧情、生物、Boss 与终验 | M1 可重放、M2 可渲染、M3 正式入口能玩；纸面脚本和图稿可先准备 | 15 主线＋2 支线首领可按生态遭遇，三世、结局、生态与多摊分工可核实；逐条原话有可回访的独立结论。 |

所有命令从仓库根目录运行。**“已有”表示仓库有此入口，不表示它现已验证新要求；“扩展”表示必须先补所列反例；“拟新增”入口是工程目标，本次没有创建。** 不因命令找不到、样本为零、跳过硬件、仅跑夹具或缺用户签字而放行。本阶段失败只退回对应生产者，保留其他已通过的证据。以下“目标文件”不授予本轮写入。

## M0　止血与仓内卫生

<a id="m0a"></a>

### M0.A　把可以集成的内容和不能分发的内容分开

**前置与目标。** 用实时 Git 状态对照[逐路径旧快照](tracks/04_repo_hygiene_code_vs_docs_inventory.md)。优先标出仍有写者的文件，保留共用模块的修改段和依赖。`src/game_system.js`、`src/game_phase.js`、`src/plinko_fusion.js`、`src/ui/game_over.js` 横跨多个 WP，不按整个文件归给最后一个作者。

| 类别 | 目标路径、收编方法 | 关闭证据 |
|---|---|---|
| 生产候选 | `src/campaign/`、`src/world_march/`、`src/world_sim/campaign/`、`src/ui/`、修改的核心模块及 `tests/validate_campaign_wp*`。按 WP-1→2/3/4→5A/5B/5C 归拢，区分已有追踪改动和新文件；设计修订、PWA 脚本和清单另核归属。 | 正常游戏导入关系、缺依赖和测试清单可复算。干净候选不依赖 scratch 或隐式本机文件。WP 通过定向测试不等于合并、推送或上线。 |
| 研发参考与证据 | `scratch/rd_pbr_pixel/`、`scratch/rd_world_meso_research/`、`scratch/ss_*`。按引擎、适配、资产与对照帧逐件注明来源、复用面、绑定契约、不能移植的部分。唯一母版、实验报告和负样本保留。 | 每项有下游消费者或“只作对照”理由；正式运行不读取 scratch。移植只搬必要能力/资产，不搬第二套模拟器、网络账户、测试 HP 或第四颜色附件。 |
| 历史或临时 | 桌面推演记为有版本的研究依据；旧提交前快照、重复导出、探针和可重建缓存区分，只有拥有者确认后才处置。浏览器配置/会话目录 `scratch/cprof-cdp` 不读取内容、不入包、不入发布档。 | 待认领/独有材料留原位；不做整仓 stash、删除或整批搬运。此表是后续收编路线，不宣称已归档。 |

**入口与实物。** `git status --short --branch`、`git diff --name-status`、`git ls-files --others --exclude-standard`、`git worktree list`。按候选文件检查 `git diff -- <路径>` 和实际 import；只统计路径不代替入口验证。版本记录区分工作树、已提交、远端、测试服、线上；没有部署记录写“未证实”。并行来源/诊断/历史 Swarm 要求逐条对应 00，不虚构调用或对外发布。

**M0.A 历史收件按来源会话分开。** 下表链接到[逐条会话与缺证边界](01_CONFLICT_RESOLUTION_AND_GAP_CLOSURE.md#history-evidence)。先定位同一会话的 turn_index，再对原图、文件、页面版本、收件人或启动回执核身份。不重演外部操作；原件不在就逐项登记缺证，结论交 M4.C。

| 需求与会话索引 | 冻结 turn_index | M0.A 收什么 |
|---|---|---|
| [REQ-017](01_CONFLICT_RESOLUTION_AND_GAP_CLOSURE.md#hist-017) | 15 | 索引原附件及版本，逐个命名红框对象。 |
| [REQ-070](01_CONFLICT_RESOLUTION_AND_GAP_CLOSURE.md#hist-070) | 39 | 分别登记生成、拆分、音频/MIDI 文件与当时调用结果。 |
| [REQ-071](01_CONFLICT_RESOLUTION_AND_GAP_CLOSURE.md#hist-071) | 40 | 索引页面、视口及可见控件。 |
| [REQ-082](01_CONFLICT_RESOLUTION_AND_GAP_CLOSURE.md#hist-082) | 41 | 记录当时页面、时点和实际可见/不可见情况。 |
| [REQ-083](01_CONFLICT_RESOLUTION_AND_GAP_CLOSURE.md#hist-083) | 43 | 登记曲目 ID、下载回执、对应音频和 MIDI 实物。 |
| [REQ-106](01_CONFLICT_RESOLUTION_AND_GAP_CLOSURE.md#hist-106) | 56 | 按原附件列版本、页面、移动视口和重现路径。 |
| [REQ-113](01_CONFLICT_RESOLUTION_AND_GAP_CLOSURE.md#hist-113) | 58 | 锁定原版本、页面、触发和截图，不能凭标题猜控件。 |
| [REQ-138](01_CONFLICT_RESOLUTION_AND_GAP_CLOSURE.md#hist-138) | 72 | 索引当时任务版本、顺序、各自结果与剩余项。 |
| [REQ-151](01_CONFLICT_RESOLUTION_AND_GAP_CLOSURE.md#hist-151) | 82 | 原画面、触发动作、对象身份与生灭轨迹单列。 |
| [REQ-172](01_CONFLICT_RESOLUTION_AND_GAP_CLOSURE.md#hist-172) | 101 | 分列游戏版本/入口和用户可到达的远端 URL、发布版本。 |
| [REQ-173](01_CONFLICT_RESOLUTION_AND_GAP_CLOSURE.md#hist-173) | 102 | 索引同一远端地址与发布版本、图片路径和当时页面。 |
| [REQ-238](01_CONFLICT_RESOLUTION_AND_GAP_CLOSURE.md#hist-238) | 20 | 区分 13 体落盘、发送与该接收方实收的版本/回执。 |
| [REQ-272](01_CONFLICT_RESOLUTION_AND_GAP_CLOSURE.md#hist-272) | 0 | 同轮 models(all=true)、title/add、全体组员和独立 @meta-auditor 的启动 ID、plan.json 版本/时点、紧接的 swarm_wait 记录。 |
| [REQ-276](01_CONFLICT_RESOLUTION_AND_GAP_CLOSURE.md#hist-276) | 0 | 单列 RD-6 的 models(all=true)、title/add、全体组员及独立 @meta-auditor 的启动 ID、plan.json 与立即 swarm_wait 的调用记录。 |

**文档门。** 先按 01 的五组范围做 T/E/D 改名预览。用以下命令定位命中，人工识别时代/铁律，并让符文材料、数据键、AC 和 T1/T3 原样通过。候选实现改了大文件再按项目规则运行索引脚本；本轮三份文稿不触发源码索引更新。

~~~powershell
rg -n 'T[0-4]|E[0-4]|D[1-3]' docs/design/concept_bible --glob '0[01378]_*.md'
node tests/validate_v154_skill_synergy_t0_parity.mjs
python scripts/generate_index.py . --src-dirs src --check
~~~

<a id="m0b"></a>

### M0.B　封住重复刻录和熔炉断网收益

**前置、目标文件。** M0.A 辨明账户、两处 UI、行军检查点和熔炉消费者。改动面是 `src/campaign/campaign_meta_economy.js`、`world_march_runtime.js`（同目录）、`src/ui/workshop_hall_ui.js`、`src/ui/settlement_town_controller.js`、`src/campaign/campaign_meta_talents.js`、`src/plinko_fusion.js`。刻录依据是本世真实载体与未花晶萃。刻录提交、口袋扣除、首刻收据和恢复点引用同一结果；过期检查点不能回滚账户。炉的 `plinko_essence_clone`、`plinko_crit_overload` 在实际事件发生时取有效量，不在购买时缓存。

**验收命令（扩展既有入口）。** `node tests/validate_campaign_wp2_economy.mjs`、`node tests/validate_campaign_wp5a_runtime.mjs`、`node tests/validate_campaign_wp5b_live_scaling.mjs`。先让未修代码在两个已知反例失败，再重放同一操作。带 10 晶萃存盘→注入→旧检查点重进→并发再注入最多入账 10；加入写入失败、重试、退出/购尽余额的首刻回放。0% 信号下磁偏折、额外克隆、额外暴击伤害和 SP 都为 0；100% 正例仍有收益。保留标准局局末结转正例与战役零结转反例。不能以禁用暂停或关掉所有加成消红。

## M1　核心底盘与 World-Sim

<a id="m1a"></a>

### M1.A　让行动写回当前世界，暂停接回同一条时间线

**前置、目标文件。** M0.A 的世界依赖可还原，M0.B 的账户提交点可对接。主写方在 `src/world_sim/crystal_layer.js`、`src/world_sim/campaign/{cell_adapter,world_save_serializer,alpha_network_telemetry,island_canon_init,boss_ecology,fog_clues_legend,knowledge_and_legends,cross_era_drift}.js`，消费在 `src/campaign/world_march_runtime.js`、`src/world_march/continuous_march_engine.js`、`src/core.js`、`src/game_phase.js`、`src/ui/game_over.js`。先修主写方，不让地图和结局界面自己修数据。

1. 对同一 60×60 岛发布格坐标、圈层、微时钟、真实气候/晶态、设施与生态位。每 18 行过格，清场有行速差，侧翼从允许方向进场；格选择与停靠读取同一岛。
2. 断供立即影响活网，保留休眠期后再不可逆矿化；地图多次查询不推进缓存。切断前预估 A_now、受影响能力和预计损失；战斗击中断点前发警告，不只让玩家自行打开地图预览。
3. 序列化引擎的世界随机状态、会话及行军随机游标并恢复。对同一 seed 做连续/暂停分叉、同事件重复投递；后续事件序列、地形/敌池/掉落一致。真死不能读回；跨 70–150 年后九类原厂 UID 共 48，原地标锚、已有改装和玩家另建遗存可解释。
4. 合法 `ring_core` 地标＋阿刻实体实际击杀是战役胜利唯一入口。合法提前胜、R100 未杀、错误地标同名击杀、R40 标准/战役隔离与重复退场逐个测。结局后世界变更交 M4.A，不偷用标准流程。
5. 对围城封堵、尾随、证词与通商按真实路线重放；点图和不点图不改变结果。比对首轮地质/天气稳定段与开局 A_ref，报告每 seed 活格/休眠/压力时序，不拿一次 411 冒充稳态。

**验收命令。** 已有 `node tests/validate_world_sim.mjs`、`node tests/validate_world_march_phase1.mjs`、`node tests/validate_world_march_phase2_3.mjs`、`node tests/validate_world_march_phase4.mjs`。扩展 `node tests/validate_campaign_wp1_world_sim.mjs` 与 `node tests/validate_campaign_wp5a_runtime.mjs` 加上五组对照。输出首个分歧的 tick、两游标、状态前后、坐标/UID。模拟跑完但未走生产胜利入口不算过。

<a id="m1b"></a>

### M1.B　两道门、真实晶萃来源与 25 格天赋

**前置、目标文件。** M0.B 通过，M1.A 提供真实遗迹、可调谐载体与当前活网。`src/data/narrative_fragments.js`、`src/campaign/{campaign_meta_economy,campaign_meta_talents,eca_companion}.js`、`src/ui/{world_map_controller,progressive_disclosure,rune_launcher,shop}.js`、`src/ui_system.js`、`src/combat/crystal_terrain_system.js`、`src/relic_choices.js`、`src/pinboard_stage_bonuses.js`、战斗/SP 消费端是目标。用可访问的地图、遭遇、设施行动写入门的凭证。玩家 24 岁的背景不能替代玩家已经获得实证。

**必须看见的结果。** 首世普通开局无剧透，实证/真死能解认知，成功调谐活节点才解载体；单有余额、买过天赋、路过活塔或触摸休眠塔均不能替代。晶源、Boss 各自有来源收据，40 上限、70/85/100% 刻录、外塔首刻 12 和未注入失物能对账。逐项列 5 A1、4 A2、15 B、1 协议位；每个可购项在真实初盘、锻炉、战斗或随机选择器测“买前/买后/断供”。0/19/20/100/145% 必测，权重用同种子候选/分布验证，整数项记录截断；预留位不可交易。标准局四类旧源与战役隔离，不把普通碎片面板换字当修经济。D-02 只影响最后活载体灭失后的历史余额。

**REQ-247　存读操作保留矩阵。** 先给岛 A 留可辨认的 worldId、世代/回合、在装及库存 ID、未刻录晶萃、已刻录余额和购买收据。[campaign_meta_economy.js:26](../../../src/campaign/campaign_meta_economy.js#L26)、[campaign_meta_economy.js:45](../../../src/campaign/campaign_meta_economy.js#L45) 的固定账户/世界恢复入口都必须覆盖。在同一检查点分别保存世界模拟引擎 `world_sim` 的 RNG 状态、战役会话 `campaignSession` 的 RNG 状态、连续行军 `world_march` 的 RNG 游标。从该点分为连续玩与暂停恢复两路，输入相同，逐一消费三处随机源，对比后续世界演化、会话抽取、行军事件及具体收据。分别故意漏存其中一处，三种负例都必须被验收判失败。

| 操作 | 世界与当前局 | 局外成长、旧收据与失败条件 |
|---|---|---|
| 旧版历史存档 | 新版无需解析或导入旧局；旧文件不覆盖 | 无旧版转账要求；若带走同版岛 A 的资产则失败 |
| 同岛续局 | A 的世界、回合、库存均与退出时一致；`world_sim`、`campaignSession`、`world_march` 各自从对应存点续序 | 余额、购买、收据恢复且无新增；恢复不是再结算 |
| 同岛转世 | A 进下一世、漂移 70–150 年；本世物件/未刻录晶萃按真死结清 | 已刻录及已购成长保留；消费按双门和活网，绝不重兑。最后载体灭失按已锁定 **D-02 方案 A** 冻结档案 |
| 另开新世界 B | 独立 ID/seed 与当局；不得读 A 的 worldSave 作 B，也不覆盖 A | 回 A 余额、天赋、收据不变；不依据“不迁旧版”断言跨岛余额应零或应共享 |

M4.C 用[第三节同一矩阵](01_CONFLICT_RESOLUTION_AND_GAP_CLOSURE.md#save-matrix)复核独立存读入口。跨岛共享数值未由本条规定，不能伪造验收期望。

**验收命令（扩展）。** `node tests/validate_campaign_wp2_economy.mjs`、`node tests/validate_campaign_wp4_disclosure_narrative.mjs`、`node tests/validate_campaign_wp5b_live_scaling.mjs`、`node tests/validate_v160_eca_narrative_and_ui.mjs`。测试必须由未设解锁标志的新会话完成一次写入，再由 UI 读取，存读后仍相同；保留只塞 true 的夹具作为单元测试，不作为正向生产证据。

<a id="m1c"></a>

### M1.C　工位、熔炉与三发库存按物件操作

**前置、目标文件。** M0.B 和 M1.A 的设施身份可用。目标为 `src/world_march/facility_workshop_bridge.js`、`src/ui/{workshop_hall_ui,rune_anvil_ui,settlement_town_controller}.js`、`src/plinko_fusion.js`、`src/combat/{rune_forging,ammo_refinement,ammo_vault,attribute_scaling}.js`、`src/game_system.js`。以“带哪三件出发、停靠能用哪台、投入什么、最后装上哪一弹”串起页面，而不是三个菜单各做成功动画。

**工位验收。** 三主工位与按到访出现的第四选项有实际设施约束。R2 空库可补胚，禁止诱融主力；分馏、12 槽倍率炉、符文砧不混盘。炉的第 1/2/以后 Fever 为 6/8/10；重复开面板不重置。铁砧 `forged_ready` 可收锤/退出再进，超锻须显式；冷渣回原属性、冷压稳定剂只兑本世一次。专精耗溢层优先，战役保历史峰值，标准局 R3 不再承诺不可兑换的免费超凡。普通珠、超凡和已选弹逐颗核 ID；真跳过演出与正常演出的落槽、消耗、库存相同。再实测重摇、预瞄、双工位、维修折扣、余热、Fever、SP 的成本、消费者和终止条件。

**满库物件账（REQ-023、048、120）。** 对准 [ammo_vault.js:63](../../../src/combat/ammo_vault.js#L63)、[ammo_vault.js:69](../../../src/combat/ammo_vault.js#L69)、[ammo_vault.js:75](../../../src/combat/ammo_vault.js#L75) 及研磨直入 [plinko_fusion.js:1424](../../../src/plinko_fusion.js#L1424)。建 17/18 格、18/18 格两组，放入同型不同 ID 的弹和三枚已装弹。为旧弹、新候选、主胚、副料、合成产物逐枚记录“操作前位置 → 玩家选择/操作 → 操作后唯一位置或具名消耗收据”。

| 操作 | 正例与反例 |
|---|---|
| 换装 | 区分被换下旧弹和新上膛弹；空间不足时先展示缺几格、将保留/放弃的具体弹，可选择另一个对象或取消。未确认不截库尾，不报“已存入”。 |
| 从研磨直接进合成 | 逐枚核本次三选的已选、两枚未选、已有库尾、主胚、副料。无空间时保留候选/退回选择；确认后只消耗明示投入或放弃的 ID，产物有新身份和来源。不能先标已存再丢旧弹。 |
| 取消 | 分别在选弹、选替换、合成确认前取消；本次待选仍可找回，无旧弹消失、无副料消耗、无假成功回执。 |
| 退出与重进 | 从选择中及已确认后分别重进/恢复；未确认恢复原状态，已确认仅提交一次，每一枚有且只有一个去向。容量和总数不变但 ID 被截掉仍判失败。 |

**熔炉与抽珠分三张记录（REQ-038、076、092、151、153）。**

| 对象 | 必须记录及反证 |
|---|---|
| 熔炉事件 | 以零槽为事件，逐步记持久与临时 Fever：零槽各 +1，正倍率但没遇赔率变异不触发；两次零槽中夹正槽仍累计。持久离炉不清，临时按步减 0.5。标成 `SUPERSEDED_BY_USER` 的只有 REQ-076 的旧保底触发句。保留多珠，核全槽最低 ×1、游标往返当前槽再 +1。 |
| 模式阈值 | 标准局触发为 10；战役同世首次 6、第二次 8、其后 10，再进面板不重置。首 6 后直接 10 是缺口，不能用标准局一次触发代替。 |
| 物理入舱与实际出货 | 按 seed、R1/后续与来源分层（摇奖机、Boss 包、商店包）；分别交入舱组成与实际出货次数/分母/比例；按 REQ-038 验普通占多数、弹性少量、特殊极少，不擅定未经实测的物理出货百分比。每层统计普通、弹性、特殊类型及独立稀有度，Boss/商店包核纯净约 30%、所用包的卡面与实际分馏稀有度。不要把权重当出货率；REQ-038 碰钉同化与 REQ-151 橙箱来源仍另验。 |
| V16.6 R1 红项 | [validate_v166_terrain_boss_packs_rarity.mjs:67](../../../tests/validate_v166_terrain_boss_packs_rarity.mjs#L67) 的史诗及以上 ≥2 当次已过，[validate_v166_terrain_boss_packs_rarity.mjs:68](../../../tests/validate_v166_terrain_boss_packs_rarity.mjs#L68) 的稀有 ≥3 冷审实得 2。R1 无遗物、40 枚入舱；生成器注入 32 位 LCG（state 初值=seed，每次 `(imul(1664525,state)+1013904223)>>>0` 再除以 2³²），seed 6 为史诗及以上 4、稀有 2；seed 1～64 中 25 组史诗门已过但稀有数不足 3。一次普通复跑稀有 4 不消除此反例。核查“≥3”来源是硬配额还是旧抽样断言，再修生成器或测试并重跑；不可当作用户承诺或直接调低阈值。 |

**验收命令。** 扩展 `node tests/validate_campaign_wp3_march_friction.mjs`；已有 `node tests/validate_workshop_flow.mjs`、`node tests/validate_workshop_ammo_persistence.mjs`、`node tests/validate_ammo_fusion.mjs`、`node tests/validate_workshop_skip_launch.mjs`。附同一局一次分馏→装填→出城的库存差，不以“按钮 enabled”代替成交。原话中的个人改造台、钉盘、商店及逐工位操作按 00 的 M1.C 行逐条走。

上述流程扩展 `node tests/validate_workshop_ammo_persistence.mjs`、`node tests/validate_ammo_fusion.mjs`，双 Fever 以 `node tests/validate_v151_fever.mjs` 和 `node tests/validate_v169_p1_fever_anvil_boss_shop_orb_book.mjs` 为既有入口，稀有度已有 `node tests/validate_v166_terrain_boss_packs_rarity.mjs`。追加固定种子入舱/出货样本和双 Fever 事件序列；只有测试了各自对象才可关闭。

<a id="m1d"></a>

### M1.D　让构筑和百层压力在真敌人上对得上

**前置、目标文件。** M1.A 的敌人生效路径、M1.C 的实际配方已接。`src/entities.js`、`src/entities/projectile.js`、`src/combat/{attribute_scaling,projectile_recipe,collision,ammo_refinement}.js`、`src/combat_system.js`、`src/spawn_system.js`、`src/game_phase.js`、`src/world_march/continuous_march_engine.js`、`src/config.js`。标准局与战役分别取样。具体属性、概率、铁砧/遗物、技能与敌人要求见 00 的逐条原话。

| 生产样本 | 可判失败的读数 |
|---|---|
| 巡回子剑、空场、回鞘和再索敌 | 由真实母剑/召唤入口出生。回鞘后可再战；上限和安全寿命按来源验证，不把空转物件当输出。 |
| 九普通属性、三特殊属性、专精与溢层 | 层阶 10/20/35/50 和投入点对得上，特殊上限 1，多余注入有去向；精炼不意外吃掉高阶能力，训练场越级样本不进掉落。 |
| 毒、散射、激光与回响 | 50 层毒本金 715，按本金而非层数衰减；16 散射为主弹＋3 满＋1 枚 20%，50 层为主弹＋10 满。激光有/无 bounce 对照，特殊层增长不能无限折射。 |
| 普通敌、精英、Boss、屏障、配方与遗物 | 以实际 hit、回合末与出生 HP 验，0.65× 软抗底线，无逻辑格击退。20F 至终局按圈层与构筑记录入账/掉落、零槽率、首位不可应对敌人、R40 前后实血及战后 ×1.3 的真实消费者。旧纸面比率仅作对照。 |
| REQ-012、013　可达与确实不可达的成对轨迹 | [trajectory_guard.js:124](../../../src/combat/trajectory_guard.js#L124) → [projectile.js:654](../../../src/entities/projectile.js#L654)。设左右壁 0/360，无底墙、无重力，敌中心 (34,164)、38×38，同一寿命足够的弹从 (50,220) 出发。速度 (4,-0.25) 当前误报 `hopeless`，按侧壁镜像第 176 帧在 (34,176)，并非要求恰在该帧首次命中。关闭加速的逐步模拟为参照：正常入口不得提前销毁，长弹道进入加速且命中后恢复常速，不漏碰撞，受击 ID/扣血一致。对照 (4,+0.25) 始终向下远离，真正无解才可清。两例同时过。 |
| REQ-146、171　两层对称散射 | 当前 `computeScatterSplit(2)` 给总数 2、单副 40%。目标是 1 主 100%＋左 20%＋右 20%，同次发射三条独立出生 ID、相反侧向和各自伤害。扩展配方、主炮/其他发射分支，核 5/16/50 层原有收益不漂移；M2.D 消费同一结果，未改实弹以前不提前画两副。 |
| REQ-201　围城战的可用召唤物 | 分验三路：无人过线即封住断源节点，不触发本次围城或发匣；尾随者过线后才封、且存活入城，仍须触发共同应战；匿名城毁后捡尸不发本链奖励。仅共同应战路线中，守军与主角协防、主角战中改造友军魔像 → 实战击败倒戈魔像 → 长老当夜交控制匣并解锁蓝图 → 后续正常战斗经 SP 或 3×3 符文连携召出 `summon_beta_golem`。按 M4.A 同一围城、首领、控制匣与召唤实体 ID 对账；核成本、前沿第 6–7 行合法空位、格挡与背部反射，资源或空间不足不召出，重复结算不重发。 |

**验收命令。** 已有 `node tests/validate_v171_patrol_sword_scaling_condense_specials.mjs`、`node tests/validate_v172_cap50_perks_affix_fibvenom_scatter20.mjs`、`node tests/validate_v160_campaign_curve.mjs`。扩展真实行军敌人/精炼/结算用例，并与桌游回放逐事件比对。正常操作走不到的构筑或层数不能靠调试菜单替代实玩。

既有 `node tests/ui_adversarial_gate.mjs` 只检轨迹源码的结构；拟新增 `node tests/master_projectile_fate_acceptance.mjs --case shallow-wall-return`，将上述轨迹正反例接到正式 projectile 更新；同场记录发射实体、碰撞和销毁原因。M2.D 和 M4.A 各自引用这批的原始发射/召唤收据，不以录像里的粒子数代替。

## M2　唯一 WebGL2 内核与四阶段贯通

<a id="m2a"></a>

### M2.A　冻结真实 framebuffer 和二维玩法边界

**前置、目标文件。** M1.A/D 提供只读世界与战斗帧。以 `scratch/rd_pbr_pixel/rd1_engine_lab/pbr_pixel_engine.js` 为格式参照、RD-8 的 `engine/unified_pbr_pixel_engine.js` 为移植源；生产目标为 `src/render/` 的共用 WebGL2 后端、`src/core.js`、`src/render_system.js`、`src/event_bus.js` 与 `src/render/art_mode.js`。不引用实验入口。先迁一块地、一敌、一弹、一路有源发光，检查实际 shader 编码/解码，再移植批处理和灯光。

**出站门。** 每阶段有且仅有 RT0（颜色＋发光遮罩）、RT1（八面体法线 XY、粗糙度、金属度）、RT2（投影深度、高度、AO、材质 ID）；独立 DEPTH_COMPONENT24 不计入颜色数。记录 WebGL 查询的 drawBuffers、附件类型和尺寸，逐 RT 回读对照色/法线/遮挡。三附件不能丢掉 RD-8 的材质含义；画布重建/resize 能恢复。世界最近邻、320/390/520、相机/阴影 texel 对齐，HUD 原生 DPR，B/C 同一光照。正式入口关掉任何一个必要附件应失败而非悄悄回 2D。

**验收命令。** 已有 `node tests/validate_chrome_gpu.mjs` 只检查探针行为。**拟新增** `node tests/master_render_acceptance.mjs --url http://localhost:3002 --case attachments`，由生产浏览器入口取样，报告 WebGL2、实际硬件 renderer 和加速状态，软件渲染/无硬件退出非零。早期 SS/DCC 实验只留离线锚点、法线深度与比较图，不升为第二后端。

<a id="m2b"></a>

### M2.B　世界地形和惰性 Beta 岩脉

**前置、目标文件。** M1.A 世界物理态、M2.A 单内核可读。目标为 `src/world_sim/campaign/cell_adapter.js`、`src/campaign/crystal_terrain_config.js`、`src/combat/crystal_terrain_system.js`、`src/render/` 地形网格与材质。读 RD-7 的 `natural_walls_3d.js`、`procedural_material_synth.js` 和 RD-8 的 `world/corridor_terrain_3d.js`、`world/crystals_and_marbles.js`；不能只换同名贴图。

**出站门。** 同一格的母岩、裂缝走向、高差、湿痕、泥线和矿脉共享采样；矿根半埋，白模亦有几何遮挡。材质发光=0、矿自产灯=0、无呼吸脉冲；外照可见。验战斗/行军、晴/雨/冬、夜间关灯、Alpha 活跃/失供/矿化对照；旧视图不能恢复黄灯。记录同碰撞体反弹、HP、掉落、SP 和受益护盾不变。六权重归一、摄氏温度、八邻接、水遮罩、C0 无缝和粮仓/路径变化另留模拟证据；视觉不能写世界状态。

**验收命令。** 已有 `node tests/validate_v160_crystal_terrain.mjs`、`node tests/validate_world_sim.mjs`。拟新增 `node tests/master_render_acceptance.mjs --url http://localhost:3002 --case beta-seam`，固定 seed/格/灯/帧输出 RGB、深度、法线、发光遮罩和给灯列表。若只改亮度数值却仍有完整台座，或材质为零但仍有橙灯照邻地，判失败。

<a id="m2c"></a>

### M2.C　同车行军、停车工坊 st01、研磨 gathering 和战斗

**前置、目标文件。** M1.C 的工位/库存与 M2.A/B 合格。目标为 `src/game_phase.js`、`src/ui/workshop_hall_ui.js`、`src/workshop_flow.js`、`src/plinko_physics.js`、`src/render/` 场景提交以及行军桥。移植 RD-8 车架、镜头、展开/收车与战斗节奏表现，RD-2/2B 的车尾棚景/操作与真实停车格采样，RD-6 的箱盖/腔内钉盘镜头。RD 的 22 米遭遇、固定四配方、示例七槽不替代实际行军、弹药或生产倍率炉。

| 连续回放 | 必验对象 |
|---|---|
| 行军→停车工坊 | seed、格、朝向、时间、天气、车和部件 UID 相同；工坊窗外看见实际停靠格。三仪占屏 60%–75%，初次投料/鼓风/落锤能操作，车外看不见裸机芯。 |
| 工坊→研磨→出珠/实际装填 | 开盖之后才见受控腔体。钉、球、篮落点来自二维物理；库存只在结算点写一次。快进、切横屏和退回不多领、不中断恢复。 |
| 行军遇敌→展开→交战→收车再行军 | 炮口、弹跳、敌格、弱点深度和世界格同位；上一工位的实弹可追到同一库存 ID。战斗事件回写原岛，关闭视图不重抽地貌或人物。 |

**验收命令。** 已有 `node tests/validate_workshop_flow.mjs`、`node tests/validate_workshop_presentation.mjs`、`node tests/validate_workshop_ammo_persistence.mjs`。拟新增 `node tests/master_render_acceptance.mjs --url http://localhost:3002 --case four-stages`。附从正常入口开始的一条录像、四态附件读数、阶段间同车/格/弹 ID 和输入归属。四个独立网页拼成录像不通过。

**REQ-241　单验 SS-1 工坊预览。** 这是研发样机自身的加载问题，不是正式游戏 PWA 缓存。通过 HTTP 从仓库根目录打开 `http://127.0.0.1:8765/scratch/ss_devices/demo_workbench.html`（若复用同根 3002，只换端口）。按 [demo_workbench.html:488](../../../scratch/ss_devices/demo_workbench.html#L488)、[demo_workbench.html:501](../../../scratch/ss_devices/demo_workbench.html#L501) 从**页面目录**解析 `./decals_manifest.json`、`./workbench_manifest.json`、`./launcher_manifest.json`。三者须 HTTP 200 且为可解析的对应 JSON，而非 HTML 回退。跟随贴花图片与 BP-01/BP-02M/BP-03M 各档 rig、BP-04 展开/折叠及尾板资源；对 `rigStore.rigs` 的真实键、纹理解码和屏幕上实际使用的模型做一一对应。[demo_workbench.html:521](../../../scratch/ss_devices/demo_workbench.html#L521) 的样例铰链箱或占位画面一律不通过，即便控制台无错。已有 `node scratch/ss_devices/verify_n1.mjs` 可验证原型页面，须扩展为逐资源、逐模型断言，不能引用现有票直接放行。M3.C 独立复开同一 URL。

<a id="m2d"></a>

### M2.D　敌人和真实弹珠同屏的选型样板与压力场

**前置、目标文件。** M1.D 与 M2.A 的状态/材质契约就绪；用 M2.B 修正的地形和 M2.C 正式回放终验。目标为 `src/render/composite_ammo_visuals.js`、`src/entities/enemy.js`、`src/render/` 敌弹适配、`src/effects/`、`src/config.js` 的 `CONFIG.performance`。冻结同 seed、地形、敌群、灯位、相机和时序，制作 B 铰接与 B+C 壳两路实机同版样板，不拿设定图代替。

**出站门。** 同场含 Beta 守卫、Alpha 畸变、硅碳异种、多格 Boss。对齐 C 资产脚底、透明边、镜像法线 X、深度和遮挡；壳轮廓误差≤1px。100%/10% 看瞄准、第一次反弹、三重命中，同屏能读敌种、HP/异常、珠心及下一跳。59/48px 辨敌；28–40px 展示球、12–24 CSS px 主弹、小副弹分档。2A 冷边与珠色明度双编码、三层空心爆点、真实高伤慢镜均验。压力场为 12 单格＋3 多格敌、30 珠、6–8 点光；硬件 GPU、390×844/DPR2、CPU 4×，并测 320/390/520 与 high/medium/low，≥55fps（目标 60）、JS≤4ms/帧、实际 draw≤30。报分辨率、采样窗、mean/P95/max 与请求错误；低档不删预警/碰撞。RD-8 的 31 draw 与 RD-9A 局部超时要在新整帧重测。

**REQ-146、171　同配方三处对拍。** 用 M1.D 的两层散射种子，依次留卡图、装填后炮口和实发出生帧；把主弹与左右副弹按方向、相对尺寸、伤害份额对到同次发射的实体 ID。目标 1 主 100%＋左 20%＋右 20%，副弹小于主弹。现码只生成 1 主＋1 副 40%；呈现如实显示该两枚并保持本门未通过，不能用镜像装饰补第二枚。实物、卡、炮口数量有任何一处不符即退回 M1.D/M2.D。

**验收命令。** 已有 `node tests/validate_v154_crystal_enemies.mjs`、`node tests/validate_v160_fusion_boss_pack_vfx.mjs`。拟新增 `node tests/master_render_acceptance.mjs --url http://localhost:3002 --case enemy-marble`，同一命令产出两路与降档对照。选型按资产逐件裁定；壳在场内失败就保留 B，不改变碰撞来迁就贴图。

## M3　先过样板，再解禁全套 UI

<a id="m3a"></a>

### M3.A　普通局样板与旧门禁迁移表

**前置、目标文件。** 样板可先在小范围制作；整套解禁依赖 M2 的实机帧和在途样板被主理人确认（REQ-165）。`docs/design/concept_bible/07_unified_art_direction_and_readability_stress_test.md` 第 503–517 行为 13 项合同，`src/styles/{diegetic_tokens,pixel_theme}.css`、`src/ui/kit/tokens.css`、`src/ui_system.js`、`src/ui/workshop_hall_ui.js`、`tests/validate_pixel_art_mode.mjs` 及移动门禁是目标。先做正常首页→选珠→圆桌；不拿教程页替普通局。

**REQ-165 的并行工作。** 普通局样板送审与 PWA 热更新下载进度条样例从此处并行开工，进度条不等样板签字或 M3.B 完成。用真实更新资源在慢网观察下载中间态、完成、失败重试及保留旧版本；记录总量已知时的已收/总字节与显示进度（未知总量不得捏造百分比），不可用定时动画冒充下载。只有把样板风格推广全 UI 才等待主理人看图确认。全资源断网冷启等最终离线验收仍归 M3.C。

**放行包。** 列出 13 项各自的生产选择器/实际值/前后帧；8 层为地面0、地形10、道具20、敌30、玩家40、弹50、VFX60、UI70。检查实机样式优先级、遮罩、命中、关闭返回和高熵背景，保证不会透出旧底图。旧像素 8 条失败逐项注明保留功能、替代断言或只随旧模式退役的外观；替代门以旧错误样本证明会失败。5A 的五项输入帧、数据、三视口和主理人真机评语分开保存。主理人未确认样板，不展开全套；不复活已取消的外部五人盲测。

**验收命令。** 已有 `node tests/validate_v154_ui_visual_gate.mjs`、`node tests/validate_v160_eca_narrative_and_ui.mjs`、`node tests/validate_pixel_art_mode.mjs`、`node tests/ui_adversarial_gate.mjs`。拟新增 `node tests/master_ui_acceptance.mjs --url http://localhost:3002 --case visual-sample` 对 390×844、844×390、1280×800 拍同一业务状态，并加 375×667 小屏。仪器测 10% 缩略、灰阶中位差≥25/最小≥18、高熵区≥3px 分离边、叠爆白区≤18%/剪影遮挡<6帧；20% 屏幕亮度和操作由真机核，不把数字调暗截图冒充设备亮度。

<a id="m3b"></a>

### M3.B　全量页面从“看起来像”走到“操作可完成”

**前置、目标文件。** M3.A 准入、M2.C/D、M1.B 的门和收据可靠。目标 `src/ui/{hud,shop,world_map_controller,settlement_town_controller,game_over,rune_anvil_ui}.js`、`src/ui_system.js`、`src/styles/` 和相关 HUD/图鉴消费者。按首页/抽珠/圆桌→商店/退回/图鉴→战斗/地图/跨世顺序迁移，保留一条可回到上阶段的发布候选基线。

**覆盖表。** 13 项分别是主行动按钮、次级/危险铭牌、羊皮纸、Boss 卡尺、Fever 表、PWA 更新条、G1–G5 弹珠条、石珠座、抽屉凹槽、短浮标、维斯帕立绘、八档 Z 层与真理之书/商店浮层。45 张展示球是五档×九展示元素，与真实十属性配方按形态映射，不能删第十种战斗属性。玩家应可触达四态、看清成本/产物、取消不扣费、连续点击不重复入账，模态不穿透、返回后原界面和焦点仍在。地图可查询/选路/预警，聚落/塔有交易回执，跨世五步显示真收据而非演示数据。先按 00 的逐号要求验对应业务，再判画面达标。

**伤害数字与状态提示（REQ-036、135）。** 源头 [combat_system.js:5086](../../../src/combat_system.js#L5086) 电网、[combat_system.js:5203](../../../src/combat_system.js#L5203) 焦土、[combat_system.js:7120](../../../src/combat_system.js#L7120) 常规命中。将敌人 ID、伤害事件 ID、扣血前后、数值对象文本与颜色、状态对象分列采样。对普通直击、穿线电网/引雷等二次伤害、焦土等地面持续伤害（两个焦土结算入口分别造样本）都必须看见：每一笔实际扣血有且仅有一个按显示取整的 `-N`，字形只含负号与数字，属性纯色正确；独立状态反馈可有名称/图形，不得拼入该数字或重复报伤。未扣血不凭空报伤；只看直击通过不能关闭地面路径。

**炮台 LCD、读屏及实发（REQ-041、099、128）。** [ammo_readability.js:85](../../../src/utils/ammo_readability.js#L85) 为额外次数，[ammo_readability.js:95](../../../src/utils/ammo_readability.js#L95) 为本轮总数，对照 [emplacement.js:44](../../../src/pixel/emplacement.js#L44)、[hud.js:2793](../../../src/ui/hud.js#L2793) 及正式激光 [combat_system.js:7748](../../../src/combat_system.js#L7748)、[combat_system.js:7924](../../../src/combat_system.js#L7924)。同一配方对 LCD、ARIA 文案、炮口实际发射时序；额外次数不计主发，不用弹体分裂/粒子数替代。已有 `node tests/validate_emplacement.mjs`、`node tests/validate_v154_compound_burst.mjs` 是起点，三组仍需下列浏览器入口的真实事件。

| 样本 | 玩家/读屏应读到 | 真实动作与拒收条件 |
|---|---|---|
| 普通单发 | 本轮共 1 发，额外连射 0 次 | 1 次主发；“连射 1 发”拒收 |
| 普通额外两发 | 本轮共 3 发，额外连射 2 次 | 3 次先后发射；不能把总数 3 标为额外 |
| 持续激光，同样给 +2 | 说明持续照射及额外加成；需要显示名义总发数时与实际束数分栏 | 同一束的开始、维持、结束；增加持续照射而非 3 束实弹，伤害 tick 不计发射。充能、连射与光束读数不混用 |

**验收命令。** 已有 `node tests/ui_adversarial_gate.mjs`、`node tests/validate_launcher_settlement_ux.mjs`、`node tests/validate_campaign_wp5c_ui_controllers.mjs --browser`、`node tests/ai_test_runner.js --url http://localhost:3002 --suite ui-polish --headless --artifacts tmp/codex/master-consolidation/ui`。拟新增 `node tests/master_ui_acceptance.mjs --url http://localhost:3002 --case full-flow` 补真实普通局、加载/遮挡、横屏、375×667/390×844 的 G1–G8 与所需大屏。已有 runner 默认视口不同且可走 Canvas fallback，只证明相应覆盖。

<a id="m3c"></a>

### M3.C　离线、音频与版本交付

**前置、目标文件。** M3.A 的下载进度样例可与普通局样板同时开展，无 M3.B 前置；正式 PWA 全资源离线验收才要求 M3.B 的资源键、事件与页面入口稳定。目标为 `pwa_asset_manifest.json`、`scripts/build_pwa_manifest.mjs`、`sw.js`、`src/audio.js`、`src/audio/`、`src/music_engine.js` 和 `src/ui/` 对应消费者。检查热更确认/稍后、离线启动、缓存切换、暂停/恢复、静音保持、首次触控解锁与高频音合并。不将遗失音效、外部 CDN 或旧缓存在本机命中算作随包交付。

**两份互不代签的证据。** REQ-165 下载样例按 M3.A 单独交网络字节与画面对照；最终用隔离配置验证完整资源下载后断网重启、离线游玩和升级失败回退，不能只看一条变满的进度条。REQ-241 则用 M2.C 的 **SS-1 HTTP 页面**重验，分别看三份相对 manifest 的请求地址与内容、对应真实 rig/图像和正在渲染的设备；三份相对名依次为 `./decals_manifest.json`、`./workbench_manifest.json`、`./launcher_manifest.json`。通过请求拦截模拟缺 manifest/rig（不删文件），确认校验会失败，即使仍画出 fallback。正式 PWA 绿不替 SS-1 签票，反之亦然。

**验收命令。** 已有 `node tests/validate_v170_roundtable_v2_pwa_and_bgroup.mjs`、`node tests/validate_v162_audio_tiers_and_polish.mjs`、`node tests/validate_run_lifecycle.mjs`。拟新增 `node tests/master_ui_acceptance.mjs --url http://localhost:3002 --case offline-audio`，用隔离配置实测首开→二开断网、旧缓存→更新、未授权自动播→首按、前后台、静音后重进。保留请求明细、缓存版本和可听回放；面向玩家的正式部署不包含在本路线图执行授权内。

## M4　100F 剧情、生物、Boss 量产与终验

<a id="m4a"></a>

### M4.A　把角色和结局放回可变化的岛

**前置、目标文件。** M1.A/B 的状态、亲历/传闻和 UID 可保存，M2.C/M3.B 能在实机触达。内容来源为 `docs/design/campaign/01_*`、`04_*`、`05_*`、`06_*`、正典与概念卷 05、08。后续生产目标在 `src/world_sim/campaign/{boss_ecology,fog_clues_legend,knowledge_and_legends}.js`、`src/campaign/eca_companion.js`、`src/data/narrative_fragments.js`、`src/ui/{shop,game_over}.js`。不平移旧版固定回合剧情表。

**先交一条分支，再铺满。** 从外环缺件/维斯帕，到活脉、城邦/部落、核心权限与海边支线，逐地登记可进入条件、货物/证词及失效路径。四圈五摊交各自背架与四态、接地、货源、成交、断路和恢复；外围行会首领不代替其他说话人。17 个 Boss 各有实体 ID、圈层、地标、条件、提前/错过/再进和结束收据，其中 #7 海岸和 #14 围城不是强制关卡。五锚依次出现，跨世可改变立场；无证人不传玩家实名、协防不误判、城市毁损能断商路。验证断环/限流/重写三种世界结果，结局 C 从二周目起，五锚与回音须逐项取证。B 已有无尽演习入口，不把演习进度当成已验证的原岛后果。D-03/D-04 未决只挂牌对应支路，不擅开结局后无尽。

**REQ-201　围城与控制匣按过线时序分验。** ① 先封住断源节点，未让尾随者过线：本次不触发围城，不记守城胜利，不发控制匣。② 尾随者已过线后才封：封堵只阻止后续敌人；已过线的活 Alpha 实际入城，仍触发围城。正例顺序为守军与主角共同协防、主角战中在长老协助下改造一具友军魔像 → 击败倒戈魔像 `boss_hijacked_golem`、击退围城 → 当夜长老私放主角时交付原型控制匣，登记图纸/核心并解锁己方召唤 → 随后正常战斗经 SP 或 3×3 符文连携实战召出 `summon_beta_golem`。只封洞或只触发围城都不算胜利，也不能领匣。③ 未参与协防、城毁后匿名捡尸：本世不发这条路线的控制匣或召唤解锁。三路分别记录过线、封堵与入城时点；正例串联同一围城 ID、首领击杀 ID、控制匣收据和召唤实体 ID。M1.D 核成本、前沿第 6–7 行合法空位、格挡和背部反射；重复结算不再发匣，传说与声望另记。[围城分支](../campaign/06_ring_progression_bosses_and_emergent_campaign.md#L140) · [战中改装与当夜交匣](../campaign/06_ring_progression_bosses_and_emergent_campaign.md#L286) · [实战召唤](../campaign/06_ring_progression_bosses_and_emergent_campaign.md#L292)

**验收命令。** 已有 `node tests/validate_v160_boss_custos_arche.mjs`、`node tests/validate_campaign_wp4_disclosure_narrative.mjs`、`node tests/validate_world_march_phase4.mjs`。拟新增 `node tests/master_campaign_acceptance.mjs --case landmarks-endings`，输出 17 个生态位的实遇或明确缺项、四圈五摊状态、三种结局的前后世界差；另跑失去一个城/先去海边/证词未得的反例。

<a id="m4b"></a>

### M4.B　把生物谱系和机械动作接进真实战斗

**前置、目标文件。** M1.A 有栖地，M2.D 有已放行的实机身体与弹珠样板。研发输入 RD-9A v1/v2 四线、RD-9B；生产目标是 `src/world_sim/campaign/cell_adapter.js`、`boss_ecology.js`（同目录）、`src/entities/`、`src/render/`、`src/assets/` 及 Boss 技能/词条消费者。母版保留来源、种子、足迹、关节、受力、能量和受损相，不把整批研究目录打进包。

| 生产批 | 先做的可验样品 | 扩量条件 |
|---|---|---|
| NMS 组合方法与实际栖地 | 蛛形、钟囊（水生/固着）、掘地甲壳、潮间星盘、浅海螺甲五宿主，硅碳共生为独立支系。城邦装置与活体畸变不混族。 | 落点能解释食物、运动、浮力/支承及产物。相同 seed 可重建，不同宿主不靠换肤充数。 |
| 尼尔机械参考的两支 | 城邦锻件/外露关节/冷兵器 vs 旧纪连续瓷壳/封闭总线；以同一骨架演示原态、侵蚀、休眠、矿化。 | 机械线 [R1 冷审](../../../scratch/rd_pbr_pixel/rd9a_v2_proc_redesign/track_3_nier_crystal_mech/renders/CRITIC_AUDIT_R1.md#L3) 已将十件全部退回。先修三款城邦母版的明暗、海岸瓷甲的材料和其余板式；再从母版重出 59/48px，不单修缩略贴片。验去名去色、不同姿态和碰撞/弱点真实遮挡；不复制外作角色或阵营。 |
| 六功能相、Boss 与精英 | Alpha 五个非休眠相与休眠相应可读，Beta 不是第七个活敌。四 Boss 与六词条样例移植前摇/释放/回震，绑定真实技能时钟。 | 作战中 HP 100/60/25/10% 战损、状态叠加、六列多格、退场和混屏可读。动作不改结算帧；验完样板再覆盖 17 生态位及对应精英。 |

**验收命令。** 已有 `node tests/validate_v154_crystal_enemies.mjs`、`node tests/validate_v160_fusion_boss_pack_vfx.mjs`。拟新增 `node tests/master_render_acceptance.mjs --url http://localhost:3002 --case ecology-bosses`，输出 59/48px 阵容、掩模 IoU、明度差、两机械支的同体多态、实机敌弹/地形/HP/弱点和 15 敌 30 弹性能。59px 单板、仅生成 Prompt 或“有模型但不能玩”均不放量。身份辨识和 5A 实评保留人的原始回答。

<a id="m4c"></a>

### M4.C　完整通关、独立冷审与验收边界

**前置、目标与责任。** M0–M3 的生产证据齐，M4.A/B 达标，未裁决分支明确隔离。Group 1 交这三卷与可定位的证据。Group 2 的 `@codex-req-auditor` 已按真实树和冻结台账完成[首次独立冷审](verbatim_req/INDEPENDENT_REQ_AUDIT.md#L20)：288 条、OMITTED=0、CONFLICT=7，VERDICT: BLOCKED。本轮按其十项返工修正框架；文稿是否解阻须独立返审，不等工程 M4，也不能代签工程终验。由各包 Codex 修回对应缺陷，再由非作者复验；主理人的样板确认、真机接受、发布决定分开记录。

**验收顺序。**

1. 从普通玩家入口记录一局从初次上车到合法终局的连续操作，另外演示暂停续玩、真死失物、70–150 年漂移与三世遗产，标准局仍独立可玩。留 seed、坐标/UID、回放事件、库存/账本、运行版本、视口、GPU 与已知不可达分支；跳关脚本和纸上百层不代替自然进程。
2. 执行 [项目全量 T1](../../../tests/README.md#L5) 的全部语法和 `validate_*`，再跑 [T3 浏览器](../../../tests/README.md#L40)、M2/M3 专项与实际手机。`Get-NetTCPConnection -LocalPort 3002 -State Listen -ErrorAction SilentlyContinue` 先查服务；需要时才从根目录 `npm start`，复用者不关他人的服务，仅凭自己记录的 PID 收掉临时服务。软件 GPU、0 样本、默认视口遗漏、测试通过但产物失联，均不得签收。
3. 拟新增 `node tests/master_campaign_acceptance.mjs --case continuous-three-lives`；已有 `node tests/validate_campaign_wp5c_ui_controllers.mjs --browser` 和 `node tests/ai_test_runner.js --url http://localhost:3002 --suite ui-polish --headless --artifacts tmp/codex/master-consolidation/final` 各按真实覆盖报告。截图必须来自同版实际游戏，日志可按帧号追回血量/掉落/交易或剧情事件。
4. 独立审计逐项留下原话、上下文、模式/前提、代码消费者或责任包、真实结果及未完项。局部 `SUPERSEDED_BY_USER` 必须指明新原话，只替代失效子句。`[OWNER_DECISION_REQUIRED]` 必须指向 01 的具体决定（注：`D-01～D-04` 已于 2026-12-11 全部锁定为方案 A）；有可测缺口但未实现的，写“已收编、实现未通过”，不写 DONE。静默遗漏即 BLOCKED，回到负责包，不降低原标准。

**REQ-247　从用户入口终验四种操作。** 对 M1.B 同一批具名对象、刻录与已购天赋做终态核账。

| 选择的操作 | 世界/当前局必须怎样 | 账户/收据必须怎样 |
|---|---|---|
| 不迁旧版本 | 无需恢复旧局；不破坏旧文件 | 不以旧版迁移为由改同版账 |
| 同岛继续 | A 的当局、在装/库存不变；同检查点连续玩与暂停恢复两路分别消费 `world_sim` RNG 状态、`campaignSession` RNG 状态和 `world_march` RNG 游标，世界演化、会话抽取、行军事件逐项相同；故意漏存任一处均须判失败 | 已刻录成长与消费账恢复，重复恢复不多兑 |
| 同岛转世 | 同 A、跨 70–150 年，本世实物和未刻录晶萃依真死结清 | 保已有刻录和购买记录，验证双门/活网；最后载体按已锁定 **D-02 方案 A** 冻结档案处理 |
| 另开新世界 | B 有自己 ID/seed 和当局，回到 A 可接原进度 | A 余额、天赋与收据不变，无跨岛自动重复发放；不为未规定的共享策略签发数值 |

**REQ-257～260　核历史签发，不再派人。** [原卷的独立模型与授权](../world-march/05_opus_acceptance_report_v2.md#L16)、[三次空退和轮次](../world-march/05_opus_acceptance_report_v2.md#L20)与 [01 第五节逐次登记](01_CONFLICT_RESOLUTION_AND_GAP_CLOSURE.md#march-attempts)同时核。REQ-257、258、259 分别是第一、二、三次指定 Opus 的启动后空退，每次均无有效签发；REQ-260 当时指定 Neon High，后续 2026-12-08 19:46 正式授权方案 A，由 **Gemini 4 Hydrogen High** 独立验收，Neon 仅主控。分别记录 R1 `@verifier` 6/8 FAIL、R2 `@verifier-r2` 7/8 FAIL、R3 `@verifier3` 8/8 PASS。只承认行军设计 R3 终审已过，不授予生产端或总框架 PASS。

**历史证据返核（与 M0.A 成对）。** 先打开链接核冻结的会话/turn_index，再核当时实物。下列须分别保留“原会话缺证／历史外部操作缺证”，除非找到对应原件；不重演外部操作，不拿桌面、本地、摘要冒领。

| 需求与原会话 | 核的对象 | 拒收或仍缺证的条件 |
|---|---|---|
| [REQ-017](01_CONFLICT_RESOLUTION_AND_GAP_CLOSURE.md#hist-017) | 原图两处红框的位置、视口和对应控件 | 同视口逐一比位置；血量小数或别处布局通过不能代替。 |
| [REQ-070](01_CONFLICT_RESOLUTION_AND_GAP_CLOSURE.md#hist-070) | 已登录 Suno 网页生音频、拆分/下载 MIDI，以及其后的程序化调用尝试 | 原操作顺序、音轨和有效文件可对应；本地音乐引擎不证明外部链路。 |
| [REQ-071](01_CONFLICT_RESOLUTION_AND_GAP_CLOSURE.md#hist-071) | Suno 已登录的桌面分辨率 Create 页与完整控件 | 需当时 Suno 页全幅证据；桌面游戏截图不收。 |
| [REQ-082](01_CONFLICT_RESOLUTION_AND_GAP_CLOSURE.md#hist-082) | 同一 Suno Create 页上被质疑的人机验证 | 不得从通用验证流程推断当时确有挑战或绕过。 |
| [REQ-083](01_CONFLICT_RESOLUTION_AND_GAP_CLOSURE.md#hist-083) | 当轮选中的曲目和应下载的 MIDI | MIDI 须可解析并与当时曲目对应；只有音频/说明未通过。 |
| [REQ-106](01_CONFLICT_RESOLUTION_AND_GAP_CLOSURE.md#hist-106) | 原图所指各故障页面及各自触发条件 | 逐页同条件复验；通用移动门或单张首页不能代替。 |
| [REQ-113](01_CONFLICT_RESOLUTION_AND_GAP_CLOSURE.md#hist-113) | “又是uibug”所指当轮附件或前后文可辨认的具体界面 | 找不到原条件则仍缺证，不用随后修复的 UI 冒领。 |
| [REQ-138](01_CONFLICT_RESOLUTION_AND_GAP_CLOSURE.md#hist-138) | 当时的 T1、T2、T3 顺序及其后剩余清单 | 按顺序逐项配当轮落地记录；现在跑 T1/T3 不等于历史已完成。 |
| [REQ-151](01_CONFLICT_RESOLUTION_AND_GAP_CLOSURE.md#hist-151) | 突然出现的橙色箱子及当时版本、来源、出现/消失时点 | Boss 强化、包权重及稀有珠证据均不能解释该箱；这些并列要求另验。 |
| [REQ-172](01_CONFLICT_RESOLUTION_AND_GAP_CLOSURE.md#hist-172) | 实版精炼入口及当时已发布供审阅的概念图集 | 实际入口可重走；本地图集不证明该版已发布或用户已审。 |
| [REQ-173](01_CONFLICT_RESOLUTION_AND_GAP_CLOSURE.md#hist-173) | 用户打开的已发布 HTML、缺失图片及未格式化的 MD | 检查该版图片请求/解码尺寸及正文标题、段落、表格渲染；本地预览、原样 MD 不算。 |
| [REQ-238](01_CONFLICT_RESOLUTION_AND_GAP_CLOSURE.md#hist-238) | 获准的 B 方案、13 体批量产物与指定接收方 36e64aad-567c-4654-9508-36f633b36f43 | 无指定接收方回执只认已有制作，不认已同步。 |
| [REQ-272](01_CONFLICT_RESOLUTION_AND_GAP_CLOSURE.md#hist-272) | 正式 RD-3 原委派启动链，不与归档 REQ-271 合并 | 按同轮 RD-3 回执核模型发现、title/add 全体组员及独立 @meta-auditor 实际启动 ID、plan.json 版本与时点、立即 swarm_wait 的调用/等待记录。RD-3 审计员活动不补启动链。 |
| [REQ-276](01_CONFLICT_RESOLUTION_AND_GAP_CLOSURE.md#hist-276) | RD-6 BP-01 研磨原委派的同回合启动，不借 RD-3 回执 | 用 RD-6 自己的模型发现回执、title/add 组员及独立 @meta-auditor 的启动 ID、同轮 plan.json 和立即 swarm_wait 的调用/等待记录核顺序；BP-01 样机/求解器不能补证。 |

**工程完结条件。** 288 行均可追溯，且所有要求实现的生产路径都通过相应正例和反例；需人判断的部分有真实回应，未定分支有明确裁决或保留未通过。研发样机通过、设计交付完成、独立审计通过、用户业务接受和发布是五件不同的事。没有后三项回执时不得代填。

**冷审定位对照（首版 → 本版行号）。** 1–29 → 1–29；30–69 → 49–88；70–79 → 100–109；80–81 → 128–129；82–94 → 132–144；95–96 → 148–149；97–132 → 152–187；133–140 → 190–197；141–150 → 200–209；151–162 → 212–223；163–170 → 234–241；171–182 → 244–255；183–211 → 258–286；212–213 → 317–318。冷审报告的 `02:n` 指首版；执行包链接使用稳定的 M0.A～M4.C 锚点。
