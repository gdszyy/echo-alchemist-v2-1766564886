# 流程洞察注册表 (Process Insights Index)

2026-12-05 补记合成确认到正式装填之间的恢复，以及下一回合如何核对材料确实离开弹匣。[PI-006](PI-006_round_start_reward_resolver.md)

2026-12-04 补记触屏预览遗物后确认提示缺失的原因与复验方法。[PI-007](PI-007_destiny_overlay_return_and_selection_mode.md)

2026-12-03 补记雷光命中如何写入同回合检查点，以及战局终点一次性发放材料。[PI-006](PI-006_round_start_reward_resolver.md)

2026-12-03 补记桌面常驻符文面板在切换阶段后的命中丢失，以及真实点击的复现方式。[PI-007](PI-007_destiny_overlay_return_and_selection_mode.md)

本文档是 `.cursor/rules/process_insights/` 目录下所有洞察文档的注册表。
每次新增、更新或废弃洞察时，**必须同步更新本文件**。

> **使用指南**：当你的任务涉及复杂的跨模块流程或历史上曾出现过 Bug 的逻辑区域时，
> 请先查阅本索引，找到相关洞察文档并读取，以避免重复踩坑。

---

## 活跃洞察 (Active Insights)

当前共有 **15** 条活跃洞察。

> **[2026-12-07 新增]** PI-016：Ver 10–11 纯 2D 物理机台、10 属性复合渲染、像素按钮 `(0,5,2)` 优先级防线、移动端顶部留白、`#info-drawer` 单行排布与 SW `no-store` 刷新防坑指南。

> **[2026-07-15 新增]** PI-014：可选运行时模块不得以顶层静态 import 阻断核心启动；记录受控动态 import、legacy fallback 与不借用其他 dirty checkout 未跟踪文件的门禁。
> **[2026-07-01 更新]** PI-012 升版至 v1.1：补充多 Codex 共用 checkout 的坑位，默认使用 `git worktree` 做“一个 REQ 一个工作区”隔离；用户要求清洁时优先命名 stash 保护未知改动。
> **[2026-06-30 新增]** PI-012：任务收尾与 Git 工作区清洁流程（每轮任务结束前必须检查 `git status --short --branch` / `git diff --check`，所有 modified / untracked 路径必须有归属，临时产物进入忽略目录或命名 stash）。
> **[2026-06-26 新增]** PI-011：敌人基座词条与常规词条相性流程（基座专属词条不进普通随机池，预设 / 随机大型基座 / Boss 入场强化统一走 `normalizeEnemyAffixesForArchetype()`）。
> **[2026-06-25 新增]** PI-010：PixiJS WebGL 渲染管线迁移流程与防坑指南（7 个坑位：compaction instanceof 遗漏、粒子模式特殊同步、blendMode 不一致、_pixi/_pixiSprite 区分、BladeStormRing 未实例化、SwordQi 无需迁移、预烘焙纹理形状准确性）。
> **[2026-07-22 更新]** PI-006 升版至 v1.10：修正文档 API 名，稳定 reward ID 由 `sys_queueRoundStartReward()` 生成，安全点 API 为 `sys_getRunSavePoint()`。
> **[2026-07-18 更新]** PI-006 升版至 v1.9：补充稳定 reward ID、原子消费、显式 round-start checkpoint、版本化安全恢复与局内商店 pack 顺序合同。
> **[2026-07-18 更新]** PI-007 升版至 v1.4：补充 overlay session/pause lease、键盘焦点与 selection 完整恢复/回写守卫。
> **[2026-06-23 更新]** PI-006 升版至 v1.8：纠正 v1.7 错误方向；精华奖励退出主循环，`marble_pack` 是开局与局内商店购买后的直接研磨入口。
> **[2026-06-23 更新]** PI-006 升版至 v1.7：坑 9 废弃；主动 `marble_pack` 已移除，旧奖励必须转译为 `run_resource_pack` 并直接发放局内资源。（已由 v1.8 纠正）
> **[2026-06-22 更新]** PI-006 升版至 v1.6：新增坑 9（标准 `marble_pack` 也是显式新研磨，已有子弹时必须预充并在研磨后进入替换选择）。
> **[2026-06-20 更新]** PI-006 升版至 v1.5：新增坑 8（局内商人随机到访只更新底部状态入口，不得由 resolver overlay 阻塞回合横幅）。
> **[2026-06-19 更新]** PI-006 升版至 v1.4：新增坑 7（普通横幅不能进研磨；显式研磨入口才补齐 `marbleQueue`，避免空弹珠研磨）。
> **[2026-06-19 更新]** PI-006 升版至 v1.3：新增坑 6（普通回合横幅不得从 `_lastFiredAmmoSnapshot` / `marbleQueue` 重建 `ammoQueue`）。
> **[2026-06-19 更新]** PI-007 升版至 v1.3：补充 `_proceedToFateMomentSelection()` 也必须写入 `fateMomentContext.active = true`。
> **[2026-04-20 更新]** PI-001 升版至 v1.3：新增坑 8（纯净精华选择跳过替换子弹阶段后 `confirmBtn.onclick` 未恢复，导致无法发射子弹、直接循环敌人回合）。> **[2026-04-22 更新]** PI-001 升版至 v1.5：新增坑 10（纯净精华跳过研磨后 `sys_skipGrindGetRune` 未充能 `ammoQueue`，导致子弹列表为空直接进入敌人回合循环）。
> **[2026-04-25 更新]** PI-001 升版至 v1.6：新增坑 11（`fieldLootItems` 渲染放在 `sys_loop` 全局循环无阶段限制，导致宝石在 `selection` 阶段泄漏显示且无入场动画）。> **[2026-04-21 更新]** 新增 PI-008：教程系统覆盖层（z-index: 9000+）在符文发射器面板打开时遮挡 Tab 按钮，修复方案为在 `ui_openRuneLauncher` / `ui_closeRuneLauncher` 中临时隐藏/恢复教程 DOM。
> **[2026-06-21 更新]** 更新 PI-009：Sprite 贴图不显示类型错误排查 SOP，补充 manifest 与内嵌默认资源表必须同步的 fallback 防坑项。

| ID | 标题 | 版本 | 关联模块 | 最后更新 | 文档链接 |
|----|------|------|---------|---------|---------|
| PI-001 | 核心 Bug 修复流程与高频陷阱 | v1.12 | game_phase, ui_system, game_system, entities/enemy, entities/projectile | 2026-12-04 | [PI-001_critical_bugfix_flow.md](PI-001_critical_bugfix_flow.md) |
| PI-002 | 符文词条 Hook 注入流程 | v1.0 | rune_system, combat_system, ui_system, rune_launcher | 2026-04-16 | [PI-002_runeword_hook_injection.md](PI-002_runeword_hook_injection.md) |
| PI-003 | 子系统扩展与组合模式注入流程 | v1.0 | core, game_system, combat_system, ui_system | 2026-04-16 | [PI-003_subsystem_composition_pattern.md](PI-003_subsystem_composition_pattern.md) |
| PI-004 | 性能预算扩展与新特效接入流程 | v1.0 | performance, spawn_system, combat_system, entities | 2026-04-16 | [PI-004_performance_budget_extension.md](PI-004_performance_budget_extension.md) |
| PI-005 | 性能自适应影响评估流程 | v1.0 | performance, combat_system, effects, entities, render_system, spawn_system | 2026-04-16 | [PI-005_perf_impact_assessment.md](PI-005_perf_impact_assessment.md) |
| PI-006 | Round-Start 延迟奖励结算流程、封存包、付款与装填恢复 | v1.13 | game_phase, game_system, core, ui/shop, ui/run_shop | 2026-12-05 | [PI-006_round_start_reward_resolver.md](PI-006_round_start_reward_resolver.md) |
| PI-007 | 命运时刻 Overlay 返回流与纯净精华选择模式 | v1.6 | ui/shop, game_system, ui_system, spawn_system, game_phase, entities, config, core | 2026-12-04 | [PI-007_destiny_overlay_return_and_selection_mode.md](PI-007_destiny_overlay_return_and_selection_mode.md) |
| PI-008 | 符文发射器面板 Tab 被底层阶段面板遮挡的修复流程 | v1.2 | tutorial_system, ui/rune_launcher, ui_system | 2026-12-03 | [PI-008_tutorial_overlay_rune_launcher_tab_block.md](PI-008_tutorial_overlay_rune_launcher_tab_block.md) |
| PI-009 | Sprite 贴图不显示类型错误排查 SOP | v1.1 | entities, render_system, core | 2026-06-21 | [PI-009_sprite_not_rendering_sop.md](PI-009_sprite_not_rendering_sop.md) |
| PI-010 | PixiJS WebGL 渲染管线迁移流程与防坑指南 | v1.1 | render_system, particles, combat_system, spawn_system, game_phase, pixi_bridge, pixi_effect_adapter | 2026-12-03 | [PI-010_pixijs_webgl_rendering_migration.md](PI-010_pixijs_webgl_rendering_migration.md) |
| PI-011 | 敌人基座词条与常规词条相性流程 | v1.0 | wave_presets, spawn_system, config, enemy_index | 2026-06-26 | [PI-011_enemy_base_affix_compatibility.md](PI-011_enemy_base_affix_compatibility.md) |
| PI-012 | 任务收尾与 Git 工作区清洁流程 | v1.1 | AGENTS, global, git, workflow | 2026-07-01 | [PI-012_task_closeout_git_hygiene.md](PI-012_task_closeout_git_hygiene.md) |
| PI-014 | 可选运行时模块启动边界 | v1.0 | core, audio, optional runtime assets, git worktree | 2026-07-15 | [PI-014_optional_runtime_import_boot.md](PI-014_optional_runtime_import_boot.md) |
| PI-015 | 研磨飞行存档的物理重放 | v1.0 | 受控物理步、手动倾盘、飞行续档与成品对照 | 2026-12-04 | [PI-015_workshop_physics_replay.md](PI-015_workshop_physics_replay.md) |
| PI-016 | Ver 10–11 纯 2D 物理机台、复合渲染与移动端 UI 防坑指南 | v1.0 | plinko_fusion_ui, gacha_ceremony, bullet_showcase, ammo_vault, trajectory_guard, composite_ammo_visuals, pixel_theme, sw | 2026-12-07 | [PI-016_v11_physics_and_mobile_ui_gates.md](PI-016_v11_physics_and_mobile_ui_gates.md) |

### 按模块快速检索

| 模块 | 相关洞察 |
|------|---------|
| `game_phase.js` | PI-001（阶段切换双重赋値、round++ 重复执行、`fieldLootItems` 必须在 LAYER 2 内渲染）、PI-006（回合结束后必须进入 round-start resolver）、PI-007（纯净精华注入后的标准实体链路与同化倍率衰减）、PI-010（compaction 循环 instanceof 清理、粒子 _pixiSprite 同步） |
| `ui_system.js` | PI-001（multicast 颜色顺序、setDeepValue 双重调用）、PI-007（命运抉择动态数量与纯净精华注入 UI） |
| `game_system.js` | PI-001（specialSlots 初始化类型、`fieldLootItems` 渲染已从 `sys_loop` 移除）、PI-003（sys_resetGame 新属性重置）、PI-006（pendingRoundStartRewards 存档/恢复、普通命运选择已取消、sys_showRoundStartBanner 不重建 ammoQueue、局内商人调度不得阻塞横幅、`marble_pack` 直接进入研磨且不得走命运选择）、PI-007（selectionMode / pendingSelectionMode / 选择态持久化） |
| `combat_system.js` | PI-002（词条 Hook 注入位置）、PI-003（组合模式）、PI-004（性能预算） |
| `rune_config.js` | PI-002（effectId 一致性） |
| `rune_launcher.js` | PI-002（activeRunewordEffects 数据结构）、PI-008（教程覆盖层遮挡 Tab 修复） |
| `tutorial_system.js` | PI-008（教程 DOM z-index 竞争与临时隐藏方案） |
| `ui_system.js` | PI-001（multicast 颜色顺序、setDeepValue 双重调用）、PI-007（命运抗决动态数量与纯净精华注入 UI）、PI-008（ui_updateUI 重新激活底层面板遮挡 Tab） |
| `core.js` | PI-003（_subsystems 数组、组合模式）、PI-006（enemy:killed 只登记延迟奖励）、PI-007（选择态与双倍同化率运行态初始化）、PI-014（可选模块动态加载与 legacy fallback） |
| `config.js` | PI-004（CONFIG.performance 三档配置）、PI-007（混沌精华 / 纯净精华 / 同化倍率显式配置） |
| `spawn_system.js` | PI-004（EnergyOrb 聚合优化）、PI-007（预览状态与纯净精华注入面板联动）、PI-010（粒子模式 Sprite 获取条件扩展） |
| `wave_presets.js` / `spawn_system.js` | PI-011（基座专属词条随机池过滤、基座相性表、Boss 入场强化过滤） |
| `effects/particles.js` | PI-004（未接入预算的高风险特效清单）、PI-005（性能自适应影响评估）、PI-010（特效类 _pixi 钩子、draw() PixiJS 早返回、预烘焙纹理形状准确性） |
| `render_system.js` | PI-005（性能自适应影响评估）、PI-009（SpriteRenderer 异步加载与绘制）、PI-010（floatingTexts splice _pixiDestroy 清理） |
| `render/pixi_bridge.js` | PI-010（PixiJS 初始化、预烘焙纹理、粒子 Sprite 对象池、blendMode 设置） |
| `render/pixi_effect_adapter.js` | PI-010（20 种特效适配器三函数、生命周期清理模式） |
| `entities/enemy.js` | PI-009（Sprite 绘制层级、宽高比与居中逻辑） |
| `AGENTS.md` / `.cursor/rules/global.md` / `TODO.md` | PI-012（任务结束前 Git 状态闸门、未跟踪文件归属、临时产物与 stash 清理规范、多 Codex 并行 worktree 隔离） |

---

## 已废弃洞察 (Deprecated Insights)

*（暂无废弃洞察。）*

| ID | 标题 | 废弃版本 | 废弃原因 | 废弃日期 |
|----|------|---------|---------|---------|
| — | — | — | — | — |

---

## 新增洞察指南

当你需要创建新的流程洞察时，请遵循以下步骤：

1. 在本目录下创建新文件，命名格式：`PI-{编号:03d}_{slug}.md`（如 `PI-005_audio_init_flow.md`）。
2. 按照以下模板填写内容：

```markdown
---
id: "PI-{编号}"
version: "v1.0"
last_updated: "YYYY-MM-DD"
author: "{Agent ID 或 Task ID}"
related_modules: ["{模块1}", "{模块2}"]
status: "active"
---

# PI-{编号}: {流程标题}

## 流程概述

（一段话描述该流程的核心目标）

## 核心防坑指南

### 坑 1: {坑位名称}

**现象**：（描述触发该问题的操作或场景）
**根因**：（解释为什么会发生）
**正确做法**：（给出明确的操作步骤或代码示例）
**关键位置**：`{文件路径}` → `{函数名}` 约第 {N} 行

## 关键耦合点

（描述该流程与其他模块的隐性依赖关系）

## 版本变更日志

| 版本 | 日期 | 变更内容 | 作者 |
|------|------|---------|------|
| v1.0 | YYYY-MM-DD | 初始记录 | {Agent ID} |
```

3. 在本文件的"活跃洞察"表格中添加一行注册记录，并更新"按模块快速检索"表。
4. 将新增洞察的创建包含在当前任务的 Git Commit 中。

### 版本号管理规则

| 场景 | 操作 |
|------|------|
| 新增洞察 | 从 `v1.0` 开始 |
| 小幅修正（修正错误、补充细节） | 次版本号 +1（如 `v1.0 → v1.1`） |
| 重大更新（流程因重构发生根本变化） | 主版本号 +1（如 `v1.1 → v2.0`），并在 Changelog 中说明原因 |
| 废弃洞察 | 将 `status` 改为 `deprecated`，文档顶部添加废弃警告，并迁移到本文件的废弃区 |


导航返回补记：PI-007新增显式保存回首页的抽屉命中与首发身份反例，适用于暂停保存和临时图鉴回程。
