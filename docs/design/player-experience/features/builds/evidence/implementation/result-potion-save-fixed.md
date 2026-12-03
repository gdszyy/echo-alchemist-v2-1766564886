# 炼金台药剂与技能装配存档

## 修复

旧待瞄档成功装配后关闭了全量存档窗口，药剂投料、形态、封装及返还调用的仍是全量保存入口。真实桌面和触屏负腿都观察到旧档恢复后，封装和耗料记录一起消失。独立技能编辑也使用相同入口。

- 合法待瞄时，药剂动作先取操作前的基座和仓库、草稿、封装结果、历史和局内碎片余额，确认与同一份未耗弹检查点相符后，只提交本次药剂和仓库字段。草稿和每一次扣料同时持久，封装保留已知药剂、法术树、装药和历史。放弃与失败返还一起提交余额、历史和草稿清空，刷新后同一笔不可再领。
- 失败写入恢复草稿、药剂、材料、选择、历史和局内碎片。中断接续等动作仅在成功封装或返还后重试。草稿的恢复提示、展示状态和补齐的描述字段不参与指纹。旧草稿缺少待投入数组时沿用已有兼容规则。
- 独立技能装配沿用同一个待瞄检查点入口，并核对操作前的装备列表。装备与衍生技能字段更新后可刷新恢复。敌阵、弹药、伤害、回合回滚和检查点时间戳保持原样。
- 按追加的图鉴规格，已发现卡使用独立纵排，基础和实际效果各占整行，等级按钮整体折行。未发现卡沿用原分支。

## 实际验证

| 检查 | 结果 |
| --- | --- |
| node tests/validate_rune_loadout_persistence.mjs | 69 通过，0 失败 |
| 同一测试在 txn-negative-mirror 的修复前实现 | 56 通过，13 失败，退出 1 |
| node tests/validate_launcher_settlement_ux.mjs | 77/77 |
| node tests/validate_potion_c6_nesting_ui.mjs | 29/29 |
| node tests/validate_potion_spell_content.mjs | 22/22 |
| node tests/validate_run_lifecycle.mjs | 113/113 |
| node --test tests/validate_rune_arrangement.mjs | 11/11 |
| node --check src/game_system.js 及 src/ui/rune_launcher.js | 均退出 0 |
| git diff --check 限定本片段 7 个源码、规范与测试文件 | 退出 0 |

保存测试直接调用真正的保存、载荷验证及重载实现。覆盖两种设备的待瞄入炉一枚后恢复并继续封装、继续投料形成稳定节点、形态选择、放弃退款、失败退款、拒绝写入后的回滚和技能卸下、重装两次恢复。修复前 13 条失败中包含每一类功能缺口。测试还比较了原敌阵、弹药和检查点时间戳。浏览器实际触控和图鉴前景验收由独立取证执行者承担。

## 工作区

本片段在 codex/REQ-20261203-feature-builds 写入 src/game_system.js、src/ui/rune_launcher.js、index.html、.cursor/rules/ui_system.md、tests/validate_rune_loadout_persistence.mjs、tests/validate_potion_c6_nesting_ui.mjs、tests/validate_launcher_settlement_ux.mjs。原有并行的战斗、排布、设计、工作卡和索引产物仍在集成树中。本片段未启动服务、提交、推送、生成索引或创建 stash。主控按最终源码重生成 game_system 与 rune_launcher 的索引。
