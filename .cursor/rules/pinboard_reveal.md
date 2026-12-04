# 钉盘揭晓与赋能教学

本模块只负责展示已提交结果；抽取、属性、资源、存档归钉盘事务。对应本轮 REQ-20261204-arcade-workshop。

## 接入与归属

`attachPinboardReveal(game, options?)` 幂等建立 `game.pinboardReveal` 并自挂 `pinboard_reveal.css`。公共启动和绘制由主控接入：逐钉只对 `controller.visualPeg(p)` 调用 draw，更新、碰撞与 resetLight 仍用原实体；正常钉画完再 `controller.draw(ctx)`。不直接改 Peg 类型、物理坐标或资源，不调用命中函数造反馈。

`showInitial` 接收本局稳定 ID、实装圆钉、成功回执中的全部属性钉和开局反弹概率。按模块双索引匹配并复核位置、类型、等级。抽取与扫光共用 `orderPegsZigzag`。先显示全白盘 160ms，随后逐行折返。每颗属性钉等光扫到自己才显色，弹性、增幅、穿透各在第一次出现时停读一次。继续从该处往下扫，最后一次停读后仍扫完余下钉位。高和中档显示局部展开，低档和减动模式使用静态停点。刷新、跳过、重建均沿用已经保存的整盘结果。

`pinboard:infused` 成功事件携带落点、半径、属性、保底数、额外概率和实际受影响的钉。编辑器退出后以 450ms 距离波按钉心远近显色。回执数量和钉位须相符。没有合格白钉时可以重选位置，符文留在库存。成功后显示保底与额外命中的颗数。

## 交互与清理

说明默认在workshop-main，只有一张卡，保留原返回/编辑/投放路径。三个停点持续提供继续、减少动态、跳过；44×44最低热区，窄屏同排。播放时暂收重复旧教学/工坊说明，结束恢复。目标落在底栏范围内时把同一说明卡移到独立顶部宿主，离开停点后还原；只动UI，不移动目标充当替代。窗口变化重算显示位置。

原生减少动态与low档使用静态目标轮廓，不追光/扩散。不同质量均保留三钉名称和作用。投珠、离开gathering、打开编辑器取消演出；工坊演出期提供「跳过并投下N枚」明确动作，先取消再把同一次手势交正常投放入口，普通继续/跳过保持原义。主控投放入口负责互斥和恢复业务操作。入口要求已存在工坊状态为ready且workshop_trialActive()不活动；settled/choice/launched或活跃试射均拒绝启动。`cancel(reason)`完整显示已提交的真实盘面；`destroy()`清事件、观察器、焦点与样式，不遗留作业。重复事件对象/显式事务ID去重，不误合并两笔不同事务。

## 性能影响

`@perf-impact`仅一个扫描点及3/1/0尾点，或一条波环。消费CONFIG.performance对应档已有shockwaveLimit约束，不建粒子对象、不用渐变/blur、不新增预算字段。停止阅读时不持续推进RAF；DOM只在步骤/宿主/尺寸变化更新。high/medium/low的教学信息一致。

## 验证

`node --check src/ui/pinboard_reveal.js`；`node --no-warnings tests/validate_pinboard_reveal.mjs`。专项覆盖真实descriptor、陈旧位置拒绝、跨模块之字顺序、继续不跳过、只读视图、名单与计数、延后到UI关闭后的波、零命中、跳过/取消/去重和静态降级。

浏览器必须通过 tests/gpu_chrome.py 或核实RTX GPU的环境。原始序列和脚本在 tmp/codex/REQ-20261204-arcade-workshop/teaching/，无监听服务。正式集成者刷新本模块及专项测试所需自动索引，并在公共规范入口注册本专文；子线不交叉修改全局索引、TODO或Git提交。
