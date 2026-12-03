# 炼金台符文存档修正

手机实测显示，配置已触发「专注射击」，本局存档仍记录空盘和原仓库。桌面也使用同一保存守卫。开战生成检查点后和从该检查点恢复时，普通战斗全量保存标志都会关闭。面板暂停只控制输入与推进，未为配置提供独立的保存路径。旧测试替换了保存函数，所以没有发现该问题。

## 修改

- src/game_system.js 为装配操作增加现有检查点写入路径。共用既有危险状态检查，只接受同局绑定、同一回合、当前待瞄、弹药与原检查点一致、盘和仓库与装配前一致的状态。手机暂停时核对面板与其独占租约。桌面可在未暂停时装配。
- 此路径只替换基座、仓库、词条和对应技能字段，原检查点的敌阵、弹药、时间戳及其他字段保持原样。飞行、敌行动、回合错位、租约冲突、新取得或已消耗材料及已消耗弹药时，现有回滚边界继续生效。
- src/ui/rune_launcher.js 为装配传入操作前状态。合成与重铸须在局内保存成功后才完成流程。写入被拒绝或抛错时恢复原库存和选择，合成不会给局外碎片。消耗成功写档后再发奖励，确保从已保存状态重试无法再次消费原材料。局内和局外仍是两个独立的存储写入，奖励自身发生独立存储故障时没有跨存储原子性保证。
- .cursor/rules/ui_system.md 同步面板保存和消费规则。tests/validate_rune_loadout_persistence.mjs 补充真实存档回归。

## 验证

- node tests/validate_rune_loadout_persistence.mjs。45 项通过，包含真实游戏保存逻辑、检查点验证、桌面与触屏租约、六类拒绝路径、重复合成、存储写入抛错。局外货币使用实际奖励方法，存储由可注入故障的内存实现提供。
- 对修复前的独立镜像运行同一份测试，退出 1。12 项明确失败，覆盖待瞄配置丢失、拒绝保存后仍消费并给奖、合成恢复后可再次发奖及写入故障未回滚。
- node tests/validate_run_lifecycle.mjs。113/113。
- node --test tests/validate_rune_arrangement.mjs。11/11。
- node tests/validate_launcher_settlement_ux.mjs。61/61。
- node --check src/game_system.js 与 node --check src/ui/rune_launcher.js。均退出 0。
- git diff --check -- src/game_system.js src/ui/rune_launcher.js .cursor/rules/ui_system.md tests/validate_rune_loadout_persistence.mjs。退出 0。

候选已接入 codex/REQ-20261203-feature-builds 独立工作树。该片段写入限制在上述四个路径及本报告。其他受控演进来自战斗、上一阶段排布和主控文档；没有创建提交、推送、stash 或启动预览服务。集成方更新两份自动索引，浏览器执行者复验加装、拆除和一键排布的刷新恢复。
