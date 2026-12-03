# 研磨台证据包

[下载 evidence.zip](evidence.zip)。归档沿用原来的相对目录。解压到空目录即可阅读记录。原文命令中的绝对路径来自取证机器，复跑使用下文的仓库相对路径。归档副本保留记录时的判断，未选录的历史链接在正文中逐处标记。

**文件核对**　137 个文件，6,692,909 字节。SHA-256 为 `40f58e8f9baa0d3affe2bbf3409b85fa97e432badff64853aeeb709b168daf00`。归档 CRC 与逐文件 SHA-256 已核对。独立终验报告为通过版。

## 证据索引

表中 `G` 指 ZIP 内的 `tmp/codex/REQ-20261203-feature-leads/grinding`。各浏览器案例目录收录原始 JSON，适当附截图、视频或日志，同目录 `gpu.json` 是该次 Chromium 硬件探针读数。

| 来源 | ZIP 内路径 | 所证实的范围 |
| --- | --- | --- |
| 基线、综合备料、实现及独立验收 | `G/baseline.md`、`G/evidence-report.md`、`G/technical.md`、`G/acceptance-{code,ui,final}.md`、`G/design.md` | 查阶段结论与未覆盖边界。历史与最终结论保留各自时间和对象 |
| 290bb04 自然普通局、早期候选及 35 文件候选 | `G/evidence-baseline/natural-base-20261203/run.json`、`natural-final-20261203/run.json`、`natural-collision-rng-input-trace/run.json` | R1 到 R8 的实射与研磨频率。取证时未核 GPU，耗时含驱动和截图，随机流实际分化 |
| 同一 R4 条件两种子，两条投路线 | `G/evidence-baseline/collision-rng-r4-{42,12345}-{h,v}/record.json` | 受控档，实际操作增幅或连射，真实射完三次。可读配方、接触、弹匣、回合和 HP 变化 |
| 存档、预约、付费留旧、手势、手机逐珠回看 | `G/evidence-baseline/gpu-{frozen,atomic,final}-*/`，具体案例见包内综合备料 | 290bb04 隔离组合的分阶段硬件案例，版本按每条原始记录核对 |
| 盘外栏、手控和旧格式恢复 | `G/evidence-baseline/gpu-manual-{input,external}-*/` | 双端真输入、47/34 模拟安全区、在途横屏、空档最右投、真实续档对拍和选出的失败样本。375×667 与 667×375 为 Chrome 触摸模拟尺寸 |
| 最后投口标记五臂 | `G/evidence-baseline/gpu-endpoint-label-final/{left-three,center-three,near-right-three,right-three,right-single}/` | 每臂保留投前和在途帧、原始状态、硬件回执。近右 x353.89 三箭保留，③错行，右端 x355 合并②③；暂停在投前已经移到盘外 |
| 开发层的定向检查及正式增量 | `G/implementation/delta-df7c6724.patch`、`delta-df7c6724-check.txt`、`delta-df7c6724-tests.log`、`focused_contracts.mjs`、`focused_contracts.log`、`final-phase-contracts.log` | df7c6724 组合接入的作者增量及测试日志。历史 Node 故障注入与各自浏览器记录分开读 |
| 可重建隔离运行对象 | `G/replay/isolated-collision35.patch`、`G/replay/isolated-final.patch`、`G/replay/member-sha256.json` | 从 290bb04 补齐只涉及运行文件的变更。导出干净底座并应用后，逐字节对照过候选输入 |

归档包含允许复跑的原始游戏 localStorage 夹具，只有本地游戏记录与资产版本标识。历史 A/B/C 在 ZIP 内 `docs/design/player-experience/evidence/resource-window.json` 单列。历史其他 UI 快照以报告叙述和选定原件保留，其原候选树未打进包。

## 复跑

在具有相应 Git 对象、项目静态资产、Node、Python Playwright 和支持硬件图形的 Chrome 的本地仓库执行。先在空目录解压查看资料。复跑时把解压所得 `tmp/codex/REQ-20261203-feature-leads/grinding` 放到仓库根目录下的同名路径，避免覆盖工作中的记录。所有可写输出另指向新目录。

### 还原三种运行根目录

以下 PowerShell 从仓库根执行。创建基线、35 文件候选和最后 290 隔离候选，后两者只应用包内的各自差异。单独初始化重建目录的 Git 元数据，使 `git apply` 以该目录为根处理文件。根仓库及其分支保持当前检出。

```powershell
$grind = (Resolve-Path 'tmp/codex/REQ-20261203-feature-leads/grinding').Path
$scratch = Join-Path $grind 'replay-generated'
New-Item -ItemType Directory -Path $scratch
$archive = Join-Path $scratch '290bb04-runtime.tar'
git archive --format=tar -o "$archive" 290bb04 src index.html package.json serve.json sw.js
$variants = @{
  'base-290' = ''
  'candidate-35' = 'isolated-collision35.patch'
  'candidate-final' = 'isolated-final.patch'
}
foreach ($variant in $variants.Keys) {
  $target = Join-Path $scratch $variant
  New-Item -ItemType Directory -Path $target
  tar -xf "$archive" -C "$target"
  if ($variants[$variant]) {
    git -C "$target" init -q
    $patch = Join-Path "$grind/replay" $variants[$variant]
    git -C "$target" -c core.autocrlf=false apply --check "$patch"
    if ($LASTEXITCODE -ne 0) { throw "无法应用 $patch" }
    git -C "$target" -c core.autocrlf=false apply "$patch"
    if ($LASTEXITCODE -ne 0) { throw "无法生成 $variant" }
  }
}
git diff --quiet 290bb04 -- assets
if ($LASTEXITCODE -ne 0) { throw '请从 290bb04 的干净检出使用原项目资产' }
```

手动打开预览时，在同一仓库根目录运行下列命令。预览使用当前仓库的 290bb04 项目资产和重建后的最终隔离源码。

```powershell
python -X utf8 "$grind/implementation/preview.py" --base (Get-Location).Path --overlay "$scratch/candidate-final"
```

### 硬件浏览器实测

`replay/gpu_chrome.py` 与同目录的 `chrome_gpu_probe.js` 配套，探针发现软件渲染时停止。每个案例使用独立 `ECHO_GPU_RECEIPT` 并保留本机实际读数。下例复跑普通首包自由最右投、画布内三处真触拖和已投档继续。取证端的读数为 Chrome 159、RTX 4070、ANGLE Direct3D11，GPU 合成、Canvas、栅格和 WebGL 开启。

```powershell
$guard = "$grind/replay/gpu_chrome.py"
$controlled = "$grind/evidence-baseline/controlled.py"
$env:ECHO_TEST_BASE = "$scratch/base-290"
$out = "$scratch/result-fresh-mobile"
$env:ECHO_GPU_RECEIPT = "$out/gpu.json"
python -B -u -X utf8 "$guard" "$controlled" --overlay "$scratch/candidate-final" --out "$out" --round 1 --seed 20261203 --drop-fraction 0.98 --touch --live-first-pack-review --manual-tilt --grip-across 0 -65 65 --flight-bar --hold-slow --assert-board-scroll --video
```

各 `record.json` 的 `fixture` 记录参数名、布尔开关与输入。复跑时用自己解压的目录改写 `out`、`overlay`、`storage`，其他输入照原记录设置。旧手控飞行档例使用 `--legacy-manual-storage --round 1 --storage "$grind/evidence-baseline/gpu-atomic-desktop-manual-first/manual-launched-storage.json"`。当前 `controlled.py` 用 `ECHO_TEST_BASE` 和 `--overlay`。候选优先提供相对文件，公共工作目录只回落 `assets/`。

复采投口标记时，三珠使用上例的 `--touch --live-first-pack-review --manual-tilt --assert-board-scroll`，再加 `--stop-after-flight`。左右和中央分别用比例 `0.02`、`0.50`、`0.944`、`0.98`，各指定新 `--out`。单珠以 `right-single/record.json` 中的普通 R4 档、来源、首槽和自由位为准。

早期首局脚本 `run.py` 将输出写在脚本旁边，复跑前先复制到新的输出目录。将项目的 `assets/` 复制到重建的 `base-290`，指定 `ECHO_ROOT=$scratch/base-290`，按需用 `ECHO_OVERLAY` 设置候选根目录。硬件回放经同一探针运行。

### 自然局和两路线对比

```powershell
$natural = "$grind/evidence-baseline/natural.py"
$env:ECHO_GPU_RECEIPT = "$scratch/result-natural-base/gpu.json"
python -B -u -X utf8 "$guard" "$natural" --out "$scratch/result-natural-base" --overlay "$scratch/base-290" --seed 20261203 --round 8
$env:ECHO_GPU_RECEIPT = "$scratch/result-natural-35/gpu.json"
python -B -u -X utf8 "$guard" "$natural" --out "$scratch/result-natural-35" --overlay "$scratch/candidate-35" --seed 20261203 --round 8 --observe-input --clear-inspection --toggle-selector '[data-regrind-command="toggle"]:visible' --open-selector '[data-regrind-command="source"]:visible' --slot-selector '[data-workshop-action="regrind-slot"][data-value="0"]:visible' --guide-selector '[data-workshop-action="regrind-guide"][data-value="heavy"]:visible' --keep-selector '[data-workshop-action="regrind-finish"][data-value="old"]:visible'
```

两路线对比使用同一原始存档和瞄点规则，运行至 R5。早期样本是在 GPU 守卫启用前获得，新跑的硬件数据单独记载。

```powershell
foreach ($seed in 42,12345) {
  foreach ($guide in 'heavy','volley') {
    $out = "$scratch/result-r4-$seed-$guide"
    $env:ECHO_GPU_RECEIPT = "$out/gpu.json"
    $guideSelector = '[data-workshop-action="regrind-guide"][data-value="' + $guide + '"]'
    python -B -u -X utf8 "$guard" "$controlled" --overlay "$scratch/candidate-35" --out "$out" --round 4 --last 1 --throw-seed $seed --lock-aim --shoot --through 5 --toggle-selector '[data-regrind="desktop"] [data-regrind-command="toggle"]' --open-selector '[data-regrind="desktop"] [data-regrind-command="source"]' --slot-selector '[data-workshop-action="regrind-slot"][data-value="0"]' --guide-selector "$guideSelector" --finish-selector '[data-workshop-action="regrind-finish"][data-value="new"]'
  }
}
```

### 正式增量与 Node

`delta-df7c6724.patch` 的基底是 `df7c6724`。在该版本的独立干净检出入口执行 `git apply --check --whitespace=error <归档内 delta-df7c6724.patch 的绝对路径>`，应用后运行 `node tests/validate_workshop_manual_replay.mjs`。两份 `isolated-*.patch` 只应用到 290bb04 导出件。若要在已重建的隔离候选执行原 Node 定向脚本，把 `G/implementation/focused_contracts.mjs` 复制到该候选的 `tests/` 再运行，脚本相对导入该候选自己的 `src/`。这套路径可单机复跑，报告中的主树集成结论按其真实验收版本认定。
