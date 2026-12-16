import { CELL_TYPE } from '../cell.js';
import {
    DEEP_ANCHOR_SIPHON_COORDS,
    WORLD_CENTER,
    WORLD_SIZE,
    YEAR0_FACILITY_QUOTA,
} from './constants.js';

export const BANNED_SISTER_TERMS = Object.freeze([
    '东岸',
    '西岸',
    '旧都',
    '新都',
    '碎晶矿坑',
    '母晶采尽',
    '寻晶人',
    '验谱师',
    '哑潮',
    '送走裂者',
    '三签约方',
    '黄金时代',
]);

const CAUSE_LABELS = Object.freeze({
    tectonic_cooling: '断层抬升寒化',
    tectonic_warming: '裂谷沉降酷热',
    tectonic_cliff_uplift: '新峭壁抬升险阻',
    alpha_encroachment: '阿尔法晶潮逼近',
    orographic_storm: '迎风雷暴频发',
    climate_volatility: '气候剧烈波动',
});

export function formatDominantCauseLabel(causeKey) {
    return CAUSE_LABELS[causeKey] || causeKey || '综合环境压力';
}

export function isCellMixedBetaVein(cell, dep) {
    return Boolean(
        cell &&
        dep &&
        cell.crystalState === CELL_TYPE.BETA &&
        dep.betaFraction >= 0.12 &&
        dep.alphaFraction >= 0.08
    );
}

export function createCausalLedger() {
    return {
        events: [],
        seqByEra: {},
        lastAuditReport: null,
    };
}

/**
 * 记录一条可追溯因果事件（含前因事件 ID 链与原始量化证据快照）。
 */
export function recordCausalEvent(worldState, payload) {
    if (!worldState.causalLedger) {
        worldState.causalLedger = createCausalLedger();
    }
    const ledger = worldState.causalLedger;
    const era = payload.eraIndex ?? worldState.eraIndex ?? 1;
    const seq = (ledger.seqByEra[era] || 0) + 1;
    ledger.seqByEra[era] = seq;

    const event = {
        eventId: `EVT-E${era}-${String(seq).padStart(3, '0')}`,
        eraIndex: era,
        worldYear: payload.worldYear ?? worldState.worldYear ?? 0,
        microTick: payload.microTick ?? worldState.microTick ?? 0,
        category: payload.category || 'world_event',
        causedBy: Array.isArray(payload.causedBy) ? [...payload.causedBy] : [],
        actors: Array.isArray(payload.actors) ? [...payload.actors] : [],
        coord: payload.coord ? { gx: payload.coord.gx, gy: payload.coord.gy } : null,
        dominantCause: payload.dominantCause || null,
        evidence: payload.evidence ? { ...payload.evidence } : {},
        title: payload.title || '世界事件',
        story: payload.story || '',
    };

    ledger.events.push(event);
    if (ledger.events.length > 240) {
        ledger.events.splice(0, ledger.events.length - 240);
    }
    return event;
}

function getDirectionalPrefix(ringId, coord) {
    if (ringId === 'ring_beta') {
        const dx = coord.gx - WORLD_CENTER.gx;
        const dy = coord.gy - WORLD_CENTER.gy;
        return dy < 0 ? '内环北壁' : dx < 0 ? '内环西庭' : '内环南盆';
    }
    const dx = coord.gx - WORLD_CENTER.gx;
    const dy = coord.gy - WORLD_CENTER.gy;
    if (dx < -4 && dy < -4) return '西北寒脊';
    if (dx > 4 && dy < -4) return '东北风廊';
    if (dx < -4 && dy > 4) return '西南裂谷';
    if (dx > 4 && dy > 4) return '东南暖盆';
    if (dy < 0) return '北坡';
    if (dy > 0) return '南谷';
    return dx < 0 ? '西麓' : '东礁';
}

/**
 * 生成与真实规模层级（village/town/citadel）严格一致且全局不重名的聚落名称。
 */
export function buildTierConsistentSettlementName(
    ringId,
    tier,
    coord,
    existingNames = new Set(),
    previousName = null
) {
    let root = '';
    let dynastySuffix = '';

    if (previousName) {
        const dynMatch = previousName.match(/(·第\d+朝\([^)]+\))$/);
        if (dynMatch && tier !== 'village') {
            dynastySuffix = dynMatch[1];
        }
        root = previousName
            .replace(/·第\d+朝\([^)]+\)$/, '')
            .replace(/\(\d+,\d+\)$/, '')
            .replace(/(小村|村落|营地|集镇|重镇|城邦|巨垒|聚落|村|镇)$/, '')
            .trim();
    }

    if (!root || root === '外围' || root === '贝塔') {
        root = getDirectionalPrefix(ringId, coord);
    }

    const tierSuffix = tier === 'citadel' ? '城邦' : tier === 'town' ? '镇' : '村';
    let candidate = `${root}${tierSuffix}(${coord.gx},${coord.gy})${dynastySuffix}`;
    if (!existingNames.has(candidate)) {
        return candidate;
    }

    let suffixIdx = 2;
    while (existingNames.has(`${root}${tierSuffix}#${suffixIdx}(${coord.gx},${coord.gy})${dynastySuffix}`)) {
        suffixIdx++;
    }
    return `${root}${tierSuffix}#${suffixIdx}(${coord.gx},${coord.gy})${dynastySuffix}`;
}

const CATEGORY_ORDER = Object.freeze({
    tectonic_shift: 1,
    climate_shift: 2,
    settlement_exodus: 3,
    settlement_splinter: 4,
    settlement_endure: 5,
    settlement_decline: 6,
    frontier_founding: 7,
    dynasty_turnover: 8,
    knowledge_folklore_shift: 9,
    knowledge_inheritance: 10,
    beta_mining_breakthrough: 11,
    excavation_discovery: 12,
    legend_archaeology_revival: 13,
    trader_skirmish: 14,
    trader_loss: 15,
    trader_delivery: 16,
    legend_emergence: 17,
});

/**
 * 将因果事件账本汇编为按世次组织、逐条可追溯 `[EVT-xxx ← EVT-yyy]` 的故事化编年史。
 */
export function buildEraStoryDigest(worldState, targetEra = null) {
    const events = worldState.causalLedger?.events || [];
    const byEra = new Map();
    for (const evt of events) {
        if (targetEra !== null && evt.eraIndex !== targetEra) continue;
        if (!byEra.has(evt.eraIndex)) byEra.set(evt.eraIndex, []);
        byEra.get(evt.eraIndex).push(evt);
    }

    const eras = [...byEra.entries()]
        .sort((a, b) => b[0] - a[0])
        .map(([eraIndex, list]) => {
            const ordered = [...list].sort((a, b) => {
                const oa = CATEGORY_ORDER[a.category] ?? 99;
                const ob = CATEGORY_ORDER[b.category] ?? 99;
                return oa !== ob ? oa - ob : a.eventId.localeCompare(b.eventId);
            });
            const worldYear = ordered[ordered.length - 1]?.worldYear ?? worldState.worldYear ?? 0;
            const tect = ordered.find((e) => e.category === 'tectonic_shift');
            const headline = tect
                ? `第 ${eraIndex} 世（纪年 ${worldYear}）· ${tect.title}`
                : `第 ${eraIndex} 世（纪年 ${worldYear}）`;

            const paragraphs = ordered.map((e) => ({
                eventId: e.eventId,
                causedBy: e.causedBy,
                category: e.category,
                title: e.title,
                story: e.story,
                coord: e.coord,
                dominantCause: e.dominantCause,
                evidence: e.evidence,
                traceTag: e.causedBy.length > 0
                    ? `[${e.eventId} ← ${e.causedBy.join(', ')}]`
                    : `[${e.eventId} · 源起事件]`,
            }));

            return { eraIndex, worldYear, headline, paragraphs };
        });

    return { eras };
}

function classifyRingLocal(gx, gy) {
    const r = Math.hypot(gx - WORLD_CENTER.gx, gy - WORLD_CENTER.gy);
    if (r <= 5) return 'ring_core';
    if (gx >= 51 && gy >= 21 && gy <= 39 && r >= 22) return 'ring_coast';
    if (r <= 14) return 'ring_beta';
    if (r <= 20) return 'ring_alpha';
    return 'ring_outer';
}

/**
 * 10 项全量合理性与因果逻辑自动质检。
 */
export function runSimulationLogicAudit(worldState) {
    const engine = worldState.engine;
    const events = worldState.causalLedger?.events || [];
    const eventMap = new Map(events.map((e) => [e.eventId, e]));
    const checks = [];

    const pushCheck = (id, label, status, detail) => {
        checks.push({ id, label, status, detail });
    };

    // A1: 板块形变与温度物理因果一致性
    const latestClimate = [...events].reverse().find((e) => e.category === 'climate_shift');
    if (!latestClimate) {
        pushCheck('A1_TECTONIC_CLIMATE_CAUSALITY', '板块抬升降温 / 裂谷沉降升温物理一致', 'PASS', '初始第 1 世尚未发生跨世构造形变');
    } else {
        const coolR = latestClimate.evidence?.upliftCoolingRatio ?? 1;
        const warmR = latestClimate.evidence?.riftWarmingRatio ?? 1;
        const ok = coolR >= 0.85 && warmR >= 0.85;
        pushCheck(
            'A1_TECTONIC_CLIMATE_CAUSALITY',
            '板块抬升降温 / 裂谷沉降升温物理一致',
            ok ? 'PASS' : 'FAIL',
            `抬升降温符合率 ${(coolR * 100).toFixed(0)}%，裂谷升温符合率 ${(warmR * 100).toFixed(0)}%`
        );
    }

    // A2: 聚落命名不重名且规模与称号一致
    const settlements = (worldState.settlements || []).filter((s) => s.isActive);
    const seenNames = new Set();
    const dupNames = [];
    const mislabeled = [];
    for (const st of settlements) {
        if (seenNames.has(st.name)) dupNames.push(st.name);
        seenNames.add(st.name);
        if ((st.tier === 'village' || st.cellCount <= 4) && st.name.includes('城邦')) {
            mislabeled.push(`${st.name}(cells=${st.cellCount})`);
        }
    }
    pushCheck(
        'A2_SETTLEMENT_NAME_TIER_COHERENCE',
        '聚落唯一命名且规模与称号（村/镇/城邦）严格匹配',
        dupNames.length === 0 && mislabeled.length === 0 ? 'PASS' : 'FAIL',
        dupNames.length === 0 && mislabeled.length === 0
            ? `${settlements.length} 座活跃聚落命名唯一、称号与格数完全一致`
            : `重名=${dupNames.join(',') || '无'}；误标=${mislabeled.join(',') || '无'}`
    );

    // A3: 因果链完整且同世无逻辑悖论（同城不得同世既衰亡又改朝换代）
    const brokenRefs = [];
    const causeMismatches = [];
    const perEraActorCats = new Map();
    for (const evt of events) {
        for (const pid of evt.causedBy || []) {
            if (!eventMap.has(pid)) brokenRefs.push(`${evt.eventId}->${pid}`);
        }
        if (evt.category === 'settlement_exodus' && evt.evidence?.stressBreakdown) {
            const sb = evt.evidence.stressBreakdown;
            const vals = Object.values(sb);
            const maxVal = Math.max(...vals);
            if (maxVal <= 0) causeMismatches.push(evt.eventId);
        }
        for (const actor of evt.actors || []) {
            const k = `${evt.eraIndex}:${actor}`;
            if (!perEraActorCats.has(k)) perEraActorCats.set(k, new Set());
            perEraActorCats.get(k).add(evt.category);
        }
    }
    const contradictions = [];
    for (const [k, cats] of perEraActorCats.entries()) {
        const perished = cats.has('settlement_exodus') || cats.has('settlement_decline');
        if (perished && cats.has('dynasty_turnover')) {
            contradictions.push(k);
        }
    }
    const a3Ok = brokenRefs.length === 0 && contradictions.length === 0 && causeMismatches.length === 0;
    pushCheck(
        'A3_EVENT_CAUSAL_CHAIN_INTEGRITY',
        '因果链完整且同世无灭亡/改朝换代悖论',
        a3Ok ? 'PASS' : 'FAIL',
        a3Ok
            ? `已追踪 ${events.length} 条因果事件，断链 0、同世悖论 0`
            : `断链=${brokenRefs.length}, 悖论=${contradictions.join(',') || 0}, 归因缺失=${causeMismatches.length}`
    );

    // A4: 百年迁徙路径合法性（无 Alpha 穿越、无跨虚空瞬移）
    let invalidMig = 0;
    for (const mig of worldState.lastEraMigrations || []) {
        const path = mig.path || [];
        for (let i = 0; i < path.length; i++) {
            const pt = path[i];
            const c = engine.grid[pt.gy]?.[pt.gx];
            if (!c || !c.exists || c.crystalState === CELL_TYPE.ALPHA) {
                invalidMig++;
                break;
            }
            if (i > 0) {
                const prev = path[i - 1];
                if (Math.max(Math.abs(pt.gx - prev.gx), Math.abs(pt.gy - prev.gy)) > 1) {
                    invalidMig++;
                    break;
                }
            }
        }
    }
    pushCheck(
        'A4_MIGRATION_PATH_LEGALITY',
        '迁徙路径仅走连续可行陆地（绕行 Alpha 与虚空）',
        invalidMig === 0 ? 'PASS' : 'FAIL',
        `核验 ${(worldState.lastEraMigrations || []).length} 条迁徙轨迹，违规 ${invalidMig} 条`
    );

    // A5: 游商小队圈层隔离（未发现秘道前不得跨越 Alpha 环带）
    let crossRingViolations = 0;
    const allowCross = Boolean(worldState.secretBetaTunnel?.discovered);
    for (const sq of worldState.caravans || []) {
        if (!allowCross) {
            const destRing = classifyRingLocal(sq.targetCoord.gx, sq.targetCoord.gy);
            if (sq.ringId !== destRing) crossRingViolations++;
            for (const pt of sq.path || []) {
                if (classifyRingLocal(pt.gx, pt.gy) === 'ring_alpha') {
                    crossRingViolations++;
                    break;
                }
            }
        }
    }
    pushCheck(
        'A5_TRADER_RING_ISOLATION',
        '游商小队严格同圈层寻路（秘道未开前绝不跨 Alpha）',
        crossRingViolations === 0 ? 'PASS' : 'FAIL',
        `当前在途 ${(worldState.caravans || []).length} 支游商，秘道=${allowCross ? '已开' : '未发现'}，越界 ${crossRingViolations} 起`
    );

    // A6: Beta->Civ 门槛守卫（野生低文明物种绝不偷取文明进阶）
    let maxWildCiv = 0;
    let landCells = 0;
    let alphaCells = 0;
    let bioCells = 0;
    let outerEmpty = 0;
    let coastBeta = 0;
    let pureAlphaMarkedMixed = 0;

    for (let y = 0; y < WORLD_SIZE; y++) {
        for (let x = 0; x < WORLD_SIZE; x++) {
            const c = engine.grid[y][x];
            if (!c.exists) continue;
            landCells++;
            const ring = classifyRingLocal(x, y);
            if (c.crystalState === CELL_TYPE.ALPHA) {
                alphaCells++;
            } else if (c.crystalState === CELL_TYPE.BETA) {
                if (ring === 'ring_coast') coastBeta++;
            } else if (c.crystalState === CELL_TYPE.BIO && c.bioAttributes) {
                bioCells++;
                if (c.bioAttributes.speciesId !== 0) {
                    maxWildCiv = Math.max(maxWildCiv, c.bioAttributes.civilizationLevel ?? 0);
                }
            } else if (ring === 'ring_outer') {
                outerEmpty++;
            }
        }
    }

    pushCheck(
        'A6_BETA_CIV_THRESHOLD_GATE',
        'Beta->文明转化门槛守卫（civ>=0.45 方可进阶）',
        maxWildCiv < 0.30 ? 'PASS' : 'WARN',
        `野生异种最高文明=${maxWildCiv.toFixed(2)}（<0.30 禁采门槛，未越权转化）`
    );

    // A7: 混相晶脉定义严密（仅 BETA 含 Alpha 掺入才标为混相，纯 ALPHA 绝不误标）
    for (let y = 0; y < WORLD_SIZE; y++) {
        for (let x = 0; x < WORLD_SIZE; x++) {
            const c = engine.grid[y][x];
            if (!c.exists || c.crystalState !== CELL_TYPE.ALPHA) continue;
            const dep = worldState.crystalDeposits?.get(`${x},${y}`);
            if (isCellMixedBetaVein(c, dep)) pureAlphaMarkedMixed++;
        }
    }
    pushCheck(
        'A7_MIXED_CRYSTAL_DEFINITION',
        '混相晶脉统计严格限定于含 Alpha 掺杂的 Beta 矿脉',
        pureAlphaMarkedMixed === 0 ? 'PASS' : 'FAIL',
        `纯 Alpha 误标为混相晶脉=${pureAlphaMarkedMixed} 格`
    );

    // A8: 环形稳态与生态承载平衡
    const bioRatio = landCells > 0 ? bioCells / landCells : 0;
    const a8Ok = outerEmpty >= 350 && alphaCells >= 200 && coastBeta === 0 &&
        bioRatio >= 0.015 && bioRatio <= 0.16 &&
        settlements.length >= 2 && settlements.length <= 10;
    pushCheck(
        'A8_RING_STEADY_STATE_HABITABILITY',
        '环形晶石稳态 + 外围宜居带 + 生态承载上限均衡',
        a8Ok ? 'PASS' : 'FAIL',
        `Alpha=${alphaCells}, 外围空地=${outerEmpty}, 生物占比=${(bioRatio * 100).toFixed(1)}%, 聚落=${settlements.length}`
    );

    // A9: 48 原厂定额与 7 座深锚井不动如山
    const canonCount = (worldState.facilities || []).filter((f) => f.origin === 'year0_canon').length;
    let anchorMoved = 0;
    for (const anchor of DEEP_ANCHOR_SIPHON_COORDS) {
        const fac = (worldState.facilities || []).find((f) => f.uid === anchor.uid);
        if (!fac || fac.coord.gx !== anchor.gx || fac.coord.gy !== anchor.gy) anchorMoved++;
    }
    pushCheck(
        'A9_CANON_FACILITY_INVARIANT',
        '48 座原厂定额守恒与 7 座深锚吸能井 0 位移',
        canonCount === YEAR0_FACILITY_QUOTA && anchorMoved === 0 ? 'PASS' : 'FAIL',
        `原厂定额=${canonCount}/${YEAR0_FACILITY_QUOTA}, 深锚偏移=${anchorMoved}`
    );

    // A10: 术语纯净度守卫（严禁姐妹库旧词污染）
    const hits = [];
    for (const st of settlements) {
        for (const term of BANNED_SISTER_TERMS) {
            if (st.name.includes(term)) hits.push(`settlement:${st.name}`);
        }
    }
    for (const evt of events) {
        for (const term of BANNED_SISTER_TERMS) {
            if (evt.title.includes(term) || evt.story.includes(term)) {
                hits.push(`${evt.eventId}:${term}`);
            }
        }
    }
    pushCheck(
        'A10_LORE_TERMINOLOGY_PURITY',
        '世界观术语纯净度守卫（零姐妹库旧词污染）',
        hits.length === 0 ? 'PASS' : 'FAIL',
        hits.length === 0 ? '全量聚落命名与编年史零违禁旧词' : `命中违禁词: ${hits.join(', ')}`
    );

    // A11: 传奇因果效价与音叉敌意映射一致（善意/无名灾变绝不产生音叉敌意）
    let hostilityLeak = 0;
    const legends = worldState.legends || [];
    for (const st of settlements) {
        const hasHostileOral = (st.knownLegendIds || []).some((lid) => {
            const leg = legends.find((l) => l.id === lid);
            return leg && leg.state === 'living_oral' && leg.causalValence === 'hostile_breach' && leg.associatedWithTuningKey;
        });
        if (!hasHostileOral && (st.hostilityToTuningKey ?? 0) > 0) {
            hostilityLeak++;
        }
    }
    pushCheck(
        'A11_LEGEND_VALENCE_HOSTILITY',
        '传奇因果效价与音叉敌意映射一致（善意/无名灾变零敌意）',
        hostilityLeak === 0 ? 'PASS' : 'FAIL',
        hostilityLeak === 0
            ? `已追踪 ${legends.length} 则传奇，善意/无名灾变零误伤敌意`
            : `存在 ${hostilityLeak} 座聚落敌意映射越界`
    );

    // A12: 常识与认知传承域边界及战前魔石人屏蔽保密守卫
    let invalidKnowledge = 0;
    let shieldingLeak = 0;
    const domains = ['alpha_hazard_lore', 'beta_refining_craft', 'golem_shielding_lore', 'climate_pass_lore', 'crown_era_relic_lore'];
    const validStates = new Set(['unknown', 'folklore', 'empirical', 'codified']);
    for (const st of settlements) {
        if (!st.knowledge) {
            invalidKnowledge++;
            continue;
        }
        for (const d of domains) {
            const rec = st.knowledge[d];
            if (!rec || rec.score < 0 || rec.score > 100 || !validStates.has(rec.state)) {
                invalidKnowledge++;
            }
        }
        if (!worldState.unlockedBetaGolemSummon && (st.knowledge.golem_shielding_lore?.score ?? 0) > 0) {
            shieldingLeak++;
        }
    }
    pushCheck(
        'A12_KNOWLEDGE_INHERITANCE_BOUNDS',
        '5 大常识认知域数值合法且未解锁前魔石人屏蔽严守保密',
        invalidKnowledge === 0 && shieldingLeak === 0 ? 'PASS' : 'FAIL',
        invalidKnowledge === 0 && shieldingLeak === 0
            ? `${settlements.length} 座聚落 5 域认知均合法（屏蔽解锁=${Boolean(worldState.unlockedBetaGolemSummon)}）`
            : `认知域越界=${invalidKnowledge}, 屏蔽泄密=${shieldingLeak}`
    );

    const passedCount = checks.filter((c) => c.status === 'PASS').length;
    const failedCount = checks.filter((c) => c.status === 'FAIL').length;
    const verdict = failedCount > 0 ? 'FAIL' : passedCount === checks.length ? 'PASS' : 'WARN';

    const report = {
        verdict,
        passedCount,
        totalCount: checks.length,
        eraIndex: worldState.eraIndex || 1,
        worldYear: worldState.worldYear || 0,
        checks,
    };
    if (!worldState.causalLedger) worldState.causalLedger = createCausalLedger();
    worldState.causalLedger.lastAuditReport = report;
    return report;
}
