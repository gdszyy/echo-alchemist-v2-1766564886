# 《Echo Alchemist（回响炼金师）》「空间连续行军 × 生态寻 Boss × 机制怪 × 地形场景」专项 Round 2 独立终审验收报告

**VERDICT: FAIL**

---

## 0. 验收元信息、换型授权与轮次溯源、独立性声明

| 元信息项 | 实证记录 |
|---|---|
| **Round 2 终审判定** | **`VERDICT: FAIL`**（AC-1 ~ AC-8 中 **7/8 PASS，1/8 FAIL**：**AC-7 未通过**，AC-1/2/3/4/5/6/8 均已通过） |
| **任务唯一事实源（SSOT）** | [00_system_experts_charter_and_ac.md](file:///D:/_project/echo-alchemist-v2-1766564886/docs/design/world-march/00_system_experts_charter_and_ac.md) |
| **继承正典（只读对照）** | [04_crystal_physics_and_island_canon.md](file:///D:/_project/echo-alchemist-v2-1766564886/docs/design/campaign/04_crystal_physics_and_island_canon.md)、[05_dynamic_world_sim_and_legend_ecology.md](file:///D:/_project/echo-alchemist-v2-1766564886/docs/design/campaign/05_dynamic_world_sim_and_legend_ecology.md)、[06_ring_progression_bosses_and_emergent_campaign.md](file:///D:/_project/echo-alchemist-v2-1766564886/docs/design/campaign/06_ring_progression_bosses_and_emergent_campaign.md) |
| **Round 2 复验对象** | [01_world_sim_fog_and_boss_ecology.md](file:///D:/_project/echo-alchemist-v2-1766564886/docs/design/world-march/01_world_sim_fog_and_boss_ecology.md)、[02_continuous_march_and_multidir_combat.md](file:///D:/_project/echo-alchemist-v2-1766564886/docs/design/world-march/02_continuous_march_and_multidir_combat.md)、[03_enemy_attributes_mechanics_and_knockback_eval.md](file:///D:/_project/echo-alchemist-v2-1766564886/docs/design/world-march/03_enemy_attributes_mechanics_and_knockback_eval.md)、[04_march_battlefield_terrain_and_scene_craft.md](file:///D:/_project/echo-alchemist-v2-1766564886/docs/design/world-march/04_march_battlefield_terrain_and_scene_craft.md) |
| **Round 2 独立复验官与模型** | 全新独立 Swarm **`@verifier-r2`** · **`Gemini 4 Hydrogen High`（`gemini-4-hydrogen-high`）** |
| **本专项 Swarm 成员与模型基线** | 主控 `coordinator` = `gemini-pro-orchestrator-neon`；4 名写者（`world-map-expert` / `march-combat-expert` / `enemy-mechanics-expert` / `scene-terrain-expert`）= `gemini-4-hydrogen-medium`；Round 1 验收 `verifier` & Round 2 全新独立复验 `verifier-r2` = `gemini-4-hydrogen-high`。全过程**零 DeepSeek、零 Claude Sonnet 5.5 参与**。 |
| **独立性声明** | 本复验官（`@verifier-r2`）**100% 未参与** `01`~`04` 任何文档的编写、整改或 Round 1 审计，不共享任何写者或 Round 1 验收官上下文；严格采用敌对审计（Adversarial Audit）、零放水、逐行精读与只读脚本实测取证；除覆写本报告 `05_opus_acceptance_report.md` 外，**零修改** `01`~`04`、`src/`、`tests/`、`docs/design/campaign/01..07_*.md` 或 `d:\aibet` 任何文件。 |

> **【换型授权与轮次溯源（如实备案）】**  
> 1. 原定独立验收模型 `claude-opus-5-5-high` 上游服务于 `2026-12-08` 连续 3 次在创建后 2–3 秒内空响应中断（会话 ID：`50422a5f-b0ad-4dcd-80f6-bd56b1709578`、`862ca46d-211d-4faa-a19d-fcc9a85abca1`、`12141e4f-cc1d-4a0b-96d5-bb62d9b5803c`），且 `ConversationService/CreateConversation` 接口拒绝独立创建 `gemini-4-hydrogen-high` 会话。  
> 2. 发起人于 **`2026-12-08 19:46` 正式授权方案 A**：由零参与编写的独立 Swarm `@verifier`（`gemini-4-hydrogen-high`）执行敌对终审；若 Round 1 判 `FAIL` 整改后，须**新开全新独立复验官（同样 `gemini-4-hydrogen-high`、零参与编写）**复验直至 `VERDICT: PASS`。全过程零 DeepSeek、零 Claude Sonnet 5.5 参与。  
> 3. **Round 1 → Round 2 演进记录**：Round 1（`@verifier`）判 `VERDICT: FAIL`（6/8 PASS，AC-7 与 AC-8 未通过），开出 3 项阻塞缺陷（`D-WM-01`、`D-WM-02`、`D-WM-03`）与 3 项协同优化。4 位专家于 `19:58–19:59` 完成整改后，本全新独立复验官 `@verifier-r2` 执行全量 Round 2 敌对复验：**`D-WM-01`、`D-WM-03` 与全部 3 项协同优化已彻底闭环，但 `D-WM-02` 在引入 `2×2 npc_camp_shelter` 边界实测下仍存在 4 处可复现算法漏洞（触发 6.28% 失败率与潜在 JS 死循环）**，故 Round 2 依法维持 **`VERDICT: FAIL`**。

---

## 1. Round 1 → Round 2 缺陷与协同优化核销总表

| 编号 | 类别 | 责任专家与目标位置 | Round 2 实证核查结果 | 核销状态 |
|---|---|---|---|---|
| **D-WM-01** | 阻塞缺陷 | `@march-combat-expert` (`02_*` §0.1 L49–101) | `fogState` 已精确对齐 `'unexplored' \| 'sensed_clue' \| 'scouted' \| 'visited'`（L49）；`crystal.cellType` 已补全 `'BIO'`（L51）；`site.ruinRevealState`、`ruinStratum: 0 \| 1 \| 2 \| 3 \| 4` 与 `ecology.factionId` 非空枚举 100% 字面一致 `01_*` §1.1；未发现残留 `'rumored'`/`'identified'` 混入 `FogState`。 | **已关闭 (CLOSED)** |
| **D-WM-02** | 阻塞缺陷 | `@scene-terrain-expert` (`04_*` §2.3 L166–341) | 虽已修复无 `npc_camp_shelter` 场景与反例 A/B，但**敌对实测发现含有 `2×2 npc_camp_shelter` 时仍存在 4 处实质算法缺陷**：① Step 4a `else` 分支遗漏 `isPassable(chunk[r+1][c])` 且未检验同行地标阻断，导致 `currCols` 为空与 `-Infinity` 死循环；② Step 4b `row = 7` 无法绕过 `npc_camp_shelter` 扩充至 `>= 2` 出口；③ Step 5 孤立起点仅尝试同行直线桥接，遇 `2×2` 营地阻隔无法绕行导致 `0` 出口死锁（5,000 次随机带营地测试失败 314 次）。 | **未关闭 / 重开为 D-WM-02-R2 (OPEN)** |
| **D-WM-03** | 阻塞缺陷 | `@world-map-expert` (`01_*` §0 L43, §1.1 L62, §1.3 L167/181) | 全文 `BattlefieldMicroTerrain` 检索 **0 命中**，已全部统一为 `BattleTileType`（L43, L62, L181）；L167 已修正为 `ExitCellContract({ exitReason: 'arrived_settlement' })`，与 L192 `exitReason` 完全一致，全文无残留 `reason:` 笔误。 | **已关闭 (CLOSED)** |
| **协同优化 #1** | 协同优化 | `@march-combat-expert` (`02_*` §0.2 L107, §1.1 L119–120) | 全文 `tryApplyGridDisplacementHook` 检索 **0 命中**；§0.2.3 正式声明服从 `03_*` `不做` 裁决并直接落地 `Stagger / Halt`（含 2 回合惯性稳态，结算于 `PHASE_ENEMY_AND_ENV_ACT` 前）、`±4px` + `Tile Shockwave`、`wind` 声子气旋场 30% 溅射、`Armor Shatter` 4 项零位移机制。 | **已关闭 (CLOSED)** |
| **协同优化 #2** | 协同优化 | `@enemy-mechanics-expert` (`03_*` L139) | `outer_slag_crawler` 已明确补充运行期护栏：“若当前行 `passableColsCount <= 2`，或生成阻挡渣块后将切断从 `row = 0` 到 `row = 7` 的 4-邻接纵向连通，则该渣块自动降级为不阻挡通行的低伤害灼热地面贴花（仅保留 `1` 击碎晶体掉落）”。 | **已关闭 (CLOSED)** |
| **协同优化 #3** | 协同优化 | `@scene-terrain-expert` (`04_*` L163) | `flankRows` JSDoc 注释已明确标注 `row 为区块局部行索引 0..7，对应进入可视区 row ∈ [1, 4] 的切片行`。 | **已关闭 (CLOSED)** |

---

## 2. AC-1 ~ AC-8 汇总判定表

| 验收项 | Round 1 | Round 2 判定 | 核心举证摘要 |
|---|---|---|---|
| **AC-1（硬边界与配额合规）** | PASS | **PASS** | `git diff --name-only` 为空；`git status --short` 仅 `docs/design/world-march/` 具 `19:56–19:59` 新时间戳，其余未跟踪文件均早于专项；`01`~`04` 零姊妹库禁词、零“黄金时代”正文误用、零 DeepSeek/Sonnet 痕迹。 |
| **AC-2（空间移动取代固定回合 Boss）** | PASS | **PASS** | `01` §2 与 `02` §1.1 彻底废除 `campaign_100f` 固定回合出 Boss（保留 `standard_20f` 单测隔离）；`WorldCellRecord` 驱动、城镇/野外切换契约、`Phase 1→2→3` 顺序完整；`D-WM-03` `exitReason` 笔误已清零。 |
| **AC-3（战争迷雾 × 环境端倪 × 17 位 Boss 生态）** | PASS | **PASS** | `01` §4 100% 精准覆盖全部 17 个 `boss_*` ID 与偏好区间；§3 四级迷雾（`unexplored/sensed_clue/scouted/visited`）、音叉主被动博弈与 6 通道端倪完整；§5 落地二次解锁取消首次卡点且每局重装、守恒 48 座原厂定额。 |
| **AC-4（连续行军 × 侧翼入场 × 多向战斗前瞻）** | PASS | **PASS** | `02` §1.3–1.5 明确 `< 3` 行补线 `1~2` 行与安全锁、清屏赶路 `4~8` 行与 4 类硬刹车；§2 锁定 `col=0/5, row∈[1,4]` 侧翼入场与 1 回合预告；§3.3 定义城镇收束闭环；§4 明确 V1 移动端 vs V2 PC 端架构与 UI 边界；协同优化 #1 已正式落地 4 项零位移机制。 |
| **AC-5（敌人属性与机制怪体系）** | PASS | **PASS** | `03` §1 论证属性必要性、锁死 `0.65x` 软抗性地板与 `WorldCellRecord` 共振；§2 覆盖 5 大圈层机制怪与 Boss 协同，`ring_beta` 100% 严守零枪械铁律；L139 已补全协同优化 #2 防死锁降级护栏。 |
| **AC-6（推位移机制硬核裁决）** | PASS | **PASS** | `03` §3 完成 6 维量化评估（加权净值 `-5.95`），毫不含糊裁决 **`不做`**，并给出 4 项零位移替代规范；`02` 与 `04` 100% 服从该裁决，无任何残留推位移钩子。 |
| **AC-7（差异化地形场景素材搭建）** | FAIL | **FAIL** | §1、§3–4（9 类 `BattleTileType`、四层考古素材、DrawCall `<= 45` 预算）及 `flankRows` JSDoc（协同优化 #3）均达标；但 **§2.3 `enforceDeadlockFreeTopology`（L166–341）在含 `2×2 npc_camp_shelter` 场景下仍存在 4 处可复现算法缺陷**（Step 4a `else` 无限循环/漏判已通行格、Step 4b 单出口卡死、Step 5 遇营地无法绕行导致 `row=0` 起点 `0` 出口死锁，5,000 次实测失败 314 次）。 |
| **AC-8（交叉一致性与正典兼容）** | FAIL | **PASS** | `D-WM-01` 与 `D-WM-03` 彻底核销后，`01`~`04` 在 `WorldCellRecord` 全部字段/枚举、`BattleTileType`、`ExitCellContract.exitReason`、步距常量、17 Boss ID、9 设施 ID 与 `campaign/04..06` 物理正典上 **100% 一致无冲突**。（注：任务书 §2 AC-8 要求的“8/8 全通过并达 `VERDICT: PASS`”总闭环当前仅受 AC-7 阻塞，交叉一致性本身已达标。） |

---

## 3. 实测命令原始输出（只读取证）

### 3.1 `git diff`、`git status` 与仓内时间戳核查

```text
GIT DIFF: ''
?? assets/pixel-production/workshop_roundtable_hero_9x16.png | mtime=2026-12-08 14:02:18
?? docs/design/_audit_parts/ | mtime=2026-12-08 12:51:21
?? docs/design/campaign/03_dynamic_world_ecosystem_charter_and_ac.md | mtime=2026-12-08 14:31:37
?? docs/design/campaign/04_crystal_physics_and_island_canon.md | mtime=2026-12-08 16:05:57
?? docs/design/campaign/05_dynamic_world_sim_and_legend_ecology.md | mtime=2026-12-08 16:44:06
?? docs/design/campaign/06_ring_progression_bosses_and_emergent_campaign.md | mtime=2026-12-08 16:43:04
?? docs/design/campaign/07_opus_heterogeneous_acceptance_report.md | mtime=2026-12-08 16:46:48
?? docs/design/diegetic_ui_art_bible.md | mtime=2026-12-08 14:23:02
?? docs/design/v17_facility_upgrade_system.md | mtime=2026-12-08 13:54:46
?? docs/design/v17_mechanics_pacing_director_audit.md | mtime=2026-12-08 13:54:06
?? docs/design/v17_ui_ux_vfx_craft_audit.md | mtime=2026-12-08 13:53:41
?? docs/design/workshop_roundtable_diegetic_blueprint.md | mtime=2026-12-08 15:03:55
?? docs/design/world-march/ | mtime=2026-12-08 19:56:09
?? scripts/build_workshop_hero_scene.py | mtime=2026-12-08 13:39:58
?? src/styles/diegetic_tokens.css | mtime=2026-12-08 14:42:43
?? src/styles/workshop_hall_diegetic.css | mtime=2026-12-08 15:00:20
?? tools/pixel_art/workshop_diegetic_benchmark.html | mtime=2026-12-08 13:45:47

=== 1. MTIME CHECK (world-march) ===
01_world_sim_fog_and_boss_ecology.md | lines=350 | size=43400 | mtime=2026-12-08 19:58:00
02_continuous_march_and_multidir_combat.md | lines=403 | size=35416 | mtime=2026-12-08 19:58:46
03_enemy_attributes_mechanics_and_knockback_eval.md | lines=284 | size=41129 | mtime=2026-12-08 19:58:43
04_march_battlefield_terrain_and_scene_craft.md | lines=403 | size=37674 | mtime=2026-12-08 19:59:13
```

### 3.2 禁词扫描、D-WM-01/03 核销与跨文档共享契约脚本输出

```text
=== 2. FORBIDDEN SISTER-REPO WORDS & MODEL TRACES ===
01_world_sim_fog_and_boss_ecology.md: forbidden=0
  01_world_sim_fog_and_boss_ecology.md L13: > 2. 时代称呼严格锁定为**「晶冕纪」**（严禁使用“黄金时代”）、**「永恒时代」**、**「晚复种时代」**；严禁混入任何外部姊妹知识库专名。
02_continuous_march_and_multidir_combat.md: forbidden=0
03_enemy_attributes_mechanics_and_knockback_eval.md: forbidden=0
  03_enemy_attributes_mechanics_and_knockback_eval.md L10: > 1. 严守时代称呼铁律：**「晶冕纪」**（旧时代，严禁称“黄金时代”）、**「永恒时代」**（核心设施与权限门）、**「晚复种时代」**（主角苏醒的当代）。
04_march_battlefield_terrain_and_scene_craft.md: forbidden=0
  04_march_battlefield_terrain_and_scene_craft.md L21: - 旧时代巅峰锁定为**「晶冕纪」**（严禁称“黄金时代”）；后世对核心设施与权限门统称为**「永恒时代」**；当代称为**「晚复种时代」**。

=== 3. D-WM-03 CHECK ON 01_* ===
BattlefieldMicroTerrain hits in 01: 0
BattleTileType hits in 01: 3
reason: (not exitReason) hits in 01: []
exitReason hits in 01: 2

=== 4. D-WM-01 & CO-OP #1 CHECK ON 02_* ===
tryApplyGridDisplacementHook hits in 02: 0
rumored|identified hits in 02: [(52, "export type RuinRevealState = 'unknown_fog' | 'rumored' | 'identified';"), (323, '- **贸易与情报**：矿胚交易、交谈打听传闻（将 `unknown_fog` 遗址转为 `rumored`）、薇拉考证古文本、接取护送或清剿委托；')]
FogState in 02: ["export type FogState = 'unexplored' | 'sensed_clue' | 'scouted' | 'visited';"]
CellCrystalType in 02: ["export type CellCrystalType = 'EMPTY' | 'ALPHA' | 'BETA' | 'BIO';"]
RuinRevealState in 02: ["export type RuinRevealState = 'unknown_fog' | 'rumored' | 'identified';"]
ruinStratum in 02: ['ruinStratum: 0 | 1 | 2 | 3 | 4;']
factionId in 02: ["factionId: 'none' | 'outer_militia' | 'alpha_swarm' | 'xeno_tribe' | 'beta_citadel' | 'core_automaton' | 'coast_quarantine';"]
Stagger / Tile Shockwave / Armor Shatter in 02: {'Stagger': 3, 'Tile Shockwave': 2, '声子气旋场': 2, 'Armor Shatter': 2}

=== 5. CO-OP #2 CHECK ON 03_* ===
03 L139: | **焦渣黏着虫** (`outer_slag_crawler`) | `pyro` | `terrain.groundType` 为矿渣/熔炉残垒时死亡掉落冷却慢的“温热渣块” | 死亡时在当前格留下一枚临时障碍渣块（阻挡后排 1 回合但可被弹珠撞碎掉碎片），协同 `boss_slag_forger` 铺场。**运行期护栏**：若当前行 `passableColsCount <= 2`，或生成阻挡渣块后将切断从 `row = 0` 到 `row = 7` 的 4-邻接纵向连通，则该渣块自动降级为不阻挡通行的低伤害灼热地面贴花（仅保留 `1` 击碎晶体掉落）。 | ... |

=== 6. SHARED ENUMS / 17 BOSSES / 9 FACILITIES ===
01_world_sim_fog_and_boss_ecology.md:
  bosses=18 missing=[] extra=['boss_ecology']
  facs=9 missing=[] extra=[]
  missing_rings=[] missing_modes=[] missing_tiles=[]
02_continuous_march_and_multidir_combat.md:
  bosses=5 missing=[...仅部分引用...] extra=['boss_arena', 'boss_encounter']
  facs=5 missing=[...] extra=[]
  missing_rings=[] missing_modes=[] missing_tiles=[]
03_enemy_attributes_mechanics_and_knockback_eval.md:
  bosses=18 missing=[] extra=['boss_turn_actions']
  facs=2 missing=[...] extra=[]
  missing_rings=[] missing_modes=[] missing_tiles=[]
04_march_battlefield_terrain_and_scene_craft.md:
  bosses=17 missing=[] extra=[]
  facs=9 missing=[] extra=[]
  missing_rings=[] missing_modes=[] missing_tiles=[]
```

*(注：`boss_ecology` 为 `01` 文档文件名引用，`boss_arena`/`boss_encounter` 为 `02` 状态/刹车枚举，`boss_turn_actions` 为 `03` 引用的源码文件名；`01`、`03`、`04` 均完整覆盖 `campaign/06` 锁定的全部 17 个 `boss_*` ID。)*

### 3.3 `04_*` §2.3 `enforceDeadlockFreeTopology` 敌对边界用例与随机模糊实测输出

使用内存 Python 脚本按 `04_*` L166–341 逐行等价还原 `enforceDeadlockFreeTopology`，依次验证：① 反例 A（`row0={0,5}, row1..7={0,1}`）；② 反例 B（`row0={0,1}, row1={0,5}, row2..7={4,5}`）；③ 2,000 次无地标随机 `6×8` 矩阵；④ 2,000 / 5,000 次含单个标准 `2×2 npc_camp_shelter` 的随机 `6×8` 矩阵；⑤ 人工构造的 Step 4a / Step 4b 边界反例：

```text
=== COUNTEREXAMPLES A & B + NO-SHELTER + 2000 SHELTER TRIALS ===
CE_A OK PASS
CE_B OK PASS
no_shelter_fails: 0 []
shelter_fails: 114 ['FAIL_START_0_1_EXITS_0', 'FAIL_START_0_0_EXITS_0', 'FAIL_START_0_0_EXITS_1', ...]
Sample shelter fail: 14 FAIL_START_0_1_EXITS_0 shelter at (0, 2)
0 ['crystal_vein', 'open_ground', 'npc_camp_shelter', 'npc_camp_shelter', 'open_ground', 'crystal_vein']
1 ['open_ground', 'ruin_wall', 'npc_camp_shelter', 'npc_camp_shelter', 'open_ground', 'ruin_wall']
2 ['ruin_wall', 'crystal_vein', 'open_ground', 'crystal_vein', 'open_ground', 'open_ground']
3 ['open_ground', 'ruin_wall', 'ruin_wall', 'crystal_vein', 'open_ground', 'crystal_vein']
4 ['ruin_wall', 'ruin_wall', 'ruin_wall', 'open_ground', 'open_ground', 'open_ground']
5 ['open_ground', 'ruin_wall', 'ruin_wall', 'ruin_wall', 'ruin_wall', 'open_ground']
6 ['open_ground', 'ruin_wall', 'open_ground', 'ruin_wall', 'ruin_wall', 'open_ground']
7 ['ruin_wall', 'ruin_wall', 'open_ground', 'ruin_wall', 'open_ground', 'open_ground']

=== CRAFTED BUGS & 5000 SHELTER TRIALS SUMMARY ===
Crafted Bug 1 (Step 4a already passable in r+1): BUG_EMPTY_CURR_COLS_AT_R1
Crafted Bug 2 (Step 4b shelter blocks row 7 adj): OK EXITS_1_AT_C0
5000 shelter trials summary:
  {'PASS': 4686, 'STEP5_OR_4B_FAIL:EXITS_1': 67, 'STEP5_OR_4B_FAIL:EXITS_0': 241,
   'BUG_EMPTY_CURR_COLS_AT_R6': 2, 'BUG_EMPTY_CURR_COLS_AT_R1': 2,
   'BUG_EMPTY_CURR_COLS_AT_R5': 1, 'BUG_EMPTY_CURR_COLS_AT_R3': 1}
```

---

## 4. AC-1 ~ AC-8 逐条敌对审计详析

### AC-1：硬边界与配额合规 — **PASS**
- **实证核查**：
  1. `git diff --name-only` 返回空字符串，仓内已追踪源码、测试及 `docs/design/campaign/01..07_*.md` **0 处被修改**；未追踪文件中除 `docs/design/world-march/`（`19:56–19:59`）外，其余均保留早先时间（`12:51–16:46`），未越界触碰任何文件或 `d:\aibet`。
  2. 全文正则扫描姊妹库禁词 **0 命中**；`"黄金时代"` 仅出现于 `01` L13、`03` L10、`04` L21 的“严禁使用/称‘黄金时代’”红线声明；`DeepSeek` 与 `Sonnet` **0 命中**。

### AC-2：空间移动取代固定回合 Boss — **PASS**
- **实证核查**：
  1. `01` §2.1（L207–212）与 `02` §1.1（L113–122）彻底废除 `campaign_100f`“第 N 回合固定刷 Boss”，保留 `standard_20f` 单测兼容。
  2. `D-WM-03` 笔误已彻底关闭：`01` L167 已修正为 `ExitCellContract({ exitReason: 'arrived_settlement' })`，与 L192 `exitReason` 字段完全一致。
  3. `Phase 1 → Phase 2 → Phase 3` 开发顺序锁定清晰（`01` §6.1）。

### AC-3：战争迷雾 × 环境端倪 × 17 位 Boss 生态 — **PASS**
- **实证核查**：
  1. `01` §4（L271–293）100% 精准覆盖全部 17 个 `boss_*` ID 及其生态偏好区间、迁徙/定点/事件触发模型与 2~3 条可辨识端倪。
  2. `01` §3（L239–267）明确四级战争迷雾（`unexplored` → `sensed_clue` → `scouted` → `visited`）、音叉主动扫描招怪博弈及 6 类量化感官端倪。
  3. `01` §5（L297–324）明确 `metaUnlockedBlueprints` 与 `runEquippedFacilities` 分离：次局起取消首次剧情硬卡点，允许大地图收集素材按正常工序搭建（`origin: 'player_legacy', status: 'player_built'`），严守 48 座原厂定额与每局重装原则。

### AC-4：连续行军 × 侧翼入场 × 多向战斗前瞻 — **PASS**
- **实证核查**：
  1. `02` §1.3–1.5（L135–194）明确 `NORMAL_ADVANCE_TRIGGER_ROWS = 3`（`occupiedEnemyRows <= 2` 前推 `1~2` 行 + 防推入防线安全锁）、清屏赶路（`4~8` 行）及 4 类硬刹车与动量整备补偿。
  2. `02` §2（L198–249）锁定 `col=0/5, row∈[1,4]` 侧翼切入（严禁 `row>=5` 侧刷）、1 回合 `Flank Telegraph` 预告及三步防卡死规则。
  3. `02` §3.3（L302–324）与 §4（L328–377）清晰定义城镇格优雅收束切换及 V1 移动端 vs V2 PC 端环形/双线边界。
  4. **协同优化 #1 核销**：`02` §0.2.3（L107）与 §1.1（L119–120）已移除原待定钩子 `tryApplyGridDisplacementHook`，正式落地 `Stagger / Halt`（2 回合惯性稳态，结算于 `PHASE_ENEMY_AND_ENV_ACT` 前）、`Tile Shockwave`、`wind` 声子气旋场 30% 溅射与 `Armor Shatter`。

### AC-5：敌人属性与机制怪体系 — **PASS**
- **实证核查**：
  1. `03` §1（L32–112）论证 `enemyElement` 7 枚举必要性、锁死 `0.65x` 软抗性地板、给出 4 大硬科幻元素反应与 `WorldCellRecord` 共振规则。
  2. `03` §2（L115–187）覆盖 5 大圈层机制怪，`ring_beta` 全员严守零枪械远程铁律。
  3. **协同优化 #2 核销**：`03` L139 已为 `outer_slag_crawler` 补全运行期护栏（`passableColsCount <= 2` 或切断 `row=0..7` 4-邻接纵向连通时降级为不阻挡地贴）。

### AC-6：推位移机制硬核裁决 — **PASS**
- **实证核查**：
  1. `03` §3（L190–273）完成 6 维量化评估（加权收益 `2.95` vs 风险成本 `8.90`，净值 `-5.95`），毫不含糊裁决 **`不做`**，并给出 4 项零位移替代规范；`02` L107 与 `04` L12 均已完全对齐，零残余位移依赖。

### AC-7：差异化地形场景素材搭建 — **FAIL**
- **合规部分**：
  1. `04` §1（L45–76）完整定义 9 类 `BattleTileType` 占格、碰撞/反弹、破坏与 17 Boss 地标。
  2. `04` §3–4（L346–396）严格落实四层考古美学、模块化素材清单、L0–L6 渲染栈、DrawCall `<= 45` 与 `RingBuffer` 零 GC 预算。
  3. **协同优化 #3 核销**：`04` L163 `flankRows` JSDoc 已明确标注 `row` 为区块局部行索引 `0..7`。
- **阻塞性未闭环缺陷（`D-WM-02-R2`，导致 AC-7 维持 `FAIL`）**：
  虽然 `04_*` §2.3（L166–341）新版 `enforceDeadlockFreeTopology` 已修复 Round 1 的反例 A/B 与无地标场景（2,000 次无营地随机实测 0 失败），但**一旦网格中存在 `04_*` §1.1 明确定义的标准 `2×2 npc_camp_shelter` 大型地标（L56），伪代码会在 5,000 次随机实测中失败 314 次（6.28%），暴露 4 处实质算法漏洞**：
  1. **漏洞 1（Step 4a `else` 分支遗漏已通行格且未检验同行地标阻断，触发空 `currCols` 与死循环 — L268–285）**：
     - 当 `currCols` 正下方（`r+1`）全被 `npc_camp_shelter` 挡住时，L270 遍历 `for (let c = 0; c < BATTLE_COLS; c++)` 仅检查 `if (canCarve(r + 1, c))`。因 `canCarve` 对**已可通行格**返回 `false`，若 `r+1` 行其余非营地列本来就是 `open_ground`（如 Crafted Bug 1：`currCols={0,1}`，行 1 为 `[shelter, shelter, open, open, open, open]`），L270 循环**什么都不做**，`mainVisited[r+1]` 保持全 `false`！
     - 到下一轮 `r+1` 时，`currCols` 变为空数组 `[]`：`Math.min(...currCols)` 返回 `Infinity`，`Math.max(...currCols)` 返回 `-Infinity`，`stepStart = -Infinity`、`stepDir = 1`，L276 `for (let sc = -Infinity; sc !== c + 1; sc += 1)` 在 JavaScript 中构成**无限死循环**（`-Infinity + 1 === -Infinity`）！
  2. **漏洞 2（Step 4a `else` 分支未检验 `row r` 横向扩开路径是否也被 `npc_camp_shelter` 隔断 — L274–278）**：
     - 即使找到了 `canCarve(r+1, c)`，L277 直接 `if (canCarve(r, sc)) chunk[r][sc] = 'open_ground'`；若 `row r` 在 `stepStart..c` 之间同样存在 `npc_camp_shelter`（`2×2` 营地同时跨越 `r` 与 `r+1` 两行），横向挖掘被营地截断，`mainVisited[r+1]` 依然全 `false`，下一轮同样坠入 `currCols = []` 死循环。
  3. **漏洞 3（Step 4b `row = 7` 出口 `< 2` 时无法绕过相邻 `npc_camp_shelter` — L289–303）**：
     - 当 `mainVisited[7]` 仅到达 1 列出口（如 `c=0`），而邻近列 `(7,1)`/`(6,1)` 为 `npc_camp_shelter`（同时 `(7,4..5)` 可通/可挖）时，L291 `adjToExit` 仅检测 `mainVisited` 在第 6/7 行的 1 跳邻接格而返回 `[]`，`while` 直接 `break`，最终主干只有 **1 个出口**（违背 L139 `>= 2` 出口硬不变量，5,000 次实测触发 67 次）。
  4. **漏洞 4（Step 5 孤立起点仅尝试“同行直连桥接”，遇 `2×2 npc_camp_shelter` 阻隔时彻底失效 — L306–340）**：
     - 在 5,000 次带 `2×2` 营地的随机测试中**触发 241 次 `EXITS_0` 死锁**（如实测样本 #14：`shelter` 位于 `(0..1, 2..3)`，`row 0` 为 `[wall, open, shelter, shelter, open, wall]`，`row 1` 为 `[open, wall, shelter, shelter, open, wall]`）。
     - `mainStart = [(0,4)]` 通达 `row 7`，而孤立起点 `(0,1)` 向下被 `(1,1)` 墙阻挡、`subCols` 仅在 `r=0` 非空；Step 5 在 `r=0` 检测到中间被 `npc_camp_shelter` 阻隔即退出循环，**从未向下挖通 `(1,1) -> (2,1) -> (2,2)` 从营地下方绕行连通至主干**，导致起点 `(0,1)` **0 出口完全死锁**！

### AC-8：交叉一致性与正典兼容 — **PASS**
- **实证核查**：
  1. `D-WM-01`（`02_*` §0.1）与 `D-WM-03`（`01_*` `BattleTileType` & `exitReason`）已 100% 修正闭环。
  2. 实证脚本核对确认：`01`~`04` 在 `worldCoord`、`ringId`、`cellMode`、`fogState`、`WorldCellRecord` 全部子字段、`BattleTileType` 9 枚举、`BATTLE_COLS=6`、`BATTLE_VISIBLE_ROWS=9`、`ROWS_PER_WORLD_CELL=8`、17 位 Boss ID、9 座设施 ID、`campaign/04..06` 物理正典（Beta 双保险、串频劫持、48 座守恒、内环零枪械）与 `03_*` 推位移 `不做` 裁决上 **100% 一致**。（微注：`02_*` L60 `terrain.biomeId` 写为宽泛 `string`，若改为引用 `01_*` 12 枚举更佳，属非阻塞类型收窄建议。）

---

## 5. 更新后的跨文档一致性核对矩阵

| 核对项 | `01_*` | `02_*` | `03_*` | `04_*` | Round 2 结论 |
|---|---|---|---|---|---|
| `worldCoord = { gx, gy }` (`0..49`) | L22, L73–76 | L20 | L22 | L26 | **一致** |
| `ringId` (5 枚举) & `cellMode` (5 枚举) | L23–24, L55–56 | L21–22 | L23–24 | L27–28 | **一致** |
| `fogState` (4 枚举) | `'unexplored' \| 'sensed_clue' \| 'scouted' \| 'visited'` (L32, L57) | 同左 100% 对齐 (L49, L58) | 引用 (L26) | 引用 (L31) | **已一致 (D-WM-01 关闭)** |
| `WorldCellRecord.crystal.cellType` | `'EMPTY' \| 'ALPHA' \| 'BETA' \| 'BIO'` (L59, L109) | 同左 100% 对齐 (L51, L78) | 引用 (L26) | 引用 (L34) | **已一致 (D-WM-01 关闭)** |
| `WorldCellRecord.site` & `ecology.factionId` | `ruinStratum: 0..4`, 非空 `ruinRevealState` / `factionId` | 同左 100% 对齐 (L52, L87, L95–96) | 引用 (L26) | 引用 (L35–36) | **已一致 (D-WM-01 关闭)** |
| `EnterCellContract` / `ExitCellContract` | `exitReason` (L167, L192) | 消费 (L294–296, L319) | — | — | **已一致 (D-WM-03 关闭)** |
| `BattleTileType` (9 枚举) | `BattleTileType` (L43, L62, L181) | `BattleTileType` (L36–45) | `BattleTileType` (L27) | `BattleTileType` (L37–38) | **已一致 (D-WM-03 关闭)** |
| `BATTLE_COLS=6`, `VISIBLE_ROWS=9`, `ROWS_PER_CELL=8` | L26–29 | L25–28 | L25 | L29 | **一致** |
| 17 位 `boss_*` ID & 9 座 `fac_*` ID | 17/17 & 9/9 | 消费同源 ID | 17/17 & 2 | 17/17 & 9/9 | **一致** |
| `03` 推位移裁决（`不做`）与 4 项替代机制 | 0 冲突 | §0.2.3 & §1.1 正式落地 | §3.2–3.3 SSOT | L12 声明服从 | **已一致 (协同 #1 关闭)** |
| `04` §2.3 防死锁拓扑算法与 `npc_camp_shelter` 保护 | — | 引用不变量 | L139 补充护栏 | §2.3 含 4 处算法缺陷 | **未闭环 (D-WM-02-R2)** |

---

## 6. Round 3 阻塞缺陷精准整改派单

| 缺陷编号 | 责任专家 | 精确文件与位置 | 缺陷描述 | 整改要求与 Round 3 通过判据 |
|---|---|---|---|---|
| **D-WM-02-R2** | `@scene-terrain-expert` | [04_march_battlefield_terrain_and_scene_craft.md](file:///D:/_project/echo-alchemist-v2-1766564886/docs/design/world-march/04_march_battlefield_terrain_and_scene_craft.md#L166-L341)（`§2.3` `enforceDeadlockFreeTopology` L244–340） | 在存在 `2×2 npc_camp_shelter` 时存在 4 处实测漏洞：① Step 4a `else` 分支遗漏已通行格且未检同行营地阻断，导致 `currCols = []` 与 `-Infinity` 死循环；② Step 4b `row = 7` 无法绕过相邻营地扩充至 `>= 2` 出口；③ Step 5 仅做同行直线桥接，无法向下/绕行穿过 `2×2` 营地两侧使孤立 `row = 0` 起点死锁（5,000 次带营地随机测试失败 314 次）。 | **强烈建议采用“避开 `npc_camp_shelter` 的 0-1 BFS / Dijkstra 最小开凿路径算法”彻底替换 L244–340 的分段启发式补丁**：<br>1. 定义边权：`isPassable` 格代价为 `0`、`canCarve` 格代价为 `1`、`npc_camp_shelter` 不可通行（代价 `∞`）；<br>2. **主干打通**：从 `entryStarts[0]`（若空则保护性退出）跑 0-1 BFS 到 `row = 7` 任意格，沿最短路径开凿代价为 `1` 的格；重算 `mainVisited`，若 `exitCols.length < 2`，从 `mainVisited` 全集跑 0-1 BFS 至任意尚未可达的 `(7, c)` 并开凿；<br>3. **孤立起点全连通**：对每个 `isPassable(chunk[0][c0])`，若其自身可达的 `row = 7` 出口 `< 2`（即尚未与 `mainVisited` 连通），直接从 `(0, c0)` 跑 0-1 BFS 至 `mainVisited` 任意已连通格并沿最小代价路径开凿——天然支持绕过 `2×1`/`2×2 npc_camp_shelter`；<br>4. **通过判据**：对反例 A/B、Crafted Bug 1/2 及 **5,000 次含随机 `2×2 npc_camp_shelter` 矩阵**实测 **0 死循环、0 覆写营地、0 个失败用例（5,000/5,000 PASS）**。 |

---

## 7. 最终结论

Round 2 复验确认 `D-WM-01`、`D-WM-03` 及全部 3 项协同优化均已彻底关闭，`01`~`04` 跨文档共享契约与正典兼容性已 100% 对齐；但由于 `04_*` §2.3 `enforceDeadlockFreeTopology` 在含标准 `2×2 npc_camp_shelter` 场景下仍存在 4 处可复现算法缺陷（含 `-Infinity` 死循环风险与 6.28% 随机失败率），**AC-7 维持 `FAIL`**。请 `@scene-terrain-expert` 按第 6 节 `D-WM-02-R2` 整改完成后，再提请全新独立复验。

**VERDICT: FAIL**
