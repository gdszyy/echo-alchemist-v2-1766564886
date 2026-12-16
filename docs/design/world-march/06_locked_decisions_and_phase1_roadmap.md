# 《Echo Alchemist（回响炼金师）》终审锁定决策与 Phase 1 工程实施蓝图

## §0 文档地位与边界声明
- **文档地位**：2026-12-08 由发起人拍板确认（“按照推荐处理”）的**设计收口与工程启动门禁文档**。
- **工作边界**：本文档为纯设计定稿与实施蓝图，**未修改**任何 `src/`、`tests/`、`index.html`、`sw.js` 或 `d:\aibet` 文件；严格保持仓内并行 `v168` 工作流改动原封不动。
- **独立项目隔离**：严守《Echo Alchemist》本项目正典（晶冕纪 / 永恒时代 / 晚复种时代），不混入任何外部姊妹知识库专名。

---

## §1 唯一现行设计基线总索引

| 类别 | 文档路径 | 地位与用途 |
|---|---|---|
| **世界观核心正典** | `docs/world_lore_canon.md`、`docs/world_sim_alpha_role_design.md`、`docs/world_sim_crystal_stability_research.md` | 不可推翻的一级正典真相源 |
| **战役与世界生态基线** | `docs/design/campaign/04_crystal_physics_and_island_canon.md`<br>`docs/design/campaign/05_dynamic_world_sim_and_legend_ecology.md`<br>`docs/design/campaign/06_ring_progression_bosses_and_emergent_campaign.md`<br>`docs/design/campaign/07_opus_heterogeneous_acceptance_report.md` | 晶石物理、50×50 母图、48 座守恒、动态生态、传说系统、17 Boss 空间生态与三世过场唯一事实源（Round 6 `PASS`） |
| **空间行军与战斗基线** | `docs/design/world-march/00_system_experts_charter_and_ac.md`<br>`docs/design/world-march/01_world_sim_fog_and_boss_ecology.md`<br>`docs/design/world-march/02_continuous_march_and_multidir_combat.md`<br>`docs/design/world-march/03_enemy_attributes_mechanics_and_knockback_eval.md`<br>`docs/design/world-march/04_march_battlefield_terrain_and_scene_craft.md`<br>`docs/design/world-march/05_opus_acceptance_report_v2.md` | `WorldCellRecord`、四级迷雾、连续行军与侧翼切入、7 元素机制怪、推位移 `不做` 裁决、9 类 `BattleTileType` 与 0-1 BFS 防死锁（Round 3 `PASS`） |
| **收口决策与工程门禁** | `docs/design/world-march/06_locked_decisions_and_phase1_roadmap.md`（本文件） | 四项拍板决策锁定与 Phase 1 纯数据切片实施蓝图 |
| **历史快照 / 过程稿** | `docs/design/campaign/01_overall_story_arc_and_npcs.md`<br>`docs/design/campaign/02_100f_level_design_and_campaign.md`<br>`docs/design/world-march/05_opus_acceptance_report.md` | 已加注 Superseded 横幅或已归档的早期/中间版本，**禁止直接作为研发依据** |

---

## §2 四项拍板决策锁定清单

### 1. 旧稿处置（已落地）
- 保留 `campaign/01_*`、`02_*` 为历史快照并在顶部加注「历史快照声明 · Superseded Snapshot（2026-12-08）」，明确废止 R3–R5 全开、固定回合 `[10..100]` Boss 排期与旧 NPC 顺序；唯一开发基线指向 `campaign/04..06` + `world-march/01..04` + 本文件。

### 2. 解锁与遇敌节奏统一（已落地）
- `campaign/06_*` 顶部声明、§1.1、§3.2、§5.3、§5.4 已全面升级为**空间圈层 / 区域地标 / `WorldCellRecord` 生态位驱动**（废除 `merchantPreBossRound = bossNodeRound - 2` 等固定回合绑定）；原 `R6..R100` 仅保留作**参考战力深度与 Ver 15.1 数值缩放基准**；`standard_20f` 保持源码确定性日程（R5/10/15/20）100% 零破坏。

### 3. 终局失语与长局死亡/存档铁律
- **终局永久失语**：死守初代一号胚体声带闭锁硬设定。面对 `boss_arche` 清晰嗓音的嘲讽与控制台三槽抉择，主角全程无声行动；在结局 C 中由觉醒独立人格的「回音（Lira）」代读新纪元首行观测日志。
- **真死跨世 + 中途暂存（Suspend-Save），不设死后复活检查点**：
  - 允许玩家随时中途退出并保存现场续玩（Suspend-Save）；
  - 一旦战死则**强制触发 70–150 年跨世演进**（地幔板块滑移、设施状态流转、聚落迁徙、传说衰减），绝不设“死后原地读档复活”；
  - 通过三重机制消除长局挫败感：① `metaUnlockedBlueprints` 二次解锁取消首次剧情卡点（可收集素材现场自建）；② 清屏 `4~8` 行高速赶路；③ 圆心 `(25,25)` + 6 座深锚地幔井罗盘指引，回溯考古前世升级过的重型工坊。

### 4. 第一条工程切片与仓库隔离原则
- 锁定 **Phase 1：底层世界模拟扩展（纯数据层，挂载于 `src/world_sim/campaign/`）** 为第一条工程切片。
- **并行仓库隔离硬红线**：当前工作区存在并行 `v168` diegetic/hitstop 工作流的 12 个已修改文件及 1 个新增测试文件（`index.html`、`sw.js`、`src/audio.js`、`src/combat_system.js`、`src/config.js`、`src/core.js`、`src/game_phase.js`、`src/game_system.js`、`src/render_system.js`、`src/spawn_system.js`、`src/ui/workshop_hall_ui.js`、`tests/validate_v167_pack_gacha_pierce_grafts_rune_ui.mjs`、`tests/validate_v168_p0_diegetic_hitstop_cannon.mjs`）。**严禁修改、回退或干扰上述文件**；Phase 1 编码须待并行分支合入或发起人明确下达开工编码指令后再启动。

---

## §3 Phase 1 第一条工程切片实施蓝图（对接现有 `src/world_sim/`）

### 3.1 现有基线核实
- `src/world_sim/` 下现有 15 个纯数据文件（核心为 `engine.js` 的 `SimulationEngine` 与 `cell.js` 的 `createCell` / `CELL_TYPE`）当前 `git status` 为 **0 改动**，0 DOM/Canvas 依赖，与并行 `v168` 完全物理隔离。
- 新建模块统一置于 **`src/world_sim/campaign/`**，采用与主引擎一致的「组合 / 只读适配」模式，不篡改现有 15 个文件的核心模拟循环。

### 3.2 待建模块与纯 Node 回归清单

| 序号 | 目标文件路径 | 核心职责与不变量 |
|---:|---|---|
| 1 | `src/world_sim/campaign/island_canon_init.js` | 构建 50×50 第 0 年岛屿母图 5 圈层 `ringId` 拓扑（`ring_outer / ring_alpha / ring_beta / ring_core / ring_coast`）、初始化 **48 座原厂定额设施守恒账本**与 6 座深锚地幔井坐标。 |
| 2 | `src/world_sim/campaign/cross_era_drift.js` | 实现死亡后 **70–150 年加速地幔热对流** 5×5 拼图板块有界滑移（`‖ΔP‖∞ ≤ 1`）、三维正交设施状态流转（永不覆写 `player_upgraded`、先天遗址不刷升级版），以及开局 `spawnCoord` 避让与 P1/P2 配发闭合（恒定 1 可用基础钉板 + 1 熄灭冷炉）。 |
| 3 | `src/world_sim/campaign/cell_adapter.js` | 提供 `Cell` → `WorldCellRecord` 只读投影适配器（对齐 `world-march/01` §1.1 全字段），并导出 `EnterCellContract` / `ExitCellContract` 边界契约结构。 |
| 4 | `src/world_sim/campaign/boss_ecology.js` | 注册并调度全部 **17 位 `boss_*`** 的环境偏好区间、迁徙倾向权重与当世击杀锁定（`slainBossHistory`），支持 `world_sim` 跨格时同步生态位置。 |
| 5 | `src/world_sim/campaign/fog_clues_legend.js` | 实现四级战争迷雾状态机（`unexplored / sensed_clue / scouted / visited`）、音叉主动扫描招怪代价、6 通道感官端倪、活体口述/死文本/擦除三态传说，以及 `activeSettlementCount >= 2` 跨城商队判定。 |
| 6 | `tests/validate_world_march_phase1.mjs` | 纯 Node 自动化验收脚本：校验 50×50 初始化、微时间片步进、跨世滑移 48 座定额守恒、先天不刷升级版、17 Boss 100% 落位、二次解锁 `metaUnlockedBlueprints` 不变量与 `standard_20f` 零回归。 |

### 3.3 后续接续门禁（Phase 1 → Phase 2 → Phase 3）
- **Phase 1 编码验收门禁**：所有新模块 0 DOM/Canvas 依赖、0 触碰并行 `v168` 文件、`tests/validate_world_march_phase1.mjs` 100% 通过。
- **Phase 2（连续行军战斗引擎）**：Phase 1 通过且 `src/` 并行冲突解除后启动，落地 `1 格 = 1 km × 1 km = 18 行`、`< 3` 行补 1~2 行、清屏赶 `4~6` 行（需 3–4 回跨 1 格）、左右侧翼 `col=0/5, row∈[1,4]` 入场与城镇切换。
- **Phase 3（机制怪与微地形）**：落地 7 元素 `0.65x` 软抗性机制怪（内环 100% 零枪械）、9 类 `BattleTileType` 与 `carveShortestPath01BFS` 防死锁区块生成器。

### 3.4 2026-12-08 夜间四项稳态与尺度重校准（已实装）
1. **真底向上涌现机制**：废除控制台假涌现触发；底层从 `engine.grid` 真实 `BIO(speciesId=0)` 连通分量同步聚落，新增物理破壁/封洞（`openAlphaBreach`/`sealAlphaBreach`）、真实逐格行走商队实体（`caravans[]`）与 `observeEmergentWorldEvents` 自动目击/城毁观察器。
2. **晶石开局稳态**：引入 `CAMPAIGN_STEADY_STATE_PARAMS` + 中环断裂源带预热，保证开局与 200+ 步后仍维持活跃 Alpha 环带（`>=120` 格），绝不很快全员 Beta。
3. **多点人类 + 自适应生物生态**：开局同时落点 3–4 处人类聚落与 5 支按当地温度自适应的非人生物物种；每 35 微时间片在占比 `<18%` 时投放适应性新物种，保证 `>=2` 个兴旺非人物种与多样性的同时绝不堆满地图。
4. **1 km × 1 km 尺度与 1~2 km/百年地质蠕移**：`50×50 km` 孤岛（陆地 ~1,537 km²）每格对应 `ROWS_PER_WORLD_CELL = 18` 行，清屏赶路（4~6 行/回）需 3–4 回跨 1 格；跨世地质演进收敛为连续 25 步地幔起伏 + `<= 2 km/百年` 有界浅表蠕移。
