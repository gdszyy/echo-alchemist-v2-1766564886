VERDICT: FAIL

R5 的两个阻断项 A、B 均已转绿，六条指定门禁全部退出 `0`。**R6 仍有两条路径会把同一只 Boss 已刻录的 15 晶萃重新计入口袋和完好中继报价。** 两条探针都停在报价断言，银行保持 `15`，没有执行第二次刻录。

### 剩余阻断项

| 阻断项 | 复现条件 | 原始关键输出 | 退出码 |
|---|---|---|---:|
| **先写具名收据，再读旧匿名余额** | 同一局保留 R3 第 4 回合的活体档，以及第 5 回合已拾取、未刻录的匿名 15 余额档。新版先从活体档击杀 `boss_ignis@45,23` 并刻录 15，再读第 5 回合余额档。**无需再次击杀**，旧余额就重新可报价。 | `RESTORE_OLD_EARNED` · `slotSpent=0, loadedSpent=15, receiptSpent=15, actual=[15,15], expected=[0,0], bank=15` | **`1`** |
| **已打开的运行实例未看到新扣款** | 两个内存运行实例共用同一账户存储。先打开第 4 回合活体档，另一实例随后为 R3 匿名拾取刻录 15。回到先前已打开的实例击杀同一实体。报价已读到新收据，但仍允许报出 15。 | `ALREADY_OPEN_RUN` · `heldSlotSpent=0, receiptSpent=15, quoteReadsCommittedReceipt=true, actual=[15,15], expected=[0,0], bank=15` | **`1`** |

第一项中，读档已把扣款游标推进到 `15`，但旧匿名拾取与新具名收据的键不同，代码把未匹配的拾取原样保留。相同读档顺序换成**两边都是具名拾取**，独立对照得到 `0 / 0`，退出 `0`。第二项中，发奖检查读取实例缓存的 `campaignMeta`；报价虽重读了账户，却未扣除已经进入口袋的这笔重复奖励。[读档对账](D:/_project/echo-alchemist-v2-1766564886/src/campaign/campaign_meta_economy.js:169) · [发奖时读取收据](D:/_project/echo-alchemist-v2-1766564886/src/campaign/campaign_meta_economy.js:115) · [报价入口](D:/_project/echo-alchemist-v2-1766564886/src/campaign/campaign_meta_economy.js:229)

**返工要求**：让旧匿名余额和新具名扣款在两种读取顺序下都能防重，并让已打开的实例在发奖、报价时一致地使用已提交的扣款结果。上述两条须回归为 `0 / 0`，同时保住下表中合法新拾取的 `15 / 15`。

### R6 指定复验对账

各探针均通过 `node --input-type=module -` 独立运行。数值为**口袋 / 完好中继报价**。

| 探针 | 实测 | 退出码 |
|---|---|---:|
| A．R3 匿名拾取 15，新版首次刻录，再读第 4 回合活体档击杀 | `0 / 0`；收据版本 `2`，已扣 `15`，`locked=false` | `0` |
| B．R3 已刻录，游标对齐，延至第 5 回合击杀 | `0 / 0`；`slotSpent=15`、`receiptSpent=15`、`locked=false` | `0` |
| 纯 v2 满袋暂停档改领新 15；同档重放已作废的 30 | 新拾取暂停读回为 `15 / 15`；作废拾取为 `0 / 0` | `0` |
| 纯 R5 绕行同一地标，`boss_11` 换为 `boss_26` | `boss_ignis@45,23` 为 `0 / 0` | `0` |
| 纯 R5 改走不同地标，即使复用 `boss_11` | `boss_glacies@22,13` 为 `15 / 15` | `0` |
| 缺少遭遇身份的载荷 `{}` | `0 / 0` | `0` |

| 指定门禁 | 退出码 | 指定门禁 | 退出码 |
|---|---:|---|---:|
| `validate_campaign_wp2_economy.mjs` | `0` | `validate_campaign_wp3_march_friction.mjs` | `0` |
| `validate_campaign_wp5a_runtime.mjs` | `0` | `validate_campaign_wp5c_ui_controllers.mjs` | `0` |
| `validate_campaign_wp5b_live_scaling.mjs` | `0` | `validate_v154_skill_synergy_t0_parity.mjs` | `0`（97/97） |

**只读红线**：本轮未修改文件，未访问 `D:\aibet`，未执行 commit、stash、push 或删除。复验前后 Git 状态一致，HEAD 保持 `6e967b7`，暂存区和 stash 均为空；基线所列 `2,337` 条 `scratch/` 路径缺失 `0` 条。