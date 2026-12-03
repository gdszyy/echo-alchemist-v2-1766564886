# 暗黑炼金美术认样 · 2026 年 6 月 29 日

6 月 29 日的护盾工作项将七套盾膜记为最终素材，记录了按轮廓取图、受击方向和画质档的验证。同期的运行时保留十六种精英魔像本体和八位首领。认样图直接取自这些历史文件。本次玩家的认定记录在文末。

## 魔像与首领

| 画面 | 来自哪个版本 |
|---|---|
| [十六种精英魔像](june-golems.png) | 6 月 27 日的运行资源提交为 `9acd073`。无词条取 pass13。孢甲、跳跃、狂暴取 pass10，疾速取 pass11，两至四词条的十一种组合取 pass12。额外加护盾或再生时仍按四个核心词条选本体。 |
| [八位首领](june-bosses.png) · [待机动画](june-bosses.gif) | 6 月 24 日 `14204c2` 的 `v20260624alphafix`。八份图集均由旧版的 `getBossSpriteSheetPath()` 指定。每位首领以 6 fps 播放六格。第 2、3 格相同，第 5、6 格相同，GIF 合并连续相同画面并保留时长。 |

## 护盾

[七套基础盾膜](june29-seven-shields.png) · [从右侧两次截击的连续回放](june29-shield-in-motion.gif) · [同一回放的四个时点](june29-shield-sequence.png) · [6 月 29 日留下的异形轮廓审稿图](june29-original-shape-review.png)。

七种材质为普通能量、相位、流彩、偏折、金属、活体和低伤免疫硬壳。每种都有一张 512×512 透明正片，另配占格和轮廓变体。整套盾膜共有 280 张 PNG。来弹从右边打来时，游戏只在右侧显出该材质的外缘。无方向的防御反馈可显出完整轮廓。原美术见[透明 PNG 与图集包](june29-original-art.zip)。包中有十六个魔像、八位首领的整张待机图集与对应动画参数，以及七张基础盾膜。每件保留 Git 源对象号。

回放使用旧快照的 `Enemy.takeDamage()`、`Enemy.update()` 和 `Enemy.draw()`。Chromium 在隔离画布上对同一只精英魔像施加两次有方向的 40 点伤害。其生命从 150 降到 130、110，盾层从 2 降到 1、0。屏幕生命数字会平滑过渡。捕获 90 个逻辑帧中的 45 帧，为方便看清接触面慢速播放。45 帧均读到 pass13 本体，27 帧实际绘制了 `shield_energy_membrane.png?v=20260629-shape-mask-v4`，结束时挡击和破盾计时器都为 0。这次从归档代码重新运行取得画面，没有找到当年的原始录屏。

## 来源与恢复

7 月 1 日 20:46（北京时间），项目将这次开发现场保存到本地 Git stash，当时的名称为 `codex-clean-worktree-2026-07-01-before-governance`。下面两个快照合起来还原了 6 月 29 日这版。对本机当时可见的 165 个普通分支、远端跟踪分支或标签逐个检查，均未在相同路径找到它的基础盾膜。

| 快照 | 可取回的原件 |
|---|---|
| `f017725`，工作树快照 | `src/entities/enemy.js` 的 `20260629-shape-mask-v4` 绘制、伤害与特效计时，`src/data/enemy_visual_assets.js` 中的魔像映射，`src/data/boss_sprite_assets.js` 中的首领路径，`assets/sprites/enemies/composites/` 和 `assets/sprites/bosses/redraw_drafts/` 中的原图。 |
| `cb8324a`，同一 stash 的第三个父对象 | `assets/effects/shields/` 全部 280 张，`scripts/generate_defense_shield_membranes.py` 的变体生成和验证，`docs/work_items/active/REQ-20260629-shield-impact-v2.md` 的验收记录。工作项记为 Verified，记录使用已批准的位图源派生变体。 |

找到的早期方案可用来区分版本。6 月 25 日单独的 `bf62d74` 分支在 Canvas 定向曲面上加 Pixi 辉光。6 月 27 日的[三族月牙图](june-membranes.png)使用玻璃、水流和树纹三套素材，一次挑多层合成；普通月牙图与 12 月早期位图对照用到的资源同源。6 月 29 日改用完整盾膜和按来向裁切的遮罩，还明确停用了命中时继续叠画旧宽波前的路径。

[三组原件的认样总览](june-originals-preview.png)并排展示了五种单体魔像、八位首领和七种盾膜。魔像的十一种复合形态见上方全图。

[完整护盾素材与绘制源码](june29-shield-source.zip)含 280 张原始 PNG，覆盖七种材质及其占格、三角、梯形和首领轮廓变体。包内同时保留原绘制文件、生成脚本、六月验收记录与 Git 对象清单，283 个源文件逐件校验。

## 玩家确认

2026 年 12 月 3 日，玩家对十六种魔像与八位首领的认样回复为「魔像和 Boss 都对」。在观看 6 月 29 日旧代码的定向受击回放后，玩家回复「是，用这版复刻」。本轮像素版以这七类贴体盾膜、来弹侧显形和末层破裂为参考。
