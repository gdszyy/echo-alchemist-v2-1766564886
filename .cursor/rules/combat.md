---
description: "combat 模块的设计规范与核心逻辑说明"
globs: ["src/combat/**/*", "src/combat_system.js"]
---

# combat 模块规范

## 1. 模块职责

`combat` 模块负责战斗系统的全部计算与执行逻辑，分为三个层次：

- **`src/combat_system.js`**：战斗系统主体，以 Mixin 形式挂载到 `Game` 实例。包含技能激活、子弹发射、激光射击、伤害结算、死亡处理等核心流程。
- **`src/combat/damage_calc.js`**：纯计算模块（`DamageCalc` mixin），负责 DDA 期望伤害评估、伤害记录统计、闪电链触发、词条 Hook 注入。
- **`src/combat/collision.js`**：碰撞检测模块（`CollisionSystem` mixin），负责敌人移动 AABB 检测、激光射线投射与折射。

三个 mixin 在 `combat_system.js` 底部通过 `Object.assign(combat_system, DamageCalc, CollisionSystem)` 合并，最终由 `Game` 实例统一挂载。

## 2. 核心数据模型 / API 接口

### 敌人实体边缘与弹道

像素模式下，`Enemy.draw` 给碰撞系统提供当前帧的实体底图、绘制原点和横纵缩放。首领轮转、受击位移、跳跃抬升和整像素对齐都计入这组坐标。护盾受击膜、温度火星、伤害字和阴影从其他图层绘制。可破坏的护盾仍在实体受击时结算。

普通弹的每段移动、预瞄和激光都调用 `src/combat/collision_shapes.js` 的 `traceEnemyContact`。它沿弹丸半径扫过物体表面，返回首先接触的实体点、距离和外法线。首领环孔、五格母架空舱和甲片间隙只在能容纳这颗弹时放行。穿透保留剩余行程，反弹后的子步按新速度前进。同一段激光在反射表面结算一次。

像素轮廓按实际动画帧缓存，离开弹道包围盒的敌人不读取图像。三档画质使用当档实际显示的实体，画质切换不增加常驻特效或粒子预算。位图模式按原有材质框的多边形、环形、占格掩码或矩形检测。读入支持的存档时，噬神者的旧圆弧立即转为实体八边形；暂停保存会写入这个形状。试射场有自己的战斗宿主，缺少像素布局时使用目标的逻辑形状。

硬件 Chrome 的手机、平板、桌面回归可运行 `python tests/arcade_enemy_contacts.py`。加 `--baseline 2d5940a` 可在相同视口重放发布版。用例从 `Enemy.draw` 的真实绘图指令提取实体像素，独立计算接触位置，再比较正常弹丸更新、瞄线折点与激光伤害。正式战斗的触摸与鼠标拖拽另采集主画布的细线、黄色标记，松手后按同一帧的矩阵核对实际扣血的弹心是否落在已着色的标记中。

像素模式下，药瓶沿抛物线占用既有残影粒子的一个名额。法球和塔在自身运行时的更新入口投影到主画布。瓶即时碎裂，法球抵达后释放，主动塔与死亡塔继续按各自的生命与时钟触发。风刃颜色消费实际属性，风暴核心进度消费能量，三档实测见[飞剑与药剂帧](../../docs/design/full-pixel/projectiles.md)。

2026-12-03 起，炮台的侧向候弹指下一次独立开火。套娃后面的内芯随外弹一起消耗。像素炮膛在连射期间读取实际调度配方，九格基座沿用真实符文网格。基础值、预览出膛值、命中值的来源见[炮台装填](../../docs/design/workshop-emplacement/turret/README.md)。

炮膛与试射槽通过 `readQueuedShot` 读取 `power`、`hitLabel`、`burst` 和最终属性层数。主弹穿透与反弹共鸣、散射副弹数、持续照射时钟均由 `src/combat/projectile_recipe.js` 与正式出膛共用。每枚实体主弹的直击上限含自身一次命中和可用穿透、反弹次数。连射、散射和溅射分别展示。飞行中的剩余可击次数读取实体的剩余层数，出膛伤害保留发射时数值。

### 2.1 弹药配方（Recipe）

弹药配方是战斗系统的核心数据结构，由 `calc_compileCollectionToRecipe()` 从收集阶段的属性列表编译生成：

```js
{
  damage: number,        // 基础伤害（baseDamage + damage 钉子层数）
  bounce: number,        // 反弹次数（bounce 钉子层数）
  pierce: number,        // 穿透次数（pierce 钉子层数）
  scatter: number,       // 散射次数（scatter 钉子层数）
  multicast: number,     // 连射次数（额外发射次数，总量 = 1 + multicast）
  cryo: number,          // 冰属性层数
  pyro: number,          // 火属性层数
  lightning: number,     // 雷属性层数
  laser: number,         // 激光层数
  wind: number,          // 风属性层数
  isLaser: boolean,      // 是否为激光弹药
  explosive: boolean,    // 是否带爆炸效果（可由底部奖励分栏提供）
  flying_sword: number,  // 飞剑层数
  type: string,          // 弹药类型（'normal'/'flying_sword'）
  level: number,         // 弹药等级（取属性中最高等级）
}
```

### 2.2 核心 API（均为 Game 实例方法，通过 Mixin 注入）

| 方法 | 所在文件 | 说明 |
|------|---------|------|
| `combat_activateSkill(skill)` | `combat_system.js` | 激活主动/被动技能，分发到各技能分支 |
| `combat_fireNextShot(vel)` | `combat_system.js` | 从弹药队列取出下一发并发射 |
| `combat_laser_fire(x, y, vel, recipe, ...)` | `combat_system.js` | 发射激光（含折射递归） |
| `combat_damageEnemy(enemy, projectile, ...)` | `combat_system.js` | 对敌人造成伤害（含属性反应、词条 Hook、击杀处理） |
| `combat_finalizeEnemyKill(enemy, hpDamage, shotId)` | `combat_system.js` | 对本次致命命中结算一次计分、击杀和掉落。弹丸、冰霜新星与殒命爆裂共用，弹丸清场由链首处理 |
| `combat_wind_executeCircleEffect(...)` | `combat_system.js` | 执行风圈范围伤害 |
| `combat_calculatePlayerExpectedDamage()` | `damage_calc.js` | DDA 核心：计算玩家当前弹药队列的修剪均值期望伤害 |
| `combat_recordDamage(amount, attrType, sourceType, shotId)` | `damage_calc.js` | 记录伤害到回合统计和子弹历史 |
| `combat_tryMoveEnemy(enemy, delta)` | `collision.js` | 尝试移动敌人（AABB 碰撞检测） |
| `combat_laser_castRay(start, dir, maxDist)` | `collision.js` | 激光射线投射，返回最近反射面 |

### 2.3 技能充能系统

战斗充能现由 `combat_skillCharge_*` 方法管理，旧 `combat_runeCharge_*` 只作为兼容代理：

```js
skillChargeActualValue: number; // 实际条，不衰减
skillChargeTempValue: number;   // 临时条，按 skillChargeDecayRate 衰减
skillChargeLevel: number;       // 本场战斗已成功发放 SP 的次数
```

命中/击杀获得的充能按 `CONFIG.gameplay.skillChargeRetainRatio` 拆分为实际条和临时条；当两者总和达到 1.0 时，通过 `spawn_addSkillPoint()` 发放 SP，并受 `maxSkillPoints` 上限约束。HUD 使用 `UI_SKILL_CHARGE_*` 事件更新双条进度和满条反馈。

雷光充能只认本回合玩家发射的弹丸或即时激光所造成的实际敌方 HP 损失。同一回合最多领一次，含弹片、连发和直接致死命中。空射、完全吸收、计时照射和环境伤害不会触发。固定增益沿用实际条和临时条的 35% / 65% 拆分。

## 3. 状态流转 / 业务规则

### 3.1 伤害管线（Damage Pipeline）

战报在 `combat_recordDamage` 累加正式战斗的已结算伤害。热灼烧与炎核溅射读取 `Enemy.takeDamage().hpDamage`，盾吸收的部分不计入，也不显示为掉血。有关续档口径见[战斗模块规范](../../src/combat/combat.md)。

回合末扫描时，低于 100°C 的目标自然降温。达到 100°C 后，令 `h = 温度 − 100`，一次基础灼烧为 `round(5 + 360h / (700 + h))`。120 / 200 / 300 / 400°C 分别造成 15 / 50 / 85 / 113 点。结算后仍按原规则降温，狂暴词缀在降温后结算第二次。伊格尼斯将过热转为炉心温压。敌情面板显示护盾前数值，战报和研磨试射使用同一次真实扣血。火弹撞击的附加火伤、过热引爆和毒素另行结算。[灼烧曲线](../../src/combat/turn_burn.js)

爆破弹的直接命中和范围弹片分别按实际死亡的敌人结算。每只新死亡的敌人各加分一次、发出一次 `COMBAT_ENEMY_KILLED`；战报、击杀充能和延迟掉落共用这一事件。

```
combat_damageEnemy()
  ├─ 1. damage_pre_calc      基础值 × 暴击 × 穿透
  ├─ 2. damage_element_bonus 属性效果与共鸣倍率
  ├─ 2.5 boss_vulnerability  Boss 破绽谱进度与易伤窗口
  ├─ 3. damage_runeword_hooks 词条 Hook 注入（thunderstorm / absolute_zero 等）
  ├─ 4. damage_apply_to_enemy 写入 enemy.takeDamage()
  ├─ 5. damage_kill_check    击杀 → 掉落物 / 经验 / 得分
  ├─ 6. damage_dda_feedback  DDA 数据采集（combat_reportDamage）
  └─ 7. damage_visual_and_audio 浮动文字 / 音效 / 屏幕震动
```

### 3.2 词条 Hook 体系

所有词条 Hook 方法均以 `combat_runeword_` 前缀命名，在 `combat_damageEnemy()` 的 `damage_runeword_hooks` 节点集中调用：

| 词条 | 方法 | 触发条件 |
|------|------|---------|
| `thunderstorm`（雷暴之语） | `combat_runeword_thunderstorm_check` | 闪电链触发时提升衰减系数 |
| `thunder_scatter`（雷霆散射） | `combat_runeword_thunderScatter_check` | 闪电链成功后额外触发一次（`isExtraChain` 防循环） |
| `absolute_zero`（绝对零度） | `combat_runeword_absoluteZero_check` | 冰冻状态下伤害随命中次数加深 |
| `elemental_fusion`（元素聚变） | `combat_runeword_elementalFusion_check` | 火+冰+雷三元素同时存在时触发爆炸（真实伤害 = `maxHp × trueDamageRatio`） |

### 3.2.1 Boss 破绽机制

Boss 不再使用旧 `weakness` 静态字段。`combat_damageEnemy()` 在 `enemy.takeDamage()` 前调用 `combat_applyBossVulnerability()`：

- `combat_getBossVulnerabilityProfile()` 从 `CONFIG.balance.bossConfigs[bossId].vulnerability` 读取当前破绽谱、累积模式与阈值；`ouroboros` 会按 `rotationIndex` 动态切换。
- `combat_applyBossVulnerability()` 在 `Enemy.takeDamage()` 前判断本次命中是否匹配破绽谱，并消费已有易伤窗口。
- `combat_updateBossVulnerabilityProgress()` 在实际伤害产生后推进进度：`hits` 模式按实际造成伤害的命中次数累积，`damage` 模式按 `damageResult.actualDamage` 累积。
- 回合缩放由 `CONFIG.balance.bossVulnerability.roundScaling*` 控制：回合越高，命中次数阈值或最大生命百分比阈值越高。
- 命中破绽谱属性并达到当前阈值后进入 `_bossVulnerabilityExposedTurns` 暴露窗口。
- 暴露窗口内伤害乘以 `exposedDamageMult`，在 Boss 行动入口按回合消耗。
- 若 Boss 尚未狂暴，破绽触发会设置 `_bossVulnerabilitySuppressedEnrage`，延后一次 `CONFIG.balance.bossEnrageHpRatio` 血量阈值狂暴检测（当前 20% HP）。
- 命中飘字不再显示破绽文本；Boss 身体 Overlay 与状态短标签表达进度/暴露。该机制不新增粒子、渐变或常驻 Canvas 光效。

### 3.3 DDA（动态难度调整）规则

- `combat_calculatePlayerExpectedDamage()` 使用**修剪均值 + 1.5σ 离群值过滤**，避免极端弹药扭曲评估。
- `calc_getRecentAverageDamage(window=3)` 取近 3 回合滑动平均，比历史峰值均值更及时反映当前战力。
- `calc_getPeakAverageDamage()` 已废弃，仅作兼容别名，内部委托给 `calc_getRecentAverageDamage(3)`。

### 3.4 激光折射规则

- 激光碰到左/右墙壁时，X 方向速度取反（镜面反射）。
- 激光碰到带护盾敌人时，触发折射任务，消耗 `bounce` 层数。
- 折射最大深度由 `recipe.bounce` 控制，防止无限递归。

## 4. 禁止行为

- **严禁**在 `damage_calc.js` 或 `collision.js` 中直接操作 DOM 或调用 `audio`，这两个文件是纯计算模块，所有副作用必须通过 `EventBus` 事件或返回值传递给调用方。
- **严禁**在词条 Hook 方法中调用其他词条 Hook（防止循环触发），`thunder_scatter` 已有 `isExtraChain` 标志作为保护，新增词条必须遵循同样的防循环机制。
- **严禁**在 `combat_damageEnemy()` 之外直接调用 `enemy.takeDamage()`，所有伤害必须经过完整的伤害管线（含 DDA 记录和词条 Hook）。
- **严禁**删除或绕过 `combat_recordDamage()` 调用，DDA 系统依赖完整的伤害历史数据。

## 5. 详细设计文档索引

- 函数级索引：[auto_index/src_combat_system_js_index.md](auto_index/src_combat_system_js_index.md)
- 属性系统：[attribute_index.md](attribute_index.md)
- 符文词条：[runeword_index.md](runeword_index.md)
- 性能规范：[performance.md](performance.md)
## 2026-06-22 清场统计与 Boss 狂暴阈值

- 清空敌人、清场抽奖、清场后 projectile 清理，统一以 `calc_isEnemyInsideCombatWalls()` / `phase_isEnemyClearable()` 的围墙 AABB 相交口径统计；Boss 在围墙内必须计入，顶部墙外普通敌人不计入。
- Boss 狂暴阈值统一读取 `CONFIG.balance.bossEnrageHpRatio`，当前为 `0.2`。破绽延后狂暴、狂暴符文掉落、`combat_checkBossPhaseChange()` 都必须使用同一阈值。
- 穿透后续命中在 `combat_damageEnemy()` 中追加轻量冲击波、3 个 spark 和 `PIERCE!` 浮字；该效果有 `@perf-impact` 标记并依赖既有 `shockwaveLimit` / `sparkLimit` 预算。
