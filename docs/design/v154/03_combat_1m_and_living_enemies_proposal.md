# V15.4 · 03 战斗提案：晶石寄生活体敌人 × 100 万+ 复利伤害架构（Round 5）

> 作者：`combat-1m-architect`｜版本：**Round 5**（回应 [04 红队](./04_red_team_adversarial_audit.md) Round 1 BLOCKER-1…13 + Round 2 #201 的 R2-A/B/C/D + Round 3 #206 的 R2-E/F + Round 4 #209 的 DECISION-1 / DECISION-2 与四条件 1M 口径）｜范围：仅设计稿，**未改 `src/`、`docs/design/campaign/`**。
> 可复算模型：[03_combat_1m_calc.mjs](./03_combat_1m_calc.mjs)。真实 import `src/combat/damage_calc.js`，含 10,000 局种子化蒙特卡洛、生产端可达性 + 拦截成本核算与全部断言；`node docs/design/v154/03_combat_1m_calc.mjs` 退出码 0，末行 `ASSERT OK`。
> 基线回归：`node tests/validate_v151_scoring_scale.mjs` 仍 6/6 PASSED（本稿不改其被测符号的默认行为）。
> 剧情/NPC：零剧情文本，只给机制代号。

## Round 5 变更表（逐条回应 #209：DECISION-1 / DECISION-2 / 四条件）

| 项 | 结论 | 改动（位置） |
|---|---|---|
| **DECISION-1**（R50–R100 Boss 一回合内被秒，不能当 P2） | **已接受：`boss.mult` 升级为 P0 曲线 `BM(d,τ)`** | ① 删除「Boss 只用模板血量 8.5」的 P2 说法；② 新增 `boss.multKnots` 节点表（`[d, BM(τ0), BM(τ1), BM(τ2), BM(τ3)]`，节点间对数线性；**τ0 与 d≤5 恒 8.5**），由 `boss.targets = {1:3.0, 2:2.5, 3:2.0}` 在**表 B-3 各档代表填充率**上反解（§B.7.2）；③ **只加 Boss 血量**：不动杂兵 `HP_c`、不动守门表、不动层上限；Boss 血量只进「真实 roundDamage」的承伤池，因此 1M 不可能回退；④ 实测：R40–R100 `typBoss` **3.00**、`deepBoss` **2.00**（R6–R30 deep 亦 2.00），断言 `[2.5,3.5]` / `[1.5,2.5]` 全过；⑤ R100 deep 真实 **2.15M**、拦截后净额 **1.82M ≥ 1M**，过线深度仍 **R68**。 |
| **DECISION-2**（OD 不能只认 `skill_alchemy_aegis` / `skill_phoenix_blessing`） | **已接受，且写成 03 的硬依赖** | 公式不变，改的是可达性写法：把「02 提供拦截技能」统一改成 **「任意 defense-tag 技能在 τ≥2 释放后开 `parryWindow`」**（§B.12、§B.11 场景 B、§B.13-6）。若 02 拒绝泛化，则 `Upc_od` 必须降到 3.1 且 1M 声明撤销——本稿把这条写成阻断条件，不做静默降级。 |
| **四条件 1M 口径**（blueprint §C.4-N1） | 已采纳为 §B.1 定稿句 | 1M = (i) R≥68 + (ii) 五层 ≥0.75 填充 + (iii) τ≥2 且有 ≥1 个 defense-tag 技能 + (iv) Boss 暴露回合；typ 永不过线（R100 ≈25 万）。本轮**不改**任何层上限与 `H` 标定。 |

## Round 4 变更表（逐条回应 #206）

| 项 | 结论 | 改动（位置） |
|---|---|---|
| **R2-E**（每个 τ 边界都是投资悬崖：f=0.249 拿 1.00×，f=0.251 拿 0.58×） | **已改：改为在下界标定 + 硬上限钳制** | ① `H_k` 不再在档中点标定，改在**档下界**（f = 0.25 / 0.50 / 0.75）标定；② 目标回合先过 `min(target_k, 0.98 × 旧版 Boss 回合)`，保证「下界构筑不比旧版慢」；③ 再对每档取 `H_k = min(求解值, Π(下界))`，于是**边界处比值恒 ≥1.00**（实测 1.01–1.16 at R6–R40，4.25–66.4 at R50–R100）；④ 守门改为 `f∈[0,1]` 步长 0.0025、**R6–R100 全程**扫描，断言 `min ≥ 0.95` 且 `每个边界 ≥ 1.00`。实测：全程最小值 **1.000**（f=0，τ0，即 Π≡1），边界最小值 **1.014**。⑤ 形状说明（表 B-6）：档内比值随填充**单调上升**，跨档回到 1.0——锯齿而非悬崖，买模块的瞬时代价是「回到旧版 1.00×」，永远不会低于旧版。 |
| **R2-F**（OD 物理上产不出：7 发/敌与 §A.3 矛盾；`playerShield` 默认 0；拦截要吃弹药而模型不扣） | **已改：供给改为真实值 + 拦截成本入账** | ① 晶弹供给改为 **1.4 发/敌/波**（α_flea 1 发/回合、α_swoop 1 轮 3 片、β_spire 蓄力 2 回合 1 发），R100 = 4 敌 × 1.4 = **5 发**（红队上限 4–6）；§A.3/§A.4 同步改写，删掉「每 3.2 s 一发」；② 拦截分三条路径并各自记账：**技能拦截**（02，≤2 次/回合，`ratio 3` → 每次 3 点，**不耗弹药**）、**弹药击落**（1 点/次，**耗 1 发**）、**自动格挡**（需 `playerShield ≥ 1`，默认 0 → 模型按 0 计，保守）；③ deep 的 od 填充率因供给收紧降到 **0.75**；④ 表 B-7 新增 `odEvents / skillInt / ammoInt / forfeit / netRoundDamage` 五列，`net = 输出 ×(1 − ammoInt/S) + 晶片回流`；⑤ 断言：**R100 deep 净额 1.82M ≥ 1M**、R60 deep 781.4k ≥ 600k、deep 发射击落 ≤ 2 发（≤⅓ 弹药）；⑥ 守门表按红队要求扩到 **R40–R100**（表 B-6 已含 R50/60/70/80/90/100）。 |

## Round 3 变更表（保留存档）

| 项 | 结论 | 改动 |
|---|---|---|
| **R2-A**（低投入撞墙 0.26×） | 结构性修复 | `H(d,τ)` 按构筑档分层（§B.2.5），τ0 ≡ 1；τ 只读上一波已达成的层填充率几何均值，量化 4 档 + 每波 ±1 档 + 降档需 3 波，非 DDA。产品决定 + `共振补给` 兜底写在 §B.2.5 末。 |
| **R2-B**（生产端可达性） | 已收紧 | pin 用 01 §5.3 的 **p95 曲线**；cat 用 02 深度参考 3.6；rxn 上界 = `1+0.5×min(8, 弹药可用 id 数)`；deep 的 pin/cat fill 0.80；表 B-7 逐档核算；e2e 新增「不注入、真驱动生产端」场景。 |
| **R2-C**（02 引用旧值） | 已给 SSOT | §B.12 替换表；层算子只有硬钳。**pin 因 p95 收紧：R30 1.95 / R60 3.05 / R100 3.75**。 |
| **R2-D**（口径措辞） | 采纳 | §B.1 定稿句，02 逐字照抄。 |

## Round 2 变更表（保留存档）

| BLOCKER | 结论 | 改动 |
|---|---|---|
| 1 1M 不可复现 | 已改 | 每层 Upc 逐字段（表 B-1）；层算子硬钳；删除 max 档与手填数；1M = `game.roundDamage` 且按承伤量截断。 |
| 2 数字无意义 | 已改 | Boss 血量只依赖深度与 τ；新增 Boss 回合表与溢出连锁。 |
| 3 早期滚雪球 | 已改 | 深度爬坡 `s(d)^1.5`；R6–R20 清场表（表 B-4），deep 清场 ≥1.42 回合。 |
| 4 技能 × CBL | 已改 | `damageMeta` 契约；技能不乘 `cat`；`chamberDamage` 在 CBL 之前取。 |
| 5 死链 | 已改 | 灌注 id `infusion_<element>`，每敌人每回合 ≤1 步。 |
| 6 共鸣多写 | 已改 | 唯一写入口 `combat_addCrystalResonance`：R≤5 返回 0、单回合 ≤12、pin 银行 ≤2 且需当回合有晶石事件。 |
| 7 / 8（01 专属） | 不适用 | 无 03 依赖。 |
| 9 接口错位 | 已改 | §B.9 统一键 + 别名 + 采样时刻；晶石敌首现 R8。 |
| 10 存档 | 已改 | §A.9 + `_sys_hasRunSaveBlockers`（含 `buildTier`）。 |
| 11 手机端 | 已改 | §A.7 形状编码、自动格挡兜底、120 px 格挡区 + 0.4× 慢放。 |
| 12 范围 | 已改 | 交付分级。 |
| 13 Mock 盲区 | 已改 | §B.11 真管线 e2e + R5 逐位对拍 + WebKit 2 屏。 |
| W-3 / W-6 | 采纳 | R8–R12 不施加晶淤；数字格式只替换飘字与面板。 |

## 交付分级（BLOCKER-12）

| 级别 | 内容 | 文件 / 符号 |
|---|---|---|
| **P0** | CBL 五层、深度闸门、硬钳、**`H(d,τ)` 四档 + 构筑档 τ**、**Boss 血量倍数曲线 `BM(d,τ)`（DECISION-1，P0 配置表）**、`damageMeta`、出膛快照、溢出连锁、`clampHit`/有限性守卫；`combat_getEffectiveLayerMult` / `getCompoundBreakdown` / `addCrystalResonance` / `applyProjectileInfusion` / `getBuildTier`；`enemyProjectiles` + `α_flea` / `α_swoop` / `β_spire`；自动格挡 | 9 个文件：`config.js`、`damage_calc.js`、`combat_system.js`、`collision.js`、`projectile.js`、`enemy.js`、`spawn_system.js`、`game_system.js`、`ui/hud.js`。5 个测试：`validate_v154_compound_burst.mjs`、`validate_v154_e2e_damage.mjs`、`validate_v154_crystal_enemies.mjs`、`validate_v154_boss_pacing.mjs`、共享的 `validate_v154_save_roundtrip.mjs`。WebKit 2 屏 |
| **P1** | `α_skink`、`β_matriarch`、完美格挡点按奖励与慢放窗口、百万横幅、CBL 分解面板行、全局数字格式替换、真理之书条目 | +2 个文件 |
| **P2** | R>100 无尽调参、Grand 档接入、`BM` 节点遥测重标（只改配置表） | 只留接口 |

---

## 0. 证据底座

| 事实 | 位置 | 用途 |
|---|---|---|
| 单发对数软上限 knee=12 / scale=16 | `damage_calc.js` L67；`config.js` L717 | 不拆软上限，改走正交乘区 |
| `estimateRecipeExpectedShotDamage` | `damage_calc.js` L341 | 现有管线基线，也是 `chamberDamage` 口径 |
| 棱镜反应封顶 `cappedBase×1.8` | `combat_system.js` L5483 | 反应升阶层的来源 |
| 破绽暴露 `exposedDamageMult 1.35`；破绽在弹内触发后，同回合后续命中立即吃倍率 | `config.js` L1129；`combat_system.js` L5707–5709；`enemy.js` L1884 | 破绽层**替换**这个 1.35 |
| `takeDamage` 中 `this.hp -= actualDamage` 不截断，返回 `hpDamage` 含击杀溢出 | `enemy.js` L9224、L9431 | 「100 万」口径依据 |
| 防御链：蓄能甲（单次 ≤20% maxHp）、低伤免疫（<5%） | `enemy.js` L8878–9216 | CBL 放在 `takeDamage` 之前 |
| 元素聚变按 `maxHp × ratio` 计伤 | `damage_calc.js` L993 | 属 %HP 豁免类 |
| 敌人预警状态机、防线屏障 `playerShield` | `enemy.js` L3429–3522、L1693–1730 | 活体敌人复用 |
| **`playerShield` 初始值 0**（只由遗物/天赋授予） | `game_system.js` L1117 | 自动格挡**不能**当作默认可用的拦截路径（R2-F） |
| `Projectile(x,y,vel,config,isCopy,shotId,isLast,combatHost)` | `projectile.js` L53 | 晶弹与晶片都用它构造 |
| `_sys_hasRunSaveBlockers` / `sys_getSaveRunPoint` | `game_system.js` L4285–4330 | 存档门禁挂点 |
| `getCombatPlayfieldMetrics()` → `cannonRect / defeatLineY / dockRect / topSafeH` | `utils/emitter_geometry.js` L31–110 | 移动端槽位 SSOT |
| `enemyCols: 6`、`spawnProb: 0.42` | `config.js` L1191、L773 | 场上敌数 N≈12 |

---

# Part A · 晶石寄生活体敌人

## A.1 硬约束

1. 有机动，有带预警的远程晶弹。击落和格挡都会把晶弹反射成晶片，并产出共鸣。
2. **不新增致死途径**：失败条件仍然只有「敌人越过防线」。
3. **R1–R7 不刷活体敌人**，共鸣在 R≤5 恒为 0。
4. 复用现有系统：晶弹用 `Projectile` 加 `damageMeta.origin='enemyShot'`；防线用 `playerShield`；预警用 `telegraphing`。
5. 晶弹不与钉子或敌人碰撞。晶片不可再反射。寿命 600 帧。

## A.2 回合时序

敌人回合内发出瞄准意图，此时晶弹处于 `telegraph` 态，只画瞄准线。玩家战斗阶段**首发出膛**或**待机满 120 帧**时，晶弹进入 `flight`。战斗阶段结束时还在飞的晶弹立即快进结算。因此存档点永远落在 `telegraph` 态（§A.9）。

## A.3 原型（P0 三种，P1 两种）

| 级 | 代号 | 功能名 | 首见 | 血量（×`HP_c`） | 机动 | 攻击 | **每波发数** | 晶弹（速度 px/f · hp · 防线伤 · 共鸣 charge） | 形状 |
|---|---|---|---|---|---|---|---|---|---|
| P0 | `α_flea` | 棱隙跳蚤 | R8 | 0.6 | 相位跃迁：同行 ±1–2 列跳到空格 | 1 发针晶 | **1** | 3.2 · 1 · 1 · **1** | 细菱形 |
| P0 | `α_swoop` | 晶翼掠食者 | R11 | 0.8 | 俯冲：前进 2 行、后撤 1 行 | 扇形 3 片，±14° | **1 轮 = 3 片**（按 1 次发射计） | 2.2 · 1 · 1 · **1/片** | 三角 |
| P0 | `β_spire` | 共鸣孢塔 | R16 | 2.5 | `moveInterval 3` | 蓄力 2 回合后发晶迫弹；被**击落**裂成 3 片，被**格挡**不分裂 | **0.5**（每 2 回合 1 发） | 1.6 · 2 · 2 · **2** | 大六边形 |
| P1 | `α_skink` | 侧掠晶蜥 | R13 | 0.7 | 侧翼横移 2 列 | 斜射弹壁晶，最多反弹 1 次 | 1 | 2.6 · 1 · 1 · 1 | 人字形 |
| P1 | `β_matriarch` | 相位晶母 | R21 | 5.0 | 每 2 回合跃迁一次，原位留 1 回合晶影 | 追踪晶，转向 ≤2°/帧 | 0.5 | 1.8 · 2 · 2 · 3 | 圆环 |

**供给口径（R2-F）**：每只晶石敌**每波平均 1.4 发**（α 系 1、β_spire 0.5）。同屏晶石敌上限 `min(4, 1+⌊(d−8)/10⌋)`（R8–17: 1 · R18–27: 2 · R28–37: 3 · R38+: 4）→ **R100 = 4 敌 × 1.4 = 5 发/波**。这就是 §B.8 表 B-7 里 OD 可达性的唯一输入，**不再假设「每 3.2 s 一发」**。

生成：`p_living(d) = 0`（d<8），否则 `min(0.30, 0.06+0.012(d−8))`。d≥20 的 Boss 每次破绽恢复时伴生 1 只 `α_flea`。活体敌人不会获得 `clone / devour / jump` 词条。

## A.4 晶弹物理与拦截三条路径

- 晶弹放在独立数组 `game.enemyProjectiles`，不进 `game.projectiles`。
- 发射节奏由**回合**决定（见 §A.3 每波发数），不做「固定秒数连发」——这样 R2-F 的供给核算和实机一致。
- 碰撞（仅 `flight` 态）：
  - 玩家弹 × 晶弹：圆对圆，`r=9 px`，视觉 ≥18 px。玩家弹不消耗弹射或穿透次数，同一对 12 帧内只算 1 次。**该发玩家弹在本次命中后不再对敌人结算普通伤害**（这是 R2-F 的弹药成本，模型按 `ammoInt / S` 计入表 B-7）。
  - 激光 × 晶弹：线段对圆，每束每帧最多 1 发。
  - 晶弹 × 防线：`y ≥ defeatLineY − r` 时结算。
- 预算：在飞晶弹 ≤6（FIFO 排队），晶片 ≤8，每帧圆检测 ≤ 14 × 玩家弹数。

| 拦截路径 | 触发条件 | 共鸣 charge | 弹药成本 | 可用性 |
|---|---|---|---|---|
| **技能**（02） | 02 的拦截类技能命中晶弹 | `round(charge × ratio)`，`ratio ≤ 3` | **0 发**（占 1 次技能施放） | 每回合 ≤2 次 |
| **弹药击落** | 玩家弹命中晶弹且晶弹 hp 归零 | `charge`（α 1 / β 2） | **1 发** | 受 §A.4 弹药经济限制 |
| **自动格挡** | 晶弹进入 120 px 格挡区且 `playerShield ≥ 1` | `charge` | 0 发，**−1 屏障** | **默认不可用**（`playerShield` 初始 0，`game_system.js` L1117）；遗物/天赋解锁 |

**模型按最保守口径计**：自动格挡计 0 点（不假设玩家有屏障），只用技能 + 弹药两条路径，且弹药成本逐发扣减（表 B-7 `forfeit` 列）。

## A.5 拦截、格挡、反射与共鸣唯一入口

```js
game.combat_crystalShot_reflect(shot, { source: 'bullet'|'parry'|'autoParry'|'skill', ratio = 1, projectile = null })
  → { shard: Projectile|null, resonanceGain: int }      // 内部调用 combat_addCrystalResonance，调用方不得再加
game.combat_addCrystalResonance(n, source: 'bullet'|'parry'|'autoParry'|'shard'|'skill'|'pin') → int 实际入账
```

| 方式 | 触发 | 共鸣 | 晶片系数 `k` | 屏障消耗 |
|---|---|---|---|---|
| 击落 `bullet` | 晶弹 hp 归零 | +charge | 1.0 | 0 |
| **自动格挡** `autoParry`（P0，默认开） | 晶弹进入格挡区，且 `playerShield ≥ 1` | +charge | 0.5 | −1（不按 shot.damage 扣） |
| 完美格挡 `parry`（P1） | 在格挡区内点按钮 | +2×charge | 1.5 | 0 |
| 技能 `skill`（02） | 02 的技能调用 | +round(charge×ratio)，`ratio ≤ 3` | ratio | 0 |

`combat_addCrystalResonance` 的规则：
1. 非有限值或 n≤0 时返回 0。d≤5 时返回 0。
2. `source==='pin'` 时，先存入 `crystalResonancePinBank`，上限 2。本回合发生第一个非 pin 事件时，才把至多 2 点转入 `crystalResonance`。
3. 单回合封顶 12。
4. 玩家回合结束时 `crystalResonance = floor(×0.5)`，`pinBank` 清零。
5. 按来源分别统计到 `game._resonanceBySource`，供验收用（目标 pin 占比 ≤25%）。

晶片的 `damageMeta = {origin:'shard', ...}`，反射钩子直接拒绝这类弹体，所以不能二次反射。晶片伤害分两部分：
- X 部分：`0.15·owner.maxHp·k`（`exemptX`，单次上限 `0.5·maxHp`）
- P 部分：`0.5·lastHitPreCbl·k`（走 CBL，按出膛快照）

晶片命中会给目标挂 `crystalFracture` 1 回合：非 Boss 吃破绽层下限 1.35；Boss 每回合至多因此获得 +1 次破绽进度。

## A.6 未拦截后果（非致死）

- `playerShield > 0` 时：自动格挡生效（§A.5）。
- `playerShield == 0` 时：d≥13 叠 `crystalSilt +1`（上限 3），下回合子弹伤害 ×(1−0.12·层数)，在 CBL 之前乘入。**R8–R12 不施加晶淤**（W-3）。
- 永不对玩家调用 `takeDamage`，永不改 `defeatLineY`。

## A.7 移动端 390×844（BLOCKER-11）

- **调色板**：敌弹统一用品红系 `#f0abfc / #e879f9 / #d946ef`，按原型分形状（菱形 / 三角 / 六边形 / 人字 / 圆环），不靠色相区分；1 px 暗描边。元素色（冰青、雷黄）与 01 的黄铜机构色均不复用。瞄准线 2 px 虚线、α 0.55，超过 4 条时合并成 `×N` 束。
- **格挡区与时间窗**：格挡区高 120 px（`defeatLineY−120 … defeatLineY`）。晶弹进区时触发 0.4× 慢放，每发最多 1 次，每回合累计 ≤2 s。按 1.6–3.2 px/f 算，窗口为 120/(v·0.4) = **94–188 帧（1.6–3.1 s）**。自动格挡兜底（有屏障时），无屏障也不会致死。
- **槽位**（全部由 `m = getCombatPlayfieldMetrics(W,H)` 推导）：

| 元素 | 矩形 | 约束 |
|---|---|---|
| 格挡按钮（P0 常驻半透明占位，P1 可点） | `x = m.cannonRect.left − 16 − 64`，`y = m.cannonRect.top`，64×64 | `x ≥ 8`，`y+64 ≤ m.dockRect.top − 8`；与炮台、右下技能区零重叠 |
| 共鸣环（12 段弧，≥12 px 宽）与晶淤角标（≥14 px） | 按钮自身的外环与左上角 | **不新增 HUD 行** |
| 格挡区渐变带 | `[0, m.defeatLineY−120, W, 120]`，只在有晶弹靠近时 α>0 | 不拦截触控 |
| 晶弹 / 晶片 | 战场内 | ≥18 px |

- 验收：WebKit 390×844 `hasTouch`；`getBoundingClientRect` 零重叠断言覆盖按钮、技能区、炮台；`console.error=0`；`scrollHeight ≤ clientHeight`。

## A.8 落地挂点（P0）

| 文件 | 符号 |
|---|---|
| `config.js` | `balance.livingEnemies = {archetypes, spawn:{startRound:8, liveCap:{per10:1, max:4}}, shots:{maxInFlight:6, maxShards:8, lifeFrames:600, releaseIdleFrames:120, perEnemyPerWave:1.4, parryZonePx:120, parrySlowScale:0.4, parrySlowBudgetMs:2000}, resonance:{perTurnCap:12, carry:0.5, gateDepth:5, pinBankCap:2}, intercept:{skillPerTurn:2, skillRatioMax:3}, silt:{perStack:0.12, max:3, startRound:13}}` |
| `enemy.js` | `_selectTurnIntent` 增加 `crystal_volley`；`_fireCrystalVolley(game)`；`_livingMove_phaseHop / _swoop` |
| `combat_system.js` | `combat_updateEnemyProjectiles`、`combat_crystalShot_reflect`、`combat_resolveCrystalShotAtLine`、`combat_addCrystalResonance`、`combat_applyProjectileInfusion`、`combat_refreshBuildTier` |
| `collision.js` | `collideProjectileVsCrystalShot`、`collideBeamVsCrystalShot` |
| `projectile.js` | 构造时：非 copy 弹写入 `this.cbl` 快照，copy 弹继承；`damageMeta.origin==='enemyShot'` 的弹体跳过敌人碰撞；`_spentOnIntercept` 标记 |
| `game_system.js` | `_sys_hasRunSaveBlockers` 增加晶弹判定；存档/读档字段（§A.9） |
| `ui/hud.js` | 格挡按钮、共鸣环 |

## A.9 持久化表（BLOCKER-10，03 负责的字段）

| 字段 | 构造 | 重置 | 读档默认 | 存档点 |
|---|---|---|---|---|
| `game.enemyProjectiles`（只存 `telegraph`：`{archetype, ownerId, lane, hp, damage, crystalCharge}`） | `[]` | 每回合快进结算后 | `[]` | 战斗阶段（无 flight） |
| `game.crystalResonance` / `crystalResonancePinBank` | 0 / 0 | 回合末 ×0.5 / 清零 | 0 / 0 | 全部 |
| `game.crystalSilt` | 0 | 回合末清零 | 0 | 全部 |
| `game.pinboardResonanceSnapshot` | 1 | 只在 `phase_startCombatPhase` 写一次 | 1 | 战斗阶段 |
| **`game.cblBuildTier` / `cblFillPrev` / `cblTierDowngradeStreak` / `cblAidGrants`** | 0 / 0 / 0 / 0 | **不重置**（跑团内单调，降档需 3 波） | 0 / 0 / 0 / 0 | 全部 |
| 敌人 `_livingArchetype / _livingCooldown / _spireCharge / _rxnEscalation / _rxnIds[] / _cblDotMult / crystalFractureTurns` | 0 / 空 | `_rxn*` 在敌方回合开始时清零 | 0 / 空 | 全部 |

- **门禁**：`_sys_hasRunSaveBlockers()` 中，`enemyProjectiles` 有 `flight/reflected`、晶片在飞、或格挡慢放进行中时返回 true，此时 `sys_getSaveRunPoint` 返回 null。
- 旧档缺字段时按默认值处理（`cblBuildTier=0` → 血量与 V15.3 逐位一致），由 §B.11 ⑤ 断言。

## A.10 反卡死

晶片不可反射；晶弹不与网格碰撞；寿命 600 帧；`β_spire` 的碎晶不再分裂；P1 的反弹 ≤1 次、追踪转向有上限；战斗阶段结束时强制快进；慢放预算每回合 ≤2 s。

---

# Part B · 100 万+ 复利伤害架构（CBL）

## B.1 口径：什么是「100 万」

**定稿口径（02 请逐字照抄）**：

> 验收口径 = 统计面板上的 `game.roundDamage`，即一个玩家战斗阶段内各次 `takeDamage()` 返回的 `hpDamage` 之和，**含击杀溢出**（`enemy.js` L9224/L9431 不截断）。表内同时列「输出（飘字合计）」与「真实 roundDamage」两列，**只有「真实」列是承诺**；「输出」列仅用来说明乘法链，不作承诺。

- 真实值按**场上可承伤量**截断：`real = min(输出, pool) + 击杀溢出`，`pool = N·1.4·HP_c (+ 满血 Boss)`，`N = 12`。
- **R2-F 追加**：承诺值还要扣掉**拦截占用的弹药**：`net = 输出 × (1 − ammoInt/S) + 晶片回流`，见 §B.8 表 B-7。
- 不承诺单发 1M；`clampHit` 只是安全阀。
- **1M 的四条件（定稿，与 blueprint §C.4-N1 同文）**：只在下述四条**同时**成立时宣称「100 万」——
  1. **深度** R ≥ 68；
  2. **五层填充** pin/cat/rxn/od 均 ≥ 0.75（即 τ3 档下界之上）；
  3. **τ ≥ 2 且至少 1 个 defense-tag 技能**（T2 起可开 `parryWindow` → 技能拦截 → OD 的经济来源，DECISION-2）；
  4. **Boss 暴露回合**（本回合内触发破绽，破绽部分吃 `M_vuln`）。

  缺任一条即不成立：缺 ① 数值不够；缺 ② `H` 修正后输出不足；缺 ③ OD 只能吃满弹药，净额跌破 1M；缺 ④ 少一段 `M_vuln`。
- **承诺边界**：deep 档（τ3、f ≥ 0.75）在 **R≥68** 达成真实 ≥1M；**R60 真实 781.4k**（R60 不耗弹，净额同值）；**R100 真实 2.15M、拦截后净额 1.82M**，MC P(≥1M)=96.5%。typ 档到 R150 仍不过线（R100 为 25 万）。
- **不承诺、但强制断言的部分**：R1–R5 与 V15.3 逐位相同、τ0 ≡ 旧版、守门最小值 1.000 / 边界最小 1.014、0.58 级投资悬崖消失、R40–R100 `typBoss ∈[2.5,3.5]` 与 `deepBoss ∈[1.5,2.5]`（DECISION-1）。这些是 **P0 验收条件**，不是宣传口径。

## B.2 唯一管线

$$
D_{\text{final}}=\operatorname{clampHit}_{d,\tau}\Big(D_{v12}\cdot S_{\text{silt}}\cdot \prod_{k\in\{\text{pin,cat,rxn,od}\}} M_k \cdot M_{\text{vuln}}\Big)\ \to\ \texttt{enemy.takeDamage}(D_{\text{final}},\ \text{source},\ \ldots)
$$

$$
M_k=\min\big(\max(1,U_k),\ \mathrm{cap}_k(d),\ \mathrm{Upc}_k(d)\big),\qquad
\mathrm{cap}_k(d)=1+(\mathrm{capMax}_k-1)\,s(d)
$$

$$
s(d)=\begin{cases}0& d\le5\\ \operatorname{softCapHyperbolic}\!\Big(\tfrac{\ln(1+(d-5)/20)}{\ln(1+95/20)},1,1.25\Big)^{1.5}& d>5\end{cases}
$$

$$
M_{\text{vuln}}=\begin{cases}1&\text{未暴露}\\ \max\big(1.35,\ \min(\mathrm{cap}_{\text{vuln}}(d),\ 1.35\,(1+0.25\,m))\big)&\text{暴露中}\end{cases}
$$

其中 `m∈{0,1,2}` 是本弹命中当前 `profile.attrs` 的属性数。`M_vuln` **替换** `exposedDamageMult`，不与之叠乘；R5 时 cap=1，所以仍是 1.35。

Boss 血量不进 `D_final`，而是独立公式 `bossHp = BM(d,τ) · HP_c(d,τ)`（DECISION-1，§B.7.2）；`BM` 只影响 Boss，不参与任何层的乘法链。

### B.2.5 难度跟随构筑：`H(d,τ)`（R2-A / R2-E）

**问题**：单一 `H(d)` 只能为某一档标定。Round 2 用典型档标定后套给所有人 → 低投入玩家在 R20–30 撞 8 倍血量的墙（R30 low = 0.26× 旧版）。
**关键事实**：五层是**纯乘法**，`fill=0` 与 `fill` 拉满的乘区差在 R30 是 **22×**、R100 是 **350×**。任何单一固定血量曲线都无法同时服务两端——要么低投入撞墙，要么高投入一回合清空。只能让血量读「构筑档」。

**三档以上的台阶必须解决「投资悬崖」（R2-E）**：如果 H 在档中点标定，则 f=0.249 拿 `H=1`（1.00× 旧版）、f=0.251 拿 `H=4.86`（0.58× 旧版）——理性玩家会被惩罚于「买第一个模块」。修法两条，都必须同时成立：

1. **在下界标定**：`H_k` 用档下界 `f = 0.25 / 0.50 / 0.75` 标定，不是中点。
2. **目标回合不得慢于旧版**：`target_k(d) = min(T_k, 0.98 · T_legacy(d))`；再取 `H_k(d) = min(求解值, Π(d, 下界))`。于是**边界处比值 `Π/H ≥ 1.00` 恒成立**。

$$
\mathrm{fill}=\frac{\bar m-1}{\bar c-1},\quad \bar m=\Big(\prod_k U_k\Big)^{1/4},\ \bar c=\Big(\prod_k \mathrm{cap}_k\Big)^{1/4}
$$

$$
\tau_t=\operatorname{clamp}\big(\tau_{t-1}-1,\ \tau_{t-1}+1,\ \tau_{\text{target}}(f_{t-1})\big),\qquad
\tau_{\text{target}}(f)=\begin{cases}0& f<0.25\\ 1& f<0.50\\ 2& f<0.75\\ 3&\text{else}\end{cases}
$$

| 档 | 填充率 | 标定用下界 | `H(d,τ)` | Boss 回合目标 `T_k` | 含义 |
|---|---|---|---|---|---|
| τ0 | f < 0.25 | — | **≡ 1** | 旧版原值 | 未使用 v15.4 系统 → 与 V15.3 逐位相同 |
| τ1 | 0.25–0.50 | **0.25** | 节点表第 2 列 | 3.2 | 入门构筑 |
| τ2 | 0.50–0.75 | **0.50** | 节点表第 3 列 | 2.6 | 成型构筑 |
| τ3 | ≥ 0.75 | **0.75** | 节点表第 4 列 | 2.0 | 深度协同 |

**为什么这不是 DDA**：
1. τ 只读**上一波已达成的层填充率**（`Π` 与 `cap` 的几何均值），**不读伤害数字、不读命中、不读 HP 损失**。
2. 量化 4 档 + 每波最多变 1 档 + 升档即时、**降档需连续 3 波低于下界**（`cblTierDowngradeStreak`）。故意打烂 3 波只换 ≤1 档血量下降，丢的分/SP 远多于收益 → 不可刷。
3. 它是**存档字段**（`cblBuildTier`），跨回合稳定，不是逐帧反馈。

**守门（表 B-6）**：`f∈[0,1]` 步长 0.0025、R6–R100 逐深度取 `min(Π(f)/H(d,τ(f)))`。

| d | 全程最小值 | 出现在 f | 边界比值 τ1/τ2/τ3 | 旧版 Boss 回合 |
|---|---|---|---|---|
| 6 | 1.000 | 0 | 1.01 / 1.03 / 1.04 | 5.51 |
| 10 | 1.000 | 0 | 1.20 / 1.42 / 1.67 | 4.68 |
| 15 | 1.000 | 0 | 1.02 / 1.02 / 1.16 | 2.87 |
| 20 | 1.000 | 0 | 1.02 / 1.03 / 1.29 | 3.19 |
| 30 | 1.000 | 0 | 1.02 / 1.05 / 1.30 | 3.40 |
| 40 | 1.000 | 0 | 1.36 / 1.58 / 1.93 | 5.43 |
| 60 | 1.000 | 0 | 4.25 / 4.90 / 5.98 | 17.04 |
| 80 | 1.000 | 0 | 8.92 / 16.85 / 20.56 | 58.55 |
| 100 | 1.000 | 0 | 11.14 / 49.16 / 66.40 | 189.09 |

- 全程最小值 **1.000**（在 f=0、τ0，`Π≡1` 处），**边界最小值 1.014**——**没有任何构筑低于旧版**（R2-E 要求 ≥0.95 且边界 ≥1.00，两条都过）。
- 形状是**锯齿**：档内比值随填充单调上升（R30 从边界 1.02 升到档顶 ~2.9；R100 从 11.1 升到 66），跨档回到边界值。买模块的瞬时代价 = 「回到旧版 1.00×」，**永远不低于旧版**；想继续变强就继续填，而不是卡在下界下方。
- R50–R100 的边界比值远大于 1（4.25–66）是因为**旧版本本身在 R60 就要 17 回合杀 Boss**：这一段 H 由「回合目标」而不是「≥旧版」约束，v15.4 系统存在的意义就是把这段拉回可玩。

**产品决定（需 blueprint 原文转述）**：
1. **内容按档标定**：R6–R19 按 τ0–τ1、R20–R39 按 τ1–τ2、R40+ 按 τ2–τ3。R40+ 的难度预期是「已装配 v15.4 三系统」。
2. **系统在 R8–R10 就位且不靠运气**：钉盘 R6 起有货架、晶石敌 + OD 核心 R8、T1 催化 R10；三者都由主线发放或低价可买，所以**实战里 τ0 在 R≥20 不可达**（只剩旧档与 QA 会停在 τ0）。旧档玩家不受损：τ0 血量与 V15.3 逐位相同。
3. **兜底：共振补给（`v154Compound.aid`）**——只补生产端，**永不补伤害乘区**：
   - 触发：连续 2 波 `实际清场回合 ≥ 同深度旧版清场回合 × 1.8`（≈击杀/turn < 0.55× 旧版），且 τ ≤ 1。
   - 效果：下一波开始时，按缺失最多的一层免费发放一次**生产端升级**——钉盘模块 1 件（01 的 `MODULE_DEFS` 白名单）/ 催化 +1 级（02）/ 同屏晶石敌上限 +1 或 `resonanceCap +2`（03）。每幕 ≤2 次，存 `cblAidGrants`。
   - 为什么这样兜底：墙体来自「缺生产端」，补生产端是治因；补伤害会破坏 1M 口径，补血量会变成 DDA。
4. **残余**：τ0 在 R≥50 仍会撞**旧版自己**的墙（R100 Boss 43.8 回合，表 B-3）。这是 V15.3 就存在的墙，不是本稿新增。

## B.3 参数与上游硬上限（`CONFIG.balance.v154Compound`）

```js
v154Compound: {
  enabled: true,
  gateStartDepth: 5, rampRho: 20, rampRefDepth: 100, endlessSoftCap: 1.25, rampPow: 1.5,
  layers: {
    pin:  { capMax: 5.0 }, cat: { capMax: 5.0 },
    rxn:  { capMax: 5.0, perStep: 0.5, maxSteps: 8 },
    od:   { capMax: 5.0, perResonance: 0.35, resonanceCap: 12 },
    vuln: { capMax: 2.5, floor: 1.35, perMatchedAttr: 0.25 },
  },
  buildTiers: [                                   // §B.2.5 阶梯（在下界标定）
    { maxFill: 0.25, minFill: 0.00, targetTurns: null },
    { maxFill: 0.50, minFill: 0.25, targetTurns: 3.2  },
    { maxFill: 0.75, minFill: 0.50, targetTurns: 2.6  },
    { maxFill: 1.01, minFill: 0.75, targetTurns: 2.0  },
  ],
  tierStepPerWave: 1, tierDowngradeWaves: 3, legacyTurnFloor: 0.98,
  hpKnots: [                                      // [d, H(τ0), H(τ1), H(τ2), H(τ3)]
    [5,1,1,1,1],[6,1,1,1,1],[8,1,1,1,1],[10,1,1,1,1],[12,1,1.239,1.351,1.371],
    [15,1,1.501,2.2,2.728],[20,1,1.862,3.188,4.12],[25,1,2.286,4.332,6.251],
    [30,1,2.773,6.107,9.711],[40,1,2.882,6.875,12.608],[50,1,2.155,6.004,12.124],
    [60,1,1.613,5.085,11.039],[80,1,1,2.15,4.959],[100,1,1,1,2.177]],
  boss: {                                         // DECISION-1：Boss 血量倍数曲线（P0，只加 Boss 血量）
    mult: 8.5,                                    // τ0 与 d≤5 恒为此值 → R1–R5 与旧档逐位不变
    targets: { 1: 3.0, 2: 2.5, 3: 2.0 },          // 各档 Boss 击杀回合目标（在表 B-3 代表填充率上反解）
    multKnots: [                                  // [d, BM(τ0), BM(τ1), BM(τ2), BM(τ3)]，节点间对数线性
      [5,8.5,8.5,8.5,8.5],[6,8.5,5.52,4.78,9.234],[8,8.5,6.241,5.6,11.639],
      [10,8.5,8.688,8.369,19.35],[12,8.5,10.008,9.326,23.386],[15,8.5,14.329,10.799,25.083],
      [20,8.5,14.815,10.562,22.086],[25,8.5,15.943,11.181,19.335],[30,8.5,18.029,11.741,16.873],
      [40,8.5,18.742,12.619,14.489],[50,8.5,21.33,13.297,15.092],[60,8.5,23.676,13.846,15.646],
      [80,8.5,15.882,14.327,15.656],[100,8.5,6.592,13.266,15.449]],
  },                                              // bossHp = bossMult(d,τ) × HP_c(d,τ)，dynamicWeight = 0
  overkill: { spillRatio: 0.30, maxFracOfTargetMaxHp: 1.0, rangeCells: 2, depth: 1 },
  aid: { triggerRatio: 0.55, needWaves: 2, maxGrantsPerAct: 2 },
  intercept: { skillPerTurn: 2, skillRatio: 3, ammoRatio: 1.2, pinBank: 2, shardXCoeff: 0.15, shardPCoeff: 0.5 },
  hitCeilMult: 40, hitCeilAbs: 1e12, hpCeilAbs: 1e12,
}
```

**表 B-1 上游硬上限（逐字段）**

| 层 | 上游字段 | 生产方与依据 | 硬上限 `Upc(d)` |
|---|---|---|---|
| pin | `game.pinboardResonanceSnapshot` | 01 §5.3「U_pin 与回合对应表」的 **p95 曲线** | R5 1.00 · R6 1.11 · R15 1.45 · R30 1.95 · R60 3.05 · R100 3.75 · R150 4.00（节点间对数线性） |
| cat | `game.skillCatalystMult` | 02 Round 2 §4.4 深度参考值 | **R1–9 1.00** · R10–19 **2.50** · R20+ **3.60**（Grand 已移 P2） |
| rxn | `1 + 0.5 × enemy._rxnEscalation` | 03（§B.4） | `1 + 0.5 × min(8, 弹药可用反应 id 数)`；4 元素 → 5.00，3 元素 → 3.50，2 元素 → 2.00 |
| od | `1 + 0.35 × game.crystalResonance` | 03（§A.5） | 共鸣 12 → **5.20** |
| vuln | `1.35 × (1 + 0.25 m)` | 03 | **2.025** |

**rxn 的跨度为什么不是硬写 8**：`_rxnEscalation` 数的是**不同反应 id**，而 id 池由弹药元素决定（`thermal_shock` 需 pyro+cryo，`superconduct` 需 cryo+lightning，…，`elemental_fusion` 需 ≥3 元素，`infusion_<el>` 需灌注）。只有 pyro+lightning 的弹药**物理上**最多拿到 2 个 id。所以 `Upc_rxn` 必须随弹药走。

**表 B-2a 逐层有效上限 `min(cap, Upc)`**

| d | s(d) | pin | cat | rxn | od | vuln cap |
|---|---|---|---|---|---|---|
| 1–5 | 0 | 1.00 | 1.00 | 1.00 | 1.00 | — |
| 10 | 0.046 | 1.18 | 1.18 | 1.18 | 1.18 | 1.07→地板 1.35 |
| 15 | 0.112 | 1.45 | 1.45 | 1.45 | 1.45 | 1.17→1.35 |
| 20 | 0.181 | **1.60**（p95） | 1.72 | 1.72 | 1.72 | 1.27→1.35 |
| 30 | 0.316 | **1.95**（p95） | 2.26 | 2.26 | 2.26 | 1.47 |
| 40 | 0.440 | **2.26**（p95） | 2.76 | 2.76 | 2.76 | 1.66 |
| 60 | 0.657 | **3.05**（p95） | **3.60**（02 参考） | 3.63 | 3.63 | 1.99 |
| 80 | 0.841 | **3.38**（p95） | **3.60** | 4.36 | 4.36 | 2.26 |
| 100 | 1.000 | **3.75**（p95） | **3.60** | 5.00 | 5.00 | 2.50 |
| 150 | 1.174 | **4.00**（p95 顶） | **3.60** | 5.00 | 5.20 | 2.76 |

**表 B-2b 四档血量（`H` / `HP_c`）**

| d | H τ1 | H τ2 | H τ3 | HP_c τ0 | HP_c τ1 | HP_c τ2 | HP_c τ3 |
|---|---|---|---|---|---|---|---|
| 1–10 | 1.00 | 1.00 | 1.00 | 旧值 | 旧值 | 旧值 | 旧值 |
| 15 | 1.50 | 2.20 | 2.73 | 112 | 168 | 246 | 305 |
| 20 | 1.86 | 3.19 | 4.12 | 191 | 355 | 608 | 786 |
| 30 | 2.77 | 6.11 | 9.71 | 480 | 1,331 | 2,931 | 4,661 |
| 40 | 2.88 | 6.88 | 12.61 | 1,081 | 3,115 | 7,431 | 13,629 |
| 60 | 1.61 | 5.08 | 11.04 | 4,675 | 7,540 | 23,772 | 51,607 |
| 80 | 1.00 | 2.15 | 4.96 | 18,078 | 18,078 | 38,867 | 89,648 |
| 100 | 1.00 | 1.00 | 2.18 | 65,691 | 65,691 | 65,691 | 143,009 |

注：`H` 不是深度的单调函数（它是「相对旧版血量的修正系数」，旧血量自身 1.055^d 增长），但 `HP_c` 对每个 τ 都严格单调（模型断言 d=1..300），且 `H` 跨 τ 单调递增。

## B.4 五层：读什么、何时取

| 层 | U 来源 | 采样时刻 | 重置 |
|---|---|---|---|
| pin | `pinboardResonanceSnapshot`（`phase_startCombatPhase` 写入一次） | **出膛快照** `projectile.cbl.pin` | 下一个战斗阶段 |
| cat | `skillCatalystMult`（02） | **出膛快照** `projectile.cbl.cat`；爆发窗按出膛计 | 每个玩家回合 |
| rxn | `enemy._rxnEscalation`：本回合该敌人每触发一种**不同**的反应 id 加 1（上界 = 弹药可用 id 数，见 B-1） | **命中时** | 敌方回合开始 |
| od | `crystalResonance`（§A.5） | **出膛快照** `projectile.cbl.od` | 回合末 ×0.5 |
| vuln | 破绽暴露加 m；或 `crystalFracture`（只吃地板值） | **命中时** | 跟随暴露状态 |

反应 id 池（8 个，由元素组合决定）：

| id | 需要 | id | 需要 |
|---|---|---|---|
| `thermal_shock` | pyro + cryo | `electro_corrosion` | lightning + venom |
| `superconduct` | cryo + lightning | `overload_arc` | pyro + lightning |
| `combustion` | pyro + venom | `frost_blight` | cryo + venom |
| `elemental_fusion` | ≥3 元素 | `infusion_<element>` | 任一带灌注的元素（每敌人每回合最多 1 步） |

**灌注** `combat_applyProjectileInfusion(projectile, enemy)`（01）：命中时先按 `projectile.infusion.level` 给目标叠层（在 CBL 之前），再以 id `infusion_<element>` 给 `_rxnEscalation` 记 1 步。灌注本身不产生伤害事件。

## B.5 `damageMeta` 契约与一次性复利（BLOCKER-4 / 9c）

```js
damageMeta = { origin: 'bullet'|'skill'|'shard'|'dot'|'derived'|'percentHp'|'enemyShot'|'enemy',
               compounded: boolean, exemptX: boolean, shotId: number|null, sourceId: string|null,
               spentOnIntercept: boolean,
               cbl: { pin, cat, od, depth, tau } | null }     // 出膛/施放时快照
```

| origin | 乘法 | 说明 |
|---|---|---|
| `bullet` | `pin·cat·rxn·od·vuln` | 子弹/激光的每段命中，用 `projectile.cbl` 快照；**`spentOnIntercept` 的弹体不再对敌人结算**（R2-F 成本） |
| `skill` | `pin·rxn·od·vuln`（**不乘 cat**） | 02 的所有技能管线伤害，含既有技能效果、催化引爆与脉冲，`sourceId:'skill:<id>'`。`chamberDamage := estimateRecipeExpectedShotDamage(ammoQueue[0])`，在 CBL 之前取 |
| `shard` | P 部分同 `bullet`，X 部分豁免 | 晶片（拦截回流） |
| `derived` | `compounded:true`，**不再乘** | 闪电链（递归传入的伤害已复利）、闪毒、溢出连锁 |
| `derived`（由 `cappedBase` 计算的） | 乘来源命中账本中的 `M`，只乘一次 | 棱镜反应/折射、十字火环、剑痕、星落、雷栅、瘟疫爆裂 |
| `dot` | `enemy._cblDotMult = sqrt(施加时的 M_normal)` | 毒、燃烧、焦土 |
| `percentHp` / `enemy` | 豁免 | 聚变、冰脆、处决/碎冰、晶片 X 部分、敌对敌伤害 |

**技能占比**（BLOCKER-4 要求 ≥10%）：用 02 的引爆 `chamberDamage×(1.5+0.5rank)` 估算，rank 取 2 即 ×2.5。
- R30 deep：703×2.5 = 1.76k；技能乘 `pin·rxn·od = 1.76×2.07×1.95 = 7.11` ≈ **12.5k**，占普通回合 50.2k 的 **25%**。
- R60 deep：916×2.5 = 2.29k；乘 `2.64×3.23×2.97 = 25.3` ≈ **58k**，占 429.1k 的 **13.5%**。AoE 时占比更高。

**溢出连锁**（BLOCKER-2）：击杀溢出 `ok = D_final − hpBefore`。把 `min(0.3·ok, target.maxHp)` 传给 2 格内最近的存活敌人，标记 `origin:'derived', compounded:true`，只传 1 层，不再继续连锁。

## B.6 数值安全

- 输入：`U`、`d`、`τ` 非有限或越界时按 1 / 1 / 0 处理。各层用硬钳，不做除法。
- 有界性：单深度普通乘积 ≤ `4.0×3.6×5.0×5.2 = 374`；暴露回合 ≤ `374×2.5 = 936`（无尽 R300 亦不超 1,090）。
- Boss 血量 = `BM(d,τ) × HP_c(d,τ)`：`BM ≤ 23.676`（R60 τ1），R300 τ3 的 `HP_c` = 1.9e10 → Boss ≤ **4.5e11 < 1e12**。
- `clampHit_{d,τ}(x) = round(min(1e12, 40·HP_c(d,τ), max(0, finite(x))))`。
- `HP_c ≤ 1e12`（R300、τ3 时为 1.9e10）。全程低于 2^53。
- `combat_recordDamage` 入口跳过非有限值；`roundDamage` 超过 1e15 后停止累加并打标记。
- 模型断言覆盖：NaN、±Inf、负数、0、1e308、字符串、对象；d=1..300 内 cap 单调、R1–R5 恒 1、有效上限 ≤ Upc、`HP_c` 对每个 τ 单调且 R1–R5 等于旧值、`H(τ0)≡1`、`H` 阶梯跨 τ 单调。

## B.7 `H(d,τ)` 标定与 Boss（含 DECISION-1 的 `BM(d,τ)`）

### B.7.1 杂兵血量 `H(d,τ)`

- `HP_c(d,τ) = ⌊calcRoundBaseEnemyHp(d) · H(d,τ)⌋`；H 取节点表（`hpKnots`），节点间对数线性，d≤5 时恒 1，d>100 保持末值。
- **标定方法（R2-E）**：对每个 τ∈{1,2,3}：
  1. `target = min(T_τ, 0.98 · 旧版 Boss 击杀回合)`（`T_τ` = 3.2 / 2.6 / 2.0）；
  2. 在**档下界** `minFill`（0.25 / 0.50 / 0.75）、典型配方、`m=1` 下二分求 H，使 Boss 击杀回合 = target；
  3. 取 `H = min(求解值, Π(d, minFill))` → 保证边界比值 ≥1；
  4. 对 τ1/τ2/τ3 取累计最大，保证阶梯单调。
- 若求得 `H<1` 则取 1（R6–R10 与 R≥80 的 τ1/τ2 会触发）。
- Boss 模拟（两层共用）：Boss 承受每回合输出的 60%；破绽阈值 12% maxHp，每次恢复后 ×1.25，上限 ×4；本回合内一旦触发破绽，后续部分吃 `M_vuln`。
- **只读深度与 τ**：不读 roundDamage、不读 DDA。`calcRoundBaseEnemyHp` 保持原样，只新增 `calcCompoundRoundEnemyHp(d, tau)`。`evaluateSlowMotionGate` 增加可选参数 `hpScale`，默认 1，P0-3 测试不受影响。
- **τ0 ≡ V15.3**：`H(d,0) = 1` 与 `compoundRoundEnemyHp(d,0) === calcRoundBaseEnemyHp(d)` 逐深度断言（d=1..300）。
- R5 的首个 Boss 保持旧公式（含早期保护）。

### B.7.2 Boss 血量倍数 `BM(d,τ)`（DECISION-1，P0）

**为何必须是曲线而不是一个常数**：单一 `boss.mult` 无法同时满足两端——typ 在 R60 是 **0.88 回合**（要提到 3.0 需 ×3.4），在 R100 却是 **4.30 回合**（要压到 3.0 需 ×0.7）。两者方向相反，所以 `BM` 必须是 `(d, τ)` 的节点表。

**定义**：`bossHp(d,τ) = BM(d,τ) · HP_c(d,τ)`，`BM` 取 `boss.multKnots`（`[d, BM(τ0..τ3)]`），节点间**对数线性**，d≤5 取 `mult = 8.5`，d>100 保持末值。`τ0` 列恒 `8.5` → 旧档 Boss 与 V15.3 逐位相同。

**标定**：对 τ∈{1,2,3}，在**该档在表 B-3 的代表填充率**上二分 `BM`，使 Boss 击杀回合等于 `boss.targets[τ]`：

| τ | 标定用填充率 | m / 配方 | 目标回合 |
|---|---|---|---|
| τ1（typ） | pin/cat/rxn/od 均 0.45 | m=1 / typ | **3.0** |
| τ2 | 均 0.625 | m=1 / typ | **2.5** |
| τ3（deep） | pin/cat 0.80、rxn 0.85、od 0.75 | m=2 / deep | **2.0** |

**为何这样做不会破坏 1M**：`BM` 只乘 Boss 血量，杂兵 `HP_c`、守门表（表 B-6）、层上限与 `clampHit` 全部不动。Boss 血量只进入「真实 roundDamage」的**承伤池**，池变大只会让 `real` 变大或不变 → 1M 不可能回退。实测 R100 deep 真实 **2.15M**、拦截后净额 **1.82M ≥ 1M**，过线深度仍 R68。

**实测结果（模型断言区间）**：R40–R100 `typBoss = 3.00`、`deepBoss = 2.00`（R6–R30 deep 亦 2.00、typ 2.96–3.21）；断言 `typBoss ∈[2.5,3.5]`、`deepBoss ∈[1.5,2.5]`、`BM(d≤5)=8.5`。

**注意 τ0 的旧墙不算回归**：R100 low 仍是 43.82 回合（τ0 ≡ 旧血量，V15.3 就存在），见 §B.2.5 第 4 条。

## B.8 数值表（模型原样输出）

档位定义：
- **low** = τ0：pin/cat/rxn 取 f=0.20，OD 取 0；m=0；典型配方。
- **typ** = τ1：各层 f=0.45；m=1；典型配方。
- **deep** = τ3：pin/cat f=0.80、rxn f=0.85、**od f=0.75**（受 §A.3 真实供给限制）；m=2；深度配方。

`S` 为每回合发数：R1/5 为 3，R15 为 4，R30/40 为 5，R60/100 为 6。「破绽回合输出」指本回合内触发破绽，typ 有 50% 的伤害吃 Vuln，deep 有 (S−1)/S。「真实 roundDamage」按 Boss 战首回合计（满血 Boss + 12 只敌人的承伤池），**未扣拦截耗弹；扣减后的净额见表 B-7**。**Boss HP = `BM(d,τ) × HP_c`（DECISION-1），Boss 回合为标定后的实测值。**

**表 B-3 检查点 × 档位**

| d | 档 | τ | 基线/回合 | Pin | Cat | Rxn | OD | Vuln | Π 常规 | 输出·常规 | 输出·破绽 | H | HP_c | 击杀/回合（旧） | Boss HP | Boss 回合 | 承伤池 | **真实 roundDamage** |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 1 | low/typ | 0/1 | 10.3 | 1 | 1 | 1 | 1 | — | 1.00 | 10.3 | 10.3 | 1.00 | 5 | 2.1（2.1） | — | — | 84 | **10.3** |
| 1 | deep | 3 | 22.0 | 1 | 1 | 1 | 1 | — | 1.00 | 22.0 | 22.0 | 1.00 | 5 | 4.4（4.4） | — | — | 84 | **22.0** |
| 5 | low/typ | 0/1 | 59.7 | 1 | 1 | 1 | 1 | 1.35* | 1.00 | 59.7 | 70.1 | 1.00 | 23 | 2.6（2.6） | 196 | 4.94† | 582 | **70.1** |
| 5 | deep | 3 | 136 | 1 | 1 | 1 | 1 | 1.35* | 1.00 | 136 | 168 | 1.00 | 23 | 5.9（5.9） | 196 | 1.94† | 582 | **168** |
| 15 | low | 0 | 553 | 1.09 | 1.09 | 1.09 | 1.00 | 1.35 | 1.29 | 714 | 839 | 1.00 | 112 | 6.4（4.9） | 952 | 1.78 | 2.8k | **839** |
| 15 | typ | 1 | 553 | 1.20 | 1.20 | 1.20 | 1.20 | 1.35 | 2.08 | 1,149 | 1,350 | 1.50 | 168 | 6.8（4.9） | **2,407** | **3.00** | **5,230** | **1,350** |
| 15 | deep | 3 | 1,524 | 1.36 | 1.36 | 1.38 | 1.33 | 1.35 | 3.39 | 5,169 | 6,525 | 2.73 | 305 | 12（12） | **7,650** | **2.00** | **12.8k** | **6,525** |
| 30 | low | 0 | 2,000 | 1.19 | 1.25 | 1.25 | 1.00 | 1.35 | 1.87 | 3,733 | 4,386 | 1.00 | 480 | 7.8（4.2） | 4,080 | 1.44 | 12.1k | **4,386** |
| 30 | typ | 1 | 2,000 | 1.43 | 1.57 | 1.57 | 1.57 | 1.47 | 5.51 | 11.0k | 13.6k | 2.77 | 1,331 | 8.3（4.2） | **24.0k** | **3.00** | **46.4k** | **13.6k** |
| 30 | deep | 3 | 3,513 | 1.76 | 2.01 | 2.07 | 1.95 | 1.47 | 14.28 | 50.2k | 69.2k | 9.71 | 4,661 | 10.8（7.3） | **78.6k** | **2.00** | **156.9k** | **69.2k** |
| 40 | low | 0 | 2,820 | 1.25 | 1.35 | 1.35 | 1.00 | 1.35 | 2.29 | 6,456 | 7,586 | 1.00 | 1,081 | 6.0（2.6） | 9,189 | 1.92 | 27.3k | **7,586** |
| 40 | typ | 1 | 2,820 | 1.57 | 1.79 | 1.79 | 1.79 | 1.66 | 9.02 | 25.4k | 33.8k | 2.88 | 3,115 | 8.2（2.6） | **58.4k** | **3.00** | **110.7k** | **33.8k** |
| 40 | deep | 3 | 4,169 | 2.01 | 2.41 | 2.50 | 2.32 | 1.66 | 28.02 | 116.8k | 178.5k | 12.61 | 13,629 | 8.6（3.9） | **197.5k** | **2.00** | **426.4k** | **178.5k** |
| 60 | low | 0 | 3,888 | 1.41 | 1.52 | 1.53 | 1.00 | 1.35 | 3.27 | 12.7k | 14.9k | 1.00 | 4,675 | 2.7（0.8） | 39.7k | 4.78 | 118.3k | **14.9k** |
| 60 | typ | 1 | 3,888 | 1.92 | 2.17 | 2.18 | 2.18 | 1.69 | 19.87 | 77.3k | 103.8k | 1.61 | 7,540 | 10.2（0.8） | **178.5k** | **3.00** | **305.2k** | **103.8k** |
| 60 | deep | 3 | 5,494 | 2.64 | 3.08 | 3.23 | 2.97 | 1.99 | 78.10 | 429.1k | 781.4k | 11.04 | 51,607 | 8.3（1.2） | **807.4k** | **2.00** | **1.67M** | **781.4k** |
| 100 | low | 0 | 4,923 | 1.55 | 1.52 | 1.80 | 1.00 | 1.35 | 4.24 | 20.9k | 24.5k | 1.00 | 65,691 | 0.3（0.1） | 558.4k | **43.82** | 1.66M | **24.5k** |
| 100 | typ | 1 | 4,923 | 2.24 | 2.17 | 2.80 | 2.80 | 1.69 | 38.07 | 187.4k | 251.8k | 1.00 | 65,691 | 2.9（0.1） | **433.0k** | **3.00** | **1.54M** | **251.8k** |
| 100 | deep | 3 | 6,692 | 3.20 | 3.08 | 4.40 | 4.00 | 2.03 | 173.47 | 1.16M | 2.15M | 2.18 | 143,009 | 8.1（0.1） | **2.21M** | **2.00** | **4.61M** | **2.15M** ✅ |

\* 现有的 `exposedDamageMult`。† R5 实际使用旧版 Boss 公式（不受本稿影响），此处只是模板参考。
R100 low 的 43.8 回合是**旧版自己**的墙（τ0 = 旧血量），不是本稿新增；见 §B.2.5 第 4 条。

**表 B-4 R6–R20 逐回合（BLOCKER-3）**：清场回合 = 场上承伤（12 只 × 1.4 × HP_c）÷（普通回合输出 × 溢出效率 0.7）

| d | HP_c τ0 | HP_c τ1 | HP_c τ2 | HP_c τ3 | typ 输出 | deep 输出 | typ 清场 | **deep 清场** | 旧版 deep 清场 | typ Boss | deep Boss | low Boss |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 6 | 29 | 29 | 29 | 29 | 76 | 181 | 9.11 | 3.85 | 4.02 | **3.00** | **2.00** | 4.95 |
| 8 | 44 | 44 | 44 | 44 | 131 | 346 | 8.05 | 3.05 | 3.76 | **3.00** | **2.00** | 4.74 |
| 10 | 60 | 60 | 60 | 60 | 249 | 784 | 5.79 | 1.84 | 3.16 | **3.00** | **2.00** | 3.82 |
| 12 | 78 | 96 | 105 | 106 | 459 | 1,675 | 5.02 | 1.52 | 2.54 | **3.00** | **2.00** | 2.81 |
| 15 | 112 | 168 | 246 | 305 | 1,149 | 5,169 | 3.51 | 1.42 | 1.76 | **3.00** | **2.00** | 1.78 |
| 17 | 140 | 229 | 357 | 450 | 1,577 | 7,239 | 3.49 | 1.49 | 1.97 | **3.03** | **2.00** | 1.78 |
| 20 | 191 | 355 | 608 | 786 | 2,511 | 11.7k | 3.39 | 1.61 | 2.28 | **3.00** | **2.00** | 1.74 |

deep 清场回合全程 **≥1.42**，没有一回合清场；R6–R10 四档血量相同（H≡1），早期零扰动。Boss 列：**typBoss 2.96–3.21 / deepBoss 1.98–2.20**（DECISION-1 区间内）；low 列是 τ0 ≡ 旧版，仍是旧版的 0.83–4.95。完整 R6–R20 共 15 行见模型 [表2]。

**表 B-5 10,000 局种子化蒙特卡洛**（seed 20261207）：各层填充率在档位均值上 ±0.15 抖动，配方 ±15%，m 有 30% 概率 −1，15% 回合未触发破绽。U 不超过 Upc，τ 取档位值。统计的是 Boss 战首回合的真实 roundDamage（未扣拦截耗弹）。

| 档 | d | P10 | P50 | P90 | P(≥1M) |
|---|---|---|---|---|---|
| typ | 15 | 1,116 | 1,317 | 1,530 | 0% |
| typ | 30 | 10.2k | 12.9k | 16.0k | 0% |
| typ | 40 | 23.4k | 30.9k | 40.3k | 0% |
| typ | 60 | 67.9k | 94.0k | 128.7k | 0% |
| typ | 100 | 158.0k | 226.3k | 319.0k | 0% |
| deep | 15 | 5,252 | 6,316 | 7,365 | 0% |
| deep | 30 | 51.3k | 66.5k | 80.7k | 0% |
| deep | 40 | 124.1k | 171.0k | 210.9k | 0% |
| deep | 60 | 459.2k | 709.8k | 914.3k | 3.3% |
| deep | 100 | 1.22M | 1.93M | 2.55M | **96.5%** |

**过线深度**：deep 档 Boss 战首回合的**输出**与**真实 roundDamage 都在 R68 首次 ≥1M**；typ 档到 R150 仍不过线。结论：1M 是深度协同在 **R68–R100** 的奖励；typ 在 R100 约 25 万。

**目标带对照**：R1–R5 三档数值与旧版逐位相等，落在 [10, 300]；R15 typ/deep 在 1.1k–6.5k，落在 [1k, 30k]；R68–R100 deep 真实 ≥1M。

**表 B-6 R2-E 守门：填充率全扫描（模型 [表5]，R6–R100）**

见 §B.2.5 的守门表（同一份数据）。断言：`min over f∈[0,1], d∈[6,100] ≥ 0.95`（实测 1.000）、`每个 τ 边界 ≥ 1.00`（实测最小 1.014）。

**表 B-7 R2-B / R2-F 生产端核算 + 拦截成本（模型 [表6]）**

| d | 档 | 弹药元素 | 可用反应 id | 需要 id | pin 需要/p95 | cat 需要/参考 | 同屏敌 | 晶弹/波 | 需要共鸣事件 | 技能拦截 | 弹药拦截 | 弹药折损 | **净 roundDamage** | 可达 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 15 | typ | pyro+lightning | 2 | 1 | 1.20/1.45 | 1.20/2.50 | 1 | 1 | 1 | 1 | 0 | 0% | 1,350 | OK |
| 15 | deep | pyro+cryo+lightning | 5 | 1 | 1.36/1.45 | 1.36/2.50 | 1 | 1 | 1 | 1 | 0 | 0% | 6,525 | OK |
| 30 | typ | pyro+cryo+lightning | 5 | 2 | 1.43/1.95 | 1.57/3.60 | 3 | 4 | 2 | 1 | 0 | 0% | 13.6k | OK |
| 30 | deep | 4 元素 | 8 | 3 | 1.76/1.95 | 2.01/3.60 | 3 | 4 | 3 | 1 | 0 | 0% | 69.2k | OK |
| 40 | typ | 4 元素 | 8 | 2 | 1.57/2.26 | 1.79/3.60 | 4 | 5 | 3 | 1 | 0 | 0% | 33.8k | OK |
| 40 | deep | 4 元素 | 8 | 3 | 2.01/2.26 | 2.41/3.60 | 4 | 5 | 4 | 2 | 0 | 0% | 178.5k | OK |
| 60 | typ | 4 元素 | 8 | 3 | 1.92/3.05 | 2.17/3.60 | 4 | 5 | 4 | 2 | 0 | 0% | 103.8k | OK |
| 60 | deep | 4 元素 | 8 | 5 | 2.64/3.05 | 3.08/3.60 | 4 | 5 | 6 | 2 | 0 | 0% | 781.4k | OK |
| 100 | typ | 4 元素 | 8 | 4 | 2.24/3.75 | 2.17/3.60 | 4 | 5 | 6 | 2 | 0 | 0% | 251.8k | OK |
| 100 | deep | 4 元素 | 8 | 7 | **3.20/3.75** | **3.08/3.60** | 4 | 5 | **9** | 2 | **1** | **17%** | **1.82M** | OK |

判据（逐档断言）：`需要 id ≤ 可用 id`、`pin 需要 ≤ p95`、`cat 需要 ≤ 02 参考`、`技能+弹药拦截 ≤ 晶弹数`、`弹药拦截 ≤ ⌈S/3⌉`、`R100 deep 净额 ≥ 1M`、`R60 deep 净额 ≥ 600k`。

- **R2-F 的关键结论**：R100 deep 只需 **9 个共鸣事件**，由 **2 次技能拦截（6 点）+ pin 银行（2 点）+ 1 次弹药击落（1.2 点）** 凑成 → **只吃 1/6 弹药（17%）**，净额仍 **1.82M**。R60 及以下**完全不耗弹药**（供给 4–5 发即可满足）。
- 若玩家没有 02 的技能拦截（纯弹药流），R100 需要 `ceil((9−2)/1.2) = 6` 次击落 = 6 发弹药，即**整回合弹药**——这就是为什么 OD 的上限必须按「技能拦截可用」来定价，文档把它写成 P0 依赖而非可选项。

## B.9 接口统一表（BLOCKER-9）

```js
// 层键（唯一）：'pin' | 'cat' | 'rxn' | 'vuln' | 'od'
// UI 展示名：pin=连击共鸣  cat=技能催化  rxn=反应升阶  vuln=破绽  od=晶能超载
// 兼容别名：'pinboard'→'pin'，'skillCatalyst'→'cat'
game.combat_getEffectiveLayerMult(key, { enemy = null, depth = game.round } = {}) → number   // 有限、≥1；R≤5 恒 1
game.combat_getCompoundBreakdown({ enemy = null, projectile = null } = {}) → { pin, cat, rxn, vuln, od, total, depth, caps:{…}, upc:{…}, tau }
game.combat_addCrystalResonance(n, source) → int
game.combat_crystalShot_reflect(shot, { source, ratio, projectile }) → { shard, resonanceGain }
game.combat_applyProjectileInfusion(projectile, enemy) → { layersApplied, rxnStepGranted:boolean }
game.combat_getChamberDamage() → number                      // = estimateRecipeExpectedShotDamage(ammoQueue[0])，在 CBL 之前
game.combat_getBuildTier() → { tau, fill, prevFill, downgradeStreak }
game.combat_refreshBuildTier() → void                        // phase_endCombatPhase 调用一次，写 cblBuildTier
// 纯函数（damage_calc.js，与模型同一公式）
calcCompoundDepthRamp(d) · calcCompoundLayerCap(key,d) · calcCompoundEffectiveCap(key,d) · calcCompoundLayerMult(key,d,U)
calcCompoundVulnMult(d,exposed,m) · calcCompoundFill(multMap,caps,d) · calcCompoundTau(fill,prevTau)
calcCompoundHpScale(d,tau) · calcCompoundRoundEnemyHp(d,tau) · clampCompoundHit(x,d,tau)
calcBossHpMult(d,tau) · calcCompoundBossHp(d,tau)      // DECISION-1：BM(d,τ) 节点表与 bossHp
```

晶石敌首现 **R8**。02 的通用拦截从 R8 开始，技能反射从 T2（R10）开始。

## B.10 显示

- 飘字和伤害面板使用 `formatDamageCompact`：`123.4k / 1.04M / 1.04B`（P0）。其他位置的替换列 P1（W-6）。
- 慢动作门槛传入 `hpScale = calcCompoundHpScale(d, tau)`，与血量同步上调。
- 构筑档**不显示成数值**，只在伤害分解面板写一行「当前构筑档 τN（填充 62%）」，避免玩家把 τ 当 DDA 猜。

## B.11 验收（BLOCKER-13 + R2-A/B/E/F）

1. **纯公式**：`tests/validate_v154_compound_burst.mjs`，迁入模型全部断言（`BM` 那组可独立到 `tests/validate_v154_boss_pacing.mjs`，同表驱动）：
   - 安全（NaN/±Inf/负/0/1e308/str/obj）、cap 单调、R1–R5≡1、有效上限 ≤ Upc；
   - **τ0 恒等**：`calcCompoundHpScale(d,0)===1` 且 `calcCompoundRoundEnemyHp(d,0)===calcRoundBaseEnemyHp(d)` 对 d=1..300；
   - **R2-E**：`f∈[0,1]` 步长 0.0025、R6–R100，`min(Π/H) ≥ 0.95` 且**每个 τ 边界 ≥ 1.00**（实测 1.000 / 1.014）；
   - **R2-B**：表 B-7 前三列判据逐档 `需要的 ≤ 生产端上限`；`rxn 需要 id 数 ≤ 弹药可用 id 数`；
   - **R2-F**：`技能拦截 + 弹药拦截 ≤ 晶弹数`、`弹药拦截 ≤ ⌈S/3⌉`、`净额@R100 deep ≥ 1M`、`净额@R60 deep ≥ 600k`；
   - **DECISION-1（P0）**：`calcBossHpMult(d,0) === 8.5` 且 `d≤5` 全档 ===8.5；R40–R100 逐深度 `typBoss ∈[2.5,3.5]`、`deepBoss ∈[1.5,2.5]`；`calcCompoundBossHp(d,tau) ≤ 1e12`；R1–R5 Boss 血量逐位等于 V15.3；
   - **DECISION-2（P0，跨文档）**：拦截反射来源写成「**任意 defense-tag 技能**」：`parryWindow.remaining === 2 + skillLevel`、每回合反射 ≤2 次、`ratio:3` 只进共鸣记账（晶片伤害 ×1），技能反射 **不耗弹药**（`spentOnIntercept === false`）；
   - 目标带、真实 1M 过线 ∈ R40–R100（当前 R68）、MC deep R100 P≥50%、Boss 回合、清场 ≥1。
2. **真实管线 e2e**：`tests/validate_v154_e2e_damage.mjs`。
   - 构造：用 validate_v151 相同的 DOM 垫片，导入**真实**的 `Enemy`、`Projectile`、`collision.js`、`combat_system.js`、`damage_calc.js`，按 `game_system.js` 的方式 `Object.assign` 拼成最小 Game。
   - **场景 A（消费端）**：R100、τ3 的真实 `calcCompoundRoundEnemyHp` 刷 Boss + 12 敌；注入 `pinboardResonanceSnapshot=3.75`、`skillCatalystMult=3.6`、`crystalResonance=9`；发 6 发走完整管线。断言 `roundDamage ≥ 1e6`、全值有限、关闭开关后比值 = Π（误差 ≤2%）、聚变 = `floor(maxHp×0.10)`、蓄能甲 `hpDamage ≤ 0.2·maxHp`、R5 开关对拍逐位相等。
   - **场景 B（生产端，不注入）**：真跑 01 钉盘 tick 产出 `pinboardResonanceSnapshot`、真施放 02 催化产出 `skillCatalystMult`、真挡下 N 发晶弹（技能 + 弹药）由 `combat_crystalShot_reflect` 累出 `crystalResonance`。断言：`combat_getEffectiveLayerMult('pin'|'cat'|'rxn'|'od')` 达到表 B-7 的「需要值」，否则以 `producer unreachable: <key> got X need Y` 失败；**并断言被 `spentOnIntercept` 标记的弹体确实没对敌人结算**。
   - **场景 C（τ 阶梯）**：同一 R 下把 `cblBuildTier` 依次设 0..3，断言 `HP_c` 严格递增、`τ=0` 与 `v154Compound.enabled=false` 逐位相同。
3. **晶石敌**：`tests/validate_v154_crystal_enemies.mjs`，覆盖 600 帧寿命、晶片不可再反射、孢塔分裂规则、共鸣上限 12 / pin 银行解锁 / R≤5 为 0、自动格挡扣 1 点屏障、R8–R12 无晶淤、同屏上限 = `min(4, 1+⌊(d−8)/10⌋)`、**每波发数 = 1.4/敌**。
4. **存档往返**（共享）：`sys_saveRunState → JSON → sys_loadRunState`，覆盖研磨、战斗（含 telegraph 晶弹）、敌方回合；含 `cblBuildTier / cblFillPrev / cblTierDowngradeStreak / cblAidGrants`。flight 态下 `sys_getSaveRunPoint()` 必须返回 null。
5. **旧档兼容**：旧档（无 `cblBuildTier`）读入后 τ=0，一轮战斗的 `roundDamage`/击杀数/SP 增量与 V15.3 的种子回放逐项相等。
6. **WebKit 390×844**：新增「晶弹瞄准与格挡」「百万伤害飘字与面板」2 屏，零重叠、`console.error=0`、无滚动。

## B.12 给 01 / 02 的对接数字（R2-C）

**层算子语义（唯一）**：`M = min(max(1,U), cap_k(d), Upc_k(d))`——**硬钳，无 tanh**。02 的 §4.4/§6.3/§10/§12 里所有「03 softClamp」表述请删除；「有效值」一律引表 B-2a/B-2b。

**02 请替换的数字**（`Π` = 四层常规乘积；技能乘 `pin·rxn·od`）：

| d | 层 | 有效上限 | typ U（f=0.45） | deep U（pin/cat 0.80、rxn 0.85、od 0.75） |
|---|---|---|---|---|
| 10 | 全部 | 1.18 | 1.08 | 1.14–1.15 |
| 15 | 全部 | 1.45 | 1.20 | 1.33–1.38 |
| 30 | pin | **1.95** | 1.43 | 1.76 |
| 30 | cat / rxn / od | 2.26 | 1.57 / 1.57 / 1.57 | 2.01 / 2.07 / **1.95** |
| 60 | pin | **3.05** | 1.92 | 2.64 |
| 60 | cat | **3.60** | 2.17 | 3.08 |
| 60 | rxn / od | 3.63 | 2.18 / 2.18 | 3.23 / **2.97** |
| 100 | pin / cat | **3.75 / 3.60** | 2.24 / 2.17 | 3.20 / 3.08 |
| 100 | rxn / od | 5.00 | 2.80 / 2.80 | 4.40 / **4.00** |

- **技能链**：R30 deep `pin·rxn·od = 1.76×2.07×1.95 = 7.11`；R60 deep `2.64×3.23×2.97 = 25.3`；R100 deep `3.20×4.40×4.00 = 56.3`。R30 typ = `1.43×1.57×1.57 = 3.52`。02 的技能占比/预算行请按此重算。
- 02 的拦截路径按 **DECISION-2 泛化**：**任意 defense-tag 技能**在 τ≥2 释放后设 `parryWindow = { remaining: 2 + skillLevel, expiresAtEnemyTurnEnd: true }`，每次格挡 → `combat_crystalShot_reflect(source:'skill', ratio:3)`，每回合 **≤2 次、0 弹药**。`ratio` **只记共鸣点数**（晶片本体伤害用 `shardXCoeff 0.15 / shardPCoeff 0.5`，**不再乘 ratio**），否则 B-7 的 `2×3=6` 会双重放大。这是 OD 层在 R100 的唯一经济来源（§B.8 表 B-7 最后一行）；若只允许特定两个技能开窗，OD 就得吃满整回合弹药，**1M 撤销、`Upc_od` 降至 3.1**。
- **01 §9.3** 连击芯片文案改读 `combat_getEffectiveLayerMult('pin')`；`pinboardResonanceSnapshot` 唯一写入点仍是 03 的 `combat_beginRound()`，01 只提供 `game.pinboardComboMult`，其 p95 曲线即表 B-1 的 pin 行（01 §5.3 原表可直接引用，无需改）。

## B.13 剩余风险

1. **typ 档 R100 只有 25 万**：1M 只属于 deep 档（R≥68）。若产品要求 typ 也过线，必须同时抬高 01 的 p95 与 02 的深度参考值，并重跑三份文档；本稿不靠「放宽 Upc」凑数。
2. **Boss 节奏已由 `BM(d,τ)` 强制（DECISION-1，不再是风险项）**：R40–R100 实测 `typBoss = 3.00`、`deepBoss = 2.00`（R6–R30 deep 亦 2.00、typ 2.96–3.21），断言区间 `[2.5,3.5]` / `[1.5,2.5]`。Boss 血量最大放大 **23.676×**（R60 τ1），仍 ≤ 4.5e11 < 1e12。**残余**：`BM` 节点在 R50–R80 是驼峰（23.676 → 15.882），因为它跟随 `Π` 的跨度收缩；这一段上线后必须用真实遥测重标（只改 `boss.multKnots`，不动其他任何表）。τ1 在 R100 的 `BM = 6.592 < 8.5`，即 typ 的 Boss 比旧模板略脆，但回合数仍 3.00（输出更高）。
3. **档位边界有台阶**：f 跨 0.25/0.50/0.75 时 `HP_c` 上台阶，档内比值单调上升、跨档回到 1.00×（锯齿）。已用「每波最多 1 档 + 降档 3 波」摊平；若实测仍突兀，P1 可把 4 档改 6 档（每档 ≤1.7×），只改 `buildTiers` 与 `hpKnots`。
4. **`H` 节点表依赖本稿的典型配方**：上线后用真实遥测（各 τ 档的 Boss 回合中位数）重标节点，只改配置。
5. **R100 deep 的 7 个反应 id 很紧**：留了 `deep.rxn.fill` 0.85→0.75 的单旋钮退路，改后需重跑模型确认 1M 仍成立。
6. **OD 依赖 02 的防御技拦截（DECISION-2，阻断条件）**：若 02 的 P0 不把「**任意 defense-tag 技能**」泛化为 `parryWindow`，OD 只能走「纯弹药流」：R100 需 `ceil((9−2)/1.2) = 6` 次击落 = **整回合弹药**，净额跌破 1M → **1M 声明撤销，且 `Upc_od` 必须降到 3.1**。这是跨文档硬依赖，blueprint §A.3 已引用本行。
