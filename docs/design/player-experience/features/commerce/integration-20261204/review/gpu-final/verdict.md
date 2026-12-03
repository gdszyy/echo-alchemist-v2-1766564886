# 商店交互与结算独立验收

## 结果

**三份补丁组合通过商店与终局的独立验收。** 触屏第一次直接付款、键盘购买、拒写后的余额恢复与可见中文回执、终局原按钮重试均已在硬件 GPU 上验证。

| 判据 | 结果与证据 |
|---|---|
| L-需求，直接触屏付款 | 390×844，初始预览「博学多才」。从按下到释放的指尖坐标为 (310.27,606.78)，购买按钮顶部始终为 584.78125 CSS px，列表滚动始终为 229，预览高度始终为 122.453125。可信 click 到达原按钮，余额 11→9，0→1 级，账号只写一次。刷新保留。 |
| L-需求，先查看及非购买手势 | 长短商品名交替点选两轮，点价格、取消触摸和实际上下滑动均未下单。列表从 0 滚至最大值 299，雷光长说明全文外显。先看再点按钮只成交一次。 |
| L-需求，键鼠 | 鼠标移动预览正确，指针静止时预览稳定。Tab 聚焦购买按钮后能读对应商品，逆向 Tab 进入前一商品「能量容器」的购买按钮也显示该商品。原生 Enter、空格分别将等级买至 1、2，磁盘余额 9、6。 |
| L-机制，购买与存储 | 正式购买探针 10/10。拒写时内存和磁盘都保持 11 枚、0 级；解除故障后一次真实点击，余额 9、1 级。三级依次扣 2、3、6，满级不能再付费。 |
| L-需求，玩家能看见拒写原因 | **第三补丁后通过。** 实拍手机和桌面截图均可逐字读出「购买未保存，余额和等级已恢复。」。两端退出商店后提示层恢复为 200。在原位继续购买均一次成功。两补丁旧候选实拍没有该句，原先只检查 DOM 文案、display 与类名的自动结果已纠正。 |
| L-需求及 L-机制，真实终局 | 新终局探针 11/11。R7 写盘失败时战报呈现「待结算」和可点击的「重试结算」，17 局内碎片与安全点保留。再次拒写仍不入账，恢复后同一按钮使账号一次增加 5 碎片至 9，火 +2、冰 +1；重复打开、旧回调及硬刷新均不重复入账。另一个合法零收入战报显示 +0、结余 4 与正式收据。 |

## 证据

- 四次最终 GPU 测试依次退出 0。前两补丁的正式购买 10/10，触屏与键鼠原始自动读数 24/24，其中 1 条经截图推翻；终局 11/11。第三补丁只改变工坊中提示的层级，用触屏和键盘定向复验 10/10 加四张截图目检关闭原失败项。购买计费和终局根据前次两份未变 JS 的直接验收保留。各组回执报告 Chrome 159、ANGLE NVIDIA GeForce RTX 4070 D3D11，合成、栅格化、Canvas 与 WebGL 全部 enabled。原始口径见各自 checks.json，旧误判处置见 visual-adjudication.json，最终口径见 final-summary.json。
- 手机截图文字边界 (116,190)–(263,238)，桌面 (542,170)–(738,218)。稳定显示时，两图均可读完整中文；同一位置自然淡出后的图中提示消失。文字矩形内显著变色像素分别为 2609、3235。错误时两个账本均为 11/0，重试后均为 9/1，底层结果序列均为一次拒写、一次持久成功。见 visible-failure-gpu/refused.png、refused-after-fade.png、keyboard-refused.png、keyboard-refused-after-fade.png 与 refused.json、keyboard-refused.json。
- 测试时主树位于 77ab804，包含 5c58628 导航；正式脚本及支持模块读取此主树工作副本。浏览器实际读取的两个替换文件分别为 impl/snapshot/src/ui/shop.js、impl/purchase-rollback/snapshot/src/ui_system.js。输出的 gpu-input.json 记录实际响应、源路径和前后版本；每一组观测的输入文件头尾相同。两个源和更新后的交易专项测试均通过逐行对照补丁重建。后续集成应使用对应两份补丁。
- 第三次变更使用 impl/failure-visibility/snapshot/index.html。将该文件的单条活动商店 CSS 规则移除后，全文与本次集成工作树 index.html 一致，同期符文布局提示规则保留。实际响应及完整校验见 visible-failure-gpu/index-input.json、gpu-input.json。端口 3002 的 origin 仅供 Playwright 本地路由，未启动服务。
- 真正让门失败的基线在 ../navigation-before-node.log：导航集成版本拒写后仍返回成功。修复后的同一保护逻辑及真实 return false／抛错、活动局镜像隔离检查通过，见 ../combined-charge-node.log 和 ../combined-inputs-checked.json。逆键盘反例可用 ../keyboard_probe.py 对候选复现；v1 红，v2 绿。
- 触屏证据在 touch-keyboard-gpu/direct-events.json、swipe-and-cancel.json、desktop.json、refused.json、retried.json 与四张截图。终局的账号收据、实拍三态和对应可见文字在 terminal-gpu/。索引锚为 index.html 的 #toast、#phase-shop 及 src/styles/bitmap_ui.css 的 #phase-shop 背景声明。
- 测试由 tests/gpu_chrome.py 运行 ../candidate_gpu_input.py，再调用正式 browser_probes.py --only purchase、../shop_input_recheck.py、../terminal_recheck.py 或 ../shop_input_recheck.py --only failure_feedback。脚本使用自然输入，无强制点击或 trial。首次运行在 Playwright 创建带初始存档的上下文时挂起，0 个断言，见 initial-context-wait/。已精准停止该次 Chrome；四次成功测试改为在同一个 localhost 测试源的空页面写入完全相同的原始初始存档，并逐键逐值读回，再打开游戏；每组保留校对结果。

## 未声称

本次支持硬件 GPU 下 Chrome 的可信触控和键鼠输入，可见性按实际截图另验。手机视口由 Chrome 模拟，终局使用受控 R7 设置。旧无 GPU 回执读数保留历史。独立审核只写局部 review 证据，未改主树或启动开发服务。

## 未验证

本次覆盖 Chrome、一个手机仿真视口和一个桌面视口。实体手机、其他浏览器、产品发布与用户业务接受均在此次独立验收范围之外。共享主树仍有上游并行合并改动，本结论限定上述候选输入。
