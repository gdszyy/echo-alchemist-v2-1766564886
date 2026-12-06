# Echo Alchemist V2 核心机制解析文档

> **Status**: `Done / Current`（更新于 `2026-12-07` · Ver 11.1 基线）
> 本文档详细解析了《Echo Alchemist V2》中的核心游戏机制，包括 Ver 11.1 弹药库存/物理摇奖/倍率熔炉、弹珠包研磨、子弹充能与技能充能、遗物掉落保底（DropPity V3）以及智能掉落算法。

## 0. Ver 11.1 标准局机制增量速览

- **持久化弹药库存（Ammo Vault）**：替换阶段换下或未入选的子弹自动存入容量 18 枚的持久库存（`src/combat/ammo_vault.js`），可跨回合换装并优先作为倍率熔炉副弹消耗。
- **遗物解锁池 + 纯 2D 物理摇奖机**：局内持有遗物决定常规抽取池；球舱投入 40 颗刚体弹珠（未解锁稀有属性恰放 1 颗发光奇迹金珠 = 2.5% 物理出球率），真实物理出闸的 3 枚弹珠即本轮钉盘手牌（`src/ui/gacha_ceremony.js`）。
- **纯 2D 物理 11 槽倍率熔炉**：R2+ 工坊调度可进入 10 行 55 钉 + 11 动态随机突变倍率槽（`×0~×4`）+ 12 道物理隔板的纯 2D 刚体熔炉，副弹拆珠落槽后触发主弹形态蜕变与原/新属性对比（`src/plinko_fusion.js`、`src/ui/plinko_fusion_ui.js`）。
- **战斗节奏守卫**：水平空带/低仰角死弹首帧消除、长循环自动加速至最高 `5.0×`（`src/combat/trajectory_guard.js`）、纯色 `-N` 伤害飘字与 1 位半透明血量小数。详细见 [`docs/design/v11_architecture_and_systems.md`](design/v11_architecture_and_systems.md)。

普通局的备战、守线、补料与跨局成长路径另见[玩家循环与功能入口](design/player-experience/features/README.md)。

## 1. 充能机制解析

游戏中的“充能”概念主要分为两类：**子弹充能（Ammo Charge）**与**技能充能（Skill Charge）**。

### 1.1 子弹充能（Ammo Charge）

子弹充能机制当前主要与弹珠包研磨后的“保留旧子弹 / 使用新研磨子弹”替换阶段相关。

打开新包时，工作台会用当前可沿用的旧弹配方建立快照。新珠落定后，玩家在同一弹仓容量内选择新旧配方。首包没有旧弹时可以直接装填。比较页同时列出两批供选的配方，战斗只消耗最终装入的那一匣。[工作台的配方来源](../src/workshop_flow.js) · [成品比较与装填](../src/ui/workshop_hud.js)

### 1.2 技能充能（Skill Charge）

技能充能是战斗阶段持续进行的 SP 获取过程，旨在奖励玩家的高频击中和击杀。它取代旧版“充能符文”奖励，充能满条后不再抽取或入库符文，而是直接尝试发放 1 个技能点（SP）。

**充能规则：**
- **基础充能：** 每次子弹击中敌人提供 3% 的充能值，如果造成击杀则提供 10% 的充能值，配置位于 `CONFIG.gameplay.skillChargeHitGain` 与 `skillChargeKillGain`。
- **概率翻倍：** 每次击中都有概率触发充能翻倍。具体概率为：1% 概率获得 8 倍充能，4% 概率获得 4 倍充能，13% 概率获得 2 倍充能，剩余 82% 为基础 1 倍充能。
- **实际条 / 临时条：** 每次获得的充能会按 `skillChargeRetainRatio` 拆分；默认 35% 进入实际条并永久保留，剩余 65% 进入临时条。
- **临时衰减：** 临时条在战斗中会以 `skillChargeDecayRate`（默认每帧 0.003）的速度衰减。实际条不衰减。
- **视觉表达：** UI 只显示一根连续充能槽；实际值表现为稳定底纹，临时值表现为槽内右侧会回落的半透明不稳定区域。

**SP 发放：**
当“实际条 + 临时条”的总值达到 100%（1.0）时，系统立刻尝试发放 1 个 SP，并消耗 1 条充能。若 SP 已达 `maxSkillPoints` 上限，则满条充能会以实际条形式保留，等玩家消耗 SP 后再尝试转换。

## 2. 普通局的遗物线索和保底

为了保证玩家的游戏体验，防止长时间“脸黑”无法获得关键道具，游戏引入了严格的保底机制（Pity System）。该机制在 `config.js` 的 `dropPity` 配置中定义，并在 `game_system.js` 的 `sys_determineEnemyReward` 函数中执行。

### 2.1 基础掉落概率

在没有保底干预的情况下，敌人掉落奖励的基础概率如下：
- **基础掉落率：** 4%（`enemyDropBaseChance`）
- **回合加成：** 每回合加 0.4 个百分点，最多计 20 回合，共 8 个百分点。
- **词缀加成：** 每个词缀加 3 个百分点。
- **最大掉落率上限：** 24%

随机检定通过后再抽遗物线索。基础概率 12%，每个词缀加 12 个百分点，最大生命至少 120 再加 8 个百分点，上限 45%。落空时该敌人不携带线索。旧精华的读取与处理见第 4.3 节。[生成时的奖励判定](../src/game_system.js)

### 2.2 保底阈值与强制掉落

普通局按每行的代表敌人记录未出遗物的次数。新局和正常重抽阈值取 2、3、4 行之一。达到阈值后，还要结合最近三回合平均伤害、当前敌人和预计增援的总生命判断玩家是否需要补给。符合条件时才强制标记遗物。兼容存档保留精华计数；现行判定给普通敌人生成遗物线索或空结果。[重置、判定与计数](../src/game_system.js)

### 2.3 动态概率修正与限制

除了硬性保底，系统还会根据当前战局动态调整掉落概率：
- **战力碾压限制：** 当玩家的预期伤害超过敌人血量的 2.0 倍（`powerCrushThreshold`）时，系统判定为“战力碾压”。此时将禁用保底机制，且保底计数器暂停累加，防止玩家在低难度下过度刷取资源。
- **场上奖励密度控制：** 为了防止场上堆积过多未拾取的奖励，当场上带有奖励的敌人超过 3 个（`fieldRewardLimit`）时，掉落概率开始衰减（每次乘以 0.4）。当达到 5 个（`fieldRewardHardCap`）时，强制将掉落概率归零，并暂停保底累加。
- **紧急救援机制：** 当玩家的生存压力超过 0.7（`emergencyReliefThreshold`）时，系统会触发紧急救援，提前送出奖励以帮助玩家度过难关。触发后有 3 回合的冷却时间。

## 3. 智能掉落算法（Smart Drop System）

《Echo Alchemist V2》的符文掉落并非完全随机，而是采用了一套基于玩家当前流派（Build）的智能掉落算法，定义在 `loot_system.js` 中。

该算法分为三个核心层次：

### 3.1 玩家套路成分识别

系统会记录玩家最近 5 个回合（`HISTORY_WINDOW`）的伤害数据。通过分析这些数据，系统提取出各属性（如火焰、冰霜、闪电、弹射等）造成的总伤害量，并将其转化为一个百分比向量（`buildVector`）。这代表了玩家当前主打的流派成分。

### 3.2 同属性构筑加权

全局属性克制关系表已移除。智能掉落不再把玩家属性映射到敌人词缀标签，而是直接使用玩家近期伤害构成向量（`buildVector`）提升同属性符文权重。

例如，近期火焰伤害占比越高，火焰符文在候选池中的额外权重越高；激光、剧毒、超载、回响等属性同理。Boss 仍可通过显式 `themeWeights` 注入主题符文权重，但这属于 Boss 独立配置，不再依赖通用克制表。

### 3.3 符文关联与加权抽取

每个符文在数据库（`RUNE_DB`）中都有一个基础掉落权重（`baseDropWeight`）和一组亲和标签（`affinity_tags`）。
系统遍历所有符文，计算其最终权重：
**最终权重 = 基础掉落权重 + (同属性伤害占比 × 智能掉落乘数 3.0) + Boss 主题额外权重**

### 3.1 符文奖励敌人覆写（2026-06-23）

- `runeBearer` 敌人死亡时必定掉落 1 个通用智能符文，同时生成时和每个敌方回合开始拥有一个随机临时词条。
- `adaptiveRune` 敌人会记录最近承受的有效属性伤害或属性效果，死亡时通过 `forcedElement` 掉落该属性家族符文；没有记录时回退普通智能掉落。
- `loot_calcRuneDrop(game, overrideOptions)` 支持 `forcedElement` / `allowedElements` 候选池过滤，Boss 原有 `forcedLevel` / `themeWeights` 行为保持不变。

最后，系统使用加权随机算法（Weighted Random Choice）从候选池中抽取一个符文。这种机制确保玩家更容易获得与当前流派相契合的符文，从而提升构筑（Build）的连贯性。

## 3.4 符文法术与药剂炼成收口（2026-06-26）

符文组合与药剂炼成的当前权威规范见 [`docs/rune_potion_spell_contract.md`](rune_potion_spell_contract.md)。后续涉及 `RUNEWORD_DB` 法术化、`POTION_SPELL_DB`、药剂炼成顺序、法阵形态、嵌套合法性、防御塔构筑或坠击/扫射激光形态时，必须以该文档为准。

符文组合决定法术内容，法阵决定形态和嵌套方式。当前可玩的炼金台用按钮选择法阵。投入的符文立即消耗，玩家可以封装稳定结构，或继续加入下一层符文。封装前展示结构是否稳定，封装后才揭示成品。轨迹绘制是设计稿里的交互形态。[当前炼金台的形态选择](../src/ui/rune_launcher.js)
## 4. 子弹替换机制（Ammo Replace）

普通局使用新包并完成研磨后，如果有可保留的旧弹，装填会进入比较页。没有新材料时可以继续使用原配方。历史存档另有精华奖励处理流程。

首包结算或后续换装选好成品后，可以把两发合为一发。主弹完整保留，副弹把最强的一种火、冰、雷或毒转入主弹，取一半向上取整，最多两层。无上述属性时改取一半基础伤害，最多三点。可试射确认前后的弹匣。确认后少占一槽，每回合相应少一次出手。成品可替换，每颗只合成一次。[装填与续局规则](../.cursor/rules/ammo_fusion.md)

### 4.1 旧精华存档如何准备可选弹药

当玩家在回合开始时触发了“混沌精华”或“纯净精华”奖励，系统会进入命运抉择阶段。此时，如果玩家在上一回合的研磨阶段已经收集并编译了弹珠配方（`marbleQueue`），系统会执行以下操作：
1. 将这些配方转化为**充能子弹（Charged Ammo）**。
2. 重置这些子弹的多重施法（`multicast`）和最终连击数（`finalHits`）。
3. 将它们保存在临时队列 `_chargedAmmoQueue` 中。

### 4.2 替换阶段（Replace Ammo Phase）

在玩家完成命运抉择并结束本回合的研磨阶段后，如果 `_chargedAmmoQueue` 中存在充能子弹，系统将不会直接进入战斗，而是触发**子弹替换阶段（`sys_initReplaceAmmoPhase`）**。

在该阶段，界面会展示两组卡片：
- **左侧（New Grind）：** 本回合新研磨生成的子弹配方（`ammoQueue`）。
- **右侧（Charged）：** 上回合保留下来的充能子弹（`_chargedAmmoQueue`）。

**选择规则：**
- 系统默认选中右侧的充能子弹。
- 玩家可以自由点击卡片进行切换，但最多只能选择与最大子弹数（通常为 3）相等的卡片数量。
- 玩家也可以选择直接点击“跳过”按钮（`sys_skipReplaceAmmo`），此时系统会丢弃充能子弹，完全使用本回合新研磨的子弹进入战斗。

### 4.3 纯净精华的特殊分支：跳过研磨（Skip Grind）

纯净精华（Pure Essence）与混沌精华（Chaos Essence）在命运抉择阶段有一个核心区别：**纯净精华允许玩家直接跳过研磨阶段**。

当玩家在纯净精华界面点击“跳过研磨”按钮（`sys_skipGrindGetRune`）时：
1. **获取补偿符文：** 系统会根据当前回合数（Round 1-5 给 Lv1，6-15 给 Lv2，16+ 给 Lv3）随机生成一个符文直接放入背包。
2. **弹药来源准备：** 由于跳过了研磨，本回合没有新研磨子弹。系统会**优先使用上回合保留的充能子弹（`_chargedAmmoQueue`）**；若 `_chargedAmmoQueue` 为空，则把当前 `marbleQueue` 编译进 `_chargedAmmoQueue`。
3. **进入「单个子弹替换」阶段：** 当存在可保留的充能子弹时，系统会进入子弹替换阶段（`sys_initReplaceAmmoPhase`），界面只展示右侧充能子弹，让玩家自主决定保留哪几枚后再进入战斗。若没有任何可用充能子弹，系统会回到标准弹珠选择，避免空弹药进入战斗造成死循环。
4. **跳过按钮屏蔽：** 此场景下没有新研磨子弹可回退，替换界面会自动隐藏「跳过」按钮，避免玩家误把 `ammoQueue` 清空导致死循环。
5. **选择数量上限：** 替换阶段要求选择 `min(子弹上限, 当前可选卡片数)` 枚子弹；因此纯净精华跳过研磨后即使只有 1-2 枚充能子弹，也可以正常确认进入战斗。

### 4.4 确认与状态流转

当玩家在替换界面确认选择后（`sys_confirmReplaceAmmo`），系统会将选中的卡片合并为最终的 `ammoQueue`，并清空临时队列 `_chargedAmmoQueue` 和替换上下文 `replaceAmmoContext`。随后，游戏正式进入战斗阶段。

这一机制赋予了玩家在弹珠包研磨后“保留上回合强力子弹”的策略选择权；历史精华分支仅作兼容，不再作为主循环奖励来源。
## 2026-06-21 Marble Rune Slot Update

- Ordinary runs start with one mixed three-marble pack. Bought packs join the FIFO queue for an optional workshop visit once the player has a magazine. Free regrinding temporarily changes one traceable slot and does not create or consume a pack.
- Each `MarbleDefinition` can hold up to 3 fused rune slots through `runeSlots`.
- Fusing a rune in the marble selection preview consumes the rune immediately and adds temporary recipe stats through `source: 'rune_slot'`.
- Gathering settlement must not persist `source: 'rune_slot'` entries inside `marble.collected`; the durable source of truth is the marble's `runeSlots` array.
## 2026-06-21 Charge Batch Gathering

- A round charge launches up to 3 selected marbles at once. Each marble keeps an independent gathering session and becomes one ammo recipe when the board settles.
- The final bullet list is produced only after all marbles, split clones, energy orbs, and roulette callbacks have completed.
- Peg trigger cooldown is per ball: repeated contact with the same peg does not add energy or attributes until that ball hits a different peg.
- Rune slots remain durable marble equipment. Their `source: 'rune_slot'` stats are injected into the session for compilation and are not copied into persistent `marble.collected`.

### 普通局借磨

商店购买后保存实际包里的三颗原料及购买次序。已有旧弹时，可在首发前进入研磨台选择现成的包或单槽借磨；玩家也可继续战斗。普通局 R4 至 R8 距上次实际加工三轮时可借磨一次，R9 起间隔六轮。只能持有一次已成熟机会。同轮只实投一批，实投包时已持有的机会继续保留，购买和存包本身不重置间隔。

借磨从原料本色和绑定符文重新开始。选择新成品后，该槽按真实碰钉结果更新，之后每回合都使用这份配方，直到玩家再次换装。留旧也会用掉本次机会。付费三珠可以逐槽选新或保留原弹。已换掉的旧弹退出后续装填。已领取的清场留弹可以随保留的旧槽打完本轮。原料身份缺失或已经组成内芯的旧弹可以继续使用。
