# 商店线独立验收

## 结果

**商店线通过。跨战报显示不通过。** 目标版本为完整商店 worktree 的 290bb04 加 commerce.patch、phase-order.patch、starter-recovery.patch。三项后补都包含在本次复验中。判据按 criteria.md，最终接口纳入碎片与元素同一次账号写入。

| 范围与层级 | 判定 | 本人复验所得 |
|---|---|---|
| 永久权益和仅下一局权益（L-需求） | 通过 | 真实购买、刷新、开局、续局、再开一局可观察到对应库存、等级、敌阵或钉子。失败的账户写入保留原账户和运行时权益。 |
| 应急包、收费符文与三珠包（L-需求、L-机制） | 通过 | R3 实际领取 12 碎片、2 盾、+1 基础伤害。非安全点写日志失败保留原值；成功后刷新两次，子弹基伤 10 在 R3、R4、R5 读作 11、11、10。收费符文失败保留原货架和余额，成功只扣一次，连续两次冷刷新保留同一枚。只有实时碎片够时不扣款。三珠的 18 碎片、包身份和三枚顺序在安全/非安全恢复后保留，战斗购买先返回战场；原奖励替换和顺序的机制断言也通过。 |
| 雷光充能（L-需求、L-机制） | 通过 | 雷光三档实际卡片标价和扣款为 2、3、6 闪电，满级再买余额不动。真实 Enemy 受击与击杀的额外收益、全盾、空射、等待、同回合连发、旧等级、写盘失败与恢复走专项。独立 Chrome 补了满 3 SP 且充能条已满的真实 HP 命中，最多仍 3 SP，条为 1/0，存下当轮已领取。 |
| 旧账号、终局事务与收据（L-需求、L-机制） | 通过 | 旧活动局有两枚同名符文，账号另外有 2 闪电；商店扣完账号的 2，继续旧局仍持两枚，两枚只在终局到账。无活动局的旧库存冷启迁移一次。融合、投药分别调用真实生产函数后不再到账。同一 uid 的背包/基座镜像去重，不同 uid 同名各 1，等级不放大。首领补偿先进入背包由真实终局路径测试覆盖。 |
| 终局写盘失败、重试和战报只读性（L-需求） | 事务通过 | 有 17 局内碎片、账户 4，失败时原余额和 17 碎片、安全点均保留；恢复后一次账户写入同时计入 5 份碎片、2 火、1 冰。重复终局返回相同收据；恢复旧安全点失败，已入账金额不变。重复打开战报不写账户。 |
| 失败战报实际展示（L-需求） | **不通过** | 账号写盘失败时，gameover 阶段、报告回调均已到达且容器可见。真实页面显示「30% 可带出」「+0」「已结算 · 局外符文碎片（跨局保留）」「结算后持有 4」。快照的 elementRuneSettlement 此时为 null，玩家无法从该显示区分待结算和成功结算 0。 |

交接战报作者：以快照收据驱动成功态。空收据显示「尚未到账」，保留既有恢复入口；成功收据取其 fragmentsCredited、fragmentBalanceAfter、credited；合法零收入由真实的 total=0 收据表示。由整局集成者复跑“失败→待到账”“成功但金额为 0”“失败后成功→入账 5”三条真实战报，再放行展示。此判定没有授权修改产品。

## 证据

在 C:/Users/Administrator/.codex/worktrees/feature-commerce/echo-alchemist-v2-1766564886 的最终源码执行。以下 PowerShell 命令中 $root 是上述 worktree，$commerce 是本报告的上级 evidence 目录。浏览器运行采用 390×844 headless Chrome，通过 Playwright 在本地拦截读取完整 worktree 文件，未启动服务器。

```powershell
python -B -u "$commerce/browser/commerce_browser.py" --root "$root" --out "$commerce/review/final-native"
python -B -u "$commerce/review/browser_probes.py" --root "$root" --out "$commerce/review/final-probes"
node "$root/tests/validate_commerce_charge.mjs"
node "$root/tests/validate_workshop_flow.mjs"
node "$root/tests/validate_phase_contracts.mjs"
git -C "$root" diff --check
```

- 完整 JSON 分别在 final-native/commerce-browser.json 与 final-probes/checks.json。独立汇总各前台 case 的真实 assertions：meta-permanent-temporary 15、r3-starter-boost 9、r3-starter-unsafe-recovery 8、paid-rune-unsafe-recovery 8、paid-pack-unsafe-recovery 16、paid-pack-safe-recovery 9、rune-account-cold-start 6、rune-account-resume 8。8 个场景、79 条断言均通过；0 个未命中场景，0 个空场景。
- 验收者独立浏览器列表 final-probes/checks.json 共 39 条，38 通过。唯一失败为 failed terminal does not display an already-settled fragment label。该脚本以非零退出。final-probes/terminal-failure-status.json 记录 gameover、reportRan=true、visible=block；terminal-failure-ui.txt 第 28、29 行保留实际可见文案。二组来源交叉检查表明，作者范围内所有前台场景通过时仍会漏掉终局写失败后的显示。
- 机制输出 final-frozen-charge.log、final-flow.log、final-phase.log。专项通过；工坊 75 项通过；完整阶段合同 175/175。独立运行 git diff --check 返回 0。Node 工坊夹具输出无 DOM 资源加载回退警告，浏览器证据使用完整资产树。
- 红灯反证：曾在旧候选用相同失败注入观察到 17 局内碎片被清零、重试少到账 5（preflight-terminal/checks.json），以及 R3 领取后刷新丢失（managed-independent/checks.json）。相同场景在最终版本均转绿。旧 browser 入口遇未知 --case 曾 0/0 退出 0；本次用 browser-native 的可选名单脚本，未知用例自反证被 argparse 拒绝并非零退出。
- 源码落点：src/ui/run_shop.js:611、src/game_system.js:3767、src/workshop_flow.js:316 接收局内交易；src/combat_system.js:4010、5688 和 src/game_system.js:3740 负责有效射击与持久充能；src/game_system.js:1131、1151 分别迁移和终局结算；src/ui/game_over.js:68、98 接收并附上收据。展示失败锚点为 src/ui/game_over.js:478 的固定成功标题。

## 未声称

本次交付只判断本地完整候选。评审未写被审代码、测试、索引或 TODO，材料全部在 commerce/review。工作树中产品、规范与需求卡由执行者或主管持有。未启动长期服务、未提交、推送或发布。

## 未验证

真人手感、自然掉率、线上部署未测。战报作者后续集成成功收据、零收据与失败收据的最终界面尚待集成方验收。测试人为准备了余额、回合和受击条件，输入准备与真实点击、生产代码结算、刷新和持久存储的取证范围见原始记录。
