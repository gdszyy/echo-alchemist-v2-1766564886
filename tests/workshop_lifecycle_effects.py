"""Browser regression for the pixel lifecycle effects and combat death wiring."""
import argparse
import base64
import io
import json
import mimetypes
from pathlib import Path
from urllib.parse import unquote, urlparse

from PIL import Image, ImageDraw
from playwright.sync_api import sync_playwright
from gpu_chrome import launch_gpu_chrome


ROOT = Path(__file__).resolve().parents[1]
ORIGIN = "http://127.0.0.1:3002"


PROBE = r"""async () => {
  const P = await import('/src/effects/particles.js');
  const A = await import('/src/render/art_mode.js');
  const C = await import('/src/combat_system.js');
  const ER = await import('/src/pixel/enemy_render.js');
  const { loadPixelFont } = await import('/src/render/pixel_canvas.js');
  A._setArtModeForTest('pixel');
  await loadPixelFont();

  const c = document.createElement('canvas');
  c.width = 180;
  c.height = 130;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  const calls = { gradients: 0, composites: [] };
  const wrapGradient = (name) => {
    const original = ctx[name].bind(ctx);
    ctx[name] = (...args) => { calls.gradients++; return original(...args); };
  };
  wrapGradient('createRadialGradient');
  wrapGradient('createLinearGradient');
  const nativeFillRect = ctx.fillRect.bind(ctx);
  const nativeDrawImage = ctx.drawImage.bind(ctx);
  ctx.fillRect = (...args) => { calls.composites.push(ctx.globalCompositeOperation); return nativeFillRect(...args); };
  ctx.drawImage = (...args) => { calls.composites.push(ctx.globalCompositeOperation); return nativeDrawImage(...args); };

  const CX = 76;
  const CY = 54;
  const CTM = [0.72, 0.11, -0.08, 0.78, 20, 14];
  function project(x, y) {
    return {
      x: CTM[0] * x + CTM[2] * y + CTM[4],
      y: CTM[1] * x + CTM[3] * y + CTM[5],
    };
  }
  function reset() {
    ctx.restore = CanvasRenderingContext2D.prototype.restore.bind(ctx);
    ctx.save = CanvasRenderingContext2D.prototype.save.bind(ctx);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, c.width, c.height);
    ctx.setTransform(...CTM);
    ctx.imageSmoothingEnabled = false;
    ctx.globalCompositeOperation = 'multiply';
    ctx.globalAlpha = 0.91;
    calls.gradients = 0;
    calls.composites.length = 0;
  }
  function metrics() {
    const d = ctx.getImageData(0, 0, c.width, c.height).data;
    let pixels = 0, minX = c.width, minY = c.height, maxX = -1, maxY = -1;
    let alphaValues = new Set();
    for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) {
      const a = d[(y * c.width + x) * 4 + 3];
      if (!a) continue;
      pixels++;
      alphaValues.add(a);
      minX = Math.min(minX, x); minY = Math.min(minY, y);
      maxX = Math.max(maxX, x); maxY = Math.max(maxY, y);
    }
    return {
      pixels,
      bbox: maxX >= 0 ? [minX, minY, maxX, maxY] : null,
      alphaCount: alphaValues.size,
      gradients: calls.gradients,
      nonSourceOver: calls.composites.filter(v => v !== 'source-over').length,
      transform: (() => { const t = ctx.getTransform(); return [t.a, t.b, t.c, t.d, t.e, t.f]; })(),
      data: c.toDataURL('image/png'),
    };
  }
  function visibleNear(x, y, r) {
    const d = ctx.getImageData(Math.max(0, Math.round(x-r)), Math.max(0, Math.round(y-r)),
      Math.min(c.width, Math.round(2*r+1)), Math.min(c.height, Math.round(2*r+1))).data;
    for (let i = 3; i < d.length; i += 4) if (d[i]) return true;
    return false;
  }
  function source(kind, temp = 0) {
    const base = kind === 'boss'
      ? { baseArchetype: null, bossType: 'ignis', width: 96, height: 72 }
      : kind === 'elite'
        ? { baseArchetype: 'eliteGolem', bossType: null, width: 38, height: 34 }
        : { baseArchetype: 'residue', bossType: null, width: 26, height: 22 };
    return { ...base, isFrozen: temp <= -80, temp };
  }
  function setDeathStage(e, stage) {
    e.timer = [2, 11, 22][stage];
    e.life = [0.96, 0.62, 0.22][stage];
    if (e.tier === 'boss') {
      if (stage === 0) { e.expanding = true; e.expandR = 20; e.voidLife = 0; }
      if (stage === 1) { e.expanding = false; e.expandR = e.expandMax; e.voidLife = 0.62; e.voidRadius = 22; }
      if (stage === 2) { e.expanding = false; e.expandR = e.expandMax; e.voidLife = 0.18; e.voidRadius = 30; }
    }
    return e;
  }
  const makers = {
    death(effect) { return effect; },
    fire(stage) { const e = new P.FireWave(CX, CY); e.radius = [10, 44, 76][stage]; e.life = [1, .70, .28][stage]; return e; },
    ice(stage) { const e = new P.IceWave(CX, CY); e.radius = [8, 48, 84][stage]; e.life = [1, .72, .30][stage]; return e; },
    heal(stage) {
      const e = new P.HealWave(CX, CY, 70);
      e.radius = [8, 40, 72][stage]; e.life = [1, .72, .30][stage];
      e.glowRadius = [3, 18, 24][stage]; e.glowLife = e.life; e.innerRadius = e.radius * .6; e.innerLife = e.life;
      e.update(0);
      return e;
    },
    lightning(stage) {
      const e = new P.LightningBolt(CX-44, CY+24, CX+42, CY-27);
      e.progress = [.18, .64, 1][stage]; e.life = [1, 1, .46][stage]; return e;
    },
    echo(stage) {
      const enemy = { pos: {x: CX, y: CY}, width: 30, height: 24 };
      const e = new P.EchoRippleEffect(enemy);
      e.addRipple(CX-13, CY+8, true);
      e.ripples[0].age = [30, 260, 560][stage];
      e.ripples[0].life = e.ripples[0].maxLife - e.ripples[0].age;
      return e;
    },
    text(stage) {
      const e = new P.FloatingText(CX, CY, '128', '#efc75a', 13, null, { isDamageNumber: true });
      e.life = [1, .58, .24][stage];
      if (stage === 2) { e._quickExit = true; e._quickExitProgress = .4; }
      return e;
    },
    orb(stage) {
      const e = new P.EnergyOrb(CX, CY, 145, 22, '#8fcbff', {x: 1, y: -1}, null, {baseSize: 1.8, maxTrailLen: 4});
      e.timer = [2, 9, 15][stage];
      e.trail = [
        {x: CX-18, y: CY+9}, {x: CX-10, y: CY+5}, {x: CX-4, y: CY+2}, {x: CX, y: CY},
      ];
      return e;
    },
  };

  const rows = [];
  const classes = [
    ['death', 'DeathExplosion', () => setDeathStage(new P.DeathExplosion(CX, CY, 'normal', 'default', source('normal')), 1)],
    ['fire', 'FireWave', null],
    ['ice', 'IceWave', null],
    ['heal', 'HealWave', null],
    ['lightning', 'LightningBolt', null],
    ['echo', 'EchoRippleEffect', null],
    ['text', 'FloatingText', null],
    ['orb', 'EnergyOrb', null],
  ];

  for (const quality of ['high', 'medium', 'low']) {
    globalThis.game = { perfQualityLevel: quality };
    for (const [kind, name, custom] of classes) {
      for (const stage of [0, 1, 2]) {
        const effect = custom ? custom() : makers[kind](stage);
        if (kind === 'death') setDeathStage(effect, stage);
        reset();
        effect.draw(ctx);
        const m = metrics();
        const center = project(CX, CY);
        const stageVisible = visibleNear(center.x, center.y, 64);
        rows.push({quality, kind, name, stage, ...m, stageVisible,
          restoredComposite: ctx.globalCompositeOperation, restoredAlpha: ctx.globalAlpha});
      }
      const gone = kind === 'death'
        ? new P.DeathExplosion(CX, CY, 'normal', 'default', source('normal'))
        : makers[kind](1);
      if (kind === 'death') setDeathStage(gone, 1);
      if (kind === 'echo') gone.ripples.length = 0;
      if (kind === 'orb') gone.active = false;
      else gone.life = 0;
      reset();
      gone.draw(ctx);
      rows.push({quality, kind, name, stage:'gone', ...metrics(), stageVisible:false,
        restoredComposite: ctx.globalCompositeOperation, restoredAlpha: ctx.globalAlpha});
    }
  }

  globalThis.game = { perfQualityLevel: 'high' };
  const deathVariants = [];
  const deathCases = [
    ['normal', () => new P.DeathExplosion(CX, CY, 'normal', 'default', source('normal'))],
    ['elite', () => new P.DeathExplosion(CX, CY, 'elite', 'default', source('elite'))],
    ['boss', () => new P.DeathExplosion(CX, CY, 'boss', 'default', source('boss'))],
    ['frozen', () => new P.DeathExplosion(CX, CY, 'normal', 'default', source('normal', -100))],
    ['burning', () => new P.DeathExplosion(CX, CY, 'normal', 'default', source('normal', 120))],
    ['venom', () => new P.DeathExplosion(CX, CY, 'elite', 'venom', source('elite', 35))],
  ];
  for (const [variant, make] of deathCases) {
    for (const stage of [0, 1, 2]) {
      const e = make();
      if (e.variant === 'venom') {
        e._updateVenom([3, 11, 22][stage]);
      } else {
        setDeathStage(e, stage);
      }
      reset();
      e.draw(ctx);
      deathVariants.push({variant, stage, ...metrics()});
    }
  }

  reset();
  const cn = new P.FloatingText(CX, CY, '❄️碎冰', '#7dd3fc', 14);
  cn.draw(ctx);
  const chinese = metrics();
  reset();
  const cn2 = new P.FloatingText(CX + 3, CY + 2, '回响命中', '#b9fbe0', 14);
  cn2.draw(ctx);
  const chinesePlain = metrics();

  let callbackCount = 0;
  const orb = new P.EnergyOrb(20, 20, 20, 20, '#fbbf24', {x: 0, y: 0}, () => callbackCount++, {hoverTime: 1});
  orb.timer = 2;
  orb.pos = {x: 20, y: 20};
  orb.update(1);
  orb.update(1);

  const quick = new P.FloatingText(40, 40, '99', '#ffffff', 13, null, {isDamageNumber: true});
  quick.accelerateExit();
  const quickLife = quick.life;

  A._setArtModeForTest('bitmap');
  const legacy = new P.FireWave(CX, CY);
  legacy.radius = 42;
  reset();
  legacy.draw(ctx);
  const bitmap = metrics();
  A._setArtModeForTest('pixel');

  function fakeEnemy(type, temp = 0, cause = null) {
    return {
      type, temp, width: type === 'boss' ? 96 : type === 'elite' ? 38 : 26,
      height: type === 'boss' ? 72 : type === 'elite' ? 34 : 22,
      baseArchetype: type === 'normal' ? 'residue' : type === 'elite' ? 'eliteGolem' : null,
      bossType: type === 'boss' ? 'ignis' : null, isFrozen: temp <= -80,
      pos: {x:CX, y:CY, dist(other) { return 999; }}, active:true, maxHp:100, venomStacks:0,
    };
  }
  const runtime = Object.create(C.combat_system);
  Object.assign(runtime, {
    deathExplosions: [], fireWaves: [], iceWaves: [], enemies: [], perfQualityLevel: 'high',
    spawn_createParticle() { return null; }, spawn_createFloatingText() { return null; },
    combat_recordDamage() {}, triggerScreenShake() {},
  });
  const enemyNormal = fakeEnemy('normal', 0);
  const enemyElite = fakeEnemy('elite', -100);
  const enemyBoss = fakeEnemy('boss', 0);
  const enemyVenom = fakeEnemy('elite', 35);
  runtime._triggerDeathFX(enemyNormal, 'probe');
  runtime._triggerDeathFX(enemyElite, 'probe');
  runtime._triggerDeathFX(enemyBoss, 'probe');
  runtime._triggerVenomDeathFX(enemyVenom, CX, CY, 'elite');
  const snapshotKeys = Object.keys(runtime.deathExplosions[0].sourceSnapshot).sort();
  const snapBefore = JSON.stringify(runtime.deathExplosions[0].sourceSnapshot);
  enemyNormal.width = 999;
  const snapStable = snapBefore === JSON.stringify(runtime.deathExplosions[0].sourceSnapshot);
  const runtimeFrames = [];
  for (const de of runtime.deathExplosions) {
    setDeathStage(de, 1);
    reset();
    de.draw(ctx);
    runtimeFrames.push({tier:de.tier, variant:de.variant, ...metrics()});
  }
  const deathQualityMatrix = [];
  for (const quality of ['high', 'medium', 'low']) {
    globalThis.game = { perfQualityLevel: quality };
    for (const [tier, variant, temp] of [
      ['normal', 'default', 0], ['elite', 'default', 0],
      ['boss', 'default', 0], ['elite', 'venom', 35],
    ]) {
      const enemy = fakeEnemy(tier, temp);
      const capture = ER.captureEnemyDeathBody(enemy, 2);
      const snapshot = {
        ...source(tier, temp),
        captureCanvas: capture.canvas,
        bodyWidth: capture.worldWidth,
        bodyHeight: capture.worldHeight,
      };
      const effect = new P.DeathExplosion(CX, CY, tier, variant, snapshot);
      if (variant === 'venom') effect._updateVenom(5);
      else setDeathStage(effect, 1);
      reset();
      effect.draw(ctx);
      deathQualityMatrix.push({
        quality, tier, variant,
        pieces: effect._deathArt?.pieces?.length || 0,
        piecePixels: effect._deathArt?.piecePixels || [],
        holes: effect._deathArt?.holes?.length || 0,
        ...metrics(),
      });
    }
  }

  return {
    rows, deathVariants, deathQualityMatrix, chinese, chinesePlain, bitmap,
    settlement: {callbackCount, active:orb.active, timer:orb.timer},
    quickExit: {life:quickLife, renderScale:quick.getRenderScale()},
    runtime: {
      count: runtime.deathExplosions.length,
      variants: runtime.deathExplosions.map(e => `${e.tier}:${e.variant}`),
      snapshotKeys, snapStable, frames: runtimeFrames,
    },
  };
}"""


def decode(uri):
    return Image.open(io.BytesIO(base64.b64decode(uri.partition(",")[2]))).convert("RGBA")


def make_sheet(entries, cols, dest, font):
    tile_w, tile_h = 180, 155
    rows = (len(entries) + cols - 1) // cols
    sheet = Image.new("RGB", (cols * tile_w, rows * tile_h), "#11131a")
    draw = ImageDraw.Draw(sheet)
    for index, (label, uri) in enumerate(entries):
        x, y = (index % cols) * tile_w, (index // cols) * tile_h
        img = decode(uri)
        draw.rectangle((x, y, x + tile_w - 1, y + 25), fill="#252a35")
        draw.text((x + 5, y + 5), label, fill="#f0f3f5", font=font)
        sheet.paste(img, (x, y + 25), img)
    sheet.save(dest)


def serve_route(route):
    url = urlparse(route.request.url)
    if url.path == "/__workshop_lifecycle":
        route.fulfill(
            status=200,
            content_type="text/html",
            body="<!doctype html><meta charset='utf-8'><title>lifecycle probe</title>",
        )
        return
    rel = Path(unquote(url.path.lstrip("/")))
    target = (ROOT / rel).resolve()
    if ROOT not in target.parents or not target.is_file():
        route.fulfill(status=404, body="not found")
        return
    content_type = mimetypes.guess_type(target.name)[0] or "application/octet-stream"
    if target.suffix in {".js", ".mjs"}:
        content_type = "text/javascript"
    route.fulfill(status=200, content_type=content_type, body=target.read_bytes())


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--url", default=ORIGIN)
    parser.add_argument(
        "--output",
        type=Path,
        default=ROOT / "docs/design/workshop-emplacement/effects",
    )
    args = parser.parse_args()
    args.output.mkdir(parents=True, exist_ok=True)

    with sync_playwright() as pw:
        browser = launch_gpu_chrome(pw.chromium, channel="chrome", headless=True)
        context = browser.new_context(viewport={"width": 900, "height": 700})
        # No dev server is started by this bounded slice; the same-origin routes serve
        # only this checkout's checked-in source through Chromium's browser process.
        context.route(f"{args.url.rstrip('/')}/**", serve_route)
        page = context.new_page()
        page.goto(args.url.rstrip("/") + "/__workshop_lifecycle?art=pixel", wait_until="load", timeout=30000)
        result = page.evaluate(PROBE)
        browser.close()

    font = None
    windows_font = Path("C:/Windows/Fonts/segoeui.ttf")
    if windows_font.exists():
        from PIL import ImageFont
        font = ImageFont.truetype(str(windows_font), 13)

    entries = []
    by_key = {(r["quality"], r["kind"], r["stage"]): r for r in result["rows"]}
    names = [
        ("death", "Death"), ("fire", "Fire"), ("ice", "Ice"), ("heal", "Heal"),
        ("lightning", "Lightning"), ("echo", "Echo"), ("text", "Text"), ("orb", "Orb"),
    ]
    for quality in ("high", "medium", "low"):
        for stage, stage_name in enumerate(("early", "mid", "late")):
            for kind, name in names:
                entries.append((f"{quality} / {stage_name} / {name}", by_key[(quality, kind, stage)]["data"]))
    make_sheet(entries, 8, args.output / "lifecycle-contact-sheet.png", font)

    variant_entries = []
    for variant_index, (variant, _, _) in enumerate([
        ("normal", 0, 0), ("elite", 0, 0), ("boss", 0, 0),
        ("frozen", 0, 0), ("burning", 0, 0), ("venom", 0, 0),
    ]):
        for stage in (0, 1, 2):
            row = result["deathVariants"][variant_index * 3 + stage]
            variant_entries.append((f"{variant} / {'early mid late'.split()[stage]}", row["data"]))
    make_sheet(variant_entries, 6, args.output / "death-variants-contact-sheet.png", font)

    runtime_entries = [(f"runtime {r['tier']} / {r['variant']}", r["data"]) for r in result["runtime"]["frames"]]
    runtime_entries.extend([
        ("Chinese + mapped icon", result["chinese"]["data"]),
        ("Chinese label", result["chinesePlain"]["data"]),
    ])
    make_sheet(runtime_entries, 5, args.output / "death-runtime-and-text.png", font)

    for row in result["rows"] + result["deathVariants"] + result["deathQualityMatrix"] + result["runtime"]["frames"]:
        row.pop("data", None)
    for key in ("chinese", "chinesePlain", "bitmap"):
        result[key].pop("data", None)

    failures = []
    for row in result["rows"]:
        label = f"{row['quality']}/{row['kind']}/{row['stage']}"
        if row["stage"] == "gone":
            if row["pixels"] != 0:
                failures.append(f"{label}: disappearance frame drew {row['pixels']}px")
        elif row["pixels"] <= 0 or not row["stageVisible"]:
            failures.append(f"{label}: not visible")
        if row["gradients"] != 0:
            failures.append(f"{label}: pixel branch used {row['gradients']} gradients")
        if row["nonSourceOver"] != 0:
            failures.append(f"{label}: {row['nonSourceOver']} non-source-over operations")
        if row["restoredComposite"] != "multiply" or abs(row["restoredAlpha"] - 0.91) > 1e-6:
            failures.append(f"{label}: CTM/context state was not restored")
        if any(abs(a - b) > 1e-6 for a, b in zip(row["transform"], [0.72, 0.11, -0.08, 0.78, 20, 14])):
            failures.append(f"{label}: transform was not restored: {row['transform']}")
    for row in result["deathVariants"]:
        if row["pixels"] <= 0 or row["gradients"] != 0 or row["nonSourceOver"] != 0:
            failures.append(f"death {row['variant']}/{row['stage']} failed visibility or pixel rules")
    expected_parts = {
        ("normal", "default"): {"high": 2, "medium": 2, "low": 2},
        ("elite", "default"): {"high": 4, "medium": 4, "low": 4},
        ("boss", "default"): {"high": 8, "medium": 6, "low": 4},
    }
    for row in result["deathQualityMatrix"]:
        label = f"captured death {row['quality']}/{row['tier']}/{row['variant']}"
        if row["pixels"] <= 0 or row["gradients"] != 0 or row["nonSourceOver"] != 0:
            failures.append(f"{label}: visibility or pixel rules")
        if row["variant"] == "venom":
            expected_holes = {"high": 5, "medium": 4, "low": 3}[row["quality"]]
            if row["holes"] != expected_holes:
                failures.append(f"{label}: expected {expected_holes} shell holes, got {row['holes']}")
        else:
            expected = expected_parts[(row["tier"], row["variant"])][row["quality"]]
            if row["pieces"] != expected:
                failures.append(f"{label}: expected {expected} shell pieces, got {row['pieces']}")
            if row["tier"] == "normal":
                total = sum(row["piecePixels"])
                smallest = min(row["piecePixels"] or [0])
                if total <= 0 or smallest / total < 0.125:
                    failures.append(f"{label}: a normal shell piece is below 1/8 of the body")
    if result["settlement"] != {"callbackCount": 1, "active": False, "timer": 3}:
        failures.append(f"orb settlement: {result['settlement']}")
    if result["quickExit"]["life"] > 0.421:
        failures.append(f"quick exit: {result['quickExit']}")
    if result["bitmap"]["pixels"] <= 0 or result["bitmap"]["gradients"] <= 0:
        failures.append(f"bitmap legacy path unavailable: {result['bitmap']}")
    if result["chinese"]["pixels"] <= 0 or result["chinesePlain"]["pixels"] <= 0:
        failures.append("Chinese floating text invisible")
    expected_keys = [
        "baseArchetype", "bodyHeight", "bodyWidth", "bossType", "captureCanvas",
        "height", "isFrozen", "temp", "width",
    ]
    if result["runtime"]["snapshotKeys"] != expected_keys or not result["runtime"]["snapStable"]:
        failures.append(f"death source snapshot: {result['runtime']}")
    if result["runtime"]["count"] != 4:
        failures.append(f"runtime death count: {result['runtime']['count']}")

    summary = {
        "url": f"{args.url.rstrip('/')}/__workshop_lifecycle?art=pixel",
        "serverStarted": False,
        "transport": "Playwright same-origin route over checked-in workspace sources",
        "frames": len(result["rows"]),
        "failures": failures,
        "settlement": result["settlement"],
        "quickExit": result["quickExit"],
        "bitmapLegacy": result["bitmap"],
        "runtimeDeath": result["runtime"],
        "results": result,
    }
    (args.output / "lifecycle-effects.json").write_text(
        json.dumps(summary, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )
    if failures:
        raise AssertionError("\n".join(failures))
    print(json.dumps({
        "frames": len(result["rows"]),
        "contactSheet": str(args.output / "lifecycle-contact-sheet.png"),
        "runtimeDeaths": result["runtime"]["variants"],
        "settlement": result["settlement"],
    }, ensure_ascii=False))


if __name__ == "__main__":
    main()
