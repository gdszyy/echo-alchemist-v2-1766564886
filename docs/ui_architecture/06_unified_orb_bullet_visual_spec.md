# Ver 15.1 弹珠金属质感与高饱和特效统一单引擎视觉规格

> **文档状态**：Ver 15.1 定稿（已全链落地并通过量化门禁）
> **核心模块**：`src/render/marble_craft_renderer.js`、`src/render/composite_ammo_visuals.js`
> **关联验证**：`tests/validate_v151_unified_orb_vfx.mjs`

---

## 1. 痛点溯源与设计目标

### 1.1 用户核心痛点
> 「同时你需要在弹珠的金属发光质感和目前的高饱和子弹质感之间找到一个统一且兼容的版本。高饱和版本多元素融合逻辑完善，但是每种元素的质感只能说差强人意。金属单弹珠感优秀，但是本身太暗了，同时缺少特效，导致辨识度不足。你不能同时用这两种，你需要统一。」

### 1.2 旧版双引擎割裂根因诊断
1. **`marble_craft_renderer.js`（旧 Ver 14.1 金属单珠）**：
   - 外环过厚（`bezelRatio = 0.17~0.24`，最高吞噬 42% 球体面积），且金属色阶末端跌入近黑（`#0e131b` / `#2e1065` / `#78350f`）；
   - 球芯叠了三层压暗（`#06080f` 径向底色 + `rgba(4,6,14,0.78)` 深内槽 + `rgba(2,4,10,0.72)` 暗部阴影），导致整体发乌；
   - `MARBLE_VISUAL_PALETTE` 部分元素明度/饱和度严重不足（如 `explosive.mid=#9a3412` V=0.60、`venom.mid=#16a34a` V=0.64、`echo.mid=#64748b` S=0.27/V=0.55、`rainbow.mid=#c084fc` S=0.48）；
   - 无多元素融色内核、无单珠外环微特效，导致分馏仪/钉盘/熔炉单珠一眼辨识度不足。
2. **`composite_ammo_visuals.js`（旧 Ver 13.2 复合子弹）**：
   - 球体本体独立绘制扁平单/线性渐变，缺乏锻造金属环、品阶工艺递升与琉璃通透层次；
3. **消费者冗余叠画**：
   - `hud.js`（`_drawCombatDockMarbleFrame`）、`bullet_showcase.js`（炮膛装填弹）、`board_render.js`（`pxDrawBall`）被迫在同一坐标先后调用 `drawMetallicMarble` 与 `drawCompositeAmmo`，造成双份渲染开销、高光打架、金属环被覆盖发糊。

---

## 2. 统一单引擎三层合一架构

```mermaid
flowchart TB
    subgraph CORE["底层唯一核心引擎：src/render/marble_craft_renderer.js"]
        direction TB
        L1["Layer 1-2: 世界锁定接触投影 + 品阶星辉/元素自发光外晕"]
        L2["Layer 3: 5档提亮锻造金属外环 (环厚 r*0.14~0.19，核径占比 81%~86%)"]
        L3["Layer 4-5: 高饱和自发光琉璃核心 (单元素刻纹 / 多元素融合涡流扇区+发光脉络)<br/>仅此层内部执行一次 ctx.rotate(rot) 并立即 restore"]
        L4["Layer 6-8: 世界锁定轻透体积影 + 右下反光月牙 + 5档左上主高光/星芒 + 金属收边"]
        L5["Layer 9: 单弹珠内置精炼微特效 (r >= 6 && opts.vfx !== false)"]
        L1 --> L2 --> L3 --> L4 --> L5
    end

    subgraph COMP["上层复合特效引擎：src/render/composite_ammo_visuals.js"]
        direction TB
        C1["drawCompositeAmmo(ctx, recipe, opts)<br/>提取严格保真属性 + 加权多元素列表"]
        C2["调用 drawUnifiedOrb(..., vfx: false)<br/>100% 复用唯一金属+琉璃核心本体"]
        C3["叠加完整多元素外围与内核特效 + 8大超凡精炼形态 Ⅰ-Ⅲ 阶"]
        C1 --> C2 --> C3
    end

    subgraph CONSUMERS["全站零叠画消费者规范"]
        direction LR
        U1["完整 recipe 场景 → 仅调一次 drawCompositeAmmo<br/>hud.js / bullet_showcase.js / bullet_card.js / ammo_token.js / launcher_render.js"]
        U2["单珠与钉盘实体 → 仅调一次 drawUnifiedOrb / drawMetallicMarble<br/>board_render.js / entities.js / render_system.js / gacha_ceremony.js / plinko_fusion_ui.js"]
    end

    CORE -->|"单引擎委托 (vfx:false)"| COMP
    COMP --> U1
    CORE -->|"单引擎直出 (vfx:true)"| U2
```

### 2.1 三大硬约束
1. **单引擎唯一事实源**：`composite_ammo_visuals.js` 必须直接导入并调用 `marble_craft_renderer.js` 的 `drawUnifiedOrb`，严禁保留任何独立球体本体渐变绘制逻辑。
2. **全站零冗余叠画**：严禁在任何消费者中于同一坐标同时调用 `drawMetallicMarble`/`drawUnifiedOrb` 与 `drawCompositeAmmo`。
3. **世界光照绝对锁死**：`ctx.rotate(rot)` 在核心渲染器中仅出现一次、严格包裹内部琉璃涡流/元素刻纹并立即 `ctx.restore()`；左上主高光、十字星芒、右下反光月牙与底部投影 100% 锁定世界坐标系。

---

## 3. 5 档提亮锻造金属外环规格（`MARBLE_TIER_SPEC`）

外环厚度由旧版 `r * 0.17~0.24` 收束至 **`r * 0.14~0.19`**，为内部高饱和自发光琉璃核心释放 **`81%~86%`** 视觉直径；同时全面提亮金属渐变暗端，消除黑壳闷暗感：

| 品阶 ID | 中文名 | 自带层数 | 环厚比例 (`bezelRatio`) | 琉璃核径占比 | 金属质感命名 | 渐变色阶 (`ringStops`) | 世界锁定高光工艺 |
|---|---|---|---|---|---|---|---|
| `common` | 普通 | 1 | `0.140` | `86.0%` | 亮银锻铁 | `#f8fafc → #cbd5e1 → #7d8ea3 → #475569` | 亮白斜切弧 + 柔和椭圆主高光 |
| `rare` | 稀有 | 2 | `0.150` | `85.0%` | 亮蓝秘银 | `#ffffff → #bae6fd → #60a5fa → #2563eb` | 锐利冷光斜切弧 + 抛光主高光 |
| `epic` | 史诗 | 3 | `0.165` | `83.5%` | 亮紫鎏金 | `#fff5ff → #f0abfc → #b45dff → #6d28d9` | 内嵌耀金细丝环 + 双点镜面反光 |
| `legendary` | 传说 | 4 | `0.180` | `82.0%` | 耀金皇室赤金 | `#ffffff → #fef08a → #fbbf24 → #d97706` | 4 向皇室铆钉 + 左上十字星芒高光 |
| `transcendent` | 超凡 | 5 | `0.190` | `81.0%` | 星辉虹金 | `#ffffff → #fef08a → #f472b6 → #67e8f9 → #a855f7` | 6 点星冠铆钉 + 旋转棱镜刻面 + 双星辉边光 |

---

## 4. 全元素高饱和自发光色阶量化对比（`MARBLE_VISUAL_PALETTE`）

所有非白胚元素均升级为 4 级通透自发光色阶（`core` 炽亮白核 + `lit` 亮彩 + `mid` 高饱和纯色中域 + `deep` 透亮暗彩底 + `emissive` 强烈内发光辉），且全部严格满足 **`HSV Saturation ≥ 0.65` 且 `HSV Value ≥ 0.80`**（旧版共有 6 项不达标，现 18/18 项 100% 达标）：

| 元素 Key | 语义色相 | 旧 `mid` (S / V) | Ver 15.1 `mid` (S / V) | 炽亮 `core` | 透亮 `deep` | 改善结论 |
|---|---|---|---|---|---|---|
| `damage` | 赤红 | `#dc2626` (0.83 / 0.86) | `#ff3333` (**0.80 / 1.00**) | `#fff5f5` | `#991111` | 明度 +14%，零发黑 |
| `bounce` | 弹力粉 | `#ec4899` (0.70 / 0.93) | `#ff3fa4` (**0.75 / 1.00**) | `#fff2f8` | `#9e135e` | 饱和/明度双满格 |
| `pierce` | 穿甲紫 | `#9333ea` (0.78 / 0.92) | `#a842ff` (**0.74 / 1.00**) | `#faf5ff` | `#58149c` | 紫晶透亮感显著提升 |
| `pyro` | 烈焰橙 | `#ea580c` (0.95 / 0.92) | `#ff6a14` (**0.92 / 1.00**) | `#fffbd6` | `#a82905` | 熔岩炽热核心提亮 |
| `cryo` | 寒冰青 | `#06b6d4` (0.97 / 0.83) | `#14e0ff` (**0.92 / 1.00**) | `#f0ffff` | `#076896` | 冰晶明度 +17% |
| `lightning` | 雷霆黄(唯一黄) | `#eab308` (0.97 / 0.92) | `#ffda1a` (**0.90 / 1.00**) | `#ffffff` | `#9e6b04` | 高压电黄峰值明度 |
| `venom` | 剧毒绿 | `#16a34a` (0.86 / **0.64 ✗**) | `#1ee85b` (**0.87 / 0.91 ✓**) | `#ebfff1` | `#0c6b2a` | 根治暗绿，V +0.27 |
| `scatter` | 琥珀金 | `#d97706` (0.97 / 0.85) | `#ffa214` (**0.92 / 1.00**) | `#fffbeb` | `#9c4b05` | 明度 +15% |
| `laser` | 激光天蓝 | `#0284c7` (0.99 / **0.78 ✗**) | `#1eb2ff` (**0.88 / 1.00 ✓**) | `#ffffff` | `#085199` | 根治暗蓝，V +0.22 |
| `explosive` | 高爆炽橙红 | `#9a3412` (0.88 / **0.60 ✗**) | `#ff4814` (**0.92 / 1.00 ✓**) | `#fff8b3` | `#871808` | 根治泥褐，V +0.40 |
| `echo` | 星辉靛蓝 | `#64748b` (**0.27 / 0.55 ✗**) | `#4d82ff` (**0.70 / 1.00 ✓**) | `#ffffff` | `#1e3a8a` | 根治死灰，S +0.43 / V +0.45 |
| `resonance` | 共鸣耀金 | `#d97706` (0.97 / 0.85) | `#ffba1a` (**0.90 / 1.00**) | `#fffdf0` | `#8f5205` | 明度 +15% |
| `overcharge` | 过载电蓝 | `#3b82f6` (0.76 / 0.96) | `#2e86ff` (**0.82 / 1.00**) | `#ffffff` | `#123d99` | 高压蓝电质感更锐利 |
| `wind` | 疾风翡翠青 | `#14b8a6` (0.89 / **0.72 ✗**) | `#14e8c4` (**0.91 / 0.91 ✓**) | `#f0fffc` | `#086e5d` | 根治暗青，V +0.19 |
| `flying_sword` | 飞剑湛青 | `#0ea5e9` (0.94 / 0.91) | `#24c8ff` (**0.86 / 1.00**) | `#ffffff` | `#0a588a` | 寒锋通透感拉满 |
| `rainbow` | 彩虹霓虹紫 | `#c084fc` (**0.48 ✗** / 0.99) | `#cf4aff` (**0.71 / 1.00 ✓**) | `#ffffff` | `#4c1d95` | 根治发粉发灰，S +0.23 |
| `matryoshka` | 嵌套洋红 | `#a21caf` (0.84 / **0.69 ✗**) | `#e633ff` (**0.80 / 1.00 ✓**) | `#fff2ff` | `#781087` | 根治暗紫，V +0.31 |
| `miracle` | 奇迹星辉金 | `#f59e0b` (0.96 / 0.96) | `#ffc414` (**0.92 / 1.00**) | `#ffffff` | `#8f5404` | 星辉耀金满明度 |
| `white` / `normal` | 珍珠白胚 | `#94a3b8` (0.20 / 0.72) | `#dbeafe` (0.14 / 1.00) | `#ffffff` | `#64748b` | 告别沉闷铅灰，保持纯净白胚定位 |

---

## 5. 多元素融合核心与单珠精炼微特效

### 5.1 多元素琉璃涡流融合（`extractOrbElements` + `_drawMultiElementCore`）
- 支持通过 `opts.elements: [{key, weight}]`、`opts.recipe` 或 `opts.buffs` 自动解析最多 3 种主导属性并按权重排序；
- **单元素（`elements.length <= 1`）**：绘制纯净高饱和自发光琉璃核 + 随 `rot` 缓慢自转的精细元素刻纹（火舌旋纹/六棱冰晶/雷电裂隙/毒液气泡/风旋流/十字剑芒/穿甲菱锋/散射三叉/棱镜折射面等）；
- **多元素融合（`elements.length >= 2`）**：按属性权重比例绘制 2–3 个曲面涡流琉璃扇区（每个扇区独立径向高饱和渐变），扇区间以双层炽亮发光脉络分界线勾勒，中心凝聚融合炽白晶核；
- 严格继承 Ver 13.2 属性保真原则：已编译数字配方严禁因残留 `_marbleType` 伪造未持有属性。

### 5.2 单弹珠内置精炼微特效（`r >= 6 && opts.vfx !== false`）
在分馏仪、钉盘、接球轨、熔炉等仅传单个 `type` 或实时 `buffs` 的场景，球体外圈默认叠加轻量化、零重度 `shadowBlur` 的属性辨识微特效（当 `drawCompositeAmmo` 内部调用 `drawUnifiedOrb` 时显式传 `vfx: false` 防止重叠）：
- `pyro`：暖橙辉晕 + 3 颗跃动上升火星；
- `cryo`：6 点外绕冰晶芒角缓慢旋动；
- `lightning`：2 道细锐黄白锯齿微电弧；
- `venom`：荧光绿能量边 + 3 颗上浮毒液泡；
- `wind`：翡翠青双旋流弧；
- `flying_sword`：微缩悬剑尖绕核游弋；
- `damage`：4 向赤红能量棱芒；
- `pierce`：紫晶破甲环 + 双尖晶簇；
- `bounce`：粉金双弹性波弧；
- `laser`：青蓝聚能镜环 + 4 向微准星；
- `scatter` / `explosive` / `overcharge` / `echo` / `rainbow` / `matryoshka` / `miracle`：对应三联微珠 / 赤金警示虚环 / 蓝白电浆节点 / 靛蓝声波弧 / 六色棱环 / 嵌套微珠 / 星辉双环与彩芒。

---

## 6. 全站冗余叠画消除清单

| 文件 | 旧实现问题 | Ver 15.1 统一单引擎重构方案 |
|---|---|---|
| `src/render/marble_craft_renderer.js` | 厚黑金属环、暗沉色盘、无多元素融色、无单珠微特效 | 新增导出 `drawUnifiedOrb` + `extractOrbElements`（`drawMetallicMarble` 1:1 委托）；5 档亮金环 `0.14~0.19r`；全元素高饱和自发光色盘；多元素琉璃涡流；单珠精炼微特效 |
| `src/render/composite_ammo_visuals.js` | 独立绘制扁平/纯渐变球芯，与金属弹珠完全割裂 | 导入并直接调用 `drawUnifiedOrb(..., vfx: false)` 绘制全部弹体核心（含穿透紫锻造矛锋/飞剑剑体镶嵌统一琉璃核）；上层保留完整多元素外环与 8 大超凡特效，补强过载紫电、激光准星与套娃内嵌核 |
| `src/ui/hud.js` | `_drawCombatDockMarbleFrame` 同坐标双调 `drawMetallicMarble` + `drawCompositeAmmo` + 重复手绘高光 | 移除 `drawMetallicMarble` 调用与手绘高光，每槽/散射子珠仅调一次 `drawCompositeAmmo`（保留 `resolveMarbleTier` 导入） |
| `src/ui/bullet_showcase.js` | 炮膛同时叠画 `drawMetallicMarble` + `0.72` 透明 `drawCompositeAmmo`，槽口徽记缺失复合特效 | 全面移除 `drawMetallicMarble` 调用，炮膛备弹、散射编队与底部 N 槽徽记全部单次调用 `drawCompositeAmmo` |
| `src/pixel/board_render.js` | `pxDrawBall` 叠画半透明 `drawCompositeAmmo` 尾影 + `drawMetallicMarble` + 手绘圆点 | 保留 `PEG_RAMP` 与 `export { drawCompositeAmmo }` 兼容引用，`pxDrawBall` 重构为单次调用 `drawUnifiedOrb(..., buffs, vfx: true)` |
| `src/entities.js` | `DropBall.draw` 调用旧暗球 + 零散手绘冰/雷/风补丁（缺火/毒/穿/弹/散/剑特效） | `DropBall.draw` 重构为单次调用 `drawUnifiedOrb(..., buffs, vfx: true)`，透传完整实时多元素融合与全属性微特效 |
| `src/render_system.js` | 接球轨入槽弹珠调用旧暗哑 `drawMetallicMarble` | 入槽弹珠改为单次调用 `drawUnifiedOrb(..., recipe, buffs, vfx: true)`，与钉盘→接球轨→试车台→战斗底栏视觉 100% 连贯 |
