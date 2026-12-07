# Echo Alchemist Ver 13.0 — 技能渐进解锁体系、默认炼金体系与战报图鉴规格书

- Status: `Done / Current`
- Version: `Ver 13.0`
- Owner Modules: `src/config.js`, `src/core.js`, `src/combat_system.js`, `src/game_system.js`, `src/relic_choices.js`, `src/ui/hud.js`, `src/ui/rune_launcher.js`

---

## 1. 设计背景与 Ver 13.0 改造目标

在 Ver 10.0–12.0 中，主动技能栏与符文炼金系统暴露出 4 类结构性体验痛点：

1. **开局技能认知过载**：第 1 回合一进场即塞满 3 个主动技能（`skill_overload_chamber` + 流派奥义 + 白送的 `skill_alchemy_aegis`）并直接附赠 1 SP，新手还没体验基础发射与充能循环就被迫理解 3 个技能。
2. **初始技能数值过强**：旧版 `skill_overload_chamber` 仅耗 1 SP 却同时提供「基础伤害 ×1.5（至少 +2）+ 免费连射 +1 + 主属性 +2」，在前期造成近 3× 单发爆发，挤压了研磨与符文构筑的成长空间。
3. **炼金药剂体系被稀有遗物锁死**：符文合成药剂/合技法术原本藏在传说遗物 `relic_sage_apothecary`（贤者药匣）之后，导致绝大多数对局从未见过炼金炉的核心玩法。
4. **伤害统计与 3×3 符文图鉴信息密度失衡**：伤害统计混杂英文标签（`Shot #N / Total`）、色系未与新版 10 色复合弹珠语义对齐；符文图鉴只列一串符文箭头，玩家无法在 0.3 秒内看懂 3×3 法阵的穿心摆位与材料缺口。

Ver 13.0 通过 **「零技起手 → 首满觉醒单技 → 里程碑三槽成长 + Lv.1–Lv.3 碎片升级」**、**「默认常驻炼金」** 与 **「高对比可视化战报/3×3 图鉴」** 完成一体化重构。

---

## 2. 技能渐进解锁树（Progressive Skill Unlock Tree）

单一事实源位于 `CONFIG.skillProgression`（[src/config.js](../../src/config.js)），由 `combat_getSkillSlotStatus()` 与 `combat_recomputeActiveSkills()`（[src/combat_system.js](../../src/combat_system.js)）统一消费。

```mermaid
flowchart LR
    S0["R1 开局（0 主动技 · 0 SP）<br/>底部展示 ⚡ 蓄能觉醒条"]
    S1["槽 1 · 战术填装（1 SP）<br/>首次技能充能满 100% 觉醒<br/>仅解锁【过载填装】"]
    S2["槽 2 · 流派奥义（2 SP）<br/>R4 / 主属性累计 ≥6 层 / 首领战<br/>按主构筑自动共鸣并可切换"]
    S3["槽 3 · 战术王牌（2–3 SP）<br/>符文词条 / 技能遗物 / 局内商店<br/>（不再白送炼金屏障）"]
    S0 -->|"首次充能满条"| S1
    S1 -->|"达成里程碑"| S2
    S1 -->|"获取外部技能来源"| S3
```

### 2.1 三槽解锁门槛矩阵

| 技能槽 | 定位 | 初始状态 | 解锁条件（`CONFIG.skillProgression.slots`） | 可切换范围 |
| :--- | :--- | :--- | :--- | :--- |
| **槽 1 (`slot1`)** | 战术填装（1 SP） | **未解锁**（`firstSkillChargeUnlocked = false`） | 战斗中首次将技能充能条蓄满 100%（`combat_skillCharge_tryAward()` 发放首点 SP 时自动觉醒） | 固定【过载填装】`skill_overload_chamber` |
| **槽 2 (`slot2`)** | 流派奥义（2 SP） | **未解锁** | 需先觉醒槽 1，且满足任一里程碑：<br/>① `round >= 4`<br/>② 弹匣 + 3×3 符文盘任一主属性累计 `>= 6` 层<br/>③ 已进入或击败首领战（`unlockOnBoss: true`） | 6 大流派奥义（`skill_res_volley / pyro / cryo / lightning / echo / venom`）按最高主属性自动共鸣，支持在技能抽屉自由切换 |
| **槽 3 (`slot3`)** | 战术王牌（2–3 SP） | **未解锁** | 需先觉醒槽 1，且通过 **符文词条 / 技能遗物 / 局内商店** 解锁至少 1 项主动技；原 `skill_alchemy_aegis`（炼金屏障）改为局内商店技能（`shopPrice: 65`），**不再免费白送** | 所有已获得的词条/遗物/商店技能 |

### 2.2 充能与 SP 节奏联动
- **觉醒前（`firstSkillChargeUnlocked === false`）**：R1 开局不发放回合免费 SP，`activeSkills = []`，底部仅展示 `⚡ 蓄能觉醒条（首次充满解锁主动技）`。
- **首次满充能瞬间**：`combat_skillCharge_tryAward()` 发放 1 SP → 置 `firstSkillChargeUnlocked = true` → 锁定本回合 `_lastSpGrantRound = round`（避免同回合重复白送第 2 点 SP）→ 播放炮膛金环蓄能波 + 全屏金闪 + Toast → 立刻重算技能池，**仅解锁 `skill_overload_chamber`**。
- **觉醒后（R2+）**：每回合开局稳定补给 +1 SP，配合发射（+25%）、命中（+5%）、击杀（+20%）、破绽/元素反应（+35%）零衰减充能，形成清晰可控的战术节奏。

---

## 3. 初始技能克制重调与 Lv.1–Lv.3 升级曲线

### 3.1 `skill_overload_chamber`（过载填装）重调前后对比

| 项目 | 旧版（Ver 10–12） | 新版（Ver 13.0） | 设计目的 |
| :--- | :--- | :--- | :--- |
| 消耗 | `1 SP` | `1 SP` | 保持低门槛高频战术操作 |
| 伤害加成 | `×1.5`（至少 `+2`） | **Lv.1 `+1` / Lv.2 `+2` / Lv.3 `+3`**（纯加算） | 取消前期乘算膨胀，与 Ver 12.0 防爆曲线对齐 |
| 连射加成 | `multicast +1`（免费双发） | **移除（`0`）** | 防止 1 SP 直接翻倍弹道与元素触发 |
| 属性注入 | 主属性 `+2`（无则穿刺 `+2`） | **颜色/元素主属性 `+1` 层**（纯白胚则按符文盘主元素或四基础元素镀色 `+1`） | 保留“把白胚镀成属性弹”的直观爽感 |
| 弹射加成 | 无 | **Lv.1–2 `+2` 弹射 / Lv.3 `+3` 弹射** | 增强前期角度规划与清场回弹手感 |

参数定义（`SKILL_DB`）：
```js
params: { damageFlat: 1, damagePerLv: 1, attrBonus: 1, bounceBonus: 2, bounceBonusLv3: 3, particleColor: '#fbbf24' }
```

### 3.2 局内碎片升级曲线（`combat_upgradeSkill(skillId)`）

所有已解锁主动技能均可在战斗「技能树与升级抽屉」（`ui_openMobileSkillGuide()`）中消耗局内碎片（`runFragments`）升级，持久化保存在 `this.skillLevels = { [skillId]: 1 | 2 | 3 }`：

| 等级 | 升级消耗（局内碎片） | 通用技能倍率（`levelMultipliers`） | 过载填装专项效果 | 流派奥义/王牌附加成长 |
| :--- | :---: | :---: | :--- | :--- |
| **Lv.1** | 初始 | `1.00×` | 伤 `+1` · 属性 `+1` · 弹射 `+2` | 基础形态 |
| **Lv.2** | **18 碎片** | `1.30×` | 伤 `+2` · 属性 `+1` · 弹射 `+2` | 目标数/天雷道数/屏障层数 `+1`，易伤 `+8%~10%` |
| **Lv.3** | **36 碎片** | `1.65×` | 伤 `+3` · 属性 `+1` · 弹射 `+3` | 破盾/穿透/击退范围再强化，满级金标 `✨ Lv.3 满级` |

### 3.3 技能视觉特效分级升级
- **过载填装（`combat_playOverloadChamberVFX`）**：炮膛双环金波（`#fbbf24` + 注入属性镀色环）+ 向心旋转双螺旋充能粒子 + 放射镀色高光丝 + 柔和金闪。
- **元素奥义与通用主动技（`combat_playSkillCastVFX` / `combat_playSkillImpactVFX`）**：释放点新增同心蓄能震荡环与高光白芯色散火花；命中目标叠加受击震荡环与主色/白芯放射光丝。
- **药剂碎裂法术（`combat_playPotionShatterVFX`）**：各类形态（`seal / mist_bloom / mark / shard_sigil / collapse_ring / overload_blast`）统一补强高张力色散震荡环与明黄高光火花。
- 以上所有特效严格受 `this.perfQualityLevel`（`high / medium / low`）与现有 `CONFIG.performance` 粒子预算限流，不新增常驻全局对象。

---

## 4. 默认常驻炼金体系（符文合成药剂 / 合技法术）

### 4.1 门锁解除与常驻入口
- `core.js` 与 `game_system.js` 初始化、重开与读档统一将 `this.potionAlchemyUnlocked = true` 设为默认常驻状态。
- `rune_launcher.js` 的 `_ui_isPotionAlchemyUnlocked()` 默认返回 `true`，炼金台顶部「🧪 药剂」页签自 R1 获得符文起即常驻开放；战斗施放入口 `combat_activatePotionSpell()` 同步放开。
- 玩家可将多余或失配的 3 枚符文投入炼金炉，调制**零 SP 消耗、无冷却、仅消耗装药量**的战备药剂法术（含嵌套法阵形态）。

### 4.2 遗物 `relic_sage_apothecary`（贤者药匣）平滑重做
原解锁型遗物改为**炼金强化遗物**，保留原 `id: 'relic_sage_apothecary'` 与美术映射，确保图鉴、遗物池与旧存档零报错：

| 字段 | 旧版 | Ver 13.0 重做版 |
| :--- | :--- | :--- |
| `effect` | `'unlock_potion_alchemy'` | `'enhance_potion_alchemy'` |
| 初始装药与上限 | 无加成 | **`potionBonusCharges: 1`**（每瓶药剂初始装药与上限均 `+1`） |
| 失败/中断碎片返还 | `35%`（基础值） | **`failRefundRatio: 0.75`**（提升至 **75%**） |
| 抽选条件（`relic_choices.js`） | 未解锁且背包可拼配方 | 满足任一条件即可抽到：背包可拼配方 / 持有 `>= 3` 枚符文 / 已有备用药剂或历史炼成记录（空背包仍返回 `'no_potion_materials'` 防废卡） |

---

## 5. 伤害统计（`#tab-damage`）与 3×3 符文图鉴（`#rune-codex-panel`）重构

### 5.1 伤害统计全中文化与 10 色语义统一
`CONFIG.ui.damageStats` 与复合弹珠 / 四维星级卡完全对齐：

| 属性 | 色值 | 属性 | 色值 |
| :--- | :--- | :--- | :--- |
| 弹射 (`bounce`) | `#f472b6`（粉） | 火焰 (`pyro`) | `#fb923c`（橙） |
| 穿透 (`pierce`) | `#a855f7`（紫） | 冰霜 (`cryo`) | `#67e8f9`（青） |
| 散射 (`scatter`) | `#f59e0b`（琥珀橙） | 闪电 (`lightning`) | `#facc15`（黄） |
| 基础伤 (`damage`) | `#ef4444`（红） | 剧毒 (`venom`) | `#4ade80`（绿） |

- `ui_updateDamageStats()` 全面中文化（`Shot #N / Total` → `第 N 发 / 总伤`），每条属性同步展示绝对值与本发占比 `(% )`。
- 顶部新增 **「📊 本回合属性占比总览」** 卡片：横向堆叠占比色条 + 高对比 Top-6 属性占比标签。
- 容器应用细轨道滚动条样式（`v13-thin-scrollbar` + `scrollbarWidth: 'thin'`）与 WCAG AAA 导航按钮。

### 5.2 3×3 符文图鉴可视化法阵与四态分区
`ui_renderRuneCodex()`（[src/ui/rune_launcher.js](../../src/ui/rune_launcher.js)）重构为：
1. **迷你 3×3 几何法阵图（`_ui_renderCodexMiniMatrix`）**：每张词条卡左侧内嵌 3×3 网格与 SVG 轴线连线——高亮目标 3 格与中心核心格（`idx=4`），虚线标注其余穿心轴（横/竖/斜），若当前网格已激活则优先高亮实盘激活轴线。
2. **红/绿材料缺口色点**：3×3 法阵格角标与右侧材料芯片同步使用 `#4ade80`（已齐）与 `#f87171`（缺口），0.3 秒即可定位差哪枚符文。
3. **四态分区排序**：按 `✅ 已激活` → `⚡ 可立即激活` → `🧪 材料不足` → `🔒 未发现` 顺序分区排布并附带分组计数标题条，保持每张词条卡为 `#rune-codex-list` 直接子节点以维持全部 DOM 契约。

---

## 6. 存档向后兼容与 Ver 13.x 后续扩展位

### 6.1 旧存档兼容策略（`sys_loadRunState`）
- `firstSkillChargeUnlocked`：新存档直接读取布尔字段；旧存档缺失该字段时，若 `round >= 2 || skillPoints > 0 || skillChargeLevel > 0` 则平滑判定为 `true`（已觉醒），防止老玩家读档丢技能。
- `skillLevels`：缺失时初始化为 `{}`（所有技能平滑按 Lv.1 运行）。
- `potionAlchemyUnlocked`：读档一律置 `true`，旧存档立即开放常驻炼金炉；已拥有 `relic_sage_apothecary` 的旧存档自动生效 `+1 装药 / 75% 返还` 强化。

### 6.2 Ver 13.x 预留扩展位
1. **槽 1 战术分支（Tactical Branching）**：`CONFIG.skillProgression.slots.slot1` 已抽象 `skillId` 与 `unlockRule`，后续可在局外天赋树中开放「过载填装 / 相位折射 / 聚能校准」3 选 1 初始觉醒技。
2. **药剂合技进阶（Potion Combo Synthesis）**：常驻炼金台已打通 `spellTree` 嵌套树与 `formId` 形态校验，后续可在 `POTION_SPELL_DB` 扩展「双词条合成主动技」直接注册为限时槽 3 王牌技。
3. **精炼形态联动奥义（Refinement Synergy）**：`combat_getSkillSlotStatus()` 统计主属性时预留扩展 `wind / flying_sword / overcharge` 计数位，可在 Ver 13.x 接入疾风/飞剑专属精炼奥义。
