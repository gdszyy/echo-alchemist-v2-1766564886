# Ver 15.4 — 技能联动中枢（Skill Synergy Hub）提案 · Round 2

- Status: `Proposal / Round 5（回应 04 红队 Round 1 的 B1–B13、R2-C/R2-D，已对齐 03 Round 4 与红队 DECISION-2）`
- Owner: `skill-synergy-architect`
- 依赖文档：[01 钉盘机关](./01_pinball_modules_proposal.md)、[03 伤害管线 + 晶石远程敌](./03_combat_1m_and_living_enemies_proposal.md)、[04 红队审计](./04_red_team_adversarial_audit.md)
- 只读来源：[config.js `skillProgression`](../../../src/config.js#L1332-L1365)、[config.js `SKILL_DB`](../../../src/config.js#L2381-L2827)、[`combat_activateSkill`](../../../src/combat_system.js#L2029-L2306)、[`combat_getSkillSlotStatus`](../../../src/combat_system.js#L2424-L2510)、[`combat_recomputeActiveSkills`](../../../src/combat_system.js#L2512)、[`combat_skillCharge_tryAward`](../../../src/combat_system.js#L8381)、[`sys_getRunSavePoint`](../../../src/game_system.js#L4295)、[rune_config.js `RUNEWORD_DB`](../../../src/rune_config.js#L267-L511)、[ammo_refinement.js 八大超凡形态](../../../src/combat/ammo_refinement.js#L1-L19)、[`estimateRecipeExpectedShotDamage`](../../../src/combat/damage_calc.js#L341)、[v13 技能规格](../v13_skill_and_alchemy_spec.md)

---

## Round 2 变更表（逐条回应 BLOCKER）

| BLOCKER | 处理 | 位置 |
|---|---|---|
| **B1**（上游上限） | 已改：`U_cat` 硬上限 **4.0**（宏共鸣 6.0 移到 P2，不进本版）；给出 03 复算用的逐深度 `U_cat ≤ f(round)` 与 low/typ/deep 三档表 | §4.4 |
| **B4**（技能伤害 × CBL 矛盾） | 已改：废弃 `_skillOrigin`，采用统一 `damageMeta`；技能来源伤害按 **Π{pin, rxn, vuln, od}** 计（**不乘 cat**）；`chamberDamage` 定义为 **CBL 之前** 的 `estimateRecipeExpectedShotDamage(ammoQueue[0])`；新增**每次释放催化伤害预算** `≤ 2.5 × chamberDamage × ocMult`（P1 可调到 4.0）；给出 R30/R60/R100 技能占比表（解析上界 **33/17/17%**，对 03 真实 `roundDamage` ≈**11%**；预算体量 = 3.75 发炮膛弹）；§10 数值改用 03 表 B-3 基线 | §3.1、§6.3、§10 |
| **B5**（死链/不可达） | 已改：① 银行**不清零**、跨回合结转（上限 2.0），每满 1.0 换 1 枚超频，取消「先扣 0.6 转充能」；给出最小可算路径；② **T1 不产生乘区**，T1 价值只来自超频 ×1.5 自身输出 + 引爆；UI 仅在有效值 ≥1.15 时显示倍率；③ 宏共鸣 → P2；④ 灌注反应 id 属 01/03（03 已定义 `infusion_<element>`），02 不涉及 | §4.2、§4.3、§4.4 |
| **B9**（接口） | 已改：a) 使用 03 已定义的 `combat_getEffectiveLayerMult`；b) 层键统一为 03 的 `'cat'`；c) `damageMeta`；d) **出膛快照** `projectile.cbl.cat`，爆发窗按出膛计数；e) 晶石敌首现 **R8**，通用拦截自首次遭遇起、技能反射自 T2（≥R10）；f) 02 不再读写 `pinboardResonanceSnapshot`；h) 删除 `module.precharge()` 依赖（回响印整体移入 P2） | §4.4、§7、§11 |
| **B10**（存档） | 已改：唯一持久化字段表（字段/所有者/构造/重置/读档默认/存档点）；回合态字段**改为持久化**（因 `combat_idle` 存档点可落在玩家回合中途）；管线执行中 `_skillSynergyLock` 纳入 `_sys_hasRunSaveBlockers()`；真实 JSON 往返测试 | §11.2 |
| **B11**（手机端） | 已改：超频不再放进技能按钮，改为 SP 盒内 **10×10px 菱形**（与 SP 圆形宝石**形状编码**区分，色 `#f8fafc` 铂白，避开雷黄/冰青/机构紫/敌弹品红）；变异图标 12px 进入现有 `.mcd-skill-top` 文档流（不绝对定位）；爆发行 T2 起**预留高度**（`visibility` 切换，不跳变）；全部新元素包含在现有 `.mcd-sp-box` / `.mcd-skill-btn` 矩形内，不新增外部矩形；炼金屏障格挡为**全自动** | §12 |
| **B12**（范围） | 已改：P0/P1/P2 交付分级；P0 = T0–T3 数值阶梯 + 超频 + 10 条变异 + 6 个引爆催化 + 通用拦截 + 屏障自动反射 + 共鸣爆发；P0 合计 **1 新文件 + 7 改动文件、17 个符号、4 个测试文件** | §2.1 |
| **B13**（验收） | 已改：T0 等价测试列出逐项比较字段并走真实 `combat_system` 混入；新增真实管线 e2e、JSON 往返、WebKit 390×844 三屏 | §13 |
| B2 / B3 / B6 / B7 / B8 | 非 02 主责；02 侧配合：T0 下钉盘银行只累积不兑换、`skill_point` 溢出保持 v13 行为（R1–R5 SP 增量与 v15.3 逐位相等，配合 B3）；02 不写 `crystalResonance`，只经 03 钩子返回值（配合 B6）；额外球不得触发 `skill_point`（B7 由 01 闸门保证，02 测试复核） | §4.2、§7、§13 |
| **R2-C**（钳制语义过期） | 已改：全文删除 `softClamp`/`tanh`/`layerCap` 引用，改为 03 表 B-1/B-2 的**硬钳** `M_cat = min(max(1,U_cat), cap(d), Upc(d))`；§4.4 与 §10 全部换为 03 表 B-3 的实际值（R10 1.09/1.15、R15 1.22/1.38、R30 1.63/2.07、R60 2.31/3.23、R100 2.50/3.55）；§6.3 技能占比与预算按 `Π_skill = pin×rxn×od`（03 Round 3：R30 **7.54**、R60 **27.5**、R100 **62.0**）重算，预算系数 4→**2.5**；1M 口径只承认**真实 `game.roundDamage`**（含溢出，deep 首次过线 ≈**R68**，见 R4-A） | §4.4、§6.3、§10、§12 |
| **R2-D**（口径措辞） | 已改：§10 尾注与 §4.4 均写明「只承诺真实 `game.roundDamage`（含溢出）」，不再用“输出”作为承诺 | §4.4、§10 |
| **R3-A**（对齐 03 Round 3，#205） | 已改：① 层算子只有**硬钳** `min(max(1,U), cap(d), Upc(d))`，`pin` 的 `Upc` 换成 01 §5.3 的 **p95 曲线**（R30 1.95 / R60 3.05 / R100 3.75），`cat` 深度参考 **3.60**、`rxn`/`od` 上界 3.63 → 02 原文未引用 3.63 作 pin/cat，无需改；② 02 的 `U_cat` 档位表（§4.4）是**绝对 stacks 口径**、03 的 fill 口径是**保守下界**，两者已在 §4.4 注明以 03 为准，02 不再重算；③ 03 数字漂移（R30 Π_skill 8.87→**7.54**、1M 过线 R68→**R65**、R60 deep 850.5k、R100 deep 2.37M、typ R100 250k）只影响 §6.3/§10 的**展示值**，已改为**解析式 + 单一系数** `damageBudgetMult = 2.5`，03 再调参时只需改这一处；④ 红队 #206 已接受 2.5 系数与 7.54 链 | §4.4、§6.3、§10、§11.1 |
| **R4-A**（对齐 03 Round 4，#208） | 已改：① 技能链 `Π_skill` 换 03 定稿 **R30 7.11 / R60 25.3 / R100 56.3**（od 深档降为 1.95/2.97/4.00）；§6.3 预算后值 18.7k / 86.9k / 235k，对真实 `roundDamage`（R60 781.4k、R100 **1.82M 净额**）占 **11–13%**；解析份额不变（33%/17%，只由 `S` / `M_cat` 决定）。② 1M 过线 R65→**R68**；R60 deep 850.5k→**781.4k**。③ **新增 §7.1 技能拦截配额契约**（03 的 OD 供给完全依赖 02）：每回合 **≤2 次**、每次 `resonanceGain = 3`、**0 弹药**、`ratio = 1` 不放大伤害；03 表 B-7 的「2 技能(6)」由此兑现，否则按 03 备选 `Upc_od → 3.1` 重算。④ 03 提的 `boss.mult 8.5→14–20` 属 P2，不进本稿 | §6.3、§7.1、§10 |
| **R5-A**（红队 DECISION-2，#209） | 已接受，已改：反射窗**不再绑定 `skill_alchemy_aegis` / `skill_phoenix_blessing`**，改为「**任意 `defense` tag 技能**（§5.1 共 7 个候选 + `lightning_shield` 词条）在 T2 释放后设 `parryWindow`」，每次反射 `combat_crystalShot_reflect(source:'skill', ratio:3)` = **3 点**、**≤2 次/回合**、**0 弹药**、**`ratio` 不影响晶片伤害**（03 #211 确认）；通用拦截（任意技能击碎晶石弹）仍 P0 但**不产资源**。**1 次防御释放**（1–3 SP，窗口 `remaining ≥ 3`）即可拿满 6 点/回合，对应 05 蓝图四条件之 (iii)「T2+ 且 ≥1 个防御技」；因此 03 表 B-7 的 9 点成立，`Upc_od → 3.1` 的备选不需要；连带走查：爆发开启阈值由「反射 ≥3 发」改为 **≥2 发**（`burst.openReflects` 3→2，3 在 2 次/回合上限下不可达） | §7、§7.1、§4.3、§9 I11、§11.1、§13 |

---

## 0. 一句话结论

把「技能 = 孤立的一次性效果」改为「技能 = **催化剂**」：每次释放走一条固定 4 段的 **Skill Cast Pipeline**（建立上下文 → 词条变异 → 原效果 → 联动回响），从钉盘读入**超频**，把 3×3 词条转成本次释放的**变异**，把超凡弹药与元素状态**引爆**成伤害并累积**技能催化乘区**，对晶石敌弹做**拦截/反射**。R1–R5 与 Ver 13.0 / v15.3 逐位一致，联动能力按 **联动阶位 T1–T3** 逐级开放。

---

## 1. 现状审计（代码事实）与缺口

| # | 代码事实 | 缺口 |
|---|---|---|
| F1 | `combat_activateSkill` 只做「扣 SP → 播 VFX → 按 `methodId` 分发」（[L2029–2306](../../../src/combat_system.js#L2029-L2306)） | 技能不读外部状态，也不向外写触发 → **联动为零** |
| F2 | SP 来源：充能满 1.0 → +1（`combat_skillCharge_tryAward`）、回合开局 +1（[game_system.js L3101](../../../src/game_system.js#L3101)）、钉盘 `skill_point` 槽 +1（[entities.js L3043](../../../src/entities.js#L3043)）；上限 `maxSkillPoints: 3`，局外天赋 `sp_capacity` 每级 +1、最多 5 级 | SP 满时 `skill_point` 命中直接浪费；其它钉盘机关与技能无关 |
| F3 | 词条技能只是「激活词条 → 解锁对应技能」（[rune_launcher.js L1081–1093](../../../src/ui/rune_launcher.js#L1081-L1093)） | 词条与技能是解锁关系，没有运行时互相增幅 |
| F4 | 超凡构造物已有运行时实体：`windAnchors`（[L3162](../../../src/combat_system.js#L3162)，上限 4/6）、`sonSwords`（[L3131](../../../src/combat_system.js#L3131)，全局上限 80）、`stormCores`；元素状态有温度/冻结/毒层/感电 | 技能无法引爆或复制它们 |
| F5 | `combat_getSkillSlotStatus` 已在 v13 §6.2.3 预留 `wind / flying_sword / overcharge` 计数扩展位 | 预留位未被使用 |
| F6 | 敌人对防线只有「越线撞屏障」一种威胁（[enemy.js L1694](../../../src/entities/enemy.js#L1694)） | 防御技没有可以读取的主动威胁 |

---

## 2. 设计支柱、非目标与交付分级

**支柱**
1. **一条管线**：所有联动只发生在 `combat_activateSkill` 内的 4 段管线中，单入口、可测、可关（`CONFIG.skillSynergy.enabled=false` 时与 v15.3 等价）。
2. **催化而非叠数值**：技能的价值来自「消耗已有资源换伤害/倍率」，这些资源由钉盘、词条、弹药、敌弹提供。
3. **有界**：每个联动都有「每次释放上限 + 每回合上限 + 消耗代价 + 伤害预算」四重闸（§9）。
4. **渐进**：R1–R5 无任何新 UI；每升一阶只新增 1 个可见概念。

**非目标**：不新增技能槽、不改 SP 上限、不改 v13 升级曲线与碎片价格、**不新增技能条目**、不改动现有技能的伤害公式（`methodId` 分支逻辑原样保留）、不碰钉盘物理与敌人 AI。

### 2.1 交付分级（B12）

| 级 | 内容 | 涉及文件 / 符号 |
|---|---|---|
| **P0**（本版一次交付，可独立成立） | 4 段管线；T0–T3 阶位（T3 在 P0 中只有数值档：超频上限 3、催化层上限 10、爆发 +1.0、变异 2 条）；超频（来源：`skill_point` 溢出 / 钉盘银行 / 每回合首个大奖）；共鸣爆发；**10 条**词条变异（§5.2 标 P0）；**6 个**引爆催化（solar / permafrost / plague / tesla 链 / prism / cluster）；晶石通用拦截；炼金屏障/不死鸟祝福自动反射窗；`damageMeta` 接入；存档字段 | 新 `src/combat/skill_synergy.js`（6 个导出）；改 `combat_system.js`（`combat_activateSkill`、`combat_skillCharge_onHit`、`combat_skillCharge_onBreak`、`combat_skillCharge_onShot` 附近出膛计数、新 `combat_skillOverclock_add`、新 `combat_skillSynergy_onEnemyTurnStart`）、`entities.js`（`skill_point` 分支）、`game_system.js`（回合开局补给段、`sys_saveRunState`、`sys_loadRunState`、`_sys_hasRunSaveBlockers`）、`config.js`（`CONFIG.skillSynergy`、`SKILL_DB[].tags`）、`ui/hud.js`（`ui_renderMobileCombatDock`、技能指南抽屉「联动」分区）、`ui/progressive_disclosure.js`（3 个键）。合计 **1 新 + 7 改，17 个符号**；测试 4 个文件（§13） |
| **P1**（P0 全部验收通过后） | 词条脉冲（Pulse）；其余 15 条变异；复制催化（风锚 / 子剑 / 风暴核放电）；其它防御技的晶石互动（冻结悬停、引力轨道晶片、静电拦截） | `skill_synergy.js` 钩子表扩充；`combat_system.js` 无新增入口 |
| **P2**（本版不做，只保留字段名与接口） | 宏共鸣（6.0）、回声施放（`echo_chamber` 再施放）、钉盘回响印、熔炉催化印、超频「保留」开关（W-4） | 预留 `CONFIG.skillSynergy.p2.*`，默认关闭 |

---

## 3. 核心机制：Skill Cast Pipeline

```mermaid
flowchart LR
    A["点击技能按钮"] --> B["① 建立上下文<br/>tier / overclocked / chamberDamage"]
    B --> C["② 词条变异<br/>改写本次 params（≤1 或 2 条）"]
    C --> D["③ 原效果分发<br/>methodId 现有逻辑 × ocMult"]
    D --> E["④ 联动回响"]
    E --> E1["引爆催化（P0）/ 复制催化（P1）"]
    E --> E2["晶石敌弹拦截与反射（P0）"]
    E --> E3["共鸣爆发判定（P0）"]
    E --> E4["词条脉冲（P1）"]
```

### 3.1 `SkillCastContext`（单次释放上下文，不持久化）

```js
const ctx = {
  skill,                          // SKILL_DB 条目（只读）
  params: { ...skill.params },    // 副本，只有 Mutation 可改，绝不回写 SKILL_DB
  tags: skill.tags || [],
  tier,                           // getSkillSynergyTier(game) → 0..3
  overclocked: false,
  ocMult: 1,                      // overclocked ? 1.5 : 1
  // CBL 之前的单发期望伤害（03 基线口径），只用于 ④ 段新增伤害；现有技能公式不读它
  chamberDamage: clampFinite(estimateRecipeExpectedShotDamage(game.ammoQueue?.[0] || {}), 1, 1e7),
  catalystBudget: 0,              // = damageBudgetMult(2.5) × chamberDamage × ocMult（§6.3）
  catalystSpent: 0,
  catalystHits: 0,                // 本次释放成功催化的「形态」数（按形态计，不按敌人计）
  mutations: [],                  // 生效的词条 effectId（UI 与战报用）
  depth: 0,                       // P1/P2 回声施放用；P0 恒为 0
};
```

### 3.2 管线顺序（固定）

| 段 | 名称 | 起始阶位 | 行为 |
|---|---|---|---|
| ① | Context | T0 | 扣 SP 逻辑不变；若 `tier ≥ 1 && skillOverclock.charges > 0` → 消耗 1 枚，`overclocked = true`，`ocMult = 1.5` |
| ② | Mutation | T1 | 从 `_activeRunewordIds` 中选标签匹配的词条，按 §5.2 改写 `ctx.params`；T1–T2 至多 1 条，T3 至多 2 条 |
| ③ | Dispatch | T0 | 现有 `methodId` 分发，读取 `ctx.params`；伤害型输出补乘 `ctx.ocMult`；所有伤害带 `damageMeta.origin='skill'` |
| ④ | Echo | T1 | 依次：催化（§6）→ 晶石敌弹（§7，通用拦截不看阶位）→ 爆发判定（§4.3） |

T0（R1–R5）时 ②④ 整段早退（只保留通用拦截，而晶石敌最早 R8 出现，所以 R1–R5 下等于没有），③ 中 `ocMult ≡ 1`，行为与 v15.3 一致（I10）。

### 3.3 伤害元数据 `damageMeta`（B4 / B9c，与 03 共用）

```js
damageMeta = {
  origin: 'bullet' | 'skill' | 'shard' | 'dot' | 'derived',
  compounded: false,   // true = 已乘过 CBL（如链雷递归传递的 dmg），不再乘
  exemptX: false,      // true = 按 maxHp 百分比计算的伤害，不乘 CBL
  shotId,              // 子弹类必填；技能类为 `skill:<castSeq>`
  sourceId,            // 技能类为 `skill:<skillId>`
}
```

- 本管线造成的全部伤害（③ 原效果 + ④ 催化）一律 `origin:'skill'`、`sourceId:'skill:<id>'`；技能触发的链雷递归段为 `compounded:true`；prism 聚变判定沿用 03 的 X 类（`exemptX:true`）。
- **CBL 规则（03 落位）**：`origin:'skill'` 乘 `M_pin × M_rxn × M_vuln × M_od`，**不乘 `M_cat`**（技能不能乘自己的乘区）；`skillCatalystMult` 只经子弹出膛快照作用于 `origin ∈ {bullet, derived(子弹派生)}`。
- **I1 闸门**：`combat_skillCharge_onHit / onBreak` 入口判断 `damageMeta.origin === 'skill' || String(damageMeta.sourceId).startsWith('skill:')` 时直接返回 —— 技能伤害不产生充能、SP、超频，杜绝「技能 → 充能 → 技能」循环。

---

## 4. 新资源：联动阶位、超频、共鸣爆发

### 4.1 联动阶位（Synergy Tier）

`getSkillSynergyTier(game)` 为派生值，局内另存单调峰值 `skillSynergyTierPeak`（防止读档或回退导致降阶）：

| 阶位 | 条件（需前一阶） | 新增可见概念 |
|---|---|---|
| **T0** | R1–R5 | 无（= Ver 13.0：零技起手 → 首满觉醒槽 1 → R4 起槽 2 照常解锁） |
| **T1** | 槽 2 已解锁 **且** `round ≥ 6` | **超频**（上限 1）+ 变异图标 + 引爆催化；**不产生乘区** |
| **T2** | `round ≥ 10` 或击败首领 ≥1 | **共鸣爆发** + 技能催化乘区 + 超频上限 2 + 屏障自动反射 |
| **T3** | `round ≥ 20` 或击败首领 ≥2 | 数值档：超频上限 3、催化层上限 10、爆发 +1.0、变异 2 条（P0）；脉冲 2 次（P1） |

### 4.2 超频 `skillOverclock`（B5.1 修正）

```js
skillOverclock = { charges: 0, gainedThisRound: 0, lastGainRound: 0, jackpotRound: 0 }
```

| 项 | 规则 |
|---|---|
| 上限 | `capByTier = [0, 1, 2, 3]`；T1+ 溢出部分转 +0.25 技能充能 |
| 每回合获取上限 | 所有来源合计 ≤ 2（回合开局 `gainedThisRound = 0`） |
| 来源 A：`skill_point` 槽溢出 | SP < 上限 → 原逻辑 +1 SP；SP 已满且 tier ≥ 1 → **+1 超频**；**tier 0 → 保持 v13 原行为（不额外给）**，保证 R1–R5 SP 增量与 v15.3 一致 |
| 来源 B：钉盘银行 | 01 在研磨结算时 `pinboardSpChargeBank += min(ledger.spCharge, 1.2)`；银行**跨回合结转**，上限 2.0。战斗回合开始时若 tier ≥ 1 且 `bank ≥ 1.0`：`bank -= 1.0`，+1 超频（银行每回合至多 +1）。tier 0 时只累积、不兑换 |
| 来源 C：大奖 | 每回合**首个** `pinboard:jackpot` 事件 → +1 超频（同回合第 2 个大奖只记 spCharge） |
| 消耗 | 自动：下一次技能释放消耗 1 枚 |
| 效果 | 本次原效果输出 ×1.5；催化从「仅匹配形态」扩展到「全部在场形态」；本次催化层 +1（T2+）；是开启共鸣爆发的必要条件 |

**最小可算路径（B5.1）**——按 01 §5.2 产出表：

| 路径 | 一次研磨的 spCharge | 换到超频 |
|---|---|---|
| 落靶全倒 1 次（3×0.05 + 0.15 = 0.30）+ 大奖入槽（0.25）+ 23 次蘑菇/弹射板有效弹击（0.46） | 1.01 | 当回合 +1（银行），另加大奖事件 +1 = **当回合 2 枚** |
| 只有蘑菇+旋翼的普通盘，每次研磨约 0.5 | 0.5 | 每 2 回合 +1（银行结转） |
| R3–R5 先买机构：T0 期间只累积，银行封顶 2.0 | ≤2.0 | 到 R6（T1）后连续两回合各 +1，作为超频入门 |

预期获取量：R10+ 中等构筑约 1.0–1.5 枚/回合，deep 构筑稳定 2 枚/回合（每回合上限）。

### 4.3 共鸣爆发 `resonanceBurst`

```js
resonanceBurst = { active: false, shotsLeft: 0, bonus: 0, openedTurn: -1 }
catalystStacks = 0   // 本玩家回合内累积；敌方回合开始清零
```

- **开启（T2+）**：某次**超频**释放 `ctx.catalystHits ≥ 2`；或本玩家回合防御反射窗反射晶石弹 **≥ 2 发**（= 6 点共鸣，见 §7.1；原阈值 3 发在「≤2 次/回合」上限下不可达，已改）。每个玩家回合最多开启 1 次，不叠加。
- **持续**：接下来 **2 次出膛**（一次出膛 = 一个 `shotId`，含其连射/散射整组），或本玩家回合结束，先到者为准。计数挂在出膛点（`combat_skillCharge_onShot` 附近），与 03 的 CBL 出膛快照同一时刻（B9d）。
- **加成**：`bonus = T2: 0.5 / T3: 1.0`。

### 4.4 输出给 03 的乘区：`skillCatalystMult`（层键 `'cat'`）

```js
skillCatalystMult = tier < 2 ? 1 : clamp(
  1 + 0.2 * min(catalystStacks, STACK_CAP[tier]) + (resonanceBurst.active ? resonanceBurst.bonus : 0),
  1, U_CAP[tier]
);
// STACK_CAP = [0, 0, 5, 10]；U_CAP = [1, 1, 2.5, 4.0]；任何非有限值回退 1
```

- **钳制口径**：本稿只产出**原始上游值** `U_cat`；以 03 表 B-1/B-2 为准，由 03 执行**硬钳** `M_cat = min(max(1,U_cat), cap_cat(d), Upc_cat(d))`。**不使用** `softClamp`/`tanh`（R2-C）。UI 也只读 03 的 `combat_getEffectiveLayerMult('cat')`，不自行换算（B5.2：有效值 < 1.15 不显示倍率数字）。
- **采样时刻**：子弹出膛时由 03 快照写入 `projectile.cbl.cat`；已飞出的子弹不受之后释放影响（B9d）。

**03 复算用的 `U_cat` 生产方档位（B1 / R2-C）**——low = 从不超频（stacks 0）；typ = 每回合 1 次超频释放、命中 2 个形态（stacks 3 + 爆发 +0.5 = 2.1）；deep = 每回合 2 次超频释放、各命中 3 个形态（stacks 8 + 爆发 1.0 = 3.6）；max = stacks 封顶（4.0）：

| 深度 | 阶位 | low `U` | typ `U` | deep `U` | max `U` | **`M_cat` = min(U, cap(d), 4.0)**（low / typ / deep） | 03 Round 3 的 fill 值（typ 0.5 / deep 0.80） |
|---|---|---|---|---|---|---|---|
| R1–R5 | T0 | 1.0 | 1.0 | 1.0 | 1.0 | 1.00 / 1.00 / 1.00 | 1.00 / 1.00 |
| R6–R9 | T1 | 1.0 | 1.0 | 1.0 | 1.0 | 1.00 / 1.00 / 1.00 | 1.00 / 1.00 |
| R10–R19 | T2 | 1.0 | 2.1 | 2.5 | 2.5 | R10 1.00 / 1.18 / 1.18（cap）；R15 1.00 / 1.45 / 1.45（cap） | 1.09 / 1.14（R10）；1.22 / 1.36（R15） |
| R20–R39 | T3 | 1.0 | 2.6 | 3.6 | 4.0 | R30 1.00 / **2.26** / **2.26**（cap） | 1.63 / 2.01 |
| R40–R59 | T3 | 1.0 | 2.6 | 3.6 | 4.0 | R40 1.00 / 2.60 / **2.76**（cap） | 1.88 / 2.41 |
| R60+ | T3 | 1.0 | 2.6 | 3.6 | 4.0 | R60 1.00 / 2.60 / **3.60**；R100 1.00 / 2.60 / **3.60** | 2.31 / 3.08（R60）；2.50 / 3.08（R100） |

> [!NOTE]
> 两种口径已对过，**以 03 为准**：03 用「填充率 × 有效上限跨度」（typ 0.50 / deep 0.80）建模，本稿用「绝对 stacks 值」产出 `U_cat` 再由 03 硬钳。两者关系是：**`typ` 在 R10–R40 被深度 cap 顶满（R10 1.18 = cap，而 fill 假设只有 1.09），深盘才拉开差距；`deep` 恒 ≥ fill 且 ≤ `Upc_cat` = 4.0**。即 03 的表是**保守下界**，其 1M 结论不因本稿反转，也不需要重跑。UI 一律只显示 03 的 `combat_getEffectiveLayerMult('cat')`，不显示原始 `U_cat`。

> [!IMPORTANT]
> 宏共鸣（6.0）已移入 P2，**本版 `U_cat` 的绝对上限是 4.0**，且 03 的 `Upc_cat` 与深度 cap 恒 ≤4.0，因此本层永远不会越过 03 的上限。`typ` 只用 2.6、`deep` 只用 3.6 是**刻意留白**：让 `U_cat` 在中深盘不是最紧的约束，避免技能侧成为「唯一必刷项」。

---

## 5. 3×3 符文矩阵 / 词条 ↔ 技能

### 5.1 技能标签（新增 `SKILL_DB[i].tags`，只加字段）

| 技能 id | tags | 技能 id | tags |
|---|---|---|---|
| `skill_overload_chamber` | ammo | `skill_res_volley` | ammo, physical |
| `skill_res_pyro` | pyro, aoe, detonate | `skill_res_cryo` | cryo, freeze, defense |
| `skill_res_lightning` | lightning, strike | `skill_res_echo` | ammo, bounce |
| `skill_res_venom` | venom, aoe, detonate | `skill_alchemy_aegis` | defense, push |
| `skill_frost_prison` | cryo, freeze, defense | `skill_thunder_call` | lightning, strike, aoe |
| `skill_kinetic_burst` | ammo, bounce | `skill_meltdown_nova` | pyro, aoe |
| `skill_blade_rain` | summon, physical | `skill_prismatic_shot` | ammo, prism |
| `skill_frost_nova_burst` | cryo, aoe | `skill_irradiate_field` | laser, aoe |
| `skill_flame_sword_dance` | summon, pyro | `skill_static_field` | lightning, defense |
| `skill_precision_volley` | ammo, physical | `skill_gravity_well` | defense, push |
| `skill_chrono_freeze` | freeze, defense | `skill_phoenix_blessing` | defense, pyro |
| `skill_meteor_strike` | pyro, aoe | `skill_prism_overload` | ammo, prism |
| `skill_fortune_strike` | aoe | `skill_arcane_missiles` / `skill_kinetic_charge`（legacy） | strike / ammo |

### 5.2 词条变异（段②）与词条脉冲（段④，P1）

钩子表 `RUNEWORD_SKILL_HOOKS[effectId] = { tier: 'P0'|'P1', match: tags[], mutate(ctx, rwLv), pulse?(game, ctx, rwLv) }`，位于 `src/combat/skill_synergy.js`；`RUNEWORD_DB` 数据不改。`rwLv` 取 `runeGrid` 中该词条中心符文等级。

- **变异选择**：候选 = 已激活且 `match ∩ ctx.tags ≠ ∅` 的词条；按 `rwLv` 降序、`effectId` 字典序稳定排序；取前 1（T1–T2）/ 前 2（T3）。变异只改 `ctx.params` 或给本次 ④ 段加参数，不产生独立伤害事件。
- **脉冲（P1）**：次数 T2: 1 / T3: 2，超频 +1；伤害以 `chamberDamage` 为基数，计入同一次释放的催化预算（§6.3）。

**P0 的 10 条变异**

| 词条 effectId | match | 变异 |
|---|---|---|
| `meltdown` | pyro | `tempUp ×1.5`；本次 solar 引爆系数 +0.2 |
| `absolute_zero` | cryo, freeze | 冻结额外跳过 1 次行动压力；本回合易伤起始 5 层 |
| `frost_nova` | cryo, bounce | 技能命中的每个目标视为满足 `requiredBounces`，各放 1 次冰霜新星（≤6 目标；伤害计入预算） |
| `thunderstorm` | lightning | `chainLevel +2`，链衰减按 `decayBonus` |
| `thunder_scatter` | lightning, strike | 每道落雷 +1 条额外链（≤`extraChains`；链为 `compounded:true`） |
| `kinetic_surge` | ammo, bounce | 弹药型技能写入的下一发：每次弹射额外 `+flatDamage×2` |
| `toxic_bloom` | venom | plague 引爆前，向半径内敌人扩散 `spreadStacks+1` 层毒（扩散不计伤害） |
| `overload_core` | ammo, aoe, detonate | 本次引爆产生的爆炸半径 `+radiusBonus` |
| `elemental_fusion` | prism | 对每个技能命中目标强制执行 `combat_runeword_elementalFusion_check`（X 类，不乘 CBL） |
| `focused_fire` | ammo, physical | 弹药型技能写入的下一发 `critChance +0.2` |

**P1 的 15 条变异与脉冲**（钩子表扩充，不新增入口）

| 词条 effectId | match | 变异 | 脉冲 |
|---|---|---|---|
| `irradiation` | laser, aoe | 技能易伤改为可叠加照射层 | 全场照射层 +1 |
| `echo_chamber` | ammo, bounce | 弹药型技能的增益以 50% 同步到 `ammoQueue[1]` | （回声施放 → P2） |
| `flame_sword` | summon, pyro | 召唤飞剑命中必定触发剑光 AOE | 场上每 4 把子剑触发 1 次剑光（≤3） |
| `armor_piercing_meteor` | physical | 技能无视 1 层护盾 | 本发散射丸继承穿透 |
| `blazing_beam` | laser, pyro | 照射/火伤目标额外升温 `tempIncrease×2` | 照射中敌人升温 `tempIncrease×3` |
| `lightning_shield` | defense, lightning | 防御技在防线生成静电场（拦截 1 发晶石弹） | 3 名最近敌人处生成静电场 |
| `blade_storm` | summon, physical | 召唤飞剑数 +1 | 1 次剑光斩击（radius 120） |
| `flying_sword_unlock` | summon | 召唤飞剑等级 +1（≤3） | 生成 `rwLv` 把子剑 |
| `wind_unlock` | bounce, push | 推击/弹射技能在主目标处落 1 枚风锚（走 `combat_wind_addAnchor`） | 随机 1 名敌人处落风锚 |
| `bloodthirst_growth` | physical | 技能击杀计入三角阈值击杀数 | —（防刷成长） |
| `multicast_to_scatter` | ammo | 弹药型技能的连射加成转为散射 | — |
| `mass_collapse` | aoe, detonate | 引爆爆炸半径 `+radiusBonusPerLayer×3` | — |
| `kinetic_decay` | ammo | 下一发初始加成翻倍 | — |
| `echo_shot` | ammo, strike | 技能首个命中目标 25% 追加 1 发单发弹（`isCopy`） | — |
| `son_sword_summon` / `bullet_to_sword` | summon(, ammo) | 召唤 3 级子剑（每次释放 ≤4）/ 下一发改为子飞剑 | 召唤 1 把 3 级子剑 / — |

---

## 6. 倍率熔炉 / 超凡弹药 ↔ 技能：催化剂

### 6.1 形态「在场」判定

在场 = 炮膛弹 `ammoQueue[0]` 的 `getEffectiveWindRank / getEffectiveSwordRank / getRefineRank(recipe, key) ≥ 1`（这些形态由倍率熔炉与精炼产出），**或**战场上存在对应构造物（`windAnchors.length > 0` / 存活 `sonSwords` / `stormCores`）。`rank` 取二者中较大者。

**触发规则**：普通释放只触发与 `ctx.tags` 匹配的形态；**超频释放触发全部在场形态**。每成功催化一个形态：`ctx.catalystHits += 1`；T2+ 时 `catalystStacks += 1`（超频释放额外 +1）。

### 6.2 催化表

| 形态 | 匹配 tags | 级 | 动词 | 精确效果（系数 K 乘 `chamberDamage × ocMult`，计入预算） | 上限 / 代价 |
|---|---|---|---|---|---|
| 🌋 `solar` | pyro | P0 | 引爆 | 温度 ≥60% 爆炸阈值的敌人立即过热爆炸，`K = 0.6 + 0.2×rank` | ≤8 名；温度归零 |
| 🧊 `permafrost` | cryo, freeze | P0 | 引爆 | 冻结敌人碎冰，`K = 1.0 + 0.25×rank` | ≤8 名；解冻（以控制换伤害） |
| ☣️ `plague` | venom, detonate | P0 | 引爆 | 中毒敌人 `K = 0.05 × min(毒层, 20) × (1 + 0.25×rank)` | ≤10 名；毒层 ×0.5（向下取整） |
| 🌩️ `tesla` | lightning | P0 | 引爆 | 每名感电敌人发起 1 条 `(6+2×rank)` 级链，首段 `K = 0.5 × (1 + 0.25×rank)`，递归段 `compounded:true` | ≤6 条；移除感电 |
| 🌈 `prism` | prism | P0 | 引爆 | 对所有带 ≥2 种元素状态的敌人调用 `combat_runeword_elementalFusion_check`（X 类，不计预算、不乘 CBL） | 每名敌人每回合 1 次 |
| ☄️ `cluster` | ammo, aoe | P0 | 引爆 | 炮膛弹写入 `_catalystClusterBonus = rank`（下一发集束 +rank 枚，属子弹伤害） | 每发只吃 1 次 |
| 🌪️ `wind` | bounce, push | P1 | 复制 | 复制最新 `min(2, windAnchors.length)` 枚风锚到镜像位置（坐标取自 `getCombatPlayfieldMetrics()`），逐枚走 `combat_wind_addAnchor` | ≤2 枚/次；anchorCap 4/6 不变；复制体 `_catalystCopy=true` |
| ⚔️ `sword` | summon, physical | P1 | 复制 | 以存活子剑数 `n` 生成 `min(n, 4+2×rank)` 把镜像子剑 | ≤12 把/次；全局 80 不变 |
| 🌩️ `tesla`（风暴核） | lightning | P1 | 复制 | 每个 `stormCore` 立即放电 1 次 | ≤4 次/次 |

### 6.3 催化伤害预算与深盘占比（B4）

- **预算**：每次释放 ④ 段的全部新增伤害（引爆 + 变异附带 + P1 脉冲）在 CBL 之前合计 ≤ `catalystBudget = 2.5 × chamberDamage × ocMult`；超出时按目标等比例缩放。之后由 03 乘 `M_pin × M_rxn × M_vuln × M_od`（**不乘 `M_cat`**）。
- **为什么深盘仍然有意义**：`chamberDamage` 用的是整发期望伤害（含多段命中），而不是单段基础伤害；且技能伤害与子弹共享 pin/rxn/od 三个乘区。

| 深度（deep） | `chamberDamage` | `Π_skill = pin×rxn×od`（03 Round 3 §B.12） | `M_cat` / `S`（发/回合） | 1 次超频释放预算（CBL 前）= 2.5×`chamberDamage`×1.5 | CBL 后（×`Π_skill`） | 占当回合解析输出 | 占 03 真实 `roundDamage` |
|---|---|---|---|---|---|---|---|
| R30 | 703 | 1.76×2.07×1.95 = **7.11** | 2.26 / 5 | 2,636 | ≈ **18.7k** | **33%** | —（03 未公布 R30 deep） |
| R60 | 916 | **25.3** | 3.60 / 6 | 3,435 | ≈ **86.9k** | **17%** | **≈11%**（781.4k 净额） |
| R100 | 1,115 | **56.3** | 3.60 / 6 | 4,181 | ≈ **235k** | **17%** | **≈13%**（1.82M 净额，已扣拦截耗弹） |

解析式（不依赖手算，便于 03 后续调参自动跟随）：

```
share = (damageBudgetMult × ocMult × Π_skill) / (S × Π_bullet)
      = (damageBudgetMult × 1.5) / (S × M_cat)        // Π_bullet = Π_skill × M_cat
R30: 3.75 / (5 × 2.26) = 33%   R60/R100: 3.75 / (6 × 3.60) = 17%
// 若 03 收紧弹量：S=4 → R30 41% / R60 26%；S=6 → R30 28% / R60 17%
// 03 的「真实 roundDamage」（含溢出、多段、CBL 二次增益）比上式分母高 ≈2×，故实测 11–13%
// Π_skill 取 03 Round 4 的技能链：R30 7.11 / R60 25.3 / R100 56.3（od 降为 1.95/2.97/4.00）
```

结论：deep 构筑下一次超频释放占**解析输出**的 **17–33%**（对 03 真实 `roundDamage` 约 **11–13%**，因真实值含击杀溢出、多段命中且 R100 已扣拦截耗弹），**永远低于子弹主体**，不靠自乘、不会主导；而预算体量恒为 **3.75 发炮膛弹**的期望伤害（非超频释放为 2.5 发），即一次释放就抵得上 2–4 发的份量，所以「引爆能推进战场」而不只是装饰。`damageBudgetMult` 是单一旋钮（P1 平衡阶段可在 1.5–4.0 间调）。R30 的 `M_cat` 取 03 的深度 cap 2.26（该档最小值，使份额最大化），因此 **33% 本身就是上界**。
- **弹量敏感性（预先回应 03 R2-F）**：`share` 与 `S` 成反比。若 03 把真实弹量收紧到 `S=4`（格挡/拦截又占掉部分弹药），则 R30 上界 41%、R60/R100 上界 26%；**最坏组合（S=4 + 全层拉满）仍 41.5% < 50%**，子弹始终是主体。02 不需要为弹量变化改任何常数，只需让这一行跟随 03 的 `S`。

---

## 7. 晶石远程敌 ↔ 技能：拦截与反射

接口沿用 03（board #193，已写进 03 §A.5）：`game.enemyProjectiles[]`（独立数组）项 `{id, ownerId, archetype, damage, crystalCharge, hp, state:'telegraph'|'flight'|'reflected'|'dead', lane, pos, vel, parryWindow}`；`combat_crystalShot_reflect(shot, {source:'skill'|'bullet'|'parry'|'rail', ratio, projectile:null}) → {shard, resonanceGain}`，其中 **`ratio` = 本次记账的共鸣点数（红队 DECISION-2 #209 原文：技能反射传 `ratio:3`）**，晶片伤害与此解耦（技能反射的 `shard` 伤害由 03 的 `shardXCoeff 0.15×HP_c` + `shardPCoeff 0.5×命中` 决定，不因 `ratio` 放大）。晶片伤害与 `crystalResonance` 记账全部归 03（单一写入口），**02 不写 `crystalResonance`**（配合 B6）。晶石敌首现 **R8**（03 `gateStartDepth`）。

| 规则 | 级 | 起始 | 内容 |
|---|---|---|---|
| **通用拦截（所有技能）** | P0 | 槽 1 已觉醒，且场上存在晶石弹（实际 ≥R8） | 任何技能释放时，把距防线最近的 `skill.cost` 发 `state ∈ {telegraph, flight}` 晶石弹置为 `dead`（击碎：不反射、无伤害、**不产生 `crystalResonance`**——资源只走 §7.1 的防御反射通道）。没有防御技的构筑也有反制手段 |
| **防御技自动反射窗（任意 `defense` tag 技能）** | P0 | T2 | **任意**带 `defense` tag 的技能释放后设 `parryWindow = { expiresAtEnemyTurnEnd: true, remaining: 2 + skillLevel }`：本次敌方回合内撞到屏障/防线的晶石弹**不扣屏障**，自动调用 `combat_crystalShot_reflect(shot, {source:'skill', ratio:3})`（**3 点/次，≤2 次/回合**，§7.1）；本回合反射 ≥2 发（=6 点）可开启共鸣爆发。**全自动、零触控**（B11.3）；`defense` tag 现覆盖 7 个候选（§5.1），构筑只需「≥1 个防御技」，不绑定具体技能 |
| 冻结悬停 `skill_chrono_freeze` / `skill_frost_prison` / `skill_res_cryo` | P1 | T2 | 晶石弹 `shot.stasis = true; vel = 0`（03 的 `state` 枚举不变），至本玩家回合结束；子弹命中走 03 `source:'bullet'` 流程；冻结敌人本回合 `telegraph` 弹置 `dead` |
| 引力轨道 `skill_gravity_well` | P1 | T2 | 飞行中的晶石弹转为轨道晶片，炮膛弹 `pierce +1`/片（≤3） |
| 静电拦截 `skill_static_field` / `lightning_shield` 变异 | P1 | T2 | 自动拦截 `2 + skillLevel` 发 |

每枚晶石弹只能被处理 1 次（`state` 离开 `telegraph/flight` 即不可再选中；I9）。

### 7.1 技能反射供给契约（03 表 B-7 的 OD 依赖，Round 4 + 红队 DECISION-2）

03 #208 的 1M 依赖技能拦截：R100 deep 需 **9 点 = 2 技能(6) + pin 银行(2) + 1 发击落(1.2)**，净额 1.82M；纯弹药流要 6 发（整回合弹药）才能凑够。按红队 **DECISION-2（#209）**，供给不得绑定具体技能，所以通道是「**任意 `defense` tag 技能**的自动反射窗」：

| 参数（`CONFIG.skillSynergy.crystal`） | 值 | 理由 |
|---|---|---|
| `parryTag` | `'defense'` | 红队要求「不得要求某一个技能」；`defense` 现覆盖 `skill_alchemy_aegis` / `skill_phoenix_blessing` / `skill_static_field` / `skill_chrono_freeze` / `skill_frost_prison` / `skill_res_cryo` / `skill_gravity_well` 七个候选（§5.1），另加 `lightning_shield` 词条 |
| `reflectsPerTurnMax` | **2** | 每回合最多 **2 次反射生效**（不是 2 次释放）；一次释放的窗口 `remaining = 2 + skillLevel ≥ 3` 足以覆盖 2 次 |
| `reflectResonanceRatio` | **3 点/次** | 与 03 表 B-7 的 `2×3 = 6` 逐点对应；**按次给、不按击碎发数**（撞到 3 发仍是 3 点/次），避免「多敌=多资源」 |
| 弹药消耗 | **0** | 技能释放只花 SP；不走 `ammoQueue`、不扣 `shotsRemaining`，不与 pin 银行竞争 |
| 晶片伤害 | **不受 `ratio` 影响** | 03 #211 已确认：反射 `shard` 伤害 = `shardXCoeff 0.15 × HP_c`（X 段）+ `shardPCoeff 0.5 × 平均命中`（P 段），`ratio` 只记点数、不放大伤害 → **不需要额外 `damageMult` 字段** |
| 触发条件 | 本回合确实有晶石弹撞到窗口；T2 起；场上无晶石弹则 0 | 防「空放刷 OD」；R8 前无晶石敌 → 天然为 0 |

**为何这是付费的**：6 点/回合只靠 **1 次防御技释放**（1–3 SP，SP 每回合有上限见 §4.2），代价是构筑**必须带一个 `defense` tag 技能**并每回合给它 1–3 SP——这正好是红队 05 蓝图里 1M 的四条件之 (iii)「T2+ 且 ≥1 个防御技」。**不新增货币**，也不要求玩家改玩某个固定技能。若 03 改回纯弹药供给，02 无需改代码，只把 §6.3 的 `Π_skill` 换成 03 重跑链值即可。

---

## 8. 渐进解锁体验（认知负担）

| 阶位 | 典型回合 | 玩家新学到的事 | UI 新增 | 引导 |
|---|---|---|---|---|
| T0 | R1–R5 | 发射攒充能 → 觉醒「过载填装」；钉盘★槽给 SP | 无 | v13 原有 |
| T1 | R6–R9 | 「超频◆：下一次技能 ×1.5，并引爆弹药里的元素」；技能按钮上的小符文 = 被词条强化 | SP 盒内超频菱形 ≤1、变异图标 | 首次获得超频 1 条 Toast + 真理之书条目 |
| T2 | R10–R19 | 「超频引爆 2 种形态 → 共鸣爆发：接下来 2 发更痛」；屏障会自动反射晶石弹 | SP 盒爆发行（显示有效倍率）| 首次开启爆发 1 条 Toast |
| T3 | R20+ | 上限变高（无新概念） | 菱形 ≤3、变异图标 ≤2 | 无 |

- 每阶只弹 1 条首次 Toast（`progressive_disclosure.js` 新增 `SKILL_SYNERGY_T1 / T2 / T3`，看过不再弹）。
- `sk.desc` 不改；联动说明只放在技能指南抽屉的「联动」分区，按当前阶位过滤（未解锁内容不显示）。

---

## 9. 不变量

| ID | 不变量 | 落点 |
|---|---|---|
| I1 | `origin:'skill'` 或 `sourceId` 以 `skill:` 开头的伤害不产生充能、SP、超频 | `combat_skillCharge_onHit / onBreak` 入口 |
| I2 | P0 无回声施放（`depth ≡ 0`）；`_skillSynergyLock` 防重入（管线执行中再次点击直接忽略） | `runSkillPipeline` |
| I3 | 复制上限（P1）：剑 ≤12/次（全局 80）、风锚 ≤2/次（anchorCap 4/6）、风暴核放电 ≤4/次；复制体带 `_catalystCopy`，不能再被复制 | §6.2 |
| I4 | 引爆必有消耗：温度归零 / 毒层 ×0.5 / 解冻 / 移除感电 | §6.2 |
| I5 | 超频 ≤ `capByTier`；每回合获取 ≤2；银行 ≤2.0 | `combat_skillOverclock_add` |
| I6 | `skillCatalystMult ∈ [1, U_CAP[tier]]` 且有限；敌方回合开始 `catalystStacks = 0`、爆发关闭；最终生效值由 03 硬钳 `min(U, cap(d), Upc(d))` 决定，本稿不替代它 | `combat_skillSynergy_onEnemyTurnStart` |
| I7 | 共鸣爆发每玩家回合最多开启 1 次，不叠加 | §4.3 |
| I8 | 每次释放催化伤害（CBL 前）≤ `damageBudgetMult(2.5) × chamberDamage × ocMult` | §6.3 |
| I9 | 每枚晶石弹只处理 1 次；02 不直接写 `crystalResonance` | §7 |
| I10 | T0（R1–R5）：②④ 早退、`ocMult ≡ 1`、银行不兑换、`skill_point` 溢出维持 v13 行为 → 与 v15.3 逐位一致 | `tier === 0` 分支 |
| I11 | **仅 `defense` tag 技能**可开反射窗：≤2 次反射/回合、每次 `ratio:3`、**0 弹药**、`ratio` 不影响晶片伤害；通用拦截不产资源 | §7.1 |

---

## 10. 数值走查（采用 03 基线）

| 场景 | 阶位 | `chamberDamage`（03 基线 ÷ S） | 释放序列 | 关键结算 | `U_cat` → 有效值 |
|---|---|---|---|---|---|
| R3–R5 新手 | T0 | — | 过载填装（1 SP） | 与 v13 相同：+1 伤 / +1 属性 / +2 弹射 | 1.0 → 1.00 |
| R7 火流派（typ） | T1 | ≈30 | 超频·焦土引爆（2 SP） | 原效果 ×1.5；`meltdown` 变异 `tempUp 45→67`、solar 系数 +0.2；solar（rank 1，K=0.8+0.2=1.0）引爆 3 名过热敌，各 `30×1.0×1.5=45`，合计 135 ≤ 预算 180（R7 普通敌 HP≈40） | 1.0（T1 无乘区） |
| **R15 雷系（deep）** | T2 | 381 | 超频·超导链雷 → 过载填装 | tesla 6 条链（首段 `381×0.75×1.5≈429`）+ prism 聚变 → `catalystHits=2` 开窗 +0.5；stacks 5 | 1+1.0+0.5 = 2.5 → 03 硬钳 **1.45** |
| **R30 火毒（deep）** | T3 | 703 | 超频·瘟疫爆裂 → 超频·焦土引爆 | 两次释放各 3 个形态（plague/solar/prism）→ stacks 8，爆发 +1.0；每次预算 2.5×703×1.5=2,636（CBL 后 ×7.11 ≈ 18.7k） | 1+1.6+1.0 = 3.6 → **2.26** |
| **R60（deep）** | T3 | 916 | 同上 | 每次预算 3,435（CBL 后 ×25.3 ≈ 86.9k） | 3.6 → **3.60** |
| **R100（deep）** | T3 | 1,115 | 同上 | 每次预算 4,181（CBL 后 ×56.3 ≈ 235k） | 3.6 → **3.60** |

> 表中 `U_cat` 为交给 03 的原始值，箭头后为 03 `min(U, cap(d), Upc(d))` 硬钳后的 `M_cat`（与其表 B-3 逐格一致）。本版技能侧原始上限 4.0；100 万+ 由 03 的五个乘区共同达成，且按其口径只承诺**真实 `game.roundDamage`**（含溢出，deep 首次过线约 R68，03 Round 4），技能侧不单独承担。

---

## 11. 数据契约、存档与改动清单

### 11.1 配置 `CONFIG.skillSynergy`（`src/config.js`）

```js
skillSynergy: {
  enabled: true,
  tierRules: { t1: { requires: 'slot2_unlocked', minRound: 6 }, t2: { round: 10, bossKills: 1 }, t3: { round: 20, bossKills: 2 } },
  overclock: { capByTier: [0, 1, 2, 3], perRoundGainCap: 2, outputMult: 1.5, overflowCharge: 0.25,
               bankCap: 2.0, bankPerCharge: 1.0, bankChargesPerRound: 1, jackpotFirstPerRound: true },
  catalyst: { stackValue: 0.2, stackCapByTier: [0, 0, 5, 10], uCapByTier: [1, 1, 2.5, 4.0],
              overclockExtraStack: 1, damageBudgetMult: 2.5, displayMinEffective: 1.15 },
  burst: { shots: 2, bonusByTier: [0, 0, 0.5, 1.0], openCatalystHits: 2, openReflects: 2 },
  mutation: { maxByTier: [0, 1, 1, 2], enabledHooks: 'P0' },
  pulse: { enabled: false /* P1 */, countByTier: [0, 0, 1, 2], overclockExtra: 1 },
  crystal: { interceptPerCost: 1, aegisParryBase: 2, parryTag: 'defense', reflectsPerTurnMax: 2, reflectResonanceRatio: 3, reflectAmmoCost: 0 },
  p2: { grandResonance: false, echoCast: false, pinboardEchoMarks: false, furnaceSeals: false, keepOverclockToggle: false },
}
```

### 11.2 唯一持久化字段表（B10）

存档点说明：`round_start`、`gathering_idle`、`combat_idle` 为现有 `sys_getRunSavePoint` 返回值；`combat_idle` 可以落在玩家回合中途（已打出若干发），所以 02 的回合态字段**全部持久化**，不依赖「存档只在回合边界」。

| 字段 | 所有者 | 构造（新局） | 重置时机 | 读档默认 / 校验 | 存档点 |
|---|---|---|---|---|---|
| `skillOverclock {charges, gainedThisRound, lastGainRound, jackpotRound}` | 02 | 全 0 | `gainedThisRound` 每回合开局清零；`charges` 局内不自动清 | 缺失 → 全 0；`charges` 截断到 `capByTier[tierPeak]`；非有限 → 0 | 全部 |
| `skillSynergyTierPeak` | 02 | 0 | 新局 | 缺失 → 由 `round` / `bossDefeatedLog` 重新派生 | 全部 |
| `pinboardSpChargeBank` | 01 写入 / 02 兑换 | 0 | 新局 | 缺失或非有限 → 0；截断到 [0, 2.0] | 全部 |
| `catalystStacks` | 02 | 0 | 敌方回合开始 | 缺失 → 0；截断到 `STACK_CAP[tier]` | `combat_idle` |
| `resonanceBurst {active, shotsLeft, bonus, openedTurn}` | 02 | 关闭 | 敌方回合开始 | 缺失或字段非法 → 关闭（按 `malformedWindAnchor` 同口径记 malformed） | `combat_idle` |
| `skillTurnState {turnId, overclockedCasts, reflectsThisTurn, burstOpened}` | 02 | 全 0 | 敌方回合开始 | 缺失 → 全 0 | `combat_idle` |
| `parryWindow {remaining, expiresAtEnemyTurnEnd}` | 02 | null | 敌方回合结束 | 缺失 → null | `combat_idle`（玩家回合内释放、敌方回合生效；敌方回合本身不是存档点） |
| `_skillSynergyLock` | 02 | false | 管线结束 | **不持久化**；为 true 时 `_sys_hasRunSaveBlockers()` 返回 true（拒绝存档） | — |

- 旧存档：上述字段缺失时取默认值，行为与 v15.3 一致（T0 等价测试覆盖）。
- P2 预留名 `pinboardEchoMarks`、`furnaceCatalystSeals` 本版**不写入**存档。
- `pinboardComboMult` / `pinboardResonanceSnapshot` 的持久化归 01/03（B10 由其补全），02 不读不写。

### 11.3 文件 / 符号改动计划（P0）

| 文件 | 符号 | 改动 |
|---|---|---|
| `src/combat/skill_synergy.js`（新） | `runSkillPipeline(game, skill)`、`getSkillSynergyTier(game)`、`computeSkillCatalystMult(game)`、`RUNEWORD_SKILL_HOOKS`、`FORM_CATALYSTS`、`clampFinite` | 纯函数 + 钩子表，可在 Node 中单测 |
| `src/combat_system.js` | `combat_activateSkill` | 扣 SP 后交给 `runSkillPipeline`；原 `methodId` 分发整体下沉为段③（逻辑不改） |
| 同上 | `combat_skillCharge_onHit` / `combat_skillCharge_onBreak` | 入口按 `damageMeta` 早退（I1） |
| 同上 | `combat_skillCharge_onShot` 调用点（L7296 附近） | 出膛时 `resonanceBurst.shotsLeft--` |
| 同上 | 新 `combat_skillOverclock_add(n, source)`、`combat_skillSynergy_onEnemyTurnStart()` | 资源与回合清理 |
| `src/entities.js` | `skill_point` 分支（L3043） | SP 已满且 tier ≥ 1 → `combat_skillOverclock_add(1, 'slot')` |
| `src/game_system.js` | 回合开局 SP 补给段（L3101）、`sys_saveRunState`、`sys_loadRunState`、`_sys_hasRunSaveBlockers` | 银行兑换、`gainedThisRound` 清零、§11.2 字段存读与校验、锁判定 |
| `src/config.js` | `CONFIG.skillSynergy`、`SKILL_DB[].tags` | 只加字段，不改既有数值 |
| `src/ui/hud.js` | `ui_renderMobileCombatDock`、技能指南抽屉 | 超频菱形、变异图标、爆发行、「联动」分区 |
| `src/ui/progressive_disclosure.js` | 键表 | `SKILL_SYNERGY_T1 / T2 / T3` |

跨稿依赖（不计入 02 文件数）：03 在 `damage_calc.js` 按 §3.3 规则落位 `cat` 层与 `damageMeta`；01 写 `pinboardSpChargeBank` 并发 `pinboard:jackpot`。

---

## 12. 移动端 `390×844` 呈现规格（B11，遵守 v15.1 十二铁律）

全部新元素都放在**现有**矩形内：`.mcd-sp-box`（SP 盒）与 `.mcd-skill-btn`（技能按钮）。不新增任何外部矩形，因此与红队要求的全局槽位图不产生新的重叠关系；蓝图槽位图只需继续使用这两个矩形现有的 x/y/w/h（由 `getCombatPlayfieldMetrics()` 推出）。

| 元素 | DOM / 位置 | 尺寸与颜色 | 规则 |
|---|---|---|---|
| 超频菱形 `.mcd-oc-gems > .mcd-oc-gem` | `.mcd-sp-box` 内，紧接现有 `.mcd-sp-gems` 下方同一列（文档流，不绝对定位） | 每枚 **10×10px** 菱形（`transform: rotate(45deg)`，0px 圆角），满 `#f8fafc` 铂白 + 1px `#0f172a` 描边，空 `#334155`；与 SP 圆形宝石**形状编码**区分 | T0 时容器 `display: none !important`（铁律 4）；阶位变化是低频离散事件，T1 起常驻占位，不再跳变 |
| 变异图标 `.mcd-skill-mut` | 现有 `.mcd-skill-top` 行内（与 Lv 角标、费用同行），文档流 | 12×12px 词条符文图标，T3 至多 2 枚；无变异时不渲染 | 按钮本体不挂 `flex-col`，内容包 `<span class="mcd-skill-stack">`（铁律 1）；文本子节点 `flex: 0 0 auto` |
| 共鸣爆发行 `.mcd-burst-line` | `.mcd-sp-box` 内最后一行 | 11px 单行：`共鸣 ×1.38 · 剩 2 发`，前景 `#f8fafc` / 背景 `#1e293b` 成对声明（铁律 3） | T2 起**预留高度**：未激活时 `visibility: hidden`（不 `display: none`），激活不引起布局跳变；有效值 < 1.15 只显示「共鸣 · 剩 2 发」 |
| 爆发中的技能按钮 | `.mcd-skill-btn.is-burst` | 2px `outline` 用技能自身 `--skill-color`，`outline-offset: -2px`（不改变盒尺寸） | 配 `border-image: none !important` 护盾（铁律 2） |
| 战场 VFX（引爆、反射晶片） | Canvas | 颜色沿用技能自身 `color` 与元素色；不使用机构紫/黄铜或敌弹品红 | 坐标取 `getCombatPlayfieldMetrics()`（铁律 8）；受 `perfQualityLevel` 粒子预算 |
| 技能指南抽屉「联动」分区 | 现有 `ui_openMobileSkillGuide` 内新增分区：当前可生效变异 / 在场催化形态 / 超频与银行进度 | 结构化列表 | 导语不重复列表内容（铁律 12） |

- 无需新增触控热区（超频自动消耗、屏障反射全自动）；技能按钮触控尺寸不变。
- 装饰元素最小尺寸 10px（超频菱形），无 <8px 元素。

---

## 13. 验收（B13）

| 测试文件 | 类型 | 用例 |
|---|---|---|
| `tests/validate_v154_skill_synergy_t0_parity.mjs` | **真实管线对拍** | 用真实 `combat_system` / `game_system` 混入（与现有 `validate_v151_*` 相同的加载方式，不 mock 伤害计算），固定种子跑 R1–R5，分别在「起始盘」与「装满 01 P0 机构」两种配置下，与 `CONFIG.skillSynergy.enabled=false` 基线比较**每个动作后**的：`skillPoints`、`skillChargeActualValue`、`skillChargeLevel`、`firstSkillChargeUnlocked`、`activeSkills` id 列表、`equippedSkillIds`、各敌人 `hp / temp / poison / frozen`、`roundDamage`、伤害日志（amount / type / shotId）、`runFragments`、`playerShield`。允许差异仅限 `pinboardSpChargeBank` 累积值 |
| `tests/validate_v154_skill_synergy.mjs` | 机制 | ① SP 满时命中 `skill_point`：T0 无额外收益 / T1 +1 超频；每回合超频 ≤2；② 银行跨回合结转、1.0 换 1、上限 2.0；③ 10 条 P0 变异逐条：激活词条 + 匹配技能 → `ctx.mutations` 含该 effectId，不匹配为空；④ 6 个引爆催化的消耗断言（温度=0、毒层减半、解冻、感电移除）；⑤ 预算：任意构筑下 ④ 段 CBL 前伤害 ≤ `damageBudgetMult(2.5)×chamberDamage×ocMult`，超预算时各目标等比缩放且总和不超；⑥ 循环守卫：任意词条与形态组合连续释放 100 次，SP/超频无净增、无重入；⑦ 种子化 10,000 局蒙特卡洛：`skillCatalystMult ∈ [1, U_CAP[tier]]` 且有限；⑧ 晶石：同一枚弹不会被处理两次，反射 ≥2 次即开 1 次爆发（在 ≤2 次/回合上限下 3 次不可达）；无 `defense` tag 的技能不产共鸣点、有 `defense` 时每回合反射点 ≤6（2×3）、每次恒 3、不扣 `ammoQueue`、无晶石弹时为 0 |
| `tests/validate_v154_cat_reachability.mjs` | **生产方可达性（R2-B）** | 不注入 `U_cat`，而是从真实资源流推：初始 `SP = maxSkillPoints`、`skillOverclock` 按 §4.2 三源获得、钉盘银行取 01 ledger 实值。在 R15/R30/R60/R100 各档构筑（low = 从不用技能；typ = 每回合 1 次；deep = 每回合 2 次）跑 200 回合，记录可达到的最大 `U_cat`，断言 typ ≥2.1、deep ≥2.5（R10–19）/≥3.6（R20+），且 none 低于 03 的填充率假设（0.5 / 0.85） |
| `tests/validate_v154_skill_e2e.mjs` | **真实管线 e2e** | R30 deep 夹具：真实 `combat_activateSkill` → 子弹出膛 → `enemy.takeDamage`，断言 ① 技能伤害记账 `origin:'skill'` 且未乘 `cat`；② 爆发窗内两次出膛的 `projectile.cbl.cat` 等于开窗后的值，第 3 次出膛恢复；③ `game.roundDamage` 中技能占比落在 §6.3 区间 |
| `tests/validate_v154_save_roundtrip.mjs`（与 01/03 共用） | 存档往返 | `sys_saveRunState → JSON.stringify → JSON.parse → sys_loadRunState`，在 `combat_idle`（爆发激活、超频 2 枚、`parryWindow` 已设）时存档，读档后 §11.2 字段逐项一致；`_skillSynergyLock=true` 时 `sys_getRunSavePoint` 返回 null；旧存档缺字段零报错 |
| WebKit 390×844（并入蓝图 13 屏） | 视觉 | ① T0 战斗坞：无超频菱形、无爆发行；② T1：1 枚菱形 + 变异图标；③ T3 爆发激活：3 菱形 + 2 图标 + 爆发行，`getBoundingClientRect` 断言全部包含在 `.mcd-sp-box` / `.mcd-skill-btn` 内、零溢出、`console.error = 0` |

---

## 14. 待对齐事项

| 对象 | 事项 |
|---|---|
| `@combat-1m-architect` | 03 §B.5 已写入 `origin:'skill'` 乘 Π{pin, rxn, vuln, od}、不乘 cat（R2 已对齐）；层键 `'cat'`；出膛快照 `projectile.cbl.cat`；复算采用 §4.4 的 `U_cat` 档位表（上限 4.0）与 02 §6.3 的 2.5×预算系数；03 表 B-3 的 Skill Cat 列与 §4.4 已逐格对齐；**R5-A（DECISION-2）已采纳 `ratio:3`**：02 传 `ratio:3` 并要求它只进共鸣记账（晶片伤害 ×1）；03 #211 已确认 `ratio` 不乘 `shard` 伤害（那由 `shardXCoeff` / `shardPCoeff` 决定），且 `parryWindow` 允许任意 `defense` tag 技能设置；03 Round 4 的 `boss.mult → P0`（DECISION-1）不由 02 兑现，但 02 不引用任何 Boss 回合数 |
| `@pinball-architect` | 01 §5.3 表中「≤0.6 转技能充能」改为 02 §4.2 的银行规则（跨回合结转，上限 2.0，每满 1.0 换 1 枚超频，T0 只累积）；`isMultiballExtra` 额外球不得触发 `skill_point`（B7）；R2-C 点名：01 §9.3 芯片文案的层键需改为 `combat_getEffectiveLayerMult('pin')`，不得用硬编码倍率 |
| `@red-team-auditor` | **Round 5 核查**：变更表 B1/B4/B5/B9/B10/B11/B12/B13 + R2-C/R2-D/R3-A/**R4-A/R5-A**。定稿数值：`damageBudgetMult = 2.5`、`Π_skill` R30 **7.11** / R60 **25.3** / R100 **56.3**、1M 过线 **R68**（R60 781.4k、R100 1.82M 净额）、技能占比 11–13%；DECISION-2 已落为 §7.1（任意 `defense` tag、`ratio:3`、≤2 次/回合、0 弹药） |
