# 炼金台符文配置候选实现

一键排布比较正式解析器返回的不同词条种数。同分保留最多原有孔位，再按轴线、词条表和库存顺序确定结果。单枚符文详情、配置汇总和战场设置入口统一描述共鸣层数。词条列表和已激活共鸣卡继续说明实际效果。

## 补丁与文件

在 Git 基线 290bb04 的 LF 副本中依次应用 ../save-fix/save.patch 和 controls.patch。Windows 检出若启用了 CRLF 转换，在 LF 副本中验证和应用。

| 文件 | 归属 |
| --- | --- |
| controls.patch | 叠加在保存修复上的运行和规范变更 |
| candidate/src/ui/rune_arrangement.js | 九格精确排布，独立计算结果 |
| candidate/src/ui/rune_launcher.js | 提交最终盘面、按钮回执、详情与汇总 |
| candidate/index.html | 汇总标题与注释 |
| candidate/src/pixel/emplacement.js | 战场入口的无障碍名称 |
| candidate/.cursor/rules/ui_system.md | 更新面板显示和排布契约 |
| candidate/tests/validate_rune_arrangement.mjs | 独立回归测试。复制到合并镜像的 tests/ 目录运行，未放入运行补丁 |
| verified/ | 实际顺序贴补丁并执行测试的完整临时镜像 |
| patch-repo/ | 生成补丁用的临时 Git 仓 |

## 最大化适用范围

现行词条都可由中央核心和四对彼此不重叠的对置端点见证。每个可达的最终盘面都有对应搜索分支，该分支指定同一个核心和所有匹配轴的端点，其余轴跳过。搜索逐枚扣除材料，支持端点方向和旧档字符串。补孔若产生其他词条，只会增加正式解析器看到的种数。因此候选中的最大种数等于现行规则下可达的最大种数。

在给定轴线条件下，原位且满足条件的实例先保留。预留公式需要的材料后，未限定孔位尽可能保留原实例，然后填空。最佳得分比较保留实例数和固定遍历顺序。库存只做收集与最终归还，搜索按能进入九格的材料类型和配方开展。正式得分与回执来自 parseRuneGrid()。试排不会触发界面刷新、发现记录或存档。选定方案改变网格时走一次 _ui_commitRuneLoadoutChange()，刷新并请求一次本局保存。发现新词条时，原有独立的图鉴保存仍随正常刷新执行。

适用边界是当前九格和穿心公式。未来若增添非穿心规则、非三枚词条或改变穿心轴集合，须同步扩展搜索候选形状。

## 实贴与验证

先通过 git show 290bb04:<path> 在 verified/ 写入受影响的基线文件，再执行以下命令。两次检查和两次应用均退出 0，按顺序贴入了 2 个和 5 个补丁文件。最终 5 个落盘文件与候选逐个比较，忽略换行形式后逐字符一致。

```text
git apply --check --verbose <save.patch>
git apply --verbose <save.patch>
git apply --check --verbose <controls.patch>
git apply --verbose <controls.patch>

node --check src/ui/rune_launcher.js              # exit 0
node --check src/ui/rune_arrangement.js            # exit 0
node --check src/pixel/emplacement.js             # exit 0
node --test tests/validate_rune_arrangement.mjs    # 11 passed, 0 failed, 0 skipped
node tests/validate_rune_loadout_persistence.mjs   # 22 passed, 0 failed
node tests/validate_launcher_settlement_ux.mjs    # 61/61 passed
node tests/validate_potion_c6_nesting_ui.mjs       # 29/29 passed
node tests/validate_potion_spell_content.mjs       # 22/22 passed
```

新增测试覆盖三枚词条、四对端点、同词条两轴、五枚两种词条与反序库存、12,009 枚库存逐实例守恒、原孔位保留、配方材料预留、旧档字符串、空库存、仅一次提交、两级冰霜层数文案。测试加载合并镜像内的真实模块。Node 发出了模块类型推断、无浏览器资源清单 URL 和无本地存储命令行参数的环境提示。

git diff --check 在补丁生成仓退出 0。主要工作树在 codex/REQ-20261203-player-experience。此次写入仅位于忽略的 tmp/codex/REQ-20261203-feature-leads/builds/controls-fix/。收尾 git status --short --branch 中的 .cursor/rules/game_phase.md、TODO.md、docs/core_mechanics.md、src/game_phase.js、docs/design/player-experience/features/ 和需求卡属于其他并行产物。本片段未提交、推送或创建 stash。

模块规范已随候选更新。自动函数索引由集成方在最终工作树运行 python scripts/generate_index.py <repo-path> --file src/ui/rune_launcher.js 生成，阶段 TODO 由主控收口。桌面与触屏浏览器验证由独立执行者承担，本片段未启动开发服务器。
