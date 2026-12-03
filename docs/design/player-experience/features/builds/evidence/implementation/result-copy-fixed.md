# 炼金台三项界面修正

- 霜封药剂的当前卡和炼金笔记都读取新的条件描述「药瓶对全场敌人造成少量冰伤并使其降温。温度够低的敌人可能冻结，跳过行动。」同一配置也供传统战斗药槽标题读取。
- 词条详情和图鉴从正式穿心轴数展开 Lv.1–Lv.4。默认使用解析器实际装配等级，已发现但未激活的图鉴卡从 Lv.1 展示。未发现卡继续隐藏等级按钮。「专注射击」的静态文字标有「Lv.1 基础效果」，当前预览暴击率和暴击伤害沿用动态行。切换只修改该卡的预览，并更新选中状态。
- 移动全屏炼金台内，成功、零词条、空库存三种排布回执复用同一提示节点和计时器。只有正在显示的移动排布提示使用层级 301。桌面和其他提示继续使用原层级，提示仍可穿透点击。

## 回归

| 命令 | 结果 |
| --- | --- |
| node tests/validate_launcher_settlement_ux.mjs | 76/76 |
| node --test tests/validate_rune_arrangement.mjs | 11/11 |
| node tests/validate_rune_loadout_persistence.mjs | 45/45 |
| node tests/validate_potion_c6_nesting_ui.mjs | 29/29 |
| node tests/validate_potion_spell_content.mjs | 22/22 |
| node --check src/ui/rune_launcher.js、src/rune_system.js、src/config.js | 均退出 0 |
| git diff --check -- src/ui/rune_launcher.js src/rune_system.js src/config.js index.html .cursor/rules/ui_system.md tests/validate_launcher_settlement_ux.mjs | 退出 0 |

同一套 76 项面板测试在修复前的隔离候选中得到 64/76，退出 1。失败直接命中实装等级预览、两处霜封正文和三种排布回执。Node 测试记录渲染和控件逻辑。真实战斗冻住人数、设备前景可读性及浏览器刷新由独立实机执行者复验。

## 写入边界

独立工作树分支 codex/REQ-20261203-feature-builds。本片段落盘 src/config.js、src/rune_system.js、src/ui/rune_launcher.js、index.html、.cursor/rules/ui_system.md、tests/validate_launcher_settlement_ux.mjs。仅从逻辑层新增由穿心轴数量导出的等级上限，未修改公式或战斗执行。工作区尚有并行的保存、战斗、设计、工作卡和自动索引产物，由主控集成。本片段未提交、推送、生成索引、创建 stash 或启动开发服务器。
