VERDICT: FAIL

七组指定探针和六条门禁全部退出 `0`。R5 已修复纯新版存档中的两个问题：同一地标的 Boss 换号不会重发，不同地标的 Boss 同号也不会吞奖。**仍有两个 R3→R5 迁移反例**，同一笔已刻录的 15 晶萃能重新出现在口袋和完好中继报价中。

### 剩余阻断项

以下探针均用 `node --input-type=module -` 和内存中的 R3 格式夹具运行。口袋、读档、回合结算、死亡事件和中继报价均走正式入口。两个失败分支都停在报价断言，**银行仍为 15，未执行第二次刻录**。

| 阻断项 | 复现条件 | 原始断言读数 | 退出码 |
|---|---|---|---:|
| **R3 拾取，R5 首次刻录** | 第 4 回合保存活体 `boss_11`。按 R3 方式击杀并获得匿名 15，进入第 5 回合存档，尚未刻录。R5 读取该档并首次刻录 15，再恢复第 4 回合的活体档，击杀同一 `boss_ignis@45,23`。 | `receiptVersion=2, legacyPaid=15, locked=false, actual=[15,15], expected=[0,0], bank=15` | **`1`** |
| **R3 已刻录，扣款游标已对齐，击杀延后一回合** | 旧档与旧收据的累计扣款均为 15。恢复同一份第 4 回合活体档，当回合击杀为 `0 / 0`；只改变击杀时点，经正式结算到第 5 回合再击杀同一实体。 | `round=5, slotSpent=15, receiptSpent=15, actual=[15,15], expected=[0,0], bank=15` | 同回合 `0`；跨回合 **`1`** |

两项涉及同一个匿名键 `[4,28,30,144,0,15]:1`，但漏判位置不同。第一项中，R5 写入收据时保留了匿名扣款键，却把整张收据标成来源版本 `2`，读取时因此跳过历史扣款检查。第二项中，游标已对齐，不触发旧档锁；兼容分支按**当前回合**重建匿名键，第 5 回合便匹配不到第 4 回合的扣款。[收据版本判断](D:/_project/echo-alchemist-v2-1766564886/src/campaign/campaign_meta_economy.js:81) · [匿名键匹配](D:/_project/echo-alchemist-v2-1766564886/src/campaign/campaign_meta_economy.js:115) · [旧档锁定条件](D:/_project/echo-alchemist-v2-1766564886/src/campaign/campaign_meta_economy.js:194) · [新收据写入](D:/_project/echo-alchemist-v2-1766564886/src/campaign/campaign_meta_economy.js:299)

**返工要求**是保留每笔旧扣款实际具备的来源信息，不能将“由 R5 写入”当成“已知世界遭遇身份”。对仍无法归属的历史扣款，防重不能只依赖当前回合的匿名键。回归时须同时保住不同地标正常获得 `15 / 15` 的正例。

### R5 指定探针对账

| 探针 | 实测口袋 / 完好中继报价 | 退出码 |
|---|---|---:|
| 1．恢复第 4 回合，当回合再击杀 `boss_11` | `0 / 0` | `0` |
| 2．同档推进至第 5 回合，再击杀 `boss_11` | `0 / 0` | `0` |
| 3．原路线继续，击杀另一地标的 `boss_glacies`，实体 `boss_27` | `15 / 15` | `0` |
| 4．生成前读档，绕行后同一 `boss_ignis@45,23` 从 `boss_11` 变为 `boss_26` | `0 / 0` | `0` |
| 5．生成前改走 `boss_glacies@22,13`，复用编号 `boss_11` | `15 / 15` | `0` |
| 6．仅有替代身份字段的载荷，以及空对象 `{}` | 两例均 `0 / 0` | `0` |
| 7．R3 匿名扣款收据，恢复扣款前的第 4 回合档并当回合击杀 | `0 / 0`，旧档锁定生效 | `0` |

### 门禁与只读红线

| 指定脚本 | 退出码 | 指定脚本 | 退出码 |
|---|---:|---|---:|
| `validate_campaign_wp2_economy.mjs` | `0` | `validate_campaign_wp3_march_friction.mjs` | `0` |
| `validate_campaign_wp5a_runtime.mjs` | `0` | `validate_campaign_wp5c_ui_controllers.mjs` | `0` |
| `validate_campaign_wp5b_live_scaling.mjs` | `0` | `validate_v154_skill_synergy_t0_parity.mjs` | `0`（97/97） |

代码核对确认，正式遭遇键由 Boss 模板和世界坐标生成。`src/` 中只有一个生产晶萃发放调用，缺少 `marchBossEncounterId` 不发奖；R100 胜利条件仅移至第 656 行，表达式未改。WP‑4 原脚本仍在旧夹具处退出 `1`（`undefined !== 25`）；仅在内存补入真实完好塔、位置和 UID，并保留无载体拒绝断言后，AC‑10/11 均通过，退出 `0`。维持 **M1.B 修夹具，不放宽生产校验**。[遭遇键生成](D:/_project/echo-alchemist-v2-1766564886/src/world_march/continuous_march_engine.js:226) · [发奖入口](D:/_project/echo-alchemist-v2-1766564886/src/core.js:626) · [胜利条件](D:/_project/echo-alchemist-v2-1766564886/src/core.js:656) · [WP‑4 夹具](D:/_project/echo-alchemist-v2-1766564886/tests/validate_campaign_wp4_disclosure_narrative.mjs:189)

本轮未修改文件，未访问 `D:\aibet`，未执行 commit、stash、push 或删除。复验前后 Git 状态一致，HEAD 为 `6e967b7`，暂存区和 stash 均为空；基线所列 `2,337` 条 `scratch/` 路径缺失 `0` 条。