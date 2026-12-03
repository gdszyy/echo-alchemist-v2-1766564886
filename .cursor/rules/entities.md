# 实体系统规范 (entities.md)

## 敌人本体生命

像素敌人根据 `hp/maxHp` 在本体材质中显出损伤与治疗。每种轮廓各有受损顺序，尊重透明区、护盾层和实际占格。精确数值在敌情详情读取同一份生命；图鉴和试炼沿用各自实体的绘制入口。[本体和战场取证](../../docs/design/diegetic-combat-ui/vitality/)

本文档是 Echo Alchemist V2 项目中实体系统（`entities.js` 及相关拆分文件）的开发规范。

## 1. 模块职责
实体系统负责游戏中所有"会动的东西"的定义和更新，包括：
*   **核心实体**：弹珠（MarbleDefinition）、敌人（Enemy）、玩家（Player）、特殊槽位（SpecialSlot）、命运轮盘（FortuneWheel）、钉子（Peg）等。
*   **战斗实体**：子弹（Projectile）、飞剑系统（SwordQi, SlashAnim, SonSword）、分身孢子（CloneSpore）。
*   **视觉特效**：粒子（Particle）、光束（LaserBeam）、冲击波（Shockwave）等。
*   **掉落物**：符文掉落（RuneLoot）。

## 防御命中、显示和连续碰撞

`Enemy.takeDamage` 决定盾层、承伤、蓄能与生命，再把来源、吸收量和是否破裂记入各材质的 `_defenseImpactFx`。实体与像素渲染共用 `src/data/defense_contact_timing.js` 的七项持续时长。无来源的扩盾沿用自身较短的脉冲。蓄能甲抵掉部分超额伤害时也会产生完整的命中反馈。

同一弹体再次贴住同一敌人的判定在 `Projectile.hitCooldowns`。两颗弹可在同一段盾光内各自扣层，两次独立的无来源伤害也能连续结算。普通盾的 `shieldHitTimer` 同时控制飘字频率。修改膜的时长时，分别验证弹体接触、层数和逐刻显示。[实弹与计时回归](../../tests/validate_approved_shield_contacts.mjs)

## 2. 架构拆分状态

随着 Task 2.1 和 Task 2.2 的完成，巨型的 `entities.js` 已完成主要拆分：

| 文件 | 职责 | 主要内容 |
|------|------|----------|
| `src/entities.js` | 入口聚合文件（约 3245 行） | 保留 DropBall、SwordQi、SlashAnim、SonSword、CloneSpore、Player、RuneLoot 等；通过 import/export 聚合所有拆分模块 |
| `src/entities/enemy.js` | 敌人实体（约 1322 行） | Enemy 类（含所有词缀逻辑、AI 行为、温度系统、视觉渲染） |
| `src/entities/projectile.js` | 子弹实体（约 737 行） | Projectile 类（含碰撞检测、伤害计算、视觉效果） |
| `src/utils/math_utils.js` | 纯数学工具函数 | Vec2、lerp、lerpColor、rotateTowards 等 |
| `src/effects/particles.js` | 纯视觉特效类 | Particle、SlashEffect、FireWave、LaserBeam 等 |

**拆分进度统计：**
- Task 2.1 前：entities.js 约 5249 行
- Task 2.1 后：entities.js 约 5249 行（提取了 math_utils.js 和 particles.js）
- Task 2.2 后：entities.js 约 3245 行（提取了 enemy.js 和 projectile.js，减少约 2004 行）

## 3. 音频注入机制

由于 `enemy.js` 和 `projectile.js` 是独立模块，它们各自维护独立的音频代理：

- `entities/enemy.js` 导出 `setEnemyAudioProvider(provider)` 函数
- `entities/projectile.js` 导出 `setProjectileAudioProvider(provider)` 函数
- `entities.js` 的 `setAudioProvider(provider)` 会同时调用上述两个函数，确保音频注入传播到所有子模块
- `core.js` 只需调用 `setAudioProvider`，无需感知子模块的存在

## 4. 温度系统与冰冻衰减机制 (Temperature & Freeze Decay)
*   **核心属性**：`temp` (当前温度), `frozenCount` (累计冰冻次数), `isFrozenCurrentTurn` (当前回合是否被冰冻)。
*   **降温衰减 (Freeze Decay)**：每次敌人被冰冻时（`temp <= -100` 或概率触发），`frozenCount` 会增加 1（逻辑在 `game_phase.js` 第 424 行）。后续该敌人受到的所有降温效果（`amount < 0`）都会乘以 `0.9 ^ frozenCount` 的衰减系数。即：被冰冻 1 次后降温效果为 90%，2 次为 81%，依此类推。
*   **统一入口**：所有温度修改必须通过 `applyTemp(amount)` 方法，衰减逻辑已在该方法内集中处理（`entities/enemy.js` 第 1698 行）。
*   **实现状态**：✅ 已完整实现（Task B1 确认，2026-04-11）。

## 4.1 命运时刻 / 纯净精华相关实体契约
*   **标准数据链路不可绕开**：`MarbleDefinition` 的标准可持久属性输入口是 `collected`。纯净精华在确认注入时，必须把合法符文结果写回 `marble.collected`，而不是只停留在 UI 临时状态中。
*   **合法性来源**：允许注入的属性必须来自该弹珠原生 `type` 或现有 `collected` 中已经出现过、且同时存在于 `RUNE_DB` 的属性；不允许通过纯净精华凭空制造新属性。
*   **同化倍率规则**：普通钉子同化概率以 `CONFIG.gameplay.assimilationChance[ballType]` 为基础；若 `assimilationBoostRounds[ballType] > 0` 或 `doubleAssimilationBoostRounds[ballType] > 0`，则统一乘以 `CONFIG.gameplay.assimilationDoubleMultiplier`。禁止继续在实体层散落匿名加值常数。

## 5. 参数调整记录

| 日期 | 文件 | 修改内容 |
|------|------|----------|
| 2026-06-26 | `src/entities/enemy.js`, `src/config.js`, `src/systems.js`, `tests/validate_enemy_spawn_runtime.mjs` | **Chimera 左冷右热双吞噬与流彩转盾（以本条为准）**：`moveInterval=4`；每个奇美拉回合先吞噬最多 2 个目标，左侧倾向低温、右侧倾向高温；吞噬结算后生成 2-3 个热核养料，左侧固定低温、右侧固定高温且不携带 `berserk`；热核/冰核按温度绝对值一比一累计，任意冷热抵消时按抵消层数 100% 生成 `radiantAegis` 流彩护盾，`berserked` 只让最终护盾量翻倍，不再翻倍核心层数。 |
| 2026-06-26 | `src/entities/enemy.js`, `src/combat_system.js`, `src/game_phase.js`, `src/config.js` | **Chimera 热核养料与 Boss 移动冷却修正**：Chimera 本体和 `chaos_feed` 热核养料不再携带 `berserk` 词条；热核养料由正常动作结算后的 `_chimeraSummonFeedersForTurn()` 每个奇美拉回合生成 2-3 个，左侧低温、右侧高温，回合入口 `_tickChimeraMawField(game, { summon: false })` 只维护旧冷却；Chimera 狂暴阶段停用旧升温/受击爆炸注入；所有 Boss 狂暴阶段继续尊重 `_moveCooldown`，底部提示改为仅在本回合移动时显示 `狂暴移动`。 |
| 2026-06-25 | `src/entities/enemy.js`, `.cursor/rules/performance.md`, `tests/validate_enemy_spawn_runtime.mjs`, `tests/validate_phase_contracts.mjs` | **流彩扩盾授盾反馈拆分**：`radiantAegis` 满层向周围目标追加 `shield` 层时，目标不再播放 `radiantAegis` 挡伤反馈，而是记录来源方向并绘制短生命周期“流彩缝入普通护盾”的同化授盾效果；源头仍播放流彩脉冲，目标仍显示标准护盾膜和 HUD 层数。性能自适应影响评估：high/medium 只新增一次短线性渐变与 `_sb()` 门控发光，low 降级为平面线条；不新增粒子、持久对象或 `CONFIG.performance` 字段。 |
| 2026-06-25 | `src/entities/enemy.js`, `src/bitmap_icons.js`, `src/systems.js`, `src/data/enemy_visual_assets.js`, `assets/ui/icons/enemy_affixes/*`, `.cursor/rules/performance.md` | **Enemy action telegraph and affix UI icon pass**: action intent preview now uses cached enemy affix bitmaps, a compact instrument panel, countdown ring, threat ticks, and enemy pointer instead of a cheap text badge. Missing affix UI icons were generated as transparent PNGs for `berserk`, `haste`, `healer`, `clone`, `jump`, `lowDamageImmune`, `deflectShell`, `armorSpore`, `siegeBreaker`, and `overloadReactor`, then registered for TruthBook, TrainingGround chips, and enemy info cards. Performance impact: high/medium keep one gated `shadowBlur`; low disables glow while retaining bitmap, label, ring, and ticks. No particles, persistent render objects, gradients, blend modes, or new `CONFIG.performance` fields were added. |
| 2026-06-24 | `src/combat_system.js`, `src/combat/combat.md`, `tests/validate_phase_contracts.mjs` | **防御层挡弹统一禁用普通命中特效**：`combat_damageEnemy()` 的普通弹丸打击粒子现在同时要求 `hpDamage > 0` 且本次 `damageResult` 没有 `defenseBlocked` / `blockedDamage` / `blockedBy`。因此普通护盾、相位护盾、偏折屏障、流彩护盾、蓄能甲、活体护甲和低伤免疫只要挡过这一发，就只显示对应防御短标签和方向化防御反馈，不再叠加普通子弹打击粒子；若没有防御层参与且实际扣血，普通命中特效照常播放。性能影响：减少被防御层挡住时的粒子创建，不新增渲染对象、粒子类型或预算字段。 |
| 2026-06-24 | `src/entities/enemy.js`, `src/config.js`, `src/game_system.js`, `src/systems.js`, `tests/validate_enemy_spawn_runtime.mjs` | **Devourer / Chimera 吞噬机制互换 + Glacies 霜缝提示增强（Chimera 细节已由 2026-06-26 校准覆盖）**：Devourer 接管胃域拉拽、`maw_thrall` 召唤与范围吞噬，吞噬胃域内非 Boss 敌人并转化为护盾，狂暴后全屏候选；Chimera 当前规则以 2026-06-26 记录为准：热核养料无 `berserk`，温度一比一转热核/冰核，冷热抵消转流彩护盾。Glacies 霜缝目标状态短标显示减伤比例，并绘制冰框、斜向缝线和减伤字样。性能自适应影响评估：新视觉均复用既有描边、floating text、shockwave、mist/spark/shard 预算；`shadowBlur` 仍由 `_sb()` 和 low 档门控，不新增持续粒子池或 `CONFIG.performance` 字段。 |
| 2026-06-24 | `src/entities/enemy.js`, `src/combat/combat.md`, `tests/validate_enemy_spawn_runtime.mjs`, `tests/validate_phase_contracts.mjs` | **活体护甲挡伤补齐**：`livingArmor` 现在会先代承普通物理弹丸和弹射伤害，完全挡住时返回 `hpDamage=0`、`blockedBy='livingArmor'`，因此战斗层不会播放普通子弹打击粒子；穿透伤害仍保持护甲和本体双层命中，元素/DoT 类伤害不伪装成活甲吸收。活甲受击 VFX 保留方向化弧形能量幕，但叠加黄绿生物甲脉络、甲结和同方向分叉裂纹，区别于普通能量盾。性能自适应影响评估：只增加短生命周期 Canvas 曲线和少量椭圆节点，`low` 档减少线/节点数量，不新增粒子、持久对象或 `CONFIG.performance` 字段。 |
| 2026-06-24 | `src/entities/enemy.js`, `src/combat_system.js`, `src/combat/damage_calc.js`, `src/combat/combat.md`, `tests/validate_phase_contracts.mjs` | **护盾受击挡伤结果统一**：`Enemy.takeDamage()` 统一返回 `hpDamage`、`blockedDamage`、`blockedBy`、`defenseBlocked` 和 `killed`，覆盖偏折屏障、普通护盾/相位护盾、流彩护盾、蓄能甲、活体护甲和低伤免疫；战斗浮字、普通命中粒子与二段伤害统计改为读取实际 HP 伤害，完全挡住时仍显示对应护盾短标签和方向化护盾反馈，但不播放普通子弹打击粒子；吞噬/处决类旧调用点改为读取 `damageResult.killed`。性能影响：不新增渲染对象、粒子、混合模式或预算字段，仅复用既有防御受击反馈。 |
| 2026-06-24 | `src/entities/enemy.js`, `docs/design/enemy_affix_visual_iteration_plan.md`, `.cursor/rules/performance.md`, `tests/validate_phase_contracts.mjs` | **护盾挡伤方向化反馈**：防御层受击不再统一画全身脉冲，`Enemy.takeDamage()` 会通过 `_defenseImpactFx` 记录瞬时命中来源；带 `source.pos` / `source.vel` 的子弹或激光走入射侧挡击，无方向属性/补盾/扩盾走正面护面。`shield`、`phaseShield`、`deflectionWard`、`radiantAegis`、`energyArmor`、`livingArmor`、`lowDamageImmune` 分别使用蓝白弧幕、紫色错相波前、偏折弧幕、流彩波前、金色压缩波、黄绿活甲波纹和硬壳压痕，保留“能量抵挡/硬壳挡伤”读感并避免所有护盾读成同一种轻微波纹；`livingArmor` 破裂时额外绘制同方向黄绿裂线。本轮加厚弧幕尺寸、增强波前/入射线，并在 high/medium 叠加沿命中方向推进的线性渐变。性能自适应影响评估：短生命周期 Canvas 弧线/描边为主体；`shadowBlur` 与新增 `createLinearGradient` 均由 low 档门控关闭，不新增粒子、持久对象或 `CONFIG.performance` 字段。 |
| 2026-06-24 | `src/entities/enemy.js`, `tests/validate_boss_sprite_assets.mjs`, `docs/boss_sprite_redraw_asset_contract.md` | **Boss Sprite 物理轮廓外伸**：Boss 本体 Sprite 从“身体 clip 内绘制 + polygon 反向补边 / arc 单独补绘”改为身体 clip 恢复后完整绘制一次透明 PNG，让 384×256 本体自然戳出物理轮廓。破绽 Overlay、程序化 Boss 动效、6+ 词条流光边框与 HUD 在同一 Boss 本地变换下继续叠加；禁止用背景垫图补边，避免本体与动效割裂。性能自适应影响评估：每个 Boss 每帧仍最多 1 次缓存 `drawImage`，不新增粒子、渐变、混合预算或 `CONFIG.performance` 字段；`high`/`medium`/`low` 仅继承既有 Boss 动效降级。 |
| 2026-06-23 | `src/entities/enemy.js`, `docs/design/enemy_affix_visual_iteration_plan.md` | **遗物奖励金属材质框替换**：Layer 6.8 的 `rewardType='relic'` 视觉从悬浮皇冠、中心晶核和简单光晕/双描边，替换为 `_drawRelicMaterialFrame()` 绘制的实体金属内边框：暗金厚底、亮金细边、内侧高光线、四角 L 形角标、铆钉以及上下/侧边小凸起均嵌入敌人轮廓内侧，不再外扩成外边框。`low` 档仍保留同一材质轮廓，仅关闭 shadowBlur 和屏幕高光；不改变奖励逻辑、碰撞、敌人尺寸或掉落判定。性能自适应影响评估：high/medium 只增加少量固定描边和局部渐变，shadowBlur 继续走 `_sb()` 门控；low 无模糊、无粒子、无新增 `CONFIG.performance` 字段。 |
| 2026-06-23 | `src/entities/enemy.js`, `tests/validate_enemy_spawn_runtime.mjs` | **Mikro / Devourer 入场随从机制参与**：`fissionLink` / `bossOwnerId='mikro'` 随从现在计入 Mikro 母体分裂减伤；Devourer 吞噬候选存在 `mawFeed` / `bossOwnerId='devourer'` 时优先吞噬该专属养料。运行期测试新增两组 Boss 入场画像与机制参与断言。性能影响：仅改变目标筛选和计数条件，无新增渲染、粒子或配置预算。 |
| 2026-06-23 | `src/entities/enemy.js`, `src/spawn_system.js`, `docs/boss_sprite_redraw_asset_contract.md`, `docs/boss_vulnerability_asset_contract.md` | **Boss 物理轮廓收口**：Mikro 从 arc 改为近圆/椭圆 12 点 polygon，Devourer 从带缺口 arc 改为不规则 8 点巨口胃囊 polygon，旧存档中的 Devourer arc 会在 `_ensureDevourerBodyCollisionShape()` 中归一化；Ouroboros 成为唯一环形 Boss，并保持完整闭合 arc，`gapAngle` 只作为六附体视觉锚点。Devourer 张口/吞噬状态不再修改物理缺口。性能影响：仅调整碰撞数据和现有 Canvas 演出注释，不新增粒子池、混合预算或 `CONFIG.performance` 字段。 |
| 2026-06-23 | `src/entities/enemy.js`, `tests/validate_phase_contracts.mjs` | **Boss 机制统一 tick 入口**：Enemy 新增 `_tickBossPhysicsForTurn()` 与 `_tickBossMechanicsForTurn(game)` 门面，`startTurnAction()` 只保留暴露回合跳过、Boss 物理状态机、冻结提前返回与 Boss 专属机制 tick 的固定顺序。Tesla / Glacies / Viridis / Chimera / Ouroboros 的回合 tick 不再直接散落在 `startTurnAction()` 中；后续新增 Boss 每回合机制应接入 `_tickBossMechanicsForTurn(game)`，并同步更新 `validate_phase_contracts.mjs` 静态契约。性能影响：纯结构门面抽取，无新增粒子、draw 变更或 `CONFIG.performance` 字段。 |
| 2026-06-23 | `src/entities/enemy.js`, `src/combat_system.js`, `src/game_system.js`, `src/config.js`, `src/systems.js` | **Ouroboros 六附体轮转**：Enemy 新增 `ouroborosOrbitStates`、`ouroborosOrbitDisruptions`、`_ouroborosOrbitInitialized`、`_ouroborosOrbitPulseTimer`、`_ouroborosOrbitDisruptTimer` 与一组 `_ouroboros*` 方法。`startTurnAction()` 中 `_tickOuroborosOrbit(game)` 每回合激活当前附体，附体会改写 Boss 当前词缀并触发护盾、治疗、召唤、位移、吞噬或加速机制；Boss 破绽满格时 `combat_updateBossVulnerabilityProgress()` 调用 `_interruptOuroborosAttachment()` 封印当前槽并跳到下一个可用附体。存档持久化六槽状态、打断次数和初始化标记；状态短标签显示 `附X` / `断N`。性能自适应影响评估：持续视觉固定为 6 个小节点与 1 个可选封印环，low 档关闭文字、发光和混合；召唤只复用普通敌人生成、floating text 与 shockwave 预算，不新增粒子池或 `CONFIG.performance` 字段。 |
| 2026-06-23 | `src/entities/enemy.js`, `tests/validate_enemy_spawn_runtime.mjs`, `tests/validate_phase_contracts.mjs` | **敌人针对词缀 Canvas fallback**：新增并调整 `_drawEnemyTargetingFallback()`，在正式美术资产缺席时为 `energyArmor`、`phaseShield`、`overloadReactor`、`lowDamageImmune`、`livingArmor`、`armorSpore`、`siegeBreaker`、`deflectShell` 绘制边框/外缘语义层；该层不再用中心大图标或暗底块遮挡敌人主体，而是使用边缘甲片、角标、贴边窄条、底部齿、空舱口和外缘旋转弧。`armorSpore` 分派时记录来源坐标与 `_armorSporeTrailTimer`，目标飞线落在边缘；`_drawArchetypeBody()` 新增 `carrier` 五格“冂”形空舱，保持第 5 格可视为空。性能自适应影响评估：fallback 仅使用线条、贴边矩形、小圆点和少量箭头，不新增粒子、`shadowBlur`、渐变、混合模式或预算字段；high/medium/low 均保留机制读法。 |
| 2026-06-22 | `src/entities/enemy.js`, `src/combat_system.js`, `src/game_system.js`, `src/config.js`, `src/systems.js` | **Viridis 孢子活甲网络**：Enemy 新增 `viridisSporeBloom`、`_viridisSporePulseTimer`、`_viridisSporeCorrodedTurns` 与一组 `_viridis*` 方法。Viridis 在 `startTurnAction()` 中通过 `_tickViridisSporeArmor(game)` 按孢子侍体和治疗行为累积资源，达到阈值后为自身/侍体补 `livingArmor`；非火毒破甲会通过 `_onLivingArmorBroken()` 反哺资源，`pyro` / `venom` 命中则由 `_viridisApplyCounterHit()` 蚀甲、削资源并施加腐蚀。存档持久化孢甲资源与腐蚀回合；状态短标签显示 `孢N` / `腐N`，Boss 与孢子侍体绘制低成本黄绿孢甲环。性能自适应影响评估：持续视觉最多 2-3 条描边环与 4-6 个静态孢点，low 档关闭 `screen` / 发光；施加和破甲反馈复用 floating text、spark 与 shockwave 预算，不新增粒子池或 `CONFIG.performance` 字段。 |
| 2026-06-22 | `src/entities/enemy.js`, `src/combat_system.js`, `src/game_phase.js`, `src/game_system.js`, `src/config.js`, `src/systems.js` | **Glacies 战斗场霜缝重做**：移除 Glacies 狂暴落地冻结 Peg 的运行路径，改为 `_tickGlaciesFrostSeams()` / `_glaciesPulseFrostSeamsOnLanding()` 在战斗场内缝合 Boss 专属 `frostStitch` 随从或周围 +2 格敌人。被缝目标获得 `frostSeamTurns`、短暂减伤、回血与初始护盾层；非 `cryo` / `pierce` 命中会被减伤，`pierce` 切断霜缝并提高本次伤害，`cryo` 切断霜缝并冻结 Glacies 下一次霜缝 tick。存档同步持久化霜缝剩余回合与跳过 tick 状态；状态短标签新增 `缝N`，Glacies 与被缝目标绘制低成本冰蓝缝线。性能自适应影响评估：霜缝视觉最多 5 条连接线和 3-4 条短缝线，`shadowBlur` 通过 `_sb()` 门控，low 档关闭混合和发光；机制反馈复用既有 floating text、`shard` 与 `shockwave` 预算，不新增持续粒子池或 `CONFIG.performance` 字段。 |
| 2026-06-22 | `src/entities/enemy.js`, `src/combat_system.js`, `src/game_phase.js`, `src/game_system.js`, `src/config.js` | **Tesla 导体网络 Boss 机制**：Enemy 新增 `teslaFieldPower`、`teslaFieldPowerMax`、`_teslaSummonCharge`、`_teslaGroundedTurns`、`_teslaChargedTurns` 与 `_teslaGrantedHaste`。Tesla 在正常行动前通过 `_tickTeslaNetwork(game)` 电击随机非 Boss 敌人并把其转为 `teslaConductor`，导体数量和充能状态提升本体场强；场强有上限和衰减，并通过 `_getBossActionCount()` 增加行动次数、通过 `_teslaSpawnConductors()` 在非重叠格子继续召唤导体。`combat_system.js` 中 lightning 命中导体会授予临时 `haste` 并反向供能，cryo 会泄场并清除导体临时 haste，bounce 会接地并降低后续网络收益。状态短标签新增 `电XX%` / `导N`，导体视觉层绘制紫白短电弧。性能自适应影响评估：新增 draw 层仅绘制 2-4 条短线，`shadowBlur` 通过 `_sb()` 门控；电击与召唤只复用既有 `spark`、`shockwave` 和 floating text 预算，未新增持续粒子池或 `CONFIG.performance` 字段。 |
| 2026-06-22 | `src/entities/enemy.js`, `src/combat_system.js`, `src/game_phase.js`, `src/game_system.js`, `src/spawn_system.js`, `src/config.js` | **Boss 机制基础字段 + Ignis 温压闭环**：Enemy 新增 `bossOwnerId`、`bossMinionRole`、`bossMechanicTags` 作为 Boss 入场专属敌人的归属契约，并随局内存档保存/恢复。Ignis 新增 `furnacePressure` / `furnacePressureThreshold`：100℃以上的正温结算不再造成燃烧 DoT，而是转为温压；温压达到阈值时通过 `_grantRadiantAegisPulse()` 触发一次流光彩护盾，允许被温压重新点亮已破裂的 Ignis 流光护盾；cryo 命中与负温结算会泄压。状态短标签新增 `压XX%`。性能自适应影响评估：本批新增的是状态字段、浮字和复用 `spawn_createShockwave()` 的短反馈，不新增持续粒子、渐变或预算字段；high/medium/low 均沿用现有 `shockwaveLimit` 与状态短标签轻量绘制。 |
| 2026-06-22 | `src/entities/enemy.js`, `src/combat_system.js`, `src/game_phase.js`, `src/game_system.js`, `src/spawn_system.js`, `src/config.js` | **Boss 破绽身体 Overlay 首版**：Boss 破绽易伤从命中次数切换为 `exposedTurns` 暴露回合，暴露时 Boss 在 `startTurnAction()` 前跳过物理状态机、预警、特殊行动、移动与 Ouroboros 轮转。`enemy.js` 新增 `_drawBossVulnerabilityOverlay()`，在 Boss 装饰层后绘制各 Boss 专属弱点部位、属性裂痕、破绽爆开环、暴露和恢复状态；`low` 档使用平面线条，high/medium 仅使用少量 `_sb()` 门控发光和 `screen` 混合。存档同步持久化 `_bossVulnerabilityVisualRatio`、`_bossVulnerabilityVisualAttrs`、`_bossVulnerabilityExposedTurns`、`_bossVulnerabilityExposedPart` 与 break/recover 计时。性能自适应影响评估：未新增粒子类型、渐变预算或持续对象；破绽满格只复用一次 `spawn_createShockwave()`，由既有预算保护。 |
| 2026-06-22 | `src/entities/enemy.js`, `src/data/boss_vulnerability_assets.js`, `docs/boss_vulnerability_asset_contract.md` | **Boss 破绽 PNG Overlay 接入契约**：`src/data/boss_vulnerability_assets.js` 固定 8 个 Boss、`vuln_0/25/50/75/break/exposed/recover` 状态、`384 × 256` 中心锚点尺寸与 Overlay/weak mask 路径解析；`Enemy._drawBossVulnerabilityOverlay()` 会先尝试 `_drawBossVulnerabilityAssetOverlay()` 绘制已缓存 PNG，资源缺失、未加载或失败时仍回落到 Canvas fallback。性能自适应影响评估：每个 Boss 每帧最多新增 1 次缓存 `drawImage`，不新增粒子、渐变、混合预算或持续对象；low 档缺资源时仍保留语义线稿。 |
| 2026-06-22 | `src/entities/enemy.js`, `src/render/sprite_renderer.js`, `src/data/boss_sprite_assets.js`, `docs/boss_sprite_redraw_asset_contract.md` | **Boss 本体重绘接入契约**：`src/data/boss_sprite_assets.js` 固定 8 个 Boss 本体 Sprite 路径与 legacy/redraw 帧规格；`SpriteRenderer` 新增 `getCurrentFrameDimensions()` / `getCurrentFrameAspect()`，让 Boss 绘制层能识别 `384 × 256` 横向帧。`_drawBossDecoration()` 与 arc Boss 额外绘制点在宽高比大于 `1.18` 时按 3×2 占格绘制，旧 `256 × 256` 方形资源继续按原逻辑显示。性能自适应影响评估：不增加 drawImage 次数，只改变目标矩形尺寸；图片或 JSON 失败时继续回退到 Canvas Boss 装饰。 |
| 2026-06-22 | `src/entities/enemy.js`, `src/spawn_system.js`, `src/wave_presets.js`, `src/data/enemy_v2_metadata.js`, `src/config.js` | **敌人针对词缀第二批收束：铸巢母架**：仅保留 `carrier` 五格“冂”形铸巢母架基底，3×2 编号中 1/2/3/4/6 为占格、第 5 格为空舱；每回合在第 5 格空舱生成 1 个 `haste+jump` 小型敌人，并继承母体一个额外词条；若空舱被占，先将占位敌人向下推出，若推不出去则跳过本次生成；新小怪生成当回合立即执行移动但不触发继承词条的主动行动。同步接入 V2 preset、随机大型基底池、存档字段、图鉴字典、Canvas fallback 轮廓和运行期测试。性能自适应影响评估：`carrier` 每回合最多生成 1 个普通敌人与 1 个 `spark`，复用现有粒子预算，未新增持续性粒子或额外渲染预算。 |
| 2026-06-22 | `src/entities/enemy.js`, `src/entities/projectile.js`, `src/game_phase.js`, `src/game_system.js`, `src/systems.js`, `src/config.js` | **敌人针对词缀首批落地**：新增 `livingArmor`、`armorSpore`、`siegeBreaker`、`deflectShell`、`energyArmor`、`phaseShield`、`overloadReactor`、`lowDamageImmune` 八个机制词缀。活体护甲/护甲孢子形成可再生代承层；撞城者让防线屏障按敌人占格数和词缀倍率受击；偏折壳让 1×1 敌人旋转反弹法线；蓄能甲把超阈值高伤转为临时护盾；相位护盾把初始/新增护盾翻倍并周期失效；过量反应炉按本回合累计受伤提升行动与移动；低伤免疫过滤小于最大生命 5% 的单次最终伤害。存档同步持久化蓄能甲、活体护甲、相位护盾与反应炉运行状态。性能自适应影响评估：本批主要为数值/状态机制；新增反馈仅包含少量 floating text、badge 与一枚 `spark` 孢子提示，复用现有粒子预算；high/medium/low 三档没有新增循环型 `shadowBlur`、`createRadialGradient` 或混合模式压力。 |
| 2026-06-22 | `src/entities/enemy.js`, `src/game_phase.js`, `src/game_system.js`, `src/config.js` | **超级精英词条：流彩护盾**：新增 `radiantAegis` 状态与回合结算。护盾未破时每回合生成可吸收伤害的流彩护盾值；Boss 版为最大生命 2%/回合、10% 上限，精英随机版减半为 1%/回合、5% 上限。当护盾已达到上限后再次结算，会给周围 1 格内所有敌人追加 1 层标准 `shield` 护盾。护盾被伤害打空后设置 `radiantAegisBroken`，本局该敌人不再自增长或扩散。存档同步持久化 `radiantAegis`、`radiantAegisMax`、`radiantAegisBroken`。性能自适应影响评估：high 档绘制三层流彩护环和节点，medium 档降为两层护环，low 档关闭 `screen` 混合与 `shadowBlur`、保留平面语义描边；破盾碎片和扩盾冲击波复用既有 `shardLimit` / `shockwaveLimit` 预算，未新增性能预算字段。 |
| 2026-06-22 | `src/entities/enemy.js`, `src/entities/projectile.js`, `src/game_system.js`, `src/game_phase.js` | **敌人针对与防线屏障改造**：`deflectionWard` 不再只是吸收穿透伤害数值，命中结果会返回 `blockedPierce`，由 `Projectile._handleCollision()` 阻断穿透弹道并进入反弹/销毁分支，形成“无法穿透”的敌人针对词条。`playerShield` 从越线抵消改为防线前能量屏障：敌人先在 `defeatLineY - height/2` 被拦停，下一次移动撞击才消耗按占格数计算的屏障层数；`siegeBreaker` 额外乘以防线伤害倍率；`input_checkDefeat()` 只做越线兜底夹回，不扣盾也不删除敌人。性能自适应影响评估：屏障撞击只生成 6 个 `spark` 粒子并复用 `spawn_createParticle` 的 `sparkLimit` / `maxParticles` 预算；high/medium/low 三档均受现有预算限制，low 档在全局 sparkLimit 下自然降载。 |
| 2026-06-22 | `src/entities/enemy.js`, `.cursor/rules/entities.md`, `docs/design/enemy_affix_visual_iteration_plan.md` | **敌人遗物金边与词条触发反馈首版落地**：奖励标记视觉入口收束为 `rewardType='relic'`，high/medium 继续使用金色 relic halo 与流光金边，low 档固定为古金双描边，不再按旧 `chaos_essence` / `pure_essence` 绘制奖励标记。`shield` 命中反馈从单一蓝色虚框扩展为护盾拦截、护盾破碎裂片、`deflectionWard` 青色偏折屏障拦截/破碎三类短计时特效；`jump` 真正越过阻挡时设置 `_jumpFxTimer`，在 `draw()` 中用主体抛物线抬升、轻微 squash/stretch 与地面椭圆影子模拟伪 3D 跳越，不改变碰撞或 `dropTargetY` 逻辑。性能自适应影响评估：high/medium 使用既有 `sb()` shadowBlur 门控和短生命周期描边；low 档通过 `sb()` 降级，未新增粒子或预算字段。 |
| 2026-06-22 | `src/entities/projectile.js`, `src/config.js`, `docs/relic_system_design.md` | **力场护盾墙体吞弹修复**：`energy_shield` 仍让左/右/顶/底墙体优先消耗已有 `bouncesLeft` 或 `piercesLeft`，但单次墙体接触最多只扣 1 层；同帧角落碰撞也不会连续扣多层。当耐久耗尽时不再调用 `Projectile.destroy()`，无反弹/穿透耐久的子弹会继续按普通墙体逻辑反弹，保留底部护盾墙收益，同时避免墙体表现成“吞子弹”。 |
| 2026-06-19 | `src/entities/enemy.js`, `src/config.js` | **敌人受击白化降噪**：命中瞬时闪白改为 `CONFIG.enemyRender.hitFlashDuration = 2` 与 `hitFlashMaxAlpha = 0.16` 驱动；持续存在的延迟扣血残影从“纯白铺满 delayedHp 整段高度”改为只绘制 `delayedHp - displayHp` 的损失区间，并使用 `delayedDamageTrailColor = '#fca5a5'`、`delayedDamageTrailAlpha = 0.18`、`delayedDamageTrailHold = 12`。这样保留扣血残影，但不再把当前血量/敌人主体背景持续刷白，避免削弱浮动扣血数字和血条变化的可读性。性能自适应影响评估：仅降低既有 `fillRect` 覆盖层面积、透明度和持续时间，未新增 `shadowBlur`、`createRadialGradient`、`screen/lighter` 混合或粒子；high/medium/low 三档开销均小幅下降，不需要新增 `CONFIG.performance` 预算字段。 |
| 2026-04-26 | `src/entities/enemy.js` | **敌人血条透明化（Transparent Enemy Health Bar）**：随着 `bg_main_canvas.png` / `#game-container` 径向渐变背景接入战斗阶段，敌人方块原先三处不透明填充会形成「黑色色块」遮挡背景。三处调整：(1) Layer 1 容器底色由实色 `#0f172a` 改为 `rgba(15, 23, 42, 0.38)`（line 1359~1362），让背景透出；(2) Layer 2 「空槽底色」三档 alpha 同步降低（普通 `0.65→0.32` / 精英 `0.7→0.36` / Boss `0.75→0.40`），保留类型色调但显著弱化遮挡（line 1403~1410）；(3) Layer 2 HP 真实彩色条改用 `ctx.globalAlpha = 0.82` 包裹 fill，再复位为 1.0，使温度变色后的 `lerpColor` 输出仍可继承半透明效果（line 1443~1448）。轮廓识别由原有 `shadowBlur` 描边（Layer 1 stroke）和液面顶部亮边继续承担，对比度无明显损失。**性能自适应影响评估**：仅修改既有 `fillStyle` 的 alpha 通道，未新增 shadowBlur/createRadialGradient/lighter 混合，three fill 操作的 GPU 开销基本不变，high/medium/low 三档表现一致。 |
| 2026-04-18 | `src/entities/enemy.js`, `src/game_system.js`, `src/config.js` | **奖励标记敌人专属光晕（Pending Reward Halo）**：为 PI-006 round-start 延迟奖励流程中登记的非 Boss 敌人添加战斗阶段可识别的视觉标识。**game_system.js** 的 `sys_tryQueueEnemyRoundReward()` 在登记 `pendingRoundStartRewards` 队列时，同步为敌人打上 `enemy._pendingRewardType = 'relic' | 'chaos_essence' | 'pure_essence'` 标记。**enemy.js** 在 Layer 6.8（Layer 6 之后、Layer 7 之前）新增三种奖励类型的专属光晕：(1) relic = 金色脉冲光晕（shadowBlur 最大 22px，周期 1600ms）+ 宝箱图标（🎁）浮动（幅度 5px，周期 1800ms）；(2) chaos_essence = 混沌紫/红渐变光晕（内圈 #a855f7 + 外圈 #ef4444，周期 1200ms）+ 旋转符文粒子（high 档 4 个）；(3) pure_essence = 纯白/蓝白晶化光晕（内圈白色 lighter 叠加 + 外圈蓝白，周期 2000ms）+ 菱形晶体旋转（high 档 5 个）。**config.js** 的 `CONFIG.enemyRender` 新增 22 个奖励光晕参数（分 relic/chaos/pure 三组）；`CONFIG.performance` 三档各新增 `rewardHaloEnabled`、`rewardRuneCount`、`rewardCrystalCount` 门控字段（high: 完整效果，medium: 减少旋转装饰，low: 关闭所有光晕）。所有新增特效均仅在 `actionPhase === 'idle'` 且 `_pendingRewardType` 不为空时生效，不影响战斗行为。代码已添加 `// @perf-impact` 标记。 |
| 2026-04-18 | `src/entities.js`, `src/config.js`, `src/ui_system.js`, `src/game_phase.js`, `src/game_system.js`, `src/core.js` | **命运时刻实体链路回补**：纯净精华确认时必须把合法注入结果写回 `MarbleDefinition.collected`，后续发射阶段继续消费标准 collected 链路；同化涌潮改为由 `CONFIG.gameplay.assimilationDoubleMultiplier` 与 `doubleAssimilationBoostRounds` 驱动，实体同化判定不再依赖 `+0.195` 魔法常数。 |
| 2026-04-17 | `src/entities/enemy.js`, `src/config.js` | **降低护盾亮度（Shield Brightness Reduction）**：护盾词缀特效整体过亮，`lighter` 混合模式叠加导致下层敌人主体细节被遮盖。三处调整：(1) `config.js` 的 `affixCoreOverglowAlpha` 从 `0.2` 降至 `0.12`，减少护盾核心 `lighter` 模式白色过曝强度；(2) `config.js` 的 `eliteShieldNodeAlpha` 从 `0.7` 降至 `0.45`，减少精英/Boss 护盾六边形交点节点高光透明度；(3) `enemy.js` Layer 3.5 shield 格纹绘制中，`shieldPulse` 基础值从 `0.35` 降至 `0.22`（幅度 `±0.15` 不变），使格纹透明度范围从 `0.20~0.50` 降至 `0.07~0.37`，防止格纹过亮遮盖敌人主体细节。 |
| 2026-04-17 | `src/entities/enemy.js`, `src/config.js`, `.cursor/rules/entities.md`, `docs/enemy_design_refactor.md` | **精英紫色/Boss红色设计重构（Elite & Boss Visual Refactor）**：全面提升精英和 Boss 的视觉质感，并实现词缀阶梯式渲染。**精英（Elite）晶化变异（Layer 3.9 `_drawEliteDecoration`）**：新增三个层次的精英专属装饰——E1 晶化切面（不规则多边形几何切面，模拟紫水晶折射，screen 模式）、E2 虚空晶核（缓慢旋转的菱形晶体，带金色描边，呼吸强度联动）、E3 晶核过曝叠加（lighter 模式径向渐变，展现能量溢出）、E4 流光金边（高光点沿边框周长循环流动，lighter 模式）。**Boss 深渊熔炉（Layer 6 新增 3 段）**：深渊黑晕（Abyssal Aura，紧贴身体轮廓的深红近黑 shadowBlur，制造吸光压迫感）、熔岩脉络（Magma Veins，3 条动态弧形红橙纹路，screen 模式呼吸）、狂暴闪烁（Berserk Flicker，狂暴后高频 sin 震荡式白核闪烁，lighter 模式）。**词缀阶梯式渲染（Affix Escalation）**：在 Layer 3.5 的 4 个词缀中分别添加 elite/boss 分支——shield 精英增强：六边形交点节点高光（紫蓝色），Boss 层加实体化装甲片；regen 精英增强：波纹中夹杂上升气泡，Boss 层加生物脉络缠绕；haste 精英增强：残影线带金紫色电弧折线；clone 精英增强：身体内部漂移重影轮廓，Boss 层加轨道卫星旋转。`config.js` 新增 18 个参数字段（分三组：精英装饰、Boss 装饰、词缀阶梯）。设计方案详见 `docs/enemy_design_refactor.md`。 |
| 2026-04-16 | `src/entities/enemy.js`, `src/config.js`, `.cursor/rules/entities.md` | **T1 呼吸曲线升级（Breathe Curve Upgrade）**：将 D1 呼吸缩放和 D3 边框脉冲的线性正弦曲线升级为非线性缓动曲线。具体内容：（1）`config.js` 的 `CONFIG.enemyRender` 新增 5 个参数：`breatheEasingPower: 1.5`（呼吸缓动指数）、`borderPulseOverglowAlpha: 0.25`（边框脉冲过曝叠加层最大透明度）、`borderPulseEliteMultiplier: 1.8`（elite 边框光晕强度倍率）、`borderPulseBossMultiplier: 2.5`（boss 边框光晕强度倍率）、`borderPulseBossPeriodMult: 0.75`（boss 边框脉冲周期倍率）。（2）`enemy.js` D1 呼吸缩放：将 `Math.sin(breathePhase) * amplitude` 改为 `Math.pow((sin+1)*0.5, breatheEasingPower)` 非线性缓动，使呼吸在最大展开和最小收缩时停留感更强。（3）`enemy.js` D3 边框脉冲：同样升级缓动曲线；根据敌人类型应用差异化光晕强度倍率（elite ×1.8，boss ×2.5）；boss 脉冲周期缩短至 75%；在 `pulseIntensity` 峰値时额外叠加 `lighter` 模式高光描边（透明度随 `pulseIntensity` 变化），模拟 brightness 过曝效果。 |
| 2026-04-16 | `src/entities/enemy.js`, `src/config.js` | **Task T3 Arc Boss VFX 高阶视觉特效（Devourer & Ouroboros）**：(1) **config.js** 的 `CONFIG.enemyRender` 新增三个参数：`devourerCoreShakeAmplitude: 2`（Devourer DEVOURING 状态深渊核心震颤幅度，像素）、`ouroborosRuneBreathePower: 1.5`（Ouroboros 符文呼吸缓动`ouroborosBerserkResonanceCount: 6`（Ouroboros 狂暴共鸣法阵三角形数量）。(2) **Devourer DEVOURING 状态增强**：深渊核心改为高频微震颤（双轴 sin/cos 驱动，shakeX/shakeY 随机加权），并在 lighter 模式下叠加白色过渡渐变（模拟能量满溢白化）；旋转能量线在 0.7 位置后向纯白过渡（`overExposeAlpha = devourPulse * 0.8`），线宽和 shadowBlur 随脉冲动态变化；吸入粒子速度提升 1.1 倍并叠加随机尺寸抖动。(3) **Ouroboros Layer 6.5 狂暴共鸣法阵**：狂暴后新增 5a 外圈旋转三角形符文（6 个，交替金色/紫色，lighter 模式），5b 核心爆发脉冲（Math.pow 缓动，lighter 白色渐变），5c 词缀轮转白色闪光（`_rotationFlashTimer = 8` 帧快速衰减，在本地坐标系中 fillRect 全屏覆盖）。(4) **_drawBossDecoration ouroboros case 增强**：符文呼吸改用 `Math.pow((sin+1)*0.5, runePower)` 缓动，shadowBlur 动态范围 8~23；缺口指示箭头非狂暴保持金色（shadowBlur=20），狂暴后改为红色（`#ef4444`，shadowBlur=35）。(5) **_performOuroborosRotation 增强**：狂暴词缀轮转时若 `_berserkedRotation` 已激活则设置 `_rotationFlashTimer = 8`，触发渲染层的全屏白色闪光。 |
| 2026-04-16 | `src/entities/enemy.js`, `src/combat/collision.js`, `src/config.js` | **Task D4 激光照射抖动反馈（Laser Hit Shake）**：为被照射的敌人添加受击抖动效果。具体实现：（1）`config.js` 的 `CONFIG.enemyRender` 新增三个参数：`laserHitShakeDuration: 12` （抱动持续时间，帧数）、`laserHitShakeAmplitude: 3.5` （抱动最大幅度，像素）、`laserHitShakeDecay: 0.88` （抱动衰减系数）。（2）`enemy.js` 构造函数中新增 `_laserHitTimer` 和 `_laserHitIntensity` 状态字段。（3）`update()` 方法中每帧递减 `_laserHitTimer` 并根据时间比例计算 `_laserHitIntensity` （0-1 范围）。（4）`draw()` 方法中在 A3 受击形变之后新增 D4 抖动效果：当 `_laserHitIntensity > 0.001` 时，根据当前强度计算随机位移幅度（最大幅度 = `amplitude * intensity * 2`）并应用 `ctx.translate`。（5）`enemy.js` 新增 `triggerLaserHitShake()` 公开方法，设置 `_laserHitTimer` 为配置值、`_laserHitIntensity` 为 1.0。（6）`collision.js` 的照射模式激光命中位置新增调用 `hit.enemy.triggerLaserHitShake()`，每次照射命中都触发一次抖动。 |
| 2026-04-16 | `src/entities/enemy.js`, `src/config.js` | **T2 Boss 核心过曝模拟（Boss Core Overglow）**：在 `_drawBossDecoration` 方法中为 5 个 Boss 添加 `lighter` 混合模式白色过曝叠加层。**Ignis**：心核绘制后追加 `lighter` 模式径向渐变白色遮罩，透明度随 `pulseIntensity` 动态变化；狂暴时额外乘以 `bossOverglowBerserkMult` 并增加向外扩散的脉冲波纹描边。**Mikro**：六边形网格引入能量液位效果（网格线 alpha 从底部向顶部线性增强）；孢子循环中在每个孢子发光点后叠加 `lighter` 模式白色高光点。**Viridis**：中心光晕内圈颜色在呼吸峰値时向白色过渡（RGB 分量分别计算）；狂暴时藤蔓末端增加 `lighter` 模式白色发光点。**Tesla**：闪烁电光核心中心颜色在 `teslaFlash` 峰値时叠加白色高光；电弧线靠近中心段使用线性渐变强制向白色过渡。**Chimera**：缝合线中间段白色高光强度改为随呼吸周期动态变化；左侧蓝色和右侧红色能量核心各自增加 `lighter` 模式白色过曝叠加。`config.js` 新增 `bossOverglowAlpha: 0.35`（过曝最大透明度）和 `bossOverglowBerserkMult: 1.5`（狂暴强度倍率）两个配置项。 |
| 2026-04-16 | `src/entities/enemy.js`, `src/config.js` | **Task D 生动感增强：呼吸缩放 + 待机微浮动 + 边框脚冲光晕**：三项增强均通过 `CONFIG.enemyRender` 配置节管理魔法数字。**D1 呼吸缩放**：在 `draw()` 的 `ctx.translate` 之后、A3 Squash & Stretch 之前插入，仅在 `actionPhase === 'idle'` 且 `_hitImpact <= 0.001` 且 `hitTimer <= 0` 时生效，使用 `visualSeed` 作相位偏移实现 ±1.8% 呼吸缩放（周期 3200ms）。**D2 待机微浮动**：在 D1 同一 if 块内追加，使用不同周期（2600ms）和额外相位偏移实现 ±1.5px 竖直浮动，与呼吸错开节奏。**D3 边框脚冲光晕**：在 Layer 5 边框绘制之后、`shadowBlur` 重置之前插入，仅在 idle 状态下使用 `ctx.shadowBlur` 实现缓慢脚冲光晕（周期 2800ms），颜色与敌人类型对应（normal: `#94a3b8` / elite: `#facc15` / boss: `#ef4444`）。所有动态效果均使用 `Date.now()` 驱动，不引入新的 update() 状态字段。 |
| 2026-04-15 | `src/entities.js` | **T3 实体投影与环境光照（Peg 光晕 + 软阴影）**：在 `Peg.draw` 方法中新增两处纯视觉增强：(1) **软阴影**（第1036行）：在 `currentRadius` 计算后、旋转变换前，绘制压扁的黑色半透明椭圆（`globalAlpha=0.22`，`fillStyle='rgba(0,0,0,0.7)'`，椭圆 Y 偏移 `currentRadius+3`，半轴比 `0.85:0.22`），模拟钉子「浮」在场地上的感觉。(2) **发光底部光晕**（第1078行）：在基础圆形 `ctx.fill()` 之后，对 `isSpecial || isLit` 的钉子使用 `hexToRgba(glowColor, 0.18)` 创建径向渐变（半径 `currentRadius*3.5`），以 `lighter` 混合模式绘制彩色地面光晕，模拟全局光照映射效果。两处修改均不影响碰撞检测、属性触发和 UI 逻辑。 |
| 2026-04-15 | `src/spawn_system.js`, `src/entities/enemy.js` | **生成编排增强（Boss入场压迫感 + 随从阵型协同）**：(1) **Boss入场冲击波增强**：在 `spawn_triggerBossEntranceShockwave` 中新增气浪推力，根据距离对全场非 Boss 敌人施加垂直向上的 `bumpOffsetY`（最大 -20），形成波浪式避让弹跳效果。(2) **随从阵型呼吸协同**：在 `spawn_spawnEnemyRowAt` 中为每个敌人记录行内列索引 `_spawnColIndex`，并在 `enemy.js` 的 `shield` 词缀蜂巢格纹绘制中引入相位偏移 `+ (this._spawnColIndex || 0) * 0.4`，使同行护盾敌人的脉冲形成从左到右的波浪闪烁。(3) **精英敌人出场强调**：在 `spawn_spawnEnemyRowAt` 中生成 `elite` 敌人时，立即触发小型金色冲击波（`#facc15`）并生成 4~6 个金色 `spark` 粒子，增强精英敌人的存在感。 |
| 2026-04-15 | `src/entities/enemy.js`, `src/config.js` | **Task A 渲染管线增强：材质光泽 + 战损裂纹 + 受击形变**：三项增强均通过 `CONFIG.enemyRender` 配置节管理魔法数字。**A1 材质光泽**：在 `_initTexture()` 的 OffscreenCanvas 预计算阶段，完成基础纹理绘制后叠加顶→底 LinearGradient（顶部 `rgba(255,255,255,0.08)` → 底部 `rgba(0,0,0,0.12)`），使方块/多边形产生 3D 凸起物理厚度感。**A2 战损裂纹**：在 `draw()` 的 Layer 4 区域末尾（现有温度裂纹之后）新增血量联动战损裂纹：当 `hp/maxHp < 0.3` 时，使用已有 `this.fissures` 路径绘制深灰色 `rgba(15,23,42,alpha)` 裂纹，强度随血量比例线性变化，不影响现有温度裂纹逻辑。**A3 受击形变**：新增 `_hitImpact` 字段：`takeDamage()` 中记录受击强度（单次伤害/maxHp，clamp 至 0~0.15）；`update()` 中每帧对 `_hitImpact` 乘以 0.85 进行弹性衰减（已处理所有早期返回分支）；`draw()` 的 `ctx.save()` 后根据 `_hitImpact` 应用 `ctx.scale(1 + _hitImpact * 0.5, 1 - _hitImpact * 0.5)`，使受击瞬间变扁变宽，随后弹性恢复。 |
| 2026-04-15 | `src/entities/enemy.js` | **[Task B] 词缀/Boss 差异化受击粒子扩展**：在 `takeDamage()` 方法中新增 **B1 词缀差异化受击粒子**：根据主导词缀优先级（berserk > shield/haste > regen/clone/devour > jump）选择不同粒子组合——机械类（shield/haste）生成 4~6 个冷蓝/电弧色 `spark`（颜色池 `['#38bdf8', '#bae6fd', '#818cf8', '#67e8f9']`，向四周爆发散射，模拟机械装甲受击时的能量放电感，与火属性橙红色系在色相上形成明显对比）；生物类（regen/clone/devour）生成 2~3 个暗红 `#dc2626`/紫色 `#c084fc` 的 `mist`（vel.y 正値模拟下坠）；冰系/跳跃（jump/glacies Boss）生成 4~6 个 `#a5f3fc` 的 `shard`（均匀散射方向）；狂暴（berserk）生成 3~4 个橙红 `#f97316` 的 `ember` + 1 个小型 `smoke`。新增 **B2 Boss 专属死亡爆炸粒子**：Boss 死亡时（`killed=true`）生成 15~20 个与 `bossType` 颜色对应的 `spark`、3~5 个大型 `mist`（`size = width * 0.8`），并触发 2 次冲击波（第一次立即，第二次通过 `setTimeout(133ms)` 延迟约 8 帧）。在 `updateTempParticles()` 末尾新增 **B3 濒死状态持续粒子**：血量低于 20% 时，从敌人身体随机位置持续迸射极小能量泄漏粒子（`spark` 类型，颜色池 `['#e0f2fe', '#7dd3fc', '#38bdf8', '#c4b5fd']`），触发概率随血量降低而增大（20%血量时约3%/帧，接近0时约8%/帧），粒子尺寸极小（size 1.0~2.5）并向四周随机散射，模拟能量从裂缝中泄漏的状态，不受温度条件限制。所有粒子通过 `game.spawn_createParticle` 或 `game.spawn_pushParticleWithLimit` 生成。 |
| 2026-04-16 | `src/entities/enemy.js` | **[Task B 更新] 受击黑烟替换为能量粒子效果**：(1) **B1 机械类受击粒子更新**：将原深色 `smoke` + 亮白 `spark` 组合替换为纯冷蓝/电弧色系 `spark`（`['#38bdf8', '#bae6fd', '#818cf8', '#67e8f9']`），数量 4~6 个，尺寸小型（size 1.5~3.5），向四周爆发散射，设计语义为机械装甲被击穿时的能量放电感，与火属性橙红色系在色相上形成明显对比。(2) **B3 濒死粒子更新**：将原深色 `smoke`（`rgba(0,0,0,0.5)`）替换为极小能量泄漏 `spark`（青白/电弧蓝/淡紫色系），从敌人身体任意位置向四周散射，模拟能量从裂缝中泄漏。 |
| 2026-04-14 | `src/entities/enemy.js` | **Layer 6 温度状态 UI 修复（异形敌人形状适配）**：修复异形敌人（polygon 随从 / arc Boss）在过热（Stage 4 炙热发光边框）和过冷（Stage 4 冰封外壳）状态下始终显示为方形的 Bug。过热边框：移除了对 `this.type === 'boss'` 的限制，使所有 `collisionShape === 'polygon'` 的敌人（包括普通/elite 异形随从）均沿多边形轮廓绘制炙热光圈。冰封外壳：新增 `polygon` 分支（沿多边形轮廓绘制冰壳 + 第一条边方向反光）和 `arc` 分支（沿外圆绘制环形冰壳 + 圆弧反光），AABB 分支保持原有切角矩形冰块逻辑不变。 |
| 2026-04-14 | `src/entities.js`, `src/game_phase.js`, `src/config.js` | **镜像裂分（Mirror Clone）**：为镜像同步钉盘布局添加中轴线特殊钉子及弹珠复制机制。具体内容：① `game_phase.js` 的 `mirror_sync` 布局 layoutRole 标记阶段新增 `mirror_axis` 角色，每行取最靠近中轴的钉子（`midCol = Math.floor((rowLen-1)/2)`）标记为中轴裂分钉。② `entities.js` 的 `drawLayoutRoleStyle` 新增 `mirror_axis` 绘制逻辑：金色四芒星（✦）+ 外圈脉冲光晕，设计语言与镜像裂分的神秘力量对应。③ `DropBall` 构造函数新增 `_mirrorAxisCooldown = 0` 字段，`update` 方法新增冷却递减逻辑。④ `DropBall.update` 的 layoutRole 物理修正块新增 `mirror_axis` 分支：满足冷却为 0 且 `Math.random() < CONFIG.balance.mirrorAxisCloneChance`（默认 0.35）时，返回 `{action: 'mirror_clone', mirrorX, vel, originalBall}` 指令并设置 20 帧冷却。⑤ `game_phase.js` 的 `gathering_update` 新增 `mirror_clone` 结果处理：创建分身 `DropBall`，使用原弹珠的 `def` 和共享的 `currentSession`（实现属性归入原弹珠），分身弹珠设置 60 帧冷却、`isMirrorClone = true`、`canTriggerSplitSlot = false`。⑥ `DropBall.draw` 新增 LAYER 6：分身弹珠绘制金色虚线外圈脉冲标记。⑦ `config.js` 新增 `CONFIG.balance.mirrorAxisCloneChance = 0.35` 配置项及革新遗物描述。 |
| 2026-04-13 | `src/effects/particles.js`, `src/entities.js`, `src/spawn_system.js`, `src/core.js`, `src/game_phase.js`, `src/entities/enemy.js` | **范围治疗扩散波动画（HealWave）**：新增 `HealWave` 视觉特效类（`particles.js`），专为 `healer` 词缀的范围治疗行动设计。特效包含：中心柔光晕（粉绿渐变，先膨胀后消退）、主扩散环（粉色描边 + 淡填充，扩散速度约为 Shockwave 的一半，持续时间约两倍）、内圈绿色环（层次感）、十字脉冲光线（4 方向，随主环延伸）。`spawn_system.js` 新增 `spawn_createHealWave(x, y, range)` 方法，以治疗范围为参数确保波的大小与实际覆盖区域匹配。`core.js` 初始化 `this.healWaves = []` 数组。`game_phase.js` 在 IceWaves 之后新增 HealWaves 的 update/draw 循环。`enemy.js` 的两处 healer 治疗触发（Boss 行动 + 普通敌人行动）均改为调用 `spawn_createHealWave` + `spawn_createShockwave`（双层视觉），被治疗目标改为生成 4 个粉绿火花粒子 + `❤️+N` 浮动文字，普通敌人治疗同步补充 `greenHp` 修复。 |
| 2026-04-13 | `src/calc_utils.js`, `src/spawn_system.js`, `src/config.js` | **血量算法优化①：峰値伤害改为近3回合滑动平均**：在 `calc_utils.js` 中新增 `calc_getRecentAverageDamage(window=3)` 方法，取 `roundDamageHistory` 最近 N 条记录（加上 `prevRoundDamage`）的算术平均作为玩家战力基准。原 `calc_getPeakAverageDamage`（取历史最高3轮均值）保留为废弃层别名，内部委托给新函数。`spawn_spawnEnemyRowAt` 中的调用点从 `calc_getPeakAverageDamage()` 更新为 `calc_getRecentAverageDamage(3)`。改动背景：旧算法会将早期一次超强输出长期压制后续敌人血量，滑动平均能更及时反映玩家当前实力。 |
| 2026-04-13 | `src/spawn_system.js`, `src/config.js` | **血量算法优化②：Boss血量倍率前期梯度调整**：在 `spawn_calculateBossHP` 中新增「倍率梯度调整（Mult Gradient）」模块。前期区间（`round` 在 `[earlyRound, lateRound]` 内，`t < 1`）根据玩家实时战力与模板预期的比値动态缩放 `bossMult`：`multRatio = clamp(playerImpliedMult / rawBossMult, gradientMin, 1.0)`，`effectiveBossMult = rawBossMult * (multRatio + (1.0 - multRatio) * t)`。后期（`t = 1`）完全使用原始 `rawBossMult`。同时将 Boss 战力评估由 `calc_getPeakAverageDamage` 改为 `calc_getRecentAverageDamage(3)`。`config.js` 的 `bossHpFormula` 新增 `bossMultGradientMin: 0.5`（梯度下限，即 bossMult 最少为原始的 50%）。 |
| 2026-04-13 | `src/spawn_system.js`, `src/config.js` | **减少异型敌人数量**：两处修改减少异型敌人的数量。① `config.js` 的 `bossEntranceShockwave.minionChance` 从 `0.15` 降至 `0.05`，大幅降低 Boss 进场冲击波将普通敌人转化为异型随从的概率（包括大 Boss 加成后上限为 0.15，原为 0.25）。② `spawn_system.js` 的 `spawn_applyMinionShape` 头部新增 50% 概率控制：当无 Boss 历史或随机判断不通过时，直接返回默认 AABB，使普通行生成时异型敌人数量减少约 50%。 |
| 2026-04-13 | `src/entities/projectile.js` | **子弹碰撞反弹逻辑作用域修复**：修复战斗阶段偶发的 `halfW is not defined` 报错。该错误源于 `_handleCollision` 中 AABB 碰撞的局部变量 `halfW/halfH` 在 `if (dist === 0)` 深度穿透处理逻辑中被跨作用域引用。修复方案：重构反弹逻辑，优先使用多态碰撞检测（Polygon/Arc）返回的 `shapeNormal`；若为 AABB 且触发 `dist === 0`，则在当前作用域重新计算 `halfW/halfH`，确保变量定义完备且逻辑正确。 |
| 2026-04-13 | `src/entities/enemy.js`, `src/entities/projectile.js`, `src/spawn_system.js` | **Boss 移动后碰撞框偏移修复**：修复 Boss 移动（如入场或后续移动）后其多边形碰撞框留在原地导致子弹穿透的 Bug。修复方案：(1) 在 `Enemy` 类中新增 `getAbsoluteVertices()` 方法，将相对顶点偏移动态转换为基于当前 `pos` 的绝对坐标；(2) 在 `spawn_system.js` 中将 Boss 多边形顶点定义改为相对于中心点的偏移量；(3) 在 `projectile.js` 的 `_handleCollision` 中调用 `getAbsoluteVertices()` 进行实时碰撞检测。解决碰撞框脱离 Boss 身体及误伤 Boss 的问题。 |
| 2026-04-13 | `src/entities.js` | **SpecialSlot 端点钉子误触发修复**：修复特殊槽仅碰撞连线端点钉子就触发的 Bug。在 `DropBall.update` 的连线碰撞检测中，新增 `_onSegmentInterior` 判断：计算球在线段上的投影参数 `_t` 后，要求 `_t` 必须落在 `(_tMargin, 1 - _tMargin)` 的内部区间（`_tMargin = pegRadius / segLen = 6 / segLen`），排除两端钉子半径范围。只有当 `_onSegmentInterior === true` 且 `_distToLine < _triggerThreshold` 时才触发，确保球必须真正穿越两钉之间的连线区域。 |
| 2026-04-13 | `src/entities/projectile.js`, `src/systems.js` | **顶部反弹墙碰撞检测修复**：修复顶部反弹墙绘制位置与实际碰撞检测位置不一致的 Bug。绘制层（`game_phase.js`）使用 `wallTopY = combatGridTopY - enemyHeight/2` 作为顶部墙位置，而碰撞检测层（`projectile.js`）原使用 `this.pos.y < this.radius`（即 y≈0，画面顶部）。修复方案：在 `_applyMove` 中新增 `topBound` 计算，读取 `game.combatGridTopY - game.enemyHeight / 2 + this.radius`，若 `game` 未就绪则回退到 `this.radius`（y=0）。同时在 `systems.js` 的 `createCombatContext` 中补充 `combatGridTopY: 90` 字段，确保 Demo 模式下碰撞检测正常工作。 |
| 2026-04-12 | `src/entities/enemy.js` | **Mikro 分身减伤机制**：在 `takeDamage` 中新增逻辑，当当前敌人为 Mikro 母体时，根据场上存活的 clone 分身数量（通过 `e.isClone` 标记过滤）计算减伤。每个分身提供 10% 减伤，上限 50%，并显示 `🧬-XX%` 视觉反馈。同时在 `spawn_system.js` 和 `combat_system.js` 的 clone 生成逻辑中补充 `clone.isClone = true` 标记。 |
| 2026-04-12 | `src/entities.js` | **变异需要词条解锁**：`DropBall.handlePegInteraction` 中的突变（Mutation）分支新增前置条件检查 `hasActiveRunewords`（即 `game.activeRunewordEffects` 不为空）。没有激活词条时禁止变异，变异属于高级机制需要词条解锁。升级（Upgrade）分支不受影响。 |
| 2026-04-12 | `src/entities.js`, `src/game_phase.js` | **SpecialSlot 双钉子连线模式重设计**：`SpecialSlot` 类构造函数参数从 `(x, y, width, type)` 改为 `(x, y, x2, y2, type)`，代表两个钉子的坐标而非单个钉子的圆心+宽度。`draw()` 方法改为在两钉子间绘制流动虚线发光连线，并在中点显示符号背景圆。`DropBall.update` 中的碰撞检测从矩形包围盒改为圆心到线段的最短距离检测（阈值 = `ball.radius + slot.height`）。`game_phase.js` 的生成逻辑改为选取一对相邻钉子（距离 ≤ `spacingX * 1.6`）并存储 `slot.pegIndex2`。 |
| 2026-04-12 | `src/entities/enemy.js`, `src/game_phase.js` | **极速/狂暴词条重设计**：`haste` 不再增加行动次数，改为仅在移动阶段额外触发一次移动（显示 `⚡DASH!`）；`berserk` 改为触发时对非移动行动结算两次（不包含移动），并在温度结算阶段每回合 +20℃ 且温度结算执行两次。 |
| 2026-04-12 | `src/entities/enemy.js`, `src/combat_system.js`, `src/config.js` | **Chimera 狂暴阶段受击全场爆炸**：`config.js` 的 `bossConfigs.chimera` 中新增 `berserkedBlastOnHitChance: 0.25`（受击爆炸概率）。`combat_triggerBossEnrage` 的 chimera case 中新增 `boss._berserkedBlastOnHitChance` 标志。`enemy.js` 的 `takeDamage` 中，检测 Chimera 狂暴标志：若触发概率，调用 `game.spawn_createShockwave` 生成橙色冲击波，生成 20 个红橙色 ember 粒子，显示 `💥CHAOS BLAST!` 浮动文字，并随机禁用 3 个钉子（设置高额 cooldownTimer=1000）持续 1 回合。 |
| 2026-04-12 | `src/entities/enemy.js`, `src/combat_system.js`, `src/config.js` | **Viridis 狂暴逻辑修正**：狂暴后 Viridis 不再治疗其他敌人，改为集中治疗自身并加速再生。具体：（1）`config.js` 中 `bossConfigs.viridis.berserkedHealerRange` 从 `999` 改为 `0`，新增 `berserkedSelfRegenMult: 3.0`；（2）`combat_system.js` 的 `combat_triggerBossEnrage` viridis case 中设置 `boss._berserkedHealerRange = 0` 并新增 `boss._berserkedSelfRegenMult = bossCfg.berserkedSelfRegenMult || 3.0`；（3）`enemy.js` 的 regen affix 处理中，检测 Viridis 狂暴时应用 `_berserkedSelfRegenMult` 倍率加速自身回血；（4）Layer 6 新增 Viridis 狂暴绿色脉冲光晕视觉反馈（双层脉冲：外层 `#22c55e` 慢脉冲 + 内层 `#4ade80` 快脉冲）。 |
| 2026-04-12 | `src/spawn_system.js` | `spawn_spawnBoss`：修复 Boss 大小、位置与网格不对齐问题。`bossH` 从 `enemyHeight * 1.5`（非整数行）改为 `enemyHeight * 2`（占 2 整行）；`spawnY` 从硬编码 `80` 改为动态计算 `80 + enemyHeight / 2`，确保 Boss 上下边界与行网格边界完全对齐；`centerX` 从 `(enemyCols/2) * enemyWidth` 改为 `this.width / 2`（更健壮，不依赖 enemyCols 为偶数） |
| 2026-04-12 | `src/spawn_system.js` | **激光机制修复**：`spawn_spawnBullet` 中激光分支（`recipe.isLaser && !recipe.wind`）末尾新增 `return` 语句。修复前，激光分支在执行 `combat_laser_fire` 后缺少 `return`，导致代码继续向下执行实体子弹生成逻辑，额外创建了 `Projectile` 实体。修复后，所有激光属性（`isLaser=true`）仅发射激光束，不再生成实体子弹。 |
| 2026-04-12 | `src/systems.js` | **图鉴文案同步**：更新 `laser` 属性图鉴条目的描述文案，将旧文案"發射弹珠，命中时触发折射激光"改为"直接发射激光束"；同时为训练场激光演示的 `spawn_projectile` 配置添加 `isLaser: true` 标志位，确保训练场行为与主游戏逻辑一致。 |
| 2026-04-11 | `src/entities/enemy.js` | **B1 冰冻衰减确认**：确认 `applyTemp(amount)` 方法（第 1698 行）已正确实现冰冻衰减公式 `Math.pow(0.9, this.frozenCount)`。`frozenCount` 自增逻辑 in `game_phase.js` 第 424 行，每次冰冻触发时自增 1。无需修改。 |
| 2026-04-11 | `src/entities.js` | `DropBall.update`：当 `this.radius > CONFIG.physics.marbleRadius`（即处于倍化状态）时，使用 `friction + 0.005`（上限 0.998）替代默认摩擦力，减少卡墙概率 |
| 2026-04-11 | `src/ui/shop.js` | `permanent_size_up` 效果：`marbleSizeBonus` 从 `4.2` 调整为 `2.5`，防止倍化球在钉盘左右墙面间就少尺寸内将球夹住 |

## 6. 开发规范
*   **依赖管理**：
    *   `math_utils.js` 和 `particles.js` 作为底层模块，**严禁**引入 `entities.js`、`config.js` 或 `audio.js` 等高层业务模块，以避免循环依赖。
    *   `entities.js` 通过 ES Modules (`import`) 引入拆分出的工具和特效类，并对外重新导出 (`export`) 以保持对其他子系统（如 `combat_system.js`）的向后兼容性。
    *   新增实体类时，应在 `src/entities/` 目录下创建独立文件，并在 `entities.js` 中 import + re-export。
*   **性能要求**：实体类的 `update` 和 `draw` 方法会在每一帧高频调用，严禁在这些方法中执行高开销操作（如复杂的 DOM 操作或大规模对象创建）。
*   **音频注入**：`entities.js` 不再直接依赖 `window.audio`，而是通过 `setAudioProvider` 接收来自 `core.js` 的音频实例注入。子模块（`enemy.js`、`projectile.js`）各自维护独立的音频代理，由 `entities.js` 的 `setAudioProvider` 统一分发。
*   **状态同步**：实体状态的改变（如敌人死亡、玩家受伤）应通过事件总线 (`event_bus.js`) 广播，而不是直接修改全局状态。
*   **向后兼容**：`entities.js` 的 export 列表必须保持完整，确保 `core.js` 等上层模块无需修改即可使用。

## 7. 敌人视觉重设计 (Layer 结构)

根据 Task 敌人视觉重设计，`Enemy` 类的 `draw` 方法已更新，采用全新的 Layer 分层结构以支持复杂的词缀特效和底层纹理。新的 Layer 结构如下：

| Layer 层级 | 绘制内容说明 | 备注 |
| :--- | :--- | :--- |
| **Layer 1** | 圆角矩形容器裁剪（`rgba(15, 23, 42, 0.38)` 半透明深色背景） | 基础裁剪层；**2026-04-26 调整**：底色由实色 `#0f172a` 改为半透明，让 `#game-container` 径向渐变 / `bg_main_canvas.png` 战场背景透出 |
| **Layer 1.5** | 静态底层纹理（OffscreenCanvas）+ 材质光泽渐变 | **新增**，基于 `visualSeed` 预计算（金属拉丝/矿石斑点/能量流线）；**Task A 增强**：底部叠加顶→底 LinearGradient（白色高光 → 黑色阴影），模拟 3D 凸起物理厚度感 |
| **Layer 2** | 液体血条（含延迟白条、绿色回血条） | 真实血量与动画血量 |
| **Layer 3** | 内部覆盖层（过热橙色发光 / 过冷蓝色雾化） | 状态反馈 |
| **Layer 3.5** | 内部词缀特效（**所有词缀**，严格裁剪在方块内） | **重设计**，各词缀采用内部填充纹理，与实际效果强关联 |
| **Layer 3.55** | V2 基底轮廓美术 | **2026-06-23 更新**：`_drawArchetypeBody()` 为 `bastion`、`maw`、`deflector`、`echoSpire`、`prism`、`hive`、`siege`、`carrier`、`gravityWell` 绘制专属内部结构；`carrier` 保留五格“冂”形第 5 格空舱；`low` 档禁用 `screen` 混合，并将 `maw` / `gravityWell` 的径向渐变降级为纯色线面。 |
| **Layer 3.8b** | Boss 破绽身体 Overlay | **2026-06-24 更新**：`_drawBossVulnerabilityOverlay()` 在 Boss 完整本体 Sprite 和程序化装饰之后绘制破绽进度、属性痕迹、暴露部位、爆开和恢复状态；若 `src/data/boss_vulnerability_assets.js` 解析出的透明 PNG 已加载，则优先绘制 PNG，缺失时回落到 Canvas 线稿。`low` 档 fallback 为平面线条，high/medium 使用少量 `_sb()` 门控发光。 |
| **Layer 3.8c** | Boss 本体 Sprite | **2026-06-24 更新**：`_drawBossSpriteOutsideCollisionClip()` 在身体物理 clip 恢复后完整绘制一次透明 Boss Sprite，允许素材自然外伸到物理轮廓外；不再在 clip 内绘制第二张本体，也不使用 even-odd 补片或背景垫图。旧 `assets/sprites/bosses/boss_<bossId>.png` 仅保留为 legacy 对照。`384 × 256` 横向帧按 3×2 Boss 占格居中绘制。Sprite 只承担本体外观，破绽、血条、温度、狂暴、行动预警仍由上层 Canvas/Overlay 负责。 |
| **Layer 3.95a** | 词条位图 Overlay 与敌人针对 fallback | `_drawAffixBitmapOverlays()` 优先绘制已存在的词条 Overlay；随后 `_drawEnemyTargetingFallback()` 为敌人针对词缀补低成本边框语义层，覆盖活体护甲三档、孢子飞线、相位护盾失效、反应炉层数、低伤硬壳、蓄能甲、撞城者装饰、铸巢母架空舱和 1×1 偏折壳。该层不得用中心大块图标遮挡敌人主体。 |
| **Layer 4** | 裂纹绘制（过热岩浆裂纹 / 过冷冰晶裂纹 / **战损裂纹**） | 状态反馈；**Task A 增强**：血量 < 30% 时显示深灰色战损裂纹，强度随血量线性变化 |
| **D1/D2** | 呼吸缩放（Breathing Scale）+ 待机微浮动（Idle Float） | **Task D 新增**，仅在 `actionPhase === 'idle'` 且无受击/预警时生效；D1 使用 `ctx.scale` 实现 ±1.8% 呼吸缩放（周期 3200ms）；**T1 升级**：使用 `Math.pow((sin+1)*0.5, breatheEasingPower)` 非线性缓动曲线，增强极大値停留感（默认 `breatheEasingPower=1.5`）；D2 使用 `ctx.translate` 实现 ±1.5px 垂直浮动（周期 2600ms）；均使用 `this.visualSeed` 作为相位偏移，确保同屏多敌人节奏各异；位于 draw() 的 `ctx.translate` 之后、A3 Squash & Stretch 之前 |
| **Layer 5** | 内部边框（普通 / elite / boss） | 包含预警闪烁 |
| **Layer 5.1** | 足迹描边、威胁角标与状态短标签 | **2026-06-18 新增**：`_drawFootprintCue()` 对大体型/特殊碰撞形状/Boss 绘制廉价足迹描边与占格分隔线；`_drawThreatTierBadge()` 在左上角显示 Boss/精英/大型基底短标签；`_drawStatusBadges()` 将护盾、偏折屏障、狂暴、毒素、温度聚合为最多 3 个短标签。仅使用 stroke/fillText，无渐变、无 shadowBlur、无混合模式、无粒子。 |
| **D3** | 边框脉冲光晕（Border Pulse Glow） | **Task D 新增**，仅在 `actionPhase === 'idle'` 时生效；使用 `ctx.shadowBlur` 实现缓慢脉冲光晕（周期 2800ms）；颜色与敌人类型对应：normal：冷灰蓝 `#94a3b8`，elite：金色 `#facc15`，boss：红色 `#ef4444`；位于 Layer 5 边框绘制之后、`shadowBlur` 重置之前；**T1 升级**：同样使用 `Math.pow` 非线性缓动曲线；elite 光晕强度乘以 `borderPulseEliteMultiplier=1.8`，boss 光晕强度乘以 `borderPulseBossMultiplier=2.5` 且周期缩短至 75%；在峰値时额外叠加 `lighter` 模式高光描边（`borderPulseOverglowAlpha=0.25`），模拟 brightness 过曝效果 |
| **Layer 5.5** | 插在身上的子剑（Stuck Swords） | 包含母剑剑穗 |
| **Layer 6** | 外部特效（过热炙热光圈 / 过冷冰封外壳）—— **已适配 polygon/arc/AABB 三种形状** | 状态反馈 |
| **Layer 7** | 扫描反馈（准星动画） | 状态反馈 |
| **文字层** | 血量数字 | Layer 8 外部光环层已删除 |

**Layer 3.5 词缀特效设计语言（重设计后）**：

| 词缀 | 视觉语言 | 颜色 | 关联逻辑 |
| :--- | :--- | :--- | :--- |
| `shield` | 内壁蜂巢六边形格纹，呼吸脉冲 | 浅蓝 `#93c5fd` | 护盾=防御格栅 |
| `radiantAegis` | 内壁外扩的流彩菱环与护罩节点，护盾破碎时显示裂纹脉冲 | 流彩青紫 `#67e8f9` / `#f0abfc` | 超级护盾=未破自增长，满层后向周围扩盾 |
| `regen` | 从底部向上涌动的液体波纹 | 绿 `#4ade80` | 回血=液体涌动 |
| `haste` | 横向扫过的速度残影线 | 金黄 `#facc15` | 极速=运动模糊（仅加速移动） |
| `devour` | 从四周向中心收缩的漩涡弧线 | 暗红 `#dc2626` | 吞噬=向心力 |
| `healer` | 十字形脉冲扩散波，从中心向外 | 粉 `#f472b6` | 治疗=医疗脉冲 |
| `jump` | 底部弹力压缩水平线组 | 青 `#2dd4bf` | 跳跃=弹簧压缩 |
| `clone` | 内部游离细胞斑点，带外层光晕 | 紫 `#c084fc` | 分身=细胞分裂 |
| `berserk` | 底部火焰形燃烧纹路 | 橙红 `#ef4444` | 狂拜=火焰（每回合+20℃，温度结算两次） |

**性能优化说明**：
*   **Layer 1.5**：使用 `OffscreenCanvas` 在 `Enemy` 构造函数中进行预计算，每帧仅执行一次 `drawImage`，性能开销极低。
*   **动态特效**：所有动态效果（如呼吸脉冲、微位移）均使用基于 `Date.now()` 的数学函数（如 `Math.sin`）计算，无需引入复杂的粒子系统。
*   **多词缀叠加**：当词缀数量 > 3 时透明度乘以 0.65，> 1 时乘以 0.8，防止视觉过曝。
*   **严格边界**：所有词缀特效均在 `ctx.clip()` 裁剪区内绘制（Layer 3.5 在 Layer 1 `clip()` 之后、`ctx.restore()` 裁剪结束之前），不会渗出方块边界。
*   **混合模式**：`regen`/`haste`/`healer`/`clone`/`berserk` 使用 `screen` 模式增强亮度而不遮盖血条；`devour` 使用 `multiply` 模式增强暗色漩涡感。

## 8. 随从异型几何化 (Minion Polygon Shapes)

根据 Task tsk-bbd1ce26-997，`spawn_system.js` 新增 `spawn_applyMinionShape(e)` 方法，在 `spawn_spawnEnemyRowAt` 中为每个普通随从分配与当前 Boss 历史对应的几何形状。

### 形状分配规则

| 最后一个 Boss | 随从形状 | 顶点数 | 说明 |
| :--- | :--- | :--- | :--- |
| `ignis` | 等腰三角形 | 3 | 顶点居中，底边对称 |
| `glacies` | 菱形 | 4 | 4顶点菱形冰晶 |
| `mikro` | 正六边形 | 6 | 6顶点小六边形 |
| `devourer` | 残缺矩形 | 5 | 右上角被切掉 |
| `viridis` | 水滴形 | 7 | 多边形近似水滴（顶尖+圆底） |
| `tesla` | 平行四边形 | 4 | 倒斜刀片形 |
| `chimera` | 不规则五边形 | 5 | 不对称碎片 |
| `ouroboros` | 八角形 | 8 | 标准八角形 |
| 无历史 | 默认 AABB | - | `collisionShape='aabb'`, `collisionData=null` |

### 实现细节

*   **`spawn_system.js`**：`spawn_applyMinionShape(e)` 读取 `this.bossHistory` 最后一个元素，使用 `e.width`/`e.height` 计算相对坐标顶点（范围 `[-w/2, w/2]` × `[-h/2, h/2]`），写入 `e.collisionShape = 'polygon'` 和 `e.collisionData.vertices`（`Vec2` 数组）。
*   **`entities/enemy.js`**：`draw()` 方法的 **Layer 1 裁剪** 和 **Layer 5 边框** 均已升级：当 `type` 为 `'normal'` 或 `'elite'` 且 `collisionShape === 'polygon'` 时，使用 `moveTo/lineTo/closePath` 多边形路径替代 `roundRect`/`strokeRect`。
*   **碰撞检测**：`projectile.js` 的 `_handleCollision` 已有 `polygon` 分支（调用 `calc_getCirclePolygonCollision`），无需修改。
*   **顶点坐标约定**：均为相对中心点 `(0,0)` 的偏移量，由 `Enemy.getAbsoluteVertices()` 转换为绝对坐标供碰撞检测使用。

## 9. 随机微差异细节 (Task E: Random Micro-Variation Details)

根据 Task tsk-c4db9f72-873，`enemy.js` 新增三项基于 `visualSeed` 的静态微差异细节，使同类型敌人之间产生个体辨识度，避免「复制粘贴感」。所有计算均在构造时一次性完成，不影响每帧性能。

### E1. 初始化随机静态倾斜（Static Tilt）

*   **字段**：`this._staticTilt`（在 `constructor` 中 `this.visualSeed` 赋値之后一次性计算）
*   **逻辑**：`(this.visualSeed - 0.5) * CONFIG.enemyRender.staticTiltMax`
    *   `boss` 类型：强制为 `0`（不倾斜）
    *   `elite` 类型：乘以 `0.6`（最大 ±1.5°）
    *   `normal` 类型：最大 ±2.5°（弧度约 ±0.044）
*   **渲染**：在 `draw()` 方法的震动 `ctx.translate` 之后、Layer 1 容器裁剪之前插入 `if (this._staticTilt !== 0) ctx.rotate(this._staticTilt);`
*   **配置**：`CONFIG.enemyRender.staticTiltMax = 0.044`

### E2. 纹理色调随机偏移（Hue Shift Overlay）

*   **位置**：`_initTexture()` 的 A1 光泽渐变之后追加
*   **逻辑**：基于 `visualSeed` 叠加一层极淡的彩色 `overlay` 覆盖
    *   `hueAlpha = hueShiftAlphaMin + seed * hueShiftAlphaRange`（0.04 ~ 0.08）
    *   `hue = Math.floor(seed * 60) - 15`（-15° ~ +45°）
    *   `hue >= 0`：暖色调 `rgba(255, 180, 50, hueAlpha)`；`hue < 0`：冷色调 `rgba(100, 150, 255, hueAlpha)`
    *   使用 `globalCompositeOperation = 'overlay'`，完成后重置为 `'source-over'`
*   **配置**：`CONFIG.enemyRender.hueShiftAlphaMin = 0.04`，`hueShiftAlphaRange = 0.04`

### E3. 边角随机磨损点（Corner Wear Dots）

*   **位置**：`_initTexture()` 的 E2 之后追加
*   **逻辑**：在四个角落附近放置 2~4 个极小的深色磨损点
    *   数量：`wearDotCountMin + Math.floor(seed * (wearDotCountMax - wearDotCountMin + 1))`（2~4 个）
    *   角落基准坐标：`[w*0.15, h*0.15]`、`[w*0.85, h*0.15]`、`[w*0.15, h*0.85]`、`[w*0.85, h*0.85]`
    *   每个点在角落附近随机偏移 `±w*0.15 / ±h*0.15`
    *   半径：1.5 ~ 3px；颜色：`rgba(0, 0, 0, 0.25 ~ 0.45)`
    *   使用 `seededRand(s)` 伪随机函数（`Math.sin` 哈希）保证纹理重建结果一致
*   **配置**：`CONFIG.enemyRender.wearDotCountMin = 2`，`wearDotCountMax = 4`，`wearDotAlphaMin = 0.25`，`wearDotAlphaMax = 0.45`

### 变更日志（Task E）

| 日期 | 文件 | 变更说明 |
| :--- | :--- | :--- |
| 2026-04-16 | `src/entities/enemy.js` | **Task E**：constructor 新增 `_staticTilt` 一次性预计算；`_initTexture` 末尾追加 E2 色调偏移和 E3 磨损点；`draw()` 震动之后插入 E1 静态倾斜旋转 |
| 2026-04-16 | `src/config.js` | **Task E**：`CONFIG.enemyRender` 新增 `staticTiltMax`、`hueShiftAlphaMin`、`hueShiftAlphaRange`、`wearDotCountMin`、`wearDotCountMax`、`wearDotAlphaMin`、`wearDotAlphaMax` 七个参数 |

## 10. 性能相关渲染开关（自适应性能系统）

> 详细规范见 [`.cursor/rules/performance.md`](performance.md)

`entities.js`（`Peg.draw`）和 `entities/enemy.js`（`Enemy._initTexture`）均已接入自适应性能系统，通过 `game.perfQualityLevel` 动态控制高开销渲染步骤：

| 文件 | 受控渲染步骤 | 控制字段 | 关闭等级 |
|------|------------|---------|----------|
| `entities.js` → `Peg.draw` | 椭圆软阴影（`ellipse`） | `pegSoftShadow` | `low` |
| `entities.js` → `Peg.draw` | 底部径向光晕（`createRadialGradient` + `lighter`） | `pegGlowHalo` | `medium` / `low` |
| `entities/enemy.js` → `Enemy._initTexture` | 材质光泽渐变（OffscreenCanvas `LinearGradient`） | `enemyGloss` | `low` |
| `entities/enemy.js` → `Enemy.draw` | 敌人意图预告光晕（`shadowBlur`） | `enemyTelegraphGlow` | `low` 降级为平面面板 |

**修改注意事项：**

- `Peg.draw` 通过 `typeof game !== 'undefined' && game.perfQualityLevel` 读取等级，默认回退 `'high'`。
- `Enemy._initTexture` 在构造时调用，通过 `window.game` 读取等级（若 `window.game` 尚未挂载则默认开启光泽）。
- 新增 Peg 或 Enemy 的高开销渲染步骤时，**必须**在 `CONFIG.performance` 中添加对应开关，并在 `performance.md` 第 5 节更新消费端关联索引。

### 10.1 敌人意图预告（Enemy Telegraph）

`Enemy.startTurnAction(game)` 会在敌人行动前调用 `_selectTurnIntent(game, afx)` 生成本回合意图对象，并写入 `telegraphIntent`、`actionIcon`、`actionName`。该意图对象只服务于当前真实调用链 `startTurnAction -> executeTurnAction`，不改变敌人机制结算顺序。

当前预告优先级：`berserk` > `healer` > `devour` > `jump` > `clone` > `regen` > `haste`。

渲染规则：
- `high/medium`：显示带类型色的面板、图标、短标签、倒计时进度环和轻量 `shadowBlur`。
- `low`：关闭 `shadowBlur`，保留平面面板、图标、短标签和进度环，确保语义类玩法提示不会消失。
- 预告时长由 `CONFIG.enemyRender.telegraphDuration` 控制，震动幅度由 `CONFIG.enemyRender.telegraphShake` 控制。

## 11. 阶段五：敌人 Sprite 接入计划（待实施）

> 详细规格见 [`design_spec_bitmap.md`](../../design_spec_bitmap.md)

阶段五计划将引入 `src/render/sprite_renderer.js` 模块，接管 `enemy.js` 中的基础形体绘制（Layer 1）。**现有分层结构必须保持不变**：

| 层级 | 内容 | 接入后责任方 |
| :--- | :--- | :--- |
| Layer 1 | 基础形体（现为矢量几何） | 阶段五替换为 Sprite Sheet |
| Layer 2 | 液体血条（`_drawHealthBar`） | **保留，不动** |
| Layer 3 | 温度/词缀特效（火焰、冰霜、雷电等） | **保留，不动** |
| Layer 4 | 裂纹、受击形变、呼吸缩放 | **保留，不动** |
| Layer 5 | 词缀图标、Boss 装饰 | **保留，不动** |

**待实施任务**：

- **Task 5.B2**：新建 `src/render/sprite_renderer.js`，提供 `load(sheet, meta)`、`play(anim)`、`draw(ctx, x, y, w, h)` 接口
- **Task 5.B3**：在 `enemy.js` 的 `draw()` Layer 1 处调用 `SpriteRenderer.draw()`，无 Sprite 时 fallback 到现有矢量绘制
- **Task 5.C1~C8**：为 8 种 Boss 各自生成专属 Sprite，替换 `_drawBossDecoration()` 矢量装饰

**开发注意事项**：

- `SpriteRenderer` 必须支持 fallback 模式，确保无美术资源时游戏仍可正常运行
- Sprite 的 `drawImage` 调用必须在现有 `ctx.save()` / `ctx.restore()` 块内，不得影响 Layer 2~5 的变换状态
- 新增 `SpriteRenderer` 的 `drawImage` 调用属于中等开销，无需接入 `CONFIG.performance` 阈値（位图绘制比矢量更快）
## 2026-06-21 Per-Ball Peg Trigger Guard

- `DropBall` owns `lastScoringPegKey`; peg trigger scoring is no longer gated by shared `Peg.cooldownTimer`.
- A ball may physically bounce on the same peg repeatedly, but it only gains energy or attributes when the current peg key differs from its previous scoring peg key.
- Hitting a different peg updates `lastScoringPegKey`, so returning to the first peg can score again.
- Split, mirror, and rainbow child balls carry their own session references and should not write through `game.currentSession`.

## 2026-06-21 Gathering Visual Focus Pass

- `Peg.hit()` uses shorter lit/scale/spin feedback so a hit peg reads as a fixed pin cap rather than another marble.
- `Peg.draw()` uses a diamond rivet-plate silhouette plus an inner bevel, short specular/shadow strokes, and a small center slot so pegs read as fixed hardware rather than round marbles; high-cost halo remains controlled by `pegGlowHalo`.
- `DropBall.draw()` adds a glass-material rim: dark silhouette, upper highlight arc, lower shadow arc, and a soft highlight spot so the marble reads as a rounded bead instead of a flat icon.
- Hit feedback orbs still drive the same arrival callbacks and charge math, but their visuals are smaller and shorter-lived through `spawn_createHitFeedback(..., options)`.

## 2026-06-24 Boss Sprite Post-Clip Full Draw

- `Enemy.draw()` now draws HP, in-body state layers, cracks, and clip-bound effects first, restores the body clip, then calls `_drawBossSpriteOutsideCollisionClip()` once for every Boss.
- The post-clip pass renders the complete transparent Boss Sprite in the same local transform, so 384×256 art can naturally protrude beyond the collision outline without a background duplicate, inverse clip patch, or split animation layer.
- Polygon and arc Bosses share the same complete post-clip body draw. Physics collision data is unchanged; this is a rendering-only correction with the same single cached `drawImage` per visible Boss.
- Boss procedural decoration effects are gated by `bossEffectAlpha`, a low-amplitude breathing alpha multiplier, so legacy glow/rune/aura layers remain readable without covering the bitmap Boss body.
- Mikro and Devourer receive runtime-only sprite target-rect boosts (`1.18x` / `1.22x`) in the post-clip complete body draw. This does not change collision data, footprint cues, projectile hit tests, or Boss placement.
- `tests/validate_boss_sprite_assets.mjs` requires Viridis and Ouroboros source-art files in `assets/sprites/bosses/redraw_drafts/source_ai/` so future path regressions or missing painterly source assets fail before runtime review.

## 弹丸飞行历史

弹丸保存发射原点与每帧移动、碰撞修正之后的位置。像素尾迹和本体先共享世界到缓冲矩阵再落到整数网格；位图 GPU 的尾迹和光晕额外消费实体视差。分档、几何和回归检查见[弹道与命中](../../docs/design/full-pixel/projectiles.md)。

## 钉子点亮原因

`Peg.hit()` 与 `Peg.upgrade()` 设置 `lightSource` 并沿用各自的 `litTimer`。只有 contact 能触发研磨的短促接触帧。暂停或重复绘制读取同一帧。没有该字段的旧对象在下一次实际命中时进入该表现。


## 敌人像素身份与防御命中

敌人像素层按真实起始基底、首领 ID、附体槽、随从身份和已装备词缀选择精灵。普通护盾命中读取防御结算保存的来弹方向、持续时钟和破裂标志，耗尽后按原计时消散。八位首领、九种大型基底、随从与盾膜分档的逐项对应见[敌人与护盾](../../docs/design/full-pixel/enemies.md)。


## 2026-12-03 · 实际治疗反馈

敌人治疗结算后通过 combat/enemy_healing.js 记录真实 before/after、源与目标身份；记录不得重写 HP。普通、额外/即时行动、回声、霜缝及首领自恢复统一消费实际差值；成长型吞噬保持原上限/当前生命语义。每目标最新250毫秒战斗时间批次按源分列，跨回合保留，满血零收益不覆写。
