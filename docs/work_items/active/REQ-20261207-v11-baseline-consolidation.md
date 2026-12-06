# REQ-20261207-v11-baseline-consolidation · Ver 10.0–11.1 全量沉淀与新基线重建

- Status: `Done / Current`
- Baseline Version: `Ver 11.1`（缓存版本 `v20261207-v111`，分支 `refactor/v9-milestone1`）
- Production Deployment: Railway `echo-alchemist` 部署 `f6f0c2c2-6cf6-4c8e-ba24-3662efbda392`（`SUCCESS`，`https://echo-alchemist-production.up.railway.app/`）
- Owner: Echo Alchemist 项目主线

## 1. 本次基线沉淀范围（Ver 10.0 → Ver 11.1）

1. **核心玩法与物理重构**
   - **纯 2D 刚体物理炼金倍率熔炉**（`src/plinko_fusion.js`、`src/ui/plinko_fusion_ui.js`）：10 行 55 钉 + 11 动态随机突变倍率槽（`×0~×4`）+ 12 道物理金属隔板 + 真实重力/弹跳/倾台微调 + 副弹拆珠/属性球螺旋融合/原→新形态蜕变与属性对比面板。
   - **纯 2D 刚体物理炼金摇奖机**（`src/ui/gacha_ceremony.js`、`src/ui/workshop_hud.js`）：遗物主导弹珠解锁池，球舱投入 40 颗真实刚体弹珠（未解锁稀有属性含 1 颗发光奇迹金珠 = 2.5% 物理出球率），三叶黄铜搅拌桨物理搅动 + 底闸自然落出 3 枚手牌 + 向下运镜滑入钉盘。
   - **持久化弹药库存系统**（`src/combat/ammo_vault.js`）：最多 18 枚跨回合持久保存，替换换下的子弹自动入库不消失，倍率熔炉优先从库存抽取副弹（保护现役 3 槽）。
   - **10 大属性复合分层视觉规范**（`src/render/composite_ammo_visuals.js`）：统一颜色语义（伤红/穿透紫/反弹粉/粉→紫穿透反弹渐变/闪电黄/散射炮台堆叠/火粒子/冰晶/毒描边/回响虚影火星尾烟/激光光球滤镜），全链路贯通钉盘弹珠、战斗弹体、炮台备弹堆叠、子弹替换卡与熔炉/摇奖机。
   - **炼成实弹预演演出**（`src/ui/bullet_showcase.js`）：旋转后坐力黄铜炮台 + 武装晶石靶标血条与碎晶反馈 + 左下角属性铭牌 + 一键装填出战。
   - **战斗节奏与数值可读性硬化**（`src/combat/trajectory_guard.js`、`src/pixel/enemy_readouts.js`、`src/spawn_system.js`）：水平空带死弹首帧消除、长循环自动加速、大额伤害子弹时间慢动作、1 位半透明小字号敌人血量小数、纯色 `-N` 伤害飘字（剥离冗余文字/emoji 前缀）。
2. **移动端 `375×667` 对抗门禁与 UI 清理**
   - 建立 8 道移动端 UI 对抗门禁规范（[`docs/qa/mobile_ui_adversarial_gate.md`](../../qa/mobile_ui_adversarial_gate.md)）与 26 项自动化断言（`tests/ui_adversarial_gate.mjs`）。
   - 恢复战斗底部黄铜像素炮台与原生顶栏；修复 `#info-drawer` 贴底高优先级展示与「秒伤 0」单行排布；移除钉盘热力图/轨迹回放与「瞄准增幅钉/连射槽」冗余按钮；修复连射槽随机分布、「钉盘商店」高亮可用、子弹替换卡片零截断及多页顶部留白。
3. **文档与索引基线重建（本批次）**
   - 27 张历史已完成需求卡归档至 `docs/work_items/archive/`；18 份过期历史规划文档归档至 `docs/archive/2026_planning_archive/`；根目录一次性旧脚本与 `_work/`/`artifacts/` 归档清零。
   - 新增 L2 文档总索引 [`docs/README.md`](../../README.md) 与 Ver 11 权威总设计文档 [`docs/design/v11_architecture_and_systems.md`](../../design/v11_architecture_and_systems.md)，同步更新 `README.md`、`AGENTS.md`、`TODO.md`、`docs/core_mechanics.md`、`docs/architecture/game_flow.md`、`docs/architecture/architecture_map.md`、`docs/qa/mobile_ui_adversarial_gate.md` 与 `.cursor/rules/` 相关规范。
   - 升级仓库内 `scripts/generate_index.py` 至 `code-indexer v2.3.0`，全量重建 `.cursor/rules/auto_index/`（`code-index-meta/v2` + SHA256 清单，零漂移）。

## 2. 验收证据

- 语法与单元测试：`node --check` 16/16 文件通过；`tests/ui_adversarial_gate.mjs` 26/26 通过；`tests/diegetic_reload_state.mjs`、`tests/meta_upgrade_levels.mjs` 及多组 `validate_*` 静态回归通过。
- 实机 `375×667` 验证：线上 `https://echo-alchemist-production.up.railway.app/?nosw=1` 0 报错跑通遗物页 → 物理摇奖机 → 钉盘研磨 → 实弹预演 → 战斗/伤害抽屉 → 物理倍率熔炉与进化对比面板。
- 索引健康度：`code-indexer --src-dirs src --check` 返回 `0`（零漂移）；`repo-indexer audit_index_health.py` 活跃入口零 `warning`。
