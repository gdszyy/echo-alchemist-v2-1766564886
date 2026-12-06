# Echo Alchemist V2 AI Agent 协作规范 (AGENTS.md)

- Status: `Governance Standard`
- Baseline: `Ver 12.0`（更新于 `2026-12-07`）

> 本文档是 Echo Alchemist V2 项目中所有 AI Agent（包括临时 Agent 和常驻 Agent）必须遵守的协作规范和工作指南。它定义了全局的编辑策略、代码风格约定以及各模块的规范文档索引。
## 0. Codex 开发归属约定

本项目的代码开发、资源接入、测试验证、文档同步、任务拆分与后续交接默认均由 **Codex / Codex Agent** 执行。文档中出现的“Agent”“后续 Agent”“临时 Agent”均按 Codex 执行主体理解；除非用户明确指定，不应假设存在其他外部开发执行者。

在编写计划、分阶段提示词、交接文档或 TODO 时，应使用“交给后续 Codex 执行 / 由 Codex 验证 / Codex 同步文档”等表述，确保所有开发闭环都落回 Codex。

## 1. 快速导航与核心入口规范 (Quick Navigation)

为了确保各技能 (Skills) 与本项目之间的索引契约一致，所有 Agent 在介入本项目时，**必须**优先阅读以下入口文档：

*   **项目全局规范入口**：本文档 (`AGENTS.md`)，包含核心编辑策略、禁止行为与文档索引。
*   **正式文档总索引（L2）**：[`docs/README.md`](docs/README.md)（全仓活跃设计、架构、机制合同与归档映射的统一导航）。
*   **Ver 11.1 核心玩法与视觉总基线**：[`docs/design/v11_architecture_and_systems.md`](docs/design/v11_architecture_and_systems.md)（必读：纯 2D 物理倍率熔炉与进化对比演出、40 球物理摇奖机、持久化弹药库存、10 属性复合分层视觉、炼成实弹预演、轨迹守卫与纯色伤害飘字）。
*   **移动端 UI 对抗验收底线**：[`docs/qa/mobile_ui_adversarial_gate.md`](docs/qa/mobile_ui_adversarial_gate.md)（必读：`375×667` / `390×844` 8 道强制门禁与 26 项自动化校验 `tests/ui_adversarial_gate.mjs`，凡改 UI/HUD/弹窗发版前必过）。
*   **架构与防坑指南**：[`.cursor/rules/global.md`](.cursor/rules/global.md)（必读，包含子系统扩展规范与全局状态流转）。
*   **工作项账本（L1）与进度大盘**：[`docs/work_items/README.md`](docs/work_items/README.md) · [`TODO.md`](TODO.md)（记录当前活跃 REQ、历史归档索引与发版基线）。
*   **临场导演系统索引**：[`.cursor/rules/director_system.md`](.cursor/rules/director_system.md)（凡修改局内导演、压力画像、波次 preset、`directorTags`、反压制节奏或敌人生成调参时必读）。
*   **世界观正典**：[`docs/world_lore_canon.md`](docs/world_lore_canon.md)（凡涉及剧情、NPC、重生循环、晶石灾害叙事或 `world_sim` 接入 gameplay 时必读；用于区分叙事真相与后续模拟器实现）。
*   **自适应性能规范**：[`.cursor/rules/performance.md`](.cursor/rules/performance.md)（凡修改粒子/特效/Peg/敌人渲染相关代码，必读）。
*   **流程洞察索引（L5）**：[`.cursor/rules/process_insights/index.md`](.cursor/rules/process_insights/index.md)（在涉及复杂跨模块流程、修复历史 Bug 区域或新增特效时必读；包含 PI-001 至 PI-016 防坑经验与版本化洞察文档）。
*   **自动函数索引（L0）**：[`.cursor/rules/auto_index/INDEX.md`](.cursor/rules/auto_index/INDEX.md)（在涉及大文件修改时必读；包含所有大文件的函数名、行号范围和 @section 内部节点映射，由 `code-indexer v2.3.0` 脚本自动维护，**严禁手动编辑**）。
*   **像素风重设计规范**：[`docs/design/pixel_art_mode.md`](docs/design/pixel_art_mode.md)（默认美术模式；凡改动画布绘制、HUD、菜单外观、属性/货币/稀有度的名称与颜色、`src/pixel/`、`src/render/art_mode.js` / `pixel_canvas.js` 时必读；位图模式经 `?art=bitmap` 保留，旧规格见 [`design_spec_bitmap.md`](design_spec_bitmap.md)）。
*   **美术资产生成规范**：[`docs/art_asset_generation_guidelines.md`](docs/art_asset_generation_guidelines.md)（凡生成或替换 UI、ICON、Toast、敌人/Boss 位图时必读；包含场景化要求、Prompt 模板、透明管线、禁忌与验收清单）。
*   **测试基础设施规范**：[`.cursor/rules/testing.md`](.cursor/rules/testing.md)（凡修改涉及遗物、精华、符文词条、敌人词条等核心机制时必读；包含试炼场场景规范、Puppeteer 测试套件运行方式、测试覆盖范围与已知盲区）。

所有专门针对本项目的技能 (如 `echo-developer`) 仅需指引 Agent 阅读上述入口，无需在技能文件内硬编码具体的架构细节或行数统计。

---

## 1.5 性能自适应影响标记规范

为了防止新增代码破坏已有的自适应性能系统，所有 AI Agent 在进行可能影响渲染性能的修改时，**必须**遵循以下标记与评估规范：

1. **触发条件**：凡涉及新增粒子、特效对象、修改 Canvas 混合模式（如 `lighter`、`screen`）、使用发光属性（`shadowBlur`）或重建渐变（`createRadialGradient` 等）的修改，均触发本规范。
2. **标记要求**：
   - **代码注释**：在受影响的函数或代码块上方添加 `// @perf-impact: [影响简述]` 标记。
   - **Commit Message**：在提交信息末尾添加 `[perf-impact]` 标签。
3. **强制评估**：修改代码后，必须在 PR 或任务总结中包含“性能自适应影响评估”，说明该修改在 `high`/`medium`/`low` 三档下的表现，并确认已接入 `CONFIG.performance` 预算。
4. **基准参考**：详细评估流程与已知瓶颈列表，请参阅 [PI-005: 性能自适应影响评估流程](.cursor/rules/process_insights/PI-005_perf_impact_assessment.md)。

---

## 2. 全局 AI 编辑策略规范
为了解决巨型单体文件带来的高 Token 消耗问题，本项目严禁全量文件交付模式。所有 AI Agent 在修改代码时，必须遵循以下**智能编辑策略决策树**：
### 智能编辑策略决策树
在对代码文件进行修改前，请根据预计修改的行数和复杂度，选择合适的编辑策略：
1.  **微型修改（< 20 行）**
    *   **策略**：使用搜索替换（Search and Replace）或行内编辑。
    *   **适用场景**：修复小 Bug、修改变量名、调整局部逻辑、添加少量注释。
    *   **工具推荐**：使用 `sed`、`awk` 或专用的文本编辑工具（如 `file` 模块的 `edit` 动作）。
2.  **中型修改（20 - 200 行）**
    *   **策略**：使用 Unified Diff 格式进行补丁应用（Patch）。
    *   **适用场景**：重构单一函数、添加中等规模的新特性、调整局部架构。
    *   **工具推荐**：生成标准的 diff 文件，并使用 `patch` 命令应用。
3.  **大型修改（> 200 行）**
    *   **策略**：全文件重写（Full File Rewrite）。
    *   **适用场景**：仅在文件本身较小（< 500 行）且需要进行彻底重构时使用。**严禁对超过 500 行的文件进行全量重写**。对于大型文件，必须先将其拆分为多个小文件，然后再进行修改。
    *   **工具推荐**：直接写入新文件覆盖旧文件。
4.  **脚本化修改（结构化重构）**
    *   **策略**：编写 Python 或 Node.js 脚本，利用 AST（抽象语法树）或正则表达式进行自动化重构。
    *   **适用场景**：跨文件的大规模 API 替换、统一的格式化调整、批量重命名。
    *   **工具推荐**：编写专用脚本执行。
### 强制要求
*   **禁止全量文件交付**：严禁在未评估修改规模的情况下直接输出整个文件的代码，特别是对于 `entities.js`、`combat_system.js`、`ui_system.js` 等核心大文件。
*   **同步更新文档**：任何代码修改，如果涉及到架构、API、状态管理或核心逻辑的变更，**必须在同一个 Commit 中同步更新对应模块的规范文档**（位于 `.cursor/rules/` 目录下）。
*   **历史文档归档**：过期的设计文档和旧版本的记录应移动到 `docs/archive/` 目录，保持文档库的整洁。

## 2.5 Dev Server / 本地服务进程管理规范

无头 Chrome 测试必须使用实际硬件 GPU。用项目测试入口读取 Chrome 的实际渲染器和加速状态，失败即退出。Python、Node 和历史脚本重放的入口见 [测试基础设施规范](.cursor/rules/testing.md#31-套件列表)。

> **本地 npm 测试/预览默认端口**：根项目执行 `npm start` 时必须默认使用 `http://localhost:3002`。启动前优先检查 `:3002` 是否已有可复用服务；T2/T3 测试、Puppeteer 和浏览器实机验证默认 URL 均为 `http://localhost:3002`。只有当 3002 被占用且不可复用时，才允许临时换端口，并必须在任务总结中说明原因、端口与关闭方式。

为避免 AI Agent 在开发过程中反复启动 `node dev` / `vite` / `serve` / `http-server` 等本地服务并遗留后台进程，所有 Agent 必须遵守以下规则：

1. **启动前必须检查已有服务**
   - 在启动任何 dev server 前，必须先检查目标端口是否已有进程占用。
   - 如果已有可用服务，优先复用，不得重复启动新的服务。
   - 常用检查命令：
     ```powershell
     netstat -ano | findstr :3002
     Get-Process node
     ```

2. **不得无理由启动多个服务**
   - 同一项目、同一预览目标，禁止同时启动多个 `npm run dev`、`vite`、`serve`、`http-server` 或类似进程。
   - 如需更换端口，必须说明原因，并记录新端口。

3. **纯 HTML 项目优先使用文件直开**
   - 如果项目可以通过浏览器直接打开 HTML 文件运行，应优先提供本地 HTML 路径，而不是启动 Node 静态服务器。
   - 只有在存在模块加载、路由、CORS、构建产物预览等明确需求时，才允许启动本地服务。

4. **后台进程必须可追踪**
   - Agent 启动 dev server 时，必须记录以下信息：
     - 启动命令
     - 工作目录
     - 端口
     - PID 或可用于关闭的进程信息
   - 任务总结中必须说明该服务是否仍在运行。

5. **任务结束前必须处理自己启动的服务**
   - 如果服务只是用于验证或截图，任务结束前应主动关闭。
   - 如果需要保留给用户继续预览，必须明确告知：
     - 服务 URL
     - 端口
     - 如何关闭该服务
   - 不得静默遗留后台 Node 进程。

6. **关闭服务优先按 PID 精准关闭**
   - 禁止随意杀死所有 `node` 进程，除非用户明确同意。
   - 推荐关闭方式：
     ```powershell
     Stop-Process -Id <PID>
     ```
   - 只有在确认所有 Node 进程均为当前项目临时服务时，才可使用：
     ```powershell
     Stop-Process -Name node -Force
     ```

7. **Codex / AI Agent 默认行为**
   - 除非用户明确要求“打开预览”“启动服务”“运行 dev server”，否则 Agent 不应自动启动长期运行的本地服务。
   - 如确需启动，应先检查端口、复用现有服务，并在完成验证后关闭自己启动的进程。

## 2.6 任务收尾与 Git 工作区清洁规范

为避免每轮任务结束后遗留大量未归属文件、生成物或换行噪音，所有 Codex 在任务完成前必须执行以下收尾闸门。该闸门适用于代码、文档、素材、规划、验证和清理任务。

1. **任务结束前必须查看 Git 状态**
   - 至少执行一次：
     ```powershell
     git status --short --branch
     ```
   - 若修改过文本文件，还应执行：
     ```powershell
     git diff --check
     ```
   - 最终回复必须说明工作区状态：干净、仅有本次预期改动、仍有历史改动、或已用 stash 保存。

2. **每个变脏路径都必须有归属**
   - 运行时代码、资源、测试、规范文档：随当前任务交付，并在总结中列出。
   - 自动函数索引：只能通过 `scripts/generate_index.py` 更新，严禁手工编辑。
   - 临时脚本、截图、日志、下载包、一次性分析：放入 `tmp/`、`.codex_tmp/` 或 `tmp/codex/<REQ-ID>/` 等忽略目录；若已落入活跃目录，任务结束前必须删除、归档或说明保留原因。
   - 美术/音频/外部资料：必须明确是运行时资产、审稿资料、归档资料还是临时来源文件；不得混在根目录或无说明的未跟踪列表中。

3. **不得静默遗留未跟踪文件**
   - 未跟踪文件若属于交付物，必须同步更新对应 manifest、资产清单、TODO 或规范文档。
   - 未跟踪文件若不属于交付物，必须移动到忽略目录、删除，或在用户要求清理时用命名 stash 保存。
   - 清理任务中优先使用可恢复方式：
     ```powershell
     git stash push -u -m "codex-clean-worktree-YYYY-MM-DD"
     ```
     不得在未确认内容可丢弃时直接删除或 reset。

4. **换行与格式噪音必须收口**
   - 如果 `git diff` 只显示 LF/CRLF、格式化或生成索引噪音，必须判断是否由当前任务引入。
   - 与任务无关的换行大面积变更不得混入交付；必要时恢复该文件，或单独说明为格式规范化任务。

5. **任务总结必须包含收尾证据**
   - 验证命令与结果；未运行的验证要说明原因。
   - 索引/规范/TODO/process insights 是否同步；不涉及也要说明。
   - Dev server 是否仍在运行、端口与关闭方式。
   - 当前 Git 状态，以及是否存在 stash、未推送提交或需要用户后续决策的文件。

6. **计划批次完成后的状态一致性闸门**
   - 每完成一个计划批次，除更新入口 TODO/计划外，还必须用 `rg` 搜索全仓活跃 work item 与相关活跃规范中的该批次状态词，确保没有旧 `debt` / `deferred` 残留。
   - 推荐最小搜索范围：`docs/work_items/active/`、`TODO.md`、`docs/*todo*.md`、相关 `docs/*plan*.md`、相关 `docs/*contract*.md`、`.cursor/rules/`。搜索时应包含批次 ID、中文/英文关键词、`done`、`debt`、`deferred` 等状态词。
   - 若发现旧状态与当前验收结论冲突，必须在同轮修正；若保留旧状态是有意的，必须在对应文档写明原因与下一步。
   - 任务总结必须列出所有 dirty 路径的提交归属或隔离建议，例如“随本批次提交”“属于并行改动，需单独提交/命名 stash”“历史改动，未处理”。不得只说“工作区 dirty”而不给归属。

## 2.7 多 Codex 并行与 Worktree 隔离规范

为避免多个 Codex / Agent 在同一个 checkout 中交叉写入，项目默认采用“一个需求一个隔离工作区”的并行策略。

1. **默认隔离单位**
   - 一个需求必须对应一个 `REQ-YYYYMMDD-short-slug`。
   - 一个需求必须对应一个 `codex/<REQ-ID>` 分支。
   - 一个需求必须优先使用一个独立 `git worktree`，例如：
     ```powershell
     git worktree add ..\echo-alchemist-REQ-20260701-example -b codex/REQ-20260701-example
     ```
   - 对应需求卡放在 `docs/work_items/active/<REQ-ID>.md`，临时产物放在 `tmp/codex/<REQ-ID>/`。

2. **主 checkout 的职责**
   - 根项目 checkout 优先作为集成、验收和清洁基线使用。
   - 不得让多个并行 Codex 同时在根 checkout 中进行大范围代码、资源或文档修改。
   - 如果根 checkout 已经存在历史 dirty 状态，新的 Codex 必须先创建需求卡并记录 dirty baseline；未经用户明确要求，不得直接清理、删除、reset 或混合提交。

3. **遇到已有 dirty 状态时**
   - 先执行 `git status --short --branch`、`git diff --name-status` 和 `git ls-files --others --exclude-standard` 做归属盘点。
   - 若用户要求“把工作区变干净”，优先使用命名 stash 保护未知改动：
     ```powershell
     git stash push -u -m "codex-clean-worktree-YYYY-MM-DD-before-<slug>"
     ```
   - 清理后再在干净基线上执行当前需求，并在总结中说明 stash 名称、恢复命令和是否包含 untracked 文件。

4. **提交边界**
   - 禁止把多个 REQ、多个 Agent、多个资产批次混进同一个提交。
   - 如果一个文件已被其他并行任务改脏，当前 Codex 必须先检查 diff，并在需求卡中说明是延续同一批次还是需要拆分。
   - 自动索引、资产清单、TODO 和流程洞察只能随对应需求提交；不得为了“看起来干净”提交无归属文件。

## 3. 代码风格约定
本项目采用原生 JavaScript (ES Modules) 架构。所有新编写或重构的代码必须遵循以下风格：
*   **命名规范**：
    *   变量和函数名使用驼峰命名法（camelCase）。
    *   类名使用帕斯卡命名法（PascalCase）。
    *   常量使用全大写字母加下划线（UPPER_SNAKE_CASE）。
    *   私有属性和方法以单下划线开头（例如 `_privateMethod`）。
*   **模块化**：
    *   使用 ES6 的 `import` 和 `export` 进行模块管理。
    *   每个文件应保持单一职责原则，避免产生巨型文件。
*   **状态管理**：
    *   禁止直接修改全局 `Game` 实例上的属性（如 `this.phase`）。
    *   使用 `event_bus.js` 提供的 EventBus 机制进行模块间的通信和状态同步。
*   **UI 与逻辑分离**：
    *   业务逻辑模块（如 `combat_system.js`）严禁直接操作 DOM。
    *   UI 更新应通过监听 EventBus 的事件，在 `ui_system.js` 中统一处理。
*   **注释与文档**：
    *   复杂的算法和业务逻辑必须添加清晰的注释。
    *   移除无用的自动生成 TODO 注释。
## 4. 子模块规范文档索引
为了指导各个子模块的开发和重构，项目按“入口规范 / 模块规则 / 机制计划 / 活跃需求 / 历史归档 / 自动索引”分层维护文档。Codex 介入时应先确定本轮修改属于哪一层，再读取对应入口，避免把旧设计稿、历史任务稿和当前权威规范混用。

### 4.0 规范文档位置总览

| 位置 | 用途 | 使用规则 |
|------|------|----------|
| `AGENTS.md` | 全项目 Codex 协作规范、编辑策略、收尾闸门、文档索引入口 | 每轮任务必读；新增跨项目流程规范优先写这里 |
| `docs/README.md` | L2 正式文档总索引与 L0–L5 路由表 | 新增、升版或归档设计文档时同步登记 |
| `TODO.md` / `docs/work_items/README.md` | L1 项目级进度大盘与活跃/归档需求卡账本 | 批次状态变化或归档需求卡时同步 |
| `.cursor/rules/*.md` | 稳定模块规范、数据索引、流程洞察、测试/性能规则 | 修改架构、API、状态流、性能或测试契约时必须同步 |
| `.cursor/rules/auto_index/` | L0 大文件函数级索引，由 `code-indexer v2.3.0` 脚本生成 | 只通过 `scripts/generate_index.py` 更新，严禁手动编辑；提交前运行 `--check` 保证返回 0 |
| `docs/design/` | 当前活跃设计（含 Ver 11 总设计、像素风规范）、资产契约、视觉方案 | UI/玩法/美术/资产接入前读取；接入后同步清单 |
| `docs/qa/` | 移动端 UI 对抗验收底线与 QA 门禁规范 | 每次 UI/交互发版前必须跑通对应自动化门禁 |
| `docs/architecture/` | 架构图、流程图、音乐引擎等专项架构资料 | 架构或音乐系统相关任务读取 |
| `docs/work_items/active/` | 当前活跃需求卡 | 批次闭环后迁入 `docs/work_items/archive/` 并更新 `docs/work_items/README.md` |
| `docs/archive/` | L4 历史任务、已取代规划（`2026_planning_archive/`）、旧脚本与原型素材 | 仅作历史参考，不作为实现依据；不得把新活跃规范写入归档目录 |
| `src/combat/combat.md` | 战斗系统拆分后的模块规范 | 修改战斗药剂、伤害、释放入口或 VFX/结算边界时必读 |
| `design_spec_bitmap.md` | 位图模式（`?art=bitmap`）视觉规格历史参考 | 仅在维护旧位图模式时查阅 |

### 4.1 索引维护规则

- `AGENTS.md` 只维护入口级索引和权威位置，不复制自动索引的行数/函数数明细；具体大文件清单以 `.cursor/rules/auto_index/INDEX.md` 为准。
- 每完成一个计划批次，必须同步：入口 TODO/计划、相关合同/模块规范、活跃 work item、必要的 auto index。
- 旧设计稿若已被当前合同或计划取代，必须移动或保持在 `docs/archive/`，并在活跃入口中明确“仅历史参考”。
- 新增规范文档时，应在本节或对应上层索引中注册；新增流程洞察时还必须更新 `.cursor/rules/process_insights/index.md`。

### 4.2 模块规范文档

- 战场尺寸与符文触控见[战场入口](.cursor/rules/battlefield_navigation.md)。敌人生命、持续伤害、护罩、携带标记与进场演出见[敌人战场表现](.cursor/rules/battle_visuals_20261204.md)。
- 常设柜台、抽珠及续局见[弹珠商店](.cursor/rules/marble_shop.md)。钉盘放置、升阶和洗盘见[钉盘收藏](.cursor/rules/pinboard_collection.md)，初盘与符文灌注的逐钉演出见[钉盘揭晓](.cursor/rules/pinboard_reveal.md)。
- 成品、炮座试射及装填见[工坊演出](.cursor/rules/workshop_presentation.md)，装填前的主副弹合成见[子弹合成](.cursor/rules/ammo_fusion.md)。遗物候选及其数值生效条件见[遗物选择](.cursor/rules/relic_choices.md)。

项目在 `.cursor/rules/` 目录下维护详细模块规范文档。以下是当前常用文档索引：
*   **全局规范**：[`.cursor/rules/global.md`](.cursor/rules/global.md) - 包含项目整体架构概述、模块依赖关系及全局禁止行为清单。
*   **音频系统规范**：[`.cursor/rules/audio.md`](.cursor/rules/audio.md) - 音频系统架构约定（SoundManager 类、延迟初始化机制、已知问题与修改规范）。
*   **配置模块规范**：[`.cursor/rules/config.md`](.cursor/rules/config.md) - 全局配置结构（ELEMENT_CONFIG、RELIC_DB、SKILL_DB 等数据字典格式和修改规范）。
*   **符文系统规范**：[`.cursor/rules/rune_system.md`](.cursor/rules/rune_system.md) - 符文系统完整规范（智能掉落算法、网格拼图逻辑、合成重铸规则）。
*   **游戏阶段规范**：[`.cursor/rules/game_phase.md`](.cursor/rules/game_phase.md) - 阶段转换逻辑（命运抉择→研磨→战斗的状态机、各阶段的入口/出口条件）。
*   **事件总线规范**：[`.cursor/rules/events.md`](.cursor/rules/events.md) - 事件总线机制（EventBus）、标准事件字典与事件通信规范。（Task 3.1 完成）
*   **实体系统规范**：[`.cursor/rules/entities.md`](.cursor/rules/entities.md) - 实体系统拆分状态、依赖管理与性能要求规范。（Task 2.2 完成：已提取 Enemy 和 Projectile 类，entities.js 减少约 2004 行）
*   **特效系统规范**：[`.cursor/rules/effects.md`](.cursor/rules/effects.md) - 粒子、特效对象、表现层边界与性能预算相关规则。
*   **战斗系统规范**：[`.cursor/rules/combat.md`](.cursor/rules/combat.md) / [`src/combat/combat.md`](src/combat/combat.md) - 包含战斗模块拆分结构、职责边界、组合模式注入方式及 DOM 操作迁移计划。（Task 2.3 完成）
*   **通用 UI 规范**：[`.cursor/rules/ui.md`](.cursor/rules/ui.md) - UI 通用交互、布局与样式约束。
*   **UI 系统规范**：[`.cursor/rules/ui_system.md`](.cursor/rules/ui_system.md) - UI 子模块架构（hud.js、shop.js、rune_launcher.js）、函数命名约定、耦合点标记规范。
*   **游戏系统与试炼场规范**：[`.cursor/rules/systems.md`](.cursor/rules/systems.md) - 包含试炼场（TrainingGround）场景化配置契约、真理之书（TruthBook）图鉴配置及 UI 渲染机制。
*   **生成系统规范**：[`.cursor/rules/spawn_system.md`](.cursor/rules/spawn_system.md) - 导演系统阵型模板完整规范（所有阵型的设计意图、触发条件和实现细节）。（Task B.1/B.2 完成）
*   **临场导演系统索引**：[`.cursor/rules/director_system.md`](.cursor/rules/director_system.md) - 局内压力画像、preset 标签、反压制调参旋钮、扩展流程与测试入口。
*   **自适应性能系统规范**：[`.cursor/rules/performance.md`](.cursor/rules/performance.md) - 基于手机平均帧率的动态特效等级系统（FPS 采样器、三档预算表、所有消费端关联索引、Agent 修改防坑指南）。**凡涉及粒子数量、特效上限、Peg 光效、敌人光泽的修改，必须先读此文档。**
*   **测试基础设施规范**：[`.cursor/rules/testing.md`](.cursor/rules/testing.md) - 试炼场、静态校验、Puppeteer 套件与测试覆盖边界。
*   **教程系统规范**：[`.cursor/rules/tutorial_system.md`](.cursor/rules/tutorial_system.md) - 新手教程子系统、步骤状态与主页按钮调用规范。
*   **训练场词条规范**：[`.cursor/rules/training_runeword.md`](.cursor/rules/training_runeword.md) - 词条试炼场场景与验证入口。
*   **工具函数规范**：[`.cursor/rules/utils.md`](.cursor/rules/utils.md) - 通用工具模块职责与调用边界。
*   **世界变迁模拟器规范**：[`.cursor/rules/world_sim.md`](.cursor/rules/world_sim.md) - `src/world_sim/` 元胞自动机星球演化引擎（地幔/气候/晶石/生物四层）的移植规范。**纯数据模块，当前未接入 `Game` 主类与 EventBus**；凡修改四层演化逻辑、元胞状态模型或欲接入 gameplay 时必读。
*   **世界观正典**：[`docs/world_lore_canon.md`](docs/world_lore_canon.md) - 定义主角/核心锚点 NPC 重生循环、旧时代永生实验、晶石失控与文明反复灭绝的叙事真相。**凡修改剧情、NPC、教程文本、重生机制或将 `world_sim` 接入 gameplay 时，必须以此文档为上层约束。**

### 数据索引文档（快速速查，无需读取源码）

*   **符文索引**：[`.cursor/rules/rune_index.md`](.cursor/rules/rune_index.md) - 所有 13 个符文的 ID、名称、稀有度、属性、掉落权重及亲和标签速查表。
*   **词条索引**：[`.cursor/rules/runeword_index.md`](.cursor/rules/runeword_index.md) - 所有 22 个词条的 ID、名称、符文组合、effectId、实现位置及与技能的解锁关系速查表。
*   **属性索引**：[`.cursor/rules/attribute_index.md`](.cursor/rules/attribute_index.md) - 7 种弹药属性的显示名称、克制关系（COUNTER_MAP）、共鸣效果（ELEMENT_RESONANCE_DB）及图鉴说明速查表。
*   **敌人词缀与 Boss 索引**：[`.cursor/rules/enemy_index.md`](.cursor/rules/enemy_index.md) - 8 种敌人词缀和 8 个 Boss 的行为机制、出现回合、克制属性、狂暴行为及关键代码位置速查表。

*   **位图化视觉重构规格**：[`design_spec_bitmap.md`](design_spec_bitmap.md) - 阶段五规划文档。包含 UI 切图清单（9-Slice 规格 + 图标尺寸）、敌人 Sprite 规格（128×128 基准、帧数要求、Overlay 分层设计）、8 种 Boss 专属形象清单。**凡涉及位图生成、Sprite 接入、图标替换的任务，必先读此文档。**
*   **美术资产生成规范**：[`docs/art_asset_generation_guidelines.md`](docs/art_asset_generation_guidelines.md) - 将整体暗黑赛博炼金风格拆成可执行的场景化生成要求、Prompt 模板、透明 PNG/chroma key 流程、动态文字禁忌与验收清单。**凡生成 UI、ICON、Toast、遗物图标、敌人或 Boss 资源，必须与资产 TODO 一起引用本规范。**
*   **UI 页面与美术素材需求清单**：[`docs/ui_asset_requirements.md`](docs/ui_asset_requirements.md) - 所有 UI 页面（`#phase-*` + 组件）的美术状态、缺失素材清单与优先级（P0/P1/P2）、命名/尺寸/接入路径规范。**新增 UI 页面或替换素材时必先读此文档，并同步更新该表。**

### 核心机制文档（深度阅读，含数值与流程说明）

*   **Ver 11.1 总设计基线**：[`docs/design/v11_architecture_and_systems.md`](docs/design/v11_architecture_and_systems.md) - 汇总 Ver 10–11.1 纯 2D 物理倍率熔炉与进化对比演出、40 球物理摇奖机（2.5% 奇迹金珠）、持久化弹药库存（Ammo Vault）、10 属性复合分层视觉、炼成实弹预演、轨迹守卫与纯色伤害飘字。
*   **核心机制文档**：[`docs/core_mechanics.md`](docs/core_mechanics.md) - 标准 20 回合循环、弹药库存、符文充能、子弹替换、遗物/精华保底概率（DropPity V3）与符文智能掉落算法（三层加权）。**凡修改上述任一机制时，必须先读此文档。**
*   **符文法术与药剂炼成收口规范**：[`docs/rune_potion_spell_contract.md`](docs/rune_potion_spell_contract.md) - 当前符文组合=法术、法阵=形态+嵌套合约、药剂炼成顺序、嵌套合法性矩阵、防御塔/坠击/扫射激光收口规则。**凡修改药剂炼成、`POTION_SPELL_DB`、法阵形态或符文组合法术化时必读。**
*   **敌人视觉设计 V2**：[`docs/enemy_visual_design_v2.md`](docs/enemy_visual_design_v2.md) - 敌人尺寸足迹、基底类型、专属词条与 3×3 范围内大型敌人的视觉/机制规范。**凡修改敌人尺寸、基底形体、敌人词条归属或大型敌人生成逻辑时，必须先读此文档。**
*   **敌人组合预设波次设计**：[`docs/enemy_wave_preset_design.md`](docs/enemy_wave_preset_design.md) - 定义大型敌人首批预设波次、出场节奏、放置规则与资产键联动。
*   **历史规划与旧执行单归档**：原 `enemy_art_implementation_impact.md`、`enemy_agent_phase_prompts.md`、`p0_interaction_optimization_todo.md`、`pixijs_migration_todo.md` 等已交付规划统一归档至 [`docs/archive/2026_planning_archive/README.md`](docs/archive/2026_planning_archive/README.md)（仅作历史参考）。

> **架构状态（Task 3.3 更新）**：`core.js` 已完全移除 `Object.assign(Game.prototype, ...)` Mixin 模式。全部 10 个子系统均已迁移至组合模式（Composition via bind）。新增子系统必须遵循 [`.cursor/rules/global.md`](.cursor/rules/global.md) 第 5 节「子系统扩展规范」。

> **注意**：随着项目的拆分和重构，本索引应持续更新。每个子模块的负责 Agent 在完成初步重构后，需创建并维护对应的规则文档。

## 5. 流程洞察体系 (Process Insights)

流程洞察是 Agent 在完成任务后沉淀的经验文档，记录非直观的隐蔽逻辑、跨模块耦合陷阱和关键操作流程。与静态模块规范不同，流程洞察随任务持续积累，并通过独立版本号管理演进。

*   **洞察注册表**：[`.cursor/rules/process_insights/index.md`](.cursor/rules/process_insights/index.md) - 所有活跃与废弃洞察的版本索引。

**当前活跃洞察清单（快速预览）**：

| ID | 标题 | 适用场景 |
|----|------|----------|
| PI-001 | 核心 Bug 修复流程与高频陷阱 | 修改 `game_phase.js`、`ui_system.js`、`game_system.js` 时 |
| PI-002 | 符文词条 Hook 注入流程 | 新增或修改符文词条效果时 |
| PI-003 | 子系统扩展与组合模式注入流程 | 新增子系统或修改 `core.js` 时 |
| PI-004 | 性能预算扩展与新特效接入流程 | 新增粒子特效或高开销视觉效果时 |
| PI-010 | PixiJS WebGL 渲染管线迁移流程与防坑指南 | 修改粒子系统、特效对象、渲染管线架构时 |
| PI-012 | 任务收尾与 Git 工作区清洁流程 | 每个任务结束前、处理未跟踪文件或清理仓库时 |
| PI-016 | Ver 10–11 纯 2D 物理机台、复合渲染与移动端 UI 防坑指南 | 修改倍率熔炉、物理摇奖机、复合弹药视觉、Pixel 主题按钮优先级、信息抽屉或 SW 缓存时 |

**Agent 维护规范**：
- 当任务中发现隐蔽逻辑或耦合陷阱时，**必须**在任务完成后在此目录创建或更新对应洞察文档。
- 新增洞察的 Git Commit 必须包含对 `index.md` 的更新。
- 因代码重构导致洞察失效时，必须将其标记为失效状态并在索引中移入归档区。

---

## 6. 自动函数索引维护规范 (Auto Index Maintenance)

本项目已建立 `.cursor/rules/auto_index/` 函数级索引体系，由 `code-indexer` 脚本自动维护。所有 Agent 在修改代码后必须遵循以下规范，确保索引与源码保持同步。

### 6.1 索引更新触发规则

| 场景 | 操作 |
|------|------|
| 修改已索引大文件（>500行 或 >20个函数）中的函数 | **必须**在 Git Commit 之前更新对应文件的索引 |
| 新增函数到已索引大文件 | **必须**更新该文件索引 |
| 仅修改 Markdown、配置文件或静态资源 | 无需更新索引 |
| 新文件超过阈值（500行 或 20个函数） | 运行全量扫描生成新索引 |

### 6.2 索引更新命令

**单文件更新（日常开发，推荐）**：

```bash
# 修改单个文件后，仅更新该文件的索引
python scripts/generate_index.py <仓库本地路径> --file src/combat_system.js
```

**全量重建与漂移门禁（`code-indexer v2.3.0`）**：

```bash
# 全量重建索引与 SHA256 清单
python scripts/generate_index.py <仓库本地路径> --src-dirs src

# staging / commit 前只读漂移检查（返回 0 才允许提交，返回 2 表示漂移）
python scripts/generate_index.py <仓库本地路径> --src-dirs src --check
```

### 6.3 @section 标记规范

当函数超过 **200 行**时，必须在函数内部按业务逻辑块添加 `@section` 标记，以便索引器提取内部节点映射：

```javascript
function combat_damageEnemy(enemy, projectile) {
    // @section:damage_pre_calc - 伤害前置计算：基础值、暴击、穿透
    const baseDmg = projectile.damage;
    // ...

    // @section:damage_runeword_hooks - 符文词条 Hook 注入点
    if (hasRuneword('focused_fire')) { ... }

    // @section:damage_apply_to_enemy - 伤害写入敌人并触发属性反应
    enemy.takeDamage(finalDmg);
}
```

**格式规范**：`// @section:{snake_case_name} - {一句话中文说明}`

- `snake_case_name`：全小写下划线，描述该段的业务职责
- 说明：一句话，不超过 20 个汉字
- 标记必须独占一行，与上方代码之间空一行

### 6.4 已索引大文件清单

已索引文件明细、行数、函数数、SHA256 清单与索引文件路径以 `code-indexer v2.3.0` 生成的 [`.cursor/rules/auto_index/INDEX.md`](.cursor/rules/auto_index/INDEX.md) 为唯一来源；不要在 `AGENTS.md` 手工复制文件数或明细表格，避免过期漂移。

日常开发只需遵循：

- 修改已索引文件中的函数后，运行单文件索引更新命令。
- 新增大文件或索引损坏时，再运行全量扫描。
- 任务总结中说明哪些索引已通过脚本更新，哪些不涉及。

### 6.5 禁止行为

- **严禁手动编辑** `.cursor/rules/auto_index/` 目录下的任何文件，该目录 100% 由脚本自动生成
- **严禁在 Git Commit 中包含过期索引**：代码修改与索引更新必须在同一个 Commit 中
- **严禁删除 @section 标记**：已有标记只能增加或修改，不能删除（除非对应代码段已被移除）
