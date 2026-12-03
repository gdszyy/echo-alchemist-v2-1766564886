import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const source = readFileSync(new URL('chrome_gpu_probe.js', import.meta.url), 'utf8');
const hardware = 'ANGLE (NVIDIA, NVIDIA GeForce RTX 4070 Direct3D11, D3D11)';
const software = 'ANGLE (Google, Vulkan (SwiftShader Device), Vulkan)';
const enabled = { '2d_canvas': 'enabled', gpu_compositing: 'enabled', rasterization: 'enabled', webgl: 'enabled' };

function inspect(pageRenderer, browserRenderer, overrides = {}) {
    const document = { createElement: () => ({ getContext: () => pageRenderer && ({
        getParameter: () => pageRenderer,
        getExtension: key => key === 'WEBGL_debug_renderer_info' ? { UNMASKED_RENDERER_WEBGL: 1 } : null,
    }) }) };
    return runInNewContext(source, { document })({
        auxAttributes: { glRenderer: browserRenderer },
        featureStatus: { ...enabled, ...overrides },
    });
}

assert.equal(inspect(hardware, hardware).renderer, hardware);
for (const [page, browser] of [[software, hardware], [hardware, software],
    ['Microsoft Basic Render Driver', hardware], ['llvmpipe', hardware], [null, hardware], [hardware, '']]) {
    assert.throws(() => inspect(page, browser), /Hardware GPU required/);
}
for (const key of Object.keys(enabled)) {
    assert.throws(() => inspect(hardware, hardware, { [key]: 'disabled_software' }), /Hardware GPU required/);
}
console.log('Chrome GPU checks passed (hardware, unavailable context, software renderers and feature statuses).');
