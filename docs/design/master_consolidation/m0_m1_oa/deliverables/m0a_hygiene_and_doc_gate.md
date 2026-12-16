# M0.A 仓内卫生核查与文档门禁实跑报告

> **角色**：`@m0a-hygiene`（M0.A 仓内卫生与历史取证专员）  
> **工作目录**：`D:\_project\echo-alchemist-v2-1766564886`  
> **分支 / 提交**：`refactor/v9-milestone1` @ `6e967b7`  
> **约束声明**：全程只读源码、`tests/`、`docs/design/concept_bible/` 与 `scratch/`；未执行 `git commit` / `git push` / `git stash` / 删除操作；未读取 `scratch/cprof-cdp/` 内容。

---

## 一、工作树基线对照与增量变化

### 1.1 基线快照与实时只读命令对照

| 对照源 | 路径 / 命令 | 观测结果 | 与实时状态差异 |
|---|---|---|---|
| `pre_m0b_git_worktree.txt` | `git worktree list` | `D:/_project/echo-alchemist-v2-1766564886 6e967b7 [refactor/v9-milestone1]` | 完全一致（单工作树） |
| `pre_m0b_git_status.txt` | `git status --short --branch` | 分支 `## refactor/v9-milestone1...origin/refactor/v9-milestone1`，31 个已跟踪 `M`，35 个顶层未跟踪 `??` 条目 | `STATUS_MATCHES_PRE_M0B: True`（零增量） |
| `pre_m0b_git_diff_name_status.txt` | `git diff --name-status` | 31 个 `M` 路径 | 完全一致（31 项） |
| `pre_m0b_git_untracked.txt` | `git ls-files --others --exclude-standard` | `166,557` 字节 / `2,431` 条路径；初扫（12:08）为 `2,432` 条路径，返工复扫（12:52）为 `2,450` 条路径 | 新增未跟踪文件分属 `m0_m1_oa/`（基线/产物/审计日志）与并行研发目录 `rd9a_v2_proc_redesign/`，不归咎 M0；相对 09:49 旧清单（`2,316`）至 `pre_m0b` 增量 `+115` |
| `pre_m0b_index_check.txt` | `python scripts/generate_index.py . --src-dirs src --check` | `已索引: 79 个文件`、`已跳过: 149 个文件`、`警告: 17 个`、71 项索引漂移 | 与实时运行（退出码 `2`）逐行对账一致（见 §四） |

### 1.2 相对 09:49:12 旧快照（`tracks/04_repo_hygiene_code_vs_docs_inventory.md`）的增量变化

- **已跟踪改动数**：`31` → `31`（增量 `0`，路径集合完全一致）。
- **未跟踪文件数**：`2316`（09:49 旧清单）→ `2431`（`pre_m0b` 基线，`+115`）→ `2432`（初扫 12:08，`+1`）→ `2450`（返工复扫 12:52，`+18`），新增项分属 `m0_m1_oa/` 与并行研发目录 `rd9a_v2_proc_redesign/`，不归咎 M0。

---

## 二、生产候选清单与 WP 归属（WP-1 → 2/3/4 → 5A/5B/5C）

### 2.1 跨 WP 混合文件（禁止按整文件粗粒度归属）

| 文件路径 | Git 状态 | 涉及 WP | 分段 / 职责边界 |
|---|---|---|---|
| `src/game_system.js` | ` M` | WP-2, WP-3, WP-5A, WP-5B | WP-2 结算隔离；WP-3 券门控；WP-5A 行军与存档；WP-5B 动态 SP |
| `src/game_phase.js` | ` M` | WP-5A, WP-5B | WP-5A 行军 / Boss 胜负 / 地形回写；WP-5B SP |
| `src/plinko_fusion.js` | ` M` | WP-3, WP-5B | WP-3 首次 Fever、冷渣；WP-5B 网络缩放（M0.B 待修断网收益） |
| `src/ui/game_over.js` | ` M` | WP-2, WP-5C | WP-2 跨世结算；WP-5C 真死五步 UI |

### 2.2 生产候选全清单（按 WP 归拢）

| WP 归属 | 已跟踪改动（` M`） | 未跟踪新增（`??`） | 对应候选门禁（`tests/`） |
|---|---|---|---|
| **WP-1**（世界模拟底座） | `src/world_sim/cell.js`、`src/world_sim/crystal_layer.js`、`src/world_sim/params.js` | `src/world_sim/campaign/`（12 个：`alpha_network_telemetry.js`、`boss_ecology.js`、`campaign_world_session.js`、`causal_chronicle.js`、`cell_adapter.js`、`constants.js`、`cross_era_drift.js`、`crystal_mining.js`、`fog_clues_legend.js`、`island_canon_init.js`、`knowledge_and_legends.js`、`world_save_serializer.js`） | `tests/validate_campaign_wp1_world_sim.mjs` |
| **WP-2**（跨世经济与天赋） | `src/core.js`（与 5A 共用）、`src/ui/rune_launcher.js`、`src/ui/shop.js`、`src/ui_system.js`、`src/game_system.js`*、`src/ui/game_over.js`* | `src/campaign/campaign_meta_economy.js`、`src/campaign/campaign_meta_talents.js` | `tests/validate_campaign_wp2_economy.mjs` |
| **WP-3**（工坊与行军磨合） | `src/combat/ammo_refinement.js`、`src/combat/attribute_scaling.js`、`src/combat/rune_forging.js`、`src/ui/rune_anvil_ui.js`、`src/ui/workshop_hall_ui.js`、`src/plinko_fusion.js`*、`src/game_system.js`* | `src/world_march/facility_workshop_bridge.js`（与 `world_march` 共享） | `tests/validate_campaign_wp3_march_friction.mjs` |
| **WP-4**（双门禁披露与叙事） | `src/campaign/eca_companion.js`、`src/data/narrative_fragments.js`、`src/systems.js`、`src/ui/progressive_disclosure.js` | — | `tests/validate_campaign_wp4_disclosure_narrative.mjs` |
| **WP-5A / world_march**（连续行军与运行桥） | `src/core.js`*、`src/game_phase.js`*、`src/game_system.js`* | `src/campaign/world_march_runtime.js`、`src/world_march/`（6 个：`combat_march_adapter.js`、`continuous_march_engine.js`、`enemy_element_mechanics.js`、`facility_workshop_bridge.js`、`settlement_town_adapter.js`、`terrain_chunk_generator.js`） | `tests/validate_campaign_wp5a_runtime.mjs`、`tests/validate_world_march_phase1.mjs`、`tests/validate_world_march_phase2_3.mjs`、`tests/validate_world_march_phase4.mjs` |
| **WP-5B**（动态缩放） | `src/calc_utils.js`、`src/combat_system.js`、`src/entities/enemy.js`、`src/spawn_system.js`、`src/game_phase.js`*、`src/game_system.js`*、`src/plinko_fusion.js`* | — | `tests/validate_campaign_wp5b_live_scaling.mjs` |
| **WP-5C**（UI 控制器） | `src/ui/hud.js`、`src/ui/game_over.js`* | `src/ui/cross_era_cutscene_ui.js`、`src/ui/settlement_town_controller.js`、`src/ui/world_map_controller.js` | `tests/validate_campaign_wp5c_ui_controllers.mjs` |

> 注：带 `*` 为跨 WP 混合文件；`docs/design/*`、`pwa_asset_manifest.json`、`scripts/build_pwa_manifest.mjs`、`scripts/build_workshop_hero_scene.py`、`tools/pixel_art/`、`tools/world_march_lab/` 独立归属，不混入 WP 生产代码包。

---

## 三、零 `scratch/` 运行时依赖核查与三分法收编边界

### 3.1 静态 Import / 引用扫描（实证）

- **扫描范围**：`src/**/*`、`tests/validate_campaign_wp*`、`tests/validate_world_march_*`、`index.html`、`sw.js`（共 **279** 个文件；仅 `main.js` 不存在，`sw.js` 实际存在并已纳入扫描）。
- **原始命令**：
  ```powershell
  $files = @(Get-ChildItem -Path src -Recurse -File; Get-ChildItem -Path tests\validate_campaign_wp*, tests\validate_world_march_* -File; Get-Item index.html, main.js, sw.js -ErrorAction SilentlyContinue)
  $hits = $files | Select-String -Pattern 'scratch(/|\\|$)|cprof-cdp' -CaseSensitive:$false
  ```
- **实测结果**：`SCANNED_FILES:279`，`HITS:0`（退出码 `0`）。**全部生产候选代码、入口与新增门禁对 `scratch/` 及 `scratch/cprof-cdp` 的运行时依赖为 0。**

### 3.2 三分法收编边界

| 分类 | 精确范围 | 处置边界 |
|---|---|---|
| **1. 生产候选** | `src/campaign/`（3 新 + 1 改）、`src/world_march/`（6 新）、`src/world_sim/campaign/`（12 新）、`src/ui/`（3 新控制器 + 已改 UI）、已改核心 `src/`（共 25 个 ` M`）、`tests/validate_campaign_wp*`（7）、`tests/validate_world_march_*`（3） | 按 WP 依赖与 M0.B 修复后进入集成验证；不依赖 `scratch/`。 |
| **2. 研发参考与证据** | `scratch/rd_pbr_pixel/`（RD-1～RD-9B 原型与验证图）、`scratch/rd_world_meso_research/`（中观层原型与契约）、`scratch/ss_*`（`ss_ammo` / `ss_core` / `ss_devices` / `ss_enemies` / `ss_poc` / `ss_terrain`） | 只作 M2/M4 移植与对照参考；正式运行不读取 `scratch/`；移植时只搬必要接口/资产，不搬第二套模拟器、测试 HP 或第 4 颜色附件。 |
| **3. 历史或临时** | `scratch/cprof-cdp/`（本地浏览器配置/会话目录）、`scratch/` 根目录历史备份与探针（如 `07_backup_*.md`、`tabletop_playthrough_polish_20261210.md` 等） | `scratch/cprof-cdp/` **不读取内容、不入包、不入发布档**；其余历史/临时文件保留原位，**不 `git stash`、不删除**，待后续所有者确认后再处置。 |

---

## 四、M0.A 文档门实跑结果与 T/E/D 术语改名预览

### 4.1 三条文档门命令实跑记录

1. **概念卷 T/E/D 命中扫描**：
   - 原命令 `rg -n 'T[0-4]|E[0-4]|D[1-3]' docs/design/concept_bible --glob '0[01378]_*.md'`：本机未安装 `rg`（`CommandNotFoundException`）。
   - 等效精确正则（PowerShell `Select-String -Pattern 'T[0-4]|E[0-4]|D[1-3]' -CaseSensitive`）实跑结果（退出码 `0`）：
     - `00_expert_methodology_and_ac_charter.md`：`19` 行命中（独立词元：`T0`:11, `T1`:2, `T2`:4, `T3`:3, `T4`:2）
     - `01_culture_history_and_tech_tiers.md`：`106` 行命中（独立词元：`T0`:23, `T1`:26, `T2`:25, `T3`:16, `T4`:47；注：原正则同时命中 `:659` 十六进制色值 `#E0A24A`，已核实非时代术语 `E0` 并剔除）
     - `03_marbles_scenes_ui_and_prompts.md`：`27` 行命中（独立词元：`D1`:4, `D2`:3, `D3`:6, `T1`:2, `T2`:2, `T3`:6）
     - `07_unified_art_direction_and_readability_stress_test.md`：`31` 行命中（独立词元：`T0`:8, `T1`:8, `T2`:10, `T3`:7, `T4`:3；注：原正则同时命中 `:191` 十六进制色值 `#E2DCCD`，已核实非时代术语 `E2` 并剔除）
     - `08_world_entities_upgrades_and_lifecycle_atlas.md`：`16` 行命中（独立词元：`T0`:7, `T1`:7, `T2`:11, `T3`:4, `T4`:4）
2. **符文 T0 同态回归**：
   - 命令：`node tests/validate_v154_skill_synergy_t0_parity.mjs`
   - 退出码：**`0`**
   - 关键输出：`ALL 97/97 V15.4 SKILL SYNERGY T0 PARITY CHECKS PASSED.`
3. **源码索引一致性只读检查**：
   - 基线核验：已与 `docs/design/master_consolidation/m0_m1_oa/baselines/pre_m0b_index_check.txt` 对账一致（`已索引: 79 个文件`、`已跳过: 149 个文件`、`警告: 17 个`、71 项索引漂移）。
   - 实时命令：`python scripts/generate_index.py . --src-dirs src --check`
   - 退出码：**`2`**（存在索引漂移）
   - 关键输出：`code-indexer 2.3.0: 只读检查 .`、`已索引: 79 个文件`、`已跳过: 149 个文件`、`警告: 17 个`、`检测到索引漂移`（共 71 项：`INDEX.md`、`_meta.json` 及 69 个 `src_*_index.md`）。本轮不修改源码，不触发索引更新。

### 4.2 五组概念卷 T/E/D 人工判义改名预览（本次未改原卷）

| 概念卷 | 保留项（不改） | 改名预览（上下文替换） | 禁碰边界 |
|---|---|---|---|
| `00_expert_methodology_and_ac_charter.md` | `AC-01～AC-18`、`R-15` 等、`M2A–M6`；符文 `T0–T4` | §1.3.4、§6.3 等历史 `T` 标签按语义拆为 **科技 `E0–E4`** 与 **画面铁律 `D1–D3`** | 不改 `AC` / `R` / 项目里程碑编号、测试层 `T1/T3`、数据键 |
| `01_culture_history_and_tech_tiers.md` | 真实符文稀有度 `T0–T4` | 五档科技表、工业岛叙述与物件注释中的 `T0–T4` 全部改为 **`E0–E4`（Era）** | 不把符文与科技混为一谈 |
| `03_marbles_scenes_ui_and_prompts.md` | 符文配方 `T0–T4` | 三条画面铁律及提示词标题 `T1–T3` 改为 **`D1–D3`（Doctrine）**；例子中制造时代档位改为 **`E0–E4`** | 不改符文合成配方中的 `T` 标签 |
| `07_unified_art_direction_and_readability_stress_test.md` | 符文引用 `T`、测试层 `T1/T3`、材质/地层 ID | 艺术方向、敌弹与压力测试中的铁律互引改 **`D1–D3`**；技术档互引改 **`E0–E4`** | 不改测试层 `T1/T3`、Boss `T5`、资产编码与断言名称 |
| `08_world_entities_upgrades_and_lifecycle_atlas.md` | 实际符文 `T` 与实体状态 | 设施技代、生命周期、武器归属中的技术时代改为 **`E0–E4`** | 不做整库无差别替换；图注与生成说明同步复核 |
