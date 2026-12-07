# V15.4 · 04 红队对抗审计 · Round 1

> 审计人：`red-team-auditor`｜对象：`01_pinball_modules_proposal.md`、`02_skill_synergy_proposal.md`、`03_combat_1m_and_living_enemies_proposal.md`（及 `03_combat_1m_calc.mjs`）｜基线：`docs/qa/v151_postmortem_and_qa_gate.md` 十二铁律
> 复算附件：[04_red_team_recalc.mjs](./04_red_team_recalc.mjs)（`node docs/design/v154/04_red_team_recalc.mjs`，只用 01/02 实际能产出的上游倍率重算 03 §B.8）。
> 结论：**三稿均不可直接进蓝图。** 单稿内部自洽度高，但跨稿存在 13 项阻断问题；其中 BLOCKER-1/2/4/5 直接威胁"100 万+"这一核心承诺是否真实、是否有意义。

严重度：**B** = 必须在 Round 2 前改文档（阻断）；**W** = 建议，不改则蓝图须标风险。

---

## 一、总览

| ID | 主责 | 攻击面 | 一句话 |
|---|---|---|---|
| BLOCKER-1 | 03（受 01/02 约束） | 打不到 100 万 | 03 的 R60/R100 表使用了 01/02 **产不出来**的上游倍率；按真实上限重算，R60 deep 首次破绽回合只有 **61 万**；B.8.1 还有手填 `取 3.75` |
| BLOCKER-2 | 03 | 数字无意义 | Boss 血量追着玩家近 3 回合中位伤害走，100 万只是飘字；击杀/回合 55–85 超过场上敌人数 |
| BLOCKER-3 | 01 + 03 | 早期滚雪球 | R3–R5 机构增加滞空→更多普通钉命中/连射；T9 只测 `comboMult`。R15 deep 一发清场 |
| BLOCKER-4 | 02 + 03 | 伪联动/双重乘 | `_skillOrigin` 伤害到底乘不乘 CBL 两稿相反；`chamberDamage` 口径未定，不是"双吃"就是"毫无存在感" |
| BLOCKER-5 | 01 + 02 | 死链 | 单次研磨 `spCharge` 最多 1.2，银行先扣 0.6、余量清零 → **永远换不出超频**；T1 催化实际 ×1.08；宏共鸣 6.0 不可达 |
| BLOCKER-6 | 01 + 03 | 状态多写 | `crystalResonance` 01 与 03 各写各的；无晶石敌也能刷 OD 乘区；R≤5 闸门 01 未实现 |
| BLOCKER-7 | 01 | 刷资源 | 多球额外球可触发 `skill_point`/`multicast`/`recall` 等收益槽 |
| BLOCKER-8 | 01 | 物理卡死/隧穿 | 终止性论证以 9.8 不穿心界为前提，但 `hardSpeedCap=14.5` 且无子步进；缺少研磨时长预算 |
| BLOCKER-9 | 01/02/03 | 接口错位 | 被请求的符号 03 文档里不存在；层键名、伤害元数据旗标、采样时刻、首次出场回合不一致 |
| BLOCKER-10 | 全部 | 存档断裂 | 三稿持久化字段互不覆盖；`sys_getRunSavePoint` 未纳入飞行晶弹/扣留球 |
| BLOCKER-11 | 02 + 03 | 手机端杂乱/不可玩 | 无统一 HUD 槽位图；调色板冲突；格挡窗口 0.37–0.75 s 小于触控反应 |
| BLOCKER-12 | 全部 | 范围膨胀 | ≥5 新文件、≥20 文件改动、25 条词条钩子、5 种敌人、8 个机构。无 P0/P1/P2 |
| BLOCKER-13 | 全部 | 验收造假风险 | 03 的算法验证只 import 纯公式，复现 v15.1 的"Mock 验收"盲区；缺端到端与 WebKit |

---

## 二、阻断问题详述

### BLOCKER-1　100 万+ 在真实上游上限下不可复现（03 主责，01/02 配合）

**证据**
1. 01 §5.3 输出 `pinboardComboMult` 最高 **4.0**（R60+），再经 03 `softClamp` 到该深度 cap：R60 cap=3.645 → 有效 **3.15**；R100 cap=4.5 → 有效 **3.43**。03 §B.8 的 deep/max 行用的是 Pin=3.29 / 4.00 / 4.50，对应 `U_pin=5.5`/`99`，01 **产不出**。
2. 02 §4.3 `skillCatalystMult` T3 无宏共鸣最大 **4.0**；宏共鸣 6.0 需要同一玩家回合 3 次超频施放，见 BLOCKER-5，几乎不可达。03 表 R100 deep 取 3.61（U=5.0）。
3. 03 §B.8.1 第 6 步：`第3次破绽 U=2.70… 取 3.75（第4.5次等效）→ 3.17`。**手填数值**，与公式 `1.35×(1+0.5×(n−1))` 不符。
4. `M_vuln` 自我拆台：第 n 次破绽要求 Boss 活过前 n−1 次暴露回合；而 1M 构筑第 1 次暴露就把 Boss 打死。因此 Boss 战里 `_bossBreakCount` 现实中恒为 1，`M_vuln = 1.35`。
5. 单发硬顶 `clampHit = 40×HP_c`：R60 为 **464,000**、R100 为 3,984,000，R60 前单次命中**数学上不可能 ≥1M**。03 全文的"100 万"实际指"一个玩家回合累计"，但文中没有明确这个口径（`常规/回合`、`爆发/回合`）。

**红队重算**（`04_red_team_recalc.mjs`，deep 配方、各层取 01/02 真实上限、`_rxn`=6、`CR`=12）

| d | 常规/回合（无宏共鸣） | Boss 首次暴露回合 | 第 3 次破绽（不现实） |
|---|---|---|---|
| 30 | 102k | 138k | 221k |
| 40 | 198k | 267k | 456k |
| **60** | **452k** | **610k ✗** | 1.10M |
| **100** | 814k | **1.10M ✓（仅此处过线）** | 2.07M |

即：按现稿，真正稳定过 100 万的深度是 **R≈75–100 的 Boss 首次暴露回合 + 五层全满**。"R60+ 稳定 ≥1M"不成立，且 R15/R30 的"典型/深度"数值大量依赖不可达输入。

**要求（Round 2 必须有）**
- 03 重做 §B.8：每层 U 取自 01/02 的**硬上限**（逐字段列出 `U_pin ≤ f(round)`、`U_cat ≤ 4.0`、`U_rxn`、`U_od`、`U_vuln=1.35`），删除 `max` 档与 B.8.1 的手填项，重跑 `03_combat_1m_calc.mjs` 并把断言改成"过线深度"。
- 明确定义 **"100 万"**：建议 = `game.roundDamage ≥ 1,000,000`（一个玩家回合内对全场总伤害，已有统计字段 `combat_recordDamage`）；另设单发里程碑须同步放宽 `hitCeilMult`，二选一并写进蓝图验收（见 §四 Monte-Carlo）。
- 如目标是"R60 deep 稳定 ≥1M"，须调整参数（例如 `pin.capMax`、`od.perResonance`、`hitCeilMult`）并给出新的 cap 表；**不得**靠放宽 01/02 上限而不改它们的文档。
- 删除或重定义 `M_vuln` 的 `perExtraBreak`：当 Boss 无法活到第 2 次暴露时，该项无意义。

---

### BLOCKER-2　数字膨胀但无意义：Boss 追伤害、击杀/回合超过场上敌数（03）

**证据**
- 03 §B.7：d≥21 时 Boss 动态血量 `max(估算×Π_ref, 近 3 回合 roundDamage 中位数)`。Boss 血量追着**玩家实测伤害**走 → 越强的玩家 Boss 越肥，100 万只是飘字，打 Boss 永远约 3.5 回合。这正是第 0 轮诊断指出的"DDA 惩罚变强"的翻版（`math-balancer` 诊断：`combat_calculatePlayerExpectedDamage` 反向放大早期血量）。
- 03 §B.8 "击杀/回合"：R15 deep **55**、R30 deep **67**、R40 typ 10.7、R60 deep 40.8。普通回合场上敌人数远小于 55（需 `spawn_system` 真实敌数验证）。超出部分是**溢出浪费**，玩家体感是"一发清场，之后数字毫无意义"。
- 普通敌 `HP_c(R100)=99.6k`，一个玩家回合 1.04M：每敌平均过量 ×10。

**要求**
- Boss 血量只依赖深度（`Π_ref(d)` 的标准复利），**禁止读取玩家实测伤害**；保留下限即可。写出 typ / deep / low 三档对 Boss 的"击杀回合数"表（目标 low≥6、typ 3–4、deep 1–2；让 100 万的玩家真的更快赢）。
- "击杀/回合"一列改为 `min(估算击杀, 场上敌数 N(d))`，并给出 N(d) 来源（`spawn_system` 真实刷怪数）。若 R15 deep 一回合清场，须说明这是预期爽点（需上限在 R≥15 才开）还是缺陷。
- 给出**溢出伤害的价值**（例如超杀伤害按比例溅射/连锁给下一个敌人，上限 30%），否则 1M 对 99k 血量没有机制意义。该项如超出范围，则蓝图须承认 1M 为"展示数字 + 提速"而非新玩法。

---

### BLOCKER-3　早期滚雪球（01 + 03）

**证据**
1. 01 §5.3 末段承认：R3–R5 机构"延长滞空，带来更多普通钉接触，从而经由现有通道获得更多属性与连射充能"。这**正是**滚雪球通道（`currentHits/multicast`）。01 T9 只断言 `pinboardComboMult===1`，没有断言 R3–R5 击杀/回合与 v15.3 的差异。
2. 蘑菇每球 24 次踢、弹射板 16 次、拨片 3 次、弹射洞扣留：全部在延长滞空。R3 首访价 26–64 碎片（早期诊断显示 R3 仅约 22 碎片，需核实可买性）。
3. 03 §B.8 R15 deep 行：HP_c=228，每回合基线 1,524 → 常规 12.6k，一回合杀敌 55 只。H(d) 在 R15 仅 2.04，补偿不足（见 BLOCKER-2）。

**要求**
- 01：给出**每球普通钉计分命中数上限**或"机构滞空时段内普通钉命中不计入 `currentHits`"二选一；并新增 T9b：R3–R5 装满机构 vs 起始盘，10,000 球蒙特卡洛，`E[currentHits]`、连射发数、属性收集数增幅 **≤ +8%**，否则按结果收紧。
- 03：附"R6–R20 逐回合 typ/deep 击杀回合数表"，证明不出现 deep 一发清场；给出 R15 的 `H(d)` 或 cap 调整依据。
- 蓝图验收：R1–R5 对拍 v15.3 种子回放，`roundDamage`、击杀数、SP 增量逐项相等（02 的 I10 只覆盖技能，不覆盖机构）。

---

### BLOCKER-4　技能伤害与 CBL 的关系互相矛盾（02 + 03）

**证据**
- 03 §B.5：P 类含 "`skill_res_*` 的 `dealTo` 直伤"，乘 `M_total`（**含 M_cat**）。
- 02 §4.3 NOTE：`skillCatalystMult` **不乘** `_skillOrigin` 技能直伤；§3.1 `chamberDamage` 定义为 "`ammoQueue[0]` 结算后基础伤害"，未说明是 CBL 之前还是之后。
- 若 chamberDamage = CBL **之后**：引爆/脉冲 `chamberDamage×(1.5+0.5 rank)` 再乘一次 → 二次复利，且脉冲 `×0.5/×0.6`、`×(2+rank)` 叠 `ocMult 1.5`，上限仅被 `1e7` 夹住，雪球。
- 若 chamberDamage = CBL **之前**：R60 deep 单发基线≈916，引爆 `×2.5≈2.3k`，对 HP_c=11.6k / 普通 99.6k 完全无存在感 → **"技能联动是装饰"**，与"催化而非叠数值"的支柱相悖。

**要求**
- 统一元数据契约 `damageMeta = { origin:'bullet'|'skill'|'shard'|'dot'|'derived', compounded:bool, exemptX:bool, shotId, sourceId }`，取代 02 的 `_skillOrigin`、03 的 `alreadyCompounded` / `_cblOrigin` / `_noReflect`；列表写进蓝图 §A。
- 明确：`chamberDamage = D_v12 单次命中（CBL 之前、含 levelMult）`；技能直伤乘 `M_pin × M_rxn × M_od`（**不乘 M_cat**，防自乘），并说明为什么技能引爆在深盘仍有意义（给出 R30/R60 数字：技能引爆占当回合伤害 ≥10%）。
- 02 §10 的 `chamberDamage≈600 @R14` 与 03 表 R15 单发基线（1,524/4≈380）不符，须统一。

---

### BLOCKER-5　"联动"死链与不可达上限（01 + 02）

1. **spCharge→超频 不可达**：01 每次研磨 `spCharge ≤ 1.2`（§5.3），02 §4.2 来源 B：先注入 `min(0.6, bank)`，剩余每满 1.0 才 +1 超频，**余量清零**。单次研磨 1.2−0.6=0.6<1.0 → 永远 0 枚。除非一个战斗回合前累计多次研磨且银行不清零，文档未写。要求：给出一个**可算的最小路径**（需要几次研磨/哪些机构命中才换到 1 枚超频），否则改参数或删来源 B。
2. **T1 催化形同虚设**：T1 = R6–R9，03 层 cap 在 R6=1.084、R9≈1.33；`skillCatalystMult=1.4`（原始）经 softClamp 仅 **≈1.08（R6）**。02 §8 向玩家宣传"×1.5"但乘区不兑现（02 已在 #194 把 T0 扩到 R1–5，但 T1 仍无有效乘区）。要求：T1 的价值改为**明确不依赖乘区**的功能（引爆、`ocMult 1.5` 作用的技能自身输出），UI 不得展示乘区数值，直到有效值 ≥1.15。
3. **宏共鸣 6.0 不可达**：同一玩家回合 3 次超频施放 = 3 枚超频（上限 3 且每回合获取 ≤2）+ 3 次施放 SP 消耗（技能费 ≥2 vs `maxSkillPoints=3`）。02 §10 依赖"局外 SP 上限天赋"，需给出该天赋现有 id 与数值，否则删除 Grand 档。蓝图只承认可达上限。
4. **灌注→反应层**：01 §5.4 "命中时叠加 `level` 层该元素，并计为一次反应触发"；03 `M_rxn` 的 `_rxnEscalation` 要求"同一敌人本回合每触发一种**不同**反应 id"。灌注触发的是哪种 id？未定义，且 03 文档**未实现** `combat_applyProjectileInfusion`（见 BLOCKER-9）。

---

### BLOCKER-6　`crystalResonance` 双写与无晶石敌刷乘区（01 + 03）

- 01 §5.3：钉盘提交时 `game.crystalResonance += min(ledger, 4)`；03 §A.5：`R≤5 不累积`、每回合上限 12、回合末 `floor(×0.5)`。01 的提交**没有 R≤5 闸门**，也没有走 03 的上限。
- 结果：玩家**不遇到任何晶石敌**，只靠钉盘（靶组全倒/大奖/弹射洞）每回合稳定 +4，`U_od = 1 + 0.25×4 = 2.0`，Crystal Overdrive 乘区在没有活体敌人时就已开启——"晶石敌是 OD 来源"的设计叙述不成立，OD 变成钉盘的第二个乘区。
- 02 §7 也声明"技能侧不另行 `+=`，使用 `resonanceGain`"，而 01 直接 `+=`：三写者。

**要求**：唯一写入口 `combat_addCrystalResonance(n, source:'pin'|'bullet'|'parry'|'skill'|'shard')`，由 03 实现：R≤5 返回 0、单回合封顶 12、`source==='pin'` 每回合合计 ≤2（建议，防止钉盘独占）、回合末 50% 结转。01 只能调用该函数。蓝图写明各来源占比目标（pin ≤ 25%）。

---

### BLOCKER-7　多球额外球刷收益槽（01）

01 §3.3-7 额外球只设 `canTriggerSplitSlot=false`、`extraCollectCap=3`、不能锁球/弹射洞。但额外球仍是 `DropBall`，落点遇到 `skill_point`、`multicast`、`recall`、`launcher`、`energy_wheel` 等槽照常触发 → 每次研磨最多 3 颗额外球 → **+3 SP / +连射 / +回溯**，直接击穿 SP 上限逻辑（02 I5、`maxSkillPoints`）。同理弹射洞灌注、`isMultiballExtra` 的 `tryActivate`。

**要求**：`isMultiballExtra` 球对 **所有产生资源的槽**（`skill_point`/`multicast`/`recall`/`launcher`/`wheel`/`energy_wheel`/`split`/`kickout`/`ball_lock`/`jackpot`）一律只做被动碰撞（无激活）；T4 增加断言："含 3 颗额外球的研磨 SP、连射、灌注增量 = 0"。

---

### BLOCKER-8　物理：隧穿前提与研磨时长（01）

1. §3.4 终止性论证：机构出速 ≤9.5 < 不穿心界 9.8，**但** `hardSpeedCap=14.5`，粉钉 ×1.958 链式增速可达 14.5。弹射板/拨片/导板是**线段**，半厚 4.3 + r 5.8=10.1；14.5 px/帧 > 10.1，球一帧即可穿过。01 R1 风险项仅"本版不改"。新增机构依赖线段碰撞，隧穿就是新缺陷（落在拨片/弹射洞周围的导板时尤其致命：球穿过后落在非预期位置）。
2. 看门狗窗口 240 帧只检测 `maxY` 增量；弹射板/拨片能把球反复向上推，但看门狗以 `maxY` 衡量，周期性上推+回落会被判定"有进展"一次后清零窗口——虽然寿命 1800 帧兜底，**30 秒无输入**对手机玩家是卡死体验。T1 只断言"≤1800 帧"，不是体验预算。
3. `timeScale>1`（借磨快进）下单步位移翻倍，01 只缩放机构出速，未缩放粉钉增速，隧穿窗口变大（R2 风险项自己承认）。

**要求**
- `DropBall.update` 引入子步进：`steps = ceil(speed×timeScale / 8)`，钉/线段碰撞在子步内求解；或把 `hardSpeedCap` 降到 ≤9.5（影响既有发射器 13–14.5，需说明对现有 `validate_pinboard_mechanisms.mjs` 的影响）。二选一写进蓝图。
- T1 增加**时长预算**：`p95(研磨总时长) ≤ 12 s`、`p99 ≤ 20 s`（60 fps、`timeScale=1`）；超过则降 `maxLifetimeFrames` 至 ≤1200。
- 明确研磨"跳过/快进"在存在 `_mechHold` 球时的行为（直接强制释放）。
- 拨片与导轨枢轴交汇处（`(0.16,0.66)` vs `(0.16,0.70)`，间距 ≈6 px）补楔形死点检查；若无法证明，拨片模块降为 P2（见 BLOCKER-12）。

---

### BLOCKER-9　跨稿接口名、元数据与时序不一致

| # | 问题 | 位置 | 要求 |
|---|---|---|---|
| a | `combat_getEffectiveLayerMult('pinboard'/'skillCatalyst')`、`combat_applyProjectileInfusion` 被 01/02 请求并写入 UI 规格，**03 文档中无定义**（grep 无命中，仅在 #193/#194 口头回复） | 01 §9.3/§5.4、02 §4.3 | 03 补定义：签名、返回值、R≤5 返回 1、有限性；写入 03 §A.8/B.4 |
| b | 层键名三套：01 `'pinboard'`、02 `'skillCatalyst'`、03 `pin/cat/rxn/vuln/od` | — | 统一为 03 的 5 个键，另提供 UI 展示名映射表 |
| c | 伤害旗标：02 `_skillOrigin`、03 `alreadyCompounded`/`_cblOrigin`/`_noReflect`/`_crystalShard` | — | 见 BLOCKER-4 `damageMeta` |
| d | **采样时刻**：`skillCatalystMult` 随施放实时变化，03 的账本按 `shotId:enemyId` 记录。已飞出的子弹用施放前还是施放后的值？爆发窗"接下来 2 发"以发射还是命中计？ | 02 §4.3、03 §B.5 | 规定：乘区在**子弹出膛时快照**写入 `projectile.cbl = {pin,cat,rxn?,od}`；`rxn/vuln` 命中时取；爆发窗按**出膛**计数 |
| e | 晶石敌首现回合：02 §14 向 03 询问"最早 R4"，03 为 **R8**（`gateStartDepth` 同时 R≤5 闸）；02 §7 通用拦截说明 R1–R3 | — | 全部写 R8；02 §7 的通用拦截与 T2 反射从 R8 起计 |
| f | `pinboardResonanceSnapshot` 写入时机：02 "战斗开始快照"，01 "每次研磨重置"，03 "全回合常量"。借磨/回放、读档中途战斗时快照谁负责？ | — | 单一写入点 `combat_beginRound()`，且持久化（见 BLOCKER-10） |
| g | `pinboard:jackpot`、`pinboard:multiball`、`pinboard:ledger-committed` 事件监听方未全部确认 | 01 §5.2 | 蓝图列事件总表：发布者/监听者/payload |
| h | `module.precharge()`（02 回响印需要）01 未提供 | 02 §4.4 | 01 补定义，或 02 删除机构预充能分支（建议删，T3 项） |

---

### BLOCKER-10　存档/恢复链路不闭合（QA 铁律 10）

- 持久化清单不重叠：02 存 `skillOverclock`/`skillSynergyTierPeak`/`pinboardSpChargeBank`/`pinboardEchoMarks`/`furnaceCatalystSeals`；03 存 `crystalResonance`/`crystalSilt`/telegraph 晶弹/敌人字段；01 存 `mechState`。**无人存** `pinboardComboMult` 与 `pinboardResonanceSnapshot`——战斗中途读档（手机 Safari 杀后台后最常见路径）这两个乘区归 1，玩家损失一整回合倍率，或更糟：重新进入研磨后 `snapshot` 与 `ledger` 不一致。
- 03 假设"存档点永远在回合边界"。仓内已有 `sys_getRunSavePoint(options)`（`ui_system.js` `ui_savePausedRun`）。必须明确该门禁**拒绝/等待**以下状态：`enemyProjectiles` 有 `flight/reflected`、`_mechHold` 球存在、`resonanceBurst.active`、`droptarget` 复位中；否则读档丢弹，等价于"免费闪避"。
- 旧档：`retired` 模块仍可读档（01 已处理）；三份新字段缺失时默认值须与"V15.3 行为字节一致"，并有迁移测试。

**要求**：蓝图 §A 给出**唯一持久化字段表**（字段 / 所有者 / 构造 / 重置 / 读档默认 / 存档点）；`validate_v154_save_roundtrip.mjs` 做 `sys_saveRunState → JSON → sys_loadRunState` 全链路（非 mock），覆盖：研磨中、战斗回合中、敌方回合、熔炉中。

---

### BLOCKER-11　390×844 手机端杂乱、调色板冲突、格挡不可玩（02 + 03 + 01）

1. **没有统一 HUD 槽位图**。战斗新增：超频菱形 ×3（6×6px）、变异 chip（14×14px）、爆发环、SP 行 `共鸣×N·剩N发`、格挡按钮 64×64、晶淤徽标、`crystalResonance` 计数、CBL 面板行、1–5 种颜色的瞄准线、反射晶片；研磨新增：连击芯片、spCharge 细条、机构标签、大奖光带 + 倒计时细条。三稿各自定位，没有互相避让的像素矩形。03 格挡按钮"炮台右侧"，与既有"右下 2×2 技能区"（`retro-qa-gate` #172 第 6 屏）可能重叠。
2. **调色板冲突**：01 §9.2 声明元素色已占用——冰青 `#67e8f9`、雷黄 `#facc15`——机构禁用；但 03 瞄准线用 `#67e8f9`（掠食者）；02 超频菱形用 `#fbbf24`（与雷黄近似）；03 孢塔 `#f59e0b` 与 01 黄铜 `#b8863b` 近似。敌弹/技能/机构在 390 宽屏上无法靠颜色区分。
3. **格挡窗口过短**：格挡区 72 px，晶弹速度 1.6–3.2 px/帧 → **22–45 帧（0.37–0.75 s）**。手机触控反应+定位 ≥ 0.35 s，且玩家同时在拖弹弓（飞行在首发出膛后开始，见 03 §A.2）。再加 30 帧冷却和"按钮在晶弹进区时才浮现"（布局跳变，违反铁律 4/5 的稳定性精神）。
4. 6×6px 菱形低于铁律 5/§四 的几何底线（可读元素 ≥12px 的口径）；装饰性例外须在蓝图明示，并附 `getBoundingClientRect` 断言排除清单。
5. 铁律 1：02 说"按钮内容包 `<span class="skill-btn-stack">`，按钮本体不挂 flex-col"——但同时要在按钮内绝对定位菱形/chip；须在蓝图写明 DOM 结构与 `px-kit-ready` 护盾（铁律 2/3）。

**要求**
- 蓝图 §B 给出 390×844 **像素槽位图**（顶栏/战场/炮台/技能坞/抽屉，各元素 x/y/w/h，全部推导自 `getCombatPlayfieldMetrics()`），战斗与研磨各一张，标注每个新增元素占用的槽，零重叠断言。
- 统一调色板：机构=黄铜+紫；敌弹=洋红/品红系（`#f0abfc`/`#e879f9`）+ 形状编码（菱形/圆/三角）而非靠色相；技能 = 技能既有色；元素色保留。
- 格挡改为：默认**自动格挡辅助**（进区自动判定，玩家点击只获得 ×1.5 奖励）或格挡区放宽到 ≥120 px 且晶弹进区时触发 0.4× 慢动作窗口；按钮常驻（半透明占位 64×64，不跳变）。
- 超频/变异 UI：菱形 ≥10px 或改为技能按钮外环段，不得出现 <8px 元素。

---

### BLOCKER-12　范围膨胀：无 P0/P1/P2 切分（全部）

规模：01 = 8 个机构 + 新 Peg 类型 + 4 个 DropBall 钩子 + 新文件；02 = 4 段管线 + 25 条词条钩子 + 8 个催化 + 跨阶段印记 + 熔炉印记 + 晶石反射；03 = 5 种活体敌 + 敌弹 + 格挡 + 5 个乘区 + 血量补偿 + DDA 改写。改动涉及 `entities.js`、`game_phase.js`、`game_system.js`、`combat_system.js`、`enemy.js`、`config.js`、`damage_calc.js`、`stage_shop_catalog.js`、`plinko_fusion.js`、`hud.js`、`progressive_disclosure.js` 等 ≥20 文件。中途任何一块失败都会拖住整体。

**要求（每稿在 Round 2 文档开头加"交付分级"）**
- **P0（必须一次交付，且 P0 单独成立）**：01：电磁蘑菇 / 三角弹射板 / 旋翼 / 弹射洞 / 落靶+大奖（5 个，**不含**拨片与磁力锁珠）；02：T0–T2、变异（≤10 条优先词条）、超频、引爆（不含跨阶段印记、熔炉印记、回声施放、Grand）；03：CBL 五层 + 深度闸门 + `α_flea`/`α_swoop`/`β_spire` 三种敌人 + 自动格挡。
- **P1（P0 通过全部验收后）**：拨片、磁锁多球、剩余词条钩子、`α_skink`/`β_matriarch`、手动格挡奖励。
- **P2（本版不做，仅留接口）**：跨阶段印记、熔炉催化印、宏共鸣、回声施放、机构预充能。
- 每个 P0/P1/P2 项标注涉及文件/符号数，蓝图合计 P0 的文件数与测试数。

---

### BLOCKER-13　验收口径复现 v15.1 的"Mock 盲区"（全部）

- 03 `B.11` 的验证是 import `damage_calc.js` 纯公式 + 自写 `softClamp`；**没有任何用例让真实 `Projectile → combat_system → enemy.takeDamage` 走一遍**，也没有断言 `game.roundDamage ≥ 1e6`。这与 postmortem 第一条（Mock 脱离真实引擎）同源。
- 01 T1/T7 是"无头 `DropBall` + mock game"；T11 写了"390×844 `hasTouch`"，但没写 **WebKit**（`retro-qa-gate` #172 要求 Playwright WebKit）；仅覆盖"研磨屏逐个装载"，没有战斗中晶弹遥测/格挡/技能坞 T3 满态截图。
- 02 T0 等价测试"逐项相等"未列比较字段，容易形同虚设。

**要求**：蓝图 §C 的四维矩阵必须包含：① 真实管线集成（`tests/validate_v154_e2e_damage.mjs`，用真实 `combat_system` 夹具走 R100 deep Boss 暴露回合，读 `game.roundDamage`）；② WebKit 390×844 十屏 + 新增三屏（研磨含新机构、晶弹遥测+格挡、T2/T3 技能坞）；③ 数值 Monte-Carlo（见下）；④ 机制（卡死模糊、乘区封顶、存档往返）。

---

## 三、W 级（不改须在蓝图标风险）

| ID | 内容 |
|---|---|
| W-1 | 01 退役 10 个静态件，会削弱 rare/common 货架多样性，且影响 `validate_pinboard_*` 现有断言；建议保留只做"不上架"，已在文档，复核测试 |
| W-2 | `stage_shop_catalog.js` `takeRandom` 使用 `Math.random`（01 §7.5）→ 借磨/回放不可重现，建议改 run RNG（成本小） |
| W-3 | 03 `crystalSilt` 让玩家伤害 ×(1−0.12×层)，叠加 `α_flea` 每回合 1 发 → 新手 R8 就可能被"减伤"惩罚；建议 R8–R12 不施加晶淤 |
| W-4 | 02 `autoUse=false`（保留超频）开关新增 UI；建议 P2 |
| W-5 | 真理之书需为所有新概念新增条目；按铁律 12 结构化渲染，先排期 |
| W-6 | 03 `formatDamageCompact` 的 `k/M/B` 与现有 UI 数字格式并存，需全局替换点清单（飘字、统计页、结算页、真理之书） |

---

## 四、对 Round 2 与蓝图的硬性验收要求（Monte-Carlo 与证明）

1. **数值 MC**（`03_combat_1m_calc.mjs` 扩展，种子化，10,000 局）：每局按 R1…R100 抽取各层 `U`（范围来自 01/02 硬上限，分布按档位），输出 R5/R15/R30/R60/R100 的 `roundDamage` 分位（P10/P50/P90）、过 1M 的概率与首次过线深度；deep 档 R100 `P(roundDamage ≥ 1e6) ≥ 0.5`、R60 目标值须在 03 中明示（≥0.5 或承认为 R≥75）。**R1–R5：所有档位与 v15.3 逐位相等。**
2. **早期零膨胀**：R3–R5 装满机构 vs 起始盘，击杀/回合增幅 ≤ +8%。
3. **机构物理 MC**：8（或 P0 的 5）个机构 × 2,000 种子 × 随机倾台：`p95 研磨时长 ≤ 12 s`，最大速度、位置全程有限，无隧穿穿过线段（子步进后）。
4. **存档往返**：研磨/战斗/敌方回合/熔炉四点，全字段表一致。
5. **WebKit 真机口径**：390×844 `hasTouch`，≥13 屏，`console.error=0`，`scrollHeight≤clientHeight`，每个新增元素 `rect` 零重叠，格挡可在 0.4 s 窗口外被自动辅助补足。

---

## 五、Round 2 流程

1. 三位架构师逐条回复 `BLOCKER-N`（"已改：文档§X" 或 "驳回：理由"），修订各自文档，**在文档顶部加 `Round 2` 变更表**，然后在看板 @red-team-auditor。
2. 红队 Round 2 仅核查：BLOCKER 闭合证据、接口字段名/公式 100% 对齐、复算附件可复跑。通过后合成 `05_v154_master_blueprint.md` 并 SIGN-OFF。
3. 未回应的 BLOCKER 视为未闭合，不进蓝图。

---

## 六、Round 2 / 3 复审结论（追加）

复审过程中新发现并已闭合的 5 项（记为 R2-A…R2-F，均已在三稿与 05 落位）：

| ID | 新攻击面 | 闭合证据 |
|---|---|---|
| R2-A | 单一 `H(d)` 用典型档标定后套给所有人 → R30 低投入 0.26× 旧版（撞墙） | 改为 `H(d,τ)` 四档、τ0≡旧版、下界标定 + 硬钳 `H_k ≤ Π(下界)`；R6–R100 全扫描最小 **1.000×**、边界最小 **1.014×** |
| R2-B | e2e 直接注入 `pin=4/cat=4/od=12`，只证消费端 | `Upc` 换生产方 p95 曲线；新增 B-7 逐档核算（反应 id 数 / 拦截次数 / 耗弹）；e2e 改真实驱动器 |
| R2-C | 03 已换硬钳，02 仍引用 `softClamp` 与旧有效值 | 02 全文零 `softClamp`，值统一为 03 硬钳结果 |
| R2-E | τ 档若在中点标定，会在每个档位边界形成「买第一个模块就被罚」的投入悬崖 | 下界标定 + `H_k ≤ Π(下界)`：跨档回到 1.00×，档内单调上升（锯齿） |
| R2-F | OD（进而 1M）物理不可达：晶弹供给被夸大 7×、自动格挡依赖初始为 0 的 `playerShield`、拦截还吃同一批弹药 | 供给改 1.4 发/敌/波（R100=5 发）；拦截三路记账；R100 deep 耗弹 17%、净额 **1.82M**；净额下降后仍 ≥1M |

复审裁决（已由 02/03 接受并写入各自文档）：**DECISION-1** `BM(d,τ)` Boss 血量曲线入 P0（R40–R100 typ 3.00 / deep 2.00 回合）；**DECISION-2** 拦截引擎泛化为「任意 defense tag 技能」，`ratio:3` 只记共鸣、晶片伤害独立。

**终审结论**：13 个 BLOCKER + 5 个复审项全部闭合，无遗留阻断项。`03_combat_1m_calc.mjs` → `ASSERT OK`，`validate_v151_scoring_scale.mjs` → 6/6。蓝图见 [05_v154_master_blueprint.md](./05_v154_master_blueprint.md)。
