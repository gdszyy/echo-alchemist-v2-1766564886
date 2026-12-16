# M0.A 14 条历史收件与缺证登记表

> **角色**：`@m0a-hygiene`（M0.A 仓内卫生与历史取证专员）  
> **权威索引**：`docs/design/master_consolidation/01_CONFLICT_RESOLUTION_AND_GAP_CLOSURE.md` §五 `#history-evidence`  
> **铁律声明**：本登记表仅做本机只读取证（`C:\Users\Administrator\.gemini\antigravity\brain\<session-id>` 及仓内现存文件）。严禁重演任何外部操作（不访问 Suno、不发消息、不部署）；原件或回执客观不在一律据实登记为 **「原会话缺证」** 或 **「历史外部操作缺证」**，结论交 **M4.C**，严禁脑补或代签。

---

## 一、登记汇总统计

| 分类 | 数量 | 涉及编号 |
|---|---:|---|
| **全链有证** | **1** | `REQ-238` |
| **局部有证 / 原始时序不符**（非“写计划后立即等待”） | **2** | `REQ-272`、`REQ-276` |
| **原会话缺证**（含部分附件在但关键对象/记录缺失） | **6** | `REQ-017`、`REQ-071`、`REQ-106`、`REQ-113`、`REQ-138`、`REQ-151` |
| **历史外部操作缺证**（含局部本地证据在但外部回执/远端版本缺失） | **5** | `REQ-070`、`REQ-082`、`REQ-083`、`REQ-172`、`REQ-173` |
| **合计** | **14** | 全部对应冻结 `turn_index` |

---

## 二、逐条取证与缺证登记表

| REQ | 来源会话 ID · 冻结 `turn_index` | 本机只读核实到的客观存在件 | 客观缺失项 | 登记结论（交 M4.C） |
|---|---|---|---|---|
| **REQ-017** | `862449b6-9422-488b-ab73-0495f2c58c62` · `15`（step 1029, `2026-12-06T08:19:37Z`） | 用户上传原图 `media_1796545138906_2ff263e1.jpg`（122,881 bytes）存在；元数据记录页面 `https://echo-alchemist-production.up.railway.app/`（`Ver 10.0`） | 当轮未留存两处红框对象的逐个命名及同视口像素位置对照记录 | **原会话缺证**（原图与版本在，红框对象命名与视口对照缺证） |
| **REQ-070** | `862449b6-9422-488b-ab73-0495f2c58c62` · `39`（step 3708, `2026-12-07T11:09:30Z`） | 浏览器打开未登录页 `https://suno.com/sign-in?redirect_url=%2Fcreate`（`browser_evidence/575d8557-d9aa-4fce-b1bd-22e7dd88c937/final_step_4.png`） | 当轮因未登录请求用户手动登录，无 Suno 网页生音频、拆分/下载 MIDI 及 API 调用成功回执 | **历史外部操作缺证** |
| **REQ-071** | `862449b6-9422-488b-ab73-0495f2c58c62` · `40`（step 3741, `2026-12-07T11:18:45Z`） | 元数据记录活动标签页 `https://suno.com/create`（`"Create \| Suno"`）；当轮报告了本地 `tests/validate_suno_midi_pipeline.mjs`（7/7 PASS） | 缺当轮已登录 Suno Create 页桌面分辨率全幅截图与可见控件清单 | **原会话缺证** |
| **REQ-082** | `862449b6-9422-488b-ab73-0495f2c58c62` · `41`（step 3772, `2026-12-07T12:09:16Z`） | 元数据记录活动标签页 `https://suno.com/create` | 当轮未记录任何 Suno Create 页人机验证的可见/不可见状态与时点证据 | **历史外部操作缺证** |
| **REQ-083** | `862449b6-9422-488b-ab73-0495f2c58c62` · `43`（step 3824, `2026-12-07T12:24:41Z`） | 用户上传截图 `media_1796646268342_2c5da497.png`（123,894 bytes）；仓内 `assets/audio/stems/` 存有 4 个 `.mp3`（`bgm_*.mp3`） | 无 Suno 曲目 ID、Suno MIDI 下载回执；仓内 `assets/` 下 `.mid`/`.midi` 实物数为 0（当轮为本地转 MIDI） | **历史外部操作缺证**（缺曲目 ID、下载回执与 MIDI 实物） |
| **REQ-106** | `862449b6-9422-488b-ab73-0495f2c58c62` · `56`（step 5030, `2026-12-07T18:05:16Z`） | 用户上传原图 `media_1796666685656_9429218d.jpg`（88,733 bytes）存在 | 未见按原附件逐页列出的版本、移动视口尺寸与各自重现路径清单 | **原会话缺证**（原图在，逐页移动视口与重现路径缺证） |
| **REQ-113** | `862449b6-9422-488b-ab73-0495f2c58c62` · `58`（step 5098, `2026-12-07T18:14:34Z`） | 用户上传原图 `media_1796667264920_e90e4bd2.jpg`（82,697 bytes）存在 | 原话仅“又是uibug”，当轮未锁定原版本、页面名称与触发条件文字记录 | **原会话缺证**（原图在，版本/页面/触发文字锁定缺证） |
| **REQ-138** | `862449b6-9422-488b-ab73-0495f2c58c62` · `72`（step 7388, `2026-12-08T02:44:44Z`） | 原会话 turn 72（steps 7388..7401）记录存在 | 当轮因 `gemini-4-neon-high` 低配额中断，缺当时 T1/T2/T3 任务版本、顺序、各自结果与剩余项台账 | **原会话缺证** |
| **REQ-151** | `862449b6-9422-488b-ab73-0495f2c58c62` · `82`（step 9054, `2026-12-08T07:44:23Z`） | 用户上传原图 `media_1796715453042_331267ca.jpg`（109,876 bytes）存在 | 未见关于“突然出现的橙色箱子”的当轮版本、触发动作、对象身份与生灭轨迹单列记录 | **原会话缺证**（原图在，橙色箱子身份与生灭轨迹缺证） |
| **REQ-172** | `862449b6-9422-488b-ab73-0495f2c58c62` · `101`（step 10692, `2026-12-08T17:47:01Z`） | 当轮回复列出本地源码精炼入口（`src/ui/plinko_fusion_ui.js#L1208-L1245`、`ammo_vault.js`） | 缺当时用户可到达的远端概念图集 URL 与发布版本记录 | **历史外部操作缺证**（本地入口有证，远端发布 URL/版本缺证） |
| **REQ-173** | `862449b6-9422-488b-ab73-0495f2c58c62` · `102`（step 10698, `2026-12-08T18:12:00Z`） | 元数据记录当时访问页 `https://echo-alchemist-production.up.railway.app/docs/design/concept_bible` | 缺该远端地址的发布版本、缺失图片具体路径与正文 HTML 渲染取证记录 | **历史外部操作缺证**（远端 URL 在，发布版本/缺图路径/渲染取证缺） |
| **REQ-238** | `5b198e54-0971-400f-84ee-8d73785da6d5` · `20`（step 1217, `2026-12-10T16:27:39Z`） | ① **13 体落盘**：`process_totem_enemies.py`（step 1256/1260）、`run_rd7_acceptance.mjs`（step 1286）与交接备忘（`step_index=1296`）；② **发送**：`step_index=1302` 调用 `send_message` 发往 `36e64aad-567c-4654-9508-36f633b36f43`，`step_index=1306` 返回发送成功回执；③ **实收**：`36e64aad` 的 `transcript.jsonl` `step_index=131`（`2026-12-10T16:43:44Z`）实收 `5b198e54` 的 `【RD-7 方案 B 全 13 怪定型基线同步】` 系统消息 | 无 | **全链有证** |
| **REQ-272** | `5c3f8744-6579-428f-a982-489a63de0ac3` · `0`（steps 1–33, `2026-12-09T18:04:12Z–18:27:22Z`） | 已证动作：同轮 `swarm(action="models", all=true)`（step 1）、`swarm(action="title")`（step 16）、`swarm(action="add")` 启动 4 执行员（`terrain-eng` `57215f36-05c8-4aa5-808a-b0bbf9afaed0`、`enemies-a` `4123b610-8a23-4050-b5aa-ee1b0a7c1a3d`、`enemies-b` `5557c770-db0d-416c-987f-4c44755cf18e`、`combat-ux` `2101590f-5624-43a2-a2c1-44d16c7392a9`）及独立 `@meta-auditor`（`61b9ca5f-a6fe-4afb-b49e-dd68761f0dba`）、写 `plan.json`（step 22，`exists=True`）及后续 `swarm_wait(mentions_only=false, since=6)`（step 32） | 实际工具调用时序为 `22 write_file → 29 read_board/swarm → 32 swarm_wait`（先读板/查状态后才等待，非写计划后立即等待） | **原始时序不符合（局部有证，非写计划后立即等待）** |
| **REQ-276** | `a44907b0-7652-4a7e-8eb0-d5a44cd569e0` · `0`（steps 1–40, `2026-12-10T00:28:42Z–00:33:43Z`） | 已证动作：同轮 `swarm(action="models", all=true)`（step 1）、`swarm(action="title")`（step 23）、`swarm(action="add")` 启动 3 执行员（`engine-pbr` `fb6d45fd-2094-4163-a89a-461d1df96f9b`、`physics-sim` `71fd1714-e817-4f27-...`、`app-ux` `04e8d29f-1e2a-4dc1-891a-...`）及独立 `@meta-auditor`（`da89a24a-fa3a-4c42-bdbd-8aca67754cb5`）、写 `plan.json`（step 23，`exists=True`）及后续 `swarm_wait(mentions_only=false, since=5)`（step 39） | 实际工具调用时序为 `23 write_file → 31 swarm(status) → 36 read_board/swarm → 39 swarm_wait`（先查状态/读板后才等待，非写计划后立即等待） | **原始时序不符合（局部有证，非写计划后立即等待）** |
