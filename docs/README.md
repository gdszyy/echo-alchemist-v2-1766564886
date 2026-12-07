# Echo Alchemist V2 文档总索引（L2 Formal Index）

- Status: `Governance Standard`
- Baseline: `Ver 13.0`（更新于 `2026-12-07`）

> 本文档是 `docs/` 目录的权威导航（L2 层）。历史文档均归档于 [`docs/archive/`](archive/README.md) 及 [`docs/work_items/archive/`](work_items/README.md)，不得与当前规范混用。

## 快速角色导航

- **新介入的 AI Agent / 工程师**：先读 [`AGENTS.md`](../AGENTS.md) → [`.cursor/rules/global.md`](../.cursor/rules/global.md) → [`docs/design/v11_architecture_and_systems.md`](design/v11_architecture_and_systems.md) → [`.cursor/rules/auto_index/INDEX.md`](../.cursor/rules/auto_index/INDEX.md)
- **玩法 / 数值 / 机制改动**：先读 [`docs/core_mechanics.md`](core_mechanics.md) → [`docs/architecture/game_flow.md`](architecture/game_flow.md) → 对应专项设计文档
- **UI / 视觉 / 移动端验收**：先读 [`docs/qa/mobile_ui_adversarial_gate.md`](qa/mobile_ui_adversarial_gate.md) → [`docs/design/pixel_art_mode.md`](design/pixel_art_mode.md) → 运行 `node tests/ui_adversarial_gate.mjs`

---

## L0–L5 索引分层总览

| 层级 | 作用 | 权威入口 | 状态 |
| :--- | :--- | :--- | :--- |
| **L0** | 源码函数与 `@section` 精准定位（100% 脚本生成，禁止手改） | [`.cursor/rules/auto_index/INDEX.md`](../.cursor/rules/auto_index/INDEX.md) | `Generated (code-indexer v2.3.0)` |
| **L1** | 活跃工作项与历史需求卡账本 | [`docs/work_items/README.md`](work_items/README.md) · [`TODO.md`](../TODO.md) | `Done / Current` |
| **L2** | 当前有效架构、设计、规则与 QA 门禁总索引 | [`AGENTS.md`](../AGENTS.md) · 本文档 (`docs/README.md`) | `Governance Standard` |
| **L3** | 专项专题着陆页（像素重构、音乐引擎、玩家体验等） | [`docs/architecture/music_processing/INDEX.md`](architecture/music_processing/INDEX.md) · [`docs/design/full-pixel/README.md`](design/full-pixel/README.md) | `Done / Current` |
| **L4** | 已取代规划、旧脚本、历史任务与归档需求卡 | [`docs/archive/README.md`](archive/README.md) · [`docs/archive/2026_planning_archive/README.md`](archive/2026_planning_archive/README.md) | `Superseded / Reference Only` |
| **L5** | 流程防坑洞察与重大技术决策记录 | [`.cursor/rules/process_insights/index.md`](../.cursor/rules/process_insights/index.md) · [`docs/decisions/001_reject_layered_rendering.md`](decisions/001_reject_layered_rendering.md) | `Done / Current` |

---

## 当前有效设计、架构与合同清单

### 1. Ver 12.0–13.0 主线架构、技能炼金、数值平衡与 QA 门禁
| 文档 | 核心内容 | 状态 |
| :--- | :--- | :--- |
| [`docs/design/v13_skill_and_alchemy_spec.md`](design/v13_skill_and_alchemy_spec.md) | **Ver 13.0 技能渐进解锁体系、默认炼金体系与战报图鉴规格**（零技起手→首满充能觉醒、过载克制重调、Lv.1–Lv.3 碎片升级、默认常驻炼金与贤者药匣重做、10 色伤害统计与 3×3 符文图鉴） | `Done / Current` |
| [`docs/design/v13_attribute_refinement_brainstorm.md`](design/v13_attribute_refinement_brainstorm.md) | **属性精炼深度头脑风暴与终案裁决（DeepSeek Swarm 共创）**（400 局供给分位标定 3/6/10、4 颗 P0 排雷、定向铸造主推终案 A 与 13.1–13.4 路线图） | `Done / Current` |
| [`docs/design/v12_balance_and_funnel_spec.md`](design/v12_balance_and_funnel_spec.md) | **Ver 12.0 数值平衡与概率漏斗规格**（40 球物理配比、稀缺同化、软上限防爆、慢动作下限、20 回合模拟） | `Done / Current` |
| [`docs/design/v11_architecture_and_systems.md`](design/v11_architecture_and_systems.md) | Ver 10–11.1 架构与视觉基线（物理 Plinko/摇奖机、弹药库存、10 属性复合视觉、实弹预演、轨迹守卫） | `Done / Current` |
| [`docs/qa/mobile_ui_adversarial_gate.md`](qa/mobile_ui_adversarial_gate.md) | `375×667` / `390×844` 移动端 UI 8 道强制对抗门禁与 26 项自动化校验 | `Governance Standard` |
| [`docs/architecture/game_flow.md`](architecture/game_flow.md) | 普通 20 回合主流程与阶段状态机说明 | `Done / Current` |
| [`docs/architecture/architecture_map.md`](architecture/architecture_map.md) | 全项目模块、子系统与核心入口地图 | `Done / Current` |
| [`docs/architecture/architecture_design.md`](architecture/architecture_design.md) | 事件驱动与组合模式基础架构原则 | `Done / Current` |

### 2. 核心玩法与机制合同
| 文档 | 核心内容 | 状态 |
| :--- | :--- | :--- |
| [`docs/core_mechanics.md`](core_mechanics.md) | 研磨、充能、替换、库存、保底（DropPity V3）与智能掉落解析 | `Done / Current` |
| [`docs/rune_potion_spell_contract.md`](rune_potion_spell_contract.md) | 符文组合法术化、法阵形态与嵌套合法性权威合同 | `Done / Current` |
| [`docs/spell_vfx_design.md`](spell_vfx_design.md) | 法阵形态 VFX 与战斗表现规格 | `Done / Current` |
| [`docs/pinboard_component_design_v2.md`](pinboard_component_design_v2.md) | 钉盘组件、模块编辑与物理交互规范 | `Done / Current` |
| [`docs/relic_system_design.md`](relic_system_design.md) | 遗物体系设计与解锁池机制 | `Done / Current` |
| [`docs/laser_refraction_design.md`](laser_refraction_design.md) | 激光折射与光球贯穿机制设计 | `Done / Current` |
| [`docs/training_ground_scenario_design.md`](training_ground_scenario_design.md) | 试炼场场景配置与测试沙盒规范 | `Done / Current` |

### 3. 敌人、首领与美术视觉规范
| 文档 | 核心内容 | 状态 |
| :--- | :--- | :--- |
| [`docs/design/pixel_art_mode.md`](design/pixel_art_mode.md) | **默认美术模式**：程序化像素风管线、HUD、炮台、敌人与菜单组件规范 | `Done / Current` |
| [`docs/boss_system_design.md`](boss_system_design.md) | 8 位首领专属机制、破绽谱与狂暴设计 | `Done / Current` |
| [`docs/boss_design.md`](boss_design.md) | 首领出场节奏与血量曲线算法 | `Done / Current` |
| [`docs/boss_collision_physics_design.md`](boss_collision_physics_design.md) | 首领碰撞体与反弹物理规范 | `Done / Current` |
| [`docs/boss_rune_drop_design.md`](boss_rune_drop_design.md) | 首领破绽克制与符文掉落设计 | `Done / Current` |
| [`docs/boss_sprite_redraw_asset_contract.md`](boss_sprite_redraw_asset_contract.md) | 8 位首领本体美术资产契约（测试引用） | `Done / Current` |
| [`docs/boss_vulnerability_asset_contract.md`](boss_vulnerability_asset_contract.md) | 首领破绽叠加层资产契约（测试引用） | `Done / Current` |
| [`docs/boss_vulnerability_visual_plan.md`](boss_vulnerability_visual_plan.md) | 首领破绽视觉反馈规划 | `Done / Current` |
| [`docs/enemy_visual_design_v2.md`](enemy_visual_design_v2.md) | 敌人足迹、基底形体与 3×3 大型敌人视觉规范 | `Done / Current` |
| [`docs/enemy_wave_preset_design.md`](enemy_wave_preset_design.md) | 大型敌人与精英组合预设波次设计 | `Done / Current` |
| [`docs/enemy_v2_asset_protocol.md`](enemy_v2_asset_protocol.md) | 敌人 V2 资产命名与协议 | `Done / Current` |
| [`docs/art_asset_generation_guidelines.md`](art_asset_generation_guidelines.md) | 美术资产生成规范与透明管线 | `Done / Current` |
| [`docs/ui_asset_requirements.md`](ui_asset_requirements.md) | UI 页面素材与交互清单 | `Done / Current` |
| [`design_spec_bitmap.md`](../design_spec_bitmap.md) | 位图模式（`?art=bitmap`）视觉规格参考 | `Reference Only` |

### 4. 音频、世界观与独立模拟器
| 文档 | 核心内容 | 状态 |
| :--- | :--- | :--- |
| [`docs/architecture/music_processing/INDEX.md`](architecture/music_processing/INDEX.md) | 暗黑炼金动态音乐与 Boss MIDI 引擎总索引（含 `unsampled_psytrance_synth_research.md`） | `Done / Current` |
| [`docs/world_lore_canon.md`](world_lore_canon.md) | 主角重生循环、晶石灾害与叙事世界观正典 | `Done / Current` |
| [`docs/world_sim_alpha_role_design.md`](world_sim_alpha_role_design.md) · [`world_sim_crystal_stability_research.md`](world_sim_crystal_stability_research.md) · [`world_sim_terrain_elevation_plan.md`](world_sim_terrain_elevation_plan.md) · [`world_sim_weather_iteration_handoff.md`](world_sim_weather_iteration_handoff.md) | `src/world_sim/` 纯数据星球演化模拟器专题资料（当前未接入 `Game` 主循环） | `Reference Only` |
