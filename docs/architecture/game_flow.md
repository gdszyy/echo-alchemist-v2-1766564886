# 游戏主流程阶段说明 (Game Flow Phases · Ver 11.1)

> **Status**: `Done / Current`（更新于 `2026-12-07` · Ver 11.1 基线）
> 本文档定义 `Echo Alchemist V2` 普通 20 回合标准局的核心循环与阶段流转，不包括真理之书、试炼场等辅助模式。详细系统规格见 [`docs/design/v11_architecture_and_systems.md`](../design/v11_architecture_and_systems.md)。

## 阶段概览 (Phases Overview)

```mermaid
graph TD
    A["回合开始解析 round-start resolver"] -->|首个遗物 / 掉落奖励| B["遗物选择 phase-relic"]
    A -->|R2+ 回合整备| W["工坊调度三选一（研磨 / 倍率熔炉 / 破绽符文）"]
    B -->|新弹珠包| G0["纯 2D 物理摇奖机 gacha_ceremony"]
    W -->|选研磨| G0
    G0 -->|向下运镜转场| C["研磨钉盘 gathering"]
    C -->|首包或新建弹匣| S["炼成实弹预演 bullet_showcase"]
    C -->|已有旧弹匣| R["子弹替换 selection · 未入选自动入库存"]
    W -->|选倍率熔炉| P["纯 2D 物理 11 槽 Plinko 熔炉 + 进化对比面板"]
    W -->|选破绽符文| D["战斗阶段 combat"]
    S --> D
    R --> D
    P --> D
    D -->|敌阵清空 / 回合推进| A
    D -->|防线击破| E["游戏结束 gameover"]
```

---

## 1. 回合开始解析与工坊调度 (Round-Start Resolver & Dispatch)
- **描述**：统一结算 `pendingRoundStartRewards` 登记的遗物、弹珠包与回合奖励；普通局 R2+ 弹出移动端三选一工坊整备（研磨 3 枚新弹珠 / 炼金倍率熔炉 / 克制章节首领破绽符文 +1 SP），并附带持久「📦 弹药库」入口。
- **核心入口**：`sys_queueRoundStartReward()`、`sys_startRoundStartResolver()`、`sys_continueRoundStartResolver()`、`ui_showNormalWorkshopDispatch()`。

## 2. 遗物解锁与纯 2D 物理摇奖机 (Relic Pool & Gacha Machine)
- **描述**：遗物解锁决定弹珠池构成；进入研磨前打开全屏物理摇奖机（[`src/ui/gacha_ceremony.js`](../../src/ui/gacha_ceremony.js)），40 颗真实刚体弹珠（未解锁稀有属性恰含 1 颗发光奇迹金珠 = 2.5% 物理出球率）经搅拌桨碰撞并从底部物理滑门落出 3 枚结果珠，随后以向下运镜滑入钉盘，并将物理结果实时写回 `workshopState.marbleTypes` / `marbleQueue`。

## 3. 研磨阶段 (Gathering Phase)
**阶段标识**：`gathering`
- **描述**：玩家投掷 3 枚 M3 复合视觉弹珠碰撞钉盘收集/变异属性。支持温和 3D 倾台微调（陀螺仪 / 滑条 / 键盘，`tiltGravityScale: 0.16`、`tiltPegDeflectImpulse: 0.36`）、中下段随机连射槽、钉盘编辑、符文灌注与常亮可用的「钉盘商店」。历史正态分布热力图（`_drawDropHeatmap`）、轨迹回放与「瞄准增幅钉/连射槽」已于 Ver 11 移除。
- **核心函数**：`workshop_startPack()`、`phase_gathering_initPachinko()`、`phase_gathering_update()`、`spawn_dropBall()`。

## 4. 炼成实弹预演、子弹替换与持久化库存 (Showcase, Replace & Ammo Vault)
- **实弹预演**（[`src/ui/bullet_showcase.js`](../../src/ui/bullet_showcase.js)）：研磨结算后以旋转后坐力黄铜炮台实弹试射晶石靶标，展示 M3 复合属性效果与左下角铭牌。
- **子弹替换与持久库存**（[`src/ui_system.js`](../../src/ui_system.js) `ui_renderReplaceAmmoUI`、[`src/combat/ammo_vault.js`](../../src/combat/ammo_vault.js)）：双行 3 列可滚动防裁切卡片选择出战 3 槽，所有换下/未入选子弹自动存入弹药库存（上限 18 枚，跨回合持久保存）。

## 5. 纯 2D 物理倍率熔炉 (Plinko Multiplier Fusion)
- **描述**：全屏挂载于 `document.body`（[`src/plinko_fusion.js`](../../src/plinko_fusion.js)、[`src/ui/plinko_fusion_ui.js`](../../src/ui/plinko_fusion_ui.js)），优先从弹药库存挑选副弹拆解为属性珠，在 10 行 55 钉 + 11 动态随机突变倍率槽（`×0~×4`）+ 12 道物理金属隔板的 2D 刚体台面上滚落；结算播放属性球螺旋合入与「原形态 ━━▶ 新形态 / 原属性 → 新属性」进化对比面板。

## 6. 战斗阶段 (Combat Phase)
**阶段标识**：`combat`
- **描述**：底部像素黄铜炮台与散射堆叠备弹、原生顶栏（`R{n}/20` + 首领破绽图标 + 伤害抽屉入口）与右下 2×2 像素技能区。战斗具备弹道可达性守卫（[`src/combat/trajectory_guard.js`](../../src/combat/trajectory_guard.js)：水平空带死弹首帧消除、长循环自动加速）、大额伤害慢动作、1 位半透明小号血量小数与纯色 `-N` 伤害飘字。
- **核心函数**：`phase_startCombatPhase()`、`phase_combat_update()`、`combat_fireNextShot()`、`combat_reportDamage()`、`phase_finalizeRound()`。
