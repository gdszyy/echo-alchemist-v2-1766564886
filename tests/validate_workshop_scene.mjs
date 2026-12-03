import assert from 'node:assert/strict';
import { Raster } from '../src/pixel/raster.js';
import { paintWorkshopRoom, WORKSHOP_SCENES } from '../src/pixel/workshop_scene.js';

function validateDie(scene) {
    assert.equal(scene.rows.length, 13, scene.id);
    for (const row of scene.rows) {
        assert.equal(row.length, 11, scene.id);
        assert.match(row, /^[.tbBTnNdgGl]+$/, scene.id);
    }
}

// Art-only fixture uses the same raster and room painters as the game. No game singleton or DOM.
function renderDie(phase, width, height) {
    const raster = new Raster(width, height);
    raster.rect(0, 0, width, height, '#101820');
    paintWorkshopRoom(raster, phase, height / 2);
    return raster;
}

for (const [phase, scene] of Object.entries(WORKSHOP_SCENES)) {
    validateDie(scene);
    for (const [width, height] of [[195, 422], [240, 427]]) {
        const raster = renderDie(phase, width, height);
        const substrate = raster.px[0];
        const x = Math.max(9, Math.round(width * 0.102));
        const y = Math.round(height * 0.39);
        const at = (xx, yy) => raster.px[yy * width + xx];
        assert.notEqual(at(x, y), substrate, 'lamp body was lost');
        assert.notEqual(at(x + 8, y + 1), substrate, 'local illumination was lost');
        assert.equal(at(width >> 1, y + 1), substrate, 'side illumination covered the centre');
        assert.deepEqual(raster.px, renderDie(phase, width, height).px, 'render depends on time');
    }
}

const invalid = { ...WORKSHOP_SCENES.combat, rows: [...WORKSHOP_SCENES.combat.rows] };
invalid.rows[0] = invalid.rows[0].replace('t', '?');
assert.throws(() => validateDie(invalid), /workshop.furnace/);
assert.notDeepEqual(renderDie('combat', 240, 427).px, renderDie('gathering', 240, 427).px);
console.log('PASS: two native dies, two layouts, centre exclusion, light bands, stable pixels and rejected unknown ink.');
