# 弹珠备战、炮台装填与暗黑敌人

玩家在现有线上版本 `63aaa1f` 指出，词条看不出不同的魔像，拿弹珠和研磨的入口割裂，炮台看不出符文与装填情况，并要求找回曾认可的暗黑护盾。完整验收通过后直接更新现有 Railway 服务。

| 玩家要解决的问题 | 改动与证据 |
|---|---|
| 弹珠从哪里来、什么时候研磨 | 游戏设计师重新定义购包、领取和备战。独立模拟玩家分别从桌面和手机尺寸触摸入口走到首发。商店扣款 18，带包跨回合和刷新可恢复。[流程设计](../../design/workshop-emplacement/workshop/研磨与编辑.md) · [购包与续玩](../../design/workshop-emplacement/workshop/购包与续玩.md) · [玩家试玩](../../design/workshop-emplacement/player/新版试玩.md) |
| 研磨与钉盘编辑 | 预览落点、投珠、查看成品、装填依次由玩家触发。编辑在草稿中完成，应用才扣融合材料。[工作台界面](../../design/workshop-emplacement/workshop/工作台界面.md) |
| 本发、候弹与符文 | 实体后膛、侧备弹轨与基座九格分别读取各自的游戏对象。研磨成品、炮口伤害和实际发数共用计算。保存后恢复三次，飞剑一柄、普通弹四发、风弹一发。[炮台与发射](../../design/workshop-emplacement/turret/README.md) · [出膛实测](../../design/workshop-emplacement/turret/ground-discharge.json) |
| 靠造型和动作辨认敌人 | 19 种词条的外形、四个核心词条的 16 种组合、9 个敌种基底和 8 位首领接入战场。普通受击、施法和死亡由对应游戏事件触发。[敌人本体与动作](../../design/workshop-emplacement/enemies/README.md) · [实战死亡分镜](../../design/workshop-emplacement/effects/死亡动作.md) |
| 认回暗黑原盾 | 已恢复十六组魔像、八位首领、六月二十九日七种完整盾膜，并用旧代码重放两次实际定向命中。[原件、动图与来源](../../design/workshop-emplacement/history/README.md) |

独立评审记录了飞剑多报一发、死亡橙色雾层覆盖本体、首发教程触摸遮挡的反例、修正及复测。浏览器使用 Chromium 的鼠标和触摸模式。[前置评审](../../design/workshop-emplacement/review/前置验收.md) · [候选评审](../../design/workshop-emplacement/review/候选验收.md)

玩家已确认魔像、首领与六月二十九日贴体盾膜。七种材质与 40 种轮廓均已接入。普通盾最后一层沿轮廓略扩后淡出，偏折膜额外显出四条青色短纹。独立复验已通过。[三版同步回放](../../design/workshop-emplacement/shields/evidence/june-before-after.gif) · [复刻终验](../../design/workshop-emplacement/review/护盾终验.md)。

现有 [Railway 正式游戏](https://echo-alchemist-production.up.railway.app/) 已发布游戏提交 `a2419ad2eb06da19357b23833241a34ce5523537`，部署记录 `82674fad-e5d7-4479-9cdb-a50362955f1b`。首页、缓存脚本、炮台、工作台、敌人结算、护盾图集、公共时长表及首领图集的 HTTP 响应均与发行提交匹配。[线上文件核对](../../design/workshop-emplacement/review/证据/railway-dark-release.json) · [线上复验](../../design/workshop-emplacement/review/护盾终验.md)[里程碑](../../../_work/workshop-emplacement/MILESTONES.md)

## 集成验证

正式需求工作区通过项目的 `npm start` 从 3002 端口提供游戏。首页、缓存更新脚本、工作台代码及首领图集均与本地发行文件逐字节相同。禁用跨站资源的新客户端与升级已有缓存的客户端均能开局。

| 实际检查 | 结果 |
|---|---|
| 桌面鼠标和手机尺寸触摸 | 从首页取得首包、投下研磨、装填、开火、退出并重新开始。四档界面浏览器回归 32/32，钉盘浏览器回归 9/9。首发提示在 375×667 避开九名敌人，在 390×844 位于画布上方。 |
| 付费包与恢复 | 正式商店的扣款、待用包、恢复和队列回归 24/24。三种实际研磨成品分别在刷新后拖瞄发射，基础、出膛与调度数相符。 |
| 热区与弹道 | 390×844 模拟触屏的基座为 46×49 CSS 像素，玻璃弹膛为 46×44。实弹飞行连续八帧读到弹体与相邻轨迹点。 |
| 像素资产与性能 | 像素模式 210/210。八位首领的六帧动画由项目内原件重建，图集字节完全相同。三档保留本体、受击方向和死亡裂口，画质预算控制碎片数。火系首领死亡十五帧样本的橙光覆盖均低于 1%。 |
| 七种护盾 | 相同魔像承受两发 40 伤，逐发生命 130、110，余盾 1、0。普通盾格挡第 26 刻、末层第 28 刻消失。蓄能甲抵掉 45 伤中的 15 点时显形 16 刻。鼠标和浏览器模拟触屏均以真实炮弹完成。图集重建逐字节相同，3,360 组方向、占格、材质与画质组合通过。 |
| 发布前线上基线 | 正式服务的缓存脚本和战斗 HUD 均返回 HTTP 200，内容与已部署的 `63aaa1f` 相同。 |
