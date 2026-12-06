# 2026 历史规划与阶段文档归档（Superseded / Reference Only）

> **Status**: `Superseded / Reference Only`（归档于 `2026-12-07`，已被 Ver 11.1 基线文档体系取代）
> **Rule**: 本目录文档仅作历史演进溯源参考，**严禁作为当前实现或验收依据**。当前权威入口请查 [`docs/README.md`](../../README.md) 与 [`AGENTS.md`](../../../AGENTS.md)。

## 归档清单与替代链（Replacement Chain）

| 归档文档 | 原阶段 | 归档原因 | 当前权威替代文档 |
| :--- | :--- | :--- | :--- |
| `architecture_discrepancy_report.md` | 2026-04 | 重构前诊断报告，Mixin 与拆分已全部完成 | [`docs/architecture/architecture_map.md`](../../architecture/architecture_map.md) |
| `asset_gap_index.md` | 2026-06 | 位图模式资产缺口清单，默认模式已切换为程序化像素风 | [`docs/design/pixel_art_mode.md`](../../design/pixel_art_mode.md) / [`docs/ui_asset_requirements.md`](../../ui_asset_requirements.md) |
| `boss_mechanic_rework_acceptance.md` | 2026-06 | 阶段验收记录已完成 | [`docs/boss_system_design.md`](../../boss_system_design.md) / [`.cursor/rules/enemy_index.md`](../../../.cursor/rules/enemy_index.md) |
| `early_game_relics_design.md` | 2026-06 | 早期遗物草案，已并入遗物主设计与 Ver 11 遗物解锁池 | [`docs/relic_system_design.md`](../../relic_system_design.md) / [`docs/design/v11_architecture_and_systems.md`](../../design/v11_architecture_and_systems.md) |
| `element_visual_redesign.md` | 2026-06 | PixiJS 位图元素重做草案，已被像素风与 M3 10 属性复合分层视觉取代 | [`docs/design/v11_architecture_and_systems.md`](../../design/v11_architecture_and_systems.md) |
| `enemy_agent_phase_prompts.md` | 2026-06 | 历史分阶段执行提示词，对应批次已落地 | [`docs/enemy_visual_design_v2.md`](../../enemy_visual_design_v2.md) |
| `enemy_art_implementation_impact.md` | 2026-06 | 历史影响面评估，对应批次已落地 | [`docs/enemy_visual_design_v2.md`](../../enemy_visual_design_v2.md) |
| `enemy_design_refactor.md` | 2026-06 | 早期精英/Boss 设计草案 | [`docs/boss_system_design.md`](../../boss_system_design.md) / [`docs/enemy_visual_design_v2.md`](../../enemy_visual_design_v2.md) |
| `enemy_targeting_asset_todo.md` | 2026-06 | 历史敌人受击叠加层待办，已完成 | [`docs/design/pixel_art_mode.md`](../../design/pixel_art_mode.md) |
| `health_all_phases_goal_handoff.md` | 2026-06/07 | 全阶段健康度交接单，对应批次已闭环 | [`docs/work_items/archive/REQ-20260627-health-all-phases.md`](../../work_items/archive/REQ-20260627-health-all-phases.md) |
| `health_phase2_delivery_boundaries.md` | 2026-06 | 阶段二交付边界备忘，已完成 | [`docs/work_items/archive/REQ-20260627-health-all-phases.md`](../../work_items/archive/REQ-20260627-health-all-phases.md) |
| `p0_interaction_optimization_todo.md` | 2026-06/07 | P0 交互优化旧清单，已被 Ver 10–11 移动端对抗门禁取代 | [`docs/qa/mobile_ui_adversarial_gate.md`](../../qa/mobile_ui_adversarial_gate.md) / [`TODO.md`](../../../TODO.md) |
| `pc_responsive_layout_design.md` | 2026-04 | 早期 PC 三栏布局规划，已实现并演进至移动端优先双视口 | [`docs/qa/mobile_ui_adversarial_gate.md`](../../qa/mobile_ui_adversarial_gate.md) |
| `perf-optimization-index.md` | 2026-04 | 早期性能审计快照，已沉淀为正式性能规范 | [`.cursor/rules/performance.md`](../../../.cursor/rules/performance.md) |
| `pixijs_migration_todo.md` | 2026-06 | PixiJS 迁移任务单，已沉淀为流程洞察 PI-010（默认模式为 Canvas 2D 像素风） | [`.cursor/rules/process_insights/PI-010_pixijs_webgl_rendering_migration.md`](../../../.cursor/rules/process_insights/PI-010_pixijs_webgl_rendering_migration.md) |
| `plan_goal_collaboration_guidelines.md` | 2026-06 | 旧宿主 `/plan`+`/goal` 协作说明，已被根目录 `AGENTS.md` 吸收 | [`AGENTS.md`](../../../AGENTS.md) |
| `potion_alchemy_development_plan.md` | 2026-06 | 药剂炼成 C1–C8 开发计划，已交付 | [`docs/rune_potion_spell_contract.md`](../../rune_potion_spell_contract.md) |
| `shooting_vfx_pixijs_enhancement_plan.md` | 2026-06 | PixiJS 射击特效草案，已被 Ver 11 M3 复合弹药与实弹预演取代 | [`docs/design/v11_architecture_and_systems.md`](../../design/v11_architecture_and_systems.md) |
