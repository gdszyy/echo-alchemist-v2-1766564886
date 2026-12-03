# 商店购买的硬件渲染基线

**硬件渲染下复现两项问题。** 真实轻触购买按钮时，预览重排使点击落到标题行。正式鼠标用例这次成功到达交易处理，检出账号存储写失败后内存已扣款且生效，存档尚未扣款。

两次串行启动均由 `tests/gpu_chrome.py` 准入。Chrome 159.0.8154.33，ANGLE NVIDIA GeForce RTX 4070 Direct3D11，Canvas 2D、合成、栅格化和 WebGL 均启用。[正式用例回执](formal/gpu.json) · [触屏探针回执](touch/gpu.json)

| 用例 | 实际结果 |
|---|---|
| 现有正式鼠标脚本 | 退出 1，9/10 条断言通过。故意写失败后，内存余额/等级为 9/1，存档为 11/0；期望两者皆为 11/0。移除写故障并刷新后，三个等级的价格与写入均符合预期 |
| 390×844 直接轻触购买 | 独立账号预置 11 枚雷符，无写故障。真实 `pointerdown` 命中按钮，预览变高后可信 `click` 落到标题行。账号写入尝试 0 次、成功 0 次，内存和存档均为 11/0 |
| 390×844 先轻触商品名，再轻触购买 | 第一次轻触途中相邻商品进入原触点，最终预览被相邻卡抢走。随后价格按钮再次移出原触点，同样 0 次写入尝试、0 次成功，内存和存档均为 11/0 |

[正式脚本断言](formal/checks.json) · [触屏事件、几何与存档](touch/actionability.json)

直接轻触时，按钮中心起初为 (310.27, 606.78)，预览高度从 122.453px 变为 164.453px，按钮顶部从 584.781px 移到 626.781px。原触点的 `elementFromPoint` 从购买按钮改为 `DIV.flex.justify-between.items-start`。最终点击的可信标记为 true，指针类型为 touch。输入探针未使用 actionability trial、force 或 DOM 点击。[触摸前](touch/tap-direct-before.png) · [触摸后](touch/tap-direct-after.png) · [先选商品路径](touch/tap-preview-after-preview.png)

工作树基于 `af0697b75f0a09e9c53dc5bf0650e4fb8de520da` 并含其他并行修改。两次运行所记录的输入文件指纹在各自执行前后一致，`src/ui/shop.js` 和移动商店样式与 `961fbfd` 首次诊断相同。读码发现工作树已暂存的 `src/ui_system.js` 改动删除了该提交中 `meta_buyUpgrade` 的失败还原分支，运行态只调用 `sys_saveData()`，然后继续应用权益和显示已购。这解释了正式鼠标用例中实时余额与存档的分叉。[正式脚本输入指纹](formal/inputs-before.json)

## 复现

从主工作树运行。两条命令逐次执行。

```powershell
$env:PYTHONDONTWRITEBYTECODE = '1'
$out = 'tmp/codex/REQ-20261203-feature-leads/commerce/integration-recheck/browser/gpu-before'
$env:ECHO_GPU_RECEIPT = "$out/formal/gpu.json"
python -X utf8 tests/gpu_chrome.py docs/design/player-experience/features/commerce/evidence/review/browser_probes.py --root $PWD.Path --out "$out/formal" --only purchase
$env:ECHO_GPU_RECEIPT = "$out/touch/gpu.json"
python -X utf8 tests/gpu_chrome.py "$out/gpu_touch_probe.py" --root $PWD.Path --out "$out/touch"
```

两次浏览器均已正常关闭，未启动 HTTP 服务。此轮仅交付旧行为基线，文件保存在 Git 忽略目录。修复及修后硬件验收由商店实现者和独立评审者承接。

较早的触屏诊断使用了 --disable-gpu，未验证硬件设备，保留为历史记录。本报告的两轮硬件读数有各自独立回执。
