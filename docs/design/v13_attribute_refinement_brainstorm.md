# Echo Alchemist — Ver 13.1「概率淬火与八大独立超凡精炼」正式定稿规格

> **文档状态**：Ver 13.1 正式实施定稿（由 DeepSeek Swarm 共创头脑风暴 + 用户最终拍板升级收敛）
> **核心理念**：把溢出软上限吃掉的常规属性“死层”，通过**低门槛起点 `10%` → 满额稳过 `100%` 的可控概率淬火**，升华为 **8 套职能鲜明、彼此独立、绝不锁连射、绝不视觉降级** 的超凡形态。

---

## 一、核心设计结论与 P0 四雷拆解（架构铁律）

1. **经济现实与溢出回收**：
   - 在 Ver 13.0 游艺厅三段水车抽奖 + 12 槽零中段无 `×4` 倍率熔炉（`EV = 0.1292`）下，旧标尺（`bounce ≥ 20 / pierce ≥ 12 / 元素 ≥ 24`）几乎不可触发；而软上限模型下常规属性超过 `6–12` 层后边际收益急剧趋零甚至为负。
   - Ver 13.1 改为 **P 分位动态概率淬火**：最低达 `2–4` 层即解锁 `10%` 博弈入口，满额 `8–18` 层达 `100%` 必成，让普通玩家在 **R3–R6** 即可上手体验，专精构建在 **R12–R20** 稳步触达 Ⅱ/Ⅲ 阶高光。
2. **统一数据契约（单一事实源）**：
   - 所有超凡精炼状态唯一存放在 `recipe._refine`：
     ```js
     recipe._refine = {
       forms: { [formKey]: { rank: 1 | 2 | 3 } },
       pity: { [formKey]: number }, // 永久垫刀加成，每次失败 +0.15，成功清零
       lastRefinedRound: number
     };
     ```
3. **P0 四大地雷全拆（不可违背的工程红线）**：
   - **P0-1 · 绝不锁死连射**：`isSingleShotLockedRecipe(recipe)` 只锁定旧原生 `recipe.wind` / `recipe._replaceWithSonSword` / `recipe.type === 'flying_sword'`，**严禁**锁定 `recipe._refine`。精炼不再导致连射流伤害暴跌 `-83%`。
   - **P0-2 · 深拷贝与换弹传承**：`workshopCloneRecipes` 必须深拷贝 `_refine` 防止引用污染；换弹替换带 `_refine` 的旧槽位时自动执行阶位传承（最多掉 1 阶：**`Ⅲ → Ⅱ` / `Ⅱ → Ⅱ` / `Ⅰ → Ⅰ`**，`pity` 减半保留）。
   - **P0-3 · Ⅰ 阶即时反馈与上限修复**：疾风 Ⅰ 阶改为「每 2 跳落 1 锚且**落地即爆 `1.0×min(d, 12)`**」，彻底消除攒 4 锚无感期；Ⅲ 阶锚点上限扩至 `6` 并修复 `length === 4` 旧判定为 `>= anchorCap`。
   - **P0-4 · 视觉不降级与慢动作独立通道**：`_refine` 严禁覆写 `getAmmoAppearance` 的 `kind / accent / tier`，严禁进入 `getAmmoSignalEntries()` 与 `DISSOLVE_ATTR_KEYS`；保留原弹主体形态、三明星条与综合星级，并列展示尊金边框超凡徽章（`.vbc-refine-chip`）；精炼爆发通过 `refineFormationBypass: true` 独立放行慢动作高光且不占普通 2.2s 冷却。

---

## 二、概率淬火引擎与防套利规则

### 1. 统一概率公式（`10% → 100%`）
$$\text{chance} = \text{clamp}\big(0.10 + (\text{layers} - \text{minReq}) \times \text{step} + \text{pityBonus} + \text{ticketBonus},\ 0.10,\ 1.00\big)$$

- **成功升阶**：
  - 按 `Math.min(cost, current - floor)` 扣除对应来源属性层（严守保底余数 `floor`）；
  - `recipe._refine.forms[formKey].rank += 1`（严格逐阶 `nextRank - prevRank === 1`）；
  - 清零该形态 `pity[formKey] = 0`，累计 `game.runRefineCount += 1`。
- **淬火微裂（失败保护机制）**：
  - **轻损 1 层**：仅扣除 `Math.min(1, current - floor)` 层（多元素棱镜仅扣当前最高且 `> 1` 的那 1 种元素 1 层，绝不击穿保底）；
  - **永久垫刀 `+15%`**：`recipe._refine.pity[formKey] += 0.15`，该弹下次淬火此形态成功率永久叠加；
  - **碎片返还**：立即返还 **`+3` 局内碎片（`runFragments`）**，消除挫败死循环。
- **R3 首炼券（免费 100% 破冰）**：
  - 第 3 回合战斗结算通过时自动发放 `firstRefineTicket = true` 并 Toast 提示；
  - 对任意满足 Ⅰ 阶门槛（或指定 Ⅰ 阶入口）的子弹使用时，**成功率直达 `100%` 且 `0` 层数消耗**，立即体验超凡 Ⅰ 阶质变。

### 2. 六条严格防套利红线
1. 单局精炼成功总上限 `MAX_REFINE_PER_RUN = 6`；
2. 不可逆，`_refine` 严禁进入倍率熔炉 `DISSOLVE_ATTR_KEYS` 与普通信号条目 `getAmmoSignalEntries`；
3. 单弹每阶严格逐级升阶（`Ⅰ → Ⅱ → Ⅲ`，不可跳阶）；
4. 同回合刚精炼过的子弹锁定 `lastRefinedRound === game.round`，本回合不可再精炼、不可入倍率炉拆解/融合；
5. 精炼只改写子弹 `recipe`，绝不回写钉盘或珠池；
6. 全部超凡爆发伤害统一受软上限与 `min(damage, 12)` 守恒封顶，并纳入 `estimateRecipeExpectedShotDamage` 对齐 DDA。

---

## 三、八大独立超凡形态完整规格（`formKey` 矩阵）

> 明确拆分所有常规属性流派：**散射独立为「☄️ 集束星雨」**，**四元素独立为「四象升华」**，**「🌈 棱镜反应核」仅限 `≥ 2` 种元素的混修弹（绝不耦合散射）**。

| # | `formKey` | 形态与徽章 | 溢出源属性 | Ⅰ 阶 (`10%→100%`) | Ⅱ 阶 (`10%→100%`) | Ⅲ 阶 (`10%→100%`) | 单层步进 | 成功消耗 `Ⅰ/Ⅱ/Ⅲ` | 保底 `f` | Ⅰ / Ⅱ / Ⅲ 阶战场质变 |
|---|---|---|---|---|---|---|---|---|---|---|
| 1 | `wind` | **🌪️ 疾风** | `bounce`（弹射） | `3 → 12` | `6 → 15` | `9 → 18` | `+10%` | `2 / 4 / 6` | `2` | **Ⅰ**：每 2 跳落 1 锚（≤1/发）落地即爆 `1.0×min(d,12)`<br>**Ⅱ**：首命中+1 锚（≤2/发）+ 4 锚蝴蝶法阵 + **网格安全聚怪归位** + 30% 减速<br>**Ⅲ**：每跳落锚（≤3/发，上限 6 锚）+ 风道/离子黑洞 |
| 2 | `sword` | **⚔️ 飞剑** | `pierce`（穿透） | `2 → 8` | `4 → 10` | `6 → 12` | `+15%` | `1 / 2 / 4` | `1` | **Ⅰ**：首穿/命中分化 1 把自动索敌子剑 + 剑痕斩 `0.6×min(d,12)`<br>**Ⅱ**：穿透轨迹驻留 `1.2s` 青白剑墙持续切割<br>**Ⅲ**：3 层剑痕清零引爆「⚔️ 万剑归宗」齐射（独立慢动作） |
| 3 | `cluster` | **☄️ 集束星雨** | `scatter`（散射） | `2 → 8` | `4 → 10` | `6 → 12` | `+15%` | `1 / 2 / 4` | `1` | **Ⅰ**：首次命中向后排 `±26°` 裂变 2 枚高能子破片（`0.55×dmg`，严禁递归）<br>**Ⅱ**：飞行中温和磁吸索敌转向（累计偏角上限 `±12°` 防绕圈）<br>**Ⅲ**：发射后延迟 `0.35s` 锁定最密敌列降下 3 道垂直陨星雨 |
| 4 | `solar` | **🌋 熔核** | `pyro`（火焰） | `3 → 12` | `6 → 15` | `9 → 18` | `+10%` | `2 / 4 / 6` | `1` | **Ⅰ**：命中在目标格留下 `2` 回合灼热焦土格（停留/踩入持续火伤）<br>**Ⅱ**：击杀过热（`temp ≥ 50`）目标引爆上下左右十字邻格火环<br>**Ⅲ**：火伤剥离 1 层护盾 + 触发全场热浪冲击波 |
| 5 | `permafrost` | **🧊 冰棺** | `cryo`（冰霜） | `3 → 12` | `6 → 15` | `9 → 18` | `+10%` | `2 / 4 / 6` | `1` | **Ⅰ**：命中冰冷/冻结目标向邻格溅射低温霜寒<br>**Ⅱ**：击杀冻结目标在原格生成 `1` 回合**冰棱柱路障**（阻挡同列后排下移 1 次，Boss 碾碎）<br>**Ⅲ**：极寒斩杀 `< 15% HP` 冻结非 Boss 敌军（对 Boss 造成 `5%` 额外碎冰爆伤） |
| 6 | `tesla` | **🌩️ 磁暴** | `lightning`（闪电） | `3 → 12` | `6 → 15` | `9 → 18` | `+10%` | `2 / 4 / 6` | `1` | **Ⅰ**：命中最高血目标挂 `2` 回合引雷针，本回合任意命中导引电弧劈向引雷针（限 3 次/发）<br>**Ⅱ**：双引雷针之间连成高压电网线，电击穿越敌军<br>**Ⅲ**：导引电弧命中剥离 1 层护盾 |
| 7 | `plague` | **☣️ 瘟疫** | `venom`（剧毒） | `3 → 12` | `6 → 15` | `9 → 18` | `+10%` | `2 / 4 / 6` | `1` | **Ⅰ**：击杀中毒目标将 `100%` 剩余毒层传染至上下左右邻格<br>**Ⅱ**：敌军回合行动前提前结算 1 次毒跳并蚀穿 1 层盾/护甲<br>**Ⅲ**：引爆全场毒囊按软上限结算爆发毒伤 |
| 8 | `prism` | **🌈 棱镜反应核** | `≥2` 种元素总层（**绝不吃 `scatter`**） | `4 → 12` | `7 → 15` | `10 → 18` | `+10%` | `2 / 4 / 6` | 各在场元素 `1` | **Ⅰ**：读取弹内实际携带的 `≥2` 种元素，同帧强制触发元素反应加成（热震/超导/燃爆/电蚀）<br>**Ⅱ**：命中 Boss 时自动按 Boss 当前破绽档案补齐 `+1` 层破绽属性<br>**Ⅲ**：向至多 2 名邻近敌军折射全光谱光束扩散元素状态（受折射上限保护） |

---

## 四、疾风 Ⅱ 阶网格安全聚怪（Grid-Safe Pull & Snap-to-Slot）硬规范

为杜绝传统自由坐标吸附导致的敌军重叠、脱格悬空或误把怪物拉向防线底线，Ver 13.1 建立严格的**四段式网格安全归位协议**（实现于 `src/entities/enemy.js`，由 `src/combat_system.js` 调用）：

1. **资格过滤（`isGridPullEligibleEnemy(enemy)`）**：
   - 仅 `enemy.active && enemy.type !== 'boss' && (enemy.gridCols || 1) === 1 && (enemy.gridRows || 1) === 1 && !enemy.isLarge` 允许位移；
   - **Boss 与所有多格大怪绝对免疫位移**，仅吃 30% 回合推进减速（`_windSlowTurns = 1`）。
2. **互斥空位贪心分配（`allocateVortexGridSlots(game, enemiesToPull, centerX, centerY)`）**：
   - 首先锁定棋盘上所有未移动敌军（含 Boss、多格大怪与范围外敌人）占据的网格集合；
   - 将符合条件的 `1×1` 敌军按离涡心 `(centerX, centerY)` 距离从近到远排序，依次分配离涡心最近的唯一合法空网格 `(col, row)`；
   - **四条硬不变量**：① `0` 重叠格（严格互斥）；② `0` 越界列（`0 <= col < cols`）；③ **`row <= originalRow`**（只允许同行平移或向上回拉，严禁将任何敌军拉近底部防线）；④ 周边无合法空位时原格保底不强行覆盖。
3. **持续期纯视觉拉扯（`applyVortexPullVisual(enemy, cx, cy, pullRatio)`）**：
   - 法阵持续期间仅修改视觉偏移 `_vortexPullX / _vortexPullY` 呈现向心卷吸动效，不破坏逻辑网格坐标。
4. **结束瞬间平滑归位（`commitVortexGridSnap(enemy, slot)`）**：
   - 法阵结束瞬间清零 `_vortexPullX / _vortexPullY`，触发短时平滑 `lerp` 归位并同步落定 `enemy.pos.x` 与 `enemy.dropTargetY` 至预订合法网格中心，确保下一帧 100% 稳落棋盘网格。

---

## 五、视觉识别、四维星级弹卡、伤害统计与 WCAG 2.1 AAA 规范

1. **弹体复合分层视觉（`src/render/composite_ammo_visuals.js`）**：
   - `extractCompositeProfile(recipe)` 独立解析 `recipe._refine.forms`（8 形态 `rank 1/2/3`），**保留原弹主体轮廓（圆珠/穿透箭/光球）与基础属性特效绝不覆写**；
   - 按形态叠加 8 种专属阶位光环：`wind` 翠青双螺旋涡流、`sword` 青白剑气绕核、`cluster` 外绕流星微粒彗尾、`solar` 熔岩热晕日珥、`permafrost` 极寒六棱冰冠、`tesla` 锯齿磁暴电环、`plague` 荧光毒囊孢环、`prism` 虹光棱环折光晶面；并随 `rank 1 → 2 → 3` 阶梯递增环数、光晕半径与尊金基底徽环强度。
2. **0.3 秒可读四维星级弹卡与特效画廊（`src/utils/ammo_readability.js` / `src/ui/bullet_card.js` / `src/pixel/dom_cards.js`）**：
   - `REFINE_FORM_META` 与 `getRefinedFormBadges(recipe)` 挂入 `getAmmoReadabilityProfile(recipe).refinedForms`；
   - `computeBulletStarProfile(recipe)` 将 8 大超凡并列写入 `specials` 独立金框徽标区（`.vbc-refine-chip.is-rank-1/2/3`，如 `🌪️疾风Ⅱ`、`☄️星雨Ⅰ`、`🧊冰棺Ⅱ`、`🌈棱镜Ⅰ`），并给予阶位正向星级加权确保综合星级绝不因精炼消耗层数而掉星；
   - `BULLET_VISUAL_DEMO_PRESETS` 升级为 **10 样例特效对照画廊**（白胚对照 + 全部 8 大独立超凡 Ⅱ 阶样例含激光冰棺防降级对照 + 满阶三超凡终极弹）。
3. **伤害统计全量汉化归因（`src/ui/hud.js`）**：
   - `ui_updateDamageStats()` 补齐 `prism`（🌈 棱镜 `#f0abfc`）、`cluster`（☄️ 星雨 `#fbbf24`）及 `sword / solar / permafrost / tesla / plague` 映射，确保全部 8 大超凡伤害清晰归因、零英文键泄露。
4. **概率淬火 UI 与 WCAG 2.1 AAA 对比度基线（`src/styles/plinko_fusion.css`）**：
   - `.rf-prob-bar`（10%→100% 四档高对比色阶：`#f87171 / #fbbf24 / #34d399 / 金绿满额`）；
   - `.rf-pity-pill`（垫刀稳定度徽标 `#f0fdf4 on #064e3b = 9.08:1 AAA`；高垫刀 `.is-warm` `#fef3c7 on #451a03 = 14.5:1 AAA`）；
   - `.rf-ticket-badge`（R3 首炼券金标 `#090d16 on #fbbf24 = 11.64:1 AAA`）；
   - `.vbc-refine-chip`（并列尊金徽章 `#fef08a / 8 形态亮色 on #1a1305 = 10.3:1–15.8:1 AAA`）；
   - 全量按钮与禁用态严守 **`≥ 7.0:1` 对比度且 `0` 处 `opacity < 0.85`**。
