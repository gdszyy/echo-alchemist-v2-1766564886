"""Save both versions of the background using one frame of a running normal game."""
import base64
import io
import json
import subprocess
from pathlib import Path

from PIL import Image, ImageChops

REFERENCE = '01a124a3277d0f5ee74158d7b18ab8580c495391'


def capture_layers(page, directory, scene):
    source = subprocess.check_output(
        ['git', 'show', REFERENCE + ':src/pixel/world_render.js'],
        cwd=Path(__file__).resolve().parents[1],
    ).decode('utf8')
    sample = page.evaluate("""async ({source, scene}) => {
        const root = new URL('src/pixel/', location.href).href;
        const reference = source.replaceAll("from './", "from '" + root);
        const before = await import('data:text/javascript;charset=utf-8,' + encodeURIComponent(reference));
        const after = await import(root + 'world_render.js');
        const game = window.game;
        if (game.phase !== scene) throw Error('Scene advanced before sampling: ' + game.phase);
        const images = [before, after].map(renderer => {
            const c = document.createElement('canvas');
            c.width = game.canvas.width;
            c.height = game.canvas.height;
            renderer.pxDrawBackground(game, c.getContext('2d'));
            return c.toDataURL().split(',')[1];
        });
        return { images, round: game.round, scene, canvas: [game.canvas.width, game.canvas.height],
            fallingMarbles: game.dropBalls?.length, enemies: game.enemies?.length,
            launcherY: game.height - 70, defeatLineY: game.defeatLineY };
    }""", {'source': source, 'scene': scene})
    left, right = [Image.open(io.BytesIO(base64.b64decode(img))).convert('RGB')
                   for img in sample.pop('images')]
    delta = ImageChops.difference(left, right)
    pixel_count = sum(pixel != (0, 0, 0) for pixel in delta.getdata())
    assert pixel_count > 0, 'new renderer produced the reference background'
    width, height = left.size
    pair = Image.new('RGB', (width * 2, height))
    pair.paste(left)
    pair.paste(right, (width, 0))
    pair.save(directory / f'same-frame-{scene}.png')
    sample['changedPixels'] = pixel_count
    sample['layout'] = 'left: reference; right: revised; background layer only'
    (directory / f'same-frame-{scene}.json').write_text(
        json.dumps(sample, ensure_ascii=False, indent=2), encoding='utf8')
