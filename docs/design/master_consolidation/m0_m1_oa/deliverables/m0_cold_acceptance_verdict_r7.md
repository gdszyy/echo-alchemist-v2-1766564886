VERDICT: FAIL

R6 的两个阻断项已转绿。两个实例都先拾取时，无论匿名侧还是具名侧先刻录，另一侧重试均入账 `0`，银行保持 `15`。六条指定门禁也全部退出 `0`。

**R7 仍有一个阻断项：另一实例已刻录旧余额后，当前实例虽然读到了新收据，却仍用旧口袋计算 40 上限，导致合法的新地标奖励永久少入袋 5。**

### 阻断复现

`node --input-type=module -` 内存探针使用同一局的两个实例。两只已击杀的 Boss 共贡献 30 晶萃。实例 B 已进入 `boss_glacies@22,13` 的战斗，实例 A 此时在完好中继刻录这 30。B 的中继报价已确认旧余额可用量为 `0`，随后击杀 Glacies，本应完整获得新的 15。

| 同一 Boss、同一奖励，仅改变读档时点 | 新奖励入袋 | 当刻口袋 / 报价 | 下一回合存档再读 | 退出码 |
|---|---:|---:|---:|---:|
| B 已打开，A 在 B 击杀前刻录 | **10** | **40 / 10** | **10 / 10** | **`1`** |
| 对照：A 刻录后 B 才读档 | 15 | 15 / 15 | 15 / 15 | `0` |

失败探针原始输出：

```text
R7_CAP {"mode":"already_open","bank":30,"cacheBefore":30,"paidRemaining":0,"encounter":"boss_glacies@22,13","newAdmitted":10,"immediate":[40,10],"after":[10,10],"expected":[15,15]}
```

发奖时重读了账户，但没有先把已提交的扣款反映到本地口袋，因而仍按旧余额 `30` 计算，只给新奖励留下 `10` 的空间。**返工要求是先用最新收据核对口袋，再计算本次拾取的可入袋量**，同时保留本轮已经通过的双向防重。[账户读取](D:/_project/echo-alchemist-v2-1766564886/src/campaign/campaign_meta_economy.js:128) · [口袋取值](D:/_project/echo-alchemist-v2-1766564886/src/campaign/campaign_meta_economy.js:138) · [上限计算](D:/_project/echo-alchemist-v2-1766564886/src/campaign/campaign_meta_economy.js:144)

另测一次持久账户读取异常，旧缓存使口袋 / 报价短暂变为 `15 / 0`，而非 `0 / 0`，断言退出 `1`。刻录重试后恢复 `0 / 0`，新增入账 `0`、银行仍为 `15`。这项与上面存读后仍少 5 的阻断不同，**未观察到重复入账**。[读取异常回退](D:/_project/echo-alchemist-v2-1766564886/src/campaign/campaign_meta_economy.js:131)

### R7 指定复验对账

| 独立内存探针 | 实测结果 | 退出码 |
|---|---|---:|
| `RESTORE_OLD_EARNED` | 具名刻录后再读旧匿名余额档，口袋 / 报价 `0 / 0`，银行 `15` | `0` |
| `ALREADY_OPEN_RUN` | 已打开实例在击杀时读到另一实例的新收据，`0 / 0`，银行 `15` | `0` |
| 两实例均已拾取，分别让具名侧、匿名侧先刻录 | 两种顺序下，另一侧首次提交及再次重试均入账 `0`，最终 `0 / 0`，银行 `15` | 各 `0` |
| 纯 v2 满袋暂停档改线领新 15 | 再暂停读回为 `15 / 15`；同档重放原作废奖励为 `0 / 0` | `0` |
| 纯 R5 同地标换号 / 不同地标同号 | `boss_ignis@45,23` 换号后 `0 / 0`；`boss_glacies@22,13` 复用编号仍得 `15 / 15` | `0` |

WP‑2 夹具仍分别断言“匿名账本遇到未登记具名拾取为 `0 / 0`”和“纯具名账本遇到不同来源为 `30 / 30`”；真实载体校验仍在刻录入口执行。[WP‑2 夹具](D:/_project/echo-alchemist-v2-1766564886/tests/validate_campaign_wp2_economy.mjs:381) · [载体校验](D:/_project/echo-alchemist-v2-1766564886/src/campaign/campaign_meta_economy.js:289)

| 指定门禁 | 退出码 | 指定门禁 | 退出码 |
|---|---:|---|---:|
| `validate_campaign_wp2_economy.mjs` | `0` | `validate_campaign_wp3_march_friction.mjs` | `0` |
| `validate_campaign_wp5a_runtime.mjs` | `0` | `validate_campaign_wp5c_ui_controllers.mjs` | `0` |
| `validate_campaign_wp5b_live_scaling.mjs` | `0` | `validate_v154_skill_synergy_t0_parity.mjs` | `0`（97/97） |

**只读红线**：本轮未修改文件，未访问 `D:\aibet`，未执行 commit、stash、push 或删除。复验前后 Git 状态一致，HEAD 为 `6e967b7`，暂存区和 stash 均为空。基线所列 `2,337` 条 `scratch/` 路径缺失 `0` 条。