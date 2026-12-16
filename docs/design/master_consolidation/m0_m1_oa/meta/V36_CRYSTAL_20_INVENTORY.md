# V36 CRYSTAL 20 件全库事实清单

> 生成者：@meta-auditor（只读审计壳）。**数据全部由脚本直读**，无推断、无建议、无设计决策。
> 生成时间：2026-12-13 05:26（真钟，`Get-Date`）
> **落盘位置说明**：本文件写在 `docs/design/master_consolidation/m0_m1_oa/meta/`（我的唯一可写区），**不是** `verify/`。审计壳不写入被审计的树是本角色的核心约束；若需 `verify/` 副本，由实现方复制一行即可，或操作者授权我越界写。

## 取数命令与 exit code

```
python -X utf8 <scratch>\inventory.py     # exit 0
```
- 数据源（绝对路径，基座 `D:\_project\echo-alchemist-v2-1766564886\scratch\rd_pbr_pixel\pilot_v3_ecology_3dpixel`）：
  - `compiler/fixtures/roster_15_recipes.json`（20 条；提供 `recipe.id` / `environment.ring` / `bodyPlan.family` / `recipe.organs` / `crystalAnchor`）
  - `assets/roster/assemblies.json`（提供 `bindings` → 部件 id）
  - `assets/roster_manifest.json` + `assets/roster/vertices.bin` + `assets/roster/indices.bin`（提供每个部件的 `triangle_count`、逐三角驱动骨 `vertices[+48]`、顶点 z `vertices[+8]`）
  - `compiler/fixtures/roster_materials.json`（提供 `organs[role].attackSurface[family]`）
- 复核：20 件 `tris` 合计 = **12,574** = `roster_manifest.json` 全部 60 部件三角数之和（逐部件相加，脚本内直读）。`pilot_v3_ecology_3dpixel` 目录内**未写入任何文件**。

## 口径声明（必须与表同读）

1. **本表不含视觉判断。** `frontal_part` 是**几何近似**：取该件各部件**三角质心 z 的均值**最大者；朝向轴 +z 侧，未做任何渲染或人眼判读。
2. `tris` = 该件全部绑定部件的 `triangle_count` 之和（**含晶座与晶体三角**）。
3. `headroom` = `750 − tris`（750 为 `verify/roster_gates.py:296` 的 `check(350<=total<=750,'triangle budget')` 上界，逐字引用）。
4. `attackSurface_registered` 记的是 `n_reg/organs`：该件 `recipe.organs` 里**能在材质库按「器官 × 构造族」查到 `attackSurface` 的器官数**。不是"该件有攻击端"的意思——登记在器官×族维度，不在件维度。
5. `crystal_now` 仅读 `crystalAnchor.crystals[].role`；无 `crystalAnchor` 者写「无」。

## 20 件清单

| unit_id | ring | family | tris | headroom | attackSurface_registered | crystal_now | parts_topf3（部件:面数, 主驱动骨） | frontal_part（z 均值） |
|---|---|---|---:|---:|---|---|---|---|
| sleet_vault | ring_outer | vault | 584 | 166 | 1/2 | 1 晶(primary) | barrier_shell:280,bone8 · heat_sac:156,bone3 · core:148,bone1 | unit_sleet_vault_barrier_shell (25.62) |
| alder_flare | ring_outer | fan | 686 | 64 | 0/2 | 无 | thorn:390,bone8 · core:148,bone1 · signal:148,bone3 | unit_alder_flare_thorn (25.62) |
| storm_chimes | ring_outer | cups | 720 | 30 | 0/2 | 无 | resonator:396,bone2 · drum:176,bone3 · core:148,bone1 | unit_storm_chimes_resonator (28.13) |
| brine_stack | ring_coast | vault | 634 | 116 | 0/2 | 无 | salt_glaze:310,bone3 · anchor:176,bone5 · core:148,bone1 | unit_brine_stack_salt_glaze (26.08) |
| reef_trap | ring_coast | pincers | 726 | 24 | 0/2 | 无 | mantle:402,bone5 · limb:176,bone5 · core:148,bone1 | unit_reef_trap_mantle (22.51) |
| tide_sieve | ring_coast | cups | 720 | 30 | 0/2 | 无 | exchange:396,bone5 · etch_sac:176,bone3 · core:148,bone1 | unit_tide_sieve_exchange (25.05) |
| vent_sail | ring_alpha | sail | 588 | 162 | 0/2 | 无 | thermal_fin:264,bone2 · heat_sac:176,bone3 · core:148,bone1 | unit_vent_sail_thermal_fin (25.91) |
| lode_baffle | ring_alpha | plates | 650 | 100 | 0/2 | 无 | refract:354,bone8 · core:148,bone1 · anchor:148,bone5 | unit_lode_baffle_refract (24.85) |
| rift_cup | ring_alpha | cups | 582 | 168 | 0/2 | 无 | resonator:258,bone2 · limb:176,bone5 · core:148,bone1 | unit_rift_cup_resonator (28.14) |
| dust_choir | ring_beta | drums | 700 | 50 | 1/2 | 2 晶(primary,secondary) | drum:292,bone3 · resonator:260,bone5 · core:148,bone1 | unit_dust_choir_drum (22.71) |
| dust_shroud | ring_beta | plates | 544 | 206 | 0/2 | 无 | mantle:248,bone8 · core:148,bone1 · film:148,bone8 | unit_dust_shroud_mantle (23.60) |
| cinder_hook | ring_beta | pincers | 688 | 62 | 0/2 | 无 | mantle:364,bone5 · limb:176,bone5 · core:148,bone1 | unit_cinder_hook_mantle (26.56) |
| lintel_mask | ring_core | spire | 598 | 152 | 0/2 | 无 | mantle:302,bone8 · core:148,bone1 · film:148,bone8 | unit_lintel_mask_mantle (24.81) |
| arch_snare | ring_core | arch | 742 | 8 | 1/2 | 2 晶(primary,secondary) | limb:308,bone5 · mantle:286,bone5 · core:148,bone1 | unit_arch_snare_limb (28.79) |
| grate_listener | ring_core | comb | 626 | 124 | 0/2 | 无 | resonator:302,bone2 · limb:176,bone5 · core:148,bone1 | unit_grate_listener_resonator (24.65) |
| rift_hoop | ring_outer | hoop | 662 | 88 | 0/2 | 无 | barrier_shell:338,bone8 · pressure_vent:176,bone5 · core:148,bone1 | unit_rift_hoop_barrier_shell (27.64) |
| tidal_fork | ring_coast | fan | 466 | 284 | 0/2 | 无 | thorn:170,bone8 · core:148,bone1 · signal:148,bone3 | unit_tidal_fork_thorn (21.84) |
| runoff_blind | ring_alpha | plates | 504 | 246 | 0/2 | 无 | mantle:180,bone8 · limb:176,bone5 · core:148,bone1 | unit_runoff_blind_mantle (25.82) |
| sieve_listener | ring_beta | cups | 504 | 246 | 0/2 | 无 | resonator:180,bone2 · limb:176,bone5 · core:148,bone1 | unit_sieve_listener_resonator (25.20) |
| flue_stack | ring_core | vault | 650 | 100 | 0/2 | 无 | mantle:354,bone8 · core:148,bone1 · film:148,bone8 | unit_flue_stack_mantle (28.70) |

（部件名在表中省略了公共前缀 `unit_<unit_id>_`。）

## 扩量阻塞件（O41 的量化）

- **`attackSurface` 完全未登记（0 个器官有登记）：17 件**
  `alder_flare`、`storm_chimes`、`brine_stack`、`reef_trap`、`tide_sieve`、`vent_sail`、`lode_baffle`、`rift_cup`、`dust_shroud`、`cinder_hook`、`lintel_mask`、`grate_listener`、`rift_hoop`、`tidal_fork`、`runoff_blind`、`sieve_listener`、`flue_stack`
- **部分登记（1/2 个器官有登记）：3 件** —— `sleet_vault`（`barrier_shell`）、`dust_choir`（`drum`）、`arch_snare`（`limb`）
- **两器官全登记：0 件**

⇒ 若按 `licensed_part`（器官 × 构造族读 `attackSurface`）作为攻击端唯一保证，则**当前 20 件中 17 件在挂晶后会拿不到许可**（G-C4 侧无授权宿主）。这 17 件就是扩量阻塞件。

## 附：与晶体相关的两处直读事实（不改判，只列数）

- 有 `crystalAnchor` 的件：**3 / 20**（`sleet_vault` 1 晶、`dust_choir` 2 晶、`arch_snare` 2 晶）；晶体三角合计 **12 + 20 + 16 = 48**（guide 删除后）。
- `headroom` 最紧的三件：`arch_snare` **8**、`reef_trap` **24**、`storm_chimes` **30**（均 ≤30，扩晶座或加晶体前须先做等量重分配）。

## 禁用词与边界自检

- 本文未使用：已达标 / 全绿 / 符合预期 / 已修复。
- 本文不含设计建议、不含阈值主张、不含视觉判读。
- 未修改任何代码 / 资产 / 配方 / 材质 / 门禁 / 阈值；`rd_pbr_pixel/pilot_v3_ecology_3dpixel` 内无新增或改动文件。
