VERDICT: FAIL

R3 的原始阻断项已修复：从第 4 回合保存着活体 `boss_11` 的检查点恢复，当回合或第 5 回合再击杀，口袋 / 中继报价均为 **0 / 0**。另一实体 `boss_27` 正常获得 **15 / 15**。六条指定门禁也全部退出 `0`。

**仍不能放行 M0.B。** `marchEnemyId` 对已经生成并存档的实体稳定，但对生成前的路线分叉不稳定。正式行军中，同一地标的 Boss 改线后会换号，不同 Boss 也可能分到同号。两个方向都已复现，不依赖伪造死亡事件。[行军实体编号](D:/_project/echo-alchemist-v2-1766564886/src/world_march/continuous_march_engine.js:223) · [奖励来源键](D:/_project/echo-alchemist-v2-1766564886/src/core.js:631)

### R4 独立探针对账

全部探针均以 `node --input-type=module -` 在内存中运行。下表数值为**口袋 / 中继报价**。原局只刻录过一次，所有重放分支的银行余额均保持 `15`，未执行第二次刻录。

| 探针 | 实测 | 应为 | 原始退出码 |
|---|---:|---:|---:|
| 第 4 回合存活的 `boss_11`，恢复后当回合击杀 | `0 / 0` | `0 / 0` | `0` |
| 同一存档，经正式回合结算到第 5 回合再击杀 `boss_11` | `0 / 0` | `0 / 0` | `0` |
| 原路线继续行军，击杀另一只 `boss_glacies`，实体为 `boss_27` | `15 / 15` | `15 / 15` | `0` |
| **生成前旧档，同一 Boss 换号。** 原局已刻录地标 `(45,23)` 的 `boss_ignis`。恢复后多走一格，再到同一地标，编号从 `boss_11` 变为 `boss_26` | **`15 / 15`** | `0 / 0` | **`1`** |
| **生成前旧档，不同 Boss 同号。** 原局 `boss_ignis` 为 `boss_11`；恢复后改走 `boss_glacies` 地标，它也被分配为 `boss_11`，自己的奖励被拒 | **`0 / 0`** | `15 / 15` | **`1`** |
| **缺少身份的事件。** 向正式监听器分别投递带 `boss.id="boss_11"`、`marchTemplateId="boss_ignis"` 的替代字段载荷，以及空载荷 `{}` | 两例均 **`15 / 15`** | 均为 `0 / 0` | **各 `1`** |
| **R3 收据由 R4 读回。** 按 R3 实际无来源参数的调用方式生成内存收据并刻录 15，R4 恢复同一存档、同回合击杀同一 `boss_11` | **`15 / 15`** | `0 / 0` | **`1`** |

缺字段两例是**事件入口边界测试**，不能据此推断正常生产者会发送空对象。其失败原因是缺失 `marchEnemyId` 时仍发放奖励，转入匿名拾取逻辑。旧收据则是另一项兼容问题：实测 R3 已扣款键为 `[4,28,30,144,0,15]:1`，R4 按 `boss_extract:boss_11` 查询，没有认出原扣款。[死亡事件生产者](D:/_project/echo-alchemist-v2-1766564886/src/game_system.js:2823) · [匿名回退](D:/_project/echo-alchemist-v2-1766564886/src/campaign/campaign_meta_economy.js:64) · [收据匹配](D:/_project/echo-alchemist-v2-1766564886/src/campaign/campaign_meta_economy.js:101)

**返工要求**是以本局内可跨路线识别的世界 Boss 或遭遇身份记账，不把行军生成序号单独当成奖励来源。监听器应拒绝无法确认来源的奖励，同时为 R3 已扣款但缺少稳定来源的收据保留防重复处理。验收时需同时保住“同一地标不重发”和“不同 Boss 不吞奖”两个方向。

### 门禁、改动边界与只读红线

| 指定脚本 | 退出码 | 指定脚本 | 退出码 |
|---|---:|---|---:|
| `validate_campaign_wp2_economy.mjs` | `0` | `validate_campaign_wp3_march_friction.mjs` | `0` |
| `validate_campaign_wp5a_runtime.mjs` | `0` | `validate_campaign_wp5c_ui_controllers.mjs` | `0` |
| `validate_campaign_wp5b_live_scaling.mjs` | `0` | `validate_v154_skill_synergy_t0_parity.mjs` | `0`（97/97） |

- **代码边界符合。** 对照 R3，`core.js` 的 R4 改动限于 Boss 晶萃发放逻辑。胜利条件仅移至现第 655 行，表达式未改。递归检查 `src/` 只找到一个生产发放调用，无第二处遗漏。[发放调用](D:/_project/echo-alchemist-v2-1766564886/src/core.js:633) · [胜利条件](D:/_project/echo-alchemist-v2-1766564886/src/core.js:655)
- **WP‑4 维持 M1.B 修夹具。** 原脚本退出 `1`，仍是 `undefined !== 25`。仅在内存中补入真实完好塔、位置和 UID，并断言无载体返回 `carrier_unavailable` 后，AC‑10/11 均通过，退出 `0`。不应放宽生产校验。[WP‑4 旧夹具](D:/_project/echo-alchemist-v2-1766564886/tests/validate_campaign_wp4_disclosure_narrative.mjs:189)
- **本轮未修改文件**，未访问 `D:\aibet`，未执行 commit、stash、push 或删除。复验前后 Git 状态一致，HEAD 保持 `6e967b7`，暂存区和 stash 均为空；基线所列 `2,337` 条 `scratch/` 路径缺失 `0` 条。