# src/pixel/art_objects.js 函数索引

> code-indexer 2.3.0 | 总行数: 1097 | 函数数: 75 | 语言: javascript
> Source SHA256: `6a210ad4e3e5c6132edcc3697e955490c5a8c116157099e76f970596edb40065`
> **本文件由 code-indexer 脚本自动生成，严禁手动编辑。**

## 函数列表

> 定位方式：先按“模块”搜索 `@section`，再在源文件中搜索函数名。

| 模块 | 函数名 | 类型 | 签名 | 备注 |
|------|--------|------|------|------|
| `（未分组）` | R_ | arrow | `R_(name)` |  |
| `（未分组）` | at | arrow | `at(name, i)` |  |
| `（未分组）` | top | arrow | `top(name)` |  |
| `（未分组）` | sphere | function | `sphere(r, cx, cy, rad, rampName, o = {})` |  |
| `（未分组）` | shadeFlat | function | `shadeFlat(out, mask, rampName, base = 2, bevel = 1)` |  |
| `（未分组）` | c | arrow | `c(i)` |  |
| `（未分组）` | stampGlyph | function | `stampGlyph(r, name, x, y, rampName, o = {})` |  |
| `（未分组）` | idxOf | arrow | `idxOf(ch)` |  |
| `（未分组）` | ink | function | `ink(r)` |  |
| `（未分组）` | mask | function | `mask(w, h, shapes)` |  |
| `（未分组）` | flatPoly | function | `flatPoly(r, pts, rampName, base = 2)` |  |
| `（未分组）` | flatRect | function | `flatRect(r, x, y, w, h, rampName, base = 2)` |  |
| `（未分组）` | etch | function | `etch(r, pts, rampName, lvl)` |  |
| `（未分组）` | crystal | function | `crystal(r, cx, topY, h, halfW, rampName)` |  |
| `（未分组）` | marbleRampOf | function | `marbleRampOf(type)` |  |
| `（未分组）` | drawMarble | function | `drawMarble(type, size = 16)` |  |
| `（未分组）` | drawAttributeBadge | function | `drawAttributeBadge(glyph, rampName, empty = false)` |  |
| `（未分组）` | drawAttributeChip | function | `drawAttributeChip(glyph, rampName, empty = false)` |  |
| `（未分组）` | drawAffixBadge | function | `drawAffixBadge(glyph, rampName)` |  |
| `（未分组）` | drawRune | function | `drawRune(glyph, rampName, level = 1, seed = 1)` |  |
| `（未分组）` | obj | function | `obj()` |  |
| `（未分组）` | oOrb | function | `oOrb(ramp)` |  |
| `（未分组）` | oStars | function | `oStars(ramp)` |  |
| `（未分组）` | star | arrow | `star(cx, cy, s)` |  |
| `（未分组）` | oLens | function | `oLens(ramp)` |  |
| `（未分组）` | oSlime | function | `oSlime(ramp)` |  |
| `（未分组）` | oShield | function | `oShield(ramp, emblem)` |  |
| `（未分组）` | oElemStone | function | `oElemStone(ramp, glyph, seed = 3)` |  |
| `（未分组）` | oCrate | function | `oCrate(ramp, glyph)` |  |
| `（未分组）` | oSurge | function | `oSurge(ramp)` |  |
| `（未分组）` | oDynamite | function | `oDynamite(ramp)` |  |
| `（未分组）` | oPrism | function | `oPrism()` |  |
| `（未分组）` | oDoll | function | `oDoll(ramp)` |  |
| `（未分组）` | oTube | function | `oTube(ramp)` |  |
| `（未分组）` | oBarrier | function | `oBarrier(ramp)` |  |
| `（未分组）` | oCoin | function | `oCoin()` |  |
| `（未分组）` | oSeal | function | `oSeal(ramp)` |  |
| `（未分组）` | oVoidCore | function | `oVoidCore(ramp)` |  |
| `（未分组）` | oHourglass | function | `oHourglass(ramp)` |  |
| `（未分组）` | oFeather | function | `oFeather(ramp)` |  |
| `（未分组）` | oApothecary | function | `oApothecary(ramp)` |  |
| `（未分组）` | oBag | function | `oBag()` |  |
| `（未分组）` | oChest | function | `oChest(ramp)` |  |
| `（未分组）` | oVault | function | `oVault(ramp)` |  |
| `（未分组）` | oSanctum | function | `oSanctum(ramp)` |  |
| `（未分组）` | oBlade | function | `oBlade(ramp)` |  |
| `（未分组）` | oTarget | function | `oTarget(ramp)` |  |
| `（未分组）` | oCore | function | `oCore(ramp)` |  |
| `（未分组）` | oSiphon | function | `oSiphon(ramp)` |  |
| `（未分组）` | oSalvo | function | `oSalvo(ramp)` |  |
| `（未分组）` | oCoil | function | `oCoil(ramp)` |  |
| `（未分组）` | oFuse | function | `oFuse(ramp)` |  |
| `（未分组）` | oMirror | function | `oMirror(ramp)` |  |
| `（未分组）` | oClock | function | `oClock(ramp)` |  |
| `（未分组）` | oBell | function | `oBell(ramp)` |  |
| `（未分组）` | oSyringe | function | `oSyringe(ramp)` |  |
| `（未分组）` | oChip | function | `oChip(ramp)` |  |
| `（未分组）` | oBurst | function | `oBurst(ramp)` |  |
| `（未分组）` | oArc | function | `oArc(ramp)` |  |
| `（未分组）` | etchFree | function | `etchFree(r, pts, color)` |  |
| `（未分组）` | oPact | function | `oPact(ramp)` |  |
| `（未分组）` | oWheel | function | `oWheel(ramp)` |  |
| `（未分组）` | oPegTile | function | `oPegTile(pattern, ramp)` |  |
| `（未分组）` | oKey | function | `oKey(ramp, glyph)` |  |
| `（未分组）` | oBandolier | function | `oBandolier()` |  |
| `（未分组）` | oSlots | function | `oSlots(ramp)` |  |
| `（未分组）` | oFlask | function | `oFlask(ramp, glyph)` |  |
| `（未分组）` | oCrystalCluster | function | `oCrystalCluster(ramp, big = false)` |  |
| `（未分组）` | drawSkillSigil | function | `drawSkillSigil(glyph, rampName)` |  |
| `（未分组）` | drawCapsule | function | `drawCapsule(rampName)` |  |
| `（未分组）` | drawPlaque | function | `drawPlaque(rampName = 'brass')` |  |
| `（未分组）` | drawUnknownSeal | function | `drawUnknownSeal()` |  |
| `（未分组）` | hasRelicSpec | function | `hasRelicSpec(id)` |  |
| `（未分组）` | drawRelic | function | `drawRelic(id, fallback = null)` |  |
| `（未分组）` | drawObject | function | `drawObject(kind, rampName = 'brass', extra = undefined)` |  |
