VERDICT: FAIL

**M0 不放行。** 指定的 10 晶萃用例通过了，包括购尽余额后从旧检查点恢复、工坊与聚落双入口同时重放。熔炉断网归零也通过了。但同一套刻录逻辑在 **40 晶萃口袋上限**处仍不守恒，重放已经结清的奖励后，多出 **20 可刻录晶萃**。此外，M0.A 把两次有明确反证的历史操作登记为“全链有证”。WP‑4 和工坊教程的两个红项均不是本次驳回原因。

## 一、M0.A 核查结论

| 核查项 | 独立实测 | 裁定 |
|---|---|---|
| 工作树与三分法 | 单工作树，`refactor/v9-milestone1`，HEAD `6e967b7`。31 个已跟踪修改、35 个顶层未跟踪条目。生产候选、研发参考、历史/临时分组清楚，`game_system.js`、`game_phase.js`、`plinko_fusion.js`、`ui/game_over.js` 均按跨 WP 职责拆分。 | 分类通过。整树不是 M0.B 专属 diff。 |
| `scratch/` 静态引用 | `src/`、两组指定测试和 `index.html` 共 **278 个文件，0 命中**。另扫实际存在的 `sw.js`，仍为 0，合计 279。 | 零引用通过。报告第 60 行称 `sw.js` 不存在，须更正。[卫生报告](D:/_project/echo-alchemist-v2-1766564886/docs/design/master_consolidation/m0_m1_oa/deliverables/m0a_hygiene_and_doc_gate.md:60) |
| T/E/D 正则扫描 | `rg` 原命令退出 **0**。00、01、03、07、08 卷分别命中 **19、106、27、31、16 行**，五卷相对 HEAD 均无修改。科技改 E、画规改 D、符文及测试层保留 T 的预览方向正确。 | 行数通过。报告称为“独立词元”的 `E0`、`E2` 实际分别来自色值 `#E0A24A`、`#E2DCCD`，不能计作时代术语。[01 卷](D:/_project/echo-alchemist-v2-1766564886/docs/design/concept_bible/01_culture_history_and_tech_tiers.md:659) · [07 卷](D:/_project/echo-alchemist-v2-1766564886/docs/design/concept_bible/07_unified_art_direction_and_readability_stress_test.md:191) |
| 符文同态门 | `node tests/validate_v154_skill_synergy_t0_parity.mjs` 退出 **0**。原始末行 `ALL 97/97 V15.4 SKILL SYNERGY T0 PARITY CHECKS PASSED.` | 通过。 |
| 源码索引门 | `python scripts/generate_index.py . --src-dirs src --check` 的 **Python 原始退出码为 2**。已索引 79、跳过 149、警告 17、漂移 71 项。标准输出 78 行与保存基线逐行相同。 | 漂移登记属实，索引本身未通过。不算新增失败。[索引基线](D:/_project/echo-alchemist-v2-1766564886/docs/design/master_consolidation/m0_m1_oa/baselines/pre_m0b_index_check.txt:1) |
| 未跟踪路径基线 | `pre_m0b_git_untracked.txt` 实为 **166,557 字节、2,431 条路径**，不是报告第 19 行所写的空文件。本次实数 2,448，相对该清单新增 17、缺失 0。 | 路径对账须更正。新增 17 项分属 M0/M1 文档 5 项和 `scratch/rd_pbr_pixel` 12 项，不能据此归给某个作者。[卫生报告](D:/_project/echo-alchemist-v2-1766564886/docs/design/master_consolidation/m0_m1_oa/deliverables/m0a_hygiene_and_doc_gate.md:19) |

**历史登记 14/14 条的会话 ID 和冻结 `turn_index` 与权威表逐条一致；操作结论不全成立。** [权威历史清单](D:/_project/echo-alchemist-v2-1766564886/docs/design/master_consolidation/01_CONFLICT_RESOLUTION_AND_GAP_CLOSURE.md:140)

| REQ 与冻结 turn | 对原件的核验 |
|---|---|
| 017/15、071/40、106/56、113/58、138/72、151/82 | 六项登记为原会话缺证。抽查 017、106、113、151，原上传图片存在且字节数吻合。图片存在不能补出控件名称、触发条件或生灭轨迹。 |
| 070/39、082/41、083/43、172/101、173/102 | 五项登记为历史外部操作缺证。抽查 070 原浏览器子会话返回 `BLOCKED`；083 原上传图存在，当前 `assets/` 中 `.mid`/`.midi` 为 0。未把现存音频认作当时的 MIDI 下载回执，未重演外部操作。 |
| 238/20 | **13 体落盘、发送、指定接收方实收成立，但登记锚点错误。** 按原 JSONL 的 `step_index`，发送调用是 **1302**，发送成功回执是 **1306**，接收方系统消息是 **131**；报告写的发送 **1300** 是后台任务完成，接收 **130** 是更早的工作总结。[登记第 35 行](D:/_project/echo-alchemist-v2-1766564886/docs/design/master_consolidation/m0_m1_oa/deliverables/m0a_history_evidence_registry.md:35) |
| 272/0 | **阻断。** 模型发现、4 名执行员及独立审计员启动、计划写入均有原件。但计划写入后，先收到成员交付并读板，随后才等待。原动作顺序为 `22 write_file → 29 read_board/swarm → 32 swarm_wait`，不是“紧接等待”。[登记第 36 行](D:/_project/echo-alchemist-v2-1766564886/docs/design/master_consolidation/m0_m1_oa/deliverables/m0a_history_evidence_registry.md:36) · [RD‑3 原日志](C:/Users/Administrator/.gemini/antigravity/brain/5c3f8744-6579-428f-a982-489a63de0ac3/.system_generated/logs/transcript.jsonl) |
| 276/0 | **阻断。** 3 名执行员及独立审计员、计划和等待各自有证，但原顺序为 `23 write_file → 31 swarm(status) → 36 read_board/swarm → 39 swarm_wait`。第 37 步已经读到成员完成消息，不能签“写计划后立即等待”。[登记第 37 行](D:/_project/echo-alchemist-v2-1766564886/docs/design/master_consolidation/m0_m1_oa/deliverables/m0a_history_evidence_registry.md:37) · [RD‑6 原日志](C:/Users/Administrator/.gemini/antigravity/brain/a44907b0-7652-4a7e-8eb0-d5a44cd569e0/.system_generated/logs/transcript.jsonl) |

M0.A 返工应保留已证的启动、写计划和后续等待，把 272、276 的**“立即等待”改记为原始时序不符合**，同步修正汇总及 238 的锚点。两次历史行为不需要也不应重演。可用以下只读命令复核两个阻断项，输出的是实际工具调用，不是会话总结。

```powershell
$logs = Join-Path $env:USERPROFILE '.gemini/antigravity/brain'
foreach ($id in '5c3f8744-6579-428f-a982-489a63de0ac3','a44907b0-7652-4a7e-8eb0-d5a44cd569e0') {
    Get-Content -Encoding UTF8 (Join-Path $logs "$id/.system_generated/logs/transcript.jsonl") |
        ForEach-Object { $_ | ConvertFrom-Json } |
        Where-Object { $_.step_index -in 22,23,29,31,32,36,39 -and $_.tool_calls } |
        ForEach-Object { '{0} {1} {2}' -f $_.created_at,$_.step_index,($_.tool_calls.name -join ',') }
}
```

## 二、M0.B 核查结论

| 命令或探针 | 原始退出码 | 实测与裁定 |
|---|---:|---|
| `node tests/validate_campaign_wp2_economy.mjs` | 0 | 4/4。拒写保留口袋 10；写后中断只恢复一张收据，重试新增 0。标准局余额 9→28，战役旧碎片及精华结转均为 0。 |
| `node tests/validate_campaign_wp5a_runtime.mjs` | 0 | 暂停、旧盘、双入口和购尽余额样例通过。已有用例还验证重放 15 被抵扣、后续新得 7 被保留，**未覆盖原拾取触顶**。[现有用例](D:/_project/echo-alchemist-v2-1766564886/tests/validate_campaign_wp5a_runtime.mjs:474) |
| 独立内存探针，购尽后双入口重放 | 0 | 从正式开局入口产生局 ID，保存 10，恢复出两个都可操作的旧界面。首刻 10 并购尽后，工坊和聚落同时点击。实测 `credited=10, balance=0, pocket=0, levels=1, unchangedReceipt=true`，聚落返回 `already_recorded`，两个点击均请求同一把模拟锁。 |
| **独立内存探针，更早检查点与口袋上限** | **1** | 相同两笔奖励，原局实际收下 `[30,10]`、刻录 40 后口袋为 0；恢复拾取前的真实暂停档，重放后口袋为 **20**，真实中继报价也为 **20**。**阻断。** |
| `node tests/validate_campaign_wp5b_live_scaling.mjs` 与独立熔炉探针 | 0 / 0 | 原套件 10/10。独立探针在**同一盘面**将真实世界的活跃 Alpha 格切为休眠再恢复。100%→0%→100% 时，磁偏折、克隆、额外伤害、实入 SP 分别为 `[0.08,2,2,1] → [0,0,0,0] → [0.08,2,2,1]`。断网时实珠横向速度增量严格为 0，四枚冷渣仍回捞 1 枚。 |
| `node tests/validate_campaign_wp4_disclosure_narrative.mjs` | 1 | 原始输出 `undefined !== 25`。无世界、无塔 UID 的夹具被正确拒绝。仅在内存补入实际完好塔、所在地和 UID，保留无载体拒绝断言，AC‑10、AC‑11 均通过，退出 0。**本项可放行至 M1.B 修夹具，不得放宽生产校验。** 此处登记欠项，磁盘原门仍红。[失败断言](D:/_project/echo-alchemist-v2-1766564886/tests/validate_campaign_wp4_disclosure_narrative.mjs:189) |
| `node tests/validate_workshop_flow.mjs` | 1 | 原始输出 `guided runs can still open the boundary choice`。再从 `6e967b7` 只读加载 159 个 JS 模块，仍在同一断言退出 1。**既有工坊教程问题，不阻断 M0.B。** [失败断言](D:/_project/echo-alchemist-v2-1766564886/tests/validate_workshop_flow.mjs:344) |
| WP‑3、WP‑5C 原脚本 | 0 / 0 | 行军磨合及地图、聚落、中继、跨世、HUD 定向回归通过。 |

**刻录阻断项的根因**是恢复逻辑用奖励的**名义数量**抵扣历史扣款；原局因为 40 上限而没有装进口袋的部分，却在重放时变成了新的可用晶萃。刻录本身确实用一次持久写入保存余额、首刻收据和累计扣款，旧档也没有回滚账户。出错的是恢复后对拾取的计算。[拾取与上限计算](D:/_project/echo-alchemist-v2-1766564886/src/campaign/campaign_meta_economy.js:65) · [旧档扣款对账](D:/_project/echo-alchemist-v2-1766564886/src/campaign/campaign_meta_economy.js:111) · [恢复入口](D:/_project/echo-alchemist-v2-1766564886/src/campaign/world_march_runtime.js:404)

完整业务探针的原始失败输出如下。`offered` 是中继可刻额度，探针在断言失败处停止，**没有把这 20 说成已经再次入账**。

```text
CAP_REPLAY {"originalGrants":[30,10],"originalPocket":0,"originalBank":40,"replayedGrants":[0,20],"replayedPocket":20,"offered":20}
AssertionError [ERR_ASSERTION]: identical rewards after settled checkpoint must not create spendable extract
20 !== 0
```

从仓根可用下列最小只读命令复现同一计算错误，实测退出 **1**。

```powershell
@'
import assert from "node:assert/strict";
import { grantVolatileAlphaExtract as grant } from "./src/campaign/campaign_meta_economy.js";
const game = {campaignMode:"campaign_100f", runVolatileAlphaExtract:0,
  _campaignExtractCursor:{spent:0, unappliedDebit:40}};
for (const reward of [30, 30]) grant(game, reward);
assert.equal(game.runVolatileAlphaExtract, 0);
'@ | node --input-type=module -
```

M0.B 返工须让同一批拾取按**原局实际入袋量**对账，或用可持久识别的拾取收据实现等价结果。复验要同时看三个数：旧奖励重放后口袋为 0、中继报价为 0、之后真正的新拾取仍可使用。保留已通过的 10 晶萃、首刻收据、写入失败、暂停及熔炉正反例。

## 三、改动边界与红线

开头与收尾的 Git 状态一致，暂存区为空，本地分支相对已有远端跟踪引用为 `0 ahead / 0 behind`，`git stash list` 为空。**不能签“整树 diff 仅有九个白名单文件”**。31 个已跟踪修改路径在 M0.B 前的清单中已经存在，九个目标文件中仅两个受 Git 跟踪，其余七个无提交前像。已审查两个文件的实际 diff 及其余七个文件的现行内容，但仅凭路径快照不能证明其他原有脏文件的内容从未变化。

本次终审未修改文件，未访问 `d:\aibet` 或 `scratch/cprof-cdp` 内容，未执行 commit、push、stash 或删除，未启动服务。`scratch/` 仍在，基线路径无缺失。这些证据支持本次验收的红线结论，不能代证其他进程的历史操作。**本轮以只读驳回结束，不进入 M1。**