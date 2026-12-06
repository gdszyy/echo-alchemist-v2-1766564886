# src/entities.js 函数索引

> code-indexer 2.3.0 | 总行数: 5637 | 函数数: 123 | 语言: javascript
> Source SHA256: `c8fd72eaa13e4b6cb7f1693dfbb22641a453a1734b88d5b0f5074d3a724e4b2f`
> **本文件由 code-indexer 脚本自动生成，严禁手动编辑。**

**巨型函数警告**: 本文件包含 5 个超过 200 行的函数。

## 模块导航 (@section)

> AI 定位顺序：先搜索模块锚点，再在该模块的函数范围内搜索具体函数；索引不固化行号。

| 模块 | 职责 | 函数范围 | 函数数 | 定位锚点 |
|------|------|----------|--------|----------|
| `peg_shadow_and_transform` | 软阴影与碰撞旋转变换初始化 | `draw` → `searchForTarget` | 41 | `@section:peg_shadow_and_transform` |
| `son_sword_state_machine` | 子剑状态机：冲刺/悬停/回收分支 | `update` → `endAiming` | 22 | `@section:son_sword_state_machine` |
| `charge_shot_audio` | 玩家蓄力发射开始音效（高频 800Hz，区别于敌人预警 200Hz） | `canFire` → `checkPickup` | 18 | `@section:charge_shot_audio` |

## 函数列表

> 定位方式：先按“模块”搜索 `@section`，再在源文件中搜索函数名。

| 模块 | 函数名 | 类型 | 签名 | 备注 |
|------|--------|------|------|------|
| `（未分组）` | setAudioProvider | function | `setAudioProvider(provider)` |  |
| `（未分组）` | MarbleDefinition | class | `MarbleDefinition()` |  |
| `（未分组）` | constructor | method | `constructor(type)` |  |
| `（未分组）` | normalizeRuneSlots | method | `normalizeRuneSlots()` |  |
| `（未分组）` | getRuneSlotCollected | method | `getRuneSlotCollected()` |  |
| `（未分组）` | canFuseRune | method | `canFuseRune()` |  |
| `（未分组）` | getName | method | `getName()` |  |
| `（未分组）` | getColor | method | `getColor()` |  |
| `（未分组）` | SpecialSlot | class | `SpecialSlot()` |  |
| `（未分组）` | constructor | method | `constructor(x, y, x2, y2, type, options = {})` |  |
| `（未分组）` | update | method | `update(timeScale = 1)` |  |
| `（未分组）` | tryActivate | method | `tryActivate(session)` |  |
| `（未分组）` | getLaunchDirection | method | `getLaunchDirection()` |  |
| `（未分组）` | draw | method | `draw(ctx)` |  |
| `（未分组）` | FortuneWheel | class | `FortuneWheel()` |  |
| `（未分组）` | constructor | method | `constructor(game)` |  |
| `（未分组）` | spin | method | `spin(x, y, collectedAttributes, callback, random = Math.random)` |  |
| `（未分组）` | update | method | `update(timeScale)` |  |
| `（未分组）` | getCurrentSlice | method | `getCurrentSlice()` |  |
| `（未分组）` | finalizeResult | method | `finalizeResult()` |  |
| `（未分组）` | draw | method | `draw(ctx)` |  |
| `（未分组）` | GhostPeg | class | `GhostPeg()` |  |
| `（未分组）` | constructor | method | `constructor(x, y, type, level)` |  |
| `（未分组）` | update | method | `update(timeScale)` |  |
| `（未分组）` | draw | method | `draw(ctx)` |  |
| `（未分组）` | TriangleSideWheel | class | `TriangleSideWheel()` |  |
| `（未分组）` | constructor | method | `constructor(x, y, side, game)` |  |
| `（未分组）` | spin | method | `spin(callback, random = Math.random)` |  |
| `（未分组）` | getCurrentSlice | method | `getCurrentSlice()` |  |
| `（未分组）` | update | method | `update(timeScale)` |  |
| `（未分组）` | draw | method | `draw(ctx)` |  |
| `（未分组）` | Peg | class | `Peg()` |  |
| `（未分组）` | constructor | method | `constructor(x, y, type = 'normal')` |  |
| `（未分组）` | getColor | method | `getColor()` |  |
| `（未分组）` | upgrade | method | `upgrade()` |  |
| `（未分组）` | drawShadow | method | `drawShadow(ctx, lightPos, lightRadius)` |  |
| `（未分组）` | resetLight | method | `resetLight()` |  |
| `（未分组）` | resetCooldown | method | `resetCooldown()` |  |
| `（未分组）` | calculateLight | method | `calculateLight(sourcePos, lightRadius)` |  |
| `（未分组）` | hit | method | `hit(impactSpeed = 5)` |  |
| `（未分组）` | drawBarrierPeg | method | `drawBarrierPeg(ctx, color, isLit)` |  |
| `（未分组）` | drawAssimilationHalo | method | `drawAssimilationHalo(ctx, baseRadius)` |  |
| `peg_shadow_and_transform` | draw | method | `draw(ctx, baseRadius, tilt = {x:0, y:0})` | ⚠️ 巨型函数，见下方内部节点 |
| `peg_shadow_and_transform` | drawPegPlate | arrow | `drawPegPlate(radius)` |  |
| `peg_shadow_and_transform` | drawSwordPeg | method | `drawSwordPeg(ctx, r, isLit)` |  |
| `peg_shadow_and_transform` | drawWindPeg | method | `drawWindPeg(ctx, r, isLit)` |  |
| `peg_shadow_and_transform` | drawCryoPeg | method | `drawCryoPeg(ctx, r, isLit)` |  |
| `peg_shadow_and_transform` | drawPyroPeg | method | `drawPyroPeg(ctx, r, isLit)` |  |
| `peg_shadow_and_transform` | drawBouncePeg | method | `drawBouncePeg(ctx, r, isLit)` |  |
| `peg_shadow_and_transform` | drawPiercePeg | method | `drawPiercePeg(ctx, r, isLit)` |  |
| `peg_shadow_and_transform` | drawScatterPeg | method | `drawScatterPeg(ctx, r, isLit)` |  |
| `peg_shadow_and_transform` | drawDamagePeg | method | `drawDamagePeg(ctx, r, isLit)` |  |
| `peg_shadow_and_transform` | drawLaserPeg | method | `drawLaserPeg(ctx, r, isLit)` |  |
| `peg_shadow_and_transform` | drawPinkPeg | method | `drawPinkPeg(ctx, r, isLit)` |  |
| `peg_shadow_and_transform` | drawResonancePeg | method | `drawResonancePeg(ctx, r, isLit)` |  |
| `peg_shadow_and_transform` | drawVenomPeg | method | `drawVenomPeg(ctx, r, isLit)` |  |
| `peg_shadow_and_transform` | drawLayoutRoleStyle | method | `drawLayoutRoleStyle(ctx, r)` |  |
| `peg_shadow_and_transform` | drawLevelPips | method | `drawLevelPips(ctx, r)` |  |
| `peg_shadow_and_transform` | update | method | `update()` |  |
| `peg_shadow_and_transform` | DropBall | class | `DropBall()` |  |
| `peg_shadow_and_transform` | constructor | method | `constructor(x, y, marbleDef, session)` |  |
| `peg_shadow_and_transform` | getBuffState | method | `getBuffState()` |  |
| `peg_shadow_and_transform` | _getPegTriggerKey | method | `_getPegTriggerKey(peg)` |  |
| `peg_shadow_and_transform` | canScorePeg | method | `canScorePeg(peg)` |  |
| `peg_shadow_and_transform` | markScoredPeg | method | `markScoredPeg(peg)` |  |
| `peg_shadow_and_transform` | handlePegInteraction | method | `handlePegInteraction(peg, game)` | ⚠️ 巨型函数，见下方内部节点 |
| `peg_shadow_and_transform` | update | method | `update(pegs, slots, width, height, timeScale, tilt = {x:0, y:0})` | ⚠️ 巨型函数，见下方内部节点 |
| `peg_shadow_and_transform` | stopSound | method | `stopSound()` |  |
| `peg_shadow_and_transform` | draw | method | `draw(ctx)` | ⚠️ 巨型函数，见下方内部节点 |
| `peg_shadow_and_transform` | _drawBaseBall | method | `_drawBaseBall(ctx, r, cLight, cDark)` |  |
| `peg_shadow_and_transform` | _drawHighlight | method | `_drawHighlight(ctx, r)` |  |
| `peg_shadow_and_transform` | SwordQi | class | `SwordQi()` |  |
| `peg_shadow_and_transform` | constructor | method | `constructor(x, y, velocity, width)` |  |
| `peg_shadow_and_transform` | update | method | `update(timeScale, enemies, game)` |  |
| `peg_shadow_and_transform` | draw | method | `draw(ctx)` |  |
| `peg_shadow_and_transform` | SlashAnim | class | `SlashAnim()` |  |
| `peg_shadow_and_transform` | constructor | method | `constructor(x, y, angle, scale=1, color='#0ea5e9')` |  |
| `peg_shadow_and_transform` | update | method | `update(timeScale)` |  |
| `peg_shadow_and_transform` | draw | method | `draw(ctx)` |  |
| `peg_shadow_and_transform` | SonSword | class | `SonSword()` |  |
| `peg_shadow_and_transform` | constructor | method | `constructor(x, y, mother, level, config, startDelay = 0, combatHost = null)` |  |
| `peg_shadow_and_transform` | addTarget | method | `addTarget(enemy)` |  |
| `peg_shadow_and_transform` | searchForTarget | method | `searchForTarget(enemies)` |  |
| `son_sword_state_machine` | update | method | `update(timeScale, enemies, game)` | ⚠️ 巨型函数，见下方内部节点 |
| `son_sword_state_machine` | recordTrail | method | `recordTrail()` |  |
| `son_sword_state_machine` | handleHit | method | `handleHit(enemy, game)` |  |
| `son_sword_state_machine` | stickToEnemy | method | `stickToEnemy(enemy, game)` |  |
| `son_sword_state_machine` | triggerRecall | method | `triggerRecall(targetPos)` |  |
| `son_sword_state_machine` | draw | method | `draw(ctx)` |  |
| `son_sword_state_machine` | CloneSpore | class | `CloneSpore()` |  |
| `son_sword_state_machine` | constructor | method | `constructor(startX, startY, targetX, targetY, onLandCallback)` |  |
| `son_sword_state_machine` | update | method | `update(timeScale)` |  |
| `son_sword_state_machine` | draw | method | `draw(ctx)` |  |
| `son_sword_state_machine` | Player | class | `Player()` |  |
| `son_sword_state_machine` | constructor | method | `constructor(game)` |  |
| `son_sword_state_machine` | getPosition | method | `getPosition()` |  |
| `son_sword_state_machine` | updatePosition | method | `updatePosition()` |  |
| `son_sword_state_machine` | update | method | `update(timeScale)` |  |
| `son_sword_state_machine` | updateCharging | method | `updateCharging(timeScale)` |  |
| `son_sword_state_machine` | updateReloading | method | `updateReloading(timeScale)` |  |
| `son_sword_state_machine` | updateOrbitalPhysics | method | `updateOrbitalPhysics(timeScale)` |  |
| `son_sword_state_machine` | triggerReload | method | `triggerReload()` |  |
| `son_sword_state_machine` | startAiming | method | `startAiming(mousePos)` |  |
| `son_sword_state_machine` | updateAiming | method | `updateAiming(mousePos)` |  |
| `son_sword_state_machine` | endAiming | method | `endAiming()` |  |
| `charge_shot_audio` | canFire | method | `canFire()` |  |
| `charge_shot_audio` | draw | method | `draw(ctx)` |  |
| `charge_shot_audio` | calculateDrawPosition | method | `calculateDrawPosition()` |  |
| `charge_shot_audio` | calculateDeformation | method | `calculateDeformation()` |  |
| `charge_shot_audio` | calculatePreviewRotation | method | `calculatePreviewRotation()` |  |
| `charge_shot_audio` | drawBase | method | `drawBase(ctx, pos)` |  |
| `charge_shot_audio` | drawCore | method | `drawCore(ctx, pos, nextAmmo)` |  |
| `charge_shot_audio` | drawOrbitals | method | `drawOrbitals(ctx, pos, recipe)` |  |
| `charge_shot_audio` | drawAimLine | method | `drawAimLine(ctx)` |  |
| `charge_shot_audio` | drawIdleCannon | method | `drawIdleCannon(ctx)` |  |
| `charge_shot_audio` | FieldLootItem | class | `FieldLootItem()` |  |
| `charge_shot_audio` | constructor | method | `constructor(x, y, type)` |  |
| `charge_shot_audio` | update | method | `update(timeScale = 1)` |  |
| `charge_shot_audio` | draw | method | `draw(ctx)` |  |
| `charge_shot_audio` | RuneLoot | class | `RuneLoot()` |  |
| `charge_shot_audio` | constructor | method | `constructor(x, y, runeId)` |  |
| `charge_shot_audio` | draw | method | `draw(ctx)` |  |
| `charge_shot_audio` | checkPickup | method | `checkPickup(playerPos, radius = 30)` |  |

## 巨型函数内部节点 (@section 标记)

### draw

| 节点标记 | 说明 |
|----------|------|
| `@section:peg_base_fill_and_glow` | 基础圆形填充与发光效果 |
| `@section:peg_type_icons` | 各属性钉子专属图标绘制 |
| `@section:peg_border_and_level_pip` | 钉子边框、等级指示器与光照反光 |

### handlePegInteraction

| 节点标记 | 说明 |
|----------|------|
| `@section:peg_audio_feedback` | 钉子属性触发音效路由（mutation→playMagic, upgrade→playPowerup, attribute→playMagic） |

### update

| 节点标记 | 说明 |
|----------|------|
| `@section:particle_emission` | 基于当前属性的粒子拖尾生成 |
| `@section:gravity_and_tilt_physics` | 重力计算与倾斜加速度衰减 |
| `@section:slot_detection` | 底部槽位碰撞检测与属性收集触发 |
| `@section:peg_collision_resolution` | 钉子碰撞解算（增强版物理 + 布局修正） |
| `@section:layout_special_effects` | 布局专属特殊效果（漏斗/菱形/稀疏通道） |
| `@section:attribute_collection` | 属性收集逻辑与实时合成判断 |
| `@section:sparse_channel_charge` | sparse 布局通道蓄力检测 |
| `@section:ghost_peg_collision` | diamond 布局虚影钉子碰撞检测 |

### draw

| 节点标记 | 说明 |
|----------|------|
| `@section:ambient_spotlight` | LAYER 0：环境光晕与混沌闪烁计算 |
| `@section:laser_back_aura` | LAYER 1：激光背光特效 |
| `@section:base_ball_body` | LAYER 2：球体本体绘制（爆破/普通分支） |
| `@section:attribute_overlay` | LAYER 3-4：属性叠加特效（火/冰/雷） |
| `@section:wind_blades` | LAYER 5：风刃环绕特效 |
| `@section:mirror_clone_badge` | LAYER 6：镜像分身标记 |

### update

| 节点标记 | 说明 |
|----------|------|
| `@section:son_sword_target_search` | 节流自动寻敌与目标验证 |
| `@section:son_sword_steering` | 基于角度的转向与移动逻辑 |
