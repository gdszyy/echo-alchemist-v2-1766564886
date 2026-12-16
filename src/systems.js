/**
 * systems.js - 游戏子系统 (UI, 试炼场, 真理之书)
 * 
 * 职责：
 * - UIManager: 处理非战斗 UI（抽屉、状态栏、词缀提示）
 * - TrainingGround: 自由测试模式，支持手动刷怪、调整属性
 * - TruthBook: 静态百科全书，提供词缀演示、属性说明
 * 
 * 依赖：
 * - CONFIG（来自 config.js）
 * - Enemy, Projectile（来自 entities.js）
 * - eventBus, EVENT_TYPES（来自 event_bus.js）
 */

import { updateEnemyHealingDetails } from './ui/enemy_healing_details.js';
import { updateEnemyPoisonDetails, updateEnemyTemperatureDetails } from './ui/enemy_status_details.js';
import { spawn_system } from './spawn_system.js';
import { combat_system } from './combat_system.js';
import { game_phase } from './game_phase.js';
import { render_system } from './render_system.js';
import { calc_utils } from './calc_utils.js';
import { CONFIG, ENEMY_CURVE_CONFIG, SKILL_DB, RELIC_DB, POTION_SPELL_DB, CAMPAIGN_AFFIXES_DB } from './config.js';
import { CRYSTAL_TERRAIN_DB } from './campaign/crystal_terrain_config.js';
import { FIRST_LIFE_TRUTH_BOOK_COPY, isFirstLifeZeroSpoilerContext, NARRATIVE_NPCS, NARRATIVE_ACTS } from './data/narrative_fragments.js';
import { getNpcPortraitDataUrl } from './ui/npc_portrait_renderer.js';
import { getBossScheduleRound, normalizeBossKey } from './utils/boss_schedule_utils.js';
import { Enemy, Projectile, Particle, FloatingText, CloneSpore } from './entities.js';
import { eventBus, EVENT_TYPES } from './event_bus.js';
import { Vec2, adjustColorBrightness } from './utils/math_utils.js';
import { RUNEWORD_DB, ELEMENT_RESONANCE_DB } from './rune_config.js';
import { ENEMY_V2_METADATA, ENEMY_V2_BY_ID } from './data/enemy_v2_metadata.js';
import { getAmmoIconSrcByKey, getAttributeIconSrcByKey, getBossPreviewIconSrc, getEnemyAffixIconSrc, getEnemyV2IconSrc } from './bitmap_icons.js';
import { resolveEnemyVisualAsset, describeAssetHitStatus } from './data/enemy_visual_assets.js';
import {
    pixiCleanupAllEffects,
    floatingText_pixiDestroy, shockwave_pixiDestroy, lightningBolt_pixiDestroy, affixSkillVFX_pixiDestroy,
    fireWave_pixiDestroy, healWave_pixiDestroy,
} from './render/pixi_effect_adapter.js';
import { isPixelArtMode } from './render/art_mode.js';
import { openInfoBubble } from './ui/kit/info_bubble.js';
import { renderGameIcon } from './ui/kit/icon_registry.js';
import { beginPixelFrame, computePixelLayout, installPixelContextPatches } from './render/pixel_canvas.js';
import {
    REFINEMENT_RECIPES,
    REFINEMENT_RECIPE_LIST,
    ROMAN_RANKS,
    REFINE_BASE_CHANCE,
    REFINE_FAILURE_PITY_STEP,
    REFINE_FAILURE_FRAGMENT_REFUND,
    MAX_REFINE_PER_RUN,
} from './combat/ammo_refinement.js';
import { drawCompositeAmmo } from './render/composite_ammo_visuals.js';
import {
    MARBLE_TIER_SPEC,
    MARBLE_DEFAULT_PROFILE_BY_TYPE,
    resolveMarbleInnateStacks,
    getMarbleInnateCollected,
} from './render/marble_craft_renderer.js';
import {
    ensureTruthFormatterStyles,
    formatTruthBookRulesHtml,
    highlightDamageNumbersHtml,
    resolveEntryDefaultTone,
} from './ui/truth_book_formatter.js';

// ==================== 真理之书数据 ====================

/**
 * 玩家可见术语的唯一映射。历史方法名与 DOM id 可以继续保留 launcher，
 * 但产品文案必须通过这组概念区分页面、战斗装置、持久集合与两套货币。
 */
const UI_TERMINOLOGY = Object.freeze({
    alchemyTable: '炼金台',
    runeConfiguration: '符文配置',
    combatRuneLauncher: '符文发射器',
    runeWarehouse: '符文仓库',
    runFragments: '局内碎片（仅本局）',
    metaRuneFragments: '局外符文碎片（跨局保留）',
});

/**
 * [V2 资源协议] 由 ENEMY_V2_METADATA 构建图鉴条目，
 * 与试炼场 V2 矩阵共用同一份 metadata。
 */
function buildV2BestiaryEntries() {
    // V2 基底的视觉标识（图鉴列表使用 emoji；正式美术上线后可改用 iconSrc）
    const ICON_GLYPH = {
        bastion: '🧱', maw: '🕳️', deflector: '🔷', echoSpire: '🔮',
        prism: '🌈', hive: '🥚', siege: '🚜', carrier: '▱', gravityCore: '🌀',
    };
    const V2_AFFIX_CN = {
        heavyArmor: '重装',
        devour: '吞噬',
        deflectionWard: '偏折屏障',
        echoRelay: '回响中继',
        prism: '折光',
        hive: '孵化',
        siege: '破阵',
        carrier: '铸巢母架',
        gravityWell: '引力井',
    };
    return ENEMY_V2_METADATA.map(meta => {
        const cnAffixes = (meta.affixes || []).map(a => V2_AFFIX_CN[a] || a);
        const shortFootprint = String(meta.footprint || '').replace(/（.*）/, '').trim() || meta.footprint;
        return {
            id: 'v2_' + meta.id,
            name: meta.name,
            icon: ICON_GLYPH[meta.id] || shortFootprint,
            iconSrc: meta.iconPath,                 // 后续可由 TruthBook 渲染为 <img>
            tags: [shortFootprint, '多格基底', ...cnAffixes],
            desc: `【${meta.name}・${meta.footprint}】专属词条：${cnAffixes.join(' / ') || '无'}\n` +
                  `登场阶段：${meta.stage}\n战术职责：${meta.role}\n针对提示：${meta.targeting}\n` +
                  (meta.placeholder ? '※ 当前为占位资源，待正式美术替换。' : ''),
            // 图鉴演示直接调用 V2 矩阵的单体场景
            setup: (game) => {
                const cx = 2.5 * game.enemyWidth + game.enemyWidth / 2;
                const cy = game.combatGridTopY + 1 * game.enemyHeight + game.enemyHeight / 2;
                const wPx = game.enemyWidth * meta.cols;
                const hPx = game.enemyHeight * meta.rows;
                const hp = Math.floor(200 * Math.max(1, meta.cols * meta.rows));
                const e = new Enemy(cx, cy, wPx, hPx, hp, hp,
                    meta.affixes.length > 0 ? 'elite' : 'normal', meta.affixes.slice());
                e.baseArchetype = meta.baseArchetype;
                e.gridCols = meta.cols;
                e.gridRows = meta.rows;
                if (meta.cols >= 2) e.isWideEnemy = true;
                e._moveInterval = 9999;
                e._moveCooldown = 9999;
                e.hasActedThisTurn = true;
                if (typeof game.spawn_applyArchetypeShape === 'function') {
                    game.spawn_applyArchetypeShape(e, meta.baseArchetype);
                }
                if (typeof e.initSprite === 'function') e.initSprite();
                game.enemies.push(e);
            },
            loop: [
                { type: 'log', text: `${meta.name}（${shortFootprint}）登场` },
                { type: 'wait', frames: 180 },
                { type: 'reset' }
            ]
        };
    });
}

const TRUTH_BOOK_DATA = {
    terminology: UI_TERMINOLOGY,
    enemies: [
        {
            id: 'shield',
            name: '护盾魔像',
            icon: '🛡️',
            tags: ['正面拦截', '背面弱点'],
            desc: '从正面命中会消耗一层护盾，减少本次伤害。最后一层耗尽时盾膜碎裂。从背后命中可以绕过护盾。',
            setup: (game) => {
                // 统一尺寸 60x60，对齐网格 (col: 2.5, row: 1) - 靠近窗口中间
                const x = 2.5 * game.enemyWidth + game.enemyWidth / 2;
                const y = game.combatGridTopY + 1 * game.enemyHeight + game.enemyHeight / 2;
                const guard = new Enemy(x, y, 60, 60, 500, 500, 'normal', ['shield']);
                guard.shieldCharges = 1 + game.round;
                game.enemies.push(guard);
            },
            loop: [
                { type: 'log', text: '两层护盾。观察弹珠接触的一侧。' },
                { type: 'wait', frames: 24 },
                { type: 'spawn_projectile', x: 180, y: 285, vel: { x: 0, y: -8 }, config: { damage: 20 } },
                { type: 'wait', frames: 70 },
                { type: 'log', text: '第二次正面命中击碎最后一层。' },
                { type: 'spawn_projectile', x: 180, y: 285, vel: { x: 0, y: -8 }, config: { damage: 20 } },
                { type: 'wait', frames: 120 },
                { type: 'reset' }
            ]
        },
        {
            id: 'clone',
            name: '分身魔像',
            icon: '🦠',
            tags: ['受击分裂', '人海战术'],
            desc: '每回合开始时，有 50% 概率分裂出一个复制体；受到攻击时，有 20% 概率额外触发分裂。复制体继承本体的词条，可迅速填满战场。',
            setup: (game) => {
                // 统一尺寸 60x60，对齐网格 (col: 2.5, row: 1) - 靠近窗口中间
                const x = 2.5 * game.enemyWidth + game.enemyWidth / 2;
                const y = game.combatGridTopY + 1 * game.enemyHeight + game.enemyHeight / 2;
                game.enemies.push(new Enemy(x, y, 60, 60, 300, 300, 'normal', ['clone']));
            },
            loop: [
                { type: 'log', text: '回合开始：尝试分裂' },
                { type: 'enemy_turn' },
                { type: 'wait', frames: 60 },
                { type: 'log', text: '受击触发分裂' },
                { type: 'spawn_projectile', config: { damage: 10 } },
                { type: 'wait', frames: 150 },
                { type: 'reset' }
            ]
        },
        {
            id: 'haste',
            name: '极速魔像',
            icon: '⚡',
            tags: ['高速', '急速冲刺'],
            desc: '腿部装有加速装置，每回合在正常移动后额外追加一次冲刺移动。注意：加速仅作用于移动，不会重复结算其他词条。',
            setup: (game) => {
                // 统一尺寸 60x60，对齐网格 (col: 2.5, row: 1) - 靠近窗口中间
                const x = 2.5 * game.enemyWidth + game.enemyWidth / 2;
                const y = game.combatGridTopY + 1 * game.enemyHeight + game.enemyHeight / 2;
                game.enemies.push(new Enemy(x, y, 60, 60, 200, 200, 'normal', ['haste']));
            },
            loop: [
                { type: 'log', text: '极速行动 (2x)' },
                { type: 'enemy_turn' }, 
                { type: 'wait', frames: 120 },
                { type: 'reset' }
            ]
        },
        {
            id: 'berserk',
            name: '狂暴魔像',
            icon: '😡',
            tags: ['热能转化', '双重结算'],
            desc: '每回合结束时自动升温 +20°C，且温度结算执行两次。当处于过热状态时，有概率触发狂暴，使本回合的非移动行动（如治愈、吞噬、增殖）额外结算一次。触发概率随温度升高而增加。',
            setup: (game) => {
                // 统一尺寸 60x60，对齐网格 (col: 2.5, row: 1) - 靠近窗口中间
                const x = 2.5 * game.enemyWidth + game.enemyWidth / 2;
                const y = game.combatGridTopY + 1 * game.enemyHeight + game.enemyHeight / 2;
                // 添加 healer 词条以演示狂暴下的双重行动
                const e = new Enemy(x, y, 60, 60, 300, 300, 'normal', ['berserk', 'healer']);
                e.temp = 150; 
                // 添加一个受伤的队友
                const ally = new Enemy(x - game.enemyWidth, y, 60, 60, 50, 200);
                game.enemies.push(e, ally);
            },
            loop: [
                { type: 'log', text: '当前温度：150°C (过热)' },
                { type: 'wait', frames: 60 },
                { type: 'log', text: '触发狂暴判定...' },
                { type: 'enemy_turn' },
                { type: 'wait', frames: 120 },
                { type: 'reset' }
            ]
        },
        {
            id: 'healer',
            name: '治愈魔像',
            icon: '💖',
            tags: ['群体治疗', '辅助'],
            desc: '战场上的医疗兵。回合行动时会治疗周围的友军单位。',
            setup: (game) => {
                // 统一尺寸 60x60，对齐网格 (col: 1.5, 2.5, 3.5, row: 1) - 靠近窗口中间
                const y = game.combatGridTopY + 1 * game.enemyHeight + game.enemyHeight / 2;
                const e1 = new Enemy(1.5 * game.enemyWidth + game.enemyWidth / 2, y, 60, 60, 100, 200); 
                const healer = new Enemy(2.5 * game.enemyWidth + game.enemyWidth / 2, y, 60, 60, 200, 200, 'normal', ['healer']);
                const e2 = new Enemy(3.5 * game.enemyWidth + game.enemyWidth / 2, y, 60, 60, 100, 200); 
                game.enemies.push(e1, healer, e2);
            },
            loop: [
                { type: 'log', text: '队友生命危急...' },
                { type: 'wait', frames: 60 },
                { type: 'log', text: '施放群体治愈' },
                { type: 'enemy_turn', targetIdx: 1 }, 
                { type: 'wait', frames: 120 },
                { type: 'reset' }
            ]
        },
        {
            id: 'devour',
            name: '贪食魔像',
            icon: '👅',
            tags: ['吞噬友军', '成长'],
            desc: '残忍的同类相食者。每回合行动时，有概率吞噬相邻的一个友军单位，继承其全部血量与所有词条，被吞噬的单位立即死亡。',
            setup: (game) => {
                // 统一尺寸 60x60，对齐网格 (col: 2, 3, row: 1) - 靠近窗口中间
                const y = game.combatGridTopY + 1 * game.enemyHeight + game.enemyHeight / 2;
                // 将食物改为分身魔像，增强视觉效果
                const food = new Enemy(2 * game.enemyWidth + game.enemyWidth / 2, y, 60, 60, 100, 100, 'normal', ['clone']); 
                const eater = new Enemy(3 * game.enemyWidth + game.enemyWidth / 2, y, 60, 60, 200, 500, 'normal', ['devour']);
                // [演示补丁] 确保吞噬概率为 100% 且范围足够
                if (game.CONFIG && game.CONFIG.balance && game.CONFIG.balance.affixes) {
                    game.CONFIG.balance.affixes.devourChance = 1.0;
                    game.CONFIG.balance.affixes.devourRange = 2.0;
                }
                game.enemies.push(food, eater);
            },
            loop: [
                { type: 'log', text: '发现猎物 (分身魔像)' },
                { type: 'wait', frames: 60 },
                { type: 'log', text: '吞噬！(继承血量与词条)' },
                { type: 'enemy_turn', targetIdx: 1 },
                { type: 'wait', frames: 120 },
                { type: 'reset' }
            ]
        },
        {
            id: 'jump',
            name: '跳跃魔像',
            icon: '🦘',
            tags: ['越过障碍', '突进'],
            desc: '腿部装有弹簧装置。当前方被阻挡时，可以直接跳过障碍物继续前进。',
            setup: (game) => {
                // 统一尺寸 60x60，对齐网格 (col: 2.5, row: 1, 0) - 靠近窗口中间
                const x = 2.5 * game.enemyWidth + game.enemyWidth / 2;
                const blocker = new Enemy(x, game.combatGridTopY + 1 * game.enemyHeight + game.enemyHeight / 2, 60, 60, 100, 100); 
                const jumper = new Enemy(x, game.combatGridTopY + 0 * game.enemyHeight + game.enemyHeight / 2, 60, 60, 200, 200, 'normal', ['jump']);
                // [演示补丁] 确保跳跃行数足够跨过一个敌人 (1行移动 + 1行阻挡 = 2行)
                if (game.CONFIG && game.CONFIG.balance && game.CONFIG.balance.affixes) {
                    game.CONFIG.balance.affixes.jumpRows = 2;
                }
                game.enemies.push(blocker, jumper);
            },
            loop: [
                { type: 'log', text: '前方道路被阻挡' },
                { type: 'wait', frames: 60 },
                { type: 'log', text: '发动跳跃！' },
                { type: 'enemy_turn', targetIdx: 1 },
                { type: 'wait', frames: 120 },
                { type: 'reset' }
            ]
        },
        // ── 敌人视觉 V2 基底图鉴条目（来源：src/data/enemy_v2_metadata.js）──
        // 与试炼场 V2 矩阵共用同一份 metadata，避免重复维护。
        ...buildV2BestiaryEntries()
    ],
    attributes: [
        {
            id: 'bounce', name: '弹性', icon: '⤴️', tags: ['物理', '连击'],
            desc: '增加弹珠在敌人之间弹射的次数，适合在密集怪群中制造混乱。',
            setup: (game) => {
                // 统一尺寸 60x60，对齐网格 (col: 1.5, 3.5, 2.5, 0.5, 4.5, row: 2, 2, 1, 0, 0) - 靠近窗口中间
                const w = game.enemyWidth;
                const h = game.enemyHeight;
                const top = game.combatGridTopY;
                game.enemies.push(
                    new Enemy(1.5 * w + w/2, top + 2 * h + h/2, 60, 60, 500),
                    new Enemy(3.5 * w + w/2, top + 2 * h + h/2, 60, 60, 500),
                    new Enemy(2.5 * w + w/2, top + 1 * h + h/2, 60, 60, 500),
                    new Enemy(0.5 * w + w/2, top + 0 * h + h/2, 60, 60, 300),
                    new Enemy(4.5 * w + w/2, top + 0 * h + h/2, 60, 60, 300)
                );
            },
            loop: [
                { type: 'log', text: '发射高弹性弹珠' },
                { type: 'spawn_projectile', config: { damage: 15, bounce: 8 }, vel: {x: 2, y: -18} },
                { type: 'wait', frames: 240 }, { type: 'reset' }
            ]
        },
        {
            id: 'pierce', name: '穿透', icon: '↗️', tags: ['物理', '贯穿'],
            desc: '使弹珠能够穿透敌人的身体，直接打击后排目标。',
            setup: (game) => {
                // 统一尺寸 60x60，对齐网格 (col: 2.5, row: 0-4) - 靠近窗口中间
                const x = 2.5 * game.enemyWidth + game.enemyWidth / 2;
                for(let i=0; i<5; i++) {
                    game.enemies.push(new Enemy(x, game.combatGridTopY + i * game.enemyHeight + game.enemyHeight / 2, 60, 60, 200));
                }
            },
            loop: [
                { type: 'log', text: '发射强力穿透弹' },
                { type: 'spawn_projectile', config: { damage: 20, pierce: 5 }, vel: {x: 0, y: -20} },
                { type: 'wait', frames: 120 }, { type: 'reset' }
            ]
        },
        {
            id: 'scatter', name: '散射', icon: '🔱', tags: ['物理', '分裂'],
            desc: '弹珠飞行时会向两侧分裂出小型子弹，扩大打击覆盖面。',
            setup: (game) => {
                // 统一尺寸 60x60，对齐网格 (中心 col: 2.5, row: 2; 周围 col: 0.5, 1.5, 3.5, 4.5, row: 1, 3) - 靠近窗口中间
                const w = game.enemyWidth;
                const h = game.enemyHeight;
                const top = game.combatGridTopY;
                game.enemies.push(new Enemy(2.5 * w + w/2, top + 2 * h + h/2, 60, 60, 1000));
                const positions = [
                    {c: 1.5, r: 1}, {c: 3.5, r: 1},
                    {c: 0.5, r: 2}, {c: 4.5, r: 2},
                    {c: 1.5, r: 3}, {c: 3.5, r: 3}
                ];
                positions.forEach(p => {
                    game.enemies.push(new Enemy(p.c * w + w/2, top + p.r * h + h/2, 60, 60, 100));
                });
            },
            loop: [
                { type: 'log', text: '发射分裂散射弹' },
                { type: 'spawn_projectile', config: { damage: 12, scatter: 8 }, vel: {x: 0, y: -15} },
                { type: 'wait', frames: 180 }, { type: 'reset' }
            ]
        },
        {
            id: 'cryo', name: '冰霜', icon: '❄️', tags: ['元素', '控制'],
            desc: '降低敌人温度。温度 < 0°C 时触发【易伤】，每降低 1°C 增加 0.5% 受到的伤害。达到 -100°C 时触发【冻结】，敌人将无法行动。',
            setup: (game) => { 
                // 统一尺寸 60x60，对齐网格 (col: 2.5, row: 1) - 靠近窗口中间
                const x = 2.5 * game.enemyWidth + game.enemyWidth / 2;
                const y = game.combatGridTopY + 1 * game.enemyHeight + game.enemyHeight / 2;
                const e = new Enemy(x, y, 60, 60, 2000);
                e.temp = -100; // 预设冻结
                game.enemies.push(e); 
            },
            loop: [
                { type: 'log', text: '目标已处于【冻结】状态' },
                { type: 'wait', frames: 60 },
                { type: 'log', text: '触发【易伤】(伤害大幅提升)' },
                { type: 'spawn_projectile', config: { damage: 100, cryo: 0 }, vel: {x: 0, y: -15} }, 
                { type: 'wait', frames: 120 }, { type: 'reset' }
            ]
        },
        {
            id: 'pyro', name: '火焰', icon: '🔥', tags: ['元素', '范围爆炸'],
            desc: '火弹命中会升温。达到 34°C 时，命中附带火伤（火属性层数 × 温度 / 200，至少 1 点才触发）。回合末达到 100°C 会灼烧，120°C 造成 15 点，200°C 造成 50 点，更高温度的增伤逐渐减少。持有余烬保险丝时，超过 200°C 的火弹命中还有机会引爆周围 120 范围，消耗 27% 热量。基础引爆率从 15% 升至 800°C 时的 90%。',
            setup: (game) => { 
                const w = game.enemyWidth;
                const h = game.enemyHeight;
                const top = game.combatGridTopY;
                // 中心目标 (col: 2.5, row: 1) - 靠近窗口中间
                game.enemies.push(new Enemy(2.5 * w + w/2, top + 1 * h + h/2, 60, 60, 1500)); 
                const positions = [
                    {c: 1.5, r: 0}, {c: 2.5, r: 0}, {c: 3.5, r: 0},
                    {c: 1.5, r: 1},                {c: 3.5, r: 1},
                    {c: 1.5, r: 2}, {c: 2.5, r: 2}, {c: 3.5, r: 2}
                ];
                positions.forEach(p => {
                    game.enemies.push(new Enemy(p.c * w + w/2, top + p.r * h + h/2, 60, 60, 300));
                });
            },
            loop: [
                { type: 'log', text: '第一步：施加火属性使其【燃烧】' },
                { type: 'spawn_projectile', config: { damage: 10, pyro: 600 }, vel: {x: 0, y: -15} },
                { type: 'wait', frames: 100 },
                { type: 'log', text: '第二步：击杀燃烧中的敌人触发爆炸' },
                { type: 'spawn_projectile', config: { damage: 2000 }, vel: {x: 0, y: -15} },
                { type: 'wait', frames: 150 }, { type: 'reset' }
            ]
        },
        {
            id: 'lightning', name: '闪电', icon: '⚡', tags: ['元素', '连锁'],
            desc: '命中时触发连锁闪电。闪电链可对重复敌人造成伤害，并对目标施加温度。基础连锁概率 15%，目标温度越低（冰冻状态）概率越高（最高 100%）。连锁伤害随次数递减，最多连锁 100 次。',
            setup: (game) => {
                const w = game.enemyWidth;
                const h = game.enemyHeight;
                const top = game.combatGridTopY;
                // 3x4 矩阵 (col: 1.5-3.5, row: 0-3) - 靠近窗口中间
                for(let r=0; r<4; r++) {
                    for(let c=1; c<4; c++) {
                        const e = new Enemy((c+0.5) * w + w/2, top + r * h + h/2, 60, 60, 500);
                        e.temp = -100; 
                        game.enemies.push(e);
                    }
                }
            },
            loop: [
                { type: 'log', text: '打击冻结目标 (启动无限连锁)' },
                { type: 'spawn_projectile', config: { damage: 15, lightning: 10 }, vel: {x: 0, y: -15} },
                { type: 'wait', frames: 300 }, { type: 'reset' }
            ]
        },
        {
            id: 'laser', name: '光球', icon: '🔦', tags: ['特殊', '瞬时'],
            desc: '直接发射激光束，瞬间对路径上的敌人造成伤害。激光可被护盾反射。',
            setup: (game) => {
                const w = game.enemyWidth;
                const h = game.enemyHeight;
                const top = game.combatGridTopY;
                // 2x3 矩阵 (col: 1.5, 3.5, row: 0-2) - 靠近窗口中间
                for(let i=0; i<6; i++) {
                    const col = i % 2 === 0 ? 1.5 : 3.5;
                    const row = Math.floor(i / 2);
                    game.enemies.push(new Enemy(col * w + w/2, top + row * h + h/2, 60, 60, 300));
                }
            },
            loop: [
                { type: 'log', text: '发射激光束' },
                { type: 'spawn_projectile', config: { damage: 40, laser: 10, isLaser: true }, vel: {x: 2, y: -15} },
                { type: 'wait', frames: 150 }, { type: 'reset' }
            ]
        },
        {
            id: 'venom', name: '毒素', icon: '☠️', tags: ['元素', '持续伤害'],
            desc: '命中敌人时叠加毒素层数。每次敌人行动开始前结算一次毒素伤害（每层 0.8 伤害 × 共鸣倍率）。冰冻状态下毒素暂停发作但保留层数，解冻当回合一次性结算；过热（≥100°C）时每回合结算 2 次。毒素持续伤害不受护盾减伤影响。',
            setup: (game) => {
                const w = game.enemyWidth;
                const h = game.enemyHeight;
                const top = game.combatGridTopY;
                game.enemies.push(new Enemy(2.5 * w + w/2, top + 1 * h + h/2, 60, 60, 1500));
            },
            loop: [
                { type: 'log', text: '叠加毒素层数' },
                { type: 'spawn_projectile', config: { damage: 5, venom: 6 }, vel: {x: 0, y: -15} },
                { type: 'wait', frames: 120 }, { type: 'reset' }
            ]
        },
        {
            id: 'overcharge', name: '超载', icon: '💥', tags: ['特殊', '范围'],
            desc: '子弹飞行中积累充能（弹跳 +1，穿透命中 +3）。代价：发射前弹跳 / 穿透减半（共鸣可降低削减）。子弹销毁时触发 范围爆炸：伤害 = 充能数 × 超载层数 × 基础伤害 × 0.3，半径 = 60 + 充能数 × 4。',
            setup: (game) => {
                const w = game.enemyWidth;
                const h = game.enemyHeight;
                const top = game.combatGridTopY;
                for (let r = 0; r < 3; r++) {
                    for (let c = 1; c < 4; c++) {
                        game.enemies.push(new Enemy((c+0.5) * w + w/2, top + r * h + h/2, 60, 60, 300));
                    }
                }
            },
            loop: [
                { type: 'log', text: '发射超载子弹（积累充能后爆炸）' },
                { type: 'spawn_projectile', config: { damage: 10, overcharge: 3, bounce: 4, pierce: 2 }, vel: {x: 2, y: -15} },
                { type: 'wait', frames: 240 }, { type: 'reset' }
            ]
        },
        {
            id: 'echo', name: '回响', icon: '🔁', tags: ['特殊', '分裂'],
            desc: '双阶段：研磨阶段，弹珠碰撞钉子时按概率生成虚影钉子（持续约 1 秒）。战斗阶段，子弹弹跳时按 25% + 回响层数×5% 概率向反方向镜像生成回响子弹，继承 50% 属性（向下取整）。',
            setup: (game) => {
                const w = game.enemyWidth;
                const h = game.enemyHeight;
                const top = game.combatGridTopY;
                game.enemies.push(new Enemy(2.5 * w + w/2, top + 2 * h + h/2, 60, 60, 1000));
            },
            loop: [
                { type: 'log', text: '发射带回响的弹跳子弹' },
                { type: 'spawn_projectile', config: { damage: 15, echo: 3, bounce: 6 }, vel: {x: 4, y: -15} },
                { type: 'wait', frames: 240 }, { type: 'reset' }
            ]
        },
        {
            id: 'wind', name: '风', icon: '🌪️', tags: ['特殊', '法阵'],
            desc: '在命中点生成风暴法阵，持续发射风刃攻击附近的敌人。',
            setup: (game) => { 
                // 统一尺寸 60x60，对齐网格 (col: 2.5, row: 1) - 靠近窗口中间
                const x = 2.5 * game.enemyWidth + game.enemyWidth / 2;
                const y = game.combatGridTopY + 1 * game.enemyHeight + game.enemyHeight / 2;
                game.enemies.push(new Enemy(x, y, 60, 60, 1000)); 
            },
            loop: [
                { type: 'spawn_projectile', config: { damage: 5, wind: 1, bounce: 4 }, vel: {x: 5, y: -15} },
                { type: 'wait', frames: 60 },
                { type: 'log', text: '风暴法阵持续攻击...' },
                { type: 'wait', frames: 180 }, { type: 'reset' }
            ]
        },
        {
            id: 'explosive', name: '爆破', icon: '🧨', tags: ['特殊', '范围'],
            desc: '接触敌人时引发剧烈爆炸，造成大范围伤害。',
            setup: (game) => {
                const w = game.enemyWidth;
                const y = game.combatGridTopY + 1 * game.enemyHeight + game.enemyHeight / 2;
                // 5列对齐 (col: 0.5-4.5, row: 1) - 靠近窗口中间
                for(let c=0; c<5; c++) {
                    game.enemies.push(new Enemy((c+0.5) * w + w/2, y, 60, 60, 100));
                }
            },
            loop: [
                { type: 'spawn_projectile', config: { damage: 30, explosive: true }, vel: {x: 0, y: -15} },
                { type: 'wait', frames: 120 }, { type: 'reset' }
            ]
        },
        {
            id: 'matryoshka', name: '套娃', icon: '🪆', tags: ['特殊', '连锁'],
            desc: '子弹消失时会分裂出下一颗子弹。演示：散射子弹分裂出散射火属性子弹。',
            setup: (game) => { 
                const w = game.enemyWidth;
                const h = game.enemyHeight;
                const top = game.combatGridTopY;
                // 中心目标 (col: 2.5, row: 0) - 靠近窗口中间
                game.enemies.push(new Enemy(2.5 * w + w/2, top + 0 * h + h/2, 60, 60, 1500)); 
                for(let c=0; c<4; c++) {
                    game.enemies.push(new Enemy((c+1) * w + w/2, top + 2 * h + h/2, 60, 60, 300));
                }
            },
            loop: [
                { type: 'log', text: '发射套娃弹 (散射->火散射)' },
                { type: 'spawn_projectile', config: { 
                    damage: 10, 
                    scatter: 3,
                    nestedPayload: { damage: 10, scatter: 5, pyro: 100 }
                }, vel: {x: 0, y: -15} },
                { type: 'wait', frames: 240 }, { type: 'reset' }
            ]
        }
    ]
};

const TRUTH_BOOK_CATEGORIES = [
    { id: 'boss', name: '首领机制', icon: '☠️', hint: '专属资源、破绽谱与狂暴变化' },
    { id: 'transcendent', name: '✦ 超凡子弹', icon: '✦', hint: '8大超凡形态 · 7种特殊传奇弹珠 · 阶位与特效预览' },
    { id: 'enemy_affix', name: '敌人词缀', icon: '◇', hint: '普通/精英敌人的行为规则' },
    { id: 'enemy_v2', name: '敌人基底', icon: '▣', hint: '多格敌人与专属形体' },
    { id: 'attribute', name: '属性百科', icon: '✦', hint: '弹药属性、元素反应与演示' },
    { id: 'skill', name: '主动技能', icon: '✨', hint: '四类来源、SP 消耗与效果' },
    { id: 'core', name: '核心机制', icon: '📘', hint: '充能、替换、保底与掉落' },
    { id: 'v154', name: '✦ 15.4 新机制', icon: '🧩', hint: '钉盘机构 · 技能联动 · 晶化敌人' },
    { id: 'campaign_v160', name: '📜 战役与地形', icon: '📜', hint: '100 关五幕 · 晶石地形 · 核心角色' }
];

// ==================== [Ver 15.1] 超凡子弹与特殊传奇弹珠全图鉴 ====================

const _transcendentThumbCache = new Map();

function buildTranscendentPreviewRecipe(entryOrKey, rankOrStacks = null) {
    const key = typeof entryOrKey === 'string'
        ? entryOrKey
        : (entryOrKey?.formKey || entryOrKey?.marbleKey || '');
    const rank = Math.max(1, Math.min(3, Math.floor(Number(rankOrStacks) || 3)));
    const stacks = Math.max(1, Math.min(5, Math.floor(Number(rankOrStacks) || resolveMarbleInnateStacks(key) || 3)));
    const tierOrder = ['common', 'rare', 'epic', 'legendary', 'transcendent'];
    const tierId = tierOrder[stacks - 1] || 'epic';

    switch (key) {
        case 'wind':
            return { damage: 6, bounce: 6, multicast: 1, _refine: { forms: { wind: { rank } } } };
        case 'sword':
            return { damage: 8, pierce: 5, multicast: 1, _refine: { forms: { sword: { rank } } } };
        case 'cluster':
            return { damage: 7, scatter: 4, multicast: 1, _refine: { forms: { cluster: { rank } } } };
        case 'solar':
            return { damage: 6, pyro: 7, _refine: { forms: { solar: { rank } } } };
        case 'permafrost':
            return { damage: 6, cryo: 7, _refine: { forms: { permafrost: { rank } } } };
        case 'tesla':
            return { damage: 6, lightning: 7, _refine: { forms: { tesla: { rank } } } };
        case 'plague':
            return { damage: 6, venom: 7, _refine: { forms: { plague: { rank } } } };
        case 'prism':
            return { damage: 6, pyro: 4, cryo: 4, lightning: 3, _refine: { forms: { prism: { rank } } } };
        case 'laser':
            return { damage: 4, laser: stacks, isLaser: true, bounce: 2, _marbleType: 'laser', _marbleRarity: tierId, innateStacks: stacks };
        case 'explosive':
            return { damage: 4 + stacks, explosive: stacks, pyro: 2, _marbleType: 'explosive', _marbleRarity: tierId, innateStacks: stacks };
        case 'rainbow':
            return { damage: 4, pyro: 2, cryo: 2, lightning: 2, bounce: 2, rainbow: true, _marbleType: 'rainbow', _marbleRarity: tierId, innateStacks: stacks };
        case 'matryoshka':
            return { damage: 4 + stacks, bounce: Math.max(2, stacks), echo: 1, isMatryoshka: true, nestedPayload: { damage: 6, pyro: 3, scatter: 2 }, _marbleType: 'matryoshka', _marbleRarity: tierId, innateStacks: stacks };
        case 'resonance':
            return { damage: 4 + stacks, echo: Math.max(1, Math.ceil(stacks / 2)), multicast: Math.min(3, stacks), _marbleType: 'resonance', _marbleRarity: tierId, innateStacks: stacks };
        case 'overcharge':
            return { damage: 4, overcharge: stacks, bounce: 3, pierce: 2, _marbleType: 'overcharge', _marbleRarity: tierId, innateStacks: stacks };
        case 'echo':
            return { damage: 4, echo: stacks, bounce: 4, _marbleType: 'echo', _marbleRarity: tierId, innateStacks: stacks };
        default:
            return { damage: 6, bounce: 3 };
    }
}

function renderCompositeAmmoThumbUrl(recipe, cacheKey, size = 44) {
    if (!recipe || typeof document === 'undefined' || typeof document.createElement !== 'function') return '';
    const fullKey = `${cacheKey}@${size}`;
    if (_transcendentThumbCache.has(fullKey)) return _transcendentThumbCache.get(fullKey);
    try {
        const c = document.createElement('canvas');
        if (!c || typeof c.getContext !== 'function' || typeof c.toDataURL !== 'function') return '';
        c.width = size;
        c.height = size;
        const ctx = c.getContext('2d');
        if (!ctx) return '';
        ctx.clearRect(0, 0, size, size);
        drawCompositeAmmo(ctx, recipe, {
            x: size / 2,
            y: size / 2,
            radius: Math.max(6, Math.round(size * 0.28)),
            angle: -Math.PI / 4,
            time: 0.65,
            animated: false,
        });
        const url = c.toDataURL();
        if (url && typeof url === 'string' && url.startsWith('data:image')) {
            _transcendentThumbCache.set(fullKey, url);
            return url;
        }
    } catch { /* headless fallback */ }
    return '';
}

function ensureTruthTranscendentCodexStyles() {
    if (typeof document === 'undefined' || !document.head || typeof document.createElement !== 'function') return;
    if (document.getElementById('truth-transcendent-codex-styles')) return;
    const style = document.createElement('style');
    style.id = 'truth-transcendent-codex-styles';
    style.textContent = `
        #truth-transcendent-card {
            margin-top: 10px;
            background: #0d121d;
            border: 1.5px solid #6e5529;
            padding: 10px;
            display: flex;
            flex-direction: column;
            gap: 8px;
            max-height: none;
            overflow: visible;
            box-shadow: inset 1px 1px 0 rgba(253, 233, 166, 0.12), inset -2px -2px 0 #07060c;
        }
        #truth-mobile-nav-bar {
            flex: 0 0 auto;
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 8px;
            padding: 7px 10px;
            background: #0c0e17;
            border-bottom: 1.5px solid #2b3549;
            z-index: 6;
        }
        #truth-mobile-back-btn {
            display: inline-flex;
            align-items: center;
            gap: 4px;
            min-height: 36px;
            padding: 0 11px;
            background: #241a09;
            border: 1.5px solid #d4a644;
            color: #fef3c7;
            font-size: 12px;
            font-weight: 900;
            cursor: pointer;
            white-space: nowrap;
            flex-shrink: 0;
        }
        #truth-mobile-back-btn:hover,
        #truth-mobile-back-btn:focus-visible {
            background: #35260e;
            border-color: #f4c856;
        }
        .truth-detail-pager {
            display: inline-flex;
            align-items: center;
            gap: 6px;
            margin-left: auto;
            min-width: 0;
        }
        .truth-pager-btn {
            display: inline-flex;
            align-items: center;
            justify-content: center;
            min-height: 32px;
            padding: 0 9px;
            background: #161d2e;
            border: 1px solid #4a576c;
            color: #f1f5f9;
            font-size: 11px;
            font-weight: 800;
            cursor: pointer;
            white-space: nowrap;
        }
        .truth-pager-btn:hover:not(:disabled) {
            background: #222c44;
            border-color: #94a3b8;
        }
        .truth-pager-btn:disabled {
            background: #101522;
            border-color: #2b3548;
            border-style: dashed;
            color: #94a3b8;
            opacity: 0.9;
            cursor: not-allowed;
        }
        .truth-pager-pos {
            font-size: 10.5px;
            font-weight: 800;
            color: #fde68a;
            font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
            white-space: nowrap;
        }
        #truth-content:not(.hidden) {
            display: flex !important;
            flex-direction: column !important;
            height: 100% !important;
            min-height: 0 !important;
            overflow: hidden !important;
        }
        #truth-content > .truth-detail-header,
        #truth-content > .truth-detail-head {
            flex: 0 0 auto !important;
            background: #111726 !important;
            border-bottom: 1px solid #263146;
            padding: 10px 12px !important;
            z-index: 4;
        }
        #truth-detail-scroll,
        #truth-detail-scroll-body,
        #truth-content .truth-detail-scroll-body {
            flex: 1 1 0;
            min-height: 0 !important;
            overflow-y: auto !important;
            overflow-x: hidden !important;
            overscroll-behavior-y: contain;
            -webkit-overflow-scrolling: touch;
            padding: 10px 12px 14px !important;
            background: #0b101b;
            border-bottom: 1px solid #1e293b;
        }
        #truth-content > .truth-demo-stage {
            flex: 1 1 0;
            min-height: 165px;
            position: relative;
            overflow: hidden;
            background: #020617;
        }
        @media (min-width: 900px) {
            #truth-mobile-back-btn {
                display: none !important;
            }
            #truth-mobile-nav-bar {
                padding: 5px 12px;
            }
            #truth-detail-scroll:not(:has(#truth-transcendent-card:not(.hidden))),
            #truth-detail-scroll-body:not(:has(#truth-transcendent-card:not(.hidden))) {
                flex: 0 1 auto;
                max-height: 46%;
            }
            #truth-detail-scroll:has(#truth-transcendent-card:not(.hidden)),
            #truth-detail-scroll-body:has(#truth-transcendent-card:not(.hidden)) {
                flex: 1 1 0;
                max-height: none;
            }
            #truth-content > .truth-demo-stage {
                flex: 1 1 0;
                min-height: 210px;
            }
            #truth-content:has(#truth-transcendent-card:not(.hidden)) > .truth-demo-stage {
                flex: 0 0 210px;
                min-height: 180px;
            }
        }
        @media (max-width: 899px) {
            #phase-truth-book:not(.is-detail-open) #truth-detail-panel {
                display: none !important;
            }
            #phase-truth-book:not(.is-detail-open) .truth-sidebar {
                display: flex !important;
                flex: 1 1 0 !important;
                width: 100% !important;
                height: 100% !important;
                max-height: none !important;
                min-height: 0 !important;
                overflow: hidden !important;
            }
            #phase-truth-book.is-detail-open .truth-sidebar {
                display: none !important;
            }
            #phase-truth-book.is-detail-open #truth-detail-panel {
                display: flex !important;
                flex: 1 1 0 !important;
                width: 100% !important;
                height: 100% !important;
                min-height: 0 !important;
                overflow: hidden !important;
            }
            #truth-content > .truth-detail-header,
            #truth-content > .truth-detail-head {
                padding: 8px 10px !important;
            }
            #truth-detail-scroll,
            #truth-detail-scroll-body,
            #truth-content .truth-detail-scroll-body {
                flex: 1 1 0 !important;
                max-height: none !important;
                min-height: 0 !important;
            }
            #truth-content > .truth-demo-stage {
                flex: 0 0 clamp(148px, 26dvh, 204px) !important;
                min-height: 144px !important;
                max-height: 210px !important;
                border-top: 1px solid #263146;
            }
            #truth-content.is-demo-focus > .truth-demo-stage {
                flex: 1 1 0 !important;
                min-height: 300px !important;
                max-height: none !important;
            }
        }
        #truth-content.is-demo-focus > .truth-demo-stage {
            flex: 1 1 0 !important;
            min-height: 300px !important;
            max-height: none !important;
        }
        #truth-transcendent-card.hidden { display: none !important; }
        .ttc-top-row {
            display: flex;
            align-items: stretch;
            gap: 10px;
        }
        .ttc-orb-stage {
            flex: 0 0 92px;
            display: flex;
            flex-direction: column;
            align-items: center;
            justify-content: center;
            gap: 5px;
            background: #070a12;
            border: 1.5px solid #a6823c;
            padding: 6px 4px;
            box-shadow: inset 0 0 14px rgba(212, 166, 68, 0.16);
        }
        #truth-orb-preview-canvas {
            width: 72px;
            height: 72px;
            display: block;
        }
        .ttc-orb-caption {
            font-size: 9px;
            font-weight: 800;
            color: #f3dfaa;
            letter-spacing: 0.04em;
            text-align: center;
            line-height: 1.15;
        }
        .ttc-rank-pills {
            display: flex;
            gap: 3px;
            justify-content: center;
            flex-wrap: wrap;
        }
        .ttc-rank-pill {
            min-width: 22px;
            height: 20px;
            padding: 0 5px;
            background: #141923;
            border: 1px solid #4a576c;
            color: #e2e8f0;
            font-size: 10px;
            font-weight: 900;
            cursor: pointer;
            line-height: 18px;
        }
        .ttc-rank-pill.is-active {
            background: #2b1f09;
            border-color: #f4c856;
            color: #fef3c7;
            box-shadow: 0 0 8px rgba(244, 200, 86, 0.35);
        }
        .ttc-summary-col {
            flex: 1 1 auto;
            min-width: 0;
            display: flex;
            flex-direction: column;
            gap: 6px;
        }
        .ttc-threshold-box {
            background: #161b26;
            border-left: 3px solid #d4a644;
            padding: 6px 8px;
            display: flex;
            flex-direction: column;
            gap: 3px;
        }
        .ttc-threshold-label {
            font-size: 10px;
            font-weight: 900;
            color: #fde9a6;
            letter-spacing: 0.03em;
        }
        .ttc-threshold-text {
            font-size: 11px;
            font-weight: 700;
            color: #f0f3f5;
            line-height: 1.38;
        }
        .ttc-meta-sub {
            font-size: 10px;
            color: #cbd5e1;
            line-height: 1.35;
        }
        .ttc-tiers-list {
            display: flex;
            flex-direction: column;
            gap: 5px;
        }
        .ttc-tier-row {
            display: flex;
            align-items: flex-start;
            gap: 8px;
            padding: 6px 8px;
            background: #121722;
            border: 1px solid #2b3342;
            transition: border-color 0.12s ease, background 0.12s ease;
        }
        .ttc-tier-row.is-active {
            background: #1d180d;
            border-color: #d4a644;
        }
        .ttc-tier-badge {
            flex: 0 0 auto;
            min-width: 38px;
            padding: 2px 6px;
            text-align: center;
            background: #1f2636;
            border: 1px solid #6e5529;
            color: #fde9a6;
            font-size: 10.5px;
            font-weight: 900;
            line-height: 1.3;
        }
        .ttc-tier-body {
            flex: 1 1 auto;
            min-width: 0;
            display: flex;
            flex-direction: column;
            gap: 2px;
        }
        .ttc-tier-head {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 6px;
            flex-wrap: wrap;
        }
        .ttc-tier-title {
            font-size: 11px;
            font-weight: 900;
            color: #f8fafc;
        }
        .ttc-tier-req {
            font-size: 10px;
            font-weight: 800;
            color: #fcd34d;
        }
        .ttc-tier-desc {
            font-size: 11px;
            color: #e2e8f0;
            line-height: 1.42;
        }
        .ttc-footer-chips {
            display: grid;
            grid-template-columns: repeat(2, minmax(0, 1fr));
            gap: 6px;
            padding-top: 4px;
            border-top: 1px solid #252e3f;
        }
        .ttc-kv-chip {
            background: #111622;
            border: 1px solid #2c3547;
            padding: 5px 7px;
            display: flex;
            flex-direction: column;
            gap: 2px;
        }
        .ttc-kv-chip.is-wide {
            grid-column: 1 / -1;
            border-color: #4f4024;
            background: #18140d;
        }
        .ttc-kv-k {
            font-size: 9.5px;
            font-weight: 900;
            color: #f3dfaa;
        }
        .ttc-kv-v {
            font-size: 10.5px;
            color: #e2e8f0;
            line-height: 1.36;
        }
        #phase-truth-book .truth-visual-card.is-transcendent-form {
            border-color: #a6823c !important;
        }
        #phase-truth-book .truth-visual-card.is-special-marble {
            border-color: #5b4d8a !important;
        }
        .recipe-transcendent-section {
            margin-bottom: 10px;
            padding-bottom: 8px;
            border-bottom: 1.5px solid #2e3748;
        }
        .recipe-transcendent-grid {
            display: grid;
            grid-template-columns: repeat(4, minmax(0, 1fr));
            gap: 5px;
        }
        .recipe-transcendent-tile {
            display: flex;
            flex-direction: column;
            align-items: center;
            justify-content: center;
            gap: 3px;
            padding: 6px 3px;
            background: #17140d !important;
            color: #f3dfaa !important;
            border: 1.5px solid #8a6a30 !important;
            border-radius: 0 !important;
            cursor: pointer;
            box-shadow: inset 1px 1px 0 rgba(253, 233, 166, 0.12), 1px 1px 0 #07060c;
        }
        .recipe-transcendent-tile:hover,
        .recipe-transcendent-tile:focus-visible {
            border-color: #f4c856 !important;
            background: #251d0e !important;
        }
        .recipe-transcendent-orb {
            width: 34px;
            height: 34px;
            display: flex;
            align-items: center;
            justify-content: center;
            background: #090c14;
            border: 1px solid #6e5529;
            border-radius: 999px;
        }
        .recipe-transcendent-orb img {
            width: 30px;
            height: 30px;
            object-fit: contain;
            display: block;
        }
        .recipe-transcendent-name {
            font-size: 10.5px;
            font-weight: 900;
            line-height: 1.15;
            white-space: nowrap;
        }
        .recipe-transcendent-sub {
            font-size: 9px;
            font-weight: 700;
            color: #cbd5e1;
            line-height: 1.1;
        }
        @media (max-width: 720px) {
            #truth-transcendent-card {
                max-height: none;
                overflow: visible;
            }
            .ttc-top-row {
                flex-direction: column;
            }
            .ttc-orb-stage {
                flex: 0 0 auto;
                flex-direction: row;
                justify-content: flex-start;
                padding: 6px 8px;
                gap: 10px;
            }
            .ttc-footer-chips {
                grid-template-columns: 1fr;
            }
            .recipe-transcendent-grid {
                grid-template-columns: repeat(4, minmax(0, 1fr));
            }
        }
        @media (prefers-reduced-motion: reduce) {
            .ttc-tier-row { transition: none; }
        }
    `;
    document.head.appendChild(style);
}

function buildTranscendentCodexEntries() {
    const basePct = Math.round((REFINE_BASE_CHANCE || 0.10) * 100);
    const pityPct = Math.round((REFINE_FAILURE_PITY_STEP || 0.15) * 100);
    const refundFrag = Number(REFINE_FAILURE_FRAGMENT_REFUND) || 3;
    const maxRun = Number(MAX_REFINE_PER_RUN) || 6;

    const relicNameByMarble = (marbleType, fallbackName) => {
        const hit = (RELIC_DB || []).find(r => r && r.effect === 'unlock_marble' && r.marbleType === marbleType);
        return hit ? `${hit.icon || ''}「${hit.name}」` : fallbackName;
    };

    // ── 子组 1：八大超凡精炼形态（动态读取 REFINEMENT_RECIPE_LIST / REFINEMENT_RECIPES） ──
    const FORM_PLAIN_GUIDE = {
        wind: {
            title: '疾风 · 几何风阵与聚怪',
            summary: '把高弹射子弹淬炼成超凡疾风态：完整保留 ≥2 层弹射与全部连射，每次弹跳都在落点种下青翠风锚。凑齐 4 枚锚点立刻按真实几何构型自动织出「蝴蝶双三角 / 飓风隧道 / 风暴核 / 大飓风」持续切风刃，高阶开启网格安全聚怪（绝不错格、绝不往下拉怪、不推 Boss）与 6 锚点终极超级风暴！',
            tags: ['超凡形态', '弹射系', '4/6锚风阵', '安全聚怪', '不锁连射'],
            coreTrait: '弹跳落风锚自动按几何构型成阵（蝴蝶双刃/飓风道/风暴核/大飓风）',
            bestSynergy: '弹性 + 连射 + 剧毒/熔核（先网格安全聚怪，再吃满范围传染与爆燃）',
            tierHeadlines: [
                '4 锚点几何风阵觉醒',
                '网格安全聚怪 + 减速 30%',
                '6 锚点超级飓风终阵',
            ],
            tierPlainDetails: [
                '每跳落 1 枚风锚（单发上限 4 锚），凑齐 4 锚立即按四角几何形状自动织出蝴蝶双三角、飓风隧道、风暴核或大飓风并高速切出风刃。',
                '单发锚点上限提升至 5 枚；风阵激活时对周围非 Boss 小怪发动「网格安全聚怪」有序拉拢到中心格位，并附带 30% 减速控制。',
                '单发锚点上限提升至 6 枚；集齐 6 锚织就全屏级「六锚超级飓风终阵」，强化范围风刃并在风阵收口时追加终结爆发。',
            ],
            setup: (game) => {
                const w = game.enemyWidth, h = game.enemyHeight, top = game.combatGridTopY;
                const coords = [
                    [1.5, 0], [2.5, 0], [3.5, 0],
                    [1.5, 1], [2.5, 1], [3.5, 1],
                ];
                coords.forEach(([c, r]) => {
                    game.enemies.push(new Enemy(c * w + w / 2, top + r * h + h / 2, 56, 56, 650));
                });
            },
            loop: [
                { type: 'log', text: 'Ⅰ阶：每次弹跳落青翠风锚，4 锚织出蝴蝶双刃/风道切风' },
                { type: 'wait', frames: 20 },
                { type: 'spawn_projectile', config: { damage: 14, bounce: 6, wind: 2, _refine: { forms: { wind: { rank: 1 } } } }, vel: { x: 4.5, y: -12 } },
                { type: 'wait', frames: 170 },
                { type: 'next_step' },
            ],
            demoSteps: [
                {
                    label: '① 4锚织阵',
                    caption: 'Ⅰ阶：每跳落风锚，凑齐 4 锚自动按几何构型切风刃',
                    rank: 1,
                    setup: (game) => {
                        const w = game.enemyWidth, h = game.enemyHeight, top = game.combatGridTopY;
                        [[1.5, 0], [2.5, 0], [3.5, 0], [1.5, 1], [3.5, 1]].forEach(([c, r]) => {
                            game.enemies.push(new Enemy(c * w + w / 2, top + r * h + h / 2, 56, 56, 650));
                        });
                    },
                    loop: [
                        { type: 'log', text: 'Ⅰ阶：弹跳落 4 锚自动织就几何风阵' },
                        { type: 'wait', frames: 18 },
                        { type: 'spawn_projectile', config: { damage: 14, bounce: 6, wind: 2, _refine: { forms: { wind: { rank: 1 } } } }, vel: { x: 4.5, y: -12 } },
                        { type: 'wait', frames: 175 },
                        { type: 'next_step' },
                    ],
                },
                {
                    label: '② 安全聚怪',
                    caption: 'Ⅱ阶：风阵激活触发「网格安全聚怪」拉拢小怪 + 30% 减速',
                    rank: 2,
                    setup: (game) => {
                        const w = game.enemyWidth, h = game.enemyHeight, top = game.combatGridTopY;
                        [[0.5, 0], [4.5, 0], [1.5, 1], [3.5, 1], [2.5, 2]].forEach(([c, r]) => {
                            game.enemies.push(new Enemy(c * w + w / 2, top + r * h + h / 2, 56, 56, 680));
                        });
                    },
                    loop: [
                        { type: 'log', text: 'Ⅱ阶：成阵安全聚怪并施加 30% 减速' },
                        { type: 'wait', frames: 18 },
                        { type: 'spawn_projectile', config: { damage: 14, bounce: 7, wind: 2, _refine: { forms: { wind: { rank: 2 } } } }, vel: { x: -3.8, y: -12 } },
                        { type: 'wait', frames: 180 },
                        { type: 'next_step' },
                    ],
                },
                {
                    label: '③ 6锚终阵',
                    caption: 'Ⅲ阶：单发上限升至 6 锚，织就全屏超级飓风与收口爆发',
                    rank: 3,
                    setup: (game) => {
                        const w = game.enemyWidth, h = game.enemyHeight, top = game.combatGridTopY;
                        [[1.0, 0], [2.5, 0], [4.0, 0], [1.5, 1], [3.5, 1], [2.5, 2]].forEach(([c, r]) => {
                            game.enemies.push(new Enemy(c * w + w / 2, top + r * h + h / 2, 56, 56, 750));
                        });
                    },
                    loop: [
                        { type: 'log', text: 'Ⅲ阶：6 锚超级飓风终阵全屏扫荡！' },
                        { type: 'wait', frames: 18 },
                        { type: 'spawn_projectile', config: { damage: 16, bounce: 8, wind: 3, _refine: { forms: { wind: { rank: 3 } } } }, vel: { x: 3.4, y: -12 } },
                        { type: 'wait', frames: 190 },
                        { type: 'next_step' },
                    ],
                },
            ],
        },
        sword: {
            title: '飞剑 · 母子剑群与万剑归宗',
            summary: '穿透系终极超凡形态（绝不锁连射！）。母剑每穿透一名敌人即召唤联结「子剑」悬停护航、同时挥出范围剑气斩，并令全屏子剑立刻锁敌俯冲集火斩击、叠印剑痕；Ⅱ 阶在母剑穿透轨线驻留 1.2 秒青白「剑气光墙」持续切割；Ⅲ 阶叠满 3 层剑痕清零引爆「万剑归宗」齐射，子剑无限追猎余敌！',
            tags: ['超凡形态', '穿透系', '母子剑群', '剑墙弹幕', '万剑归宗'],
            coreTrait: '母剑穿刺召子剑群 + 全屏锁敌俯冲斩击 + 驻场剑墙 + 万剑归宗齐射',
            bestSynergy: '穿透 + 连射 + 冰霜/增幅（冻结易伤下接万剑归宗瞬秒高血精英）',
            tierHeadlines: [
                '母剑穿刺召子剑 + 剑气斩',
                '1.2s 青白剑气光墙驻场切割',
                '3 剑痕引爆「万剑归宗」齐射',
            ],
            tierPlainDetails: [
                '母剑每穿透 1 名敌人就在现场召唤联结子剑并挥出剑气斩，全屏子剑自动锁敌俯冲斩击并叠加剑痕（触发 0.6× 剑痕斩）。',
                '母剑穿透轨线额外留下持续 1.2 秒的青白「剑气光墙」反复切割路径敌人，且母剑终结时会重置并唤醒全场子剑补刀。',
                '目标叠满 3 层剑痕时自动清零并引爆「万剑归宗」高伤齐射，同时召出额外汇聚子剑持续追猎场上残余敌人。',
            ],
            setup: (game) => {
                const w = game.enemyWidth, h = game.enemyHeight, top = game.combatGridTopY;
                for (let r = 0; r < 3; r++) {
                    game.enemies.push(new Enemy(2.5 * w + w / 2, top + r * h + h / 2, 56, 56, 550));
                }
            },
            loop: [
                { type: 'log', text: 'Ⅰ阶：母剑贯穿召子剑悬停 + 锁敌俯冲斩击' },
                { type: 'wait', frames: 18 },
                { type: 'spawn_projectile', config: { damage: 16, pierce: 5, flying_sword: 2, _refine: { forms: { sword: { rank: 1 } } } }, vel: { x: 0.2, y: -13.5 } },
                { type: 'wait', frames: 95 },
                { type: 'next_step' },
            ],
            demoSteps: [
                {
                    label: '① 母子剑群',
                    caption: 'Ⅰ阶：母剑每穿透 1 敌召出联结子剑，挥剑气并锁敌俯冲',
                    rank: 1,
                    setup: (game) => {
                        const w = game.enemyWidth, h = game.enemyHeight, top = game.combatGridTopY;
                        for (let r = 0; r < 3; r++) {
                            game.enemies.push(new Enemy(2.5 * w + w / 2, top + r * h + h / 2, 56, 56, 550));
                        }
                        game.enemies.push(new Enemy(1.5 * w + w / 2, top + 1 * h + h / 2, 56, 56, 450));
                    },
                    loop: [
                        { type: 'log', text: 'Ⅰ阶：母剑穿透召唤子剑，挥出范围剑气斩' },
                        { type: 'wait', frames: 12 },
                        { type: 'spawn_projectile', config: { damage: 16, pierce: 5, flying_sword: 2, _refine: { forms: { sword: { rank: 1 } } } }, vel: { x: 0.2, y: -13.5 } },
                        { type: 'wait', frames: 95 },
                        { type: 'next_step' },
                    ],
                },
                {
                    label: '② 剑气光墙',
                    caption: 'Ⅱ阶：穿透轨线驻留 1.2 秒青白剑气光墙持续切割',
                    rank: 2,
                    setup: (game) => {
                        const w = game.enemyWidth, h = game.enemyHeight, top = game.combatGridTopY;
                        for (let r = 0; r < 3; r++) {
                            game.enemies.push(new Enemy(2.5 * w + w / 2, top + r * h + h / 2, 56, 56, 650));
                        }
                        game.enemies.push(
                            new Enemy(1.5 * w + w / 2, top + 1 * h + h / 2, 56, 56, 480),
                            new Enemy(3.5 * w + w / 2, top + 1 * h + h / 2, 56, 56, 480),
                        );
                    },
                    loop: [
                        { type: 'log', text: 'Ⅱ阶：母剑轨线留驻 1.2s 青白剑气光墙' },
                        { type: 'wait', frames: 12 },
                        { type: 'spawn_projectile', config: { damage: 16, pierce: 6, flying_sword: 2, _refine: { forms: { sword: { rank: 2 } } } }, vel: { x: 0.3, y: -13.5 } },
                        { type: 'wait', frames: 95 },
                        { type: 'next_step' },
                    ],
                },
                {
                    label: '③ 万剑归宗',
                    caption: 'Ⅲ阶：叠满 3 层剑痕清零引爆「万剑归宗」齐射追猎',
                    rank: 3,
                    setup: (game) => {
                        const w = game.enemyWidth, h = game.enemyHeight, top = game.combatGridTopY;
                        const boss = new Enemy(2.5 * w + w / 2, top + 1 * h + h / 2, 62, 62, 1200);
                        boss.swordMarks = 2;
                        game.enemies.push(
                            boss,
                            new Enemy(2.5 * w + w / 2, top + 2 * h + h / 2, 56, 56, 520),
                            new Enemy(1.5 * w + w / 2, top + 0 * h + h / 2, 56, 56, 460),
                            new Enemy(3.5 * w + w / 2, top + 0 * h + h / 2, 56, 56, 460),
                        );
                    },
                    loop: [
                        { type: 'log', text: 'Ⅲ阶：剑痕满 3 层引爆万剑归宗全屏齐射！' },
                        { type: 'wait', frames: 12 },
                        { type: 'spawn_projectile', config: { damage: 18, pierce: 7, flying_sword: 3, _refine: { forms: { sword: { rank: 3 } } } }, vel: { x: 0, y: -13.5 } },
                        { type: 'wait', frames: 105 },
                        { type: 'next_step' },
                    ],
                },
            ],
        },
        cluster: {
            title: '集束星雨 · 扇形裂变与陨星雨',
            summary: '散射系专属超凡形态，把广面齐射升级成高命中爆裂星瀑。Ⅰ 阶首命中自动向后排扇形迸裂 2 枚高能子破片（绝不递归卡顿）；Ⅱ 阶散射与破片飞行自带温和「磁吸索敌」（偏角 ≤ ±12°），边缘弹不再放空；Ⅲ 阶发射 0.35 秒后自动向场上最密集敌列降下 3 道垂直「陨星雨」重击清列！',
            tags: ['超凡形态', '散射系', '二段裂变', '磁吸索敌', '陨星砸列'],
            coreTrait: '首击扇形裂变 + 飞行自动磁吸修正 + 锁定最密列降下 3 道陨星雨',
            bestSynergy: '散射 + 火焰/闪电/剧毒（破片与陨星雨全面放大元素铺场效率）',
            tierHeadlines: [
                '首击向后排扇形裂变 2 破片',
                '散射与破片飞行磁吸索敌',
                '最密敌列降下 3 道垂直陨星雨',
            ],
            tierPlainDetails: [
                '子弹首次命中敌人时，向敌人后排扇形迸裂出 2 枚高能子破片继续打击后排（带安全防递归保护，零卡顿）。',
                '所有散射弹体与裂变子破片在飞行中自动触发温和磁吸微转向（最大偏角 ±12°），显著提高清场命中率。',
                '发射后 0.35 秒自动扫描敌阵，向敌人最密集的一列天降 3 道垂直「陨星雨」造成爆发清列伤害。',
            ],
            setup: (game) => {
                const w = game.enemyWidth, h = game.enemyHeight, top = game.combatGridTopY;
                for (let r = 0; r < 3; r++) {
                    for (let c = 1; c <= 3; c++) {
                        game.enemies.push(new Enemy((c + 0.5) * w + w / 2, top + r * h + h / 2, 54, 54, 420));
                    }
                }
            },
            loop: [
                { type: 'log', text: 'Ⅰ阶：首击向后排扇形裂变 2 枚高能子破片' },
                { type: 'wait', frames: 18 },
                { type: 'spawn_projectile', config: { damage: 14, scatter: 3, _refine: { forms: { cluster: { rank: 1 } } } }, vel: { x: 0, y: -12 } },
                { type: 'wait', frames: 165 },
                { type: 'next_step' },
            ],
            demoSteps: [
                {
                    label: '① 扇形裂变',
                    caption: 'Ⅰ阶：命中前排瞬间向后排扇形迸裂 2 枚高能子破片',
                    rank: 1,
                    setup: (game) => {
                        const w = game.enemyWidth, h = game.enemyHeight, top = game.combatGridTopY;
                        game.enemies.push(new Enemy(2.5 * w + w / 2, top + 2 * h + h / 2, 56, 56, 360));
                        [[1.5, 0], [2.5, 0], [3.5, 0]].forEach(([c, r]) => {
                            game.enemies.push(new Enemy(c * w + w / 2, top + r * h + h / 2, 54, 54, 420));
                        });
                    },
                    loop: [
                        { type: 'log', text: 'Ⅰ阶：首击后向后排扇形裂变 2 破片' },
                        { type: 'wait', frames: 18 },
                        { type: 'spawn_projectile', config: { damage: 14, scatter: 3, _refine: { forms: { cluster: { rank: 1 } } } }, vel: { x: 0, y: -12 } },
                        { type: 'wait', frames: 165 },
                        { type: 'next_step' },
                    ],
                },
                {
                    label: '② 磁吸索敌',
                    caption: 'Ⅱ阶：飞行中触发 ±12° 温和磁吸修正，边缘斜射稳稳咬住目标',
                    rank: 2,
                    setup: (game) => {
                        const w = game.enemyWidth, h = game.enemyHeight, top = game.combatGridTopY;
                        [[1.2, 1], [3.8, 1], [2.5, 0]].forEach(([c, r]) => {
                            game.enemies.push(new Enemy(c * w + w / 2, top + r * h + h / 2, 56, 56, 460));
                        });
                    },
                    loop: [
                        { type: 'log', text: 'Ⅱ阶：偏角飞行自动磁吸修正咬向敌军' },
                        { type: 'wait', frames: 18 },
                        { type: 'spawn_projectile', config: { damage: 15, scatter: 4, _refine: { forms: { cluster: { rank: 2 } } } }, vel: { x: 3.4, y: -11.5 } },
                        { type: 'wait', frames: 170 },
                        { type: 'next_step' },
                    ],
                },
                {
                    label: '③ 陨星雨',
                    caption: 'Ⅲ阶：发射 0.35s 后锁定最密集敌列降下 3 道垂直陨星雨',
                    rank: 3,
                    setup: (game) => {
                        const w = game.enemyWidth, h = game.enemyHeight, top = game.combatGridTopY;
                        for (let r = 0; r < 3; r++) {
                            game.enemies.push(new Enemy(3.5 * w + w / 2, top + r * h + h / 2, 54, 54, 480));
                        }
                        game.enemies.push(new Enemy(1.5 * w + w / 2, top + 1 * h + h / 2, 54, 54, 400));
                    },
                    loop: [
                        { type: 'log', text: 'Ⅲ阶：锁定最密敌列降下 3 道垂直陨星雨！' },
                        { type: 'wait', frames: 18 },
                        { type: 'spawn_projectile', config: { damage: 16, scatter: 5, _refine: { forms: { cluster: { rank: 3 } } } }, vel: { x: 0, y: -12 } },
                        { type: 'wait', frames: 185 },
                        { type: 'next_step' },
                    ],
                },
            ],
        },
        solar: {
            title: '熔核 · 焦土炎狱与破盾热浪',
            summary: '四象升华·火之超凡形态，让火焰从单体升温质变为全场炎狱。Ⅰ 阶每次命中把敌格烧成持续 2 回合的「焦土格」，停留或新踩入的敌人持续吃火伤；Ⅱ 阶击杀过热（温度 ≥50°C）目标立刻引爆「十字火环」波及上下左右邻格；Ⅲ 阶火伤直接剥离 1 层护盾，并掀起全场「热浪波」清场！',
            tags: ['超凡形态', '火焰系', '焦土灼烧', '过热十字爆', '破盾热浪'],
            coreTrait: '命中留 2 回合焦土格 + 击杀过热十字爆 + 火伤剥盾并掀全场热浪',
            bestSynergy: '火焰 + 剧毒（过热令毒每回合结算 2 次）/ 散射（一发铺满焦土格）',
            tierHeadlines: [
                '灼刻 2 回合焦土格持续灼伤',
                '击杀过热目标引爆十字火环',
                '火伤剥离 1 层护盾 + 全场热浪',
            ],
            tierPlainDetails: [
                '火焰弹命中后在敌人所在格灼刻持续 2 回合的「焦土格」，只要敌军停留或下移踩入都会持续受到焦土灼烧伤害。',
                '击杀处于过热状态（温度 ≥50°C）的目标时，瞬间以目标为中心引爆「十字邻格火环」，炸伤并点燃上下左右四格敌军。',
                '火焰伤害可直接剥离目标 1 层护盾，并向全场释放炽热「热浪波」横扫所有残血与高防目标。',
            ],
            setup: (game) => {
                const w = game.enemyWidth, h = game.enemyHeight, top = game.combatGridTopY;
                game.enemies.push(
                    new Enemy(2.5 * w + w / 2, top + 1 * h + h / 2, 58, 58, 520),
                    new Enemy(1.5 * w + w / 2, top + 1 * h + h / 2, 56, 56, 400),
                );
            },
            loop: [
                { type: 'log', text: 'Ⅰ阶：命中在敌格灼刻 2 回合焦土格' },
                { type: 'wait', frames: 18 },
                { type: 'spawn_projectile', config: { damage: 28, pyro: 8, _refine: { forms: { solar: { rank: 1 } } } }, vel: { x: 0, y: -12 } },
                { type: 'wait', frames: 155 },
                { type: 'next_step' },
            ],
            demoSteps: [
                {
                    label: '① 焦土灼烧',
                    caption: 'Ⅰ阶：命中瞬间在敌格灼刻持续 2 回合的烈焰焦土格',
                    rank: 1,
                    setup: (game) => {
                        const w = game.enemyWidth, h = game.enemyHeight, top = game.combatGridTopY;
                        game.enemies.push(new Enemy(2.5 * w + w / 2, top + 1 * h + h / 2, 58, 58, 600));
                    },
                    loop: [
                        { type: 'log', text: 'Ⅰ阶：在命中格灼刻 2 回合焦土格持续灼伤' },
                        { type: 'wait', frames: 18 },
                        { type: 'spawn_projectile', config: { damage: 28, pyro: 8, _refine: { forms: { solar: { rank: 1 } } } }, vel: { x: 0, y: -12 } },
                        { type: 'wait', frames: 140 },
                        { type: 'next_step' },
                    ],
                },
                {
                    label: '② 过热十字爆',
                    caption: 'Ⅱ阶：击杀 ≥50°C 过热敌军，立刻向十字四邻格引爆火环',
                    rank: 2,
                    setup: (game) => {
                        const w = game.enemyWidth, h = game.enemyHeight, top = game.combatGridTopY;
                        const center = new Enemy(2.5 * w + w / 2, top + 1 * h + h / 2, 58, 58, 90, 400);
                        center.temp = 85;
                        game.enemies.push(center);
                        [[2.5, 0], [1.5, 1], [3.5, 1], [2.5, 2]].forEach(([c, r]) => {
                            game.enemies.push(new Enemy(c * w + w / 2, top + r * h + h / 2, 54, 54, 380));
                        });
                    },
                    loop: [
                        { type: 'log', text: 'Ⅱ阶：击杀过热核心，引爆十字邻格火环！' },
                        { type: 'wait', frames: 18 },
                        { type: 'spawn_projectile', config: { damage: 110, pyro: 10, _refine: { forms: { solar: { rank: 2 } } } }, vel: { x: 0, y: -12 } },
                        { type: 'wait', frames: 165 },
                        { type: 'next_step' },
                    ],
                },
                {
                    label: '③ 破盾热浪',
                    caption: 'Ⅲ阶：火伤直接剥离 1 层护盾并掀起全场热浪波横扫',
                    rank: 3,
                    setup: (game) => {
                        const w = game.enemyWidth, h = game.enemyHeight, top = game.combatGridTopY;
                        const guarded = new Enemy(2.5 * w + w / 2, top + 1 * h + h / 2, 58, 58, 500, 500, 'normal', ['shield']);
                        guarded.shieldCharges = 2;
                        game.enemies.push(
                            guarded,
                            new Enemy(1.5 * w + w / 2, top + 0 * h + h / 2, 54, 54, 240),
                            new Enemy(3.5 * w + w / 2, top + 0 * h + h / 2, 54, 54, 240),
                        );
                    },
                    loop: [
                        { type: 'log', text: 'Ⅲ阶：火伤剥离护盾 + 掀起全场热浪波！' },
                        { type: 'wait', frames: 18 },
                        { type: 'spawn_projectile', config: { damage: 45, pyro: 10, _refine: { forms: { solar: { rank: 3 } } } }, vel: { x: 0, y: -12 } },
                        { type: 'wait', frames: 170 },
                        { type: 'next_step' },
                    ],
                },
            ],
        },
        permafrost: {
            title: '冰棺 · 永冻冰柱与极寒斩杀',
            summary: '四象升华·冰之超凡形态，最强控场防线杀器。Ⅰ 阶命中冰冷/冻结目标自动向周围邻格溅射低温霜寒，加速全场冻结易伤；Ⅱ 阶击杀冻结目标会在原地立起持续 1 回合的实体「冰棱柱路障」，真正卡死同列后排敌人无法下移；Ⅲ 阶开启「极寒斩杀」，血量 <15% 的冻结非 Boss 瞬间碎冰秒杀（对 Boss 额外 5% 碎冰重伤）！',
            tags: ['超凡形态', '冰霜系', '霜寒溅射', '冰柱路障', '极寒斩杀'],
            coreTrait: '冻伤溅射扩散 + 击杀立冰棱柱实体卡路 + 低血冻结直接斩杀',
            bestSynergy: '冰霜 + 闪电（冻结拉满闪电链 100% 链跳）/ 穿透（纵列冻杀立冰柱）',
            tierHeadlines: [
                '命中冻冷目标向邻格溅射霜寒',
                '击杀冻结怪立 1 回合冰棱柱卡路',
                '极寒斩杀 <15% 冻结怪（Boss 5% 碎冰）',
            ],
            tierPlainDetails: [
                '命中已降温或冻结的目标时，自动向周围邻格溅射低温霜寒，群体叠加冰霜易伤并快速连锁冻结。',
                '击杀处于冻结状态的敌人后，在死亡格竖起持续 1 回合的剔透「冰棱柱路障」，硬性阻挡同列后排敌军下移推进。',
                '对血量低于 15% 的冻结非 Boss 直接触发「极寒斩杀」一击碎冰秒杀；对冻结 Boss 追加 5% 最大生命碎冰重伤。',
            ],
            setup: (game) => {
                const w = game.enemyWidth, h = game.enemyHeight, top = game.combatGridTopY;
                const center = new Enemy(2.5 * w + w / 2, top + 1 * h + h / 2, 58, 58, 420);
                center.temp = -100;
                game.enemies.push(
                    center,
                    new Enemy(1.5 * w + w / 2, top + 1 * h + h / 2, 54, 54, 400),
                    new Enemy(3.5 * w + w / 2, top + 1 * h + h / 2, 54, 54, 400),
                );
            },
            loop: [
                { type: 'log', text: 'Ⅰ阶：命中冰冷目标向邻格溅射低温霜寒' },
                { type: 'wait', frames: 18 },
                { type: 'spawn_projectile', config: { damage: 24, cryo: 8, _refine: { forms: { permafrost: { rank: 1 } } } }, vel: { x: 0, y: -12 } },
                { type: 'wait', frames: 155 },
                { type: 'next_step' },
            ],
            demoSteps: [
                {
                    label: '① 霜寒溅射',
                    caption: 'Ⅰ阶：命中冻结目标自动向左右邻格溅射低温霜寒',
                    rank: 1,
                    setup: (game) => {
                        const w = game.enemyWidth, h = game.enemyHeight, top = game.combatGridTopY;
                        const center = new Enemy(2.5 * w + w / 2, top + 1 * h + h / 2, 58, 58, 420);
                        center.temp = -100;
                        game.enemies.push(
                            center,
                            new Enemy(1.5 * w + w / 2, top + 1 * h + h / 2, 54, 54, 400),
                            new Enemy(3.5 * w + w / 2, top + 1 * h + h / 2, 54, 54, 400),
                        );
                    },
                    loop: [
                        { type: 'log', text: 'Ⅰ阶：命中冻结核心，霜寒向邻格连锁溅射' },
                        { type: 'wait', frames: 18 },
                        { type: 'spawn_projectile', config: { damage: 24, cryo: 8, _refine: { forms: { permafrost: { rank: 1 } } } }, vel: { x: 0, y: -12 } },
                        { type: 'wait', frames: 155 },
                        { type: 'next_step' },
                    ],
                },
                {
                    label: '② 冰柱卡路',
                    caption: 'Ⅱ阶：击杀冻结前排立起 1 回合实体「冰棱柱」卡死同列后排',
                    rank: 2,
                    setup: (game) => {
                        const w = game.enemyWidth, h = game.enemyHeight, top = game.combatGridTopY;
                        const front = new Enemy(2.5 * w + w / 2, top + 2 * h + h / 2, 58, 58, 70, 500);
                        front.temp = -100;
                        const back = new Enemy(2.5 * w + w / 2, top + 1 * h + h / 2, 58, 58, 450);
                        game.enemies.push(front, back);
                    },
                    loop: [
                        { type: 'log', text: 'Ⅱ阶：击杀冻结前排，原地立起冰棱柱卡住后排' },
                        { type: 'wait', frames: 18 },
                        { type: 'spawn_projectile', config: { damage: 95, cryo: 8, _refine: { forms: { permafrost: { rank: 2 } } } }, vel: { x: 0, y: -12 } },
                        { type: 'wait', frames: 165 },
                        { type: 'next_step' },
                    ],
                },
                {
                    label: '③ 极寒斩杀',
                    caption: 'Ⅲ阶：血量 <15% 的冻结非 Boss 瞬间触发「极寒斩杀」碎冰秒杀',
                    rank: 3,
                    setup: (game) => {
                        const w = game.enemyWidth, h = game.enemyHeight, top = game.combatGridTopY;
                        const lowFrozen = new Enemy(2.5 * w + w / 2, top + 1 * h + h / 2, 60, 60, 120, 1000);
                        lowFrozen.temp = -100;
                        game.enemies.push(lowFrozen);
                    },
                    loop: [
                        { type: 'log', text: 'Ⅲ阶：冻结残血触发极寒斩杀一击碎冰秒杀！' },
                        { type: 'wait', frames: 18 },
                        { type: 'spawn_projectile', config: { damage: 20, cryo: 8, _refine: { forms: { permafrost: { rank: 3 } } } }, vel: { x: 0, y: -12 } },
                        { type: 'wait', frames: 160 },
                        { type: 'next_step' },
                    ],
                },
            ],
        },
        tesla: {
            title: '磁暴 · 引雷针与高压电网',
            summary: '四象升华·雷之超凡形态，专克高血精英与护盾阵。Ⅰ 阶自动为场上血量最高的敌人插上持续 2 回合的「引雷针」，后续全队任何攻击命中他敌都会向引雷针导引连锁电弧（每发限 3 次）；Ⅱ 阶双引雷针之间自动结成「高压电网线」持续电击穿线敌人；Ⅲ 阶磁暴电弧直接剥离 1 层护盾！',
            tags: ['超凡形态', '闪电系', '引雷针导弧', '高压电网', '电弧破盾'],
            coreTrait: '高血挂引雷针全队导弧 + 双针结高压电网 + 电弧直接剥护盾',
            bestSynergy: '闪电 + 冰霜（冻结目标感电链跳率飙至 100%）/ 弹射（高频触发导弧）',
            tierHeadlines: [
                '高血目标挂 2 回合引雷针导弧',
                '双引雷针结成高压电网电击穿线敌',
                '磁暴电弧命中直接剥离 1 层护盾',
            ],
            tierPlainDetails: [
                '自动为场上血量最高的敌人挂上 2 回合「引雷针」标记；之后任何弹药击中其他敌人，都会向引雷针导引高能电弧（每发限 3 次）。',
                '当战场同时存在 2 名以上携带引雷针的敌人时，两针之间结成「高压电网线」，电击穿越或位于连线上的所有敌军。',
                '磁暴触发的电弧具备破盾特效，击中带护盾敌人可直接剥离 1 层护盾，瞬间瓦解厚盾精英与首领防线。',
            ],
            setup: (game) => {
                const w = game.enemyWidth, h = game.enemyHeight, top = game.combatGridTopY;
                const rod = new Enemy(3.5 * w + w / 2, top + 1 * h + h / 2, 58, 58, 900, 900);
                const left = new Enemy(1.5 * w + w / 2, top + 2 * h + h / 2, 54, 54, 420);
                game.enemies.push(rod, left);
            },
            loop: [
                { type: 'log', text: 'Ⅰ阶：高血怪挂引雷针，攻击他敌自动导引电弧' },
                { type: 'wait', frames: 18 },
                { type: 'spawn_projectile', config: { damage: 18, lightning: 8, bounce: 3, _refine: { forms: { tesla: { rank: 1 } } } }, vel: { x: -2.2, y: -12 } },
                { type: 'wait', frames: 165 },
                { type: 'next_step' },
            ],
            demoSteps: [
                {
                    label: '① 引雷导弧',
                    caption: 'Ⅰ阶：为最高血敌插上引雷针，攻击左侧小怪自动向其导弧',
                    rank: 1,
                    setup: (game) => {
                        const w = game.enemyWidth, h = game.enemyHeight, top = game.combatGridTopY;
                        const rod = new Enemy(3.5 * w + w / 2, top + 1 * h + h / 2, 58, 58, 900, 900);
                        const left = new Enemy(1.5 * w + w / 2, top + 2 * h + h / 2, 54, 54, 420);
                        game.enemies.push(rod, left);
                    },
                    loop: [
                        { type: 'log', text: 'Ⅰ阶：高血敌挂引雷针 → 击中他敌自动导弧' },
                        { type: 'wait', frames: 18 },
                        { type: 'spawn_projectile', config: { damage: 18, lightning: 8, bounce: 3, _refine: { forms: { tesla: { rank: 1 } } } }, vel: { x: -2.0, y: -12 } },
                        { type: 'wait', frames: 165 },
                        { type: 'next_step' },
                    ],
                },
                {
                    label: '② 高压电网',
                    caption: 'Ⅱ阶：两枚引雷针之间结成「高压电网线」持续电击穿线敌人',
                    rank: 2,
                    setup: (game) => {
                        const w = game.enemyWidth, h = game.enemyHeight, top = game.combatGridTopY;
                        const rodA = new Enemy(1.5 * w + w / 2, top + 1 * h + h / 2, 58, 58, 900, 900);
                        const mid = new Enemy(2.5 * w + w / 2, top + 1 * h + h / 2, 54, 54, 450);
                        const rodB = new Enemy(3.5 * w + w / 2, top + 1 * h + h / 2, 58, 58, 860, 860);
                        rodA.temp = -40;
                        rodB.temp = -40;
                        game.enemies.push(rodA, mid, rodB);
                    },
                    loop: [
                        { type: 'log', text: 'Ⅱ阶：双引雷针连线结成高压电网线！' },
                        { type: 'wait', frames: 18 },
                        { type: 'spawn_projectile', config: { damage: 18, lightning: 8, bounce: 4, _refine: { forms: { tesla: { rank: 2 } } } }, vel: { x: -2.0, y: -12 } },
                        { type: 'wait', frames: 45 },
                        { type: 'spawn_projectile', config: { damage: 18, lightning: 8, bounce: 4, _refine: { forms: { tesla: { rank: 2 } } } }, vel: { x: 2.0, y: -12 } },
                        { type: 'wait', frames: 145 },
                        { type: 'next_step' },
                    ],
                },
                {
                    label: '③ 电弧破盾',
                    caption: 'Ⅲ阶：磁暴触发的电弧直接剥离护盾敌军 1 层护盾',
                    rank: 3,
                    setup: (game) => {
                        const w = game.enemyWidth, h = game.enemyHeight, top = game.combatGridTopY;
                        const shieldRod = new Enemy(3.0 * w + w / 2, top + 1 * h + h / 2, 58, 58, 900, 900, 'elite', ['shield']);
                        shieldRod.shieldCharges = 2;
                        shieldRod.temp = -50;
                        const trigger = new Enemy(1.5 * w + w / 2, top + 2 * h + h / 2, 54, 54, 420);
                        game.enemies.push(shieldRod, trigger);
                    },
                    loop: [
                        { type: 'log', text: 'Ⅲ阶：磁暴电弧命中直接剥离 1 层护盾！' },
                        { type: 'wait', frames: 18 },
                        { type: 'spawn_projectile', config: { damage: 22, lightning: 9, bounce: 4, _refine: { forms: { tesla: { rank: 3 } } } }, vel: { x: -2.0, y: -12 } },
                        { type: 'wait', frames: 165 },
                        { type: 'next_step' },
                    ],
                },
            ],
        },
        plague: {
            title: '瘟疫 · 蚀骨传毒与毒囊爆裂',
            summary: '四象升华·毒之超凡形态，越打越致命的病毒滚雪球体系。Ⅰ 阶击杀中毒敌人时把 100% 剩余毒层无损传染给上下左右十字邻格（叠层永不浪费）；Ⅱ 阶敌人行动时提前额外结算一次毒伤并直接蚀穿 1 层护盾/护甲；Ⅲ 阶引爆全场所有中毒敌人身上的「毒囊」，按软上限瞬间收割全屏！',
            tags: ['超凡形态', '剧毒系', '100%传毒', '提前跳毒蚀盾', '全场爆囊'],
            coreTrait: '死亡 100% 毒层十字传染 + 行动提前跳毒蚀盾 + 全场毒囊爆发引爆',
            bestSynergy: '剧毒 + 火焰（过热令毒每回合结算 2 次）/ 疾风（安全聚怪拉满十字传毒）',
            tierHeadlines: [
                '击杀 100% 剩余毒层十字传染',
                '敌军行动提前跳毒 + 蚀穿 1 层盾/甲',
                '引爆全场毒囊结算爆发毒伤',
            ],
            tierPlainDetails: [
                '击杀携带毒素的目标时，将其身上 100% 的剩余毒层完整传染给上下左右十字邻格的所有敌军，高额毒层滚雪球扩散。',
                '敌军回合行动时额外提前触发一次毒伤结算，并且无视减伤直接蚀穿 1 层护盾或护甲，专治铁桶阵。',
                '触发终阶「全场毒囊引爆」，一次性引燃战场上所有敌人的累积毒层，按软上限瞬间造成毁灭性范围毒爆。',
            ],
            setup: (game) => {
                const w = game.enemyWidth, h = game.enemyHeight, top = game.combatGridTopY;
                const center = new Enemy(2.5 * w + w / 2, top + 1 * h + h / 2, 58, 58, 70, 400);
                center.venomStacks = 14;
                game.enemies.push(center);
                [[2.5, 0], [1.5, 1], [3.5, 1], [2.5, 2]].forEach(([c, r]) => {
                    const n = new Enemy(c * w + w / 2, top + r * h + h / 2, 54, 54, 420);
                    n.venomStacks = 4;
                    game.enemies.push(n);
                });
            },
            loop: [
                { type: 'log', text: 'Ⅰ阶：击杀高毒核心，100% 剩余毒层十字传染' },
                { type: 'wait', frames: 18 },
                { type: 'spawn_projectile', config: { damage: 85, venom: 8, _refine: { forms: { plague: { rank: 1 } } } }, vel: { x: 0, y: -12 } },
                { type: 'wait', frames: 165 },
                { type: 'next_step' },
            ],
            demoSteps: [
                {
                    label: '① 十字传毒',
                    caption: 'Ⅰ阶：击杀高毒敌人，100% 剩余毒层无损传染至十字邻格',
                    rank: 1,
                    setup: (game) => {
                        const w = game.enemyWidth, h = game.enemyHeight, top = game.combatGridTopY;
                        const center = new Enemy(2.5 * w + w / 2, top + 1 * h + h / 2, 58, 58, 70, 400);
                        center.venomStacks = 14;
                        game.enemies.push(center);
                        [[2.5, 0], [1.5, 1], [3.5, 1], [2.5, 2]].forEach(([c, r]) => {
                            const n = new Enemy(c * w + w / 2, top + r * h + h / 2, 54, 54, 420);
                            n.venomStacks = 3;
                            game.enemies.push(n);
                        });
                    },
                    loop: [
                        { type: 'log', text: 'Ⅰ阶：击杀中心毒源，100% 毒层向四邻扩散' },
                        { type: 'wait', frames: 18 },
                        { type: 'spawn_projectile', config: { damage: 85, venom: 8, _refine: { forms: { plague: { rank: 1 } } } }, vel: { x: 0, y: -12 } },
                        { type: 'wait', frames: 160 },
                        { type: 'next_step' },
                    ],
                },
                {
                    label: '② 提前蚀盾',
                    caption: 'Ⅱ阶：敌军回合行动时额外提前跳毒并蚀穿 1 层护盾',
                    rank: 2,
                    setup: (game) => {
                        const w = game.enemyWidth, h = game.enemyHeight, top = game.combatGridTopY;
                        const shielded = new Enemy(2.5 * w + w / 2, top + 1 * h + h / 2, 58, 58, 500, 500, 'normal', ['shield']);
                        shielded.shieldCharges = 2;
                        shielded.venomStacks = 10;
                        game.enemies.push(shielded);
                    },
                    loop: [
                        { type: 'log', text: 'Ⅱ阶：命中挂瘟疫，敌军行动前提前跳毒蚀盾' },
                        { type: 'wait', frames: 18 },
                        { type: 'spawn_projectile', config: { damage: 24, venom: 8, _refine: { forms: { plague: { rank: 2 } } } }, vel: { x: 0, y: -12 } },
                        { type: 'wait', frames: 55 },
                        { type: 'enemy_turn', targetIdx: 0 },
                        { type: 'wait', frames: 115 },
                        { type: 'next_step' },
                    ],
                },
                {
                    label: '③ 全场爆囊',
                    caption: 'Ⅲ阶：引爆全场所有中毒目标毒囊，按软上限瞬间收割',
                    rank: 3,
                    setup: (game) => {
                        const w = game.enemyWidth, h = game.enemyHeight, top = game.combatGridTopY;
                        [[1.5, 0], [2.5, 0], [3.5, 0], [1.5, 1], [2.5, 1], [3.5, 1]].forEach(([c, r]) => {
                            const n = new Enemy(c * w + w / 2, top + r * h + h / 2, 54, 54, 420);
                            n.venomStacks = 12;
                            game.enemies.push(n);
                        });
                    },
                    loop: [
                        { type: 'log', text: 'Ⅲ阶：引爆全场毒囊，全屏毒素同时炸裂！' },
                        { type: 'wait', frames: 18 },
                        { type: 'spawn_projectile', config: { damage: 30, venom: 10, _refine: { forms: { plague: { rank: 3 } } } }, vel: { x: 0, y: -12 } },
                        { type: 'wait', frames: 165 },
                        { type: 'next_step' },
                    ],
                },
            ],
        },
        prism: {
            title: '棱镜反应核 · 强制反应与全谱折射',
            summary: '多元素混修流派专属超凡核（仅统计火/冰/雷/毒 ≥2 种元素，绝不消耗散射！）。Ⅰ 阶同帧强制引爆弹内多种元素的反应加成（热震 / 超导 / 燃爆 / 电蚀），杂色弹不再分散刮痧；Ⅱ 阶命中 Boss 时自动按首领当前破绽谱补齐 +1 层破绽属性；Ⅲ 阶向至多 2 名邻近敌军折射「全光谱光束」同步扩散元素！',
            tags: ['超凡形态', '多元素混修', '强制反应', '自动补破绽', '全谱折射'],
            coreTrait: '同帧强触元素反应 + 命中 Boss 自动补破绽 + 双折射全光谱扩散',
            bestSynergy: '火+冰 / 冰+雷 / 火+毒 等任意 ≥2 元素混修 + 激光/穿透/七彩棱镜珠',
            tierHeadlines: [
                '同帧强制触发多元素组合反应',
                '命中 Boss 自动补齐 +1 层破绽属性',
                '向至多 2 名邻敌折射全光谱光束',
            ],
            tierPlainDetails: [
                '子弹内只要混有 ≥2 种元素（火/冰/雷/毒），命中瞬间同帧强制触发热震、超导、燃爆或电蚀等组合反应加成，且绝不吃散射。',
                '命中任意首领（Boss）时，自动读取 Boss 当前破绽谱并为其补齐 +1 层破绽属性，大幅提速破绽击破与充能。',
                '命中后向至多 2 名邻近敌军折射「全光谱光束」，同步扩散弹内所有元素状态与反应伤害。',
            ],
            setup: (game) => {
                const w = game.enemyWidth, h = game.enemyHeight, top = game.combatGridTopY;
                game.enemies.push(
                    new Enemy(2.5 * w + w / 2, top + 1 * h + h / 2, 60, 60, 750),
                );
            },
            loop: [
                { type: 'log', text: 'Ⅰ阶：混装多元素同帧强制触发热震/超导反应' },
                { type: 'wait', frames: 18 },
                { type: 'spawn_projectile', config: { damage: 16, pyro: 4, cryo: 4, lightning: 3, _refine: { forms: { prism: { rank: 1 } } } }, vel: { x: 0, y: -12 } },
                { type: 'wait', frames: 155 },
                { type: 'next_step' },
            ],
            demoSteps: [
                {
                    label: '① 强制反应',
                    caption: 'Ⅰ阶：弹内 ≥2 种元素同帧强制引爆热震 / 超导 / 燃爆反应',
                    rank: 1,
                    setup: (game) => {
                        const w = game.enemyWidth, h = game.enemyHeight, top = game.combatGridTopY;
                        game.enemies.push(new Enemy(2.5 * w + w / 2, top + 1 * h + h / 2, 62, 62, 850));
                    },
                    loop: [
                        { type: 'log', text: 'Ⅰ阶：火+冰+雷同帧强制引爆组合反应！' },
                        { type: 'wait', frames: 18 },
                        { type: 'spawn_projectile', config: { damage: 18, pyro: 5, cryo: 5, lightning: 4, _refine: { forms: { prism: { rank: 1 } } } }, vel: { x: 0, y: -12 } },
                        { type: 'wait', frames: 155 },
                        { type: 'next_step' },
                    ],
                },
                {
                    label: '② Boss补破绽',
                    caption: 'Ⅱ阶：命中首领自动读取其破绽谱并补齐 +1 层破绽属性',
                    rank: 2,
                    setup: (game) => {
                        const w = game.enemyWidth, h = game.enemyHeight, top = game.combatGridTopY;
                        const boss = new Enemy(2.5 * w + w / 2, top + 1 * h + h / 2, 68, 68, 1600, 1600, 'boss');
                        boss.bossType = 'ignis';
                        boss.weaknessTypes = ['pierce', 'pyro'];
                        boss.weaknessProgress = { pierce: 0, pyro: 0 };
                        game.enemies.push(boss);
                    },
                    loop: [
                        { type: 'log', text: 'Ⅱ阶：命中首领自动补齐 +1 层破绽属性！' },
                        { type: 'wait', frames: 18 },
                        { type: 'spawn_projectile', config: { damage: 20, pyro: 4, cryo: 4, _refine: { forms: { prism: { rank: 2 } } } }, vel: { x: 0, y: -12 } },
                        { type: 'wait', frames: 160 },
                        { type: 'next_step' },
                    ],
                },
                {
                    label: '③ 全谱折射',
                    caption: 'Ⅲ阶：命中后向至多 2 名邻近敌军折射「全光谱光束」扩散元素',
                    rank: 3,
                    setup: (game) => {
                        const w = game.enemyWidth, h = game.enemyHeight, top = game.combatGridTopY;
                        game.enemies.push(
                            new Enemy(2.5 * w + w / 2, top + 1 * h + h / 2, 58, 58, 750),
                            new Enemy(1.2 * w + w / 2, top + 1 * h + h / 2, 54, 54, 480),
                            new Enemy(3.8 * w + w / 2, top + 1 * h + h / 2, 54, 54, 480),
                        );
                    },
                    loop: [
                        { type: 'log', text: 'Ⅲ阶：向邻近 2 敌折射全光谱光束同步扩散！' },
                        { type: 'wait', frames: 18 },
                        { type: 'spawn_projectile', config: { damage: 18, pyro: 4, cryo: 4, lightning: 4, _refine: { forms: { prism: { rank: 3 } } } }, vel: { x: 0, y: -12 } },
                        { type: 'wait', frames: 165 },
                        { type: 'next_step' },
                    ],
                },
            ],
        },
    };

    const refinedEntries = (REFINEMENT_RECIPE_LIST || []).map((def) => {
        const key = def.formKey;
        const guide = FORM_PLAIN_GUIDE[key] || {};
        const t1 = def.tiers?.[1] || {};
        const t2 = def.tiers?.[2] || {};
        const t3 = def.tiers?.[3] || {};
        const tiers = [t1, t2, t3].map((t, idx) => ({
            rank: idx + 1,
            roman: ROMAN_RANKS[idx + 1] || String(idx + 1),
            minReq: t.minReq,
            fullReq: t.fullReq,
            cost: t.cost,
            floor: t.floor ?? def.floor ?? 1,
            reqText: `${def.sourceLabel} ≥${t.minReq} 层起（${t.fullReq} 层 100%）· 耗 ${t.cost} 层`,
            headline: guide.tierHeadlines?.[idx] || `${def.name}${ROMAN_RANKS[idx + 1]}`,
            detail: guide.tierPlainDetails?.[idx] || t.effect || def.gainSummary,
            rawEffect: t.effect || '',
        }));

        const thresholdBanner = `${def.sourceLabel} ≥ ${t1.minReq} / ${t2.minReq} / ${t3.minReq} 层即可在熔炉/弹药库「超凡淬火」中觉醒 Ⅰ / Ⅱ / Ⅲ 阶（${t1.fullReq} / ${t2.fullReq} / ${t3.fullReq} 层达 100% 必成）`;
        const costLine = `${def.costSummary} · 起点成功率 ${basePct}%，淬火微裂仅损 1 层且永久垫刀 +${pityPct}% 并返 ${refundFrag} 碎片（单局上限 ${maxRun} 次）`;
        const contractNote = '不锁连射（保留全部连发数） · 换弹至多降 1 阶传承（Ⅲ→Ⅱ / Ⅱ→Ⅱ / Ⅰ→Ⅰ） · R3 首炼券免费 100% 觉醒 Ⅰ 阶';

        const plainContent = `${guide.summary || def.desc} 【门槛】${def.requireSummary}；${def.costSummary}。`
            + ` Ⅰ阶：${tiers[0].detail} Ⅱ阶：${tiers[1].detail} Ⅲ阶：${tiers[2].detail}`;

        return {
            id: `truth_transcendent_${key}`,
            categoryId: 'transcendent',
            subGroup: 'refined_form',
            formKey: key,
            title: guide.title || `${def.name} · ${def.shortName}`,
            shortTitle: def.name,
            icon: def.icon,
            kitIconId: `refine:${key}`,
            accentColor: def.color,
            tags: guide.tags || ['超凡形态', `${def.sourceLabel}系`, '不锁连射'],
            content: plainContent,
            previewRecipe: buildTranscendentPreviewRecipe(key, 3),
            buildPreviewRecipe: (rk) => buildTranscendentPreviewRecipe(key, rk),
            transcendentCard: {
                kind: 'refined_form',
                formKey: key,
                accentColor: def.color,
                thresholdTitle: `🔥 淬火门槛（${def.sourceLabel}系）`,
                thresholdBanner,
                costLine,
                tiers,
                coreTrait: guide.coreTrait || def.gainSummary,
                bestSynergy: guide.bestSynergy || `${def.sourceLabel} + 连射/多元素联动`,
                contractNote,
            },
            setup: guide.setup,
            loop: guide.loop || [
                { type: 'log', text: `${def.name}：${def.gainSummary}` },
                { type: 'wait', frames: 120 },
                { type: 'reset' },
            ],
            demoSteps: guide.demoSteps || null,
        };
    });

    // ── 子组 2：七大特殊 / 传奇弹珠全图鉴（动态同步 MARBLE_DEFAULT_PROFILE_BY_TYPE 与 RELIC_DB） ──
    const SPECIAL_MARBLE_SPECS = [
        {
            key: 'laser',
            title: '激光弹珠 · 瞬时折射光束',
            shortTitle: '激光弹珠',
            icon: '🔦',
            accentColor: '#38bdf8',
            tags: ['传奇弹珠', '瞬时贯通', '护盾反射', '持续照射'],
            summary: '发射零飞行延迟的瞬时高能激光束，直接贯穿整条路径上的所有敌人！连射层数会自动合并为单道持续高频照射光束，且命中护盾或高弹性层数时会触发连锁光束折射（单发上限 14 次折射），绝不惧怕地形遮挡。',
            obtain: `① 拾取传奇遗物 ${relicNameByMarble('laser', '「聚焦透镜」')} 解锁入分馏仪 40 球池；② 第 6 回合起研磨钉盘底部「窄奖励分栏」可随机直接爆出激光胚珠；③ 倍率熔炉把激光副弹合入高元素主弹可继承激光光束特性！`,
            synergy: '激光 + 棱镜反应核 / 冰霜+闪电（瞬时全线触发多元素反应与护盾反射）+ 弹性（拉高光束折射概率至 80%）',
            innateDesc: '自带 1–5 层「激光」强度（普通1 / 稀有2 / 史诗3 / 传说4 / 超凡奇迹5层），直接计入配方编译，默认传奇品阶起步即自带 4 层高能激光！',
            coreTrait: '瞬时直线贯通 + 连射合并持续高频照射 + 护盾/高弹射触发连锁折射',
            setup: (game) => {
                const w = game.enemyWidth, h = game.enemyHeight, top = game.combatGridTopY;
                for (let r = 0; r < 3; r++) {
                    game.enemies.push(new Enemy(2.5 * w + w / 2, top + r * h + h / 2, 56, 56, 420));
                }
            },
            loop: [
                { type: 'log', text: '发射传奇激光弹：零延迟瞬时贯通整列敌人！' },
                { type: 'wait', frames: 18 },
                { type: 'spawn_projectile', config: { damage: 32, laser: 4, isLaser: true, bounce: 2 }, vel: { x: 0.1, y: -12 } },
                { type: 'wait', frames: 150 },
                { type: 'next_step' },
            ],
            demoSteps: [
                {
                    label: '① 瞬时贯通',
                    caption: '效果 1/2：零飞行延迟瞬时直线激光，直接贯通整列敌人',
                    setup: (game) => {
                        const w = game.enemyWidth, h = game.enemyHeight, top = game.combatGridTopY;
                        for (let r = 0; r < 3; r++) {
                            game.enemies.push(new Enemy(2.5 * w + w / 2, top + r * h + h / 2, 56, 56, 460));
                        }
                    },
                    loop: [
                        { type: 'log', text: '效果 1/2：零延迟直线贯通整列！' },
                        { type: 'wait', frames: 18 },
                        { type: 'spawn_projectile', config: { damage: 32, laser: 4, isLaser: true }, vel: { x: 0, y: -12 } },
                        { type: 'wait', frames: 145 },
                        { type: 'next_step' },
                    ],
                },
                {
                    label: '② 护盾折射',
                    caption: '效果 2/2：命中护盾/高弹射目标触发光束折射二次扫荡',
                    setup: (game) => {
                        const w = game.enemyWidth, h = game.enemyHeight, top = game.combatGridTopY;
                        const s = new Enemy(2.5 * w + w / 2, top + 1 * h + h / 2, 58, 58, 520, 520, 'normal', ['shield']);
                        s.shieldCharges = 2;
                        game.enemies.push(
                            s,
                            new Enemy(1.5 * w + w / 2, top + 0 * h + h / 2, 54, 54, 380),
                            new Enemy(3.5 * w + w / 2, top + 0 * h + h / 2, 54, 54, 380),
                        );
                    },
                    loop: [
                        { type: 'log', text: '效果 2/2：激光命中护盾触发连锁折射！' },
                        { type: 'wait', frames: 18 },
                        { type: 'spawn_projectile', config: { damage: 30, laser: 4, isLaser: true, bounce: 5 }, vel: { x: 0.25, y: -12 } },
                        { type: 'wait', frames: 155 },
                        { type: 'next_step' },
                    ],
                },
            ],
        },
        {
            key: 'explosive',
            title: '爆破弹珠 · 高压熔岩轰爆',
            shortTitle: '爆破弹珠',
            icon: '🧨',
            accentColor: '#f97316',
            tags: ['史诗弹珠', '范围轰炸', '清群利器', '自带增伤'],
            summary: '球体内封存高压熔岩裂核，接触首名敌人瞬间引爆大范围冲击波，把原本单体撞击变成整排群体轰炸！自带爆破标记与额外增伤层数，清剿密集分身怪群与杂兵波次效率极高。',
            obtain: `① 拾取遗物 ${relicNameByMarble('explosive', '「高爆火药」')} 解锁入分馏仪池；② 第 4 回合起钉盘底部「窄奖励分栏」高权重产出爆破胚珠；③ 倍率熔炉合入散射/熔核主弹实现全屏炮火覆盖。`,
            synergy: '爆破 + 集束星雨（破片落地连环炸）/ 熔核（高温焦土叠加爆破清群）/ 穿透（穿一排炸一排）',
            innateDesc: '自带 1–5 层品阶强度：首层点亮「爆破」核心特性，第 2–5 层全部转为实打实的「伤害增幅」层数（默认史诗 3 层 = 爆破 + 2 层增幅）！',
            coreTrait: '命中即刻触发大范围高压轰爆，高品阶附带额外基础增幅层数',
            setup: (game) => {
                const w = game.enemyWidth, top = game.combatGridTopY;
                const y = top + 1 * game.enemyHeight + game.enemyHeight / 2;
                for (let c = 0; c < 5; c++) {
                    game.enemies.push(new Enemy((c + 0.5) * w + w / 2, y, 54, 54, 180));
                }
            },
            loop: [
                { type: 'log', text: '发射爆破弹珠：命中瞬间引爆整排范围冲击波！' },
                { type: 'wait', frames: 18 },
                { type: 'spawn_projectile', config: { damage: 34, explosive: 3, pyro: 2 }, vel: { x: 0, y: -12 } },
                { type: 'wait', frames: 150 },
                { type: 'next_step' },
            ],
            demoSteps: [
                {
                    label: '① 范围轰爆',
                    caption: '效果 1/2：命中首名敌人瞬间引爆大范围熔岩冲击波',
                    setup: (game) => {
                        const w = game.enemyWidth, top = game.combatGridTopY;
                        const y = top + 1 * game.enemyHeight + game.enemyHeight / 2;
                        for (let c = 0; c < 5; c++) {
                            game.enemies.push(new Enemy((c + 0.5) * w + w / 2, y, 54, 54, 220));
                        }
                    },
                    loop: [
                        { type: 'log', text: '效果 1/2：单发轰爆波及整排密集敌群！' },
                        { type: 'wait', frames: 18 },
                        { type: 'spawn_projectile', config: { damage: 36, explosive: 3, pyro: 2 }, vel: { x: 0, y: -12 } },
                        { type: 'wait', frames: 145 },
                        { type: 'next_step' },
                    ],
                },
                {
                    label: '② 增幅清群',
                    caption: '效果 2/2：第 2–5 层品阶全转为伤害增幅，高伤连炸清屏',
                    setup: (game) => {
                        const w = game.enemyWidth, h = game.enemyHeight, top = game.combatGridTopY;
                        for (let r = 0; r < 2; r++) {
                            for (let c = 1; c <= 3; c++) {
                                game.enemies.push(new Enemy((c + 0.5) * w + w / 2, top + r * h + h / 2, 54, 54, 260));
                            }
                        }
                    },
                    loop: [
                        { type: 'log', text: '效果 2/2：高阶爆破+增幅层数引爆双排怪群！' },
                        { type: 'wait', frames: 18 },
                        { type: 'spawn_projectile', config: { damage: 48, explosive: 5, pyro: 4 }, vel: { x: 0.4, y: -12 } },
                        { type: 'wait', frames: 155 },
                        { type: 'next_step' },
                    ],
                },
            ],
        },
        {
            key: 'rainbow',
            title: '七彩棱镜弹珠 · 虹彩分裂全谱',
            shortTitle: '七彩棱镜',
            icon: '🌈',
            accentColor: '#fde68a',
            tags: ['传奇弹珠', '研磨分裂', '多元素自带', '棱镜核最佳胚'],
            summary: '研磨与构筑双料神器！在钉盘研磨撞击属性钉时会触发「虹彩分裂」，化作多枚彩虹碎片同时狂吃全盘属性；同时自身自带「火→冰→雷→弹→穿」全谱属性层数，是淬炼「🌈 棱镜反应核」最快成型的顶级胚珠！',
            obtain: `① 拾取传奇遗物 ${relicNameByMarble('rainbow', '「七彩棱镜」')} 立即解锁入分馏仪 40 球池；② 奇迹金珠（2.5% 出货）亦可直接跃迁为 5 层超凡品阶；③ 在倍率熔炉作为副弹可一次性注入多种元素！`,
            synergy: '七彩棱镜 + 棱镜反应核（一步凑齐 ≥2 种元素直达满额 100% 淬火）/ 连射槽（一次研磨多元素齐飞）',
            innateDesc: '自带 1–5 层按「火 → 冰 → 雷 → 弹射 → 穿透」顺序依次叠加（默认传奇 4 层 = 1火+1冰+1雷+1弹射；5 层超凡全谱齐备）！',
            coreTrait: '研磨期虹彩分裂狂扫钉盘 + 天然多元素自带，一键直通棱镜反应核',
            setup: (game) => {
                const w = game.enemyWidth, h = game.enemyHeight, top = game.combatGridTopY;
                for (let c = 1; c <= 3; c++) {
                    game.enemies.push(new Enemy((c + 0.5) * w + w / 2, top + 1 * h + h / 2, 56, 56, 480));
                }
            },
            loop: [
                { type: 'log', text: '发射七彩棱镜弹：天然融合火/冰/雷/弹，触发全谱反应' },
                { type: 'wait', frames: 18 },
                { type: 'spawn_projectile', config: { damage: 16, pyro: 3, cryo: 3, lightning: 3, bounce: 3, rainbow: true }, vel: { x: 1.5, y: -12 } },
                { type: 'wait', frames: 155 },
                { type: 'next_step' },
            ],
            demoSteps: [
                {
                    label: '① 全谱多元素',
                    caption: '效果 1/2：自带火+冰+雷+弹全谱属性，单发同时挂多重元素状态',
                    setup: (game) => {
                        const w = game.enemyWidth, h = game.enemyHeight, top = game.combatGridTopY;
                        for (let c = 1; c <= 3; c++) {
                            game.enemies.push(new Enemy((c + 0.5) * w + w / 2, top + 1 * h + h / 2, 56, 56, 520));
                        }
                    },
                    loop: [
                        { type: 'log', text: '效果 1/2：一弹齐带火/冰/雷/弹全谱层数！' },
                        { type: 'wait', frames: 18 },
                        { type: 'spawn_projectile', config: { damage: 18, pyro: 3, cryo: 3, lightning: 3, bounce: 3, rainbow: true }, vel: { x: 1.2, y: -12 } },
                        { type: 'wait', frames: 155 },
                        { type: 'next_step' },
                    ],
                },
                {
                    label: '② 连续元素反应',
                    caption: '效果 2/2：弹跳期间连续在多个敌人身上引爆冰火雷交叉反应',
                    setup: (game) => {
                        const w = game.enemyWidth, h = game.enemyHeight, top = game.combatGridTopY;
                        [[1.5, 0], [3.5, 0], [2.5, 1], [1.5, 2], [3.5, 2]].forEach(([c, r]) => {
                            game.enemies.push(new Enemy(c * w + w / 2, top + r * h + h / 2, 54, 54, 480));
                        });
                    },
                    loop: [
                        { type: 'log', text: '效果 2/2：高弹射穿梭敌阵连续引爆反应！' },
                        { type: 'wait', frames: 18 },
                        { type: 'spawn_projectile', config: { damage: 18, pyro: 4, cryo: 4, lightning: 4, bounce: 6, pierce: 2, rainbow: true }, vel: { x: -2.2, y: -12 } },
                        { type: 'wait', frames: 175 },
                        { type: 'next_step' },
                    ],
                },
            ],
        },
        {
            key: 'matryoshka',
            title: '套娃弹珠 · 嵌套连环出弹',
            shortTitle: '套娃弹珠',
            icon: '🪆',
            accentColor: '#d946ef',
            tags: ['传奇弹珠', '亡语分裂', '二段弹匣', '自带弹伤响'],
            summary: '母弹在战场消耗完弹跳/穿透销毁的瞬间，会立刻原地分裂放出内嵌的「下一颗子子弹」（完整继承第二颗子弹的伤害与全部元素/散射特效）！等于把一发炮弹变成两段接力打击，极大拉长输出时间窗口。',
            obtain: `① 拾取传奇遗物 ${relicNameByMarble('matryoshka', '「俄罗斯套娃」')} 解锁入分馏仪池；② 在工坊研磨或倍率熔炉中为母弹装配高爆发子载荷，打造「先清前排→再爆后排」双段连招！`,
            synergy: '套娃 + 散射/熔核/超载（外层穿进敌阵后，内层在怪堆正中央原地炸开散射火球！）',
            innateDesc: '除嵌套分裂特质外，自带 1–5 层「弹射 / 增幅 / 弹射 / 增幅 / 回响」组合（默认传奇 4 层 = 2弹射 + 2增幅；5 层超凡再加 1 回响）！',
            coreTrait: '母弹销毁原地弹出完整二段子子弹，把前排推进变成腹地爆破',
            setup: (game) => {
                const w = game.enemyWidth, h = game.enemyHeight, top = game.combatGridTopY;
                game.enemies.push(new Enemy(2.5 * w + w / 2, top + 0 * h + h / 2, 58, 58, 900));
                for (let c = 1; c <= 3; c++) {
                    game.enemies.push(new Enemy((c + 0.5) * w + w / 2, top + 2 * h + h / 2, 56, 56, 360));
                }
            },
            loop: [
                { type: 'log', text: '发射套娃弹：母弹耗尽后原地弹出火散射内嵌子子弹！' },
                { type: 'wait', frames: 18 },
                { type: 'spawn_projectile', config: { damage: 12, bounce: 1, isMatryoshka: true, nestedPayload: { damage: 16, scatter: 4, pyro: 6 } }, vel: { x: 0, y: -12 } },
                { type: 'wait', frames: 185 },
                { type: 'next_step' },
            ],
            demoSteps: [
                {
                    label: '① 母弹压制',
                    caption: '效果 1/2：外层母弹自带弹射与增幅，先切入敌阵打满前排碰撞',
                    setup: (game) => {
                        const w = game.enemyWidth, h = game.enemyHeight, top = game.combatGridTopY;
                        for (let c = 1; c <= 3; c++) {
                            game.enemies.push(new Enemy((c + 0.5) * w + w / 2, top + 2 * h + h / 2, 56, 56, 460));
                        }
                    },
                    loop: [
                        { type: 'log', text: '效果 1/2：母弹先行弹射撞击前排消耗弹跳次数' },
                        { type: 'wait', frames: 18 },
                        { type: 'spawn_projectile', config: { damage: 14, bounce: 3, isMatryoshka: true, nestedPayload: { damage: 16, scatter: 3, pyro: 5 } }, vel: { x: 1.5, y: -12 } },
                        { type: 'wait', frames: 165 },
                        { type: 'next_step' },
                    ],
                },
                {
                    label: '② 原地弹子弹',
                    caption: '效果 2/2：母弹销毁瞬间在怪堆中央原地弹出完整二段火散射子弹',
                    setup: (game) => {
                        const w = game.enemyWidth, h = game.enemyHeight, top = game.combatGridTopY;
                        [[1.5, 0], [2.5, 0], [3.5, 0], [2.5, 2]].forEach(([c, r]) => {
                            game.enemies.push(new Enemy(c * w + w / 2, top + r * h + h / 2, 56, 56, 380));
                        });
                    },
                    loop: [
                        { type: 'log', text: '效果 2/2：母弹耗尽，原地释放内嵌二段火散射子弹！' },
                        { type: 'wait', frames: 18 },
                        { type: 'spawn_projectile', config: { damage: 12, bounce: 0, isMatryoshka: true, nestedPayload: { damage: 18, scatter: 5, pyro: 7 } }, vel: { x: 0, y: -12 } },
                        { type: 'wait', frames: 180 },
                        { type: 'next_step' },
                    ],
                },
            ],
        },
        {
            key: 'resonance',
            title: '共鸣弹珠 · 双倍蓄能连射引擎',
            shortTitle: '共鸣弹珠',
            icon: '🔔',
            accentColor: '#fbbf24',
            tags: ['史诗弹珠', '高速连射', '双倍蓄能珠', '自带响伤'],
            summary: '钉盘研磨阶段的超级连射发动机！每次撞击钉子时都有高概率额外迸出 1–2 颗次级共鸣能量微粒回流蓄能，飞速冲破连射阈值、叠出恐怖的多连发炮弹；同时自带回响与增幅层数，让每发连射都厚重有力。',
            obtain: `① 拾取遗物 ${relicNameByMarble('resonance', '「群星闪烁」')} 解锁入分馏仪池；② 在钉盘搭配密集钉板模块或连射槽，单颗共鸣珠就能刷出 ×3~×5 连发神弹！`,
            synergy: '共鸣 + 疾风/飞剑超凡（超凡完全不锁连射！多连发疾风与飞剑瞬间铺满全屏风阵和万剑）',
            innateDesc: '自带 1–5 层「回响 / 增幅」交替叠加（默认史诗 3 层 = 2回响 + 1增幅；5 层超凡达 3回响 + 2增幅）！',
            coreTrait: '研磨碰钉额外迸发双倍蓄能微粒，全游最快叠出高连射弹药',
            setup: (game) => {
                const w = game.enemyWidth, h = game.enemyHeight, top = game.combatGridTopY;
                for (let c = 1; c <= 3; c++) {
                    game.enemies.push(new Enemy((c + 0.5) * w + w / 2, top + 1 * h + h / 2, 56, 56, 550));
                }
            },
            loop: [
                { type: 'log', text: '发射共鸣连射弹：高频 3 连发倾斜火力！' },
                { type: 'wait', frames: 18 },
                { type: 'spawn_projectile', config: { damage: 14, echo: 2, bounce: 3 }, vel: { x: -1.6, y: -12 } },
                { type: 'wait', frames: 16 },
                { type: 'spawn_projectile', config: { damage: 14, echo: 2, bounce: 3 }, vel: { x: 0, y: -12 } },
                { type: 'wait', frames: 16 },
                { type: 'spawn_projectile', config: { damage: 14, echo: 2, bounce: 3 }, vel: { x: 1.6, y: -12 } },
                { type: 'wait', frames: 145 },
                { type: 'next_step' },
            ],
            demoSteps: [
                {
                    label: '① 高频连射',
                    caption: '效果 1/2：快速蓄出 ×3~×5 高连发弹匣，连续倾泻火力',
                    setup: (game) => {
                        const w = game.enemyWidth, h = game.enemyHeight, top = game.combatGridTopY;
                        for (let c = 1; c <= 3; c++) {
                            game.enemies.push(new Enemy((c + 0.5) * w + w / 2, top + 1 * h + h / 2, 56, 56, 620));
                        }
                    },
                    loop: [
                        { type: 'log', text: '效果 1/2：连续 3 发齐射倾泻高额火力！' },
                        { type: 'wait', frames: 18 },
                        { type: 'spawn_projectile', config: { damage: 15, bounce: 2 }, vel: { x: -1.4, y: -12 } },
                        { type: 'wait', frames: 15 },
                        { type: 'spawn_projectile', config: { damage: 15, bounce: 2 }, vel: { x: 0, y: -12 } },
                        { type: 'wait', frames: 15 },
                        { type: 'spawn_projectile', config: { damage: 15, bounce: 2 }, vel: { x: 1.4, y: -12 } },
                        { type: 'wait', frames: 145 },
                        { type: 'next_step' },
                    ],
                },
                {
                    label: '② 回响双压制',
                    caption: '效果 2/2：自带回响+增幅层数，每发连射弹跳均可分裂镜像弹',
                    setup: (game) => {
                        const w = game.enemyWidth, h = game.enemyHeight, top = game.combatGridTopY;
                        [[1.5, 1], [3.5, 1], [2.5, 0]].forEach(([c, r]) => {
                            game.enemies.push(new Enemy(c * w + w / 2, top + r * h + h / 2, 56, 56, 680));
                        });
                    },
                    loop: [
                        { type: 'log', text: '效果 2/2：共鸣多连发 + 回响分裂叠加满屏弹幕！' },
                        { type: 'wait', frames: 18 },
                        { type: 'spawn_projectile', config: { damage: 16, echo: 4, bounce: 4 }, vel: { x: -1.2, y: -12 } },
                        { type: 'wait', frames: 20 },
                        { type: 'spawn_projectile', config: { damage: 16, echo: 4, bounce: 4 }, vel: { x: 1.2, y: -12 } },
                        { type: 'wait', frames: 160 },
                        { type: 'next_step' },
                    ],
                },
            ],
        },
        {
            key: 'overcharge',
            title: '超载弹珠 · 弹穿蓄能终结爆',
            shortTitle: '超载弹珠',
            icon: '⚡',
            accentColor: '#60a5fa',
            tags: ['史诗弹珠', '飞行蓄能', '销毁核爆', '弹穿联动'],
            summary: '越弹越穿越狂暴的蓄能核弹！发射前会将弹跳/穿透减半作为蓄能代价，但飞行中每次弹跳 +1 充能、每次穿透 +3 充能；子弹销毁瞬间引爆巨型电浆冲击波（伤害 = 充能 × 超载层数 × 基础伤 × 0.3，半径随充能暴涨）！',
            obtain: `① 第 5 回合起钉盘底部「窄奖励分栏」专属产出超载胚珠；② 研磨收集超载属性钉或通过倍率熔炉合入高穿透/高弹射主弹，一发终结整屏怪群！`,
            synergy: '超载 + 穿透（每次穿透 +3 充能，叠能最快！）+ 飞剑/疾风超凡（高机动高命中攒爆表充能）',
            innateDesc: '自带 1–5 层「超载」层数直接计入爆炸倍率公式（默认史诗 3 层起步，5 层超凡直接放大核爆系数至 1.5× 基础伤/每点充能）！',
            coreTrait: '飞行弹跳(+1)/穿透(+3)狂攒充能，销毁瞬间引爆超大半径电浆核爆',
            setup: (game) => {
                const w = game.enemyWidth, h = game.enemyHeight, top = game.combatGridTopY;
                for (let r = 0; r < 3; r++) {
                    for (let c = 1; c <= 3; c++) {
                        game.enemies.push(new Enemy((c + 0.5) * w + w / 2, top + r * h + h / 2, 54, 54, 340));
                    }
                }
            },
            loop: [
                { type: 'log', text: '发射超载弹：弹跳(+1)与穿透(+3)狂攒充能...' },
                { type: 'wait', frames: 18 },
                { type: 'spawn_projectile', config: { damage: 14, overcharge: 4, bounce: 3, pierce: 2 }, vel: { x: 2.0, y: -12 } },
                { type: 'wait', frames: 175 },
                { type: 'next_step' },
            ],
            demoSteps: [
                {
                    label: '① 弹穿攒能',
                    caption: '效果 1/2：飞行中每次弹跳 +1 充能、每次穿透 +3 充能不断蓄压',
                    setup: (game) => {
                        const w = game.enemyWidth, h = game.enemyHeight, top = game.combatGridTopY;
                        for (let r = 0; r < 3; r++) {
                            game.enemies.push(new Enemy(2.5 * w + w / 2, top + r * h + h / 2, 56, 56, 480));
                        }
                    },
                    loop: [
                        { type: 'log', text: '效果 1/2：连续穿透纵列 (+3/次) 飞速拉高超载充能！' },
                        { type: 'wait', frames: 18 },
                        { type: 'spawn_projectile', config: { damage: 14, overcharge: 4, pierce: 4, bounce: 1 }, vel: { x: 0.2, y: -12 } },
                        { type: 'wait', frames: 165 },
                        { type: 'next_step' },
                    ],
                },
                {
                    label: '② 销毁核爆',
                    caption: '效果 2/2：弹跳/穿透耗尽销毁瞬间，引爆超大半径电浆核爆',
                    setup: (game) => {
                        const w = game.enemyWidth, h = game.enemyHeight, top = game.combatGridTopY;
                        for (let r = 0; r < 3; r++) {
                            for (let c = 1; c <= 3; c++) {
                                game.enemies.push(new Enemy((c + 0.5) * w + w / 2, top + r * h + h / 2, 54, 54, 240));
                            }
                        }
                    },
                    loop: [
                        { type: 'log', text: '效果 2/2：蓄能后销毁引爆全屏电浆冲击波！' },
                        { type: 'wait', frames: 18 },
                        { type: 'spawn_projectile', config: { damage: 18, overcharge: 5, bounce: 2, pierce: 2 }, vel: { x: 1.6, y: -12 } },
                        { type: 'wait', frames: 180 },
                        { type: 'next_step' },
                    ],
                },
            ],
        },
        {
            key: 'echo',
            title: '回响弹珠 · 虚影钉盘与镜像弹',
            shortTitle: '回响弹珠',
            icon: '🔁',
            accentColor: '#cbd5e1',
            tags: ['史诗弹珠', '双阶段特效', '虚影分身', '镜像弹幕'],
            summary: '研磨与战斗双阶段发力的分身魔术珠！研磨期撞击属性钉有概率原地分裂出双球并生成持续 1 秒的「虚影钉子」多刷一轮属性；战斗期每次弹跳按「25% + 回响层数×5%」向反方向镜像吐出继承 50% 属性的回响子弹！',
            obtain: `① 拾取遗物 ${relicNameByMarble('echo', '「回响潮涌」')} 解锁入分馏仪池；② 在钉盘收集回响属性钉或在倍率熔炉中与高弹性/疾风主弹合炼，轻松打出漫天镜像弹海！`,
            synergy: '回响 + 疾风超凡（镜像弹也能弹跳铺场）/ 磁暴（高频镜像弹疯狂触发引雷针导弧）',
            innateDesc: '自带 1–5 层「回响」层数（默认史诗 3 层起步 = 战斗单次弹跳 40% 镜像分裂率；5 层超凡高达 50% 镜像分裂率）！',
            coreTrait: '研磨生虚影钉+分球刷属性，战斗每次弹跳按概率反方向镜像吐出子弹',
            setup: (game) => {
                const w = game.enemyWidth, h = game.enemyHeight, top = game.combatGridTopY;
                game.enemies.push(
                    new Enemy(2.5 * w + w / 2, top + 1 * h + h / 2, 58, 58, 800),
                    new Enemy(1.5 * w + w / 2, top + 2 * h + h / 2, 56, 56, 520),
                    new Enemy(3.5 * w + w / 2, top + 2 * h + h / 2, 56, 56, 520),
                );
            },
            loop: [
                { type: 'log', text: '发射回响弹：弹跳触发反向镜像分裂，弹幕指数扩张' },
                { type: 'wait', frames: 18 },
                { type: 'spawn_projectile', config: { damage: 14, echo: 5, bounce: 5 }, vel: { x: 2.8, y: -12 } },
                { type: 'wait', frames: 175 },
                { type: 'next_step' },
            ],
            demoSteps: [
                {
                    label: '① 反向镜像弹',
                    caption: '效果 1/2：每次弹跳按 25%+回响×5% 向反方向吐出 50% 属性镜像弹',
                    setup: (game) => {
                        const w = game.enemyWidth, h = game.enemyHeight, top = game.combatGridTopY;
                        game.enemies.push(
                            new Enemy(2.5 * w + w / 2, top + 1 * h + h / 2, 58, 58, 800),
                            new Enemy(1.5 * w + w / 2, top + 2 * h + h / 2, 54, 54, 520),
                            new Enemy(3.5 * w + w / 2, top + 2 * h + h / 2, 54, 54, 520),
                        );
                    },
                    loop: [
                        { type: 'log', text: '效果 1/2：弹跳瞬间向反方向镜像吐出分裂弹！' },
                        { type: 'wait', frames: 18 },
                        { type: 'spawn_projectile', config: { damage: 14, echo: 5, bounce: 5 }, vel: { x: 2.6, y: -12 } },
                        { type: 'wait', frames: 175 },
                        { type: 'next_step' },
                    ],
                },
                {
                    label: '② 镜像弹海',
                    caption: '效果 2/2：高弹性配合 5 层回响在密集敌阵中迅速扩张成漫天弹海',
                    setup: (game) => {
                        const w = game.enemyWidth, h = game.enemyHeight, top = game.combatGridTopY;
                        [[1.5, 0], [3.5, 0], [2.5, 1], [1.5, 2], [3.5, 2]].forEach(([c, r]) => {
                            game.enemies.push(new Enemy(c * w + w / 2, top + r * h + h / 2, 54, 54, 650));
                        });
                    },
                    loop: [
                        { type: 'log', text: '效果 2/2：多发高弹射回响在怪群内折射扩张弹海！' },
                        { type: 'wait', frames: 18 },
                        { type: 'spawn_projectile', config: { damage: 14, echo: 5, bounce: 7 }, vel: { x: -2.4, y: -12 } },
                        { type: 'wait', frames: 185 },
                        { type: 'next_step' },
                    ],
                },
            ],
        },
    ];

    const specialMarbleEntries = SPECIAL_MARBLE_SPECS.map((spec) => {
        const profile = MARBLE_DEFAULT_PROFILE_BY_TYPE[spec.key] || { rarity: 'epic', innateStacks: 3 };
        const tierSpec = MARBLE_TIER_SPEC[profile.rarity] || MARBLE_TIER_SPEC.epic;
        const defaultStacks = resolveMarbleInnateStacks(spec.key);
        const collectedPreview = getMarbleInnateCollected(spec.key, defaultStacks);
        const tiers = [
            {
                rank: 1,
                roman: '1–5层',
                reqText: `默认 ${tierSpec.label}（${defaultStacks} 层起步）`,
                headline: '自带 1–5 层对应属性规则',
                detail: `${spec.innateDesc}（全站通用品阶：普通1层 / 稀有2层 / 史诗3层 / 传说4层 / 超凡奇迹5层，直接写入初始编译层数，当前默认编译 ${collectedPreview.length || defaultStacks} 项）。`,
            },
            {
                rank: 2,
                roman: '获取',
                reqText: '分馏仪 / 遗物 / 熔炉',
                headline: '如何获得此特殊弹珠',
                detail: spec.obtain,
            },
            {
                rank: 3,
                roman: '连招',
                reqText: '构筑搭配',
                headline: '核心连招与超凡协同',
                detail: spec.synergy,
            },
        ];

        const plainContent = `${spec.summary} 【自带 1–5 层规则】${spec.innateDesc} 【获取方式】${spec.obtain} 【核心搭配】${spec.synergy}`;

        return {
            id: `truth_transcendent_${spec.key}`,
            categoryId: 'transcendent',
            subGroup: 'special_marble',
            marbleKey: spec.key,
            title: spec.title,
            shortTitle: spec.shortTitle,
            icon: spec.icon,
            kitIconId: `attr:${spec.key}`,
            accentColor: spec.accentColor,
            tags: spec.tags,
            content: plainContent,
            previewRecipe: buildTranscendentPreviewRecipe(spec.key, defaultStacks),
            buildPreviewRecipe: (st) => buildTranscendentPreviewRecipe(spec.key, st),
            transcendentCard: {
                kind: 'special_marble',
                marbleKey: spec.key,
                accentColor: spec.accentColor,
                defaultStacks,
                defaultTierLabel: tierSpec.label,
                thresholdTitle: `💎 特殊/传奇弹珠（默认 ${tierSpec.label} · 自带 ${defaultStacks} 层）`,
                thresholdBanner: spec.innateDesc,
                costLine: '5 档金属品阶自带层数：普通 1 层 · 稀有 2 层 · 史诗 3 层 · 传说 4 层 · 超凡/奇迹 5 层（零浪费全部计入成品配方）',
                tiers,
                coreTrait: spec.coreTrait,
                bestSynergy: spec.synergy,
                contractNote: '可在倍率熔炉作为副弹多珠投料继承特性，也可作为主弹叠层继续淬火觉醒 8 大超凡形态！',
            },
            setup: spec.setup,
            loop: spec.loop,
            demoSteps: spec.demoSteps || null,
        };
    });

    return [...refinedEntries, ...specialMarbleEntries];
}

const TRUTH_BOOK_TRANSCENDENT_ENTRIES = buildTranscendentCodexEntries();

// [技能图鉴] 由 SKILL_DB 动态生成主动技能图鉴条目（与 core 条目同构：纯说明 + 日志循环演示）
const SKILL_SOURCE_LABEL = { base: '基础', runeword: '词条', relic: '遗物', shop: '商店' };
function buildSkillCodexEntries() {
    const rwName = (id) => (RUNEWORD_DB.find(r => r.id === id) || {}).name || id;
    const relicName = (id) => (RELIC_DB.find(r => r.id === id) || {}).name || id;
    return (SKILL_DB || []).map(sk => {
        const cost = Math.max(0, Number(sk.cost) || 0);
        let unlockSentence;
        let unlockTag;
        switch (sk.source) {
            case 'base':
                unlockSentence = '默认解锁：每局开局即可装备。';
                unlockTag = '基础·常驻';
                break;
            case 'runeword':
                unlockSentence = `解锁方式：激活词条「${rwName(sk.unlockRuneword)}」。`;
                unlockTag = `词条·${rwName(sk.unlockRuneword)}`;
                break;
            case 'relic':
                unlockSentence = `解锁方式：获得遗物「${relicName(sk.unlockRelic)}」。`;
                unlockTag = `遗物·${relicName(sk.unlockRelic)}`;
                break;
            case 'shop':
                unlockSentence = `解锁方式：局内商店购买（${sk.shopPrice || 80} 碎片）。`;
                unlockTag = `商店·${sk.shopPrice || 80}碎片`;
                break;
            default:
                unlockSentence = '解锁方式：未知。';
                unlockTag = '其他';
        }
        return {
            id: `truth_skill_${sk.id}`,
            categoryId: 'skill',
            title: sk.name,
            icon: sk.icon || '✨',
            tags: [`${cost} SP`, unlockTag],
            content: `${sk.desc} 【消耗 ${cost} SP｜${unlockSentence}】`,
            loop: [
                { type: 'log', text: `${sk.name}｜消耗 ${cost} SP` },
                { type: 'wait', frames: 90 },
                { type: 'log', text: unlockSentence },
                { type: 'wait', frames: 120 },
                { type: 'reset' }
            ]
        };
    });
}

function setupTruthBookBossDemo(game, bossId, isBigBoss = false) {
    if (!game || typeof game.spawn_spawnBoss !== 'function') return;
    const boss = game.spawn_spawnBoss(bossId, isBigBoss);
    if (!boss) return;
    boss._pendingEntrance = false;
    boss.entranceTimer = 1;
    if (typeof boss.dropTargetY === 'number') boss.pos.y = boss.dropTargetY;
}

const TRUTH_BOOK_BOSS_ENTRIES = [
    {
        id: 'truth_boss_ignis',
        categoryId: 'boss',
        title: '熔炉守卫·伊格尼斯',
        icon: '🔥',
        tags: ['温压', '流彩护盾', '破绽: 穿透/火焰'],
        trainingScenarioId: 'boss_ignis',
        content: '护盾、极速与流彩护盾构成第一段首领教学。伊格尼斯不会把过热当作普通烧伤结算，100°C 以上的正温度会转化为温压；温压达到阈值时触发一次流彩护盾脉冲。狂暴后每回合额外升温，并对周围产生火焰溅射。穿透用于破甲，火焰用于推动炉心压力。试炼场入口：boss_ignis。',
        setup: (game) => setupTruthBookBossDemo(game, 'ignis', false),
        loop: [
            { type: 'log', text: '温压核心：过热转为炉压' },
            { type: 'wait', frames: 80 },
            { type: 'log', text: '破绽谱：穿透 / 火焰' },
            { type: 'enemy_turn' },
            { type: 'wait', frames: 120 },
            { type: 'reset' }
        ]
    },
    {
        id: 'truth_boss_glacies',
        categoryId: 'boss',
        title: '霜晶缝合怪·格拉西斯',
        icon: '❄️',
        tags: ['霜缝', '减伤提示', '破绽: 冰霜/穿透'],
        trainingScenarioId: 'boss_glacies',
        content: '格拉西斯会在战斗场内缝合霜缝，给周围敌人短暂减伤、回血与护盾。被缝目标现在会有冰蓝缝线、外框与“减伤”状态提示，玩家能直接看到霜缝收益来源。冰霜会切断霜缝并冻结下一次机制触发，穿透会切断霜缝并在本次命中获得额外伤害。试炼场入口：boss_glacies。',
        setup: (game) => setupTruthBookBossDemo(game, 'glacies', false),
        loop: [
            { type: 'log', text: '霜缝：目标获得减伤与护盾' },
            { type: 'wait', frames: 80 },
            { type: 'log', text: '破绽谱：冰霜 / 穿透' },
            { type: 'enemy_turn' },
            { type: 'wait', frames: 120 },
            { type: 'reset' }
        ]
    },
    {
        id: 'truth_boss_mikro',
        categoryId: 'boss',
        title: '裂变母体·米克罗',
        icon: '🦠',
        tags: ['分身减伤', '治疗链', '破绽: 闪电/散射'],
        trainingScenarioId: 'boss_mikro',
        content: '米克罗把分身与治疗组合成群体压力。每个存活分身和入场裂变细胞都会为母体提供减伤，最高 50%；狂暴后分裂概率提升到 100%。闪电适合过载分身链，散射适合清理复制体和治疗站位。试炼场入口：boss_mikro。',
        setup: (game) => setupTruthBookBossDemo(game, 'mikro', false),
        loop: [
            { type: 'log', text: '分身越多，母体越硬' },
            { type: 'wait', frames: 80 },
            { type: 'log', text: '破绽谱：闪电 / 散射' },
            { type: 'enemy_turn' },
            { type: 'wait', frames: 120 },
            { type: 'reset' }
        ]
    },
    {
        id: 'truth_boss_devourer',
        categoryId: 'boss',
        title: '贪婪之渊·噬神者',
        icon: '👅',
        tags: ['深渊胃域', '吞噬换盾', '破绽: 弹性/激光'],
        trainingScenarioId: 'boss_devourer',
        content: '噬神者现在接管“胃域”机制。每回合先拉拽胃域范围内的非首领敌人，并周期性召唤养料；消化时会吞噬胃域内所有非首领目标，把吞噬次数与被吞护盾转化为自身护盾。狂暴后候选范围扩至全屏。弹性用于胃袋反弹消耗，激光用于精准灼穿。试炼场入口：boss_devourer。',
        setup: (game) => setupTruthBookBossDemo(game, 'devourer', false),
        loop: [
            { type: 'log', text: '胃域拉拽并召唤养料' },
            { type: 'wait', frames: 80 },
            { type: 'log', text: '吞噬转化为护盾' },
            { type: 'enemy_turn' },
            { type: 'wait', frames: 120 },
            { type: 'reset' }
        ]
    },
    {
        id: 'truth_boss_viridis',
        categoryId: 'boss',
        title: '翠绿共生体·维里迪斯',
        icon: '🍃',
        tags: ['孢甲资源', '活体护甲', '破绽: 火焰/剧毒'],
        trainingScenarioId: 'boss_viridis',
        content: '维里迪斯围绕孢子活甲循环展开。专属孢子侍体、再生和治疗会积累孢甲资源；资源达到阈值后，为自身或侍体补充活体护甲。非反制破甲会反哺孢甲，火焰与 剧毒会直接蚀甲、降低资源并留下腐蚀反馈。试炼场入口：boss_viridis。',
        setup: (game) => setupTruthBookBossDemo(game, 'viridis', true),
        loop: [
            { type: 'log', text: '孢甲资源积累中' },
            { type: 'wait', frames: 80 },
            { type: 'log', text: '破绽谱：火焰 / 剧毒' },
            { type: 'enemy_turn' },
            { type: 'wait', frames: 120 },
            { type: 'reset' }
        ]
    },
    {
        id: 'truth_boss_tesla',
        categoryId: 'boss',
        title: '雷霆幻影·特斯拉',
        icon: '⚡',
        tags: ['导体网络', '场强', '破绽: 冰霜/弹性'],
        trainingScenarioId: 'boss_tesla',
        content: '特斯拉每回合电击敌人并制造导体，导体越多场强越高；场强会带来额外行动和召唤压力，但有上限与回合衰减。闪电会给导体充能，反过来喂给特斯拉；冰霜能移除临时 极速并泄场，弹性能接地并压低网络收益。试炼场入口：boss_tesla。',
        setup: (game) => setupTruthBookBossDemo(game, 'tesla', true),
        loop: [
            { type: 'log', text: '导体网络提升场强' },
            { type: 'wait', frames: 80 },
            { type: 'log', text: '破绽谱：冰霜 / 弹性' },
            { type: 'enemy_turn' },
            { type: 'wait', frames: 120 },
            { type: 'reset' }
        ]
    },
    {
        id: 'truth_boss_chimera',
        categoryId: 'boss',
        title: '混沌融合体·奇美拉',
        icon: '◇',
        tags: ['热核吞噬', '冷热抵消', '破绽: 剧毒/激光'],
        trainingScenarioId: 'boss_chimera',
        content: '奇美拉现在是左右热核吞噬。每个奇美拉回合会先吞噬两个目标，左侧倾向低温、右侧倾向高温；吞噬结算后再在左侧生成低温养料、右侧生成高温养料，共 2-3 个且不带狂暴词条。被吞目标温度达到阈值时，按温度绝对值一比一转成热核或冰核；冷热核心互相抵消，并按抵消层数 100% 转化为流彩护盾，狂暴阶段最终护盾量翻倍。试炼场入口：boss_chimera。',
        setup: (game) => setupTruthBookBossDemo(game, 'chimera', true),
        loop: [
            { type: 'log', text: '先吞噬后召唤养料' },
            { type: 'wait', frames: 80 },
            { type: 'log', text: '冷热抵消转流彩护盾' },
            { type: 'enemy_turn' },
            { type: 'wait', frames: 120 },
            { type: 'reset' }
        ]
    },
    {
        id: 'truth_boss_ouroboros',
        categoryId: 'boss',
        title: '永恒回声·奥罗波罗斯',
        icon: '🔄',
        tags: ['六附体', '动态破绽', '轮转封印'],
        trainingScenarioId: 'boss_ouroboros',
        content: '奥罗波罗斯携带六个附体槽，前位附体每回合轮转，并授予护盾、治疗、召唤、位移、吞噬、加速六类机制。当前附体决定动态破绽谱；打满正确属性会封印该附体若干回合，使后续轮转跳过它。附体槽美术验收入口：boss_ouroboros_attachment_slots。',
        setup: (game) => setupTruthBookBossDemo(game, 'ouroboros', true),
        loop: [
            { type: 'log', text: '六附体轮转中' },
            { type: 'wait', frames: 80 },
            { type: 'log', text: '破绽谱随前位附体变化' },
            { type: 'enemy_turn' },
            { type: 'wait', frames: 120 },
            { type: 'reset' }
        ]
    }
];

const TRUTH_BOOK_CORE_ENTRIES = [
    {
        id: 'truth_core_alchemy_table',
        categoryId: 'core',
        title: '炼金台与符文配置',
        icon: '⚗️',
        tags: ['主解释入口', UI_TERMINOLOGY.runeWarehouse, '双碎片经济'],
        content: `${UI_TERMINOLOGY.alchemyTable}是符文构筑、仓库管理、药剂炼成与词条图鉴的统一页面；其中 3×3 网格页签统一称为${UI_TERMINOLOGY.runeConfiguration}。配置、管理和药剂页签读取同一套持久符文集合，统一称为${UI_TERMINOLOGY.runeWarehouse}，不再混用“库存”。“${UI_TERMINOLOGY.combatRuneLauncher}”只描述战场中实际发射弹药的装置，不作为页面名称。两套货币不能互换：${UI_TERMINOLOGY.runFragments}用于本局流程，${UI_TERMINOLOGY.metaRuneFragments}用于跨局成长。`,
        action: { id: 'open_alchemy_table', label: '打开炼金台' },
        loop: [
            { type: 'log', text: '符文仓库 → 符文配置' },
            { type: 'wait', frames: 90 },
            { type: 'log', text: '局内碎片 ≠ 局外符文碎片' },
            { type: 'wait', frames: 120 },
            { type: 'reset' }
        ]
    },
    {
        id: 'truth_core_skill_charge',
        categoryId: 'core',
        title: '技能充能',
        icon: '🔋',
        tags: ['命中 3%', '击杀 10%', '实际条/临时条'],
        content: '技能充能是战斗阶段的 SP 来源。战斗命中提供基础 3% 充能，击杀提供 10%；每次命中可能触发 2x/4x/8x 倍率。获得的充能按保留比例拆成实际条与临时条：实际条稳定保留，临时条会在战斗中衰减。总量达到 100% 时尝试发放 1 点 SP；若 SP 已满，满条会保留到玩家消耗 SP 后再转换。',
        loop: [
            { type: 'log', text: '命中：实际条 + 临时条' },
            { type: 'wait', frames: 90 },
            { type: 'log', text: '满条：尝试发放 1 SP' },
            { type: 'wait', frames: 120 },
            { type: 'reset' }
        ]
    },
    {
        id: 'truth_core_ammo_replace',
        categoryId: 'core',
        title: '子弹替换',
        icon: '🔁',
        tags: ['充能弹药', '新研磨', '旧弹保留'],
        content: '在弹珠商店花碎片抽弹珠，或在研磨台加工现有的一槽。研磨结束可以试射，再把想保留的新弹和旧弹装进三个槽。留下的配方会用于后续回合，直到你再次换装。',
        loop: [
            { type: 'log', text: '上一轮弹药进入旧弹保留队列' },
            { type: 'wait', frames: 90 },
            { type: 'log', text: '确认选择后合并装入出战弹匣' },
            { type: 'wait', frames: 120 },
            { type: 'reset' }
        ]
    },
    {
        id: 'truth_core_drop_pity',
        categoryId: 'core',
        title: '遗物线索保底',
        icon: '🎁',
        tags: ['动态 2–4 行', '仅遗物线索', '密度/战力门槛'],
        content: '当前主循环的敌人奖励只会标记遗物线索，不再新增混沌或纯净精华。每次遗物线索命中后，下一次保底阈值会在 2–4 行之间重新随机；只有玩家三回合平均伤害不足以覆盖当前与临近威胁时才允许触发。战力碾压会暂停保底，场上奖励达到密度硬上限时本行也不会新增奖励。',
        loop: [
            { type: 'log', text: '遗物线索阈值随机为 2–4 行' },
            { type: 'wait', frames: 90 },
            { type: 'log', text: '威胁不足或奖励过密时暂停保底' },
            { type: 'wait', frames: 120 },
            { type: 'reset' }
        ]
    },
    {
        id: 'truth_core_smart_rune_drop',
        categoryId: 'core',
        title: '智能符文掉落',
        icon: '🧭',
        tags: ['流派导向', '同属性加权', '首领主题权重'],
        content: '符文掉落会读取最近 5 回合伤害构成，形成玩家当前套路向量。近期某属性伤害占比越高，同属性符文权重越高；首领还会注入独立主题权重。最终权重 = 基础掉落权重 + 同属性伤害占比 × 3.0 + 首领主题额外权重。通用符文使者与自适应符文敌人可以覆写掉落池：前者必掉通用智能符文，后者按最近承受属性定向掉落。',
        loop: [
            { type: 'log', text: '读取最近 5 回合伤害构成' },
            { type: 'wait', frames: 90 },
            { type: 'log', text: '同属性符文权重上升' },
            { type: 'wait', frames: 120 },
            { type: 'reset' }
        ]
    },
    {
        id: 'truth_core_fractionator',
        categoryId: 'core',
        title: '炼金分馏仪（三段筛选）',
        icon: '⚗️',
        tags: ['40球摇10', '6通6滞', '黄金直通密道', '余烬保底'],
        content: '每次析出新弹珠依次经过三段纯物理漏斗：\n① 混汞摇球釜：40 颗按回合概率配比的真实弹珠在圆形琉璃釜内旋转翻滚，逐颗抽出 10 颗（天赋/遗物可扩容至 15/20 颗）排入候审轨，集齐全部数量后才统一开启总闸放行。\n② 十二曜黄铜分馏轮：12 扇形格交替排布 6 通行格与 6 暗铁滞留格；每处滞留格仅封锁 1 颗即锁死，后续弹珠会物理反弹顶滑入相邻通行格。\n③ 黄金边缘直通密道 & 秘银裁定钉盘：分馏轮两侧边缘设有低概率「黄金直通密道」，弹珠切入即可绕过滞留与钉盘高速直达出货口；常规弹珠进入 5 行对称钉盘（4 开放出货口 + 4 封闭落空槽，约 50% 通过率）。若 0 颗出货自动触发「🔥 炼金余烬补偿」赠 1 枚纯净胚珠；出货超过 3 枚自动存入弹药库。',
        loop: [
            { type: 'log', text: '① 混汞摇球釜：40 球抽满 10 颗齐备开闸' },
            { type: 'wait', frames: 80 },
            { type: 'log', text: '② 十二曜分馏轮：6 通 6 滞，边缘切入黄金直通密道直达出货' },
            { type: 'wait', frames: 80 },
            { type: 'log', text: '③ 秘银裁定钉盘：~50% 析出，0 货触发余烬保底' },
            { type: 'wait', frames: 120 },
            { type: 'reset' }
        ]
    },
    {
        id: 'truth_core_plinko_forge',
        categoryId: 'core',
        title: '炼金倍率熔炉（多珠12槽）',
        icon: '🔥',
        tags: ['多珠投料', '12槽×0~×3', '3次变异保底', '中段倾台'],
        content: '选定 1 枚主弹与 1~N 枚副弹（支持多珠一次投料，优先从弹药库选副弹），所有副弹属性将拆解合并为属性珠流投入 11 行 12 槽物理钉盘：\n• 槽位倍率与熔渣回收：中间 6 格常规为 ×0（落入 ×0 槽按权重回收熔渣碎片），两侧边缘为 ×1 / ×2，并随熔炉天赋概率刷新为 ×3。\n• 赔率变异保底：连续 3 次投料未触发 ≥×2 变异时，自动激活「✦ 金紫变异保底」，中轴保底槽集体升级为 ≥×2，锁定必出高倍强化。\n• 中段倾台操控：弹珠穿过第 2~8 行中段窗口时，可通过底部滑条、方向键或手机陀螺仪施加真实侧向倾台偏转，导向高倍或保底槽。未入选弹药自动入库不消失。',
        loop: [
            { type: 'log', text: '主弹 + 多副弹拆解为合并属性珠流投入 12 槽熔炉' },
            { type: 'wait', frames: 80 },
            { type: 'log', text: '中段窗口左右倾台 · 连续 3 次未变异激活中轴保底槽' },
            { type: 'wait', frames: 80 },
            { type: 'log', text: '属性逐颗 3D 慢动作合入主弹完成进化，×0 槽回收碎片' },
            { type: 'wait', frames: 120 },
            { type: 'reset' }
        ]
    },
    {
        id: 'truth_core_refinement',
        categoryId: 'core',
        title: '八大超凡概率淬火',
        icon: '✨',
        tags: ['风法阵聚怪', '飞剑母子剑', '3★起炼', '无保底淬火'],
        content: `当任意弹药单项弹道/元素层数达到超凡门槛（≥3★水平）时，自动解锁超凡淬火页签（未首次觉醒前以「？？？ 形态」隐藏真名，可随时前往「✦ 超凡子弹」图鉴查看全 8 种超凡与 7 种特殊弹珠详情）：\n• 疾风超凡（${REFINEMENT_RECIPES.wind.requireSummary}）：${REFINEMENT_RECIPES.wind.gainSummary}，绝不锁连射。\n• 飞剑超凡（${REFINEMENT_RECIPES.sword.requireSummary}）：${REFINEMENT_RECIPES.sword.gainSummary}。\n• 其余六大超凡：集束星雨（${REFINEMENT_RECIPES.cluster.requireSummary}）、熔核（${REFINEMENT_RECIPES.solar.requireSummary}）、冰棺（${REFINEMENT_RECIPES.permafrost.requireSummary}）、磁暴（${REFINEMENT_RECIPES.tesla.requireSummary}）、瘟疫（${REFINEMENT_RECIPES.plague.requireSummary}）、棱镜反应核（${REFINEMENT_RECIPES.prism.requireSummary}）。\n• 概率与机制：起步 ${Math.round(REFINE_BASE_CHANCE * 100)}%，随层数缓慢提升，无失败保底垫刀；微裂仅轻损 1 层并返 ${REFINE_FAILURE_FRAGMENT_REFUND} 碎片；换弹最多降 1 阶传承。`,
        action: { id: 'open_transcendent_codex', label: '✦ 查看全部超凡子弹图鉴' },
        loop: [
            { type: 'log', text: '疾风超凡：风法阵安全聚怪 · 飞剑超凡：母子剑穿刺连斩' },
            { type: 'wait', frames: 80 },
            { type: 'log', text: '微裂仅损 1 层 · 垫刀 +15% · 返 3 碎片，绝不锁连射' },
            { type: 'wait', frames: 80 },
            { type: 'log', text: 'R3 首炼券免费 100% 觉醒 Ⅰ 阶超凡形态' },
            { type: 'wait', frames: 120 },
            { type: 'reset' }
        ]
    },
    {
        id: 'truth_core_rune_anvil',
        categoryId: 'core',
        title: '符文锻铁台（精准锤击）',
        icon: '⚒️',
        tags: ['12碎片起炉', '元素催化偏置', '精准锤击', '超锻全损博弈'],
        content: '击杀敌人会爆出实体暗紫/炽金碎晶飞入顶栏碎片囊，可在炼金台开启「符文锻铁台」亲手锻打高阶符文：\n• 起炉燃料与禁空炉：起炉固定消耗 12 局内碎片，空炉或未达合格线严格零产出；可选投入 0~3 颗元素催化弹珠，投入越多对应元素产出权重越高（单珠即近 6 成，3 珠超 84% 强聚焦）。\n• 阶段一（塑形合格线）：前 3 锤宽容精准区（48% → 38% → 30%，含 2 格炉温容错），累积达合格分即刻成型 Lv.1 有效符文并解锁「✅ 收锤落袋」。\n• 阶段二（超锻赌阶跃）：可随时收锤落袋，也可继续挥锤冲击高阶——精准区逐锤收缩（22% → 15% → 10% → 6.5%），命中则符文实时蜕变为更高稀有度与 Lv.2 / Lv.3 微光宝石点数；一旦砸偏立刻锻毁，碎片、催化珠与半成品全部归零！',
        loop: [
            { type: 'log', text: '12 局内碎片起炉 + 可选 0~3 颗元素催化珠强偏置元素' },
            { type: 'wait', frames: 80 },
            { type: 'log', text: '阶段一宽容 3 锤达合格线成型 Lv.1 符文，解锁收锤落袋' },
            { type: 'wait', frames: 80 },
            { type: 'log', text: '阶段二收缩精准区搏史诗/传说与 Lv.3，失手即全毁归零' },
            { type: 'wait', frames: 120 },
            { type: 'reset' }
        ]
    },
    {
        id: 'truth_core_workshop_dispatch',
        categoryId: 'core',
        title: '炼金工坊三仪殿与神秘炼金商',
        icon: '⚒️',
        tags: ['三大炼金仪', '神秘炼金商', '弹药入库'],
        content: '每个常规回合开始前进入炼金工坊大厅，从三座常驻炼金仪器中择一开工（商人到访回合自动开启第 4 席位）：\n• 分馏研磨（炼金分馏仪）：经分馏实验室析出 3 枚新弹珠进入钉盘研磨，投珠前可编辑钉板模块或灌注符文。\n• 熔炉合成（炼金倍率熔炉）：从弹药库或现役弹匣挑副弹拆解，经 12 槽动态倍率熔炉与 Fever 狂热炉强化主弹。\n• 符文打造（炼金锻铁砧）：工坊每轮赠送 1 次免费炉火起炉，经精准锤击塑形并可搏高风险超锻稀有符文。\n• 神秘炼金商（第 4 席位 · 限时到访）：兜帽提灯旅商每 2 回合或商期到访工坊，逛摊购珠/秘药后仍可返回三仪殿择一仪器开工，也可直接满载出战。\n所有换下或未入选的子弹均自动存入弹药库，可随时无损换装。',
        loop: [
            { type: 'log', text: '工坊三仪殿：分馏研磨 / 熔炉合成 / 符文打造（赠1炉火）' },
            { type: 'wait', frames: 90 },
            { type: 'log', text: '神秘炼金商限时到访开启第 4 席位，逛摊后仍可择一开工' },
            { type: 'wait', frames: 120 },
            { type: 'reset' }
        ]
    }
];

// ==================== [Ver 15.4] 新机制词条（钉盘机构 / 技能联动 / 晶化敌人） ====================

const TRUTH_BOOK_V154_ENTRIES = [
    {
        id: 'truth_v154_pinball_mechs',
        categoryId: 'v154',
        title: '钉盘弹球机构（P0 五件）',
        icon: '⚙️',
        tags: ['电磁蘑菇', '三角弹射板', '旋翼加速器', '炼金弹射洞', '落靶阵列'],
        content: '钉盘机构只改弹道与产出，不新增击杀途径。\n① 电磁蘑菇：有效弹击把球沿法线 4.2 px/帧弹开，每球每钉冷却 10 帧、上限 24 次，只产连击。\n② 三角弹射板：仅正面触发，沿面法线 3.6 px/帧弹射，每板 16 次，产连击并导流。\n③ 旋翼加速器：过门球速 ×1.15 但不改向，每转 2π 记 1 圈，单次过门 ≤6 圈，产 SP 充能。\n④ 炼金弹射洞：扣球 36 帧（硬上限 60）灌注当前元素，弹出速度 9.0，每次研磨 2 次。\n⑤ 落靶阵列：3 靶全倒点亮大奖槽 300 帧，产晶共鸣银行，每次研磨最多 2 轮。\n机构接触走独立分支，不计分、不收集属性；构件间隙只允许熔接或 ≥15.8 px。'
    },
    {
        id: 'truth_v154_skill_synergy',
        categoryId: 'v154',
        title: '技能联动 · 超频 · 催化剂',
        icon: '🔗',
        tags: ['联动阶位 T0–T3', '超频 ×1.5', '催化预算 2.5 发', '共鸣爆发'],
        content: '联动阶位是派生值，峰值只升不降。\n① T0 为 R1–R5；T1 从 R6 起；T2 在 R10 或击败首领 1 次后；T3 在 R20 或击败首领 2 次后。\n② 超频上限按阶位为 0/1/2/3，每回合最多获得 2 枚，钉盘银行跨回合结转、上限 2.0。\n③ 超频释放：下一次技能原效果 ×1.5，催化从匹配形态扩展到全部在场形态，并额外 +1 催化层。\n④ 催化剂按形态引爆：熔核/冰棺/瘟疫/磁暴/棱镜/集束各有独立系数与目标上限。\n⑤ 催化预算：每次释放新增伤害在 CBL 之前 ≤ 2.5 × 炮膛期望伤害 × 超频倍率，超出按等比例缩放。\n⑥ 共鸣爆发（T2+）：超频释放命中 ≥2 个形态，或一回合反射 2 发晶弹时开启，接下来 2 次出膛 +0.5 / +1.0。\n⑦ 技能伤害不乘催化层，R1–R5 的 SP、充能与伤害与 Ver 15.3 逐位一致。'
    },
    {
        id: 'truth_v154_crystal_enemies',
        categoryId: 'v154',
        title: '晶石寄生活体敌人与自动格挡',
        icon: '💠',
        tags: ['R8 首见', '形状编码敌弹', '12 段共鸣环', '自动格挡'],
        content: '晶石敌只做带预警的远程压制，不新增致死途径。\n① 活体晶石敌 R8 首见，R1–R7 不生成；同屏上限 1/2/3/4 随深度增长。\n② 三种 P0 原型按形状编码：棱隙跳蚤=细菱形，晶翼掠食者=三角，共鸣孢塔=六边形；敌弹视觉 ≥18 px。\n③ 晶弹只在战斗阶段飞行，寿命 600 帧；预警线为 2 px 虚线，超过 4 条合并为 ×N 束。\n④ 三条拦截路径：技能（每回合 ≤2 次、0 弹药、ratio 3）、弹药击落（消耗 1 发）、自动格挡（消耗 1 层屏障）。\n⑤ 格挡区固定 120 px（375×667 为 92 px），晶弹入区触发 0.4 倍慢放，每回合累计 ≤2 秒。\n⑥ 未拦截不致死：无屏障时叠晶淤 +1（上限 3），下回合子弹伤害 ×(1−0.12×层数)。\n⑦ 共鸣单回合封顶 12 并在回合结束折半；反射出的晶片不可再次反射。'
    }
];

function normalizeTruthBookEntry(entry, categoryId) {
    const title = entry.title || entry.name || entry.id;
    const content = entry.content || entry.desc || '';
    const resolvedCategoryId = entry.categoryId || categoryId;
    let tags = Array.isArray(entry.tags) ? entry.tags : [];
    if (resolvedCategoryId === 'boss') {
        const bossId = normalizeBossKey(entry.trainingScenarioId);
        const order = ENEMY_CURVE_CONFIG.THEME_SEGMENTS.findIndex(s => normalizeBossKey(s.bossId) === bossId);
        if (order >= 0) tags = [`第${getBossScheduleRound(order, ENEMY_CURVE_CONFIG)}回合`, ...tags];
    }
    let iconSrc = entry.iconSrc || null;
    if (!iconSrc && resolvedCategoryId === 'enemy_affix') iconSrc = getEnemyAffixIconSrc(entry.id);
    if (!iconSrc && resolvedCategoryId === 'attribute') {
        iconSrc = getAmmoIconSrcByKey(entry.id) || getAttributeIconSrcByKey(entry.id);
    }
    if (!iconSrc && resolvedCategoryId === 'boss') {
        iconSrc = getBossPreviewIconSrc(entry.trainingScenarioId);
    }
    const CORE_ICON_MAP = {
        truth_core_alchemy_table: 'ui:rune',
        truth_core_skill_charge: 'ui:skill',
        truth_core_ammo_replace: 'ui:salvage',
        truth_core_drop_pity: 'ui:codex',
        truth_core_smart_rune_drop: 'currency:meta_shard',
        truth_core_fractionator: 'ui:fractionator',
        truth_core_plinko_forge: 'ui:plinko_forge',
        truth_core_refinement: 'refine:prism',
        truth_core_rune_anvil: 'ui:anvil',
        truth_core_workshop_dispatch: 'ui:hammer',
    };
    let kitIconId = entry.kitIconId || null;
    if (!kitIconId && resolvedCategoryId === 'core') {
        kitIconId = CORE_ICON_MAP[entry.id] || 'ui:codex';
    } else if (!kitIconId && resolvedCategoryId === 'skill') {
        const rawSkillId = String(entry.skillId || entry.id || '').replace(/^skill_codex_/, '');
        kitIconId = `skill:${rawSkillId}`;
    } else if (!kitIconId && resolvedCategoryId === 'attribute') {
        kitIconId = `attr:${entry.id}`;
    }
    return {
        ...entry,
        categoryId: resolvedCategoryId,
        iconSrc,
        kitIconId,
        title,
        content,
        name: entry.name || title,
        desc: entry.desc || content,
        tags,
        loop: Array.isArray(entry.loop) ? entry.loop : []
    };
}

function buildTruthBookEntries() {
    const enemyEntries = (TRUTH_BOOK_DATA.enemies || []).map(entry => {
        const categoryId = entry.id && entry.id.startsWith('v2_') ? 'enemy_v2' : 'enemy_affix';
        return normalizeTruthBookEntry(entry, categoryId);
    });
    const attributeEntries = (TRUTH_BOOK_DATA.attributes || []).map(entry => normalizeTruthBookEntry(entry, 'attribute'));
    const bossEntries = TRUTH_BOOK_BOSS_ENTRIES.map(entry => normalizeTruthBookEntry(entry, 'boss'));
    const transcendentEntries = TRUTH_BOOK_TRANSCENDENT_ENTRIES.map(entry => normalizeTruthBookEntry(entry, 'transcendent'));
    const coreEntries = TRUTH_BOOK_CORE_ENTRIES.map(entry => normalizeTruthBookEntry(entry, 'core'));
    const v154Entries = TRUTH_BOOK_V154_ENTRIES.map(entry => normalizeTruthBookEntry(entry, 'v154'));
    const campaignEntries = [
        ...Object.values(CRYSTAL_TERRAIN_DB).map(t => normalizeTruthBookEntry({
            id: `truth_terrain_${t.id}`,
            title: `${t.name}（${t.crystalPhase}）`,
            icon: '💠',
            tags: [`R${t.unlockRound}+`, t.crystalPhase, `${t.footprint.cols}×${t.footprint.rows}`],
            content: `${t.summary}\n① 解锁回合：R${t.unlockRound} 起生成。\n② 相态：${t.crystalPhase}（Beta 不可逆矿化，永不复活为 Alpha）。`,
        }, 'campaign_v160')),
        ...NARRATIVE_NPCS.map(npc => normalizeTruthBookEntry({
            id: `truth_npc_${npc.id}`,
            title: `${npc.name} · ${npc.title}`,
            iconSrc: getNpcPortraitDataUrl(npc.id, 48),
            tags: [npc.faction, npc.enName],
            content: `【当代身份】${npc.currentRole}\n【晶冕纪原职】${npc.oldRole}\n【人物档案】${npc.summary}`,
        }, 'campaign_v160')),
        ...NARRATIVE_ACTS.map(act => normalizeTruthBookEntry({
            id: `truth_act_${act.act}`,
            title: `第 ${act.act} 幕 · ${act.title}`,
            icon: '🗺️',
            tags: [`R${act.rounds[0]}–R${act.rounds[1]}`, act.ringLabel],
            content: `${act.summary}\n【环带】${act.ringLabel}\n【守关首领】${act.bosses.join(' / ')}`,
        }, 'campaign_v160')),
    ];
    const campaignBossEntries = [
        normalizeTruthBookEntry({
            id: 'truth_boss_custos',
            title: '圣殿门誓·库斯托斯（R80）',
            icon: '🛡️',
            tags: ['第四幕终章', '权限锁柱', '弹射/穿透'],
            content: '开局左右各竖 1 根永恒时代权限锁柱。\n① 锁柱存活每回合叠加自修复协议值与相位护盾。\n② 用匹配属性或棱镜命中锁柱 3 次即可反转归顺我方 2 回合，立刻清零库斯托斯协议值并使其暴露！',
        }, 'boss'),
        normalizeTruthBookEntry({
            id: 'truth_boss_arche',
            title: '零号残响·阿刻（R100）',
            icon: '💠',
            tags: ['100 关终极首领', '三阶段演出', '首席之抉择'],
            content: '滞留核心实验室的原始首席档案与失控 Alpha 母核融合体。\n① P1（100%–65%）：Beta 归档壳 + 双权限锁柱。\n② P2（65%–30%）：Alpha 失控脉网，切断双脉立刻触发 1.45× 暴露。\n③ P3（30%–0%）：击碎前世记忆晶柱回满 SP 并触发无声共鸣全爆发！',
        }, 'boss'),
    ];
    const campaignAffixEntries = Object.values(CAMPAIGN_AFFIXES_DB).map(af => normalizeTruthBookEntry({
        id: `truth_affix_${af.id}`,
        title: `${af.name}（Act ${af.act}）`,
        icon: '◇',
        tags: [`R${af.unlockRound}+`, `第 ${af.act} 幕专属`],
        content: af.desc,
    }, 'enemy_affix'));
    // [技能图鉴] 主动技能条目（由 SKILL_DB 动态生成）
    const skillEntries = buildSkillCodexEntries().map(entry => normalizeTruthBookEntry(entry, 'skill'));
    return [...bossEntries, ...campaignBossEntries, ...transcendentEntries, ...enemyEntries, ...campaignAffixEntries, ...attributeEntries, ...skillEntries, ...coreEntries, ...v154Entries, ...campaignEntries];
}

TRUTH_BOOK_DATA.categories = TRUTH_BOOK_CATEGORIES;
TRUTH_BOOK_DATA.bosses = TRUTH_BOOK_BOSS_ENTRIES.map(entry => normalizeTruthBookEntry(entry, 'boss'));
TRUTH_BOOK_DATA.transcendent = TRUTH_BOOK_TRANSCENDENT_ENTRIES.map(entry => normalizeTruthBookEntry(entry, 'transcendent'));
TRUTH_BOOK_DATA.core = TRUTH_BOOK_CORE_ENTRIES.map(entry => normalizeTruthBookEntry(entry, 'core'));
TRUTH_BOOK_DATA.v154 = TRUTH_BOOK_V154_ENTRIES.map(entry => normalizeTruthBookEntry(entry, 'v154'));
TRUTH_BOOK_DATA.entries = buildTruthBookEntries();

// 这三项的百分数是战斗参数，不是碎片结转。正文、分阶卡和演示字幕采用相同的等值写法。
const FIRST_LIFE_RATE_ENTRIES = new Set(['truth_transcendent_wind', 'truth_skill_skill_frost_prison', 'truth_core_rune_anvil']);
function formatFirstLifeMechanicRates(value) {
    if (typeof value === 'string') return value.replace(/(?<![\d.])30%/g, '三成');
    if (Array.isArray(value)) return value.map(formatFirstLifeMechanicRates);
    if (value && Object.getPrototypeOf(value) === Object.prototype) {
        return Object.fromEntries(Object.entries(value).map(([key, field]) => [key, formatFirstLifeMechanicRates(field)]));
    }
    return value;
}

const firstLifeTruthBookEntries = TRUTH_BOOK_DATA.entries.map(entry => {
    const copy = FIRST_LIFE_TRUTH_BOOK_COPY[entry.id];
    if (copy) {
        // 篇章保留回合标签；旧环带档案名会暴露设施原用途。
        const tags = copy.tags ?? (entry.id.startsWith('truth_act_') ? entry.tags.slice(0, 1) : entry.tags);
        return { ...entry, ...copy, tags, name: copy.title, desc: copy.content };
    }
    return FIRST_LIFE_RATE_ENTRIES.has(entry.id) ? formatFirstLifeMechanicRates(entry) : entry;
});

// ==================== 全站防穿透浮层拦截守卫（Ver 15.1） ====================

const BLOCKING_PHASE_OVERLAY_IDS = [
    'phase-pause',
    'phase-truth-book',
    'phase-shop',
    'phase-selection',
    'phase-relic',
    'phase-gameover',
    'phase-meta',
];

const BLOCKING_DYNAMIC_OVERLAY_IDS = [
    'normal-workshop-dispatch-overlay',
    'gacha-draw-overlay',
    'plinko-fusion-overlay',
    'rune-anvil-forge-overlay',
    'bullet-showcase-overlay',
    'ammo-vault-overlay',
    'bullet-anatomy-overlay',
    'bullet-visual-demo-overlay',
    'mobile-skill-guide-overlay',
    'run-shop-overlay',
    'run-shop-offer-overlay',
    'merchant-arrival-overlay',
    'runeword-detail-overlay',
    'chaos-slot-machine-overlay',
    'rune-picker-overlay',
    'skill-editor-overlay',
    'alch-info-bubble',
    'alch-confirm-modal',
];

const BLOCKING_DIALOG_IDS = [
    'marble-shop-dialog',
    'emplacement-inspection',
];

function _hasClass(el, className) {
    if (!el) return false;
    if (el.classList && typeof el.classList.contains === 'function') {
        if (el.classList.contains(className)) return true;
    }
    if (typeof el.className === 'string' && el.className) {
        return el.className.split(/\s+/).includes(className);
    }
    return false;
}

function _isOverlayNodeVisible(el) {
    if (!el) return false;
    if (el.hidden === true) return false;
    if (el.isConnected === false) return false;
    if (el.getAttribute?.('aria-hidden') === 'true') return false;
    if (el.style?.display === 'none' || el.style?.visibility === 'hidden') return false;
    if (_hasClass(el, 'hidden') || _hasClass(el, 'hidden-phase')) return false;
    if (typeof globalThis.getComputedStyle === 'function') {
        try {
            const cs = globalThis.getComputedStyle(el);
            if (cs && (cs.display === 'none' || cs.visibility === 'hidden')) return false;
        } catch {
            // 非真实 Element 桩忽略 getComputedStyle
        }
    }
    return true;
}

function _isDialogNodeOpen(dlg) {
    if (!dlg) return false;
    if (dlg.open === true) return true;
    if (typeof dlg.hasAttribute === 'function' && dlg.hasAttribute('open')) return true;
    if (typeof dlg.getAttribute === 'function' && dlg.getAttribute('open') !== null) return true;
    return false;
}

/**
 * 统一判定当前是否存在叠在战斗画布之上的阻塞型浮层 / 模态页 / 暂停态。
 * 返回 true 时严禁触发敌人悬停/点击检视抽屉，彻底根治面板叠层误触。
 */
function hasBlockingOverlayOpen(game = null) {
    const g = game || globalThis.window?.game || null;
    if (g) {
        if (g.isPaused || g.gameOver) return true;
        if (g.phase && g.phase !== 'combat') return true;
        if (
            g._normalDispatchActive
            || g._merchantArrivalActive
            || g._marbleShopSession
            || g._runShopSession?.active
            || g._relicOverlaySession?.active
            || g._overlayTruthBookOpen
            || g._pauseTruthBookOpen
            || g._pauseMenuLeaseToken
            || g._moduleEditorActive
        ) {
            return true;
        }
        if (typeof g._isRuneLauncherOpen === 'function' && g._isRuneLauncherOpen()) {
            return true;
        }
    }

    if (typeof document === 'undefined') return false;
    const getById = (id) => (typeof document.getElementById === 'function' ? document.getElementById(id) : null);

    // 1. 全屏阶段页（#phase-*.active-phase）
    for (const id of BLOCKING_PHASE_OVERLAY_IDS) {
        const el = getById(id) || document.querySelector?.(`#${id}.active-phase`);
        if (el && _hasClass(el, 'active-phase') && _isOverlayNodeVisible(el)) {
            return true;
        }
    }

    // 2. 移动端模态符文发射器（#phase-rune-launcher[aria-modal="true"]）
    const runeLauncher = getById('phase-rune-launcher') || document.querySelector?.('#phase-rune-launcher[aria-modal="true"]');
    if (runeLauncher
        && runeLauncher.getAttribute?.('aria-modal') === 'true'
        && _isOverlayNodeVisible(runeLauncher)) {
        return true;
    }

    // 3. 动态全屏浮层 / 工坊 / 局内商店 / 神秘商到访演出 / 弹药解剖等
    for (const id of BLOCKING_DYNAMIC_OVERLAY_IDS) {
        const el = getById(id) || document.querySelector?.(`#${id}`);
        if (el && _isOverlayNodeVisible(el)) {
            return true;
        }
    }

    // 4. 原生模态 <dialog open>
    for (const id of BLOCKING_DIALOG_IDS) {
        const dlg = getById(id) || document.querySelector?.(`#${id}[open]`);
        if (dlg && _isDialogNodeOpen(dlg) && _isOverlayNodeVisible(dlg)) {
            return true;
        }
    }
    const openAmmoFusion = document.querySelector?.('dialog.ammo-fusion-sheet[open]');
    if (openAmmoFusion && _isDialogNodeOpen(openAmmoFusion) && _isOverlayNodeVisible(openAmmoFusion)) {
        return true;
    }

    // 5. L1 信息气泡与 L8 独立演出覆层
    const bubbleEl = document.querySelector?.('[data-alch-info-bubble="true"]');
    if (bubbleEl && _isOverlayNodeVisible(bubbleEl)) {
        return true;
    }
    const ceremonyEl = document.querySelector?.('[data-ceremony-overlay="true"]');
    if (ceremonyEl && _isOverlayNodeVisible(ceremonyEl)) {
        return true;
    }

    return false;
}

// ==================== UI 管理器 ====================

class UIManager {
    constructor() {
        this.drawer = typeof document !== 'undefined' ? document.getElementById('info-drawer') : null;
        this.currentTab = 'status';
        this.hoveredEnemy = null;
        this.isOpen = false;
        this._drawerHp = null;
        this._drawerMaxHp = null;
        this.spContainer = typeof document !== 'undefined' ? document.getElementById('sp-panel') : null;
        this._skillBarTurnWatchFrame = 0;
        this._skillBarEnemyTurnSnapshot = null;
        this._bindDrawerPointerShield();
        this._ensureDrawerPortal();
        const afx = CONFIG.balance.affixes;
        
        this.affixDict = {
            'shield': { 
                name: '🛡️ 护盾',
                desc: `受到的伤害减少 ${afx.shieldReduction * 100}%。(可反射激光)`
            },
            'radiantAegis': {
                name: '✦ 流彩护盾',
                desc: `首领版：只要流彩盾未破，每回合生成最大生命 ${(afx.radiantAegisBossRegenPct || 0.02) * 100}% 的数值护盾；满 ${(afx.radiantAegisBossCapPct || 0.10) * 100}% 后再次获取会给周围一格敌人 +1 层护盾。精英版数值减半。`
            },
            'haste': { 
                name: '⚡ 极速',
                desc: '每回合在正常移动后额外追加一次冲刺移动。加速仅作用于移动，不重复结算其他词条。' 
            },
            'regen': { 
                name: '💚 再生', 
                desc: `每回合恢复 ${afx.regenPercent * 100}% 最大生命值。`
            },
            'clone': { 
                name: '🦠 增殖', 
                desc: `每回合开始有 ${afx.cloneChanceTurn * 100}% 概率分裂；受到攻击时有 ${afx.cloneChanceHit * 100}% 概率额外分裂。`
            },
            'berserk': { 
                name: '😡 狂暴', 
                desc: '每回合 +20°C，温度结算执行两次；有概率对非移动行动额外结算一次（概率随温度升高）。'
            },
            'healer': { 
                name: '💖 治愈',
                desc: `每回合治疗周围友军 ${afx.healerPercent * 100}% 最大生命值。`
            },
            'devour': { 
                name: '👅 吞噬', 
                desc: `有概率吞噬相邻友军，继承其全部生命与词条。`
            },
            'jump': {
                name: '🦘 跳跃',
                desc: `前方被阻挡时，可直接跳过最多 ${afx.jumpRows} 行障碍。`
            },
            // [V2 基底专属词条]
            'heavyArmor': {
                name: '🛡️ 重装',
                desc: `占 3 列横向装甲：血量 ×${afx.heavyArmorHpMult || 2.0}，每 ${afx.heavyArmorMoveInterval || 2} 回合才能移动一次。`
            },
            'deflectionWard': {
                name: '🔷 偏折屏障',
                desc: `2×1 棱盾兽：拥有相当于最大生命值 ${(afx.deflectionWardBarrierPct || 0.10) * 100}% 的屏障，仅吸收反弹/穿透类伤害，未被打破则每回合恢复至满值。`
            },
            'echoRelay': {
                name: '🔮 回响中继',
                desc: `1×2 共振尖塔：每回合额外触发一次周围敌人的词条效果（再生/治疗/分身/极速）；自身最大生命值仅为标准精英的 ${(afx.echoRelayHpPct || 0.5) * 100}%。`
            },
            'prism': {
                name: '🌈 折光',
                desc: `1×3 折光棱柱：作为激光偏折面参与反射，命中后伤害衰减为原伤害的 ${(afx.prismLaserDeflect || 0.5) * 100}%，产生七色折射粒子。`
            },
            'hive': {
                name: '🥚 孵化',
                desc: `2×3 孵化巢：每 ${afx.hiveSpawnInterval || 2} 回合在周围生成一只血量为自身 ${(afx.hiveSpawnHpPct || 0.15) * 100}% 的低血量幼体。`
            },
            'siege': {
                name: '🚜 破阵',
                desc: `3×2 攻城履带：无法被冰冻；移动时若被前方敌人阻挡，会尝试将阻挡链条一起向前推进 1 行。`
            },
            'gravityWell': {
                name: '🌀 引力井',
                desc: `3×3 引力炉心：在 ${afx.gravityWellPullRadius || 220}px 半径内对所有子弹施加微弱回拉，造成可预测的弹道偏折。`
            },
            'carrier': {
                name: '▱ 铸巢母架',
                desc: `五格冂形母架：每 ${afx.carrierSpawnInterval || 1} 回合在第 5 格空舱投放一只带极速与跳跃的小型敌人；若空舱被占会先推出旧单位，推不出去则跳过本次投放。`
            },
            'livingArmor': {
                name: '🟢 活体护甲',
                desc: `获得最大生命 ${(afx.livingArmorPct || 0.10) * 100}% 的活体护甲；每回合开始回满，破裂后自身不再生效，可被护甲孢子重新挂甲。代承反弹伤害，穿透会同时打护甲与本体。`
            },
            'armorSpore': {
                name: '🍃 护甲孢子',
                desc: `每回合为一名随机友军添加活体护甲；若目标已有活体护甲，按 ${(afx.armorSporeStackPct || 0.50) * 100}% 数值叠加。`
            },
            'siegeBreaker': {
                name: '🏚️ 撞城者',
                desc: `撞击防线屏障时造成占格数 ×${afx.siegeBreakerDamageMult || 2} 的屏障伤害。`
            },
            'deflectShell': {
                name: '🔄 偏折壳',
                desc: '仅 1×1 敌人携带；物理边界持续旋转，子弹反弹方向会被偏折。'
            },
            'energyArmor': {
                name: '🟡 蓄能甲',
                desc: `单次伤害超过最大生命 ${(afx.energyArmorThresholdPct || 0.20) * 100}% 时，只承受阈值部分，溢出转化为临时护盾。`
            },
            'phaseShield': {
                name: '🟣 相位护盾',
                desc: `初始与新增护盾层数 ×${afx.phaseShieldMult || 2}；每 ${afx.phaseShieldCycle || 3} 个敌方回合有 1 回合护盾失效。`
            },
            'overloadReactor': {
                name: '🔥 过量反应炉',
                desc: `本回合每累积受到最大生命 ${(afx.overloadStepPct || 0.20) * 100}% 的伤害，下次行动与移动次数 +1（最多 +${afx.overloadMaxBonus || 3}）。`
            },
            'lowDamageImmune': {
                name: '⬜ 低伤免疫',
                desc: `低于最大生命 ${(afx.lowDamageImmunePct || 0.05) * 100}% 的单次最终伤害无效。`
            },
            'runeBearer': {
                name: '通用符文掉落',
                desc: '死亡时必定掉落一个智能权重符文；每个敌方回合开始获得一个随机临时词条。'
            },
            'adaptiveRune': {
                name: '自适应符文',
                desc: '记录最近承受的属性伤害或状态效果，死亡时掉落该属性家族的符文。'
            }
        };
    }

    renderAttributeControls() {
        const container = document.getElementById('train-attr-grid');
        if (!container) return;
        container.innerHTML = '';
        
        Object.entries(this.bulletConfig).forEach(([key, val]) => {
            if (typeof val !== 'number') return;
            const item = document.createElement('div');
            item.className = 'flex flex-col gap-1 p-2 bg-slate-800/60 border border-slate-700 rounded-lg';
            item.innerHTML = `
                <div class="flex justify-between items-center">
                    <span class="text-[10px] text-slate-400 uppercase font-bold">${key}</span>
                    <span class="text-xs font-mono text-cyan-400">${val}</span>
                </div>
                <div class="flex gap-1">
                    <button onclick="game.trainingGround.adjustBullet('${key}', -1)" class="flex-1 py-1 bg-slate-700 hover:bg-slate-600 rounded text-[10px]">-</button>
                    <button onclick="game.trainingGround.adjustBullet('${key}', 1)" class="flex-1 py-1 bg-slate-700 hover:bg-slate-600 rounded text-[10px]">+</button>
                </div>
            `;
            container.appendChild(item);
        });
    }

    updateBulletPreview() {
        const preview = document.getElementById('train-bullet-preview');
        if (!preview) return;
        const cfg = this.bulletConfig;
        preview.innerHTML = `
            <div class="flex flex-wrap gap-1">
                ${cfg.damage > 10 ? `<span class="px-1.5 py-0.5 rounded bg-purple-500/20 text-purple-400 text-[10px] border border-purple-500/30">⚔️ ATK ${cfg.damage}</span>` : ''}
                ${cfg.bounce > 0 ? `<span class="px-1.5 py-0.5 rounded bg-green-500/20 text-green-400 text-[10px] border border-green-500/30">⤴️ BNC ${cfg.bounce}</span>` : ''}
                ${cfg.pierce > 0 ? `<span class="px-1.5 py-0.5 rounded bg-red-500/20 text-red-400 text-[10px] border border-red-500/30">↗️ PRC ${cfg.pierce}</span>` : ''}
                ${cfg.scatter > 0 ? `<span class="px-1.5 py-0.5 rounded bg-yellow-500/20 text-yellow-400 text-[10px] border border-yellow-500/30">🔱 SCT ${cfg.scatter}</span>` : ''}
                ${cfg.pyro > 0 ? `<span class="px-1.5 py-0.5 rounded bg-orange-500/20 text-orange-400 text-[10px] border border-orange-500/30">🔥 PYRO ${cfg.pyro}</span>` : ''}
                ${cfg.cryo > 0 ? `<span class="px-1.5 py-0.5 rounded bg-cyan-500/20 text-cyan-400 text-[10px] border border-cyan-500/30">❄️ CRYO ${cfg.cryo}</span>` : ''}
                ${cfg.lightning > 0 ? `<span class="px-1.5 py-0.5 rounded bg-blue-500/20 text-blue-400 text-[10px] border border-blue-500/30">⚡ LGT ${cfg.lightning}</span>` : ''}
                ${cfg.multicast > 0 ? `<span class="px-1.5 py-0.5 rounded bg-slate-500/20 text-slate-300 text-[10px] border border-slate-500/30">🔗 MULTI ${cfg.multicast}</span>` : ''}
                ${cfg.isLaser ? `<span class="px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-400 text-[10px] border border-emerald-500/30">🔦 LASER</span>` : ''}
            </div>
        `;
    }

    switchTab(tabName) {
        this._ensureDrawerPortal();
        this.currentTab = tabName;
        // 更新按钮样式
        document.querySelectorAll('.tab-btn').forEach((btn, idx) => {
            const targets = ['status', 'affix', 'recipe', 'damage'];
            if (targets[idx] === tabName) {
                btn.classList.add('active', 'text-amber-400', 'border-b-2', 'border-amber-400');
                btn.classList.remove('text-slate-400');
            } else {
                btn.classList.remove('active', 'text-amber-400', 'border-b-2', 'border-amber-400');
                btn.classList.add('text-slate-400');
            }
        });
        // 切换内容显示
        document.querySelectorAll('.tab-content').forEach(el => el.classList.add('hidden'));
        const tabEl = document.getElementById(`tab-${tabName}`);
        if (tabEl) tabEl.classList.remove('hidden');
        // 切换到配方图鉴时动态渲染像素插画可视化网格（点选即直达真理之书看详细说明与演示）
        if (tabName === 'recipe') {
            this.renderRecipeVisualCodex();
        }
        // 如果切换到伤害统计标签，更新显示
        if (tabName === 'damage') {
            game.ui_updateDamageStats();
        }
    }

    /**
     * [Ver 13.6 / 15.1] 底部抽屉「配方图鉴」：
     *  - 顶部新增「✦ 超凡形态速览（8 种）」可视化网格（真实 drawCompositeAmmo 微缩超凡子弹图 + 名字），一键直达真理之书对应条目；
     *  - 下方保留基础与特殊属性像素弹珠插画网格，点击任意条目直达真理之书详看公式与演示。
     */
    renderRecipeVisualCodex() {
        const tabEl = document.getElementById('tab-recipe');
        if (!tabEl) return;
        ensureTruthTranscendentCodexStyles();
        const transcendentForms = (REFINEMENT_RECIPE_LIST || []);
        const transcendentItems = transcendentForms.map(def => {
            const entryId = `truth_transcendent_${def.formKey}`;
            const previewRecipe = buildTranscendentPreviewRecipe(def.formKey, 3);
            const thumbUrl = renderCompositeAmmoThumbUrl(previewRecipe, `recipe_trans_${def.formKey}`, 40);
            const visual = thumbUrl
                ? `<img src="${thumbUrl}" alt="${def.name}" loading="lazy" />`
                : renderGameIcon(`refine:${def.formKey}`, { size: 22 });
            return `
                <button type="button" class="recipe-transcendent-tile" data-recipe-transcendent-id="${entryId}" title="点击查看${def.name}超凡效果与阶位图鉴">
                    <span class="recipe-transcendent-orb">${visual}</span>
                    <span class="recipe-transcendent-name" style="color:${def.color};">${def.shortName}</span>
                    <span class="recipe-transcendent-sub">${def.sourceLabel}系</span>
                </button>
            `;
        }).join('');

        const attrs = (TRUTH_BOOK_DATA.attributes || []);
        const gridItems = attrs.map(entry => {
            const iconSrc = getAmmoIconSrcByKey(entry.id) || getAttributeIconSrcByKey(entry.id);
            const tag = (entry.tags && entry.tags[0]) ? entry.tags[0] : '';
            const visual = iconSrc
                ? `<img src="${iconSrc}" alt="${entry.name}" class="recipe-visual-img" loading="lazy" />`
                : `<span class="recipe-visual-glyph">${entry.icon || '✦'}</span>`;
            return `
                <button type="button" class="recipe-visual-tile" data-recipe-codex-id="${entry.id}" title="点击查看${entry.name}图鉴说明与实战演示">
                    <span class="recipe-visual-orb">${visual}</span>
                    <span class="recipe-visual-name">${entry.name}</span>
                    ${tag ? `<span class="recipe-visual-tag">${tag}</span>` : ''}
                </button>
            `;
        }).join('');
        tabEl.innerHTML = `
            <div class="recipe-transcendent-section">
                <div class="recipe-visual-head">
                    <span class="recipe-visual-count">✦ 超凡形态速览（${transcendentForms.length} 种）</span>
                    <button type="button" class="pf-mini-btn recipe-open-truth-btn" data-open-truth-transcendent>📖 超凡全图鉴</button>
                </div>
                <div class="recipe-transcendent-grid">${transcendentItems}</div>
            </div>
            <div class="recipe-visual-head">
                <span class="recipe-visual-count">✦ 属性速查 · ${attrs.length}</span>
                <button type="button" class="pf-mini-btn recipe-open-truth-btn" data-open-truth-attr>📖 完整图鉴</button>
            </div>
            <div class="recipe-visual-grid">${gridItems}</div>
        `;
        tabEl.querySelector('[data-open-truth-transcendent]')?.addEventListener('click', (e) => {
            e.stopPropagation();
            if (typeof window !== 'undefined' && typeof window.game?.ui_openTruthBook === 'function') {
                window.game.ui_openTruthBook({ fromOverlay: true, categoryId: 'transcendent' });
            }
        });
        tabEl.querySelectorAll('[data-recipe-transcendent-id]').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                const id = btn.dataset.recipeTranscendentId;
                if (typeof window !== 'undefined' && typeof window.game?.ui_openTruthBook === 'function') {
                    window.game.ui_openTruthBook({ fromOverlay: true, categoryId: 'transcendent', entryId: id });
                }
            });
        });
        tabEl.querySelector('[data-open-truth-attr]')?.addEventListener('click', (e) => {
            e.stopPropagation();
            if (typeof window !== 'undefined' && typeof window.game?.ui_openTruthBook === 'function') {
                window.game.ui_openTruthBook({ fromOverlay: true, entryId: attrs[0]?.id || 'pyro' });
            }
        });
        tabEl.querySelectorAll('[data-recipe-codex-id]').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                const id = btn.dataset.recipeCodexId;
                if (typeof window !== 'undefined' && typeof window.game?.ui_openTruthBook === 'function') {
                    window.game.ui_openTruthBook({ fromOverlay: true, entryId: id });
                }
            });
        });
    }

    _stopSkillBarTurnWatch() {
        if (
            this._skillBarTurnWatchFrame
            && typeof window !== 'undefined'
            && typeof window.cancelAnimationFrame === 'function'
        ) {
            window.cancelAnimationFrame(this._skillBarTurnWatchFrame);
        }
        this._skillBarTurnWatchFrame = 0;
        this._skillBarEnemyTurnSnapshot = null;
    }

    _syncSkillBarTurnWatch() {
        const mainGame = typeof game !== 'undefined' ? game : null;
        if (
            !mainGame
            || mainGame.phase !== 'combat'
            || typeof window === 'undefined'
            || typeof window.requestAnimationFrame !== 'function'
        ) {
            this._stopSkillBarTurnWatch();
            return;
        }

        this._skillBarEnemyTurnSnapshot = !!mainGame.isEnemyTurn;
        if (this._skillBarTurnWatchFrame) return;

        const watchEnemyTurn = () => {
            const liveGame = typeof game !== 'undefined' ? game : null;
            if (
                !liveGame
                || liveGame.phase !== 'combat'
                || !document.getElementById('skill-bar')
            ) {
                this._skillBarTurnWatchFrame = 0;
                this._skillBarEnemyTurnSnapshot = null;
                return;
            }

            // Register the next frame before rendering so updateSkillBar cannot
            // create a second watcher while synchronizing this state edge.
            this._skillBarTurnWatchFrame = window.requestAnimationFrame(watchEnemyTurn);
            const nextState = !!liveGame.isEnemyTurn;
            if (nextState === this._skillBarEnemyTurnSnapshot) return;

            this._skillBarEnemyTurnSnapshot = nextState;
            this.updateSkillBar(liveGame.skillPoints ?? 0, liveGame.activeSkills || []);
        };

        this._skillBarTurnWatchFrame = window.requestAnimationFrame(watchEnemyTurn);
    }

    updateSkillBar(currentSP, activeSkills) {
        const container = document.getElementById('skill-bar');
        if (!container) {
            this._stopSkillBarTurnWatch();
            return;
        }
        currentSP = Math.max(0, Number(currentSP) || 0);
        container.innerHTML = '';
        // 仅渲染已解锁的技能，而非遍历全部 SKILL_DB
        const skillsToRender = activeSkills || [];
        const potionUnlocked = !!(game && (game.potionAlchemyUnlocked || (game.ownedRelics || []).includes('relic_sage_apothecary')));
        const preparedPotion = potionUnlocked && game ? game.preparedPotionSpell : null;
        const directSkillLimit = potionUnlocked ? 3 : 4;
        const visibleSkills = skillsToRender.slice(0, directSkillLimit);
        const overflowCount = Math.max(0, skillsToRender.length - directSkillLimit);
        container.dataset.visibleSkillCount = String(visibleSkills.length + (potionUnlocked ? 1 : 0));
        if (overflowCount > 0) {
            container.dataset.overflowSkillCount = String(overflowCount);
        } else {
            delete container.dataset.overflowSkillCount;
        }
        if (skillsToRender.length === 0 && !potionUnlocked) {
            this._stopSkillBarTurnWatch();
            return;
        }

        const maxVisibleSP = 5;
        const maxSP = Math.min(maxVisibleSP, Math.max(CONFIG.gameplay.maxSkillPoints || 0, currentSP));
        const spGems = Array.from({ length: maxSP }, (_, idx) => {
            const filled = idx < currentSP;
            return `<span class="skill-sp-gem ${filled ? 'is-full' : 'is-empty'}" aria-hidden="true"></span>`;
        }).join('');
        const head = document.createElement('div');
        head.className = 'skill-bar-head';
        head.innerHTML = `
            <span class="skill-bar-title">${potionUnlocked ? '技能 / 药剂' : '技能'}</span>
            <span class="skill-sp-readout" aria-label="SP ${currentSP}">${spGems}</span>
        `;
        container.appendChild(head);

        const grid = document.createElement('div');
        grid.className = 'skill-button-grid';
        // The Pass6 combat console reserves exactly four 40x40 touch targets.
        // Extra active skills need a later drawer/page pass; never shrink these buttons.
        visibleSkills.forEach(skill => {
            const cost = Math.max(0, Number(skill.cost) || 0);
            const btn = document.createElement('button');
            let disabledReason = '';
            if (currentSP < cost) disabledReason = 'SP不足';
            else if (!game || game.phase !== 'combat') disabledReason = '仅战斗可用';
            else if (game.isEnemyTurn) disabledReason = '敌方行动中';
            const isDisabled = disabledReason !== '';
            btn.type = 'button';
            btn.className = 'skill-button';
            btn.disabled = isDisabled;
            btn.setAttribute('aria-disabled', String(isDisabled));
            btn.title = isDisabled
                ? `${skill.name} · ${disabledReason} · ${skill.desc || ''}`
                : `${skill.name} · ${skill.desc || ''}`;
            btn.setAttribute(
                'aria-label',
                isDisabled
                    ? `${skill.name}，不可用：${disabledReason}，需要 ${cost} SP，当前 ${currentSP} SP`
                    : `${skill.name}，消耗 ${cost} SP`
            );
            if (disabledReason) btn.dataset.disabledReason = disabledReason;
            if (!isDisabled) {
                btn.style.borderColor = skill.color;
                btn.style.background = `linear-gradient(145deg, ${adjustColorBrightness(skill.color, 0.4)} 0%, rgba(15, 23, 42, 0.96) 78%)`;
                btn.style.boxShadow = `0 0 12px ${skill.color}66`;
            }
            btn.innerHTML = `
                <span class="skill-ready-mark" aria-hidden="true"></span>
                <span class="skill-button-icon" aria-hidden="true">${skill.icon}</span>
                <span class="skill-cost-badge" aria-hidden="true">${cost}</span>
                <span class="skill-disabled-reason" aria-hidden="${disabledReason ? 'false' : 'true'}">${disabledReason}</span>
            `;
            if (!isDisabled) {
                const stopProp = (e) => { e.stopPropagation(); };
                btn.addEventListener('mousedown', stopProp);
                btn.addEventListener('touchstart', stopProp, { passive: false });
                btn.onclick = (e) => {
                    e.stopPropagation();
                    game.combat_activateSkill(skill);
                };
            }
            grid.appendChild(btn);
        });
        if (potionUnlocked) {
            const potionDef = preparedPotion
                ? (POTION_SPELL_DB || []).find(p => p.id === preparedPotion.potionId)
                : null;
            const charges = Math.max(0, Number(preparedPotion?.charges) || 0);
            const maxCharges = Math.max(charges, Number(preparedPotion?.maxCharges) || 0);
            let disabledReason = '';
            if (!potionDef) disabledReason = '空槽';
            else if (charges <= 0) disabledReason = '空瓶';
            else if (!game || game.phase !== 'combat') disabledReason = '仅战斗可用';
            else if (game.isEnemyTurn) disabledReason = '敌方行动中';
            const isDisabled = disabledReason !== '';
            const color = potionDef?.color || '#94a3b8';
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'skill-button potion-skill-button';
            btn.disabled = isDisabled;
            btn.setAttribute('aria-disabled', String(isDisabled));
            btn.title = potionDef
                ? `${potionDef.name}${disabledReason ? ` · ${disabledReason}` : ''} · ${potionDef.desc || ''}`
                : '空药剂槽 · 空槽';
            btn.setAttribute(
                'aria-label',
                potionDef
                    ? `${potionDef.name}，剩余 ${charges}/${maxCharges || charges} 装药${disabledReason ? `，不可用：${disabledReason}` : ''}`
                    : '空药剂槽，不可用：空槽'
            );
            if (disabledReason) btn.dataset.disabledReason = disabledReason;
            if (!isDisabled && potionDef) {
                btn.style.borderColor = color;
                btn.style.background = `linear-gradient(145deg, ${adjustColorBrightness(color, 0.35)} 0%, rgba(15, 23, 42, 0.96) 78%)`;
                btn.style.boxShadow = `0 0 12px ${color}66`;
            }
            btn.innerHTML = `
                <span class="skill-ready-mark" aria-hidden="true"></span>
                <span class="skill-button-icon" aria-hidden="true">${potionDef?.icon || '🧪'}</span>
                <span class="skill-cost-badge" aria-hidden="true">${maxCharges ? `${charges}/${maxCharges}` : '0'}</span>
                <span class="skill-disabled-reason" aria-hidden="${disabledReason ? 'false' : 'true'}">${disabledReason}</span>
            `;
            if (!isDisabled && potionDef) {
                const stopProp = (e) => { e.stopPropagation(); };
                btn.addEventListener('mousedown', stopProp);
                btn.addEventListener('touchstart', stopProp, { passive: false });
                btn.onclick = (e) => {
                    e.stopPropagation();
                    if (game && typeof game.combat_activatePotionSpell === 'function') {
                        game.combat_activatePotionSpell();
                    }
                };
            }
            grid.appendChild(btn);
        }
        container.appendChild(grid);
        this._syncSkillBarTurnWatch();
    }

    updateSkillPoints(current, max = null) {
        if (max === null) {
            max = Math.max(CONFIG.gameplay.maxSkillPoints, current);
        }
        this.spContainer.innerHTML = '';
        for (let i = 0; i < max; i++) {
            const slot = document.createElement('div');
            slot.className = 'sp-slot';
            const gem = document.createElement('div');
            gem.className = 'sp-gem';
            if (i < current) {
                gem.classList.add('active');
                slot.style.borderColor = '#10b981';
                slot.style.boxShadow = '0 0 5px rgba(16, 185, 129, 0.3)';
            }
            slot.appendChild(gem);
            this.spContainer.appendChild(slot);
        }
    }

    updateInspectedHealth() {
        const enemy = this.hoveredEnemy;
        if (!enemy) return;
        const hp = Math.max(0, Number(enemy.hp) || 0);
        const hasLeft = !enemy.active || enemy.isDead || hp === 0;
        if (hp !== this._drawerHp || enemy.maxHp !== this._drawerMaxHp || hasLeft) {
            this._drawerHp = hp;
            this._drawerMaxHp = enemy.maxHp;
            const status = hasLeft ? (hp === 0 || enemy.isDead ? ' · 已击破' : ' · 已离场') : '';
            document.getElementById('info-hp').textContent = `生命 ${hp}/${enemy.maxHp}${status}`;
        }
        updateEnemyHealingDetails(enemy, globalThis.window?.game);
        updateEnemyPoisonDetails(enemy, globalThis.window?.game);
        const hasBerserk = !!enemy.affixes?.includes('berserk');
        if (this._drawerTemp !== enemy.temp || this._drawerHasBerserk !== hasBerserk) {
            this._drawerTemp = enemy.temp;
            this._drawerHasBerserk = hasBerserk;
            updateEnemyTemperatureDetails(enemy);
        }
        if (hasLeft) this.hoveredEnemy = null;
    }

    _bindDrawerPointerShield() {
        if (!this.drawer && typeof document !== 'undefined') {
            this.drawer = document.getElementById('info-drawer');
        }
        if (!this.drawer || this.drawer.dataset?.drawerShieldBound === 'true') return;
        if (typeof this.drawer.addEventListener !== 'function') return;
        const stopDrawerBleed = (ev) => { ev.stopPropagation?.(); };
        ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'touchstart', 'touchend'].forEach((evt) => {
            this.drawer.addEventListener(evt, stopDrawerBleed, { passive: true });
        });
        if (this.drawer.dataset) this.drawer.dataset.drawerShieldBound = 'true';
    }

    /**
     * [Ver 15.1] 抽屉顶层 Portal：非 PC 模式下自动将 #info-drawer 移挂到 document.body 顶层，
     * 彻底脱离带有 overflow:hidden 与窄幅 9:16 黑边的 #game-container 裁切；PC 模式保持归位 #pc-left-sidebar。
     */
    _ensureDrawerPortal() {
        if (typeof document === 'undefined') return null;
        if (!this.drawer) this.drawer = document.getElementById('info-drawer');
        if (!this.drawer) return null;
        this._bindDrawerPointerShield();
        const isPC = Boolean(document.body?.classList?.contains?.('pc-mode'));
        if (isPC) {
            const mount = document.getElementById('pc-left-drawer-mount');
            if (mount && this.drawer.parentElement !== mount && typeof mount.appendChild === 'function') {
                mount.appendChild(this.drawer);
            }
            if (this.drawer.dataset) {
                this.drawer.dataset.pcDrawerMigrated = 'true';
                delete this.drawer.dataset.bodyPortal;
            }
        } else {
            if (document.body && this.drawer.parentElement !== document.body && typeof document.body.appendChild === 'function') {
                document.body.appendChild(this.drawer);
            }
            if (this.drawer.dataset) {
                delete this.drawer.dataset.pcDrawerMigrated;
                this.drawer.dataset.bodyPortal = 'true';
            }
        }
        return this.drawer;
    }

    openDrawer(game = null) {
        if (hasBlockingOverlayOpen(game || globalThis.window?.game)) {
            return false;
        }
        const drawer = this._ensureDrawerPortal();
        if (!drawer) return false;
        this.isOpen = true;
        if (!drawer.dataset?.pcDrawerMigrated) {
            drawer.classList?.remove?.('translate-y-full');
        }
        return true;
    }

    showEnemyInfo(enemy) {
        // [Ver 15.1 双重拦截] 任何浮层/暂停/非战斗态绝对禁止弹出敌人信息抽屉
        if (hasBlockingOverlayOpen(globalThis.window?.game)) {
            return false;
        }
        if (!enemy || !enemy.active) {
            this.closeDrawer();
            return false;
        }
        if (this.hoveredEnemy !== enemy) {
            this._drawerHp = null;
            this._drawerTemp = null;
        }
        if (!this.openDrawer(globalThis.window?.game)) {
            return false;
        }
        this.hoveredEnemy = enemy;
        if (this.drawer?.dataset) this.drawer.dataset.enemySelected = 'true';
        const typeName = enemy.type === 'boss' ? '💀 首领' : (enemy.type === 'elite' ? '⚠️ 精英魔像' : '普通魔像');
        const typeEl = document.getElementById('info-enemy-type');
        if (typeEl) {
            typeEl.innerText = typeName;
            typeEl.className = enemy.type === 'boss' ? 'text-xl font-bold text-red-500' : (enemy.type === 'elite' ? 'text-lg font-bold text-yellow-400' : 'text-lg font-bold text-slate-200');
        }
        this.updateInspectedHealth();
        const statusList = document.getElementById('info-status-list');
        if (statusList) {
            statusList.innerHTML = '';
            if (enemy.isFrozenCurrentTurn || enemy.temp <= -100) {
                this.addStatusItem(statusList, '❄️ 深度冻结', '无法移动与行动。', 'text-cyan-300');
            } else if (enemy.temp < 0) {
                const freezeChance = Math.min(100, Math.abs(enemy.temp)) / 2;
                this.addStatusItem(statusList, '📉 低温影响', `下回合有 ${freezeChance.toFixed(0)}% 概率被冻结。`, 'text-cyan-200');
            }
            if (enemy.temp > 0 && enemy.affixes?.includes('berserk')) {
                const berserkChance = (enemy.temp / 100) * 0.5 * 100;
                this.addStatusItem(statusList, '😡 热能狂暴', `因过热，有 ${berserkChance.toFixed(0)}% 概率行动两次。`, 'text-red-400');
            }
            if (enemy.temp < 0) {
                const conductBonus = Math.min(100, 15 + Math.abs(enemy.temp) * 0.85);
                this.addStatusItem(statusList, '⚡ 导电体质', `低温使连锁闪电传导概率提升至 ${(conductBonus).toFixed(0)}%。`, 'text-purple-300');
            }
        }
        const affixContainer = document.getElementById('info-affix-list');
        if (affixContainer) {
            affixContainer.innerHTML = '';
            const affixes = Array.isArray(enemy.affixes) ? enemy.affixes : [];
            if (affixes.length === 0) {
                affixContainer.innerHTML = '<p class="text-slate-300 text-center italic mt-4">该敌人无特殊词条</p>';
            } else {
                const chipGrid = document.createElement('div');
                chipGrid.style.cssText = 'display:flex;flex-wrap:wrap;gap:6px;';
                affixes.forEach(affix => {
                    const info = this.affixDict[affix];
                    if (info) {
                        const chip = document.createElement('button');
                        chip.type = 'button';
                        chip.className = 'info-affix-chip';
                        chip.style.cssText = 'display:inline-flex;align-items:center;gap:6px;padding:6px 10px;background:#141923;border:1px solid #3c4657;color:#f0f3f5;font-size:12px;font-weight:700;border-radius:0;cursor:pointer;';
                        const iconSrc = getEnemyAffixIconSrc(affix);
                        if (iconSrc) {
                            const img = document.createElement('img');
                            img.src = iconSrc;
                            img.alt = '';
                            img.style.cssText = 'width:18px;height:18px;object-fit:contain;flex-shrink:0;';
                            chip.appendChild(img);
                        }
                        const name = document.createElement('span');
                        name.textContent = info.name;
                        const infoBadge = document.createElement('span');
                        infoBadge.textContent = 'ⓘ';
                        infoBadge.style.cssText = 'color:#f3dfaa;font-size:11px;';
                        chip.appendChild(name);
                        chip.appendChild(infoBadge);
                        chip.addEventListener('click', (ev) => {
                            ev.stopPropagation();
                            openInfoBubble(chip, {
                                title: info.name,
                                badge: '敌人词缀',
                                items: [info.desc || '暂无词缀说明'],
                                categoryId: 'enemy_affix',
                                showCodex: true,
                                game: globalThis.window?.game,
                            });
                        });
                        chipGrid.appendChild(chip);
                    }
                });
                const codexBtn = document.createElement('button');
                codexBtn.type = 'button';
                codexBtn.textContent = '📖 图鉴';
                codexBtn.style.cssText = 'display:inline-flex;align-items:center;gap:4px;padding:6px 10px;background:#181d25;border:1px solid #d4a644;color:#f3dfaa;font-size:12px;font-weight:700;border-radius:0;cursor:pointer;';
                codexBtn.addEventListener('click', (ev) => {
                    ev.stopPropagation();
                    globalThis.window?.game?.ui_openTruthBook?.({ fromOverlay: true, categoryId: 'enemy_affix' });
                });
                chipGrid.appendChild(codexBtn);
                affixContainer.appendChild(chipGrid);
            }
        }
        return true;
    }

    addStatusItem(container, title, desc, colorClass) {
        const div = document.createElement('div');
        div.className = 'flex justify-between items-start';
        div.innerHTML = `<span class="font-bold ${colorClass}">${title}</span> <span class="text-right max-w-[70%]">${desc}</span>`;
        container.appendChild(div);
    }

    // @section:drawer_state_save - 关闭前状态保存与动画准备
    closeDrawer() {
        this.isOpen = false;
        this.hoveredEnemy = null;
        if (!this.drawer && typeof document !== 'undefined') {
            this.drawer = document.getElementById('info-drawer');
        }
        if (!this.drawer) return;
        if (this.drawer.dataset) delete this.drawer.dataset.enemySelected;
        // PC 模式下 drawer 常驻展开，不隐藏
        if (!this.drawer.dataset?.pcDrawerMigrated) {
            this.drawer.classList?.add?.('translate-y-full');
        }
    }
}
// ==================== 试炼场系统 =====================

// ==================== 试炼场场景数据 ====================
// 每个场景包含：
//   setup(game)       — 初始敌人布置（必填）
//   bulletConfig      — 预设子弹配置（可选，不填则保留当前配置）
//   demoAction(game)  — 触发演示动作（可选，如自动发射子弹或触发敌人行动）
//   desc              — 场景说明文字（可选）
const BOSS_VULNERABILITY_VISUAL_BOSSES = [
    'ignis', 'glacies', 'mikro', 'devourer', 'viridis', 'tesla', 'chimera', 'ouroboros'
];

const BOSS_VULNERABILITY_VISUAL_STATES = [
    { id: 'vuln_0', label: '0%', ratio: 0, exposedTurns: 0, breakTimer: 0, recoverTimer: 0 },
    { id: 'vuln_25', label: '25%', ratio: 0.25, exposedTurns: 0, breakTimer: 0, recoverTimer: 0 },
    { id: 'vuln_50', label: '50%', ratio: 0.5, exposedTurns: 0, breakTimer: 0, recoverTimer: 0 },
    { id: 'vuln_75', label: '75%', ratio: 0.75, exposedTurns: 0, breakTimer: 0, recoverTimer: 0 },
    { id: 'break', label: '破绽爆开', ratio: 1, exposedTurns: 1, breakTimer: 34, recoverTimer: 0 },
    { id: 'exposed', label: '暴露停摆', ratio: 1, exposedTurns: 1, breakTimer: 0, recoverTimer: 0 },
    { id: 'recover', label: '恢复闭合', ratio: 0, exposedTurns: 0, breakTimer: 0, recoverTimer: 32 }
];

const BOSS_VULNERABILITY_EXPOSED_PARTS = {
    ignis: 'furnace_gate',
    glacies: 'frozen_joint',
    mikro: 'fission_core',
    devourer: 'maw_throat',
    viridis: 'symbiote_heart',
    tesla: 'phase_core',
    chimera: 'chaos_reactor',
    ouroboros: 'rotation_node'
};

function resolveBossVulnerabilityAttrs(bossId, rotationIndex = 0) {
    const cfg = CONFIG.balance.bossConfigs?.[bossId]?.vulnerability || {};
    if (cfg.dynamic) {
        const sets = cfg.rotationAttrs || [];
        return sets.length > 0 ? sets[Math.max(0, rotationIndex) % sets.length] || [] : [];
    }
    return cfg.attrs || [];
}

function setupBossVulnerabilityVisualState(boss, bossId, state, rotationIndex = 0) {
    if (!boss || !state) return;
    const threshold = Math.max(1, boss._bossVulnerabilityThreshold || 4);
    const ratio = Math.max(0, Math.min(1, state.ratio || 0));
    boss._bossVulnerabilityMode = 'visual_acceptance';
    boss._bossVulnerabilityThreshold = threshold;
    boss._bossVulnerabilityProgress = Math.floor(threshold * Math.min(0.99, ratio));
    boss._bossVulnerabilityVisualRatio = ratio;
    boss._bossVulnerabilityVisualAttrs = resolveBossVulnerabilityAttrs(bossId, rotationIndex).slice(0, 2);
    boss._bossVulnerabilityExposedTurns = state.exposedTurns || 0;
    boss._bossVulnerabilityExposedHits = 0;
    boss._bossVulnerabilityExposedPart = BOSS_VULNERABILITY_EXPOSED_PARTS[bossId] || 'core';
    boss._bossVulnerabilityBreakTimer = state.breakTimer || 0;
    boss._bossVulnerabilityRecoverTimer = state.recoverTimer || 0;
    boss._willMoveThisTurn = state.exposedTurns > 0 ? false : boss._willMoveThisTurn;
    if (bossId === 'ouroboros') {
        boss.rotationIndex = rotationIndex % 3;
    }
}

function getOuroborosOrbitAttachmentSlots() {
    const slots = CONFIG.balance.bossConfigs?.ouroboros?.orbitAttachments;
    return Array.isArray(slots) ? slots : [];
}

function clearOuroborosOrbitEchoes(game) {
    if (!game || !Array.isArray(game.enemies)) return;
    game.enemies = game.enemies.filter(enemy =>
        !(enemy?.bossOwnerId === 'ouroboros' && enemy?.bossMinionRole === 'orbit_echo')
    );
}

function setupOuroborosAttachmentSlotAcceptance(game, slotIndex = 0) {
    if (!game || typeof game.spawn_spawnBoss !== 'function') return null;
    const slots = getOuroborosOrbitAttachmentSlots();
    if (slots.length === 0) return null;

    const normalizedIndex = ((Math.floor(slotIndex) % slots.length) + slots.length) % slots.length;
    const slot = slots[normalizedIndex];
    let boss = game.enemies?.find(enemy => enemy?.type === 'boss' && enemy?.bossType === 'ouroboros');
    if (!boss) boss = game.spawn_spawnBoss('ouroboros', true);
    if (!boss) return null;

    clearOuroborosOrbitEchoes(game);
    boss._pendingEntrance = false;
    boss.entranceTimer = 1;
    if (typeof boss.dropTargetY === 'number') boss.pos.y = boss.dropTargetY;
    boss.rotationTurnCount = 0;
    boss._ouroborosOrbitInitialized = true;
    if (typeof boss._applyOuroborosAttachment === 'function') {
        boss._applyOuroborosAttachment(normalizedIndex, game, { feedback: false });
    }

    game._ouroborosAttachmentSlotAcceptance = { slotIndex: normalizedIndex };
    return { boss, slot, slotIndex: normalizedIndex };
}

function advanceOuroborosAttachmentSlotAcceptance(game) {
    const slots = getOuroborosOrbitAttachmentSlots();
    if (slots.length === 0) return null;
    const cursor = game?._ouroborosAttachmentSlotAcceptance || { slotIndex: -1 };
    const result = setupOuroborosAttachmentSlotAcceptance(game, (cursor.slotIndex || 0) + 1);

    const descEl = document.getElementById('train-scenario-desc');
    if (descEl && result?.slot) {
        descEl.textContent = `Ouroboros attachment slot: ${result.slot.id}. The six slot sprites are mounted on the boss ring; no orbit_echo minion is spawned in this acceptance scene.`;
    }
    return result;
}

function setupSkillTrainingTargets(game) {
    if (!game) return;
    const w = game.enemyWidth || 60;
    const h = game.enemyHeight || 60;
    const top = game.combatGridTopY || 80;
    const makeEnemy = (col, row, hp, type = 'normal', affixes = []) => {
        const x = col * w + w / 2;
        const y = top + row * h + h / 2;
        return new Enemy(x, y, w, h, hp, hp, type, affixes);
    };

    game.round = Math.max(12, Number(game.round) || 1);
    game.enemies.push(
        makeEnemy(1, 0, 420),
        makeEnemy(3, 0, 420),
        makeEnemy(2, 1, 760, 'elite', ['shield']),
        makeEnemy(0, 2, 360),
        makeEnemy(4, 2, 360)
    );
}

const TRAINING_SCENARIOS = {
    categories: [
        { id: 'enemy', name: '敌人词条' },
        { id: 'attribute', name: '属性效果' },
        { id: 'boss', name: '首领机制' },
        { id: 'skill', name: '主动技能' },
        { id: 'runeword', name: '符文词条' },
        { id: 'resonance', name: '属性共鸣' },
        { id: 'relic', name: '遗物/精华' },
        { id: 'v2matrix', name: '敌人 V2 矩阵' },
        { id: 'enemy_v2', name: '敌人 V2 / 美术验收' }
    ],
    scenarios: [
        // ── 敌人词条 ──────────────────────────────────────────────────
        {
            id: 'active_skill_sandbox',
            categoryId: 'skill',
            name: '主动技能沙盒',
            icon: '✨',
            desc: '[主动技能] 预置一组前排/后排/护盾敌人，并临时补满 SP。底部“技能测试”面板可选择任意 SKILL_DB 技能释放；强化类技能会作用于当前子弹配方。',
            keepSidebarOpenOnDemo: true,
            setup: (game) => {
                setupSkillTrainingTargets(game);
            },
            bulletConfig: { damage: 35, bounce: 2, pierce: 1, scatter: 0, multicast: 1, pyro: 1, cryo: 0, lightning: 0, wind: 0, isLaser: false, isMatryoshka: false, type: 'normal' },
            demoAction: (game, tg) => {
                tg.refillSkillPoints();
                tg.activateSkillForTest(tg.selectedSkillId || 'skill_arcane_missiles');
            }
        },
        {
            id: 'enemy_shield',
            categoryId: 'enemy',
            name: '护盾魔像',
            icon: '🛡️',
            desc: '护盾减伤 50%，激光可被反射。建议用激光子弹测试反射效果。',
            setup: (game) => {
                const x = 2.5 * game.enemyWidth + game.enemyWidth / 2;
                const y = game.combatGridTopY + 1 * game.enemyHeight + game.enemyHeight / 2;
                const enemy = new Enemy(x, y, 60, 60, 500, 500, 'normal', ['shield']);
                enemy.shieldCharges = 1 + (game.round || 0);
                game.enemies.push(enemy);
            },
            bulletConfig: { damage: 30, bounce: 0, pierce: 0, scatter: 0, multicast: 0, pyro: 0, cryo: 0, lightning: 0, wind: 0, isLaser: true, isMatryoshka: false, type: 'normal', laser: 5 },
            demoAction: (game) => { game.phase_enemy_startLogic(); }
        },
        {
            id: 'enemy_radiant_aegis',
            categoryId: 'enemy',
            name: '流彩护盾',
            icon: '✦',
            desc: '超级精英词条：流彩盾未破时每回合自增；满层后再次获取会为周围一格敌人增加 1 层护盾。此场景演示精英半强度版本。',
            setup: (game) => {
                const w = game.enemyWidth;
                const h = game.enemyHeight;
                const top = game.combatGridTopY;
                const core = new Enemy(2.5 * w + w / 2, top + h / 2, 60, 60, 600, 600, 'elite', ['radiantAegis']);
                if (typeof core._initRadiantAegis === 'function') core._initRadiantAegis();
                const left = new Enemy(1.5 * w + w / 2, top + h / 2, 60, 60, 220, 220);
                const right = new Enemy(3.5 * w + w / 2, top + h / 2, 60, 60, 220, 220);
                game.enemies.push(left, core, right);
            },
            bulletConfig: { damage: 80, bounce: 0, pierce: 0, scatter: 0, multicast: 0, pyro: 0, cryo: 0, lightning: 0, wind: 0, isLaser: false, isMatryoshka: false, type: 'normal' },
            demoAction: (game) => { game.phase_enemy_startLogic(); }
        },
        {
            id: 'enemy_clone',
            categoryId: 'enemy',
            name: '分身魔像',
            icon: '🦠',
            desc: '受击有 20% 概率分裂，回合开始有 50% 概率分裂。可迅速填满战场。',
            setup: (game) => {
                const x = 2.5 * game.enemyWidth + game.enemyWidth / 2;
                const y = game.combatGridTopY + 1 * game.enemyHeight + game.enemyHeight / 2;
                game.enemies.push(new Enemy(x, y, 60, 60, 300, 300, 'normal', ['clone']));
            },
            bulletConfig: { damage: 10, bounce: 3, pierce: 0, scatter: 0, multicast: 0, pyro: 0, cryo: 0, lightning: 0, wind: 0, isLaser: false, isMatryoshka: false, type: 'normal' },
            demoAction: (game) => { game.phase_enemy_startLogic(); }
        },
        {
            id: 'enemy_haste',
            categoryId: 'enemy',
            name: '极速魔像',
            icon: '⚡',
            desc: '每回合额外追加一次冲刺移动，速度是普通敌人的两倍。',
            setup: (game) => {
                const x = 2.5 * game.enemyWidth + game.enemyWidth / 2;
                const y = game.combatGridTopY + 0 * game.enemyHeight + game.enemyHeight / 2;
                game.enemies.push(new Enemy(x, y, 60, 60, 200, 200, 'normal', ['haste']));
            },
            demoAction: (game) => { game.phase_enemy_startLogic(); }
        },
        {
            id: 'enemy_berserk',
            categoryId: 'enemy',
            name: '狂暴魔像',
            icon: '😡',
            desc: '每回合自动升温 +20°C，温度结算执行两次。过热时有概率触发狂暴。',
            setup: (game) => {
                const x = 2.5 * game.enemyWidth + game.enemyWidth / 2;
                const y = game.combatGridTopY + 1 * game.enemyHeight + game.enemyHeight / 2;
                const e = new Enemy(x, y, 60, 60, 300, 300, 'normal', ['berserk', 'healer']);
                e.temp = 150;
                const ally = new Enemy(x - game.enemyWidth, y, 60, 60, 50, 200);
                game.enemies.push(e, ally);
            },
            demoAction: (game) => { game.phase_enemy_startLogic(); }
        },
        {
            id: 'enemy_healer',
            categoryId: 'enemy',
            name: '治愈魔像',
            icon: '💖',
            desc: '回合行动时治疗周围友军。优先消灭治疗者，否则伤害难以积累。',
            setup: (game) => {
                const y = game.combatGridTopY + 1 * game.enemyHeight + game.enemyHeight / 2;
                const e1 = new Enemy(1.5 * game.enemyWidth + game.enemyWidth / 2, y, 60, 60, 100, 200);
                const healer = new Enemy(2.5 * game.enemyWidth + game.enemyWidth / 2, y, 60, 60, 200, 200, 'normal', ['healer']);
                const e2 = new Enemy(3.5 * game.enemyWidth + game.enemyWidth / 2, y, 60, 60, 100, 200);
                game.enemies.push(e1, healer, e2);
            },
            // @section:drawer_rune_grid_finalize - 符文网格最终化与合成判断
            demoAction: (game) => { game.phase_enemy_startLogic(); }
        },
        {
            id: 'enemy_devour',
            categoryId: 'enemy',
            name: '贪食魔像',
            icon: '👅',
            desc: '每回合有概率吞噬相邻友军，继承其血量与词条，被吞噬单位立即死亡。',
            setup: (game) => {
                const y = game.combatGridTopY + 1 * game.enemyHeight + game.enemyHeight / 2;
                const food = new Enemy(2 * game.enemyWidth + game.enemyWidth / 2, y, 60, 60, 100, 100, 'normal', ['clone']);
                const eater = new Enemy(3 * game.enemyWidth + game.enemyWidth / 2, y, 60, 60, 200, 500, 'normal', ['devour']);
                game.enemies.push(food, eater);
            },
            demoAction: (game) => { game.phase_enemy_startLogic(); }
        },
        {
            id: 'enemy_jump',
            categoryId: 'enemy',
            name: '跳跃魔像',
            icon: '🦘',
            desc: '前方被阻挡时可直接跳过障碍物继续前进，无视阻挡。',
            setup: (game) => {
                const x = 2.5 * game.enemyWidth + game.enemyWidth / 2;
                const blocker = new Enemy(x, game.combatGridTopY + 1 * game.enemyHeight + game.enemyHeight / 2, 60, 60, 100, 100);
                const jumper = new Enemy(x, game.combatGridTopY + 0 * game.enemyHeight + game.enemyHeight / 2, 60, 60, 200, 200, 'normal', ['jump']);
                game.enemies.push(blocker, jumper);
            },
            demoAction: (game) => { game.phase_enemy_startLogic(); }
        },
        {
            id: 'enemy_regen',
            categoryId: 'enemy',
            name: '再生魔像',
            icon: '💚',
            desc: '每回合自动回复一定比例血量。需在回合间隙造成足够伤害才能击杀。',
            setup: (game) => {
                const x = 2.5 * game.enemyWidth + game.enemyWidth / 2;
                const y = game.combatGridTopY + 1 * game.enemyHeight + game.enemyHeight / 2;
                const e = new Enemy(x, y, 60, 60, 500, 500, 'normal', ['regen']);
                e.hp = 200;
                game.enemies.push(e);
            },
            demoAction: (game) => { game.phase_enemy_startLogic(); }
        },
        // ── 属性效果 ──────────────────────────────────────────────────
        {
            id: 'enemy_rune_bearer',
            categoryId: 'enemy',
            name: '通用符文敌人',
            icon: 'R',
            desc: '死亡时必掉通用智能符文；每个敌方回合开始随机获得一个临时词条。',
            setup: (game) => {
                const x = 2.5 * game.enemyWidth + game.enemyWidth / 2;
                const y = game.combatGridTopY + 1 * game.enemyHeight + game.enemyHeight / 2;
                game.enemies.push(new Enemy(x, y, 60, 60, 420, 420, 'elite', ['runeBearer']));
            },
            bulletConfig: { damage: 120, bounce: 0, pierce: 0, scatter: 0, multicast: 0, pyro: 0, cryo: 0, lightning: 0, wind: 0, isLaser: false, isMatryoshka: false, type: 'normal' },
            demoAction: (game) => { game.phase_enemy_startLogic(); }
        },
        {
            id: 'enemy_adaptive_rune',
            categoryId: 'enemy',
            name: '自适应符文敌人',
            icon: 'A',
            desc: '受到属性伤害或属性效果后切换当前符文家族；死亡时掉落该家族符文。',
            setup: (game) => {
                const x = 2.5 * game.enemyWidth + game.enemyWidth / 2;
                const y = game.combatGridTopY + 1 * game.enemyHeight + game.enemyHeight / 2;
                game.enemies.push(new Enemy(x, y, 60, 60, 520, 520, 'elite', ['adaptiveRune']));
            },
            bulletConfig: { damage: 80, bounce: 0, pierce: 0, scatter: 0, multicast: 0, pyro: 1, cryo: 0, lightning: 0, wind: 0, isLaser: false, isMatryoshka: false, type: 'normal' },
            demoAction: (game) => {
                const target = game.enemies.find(e => e.active && (e.affixes || []).includes('adaptiveRune'));
                if (target) target.takeDamage(40, { config: { pyro: 1 }, pos: target.pos });
            }
        },
        {
            id: 'attr_bounce',
            categoryId: 'attribute',
            name: '弹性',
            icon: '⤴️',
            desc: '子弹在敌人间弹射，适合密集怪群。弹跳次数越多，连击越多。',
            setup: (game) => {
                const w = game.enemyWidth, h = game.enemyHeight, top = game.combatGridTopY;
                game.enemies.push(
                    new Enemy(1.5 * w + w/2, top + 2 * h + h/2, 60, 60, 500),
                    new Enemy(3.5 * w + w/2, top + 2 * h + h/2, 60, 60, 500),
                    new Enemy(2.5 * w + w/2, top + 1 * h + h/2, 60, 60, 500),
                    new Enemy(0.5 * w + w/2, top + 0 * h + h/2, 60, 60, 300),
                    new Enemy(4.5 * w + w/2, top + 0 * h + h/2, 60, 60, 300)
                );
            },
            bulletConfig: { damage: 15, bounce: 8, pierce: 0, scatter: 0, multicast: 0, pyro: 0, cryo: 0, lightning: 0, wind: 0, isLaser: false, isMatryoshka: false, type: 'normal' },
            demoAction: (game, tg) => {
                const vel = new Vec2(2, -18);
                game.spawn_spawnBullet(game.width / 2, game.height - 100, vel, { ...tg.bulletConfig }, null, true);
            }
        },
        {
            id: 'attr_pierce',
            categoryId: 'attribute',
            name: '穿透',
            icon: '↗️',
            desc: '子弹穿透敌人身体，直接打击后排目标，适合纵列排布的敌人。',
            setup: (game) => {
                const x = 2.5 * game.enemyWidth + game.enemyWidth / 2;
                for (let i = 0; i < 5; i++) {
                    game.enemies.push(new Enemy(x, game.combatGridTopY + i * game.enemyHeight + game.enemyHeight / 2, 60, 60, 200));
                }
            },
            bulletConfig: { damage: 20, bounce: 0, pierce: 5, scatter: 0, multicast: 0, pyro: 0, cryo: 0, lightning: 0, wind: 0, isLaser: false, isMatryoshka: false, type: 'normal' },
            demoAction: (game, tg) => {
                const vel = new Vec2(0, -20);
                game.spawn_spawnBullet(game.width / 2, game.height - 100, vel, { ...tg.bulletConfig }, null, true);
            }
        },
        {
            id: 'attr_scatter',
            categoryId: 'attribute',
            name: '散射',
            icon: '🔱',
            desc: '子弹飞行时向两侧分裂出小型子弹，扩大打击覆盖面。',
            setup: (game) => {
                const w = game.enemyWidth, h = game.enemyHeight, top = game.combatGridTopY;
                game.enemies.push(new Enemy(2.5 * w + w/2, top + 2 * h + h/2, 60, 60, 1000));
                [{c:1.5,r:1},{c:3.5,r:1},{c:0.5,r:2},{c:4.5,r:2},{c:1.5,r:3},{c:3.5,r:3}].forEach(p => {
                    game.enemies.push(new Enemy(p.c * w + w/2, top + p.r * h + h/2, 60, 60, 100));
                });
            },
            bulletConfig: { damage: 12, bounce: 0, pierce: 0, scatter: 8, multicast: 0, pyro: 0, cryo: 0, lightning: 0, wind: 0, isLaser: false, isMatryoshka: false, type: 'normal' },
            demoAction: (game, tg) => {
                const vel = new Vec2(0, -15);
                game.spawn_spawnBullet(game.width / 2, game.height - 100, vel, { ...tg.bulletConfig }, null, true);
            }
        },
        {
            id: 'attr_cryo',
            categoryId: 'attribute',
            name: '冰霜',
            icon: '❄️',
            desc: '降低敌人温度。低温触发【易伤】，-100°C 触发【冻结】使敌人无法行动。',
            setup: (game) => {
                const x = 2.5 * game.enemyWidth + game.enemyWidth / 2;
                const y = game.combatGridTopY + 1 * game.enemyHeight + game.enemyHeight / 2;
                const e = new Enemy(x, y, 60, 60, 2000);
                e.temp = -100;
                game.enemies.push(e);
            },
            bulletConfig: { damage: 100, bounce: 0, pierce: 0, scatter: 0, multicast: 0, pyro: 0, cryo: 0, lightning: 0, wind: 0, isLaser: false, isMatryoshka: false, type: 'normal' },
            demoAction: (game, tg) => {
                const vel = new Vec2(0, -15);
                game.spawn_spawnBullet(game.width / 2, game.height - 100, vel, { ...tg.bulletConfig }, null, true);
            }
        },
        {
            id: 'attr_pyro',
            categoryId: 'attribute',
            name: '火焰',
            icon: '🔥',
            desc: '火弹命中会升温。回合末，120°C 灼烧 15 点，200°C 灼烧 50 点。继续升温的增伤逐渐减少。持有余烬保险丝时，过热后的火弹命中还有机会引发范围爆炸。',
            setup: (game) => {
                const w = game.enemyWidth, h = game.enemyHeight, top = game.combatGridTopY;
                game.enemies.push(new Enemy(2.5 * w + w/2, top + 1 * h + h/2, 60, 60, 1500));
                [{c:1.5,r:0},{c:2.5,r:0},{c:3.5,r:0},{c:1.5,r:1},{c:3.5,r:1},{c:1.5,r:2},{c:2.5,r:2},{c:3.5,r:2}].forEach(p => {
                    game.enemies.push(new Enemy(p.c * w + w/2, top + p.r * h + h/2, 60, 60, 300));
                });
            },
            bulletConfig: { damage: 10, bounce: 0, pierce: 0, scatter: 0, multicast: 0, pyro: 600, cryo: 0, lightning: 0, wind: 0, isLaser: false, isMatryoshka: false, type: 'normal' },
            demoAction: (game, tg) => {
                const vel = new Vec2(0, -15);
                game.spawn_spawnBullet(game.width / 2, game.height - 100, vel, { ...tg.bulletConfig }, null, true);
            }
        },
        {
            id: 'attr_lightning',
            categoryId: 'attribute',
            name: '闪电',
            icon: '⚡',
            desc: '命中触发连锁闪电。目标温度越低（冰冻状态）连锁概率越高，最多连锁 100 次。',
            setup: (game) => {
                // @section:drawer_reward_calc - 奖励计算：属性汇总与等级提升
                const w = game.enemyWidth, h = game.enemyHeight, top = game.combatGridTopY;
                for (let r = 0; r < 4; r++) {
                    for (let c = 1; c < 4; c++) {
                        const e = new Enemy((c + 0.5) * w + w/2, top + r * h + h/2, 60, 60, 500);
                        e.temp = -100;
                        game.enemies.push(e);
                    }
                }
            },
            bulletConfig: { damage: 15, bounce: 0, pierce: 0, scatter: 0, multicast: 0, pyro: 0, cryo: 0, lightning: 10, wind: 0, isLaser: false, isMatryoshka: false, type: 'normal' },
            demoAction: (game, tg) => {
                const vel = new Vec2(0, -15);
                game.spawn_spawnBullet(game.width / 2, game.height - 100, vel, { ...tg.bulletConfig }, null, true);
            }
        },
        {
            id: 'attr_laser',
            categoryId: 'attribute',
            name: '激光',
            icon: '🔦',
            desc: '瞬时射线，对路径上所有敌人造成伤害。激光可被护盾反射，改变方向。',
            setup: (game) => {
                const w = game.enemyWidth, h = game.enemyHeight, top = game.combatGridTopY;
                for (let i = 0; i < 6; i++) {
                    const col = i % 2 === 0 ? 1.5 : 3.5;
                    const row = Math.floor(i / 2);
                    game.enemies.push(new Enemy(col * w + w/2, top + row * h + h/2, 60, 60, 300));
                }
            },
            bulletConfig: { damage: 40, bounce: 0, pierce: 0, scatter: 0, multicast: 0, pyro: 0, cryo: 0, lightning: 0, wind: 0, isLaser: true, isMatryoshka: false, type: 'normal', laser: 10 },
            demoAction: (game, tg) => {
                const recipe = { ...tg.bulletConfig };
                if (recipe.laser > 0) recipe.isLaser = true;
                const vel = new Vec2(2, -15);
                game.spawn_spawnBullet(game.width / 2, game.height - 100, vel, recipe, null, true);
            }
        },
        {
            id: 'attr_wind',
            categoryId: 'attribute',
            name: '风暴',
            icon: '🌪️',
            desc: '命中点生成风暴法阵，持续发射风刃攻击附近敌人。',
            setup: (game) => {
                const x = 2.5 * game.enemyWidth + game.enemyWidth / 2;
                const y = game.combatGridTopY + 1 * game.enemyHeight + game.enemyHeight / 2;
                game.enemies.push(new Enemy(x, y, 60, 60, 1000));
            },
            bulletConfig: { damage: 5, bounce: 4, pierce: 0, scatter: 0, multicast: 0, pyro: 0, cryo: 0, lightning: 0, wind: 1, isLaser: false, isMatryoshka: false, type: 'normal' },
            demoAction: (game, tg) => {
                const recipe = { ...tg.bulletConfig };
                if (recipe.wind > 0) { recipe.level = 1; recipe.wind_lv = 1; }
                const vel = new Vec2(5, -15);
                game.spawn_spawnBullet(game.width / 2, game.height - 100, vel, recipe, null, true);
            }
        },
        {
            id: 'attr_venom',
            categoryId: 'attribute',
            name: '毒素',
            icon: '☠️',
            desc: '命中叠加毒层，造成持续伤害。毒层越高，每秒伤害越高。适合高血量敌人。',
            setup: (game) => {
                const w = game.enemyWidth, h = game.enemyHeight, top = game.combatGridTopY;
                game.enemies.push(new Enemy(2.5 * w + w/2, top + 1 * h + h/2, 60, 60, 3000));
                [{c:1.5,r:1},{c:3.5,r:1}].forEach(p => {
                    game.enemies.push(new Enemy(p.c * w + w/2, top + p.r * h + h/2, 60, 60, 2000));
                });
            },
            bulletConfig: { damage: 8, bounce: 0, pierce: 0, scatter: 0, multicast: 0, pyro: 0, cryo: 0, lightning: 0, wind: 0, venom: 15, isLaser: false, isMatryoshka: false, type: 'normal' },
            demoAction: (game, tg) => {
                const vel = new Vec2(0, -15);
                game.spawn_spawnBullet(game.width / 2, game.height - 100, vel, { ...tg.bulletConfig }, null, true);
            }
        },
        {
            id: 'attr_overcharge',
            categoryId: 'attribute',
            name: '超载',
            icon: '💥',
            desc: '命中时引发超载爆炸，对命中点周围敌人造成范围伤害。适合密集怪群。',
            setup: (game) => {
                const w = game.enemyWidth, h = game.enemyHeight, top = game.combatGridTopY;
                game.enemies.push(new Enemy(2.5 * w + w/2, top + 1 * h + h/2, 60, 60, 1200));
                [{c:1.5,r:0},{c:2.5,r:0},{c:3.5,r:0},{c:1.5,r:1},{c:3.5,r:1},{c:1.5,r:2},{c:2.5,r:2},{c:3.5,r:2}].forEach(p => {
                    game.enemies.push(new Enemy(p.c * w + w/2, top + p.r * h + h/2, 60, 60, 300));
                });
            },
            bulletConfig: { damage: 15, bounce: 0, pierce: 0, scatter: 0, multicast: 0, pyro: 0, cryo: 0, lightning: 0, wind: 0, overcharge: 15, isLaser: false, isMatryoshka: false, type: 'normal' },
            demoAction: (game, tg) => {
                const vel = new Vec2(0, -15);
                game.spawn_spawnBullet(game.width / 2, game.height - 100, vel, { ...tg.bulletConfig }, null, true);
            }
        },
        {
            id: 'attr_echo',
            categoryId: 'attribute',
            name: '回响',
            icon: '🔁',
            desc: '命中时有概率分裂出回响子弹，继承部分属性向附近敌人飞行。适合扩大打击覆盖面。',
            setup: (game) => {
                const w = game.enemyWidth, h = game.enemyHeight, top = game.combatGridTopY;
                for (let r = 0; r < 3; r++) {
                    for (let c = 1; c < 4; c++) {
                        game.enemies.push(new Enemy((c + 0.5) * w + w/2, top + r * h + h/2, 60, 60, 400));
                    }
                }
            },
            bulletConfig: { damage: 15, bounce: 2, pierce: 0, scatter: 0, multicast: 0, pyro: 0, cryo: 0, lightning: 0, wind: 0, echo: 15, isLaser: false, isMatryoshka: false, type: 'normal' },
            demoAction: (game, tg) => {
                const vel = new Vec2(1, -16);
                game.spawn_spawnBullet(game.width / 2, game.height - 100, vel, { ...tg.bulletConfig }, null, true);
            }
        },
        // ── Boss 机制 ──────────────────────────────────────────────────
        {
            id: 'boss_ignis',
            categoryId: 'boss',
            name: '熔炉守卫·伊格尼斯',
            icon: '🔥',
            desc: '护盾+极速。狂暴后每回合升温 +30°C 并对周围敌人火焰溅射。破绽谱：穿透/火焰。',
            setup: (game) => { game.spawn_spawnBoss('ignis', false); },
            bulletConfig: { damage: 50, bounce: 0, pierce: 3, scatter: 0, multicast: 0, pyro: 200, cryo: 0, lightning: 0, wind: 0, isLaser: false, isMatryoshka: false, type: 'normal' },
            demoAction: (game) => { game.phase_enemy_startLogic(); }
        },
        {
            id: 'boss_glacies',
            categoryId: 'boss',
            name: '霜晶缝合怪·格拉西斯',
            icon: '❄️',
            desc: '跳跃+再生。回合与落地会在战场内缝合霜缝，使敌人短暂减伤、回血并获得护盾；冰霜可冻结下一次霜缝，穿透可切断霜缝。破绽谱：冰霜/穿透。',
            setup: (game) => { game.spawn_spawnBoss('glacies', false); },
            bulletConfig: { damage: 50, bounce: 0, pierce: 3, scatter: 0, multicast: 0, pyro: 0, cryo: 200, lightning: 0, wind: 0, isLaser: false, isMatryoshka: false, type: 'normal' },
            demoAction: (game) => { game.phase_enemy_startLogic(); }
        },
        {
            id: 'boss_mikro',
            categoryId: 'boss',
            name: '裂变母体·米克罗',
            icon: '🦠',
            desc: '分身+治疗。每个存活分身提供 10% 减伤（上限 50%）。破绽谱：闪电/散射。',
            setup: (game) => { game.spawn_spawnBoss('mikro', false); },
            bulletConfig: { damage: 20, bounce: 0, pierce: 0, scatter: 5, multicast: 0, pyro: 0, cryo: 0, lightning: 8, wind: 0, isLaser: false, isMatryoshka: false, type: 'normal' },
            demoAction: (game) => { game.phase_enemy_startLogic(); }
        },
        {
            id: 'boss_devourer',
            categoryId: 'boss',
            name: '贪婪之渊·噬神者',
            icon: '👅',
            desc: '深渊胃域+护盾。每回合拉拽并召唤养料，吞噬胃域内所有非首领敌人并转化为护盾；狂暴后吞噬范围扩至全屏。破绽谱：弹跳/激光。',
            setup: (game) => { game.spawn_spawnBoss('devourer', false); },
            bulletConfig: { damage: 40, bounce: 5, pierce: 0, scatter: 0, multicast: 0, pyro: 0, cryo: 0, lightning: 0, wind: 0, isLaser: true, isMatryoshka: false, type: 'normal', laser: 8 },
            demoAction: (game) => { game.phase_enemy_startLogic(); }
        },
        {
            id: 'boss_viridis',
            categoryId: 'boss',
            name: '翠绿共生体·维里迪斯',
            icon: '🍃',
            desc: '再生+治疗+活体护甲。专属孢子侍体和治疗会积累孢甲资源，资源达阈值为侍体/自身补活体护甲；非火毒破甲会反哺孢甲，火焰/毒素会蚀甲并削减资源。破绽谱：火焰/毒素。',
            setup: (game) => { game.spawn_spawnBoss('viridis', true); },
            bulletConfig: { damage: 45, bounce: 0, pierce: 0, scatter: 0, multicast: 0, pyro: 180, cryo: 0, lightning: 0, wind: 0, venom: 6, isLaser: false, isMatryoshka: false, type: 'normal' },
            demoAction: (game) => { game.phase_enemy_startLogic(); }
        },
        {
            id: 'boss_tesla',
            categoryId: 'boss',
            name: '导体矩阵·特斯拉',
            icon: '⚡',
            desc: '导体网络+连锁电弧。进入战斗后以窄菱形导体核心承载电流，破绽谱：冰霜/弹跳。',
            setup: (game) => { game.spawn_spawnBoss('tesla', true); },
            bulletConfig: { damage: 42, bounce: 5, pierce: 0, scatter: 0, multicast: 0, pyro: 0, cryo: 180, lightning: 0, wind: 0, isLaser: false, isMatryoshka: false, type: 'normal' },
            demoAction: (game) => { game.phase_enemy_startLogic(); }
        },
        {
            id: 'boss_chimera',
            categoryId: 'boss',
            name: '缝合奇美拉·喀迈拉',
            icon: '◇',
            desc: '热核吞噬+流彩转盾。每回合左侧生成低温养料、右侧生成高温养料，共 2-3 名且无狂暴词条；吞噬时吃两个目标，左侧倾向低温、右侧倾向高温。吞噬温度会一比一转为热核/冰核，冷热抵消时 100% 生成流彩护盾，狂暴阶段护盾量翻倍。破绽谱：毒素/激光。',
            setup: (game) => { game.spawn_spawnBoss('chimera', true); },
            bulletConfig: { damage: 46, bounce: 0, pierce: 0, scatter: 0, multicast: 0, pyro: 0, cryo: 0, lightning: 0, wind: 0, venom: 6, isLaser: true, isMatryoshka: false, type: 'normal', laser: 8 },
            demoAction: (game) => { game.phase_enemy_startLogic(); }
        },
        {
            id: 'boss_ouroboros',
            categoryId: 'boss',
            name: '永恒回声·奥罗波罗斯',
            icon: '🔄',
            desc: '六附体轮转。每回合前位附体更换并授予护盾、治疗、召唤、位移、吞噬、加速六类机制；当前附体决定破绽谱，打满破绽会封印该附体并改变轮转节奏。',
            setup: (game) => { game.spawn_spawnBoss('ouroboros', true); },
            demoAction: (game) => { game.phase_enemy_startLogic(); }
        },
        {
            id: 'boss_ouroboros_attachment_slots',
            categoryId: 'boss',
            name: '奥罗波罗斯·附体槽验收',
            icon: '⬡',
            keepSidebarOpenOnDemo: true,
            desc: '使用真实的奥罗波罗斯首领逐槽预览六个附体槽贴图。点击触发演示会依次切换 aegis / graft / brood / stride / maw / surge；槽位贴在首领环上，不生成会移动的 orbit_echo 伴生敌。',
            setup: (game) => { setupOuroborosAttachmentSlotAcceptance(game, 0); },
            demoAction: (game) => { advanceOuroborosAttachmentSlotAcceptance(game); }
        },
        {
            id: 'boss_vulnerability_break',
            categoryId: 'boss',
            name: '首领破绽逐档验收',
            icon: '🎯',
            keepSidebarOpenOnDemo: true,
            desc: '逐档预览 8 个首领的身体破绽层：0/25/50/75/破绽爆开/暴露停摆/恢复闭合。点击触发演示切换到下一档。',
            setup: (game) => {
                game._bossVulnerabilityVisualAcceptance = { bossIndex: 0, stateIndex: 0 };
                const bossId = BOSS_VULNERABILITY_VISUAL_BOSSES[0];
                const state = BOSS_VULNERABILITY_VISUAL_STATES[0];
                const boss = game.spawn_spawnBoss(bossId, false);
                if (boss) {
                    boss._pendingEntrance = false;
                    boss.entranceTimer = 1;
                    setupBossVulnerabilityVisualState(boss, bossId, state, 0);
                }
            },
            bulletConfig: { damage: 20, bounce: 0, pierce: 3, scatter: 0, multicast: 0, pyro: 3, cryo: 0, lightning: 0, wind: 0, isLaser: false, isMatryoshka: false, type: 'normal' },
            demoAction: (game, tg) => {
                const cursor = game._bossVulnerabilityVisualAcceptance || { bossIndex: 0, stateIndex: 0 };
                const nextStateIndex = (cursor.stateIndex + 1) % BOSS_VULNERABILITY_VISUAL_STATES.length;
                const nextBossIndex = nextStateIndex === 0
                    ? (cursor.bossIndex + 1) % BOSS_VULNERABILITY_VISUAL_BOSSES.length
                    : cursor.bossIndex;
                game._bossVulnerabilityVisualAcceptance = {
                    bossIndex: nextBossIndex,
                    stateIndex: nextStateIndex
                };

                if (typeof tg._clearBattlefield === 'function') tg._clearBattlefield();
                else game.enemies = [];

                const bossId = BOSS_VULNERABILITY_VISUAL_BOSSES[nextBossIndex];
                const state = BOSS_VULNERABILITY_VISUAL_STATES[nextStateIndex];
                const boss = game.spawn_spawnBoss(bossId, bossId === 'viridis' || bossId === 'tesla' || bossId === 'chimera' || bossId === 'ouroboros');
                if (boss) {
                    boss._pendingEntrance = false;
                    boss.entranceTimer = 1;
                    setupBossVulnerabilityVisualState(boss, bossId, state, nextBossIndex);
                }

                const descEl = document.getElementById('train-scenario-desc');
                if (descEl) {
                    const attrs = resolveBossVulnerabilityAttrs(bossId, boss?.rotationIndex || 0).join(' / ') || 'dynamic';
                    descEl.textContent = `视觉验收：${boss?.bossName || bossId} · ${state.label} · 破绽谱 ${attrs}。继续点击切换下一档。`;
                }
            }
        },
        // ── 符文词条 ──────────────────────────────────────────────────────────────────
        {
            id: 'rw_meltdown',
            categoryId: 'runeword',
            runewordId: 'runeword_meltdown',
            runewordLevel: 1,
            name: '燔毁',
            icon: '🌋',
            desc: '[炸毒系] 火焰燃烧伤害与过热爆炸最终伤害提升 50%。建议将敌人温度提升至爆燃阈值再触发演示。',
            setup: (game) => {
                const w = game.enemyWidth, h = game.enemyHeight, top = game.combatGridTopY;
                // 中心一个高血量敌人，初始温度设为 160°C（接近爆燃阈值 200°C）
                const e = new Enemy(2.5 * w + w/2, top + 1 * h + h/2, 60, 60, 3000, 3000);
                e.temp = 160;
                game.enemies.push(e);
                // 周围小怪用于演示爆炸 AOE
                [{c:1.5,r:0},{c:3.5,r:0},{c:1.5,r:2},{c:3.5,r:2}].forEach(p => {
                    game.enemies.push(new Enemy(p.c * w + w/2, top + p.r * h + h/2, 60, 60, 500));
                });
            },
            bulletConfig: { damage: 20, bounce: 0, pierce: 0, scatter: 0, multicast: 0, pyro: 800, cryo: 0, lightning: 0, wind: 0, isLaser: false, isMatryoshka: false, type: 'normal' },
            demoAction: (game, tg) => {
                const vel = new Vec2(0, -15);
                game.spawn_spawnBullet(game.width / 2, game.height - 100, vel, { ...tg.bulletConfig }, null, true);
            }
        },
        {
            id: 'rw_absolute_zero',
            categoryId: 'runeword',
            runewordId: 'runeword_absolute_zero',
            runewordLevel: 1,
            name: '绝对零度',
            icon: '❄️',
            desc: '[冰霜系] 散人处于冻结状态时，每次受到物理伤害都会令该散人本回合受到的所有伤害加深。建议先用冰霜将敌人冻结再改用穿透子弹测试。',
            setup: (game) => {
                const x = 2.5 * game.enemyWidth + game.enemyWidth / 2;
                const y = game.combatGridTopY + 1 * game.enemyHeight + game.enemyHeight / 2;
                const e = new Enemy(x, y, 60, 60, 5000, 5000);
                e.temp = -120; // 已冻结
                game.enemies.push(e);
            },
            bulletConfig: { damage: 50, bounce: 0, pierce: 5, scatter: 0, multicast: 0, pyro: 0, cryo: 0, lightning: 0, wind: 0, isLaser: false, isMatryoshka: false, type: 'normal' },
            demoAction: (game, tg) => {
                const vel = new Vec2(0, -15);
                // @section:drawer_session_commit - 会话数据提交与存档写入
                game.spawn_spawnBullet(game.width / 2, game.height - 100, vel, { ...tg.bulletConfig }, null, true);
            }
        },
        {
            id: 'rw_frost_nova',
            categoryId: 'runeword',
            runewordId: 'runeword_frost_nova',
            runewordLevel: 1,
            name: '冰霜新星',
            icon: '💠',
            desc: '[冰霜系] 弹珠每弹跳 5 次，释放一次冰霜新星，造成冰属性伤害并降温；被冰霜新星击中的敌人按当前冻结概率链式触发新一轮新星，每次链式概率减半。建议配合高弹跳与低温敌人测试链式触发。',
            setup: (game) => {
                const w = game.enemyWidth, h = game.enemyHeight, top = game.combatGridTopY;
                for (let r = 0; r < 3; r++) {
                    for (let c = 1; c < 5; c++) {
                        game.enemies.push(new Enemy((c + 0.5) * w + w/2, top + r * h + h/2, 60, 60, 800));
                    }
                }
            },
            bulletConfig: { damage: 15, bounce: 10, pierce: 0, scatter: 0, multicast: 0, pyro: 0, cryo: 200, lightning: 0, wind: 0, isLaser: false, isMatryoshka: false, type: 'normal' },
            demoAction: (game, tg) => {
                const vel = new Vec2(3, -15);
                game.spawn_spawnBullet(game.width / 2, game.height - 100, vel, { ...tg.bulletConfig }, null, true);
            }
        },
        {
            id: 'rw_thunderstorm',
            categoryId: 'runeword',
            runewordId: 'runeword_thunderstorm',
            runewordLevel: 1,
            name: '雷暴之语',
            icon: '🌩️',
            desc: '[闪电系] 闪电链的伤害衰减系数提升 50%，连锁伤害更高。建议将敌人先冻结再用闪电以激发更高连锁机率。',
            setup: (game) => {
                const w = game.enemyWidth, h = game.enemyHeight, top = game.combatGridTopY;
                for (let r = 0; r < 3; r++) {
                    for (let c = 1; c < 5; c++) {
                        const e = new Enemy((c + 0.5) * w + w/2, top + r * h + h/2, 60, 60, 600);
                        e.temp = -100; // 冻结状态，提高闪电连锁机率
                        game.enemies.push(e);
                    }
                }
            },
            bulletConfig: { damage: 10, bounce: 0, pierce: 0, scatter: 0, multicast: 0, pyro: 0, cryo: 0, lightning: 15, wind: 0, isLaser: false, isMatryoshka: false, type: 'normal' },
            demoAction: (game, tg) => {
                const vel = new Vec2(0, -15);
                game.spawn_spawnBullet(game.width / 2, game.height - 100, vel, { ...tg.bulletConfig }, null, true);
            }
        },
        {
            id: 'rw_kinetic_surge',
            categoryId: 'runeword',
            runewordId: 'runeword_kinetic_surge',
            runewordLevel: 1,
            name: '动能激增',
            icon: '💥',
            desc: '[弹射系] 本次发射的弹珠，后续的每一次弹射伤害固定增加 +1。弹跳次数越多，总伤害越高。',
            setup: (game) => {
                const w = game.enemyWidth, h = game.enemyHeight, top = game.combatGridTopY;
                game.enemies.push(
                    new Enemy(1.5 * w + w/2, top + 2 * h + h/2, 60, 60, 1000),
                    new Enemy(3.5 * w + w/2, top + 2 * h + h/2, 60, 60, 1000),
                    new Enemy(2.5 * w + w/2, top + 1 * h + h/2, 60, 60, 1000),
                    new Enemy(0.5 * w + w/2, top + 0 * h + h/2, 60, 60, 600),
                    new Enemy(4.5 * w + w/2, top + 0 * h + h/2, 60, 60, 600)
                );
            },
            bulletConfig: { damage: 10, bounce: 12, pierce: 0, scatter: 0, multicast: 0, pyro: 0, cryo: 0, lightning: 0, wind: 0, isLaser: false, isMatryoshka: false, type: 'normal' },
            demoAction: (game, tg) => {
                const vel = new Vec2(3, -15);
                game.spawn_spawnBullet(game.width / 2, game.height - 100, vel, { ...tg.bulletConfig }, null, true);
            }
        },
        {
            id: 'rw_focused_fire',
            categoryId: 'runeword',
            runewordId: 'runeword_focused_fire',
            runewordLevel: 1,
            name: '专注射击',
            icon: '🎯',
            desc: '[专注系] 符文配方已改为「寒冰 + 穿刺」（不再依赖激光）。将所有弹跳和连射层数转化为基础伤害；伤害有 20% 机率暴击，造成 200% 伤害。建议配合高弹跳属性测试。',
            setup: (game) => {
                const x = 2.5 * game.enemyWidth + game.enemyWidth / 2;
                const y = game.combatGridTopY + 1 * game.enemyHeight + game.enemyHeight / 2;
                game.enemies.push(new Enemy(x, y, 60, 60, 3000, 3000));
            },
            bulletConfig: { damage: 10, bounce: 8, pierce: 0, scatter: 0, multicast: 0, pyro: 0, cryo: 0, lightning: 0, wind: 0, isLaser: false, isMatryoshka: false, type: 'normal' },
            demoAction: (game, tg) => {
                // [修复] 使用 fireBulletWithEffects 而非直接 spawn_spawnBullet，
                // 确保经由 combat_fireNextShot 应用 focused_fire 词条效果：
                // bounce=8 会被转化为 +8 基础伤害，子弹不再弹跳，并获得 20% 暴击概率
                tg.fireBulletWithEffects(tg.bulletConfig);
            }
        },
        {
            id: 'rw_mass_collapse',
            categoryId: 'runeword',
            runewordId: 'runeword_mass_collapse',
            runewordLevel: 1,
            name: '质量崩塌',
            icon: '💣',
            desc: '[爆炸系] 强制获得爆炸属性（范围减半）。仅清空所有散射层数（连射保留），每清空 1 层散射爆炸范围 +10%。建议配合高散射属性测试。',
            setup: (game) => {
                const w = game.enemyWidth, h = game.enemyHeight, top = game.combatGridTopY;
                for (let r = 0; r < 3; r++) {
                    for (let c = 1; c < 5; c++) {
                        game.enemies.push(new Enemy((c + 0.5) * w + w/2, top + r * h + h/2, 60, 60, 500));
                    }
                }
            },
            bulletConfig: { damage: 15, bounce: 0, pierce: 0, scatter: 6, multicast: 4, pyro: 0, cryo: 0, lightning: 0, wind: 0, isLaser: false, isMatryoshka: false, type: 'normal' },
            demoAction: (game, tg) => {
                // [修复] 使用 fireBulletWithEffects 确保 mass_collapse 词条效果被应用：
                // scatter=6 + multicast=4 将被清空，子弹获得爆炸属性，爆炸范围 = 0.5 + 10 * 0.10 = 1.5倍
                tg.fireBulletWithEffects(tg.bulletConfig);
            }
        },
        {
            id: 'rw_kinetic_decay',
            categoryId: 'runeword',
            runewordId: 'runeword_kinetic_decay',
            runewordLevel: 1,
            name: '动能衰变',
            icon: '📉',
            desc: '[衰变系] 子弹初始获得 25% 伤害加成。但每次命中敌人后，此加成会衰减 7%。建议配合高穿透属性测试伤害逐次降低。',
            setup: (game) => {
                const x = 2.5 * game.enemyWidth + game.enemyWidth / 2;
                for (let i = 0; i < 5; i++) {
                    game.enemies.push(new Enemy(x, game.combatGridTopY + i * game.enemyHeight + game.enemyHeight / 2, 60, 60, 500));
                }
            },
            bulletConfig: { damage: 30, bounce: 0, pierce: 6, scatter: 0, multicast: 0, pyro: 0, cryo: 0, lightning: 0, wind: 0, isLaser: false, isMatryoshka: false, type: 'normal' },
            demoAction: (game, tg) => {
                // [修复] 使用 fireBulletWithEffects 确保 kinetic_decay 词条效果被应用：
                // _kineticDecayBonus=0.25 和 _kineticDecayRate=0.07 将被写入配方
                tg.fireBulletWithEffects(tg.bulletConfig);
            }
        },
        {
            id: 'rw_echo_shot',
            categoryId: 'runeword',
            runewordId: 'runeword_echo_shot',
            runewordLevel: 1,
            name: '回响射击',
            icon: '🔄',
            desc: '[回响系] 子弹首次击中敌人时，有 25% 机率按原角度额外发射一颗单发子弹。建议用多次发射测试回响触发机率。',
            setup: (game) => {
                const w = game.enemyWidth, h = game.enemyHeight, top = game.combatGridTopY;
                game.enemies.push(
                    new Enemy(2.5 * w + w/2, top + 1 * h + h/2, 60, 60, 2000),
                    // @section:drawer_ui_transition - UI 过渡动画与阶段切换触发
                    new Enemy(1.5 * w + w/2, top + 0 * h + h/2, 60, 60, 500),
                    new Enemy(3.5 * w + w/2, top + 0 * h + h/2, 60, 60, 500)
                );
            },
            bulletConfig: { damage: 25, bounce: 0, pierce: 0, scatter: 0, multicast: 0, pyro: 0, cryo: 0, lightning: 0, wind: 0, isLaser: false, isMatryoshka: false, type: 'normal' },
            demoAction: (game, tg) => {
                // [修复] 使用 fireBulletWithEffects 确保 echo_shot 词条效果被应用：
                // _echoShotChance=0.25 将被写入配方，子弹命中时有 25% 概率额外发射
                for (let i = 0; i < 5; i++) {
                    setTimeout(() => { tg.fireBulletWithEffects(tg.bulletConfig); }, i * 300);
                }
            }
        },
        {
            id: 'rw_bloodthirst_edge',
            categoryId: 'runeword',
            runewordId: 'runeword_bloodthirst_edge',
            runewordLevel: 1,
            name: '嗜血初锋',
            icon: '🗡️',
            desc: '[成长系] 每次击杀敌人，本局全局基础伤害永久 +1。但冰霜与火焰属性层数降低 30%。建议先击杀小怪累积伤害加成再尝试精英怪。',
            setup: (game) => {
                const w = game.enemyWidth, h = game.enemyHeight, top = game.combatGridTopY;
                // 低血量小怪：第一排 15 血，第二排 31 血
                for (let c = 0; c < 5; c++) {
                    game.enemies.push(new Enemy((c + 0.5) * w + w/2, top + 0 * h + h/2, 60, 60, 15));
                    game.enemies.push(new Enemy((c + 0.5) * w + w/2, top + 1 * h + h/2, 60, 60, 31));
                }
                // 一个高血量精英怪
                game.enemies.push(new Enemy(2.5 * w + w/2, top + 2 * h + h/2, 60, 60, 2000, 2000, 'normal', ['shield']));
            },
            bulletConfig: { damage: 15, bounce: 0, pierce: 2, scatter: 0, multicast: 0, pyro: 0, cryo: 0, lightning: 0, wind: 0, isLaser: false, isMatryoshka: false, type: 'normal' },
            demoAction: (game, tg) => {
                // [修复] 使用 fireBulletWithEffects 确保 bloodthirst_growth 词条效果被应用：
                // 击杀累计加伤和属性惩罚将被应用到配方
                tg.fireBulletWithEffects(tg.bulletConfig);
            }
        },
        {
            id: 'rw_scatter_matrix',
            categoryId: 'runeword',
            runewordId: 'runeword_scatter_matrix',
            runewordLevel: 1,
            name: '散射矩阵',
            icon: '🔱',
            desc: '[转化系] 连射次数全部转化为散射层数。基础伤害降低 25%，散射子弹的发射夹角缩小 70%。建议配合高连射属性测试。',
            setup: (game) => {
                const w = game.enemyWidth, h = game.enemyHeight, top = game.combatGridTopY;
                for (let r = 0; r < 3; r++) {
                    for (let c = 1; c < 5; c++) {
                        game.enemies.push(new Enemy((c + 0.5) * w + w/2, top + r * h + h/2, 60, 60, 400));
                    }
                }
            },
            bulletConfig: { damage: 20, bounce: 0, pierce: 0, scatter: 0, multicast: 8, pyro: 0, cryo: 0, lightning: 0, wind: 0, isLaser: false, isMatryoshka: false, type: 'normal' },
            demoAction: (game, tg) => {
                // [修复] 使用 fireBulletWithEffects 确保 scatter_matrix 词条效果被应用：
                // multicast=8 将被转化为 scatter=8，子弹以收紧夹角散射而非连射
                tg.fireBulletWithEffects(tg.bulletConfig);
            }
        },
        {
            id: 'rw_flame_sword',
            categoryId: 'runeword',
            runewordId: 'runeword_flame_sword',
            runewordLevel: 1,
            name: '炎光剑影',
            icon: '🔥',
            desc: '[穿透系] 子母飞剑/普通子弹穿透敌人时，有 30% 机率在命中位置生成一道剑光范围伤害（非爆炸），并对范围内敌人额外升温。建议配合高穿透与高伤害子弹测试。',
            setup: (game) => {
                const x = 2.5 * game.enemyWidth + game.enemyWidth / 2;
                for (let i = 0; i < 4; i++) {
                    game.enemies.push(new Enemy(x, game.combatGridTopY + i * game.enemyHeight + game.enemyHeight / 2, 60, 60, 600));
                }
            },
            bulletConfig: { damage: 25, bounce: 0, pierce: 5, scatter: 0, multicast: 0, pyro: 200, cryo: 0, lightning: 0, wind: 0, isLaser: false, isMatryoshka: false, type: 'normal' },
            demoAction: (game, tg) => {
                const vel = new Vec2(0, -15);
                game.spawn_spawnBullet(game.width / 2, game.height - 100, vel, { ...tg.bulletConfig }, null, true);
            }
        },
        {
            id: 'rw_elemental_fusion',
            categoryId: 'runeword',
            runewordId: 'runeword_elemental_fusion',
            runewordLevel: 1,
            name: '元素聚变',
            icon: '⚗️',
            desc: '[元素系] 当敌人同时承受火、冰、雷三种状态时，引发元素聚变爆炸。建议先用冰霜+闪电将敌人冻结，再用火焰触发聚变。',
            setup: (game) => {
                const w = game.enemyWidth, h = game.enemyHeight, top = game.combatGridTopY;
                // 中心目标敌人，初始状态设为冰电共存
                // [修复] 同时设置 temp=-100 和 _cryoHitThisRound=true，确保冰状态标记有效
                const e = new Enemy(2.5 * w + w/2, top + 1 * h + h/2, 60, 60, 4000, 4000);
                e.temp = -100; // 冻结
                e._cryoHitThisRound = true;      // [修复] 预设冰元素标记，供聚变触发条件使用
                e._lightningHitThisRound = true; // [修复] 预设雷元素标记，模拟已被闪电命中状态
                game.enemies.push(e);
                // 周围小怪用于演示爆炸 AOE
                [{c:1.5,r:0},{c:3.5,r:0},{c:1.5,r:2},{c:3.5,r:2}].forEach(p => {
                    game.enemies.push(new Enemy(p.c * w + w/2, top + p.r * h + h/2, 60, 60, 300));
                });
            },
            // [修复] bulletConfig 加入 cryo 和 lightning 属性，确保每次发射都能重新积累三元素状态
            // pyro=5 触发火状态，cryo=5 触发冰状态，lightning=5 触发雷状态，三者共存即引爆聚变
            bulletConfig: { damage: 20, bounce: 0, pierce: 0, scatter: 0, multicast: 0, pyro: 5, cryo: 5, lightning: 5, wind: 0, isLaser: false, isMatryoshka: false, type: 'normal' },
            demoAction: (game, tg) => {
                // [修复] 改用 fireBulletWithEffects，确保子弹经由 combat_fireNextShot 完整走词条流程
                // 子弹携带 pyro+cryo+lightning 三属性，命中后自动设置三元素标记并触发聚变
                tg.fireBulletWithEffects(tg.bulletConfig);
            }
        },
        {
            id: 'rw_thunder_scatter',
            categoryId: 'runeword',
            runewordId: 'runeword_thunder_scatter',
            runewordLevel: 1,
            name: '雷霖散射',
            icon: '⚡',
            desc: '[闪电系] 每次成功触发闪电链时，额外释放一条同属性闪电链。建议配合冻结状态的密集敌人测试连锁暴发。',
            setup: (game) => {
                const w = game.enemyWidth, h = game.enemyHeight, top = game.combatGridTopY;
                for (let r = 0; r < 3; r++) {
                    for (let c = 1; c < 5; c++) {
                        const e = new Enemy((c + 0.5) * w + w/2, top + r * h + h/2, 60, 60, 600);
                        e.temp = -100;
                        game.enemies.push(e);
                    }
                }
            },
            bulletConfig: { damage: 10, bounce: 0, pierce: 0, scatter: 0, multicast: 0, pyro: 0, cryo: 0, lightning: 12, wind: 0, isLaser: false, isMatryoshka: false, type: 'normal' },
            demoAction: (game, tg) => {
                const vel = new Vec2(0, -15);
                game.spawn_spawnBullet(game.width / 2, game.height - 100, vel, { ...tg.bulletConfig }, null, true);
            }
        },
        {
            id: 'rw_irradiation',
            categoryId: 'runeword',
            runewordId: 'runeword_irradiation',
            runewordLevel: 1,
            name: '照射',
            icon: '☀️',
            desc: '[激光系] 激光变为持续照射。累积照射同一个敌人，受到的伤害加深 15%。建议对单一敌人持续照射测试伤害累加效果。',
            setup: (game) => {
                const x = 2.5 * game.enemyWidth + game.enemyWidth / 2;
                const y = game.combatGridTopY + 1 * game.enemyHeight + game.enemyHeight / 2;
                game.enemies.push(new Enemy(x, y, 60, 60, 8000, 8000));
            },
            bulletConfig: { damage: 30, bounce: 0, pierce: 0, scatter: 0, multicast: 4, pyro: 0, cryo: 0, lightning: 0, wind: 0, isLaser: true, isMatryoshka: false, type: 'normal', laser: 10 },
            // @section:drawer_event_emit - 事件总线通知与后续流程触发
            demoAction: (game, tg) => {
                const recipe = { ...tg.bulletConfig };
                if (recipe.laser > 0) recipe.isLaser = true;
                const vel = new Vec2(0, -15);
                game.spawn_spawnBullet(game.width / 2, game.height - 100, vel, recipe, null, true);
            }
        },
        {
            id: 'rw_armor_piercing_meteor',
            categoryId: 'runeword',
            runewordId: 'runeword_armor_piercing_meteor',
            runewordLevel: 1,
            name: '穿甲流星',
            icon: '💨',
            desc: '[穿透系] 散射出的子弹丸继承 100% 的穿透层数。建议配合高穿透+高散射属性测试。',
            setup: (game) => {
                const w = game.enemyWidth, h = game.enemyHeight, top = game.combatGridTopY;
                for (let r = 0; r < 4; r++) {
                    for (let c = 1; c < 5; c++) {
                        game.enemies.push(new Enemy((c + 0.5) * w + w/2, top + r * h + h/2, 60, 60, 400));
                    }
                }
            },
            bulletConfig: { damage: 15, bounce: 0, pierce: 4, scatter: 5, multicast: 0, pyro: 0, cryo: 0, lightning: 0, wind: 0, isLaser: false, isMatryoshka: false, type: 'normal' },
            demoAction: (game, tg) => {
                const vel = new Vec2(2, -15);
                game.spawn_spawnBullet(game.width / 2, game.height - 100, vel, { ...tg.bulletConfig }, null, true);
            }
        },
        {
            id: 'rw_blazing_beam',
            categoryId: 'runeword',
            runewordId: 'runeword_blazing_beam',
            runewordLevel: 1,
            name: '炽热光线',
            icon: '🔥',
            desc: '[复合系] 激光照射敌人时，除了造成伤害，每 0.5 秒还会额外提升敌人温度 +5°C。建议配合火焰属性持续照射高血量敌人，观察升温→燃烧触发的完整链路。',
            setup: (game) => {
                const x = 2.5 * game.enemyWidth + game.enemyWidth / 2;
                const y = game.combatGridTopY + 1 * game.enemyHeight + game.enemyHeight / 2;
                game.enemies.push(new Enemy(x, y, 60, 60, 6000, 6000));
            },
            bulletConfig: { damage: 20, bounce: 0, pierce: 0, scatter: 0, multicast: 4, pyro: 3, cryo: 0, lightning: 0, wind: 0, isLaser: true, isMatryoshka: false, type: 'normal', laser: 8 },
            demoAction: (game, tg) => {
                const recipe = { ...tg.bulletConfig };
                if (recipe.laser > 0) recipe.isLaser = true;
                const vel = new Vec2(0, -15);
                game.spawn_spawnBullet(game.width / 2, game.height - 100, vel, recipe, null, true);
            }
        },
        {
            id: 'rw_lightning_shield',
            categoryId: 'runeword',
            runewordId: 'runeword_lightning_shield',
            runewordLevel: 1,
            name: '雷电护盾',
            icon: '🛡️',
            desc: '[复合系] 弹珠弹射时有 15% 机率在自身周围生成静电场；被静电场击中的敌人 100% 触发闪电链。建议配合高弹跳/低层闪电属性测试。',
            setup: (game) => {
                const w = game.enemyWidth, h = game.enemyHeight, top = game.combatGridTopY;
                game.enemies.push(
                    new Enemy(1.5 * w + w/2, top + 2 * h + h/2, 60, 60, 800),
                    new Enemy(3.5 * w + w/2, top + 2 * h + h/2, 60, 60, 800),
                    new Enemy(2.5 * w + w/2, top + 1 * h + h/2, 60, 60, 800),
                    new Enemy(0.5 * w + w/2, top + 0 * h + h/2, 60, 60, 500),
                    new Enemy(4.5 * w + w/2, top + 0 * h + h/2, 60, 60, 500)
                );
            },
            bulletConfig: { damage: 15, bounce: 10, pierce: 0, scatter: 0, multicast: 0, pyro: 0, cryo: 0, lightning: 5, wind: 0, isLaser: false, isMatryoshka: false, type: 'normal' },
            demoAction: (game, tg) => {
                const vel = new Vec2(3, -15);
                game.spawn_spawnBullet(game.width / 2, game.height - 100, vel, { ...tg.bulletConfig }, null, true);
            }
        },
        {
            id: 'rw_blade_storm',
            categoryId: 'runeword',
            runewordId: 'runeword_blade_storm',
            runewordLevel: 1,
            name: '剑刃风暴',
            icon: '🌀',
            desc: '[复合系] 首个子弹定期对范围内所有敌人生成一次剑光斩击。建议将子弹射入敌人堆中测试周期性伤害。',
            setup: (game) => {
                const w = game.enemyWidth, h = game.enemyHeight, top = game.combatGridTopY;
                for (let r = 0; r < 3; r++) {
                    for (let c = 1; c < 5; c++) {
                        game.enemies.push(new Enemy((c + 0.5) * w + w/2, top + r * h + h/2, 60, 60, 1000));
                    }
                }
            },
            bulletConfig: { damage: 20, bounce: 0, pierce: 3, scatter: 0, multicast: 0, pyro: 0, cryo: 0, lightning: 0, wind: 0, isLaser: false, isMatryoshka: false, type: 'normal' },
            demoAction: (game, tg) => {
                // [修复] 使用 fireBulletWithEffects 走正规的 ammoQueue + combat_fireNextShot 流程，
                // 确保 _roundFirstShotId 被正确注册，blade_storm 词条效果才能触发。
                tg.fireBulletWithEffects(tg.bulletConfig);
            }
        },
        {
            id: 'rw_sword_resonance',
            categoryId: 'runeword',
            runewordId: 'runeword_sword_resonance',
            runewordLevel: 1,
            name: '剑意共鸣',
            icon: '⚔️',
            desc: '[特殊系] 解锁飞剑变异。穿透弹珠碰撞穿透钩钉时，有 70% 机率使其变异为飞剑钩钉。该场景需在收集阶段测试，此处仅展示词条激活状态。',
            setup: (game) => {
                const x = 2.5 * game.enemyWidth + game.enemyWidth / 2;
                const y = game.combatGridTopY + 1 * game.enemyHeight + game.enemyHeight / 2;
                game.enemies.push(new Enemy(x, y, 60, 60, 2000, 2000));
            },
            bulletConfig: { damage: 30, bounce: 0, pierce: 5, scatter: 0, multicast: 0, pyro: 0, cryo: 0, lightning: 0, wind: 0, isLaser: false, isMatryoshka: false, type: 'normal' },
            demoAction: (game, tg) => {
                const vel = new Vec2(0, -15);
                game.spawn_spawnBullet(game.width / 2, game.height - 100, vel, { ...tg.bulletConfig }, null, true);
            }
        },
        {
            id: 'rw_storm_resonance',
            categoryId: 'runeword',
            runewordId: 'runeword_storm_resonance',
            runewordLevel: 1,
            name: '风暴共鸣',
            icon: '🌪️',
            desc: '[特殊系] 解锁风属性变异。反弹弹珠碰撞反弹钩钉时，有 70% 机率使其变异为风属性钩钉。该场景需在收集阶段测试，此处仅展示词条激活状态。',
            setup: (game) => {
                const x = 2.5 * game.enemyWidth + game.enemyWidth / 2;
                const y = game.combatGridTopY + 1 * game.enemyHeight + game.enemyHeight / 2;
                game.enemies.push(new Enemy(x, y, 60, 60, 2000, 2000));
            },
            bulletConfig: { damage: 20, bounce: 8, pierce: 0, scatter: 0, multicast: 0, pyro: 0, cryo: 0, lightning: 0, wind: 0, isLaser: false, isMatryoshka: false, type: 'normal' },
            demoAction: (game, tg) => {
                const vel = new Vec2(3, -15);
                game.spawn_spawnBullet(game.width / 2, game.height - 100, vel, { ...tg.bulletConfig }, null, true);
            }
        },
        {
            id: 'rw_bullet_to_sword',
            categoryId: 'runeword',
            runewordId: 'runeword_bullet_to_sword',
            runewordLevel: 1,
            name: '化弹为剑',
            icon: '⚔️',
            desc: '[穿透系] 首轮发射的子弹被替换为一把子飞剑（取消连射），原连射层数转为子飞剑攻击次数；词条等级对应子飞剑等级（Lv1/Lv2/Lv3）。建议搭配高连射属性测试攻击次数。',
            setup: (game) => {
                const w = game.enemyWidth, h = game.enemyHeight, top = game.combatGridTopY;
                for (let r = 0; r < 3; r++) {
                    for (let c = 1; c < 5; c++) {
                        game.enemies.push(new Enemy((c + 0.5) * w + w/2, top + r * h + h/2, 60, 60, 600));
                    }
                }
            },
            bulletConfig: { damage: 20, bounce: 0, pierce: 1, scatter: 0, multicast: 4, pyro: 0, cryo: 0, lightning: 0, wind: 0, isLaser: false, isMatryoshka: false, type: 'normal' },
            demoAction: (game, tg) => {
                // 通过 fireBulletWithEffects 走正规流程，确保 bullet_to_sword 词条 hook 被应用：
                // 子弹被替换为一把子飞剑，maxAttacks = multicast + 1 = 5
                tg.fireBulletWithEffects(tg.bulletConfig);
            }
        },
        {
            id: 'rw_toxic_bloom',
            categoryId: 'runeword',
            runewordId: 'runeword_toxic_bloom',
            runewordLevel: 1,
            name: '毒花绽放',
            icon: '🌿',
            desc: '[剧毒系] 剧毒命中时向半径 90 内的邻近敌人扩散少量毒层。建议让子弹命中密集怪群的中心，观察周围敌人是否被附加毒层。',
            setup: (game) => {
                const w = game.enemyWidth, h = game.enemyHeight, top = game.combatGridTopY;
                // 3x3 密集怪群：子弹命中前排即可向四周扩散毒层
                [{c:1.5,r:0},{c:2.5,r:0},{c:3.5,r:0},
                 {c:1.5,r:1},{c:2.5,r:1},{c:3.5,r:1},
                 {c:1.5,r:2},{c:2.5,r:2},{c:3.5,r:2}].forEach(p => {
                    game.enemies.push(new Enemy(p.c * w + w/2, top + p.r * h + h/2, 60, 60, 800));
                });
            },
            bulletConfig: { damage: 10, bounce: 0, pierce: 3, scatter: 0, multicast: 0, pyro: 0, cryo: 0, lightning: 0, wind: 0, venom: 12, isLaser: false, isMatryoshka: false, type: 'normal' },
            demoAction: (game, tg) => {
                const vel = new Vec2(0, -15);
                game.spawn_spawnBullet(game.width / 2, game.height - 100, vel, { ...tg.bulletConfig }, null, true);
            }
        },
        {
            id: 'rw_overload_core',
            categoryId: 'runeword',
            runewordId: 'runeword_overload_core',
            runewordLevel: 1,
            name: '超载核心',
            icon: '💥',
            desc: '[超载系] 超载爆炸半径 +24、爆炸伤害 +20%。建议命中怪群中心，观察更大的爆炸范围与更高的范围伤害。',
            setup: (game) => {
                const w = game.enemyWidth, h = game.enemyHeight, top = game.combatGridTopY;
                game.enemies.push(new Enemy(2.5 * w + w/2, top + 1 * h + h/2, 60, 60, 1500));
                [{c:1.5,r:0},{c:2.5,r:0},{c:3.5,r:0},{c:1.5,r:1},{c:3.5,r:1},{c:1.5,r:2},{c:2.5,r:2},{c:3.5,r:2}].forEach(p => {
                    game.enemies.push(new Enemy(p.c * w + w/2, top + p.r * h + h/2, 60, 60, 300));
                });
            },
            bulletConfig: { damage: 20, bounce: 0, pierce: 0, scatter: 0, multicast: 0, pyro: 0, cryo: 0, lightning: 0, wind: 0, overcharge: 12, isLaser: false, isMatryoshka: false, type: 'normal' },
            demoAction: (game, tg) => {
                const vel = new Vec2(0, -15);
                game.spawn_spawnBullet(game.width / 2, game.height - 100, vel, { ...tg.bulletConfig }, null, true);
            }
        },
        {
            id: 'rw_echo_chamber',
            categoryId: 'runeword',
            runewordId: 'runeword_echo_chamber',
            runewordLevel: 1,
            name: '回响腔体',
            icon: '🔁',
            desc: '[回响系] 回响触发率 +10%，回响子弹继承更多属性。建议多次发射带回响的子弹，观察分裂子弹数量与属性继承。',
            setup: (game) => {
                const w = game.enemyWidth, h = game.enemyHeight, top = game.combatGridTopY;
                for (let r = 0; r < 3; r++) {
                    for (let c = 1; c < 4; c++) {
                        game.enemies.push(new Enemy((c + 0.5) * w + w/2, top + r * h + h/2, 60, 60, 400));
                    }
                }
            },
            bulletConfig: { damage: 15, bounce: 2, pierce: 0, scatter: 0, multicast: 0, pyro: 0, cryo: 0, lightning: 0, wind: 0, echo: 12, isLaser: false, isMatryoshka: false, type: 'normal' },
            demoAction: (game, tg) => {
                const vel = new Vec2(1, -16);
                game.spawn_spawnBullet(game.width / 2, game.height - 100, vel, { ...tg.bulletConfig }, null, true);
            }
        },
        {
            id: 'rw_son_sword_summon',
            categoryId: 'runeword',
            runewordId: 'runeword_son_sword_summon',
            runewordLevel: 1,
            name: '召剑之语',
            icon: '🗡️',
            desc: '[特殊系] 弹珠每次命中敌人时有 7% 概率在命中位置召唤一把三级子飞剑，子飞剑继承弹珠属性（火/冰/雷）。建议用高弹跳+元素子弹制造大量命中，观察子飞剑召唤。',
            setup: (game) => {
                const w = game.enemyWidth, h = game.enemyHeight, top = game.combatGridTopY;
                // 密集怪群 + 高血量，制造大量命中以触发召唤
                for (let r = 0; r < 4; r++) {
                    for (let c = 1; c < 4; c++) {
                        game.enemies.push(new Enemy((c + 0.5) * w + w/2, top + r * h + h/2, 60, 60, 1200));
                    }
                }
            },
            bulletConfig: { damage: 20, bounce: 10, pierce: 0, scatter: 0, multicast: 0, pyro: 200, cryo: 0, lightning: 0, wind: 0, isLaser: false, isMatryoshka: false, type: 'normal' },
            demoAction: (game, tg) => {
                tg.fireBulletWithEffects(tg.bulletConfig);
            }
        },
        {
            id: 'rw_pierce_decay',
            categoryId: 'attribute',
            name: '穿透衰减',
            icon: '📉',
            desc: '[平衡] 穿透子弹每次穿透命中后伤害衰减 35%（最低保留 15% 基础伤害）；穿透共鸣 T2/T3 可降低衰减率（T2 -20%，T3 -40%）。建议配合高穿透层数子弹测试逐次衰减。',
            setup: (game) => {
                const x = 2.5 * game.enemyWidth + game.enemyWidth / 2;
                for (let i = 0; i < 6; i++) {
                    game.enemies.push(new Enemy(x, game.combatGridTopY + i * game.enemyHeight + game.enemyHeight / 2, 60, 60, 800));
                }
            },
            bulletConfig: { damage: 100, bounce: 0, pierce: 8, scatter: 0, multicast: 0, pyro: 0, cryo: 0, lightning: 0, wind: 0, isLaser: false, isMatryoshka: false, type: 'normal' },
            demoAction: (game, tg) => {
                const vel = new Vec2(0, -15);
                game.spawn_spawnBullet(game.width / 2, game.height - 100, vel, { ...tg.bulletConfig }, null, true);
            }
        },

        // ── 属性共鸣（ELEMENT_RESONANCE_DB）────────────────────────────────────────────────
        //   每个场景注入对应元素的「三阶」共鸣（statCount 设为阈值），并配置对应属性子弹用于现场观察。
        //   切换 resonanceTier(1/2/3) 可验证不同阶位。引擎在 loadScenario 中自动注入到 activeElementResonances。
        {
            id: 'res_pyro',
            categoryId: 'resonance',
            resonanceElement: 'pyro',
            resonanceTier: 3,
            name: '炎焰共鸣·三阶',
            icon: '🔥',
            desc: '[炎焰共鸣 T3] 火焰额外伤害触发温度降至 0°、爆燃阈值降至 100°、基础火焰 +25、火焰伤害整体 +50%。建议连续命中观察更快的燃烧/爆燃。',
            setup: (game) => {
                const w = game.enemyWidth, h = game.enemyHeight, top = game.combatGridTopY;
                const e = new Enemy(2.5 * w + w/2, top + 1 * h + h/2, 60, 60, 2500);
                e.temp = 60;
                game.enemies.push(e);
                [{c:1.5,r:0},{c:3.5,r:0},{c:1.5,r:2},{c:3.5,r:2}].forEach(p => {
                    game.enemies.push(new Enemy(p.c * w + w/2, top + p.r * h + h/2, 60, 60, 400));
                });
            },
            bulletConfig: { damage: 10, bounce: 0, pierce: 0, scatter: 0, multicast: 0, pyro: 300, cryo: 0, lightning: 0, wind: 0, isLaser: false, isMatryoshka: false, type: 'normal' },
            demoAction: (game, tg) => {
                const vel = new Vec2(0, -15);
                game.spawn_spawnBullet(game.width / 2, game.height - 100, vel, { ...tg.bulletConfig }, null, true);
            }
        },
        {
            id: 'res_cryo',
            categoryId: 'resonance',
            resonanceElement: 'cryo',
            resonanceTier: 3,
            name: '冰霜共鸣·三阶',
            icon: '❄️',
            desc: '[冰霜共鸣 T3] 冻结触发温度提升至 -20°（极易冻结）、基础冰霜 +25、冰霜伤害 +50%、冻结状态额外受伤 +30%。建议观察敌人是否快速冻结。',
            setup: (game) => {
                const w = game.enemyWidth, h = game.enemyHeight, top = game.combatGridTopY;
                const e = new Enemy(2.5 * w + w/2, top + 1 * h + h/2, 60, 60, 2000);
                e.temp = 0;
                game.enemies.push(e);
            },
            bulletConfig: { damage: 60, bounce: 0, pierce: 0, scatter: 0, multicast: 0, pyro: 0, cryo: 80, lightning: 0, wind: 0, isLaser: false, isMatryoshka: false, type: 'normal' },
            demoAction: (game, tg) => {
                const vel = new Vec2(0, -15);
                game.spawn_spawnBullet(game.width / 2, game.height - 100, vel, { ...tg.bulletConfig }, null, true);
            }
        },
        {
            id: 'res_lightning',
            categoryId: 'resonance',
            resonanceElement: 'lightning',
            resonanceTier: 3,
            name: '雷霆共鸣·三阶',
            icon: '⚡',
            desc: '[雷霆共鸣 T3] 闪电链触发概率与额外链数大幅提升、基础闪电 +25。建议布置密集敌群观察连锁闪电覆盖。',
            setup: (game) => {
                const w = game.enemyWidth, h = game.enemyHeight, top = game.combatGridTopY;
                for (let r = 0; r < 4; r++) {
                    for (let c = 1; c < 4; c++) {
                        const e = new Enemy((c + 0.5) * w + w/2, top + r * h + h/2, 60, 60, 400);
                        e.temp = -100;
                        game.enemies.push(e);
                    }
                }
            },
            bulletConfig: { damage: 15, bounce: 0, pierce: 0, scatter: 0, multicast: 0, pyro: 0, cryo: 0, lightning: 10, wind: 0, isLaser: false, isMatryoshka: false, type: 'normal' },
            demoAction: (game, tg) => {
                const vel = new Vec2(0, -15);
                game.spawn_spawnBullet(game.width / 2, game.height - 100, vel, { ...tg.bulletConfig }, null, true);
            }
        },
        {
            id: 'res_bounce',
            categoryId: 'resonance',
            resonanceElement: 'bounce',
            resonanceTier: 3,
            name: '弹跳共鸣·三阶',
            icon: '⤴️',
            desc: '[弹跳共鸣 T3] 弹跳相关加成达到最高阶。建议布置分散怪群，观察弹跳次数与连击加成。',
            setup: (game) => {
                const w = game.enemyWidth, h = game.enemyHeight, top = game.combatGridTopY;
                game.enemies.push(
                    new Enemy(1.5 * w + w/2, top + 2 * h + h/2, 60, 60, 500),
                    new Enemy(3.5 * w + w/2, top + 2 * h + h/2, 60, 60, 500),
                    new Enemy(2.5 * w + w/2, top + 1 * h + h/2, 60, 60, 500),
                    new Enemy(0.5 * w + w/2, top + 0 * h + h/2, 60, 60, 300),
                    new Enemy(4.5 * w + w/2, top + 0 * h + h/2, 60, 60, 300)
                );
            },
            bulletConfig: { damage: 15, bounce: 8, pierce: 0, scatter: 0, multicast: 0, pyro: 0, cryo: 0, lightning: 0, wind: 0, isLaser: false, isMatryoshka: false, type: 'normal' },
            demoAction: (game, tg) => {
                const vel = new Vec2(2, -18);
                game.spawn_spawnBullet(game.width / 2, game.height - 100, vel, { ...tg.bulletConfig }, null, true);
            }
        },
        {
            id: 'res_pierce',
            categoryId: 'resonance',
            resonanceElement: 'pierce',
            resonanceTier: 3,
            name: '穿透共鸣·三阶',
            icon: '↗️',
            desc: '[穿透共鸣 T3] 穿透衰减率大幅降低（T3 -40%）、基础穿透提升。建议布置纵列敌群，观察穿透后排伤害衰减是否减缓。',
            setup: (game) => {
                const x = 2.5 * game.enemyWidth + game.enemyWidth / 2;
                for (let i = 0; i < 6; i++) {
                    game.enemies.push(new Enemy(x, game.combatGridTopY + i * game.enemyHeight + game.enemyHeight / 2, 60, 60, 800));
                }
            },
            bulletConfig: { damage: 100, bounce: 0, pierce: 8, scatter: 0, multicast: 0, pyro: 0, cryo: 0, lightning: 0, wind: 0, isLaser: false, isMatryoshka: false, type: 'normal' },
            demoAction: (game, tg) => {
                const vel = new Vec2(0, -15);
                game.spawn_spawnBullet(game.width / 2, game.height - 100, vel, { ...tg.bulletConfig }, null, true);
            }
        },
        {
            id: 'res_scatter',
            categoryId: 'resonance',
            resonanceElement: 'scatter',
            resonanceTier: 3,
            name: '散射共鸣·三阶',
            icon: '🔱',
            desc: '[散射共鸣 T3] 散射分裂相关加成达到最高阶。建议布置宽幅怪群，观察分裂子弹覆盖面。',
            setup: (game) => {
                const w = game.enemyWidth, h = game.enemyHeight, top = game.combatGridTopY;
                game.enemies.push(new Enemy(2.5 * w + w/2, top + 2 * h + h/2, 60, 60, 1000));
                [{c:1.5,r:1},{c:3.5,r:1},{c:0.5,r:2},{c:4.5,r:2},{c:1.5,r:3},{c:3.5,r:3}].forEach(p => {
                    game.enemies.push(new Enemy(p.c * w + w/2, top + p.r * h + h/2, 60, 60, 100));
                });
            },
            bulletConfig: { damage: 12, bounce: 0, pierce: 0, scatter: 8, multicast: 0, pyro: 0, cryo: 0, lightning: 0, wind: 0, isLaser: false, isMatryoshka: false, type: 'normal' },
            demoAction: (game, tg) => {
                const vel = new Vec2(0, -15);
                game.spawn_spawnBullet(game.width / 2, game.height - 100, vel, { ...tg.bulletConfig }, null, true);
            }
        },
        {
            id: 'res_venom',
            categoryId: 'resonance',
            resonanceElement: 'venom',
            resonanceTier: 3,
            name: '毒素共鸣·三阶',
            icon: '☠️',
            desc: '[毒素共鸣 T3] 命中附加更多毒层、毒素伤害提升。建议用高血量敌人观察持续伤害叠加速度。',
            setup: (game) => {
                const w = game.enemyWidth, h = game.enemyHeight, top = game.combatGridTopY;
                game.enemies.push(new Enemy(2.5 * w + w/2, top + 1 * h + h/2, 60, 60, 4000));
                [{c:1.5,r:1},{c:3.5,r:1}].forEach(p => {
                    game.enemies.push(new Enemy(p.c * w + w/2, top + p.r * h + h/2, 60, 60, 2000));
                });
            },
            bulletConfig: { damage: 8, bounce: 0, pierce: 0, scatter: 0, multicast: 0, pyro: 0, cryo: 0, lightning: 0, wind: 0, venom: 10, isLaser: false, isMatryoshka: false, type: 'normal' },
            demoAction: (game, tg) => {
                const vel = new Vec2(0, -15);
                game.spawn_spawnBullet(game.width / 2, game.height - 100, vel, { ...tg.bulletConfig }, null, true);
            }
        },
        {
            id: 'res_overcharge',
            categoryId: 'resonance',
            resonanceElement: 'overcharge',
            resonanceTier: 3,
            name: '超载共鸣·三阶',
            icon: '💥',
            desc: '[超载共鸣 T3] 超载爆炸范围/伤害达到最高阶。建议命中怪群中心观察范围与伤害。',
            setup: (game) => {
                const w = game.enemyWidth, h = game.enemyHeight, top = game.combatGridTopY;
                game.enemies.push(new Enemy(2.5 * w + w/2, top + 1 * h + h/2, 60, 60, 1200));
                [{c:1.5,r:0},{c:2.5,r:0},{c:3.5,r:0},{c:1.5,r:1},{c:3.5,r:1},{c:1.5,r:2},{c:2.5,r:2},{c:3.5,r:2}].forEach(p => {
                    game.enemies.push(new Enemy(p.c * w + w/2, top + p.r * h + h/2, 60, 60, 300));
                });
            },
            bulletConfig: { damage: 15, bounce: 0, pierce: 0, scatter: 0, multicast: 0, pyro: 0, cryo: 0, lightning: 0, wind: 0, overcharge: 10, isLaser: false, isMatryoshka: false, type: 'normal' },
            demoAction: (game, tg) => {
                const vel = new Vec2(0, -15);
                game.spawn_spawnBullet(game.width / 2, game.height - 100, vel, { ...tg.bulletConfig }, null, true);
            }
        },
        {
            id: 'res_echo',
            categoryId: 'resonance',
            resonanceElement: 'echo',
            resonanceTier: 3,
            name: '回响共鸣·三阶',
            icon: '🔁',
            desc: '[回响共鸣 T3] 回响触发率与属性继承达到最高阶。建议多次发射，观察分裂子弹数量。',
            setup: (game) => {
                const w = game.enemyWidth, h = game.enemyHeight, top = game.combatGridTopY;
                for (let r = 0; r < 3; r++) {
                    for (let c = 1; c < 4; c++) {
                        game.enemies.push(new Enemy((c + 0.5) * w + w/2, top + r * h + h/2, 60, 60, 400));
                    }
                }
            },
            bulletConfig: { damage: 15, bounce: 2, pierce: 0, scatter: 0, multicast: 0, pyro: 0, cryo: 0, lightning: 0, wind: 0, echo: 10, isLaser: false, isMatryoshka: false, type: 'normal' },
            demoAction: (game, tg) => {
                const vel = new Vec2(1, -16);
                game.spawn_spawnBullet(game.width / 2, game.height - 100, vel, { ...tg.bulletConfig }, null, true);
            }
        },
        {
            id: 'res_laser',
            categoryId: 'resonance',
            resonanceElement: 'laser',
            resonanceTier: 3,
            name: '激光共鸣·三阶',
            icon: '🔦',
            desc: '[激光共鸣 T3] 激光相关加成（持续/反射/伤害）达到最高阶。建议布置纵列敌群观察射线穿透与伤害。',
            setup: (game) => {
                const w = game.enemyWidth, h = game.enemyHeight, top = game.combatGridTopY;
                for (let i = 0; i < 6; i++) {
                    const col = i % 2 === 0 ? 1.5 : 3.5;
                    const row = Math.floor(i / 2);
                    game.enemies.push(new Enemy(col * w + w/2, top + row * h + h/2, 60, 60, 300));
                }
            },
            bulletConfig: { damage: 40, bounce: 0, pierce: 0, scatter: 0, multicast: 0, pyro: 0, cryo: 0, lightning: 0, wind: 0, isLaser: true, isMatryoshka: false, type: 'normal', laser: 10 },
            demoAction: (game, tg) => {
                const recipe = { ...tg.bulletConfig };
                if (recipe.laser > 0) recipe.isLaser = true;
                const vel = new Vec2(2, -15);
                game.spawn_spawnBullet(game.width / 2, game.height - 100, vel, recipe, null, true);
            }
        },

        // ── 遗物/精华 测试场景 ────────────────────────────────────────────────────────────────────────────────

        // 场景 1：遗物保底计数器验证
        {
            id: 'relic_pity_essence',
            categoryId: 'relic',
            name: '精华保底验证',
            icon: '✨',
            desc: '[保底测试] 重置精华保底计数器为 0，展示当前保底进度。连续击杀 4 行普通敌人后，第 5 行应强制触发精华掌落。点击「模拟击杀」按钮逐行进行验证。',
            setup: (game) => {
                // 展示 5 行普通敌人，每行 1 个，共 5 个
                const w = game.enemyWidth, h = game.enemyHeight, top = game.combatGridTopY;
                for (let r = 0; r < 5; r++) {
                    game.enemies.push(new Enemy(2.5 * w + w/2, top + r * h + h/2, 60, 60, 100, 100, 'normal', []));
                }
                // 重置保底计数器
                if (game.dropPity) {
                    game.dropPity.essence = 0;
                    game.dropPity.relic = 0;
                }
                // 展示当前保底状态
                const banner = document.getElementById('train-runeword-banner');
                if (banner) {
                    banner.classList.add('visible');
                    const nameEl = document.getElementById('rw-banner-name');
                    const descEl = document.getElementById('rw-banner-desc');
                    if (nameEl) nameEl.textContent = '保底计数器';
                    if (descEl) descEl.textContent = `精华保底: ${game.dropPity ? game.dropPity.essence : 'N/A'} / 4 行 | 遗物保底: ${game.dropPity ? game.dropPity.relic : 'N/A'} / 12 行`;
                }
            },
            bulletConfig: { damage: 200, bounce: 0, pierce: 5, scatter: 0, multicast: 0, pyro: 0, cryo: 0, lightning: 0, wind: 0, isLaser: false, isMatryoshka: false, type: 'normal' },
            demoAction: (game, tg) => {
                // 模拟击杀一行敌人，观察保底计数器变化
                const living = game.enemies.filter(e => e.active && e.hp > 0);
                if (living.length > 0) {
                    const target = living[0];
                    target.hp = 0;
                    target.active = false;
                    // 触发 enemy:killed 事件以更新保底计数器
                    if (typeof game.sys_tryQueueEnemyRoundReward === 'function') {
                        game.sys_tryQueueEnemyRoundReward(target);
                    }
                }
                // 更新展示
                const descEl = document.getElementById('rw-banner-desc');
                if (descEl && game.dropPity) {
                    descEl.textContent = `精华保底: ${game.dropPity.essence} / 4 行 | 遗物保底: ${game.dropPity.relic} / 12 行 | 待结算奖励: ${(game.pendingRoundStartRewards || []).length} 个`;
                }
            }
        },

        // 场景 2：遗物选择界面验证（保底强制触发）
        {
            id: 'relic_selection_ui',
            categoryId: 'relic',
            name: '遗物选择界面',
            icon: '🎁',
            desc: '[遗物 UI 验证] 直接向 pendingRoundStartRewards 压入一个遗物奖励，然后触发 resolver。验证遗物选择界面能否正常弹出，以及关闭后是否能正确返回试炼场。',
            setup: (game) => {
                const w = game.enemyWidth, h = game.enemyHeight, top = game.combatGridTopY;
                game.enemies.push(new Enemy(2.5 * w + w/2, top + 1 * h + h/2, 60, 60, 500, 500));
            },
            bulletConfig: { damage: 30, bounce: 0, pierce: 0, scatter: 0, multicast: 0, pyro: 0, cryo: 0, lightning: 0, wind: 0, isLaser: false, isMatryoshka: false, type: 'normal' },
            demoAction: (game, tg) => {
                // 向队列压入遗物奖励，并记录返回目标为 training
                if (!game.pendingRoundStartRewards) game.pendingRoundStartRewards = [];
                game.pendingRoundStartRewards.push({ type: 'relic', source: 'test_training' });
                // 设置返回目标：遗物界面关闭后应返回试炼场（而不是进入研磨阶段）
                if (typeof game.ui_showRelicSelection === 'function') {
                    game.ui_showRelicSelection({ resumeTarget: 'training' });
                }
            }
        },

        // 场景 3：混沌精华（Chaos Essence）命运抗决验证
        {
            id: 'relic_chaos_essence',
            categoryId: 'relic',
            name: '混沌精华命运',
            icon: '🎡',
            desc: '[混沌精华] 向奖励队列压入 chaos_essence，触发命运抗决界面。验证：底栏是否显示 0/3、选择 3 枚弹珠后确认按钮是否可用。',
            setup: (game) => {
                const w = game.enemyWidth, h = game.enemyHeight, top = game.combatGridTopY;
                game.enemies.push(new Enemy(2.5 * w + w/2, top + 1 * h + h/2, 60, 60, 500, 500));
            },
            bulletConfig: { damage: 30, bounce: 0, pierce: 0, scatter: 0, multicast: 0, pyro: 0, cryo: 0, lightning: 0, wind: 0, isLaser: false, isMatryoshka: false, type: 'normal' },
            demoAction: (game, tg) => {
                if (!game.pendingRoundStartRewards) game.pendingRoundStartRewards = [];
                game.pendingRoundStartRewards.push({ type: 'chaos_essence', source: 'test_training' });
                if (typeof game.sys_startRoundStartResolver === 'function') {
                    game.sys_startRoundStartResolver();
                }
            }
        },

        // 场景 4：纯净精华（Pure Essence）全链路验证
        {
            id: 'relic_pure_essence',
            categoryId: 'relic',
            name: '纯净精华全链路',
            icon: '🕊️',
            desc: '[纯净精华] 向奖励队列压入 pure_essence，触发纯净精华界面。验证：底栏是否显示 0/1、符文注入面板是否展示、fateMomentContext.active 是否为 true。',
            setup: (game) => {
                const w = game.enemyWidth, h = game.enemyHeight, top = game.combatGridTopY;
                game.enemies.push(new Enemy(2.5 * w + w/2, top + 1 * h + h/2, 60, 60, 500, 500));
                // 预先向 marbleQueue 写入一个占位弹珠，模拟上一回合已研磨的状态
                if (!game.marbleQueue || game.marbleQueue.length === 0) {
                    game.marbleQueue = [{ type: 'bounce', collected: [], source: 'test' }];
                }
            },
            bulletConfig: { damage: 30, bounce: 0, pierce: 0, scatter: 0, multicast: 0, pyro: 0, cryo: 0, lightning: 0, wind: 0, isLaser: false, isMatryoshka: false, type: 'normal' },
            demoAction: (game, tg) => {
                if (!game.pendingRoundStartRewards) game.pendingRoundStartRewards = [];
                game.pendingRoundStartRewards.push({ type: 'pure_essence', source: 'test_training' });
                if (typeof game.sys_startRoundStartResolver === 'function') {
                    game.sys_startRoundStartResolver();
                }
            }
        },

        // 场景 5：纯净精华——跳过研磨分支验证
        {
            id: 'relic_pure_essence_skip_grind',
            categoryId: 'relic',
            name: '精华跳过研磨',
            icon: '⚡',
            desc: '[跳过研磨] 触发纯净精华后，直接点击「跳过研磨」按钮。验证关键点：\n1. ammoQueue 是否被正确充能（优先用 _chargedAmmoQueue，其次编译 marbleQueue）\n2. 进入战斗后不会显示「弹药耗尽」\n3. 是否获得随机符文',
            setup: (game) => {
                const w = game.enemyWidth, h = game.enemyHeight, top = game.combatGridTopY;
                for (let c = 0; c < 5; c++) {
                    game.enemies.push(new Enemy((c + 0.5) * w + w/2, top + 1 * h + h/2, 60, 60, 300, 300));
                }
                // 模拟上一回合已有充能子弹
                game._chargedAmmoQueue = [{ type: 'bounce', damage: 20, bounce: 5, pierce: 0, scatter: 0, multicast: 0, pyro: 0, cryo: 0, lightning: 0, wind: 0, isLaser: false, isMatryoshka: false }];
                game.marbleQueue = [{ type: 'bounce', collected: [], source: 'test' }];
            },
            bulletConfig: { damage: 30, bounce: 0, pierce: 0, scatter: 0, multicast: 0, pyro: 0, cryo: 0, lightning: 0, wind: 0, isLaser: false, isMatryoshka: false, type: 'normal' },
            demoAction: (game, tg) => {
                if (!game.pendingRoundStartRewards) game.pendingRoundStartRewards = [];
                game.pendingRoundStartRewards.push({ type: 'pure_essence', source: 'test_training' });
                if (typeof game.sys_startRoundStartResolver === 'function') {
                    game.sys_startRoundStartResolver();
                }
                // 提示测试人员操作步骤
                const descEl = document.getElementById('rw-banner-desc');
                const banner = document.getElementById('train-runeword-banner');
                if (banner && descEl) {
                    banner.classList.add('visible');
                    const nameEl = document.getElementById('rw-banner-name');
                    if (nameEl) nameEl.textContent = '操作步骤';
                    descEl.textContent = '界面弹出后：点击「跳过研磨」→ 检查控制台 game.ammoQueue.length > 0 且 game.phase === \'combat\'';
                }
            }
        },

        // 场景 6：同化涌潮遗物（surge_bounce）验证
        {
            id: 'relic_surge_bounce',
            categoryId: 'relic',
            name: '弹性涌潮遗物',
            icon: '🔵',
            desc: '[同化涌潮] 模拟获得「弹性涌潮」遗物后的状态。验证：\n1. doubleAssimilationBoostRounds[bounce] 是否被设为 2\n2. guaranteedNextRound 是否包含 2 个 弹性弹珠\n3. 发射 弹性弹珠后，同化概率是否为基础值 × 2',
            setup: (game) => {
                const w = game.enemyWidth, h = game.enemyHeight, top = game.combatGridTopY;
                // 布置带弹性钉子的敌人（模拟已同化的钉盘）
                for (let c = 0; c < 5; c++) {
                    game.enemies.push(new Enemy((c + 0.5) * w + w/2, top + 1 * h + h/2, 60, 60, 500, 500));
                }
                // 模拟遗物效果：手动设置涌潮状态
                if (!game.doubleAssimilationBoostRounds) game.doubleAssimilationBoostRounds = {};
                game.doubleAssimilationBoostRounds['bounce'] = 2;
                if (!game.assimilationBoostRounds) game.assimilationBoostRounds = {};
                game.assimilationBoostRounds['bounce'] = 2;
                if (!game.guaranteedNextRound) game.guaranteedNextRound = [];
                game.guaranteedNextRound.push({ type: 'bounce' }, { type: 'bounce' });
                // 展示状态
                const banner = document.getElementById('train-runeword-banner');
                if (banner) {
                    banner.classList.add('visible');
                    const nameEl = document.getElementById('rw-banner-name');
                    const descEl = document.getElementById('rw-banner-desc');
                    if (nameEl) nameEl.textContent = '涌潮状态已激活';
                    if (descEl) descEl.textContent = `doubleAssimilationBoostRounds.bounce = ${game.doubleAssimilationBoostRounds['bounce']} | guaranteedNextRound 包含 ${game.guaranteedNextRound.length} 个弹珠`;
                }
            },
            bulletConfig: { damage: 20, bounce: 8, pierce: 0, scatter: 0, multicast: 0, pyro: 0, cryo: 0, lightning: 0, wind: 0, isLaser: false, isMatryoshka: false, type: 'bounce' },
            demoAction: (game, tg) => {
                // 发射弹性弹珠，观察同化概率加成是否生效
                tg.fireBulletWithEffects({ ...tg.bulletConfig, type: 'bounce' });
                // 更新展示
                const descEl = document.getElementById('rw-banner-desc');
                if (descEl && game.doubleAssimilationBoostRounds) {
                    const bounceBoost = game.doubleAssimilationBoostRounds['bounce'] || 0;
                    const multiplier = (typeof game.CONFIG !== 'undefined' && game.CONFIG.gameplay) ? game.CONFIG.gameplay.assimilationDoubleMultiplier : 2;
                    descEl.textContent = `弹性弹珠已发射 | 涌潮剩余回合: ${bounceBoost} | 同化应为基础值 ×${multiplier}`;
                }
            }
        },

        // 场景 7：钉盘形态遗物互斥验证
        {
            id: 'relic_board_exclusion',
            categoryId: 'relic',
            name: '钉盘形态互斥',
            icon: '🔺',
            desc: '[钉盘形态遗物互斥] 模拟玩家已拥有 triangle_formation，验证遗物选择界面是否正确排除其他钉盘结构遗物。展示候选遗物列表，确认不包含 diamond_formation、sparse_interval、mirror_sync、wide_narrow、dimension_shard。',
            setup: (game) => {
                const w = game.enemyWidth, h = game.enemyHeight, top = game.combatGridTopY;
                game.enemies.push(new Enemy(2.5 * w + w/2, top + 1 * h + h/2, 60, 60, 500, 500));
                // 模拟玩家已拥有三角钉盘遗物
                if (!game.ownedRelics) game.ownedRelics = [];
                if (!game.ownedRelics.includes('triangle_formation')) {
                    game.ownedRelics.push('triangle_formation');
                }
                game.boardLayout = 'triangle';
                // 展示当前钉盘布局
                const banner = document.getElementById('train-runeword-banner');
                if (banner) {
                    banner.classList.add('visible');
                    const nameEl = document.getElementById('rw-banner-name');
                    const descEl = document.getElementById('rw-banner-desc');
                    if (nameEl) nameEl.textContent = '当前钉盘布局';
                    if (descEl) descEl.textContent = `boardLayout = '${game.boardLayout}' | ownedRelics 包含: ${game.ownedRelics.filter(r => ['triangle_formation','diamond_formation','sparse_interval','mirror_sync','wide_narrow','dimension_shard'].includes(r)).join(', ')}`;
                }
            },
            bulletConfig: { damage: 30, bounce: 0, pierce: 0, scatter: 0, multicast: 0, pyro: 0, cryo: 0, lightning: 0, wind: 0, isLaser: false, isMatryoshka: false, type: 'normal' },
            demoAction: (game, tg) => {
                // 触发遗物选择界面，观察候选遗物列表
                if (typeof game.ui_showRelicSelection === 'function') {
                    game.ui_showRelicSelection({ resumeTarget: 'training' });
                }
                // 展示候选遗物中是否包含互斥遗物
                const descEl = document.getElementById('rw-banner-desc');
                if (descEl) {
                    const BOARD_STRUCTURE = ['triangle_formation', 'diamond_formation', 'sparse_interval', 'mirror_sync', 'wide_narrow', 'dimension_shard'];
                    const owned = game.ownedRelics || [];
                    const hasBoard = BOARD_STRUCTURE.some(r => owned.includes(r));
                    descEl.textContent = `已拥有钉盘结构遗物: ${hasBoard} | 遗物界面已弹出，请确认候选列表不包含其他钉盘形态遗物`;
                }
            }
        },

        // 场景 8：存档与恢复验证
        {
            id: 'relic_save_restore',
            categoryId: 'relic',
            name: '存档恢复验证',
            icon: '💾',
            desc: '[存档测试] 向奖励队列压入一个遗物 + 一个精华，然后触发存档。验证 localStorage 中 pendingRoundStartRewards 是否被持久化。刷新页面后验证奖励队列是否正确恢复。',
            setup: (game) => {
                const w = game.enemyWidth, h = game.enemyHeight, top = game.combatGridTopY;
                game.enemies.push(new Enemy(2.5 * w + w/2, top + 1 * h + h/2, 60, 60, 500, 500));
            },
            bulletConfig: { damage: 30, bounce: 0, pierce: 0, scatter: 0, multicast: 0, pyro: 0, cryo: 0, lightning: 0, wind: 0, isLaser: false, isMatryoshka: false, type: 'normal' },
            demoAction: (game, tg) => {
                // 向奖励队列压入多个奖励
                if (!game.pendingRoundStartRewards) game.pendingRoundStartRewards = [];
                game.pendingRoundStartRewards.push(
                    { type: 'relic', source: 'test_save' },
                    { type: 'chaos_essence', source: 'test_save' }
                );
                // 触发存档
                if (typeof game.sys_saveRunState === 'function') {
                    game.sys_saveRunState();
                }
                // 验证存档内容
                const saved = localStorage.getItem('echo_alchemist_run_state');
                let parsed = null;
                try { parsed = saved ? JSON.parse(saved) : null; } catch(e) {}
                const banner = document.getElementById('train-runeword-banner');
                if (banner) {
                    banner.classList.add('visible');
                    const nameEl = document.getElementById('rw-banner-name');
                    const descEl = document.getElementById('rw-banner-desc');
                    if (nameEl) nameEl.textContent = '存档验证结果';
                    if (descEl) {
                        const pendingInSave = parsed && parsed.pendingRoundStartRewards ? parsed.pendingRoundStartRewards.length : 0;
                        descEl.textContent = `localStorage 中 pendingRoundStartRewards 数量: ${pendingInSave} (预期 2) | 内容: ${parsed ? JSON.stringify(parsed.pendingRoundStartRewards) : '未找到'}`;
                    }
                }
            }
        },

        // ── 敌人 V2 美术验收（逐场景单独验证基底 + 词条视觉）─────────────
        // 对应 docs/enemy_art_implementation_impact.md §试炼场验收说明。
        // 每个场景显式创建 Enemy 实例，字段与 spawn_trySpawnArchetypes 保持一致。
        ...buildEnemyV2Scenarios(),

        // ── 敌人 V2 矩阵（尺寸基底 + 专属词条可见性验收）─────────────
        // 对应文档 docs/enemy_visual_design_v2.md：
        // 9 种 V2 基底（1×1 / 2×1 / 1×2 / 2×2 / 3×1 / 1×3 / 2×3 / 3×2 / 3×3）
        // 字段命名与 spawn_trySpawnArchetypes 保持一致：
        //   - baseArchetype  基底 ID
        //   - gridCols/gridRows 占格尺寸
        //   - isWideEnemy    cols >= 2 时为 true
        //   - affixes        专属词条
        ...buildV2MatrixScenarios()
    ]
};

/**
 * [V2 可见性验收] 构建敌人 V2 矩阵演示场景。
 * 一次性放置 9 种 V2 基底，字段写法与 spawn_trySpawnArchetypes 保持一致。
 * 为避免大改 Enemy 构造函数，采用「先 new 后赋值」的兼容写法。
 */
function buildV2MatrixScenarios() {
    // [V2 资源协议] 演示矩阵从 ENEMY_V2_METADATA 读取，避免演示页与图鉴重复维护。
    // 1×1 sludge 是矩阵基线对照（不属于正式 V2 基底），保留在演示文件本地。
    const SLUDGE = { id: 'sludge', name: '炼金残渣', footprint: '1×1', cols: 1, rows: 1,
                     baseArchetype: 'sludge', affixes: [], hpMult: 1.0 };
    const V2_BASES = [SLUDGE, ...ENEMY_V2_METADATA.map(m => ({
        id: m.id,
        name: m.name,
        footprint: m.footprint,
        cols: m.cols,
        rows: m.rows,
        baseArchetype: m.baseArchetype,
        affixes: m.affixes.slice(),
        hpMult: m.hpMult,
    }))];

    // 6 列 × 6 行的紧凑矩阵布局（与 enemyCols=6 对齐）：
    //   row 0       : 1×1 sludge | 2×1 deflector | 3×1 bastion
    //   row 1-2     : 1×2 echoSpire | 2×2 maw     | 3×2 siege
    //   row 3-5     : 1×3 prism     | 2×3 hive    | 3×3 gravityCore
    const LAYOUT = {
        sludge:      { col: 0, row: 0 },
        deflector:   { col: 1, row: 0 },
        bastion:     { col: 3, row: 0 },
        echoSpire:   { col: 0, row: 1 },
        maw:         { col: 1, row: 1 },
        siege:       { col: 3, row: 1 },
        prism:       { col: 0, row: 3 },
        hive:        { col: 1, row: 3 },
        gravityCore: { col: 3, row: 3 }
    };

    const setupMatrix = (game, onlyId = null) => {
        const tg = game.trainingGround;
        if (tg && typeof tg._clearV2MatrixOverlay === 'function') tg._clearV2MatrixOverlay();

        const w = game.enemyWidth;
        const h = game.enemyHeight;
        const top = game.combatGridTopY;
        const baseHP = 200;
        const afx = (CONFIG && CONFIG.balance && CONFIG.balance.affixes) || {};

        const labelData = [];

        for (const def of V2_BASES) {
            if (onlyId && def.id !== onlyId) continue;
            const place = LAYOUT[def.id];
            const centerX = (place.col + (def.cols - 1) / 2) * w + w / 2;
            const centerY = top + (place.row + (def.rows - 1) / 2) * h;
            const wPx = w * def.cols;
            const hPx = h * def.rows;
            const hp = Math.floor(baseHP * Math.max(1, def.cols * def.rows));

            const e = new Enemy(centerX, centerY, wPx, hPx, hp, hp,
                def.affixes.length > 0 ? 'elite' : 'normal',
                def.affixes.slice());

            // 与 spawn_trySpawnArchetypes 对齐的字段命名
            e.baseArchetype = def.baseArchetype;
            e.gridCols = def.cols;
            e.gridRows = def.rows;
            if (def.cols >= 2) e.isWideEnemy = true;

            // 冻结移动，保持矩阵稳定可视
            e._moveInterval = 9999;
            e._moveCooldown = 9999;
            e.hasActedThisTurn = true;

            // 专属词条的初始化（与 spawn_trySpawnArchetypes 对齐）
            if (def.affixes.includes('deflectionWard')) {
                const pct = afx.deflectionWardBarrierPct || 0.10;
                e.wardBarrierMax = Math.max(1, Math.floor(hp * pct));
                e.wardBarrier = e.wardBarrierMax;
                e.wardBrokenThisTurn = false;
            }
            if (def.affixes.includes('hive')) {
                e._hiveCooldown = afx.hiveSpawnInterval || 2;
            }

            // 异形轮廓（复用 spawn_system 的形状映射）
            if (typeof game.spawn_applyArchetypeShape === 'function') {
                game.spawn_applyArchetypeShape(e, def.baseArchetype);
            }
            if (typeof e.initSprite === 'function') e.initSprite();

            game.enemies.push(e);
            labelData.push({ enemy: e, def, centerX, centerY, hPx });
        }

        // 渲染标签（DOM overlay）
        if (tg && typeof tg._renderV2MatrixLabels === 'function') {
            tg._renderV2MatrixLabels(labelData);
        }
    };

    const triggerBehaviors = (game) => {
        const tg = game.trainingGround;
        // 1) deflectionWard：把屏障打掉一半，使副屏障条视觉差异可见
        // 2) hive：直接调 spawn_spawnEnemyClone 或减少冷却
        // 3) gravityWell：在范围内显示一条引力环视觉（用 shockwave）
        // 4) echoRelay：以 floatingText 标出范围
        const enemies = game.enemies;
        for (const e of enemies) {
            if (!e || !e.active) continue;
            const a = (e.affixes || [])[0];
            if (a === 'deflectionWard' && e.wardBarrier !== undefined) {
                e.wardBarrier = Math.max(0, Math.floor(e.wardBarrierMax * 0.5));
            } else if (a === 'hive') {
                e._hiveCooldown = 0;
            } else if (a === 'gravityWell') {
                if (typeof game.spawn_createShockwave === 'function') {
                    game.spawn_createShockwave(e.pos.x, e.pos.y, '#7c3aed');
                }
            } else if (a === 'echoRelay') {
                if (typeof game.spawn_createShockwave === 'function') {
                    game.spawn_createShockwave(e.pos.x, e.pos.y, '#f0abfc');
                }
            }
        }
        if (tg && tg.addLog) tg.addLog && tg.addLog('触发 V2 行为演示（屏障 / 引力环 / 回响波）');
    };

    const all = {
        id: 'v2_matrix_all',
        categoryId: 'v2matrix',
        name: '🧩 V2 矩阵（全部 9 种）',
        icon: '🧩',
        desc: '一次性展示 9 种 V2 基底敌人（1×1 ~ 3×3）。每个敌人下方标签显示 footprint / baseArchetype / affixes。点「触发演示」可看到代表性词条视觉反馈。',
        setup: (game) => setupMatrix(game, null),
        demoAction: (game) => triggerBehaviors(game)
    };

    const singles = V2_BASES.map(def => ({
        id: 'v2_matrix_' + def.id,
        categoryId: 'v2matrix',
        name: `${def.footprint} ${def.name}`,
        icon: def.footprint,
        desc: `${def.name}（${def.footprint}）：baseArchetype=${def.baseArchetype}，affixes=${JSON.stringify(def.affixes)}。`,
        setup: (game) => setupMatrix(game, def.id),
        demoAction: (game) => triggerBehaviors(game)
    }));

    return [all, ...singles];
}

/**
 * [敌人 V2 美术验收] 构建 enemy_v2 分类下的验收场景列表。
 * 共 9 个场景（8 必选 + 1 可选 fallback），覆盖：
 *   1. 1×1 基准对照
 *   2. 2×2 maw/devour
 *   3. 3×1 bastion/heavyArmor
 *   4. 3×2 siege（静态展示）
 *   5. siege 前排阻挡链推挤
 *   6. 大型敌人 + 通用词条适配（maw + shield）
 *   7. 敌人针对词缀 Canvas fallback 集中验收
 *   8. 资源 fallback 展示（3×3 gravityWell）
 *   9. 导演预设波次生成入口
 *
 * 每个场景的 setup(game) 显式创建 Enemy 实例并赋值：
 *   baseArchetype, gridCols, gridRows, affixes, width, height, maxHp/hp
 * 这些字段与 spawn_trySpawnArchetypes 的命名保持一致。
 *
 * desc 字符串包含：尺寸 footprint / 基底 / 词条 / 行为摘要 / 资源状态。
 */
function buildEnemyV2Scenarios() {

    // @section:enemy_v2_asset_status - 资源命中状态文本
    // [资源命中状态] 直接从 enemy_sprite_manifest.json 解析，避免重复硬编码命名。
    // 同时保留 ENEMY_V2_BY_ID.placeholder 作为占位资源标记。
    const resourceStatusFor = ({ type, archetype, cols, rows, affixes, archetypeIdForPlaceholder }) => {
        const probe = {
            type: type || undefined,
            baseArchetype: archetype || null,
            gridCols: cols || 1,
            gridRows: rows || 1,
            affixes: (affixes || []).slice(),
        };
        const resolved = resolveEnemyVisualAsset(probe);
        const tagInfo = describeAssetHitStatus(resolved);
        const key = resolved.assetKey;
        // 占位资源标记（V2 metadata 内部为 placeholder=true 时附加 PH 标识）
        let placeholderNote = '';
        if (archetypeIdForPlaceholder) {
            const meta = ENEMY_V2_BY_ID[archetypeIdForPlaceholder];
            if (meta && meta.placeholder) placeholderNote = '（PH 占位 / placeholder=true）';
        }
        return {
            tag: tagInfo.tag,
            line: `[${tagInfo.tag}] ${tagInfo.detail}${placeholderNote}　key=${key}`,
            resolved,
        };
    };

    // 构造场景说明区域的标准文本
    const mkDesc = (footprint, archetype, affixList, behavior, resourceLine) => {
        const afxStr = affixList.length > 0 ? affixList.join(' + ') : '无';
        const archStr = archetype || '无';
        return [
            `📐 footprint：${footprint}　基底：${archStr}　词条：${afxStr}`,
            `⚙️ 行为：${behavior}`,
            `📦 资源：${resourceLine}`
        ].join('\n');
    };

    const lineFor = (opts) => resourceStatusFor(opts).line;
    const tagFor  = (opts) => resourceStatusFor(opts).tag;

    // @section:enemy_v2_targeting_fallback - 敌人针对兜底验收
    const setupTargetingFallbackAcceptance = (game) => {
        const tg = game.trainingGround;
        if (tg && typeof tg._clearV2MatrixOverlay === 'function') tg._clearV2MatrixOverlay();

        const w = game.enemyWidth;
        const h = game.enemyHeight;
        const top = game.combatGridTopY;
        const labelData = [];

        const placeEnemy = ({
            col,
            row,
            cols = 1,
            rows = 1,
            name,
            affixes = [],
            hp = 240,
            type = 'elite',
            baseArchetype = null,
            setup = null,
        }) => {
            const centerX = (col + (cols - 1) / 2) * w + w / 2;
            const centerY = top + (row + (rows - 1) / 2) * h;
            const e = new Enemy(centerX, centerY, w * cols, h * rows, hp, hp, type, affixes.slice());
            e.baseArchetype = baseArchetype;
            e.gridCols = cols;
            e.gridRows = rows;
            if (cols >= 2) e.isWideEnemy = true;
            e._moveInterval = 9999;
            e._moveCooldown = 9999;
            e.hasActedThisTurn = true;
            e.dropTargetY = e.pos.y;
            if (setup) setup(e);
            if (typeof game.spawn_applyArchetypeShape === 'function' && baseArchetype) {
                game.spawn_applyArchetypeShape(e, baseArchetype);
            }
            if (typeof e.initSprite === 'function') e.initSprite();
            game.enemies.push(e);
            labelData.push({
                enemy: e,
                centerX,
                centerY,
                hPx: h * rows,
                def: {
                    name,
                    footprint: `${cols}×${rows}`,
                    baseArchetype: baseArchetype || 'residue',
                    affixes: affixes.slice(),
                },
            });
            return e;
        };

        placeEnemy({
            col: 0, row: 0, name: '蓄能甲', affixes: ['energyArmor'],
            setup: (e) => { e.energyArmorShield = 70; },
        });
        placeEnemy({
            col: 1, row: 0, name: '相位护盾·启', affixes: ['phaseShield', 'shield'],
            setup: (e) => { e.shieldCharges = 4; e.phaseShieldDisabledThisTurn = false; },
        });
        placeEnemy({
            col: 2, row: 0, name: '相位护盾·断', affixes: ['phaseShield', 'shield'],
            setup: (e) => { e.shieldCharges = 4; e.phaseShieldDisabledThisTurn = true; },
        });
        placeEnemy({
            col: 3, row: 0, name: '过量炉+3', affixes: ['overloadReactor'],
            setup: (e) => { e._overloadDamageThisTurn = e.maxHp; e._overloadBonusThisTurn = 3; },
        });
        placeEnemy({ col: 4, row: 0, name: '低伤免疫', affixes: ['lowDamageImmune'] });
        placeEnemy({ col: 5, row: 0, name: '偏折壳', affixes: ['deflectShell'] });

        const livingArmorState = (hp, max, stacked = false) => (e) => {
            e.livingArmorMax = max;
            e.livingArmorHp = hp;
            e.livingArmorBaseMax = stacked ? Math.floor(max * 0.65) : max;
            e.livingArmorStacked = stacked;
            e.livingArmorBroken = false;
        };
        placeEnemy({ col: 0, row: 1, name: '活甲 >50%', affixes: ['livingArmor'], setup: livingArmorState(90, 100) });
        placeEnemy({ col: 1, row: 1, name: '活甲 <50%', affixes: ['livingArmor'], setup: livingArmorState(45, 100) });
        placeEnemy({ col: 2, row: 1, name: '活甲 <20%', affixes: ['livingArmor'], setup: livingArmorState(15, 100) });
        const sporeSource = placeEnemy({ col: 3, row: 1, name: '护甲孢子', affixes: ['armorSpore'], hp: 300 });
        const sporeTarget = placeEnemy({
            col: 4, row: 1, name: '孢子叠甲', affixes: [],
            setup: livingArmorState(125, 150, true),
        });
        sporeTarget._armorSporeTrailFromX = sporeSource.pos.x;
        sporeTarget._armorSporeTrailFromY = sporeSource.pos.y;
        sporeTarget._armorSporeTrailDuration = 120;
        sporeTarget._armorSporeTrailTimer = 120;
        placeEnemy({ col: 5, row: 1, name: '撞城者', cols: 1, rows: 1, affixes: ['siegeBreaker'] });

        placeEnemy({ col: 0, row: 2, name: '叠甲 >50%', affixes: ['livingArmor'], setup: livingArmorState(160, 180, true) });
        placeEnemy({ col: 1, row: 2, name: '叠甲 <50%', affixes: ['livingArmor'], setup: livingArmorState(70, 180, true) });
        placeEnemy({ col: 2, row: 2, name: '叠甲 <20%', affixes: ['livingArmor'], setup: livingArmorState(25, 180, true) });

        placeEnemy({
            col: 1, row: 3, cols: 3, rows: 2,
            name: '铸巢母架', affixes: ['carrier'], hp: 900, baseArchetype: 'carrier',
            setup: (e) => {
                e.footprintMask = [[1, 1, 1], [1, 0, 1]];
                e.footprintCells = 5;
                e._carrierCooldown = 1;
            },
        });

        if (tg && typeof tg._renderV2MatrixLabels === 'function') {
            tg._renderV2MatrixLabels(labelData);
        }
    };

    // @section:enemy_v2_targeting_footprints - 多尺寸 targeting overlay 验收
    const setupTargetingFootprintAcceptance = (game) => {
        const tg = game.trainingGround;
        if (tg && typeof tg._clearV2MatrixOverlay === 'function') tg._clearV2MatrixOverlay();

        const w = game.enemyWidth;
        const h = game.enemyHeight;
        const top = game.combatGridTopY;
        const labelData = [];

        const placeEnemy = ({
            col,
            row,
            cols,
            rows,
            name,
            affixes,
            hp = 800,
            baseArchetype = null,
            setup = null,
        }) => {
            const centerX = (col + (cols - 1) / 2) * w + w / 2;
            const centerY = top + (row + (rows - 1) / 2) * h;
            const e = new Enemy(centerX, centerY, w * cols, h * rows, hp, hp, 'elite', affixes.slice());
            e.baseArchetype = baseArchetype;
            e.gridCols = cols;
            e.gridRows = rows;
            if (cols >= 2) e.isWideEnemy = true;
            e._moveInterval = 9999;
            e._moveCooldown = 9999;
            e.hasActedThisTurn = true;
            e.dropTargetY = e.pos.y;
            if (setup) setup(e);
            if (typeof game.spawn_applyArchetypeShape === 'function' && baseArchetype) {
                game.spawn_applyArchetypeShape(e, baseArchetype);
            }
            if (typeof e.initSprite === 'function') e.initSprite();
            game.enemies.push(e);
            labelData.push({
                enemy: e,
                centerX,
                centerY,
                hPx: h * rows,
                def: {
                    name,
                    footprint: `${cols}x${rows}`,
                    baseArchetype: baseArchetype || 'residue',
                    affixes: affixes.slice(),
                },
            });
            return e;
        };

        const livingArmorState = (hp, max, stacked = false) => (e) => {
            e.livingArmorMax = max;
            e.livingArmorHp = hp;
            e.livingArmorBaseMax = stacked ? Math.floor(max * 0.65) : max;
            e.livingArmorStacked = stacked;
            e.livingArmorBroken = false;
        };

        placeEnemy({
            col: 0, row: 0, cols: 3, rows: 3,
            name: 'overload 3x3', affixes: ['overloadReactor'], hp: 1600, baseArchetype: 'gravityWell',
            setup: (e) => { e._overloadDamageThisTurn = e.maxHp; e._overloadBonusThisTurn = 3; },
        });
        placeEnemy({
            col: 3, row: 0, cols: 1, rows: 2,
            name: 'phase 1x2', affixes: ['phaseShield', 'shield'], hp: 700, baseArchetype: 'echoSpire',
            setup: (e) => { e.shieldCharges = 4; e.phaseShieldDisabledThisTurn = false; },
        });
        placeEnemy({
            col: 4, row: 0, cols: 2, rows: 1,
            name: 'energy 2x1', affixes: ['energyArmor'], hp: 700, baseArchetype: 'deflector',
            setup: (e) => { e.energyArmorShield = 85; },
        });
        placeEnemy({
            col: 3, row: 2, cols: 3, rows: 1,
            name: 'immune 3x1', affixes: ['lowDamageImmune'], hp: 1000, baseArchetype: 'bastion',
        });
        placeEnemy({
            col: 0, row: 3, cols: 2, rows: 3,
            name: 'living 2x3', affixes: ['livingArmor'], hp: 1300, baseArchetype: 'hive',
            setup: livingArmorState(170, 220, true),
        });
        placeEnemy({
            col: 3, row: 3, cols: 3, rows: 2,
            name: 'carrier 3x2', affixes: ['carrier'], hp: 1200, baseArchetype: 'carrier',
            setup: (e) => {
                e.footprintMask = [[1, 1, 1], [1, 0, 1]];
                e.footprintCells = 5;
                e._carrierCooldown = 1;
            },
        });
        placeEnemy({
            col: 3, row: 5, cols: 3, rows: 1,
            name: 'siege 3x1', affixes: ['siegeBreaker'], hp: 950, baseArchetype: 'bastion',
        });

        if (tg && typeof tg._renderV2MatrixLabels === 'function') {
            tg._renderV2MatrixLabels(labelData);
        }
    };

    const setupEliteGolemAffixComboPreview = (game) => {
        const tg = game.trainingGround;
        if (tg && typeof tg._clearV2MatrixOverlay === 'function') tg._clearV2MatrixOverlay();

        const combos = [
            { col: 0, row: 0, affixes: ['armorSpore'] },
            { col: 1, row: 0, affixes: ['jump'] },
            { col: 2, row: 0, affixes: ['haste'] },
            { col: 3, row: 0, affixes: ['berserk'] },
            { col: 0, row: 1, affixes: ['armorSpore', 'jump'] },
            { col: 1, row: 1, affixes: ['armorSpore', 'haste'] },
            { col: 2, row: 1, affixes: ['armorSpore', 'berserk'] },
            { col: 3, row: 1, affixes: ['jump', 'haste'] },
            { col: 4, row: 1, affixes: ['jump', 'berserk'] },
            { col: 5, row: 1, affixes: ['haste', 'berserk'] },
            { col: 0, row: 2, affixes: ['armorSpore', 'jump', 'haste'] },
            { col: 1, row: 2, affixes: ['armorSpore', 'jump', 'berserk'] },
            { col: 2, row: 2, affixes: ['armorSpore', 'haste', 'berserk'] },
            { col: 3, row: 2, affixes: ['jump', 'haste', 'berserk'] },
            { col: 2, row: 3, affixes: ['armorSpore', 'jump', 'haste', 'berserk'] },
            { col: 4, row: 0, affixes: ['armorSpore', 'shield'] },
            { col: 5, row: 0, affixes: ['jump', 'haste', 'shield'] },
            { col: 4, row: 2, affixes: ['armorSpore', 'jump', 'haste', 'berserk', 'shield'] },
        ];

        const w = game.enemyWidth;
        const h = game.enemyHeight;
        const top = game.combatGridTopY;

        combos.forEach(({ col, row, affixes }) => {
            const e = new Enemy(col * w + w / 2, top + row * h + h / 2, w, h, 360, 360, 'elite', affixes.slice());
            e.baseArchetype = null;
            e.gridCols = 1;
            e.gridRows = 1;
            e._moveInterval = 9999;
            e._moveCooldown = 9999;
            e.hasActedThisTurn = true;
            e.dropTargetY = e.pos.y;
            if (affixes.includes('shield')) e.shieldCharges = 3;
            if (typeof e.initSprite === 'function') e.initSprite();
            game.enemies.push(e);
        });
    };

    // @section:enemy_v2_scene_list - 验收场景列表
    return [
        {
            id: 'ev2_elite_golem_affix_combos_pass12',
            categoryId: 'enemy_v2',
            name: 'P12 精英魔像交叉素材',
            icon: 'P12',
            assetHitTag: 'Pass12 素材',
            keepSidebarOpenOnDemo: true,
            desc: [
                'Pass12 elite golem affix combo preview.',
                'Layout: single-affix row uses pass10/pass11 bases; pair row, triple row, and four-affix combo use pass12 regenerated cross-affix body art; right-side shield samples verify extra affixes do not drop the body art back to the old elite golem.',
                'Expected: pass12 front-facing elite golem sprites carry the core affix colors in the body art; no old affix sigils, bitmap overlays, target fallback marks, or status tag badges should appear over them.'
            ].join('\n'),
            setup: (game) => setupEliteGolemAffixComboPreview(game),
            bulletConfig: { damage: 20, bounce: 0, pierce: 0, scatter: 0, multicast: 0, pyro: 0, cryo: 0, lightning: 0, wind: 0, isLaser: false, isMatryoshka: false, type: 'normal' },
            demoAction: (game, tg) => {
                if (tg && tg.addLog) tg.addLog('Pass12 elite golem combo sprites are rendered through Enemy.initSprite().');
            }
        },

        // ── 场景 1：普通 1×1 对照 ─────────────────────────────────────
        {
            id: 'ev2_ref_1x1',
            categoryId: 'enemy_v2',
            name: '1×1 基准对照',
            icon: '⬜',
            assetHitTag: tagFor({ archetype: null, cols: 1, rows: 1, affixes: [] }),
            desc: mkDesc('1×1', '无', [],
                '标准单格炼金残渣，无专属基底、无词条。用作视觉对比基线，验证 1×1 占格单位的尺寸与渲染。',
                lineFor({ archetype: null, cols: 1, rows: 1, affixes: [] })),
            setup: (game) => {
                const w = game.enemyWidth, h = game.enemyHeight;
                const top = game.combatGridTopY;
                const e = new Enemy(2 * w + w / 2, top + h / 2, w, h, 200, 200, 'normal', []);
                e.baseArchetype = null;
                e.gridCols = 1;
                e.gridRows = 1;
                e._moveInterval = 9999;
                e._moveCooldown = 9999;
                e.hasActedThisTurn = true;
                if (typeof e.initSprite === 'function') e.initSprite();
                game.enemies.push(e);
                // 精英变体对比
                const elite = new Enemy(3 * w + w / 2, top + h / 2, w, h, 200, 200, 'elite', ['shield']);
                elite.baseArchetype = null;
                elite.gridCols = 1;
                elite.gridRows = 1;
                elite._moveInterval = 9999;
                elite._moveCooldown = 9999;
                elite.hasActedThisTurn = true;
                if (typeof elite.initSprite === 'function') elite.initSprite();
                game.enemies.push(elite);
            },
            bulletConfig: { damage: 20, bounce: 2, pierce: 0, scatter: 0, multicast: 0, pyro: 0, cryo: 0, lightning: 0, wind: 0, isLaser: false, isMatryoshka: false, type: 'normal' },
            demoAction: (game) => { game.phase_enemy_startLogic(); }
        },

        // ── 场景 2：2×2 深渊胃囊 / devour ────────────────────────────
        {
            id: 'ev2_maw_2x2',
            categoryId: 'enemy_v2',
            name: '2×2 深渊胃囊',
            icon: '👁️',
            assetHitTag: tagFor({ archetype: 'maw', cols: 2, rows: 2, affixes: ['devour'], archetypeIdForPlaceholder: 'maw' }),
            desc: mkDesc('2×2', 'maw', ['devour'],
                'devour：每回合有概率吞噬相邻友军并继承其血量与词条。旁边放有 1×1 目标供吞噬触发测试。点「触发演示」执行一回合行动。',
                lineFor({ archetype: 'maw', cols: 2, rows: 2, affixes: ['devour'], archetypeIdForPlaceholder: 'maw' })),
            setup: (game) => {
                const w = game.enemyWidth, h = game.enemyHeight;
                const top = game.combatGridTopY;
                const afx = (CONFIG && CONFIG.balance && CONFIG.balance.affixes) || {};
                const hp = Math.floor(200 * 2.0);
                const maw = new Enemy(w * 1 + w, top + h, w * 2, h * 2, hp, hp, 'elite', ['devour']);
                maw.baseArchetype = 'maw';
                maw.gridCols = 2;
                maw.gridRows = 2;
                maw.isWideEnemy = true;
                maw._moveInterval = 9999;
                maw._moveCooldown = 9999;
                maw.hasActedThisTurn = true;
                if (typeof game.spawn_applyArchetypeShape === 'function') game.spawn_applyArchetypeShape(maw, 'maw');
                if (typeof maw.initSprite === 'function') maw.initSprite();
                game.enemies.push(maw);
                // 1×1 相邻目标供吞噬
                const food = new Enemy(w * 3 + w / 2, top + h / 2, w, h, 100, 100, 'normal', []);
                food._moveInterval = 9999;
                food.hasActedThisTurn = true;
                if (typeof food.initSprite === 'function') food.initSprite();
                game.enemies.push(food);
            },
            demoAction: (game) => { game.phase_enemy_startLogic(); }
        },

        // ── 场景 3：3×1 装甲横梁 / heavyArmor ────────────────────────
        {
            id: 'ev2_bastion_3x1',
            categoryId: 'enemy_v2',
            name: '3×1 装甲横梁',
            icon: '🧱',
            assetHitTag: tagFor({ archetype: 'bastion', cols: 3, rows: 1, affixes: ['heavyArmor'], archetypeIdForPlaceholder: 'bastion' }),
            desc: mkDesc('3×1', 'bastion', ['heavyArmor'],
                'heavyArmor：血量 ×2.0，每 2 回合才移动一次，横向占满 3 列封锁通道。点「触发演示」观察迟缓移动节奏。',
                lineFor({ archetype: 'bastion', cols: 3, rows: 1, affixes: ['heavyArmor'], archetypeIdForPlaceholder: 'bastion' })),
            setup: (game) => {
                const w = game.enemyWidth, h = game.enemyHeight;
                const top = game.combatGridTopY;
                const afx = (CONFIG && CONFIG.balance && CONFIG.balance.affixes) || {};
                const hpMult = afx.heavyArmorHpMult || 2.0;
                const hp = Math.floor(200 * hpMult);
                const e = new Enemy(w * 1.5 + w / 2, top + h / 2, w * 3, h, hp, hp, 'elite', ['heavyArmor']);
                e.baseArchetype = 'bastion';
                e.gridCols = 3;
                e.gridRows = 1;
                e.isWideEnemy = true;
                e._moveInterval = afx.heavyArmorMoveInterval || 2;
                e._moveCooldown = 0;
                e.hasActedThisTurn = true;
                if (typeof game.spawn_applyArchetypeShape === 'function') game.spawn_applyArchetypeShape(e, 'bastion');
                if (typeof e.initSprite === 'function') e.initSprite();
                game.enemies.push(e);
            },
            demoAction: (game) => { game.phase_enemy_startLogic(); }
        },

        // ── 场景 4：3×2 攻城履带 / siege（静态展示）─────────────────
        {
            id: 'ev2_siege_3x2',
            categoryId: 'enemy_v2',
            name: '3×2 攻城履带',
            icon: '🚛',
            assetHitTag: tagFor({ archetype: 'siege', cols: 3, rows: 2, affixes: ['siege'], archetypeIdForPlaceholder: 'siege' }),
            desc: mkDesc('3×2', 'siege', ['siege'],
                'siege：免疫冰冻（热管闪烁反馈），血量 ×3.5，每 2 回合移动一次，前排无阻挡时正常推进。冻结词条对其无效。',
                lineFor({ archetype: 'siege', cols: 3, rows: 2, affixes: ['siege'], archetypeIdForPlaceholder: 'siege' })),
            setup: (game) => {
                const w = game.enemyWidth, h = game.enemyHeight;
                const top = game.combatGridTopY;
                const afx = (CONFIG && CONFIG.balance && CONFIG.balance.affixes) || {};
                const hp = Math.floor(200 * (afx.siegeHpMult || 3.5));
                const e = new Enemy(w * 1.5 + w / 2, top + h, w * 3, h * 2, hp, hp, 'elite', ['siege']);
                e.baseArchetype = 'siege';
                e.gridCols = 3;
                e.gridRows = 2;
                e.isWideEnemy = true;
                e._moveInterval = afx.siegeMoveInterval || 2;
                e._moveCooldown = 9999;
                e.hasActedThisTurn = true;
                if (typeof game.spawn_applyArchetypeShape === 'function') game.spawn_applyArchetypeShape(e, 'siege');
                if (typeof e.initSprite === 'function') e.initSprite();
                game.enemies.push(e);
            },
            demoAction: (game) => { game.phase_enemy_startLogic(); }
        },

        // ── 场景 5：siege 前排阻挡链推挤 ─────────────────────────────
        {
            id: 'ev2_siege_push',
            categoryId: 'enemy_v2',
            name: 'Siege 阻挡推挤',
            icon: '🏗️',
            assetHitTag: tagFor({ archetype: 'siege', cols: 3, rows: 2, affixes: ['siege'], archetypeIdForPlaceholder: 'siege' }),
            desc: mkDesc('3×2 + 1×1×3 阻挡链', 'siege', ['siege'],
                '前排 3 个 1×1 阻挡兵（col 1-3）+ 后排 3×2 siege（row 1-2）。点「触发演示」触发敌人行动：siege 移动被前排阻挡时会尝试将整条阻挡链向前推 1 行，验证链推挤逻辑与失败线判定。',
                lineFor({ archetype: 'siege', cols: 3, rows: 2, affixes: ['siege'], archetypeIdForPlaceholder: 'siege' })),
            setup: (game) => {
                const w = game.enemyWidth, h = game.enemyHeight;
                const top = game.combatGridTopY;
                const afx = (CONFIG && CONFIG.balance && CONFIG.balance.affixes) || {};
                const hp = Math.floor(200 * (afx.siegeHpMult || 3.5));
                // 3×2 siege 放置在 row 1-2（center at row=1, rows=2）
                const siege = new Enemy(w * 1.5 + w / 2, top + h + h, w * 3, h * 2, hp, hp, 'elite', ['siege']);
                siege.baseArchetype = 'siege';
                siege.gridCols = 3;
                siege.gridRows = 2;
                siege.isWideEnemy = true;
                siege._moveInterval = afx.siegeMoveInterval || 2;
                siege._moveCooldown = 0;
                siege.hasActedThisTurn = false;
                if (typeof game.spawn_applyArchetypeShape === 'function') game.spawn_applyArchetypeShape(siege, 'siege');
                if (typeof siege.initSprite === 'function') siege.initSprite();
                game.enemies.push(siege);
                // 前排 3 个 1×1 阻挡兵 col 1, 2, 3（row 0）
                for (let c = 1; c <= 3; c++) {
                    const bx = c * w + w / 2;
                    const by = top + h / 2;
                    const blocker = new Enemy(bx, by, w, h, 150, 150, 'normal', []);
                    blocker.gridCols = 1;
                    blocker.gridRows = 1;
                    blocker._moveInterval = 9999;
                    blocker.hasActedThisTurn = false;
                    if (typeof blocker.initSprite === 'function') blocker.initSprite();
                    game.enemies.push(blocker);
                }
            },
            demoAction: (game) => { game.phase_enemy_startLogic(); }
        },

        // ── 场景 6：大型敌人 + 通用词条适配（maw + shield / regen）──
        {
            id: 'ev2_large_generic_affix',
            categoryId: 'enemy_v2',
            name: '大型 + 通用词条',
            icon: '🧬',
            assetHitTag: tagFor({ archetype: 'maw', cols: 2, rows: 2, affixes: ['devour', 'shield'], archetypeIdForPlaceholder: 'maw' }),
            desc: mkDesc('2×2', 'maw', ['devour', 'shield'],
                '2×2 深渊胃囊叠加通用词条 shield：验证护盾特效能否覆盖完整 2×2 轮廓（而非只包住中心）。右侧 1×1 regen 精英用于对比同一通用词条在不同尺寸下的视觉缩放。',
                lineFor({ archetype: 'maw', cols: 2, rows: 2, affixes: ['devour', 'shield'], archetypeIdForPlaceholder: 'maw' })),
            setup: (game) => {
                const w = game.enemyWidth, h = game.enemyHeight;
                const top = game.combatGridTopY;
                const hp = Math.floor(200 * 2.0);
                // 2×2 maw + devour + shield（左侧）
                const maw = new Enemy(w * 0 + w, top + h, w * 2, h * 2, hp, hp, 'elite', ['devour', 'shield']);
                maw.baseArchetype = 'maw';
                maw.gridCols = 2;
                maw.gridRows = 2;
                maw.isWideEnemy = true;
                maw._moveInterval = 9999;
                maw._moveCooldown = 9999;
                maw.hasActedThisTurn = true;
                if (typeof game.spawn_applyArchetypeShape === 'function') game.spawn_applyArchetypeShape(maw, 'maw');
                if (typeof maw.initSprite === 'function') maw.initSprite();
                game.enemies.push(maw);
                // 1×1 regen 精英（右侧对比）
                const ref = new Enemy(w * 3 + w / 2, top + h / 2, w, h, 200, 200, 'elite', ['regen']);
                ref.gridCols = 1;
                ref.gridRows = 1;
                ref._moveInterval = 9999;
                ref.hasActedThisTurn = true;
                if (typeof ref.initSprite === 'function') ref.initSprite();
                game.enemies.push(ref);
            },
            demoAction: (game) => { game.phase_enemy_startLogic(); }
        },

        // ── 场景 7：敌人针对词缀 Canvas fallback 集中验收 ────────────
        {
            id: 'ev2_enemy_targeting_fallback',
            categoryId: 'enemy_v2',
            name: '敌人针对 Fallback',
            icon: '🎯',
            assetHitTag: 'Vector fallback',
            keepSidebarOpenOnDemo: true,
            desc: [
                '📐 集中验收：九个保留的敌人针对词缀与铸巢母架空舱。',
                '⚙️ 行为：静态冻结敌人，展示蓄能甲、相位护盾启/断、过量炉计数、低伤硬壳、活甲三档、叠甲三档、孢子飞线、撞城者、1×1 偏折壳与铸巢母架第 5 格空舱。',
                '📦 资源：正式 PNG 未生成前必须保持 Canvas fallback 可读；点「触发演示」刷新孢子飞线与状态脉冲。'
            ].join('\n'),
            setup: (game) => setupTargetingFallbackAcceptance(game),
            bulletConfig: { damage: 45, bounce: 2, pierce: 1, scatter: 0, multicast: 0, pyro: 0, cryo: 0, lightning: 0, wind: 0, isLaser: false, isMatryoshka: false, type: 'normal' },
            demoAction: (game, tg) => {
                const source = game.enemies.find(e => e && e.affixes && e.affixes.includes('armorSpore'));
                const target = game.enemies.find(e => e && e.livingArmorStacked && !(e.affixes || []).includes('livingArmor'));
                if (source && target) {
                    target._armorSporeTrailFromX = source.pos.x;
                    target._armorSporeTrailFromY = source.pos.y;
                    target._armorSporeTrailDuration = 120;
                    target._armorSporeTrailTimer = 120;
                }
                game.enemies.forEach(e => {
                    if (!e || !e.active) return;
                    if ((e.affixes || []).includes('overloadReactor')) e._overloadBonusThisTurn = 3;
                    if ((e.affixes || []).includes('energyArmor')) e.energyArmorShield = Math.max(e.energyArmorShield || 0, 70);
                    if ((e.affixes || []).includes('phaseShield') && e.pos.x > game.enemyWidth * 2) e.phaseShieldDisabledThisTurn = true;
                });
                if (typeof game.spawn_createFloatingText === 'function' && source) {
                    game.spawn_createFloatingText(source.pos.x, source.pos.y - 34, 'Fallback', '#bef264', 12);
                }
                if (tg && tg.addLog) tg.addLog('已刷新敌人针对 fallback：孢子飞线、相位断窗、炉心层数与蓄能甲。');
            }
        },

        // ── 场景 8（可选 fallback）：3×3 引力炉心资源降级渲染 ────────
        {
            id: 'ev2_enemy_targeting_footprints',
            categoryId: 'enemy_v2',
            name: '索敌占位演示',
            icon: '▣',
            assetHitTag: 'Overlay PNG',
            keepSidebarOpenOnDemo: true,
            desc: [
                '[enemy_v2] Footprint-aware targeting overlay acceptance.',
                'Layout: overloadReactor 3x3, phaseShield 1x2, energyArmor 2x1, lowDamageImmune 3x1, livingArmor 2x3, carrier 3x2, siegeBreaker 3x1.',
                'Expected: every targeting border follows the full grid footprint and does not collapse back to a centered 1x1 overlay.'
            ].join('\n'),
            setup: (game) => setupTargetingFootprintAcceptance(game),
            bulletConfig: { damage: 45, bounce: 2, pierce: 1, scatter: 0, multicast: 0, pyro: 0, cryo: 0, lightning: 0, wind: 0, isLaser: false, isMatryoshka: false, type: 'normal' },
            demoAction: (game, tg) => {
                game.enemies.forEach(e => {
                    if (!e || !e.active) return;
                    if ((e.affixes || []).includes('overloadReactor')) e._overloadBonusThisTurn = 3;
                    if ((e.affixes || []).includes('energyArmor')) e.energyArmorShield = Math.max(e.energyArmorShield || 0, 85);
                    if ((e.affixes || []).includes('phaseShield')) e.phaseShieldDisabledThisTurn = !e.phaseShieldDisabledThisTurn;
                    if ((e.affixes || []).includes('livingArmor')) {
                        e.livingArmorHp = Math.max(1, Math.floor((e.livingArmorMax || 220) * 0.72));
                        e.livingArmorStacked = true;
                        e.livingArmorBroken = false;
                    }
                });
                if (tg && tg.addLog) tg.addLog('Refreshed footprint-aware targeting PNG overlays.');
            }
        },

        {
            id: 'ev2_fallback_large',
            categoryId: 'enemy_v2',
            name: '资源兜底（3×3）',
            icon: '🔧',
            assetHitTag: tagFor({ archetype: 'gravityWell', cols: 3, rows: 3, affixes: ['gravityWell'], archetypeIdForPlaceholder: 'gravityCore' }),
            desc: mkDesc('3×3', 'gravityWell', ['gravityWell'],
                '引力炉心 —— 验证当正式美术资源未接入时，是否正确回退到程序化矢量绘制（黑核 + 环形炉壁 + 向心网格）。同时验证 3×3 大体型的碰撞轮廓（arc 圆形）。',
                lineFor({ archetype: 'gravityWell', cols: 3, rows: 3, affixes: ['gravityWell'], archetypeIdForPlaceholder: 'gravityCore' })),
            setup: (game) => {
                const w = game.enemyWidth, h = game.enemyHeight;
                const top = game.combatGridTopY;
                const afx = (CONFIG && CONFIG.balance && CONFIG.balance.affixes) || {};
                const hp = Math.floor(200 * (afx.gravityWellHpMult || 6.0));
                const e = new Enemy(w * 1.5 + w / 2, top + h * 1.5, w * 3, h * 3, hp, hp, 'elite', ['gravityWell']);
                e.baseArchetype = 'gravityWell';
                e.gridCols = 3;
                e.gridRows = 3;
                e.isWideEnemy = true;
                e._moveInterval = afx.gravityWellMoveInterval || 3;
                e._moveCooldown = 9999;
                e.hasActedThisTurn = true;
                if (typeof game.spawn_applyArchetypeShape === 'function') game.spawn_applyArchetypeShape(e, 'gravityWell');
                if (typeof e.initSprite === 'function') e.initSprite();
                game.enemies.push(e);
            },
            demoAction: (game) => { game.phase_enemy_startLogic(); }
        },

        // ── 场景 9：V2 大型基底 preset 生成入口验收 ────────────────
        {
            id: 'ev2_wave_preset_spawn',
            categoryId: 'enemy_v2',
            name: '预设波次生成',
            icon: '🎬',
            assetHitTag: 'PRESET',
            desc: [
                '📐 验证入口：spawn_trySpawnWavePreset()',
                '⚙️ 行为：临时固定 Round 12 与随机数，强制命中首个可用 preset，生成 2×1 deflector + 1×1 陪衬单位。',
                '📦 目的：确认大型基底能通过导演 preset 进入战场，而不是只依赖随机大型基底回退。'
            ].join('\n'),
            setup: (game) => {
                const oldRound = game.round;
                const oldUsage = game._wavePresetUsage;
                const oldIntroShown = game._wavePresetIntroShown;
                const oldRoundUsed = game._wavePresetRoundUsed;
                const oldRandom = Math.random;
                try {
                    game.round = 12;
                    game._wavePresetUsage = {};
                    game._wavePresetIntroShown = {};
                    game._wavePresetRoundUsed = null;
                    Math.random = () => 0;
                    const occupied = Array(CONFIG.gameplay.enemyCols).fill(false);
                    if (typeof game.spawn_trySpawnWavePreset === 'function') {
                        game.spawn_trySpawnWavePreset(game.combatGridTopY + game.enemyHeight / 2, 200, occupied, game.enemyWidth, {});
                    }
                } finally {
                    Math.random = oldRandom;
                    game.round = oldRound;
                    game._wavePresetUsage = oldUsage;
                    game._wavePresetIntroShown = oldIntroShown;
                    game._wavePresetRoundUsed = oldRoundUsed;
                }
            },
            bulletConfig: { damage: 35, bounce: 0, pierce: 2, scatter: 0, multicast: 0, pyro: 0, cryo: 0, lightning: 0, wind: 0, isLaser: false, isMatryoshka: false, type: 'normal' },
            demoAction: (game) => { game.phase_enemy_startLogic(); }
        },
    ];
}

class TrainingGround {
    constructor(game) {
        this.game = game;
        this.active = false;
        // 当前场景状态
        this.currentScenario = null;
        this.currentCategory = 'enemy';
        // 子弹配置
        this.bulletConfig = {
            damage: 10, bounce: 0, pierce: 0, scatter: 0, multicast: 0,
            pyro: 0, cryo: 0, lightning: 0, wind: 0,
            isLaser: false, isMatryoshka: false, type: 'normal'
        };
        // 自定义敌人配置
        this.enemyConfig = { base: 'normal', hp: 1000, affixes: [] };
        const defaultSkill = (SKILL_DB || []).find(sk => sk.source === 'base') || (SKILL_DB || [])[0];
        this.selectedSkillId = defaultSkill ? defaultSkill.id : null;
        this._savedSkillSandboxState = null;
        this._savedTrainingLayoutState = null;
        this._trainingLayoutResizeHandler = null;
        this.stats = {
            totalDamage: 0,
            lastTotal: 0,
            dps: 0,
            startTime: 0
        };
        this.initUI();
    }

    /**
     * 动态创建 #phase-training DOM 结构（含底部控制面板和右侧边栏）
     */
    // @section:ui_canvas_setup - Canvas 尺寸与 DPI 初始化
    initUI() {
        if (document.getElementById('phase-training')) return; // 防止重复初始化
        const ui = document.createElement('div');
        ui.id = 'phase-training';
        ui.className = 'ui-overlay hidden-phase';
        ui.style.cssText = 'display: none; z-index: 400; background: transparent; pointer-events: auto;';
        ui.setAttribute('role', 'region');
        ui.setAttribute('aria-label', '训练场');

        // @section:training_responsive_styles - 训练场响应式布局样式
        const style = document.createElement('style');
        style.innerHTML = `
            #phase-training {
                position: absolute;
                inset: 0;
                display: flex;
                flex-direction: row;
                justify-content: flex-start;
                box-sizing: border-box;
                min-width: 0;
                min-height: 0;
                padding-top: 0 !important; /* 覆盖 .ui-overlay 的 70px padding-top */
                padding-bottom: 0 !important;
            }
            /* 主战斗区域（占据左侧剩余空间） */
            #train-main-area {
                flex: 1;
                position: relative;
                min-width: 0;
                display: flex;
                flex-direction: column;
            }
            /* 右侧边栏 */
            #train-sidebar {
                width: 200px;
                min-width: 200px;
                background: rgba(10, 15, 28, 0.97);
                border-left: 1px solid #1e293b;
                display: flex;
                flex-direction: column;
                z-index: 500;
                transition: width 0.25s cubic-bezier(0.4,0,0.2,1), min-width 0.25s;
                overflow: hidden;
            }
            #train-sidebar.collapsed {
                width: 32px;
                min-width: 32px;
            }
            #train-sidebar.collapsed #train-sidebar-tabs,
            #train-sidebar.collapsed #train-scenario-list,
            #train-sidebar.collapsed #train-scenario-desc,
            #train-sidebar.collapsed .train-sidebar-actions {
                display: none;
            }
            .train-sidebar-header {
                display: flex;
                align-items: center;
                justify-content: space-between;
                padding: 10px 10px 6px;
                border-bottom: 1px solid #1e293b;
                flex-shrink: 0;
            }
            .train-sidebar-tabs {
                display: flex;
                flex-wrap: wrap;
                border-bottom: 1px solid #1e293b;
                flex-shrink: 0;
            }
            .train-scat-btn {
                flex: 1 0 33.333%;
                padding: 5px 2px;
                font-size: 10px;
                font-weight: bold;
                color: #64748b;
                border-bottom: 2px solid transparent;
                /* 交互状态过渡。 */
                transition: all 0.2s;
                background: transparent;
                white-space: nowrap;
            }
            .train-scat-btn.active {
                color: #e2e8f0;
                border-bottom-color: #06b6d4;
                background: rgba(6,182,212,0.08);
            }
            .train-scenario-list {
                flex: 1;
                overflow-y: auto;
                padding: 6px;
                display: flex;
                flex-direction: column;
                gap: 3px;
            }
            .train-scenario-btn {
                display: flex;
                align-items: center;
                gap: 6px;
                padding: 6px 8px;
                border-radius: 8px;
                border: 1px solid transparent;
                background: rgba(30,41,59,0.5);
                color: #94a3b8;
                font-size: 11px;
                text-align: left;
                transition: all 0.15s;
                cursor: pointer;
                width: 100%;
            }
            .train-scenario-btn:hover {
                background: rgba(6,182,212,0.1);
                border-color: rgba(6,182,212,0.3);
                color: #e2e8f0;
            }
            .train-scenario-btn.active {
                background: rgba(6,182,212,0.15);
                border-color: #06b6d4;
                color: #cffafe;
            }
            .train-scenario-icon { font-size: 14px; flex-shrink: 0; }
            .train-scenario-name { font-size: 11px; line-height: 1.3; }
            .train-scenario-desc {
                padding: 8px 10px;
                font-size: 10px;
                color: #64748b;
                line-height: 1.5;
                border-top: 1px solid #1e293b;
                flex-shrink: 0;
                min-height: 60px;
                max-height: 90px;
                overflow-y: auto;
            }
            .train-sidebar-actions {
                padding: 8px;
                display: flex;
                flex-direction: column;
                gap: 4px;
                border-top: 1px solid #1e293b;
                flex-shrink: 0;
            }
            .train-demo-btn {
                width: 100%;
                padding: 7px;
                background: #0e7490;
                color: #cffafe;
                border-radius: 6px;
                font-size: 11px;
                font-weight: bold;
                transition: background 0.15s;
                cursor: pointer;
            }
            .train-demo-btn:hover:not(:disabled) { background: #0891b2; }
            .train-demo-btn:disabled { opacity: 0.4; cursor: not-allowed; }
            .train-reset-btn {
                width: 100%;
                padding: 5px;
                background: #1e293b;
                color: #94a3b8;
                border-radius: 6px;
                font-size: 10px;
                transition: background 0.15s;
                cursor: pointer;
            }
            .train-reset-btn:hover:not(:disabled) { background: #334155; color: #e2e8f0; }
            .train-reset-btn:disabled { opacity: 0.4; cursor: not-allowed; }
            /* 底部控制面板 */
            #train-control-panel {
                position: absolute;
                bottom: 0;
                left: 0;
                right: 0;
                background: rgba(15, 23, 42, 0.95);
                backdrop-filter: blur(12px);
                border-top: 1px solid #334155;
                transition: transform 0.3s cubic-bezier(0.4, 0, 0.2, 1);
                z-index: 500;
                display: flex;
                /* 训练场配置面板采用纵向布局。 */
                flex-direction: column;
            }
            body.pc-mode #train-control-panel {
                max-width: 100%;
                overflow: hidden;
            }
            #train-control-panel.collapsed {
                transform: translateY(calc(100% - 40px));
            }
            .train-tab-btn {
                padding: 8px 16px;
                font-size: 12px;
                font-weight: bold;
                color: #94a3b8;
                border-bottom: 2px solid transparent;
                transition: all 0.2s;
            }
            .train-tab-btn.active {
                color: #f8fafc;
                border-bottom-color: #3b82f6;
                background: rgba(59, 130, 246, 0.1);
            }
            .train-panel-content {
                display: none;
                padding: 16px;
                overflow-y: auto;
                max-height: 40vh;
            }
            .train-panel-content.active {
                display: block;
            }
            #train-toggle-main {
                background: #1e293b;
                border: 1px solid #334155;
                border-bottom: none;
                border-radius: 8px 8px 0 0;
                padding: 4px 12px;
                font-size: 10px;
                color: #94a3b8;
                position: absolute;
                top: -24px;
                left: 50%;
                transform: translateX(-50%);
                cursor: pointer;
            }
            /* 符文词条效果横幅 */
            #train-runeword-banner {
                position: absolute;
                top: 40px; /* 顶部状态栏高度 */
                left: 0;
                right: 0;
                z-index: 30;
                background: linear-gradient(135deg, rgba(15,23,42,0.97) 0%, rgba(30,27,75,0.97) 100%);
                border-bottom: 1px solid rgba(139,92,246,0.4);
                padding: 8px 16px;
                display: none;
                flex-direction: column;
                gap: 4px;
                backdrop-filter: blur(8px);
                box-shadow: 0 4px 24px rgba(139,92,246,0.15);
            }
            #train-runeword-banner.visible {
                display: flex;
            }
            .rw-banner-header {
                display: flex;
                align-items: center;
                gap: 8px;
            }
            .rw-banner-icon {
                font-size: 18px;
                line-height: 1;
            }
            .rw-banner-name {
                font-size: 13px;
                font-weight: 800;
                color: #c4b5fd;
                letter-spacing: 0.05em;
            }
            .rw-banner-level {
                font-size: 10px;
                color: #7c3aed;
                background: rgba(139,92,246,0.15);
                border: 1px solid rgba(139,92,246,0.3);
                border-radius: 4px;
                padding: 1px 6px;
                font-weight: bold;
            }
            .rw-banner-desc {
                font-size: 11px;
                color: #a5b4fc;
                line-height: 1.6;
                padding-left: 26px;
            }
            .rw-banner-params {
                display: flex;
                flex-wrap: wrap;
                gap: 4px;
                padding-left: 26px;
            }
            .rw-banner-param-tag {
                font-size: 10px;
                color: #818cf8;
                background: rgba(99,102,241,0.12);
                /* 训练场状态标签。 */
                border: 1px solid rgba(99,102,241,0.25);
                border-radius: 4px;
                padding: 1px 7px;
                font-family: monospace;
            }
            /* 子弹属性卡片：输入框 + 滑块 + 步进 */
            .train-attr-card { display:flex; flex-direction:column; gap:5px; padding:7px 8px; background:rgba(30,41,59,0.6); border:1px solid #334155; border-radius:8px; }
            .train-attr-head { display:flex; align-items:center; justify-content:space-between; gap:6px; }
            .train-attr-label { font-size:10px; font-weight:bold; color:#94a3b8; text-transform:uppercase; letter-spacing:0.03em; }
            .train-attr-num { width:58px; background:#0f172a; border:1px solid #475569; border-radius:5px; color:#22d3ee; font-family:monospace; font-size:12px; text-align:right; padding:2px 5px; -moz-appearance:textfield; }
            .train-attr-num:focus { outline:none; border-color:#06b6d4; }
            .train-attr-num::-webkit-outer-spin-button, .train-attr-num::-webkit-inner-spin-button { -webkit-appearance:none; margin:0; }
            .train-attr-range { width:100%; height:4px; accent-color:#06b6d4; cursor:pointer; }
            .train-attr-steps { display:flex; gap:4px; }
            .train-attr-step { flex:1; padding:2px 0; background:#334155; color:#cbd5e1; border-radius:4px; font-size:11px; line-height:1.4; transition:background .15s; cursor:pointer; }
            .train-attr-step:hover { background:#475569; }
            .train-attr-toggle { width:100%; padding:5px 0; border-radius:5px; font-size:11px; font-weight:bold; transition:background .15s; cursor:pointer; }
            /* 敌人配置面板 */
            .train-enemy-row { display:flex; flex-wrap:wrap; align-items:center; gap:8px; margin-bottom:10px; }
            .train-enemy-label { font-size:11px; font-weight:bold; color:#94a3b8; min-width:48px; }
            .train-enemy-select, .train-enemy-num { background:#0f172a; border:1px solid #475569; border-radius:6px; color:#e2e8f0; font-size:12px; padding:4px 8px; }
            .train-enemy-num { width:84px; font-family:monospace; color:#fca5a5; text-align:right; -moz-appearance:textfield; }
            .train-enemy-num::-webkit-outer-spin-button, .train-enemy-num::-webkit-inner-spin-button { -webkit-appearance:none; margin:0; }
            .train-enemy-range { flex:1; min-width:120px; height:4px; accent-color:#ef4444; cursor:pointer; }
            .train-affix-chip { display:inline-flex; align-items:center; justify-content:center; gap:4px; min-height:22px; padding:3px 9px; border-radius:999px; border:1px solid #475569; background:rgba(30,41,59,0.6); color:#94a3b8; font-size:11px; cursor:pointer; transition:all .15s; user-select:none; }
            .train-affix-chip-icon { width:14px; height:14px; object-fit:contain; flex:0 0 auto; filter:drop-shadow(0 0 4px rgba(103,232,249,0.22)); }
            .train-affix-chip:hover { border-color:#64748b; color:#e2e8f0; }
            .train-affix-chip.on { background:rgba(6,182,212,0.18); border-color:#06b6d4; color:#cffafe; }
            .train-affix-group-label { width:100%; font-size:10px; color:#64748b; text-transform:uppercase; letter-spacing:0.05em; margin:6px 0 2px; }
            /* 技能测试面板 */
            .train-skill-toolbar { display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:8px; margin-bottom:10px; }
            .train-skill-sp { display:flex; align-items:center; gap:6px; color:#c4b5fd; font-size:12px; font-weight:bold; }
            .train-skill-sp-pill { display:inline-flex; min-width:32px; justify-content:center; padding:2px 8px; border-radius:999px; background:rgba(124,58,237,0.22); border:1px solid rgba(167,139,250,0.35); color:#ddd6fe; font-family:monospace; }
            .train-skill-actions { display:flex; flex-wrap:wrap; gap:6px; }
            .train-skill-action { padding:6px 10px; border-radius:7px; font-size:11px; font-weight:bold; cursor:pointer; transition:background .15s, transform .15s; }
            .train-skill-action:active { transform:scale(0.97); }
            .train-skill-action.primary { background:#7c3aed; color:#f5f3ff; }
            .train-skill-action.primary:hover { background:#8b5cf6; }
            .train-skill-action.secondary { background:#1e293b; color:#cbd5e1; border:1px solid #334155; }
            .train-skill-action.secondary:hover { background:#334155; }
            .train-skill-grid { display:grid; grid-template-columns:repeat(auto-fill, minmax(170px, 1fr)); gap:8px; max-height:28vh; overflow-y:auto; padding-right:2px; }
            .train-skill-card { display:grid; grid-template-columns:30px minmax(0,1fr); gap:8px; padding:9px; border-radius:8px; border:1px solid rgba(71,85,105,0.8); background:rgba(15,23,42,0.72); color:#cbd5e1; text-align:left; cursor:pointer; transition:border-color .15s, background .15s, transform .15s; }
            .train-skill-card:hover { border-color:rgba(167,139,250,0.65); background:rgba(30,41,59,0.86); transform:translateY(-1px); }
            .train-skill-card.active { border-color:var(--skill-color, #a78bfa); box-shadow:0 0 0 1px color-mix(in srgb, var(--skill-color, #a78bfa) 40%, transparent); background:rgba(49,46,129,0.42); }
            .train-skill-icon { width:30px; height:30px; display:flex; align-items:center; justify-content:center; border-radius:7px; background:rgba(15,23,42,0.9); font-size:18px; }
            .train-skill-main { min-width:0; display:flex; flex-direction:column; gap:3px; }
            .train-skill-head { display:flex; align-items:center; justify-content:space-between; gap:6px; min-width:0; }
            .train-skill-name { color:#f8fafc; font-size:12px; font-weight:800; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
            .train-skill-cost { flex:0 0 auto; color:#fef3c7; background:rgba(245,158,11,0.15); border:1px solid rgba(245,158,11,0.25); border-radius:5px; padding:1px 5px; font-size:10px; font-family:monospace; }
            .train-skill-desc { color:#94a3b8; font-size:10px; line-height:1.45; }
            .train-skill-source { color:#64748b; font-size:10px; }
            .train-skill-current { margin-top:8px; padding:7px 9px; border-radius:8px; background:rgba(30,41,59,0.55); border:1px solid #334155; color:#a5b4fc; font-size:11px; line-height:1.5; }
            #train-combat-status-mount {
                flex: 1 1 auto;
                min-width: 0;
                max-width: 250px;
            }
            #train-combat-status-mount .combat-status-panel {
                width: 100%;
                min-height: 28px;
            }
            #pc-left-training-controls-mount #train-control-panel {
                position: static;
                inset: auto;
                width: 100%;
                max-width: none;
                max-height: none;
                margin: 0;
                transform: none;
                overflow: visible;
                background: transparent;
                border: 0;
                backdrop-filter: none;
            }
            #pc-left-training-controls-mount #train-toggle-main {
                display: none;
            }
            #pc-left-training-controls-mount .train-panel-content,
            #pc-left-training-controls-mount .train-skill-grid {
                max-height: none;
                overflow: visible;
            }
            #pc-left-training-controls-mount .train-panel-content {
                padding: 10px;
            }
            #pc-left-training-controls-mount #panel-bullet > .flex {
                flex-direction: column;
            }
            #pc-left-training-controls-mount #train-attr-grid {
                grid-template-columns: repeat(2, minmax(0, 1fr));
            }
            #pc-left-training-controls-mount #panel-bullet > .flex > .w-32 {
                width: 100%;
                min-height: 80px;
                flex-direction: row;
            }
            #pc-right-training-scenes-mount #train-sidebar {
                width: 100%;
                min-width: 0;
                height: auto;
                max-height: none;
                overflow: visible;
                border-left: 0;
                background: transparent;
            }
            #pc-right-training-scenes-mount .train-scenario-list,
            #pc-right-training-scenes-mount .train-scenario-desc {
                flex: 0 0 auto;
                max-height: none;
                overflow: visible;
            }
            @media (max-width: 1024px) {
                #phase-training {
                    flex-direction: column;
                    align-items: stretch;
                    overflow-y: auto;
                    touch-action: pan-y;
                    overscroll-behavior-y: contain;
                    -webkit-overflow-scrolling: touch;
                }
                #train-main-area {
                    flex: 0 0 auto;
                    width: 100%;
                    min-height: 100%;
                    overflow: visible;
                }
                .train-top-bar {
                    position: sticky;
                    top: 0;
                    z-index: 520;
                    flex: 0 0 44px;
                    height: 44px;
                    min-height: 44px;
                }
                #train-control-panel {
                    position: relative;
                    inset: auto;
                    flex: 0 0 auto;
                    width: 100%;
                    margin-top: auto;
                    transform: none;
                    overflow: visible;
                }
                #train-control-panel.collapsed {
                    max-height: 44px;
                    transform: none;
                    overflow: hidden;
                }
                #train-toggle-main {
                    position: static;
                    width: 100%;
                    min-height: 44px;
                    transform: none;
                    border-radius: 0;
                    touch-action: manipulation;
                }
                .train-panel-content {
                    max-height: none;
                    overflow: visible;
                }
                #train-attr-grid { grid-template-columns: repeat(2, 1fr) !important; }
                #train-sidebar,
                #train-sidebar.collapsed {
                    flex: 0 0 auto;
                    width: 100%;
                    min-width: 0;
                    max-height: none;
                    overflow: visible;
                    border-top: 1px solid #1e293b;
                    border-left: 0;
                }
                .train-scenario-list,
                .train-scenario-desc {
                    flex: 0 0 auto;
                    max-height: none;
                    overflow: visible;
                }
                .train-skill-grid {
                    grid-template-columns:1fr;
                    max-height:none;
                    overflow:visible;
                }
                .train-sidebar-header,
                .train-scat-btn,
                .train-scenario-btn,
                .train-demo-btn,
                .train-reset-btn,
                .train-tab-btn,
                .train-skill-action {
                    min-height: 44px;
                    touch-action: manipulation;
                }
                #train-simulation-label,
                #train-stats {
                    display: none;
                }
                #train-combat-status-mount {
                    max-width: none;
                }
            }
            @media (prefers-reduced-motion: reduce) {
                #phase-training *,
                #pc-left-training *,
                #pc-right-training * {
                    animation-duration: 0.01ms;
                    animation-iteration-count: 1;
                    transition-duration: 0.01ms;
                    scroll-behavior: auto;
                }
            }
        `;
        document.head.appendChild(style);

        // @section:training_accessible_markup - 训练场可达控制结构
        ui.innerHTML = `
                <!-- 左侧主战斗区域 -->
            <div id="train-main-area">
                <!-- 顶部状态栏 -->
                <div class="train-top-bar absolute top-0 left-0 right-0 h-10 bg-slate-900/80 backdrop-blur-md border-b border-slate-800 flex items-center justify-between gap-2 px-2 z-20">
                    <div id="train-simulation-label" class="text-slate-400 text-[10px] uppercase tracking-wider flex items-center gap-2">
                        <span class="w-2 h-2 rounded-full bg-red-500 animate-pulse"></span>
                        战斗模拟
                    </div>
                    <div id="train-combat-status-mount"></div>
                    <div id="train-stats" class="text-amber-400 font-mono text-xs">DPS: 0 | TOTAL: 0</div>
                    <button id="train-exit-button" type="button" onclick="game.trainingGround.exit()" aria-label="退出训练场" class="min-w-11 min-h-11 flex items-center justify-center text-slate-300 hover:text-white text-sm touch-manipulation">退出</button>
                </div>
                <!-- 符文词条效果横幅 -->
                <div id="train-runeword-banner">
                    <div class="rw-banner-header">
                        <span class="rw-banner-icon" id="rw-banner-icon"></span>
                        <span class="rw-banner-name" id="rw-banner-name"></span>
                        <span class="rw-banner-level" id="rw-banner-level"></span>
                    </div>
                    <div class="rw-banner-desc" id="rw-banner-desc"></div>
                    <div class="rw-banner-params" id="rw-banner-params"></div>
                </div>
                <!-- 快捷操作按钮 (仅在面板收起时显示) -->
                <div id="train-quick-actions" class="absolute bottom-12 left-1/2 -translate-x-1/2 flex gap-4 z-[450] transition-opacity duration-300">
                    <button type="button" onclick="game.trainingGround.fireBullet()" aria-label="发射测试子弹" class="w-12 h-12 rounded-full bg-indigo-600/80 backdrop-blur-md border border-indigo-400/50 text-white shadow-lg shadow-indigo-500/20 flex items-center justify-center active:scale-90 transition-transform">
                        <span class="text-xl">🔥</span>
                    </button>
                    <button type="button" onclick="game.trainingGround.spawnCustomEnemy()" aria-label="召唤测试敌人" class="w-12 h-12 rounded-full bg-red-600/80 backdrop-blur-md border border-red-400/50 text-white shadow-lg shadow-red-500/20 flex items-center justify-center active:scale-90 transition-transform">
                        <span class="text-xl">👾</span>
                    </button>
                    <button type="button" onclick="game.trainingGround.activateSkillForTest()" aria-label="释放测试技能" class="w-12 h-12 rounded-full bg-violet-600/80 backdrop-blur-md border border-violet-300/50 text-white shadow-lg shadow-violet-500/20 flex items-center justify-center active:scale-90 transition-transform">
                        <span class="text-xl">✨</span>
                    </button>
                </div>
                <!-- 底部控制面板 -->
                <span id="train-control-home" hidden aria-hidden="true"></span>
                <div id="train-control-panel" class="collapsed">
                    <button id="train-toggle-main" type="button" onclick="game.trainingGround.toggleMainPanel()" aria-expanded="false">▲ 展开配置</button>
                    <div class="flex border-b border-slate-700 bg-slate-900/50">
                        <button type="button" onclick="game.trainingGround.switchTab('bullet')" id="tab-btn-bullet" class="train-tab-btn active">子弹编辑</button>
                        <button type="button" onclick="game.trainingGround.switchTab('enemy')" id="tab-btn-enemy" class="train-tab-btn">敌人配置</button>
                        <button type="button" onclick="game.trainingGround.switchTab('skill')" id="tab-btn-skill" class="train-tab-btn">技能测试</button>
                    </div>
                    <!-- 子弹编辑面板 -->
                    <div id="panel-bullet" class="train-panel-content active">
                        <div class="flex flex-col md:flex-row gap-4">
                            <div class="flex-1">
                                <div id="train-attr-grid" class="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-5 gap-2"></div>
                            </div>
                            <div class="hidden md:flex w-32 shrink-0 flex-col gap-2">
                                <button onclick="game.trainingGround.fireBullet()" class="flex-1 bg-indigo-600 hover:bg-indigo-500 text-white rounded-lg font-bold flex flex-col items-center justify-center transition-all active:scale-95">
                                    <span class="text-xl">🔥</span>
                                    <span class="text-sm">发射测试</span>
                                </button>
                                <button onclick="game.trainingGround.resetBullet()" class="py-1 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-lg text-[10px]">重置配方</button>
                            </div>
                        </div>
                        <div id="train-bullet-preview" class="mt-2"></div>
                    </div>
                    <!-- 敌人配置面板 -->
                    <div id="panel-enemy" class="train-panel-content">
                        <div id="train-enemy-config"></div>
                        <div class="flex gap-2 flex-wrap mt-3">
                            <button onclick="game.trainingGround.spawnCustomEnemy()" class="py-2 px-4 bg-red-600 hover:bg-red-500 text-white rounded font-bold transition-colors text-sm">召唤敌人</button>
                            <button onclick="game.trainingGround.clearEnemies()" class="py-2 px-4 bg-slate-700 hover:bg-slate-600 text-white rounded font-bold transition-colors text-sm">清空</button>
                            <button onclick="game.phase_enemy_startLogic()" class="py-2 px-4 bg-amber-600 hover:bg-amber-500 text-white rounded font-bold transition-colors text-sm">触发敌人行动</button>
                        </div>
                    </div>
                    <!-- 技能测试面板 -->
                    <div id="panel-skill" class="train-panel-content">
                        <div id="train-skill-controls"></div>
                    </div>
                </div>
                <span id="train-sidebar-home" hidden aria-hidden="true"></span>
            </div>
        `;
        const gameContainer = document.getElementById('game-container');
        if (!gameContainer) return;
        gameContainer.appendChild(ui);
        this.initSidebar();
        this.renderAttributeControls();
        this.updateBulletPreview();
        this.renderEnemyControls();
        this.renderSkillControls();
    }

    clearEnemies() {
        // [持续特效残留修复] 清空敌人前先销毁其燃烧/电弧/毒液/风场等持续特效，防止 PixiJS Sprite 残留
        pixiCleanupAllEffects(this.game);
        this.game.enemies = [];
        this.game.projectiles = [];
        this.game.particles = [];
        if (this.game.particleCounts) { for (const k in this.game.particleCounts) this.game.particleCounts[k] = 0; }
    }

    // 子弹数值属性的滑块范围 / 步进 / 中文标签（输入框可超出 max 手动填入）
    static get BULLET_ATTR_META() {
        return {
            damage:    { label: '伤害',  max: 1000, step: 5,  big: 50 },
            bounce:    { label: '弹跳',  max: 30,   step: 1,  big: 5 },
            pierce:    { label: '穿透',  max: 30,   step: 1,  big: 5 },
            scatter:   { label: '分裂',  max: 30,   step: 1,  big: 5 },
            multicast: { label: '连射',  max: 20,   step: 1,  big: 5 },
            pyro:      { label: '火焰',  max: 1000, step: 10, big: 100 },
            cryo:      { label: '冰冻',  max: 1000, step: 10, big: 100 },
            lightning: { label: '闪电',  max: 1000, step: 10, big: 100 },
            wind:      { label: '风',    max: 30,   step: 1,  big: 5 },
            venom:     { label: '毒',    max: 30,   step: 1,  big: 5 },
            laser:     { label: '激光',  max: 30,   step: 1,  big: 5 },
        };
    }

    /**
     * 精确设置子弹属性数值（输入框 onchange / 滑块 oninput / 步进按钮调用）。
     * 轻量同步成对控件，不整表重建，避免拖动滑块时被打断。
     */
    setBullet(key, rawVal, opts = {}) {
        const cur = this.bulletConfig[key];
        if (typeof cur === 'boolean') {
            this.bulletConfig[key] = (typeof rawVal === 'boolean') ? rawVal : !cur;
        } else {
            let v = Math.round(Number(rawVal));
            if (!isFinite(v)) v = 0;
            this.bulletConfig[key] = Math.max(0, v);
        }
        const v = this.bulletConfig[key];
        const numEl = document.getElementById(`train-attr-num-${key}`);
        const rangeEl = document.getElementById(`train-attr-range-${key}`);
        // 不覆盖用户正在输入的输入框
        if (numEl && document.activeElement !== numEl) numEl.value = v;
        if (rangeEl) rangeEl.value = Math.min(v, Number(rangeEl.max) || v);
        this.updateBulletPreview();
        // [修复] 修改连射时同步更新 HUD
        if (key === 'multicast') {
            eventBus.emit(EVENT_TYPES.UI_MULTICAST_UPDATE, { total: 1 + (this.bulletConfig.multicast || 0), bonusAmount: 0 });
        }
        if (opts.rerender) this.renderAttributeControls();
    }

    adjustBullet(key, delta) {
        if (typeof this.bulletConfig[key] === 'boolean') {
            this.bulletConfig[key] = !this.bulletConfig[key];
            this.renderAttributeControls();
            this.updateBulletPreview();
        } else {
            this.setBullet(key, (this.bulletConfig[key] || 0) + delta);
        }
    }

    renderAttributeControls() {
        const container = document.getElementById('train-attr-grid');
        if (!container) return;
        container.innerHTML = '';
        
        const META = TrainingGround.BULLET_ATTR_META;

        Object.entries(this.bulletConfig).forEach(([key, val]) => {
            const item = document.createElement('div');
            item.className = 'train-attr-card';

            // 布尔属性（isLaser / isMatryoshka）：[v9] 仅开发态 (?dev=1 或 CONFIG.debug) 显示裸调试开关
            if (typeof val === 'boolean') {
                const isDevMode = CONFIG.debug === true || (typeof location !== 'undefined' && location.search.includes('dev=1'));
                if (!isDevMode) return;
                item.innerHTML = `
                    <div class="train-attr-head">
                        <span class="train-attr-label">${key}</span>
                        <span class="text-xs font-mono ${val ? 'text-emerald-400' : 'text-slate-500'}">${val ? 'ON' : 'OFF'}</span>
                    </div>
                    <button onclick="game.trainingGround.adjustBullet('${key}', 0)" class="train-attr-toggle ${val ? 'bg-emerald-600 text-white' : 'bg-slate-700 text-slate-300'}">TOGGLE</button>
                `;
                container.appendChild(item);
                return;
            }

            // 非数值（如 type 字符串）：只展示
            if (typeof val !== 'number') {
                item.innerHTML = `
                    <div class="train-attr-head">
                        <span class="train-attr-label">${key}</span>
                        <span class="text-xs font-mono text-slate-400">${val}</span>
                    </div>`;
                container.appendChild(item);
                return;
            }

            // 数值属性：输入框 + 滑块 + 步进
            const meta = META[key] || { label: key, max: 100, step: 1, big: 10 };
            const sliderMax = Math.max(meta.max, val);
            item.innerHTML = `
                <div class="train-attr-head">
                    <span class="train-attr-label">${meta.label}<span class="text-slate-600 lowercase ml-1">${key}</span></span>
                    <input id="train-attr-num-${key}" type="number" min="0" value="${val}"
                        onchange="game.trainingGround.setBullet('${key}', this.value)"
                        onfocus="this.select()"
                        class="train-attr-num">
                </div>
                <input id="train-attr-range-${key}" type="range" min="0" max="${sliderMax}" step="${meta.step}" value="${Math.min(val, sliderMax)}"
                    oninput="game.trainingGround.setBullet('${key}', this.value)"
                    class="train-attr-range">
                <div class="train-attr-steps">
                    <button class="train-attr-step" onclick="game.trainingGround.setBullet('${key}', 0)">0</button>
                    <button class="train-attr-step" onclick="game.trainingGround.adjustBullet('${key}', ${-meta.step})">−${meta.step}</button>
                    <button class="train-attr-step" onclick="game.trainingGround.adjustBullet('${key}', ${meta.step})">+${meta.step}</button>
                    <button class="train-attr-step" onclick="game.trainingGround.adjustBullet('${key}', ${meta.big})">+${meta.big}</button>
                </div>
            `;
            container.appendChild(item);
        });
    }

    // ── 自定义敌人面板（基座 / 血量 / 词缀）────────────────────────────
    // 词缀分组（id 与 enemy.js 中 affixes.includes 判定一致）
    static get ENEMY_AFFIX_OPTIONS() {
        return [
            { label: '防御', items: [
                { id: 'shield', name: '护盾' },
                { id: 'radiantAegis', name: '流彩护盾' },
                { id: 'energyArmor', name: '蓄能甲' },
                { id: 'phaseShield', name: '相位护盾' },
                { id: 'livingArmor', name: '活体护甲' },
                { id: 'deflectShell', name: '偏折壳' },
                { id: 'lowDamageImmune', name: '低伤免疫' },
                { id: 'overloadReactor', name: '过量反应炉' },
            ] },
            { label: '行为', items: [
                { id: 'regen', name: '再生' },
                { id: 'healer', name: '治愈' },
                { id: 'haste', name: '极速' },
                { id: 'clone', name: '增殖' },
                { id: 'jump', name: '跳跃' },
                { id: 'berserk', name: '狂暴' },
                { id: 'siegeBreaker', name: '撞城者' },
                { id: 'armorSpore', name: '护甲孢子' },
            ] },
            { label: '基底专属', items: [
                { id: 'heavyArmor', name: '重装' },
                { id: 'devour', name: '吞噬' },
                { id: 'deflectionWard', name: '偏折屏障' },
                { id: 'echoRelay', name: '回响中继' },
                { id: 'prism', name: '折光' },
                { id: 'hive', name: '孵化' },
                { id: 'siege', name: '破阵' },
                { id: 'carrier', name: '铸巢母架' },
                { id: 'gravityWell', name: '引力井' },
            ] },
            { label: '符文', items: [
                { id: 'runeBearer', name: '通用符文掉落' },
                { id: 'adaptiveRune', name: '自适应符文' },
            ] },
        ];
    }

    renderEnemyControls() {
        const container = document.getElementById('train-enemy-config');
        if (!container) return;
        const cfg = this.enemyConfig;

        const bases = [{ id: 'normal', name: '普通方块', footprint: '1×1' }]
            .concat(ENEMY_V2_METADATA.map(m => ({ id: m.id, name: m.name, footprint: m.footprint })));
        const baseOpts = bases.map(b =>
            `<option value="${b.id}" ${b.id === cfg.base ? 'selected' : ''}>${b.footprint} ${b.name}</option>`
        ).join('');

        const hp = cfg.hp;
        const hpMax = Math.max(20000, hp);

        const groups = TrainingGround.ENEMY_AFFIX_OPTIONS.map(g => {
            const chips = g.items.map(it => {
                const on = cfg.affixes.includes(it.id);
                const iconSrc = getEnemyAffixIconSrc(it.id);
                const iconHtml = iconSrc ? `<img class="train-affix-chip-icon" src="${iconSrc}" alt="">` : '';
                return `<button class="train-affix-chip ${on ? 'on' : ''}" onclick="game.trainingGround.toggleEnemyAffix('${it.id}')">${iconHtml}<span>${it.name}</span></button>`;
            }).join('');
            return `<div class="train-affix-group-label">${g.label}</div><div class="flex flex-wrap gap-1 mb-1">${chips}</div>`;
        }).join('');

        container.innerHTML = `
            <div class="train-enemy-row">
                <span class="train-enemy-label">基座</span>
                <select class="train-enemy-select" onchange="game.trainingGround.setEnemyBase(this.value)">${baseOpts}</select>
            </div>
            <div class="train-attr-card mt-2">
                <div class="train-attr-head">
                    <span class="train-attr-label">血量<span class="text-slate-600 lowercase ml-1">hp</span></span>
                    <input id="train-enemy-hp-num" type="number" min="1" value="${hp}"
                        onchange="game.trainingGround.setEnemyHp(this.value)" onfocus="this.select()" class="train-attr-num">
                </div>
                <input id="train-enemy-hp-range" type="range" min="1" max="${hpMax}" step="50" value="${Math.min(hp, hpMax)}"
                    oninput="game.trainingGround.setEnemyHp(this.value)" class="train-attr-range">
                <div class="train-attr-steps">
                    <button class="train-attr-step" onclick="game.trainingGround.setEnemyHp(100)">100</button>
                    <button class="train-attr-step" onclick="game.trainingGround.adjustEnemyHp(-100)">−100</button>
                    <button class="train-attr-step" onclick="game.trainingGround.adjustEnemyHp(100)">+100</button>
                    <button class="train-attr-step" onclick="game.trainingGround.adjustEnemyHp(1000)">+1000</button>
                </div>
            </div>
            <div class="mt-2">
                <div class="flex items-center justify-between mb-1">
                    <span class="train-enemy-label">词缀</span>
                    <button class="train-affix-chip" onclick="game.trainingGround.clearEnemyAffixes()">清空词缀</button>
                </div>
                ${groups}
            </div>
        `;
    }

    getSkillTestMaxSP() {
        const configured = Number(CONFIG.gameplay?.maxSkillPoints ?? 3);
        return Math.max(0, Number.isFinite(configured) ? configured : 3);
    }

    getSelectedSkill() {
        const skills = SKILL_DB || [];
        return skills.find(sk => sk.id === this.selectedSkillId) || skills.find(sk => sk.source === 'base') || skills[0] || null;
    }

    _getSkillSourceLabel(source) {
        return {
            base: '基础',
            runeword: '词条',
            relic: '遗物',
            shop: '商店'
        }[source] || '技能';
    }

    renderSkillControls() {
        const container = document.getElementById('train-skill-controls');
        if (!container) return;
        const skills = SKILL_DB || [];
        const selected = this.getSelectedSkill();
        if (selected && selected.id !== this.selectedSkillId) this.selectedSkillId = selected.id;
        const maxSP = this.getSkillTestMaxSP();
        const currentSP = Math.max(0, Math.min(maxSP, Number(this.game.skillPoints) || 0));
        const esc = (value) => String(value ?? '')
            .replaceAll('&', '&amp;')
            .replaceAll('<', '&lt;')
            .replaceAll('>', '&gt;')
            .replaceAll('"', '&quot;')
            .replaceAll("'", '&#39;');

        const cards = skills.map(sk => {
            const active = selected && sk.id === selected.id;
            const color = sk.color || '#a78bfa';
            return `
                <button class="train-skill-card ${active ? 'active' : ''}" style="--skill-color:${esc(color)}" onclick="game.trainingGround.selectSkill('${esc(sk.id)}')">
                    <span class="train-skill-icon" style="color:${esc(color)}">${esc(sk.icon || '✦')}</span>
                    <span class="train-skill-main">
                        <span class="train-skill-head">
                            <span class="train-skill-name">${esc(sk.name)}</span>
                            <span class="train-skill-cost">${Number(sk.cost) || 0} SP</span>
                        </span>
                        <span class="train-skill-desc">${esc(sk.desc || '')}</span>
                        <span class="train-skill-source">${this._getSkillSourceLabel(sk.source)}</span>
                    </span>
                </button>
            `;
        }).join('');
        const currentSkillLine = selected
            ? `${esc(selected.icon || '✦')} ${esc(selected.name)} · ${Number(selected.cost) || 0} SP · ${esc(this._getSkillSourceLabel(selected.source))}`
            : '无可用技能';
        const currentSkillDesc = selected ? `<br>${esc(selected.desc || '')}` : '';

        container.innerHTML = `
            <div class="train-skill-toolbar">
                <div class="train-skill-sp">
                    <span>SP</span>
                    <span class="train-skill-sp-pill">${currentSP}/${maxSP}</span>
                </div>
                <div class="train-skill-actions">
                    <button class="train-skill-action secondary" onclick="game.trainingGround.adjustSkillPoints(-1)">-1 SP</button>
                    <button class="train-skill-action secondary" onclick="game.trainingGround.adjustSkillPoints(1)">+1 SP</button>
                    <button class="train-skill-action secondary" onclick="game.trainingGround.refillSkillPoints()">补满 SP</button>
                    <button class="train-skill-action primary" onclick="game.trainingGround.activateSkillForTest()">释放当前</button>
                </div>
            </div>
            <div class="train-skill-grid">${cards}</div>
            <div class="train-skill-current">
                当前：${currentSkillLine}
                ${currentSkillDesc}
            </div>
        `;
    }

    selectSkill(skillId) {
        const skill = (SKILL_DB || []).find(sk => sk.id === skillId);
        if (!skill) return;
        this.selectedSkillId = skill.id;
        this._syncSkillTestLoadout(skill.id);
        this.renderSkillControls();
    }

    setSkillPoints(rawVal) {
        const maxSP = this.getSkillTestMaxSP();
        let value = Math.round(Number(rawVal));
        if (!Number.isFinite(value)) value = 0;
        this.game.skillPoints = Math.max(0, Math.min(maxSP, value));
        this.game.ui?.updateSkillPoints?.(this.game.skillPoints);
        this.game.ui?.updateSkillBar?.(this.game.skillPoints, this.game.activeSkills || []);
        this.renderSkillControls();
    }

    adjustSkillPoints(delta) {
        this.setSkillPoints((this.game.skillPoints || 0) + delta);
    }

    refillSkillPoints() {
        this.setSkillPoints(this.getSkillTestMaxSP());
    }

    _syncSkillTestLoadout(skillId = this.selectedSkillId, opts = {}) {
        const skill = (SKILL_DB || []).find(sk => sk.id === skillId) || this.getSelectedSkill();
        if (!skill) return null;
        const maxSP = this.getSkillTestMaxSP();
        this.selectedSkillId = skill.id;
        this.game.unlockedSkills = (SKILL_DB || []).slice();
        this.game.equippedSkillIds = [skill.id];
        this.game.activeSkills = [skill];
        if (opts.ensureSp && (this.game.skillPoints || 0) < skill.cost) {
            this.game.skillPoints = Math.min(maxSP, Math.max(0, Number(skill.cost) || 0));
        }
        this.game.ui?.updateSkillPoints?.(this.game.skillPoints || 0);
        this.game.ui?.updateSkillBar?.(this.game.skillPoints || 0, this.game.activeSkills);
        return skill;
    }

    _prepareSkillTestAmmo() {
        if (!Array.isArray(this.game.ammoQueue) || this.game.ammoQueue.length === 0) {
            this.game.ammoQueue = [{ ...this.bulletConfig }];
        }
        if (typeof this.game.ui_updateAmmoUI === 'function') this.game.ui_updateAmmoUI();
    }

    activateSkillForTest(skillId = this.selectedSkillId) {
        const skill = this._syncSkillTestLoadout(skillId, { ensureSp: true });
        if (!skill || typeof this.game.combat_activateSkill !== 'function') return false;
        if (!Array.isArray(this.game.enemies) || this.game.enemies.filter(e => e.active).length === 0) {
            setupSkillTrainingTargets(this.game);
        }
        this._prepareSkillTestAmmo();

        const prevPhase = this.game.phase;
        const prevCurrentPhase = this.game.currentPhase;
        const prevEnemyTurn = this.game.isEnemyTurn;
        this.game.phase = 'combat';
        this.game.currentPhase = 'combat';
        this.game.isEnemyTurn = false;
        if (this.stats.startTime === 0) this.stats.startTime = Date.now();

        try {
            this.game.combat_activateSkill(skill);
        } catch (e) {
            console.warn('[TrainingGround] activateSkillForTest error:', e);
            return false;
        } finally {
            this.game.phase = prevPhase;
            this.game.currentPhase = prevCurrentPhase;
            this.game.isEnemyTurn = prevEnemyTurn;
            this.game.ui?.updateSkillBar?.(this.game.skillPoints || 0, this.game.activeSkills || []);
            const sharedSkillBar = document.getElementById('skill-bar');
            if (sharedSkillBar && this.active) sharedSkillBar.style.display = 'none';
            this.renderSkillControls();
        }
        return true;
    }

    _captureSkillSandboxState() {
        if (this._savedSkillSandboxState) return;
        const game = this.game;
        this._savedSkillSandboxState = {
            skillPoints: game.skillPoints || 0,
            activeSkills: Array.isArray(game.activeSkills) ? game.activeSkills.slice() : [],
            unlockedSkills: Array.isArray(game.unlockedSkills) ? game.unlockedSkills.slice() : [],
            equippedSkillIds: Array.isArray(game.equippedSkillIds) ? game.equippedSkillIds.slice() : [],
            seenSkillIds: game._seenSkillIds instanceof Set ? new Set(game._seenSkillIds) : null,
            ammoQueue: Array.isArray(game.ammoQueue) ? game.ammoQueue.map(item => ({ ...item })) : [],
            activeRunewordEffects: { ...(game.activeRunewordEffects || {}) },
            activeRunewordStats: { ...(game.activeRunewordStats || {}) },
            activeElementResonances: { ...(game.activeElementResonances || {}) },
            skillChargeActualValue: game.skillChargeActualValue || 0,
            skillChargeTempValue: game.skillChargeTempValue || 0,
            skillChargeLevel: game.skillChargeLevel || 0,
            round: game.round,
            gameOver: game.gameOver,
            playerShield: game.playerShield,
            runFragments: game.runFragments
        };
    }

    _restoreSkillSandboxState() {
        const saved = this._savedSkillSandboxState;
        if (!saved) return;
        const game = this.game;
        game.skillPoints = saved.skillPoints;
        game.activeSkills = saved.activeSkills;
        game.unlockedSkills = saved.unlockedSkills;
        game.equippedSkillIds = saved.equippedSkillIds;
        game._seenSkillIds = saved.seenSkillIds;
        game.ammoQueue = saved.ammoQueue;
        game.activeRunewordEffects = saved.activeRunewordEffects;
        game.activeRunewordStats = saved.activeRunewordStats;
        game.activeElementResonances = saved.activeElementResonances;
        game.skillChargeActualValue = saved.skillChargeActualValue;
        game.skillChargeTempValue = saved.skillChargeTempValue;
        game.skillChargeLevel = saved.skillChargeLevel;
        game.round = saved.round;
        game.gameOver = saved.gameOver;
        game.playerShield = saved.playerShield;
        game.runFragments = saved.runFragments;
        game.ui?.updateSkillPoints?.(game.skillPoints || 0);
        game.ui?.updateSkillBar?.(game.skillPoints || 0, game.activeSkills || []);
        this._savedSkillSandboxState = null;
    }

    // 切换基座：自动套用该基座的推荐血量与专属词条（仍可手动微调）
    setEnemyBase(id) {
        this.enemyConfig.base = id;
        const meta = ENEMY_V2_BY_ID[id];
        if (meta) {
            this.enemyConfig.hp = Math.round(1000 * (meta.hpMult || 1));
            this.enemyConfig.affixes = (meta.affixes || []).slice();
        } else {
            this.enemyConfig.hp = 1000;
            this.enemyConfig.affixes = [];
        }
        this.renderEnemyControls();
    }

    setEnemyHp(rawVal) {
        let v = Math.round(Number(rawVal));
        if (!isFinite(v)) v = 1;
        this.enemyConfig.hp = Math.max(1, v);
        const val = this.enemyConfig.hp;
        const numEl = document.getElementById('train-enemy-hp-num');
        const rangeEl = document.getElementById('train-enemy-hp-range');
        if (numEl && document.activeElement !== numEl) numEl.value = val;
        if (rangeEl) rangeEl.value = Math.min(val, Number(rangeEl.max) || val);
    }

    adjustEnemyHp(delta) {
        this.setEnemyHp((this.enemyConfig.hp || 0) + delta);
    }

    toggleEnemyAffix(id) {
        const arr = this.enemyConfig.affixes;
        const i = arr.indexOf(id);
        if (i >= 0) arr.splice(i, 1); else arr.push(id);
        this.renderEnemyControls();
    }

    clearEnemyAffixes() {
        this.enemyConfig.affixes = [];
        this.renderEnemyControls();
    }

    // 按勾选的词缀做最小必要初始化（口径对齐 spawn_system / 验收场景）
    _initCustomEnemyAffixes(e, hp) {
        const afx = (typeof CONFIG !== 'undefined' && CONFIG.balance && CONFIG.balance.affixes) || {};
        const A = e.affixes || [];
        if (A.includes('shield')) e.shieldCharges = 1 + (this.game.round || 0);
        if (A.includes('radiantAegis') && typeof e._initRadiantAegis === 'function') e._initRadiantAegis();
        if (A.includes('phaseShield')) {
            e.shieldCharges = Math.max(e.shieldCharges || 0, 4);
            e.phaseShieldDisabledThisTurn = false;
        }
        if (A.includes('energyArmor')) e.energyArmorShield = Math.max(70, Math.floor(hp * 0.3));
        if (A.includes('overloadReactor')) {
            e._overloadDamageThisTurn = e.maxHp;
            e._overloadBonusThisTurn = 3;
        }
        if (A.includes('livingArmor')) {
            const max = Math.max(50, Math.floor(hp * 0.5));
            e.livingArmorMax = max;
            e.livingArmorHp = max;
            e.livingArmorBaseMax = max;
            e.livingArmorStacked = false;
            e.livingArmorBroken = false;
        }
        if (A.includes('deflectionWard')) {
            const pct = afx.deflectionWardBarrierPct || 0.10;
            e.wardBarrierMax = Math.max(1, Math.floor(hp * pct));
            e.wardBarrier = e.wardBarrierMax;
            e.wardBrokenThisTurn = false;
        }
        if (A.includes('hive')) e._hiveCooldown = afx.hiveSpawnInterval || 2;
        if (A.includes('carrier')) e._carrierCooldown = afx.carrierSpawnInterval || 1;
    }

    // 按当前 enemyConfig 生成一个自定义敌人
    spawnCustomEnemy() {
        const game = this.game;
        const cfg = this.enemyConfig;
        const w = game.enemyWidth;
        const h = game.enemyHeight;
        const top = game.combatGridTopY;

        const meta = ENEMY_V2_BY_ID[cfg.base];
        const cols = meta ? meta.cols : 1;
        const rows = meta ? meta.rows : 1;
        const hp = Math.max(1, Math.round(cfg.hp || 1));
        const affixes = (cfg.affixes || []).slice();

        const totalCols = (typeof CONFIG !== 'undefined' && CONFIG.gameplay && CONFIG.gameplay.enemyCols) || 6;
        const startCol = Math.floor(Math.random() * Math.max(1, totalCols - cols + 1));
        const baseRow = 1;
        const centerX = (startCol + (cols - 1) / 2) * w + w / 2;
        const centerY = top + (baseRow + (rows - 1) / 2) * h;

        const type = (meta || affixes.length > 0) ? 'elite' : 'normal';
        const e = new Enemy(centerX, centerY, w * cols, h * rows, hp, hp, type, affixes);
        e.dropTargetY = e.pos.y;

        if (meta) {
            e.baseArchetype = meta.baseArchetype;
            e.gridCols = cols;
            e.gridRows = rows;
            if (cols >= 2) e.isWideEnemy = true;
        }

        this._initCustomEnemyAffixes(e, hp);

        if (meta && typeof game.spawn_applyArchetypeShape === 'function') {
            game.spawn_applyArchetypeShape(e, meta.baseArchetype);
        } else if (!meta && affixes.length > 0 && typeof game.spawn_applyMinionShape === 'function') {
            game.spawn_applyMinionShape(e);
        }
        if (typeof e.initSprite === 'function') e.initSprite();

        game.enemies.push(e);
        return e;
    }

    updateBulletPreview() {
        const preview = document.getElementById('train-bullet-preview');
        if (!preview) return;
        const cfg = this.bulletConfig;
        preview.innerHTML = `
            <div class="flex flex-wrap gap-1">
                <span class="px-1.5 py-0.5 rounded bg-purple-500/20 text-purple-400 text-[10px] border border-purple-500/30">⚔️ ATK ${cfg.damage}</span>
                ${cfg.bounce > 0 ? `<span class="px-1.5 py-0.5 rounded bg-green-500/20 text-green-400 text-[10px] border border-green-500/30">⤴️ BNC ${cfg.bounce}</span>` : ''}
                ${cfg.pierce > 0 ? `<span class="px-1.5 py-0.5 rounded bg-red-500/20 text-red-400 text-[10px] border border-red-500/30">↗️ PRC ${cfg.pierce}</span>` : ''}
                ${cfg.scatter > 0 ? `<span class="px-1.5 py-0.5 rounded bg-yellow-500/20 text-yellow-400 text-[10px] border border-yellow-500/30">🔱 SCT ${cfg.scatter}</span>` : ''}
                ${cfg.pyro > 0 ? `<span class="px-1.5 py-0.5 rounded bg-orange-500/20 text-orange-400 text-[10px] border border-orange-500/30">🔥 PYRO ${cfg.pyro}</span>` : ''}
                ${cfg.cryo > 0 ? `<span class="px-1.5 py-0.5 rounded bg-cyan-500/20 text-cyan-400 text-[10px] border border-cyan-500/30">❄️ CRYO ${cfg.cryo}</span>` : ''}
                ${cfg.lightning > 0 ? `<span class="px-1.5 py-0.5 rounded bg-blue-500/20 text-blue-400 text-[10px] border border-blue-500/30">⚡ LGT ${cfg.lightning}</span>` : ''}
                ${cfg.multicast > 0 ? `<span class="px-1.5 py-0.5 rounded bg-slate-500/20 text-slate-300 text-[10px] border border-slate-500/30">🔗 MULTI ${cfg.multicast}</span>` : ''}
                ${cfg.isLaser ? `<span class="px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-400 text-[10px] border border-emerald-500/30">🔦 LASER</span>` : ''}
            </div>
        `;
    }

    // ── 场景化配置方法 ────────────────────────────────────────────

    /**
     * 初始化右侧边栏 DOM（由 initUI 调用）
     */
    initSidebar() {
        const sidebar = document.createElement('div');
        sidebar.id = 'train-sidebar';
        sidebar.setAttribute('role', 'complementary');
        sidebar.setAttribute('aria-label', '训练场场景配置');
        sidebar.innerHTML = `
            <!-- 侧边栏标题 -->
            <div class="train-sidebar-header">
                <span class="text-xs font-bold tracking-widest text-cyan-400 uppercase">场景配置</span>
                <button id="train-sidebar-toggle" type="button" onclick="game.trainingGround.toggleSidebar()" title="收起场景配置" aria-label="收起场景配置" aria-expanded="true" class="min-w-11 min-h-11 flex items-center justify-center text-slate-400 hover:text-slate-200 text-xs transition-colors">◀</button>
            </div>
            <!-- 分类 Tab -->
            <div class="train-sidebar-tabs" id="train-sidebar-tabs">
                <button type="button" onclick="game.trainingGround.switchCategory('enemy')" id="scat-btn-enemy" class="train-scat-btn active">敌人</button>
                <button type="button" onclick="game.trainingGround.switchCategory('attribute')" id="scat-btn-attribute" class="train-scat-btn">属性</button>
                <button type="button" onclick="game.trainingGround.switchCategory('boss')" id="scat-btn-boss" class="train-scat-btn">首领</button>
                <button type="button" onclick="game.trainingGround.switchCategory('skill')" id="scat-btn-skill" class="train-scat-btn">技能</button>
                <button type="button" onclick="game.trainingGround.switchCategory('runeword')" id="scat-btn-runeword" class="train-scat-btn">符文</button>
                <button type="button" onclick="game.trainingGround.switchCategory('resonance')" id="scat-btn-resonance" class="train-scat-btn" title="属性共鸣 1/2/3 阶验证">共鸣</button>
                <button type="button" onclick="game.trainingGround.switchCategory('relic')" id="scat-btn-relic" class="train-scat-btn">遗物</button>
                ${(CONFIG.debug === true || (typeof location !== 'undefined' && location.search.includes('dev=1')))
                    ? `<button type="button" onclick="game.trainingGround.switchCategory('v2matrix')" id="scat-btn-v2matrix" class="train-scat-btn" title="敌人视觉 V2 基底矩阵">V2</button>
                <button type="button" onclick="game.trainingGround.switchCategory('enemy_v2')" id="scat-btn-enemy_v2" class="train-scat-btn" title="敌人 V2 美术验收场景">验收</button>`
                    : ''}
            </div>
            <!-- 场景列表 -->
            <div id="train-scenario-list" class="train-scenario-list"></div>
            <!-- 场景说明 -->
            <div id="train-scenario-desc" class="train-scenario-desc">← 选择一个场景开始演示</div>
            <!-- 操作按钮 -->
            <div class="train-sidebar-actions">
                <button type="button" onclick="game.trainingGround.triggerScenarioAction()" id="train-demo-btn" class="train-demo-btn" disabled>▶ 触发演示</button>
                <button type="button" onclick="game.trainingGround.resetCurrentScenario()" id="train-reset-btn" class="train-reset-btn" disabled>⟳ 重置场景</button>
            </div>
        `;
        document.getElementById('phase-training').appendChild(sidebar);
        this.renderScenarioList();
    }

    /**
     * 切换场景分类
     */
    switchCategory(categoryId) {
        this.currentCategory = categoryId;
        document.querySelectorAll('.train-scat-btn').forEach(b => b.classList.remove('active'));
        const btn = document.getElementById(`scat-btn-${categoryId}`);
        if (btn) btn.classList.add('active');
        this.renderScenarioList();
    }

    /**
     * 渲染场景列表
     */
    renderScenarioList() {
        const listEl = document.getElementById('train-scenario-list');
        if (!listEl) return;
        const scenarios = TRAINING_SCENARIOS.scenarios.filter(s => s.categoryId === this.currentCategory);
        // [V2 资源协议] 资源命中状态徽标颜色映射（与 describeAssetHitStatus.tag 对齐）
        const assetTagColor = (tag) => {
            if (!tag) return '#475569';
            if (tag.startsWith('Composite')) return '#10b981';
            if (tag.startsWith('Sprite'))    return '#3b82f6';
            if (tag.startsWith('Vector'))    return '#f59e0b';
            return '#ef4444';
        };
        listEl.innerHTML = scenarios.map(s => {
            let icon = s.icon;
            if (isPixelArtMode()) {
                let src;
                if (s.categoryId === 'boss' && CONFIG.balance.bossConfigs[s.id.slice(5)]) src = getBossPreviewIconSrc(s.id, { tiny: true });
                if (s.categoryId === 'attribute' && s.id.startsWith('attr_')) src = getAttributeIconSrcByKey(s.id.slice(5));
                if (s.categoryId === 'enemy') {
                    const affix = s.id.slice(6).replace(/_([a-z])/g, (_, ch) => ch.toUpperCase());
                    src = getEnemyAffixIconSrc(affix);
                }
                if (src) icon = `<img src="${src}" alt="">`;
            }
            const tagBadge = s.assetHitTag
                ? `<span class="train-scenario-asset-tag" style="display:inline-block;margin-left:6px;padding:1px 6px;border-radius:8px;font-size:10px;font-family:monospace;background:${assetTagColor(s.assetHitTag)};color:#fff;vertical-align:middle;">${s.assetHitTag}</span>`
                : '';
            return `
            <button type="button" onclick="game.trainingGround.loadScenario('${s.id}')"
                id="scenario-btn-${s.id}"
                class="train-scenario-btn ${this.currentScenario?.id === s.id ? 'active' : ''}">
                <span class="train-scenario-icon">${icon}</span>
                <span class="train-scenario-name">${s.name}</span>${tagBadge}
            </button>
        `;
        }).join('');
    }

    /**
     * 加载指定场景
     * @param {string} scenarioId
     */
    loadScenario(scenarioId) {
        const scenario = TRAINING_SCENARIOS.scenarios.find(s => s.id === scenarioId);
        if (!scenario) return;
        this.currentScenario = scenario;

        // 更新列表选中状态
        this.renderScenarioList();

        // 清理战场
        this._clearBattlefield();

        // 0. 重置符文词条效果（切换场景时清空旧词条）
        this.game.activeRunewordEffects = {};
        this.game.activeRunewordStats = {};
        // 0a-pre. 重置属性共鸣（切换场景时清空旧共鸣，避免泄漏到其他场景）
        this.game.activeElementResonances = {};

        // 0b. 根据分类动态调整 combatGridTopY
        // 符文词条分类有顶部横幅（约70px），需要让敌人在横幅下方居中偏上放置
        const trainTopBarH = window.innerWidth > 1024 ? 40 : 44;
        if (scenario.categoryId === 'runeword' || scenario.categoryId === 'resonance') {
            // 横幅高度约70px，在其下方保留 8px 间距
            const bannerH = 70;
            this.game.combatGridTopY = trainTopBarH + bannerH + 8 + this.game.enemyHeight / 2;
        } else {
            // 其他分类恢复标准高度
            this.game.combatGridTopY = trainTopBarH + 8 + this.game.enemyHeight / 2;
        }

        // 0a. 符文词条场景特殊处理：模拟词条激活状态
        if (scenario.categoryId === 'runeword' && scenario.runewordId) {
            const rwDef = RUNEWORD_DB.find(rw => rw.id === scenario.runewordId);
            if (rwDef && rwDef.effectId) {
                const level = scenario.runewordLevel || 1;
                const baseParams = rwDef.baseParams || {};
                const perLevelParams = rwDef.perLevelParams || {};
                const params = {};
                for (const key of Object.keys(baseParams)) {
                    params[key] = (baseParams[key] || 0) + (level - 1) * (perLevelParams[key] || 0);
                }
                this.game.activeRunewordEffects[rwDef.effectId] = { level, params };
            }
        }

        // 0a-res. 属性共鸣场景特殊处理：注入指定元素的共鸣阶位到 activeElementResonances
        //   战斗层（combat_system / projectile / collision 等）读取 game.activeElementResonances[element].params
        if (scenario.categoryId === 'resonance' && scenario.resonanceElement) {
            const resDef = ELEMENT_RESONANCE_DB[scenario.resonanceElement];
            if (resDef && Array.isArray(resDef.tiers) && resDef.tiers.length > 0) {
                const tierLevel = scenario.resonanceTier || resDef.tiers.length; // 默认取最高阶
                const tier = resDef.tiers[Math.max(0, Math.min(tierLevel, resDef.tiers.length) - 1)];
                this.game.activeElementResonances[scenario.resonanceElement] = {
                    label: tier.label,
                    desc: tier.desc,
                    threshold: tier.threshold,
                    statCount: tier.threshold,
                    params: tier.params,
                };
            }
        }

        // 1. 应用子弹配置（如果场景有预设）
        if (scenario.bulletConfig) {
            this.bulletConfig = { ...scenario.bulletConfig };
            this.renderAttributeControls();
            this.updateBulletPreview();
        }

        if (scenario.categoryId === 'skill') {
            if (scenario.skillId) this.selectedSkillId = scenario.skillId;
            this._syncSkillTestLoadout(this.selectedSkillId, { ensureSp: true });
            this.setSkillPoints(this.getSkillTestMaxSP());
        }

        // 2. 执行初始敌人布置
        if (scenario.setup) {
            try {
                scenario.setup(this.game);
            } catch (e) {
                console.warn('[TrainingGround] scenario.setup error:', e);
            }
        }
        // 3a. Boss 场景特殊处理：激活入场动画（试炼场不走 phase_startCombatPhase）
        if (scenario.categoryId === 'boss') {
            this.game.enemies.forEach(e => {
                if (e.type === 'boss' && e._pendingEntrance) {
                    e._pendingEntrance = false;
                    e.entranceTimer = 1; // 激活入场动画
                }
            });
        }

        // 3. 更新场景说明
        const descEl = document.getElementById('train-scenario-desc');
        if (descEl) descEl.textContent = scenario.desc || '';

        // 3b. 符文词条横幅：显示/隐藏并填充词条效果信息
        const banner = document.getElementById('train-runeword-banner');
        if (banner) {
            if (scenario.categoryId === 'runeword' && scenario.runewordId) {
                const rwDef = RUNEWORD_DB.find(rw => rw.id === scenario.runewordId);
                if (rwDef) {
                    const level = scenario.runewordLevel || 1;
                    const iconEl = document.getElementById('rw-banner-icon');
                    const nameEl = document.getElementById('rw-banner-name');
                    const levelEl = document.getElementById('rw-banner-level');
                    const descBannerEl = document.getElementById('rw-banner-desc');
                    const paramsEl = document.getElementById('rw-banner-params');

                    if (iconEl) iconEl.textContent = scenario.icon || '🔮';
                    if (nameEl) nameEl.textContent = rwDef.name;
                    if (levelEl) levelEl.textContent = 'Lv.' + level;
                    if (descBannerEl) descBannerEl.textContent = rwDef.effect_desc || '';

                    // 生成参数标签
                    if (paramsEl) {
                        const baseParams = rwDef.baseParams || {};
                        const perLevelParams = rwDef.perLevelParams || {};
                        const paramLabels = {
                            damageBonus: '伤害加成', damageAmp: '伤害加深/次',
                            decayBonus: '衰减系数加成', flatDamage: '每弹跳固定加伤',
                            triggerChance: '触发概率', critChance: '暴击概率',
                            critDamage: '暴击倍率', initialBonus: '初始加成',
                            decayPerHit: '每次命中衰减', requiredBounces: '触发弹跳次数',
                            radius: '范围', tempDrop: '降温', tempIncrease: '升温/次',
                            damagePenalty: '伤害惩罚', angleMultiplier: '夹角倍率',
                            baseRadiusRatio: '爆炸范围基础倍率', radiusBonusPerLayer: '每层范围加成',
                            extraChains: '额外闪电链', mutationChance: '变异概率',
                            damagePerKill: '每次击杀加伤', elementPenalty: '属性惩罚',
                            damageRatio: '伤害倍率', interval: '触发间隔(s)',
                            trueDamageRatio: '真实伤害比例'
                        };
                        paramsEl.innerHTML = Object.entries(baseParams).map(([key, val]) => {
                            const perLv = perLevelParams[key];
                            const computedVal = val + (level - 1) * (perLv || 0);
                            const label = paramLabels[key] || key;
                            const displayVal = typeof computedVal === 'number'
                                ? (computedVal % 1 !== 0 ? (computedVal * 100).toFixed(0) + '%' : computedVal)
                                : computedVal;
                            return `<span class="rw-banner-param-tag">${label}: ${displayVal}</span>`;
                        }).join('');
                    }

                    banner.classList.add('visible');
                } else {
                    banner.classList.remove('visible');
                }
            } else if (scenario.categoryId === 'resonance' && scenario.resonanceElement) {
                const resDef = ELEMENT_RESONANCE_DB[scenario.resonanceElement];
                const active = this.game.activeElementResonances[scenario.resonanceElement];
                if (resDef && active) {
                    const iconEl = document.getElementById('rw-banner-icon');
                    const nameEl = document.getElementById('rw-banner-name');
                    const levelEl = document.getElementById('rw-banner-level');
                    const descBannerEl = document.getElementById('rw-banner-desc');
                    const paramsEl = document.getElementById('rw-banner-params');
                    if (iconEl) iconEl.textContent = resDef.icon || scenario.icon || '✨';
                    if (nameEl) nameEl.textContent = active.label || resDef.name;
                    if (levelEl) {
                        const tierLevel = scenario.resonanceTier || resDef.tiers.length;
                        levelEl.textContent = 'T' + tierLevel + ' (' + active.threshold + '层)';
                    }
                    if (descBannerEl) descBannerEl.textContent = active.desc || '';
                    if (paramsEl) {
                        paramsEl.innerHTML = Object.entries(active.params || {}).map(([key, val]) => {
                            const displayVal = (typeof val === 'number' && val % 1 !== 0 && Math.abs(val) < 10)
                                ? (val * 100).toFixed(0) + '%'
                                : val;
                            return `<span class="rw-banner-param-tag">${key}: ${displayVal}</span>`;
                        }).join('');
                    }
                    banner.classList.add('visible');
                } else {
                    banner.classList.remove('visible');
                }
            } else {
                banner.classList.remove('visible');
            }
        }

        // 4. 启用操作按钮
        const demoBtn = document.getElementById('train-demo-btn');
        const resetBtn = document.getElementById('train-reset-btn');
        if (demoBtn) demoBtn.disabled = false;
        if (resetBtn) resetBtn.disabled = false;

        // 4. 同步连射倍率 UI（试炼场环境下强制使用 bulletConfig.multicast）
        eventBus.emit(EVENT_TYPES.UI_MULTICAST_UPDATE, { total: 1 + (this.bulletConfig.multicast || 0), bonusAmount: 0 });

        // 5. 重置伤害统计
        this.game.roundDamage = 0;
        this.stats.totalDamage = 0;
        this.stats.startTime = 0;
        this.stats.dps = 0;
        this.renderSkillControls();
    }

    /**
     * 触发当前场景的演示动作
     */
    triggerScenarioAction() {
        if (!this.currentScenario) return;
        // 触发演示时默认收起侧边栏，让战斗区域全屏展示；逐档视觉验收类场景需要保留说明。
        if (!this.currentScenario.keepSidebarOpenOnDemo) {
            this.collapseSidebar();
        }
        if (this.currentScenario.demoAction) {
            try {
                this.currentScenario.demoAction(this.game, this);
            } catch (e) {
                console.warn('[TrainingGround] demoAction error:', e);
            }
        } else {
            // 默认：发射一颗子弹
            this.fireBullet();
        }
    }

    /**
     * 重置当前场景（重新执行 setup）
     */
    resetCurrentScenario() {
        if (this.currentScenario) {
            this.loadScenario(this.currentScenario.id);
        } else {
            this._clearBattlefield();
        }
    }

    /**
     * 切换侧边栏展开/收起
     */
    toggleSidebar() {
        const sidebar = document.getElementById('train-sidebar');
        const toggleBtn = document.getElementById('train-sidebar-toggle');
        if (!sidebar) return;
        const isCollapsed = sidebar.classList.toggle('collapsed');
        if (toggleBtn) {
            toggleBtn.textContent = isCollapsed ? '▶' : '◀';
            toggleBtn.setAttribute('aria-expanded', String(!isCollapsed));
            toggleBtn.setAttribute('aria-label', isCollapsed ? '展开场景配置' : '收起场景配置');
            toggleBtn.title = isCollapsed ? '展开场景配置' : '收起场景配置';
        }
    }

    /**
     * 将侧边栏收起（仅收起，不切换）
     */
    collapseSidebar() {
        if (window.innerWidth <= 1024) return;
        const sidebar = document.getElementById('train-sidebar');
        const toggleBtn = document.getElementById('train-sidebar-toggle');
        if (!sidebar) return;
        sidebar.classList.add('collapsed');
        if (toggleBtn) {
            toggleBtn.textContent = '▶';
            toggleBtn.setAttribute('aria-expanded', 'false');
            toggleBtn.setAttribute('aria-label', '展开场景配置');
            toggleBtn.title = '展开场景配置';
        }
    }

    /**
     * [V2 可见性验收] 清空 V2 矩阵的 DOM 标签层
     */
    _clearV2MatrixOverlay() {
        const layer = document.getElementById('train-v2-matrix-layer');
        if (layer) layer.innerHTML = '';
    }

    /**
     * [V2 可见性验收] 在每个 V2 基底下方绘制标签（footprint / baseArchetype / affixes）。
     * 使用 DOM overlay 而非 canvas，避免侵入主渲染管线。
     */
    _renderV2MatrixLabels(labelData) {
        const host = document.getElementById('phase-training');
        if (!host) return;
        let layer = document.getElementById('train-v2-matrix-layer');
        if (!layer) {
            layer = document.createElement('div');
            layer.id = 'train-v2-matrix-layer';
            layer.style.cssText = 'position:absolute;inset:0;pointer-events:none;z-index:25;';
            host.appendChild(layer);
        }
        layer.innerHTML = '';
        for (const item of labelData) {
            const { def, centerX, centerY, hPx } = item;
            const card = document.createElement('div');
            const top = centerY + hPx / 2 + 4;
            card.style.cssText = [
                'position:absolute',
                `left:${centerX}px`,
                `top:${top}px`,
                'transform:translateX(-50%)',
                'background:rgba(15,23,42,0.85)',
                'border:1px solid rgba(99,102,241,0.45)',
                'border-radius:6px',
                'padding:3px 6px',
                'font-size:10px',
                'line-height:1.35',
                'color:#e2e8f0',
                'font-family:monospace',
                'white-space:nowrap',
                'text-align:center',
                'box-shadow:0 2px 6px rgba(0,0,0,0.4)'
            ].join(';');
            const affixStr = def.affixes.length > 0 ? def.affixes.join(',') : '—';
            card.innerHTML = `
                <div style="color:#fbbf24;font-weight:bold;">${def.name}</div>
                <div style="color:#94a3b8;">${def.footprint} · ${def.baseArchetype}</div>
                <div style="color:#a5b4fc;">affix: ${affixStr}</div>
            `;
            layer.appendChild(card);
        }
    }

    /**
     * 清空战场（敌人、子弹、粒子等）
     */
    _clearBattlefield() {
        // [V2 可见性验收] 同步清理矩阵标签层
        this._clearV2MatrixOverlay();
        // [PixiJS 迁移] 销毁所有残留特效的 PixiJS 适配器，防止孤立 Sprite 残留
        pixiCleanupAllEffects(this.game);
        this.game.enemies = [];
        this.game.projectiles = [];
        this.game.particles = [];
        if (this.game.particleCounts) { for (const k in this.game.particleCounts) this.game.particleCounts[k] = 0; }
        this.game.sonSwordQueue = [];
        this.game.swordQis = [];
        this.game.windAnchors = [];
        this.game.activeWindMatrices = [];
        this.game.roundDamage = 0;
        this.stats.totalDamage = 0;
        this.stats.startTime = 0;
        this.stats.dps = 0;
        // [修复] 清理 blade_storm 状态，避免切换场景时残留首发子弹绑定
        this.game._roundFirstShotId = null;
        this.game._bladeStormProjectile = null;
        this.game._bladeStormTimer = 0;
    }

    // ── 原有方法（保持不变）────────────────────────────────────────

    spawnEnemy() {
        const w = this.game.enemyWidth;
        const h = this.game.enemyHeight;
        const top = this.game.combatGridTopY;
        const col = Math.floor(Math.random() * 6);
        const x = col * w + w/2;
        const y = top + 1 * h + h/2;
        this.game.enemies.push(new Enemy(x, y, 60, 60, 1000));
    }

    fireBullet() {
        const angle = -Math.PI/2;
        const vel = new Vec2(Math.cos(angle)*15, Math.sin(angle)*15);
        // [修复] 将 bulletConfig 推入 ammoQueue，确保 combat_fireNextShot 中的词条效果能被正确应用
        const recipe = { ...this.bulletConfig };
        this.game.ammoQueue = [recipe];
        // [修复] 每次手动发射在试炼场中都视为新回合的首发，重置 blade_storm 绑定状态
        this.game._roundFirstShotId = null;
        this.game._bladeStormProjectile = null;
        this.game._bladeStormTimer = 0;
        this.game.pendingFireVelocity = vel;
        this.game.isChargingShot = true;
        this.game.chargeProgress = 0;

        if (this.stats.startTime === 0) this.stats.startTime = Date.now();
    }

    /**
     * 通过完整的词条应用流程发射一颗子弹（供词条场景 demoAction 使用）
     * 将 recipe 推入 ammoQueue，经由 combat_fireNextShot 应用所有激活的词条效果后发射
     * @param {Object} recipe - 子弹配方（通常为 tg.bulletConfig 的浅拷贝）
     */
    fireBulletWithEffects(recipe) {
        const angle = -Math.PI/2;
        const vel = new Vec2(Math.cos(angle)*15, Math.sin(angle)*15);
        this.game.ammoQueue = [{ ...recipe }];
        // [修复] 每次通过词条流程发射也重置 blade_storm 绑定状态（视为新回合首发）
        this.game._roundFirstShotId = null;
        this.game._bladeStormProjectile = null;
        this.game._bladeStormTimer = 0;
        this.game.pendingFireVelocity = vel;
        this.game.isChargingShot = true;
        this.game.chargeProgress = 0;

        if (this.stats.startTime === 0) this.stats.startTime = Date.now();
    }

    resetBullet() {
        this.bulletConfig = {
            damage: 10, bounce: 0, pierce: 0, scatter: 0, multicast: 0,
            pyro: 0, cryo: 0, lightning: 0, wind: 0,
            isLaser: false, isMatryoshka: false, type: 'normal'
        };
        this.renderAttributeControls();
        this.updateBulletPreview();
    }

    update() {
        if (!this.active) return;
        this.stats.totalDamage = this.game.roundDamage;
        if (this.stats.totalDamage > 0 && this.stats.startTime === 0) {
            this.stats.startTime = Date.now();
        }
        if (this.stats.startTime > 0) {
            const duration = (Date.now() - this.stats.startTime) / 1000;
            if (duration > 0.5) {
                this.stats.dps = Math.floor(this.stats.totalDamage / duration);
            }
        }
        const statsEl = document.getElementById('train-stats');
        if (statsEl) {
            statsEl.innerText = `秒伤：${this.stats.dps.toLocaleString()} | 总伤害：${Math.floor(this.stats.totalDamage).toLocaleString()}`;
        }
    }

    _moveTrainingNode(nodeId, mountId) {
        const node = document.getElementById(nodeId);
        const mount = document.getElementById(mountId);
        if (node && mount && node.parentElement !== mount) mount.appendChild(node);
    }

    _restoreTrainingNode(nodeId, homeId) {
        const node = document.getElementById(nodeId);
        const home = document.getElementById(homeId);
        if (!node || !home || !home.parentNode) return;
        if (node.previousElementSibling !== home || node.parentNode !== home.parentNode) {
            home.parentNode.insertBefore(node, home.nextSibling);
        }
    }

    _mountTrainingCombatStatus() {
        this._moveTrainingNode('combat-status-panel', 'train-combat-status-mount');
        this.game.ui_updateCombatStatusPanel?.(true);
    }

    _restoreTrainingCombatStatus() {
        this._restoreTrainingNode('combat-status-panel', 'combat-status-home');
    }

    _captureTrainingLayoutState() {
        if (this._savedTrainingLayoutState) return;
        const panel = document.getElementById('train-control-panel');
        const sidebar = document.getElementById('train-sidebar');
        const quickActions = document.getElementById('train-quick-actions');
        const skillBar = document.getElementById('skill-bar');
        this._savedTrainingLayoutState = {
            combatGridTopY: this.game.combatGridTopY,
            skillBarDisplay: skillBar?.style.display || '',
            panelCollapsed: !!panel?.classList.contains('collapsed'),
            sidebarCollapsed: !!sidebar?.classList.contains('collapsed'),
            quickOpacity: quickActions?.style.opacity || '',
            quickPointerEvents: quickActions?.style.pointerEvents || ''
        };
    }

    _setTrainingPanelExpanded() {
        const panel = document.getElementById('train-control-panel');
        const panelToggle = document.getElementById('train-toggle-main');
        const sidebar = document.getElementById('train-sidebar');
        const sidebarToggle = document.getElementById('train-sidebar-toggle');
        const quickActions = document.getElementById('train-quick-actions');
        panel?.classList.remove('collapsed');
        sidebar?.classList.remove('collapsed');
        if (panelToggle) {
            panelToggle.innerText = '▼ 收起配置';
            panelToggle.setAttribute('aria-expanded', 'true');
        }
        if (sidebarToggle) {
            sidebarToggle.textContent = '◀';
            sidebarToggle.setAttribute('aria-expanded', 'true');
            sidebarToggle.setAttribute('aria-label', '收起场景配置');
            sidebarToggle.title = '收起场景配置';
        }
        if (quickActions) {
            quickActions.style.opacity = '0';
            quickActions.style.pointerEvents = 'none';
        }
    }

    _syncTrainingResponsiveLayout() {
        if (!this.active) return;
        const isDesktop = window.innerWidth > 1024;
        const trainTopBarHeight = isDesktop ? 40 : 44;
        const phase = document.getElementById('phase-training');
        const leftSidebar = document.getElementById('pc-left-sidebar');
        const rightSidebar = document.getElementById('pc-right-sidebar');
        const leftTraining = document.getElementById('pc-left-training');
        const rightTraining = document.getElementById('pc-right-training');
        const leftGathering = document.getElementById('pc-left-gathering');
        const leftCombat = document.getElementById('pc-left-combat');
        const runeMount = document.getElementById('pc-right-rune-mount');
        this.game.combatGridTopY = trainTopBarHeight + 8 + this.game.enemyHeight / 2;

        phase?.classList.toggle('is-pc-training-layout', isDesktop);
        if (isDesktop) {
            this._moveTrainingNode('train-control-panel', 'pc-left-training-controls-mount');
            this._moveTrainingNode('train-sidebar', 'pc-right-training-scenes-mount');
            if (leftSidebar) leftSidebar.style.display = 'flex';
            if (rightSidebar) rightSidebar.style.display = 'flex';
            if (leftGathering) leftGathering.style.display = 'none';
            if (leftCombat) leftCombat.style.display = 'none';
            if (leftTraining) leftTraining.style.display = 'flex';
            if (rightTraining) rightTraining.style.display = 'flex';
            if (runeMount) runeMount.style.display = 'none';
        } else {
            this._restoreTrainingNode('train-control-panel', 'train-control-home');
            this._restoreTrainingNode('train-sidebar', 'train-sidebar-home');
            if (leftTraining) leftTraining.style.display = 'none';
            if (rightTraining) rightTraining.style.display = 'none';
            if (runeMount) runeMount.style.display = '';
            if (leftSidebar) leftSidebar.style.display = 'none';
            if (rightSidebar) rightSidebar.style.display = 'none';
        }

        this._setTrainingPanelExpanded();
        if (this._trainingDesktopLayout !== isDesktop) {
            phase?.scrollTo({ top: 0, left: 0, behavior: 'auto' });
            this._trainingDesktopLayout = isDesktop;
        }
    }

    _bindTrainingLayoutResize() {
        if (this._trainingLayoutResizeHandler) return;
        this._trainingLayoutResizeHandler = () => {
            if (!this.active) return;
            if (this._trainingLayoutResizeFrame) cancelAnimationFrame(this._trainingLayoutResizeFrame);
            this._trainingLayoutResizeFrame = requestAnimationFrame(() => {
                this._trainingLayoutResizeFrame = 0;
                this._syncTrainingResponsiveLayout();
            });
        };
        window.addEventListener('resize', this._trainingLayoutResizeHandler);
    }

    _unbindTrainingLayoutResize() {
        if (this._trainingLayoutResizeHandler) {
            window.removeEventListener('resize', this._trainingLayoutResizeHandler);
            this._trainingLayoutResizeHandler = null;
        }
        if (this._trainingLayoutResizeFrame) {
            cancelAnimationFrame(this._trainingLayoutResizeFrame);
            this._trainingLayoutResizeFrame = 0;
        }
    }

    _restoreTrainingResponsiveLayout() {
        this._restoreTrainingNode('train-control-panel', 'train-control-home');
        this._restoreTrainingNode('train-sidebar', 'train-sidebar-home');
        const phase = document.getElementById('phase-training');
        const leftTraining = document.getElementById('pc-left-training');
        const rightTraining = document.getElementById('pc-right-training');
        const runeMount = document.getElementById('pc-right-rune-mount');
        phase?.classList.remove('is-pc-training-layout');
        if (leftTraining) leftTraining.style.display = 'none';
        if (rightTraining) rightTraining.style.display = 'none';
        if (runeMount) runeMount.style.display = '';
        this._trainingDesktopLayout = null;
    }

    _restoreTrainingLayoutState() {
        const saved = this._savedTrainingLayoutState;
        if (!saved) return;
        const panel = document.getElementById('train-control-panel');
        const panelToggle = document.getElementById('train-toggle-main');
        const sidebar = document.getElementById('train-sidebar');
        const sidebarToggle = document.getElementById('train-sidebar-toggle');
        const quickActions = document.getElementById('train-quick-actions');
        const skillBar = document.getElementById('skill-bar');
        panel?.classList.toggle('collapsed', saved.panelCollapsed);
        sidebar?.classList.toggle('collapsed', saved.sidebarCollapsed);
        if (panelToggle) {
            panelToggle.innerText = saved.panelCollapsed ? '▲ 展开配置' : '▼ 收起配置';
            panelToggle.setAttribute('aria-expanded', String(!saved.panelCollapsed));
        }
        if (sidebarToggle) {
            sidebarToggle.textContent = saved.sidebarCollapsed ? '▶' : '◀';
            sidebarToggle.setAttribute('aria-expanded', String(!saved.sidebarCollapsed));
            sidebarToggle.setAttribute('aria-label', saved.sidebarCollapsed ? '展开场景配置' : '收起场景配置');
        }
        if (quickActions) {
            quickActions.style.opacity = saved.quickOpacity;
            quickActions.style.pointerEvents = saved.quickPointerEvents;
        }
        if (skillBar) skillBar.style.display = saved.skillBarDisplay;
        this.game.combatGridTopY = saved.combatGridTopY;
        ['phase-training', 'train-scenario-list', 'train-scenario-desc'].forEach(id => {
            const node = document.getElementById(id);
            if (node) node.scrollTop = 0;
        });
        this._savedTrainingLayoutState = null;
    }

    enter() {
        if (this.active) {
            this._syncTrainingResponsiveLayout();
            return;
        }
        this._captureTrainingLayoutState();
        this.active = true;
        this._captureSkillSandboxState();
        this.game.gameOver = false;
        this.game.hasCombatWall = true; 
        this.game.phase_switchPhase('training');
        // 试炼场顶部栏桌面为 40px、移动端为 44px，重新计算 combatGridTopY
        // 避免使用 unified-top-bar（52px）导致的顶部空档
        const trainTopBarH = window.innerWidth > 1024 ? 40 : 44;
        this.game.combatGridTopY = trainTopBarH + 8 + this.game.enemyHeight / 2;
        document.getElementById('phase-training').style.display = 'flex';
        document.getElementById('phase-training').classList.remove('hidden-phase');
        document.getElementById('phase-training').classList.add('active-phase');
        this._setTrainingPanelExpanded();
        // [特效残留修复] 清空实体/特效数组前先释放其 PixiJS 资源（子弹拖尾/光晕、粒子、持续元素特效等），
        // 否则进入训练场时上一场的残留 Sprite 会孤立留在共享效果容器上不消失。
        pixiCleanupAllEffects(this.game);
        this.game.enemies = [];
        this.game.projectiles = [];
        this.game.particles = [];
        if (this.game.particleCounts) { for (const k in this.game.particleCounts) this.game.particleCounts[k] = 0; }
        this.game.sonSwordQueue = [];
        this.game.swordQis = [];
        this.game.windAnchors = []; 
        this.game.activeWindMatrices = []; 
        this.game.roundDamage = 0;
        this.stats.totalDamage = 0;
        this.stats.lastTotal = 0;
        this.stats.dps = 0;
        this.stats.startTime = 0;
        this.game.ammoQueue = [];
        this.game.burstQueue = [];
        this.game.isChargingShot = false;
        this.game.chargeProgress = 0;
        this.game.isReloading = false;
        this.game.reloadProgress = 0;
        this.game.isEnemyTurn = false;
        if (typeof this.game.combat_skillCharge_init === 'function') {
            this.game.combat_skillCharge_init();
        } else {
            this.game.combat_runeCharge_init();
        }
        // [修复] 进入试炼场时，同步初始连射倍率（默认为 1）
        eventBus.emit(EVENT_TYPES.UI_MULTICAST_UPDATE, { total: 1 + (this.bulletConfig.multicast || 0), bonusAmount: 0 });
        this.renderSkillControls();
        const sharedSkillBar = document.getElementById('skill-bar');
        if (sharedSkillBar) sharedSkillBar.style.display = 'none';
        this._mountTrainingCombatStatus();
        this._bindTrainingLayoutResize();
        this._syncTrainingResponsiveLayout();
        this.game.ui_updateCombatStatusPanel?.(true);
    }

    exit() {
        if (!this.active) {
            this._unbindTrainingLayoutResize();
            this._restoreTrainingResponsiveLayout();
            this._restoreTrainingCombatStatus();
            return;
        }
        this.active = false;
        this._unbindTrainingLayoutResize();
        this._restoreTrainingResponsiveLayout();
        this._restoreTrainingCombatStatus();
        this.game.hasCombatWall = false; 
        this.game.windAnchors = []; 
        this.game.activeWindMatrices = [];
        document.getElementById('phase-training').style.display = 'none';
        document.getElementById('phase-training').classList.remove('active-phase');
        document.getElementById('phase-training').classList.add('hidden-phase');
        this._restoreSkillSandboxState();
        this.game.phase_switchPhase('meta');
        this.game.ui_updatePCLayout?.();
        this._restoreTrainingLayoutState();
    }

    toggleMainPanel() {
        const panel = document.getElementById('train-control-panel');
        const btn = document.getElementById('train-toggle-main');
        const quickActions = document.getElementById('train-quick-actions');
        const isCollapsed = panel.classList.toggle('collapsed');
        btn.innerText = isCollapsed ? '▲ 展开配置' : '▼ 收起配置';
        btn.setAttribute('aria-expanded', String(!isCollapsed));
        if (quickActions) {
            quickActions.style.opacity = isCollapsed ? '1' : '0';
            quickActions.style.pointerEvents = isCollapsed ? 'auto' : 'none';
        }
    }

    switchTab(tab) {
        document.querySelectorAll('.train-tab-btn').forEach(b => b.classList.remove('active'));
        document.getElementById(`tab-btn-${tab}`).classList.add('active');
        document.querySelectorAll('.train-panel-content').forEach(p => p.classList.remove('active'));
        document.getElementById(`panel-${tab}`).classList.add('active');
    }
}


// ==================== 真理之书系统 ====================

class TruthBook {
    constructor(mainGame) {
        this.mainGame = mainGame;
        this.canvas = document.getElementById('truth-demo-canvas');
        this.ctx = this.canvas ? this.canvas.getContext('2d') : null;
        this.active = false;
        this.currentEntry = null;
        this.demoGame = null;
        this.instructionIdx = 0;
        this.waitTimer = 0;
        this.simFrame = 0;
        this.demoSpeed = 1.5;
        this._demoSpeedAccum = 0;
        this.detailViewMode = 'info';
        this.scanLineY = 0;
        this.gridOffset = 0;
        this.selectedCategoryId = TRUTH_BOOK_DATA.categories?.[0]?.id || 'boss';
        this.searchQuery = '';
        this._selectedPreviewRank = 3;
        this._orbPreviewCanvas = null;
        this._orbPreviewCtx = null;
        this._isDetailOpen = false;
        this._savedListScrollTop = 0;
        this._currentFilteredEntries = [];
        ensureTruthTranscendentCodexStyles();
        this.initUI();
        window.addEventListener('resize', () => { if (this.active) this.resize(); });
    }

    initUI() {
        ensureTruthTranscendentCodexStyles();
        ensureTruthFormatterStyles();
        this.ensureDetailChrome();
        const truthRoot = document.getElementById('phase-truth-book');
        if (truthRoot) truthRoot.scrollTop = 0;
        const entryList = document.getElementById('truth-entry-list');
        if (entryList) entryList.scrollTop = 0;
        if (!this.currentEntry) {
            document.getElementById('truth-empty-state')?.classList.remove('hidden');
            document.getElementById('truth-content')?.classList.add('hidden');
            document.getElementById('truth-transcendent-card')?.classList?.add?.('hidden');
            this.setDetailOpen(false);
        }
        const searchInput = document.getElementById('truth-search');
        if (searchInput && !searchInput.dataset.truthBound) {
            searchInput.addEventListener('input', () => {
                this.searchQuery = searchInput.value.trim().toLowerCase();
                this.renderEntryList();
                const listEl = document.getElementById('truth-entry-list');
                if (listEl) listEl.scrollTop = 0;
            });
            searchInput.dataset.truthBound = '1';
        }
        if (searchInput) searchInput.value = this.searchQuery;
        this.renderCategoryTabs();
        this.renderEntryList();
        if (this.currentEntry && this.getEntryById(this.currentEntry.id) !== this.currentEntry) {
            this.showEntry(this.currentEntry, null, { openDetail: this._isDetailOpen });
        }
    }

    ensureDetailChrome() {
        if (typeof document === 'undefined' || typeof document.createElement !== 'function') return;
        const content = document.getElementById('truth-content');
        if (!content) return;

        // 1. 移动端二级详情返回条（#truth-mobile-back-btn）+ 上一条/下一条快捷切条
        let backBtn = document.getElementById('truth-mobile-back-btn');
        let navBar = document.getElementById('truth-mobile-nav-bar');
        if (!navBar && !backBtn) {
            navBar = document.createElement('div');
            navBar.id = 'truth-mobile-nav-bar';
            navBar.className = 'truth-mobile-nav-bar';

            backBtn = document.createElement('button');
            backBtn.id = 'truth-mobile-back-btn';
            backBtn.type = 'button';
            backBtn.className = 'truth-mobile-back-btn';
            backBtn.textContent = '← 返回列表';
            backBtn.setAttribute?.('aria-label', '返回条目列表');

            const pager = document.createElement('div');
            pager.className = 'truth-detail-pager';

            const prevBtn = document.createElement('button');
            prevBtn.id = 'truth-prev-entry-btn';
            prevBtn.type = 'button';
            prevBtn.className = 'truth-pager-btn';
            prevBtn.textContent = '‹ 上一条';
            prevBtn.setAttribute?.('aria-label', '查看上一条');

            const posSpan = document.createElement('span');
            posSpan.id = 'truth-pager-pos';
            posSpan.className = 'truth-pager-pos';

            const nextBtn = document.createElement('button');
            nextBtn.id = 'truth-next-entry-btn';
            nextBtn.type = 'button';
            nextBtn.className = 'truth-pager-btn';
            nextBtn.textContent = '下一条 ›';
            nextBtn.setAttribute?.('aria-label', '查看下一条');

            pager.append(prevBtn, posSpan, nextBtn);
            navBar.append(backBtn, pager);
            if (typeof content.insertBefore === 'function') {
                content.insertBefore(navBar, content.firstChild || null);
            } else {
                content.appendChild?.(navBar);
            }
        } else if (backBtn && !document.getElementById('truth-prev-entry-btn') && backBtn.parentElement) {
            const pager = document.createElement('div');
            pager.className = 'truth-detail-pager';
            const prevBtn = document.createElement('button');
            prevBtn.id = 'truth-prev-entry-btn';
            prevBtn.type = 'button';
            prevBtn.className = 'truth-pager-btn';
            prevBtn.textContent = '‹ 上一条';
            prevBtn.setAttribute?.('aria-label', '查看上一条');
            const posSpan = document.createElement('span');
            posSpan.id = 'truth-pager-pos';
            posSpan.className = 'truth-pager-pos';
            const nextBtn = document.createElement('button');
            nextBtn.id = 'truth-next-entry-btn';
            nextBtn.type = 'button';
            nextBtn.className = 'truth-pager-btn';
            nextBtn.textContent = '下一条 ›';
            nextBtn.setAttribute?.('aria-label', '查看下一条');
            pager.append(prevBtn, posSpan, nextBtn);
            backBtn.parentElement.appendChild?.(pager);
        }

        const liveBackBtn = document.getElementById('truth-mobile-back-btn');
        if (liveBackBtn && !liveBackBtn.dataset?.truthBackBound) {
            liveBackBtn.addEventListener?.('click', (e) => {
                e?.stopPropagation?.();
                this.setDetailOpen(false, { restoreScroll: true });
            });
            if (liveBackBtn.dataset) liveBackBtn.dataset.truthBackBound = '1';
        }
        const livePrevBtn = document.getElementById('truth-prev-entry-btn');
        if (livePrevBtn && !livePrevBtn.dataset?.truthPagerBound) {
            livePrevBtn.addEventListener?.('click', (e) => {
                e?.stopPropagation?.();
                this.stepEntry(-1);
            });
            if (livePrevBtn.dataset) livePrevBtn.dataset.truthPagerBound = '1';
        }
        const liveNextBtn = document.getElementById('truth-next-entry-btn');
        if (liveNextBtn && !liveNextBtn.dataset?.truthPagerBound) {
            liveNextBtn.addEventListener?.('click', (e) => {
                e?.stopPropagation?.();
                this.stepEntry(1);
            });
            if (liveNextBtn.dataset) liveNextBtn.dataset.truthPagerBound = '1';
        }

        // 2. 拆分固定标题头 / 固定预览画布 / 唯一可滚详情正文容器（适配 index.html 原结构或已拆分结构）
        const findDirectContentChild = (el) => {
            let cur = el;
            while (cur && cur.parentElement && cur.parentElement !== content) {
                cur = cur.parentElement;
            }
            return cur && cur.parentElement === content ? cur : null;
        };

        const demoCanvas = document.getElementById('truth-demo-canvas');
        const demoStage = findDirectContentChild(demoCanvas);
        if (demoStage) demoStage.classList?.add?.('truth-demo-stage');

        const nameEl = document.getElementById('truth-item-name');
        const descEl = document.getElementById('truth-item-desc');
        const actionEl = document.getElementById('truth-entry-action');
        const headBox = findDirectContentChild(nameEl);
        if (headBox) headBox.classList?.add?.('truth-detail-head');

        if (descEl) {
            const descContainer = descEl.parentElement;
            const dedicatedScrollEl = document.getElementById('truth-detail-scroll') || document.getElementById('truth-detail-scroll-body');
            const alreadyDedicated = Boolean(
                dedicatedScrollEl
                || (descContainer
                    && descContainer !== headBox
                    && (descContainer.id === 'truth-detail-scroll'
                        || descContainer.id === 'truth-detail-scroll-body'
                        || descContainer.classList?.contains?.('alch-scroll-list')
                        || descContainer.classList?.contains?.('truth-detail-scroll-body')
                        || descContainer.classList?.contains?.('truth-detail-scroll')))
            );
            if (alreadyDedicated) {
                (dedicatedScrollEl || descContainer)?.classList?.add?.('truth-detail-scroll-body');
            } else if (headBox && descContainer === headBox) {
                const scrollBody = document.createElement('div');
                scrollBody.id = 'truth-detail-scroll-body';
                scrollBody.className = 'truth-detail-scroll-body alch-scroll-list';
                if (typeof content.insertBefore === 'function') {
                    content.insertBefore(scrollBody, demoStage || null);
                } else {
                    content.appendChild?.(scrollBody);
                }
                scrollBody.appendChild?.(descEl);
                const transCard = document.getElementById('truth-transcendent-card');
                if (transCard && transCard.parentElement === headBox) {
                    scrollBody.appendChild?.(transCard);
                }
                if (actionEl && actionEl.parentElement === headBox) {
                    scrollBody.appendChild?.(actionEl);
                }
            }
        }
    }

    setDetailOpen(isOpen, { restoreScroll = false } = {}) {
        const nextOpen = Boolean(isOpen);
        const truthRoot = typeof document !== 'undefined' ? document.getElementById('phase-truth-book') : null;
        const entryList = typeof document !== 'undefined' ? document.getElementById('truth-entry-list') : null;

        if (nextOpen) {
            if (!this._isDetailOpen && entryList) {
                this._savedListScrollTop = entryList.scrollTop || 0;
            }
            this._isDetailOpen = true;
            truthRoot?.classList?.add?.('is-detail-open');
            const scrollBody = typeof document !== 'undefined'
                ? (document.getElementById('truth-detail-scroll')
                    || document.getElementById('truth-detail-scroll-body')
                    || document.querySelector?.('#truth-content .truth-detail-scroll-body'))
                : null;
            if (scrollBody) scrollBody.scrollTop = 0;
            if (typeof requestAnimationFrame === 'function') {
                requestAnimationFrame(() => {
                    this.resize();
                    this.renderOrbPreviewCanvas((this.simFrame || 0) / 60);
                });
            }
        } else {
            this._isDetailOpen = false;
            truthRoot?.classList?.remove?.('is-detail-open');
            if (restoreScroll && entryList) {
                const targetTop = this._savedListScrollTop || 0;
                entryList.scrollTop = targetTop;
                if (typeof requestAnimationFrame === 'function') {
                    requestAnimationFrame(() => {
                        entryList.scrollTop = targetTop;
                    });
                }
            }
        }
    }

    stepEntry(delta = 1) {
        const list = (this._currentFilteredEntries && this._currentFilteredEntries.length > 0)
            ? this._currentFilteredEntries
            : this.getEntries().filter(e => e.categoryId === this.selectedCategoryId);
        if (!list.length) return false;
        const curIdx = this.currentEntry ? list.findIndex(e => e.id === this.currentEntry.id) : -1;
        const nextIdx = curIdx >= 0
            ? (curIdx + delta + list.length) % list.length
            : 0;
        const nextEntry = list[nextIdx];
        if (!nextEntry) return false;
        const btn = Array.from(document.querySelectorAll('.truth-list-btn'))
            .find(candidate => candidate.dataset?.entryId === nextEntry.id) || null;
        this.showEntry(nextEntry, btn, { openDetail: this._isDetailOpen });
        return true;
    }

    updateDetailPagerState() {
        if (typeof document === 'undefined') return;
        const posEl = document.getElementById('truth-pager-pos');
        const prevBtn = document.getElementById('truth-prev-entry-btn');
        const nextBtn = document.getElementById('truth-next-entry-btn');
        if (!posEl && !prevBtn && !nextBtn) return;
        const list = (this._currentFilteredEntries && this._currentFilteredEntries.length > 0)
            ? this._currentFilteredEntries
            : this.getEntries().filter(e => e.categoryId === (this.currentEntry?.categoryId || this.selectedCategoryId));
        const idx = this.currentEntry ? list.findIndex(e => e.id === this.currentEntry.id) : -1;
        if (posEl) {
            posEl.textContent = idx >= 0 ? `${idx + 1}/${list.length}` : (list.length ? `1/${list.length}` : '0/0');
        }
        const disabled = list.length <= 1;
        if (prevBtn) prevBtn.disabled = disabled;
        if (nextBtn) nextBtn.disabled = disabled;
    }

    getEntries() {
        if (Array.isArray(TRUTH_BOOK_DATA.entries)) {
            return isFirstLifeZeroSpoilerContext(this.mainGame) ? firstLifeTruthBookEntries : TRUTH_BOOK_DATA.entries;
        }
        const enemies = (TRUTH_BOOK_DATA.enemies || []).map(entry => normalizeTruthBookEntry(entry, 'enemy_affix'));
        const attributes = (TRUTH_BOOK_DATA.attributes || []).map(entry => normalizeTruthBookEntry(entry, 'attribute'));
        return [...enemies, ...attributes];
    }

    getCategories() {
        const categories = Array.isArray(TRUTH_BOOK_DATA.categories) ? TRUTH_BOOK_DATA.categories : [];
        if (categories.length > 0) return categories;
        return [
            { id: 'enemy_affix', name: '敌人词缀', icon: '◇', hint: '' },
            { id: 'attribute', name: '属性百科', icon: '✦', hint: '' }
        ];
    }

    renderCategoryTabs() {
        const categoryTabs = document.getElementById('truth-category-tabs');
        if (!categoryTabs) return;
        const entries = this.getEntries();
        const categories = this.getCategories();
        if (!categories.some(category => category.id === this.selectedCategoryId)) {
            this.selectedCategoryId = categories[0]?.id || 'boss';
        }
        categoryTabs.innerHTML = '';
        let activeBtnEl = null;
        categories.forEach(category => {
            const count = entries.filter(entry => entry.categoryId === category.id).length;
            const btn = document.createElement('button');
            const active = category.id === this.selectedCategoryId;
            const iconText = category.icon || '•';
            const rawName = String(category.name || '');
            const displayName = (iconText && rawName.startsWith(iconText))
                ? rawName.slice(iconText.length).trim()
                : rawName;
            btn.className = `truth-category-btn ${active ? 'active' : ''}`;
            btn.type = 'button';
            if (btn.dataset) btn.dataset.categoryId = category.id;
            btn.setAttribute?.('aria-pressed', String(active));
            btn.innerHTML = `
                <span class="truth-category-icon">${iconText}</span>
                <span class="truth-category-text">
                    <span class="truth-category-name">${displayName || rawName}</span>
                    <span class="truth-category-hint">${category.hint || ''}</span>
                </span>
                <span class="truth-category-count">${count}</span>
            `;
            btn.onclick = () => {
                this.selectedCategoryId = category.id;
                this.renderCategoryTabs();
                this.renderEntryList();
                const entryList = document.getElementById('truth-entry-list');
                if (entryList) entryList.scrollTop = 0;
                this._savedListScrollTop = 0;
                this.setDetailOpen(false);
            };
            if (active) activeBtnEl = btn;
            categoryTabs.appendChild(btn);
        });
        // 横向分类条自动将当前激活胶囊居中对齐（不使用 scrollIntoView 避免触发外层滚动）
        if (activeBtnEl && typeof categoryTabs.scrollWidth === 'number' && typeof activeBtnEl.offsetLeft === 'number') {
            const targetScroll = Math.max(0, activeBtnEl.offsetLeft - Math.max(0, (categoryTabs.clientWidth - activeBtnEl.offsetWidth) / 2));
            categoryTabs.scrollLeft = targetScroll;
        }
    }

    renderEntryList() {
        const entryList = document.getElementById('truth-entry-list') || document.getElementById('truth-enemy-list');
        const entryCount = document.getElementById('truth-entry-count');
        if (!entryList) return;
        const query = this.searchQuery || '';
        const entries = this.getEntries().filter(entry => {
            if (entry.categoryId !== this.selectedCategoryId) return false;
            if (!query) return true;
            const haystack = [
                entry.title,
                entry.name,
                entry.content,
                entry.desc,
                ...(entry.tags || [])
            ].join(' ').toLowerCase();
            return haystack.includes(query);
        });
        this._currentFilteredEntries = entries;
        entryList.innerHTML = '';
        if (entryCount) {
            const category = this.getCategories().find(item => item.id === this.selectedCategoryId);
            entryCount.textContent = `${category?.name || '条目'} · ${entries.length} 项`;
        }
        if (entries.length === 0) {
            const empty = document.createElement('div');
            empty.className = 'p-4 border border-slate-800 bg-slate-900/40 text-slate-500 text-xs leading-relaxed';
            empty.textContent = query ? '没有匹配的条目。' : '该分类暂无条目。';
            entryList.appendChild(empty);
            this.updateDetailPagerState();
            return;
        }
        entries.forEach(entry => {
            entryList.appendChild(this.createListButton(entry));
        });
        this.updateDetailPagerState();
    }

    createListButton(entry) {
        const btn = document.createElement('button');
        btn.type = 'button';
        const subCls = entry.subGroup === 'refined_form'
            ? ' is-transcendent-form'
            : (entry.subGroup === 'special_marble' ? ' is-special-marble' : '');
        btn.className = `truth-list-btn truth-visual-card${subCls} transition-all text-center group`;
        btn.dataset.entryId = entry.id;
        btn.setAttribute?.('aria-current', String(this.currentEntry?.id === entry.id));

        const stack = document.createElement('span');
        stack.className = 'truth-card-stack';

        const iconWrap = document.createElement('span');
        iconWrap.className = 'truth-list-icon truth-visual-art flex items-center justify-center group-hover:scale-105 transition-transform';
        const dynamicThumbUrl = entry.previewRecipe
            ? renderCompositeAmmoThumbUrl(entry.previewRecipe, `truth_list_${entry.id}`, 42)
            : '';
        if (dynamicThumbUrl) {
            const img = document.createElement('img');
            img.src = dynamicThumbUrl;
            img.alt = entry.title || entry.name || '';
            img.loading = 'lazy';
            iconWrap.appendChild(img);
        } else if (entry.iconSrc) {
            const img = document.createElement('img');
            img.src = entry.iconSrc;
            img.alt = entry.title || entry.name || '';
            img.loading = 'lazy';
            img.onerror = function() {
                if (entry.kitIconId) {
                    const fallback = document.createElement('span');
                    fallback.innerHTML = renderGameIcon(entry.kitIconId, { size: 24 });
                    this.replaceWith(fallback);
                } else {
                    this.replaceWith(document.createTextNode(entry.icon || '◇'));
                }
            };
            iconWrap.appendChild(img);
        } else if (entry.kitIconId) {
            iconWrap.innerHTML = renderGameIcon(entry.kitIconId, { size: 24 });
        } else {
            iconWrap.textContent = entry.icon || '◇';
        }
        const title = document.createElement('span');
        title.className = 'truth-visual-title text-xs font-bold text-slate-200 group-hover:text-amber-200 transition-colors';
        title.textContent = entry.shortTitle || entry.title || entry.name;
        const badgeText = (entry.tags && entry.tags[0]) ? entry.tags[0] : '';
        const badge = document.createElement('span');
        badge.className = 'truth-visual-badge text-[10px] text-amber-300/90 font-bold';
        badge.textContent = badgeText;
        stack.append(iconWrap, title);
        if (badgeText) stack.appendChild(badge);
        btn.appendChild(stack);
        btn.onclick = () => this.showEntry(entry, btn, { openDetail: true });
        if (this.currentEntry && this.currentEntry.id === entry.id) {
            btn.classList.remove('border-slate-700/60', 'bg-slate-800/50');
            btn.classList.add('border-amber-400', 'bg-amber-950/40', 'is-selected');
        }
        return btn;
    }

    getEntryById(entryId) {
        return this.getEntries().find(entry => entry.id === entryId) || null;
    }

    selectCategoryById(categoryId, { autoSelectFirst = true, openDetail = false } = {}) {
        const categories = this.getCategories();
        if (!categories.some(c => c.id === categoryId)) return false;
        this.selectedCategoryId = categoryId;
        this.searchQuery = '';
        const searchInput = document.getElementById('truth-search');
        if (searchInput) searchInput.value = '';
        this.renderCategoryTabs();
        this.renderEntryList();
        const entryList = document.getElementById('truth-entry-list');
        if (entryList) entryList.scrollTop = 0;
        this._savedListScrollTop = 0;
        if (autoSelectFirst) {
            const first = this.getEntries().find(entry => entry.categoryId === categoryId);
            if (first) {
                const btn = Array.from(document.querySelectorAll('.truth-list-btn'))
                    .find(candidate => candidate.dataset.entryId === first.id) || null;
                this.showEntry(first, btn, { openDetail });
                return true;
            }
        }
        this.setDetailOpen(openDetail);
        return true;
    }

    selectEntryById(entryId, { openDetail = true } = {}) {
        const entry = this.getEntryById(entryId);
        if (!entry) return false;
        this.selectedCategoryId = entry.categoryId;
        if (this.searchQuery) {
            this.searchQuery = '';
            const searchInput = document.getElementById('truth-search');
            if (searchInput) searchInput.value = '';
        }
        this.renderCategoryTabs();
        this.renderEntryList();
        const btn = Array.from(document.querySelectorAll('.truth-list-btn'))
            .find(candidate => candidate.dataset.entryId === entry.id) || null;
        this.showEntry(entry, btn, { openDetail });
        return true;
    }

    openEntryFromAlchemyTable(entryId = 'truth_core_alchemy_table', options = {}) {
        const game = this.mainGame;
        if (!game || typeof game.ui_openTruthBook !== 'function') return false;
        const returnState = {
            phase: game.phase || 'meta',
            selectionMode: game.selectionMode || null,
            fateMomentContext: game.fateMomentContext ? { ...game.fateMomentContext } : null,
        };
        // [Ver 14.1] 真实浏览器中炼金台已挂载且未显式禁用覆盖态时，走无损跨浮层叠开（L7 6100），
        // 绝不破坏性关闭炼金台或丢失当前页签/药剂草稿；无 DOM 节点或显式指定时保持兼容回退。
        const launcherEl = typeof document !== 'undefined' ? document.getElementById('phase-rune-launcher') : null;
        const launcherLiveOpen = Boolean(
            launcherEl
            && launcherEl.style
            && launcherEl.style.display !== 'none'
            && launcherEl.getAttribute?.('aria-hidden') !== 'true'
        );
        if (options.fromOverlay !== false && launcherLiveOpen) {
            const opened = game.ui_openTruthBook({
                fromOverlay: true,
                entryId,
                returnLabel: '返回炼金台',
                returnState,
            });
            return opened !== false ? true : false;
        }
        if (typeof game.ui_closeRuneLauncher === 'function') {
            const didClose = game.ui_closeRuneLauncher({ restoreFocus: false });
            if (didClose === false) return false;
        }
        game.ui_openTruthBook({ returnState });
        return this.selectEntryById(entryId);
    }

    openAlchemyTableFromTruthBook() {
        const game = this.mainGame;
        if (!game || game._pauseTruthBookOpen || game._overlayTruthBookOpen || typeof game.ui_openRuneLauncher !== 'function') return false;
        if (typeof game.ui_closeTruthBook === 'function') game.ui_closeTruthBook();
        game.ui_openRuneLauncher();
        return true;
    }

    showEntry(entry, btnElement, options = {}) {
        // 列表按钮或翻页可能持有上一个模式的条目，详情始终按当前认知重新取同一 ID。
        entry = this.getEntryById(entry.id) ?? entry;
        this.currentEntry = entry;
        this.ensureDetailChrome();
        const emptyState = document.getElementById('truth-empty-state');
        if (emptyState) emptyState.classList.add('hidden');
        const content = document.getElementById('truth-content');
        if (content) content.classList.remove('hidden');
        const iconEl = document.getElementById('truth-item-icon');
        if (iconEl) {
            iconEl.innerHTML = '';
            if (entry.iconSrc) {
                const img = document.createElement('img');
                img.src = entry.iconSrc;
                img.alt = entry.title || entry.name || '';
                img.loading = 'lazy';
                img.onerror = function() {
                    if (entry.kitIconId) {
                        const fallback = document.createElement('span');
                        fallback.innerHTML = renderGameIcon(entry.kitIconId, { size: 28 });
                        this.replaceWith(fallback);
                    } else {
                        this.replaceWith(document.createTextNode(entry.icon || '◇'));
                    }
                };
                iconEl.appendChild(img);
            } else if (entry.kitIconId) {
                iconEl.innerHTML = renderGameIcon(entry.kitIconId, { size: 28 });
            } else {
                iconEl.textContent = entry.icon || '◇';
            }
        }
        const nameEl = document.getElementById('truth-item-name');
        if (nameEl) nameEl.innerText = entry.title || entry.name;
        const descEl = document.getElementById('truth-item-desc');
        if (descEl) {
            const formatted = formatTruthBookRulesHtml(entry);
            if ('innerHTML' in descEl) {
                descEl.innerHTML = formatted;
            } else {
                descEl.innerText = entry.content || entry.desc || '';
            }
        }
        this.demoStepIdx = 0;
        this.renderTranscendentDetailCard(entry, descEl);
        const actionButton = document.getElementById('truth-entry-action');
        if (actionButton) {
            const action = entry.action;
            const canOpenAlchemyTable = action?.id === 'open_alchemy_table'
                && !this.mainGame?._pauseTruthBookOpen
                && !this.mainGame?._overlayTruthBookOpen;
            const canOpenTranscendentCodex = action?.id === 'open_transcendent_codex';
            const showAction = canOpenAlchemyTable || canOpenTranscendentCodex;
            actionButton.hidden = !showAction;
            actionButton.style.display = showAction ? 'inline-flex' : 'none';
            actionButton.textContent = showAction ? action.label : '';
            actionButton.onclick = canOpenAlchemyTable
                ? () => this.openAlchemyTableFromTruthBook()
                : (canOpenTranscendentCodex ? () => this.selectCategoryById('transcendent', { autoSelectFirst: true, openDetail: false }) : null);
        }
        const tagsCont = document.getElementById('truth-item-tags');
        if (tagsCont) {
            tagsCont.innerHTML = '';
            const category = this.getCategories().find(item => item.id === entry.categoryId);
            const tags = [category?.name, ...(entry.tags || [])].filter(Boolean);
            tags.forEach(tag => {
                const s = document.createElement('span');
                s.className = 'alch-chip is-gold text-[10px] font-bold px-2 py-0.5 tracking-wide';
                s.innerText = String(tag);
                tagsCont.appendChild(s);
            });
        }
        document.querySelectorAll('.truth-list-btn').forEach(b => {
            b.setAttribute('aria-current', String(b === btnElement));
            b.classList.remove('border-amber-400', 'bg-amber-950/40', 'is-selected', 'border-cyan-500', 'bg-cyan-900/30');
            b.classList.add('border-slate-700/60', 'bg-slate-800/50');
        });
        if (btnElement) {
            btnElement.classList.remove('border-slate-700/60', 'bg-slate-800/50');
            btnElement.classList.add('border-amber-400', 'bg-amber-950/40', 'is-selected');
        }
        const scrollBody = document.getElementById('truth-detail-scroll') || document.getElementById('truth-detail-scroll-body');
        if (scrollBody) scrollBody.scrollTop = 0;
        this.updateDetailPagerState();
        this.startDemo(entry);
        this.renderOrbPreviewCanvas(0.45);
        this.setDetailOpen(options.openDetail !== false);
    }

    /**
     * [Ver 15.1] 渲染超凡子弹 / 特殊传奇弹珠结构化详情卡（实时 drawCompositeAmmo 预览 Canvas + 门槛 + Ⅰ/Ⅱ/Ⅲ 阶表 + 搭配提示）
     */
    renderTranscendentDetailCard(entry, descEl) {
        if (typeof document === 'undefined') return;
        let cardEl = document.getElementById('truth-transcendent-card');
        const spec = entry?.transcendentCard || null;
        if (!spec) {
            if (cardEl) cardEl.classList?.add?.('hidden');
            this._orbPreviewCanvas = null;
            this._orbPreviewCtx = null;
            return;
        }
        if (!descEl || !descEl.parentElement) return;
        if (!cardEl) {
            cardEl = document.createElement('div');
            cardEl.id = 'truth-transcendent-card';
            if (typeof descEl.insertAdjacentElement === 'function') {
                descEl.insertAdjacentElement('afterend', cardEl);
            } else {
                descEl.parentElement.appendChild?.(cardEl);
            }
        }
        cardEl.classList?.remove?.('hidden');

        const isRefined = spec.kind === 'refined_form';
        this._selectedPreviewRank = isRefined ? 3 : (spec.defaultStacks || 3);

        const pillsHtml = isRefined
            ? [1, 2, 3].map(rk => `
                <button type="button" class="ttc-rank-pill ${rk === this._selectedPreviewRank ? 'is-active' : ''}" data-ttc-rank="${rk}">
                    ${ROMAN_RANKS[rk] || rk}阶
                </button>
            `).join('')
            : [1, 2, 3, 4, 5].map(st => `
                <button type="button" class="ttc-rank-pill ${st === this._selectedPreviewRank ? 'is-active' : ''}" data-ttc-rank="${st}" title="预览 ${st} 层品阶外观">
                    ${st}层
                </button>
            `).join('');

        const tone = resolveEntryDefaultTone(entry);
        const tiersHtml = (spec.tiers || []).map((t, idx) => {
            const activeRow = isRefined && t.rank === this._selectedPreviewRank;
            return `
                <div class="ttc-tier-row ${activeRow ? 'is-active' : ''}" data-ttc-tier-row="${t.rank}">
                    <span class="ttc-tier-badge">${idx + 1}. ${isRefined ? `${t.roman}阶` : t.roman}</span>
                    <div class="ttc-tier-body">
                        <div class="ttc-tier-head">
                            <span class="ttc-tier-title">${highlightDamageNumbersHtml(t.headline, tone)}</span>
                            <span class="ttc-tier-req">${highlightDamageNumbersHtml(t.reqText, tone)}</span>
                        </div>
                        <div class="ttc-tier-desc">${highlightDamageNumbersHtml(t.detail, tone)}</div>
                    </div>
                </div>
            `;
        }).join('');

        const orbCaption = isRefined ? '实时球体预览 · 点切阶位' : '1–5 层实时外观预览';
        cardEl.innerHTML = `
            <div class="ttc-top-row">
                <div class="ttc-orb-stage">
                    <canvas id="truth-orb-preview-canvas" width="96" height="96"></canvas>
                    <div style="display:flex;flex-direction:column;align-items:center;gap:4px;">
                        <span class="ttc-orb-caption">${orbCaption}</span>
                        <div class="ttc-rank-pills">${pillsHtml}</div>
                    </div>
                </div>
                <div class="ttc-summary-col">
                    <div class="ttc-threshold-box" style="border-left-color:${spec.accentColor || '#d4a644'};">
                        <span class="ttc-threshold-label">${spec.thresholdTitle}</span>
                        <span class="ttc-threshold-text">${highlightDamageNumbersHtml(spec.thresholdBanner, tone)}</span>
                        <span class="ttc-meta-sub">${highlightDamageNumbersHtml(spec.costLine, tone)}</span>
                    </div>
                </div>
            </div>
            <div class="ttc-tiers-list">${tiersHtml}</div>
            <div class="ttc-footer-chips">
                <div class="ttc-kv-chip">
                    <span class="ttc-kv-k">✦ 核心特性</span>
                    <span class="ttc-kv-v">${highlightDamageNumbersHtml(spec.coreTrait, tone)}</span>
                </div>
                <div class="ttc-kv-chip">
                    <span class="ttc-kv-k">⚡ 最佳搭配属性</span>
                    <span class="ttc-kv-v">${highlightDamageNumbersHtml(spec.bestSynergy, tone)}</span>
                </div>
                <div class="ttc-kv-chip is-wide">
                    <span class="ttc-kv-k">🛡️ 构筑与传承规则</span>
                    <span class="ttc-kv-v">${highlightDamageNumbersHtml(spec.contractNote, tone)}</span>
                </div>
            </div>
        `;

        this._orbPreviewCanvas = typeof cardEl.querySelector === 'function'
            ? cardEl.querySelector('#truth-orb-preview-canvas')
            : document.getElementById('truth-orb-preview-canvas');
        this._orbPreviewCtx = (this._orbPreviewCanvas && typeof this._orbPreviewCanvas.getContext === 'function')
            ? this._orbPreviewCanvas.getContext('2d')
            : null;

        if (typeof cardEl.querySelectorAll === 'function') {
            cardEl.querySelectorAll('[data-ttc-rank]').forEach((btn) => {
                btn.addEventListener?.('click', (e) => {
                    e?.stopPropagation?.();
                    const nextVal = Math.max(1, Number(btn.dataset?.ttcRank) || 1);
                    this._selectedPreviewRank = nextVal;
                    cardEl.querySelectorAll('[data-ttc-rank]').forEach((b) => {
                        b.classList?.toggle?.('is-active', Number(b.dataset?.ttcRank) === nextVal);
                    });
                    if (isRefined) {
                        cardEl.querySelectorAll('[data-ttc-tier-row]').forEach((row) => {
                            row.classList?.toggle?.('is-active', Number(row.dataset?.ttcTierRow) === nextVal);
                        });
                    }
                    this.renderOrbPreviewCanvas((this.simFrame || 0) / 60);
                });
            });
        }
    }

    /**
     * [Ver 15.1] 实时绘制真理之书详情区超凡/传奇子弹动态预览 Canvas（统一调用 drawCompositeAmmo 单引擎）
     */
    renderOrbPreviewCanvas(timeSec = 0) {
        const entry = this.currentEntry;
        const canvas = this._orbPreviewCanvas;
        const ctx = this._orbPreviewCtx;
        if (!entry?.transcendentCard || !canvas || !ctx) return;

        const w = canvas.width || 96;
        const h = canvas.height || 96;
        const cx = w / 2;
        const cy = h / 2;
        const accent = entry.accentColor || '#fde047';
        const recipe = typeof entry.buildPreviewRecipe === 'function'
            ? entry.buildPreviewRecipe(this._selectedPreviewRank)
            : entry.previewRecipe;
        if (!recipe) return;

        ctx.save();
        ctx.clearRect(0, 0, w, h);

        // 暗黑炼金聚光底槽
        const bg = ctx.createRadialGradient(cx, cy, 4, cx, cy, w * 0.48);
        bg.addColorStop(0, 'rgba(30, 41, 59, 0.72)');
        bg.addColorStop(0.65, 'rgba(11, 15, 25, 0.92)');
        bg.addColorStop(1, 'rgba(7, 10, 18, 1)');
        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, w, h);

        // 细炼金刻度环
        ctx.strokeStyle = 'rgba(212, 166, 68, 0.28)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(cx, cy, w * 0.41, 0, Math.PI * 2);
        ctx.stroke();

        // 统一单引擎绘制亮金琉璃+全特效子弹本体
        const bobY = Math.sin(timeSec * 2.6) * 1.5;
        drawCompositeAmmo(ctx, recipe, {
            x: cx,
            y: cy + bobY,
            radius: Math.min(w, h) * 0.22,
            angle: -Math.PI / 2 + Math.sin(timeSec * 1.15) * 0.28,
            time: timeSec,
            animated: true,
        });

        // 角落阶位/层数微标
        const isRefined = entry.transcendentCard.kind === 'refined_form';
        const badgeText = isRefined
            ? `${ROMAN_RANKS[this._selectedPreviewRank] || 'Ⅲ'}阶`
            : `${this._selectedPreviewRank}层`;
        ctx.fillStyle = accent;
        ctx.font = 'bold 10px monospace';
        ctx.textAlign = 'right';
        ctx.textBaseline = 'bottom';
        ctx.fillText(badgeText, w - 4, h - 3);
        ctx.restore();
    }

    setDetailViewMode(mode = 'info') {
        const nextMode = mode === 'demo' ? 'demo' : 'info';
        this.detailViewMode = nextMode;
        const content = document.getElementById('truth-content');
        if (content) {
            content.classList?.toggle?.('is-demo-focus', nextMode === 'demo');
            content.classList?.toggle?.('is-info-focus', nextMode !== 'demo');
        }
        const infoTab = document.getElementById('truth-view-tab-info');
        const demoTab = document.getElementById('truth-view-tab-demo');
        if (infoTab) infoTab.classList?.toggle?.('is-active', nextMode !== 'demo');
        if (demoTab) demoTab.classList?.toggle?.('is-active', nextMode === 'demo');
        if (nextMode === 'demo') {
            this.resize();
        }
    }

    cycleDemoSpeed() {
        const order = [1.0, 1.5, 2.0];
        const idx = order.indexOf(Number(this.demoSpeed) || 1.5);
        this.demoSpeed = order[(idx + 1) % order.length];
        const btn = document.getElementById('truth-demo-speed-btn');
        if (btn) btn.textContent = `${this.demoSpeed}×`;
        return this.demoSpeed;
    }

    resetDemo() { if (this.currentEntry) this.startDemo(this.currentEntry, 0); }

    startDemo(entry, stepIdx = 0) {
        if (!entry) return;
        if (this.demoGame) {
            try { pixiCleanupAllEffects(this.demoGame); } catch (_) {}
        }
        this.resize();
        if (!this.canvas || !this.ctx) {
            this.active = false;
            return;
        }
        const activeStep = Array.isArray(entry.demoSteps) && entry.demoSteps.length > 0
            ? entry.demoSteps[((Number(stepIdx) || 0) % entry.demoSteps.length + entry.demoSteps.length) % entry.demoSteps.length]
            : null;
        this.demoStepIdx = activeStep ? entry.demoSteps.indexOf(activeStep) : 0;
        this._demoCannonAngle = -Math.PI / 2;
        this._demoMuzzleFlash = 0;

        this.demoGame = createCombatContext(this.mainGame, this.canvas);
        if (this.pixelLayout) {
            this.demoGame.width = 360;
            this.demoGame.height = 430;
            this.demoGame.combatGridTopY = 54;
            this.demoGame.enemyHeight = 52;
        } else if (this.canvas && this.canvas.width > 0) {
            this.demoGame.width = this.viewWidth || this.canvas.width;
            this.demoGame.height = Math.max(410, this.viewHeight || this.canvas.height);
            this.demoGame.combatGridTopY = 54;
            this.demoGame.enemyHeight = 52;
        }
        const setupFn = typeof activeStep?.setup === 'function' ? activeStep.setup : entry.setup;
        if (typeof setupFn === 'function') {
            const owner = window.game;
            try {
                window.game = this.demoGame;
                setupFn(this.demoGame);
            } catch (err) {
                console.warn('[TruthBook] 词条演示初始化容错降级:', entry.id, err);
            } finally {
                window.game = owner;
            }
        }
        this.instructionIdx = 0;
        this.waitTimer = 0;
        this.simFrame = 0;
        this.demoSpeed = 1.5;
        this._demoSpeedAccum = 0;
        this.detailViewMode = 'info';
        this.scanLineY = 0;
        const logEl = document.getElementById('truth-demo-log');
        if (logEl) logEl.innerHTML = '';
        this.renderDemoStepBar(entry);
        const captionEl = document.getElementById('truth-demo-caption');
        if (captionEl) {
            captionEl.textContent = activeStep?.caption || entry.shortTitle || entry.title || '沙盘推演演示';
        }
        if (activeStep?.rank && entry.transcendentCard?.kind === 'refined_form') {
            this._selectedPreviewRank = activeStep.rank;
            const cardEl = document.getElementById('truth-transcendent-card');
            if (cardEl && typeof cardEl.querySelectorAll === 'function') {
                cardEl.querySelectorAll('[data-ttc-rank]').forEach((b) => {
                    b.classList?.toggle?.('is-active', Number(b.dataset?.ttcRank) === activeStep.rank);
                });
                cardEl.querySelectorAll('[data-ttc-tier-row]').forEach((row) => {
                    row.classList?.toggle?.('is-active', Number(row.dataset?.ttcTierRow) === activeStep.rank);
                });
            }
        }
        this.active = true;
        this.addLog(activeStep?.label ? `演练：${activeStep.label}` : '沙盘推演就绪', 'text-amber-300');
    }

    selectDemoStep(idx) {
        if (!this.currentEntry) return;
        this.startDemo(this.currentEntry, idx);
    }

    renderDemoStepBar(entry) {
        if (typeof document === 'undefined') return;
        const bar = document.getElementById('truth-demo-step-bar');
        if (!bar) return;
        const steps = Array.isArray(entry?.demoSteps) ? entry.demoSteps : [];
        if (steps.length <= 1) {
            bar.classList?.add?.('hidden');
            bar.innerHTML = '';
            return;
        }
        bar.classList?.remove?.('hidden');
        bar.innerHTML = '';
        steps.forEach((step, idx) => {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = `truth-demo-step-btn${idx === this.demoStepIdx ? ' is-active' : ''}`;
            btn.dataset.demoStepIdx = String(idx);
            btn.textContent = step.label || `效果 ${idx + 1}`;
            btn.onclick = (e) => {
                e?.stopPropagation?.();
                this.selectDemoStep(idx);
            };
            bar.appendChild(btn);
        });
    }

    resize() {
        if (!this.canvas) return;
        const parent = this.canvas.parentElement;
        if (parent) {
            const rect = parent.getBoundingClientRect();
            const dpr = window.devicePixelRatio || 1;
            if (rect.width <= 0 || rect.height <= 0) return;
            this.viewWidth = rect.width;
            this.viewHeight = rect.height;
            if (isPixelArtMode()) {
                // The viewfinder uses the same integer physical pixel size as the battlefield.
                const field = document.getElementById('gameCanvas');
                const cssPerPixel = this.mainGame.width / (field?.width || 1);
                const target = Number.isFinite(cssPerPixel) && cssPerPixel > 0
                    ? rect.width / cssPerPixel : rect.width / 1.5;
                this.pixelLayout = computePixelLayout(rect.width, rect.height, dpr, target);
                this.canvas.width = this.pixelLayout.bufW;
                this.canvas.height = this.pixelLayout.bufH;
                installPixelContextPatches(this.ctx, () => this.pixelLayout);
                beginPixelFrame(this.ctx, this.pixelLayout);
            } else {
                this.canvas.width = rect.width * dpr;
                this.canvas.height = rect.height * dpr;
                this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
            }
        }
    }

    update() {
        if (!this.active || !this.demoGame) return;
        const _realGame = window.game;
        window.game = this.demoGame;
        try {
            const spd = Math.max(0.5, Number(this.demoSpeed) || 1.5);
            this._demoSpeedAccum = (this._demoSpeedAccum || 0) + spd;
            const steps = Math.min(3, Math.floor(this._demoSpeedAccum));
            this._demoSpeedAccum -= steps;
            if (steps <= 0) return;

            for (let stepIdx = 0; stepIdx < steps; stepIdx++) {
                this.simFrame++;
                if (this._demoMuzzleFlash > 0) this._demoMuzzleFlash--;
                if (this.waitTimer > 0) {
                    this.waitTimer--;
                } else {
                    const activeStep = Array.isArray(this.currentEntry?.demoSteps)
                        ? this.currentEntry.demoSteps[this.demoStepIdx || 0]
                        : null;
                    const loop = (Array.isArray(activeStep?.loop) && activeStep.loop.length > 0)
                        ? activeStep.loop
                        : this.currentEntry?.loop;
                    if (loop && loop.length > 0) {
                        const inst = loop[this.instructionIdx % loop.length];
                        try { this.executeInstruction(inst); } catch (err) { console.warn('[TruthBook] 演示指令容错:', err); }
                        this.instructionIdx = (this.instructionIdx + 1) % loop.length;
                    }
                }
                const ts = 1.0;
                this.demoGame.enemies.forEach(e => {
                    e.update(ts, this.demoGame);
                });
                this.demoGame.projectiles.forEach(p => {
                    const margin = 16;
                    if (p.pos.x < margin || p.pos.x > this.demoGame.width - margin) {
                        p.vel.x *= -1;
                        p.pos.x = p.pos.x < margin ? margin : this.demoGame.width - margin;
                        if (p.config.bounce) p.config.bounce--;
                    }
                    if (p.pos.y < margin) {
                        p.vel.y *= -1;
                        p.pos.y = margin;
                        if (p.config.bounce) p.config.bounce--;
                    }
                    p.update(this.demoGame.width, this.demoGame.height, this.demoGame.enemies, shot => this.demoGame.spawn_spawnBullet(shot.x, shot.y, shot.vel, shot.config, p.shotId), ts);
                });
                this.demoGame.particles.forEach(p => p.update(ts));
                this.demoGame.spores.forEach(s => s.update(ts, this.demoGame));
                this.demoGame.floatingTexts.forEach(f => {
                    f.update(ts);
                    if (f instanceof FloatingText && f.life <= 0) f.active = false;
                    else if (f.life !== undefined) { f.pos.y -= 0.5; f.life--; }
                });
                this.demoGame.affixSkillVFXList.forEach(fx => fx.update(ts));
                this.demoGame.shockwaves.forEach(s => s.update(ts));
                this.demoGame.lightningBolts.forEach(l => l.update(ts));
                this.demoGame.fireWaves.forEach(f => f.update(ts));
                this.demoGame.healWaves.forEach(h => h.update(ts, this.demoGame));
                try { this.demoGame.combat_refine_updateRuntime?.(ts, null); } catch (_) {}
                try { this.demoGame.combat_wind_updateButterflyCircles?.(ts); } catch (_) {}
                try { this.demoGame.combat_wind_updateButterflyBlades?.(ts); } catch (_) {}
                try { this.demoGame.combat_wind_updateStormCores?.(ts); } catch (_) {}
                try { this.demoGame.combat_wind_updateActiveCyclones?.(ts); } catch (_) {}
                try { this.demoGame.combat_wind_updateActiveStrangles?.(ts); } catch (_) {}
                try { this.demoGame.combat_wind_updateActiveTunnels?.(ts); } catch (_) {}
                if (Array.isArray(this.demoGame.sonSwordQueue) && this.demoGame.sonSwordQueue.length > 0 && typeof this.demoGame.combat_updateSonSwords === 'function') {
                    try { this.demoGame.combat_updateSonSwords(ts); } catch (_) {}
                }
                if (Array.isArray(this.demoGame.sonSwords)) {
                    this.demoGame.sonSwords.forEach(sw => {
                        try { sw?.update?.(ts, this.demoGame.enemies, this.demoGame); } catch (_) {}
                    });
                    this.demoGame.sonSwords = this.demoGame.sonSwords.filter(sw => sw && sw.active !== false);
                }
                if (Array.isArray(this.demoGame.swordQis)) {
                    this.demoGame.swordQis.forEach(sq => {
                        try { sq?.update?.(ts, this.demoGame.enemies, this.demoGame); } catch (_) {}
                    });
                    this.demoGame.swordQis = this.demoGame.swordQis.filter(sq => sq && sq.active !== false && (sq.life === undefined || sq.life > 0));
                }
                if (Array.isArray(this.demoGame.slashAnims)) {
                    this.demoGame.slashAnims.forEach(sa => {
                        try { sa?.update?.(ts); } catch (_) {}
                    });
                    this.demoGame.slashAnims = this.demoGame.slashAnims.filter(sa => sa && sa.active !== false);
                }
                if (Array.isArray(this.demoGame.activeWindMatrices)) {
                    this.demoGame.activeWindMatrices.forEach(m => {
                        if (m && m.active) {
                            m.timer = (m.timer || 0) + ts;
                            if (m.duration && m.timer >= m.duration) m.active = false;
                        }
                    });
                    this.demoGame.activeWindMatrices = this.demoGame.activeWindMatrices.filter(m => m && m.active);
                }
                if (Array.isArray(this.demoGame.iceWaves)) {
                    this.demoGame.iceWaves.forEach(iw => {
                        try { iw?.update?.(ts); } catch (_) {}
                    });
                    this.demoGame.iceWaves = this.demoGame.iceWaves.filter(iw => iw && (iw.life === undefined || iw.life > 0));
                }

                const filterAndRelease = (arr, keep, release) => {
                    if (!Array.isArray(arr)) return arr;
                    for (const it of arr) { if (it && !keep(it)) release(it); }
                    return arr.filter(keep);
                };
                this.demoGame.projectiles = filterAndRelease(this.demoGame.projectiles, p => p.active,
                    p => { if (typeof p.releasePixiResources === 'function') p.releasePixiResources(); });
                this.demoGame.particles = filterAndRelease(this.demoGame.particles, p => p.life > 0,
                    p => { if (p._pixi || p._pixiSprite) pixiCleanupAllEffects({ particles: [p] }); });
                this.demoGame.spores = this.demoGame.spores.filter(s => s.active);
                this.demoGame.floatingTexts = filterAndRelease(this.demoGame.floatingTexts, f => f.life > 0,
                    f => { if (f._pixi) { floatingText_pixiDestroy(f._pixi); f._pixi = null; } });
                this.demoGame.affixSkillVFXList = filterAndRelease(this.demoGame.affixSkillVFXList, fx => !fx.dead,
                    fx => { if (fx._pixi) { affixSkillVFX_pixiDestroy(fx._pixi); fx._pixi = null; } });
                this.demoGame.shockwaves = filterAndRelease(this.demoGame.shockwaves, s => s.alpha > 0,
                    s => { if (s._pixi) { shockwave_pixiDestroy(s._pixi); s._pixi = null; } });
                this.demoGame.lightningBolts = filterAndRelease(this.demoGame.lightningBolts, l => l.life > 0,
                    l => { if (l._pixi) { lightningBolt_pixiDestroy(l._pixi); l._pixi = null; } });
                this.demoGame.fireWaves = filterAndRelease(this.demoGame.fireWaves, f => f.life > 0,
                    f => { if (f._pixi) { fireWave_pixiDestroy(f._pixi); f._pixi = null; } });
                this.demoGame.healWaves = filterAndRelease(this.demoGame.healWaves, h => h.life > 0,
                    h => { if (h._pixi) { healWave_pixiDestroy(h._pixi); h._pixi = null; } });
            }

            const timeDisplay = document.getElementById('truth-sim-time');
            if (timeDisplay && this.simFrame % 4 === 0) {
                timeDisplay.innerText = this.simFrame.toString().padStart(4, '0');
            }
            this.draw();
            this.renderOrbPreviewCanvas(this.simFrame / 60);
        } finally {
            window.game = _realGame;
        }
    }

    executeInstruction(inst) {
        if (!inst) return;
        switch(inst.type) {
            case 'log': this.addLog(inst.text); break;
            case 'wait': this.waitTimer = inst.frames; break;
            case 'enemy_turn': 
                const actor = this.demoGame.enemies[inst.targetIdx || 0];
                if (actor) {
                    actor.hasActedThisTurn = false;
                    game_phase.phase_enemy_processTurn.call(this.demoGame, actor);
                }
                break;
            case 'spawn_projectile':
                const px = inst.x || this.demoGame.width / 2;
                const py = inst.y ?? (this.demoGame.height - 42);
                const angle = -Math.PI / 2 + (Math.random() - 0.5) * 0.08;
                let pvel;
                if (inst.vel) {
                    const vx = Number(inst.vel.x) || 0;
                    const vy = Number(inst.vel.y) || -13.5;
                    const spd = Math.hypot(vx, vy) || 13.5;
                    const targetSpd = (!inst.rawSpeed && spd < 12) ? 13.5 : spd;
                    const scale = targetSpd / spd;
                    pvel = new Vec2(vx * scale, vy * scale);
                } else {
                    pvel = new Vec2(Math.cos(angle) * 13.5, Math.sin(angle) * 13.5);
                }
                this._demoCannonAngle = Math.atan2(pvel.y, pvel.x);
                this._demoMuzzleFlash = 14;
                const rawConfig = inst.config || {};
                const config = {
                    ...rawConfig,
                    ...(rawConfig._refine ? { _refine: JSON.parse(JSON.stringify(rawConfig._refine)) } : {}),
                    ...(rawConfig.nestedPayload ? { nestedPayload: { ...rawConfig.nestedPayload } } : {}),
                };
                if (config.isLaser && config.laser > 0) {
                    this.demoGame.combat_laser_fire(px, py, pvel, config);
                } else if ((config.scatter || 0) > 0 && !inst.inScatterFan && config.type !== 'flying_sword') {
                    const pelletCount = Math.min(5, Math.max(3, 2 + Math.floor((config.scatter || 0) / 2)));
                    const baseAng = Math.atan2(pvel.y, pvel.x);
                    const spd = Math.hypot(pvel.x, pvel.y) || 13.5;
                    const spread = 0.28;
                    for (let i = 0; i < pelletCount; i++) {
                        const t = pelletCount === 1 ? 0 : (i / (pelletCount - 1) - 0.5);
                        const a = baseAng + t * spread;
                        const fanCfg = i === Math.floor(pelletCount / 2)
                            ? config
                            : { ...config, _refine: config._refine ? JSON.parse(JSON.stringify(config._refine)) : undefined };
                        this.demoGame.spawn_spawnBullet(px, py, new Vec2(Math.cos(a) * spd, Math.sin(a) * spd), fanCfg);
                    }
                } else {
                    this.demoGame.spawn_spawnBullet(px, py, pvel, config);
                }
                break;
            case 'next_step':
            case 'reset': {
                this.waitTimer = inst.delay || 45;
                const steps = Array.isArray(this.currentEntry?.demoSteps) ? this.currentEntry.demoSteps : null;
                if (steps && steps.length > 1) {
                    const nextIdx = (this.demoStepIdx + 1) % steps.length;
                    this.addLog(`切换至 ${steps[nextIdx]?.label || `效果 ${nextIdx + 1}`}`, 'text-amber-200');
                    this.startDemo(this.currentEntry, nextIdx);
                } else {
                    this.addLog('重新推演', 'text-amber-200');
                    this.startDemo(this.currentEntry, 0);
                }
                break;
            }
        }
    }

    addLog(text, colorClass = 'text-cyan-400') {
        const logCont = document.getElementById('truth-demo-log');
        if (!logCont) return;
        logCont.className = `font-mono text-[9.5px] truncate max-w-[44%] shrink-0 text-right ${colorClass}`;
        logCont.textContent = String(text ?? '');
    }

    draw() {
        const ctx = this.ctx;
        const w = this.viewWidth;
        const h = this.viewHeight;
        if (!ctx || !this.demoGame || !w || !h) return;
        const gameW = Math.max(1, this.demoGame.width || w);
        const gameH = Math.max(1, this.demoGame.height || h);
        if (this.pixelLayout) beginPixelFrame(ctx, this.pixelLayout);
        ctx.clearRect(0, 0, w, h);
        if (this.pixelLayout) {
            ctx.fillStyle = '#101722';
            ctx.fillRect(0, 0, w, h);
            const cell = Math.max(4, 24 * this.pixelLayout.cssPerArtPx);
            ctx.fillStyle = '#263442';
            for (let x = 0; x < w; x += cell) {
                for (let y = 0; y < h; y += cell) ctx.fillRect(x, y, this.pixelLayout.cssPerArtPx, this.pixelLayout.cssPerArtPx);
            }
        } else {
            const gridSize = 60;
            this.gridOffset = (this.gridOffset + 0.5) % gridSize;
            ctx.strokeStyle = 'rgba(6, 182, 212, 0.08)';
            ctx.lineWidth = 1;
            ctx.beginPath();
            for (let x = 0; x <= w; x += gridSize) { ctx.moveTo(x, 0); ctx.lineTo(x, h); }
            for (let y = this.gridOffset; y <= h; y += gridSize) { ctx.moveTo(0, y); ctx.lineTo(w, y); }
            ctx.stroke();
        }
        ctx.save();
        const padding = 6;
        const scale = Math.max(0.05, Math.min((w - padding) / gameW, (h - padding) / gameH));
        const offsetX = (w - gameW * scale) / 2;
        const offsetY = (h - gameH * scale) / 2;
        ctx.translate(offsetX, offsetY);
        ctx.scale(scale, scale);
        ctx.strokeStyle = '#1e293b'; ctx.lineWidth = 4; ctx.strokeRect(0, 0, gameW, gameH);
        const prevDemoCtx = this.demoGame.ctx;
        this.demoGame.ctx = ctx;
        try {
            try { render_system.render_refineGroundEffects?.call(this.demoGame, ctx); } catch (_) {}
            try { render_system.render_windAnchors?.call(this.demoGame); } catch (_) {}
            if (Array.isArray(this.demoGame.activeWindMatrices)) {
                this.demoGame.activeWindMatrices.forEach(m => {
                    try { render_system.render_singleWindMatrix?.call(this.demoGame, m); } catch (_) {}
                });
            }
            try { this.demoGame.combat_wind_drawButterflyCircles?.(ctx); } catch (_) {}
            try { this.demoGame.combat_wind_drawButterflyBlades?.(ctx); } catch (_) {}
            try { this.demoGame.combat_wind_drawStormCores?.(ctx); } catch (_) {}
            this.demoGame.enemies.forEach(e => e.draw(ctx));
            this.demoGame.projectiles.forEach(p => p.draw(ctx));
            if (Array.isArray(this.demoGame.sonSwords)) {
                this.demoGame.sonSwords.forEach(sw => { try { sw?.draw?.(ctx); } catch (_) {} });
            }
            if (Array.isArray(this.demoGame.swordQis)) {
                this.demoGame.swordQis.forEach(sq => { try { sq?.draw?.(ctx); } catch (_) {} });
            }
            if (Array.isArray(this.demoGame.slashAnims)) {
                this.demoGame.slashAnims.forEach(sa => { try { sa?.draw?.(ctx); } catch (_) {} });
            }
            try { render_system.render_refineOverlayEffects?.call(this.demoGame, ctx); } catch (_) {}
        } finally {
            this.demoGame.ctx = prevDemoCtx;
        }
        this.demoGame.particles.forEach(p => p.draw ? p.draw(ctx) : null);
        // [修复] 绘制分身孢子
        this.demoGame.spores.forEach(s => s.draw(ctx));
        this.demoGame.shockwaves.forEach(s => s.draw(ctx));
        this.demoGame.lightningBolts.forEach(l => l.draw(ctx));
        this.demoGame.fireWaves.forEach(f => f.draw(ctx));
        if (Array.isArray(this.demoGame.iceWaves)) {
            this.demoGame.iceWaves.forEach(iw => { try { iw?.draw?.(ctx); } catch (_) {} });
        }
        this.demoGame.healWaves.forEach(h => h.draw(ctx));
        this.demoGame.affixSkillVFXList.forEach(fx => fx.draw(ctx));
        this.demoGame.floatingTexts.forEach(f => f.draw(ctx));
        // 绘制底部黄铜炼金发射炮座与瞄准虚线，让玩家看清从发射到命中的完整弹道
        {
            const cannonX = gameW * 0.5;
            const cannonY = gameH - 26;
            const cannonAng = Number.isFinite(this._demoCannonAngle) ? this._demoCannonAngle : -Math.PI / 2;
            ctx.save();
            ctx.translate(cannonX, cannonY);
            if (!this.demoGame.projectiles || this.demoGame.projectiles.length === 0) {
                ctx.save();
                ctx.strokeStyle = 'rgba(103, 232, 249, 0.24)';
                ctx.lineWidth = 1.5;
                ctx.setLineDash([4, 6]);
                ctx.beginPath();
                ctx.moveTo(0, -14);
                ctx.lineTo(Math.cos(cannonAng) * 145, Math.sin(cannonAng) * 145);
                ctx.stroke();
                ctx.restore();
            }
            ctx.rotate(cannonAng + Math.PI / 2);
            // 炮管
            ctx.fillStyle = '#07060c';
            ctx.fillRect(-7, -24, 14, 22);
            ctx.fillStyle = '#a6823c';
            ctx.fillRect(-5, -22, 10, 18);
            ctx.fillStyle = '#f4c856';
            ctx.fillRect(-3, -21, 3, 15);
            // 炮座基盘
            ctx.beginPath();
            ctx.arc(0, 0, 13, 0, Math.PI * 2);
            ctx.fillStyle = '#181d25';
            ctx.fill();
            ctx.lineWidth = 2;
            ctx.strokeStyle = '#d4a644';
            ctx.stroke();
            ctx.beginPath();
            ctx.arc(0, 0, 5, 0, Math.PI * 2);
            ctx.fillStyle = this._demoMuzzleFlash > 0 ? '#fef08a' : '#38bdf8';
            ctx.fill();
            if (this._demoMuzzleFlash > 0) {
                ctx.globalAlpha = Math.min(1, this._demoMuzzleFlash / 14);
                ctx.fillStyle = '#fde047';
                ctx.beginPath();
                ctx.arc(0, -25, 8, 0, Math.PI * 2);
                ctx.fill();
            }
            ctx.restore();
        }
        // [v174.1] 移除青色 CRT 扫描线叠层，避免污染工坊写实底图
        ctx.restore();
    }
}

// ==================== createCombatContext 工厂函数 ====================
/**
 * 创建演示用的战斗上下文对象。
 *
 * 演示直接复用子系统的原始方法。主实例的方法已 bind 到正式局，无法用 .call 重定向。
 *
 * @param {object} mainGame - 主游戏实例（已混入所有 Mixin 方法）
 * @param {HTMLCanvasElement} canvas - 演示画布（供 combat_wind 系列方法读取尺寸）
 * @returns {object} 包含完整战斗状态与方法的演示上下文
 */
function createCombatContext(mainGame, canvas) {
    // @section:demo_state_seed - 演示状态初始化
    const context = {
        // ── 全局配置引用（演示环境需要访问 CONFIG）────────────────────────────
        CONFIG: CONFIG,
        perfQualityLevel: mainGame.perfQualityLevel,
        roundDamageHistory: [],
        prevRoundDamage: 0,
        affixSkillVFXList: [],
        
        // ── 画布与尺寸 ────────────────────────────────────────────────────────
        canvas: canvas,
        ctx: canvas ? canvas.getContext('2d') : null,
        width: canvas ? (canvas.width || 600) : 600,
        height: canvas ? (canvas.height || 800) : 800,
        enemyWidth: 60,
        enemyHeight: 60,
        combatGridTopY: 90, 
        enemies: [],
        projectiles: [],
        particles: [],
        // [Perf] 与主 game 实例保持字段一致，避免 spawn_createParticle 访问 undefined
        particleCounts: { wind_slash: 0, line: 0, ember: 0, mist: 0, shard: 0, spark: 0, smoke: 0 },
        _particlePool: [],
        floatingTexts: [],
        shockwaves: [],
        lightningBolts: [],
        spores: [],
        fireWaves: [],
        healWaves: [],
        sonSwords: [],
        sonSwordQueue: [],
        swordQis: [],
        slashAnims: [],
        runeLootItems: [],
        windAnchors: [],
        activeWindMatrices: [],
        windMatrixDuration: 40,
        windBladeAngle: 0,
        _refinePrevIsEnemyTurn: false,
        butterflyCircles: [],
        butterflyBlades: [],
        stormCores: [],
        windTunnels: [],
        scorchedCells: [],
        icePillars: [],
        swordWalls: [],
        lightningRods: [],
        clusterMeteors: [],
        lightningFences: [],
        activeCyclones: [],
        activeStrangles: [],
        activeTunnels: [],
        laserBeams: [],
        iceWaves: [],
        activeElementResonances: {},
        _activeRunewordIds: new Set(),
        suppressCombatEffects: false,
        showDamageNumbers: true,
        phase: 'combat',
        isEnemyTurn: false,
        hasCombatWall: true,
        isDemo: true,
        round: 1,
        bossHistory: [],
        timeScale: 1.0,
        slowMotionTimer: 0,
        screenShake: 0,
        waveMomentumTimer: 0,
        defeatLineY: 570,
        roundDamage: 0,
        currentShotDamage: 0,
        currentShotDamageByAttr: {},
        shotDamageHistory: [],
        shotIdCounter: 0,
        shotDamageMap: new Map(),
        frameDamageAccumulator: 0,
        runeGrid: Array(9).fill(null),
        runeInventory: [],
        activeRunewordEffects: {},
        activeRunewordStats: {},
        skillPoints: 0,
        activeSkills: [],
        unlockedSkills: [],
        equippedSkillIds: [],
        purchasedSkillIds: [],
        skillChargeActualValue: 0,
        skillChargeTempValue: 0,
        skillChargeLevel: 0,
        runeChargeValue: 0,
        runeChargeLevel: 0,
        runeChargeCurrentRune: null,
        runeChargeCurrentLevel: 1,
        ammoQueue: [],
        burstQueue: [],
        ownedRelics: [],
        score: 0,
        scoreMultiplier: 1.0,
        spawnedEnemiesInRound: 0,
        postBossMultiplier: 1.0,
        uiCache: null,
        triggerScreenShake(amount) {
            this.screenShake = amount;
        },
        ui_triggerScreenShake() {},

        // The demo owns its geometry, entities and combat bookkeeping.
        sys_getCombatBounds() {
            return { left: 0, right: this.width, top: 0, bottom: this.height, width: this.width, height: this.height };
        },
        sys_getCombatColumnCenterX(col) {
            return col * this.enemyWidth + this.enemyWidth / 2;
        },
        combat_recordDamage() {},
        combat_triggerBigDamageSlowMo() {},
        combat_triggerHitStop() {},
        combat_addSkillCharge() {},
        triggerChromaticAberration() {},
        spawn_addScore() {},
        spawn_addSkillPoint() {},
        spawn_createHitFeedback() {},
        combat_runeCharge_update() {},
        combat_runeCharge_draw() {},
        combat_skillCharge_updateUI() {},
        ui_updateUI() {},
        ui_updateRoundDamage() {}
    };
    // Bind simulation methods to the miniature. Main Game's bound methods always mutate the live run.
    for (const subsystem of [spawn_system, combat_system, calc_utils, render_system]) {
        for (const [key, fn] of Object.entries(subsystem)) {
            if (typeof fn === 'function' && !(key in context)) context[key] = fn.bind(context);
        }
    }
    return context;
}

export {
    UIManager,
    TrainingGround,
    TruthBook,
    TRUTH_BOOK_DATA,
    TRUTH_BOOK_CATEGORIES,
    TRUTH_BOOK_TRANSCENDENT_ENTRIES,
    buildTruthBookEntries,
    buildTranscendentCodexEntries,
    buildTranscendentPreviewRecipe,
    UI_TERMINOLOGY,
    hasBlockingOverlayOpen,
};
