# Echo Alchemist V2 架构地图 (Architecture Map · Ver 11.1)

> **Status**: `Done / Current`（更新于 `2026-12-07` · Ver 11.1 基线）
> 本文档为 AI 与开发者提供核心子系统、物理引擎、渲染与 UI 模块的快速定位图。大文件函数级明细请查自动索引 [`.cursor/rules/auto_index/INDEX.md`](../../.cursor/rules/auto_index/INDEX.md)。

## 1. 核心引擎与组合架构（Core & Bus）

| 模块路径 | 核心职责 |
| :--- | :--- |
| `src/core.js` | `Game` 核心类，通过组合模式（`bind`）装配全部子系统，管理主循环与全局状态 |
| `src/event_bus.js` | 轻量发布/订阅事件总线（`EVENT_TYPES`），解耦战斗、阶段与 UI 通信 |
| `src/game_system.js` | 阶段分发、安全点存档读写（含 Ammo Vault 持久化）、3D 倾台状态与输入管理 |
| `src/game_phase.js` | 研磨钉盘（含随机连射槽与物理更新）、战斗回合推进与局内结算 |
| `src/config.js` / `src/rune_config.js` | 全局平衡参数、倾台物理参数、熔炉 5 天赋、遗物/技能/首领/符文词条数据字典 |

## 2. 战斗、弹药库存与弹道守卫（Combat）

| 模块路径 | 核心职责 |
| :--- | :--- |
| `src/combat_system.js` | 战斗主控、开火调度、技能释放、大额伤害慢动作与破绽击破结算 |
| `src/combat/ammo_vault.js` | **持久化弹药库存**（上限 18 枚、替换自动入库、库存管理弹窗、熔炉副弹供应） |
| `src/combat/trajectory_guard.js` | **弹道可达性守卫**（水平空带/低仰角死弹首帧 `hopeless` 消除、长循环自动加速） |
| `src/combat/damage_calc.js` / `collision.js` / `collision_shapes.js` | 伤害流水线、多形状精确碰撞与实时伤害统计 |
| `src/combat/ammo_magazine.js` / `emplacement_load.js` / `projectile_recipe.js` | 炮座装填、弹匣队列与散射副本配方编译 |
| `src/spawn_system.js` | 敌人/波次导演生成、掉落与**纯色伤害飘字标准化**（`normalizeDamageFloatDisplay`） |

## 3. 物理合成、摇奖与实弹预演（Ver 10–11 Core Systems）

| 模块路径 | 核心职责 |
| :--- | :--- |
| `src/plinko_fusion.js` | 10 行 11 槽动态随机突变倍率盘面、副弹拆珠、熔炉 5 天赋与合成提交 |
| `src/ui/plinko_fusion_ui.js` | **纯 2D 刚体物理 Plinko 熔炉 UI**（55 钉 + 12 物理隔板 + 3D 倾台 + 进化对比面板） |
| `src/ui/gacha_ceremony.js` | **纯 2D 刚体物理炼金摇奖机**（遗物解锁池、40 球搅拌与 1/40 奇迹金珠、向下运镜） |
| `src/ui/bullet_showcase.js` | **炼成实弹预演舞台**（旋转后坐力黄铜炮台 + 晶石血条靶标 + 左下角属性铭牌） |
| `src/plinko_physics.js` | 研磨钉盘 Galton 物理参数与布局碰撞工具 |

## 4. 像素渲染与 10 属性复合视觉（Rendering & Pixel Art）

| 模块路径 | 核心职责 |
| :--- | :--- |
| `src/render/composite_ammo_visuals.js` | **10 大属性复合分层视觉渲染器**（伤红/穿紫/弹粉渐变/电黄/散射堆叠/火/冰/毒/回响/激光） |
| `src/render/enemy_status_readout.js` / `src/pixel/enemy_readouts.js` | 敌人 1 位半透明小号血量小数（`battleNumber`）与毒伤读数 |
| `src/pixel/hud_combat.js` / `emplacement.js` / `emplacement_metal.js` | 原生像素顶栏、黄铜炮台本体、散射备弹堆叠与 2×2 像素技能区 |
| `src/pixel/board_render.js` / `launcher_render.js` / `ammo_token.js` | 钉盘复合弹珠渲染、战斗弹体渲染与离屏 Canvas 弹药精灵缓存 |
| `src/pixel/dom_cards.js` / `src/ui/bullet_card.js` | 子弹替换 3 列防裁切卡与统一可视化弹药卡模型 |
| `src/render_system.js` / `src/render/art_mode.js` / `src/render/pixel_canvas.js` | 主画布渲染调度、像素/位图模式切换与最近邻像素画布 |

## 5. UI 子系统、实体、音频与独立模块

| 模块路径 | 核心职责 |
| :--- | :--- |
| `src/ui_system.js` / `src/ui/hud.js` / `src/ui/workshop_hud.js` / `src/ui/workshop_regrind_hud.js` | 工坊调度、子弹替换、伤害统计抽屉（`#info-drawer`）、研磨 HUD 与商店 |
| `src/entities.js` / `src/entities/enemy.js` / `src/entities/projectile.js` / `src/effects/particles.js` | 弹珠、钉子、敌人、子弹与粒子特效实体 |
| `src/systems.js` / `src/rune_system.js` / `src/loot_system.js` | `UIManager`、真理之书、试炼场、符文与智能掉落 |
| `src/audio.js` / `src/music_engine.js` | Web Audio 延迟初始化音效与暗黑炼金动态音乐合成器 |
| `src/world_sim/` | 独立四层星球演化元胞自动机引擎（纯数据模块，当前未接入 `Game` 主循环） |
