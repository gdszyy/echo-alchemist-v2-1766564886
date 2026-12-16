VERDICT: PASS

R8 的两个阻断项均已关闭。账户不可读时，新 Boss 奖励不入袋，也不登记拾取。恢复读取后，已刻录的 30 不能再次入账，未刻录的 30 则完整恢复且只能入账一次。10 次独立内存探针和 6 条门禁的原始退出码全部为 `0`，本轮未复现重复入账。

### R9 独立复验

以下数对均为「口袋 / 中继报价」。各组探针均通过 `node --input-type=module -` 运行，未写入磁盘。

| 探针 | 异常当刻 | 恢复读取并报价后 | 实际刻录结果 | 退出码 |
|---|---|---|---|---:|
| `STORED_EMPTY`，账户键存在且值为 `''`，击杀 `boss_ignis@45,23` | `0 / 0`，未登记拾取 | `0 / 0` | 重试入账 0，银行保持 15 | `0` |
| `PAID_CACHE_READ_FAILURE`，缓存 30 已由另一实例刻录，击杀 `boss_glacies@22,13` | `getItem` 抛错、返回截断 JSON `{` 两例均为 `0 / 0`，未登记新拾取 | 两例均为 `0 / 0` | 两次重试均入账 0，银行保持 30 | `0`、`0` |
| 合法余额对照，同一存档的 30 无人刻录 | 两种故障下均为 `0 / 0`，原有 30 的拾取记录保留 | 两例均自动恢复为 `30 / 30` | 首次入账 30，重试入账 0，银行最终为 30 | `0`、`0` |

**回归抽核全部通过。** `R7_CAP` 的新地标奖励实际入袋 15，当刻及下一回合重载后均为 `15 / 15`，银行保持 30。`RESTORE_OLD_EARNED`、`ALREADY_OPEN_RUN` 均为 `0 / 0`，银行保持 15。纯 v2 改线新领 15 后重载为 `15 / 15`，重放原奖励为 `0 / 0`。纯 R5 绕行同一地标，即使实体换为 `boss_26` 仍为 `0 / 0`；另一地标即使复用 `boss_11` 仍为 `15 / 15`。

### 六条门禁

| 实跑命令 | 原始退出码 |
|---|---:|
| `node tests/validate_campaign_wp2_economy.mjs` | `0` |
| `node tests/validate_campaign_wp5a_runtime.mjs` | `0` |
| `node tests/validate_campaign_wp5b_live_scaling.mjs` | `0` |
| `node tests/validate_campaign_wp3_march_friction.mjs` | `0` |
| `node tests/validate_campaign_wp5c_ui_controllers.mjs` | `0` |
| `node tests/validate_v154_skill_synergy_t0_parity.mjs` | `0` |

**只读红线。** 复验前后 Git 状态一致，原有未提交改动保留，HEAD 均为 `6e967b7`，stash 列表均为空。`scratch/` 基线中的 2,337 条路径无缺失。本轮未修改文件，未执行 commit、stash 或 push，未访问 `D:\aibet`。