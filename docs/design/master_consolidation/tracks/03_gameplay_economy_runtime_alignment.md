# 玩法、经济与运行时对齐审计

> 审计日期 2026-12-11。对象是当前工作树，包括尚未提交的 WP-1～WP-5C。桌游报告的代码事实是 **17.2–17.3 集成前快照**，不能直接当成当前事实。RD 是隔离沙盒，不是生产主循环。本文为代码追踪与定向验证，不是发布或真人试玩验收。

## 结论与优先级

1. **P0｜晶萃可能重复兑换。** 已用真实检查点与真实经济函数、内存模拟存储复现，先存带 10 晶萃的检查点，注入 10 晶萃得 10 印记，再从旧检查点恢复并注入，账户累计得到 20 印记。注入提交账户后只扣内存中的随身晶萃，两个 UI 调用点没有同步原子更新检查点。`src/campaign/campaign_meta_economy.js:63`、`:74`、`:80`，`src/campaign/world_march_runtime.js:356`、`:375`、`:402`，`src/ui/workshop_hall_ui.js:2836`，`src/ui/settlement_town_controller.js:255`。需要按一笔交易同时核对已扣库存、账户入账、存档恢复与重试幂等，再做故障注入验证。
2. **P0｜B 类并非全部随 Alpha 缩放。** 实测 `AlphaNetworkFactor=0` 时，磁偏折为 0，但 `plinko_essence_clone` 仍复制 2 珠，`plinko_crit_overload` 仍给 2 点伤害和 1 SP。`src/plinko_fusion.js:658`、`:782`、`:838`、`:1067`。`campaign_meta_talents.js` 的有效值计算正确不代表消费者使用了有效值。应复核全部 15 项 B 类在 0%、19%、20%、100%、145% 的真实调用结果。
3. **P1｜25 项是注册表数量，不是 25 项都已落地。** 已追到实战的仅包括部分战斗、SP、物理熔炉项。遗物选项、初始风/剑钉、初始弹射/穿透权重、同化加成和五项概率偏置没有查到战役天赋值到对应消费者的实际接线。`src/campaign/campaign_meta_talents.js:10`、`:62`，`src/relic_choices.js:155`、`src/pinboard_stage_bonuses.js:32`。不得仅凭购买成功或表项存在宣布这些天赋有效。
4. **P1｜连续行军已经部分接入，但世界驱动的完整体验未被证明。** 战役开局、回合末、Boss/晶脉结果、检查点、地图/聚落 UI 均有真实入口。自动选路和每回合推进仍沿用现有战斗阶段，装备整备、全部物理设施、节点调谐与预警链并不完整。桌游报告原称“零接线”的结论已过期。
5. **P1｜双门禁判断有实现，但解锁证据比锁定设计窄。** 真死后按 `eraIndex >= 2` 推断认知门，载体门主要从已有印记余额或已购天赋反推。项目源码中未找到把 `cognitiveGateUnlocked`、`carrierGateUnlocked` 写成 true 的正式行动，野外节点调谐和首世遗迹觉醒不可据此宣称可达。`src/data/narrative_fragments.js:35`、`src/campaign/campaign_meta_economy.js:92`。

这些问题均为本次只读审计结果，未改代码。带行号的引用以当前工作树为准，并非已提交或已上线版本。

## 一、规则对齐矩阵

| 主题 | 桌游报告／锁定目标 | 当前主代码与未提交 WP | RD-4 | RD-6 | RD-7 | RD-8 | 判断 |
|---|---|---|---|---|---|---|---|
| 基本循环 | World-Sim First，连续行军代替战役固定波表，18 行一格 | 战役开局和每回合结束接入行军投影，世界事件回写和检查点已接入，标准局仍走旧回合。`src/game_system.js:1000`、`src/game_phase.js:2993`、`src/world_sim/campaign/constants.js:12` | 六列战斗模拟，自有配置和回合。`scratch/rd_pbr_pixel/rd4_true_combat/combat/combat_sim.js:14` | 采集盘独立模拟，不承担战役循环。`scratch/rd_pbr_pixel/rd6_gathering_plinko/app.js:4` | 自动滚动及 24 米遭遇，读取预生成走廊快照。`scratch/rd_pbr_pixel/rd7_terrain_pipeline/webgl_march_combat/march_combat_controller.js:19` | 行军、展开、战斗、收车状态机，22 米遭遇。`scratch/rd_pbr_pixel/rd8_unified_combat_slice/combat/march_combat_director.js:37` | RD 的行军距离不是 18 行世界格，展示闭环不能替代主代码世界时钟和存档。 |
| 弹珠及构筑 | 三发弹匣、弹药库、50 层、阶梯注入与阶位词条 | 九项普通属性 50 层，超出进溢层，10/20/35/50 解锁分阶。`src/combat/attribute_scaling.js:24`、`:49`、`:643` | 固定配方和样本数值 | 使用生产 `plinko_physics.js`，但盘面、收集槽与累计逻辑仍是沙盒自己的。`scratch/rd_pbr_pixel/rd6_gathering_plinko/sim/plinko_sim.js:4`、`:281` | 复用 RD-4 战斗 | 四个固定配方，自有敌人状态与伤害。`scratch/rd_pbr_pixel/rd8_unified_combat_slice/combat/unified_combat_sim.js:23`、`:97` | RD 复用部分几何/物理，不等于复用弹药库存、阶梯注入、专精或掉落合同。 |
| 飞剑／毒／散射／激光 | 巡回子剑、毒按斐波那契折伤且按伤害衰减、散射每层 20%、三特殊属性单层、激光折射随弹射 | 有生产实现及 17.1/17.2 相关定向测试，详见第二节 | 只证明所选固定配方、反弹与机关切片；未发现对生产整套属性模块的直接调用 | 盘面资产/投珠样本，不提供这些战斗闭环 | 导入 RD-4 模拟器 | 自有四类状态，每次命中状态 +2 并封顶 9。`scratch/rd_pbr_pixel/rd8_unified_combat_slice/combat/unified_combat_sim.js:1136` | 不能将 RD 的可见火冰雷毒效果当成生产的毒、子剑、散射或激光等价证明。 |
| 精炼与三工位 | 确定性专精词条，超凡珠由分馏/弹珠包出货，工位受实体设施约束 | 弹药库为主入口，战役圆桌按设施锁席；标准局保留旧券误导。`src/combat/ammo_vault.js:372`、`src/ui/workshop_hall_ui.js:2224` | 无生产精炼闭环 | 收集槽盘面、结果卡和演出，不是生产的 12 槽倍率熔炉或专精界面。`scratch/rd_pbr_pixel/rd6_gathering_plinko/engine/board_ssot.js:173` | 独立行军/战斗演出 | 自有战斗切片，未接生产三工位合同 | 保留三装置与精炼台各自的语义，RD-6 不能直接覆盖生产熔炉数值。 |
| 真死与局外经济 | 认知+载体双门禁、晶萃生前注入相位印记、未注入清零，70–150 年跨世 | 有独立战役账户、注入和跨世五步；存在重复兑换与部分门禁动作缺口。`src/campaign/campaign_meta_economy.js:11`、`:63`、`:139` | 独立试验状态 | 独立试验状态 | 无生产账户和跨世闭环证据 | 独立 HP、SP、药剂状态。`scratch/rd_pbr_pixel/rd8_unified_combat_slice/combat/unified_combat_sim.js:485` | 沙盒资源不得迁移成局外货币或改变主仓“屏障而非玩家血条”的规则。 |
| 网络与地形 | 活跃 Alpha 变化影响 B 类、地形与生态；Beta 不能复活 | `A_now/A_ref` 钳至 1.45，断脉进入休眠/退化，部分实战加成实时消费。`src/world_sim/campaign/alpha_network_telemetry.js:49`、`:62` | 三种本地机关模拟 | 无网络经济闭环 | 构建时由 World-Sim 生成 5 组快照，不等于实时世界。`scratch/rd_pbr_pixel/rd7_terrain_pipeline/webgl_march_combat/build_corridor_world_bundle.mjs:126`、`:172` | 消费走廊快照并自有 3 种机关/战斗状态 | 保留 RD 地貌和表现成果，实时读写仍必须走生产世界会话与退出合同。 |
| 原报告 P0/P1 | 修 R40、券、铁砧、炉谷底、保阶、数值墙 | R40 门禁已排除战役。铁砧安全态、炉回捞及保阶仅部分模式落地。旧血量墙不能直接外推到当前行军出生路径。`src/game_phase.js:3082`、`src/world_march/continuous_march_engine.js:100` | 局部沙盒验收 | 局部沙盒验收 | 局部沙盒验收 | 局部沙盒验收 | 四个沙盒的历史 PASS 都有各自范围，不是本次主仓集成或玩法等价 PASS。 |

## 二、逐项代码核查

### 2.1 飞剑巡回子剑

- `SonSword` 具有巡回、俯冲、恢复、回鞘状态，空场回鞘后可等敌再攻击，并有 420 帧安全上限。`src/entities.js:4142`、`:4180`、`:4414`、`:4697`。
- 生产召唤从 `combat_flyingSword_addSon` 创建实体，母剑碰撞也有联结子剑入口。`src/combat_system.js:3279`，`src/entities/projectile.js:248`、`:810`。不同召唤入口的数量保护有 60、80 等具体边界，不应概括成一个全局无限上限。
- 本轮 `validate_v171_patrol_sword_scaling_condense_specials.mjs` 31/31 通过，含 340/320 帧、母剑消失、空场和回鞘。它是 Node 模拟，不替代触屏/渲染实玩。

### 2.2 上限、递进注入、专属词条与共鸣退役

- `MAX_BULLET_ATTR_LAYERS=50`，普通属性为伤害、弹射、穿透、散射、连射、火、冰、雷、毒；`0→10/10→20/20→35/35→50` 每层成本 1/2/3/5，累计 150 原始有效注入点。`src/combat/attribute_scaling.js:24`、`:34`、`:49`、`:217`。
- `ATTR_TIER_PERKS` 在 10/20/35/50 分阶生效，战役专精前记录峰值供保阶。`src/combat/attribute_scaling.js:568`、`:659`、`:680`；标准局不保存战役峰值，刚跨门槛就专精仍可能扣层降阶。
- `ELEMENT_RESONANCE_DB` 为空且不可变，`activeElementResonances` 保留空状态兼容。`src/rune_config.js:546`、`:555`，`src/game_system.js:1187`。这是取消**符文属性共鸣**，不等于删去所有名称中含“共鸣”的其他系统。

### 2.3 精炼、超凡来源与工坊动线

- `applyRefinementToBullet` 代理确定性专精词条，优先扣溢层，不足再扣实际层，消费阈值/保底分别是 `10/4/4`、`20/8/8`、`35/14/14`、`50/20/20`。`src/combat/attribute_scaling.js:61`，`src/combat/ammo_refinement.js:1542`、`:1719`、`:1835`、`:2105`。
- 生产弹药库打开“精炼专精”，不是三主工位以外再送一次概率超凡淬火。旧 UI 分支和 `REFINEMENT` 旧文字仍在文件内，应按实际执行分支区分兼容代码和现役页面。`src/combat/ammo_vault.js:335`、`:372`、`:751`。
- 超凡珠经分馏和弹珠包产出，已拥有的旧 `_refine` 存档仍有消费路径，不应清除。`src/data/stage_shop_catalog.js:281`，`src/ui/gacha_ceremony.js:2424`；本轮 17.1 测试覆盖稀有包概率、编译产物和分馏抽取。
- 大厅 `buildWorkshopHallStations` 选择分馏研磨、中间熔炉/补胚、符文砧及可选行商。战役无库存时中席不点亮融合，具体设施可锁定席位，免费砧火按设施状态计算，行商可返回。`src/ui/workshop_hall_ui.js:2224`、`:2242`、`:2303`、`:2322`、`:2352`，`src/world_march/facility_workshop_bridge.js:77`，`src/ui_system.js:1547`。
- 标准局 R3 后仍发“100% 免费精炼超凡Ⅰ阶”券，而新专精不消费旧券。`src/game_system.js:3195`，`src/combat/ammo_vault.js:792`，`tests/validate_v171_patrol_sword_scaling_condense_specials.mjs:641`。战役已停发并使用单世冷压稳定剂，不能把战役修复算作标准局修复。`src/game_system.js:3199`，`src/world_march/facility_workshop_bridge.js:129`。

### 2.4 毒、散射、激光与特殊属性

- 毒每 5 层按 `[1,1,2,3,5,8,13,21,34,55]` 分段，50 层折成 715 毒伤本金。默认按当前本金每回合乘 0.75 并向下取整，减衰最多降到 5%。`src/combat/attribute_scaling.js:69`、`:520`、`:543`，命中入账见 `src/combat_system.js:6499`，回合结算见 `src/game_phase.js:2426`、`:2493`。
- 散射每 5 层多一颗满伤副弹，余数生成 20%–80% 的部分副弹。50 层实际最多 10 满副弹加 1 主弹，16 层为 3 满副弹加 1 个 20% 副弹与主弹，共 5 颗。不是“每层多一颗”，也不能用旧 16 颗上限截断收益。`src/combat/attribute_scaling.js:479`，`src/combat/projectile_recipe.js:62`，`src/spawn_system.js:2570`、`:2623`。
- `laser / overcharge / echo` 经生产配方归一为 0 或 1，溢出注入转换为伤害，伤害层自身仍受 50 上限。`src/combat/attribute_scaling.js:26`、`:152`、`:217`，`src/plinko_fusion.js:1143`。训练场有历史超层样本，不能据此推断正式掉落可超过一层。`src/systems.js:4071`。
- 激光折射消耗 `bounce` 而不是激光层数，仍受概率与剩余反弹数约束。`src/combat/collision.js:326`、`:523`。本轮 17.1 测试覆盖 bounce=0 和有 bounce 场景，17.2 覆盖真实散射出生与毒回合衰减。

### 2.5 双门禁、刻录与缩放

- 战役标识只由 `campaignMode/saveData.campaignMode` 判定。`src/campaign/campaign_meta_economy.js:17`。物理晶萃上限 40，野节点/受损塔/完好塔转换率 70%/85%/100%，外缘指定塔单次首刻限制 12。`src/campaign/campaign_meta_economy.js:11`、`:54`、`:63`。
- 主线真实产出已接 Boss 事件 `+15/+30`，但未发现“击破 reservoir 或清理晶源”自身直接发放晶萃的生产调用。`src/core.js:624`、`src/combat/crystal_terrain_system.js:495`。野节点注入是经济函数支持的通道，当前玩家 UI 查到的是工坊/聚落中继塔，并非已证明可在活跃野节点调谐。`src/ui/workshop_hall_ui.js:2843`、`src/ui/settlement_town_controller.js:255`。
- 载体门把已有印记或已购天赋当作历史刻录证据，故“仅调谐节点但未注入”的路径与锁定设计存在差别。认知门可读显式标记，但未找到首世遗迹觉醒的实际写入。测试会手工注入标记，见 `tests/validate_campaign_wp4_disclosure_narrative.mjs:42`。这不是证明玩家可自然触发。
- 年初 Alpha 基准与活跃格快照在 `src/world_sim/campaign/alpha_network_telemetry.js:15`、`:49`、`:62`；`A1=1`、`A2` 在 `<20%` 减半和零信号归零、`B` 乘 `0..1.45`，见 `src/campaign/campaign_meta_talents.js:39`。整数项 `Math.trunc` 造成低信号阶跃，需要以玩家可见收益校准。
- 部分已接的实时消费者包括基础伤害、火冰温度、SP 容量/首击回复、激光、连击和防线。`src/calc_utils.js:335`，`src/combat_system.js:6272`、`:6317`、`:8014`、`:8544`、`:8792`，`src/entities/enemy.js:51`。熔炉磁偏折和冷渣使用网络系数，但增殖/暴击实测未缩放，见首节 P0。
- 战役 `sys_settleRunElementRunes` 返回 0 入账，结算分支不走旧 100% 局末转换。`src/game_system.js:1395`、`src/ui/game_over.js:52`、`:73`。`CONFIG.gameplay.runShopEndOfRunFragmentSettle=1.0` 仍用于**标准局**，是刻意的模式兼容，不能作为战役仍结转的证据。`src/config.js:1473`。旧存档迁移和模式切换仍需单独验证，不能以常量存在断言泄漏。

### 2.6 行军、晶石、战斗与保存

- `src/world_sim/campaign/constants.js:4` 的世界为 60×60，`:12` 定义 18 行一格。`src/world_march/continuous_march_engine.js:453` 推进，`:554`～`:573` 在满 18 行时推进世界微时间片；`src/world_sim/crystal_layer.js:71` 使用休眠宽限后退化，战役默认 3 步、原模拟默认 0。`src/world_sim/campaign/island_canon_init.js:55`、`src/world_sim/params.js:237`。
- `src/campaign/world_march_runtime.js:93` 初始化，`:307` 逐回合投影，`:132`、`:150` 登记实际 Boss/晶脉事件，`:356`、`:380` 保存/恢复。`src/game_system.js:2798`、`src/game_phase.js:3062` 是实际调用点。战役 R40 不再误触标准胜利，战役胜利现要求回合大于 100 且 `boss_arche` 已击败。`src/game_phase.js:3084`、`:3101`。
- `src/ui/hud.js:97` 打开地图，`src/ui/world_map_controller.js:175` 可选已知路径，`:251` 可预览切脉，`:265` 接聚落/中继。未规划路线时主代码自动找路径。`src/campaign/world_march_runtime.js:43`、`:115`。因此“地图控制器存在”已有调用证据，但自然走完 100F、跨世后恢复和真实 UI 全链仍未由本轮证明。
- `momentumPrepBonus` 的模型列出重摇、余热、维修折扣、Fever、双工位、预瞄、SP。`src/world_march/continuous_march_engine.js:32`、`:117`。生产聚落 UI 目前只开放铁砧余热和 Fever，分别由 `src/ui/rune_anvil_ui.js:2441`、`src/plinko_fusion.js:195` 消费。`src/ui/settlement_town_controller.js:13`。未找到双工位、免费重摇、维修折扣、预瞄段和奖励 SP 的对应完整玩家可达消费链，不能把纯函数返回值当落地。
- `carrier_cut_preview` 和低信号 ECA 规则已定义，地图可显式显示预览，但未发现生产入口调用 `ecaEmit(..., 'carrier_cut_preview', ...)`。`src/campaign/eca_companion.js:296`，`src/ui/world_map_controller.js:251`。地图预测存在不等于战斗命中前自动提示已接线。

## 三、旧快照冲突和待校准风险

| 项目 | 当前证据与建议 |
|---|---|
| R40 误胜 | 原报告 `scratch/tabletop_playthrough_polish_20261210.md:471` 是旧快照。当前 `!march` 排除战役，定向代码合同已过，完整自然 R1→R100 未跑。 |
| 旧券 | 战役已隔离，标准局仍展示不能兑换的承诺。按模式分别处理，不能直接删标准局兼容门禁。 |
| 炉的首次 Fever | 原报告锁定蓝图 `scratch/tabletop_playthrough_polish_20261210.md:750` 写首次 6、第二次 8、以后 10。当前 `resolvePlinkoFeverThreshold` 只见首次 6、之后 10，未看到第二次 8。`src/plinko_fusion.js:64`、`:86`。这是规则差异，不因 WP-3 测试通过自动消失。 |
| B 类断网 | 上文独立内存探针得到 `factor=0, magnet=0, cloned=2, critBonusDamage=2, critBonusSp=1`。应补真实熔炉产物/积分和所有 B 类消费者的零信号回归。 |
| 世界行为和资料 | 开局 Boss 事件产生晶萃不等于矿源产出已实现，真死/注入交易需要模拟刷新、失败、重放。不存在写入证据的遗迹觉醒、调谐动作保持未接线结论。 |
| 数值曲线 | 原报告 R40 最高 `11.986×`、20F 14–24 层、熔炉约 77% 落零是旧模型/纸面假设。当前战役行军出生采用 `calcCampaignRoundBaseEnemyHp × 圈层倍率`，旧 `hpKnots` 仍在 `src/config.js:1263`，旧刷怪消费在 `src/spawn_system.js:1176`，行军创建时也可能调用 Boss 工厂后改写血量。应按新调用链重新模拟，不直接宣布旧墙仍存在或已消失。 |
| 局内推进与战后压力 | `src/core.js:624` 仍在 Boss 死后写 `postBossMultiplier=1.3`，但旧普通刷怪和新行军的实际消费者不同。应测活敌血量与敌方行为，不能只看该状态字段。 |
| 设施经济 | 局外印记与局内碎片分账已存在，设施维修、挖掘、升级、建造及双工位的全部价格和消耗尚不能由辅助函数或展示文案单独证明。应逐设施按状态做端到端账本。 |
| 特效与无击退 | 爆炸函数名含 knockback，但生产实现声明仅改视觉偏移。`src/combat_system.js:7522`、`src/entities/enemy.js:1532`。不应只按名称认定发生格位击退，其他战斗分支仍需实机取证。 |
| RD-8 对照 | RD-8 报告自述沙盒 PASS，`scratch/rd_pbr_pixel/rd8_unified_combat_slice/ACCEPTANCE_RD8.md:3`。其玩家 `playerHp=100` 和固定四配方是独立演示规则，不能不经设计裁决并入无血条的生产版。 |

## 四、本轮已执行验证与证据上限

- `node tests/validate_campaign_wp1_world_sim.mjs` 至 `wp5c_ui_controllers.mjs` 共 7 个，全部退出码 0。WP-5A 使用内存 localStorage/假 DOM，WP-5B 为定向消费者测试，WP-5C 本次未带 `--browser`，没有执行其可选浏览器段。`tests/validate_campaign_wp5c_ui_controllers.mjs:228`。
- `validate_v171_patrol_sword_scaling_condense_specials.mjs` 31/31、`validate_v172_cap50_perks_affix_fibvenom_scatter20.mjs` 33/33，均退出 0。
- `validate_world_march_phase1.mjs` 15/15、`phase2_3.mjs` 8/8、`phase4.mjs` 5/5，以及 `validate_world_sim.mjs` 121/121，均退出 0。
- 两个额外只读 Node 探针分别复现网络为零时熔炉收益未归零，以及旧检查点重复兑换。均使用内存对象与模拟存储，没有读写用户存档。
- 未运行浏览器/真实 GPU、全量 T1、真实玩家全流程或跨设备恢复。报告内既有 RD 验收为历史材料，本轮没有复跑。`tests/README.md:20` 的全部验证器与 T3 不能由这些定向结果替代。
