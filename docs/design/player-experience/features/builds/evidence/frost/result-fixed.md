# 冰霜新星击杀结算修复和定向验证

在 `codex/REQ-20261203-feature-builds` 工作树修复。弹丸和冰霜新星在各自确认击杀后调用同一死亡结算，正常计入击杀、生成符合条件的奖励，并在击杀首领时触发余波和下次首领排程。

- `src/combat_system.js:4543` 将常规击杀交给 `:4632` 的共享方法。原死亡块去掉缩进、章节标记和局部变量重命名后逐行一致。冰霜新星在 `:5256` 调同一方法一次，之前直接发积分的调用已移除。
- 新星继续独立处理温度、直接伤害、伤害统计和链式触发。保留新星的空射击 ID 和原弹丸射击 ID。殒命爆裂仍执行现有遗物逻辑，遗物爆炸直接杀伤的既有其他目标路径仍沿用其原逻辑。
- 同步 `.cursor/rules/combat.md` 和 `src/combat/combat.md`。自动函数索引等待父任务统一生成。此补丁不包含 TODO、UI 或流程洞察修改。

## 实际验证

| 对照 | 弹丸 | 五弹跳新星 |
|---|---|---|
| 带符文与预标遗物普通敌人 | 死亡，击杀和嗜血各 +1，符文与待结算遗物各 1，120 分和 1 碎片 | 相同 |
| R5 伊格尼斯 | 死亡，击杀和嗜血各 +1，符文 3、击败记录 1、余波 3 回合，120 分和 8 碎片。R12 可生成下一首领 | 相同 |

- 末敌在新星中死亡，实际继续递归一层。总计一次击杀、一次死亡呈现入口、一次掉落和一次清场，实际销毁了在途弹丸。递归未重新记录死亡目标的伤害。
- 装备殒命爆裂时，新星杀首个敌人，殒命爆裂先削减相邻敌人血量，新星再杀相邻敌人。每个敌人的死亡事件、死亡呈现入口、符文、碎片和预标遗物各一次。两个殒命爆裂响应，随后链式新星处理时活跃敌人已清空，仍总共一次清场。
- 终端验证执行了 `node --check src/combat_system.js`、`node --check tests/validate_frost_nova_kill_settlement.mjs` 和 `git diff --check -- src/combat_system.js src/combat/combat.md .cursor/rules/combat.md`。新增测试 6 组全过。
- 既有测试 `validate_enemy_spawn_runtime.mjs` 1101/1101，`validate_potion_spell_tree_combat.mjs` 26/26，`validate_launcher_settlement_ux.mjs` 61/61，`validate_combat_magazine.mjs` 和 `validate_approved_shield_contacts.mjs` 均退出 0。
- 可在修复工作树根运行 `node tests/validate_frost_nova_kill_settlement.mjs <JSON输出路径>`。对照数据在 [raw-fixed.json](raw-fixed.json)，修复前基线在 [raw.json](raw.json)。

## 性能与交付状态

新星真实击杀会触发已有的死亡呈现和遗物特效。高、中、低档继续按 `CONFIG.performance` 的对应粒子、冲击波、死亡波及遗物演出预算处理。Node 定向测试使用低档和呈现桩，可确认呈现入口触发次数。浏览器画面、三档帧率与整局自然可达性未测。

修复和验证均在本地工作树，未提交、未推送，未启动 dev server。交付范围是两份战斗规范、战斗模块和一个新增测试。工作树还存在并行的 UI 和符文改动，另有任务归属。父任务负责集成、自动索引生成和独立验收。
