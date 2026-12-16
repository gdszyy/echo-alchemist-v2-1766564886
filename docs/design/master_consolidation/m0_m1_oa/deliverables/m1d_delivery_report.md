# M1.D 工程交付报告

## 目标与责任

本轮以路线图 M1.D 和冲突裁决中的浅角、两层散射条目为验收依据。Codex 主会话负责代码、运行证据和收口。独立只读复核聚焦轨迹和散射的实际命中。围城按续跑指令验战斗侧，M1.A 持有世界侧。判据采用同输入实跑与负例，不用源码或配置检查替代战斗证据。

| 结果 | 到达判据 |
| --- | --- |
| 正反两条轨迹 | 正常 Projectile 更新不误杀正例，与逐步参照命中同一敌人且扣血相等。反例无碰撞并可清理。 |
| 两层对称散射 | 同一发射收据含三条独立出生 ID、相反的副弹偏角和 100% / 20% / 20% 伤害。5 / 16 / 50 层原档核对。 |
| REQ-201 与战斗回归 | 从现有围城交接状态验战中改造和首领结算。核对控制匣、SP 或符文连携召唤的真实实体、消耗、占位与碰撞。四条正式命令记录原始输出。 |

授权仅限任务书列出的 15 个文件，不执行 Git 写入。开工时工作区已有其他批次的未提交改动，保留原有内容。


## 交付结论

四条指定命令均实际退出 `0`。浅角正反例、两层实体与激光散射、SP 与 3×3 符文连携召唤均有生产代码运行证据。世界层三路过线、封堵与入城以及长老夜间场景的调用，由 M1.A／后续剧情接线负责，不作为本次战斗验收的通过项。

| 命令 | 进程退出码 | 结果 |
| --- | ---: | --- |
| `node tests/validate_v171_patrol_sword_scaling_condense_specials.mjs` | 0 | 33/33 |
| `node tests/validate_v172_cap50_perks_affix_fibvenom_scatter20.mjs` | 0 | 36/36 |
| `node tests/validate_v160_campaign_curve.mjs` | 0 | 通过 |
| `node tests/master_projectile_fate_acceptance.mjs --case shallow-wall-return` | 0 | 通过 |

## 浅角加速与逐步模拟对账

战场墙在 `0/360`，没有底墙和重力。理论上不计半径时，第 176 帧的镜像点 `(34,176)` 落在敌框内。正式物理使用扫掠碰撞和按半径内缩的反射墙。逐步参照关闭轨迹守卫和加速，其他输入相同。两次接触的物理步、位置、受击 ID 和扣血相同，只改变达到接触的更新帧数。

| 路径 | 发射实体 | 更新帧 | 物理步 | 接触坐标 | 受击 ID | 扣血 | 剩余 HP | 命中前后倍率 |
| --- | --- | ---: | ---: | --- | --- | ---: | ---: | --- |
| 逐步参照 | `projectile-1` | 146 | 146 | (64.803712, 183.538732) | `shallow-wall-return-enemy` | 10 | 90 | 1 → 1 |
| 逐步参照 | `projectile-1` | 160 | 160 | (12.184, 180.25) | `shallow-wall-return-enemy` | 6.5 | 83.5 | 1 → 1 |
| 正常加速 | `projectile-2` | 61 | 146 | (64.803712, 183.538732) | `shallow-wall-return-enemy` | 10 | 90 | 2.5 → 1 |
| 正常加速 | `projectile-2` | 75 | 160 | (12.184, 180.25) | `shallow-wall-return-enemy` | 6.5 | 83.5 | 1 → 1 |

加速正例从第 4 帧开始快进，进行了 57 帧快进。首次命中后仍在场，第二次命中前已恢复 1×，自然命中销毁。正反例只换纵向速度符号。向下反例无命中，正常守卫在第 4 帧以 `hopeless:below_all_enemies_downward` 清理。逐步参照第 273 帧出界，敌人均保持 100 HP。

## 两层散射的同次出膛和实伤

同批 `scatter-pair`，初始主伤 10。出生 ID、侧向和扣血均取自实际弹丸更新。其中左右各占主弹 20%，合计 40%。

| 实际弹丸 | 实体 ID | 相对偏角（rad） | 出生伤害 | 实际扣血 |
| --- | --- | ---: | ---: | ---: |
| 左 | `projectile-58` | -0.3025 | 2 | 2 |
| 主 | `projectile-60` | 0 | 10 | 10 |
| 右 | `projectile-59` | 0.3025 | 2 | 2 |

物理另对拍 3 点主伤加 10 层连射、40 点主伤跨软上限。激光对拍普通和持续照射，分别验证 3 个独立发射 ID 与同样的实伤比例。5 层仍是主弹加 1 满，16 层仍是主弹加 3 满和 1 枚 20%，50 层仍是主弹加 10 满。保留原有层数、编队、分阶倍率和非两层的配方取整。已按散射份额结算的实体副弹不再走旧通用副本的额外折半。

## REQ-201 战斗侧实测

从现有世界层提供的有效围城状态起步，通过行军管线实际出生倒戈首领。玩家经普通技能栏战中改造，再通过正式伤害入口击败首领。击杀本身不解锁。测试随后显式调用夜间交接的战斗接口，并序列化及反序列化世界状态。该调用是本次的剧情交接边界，不代表夜间场景已接线。

| 核对项 | 实测记录 |
| --- | --- |
| 同场身份 | 围城 `beta-siege:1:boss_hijacked_golem@32,20`，倒戈首领实体 `boss_11`，战中改造实体 `beta-golem-1` |
| 控制匣与蓝图 | 收据 `beta-siege:1:boss_hijacked_golem@32,20:control-box` 只入账 1 次。首领仍存活、错误围城 ID、再次结算和读档重领均未发放 |
| SP 召唤 | 后续战斗 `beta-golem-2`，扣 2 SP。第 6 行被占时选第 7 行，列索引 2 |
| 3×3 连携召唤 | 雷电护盾的中心轴匹配后，经同一技能入口召出 `beta-golem-3`，第 6 行，列索引 3，实际扣 0 SP。错放中心无效，满格失败不消耗连携，当回合用过不能重复代付 |
| 前沿格挡 | 敌人前进被挡，逻辑 Y 始终 368。敌晶弹 `siege-crystal` 被拦，盾值 548 → 545 |
| 背面反射 | `projectile-1` 命中该巨人背面后由 `(2,-10)` 改为 `(-2,-10)`，继续朝敌阵飞行。巨人 HP 与盾值仍为 1096 / 545 |
| 负例 | 无蓝图、SP 少于成本、第 6–7 行全满、同回合重复使用。均未多生实体或错误扣费 |

## 战斗数值和战役取样

- 巡回子剑从真实母剑入场，记录了护卫出生、空场回鞘和重新索敌命中。九普通属性阶梯、三特殊属性单层化、溢层去向及精炼继承按两条属性脚本验证。50 层毒以 715 入本金，两个正式回合分别扣 715、536，剩余本金为 536、402。
- 激光直射和照射只在有剩余 bounce 时分支。照射测试的 0／1／3 层分别生成 0／1／1 条首段分支，余额为 0／0／2。正常释放的墙撞和折射共用预算。大于 1 的激光层数不提供额外折射。
- 中性原伤 10 的同通道样本，普通、精英和带权限锁 Boss 均扣 6.5。偏折屏障样本先吸收 2，再扣 4.5 HP，合计仍为 6.5。另验实际地形屏障损伤，以及爆炸和炼金屏障的反馈不改逻辑坐标。
- 20F 至 100F 用火焰、弹射、剧毒三种构筑，在标准公式对照和战役模式下完成 486 次物理落槽与提交。每次核对扣除库存副弹、主弹入账及实际零槽数。每层使用独立配方，Fever 与碎片账跨样本保留。标准模式 R20 以后的输入仅用于数值对照，不表示标准局可玩到 100F。该批次不以数值样本替代玩家完整通关或弃局点分布。
- 同一世界种子的行军对照与同一随机种子的旧刷怪分别取证。R41 旧刷怪确实消费 `postBossMultiplier=1.3`，总 HP 比率 1.299897×。行军以投影后的活敌 HP 为准，不消费此旧倍率。本轮没有把旧倍率移植到行军。

| 真实出生 HP 总和 | R39 | R40 | R41 无余波 | R41 输入 1.3× |
| --- | ---: | ---: | ---: | ---: |
| 旧刷怪入口（战役曲线） | 4003 | 4295 | 7786 | 10121 |
| 当前行军入口（同种子外环切片） | 1698 | 1822 | 1936 | 1936 |

## 范围与交接

- 实战物理、激光和共用散射配方已对齐。白名单外的工坊试射仍把分数副弹写死为 50%，弹卡绘制仍会截断第二枚分数副弹。不得用这些预览当实战证据。由 M2.D 将工坊试射与弹卡接到同一配方后再做视觉放行。
- 批量把同一熔炉产物反复用作下一次主弹，另复现现有工坊克隆抛出 `RangeError: Invalid string length`。炉的产物身份把上一轮身份再编码进本轮，相关实现不在 M1.D 写入范围。本报告的独立配方取样不覆盖该重熔链，也未改炉逻辑。
- 轨迹与散射曾经独立只读复核，低伤连射实伤反例已纳入最终脚本并通过。最终四条命令是本轮工程验证，不等于整批发布验收或用户试玩接受。
- 共 15 个白名单路径归本次交付。其中 `attribute_scaling.js`、`combat_system.js`、`enemy.js`、`spawn_system.js` 开工时已有未提交内容，保留在原位。白名单外既有改动不归 M1.D，不移除、不混合提交。分支 `refactor/v9-milestone1`，本地与现有上游引用读数 `0 / 0`。未提交、推送、暂存或清理 `scratch/`。
- 限定路径的 `git diff --check` 无空白错误。自动索引、模块规范、TODO 与流程洞察均在白名单外，未写入。本报告记录对应规则、读数与依赖。不需要 dev server，也未启动。巨人每场最多一个，用固定色块绘制，不新增粒子、渐变或阴影，high、medium、low 三档沿用现有预算。未做真机视觉验收。

## 四条命令的原始输出

### 巡回子剑和激光回归

```text
> node tests/validate_v171_patrol_sword_scaling_condense_specials.mjs
[enemy_visual_assets] manifest 加载失败，使用内嵌默认值: Failed to parse URL from assets/sprites/enemies/enemy_sprite_manifest.json

[Check A] 巡回子剑 SonSword：patrol / dive / recover / recalling 全程健壮
  PASS  A1 attack budget and safety caps follow the contract (maxAttacks = 3 + min(5,lv) + min(6,mc), 420-frame cap)
  PASS  A2 mother alive: 340 frames of 2 enemies → 0 out-of-bounds, 0 stuck, real dive damage
  PASS  A3 mother gone: still orbits the enemy cluster for 320 frames → 0 out-of-bounds, no straight fly-away
  PASS  A4 dive dedup: a single dive hits each enemy at most once (hitEnemiesInDash)
  PASS  A5 attack exhaustion: flows into recalling and deactivates smoothly, never stuck
  PASS  A6 empty field: sheathes once, idles on the sheath, re-engages when enemies return
  PASS  A7 7-second safety cap: patrolFrames >= 420 forces a recall and a clean exit
    sword release {"motherId":"projectile-1","queued":2,"attackBudget":6,"attacksLeft":2,"hits":4}
  PASS  A8 production mother launch and summon feed the actual patrol, sheath and re-target loop

[Check B] 50 层尺寸剖面与九属性五阶 VFX
  PASS  B1 computeProjectileSizeProfile is strictly increasing up to the 50-layer cap for all 9 attrs and respects the 16px / 12.5px caps
  PASS  B2 damage=3 + pyro=100 is visibly bigger than a base bullet and reaches mastery tier 5
  PASS  B3 extractCompositeProfile yields tier 1/2/3/4/5 at 1/10/20/35/50 layers (and stays 5 above the cap)
  PASS  B4 getScatterFormation(100) caps at 11 pellets (10 full + main) with isOverdriven and main > full > partial
  PASS  B5 Projectile.calculateVisualParams multiplies scatterScale once (main 1.00 > full 0.90 > partial 0.56+0.34×share)

[Check C] 物理硬上限（散射 10 / 连射 12 / 穿透 10 / 弹跳 14）
  PASS  C1 scatter=100 clamps to 50 layers: 10 full copies, 11 shots, no overflow compression, fan locked at ±0.9075rad
  PASS  C2 multicast=100 caps at 12 shots, compresses the delay to 5 frames (≤1.15s) and keeps damageMult > 1.5
  PASS  C3 pierce=100 caps at 10 pierces with escalating damage and capped decay reduction
  PASS  C4 bounce=100 caps at 14 bounces with momentum charge-up damage
  PASS  C5 Projectile actually consumes the capped caps and the overflow multipliers

[Check D] 激光折射由 bounce 驱动 + laser / overcharge / echo 单层化
  PASS  D1 clampSingleLayerSpecials normalises laser/overcharge/echo to 0|1 in place and syncs isLaser both ways
  PASS  D2 getLaserBeamWidth ignores laser layers beyond 1 and stays under the 24px ceiling
  PASS  D3 collision.js refracts on bounce alone: pierce=10 + bounce=4 still refracts, bounce=0 never does
[COLLISION] skipDamage=true 跳过伤害 敌人=?
[COLLISION] skipDamage=true 跳过伤害 敌人=?
[COLLISION] skipDamage=true 跳过伤害 敌人=?
    irradiation bounce [{"bounce":0,"branches":0,"remaining":0},{"bounce":1,"branches":1,"remaining":0},{"bounce":3,"branches":1,"remaining":2}]
  PASS  D3a irradiation must also consume bounce, including when the recipe supplies many laser layers
  PASS  D4 plinko: laser is non-extractable, dissolving a laser donor yields no laser marble
  PASS  D5 finalizePlinkoFusion clamps the product to 0|1 and deep-copies _condensed / _refine
  PASS  D6 workshop_flow clamp helpers keep every pickup and compile path at a single layer
  PASS  D7 echo mirrors cap at 3 per bullet, never inherit echo, and overcharge uses a log soft cap

[Check E] 浓缩转化（确定性 100%）与超凡子弹唯一出货途径
  PASS  E1 applyRefinementToBullet performs a deterministic Ⅰ-rank affix condensation and never writes _refine.forms
  PASS  E2 Ⅳ-rank affix condensation can jump straight to the top, is 100% certain and cannot be downgraded
  PASS  E3 legacy form keys map onto condensation attributes and leave an existing _refine untouched
  PASS  E4 collectRefinementTargets exposes only deterministic condensation options (chance === 1)
  PASS  E5 pack drops are the other transcendent source: epic 20%, legendary 50%, big boss 100%, common/rare 0%
  PASS  E6 compiling transcendent:<form> writes _refine.forms[form].rank === 1 plus the signed attribute
  PASS  E7 the fractionator really delivers transcendent:<form> marbles in a headless run (seeded, deterministic)

[validate_v171_patrol_sword_scaling_condense_specials] 33/33 checks passed.
ALL 5 VER 17.1 MODULES (PATROL SWORD / 100-LAYER SCALING / PHYSICAL CAPS / LASER+SPECIALS / CONDENSATION+DROPS) CHECKS PASSED.
(node:67984) [MODULE_TYPELESS_PACKAGE_JSON] Warning: Module type of file:///D:/_project/echo-alchemist-v2-1766564886/src/combat/attribute_scaling.js is not specified and it doesn't parse as CommonJS.
Reparsing as ES module because module syntax was detected. This incurs a performance overhead.
To eliminate this warning, add "type": "module" to \\?\D:\_project\echo-alchemist-v2-1766564886\package.json.
(Use `node --trace-warnings ...` to show where the warning was created)
[exit 0]
```


### 属性、毒和散射回归

```text
> node tests/validate_v172_cap50_perks_affix_fibvenom_scatter20.mjs
[enemy_visual_assets] manifest 加载失败，使用内嵌默认值: Failed to parse URL from assets/sprites/enemies/enemy_sprite_manifest.json

[Check A] 50 层上限 / 1-2-3-5 阶梯注入成本 / 满层溢出
  PASS  A1 MAX_BULLET_ATTR_LAYERS=50, MASTERY_THRESHOLDS=[1,10,20,35,50] and the four injection bands are exact
  PASS  A2 getInjectionCostForNextLayer returns 1/2/3/5 at band boundaries and Infinity at the 50 cap
  PASS  A3 band 1 costs exactly 1 point per layer and keeps the remainder in _attrInjectProgress
  PASS  A4 band 2 charges 2 points per layer, band 3 charges 3, band 4 charges 5 (raw points are consumed, not layers)
  PASS  A5 the cap is hard at 50: surplus raw points land in _attrOverflow (never layers) and keep accumulating
  PASS  A6 single-layer specials clamp at 1 and convert every surplus raw point into +1 damage (still capped at 50)
  PASS  A7 getInjectionStatus exposes layers/50, next-layer cost, banked progress and overflow
  PASS  A8 plinko fusion never lets a fused product exceed 50 layers and inherits the overflow ledger

[Check B] 符文属性共鸣退役 / 九属性 10-20-35-50 分阶强化
  PASS  B1 ELEMENT_RESONANCE_DB is a frozen empty table (legacy imports no longer explode, no resonance can fire)
  PASS  B2 no live combat/render module still reads activeElementResonances (comments stripped)
  PASS  B3 attribute perks ignore any legacy resonance payload (same output with and without it)
  PASS  B4 all 9 attributes unlock their perk exactly at 10 / 20 / 35 / 50 layers (0 before 10)
  PASS  B5 perk entries never grant extra attribute layers (they only carry combat parameters)
  PASS  B6 apex perks carry the contracted numbers for all nine attributes

[Check C] 精炼专精词条（确定性 Lv.1–4 / 溢层优先 / 保留底线 / 绝不写 _refine）
  PASS  C1 all 9 attributes × 4 grades condense deterministically and write _refinementMastery (never _refine)
  PASS  C2 consumption prefers _attrOverflow before touching real layers
  PASS  C3 thresholds and keep-floors are enforced (Lv.2 needs 20 available and keeps >= 8)
  PASS  C4 grades can never be downgraded or re-bought below the current level
  PASS  C5 collectRefinementTargets / getEligibleRefinements only offer affix options with chance === 1
  PASS  C6 UI surfaces the affix name + 层数/50 and never the retired "淬火 / 浓缩转化 / 8 形态" wording
  PASS  C7 resolveBulletRefinementAffixes mirrors the mastery ledger for the combat layer

[Check D] 剧毒斐波那契折算 / 每回合按伤害值衰减 / 冻结暂停
  PASS  D1 calcVenomFibonacciDamage matches the contracted 1..50 table and caps at 50 layers
  PASS  D2 the venom curve is monotonic and super-linear (the band weights really are Fibonacci)
  PASS  D3 calcVenomTurnDecay drops 25% of the damage value, floor 0, and reduction slows it to 5%
  PASS  D4 enemy.applyVenom converts layers through Fibonacci into venomDamage and keeps venomStacks in sync
  PASS  D5 a real turn settles the damage pool and decays by value: 100 -> 75, overheated double tick, freeze pauses
    venom turns [{"tickDamage":715,"remainingPrincipal":536},{"tickDamage":536,"remainingPrincipal":402}]
  PASS  D5a 50 actual venom layers produce principal 715, then real turns settle 715 and 536
  PASS  D6 the status readout mirrors the settlement maths (amount, overheat, freeze pause)

[Check E] 散射 20%/层（1/2/3/5/16/25/50 → 2/3/2/2/5/6/11 弹）
  PASS  E1 computeScatterSplit is the single source of truth for 0..100 layers
  PASS  E2 the shot ladder 1/2/3/5/16/25/50 => 2/3/2/2/5/6/11 holds for split and scatterCopies
  PASS  E3 projectile_recipe bakes the fan narrowing once (only >= 20 layers) and never re-narrows downstream
  PASS  E4 unchanged card tiers retain one ring and partial scale 0.56+0.34×share
  PASS  E5 real spawn_spawnBullet emits the exact 20%/layer volley (2/2/2/5/6/11) with partial damage scaled
  PASS  E6 every child flies inside ±fanHalfAngleRad and no child is ever reversed (|angle| < 90°)
    physical scatter {"damage":10,"multicast":0,"result":[{"id":"projectile-58","shotId":"scatter-pair","enemyId":"target-projectile-58","angle":-0.3025,"launchDamage":2,"hpLoss":2},{"id":"projectile-60","shotId":"scatter-pair","enemyId":"target-projectile-60","angle":0,"launchDamage":10,"hpLoss":10},{"id":"projectile-59","shotId":"scatter-pair","enemyId":"target-projectile-59","angle":0.3025,"launchDamage":2,"hpLoss":2}]}
    physical scatter {"damage":3,"multicast":10,"result":[{"id":"projectile-61","shotId":"scatter-pair","enemyId":"target-projectile-61","angle":-0.3025,"launchDamage":0.6000000000000001,"hpLoss":0.34956126663735176},{"id":"projectile-63","shotId":"scatter-pair","enemyId":"target-projectile-63","angle":0,"launchDamage":3,"hpLoss":1.7478063331867304},{"id":"projectile-62","shotId":"scatter-pair","enemyId":"target-projectile-62","angle":0.3025,"launchDamage":0.6000000000000001,"hpLoss":0.34956126663735176}]}
    physical scatter {"damage":40,"multicast":0,"result":[{"id":"projectile-64","shotId":"scatter-pair","enemyId":"target-projectile-64","angle":-0.3025,"launchDamage":8,"hpLoss":6.764547500845367},{"id":"projectile-66","shotId":"scatter-pair","enemyId":"target-projectile-66","angle":0,"launchDamage":40,"hpLoss":33.82273750422681},{"id":"projectile-65","shotId":"scatter-pair","enemyId":"target-projectile-65","angle":0.3025,"launchDamage":8,"hpLoss":6.764547500845367}]}
  PASS  E7 two scatter layers produce three distinct physical entities and exact HP shares on real impacts
    laser scatter {"damage":10,"multicast":0,"result":[{"id":"beam-68","angle":-0.3025,"enemyId":"laser-target-0","hpLoss":2},{"id":"beam-67","angle":0,"enemyId":"laser-target-1","hpLoss":10},{"id":"beam-69","angle":0.30249999999999994,"enemyId":"laser-target-2","hpLoss":2}]}
    laser scatter {"damage":3,"multicast":10,"result":[{"id":"beam-71","angle":-0.3025,"enemyId":"laser-target-0","hpLoss":0.359329707993993},{"id":"beam-70","angle":0,"enemyId":"laser-target-1","hpLoss":1.7966485399699934},{"id":"beam-72","angle":0.30249999999999994,"enemyId":"laser-target-2","hpLoss":0.359329707993993}]}
  PASS  E8 laser scatter preserves independent emitters and the 20% share even with low damage and sustained fire

[validate_v172_cap50_perks_affix_fibvenom_scatter20] 36/36 checks passed.
ALL 5 VER 17.2 MODULES (CAP50+INJECTION / PERKS-SSOT / AFFIX MASTERY / FIB VENOM / SCATTER 20%) CHECKS PASSED.
(node:67552) [MODULE_TYPELESS_PACKAGE_JSON] Warning: Module type of file:///D:/_project/echo-alchemist-v2-1766564886/src/combat/attribute_scaling.js is not specified and it doesn't parse as CommonJS.
Reparsing as ES module because module syntax was detected. This incurs a performance overhead.
To eliminate this warning, add "type": "module" to \\?\D:\_project\echo-alchemist-v2-1766564886\package.json.
(Use `node --trace-warnings ...` to show where the warning was created)
[exit 0]
```


### 战役数值与 REQ-201 战斗回归

```text
> node tests/validate_v160_campaign_curve.mjs
[enemy_visual_assets] manifest 加载失败，使用内嵌默认值: Failed to parse URL from assets/sprites/enemies/enemy_sprite_manifest.json
REQ-201 combat {"siege":"beta-siege:1:boss_hijacked_golem@32,20","bossId":"boss_11","bossHpBefore":4477.5,"repairId":"beta-golem-1","receiptId":"beta-siege:1:boss_hijacked_golem@32,20:control-box","receiptCount":1,"summonId":"beta-golem-2","spCost":2,"row":7,"col":2,"rejected":["locked","boss_alive","wrong_siege","duplicate_after_save_load","sp_short","front_rows_full"],"block":{"enemyY":368,"hostileShotId":"siege-crystal","shieldBefore":548,"shieldAfter":545},"runeword":{"id":"runeword_lightning_shield","summonId":"beta-golem-3","row":6,"col":3,"spCost":0,"replayRejected":true},"reflection":{"projectileId":"projectile-1","guardId":"beta-golem-2","before":[2,-10],"after":[-2,-10],"durability":[1096,545]}}
soft resistance / grid {"rows":[{"type":"normal","affixes":[],"hpLoss":6.5,"barrierLoss":0,"grid":[180,200,200]},{"type":"elite","affixes":[],"hpLoss":6.5,"barrierLoss":0,"grid":[180,200,200]},{"type":"boss","affixes":["permissionLock"],"hpLoss":6.5,"barrierLoss":0,"grid":[180,200,200]},{"type":"normal","affixes":["deflectionWard"],"hpLoss":4.5,"barrierLoss":2,"grid":[180,200,200]}],"terrainBarrier":10,"aegis":{"coordinates":[180,200,200],"shieldsStripped":2,"playerShield":2}}
R39 R40 R41 live HP {"legacy":{"r39":[{"type":"elite","hp":769,"maxHp":769,"col":4},{"type":"elite","hp":689,"maxHp":689,"col":5},{"type":"elite","hp":1528,"maxHp":1528,"col":2},{"type":"normal","hp":339,"maxHp":339,"col":0},{"type":"normal","hp":339,"maxHp":339,"col":1},{"type":"normal","hp":339,"maxHp":339,"col":3}],"r40":[{"type":"elite","hp":825,"maxHp":825,"col":4},{"type":"elite","hp":739,"maxHp":739,"col":5},{"type":"elite","hp":1639,"maxHp":1639,"col":2},{"type":"normal","hp":364,"maxHp":364,"col":0},{"type":"normal","hp":364,"maxHp":364,"col":1},{"type":"normal","hp":364,"maxHp":364,"col":3}],"r41":[{"type":"elite","hp":3168,"maxHp":3168,"col":1},{"type":"elite","hp":1058,"maxHp":1058,"col":5},{"type":"elite","hp":1044,"maxHp":1044,"col":3},{"type":"elite","hp":1258,"maxHp":1258,"col":4},{"type":"elite","hp":1258,"maxHp":1258,"col":2}],"r41Surge":[{"type":"elite","hp":4118,"maxHp":4118,"col":1},{"type":"elite","hp":1375,"maxHp":1375,"col":5},{"type":"elite","hp":1358,"maxHp":1358,"col":3},{"type":"elite","hp":1635,"maxHp":1635,"col":4},{"type":"elite","hp":1635,"maxHp":1635,"col":2}],"legacyRatio":1.29989725147701},"march":{"r39":[{"template":"outer_ash_hound","hp":849,"maxHp":849},{"template":"outer_ash_hound","hp":849,"maxHp":849}],"r40":[{"template":"outer_ash_hound","hp":911,"maxHp":911},{"template":"outer_ash_hound","hp":911,"maxHp":911}],"r41":[{"template":"outer_ash_hound","hp":968,"maxHp":968},{"template":"outer_ash_hound","hp":968,"maxHp":968}],"r41Surge":[{"template":"outer_ash_hound","hp":968,"maxHp":968},{"template":"outer_ash_hound","hp":968,"maxHp":968}]}}
20F–100F furnace ledger {"campaignMode":"standard_20f","attr":"pyro","bands":[{"start":20,"end":39,"balls":200,"zero":134,"commits":20,"layersAdded":62,"zeroRate":0.67},{"start":40,"end":59,"balls":200,"zero":125,"commits":20,"layersAdded":67,"zeroRate":0.625},{"start":60,"end":79,"balls":200,"zero":133,"commits":20,"layersAdded":62,"zeroRate":0.665},{"start":80,"end":100,"balls":210,"zero":142,"commits":21,"layersAdded":63,"zeroRate":0.6762}],"fragments":0}
20F–100F furnace ledger {"campaignMode":"standard_20f","attr":"bounce","bands":[{"start":20,"end":39,"balls":200,"zero":129,"commits":20,"layersAdded":61,"zeroRate":0.645},{"start":40,"end":59,"balls":200,"zero":129,"commits":20,"layersAdded":61,"zeroRate":0.645},{"start":60,"end":79,"balls":200,"zero":128,"commits":20,"layersAdded":57,"zeroRate":0.64},{"start":80,"end":100,"balls":210,"zero":141,"commits":21,"layersAdded":68,"zeroRate":0.6714}],"fragments":0}
20F–100F furnace ledger {"campaignMode":"standard_20f","attr":"venom","bands":[{"start":20,"end":39,"balls":200,"zero":128,"commits":20,"layersAdded":68,"zeroRate":0.64},{"start":40,"end":59,"balls":200,"zero":128,"commits":20,"layersAdded":65,"zeroRate":0.64},{"start":60,"end":79,"balls":200,"zero":130,"commits":20,"layersAdded":74,"zeroRate":0.65},{"start":80,"end":100,"balls":210,"zero":123,"commits":21,"layersAdded":73,"zeroRate":0.5857}],"fragments":0}
20F–100F furnace ledger {"campaignMode":"campaign_100f","attr":"pyro","bands":[{"start":20,"end":39,"balls":200,"zero":131,"commits":20,"layersAdded":85,"zeroRate":0.655},{"start":40,"end":59,"balls":200,"zero":125,"commits":20,"layersAdded":81,"zeroRate":0.625},{"start":60,"end":79,"balls":200,"zero":133,"commits":20,"layersAdded":77,"zeroRate":0.665},{"start":80,"end":100,"balls":210,"zero":142,"commits":21,"layersAdded":80,"zeroRate":0.6762}],"fragments":0}
20F–100F furnace ledger {"campaignMode":"campaign_100f","attr":"bounce","bands":[{"start":20,"end":39,"balls":200,"zero":126,"commits":20,"layersAdded":80,"zeroRate":0.63},{"start":40,"end":59,"balls":200,"zero":129,"commits":20,"layersAdded":77,"zeroRate":0.645},{"start":60,"end":79,"balls":200,"zero":128,"commits":20,"layersAdded":74,"zeroRate":0.64},{"start":80,"end":100,"balls":210,"zero":141,"commits":21,"layersAdded":86,"zeroRate":0.6714}],"fragments":0}
20F–100F furnace ledger {"campaignMode":"campaign_100f","attr":"venom","bands":[{"start":20,"end":39,"balls":200,"zero":125,"commits":20,"layersAdded":88,"zeroRate":0.625},{"start":40,"end":59,"balls":200,"zero":128,"commits":20,"layersAdded":80,"zeroRate":0.64},{"start":60,"end":79,"balls":200,"zero":130,"commits":20,"layersAdded":90,"zeroRate":0.65},{"start":80,"end":100,"balls":210,"zero":123,"commits":21,"layersAdded":86,"zeroRate":0.5857}],"fragments":0}
✅ validate_v160_campaign_curve PASS
(node:34028) [MODULE_TYPELESS_PACKAGE_JSON] Warning: Module type of file:///D:/_project/echo-alchemist-v2-1766564886/src/config.js is not specified and it doesn't parse as CommonJS.
Reparsing as ES module because module syntax was detected. This incurs a performance overhead.
To eliminate this warning, add "type": "module" to \\?\D:\_project\echo-alchemist-v2-1766564886\package.json.
(Use `node --trace-warnings ...` to show where the warning was created)
(node:34028) ExperimentalWarning: localStorage is not available because --localstorage-file was not provided.
[exit 0]
```


### 浅角轨迹正式验收

```text
> node tests/master_projectile_fate_acceptance.mjs --case shallow-wall-return
(node:70780) [MODULE_TYPELESS_PACKAGE_JSON] Warning: Module type of file:///D:/_project/echo-alchemist-v2-1766564886/src/utils/math_utils.js is not specified and it doesn't parse as CommonJS.
Reparsing as ES module because module syntax was detected. This incurs a performance overhead.
To eliminate this warning, add "type": "module" to \\?\D:\_project\echo-alchemist-v2-1766564886\package.json.
(Use `node --trace-warnings ...` to show where the warning was created)
[enemy_visual_assets] manifest 加载失败，使用内嵌默认值: Failed to parse URL from assets/sprites/enemies/enemy_sprite_manifest.json
mirror-oracle {"frame":176,"x":34,"y":176}
launch upward-reference {"id":"projectile-1","shotId":"upward-reference","x":50,"y":220,"vx":4,"vy":-0.25,"radius":11.816,"enemyId":"shallow-wall-return-enemy"}
collision upward-reference {"projectileId":"projectile-1","enemyId":"shallow-wall-return-enemy","frame":146,"physicsSteps":146,"x":64.803712,"y":183.538732,"hpBefore":100,"hpAfter":90,"damage":10,"boostBefore":1,"boostAfter":1,"aliveAfterHit":true}
collision upward-reference {"projectileId":"projectile-1","enemyId":"shallow-wall-return-enemy","frame":160,"physicsSteps":160,"x":12.184,"y":180.25,"hpBefore":90,"hpAfter":83.5,"damage":6.5,"boostBefore":1,"boostAfter":1,"aliveAfterHit":true}
result {"label":"upward-reference","projectileId":"projectile-1","verdict":"long_loop","verdictReason":"distant_hit","framesToDestroy":160,"acceleratedFrames":0,"firstAcceleratedFrame":null,"hitCount":2,"hp":83.5,"destroyed":true,"destroyReason":"enemy_hit"}
launch upward-accelerated {"id":"projectile-2","shotId":"upward-accelerated","x":50,"y":220,"vx":4,"vy":-0.25,"radius":11.816,"enemyId":"shallow-wall-return-enemy"}
collision upward-accelerated {"projectileId":"projectile-2","enemyId":"shallow-wall-return-enemy","frame":61,"physicsSteps":146,"x":64.803712,"y":183.538732,"hpBefore":100,"hpAfter":90,"damage":10,"boostBefore":2.5,"boostAfter":1,"aliveAfterHit":true}
collision upward-accelerated {"projectileId":"projectile-2","enemyId":"shallow-wall-return-enemy","frame":75,"physicsSteps":160,"x":12.184,"y":180.25,"hpBefore":90,"hpAfter":83.5,"damage":6.5,"boostBefore":1,"boostAfter":1,"aliveAfterHit":true}
result {"label":"upward-accelerated","projectileId":"projectile-2","verdict":"long_loop","verdictReason":"distant_hit","framesToDestroy":75,"acceleratedFrames":57,"firstAcceleratedFrame":4,"hitCount":2,"hp":83.5,"destroyed":true,"destroyReason":"enemy_hit"}
launch downward-reference {"id":"projectile-3","shotId":"downward-reference","x":50,"y":220,"vx":4,"vy":0.25,"radius":11.816,"enemyId":"shallow-wall-return-enemy"}
result {"label":"downward-reference","projectileId":"projectile-3","verdict":"hopeless","verdictReason":"below_all_enemies_downward","framesToDestroy":273,"acceleratedFrames":0,"firstAcceleratedFrame":null,"hitCount":0,"hp":100,"destroyed":true,"destroyReason":"out_of_bounds"}
launch downward-pruned {"id":"projectile-4","shotId":"downward-pruned","x":50,"y":220,"vx":4,"vy":0.25,"radius":11.816,"enemyId":"shallow-wall-return-enemy"}
result {"label":"downward-pruned","projectileId":"projectile-4","verdict":"hopeless","verdictReason":"below_all_enemies_downward","framesToDestroy":4,"acceleratedFrames":0,"firstAcceleratedFrame":null,"hitCount":0,"hp":100,"destroyed":true,"destroyReason":"hopeless:below_all_enemies_downward"}
PASS shallow-wall-return
(node:70780) ExperimentalWarning: localStorage is not available because --localstorage-file was not provided.
[exit 0]
```
