# Echo Alchemist V2 (回声炼金师) — Ver 11.1

> 基于 HTML5 Canvas 与原生 ES Modules 开发的**移动端优先回合制 Roguelike 弹珠炼金打砖块游戏**。
> 默认采用自研程序化像素风美术管线（`?art=pixel`，可通过 `?art=bitmap` 切换旧位图模式），移动端以 **`375×667`** / **`390×844`** 竖屏为核心体验基线。
>
> **生产环境**：[`https://echo-alchemist-production.up.railway.app/`](https://echo-alchemist-production.up.railway.app/)

---

## 1. 核心玩法循环（Ver 11.1 标准 20 回合局）

1. **遗物与纯 2D 物理摇奖机**（[`src/ui/gacha_ceremony.js`](src/ui/gacha_ceremony.js)）
   - 局内持有遗物决定可抽取的属性弹珠池；球舱投入 **40 颗真实 2D 刚体弹珠**（未解锁稀有属性恰放 1 颗发光奇迹金珠 = **2.5% 物理奇迹出货率**）。
   - 三叶黄铜搅拌桨真实碰撞搅动 → 底部物理滑门开启依次落出 3 枚手牌 → 向下运镜无缝滑入下方钉盘。
2. **研磨钉盘阶段**（[`src/game_phase.js`](src/game_phase.js)、[`src/plinko_physics.js`](src/plinko_physics.js)）
   - 投掷 3 枚弹珠碰撞钉盘收集/变异属性，并支持随机分布的连射槽、钉盘编辑、符文灌注与「钉盘商店」。
   - 支持**真机陀螺仪 + 触控滑条 / 键盘 3D 倾台微调**（克制手感，真实碰钉偏转物理冲量）。
3. **炼成实弹预演与弹药库存**（[`src/ui/bullet_showcase.js`](src/ui/bullet_showcase.js)、[`src/combat/ammo_vault.js`](src/combat/ammo_vault.js)）
   - 研磨成品后展示可旋转后坐力黄铜炮台实弹试射晶石靶标；替换阶段换下或未入选的子弹**自动存入持久弹药库存（上限 18 枚）**，不白白消失。
4. **战斗阶段与沉浸式像素炮台**（[`src/combat_system.js`](src/combat_system.js)、[`src/pixel/hud_combat.js`](src/pixel/hud_combat.js)、[`src/render/composite_ammo_visuals.js`](src/render/composite_ammo_visuals.js)）
   - 底部原生像素黄铜炮台 + 散射堆叠备弹 + 3×3 符文盘 + 右下 2×2 像素技能栏；顶栏内置回合进度、首领倒计时/破绽图标与伤害统计抽屉。
   - 10 大属性分层复合视觉（伤红裂纹、穿透紫箭、粉→紫穿透反弹渐变、金黄电弧、火粒子、冰晶、毒绿描边、回响虚影火星、激光光球）；纯色 `-N` 伤害飘字、至多 1 位半透明小号血量小数、水平空带死弹即时消除与长循环自动加速。
5. **R2+ 工坊调度与纯 2D 物理倍率熔炉**（[`src/plinko_fusion.js`](src/plinko_fusion.js)、[`src/ui/plinko_fusion_ui.js`](src/ui/plinko_fusion_ui.js)）
   - 回合整备三选一：**研磨新弹珠 / 炼金倍率熔炉 / 首领破绽克制符文**。
   - 倍率熔炉优先从**弹药库存**挑副弹拆珠，经 **10 行 55 钉 + 11 动态随机突变倍率槽（`×0~×4`）+ 12 道物理隔板**的纯 2D 刚体物理弹跳决出增益，随后播放**属性球合入蜕变演出与「原属性 → 新属性」对比面板**。

---

## 2. 项目架构与核心源码导航

项目采用**无构建零框架原生 ES Modules + 组合模式（Composition via bind）+ EventBus** 架构，已彻底移除历史 Mixin 模式：

| 模块目录 / 文件 | 核心职责 |
| :--- | :--- |
| [`index.html`](index.html) / [`sw.js`](sw.js) | 应用入口、响应式布局与 Service Worker 双层缓存（资源 `cache-first`，代码 `network-first` + `no-store`） |
| [`src/core.js`](src/core.js) / [`src/event_bus.js`](src/event_bus.js) | `Game` 核心控制器、子系统组合注入与事件总线 |
| [`src/game_system.js`](src/game_system.js) / [`src/game_phase.js`](src/game_phase.js) | 主循环、存档安全点、3D 倾台状态机、阶段流转与钉盘初始化 |
| [`src/combat_system.js`](src/combat_system.js) / [`src/combat/`](src/combat/combat.md) | 战斗结算、伤害统计、弹药库存（`ammo_vault.js`）、弹道守卫（`trajectory_guard.js`）、炮座装填与 DDA |
| [`src/plinko_fusion.js`](src/plinko_fusion.js) / [`src/ui/plinko_fusion_ui.js`](src/ui/plinko_fusion_ui.js) | 10 行 11 槽动态突变倍率引擎、纯 2D 刚体物理 Plinko 与合成进化对比演出 |
| [`src/ui/gacha_ceremony.js`](src/ui/gacha_ceremony.js) / [`src/ui/bullet_showcase.js`](src/ui/bullet_showcase.js) | 40 球纯 2D 物理摇奖机（2.5% 物理奇迹金珠）与炼成实弹预演 |
| [`src/render/composite_ammo_visuals.js`](src/render/composite_ammo_visuals.js) / [`src/pixel/`](docs/design/pixel_art_mode.md) | 10 大属性复合分层渲染器、程序化像素炮台/敌人/HUD/血量读数与卡片组件 |
| [`src/entities.js`](src/entities.js) / `src/entities/enemy.js` / `src/entities/projectile.js` | 弹珠、钉子、敌人、子弹实体物理与碰撞 |
| [`src/config.js`](src/config.js) / [`src/rune_config.js`](src/rune_config.js) / [`src/rune_system.js`](src/rune_system.js) | 全局平衡表、遗物/技能/熔炉天赋库、符文与符文之语词条系统 |
| [`src/systems.js`](src/systems.js) / [`src/ui_system.js`](src/ui_system.js) / `src/ui/` | 真理之书、试炼场、工坊调度、商店、伤害抽屉与各类交互面板 |
| [`src/audio.js`](src/audio.js) / [`src/music_engine.js`](src/music_engine.js) | Web Audio 延迟初始化音效与暗黑炼金动态音乐合成器 |

---

## 3. 文档与索引体系（新基线入口）

| 入口文档 | 用途 |
| :--- | :--- |
| [`AGENTS.md`](AGENTS.md) | AI Agent 全局协作规范、编辑决策树、Git 收尾闸门与规则入口 |
| [`docs/README.md`](docs/README.md) | L2 正式文档总索引（设计、架构、合同、QA 门禁与归档导航） |
| [`docs/design/v11_architecture_and_systems.md`](docs/design/v11_architecture_and_systems.md) | Ver 10.0–11.1 权威总设计文档 |
| [`docs/qa/mobile_ui_adversarial_gate.md`](docs/qa/mobile_ui_adversarial_gate.md) | `375×667` / `390×844` 移动端 UI 8 道强制对抗验收底线 |
| [`docs/work_items/README.md`](docs/work_items/README.md) · [`TODO.md`](TODO.md) | L1 工作项账本与项目里程碑大盘 |
| [`.cursor/rules/auto_index/INDEX.md`](.cursor/rules/auto_index/INDEX.md) | `code-indexer v2.3.0` 生成的大文件函数级精准索引（严禁手改） |
| [`docs/archive/README.md`](docs/archive/README.md) | L4 历史规划、旧脚本、已归档需求卡与原型素材归档 |

---

## 4. 本地运行、验收门禁与缓存调试

```bash
# 1. 启动本地静态服务（默认端口 3002）
npm start

# 2. 核心自动化验收门禁（提交与部署前必跑）
node tests/ui_adversarial_gate.mjs
node tests/diegetic_reload_state.mjs
node tests/meta_upgrade_levels.mjs

# 3. 代码函数索引漂移检查（0 = 零漂移，2 = 存在漂移）
python scripts/generate_index.py . --src-dirs src --check
```

- **跳过 Service Worker 调试最新代码**：访问 URL 追加 `?nosw=1`；
- **美术模式切换**：默认像素风（`?art=pixel`），旧位图模式可通过 `?art=bitmap` 切换。
