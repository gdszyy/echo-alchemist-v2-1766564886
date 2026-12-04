/** Exposed faces of a solid body. Coordinates are local world units, normals face open space. */
function contourEdge(ax, ay, bx, by, nx, ny) {
    const length = Math.hypot(bx - ax, by - ay);
    return {
        ax, ay, bx, by, nx, ny, length,
        ux: (bx - ax) / length, uy: (by - ay) / length,
        left: Math.min(ax, bx), right: Math.max(ax, bx),
        top: Math.min(ay, by), bottom: Math.max(ay, by)
    };
}

export function polygonContour(loops) {
    const edges = [];
    let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
    for (const points of loops) {
        for (let i = 0; i < points.length; i++) {
            const a = points[i], b = points[(i + 1) % points.length];
            const dx = b.x - a.x, dy = b.y - a.y, length = Math.hypot(dx, dy);
            if (!length) continue;
            edges.push(contourEdge(a.x, a.y, b.x, b.y, dy / length, -dx / length));
            left = Math.min(left, a.x);
            right = Math.max(right, a.x);
            top = Math.min(top, a.y);
            bottom = Math.max(bottom, a.y);
        }
    }
    function contains(x, y) {
        let inside = false;
        for (const edge of edges) {
            if ((edge.ay > y) === (edge.by > y)) continue;
            if (x < edge.ax + (y - edge.ay) * (edge.bx - edge.ax) / (edge.by - edge.ay)) inside = !inside;
        }
        return inside;
    }
    return {edges, left, top, right, bottom, contains};
}

// Merge neighbouring collinear boundary pixels into faces. Empty bays, ring holes and detached parts survive.
function gridContour(solid, cols, rows, cellWidth, cellHeight, left = 0, top = 0) {
    const edges = [];
    const occupied = (x, y) => x >= 0 && y >= 0 && x < cols && y < rows ? solid[y * cols + x] : 0;
    for (let y = 0; y <= rows; y++) {
        let start = 0, normal = 0;
        for (let x = 0; x <= cols; x++) {
            const next = occupied(x, y - 1) - occupied(x, y);
            if (next === normal) continue;
            const edgeY = top + y * cellHeight;
            if (normal) edges.push(contourEdge(left + start * cellWidth, edgeY, left + x * cellWidth, edgeY, 0, normal));
            start = x;
            normal = next;
        }
    }
    for (let x = 0; x <= cols; x++) {
        let start = 0, normal = 0;
        for (let y = 0; y <= rows; y++) {
            const next = occupied(x - 1, y) - occupied(x, y);
            if (next === normal) continue;
            const edgeX = left + x * cellWidth;
            if (normal) edges.push(contourEdge(edgeX, top + start * cellHeight, edgeX, top + y * cellHeight, normal, 0));
            start = y;
            normal = next;
        }
    }
    return {
        edges, left, top, right: left + cols * cellWidth, bottom: top + rows * cellHeight,
        contains: (x, y) => Boolean(occupied(Math.floor((x - left) / cellWidth), Math.floor((y - top) / cellHeight)))
    };
}

export function footprintContour(mask, width, height) {
    const rows = mask.length, cols = Math.max(...mask.map(row => row.length));
    const solid = new Uint8Array(cols * rows);
    for (let y = 0; y < rows; y++) {
        for (let x = 0; x < cols; x++) solid[y * cols + x] = mask[y][x] ? 1 : 0;
    }
    return gridContour(solid, cols, rows, width / cols, height / rows, -width / 2, -height / 2);
}

const spriteContours = new WeakMap();

// Each displayed material and buffer scale needs at most one pixel readback across all shots.
export function pixelContour(sprite, sx, sy) {
    const cached = spriteContours.get(sprite);
    if (cached && cached.sx === sx && cached.sy === sy) return cached.contour;
    const {width, height} = sprite;
    const pixels = sprite.getContext('2d').getImageData(0, 0, width, height).data;
    const solid = new Uint8Array(width * height);
    for (let i = 0; i < solid.length; i++) solid[i] = pixels[4 * i + 3] >= 128 ? 1 : 0;
    const contour = gridContour(solid, width, height, 1 / sx, 1 / sy);
    spriteContours.set(sprite, {sx, sy, contour});
    return contour;
}
