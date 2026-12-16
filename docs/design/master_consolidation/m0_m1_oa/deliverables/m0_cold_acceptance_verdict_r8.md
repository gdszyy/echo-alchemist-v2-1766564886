VERDICT: FAIL

`R7_CAP` 已修复，六条门禁全部退出 `0`。R8 仍有两个存储异常阻断项。第一个会错误发奖，第二个不发新奖，但会继续显示已刻录的旧余额。以下数对均为「口袋 / 中继报价」。

### 剩余阻断项

| 阻断项 | 独立复现与实测结果 | 退出码 |
|---|---|---:|
| 1. 账户键存在、值为空字符串时仍发奖 | 实例 A 打开第 4 回合活体档，实例 B 将同一 Boss 的匿名奖励刻录 15。把内存存储中**已存在的账户键**置为 `''`，A 再击杀 `boss_ignis@45,23`。期望 `0 / 0` 且不登记拾取，实得 **`15 / 15`，拾取已登记**。恢复原账户后为 `15 / 0`，银行仍为 15。 | `1` |
| 2. 缓存的 30 已被另一实例刻录，读账户失败后仍显示在口袋 | 沿用 `R7_CAP` 的实例与存档。B 缓存 30，A 已刻录全部 30。B 击杀新地标 `boss_glacies@22,13` 时，分别注入 `getItem` 抛错和返回截断 JSON `{`。两次均未登记新奖励，银行仍为 30，但当刻均为 **`30 / 0`**，不是 `0 / 0`。恢复正常读取后再次报价，仍为 `30 / 0`。 | `1`、`1` |

`node --input-type=module -` 独立探针的原始输出节选：

```text
R8_COLD STORED_EMPTY {"bankBefore":15,"immediate":[15,15],"recorded":true,"recovered":[15,0],"bankAfter":15}
R8_COLD PAID_CACHE_READ_FAILURE {"mode":"throws","cacheBefore":30,"committedSpent":30,"encounter":"boss_glacies@22,13","reads":2,"recorded":false,"immediate":[30,0],"recovered":[30,0],"bank":30}
R8_COLD PAID_CACHE_READ_FAILURE {"mode":"truncated","cacheBefore":30,"committedSpent":30,"encounter":"boss_glacies@22,13","reads":2,"recorded":false,"immediate":[30,0],"recovered":[30,0],"bank":30}
```

**返工要求**

1. 只把 `getItem(...) === null` 视为账户键不存在。当前按真假值分支，`''` 绕过了 JSON 解析并回退到实例缓存。已有键的内容无法解析时，应拒绝发奖且不登记拾取。现有门禁的损坏样本只有 `{`，需补入空字符串。[账户读取第 33 行](D:/_project/echo-alchemist-v2-1766564886/src/campaign/campaign_meta_economy.js:33) · [现有故障样本第 1076 行](D:/_project/echo-alchemist-v2-1766564886/tests/validate_campaign_wp5a_runtime.mjs:1076)
2. 账户不可读时，不应把尚未核实的缓存显示为可用晶萃。当前发奖在同步扣款前直接返回，商店又直接显示口袋字段。应保留拾取记录，在恢复读取后重新对账，避免为隐藏旧余额而清掉合法余额。[发奖异常分支第 123 行](D:/_project/echo-alchemist-v2-1766564886/src/campaign/campaign_meta_economy.js:123) · [商店余额显示第 1164 行](D:/_project/echo-alchemist-v2-1766564886/src/ui/shop.js:1164)

### R8 其余独立探针

| 核查项 | 实测结果 | 退出码 |
|---|---|---:|
| `R7_CAP`，账户可读 | 缓存 30 已由另一实例刻录，新 Boss 完整入袋 15。当刻 `15 / 15`，推进一回合存档再读仍为 `15 / 15`，银行 30 | `0` |
| 空袋时读取抛错 / JSON 截断 | 两例均为 `0 / 0`，未登记拾取，恢复后仍为 `0 / 0`，银行 15 | `0`、`0` |
| `RESTORE_OLD_EARNED` / `ALREADY_OPEN_RUN` | 两例均为 `0 / 0`，银行 15 | `0`、`0` |
| 双实例先拾取，再交换刻录顺序 | 两种顺序下，后刻录方首次及重试均入账 0，银行均为 15 | `0` |
| 纯 v2 改线 | 新拾取 15 重载后为 `15 / 15`，重放原满袋奖励为 `0 / 0` | `0` |
| 纯 R5 地标 | 同地标换号 `boss_26` 为 `0 / 0`，不同地标 `boss_glacies@22,13` 即使同号仍为 `15 / 15` | `0` |
| R1 最小匿名债 | 债额 40 下两次 `+30` 实际入袋均为 0，随后新 `+7` 完整入袋 | `0` |

### 六条门禁与只读边界

| 实跑命令 | 原始退出码 |
|---|---:|
| `node tests/validate_campaign_wp2_economy.mjs` | `0` |
| `node tests/validate_campaign_wp5a_runtime.mjs` | `0` |
| `node tests/validate_campaign_wp5b_live_scaling.mjs` | `0` |
| `node tests/validate_campaign_wp3_march_friction.mjs` | `0` |
| `node tests/validate_campaign_wp5c_ui_controllers.mjs` | `0` |
| `node tests/validate_v154_skill_synergy_t0_parity.mjs` | `0` |

复验前后 `git status --short --branch` 输出一致，原有未提交改动保留。HEAD 为 `6e967b7`，暂存区和 stash 列表均为空。`scratch/` 基线中的 2,337 条路径无缺失。本轮未修改文件，未执行 commit、stash 或 push，未访问 `D:\aibet`。