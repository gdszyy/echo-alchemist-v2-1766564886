# 浏览器实玩证据

Chromium 156.0.8078.4，DPR 1。桌面采用 1366×900 和鼠标，移动采用 390×844 和 Chromium 触摸模拟。移动操作从屏幕坐标点按、滑动或拖动，逐次记录命中元素。所有回合、掉落和自然失守都由正常游戏推进。本次操作者为 Codex，真人试玩和移动真机测试尚未执行。

| 样本 | 范围与结果 | 原始记录 |
| --- | --- | --- |
| 用户原目录，HEAD `6f5a74e`，含原有未提交工作 | 只读加载原入口及实际资源，开始炼成、确认遗物、研磨、进入首回合战斗。画布为 480×853，CSS 图像采样为 `auto`。0 个页面异常、HTTP 错误或请求失败。 | [旧现场](legacy-checkout-desktop.json) |
| 任务父版本 `01a124a` | 从 Git 对象读取运行时入口、脚本与资源。桌面及手机达到回合 2、放弃返回、重开。桌面另一次试跑自然失守，结算页显示完成 12 回合，再开一局后实际复射，弹药从 3 减至 2。 | [桌面](before-desktop.json) · [手机](before-mobile.json) |
| 工坊任务分支 | 桌面及手机经首页、遗物、研磨、拖动发射到回合 2。桌面放弃以后新开一局，使用游戏内 3× 速度，正常失守，结算显示完成 18 回合。选择“再来一局”、领取遗物并重新研磨后，第 1 回合再次发射，弹药从 3 减至 2，场内有 1 枚投射物。 | [桌面](after-desktop.json) · [手机](after-mobile.json) · [失守](after-desktop-terminal.png) · [再次发射](after-desktop-terminal-retry-fired.png) |

### 两项缺陷复测

- 原像素首页标题的背景和字形填充色都是 `rgb(239,199,90)`。工坊版背景为透明，截图可读出两行“Echo Alchemist”。[改前样式](before-title.json) · [改前画面](before-desktop-home.png) · [改后画面](after-desktop-home.png)
- 手机第 2 回合点可见敌人，查阅详情，然后点暂停、上滑设置区、放弃本局。父版本带着打开的详情抽屉回首页，点抽屉右上角的 × 后才能重新开始。主动打开详情的修前样本复现 1/1，常规未打开详情的对照样本 0/1。工坊版在同一路径打开详情成功，返回首页时抽屉状态与实际可见状态均已关闭，原位点“开始炼成”成功。[修前触点与恢复](abandon-before.json) · [修前遮挡](abandon-before-exit.png) · [改后查敌](after-mobile-open-enemy.png) · [改后返回](after-mobile-exit.png)

### 画布与碰撞

- 手机舞台上缘在 y=75.33，画布 390×693。正常触摸选遗物后舞台与画布上缘保持对齐，研磨、战斗的暂停热区中心 (375,90.33) 可点。开发时定位器自动滚动造成的裁切已用纯触点复核。[基线逐阶段边界](before-mobile-bounds.json) · [改后战斗](after-mobile-combat.png)
- 工坊版手机实投后，第 24 个观察帧钉子尚未点亮，第 25 帧倒计时升至 8，最近弹珠距钉心 9.90。第 29 帧再次命中，倒计时回到 8，第 38 帧归零并熄灭。四张 64×64 图片来自这些时段的原生画布。截图裁切和状态观察均未写入玩法对象。[命中前](after-mobile-hit-before.png) · [命中](after-mobile-hit-lit.png) · [余光](after-mobile-hit-decay.png) · [熄灭](after-mobile-hit-ended.png)
- 同一游戏帧按相同尺寸分别绘制两版背景，桌面研磨有 11,605 个像素变化，战斗有 8,940 个像素变化，原生画布均为 240×427。完整游玩截图保留各次随机敌阵与奖励。[研磨背景](same-frame-gathering.png) · [战斗背景](same-frame-combat.png)
- 在独立副本按交付脚本重建工坊图，PNG 与交付文件哈希一致；只改一个色值后，尺寸和透明度保持一致，1,106 个像素改变，CSS 路径仍解析至同一资源。[非作者重导入](reimport.json)

任务父版本与工坊版四条完整记录的未捕获 JavaScript 异常均为 0。各有 31 个相同的本地 HTTP 404，来自 30 个可选 WAV 和 `src/music_clip_packs.js`；浏览器另将同一缺失模块记作一次取消加载。临时对照服务已关闭，端口 3002 结束时无监听，旧目录只读请求没有启动第二台服务。

在安装 Python Playwright、Chromium 和 Pillow 后，可在仓库根目录启动本地服务，用下列方式复验。脚本从正常首局开始，每次使用新的浏览器上下文。

```powershell
python tests/pixel_playthrough.py http://127.0.0.1:3002/ --build after --device desktop --terminal --output tmp/desktop-replay
python tests/pixel_playthrough.py http://127.0.0.1:3002/ --build after --device mobile --hit --inspect-before-exit --output tmp/mobile-replay
```
