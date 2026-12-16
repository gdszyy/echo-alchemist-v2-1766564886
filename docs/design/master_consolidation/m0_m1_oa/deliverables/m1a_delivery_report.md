# Echo Alchemist M1.A 工程交付与验收记录

记录时间 2026-12-11 16:49:03，本地时区 Asia/Shanghai。

六条指定命令全部退出 0。此记录为工程验证，不代替独立验收或用户业务接受。

## 交付结果

- 同一 60×60 岛承载格坐标、圈层、微时钟、气候、晶态、设施与生态。每 18 行对应一格。物理格保存晶态和能量，角色相由只读投影给出。地图格、角色、城镇和商路连续读取十次，完整世界快照、缓存、时钟及随机游标不变。
- 断供当步退出活网，经同一模拟时钟的休眠宽限后才不可逆矿化为 Beta。开洞、封洞和重开不改变旧矿身份或增加能量。外部活源沉积与旧矿分账。切脉预演给出活网和预计损失，战斗晶脉出现时主动发出 ECA 预警。
- 世界引擎、战役会话、连续行军三处随机源均保存并恢复。35 个世界微时间片对照、12 个真实行军回合对照的首个分歧均为 `null`。另在世界运行 250 步后暂停恢复，再推进 600 步并每 40 步比较完整序列化状态，首个分歧仍为 `null`。重复出口事件不重复推进，真死旧档拒绝恢复。
- 开洞、过线、封洞、抵城和见证有模拟时刻与先后次序。封前存活尾随者保留身份和生命值，离屏沿实际相邻路线尾随，在抵城时重新进入战斗。先清剿、先封后阻断和封前已过线分别对照。见证先记录事实，协防成功不自动产生敌对指控。
- 同圈和跨圈商路按实际安全路径判断，对角线路也不能从被封堵的角隙穿过。库存按聚落记账，发出时扣除货物，商队实际抵达才增加目的地库存。断路保留本地存量并改变报价，复通本身不凭空补货。购买日志按购买 ID 幂等对账。库存单位为可售配给，不是逐品类粮矿账本。

补充观测排除了空数据对照。十二个行军回合中最多出现 3 个活敌、10 个排队生成项、3 个地面掉落和 4 个地形实体，累计拾取 11 个掉落。35 个世界微时间片产生 6 条因果事件，包括 3 次商队送达、2 条知识传承和 1 次商队交战。

## 胜利入口与 M0.B

| 场景 | 实跑断言 |
|---|---|
| 合法 `ring_core` 地标实际击杀阿刻 | R100 前胜利，触发一次结算 |
| 经过 R100 未击杀阿刻 | 不触发胜利 |
| 错误地标的同名阿刻实体 | 不触发胜利，也不记合法击杀 |
| R40 标准局与战役 | 标准局按原规则，战役不按回合胜利 |
| 重复死亡事件 | 不重复结算或登记击杀 |

WP5a 回归 `worldBossKey`、`marchBossEncounterId`、`extractCursor`、晶萃获得与刻录、旧暂停槽重放及账户读取失败。真实 Boss 经现有死亡分发器进入核心监听。结局后的世界变更仍由 M4.A 承担。

## D-01 方案 A 多种子分布

调参前从同 seed 的 200 步预热快照关闭新增浅层源井耗竭，采样引擎步 200–800，每 40 步采样一次。调参后采样 800–1400，同为 16 个样本。两组都通过真实 `stepWorldMicroTick` 推进。开局 `A_ref` 保留预热后实测值，未改成 120。圈层压力是固定代表格的威胁值，不是该圈全域平均。

本次地幔耦合参数保留部分 `mantleSourceStrength=38` 的浅层源井，使其余浅层源井在引擎步 425–599 按坐标分布耗竭。深源锚保留原强度。该机制是参数化地质时序近似，完整过渡段与稳定段序列见下方原始输出。

| seed | 开局 A_ref | 调参前活格均值 / 范围 | 调参后活格均值 / 范围 | 调参后休眠均值 / 最大 | 调参后各圈活格均值 核 / Beta / Alpha / 外围 / 海岸 | 代表格压力 核 / Beta / Alpha / 外围 / 海岸 |
|---|---:|---:|---:|---:|---|---|
| m1a-01 | 378 | 380.19 / 377–383 | 114.94 / 114–118 | 0.06 / 1 | 0.00 / 0.00 / 114.94 / 0.00 / 0.00 | 9.00 / 7.00 / 6.97 / 2.00 / 2.00 |
| m1a-02 | 381 | 379.00 / 377–382 | 113.06 / 113–114 | 0.00 / 0 | 0.00 / 0.00 / 113.00 / 0.06 / 0.00 | 9.00 / 7.00 / 6.96 / 2.00 / 2.00 |
| m1a-03 | 376 | 381.00 / 376–391 | 114.06 / 113–115 | 0.06 / 1 | 0.00 / 0.00 / 114.06 / 0.00 / 0.00 | 9.00 / 7.00 / 6.97 / 2.00 / 2.00 |
| m1a-04 | 376 | 379.06 / 376–382 | 112.31 / 111–115 | 0.00 / 0 | 0.00 / 0.00 / 112.31 / 0.00 / 0.00 | 9.00 / 7.00 / 6.97 / 2.00 / 2.00 |
| m1a-05 | 377 | 380.12 / 377–382 | 119.50 / 119–122 | 0.12 / 1 | 0.00 / 0.00 / 119.50 / 0.00 / 0.00 | 9.00 / 7.00 / 6.96 / 2.00 / 2.00 |
| m1a-06 | 379 | 379.19 / 377–382 | 113.62 / 112–115 | 0.19 / 1 | 0.00 / 0.00 / 113.62 / 0.00 / 0.00 | 9.00 / 7.00 / 6.96 / 2.00 / 2.00 |

测试对每个 seed 校验调参前均值超出 240，调参后窗口均值落在 `50..240`。每个稳定段样本的代表格压力落在 `0..10`，且核心、Beta、Alpha 代表格高于外围代表格。调参前的休眠、地区分布、压力和每个采样值均保留在原始输出。

## 九类原厂设施与 48 个 UID

原厂 UID、已有升级历史和玩家自建遗存分账。WP1 在 70 年和 150 年两次跨世后核对 48 个 UID、深锚坐标、升级历史和自建设施归属。阿刻、门塔与碎矿碾坊不计入这 48 个。

| 类别 | 数量 | UID |
|---|---:|---|
| `fac_mantle_siphon` | 7 | `Y0-SIPHON-01`、`Y0-SIPHON-02`、`Y0-SIPHON-03`、`Y0-SIPHON-04`、`Y0-SIPHON-05`、`Y0-SIPHON-06`、`Y0-SIPHON-07` |
| `fac_relay_tower` | 12 | `Y0-RELAY-01`、`Y0-RELAY-02`、`Y0-RELAY-03`、`Y0-RELAY-04`、`Y0-RELAY-05`、`Y0-RELAY-06`、`Y0-RELAY-07`、`Y0-RELAY-08`、`Y0-RELAY-09`、`Y0-RELAY-10`、`Y0-RELAY-11`、`Y0-RELAY-12` |
| `fac_pinboard` | 5 | `Y0-PIN-01`、`Y0-PIN-02`、`Y0-PIN-03`、`Y0-PIN-04`、`Y0-PIN-05` |
| `fac_fractionator` | 3 | `Y0-FRAC-01`、`Y0-FRAC-02`、`Y0-FRAC-03` |
| `fac_fusion_furnace` | 4 | `Y0-FURN-01`、`Y0-FURN-02`、`Y0-FURN-03`、`Y0-FURN-04` |
| `fac_anvil` | 3 | `Y0-ANVIL-01`、`Y0-ANVIL-02`、`Y0-ANVIL-03` |
| `fac_alchemy_table` | 4 | `Y0-ALCH-01`、`Y0-ALCH-02`、`Y0-ALCH-03`、`Y0-ALCH-04` |
| `fac_trial_rig` | 4 | `Y0-TRIAL-01`、`Y0-TRIAL-02`、`Y0-TRIAL-03`、`Y0-TRIAL-04` |
| `fac_quarantine_pod` | 6 | `Y0-POD-01`、`Y0-POD-02`、`Y0-POD-03`、`Y0-POD-04`、`Y0-POD-05`、`Y0-POD-06` |
| 合计 | 48 | 9 类，UID 不重复 |

## 改动锚点

- 晶脉断供与连通分量，[src/world_sim/crystal_layer.js](../../../../../src/world_sim/crystal_layer.js#L11)。
- 只读角色投影与出口写回，[src/world_sim/campaign/cell_adapter.js](../../../../../src/world_sim/campaign/cell_adapter.js#L121)，[src/world_sim/campaign/cell_adapter.js](../../../../../src/world_sim/campaign/cell_adapter.js#L459)。
- 切断预演与 ECA 预警，[src/world_sim/campaign/alpha_network_telemetry.js](../../../../../src/world_sim/campaign/alpha_network_telemetry.js#L128)，[src/game_phase.js](../../../../../src/game_phase.js#L3064)。
- 世界和会话随机源，[src/world_sim/campaign/world_save_serializer.js](../../../../../src/world_sim/campaign/world_save_serializer.js#L12)，行军游标和战场身份，[src/campaign/world_march_runtime.js](../../../../../src/campaign/world_march_runtime.js#L403)。
- 过线、封堵、抵城记录及尾随实体，[src/world_sim/campaign/fog_clues_legend.js](../../../../../src/world_sim/campaign/fog_clues_legend.js#L222)，[src/world_march/continuous_march_engine.js](../../../../../src/world_march/continuous_march_engine.js#L600)。
- 物理商路和库存，[src/world_sim/campaign/fog_clues_legend.js](../../../../../src/world_sim/campaign/fog_clues_legend.js#L485)，[src/world_sim/campaign/fog_clues_legend.js](../../../../../src/world_sim/campaign/fog_clues_legend.js#L508)，城镇报价和购买对账，[src/world_march/settlement_town_adapter.js](../../../../../src/world_march/settlement_town_adapter.js#L24)，[src/ui/run_shop.js](../../../../../src/ui/run_shop.js#L73)。
- 阿刻合法击杀及监听，[src/campaign/world_march_runtime.js](../../../../../src/campaign/world_march_runtime.js#L133)，[src/core.js](../../../../../src/core.js#L626)。
- 多种子与路线对照，[tests/validate_campaign_wp1_world_sim.mjs](../../../../../tests/validate_campaign_wp1_world_sim.mjs#L551)，真实行军恢复，[tests/validate_campaign_wp5a_runtime.mjs](../../../../../tests/validate_campaign_wp5a_runtime.mjs#L1331)。

## 命令结果

| 命令 | 退出码 | 耗时 |
|---|---:|---:|
| `node tests/validate_world_sim.mjs` | 0 | 11.6 秒 |
| `node tests/validate_world_march_phase1.mjs` | 0 | 24.6 秒 |
| `node tests/validate_world_march_phase2_3.mjs` | 0 | 6.2 秒 |
| `node tests/validate_world_march_phase4.mjs` | 0 | 7.2 秒 |
| `node tests/validate_campaign_wp1_world_sim.mjs` | 0 | 178.5 秒 |
| `node tests/validate_campaign_wp5a_runtime.mjs` | 0 | 35.1 秒 |
| `node tests/validate_campaign_wp3_march_friction.mjs` | 0 | 2.3 秒 |
| `node tests/validate_campaign_wp5c_ui_controllers.mjs` | 0 | 4.6 秒 |
| `node tests/ui_adversarial_gate.mjs` | 1 | 0.1 秒 |

前六行为用户指定命令。WP3 与 WP5c 为额外回归。UI 对抗门是额外检查，唯一失败项为 G6 伤害飘字或水平空带死弹消除，涉及本批白名单外的既有代码，不能视为移动端 UI 全门通过。
日志中的 `Campaign run is closed after true death` 是测试主动恢复真死旧档时的预期拒绝。Node 的模块类型与资源清单回退警告均保留原样。

## 仍需协调的边界

- `sealAlphaBreach` 已实现并由真实行军测试调用，但当前地图控制器没有玩家触发封洞的入口。本次不拥有该控制器写入权，不能把 API 验证说成玩家已能从界面操作。
- 只读自动索引检查 `python scripts/generate_index.py . --src-dirs src --check` 退出 1，检测到全仓多文件漂移，包含本批源码。自动索引目录不在明确授权写入范围，未修改索引。
- 白名单内已跟踪源码的 `git diff --check` 退出 0。全仓该命令退出 1，两个既有 campaign 设计文档含尾随空格，均不在本次写入范围。
- 当前宿主未发现向既有 `@coordinator` 发送消息的入口，活动协作树只有当前执行者。本报告已落盘，但没有该接收方的送达回执。
- 本批成果保留在用户指定工作树，未执行 Git 写操作，未触碰 `d:\aibet`，未删除 `scratch/`，也未启动本地服务。工作区仍有其他批次或历史未提交改动，下方原样列出，不推定其归属。

## 当前工作区状态

```text
## refactor/v9-milestone1...origin/refactor/v9-milestone1
 M docs/design/campaign/01_overall_story_arc_and_npcs.md
 M docs/design/campaign/02_100f_level_design_and_campaign.md
 M docs/design/concept_bible/05_society_ecology_daily_life_and_characters.md
 M docs/design/concept_bible/06_redteam_adversarial_audit.md
 M pwa_asset_manifest.json
 M scripts/build_pwa_manifest.mjs
 M src/calc_utils.js
 M src/campaign/eca_companion.js
 M src/combat/ammo_refinement.js
 M src/combat/attribute_scaling.js
 M src/combat/collision.js
 M src/combat/projectile_recipe.js
 M src/combat/rune_forging.js
 M src/combat/trajectory_guard.js
 M src/combat_system.js
 M src/config.js
 M src/core.js
 M src/data/narrative_fragments.js
 M src/entities.js
 M src/entities/enemy.js
 M src/entities/projectile.js
 M src/game_phase.js
 M src/game_system.js
 M src/plinko_fusion.js
 M src/spawn_system.js
 M src/systems.js
 M src/ui/game_over.js
 M src/ui/hud.js
 M src/ui/progressive_disclosure.js
 M src/ui/run_shop.js
 M src/ui/rune_anvil_ui.js
 M src/ui/rune_launcher.js
 M src/ui/shop.js
 M src/ui/workshop_hall_ui.js
 M src/ui_system.js
 M src/world_sim/cell.js
 M src/world_sim/crystal_layer.js
 M src/world_sim/params.js
 M tests/validate_v160_campaign_curve.mjs
 M tests/validate_v171_patrol_sword_scaling_condense_specials.mjs
 M tests/validate_v172_cap50_perks_affix_fibvenom_scatter20.mjs
?? docs/design/_audit_parts/
?? docs/design/campaign/03_dynamic_world_ecosystem_charter_and_ac.md
?? docs/design/campaign/04_crystal_physics_and_island_canon.md
?? docs/design/campaign/05_dynamic_world_sim_and_legend_ecology.md
?? docs/design/campaign/06_ring_progression_bosses_and_emergent_campaign.md
?? docs/design/campaign/07_opus_heterogeneous_acceptance_report.md
?? docs/design/diegetic_ui_art_bible.md
?? docs/design/master_consolidation/
?? docs/design/v17_facility_upgrade_system.md
?? docs/design/v17_mechanics_pacing_director_audit.md
?? docs/design/v17_ui_ux_vfx_craft_audit.md
?? docs/design/workshop_roundtable_diegetic_blueprint.md
?? docs/design/world-march/
?? scratch/
?? scripts/build_workshop_hero_scene.py
?? src/campaign/campaign_meta_economy.js
?? src/campaign/campaign_meta_talents.js
?? src/campaign/world_march_runtime.js
?? src/ui/cross_era_cutscene_ui.js
?? src/ui/settlement_town_controller.js
?? src/ui/world_map_controller.js
?? src/world_march/
?? src/world_sim/campaign/
?? tests/master_projectile_fate_acceptance.mjs
?? tests/validate_campaign_wp1_world_sim.mjs
?? tests/validate_campaign_wp2_economy.mjs
?? tests/validate_campaign_wp3_march_friction.mjs
?? tests/validate_campaign_wp4_disclosure_narrative.mjs
?? tests/validate_campaign_wp5a_runtime.mjs
?? tests/validate_campaign_wp5b_live_scaling.mjs
?? tests/validate_campaign_wp5c_ui_controllers.mjs
?? tests/validate_world_march_phase1.mjs
?? tests/validate_world_march_phase2_3.mjs
?? tests/validate_world_march_phase4.mjs
?? tools/pixel_art/workshop_diegetic_benchmark.html
?? tools/world_march_lab/
```

## 实跑命令的完整原始输出

### `node tests/validate_world_sim.mjs`

退出码 `0`，耗时 11.5 秒。

```text
===================================================
  World Sim (src/world_sim) smoke + contract checks
===================================================

[1] Runtime smoke (200 ticks)

    (info) thunderstorm seen: false, beta-degradation seen: true, land extent first changed at tick 3

[2] Crystal disaster topology


[3] Static contracts


===================================================
  Result: 121 passed, 0 failed
===================================================
```

### `node tests/validate_world_march_phase1.mjs`

退出码 `0`，耗时 24.6 秒。

```text
(node:15008) [MODULE_TYPELESS_PACKAGE_JSON] Warning: Module type of file:///D:/_project/echo-alchemist-v2-1766564886/src/world_sim/campaign/constants.js is not specified and it doesn't parse as CommonJS.
Reparsing as ES module because module syntax was detected. This incurs a performance overhead.
To eliminate this warning, add "type": "module" to \\?\D:\_project\echo-alchemist-v2-1766564886\package.json.
(Use `node --trace-warnings ...` to show where the warning was created)
[enemy_visual_assets] manifest 加载失败，使用内嵌默认值: Failed to parse URL from assets/sprites/enemies/enemy_sprite_manifest.json
[validate_world_march_phase1] Running...
  [PASS] 1. 60x60km initial crystals, multi-human & adaptive bio ecosystem verified
  [PASS] 2. 48-facility year0_canon conservation across 5 cross-era evolutions verified
  [PASS] 3. 3D orthogonal status & zero-spontaneous-upgrade invariants verified
  [PASS] 4. Bounded plate drift, deep anchor immobility & P2-b buried portable fallback verified
  [PASS] 5. 17/17 Boss ecology, run-uniqueness, hijack gate & ring_beta zero-firearms verified
  [PASS] 6. 4-state fog, tuning-key noise tradeoff & 6 sensory clue channels verified
  [PASS] 7. Real caravan agents & bottom-up emergent legend lifecycles verified
  [PASS] 8. Secondary unlock decoupling (metaUnlockedBlueprints vs per-run re-assembly) verified
  [PASS] 9. Enter/ExitCellContract closed-loop & zero-mutation read projection verified
  [PASS] 10. Asymmetric micro-plate relief, atmospheric convection climate & cross-era tectonic deformation verified
  [PASS] 11. 4-stage century solver (145ms): village exodus vs citadel endurance & 6-plate seams verified
  [PASS] 12. Beta->Civ conversion threshold (civ>=0.45), fractional mining & Alpha intrusion verified
  [PASS] 13. 8-era boom-bust ecological equilibrium verified (bio=5.7%, settlements=8, thriving=6)
  [PASS] 14. 12-check logic audit (PASS 12/12) & traceable story digest (6 eras) verified
  [PASS] 15. Legend valence/hostility, excavation dead_text revival & cognitive inheritance verified
[validate_world_march_phase1] ALL 15/15 PASSED!
(node:15008) ExperimentalWarning: localStorage is not available because --localstorage-file was not provided.
```

### `node tests/validate_world_march_phase2_3.mjs`

退出码 `0`，耗时 6.2 秒。

```text
(node:64800) [MODULE_TYPELESS_PACKAGE_JSON] Warning: Module type of file:///D:/_project/echo-alchemist-v2-1766564886/src/world_sim/campaign/campaign_world_session.js is not specified and it doesn't parse as CommonJS.
Reparsing as ES module because module syntax was detected. This incurs a performance overhead.
To eliminate this warning, add "type": "module" to \\?\D:\_project\echo-alchemist-v2-1766564886\package.json.
(Use `node --trace-warnings ...` to show where the warning was created)
[enemy_visual_assets] manifest 加载失败，使用内嵌默认值: Failed to parse URL from assets/sprites/enemies/enemy_sprite_manifest.json
[validate_world_march_phase2_3] Running...
  [PASS] 1. 0-1 BFS deadlock-free stress (1000 runs w/ 2x2 shelter) & dynamic obstacle guard verified
  [PASS] 2. 7x10 soft-resist floor (>=0.65x), 4 reactions & cell resonances verified
  [PASS] 3. Zero-displacement 4 alternatives, 2-turn stagger immunity & hijack verified
  [PASS] 4. Normal advance (1~2 rows) & defense-line safety clamp verified
  [PASS] 5. Clear-surge march (4~6 rows/turn, multi-turn per 1km cell) & auto-pickup verified
  [PASS] 6. Hard-brake (boss & town) & momentum conversion verified
  [PASS] 7. Flank telegraph, safe row band [1,4], cap <=2 & 3-step anti-stuck verified
  [PASS] 8. Phase 1 + Phase 2 end-to-end 18-row cell march & visited fog sync verified
[validate_world_march_phase2_3] ALL 8/8 PASSED!
(node:64800) ExperimentalWarning: localStorage is not available because --localstorage-file was not provided.
```

### `node tests/validate_world_march_phase4.mjs`

退出码 `0`，耗时 7.2 秒。

```text
(node:35768) [MODULE_TYPELESS_PACKAGE_JSON] Warning: Module type of file:///D:/_project/echo-alchemist-v2-1766564886/src/world_sim/cell.js is not specified and it doesn't parse as CommonJS.
Reparsing as ES module because module syntax was detected. This incurs a performance overhead.
To eliminate this warning, add "type": "module" to \\?\D:\_project\echo-alchemist-v2-1766564886\package.json.
(Use `node --trace-warnings ...` to show where the warning was created)
[enemy_visual_assets] manifest 加载失败，使用内嵌默认值: Failed to parse URL from assets/sprites/enemies/enemy_sprite_manifest.json
[PASS] Test 1: WorldSaveSerializer round-trip (2454.2 KB, 0 Cell pollution, post-restore PASS 12/12)
[PASS] Test 2: CombatMarchAdapter (4/4 entities, zeroFirearms=true, reactions=combustion+spore_chain_ignition)
[PASS] Test 3: SettlementTownAdapter (priceMult 0.95 -> 0.82, compass=1)
[PASS] Test 4: 4-Era cognitive inheritance (active=5, nonZeroDomains=17, folklore+=9, audit=PASS 12/12)
[PASS] Test 5: Zero banned sister-library terms across all Phase 4 & Lab files

ALL PHASE 4 TESTS PASSED (5/5)
(node:35768) ExperimentalWarning: localStorage is not available because --localstorage-file was not provided.
```

### `node tests/validate_campaign_wp1_world_sim.mjs`

退出码 `0`，耗时 178.5 秒。

```text
(node:75608) [MODULE_TYPELESS_PACKAGE_JSON] Warning: Module type of file:///D:/_project/echo-alchemist-v2-1766564886/src/world_sim/cell.js is not specified and it doesn't parse as CommonJS.
Reparsing as ES module because module syntax was detected. This incurs a performance overhead.
To eliminate this warning, add "type": "module" to \\?\D:\_project\echo-alchemist-v2-1766564886\package.json.
(Use `node --trace-warnings ...` to show where the warning was created)
[enemy_visual_assets] manifest 加载失败，使用内嵌默认值: Failed to parse URL from assets/sprites/enemies/enemy_sprite_manifest.json
[PASS] AC-1: Conduit cut -> dormant grace -> BETA collapse & factor drop (0.9709 -> 0.9656)
[PASS] AC-2: Boss defeat writeback, 60x60 center & lossless save/restore (0 Cell pollution)
[PASS] M1.A ten repeated reads preserve the complete saved world and random cursors
[PASS] M1.A opening, sealing, reopening and saving preserve the original Beta mineral
[PASS] M1.A disconnected charged node leaves the live network immediately, then mineralizes irreversibly
[PASS] M1.A external live deposition keeps the original Beta identity and spends source energy
M1A_FIRST_DIFFERENCE null
[PASS] M1.A world and session RNG continuation, world events and duplicate exit delivery
[PASS] M1.A route-dependent stock, pricing, delivery/replay and timed pre-seal followers
M1A_FACTORY_UIDS {"fac_mantle_siphon":["Y0-SIPHON-01","Y0-SIPHON-02","Y0-SIPHON-03","Y0-SIPHON-04","Y0-SIPHON-05","Y0-SIPHON-06","Y0-SIPHON-07"],"fac_relay_tower":["Y0-RELAY-01","Y0-RELAY-02","Y0-RELAY-03","Y0-RELAY-04","Y0-RELAY-05","Y0-RELAY-06","Y0-RELAY-07","Y0-RELAY-08","Y0-RELAY-09","Y0-RELAY-10","Y0-RELAY-11","Y0-RELAY-12"],"fac_pinboard":["Y0-PIN-01","Y0-PIN-02","Y0-PIN-03","Y0-PIN-04","Y0-PIN-05"],"fac_fractionator":["Y0-FRAC-01","Y0-FRAC-02","Y0-FRAC-03"],"fac_fusion_furnace":["Y0-FURN-01","Y0-FURN-02","Y0-FURN-03","Y0-FURN-04"],"fac_anvil":["Y0-ANVIL-01","Y0-ANVIL-02","Y0-ANVIL-03"],"fac_alchemy_table":["Y0-ALCH-01","Y0-ALCH-02","Y0-ALCH-03","Y0-ALCH-04"],"fac_trial_rig":["Y0-TRIAL-01","Y0-TRIAL-02","Y0-TRIAL-03","Y0-TRIAL-04"],"fac_quarantine_pod":["Y0-POD-01","Y0-POD-02","Y0-POD-03","Y0-POD-04","Y0-POD-05","Y0-POD-06"]}
[PASS] M1.A 48 original UIDs, anchored facility, upgrade history and player legacy survive 70 + 150 years
M1A_D01_BASELINE {"seed":"m1a-01","ref":378,"window":"200–800","samples":[{"tick":200,"active":378,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":378,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":5.72,"ring_outer":2,"ring_coast":2}},{"tick":240,"active":377,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":377,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":5.62,"ring_outer":2,"ring_coast":2}},{"tick":280,"active":378,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":378,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":5.62,"ring_outer":2,"ring_coast":2}},{"tick":320,"active":380,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":380,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":5.61,"ring_outer":2,"ring_coast":2}},{"tick":360,"active":381,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":381,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":5.54,"ring_outer":2,"ring_coast":2}},{"tick":400,"active":379,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":379,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":5.53,"ring_outer":2,"ring_coast":2}},{"tick":440,"active":381,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":381,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":5.56,"ring_outer":2,"ring_coast":2}},{"tick":480,"active":383,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":383,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":5.57,"ring_outer":2,"ring_coast":2}},{"tick":520,"active":382,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":382,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":5.52,"ring_outer":2,"ring_coast":2}},{"tick":560,"active":382,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":382,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":5.45,"ring_outer":2,"ring_coast":2}},{"tick":600,"active":382,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":382,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":5.49,"ring_outer":2,"ring_coast":2}},{"tick":640,"active":380,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":380,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":5.47,"ring_outer":2,"ring_coast":2}},{"tick":680,"active":380,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":380,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":5.45,"ring_outer":2,"ring_coast":2}},{"tick":720,"active":380,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":380,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":5.46,"ring_outer":2,"ring_coast":2}},{"tick":760,"active":381,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":381,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":5.48,"ring_outer":2,"ring_coast":2}},{"tick":800,"active":379,"dormant":1,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":379,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":5.48,"ring_outer":2,"ring_coast":2}}],"meanActive":380.1875,"minActive":377,"maxActive":383,"meanDormant":0.0625,"maxDormant":1,"meanByRing":{"ring_core":0,"ring_beta":0,"ring_alpha":380.1875,"ring_outer":0,"ring_coast":0},"samplePressureByRing":{"ring_core":9,"ring_beta":7,"ring_alpha":5.535625000000001,"ring_outer":2,"ring_coast":2}}
M1A_D01 {"seed":"m1a-01","ref":378,"start":{"tick":200,"active":378,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":378,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":5.72,"ring_outer":2,"ring_coast":2}},"transition":[{"tick":400,"active":379,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":379,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":5.53,"ring_outer":2,"ring_coast":2}},{"tick":440,"active":381,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":381,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":5.54,"ring_outer":2,"ring_coast":2}},{"tick":480,"active":330,"dormant":2,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":330,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":5.37,"ring_outer":2,"ring_coast":2}},{"tick":520,"active":257,"dormant":5,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":257,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":5.35,"ring_outer":2,"ring_coast":2}},{"tick":560,"active":197,"dormant":2,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":197,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":5.5,"ring_outer":2,"ring_coast":2}},{"tick":600,"active":125,"dormant":6,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":125,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":5.47,"ring_outer":2,"ring_coast":2}},{"tick":640,"active":114,"dormant":1,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":114,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":5.46,"ring_outer":2,"ring_coast":2}},{"tick":680,"active":114,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":114,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":6.71,"ring_outer":2,"ring_coast":2}},{"tick":720,"active":114,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":114,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":6.97,"ring_outer":2,"ring_coast":2}},{"tick":760,"active":115,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":115,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":6.97,"ring_outer":2,"ring_coast":2}}],"stableSamples":[{"tick":800,"active":114,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":114,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":6.98,"ring_outer":2,"ring_coast":2}},{"tick":840,"active":114,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":114,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":6.97,"ring_outer":2,"ring_coast":2}},{"tick":880,"active":114,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":114,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":6.97,"ring_outer":2,"ring_coast":2}},{"tick":920,"active":114,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":114,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":6.97,"ring_outer":2,"ring_coast":2}},{"tick":960,"active":115,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":115,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":6.97,"ring_outer":2,"ring_coast":2}},{"tick":1000,"active":118,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":118,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":6.98,"ring_outer":2,"ring_coast":2}},{"tick":1040,"active":115,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":115,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":6.97,"ring_outer":2,"ring_coast":2}},{"tick":1080,"active":115,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":115,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":6.97,"ring_outer":2,"ring_coast":2}},{"tick":1120,"active":115,"dormant":1,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":115,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":6.97,"ring_outer":2,"ring_coast":2}},{"tick":1160,"active":115,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":115,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":6.97,"ring_outer":2,"ring_coast":2}},{"tick":1200,"active":115,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":115,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":6.97,"ring_outer":2,"ring_coast":2}},{"tick":1240,"active":115,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":115,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":6.97,"ring_outer":2,"ring_coast":2}},{"tick":1280,"active":115,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":115,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":6.97,"ring_outer":2,"ring_coast":2}},{"tick":1320,"active":115,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":115,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":6.97,"ring_outer":2,"ring_coast":2}},{"tick":1360,"active":115,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":115,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":6.97,"ring_outer":2,"ring_coast":2}},{"tick":1400,"active":115,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":115,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":6.97,"ring_outer":2,"ring_coast":2}}],"window":"800–1400","samples":16,"meanActive":114.9375,"minActive":114,"maxActive":118,"meanDormant":0.0625,"maxDormant":1,"meanByRing":{"ring_core":0,"ring_beta":0,"ring_alpha":114.9375,"ring_outer":0,"ring_coast":0},"samplePressureByRing":{"ring_core":9,"ring_beta":7,"ring_alpha":6.9712499999999995,"ring_outer":2,"ring_coast":2}}
M1A_D01_BASELINE {"seed":"m1a-02","ref":381,"window":"200–800","samples":[{"tick":200,"active":381,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":381,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":5.69,"ring_outer":2,"ring_coast":2}},{"tick":240,"active":378,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":378,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":5.65,"ring_outer":2,"ring_coast":2}},{"tick":280,"active":379,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":379,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":5.62,"ring_outer":2,"ring_coast":2}},{"tick":320,"active":379,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":379,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":5.65,"ring_outer":2,"ring_coast":2}},{"tick":360,"active":380,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":380,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":5.67,"ring_outer":2,"ring_coast":2}},{"tick":400,"active":382,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":382,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":5.67,"ring_outer":2,"ring_coast":2}},{"tick":440,"active":377,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":377,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":5.63,"ring_outer":2,"ring_coast":2}},{"tick":480,"active":378,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":378,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":5.6,"ring_outer":2,"ring_coast":2}},{"tick":520,"active":377,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":377,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":5.57,"ring_outer":2,"ring_coast":2}},{"tick":560,"active":379,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":379,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":5.58,"ring_outer":2,"ring_coast":2}},{"tick":600,"active":378,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":378,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":5.6,"ring_outer":2,"ring_coast":2}},{"tick":640,"active":381,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":381,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":5.58,"ring_outer":2,"ring_coast":2}},{"tick":680,"active":377,"dormant":1,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":377,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":5.57,"ring_outer":2,"ring_coast":2}},{"tick":720,"active":379,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":379,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":5.63,"ring_outer":2,"ring_coast":2}},{"tick":760,"active":380,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":380,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":5.62,"ring_outer":2,"ring_coast":2}},{"tick":800,"active":379,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":379,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":5.64,"ring_outer":2,"ring_coast":2}}],"meanActive":379,"minActive":377,"maxActive":382,"meanDormant":0.0625,"maxDormant":1,"meanByRing":{"ring_core":0,"ring_beta":0,"ring_alpha":379,"ring_outer":0,"ring_coast":0},"samplePressureByRing":{"ring_core":9,"ring_beta":7,"ring_alpha":5.623125000000001,"ring_outer":2,"ring_coast":2}}
M1A_D01 {"seed":"m1a-02","ref":381,"start":{"tick":200,"active":381,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":381,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":5.69,"ring_outer":2,"ring_coast":2}},"transition":[{"tick":400,"active":382,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":382,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":5.67,"ring_outer":2,"ring_coast":2}},{"tick":440,"active":377,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":377,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":5.62,"ring_outer":2,"ring_coast":2}},{"tick":480,"active":318,"dormant":4,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":318,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":5.34,"ring_outer":2,"ring_coast":2}},{"tick":520,"active":266,"dormant":1,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":266,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":5.26,"ring_outer":2,"ring_coast":2}},{"tick":560,"active":195,"dormant":5,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":195,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":5.47,"ring_outer":2,"ring_coast":2}},{"tick":600,"active":127,"dormant":4,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":127,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":5.32,"ring_outer":2,"ring_coast":2}},{"tick":640,"active":119,"dormant":1,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":119,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":5.59,"ring_outer":2,"ring_coast":2}},{"tick":680,"active":115,"dormant":1,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":115,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":6.3,"ring_outer":2,"ring_coast":2}},{"tick":720,"active":115,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":115,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":6.96,"ring_outer":2,"ring_coast":2}},{"tick":760,"active":114,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":114,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":6.95,"ring_outer":2,"ring_coast":2}}],"stableSamples":[{"tick":800,"active":114,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":113,"ring_outer":1,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":6.97,"ring_outer":2,"ring_coast":2}},{"tick":840,"active":113,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":113,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":6.95,"ring_outer":2,"ring_coast":2}},{"tick":880,"active":113,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":113,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":6.96,"ring_outer":2,"ring_coast":2}},{"tick":920,"active":113,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":113,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":6.97,"ring_outer":2,"ring_coast":2}},{"tick":960,"active":113,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":113,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":6.97,"ring_outer":2,"ring_coast":2}},{"tick":1000,"active":113,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":113,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":6.96,"ring_outer":2,"ring_coast":2}},{"tick":1040,"active":113,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":113,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":6.96,"ring_outer":2,"ring_coast":2}},{"tick":1080,"active":113,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":113,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":6.96,"ring_outer":2,"ring_coast":2}},{"tick":1120,"active":113,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":113,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":6.97,"ring_outer":2,"ring_coast":2}},{"tick":1160,"active":113,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":113,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":6.97,"ring_outer":2,"ring_coast":2}},{"tick":1200,"active":113,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":113,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":6.97,"ring_outer":2,"ring_coast":2}},{"tick":1240,"active":113,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":113,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":6.96,"ring_outer":2,"ring_coast":2}},{"tick":1280,"active":113,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":113,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":6.96,"ring_outer":2,"ring_coast":2}},{"tick":1320,"active":113,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":113,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":6.96,"ring_outer":2,"ring_coast":2}},{"tick":1360,"active":113,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":113,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":6.96,"ring_outer":2,"ring_coast":2}},{"tick":1400,"active":113,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":113,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":6.95,"ring_outer":2,"ring_coast":2}}],"window":"800–1400","samples":16,"meanActive":113.0625,"minActive":113,"maxActive":114,"meanDormant":0,"maxDormant":0,"meanByRing":{"ring_core":0,"ring_beta":0,"ring_alpha":113,"ring_outer":0.0625,"ring_coast":0},"samplePressureByRing":{"ring_core":9,"ring_beta":7,"ring_alpha":6.962499999999999,"ring_outer":2,"ring_coast":2}}
M1A_D01_BASELINE {"seed":"m1a-03","ref":376,"window":"200–800","samples":[{"tick":200,"active":376,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":376,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":5.45,"ring_outer":2,"ring_coast":2}},{"tick":240,"active":378,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":378,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":5.45,"ring_outer":2,"ring_coast":2}},{"tick":280,"active":383,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":383,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":5.47,"ring_outer":2,"ring_coast":2}},{"tick":320,"active":381,"dormant":1,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":381,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":5.47,"ring_outer":2,"ring_coast":2}},{"tick":360,"active":383,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":383,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":5.5,"ring_outer":2,"ring_coast":2}},{"tick":400,"active":381,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":381,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":5.51,"ring_outer":2,"ring_coast":2}},{"tick":440,"active":384,"dormant":1,"rings":{"ring_core":0,"ring_beta":1,"ring_alpha":383,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":5.56,"ring_outer":2,"ring_coast":2}},{"tick":480,"active":379,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":379,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":5.54,"ring_outer":2,"ring_coast":2}},{"tick":520,"active":379,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":379,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":5.51,"ring_outer":2,"ring_coast":2}},{"tick":560,"active":380,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":380,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":5.54,"ring_outer":2,"ring_coast":2}},{"tick":600,"active":380,"dormant":1,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":380,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":5.58,"ring_outer":2,"ring_coast":2}},{"tick":640,"active":391,"dormant":2,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":391,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":5.6,"ring_outer":2,"ring_coast":2}},{"tick":680,"active":380,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":380,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":5.54,"ring_outer":2,"ring_coast":2}},{"tick":720,"active":380,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":380,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":5.52,"ring_outer":2,"ring_coast":2}},{"tick":760,"active":380,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":380,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":5.54,"ring_outer":2,"ring_coast":2}},{"tick":800,"active":381,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":381,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":5.61,"ring_outer":2,"ring_coast":2}}],"meanActive":381,"minActive":376,"maxActive":391,"meanDormant":0.3125,"maxDormant":2,"meanByRing":{"ring_core":0,"ring_beta":0.0625,"ring_alpha":380.9375,"ring_outer":0,"ring_coast":0},"samplePressureByRing":{"ring_core":9,"ring_beta":7,"ring_alpha":5.524375,"ring_outer":2,"ring_coast":2}}
M1A_D01 {"seed":"m1a-03","ref":376,"start":{"tick":200,"active":376,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":376,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":5.45,"ring_outer":2,"ring_coast":2}},"transition":[{"tick":400,"active":381,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":381,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":5.51,"ring_outer":2,"ring_coast":2}},{"tick":440,"active":382,"dormant":3,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":382,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":5.54,"ring_outer":2,"ring_coast":2}},{"tick":480,"active":324,"dormant":1,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":324,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":5.4,"ring_outer":2,"ring_coast":2}},{"tick":520,"active":264,"dormant":1,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":264,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":5.37,"ring_outer":2,"ring_coast":2}},{"tick":560,"active":196,"dormant":3,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":196,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":5.38,"ring_outer":2,"ring_coast":2}},{"tick":600,"active":123,"dormant":5,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":123,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":5.26,"ring_outer":2,"ring_coast":2}},{"tick":640,"active":117,"dormant":2,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":117,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":5.42,"ring_outer":2,"ring_coast":2}},{"tick":680,"active":114,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":114,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":5.87,"ring_outer":2,"ring_coast":2}},{"tick":720,"active":113,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":113,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":6.96,"ring_outer":2,"ring_coast":2}},{"tick":760,"active":113,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":113,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":6.97,"ring_outer":2,"ring_coast":2}}],"stableSamples":[{"tick":800,"active":113,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":113,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":6.97,"ring_outer":2,"ring_coast":2}},{"tick":840,"active":115,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":115,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":6.97,"ring_outer":2,"ring_coast":2}},{"tick":880,"active":113,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":113,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":6.99,"ring_outer":2,"ring_coast":2}},{"tick":920,"active":113,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":113,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":6.97,"ring_outer":2,"ring_coast":2}},{"tick":960,"active":114,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":114,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":6.97,"ring_outer":2,"ring_coast":2}},{"tick":1000,"active":114,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":114,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":6.97,"ring_outer":2,"ring_coast":2}},{"tick":1040,"active":114,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":114,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":6.98,"ring_outer":2,"ring_coast":2}},{"tick":1080,"active":114,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":114,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":6.97,"ring_outer":2,"ring_coast":2}},{"tick":1120,"active":114,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":114,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":6.97,"ring_outer":2,"ring_coast":2}},{"tick":1160,"active":114,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":114,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":6.97,"ring_outer":2,"ring_coast":2}},{"tick":1200,"active":115,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":115,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":6.97,"ring_outer":2,"ring_coast":2}},{"tick":1240,"active":114,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":114,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":6.97,"ring_outer":2,"ring_coast":2}},{"tick":1280,"active":114,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":114,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":6.98,"ring_outer":2,"ring_coast":2}},{"tick":1320,"active":114,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":114,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":6.97,"ring_outer":2,"ring_coast":2}},{"tick":1360,"active":115,"dormant":1,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":115,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":6.97,"ring_outer":2,"ring_coast":2}},{"tick":1400,"active":115,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":115,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":6.97,"ring_outer":2,"ring_coast":2}}],"window":"800–1400","samples":16,"meanActive":114.0625,"minActive":113,"maxActive":115,"meanDormant":0.0625,"maxDormant":1,"meanByRing":{"ring_core":0,"ring_beta":0,"ring_alpha":114.0625,"ring_outer":0,"ring_coast":0},"samplePressureByRing":{"ring_core":9,"ring_beta":7,"ring_alpha":6.972499999999999,"ring_outer":2,"ring_coast":2}}
M1A_D01_BASELINE {"seed":"m1a-04","ref":376,"window":"200–800","samples":[{"tick":200,"active":376,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":376,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":5.68,"ring_outer":2,"ring_coast":2}},{"tick":240,"active":377,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":377,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":5.67,"ring_outer":2,"ring_coast":2}},{"tick":280,"active":377,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":377,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":5.67,"ring_outer":2,"ring_coast":2}},{"tick":320,"active":378,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":378,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":5.71,"ring_outer":2,"ring_coast":2}},{"tick":360,"active":378,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":378,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":5.73,"ring_outer":2,"ring_coast":2}},{"tick":400,"active":379,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":379,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":5.71,"ring_outer":2,"ring_coast":2}},{"tick":440,"active":379,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":379,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":5.73,"ring_outer":2,"ring_coast":2}},{"tick":480,"active":379,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":379,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":5.82,"ring_outer":2,"ring_coast":2}},{"tick":520,"active":382,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":382,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":5.83,"ring_outer":2,"ring_coast":2}},{"tick":560,"active":382,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":382,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":5.75,"ring_outer":2,"ring_coast":2}},{"tick":600,"active":382,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":382,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":5.75,"ring_outer":2,"ring_coast":2}},{"tick":640,"active":380,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":380,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":5.79,"ring_outer":2,"ring_coast":2}},{"tick":680,"active":379,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":379,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":5.81,"ring_outer":2,"ring_coast":2}},{"tick":720,"active":379,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":379,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":5.82,"ring_outer":2,"ring_coast":2}},{"tick":760,"active":379,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":379,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":5.8,"ring_outer":2,"ring_coast":2}},{"tick":800,"active":379,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":379,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":5.79,"ring_outer":2,"ring_coast":2}}],"meanActive":379.0625,"minActive":376,"maxActive":382,"meanDormant":0,"maxDormant":0,"meanByRing":{"ring_core":0,"ring_beta":0,"ring_alpha":379.0625,"ring_outer":0,"ring_coast":0},"samplePressureByRing":{"ring_core":9,"ring_beta":7,"ring_alpha":5.75375,"ring_outer":2,"ring_coast":2}}
M1A_D01 {"seed":"m1a-04","ref":376,"start":{"tick":200,"active":376,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":376,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":5.68,"ring_outer":2,"ring_coast":2}},"transition":[{"tick":400,"active":379,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":379,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":5.71,"ring_outer":2,"ring_coast":2}},{"tick":440,"active":379,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":379,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":5.71,"ring_outer":2,"ring_coast":2}},{"tick":480,"active":335,"dormant":2,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":335,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":5.47,"ring_outer":2,"ring_coast":2}},{"tick":520,"active":255,"dormant":2,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":255,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":5.22,"ring_outer":2,"ring_coast":2}},{"tick":560,"active":199,"dormant":5,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":199,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":5.37,"ring_outer":2,"ring_coast":2}},{"tick":600,"active":121,"dormant":2,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":121,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":5.26,"ring_outer":2,"ring_coast":2}},{"tick":640,"active":113,"dormant":2,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":113,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":6.4,"ring_outer":2,"ring_coast":2}},{"tick":680,"active":113,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":113,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":6.99,"ring_outer":2,"ring_coast":2}},{"tick":720,"active":112,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":111,"ring_outer":1,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":6.97,"ring_outer":2,"ring_coast":2}},{"tick":760,"active":111,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":111,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":6.96,"ring_outer":2,"ring_coast":2}}],"stableSamples":[{"tick":800,"active":111,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":111,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":6.96,"ring_outer":2,"ring_coast":2}},{"tick":840,"active":111,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":111,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":6.97,"ring_outer":2,"ring_coast":2}},{"tick":880,"active":111,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":111,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":6.97,"ring_outer":2,"ring_coast":2}},{"tick":920,"active":111,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":111,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":6.97,"ring_outer":2,"ring_coast":2}},{"tick":960,"active":111,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":111,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":6.98,"ring_outer":2,"ring_coast":2}},{"tick":1000,"active":111,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":111,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":6.96,"ring_outer":2,"ring_coast":2}},{"tick":1040,"active":111,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":111,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":6.97,"ring_outer":2,"ring_coast":2}},{"tick":1080,"active":113,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":113,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":6.96,"ring_outer":2,"ring_coast":2}},{"tick":1120,"active":113,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":113,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":6.99,"ring_outer":2,"ring_coast":2}},{"tick":1160,"active":113,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":113,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":6.97,"ring_outer":2,"ring_coast":2}},{"tick":1200,"active":113,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":113,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":6.96,"ring_outer":2,"ring_coast":2}},{"tick":1240,"active":113,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":113,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":6.97,"ring_outer":2,"ring_coast":2}},{"tick":1280,"active":115,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":115,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":6.97,"ring_outer":2,"ring_coast":2}},{"tick":1320,"active":113,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":113,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":6.97,"ring_outer":2,"ring_coast":2}},{"tick":1360,"active":113,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":113,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":6.97,"ring_outer":2,"ring_coast":2}},{"tick":1400,"active":114,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":114,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":6.96,"ring_outer":2,"ring_coast":2}}],"window":"800–1400","samples":16,"meanActive":112.3125,"minActive":111,"maxActive":115,"meanDormant":0,"maxDormant":0,"meanByRing":{"ring_core":0,"ring_beta":0,"ring_alpha":112.3125,"ring_outer":0,"ring_coast":0},"samplePressureByRing":{"ring_core":9,"ring_beta":7,"ring_alpha":6.968749999999999,"ring_outer":2,"ring_coast":2}}
M1A_D01_BASELINE {"seed":"m1a-05","ref":377,"window":"200–800","samples":[{"tick":200,"active":377,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":377,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":5.62,"ring_outer":2,"ring_coast":2}},{"tick":240,"active":381,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":381,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":5.69,"ring_outer":2,"ring_coast":2}},{"tick":280,"active":379,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":379,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":5.71,"ring_outer":2,"ring_coast":2}},{"tick":320,"active":380,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":380,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":5.73,"ring_outer":2,"ring_coast":2}},{"tick":360,"active":379,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":379,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":5.76,"ring_outer":2,"ring_coast":2}},{"tick":400,"active":380,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":380,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":5.81,"ring_outer":2,"ring_coast":2}},{"tick":440,"active":381,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":381,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":5.75,"ring_outer":2,"ring_coast":2}},{"tick":480,"active":382,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":382,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":5.7,"ring_outer":2,"ring_coast":2}},{"tick":520,"active":380,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":380,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":5.65,"ring_outer":2,"ring_coast":2}},{"tick":560,"active":380,"dormant":1,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":380,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":5.61,"ring_outer":2,"ring_coast":2}},{"tick":600,"active":380,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":380,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":5.55,"ring_outer":2,"ring_coast":2}},{"tick":640,"active":381,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":381,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":5.5,"ring_outer":2,"ring_coast":2}},{"tick":680,"active":381,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":381,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":5.47,"ring_outer":2,"ring_coast":2}},{"tick":720,"active":380,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":380,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":5.44,"ring_outer":2,"ring_coast":2}},{"tick":760,"active":381,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":381,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":5.41,"ring_outer":2,"ring_coast":2}},{"tick":800,"active":380,"dormant":0,"rings":{"ring_core":0,"ring_beta":1,"ring_alpha":379,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":5.39,"ring_outer":2,"ring_coast":2}}],"meanActive":380.125,"minActive":377,"maxActive":382,"meanDormant":0.0625,"maxDormant":1,"meanByRing":{"ring_core":0,"ring_beta":0.0625,"ring_alpha":380.0625,"ring_outer":0,"ring_coast":0},"samplePressureByRing":{"ring_core":9,"ring_beta":7,"ring_alpha":5.6118749999999995,"ring_outer":2,"ring_coast":2}}
M1A_D01 {"seed":"m1a-05","ref":377,"start":{"tick":200,"active":377,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":377,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":5.62,"ring_outer":2,"ring_coast":2}},"transition":[{"tick":400,"active":380,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":380,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":5.81,"ring_outer":2,"ring_coast":2}},{"tick":440,"active":381,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":381,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":5.73,"ring_outer":2,"ring_coast":2}},{"tick":480,"active":320,"dormant":6,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":320,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":5.37,"ring_outer":2,"ring_coast":2}},{"tick":520,"active":264,"dormant":2,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":264,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":5.34,"ring_outer":2,"ring_coast":2}},{"tick":560,"active":191,"dormant":3,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":191,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":5.25,"ring_outer":2,"ring_coast":2}},{"tick":600,"active":133,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":133,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":5.3,"ring_outer":2,"ring_coast":2}},{"tick":640,"active":116,"dormant":2,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":116,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":5.86,"ring_outer":2,"ring_coast":2}},{"tick":680,"active":119,"dormant":1,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":119,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":6.95,"ring_outer":2,"ring_coast":2}},{"tick":720,"active":119,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":119,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":6.95,"ring_outer":2,"ring_coast":2}},{"tick":760,"active":120,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":120,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":6.95,"ring_outer":2,"ring_coast":2}}],"stableSamples":[{"tick":800,"active":119,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":119,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":6.96,"ring_outer":2,"ring_coast":2}},{"tick":840,"active":119,"dormant":1,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":119,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":6.97,"ring_outer":2,"ring_coast":2}},{"tick":880,"active":121,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":121,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":6.96,"ring_outer":2,"ring_coast":2}},{"tick":920,"active":120,"dormant":1,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":120,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":6.95,"ring_outer":2,"ring_coast":2}},{"tick":960,"active":122,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":122,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":6.96,"ring_outer":2,"ring_coast":2}},{"tick":1000,"active":121,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":121,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":6.97,"ring_outer":2,"ring_coast":2}},{"tick":1040,"active":119,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":119,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":6.96,"ring_outer":2,"ring_coast":2}},{"tick":1080,"active":119,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":119,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":6.95,"ring_outer":2,"ring_coast":2}},{"tick":1120,"active":119,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":119,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":6.97,"ring_outer":2,"ring_coast":2}},{"tick":1160,"active":119,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":119,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":6.94,"ring_outer":2,"ring_coast":2}},{"tick":1200,"active":119,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":119,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":6.97,"ring_outer":2,"ring_coast":2}},{"tick":1240,"active":119,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":119,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":6.96,"ring_outer":2,"ring_coast":2}},{"tick":1280,"active":119,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":119,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":6.97,"ring_outer":2,"ring_coast":2}},{"tick":1320,"active":119,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":119,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":6.95,"ring_outer":2,"ring_coast":2}},{"tick":1360,"active":119,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":119,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":6.97,"ring_outer":2,"ring_coast":2}},{"tick":1400,"active":119,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":119,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":6.97,"ring_outer":2,"ring_coast":2}}],"window":"800–1400","samples":16,"meanActive":119.5,"minActive":119,"maxActive":122,"meanDormant":0.125,"maxDormant":1,"meanByRing":{"ring_core":0,"ring_beta":0,"ring_alpha":119.5,"ring_outer":0,"ring_coast":0},"samplePressureByRing":{"ring_core":9,"ring_beta":7,"ring_alpha":6.96125,"ring_outer":2,"ring_coast":2}}
M1A_D01_BASELINE {"seed":"m1a-06","ref":379,"window":"200–800","samples":[{"tick":200,"active":379,"dormant":1,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":379,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":5.72,"ring_outer":2,"ring_coast":2}},{"tick":240,"active":378,"dormant":1,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":378,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":5.78,"ring_outer":2,"ring_coast":2}},{"tick":280,"active":377,"dormant":1,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":377,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":5.74,"ring_outer":2,"ring_coast":2}},{"tick":320,"active":380,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":380,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":5.8,"ring_outer":2,"ring_coast":2}},{"tick":360,"active":380,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":380,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":5.82,"ring_outer":2,"ring_coast":2}},{"tick":400,"active":378,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":378,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":5.86,"ring_outer":2,"ring_coast":2}},{"tick":440,"active":382,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":382,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":5.89,"ring_outer":2,"ring_coast":2}},{"tick":480,"active":380,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":380,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":5.85,"ring_outer":2,"ring_coast":2}},{"tick":520,"active":379,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":379,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":5.81,"ring_outer":2,"ring_coast":2}},{"tick":560,"active":379,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":379,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":5.77,"ring_outer":2,"ring_coast":2}},{"tick":600,"active":379,"dormant":1,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":379,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":5.77,"ring_outer":2,"ring_coast":2}},{"tick":640,"active":379,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":379,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":5.75,"ring_outer":2,"ring_coast":2}},{"tick":680,"active":379,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":379,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":5.78,"ring_outer":2,"ring_coast":2}},{"tick":720,"active":379,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":379,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":5.84,"ring_outer":2,"ring_coast":2}},{"tick":760,"active":379,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":379,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":5.89,"ring_outer":2,"ring_coast":2}},{"tick":800,"active":380,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":380,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":5.77,"ring_outer":2,"ring_coast":2}}],"meanActive":379.1875,"minActive":377,"maxActive":382,"meanDormant":0.25,"maxDormant":1,"meanByRing":{"ring_core":0,"ring_beta":0,"ring_alpha":379.1875,"ring_outer":0,"ring_coast":0},"samplePressureByRing":{"ring_core":9,"ring_beta":7,"ring_alpha":5.8025,"ring_outer":2,"ring_coast":2}}
M1A_D01 {"seed":"m1a-06","ref":379,"start":{"tick":200,"active":379,"dormant":1,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":379,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":5.72,"ring_outer":2,"ring_coast":2}},"transition":[{"tick":400,"active":378,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":378,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":5.86,"ring_outer":2,"ring_coast":2}},{"tick":440,"active":381,"dormant":1,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":381,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":5.88,"ring_outer":2,"ring_coast":2}},{"tick":480,"active":327,"dormant":3,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":327,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":5.51,"ring_outer":2,"ring_coast":2}},{"tick":520,"active":263,"dormant":3,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":263,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":5.24,"ring_outer":2,"ring_coast":2}},{"tick":560,"active":192,"dormant":5,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":192,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":5.37,"ring_outer":2,"ring_coast":2}},{"tick":600,"active":124,"dormant":6,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":124,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":5.37,"ring_outer":2,"ring_coast":2}},{"tick":640,"active":111,"dormant":1,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":111,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":5.46,"ring_outer":2,"ring_coast":2}},{"tick":680,"active":112,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":112,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":5.92,"ring_outer":2,"ring_coast":2}},{"tick":720,"active":113,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":113,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":6.97,"ring_outer":2,"ring_coast":2}},{"tick":760,"active":112,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":112,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":6.97,"ring_outer":2,"ring_coast":2}}],"stableSamples":[{"tick":800,"active":112,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":112,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":6.95,"ring_outer":2,"ring_coast":2}},{"tick":840,"active":112,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":112,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":6.97,"ring_outer":2,"ring_coast":2}},{"tick":880,"active":113,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":113,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":6.96,"ring_outer":2,"ring_coast":2}},{"tick":920,"active":115,"dormant":1,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":115,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":7,"ring_outer":2,"ring_coast":2}},{"tick":960,"active":113,"dormant":1,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":113,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":6.96,"ring_outer":2,"ring_coast":2}},{"tick":1000,"active":113,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":113,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":6.96,"ring_outer":2,"ring_coast":2}},{"tick":1040,"active":113,"dormant":1,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":113,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":6.96,"ring_outer":2,"ring_coast":2}},{"tick":1080,"active":115,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":115,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":6.97,"ring_outer":2,"ring_coast":2}},{"tick":1120,"active":114,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":114,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":6.97,"ring_outer":2,"ring_coast":2}},{"tick":1160,"active":114,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":114,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":6.95,"ring_outer":2,"ring_coast":2}},{"tick":1200,"active":114,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":114,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":6.97,"ring_outer":2,"ring_coast":2}},{"tick":1240,"active":114,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":114,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":6.96,"ring_outer":2,"ring_coast":2}},{"tick":1280,"active":114,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":114,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":6.95,"ring_outer":2,"ring_coast":2}},{"tick":1320,"active":114,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":114,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":6.97,"ring_outer":2,"ring_coast":2}},{"tick":1360,"active":114,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":114,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":6.97,"ring_outer":2,"ring_coast":2}},{"tick":1400,"active":114,"dormant":0,"rings":{"ring_core":0,"ring_beta":0,"ring_alpha":114,"ring_outer":0,"ring_coast":0},"pressure":{"ring_core":9,"ring_beta":7,"ring_alpha":6.96,"ring_outer":2,"ring_coast":2}}],"window":"800–1400","samples":16,"meanActive":113.625,"minActive":112,"maxActive":115,"meanDormant":0.1875,"maxDormant":1,"meanByRing":{"ring_core":0,"ring_beta":0,"ring_alpha":113.625,"ring_outer":0,"ring_coast":0},"samplePressureByRing":{"ring_core":9,"ring_beta":7,"ring_alpha":6.964374999999999,"ring_outer":2,"ring_coast":2}}
[PASS] M1.A D-01 six-seed geology/weather window and unchanged opening reference

ALL WP-1 ACCEPTANCE CHECKS PASSED (10/10).
(node:75608) ExperimentalWarning: localStorage is not available because --localstorage-file was not provided.
```

### `node tests/validate_campaign_wp5a_runtime.mjs`

退出码 `0`，耗时 35.1 秒。

```text
[enemy_visual_assets] manifest 加载失败，使用内嵌默认值: Failed to parse URL from assets/sprites/enemies/enemy_sprite_manifest.json
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
[RunSave] 成功恢复回合 1 的存档
PASS M1.A actual town shop quote 24, stock 6->5, journal recovery once
[RunSave] 回合 1 存档成功
[RunSave] 回合 1 存档成功
[AC-13] 开局路线投影为实战敌人，进入战斗不会重复推进
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
[RunSave] 回合 2 存档成功
[RunSave] 成功恢复回合 2 的存档
[AC-13] 暂停与回合检查点恢复同一进度、队列、实体、晶脉与随机序列
[RunSave] 回合 3 存档成功
[RunSave] 回合 4 存档成功
[RunSave] 回合 5 存档成功
[RunSave] 回合 6 存档成功
[RunSave] 回合 7 存档成功
[RunSave] 回合 8 存档成功
[RunSave] 回合 9 存档成功
[AC-13] 18 行推进一个世界时间片，真实击杀与晶脉破坏各回写一次
[RunSave] 局内存档已清除
[RunSave] 恢复存档失败: Error: Campaign run is closed after true death
    at restoreCampaignMarchCheckpoint (file:///D:/_project/echo-alchemist-v2-1766564886/src/campaign/world_march_runtime.js:448:15)
    at Object.sys_loadRunState (file:///D:/_project/echo-alchemist-v2-1766564886/src/game_system.js:5869:17)
    at file:///D:/_project/echo-alchemist-v2-1766564886/tests/validate_campaign_wp5a_runtime.mjs:313:40
[RunSave] 回合 1 存档成功
[AC-13] 真死清除暂存和当世收益，下一局继承跨世世界
[RunSave] 局内存档已清除
[RunSave] 局内存档已清除
[AC-13] 同实例切回标准局立即清除战役运行时和 15 未存晶萃，保留已刻录的 12 印记
[RunSave] 回合 1 存档成功
[RunSave] 回合 2 存档成功
[RunSave] 成功恢复回合 2 的存档
[RunSave] 局内存档已清除
[AC-13] standard_20f 沿用开局、回合刷怪和存取档，不接入行军
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
[RunSave] 成功恢复回合 1 的存档
PASS M0.B pause and relay race: saved 10, first credit 10, old slot restored 0, both replay entries added 0, balance 10
[RunSave] 成功恢复回合 1 的存档
PASS M0.B spent balance and old pause slot: balance stays 0 and the first-carve receipt is unchanged
[RunSave] 成功恢复回合 1 的存档
[RunSave] 成功恢复回合 1 的存档
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
PASS M0.B debit catch-up: 15 replayed extract absorbed once, 7 fresh extract survives a new pause and resume
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
PASS R2 pause empty-slot: bank 40, replay pocket/quote 0/0, fresh pocket/quote 7/7
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
PASS R2 pause two-carves: bank 80, replay pocket/quote 0/0, fresh pocket/quote 7/7
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
PASS R2 pause partial-slot: bank 40, replay pocket/quote 0/0, fresh pocket/quote 7/7
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
PASS R2 pause partial-carve: bank 10, replay pocket/quote 5/5, fresh pocket/quote 12/12
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
[RunSave] 成功恢复回合 1 的存档
[RunSave] 成功恢复回合 1 的存档
PASS R3 pause v2 reroute: same-state void reward 0/0; alternative 15/15 survives a real pause and load
[RunSave] 回合 1 存档成功
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
[RunSave] 成功恢复回合 1 的存档
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
PASS R3 pause v1-new-receipt: replay pocket/quote 0/0, next pickup pocket/quote 0/0, bank 40
[RunSave] 回合 1 存档成功
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
PASS R3 pause v1-r1-receipt: replay pocket/quote 0/0, next pickup pocket/quote 0/0, bank 40
[RunSave] 回合 1 存档成功
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
PASS R3 pause v2-four-pickups: replay pocket/quote 0/0, next pickup pocket/quote 7/7, bank 40
[RunSave] 回合 2 存档成功
[RunSave] 回合 3 存档成功
[RunSave] 回合 4 存档成功
[RunSave] 回合 4 存档成功
[DifficultyBalance] 首领击杀，战后高压因子激活: x1.3，持续3回合，双词缀精英概率提升25%
[BossSchedule] 首领击杀用时 0 回合，延期 2 回合
[RunSave] 成功恢复回合 4 的存档
[DifficultyBalance] 首领击杀，战后高压因子激活: x1.3，持续3回合，双词缀精英概率提升25%
[BossSchedule] 首领击杀用时 0 回合，延期 2 回合
[RunSave] 成功恢复回合 4 的存档
[DifficultyBalance] 首领击杀，战后高压因子激活: x1.3，持续3回合，双词缀精英概率提升25%
[BossSchedule] 首领击杀用时 1 回合，延期 2 回合
[RunSave] 回合 5 存档成功
[RunSave] 回合 6 存档成功
[DifficultyBalance] 战后高压因子已恢复正常
[DifficultyBalance] 战后高压期结束，双词缀精英概率恢复正常
[RunSave] 回合 7 存档成功
[RunSave] 回合 8 存档成功
[RunSave] 回合 9 存档成功
[DifficultyBalance] 首领击杀，战后高压因子激活: x1.3，持续3回合，双词缀精英概率提升25%
[BossSchedule] 首领击杀用时 0 回合，延期 2 回合
CHECK R4_BOSS {"entity":"boss_11","differentEntity":"boss_27","rounds":[4,5],"bank":15,"sameRound":[0,0],"laterRound":[0,0],"different":[15,15]}
PASS R4 Boss reward identity across pause, round advancement, and a distinct Boss
[RunSave] 回合 1 存档成功
[RunSave] 回合 2 存档成功
[RunSave] 回合 3 存档成功
[RunSave] 回合 4 存档成功
[DifficultyBalance] 首领击杀，战后高压因子激活: x1.3，持续3回合，双词缀精英概率提升25%
[BossSchedule] 首领击杀用时 0 回合，延期 2 回合
[RunSave] 成功恢复回合 1 的存档
[RunSave] 回合 2 存档成功
[RunSave] 回合 3 存档成功
[RunSave] 回合 4 存档成功
[RunSave] 回合 5 存档成功
[RunSave] 回合 6 存档成功
[RunSave] 回合 7 存档成功
[RunSave] 回合 8 存档成功
[DifficultyBalance] 首领击杀，战后高压因子激活: x1.3，持续3回合，双词缀精英概率提升25%
[BossSchedule] 首领击杀用时 0 回合，延期 2 回合
[RunSave] 成功恢复回合 1 的存档
[RunSave] 回合 2 存档成功
[RunSave] 回合 3 存档成功
[RunSave] 回合 4 存档成功
[DifficultyBalance] 首领击杀，战后高压因子激活: x1.3，持续3回合，双词缀精英概率提升25%
[BossSchedule] 首领击杀用时 0 回合，延期 2 回合
[RunSave] 成功恢复回合 1 的存档
[DifficultyBalance] 首领击杀，战后高压因子激活: x1.3，持续3回合，双词缀精英概率提升25%
[BossSchedule] 首领击杀用时 0 回合，延期 2 回合
[RunSave] 成功恢复回合 1 的存档
[DifficultyBalance] 首领击杀，战后高压因子激活: x1.3，持续3回合，双词缀精英概率提升25%
[BossSchedule] 首领击杀用时 0 回合，延期 2 回合
[RunSave] 成功恢复回合 1 的存档
[RunSave] 回合 2 存档成功
[RunSave] 回合 3 存档成功
[RunSave] 回合 4 存档成功
[RunSave] 回合 5 存档成功
[RunSave] 回合 6 存档成功
[RunSave] 回合 7 存档成功
[RunSave] 回合 8 存档成功
[DifficultyBalance] 首领击杀，战后高压因子激活: x1.3，持续3回合，双词缀精英概率提升25%
[BossSchedule] 首领击杀用时 0 回合，延期 2 回合
[RunSave] 回合 2 存档成功
[RunSave] 回合 3 存档成功
[RunSave] 回合 4 存档成功
[RunSave] 回合 4 存档成功
[RunSave] 回合 5 存档成功
[RunSave] 成功恢复回合 5 的存档
[RunSave] 成功恢复回合 4 的存档
[DifficultyBalance] 首领击杀，战后高压因子激活: x1.3，持续3回合，双词缀精英概率提升25%
[BossSchedule] 首领击杀用时 0 回合，延期 2 回合
[RunSave] 成功恢复回合 4 的存档
[DifficultyBalance] 首领击杀，战后高压因子激活: x1.3，持续3回合，双词缀精英概率提升25%
[BossSchedule] 首领击杀用时 0 回合，延期 2 回合
[RunSave] 成功恢复回合 4 的存档
[RunSave] 成功恢复回合 4 的存档
[DifficultyBalance] 首领击杀，战后高压因子激活: x1.3，持续3回合，双词缀精英概率提升25%
[BossSchedule] 首领击杀用时 1 回合，延期 2 回合
CHECK R5_BOSS {"sameLandmark":{"entities":["boss_11","boss_26"],"balances":[0,0]},"differentLandmark":{"entities":["boss_11","boss_11"],"balances":[15,15]},"missingIdentity":[[0,0],[0,0]],"r3ReceiptReplay":[0,0],"r3PickupKey":"[4,28,30,144,0,15]:1","alignedSameRound":[0,0],"r4ReceiptReplay":[0,0]}
PASS R5 Boss encounter identity across alternate routes, invalid events, and R3 receipt migration
CHECK R6_BOSS_MIGRATION {"firstCarve":{"receiptVersion":2,"legacyPaid":15,"balances":[0,0]},"alignedLater":{"round":5,"slotSpent":15,"receiptSpent":15,"balances":[0,0]},"bank":15}
PASS R6 first carve from an R3 pickup and aligned R3 cross-round replay both stay at 0/0
[RunSave] 成功恢复回合 4 的存档
[DifficultyBalance] 首领击杀，战后高压因子激活: x1.3，持续3回合，双词缀精英概率提升25%
[BossSchedule] 首领击杀用时 0 回合，延期 2 回合
[RunSave] 成功恢复回合 5 的存档
[RunSave] 成功恢复回合 4 的存档
[RunSave] 成功恢复回合 4 的存档
[RunSave] 成功恢复回合 4 的存档
[RunSave] 成功恢复回合 5 的存档
[DifficultyBalance] 首领击杀，战后高压因子激活: x1.3，持续3回合，双词缀精英概率提升25%
[BossSchedule] 首领击杀用时 0 回合，延期 2 回合
[DifficultyBalance] 首领击杀，战后高压因子激活: x1.3，持续3回合，双词缀精英概率提升25%
[BossSchedule] 首领击杀用时 0 回合，延期 2 回合
[RunSave] 成功恢复回合 4 的存档
[DifficultyBalance] 首领击杀，战后高压因子激活: x1.3，持续3回合，双词缀精英概率提升25%
[BossSchedule] 首领击杀用时 0 回合，延期 2 回合
[RunSave] 成功恢复回合 5 的存档
[RunSave] 成功恢复回合 4 的存档
[DifficultyBalance] 首领击杀，战后高压因子激活: x1.3，持续3回合，双词缀精英概率提升25%
[BossSchedule] 首领击杀用时 0 回合，延期 2 回合
[RunSave] 成功恢复回合 5 的存档
CHECK R7 RESTORE_OLD_EARNED {"slotSpent":0,"loadedSpent":15,"receiptSpent":15,"balances":[0,0],"reverseGrant":0,"reverseGrantBalances":[0,0],"bank":15}
CHECK R7 ALREADY_OPEN_RUN {"heldSlotSpent":0,"receiptSpent":15,"refreshed":true,"balances":[0,0],"bank":15}
CHECK R7 BOTH_PICKED_BEFORE_CARVE [{"first":"named","beforeRetry":[0,0],"afterQuote":0,"afterRetry":[0,0],"firstRejection":"insufficient_extract","firstCredit":0,"secondCredit":0,"bank":15},{"first":"anonymous","beforeRetry":[0,0],"afterQuote":0,"afterRetry":[0,0],"firstRejection":"insufficient_extract","firstCredit":0,"secondCredit":0,"bank":15}]
PASS R7 symmetric receipt reconciliation and live persisted account refresh
[RunSave] 回合 2 存档成功
[RunSave] 回合 3 存档成功
[RunSave] 回合 4 存档成功
[DifficultyBalance] 首领击杀，战后高压因子激活: x1.3，持续3回合，双词缀精英概率提升25%
[BossSchedule] 首领击杀用时 0 回合，延期 2 回合
[RunSave] 回合 5 存档成功
[RunSave] 回合 6 存档成功
[DifficultyBalance] 战后高压因子已恢复正常
[DifficultyBalance] 战后高压期结束，双词缀精英概率恢复正常
[RunSave] 回合 7 存档成功
[DifficultyBalance] 首领击杀，战后高压因子激活: x1.3，持续3回合，双词缀精英概率提升25%
[BossSchedule] 首领击杀用时 0 回合，延期 2 回合
[RunSave] 回合 8 存档成功
[RunSave] 回合 9 存档成功
[DifficultyBalance] 战后高压因子已恢复正常
[DifficultyBalance] 战后高压期结束，双词缀精英概率恢复正常
[RunSave] 回合 10 存档成功
[RunSave] 回合 11 存档成功
[RunSave] 回合 12 存档成功
[RunSave] 成功恢复回合 12 的存档
[RunSave] 成功恢复回合 12 的存档
[RunSave] 成功恢复回合 12 的存档
[RunSave] 成功恢复回合 12 的存档
[RunSave] 成功恢复回合 12 的存档
[DifficultyBalance] 首领击杀，战后高压因子激活: x1.3，持续3回合，双词缀精英概率提升25%
[BossSchedule] 第 3 个首领已超过延期限制（3），不延期
[RunSave] 回合 13 存档成功
[RunSave] 成功恢复回合 13 的存档
[DifficultyBalance] 首领击杀，战后高压因子激活: x1.3，持续3回合，双词缀精英概率提升25%
[BossSchedule] 第 3 个首领已超过延期限制（3），不延期
[RunSave] 回合 13 存档成功
[RunSave] 成功恢复回合 13 的存档
[RunSave] 成功恢复回合 12 的存档
[DifficultyBalance] 首领击杀，战后高压因子激活: x1.3，持续3回合，双词缀精英概率提升25%
[BossSchedule] 第 3 个首领已超过延期限制（3），不延期
[RunSave] 成功恢复回合 12 的存档
[DifficultyBalance] 首领击杀，战后高压因子激活: x1.3，持续3回合，双词缀精英概率提升25%
[BossSchedule] 第 3 个首领已超过延期限制（3），不延期
[DifficultyBalance] 首领击杀，战后高压因子激活: x1.3，持续3回合，双词缀精英概率提升25%
[BossSchedule] 第 3 个首领已超过延期限制（3），不延期
[DifficultyBalance] 首领击杀，战后高压因子激活: x1.3，持续3回合，双词缀精英概率提升25%
[BossSchedule] 第 3 个首领已超过延期限制（3），不延期
CHECK R8 R7_CAP [{"mode":"already_open","bank":30,"cacheBefore":30,"encounter":"boss_glacies@12,24","newAdmitted":15,"immediate":[15,15],"after":[15,15]},{"mode":"reload_after_carve","bank":30,"cacheBefore":0,"encounter":"boss_glacies@12,24","newAdmitted":15,"immediate":[15,15],"after":[15,15]}]
CHECK R8 ACCOUNT_READ_FAILURE [{"mode":"getItem throws","cacheBefore":0,"afterGrant":0,"immediate":[0,0],"quotedAvailable":0,"retained":0,"pickupRecorded":false,"afterRecovery":[0,0],"bank":30},{"mode":"invalid JSON","cacheBefore":0,"afterGrant":0,"immediate":[0,0],"quotedAvailable":0,"retained":0,"pickupRecorded":false,"afterRecovery":[0,0],"bank":30}]
CHECK R9 STORED_EMPTY {"immediate":[0,0],"recovered":[0,0],"pickupRecorded":false,"bank":15}
CHECK R9 PAID_CACHE_READ_FAILURE [{"mode":"getItem throws","cacheBefore":30,"afterGrant":0,"immediate":[0,0],"quotedAvailable":0,"retained":30,"pickupRecorded":false,"afterRecovery":[0,0],"bank":30},{"mode":"invalid JSON","cacheBefore":30,"afterGrant":0,"immediate":[0,0],"quotedAvailable":0,"retained":30,"pickupRecorded":false,"afterRecovery":[0,0],"bank":30}]
CHECK R9 UNPAID_CACHE_READ_FAILURE {"immediate":[0,0],"quotedAvailable":0,"retained":30,"recovered":[30,30],"pickupsPreserved":true,"unverifiedCleared":true}
PASS R8 committed debits clear capacity before grant, and unreadable accounts admit no reward
PASS R9 invalid account data masks the pocket until valid storage reconciles the retained pickups
[RunSave] 回合 2 存档成功
[RunSave] 回合 3 存档成功
[RunSave] 回合 4 存档成功
[DifficultyBalance] 首领击杀，战后高压因子激活: x1.3，持续3回合，双词缀精英概率提升25%
[RunSave] 局内存档已清除
[DifficultyBalance] 首领击杀，战后高压因子激活: x1.3，持续3回合，双词缀精英概率提升25%
[BossSchedule] 首领击杀用时 0 回合，延期 2 回合
PASS M1.A real Arche at core ends the campaign before R100, with one settlement and no M4 ending
[RunSave] 回合 2 存档成功
[RunSave] 回合 3 存档成功
[RunSave] 回合 4 存档成功
[DifficultyBalance] 首领击杀，战后高压因子激活: x1.3，持续3回合，双词缀精英概率提升25%
[BossSchedule] 首领击杀用时 0 回合，延期 2 回合
PASS M1.A a real Arche namesake with the wrong encounter landmark cannot win
PASS M1.A R100 without a kill and R40 campaign/standard separation
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
[RunSave] 成功恢复回合 1 的存档
[RunSave] 回合 2 存档成功
[RunSave] 回合 2 存档成功
[RunSave] 回合 3 存档成功
[RunSave] 回合 3 存档成功
[RunSave] 回合 4 存档成功
[RunSave] 回合 4 存档成功
[RunSave] 回合 5 存档成功
[RunSave] 回合 5 存档成功
[RunSave] 回合 6 存档成功
[RunSave] 回合 6 存档成功
[RunSave] 回合 7 存档成功
[RunSave] 回合 7 存档成功
[RunSave] 回合 8 存档成功
[RunSave] 回合 8 存档成功
[RunSave] 回合 9 存档成功
[RunSave] 回合 9 存档成功
[RunSave] 回合 10 存档成功
[RunSave] 回合 10 存档成功
[RunSave] 回合 11 存档成功
[RunSave] 回合 11 存档成功
[RunSave] 回合 12 存档成功
[RunSave] 回合 12 存档成功
[RunSave] 回合 13 存档成功
[RunSave] 回合 13 存档成功
M1A_THREE_RNG_FIRST_DIFFERENCE null
PASS M1.A three RNGs across twelve real march turns, terrain, enemies, drops and world events
[RunSave] 回合 1 存档成功
[RunSave] 成功恢复回合 1 的存档
M1A_FOLLOWER_RESUMED {"follower":{"id":"saved-follower","alive":true,"crossedAtTick":0,"crossedOrder":1,"coord":{"gx":40,"gy":5},"tuningKeyObserved":true,"playerOpenedBreach":true,"detached":false,"templateId":"alpha_crystal_stalker","hp":20,"maxHp":20,"col":1,"reachedSettlementId":"set_ring_outer_40_5_0","reachedAtTick":1,"reachedOrder":3,"witnessedAtTick":1,"witnessedOrder":4},"mode":"march_combat","enemies":[{"id":"saved-follower","hp":20}],"detached":[]}
PASS M1.A pre-seal follower identity, route and city combat survive a real pause without divergence
(node:11440) [MODULE_TYPELESS_PACKAGE_JSON] Warning: Module type of file:///D:/_project/echo-alchemist-v2-1766564886/src/game_system.js is not specified and it doesn't parse as CommonJS.
Reparsing as ES module because module syntax was detected. This incurs a performance overhead.
To eliminate this warning, add "type": "module" to \\?\D:\_project\echo-alchemist-v2-1766564886\package.json.
(Use `node --trace-warnings ...` to show where the warning was created)
```

### `node tests/validate_campaign_wp3_march_friction.mjs`

退出码 `0`，耗时 2.3 秒。

```text
(node:77908) [MODULE_TYPELESS_PACKAGE_JSON] Warning: Module type of file:///D:/_project/echo-alchemist-v2-1766564886/src/combat/damage_calc.js is not specified and it doesn't parse as CommonJS.
Reparsing as ES module because module syntax was detected. This incurs a performance overhead.
To eliminate this warning, add "type": "module" to \\?\D:\_project\echo-alchemist-v2-1766564886\package.json.
(Use `node --trace-warnings ...` to show where the warning was created)
[enemy_visual_assets] manifest 加载失败，使用内嵌默认值: Failed to parse URL from assets/sprites/enemies/enemy_sprite_manifest.json
PASS AC-7 · 战役敌血、零印币冲量、设施锁定和中继状态
PASS AC-8 · 旧券停发、冷压稳定剂、物理回捞、Fever 与专精保阶
PASS WP-3 · 标准局与百层战役的非独立熔炉可在替换页提交
PASS AC-9 · 安全收锤、主动确认超锻、零容错碎裂警示
[validate_campaign_wp3_march_friction] AC-7 ~ AC-9 全部通过
(node:77908) ExperimentalWarning: localStorage is not available because --localstorage-file was not provided.
```

### `node tests/validate_campaign_wp5c_ui_controllers.mjs`

退出码 `0`，耗时 4.6 秒。

```text
(node:23704) [MODULE_TYPELESS_PACKAGE_JSON] Warning: Module type of file:///D:/_project/echo-alchemist-v2-1766564886/src/world_sim/campaign/campaign_world_session.js is not specified and it doesn't parse as CommonJS.
Reparsing as ES module because module syntax was detected. This incurs a performance overhead.
To eliminate this warning, add "type": "module" to \\?\D:\_project\echo-alchemist-v2-1766564886\package.json.
(Use `node --trace-warnings ...` to show where the warning was created)
[enemy_visual_assets] manifest 加载失败，使用内嵌默认值: Failed to parse URL from assets/sprites/enemies/enemy_sprite_manifest.json
PASS AC-15 map: 60 × 60, noise, route queue, round deduplication, read-only cut prediction
PASS AC-15 town: three attitudes, archive inquiry, currency-free preparation, local relay and stale click
PASS AC-15 cutscene: true-death receipt, all four gates, five steps, 19% conversion and one-shot awakening
PASS AC-15 HUD: desktop and pause controls, four gates, badge and standard-mode restoration
(node:23704) ExperimentalWarning: localStorage is not available because --localstorage-file was not provided.
```

### `node tests/ui_adversarial_gate.mjs`

退出码 `1`，耗时 0.1 秒。

```text
[PASS][G1] #mobile-combat-dock 不覆盖战斗黄铜炮台
[PASS][G1] 浮空章节条与左侧统计按钮保持隐藏
[PASS][G2] #info-drawer 展开时贴底（bottom: 0）且高度受控
[PASS][G2] 伤害分析头部防竖排折行（whitespace-nowrap）
[PASS][G3] 技能图鉴浮层阻断 mouseup / touchend / pointerup 冒泡
[PASS][G4] 倍率熔炉主按钮匹配 html.art-pixel.px-kit-ready 高优先级护盾
[PASS][G5] 倍率熔炉使用 getAmmoTokenCanvas() 而非直接 ammoSprite().toDataURL()
[PASS][G6] battleNumber() 最多保留 1 位小数且整数不带 .0
[PASS][G6] 像素血量小数位采用原生 1:1 3x5 绘制（禁止 <1.0 缩放抹字）且半透明
[PASS][G6] 倍率弹珠台掉落弹珠以像素纹章精灵渲染（无汉字贴片）
[PASS][G7] 倍率熔炉引擎支持 12 槽中段 6 零无 ×4 盘面与实时逐行倾台结算（finalizePlinkoFusion）
[PASS][G5] 持久化弹药库存系统已接入（换下不消失 + 熔炉库存优先）
[PASS][G7] 倍率熔炉界面含 3D 透视倾台与陀螺仪/滑条双控，且挂载 document.body 适配 375×667 零裁切
[PASS][G7] 水平仪采用文字与底轨分层排布（0° 气泡绝不遮挡文字）
[PASS][G7] 普通局研磨钉盘（含重磨）开启实时倾台操控且具真实碰钉偏转冲量
[PASS][G1] 钉盘已移除冗余正态分布热力图与历史轨迹回放UI
[PASS][G3] 桌面拉窄切回移动端时显式隐藏非当前阶段的 #phase-rune-launcher
[PASS][G6] 炮台底部属性面板升级为统一灰描边 3 维水平星条 + 点击可查详细属性（杜绝旧版中文截断为省略号）
[PASS][G6] 10大属性复合分层视觉渲染器已接入战斗弹体、炮台散射堆叠与UI弹药卡
[PASS][G8] M4 遗物解锁扭蛋机三选一（2.5%奇迹出货+向下运镜）与炼成实弹预演已接入
[PASS][G7] Ver 13.0 倍率熔炉与游艺厅三段水车摇奖机均采用纯 2D 刚体物理碰撞且含合成进化对比面板
[PASS][G1] Ver 11.1 研磨阶段已移除「瞄准增幅钉/瞄准连射槽」且「钉盘商店」高亮可用、连射槽随机分布
[PASS][G6] Ver 11.1 钉盘弹珠使用 M3 复合渲染（回响可见虚影烟火）且倾台幅度温和克制
[PASS][G4] Ver 11.1 子弹替换卡片采用 M3 图标+滚动防裁切，全站消除顶部留白且 #info-drawer/伤害统计零折行
[PASS][G7] Ver 12.0 物理摇奖机消费 v12Funnel.gachaChamber 漏斗配比且顶栏透明展示 40 球构成
[PASS][G7] Ver 12.0 钉盘同化回归（消费 v12Funnel.assimilation + 永久落盘 + 光环）且初期稀缺/高阶槽延后解锁
[PASS][G7] Ver 12.0 倍率熔炉具备两侧三角形物理斜挡板、中段倾台生效窗口与水平仪状态反馈
[PASS][G6] Ver 12.0 连射（multicast）五处语义统一为「首射=0、连射属性=总发数-1」（零 ×1 / 连射1 误显）
[PASS][G6] Ver 12.0 激光连射合并为单道持续高频照射且大额慢动作接入严格下限与离战清理
[PASS][G7] Ver 12.0 子弹炼成实弹预演完全复用真实战斗内核（Projectile + scatterCopies + Enemy + 持续激光）
[PASS][G3] Ver 12.0 渐进式功能披露与资源触发式非阻塞引导（G3 防穿透 + 375×667 适配 + 空资源隐藏入口）
[PASS][G8] Ver 12.0 防数值爆炸软上限全链路接通（CONFIG → damage_calc → 实战 combat_system + plinko_fusion）
[PASS][G4] Ver 13.0 pixel_theme.css 严格隔离 8 大现代弹层/底栏按钮（杜绝 background:none 与暗灰禁用字误伤）
[PASS][G4] Ver 13.0 全站禁用按钮禁止使用 opacity < 0.85（改用实底高对比 + 虚线边框）
[PASS][G4] Ver 13.0 WCAG 2.1 AAA 相对亮度对比度公式全量门禁（主/次/禁用及内联按钮均 ≥ 7.0:1，已审计 72 条 CSS 规则）
[PASS][G6] Ver 13.0 四维星级可视化子弹卡（computeBulletStarProfile + 演示画廊 + 7大复合弹珠特效）全站同步
[PASS][G7] Ver 13.0 研磨预演页移除旧顶部 Tab，接入水平滑动切弹 + 底部 3 张星级弹卡 + ≥52px 主 CTA
[PASS][G7] Ver 13.0 游艺厅 3 段水车抽奖机 + 倍率台零收益跳动画/三段演进/未合入库 + 属性精炼全链路接通
[PASS][G4] Ver 13.1 概率淬火 UI（.rf-* / .vbc-refine-chip 与 8 形态动态色值）全量满足 WCAG 2.1 AAA (≥7.0:1)
[PASS][G7] Ver 13.1 八大独立超凡概率淬火、P0-1~P0-4 防线（不锁连射/换弹传承/慢动作bypass/R3首炼券）全链路接通
[PASS][G8] Ver 13.1 疾风网格安全聚怪（allocateVortexGridSlots/commitVortexGridSnap）+ 冰柱路障 + 剑墙/陨星/四象/棱镜与战场渲染接入
[PASS][G6] Ver 13.2/14.0 无灰边净光连续水平星条（renderStarBarSvg / STAR_DIMENSION_RULES）、零不明黄星与独立「详」按钮零冲突交互
[PASS][G7] Ver 13.2 子弹属性严格保真（去假尖弹壳与残留 _marbleType）+ 开放式出货槽飞落入盘 + 彻底消灭试射/命中 +1 错觉
[PASS][G6] Ver 13.3 超凡按需解锁（未达门槛隐藏入口 + 仅展示符合条件形态且未觉醒遮罩为「？？？ 形态 + 概率」）与全站统一四维弹卡（.vbc-rail/.vbc-corner-bar）
[PASS][G7] Ver 13.4 合成 3D 镜头前逐颗慢动作特写 + 抽弹珠三阶段高稀有度慢动作金光 + 全站统一炼金音效引擎 v6（零散 AudioContext 归零）
[PASS][G8] Ver 13.5 暗黑炼金 BGM 引擎 v2 + 像素暗黑炼金质感覆盖 + 炼金分馏仪叙事重命名 + 六合彩 40 球出齐放行门禁
[PASS][G6] Ver 13.6 全站图鉴与局内面板改为「像素 ICON 插画 + 数量」且长说明统归真理之书（📖 跨浮层直达）
[PASS][G8] Ver 13.7 方案 C 暗黑炼金混合音频引擎（StemBgmPlayer + 18 组 Foley 无损回退 + 提示词/导入脚本 + 暂停页模式切换）
[PASS][G8] Ver 14.0 八大质感与机制重构（固定光影+去挡板字+边缘密道+无灰边3槽直换长按+多珠变异保底+红伤钉/雷霆遗物+吸球蓄能+接球轨延伸炮台）
[PASS][G8] Ver 13.0 技能渐进解锁（0技→首满过载削弱→Lv3）+ 炼金默认常驻 + 伤害统计汉化与 3×3 符文图鉴
[PASS][G9] Ver 15.0 统一前端组件库四层落地（tokens.css/tokens.js/icon_registry.js/primitives.js）
[PASS][G9] Ver 15.0 战斗炮台零遮挡安全区（getCombatPlayfieldMetrics 派生炮台 Y，恒 ≥8px 净空于底栏）
[PASS][G9] Ver 15.0 唯一 5 档金属立体弹珠渲染器（世界坐标锁定光影 + 普通/稀有/史诗/传说/超凡）
[PASS][G9] Ver 15.0 动态 N 槽接球装置（3–8 槽弹性 + 100% 强制物理滚槽，严禁直掉消失）
[PASS][G9] Ver 15.0 精准锻铁符文台（碎片燃料 + 0..3 元素定向 + 收缩甜区 + 超锻双池跃迁/失手全毁）
[PASS][G9] Ver 15.0 风/飞剑经典机制回归（4 锚点风阵 + 母→子剑群 + 万剑归宗锁敌俯冲/斩击）
[PASS][G9] Ver 15.0 暗黑炼金全链音效（抽弹/直通/接球/碎晶/锻铁）与 AudioContext 自动恢复
[PASS][G8] index.html 与 sw.js 版本缓存标识一致
[PASS][G4] Ver 16.0 Plinko 熔炉副弹区固定限高内部滚动、标题防折行、底部 Fever 条对准 0 倍槽并带启动缓冲
[PASS][G8] Ver 16.0 Boss 击杀免费稀有弹珠包三选一与全 10 Boss 纯视觉机制渲染已接入

[FAIL][G6] Ver 11.1 伤害飘字剥离「XX伤害-1」文字前缀（纯色 -N）且水平空带死弹即时消除 — 伤害飘字标准化或水平空带死弹消除未接入

UI ADVERSARIAL GATE FAILED: 1 violation(s).
```

<!-- M1A_TEST_RESULTS [{"path": "tests/validate_world_sim.mjs", "exit": 0, "seconds": 11.55, "required": true}, {"path": "tests/validate_world_march_phase1.mjs", "exit": 0, "seconds": 24.59, "required": true}, {"path": "tests/validate_world_march_phase2_3.mjs", "exit": 0, "seconds": 6.21, "required": true}, {"path": "tests/validate_world_march_phase4.mjs", "exit": 0, "seconds": 7.22, "required": true}, {"path": "tests/validate_campaign_wp1_world_sim.mjs", "exit": 0, "seconds": 178.49, "required": true}, {"path": "tests/validate_campaign_wp5a_runtime.mjs", "exit": 0, "seconds": 35.12, "required": true}, {"path": "tests/validate_campaign_wp3_march_friction.mjs", "exit": 0, "seconds": 2.33, "required": false}, {"path": "tests/validate_campaign_wp5c_ui_controllers.mjs", "exit": 0, "seconds": 4.56, "required": false}, {"path": "tests/ui_adversarial_gate.mjs", "exit": 1, "seconds": 0.14, "required": false}] -->
