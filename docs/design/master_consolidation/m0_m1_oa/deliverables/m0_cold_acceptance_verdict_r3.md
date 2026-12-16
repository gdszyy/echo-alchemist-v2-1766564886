VERDICT: FAIL

三个 R2 阻断反例均已转绿，六条指定门禁也全部退出 `0`。**M0.B 仍有一个阻断项：读回同一检查点后，同一只 Boss 晚一回合被击杀，已经刻录的 15 晶萃会再次出现在口袋和中继报价中。** M0.A 两处微调通过。

### M0.B 阻断证据

独立探针使用 `node --input-type=module -`，走正式行军生成、检查点恢复、Boss 死亡掉落和中继报价入口。第 4 回合的检查点保存了仍存活的 `boss_ignis`，实体 ID 为 `boss_11`。原局击杀后在完好中继刻录 15，再从同一份检查点分别运行两组对照。

| 同一实体、同一检查点 | 已入账 | 恢复后口袋 / 报价 | 应为 | 退出码 |
|---|---:|---:|---:|---:|
| 仍在第 4 回合击杀 | 15 | 0 / 0 | 0 / 0 | `0` |
| 经正式回合结算推进至第 5 回合，再击杀 | 15 | **15 / 15** | **0 / 0** | **`1`** |

失败探针原始输出如下。断言停在报价，**没有执行第二次刻录**。

```text
CHECK BOSS {"entity":"boss_11","template":"boss_ignis","rounds":[4,5],"original":15,"account":15,"actual":[15,15],"expected":[0,0]}
AssertionError [ERR_ASSERTION]: one saved boss must not yield two spendable rewards
```

死亡事件已经携带 Boss 实体和 `bossId`，但奖励监听器只把金额传给拾取函数。缺少来源 ID 时，拾取函数使用回合、坐标、随机游标等生成指纹。于是实体没变，仅击杀回合变化，原收据就匹配不上。**返工要求**是让同一局内同一 Boss 的奖励使用可跨读档识别的稳定来源，并把上表两组对照纳入门禁。同时保留不同来源的合法新拾取，不要按奖励金额一律拒收。[死亡事件](D:/_project/echo-alchemist-v2-1766564886/src/game_system.js:2823) · [奖励监听器](D:/_project/echo-alchemist-v2-1766564886/src/core.js:631) · [拾取指纹](D:/_project/echo-alchemist-v2-1766564886/src/campaign/campaign_meta_economy.js:64)

### R3 复验对账

| 独立内存探针 | 实测结果 | 退出码 |
|---|---|---:|
| R2 反例 1，纯 v2 满袋后改线 | 同一暂停档改领新 15，再暂停读回为 **15 / 15**；重放原先满袋作废的 30 为 **0 / 0** | `0` |
| R2 反例 2，v1 满袋档刻录 40，再读早先空袋 v1 档 | 重放 `[30,30]` 为 **0 / 0**；中途转存 v2 再读仍锁定，银行保持 40 | `0` |
| R2 反例 3，v1 空袋档配 R1 格式收据 | 四笔 15 的入袋量均为 0；转存 v2 后仍为 **0 / 0**，银行保持 40 | `0` |
| 纯 v2 空袋，重放四笔 15 | 原局入袋 `[15,15,10,0]`；重放后 **0 / 0**，随后新得 7 并暂停读回为 **7 / 7** | `0` |
| R1 最小复现及完整 `CAP_REPLAY` | 最小例口袋与待抵扣均归零；完整例原局入袋 `[30,10]`、刻录 40，重放后 **0 / 0**，新得 7 后 **7 / 7** | 各 `0` |
| 显式来源 ID，部分刻录、多次刻录、改序重放 | 三次合计刻录 65；从空袋档改序重放、从部分刻录档恢复，均为 **0 / 0**；新得 7 后 **7 / 7** | `0` |

| 指定门禁 | 原始退出码 | 指定门禁 | 原始退出码 |
|---|---:|---|---:|
| `validate_campaign_wp2_economy.mjs` | `0` | `validate_campaign_wp3_march_friction.mjs` | `0` |
| `validate_campaign_wp5a_runtime.mjs` | `0` | `validate_campaign_wp5c_ui_controllers.mjs` | `0` |
| `validate_campaign_wp5b_live_scaling.mjs` | `0` | `validate_v154_skill_synergy_t0_parity.mjs`（97/97） | `0` |

**两个既有红项维持原归属。** WP‑4 原脚本退出 `1`，仍为 `undefined !== 25`。仅在内存中补入真实完好塔、位置和 UID，并保留无载体必须返回 `carrier_unavailable` 的断言后，AC‑10/11 全过，退出 `0`。维持 **M1.B 修夹具，不放宽生产校验**。`workshop_flow` 原脚本退出 `1`，仍是 `guided runs can still open the boundary choice`，归 M1.C。[WP‑4 断言](D:/_project/echo-alchemist-v2-1766564886/tests/validate_campaign_wp4_disclosure_narrative.mjs:189) · [工坊教程断言](D:/_project/echo-alchemist-v2-1766564886/tests/validate_workshop_flow.mjs:344)

### M0.A 与只读红线

- **采样时点通过。** 第 19、25 行一致区分了 09:49 旧清单 `2,316`、`pre_m0b` 基线 `2,431`、12:08 初扫 `2,432`、12:52 返工复扫 `2,450`。基线实测 **166,557 字节、2,431 条**；本次实时值为 `2,474`，不是报告所称的历史采样值。[卫生报告第 19 行](D:/_project/echo-alchemist-v2-1766564886/docs/design/master_consolidation/m0_m1_oa/deliverables/m0a_hygiene_and_doc_gate.md:19) · [第 25 行](D:/_project/echo-alchemist-v2-1766564886/docs/design/master_consolidation/m0_m1_oa/deliverables/m0a_hygiene_and_doc_gate.md:25)
- **旁证锚点通过。** 原会话 `step_index=1296` 确为写入 `MODE_B_TOTEM_PRODUCTION_SPEC.md` 的 `write_file` 调用，与登记表第 36 行一致。[历史取证登记](D:/_project/echo-alchemist-v2-1766564886/docs/design/master_consolidation/m0_m1_oa/deliverables/m0a_history_evidence_registry.md:36)
- **本轮未写文件**，未访问 `D:\aibet`，未执行 commit、stash、push 或删除。复验前后 `git status --short --branch` 一致，既有改动保留；单工作树 HEAD 仍为 `6e967b7`，暂存区和 stash 均为空。基线所列 **2,337 条 `scratch/` 路径缺失 0 条**。