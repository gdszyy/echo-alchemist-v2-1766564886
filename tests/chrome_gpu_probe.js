// Evaluated in a blank page by the Python and Node headless test launchers.
(gpu => {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl', { failIfMajorPerformanceCaveat: true });
    const extension = gl?.getExtension('WEBGL_debug_renderer_info');
    const renderer = extension && gl.getParameter(extension.UNMASKED_RENDERER_WEBGL);
    const status = gpu.featureStatus || {};
    const result = {
        renderer,
        browserRenderer: gpu.auxAttributes?.glRenderer || '',
        canvas2d: status['2d_canvas'],
        compositing: status.gpu_compositing,
        rasterization: status.rasterization,
        webgl: status.webgl,
    };
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
    const software = /swiftshader|llvmpipe|lavapipe|softpipe|software|basic render|\bwarp\b|gdi generic|angle \(null/i;
    if (!renderer || !result.browserRenderer || software.test(renderer + ' ' + result.browserRenderer) ||
        ![result.canvas2d, result.compositing, result.rasterization, result.webgl]
            .every(value => /^enabled(?:_|$)/.test(value) && !software.test(value))) {
        throw new Error('Hardware GPU required for Chrome tests. ' + JSON.stringify(result));
    }
    return result;
})
