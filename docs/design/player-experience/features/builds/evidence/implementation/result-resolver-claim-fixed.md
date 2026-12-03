# 回合开始的研磨包延期认领

真实回合解析器回归证明 v2 存在两条连带行为。混沌契约待处理包取消药剂中断后，研磨返回 false，解析器再落到通用横幅并第二次询问同一草稿。原延期回调直接打开包，跳过解析器的本回合完成标记。同步进入战斗时若还持有 round_start 标志，战斗入口可能仍把已装弹的状态写成 round_start，刷新后可消费后续包。

v3 仅在此边界区分 potion-deferred。解析器保留 round_start 安全点并结束当前调用，通用横幅不会接管。成功封装或退款后重新进入原解析器。混沌契约包实际确认并提交后清除 round_start 标志，再由真实战斗入口写 combat_idle。解析器成功返回才记录本回合终点。危险状态存档守卫维持原样。

## 执行结果

| 验证 | 结果 |
| --- | --- |
| 最初保留的 89 项真实 resolver 回归，v2 / v3 | 86/89 / 89/89 |
| 新增真实战斗存档和两次重载后的最终 93 项，v2 / v3 | 88/93 / 93/93 |
| 研磨和回合生命周期 | 75/75 与 113/113 |
| 炼金台面板 | 77/77 |
| 两个来源文件语法检查与补丁仓 git diff --check | 退出 0 |
| 02adb29 上四份累积补丁依序检查实贴；v2 → v3 增量检查实贴 | 应用后的四个目标文件与已验候选一致，忽略 LF 与 CRLF 差异 |

真实链核对一次取消只有一次提示、取消保留两包和草稿、现有存档仍能支付退款、手工弃稿只编译首包、同回合再入不会开启次包、真实战斗入口产出 combat_idle。通过原存档加载机制连续恢复两次，退款、弹药和第二包保持一致。

GPU 实机取证的 8 条路径和双包路径结束后，已在同一运行 overlay 应用调用写法兼容补丁，恢复原 typeof 检查和普通调用。v2 的阶段静态套件为 175/175，GPU 取证源码为 174/175，原因是原静态正则匹配普通调用。最终阶段静态套件 175/175，真实保存 93/93，生命周期 113/113，git diff --check 退出 0。阶段套件通过带只读静态资源的镜像运行，测试脚本和它读取的运行输入共 31 份，与最终 overlay 逐字节相同。保存和生命周期直接在最终 overlay 运行。原始 stdout、stderr 和清单位于 builds/final-checks/post-gpu-phase-contract/。

GPU 取证时的 game_system.js 为 258879 字节，SHA-256 为 b2232c4fc666cd4ed37aed838be79ca84f99ccc4bdff77bc0308e99d7375f176。其后最终 game_system.js 为 258958 字节，SHA-256 为 cd2826816af4aacf457fa34d876d4836f38cfcbfc8a599f8af6a6143831caa62。GPU 结果沿用取证时的源码；最后一次改动仅由补丁比对和 Node 测试验证。

## 补丁

- builds/interface-patches/workshop-potion-transition-v3.patch，相对 02adb29 的研磨源码累积补丁。
- builds/controls-fix/chaos-potion-transition-v3.patch，相对 02adb29 的游戏系统累积补丁。
- builds/controls-fix/transition-tests-v3.patch 与 transition-spec-v3.patch，测试和返回契约。
- builds/interface-patches/workshop-potion-transition-v2-to-v3.patch，覆盖四个路径的 v2 至 v3 增量。
- builds/controls-fix/transition-phase-contract-v3.patch，GPU 取证结束后已接入的调用写法兼容补丁。
- 运行验证根为 builds/recovery/overlay。v2 原补丁和失败读数仍保留。

本片段只写私有 overlay 和交付补丁，未修改共享运行源码、提交、推送、启动服务器或运行浏览器。浏览器与 GPU 证据由独立执行者负责。
