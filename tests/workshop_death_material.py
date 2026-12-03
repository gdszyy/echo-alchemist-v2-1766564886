"""Capture real mobile-game deaths before/after the actual kill entry.

The evidence uses the running full game page, real Enemy instances, and the normal
projectile / venom-DoT kill paths. Synthetic lifecycle probes remain separate.
"""
import argparse
import base64
import io
import json
import math
import os
from pathlib import Path
from urllib.parse import unquote, urlparse

from PIL import Image, ImageDraw, ImageFont
from playwright.sync_api import sync_playwright
from gpu_chrome import launch_gpu_chrome


ROOT = Path(__file__).resolve().parents[1]
DEFAULT_URL = "http://127.0.0.1:3002"
FRAMES = (-1, 1, 5, 10, 17, 30)


PROBE = r"""async ({caseId, quality}) => {
  const g = window.game;
  const tg = g.trainingGround;
  const art = await import('/src/render/art_mode.js');
  art._setArtModeForTest('pixel');
  g.perfQualityLevel = quality;
  g.showDamageNumbers = false;
  if (g.phase !== 'training') tg.enter();
  await new Promise(resolve => requestAnimationFrame(resolve));

  const canvas = document.querySelector('#gameCanvas');
  const scale = canvas.width / g.width;
  const frame = () => new Promise(resolve => requestAnimationFrame(resolve));
  const frames = async n => { for (let i = 0; i < n; i++) await frame(); };
  const clone = value => JSON.parse(JSON.stringify(value));

  function config() {
    return {
      damage: 32, bounce: 0, pierce: 0, scatter: 0, multicast: 0,
      pyro: 0, cryo: 0, lightning: 0, wind: 0, venom: 0,
      isLaser: false, isMatryoshka: false, type: 'normal',
    };
  }

  function clearRuntime() {
    if (!g.deathExplosions) g.deathExplosions = [];
    g.deathExplosions.length = 0;
    if (g.particles) g.particles.length = 0;
    if (g.floatingTexts) g.floatingTexts.length = 0;
    if (g.fireWaves) g.fireWaves.length = 0;
    if (g.iceWaves) g.iceWaves.length = 0;
  }

  function prepareEnemy() {
    clearRuntime();
    let scenario;
    let choose;
    if (caseId === 'normal') {
      scenario = 'enemy_shield';
      choose = enemy => enemy.type === 'normal';
    } else if (caseId === 'elite') {
      scenario = 'enemy_radiant_aegis';
      choose = enemy => enemy.type === 'elite';
    } else if (caseId === 'boss') {
      scenario = 'boss_ignis';
      choose = enemy => enemy.type === 'boss';
    } else {
      scenario = 'enemy_radiant_aegis';
      choose = enemy => enemy.type === 'elite';
    }
    tg.loadScenario(scenario);
    const enemy = (g.enemies || []).find(choose);
    if (!enemy) throw new Error('No real enemy for ' + caseId);
    g.enemies = [enemy];
    enemy.active = true;
    enemy.hasActedThisTurn = false;
    enemy.hp = 1;
    enemy.maxHp = 1;
    enemy.displayHp = 1;
    enemy.alpha = 1;
    enemy.pos.x = g.width / 2;
    enemy.pos.y = Math.max(125, g.combatGridTopY + g.enemyHeight * 1.35);
    enemy.dropTargetY = enemy.pos.y;
    enemy.entranceTimer = 0;
    enemy._pendingEntrance = false;
    enemy.shieldCharges = 0;
    enemy.wardBarrier = 0;
    enemy.energyArmorShield = 0;
    enemy.radiantAegis = 0;
    enemy.radiantAegisBroken = true;
    enemy.livingArmorHp = 0;
    enemy.livingArmorBroken = true;
    if (caseId === 'normal') {
      // Native 38 art-pixel cell: the acceptance uses the real body capture at this size.
      enemy.width = 38;
      enemy.height = 38;
      enemy.baseArchetype = 'residue';
      enemy.affixes = [];
    }
    return enemy;
  }

  function kill(enemy) {
    if (caseId === 'venom') {
      enemy.venomStacks = 20;
      enemy.temp = 0;
      enemy.hasActedThisTurn = false;
      g.phase_enemy_processTurn(enemy);
      return;
    }
    const projectile = {
      config: config(),
      pos: {x: enemy.pos.x, y: enemy.pos.y},
      isCopy: false,
      chainHistory: [],
      bouncesLeft: 0,
      piercesLeft: 0,
      shotId: 'workshop-death-material',
    };
    g.combat_damageEnemy(enemy, projectile, 32);
  }

  const sourcePalette = effect => {
    const source = effect?.sourceSnapshot?.captureCanvas;
    if (!source) return new Set();
    const c = document.createElement('canvas');
    c.width = source.width;
    c.height = source.height;
    const ctx = c.getContext('2d', {willReadFrequently: true});
    ctx.drawImage(source, 0, 0);
    const data = ctx.getImageData(0, 0, source.width, source.height).data;
    const counts = new Map();
    for (let i = 0; i < data.length; i += 4) {
      if (data[i + 3] < 96) continue;
      const key = (data[i] << 16) | (data[i + 1] << 8) | data[i + 2];
      counts.set(key, (counts.get(key) || 0) + 1);
    }
    return new Set([...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 32).map(([key]) => key));
  };

  function sourceMetrics(effect) {
    const source = effect?.sourceSnapshot?.captureCanvas;
    if (!source) return null;
    const c = document.createElement('canvas');
    c.width = source.width;
    c.height = source.height;
    const ctx = c.getContext('2d', {willReadFrequently: true});
    ctx.drawImage(source, 0, 0);
    const data = ctx.getImageData(0, 0, source.width, source.height).data;
    let minX = source.width, minY = source.height, maxX = -1, maxY = -1, pixels = 0;
    for (let y = 0; y < source.height; y++) for (let x = 0; x < source.width; x++) {
      if (!data[(y * source.width + x) * 4 + 3]) continue;
      pixels++;
      minX = Math.min(minX, x); minY = Math.min(minY, y);
      maxX = Math.max(maxX, x); maxY = Math.max(maxY, y);
    }
    const targetW = Math.max(4, Math.round((Number(effect.sourceSnapshot.bodyWidth) || source.width / scale) * scale));
    const targetH = Math.max(4, Math.round((Number(effect.sourceSnapshot.bodyHeight) || source.height / scale) * scale));
    const centerX = Math.round(effect.x * scale);
    const centerY = Math.round(effect.y * scale);
    const targetX = Math.round(centerX - targetW / 2);
    const targetY = Math.round(centerY - targetH / 2);
    const mapped = maxX >= 0 ? [
      targetX + minX / source.width * targetW,
      targetY + minY / source.height * targetH,
      targetX + maxX / source.width * targetW,
      targetY + maxY / source.height * targetH,
    ] : null;
    return {
      canvas: [source.width, source.height],
      pixels,
      bbox: maxX >= 0 ? [minX, minY, maxX, maxY] : null,
      center: maxX >= 0 ? [(minX + maxX) / 2, (minY + maxY) / 2] : null,
      mappedBbox: mapped,
      mappedCenter: mapped ? [(mapped[0] + mapped[2]) / 2, (mapped[1] + mapped[3]) / 2] : null,
      target: [targetX, targetY, targetW, targetH],
    };
  }

  function effectMetrics(effect) {
    const layer = document.createElement('canvas');
    layer.width = canvas.width;
    layer.height = canvas.height;
    const ctx = layer.getContext('2d', {willReadFrequently: true});
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    effect.draw(ctx);
    const data = ctx.getImageData(0, 0, layer.width, layer.height).data;
    const palette = sourcePalette(effect);
    let pixels = 0, alphaSum = 0, maxAlpha = 0;
    let materialPixels = 0, edgePixels = 0;
    let minX = layer.width, minY = layer.height, maxX = -1, maxY = -1;
    for (let y = 0; y < layer.height; y++) for (let x = 0; x < layer.width; x++) {
      const i = (y * layer.width + x) * 4;
      const a = data[i + 3];
      if (!a) continue;
      pixels++;
      alphaSum += a;
      maxAlpha = Math.max(maxAlpha, a);
      minX = Math.min(minX, x); minY = Math.min(minY, y);
      maxX = Math.max(maxX, x); maxY = Math.max(maxY, y);
      const key = (data[i] << 16) | (data[i + 1] << 8) | data[i + 2];
      if (palette.has(key)) materialPixels++;
      if (key === 0x857b7c || key === 0xaa9f9b || key === 0xd29c2a || key === 0x8fcbff) edgePixels++;
    }
    return {
      pixels,
      meanAlpha: pixels ? alphaSum / pixels / 255 : 0,
      maxAlpha: maxAlpha / 255,
      bbox: maxX >= 0 ? [minX, minY, maxX, maxY] : null,
      center: maxX >= 0 ? [(minX + maxX) / 2, (minY + maxY) / 2] : null,
      materialPixels,
      materialRatio: pixels ? materialPixels / pixels : 0,
      materialEdgePixels: edgePixels,
      source: sourceMetrics(effect),
      layer: layer.toDataURL('image/png'),
    };
  }

  function screenshot(enemy, effect) {
    const cx = enemy.pos.x * scale;
    const cy = enemy.pos.y * scale;
    const radius = Math.max(54, enemy.width * scale * 0.9, enemy.height * scale * 0.9);
    return {
      full: canvas.toDataURL('image/png'),
      focus: [cx, cy, radius],
      effect: effect ? effectMetrics(effect) : null,
    };
  }

  const enemy = prepareEnemy();
  await frames(3);
  const captured = [];
  let effect = null;
  captured.push({frame: -1, ...screenshot(enemy, null)});

  kill(enemy);
  effect = (g.deathExplosions || []).at(-1) || null;
  if (!effect) throw new Error('Kill entry did not emit DeathExplosion for ' + caseId);
  const identity = {
    tier: effect.tier,
    variant: effect.variant,
    effectPosition: [effect.x, effect.y, Math.round(effect.x * scale), Math.round(effect.y * scale)],
    snapshot: {
      width: effect.sourceSnapshot?.width,
      height: effect.sourceSnapshot?.height,
      bodyWidth: effect.sourceSnapshot?.bodyWidth,
      bodyHeight: effect.sourceSnapshot?.bodyHeight,
      hasCapture: !!effect.sourceSnapshot?.captureCanvas,
      captureKeys: effect.sourceSnapshot?.captureCanvas ? [
        effect.sourceSnapshot.captureCanvas.width,
        effect.sourceSnapshot.captureCanvas.height,
      ] : null,
    },
  };
  let elapsed = 0;
  for (const target of [1, 5, 10, 17, 30]) {
    await frames(target - elapsed);
    elapsed = target;
    captured.push({frame: target, ...screenshot(enemy, effect)});
  }
  return {
    caseId,
    quality,
    phase: g.phase,
    canvas: [canvas.width, canvas.height],
    game: [g.width, g.height],
    scale,
    identity,
    frames: captured,
  };
}"""


def evidence_path(path):
    # Keep reports usable from both the repository and an external review directory.
    try:
        return Path(os.path.relpath(path, ROOT)).as_posix()
    except ValueError:  # Paths on different Windows drives have no relative form.
        return path.resolve().as_posix()


def decode(uri):
    return Image.open(io.BytesIO(base64.b64decode(uri.partition(",")[2]))).convert("RGBA")


def serve_route(route):
    url = urlparse(route.request.url)
    if url.path == "/__death_material":
        route.fulfill(
            status=200,
            content_type="text/html",
            body="<!doctype html><meta charset='utf-8'><title>death material</title>",
        )
        return
    rel = Path(unquote(url.path.lstrip("/")))
    target = (ROOT / rel).resolve()
    if ROOT not in target.parents or not target.is_file():
        route.fulfill(status=404, body="not found")
        return
    suffix = target.suffix.lower()
    content_type = {
        ".html": "text/html",
        ".js": "text/javascript",
        ".mjs": "text/javascript",
        ".css": "text/css",
        ".json": "application/json",
        ".png": "image/png",
        ".svg": "image/svg+xml",
    }.get(suffix, "application/octet-stream")
    route.fulfill(status=200, content_type=content_type, body=target.read_bytes())


def fit_tile(image, size, resample):
    width, height = image.size
    scale = min(size[0] / width, size[1] / height)
    resized = image.resize((max(1, round(width * scale)), max(1, round(height * scale))), resample)
    tile = Image.new("RGBA", size, (16, 19, 26, 255))
    tile.alpha_composite(resized.convert("RGBA"), ((size[0] - resized.width) // 2, (size[1] - resized.height) // 2))
    return tile.convert("RGB")


def labeled_sheet(rows, columns, tile_size, dest, title, resample=Image.Resampling.LANCZOS):
    width, height = tile_size
    sheet = Image.new("RGB", (width * columns + 110, height * len(rows) + 38), "#10131a")
    draw = ImageDraw.Draw(sheet)
    font_path = Path("C:/Windows/Fonts/segoeui.ttf")
    font = ImageFont.truetype(str(font_path), 15) if font_path.exists() else None
    draw.text((8, 9), title, fill="#f1eee8", font=font)
    for column, label in enumerate(FRAMES):
        draw.text((110 + column * width + 5, 9), f"{label:+d}", fill="#d7d0c4", font=font)
    for row_index, (case, frames) in enumerate(rows):
        y = 38 + row_index * height
        draw.text((8, y + height // 2 - 8), case, fill="#e9dfd4", font=font)
        for column, item in enumerate(frames):
            image = fit_tile(item["image"], tile_size, resample)
            sheet.paste(image, (110 + column * width, y))
    sheet.save(dest)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--url", default=DEFAULT_URL)
    parser.add_argument("--quality", choices=("high", "medium", "low"), default="high")
    parser.add_argument("--output", type=Path, default=ROOT / "docs/design/workshop-emplacement/effects")
    args = parser.parse_args()
    args.output = args.output.resolve()
    args.output.mkdir(parents=True, exist_ok=True)
    frame_dir = args.output / "death-real"
    frame_dir.mkdir(parents=True, exist_ok=True)

    cases = ("normal", "elite", "boss", "venom")
    results = []
    with sync_playwright() as pw:
        browser = launch_gpu_chrome(pw.chromium, channel="chrome", headless=True)
        context_args = {
            "viewport": {"width": 430, "height": 765},
            "device_scale_factor": 2,
            "service_workers": "block",
        }
        for case_id in cases:
            context = browser.new_context(**context_args)
            page = context.new_page()
            used_route_fallback = False
            try:
                page.goto(f"{args.url}/?art=pixel&nosw", wait_until="domcontentloaded", timeout=30000)
            except Exception:
                used_route_fallback = True
                context.route(f"{args.url.rstrip('/')}/**", serve_route)
                page.goto(f"{args.url.rstrip('/')}/?art=pixel&nosw", wait_until="domcontentloaded", timeout=30000)
            page.wait_for_function(
                "window.game && game.trainingGround && game.enemyWidth > 0 && game.enemyHeight > 0",
                timeout=60000,
            )
            result = page.evaluate(PROBE, {"caseId": case_id, "quality": args.quality})
            result["routeFallback"] = used_route_fallback
            results.append(result)
            context.close()
        browser.close()

    rows_battle = []
    rows_zoom = []
    rows_material = []
    failures = []
    for result in results:
        case_id = result["caseId"]
        identity = result["identity"]
        if identity["variant"] != ("venom" if case_id == "venom" else "default"):
            failures.append(f"{case_id}: wrong variant {identity}")
        if not identity["snapshot"]["hasCapture"]:
            failures.append(f"{case_id}: real body capture missing")
        battle_frames = []
        zoom_frames = []
        material_frames = []
        first_effect = next(frame for frame in result["frames"] if frame["frame"] == 1)["effect"]
        source = first_effect["source"]
        if not source or not source["bbox"]:
            failures.append(f"{case_id}: source body had no opaque bbox")
            continue
        # Source capture and destination sprites are the same raster size for these bodies,
        # so one destination raster pixel is one captured-body art pixel.
        source_center_device = source["mappedCenter"]
        effect_center_device = first_effect["center"]
        art_px = 1
        center_delta = [
            abs(source_center_device[0] - effect_center_device[0]) / art_px,
            abs(source_center_device[1] - effect_center_device[1]) / art_px,
        ]
        ratio_delta = [
            abs((source["mappedBbox"][2] - source["mappedBbox"][0]) - (first_effect["bbox"][2] - first_effect["bbox"][0])) / art_px,
            abs((source["mappedBbox"][3] - source["mappedBbox"][1]) - (first_effect["bbox"][3] - first_effect["bbox"][1])) / art_px,
        ]
        if max(center_delta) > 1.0:
            failures.append(f"{case_id}: first-frame center drift {center_delta}")
        if max(ratio_delta) > 1.0:
            failures.append(f"{case_id}: first-frame proportion drift {ratio_delta}")
        first_material = first_effect["materialRatio"]
        if first_material < 0.70:
            failures.append(f"{case_id}: first-frame original material {first_material:.3f}")
        fracture_peak = next(frame for frame in result["frames"] if frame["frame"] == 5)["effect"]
        retained = fracture_peak["pixels"] / max(1, source["pixels"])
        if retained < 0.45:
            failures.append(f"{case_id}: fracture peak retained {retained:.3f}")

        cx, cy, radius = result["frames"][0]["focus"]
        left = max(0, int(cx - radius))
        top = max(0, int(cy - radius))
        right = min(result["canvas"][0], int(cx + radius))
        bottom = min(result["canvas"][1], int(cy + radius))
        for frame in result["frames"]:
            label = f"{frame['frame']:+d}".replace("+", "plus")
            full = decode(frame.pop("full")).convert("RGB")
            full_path = frame_dir / f"{case_id}-{label}-battle.png"
            full.save(full_path)
            frame["battlePath"] = evidence_path(full_path)
            battle_frames.append({"image": full, "frame": frame["frame"]})
            actual_zoom = full.crop((left, top, right, bottom))
            if case_id == "boss" and frame["frame"] >= 1:
                # Check the player's composited battlefield. The independent material layer
                # can be correct even while legacy orange mist completely hides Ignis.
                sample = actual_zoom.convert("RGB").resize((128, 128), Image.Resampling.NEAREST)
                samples = sample.get_flattened_data() if hasattr(sample, "get_flattened_data") else sample.getdata()
                opaque_glow = sum(
                    r >= 160 and 55 <= g <= 175 and r >= 1.4 * g and b <= 105 and g >= b + 25
                    for r, g, b in samples
                ) / (sample.width * sample.height)
                frame["battlefieldOrangeCoverage"] = round(opaque_glow, 4)
                if opaque_glow > 0.22:
                    failures.append(f"Ignis frame {frame['frame']}: opaque glow covers {opaque_glow:.1%} of the battlefield crop")
            zoom_path = frame_dir / f"{case_id}-{label}-zoom.png"
            nearest_zoom = actual_zoom.resize((actual_zoom.width * 4, actual_zoom.height * 4), Image.Resampling.NEAREST)
            nearest_zoom.save(zoom_path)
            frame["zoomPath"] = evidence_path(zoom_path)
            zoom_frames.append({"image": actual_zoom, "frame": frame["frame"]})
            if frame["effect"]:
                effect_payload = frame["effect"]
                bbox = effect_payload["bbox"]
                layer = decode(effect_payload.pop("layer"))
                layer_path = frame_dir / f"{case_id}-{label}-effect-alpha.png"
                layer.save(layer_path)
                frame["effectPath"] = evidence_path(layer_path)
                if bbox:
                    pad = 6
                    bx0 = max(0, bbox[0] - pad)
                    by0 = max(0, bbox[1] - pad)
                    bx1 = min(layer.width, bbox[2] + pad + 1)
                    by1 = min(layer.height, bbox[3] + pad + 1)
                    alpha_crop = layer.crop((bx0, by0, bx1, by1))
                    effect_zoom = Image.new("RGBA", alpha_crop.size, (16, 19, 26, 255))
                    effect_zoom.alpha_composite(alpha_crop)
                    effect_zoom_path = frame_dir / f"{case_id}-{label}-material.png"
                    effect_zoom.convert("RGB").save(effect_zoom_path)
                    frame["materialPath"] = evidence_path(effect_zoom_path)
                    material_frames.append({"image": effect_zoom, "frame": frame["frame"]})
            else:
                material_frames.append({"image": actual_zoom, "frame": frame["frame"]})
        result["readings"] = {
            "source": source,
            "firstFrameCenterDeltaArtPx": center_delta,
            "firstFrameProportionDeltaArtPx": ratio_delta,
            "firstFrameMaterialRatio": first_material,
            "fracturePeakRetention": retained,
            "frames": [
                {
                    key: value for key, value in frame["effect"].items()
                    if key not in ("layer", "source")
                } | {"frame": frame["frame"]}
                for frame in result["frames"] if frame["effect"]
            ],
        }
        rows_battle.append((case_id, battle_frames))
        rows_zoom.append((case_id, zoom_frames))
        rows_material.append((case_id, material_frames))

    if not failures:
        labeled_sheet(
            rows_battle,
            len(FRAMES),
            (215, 383),
            args.output / "death-real-battlefield-contact-sheet.png",
            "Real mobile battle / -1 before kill, then +1 +5 +10 +17 frames",
        )
        labeled_sheet(
            rows_zoom,
            len(FRAMES),
            (260, 260),
            args.output / "death-real-battle-zoom-contact-sheet.png",
            "Nearest-neighbour battlefield zoom / same real kill frames",
            Image.Resampling.NEAREST,
        )
        labeled_sheet(
            rows_material,
            len(FRAMES),
            (260, 260),
            args.output / "death-real-material-zoom-contact-sheet.png",
            "Actual effect alpha / original-body material and fracture",
            Image.Resampling.NEAREST,
        )

    summary = {
        "url": args.url,
        "quality": args.quality,
        "cases": results,
        "failures": failures,
        "checks": {
            "actualFullGamePage": True,
            "actualEnemyInstances": True,
            "actualKillEntries": {
                "normal": "combat_damageEnemy",
                "elite": "combat_damageEnemy",
                "boss": "combat_damageEnemy",
                "venom": "phase_enemy_processTurn -> venom DoT killed",
            },
            "frames": list(FRAMES),
        },
    }
    (args.output / "death-real-material.json").write_text(
        json.dumps(summary, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )
    if failures:
        raise AssertionError("\n".join(failures))
    print(json.dumps({
        "cases": [r["caseId"] for r in results],
        "battlefield": evidence_path(args.output / "death-real-battlefield-contact-sheet.png"),
        "zoom": evidence_path(args.output / "death-real-material-zoom-contact-sheet.png"),
        "readings": evidence_path(args.output / "death-real-material.json"),
    }, ensure_ascii=False))


if __name__ == "__main__":
    main()
