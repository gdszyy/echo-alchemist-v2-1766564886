# 风险登记册（OA Risks）

- **R-01**: 对话历史跨度大（含已归档对话及 `transcript_full.jsonl` 截断字段），需 `ConversationService/ListConversations`（`includeArchived: true`）+ `brain/` 目录双源交叉核对，防止漏掉早期 Echo 对话。
- **R-02**: 仓库当前处于 `refactor/v9-milestone1` 脏工作区状态（包含未提交的 `WP-1..WP-5C` 改动及大量 `scratch/rd_*`、`scratch/ss_*` 原型），必须由 `@codex-gameplay-code` 逐一清点代码真源与原型边界，避免文档与运行时脱节。
- **R-03**: 若临近 12:00 CST 峰谷切换，需关注 `switch-profile.mjs status`（但不中断已运行 Codex 线程）。
