# 历史一次性迁移脚本归档（Obsolete / Reference Only）

> **Status**: `Obsolete / Reference Only`（归档于 `2026-12-07`）
> **Reason**: 以下脚本原散落于仓库根目录，包含已失效的 Linux 硬编码路径（`/home/ubuntu/project-repo/...`），属于早期一次性数据/文档迁移工具，已不再运行。

| 脚本 | 原用途 | 当前替代方案 |
| :--- | :--- | :--- |
| `archive_tasks.py` | 早期汇总 `/home/ubuntu/project-repo/tasks` 至 `tasks_summary.md` | 需求治理改由 [`docs/work_items/README.md`](../../work_items/README.md) 维护 |
| `generate_rules.py` | 早期批量初始化 `.cursor/rules/*.md` 模板 | 规则文档现由人工/Agent 按模块维护，自动函数索引由 [`scripts/generate_index.py`](../../../scripts/generate_index.py) 生成 |
| `update_runeword.py` | 早期批量替换 `src/rune_config.js` 内 `RUNEWORD_DB` | 直接编辑 [`src/rune_config.js`](../../../src/rune_config.js) 并同步 [`.cursor/rules/runeword_index.md`](../../../.cursor/rules/runeword_index.md) |
