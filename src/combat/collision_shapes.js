import { Vec2 } from '../utils/math_utils.js';
import { footprintContour, pixelContour, polygonContour } from './enemy_contour.js';
import { PHYSICAL_ATTR_CAPS, STACKABLE_ATTR_KEYS, getCondensedState, readSingleLayerSpecial } from './attribute_scaling.js';

const EPS = 1e-7;
const TWO_PI = 2 * Math.PI;
const declaredShapes = new WeakMap();

// [Ver 17.1] 激光为单层特殊属性：`laser === 1` 即为基础宽度，宽度改由 damage / pierce / explosive / 浓缩阶提供，
// 并用指数渐近曲线平滑封顶 24px（百层也不会变成一堵墙）。
const LASER_BASE_WIDTH = 3;
const LASER_MAX_WIDTH = 24;
const LASER_SMOOTH_SPAN = 14;
const LASER_EXPLOSIVE_WIDTH = 6;

export function getLaserBeamWidth(recipe) {
    const r = recipe && typeof recipe === 'object' ? recipe : {};
    const active = readSingleLayerSpecial(r, 'laser') > 0 || r.isLaser === true;
    const explosive = r.explosive ? LASER_EXPLOSIVE_WIDTH : 0;
    if (!active) return LASER_BASE_WIDTH + explosive;

    const damage = Math.max(0, Number(r.damage) || 0);
    const pierce = Math.min(PHYSICAL_ATTR_CAPS.pierce, Math.max(0, Number(r.pierce) || 0));
    let condensedRank = 0;
    for (const key of STACKABLE_ATTR_KEYS) {
        const rank = getCondensedState(r, key).rank;
        if (rank > condensedRank) condensedRank = rank;
    }
    const condensedBonus = Math.min(6, 1.5 * condensedRank);

    const raw = LASER_BASE_WIDTH
        + 2.6 * Math.log1p(damage / 8)
        + 0.35 * pierce
        + explosive
        + condensedBonus;
    const smooth = raw <= LASER_BASE_WIDTH
        ? raw
        : LASER_MAX_WIDTH - (LASER_MAX_WIDTH - LASER_BASE_WIDTH) * Math.exp(-(raw - LASER_BASE_WIDTH) / LASER_SMOOTH_SPAN);
    const clamped = Math.min(LASER_MAX_WIDTH, Math.max(LASER_BASE_WIDTH, smooth));
    return Math.round(clamped * 100) / 100;
}

function arcLoops(radius, start = 0, end = TWO_PI, thickness) {
    const hasBand = Number.isFinite(thickness);
    const inner = hasBand ? Math.max(0, radius - thickness / 2) : 0;
    const outer = hasBand ? radius + thickness / 2 : radius;
    const sweep = Math.abs(end - start) >= TWO_PI - EPS ? TWO_PI : (end - start + TWO_PI) % TWO_PI;
    // Preserve the legacy vector boundary to within 0.08 world units, including its inner face.
    const count = Math.max(4, Math.ceil(sweep / (2 * Math.acos(1 - Math.min(1, 0.08 / outer)))));
    const closed = sweep === TWO_PI, outside = [], inside = [];
    for (let i = 0; i < count + Number(!closed); i++) {
        const angle = start + i * sweep / count;
        outside.push({x: outer * Math.cos(angle), y: outer * Math.sin(angle)});
        if (inner) inside.push({x: inner * Math.cos(angle), y: inner * Math.sin(angle)});
    }
    inside.reverse();
    if (!closed) return [outside.concat(inner ? inside : [{x:0,y:0}])];
    return inner ? [outside, inside] : [outside];
}

function makeVectorContour(enemy) {
    const {width, height, collisionData} = enemy;
    if (enemy.collisionShape === 'polygon' && collisionData?.vertices?.length >= 3) {
        const vertices = collisionData.vertices;
        const area = vertices.reduce((sum, a, i) => {
            const b = vertices[(i + 1) % vertices.length];
            return sum + a.x * b.y - b.x * a.y;
        }, 0);
        return polygonContour([area < 0 ? [...vertices].reverse() : vertices]);
    }
    if (enemy.collisionShape === 'arc' && collisionData?.radius > 0) {
        const {radius, startAngle, endAngle, thickness} = collisionData;
        return polygonContour(arcLoops(radius, startAngle, endAngle, thickness));
    }
    if (enemy.footprintMask?.some(row => row?.length)) return footprintContour(enemy.footprintMask, width, height);
    const x = width / 2, y = height / 2;
    return polygonContour([[{x:-x, y:-y}, {x, y:-y}, {x, y}, {x:-x, y}]]);
}

function vectorContour(enemy) {
    const {width, height, collisionShape, collisionData, footprintMask} = enemy;
    const last = declaredShapes.get(enemy);
    if (last && last.width === width && last.height === height && last.shape === collisionShape
        && last.mask === footprintMask && last.vertices === collisionData?.vertices
        && last.radius === collisionData?.radius && last.thickness === collisionData?.thickness
        && last.start === collisionData?.startAngle && last.end === collisionData?.endAngle) return last.contour;
    const contour = makeVectorContour(enemy);
    declaredShapes.set(enemy, {
        width, height, shape: collisionShape, mask: footprintMask, vertices: collisionData?.vertices,
        radius: collisionData?.radius, thickness: collisionData?.thickness,
        start: collisionData?.startAngle, end: collisionData?.endAngle, contour
    });
    return contour;
}

// The board draws living enemies before updating shots. The frame excludes shields, statuses and labels.
function bodyOf(enemy, left, top, right, bottom) {
    const frame = enemy.getProjectileContactFrame?.();
    if (frame) {
        const x = enemy.pos.x + frame.offsetX, y = enemy.pos.y + frame.offsetY;
        if (x > right || y > bottom || x + frame.w / frame.scale < left || y + frame.h / frame.scaleY < top) return null;
        return {x, y, contour: pixelContour(frame.material, frame.scale, frame.scaleY)};
    }
    const {x, y} = enemy.pos, contour = vectorContour(enemy);
    if (x + contour.left > right || y + contour.top > bottom || x + contour.right < left || y + contour.bottom < top) return null;
    return {x, y, contour};
}

function circleContact(body, x, y, radius) {
    const c = body.contour;
    if (x < c.left - radius || x > c.right + radius || y < c.top - radius || y > c.bottom + radius) return null;
    const inside = c.contains(x, y);
    let bestEdge, closestX, closestY;
    let distanceSq = inside ? Infinity : radius * radius + EPS;
    for (const edge of c.edges) {
        if (!inside && (edge.left > x + radius || edge.right < x - radius ||
            edge.top > y + radius || edge.bottom < y - radius)) continue;
        const along = Math.max(0, Math.min(edge.length, (x - edge.ax) * edge.ux + (y - edge.ay) * edge.uy));
        const px = edge.ax + along * edge.ux, py = edge.ay + along * edge.uy;
        const dx = x - px, dy = y - py, d2 = dx * dx + dy * dy;
        if (d2 >= distanceSq) continue;
        distanceSq = d2;
        closestX = px;
        closestY = py;
        bestEdge = edge;
    }
    if (!bestEdge) return null;
    const length = Math.sqrt(distanceSq);
    const normal = length > EPS
        ? new Vec2((x - closestX) / length, (y - closestY) / length).mult(inside ? -1 : 1)
        : new Vec2(bestEdge.nx, bestEdge.ny);
    return {closestX: body.x + closestX, closestY: body.y + closestY, distSq: distanceSq, normal};
}

export function circleEnemyContact(enemy, pos, radius) {
    const body = bodyOf(enemy, pos.x - radius, pos.y - radius, pos.x + radius, pos.y + radius);
    return body && circleContact(body, pos.x - body.x, pos.y - body.y, radius);
}

// World-space helpers retained for callers providing standalone geometry.
export function calc_getCirclePolygonCollision(pos, radius, vertices) {
    if (!vertices || vertices.length < 3) return null;
    const enemy = {pos:{x:0,y:0}, collisionShape:'polygon', collisionData:{vertices}};
    return circleEnemyContact(enemy, pos, radius);
}

export function calc_getCircleArcCollision(pos, radius, center, arcRadius, startAngle, endAngle, thickness) {
    const enemy = {pos:center, collisionShape:'arc', collisionData:{radius:arcRadius, startAngle, endAngle, thickness}};
    return circleEnemyContact(enemy, pos, radius);
}

/** First contact of a moving disc, including round caps at corners. dir is a unit world vector. */
export function traceEnemyContact(enemy, start, dir, maxDist, radius = 0, includeStart = false) {
    const endX = start.x + dir.x * maxDist, endY = start.y + dir.y * maxDist;
    const left = Math.min(start.x, endX) - radius, top = Math.min(start.y, endY) - radius;
    const right = Math.max(start.x, endX) + radius, bottom = Math.max(start.y, endY) + radius;
    const body = bodyOf(enemy, left, top, right, bottom);
    if (!body) return null;
    const x = start.x - body.x, y = start.y - body.y;
    if (includeStart) {
        const overlap = circleContact(body, x, y, radius);
        if (overlap) return {...overlap, dist: 0};
    }
    let dist = maxDist + EPS, normal;
    for (const e of body.contour.edges) {
        if (body.x + e.left > right || body.x + e.right < left || body.y + e.top > bottom || body.y + e.bottom < top) continue;
        const vx = x - e.ax, vy = y - e.ay;
        const approach = dir.x * e.nx + dir.y * e.ny;
        if (approach < -EPS) {
            const t = (radius - vx * e.nx - vy * e.ny) / approach;
            if (t > EPS && t < dist) {
                const along = (vx + t * dir.x) * e.ux + (vy + t * dir.y) * e.uy;
                if (along >= -EPS && along <= e.length + EPS) {
                    dist = t;
                    normal = new Vec2(e.nx, e.ny);
                }
            }
        }
        // The expanded faces alone leave a gap at each convex corner.
        if (!radius) continue;
        for (let end = 0; end < 2; end++) {
            const dx = end ? x - e.bx : vx, dy = end ? y - e.by : vy;
            const towards = -(dx * dir.x + dy * dir.y);
            if (towards <= 0 || towards - radius >= dist) continue;
            const cross = dx * dir.y - dy * dir.x, chord = radius * radius - cross * cross;
            if (chord < 0) continue;
            const t = towards - Math.sqrt(chord);
            if (t <= EPS || t >= dist) continue;
            dist = t;
            normal = new Vec2((dx + t * dir.x) / radius, (dy + t * dir.y) / radius);
        }
    }
    if (!normal) return null;
    return {
        dist, normal, distSq: radius * radius,
        closestX: start.x + dist * dir.x - radius * normal.x,
        closestY: start.y + dist * dir.y - radius * normal.y
    };
}
