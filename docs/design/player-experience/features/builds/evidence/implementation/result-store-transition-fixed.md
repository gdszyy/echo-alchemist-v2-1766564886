# 研磨台存好并继续的药剂确认

「存好并继续」绑定到 workshop_deferAndContinue()。旧实现先把原料包放回队列、清台、改弹药并隐藏研磨面板，再由横幅或战斗入口确认药剂中断。取消时台面已变，接受时正常守卫也无法把此时的退款写入旧检查点。同模块中混沌契约直达战斗的 workshop_startPack() 同样会先把原料包从队列移除。

研磨台直达战斗的装填、存好并继续、混沌契约原料包共用前置确认。明确确认且保存成功后才转移包和弹药。取消或存档失败时保留原场景、原料、弹药及草稿。后续主动解决草稿可重试同一操作一次。重入会检查包队列或台面仍属于原动作。中间换弹仍留到其最终开战按钮确认。普通进入研磨、调整瞄准、推出、结算和关闭控件等入口不触发开战转换。

## 补丁

- builds/interface-patches/workshop-potion-transition-v2.patch 是相对 02adb29 的完整研磨侧补丁，替代前一版 workshop 补丁。
- builds/interface-patches/workshop-potion-store-followup.patch 只相对已应用前一版 workshop 补丁的基线。
- builds/controls-fix/transition-tests-v2.patch 相对 02adb29 的原始 69 项测试，包括两阶段共 16 项真实保存回归。
- builds/recovery/overlay 已接入新研磨台源码和 85 项测试。前一版研磨、混沌与测试补丁保留。混沌全局入口和共享源码在本轮未改动。

## 验证

| 执行与读数 | 结果 |
| --- | --- |
| 02adb29 上 git apply --check 和实贴研磨 v2 与测试 v2 | 均退出 0，应用结果与已验候选一致 |
| node tests/validate_rune_loadout_persistence.mjs | 85/85 |
| 撤掉本轮改动，沿用上轮 77 项通过的工作台实现 | 77 通过，新增 8 项全部在目标判据失败，退出 1 |
| node tests/validate_workshop_flow.mjs | 75/75 |
| node tests/validate_run_lifecycle.mjs | 113/113 |
| node tests/validate_launcher_settlement_ux.mjs | 77/77 |
| node --check src/ui/workshop_hud.js 与补丁仓 git diff --check | 均退出 0 |

新增测试调用真实的局内保存、炼成退款、原料包和研磨台转换逻辑，并执行真实回合横幅回调。覆盖首次确认、取消后主动弃稿的延迟重放、原料包只入队一次、退款落盘失败和混沌契约保留其他原料包。独立浏览器取证遵循项目当前 GPU 要求。本片段只执行 Node 与代码检查，未启动浏览器或服务。

改动仅限恢复 overlay 和可复现补丁，各阶段文件可单独核对。本轮未在共享 checkout 写源码、提交、推送或生成索引。
