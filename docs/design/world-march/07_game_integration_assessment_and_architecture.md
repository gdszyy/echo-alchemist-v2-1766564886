# 《Echo Alchemist（回响炼金师）》世界模拟基座接入正式游戏评估与联动架构蓝图

> **文档编号**：`07_game_integration_assessment_and_architecture.md`  
> **编写日期**：2026-12-09  
> **定位**：评估当前已落地且通过自动化验收的纯数据世界模拟基座（`src/world_sim/campaign/` + `src/world_march/`）距离正式接入可玩游戏主体（`src/`）的成熟度、上下行接口契约、尚缺衔接层与分阶段落地排期。

---

## §1 世界基座当前成熟度总评

目前世界模拟与空间行军基座已完成 **纯数据零 DOM 闭环**，并在 `tools/world_march_lab/` 实验台通过了实时可视化与 12 项逻辑自检：

| 能力域 | 源码路径 | 当前状态 | 关键指标 / 已验证能力 |
|---|---|---|---|
| **60×60 孤岛与物理稳态** | `src/world_sim/campaign/island_canon_init.js` | **就绪** | 60×60 km（2,377 陆地格）、48 座原厂定额全对齐 5 圈层、7 深锚吸能井 0 位移、5 组非对称地貌 + 40°C+ 立体温差与风场雷暴 |
| **百分比晶石采掘 & Alpha 掺杂** | `src/world_sim/campaign/crystal_mining.js` | **就绪** | 严格 `civ >= 0.45` 才可转化 Beta 文明；邻接 Alpha 随采掘空隙渗入反噬并可击穿转 ALPHA；零网格污染侧边账本 |
| **4 阶段百年跨世简化求解** | `src/world_sim/campaign/cross_era_drift.js` | **就绪** | 6 大连贯微板块 + 20 步快松弛 + 村/镇/城邦分层迁徙折损/朝代更替 + 生态承载上限（70–150 年单次 ~110–210ms） |
| **游商小队 & 考古挖掘队** | `fog_clues_legend.js`、`knowledge_and_legends.js` | **就绪** | 同圈层 Dijkstra 真实寻路（未开秘道绝不跨 Alpha）、交战/辐射减员；挖掘队出土 `buried` 设施并复燃 `dead_text` |
| **传奇四态 & 5 域常识传承** | `src/world_sim/campaign/knowledge_and_legends.js` | **就绪** | 善意/恶意效价隔离、`hostilityToTuningKey` 实时映射；`unknown / folklore / empirical / codified` 百年传承与禁忌谚语结晶 |
| **12 项合理性质检 & 编年史** | `src/world_sim/campaign/causal_chronicle.js` | **就绪** | `A1..A12` 全量自动核验（零重名、零同世悖论、零纯 Alpha 误标）、带 `[EVT-xxx ← EVT-yyy]` 溯源标签的故事化纪年书 |
| **连续行军 & 0-1 BFS 防死锁** | `src/world_march/*.js` | **就绪** | `1 格 = 18 行` 清屏 3–4 回跨格、贴脸安全锁、左右侧翼 3 步防卡死、7×10 元素软抗性（`>=0.65x`）与 4 种零位移替代控制 |

---

## §2 与现有正式游戏 `src/` 模块的联动矩阵

基座已具备数据产出能力，接入正式游戏时需与以下 **6 组现有 `src/` 核心模块**建立双向联动：

| 正式游戏 `src/` 模块 | 基座需向上提供的数据（Out） | 游戏模块需向下回传的事件（In） | 接入方式与注意边界 |
|---|---|---|---|
| **局内主控与存档**<br>`src/game_system.js` (`RUN_SAVE_POINTS`, `sys_saveData`)、`src/game_phase.js` | `session` 完整只读快照、`spawnCoord`、开局携带的 `runEquippedFacilities`（钉板/冷炉）、`metaUnlockedBlueprints` | 随时暂存（Suspend-Save）；战死时触发 `handlePlayerDeathAndReincarnate(session)` 写入真死跨世 | **不改动 `standard_20f` 日程**；仅当 `campaignMode === 'world_march'` 时接管大地图推进与死亡跨世 |
| **连续战斗与刷怪**<br>`src/combat_system.js`、`src/spawn_system.js`、`src/combat/crystal_terrain_system.js`、`src/combat/damage_calc.js` | `buildEnterCellContract(session, gx, gy)`（含 9 类微地形权重、气候/雷暴、7 元素敌池、Boss/精英在场、音叉噪声招怪加成）、`ContinuousMarchEngine` 每回合推进与侧翼坐标 | 回合结束下发 `ExitCellContract`（推进总行数、`cellsTraversed`、击杀 `slainBossIds`、物理开洞/封洞） | 把 `ContinuousMarchEngine` 的行推进量映射为 `combat_system` 战场网格滚动与 `spawn_system` 侧翼刷怪 |
| **工坊、养成与商店**<br>`src/ui/workshop_hall_ui.js`、`src/meta_upgrades.js`、`src/ui/run_shop.js` | `runEquippedFacilities`、`metaUnlockedBlueprints`、聚落繁荣度与 `beta_refining_craft` 认知等级（影响商店补给/精炼价格） | 玩家在工坊升级设施后调用 `upgradeFacility`（永久标记 `player_upgraded`）；击败外围精英后调用 `buildOrAssembleFacility` | 严守 48 座原厂定额不增减，自建工坊一律落入 `player_legacy` |
| **NPC、同伴与对话**<br>`src/campaign/eca_companion.js`、`src/ui/npc_portrait_renderer.js`、`src/data/narrative_fragments.js`、`src/ui/truth_book_formatter.js` | `settlement.hostilityToTuningKey`、聚落 `knowledge`（各域民俗谚语 `proverb`）、`legends`、`lastEraChronicle` 与回音 Lira 前世罗盘向量 | 对话选择/考证触发 `advanceSiteRevealState(..., 'identified')`、守城救援成功调用 `recordBenevolentLegend(..., { unlocksGolemShielding: true })` | 若 `hostilityToTuningKey >= 60`，Beta 城邦触发拒门/敌视；`golem_shielding_lore` 仅在路线①解锁后才对玩家与城邦工匠开放 |
| **17 Boss 调度与图鉴**<br>`src/utils/boss_schedule_utils.js`、`src/data/boss_sprite_assets.js` | `bossDirector.placements` 实时空间坐标与 `active` 态、`boss_hijacked_golem` 串频劫持开关 | 击杀 Boss 回传 `recordBossSlain(session, bossId)`；带协防魔石人出战时传入实时屏蔽阈值参数 | 彻底取代旧固定回合表，保持 `ring_beta` 零火器远程敌人池 |

---

## §3 距离完整可玩尚缺的 5 块工程衔接层（Phase 4–6 待建清单）

1. **`WorldSaveSerializer`（存档持久化适配器）**
   - 现状：基座全在内存中，`crystalDeposits` / `fogGrid` / `tuningKeyNoiseField` 为 `Map` / 二维数组。
   - 待建：编写无损 `serializeCampaignSession` / `deserializeCampaignSession`（兼容 `localStorage` 与 `IndexedDB`），对接 `src/game_system.js` 的 `RUN_SAVE_POINTS`。
2. **`WorldMapController`（正式版大地图选点与导航 UI）**
   - 现状：仅在 `tools/world_march_lab/` 有调试画布。
   - 待建：正式版玩家大地图交互层，接入 `applyPassiveResonance`、`triggerActiveTuningKeyScan`（显式提示招怪风险）、`computeSensoryClues` 6 通道端倪雷达与 `ring_coast` 随时切入按钮。
3. **`SettlementTownController`（独立城镇后勤页面）**
   - 现状：行军引擎在遇到 `settlement_town` 时已能正确硬刹车切出模式，但尚无正式城镇 UI。
   - 待建：吃/住/修/协防后勤弹窗与守城战切换；根据 `hostilityToTuningKey` 决定热情接待 / 涨价盘查 / 直接敌对开战。
4. **`CombatMarchAdapter`（战斗棋盘与 0-1 BFS 物理融合层）**
   - 待建：将 `terrain_chunk_generator.js` 生成的 6×8 微地形映射为 `src/combat/crystal_terrain_system.js` 可绘制的障碍物与元素共振格，将 `enemy_element_mechanics.js` 的 7×10 软抗性写入 `damage_calc.js`。
5. **`CrossEraCutsceneUI`（70–150 年跨世过场与回音档案界面）**
   - 待建：死亡后展示 `stepCrossEraEvolution` 产出的 `buildEraStoryDigest` 纪年书、迁徙轨迹回放与回音（Lira）的“前世重型工坊坐标罗盘”。

---

## §4 推荐落地顺序与并行门禁

1. **前置门禁**：待仓库内并行 `v168/v170` UI/战斗分支合入主干、且核心 `src/` 冻结窗口确认后再接入。
2. **Phase 4（存档 + 战斗桥接）**：落地 `WorldSaveSerializer` + `CombatMarchAdapter`，跑通“大地图选格 → 进入 6×9 连续行军 → 击杀/清屏跨格 → 推进微时间片”主循环，并确认 `standard_20f` 回归测试 100% 通过。
3. **Phase 5（城镇后勤 + 传说/常识交互）**：落地 `SettlementTownController`，接通 `hostilityToTuningKey`、挖掘队遗迹揭名与路线①②③无弹窗涌现。
4. **Phase 6（正式版大地图 + 跨世过场与全端验收）**：落地 `WorldMapController` 与 `CrossEraCutsceneUI`，完成真死跨世→24 岁重生→凭罗盘找回前世升级工坊的全流程端到端通关验收。
