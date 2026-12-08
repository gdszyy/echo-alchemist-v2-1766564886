/**
 * src/ui/npc_portrait_renderer.js — [Ver 16.0] 6 位核心角色 + 零号残响像素肖像生成器
 *
 * 纯程序化像素矩阵绘制，零外部图片依赖，离线/无头环境下返回确定性 SVG Data URI。
 */

const PORTRAIT_CACHE = new Map();

const NPC_PALETTES = Object.freeze({
    lira: {
        bg: '#0b1622',
        frame: '#38bdf8',
        skin: '#bae6fd',
        hair: '#0ea5e9',
        cloak: '#1e293b',
        accent: '#fde047',
        eye: '#e0f2fe',
        motif: 'tuning_fork',
    },
    vesper: {
        bg: '#160d24',
        frame: '#c084fc',
        skin: '#e2d4c8',
        hair: '#3b2454',
        cloak: '#2e1647',
        accent: '#a855f7',
        eye: '#f0abfc',
        motif: 'lantern',
    },
    caspar: {
        bg: '#1f120b',
        frame: '#fb923c',
        skin: '#d9b59a',
        hair: '#9ca3af',
        cloak: '#432818',
        accent: '#f97316',
        eye: '#fef08a',
        motif: 'eyepatch',
    },
    vera: {
        bg: '#0c1821',
        frame: '#67e8f9',
        skin: '#eddcc9',
        hair: '#64748b',
        cloak: '#1e3a4c',
        accent: '#fbbf24',
        eye: '#a5f3fc',
        motif: 'monocle',
    },
    marta: {
        bg: '#0c1b13',
        frame: '#4ade80',
        skin: '#e8dcd0',
        hair: '#78716c',
        cloak: '#374151',
        accent: '#22c55e',
        eye: '#bbf7d0',
        motif: 'vial',
    },
    custos: {
        bg: '#1a1409',
        frame: '#f59e0b',
        skin: '#d6cfc7',
        hair: '#cbd5e1',
        cloak: '#111827',
        accent: '#fbbf24',
        eye: '#fde68a',
        motif: 'relay',
    },
    arche: {
        bg: '#11081c',
        frame: '#e879f9',
        skin: '#f8fafc',
        hair: '#c084fc',
        cloak: '#1e1b4b',
        accent: '#fef3c7',
        eye: '#f472b6',
        motif: 'crown',
    },
});

function buildSvgDataUri(npcId, size = 48) {
    const p = NPC_PALETTES[npcId] || NPC_PALETTES.lira;
    const motifSvg = (() => {
        switch (p.motif) {
            case 'tuning_fork':
                return `<rect x="6" y="4" width="1" height="5" fill="${p.accent}"/><rect x="9" y="4" width="1" height="5" fill="${p.accent}"/><rect x="6" y="8" width="4" height="1" fill="${p.accent}"/><rect x="7" y="9" width="2" height="3" fill="${p.frame}"/>`;
            case 'lantern':
                return `<rect x="12" y="9" width="2" height="3" fill="${p.accent}"/><rect x="12" y="10" width="2" height="1" fill="#fef08a"/>`;
            case 'eyepatch':
                return `<rect x="5" y="6" width="2" height="2" fill="#111827"/><rect x="4" y="6" width="8" height="1" fill="#111827"/>`;
            case 'monocle':
                return `<rect x="9" y="5" width="3" height="3" fill="none" stroke="${p.accent}" stroke-width="0.8"/>`;
            case 'vial':
                return `<rect x="12" y="9" width="2" height="3" fill="${p.accent}"/><rect x="12" y="8" width="2" height="1" fill="#e2e8f0"/>`;
            case 'relay':
                return `<rect x="7" y="12" width="2" height="2" fill="${p.accent}"/><rect x="5" y="3" width="6" height="1" fill="${p.accent}"/>`;
            default:
                return `<rect x="5" y="2" width="6" height="1" fill="${p.accent}"/><rect x="7" y="1" width="2" height="1" fill="${p.frame}"/>`;
        }
    })();

    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 16 16" shape-rendering="crispEdges">`
        + `<rect width="16" height="16" fill="${p.bg}"/>`
        + `<rect x="0.5" y="0.5" width="15" height="15" fill="none" stroke="${p.frame}" stroke-width="1"/>`
        + `<rect x="3" y="11" width="10" height="4" fill="${p.cloak}"/>`
        + `<rect x="5" y="3" width="6" height="8" fill="${p.hair}"/>`
        + `<rect x="5" y="5" width="6" height="5" fill="${p.skin}"/>`
        + `<rect x="6" y="6" width="1" height="1" fill="${p.eye}"/>`
        + `<rect x="9" y="6" width="1" height="1" fill="${p.eye}"/>`
        + `<rect x="4" y="3" width="8" height="2" fill="${p.hair}"/>`
        + motifSvg
        + `</svg>`;
    return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

export function getNpcPortraitDataUrl(npcId, size = 48) {
    const key = `${String(npcId || 'lira')}@${size}`;
    if (PORTRAIT_CACHE.has(key)) return PORTRAIT_CACHE.get(key);

    if (typeof document === 'undefined' || typeof document.createElement !== 'function') {
        const uri = buildSvgDataUri(npcId, size);
        PORTRAIT_CACHE.set(key, uri);
        return uri;
    }

    try {
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext && canvas.getContext('2d');
        if (!ctx) {
            const uri = buildSvgDataUri(npcId, size);
            PORTRAIT_CACHE.set(key, uri);
            return uri;
        }
        const p = NPC_PALETTES[npcId] || NPC_PALETTES.lira;
        const u = size / 16;
        const px = (gx, gy, w, h, color) => {
            ctx.fillStyle = color;
            ctx.fillRect(Math.round(gx * u), Math.round(gy * u), Math.max(1, Math.round(w * u)), Math.max(1, Math.round(h * u)));
        };

        px(0, 0, 16, 16, p.bg);
        // Frame
        px(0, 0, 16, 1, p.frame);
        px(0, 15, 16, 1, p.frame);
        px(0, 0, 1, 16, p.frame);
        px(15, 0, 1, 16, p.frame);
        // Shoulders & cloak
        px(3, 11, 10, 4, p.cloak);
        px(6, 11, 4, 2, p.accent);
        // Head & hair
        px(5, 3, 6, 8, p.hair);
        px(5, 5, 6, 5, p.skin);
        px(4, 3, 8, 2, p.hair);
        // Eyes
        px(6, 6, 1, 1, p.eye);
        px(9, 6, 1, 1, p.eye);

        // Role-specific pixel motif
        if (p.motif === 'tuning_fork') {
            px(6, 2, 1, 4, p.accent);
            px(9, 2, 1, 4, p.accent);
            px(6, 5, 4, 1, p.accent);
        } else if (p.motif === 'lantern') {
            px(12, 9, 2, 3, p.accent);
            px(12, 10, 2, 1, '#fef08a');
        } else if (p.motif === 'eyepatch') {
            px(5, 6, 2, 2, '#0f172a');
            px(4, 6, 8, 1, '#0f172a');
        } else if (p.motif === 'monocle') {
            px(9, 5, 3, 1, p.accent);
            px(9, 7, 3, 1, p.accent);
            px(11, 5, 1, 3, p.accent);
        } else if (p.motif === 'vial') {
            px(12, 9, 2, 3, p.accent);
            px(12, 8, 2, 1, '#e2e8f0');
        } else if (p.motif === 'relay') {
            px(7, 12, 2, 2, p.accent);
            px(5, 2, 6, 1, p.accent);
        } else {
            px(5, 2, 6, 1, p.accent);
            px(7, 1, 2, 1, p.frame);
        }

        const url = canvas.toDataURL('image/png');
        PORTRAIT_CACHE.set(key, url);
        return url;
    } catch {
        const uri = buildSvgDataUri(npcId, size);
        PORTRAIT_CACHE.set(key, uri);
        return uri;
    }
}

export function getNpcPortraitPalette(npcId) {
    return NPC_PALETTES[npcId] || NPC_PALETTES.lira;
}
