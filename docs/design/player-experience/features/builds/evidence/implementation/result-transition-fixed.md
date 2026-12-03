# 药剂草稿与开战转换

独立 PC 浏览器负腿已复现研磨装填阻塞。原流程先清台面、替换弹药并隐藏控件，再由战斗入口询问药剂中断。此时仍处于研磨阶段，台面已清但已有弹药，正常存档守卫拒绝返还写入。用户取消也会落在已经被清空的台面。

研磨直达战斗现在先在已结算台面上处理药剂确认与持久返还，成功后才改弹药和控件。取消或写入失败保留原台面、原弹药和草稿。原有延迟机制在草稿解决后重试同一台面，避免重复启动。换弹分支继续使用现有选择流程，由最终开战确认处理草稿。

混沌实际浏览器按钮原本会在动画回调前解除锁，两条负腿未复现阻塞。本批的混沌补丁只将确认移到随机结果和动画副作用之前，并防止已有延迟动作或进行中的动画重复执行。直接调用入口并持有动画回调的机检能观测旧时序差异。两处修复都沿用现有存档守卫。

## 交付

- builds/interface-patches/workshop-potion-transition.patch，研磨交界独立补丁。
- builds/controls-fix/chaos-potion-transition.patch，仅调整游戏系统的混沌转换。
- builds/controls-fix/transition-tests.patch，相对于 02adb29 中 69 项保存测试的增量。
- builds/controls-fix/transition-candidate/verified-02adb29，来自已恢复的 02adb29 快照，在私有副本实贴前两份补丁并执行增量测试。缺省静态资源可从只读基线补齐。
- builds/controls-fix/transition-candidate/negative-02adb29，只对前两份补丁逆向应用后的故障对照。

## 验证

| 命令 | 结果 |
| --- | --- |
| git apply --check，依次核验研磨和混沌补丁 | 两份均通过，并实际应用 |
| node tests/validate_rune_loadout_persistence.mjs | 77 项通过，新增 8 项 |
| 同一测试在 02adb29 负对照 | 70 项通过，7 项在目标判据失败，退出 1 |
| node tests/validate_workshop_flow.mjs | 75 项通过 |
| node tests/validate_run_lifecycle.mjs | 113/113 |
| node tests/validate_launcher_settlement_ux.mjs | 77/77 |
| node --check src/game_system.js 与 src/ui/workshop_hud.js | 均退出 0 |
| 独立补丁生成仓 git diff --check | 退出 0 |

正反例通过真实游戏保存和炼成退款函数，在进入战斗的调用边界检查保存内容。用例覆盖首次确认、取消与重试、存储拒绝、原换弹分支，以及混沌取消和动画只能执行一次。实际浏览器由独立执行者复验。

原独立工作树在读取后从磁盘消失，原因未证。过渡补丁落在私有目录，最终验证以主控恢复的 Git 快照 02adb29 为证据；早期按补丁历史复原的备用件未作为最终基线。共享 checkout 正有其他模块的合并，本片段未改共享运行源码、未提交、未推送、未生成索引或启动服务。主控负责最终合并与自动索引。
