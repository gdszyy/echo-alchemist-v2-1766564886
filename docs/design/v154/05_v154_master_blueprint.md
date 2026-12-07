# V15.4 · 05 主蓝图（Master Blueprint）· 定稿

> 合成人：`red-team-auditor`（对抗审计 + 蓝图合成）｜输入：`01_pinball_modules_proposal.md`(R2)、`02_skill_synergy_proposal.md`(R3)、`03_combat_1m_and_living_enemies_proposal.md`(R4)、`04_red_team_adversarial_audit.md`
> 复算基线：`node docs/design/v154/03_combat_1m_calc.mjs` → exit 0 / `ASSERT OK`；`node tests/validate_v151_scoring_scale.mjs` → 6/6 PASSED。
> 本文是实施轮的唯一入口。01/02/03 三稿与本文冲突时，**以本文为准**；本文未记载的细节回查三稿。
> 约束：本轮无任何 `src/` 改动；本文件只写 `docs/design/v154/`。

---

# 0. 一页结论

1. **一个乘区管线，五个生产方，一条元数据契约**。伤害只在一处复利（`enemy.takeDamage` 之前），每段伤害带 `damageMeta` 决定乘不乘、乘哪几层；`round` 深度闸门 + 上游硬上限双重夹取，`R1–R5` 全层恒 1.00（与 V15.3 逐位一致）。
2. **"100 万"是一个四条件声明**，不是普遍承诺：`(i) R ≥ 68`、`(ii) 五层填充 ≥ 0.75`、`(iii) T2+ 且卡组含 ≥1 个防御词条技能（拦截引擎）`、`(iv) Boss 破绽回合`。`typ` 档永不过线（R100 ≈ 25 万），这是设计而非缺陷。
3. **不惩罚不投入的玩家**：`H(d,τ)` 的 τ0 列 ≡ 旧值；τ 档在**下界**标定并硬钳 `H_k ≤ Π(下界)`，因此任意填充率下 `伤害/血量 ≥ 1.00×` 旧版（[6,100] 全扫描实测最小 **1.000×**、档位边界最小 **1.014×**），跨档是锯齿不是悬崖。
4. **物理可达性纳入验收**：每层上限都来自生产方硬上限，B-7 逐档核算「要几个反应 id / 几次拦截 / 耗几发弹药」，并要求真实驱动器（非注入）复现。
5. **P0 可独立成立**：5 机构 + 4 层技能 + CBL 五层 + 3 敌 + 自动格挡，16 个文件（2 新），12 个测试文件 + WebKit 13 屏。拨片/磁锁/脉冲/复制/跨阶段印记/宏共鸣全部在 P1/P2。

---

# Part A · 统一架构与精确文件/符号改动计划

## A.1 分层与数据流

```mermaid
flowchart TB
  subgraph GRIND["研磨阶段（钉盘）"]
    PB["01 机构物理<br/>src/pinball_mechanisms.js"]
    LG["账本 game.pinballLedger<br/>研磨结束一次性提交"]
  end
  subgraph SKILL["战斗阶段 · 技能"]
    SP["02 Skill Cast Pipeline<br/>src/combat/skill_synergy.js"]
    OC["超频 / 共鸣爆发"]
  end
  subgraph DMG["战斗阶段 · 伤害"]
    SNAP["出膛快照 projectile.cbl{pin,cat,od,depth}"]
    CBL["03 CBL 五层硬钳<br/>damage_calc.js"]
    TD["enemy.takeDamage"]
  end
  subgraph ENEMY["战斗阶段 · 敌人"]
    CE["03 活体晶石敌 game.enemyProjectiles"]
    CR["crystalResonance 唯一入口"]
  end
  PB -->|pinboardComboMult| LG
  LG -->|pinboardSpChargeBank| OC
  LG -->|pinballCrystalBank| CR
  OC -->|skillCatalystMult| SNAP
  SP -->|damageMeta origin=skill| CBL
  CE -->|击落/格挡/反射| CR
  CR -->|U_od| SNAP
  SNAP --> CBL --> TD
  SP -->|拦截/反射| CE
```

**三个单向数据流，禁止逆向自乘**

| 流 | 方向 | 字段 | 语义 |
|---|---|---|---|
| 收益流 | 研磨 → 战斗 | `pinboardComboMult` → `pinboardResonanceSnapshot`；`pinboardSpChargeBank` → `skillOverclock`；`pinballCrystalBank` → `crystalResonance` | 生产端只写银行/倍率，消费端只读快照 |
| 乘区流 | 战斗 → 伤害 | `projectile.cbl`（出膛快照） + `rxn/vuln`（命中时读取） | 一把子弹的乘区在出膛瞬间冻结，施放技能不改已在飞的子弹 |
| 反制流 | 技能/子弹 → 晶弹 | `combat_crystalShot_reflect()` → `combat_addCrystalResonance()` | 唯一反射入口 + 唯一共鸣写入口，调用方不得再 `+=` |

## A.2 单一事实源（SSOT）常量表

| 常量 | 位置 | 值 / 口径 | 不可出现在别处 |
|---|---|---|---|
| `CONFIG.pinball`（机构力学、看门狗、账本、子步进） | `src/config.js` | 见 01 §6；新增 `substepPx: 6.5`、`p95BudgetMs: 12000` | 机构冲量/上限一律读它 |
| `CONFIG.skillSynergy`（阶位、超频、催化、预算系数 2.5） | `src/config.js` | 见 02 §11.1 | 预算系数只允许 2.5 |
| `CONFIG.balance.v154Compound`（五层 capMax、`Upc`、`H(d,τ)` 节点表、τ 规则、溢出、`BM(d,τ)`） | `src/config.js` | 见 03 §B.3；`BM(d,τ)` 节点表，`BM(d≤5)=BM(τ0)=8.5`，最大放大 23.676× | 所有层 cap/血量/倍率只在此 |
| `CONFIG.balance.livingEnemies`（原型、供给、格挡、共鸣、晶淤） | `src/config.js` | 见 03 §A.8；`shotsPerEnemyPerWave` 按原型 | 晶弹速度/寿命/上限 |
| 层键 | 全仓 | `'pin' \| 'cat' \| 'rxn' \| 'vuln' \| 'od'`（别名 `pinboard`→`pin`、`skillCatalyst`→`cat` 仅解析用） | UI 不得自定义第三个名字 |
| UI 展示名 | `ui/hud.js` 映射表 | 连击共鸣 / 技能催化 / 反应升阶 / 破绽 / 晶能超载 | — |

## A.3 唯一伤害管线（数学定义，与 `03_combat_1m_calc.mjs` 同一公式）

$$
D_{\text{final}} = \operatorname{clampHit}_{d,\tau}\Big( D_{v12}\cdot S_{\text{silt}}\cdot \prod_{k\in\{\text{pin,cat,rxn,od}\}} M_k \cdot M_{\text{vuln}} \Big),\quad M_k=\min\big(\max(1,U_k),\ \mathrm{cap}_k(d),\ \mathrm{Upc}_k(d)\big)
$$

- `cap_k(d) = 1 + (capMax_k − 1)·s(d)`，`s(d)` = 对数爬坡 `^1.5`，`d ≤ 5 ⇒ 0`（全层 1.00）。
- `Upc_k(d)` = 生产方硬上限（下表 A.4），**只降不升**。
- `M_vuln`：未暴露 = 1；暴露 = `max(1.35, min(cap_vuln(d), 1.35·(1+0.25·m)))`，`m` ∈ {0,1,2} 为本弹命中当前 `profile.attrs` 的属性数，**替换**既有 `exposedDamageMult` 而非叠乘。
- `clampHit` = `round(min(1e12, 40·HP_c(d,τ), max(0, finite(x))))`（安全阀；**不做单发 1M 承诺**）。
- `HP_c(d,τ) = ⌊calcRoundBaseEnemyHp(d) · H(d,τ)⌋`；`calcRoundBaseEnemyHp` 保持原样，新增 `calcCompoundRoundEnemyHp`。`H(d,0) ≡ 1`。

## A.4 五层：生产方、硬上限、采样时刻、重置

| 层 | 上游字段 `U` | 生产方（硬上限 `Upc`） | 采样 | 重置 |
|---|---|---|---|---|
| `pin` | `game.pinboardResonanceSnapshot` = 研磨提交的 `pinboardComboMult` | 01 §5.3 p95 曲线：R1–5 **1.00**、R6 1.11、R15 1.45、R30 1.95、R60 3.05、R100 3.75（绝对上限 4.0） | 出膛快照 | `phase_startCombatPhase` 写一次；下次研磨前保留 |
| `cat` | `game.skillCatalystMult` | 02 §4.4：R1–9 **1.00**（T1 无乘区）、R10–19 ≤2.5、R20+ ≤3.60（Grand 6.0 → P2） | 出膛快照（爆发窗按出膛计数） | 每玩家回合 |
| `rxn` | `1 + 0.5·enemy._rxnEscalation` | 03：`1 + 0.5·min(8, 弹药可用反应 id 数)`；id 池 = 7 基础 + `infusion_<element>`（整体算 1） | 命中时 | 敌方回合开始（逐敌人） |
| `od` | `1 + 0.35·game.crystalResonance` | 03：`crystalResonance ≤ 12`；**R100 deep 可达 9 点**（2 技能拦截 6 + pin 银行 2 + 1 发击落 1.2）→ U_od 4.00 | 出膛快照 | 回合末 `floor(×0.5)`，`pinBank` 清零 |
| `vuln` | `1.35·(1+0.25m)` | 03：暴露 + 属性对位；`crystalFracture` 只吃地板 1.35 | 命中时 | 跟随暴露 |

> [!IMPORTANT]
> `od` 的可达性依赖 02 的拦截引擎（DECISION-2，已落地）：**任意 `defense` tag 技能**（7 个技能 + `lightning_shield` 词条）在 T2 释放后设 `parryWindow{remaining:2+skillLevel}`，每次格挡 → `combat_crystalShot_reflect(source:'skill', ratio:3)`，每回合 ≤2 次、**不耗弹药**。
>
> `ratio:3` **只进共鸣记账，不放大晶片伤害**（晶片 = `shardXCoeff 0.15×HP_c` 的 X 段 + `shardPCoeff 0.5×均命中` 的 P 段，两者与 `ratio` 无关），否则反射会变成第六个伤害源。连带：共鸣爆发开启阈值「本回合反射」由 **3 发降为 2 发**（`burst.openReflects = 2`），因为 3 在新的 ≤2 次/回合上限下不可达。
>
> 若该条被删，`Upc_od` 必须降到 3.1、1M 声明失效——这是硬依赖，已写进 §C.4 的 MC 场景与门禁。

## A.5 `damageMeta` 唯一契约（取代 `_skillOrigin` / `alreadyCompounded` / `_cblOrigin` / `_noReflect`）

```js
damageMeta = {
  origin: 'bullet' | 'skill' | 'shard' | 'dot' | 'derived' | 'percentHp' | 'enemyShot' | 'enemy',
  compounded: boolean,        // true = 上游已复利，不再乘
  exemptX: boolean,           // true = 按 maxHp 百分比计伤，豁免 CBL
  shotId: number | null,      // 子弹类必填；技能类为 castSeq
  sourceId: string | null,    // 技能为 `skill:<id>`
  cbl: { pin, cat, od, depth } | null,   // 出膛/施放时快照
}
```

| origin | 乘哪些层 | 备注 |
|---|---|---|
| `bullet` | `pin·cat·rxn·od·vuln` | 用 `projectile.cbl` 快照 + 命中时 `rxn/vuln` |
| `skill` | `pin·rxn·od·vuln`（**不乘 cat**） | 02 全部管线伤害；`chamberDamage = estimateRecipeExpectedShotDamage(ammoQueue[0])`（CBL 之前） |
| `shard` | P 段同 `bullet`，X 段豁免 | `_crystalShard` 不可再反射 |
| `derived` | 若上游已复利 `compounded:true` → 不乘；否则乘来源账本 `M`，只乘一次 | 链雷递归、棱镜反应、十字火环、剑痕、星落、瘟疫爆裂 |
| `dot` | `enemy._cblDotMult = sqrt(施加时 M_normal)`，回合末 ×0.5 | 毒/燃烧/焦土 |
| `percentHp` / `enemyShot` / `enemy` | 1（豁免） | 聚变、冰脆、处决、晶片 X 段、敌伤 |

**溢出连锁**：击杀溢出 `ok = D_final − hpBefore`，把 `min(0.3·ok, target.maxHp)` 传给 2 格内最近存活敌人，标记 `origin:'derived', compounded:true`，只传 1 跳。

## A.6 精确文件 / 符号改动计划（P0，16 文件 = 14 改 + 2 新）

| # | 文件 | 符号 | 改动 | 归属 |
|---|---|---|---|---|
| 1 | `src/config.js` | `CONFIG.pinball`（新） | 机构力学/子步进/看门狗/账本常量 | 01 |
| 2 | 同上 | `CONFIG.skillSynergy`（新）、`SKILL_DB[].tags` | 阶位/超频/催化/预算 2.5；技能标签只加字段 | 02 |
| 3 | 同上 | `CONFIG.balance.v154Compound`（新）、`CONFIG.balance.livingEnemies`（新） | 五层/`Upc`/`H`/τ/`bossMult`/溢出；晶石敌与格挡 | 03 |
| 4 | `src/pinball_mechanisms.js`（**新**） | `phase_pinballResetRuntime / Tick / StepHold / OnSlot / OnMechContact / Watchdog / ReleaseLocks / Award / CommitLedger`，`phase_canSpawnBalls` | 机构逻辑全部集中；运行态挂 `game._pinballRuntime`（不存档） | 01 |
| 5 | `src/pinball_modules.js` | `MODULE_DEFS`（+5 机构，P1 +3）、`makeMechPeg`、`enforceCirclePegSpacing`、`applyModulePegStates`、`calcModuleSlotRect`（不改语义）、`retired` 标记 | `type:'mech'` 不入 pegStates/同化/融合；10 件只退役上架 | 01 |
| 6 | `src/entities.js` | `DropBall` 构造器、`update()` 子步进 + K1–K4 钩子、`isCollectiblePegType`、`SpecialSlot.tickOwner`、`skill_point` 分支 | `angularVel=0`；`_mechHold/_mechCd/_mechUses/_mechAirtime/payoutMuted`；额外球对资源槽只被动 | 01/02 |
| 7 | `src/game_phase.js` | 研磨开始/收集循环/结算/会话工厂/特殊槽播撒 | 调 `phase_pinball*`、`phase_canSpawnBalls`、`infusions:[]`、`recipe.infusedRounds` | 01 |
| 8 | `src/data/stage_shop_catalog.js` | `buyableModules`、`moduleIds`、`takeRandom` | `!retired` 过滤；分档上架；`runRng` | 01 |
| 9 | `src/combat/skill_synergy.js`（**新**） | `runSkillPipeline`、`getSkillSynergyTier`、`computeSkillCatalystMult`、`RUNEWORD_SKILL_HOOKS`、`FORM_CATALYSTS`、`clampFinite` | 4 段管线 + 钩子表；纯函数可单测 | 02 |
| 10 | `src/combat_system.js` | `combat_activateSkill`、`combat_skillCharge_onHit/onBreak/onShot`、`combat_skillOverclock_add`、`combat_skillSynergy_onEnemyTurnStart`、`combat_updateEnemyProjectiles`、`combat_crystalShot_reflect`、`combat_addCrystalResonance`、`combat_applyProjectileInfusion`、`combat_getEffectiveLayerMult`、`combat_getCompoundBreakdown`、`combat_getChamberDamage`、`combat_recordDamage` 入口守卫 | 管线入口 + 唯一反射/共鸣入口 + UI 查询 | 02/03 |
| 11 | `src/combat/damage_calc.js` | `calcCompoundDepthRamp / LayerCap / EffectiveCap / LayerMult / VulnMult / HpScale / RoundEnemyHp / clampCompoundHit`、`evaluateSlowMotionGate({hpScale})` | CBL 纯函数；`hpScale` 默认 1（旧路径不变） | 03 |
| 12 | `src/combat/collision.js` | `collideProjectileVsCrystalShot`、`collideBeamVsCrystalShot` | 纯函数，可单测 | 03 |
| 13 | `src/entities/enemy.js` | `_selectTurnIntent`（`crystal_volley`）、`_fireCrystalVolley`、`_livingMove_phaseHop/_swoop`、`takeDamage` 前 CBL 挂点 | 复用 telegraph 状态机与 `playerShield` | 03 |
| 14 | `src/projectile.js` | 构造时写 `this.cbl`、`damageMeta`；`enemyShot` 跳过敌人碰撞 | 快照时刻唯一 | 03 |
| 15 | `src/spawn_system.js` | `spawn_trySpawnLiving(d)`、`calcCompoundRoundEnemyHp` 接入 | 晶石敌转化与血量 | 03 |
| 16 | `src/game_system.js` | `sys_saveRunState`/`sys_loadRunState`、`_sys_hasRunSaveBlockers`、`combat_beginRound`、回合开局 SP 段、`combat_addCrystalResonance` 排空 `pinballCrystalBank` | 存档门禁 + 快照写入 + 银行兑换 | 01/02/03 |
| 17 | `src/ui/hud.js` | `ui_renderMobileCombatDock`、格挡按钮 + 共鸣环、连击芯片、技能指南「联动」分区 | 战斗坞与研磨 HUD | 02/03 |
| 18 | `src/ui/progressive_disclosure.js` | `SKILL_SYNERGY_T1/T2/T3` | 每阶 1 条 Toast | 02 |

> P1：`alchemy_flipper_*`、`magnet_lock_module`、`triple_bumper_module`、词条脉冲、复制催化、`α_skink`、`β_matriarch`、完美格挡点按奖励、百万横幅、CBL 分解面板行、全局数字格式替换、真理之书条目。
> P2（只留字段名，默认关闭）：宏共鸣 6.0、回声施放、钉盘回响印、熔炉催化印、机构预充能、超频保留开关。

## A.7 唯一持久化字段表（QA 铁律 10）

| 字段 | 所有者 | 新局 | 重置 | 读档默认 / 校验 | 允许存档点 |
|---|---|---|---|---|---|
| `pinboardComboMult` | 01 | 1.0 | 每次研磨开始置 1.0 | 非有限或 ∉[1,4] → 1.0 | 全部 |
| `pinboardSpChargeBank` | 01 写 / 02 兑换 | 0 | 新局 | 缺失/非有限 → 0；clamp [0,2] | 全部 |
| `pinballCrystalBank` | 01 | 0 | 每次研磨结算后清零 | clamp [0,2] 整数 | 全部 |
| `crystalResonance` / `crystalResonancePinBank` | 03 | 0 / 0 | 回合末 ×0.5 / 清零 | 0 / 0 | 全部 |
| `crystalSilt` | 03 | 0 | 回合末清零 | 0 | 全部 |
| `pinboardResonanceSnapshot` | 03 | 1 | `combat_beginRound` 写一次 | 非有限/≤1 → 1 | 战斗阶段 |
| `skillOverclock{charges,gainedThisRound,lastGainRound,jackpotRound}` | 02 | 全 0 | `gainedThisRound` 每回合清零 | 缺失 → 0；`charges` clamp `capByTier[tierPeak]` | 全部 |
| `skillSynergyTierPeak` | 02 | 0 | 新局 | 缺失 → 由 `round`/`bossDefeatedLog` 重派生 | 全部 |
| `catalystStacks` / `resonanceBurst{active,shotsLeft,bonus,openedTurn}` / `skillTurnState` | 02 | 0 / 关闭 / 0 | 敌方回合开始 | 非法 → 默认（记 malformed） | `combat_idle` |
| `parryWindow{remaining,expiresAtEnemyTurnEnd}` | 02 | null | 敌方回合结束 | null | `combat_idle` |
| `moduleInstance.mechState{v:1,dropTargets[3],bankCompletions}` | 01 | 默认 | 落靶复位后保留进度 | 非法回退默认 | 全部 |
| `enemyProjectiles`（**只存 `telegraph`**） | 03 | [] | 回合末快进结算 | [] | 战斗阶段 |
| 敌人 `_livingArchetype/_livingCooldown/_spireCharge/_rxnEscalation/_rxnIds/_cblDotMult/crystalFractureTurns` | 03 | 0/空 | `_rxn*` 敌方回合清零 | 0/空 | 全部 |
| `_pinballRuntime` / `pinballLedger` | 01 | — | — | **不存档** | — |
| `_skillSynergyLock` | 02 | false | 管线结束 | **不存档**；true → 拒绝存档 | — |

**存档门禁**（`_sys_hasRunSaveBlockers`，任一为真则 `sys_getRunSavePoint()` 返回 null）：`enemyProjectiles` 有 `flight/reflected`、晶片在飞、格挡慢放进行中、存在 `_mechHold` 球、落靶复位待执行、`_skillSynergyLock`、`resonanceBurst.active`。

## A.8 事件总表

| 事件 | 发布者 | payload | 监听者 |
|---|---|---|---|
| `pinboard:ledger-committed` | 01 | `{comboMult, spCharge, crystalResonance, jackpots, multiballs, round}` | HUD、真理之书统计 |
| `pinboard:jackpot` | 01 | `{moduleUid, slotIdx, round, n}`（每次研磨 ≤2） | 02（每回合首个 → +1 超频） |
| `pinboard:multiball` | 01 | `{extra, round}` | HUD |
| `cbl:million` | 03 | `{round, roundDamage, breakdown}`（每局一次） | HUD 横幅（P1） |
| `crystal:resonance` | 03 | `{value, source, gain}` | HUD 共鸣环 |

## A.9 实施顺序（每步都必须可独立回滚）

1. **S1 基础设施**：`config` 三块常量 + `damage_calc` 纯函数 + `03` 的断言测试（开关默认 `false`，行为零变化）。
2. **S2 CBL 上线**：`damageMeta` + `projectile.cbl` + `takeDamage` 前挂点 + `combat_getEffectiveLayerMult`；跑 `validate_v154_compound_burst` + R5 对拍。
3. **S3 敌人**：`enemyProjectiles` + 3 原型 + `combat_addCrystalResonance` + 自动格挡；跑 `validate_v154_crystal_enemies`。
4. **S4 机构**：`pinball_mechanisms.js` + 4 钩子 + 子步进 + 看门狗 + 生球闸门 + 账本；跑 `validate_v154_pinball_mechanisms`（T1–T12）。
5. **S5 技能**：`skill_synergy.js` + 管线 + 超频 + 爆发 + 10 条变异 + 5 个引爆；跑 T0 对拍 + 机制 + e2e。
6. **S6 存档/HUD**：持久化表 + 门禁 + 战斗坞/芯片/格挡按钮 + WebKit 13 屏。
7. **S7 数值终校**：`03_combat_1m_calc.mjs` 与真实管线各跑一次，两套数字差 ≤2%，否则阻断发布。

**回滚开关**（全部默认 true，任一置 false 即回到 V15.3 行为）：`CONFIG.balance.v154Compound.enabled`、`CONFIG.skillSynergy.enabled`、`CONFIG.pinball.mechEnabled`、`CONFIG.balance.livingEnemies.enabled`。

---

# Part B · `390×844` 暗黑炼金 UI 规格（遵守 V15.1 十二条铁律）

## B.1 几何基线（全部由 `getCombatPlayfieldMetrics(390,844)` 推出，禁写魔法数）

`H=844 > COMPACT_HEIGHT_BREAKPOINT(720)` → `isCompact=false`：`dockHeight=108`、`bottomReserve=116`、`clearance=8`、`cannonBaseR=32`。

| 锚点 | 值 | 来源 |
|---|---|---|
| `topSafeH` | 36 | `SAFE_AREA.TOP_BAR_H` |
| `cannonX / cannonY` | 195 / 688 | `W/2`、`H−116−8−32` |
| `defeatLineY` | **646** | `cannonY − 32 − 10` |
| `cannonRect` | 163, 656, 227, 720（64×64） | metrics |
| `feedRailBand` | y 720–736；导轨 x 157.2 / 232.8 | metrics |
| `breechWindow` | cy 688，orbR 14，LCD 704–718 | metrics |
| `dockRect` | y 736–844（108） | metrics |
| 格挡区高度 | `clamp(round(defeatLineY×0.19), 84, 120)` = **120**（`375×667` 时 = **92**） | 新增 `parryZonePx` 公式（铁律 8） |
| 战场可玩高 | 36 → 646（610） | — |

## B.2 战斗屏槽位图（唯一权威，任何新元素必须落在这里）

| 元素 | 矩形（x1,y1,x2,y2） | 尺寸 | 约束 / 冲突 |
|---|---|---|---|
| 顶栏 HUD | 0,0,390,36 | 36 | 不新增行；共鸣计数并入格挡按钮外环 |
| 敌弹 / 晶片 | 战场内 | 视觉 ≥18px | 品红系 + 形状编码 |
| 格挡区渐变带 | 0,526,390,646 | 120 | 有晶弹临近才 α>0；`pointer-events:none` |
| 格挡按钮（常驻占位） | **83,656,147,720** | 64×64 | 与炮台左边距 16、与左导轨 10.2、与坞 16；不跳变 |
| └ 共鸣环（12 段弧） | 按钮外环 −6px | 环宽 4 | 与晶淤角标同区不重叠 |
| └ 晶淤角标 | 按钮左上 −8,−8 | 14×14 | 层数 1–3 |
| 炮台 / 炮膛 | 163,656,227,720 | 64×64 | 单球居中（既有） |
| 备弹轨 | 720–736 | 16 高 | Twin-Rail 对齐 157.2/232.8 |
| 战斗坞 | 0,736,390,844 | 108 | 现有 `.mcd-sp-box` / `.mcd-skill-btn` 结构 |
| └ 超频菱形 | `.mcd-sp-box` 内 SP 宝石下方同列 | 10×10（旋转 45°） | T0 `display:none !important`；≤3 枚 |
| └ 共鸣爆发行 | `.mcd-sp-box` 末行 | 11px 单行 | 预留高度（`visibility` 切换，不跳变） |
| └ 变异图标 | `.mcd-skill-top` 行内文档流 | 12×12 | 按钮本体不得 `flex-col` |
| 百万横幅（P1） | 0,300,390,420 | — | 3 s 自动消失，不遮格挡按钮 |

**像素空洞检查**：`83..147 × 656..720`（按钮）与 `163..227 × 656..720`（炮台）之间 16px；与 `dock 736+` 之间 16px；与导轨 `x<157.2` 之间 10.2px。**零重叠**，由 §C.1 断言。

## B.3 研磨屏槽位图

画布 390 宽、`moduleCols=5`、`sideMargin=23`、`spacingX=0` → 单格 **68.8**；`topY=60`、`bottomMargin=80`、`rows=3` → 格高 **234.7**（`375×667` 时 175.7）。

| 元素 | 矩形 | 规则 |
|---|---|---|
| 顶栏（既有） | 0,0,390,36 | 不变 |
| 连击芯片 | **263,38,367,52**（104×14） | 12px 粗体；`combat_getEffectiveLayerMult('pin')`，R1–5 只显示「连击 N」不显示倍率；盘上无机构不绘制 |
| spCharge 细条 | 327,54,367,57（40×3） | 与芯片同列右对齐；仅机构存在时出现 |
| 模块区 | 23,60,367,764 | 15 槽；编辑器单格 68.8×234.7 ≫ 44pt |
| 接球轨 / 底部 | 764,844 | 既有 |

**净通道不变量**：任意机构构件间隙 ∈ `{0} ∪ [15.8, ∞)`（0 = 熔接）。T8 逐构件断言，禁止 `0 < gap < 15.8`（V 形楔死点唯一来源）。

## B.4 调色板（形状编码 + 色相分工，禁用列表）

| 语义 | 色 | 形状 / 编码 |
|---|---|---|
| 机构（研磨） | 黄铜 `#b8863b` + 暗铁 `#2a2233` + 激活紫 `#a855f7` | 帽/裙/条/靶牌圆角矩形 |
| 机构大奖 | 金白 `#fff7d6` | 呼吸光带 + 2px 倒计时 |
| 敌弹（晶石） | 品红系 `#f0abfc / #e879f9 / #d946ef` | **按原型分形状**：细菱形 / 三角 / 六边形（不靠色相） |
| 超频 | 铂白 `#f8fafc`（空槽 `#334155`） | 菱形 |
| 元素（保留原义） | 冰青 `#67e8f9`、火橙 `#fb923c`、雷黄 `#facc15`、毒绿 | 只用于元素语义 |
| 禁用 | 机构不得用 `#67e8f9/#facc15/#f0abfc/#e879f9/#f59e0b`；敌弹不得用元素色/黄铜；UI 强调色不得用 `#fbbf24`（与雷黄近似） | 由静态扫描器断言 |

**可读尺寸底线**：交互元素 ≥44×44；文字 ≥11px（战斗坞）/ ≥12px（画布浮字）；装饰元素 ≥10px（超频菱形），**任何可读文本 <12px 一律失败**。

## B.5 十二铁律 → 本版强制实现项（逐条对应）

| 铁律 | 本版落点 | 闸门 |
|---|---|---|
| 1 禁 `<button>`+`flex-col`+`.truncate` | 技能按钮内容包 `<span class="mcd-skill-stack">`；变异图标走 `.mcd-skill-top` 文档流 | 静态扫描 + `scrollHeight ≤ clientHeight+2` |
| 2 `px-kit-ready` 同级护盾 | 新增机构卡/格挡按钮一律 `border-image:none !important` + `box-sizing:border-box` | 特异性 `(1,6,2)+` 断言 |
| 3 前后景成对 | `.active` 变更 `background` 必须同时给 `color` + `border-image:none` | AST 对断言 |
| 4 隐藏必须 `display:none` | 超频容器 T0、无机构时的芯片；`.marble-preview-hidden` 既有修复保持 | `opacity:0` 且占位 → 失败 |
| 5 窄屏卡片锁 `flex:0 0 auto` + `min-height` | 机构商店卡、技能按钮、2×2 工坊席位 | `rect.height≥28`（CTA ≥44） |
| 6 全站 `?v=` 与 `sw.js` 单调一致 | 本轮新增 CSS/JS 全部带同一 `?v=` | `matchAll(/[?&]v=/g)` 全量比对 |
| 7 旧渲染单向门控 | 旧 `drawReloadTransfer/drawFeed/drawShopControl` 保持已门控；机构新增绘制全部走新分支 | 调用点静态检查 |
| 8 几何锚点同源 | 格挡按钮/格挡区/芯片/镜像锚点全部来自 `getCombatPlayfieldMetrics()` / `calcModuleSlotRect` | 禁止字面量坐标 |
| 9 废弃入口全链路拔除 | 10 个静态件只从商店/卡包下架，不由隐式布尔遮盖 | 货架生成断言 |
| 10 核心状态单源 | §A.7 表；`unlockedSlots`/`slotCount` 六处基线一致（V15.1 已修，保持） | 读档往返 |
| 11 WebAudio 互斥 | 新音效（机构撞击、晶弹预警 200Hz、格挡）一律走 `safeSetTarget` | Chromium/WebKit `console.error=0` |
| 12 沙盘留白与图文单源 | 真理之书新增词条结构化渲染；导语不重复正文 | 人工 + 结构断言 |

## B.6 13 屏 WebKit 验收清单（`390×844` `hasTouch`，并跑 `375×667` 底线）

1. 工坊大厅 2×2 席位（无 18px 竖条）
2. 遗物选择三卡 + 确认按钮入屏
3. 研磨钉盘：含 3 个 P0 机构 + ≥2 类特殊槽散开
4. 弹射洞扣留瞬间（球停住 + 符文环 + 释放）
5. 炼金分馏仪（闸门/出货口/按钮零裁切）
6. 子弹替换两排卡（无腰斩、无巨型占位）
7. 战斗常态（顶栏无「进商店」、单球居中、双导轨对齐、底部零遮挡）
8. 战斗换弹瞬间（单球走弧线，无双球重叠）
9. **晶弹瞄准 + 格挡区 + 自动格挡 + 共鸣环**（新增）
10. **技能坞 T3 满态**（3 菱形 + 2 变异图标 + 爆发行，零溢出）
11. **百万飘字 + CBL 分解行**（新增，P1）
12. 真理之书目录/详情（分类胶囊高对比、卡片文字完整、①/②/③ 轮播）
13. 倍率熔炉 + 结算（Fever 条、倾台、头底实底固定）

**全量硬红线**：`console.error === 0`、`pageerror === 0`、HTTP ≥400 === 0、`documentElement.scrollHeight ≤ clientHeight`。

---

# Part C · 四维验收矩阵

> 说明：每一条都必须能给出「文件 + 断言 + 阈值」。任何一维失败即阻断发布，不接受"其余通过"折算。

## C.0 测试清单（P0 = 12 个新文件 + 3 个既有回归）

| # | 测试文件 | 形状 | 主维度 |
|---|---|---|---|
| 1 | `tests/validate_v154_compound_burst.mjs` | 纯公式（真实 `damage_calc.js`） | 数值 / 机制 |
| 2 | `tests/validate_v154_e2e_damage.mjs` | 真实 `Enemy→Projectile→collision→combat_system→takeDamage` | 功能 / 数值 |
| 3 | `tests/validate_v154_crystal_enemies.mjs` | 机制（晶弹/格挡/共鸣） | 机制 / 功能 |
| 4 | `tests/validate_v154_save_roundtrip.mjs` | 真 JSON 往返（5 个存档点） | 功能 |
| 5 | `tests/validate_v154_pinball_mechanisms.mjs` | T1–T12（含 10,000 球 MC） | 机制 / 功能 |
| 6 | `tests/validate_v154_pinball_geometry.mjs` | 净通道不变量 ×2 分辨率 | 机制 / 视觉 |
| 7 | `tests/validate_v154_pinball_e2e.mjs` | 真实 `Game` 全研磨链路 | 功能 |
| 8 | `tests/validate_v154_skill_synergy.mjs` | 机制（10 条变异/5 个引爆/预算/循环） | 机制 |
| 9 | `tests/validate_v154_skill_synergy_t0_parity.mjs` | R1–R5 真实管线逐位对拍 | 数值 / 功能 |
| 10 | `tests/validate_v154_skill_e2e.mjs` | 真实施放 → 出膛 → 命中 | 功能 |
| 11 | `tests/validate_v154_cat_reachability.mjs` | 真驱动 SP/超频/银行 200 回合 | 数值 |
| 12 | `tests/ui_v154_webkit_suite.mjs` | Playwright **WebKit** 13 屏 ×2 分辨率 | 视觉 |

既有回归必须继续全绿：`validate_v151_scoring_scale.mjs`（6/6）、`validate_pinboard_mechanisms.mjs`、`validate_pinboard_collection.mjs`。

## C.1 维度一 · 视觉（WebKit，真机口径）

| ID | 断言 | 阈值 | 载体 |
|---|---|---|---|
| V1 | 13 屏截图 + 人工 inspect | 每屏保存 390×844 与 375×667 两版 | `tests/ui_v154_webkit_suite.mjs` |
| V2 | 整页无滚动 | `scrollHeight ≤ clientHeight`、`scrollWidth ≤ clientWidth` | 同上 |
| V3 | 所有可见卡片/CTA 入屏 | `top ≥ 0 && bottom ≤ innerHeight && right ≤ innerWidth` | 同上 |
| V4 | 文字不被压扁 | 文本容器 `clientHeight ≥ 12 && scrollHeight ≤ clientHeight+2` | 同上 |
| V5 | 零重叠 | 同层兄弟元素包围盒交集面积 ≤ 1px²；重点是格挡按钮 ↔ 炮台 ↔ 导轨 ↔ 战斗坞 | 同上 |
| V6 | 色相分工 | 机构像素不出现元素四色；敌弹不出现元素色；超频菱形 ≠ 雷黄 | 静态扫描 + 采样 |
| V7 | 可读元素 ≥10px、文本 ≥11px | `getBoundingClientRect` | 同上 |
| V8 | 无新触控热区（研磨） | 研磨屏可点元素数量与 V15.3 相同 | DOM 计数断言 |

## C.2 维度二 · 功能（真实流程，非 mock）

| ID | 场景 | 断言 | 载体 |
|---|---|---|---|
| F1 | 研磨：买机构 → 编辑摆放 → 落球 → 结算 | `attemptComplete` 被调用、`ammoQueue` +1、`recipe.infusedRounds` 落到真实 recipe、无 `_mechHold` 残留 | `validate_v154_pinball_e2e.mjs` |
| F2 | 弹射洞灌注 | 会话有元素 → 1–2 条 `infusedRounds{element,level≤3,shots:2}`；前 2 发弹体带 `projectile.infusion` | 同上 |
| F3 | 多球（P1） | 额外球对 11 个资源槽零激活；SP/连射/灌注增量 = 0 | T4 |
| F4 | 技能释放 → 出膛 → 命中 | 技能伤害 `origin:'skill'` 且**未乘** `cat`；爆发窗 2 发内 `projectile.cbl.cat` = 开窗值，第 3 发回落 | `validate_v154_skill_e2e.mjs` |
| F5 | 拦截引擎 | 任意 defense 技能 → `parryWindow.remaining = 2+lv`；≤2 次/回合；`ratio 3`；0 弹药 | 同上 + `validate_v154_crystal_enemies.mjs` |
| F6 | 存档往返 | 研磨中/落靶复位/战斗回合/敌方回合/熔炉 五点 `save→JSON→load` 全字段一致；flight 态 `sys_getRunSavePoint()===null` | `validate_v154_save_roundtrip.mjs` |
| F7 | 旧档兼容 | 缺字段 → 默认值；行为与 V15.3 逐位一致 | 同上 |
| F8 | 回滚开关 | 任一开关 `false` → 该系统零行为差异 | 对拍测试 |

## C.3 维度三 · 机制（不变量与终止性）

| ID | 不变量 | 阈值 | 载体 |
|---|---|---|---|
| M1 | I1：`origin:'skill'` 伤害零充能/零 SP/零超频 | 连续释放 100 次，SP/超频无净增 | `validate_v154_skill_synergy.mjs` |
| M2 | I2：管线不可重入，`depth ≤ 1` | 调用深度 ≤2 | 同上 |
| M3 | I8：单次释放催化伤害（CBL 前）≤ `2.5 × chamberDamage × ocMult` | 任意构筑 | 同上 |
| M4 | 超频 ≤ `capByTier`，每回合获取 ≤2，银行 ≤2.0 | 10,000 随机序列 | 同上 |
| M5 | `M_k ∈ [1, min(cap_k, Upc_k)]` 且有限 | `[NaN,±Inf,−5,0,1e308,'12',{},null]` 输入全过 | `validate_v154_compound_burst.mjs` |
| M6 | 复利只乘一次 | 开关开/关，同一场景总伤比值 = Π 误差 ≤2% | `validate_v154_e2e_damage.mjs` |
| M7 | %HP 豁免 | `M_total=400` 时聚变伤害 = `floor(maxHp×0.10)` | 同上 |
| M8 | 蓄能甲反制 | `D_final=1e6` → `hpDamage ≤ 0.2·maxHp` | 同上 |
| M9 | 晶弹终止性 | 600 帧寿命；`β_spire` 碎晶不再分裂；晶片不可再反射 | `validate_v154_crystal_enemies.mjs` |
| M10 | 机构物理终止性 | 每球 ≤1800 帧入接球轨；子步进后无隧穿；`p95 研磨 ≤12s`、`p99 ≤20s`；活球 ≤6、额外球 ≤3/研磨 | `validate_v154_pinball_mechanisms.mjs` |
| M11 | 早期零膨胀 | R3–R5 装满机构 vs 起始盘：`E[currentHits]`、连射发数、属性数增幅 ≤ +8% | T9b（10,000 球 MC） |
| M12 | R1–R5 逐位相等 | `skillPoints/charge/activeSkills/敌 hp/roundDamage/伤害日志` 全等（唯一允许差异 `pinboardSpChargeBank`） | `validate_v154_skill_synergy_t0_parity.mjs` |

## C.4 维度四 · 数值（Monte-Carlo 与 1M 证明）

**MC 设计**（`03_combat_1m_calc.mjs`，seed 20261207，10,000 局）：每层 U 在其可达区间内按档位抽取并夹到 `min(cap, Upc)`；配方 ±15%；`m` 有 30% 概率 −1；15% 回合未触发破绽；`rxn` id 池由弹药元素决定；`od` 由「技能拦截 ≤2 + pin 银行 + 弹药击落」的可用值决定，并扣除弹药占用。

| N1 | 1M 声明（四条件） | R68 首过线；R100 deep 净额 **1.82M**（扣 1 发拦截）；MC `P(roundDamage ≥ 1e6) = 96.5%` | 必须同时给出四条件，禁止单独宣称"100 万" |
|---|---|---|---|
| N2 | R60 deep | 净额 **781.4k**（≥600k），不断言 1M | — |
| N3 | typ 永不过线 | R100 typ **251.8k**；`P(≥1M)=0%` | 产品需接受"deep 专属奖励" |
| N4 | 深度闸门 | R1–R5 全层 ≡1.00，与 V15.3 逐位相等 | — |
| N5 | 不惩罚不投入（τ） | `H(d,0) ≡ 1`；`f∈[0,1]` 步长 0.0025 全扫描 **R6–R100**：实测最小 **1.000×** 旧版（f=0）、**档位边界最小 1.014×**；断言阈值 `≥0.95` 且 `每边界 ≥1.00` | 断言已含于 `ASSERT OK` |
| N6 | Boss 节奏（**DECISION-1**，P0，已落地） | `BM(d,τ)` 节点表（τ0 与 d≤5 恒 8.5）使 **R40–R100 `typBoss = 3.00`、`deepBoss = 2.00`**（R6–R30 deep 亦 2.00、typ 2.96–3.21）；只加 Boss 血：`HP_c`/守门表/层上限/`clampHit` 不动；Boss 最大放大 23.676×（R60 τ1），1M 净额未回退 | 断言 `typBoss∈[2.5,3.5]`、`deepBoss∈[1.5,2.5]`、`BM(d≤5)=8.5` |
| N7 | 击杀/回合口径 | 一律 `min(估算, N=12)`；R6–R20 deep 清场 ≥1 回合 | — |
| N8 | 上限来源可核 | 每个 `Upc` 都能指回 01/02 文档表格行；e2e 用**真实驱动器**（不注入 U）复现 B-7 数值 | 达不到即 `producer unreachable` 失败 |
| N9 | 数值安全 | `HP_c ≤ 1e12`、`clampHit ≤ min(1e12, 40·HP_c)`、`roundDamage` 超 1e15 停累加并打 `cblOverflow` | — |

## C.5 发布门禁（按序，任一失败即停）

1. `node tests/validate_v151_scoring_scale.mjs` → 6/6
2. `node docs/design/v154/03_combat_1m_calc.mjs` → `ASSERT OK`
3. 12 个 `validate_v154_*` 全绿
4. WebKit 13 屏 + 两种分辨率，零红线
5. 真实管线 e2e 与 MC 数值差 ≤2%
6. 人工 3 分钟试玩：R1–R5 无任何新概念出现；R6 首次超频有 Toast；R8 首次晶弹有形状/预警；R68 首次百万有横幅

---

# 附录 · BLOCKER 闭合台账

| BLOCKER | 状态 | 证据 |
|---|---|---|
| 1 打不到 1M | **闭合** | `Upc` 全部回溯生产方；删除手填；1M 重定义为 `roundDamage`；过线 R68；MC 96.5% |
| 2 数字无意义 | **闭合** | Boss 只读深度+τ；溢出连锁 30%；击杀/回合 `min(,12)`；DECISION-1 修 Boss 1 回合死 |
| 3 早期滚雪球 | **闭合** | 01：`_mechAirtime` 冻结 + 属性上限 14；T9b ≤+8%；03：R6–R20 无清场 |
| 4 技能 × CBL | **闭合** | `damageMeta` 唯一契约；skill 不乘 cat；`chamberDamage` CBL 前；预算 2.5 |
| 5 死链 | **闭合** | 银行结转 1.0→1 枚；落靶单次 1.24；T1 无乘区；Grand→P2；灌注用 `infusion_<el>` |
| 6 共鸣多写 | **闭合** | `combat_addCrystalResonance` 唯一入口；01 只写 `pinballCrystalBank`；pin ≤2/回合且需当回合晶石事件 |
| 7 额外球刷槽 | **闭合** | `payoutMuted` 对 11 个资源槽零激活；T4 断言增量 0 |
| 8 隧穿/时长 | **闭合** | 子步进 ≤6.5px；间隙 ∈{0}∪[15.8,∞)；p95 12s；拨片楔点消除 |
| 9 接口错位 | **闭合** | A.2/A.4/A.5 三张表；层键 5 键；出膛快照；晶石敌 R8 |
| 10 存档 | **闭合** | A.7 唯一表 + 门禁 + 真 JSON 往返 |
| 11 手机端 | **闭合** | B.2/B.3 槽位图 + 调色板 + 自动格挡 + 形状编码 |
| 12 范围 | **闭合** | P0 16 文件；P1/P2 明列 |
| 13 Mock 盲区 | **闭合** | 真实驱动器 e2e + WebKit 13 屏 + MC + 真实 JSON |
| R2-A 撞墙 | **闭合** | τ0≡旧版；全扫描 ≥0.95×；边界 ≥1.00×（1.014×） |
| R2-B 可达性 | **闭合** | B-7 逐档核算 + 真实驱动器断言 |
| R2-C 旧口径 | **闭合** | 02 零 `softClamp`；数字全部换成 03 硬钳值 |
| R2-E 投入悬崖 | **闭合** | `H_k ≤ Π(下界)`：跨档回到 1.00×，档内单调上升（锯齿） |
| R2-F OD 不可达 | **闭合（带硬依赖）** | 供给改 1.4/敌/波；拦截三路记账；R100 耗弹 17%、净额 1.82M；**依赖 DECISION-2 的防御技拦截** |
| DECISION-1 Boss 1 回合死 | **闭合** | 03 R5：`BM(d,τ)` 入 P0；R40–R100 typ 3.00 / deep 2.00；1M 净额 1.82M 未回退 |
| DECISION-2 拦截泛化 | **闭合** | 02 R5：任意 `defense` tag 技能设 `parryWindow`（7 技能 + 1 词条）；ratio 3 仅记账、晶片伤害 ×1；`openReflects 3→2` |
