# 仓库卫生与代码／文档清单

> 清点时间 2026-12-11 09:49:12（本机时间）。此清单仅记录当时工作树，不代表提交、上线、所有权确认或产品验收。工作区有并行写入，清单生成后变化须以新的 `git status` 重新对账。Git 提示无法访问用户级 ignore 文件，本表按仓库当前可见的 exclude 规则列出，不包含 Git 忽略文件。

## 一、摘要

- 本次快照有 31 个已跟踪改动路径、2316 个未跟踪文件，包含本任务的 03 与 04 两份输出。路径逐一列于下文，不能把目录折叠状态当作文件数量。
- WP 代码与 `world_march` 大量文件尚未跟踪。它们属于生产候选，不是“已合并基线”。`scratch/` 是混合区，包含 RD 原型、视觉素材、验收证据、临时探针以及浏览器会话目录，不能整体提交、整体删除或直接称退役。
- 本轮未修改既有文件、未清理、未暂存、未提交、未推送。并行文件按当前证据分组，未证明的归属标记待复核。普通 `git diff --stat` 不含未跟踪文件，须结合下面逐文件清单。
- 分支为 `refactor/v9-milestone1`。状态行有上游名称不能证明本轮已 fetch 或云端已同步，本轮未联网核实远端。原始状态和差异为快照，其他作者可能继续修改。

## 二、已跟踪文件的逐路径归属

| Git 状态 | 路径 | 初步归属与说明 |
|---|---|---|
| ` M` | `docs/design/campaign/01_overall_story_arc_and_npcs.md` | 世界观／叙事线既有修改，非本次产物；与 WP-4 术语互相校对 |
| ` M` | `docs/design/campaign/02_100f_level_design_and_campaign.md` | 战役设计既有修改，非本次产物；需与 WP-5A 实际行军核对 |
| ` M` | `docs/design/concept_bible/05_society_ecology_daily_life_and_characters.md` | 并行概念与世界观文档，独立归属，不混入 WP |
| ` M` | `docs/design/concept_bible/06_redteam_adversarial_audit.md` | 并行概念对抗审阅，独立归属，不混入 WP |
| ` M` | `pwa_asset_manifest.json` | PWA 资产清单改动，可能是生成输出，先核对生成器和依赖，不推断属于 WP |
| ` M` | `scripts/build_pwa_manifest.mjs` | PWA 清单生成脚本，同上，独立归属 |
| ` M` | `src/calc_utils.js` | WP-5B 基础伤害实时缩放 |
| ` M` | `src/campaign/eca_companion.js` | WP-4 首世披露、切脉和低信号提示规则 |
| ` M` | `src/combat/ammo_refinement.js` | WP-3 稳定剂、专精峰值及界面消费 |
| ` M` | `src/combat/attribute_scaling.js` | WP-3 战役属性峰值保阶 |
| ` M` | `src/combat/rune_forging.js` | WP-3 forged_ready 安全态 |
| ` M` | `src/combat_system.js` | WP-5B 实战伤害、属性、SP 与连击动态缩放 |
| ` M` | `src/core.js` | WP-2/5A Boss 晶萃及战役联动，仍含原战后压力 |
| ` M` | `src/data/narrative_fragments.js` | WP-4 双门禁证据和首世文案 |
| ` M` | `src/entities/enemy.js` | WP-5B 敌人行为与防线动态加成，逐 hunk 复核 |
| ` M` | `src/game_phase.js` | WP-5A 行军／Boss 胜负／地形回写及 WP-5B SP，混合文件 |
| ` M` | `src/game_system.js` | WP-2 结算隔离、WP-3 券门控、WP-5A 行军和存档、WP-5B SP，混合文件 |
| ` M` | `src/plinko_fusion.js` | WP-3 首次 Fever、冷渣及 WP-5B 部分网络缩放，含本审计发现的缩放缺口 |
| ` M` | `src/spawn_system.js` | WP-5B 动态 SP 容量 |
| ` M` | `src/systems.js` | WP-4 图鉴叙事披露 |
| ` M` | `src/ui/game_over.js` | WP-2 跨世结算和 WP-5C 五步 UI |
| ` M` | `src/ui/hud.js` | WP-5C 地图／遥测入口及门禁 |
| ` M` | `src/ui/progressive_disclosure.js` | WP-4 双门禁披露 |
| ` M` | `src/ui/rune_anvil_ui.js` | WP-3 安全态、设施燃料与整备余热 |
| ` M` | `src/ui/rune_launcher.js` | WP-2 战役下符文合成旧碎片入口隔离 |
| ` M` | `src/ui/shop.js` | WP-2 战役印记与天赋面板 |
| ` M` | `src/ui/workshop_hall_ui.js` | WP-3 设施锁席／冷压／塔注入 |
| ` M` | `src/ui_system.js` | WP-2 天赋购买及旧成长隔离；与商店调用链共审 |
| ` M` | `src/world_sim/cell.js` | WP-1 休眠标量 |
| ` M` | `src/world_sim/crystal_layer.js` | WP-1 Alpha 休眠宽限及不可逆退化 |
| ` M` | `src/world_sim/params.js` | WP-1 默认休眠参数，标准模拟兼容 |

同一文件跨 WP 不代表可以按文件粗粒度混合提交。应先按 hunk 确认依赖与顺序，尤其 `game_system.js`、`game_phase.js`、`plinko_fusion.js` 和 `ui/game_over.js`。归属是审计判断，不是作者身份或提交授权。

## 三、未跟踪文件分组

| 范围 | 文件数 | 用途和保留口径 |
|---|---:|---|
| `docs/design 其他` | 5 | 视觉/工坊/机制审计等设计材料，需对应负责人确定基线 |
| `docs/design/_audit_parts` | 4 | 其他审阅分片，待核作者、用途和并行状态 |
| `docs/design/campaign 新文档` | 5 | 世界观与战役设计，非本角色成果 |
| `docs/design/master_consolidation 其他` | 10 | 框架整合已有提示、看板及原始需求账本，不是本角色输出 |
| `docs/design/master_consolidation/tracks 其他` | 1 | 并行整合轨道，保留独立归属 |
| `docs/design/master_consolidation/tracks 本次` | 2 | 本角色唯二交付文件 |
| `docs/design/world-march` | 9 | 连续行军设计和规划，先与当前运行时核对 |
| `scratch/(root files)` | 68 | 桌游、原型、渲染素材、证据或临时探针，先区分唯一成果和可重建缓存 |
| `scratch/cprof-cdp` | 278 | 本地浏览器会话数据，不是可提交实验成果，保留本机且禁止纳入源码或归档包 |
| `scratch/rd_pbr_pixel/.rd6_launched` | 1 | RD 原型／证据，不是生产；处理前保留跨目录引用及验收证据 |
| `scratch/rd_pbr_pixel/.round2_verified` | 1 | RD 原型／证据，不是生产；处理前保留跨目录引用及验收证据 |
| `scratch/rd_pbr_pixel/CRAFT_AND_ACCEPTANCE_STANDARD.md` | 1 | RD 原型／证据，不是生产；处理前保留跨目录引用及验收证据 |
| `scratch/rd_pbr_pixel/FOUR_STAGE_ARCHITECTURE_CHARTER.md` | 1 | RD 原型／证据，不是生产；处理前保留跨目录引用及验收证据 |
| `scratch/rd_pbr_pixel/launch_rd7.py` | 1 | RD 原型／证据，不是生产；处理前保留跨目录引用及验收证据 |
| `scratch/rd_pbr_pixel/launch_rd8.py` | 1 | RD 原型／证据，不是生产；处理前保留跨目录引用及验收证据 |
| `scratch/rd_pbr_pixel/launch_rd_round2.py` | 1 | RD 原型／证据，不是生产；处理前保留跨目录引用及验收证据 |
| `scratch/rd_pbr_pixel/launch_rd_swarms.py` | 1 | RD 原型／证据，不是生产；处理前保留跨目录引用及验收证据 |
| `scratch/rd_pbr_pixel/rd1_engine_lab` | 40 | RD 原型／证据，不是生产；处理前保留跨目录引用及验收证据 |
| `scratch/rd_pbr_pixel/rd2_workshop_st01` | 40 | RD 原型／证据，不是生产；处理前保留跨目录引用及验收证据 |
| `scratch/rd_pbr_pixel/rd2b_workshop_worldsim` | 61 | RD 原型／证据，不是生产；处理前保留跨目录引用及验收证据 |
| `scratch/rd_pbr_pixel/rd3_terrain_enemies_st02` | 30 | RD 原型／证据，不是生产；处理前保留跨目录引用及验收证据 |
| `scratch/rd_pbr_pixel/rd4_true_combat` | 47 | RD 原型／证据，不是生产；处理前保留跨目录引用及验收证据 |
| `scratch/rd_pbr_pixel/rd5_nb3_workflow` | 40 | RD 原型／证据，不是生产；处理前保留跨目录引用及验收证据 |
| `scratch/rd_pbr_pixel/rd6_gathering_plinko` | 44 | RD 原型／证据，不是生产；处理前保留跨目录引用及验收证据 |
| `scratch/rd_pbr_pixel/rd7_manifest.json` | 1 | RD 原型／证据，不是生产；处理前保留跨目录引用及验收证据 |
| `scratch/rd_pbr_pixel/rd7_silhouette_hybrid` | 410 | RD 原型／证据，不是生产；处理前保留跨目录引用及验收证据 |
| `scratch/rd_pbr_pixel/rd7_terrain_pipeline` | 62 | RD 原型／证据，不是生产；处理前保留跨目录引用及验收证据 |
| `scratch/rd_pbr_pixel/rd8_manifest.json` | 1 | RD 原型／证据，不是生产；处理前保留跨目录引用及验收证据 |
| `scratch/rd_pbr_pixel/rd8_unified_combat_slice` | 50 | RD 原型／证据，不是生产；处理前保留跨目录引用及验收证据 |
| `scratch/rd_pbr_pixel/rd9a_proc_bio_crystal` | 151 | RD 原型／证据，不是生产；处理前保留跨目录引用及验收证据 |
| `scratch/rd_pbr_pixel/rd9a_v2_proc_redesign` | 52 | RD 原型／证据，不是生产；处理前保留跨目录引用及验收证据 |
| `scratch/rd_pbr_pixel/rd9b_boss_skill_actions` | 229 | RD 原型／证据，不是生产；处理前保留跨目录引用及验收证据 |
| `scratch/rd_pbr_pixel/rd_round2_manifest.json` | 1 | RD 原型／证据，不是生产；处理前保留跨目录引用及验收证据 |
| `scratch/rd_pbr_pixel/rd_swarms_manifest.json` | 1 | RD 原型／证据，不是生产；处理前保留跨目录引用及验收证据 |
| `scratch/rd_world_meso_research` | 23 | 桌游、原型、渲染素材、证据或临时探针，先区分唯一成果和可重建缓存 |
| `scratch/shots174` | 5 | 桌游、原型、渲染素材、证据或临时探针，先区分唯一成果和可重建缓存 |
| `scratch/ss_ammo` | 65 | 桌游、原型、渲染素材、证据或临时探针，先区分唯一成果和可重建缓存 |
| `scratch/ss_core` | 44 | 桌游、原型、渲染素材、证据或临时探针，先区分唯一成果和可重建缓存 |
| `scratch/ss_devices` | 161 | 桌游、原型、渲染素材、证据或临时探针，先区分唯一成果和可重建缓存 |
| `scratch/ss_enemies` | 110 | 桌游、原型、渲染素材、证据或临时探针，先区分唯一成果和可重建缓存 |
| `scratch/ss_poc` | 42 | 桌游、原型、渲染素材、证据或临时探针，先区分唯一成果和可重建缓存 |
| `scratch/ss_terrain` | 177 | 桌游、原型、渲染素材、证据或临时探针，先区分唯一成果和可重建缓存 |
| `scripts 新文件` | 1 | 工坊场景资产生成脚本，需与产物和其他任务核对 |
| `src/campaign` | 3 | WP-2 经济/天赋及 WP-5A 运行桥，生产候选，未跟踪 |
| `src/ui` | 3 | WP-5C 跨世、聚落及地图控制器，生产候选，未跟踪 |
| `src/world_march` | 6 | world_march 阶段 1–4 及 WP-3 工坊桥，生产候选，未跟踪 |
| `src/world_sim/campaign` | 12 | World-Sim 战役模块、世界存档及 WP-1 遥测，生产候选，未跟踪 |
| `tests/validate_campaign_wp*` | 7 | WP-1～WP-5C 对应候选门禁，未跟踪 |
| `tests/validate_world_march_*` | 3 | world_march 阶段门禁，未跟踪 |
| `tools/pixel_art` | 1 | 工坊美术基准演示，独立于 WP |
| `tools/world_march_lab` | 3 | 行军研究沙盒，与生产代码分离 |

`scratch/cprof-cdp/` 是浏览器配置/会话目录类型，不展开内容、不读取令牌，不进入提交、共享或归档包。末尾清单仅列文件名以满足完整状态盘点。实际是否可删除要由使用者核对是否仍在运行及是否存在唯一状态，本轮不动。

## 四、`tests/validate_*.mjs` 全量清单与现役／历史判断

`tests/README.md:20` 的正式 T1 入口遍历 `tests/validate_*`，`:40` 要求核心机制等全部通过。因此下面 **所有**当前 117 项都属于现行全量入口覆盖，版本号旧不能自动等同退役。历史版合同仍可能不匹配新业务，必须逐条区分“保护标准模式”“测试假设过期”和“正式退役”，不能靠文件名直接删除或跳过。

- **现行通用门禁**覆盖阶段、战斗、弹匣、工坊、商店、移动 UI、存档和世界模拟等。
- **历史版本命名、仍被现行入口执行**指 `validate_v12*`、`validate_v13*`、`validate_v15*`、`validate_v16*`、`validate_v17*`。它们保留的是旧版本断言和回归基线，尤其标准局隔离仍可能有价值。`docs/qa/v151_postmortem_and_qa_gate.md:11` 已说明其中部分使用静态 DOM/Canvas 桩，不能代替浏览器视觉证据。
- **本地新增门禁**包括 7 个 WP 文件和 3 个 world_march 文件。它们已在本轮定向运行并退出 0，但尚未跟踪，不等于团队基线已经保存。
- 本轮还运行了 `validate_v171*`、`validate_v172*`、`validate_world_sim.mjs`，以及两项内存反例探针。WP-5C 的 `--browser` 可选分支和全量 T1/T3 未执行。详见 03 文件第四节。
- `tests/validate_scenarios.js` 也受 README 中 `validate_*` 总入口约束，但用户指定的本表仅枚举 `.mjs`，不能把它遗漏出全量 T1。

| 验证器 | 属性与当前地位 |
|---|---|
| `tests/validate_ammo_fusion.mjs` | 现行通用 T1；本轮未逐项执行 |
| `tests/validate_approved_shield_contacts.mjs` | 现行通用 T1；本轮未逐项执行 |
| `tests/validate_boss_sprite_assets.mjs` | 现行通用 T1；本轮未逐项执行 |
| `tests/validate_boss_threat_display.mjs` | 现行通用 T1；本轮未逐项执行 |
| `tests/validate_boss_vulnerability.mjs` | 现行通用 T1；本轮未逐项执行 |
| `tests/validate_boss_vulnerability_assets.mjs` | 现行通用 T1；本轮未逐项执行 |
| `tests/validate_boss_vulnerability_threshold_growth.mjs` | 现行通用 T1；本轮未逐项执行 |
| `tests/validate_campaign_wp1_world_sim.mjs` | 未跟踪 WP 新增门禁，现行 T1 会纳入；本轮定向通过 |
| `tests/validate_campaign_wp2_economy.mjs` | 未跟踪 WP 新增门禁，现行 T1 会纳入；本轮定向通过 |
| `tests/validate_campaign_wp3_march_friction.mjs` | 未跟踪 WP 新增门禁，现行 T1 会纳入；本轮定向通过 |
| `tests/validate_campaign_wp4_disclosure_narrative.mjs` | 未跟踪 WP 新增门禁，现行 T1 会纳入；本轮定向通过 |
| `tests/validate_campaign_wp5a_runtime.mjs` | 未跟踪 WP 新增门禁，现行 T1 会纳入；本轮定向通过 |
| `tests/validate_campaign_wp5b_live_scaling.mjs` | 未跟踪 WP 新增门禁，现行 T1 会纳入；本轮定向通过 |
| `tests/validate_campaign_wp5c_ui_controllers.mjs` | 未跟踪 WP 新增门禁，现行 T1 会纳入；本轮定向通过 |
| `tests/validate_chrome_gpu.mjs` | 现行通用 T1；本轮未逐项执行 |
| `tests/validate_combat_magazine.mjs` | 现行通用 T1；本轮未逐项执行 |
| `tests/validate_commerce_charge.mjs` | 现行通用 T1；本轮未逐项执行 |
| `tests/validate_core_optional_clip_pack.mjs` | 现行通用 T1；本轮未逐项执行 |
| `tests/validate_diegetic_socket_data.mjs` | 现行通用 T1；本轮未逐项执行 |
| `tests/validate_emplacement.mjs` | 现行通用 T1；本轮未逐项执行 |
| `tests/validate_enemy_contacts.mjs` | 现行通用 T1；本轮未逐项执行 |
| `tests/validate_enemy_spawn_runtime.mjs` | 现行通用 T1；本轮未逐项执行 |
| `tests/validate_frost_nova_kill_settlement.mjs` | 现行通用 T1；本轮未逐项执行 |
| `tests/validate_launcher_settlement_ux.mjs` | 现行通用 T1；本轮未逐项执行 |
| `tests/validate_marble_shop.mjs` | 现行通用 T1；本轮未逐项执行 |
| `tests/validate_marble_shop_feedback.mjs` | 现行通用 T1；本轮未逐项执行 |
| `tests/validate_mobile_ui_contracts.mjs` | 现行通用 T1；本轮未逐项执行 |
| `tests/validate_phase_contracts.mjs` | 现行通用 T1；本轮未逐项执行 |
| `tests/validate_pinboard_collection.mjs` | 现行通用 T1；本轮未逐项执行 |
| `tests/validate_pinboard_geometry.mjs` | 现行通用 T1；本轮未逐项执行 |
| `tests/validate_pinboard_mechanisms.mjs` | 现行通用 T1；本轮未逐项执行 |
| `tests/validate_pinboard_reveal.mjs` | 现行通用 T1；本轮未逐项执行 |
| `tests/validate_pixel_art_mode.mjs` | 现行通用 T1；本轮未逐项执行 |
| `tests/validate_pixel_enemy_semantics.mjs` | 现行通用 T1；本轮未逐项执行 |
| `tests/validate_pixel_peg_contact.mjs` | 现行通用 T1；本轮未逐项执行 |
| `tests/validate_potion_c6_nesting_ui.mjs` | 现行通用 T1；本轮未逐项执行 |
| `tests/validate_potion_nesting.mjs` | 现行通用 T1；本轮未逐项执行 |
| `tests/validate_potion_spell_content.mjs` | 现行通用 T1；本轮未逐项执行 |
| `tests/validate_potion_spell_tree_combat.mjs` | 现行通用 T1；本轮未逐项执行 |
| `tests/validate_potion_vfx_contract.mjs` | 现行通用 T1；本轮未逐项执行 |
| `tests/validate_relic_choices.mjs` | 现行通用 T1；本轮未逐项执行 |
| `tests/validate_relic_echo.mjs` | 现行通用 T1；本轮未逐项执行 |
| `tests/validate_run_lifecycle.mjs` | 现行通用 T1；本轮未逐项执行 |
| `tests/validate_rune_arrangement.mjs` | 现行通用 T1；本轮未逐项执行 |
| `tests/validate_rune_loadout_persistence.mjs` | 现行通用 T1；本轮未逐项执行 |
| `tests/validate_rune_spell_forms.mjs` | 现行通用 T1；本轮未逐项执行 |
| `tests/validate_spell_vfx_design.mjs` | 现行通用 T1；本轮未逐项执行 |
| `tests/validate_suno_midi_pipeline.mjs` | 现行通用 T1；本轮未逐项执行 |
| `tests/validate_tutorial_flow.mjs` | 现行通用 T1；本轮未逐项执行 |
| `tests/validate_ui_terminology.mjs` | 现行通用 T1；本轮未逐项执行 |
| `tests/validate_v12_systems.mjs` | 历史版本合同，仍属现行 T1，不可直接视为退役；本轮未执行 |
| `tests/validate_v131_refinement.mjs` | 历史版本合同，仍属现行 T1，不可直接视为退役；本轮未执行 |
| `tests/validate_v132_visuals_ux.mjs` | 历史版本合同，仍属现行 T1，不可直接视为退役；本轮未执行 |
| `tests/validate_v133_ui_refinement.mjs` | 历史版本合同，仍属现行 T1，不可直接视为退役；本轮未执行 |
| `tests/validate_v134_juice_audio.mjs` | 历史版本合同，仍属现行 T1，不可直接视为退役；本轮未执行 |
| `tests/validate_v135_dark_alchemy.mjs` | 历史版本合同，仍属现行 T1，不可直接视为退役；本轮未执行 |
| `tests/validate_v136_visual_codex.mjs` | 历史版本合同，仍属现行 T1，不可直接视为退役；本轮未执行 |
| `tests/validate_v137_scheme_c_audio.mjs` | 历史版本合同，仍属现行 T1，不可直接视为退役；本轮未执行 |
| `tests/validate_v13_systems.mjs` | 历史版本合同，仍属现行 T1，不可直接视为退役；本轮未执行 |
| `tests/validate_v140_polish_overhaul.mjs` | 历史版本合同，仍属现行 T1，不可直接视为退役；本轮未执行 |
| `tests/validate_v150_master_redesign.mjs` | 历史版本合同，仍属现行 T1，不可直接视为退役；本轮未执行 |
| `tests/validate_v151_anatomy_bubble.mjs` | 历史版本合同，仍属现行 T1，不可直接视为退役；本轮未执行 |
| `tests/validate_v151_audio_richness.mjs` | 历史版本合同，仍属现行 T1，不可直接视为退役；本轮未执行 |
| `tests/validate_v151_diegetic_cannon.mjs` | 历史版本合同，仍属现行 T1，不可直接视为退役；本轮未执行 |
| `tests/validate_v151_fever.mjs` | 历史版本合同，仍属现行 T1，不可直接视为退役；本轮未执行 |
| `tests/validate_v151_merchant_drawer.mjs` | 历史版本合同，仍属现行 T1，不可直接视为退役；本轮未执行 |
| `tests/validate_v151_scoring_scale.mjs` | 历史版本合同，仍属现行 T1，不可直接视为退役；本轮未执行 |
| `tests/validate_v151_transcendent_codex.mjs` | 历史版本合同，仍属现行 T1，不可直接视为退役；本轮未执行 |
| `tests/validate_v151_ui_shell_noscroll.mjs` | 历史版本合同，仍属现行 T1，不可直接视为退役；本轮未执行 |
| `tests/validate_v151_unified_orb_vfx.mjs` | 历史版本合同，仍属现行 T1，不可直接视为退役；本轮未执行 |
| `tests/validate_v151_workshop_scenes.mjs` | 历史版本合同，仍属现行 T1，不可直接视为退役；本轮未执行 |
| `tests/validate_v152_truthbook_mobile.mjs` | 历史版本合同，仍属现行 T1，不可直接视为退役；本轮未执行 |
| `tests/validate_v153_ui_refactor.mjs` | 历史版本合同，仍属现行 T1，不可直接视为退役；本轮未执行 |
| `tests/validate_v154_cat_reachability.mjs` | 历史版本合同，仍属现行 T1，不可直接视为退役；本轮未执行 |
| `tests/validate_v154_compound_burst.mjs` | 历史版本合同，仍属现行 T1，不可直接视为退役；本轮未执行 |
| `tests/validate_v154_crystal_enemies.mjs` | 历史版本合同，仍属现行 T1，不可直接视为退役；本轮未执行 |
| `tests/validate_v154_e2e_damage.mjs` | 历史版本合同，仍属现行 T1，不可直接视为退役；本轮未执行 |
| `tests/validate_v154_pinball_e2e.mjs` | 历史版本合同，仍属现行 T1，不可直接视为退役；本轮未执行 |
| `tests/validate_v154_pinball_geometry.mjs` | 历史版本合同，仍属现行 T1，不可直接视为退役；本轮未执行 |
| `tests/validate_v154_pinball_mechanisms.mjs` | 历史版本合同，仍属现行 T1，不可直接视为退役；本轮未执行 |
| `tests/validate_v154_save_roundtrip.mjs` | 历史版本合同，仍属现行 T1，不可直接视为退役；本轮未执行 |
| `tests/validate_v154_skill_e2e.mjs` | 历史版本合同，仍属现行 T1，不可直接视为退役；本轮未执行 |
| `tests/validate_v154_skill_synergy.mjs` | 历史版本合同，仍属现行 T1，不可直接视为退役；本轮未执行 |
| `tests/validate_v154_skill_synergy_t0_parity.mjs` | 历史版本合同，仍属现行 T1，不可直接视为退役；本轮未执行 |
| `tests/validate_v154_ui_visual_gate.mjs` | 历史版本合同，仍属现行 T1，不可直接视为退役；本轮未执行 |
| `tests/validate_v160_boss_custos_arche.mjs` | 历史版本合同，仍属现行 T1，不可直接视为退役；本轮未执行 |
| `tests/validate_v160_campaign_curve.mjs` | 历史版本合同，仍属现行 T1，不可直接视为退役；本轮未执行 |
| `tests/validate_v160_crystal_terrain.mjs` | 历史版本合同，仍属现行 T1，不可直接视为退役；本轮未执行 |
| `tests/validate_v160_eca_narrative_and_ui.mjs` | 历史版本合同，仍属现行 T1，不可直接视为退役；本轮未执行 |
| `tests/validate_v160_fusion_boss_pack_vfx.mjs` | 历史版本合同，仍属现行 T1，不可直接视为退役；本轮未执行 |
| `tests/validate_v161_forge_boss_table.mjs` | 历史版本合同，仍属现行 T1，不可直接视为退役；本轮未执行 |
| `tests/validate_v162_audio_tiers_and_polish.mjs` | 历史版本合同，仍属现行 T1，不可直接视为退役；本轮未执行 |
| `tests/validate_v163_workbench_foley_orbs.mjs` | 历史版本合同，仍属现行 T1，不可直接视为退役；本轮未执行 |
| `tests/validate_v164_editor_shop_restrictions.mjs` | 历史版本合同，仍属现行 T1，不可直接视为退役；本轮未执行 |
| `tests/validate_v166_terrain_boss_packs_rarity.mjs` | 历史版本合同，仍属现行 T1，不可直接视为退役；本轮未执行 |
| `tests/validate_v167_pack_gacha_pierce_grafts_rune_ui.mjs` | 历史版本合同，仍属现行 T1，不可直接视为退役；本轮未执行 |
| `tests/validate_v168_p0_diegetic_hitstop_cannon.mjs` | 历史版本合同，仍属现行 T1，不可直接视为退役；本轮未执行 |
| `tests/validate_v169_p1_fever_anvil_boss_shop_orb_book.mjs` | 历史版本合同，仍属现行 T1，不可直接视为退役；本轮未执行 |
| `tests/validate_v170_roundtable_v2_pwa_and_bgroup.mjs` | 历史版本合同，仍属现行 T1，不可直接视为退役；本轮未执行 |
| `tests/validate_v171_patrol_sword_scaling_condense_specials.mjs` | 版本命名的现行回归，核心玩法基线；本轮定向通过 |
| `tests/validate_v172_cap50_perks_affix_fibvenom_scatter20.mjs` | 版本命名的现行回归，核心玩法基线；本轮定向通过 |
| `tests/validate_wave_presets.mjs` | 现行通用 T1；本轮未逐项执行 |
| `tests/validate_workshop_ammo_persistence.mjs` | 现行通用 T1；本轮未逐项执行 |
| `tests/validate_workshop_board_devices.mjs` | 现行通用 T1；本轮未逐项执行 |
| `tests/validate_workshop_flow.mjs` | 现行通用 T1；本轮未逐项执行 |
| `tests/validate_workshop_inlets.mjs` | 现行通用 T1；本轮未逐项执行 |
| `tests/validate_workshop_manual_replay.mjs` | 现行通用 T1；本轮未逐项执行 |
| `tests/validate_workshop_playback.mjs` | 现行通用 T1；本轮未逐项执行 |
| `tests/validate_workshop_presentation.mjs` | 现行通用 T1；本轮未逐项执行 |
| `tests/validate_workshop_regrind.mjs` | 现行通用 T1；本轮未逐项执行 |
| `tests/validate_workshop_scene.mjs` | 现行通用 T1；本轮未逐项执行 |
| `tests/validate_workshop_skip_launch.mjs` | 现行通用 T1；本轮未逐项执行 |
| `tests/validate_workshop_trial.mjs` | 现行通用 T1；本轮未逐项执行 |
| `tests/validate_world_march_phase1.mjs` | 未跟踪 world_march 门禁，现行 T1 会纳入；本轮定向通过 |
| `tests/validate_world_march_phase2_3.mjs` | 未跟踪 world_march 门禁，现行 T1 会纳入；本轮定向通过 |
| `tests/validate_world_march_phase4.mjs` | 未跟踪 world_march 门禁，现行 T1 会纳入；本轮定向通过 |
| `tests/validate_world_sim.mjs` | 世界模拟现役门禁；本轮定向通过 |

### 测试清理的精确候选

1. `validate_launcher_settlement_ux.mjs` 固定旧 `runShopEndOfRunFragmentSettle=1.0` 仍可保护标准局，战役必须有独立的 0 结转和四条漏币测试。配置常量保留不等于允许战役串账。
2. `validate_v151_fever.mjs` 对常量 10 的断言可继续保护标准局。战役应另验首次 6、蓝图第二次 8、后续 10 的真实状态变化，当前实现与蓝图有差异。
3. `validate_v151_diegetic_cannon.mjs`、`validate_v151_workshop_scenes.mjs`、`validate_v151_transcendent_codex.mjs` 的旧式桩只作结构回归，不能因为退出 0 就声明像素、几何或触控已验收。
4. 不存在已找到的统一“退役验证器”登记。要迁走某文件，先比对现役合同和替代门禁，调整 `tests/README.md` 的遍历规则，再实际运行剩余门禁。此处只是治理建议，并未批准降低门槛。

## 五、生产主仓／原型沙盒／退役归档三分治理建议

| 层级 | 精确范围与去向 | 并轨或清理条件 |
|---|---|---|
| 生产主仓 | `src/campaign/` 的 3 个新文件、`src/world_march/`、`src/world_sim/campaign/`、`src/ui/` 的 3 个新控制器，以及本批有依赖的已跟踪代码、10 个新验证器 | 先处理 03 的重复兑换、零网络缩放、未接入天赋和真实门禁路径。按 WP 依赖审阅并运行生产入口、回归与存档恢复后再作为候选整合。标准局和战役要分开验证。 |
| 原型沙盒 | `scratch/rd_pbr_pixel/rd4_true_combat/`、`rd6_gathering_plinko/`、`rd7_terrain_pipeline/`、`rd7_silhouette_hybrid/`、`rd8_unified_combat_slice/`，以及 `tools/world_march_lab/` | 保留可复现入口和验收材料。RD-6 依赖生产 `src/plinko_physics.js`，RD-7 战斗依赖 RD-4，RD-8 使用 RD-7 资源与走廊包。迁移前画清依赖，优先迁渲染接口和资源，不把固定模拟战斗或 22/24 米规则覆盖生产权威。 |
| 原型素材/证据 | `scratch/ss_ammo/`、`ss_core/`、`ss_devices/`、`ss_enemies/`、`ss_poc/`、`ss_terrain/`、`scratch/rd_world_meso_research/` | 按运行时资产、设计证据、可重建图与唯一源分类。先核引用、许可证、尺寸和当前使用状态，再迁至项目约定的资产或研究位置。不得批量删图或把生成截图当生产资源。 |
| 历史候选归档 | `scratch/07_backup_v1.md`、`scratch/07_backup_v2.md`、旧截图/临时探针、被后续版本取代的 RD 文档及证据 | “旧”不等于已退役。核最新版本、引用和仍在运行的写作者，保留验收链和唯一证据后，再按项目 `docs/archive/` 规则迁移文档。大体量可重建缓存单独确认，不与历史成果混档。 |
| 不入库本地状态 | `scratch/cprof-cdp/` 及疑似浏览器缓存／会话文件 | 不读取内容、不复制、不提交；经会话使用者确认用途和备份后才处理。单次 .gitignore 调整或删除都属于后续实际修改，本轮不做。 |

### 建议的并轨顺序

1. 保存和复核当前 WP 与世界模拟的依赖闭包，先解决跨账本重复兑换和断网增益，补双门禁真实触发及逐天赋消费验证。
2. 用真实战役入口核验 18 行／格、地形事件、Boss、设施、整备、存档恢复及真死跨世，分别保护 20F 模式。用新模型重新跑经济和血量，而非复用桌游旧数值墙。
3. RD-4/6/7/8 以只读接口适配生产规则，优先复用渲染、几何及有来源的资源。RD-7 为种子 101 构建快照，实时世界接入须另作实现和验证。
4. 按产品现行设计确定哪些设计文档是权威、哪些是历史。之后再迁移旧报告与可重建产物，更新索引和引用，不在证据链尚未接收时删除。

## 六、快照中所有未跟踪文件的精确路径

本节由 `git status --porcelain=v1 -z --untracked-files=all` 枚举，按上面的归属范围分组。只包含 Git 未跟踪文件，不把忽略文件、目录本身或远端版本算入。04 自身在创建前按本次独占输出补入。每组内均为逐文件路径，不以通配符代替清单。

<details>
<summary>docs/design 其他（5 个）</summary>

```text
docs/design/diegetic_ui_art_bible.md
docs/design/v17_facility_upgrade_system.md
docs/design/v17_mechanics_pacing_director_audit.md
docs/design/v17_ui_ux_vfx_craft_audit.md
docs/design/workshop_roundtable_diegetic_blueprint.md
```

</details>

<details>
<summary>docs/design/_audit_parts（4 个）</summary>

```text
docs/design/_audit_parts/part_a_workshop_anvil.md
docs/design/_audit_parts/part_b_plinko_gacha_shop.md
docs/design/_audit_parts/part_c_hud_bulletcard_boss.md
docs/design/_audit_parts/part_d_engine_scatter.md
```

</details>

<details>
<summary>docs/design/campaign 新文档（5 个）</summary>

```text
docs/design/campaign/03_dynamic_world_ecosystem_charter_and_ac.md
docs/design/campaign/04_crystal_physics_and_island_canon.md
docs/design/campaign/05_dynamic_world_sim_and_legend_ecology.md
docs/design/campaign/06_ring_progression_bosses_and_emergent_campaign.md
docs/design/campaign/07_opus_heterogeneous_acceptance_report.md
```

</details>

<details>
<summary>docs/design/master_consolidation 其他（10 个）</summary>

```text
docs/design/master_consolidation/oa/board.md
docs/design/master_consolidation/oa/decisions.md
docs/design/master_consolidation/oa/project.md
docs/design/master_consolidation/oa/risks.md
docs/design/master_consolidation/prompts/p1_gameplay_code.md
docs/design/master_consolidation/prompts/p1_visual_pipe.md
docs/design/master_consolidation/prompts/p1_world_canon.md
docs/design/master_consolidation/verbatim_req/CONVERSATION_CATALOG.json
docs/design/master_consolidation/verbatim_req/REQ_LEDGER_VERBATIM.json
docs/design/master_consolidation/verbatim_req/REQ_LEDGER_VERBATIM.md
```

</details>

<details>
<summary>docs/design/master_consolidation/tracks 其他（1 个）</summary>

```text
docs/design/master_consolidation/tracks/01_world_canon_story_sim_alignment.md
```

</details>

<details>
<summary>docs/design/master_consolidation/tracks 本次（2 个）</summary>

```text
docs/design/master_consolidation/tracks/03_gameplay_economy_runtime_alignment.md
docs/design/master_consolidation/tracks/04_repo_hygiene_code_vs_docs_inventory.md
```

</details>

<details>
<summary>docs/design/world-march（9 个）</summary>

```text
docs/design/world-march/00_system_experts_charter_and_ac.md
docs/design/world-march/01_world_sim_fog_and_boss_ecology.md
docs/design/world-march/02_continuous_march_and_multidir_combat.md
docs/design/world-march/03_enemy_attributes_mechanics_and_knockback_eval.md
docs/design/world-march/04_march_battlefield_terrain_and_scene_craft.md
docs/design/world-march/05_opus_acceptance_report.md
docs/design/world-march/05_opus_acceptance_report_v2.md
docs/design/world-march/06_locked_decisions_and_phase1_roadmap.md
docs/design/world-march/07_game_integration_assessment_and_architecture.md
```

</details>

<details>
<summary>scratch/(root files)（68 个）</summary>

```text
scratch/07_backup_v1.md
scratch/07_backup_v2.md
scratch/cdp.mjs
scratch/cmp_shot.js
scratch/cmp_v1_v2.py
scratch/gen_coords.py
scratch/independent_acceptance_audit_20261209.md
scratch/ins_611.py
scratch/ins_row.py
scratch/interact.js
scratch/lint07.py
scratch/noredirect_server.py
scratch/patch_lazy_onerror.py
scratch/patch_v2.py
scratch/patch_v21.py
scratch/patch_v2b.py
scratch/patch_v2c.py
scratch/patch_v2d.py
scratch/patch_v2e.py
scratch/patch_v2f.py
scratch/patch_v2g.py
scratch/probe_final.py
scratch/probe_hue.py
scratch/probe_samples.py
scratch/probe_st01_v4.py
scratch/probe_st01_v4_anchors.py
scratch/probe_st01_v4_anchors2.py
scratch/probe_st01_v4_anchors3.py
scratch/probe_table.py
scratch/probe_v2.py
scratch/probe_v2b.py
scratch/probe_v2c.py
scratch/probe_v2d.py
scratch/read_probe.py
scratch/readability_report.json
scratch/readability_report_v1.json
scratch/readability_report_v2.json
scratch/scroll_gald.js
scratch/shot_cmp_1280.png
scratch/shot_file_390.png
scratch/shot_final_1280x800.png
scratch/shot_final_390x844.png
scratch/shot_final_844x390.png
scratch/shot_fresh_390.png
scratch/shot_http_1280x800.png
scratch/shot_http_844x390.png
scratch/shot_http_noslash_390.png
scratch/shot_http_slash_390.png
scratch/shot_plates_390.png
scratch/shot_steps_390.png
scratch/shot_v22_390.png
scratch/shot_v22_plates_1280.png
scratch/shot_v22_plates_390.png
scratch/shot_wide_390.png
scratch/st01_v4_anchors.png
scratch/st01_v4_anchors2.png
scratch/st01_v4_anchors3.png
scratch/st02_vfx_stack_proof.png
scratch/steps.js
scratch/swarm-retro.md
scratch/swarm_meta_audit.md
scratch/tabletop_playthrough_polish_20261210.md
scratch/v3_hub_1280.png
scratch/v3_v08_1280.png
scratch/v_tmp.png
scratch/verify.js
scratch/voxel_3d_pixel_feasibility_20261209.md
scratch/widest.js
```

</details>

<details>
<summary>scratch/cprof-cdp（278 个）</summary>

```text
scratch/cprof-cdp/Crashpad/metadata
scratch/cprof-cdp/Crashpad/settings.dat
scratch/cprof-cdp/CrashpadMetrics-active.pma
scratch/cprof-cdp/Default/Account Web Data
scratch/cprof-cdp/Default/Account Web Data-journal
scratch/cprof-cdp/Default/Affiliation Database
scratch/cprof-cdp/Default/Affiliation Database-journal
scratch/cprof-cdp/Default/Cache/Cache_Data/data_0
scratch/cprof-cdp/Default/Cache/Cache_Data/data_1
scratch/cprof-cdp/Default/Cache/Cache_Data/data_2
scratch/cprof-cdp/Default/Cache/Cache_Data/data_3
scratch/cprof-cdp/Default/Cache/Cache_Data/f_000001
scratch/cprof-cdp/Default/Cache/Cache_Data/f_000002
scratch/cprof-cdp/Default/Cache/Cache_Data/f_000003
scratch/cprof-cdp/Default/Cache/Cache_Data/f_000004
scratch/cprof-cdp/Default/Cache/Cache_Data/f_000005
scratch/cprof-cdp/Default/Cache/Cache_Data/f_000006
scratch/cprof-cdp/Default/Cache/Cache_Data/f_000007
scratch/cprof-cdp/Default/Cache/Cache_Data/f_000008
scratch/cprof-cdp/Default/Cache/Cache_Data/f_000009
scratch/cprof-cdp/Default/Cache/Cache_Data/f_00000a
scratch/cprof-cdp/Default/Cache/Cache_Data/f_00000b
scratch/cprof-cdp/Default/Cache/Cache_Data/f_00000c
scratch/cprof-cdp/Default/Cache/Cache_Data/f_00000d
scratch/cprof-cdp/Default/Cache/Cache_Data/f_00000e
scratch/cprof-cdp/Default/Cache/Cache_Data/f_00000f
scratch/cprof-cdp/Default/Cache/Cache_Data/f_000010
scratch/cprof-cdp/Default/Cache/Cache_Data/f_000011
scratch/cprof-cdp/Default/Cache/Cache_Data/f_000012
scratch/cprof-cdp/Default/Cache/Cache_Data/f_000013
scratch/cprof-cdp/Default/Cache/Cache_Data/f_000014
scratch/cprof-cdp/Default/Cache/Cache_Data/f_000015
scratch/cprof-cdp/Default/Cache/Cache_Data/f_000016
scratch/cprof-cdp/Default/Cache/Cache_Data/f_000017
scratch/cprof-cdp/Default/Cache/Cache_Data/f_000018
scratch/cprof-cdp/Default/Cache/Cache_Data/f_000019
scratch/cprof-cdp/Default/Cache/Cache_Data/f_00001a
scratch/cprof-cdp/Default/Cache/Cache_Data/f_00001b
scratch/cprof-cdp/Default/Cache/Cache_Data/f_00001c
scratch/cprof-cdp/Default/Cache/Cache_Data/f_00001d
scratch/cprof-cdp/Default/Cache/Cache_Data/f_00001e
scratch/cprof-cdp/Default/Cache/Cache_Data/f_00001f
scratch/cprof-cdp/Default/Cache/Cache_Data/f_000020
scratch/cprof-cdp/Default/Cache/Cache_Data/f_000021
scratch/cprof-cdp/Default/Cache/Cache_Data/f_000022
scratch/cprof-cdp/Default/Cache/Cache_Data/f_000023
scratch/cprof-cdp/Default/Cache/Cache_Data/f_000024
scratch/cprof-cdp/Default/Cache/Cache_Data/f_000025
scratch/cprof-cdp/Default/Cache/Cache_Data/f_000026
scratch/cprof-cdp/Default/Cache/Cache_Data/f_000027
scratch/cprof-cdp/Default/Cache/Cache_Data/f_000028
scratch/cprof-cdp/Default/Cache/Cache_Data/f_000029
scratch/cprof-cdp/Default/Cache/Cache_Data/f_00002a
scratch/cprof-cdp/Default/Cache/Cache_Data/f_00002b
scratch/cprof-cdp/Default/Cache/Cache_Data/f_00002c
scratch/cprof-cdp/Default/Cache/Cache_Data/f_00002d
scratch/cprof-cdp/Default/Cache/Cache_Data/f_00002e
scratch/cprof-cdp/Default/Cache/Cache_Data/f_00002f
scratch/cprof-cdp/Default/Cache/Cache_Data/f_000030
scratch/cprof-cdp/Default/Cache/Cache_Data/f_000031
scratch/cprof-cdp/Default/Cache/Cache_Data/f_000032
scratch/cprof-cdp/Default/Cache/Cache_Data/f_000033
scratch/cprof-cdp/Default/Cache/Cache_Data/f_000034
scratch/cprof-cdp/Default/Cache/Cache_Data/f_000035
scratch/cprof-cdp/Default/Cache/Cache_Data/f_000036
scratch/cprof-cdp/Default/Cache/Cache_Data/f_000037
scratch/cprof-cdp/Default/Cache/Cache_Data/f_000038
scratch/cprof-cdp/Default/Cache/Cache_Data/f_000039
scratch/cprof-cdp/Default/Cache/Cache_Data/f_00003a
scratch/cprof-cdp/Default/Cache/Cache_Data/f_00003b
scratch/cprof-cdp/Default/Cache/Cache_Data/f_00003c
scratch/cprof-cdp/Default/Cache/Cache_Data/f_00003d
scratch/cprof-cdp/Default/Cache/Cache_Data/f_00003e
scratch/cprof-cdp/Default/Cache/Cache_Data/f_00003f
scratch/cprof-cdp/Default/Cache/Cache_Data/f_000040
scratch/cprof-cdp/Default/Cache/Cache_Data/f_000041
scratch/cprof-cdp/Default/Cache/Cache_Data/f_000042
scratch/cprof-cdp/Default/Cache/Cache_Data/f_000043
scratch/cprof-cdp/Default/Cache/Cache_Data/f_000044
scratch/cprof-cdp/Default/Cache/Cache_Data/f_000045
scratch/cprof-cdp/Default/Cache/Cache_Data/f_000046
scratch/cprof-cdp/Default/Cache/Cache_Data/f_000047
scratch/cprof-cdp/Default/Cache/Cache_Data/f_000048
scratch/cprof-cdp/Default/Cache/Cache_Data/f_000049
scratch/cprof-cdp/Default/Cache/Cache_Data/f_00004a
scratch/cprof-cdp/Default/Cache/Cache_Data/f_00004b
scratch/cprof-cdp/Default/Cache/Cache_Data/f_00004c
scratch/cprof-cdp/Default/Cache/Cache_Data/f_00004d
scratch/cprof-cdp/Default/Cache/Cache_Data/f_00004e
scratch/cprof-cdp/Default/Cache/Cache_Data/f_00004f
scratch/cprof-cdp/Default/Cache/Cache_Data/f_000050
scratch/cprof-cdp/Default/Cache/Cache_Data/f_000051
scratch/cprof-cdp/Default/Cache/Cache_Data/f_000052
scratch/cprof-cdp/Default/Cache/Cache_Data/f_000053
scratch/cprof-cdp/Default/Cache/Cache_Data/f_000054
scratch/cprof-cdp/Default/Cache/Cache_Data/index
scratch/cprof-cdp/Default/Cache/No_Vary_Search/journal.baj
scratch/cprof-cdp/Default/Cache/No_Vary_Search/snapshot.baf
scratch/cprof-cdp/Default/ClientCertificates/LOCK
scratch/cprof-cdp/Default/ClientCertificates/LOG
scratch/cprof-cdp/Default/ClientCertificates/LOG.old
scratch/cprof-cdp/Default/Code Cache/js/index
scratch/cprof-cdp/Default/Code Cache/js/index-dir/the-real-index
scratch/cprof-cdp/Default/Code Cache/wasm/index
scratch/cprof-cdp/Default/Code Cache/wasm/index-dir/the-real-index
scratch/cprof-cdp/Default/DawnGraphiteCache/data_0
scratch/cprof-cdp/Default/DawnGraphiteCache/data_1
scratch/cprof-cdp/Default/DawnGraphiteCache/data_2
scratch/cprof-cdp/Default/DawnGraphiteCache/data_3
scratch/cprof-cdp/Default/DawnGraphiteCache/index
scratch/cprof-cdp/Default/DawnWebGPUCache/data_0
scratch/cprof-cdp/Default/DawnWebGPUCache/data_1
scratch/cprof-cdp/Default/DawnWebGPUCache/data_2
scratch/cprof-cdp/Default/DawnWebGPUCache/data_3
scratch/cprof-cdp/Default/DawnWebGPUCache/index
scratch/cprof-cdp/Default/Extension Rules/000003.log
scratch/cprof-cdp/Default/Extension Rules/CURRENT
scratch/cprof-cdp/Default/Extension Rules/LOCK
scratch/cprof-cdp/Default/Extension Rules/LOG
scratch/cprof-cdp/Default/Extension Rules/LOG.old
scratch/cprof-cdp/Default/Extension Rules/MANIFEST-000001
scratch/cprof-cdp/Default/Extension Scripts/000003.log
scratch/cprof-cdp/Default/Extension Scripts/CURRENT
scratch/cprof-cdp/Default/Extension Scripts/LOCK
scratch/cprof-cdp/Default/Extension Scripts/LOG
scratch/cprof-cdp/Default/Extension Scripts/LOG.old
scratch/cprof-cdp/Default/Extension Scripts/MANIFEST-000001
scratch/cprof-cdp/Default/Extension State/000003.log
scratch/cprof-cdp/Default/Extension State/CURRENT
scratch/cprof-cdp/Default/Extension State/LOCK
scratch/cprof-cdp/Default/Extension State/LOG
scratch/cprof-cdp/Default/Extension State/LOG.old
scratch/cprof-cdp/Default/Extension State/MANIFEST-000001
scratch/cprof-cdp/Default/Favicons
scratch/cprof-cdp/Default/Favicons-journal
scratch/cprof-cdp/Default/GPUCache/data_0
scratch/cprof-cdp/Default/GPUCache/data_1
scratch/cprof-cdp/Default/GPUCache/data_2
scratch/cprof-cdp/Default/GPUCache/data_3
scratch/cprof-cdp/Default/GPUCache/index
scratch/cprof-cdp/Default/History
scratch/cprof-cdp/Default/History-journal
scratch/cprof-cdp/Default/LOCK
scratch/cprof-cdp/Default/LOG
scratch/cprof-cdp/Default/LOG.old
scratch/cprof-cdp/Default/Local Storage/leveldb/000003.log
scratch/cprof-cdp/Default/Local Storage/leveldb/CURRENT
scratch/cprof-cdp/Default/Local Storage/leveldb/LOCK
scratch/cprof-cdp/Default/Local Storage/leveldb/LOG
scratch/cprof-cdp/Default/Local Storage/leveldb/LOG.old
scratch/cprof-cdp/Default/Local Storage/leveldb/MANIFEST-000001
scratch/cprof-cdp/Default/Login Data
scratch/cprof-cdp/Default/Login Data For Account
scratch/cprof-cdp/Default/Login Data For Account-journal
scratch/cprof-cdp/Default/Login Data-journal
scratch/cprof-cdp/Default/Network Action Predictor
scratch/cprof-cdp/Default/Network Action Predictor-journal
scratch/cprof-cdp/Default/Network/Cookies
scratch/cprof-cdp/Default/Network/Cookies-journal
scratch/cprof-cdp/Default/Network/Device Bound Sessions
scratch/cprof-cdp/Default/Network/Device Bound Sessions-journal
scratch/cprof-cdp/Default/Network/NetworkDataMigrated
scratch/cprof-cdp/Default/Network/Reporting and NEL
scratch/cprof-cdp/Default/Network/Reporting and NEL-journal
scratch/cprof-cdp/Default/Network/Trust Tokens
scratch/cprof-cdp/Default/Network/Trust Tokens-journal
scratch/cprof-cdp/Default/PersistentOriginTrials/LOCK
scratch/cprof-cdp/Default/PersistentOriginTrials/LOG
scratch/cprof-cdp/Default/PersistentOriginTrials/LOG.old
scratch/cprof-cdp/Default/README
scratch/cprof-cdp/Default/Safe Browsing Network/NetworkDataMigrated
scratch/cprof-cdp/Default/Segmentation Platform/SegmentInfoDB/LOCK
scratch/cprof-cdp/Default/Segmentation Platform/SegmentInfoDB/LOG
scratch/cprof-cdp/Default/Segmentation Platform/SegmentInfoDB/LOG.old
scratch/cprof-cdp/Default/Segmentation Platform/SignalDB/LOCK
scratch/cprof-cdp/Default/Segmentation Platform/SignalDB/LOG
scratch/cprof-cdp/Default/Segmentation Platform/SignalDB/LOG.old
scratch/cprof-cdp/Default/Segmentation Platform/SignalStorageConfigDB/LOCK
scratch/cprof-cdp/Default/Segmentation Platform/SignalStorageConfigDB/LOG
scratch/cprof-cdp/Default/Segmentation Platform/SignalStorageConfigDB/LOG.old
scratch/cprof-cdp/Default/ServerCertificate
scratch/cprof-cdp/Default/ServerCertificate-journal
scratch/cprof-cdp/Default/Service Worker/Database/000003.log
scratch/cprof-cdp/Default/Service Worker/Database/CURRENT
scratch/cprof-cdp/Default/Service Worker/Database/LOCK
scratch/cprof-cdp/Default/Service Worker/Database/LOG
scratch/cprof-cdp/Default/Service Worker/Database/LOG.old
scratch/cprof-cdp/Default/Service Worker/Database/MANIFEST-000001
scratch/cprof-cdp/Default/Service Worker/ScriptCache/2cc80dabc69f58b6_0
scratch/cprof-cdp/Default/Service Worker/ScriptCache/2cc80dabc69f58b6_1
scratch/cprof-cdp/Default/Service Worker/ScriptCache/4cb013792b196a35_0
scratch/cprof-cdp/Default/Service Worker/ScriptCache/ba23d8ecda68de77_0
scratch/cprof-cdp/Default/Service Worker/ScriptCache/ba23d8ecda68de77_1
scratch/cprof-cdp/Default/Service Worker/ScriptCache/f1cdccba37924bda_0
scratch/cprof-cdp/Default/Service Worker/ScriptCache/index
scratch/cprof-cdp/Default/Service Worker/ScriptCache/index-dir/the-real-index
scratch/cprof-cdp/Default/Session Storage/000003.log
scratch/cprof-cdp/Default/Session Storage/CURRENT
scratch/cprof-cdp/Default/Session Storage/LOCK
scratch/cprof-cdp/Default/Session Storage/LOG
scratch/cprof-cdp/Default/Session Storage/MANIFEST-000001
scratch/cprof-cdp/Default/Sessions/Session_13441285822877557
scratch/cprof-cdp/Default/Sessions/Session_13441285889422232
scratch/cprof-cdp/Default/Sessions_Encrypted/Session_13441285822918277
scratch/cprof-cdp/Default/Sessions_Encrypted/Session_13441285889470074
scratch/cprof-cdp/Default/Shared Dictionary/cache/index
scratch/cprof-cdp/Default/Shared Dictionary/cache/index-dir/the-real-index
scratch/cprof-cdp/Default/Shared Dictionary/db
scratch/cprof-cdp/Default/Shared Dictionary/db-journal
scratch/cprof-cdp/Default/Site Characteristics Database/000003.log
scratch/cprof-cdp/Default/Site Characteristics Database/CURRENT
scratch/cprof-cdp/Default/Site Characteristics Database/LOCK
scratch/cprof-cdp/Default/Site Characteristics Database/LOG
scratch/cprof-cdp/Default/Site Characteristics Database/LOG.old
scratch/cprof-cdp/Default/Site Characteristics Database/MANIFEST-000001
scratch/cprof-cdp/Default/Sync Data/LevelDB/000003.log
scratch/cprof-cdp/Default/Sync Data/LevelDB/CURRENT
scratch/cprof-cdp/Default/Sync Data/LevelDB/LOCK
scratch/cprof-cdp/Default/Sync Data/LevelDB/LOG
scratch/cprof-cdp/Default/Sync Data/LevelDB/LOG.old
scratch/cprof-cdp/Default/Sync Data/LevelDB/MANIFEST-000001
scratch/cprof-cdp/Default/Top Sites
scratch/cprof-cdp/Default/Top Sites-journal
scratch/cprof-cdp/Default/Web Data
scratch/cprof-cdp/Default/Web Data-journal
scratch/cprof-cdp/Default/WebStorage/QuotaManager
scratch/cprof-cdp/Default/WebStorage/QuotaManager-journal
scratch/cprof-cdp/Default/chrome_cart_db/LOCK
scratch/cprof-cdp/Default/chrome_cart_db/LOG
scratch/cprof-cdp/Default/chrome_cart_db/LOG.old
scratch/cprof-cdp/Default/commerce_subscription_db/LOCK
scratch/cprof-cdp/Default/commerce_subscription_db/LOG
scratch/cprof-cdp/Default/commerce_subscription_db/LOG.old
scratch/cprof-cdp/Default/declarative_performance_observer.db
scratch/cprof-cdp/Default/declarative_performance_observer.db-journal
scratch/cprof-cdp/Default/discount_infos_db/LOCK
scratch/cprof-cdp/Default/discount_infos_db/LOG
scratch/cprof-cdp/Default/discount_infos_db/LOG.old
scratch/cprof-cdp/Default/discounts_db/LOCK
scratch/cprof-cdp/Default/discounts_db/LOG
scratch/cprof-cdp/Default/discounts_db/LOG.old
scratch/cprof-cdp/Default/heavy_ad_intervention_opt_out.db
scratch/cprof-cdp/Default/heavy_ad_intervention_opt_out.db-journal
scratch/cprof-cdp/Default/parcel_tracking_db/LOCK
scratch/cprof-cdp/Default/parcel_tracking_db/LOG
scratch/cprof-cdp/Default/parcel_tracking_db/LOG.old
scratch/cprof-cdp/Default/shared_proto_db/000003.log
scratch/cprof-cdp/Default/shared_proto_db/CURRENT
scratch/cprof-cdp/Default/shared_proto_db/LOCK
scratch/cprof-cdp/Default/shared_proto_db/LOG
scratch/cprof-cdp/Default/shared_proto_db/LOG.old
scratch/cprof-cdp/Default/shared_proto_db/MANIFEST-000001
scratch/cprof-cdp/Default/shared_proto_db/metadata/000003.log
scratch/cprof-cdp/Default/shared_proto_db/metadata/CURRENT
scratch/cprof-cdp/Default/shared_proto_db/metadata/LOCK
scratch/cprof-cdp/Default/shared_proto_db/metadata/LOG
scratch/cprof-cdp/Default/shared_proto_db/metadata/LOG.old
scratch/cprof-cdp/Default/shared_proto_db/metadata/MANIFEST-000001
scratch/cprof-cdp/GPUPersistentCache/DawnGraphiteCache/PKM2JGGGV2EYZOLY3KK23VB7V5RD7YCD/cache.db
scratch/cprof-cdp/GPUPersistentCache/DawnGraphiteCache/PKM2JGGGV2EYZOLY3KK23VB7V5RD7YCD/cache.db-wal
scratch/cprof-cdp/GPUPersistentCache/DawnGraphiteCache/PKM2JGGGV2EYZOLY3KK23VB7V5RD7YCD/cache.journal
scratch/cprof-cdp/GrShaderCache/data_0
scratch/cprof-cdp/GrShaderCache/data_1
scratch/cprof-cdp/GrShaderCache/data_2
scratch/cprof-cdp/GrShaderCache/data_3
scratch/cprof-cdp/GrShaderCache/index
scratch/cprof-cdp/Last Version
scratch/cprof-cdp/Local State
scratch/cprof-cdp/ShaderCache/data_0
scratch/cprof-cdp/ShaderCache/data_1
scratch/cprof-cdp/ShaderCache/data_2
scratch/cprof-cdp/ShaderCache/data_3
scratch/cprof-cdp/ShaderCache/index
scratch/cprof-cdp/Variations
scratch/cprof-cdp/VariationsSafeSeedV2
scratch/cprof-cdp/VariationsSeedV2
scratch/cprof-cdp/segmentation_platform/ukm_db
scratch/cprof-cdp/segmentation_platform/ukm_db-wal
```

</details>

<details>
<summary>scratch/rd_pbr_pixel/.rd6_launched（1 个）</summary>

```text
scratch/rd_pbr_pixel/.rd6_launched
```

</details>

<details>
<summary>scratch/rd_pbr_pixel/.round2_verified（1 个）</summary>

```text
scratch/rd_pbr_pixel/.round2_verified
```

</details>

<details>
<summary>scratch/rd_pbr_pixel/CRAFT_AND_ACCEPTANCE_STANDARD.md（1 个）</summary>

```text
scratch/rd_pbr_pixel/CRAFT_AND_ACCEPTANCE_STANDARD.md
```

</details>

<details>
<summary>scratch/rd_pbr_pixel/FOUR_STAGE_ARCHITECTURE_CHARTER.md（1 个）</summary>

```text
scratch/rd_pbr_pixel/FOUR_STAGE_ARCHITECTURE_CHARTER.md
```

</details>

<details>
<summary>scratch/rd_pbr_pixel/launch_rd7.py（1 个）</summary>

```text
scratch/rd_pbr_pixel/launch_rd7.py
```

</details>

<details>
<summary>scratch/rd_pbr_pixel/launch_rd8.py（1 个）</summary>

```text
scratch/rd_pbr_pixel/launch_rd8.py
```

</details>

<details>
<summary>scratch/rd_pbr_pixel/launch_rd_round2.py（1 个）</summary>

```text
scratch/rd_pbr_pixel/launch_rd_round2.py
```

</details>

<details>
<summary>scratch/rd_pbr_pixel/launch_rd_swarms.py（1 个）</summary>

```text
scratch/rd_pbr_pixel/launch_rd_swarms.py
```

</details>

<details>
<summary>scratch/rd_pbr_pixel/rd1_engine_lab（40 个）</summary>

```text
scratch/rd_pbr_pixel/rd1_engine_lab/ACCEPTANCE_RD1.md
scratch/rd_pbr_pixel/rd1_engine_lab/bench_rd1.mjs
scratch/rd_pbr_pixel/rd1_engine_lab/meta/audit-log.md
scratch/rd_pbr_pixel/rd1_engine_lab/meta/swarm-retro.md
scratch/rd_pbr_pixel/rd1_engine_lab/pbr_assets.js
scratch/rd_pbr_pixel/rd1_engine_lab/pbr_pixel_engine.js
scratch/rd_pbr_pixel/rd1_engine_lab/perf_raw.json
scratch/rd_pbr_pixel/rd1_engine_lab/rd1_lab.css
scratch/rd_pbr_pixel/rd1_engine_lab/rd1_lab.html
scratch/rd_pbr_pixel/rd1_engine_lab/rd1_lab_ui.js
scratch/rd_pbr_pixel/rd1_engine_lab/report_rd1_perf.md
scratch/rd_pbr_pixel/rd1_engine_lab/verify/build_verify_grids.py
scratch/rd_pbr_pixel/rd1_engine_lab/verify/capture_rd1_verify.mjs
scratch/rd_pbr_pixel/rd1_engine_lab/verify/comparison_contact_sheet.png
scratch/rd_pbr_pixel/rd1_engine_lab/verify/pathA_vs_pathB_and_style.png
scratch/rd_pbr_pixel/rd1_engine_lab/verify/pbr_channels_grid.png
scratch/rd_pbr_pixel/rd1_engine_lab/verify/res_320_390_520_closeup.png
scratch/rd_pbr_pixel/rd1_engine_lab/verify/shot_ch_albedo.png
scratch/rd_pbr_pixel/rd1_engine_lab/verify/shot_ch_ao.png
scratch/rd_pbr_pixel/rd1_engine_lab/verify/shot_ch_depth_matid.png
scratch/rd_pbr_pixel/rd1_engine_lab/verify/shot_ch_emissive.png
scratch/rd_pbr_pixel/rd1_engine_lab/verify/shot_ch_lighting.png
scratch/rd_pbr_pixel/rd1_engine_lab/verify/shot_ch_metallic.png
scratch/rd_pbr_pixel/rd1_engine_lab/verify/shot_ch_normal.png
scratch/rd_pbr_pixel/rd1_engine_lab/verify/shot_ch_roughness.png
scratch/rd_pbr_pixel/rd1_engine_lab/verify/shot_enemy_closeup.png
scratch/rd_pbr_pixel/rd1_engine_lab/verify/shot_pathA_390.png
scratch/rd_pbr_pixel/rd1_engine_lab/verify/shot_pathB_390.png
scratch/rd_pbr_pixel/rd1_engine_lab/verify/shot_res_320.png
scratch/rd_pbr_pixel/rd1_engine_lab/verify/shot_res_390.png
scratch/rd_pbr_pixel/rd1_engine_lab/verify/shot_res_520.png
scratch/rd_pbr_pixel/rd1_engine_lab/verify/shot_showcase_clean.png
scratch/rd_pbr_pixel/rd1_engine_lab/verify/shot_showcase_hud.png
scratch/rd_pbr_pixel/rd1_engine_lab/verify/shot_showcase_step2_forge.png
scratch/rd_pbr_pixel/rd1_engine_lab/verify/shot_split_390.png
scratch/rd_pbr_pixel/rd1_engine_lab/verify/shot_stress15_390.png
scratch/rd_pbr_pixel/rd1_engine_lab/verify/shot_stress15_salvo.png
scratch/rd_pbr_pixel/rd1_engine_lab/verify/shot_style_no_pixel.png
scratch/rd_pbr_pixel/rd1_engine_lab/verify/thumb10_readability.png
scratch/rd_pbr_pixel/rd1_engine_lab/verify/verify_capture_summary.json
```

</details>

<details>
<summary>scratch/rd_pbr_pixel/rd2_workshop_st01（40 个）</summary>

```text
scratch/rd_pbr_pixel/rd2_workshop_st01/ACCEPTANCE_RD2.md
scratch/rd_pbr_pixel/rd2_workshop_st01/index.html
scratch/rd_pbr_pixel/rd2_workshop_st01/meta/audit-log.md
scratch/rd_pbr_pixel/rd2_workshop_st01/meta/swarm-retro.md
scratch/rd_pbr_pixel/rd2_workshop_st01/src/app.js
scratch/rd_pbr_pixel/rd2_workshop_st01/src/engine/math3d.js
scratch/rd_pbr_pixel/rd2_workshop_st01/src/engine/mesh_builder.js
scratch/rd_pbr_pixel/rd2_workshop_st01/src/engine/pbr_renderer.js
scratch/rd_pbr_pixel/rd2_workshop_st01/src/scene/workshop_scene.js
scratch/rd_pbr_pixel/rd2_workshop_st01/src/styles.css
scratch/rd_pbr_pixel/rd2_workshop_st01/src/textures/pbr_textures.js
scratch/rd_pbr_pixel/rd2_workshop_st01/src/ux/onboarding_controller.js
scratch/rd_pbr_pixel/rd2_workshop_st01/verify/captures/01_step1_idle.png
scratch/rd_pbr_pixel/rd2_workshop_st01/verify/captures/02_step1_cranking.png
scratch/rd_pbr_pixel/rd2_workshop_st01/verify/captures/03_step2_bellows_peak.png
scratch/rd_pbr_pixel/rd2_workshop_st01/verify/captures/04_step3_hammer_impact.png
scratch/rd_pbr_pixel/rd2_workshop_st01/verify/captures/05_complete_result.png
scratch/rd_pbr_pixel/rd2_workshop_st01/verify/captures/06_clean_390_nohud.png
scratch/rd_pbr_pixel/rd2_workshop_st01/verify/captures/07_clean_520_nohud.png
scratch/rd_pbr_pixel/rd2_workshop_st01/verify/captures/08_clean_320_nohud.png
scratch/rd_pbr_pixel/rd2_workshop_st01/verify/captures/09_closeup_bp01.png
scratch/rd_pbr_pixel/rd2_workshop_st01/verify/captures/10_closeup_bp02.png
scratch/rd_pbr_pixel/rd2_workshop_st01/verify/captures/11_closeup_bp03.png
scratch/rd_pbr_pixel/rd2_workshop_st01/verify/captures/12_closeup_lantern.png
scratch/rd_pbr_pixel/rd2_workshop_st01/verify/captures/comparison_contact_sheet.png
scratch/rd_pbr_pixel/rd2_workshop_st01/verify/captures/metrics.json
scratch/rd_pbr_pixel/rd2_workshop_st01/verify/captures/pbr_albedo.png
scratch/rd_pbr_pixel/rd2_workshop_st01/verify/captures/pbr_ao.png
scratch/rd_pbr_pixel/rd2_workshop_st01/verify/captures/pbr_channel_strip.png
scratch/rd_pbr_pixel/rd2_workshop_st01/verify/captures/pbr_depth.png
scratch/rd_pbr_pixel/rd2_workshop_st01/verify/captures/pbr_emissive.png
scratch/rd_pbr_pixel/rd2_workshop_st01/verify/captures/pbr_final.png
scratch/rd_pbr_pixel/rd2_workshop_st01/verify/captures/pbr_metallic.png
scratch/rd_pbr_pixel/rd2_workshop_st01/verify/captures/pbr_normal.png
scratch/rd_pbr_pixel/rd2_workshop_st01/verify/captures/pbr_outline.png
scratch/rd_pbr_pixel/rd2_workshop_st01/verify/captures/pbr_roughness.png
scratch/rd_pbr_pixel/rd2_workshop_st01/verify/captures/res_compare_320_390_520.png
scratch/rd_pbr_pixel/rd2_workshop_st01/verify/captures/thumb_10pct.png
scratch/rd_pbr_pixel/rd2_workshop_st01/verify/make_sheets.py
scratch/rd_pbr_pixel/rd2_workshop_st01/verify/verify_rd2.mjs
```

</details>

<details>
<summary>scratch/rd_pbr_pixel/rd2b_workshop_worldsim（61 个）</summary>

```text
scratch/rd_pbr_pixel/rd2b_workshop_worldsim/ACCEPTANCE_RD2B.md
scratch/rd_pbr_pixel/rd2b_workshop_worldsim/index.html
scratch/rd_pbr_pixel/rd2b_workshop_worldsim/meta/audit-log.md
scratch/rd_pbr_pixel/rd2b_workshop_worldsim/meta/swarm-retro.md
scratch/rd_pbr_pixel/rd2b_workshop_worldsim/src/app.js
scratch/rd_pbr_pixel/rd2b_workshop_worldsim/src/engine/math3d.js
scratch/rd_pbr_pixel/rd2b_workshop_worldsim/src/engine/mesh_builder.js
scratch/rd_pbr_pixel/rd2b_workshop_worldsim/src/engine/pbr_renderer.js
scratch/rd_pbr_pixel/rd2b_workshop_worldsim/src/scene/workshop_scene.js
scratch/rd_pbr_pixel/rd2b_workshop_worldsim/src/styles.css
scratch/rd_pbr_pixel/rd2b_workshop_worldsim/src/textures/pbr_textures.js
scratch/rd_pbr_pixel/rd2b_workshop_worldsim/src/ux/onboarding_controller.js
scratch/rd_pbr_pixel/rd2b_workshop_worldsim/src/world/radar_renderer.js
scratch/rd_pbr_pixel/rd2b_workshop_worldsim/src/world/world_panorama_builder.js
scratch/rd_pbr_pixel/rd2b_workshop_worldsim/src/world/world_sim_adapter.js
scratch/rd_pbr_pixel/rd2b_workshop_worldsim/verify/captures/clean_320_nohud.png
scratch/rd_pbr_pixel/rd2b_workshop_worldsim/verify/captures/clean_390_nohud.png
scratch/rd_pbr_pixel/rd2b_workshop_worldsim/verify/captures/clean_520_nohud.png
scratch/rd_pbr_pixel/rd2b_workshop_worldsim/verify/captures/closeup_bp01.png
scratch/rd_pbr_pixel/rd2b_workshop_worldsim/verify/captures/closeup_bp02.png
scratch/rd_pbr_pixel/rd2b_workshop_worldsim/verify/captures/closeup_bp03.png
scratch/rd_pbr_pixel/rd2b_workshop_worldsim/verify/captures/closeup_lantern_wood.png
scratch/rd_pbr_pixel/rd2b_workshop_worldsim/verify/captures/comparison_contact_sheet.png
scratch/rd_pbr_pixel/rd2b_workshop_worldsim/verify/captures/evolve_after_t50.png
scratch/rd_pbr_pixel/rd2b_workshop_worldsim/verify/captures/evolve_and_seed_sheet.png
scratch/rd_pbr_pixel/rd2b_workshop_worldsim/verify/captures/evolve_before_t0.png
scratch/rd_pbr_pixel/rd2b_workshop_worldsim/verify/captures/five_rings_sheet.png
scratch/rd_pbr_pixel/rd2b_workshop_worldsim/verify/captures/metrics.json
scratch/rd_pbr_pixel/rd2b_workshop_worldsim/verify/captures/pbr_albedo.png
scratch/rd_pbr_pixel/rd2b_workshop_worldsim/verify/captures/pbr_ao.png
scratch/rd_pbr_pixel/rd2b_workshop_worldsim/verify/captures/pbr_channel_strip.png
scratch/rd_pbr_pixel/rd2b_workshop_worldsim/verify/captures/pbr_depth.png
scratch/rd_pbr_pixel/rd2b_workshop_worldsim/verify/captures/pbr_emissive.png
scratch/rd_pbr_pixel/rd2b_workshop_worldsim/verify/captures/pbr_final.png
scratch/rd_pbr_pixel/rd2b_workshop_worldsim/verify/captures/pbr_metallic.png
scratch/rd_pbr_pixel/rd2b_workshop_worldsim/verify/captures/pbr_normal.png
scratch/rd_pbr_pixel/rd2b_workshop_worldsim/verify/captures/pbr_outline.png
scratch/rd_pbr_pixel/rd2b_workshop_worldsim/verify/captures/pbr_roughness.png
scratch/rd_pbr_pixel/rd2b_workshop_worldsim/verify/captures/res_compare_320_390_520.png
scratch/rd_pbr_pixel/rd2b_workshop_worldsim/verify/captures/review_lite/01_comparison.jpg
scratch/rd_pbr_pixel/rd2b_workshop_worldsim/verify/captures/review_lite/02_five_rings.jpg
scratch/rd_pbr_pixel/rd2b_workshop_worldsim/verify/captures/review_lite/03_evolve_seed.jpg
scratch/rd_pbr_pixel/rd2b_workshop_worldsim/verify/captures/review_lite/04_pbr_strip.jpg
scratch/rd_pbr_pixel/rd2b_workshop_worldsim/verify/captures/review_lite/05_res_compare.jpg
scratch/rd_pbr_pixel/rd2b_workshop_worldsim/verify/captures/review_lite/06_lantern_wood.jpg
scratch/rd_pbr_pixel/rd2b_workshop_worldsim/verify/captures/review_lite/07_bp03.jpg
scratch/rd_pbr_pixel/rd2b_workshop_worldsim/verify/captures/ring_01_coast.png
scratch/rd_pbr_pixel/rd2b_workshop_worldsim/verify/captures/ring_02_outer.png
scratch/rd_pbr_pixel/rd2b_workshop_worldsim/verify/captures/ring_03_alpha.png
scratch/rd_pbr_pixel/rd2b_workshop_worldsim/verify/captures/ring_04_beta.png
scratch/rd_pbr_pixel/rd2b_workshop_worldsim/verify/captures/ring_05_core.png
scratch/rd_pbr_pixel/rd2b_workshop_worldsim/verify/captures/seed_101.png
scratch/rd_pbr_pixel/rd2b_workshop_worldsim/verify/captures/seed_303.png
scratch/rd_pbr_pixel/rd2b_workshop_worldsim/verify/captures/step1_cranking.png
scratch/rd_pbr_pixel/rd2b_workshop_worldsim/verify/captures/step1_idle.png
scratch/rd_pbr_pixel/rd2b_workshop_worldsim/verify/captures/step2_bellows_peak.png
scratch/rd_pbr_pixel/rd2b_workshop_worldsim/verify/captures/step3_hammer_impact.png
scratch/rd_pbr_pixel/rd2b_workshop_worldsim/verify/captures/step_complete.png
scratch/rd_pbr_pixel/rd2b_workshop_worldsim/verify/captures/thumb_10pct.png
scratch/rd_pbr_pixel/rd2b_workshop_worldsim/verify/make_sheets.py
scratch/rd_pbr_pixel/rd2b_workshop_worldsim/verify/verify_rd2b.mjs
```

</details>

<details>
<summary>scratch/rd_pbr_pixel/rd3_terrain_enemies_st02（30 个）</summary>

```text
scratch/rd_pbr_pixel/rd3_terrain_enemies_st02/ACCEPTANCE_RD3.md
scratch/rd_pbr_pixel/rd3_terrain_enemies_st02/app.js
scratch/rd_pbr_pixel/rd3_terrain_enemies_st02/combat/ballista_and_marbles.js
scratch/rd_pbr_pixel/rd3_terrain_enemies_st02/enemies/enemy_path_a_stack.js
scratch/rd_pbr_pixel/rd3_terrain_enemies_st02/enemies/enemy_path_b_mesh.js
scratch/rd_pbr_pixel/rd3_terrain_enemies_st02/engine/pbr_pixel_pipeline.js
scratch/rd_pbr_pixel/rd3_terrain_enemies_st02/index.html
scratch/rd_pbr_pixel/rd3_terrain_enemies_st02/meta/audit-log.md
scratch/rd_pbr_pixel/rd3_terrain_enemies_st02/meta/swarm-retro.md
scratch/rd_pbr_pixel/rd3_terrain_enemies_st02/terrain/natural_terrain.js
scratch/rd_pbr_pixel/rd3_terrain_enemies_st02/ui/hud_and_onboarding.js
scratch/rd_pbr_pixel/rd3_terrain_enemies_st02/verify/capture_rd3.mjs
scratch/rd_pbr_pixel/rd3_terrain_enemies_st02/verify/captures/00_initial_default.png
scratch/rd_pbr_pixel/rd3_terrain_enemies_st02/verify/captures/01_combat_onboarding.png
scratch/rd_pbr_pixel/rd3_terrain_enemies_st02/verify/captures/02_combat_active_lighting.png
scratch/rd_pbr_pixel/rd3_terrain_enemies_st02/verify/captures/03_stress_15e_30m_pathA.png
scratch/rd_pbr_pixel/rd3_terrain_enemies_st02/verify/captures/04_stress_15e_30m_pathB.png
scratch/rd_pbr_pixel/rd3_terrain_enemies_st02/verify/captures/05_ab_showcase_all.png
scratch/rd_pbr_pixel/rd3_terrain_enemies_st02/verify/captures/06_ab_closeup_golem.png
scratch/rd_pbr_pixel/rd3_terrain_enemies_st02/verify/captures/07_ab_closeup_aberration.png
scratch/rd_pbr_pixel/rd3_terrain_enemies_st02/verify/captures/08_ab_closeup_halberdier.png
scratch/rd_pbr_pixel/rd3_terrain_enemies_st02/verify/captures/09_terrain_closeup.png
scratch/rd_pbr_pixel/rd3_terrain_enemies_st02/verify/captures/10_pbr_channel_strip.png
scratch/rd_pbr_pixel/rd3_terrain_enemies_st02/verify/captures/11_res_320.png
scratch/rd_pbr_pixel/rd3_terrain_enemies_st02/verify/captures/12_res_520.png
scratch/rd_pbr_pixel/rd3_terrain_enemies_st02/verify/captures/13_thumbnail_10pct_combat.png
scratch/rd_pbr_pixel/rd3_terrain_enemies_st02/verify/captures/14_thumbnail_10pct_stress.png
scratch/rd_pbr_pixel/rd3_terrain_enemies_st02/verify/captures/capture_summary.json
scratch/rd_pbr_pixel/rd3_terrain_enemies_st02/verify/captures/comparison_contact_sheet.png
scratch/rd_pbr_pixel/rd3_terrain_enemies_st02/verify/make_contact_sheet.py
```

</details>

<details>
<summary>scratch/rd_pbr_pixel/rd4_true_combat（47 个）</summary>

```text
scratch/rd_pbr_pixel/rd4_true_combat/ACCEPTANCE_RD4.md
scratch/rd_pbr_pixel/rd4_true_combat/app.js
scratch/rd_pbr_pixel/rd4_true_combat/combat/combat_sim.js
scratch/rd_pbr_pixel/rd4_true_combat/combat/launcher_3d.js
scratch/rd_pbr_pixel/rd4_true_combat/enemies/enemy_meshes.js
scratch/rd_pbr_pixel/rd4_true_combat/enemies/marble_and_vfx.js
scratch/rd_pbr_pixel/rd4_true_combat/engine/geometry_ssot.js
scratch/rd_pbr_pixel/rd4_true_combat/engine/pbr_pixel_engine.js
scratch/rd_pbr_pixel/rd4_true_combat/index.html
scratch/rd_pbr_pixel/rd4_true_combat/meta/audit-log.md
scratch/rd_pbr_pixel/rd4_true_combat/meta/escalation-needed.md
scratch/rd_pbr_pixel/rd4_true_combat/meta/swarm-retro.md
scratch/rd_pbr_pixel/rd4_true_combat/oa/CR-001.md
scratch/rd_pbr_pixel/rd4_true_combat/oa/backlog.md
scratch/rd_pbr_pixel/rd4_true_combat/styles.css
scratch/rd_pbr_pixel/rd4_true_combat/terrain/arena_and_crystals.js
scratch/rd_pbr_pixel/rd4_true_combat/ui/hud_combat_ui.js
scratch/rd_pbr_pixel/rd4_true_combat/verify/capture_rd4.mjs
scratch/rd_pbr_pixel/rd4_true_combat/verify/captures/shot_01_aim_3bounce.png
scratch/rd_pbr_pixel/rd4_true_combat/verify/captures/shot_02_volley_firing.png
scratch/rd_pbr_pixel/rd4_true_combat/verify/captures/shot_03_crystal_shatter.png
scratch/rd_pbr_pixel/rd4_true_combat/verify/captures/shot_04_march_parry.png
scratch/rd_pbr_pixel/rd4_true_combat/verify/captures/shot_05_stress_15e_30m.png
scratch/rd_pbr_pixel/rd4_true_combat/verify/captures/shot_06_closeup_enemies.png
scratch/rd_pbr_pixel/rd4_true_combat/verify/captures/shot_06b_closeup_rim_mask.png
scratch/rd_pbr_pixel/rd4_true_combat/verify/captures/shot_07_ch_albedo.png
scratch/rd_pbr_pixel/rd4_true_combat/verify/captures/shot_07_ch_ao.png
scratch/rd_pbr_pixel/rd4_true_combat/verify/captures/shot_07_ch_emissive.png
scratch/rd_pbr_pixel/rd4_true_combat/verify/captures/shot_07_ch_final.png
scratch/rd_pbr_pixel/rd4_true_combat/verify/captures/shot_07_ch_metallic.png
scratch/rd_pbr_pixel/rd4_true_combat/verify/captures/shot_07_ch_normal.png
scratch/rd_pbr_pixel/rd4_true_combat/verify/captures/shot_07_ch_rim_mask.png
scratch/rd_pbr_pixel/rd4_true_combat/verify/captures/shot_07_ch_roughness.png
scratch/rd_pbr_pixel/rd4_true_combat/verify/captures/shot_08_res_320.png
scratch/rd_pbr_pixel/rd4_true_combat/verify/captures/shot_08_res_390.png
scratch/rd_pbr_pixel/rd4_true_combat/verify/captures/shot_08_res_520.png
scratch/rd_pbr_pixel/rd4_true_combat/verify/comparison_contact_sheet.png
scratch/rd_pbr_pixel/rd4_true_combat/verify/make_sheets.py
scratch/rd_pbr_pixel/rd4_true_combat/verify/pbr_channels_grid.png
scratch/rd_pbr_pixel/rd4_true_combat/verify/probe/preset_dc_summary.json
scratch/rd_pbr_pixel/rd4_true_combat/verify/probe/probe_stability.json
scratch/rd_pbr_pixel/rd4_true_combat/verify/probe/probe_summary.json
scratch/rd_pbr_pixel/rd4_true_combat/verify/probe_perf.mjs
scratch/rd_pbr_pixel/rd4_true_combat/verify/probe_presets.mjs
scratch/rd_pbr_pixel/rd4_true_combat/verify/probe_stability.mjs
scratch/rd_pbr_pixel/rd4_true_combat/verify/thumb10_readability.png
scratch/rd_pbr_pixel/rd4_true_combat/verify/verify_summary.json
```

</details>

<details>
<summary>scratch/rd_pbr_pixel/rd5_nb3_workflow（40 个）</summary>

```text
scratch/rd_pbr_pixel/rd5_nb3_workflow/ACCEPTANCE_RD5.md
scratch/rd_pbr_pixel/rd5_nb3_workflow/NB3_PIPELINE_INTEGRATION_REPORT.md
scratch/rd_pbr_pixel/rd5_nb3_workflow/assets/env_probe_evidence.json
scratch/rd_pbr_pixel/rd5_nb3_workflow/captures/01_tab1_final_dual_light.png
scratch/rd_pbr_pixel/rd5_nb3_workflow/captures/02_tab1_clay_normal.png
scratch/rd_pbr_pixel/rd5_nb3_workflow/captures/03_tab1_flip_left.png
scratch/rd_pbr_pixel/rd5_nb3_workflow/captures/04_tab1_channels_split.png
scratch/rd_pbr_pixel/rd5_nb3_workflow/captures/04b_tab1_normal_full.png
scratch/rd_pbr_pixel/rd5_nb3_workflow/captures/04c_tab1_depth_full.png
scratch/rd_pbr_pixel/rd5_nb3_workflow/captures/05_tab1_pixelize_off.png
scratch/rd_pbr_pixel/rd5_nb3_workflow/captures/06_tab2_zh_50stack.png
scratch/rd_pbr_pixel/rd5_nb3_workflow/captures/07_tab2_en_hotswitch.png
scratch/rd_pbr_pixel/rd5_nb3_workflow/captures/08_tab2_ja_vespera.png
scratch/rd_pbr_pixel/rd5_nb3_workflow/captures/09_tab2_burst_blur.png
scratch/rd_pbr_pixel/rd5_nb3_workflow/captures/10_tab2_explode_3d.png
scratch/rd_pbr_pixel/rd5_nb3_workflow/captures/11_tab2_xray_bbox.png
scratch/rd_pbr_pixel/rd5_nb3_workflow/captures/12_tab2_xray_noframe.png
scratch/rd_pbr_pixel/rd5_nb3_workflow/captures/comparison_contact_sheet.png
scratch/rd_pbr_pixel/rd5_nb3_workflow/captures/tab1_closeup_and_10pct.png
scratch/rd_pbr_pixel/rd5_nb3_workflow/captures/verify_metrics.json
scratch/rd_pbr_pixel/rd5_nb3_workflow/lab_tab1_gbuffer.js
scratch/rd_pbr_pixel/rd5_nb3_workflow/lab_tab2_svg_cards.css
scratch/rd_pbr_pixel/rd5_nb3_workflow/lab_tab2_svg_cards.js
scratch/rd_pbr_pixel/rd5_nb3_workflow/meta/audit-log.md
scratch/rd_pbr_pixel/rd5_nb3_workflow/meta/swarm-retro.md
scratch/rd_pbr_pixel/rd5_nb3_workflow/nb3_asset_normalizer.py
scratch/rd_pbr_pixel/rd5_nb3_workflow/nb3_integration_lab.html
scratch/rd_pbr_pixel/rd5_nb3_workflow/oa/backlog.md
scratch/rd_pbr_pixel/rd5_nb3_workflow/samples/layer_background_spires.png
scratch/rd_pbr_pixel/rd5_nb3_workflow/samples/layer_foreground_lamp.png
scratch/rd_pbr_pixel/rd5_nb3_workflow/samples/layer_midground_stall.png
scratch/rd_pbr_pixel/rd5_nb3_workflow/samples/normalized_depth_2_1.png
scratch/rd_pbr_pixel/rd5_nb3_workflow/samples/normalized_normal_2_1.png
scratch/rd_pbr_pixel/rd5_nb3_workflow/samples/normalized_spritesheet.png
scratch/rd_pbr_pixel/rd5_nb3_workflow/samples/normalizer_test_contact.png
scratch/rd_pbr_pixel/rd5_nb3_workflow/samples/normalizer_test_report.json
scratch/rd_pbr_pixel/rd5_nb3_workflow/samples/pixelized_path_b.png
scratch/rd_pbr_pixel/rd5_nb3_workflow/samples/synthetic_raw_spritesheet.png
scratch/rd_pbr_pixel/rd5_nb3_workflow/test_nb3_asset_normalizer.py
scratch/rd_pbr_pixel/rd5_nb3_workflow/verify_rd5_multimodal.mjs
```

</details>

<details>
<summary>scratch/rd_pbr_pixel/rd6_gathering_plinko（44 个）</summary>

```text
scratch/rd_pbr_pixel/rd6_gathering_plinko/ACCEPTANCE_RD6.md
scratch/rd_pbr_pixel/rd6_gathering_plinko/app.js
scratch/rd_pbr_pixel/rd6_gathering_plinko/engine/board_ssot.js
scratch/rd_pbr_pixel/rd6_gathering_plinko/engine/cavity_assets.js
scratch/rd_pbr_pixel/rd6_gathering_plinko/engine/pbr_pixel_engine.js
scratch/rd_pbr_pixel/rd6_gathering_plinko/index.html
scratch/rd_pbr_pixel/rd6_gathering_plinko/meta/audit-log.md
scratch/rd_pbr_pixel/rd6_gathering_plinko/meta/swarm-retro.md
scratch/rd_pbr_pixel/rd6_gathering_plinko/oa/backlog.md
scratch/rd_pbr_pixel/rd6_gathering_plinko/sim/plinko_sim.js
scratch/rd_pbr_pixel/rd6_gathering_plinko/styles.css
scratch/rd_pbr_pixel/rd6_gathering_plinko/ui/hud_plinko_ui.js
scratch/rd_pbr_pixel/rd6_gathering_plinko/ui/overlay_2d.js
scratch/rd_pbr_pixel/rd6_gathering_plinko/verify/build_verify_grids.py
scratch/rd_pbr_pixel/rd6_gathering_plinko/verify/capture_rd6_verify.mjs
scratch/rd_pbr_pixel/rd6_gathering_plinko/verify/comparison_contact_sheet.png
scratch/rd_pbr_pixel/rd6_gathering_plinko/verify/pbr_channels_grid.png
scratch/rd_pbr_pixel/rd6_gathering_plinko/verify/perf_rd6.json
scratch/rd_pbr_pixel/rd6_gathering_plinko/verify/res_320_390_520_closeup.png
scratch/rd_pbr_pixel/rd6_gathering_plinko/verify/shot_01_onboarding.png
scratch/rd_pbr_pixel/rd6_gathering_plinko/verify/shot_02_peg_hit_light.png
scratch/rd_pbr_pixel/rd6_gathering_plinko/verify/shot_03_charge_aura_burst.png
scratch/rd_pbr_pixel/rd6_gathering_plinko/verify/shot_04_settled_forged.png
scratch/rd_pbr_pixel/rd6_gathering_plinko/verify/shot_05_layout_default_heat.png
scratch/rd_pbr_pixel/rd6_gathering_plinko/verify/shot_06_layout_triangle_heat.png
scratch/rd_pbr_pixel/rd6_gathering_plinko/verify/shot_07_layout_diamond_heat.png
scratch/rd_pbr_pixel/rd6_gathering_plinko/verify/shot_08_trans_from_bp01.png
scratch/rd_pbr_pixel/rd6_gathering_plinko/verify/shot_09_trans_to_combat.png
scratch/rd_pbr_pixel/rd6_gathering_plinko/verify/shot_ch_albedo.png
scratch/rd_pbr_pixel/rd6_gathering_plinko/verify/shot_ch_ao.png
scratch/rd_pbr_pixel/rd6_gathering_plinko/verify/shot_ch_depth.png
scratch/rd_pbr_pixel/rd6_gathering_plinko/verify/shot_ch_emissive.png
scratch/rd_pbr_pixel/rd6_gathering_plinko/verify/shot_ch_final.png
scratch/rd_pbr_pixel/rd6_gathering_plinko/verify/shot_ch_metallic.png
scratch/rd_pbr_pixel/rd6_gathering_plinko/verify/shot_ch_normal.png
scratch/rd_pbr_pixel/rd6_gathering_plinko/verify/shot_ch_roughness.png
scratch/rd_pbr_pixel/rd6_gathering_plinko/verify/shot_res_320.png
scratch/rd_pbr_pixel/rd6_gathering_plinko/verify/shot_res_390.png
scratch/rd_pbr_pixel/rd6_gathering_plinko/verify/shot_res_520.png
scratch/rd_pbr_pixel/rd6_gathering_plinko/verify/shot_style_off.png
scratch/rd_pbr_pixel/rd6_gathering_plinko/verify/shot_style_on.png
scratch/rd_pbr_pixel/rd6_gathering_plinko/verify/style_anti_plastic_compare.png
scratch/rd_pbr_pixel/rd6_gathering_plinko/verify/thumb10_readability.png
scratch/rd_pbr_pixel/rd6_gathering_plinko/verify/verify_summary.json
```

</details>

<details>
<summary>scratch/rd_pbr_pixel/rd7_manifest.json（1 个）</summary>

```text
scratch/rd_pbr_pixel/rd7_manifest.json
```

</details>

<details>
<summary>scratch/rd_pbr_pixel/rd7_silhouette_hybrid（410 个）</summary>

```text
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/ACCEPTANCE_RD7.md
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/HANDOFF_TO_36e64aad.md
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/INGAME_FORM_SPEC.md
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/MODE_B_TOTEM_PRODUCTION_SPEC.md
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/design_explore/explore_01_pure_plinth_styles.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/design_explore/explore_02_combat_readability_benchmark.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/design_explore/explore_03_affix_overlay_grammar.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/design_explore/game_view_01_oversized_popout_arena.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/design_explore/game_view_02_embedded_totem_blocks.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/design_explore/game_view_03_closeup_ab_material_craft.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/index.html
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/input/NB3_RUN_SUMMARY.md
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/input/abyssal_spine_crawler_beauty.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/input/alpha_aberration_beauty.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/input/alpha_aberration_totem_beauty.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/input/asset_sources.json
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/input/bastion_totem_beauty.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/input/beta_siege_golem_beauty.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/input/beta_siege_golem_totem_beauty.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/input/carrier_totem_beauty.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/input/core_sentinel_automaton_totem_beauty.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/input/deflector_totem_beauty.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/input/echoSpire_totem_beauty.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/input/gravityCore_totem_beauty.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/input/hive_totem_beauty.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/input/iron_phalanx_wall_beauty.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/input/maw_totem_beauty.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/input/nb3_probe_log.json
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/input/plinth_basalt_beauty.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/input/plinth_gunmetal_beauty.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/input/plinth_obsidian_beauty.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/input/prism_totem_beauty.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/input/siege_totem_beauty.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/input/silicon_carbon_symbiont_beauty.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/input/silicon_carbon_symbiont_totem_beauty.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/meta/audit-log.md
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/meta/swarm-retro.md
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/abyssal_spine_crawler_albedo_hi.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/abyssal_spine_crawler_albedo_lo.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/abyssal_spine_crawler_depth_hi.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/abyssal_spine_crawler_depth_lo.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/abyssal_spine_crawler_normal_hi.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/abyssal_spine_crawler_normal_lo.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/abyssal_spine_crawler_pbr_mask_hi.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/abyssal_spine_crawler_pbr_mask_lo.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/abyssal_spine_crawler_shell.json
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/alpha_aberration_albedo_256.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/alpha_aberration_albedo_512.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/alpha_aberration_beauty_fallback.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/alpha_aberration_depth_256.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/alpha_aberration_depth_512.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/alpha_aberration_normal_256.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/alpha_aberration_normal_512.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/alpha_aberration_pbr_mask_256.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/alpha_aberration_pbr_mask_512.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/alpha_aberration_shell.json
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/alpha_aberration_totem_albedo_hi.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/alpha_aberration_totem_albedo_lo.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/alpha_aberration_totem_depth_hi.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/alpha_aberration_totem_depth_lo.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/alpha_aberration_totem_normal_hi.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/alpha_aberration_totem_normal_lo.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/alpha_aberration_totem_pbr_mask_hi.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/alpha_aberration_totem_pbr_mask_lo.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/alpha_aberration_totem_shell.json
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/asset_manifest.json
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/bastion_totem_albedo_hi.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/bastion_totem_albedo_lo.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/bastion_totem_depth_hi.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/bastion_totem_depth_lo.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/bastion_totem_normal_hi.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/bastion_totem_normal_lo.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/bastion_totem_pbr_mask_hi.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/bastion_totem_pbr_mask_lo.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/bastion_totem_shell.json
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/beta_siege_golem_albedo_256.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/beta_siege_golem_albedo_512.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/beta_siege_golem_beauty_fallback.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/beta_siege_golem_depth_256.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/beta_siege_golem_depth_512.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/beta_siege_golem_normal_256.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/beta_siege_golem_normal_512.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/beta_siege_golem_pbr_mask_256.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/beta_siege_golem_pbr_mask_512.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/beta_siege_golem_shell.json
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/beta_siege_golem_totem_albedo_hi.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/beta_siege_golem_totem_albedo_lo.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/beta_siege_golem_totem_depth_hi.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/beta_siege_golem_totem_depth_lo.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/beta_siege_golem_totem_normal_hi.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/beta_siege_golem_totem_normal_lo.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/beta_siege_golem_totem_pbr_mask_hi.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/beta_siege_golem_totem_pbr_mask_lo.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/beta_siege_golem_totem_shell.json
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/carrier_totem_albedo_hi.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/carrier_totem_albedo_lo.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/carrier_totem_depth_hi.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/carrier_totem_depth_lo.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/carrier_totem_normal_hi.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/carrier_totem_normal_lo.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/carrier_totem_pbr_mask_hi.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/carrier_totem_pbr_mask_lo.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/carrier_totem_shell.json
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/core_sentinel_automaton_totem_albedo_hi.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/core_sentinel_automaton_totem_albedo_lo.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/core_sentinel_automaton_totem_depth_hi.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/core_sentinel_automaton_totem_depth_lo.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/core_sentinel_automaton_totem_normal_hi.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/core_sentinel_automaton_totem_normal_lo.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/core_sentinel_automaton_totem_pbr_mask_hi.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/core_sentinel_automaton_totem_pbr_mask_lo.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/core_sentinel_automaton_totem_shell.json
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/deflector_totem_albedo_hi.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/deflector_totem_albedo_lo.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/deflector_totem_depth_hi.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/deflector_totem_depth_lo.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/deflector_totem_normal_hi.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/deflector_totem_normal_lo.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/deflector_totem_pbr_mask_hi.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/deflector_totem_pbr_mask_lo.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/deflector_totem_shell.json
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/echoSpire_totem_albedo_hi.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/echoSpire_totem_albedo_lo.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/echoSpire_totem_depth_hi.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/echoSpire_totem_depth_lo.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/echoSpire_totem_normal_hi.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/echoSpire_totem_normal_lo.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/echoSpire_totem_pbr_mask_hi.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/echoSpire_totem_pbr_mask_lo.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/echoSpire_totem_shell.json
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/gravityCore_totem_albedo_hi.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/gravityCore_totem_albedo_lo.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/gravityCore_totem_depth_hi.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/gravityCore_totem_depth_lo.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/gravityCore_totem_normal_hi.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/gravityCore_totem_normal_lo.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/gravityCore_totem_pbr_mask_hi.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/gravityCore_totem_pbr_mask_lo.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/gravityCore_totem_shell.json
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/hive_totem_albedo_hi.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/hive_totem_albedo_lo.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/hive_totem_depth_hi.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/hive_totem_depth_lo.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/hive_totem_normal_hi.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/hive_totem_normal_lo.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/hive_totem_pbr_mask_hi.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/hive_totem_pbr_mask_lo.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/hive_totem_shell.json
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/iron_phalanx_wall_albedo_hi.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/iron_phalanx_wall_albedo_lo.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/iron_phalanx_wall_depth_hi.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/iron_phalanx_wall_depth_lo.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/iron_phalanx_wall_normal_hi.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/iron_phalanx_wall_normal_lo.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/iron_phalanx_wall_pbr_mask_hi.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/iron_phalanx_wall_pbr_mask_lo.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/iron_phalanx_wall_shell.json
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/mat_basalt_albedo_128.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/mat_basalt_albedo_256.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/mat_basalt_normal_128.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/mat_basalt_normal_256.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/mat_basalt_pbr_128.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/mat_basalt_pbr_256.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/mat_ceramic_albedo_256.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/mat_ceramic_normal_256.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/mat_ceramic_pbr_256.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/mat_gunmetal_albedo_128.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/mat_gunmetal_albedo_256.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/mat_gunmetal_normal_128.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/mat_gunmetal_normal_256.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/mat_gunmetal_pbr_128.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/mat_gunmetal_pbr_256.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/mat_obsidian_albedo_128.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/mat_obsidian_albedo_256.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/mat_obsidian_normal_128.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/mat_obsidian_normal_256.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/mat_obsidian_pbr_128.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/mat_obsidian_pbr_256.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/maw_totem_albedo_hi.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/maw_totem_albedo_lo.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/maw_totem_depth_hi.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/maw_totem_depth_lo.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/maw_totem_normal_hi.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/maw_totem_normal_lo.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/maw_totem_pbr_mask_hi.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/maw_totem_pbr_mask_lo.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/maw_totem_shell.json
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/nonsquare_enemies_manifest.json
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/plinth_basalt_albedo_256.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/plinth_basalt_albedo_512.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/plinth_basalt_depth_256.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/plinth_basalt_depth_512.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/plinth_basalt_normal_256.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/plinth_basalt_normal_512.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/plinth_basalt_pbr_mask_256.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/plinth_basalt_pbr_mask_512.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/plinth_basalt_shell.json
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/plinth_gunmetal_albedo_256.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/plinth_gunmetal_albedo_512.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/plinth_gunmetal_depth_256.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/plinth_gunmetal_depth_512.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/plinth_gunmetal_normal_256.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/plinth_gunmetal_normal_512.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/plinth_gunmetal_pbr_mask_256.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/plinth_gunmetal_pbr_mask_512.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/plinth_gunmetal_shell.json
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/plinth_manifest.json
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/plinth_materials_manifest.json
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/plinth_obsidian_albedo_256.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/plinth_obsidian_albedo_512.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/plinth_obsidian_depth_256.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/plinth_obsidian_depth_512.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/plinth_obsidian_normal_256.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/plinth_obsidian_normal_512.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/plinth_obsidian_pbr_mask_256.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/plinth_obsidian_pbr_mask_512.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/plinth_obsidian_shell.json
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/prism_totem_albedo_hi.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/prism_totem_albedo_lo.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/prism_totem_depth_hi.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/prism_totem_depth_lo.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/prism_totem_normal_hi.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/prism_totem_normal_lo.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/prism_totem_pbr_mask_hi.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/prism_totem_pbr_mask_lo.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/prism_totem_shell.json
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/ref_alpha_aberration.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/ref_beta_siege_golem.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/ref_silicon_carbon_symbiont.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/siege_totem_albedo_hi.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/siege_totem_albedo_lo.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/siege_totem_depth_hi.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/siege_totem_depth_lo.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/siege_totem_normal_hi.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/siege_totem_normal_lo.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/siege_totem_pbr_mask_hi.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/siege_totem_pbr_mask_lo.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/siege_totem_shell.json
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/silicon_carbon_symbiont_albedo_256.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/silicon_carbon_symbiont_albedo_512.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/silicon_carbon_symbiont_beauty_fallback.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/silicon_carbon_symbiont_depth_256.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/silicon_carbon_symbiont_depth_512.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/silicon_carbon_symbiont_normal_256.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/silicon_carbon_symbiont_normal_512.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/silicon_carbon_symbiont_pbr_mask_256.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/silicon_carbon_symbiont_pbr_mask_512.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/silicon_carbon_symbiont_shell.json
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/silicon_carbon_symbiont_totem_albedo_hi.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/silicon_carbon_symbiont_totem_albedo_lo.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/silicon_carbon_symbiont_totem_depth_hi.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/silicon_carbon_symbiont_totem_depth_lo.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/silicon_carbon_symbiont_totem_normal_hi.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/silicon_carbon_symbiont_totem_normal_lo.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/silicon_carbon_symbiont_totem_pbr_mask_hi.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/silicon_carbon_symbiont_totem_pbr_mask_lo.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/silicon_carbon_symbiont_totem_shell.json
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/processed/totem_enemies_manifest.json
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/src/.dsh-ops-update-e9e09c40bdc237aab1cdb8914133f67a64c3ba93e5a8aa08799a52ca36486e04.lock
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/src/.plinth_and_affixes.js.dsh-ops-787eaa14-f791-4c92-bfa6-325830395949
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/src/hybrid_gbuffer_engine.js
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/src/lab_app.js
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/src/old_primitive_meshes.js
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/src/plinth_and_affixes.js
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/src/silhouette_to_volume.js
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/tools/extract_plinth_materials.py
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/tools/nb3_hybrid_processor.py
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/tools/process_nonsquare_enemies.py
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/tools/process_plinth_textures.py
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/tools/process_totem_enemies.py
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/verify/_raw/ab_alpha_1x1_popout.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/verify/_raw/ab_alpha_1x1_totem.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/verify/_raw/ab_golem_2x2_popout.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/verify/_raw/ab_golem_2x2_totem.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/verify/_raw/ab_symbiont_1x1_popout.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/verify/_raw/ab_symbiont_1x1_totem.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/verify/_raw/affix_alpha_aberration_all_3.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/verify/_raw/affix_alpha_aberration_base.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/verify/_raw/affix_alpha_aberration_l1_shield.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/verify/_raw/affix_alpha_aberration_l2_berserk.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/verify/_raw/affix_alpha_aberration_l3_spore.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/verify/_raw/affix_beta_siege_golem_all_3.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/verify/_raw/affix_beta_siege_golem_base.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/verify/_raw/affix_beta_siege_golem_l1_shield.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/verify/_raw/affix_beta_siege_golem_l2_berserk.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/verify/_raw/affix_beta_siege_golem_l3_spore.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/verify/_raw/breath_alpha_aberration_a.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/verify/_raw/breath_alpha_aberration_b.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/verify/_raw/breath_beta_siege_golem_a.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/verify/_raw/breath_beta_siege_golem_b.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/verify/_raw/breath_silicon_carbon_symbiont_a.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/verify/_raw/breath_silicon_carbon_symbiont_b.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/verify/_raw/chan_alpha_aberration_albedo.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/verify/_raw/chan_alpha_aberration_clay.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/verify/_raw/chan_alpha_aberration_depth.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/verify/_raw/chan_alpha_aberration_emissive.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/verify/_raw/chan_alpha_aberration_final.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/verify/_raw/chan_alpha_aberration_normal.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/verify/_raw/chan_alpha_aberration_rim2a.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/verify/_raw/chan_beta_siege_golem_albedo.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/verify/_raw/chan_beta_siege_golem_clay.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/verify/_raw/chan_beta_siege_golem_depth.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/verify/_raw/chan_beta_siege_golem_emissive.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/verify/_raw/chan_beta_siege_golem_final.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/verify/_raw/chan_beta_siege_golem_normal.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/verify/_raw/chan_beta_siege_golem_rim2a.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/verify/_raw/chan_silicon_carbon_symbiont_albedo.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/verify/_raw/chan_silicon_carbon_symbiont_clay.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/verify/_raw/chan_silicon_carbon_symbiont_depth.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/verify/_raw/chan_silicon_carbon_symbiont_emissive.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/verify/_raw/chan_silicon_carbon_symbiont_final.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/verify/_raw/chan_silicon_carbon_symbiont_normal.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/verify/_raw/chan_silicon_carbon_symbiont_rim2a.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/verify/_raw/clay_alpha_aberration_ang_0.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/verify/_raw/clay_alpha_aberration_ang_1.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/verify/_raw/clay_golem_ang_0.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/verify/_raw/clay_golem_ang_1.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/verify/_raw/clay_golem_ang_2.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/verify/_raw/clay_golem_ang_3.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/verify/_raw/clay_orbit_page.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/verify/_raw/clay_silicon_carbon_symbiont_ang_0.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/verify/_raw/clay_silicon_carbon_symbiont_ang_1.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/verify/_raw/col_final_alpha_aberration.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/verify/_raw/col_final_beta_siege_golem.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/verify/_raw/col_final_silicon_carbon_symbiont.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/verify/_raw/col_old_alpha_aberration.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/verify/_raw/col_old_beta_siege_golem.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/verify/_raw/col_old_silicon_carbon_symbiont.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/verify/_raw/col_wire_alpha_aberration.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/verify/_raw/col_wire_beta_siege_golem.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/verify/_raw/col_wire_silicon_carbon_symbiont.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/verify/_raw/diff_alpha_aberration.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/verify/_raw/diff_beta_siege_golem.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/verify/_raw/diff_page_golem.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/verify/_raw/diff_silicon_carbon_symbiont.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/verify/_raw/dmg_alpha_aberration_10.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/verify/_raw/dmg_alpha_aberration_100.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/verify/_raw/dmg_alpha_aberration_25.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/verify/_raw/dmg_alpha_aberration_60.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/verify/_raw/dmg_beta_siege_golem_10.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/verify/_raw/dmg_beta_siege_golem_100.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/verify/_raw/dmg_beta_siege_golem_25.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/verify/_raw/dmg_beta_siege_golem_60.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/verify/_raw/dmg_silicon_carbon_symbiont_10.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/verify/_raw/dmg_silicon_carbon_symbiont_100.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/verify/_raw/dmg_silicon_carbon_symbiont_25.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/verify/_raw/dmg_silicon_carbon_symbiont_60.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/verify/_raw/hit_tilt_alpha_gl.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/verify/_raw/hit_tilt_combat.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/verify/_raw/hit_tilt_compare.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/verify/_raw/hit_tilt_golem_gl.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/verify/_raw/hit_tilt_symbiont_gl.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/verify/_raw/roster_alpha_aberration.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/verify/_raw/roster_bastion.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/verify/_raw/roster_beta_siege_golem.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/verify/_raw/roster_carrier.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/verify/_raw/roster_core_sentinel_automaton.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/verify/_raw/roster_deflector.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/verify/_raw/roster_echoSpire.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/verify/_raw/roster_gravityCore.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/verify/_raw/roster_hive.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/verify/_raw/roster_maw.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/verify/_raw/roster_prism.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/verify/_raw/roster_siege.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/verify/_raw/roster_silicon_carbon_symbiont.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/verify/_raw/scale_1x1_basalt.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/verify/_raw/scale_1x2_obsidian.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/verify/_raw/scale_2x1_gunmetal.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/verify/_raw/scale_2x2_gunmetal.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/verify/_raw/status_alpha_aberration_burn.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/verify/_raw/status_alpha_aberration_frost.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/verify/_raw/status_alpha_aberration_poison.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/verify/_raw/status_alpha_aberration_shock.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/verify/_raw/status_alpha_aberration_stacked.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/verify/_raw/status_beta_siege_golem_burn.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/verify/_raw/status_beta_siege_golem_frost.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/verify/_raw/status_beta_siege_golem_poison.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/verify/_raw/status_beta_siege_golem_shock.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/verify/_raw/status_beta_siege_golem_stacked.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/verify/_raw/status_silicon_carbon_symbiont_burn.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/verify/_raw/status_silicon_carbon_symbiont_frost.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/verify/_raw/status_silicon_carbon_symbiont_poison.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/verify/_raw/status_silicon_carbon_symbiont_shock.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/verify/_raw/status_silicon_carbon_symbiont_stacked.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/verify/_raw/thumb59_alpha_aberration.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/verify/_raw/thumb59_beta_siege_golem.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/verify/_raw/thumb59_silicon_carbon_symbiont.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/verify/build_composites.py
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/verify/clay_orbit_light.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/verify/combat_320.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/verify/combat_390.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/verify/combat_390_modeB_totem.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/verify/combat_520.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/verify/combat_stress_15e_30m.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/verify/compare_affix_layers.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/verify/compare_alpha_aberration.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/verify/compare_beta_siege_golem.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/verify/compare_damage_tiers.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/verify/compare_mode_ab_live.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/verify/compare_plinth_scales.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/verify/compare_silicon_carbon_symbiont.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/verify/compare_status_ailments.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/verify/comparison_contact_sheet.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/verify/hit_tilt_3d_thickness.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/verify/modeB_full_roster_sheet.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/verify/pbr_channels_strip.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/verify/perf_metrics.json
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/verify/run_rd7_acceptance.mjs
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/verify/silhouette_diff.png
scratch/rd_pbr_pixel/rd7_silhouette_hybrid/verify/thumb_10pct.png
```

</details>

<details>
<summary>scratch/rd_pbr_pixel/rd7_terrain_pipeline（62 个）</summary>

```text
scratch/rd_pbr_pixel/rd7_terrain_pipeline/ACCEPTANCE_RD7_ROUND1.md
scratch/rd_pbr_pixel/rd7_terrain_pipeline/ACCEPTANCE_RD7_ROUND2.md
scratch/rd_pbr_pixel/rd7_terrain_pipeline/ACCEPTANCE_RD7_ROUND3.md
scratch/rd_pbr_pixel/rd7_terrain_pipeline/ARCHITECTURE_CHARTER.md
scratch/rd_pbr_pixel/rd7_terrain_pipeline/ROUND2_HANDOFF.md
scratch/rd_pbr_pixel/rd7_terrain_pipeline/SHARED_CONTRACTS.md
scratch/rd_pbr_pixel/rd7_terrain_pipeline/assets_ref/detail_checklist.json
scratch/rd_pbr_pixel/rd7_terrain_pipeline/assets_ref/diag_S4_D_cross_cell_2x2_stitch.jpg
scratch/rd_pbr_pixel/rd7_terrain_pipeline/assets_ref/procedural_diag_5scenes_atlas.png
scratch/rd_pbr_pixel/rd7_terrain_pipeline/assets_ref/scene_prompts_spec.json
scratch/rd_pbr_pixel/rd7_terrain_pipeline/meta/audit-log.md
scratch/rd_pbr_pixel/rd7_terrain_pipeline/meta/swarm-retro-round2.md
scratch/rd_pbr_pixel/rd7_terrain_pipeline/meta/swarm-retro-round3.md
scratch/rd_pbr_pixel/rd7_terrain_pipeline/meta/swarm-retro.md
scratch/rd_pbr_pixel/rd7_terrain_pipeline/meta/trend.jsonl
scratch/rd_pbr_pixel/rd7_terrain_pipeline/oa/CR-001.md
scratch/rd_pbr_pixel/rd7_terrain_pipeline/oa/CR-002.md
scratch/rd_pbr_pixel/rd7_terrain_pipeline/oa/CR-003.md
scratch/rd_pbr_pixel/rd7_terrain_pipeline/oa/CR-004.md
scratch/rd_pbr_pixel/rd7_terrain_pipeline/oa/backlog.md
scratch/rd_pbr_pixel/rd7_terrain_pipeline/research/R2_march_corridor_and_combat_pocket.md
scratch/rd_pbr_pixel/rd7_terrain_pipeline/research/S1_geology_structure_research.md
scratch/rd_pbr_pixel/rd7_terrain_pipeline/research/S2_worldsim_ecology_weather.md
scratch/rd_pbr_pixel/rd7_terrain_pipeline/research/S3_middle_layer_and_stitching.md
scratch/rd_pbr_pixel/rd7_terrain_pipeline/research/S4_immersion_threshold_and_materials.md
scratch/rd_pbr_pixel/rd7_terrain_pipeline/src/era_ecology_weather.js
scratch/rd_pbr_pixel/rd7_terrain_pipeline/src/geology_analyzer.js
scratch/rd_pbr_pixel/rd7_terrain_pipeline/src/patch_middle_layer.js
scratch/rd_pbr_pixel/rd7_terrain_pipeline/src/procedural_material_synth.js
scratch/rd_pbr_pixel/rd7_terrain_pipeline/verify/build_lab_bundle.mjs
scratch/rd_pbr_pixel/rd7_terrain_pipeline/verify/lab_live_bundle.js
scratch/rd_pbr_pixel/rd7_terrain_pipeline/verify/patch_inspector.html
scratch/rd_pbr_pixel/rd7_terrain_pipeline/verify/probe_r3_webgl.mjs
scratch/rd_pbr_pixel/rd7_terrain_pipeline/verify/render_s4_diagnostic_atlas.mjs
scratch/rd_pbr_pixel/rd7_terrain_pipeline/verify/screenshots_round2/lab_alpha_crystal_round2.png
scratch/rd_pbr_pixel/rd7_terrain_pipeline/verify/screenshots_round2/lab_arid_wilds_round2.png
scratch/rd_pbr_pixel/rd7_terrain_pipeline/verify/screenshots_round2/lab_combat_board_pinned_round2.png
scratch/rd_pbr_pixel/rd7_terrain_pipeline/verify/screenshots_round2/lab_default_unclicked_round2.png
scratch/rd_pbr_pixel/rd7_terrain_pipeline/verify/screenshots_round2/lab_overview_round2.png
scratch/rd_pbr_pixel/rd7_terrain_pipeline/verify/screenshots_round2/lab_winter_summer_toggle_round2.png
scratch/rd_pbr_pixel/rd7_terrain_pipeline/verify/screenshots_round3/probe_r3_report.json
scratch/rd_pbr_pixel/rd7_terrain_pipeline/verify/screenshots_round3/r3_01_march_basin_summer.png
scratch/rd_pbr_pixel/rd7_terrain_pipeline/verify/screenshots_round3/r3_02_march_vs_winter_puddles.png
scratch/rd_pbr_pixel/rd7_terrain_pipeline/verify/screenshots_round3/r3_03_combat_deployed_aim.png
scratch/rd_pbr_pixel/rd7_terrain_pipeline/verify/screenshots_round3/r3_04_alpha_rift_wild_volley.png
scratch/rd_pbr_pixel/rd7_terrain_pipeline/verify/screenshots_round3/r3_05_wild_switchback_and_gbuffer_normal.png
scratch/rd_pbr_pixel/rd7_terrain_pipeline/verify/screenshots_round3/r3_06_wild_switchback_forest_combat.png
scratch/rd_pbr_pixel/rd7_terrain_pipeline/verify/test_e2e_integrated.mjs
scratch/rd_pbr_pixel/rd7_terrain_pipeline/verify/test_r3_terrain_bridge.mjs
scratch/rd_pbr_pixel/rd7_terrain_pipeline/verify/test_s1_geology.mjs
scratch/rd_pbr_pixel/rd7_terrain_pipeline/verify/test_s2_ecology_weather.mjs
scratch/rd_pbr_pixel/rd7_terrain_pipeline/verify/test_s3_stitching.mjs
scratch/rd_pbr_pixel/rd7_terrain_pipeline/verify/test_s4_materials.mjs
scratch/rd_pbr_pixel/rd7_terrain_pipeline/verify/world_middle_layer_lab.html
scratch/rd_pbr_pixel/rd7_terrain_pipeline/webgl_march_combat/alchemy_cart_3d.js
scratch/rd_pbr_pixel/rd7_terrain_pipeline/webgl_march_combat/app.js
scratch/rd_pbr_pixel/rd7_terrain_pipeline/webgl_march_combat/build_corridor_world_bundle.mjs
scratch/rd_pbr_pixel/rd7_terrain_pipeline/webgl_march_combat/corridor_terrain_3d.js
scratch/rd_pbr_pixel/rd7_terrain_pipeline/webgl_march_combat/corridor_world_bundle.js
scratch/rd_pbr_pixel/rd7_terrain_pipeline/webgl_march_combat/index.html
scratch/rd_pbr_pixel/rd7_terrain_pipeline/webgl_march_combat/march_combat_controller.js
scratch/rd_pbr_pixel/rd7_terrain_pipeline/webgl_march_combat/natural_walls_3d.js
```

</details>

<details>
<summary>scratch/rd_pbr_pixel/rd8_manifest.json（1 个）</summary>

```text
scratch/rd_pbr_pixel/rd8_manifest.json
```

</details>

<details>
<summary>scratch/rd_pbr_pixel/rd8_unified_combat_slice（50 个）</summary>

```text
scratch/rd_pbr_pixel/rd8_unified_combat_slice/ACCEPTANCE_RD8.md
scratch/rd_pbr_pixel/rd8_unified_combat_slice/RD8_UNIFIED_ARCHITECTURE.md
scratch/rd_pbr_pixel/rd8_unified_combat_slice/app.js
scratch/rd_pbr_pixel/rd8_unified_combat_slice/combat/march_combat_director.js
scratch/rd_pbr_pixel/rd8_unified_combat_slice/combat/unified_combat_sim.js
scratch/rd_pbr_pixel/rd8_unified_combat_slice/engine/plinth_and_totems.js
scratch/rd_pbr_pixel/rd8_unified_combat_slice/engine/unified_pbr_pixel_engine.js
scratch/rd_pbr_pixel/rd8_unified_combat_slice/index.html
scratch/rd_pbr_pixel/rd8_unified_combat_slice/meta/audit-log.md
scratch/rd_pbr_pixel/rd8_unified_combat_slice/meta/swarm-retro.md
scratch/rd_pbr_pixel/rd8_unified_combat_slice/ui/combat_hud_overlay.js
scratch/rd_pbr_pixel/rd8_unified_combat_slice/ui/styles.css
scratch/rd_pbr_pixel/rd8_unified_combat_slice/verify/comparison_contact_sheet.png
scratch/rd_pbr_pixel/rd8_unified_combat_slice/verify/make_rd8_sheets.py
scratch/rd_pbr_pixel/rd8_unified_combat_slice/verify/pbr_channels_grid.png
scratch/rd_pbr_pixel/rd8_unified_combat_slice/verify/rd8_verification_report.json
scratch/rd_pbr_pixel/rd8_unified_combat_slice/verify/shot_01_marching.png
scratch/rd_pbr_pixel/rd8_unified_combat_slice/verify/shot_02_deployed_combat.png
scratch/rd_pbr_pixel/rd8_unified_combat_slice/verify/shot_03_aim_3bounce.png
scratch/rd_pbr_pixel/rd8_unified_combat_slice/verify/shot_04_volley_bouncing.png
scratch/rd_pbr_pixel/rd8_unified_combat_slice/verify/shot_05_damage_statuses_frenzy.png
scratch/rd_pbr_pixel/rd8_unified_combat_slice/verify/shot_06_closeup_l2_and_stack.png
scratch/rd_pbr_pixel/rd8_unified_combat_slice/verify/shot_06b_l2_plinth_zoom.png
scratch/rd_pbr_pixel/rd8_unified_combat_slice/verify/shot_07_turn_advance_parry.png
scratch/rd_pbr_pixel/rd8_unified_combat_slice/verify/shot_08_victory_stow_march.png
scratch/rd_pbr_pixel/rd8_unified_combat_slice/verify/shot_ch_albedo.png
scratch/rd_pbr_pixel/rd8_unified_combat_slice/verify/shot_ch_ao.png
scratch/rd_pbr_pixel/rd8_unified_combat_slice/verify/shot_ch_emissive.png
scratch/rd_pbr_pixel/rd8_unified_combat_slice/verify/shot_ch_final.png
scratch/rd_pbr_pixel/rd8_unified_combat_slice/verify/shot_ch_metallic.png
scratch/rd_pbr_pixel/rd8_unified_combat_slice/verify/shot_ch_normal.png
scratch/rd_pbr_pixel/rd8_unified_combat_slice/verify/shot_ch_rim_mask.png
scratch/rd_pbr_pixel/rd8_unified_combat_slice/verify/shot_ch_roughness.png
scratch/rd_pbr_pixel/rd8_unified_combat_slice/verify/shot_corridor_alpha_rift_w5.png
scratch/rd_pbr_pixel/rd8_unified_combat_slice/verify/shot_corridor_arid_ruin_a2.png
scratch/rd_pbr_pixel/rd8_unified_combat_slice/verify/shot_corridor_basin_rain_a1_summer.png
scratch/rd_pbr_pixel/rd8_unified_combat_slice/verify/shot_corridor_basin_rain_a1_winter.png
scratch/rd_pbr_pixel/rd8_unified_combat_slice/verify/shot_corridor_wild_switchback_w1.png
scratch/rd_pbr_pixel/rd8_unified_combat_slice/verify/shot_desktop_1440x960.png
scratch/rd_pbr_pixel/rd8_unified_combat_slice/verify/shot_form_core_vanguard.png
scratch/rd_pbr_pixel/rd8_unified_combat_slice/verify/shot_form_foundry_assault.png
scratch/rd_pbr_pixel/rd8_unified_combat_slice/verify/shot_form_gravity_boss.png
scratch/rd_pbr_pixel/rd8_unified_combat_slice/verify/shot_form_siege_phalanx.png
scratch/rd_pbr_pixel/rd8_unified_combat_slice/verify/shot_stress_15e_30m.png
scratch/rd_pbr_pixel/rd8_unified_combat_slice/verify/thumb10_readability.png
scratch/rd_pbr_pixel/rd8_unified_combat_slice/verify/verify_rd8.mjs
scratch/rd_pbr_pixel/rd8_unified_combat_slice/world/alchemy_cart_3d.js
scratch/rd_pbr_pixel/rd8_unified_combat_slice/world/corridor_terrain_3d.js
scratch/rd_pbr_pixel/rd8_unified_combat_slice/world/crystals_and_marbles.js
scratch/rd_pbr_pixel/rd8_unified_combat_slice/world/natural_walls_3d.js
```

</details>

<details>
<summary>scratch/rd_pbr_pixel/rd9a_proc_bio_crystal（151 个）</summary>

```text
scratch/rd_pbr_pixel/rd9a_proc_bio_crystal/.codex-bridge/outputs/codex-geom-t2.md
scratch/rd_pbr_pixel/rd9a_proc_bio_crystal/.codex-bridge/outputs/codex-lab-t3.md
scratch/rd_pbr_pixel/rd9a_proc_bio_crystal/.codex-bridge/outputs/codex-lab-t5.md
scratch/rd_pbr_pixel/rd9a_proc_bio_crystal/.codex-bridge/outputs/codex-verifier-t1-resume.md
scratch/rd_pbr_pixel/rd9a_proc_bio_crystal/.codex-bridge/outputs/codex-verifier-t2-resume.md
scratch/rd_pbr_pixel/rd9a_proc_bio_crystal/.codex-bridge/outputs/codex-verifier-t3-resume.md
scratch/rd_pbr_pixel/rd9a_proc_bio_crystal/.codex-bridge/prompts/codex-geom-t1.md
scratch/rd_pbr_pixel/rd9a_proc_bio_crystal/.codex-bridge/prompts/codex-geom-t2.md
scratch/rd_pbr_pixel/rd9a_proc_bio_crystal/.codex-bridge/prompts/codex-geom-t3.md
scratch/rd_pbr_pixel/rd9a_proc_bio_crystal/.codex-bridge/prompts/codex-geom-t4.md
scratch/rd_pbr_pixel/rd9a_proc_bio_crystal/.codex-bridge/prompts/codex-geom-t5.md
scratch/rd_pbr_pixel/rd9a_proc_bio_crystal/.codex-bridge/prompts/codex-lab-t1-cont.md
scratch/rd_pbr_pixel/rd9a_proc_bio_crystal/.codex-bridge/prompts/codex-lab-t1.md
scratch/rd_pbr_pixel/rd9a_proc_bio_crystal/.codex-bridge/prompts/codex-lab-t3.md
scratch/rd_pbr_pixel/rd9a_proc_bio_crystal/.codex-bridge/prompts/codex-lab-t4.md
scratch/rd_pbr_pixel/rd9a_proc_bio_crystal/.codex-bridge/prompts/codex-lab-t5.md
scratch/rd_pbr_pixel/rd9a_proc_bio_crystal/.codex-bridge/prompts/codex-verifier-t1-resume.md
scratch/rd_pbr_pixel/rd9a_proc_bio_crystal/.codex-bridge/prompts/codex-verifier-t1.md
scratch/rd_pbr_pixel/rd9a_proc_bio_crystal/.codex-bridge/prompts/codex-verifier-t2-resume.md
scratch/rd_pbr_pixel/rd9a_proc_bio_crystal/.codex-bridge/prompts/codex-verifier-t2.md
scratch/rd_pbr_pixel/rd9a_proc_bio_crystal/.codex-bridge/prompts/codex-verifier-t3-resume.md
scratch/rd_pbr_pixel/rd9a_proc_bio_crystal/.codex-bridge/prompts/codex-verifier-t3.md
scratch/rd_pbr_pixel/rd9a_proc_bio_crystal/.codex-bridge/swarm.json
scratch/rd_pbr_pixel/rd9a_proc_bio_crystal/.codex-bridge/workers/codex-geom.json
scratch/rd_pbr_pixel/rd9a_proc_bio_crystal/.codex-bridge/workers/codex-lab.json
scratch/rd_pbr_pixel/rd9a_proc_bio_crystal/.codex-bridge/workers/codex-verifier.json
scratch/rd_pbr_pixel/rd9a_proc_bio_crystal/ACCEPTANCE_RD9A.md
scratch/rd_pbr_pixel/rd9a_proc_bio_crystal/contracts/proc_pipeline_contract.md
scratch/rd_pbr_pixel/rd9a_proc_bio_crystal/index.html
scratch/rd_pbr_pixel/rd9a_proc_bio_crystal/meta/audit-log.md
scratch/rd_pbr_pixel/rd9a_proc_bio_crystal/meta/swarm-retro.md
scratch/rd_pbr_pixel/rd9a_proc_bio_crystal/oa/CR-001.md
scratch/rd_pbr_pixel/rd9a_proc_bio_crystal/oa/backlog.md
scratch/rd_pbr_pixel/rd9a_proc_bio_crystal/src/combat_arena_rd9a.js
scratch/rd_pbr_pixel/rd9a_proc_bio_crystal/src/lab_rd9a.js
scratch/rd_pbr_pixel/rd9a_proc_bio_crystal/src/matrix_showcase_rd9a.js
scratch/rd_pbr_pixel/rd9a_proc_bio_crystal/src/proc_bio_crystal_core.js
scratch/rd_pbr_pixel/rd9a_proc_bio_crystal/src/proc_pbr_textures.js
scratch/rd_pbr_pixel/rd9a_proc_bio_crystal/src/rd7_adapter.js
scratch/rd_pbr_pixel/rd9a_proc_bio_crystal/tools/test_proc_core.mjs
scratch/rd_pbr_pixel/rd9a_proc_bio_crystal/verify/archetypes_strip.png
scratch/rd_pbr_pixel/rd9a_proc_bio_crystal/verify/audit_scope.py
scratch/rd_pbr_pixel/rd9a_proc_bio_crystal/verify/build_report_r3.py
scratch/rd_pbr_pixel/rd9a_proc_bio_crystal/verify/combat_320_proc.png
scratch/rd_pbr_pixel/rd9a_proc_bio_crystal/verify/combat_320_stress.png
scratch/rd_pbr_pixel/rd9a_proc_bio_crystal/verify/combat_390_proc.png
scratch/rd_pbr_pixel/rd9a_proc_bio_crystal/verify/combat_390_stress.png
scratch/rd_pbr_pixel/rd9a_proc_bio_crystal/verify/combat_520_proc.png
scratch/rd_pbr_pixel/rd9a_proc_bio_crystal/verify/combat_520_stress.png
scratch/rd_pbr_pixel/rd9a_proc_bio_crystal/verify/compose_strip.py
scratch/rd_pbr_pixel/rd9a_proc_bio_crystal/verify/crowns_r2_vs_r3.png
scratch/rd_pbr_pixel/rd9a_proc_bio_crystal/verify/crystal_contribution_r2.json
scratch/rd_pbr_pixel/rd9a_proc_bio_crystal/verify/crystal_contribution_r2.mjs
scratch/rd_pbr_pixel/rd9a_proc_bio_crystal/verify/crystal_contribution_r3.json
scratch/rd_pbr_pixel/rd9a_proc_bio_crystal/verify/crystal_contribution_r3.mjs
scratch/rd_pbr_pixel/rd9a_proc_bio_crystal/verify/debug_channels_strip.png
scratch/rd_pbr_pixel/rd9a_proc_bio_crystal/verify/geometry_readings.json
scratch/rd_pbr_pixel/rd9a_proc_bio_crystal/verify/geometry_readings.mjs
scratch/rd_pbr_pixel/rd9a_proc_bio_crystal/verify/image_readings.json
scratch/rd_pbr_pixel/rd9a_proc_bio_crystal/verify/image_readings_r2.json
scratch/rd_pbr_pixel/rd9a_proc_bio_crystal/verify/image_readings_r3.json
scratch/rd_pbr_pixel/rd9a_proc_bio_crystal/verify/inspect_pixels.py
scratch/rd_pbr_pixel/rd9a_proc_bio_crystal/verify/inspect_r2.py
scratch/rd_pbr_pixel/rd9a_proc_bio_crystal/verify/inspect_r3.py
scratch/rd_pbr_pixel/rd9a_proc_bio_crystal/verify/perf_metrics.json
scratch/rd_pbr_pixel/rd9a_proc_bio_crystal/verify/perf_no_instrumentation.json
scratch/rd_pbr_pixel/rd9a_proc_bio_crystal/verify/proc_bio_crystal_matrix.png
scratch/rd_pbr_pixel/rd9a_proc_bio_crystal/verify/r1_formation_scale_100_r2.png
scratch/rd_pbr_pixel/rd9a_proc_bio_crystal/verify/r1_formation_scale_78_r2.png
scratch/rd_pbr_pixel/rd9a_proc_bio_crystal/verify/r3_hud_calibration_perf.json
scratch/rd_pbr_pixel/rd9a_proc_bio_crystal/verify/r3_hud_calibration_visual.json
scratch/rd_pbr_pixel/rd9a_proc_bio_crystal/verify/replay_formation_r2.json
scratch/rd_pbr_pixel/rd9a_proc_bio_crystal/verify/replay_formation_r2.mjs
scratch/rd_pbr_pixel/rd9a_proc_bio_crystal/verify/round1/ACCEPTANCE_RD9A.md
scratch/rd_pbr_pixel/rd9a_proc_bio_crystal/verify/round1/verify/archetypes_strip.png
scratch/rd_pbr_pixel/rd9a_proc_bio_crystal/verify/round1/verify/audit_scope.py
scratch/rd_pbr_pixel/rd9a_proc_bio_crystal/verify/round1/verify/combat_320_proc.png
scratch/rd_pbr_pixel/rd9a_proc_bio_crystal/verify/round1/verify/combat_390_proc.png
scratch/rd_pbr_pixel/rd9a_proc_bio_crystal/verify/round1/verify/combat_390_stress.png
scratch/rd_pbr_pixel/rd9a_proc_bio_crystal/verify/round1/verify/combat_520_proc.png
scratch/rd_pbr_pixel/rd9a_proc_bio_crystal/verify/round1/verify/compose_strip.py
scratch/rd_pbr_pixel/rd9a_proc_bio_crystal/verify/round1/verify/debug_channels_strip.png
scratch/rd_pbr_pixel/rd9a_proc_bio_crystal/verify/round1/verify/geometry_readings.json
scratch/rd_pbr_pixel/rd9a_proc_bio_crystal/verify/round1/verify/geometry_readings.mjs
scratch/rd_pbr_pixel/rd9a_proc_bio_crystal/verify/round1/verify/image_readings.json
scratch/rd_pbr_pixel/rd9a_proc_bio_crystal/verify/round1/verify/inspect_pixels.py
scratch/rd_pbr_pixel/rd9a_proc_bio_crystal/verify/round1/verify/perf_metrics.json
scratch/rd_pbr_pixel/rd9a_proc_bio_crystal/verify/round1/verify/perf_no_instrumentation.json
scratch/rd_pbr_pixel/rd9a_proc_bio_crystal/verify/round1/verify/proc_bio_crystal_matrix.png
scratch/rd_pbr_pixel/rd9a_proc_bio_crystal/verify/round1/verify/run_rd9a_acceptance.mjs
scratch/rd_pbr_pixel/rd9a_proc_bio_crystal/verify/round1/verify/scope_after.json
scratch/rd_pbr_pixel/rd9a_proc_bio_crystal/verify/round1/verify/scope_before.json
scratch/rd_pbr_pixel/rd9a_proc_bio_crystal/verify/round1/verify/static_checks.json
scratch/rd_pbr_pixel/rd9a_proc_bio_crystal/verify/round1/verify/static_checks.mjs
scratch/rd_pbr_pixel/rd9a_proc_bio_crystal/verify/round2/ACCEPTANCE_RD9A.md
scratch/rd_pbr_pixel/rd9a_proc_bio_crystal/verify/round2/verify/archetypes_strip.png
scratch/rd_pbr_pixel/rd9a_proc_bio_crystal/verify/round2/verify/audit_scope.py
scratch/rd_pbr_pixel/rd9a_proc_bio_crystal/verify/round2/verify/combat_320_proc.png
scratch/rd_pbr_pixel/rd9a_proc_bio_crystal/verify/round2/verify/combat_390_proc.png
scratch/rd_pbr_pixel/rd9a_proc_bio_crystal/verify/round2/verify/combat_390_stress.png
scratch/rd_pbr_pixel/rd9a_proc_bio_crystal/verify/round2/verify/combat_520_proc.png
scratch/rd_pbr_pixel/rd9a_proc_bio_crystal/verify/round2/verify/compose_strip.py
scratch/rd_pbr_pixel/rd9a_proc_bio_crystal/verify/round2/verify/crystal_contribution_r2.json
scratch/rd_pbr_pixel/rd9a_proc_bio_crystal/verify/round2/verify/crystal_contribution_r2.mjs
scratch/rd_pbr_pixel/rd9a_proc_bio_crystal/verify/round2/verify/debug_channels_strip.png
scratch/rd_pbr_pixel/rd9a_proc_bio_crystal/verify/round2/verify/geometry_readings.json
scratch/rd_pbr_pixel/rd9a_proc_bio_crystal/verify/round2/verify/geometry_readings.mjs
scratch/rd_pbr_pixel/rd9a_proc_bio_crystal/verify/round2/verify/image_readings.json
scratch/rd_pbr_pixel/rd9a_proc_bio_crystal/verify/round2/verify/image_readings_r2.json
scratch/rd_pbr_pixel/rd9a_proc_bio_crystal/verify/round2/verify/inspect_pixels.py
scratch/rd_pbr_pixel/rd9a_proc_bio_crystal/verify/round2/verify/inspect_r2.py
scratch/rd_pbr_pixel/rd9a_proc_bio_crystal/verify/round2/verify/perf_metrics.json
scratch/rd_pbr_pixel/rd9a_proc_bio_crystal/verify/round2/verify/perf_no_instrumentation.json
scratch/rd_pbr_pixel/rd9a_proc_bio_crystal/verify/round2/verify/proc_bio_crystal_matrix.png
scratch/rd_pbr_pixel/rd9a_proc_bio_crystal/verify/round2/verify/r1_formation_scale_100_r2.png
scratch/rd_pbr_pixel/rd9a_proc_bio_crystal/verify/round2/verify/r1_formation_scale_78_r2.png
scratch/rd_pbr_pixel/rd9a_proc_bio_crystal/verify/round2/verify/replay_formation_r2.json
scratch/rd_pbr_pixel/rd9a_proc_bio_crystal/verify/round2/verify/replay_formation_r2.mjs
scratch/rd_pbr_pixel/rd9a_proc_bio_crystal/verify/round2/verify/run_rd9a_acceptance.mjs
scratch/rd_pbr_pixel/rd9a_proc_bio_crystal/verify/round2/verify/scope_after.json
scratch/rd_pbr_pixel/rd9a_proc_bio_crystal/verify/round2/verify/scope_before.json
scratch/rd_pbr_pixel/rd9a_proc_bio_crystal/verify/round2/verify/scope_r2_after.json
scratch/rd_pbr_pixel/rd9a_proc_bio_crystal/verify/round2/verify/scope_r2_before.json
scratch/rd_pbr_pixel/rd9a_proc_bio_crystal/verify/round2/verify/silhouettes_r2.png
scratch/rd_pbr_pixel/rd9a_proc_bio_crystal/verify/round2/verify/static_checks.json
scratch/rd_pbr_pixel/rd9a_proc_bio_crystal/verify/round2/verify/static_checks.mjs
scratch/rd_pbr_pixel/rd9a_proc_bio_crystal/verify/round2/verify/visual_buffers_r2.json
scratch/rd_pbr_pixel/rd9a_proc_bio_crystal/verify/round2/verify/visual_probe_r2.mjs
scratch/rd_pbr_pixel/rd9a_proc_bio_crystal/verify/round2/verify/world_z_r2.json
scratch/rd_pbr_pixel/rd9a_proc_bio_crystal/verify/round2/verify/world_z_r2.mjs
scratch/rd_pbr_pixel/rd9a_proc_bio_crystal/verify/run_rd9a_acceptance.mjs
scratch/rd_pbr_pixel/rd9a_proc_bio_crystal/verify/scope_after.json
scratch/rd_pbr_pixel/rd9a_proc_bio_crystal/verify/scope_before.json
scratch/rd_pbr_pixel/rd9a_proc_bio_crystal/verify/scope_r2_after.json
scratch/rd_pbr_pixel/rd9a_proc_bio_crystal/verify/scope_r2_before.json
scratch/rd_pbr_pixel/rd9a_proc_bio_crystal/verify/scope_r3_after.json
scratch/rd_pbr_pixel/rd9a_proc_bio_crystal/verify/scope_r3_before.json
scratch/rd_pbr_pixel/rd9a_proc_bio_crystal/verify/scope_r3_crosscheck.json
scratch/rd_pbr_pixel/rd9a_proc_bio_crystal/verify/silhouettes_r2.png
scratch/rd_pbr_pixel/rd9a_proc_bio_crystal/verify/silhouettes_r3.png
scratch/rd_pbr_pixel/rd9a_proc_bio_crystal/verify/static_checks.json
scratch/rd_pbr_pixel/rd9a_proc_bio_crystal/verify/static_checks.mjs
scratch/rd_pbr_pixel/rd9a_proc_bio_crystal/verify/stress_crowns_r3.json
scratch/rd_pbr_pixel/rd9a_proc_bio_crystal/verify/stress_measure_r3.mjs
scratch/rd_pbr_pixel/rd9a_proc_bio_crystal/verify/visual_buffers_r2.json
scratch/rd_pbr_pixel/rd9a_proc_bio_crystal/verify/visual_buffers_r3.json
scratch/rd_pbr_pixel/rd9a_proc_bio_crystal/verify/visual_probe_r2.mjs
scratch/rd_pbr_pixel/rd9a_proc_bio_crystal/verify/world_z_r2.json
scratch/rd_pbr_pixel/rd9a_proc_bio_crystal/verify/world_z_r2.mjs
scratch/rd_pbr_pixel/rd9a_proc_bio_crystal/verify/world_z_r3.json
scratch/rd_pbr_pixel/rd9a_proc_bio_crystal/verify/world_z_r3.mjs
```

</details>

<details>
<summary>scratch/rd_pbr_pixel/rd9a_v2_proc_redesign（52 个）</summary>

```text
scratch/rd_pbr_pixel/rd9a_v2_proc_redesign/VENUES_REGISTRY.json
scratch/rd_pbr_pixel/rd9a_v2_proc_redesign/standards/DECONSTRUCTION_STANDARD.md
scratch/rd_pbr_pixel/rd9a_v2_proc_redesign/standards/EFFECT_IMAGE_STANDARD.md
scratch/rd_pbr_pixel/rd9a_v2_proc_redesign/standards/GAME_CANON_AND_VISUAL_ANCHOR.md
scratch/rd_pbr_pixel/rd9a_v2_proc_redesign/standards/MASTER_SYNTHESIS_TEMPLATE.md
scratch/rd_pbr_pixel/rd9a_v2_proc_redesign/tools/launch_rd9a_v2_venues.py
scratch/rd_pbr_pixel/rd9a_v2_proc_redesign/tools/make_59px_stress_plate.py
scratch/rd_pbr_pixel/rd9a_v2_proc_redesign/track_1_nms_procgen_research/.codex-bridge/nms_web_sources.md
scratch/rd_pbr_pixel/rd9a_v2_proc_redesign/track_1_nms_procgen_research/.codex-bridge/outputs/codex-nms-researcher-t1.md
scratch/rd_pbr_pixel/rd9a_v2_proc_redesign/track_1_nms_procgen_research/.codex-bridge/prompts/codex-arch-critic-t1.md
scratch/rd_pbr_pixel/rd9a_v2_proc_redesign/track_1_nms_procgen_research/.codex-bridge/prompts/codex-echo-ecologist-t1-resume.md
scratch/rd_pbr_pixel/rd9a_v2_proc_redesign/track_1_nms_procgen_research/.codex-bridge/prompts/codex-echo-ecologist-t1.md
scratch/rd_pbr_pixel/rd9a_v2_proc_redesign/track_1_nms_procgen_research/.codex-bridge/prompts/codex-nms-researcher-t1.md
scratch/rd_pbr_pixel/rd9a_v2_proc_redesign/track_1_nms_procgen_research/.codex-bridge/swarm.json
scratch/rd_pbr_pixel/rd9a_v2_proc_redesign/track_1_nms_procgen_research/.codex-bridge/workers/codex-arch-critic.json
scratch/rd_pbr_pixel/rd9a_v2_proc_redesign/track_1_nms_procgen_research/.codex-bridge/workers/codex-echo-ecologist.json
scratch/rd_pbr_pixel/rd9a_v2_proc_redesign/track_1_nms_procgen_research/.codex-bridge/workers/codex-nms-researcher.json
scratch/rd_pbr_pixel/rd9a_v2_proc_redesign/track_1_nms_procgen_research/ECHO_BIOME_MORPHOLOGY_GRAMMAR.md
scratch/rd_pbr_pixel/rd9a_v2_proc_redesign/track_1_nms_procgen_research/HYBRID_3DPIXEL_PROCGEN_ARCHITECTURE.md
scratch/rd_pbr_pixel/rd9a_v2_proc_redesign/track_1_nms_procgen_research/NMS_PROCGEN_DEEP_RESEARCH.md
scratch/rd_pbr_pixel/rd9a_v2_proc_redesign/track_1_nms_procgen_research/meta/audit-log.md
scratch/rd_pbr_pixel/rd9a_v2_proc_redesign/track_2_bio_taxa_crystal/.codex-bridge/outputs/codex-taxa-researcher-t1.md
scratch/rd_pbr_pixel/rd9a_v2_proc_redesign/track_2_bio_taxa_crystal/.codex-bridge/prompts/codex-taxa-researcher-t1.md
scratch/rd_pbr_pixel/rd9a_v2_proc_redesign/track_2_bio_taxa_crystal/.codex-bridge/swarm.json
scratch/rd_pbr_pixel/rd9a_v2_proc_redesign/track_2_bio_taxa_crystal/.codex-bridge/workers/codex-taxa-researcher.json
scratch/rd_pbr_pixel/rd9a_v2_proc_redesign/track_2_bio_taxa_crystal/TAXA_RESEARCH_AND_PROMPTS.md
scratch/rd_pbr_pixel/rd9a_v2_proc_redesign/track_2_bio_taxa_crystal/meta/audit-log.md
scratch/rd_pbr_pixel/rd9a_v2_proc_redesign/track_3_nier_crystal_mech/.codex-bridge/outputs/codex-mech-researcher-t1.md
scratch/rd_pbr_pixel/rd9a_v2_proc_redesign/track_3_nier_crystal_mech/.codex-bridge/prompts/codex-mech-researcher-t1.md
scratch/rd_pbr_pixel/rd9a_v2_proc_redesign/track_3_nier_crystal_mech/.codex-bridge/swarm.json
scratch/rd_pbr_pixel/rd9a_v2_proc_redesign/track_3_nier_crystal_mech/.codex-bridge/workers/codex-mech-researcher.json
scratch/rd_pbr_pixel/rd9a_v2_proc_redesign/track_3_nier_crystal_mech/meta/audit-log.md
scratch/rd_pbr_pixel/rd9a_v2_proc_redesign/track_4_lore_crystal_enemies/.codex-bridge/outputs/codex-lore-researcher-t1.md
scratch/rd_pbr_pixel/rd9a_v2_proc_redesign/track_4_lore_crystal_enemies/.codex-bridge/prompts/codex-lore-researcher-t1.md
scratch/rd_pbr_pixel/rd9a_v2_proc_redesign/track_4_lore_crystal_enemies/.codex-bridge/swarm.json
scratch/rd_pbr_pixel/rd9a_v2_proc_redesign/track_4_lore_crystal_enemies/.codex-bridge/workers/codex-lore-researcher.json
scratch/rd_pbr_pixel/rd9a_v2_proc_redesign/track_4_lore_crystal_enemies/briefs/stage1_lore_and_prompt_brief.md
scratch/rd_pbr_pixel/rd9a_v2_proc_redesign/track_4_lore_crystal_enemies/meta/audit-log.md
scratch/rd_pbr_pixel/rd9a_v2_proc_redesign/track_4_lore_crystal_enemies/renders/t4_a1_collector.png
scratch/rd_pbr_pixel/rd9a_v2_proc_redesign/track_4_lore_crystal_enemies/renders/t4_a2_conduit.png
scratch/rd_pbr_pixel/rd9a_v2_proc_redesign/track_4_lore_crystal_enemies/renders/t4_a3_reservoir.png
scratch/rd_pbr_pixel/rd9a_v2_proc_redesign/track_4_lore_crystal_enemies/renders/t4_a4_frontier.png
scratch/rd_pbr_pixel/rd9a_v2_proc_redesign/track_4_lore_crystal_enemies/renders/t4_a5_dormant_beta.png
scratch/rd_pbr_pixel/rd9a_v2_proc_redesign/track_4_lore_crystal_enemies/renders/t4_a6_composite_boss.png
scratch/rd_pbr_pixel/rd9a_v2_proc_redesign/track_4_lore_crystal_enemies/renders/t4_b1_alpha_to_beta_lifecycle.png
scratch/rd_pbr_pixel/rd9a_v2_proc_redesign/track_4_lore_crystal_enemies/renders/t4_b2_conduit_overload_collapse.png
scratch/rd_pbr_pixel/rd9a_v2_proc_redesign/track_4_lore_crystal_enemies/renders/type_c_59px_plate.png
scratch/rd_pbr_pixel/rd9a_v2_proc_redesign/track_4_lore_crystal_enemies/renders/type_c_metrics.json
scratch/rd_pbr_pixel/rd9a_v2_proc_redesign/venue_prompts/track1_nms_procgen.md
scratch/rd_pbr_pixel/rd9a_v2_proc_redesign/venue_prompts/track2_bio_taxa.md
scratch/rd_pbr_pixel/rd9a_v2_proc_redesign/venue_prompts/track3_nier_mech.md
scratch/rd_pbr_pixel/rd9a_v2_proc_redesign/venue_prompts/track4_lore_crystal.md
```

</details>

<details>
<summary>scratch/rd_pbr_pixel/rd9b_boss_skill_actions（229 个）</summary>

```text
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/.codex-bridge/outputs/codex-lab-ui-t2.md
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/.codex-bridge/outputs/codex-lab-ui-t3.md
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/.codex-bridge/outputs/codex-lab-ui-t4.md
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/.codex-bridge/outputs/codex-verifier-t1.md
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/.codex-bridge/outputs/codex-verifier-t2.md
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/.codex-bridge/outputs/codex-verifier-t3.md
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/.codex-bridge/outputs/codex-verifier-t4.md
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/.codex-bridge/outputs/codex-verifier-t5.md
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/.codex-bridge/prompts/codex-lab-ui-t1.md
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/.codex-bridge/prompts/codex-lab-ui-t2.md
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/.codex-bridge/prompts/codex-lab-ui-t3.md
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/.codex-bridge/prompts/codex-shader-engine-t1-continue.md
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/.codex-bridge/prompts/codex-shader-engine-t1.md
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/.codex-bridge/prompts/codex-shader-engine-t2.md
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/.codex-bridge/prompts/codex-shader-engine-t3.md
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/.codex-bridge/prompts/codex-verifier-t1-cont.md
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/.codex-bridge/prompts/codex-verifier-t1.md
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/.codex-bridge/prompts/codex-verifier-t2.md
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/.codex-bridge/prompts/codex-verifier-t3.md
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/.codex-bridge/prompts/codex-verifier-t4.md
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/.codex-bridge/prompts/codex-verifier-t5.md
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/.codex-bridge/swarm.json
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/.codex-bridge/workers/codex-lab-ui.json
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/.codex-bridge/workers/codex-shader-engine.json
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/.codex-bridge/workers/codex-verifier.json
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/ACCEPTANCE_RD9B.md
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/index.html
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/meta/audit-log.md
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/meta/swarm-retro.md
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/src/rd9b_gbuffer_engine.js
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/src/rd9b_lab_app.js
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/src/rd9b_plinth_and_affixes.js
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/src/skill_action_state.js
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/verify/affix_action_filmstrips.png
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/verify/bench.js
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/verify/boss_motion_detail.json
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/verify/boss_motion_detail.png
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/verify/boss_skill_filmstrips.png
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/verify/boundary.py
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/verify/boundary_after.json
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/verify/boundary_before.json
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/verify/boundary_t2_before.json
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/verify/boundary_t3_before.json
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/verify/boundary_t4_before.json
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/verify/boundary_t5_before.json
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/verify/build_composites.py
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/verify/capture_manifest.json
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/verify/cold_hud_t5.py
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/verify/cold_t5/1/hud_bitmap_checks.json
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/verify/cold_t5/1/hud_raw/100%.png
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/verify/cold_t5/1/hud_raw/25%.png
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/verify/cold_t5/1/hud_raw/320.png
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/verify/cold_t5/1/hud_raw/390.png
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/verify/cold_t5/1/hud_raw/520.png
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/verify/cold_t5/1/hud_raw/affix_showcase.png
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/verify/cold_t5/1/hud_raw/boss_showcase.png
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/verify/cold_t5/1/hud_raw/combat_arena.png
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/verify/cold_t5/1/hud_raw/freeze-cast.png
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/verify/cold_t5/1/hud_raw/gravityCore.png
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/verify/cold_t5/1/hud_raw/initial.png
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/verify/cold_t5/1/hud_raw/pause.png
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/verify/cold_t5/1/hud_raw/siege.png
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/verify/cold_t5/1/hud_runtime.json
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/verify/cold_t5/1/run.log
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/verify/cold_t5/2/hud_bitmap_checks.json
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/verify/cold_t5/2/hud_raw/100%.png
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/verify/cold_t5/2/hud_raw/25%.png
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/verify/cold_t5/2/hud_raw/320.png
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/verify/cold_t5/2/hud_raw/390.png
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/verify/cold_t5/2/hud_raw/520.png
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/verify/cold_t5/2/hud_raw/affix_showcase.png
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/verify/cold_t5/2/hud_raw/boss_showcase.png
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/verify/cold_t5/2/hud_raw/combat_arena.png
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/verify/cold_t5/2/hud_raw/freeze-cast.png
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/verify/cold_t5/2/hud_raw/gravityCore.png
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/verify/cold_t5/2/hud_raw/initial.png
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/verify/cold_t5/2/hud_raw/pause.png
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/verify/cold_t5/2/hud_raw/siege.png
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/verify/cold_t5/2/hud_runtime.json
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/verify/cold_t5/2/run.log
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/verify/cold_t5/3/hud_bitmap_checks.json
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/verify/cold_t5/3/hud_raw/100%.png
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/verify/cold_t5/3/hud_raw/25%.png
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/verify/cold_t5/3/hud_raw/320.png
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/verify/cold_t5/3/hud_raw/390.png
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/verify/cold_t5/3/hud_raw/520.png
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/verify/cold_t5/3/hud_raw/affix_showcase.png
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/verify/cold_t5/3/hud_raw/boss_showcase.png
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/verify/cold_t5/3/hud_raw/combat_arena.png
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/verify/cold_t5/3/hud_raw/freeze-cast.png
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/verify/cold_t5/3/hud_raw/gravityCore.png
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/verify/cold_t5/3/hud_raw/initial.png
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/verify/cold_t5/3/hud_raw/pause.png
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/verify/cold_t5/3/hud_raw/siege.png
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/verify/cold_t5/3/hud_runtime.json
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/verify/cold_t5/3/run.log
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/verify/cold_t5/results.json
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/verify/combat_390_skills.png
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/verify/compare_t4_hud.py
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/verify/compare_t5_corners.py
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/verify/depth_probe.js
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/verify/depth_runtime.json
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/verify/depth_sample.json
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/verify/draw_probe.js
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/verify/evidence_check.json
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/verify/hardware_gpu.json
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/verify/hud_bitmap_checks.json
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/verify/hud_boot_refused_t4.json
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/verify/hud_comparison.json
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/verify/hud_corner_detail.png
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/verify/hud_layer_comparison.json
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/verify/hud_raw/100%.png
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/verify/hud_raw/25%.png
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/verify/hud_raw/320.png
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/verify/hud_raw/390.png
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/verify/hud_raw/520.png
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/verify/hud_raw/affix_showcase.png
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/verify/hud_raw/boss_showcase.png
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/verify/hud_raw/combat_arena.png
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/verify/hud_raw/freeze-cast.png
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/verify/hud_raw/gravityCore.png
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/verify/hud_raw/initial.png
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/verify/hud_raw/pause.png
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/verify/hud_raw/siege.png
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/verify/hud_runtime.json
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/verify/hud_transitions.js
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/verify/hud_transitions.json
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/verify/initial_perf_metrics.json
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/verify/live_draw_probe.js
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/verify/motion_raw/carrier_cast_12.png
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/verify/motion_raw/carrier_cast_48.png
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/verify/motion_raw/carrier_cast_82.png
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/verify/motion_raw/carrier_idle_00.png
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/verify/motion_raw/carrier_recoil_25.png
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/verify/motion_raw/carrier_recoil_50.png
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/verify/motion_raw/carrier_recoil_83.png
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/verify/motion_raw/carrier_telegraph_35.png
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/verify/motion_raw/carrier_telegraph_85.png
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/verify/motion_raw/gravityCore_cast_12.png
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/verify/motion_raw/gravityCore_cast_48.png
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/verify/motion_raw/gravityCore_cast_82.png
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/verify/motion_raw/gravityCore_idle_00.png
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/verify/motion_raw/gravityCore_recoil_25.png
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/verify/motion_raw/gravityCore_recoil_50.png
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/verify/motion_raw/gravityCore_recoil_83.png
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/verify/motion_raw/gravityCore_telegraph_35.png
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/verify/motion_raw/gravityCore_telegraph_85.png
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/verify/motion_raw/maw_cast_12.png
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/verify/motion_raw/maw_cast_48.png
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/verify/motion_raw/maw_cast_82.png
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/verify/motion_raw/maw_idle_00.png
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/verify/motion_raw/maw_recoil_25.png
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/verify/motion_raw/maw_recoil_50.png
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/verify/motion_raw/maw_recoil_83.png
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/verify/motion_raw/maw_telegraph_35.png
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/verify/motion_raw/maw_telegraph_85.png
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/verify/motion_raw/siege_cast_12.png
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/verify/motion_raw/siege_cast_48.png
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/verify/motion_raw/siege_cast_82.png
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/verify/motion_raw/siege_idle_00.png
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/verify/motion_raw/siege_recoil_25.png
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/verify/motion_raw/siege_recoil_50.png
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/verify/motion_raw/siege_recoil_83.png
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/verify/motion_raw/siege_telegraph_35.png
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/verify/motion_raw/siege_telegraph_85.png
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/verify/motion_runtime.json
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/verify/motion_samples.py
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/verify/perf_520_boss_intervals.png
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/verify/perf_metrics.json
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/verify/perf_recheck.json
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/verify/plot_520_boss_frames.py
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/verify/raw/armorSpore_cast.png
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/verify/raw/armorSpore_idle.png
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/verify/raw/armorSpore_recoil.png
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/verify/raw/armorSpore_telegraph.png
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/verify/raw/berserk_cast.png
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/verify/raw/berserk_idle.png
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/verify/raw/berserk_recoil.png
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/verify/raw/berserk_telegraph.png
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/verify/raw/carrier_cast.png
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/verify/raw/carrier_idle.png
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/verify/raw/carrier_recoil.png
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/verify/raw/carrier_telegraph.png
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/verify/raw/combat_390_skills.png
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/verify/raw/deflectionWard_cast.png
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/verify/raw/deflectionWard_idle.png
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/verify/raw/deflectionWard_recoil.png
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/verify/raw/deflectionWard_telegraph.png
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/verify/raw/echoRelay_cast.png
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/verify/raw/echoRelay_idle.png
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/verify/raw/echoRelay_recoil.png
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/verify/raw/echoRelay_telegraph.png
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/verify/raw/gravityCore_cast.png
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/verify/raw/gravityCore_idle.png
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/verify/raw/gravityCore_recoil.png
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/verify/raw/gravityCore_telegraph.png
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/verify/raw/hive_cast.png
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/verify/raw/hive_idle.png
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/verify/raw/hive_recoil.png
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/verify/raw/hive_telegraph.png
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/verify/raw/maw_cast.png
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/verify/raw/maw_idle.png
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/verify/raw/maw_recoil.png
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/verify/raw/maw_telegraph.png
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/verify/raw/overlay_burn.png
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/verify/raw/overlay_damage.png
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/verify/raw/overlay_frost.png
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/verify/raw/overlay_healthy.png
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/verify/raw/overlay_poison.png
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/verify/raw/overlay_shock.png
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/verify/raw/overlay_stack.png
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/verify/raw/overlay_stack_later.png
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/verify/raw/shield_cast.png
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/verify/raw/shield_idle.png
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/verify/raw/shield_recoil.png
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/verify/raw/shield_telegraph.png
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/verify/raw/siege_cast.png
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/verify/raw/siege_idle.png
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/verify/raw/siege_recoil.png
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/verify/raw/siege_telegraph.png
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/verify/round1_evidence.zip
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/verify/round2_evidence.zip
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/verify/round3_evidence.zip
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/verify/round4_evidence.zip
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/verify/run_acceptance.py
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/verify/static_check.mjs
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/verify/static_checks.json
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/verify/verify_evidence.py
scratch/rd_pbr_pixel/rd9b_boss_skill_actions/verify/webgl_draw_audit.json
```

</details>

<details>
<summary>scratch/rd_pbr_pixel/rd_round2_manifest.json（1 个）</summary>

```text
scratch/rd_pbr_pixel/rd_round2_manifest.json
```

</details>

<details>
<summary>scratch/rd_pbr_pixel/rd_swarms_manifest.json（1 个）</summary>

```text
scratch/rd_pbr_pixel/rd_swarms_manifest.json
```

</details>

<details>
<summary>scratch/rd_world_meso_research（23 个）</summary>

```text
scratch/rd_world_meso_research/contracts/meso_layer_schema_v1.example.json
scratch/rd_world_meso_research/contracts/meso_layer_schema_v1.md
scratch/rd_world_meso_research/deliverables/SWARM1_SYNTHESIS.md
scratch/rd_world_meso_research/meta/audit-log.md
scratch/rd_world_meso_research/meta/swarm-retro.md
scratch/rd_world_meso_research/oa/CR-001.md
scratch/rd_world_meso_research/oa/backlog.md
scratch/rd_world_meso_research/prototypes/detect_geo_bodies.mjs
scratch/rd_world_meso_research/prototypes/meso_layer.mjs
scratch/rd_world_meso_research/prototypes/out/01_microterrain_height_water.png
scratch/rd_world_meso_research/prototypes/out/02_slope_talus_erosion.png
scratch/rd_world_meso_research/prototypes/out/03_material_composite.png
scratch/rd_world_meso_research/prototypes/out/04_decals_weathering.png
scratch/rd_world_meso_research/prototypes/out/geo_bodies_4seeds.png
scratch/rd_world_meso_research/prototypes/out/seam_comparison.png
scratch/rd_world_meso_research/prototypes/procgen_probe.mjs
scratch/rd_world_meso_research/prototypes/seam_prototype.mjs
scratch/rd_world_meso_research/research/D1_geology_structure.md
scratch/rd_world_meso_research/research/D2_ecology_society.md
scratch/rd_world_meso_research/research/D4_continuity_seams.md
scratch/rd_world_meso_research/research/D5_procgen_materials.md
scratch/rd_world_meso_research/review_lite/geo_bodies_4seeds.jpg
scratch/rd_world_meso_research/review_lite/seam_comparison.jpg
```

</details>

<details>
<summary>scratch/shots174（5 个）</summary>

```text
scratch/shots174/report_v174.json
scratch/shots174/v174_home_meta.png
scratch/shots174/v174_merchant_shop_vesper.png
scratch/shots174/v174_roundtable_blackbox_vesper.png
scratch/shots174/v174_selection1.png
```

</details>

<details>
<summary>scratch/ss_ammo（65 个）</summary>

```text
scratch/ss_ammo/ACCEPTANCE_N3N4.md
scratch/ss_ammo/combat_ammo_renderer.js
scratch/ss_ammo/combat_vfx.js
scratch/ss_ammo/demo_ammo.html
scratch/ss_ammo/demo_ammo.js
scratch/ss_ammo/gen_orbs.py
scratch/ss_ammo/gen_projectiles.py
scratch/ss_ammo/meta/audit-log.md
scratch/ss_ammo/meta/swarm-retro.md
scratch/ss_ammo/oa/CR-VARIANT-001.md
scratch/ss_ammo/oa/backlog.md
scratch/ss_ammo/orb_display.js
scratch/ss_ammo/orbs/G1.png
scratch/ss_ammo/orbs/G1_emissive.png
scratch/ss_ammo/orbs/G1_meta.json
scratch/ss_ammo/orbs/G1_normals.png
scratch/ss_ammo/orbs/G1_preview.png
scratch/ss_ammo/orbs/G2.png
scratch/ss_ammo/orbs/G2_emissive.png
scratch/ss_ammo/orbs/G2_meta.json
scratch/ss_ammo/orbs/G2_normals.png
scratch/ss_ammo/orbs/G2_preview.png
scratch/ss_ammo/orbs/G3.png
scratch/ss_ammo/orbs/G3_emissive.png
scratch/ss_ammo/orbs/G3_meta.json
scratch/ss_ammo/orbs/G3_normals.png
scratch/ss_ammo/orbs/G3_preview.png
scratch/ss_ammo/orbs/G4.png
scratch/ss_ammo/orbs/G4_emissive.png
scratch/ss_ammo/orbs/G4_meta.json
scratch/ss_ammo/orbs/G4_normals.png
scratch/ss_ammo/orbs/G4_preview.png
scratch/ss_ammo/orbs/G5.png
scratch/ss_ammo/orbs/G5_emissive.png
scratch/ss_ammo/orbs/G5_meta.json
scratch/ss_ammo/orbs/G5_normals.png
scratch/ss_ammo/orbs/G5_preview.png
scratch/ss_ammo/orbs/orbs_manifest.json
scratch/ss_ammo/physics_align.js
scratch/ss_ammo/projectiles/flying_sword.png
scratch/ss_ammo/projectiles/flying_sword_emissive.png
scratch/ss_ammo/projectiles/flying_sword_meta.json
scratch/ss_ammo/projectiles/flying_sword_small.png
scratch/ss_ammo/projectiles/flying_sword_small_emissive.png
scratch/ss_ammo/projectiles/flying_sword_small_meta.json
scratch/ss_ammo/projectiles/laser.png
scratch/ss_ammo/projectiles/laser_emissive.png
scratch/ss_ammo/projectiles/laser_meta.json
scratch/ss_ammo/projectiles/laser_small.png
scratch/ss_ammo/projectiles/laser_small_emissive.png
scratch/ss_ammo/projectiles/laser_small_meta.json
scratch/ss_ammo/projectiles/pierce.png
scratch/ss_ammo/projectiles/pierce_emissive.png
scratch/ss_ammo/projectiles/pierce_meta.json
scratch/ss_ammo/projectiles/pierce_small.png
scratch/ss_ammo/projectiles/pierce_small_emissive.png
scratch/ss_ammo/projectiles/pierce_small_meta.json
scratch/ss_ammo/projectiles/projectiles_manifest.json
scratch/ss_ammo/projectiles/scatter.png
scratch/ss_ammo/projectiles/scatter_emissive.png
scratch/ss_ammo/projectiles/scatter_meta.json
scratch/ss_ammo/projectiles/scatter_small.png
scratch/ss_ammo/projectiles/scatter_small_emissive.png
scratch/ss_ammo/projectiles/scatter_small_meta.json
scratch/ss_ammo/verify_n3n4.mjs
```

</details>

<details>
<summary>scratch/ss_core（44 个）</summary>

```text
scratch/ss_core/ACCEPTANCE_N0.md
scratch/ss_core/STACK_CONTRACT.json
scratch/ss_core/STACK_CONTRACT.md
scratch/ss_core/gen_samples.py
scratch/ss_core/meta/audit-log.md
scratch/ss_core/meta/swarm-retro.md
scratch/ss_core/palette_quantize.py
scratch/ss_core/samples/cs_sphere.png
scratch/ss_core/samples/cs_sphere_emissive.png
scratch/ss_core/samples/cs_sphere_meta.json
scratch/ss_core/samples/cs_sphere_normals.png
scratch/ss_core/samples/hinged_box.png
scratch/ss_core/samples/hinged_box_base.png
scratch/ss_core/samples/hinged_box_base_emissive.png
scratch/ss_core/samples/hinged_box_base_normals.png
scratch/ss_core/samples/hinged_box_emissive.png
scratch/ss_core/samples/hinged_box_lid.png
scratch/ss_core/samples/hinged_box_lid_normals.png
scratch/ss_core/samples/hinged_box_meta.json
scratch/ss_core/samples/hinged_box_normals.png
scratch/ss_core/samples/hinged_box_preview.png
scratch/ss_core/samples/hinged_box_rig.json
scratch/ss_core/samples/manifest.json
scratch/ss_core/samples/solid_pillar.png
scratch/ss_core/samples/solid_pillar_emissive.png
scratch/ss_core/samples/solid_pillar_meta.json
scratch/ss_core/samples/solid_pillar_normals.png
scratch/ss_core/samples/solid_pillar_preview.png
scratch/ss_core/stack_renderer.js
scratch/ss_core/stack_renderer.selftest.mjs
scratch/ss_core/test_harness.html
scratch/ss_core/vendor_sprite_stacking/.gitignore
scratch/ss_core/vendor_sprite_stacking/LICENSE
scratch/ss_core/vendor_sprite_stacking/README.md
scratch/ss_core/vendor_sprite_stacking/media/pipeline.png
scratch/ss_core/vendor_sprite_stacking/media/showcase.gif
scratch/ss_core/vendor_sprite_stacking/skills/sprite-stacking/SKILL.md
scratch/ss_core/vendor_sprite_stacking/skills/sprite-stacking/references/engines.md
scratch/ss_core/vendor_sprite_stacking/skills/sprite-stacking/scripts/articulate.py
scratch/ss_core/vendor_sprite_stacking/skills/sprite-stacking/scripts/rig_viewer.html
scratch/ss_core/vendor_sprite_stacking/skills/sprite-stacking/scripts/viewer.html
scratch/ss_core/vendor_sprite_stacking/skills/sprite-stacking/scripts/views_to_slices.py
scratch/ss_core/vendor_sprite_stacking/tests/check.py
scratch/ss_core/verify_n0.mjs
```

</details>

<details>
<summary>scratch/ss_devices（161 个）</summary>

```text
scratch/ss_devices/ACCEPTANCE_N1.md
scratch/ss_devices/assets/bp01/bp01_h_body.png
scratch/ss_devices/assets/bp01/bp01_h_body_normals.png
scratch/ss_devices/assets/bp01/bp01_h_crank.png
scratch/ss_devices/assets/bp01/bp01_h_crank_normals.png
scratch/ss_devices/assets/bp01/bp01_h_preview.png
scratch/ss_devices/assets/bp01/bp01_h_rig.json
scratch/ss_devices/assets/bp01/bp01_l_body.png
scratch/ss_devices/assets/bp01/bp01_l_body_normals.png
scratch/ss_devices/assets/bp01/bp01_l_crank.png
scratch/ss_devices/assets/bp01/bp01_l_crank_normals.png
scratch/ss_devices/assets/bp01/bp01_l_preview.png
scratch/ss_devices/assets/bp01/bp01_l_rig.json
scratch/ss_devices/assets/bp01/bp01_m_body.png
scratch/ss_devices/assets/bp01/bp01_m_body_normals.png
scratch/ss_devices/assets/bp01/bp01_m_crank.png
scratch/ss_devices/assets/bp01/bp01_m_crank_normals.png
scratch/ss_devices/assets/bp01/bp01_m_preview.png
scratch/ss_devices/assets/bp01/bp01_m_rig.json
scratch/ss_devices/assets/bp02m/bp02m_h_flue.png
scratch/ss_devices/assets/bp02m/bp02m_h_flue_normals.png
scratch/ss_devices/assets/bp02m/bp02m_h_furnace_body.png
scratch/ss_devices/assets/bp02m/bp02m_h_furnace_body_emissive.png
scratch/ss_devices/assets/bp02m/bp02m_h_furnace_body_normals.png
scratch/ss_devices/assets/bp02m/bp02m_h_lid.png
scratch/ss_devices/assets/bp02m/bp02m_h_lid_emissive.png
scratch/ss_devices/assets/bp02m/bp02m_h_lid_normals.png
scratch/ss_devices/assets/bp02m/bp02m_h_preview.png
scratch/ss_devices/assets/bp02m/bp02m_h_rig.json
scratch/ss_devices/assets/bp02m/bp02m_l_flue.png
scratch/ss_devices/assets/bp02m/bp02m_l_flue_normals.png
scratch/ss_devices/assets/bp02m/bp02m_l_furnace_body.png
scratch/ss_devices/assets/bp02m/bp02m_l_furnace_body_emissive.png
scratch/ss_devices/assets/bp02m/bp02m_l_furnace_body_normals.png
scratch/ss_devices/assets/bp02m/bp02m_l_lid.png
scratch/ss_devices/assets/bp02m/bp02m_l_lid_emissive.png
scratch/ss_devices/assets/bp02m/bp02m_l_lid_normals.png
scratch/ss_devices/assets/bp02m/bp02m_l_preview.png
scratch/ss_devices/assets/bp02m/bp02m_l_rig.json
scratch/ss_devices/assets/bp02m/bp02m_m_flue.png
scratch/ss_devices/assets/bp02m/bp02m_m_flue_normals.png
scratch/ss_devices/assets/bp02m/bp02m_m_furnace_body.png
scratch/ss_devices/assets/bp02m/bp02m_m_furnace_body_emissive.png
scratch/ss_devices/assets/bp02m/bp02m_m_furnace_body_normals.png
scratch/ss_devices/assets/bp02m/bp02m_m_lid.png
scratch/ss_devices/assets/bp02m/bp02m_m_lid_emissive.png
scratch/ss_devices/assets/bp02m/bp02m_m_lid_normals.png
scratch/ss_devices/assets/bp02m/bp02m_m_preview.png
scratch/ss_devices/assets/bp02m/bp02m_m_rig.json
scratch/ss_devices/assets/bp03m/bp03m_h_anvil_base.png
scratch/ss_devices/assets/bp03m/bp03m_h_anvil_base_normals.png
scratch/ss_devices/assets/bp03m/bp03m_h_preview.png
scratch/ss_devices/assets/bp03m/bp03m_h_rig.json
scratch/ss_devices/assets/bp03m/bp03m_h_striker_pin.png
scratch/ss_devices/assets/bp03m/bp03m_h_striker_pin_normals.png
scratch/ss_devices/assets/bp03m/bp03m_l_anvil_base.png
scratch/ss_devices/assets/bp03m/bp03m_l_anvil_base_normals.png
scratch/ss_devices/assets/bp03m/bp03m_l_preview.png
scratch/ss_devices/assets/bp03m/bp03m_l_rig.json
scratch/ss_devices/assets/bp03m/bp03m_l_striker_pin.png
scratch/ss_devices/assets/bp03m/bp03m_l_striker_pin_normals.png
scratch/ss_devices/assets/bp03m/bp03m_m_anvil_base.png
scratch/ss_devices/assets/bp03m/bp03m_m_anvil_base_normals.png
scratch/ss_devices/assets/bp03m/bp03m_m_preview.png
scratch/ss_devices/assets/bp03m/bp03m_m_rig.json
scratch/ss_devices/assets/bp03m/bp03m_m_striker_pin.png
scratch/ss_devices/assets/bp03m/bp03m_m_striker_pin_normals.png
scratch/ss_devices/assets/bp04/bp04_h_deployed_base.png
scratch/ss_devices/assets/bp04/bp04_h_deployed_base_emissive.png
scratch/ss_devices/assets/bp04/bp04_h_deployed_base_normals.png
scratch/ss_devices/assets/bp04/bp04_h_deployed_meta.json
scratch/ss_devices/assets/bp04/bp04_h_deployed_preview.png
scratch/ss_devices/assets/bp04/bp04_h_deployed_rig.json
scratch/ss_devices/assets/bp04/bp04_h_deployed_turret_rails.png
scratch/ss_devices/assets/bp04/bp04_h_deployed_turret_rails_emissive.png
scratch/ss_devices/assets/bp04/bp04_h_deployed_turret_rails_normals.png
scratch/ss_devices/assets/bp04/bp04_h_folded_base.png
scratch/ss_devices/assets/bp04/bp04_h_folded_base_normals.png
scratch/ss_devices/assets/bp04/bp04_h_folded_meta.json
scratch/ss_devices/assets/bp04/bp04_h_folded_preview.png
scratch/ss_devices/assets/bp04/bp04_h_folded_rig.json
scratch/ss_devices/assets/bp04/bp04_h_folded_turret_rails.png
scratch/ss_devices/assets/bp04/bp04_h_folded_turret_rails_normals.png
scratch/ss_devices/assets/bp04/bp04_l_deployed_base.png
scratch/ss_devices/assets/bp04/bp04_l_deployed_base_emissive.png
scratch/ss_devices/assets/bp04/bp04_l_deployed_base_normals.png
scratch/ss_devices/assets/bp04/bp04_l_deployed_meta.json
scratch/ss_devices/assets/bp04/bp04_l_deployed_preview.png
scratch/ss_devices/assets/bp04/bp04_l_deployed_rig.json
scratch/ss_devices/assets/bp04/bp04_l_deployed_turret_rails.png
scratch/ss_devices/assets/bp04/bp04_l_deployed_turret_rails_emissive.png
scratch/ss_devices/assets/bp04/bp04_l_deployed_turret_rails_normals.png
scratch/ss_devices/assets/bp04/bp04_l_folded_base.png
scratch/ss_devices/assets/bp04/bp04_l_folded_base_normals.png
scratch/ss_devices/assets/bp04/bp04_l_folded_meta.json
scratch/ss_devices/assets/bp04/bp04_l_folded_preview.png
scratch/ss_devices/assets/bp04/bp04_l_folded_rig.json
scratch/ss_devices/assets/bp04/bp04_l_folded_turret_rails.png
scratch/ss_devices/assets/bp04/bp04_l_folded_turret_rails_normals.png
scratch/ss_devices/assets/bp04/bp04_m_deployed_base.png
scratch/ss_devices/assets/bp04/bp04_m_deployed_base_emissive.png
scratch/ss_devices/assets/bp04/bp04_m_deployed_base_normals.png
scratch/ss_devices/assets/bp04/bp04_m_deployed_meta.json
scratch/ss_devices/assets/bp04/bp04_m_deployed_preview.png
scratch/ss_devices/assets/bp04/bp04_m_deployed_rig.json
scratch/ss_devices/assets/bp04/bp04_m_deployed_turret_rails.png
scratch/ss_devices/assets/bp04/bp04_m_deployed_turret_rails_emissive.png
scratch/ss_devices/assets/bp04/bp04_m_deployed_turret_rails_normals.png
scratch/ss_devices/assets/bp04/bp04_m_folded_base.png
scratch/ss_devices/assets/bp04/bp04_m_folded_base_normals.png
scratch/ss_devices/assets/bp04/bp04_m_folded_meta.json
scratch/ss_devices/assets/bp04/bp04_m_folded_preview.png
scratch/ss_devices/assets/bp04/bp04_m_folded_rig.json
scratch/ss_devices/assets/bp04/bp04_m_folded_turret_rails.png
scratch/ss_devices/assets/bp04/bp04_m_folded_turret_rails_normals.png
scratch/ss_devices/assets/cart_tailboard/cart_tailboard_cart_body.png
scratch/ss_devices/assets/cart_tailboard/cart_tailboard_cart_body_normals.png
scratch/ss_devices/assets/cart_tailboard/cart_tailboard_preview.png
scratch/ss_devices/assets/cart_tailboard/cart_tailboard_rig.json
scratch/ss_devices/assets/cart_tailboard/cart_tailboard_tailboard.png
scratch/ss_devices/assets/cart_tailboard/cart_tailboard_tailboard_normals.png
scratch/ss_devices/assets/decals/bp01_slit_active_0_decal.png
scratch/ss_devices/assets/decals/bp01_slit_active_1_decal.png
scratch/ss_devices/assets/decals/bp01_slit_active_2_decal.png
scratch/ss_devices/assets/decals/bp01_slit_active_3_decal.png
scratch/ss_devices/assets/decals/bp01_slit_decal.png
scratch/ss_devices/assets/decals/bp01_slit_idle_decal.png
scratch/ss_devices/assets/decals/bp04_lcd_00_decal.png
scratch/ss_devices/assets/decals/bp04_lcd_06_decal.png
scratch/ss_devices/assets/decals/bp04_lcd_12_decal.png
scratch/ss_devices/assets/decals/bp04_lcd_24_decal.png
scratch/ss_devices/assets/decals/bp04_lcd_36_decal.png
scratch/ss_devices/assets/decals/bp04_lcd_48_decal.png
scratch/ss_devices/assets/decals/bp04_lcd_88_decal.png
scratch/ss_devices/assets/decals/bp04_lcd_dash_decal.png
scratch/ss_devices/assets/decals/bp04_lcd_digit_0_decal.png
scratch/ss_devices/assets/decals/bp04_lcd_digit_1_decal.png
scratch/ss_devices/assets/decals/bp04_lcd_digit_2_decal.png
scratch/ss_devices/assets/decals/bp04_lcd_digit_3_decal.png
scratch/ss_devices/assets/decals/bp04_lcd_digit_4_decal.png
scratch/ss_devices/assets/decals/bp04_lcd_digit_5_decal.png
scratch/ss_devices/assets/decals/bp04_lcd_digit_6_decal.png
scratch/ss_devices/assets/decals/bp04_lcd_digit_7_decal.png
scratch/ss_devices/assets/decals/bp04_lcd_digit_8_decal.png
scratch/ss_devices/assets/decals/bp04_lcd_digit_9_decal.png
scratch/ss_devices/assets/decals/bp04_lcd_digit_dash_decal.png
scratch/ss_devices/decals_manifest.json
scratch/ss_devices/demo_workbench.html
scratch/ss_devices/device_renderer.js
scratch/ss_devices/gen_decals.py
scratch/ss_devices/gen_launcher.py
scratch/ss_devices/gen_workbench.py
scratch/ss_devices/launcher_manifest.json
scratch/ss_devices/meta/audit-log.md
scratch/ss_devices/meta/swarm-retro.md
scratch/ss_devices/selftest_decal_hud.mjs
scratch/ss_devices/selftest_launcher.py
scratch/ss_devices/selftest_workbench.py
scratch/ss_devices/verify_n1.mjs
scratch/ss_devices/verify_n1.py
scratch/ss_devices/workbench_manifest.json
```

</details>

<details>
<summary>scratch/ss_enemies（110 个）</summary>

```text
scratch/ss_enemies/ACCEPTANCE_N2.md
scratch/ss_enemies/build_hollow.py
scratch/ss_enemies/build_solid.py
scratch/ss_enemies/demo_enemies.html
scratch/ss_enemies/hollow/bastion_bell_l.png
scratch/ss_enemies/hollow/bastion_bell_l_emissive.png
scratch/ss_enemies/hollow/bastion_bell_l_normals.png
scratch/ss_enemies/hollow/bastion_bell_r.png
scratch/ss_enemies/hollow/bastion_bell_r_emissive.png
scratch/ss_enemies/hollow/bastion_bell_r_normals.png
scratch/ss_enemies/hollow/bastion_body.png
scratch/ss_enemies/hollow/bastion_body_emissive.png
scratch/ss_enemies/hollow/bastion_body_normals.png
scratch/ss_enemies/hollow/bastion_meta.json
scratch/ss_enemies/hollow/bastion_preview.png
scratch/ss_enemies/hollow/bastion_rig.json
scratch/ss_enemies/hollow/boss_ouroboros_meta.json
scratch/ss_enemies/hollow/boss_ouroboros_preview.png
scratch/ss_enemies/hollow/boss_ouroboros_rig.json
scratch/ss_enemies/hollow/boss_ouroboros_ring.png
scratch/ss_enemies/hollow/boss_ouroboros_ring_emissive.png
scratch/ss_enemies/hollow/boss_ouroboros_ring_normals.png
scratch/ss_enemies/hollow/boss_ouroboros_sat.png
scratch/ss_enemies/hollow/boss_ouroboros_sat_emissive.png
scratch/ss_enemies/hollow/boss_ouroboros_sat_normals.png
scratch/ss_enemies/hollow/carrier_arch.png
scratch/ss_enemies/hollow/carrier_arch_emissive.png
scratch/ss_enemies/hollow/carrier_arch_normals.png
scratch/ss_enemies/hollow/carrier_cores.png
scratch/ss_enemies/hollow/carrier_cores_emissive.png
scratch/ss_enemies/hollow/carrier_cores_normals.png
scratch/ss_enemies/hollow/carrier_meta.json
scratch/ss_enemies/hollow/carrier_preview.png
scratch/ss_enemies/hollow/carrier_rig.json
scratch/ss_enemies/hollow/eliteGolem_head.png
scratch/ss_enemies/hollow/eliteGolem_head_emissive.png
scratch/ss_enemies/hollow/eliteGolem_head_normals.png
scratch/ss_enemies/hollow/eliteGolem_meta.json
scratch/ss_enemies/hollow/eliteGolem_preview.png
scratch/ss_enemies/hollow/eliteGolem_rig.json
scratch/ss_enemies/hollow/eliteGolem_torso.png
scratch/ss_enemies/hollow/eliteGolem_torso_emissive.png
scratch/ss_enemies/hollow/eliteGolem_torso_normals.png
scratch/ss_enemies/hollow/gravityWell_core.png
scratch/ss_enemies/hollow/gravityWell_core_emissive.png
scratch/ss_enemies/hollow/gravityWell_core_normals.png
scratch/ss_enemies/hollow/gravityWell_meta.json
scratch/ss_enemies/hollow/gravityWell_mid.png
scratch/ss_enemies/hollow/gravityWell_mid_emissive.png
scratch/ss_enemies/hollow/gravityWell_mid_normals.png
scratch/ss_enemies/hollow/gravityWell_outer.png
scratch/ss_enemies/hollow/gravityWell_outer_emissive.png
scratch/ss_enemies/hollow/gravityWell_outer_normals.png
scratch/ss_enemies/hollow/gravityWell_preview.png
scratch/ss_enemies/hollow/gravityWell_rig.json
scratch/ss_enemies/hollow/hive_eggs.png
scratch/ss_enemies/hollow/hive_eggs_emissive.png
scratch/ss_enemies/hollow/hive_eggs_normals.png
scratch/ss_enemies/hollow/hive_meta.json
scratch/ss_enemies/hollow/hive_preview.png
scratch/ss_enemies/hollow/hive_rig.json
scratch/ss_enemies/hollow/hive_shell.png
scratch/ss_enemies/hollow/hive_shell_normals.png
scratch/ss_enemies/hollow/manifest_hollow.json
scratch/ss_enemies/meta/audit-log.md
scratch/ss_enemies/meta/swarm-retro.md
scratch/ss_enemies/runtime/app.js
scratch/ss_enemies/runtime/effects_n2.js
scratch/ss_enemies/runtime/manifest_loader.js
scratch/ss_enemies/runtime/palette_and_bg.js
scratch/ss_enemies/runtime/z70_readouts.js
scratch/ss_enemies/solid/deflector.png
scratch/ss_enemies/solid/deflector_emissive.png
scratch/ss_enemies/solid/deflector_meta.json
scratch/ss_enemies/solid/deflector_normals.png
scratch/ss_enemies/solid/deflector_preview.png
scratch/ss_enemies/solid/echoSpire.png
scratch/ss_enemies/solid/echoSpire_emissive.png
scratch/ss_enemies/solid/echoSpire_meta.json
scratch/ss_enemies/solid/echoSpire_normals.png
scratch/ss_enemies/solid/echoSpire_preview.png
scratch/ss_enemies/solid/manifest_solid.json
scratch/ss_enemies/solid/maw.png
scratch/ss_enemies/solid/maw_emissive.png
scratch/ss_enemies/solid/maw_meta.json
scratch/ss_enemies/solid/maw_normals.png
scratch/ss_enemies/solid/maw_preview.png
scratch/ss_enemies/solid/prism.png
scratch/ss_enemies/solid/prism_emissive.png
scratch/ss_enemies/solid/prism_meta.json
scratch/ss_enemies/solid/prism_normals.png
scratch/ss_enemies/solid/prism_preview.png
scratch/ss_enemies/solid/residue.png
scratch/ss_enemies/solid/residue_emissive.png
scratch/ss_enemies/solid/residue_meta.json
scratch/ss_enemies/solid/residue_normals.png
scratch/ss_enemies/solid/residue_preview.png
scratch/ss_enemies/solid/siege.png
scratch/ss_enemies/solid/siege_emissive.png
scratch/ss_enemies/solid/siege_meta.json
scratch/ss_enemies/solid/siege_normals.png
scratch/ss_enemies/solid/siege_preview.png
scratch/ss_enemies/solid/views/deflector_sheet.png
scratch/ss_enemies/solid/views/echoSpire_sheet.png
scratch/ss_enemies/solid/views/maw_sheet.png
scratch/ss_enemies/solid/views/prism_sheet.png
scratch/ss_enemies/solid/views/residue_sheet.png
scratch/ss_enemies/solid/views/siege_sheet.png
scratch/ss_enemies/verify_n2.mjs
scratch/ss_enemies/verify_n2.py
```

</details>

<details>
<summary>scratch/ss_poc（42 个）</summary>

```text
scratch/ss_poc/POC_FINAL_VERDICT.md
scratch/ss_poc/audit_bundle.py
scratch/ss_poc/audit_lab_readability.py
scratch/ss_poc/audit_perf.mjs
scratch/ss_poc/capture_poc_lab.mjs
scratch/ss_poc/captures/canvas_burst3x.png
scratch/ss_poc/captures/canvas_decal_tilt_0.png
scratch/ss_poc/captures/canvas_decal_tilt_30.png
scratch/ss_poc/captures/canvas_decal_tilt_45.png
scratch/ss_poc/captures/canvas_normal.png
scratch/ss_poc/captures/canvas_stress.png
scratch/ss_poc/captures/canvas_workbench.png
scratch/ss_poc/captures/capture_summary.json
scratch/ss_poc/captures/meta_burst3x.json
scratch/ss_poc/captures/meta_decal_tilt_0.json
scratch/ss_poc/captures/meta_decal_tilt_30.json
scratch/ss_poc/captures/meta_decal_tilt_45.json
scratch/ss_poc/captures/meta_normal.json
scratch/ss_poc/captures/meta_stress.json
scratch/ss_poc/captures/meta_workbench.json
scratch/ss_poc/captures/poc_burst3x.png
scratch/ss_poc/captures/poc_decal_tilt_0.png
scratch/ss_poc/captures/poc_decal_tilt_30.png
scratch/ss_poc/captures/poc_decal_tilt_45.png
scratch/ss_poc/captures/poc_normal.png
scratch/ss_poc/captures/poc_stress.png
scratch/ss_poc/captures/poc_workbench.png
scratch/ss_poc/captures/thumb_10pct_compare.png
scratch/ss_poc/meta/audit-log.md
scratch/ss_poc/meta/swarm-retro.md
scratch/ss_poc/oa/CR-001.md
scratch/ss_poc/oa/CR-002.md
scratch/ss_poc/poc_app.js
scratch/ss_poc/poc_assets.js
scratch/ss_poc/poc_combat.js
scratch/ss_poc/poc_sprite_stacking.html
scratch/ss_poc/poc_terrain.js
scratch/ss_poc/poc_workbench.js
scratch/ss_poc/report_lab.json
scratch/ss_poc/report_lab.md
scratch/ss_poc/report_perf.json
scratch/ss_poc/report_perf.md
```

</details>

<details>
<summary>scratch/ss_terrain（177 个）</summary>

```text
scratch/ss_terrain/ACCEPTANCE_S1.md
scratch/ss_terrain/build_strata.py
scratch/ss_terrain/build_tiles.py
scratch/ss_terrain/chunk_baker.js
scratch/ss_terrain/chunk_baker.selftest.mjs
scratch/ss_terrain/demo_terrain.html
scratch/ss_terrain/meta/audit-log.md
scratch/ss_terrain/meta/swarm-retro.md
scratch/ss_terrain/ring_buffer.js
scratch/ss_terrain/strata/decals/decal_beta_rubble.png
scratch/ss_terrain/strata/decals/decal_border_wear_corner.png
scratch/ss_terrain/strata/decals/decal_brine_puddle.png
scratch/ss_terrain/strata/decals/decal_crystal_dust.png
scratch/ss_terrain/strata/decals/decal_edge_blend_ew.png
scratch/ss_terrain/strata/decals/decal_edge_blend_ns.png
scratch/ss_terrain/strata/decals/decal_fracture_crack.png
scratch/ss_terrain/strata/decals/decal_hex_inlay.png
scratch/ss_terrain/strata/decals/decal_iron_clamp.png
scratch/ss_terrain/strata/decals/decal_moss_patch.png
scratch/ss_terrain/strata/decals/decal_precrystal_bricks.png
scratch/ss_terrain/strata/decals/decal_rivet_track.png
scratch/ss_terrain/strata/decals/decal_scorch_crater.png
scratch/ss_terrain/strata/decals/decal_slag_granules.png
scratch/ss_terrain/strata/decals/decal_slag_seam_patch.png
scratch/ss_terrain/strata/decals/decal_spore_imprint.png
scratch/ss_terrain/strata/strata_manifest.json
scratch/ss_terrain/strata/tiles/ring_alpha/stratum_1_precrystal.png
scratch/ss_terrain/strata/tiles/ring_alpha/stratum_2_crown.png
scratch/ss_terrain/strata/tiles/ring_alpha/stratum_3_cataclysm.png
scratch/ss_terrain/strata/tiles/ring_alpha/stratum_4_revival_beta.png
scratch/ss_terrain/strata/tiles/ring_alpha/stratum_4_revival_outer.png
scratch/ss_terrain/strata/tiles/ring_beta/stratum_1_precrystal.png
scratch/ss_terrain/strata/tiles/ring_beta/stratum_2_crown.png
scratch/ss_terrain/strata/tiles/ring_beta/stratum_3_cataclysm.png
scratch/ss_terrain/strata/tiles/ring_beta/stratum_4_revival_beta.png
scratch/ss_terrain/strata/tiles/ring_beta/stratum_4_revival_outer.png
scratch/ss_terrain/strata/tiles/ring_coast/stratum_1_precrystal.png
scratch/ss_terrain/strata/tiles/ring_coast/stratum_2_crown.png
scratch/ss_terrain/strata/tiles/ring_coast/stratum_3_cataclysm.png
scratch/ss_terrain/strata/tiles/ring_coast/stratum_4_revival_beta.png
scratch/ss_terrain/strata/tiles/ring_coast/stratum_4_revival_outer.png
scratch/ss_terrain/strata/tiles/ring_core/stratum_1_precrystal.png
scratch/ss_terrain/strata/tiles/ring_core/stratum_2_crown.png
scratch/ss_terrain/strata/tiles/ring_core/stratum_3_cataclysm.png
scratch/ss_terrain/strata/tiles/ring_core/stratum_4_revival_beta.png
scratch/ss_terrain/strata/tiles/ring_core/stratum_4_revival_outer.png
scratch/ss_terrain/strata/tiles/ring_outer/stratum_1_precrystal.png
scratch/ss_terrain/strata/tiles/ring_outer/stratum_2_crown.png
scratch/ss_terrain/strata/tiles/ring_outer/stratum_3_cataclysm.png
scratch/ss_terrain/strata/tiles/ring_outer/stratum_4_revival_beta.png
scratch/ss_terrain/strata/tiles/ring_outer/stratum_4_revival_outer.png
scratch/ss_terrain/tiles/crystal_vein_cracked.png
scratch/ss_terrain/tiles/crystal_vein_cracked_emissive.png
scratch/ss_terrain/tiles/crystal_vein_cracked_meta.json
scratch/ss_terrain/tiles/crystal_vein_cracked_normals.png
scratch/ss_terrain/tiles/crystal_vein_cracked_preview.png
scratch/ss_terrain/tiles/crystal_vein_intact.png
scratch/ss_terrain/tiles/crystal_vein_intact_emissive.png
scratch/ss_terrain/tiles/crystal_vein_intact_meta.json
scratch/ss_terrain/tiles/crystal_vein_intact_normals.png
scratch/ss_terrain/tiles/crystal_vein_intact_preview.png
scratch/ss_terrain/tiles/crystal_vein_shattered.png
scratch/ss_terrain/tiles/crystal_vein_shattered_emissive.png
scratch/ss_terrain/tiles/crystal_vein_shattered_meta.json
scratch/ss_terrain/tiles/crystal_vein_shattered_normals.png
scratch/ss_terrain/tiles/crystal_vein_shattered_preview.png
scratch/ss_terrain/tiles/destructible_pillar_cracked.png
scratch/ss_terrain/tiles/destructible_pillar_cracked_emissive.png
scratch/ss_terrain/tiles/destructible_pillar_cracked_meta.json
scratch/ss_terrain/tiles/destructible_pillar_cracked_normals.png
scratch/ss_terrain/tiles/destructible_pillar_cracked_preview.png
scratch/ss_terrain/tiles/destructible_pillar_intact.png
scratch/ss_terrain/tiles/destructible_pillar_intact_emissive.png
scratch/ss_terrain/tiles/destructible_pillar_intact_meta.json
scratch/ss_terrain/tiles/destructible_pillar_intact_normals.png
scratch/ss_terrain/tiles/destructible_pillar_intact_preview.png
scratch/ss_terrain/tiles/destructible_pillar_shattered.png
scratch/ss_terrain/tiles/destructible_pillar_shattered_emissive.png
scratch/ss_terrain/tiles/destructible_pillar_shattered_meta.json
scratch/ss_terrain/tiles/destructible_pillar_shattered_normals.png
scratch/ss_terrain/tiles/destructible_pillar_shattered_preview.png
scratch/ss_terrain/tiles/high_ground_default.png
scratch/ss_terrain/tiles/high_ground_default_emissive.png
scratch/ss_terrain/tiles/high_ground_default_meta.json
scratch/ss_terrain/tiles/high_ground_default_normals.png
scratch/ss_terrain/tiles/high_ground_default_preview.png
scratch/ss_terrain/tiles/low_basin_default.png
scratch/ss_terrain/tiles/low_basin_default_emissive.png
scratch/ss_terrain/tiles/low_basin_default_meta.json
scratch/ss_terrain/tiles/low_basin_default_normals.png
scratch/ss_terrain/tiles/low_basin_default_preview.png
scratch/ss_terrain/tiles/npc_camp_shelter_compact_1x1.png
scratch/ss_terrain/tiles/npc_camp_shelter_compact_1x1_canopy_roof.png
scratch/ss_terrain/tiles/npc_camp_shelter_compact_1x1_canopy_roof_normals.png
scratch/ss_terrain/tiles/npc_camp_shelter_compact_1x1_emissive.png
scratch/ss_terrain/tiles/npc_camp_shelter_compact_1x1_meta.json
scratch/ss_terrain/tiles/npc_camp_shelter_compact_1x1_normals.png
scratch/ss_terrain/tiles/npc_camp_shelter_compact_1x1_preview.png
scratch/ss_terrain/tiles/npc_camp_shelter_compact_1x1_rig.json
scratch/ss_terrain/tiles/npc_camp_shelter_compact_1x1_sandbag_base.png
scratch/ss_terrain/tiles/npc_camp_shelter_compact_1x1_sandbag_base_emissive.png
scratch/ss_terrain/tiles/npc_camp_shelter_compact_1x1_sandbag_base_normals.png
scratch/ss_terrain/tiles/npc_camp_shelter_intact.png
scratch/ss_terrain/tiles/npc_camp_shelter_intact_canopy_roof.png
scratch/ss_terrain/tiles/npc_camp_shelter_intact_canopy_roof_normals.png
scratch/ss_terrain/tiles/npc_camp_shelter_intact_emissive.png
scratch/ss_terrain/tiles/npc_camp_shelter_intact_meta.json
scratch/ss_terrain/tiles/npc_camp_shelter_intact_normals.png
scratch/ss_terrain/tiles/npc_camp_shelter_intact_preview.png
scratch/ss_terrain/tiles/npc_camp_shelter_intact_rig.json
scratch/ss_terrain/tiles/npc_camp_shelter_intact_sandbag_base.png
scratch/ss_terrain/tiles/npc_camp_shelter_intact_sandbag_base_emissive.png
scratch/ss_terrain/tiles/npc_camp_shelter_intact_sandbag_base_normals.png
scratch/ss_terrain/tiles/open_ground_default.png
scratch/ss_terrain/tiles/open_ground_default_emissive.png
scratch/ss_terrain/tiles/open_ground_default_meta.json
scratch/ss_terrain/tiles/open_ground_default_normals.png
scratch/ss_terrain/tiles/open_ground_default_preview.png
scratch/ss_terrain/tiles/ruin_wall_default.png
scratch/ss_terrain/tiles/ruin_wall_default_emissive.png
scratch/ss_terrain/tiles/ruin_wall_default_meta.json
scratch/ss_terrain/tiles/ruin_wall_default_normals.png
scratch/ss_terrain/tiles/ruin_wall_default_preview.png
scratch/ss_terrain/tiles/ruin_wall_stratum_1_precrystal.png
scratch/ss_terrain/tiles/ruin_wall_stratum_1_precrystal_emissive.png
scratch/ss_terrain/tiles/ruin_wall_stratum_1_precrystal_meta.json
scratch/ss_terrain/tiles/ruin_wall_stratum_1_precrystal_normals.png
scratch/ss_terrain/tiles/ruin_wall_stratum_1_precrystal_preview.png
scratch/ss_terrain/tiles/ruin_wall_stratum_2_crown.png
scratch/ss_terrain/tiles/ruin_wall_stratum_2_crown_emissive.png
scratch/ss_terrain/tiles/ruin_wall_stratum_2_crown_meta.json
scratch/ss_terrain/tiles/ruin_wall_stratum_2_crown_normals.png
scratch/ss_terrain/tiles/ruin_wall_stratum_2_crown_preview.png
scratch/ss_terrain/tiles/ruin_wall_stratum_3_cataclysm.png
scratch/ss_terrain/tiles/ruin_wall_stratum_3_cataclysm_emissive.png
scratch/ss_terrain/tiles/ruin_wall_stratum_3_cataclysm_meta.json
scratch/ss_terrain/tiles/ruin_wall_stratum_3_cataclysm_normals.png
scratch/ss_terrain/tiles/ruin_wall_stratum_3_cataclysm_preview.png
scratch/ss_terrain/tiles/ruin_wall_stratum_4_revival_beta.png
scratch/ss_terrain/tiles/ruin_wall_stratum_4_revival_beta_emissive.png
scratch/ss_terrain/tiles/ruin_wall_stratum_4_revival_beta_meta.json
scratch/ss_terrain/tiles/ruin_wall_stratum_4_revival_beta_normals.png
scratch/ss_terrain/tiles/ruin_wall_stratum_4_revival_beta_preview.png
scratch/ss_terrain/tiles/ruin_wall_stratum_4_revival_outer.png
scratch/ss_terrain/tiles/ruin_wall_stratum_4_revival_outer_emissive.png
scratch/ss_terrain/tiles/ruin_wall_stratum_4_revival_outer_meta.json
scratch/ss_terrain/tiles/ruin_wall_stratum_4_revival_outer_normals.png
scratch/ss_terrain/tiles/ruin_wall_stratum_4_revival_outer_preview.png
scratch/ss_terrain/tiles/tiles_manifest.json
scratch/ss_terrain/tiles/water_channel_electrified.png
scratch/ss_terrain/tiles/water_channel_electrified_emissive.png
scratch/ss_terrain/tiles/water_channel_electrified_meta.json
scratch/ss_terrain/tiles/water_channel_electrified_normals.png
scratch/ss_terrain/tiles/water_channel_electrified_preview.png
scratch/ss_terrain/tiles/water_channel_frozen.png
scratch/ss_terrain/tiles/water_channel_frozen_emissive.png
scratch/ss_terrain/tiles/water_channel_frozen_meta.json
scratch/ss_terrain/tiles/water_channel_frozen_normals.png
scratch/ss_terrain/tiles/water_channel_frozen_preview.png
scratch/ss_terrain/tiles/water_channel_normal.png
scratch/ss_terrain/tiles/water_channel_normal_emissive.png
scratch/ss_terrain/tiles/water_channel_normal_meta.json
scratch/ss_terrain/tiles/water_channel_normal_normals.png
scratch/ss_terrain/tiles/water_channel_normal_preview.png
scratch/ss_terrain/tiles/waystone_beacon_default.png
scratch/ss_terrain/tiles/waystone_beacon_default_base.png
scratch/ss_terrain/tiles/waystone_beacon_default_base_normals.png
scratch/ss_terrain/tiles/waystone_beacon_default_emissive.png
scratch/ss_terrain/tiles/waystone_beacon_default_fork.png
scratch/ss_terrain/tiles/waystone_beacon_default_fork_emissive.png
scratch/ss_terrain/tiles/waystone_beacon_default_fork_normals.png
scratch/ss_terrain/tiles/waystone_beacon_default_meta.json
scratch/ss_terrain/tiles/waystone_beacon_default_normals.png
scratch/ss_terrain/tiles/waystone_beacon_default_preview.png
scratch/ss_terrain/tiles/waystone_beacon_default_rig.json
scratch/ss_terrain/verify_s1.mjs
scratch/ss_terrain/verify_s1.py
```

</details>

<details>
<summary>scripts 新文件（1 个）</summary>

```text
scripts/build_workshop_hero_scene.py
```

</details>

<details>
<summary>src/campaign（3 个）</summary>

```text
src/campaign/campaign_meta_economy.js
src/campaign/campaign_meta_talents.js
src/campaign/world_march_runtime.js
```

</details>

<details>
<summary>src/ui（3 个）</summary>

```text
src/ui/cross_era_cutscene_ui.js
src/ui/settlement_town_controller.js
src/ui/world_map_controller.js
```

</details>

<details>
<summary>src/world_march（6 个）</summary>

```text
src/world_march/combat_march_adapter.js
src/world_march/continuous_march_engine.js
src/world_march/enemy_element_mechanics.js
src/world_march/facility_workshop_bridge.js
src/world_march/settlement_town_adapter.js
src/world_march/terrain_chunk_generator.js
```

</details>

<details>
<summary>src/world_sim/campaign（12 个）</summary>

```text
src/world_sim/campaign/alpha_network_telemetry.js
src/world_sim/campaign/boss_ecology.js
src/world_sim/campaign/campaign_world_session.js
src/world_sim/campaign/causal_chronicle.js
src/world_sim/campaign/cell_adapter.js
src/world_sim/campaign/constants.js
src/world_sim/campaign/cross_era_drift.js
src/world_sim/campaign/crystal_mining.js
src/world_sim/campaign/fog_clues_legend.js
src/world_sim/campaign/island_canon_init.js
src/world_sim/campaign/knowledge_and_legends.js
src/world_sim/campaign/world_save_serializer.js
```

</details>

<details>
<summary>tests/validate_campaign_wp*（7 个）</summary>

```text
tests/validate_campaign_wp1_world_sim.mjs
tests/validate_campaign_wp2_economy.mjs
tests/validate_campaign_wp3_march_friction.mjs
tests/validate_campaign_wp4_disclosure_narrative.mjs
tests/validate_campaign_wp5a_runtime.mjs
tests/validate_campaign_wp5b_live_scaling.mjs
tests/validate_campaign_wp5c_ui_controllers.mjs
```

</details>

<details>
<summary>tests/validate_world_march_*（3 个）</summary>

```text
tests/validate_world_march_phase1.mjs
tests/validate_world_march_phase2_3.mjs
tests/validate_world_march_phase4.mjs
```

</details>

<details>
<summary>tools/pixel_art（1 个）</summary>

```text
tools/pixel_art/workshop_diegetic_benchmark.html
```

</details>

<details>
<summary>tools/world_march_lab（3 个）</summary>

```text
tools/world_march_lab/index.html
tools/world_march_lab/main.js
tools/world_march_lab/styles.css
```

</details>
