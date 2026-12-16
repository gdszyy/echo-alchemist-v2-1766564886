# Echo Alchemist 全局 UI 视觉清晰度设计规范

**需求 3d · 设计交接稿　|　2026-12-16　|　@codex-lead → @codex-ui-system**

**选 A 的六卡铭牌作为骨架。** 手机上左列本回合新弹、右列上回合充能弹，各三张。把 C 的窄品阶带、选中外框和中性大数字放进 A 的紧凑卡面。取 B 的来源分区和左侧圆井，三条比较尺只在「详」里出现。首屏让玩家能回答「哪枚打多少、发几次、是什么形态、现在排第几」。不让玩家先读星条、猜颜色，再去算发数。

本文给出实现目标与回归条件。图像测量、源码事实、Node 读数与拟定尺寸分别列出。原图没有可点击控件，尚未做真人限时测试或改版后设备验收。来源以本机 `refactor/v9-milestone1` 当前工作区为准，含未提交修改。项目既有[像素模式](../pixel_art_mode.md)、[实体界面标准](../standards/02_diegetic_ui_standard.md)、[渐进信息标准](../standards/03_info_presentation_standard.md)和[移动门禁](../../qa/mobile_ui_adversarial_gate.md)继续适用。本文细化换弹首屏，不替换玩法、存档或结算合同。

## 1　原图对读与评分

### 1.1 三张图实际画了什么

| [A · 工艺铭牌](concept_a_spec_plate.jpg) | [B · 战术分区](concept_b_tactical_matrix.jpg) | [C · 炼金石碑](concept_c_monolith_grid.jpg) |
| --- | --- | --- |
| ![A，两列三行，左上伤害42、三连射，右上已选第二槽](concept_a_spec_plate.jpg) | ![B，上方三张新弹，下方三张现役弹，每条有三根彩条](concept_b_tactical_matrix.jpg) | ![C，两列两行，顶部色带独立于两张已选卡的金框](concept_c_monolith_grid.jpg) |
| 六张都写伤害和发数，底行两枚数值胶囊。左上、右上同为已选，外框却一金一紫。右中稀有蓝框配绿色数字，绿未必表示提升。左下的「×1 单发」与现有显示约定冲突。 | 三新三旧清楚，三个勾分布在两个区。能看到「分裂」「穿透」等词，但火力条没有伤害或发数，无法判定长条来自高伤还是多发。勾不说明装填顺序。 | **只有四卡**。火、雷两张外框同金，顶部色带分别金、紫。能读到「42 伤 · ×3」与形态名，但候选数字变暗，「详」弱，无槽号。绿色色带与绿色毒珠容易被理解为同一类信息。 |
| 上下两处重复 2/3，确认仍像可用。 | 抬头、横梁、三行指标争用高度。 | 副标题和圆点占高，2/3 时仍显示亮金开战键。 |

三图均为 **756×1344**。按宽度等比投影到 375，比例为 0.496，整图高约 667。A 首卡约 165×144，B 首行约 306×72，C 首卡约 151×214。C 照原间距多放一排约需再加 230 px。三图左上卡「详」的可见框或括号宽仅约 21、17、16 px，不能当成真实热区。图上的 2/3 不足以证明按钮真的可点，扣分针对其视觉暗示。

**局部亮度取样。** 原图左上角为原点，下列矩形以源像素计，右、下边不含。将每个像素按 sRGB 转相对亮度 L，排序取下标 ⌊(n−1)p⌋，报告 (P95+0.05)/(P05+0.05)。这反映字、描边和底色合在一起的局部明暗跨度。它能提示风险，不能代替 CSS 前景/背景对比，也不能把 B 的标签当伤害数值。

| 取样位置 | A | B | C |
| --- | --- | --- | --- |
| 左上主读区 | 42　(269,350)–(326,397) **12.40** | 火力　(226,239)–(265,258) **7.63** | 42　(126,518)–(184,559) **16.06** |
| 左上「详」 | (302,280)–(342,316) **11.44** | (633,203)–(667,231) **9.38** | (303,295)–(334,326) **6.13** |

C 主数字最突出，详情入口却最弱。应移植它的数字和底面，重做按钮的边界、字号和热区，不能把整张石碑等比缩小。

### 1.2 六维视觉清晰度矩阵

每维五个观察点，按表内顺序记分。**2** 表示直接、稳定可辨，**1** 表示部分满足、依赖推断或空间吃紧，**0** 表示缺失或互相冲突。五项合计，最低 1、最高 10。括号列出五项得分，便于换图复评。权重按换弹决策分配，首读和六卡同屏共占 45%。百分制总分为各维分数乘权重百分数后求和再除以 10。手机六卡同屏是采用整套方案的必要条件，桌面一项只评结构潜力。

| 维度与权重 | 五个观察点 | A | B | C |
| --- | --- | ---: | ---: | ---: |
| ① 0.5 秒首读　25% | 伤害直读、总发数直读、特殊形态明示、跨卡同位、数字优先于装饰 | **8** (2/2/0/2/2) | **4** (0/0/2/2/0) | **9** (2/2/2/2/1) |
| ② 图底分离　15% | 卡与场景分界、主读明暗、字下净空、候选与已选可读性一致、详情入口清楚 | **9** (2/2/2/1/2) | **6** (2/1/1/1/1) | **9** (2/2/2/2/1) |
| ③ 分块去噪　15% | ≤3 区、无细碎刻度、微标≤3、无小字依赖、周边装饰克制 | **8** (2/2/2/1/1) | **3** (1/0/2/0/0) | **9** (2/2/2/1/2) |
| ④ 选择与操作　15% | 勾与已选文字、槽序、新旧来源、独立详键、选中轮廓跨品阶一致 | **6** (2/2/0/2/0) | **6** (1/0/2/1/2) | **5** (2/0/0/1/2) |
| ⑤ 语义色　10% | 品阶色族、品阶文字、主数不借元素色、色带与状态分工、主操作独立色 | **4** (2/2/0/0/0) | **3** (1/0/1/1/0) | **6** (2/0/2/2/0) |
| ⑥ 双端扩展　20% | 同屏六张、缩后主读数、触区余量、桌面可复用列、容纳真实底栏的余量 | **8** (2/2/1/2/1) | **5** (2/0/1/1/1) | **5** (0/2/1/2/0) |
| **等权合计 / 60** | 不含改造建议的加分 | **43** | **27** | **43** |
| **加权 / 100** | 对应本次换弹场景 | **74.5** | **45.5** | **73.0** |

**为什么这样评分**

1. **首读**　把伤害和乘数锁在相邻位置，玩家查找同一指标时可直接跳到下一张的同一位置。A 不必估算条长，但只看图案分不清穿甲、爆破与普通火弹。C 给了名字，却把最大面积让给珠体。B 的条形适合比较同尺强弱，不能逆推出两个独立数值。0.5 秒是本项目的测试窗口，不承诺半秒读完六卡。[Wolfe，视觉搜索中的特征与任务引导](https://pubmed.ncbi.nlm.nih.gov/33547630/)
2. **图底**　外缘界定点击范围，字下的明度差决定能否辨数。两者必须分别成立。B 的金底标题要靠黑描边保字，C 的白数不靠光晕也能定位。候选是比较对象，不能像禁用项一样整卡压暗。[W3C，非文字对比](https://www.w3.org/WAI/WCAG22/Understanding/non-text-contrast.html)
3. **分块**　相邻且共用一个底面的信息容易被读作一组。把伤害、乘数与形态放在同一组，就不会把元素层数当发数。B 六卡共 18 根彩条，重复的亮边比数值差异更显眼。A 的胶囊可以保留，但去掉多余分割线和独立星级行。[Wagemans 等，知觉分组与图底组织](https://pubmed.ncbi.nlm.nih.gov/22845751/)
4. **操作**　「原来在哪」「这次选没选」「将装到哪」是三个问题。B 只答来源，A 答后两项。C 的同色框给出稳定反馈，仍需勾与序号。点详情不改变选择，比加一句操作说明更能避免误操作。
5. **语义色**　色相适合辅助分类，但元素、品质与收益不能同时争用主数字。六张里有一枚传说弹，并不表示它已选或应该出战。用空间位置、文字和形状冗余编码，灰度下也能选对。[W3C，颜色的使用](https://www.w3.org/WAI/WCAG22/Understanding/use-of-color.html)
6. **屏幕容量**　滑走两张再比较需要记住上屏的数值和槽序。A 与 C 等权同分，决定取舍的是 A 在目标尺寸保住了六个参照物。B 省掉主数才挤进六行。PC 也优先保持同一位置关系，增加读数和间距，不平铺六列。

## 2　现有实现诊断

以下为源码声明和调用关系，不把单条 CSS 当作浏览器最终渲染。路径相对项目根。行号用于定位本次快照，改造后按函数和选择器查找。

| 入口 | 玩家遇到的风险及源码依据 | 工程处理 |
| --- | --- | --- |
| [src/ui_system.js](../../../src/ui_system.js) · `ui_renderReplaceAmmoUI`，1737–2112 | `makeRow` 分新旧两组，各自内联至多三列。375 宽只扣已知左右 8 和两道 6 的间隙，单列上限约 116 px。位图分支按主属性染卡、选中上移 8 px 并放大 1.05 倍。特殊项优先再截四行，伤害可被挤出，连射还直接读原始字段。 | 保持分组与全局索引。改组的布局方向，不能只把三列改成两列。位图和像素用相同摘要模型，去掉位移、放大和主色铺底。 |
| [src/pixel/dom_cards.js](../../../src/pixel/dom_cards.js) · `buildPixelAmmoCard`，74–190 | 已有复合珠、直读数值、独立「详」。但顶栏、珠与名字、特殊徽章、三行星条形成四块以上。`primary.name` 与 `shapeLabel` 拼接可能出现「火焰火焰」。`✓已选` 缺槽号。「详」阻止了 click 冒泡，父卡的 Enter/空格却没检查来源。 | 保留 `getAmmoTokenCanvas` 和既有回调。显示一次形态短名。补槽序与键盘隔离，精确星条降至详情。 |
| [src/ui/bullet_card.js](../../../src/ui/bullet_card.js) · `buildBulletCardModel`、`renderBulletCardHtml`、`openBulletAnatomyModal` | 共享卡有角色、熔阶、综合分、特殊、专精和星条。详情已能解释火力、弹道、元素及特殊。模型把 0 伤抬成 1，像素卡直接读 profile。详情默认读游戏回合，像素卡星级未传深度。 | 把选择摘要作为展示变体，保留共享卡默认输出、空槽、未揭晓、各调用者选项和详情能力。先统一取值，再改样式。 |
| [src/styles/diegetic_tokens.css](../../../src/styles/diegetic_tokens.css)，37–304 | `--alch-stone-*`、木、铁、黄铜、羊皮纸已分材质，有 `--alch-text-min: 10px` 和 `--alch-touch-min: 44px`。材质亮棱不等于可操作边界。 | 保留场景光、材质和层级。语义变量在现有 UI kit 定义，信息面使用实底。 |
| [src/styles/pixel_theme.css](../../../src/styles/pixel_theme.css)，180–195、333–433、980–998 | 套件就绪态用高权重 `:is(#phase-selection .select-card, .px-ammo-card)` 强制九切填充。后面的低权重黑石规则即使同写 `!important` 也不一定胜出。名字 10.5 px、已选 8.5 px、确认最小高 40 px。 | 将替换卡从通用品阶整框规则隔离，保留普通选珠 `.select-card`。单独校验套件就绪前后、禁用与焦点。 |
| [src/styles/plinko_fusion.css](../../../src/styles/plinko_fusion.css)，9–24、28–151、220–305、326–456、3819 起 | 局部重声明全局令牌。`.vbc-rail` 单卡 138 px，`.vbc-stats-inline` 10 px 且隐藏溢出。「详」声明为最小宽 20、高 18、字 9，右侧只留 24。品阶胶囊 8.5、分数 CSS 8，模板又内联 9。主膛、主弹和已选共用铜边。 | 按容器区分轨道与换弹网格。给按钮真实空间。角色用文字，只有当前选择用选框。详情保留连续星条。 |
| [src/styles/bitmap_ui.css](../../../src/styles/bitmap_ui.css)，258–304、1583–1749 | `.replace-ammo-card[data-tier] > div:not(...)` 把 12–16 px 品阶九切施给多个直接子块，选择器未限定主题。技能框、冷却遮罩与充能贴图另有职责。 | 九切仅留在位图的指定承托层。检查像素生成映射 `pixel_assets.css`，不手改生成文件。不要靠全局取消边框修卡，避免误伤技能。 |
| [src/styles/workshop_hall_diegetic.css](../../../src/styles/workshop_hall_diegetic.css)，28–56、290–336、425–449 | 17 px 浮雕短名有实体感，非焦点名会降亮度，锁因仅 9.5 px。「直接开战」由伪元素绘制，改按钮本体不一定可见。 | 保留圆桌、光向和浮雕，锁因置于独立深色底。连同伪元素及降亮滤镜一起验色。 |
| [src/styles/marble_shop.css](../../../src/styles/marble_shop.css)，112–142、203–217 | 单独用 `--shop-amber` 做主操作和焦点，稀有和史诗分别为 `#a7d4ff`、`#dfbdff`。与行商、铁砧不同。 | 将局部变量单向映射到语义令牌，焦点不用主键色，概率与揭晓结果用同一品阶字典。 |

**必须先消除的两类错误读数**

- 对 `damage=42, multicast=2, _marbleRarity='rare'`，`resolveMarbleTier` 得稀有。`_calcTier` 因属性和 ≥35 得档 3，旧 `data-tier` 为 S。Node 调用 `buildBulletCardModel`，第 1、20、100 关综合分分别为 B 1.6、B 1.3、C 0.5，均为「伤42 ×3」。将 S、B 和稀有同时画在同一张卡上会让玩家误以为换弹或过关改变了品阶。
- 输入 `damage=0`，Node 读到 `profile.damage=0`、`statsBadge=伤1`。展示层要保留合法零值，缺数据与空槽另判。`damage=12, multicast=2, wind=1` 的共享模型是「风弹 · 伤12」，按位图旧算法会多写 ×3。仅改字号无法消除这两种分歧。

## 3　全局 CSS Token 契约

### 3.1 颜色与材质

下表是目标值，按同名 CSS 自定义属性落地。主色不依赖元素、稀有度或当前角色。保留黑曜石平面、锻铁暗棱、黄铜角扣与玻璃弹珠。按钮可以有铜件，**可执行的主按钮用翡翠釉面和深墨字**，不再把耀金大面积铺在操作区。每个当前可操作层最多一个主按钮，未满足条件时可以没有亮主键。

| Token | sRGB | 用途与限制 |
| --- | --- | --- |
| `--ea-surface-0` | `#0f1218` | 最深层，舞台衬底、圆井内腔 |
| `--ea-surface-1` | `#151a23` | 成组容器、底栏、详情正文 |
| `--ea-surface-2` | `#1c222e` | 可选卡实底、次按钮 |
| `--ea-surface-3` | `#293142` | 抬升的提示、悬停和选中底面，不能单靠底色表示状态 |
| `--ea-border-subtle` | `#46536e` | 装饰分隔、内槽，禁止作为唯一可点边界 |
| `--ea-border-default` | `#7e8a9e` | 1 px 冷钢外沿，内留 1 px 暗棱，合计预留 2 px |
| `--ea-border-strong` | `#b5c2d5` | 悬停、明确可操作的次入口，不能代替选中 |
| `--ea-border-selected` | `#fde9a6` | 2 px 连续浅金外框，仅表示已选。复用预留边，不改变盒宽高 |
| `--ea-text-primary` | `#f0f3f5` | 伤害、发数、名称、操作动词 |
| `--ea-text-secondary` | `#cbd3dc` | 描述、单位、属性文字 |
| `--ea-text-muted` | `#b8c4d4` | 来源、次提示、不可用原因，不叠透明度 |
| `--ea-rarity-common` | `#828d9a` | 普通，钢灰短带 |
| `--ea-rarity-rare` | `#38bdf8` | 稀有，湛蓝短带 |
| `--ea-rarity-epic` | `#c084fc` | 史诗，紫晶短带 |
| `--ea-rarity-legendary` | `#efc75a` | 传说，单道耀金带，写「传说」 |
| `--ea-rarity-transcendent` | `#efc75a` | 超凡，同金双刻口或冠形，写「超凡」。仅换色不合格 |
| `--ea-cta-primary-bg` | `#4ec796` | 主操作实底，取现有翡翠釉色，独立于稀有度 |
| `--ea-cta-primary-text` | `#07060c` | 釉面上的深墨字与图标 |
| `--ea-cta-primary-border` | `#b6f5db` | 2 px 亮棱，紧邻外部暗面。铜角不进入文字区 |
| `--ea-danger` | `#fecaca` | 风险、扣损、失败，配「损失」「失败」或减号 |
| `--ea-success` | `#c8f7d4` | 已到账或真实增益，配结果动词或加号，不能表示「已选」 |
| `--ea-warning` | `#ffd69b` | 未满足、尚缺、将覆盖，配数量或原因 |

**图底与对比度。** 本项目对承载信息的文字统一取 ≥7∶1，包括禁用原因。必要控件边界、焦点、状态标记对相邻底 ≥3∶1。装饰线、材质或光晕不计入有效边界。色带只做图形，品阶文字使用主/次文字色。史诗紫直接做小字在 surface-2 上仅 6.03∶1，普通灰更低。既有的属性色继续用于图标，不要把属性色强制覆盖到数值。对比不足的彩色图标加高对比轮廓或短字。[文字对比定义](https://www.w3.org/WAI/WCAG22/Understanding/contrast-enhanced.html) · [必要图形边界](https://www.w3.org/WAI/WCAG22/Understanding/non-text-contrast.html)

| 按不透明色复算的组合 | 比值 | 判定 |
| --- | ---: | --- |
| 旧静线 `#2b3342` 对旧卡 `#151a23` | 1.37∶1 | 只能做内纹，黑底黑框不是字号问题 |
| 旧零星标签 `#64748b` 对 `#151a23` | 3.67∶1 | L0 省去空行，详情空态仍需可读 |
| 主字 / 次字 / 辅字对最亮 surface-3 | 11.69 / 8.62 / 7.37∶1 | 通过目标文字线 |
| 默认边 / 选中边对 surface-3 | 3.73 / 10.78∶1 | 有效边界，另加文字区分状态 |
| CTA 深墨字对翡翠釉面 | 9.55∶1 | 可用，禁止覆白字或透明图层 |

复算时先把每个通道除以 255。若 c ≤ 0.04045，线性值为 c/12.92，否则为 ((c+0.055)/1.055)^2.4。L = 0.2126R + 0.7152G + 0.0722B。比值 = (较亮 L + 0.05)/(较暗 L + 0.05)。按未四舍五入的值判断。纹理、透明幕、渐变、`filter` 和九切必须看最终合成的最不利衬底，不用阴影峰值或抗锯齿边缘代替前景。工坊羊皮纸沿用深墨字，不能把暗底白字套上纸面。

### 3.2 令牌归属与层叠顺序

1. **一个定义入口。** 在 [src/ui/kit/tokens.css](../../../src/ui/kit/tokens.css) 扩展现有 `:root`，不新建主题树。保留 `--ea-text-main/sub`、`--ea-text-dim`、`--alch-rarity-*`、`--shop-rarity` 等旧消费者，按语义单向引用新值，无循环。`--ea-text-muted` 已存在，改原定义。`diegetic_tokens.css` 继续管材料，`--alch-*` 中的木、纸、光和层深不改成通用卡片色。
2. **不要让后载文件反写。** `index.html` 5007–5026 的有关顺序为 bitmap → 像素生成映射（仅像素）→ kit → diegetic → workshop_hall → pixel_theme → workshop_flow → plinko_fusion → marble_shop。后载 `plinko_fusion.css` 已声明 `--ea-surface-0/1/2`，迁移时消除重复全局所有权。保留其受测试保护的 `--ea-brass-cta: #d4a644` 和 `--ea-line-quiet: #2b3342`，用于旧材质与装饰，不能接管新增操作语义。
3. **CSS、模板、Canvas 一致。** [src/ui/kit/tokens.js](../../../src/ui/kit/tokens.js) 的 `RARITY_TOKENS` 目前用 `#509fec / #a768dc`，还含独立的 `cursed`。保留原键和 `label/ramp/border/hi/pip/bg` 结构，按上表对齐品阶边与带，亮字单独验色。保留诅咒作为特殊类别。仅在真实数据允许处显示超凡，不新增掉落档。`RUNE_RARITY_FRAME_TOKENS`、`data-rarity`、行商行内变量与商城样式逐项比值。Canvas 用同步的具体颜色，不把 `var(...)` 字符串传给画笔，也不在每帧查 DOM。
4. **缩小覆盖范围。** 以 `#phase-selection.is-replace-ammo` 加组件变体限定改动。处理内联列数、`margin`、`transform` 和 `!important` 的源头，不堆全局 `button` 覆盖。像素通用按钮含多重 `:not(...)`，优先沿用其豁免或限定作用域。自绘主键按 G4 显式关闭 `border-image: none !important` 与 `background-image: none !important`，设置实底并检查按下、禁用态。工坊同步检查 `::before`，不要只改透明宿主。不得让自绘规则覆盖 `.px-hotspot`。

### 3.3 字阶与数字

尺寸均为 **CSS px，字号 / 行高**。手机指 375×667 默认字号。桌面用实际组件可用宽度，窄轨道不盲从视口放大。中文沿用项目字族，像素中文优先用原生 12 或 24 px，其他尺寸选清晰的既有中文后备字体，不缩放位图字模。

| 角色 | 手机 | 桌面 | 使用约束 |
| --- | --- | --- | --- |
| Hero 伤害、唯一核心量 | 24 / 28，800 | 28 / 32，800 | 一卡一个主数，单位「伤」12，数字不染元素或品质色 |
| 总发数 | 18 / 22，700 | 20 / 24，700 | 与伤害共基线，乘号不与数字拆行 |
| 页面主标题、主操作 | 16 / 20，700 | 18 / 24，700 | 不与六个 Hero 抢大字，不加英文副标 |
| 形态名、卡标题 | 14 / 18，700 | 16 / 20，700 | 特殊形态词不可被省略号切掉 |
| 属性胶囊 | 12 / 16，600 | 14 / 18，600 | 16 px 图标、数值，固定间隙 4 px |
| 来源、状态、品阶、详、原因 | 12 / 16，500–700 | 12 / 16，500–700 | 不用透明度区分等级。工坊 NPC 羊皮纸不低于 13 px |

- 读数使用 `font-variant-numeric: tabular-nums lining-nums`。字体无等宽数字时切 `--alch-font-num`。按 2 位伤害、2 位总发数预留最小宽度，随位数增长，测试 9→10、49→50、×9→×10、×51。长数先让出装饰和冗余词，不能截断、换成估算值或压扁文字。
- **区分模板合同与最终字号。** `validate_v169` C7 逐字检查 `bullet_card.js` 的 `BULLET_CARD_TYPE_SCALE`。保留冻结导出、原顺序 **11/10/9**、真实模板引用 ≥8，`.vbc-name` 用 primary，`.vbc-special-tag` 用 secondary，`.vbc-tier` 与 `.vbc-tier-score` 用 tertiary。文件内不引入 8/8.5 px。不要改常量骗过一处、破坏另一处。
- 保留原轨道模板与数据。给呈现层增加明确的摘要/详情作用域，在这些作用域内按角色覆盖实际可见字号，包括内联 9 px 与旧 `.vbc-info-btn` 的 `!important`。只在必须覆盖内联字号的叶节点定向使用 `!important`。首屏不展示综合分小数，详情中的小数、层数和词条也必须可读。新卡 L0 文字≥12，遗留紧凑表面的可见辅助字≥10，**不允许 8–9.5 px 可见微字**。不得删模板、用隐藏副本凑引用或整页缩放。敌人画布残血数字等既有专用点阵不在 DOM 字阶改造内。

## 4　统一三分区与换弹实现

### 4.1 固定阅读顺序

| 区域 | 375 手机卡面 | 读取与取舍 |
| --- | --- | --- |
| 上区 · 身份与操作 | 左「✓已选 #2」或「候选」，中间品阶短带＋中文，右「详」 | 品阶带 3 px，置于卡内且与金框隔开至少 2 px 暗底。未选不留假勾。新旧来源由组头承担，混排时改为逐卡来源。 |
| 中区 · 主读数 | 左 36×36 复合珠，右上「伤 **42**　**×3**」，右下「光束炮」 | 数字与形态共组，不在珠上贴字。首读保留影响操作的形态，例「剑匣」「套娃弹」「散射扇」。单发只写「伤 **42**」，乘数位净空。 |
| 下区 · 区分因素 | 一行最多三枚，例如「火 12」「穿 2」「另 3」 | 最多三格，更多提示也占一格。空项留净空，不显示 0 星、占位条或三行空矩阵。胶囊不是按钮，触摸仍属卡身。 |

**摘要选择顺序**　先用 `getAmmoReadabilityProfile` 的 `shapeLabel`。特殊形态只出现一次，不再给「火焰弹」加「火焰」前缀。汇总 `starProfile.specials`、专精与 `profile.entries`，同一属性的重复图标去重，专精效果与基础层数分开计，排除已直出的伤害、连射及已完整表达的单层形态。保留同名但尚未交代的数值层数。先留影响发射方式的其他特殊，再放专精和按层数降序的常规属性，同值沿用源顺序。若多于三项，显示前二＋「另 N」，N 是未展示的去重项数，不是属性加成。单层激光、超载、回响不带伪层数。所有略项、单位和词条均须能从「详」找到，不能只写在鼠标 title。

**详情层**　首屏不铺星条。`openBulletAnatomyModal` 仍显示火力、弹道、元素三组同尺度连续星条、精确值、特殊形态、专精和层数。每项保留气泡与图鉴入口。层数或专精超过已有 `maxRows/maxBadges` 时，详情内可展开余项，不可让「另 N」指向截断后的同一份摘要。`.vbc-anatomy-list` 内滚，头和操作区不滚。默认 `renderBulletCardHtml` 仍能产出星条，不能全局隐藏 `.vbc-star-matrix` 或删除 `renderStarBarSvg`。

### 4.2 数据来源与状态

| 看到的量 | 唯一解释 | 必须避免 |
| --- | --- | --- |
| 基础伤害 | 读取该配方的有效基础值，与 `getAmmoReadabilityProfile` 及同一配方的 `shot.base` 核对。显式 0 保留。空槽走 `.vbc-empty`，缺失值沿用合法配方的既有归一化，不伪造可用弹。 | 不把伤害当增幅，不乘连射或散射后标为单发伤害。`readQueuedShot` 的出膛预估另标，不覆盖基础值。 |
| 发数 | `getExtraMulticast(recipe, { respectSingleLock: true })` 为额外次数，正值时才展示 `getTotalShotCount(recipe)`。2 层为 ×3，风弹和锁定飞剑不强加倍率。 | 普通单发及锁单发卡不输出「×1」或「连射」，含可访问名称。散射子弹数不算连射。 |
| 稀有度 | 弹珠和编译配方沿用 `resolveMarbleTier` 的五档语义。商品、遗物、符文和料包读各自真实 rarity。旧四档品阶输入 C/B/A/S 仅在确为品阶时映射普通/稀有/史诗/传说。 | 不用 `_calcTier`、`overallStars`、`_ammoFusion.tier` 或元素颜色推断出货。旧 `data-tier` 留给兼容消费者，新增视觉品阶另用 `data-rarity`。 |
| 评分与熔阶 | 卡、详情共用 `computeBulletStarProfile` 校准上下文，显式 depth 优先，继而 round、chapter，缺省沿用 1。熔阶用 `getFusionTier`，独立于品质。 | 禁止用分数替品阶。`data-overall-stars`、`data-scoring-depth` 与精确分数供详情和原调用方使用。 |
| 来源与槽位 | `allRecipes = newRecipes.concat(chargedRecipes)`。旧弹全局索引从新弹数起算。已选序号为 `selectedIndices.indexOf(globalIdx) + 1`，与 `#selection-choice-strip` 对齐。 | 不用行号当槽号，不按伤害重排，不用配方值去重。相同配方占两个独立位置。工坊回战继续用 `issueWorkshopSelection` 及原保留槽映射。 |

状态叠加时，**品阶带不动，选框不动，焦点单独画**。已选用连续浅金双像素外沿和「✓已选 #n」。对比来源只用组名或「新 / 充」，原有主膛、主弹、副弹是角色标，不凭角色自动画已选。悬停用强边，不抬起、不遮邻卡。键盘焦点用 `--alch-focus` 的青色虚线，隔 2 px 暗缝，不能盖住选框或被滚动容器切掉。禁用用实底、虚线、原因和真实禁用语义，`opacity: 1`。不可买仍可查详情时，详情入口不跟着失效。未知态保留遮罩，不提前泄露名称或精确数值。

### 4.3 375×667 的六卡布局预算

以实际可用内容盒为准。**两列三行**，同组从上往下读，左右同高对照。不要在两块各三张的旧网格内各改成两列，那会变成两次「2+1」，共四行。下表的索引只供开发核对，玩家看到的是组名与已选槽标。

| 本回合研磨（保留合成入口） | 上回合充能 |
| --- | --- |
| 新弹 0　✓已选 #2 | 旧弹 3　候选 |
| 新弹 1　候选 | 旧弹 4　✓已选 #1 |
| 新弹 2　候选 | 旧弹 5　候选 |

1. **层级。** 在 `#phase-selection.is-replace-ammo` 下，`#marble-selection-grid` 仍填满 `.selection-main`。`.replace-ammo-scroll-wrap` 容纳两个并排的 `.replace-ammo-section`，各自的 cards 改为单列等高行。`makeRow` 必须同步处理 JS 内联列数。组头等高，`mountAmmoFusionEntry` 仅挂一次，长名称可在同一功能行单独排成完整按钮，禁用原因用可读短句。合成封存后保留「合成与新弹 / 保留旧弹」和试射入口。
2. **宽度。** 左右各 8、列隙 8，(375−16−8)/2 = **175.5 px/卡**，栅格分配为 175/176。不要叠加父级和 wrapper 的横向 padding。卡边各 2，内距各 6，净宽至少 159。头部给状态 64、品阶 36、「详」44、两段间距各 4，共 152。中部扣 36 珠和 6 间隙仍有 ≥117。下区三格各 ≤49，间距 4。所有数字与中文字形按实际字体量宽。
3. **高度。** 单卡目标 **128 px**，含上下边 4、上区 44、中区 48、下区 24、两道间距各 4。保留 44×44 的独立「详」热区，视觉键帽可小于热区。底栏 146，含状态与炼金台 44、槽条 24、进度和提示同排 16、操作 48、行隙共 14。确认与跳过同时出现时并排，确认约占 ⅔，跳过用短动词，原完整后果进入同屏提示及可访问说明。状态行把副标题收成一行，不叠加重复大标题或大计数牌。
4. **总账。** 默认顶 8 + 组头 44 + 间隔 6 + 卡 3×128 + 行隙 2×8 + 栅格到底栏 8 + 底栏 146 + 底 8 = **620 px**。距 667 尚有 47 px，供边界取整、安全区及长提示。上下分别取 max(8, safe inset)，只扣一次。例顶 20、底 34 时为 **658 px**。扣除现有 `.selection-main`、底栏、间隔占位和按钮外距的重复空间。位图也要覆盖旧 `.ui-overlay` 顶部 72 px。预算不是浏览器实测。
5. **数量变化。** 新旧均 1–3 时保留两列，不造可选空卡。仅一组或某组超过三张，且总数 ≤6 时，改用一个两列连续网格，逐卡保留来源，保持原全局索引与操作条。无可用弹时显示原空态。超过六张、系统放大或安全区确实不足时仅 wrapper 纵滚，底栏固定，滚动到末项仍可点「详」。标准六张默认字号不得靠滚动合格。普通选珠页、库存横轨和详情滚区不继承六卡规则。
6. **桌面。** `ui_updatePCLayout` 在视口宽 >1024 时迁移左右栏。`#game-container` 的 CSS 基线宽为 min(100vw, 100dvh × 9/16, 480px)，**1280×800 中央区按 450 px 预算**，不是 1280。左右各 12、列隙 12，单卡约 207×156，保持 2×3，组头 48，行隙 12，底栏可用 176，给数值、键盘焦点和留白扩容。左栏保留抽屉和配方 HUD，右栏保留炼金台，不复制节点。仅独立面板实际内容宽 ≥640 时可改上新下旧的 3×2，仍用同一索引、同一焦点顺序。390×844 用真实壳高，不把屏幕外剩余空间计入卡区。

### 4.4 操作与确认合同

- 卡身通过现有 `onToggle` / `ui_toggleReplaceAmmoCard(globalIdx)` 切换一次。保留 `role="button"`、`tabindex`、`aria-pressed`、`title`、`aria-label` 和可见状态同步。优先将卡身和「详」作为同一视觉卡内的兄弟控件，旧角色、数据与事件留在对应的真实热区。不得嵌套原生按钮。无论是否保留原委托层，父层 click 与 keydown 都要排除 `[data-vbc-info-btn]` 及其他子控件，且验证辅助技术能分别访问两个按钮。
- `.vbc-info-btn[data-vbc-info-btn="true"]` 按下、抬起、单击、Enter、空格都不能触发卡身。不要用父层 `preventDefault` 吞掉原生按钮的键盘激活。`onInspect` 只开 `#bullet-anatomy-overlay`，只有详情明确的 `.vbc-anatomy-select` 才可调用 `onToggleSelect`。Esc 先关 `#vbc-anatomy-bubble` 再关详情。保留图鉴、切入主膛等原场景动作和暂停恢复。重绘后按来源、全局索引和控件类型回焦，保留滚动位置。
- `maxSelect = min(CONFIG.gameplay.selectionReq || 3, 可供选择的数组总长度)`。大于零且已选数恰好等于上限才点亮确认。未满时提示还差几枚，例如「还需选 1 枚」，满选再点候选只提示，不挤走原选择。取消后连续重排，只有选择实际改变才走原保存逻辑。确认由 `sys_confirmReplaceAmmo` 复核有效性、唯一性和中断，未选走原库存逻辑。
- `#replace-ammo-skip-btn` 仅在有新弹且未封存时出现，仍走 `sys_skipReplaceAmmo`。提示须与现役优先、新弹补缺、余弹入库的实际结果一致。不得用清空勾选冒充跳过，不得把普通选珠的 `#skip-grind-btn` 或 `#skip-chaos-btn` 带入替换页。确认、跳过与切入炼金台均不绕开原阶段守卫。

## 5　各界面的落点

“三区”规定阅读顺序，不强制把战场、圆桌或铁砧都装进矩形卡片。每个场景先辨对象和状态，再读决策量，最后定位可执行动作或补充信息。共用的是信息位置、数字对齐和状态语义。

### 5.1 选弹、替换与首领奖励

| 入口 | 上区 · 身份 | 中区 · 决策 | 下区 · 补充或动作 |
| --- | --- | --- | --- |
| `src/ui_system.js` → `src/pixel/dom_cards.js` | `renderCard` 传入真实选择顺序、来源、品阶和评分上下文。像素模式仍走 `buildPixelAmmoCard`。 | 两个主题共用同一摘要，避免位图 `allRows.slice(0,4)` 把伤害挤掉。复合珠保留真实纹样和微缩简化。 | 卡内最多三枚微标，卡外 `ui_updateSelectionChoiceStrip`、提示与确认联动。进入普通选择时移除替换样式。 |
| `src/ui/bullet_card.js` | `.vbc-corner-bar` 保留左右锚点、角色和独立详键。 | `buildBulletCardModel` 提供形态、基础伤害、有效发数。轨道、试射、库存、熔炉保留 `compact/role/selected/disabled` 语义。 | 摘要走同一截取顺序。默认卡、`renderMysteryForgedCardHtml`、星条、详情和图鉴调用仍可用。没有详情入口的只读场景不得丢失必要信息。 |
| [src/ui/boss_pack_reward_ui.js](../../../src/ui/boss_pack_reward_ui.js) · `showBossPackSelection` | 方向、包稀有度、真实珠数。包的品阶不因内含超凡而改档。 | 料包图、包名和核心分布。`hasTranscendent` 为真显示「含超凡」，仅有概率才显示概率，不能把概率写成保证。 | 珠列作为一个整体，保留数量与明细，不把 6/8/10 珠误砍成 3 珠。`#boss-pack-reward-overlay` 内 `[data-bp-idx]` 仍一击领取并研磨，`pickedOnce` 防重复，不能仿照换弹加第二次确认。 |

### 5.2 战斗 HUD 与技能栏

- **身份。** [src/ui/hud.js](../../../src/ui/hud.js) 的 `ui_renderRecipeHUD`、`hud_renderAmmoQueue` 区分主膛、候补、空槽。主膛是正在使用的角色，不是「✓已选 #1」。`#combat-marble-dock` 的切换、长按解剖、禁用和焦点照旧。回合由 `resolveRunTargetRounds` 提供。
- **决策。** 本发基础值与出膛值分名，技能显示图标、是否可用、实际消耗或冷却。`src/styles/bitmap_ui.css` 的 `#skill-bar .skill-button`、`#combat-rune-charge-ui` 将保留量与临时量用实段和纹理区分，冷却遮罩不盖数字。不要把充能条误删成“星条噪音”。
- **操作。** 像素主路径是 [src/pixel/hud_combat.js](../../../src/pixel/hud_combat.js) 的 `drawSkillPanel` 与 `syncHotspots`，右下 2×2 保持三技能位和指南，保留 `combat_activateSkill`、`ui_openMobileSkillGuide` 与透明焦点热区。不能只改位图 CSS，不能重新显示 `#mobile-combat-dock` 覆盖炮台。`#info-drawer` 展开贴底、四标签一行，`.damage-dps-pill` 单行高 ≤26 px。按住查看不得开火或换弹。

### 5.3 工坊大厅三仪殿

- **身份。** [src/ui/workshop_hall_ui.js](../../../src/ui/workshop_hall_ui.js) 的 `buildWorkshopHallStations` 决定分馏研磨、倍率熔炉或熔炉精炼、符文锻造，以及可选第四席行商。回合、危机与唯一碎片读数留在 `.awh-header`。NPC 便条保留纸面深墨。
- **决策。** `src/styles/workshop_hall_diegetic.css` 保留圆桌实体、短名立体字、局部亮棱与透底幕。每席只强调一项当下差异，如可用、赠炉火或锁定原因。`.awh-prop-name-3d` 保持现有 17 px，`.awh-lock-hint` 提至 12 px。未聚焦席仍可读，锁因不能依赖 hover。
- **操作。** `[data-station]` 命中器物即按原逻辑选择，`data-locked` 项保留黄铜锁和原因，拦截点击。聚光是指针位置，`.is-selected-glow` 是一次选择反馈，均不画永久勾号。底部直接开战是主操作，弹药库仍可查。不得把圆桌改为固定 390 px 缩放面板。

### 5.4 符文发射器、炼金台与锻铁台

| 入口 | 身份 | 决策 | 动作与保护 |
| --- | --- | --- | --- |
| [src/ui/rune_launcher.js](../../../src/ui/rune_launcher.js) · 符文 | `#rune-grid-container` 的 3×3 格保留 `data-state`、稀有度边与 1–3 枚等级宝石。 | 格内只留图标和点位，选中后在信息板列名称、主属性与真实增量，勿把等级点当选择数。 | `#rune-merge-btn`、`#rune-reforge-btn` 保留合成与重铸条件、消耗、原因。图鉴解释配方，切页不丢草稿。 |
| 同文件 · `_ui_updatePotionAlchemyPreview` | `#potion-preview-card` 区分当前已封装与正在投料，保留 `[data-potion-preview-info]`。 | 封装前只给稳定性、已投入数与后果，不泄露隐藏节点、法术或结果。 | 稳定时 `#potion-confirm-btn` 与 `#potion-continue-btn` 相邻可达。「手动接触封装」或覆盖为主，「继续投料（选择符文）」只聚焦，不自动消费。覆盖、离开仍经原中断处理。 |
| [src/ui/rune_anvil_ui.js](../../../src/ui/rune_anvil_ui.js) · `openRuneAnvilForge` | 碎片余额、当前阶位和剩余炉温。 | `#rune-anvil-canvas` 保留白圈、青环和金线。`drawForgeCaption` 现为 13 px，长文拆成实际结果和下一阶提示，不横压字形。`[data-raf="tiers"]` 继续播报真实进度。 | 保留 `[data-raf]` 的 strike、claim、close、codex 和阶段切换。`renderAnvilOverforgeRisk` 的损失与保留结果同屏，危险不只靠红色。挥锤与领取不能因重排交换热区。 |

### 5.5 行商、商店、抽珠、遗物与结算

| 入口 | 身份 | 决策 | 动作与保护 |
| --- | --- | --- | --- |
| [src/ui/run_shop.js](../../../src/ui/run_shop.js) · `ui_renderRunShop` | 品阶文字、物品名、原 3 px 色条。 | 主读数为价格与所得，买不起写清还差多少。hover 提亮底面，不把商品边改成选中金。 | `[data-item-id]` 购买、`[data-info-idx]` 查详情。保留会话 ID、原库存、焦点与一次扣款。买不起保留品阶色。 |
| [src/ui/shop.js](../../../src/ui/shop.js) · `ui_renderShop` | 分类、余额及当前升级对象。 | 当前→升级后、可支付价格同位对齐，封顶不伪装可升级。 | `#shop-items-container` 内滚，详情与购买分开，保留 `#shop-upgrade-preview`、不可用原因、`aria-disabled` 和返回。 |
| [src/ui/marble_shop.js](../../../src/ui/marble_shop.js) + `src/styles/marble_shop.css` | `#marble-shop-dialog` 内保留分类、余额、每枚概率入口。 | 三枚揭晓槽同位，未揭晓不提前染结果色。价格与购买后余额或缺口相邻。 | `#marble-shop-buy` 原位禁用，`#marble-shop-reveal-skip` 独立。「直接看结果」不重抽。保留结果聚焦、`aria-live`、连击防护和减弱动态路径。另一个物理摇奖场景保留真实出球过程。 |
| `src/ui/shop.js` · `ui_showRelicSelection` | 普通三选一保留单行三张、实际稀有度与默认选择，调试挑选器单独处理。 | 每卡一个图标、名称和核心收益，完整规则进 `[data-relic-info]`。 | `#relic-container` 内选择只更新 `aria-pressed` 和预览，`#relic-confirm-btn` 再领取。详情不领取，重抽、跳过和原路返回不变。 |
| [src/ui/game_over.js](../../../src/ui/game_over.js) · `#gameover-content` | 胜负、回合和本局主要所得。 | `data-go-tab` 的 overview、loadout、ammo 对应原 `data-go-panel`。末轮弹药从纯文本清单改为只读三区卡，读 `terminalAmmo` 快照，不拿下一局队列。 | `.alch-scroll-list` 内滚，`.alch-shell-footer` 固定。结算保存失败只给重试，成功后才按模式显示再来、无尽、主圣所或商店。保留 `aria-selected` 与奖励幂等。 |

## 6　给 @codex-ui-system 的硬验收清单

### 6.1 界面和操作

先保存相同输入的改前、改后画面、控件树和事件计数。标准局非教程，像素默认与 `?art=bitmap` 分验。每项用真实入口操作，单凭结构存在、截图张数、静态通过或零观察不得判通过。

- [ ] **六卡同屏。** 375×667、390×844、1280×800 均跑 3 新＋3 旧，在 0/3、2/3、3/3 截图并读矩形。六个卡身、六个「详」、来源、合成入口（应出现时）、状态条、确认与可见跳过均完整位于各自可视交集。根和标准六卡滚区均满足 `scrollHeight ≤ clientHeight + 1`、`scrollWidth ≤ clientWidth + 1`，实际无遮挡。第六张不能靠滚动、缩字或隐藏操作才出现。额外回归 430×932、1280×720、1440×900。
- [ ] **极限与重排。** 空、1、2、仅旧弹、合成封存、4+2、超六、长名、多特殊、满层、放大字号均可达末项。1280→375→1280 后只有一组真实节点，侧栏迁移正确，非当前 `#phase-rune-launcher` 无残留遮挡。卡片选择前后位移 ≤1 px。详情返回焦点可见，页面不跳回首行。
- [ ] **半秒首读。** 这是建议采用的项目验收实验。每端 12 次有效展示、至少 3 名未参与绘制的玩家。事先指明目标格，随机置换六卡，展示 500 ms 后遮罩，再问该格的基础伤害、总发数和形态。六个位置各两次，覆盖单发、连发及易混形态。每端三项全对 ≥10/12，记录错读的是哪一项。另不限时核对选中槽序与实际操作。无真人记录时写「未测」，不能用概念评分或自动截图冒充。
- [ ] **图底和去噪。** 加载实际字体及像素套件后检查最终字号、行高、数字宽度、图像加载和最暗/最亮衬底。每卡仅三个视觉组、微标 ≤3、首屏无星条墙、无被截断的形态或数值。文本 ≥7∶1，必要边缘 ≥3∶1。可见图片 `complete` 且 `naturalWidth > 0`。灰度下未选传说、已选普通、已选史诗、超凡、不可用与键盘焦点仍能分别识别。
- [ ] **热区与键盘。** 改造的卡身、详键、确认及次操作可点击区域均至少 44×44 CSS px，主 CTA 高 ≥48。用中心和四角命中测试确认没有透明覆盖。Tab 可分别到达，Enter/空格各激活一次，查详、关详、Esc、拖动滚动均不改选择。弹层阻断 pointerdown/up、mousedown/up、touchstart/end，关闭 250 ms 后底层无开火、换弹、抽屉或购买。检查可访问树里有两个独立且有名称的动作。[W3C，增强型目标尺寸](https://www.w3.org/WAI/WCAG22/Understanding/target-size-enhanced.html)
- [ ] **状态对账。** 三新三旧，`selectedIndices=[4,0]` 时旧 4 为 #1、新 0 为 #2。只查新 2 不变，取消 4 后新 0 变 #1。选满再选第四枚不得替换、写档或改变顺序。满选确认只提交一次，按选择顺序装填，未选按原规则入库，刷新核对。另测跳过、封存、工坊回战、投料中断和两枚相同配方。
- [ ] **数值反例。** 用第 2 节三组反例在两主题、卡面、详情和 HUD 对照。另测 `damage=50, multicast=50, scatter=50`，摘要是「伤50 ×51」，不是 ×11，散射解释另列。核对单层特殊、未揭晓态、精炼专精名与层数。无意义微标不能占据首读位。
- [ ] **跨页。** 依次检查 HUD 技能释放/查看、圆桌锁定与行商席、炼金继续/覆盖、锻铁首锤与超锻、行商余额不足、抽珠连按、遗物详情及领取、结算重试。确认每种不可逆操作只触发一次，错误路径可返回。浏览器验收按项目入口核实硬件 GPU，记录控制台与请求失败数，跳过项不能计通过。

### 6.2 选择器和事件红线

**保留全部既有 DOM ID、ARIA、键盘路径、事件绑定和委托数据**。下列是重点抽查，不是可删除其余项目的白名单。对相同场景、相同状态逐项比较改前后的 ID 集合、可访问名称、角色、焦点顺序、禁用状态、监听回调结果和触发次数。动态节点按实际显隐核对，不保留失效占位节点来过测试。

| 链路 | 必须保留的锚点 |
| --- | --- |
| 选择壳与状态 | `#phase-selection`、`#marble-selection-grid`、`#marble-preview-panel`、`#recipe-hud-container`、`#selection-mode-label`、`#selection-mode-subtitle`、`#selected-count`、`#selected-required-count`、`#selection-choice-strip[aria-live="polite"]`、`#selection-progress[aria-hidden="true"]`、`#selection-action-hint` |
| 选择操作 | `#confirm-selection-btn`、`#replace-ammo-skip-btn`、`#skip-grind-btn`、`#skip-chaos-btn`、`.selection-rune-entry`、`.ammo-fusion-entry`。原 `disabled`、`aria-disabled`、`ui_toggleReplaceAmmoCard`、`sys_confirmReplaceAmmo`、`sys_skipReplaceAmmo`、`sys_saveRunState` 按原条件触发 |
| 卡与详情 | `.replace-ammo-card`、`.px-ammo-card`、`.vbc-card`、`.vbc-rail`、`.vbc-corner-bar`、`.vbc-stats-inline`、`.vbc-info-btn`、`data-vbc-info-btn`、`data-tier`、`data-overall-stars`、`data-scoring-depth`、`infoBtnAttrs`、`dataAttrs`。保留 `#bullet-anatomy-overlay` 的 dialog、`aria-modal`、`#vbc-anatomy-bubble`、`[data-bubble-trigger]` 与图鉴、选择、换膛及关闭回调 |
| 独立场景 | `#normal-workshop-dispatch-overlay`、`#phase-rune-launcher`、`#rune-anvil-forge-overlay`、`#run-shop-overlay`、`#phase-shop`、`#phase-relic`、`#phase-gameover` 及第 5 节全部入口。保留原焦点迁移、遮罩、暂停、滚动与清理逻辑 |

### 6.3 自动化红线与本次只读基线

以下命令在项目根运行。**当前结果是改造前基线，不是改版放行结果。** 本轮未生成清单、未改测试或源码。

| 命令 | 本次实跑 | 不得破坏的断言 |
| --- | --- | --- |
| `node tests/validate_v169_p1_fever_anvil_boss_shop_orb_book.mjs` | **14/14 通过** | C1 Fever 条真实可见，主规则 relative、flex、宽及最大宽 100%、高 ≥18 px、overflow hidden，无 clip 隐藏，保留「狂热 FEVER / 狂热激活」与阶梯闪动。C2 锻造塑形 28/17/5、上限 100、首锤不假满，锤摆与震动分档。C3 首领主条 11 px、描边 1 px、尾条无 CSS transition、停留 260 ms、阶段刻线和名称兜底。C4/C6 预警音与微特效不变。C5、C7 见下。 |
| `node tests/validate_v170_roundtable_v2_pwa_and_bgroup.mjs` | **30/31，C5.2 失败** | C1/C2 散射主芯与预警不变。C3 目标回合统一、锁席不可触发。C4 圆桌布局、短名和反馈时序保持。C5 PWA 清单、持久缓存、版本戳与更新器不能因样式改动失效。 |
| `node tests/validate_v172_cap50_perks_affix_fibvenom_scatter20.mjs` | **36/36 通过** | 50 层上限、1/10/20/35/50 阶段、1/2/3/5 注入成本、溢层、单层特殊、专精、毒伤及散射按现有规则。词条与强化不冒充基础属性。 |
| `node tests/ui_adversarial_gate.mjs` | **60/61，G6 一项失败** | 以当前脚本为准，不能只按旧文档的 26 项计数。保留 G1–G8，包括滚动防裁切、主题隔离、复合图标、星条与详情、输入隔离、物理机台和版本一致性。 |

- **v169 C5 / C7。** `run_shop.js` 的 `.rs-rarity-tag` 有真实可见文案，来源为 `it.rarityLabel || rarityTok.label`，保留转义和显式 px 字号。`RARITY_TOKENS[it.rarity]` 下发 `--rs-rarity-border`，主边及左 3 px 条继续读它。`.run-shop-item.is-unaffordable, .run-shop-item:disabled` 只把边改成 dashed，不改边色或重写变量。这是行商交易卡与多选弹卡的区别。保留第 3.3 节字号模板、`isMicro`、穿透轮廓 1.92/0.44、图鉴和缓存断言。
- **v170 C3 / C4。** `hud_combat.js`、`ui_system.js`、`workshop_hall_ui.js` 不各写模式分支。锁用 `AWH_ICON.lock('is-brass')`，零 emoji。保留 `workshop_table_cutout.png`、100% 流式舞台、`--awh-table-w`、唯一顶部 `.awh-frag-pill`、对称标题和底深顶浅半透明幕。不恢复旧抽屉、空席和二次待确认栏。`.awh-prop-name` 的 420 px 透视、preserve-3d、18° 倾角和 `awhFloat3d` 保留。真实点击反馈和推进 240 ms，合成点击或减弱动态路径立即推进，锁席两者都不推进。
- **v172 B2 / C6。** `rune_launcher.js` 继续清空 `activeElementResonances` 并隐藏 `#rune-resonance-summary`。保留 `buildAttrProgressHtml` 的 `data-layer-cap="50"`、`data-layer-attr="damage"`，`buildRefinementAffixBadges` 与 `buildMasteryBadgesHtml` 可读到「余烬熔痕 Lv.2」和 `.vbc-affix-chip`。保留 `data-refine-mode="condensation"`、精炼专精、溢层、50 层封顶。不能恢复旧淬火、浓缩转化文案或 `data-refine-recipe`。散射 2 层为三实体，主弹与两枚各继承 20% 的子弹，不改变连射读数。
- **既有两项失败。** 独立执行 `node scripts/build_pwa_manifest.mjs --check` 返回 1，报告清单过期。G6 中 [src/spawn_system.js](../../../src/spawn_system.js) 887 有 `normalizeDamageFloatDisplay(text, color)`，但断言还查 `below_enemies_shallow_horizontal`。[src/combat/trajectory_guard.js](../../../src/combat/trajectory_guard.js) 114–116 对严格水平空带使用 `horizontal_empty_band`。这说明静态锚点不匹配，不能由此判定所有近水平轨迹行为相同，也不能补一条注释蒙混过关。由清单和战斗逻辑各自负责人核对，改版回归需区分原失败与新增失败，未全绿不得宣称发版通过。
- **实施后复验。** 先按改动复跑上表，再覆盖 `tests/validate_v12_systems.mjs`、`validate_v132_visuals_ux.mjs`、`validate_v133_ui_refinement.mjs`、`validate_v151_scoring_scale.mjs`、`validate_v151_anatomy_bubble.mjs`、`validate_v151_ui_shell_noscroll.mjs`、`validate_mobile_ui_contracts.mjs`、`validate_pixel_art_mode.mjs` 和相应场景测试。保留 `.vbc-rail` 的 `flex: 0 0 auto !important`、原星条导出、独立详键和单发禁显约束。按移动门禁补 `node tests/diegetic_reload_state.mjs`、`node tests/meta_upgrade_levels.mjs` 与 `python scripts/generate_index.py . --src-dirs src --check`。只读设计交接不等同于上述工程复验。

**交验材料**　提交同一配方与视口的改前/改后对照、最终字号和对比度、六卡与底栏矩形、键鼠触屏操作前后状态、半秒试次结果及命令读数。每个失败要能追到具体控件、输入和复现步骤。先验换弹闭环，再核对共用卡片和其他场景。
