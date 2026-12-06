# Echo Alchemist V2 — Ver 11.1 核心玩法、物理与视觉总设计基线

> **Status**: `Done / Current`（Ver 11.1 基线 · 2026-12-07）
> **Production**: `https://echo-alchemist-production.up.railway.app/`（部署 `f6f0c2c2`）
> **Primary Viewport**: `375×667`（核心零裁切底线）+ `390×844`（主流移动竖屏），普通 20 回合标准局为主线。

---

## 1. 标准局 20 回合核心循环

```mermaid
flowchart TD
    A["开局 / 回合结算"] --> B["遗物三选一（含属性弹珠解锁池）"]
    B --> C["纯 2D 物理炼金摇奖机（40 颗刚体珠 + 1/40 奇迹金珠）"]
    C -->|"向下运镜转场"| D["研磨钉盘（3 枚手牌 + 温和 3D 倾台 + 随机连射槽）"]
    D -->|"首次或新建弹匣"| E["炼成实弹预演（后坐力黄铜炮台 + 晶石靶标）"]
    D -->|"已有旧弹匣"| F["子弹替换对比（3 列防裁切卡 · 未入选自动入库）"]
    E --> G["战斗阶段（像素黄铜炮台 + 轨迹守卫 + 纯色伤害飘字）"]
    F --> G
    G -->|"R2+ 清场整备三选一"| H{"工坊调度"}
    H -->|"1. 研磨新珠"| C
    H -->|"2. 炼金倍率熔炉"| I["纯 2D 物理 11 槽 Plinko 合成（库存优先）+ 进化对比面板"]
    H -->|"3. 破绽克制符文"| G
    I --> G
```

---

## 2. 六大 Ver 10.0–11.1 权威子系统规格

### 2.1 纯 2D 刚体物理炼金倍率熔炉（Plinko Fusion）
- **核心模块**：[`src/plinko_fusion.js`](../../src/plinko_fusion.js)、[`src/ui/plinko_fusion_ui.js`](../../src/ui/plinko_fusion_ui.js)、[`src/styles/plinko_fusion.css`](../../src/styles/plinko_fusion.css)
- **盘面与物理**：
  - 10 行正三角形 55 颗刚体圆钉 + 底部 11 个动态随机突变倍率槽（基底含 `×0~×3`，每轮按局外天赋与随机种子在部分槽位升级突变至最高 `×4` 并以 `★`/`▲` 标记）+ 12 道真实金属隔板与圆顶铜帽。
  - **真物理非脚本**：每帧 3 子步积分（`GRAVITY_Y = 510`、温和侧向倾台重力 `tilt * (108 + magnetMaxBias * 280)`、3D 机台倾角限幅 `±8.5°`、圆钉弹性反射 + 微观表面粗糙度 + 隔板碰撞）；点「瞬间物理结算」同步步进同一物理引擎直至全部弹珠真实落槽。
  - **5 项局外熔炉天赋**（`src/config.js`）：扩口槽位（`slotWiden`）、熔渣回收（`slagSalvage`）、倾台磁场增幅（`magnetBias`）、精华增殖（`essenceClone`）、高倍过载暴击（`critOverload`）。
- **进化对比演出**：
  - 全珠落槽后自动进入 `evolving` 阶段：落槽属性珠螺旋撞入原主弹 → 暗金炼金阵闪光爆发 → 主弹由**原 M3 复合形态**视觉蜕变为**升级后 M3 复合形态** → 滑出「原形态 ━━▶ 新形态」与双栏 `原属性 → 新属性 (+增益)` 对比面板，在 `375×667` 下零裁切呈现。

### 2.2 纯 2D 刚体物理炼金摇奖机（Relic-Gated Gacha）
- **核心模块**：[`src/ui/gacha_ceremony.js`](../../src/ui/gacha_ceremony.js)、[`src/ui/workshop_hud.js`](../../src/ui/workshop_hud.js)
- **遗物解锁池与物理 2.5% 奇迹出货**：
  - 默认基础池为 `white / damage / bounce`，其余元素/特殊属性由局内持有遗物（`RELIC_DB` `unlock_marble`）解锁。
  - 摇奖球舱内置 **40 颗真实 2D 刚体弹珠**：若存在未解锁稀有属性，则恰投入 **1 颗金色封印奇迹珠**（物理单颗出球概率天然 = `1/40 = 2.5%`），其余 39 颗按已解锁池均布。
  - 三叶黄铜搅拌桨物理旋转拍击 + 全对全刚体碰撞 → 底部双扇滑门物理开启 + 机械擒纵间隔依次落出 3 颗真实弹珠 → 点击「⬇ 落入钉盘投掷」执行向上滑出幕布的**向下运镜转场**，并将真实物理出舱的 3 枚弹珠同步写回 `workshopState.marbleTypes` / `marbleQueue`。

### 2.3 持久化弹药库存系统（Ammo Vault）
- **核心模块**：[`src/combat/ammo_vault.js`](../../src/combat/ammo_vault.js)
- **核心规则**：
  - 容量上限 18 枚，随 `sys_saveRunState` / `sys_loadRunState` 跨回合、跨刷新持久化。
  - 子弹替换阶段被换下的旧弹或未入选新弹**不再销毁**，自动归入弹药库存；支持随时在工坊调度页打开「📦 弹药库」检视或无损换装。
  - 倍率熔炉默认优先打开「库存」页签挑选副弹拆珠，确保玩家不牺牲现役 3 槽主力弹匣即可持续锻造升级。

### 2.4 10 大属性复合分层视觉系统（M3 Composite Visuals）
- **核心模块**：[`src/render/composite_ammo_visuals.js`](../../src/render/composite_ammo_visuals.js)，全链路接入 [`src/pixel/ammo_token.js`](../../src/pixel/ammo_token.js)、[`src/pixel/board_render.js`](../../src/pixel/board_render.js)、[`src/pixel/launcher_render.js`](../../src/pixel/launcher_render.js)、[`src/pixel/emplacement_metal.js`](../../src/pixel/emplacement_metal.js)、[`src/pixel/dom_cards.js`](../../src/pixel/dom_cards.js)、[`src/ui/bullet_card.js`](../../src/ui/bullet_card.js)。
- **权威颜色与形态分层契约**：
  1. **伤害加强（`damage`）**：纯红 `#ef4444`，层数越高弹芯红光与裂纹越密。
  2. **穿透（`pierce`）**：紫色 `#a855f7`，尖锐箭头形态；**带穿透即以箭头形态覆盖基础球形**。
  3. **反弹（`bounce`）**：粉色 `#f472b6`；若同时拥有穿透 + 反弹，则箭头底部至尖端呈现**粉 → 紫渐变**。
  4. **闪电（`lightning`）**：金黄 `#facc15`，外围环绕动态折线电弧。
  5. **散射（`scatter`）**：琥珀/褐色 `#d97706`，不改变单弹主色，而在**炮台弹膛与试炼炮座中以多枚堆叠形态**表达散射层数。
  6. **火焰（`pyro`）与冰霜（`cryo`）**：橙焰 `#fb923c` 动态火星粒子、冰蓝 `#67e8f9` 环绕冰晶棱刺，层数越高越强。
  7. **剧毒（`venom`）**：毒绿 `#4ade80` 腐蚀外描边与毒雾微粒。
  8. **回响（`echo`）**：银蓝/紫灰外扩虚影、尾烟与爆裂火星，在研磨钉盘与战斗中一眼可辨。
  9. **激光（`laser`）**：整体叠加青蓝 `#38bdf8` 激光滤镜发光，形态固定为高能光球（内部按反弹/穿透比例渐变）。

### 2.5 炼成实弹预演与战斗节奏守卫
- **炼成实弹预演**（[`src/ui/bullet_showcase.js`](../../src/ui/bullet_showcase.js)）：研磨结算后自动进入高张力实弹舞台，配备可旋转后坐力黄铜炮台、膛口火光、3 枚带实时血条与碎晶爆裂效果的晶石靶标、左下角紧凑铭牌与一键装填按钮。
- **弹道守卫**（[`src/combat/trajectory_guard.js`](../../src/combat/trajectory_guard.js)、[`src/entities/projectile.js`](../../src/entities/projectile.js)）：
  - 水平空带低仰角/低于全敌且无底墙的必然空弹首帧即判 `hopeless` 轻量消散，绝不空耗回合；
  - 可命中但需多次折返的长循环子弹自动拉升至最高 `5.0×` 加速，命中后恢复常速；
  - 保留大额伤害 / 破绽击破子弹时间慢动作（`combat_triggerBigDamageSlowMo`）。
- **数值纯净可读性**：
  - 敌人血量（[`src/render/enemy_status_readout.js`](../../src/render/enemy_status_readout.js)、[`src/pixel/enemy_readouts.js`](../../src/pixel/enemy_readouts.js)）：整数不带小数，残血至多保留 **1 位小数**，小数位以原生 1:1 `3×5` 半透明小字号绘制。
  - 伤害飘字（[`src/spawn_system.js`](../../src/spawn_system.js) `normalizeDamageFloatDisplay`）：剥离「火焰伤害-1」「🔥-2」「解冻☠️4」等文字/emoji 前缀，统一以元素纯色输出 `-N`。

### 2.6 研磨钉盘、倾台与移动端 UI 规范
- **钉盘精简与真实物理**：已彻底移除正态分布热力图（`_drawDropHeatmap`）、历史轨迹回放（`重播轨迹`）及「瞄准增幅钉 / 瞄准连射槽」按钮；连射槽改为中下段随机分布；「钉盘商店」常亮可用；倾台手感温和克制（`tiltGravityScale: 0.16`、`tiltPegDeflectImpulse: 0.36`、3D 倾角 `±7.5°`）。
- **移动全屏零裁切与零顶部留白**：非战斗覆盖页 `padding-top` 收紧为 `8px` 且隐藏 `.regrind-toolbar` 占位；子弹替换卡支持纵向平滑滚动零裁切；`#info-drawer` 展开时固定贴底 `z-index: 9600`、4 标签等分单行、「秒伤 0」单行横排不折行。详细 8 道门禁与 26 项自动化断言见 [`docs/qa/mobile_ui_adversarial_gate.md`](../qa/mobile_ui_adversarial_gate.md)。
