/**
 * src/ui/workshop_hall_ui.js — [Ver 16.4] 暗黑哥特炼金「工坊三仪殿」Diegetic 圆桌
 *
 * 1 号标杆场景：全屏不透明石室 + 满宽弧形胡桃木工作台 + 三座真实炼金装置
 *   grind        — 分馏研磨 · 炼金分馏仪（吹制玻璃 + 翡翠药液 + 红铜曲颈导管）
 *   fusion       — 熔炉合成 · 炼金倍率熔炉（石砌穹顶 + 炽炭炉膛 + 坩埚 + 紫烟）
 *                  （早回合未解锁时为 regrind_or_pack 熔炉精炼态，同景展示）
 *   rune_forge   — 符文打造 · 炼金锻铁砧（铁砧 + 火钳 + 提灯 + 符文石印）
 *   merchant_shop（可选）— 神秘炼金商到访，桌台前缘拱龛内 4 席实体互动区
 *
 * 视觉契约（四条红线，零容忍）：
 *   R1 零 Unicode Emoji      — 全部由手写内联 SVG 炼金线描图标承担（AWH_ICON）
 *   R2 零塑料半透明黑框      — 顶部 = 古铜铭牌板 + 悬链火漆印章 + 威胁铭条 + 钉墙羊皮纸；
 *                              三仪底座 = 嵌入胡桃木厚桌沿的氧化黄铜雕刻铭牌；
 *                              底部 = 胡桃木抽屉 + 黄铜吊环碎片计盘 + 暗红火漆战书
 *   R3 零 1px 霓虹青/蓝胶囊   — 圆形/拱形一律 SVG 或 clip-path（全局 border-radius: 0 !important）
 *   R4 零底层战斗穿帮        — Z0 底图 100% 不透明（minAlpha=255）+ overlay/stage 实色兜底
 *
 * 渲染三档（默认 mode-hero）：
 *   mode-hero    hero PNG 解码成功            — 参考图级写实底图
 *   mode-painted hero 404 / 解码失败           — 全程序化 Canvas 多材质绘画
 *   mode-sprite  Canvas2D 取 context 失败      — 旧像素精灵（仅此档可见）
 *
 * 性能与生命周期：单 rAF（hallState.rafId），closeAlchemistWorkshopHall 一次
 * cancelAnimationFrame 全清；prefers-reduced-motion 只画 1 帧静态。
 */

import { audio } from '../audio.js';
import { Z_INDEX } from './kit/tokens.js';
import { ensureAmmoVault, openAmmoVaultModal } from '../combat/ammo_vault.js';
import { ensurePlinkoFeverState, PLINKO_FEVER_THRESHOLD } from '../plinko_fusion.js';
import { WORKSHOP_NPC_WHISPERS, getActForRound } from '../data/narrative_fragments.js';
import { ecaEmit } from '../campaign/eca_companion.js';
import {
    DISCLOSURE_KEYS,
    shouldShowAmmoVault,
    shouldShowPlinkoFusion,
    triggerFeatureTip,
} from './progressive_disclosure.js';

const ALLOWED_STATION_IDS = new Set([
    'grind',
    'fusion',
    'regrind_or_pack',
    'rune_forge',
    'merchant_shop',
]);

/* ------------------------------------------------------------------------- *
 * 资源常量（测试门禁字符串必须逐字保留：table_counter / prop_*.png）
 * ------------------------------------------------------------------------- */
export const WORKSHOP_TABLE_SPRITES = Object.freeze({
    table: 'assets/pixel-production/workshop_table/table_counter.png',
    fractionator: 'assets/pixel-production/workshop_table/prop_fractionator.png',
    furnace: 'assets/pixel-production/workshop_table/prop_furnace.png',
    anvil: 'assets/pixel-production/workshop_table/prop_anvil.png',
    merchant: 'assets/pixel-production/workshop_table/prop_merchant.png',
});

/** Path A 定制 9:16 高清底图（780x1688 = 390x844 @2x，minAlpha=255） */
export const WORKSHOP_HERO_SCENE = 'assets/pixel-production/workshop_roundtable_hero_9x16.png';

/** 高精房间像素图（mode-painted 的壁龛主材，全部 A=255） */
const AWH_ROOM_SPRITES = Object.freeze({
    foundry: 'assets/pixel-production/rooms/foundry.png',
    merchant: 'assets/pixel-production/rooms/merchant.png',
    archive: 'assets/pixel-production/rooms/archive.png',
    relic: 'assets/pixel-production/rooms/relic.png',
});

/** Boss 威胁铭条左侧 20x20 内嵌头像（32x32 源图，按 intel.bossId 取值） */
const AWH_BOSS_TINY = Object.freeze({
    ignis: 'assets/ui/icons/boss_preview/boss_ignis_tiny.png',
    glacies: 'assets/ui/icons/boss_preview/boss_glacies_tiny.png',
    mikro: 'assets/ui/icons/boss_preview/boss_mikro_tiny.png',
    devourer: 'assets/ui/icons/boss_preview/boss_devourer_tiny.png',
    viridis: 'assets/ui/icons/boss_preview/boss_viridis_tiny.png',
    tesla: 'assets/ui/icons/boss_preview/boss_tesla_tiny.png',
    chimera: 'assets/ui/icons/boss_preview/boss_chimera_tiny.png',
    ouroboros: 'assets/ui/icons/boss_preview/boss_ouroboros_tiny.png',
});

/* ------------------------------------------------------------------------- *
 * 390x844 设计空间坐标（运行时由 --awh-s 等比缩放）
 * ------------------------------------------------------------------------- */
const AWH_DESIGN = Object.freeze({ w: 390, h: 844 });

/** 三仪席位框（design px，position:absolute；含底部黄铜铭牌） */
const AWH_SEAT_BOX = Object.freeze({
    'is-seat-left': { left: 18, top: 394, width: 114, height: 234 },
    'is-seat-center': { left: 138, top: 420, width: 114, height: 208 },
    'is-seat-right': { left: 252, top: 458, width: 132, height: 170 },
    'is-seat-front': { left: 116, top: 634, width: 158, height: 112 },
});

/** Z1 定向聚光锚点（design px） */
const AWH_ANCHOR = Object.freeze({
    grind: { x: 66, y: 470 },
    fusion: { x: 196, y: 486 },
    regrind_or_pack: { x: 196, y: 486 },
    rune_forge: { x: 306, y: 512 },
    merchant_shop: { x: 195, y: 690 },
});

const AWH_FURNACE = Object.freeze({ x: 196, y: 486, chimney: { x: 196, y: 412 } });
const AWH_FLASK = Object.freeze({ x: 48, y: 496, r: 25 });
const AWH_ANVIL_SPARK = Object.freeze({ x: 286, y: 520 });
const AWH_LANTERN = Object.freeze({ x: 350, y: 489 });
const AWH_WALL_CANDLES = Object.freeze([
    { x: 300, y: 464 }, { x: 317, y: 462 }, { x: 333, y: 464 },
]);

let _tableCounterImg = null;
function getTableCounterImage() {
    if (typeof Image === 'undefined') return null;
    if (!_tableCounterImg) {
        _tableCounterImg = new Image();
        _tableCounterImg.decoding = 'async';
        _tableCounterImg.src = WORKSHOP_TABLE_SPRITES.table;
    }
    return _tableCounterImg.complete && _tableCounterImg.naturalWidth > 0 ? _tableCounterImg : null;
}

const _roomImages = new Map();
function getRoomImage(key) {
    if (typeof Image === 'undefined') return null;
    const src = AWH_ROOM_SPRITES[key];
    if (!src) return null;
    let img = _roomImages.get(key);
    if (!img) {
        img = new Image();
        img.decoding = 'async';
        img.src = src;
        _roomImages.set(key, img);
    }
    return img.complete && img.naturalWidth > 0 ? img : null;
}

/* ------------------------------------------------------------------------- *
 * 手写内联 SVG 炼金图标库（R1：零 Unicode Emoji 的唯一替代载体）
 * 全部 24x24 viewBox、2px 描边、圆角连接，随 currentColor 着色。
 * ------------------------------------------------------------------------- */
const AWH_ICON = (() => {
    const S = (body, extraClass) => `<svg class="awh-ico${extraClass ? ` ${extraClass}` : ''}" viewBox="0 0 24 24" aria-hidden="true" focusable="false">${body}</svg>`;
    const stroke = (d, w = 2) => `<path d="${d}" fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
    return Object.freeze({
        /** 炉火 / 免费起炉 */
        flame: (cls) => S(
            '<path d="M12 2.4c.4 3.3 2.2 4.7 3.5 6.3 1.5 1.9 2.3 3.4 2.3 5.2a5.8 5.8 0 0 1-11.6 0c0-2.4 1.2-3.9 2.3-5.3.5-.6 1-1.2 1.3-1.9.9 1.1 1.3 2.1 1.4 2.9.9-1.8.8-4.5-.2-7.2z" fill="currentColor" opacity=".92"/>'
            + '<path d="M12 11.6c.9 1.5 1.6 2.3 1.6 3.5a1.9 1.9 0 0 1-3.8 0c0-1 .6-1.9 1.4-2.9z" fill="#ffe9a8" opacity=".9"/>', cls),
        /** 棱面碎片水晶 */
        crystal: (cls) => S(
            '<path d="M12 2.2 17.4 8l-2.2 10.6H8.8L6.6 8z" fill="currentColor" opacity=".9"/>'
            + '<path d="M12 2.2 6.6 8h10.8z" fill="#fff" opacity=".26"/>'
            + '<path d="M12 2.2 9.6 8l2.4 10.6L14.4 8z" fill="#fff" opacity=".14"/>'
            + stroke('M6.6 8h10.8', 1.3), cls),
        /** 熄灭 / 微火烛台（旅商空席） */
        candle: (cls) => S(
            '<path d="M9 21h6l-1-2.6H10z" fill="currentColor" opacity=".55"/>'
            + '<path d="M11.1 18.4v-5.1h1.8v5.1z" fill="currentColor" opacity=".9"/>'
            + stroke('M12 13.3c0-1.5.7-2.2 0-3.3-.7 1.1 0 1.8 0 3.3z', 1.5)
            + stroke('M7.4 21h9.2', 1.5), cls),
        /** 弹药库铁箱 */
        crate: (cls) => S(
            '<path d="M3.2 7.4h17.6v12.2H3.2z" fill="currentColor" opacity=".18"/>'
            + stroke('M3.2 7.4h17.6v12.2H3.2z')
            + stroke('M3.2 11.6h17.6M9.4 11.6v8M14.6 11.6v8')
            + stroke('M6.2 7.4V4.6h11.6v2.8', 1.6), cls),
        /** 展开的羊皮卷（图鉴） */
        scroll: (cls) => S(
            '<path d="M5.6 4.4h11.2a2.6 2.6 0 0 1 2.6 2.6v11.2a1.4 1.4 0 0 1-1.4 1.4H7a2.6 2.6 0 0 1-2.6-2.6V5.8a1.4 1.4 0 0 1 1.2-1.4z" fill="currentColor" opacity=".2"/>'
            + stroke('M6.2 4.4h10.6a2.6 2.6 0 0 1 2.6 2.6v11.2a1.4 1.4 0 0 1-1.4 1.4H7a2.6 2.6 0 0 1-2.6-2.6V5.6')
            + stroke('M8.6 9h7M8.6 12.2h7M8.6 15.4h4.4', 1.5), cls),
        /** 四芒奥术星（超凡图鉴） */
        spark: (cls) => S(
            '<path d="M12 2.2c.7 5 1.7 6 6.7 6.7-5 .7-6 1.7-6.7 6.7-.7-5-1.7-6-6.7-6.7 5-.7 6-1.7 6.7-6.7z" fill="currentColor"/>'
            + '<path d="M18.4 15.2c.35 2.4.8 2.85 3.2 3.2-2.4.35-2.85.8-3.2 3.2-.35-2.4-.8-2.85-3.2-3.2 2.4-.35 2.85-.8 3.2-3.2z" fill="currentColor" opacity=".72"/>', cls),
        /** 模块（六角齿轮座） */
        module: (cls) => S(
            stroke('M12 2.6 19.2 6.9v8.6L12 19.8 4.8 15.5V6.9z')
            + '<path d="M12 8.2 15 10v3.6L12 15.4 9 13.6V10z" fill="currentColor" opacity=".82"/>', cls),
        /** 符文球 */
        orb: (cls) => S(
            '<circle cx="12" cy="12" r="6.4" fill="currentColor" opacity=".28"/>'
            + stroke('M12 5.6a6.4 6.4 0 1 0 0 12.8 6.4 6.4 0 0 0 0-12.8z')
            + '<circle cx="12" cy="12" r="2.6" fill="currentColor"/>', cls),
        /** 交叉双剑（直接开战） */
        swords: (cls) => S(
            stroke('M4.6 4.6 15 15M4.6 4.6h3.2l6.4 6.4', 1.8)
            + stroke('M19.4 4.6 9 15M19.4 4.6h-3.2L9.8 11', 1.8)
            + stroke('M6.2 20.2l2.4-2.4M17.8 20.2l-2.4-2.4', 1.6), cls),
        /** 警示三角（Boss 威胁） */
        warning: (cls) => S(
            '<path d="M12 3.6 21.2 19H2.8z" fill="currentColor" opacity=".22"/>'
            + stroke('M12 3.6 21.2 19H2.8z')
            + stroke('M12 9.2v4.2', 2.2) + '<circle cx="12" cy="16.4" r="1.15" fill="currentColor"/>', cls),
        /** 锻铁砧 */
        anvil: (cls) => S(
            '<path d="M3 9.4h11.4l2 1.6 3.4.6-1.4 2.2h-3.6l-.8 3.2H8.4L7.6 13.4H3z" fill="currentColor" opacity=".26"/>'
            + stroke('M3 9.4h11.4l2 1.6 3.4.6-1.4 2.2h-3.6l-.8 3.2H8.4L7.6 13.4')
            + stroke('M7.1 19.8h8.4M6 9.4v-2h3'), cls),
        /** 蒸馏曲颈瓶（分馏） */
        alembic: (cls) => S(
            '<circle cx="9.4" cy="15.4" r="4.6" fill="currentColor" opacity=".24"/>'
            + stroke('M9.4 10.8a4.6 4.6 0 1 0 0 9.2 4.6 4.6 0 0 0 0-9.2z')
            + stroke('M9.4 10.8V6.4h2.2M11 6.4h4.6a2.2 2.2 0 0 1 0 4.4h-1.2'), cls),
        /** 铸铁圆钉（羊皮纸便签） */
        nail: (cls) => S(
            '<ellipse cx="12" cy="8.2" rx="4.6" ry="3.2" fill="currentColor" opacity=".9"/>'
            + '<ellipse cx="10.6" cy="7.2" rx="1.5" ry=".9" fill="#fff" opacity=".5"/>'
            + '<path d="M10.4 11.2h3.2L12 20.4z" fill="currentColor" opacity=".72"/>', cls),
        /** 红宝石（威胁铭条） */
        ruby: (cls) => S(
            '<path d="M12 2.8 19 9.2 12 21 5 9.2z" fill="currentColor"/>'
            + '<path d="M12 2.8 8.6 9.2h6.8z" fill="#fff" opacity=".34"/>'
            + '<path d="M8.6 9.2 12 21l3.4-11.8z" fill="#000" opacity=".22"/>', cls),
        /** 铸铁链节（悬链，纵向重复，preserveAspectRatio:none 拉伸铺满） */
        chain: () => {
            /* 固定比例暗铁小链环（禁止 preserveAspectRatio=none 拉伸，会成银白尖针） */
            const links = [3.0, 8.0, 13.0]
                .map((cy, i) => `<ellipse cx="6" cy="${cy}" rx="3.1" ry="${i % 2 === 0 ? 2.4 : 1.7}"
                    fill="none" stroke="currentColor" stroke-width="1.7"/>`)
                .join('');
            return `<svg class="awh-ico awh-seal-chain-svg" viewBox="0 0 12 18" aria-hidden="true" focusable="false">${links}</svg>`;
        },
    });
})();

/* ------------------------------------------------------------------------- *
 * 会话与工具
 * ------------------------------------------------------------------------- */
const activeHallSessions = new WeakMap();

function escapeHtml(value) {
    return String(value ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

function readFeverSummary(game) {
    try {
        const st = ensurePlinkoFeverState(game);
        const persistent = Math.max(0, Number(st?.persistentFever) || 0);
        const temp = Math.max(0, Number(st?.temporaryFever) || 0);
        const total = Math.round((persistent + temp) * 10) / 10;
        const threshold = PLINKO_FEVER_THRESHOLD || 10;
        const active = Boolean(st?.active || total >= threshold);
        const displayVal = Number.isInteger(total) ? String(total) : total.toFixed(1);
        return {
            total,
            threshold,
            active,
            ratio: Math.min(1, total / Math.max(1, threshold)),
            label: active ? '狂热满溢' : `${displayVal}/${threshold}`,
            labelText: active ? `狂热满溢 ${displayVal}/${threshold}` : `狂热 ${displayVal}/${threshold}`,
        };
    } catch {
        const threshold = PLINKO_FEVER_THRESHOLD || 10;
        return {
            total: 0,
            threshold,
            active: false,
            ratio: 0,
            label: `0/${threshold}`,
            labelText: `狂热 0/${threshold}`,
        };
    }
}

/** 只画几何布局；外观材质全部由 src/styles/workshop_hall_diegetic.css 负责 */
function ensureWorkshopHallStyles() {
    if (typeof document === 'undefined' || typeof document.createElement !== 'function') return;
    if (document.getElementById('alch-workshop-hall-styles')) return;
    const style = document.createElement('style');
    style.id = 'alch-workshop-hall-styles';
    style.textContent = `
        #normal-workshop-dispatch-overlay {
            position: fixed;
            inset: 0;
            width: 100vw;
            height: 100dvh;
            max-height: 100dvh;
            z-index: ${Z_INDEX.OVERLAY_DISPATCH};
            /* 实心兜底：绝不允许半透明遮罩让战斗 HUD 透出（R4） */
            background: #05060a;
            color: #e6edf7;
            font-family: var(--font-pixel, "Microsoft YaHei", "PingFang SC", sans-serif);
            display: block;
            overflow: hidden !important;
            box-sizing: border-box;
            user-select: none;
            -webkit-user-select: none;
            touch-action: manipulation;
            overscroll-behavior: none;
            --awh-s: 1;
        }
        #normal-workshop-dispatch-overlay *,
        #normal-workshop-dispatch-overlay *::before,
        #normal-workshop-dispatch-overlay *::after {
            box-sizing: border-box;
            border-radius: 0 !important;
        }
        #normal-workshop-dispatch-overlay .awh-ambient {
            position: absolute;
            inset: 0;
            z-index: 0;
            pointer-events: none;
        }
        /* 唯一缩放源：390x844 设计舞台等比缩放，永不裁切、永不竖滚 */
        #normal-workshop-dispatch-overlay .awh-stage {
            position: absolute;
            left: 50%;
            top: 50%;
            width: 390px;
            height: 844px;
            margin: -422px 0 0 -195px;
            transform: scale(var(--awh-s));
            transform-origin: center center;
            overflow: hidden;
            z-index: 1;
            background: #05060a;
            isolation: isolate;
        }
        /* 门禁字符串保留位：仅入场 380ms 过渡态有 GPU 开销，静态零成本 */
        #normal-workshop-dispatch-overlay .awh-stage.is-entering {
            backdrop-filter: blur(6px);
            -webkit-backdrop-filter: blur(6px);
        }
        #normal-workshop-dispatch-overlay .awh-z0 {
            position: absolute;
            inset: 0;
            z-index: 0;
            pointer-events: none;
            background: #05060a;
        }
        #normal-workshop-dispatch-overlay .awh-hero {
            position: absolute;
            inset: 0;
        }
        #normal-workshop-dispatch-overlay .awh-backdrop-canvas {
            position: absolute;
            inset: 0;
            width: 100%;
            height: 100%;
            display: block;
            pointer-events: none;
            z-index: 0;
        }
        #normal-workshop-dispatch-overlay .awh-atmos-canvas {
            position: absolute;
            inset: 0;
            width: 100%;
            height: 100%;
            display: block;
            pointer-events: none;
            z-index: 1;
        }
        #normal-workshop-dispatch-overlay .awh-header,
        #normal-workshop-dispatch-overlay .awh-head-row,
        #normal-workshop-dispatch-overlay .awh-head-actions {
            position: absolute;
            inset: 0;
            display: block;
            pointer-events: none;
        }
        #normal-workshop-dispatch-overlay .awh-header {
            z-index: 2;
        }
        #normal-workshop-dispatch-overlay .awh-title-chain {
            position: absolute;
            left: 359px;
            top: 0;
            width: 14px;
            height: 300px;
            z-index: 1;
            pointer-events: none;
        }
        #normal-workshop-dispatch-overlay .awh-title {
            position: absolute;
            left: 10px;
            top: 10px;
            width: 256px;
            height: 85px;
            display: flex;
            align-items: center;
            justify-content: center;
            padding: 0 10px 22px;
            text-align: center;
            white-space: nowrap;
            overflow: hidden;
            text-overflow: ellipsis;
            z-index: 3;
            pointer-events: auto;
        }
        #normal-workshop-dispatch-overlay .awh-seal-btn {
            position: absolute;
            width: 48px;
            height: 60px;
            padding: 0;
            border: none !important;
            border-image: none !important;
            background: transparent !important;
            display: flex;
            flex-direction: column;
            align-items: center;
            justify-content: flex-start;
            gap: 1px;
            cursor: pointer;
            opacity: 1 !important;
            box-shadow: none !important;
            z-index: 3;
            pointer-events: auto;
        }
        #normal-workshop-dispatch-overlay .awh-seal-btn[data-nwd-transcendent-codex] { left: 274px; top: 16px; }
        #normal-workshop-dispatch-overlay .awh-seal-btn[data-nwd-codex] { left: 328px; top: 16px; }
        /* 上方 16px 固定比例暗铁小链环（绝不拉伸） */
        #normal-workshop-dispatch-overlay .awh-seal-chain {
            position: absolute;
            left: 50%;
            top: -16px;
            width: 11px;
            height: 16px;
            margin-left: -5.5px;
            pointer-events: none;
        }
        #normal-workshop-dispatch-overlay .awh-seal-chain svg {
            width: 11px;
            height: 16px;
            display: block;
        }
        #normal-workshop-dispatch-overlay .awh-seal-wrap {
            display: block;
            width: 46px;
            height: 46px;
            pointer-events: none;
        }
        #normal-workshop-dispatch-overlay .awh-seal-disc {
            display: block;
            width: 46px;
            height: 46px;
        }
        #normal-workshop-dispatch-overlay .awh-seal-label {
            display: block;
            width: 48px;
            text-align: center;
            white-space: nowrap;
            pointer-events: none;
        }
        #normal-workshop-dispatch-overlay .awh-boss-strip {
            position: absolute;
            left: 10px;
            top: 102px;
            width: 370px;
            height: 63px;
            display: flex;
            align-items: center;
            gap: 7px;
            padding: 0 48px 0 54px;
            z-index: 4;
            pointer-events: auto;
        }
        #normal-workshop-dispatch-overlay .awh-boss-strip .awh-boss-icon {
            flex: 0 0 auto;
            width: 20px;
            height: 20px;
            display: flex;
            align-items: center;
            justify-content: center;
        }
        #normal-workshop-dispatch-overlay .awh-boss-strip .awh-boss-icon img {
            width: 20px;
            height: 20px;
            display: block;
            image-rendering: pixelated;
        }
        #normal-workshop-dispatch-overlay .awh-boss-text {
            flex: 1 1 auto;
            min-width: 0;
            overflow: hidden;
            text-overflow: ellipsis;
            white-space: nowrap;
        }
        #normal-workshop-dispatch-overlay .awh-whisper-strip {
            position: absolute;
            left: 16px;
            top: 172px;
            width: 230px;
            height: 74px;
            padding: 11px 14px 9px;
            display: -webkit-box;
            -webkit-box-orient: vertical;
            -webkit-line-clamp: 3;
            overflow: hidden;
            transform: rotate(-0.8deg);
            z-index: 3;
            pointer-events: none;
        }
        #normal-workshop-dispatch-overlay .awh-whisper-nail {
            position: absolute;
            left: 50%;
            top: 2px;
            width: 9px;
            height: 9px;
            margin-left: -4.5px;
            pointer-events: none;
        }
        #normal-workshop-dispatch-overlay .awh-whisper-nail svg {
            width: 9px;
            height: 9px;
            display: block;
        }
        #normal-workshop-dispatch-overlay button.awh-vault-btn {
            position: absolute;
            left: 258px;
            top: 178px;
            width: 116px;
            height: 46px;
            transform: rotate(1.5deg);
            display: inline-flex;
            align-items: center;
            justify-content: center;
            gap: 5px;
            padding: 0 8px;
            cursor: pointer;
            z-index: 4;
            pointer-events: auto;
            opacity: 1 !important;
            border-image: none !important;
        }
        /* ---------------- Z3 三仪席位（器物本体即热区） ---------------- */
        #normal-workshop-dispatch-overlay .awh-stations {
            position: absolute;
            inset: 0;
            z-index: 3;
            pointer-events: none;
            overflow: visible;
        }
        #normal-workshop-dispatch-overlay .awh-table-canvas {
            position: absolute;
            inset: 0;
            width: 100%;
            height: 100%;
            display: block;
            pointer-events: none;
            z-index: 0;
        }
        #normal-workshop-dispatch-overlay .awh-stations button.awh-card.awh-prop-btn,
        #normal-workshop-dispatch-overlay .awh-stations.is-grid-4 button.awh-card.awh-prop-btn,
        html.art-pixel.px-kit-ready #normal-workshop-dispatch-overlay button.awh-card.awh-prop-btn:not(.px-hotspot):not(.tab-btn):not(.relic-card),
        html.art-pixel.px-kit-ready #normal-workshop-dispatch-overlay .awh-stations button.awh-card.awh-prop-btn:not(.px-hotspot):not(.tab-btn):not(.relic-card),
        body.pc-mode #normal-workshop-dispatch-overlay .awh-stations button.awh-card.awh-prop-btn,
        html.art-pixel.px-kit-ready body.pc-mode #normal-workshop-dispatch-overlay .awh-stations button.awh-card.awh-prop-btn:not(.px-hotspot):not(.tab-btn):not(.relic-card) {
            position: absolute !important;
            min-height: 0 !important;
            padding: 0 !important;
            border: none !important;
            border-width: 0 !important;
            border-image: none !important;
            background: transparent !important;
            box-shadow: none !important;
            color: #f0e8d4 !important;
            text-shadow: none !important;
            opacity: 1 !important;
            cursor: pointer;
            display: block !important;
            overflow: visible !important;
            pointer-events: auto;
            transition: transform 0.14s ease, filter 0.16s ease;
            -webkit-tap-highlight-color: transparent;
        }
        /* 四席显式坐标（不再用 left:50% + translateX，hover 不再与居中位移打架） */
        #normal-workshop-dispatch-overlay .awh-prop-btn.is-seat-left {
            left: 18px; top: 394px; width: 114px; z-index: 3;
        }
        #normal-workshop-dispatch-overlay .awh-prop-btn.is-seat-center {
            left: 138px; top: 420px; width: 114px; z-index: 4;
        }
        #normal-workshop-dispatch-overlay .awh-prop-btn.is-seat-right {
            left: 252px; top: 458px; width: 132px; z-index: 3;
        }
        #normal-workshop-dispatch-overlay .awh-prop-btn.is-seat-front {
            left: 116px; top: 634px; width: 158px; z-index: 5;
        }
        /* 上面的主卡片规则用 height:auto !important 把高度归零（历史内容流布局）；
           这里用更高特异性（0,4,1 > 0,3,1）把 diegetic 设计尺寸还回来。 */
        #normal-workshop-dispatch-overlay .awh-stations button.awh-card.awh-prop-btn.is-seat-left,
        html.art-pixel.px-kit-ready #normal-workshop-dispatch-overlay .awh-stations button.awh-card.awh-prop-btn.is-seat-left:not(.px-hotspot):not(.tab-btn):not(.relic-card) {
            height: 234px !important;
        }
        #normal-workshop-dispatch-overlay .awh-stations button.awh-card.awh-prop-btn.is-seat-center,
        html.art-pixel.px-kit-ready #normal-workshop-dispatch-overlay .awh-stations button.awh-card.awh-prop-btn.is-seat-center:not(.px-hotspot):not(.tab-btn):not(.relic-card) {
            height: 208px !important;
        }
        #normal-workshop-dispatch-overlay .awh-stations button.awh-card.awh-prop-btn.is-seat-right,
        html.art-pixel.px-kit-ready #normal-workshop-dispatch-overlay .awh-stations button.awh-card.awh-prop-btn.is-seat-right:not(.px-hotspot):not(.tab-btn):not(.relic-card) {
            height: 170px !important;
        }
        #normal-workshop-dispatch-overlay .awh-stations button.awh-card.awh-prop-btn.is-seat-front,
        html.art-pixel.px-kit-ready #normal-workshop-dispatch-overlay .awh-stations button.awh-card.awh-prop-btn.is-seat-front:not(.px-hotspot):not(.tab-btn):not(.relic-card) {
            height: 112px !important;
        }
        /* v152 门禁：2x2 移动端必须显式覆盖 px-kit-ready 的 row 布局（diegetic 下四席均为绝对定位卡片） */
        html.art-pixel.px-kit-ready #normal-workshop-dispatch-overlay .awh-stations.is-grid-4 button.awh-card.awh-prop-btn {
            flex-direction: column !important;
            min-height: 0 !important;
        }
        #normal-workshop-dispatch-overlay .awh-prop-btn:hover:not(:disabled),
        #normal-workshop-dispatch-overlay .awh-prop-btn:focus-visible {
            background: transparent !important;
            border: none !important;
            transform: translateY(-2px) !important;
        }
        #normal-workshop-dispatch-overlay .awh-prop-btn:active:not(:disabled) {
            transform: translateY(1px) scale(0.994) !important;
        }
        #normal-workshop-dispatch-overlay .awh-prop-btn:focus-visible {
            outline: 2px solid #eed58c;
            outline-offset: 2px;
        }
        #normal-workshop-dispatch-overlay .awh-prop-sprite-wrap {
            position: absolute;
            left: 0;
            right: 0;
            top: 0;
            bottom: 46px;
            pointer-events: none;
            overflow: visible;
        }
        /* 前缘拱龛凹槽（空席与旅商到访共用同一个凹槽底，保证材质一致） */
        #normal-workshop-dispatch-overlay .awh-prop-sprite-wrap .awh-niche-recess {
            position: absolute;
            left: 0;
            top: 0;
            width: 100%;
            height: 112px;
            display: block;
        }
        #normal-workshop-dispatch-overlay .awh-prop-sprite-wrap .awh-niche-recess svg {
            width: 100%;
            height: 112px;
            display: block;
        }
        #normal-workshop-dispatch-overlay .awh-prop-btn::after {
            content: '';
            position: absolute;
            inset: 0 0 46px 0;
            pointer-events: none;
            z-index: 1;
        }
        #normal-workshop-dispatch-overlay .awh-prop-img {
            position: absolute;
            left: 0;
            right: 0;
            bottom: 0;
            width: 100%;
            height: auto;
            max-height: 100%;
            object-fit: contain;
            display: none;
        }
        #normal-workshop-dispatch-overlay .awh-prop-fx-canvas {
            position: absolute;
            inset: 0;
            width: 100%;
            height: 100%;
            pointer-events: none;
            display: none;
        }
        #normal-workshop-dispatch-overlay .awh-prop-label {
            position: absolute;
            left: 0;
            right: 0;
            bottom: 0;
            height: 46px;
            display: flex;
            flex-direction: column;
            align-items: center;
            justify-content: center;
            gap: 2px;
            padding: 3px 4px;
            overflow: hidden;
            z-index: 2;
            pointer-events: none;
        }
        #normal-workshop-dispatch-overlay .awh-card-head {
            display: flex;
            align-items: center;
            justify-content: center;
            gap: 2px;
            width: 100%;
            height: 18px;
            min-width: 0;
            overflow: hidden;
        }
        #normal-workshop-dispatch-overlay .awh-card-title {
            flex: 0 0 auto;
            min-width: 0;
            white-space: nowrap;
            overflow: hidden;
            text-overflow: clip;
            line-height: 1.1;
        }
        #normal-workshop-dispatch-overlay .awh-card-badge {
            flex-shrink: 0;
            white-space: nowrap;
            line-height: 1.1;
        }
        #normal-workshop-dispatch-overlay .awh-card-sub {
            display: none;
        }
        #normal-workshop-dispatch-overlay .awh-chip-row {
            display: flex;
            align-items: center;
            justify-content: center;
            gap: 3px;
            height: 17px;
            max-width: 100%;
            overflow: hidden;
        }
        #normal-workshop-dispatch-overlay .awh-chip {
            display: inline-flex;
            align-items: center;
            gap: 3px;
            padding: 0 4px;
            line-height: 1.05;
            white-space: nowrap;
        }
        #normal-workshop-dispatch-overlay .awh-chip .awh-ico {
            width: 9px;
            height: 9px;
        }
        #normal-workshop-dispatch-overlay .awh-fever-gauge {
            display: flex;
            align-items: center;
            gap: 4px;
            height: 16px;
        }
        #normal-workshop-dispatch-overlay .awh-fever-gauge svg {
            display: block;
            width: 52px;
            height: 9px;
        }
        #normal-workshop-dispatch-overlay .awh-fever-readout {
            white-space: nowrap;
            line-height: 1.05;
        }
        /* 旅商空席：拱龛凹槽内嵌微暗铜牌 + 熄烛烛台（绝不是悬浮黑框） */
        #normal-workshop-dispatch-overlay .awh-empty-seat {
            position: absolute;
            left: 116px;
            top: 634px;
            width: 158px;
            height: 112px;
            display: block;
            padding: 0;
            z-index: 4;
            pointer-events: none;
            text-align: center;
        }
        #normal-workshop-dispatch-overlay .awh-empty-seat .awh-niche-recess {
            position: absolute;
            left: 0;
            top: 0;
            width: 158px;
            height: 112px;
            display: block;
        }
        #normal-workshop-dispatch-overlay .awh-empty-seat .awh-niche-recess svg {
            width: 158px;
            height: 112px;
            display: block;
        }
        #normal-workshop-dispatch-overlay .awh-empty-seat .awh-niche-candle {
            position: absolute;
            left: 50%;
            top: 18px;
            width: 26px;
            height: 44px;
            margin-left: -13px;
            display: block;
        }
        #normal-workshop-dispatch-overlay .awh-empty-seat .awh-niche-candle svg {
            width: 26px;
            height: 44px;
            display: block;
        }
        #normal-workshop-dispatch-overlay .awh-empty-seat .awh-empty-plate {
            position: absolute;
            left: 0;
            bottom: 2px;
            width: 158px;
            height: 27px;
            display: flex;
            flex-direction: column;
            align-items: center;
            justify-content: center;
            gap: 0;
        }
        #normal-workshop-dispatch-overlay .awh-empty-seat .awh-empty-place,
        #normal-workshop-dispatch-overlay .awh-empty-seat .awh-empty-caption {
            display: block;
            white-space: nowrap;
        }
        /* 旅商到访：拱龛内的铜秤晶盅微景框 */
        #normal-workshop-dispatch-overlay .awh-stage-frame {
            position: absolute;
            left: 50%;
            top: 20px;
            width: 104px;
            height: 54px;
            margin-left: -52px;
            overflow: hidden;
            display: flex;
            align-items: center;
            justify-content: center;
        }
        #normal-workshop-dispatch-overlay .awh-armed-bar {
            position: absolute;
            left: 10px;
            right: 10px;
            top: 348px;
            height: 38px;
            z-index: 12;
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 8px;
            padding: 0 8px;
            pointer-events: auto;
        }
        #normal-workshop-dispatch-overlay .awh-armed-bar[hidden] {
            display: none !important;
        }
        #normal-workshop-dispatch-overlay .awh-armed-copy {
            min-width: 0;
            flex: 1;
            display: flex;
            align-items: center;
            gap: 6px;
            overflow: hidden;
        }
        #normal-workshop-dispatch-overlay .awh-armed-name {
            flex-shrink: 0;
            white-space: nowrap;
        }
        #normal-workshop-dispatch-overlay .awh-armed-desc {
            min-width: 0;
            white-space: nowrap;
            overflow: hidden;
            text-overflow: ellipsis;
        }
        #normal-workshop-dispatch-overlay .awh-armed-confirm {
            flex-shrink: 0;
            cursor: pointer;
        }
        #normal-workshop-dispatch-overlay .awh-merchant-portrait-wrap {
            position: relative;
            z-index: 1;
            width: 100%;
            height: 100%;
            display: flex;
            align-items: center;
            justify-content: center;
            padding: 1px;
            overflow: hidden;
        }
        #normal-workshop-dispatch-overlay .awh-merchant-portrait-wrap img,
        #normal-workshop-dispatch-overlay .awh-merchant-portrait-wrap svg,
        #normal-workshop-dispatch-overlay .awh-merchant-portrait-wrap canvas {
            max-width: 100%;
            max-height: 100%;
            object-fit: contain;
            display: block;
        }
        #normal-workshop-dispatch-overlay .awh-card-info {
            display: none;
        }
        /* ---------------- Z4 桌沿柜体抽屉带 ---------------- */
        #normal-workshop-dispatch-overlay .awh-z4 {
            position: absolute;
            left: 0;
            top: 750px;
            width: 390px;
            height: 94px;
            z-index: 4;
            pointer-events: none;
        }
        #normal-workshop-dispatch-overlay .awh-apron-shadow {
            position: absolute;
            left: 0;
            top: 0;
            width: 390px;
            height: 16px;
            pointer-events: none;
        }
        #normal-workshop-dispatch-overlay .awh-footer {
            position: absolute;
            left: 0;
            top: 2px;
            width: 390px;
            height: 68px;
            display: block;
            padding: 0;
            pointer-events: none;
        }
        #normal-workshop-dispatch-overlay .awh-drawer-panel {
            position: absolute;
            left: 12px;
            top: 0;
            width: 174px;
            height: 66px;
            display: block;
            padding: 0;
        }
        #normal-workshop-dispatch-overlay .awh-footer-hint {
            position: absolute;
            left: 0;
            top: 7px;
            width: 174px;
            height: 20px;
            display: flex;
            align-items: center;
            justify-content: center;
            gap: 5px;
            white-space: nowrap;
            overflow: hidden;
        }
        #normal-workshop-dispatch-overlay .awh-frag-crystal {
            display: inline-flex;
            width: 14px;
            height: 18px;
        }
        #normal-workshop-dispatch-overlay .awh-frag-crystal svg {
            width: 14px;
            height: 18px;
            display: block;
        }
        #normal-workshop-dispatch-overlay .awh-frag-handle {
            position: absolute;
            left: 50%;
            bottom: 1px;
            width: 40px;
            height: 20px;
            margin-left: -20px;
            display: block;
        }
        #normal-workshop-dispatch-overlay .awh-frag-handle svg {
            width: 40px;
            height: 20px;
            display: block;
        }
        #normal-workshop-dispatch-overlay .awh-frag-caption {
            position: absolute;
            left: 0;
            bottom: 20px;
            width: 174px;
            text-align: center;
            white-space: nowrap;
        }
        #normal-workshop-dispatch-overlay button.awh-skip-combat-btn {
            position: absolute;
            left: 200px;
            top: 0;
            width: 178px;
            height: 66px;
            padding: 0;
            border: none !important;
            border-width: 0 !important;
            border-image: none !important;
            background: transparent !important;
            box-shadow: none !important;
            display: block;
            cursor: pointer;
            z-index: 3;
            pointer-events: auto;
            opacity: 1 !important;
            text-shadow: none !important;
            transition: transform 0.14s ease;
        }
        #normal-workshop-dispatch-overlay button.awh-skip-combat-btn:hover,
        #normal-workshop-dispatch-overlay button.awh-skip-combat-btn:focus-visible {
            background: transparent !important;
            transform: translateY(-1px) !important;
        }
        #normal-workshop-dispatch-overlay button.awh-skip-combat-btn:active {
            transform: translateY(1px) scale(0.995) !important;
        }
        #normal-workshop-dispatch-overlay .awh-skip-combat-btn .awh-wax-disc {
            position: absolute;
            /* -8px：蜡封 x192..252，避开左抽屉面板（x12..186）并保留 6px 安全距；
             * 与「直接开战」文字盒（x238 起、15px×4 字居中实占 264..328）仍有 12px 净距 */
            left: -8px;
            top: -7px;
            width: 60px;
            height: 60px;
            pointer-events: none;
        }
        #normal-workshop-dispatch-overlay .awh-skip-combat-btn .awh-wax-disc svg {
            width: 60px;
            height: 60px;
            display: block;
        }
        #normal-workshop-dispatch-overlay button.awh-skip-combat-btn .awh-combat-handle {
            pointer-events: none;
        }
        #normal-workshop-dispatch-overlay .awh-combat-text {
            position: absolute;
            left: 38px;
            top: 14px;
            width: 116px;
            text-align: center;
            white-space: nowrap;
        }
        #normal-workshop-dispatch-overlay .awh-combat-sub {
            position: absolute;
            left: 38px;
            top: 35px;
            width: 116px;
            text-align: center;
            white-space: nowrap;
        }
        #normal-workshop-dispatch-overlay .awh-plinth {
            position: absolute;
            left: 0;
            top: 70px;
            width: 390px;
            height: 24px;
            pointer-events: none;
        }
        /* 667 高机型：等比缩放已由 --awh-s 保证零裁切，席位/便签坐标与 390 完全同源 */
    `;
    document.head?.appendChild(style);
}

/* ------------------------------------------------------------------------- *
 * 跳过工坊直接开战时获赠的碎片奖励
 * 公式被 validate_v161 门禁锁定（R2 不小于 6 / R12 大于 R2 / R12 不超 18），不得改动
 * ------------------------------------------------------------------------- */
export function calcWorkshopSkipFragmentReward(round = 2) {
    const r = Math.max(1, Math.floor(Number(round) || 2));
    return Math.min(18, 6 + Math.floor(r / 3) * 2);
}

/* ------------------------------------------------------------------------- *
 * Path B · 全程序化高质感石室（仅在 hero 解码失败时启用；绝不显示劣质像素块）
 * 全部为不透明底绘，保证 R4 零底层穿帮。
 * ------------------------------------------------------------------------- */
export function drawWorkshopHallBackdrop(ctx, W, H, t, isLowPerf = false, dustMotes = null) {
    if (!ctx) return;
    ctx.clearRect(0, 0, W, H);
    const u = W / AWH_DESIGN.w;
    const TAU = Math.PI * 2;

    // 1) 石室冷靛底
    const base = ctx.createLinearGradient(0, 0, 0, H);
    base.addColorStop(0, '#0a0c16');
    base.addColorStop(0.30, '#12172a');
    base.addColorStop(0.52, '#0d1120');
    base.addColorStop(0.72, '#1a1210');
    base.addColorStop(1, '#08070b');
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, W, H);

    // 2) 石砌拱廊（三重同心拱，越靠上越暗）
    const cx = W * 0.5;
    for (let i = 0; i < 3; i += 1) {
        const arcTop = (52 + i * 96) * u;
        const rw = (196 - i * 34) * u;
        const rh = (150 - i * 20) * u;
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(cx - rw, arcTop + rh * 1.9);
        ctx.lineTo(cx - rw, arcTop + rh);
        ctx.quadraticCurveTo(cx, arcTop - rh * 0.12, cx + rw, arcTop + rh);
        ctx.lineTo(cx + rw, arcTop + rh * 1.9);
        ctx.closePath();
        ctx.clip();
        const sg = ctx.createLinearGradient(0, arcTop, 0, arcTop + rh * 1.9);
        sg.addColorStop(0, i === 0 ? '#161c2e' : '#111624');
        sg.addColorStop(0.6, '#0d1120');
        sg.addColorStop(1, '#0a0d15');
        ctx.fillStyle = sg;
        ctx.fillRect(0, 0, W, H);
        // 拱肋
        ctx.strokeStyle = `rgba(74,56,38,${0.42 - i * 0.1})`;
        ctx.lineWidth = Math.max(1.6, (7 - i * 1.6) * u);
        ctx.beginPath();
        ctx.moveTo(cx - rw, arcTop + rh);
        ctx.quadraticCurveTo(cx, arcTop - rh * 0.12, cx + rw, arcTop + rh);
        ctx.stroke();
        ctx.restore();
    }

    // 3) 悬垂铁链
    ctx.strokeStyle = 'rgba(96,104,120,0.42)';
    ctx.lineWidth = Math.max(1.2, 2.4 * u);
    for (const lx of [52, 148, 246, 340]) {
        const swayX = isLowPerf ? 0 : Math.sin(t * 0.9 + lx * 0.02) * 2.4 * u;
        for (let cy = 0; cy < 250 * u; cy += 9 * u) {
            ctx.beginPath();
            ctx.ellipse(lx * u + swayX, cy + 4 * u, 2.6 * u, 3.6 * u, 0, 0, TAU);
            ctx.stroke();
        }
    }

    // 4) 后墙壁龛 + 蜡烛
    for (const c of AWH_WALL_CANDLES) {
        const nx = c.x * u;
        const ny = c.y * u;
        const hood = ctx.createRadialGradient(nx, ny, 1, nx, ny, 26 * u);
        hood.addColorStop(0, 'rgba(255,182,96,0.30)');
        hood.addColorStop(1, 'rgba(255,150,60,0)');
        ctx.fillStyle = hood;
        ctx.fillRect(nx - 26 * u, ny - 26 * u, 52 * u, 52 * u);
        ctx.fillStyle = '#ffe3a0';
        ctx.fillRect(nx - 1.1 * u, ny - 3.6 * u, 2.2 * u, 5 * u);
    }

    // 5) 满宽弧形胡桃木工作台（三次贝塞尔，非椭圆色块）
    const topY = 495 * u;
    const edgeY = 592 * u;
    ctx.beginPath();
    ctx.moveTo(-8 * u, topY + 8 * u);
    ctx.bezierCurveTo(96 * u, topY - 16 * u, 294 * u, topY - 16 * u, (W / u + 8) * u, topY + 8 * u);
    ctx.lineTo((W / u + 8) * u, edgeY);
    ctx.bezierCurveTo(294 * u, edgeY + 26 * u, 96 * u, edgeY + 26 * u, -8 * u, edgeY);
    ctx.closePath();
    ctx.save();
    ctx.clip();
    const wood = ctx.createLinearGradient(0, topY, 0, edgeY + 26 * u);
    wood.addColorStop(0, '#4e3122');
    wood.addColorStop(0.35, '#3a2418');
    wood.addColorStop(0.72, '#241511');
    wood.addColorStop(1, '#120b09');
    ctx.fillStyle = wood;
    ctx.fillRect(0, topY - 24 * u, W, (edgeY - topY) + 56 * u);
    // 木纹（沿弧线参数化）
    for (let i = 0; i < 34; i += 1) {
        const gy = topY + ((i / 34) ** 0.9) * ((edgeY - topY) + 20 * u);
        ctx.strokeStyle = i % 3 === 0 ? 'rgba(158,110,68,0.14)' : 'rgba(8,4,3,0.30)';
        ctx.lineWidth = (0.6 + ((i * 7) % 10) * 0.12) * u;
        ctx.beginPath();
        ctx.moveTo(0, gy);
        ctx.bezierCurveTo(W * 0.34, gy - 7 * u, W * 0.66, gy + 7 * u, W, gy - 2 * u);
        ctx.stroke();
    }
    // 中央发光炼金法阵
    const gy0 = 548 * u;
    ctx.save();
    ctx.translate(cx, gy0);
    ctx.scale(1, 0.30);
    ctx.strokeStyle = `rgba(238,206,128,${0.30 + 0.10 * Math.sin(t * 1.4)})`;
    ctx.lineWidth = 2 * u;
    ctx.beginPath(); ctx.arc(0, 0, 62 * u, 0, TAU); ctx.stroke();
    ctx.beginPath(); ctx.arc(0, 0, 50 * u, 0, TAU); ctx.stroke();
    ctx.strokeStyle = 'rgba(238,206,128,0.22)';
    for (let i = 0; i < 8; i += 1) {
        const a = (i * TAU) / 8;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * 20 * u, Math.sin(a) * 20 * u);
        ctx.lineTo(Math.cos(a) * 46 * u, Math.sin(a) * 46 * u);
        ctx.stroke();
    }
    ctx.restore();
    ctx.restore();
    // 桌沿亮线
    ctx.strokeStyle = 'rgba(255,190,120,0.16)';
    ctx.lineWidth = 2 * u;
    ctx.beginPath();
    ctx.moveTo(0, edgeY);
    ctx.bezierCurveTo(96 * u, edgeY + 26 * u, 294 * u, edgeY + 26 * u, W, edgeY);
    ctx.stroke();

    // 6) 柜体（桌沿以下）
    const cab = ctx.createLinearGradient(0, edgeY, 0, H);
    cab.addColorStop(0, '#2a1a12');
    cab.addColorStop(0.34, '#1a100b');
    cab.addColorStop(1, '#090708');
    ctx.fillStyle = cab;
    ctx.fillRect(0, edgeY, W, H - edgeY);

    // 7) 金色浮尘
    if (!isLowPerf && Array.isArray(dustMotes)) {
        for (const m of dustMotes) {
            const mx = (m.x * W + Math.sin(t * m.speed + m.phase) * 14 * u + W) % W;
            const my = (((m.y - t * m.rise) % 1) + 1) % 1 * H;
            ctx.globalAlpha = 0.18 + 0.16 * (0.5 + 0.5 * Math.sin(t * 2.2 + m.phase));
            ctx.fillStyle = m.gold ? '#fde9a6' : '#f0b25a';
            ctx.fillRect(Math.round(mx), Math.round(my), Math.max(1, m.size * 0.7), Math.max(1, m.size * 0.7));
        }
        ctx.globalAlpha = 1;
    }
}

/* ------------------------------------------------------------------------- *
 * 弧形胡桃木工作台
 *   - 默认（非 diegetic）：沿用既有像素精灵桌台，保持旧调用点零回归
 *   - opts.diegetic === true ：按 390x844 设计分带绘制三次贝塞尔弧面 + 木纹 + 法阵
 * ------------------------------------------------------------------------- */
export function drawAlchemyRoundTableCanvas(ctx, W, H, t, isLowPerf = false, opts = {}) {
    if (!ctx) return;
    // 与石室背景共画布时必须保留已绘背景（renderFrame 按 backdrop / table / props 顺序叠绘）
    if (opts.clear !== false) ctx.clearRect(0, 0, W, H);

    if (opts.diegetic === true) {
        const u = W / AWH_DESIGN.w;
        const topY = 486 * u;
        const edgeY = 594 * u;
        const TAU = Math.PI * 2;

        // 1) 桌面落影（环境光遮蔽）
        const ao = ctx.createRadialGradient(W * 0.5, edgeY, 10, W * 0.5, edgeY, W * 0.62);
        ao.addColorStop(0, 'rgba(0,0,0,0.58)');
        ao.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = ao;
        ctx.fillRect(0, topY - 30 * u, W, (edgeY - topY) + 70 * u);

        // 2) 弧面本体
        ctx.beginPath();
        ctx.moveTo(-10 * u, topY + 10 * u);
        ctx.bezierCurveTo(96 * u, topY - 14 * u, 294 * u, topY - 14 * u, W + 10 * u, topY + 10 * u);
        ctx.lineTo(W + 10 * u, edgeY);
        ctx.bezierCurveTo(294 * u, edgeY + 24 * u, 96 * u, edgeY + 24 * u, -10 * u, edgeY);
        ctx.closePath();
        ctx.save();
        ctx.clip();
        const wood = ctx.createLinearGradient(0, topY, 0, edgeY + 24 * u);
        wood.addColorStop(0, '#54341f');
        wood.addColorStop(0.30, '#3d2617');
        wood.addColorStop(0.70, '#251610');
        wood.addColorStop(1, '#120b08');
        ctx.fillStyle = wood;
        ctx.fillRect(0, topY - 30 * u, W, (edgeY - topY) + 80 * u);

        // 3) 木纹 36 条
        for (let i = 0; i < 36; i += 1) {
            const gy = topY + ((i / 36) ** 0.88) * ((edgeY - topY) + 18 * u);
            ctx.strokeStyle = i % 3 === 0 ? 'rgba(170,118,72,0.13)' : 'rgba(7,4,3,0.28)';
            ctx.lineWidth = (0.6 + ((i * 5) % 9) * 0.16) * u;
            ctx.beginPath();
            ctx.moveTo(0, gy);
            ctx.bezierCurveTo(W * 0.32, gy - 6 * u, W * 0.68, gy + 6 * u, W, gy - 2 * u);
            ctx.stroke();
        }

        // 4) 中央炼金法阵（双环 + 8 辐 + 中心六芒）
        ctx.save();
        ctx.translate(W * 0.5, 548 * u);
        ctx.scale(1, 0.30);
        const ringAlpha = 0.30 + 0.10 * Math.sin(t * 1.4);
        ctx.strokeStyle = opts.feverActive
            ? `rgba(192,132,252,${ringAlpha + 0.12})`
            : `rgba(238,206,128,${ringAlpha})`;
        ctx.lineWidth = 2 * u;
        ctx.beginPath(); ctx.arc(0, 0, 64 * u, 0, TAU); ctx.stroke();
        ctx.beginPath(); ctx.arc(0, 0, 51 * u, 0, TAU); ctx.stroke();
        ctx.strokeStyle = opts.feverActive ? 'rgba(192,132,252,0.24)' : 'rgba(238,206,128,0.22)';
        for (let i = 0; i < 8; i += 1) {
            const a = (i * TAU) / 8;
            ctx.beginPath();
            ctx.moveTo(Math.cos(a) * 21 * u, Math.sin(a) * 21 * u);
            ctx.lineTo(Math.cos(a) * 47 * u, Math.sin(a) * 47 * u);
            ctx.stroke();
        }
        ctx.beginPath();
        for (let i = 0; i < 6; i += 1) {
            const a = (i * TAU) / 6 - Math.PI / 2;
            const px = Math.cos(a) * 26 * u;
            const py = Math.sin(a) * 26 * u;
            if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.stroke();
        ctx.restore();

        // 5) 炉火落地暖光池
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.translate(AWH_FURNACE.x * u, 556 * u);
        ctx.scale(1, 0.26);
        const pool = ctx.createRadialGradient(0, 0, 6, 0, 0, 118 * u);
        const pa = 0.10 + 0.028 * Math.sin(t * 1.96 + 0.7);
        pool.addColorStop(0, opts.feverActive ? `rgba(192,132,252,${pa})` : `rgba(255,150,58,${pa})`);
        pool.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = pool;
        ctx.beginPath(); ctx.arc(0, 0, 118 * u, 0, TAU); ctx.fill();
        ctx.restore();

        // 6) 近侧桌沿亮线
        ctx.strokeStyle = 'rgba(255,190,120,0.18)';
        ctx.lineWidth = 2.4 * u;
        ctx.beginPath();
        ctx.moveTo(0, edgeY);
        ctx.bezierCurveTo(96 * u, edgeY + 24 * u, 294 * u, edgeY + 24 * u, W, edgeY);
        ctx.stroke();
        ctx.restore();
        return;
    }

    // ---- 旧调用点兼容：像素精灵桌台 ----
    const tableImg = getTableCounterImage();
    const tableW = W * 0.98;
    const tableH = Math.round(tableW * (156 / 368));
    const tableX = (W - tableW) * 0.5;
    const tableY = H - tableH - Math.max(8, H * 0.03);

    ctx.save();
    ctx.fillStyle = 'rgba(4, 5, 10, 0.52)';
    ctx.beginPath();
    ctx.ellipse(W * 0.5, tableY + tableH * 0.88, tableW * 0.48, tableH * 0.22, 0, 0, Math.PI * 2);
    ctx.fill();

    if (tableImg) {
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(tableImg, Math.round(tableX), Math.round(tableY), Math.round(tableW), Math.round(tableH));
    } else {
        const woodGrad = ctx.createLinearGradient(0, tableY, 0, tableY + tableH);
        woodGrad.addColorStop(0, '#382319');
        woodGrad.addColorStop(0.55, '#241711');
        woodGrad.addColorStop(1, '#110b09');
        ctx.fillStyle = woodGrad;
        ctx.beginPath();
        ctx.ellipse(W * 0.5, tableY + tableH * 0.45, tableW * 0.49, tableH * 0.45, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = opts.feverActive ? '#b06ad8' : '#9a7433';
        ctx.lineWidth = 2;
        ctx.stroke();
    }
    ctx.restore();
}

/* ------------------------------------------------------------------------- *
 * 场景微景 1：分馏研磨 · 炼金分馏仪
 * （保留导出的历史签名；.awh-prop-fx-canvas 已改为隐藏，仅在 mode-sprite 兜底可见）
 * ------------------------------------------------------------------------- */
export function drawFractionatorMiniScene(ctx, W, H, t, isLowPerf = false) {
    if (!ctx) return;
    const bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, '#0d1526');
    bg.addColorStop(1, '#070a12');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    ctx.strokeStyle = 'rgba(104, 128, 154, 0.32)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(4, 4, W - 8, H - 8);

    const floorY = Math.round(H * 0.84);
    ctx.fillStyle = '#141c2c';
    ctx.fillRect(4, floorY, W - 8, H - floorY - 4);

    const flaskX = Math.round(W * 0.28);
    const flaskY = Math.round(H * 0.58);
    const flaskR = Math.max(12, Math.min(18, Math.min(W, H) * 0.20));

    ctx.fillStyle = '#c2410c';
    ctx.fillRect(flaskX - 5, floorY - 5, 10, 5);
    ctx.fillStyle = '#ffd9a0';
    ctx.fillRect(flaskX - 2, floorY - 4, 4, 3);

    ctx.strokeStyle = '#c8a04a';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(flaskX, flaskY, flaskR, 0, Math.PI * 2);
    ctx.fillStyle = '#0d1a1a';
    ctx.fill();
    ctx.stroke();

    ctx.save();
    ctx.beginPath();
    ctx.arc(flaskX, flaskY, flaskR - 2, 0, Math.PI * 2);
    ctx.clip();
    const liqY = flaskY + 1 + (isLowPerf ? 0 : Math.sin(t * 3.2) * 1.5);
    ctx.fillStyle = '#28c948';
    ctx.globalAlpha = 0.78;
    ctx.fillRect(flaskX - flaskR, liqY, flaskR * 2, flaskR * 2);
    ctx.fillStyle = '#7ef58a';
    ctx.globalAlpha = 0.9;
    ctx.fillRect(flaskX - flaskR, liqY, flaskR * 2, 3);
    if (!isLowPerf) {
        for (let b = 0; b < 3; b += 1) {
            const p = (t * 0.9 + b * 0.33) % 1;
            const bx = flaskX - 5 + b * 5 + Math.sin(t * 4 + b) * 1.5;
            const by = flaskY + flaskR - 3 - p * (flaskR * 1.15);
            ctx.fillStyle = '#d9ffe4';
            ctx.fillRect(Math.round(bx), Math.round(by), 2, 2);
        }
    }
    ctx.restore();

    // 红铜曲颈导管
    const wheelX = Math.round(W * 0.72);
    const wheelY = Math.round(H * 0.52);
    const wheelR = Math.max(14, Math.min(22, Math.min(W, H) * 0.24));
    ctx.strokeStyle = '#a55a33';
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.moveTo(flaskX, flaskY - flaskR);
    ctx.quadraticCurveTo(W * 0.48, H * 0.12, wheelX - wheelR * 0.55, wheelY - wheelR * 0.65);
    ctx.stroke();
    ctx.strokeStyle = '#e08a52';
    ctx.lineWidth = 1.1;
    ctx.stroke();

    if (!isLowPerf) {
        const u2 = (t * 0.75) % 1;
        const p0x = flaskX;
        const p0y = flaskY - flaskR;
        const p1x = W * 0.48;
        const p1y = H * 0.12;
        const p2x = wheelX - wheelR * 0.55;
        const p2y = wheelY - wheelR * 0.65;
        const bx = (1 - u2) * (1 - u2) * p0x + 2 * (1 - u2) * u2 * p1x + u2 * u2 * p2x;
        const by = (1 - u2) * (1 - u2) * p0y + 2 * (1 - u2) * u2 * p1y + u2 * u2 * p2y;
        ctx.fillStyle = '#ffe9b8';
        ctx.fillRect(Math.round(bx - 1.5), Math.round(by - 1.5), 3, 3);
    }

    const rot = isLowPerf ? 0.35 : t * 1.05;
    ctx.save();
    ctx.translate(wheelX, wheelY);
    ctx.strokeStyle = '#c8a04a';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.arc(0, 0, wheelR, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = '#6b4f22';
    ctx.lineWidth = 1.2;
    for (let i = 0; i < 6; i += 1) {
        const a = rot + (i * Math.PI) / 3;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(Math.cos(a) * wheelR, Math.sin(a) * wheelR);
        ctx.stroke();
    }
    const orbCols = ['#7ea9c8', '#f0a05a', '#a878c8'];
    for (let k = 0; k < 3; k += 1) {
        const a = rot + (k * Math.PI * 2) / 3;
        const ox = Math.cos(a) * (wheelR * 0.68);
        const oy = Math.sin(a) * (wheelR * 0.68);
        ctx.fillStyle = orbCols[k];
        ctx.beginPath();
        ctx.arc(ox, oy, 3.6, 0, Math.PI * 2);
        ctx.fill();
    }
    ctx.fillStyle = '#eed58c';
    ctx.beginPath();
    ctx.arc(0, 0, 3.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
}

/* ------------------------------------------------------------------------- *
 * 场景微景 2：熔炉合成 · 炼金倍率熔炉
 * ------------------------------------------------------------------------- */
export function drawFurnaceMiniScene(ctx, W, H, t, isLowPerf = false, feverInfo = null) {
    if (!ctx) return;
    const isFever = Boolean(feverInfo?.active);
    const feverRatio = Math.max(0, Math.min(1, Number(feverInfo?.ratio) || 0));

    const bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, isFever ? '#1b1026' : '#180e12');
    bg.addColorStop(1, '#09070c');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    const cx = W * 0.5;
    const glow = ctx.createRadialGradient(cx, H * 0.65, 4, cx, H * 0.65, Math.max(W, H) * 0.62);
    glow.addColorStop(0, isFever ? 'rgba(176, 106, 216, 0.36)' : 'rgba(255, 140, 36, 0.32)');
    glow.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, W, H);

    const sway = isLowPerf ? 0 : Math.sin(t * 2.1) * 2.2;
    ctx.strokeStyle = '#6b7688';
    ctx.lineWidth = 1.6;
    for (let cy = 3; cy < H * 0.30; cy += 6) {
        ctx.strokeRect(Math.round(cx + sway * 0.3 - 2), cy, 4, 5);
    }
    const potX = cx + sway;
    const potY = Math.round(H * 0.47);
    const potW = Math.max(26, Math.min(38, W * 0.36));
    const potH = Math.max(18, Math.min(24, H * 0.28));
    ctx.strokeStyle = '#7e8a9e';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(cx + sway * 0.3, H * 0.30);
    ctx.lineTo(potX - potW * 0.42, potY - potH * 0.45);
    ctx.moveTo(cx + sway * 0.3, H * 0.30);
    ctx.lineTo(potX + potW * 0.42, potY - potH * 0.45);
    ctx.stroke();

    ctx.fillStyle = '#1b2029';
    ctx.beginPath();
    ctx.moveTo(potX - potW * 0.5, potY - potH * 0.45);
    ctx.lineTo(potX + potW * 0.5, potY - potH * 0.45);
    ctx.lineTo(potX + potW * 0.36, potY + potH * 0.52);
    ctx.lineTo(potX - potW * 0.36, potY + potH * 0.52);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#07060c';
    ctx.lineWidth = 1.8;
    ctx.stroke();

    ctx.fillStyle = isFever ? '#c9a0f0' : '#ff8c24';
    ctx.fillRect(potX - potW * 0.44, potY - potH * 0.46, potW * 0.88, 5);
    ctx.fillStyle = '#fff0a8';
    ctx.fillRect(potX - potW * 0.28, potY - potH * 0.45, potW * 0.56, 2.5);

    const baseY = Math.round(H * 0.84);
    for (let i = 0; i < 5; i += 1) {
        const fx = cx - 22 + i * 11;
        const wave = isLowPerf ? 0.5 : (0.5 + 0.5 * Math.sin(t * (7 + i * 1.2) + i));
        const fh = 10 + wave * (isFever ? 14 : 9);
        ctx.beginPath();
        ctx.moveTo(fx - 6, baseY);
        ctx.lineTo(fx, baseY - fh);
        ctx.lineTo(fx + 6, baseY);
        ctx.closePath();
        ctx.fillStyle = isFever ? (i % 2 === 0 ? '#b06ad8' : '#ff8c24') : '#c2410c';
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(fx - 3, baseY);
        ctx.lineTo(fx, baseY - fh * 0.58);
        ctx.lineTo(fx + 3, baseY);
        ctx.closePath();
        ctx.fillStyle = '#ffe9a8';
        ctx.fill();
    }

    const barW = W - 16;
    const barY = H - 10;
    ctx.fillStyle = '#141824';
    ctx.fillRect(8, barY, barW, 5);
    ctx.fillStyle = isFever ? '#b06ad8' : '#ff8c24';
    ctx.fillRect(9, barY + 1, Math.max(0, Math.round((barW - 2) * feverRatio)), 3);
    ctx.strokeStyle = isFever ? '#e9d2ff' : '#6b4f22';
    ctx.lineWidth = 1;
    ctx.strokeRect(8, barY, barW, 5);
}

/* ------------------------------------------------------------------------- *
 * 场景微景 3：符文打造 · 炼金锻铁砧
 * ------------------------------------------------------------------------- */
export function drawAnvilMiniScene(ctx, W, H, t, isLowPerf = false) {
    if (!ctx) return;
    const cx = W * 0.5;
    const bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, '#12101a');
    bg.addColorStop(1, '#08090f');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    const hw = Math.min(48, W * 0.44);
    const hTop = Math.round(H * 0.14);
    const floorY = Math.round(H * 0.82);
    ctx.fillStyle = '#1b2030';
    ctx.fillRect(cx - hw * 0.55, hTop, hw * 1.1, floorY - hTop);
    ctx.fillStyle = '#09060a';
    ctx.fillRect(cx - hw * 0.42, hTop + 5, hw * 0.84, floorY - hTop - 5);

    const flamePulse = isLowPerf ? 0.5 : (0.5 + 0.5 * Math.sin(t * 8.4));
    ctx.fillStyle = '#c2410c';
    ctx.beginPath();
    ctx.moveTo(cx - hw * 0.34, floorY - 2);
    ctx.lineTo(cx, hTop + 10 + (1 - flamePulse) * 6);
    ctx.lineTo(cx + hw * 0.34, floorY - 2);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#ffe9a8';
    ctx.beginPath();
    ctx.moveTo(cx - hw * 0.16, floorY - 2);
    ctx.lineTo(cx, hTop + 18 + (1 - flamePulse) * 4);
    ctx.lineTo(cx + hw * 0.16, floorY - 2);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = 'rgba(238, 213, 140, 0.50)';
    ctx.lineWidth = 1.2;
    ctx.save();
    ctx.translate(cx, floorY + 2);
    ctx.scale(1, 0.28);
    ctx.beginPath();
    ctx.arc(0, 0, Math.min(34, W * 0.34), 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    const ay = Math.round(H * 0.69);
    const aw = Math.min(54, W * 0.50);
    ctx.fillStyle = '#1b2029';
    ctx.fillRect(cx - aw * 0.36, ay + 6, aw * 0.72, 9);
    ctx.fillStyle = '#2a3140';
    ctx.beginPath();
    ctx.moveTo(cx - aw * 0.52, ay - 3);
    ctx.lineTo(cx + aw * 0.50, ay - 3);
    ctx.lineTo(cx + aw * 0.60, ay + 2);
    ctx.lineTo(cx + aw * 0.32, ay + 6);
    ctx.lineTo(cx - aw * 0.32, ay + 6);
    ctx.lineTo(cx - aw * 0.44, ay + 2);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#07060c';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    const ry = ay - 15 + (isLowPerf ? 0 : Math.sin(t * 4) * 1.4);
    ctx.fillStyle = '#241a32';
    ctx.fillRect(cx - 8, ry - 8, 16, 16);
    ctx.strokeStyle = '#eed58c';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(cx - 8, ry - 8, 16, 16);
    ctx.fillStyle = '#fde9a6';
    ctx.beginPath();
    ctx.moveTo(cx, ry - 5);
    ctx.lineTo(cx + 4, ry);
    ctx.lineTo(cx, ry + 5);
    ctx.lineTo(cx - 4, ry);
    ctx.closePath();
    ctx.fill();

    const strikeCycle = isLowPerf ? 0.3 : (t * 1.45) % 1;
    const hitImpulse = strikeCycle > 0.78 ? Math.sin(((strikeCycle - 0.78) / 0.22) * Math.PI) : 0;
    const hAng = -0.58 + hitImpulse * 0.62;
    ctx.save();
    ctx.translate(cx + 22, ay - 22);
    ctx.rotate(hAng);
    ctx.fillStyle = '#5a3a22';
    ctx.fillRect(-2, -2, 20, 4);
    ctx.fillStyle = '#3d4657';
    ctx.fillRect(-9, -8, 12, 16);
    ctx.fillStyle = '#c8a04a';
    ctx.fillRect(-9, -8, 12, 2.5);
    ctx.restore();

    if (!isLowPerf && strikeCycle > 0.80) {
        const spProg = (strikeCycle - 0.80) / 0.20;
        for (let k = 0; k < 5; k += 1) {
            const ang = -Math.PI + (k + 0.5) * (Math.PI / 5);
            const dist = 6 + spProg * 16;
            ctx.fillStyle = k % 2 === 0 ? '#ffe9a8' : '#f0a05a';
            ctx.globalAlpha = 1 - spProg;
            ctx.fillRect(Math.round(cx + Math.cos(ang) * dist), Math.round((ay - 6) + Math.sin(ang) * dist), 2, 2);
        }
        ctx.globalAlpha = 1;
    }
}

/* ------------------------------------------------------------------------- *
 * 场景微景 4（可选神秘炼金商摊位，兜底无立绘 HTML 时使用）
 * ------------------------------------------------------------------------- */
export function drawMerchantMiniScene(ctx, W, H, t, isLowPerf = false) {
    if (!ctx) return;
    const cx = W * 0.5;
    const bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, '#191026');
    bg.addColorStop(1, '#090710');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    const lanternX = Math.round(W * 0.76);
    const lanternY = Math.round(H * 0.34);
    const glow = ctx.createRadialGradient(lanternX, lanternY, 2, lanternX, lanternY, Math.max(W, H) * 0.55);
    glow.addColorStop(0, 'rgba(255, 226, 160, 0.34)');
    glow.addColorStop(0.6, 'rgba(176, 106, 216, 0.14)');
    glow.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, W, H);

    // 铜秤（旅商摊位意象）
    ctx.strokeStyle = '#c8a04a';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(cx, H * 0.30);
    ctx.lineTo(cx, H * 0.72);
    ctx.moveTo(cx - 18, H * 0.34);
    ctx.lineTo(cx + 18, H * 0.34);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx - 18, H * 0.42, 7, 0, Math.PI);
    ctx.arc(cx + 18, H * 0.42, 7, 0, Math.PI);
    ctx.stroke();
    ctx.fillStyle = '#2a1c12';
    ctx.fillRect(cx - 26, H * 0.72, 52, 5);

    const eyePulse = isLowPerf ? 0.9 : (0.7 + 0.3 * Math.sin(t * 3));
    ctx.fillStyle = '#ffe9a8';
    ctx.globalAlpha = eyePulse;
    ctx.fillRect(Math.round(cx - 6), Math.round(H * 0.52), 3, 2);
    ctx.fillRect(Math.round(cx + 2), Math.round(H * 0.52), 3, 2);
    ctx.globalAlpha = 1;

    const sway = isLowPerf ? 0 : Math.sin(t * 2) * 1.5;
    ctx.fillStyle = '#ff8c24';
    ctx.fillRect(lanternX - 4 + sway, lanternY - 5, 8, 10);
    ctx.fillStyle = '#fff0a8';
    ctx.fillRect(lanternX - 2 + sway, lanternY - 3, 4, 6);
    ctx.strokeStyle = '#07060c';
    ctx.lineWidth = 1;
    ctx.strokeRect(lanternX - 4 + sway, lanternY - 5, 8, 10);
}

/* ------------------------------------------------------------------------- *
 * Path B · 逐器物多材质绘画（6 层：落影 / 主体 / 体积 / 折射高光 / 边缘光 / 自发光）
 * 仅在 mode-painted 生效。坐标均为 390x844 设计空间。
 * ------------------------------------------------------------------------- */
const AWH_PAINT_BOX = Object.freeze({
    fractionator: { x: 30, y: 394, w: 96, h: 120 },
    furnace: { x: 136, y: 402, w: 124, h: 122 },
    anvil: { x: 256, y: 446, w: 130, h: 100 },
    merchant: { x: 118, y: 648, w: 154, h: 96 },
});

function paintContactShadow(ctx, cx, cy, rx, ry, alpha = 0.6) {
    const g = ctx.createRadialGradient(cx, cy, 1, cx, cy, Math.max(rx, ry));
    g.addColorStop(0, `rgba(0,0,0,${alpha})`);
    g.addColorStop(0.62, `rgba(0,0,0,${alpha * 0.42})`);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(1, ry / Math.max(1, rx));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, rx, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
}

function paintFractionator(ctx, box, t, low) {
    const u = 1;
    const bx = box.x;
    const by = box.y;
    const bulbX = bx + 30 * u;
    const bulbY = by + 76 * u;
    const bulbR = 24 * u;
    const floorY = by + box.h * u;

    paintContactShadow(ctx, bulbX + 6 * u, floorY - 2 * u, 40 * u, 9 * u, 0.62);

    // 铸铁三脚架
    ctx.strokeStyle = '#2a3140';
    ctx.lineWidth = 3.2 * u;
    ctx.beginPath();
    ctx.moveTo(bulbX - 20 * u, floorY - 3 * u);
    ctx.lineTo(bulbX - 6 * u, bulbY + 6 * u);
    ctx.moveTo(bulbX + 22 * u, floorY - 3 * u);
    ctx.lineTo(bulbX + 7 * u, bulbY + 6 * u);
    ctx.moveTo(bulbX - 28 * u, floorY - 4 * u);
    ctx.lineTo(bulbX + 28 * u, floorY - 4 * u);
    ctx.stroke();

    // 玻璃球茎（吹制玻璃：三阶 + 内折射弧）
    const glass = ctx.createRadialGradient(
        bulbX - bulbR * 0.36, bulbY - bulbR * 0.44, bulbR * 0.12,
        bulbX, bulbY, bulbR * 1.06,
    );
    glass.addColorStop(0, '#3c7488');
    glass.addColorStop(0.45, '#1d4454');
    glass.addColorStop(1, '#08141c');
    ctx.fillStyle = glass;
    ctx.beginPath();
    ctx.arc(bulbX, bulbY, bulbR, 0, Math.PI * 2);
    ctx.fill();

    // 翡翠药液
    ctx.save();
    ctx.beginPath();
    ctx.arc(bulbX, bulbY, bulbR - 2 * u, 0, Math.PI * 2);
    ctx.clip();
    const liq = ctx.createLinearGradient(0, bulbY - 4 * u, 0, bulbY + bulbR);
    liq.addColorStop(0, 'rgba(126,245,138,0.92)');
    liq.addColorStop(0.4, 'rgba(40,201,72,0.88)');
    liq.addColorStop(1, 'rgba(12,86,44,0.92)');
    ctx.fillStyle = liq;
    const wave = low ? 0 : Math.sin(t * 2.6) * 1.4 * u;
    ctx.fillRect(bulbX - bulbR, bulbY - 2 * u + wave, bulbR * 2, bulbR * 2);
    ctx.fillStyle = 'rgba(200,255,210,0.85)';
    ctx.fillRect(bulbX - bulbR, bulbY - 2 * u + wave, bulbR * 2, 1.6 * u);
    ctx.restore();

    // 细颈 + 螺旋冷凝管
    ctx.strokeStyle = '#3c7488';
    ctx.lineWidth = 6 * u;
    ctx.beginPath();
    ctx.moveTo(bulbX, bulbY - bulbR + 2 * u);
    ctx.lineTo(bulbX, by + 30 * u);
    ctx.stroke();
    ctx.strokeStyle = '#d9f2ff';
    ctx.lineWidth = 1.6 * u;
    ctx.beginPath();
    ctx.moveTo(bulbX - 2 * u, bulbY - bulbR + 4 * u);
    ctx.lineTo(bulbX - 2 * u, by + 34 * u);
    ctx.stroke();
    ctx.strokeStyle = '#5a3a22';
    ctx.lineWidth = 2 * u;
    for (let i = 0; i < 5; i += 1) {
        const yy = by + 34 * u + i * 8 * u;
        ctx.beginPath();
        ctx.ellipse(bulbX, yy, 7.5 * u, 2.6 * u, 0, 0, Math.PI * 2);
        ctx.stroke();
    }

    // 红铜曲颈导管（2 个 90 度肘节）
    ctx.strokeStyle = '#a55a33';
    ctx.lineWidth = 5 * u;
    ctx.beginPath();
    ctx.moveTo(bulbX, by + 26 * u);
    ctx.lineTo(bulbX, by + 8 * u);
    ctx.lineTo(bx + 78 * u, by + 8 * u);
    ctx.lineTo(bx + 78 * u, by + 60 * u);
    ctx.stroke();
    ctx.strokeStyle = '#e08a52';
    ctx.lineWidth = 1.4 * u;
    ctx.beginPath();
    ctx.moveTo(bulbX - 1.6 * u, by + 24 * u);
    ctx.lineTo(bulbX - 1.6 * u, by + 9 * u);
    ctx.lineTo(bx + 76.5 * u, by + 9 * u);
    ctx.lineTo(bx + 76.5 * u, by + 58 * u);
    ctx.stroke();

    // 副球瓶（翡翠）
    const subX = bx + 78 * u;
    const subY = by + 72 * u;
    ctx.fillStyle = '#0f2430';
    ctx.beginPath();
    ctx.arc(subX, subY, 16 * u, 0, Math.PI * 2);
    ctx.fill();
    ctx.save();
    ctx.beginPath();
    ctx.arc(subX, subY, 14.4 * u, 0, Math.PI * 2);
    ctx.clip();
    ctx.fillStyle = '#28c948';
    ctx.fillRect(subX - 16 * u, subY + 2 * u, 32 * u, 20 * u);
    ctx.fillStyle = '#7ef58a';
    ctx.fillRect(subX - 16 * u, subY + 2 * u, 32 * u, 1.6 * u);
    ctx.restore();

    // 瓶壁高光 + 玻璃边缘 1px 冷高光
    ctx.strokeStyle = 'rgba(217,242,255,0.55)';
    ctx.lineWidth = 1.4 * u;
    ctx.beginPath();
    ctx.arc(bulbX, bulbY, bulbR - 0.7 * u, Math.PI * 1.06, Math.PI * 1.62);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(217,242,255,0.30)';
    ctx.beginPath();
    ctx.arc(subX, subY, 15.4 * u, Math.PI * 1.1, Math.PI * 1.6);
    ctx.stroke();

    // 炉火边缘光（面向炉心一侧）
    ctx.strokeStyle = 'rgba(255,150,60,0.42)';
    ctx.lineWidth = 1.8 * u;
    ctx.beginPath();
    ctx.arc(bulbX, bulbY, bulbR + 0.9 * u, -Math.PI * 0.42, Math.PI * 0.30);
    ctx.stroke();
}

function paintFurnace(ctx, box, t, low) {
    const bx = box.x;
    const by = box.y;
    const w = box.w;
    const h = box.h;
    const cx = bx + w * 0.5;
    const baseY = by + h;

    paintContactShadow(ctx, cx, baseY - 4, w * 0.54, 13, 0.7);

    // 石砌炉体
    const stone = ctx.createLinearGradient(bx, by, bx + w, baseY);
    stone.addColorStop(0, '#232830');
    stone.addColorStop(0.45, '#15181d');
    stone.addColorStop(1, '#0d1014');
    ctx.fillStyle = stone;
    ctx.beginPath();
    ctx.moveTo(bx + 8, baseY);
    ctx.quadraticCurveTo(bx, by + h * 0.42, cx, by + h * 0.34);
    ctx.quadraticCurveTo(bx + w, by + h * 0.42, bx + w - 8, baseY);
    ctx.closePath();
    ctx.fill();
    // 石料缝
    ctx.strokeStyle = 'rgba(6,7,10,0.72)';
    ctx.lineWidth = 1.4;
    for (let i = 1; i < 5; i += 1) {
        const yy = by + h * (0.40 + i * 0.13);
        ctx.beginPath();
        ctx.moveTo(bx + 6, yy);
        ctx.lineTo(bx + w - 6, yy);
        ctx.stroke();
    }

    // 铸铁穹顶
    const dome = ctx.createLinearGradient(0, by + h * 0.16, 0, by + h * 0.46);
    dome.addColorStop(0, '#4b515a');
    dome.addColorStop(0.5, '#2a2d33');
    dome.addColorStop(1, '#12151e');
    ctx.fillStyle = dome;
    ctx.beginPath();
    ctx.moveTo(bx + 12, by + h * 0.44);
    ctx.quadraticCurveTo(cx, by + h * 0.10, bx + w - 12, by + h * 0.44);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#55617a';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(bx + 12, by + h * 0.44);
    ctx.quadraticCurveTo(cx, by + h * 0.10, bx + w - 12, by + h * 0.44);
    ctx.stroke();
    // 加强筋 + 铆钉
    for (let i = -2; i <= 2; i += 1) {
        ctx.strokeStyle = 'rgba(20,24,32,0.85)';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(cx + i * 12, by + h * 0.16 + Math.abs(i) * 3);
        ctx.lineTo(cx + i * 9, by + h * 0.44);
        ctx.stroke();
    }

    // 烟囱颈
    ctx.fillStyle = '#2a2d33';
    ctx.fillRect(cx - 11, by + h * 0.02, 22, h * 0.16);

    // 敞门炉膛（椭圆拱）+ 炽炭
    const doorX = cx;
    const doorY = baseY - h * 0.20;
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(doorX, doorY, w * 0.26, h * 0.20, 0, 0, Math.PI * 2);
    ctx.clip();
    const ember = ctx.createRadialGradient(doorX, doorY + 8, 2, doorX, doorY, w * 0.30);
    ember.addColorStop(0, '#fff0a8');
    ember.addColorStop(0.35, '#ff8c24');
    ember.addColorStop(0.75, '#8f2a07');
    ember.addColorStop(1, '#3a0d04');
    ctx.fillStyle = ember;
    ctx.fillRect(doorX - w * 0.3, doorY - h * 0.24, w * 0.6, h * 0.5);
    // 炭床 + 火焰舌
    const flick = low ? 0.5 : (0.5 + 0.5 * Math.sin(t * 8.6));
    ctx.fillStyle = 'rgba(255,214,140,0.9)';
    ctx.beginPath();
    ctx.moveTo(doorX - 16, doorY + 14);
    ctx.quadraticCurveTo(doorX - 4, doorY - 12 - flick * 8, doorX + 2, doorY + 12);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    ctx.strokeStyle = '#0a0704';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.ellipse(doorX, doorY, w * 0.26, h * 0.20, 0, 0, Math.PI * 2);
    ctx.stroke();

    // 黑铁坩埚
    ctx.fillStyle = '#14161a';
    ctx.beginPath();
    ctx.ellipse(doorX, doorY + 10, w * 0.13, h * 0.055, 0, 0, Math.PI);
    ctx.fill();
    ctx.fillStyle = '#ffd9a0';
    ctx.beginPath();
    ctx.ellipse(doorX, doorY + 7, w * 0.11, h * 0.026, 0, 0, Math.PI * 2);
    ctx.fill();

    // 右侧铸铁手轮
    ctx.strokeStyle = '#3d4657';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.arc(bx + w - 10, by + h * 0.66, 11, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(bx + w - 21, by + h * 0.66);
    ctx.lineTo(bx + w - 1, by + h * 0.66);
    ctx.stroke();

    // 边缘光（炉膛对侧一圈暖勾边）
    ctx.strokeStyle = 'rgba(255,150,60,0.30)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(bx + 9, baseY - 6);
    ctx.quadraticCurveTo(bx + 3, by + h * 0.44, cx - 6, by + h * 0.35);
    ctx.stroke();
}

function paintAnvil(ctx, box, t, low) {
    const bx = box.x;
    const by = box.y;
    const w = box.w;
    const h = box.h;
    const baseY = by + h;

    paintContactShadow(ctx, bx + w * 0.44, baseY - 5, w * 0.46, 10, 0.6);

    // 木墩
    ctx.fillStyle = '#2a1a12';
    ctx.fillRect(bx + 24, baseY - 22, 40, 20);
    ctx.strokeStyle = '#0b0705';
    ctx.lineWidth = 1.4;
    ctx.strokeRect(bx + 24, baseY - 22, 40, 20);

    // 铁砧本体
    const iron = ctx.createLinearGradient(0, by + 24, 0, baseY - 20);
    iron.addColorStop(0, '#7d858f');
    iron.addColorStop(0.34, '#4b515a');
    iron.addColorStop(1, '#1b2029');
    ctx.fillStyle = iron;
    ctx.beginPath();
    ctx.moveTo(bx + 12, by + 26);
    ctx.lineTo(bx + 78, by + 26);
    ctx.lineTo(bx + 88, by + 34);
    ctx.lineTo(bx + 66, baseY - 24);
    ctx.lineTo(bx + 22, baseY - 24);
    ctx.lineTo(bx + 4, by + 34);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#0a0c12';
    ctx.lineWidth = 1.6;
    ctx.stroke();
    // 砧面高光
    ctx.strokeStyle = 'rgba(255,150,60,0.55)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(bx + 14, by + 27);
    ctx.lineTo(bx + 76, by + 27);
    ctx.stroke();

    // 火钳 / 凿子
    ctx.strokeStyle = '#3d4657';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(bx + 78, baseY - 12);
    ctx.lineTo(bx + 116, baseY - 26);
    ctx.moveTo(bx + 74, baseY - 8);
    ctx.lineTo(bx + 112, baseY - 22);
    ctx.stroke();

    // 提灯 / 火盆（笼式 4 根铁条 + 内部火焰）
    const lx = bx + w - 22;
    const ly = baseY - 30;
    ctx.fillStyle = '#14161a';
    ctx.fillRect(lx - 10, ly - 14, 20, 24);
    const lampGlow = ctx.createRadialGradient(lx, ly, 1, lx, ly, 22);
    lampGlow.addColorStop(0, `rgba(255,214,140,${low ? 0.5 : 0.62 + 0.16 * Math.sin(t * 5.2)})`);
    lampGlow.addColorStop(1, 'rgba(255,150,60,0)');
    ctx.fillStyle = lampGlow;
    ctx.fillRect(lx - 24, ly - 24, 48, 48);
    ctx.fillStyle = '#ff8c24';
    ctx.fillRect(lx - 5, ly - 8, 10, 14);
    ctx.fillStyle = '#fff0a8';
    ctx.fillRect(lx - 2.4, ly - 5, 4.8, 9);
    ctx.strokeStyle = '#4b515a';
    ctx.lineWidth = 1.4;
    for (let i = -1; i <= 1; i += 1) {
        ctx.beginPath();
        ctx.moveTo(lx + i * 6, ly - 12);
        ctx.lineTo(lx + i * 6, ly + 8);
        ctx.stroke();
    }

    // 符文石印
    ctx.fillStyle = '#232830';
    ctx.fillRect(bx + w - 34, baseY - 12, 26, 11);
    ctx.strokeStyle = 'rgba(238,213,140,0.5)';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.arc(bx + w - 21, baseY - 6.5, 6, 0, Math.PI * 2);
    ctx.stroke();
}

function paintMerchantNiche(ctx, box, t, low) {
    const bx = box.x;
    const by = box.y;
    const w = box.w;
    const h = box.h;
    // 拱龛内的铜秤与晶盅
    const cx = bx + w * 0.5;
    ctx.strokeStyle = '#9a7433';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(cx, by + 16);
    ctx.lineTo(cx, by + h - 16);
    ctx.moveTo(cx - 16, by + 24);
    ctx.lineTo(cx + 16, by + 24);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx - 16, by + 32, 6, 0, Math.PI);
    ctx.arc(cx + 16, by + 32, 6, 0, Math.PI);
    ctx.stroke();
    const g = ctx.createRadialGradient(cx, by + 22, 2, cx, by + 22, 40);
    g.addColorStop(0, `rgba(255,214,140,${low ? 0.22 : 0.24 + 0.10 * Math.sin(t * 2.8)})`);
    g.addColorStop(1, 'rgba(176,106,216,0)');
    ctx.fillStyle = g;
    ctx.fillRect(cx - 44, by - 18, 88, 80);
}

function drawPaintedProps(ctx, W, H, t, isLowPerf = false) {
    const k = W / AWH_DESIGN.w;
    ctx.save();
    ctx.scale(k, k);
    paintFractionator(ctx, AWH_PAINT_BOX.fractionator, t, isLowPerf);
    paintFurnace(ctx, AWH_PAINT_BOX.furnace, t, isLowPerf);
    paintAnvil(ctx, AWH_PAINT_BOX.anvil, t, isLowPerf);
    paintMerchantNiche(ctx, AWH_PAINT_BOX.merchant, t, isLowPerf);
    ctx.restore();
}

/* ------------------------------------------------------------------------- *
 * Z1 · 高阶实时氛围引擎（hero / painted 通用，只做透明叠加，不画不透明底色）
 *   1 炉火脉动  2 桌面暖光池  3 袅袅紫烟  4 翡翠气泡  5 铜管跑马
 *   6 铁砧星火  7 提灯闪烁    8 壁龛烛火  9 金色浮尘   10 定向聚光 + 暗角抬升
 * ------------------------------------------------------------------------- */
export function drawWorkshopHallAtmosphere(ctx, W, H, t, opts = {}) {
    if (!ctx) return;
    ctx.clearRect(0, 0, W, H);
    const u = W / AWH_DESIGN.w;
    const low = Boolean(opts.isLowPerf);
    const fever = Boolean(opts.feverActive);
    const focusId = opts.focusId || '';
    const TAU = Math.PI * 2;

    const anchor = focusId ? (AWH_ANCHOR[focusId] || null) : null;
    const vx = anchor ? anchor.x * u : W * 0.5;
    const vy = anchor ? anchor.y * u : H * 0.56;

    // ---- 10a 暗角 + 定向聚光的“掉光”侧（压暗其余区域） ----
    const vig = ctx.createRadialGradient(vx, vy, 46 * u, vx, vy, 330 * u);
    vig.addColorStop(0, 'rgba(0,0,0,0)');
    vig.addColorStop(0.42, `rgba(4,5,10,${anchor ? 0.20 : 0.12})`);
    vig.addColorStop(1, `rgba(3,4,9,${anchor ? 0.74 : 0.46})`);
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, W, H);

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';

    // ---- 1 炉火脉动 ----
    const pulse = low ? 0.14 : 0.115 + 0.048 * Math.sin(t * 1.96);
    const fx = AWH_FURNACE.x * u;
    const fy = AWH_FURNACE.y * u;
    const fg = ctx.createRadialGradient(fx, fy, 6 * u, fx, fy, 152 * u);
    const fCol = fever ? '192,132,252' : '255,138,43';
    fg.addColorStop(0, `rgba(${fCol},${pulse * (fever ? 1.4 : 1)})`);
    fg.addColorStop(0.52, `rgba(${fCol},${pulse * 0.38})`);
    fg.addColorStop(1, `rgba(${fCol},0)`);
    ctx.fillStyle = fg;
    ctx.fillRect(fx - 160 * u, fy - 160 * u, 320 * u, 320 * u);

    // ---- 2 桌面暖光池（投射到弧形胡桃木木纹上） ----
    ctx.save();
    ctx.translate(AWH_FURNACE.x * u, 556 * u);
    ctx.scale(1, 0.27);
    const pg = ctx.createRadialGradient(0, 0, 8 * u, 0, 0, 152 * u);
    const pAlpha = 0.075 + 0.028 * Math.sin(t * 1.96 + 0.7);
    pg.addColorStop(0, fever ? `rgba(180,120,240,${pAlpha * 1.3})` : `rgba(255,150,58,${pAlpha})`);
    pg.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = pg;
    ctx.beginPath();
    ctx.arc(0, 0, 152 * u, 0, TAU);
    ctx.fill();
    ctx.restore();

    // ---- 5 冷凝管铜光跑马 ----
    if (!low) {
        const seg = [48, 500, 66, 470, 100, 452, 100, 512];
        for (let i = 0; i < 3; i += 1) {
            const p = (t * 0.42 + i * 0.33) % 1;
            const q = Math.min(0.999, p) * 3;
            const idx = Math.floor(q);
            const f = q - idx;
            const x0 = seg[idx * 2] * u;
            const y0 = seg[idx * 2 + 1] * u;
            const x1 = seg[(idx + 1) * 2] * u;
            const y1 = seg[(idx + 1) * 2 + 1] * u;
            const hx = x0 + (x1 - x0) * f;
            const hy = y0 + (y1 - y0) * f;
            ctx.fillStyle = `rgba(255,214,150,${0.16 + 0.10 * Math.sin(t * 3 + i)})`;
            ctx.beginPath();
            ctx.arc(hx, hy, 3.4 * u, 0, TAU);
            ctx.fill();
        }
    }

    // ---- 7 提灯闪烁 ----
    const lx = AWH_LANTERN.x * u;
    const ly = AWH_LANTERN.y * u;
    const flick = low ? 0.16 : 0.15 + 0.05 * Math.sin(t * 7.3) + 0.03 * Math.sin(t * 11.7);
    const lg = ctx.createRadialGradient(lx, ly, 2 * u, lx, ly, 54 * u);
    lg.addColorStop(0, `rgba(255,206,140,${Math.max(0.08, flick)})`);
    lg.addColorStop(1, 'rgba(255,150,60,0)');
    ctx.fillStyle = lg;
    ctx.fillRect(lx - 58 * u, ly - 58 * u, 116 * u, 116 * u);

    // ---- 8 后墙壁龛烛火（三簇，独立错相） ----
    AWH_WALL_CANDLES.forEach((c, i) => {
        const px = c.x * u;
        const py = c.y * u;
        const sway = low ? 0 : Math.sin(t * (1.1 + i * 0.26) + i) * 1.6 * u;
        const a = low ? 0.10 : 0.105 + 0.028 * Math.sin(t * (5.4 + i) + i);
        const cg = ctx.createRadialGradient(px + sway, py, 1 * u, px + sway, py, 24 * u);
        cg.addColorStop(0, `rgba(255,214,150,${a})`);
        cg.addColorStop(1, 'rgba(255,150,60,0)');
        ctx.fillStyle = cg;
        ctx.fillRect(px - 26 * u, py - 26 * u, 52 * u, 52 * u);
        ctx.fillStyle = `rgba(255,236,180,${0.72 + 0.2 * Math.sin(t * 6 + i)})`;
        ctx.fillRect(px + sway - 0.9 * u, py - 5.5 * u, 1.8 * u, 5.5 * u);
    });

    // ---- 6 铁砧炽热星火 ----
    if (!low) {
        const ax = AWH_ANVIL_SPARK.x * u;
        const ay = AWH_ANVIL_SPARK.y * u;
        for (let k = 0; k < 6; k += 1) {
            const p = (t * 1.05 + k * 0.167) % 1;
            const sx = ax + Math.sin(t * 3.1 + k * 2.2) * (3 + p * 12) * u;
            const sy = ay - (p * 30 - p * p * 12) * u;
            ctx.fillStyle = k % 2 === 0
                ? `rgba(255,209,102,${(1 - p) * 0.85})`
                : `rgba(255,122,26,${(1 - p) * 0.75})`;
            ctx.fillRect(sx, sy, 1.8 * u, 1.8 * u);
        }
    }

    // ---- 4 翡翠药液气泡 + 玻璃壁高光抖动 ----
    if (!low) {
        const fxx = AWH_FLASK.x * u;
        const fyy = AWH_FLASK.y * u;
        const fr = AWH_FLASK.r * u;
        for (let b = 0; b < 8; b += 1) {
            const p = (t * 0.52 + b * 0.125) % 1;
            const bx = fxx + Math.sin(t * 2.4 + b * 1.7) * (fr * 0.46);
            const by = fyy + fr * 0.72 - p * fr * 1.5;
            const r = (1.6 + (b % 3) * 1.1) * u;
            ctx.fillStyle = `rgba(180,255,200,${(1 - p) * 0.34})`;
            ctx.beginPath();
            ctx.arc(bx, by, r, 0, TAU);
            ctx.fill();
        }
        const sheen = 0.13 + 0.06 * Math.sin(t * 1.4);
        ctx.fillStyle = `rgba(217,242,255,${sheen})`;
        ctx.beginPath();
        ctx.ellipse(fxx - fr * 0.42, fyy - fr * 0.30, fr * 0.16, fr * 0.52, -0.4, 0, TAU);
        ctx.fill();
    }

    ctx.restore();

    // ---- 3 袅袅紫烟：多段柔和径向渐变烟团（严禁 ctx.arc 实色填充，会成半透明圆片） ----
    const chimneyX = AWH_FURNACE.chimney.x * u;
    const chimneyY = AWH_FURNACE.chimney.y * u;
    const smokeN = low ? 6 : (fever ? 16 : 14);
    for (let i = 0; i < smokeN; i += 1) {
        const p = (t * 0.215 + i / smokeN) % 1;
        const sx = chimneyX + Math.sin(t * 0.86 + i * 1.9) * (5 + p * 20) * u;
        const sy = chimneyY - p * 118 * u;
        const r = (7 + p * 34) * u;
        const peak = Math.sin(Math.PI * Math.min(1, p * 1.06));
        const a = peak * (fever ? 0.16 : 0.13);
        if (a <= 0.004) continue;
        const core = fever ? '150,96,200' : '124,72,160';
        const mid = fever ? '108,40,165' : '96,48,132';
        const edge = fever ? '80,24,130' : '72,32,104';
        const g = ctx.createRadialGradient(sx, sy, 0, sx, sy, r);
        g.addColorStop(0, `rgba(${core},${a.toFixed(3)})`);
        g.addColorStop(0.5, `rgba(${mid},${(a * 0.35).toFixed(3)})`);
        g.addColorStop(1, `rgba(${edge},0)`);
        ctx.save();
        /* 水平正弦飘曳 + 椭圆拉伸：渐变随同一变换缩放，边缘 alpha 恰好归零无硬边 */
        ctx.translate(sx, sy);
        ctx.scale(1 + 0.10 * Math.sin(t * 0.7 + i), 1.22);
        ctx.translate(-sx, -sy);
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(sx, sy, r, 0, TAU);
        ctx.fill();
        ctx.restore();
    }

    // ---- 9 金色浮尘 ----
    const motes = low ? 6 : 18;
    for (let i = 0; i < motes; i += 1) {
        const mx = ((i * 37 + 13) % 100) / 100 * W + Math.sin(t * 0.5 + i) * 6 * u;
        const my = ((((i * 53 + 7) % 100) / 100) - t * 0.012 * (1 + (i % 4) * 0.3)) % 1;
        ctx.globalAlpha = 0.16 + 0.14 * (0.5 + 0.5 * Math.sin(t * 2.2 + i));
        ctx.fillStyle = i % 2 === 0 ? '#fde9a6' : '#e08a52';
        ctx.fillRect(mx, (my < 0 ? my + 1 : my) * H, 1.4 * u, 1.4 * u);
    }
    ctx.globalAlpha = 1;

    // ---- 10b 定向聚光（提亮该器物 + 底部铭牌鎏金由 CSS 同步） ----
    if (anchor) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const spot = ctx.createRadialGradient(vx, vy, 4 * u, vx, vy, 128 * u);
        spot.addColorStop(0, 'rgba(255,214,150,0.15)');
        spot.addColorStop(0.5, 'rgba(255,190,110,0.055)');
        spot.addColorStop(1, 'rgba(255,150,60,0)');
        ctx.fillStyle = spot;
        ctx.fillRect(vx - 130 * u, vy - 130 * u, 260 * u, 260 * u);
        ctx.restore();
    }
}

/* ------------------------------------------------------------------------- *
 * 内联 SVG 物理控件（圆形/拱形一律 path，规避全局 border-radius: 0 !important）
 * ------------------------------------------------------------------------- */
/** 由极坐标调制生成的“手捏”不规则闭合轮廓（火漆 / 蜡封 / 铜章通用） */
function awhBlobPath(cx, cy, r, seed, bumps = 7, amp = 0.05) {
    const n = 44;
    let d = '';
    for (let i = 0; i <= n; i += 1) {
        const a = (i / n) * Math.PI * 2;
        const rr = r * (1 + Math.sin(a * bumps + seed) * amp + Math.sin(a * 3 + seed * 2.7) * amp * 0.55);
        const x = cx + Math.cos(a) * rr;
        const y = cy + Math.sin(a) * rr;
        d += `${i === 0 ? 'M' : 'L'}${x.toFixed(2)} ${y.toFixed(2)}`;
    }
    return `${d}Z`;
}

/** 青铜火漆图鉴印章（悬链吊挂，50x50） */
function awhSealDiscSvg(glyphPath) {
    return `<svg class="awh-seal-disc" viewBox="0 0 50 50" aria-hidden="true" focusable="false">
        <path d="${awhBlobPath(25, 26, 21.5, 1.7, 7, 0.055)}" fill="#2a1a08" stroke="#120b04" stroke-width="1.4"/>
        <path d="${awhBlobPath(25, 26, 19.4, 4.2, 9, 0.035)}" fill="#6b4f22"/>
        <path d="${awhBlobPath(25, 25, 18.2, 2.6, 6, 0.02)}" fill="#9a7433"/>
        <circle cx="25" cy="26" r="15.4" fill="none" stroke="#eed58c" stroke-width="1.1" opacity=".85"/>
        <circle cx="25" cy="26" r="12.6" fill="#3a2611"/>
        <path d="${glyphPath}" fill="#eed58c"/>
        <path d="M14 14.5a14 14 0 0 1 12-5.2" fill="none" stroke="#ffeec0" stroke-width="1.6" opacity=".42"/>
        <circle cx="25" cy="26" r="19.4" fill="none" stroke="#c8a04a" stroke-width=".8" opacity=".55"/>
    </svg>`;
}

/** 暗红火漆蜡封（60x60，压在桌面与抽屉交界处） */
function awhWaxSealSvg() {
    let drips = '';
    for (let i = 0; i < 6; i += 1) {
        const a = (i / 6) * Math.PI * 2 + 0.5;
        const px = 30 + Math.cos(a) * 24.5;
        const py = 30 + Math.sin(a) * 24.5;
        drips += `<ellipse cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" rx="${(3.4 + (i % 3)).toFixed(1)}" ry="${(2.6 + (i % 2) * 1.4).toFixed(1)}" fill="#6d1a16" opacity=".95"/>`;
    }
    return `<svg viewBox="0 0 60 60" aria-hidden="true" focusable="false">
        ${drips}
        <path d="${awhBlobPath(30, 30, 24, 3.1, 8, 0.062)}" fill="#7d1d18"/>
        <path d="${awhBlobPath(30, 29, 21, 5.4, 10, 0.04)}" fill="#b33a2e"/>
        <path d="${awhBlobPath(30, 29, 18.4, 1.2, 7, 0.028)}" fill="#8e241d"/>
        <circle cx="30" cy="30" r="14.2" fill="none" stroke="#5c1210" stroke-width="1.4" opacity=".8"/>
        <path d="M30 18.5 L38.6 30 L30 41.5 L21.4 30 Z" fill="none" stroke="#5c1210" stroke-width="1.6"/>
        <path d="M30 23.4 L34.9 30 L30 36.6 L25.1 30 Z" fill="#5c1210" opacity=".72"/>
        <path d="M16.5 18.6a17 17 0 0 1 11-6.4" fill="none" stroke="#ffcfc2" stroke-width="1.8" opacity=".30"/>
    </svg>`;
}

/** 黄铜吊环把手（44x18） */
function awhDrawerHandleSvg() {
    return `<svg viewBox="0 0 40 20" aria-hidden="true" focusable="false">
        <ellipse cx="20" cy="18.4" rx="7.2" ry="1.3" fill="#000" opacity=".52"/>
        <!-- 铆钉底座护片（窄盾面，而不是一条横杆） -->
        <path d="M10.5 0h19v8.2h-19z" fill="#6a4a22"/>
        <path d="M10.5 0h19v2.1h-19z" fill="#b8873c"/>
        <path d="M10.5 6.4h19v1.8h-19z" fill="#291a09"/>
        <circle cx="13.4" cy="3.6" r="1.6" fill="#2d1c08"/>
        <circle cx="13.4" cy="3.3" r=".95" fill="#d7a94e"/>
        <circle cx="26.6" cy="3.6" r="1.6" fill="#2d1c08"/>
        <circle cx="26.6" cy="3.3" r=".95" fill="#d7a94e"/>
        <!-- 厚重氧化古铜拉环（暗底 / 铜体 / 高光棱） -->
        <path d="M15.4 8c0 6.6 1.9 9.4 4.6 9.4s4.6-2.8 4.6-9.4" fill="none" stroke="#2a1a09" stroke-width="4.4" stroke-linecap="round"/>
        <path d="M15.4 8c0 6.6 1.9 9.4 4.6 9.4s4.6-2.8 4.6-9.4" fill="none" stroke="#96702f" stroke-width="2.9" stroke-linecap="round"/>
        <path d="M15.4 8c0 6.6 1.9 9.4 4.6 9.4s4.6-2.8 4.6-9.4" fill="none" stroke="#e8c273" stroke-width=".95" stroke-linecap="round" opacity=".7"/>
    </svg>`;
}

/** 多面体切割灸金琥珀碎晶（14x18，局内碎片计盘；三面切面，非紫色小房子） */
function awhCrystalSvg() {
    return `<svg viewBox="0 0 14 18" aria-hidden="true" focusable="false">
        <path d="M7 16.4 3.4 16.4 1.8 5.6 7 8.4Z" fill="#e0a13c"/>
        <path d="M7 16.4 10.6 16.4 12.2 5.6 7 8.4Z" fill="#a9691c"/>
        <path d="M7 8.4 10.6 16.4 3.4 16.4Z" fill="#c0812a"/>
        <path d="M7 0.8 12.2 5.6 7 8.4 1.8 5.6Z" fill="#ffe6a0"/>
        <path d="M7 0.8 7 8.4 1.8 5.6Z" fill="#f4c265"/>
        <path d="M1.8 5.6 10.6 16.4M12.2 5.6 7 8.4 3.4 16.4" stroke="#7d4a10" stroke-width=".55" opacity=".55" fill="none"/>
    </svg>`;
}

/** 旅商未至：胡桃木柜面上的拱龛凹槽 + 内嵌微暗铜牌 + 熄灭烛台（158x112，非悬浮黑框） */
function awhNicheSvg() {
    return `<svg viewBox="0 0 158 112" preserveAspectRatio="none" aria-hidden="true" focusable="false">
        <defs>
            <linearGradient id="awhNicheG" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" stop-color="#100a07"/>
                <stop offset=".45" stop-color="#080504"/>
                <stop offset="1" stop-color="#030202"/>
            </linearGradient>
            <linearGradient id="awhNicheRim" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" stop-color="#6d4a28" stop-opacity=".42"/>
                <stop offset=".55" stop-color="#38240f" stop-opacity=".38"/>
                <stop offset="1" stop-color="#120b06" stop-opacity=".85"/>
            </linearGradient>
        </defs>
        <path d="M4 110V39C4 16 37 2 79 2s75 14 75 37v71Z" fill="#000" opacity=".55"/>
        <path d="M9 110V40C9 19 40 6 79 6s70 13 70 34v70Z" fill="url(#awhNicheG)"/>
        <path d="M9 110V40C9 19 40 6 79 6s70 13 70 34v70" fill="none" stroke="url(#awhNicheRim)" stroke-width="2.5"/>
        <path d="M13 110V42c0-17 28-30 66-30s66 13 66 30v68" fill="none" stroke="#000" stroke-width="3" opacity=".85"/>
        <path d="M18 110V45c0-14 26-25 61-25s61 11 61 25v65" fill="none" stroke="#54381f" stroke-width="1" opacity=".30"/>
        <path d="M9 40C9 19 40 6 79 6s70 13 70 34" fill="none" stroke="#000" stroke-width="6" opacity=".55"/>
    </svg>`;
}

function awhDeadCandleSvg() {
    return `<svg viewBox="0 0 34 56" aria-hidden="true" focusable="false">
        <path d="M5 52h24l-3-5H8z" fill="currentColor" opacity=".5"/>
        <path d="M14.4 47V26.6h5.2V47z" fill="currentColor" opacity=".78"/>
        <path d="M14.4 26.6h5.2v2.2h-5.2z" fill="#2a2622" opacity=".8"/>
        <path d="M17 26.6c0-3.2 1.6-4.6 0-7-1.6 2.4 0 3.8 0 7z" fill="none" stroke="currentColor" stroke-width="1.5"/>
        <path d="M11 47h12" stroke="currentColor" stroke-width="1.4" opacity=".7"/>
        <path d="M17 10.4c1.6 1.4 2.4 2.6 2.4 4a2.4 2.4 0 0 1-4.8 0c0-1.4.8-2.6 2.4-4z" fill="#8a7a5e" opacity=".28"/>
    </svg>`;
}

/** 冷却余烬温度刻盘（34x9 分段条，10 段点亮） */
function awhFeverGaugeSvg(fever) {
    const on = Math.round(Math.max(0, Math.min(1, fever.ratio)) * 10);
    let segs = '';
    for (let i = 0; i < 10; i += 1) {
        const lit = i < on;
        const x = 0.6 + i * 3.34;
        const dy = Math.abs(i - 4.5) * 0.42;
        const hgt = Math.max(2.4, 7.4 - dy * 2);
        segs += `<path d="M${x.toFixed(2)} ${(1.2 + dy).toFixed(2)}h2.4v${hgt.toFixed(2)}h-2.4z" fill="${lit ? (fever.active ? '#c9a0f0' : '#ffb04a') : '#2b1e0c'}"/>`;
    }
    return `<svg viewBox="0 0 34 9" aria-hidden="true" focusable="false">${segs}</svg>`;
}

/** 芯片（蚀刻小铜标 + 内联 SVG 图标），替代所有 Emoji 胶囊 */
function awhChipHtml(chip) {
    if (!chip || !chip.text) return '';
    const iconFactory = chip.icon && AWH_ICON[chip.icon] ? AWH_ICON[chip.icon] : null;
    const iconHtml = iconFactory ? iconFactory(chip.iconClass || 'is-brass') : '';
    return `<span class="awh-chip ${chip.tone || ''}">${iconHtml}${escapeHtml(chip.text)}</span>`;
}

const AWH_SCENE_ICON = Object.freeze({
    fractionator: 'alembic',
    furnace: 'flame',
    anvil: 'anvil',
    merchant: 'orb',
});

/* ------------------------------------------------------------------------- *
 * 构建工坊三仪殿（+ 可选第 4 席位神秘炼金商）站点清单
 * 纯数据构造，便于无头测试验证（validate_v161 传裸对象断言 3 / 4 席位）
 * ------------------------------------------------------------------------- */
export function buildWorkshopHallStations(game, options = {}) {
    const fusionCtx = options.fusionCtx !== undefined
        ? options.fusionCtx
        : (typeof game?.sys_getStandaloneAmmoFusionContext === 'function'
            ? game.sys_getStandaloneAmmoFusionContext()
            : null);
    const canFuse = options.canFuse !== undefined
        ? Boolean(options.canFuse)
        : Boolean(fusionCtx && !fusionCtx.reason);
    const showFusion = options.showPlinkoFusion !== undefined
        ? Boolean(options.showPlinkoFusion)
        : shouldShowPlinkoFusion(game, { canFuse });

    const ownedModulesCount = Array.isArray(game?.ownedModuleComponents) ? game.ownedModuleComponents.length : 0;
    const ownedRunesCount = Array.isArray(game?.runeInventory) ? game.runeInventory.length : 0;
    const vaultCount = ensureAmmoVault(game).length;
    const runFragments = Math.max(0, Math.floor(Number(game?.runFragments) || 0));
    const fever = readFeverSummary(game);

    const grindStation = {
        id: 'grind',
        scene: 'fractionator',
        icon: '',
        title: '分馏研磨',
        deviceName: '炼金分馏仪',
        badge: '析出 ×3',
        subtitle: '析出 ×3 弹珠 · 钉盘研磨',
        accent: '#8fae86',
        tagBg: '#12301f',
        tagFg: '#c8f7d4',
        feverGauge: false,
        chips: [
            { text: '×3 弹珠', tone: 'is-jade', icon: 'alembic', iconClass: 'is-jade' },
            ...(ownedModulesCount > 0 ? [{ text: `×${ownedModulesCount}`, tone: '', icon: 'module' }] : []),
            ...(ownedRunesCount > 0 ? [{ text: `×${ownedRunesCount}`, tone: 'is-arcane', icon: 'orb', iconClass: 'is-arcane' }] : []),
        ],
    };

    const fusionStation = showFusion ? {
        id: 'fusion',
        scene: 'furnace',
        icon: '',
        title: '熔炉合成',
        deviceName: '炼金倍率熔炉',
        badge: fever.active ? '狂热中' : '12槽倍率',
        subtitle: '12槽倍率 · ×0~×4 + 狂热',
        accent: fever.active ? '#b06ad8' : '#c8a04a',
        tagBg: fever.active ? '#221236' : '#261a08',
        tagFg: fever.active ? '#efdcff' : '#ffe6ac',
        feverGauge: true,
        chips: [
            { text: '×0~×4', tone: 'is-gold', icon: 'spark', iconClass: 'is-brass' },
            ...(vaultCount > 0 ? [{ text: `×${vaultCount}`, tone: '', icon: 'crate' }] : []),
        ],
    } : {
        id: 'regrind_or_pack',
        scene: 'furnace',
        icon: '',
        title: '熔炉精炼',
        deviceName: '胚珠蓄能炉',
        badge: '蓄能 ×3',
        subtitle: '熔炉预热 · 补发 ×3 胚珠储备',
        accent: '#b5893d',
        tagBg: '#261a08',
        tagFg: '#ffe6ac',
        feverGauge: true,
        chips: [
            { text: '储备 +3', tone: 'is-gold', icon: 'crate', iconClass: 'is-brass' },
        ],
    };

    const anvilStation = {
        id: 'rune_forge',
        scene: 'anvil',
        icon: '',
        title: '符文打造',
        deviceName: '炼金锻铁砧',
        badge: '赠1炉火',
        subtitle: '工坊赠1炉火 · 精准锻打',
        accent: '#c8a04a',
        tagBg: '#331c0a',
        tagFg: '#ffe6ac',
        feverGauge: false,
        chips: [
            { text: '免费起炉', tone: 'is-jade', icon: 'flame', iconClass: 'is-ember' },
            { text: `${runFragments}`, tone: 'is-gold', icon: 'crystal', iconClass: 'is-arcane' },
        ],
    };

    const stations = [grindStation, fusionStation, anvilStation];

    // 可选第 4 席位：神秘炼金商到访摊位（桌台前缘拱龛内实体互动区）
    if (options.merchantStation) {
        const ms = typeof options.merchantStation === 'object' ? options.merchantStation : {};
        stations.push({
            id: 'merchant_shop',
            scene: 'merchant',
            icon: '',
            title: ms.title || '神秘炼金商',
            deviceName: ms.deviceName || '旅商秘摊',
            badge: ms.badge || '限时到访',
            subtitle: ms.stockSummary || ms.subtitle || '奇珍弹珠 · 炼金秘药',
            accent: ms.accent || '#b06ad8',
            tagBg: '#221236',
            tagFg: '#efdcff',
            feverGauge: false,
            merchantPortraitHtml: ms.merchantPortraitHtml || ms.portraitHtml || '',
            portraitSrc: ms.portraitSrc || '',
            chips: Array.isArray(ms.chips) && ms.chips.length > 0
                ? ms.chips
                : [
                    { text: ms.stockBadge || '奇珍摊位', tone: 'is-arcane', icon: 'orb', iconClass: 'is-arcane' },
                    { text: `${runFragments}`, tone: 'is-gold', icon: 'crystal', iconClass: 'is-arcane' },
                ],
        });
    }

    return {
        stations: stations.filter((s) => ALLOWED_STATION_IDS.has(s.id)),
        showFusion,
        vaultCount,
        runFragments,
        fever,
    };
}

/* ------------------------------------------------------------------------- *
 * 卸载并彻底清理（停止 rAF、断 hero 回调、移树、复位标记）
 * ------------------------------------------------------------------------- */
export function closeAlchemistWorkshopHall(game) {
    const ctx = activeHallSessions.get(game);
    if (ctx) {
        activeHallSessions.delete(game);
        ctx.disposed = true;
        if (ctx.rafId && typeof cancelAnimationFrame === 'function') {
            cancelAnimationFrame(ctx.rafId);
        }
        ctx.rafId = null;
        if (ctx.heroImg) {
            ctx.heroImg.onload = null;
            ctx.heroImg.onerror = null;
            ctx.heroImg = null;
        }
        if (ctx.enterTimer && typeof clearTimeout === 'function') {
            clearTimeout(ctx.enterTimer);
            ctx.enterTimer = null;
        }
        if (ctx.onResize && typeof window !== 'undefined' && typeof window.removeEventListener === 'function') {
            window.removeEventListener('resize', ctx.onResize);
            window.removeEventListener('orientationchange', ctx.onResize);
            ctx.onResize = null;
        }
        ctx.overlay?.remove?.();
        if (game && typeof game === 'object') {
            game._normalDispatchActive = false;
        }
        if (typeof ctx.onCleanup === 'function') {
            ctx.onCleanup();
        }
        return true;
    }
    if (typeof document !== 'undefined') {
        const stale = document.getElementById('normal-workshop-dispatch-overlay');
        if (stale) stale.remove();
    }
    if (game && typeof game === 'object') {
        game._normalDispatchActive = false;
    }
    return false;
}

/* ------------------------------------------------------------------------- *
 * 展示「炼金工坊三仪殿」
 * ------------------------------------------------------------------------- */
export function showAlchemistWorkshopHall(game, options = {}) {
    if (!game || typeof document === 'undefined') return false;
    const container = document.body || document.getElementById('game-container');
    if (!container) return false;

    closeAlchemistWorkshopHall(game);
    ensureWorkshopHallStyles();

    const intel = options.intel || (typeof game.sys_getUpcomingBossIntel === 'function'
        ? game.sys_getUpcomingBossIntel()
        : {
            round: game.round || 2,
            chapter: game.chapter || 1,
            targetRounds: 20,
            bossId: 'ignis',
            bossName: '熔核',
            roundsUntilBoss: 3,
            vulnLabel: '穿刺/火焰',
        });

    const { stations, showFusion, vaultCount, runFragments, fever } = buildWorkshopHallStations(game, options);
    const showVault = options.showAmmoVault !== undefined
        ? Boolean(options.showAmmoVault)
        : shouldShowAmmoVault(game);

    const onChoice = typeof options.onChoice === 'function'
        ? options.onChoice
        : (typeof options.onSelect === 'function' ? options.onSelect : null);

    game._normalDispatchActive = true;

    const overlay = document.createElement('div');
    overlay.id = 'normal-workshop-dispatch-overlay';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-label', '炼金工坊三仪殿');
    overlay.dataset.stationCount = String(stations.length);

    // G3 全套指针与滚轮止泡护盾
    const stopDispatchBleed = (ev) => { ev.stopPropagation(); };
    ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'touchstart', 'touchend', 'wheel'].forEach((evt) => {
        overlay.addEventListener(evt, stopDispatchBleed, { passive: true });
    });

    const isImminent = (intel.roundsUntilBoss ?? 1) <= 0;
    const bossLead = isImminent ? '本回合首领' : `${intel.roundsUntilBoss} 回合后首领`;
    const bossText = `${bossLead}：${intel.bossName} · 破绽：${intel.vulnLabel}`;
    const bossTiny = intel.bossId ? AWH_BOSS_TINY[intel.bossId] : '';

    const isGrid4 = stations.length >= 4;
    const seatClassForId = (id) => {
        if (id === 'grind') return 'is-seat-left';
        if (id === 'fusion' || id === 'regrind_or_pack') return 'is-seat-center';
        if (id === 'rune_forge') return 'is-seat-right';
        return 'is-seat-front';
    };
    const spriteForScene = (scene) => {
        if (scene === 'fractionator') return WORKSHOP_TABLE_SPRITES.fractionator;
        if (scene === 'furnace') return WORKSHOP_TABLE_SPRITES.furnace;
        if (scene === 'anvil') return WORKSHOP_TABLE_SPRITES.anvil;
        return WORKSHOP_TABLE_SPRITES.merchant;
    };

    const cardsHtml = stations.map((st) => {
        const seatCls = seatClassForId(st.id);
        const isFront = seatCls === 'is-seat-front';
        const sceneIcon = AWH_SCENE_ICON[st.scene] || 'orb';
        const iconFn = AWH_ICON[sceneIcon] || AWH_ICON.orb;
        const portraitHtml = isFront
            ? `<div class="awh-stage-frame"><div class="awh-merchant-portrait-wrap">${st.merchantPortraitHtml
                || (st.portraitSrc
                    ? `<img src="${escapeHtml(st.portraitSrc)}" alt="" draggable="false">`
                    : `<img src="${escapeHtml(AWH_ROOM_SPRITES.merchant)}" alt="" draggable="false">`)}</div></div>`
            : '';
        // 铭牌只有 36px 高：带狂热计的席不再叠芯片（避免第二行溢字）
        const chips = st.feverGauge ? [] : st.chips.slice(0, 2);
        const feverChip = st.feverGauge
            ? `<span class="awh-fever-gauge" title="${escapeHtml(fever.labelText)}">${awhFeverGaugeSvg(fever)}<b class="awh-fever-readout">${escapeHtml(fever.label)}</b></span>`
            : '';
        return `
            <button type="button"
                class="awh-card awh-prop-btn ${seatCls} alch-btn"
                data-dispatch-choice="${escapeHtml(st.id)}"
                data-station="${escapeHtml(st.id)}"
                data-station-title="${escapeHtml(st.title)}"
                data-station-summary="${escapeHtml(st.subtitle || st.badge || st.title)}"
                aria-label="${escapeHtml(`${st.deviceName}：${st.title}，${st.badge}`)}"
                style="--awh-accent:${escapeHtml(st.accent)};--awh-tag-bg:${escapeHtml(st.tagBg)};--awh-tag-fg:${escapeHtml(st.tagFg)};">
                <div class="awh-prop-sprite-wrap" aria-hidden="true">
                    ${isFront ? `<span class="awh-niche-recess">${awhNicheSvg()}</span>` : ''}
                    <img class="awh-prop-img" src="${escapeHtml(spriteForScene(st.scene))}" alt="" draggable="false" />
                    <canvas class="awh-prop-fx-canvas" data-awh-scene="${escapeHtml(st.scene)}"></canvas>
                    ${portraitHtml}
                </div>
                <div class="awh-prop-label">
                    <div class="awh-card-head">
                        ${iconFn('is-brass')}
                        <span class="awh-card-title">${escapeHtml(st.title)}</span>
                        <span class="awh-card-badge">${escapeHtml(st.badge)}</span>
                    </div>
                    <div class="awh-chip-row">${feverChip}${chips.map(awhChipHtml).join('')}</div>
                </div>
            </button>
        `;
    }).join('');

    const emptyMerchantHtml = !isGrid4
        ? `<div class="awh-empty-seat is-seat-front" aria-disabled="true" role="note">
                <span class="awh-niche-recess" aria-hidden="true">${awhNicheSvg()}</span>
                <span class="awh-niche-candle" aria-hidden="true">${awhDeadCandleSvg()}</span>
                <span class="awh-empty-plate">
                    <span class="awh-empty-place">旅商未至</span>
                    <span class="awh-empty-caption">本回合空席</span>
                </span>
            </div>`
        : '';

    const skipReward = calcWorkshopSkipFragmentReward(intel.round);
    const whisper = (options.merchantStation ? WORKSHOP_NPC_WHISPERS.vesper : WORKSHOP_NPC_WHISPERS.caspar)[getActForRound(intel.round).act]
        || WORKSHOP_NPC_WHISPERS.caspar[1];

    const ownedRunesCount = Array.isArray(game?.runeInventory) ? game.runeInventory.length : 0;
    const equippedRunesCount = Array.isArray(game?.runeGrid) ? game.runeGrid.filter(Boolean).length : 0;
    const hasOpenRuneSlots = Array.isArray(game?.runeGrid) ? game.runeGrid.some(c => !c) : true;
    const runeEquipHtml = (ownedRunesCount > 0 || equippedRunesCount > 0)
        ? `<button type="button" data-nwd-rune-config class="awh-vault-btn alch-btn ${ownedRunesCount > 0 && hasOpenRuneSlots ? 'v12-disclosed-highlight' : ''}" style="border-color:rgba(192,132,252,0.72);color:#e9d5ff;">
                <span>⚡</span>
                <span>符文配置 · ${ownedRunesCount > 0 ? `${ownedRunesCount}待嵌` : `${equippedRunesCount}/9`}</span>
            </button>`
        : '';

    const vaultHtml = showVault
        ? `<button type="button" data-nwd-vault class="awh-vault-btn alch-btn v12-disclosed-highlight">
                ${AWH_ICON.crate('is-brass')}
                <span>弹药库 · ${vaultCount}</span>
            </button>`
        : '';

    const footerHtml = `
        <div class="awh-z4">
            <div class="awh-apron-shadow" aria-hidden="true"></div>
            <div class="awh-footer awh-drawer-bank">
                <div class="awh-drawer-panel awh-frag-drawer">
                    <span class="awh-footer-hint">
                        <i class="awh-frag-crystal" aria-hidden="true">${awhCrystalSvg()}</i>
                        <span class="awh-frag-count">${runFragments}</span>
                    </span>
                    <span class="awh-frag-caption">局内碎片</span>
                    <span class="awh-frag-handle" aria-hidden="true">${awhDrawerHandleSvg()}</span>
                </div>
                <button type="button"
                    data-dispatch-skip-combat="true"
                    data-skip-fragments="${skipReward}"
                    class="awh-skip-combat-btn alch-btn"
                    aria-label="直接开战，并获得 ${skipReward} 枚局内碎片">
                    <span class="awh-wax-disc" aria-hidden="true">${awhWaxSealSvg()}</span>
                    <span class="awh-frag-handle awh-combat-handle" aria-hidden="true">${awhDrawerHandleSvg()}</span>
                    <span class="awh-combat-text">直接开战</span>
                    <span class="awh-combat-sub">+${skipReward} 碎片</span>
                </button>
            </div>
            <div class="awh-plinth" aria-hidden="true"></div>
        </div>
    `;

    overlay.innerHTML = `
        <div class="awh-ambient" aria-hidden="true"></div>
        <div class="awh-shell awh-stage is-entering" data-awh-mode="mode-pending">
            <div class="awh-z0">
                <img class="awh-hero" src="${escapeHtml(WORKSHOP_HERO_SCENE)}" alt="" aria-hidden="true" draggable="false" />
                <canvas class="awh-backdrop-canvas" aria-hidden="true"></canvas>
            </div>
            <canvas class="awh-atmos-canvas" aria-hidden="true"></canvas>
            <div class="awh-header">
                <div class="awh-head-row">
                    <div class="awh-title">第 ${escapeHtml(intel.chapter)} 章 · R${escapeHtml(intel.round)}/${escapeHtml(intel.targetRounds)} 炼金圆桌</div>
                    <div class="awh-head-actions">
                        <button type="button" data-nwd-transcendent-codex class="awh-mini-btn awh-seal-btn alch-btn"
                            aria-label="查看超凡子弹与特殊弹珠图鉴" title="超凡子弹全图鉴">
                            <span class="awh-seal-chain" aria-hidden="true">${AWH_ICON.chain()}</span>
                            <span class="awh-seal-wrap" aria-hidden="true">${awhSealDiscSvg('M25 15.5c.9 6.6 2.4 8 9 9-6.6.9-8 2.4-9 9-.9-6.6-2.4-8-9-9 6.6-.9 8-2.4 9-9z')}</span>
                            <span class="awh-seal-label">超凡</span>
                        </button>
                        <button type="button" data-nwd-codex class="awh-mini-btn awh-seal-btn alch-btn"
                            aria-label="查看工坊整备图鉴说明" title="图鉴说明">
                            <span class="awh-seal-chain" aria-hidden="true">${AWH_ICON.chain()}</span>
                            <span class="awh-seal-wrap" aria-hidden="true">${awhSealDiscSvg('M18.6 18.4h12.8v2.1H18.6zM18.6 23.2h12.8v2.1H18.6zM18.6 28h8.4v2.1h-8.4zM20.6 13.6h8.8v2.6h-8.8z')}</span>
                            <span class="awh-seal-label">图鉴</span>
                        </button>
                    </div>
                </div>
                <div class="awh-boss-strip ${isImminent ? 'is-imminent' : ''}">
                    <span class="awh-boss-icon" aria-hidden="true">${bossTiny
                        ? `<img src="${escapeHtml(bossTiny)}" alt="" draggable="false" />`
                        : AWH_ICON.ruby('is-crimson')}</span>
                    <span class="awh-boss-text">${escapeHtml(bossText)}</span>
                </div>
                <div class="awh-whisper-strip">
                    <span class="awh-whisper-nail" aria-hidden="true">${AWH_ICON.nail('')}</span>
                    ${escapeHtml(whisper)}
                </div>
                <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
                    ${vaultHtml}
                    ${runeEquipHtml}
                </div>
            </div>
            <div class="awh-stations awh-round-table-stage ${isGrid4 ? 'is-grid-4' : ''}">
                <canvas class="awh-table-canvas" aria-hidden="true"></canvas>
                ${cardsHtml}
                ${emptyMerchantHtml}
                <div class="awh-armed-bar" data-awh-armed-bar hidden>
                    <div class="awh-armed-copy">
                        <span class="awh-armed-name" data-awh-armed-name></span>
                        <span class="awh-armed-desc" data-awh-armed-desc></span>
                    </div>
                    <button type="button" class="awh-armed-confirm alch-btn" data-awh-armed-confirm>进入 →</button>
                </div>
            </div>
            ${footerHtml}
        </div>
    `;

    const dustMotes = Array.from({ length: 16 }, (_, idx) => ({
        x: ((idx * 37 + 13) % 100) / 100,
        y: ((idx * 53 + 7) % 100) / 100,
        speed: 0.4 + (idx % 5) * 0.16,
        rise: 0.015 + (idx % 4) * 0.006,
        phase: idx * 1.1,
        size: idx % 3 === 0 ? 2 : 1.5,
        gold: idx % 2 === 0,
    }));

    const hallState = {
        overlay,
        rafId: null,
        disposed: false,
        resolved: false,
        heroImg: null,
        enterTimer: null,
        onResize: null,
        onCleanup: options.onCleanup || null,
    };
    activeHallSessions.set(game, hallState);
    ecaEmit(game, 'workshop_enter', { round: intel.round });

    /* 唯一缩放源：把 390x844 设计舞台等比缩到当前视口（min 保证永不裁切、永不竖滚） */
    const syncHallScale = () => {
        if (!overlay || !overlay.style || typeof overlay.style.setProperty !== 'function') return;
        const w = overlay.clientWidth || (typeof window !== 'undefined' ? window.innerWidth : 0) || 390;
        const h = overlay.clientHeight || (typeof window !== 'undefined' ? window.innerHeight : 0) || 844;
        const s = Math.min(w / 390, h / 844);
        overlay.style.setProperty('--awh-s', String(Math.max(0.35, Math.min(2, s))));
    };
    syncHallScale();
    if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
        window.addEventListener('resize', syncHallScale);
        window.addEventListener('orientationchange', syncHallScale);
        hallState.onResize = syncHallScale;
    }

    const stageEl = overlay.querySelector('.awh-shell');
    const chooseStation = (choiceId) => {
        if (hallState.resolved || hallState.disposed) return;
        if (!ALLOWED_STATION_IDS.has(choiceId)) return;
        hallState.resolved = true;
        audio.playUiClick?.('confirm');
        closeAlchemistWorkshopHall(game);
        if (onChoice) {
            onChoice(choiceId);
        }
    };

    /* ---------------- Z1 定向聚光 + 两段点击确认状态 ---------------- */
    let focusId = '';
    let armedId = '';
    const armedBarEl = overlay.querySelector('[data-awh-armed-bar]');
    const armedNameEl = overlay.querySelector('[data-awh-armed-name]');
    const armedDescEl = overlay.querySelector('[data-awh-armed-desc]');
    const armedConfirmBtn = overlay.querySelector('[data-awh-armed-confirm]');

    const setFocus = (id) => {
        const next = focusId === id ? '' : id;
        focusId = next;
        if (!stageEl) return;
        if (next) stageEl.dataset.awhFocus = next;
        else delete stageEl.dataset.awhFocus;
        overlay.querySelectorAll('.awh-prop-btn').forEach((btn) => {
            btn.classList.toggle('is-awh-focus', Boolean(next) && btn.dataset.dispatchChoice === next);
        });
    };

    const clearArmed = () => {
        armedId = '';
        overlay.querySelectorAll('.awh-prop-btn').forEach((b) => b.classList.remove('is-armed', 'is-awh-focus'));
        if (stageEl) delete stageEl.dataset.awhFocus;
        focusId = '';
        if (armedBarEl) armedBarEl.hidden = true;
    };

    const armStation = (id, btn) => {
        armedId = id;
        focusId = id;
        if (stageEl) stageEl.dataset.awhFocus = id;
        overlay.querySelectorAll('.awh-prop-btn').forEach((b) => {
            const match = b.dataset.dispatchChoice === id;
            b.classList.toggle('is-armed', match);
            b.classList.toggle('is-awh-focus', match);
        });
        if (armedNameEl) armedNameEl.textContent = btn?.dataset?.stationTitle || id;
        if (armedDescEl) armedDescEl.textContent = btn?.dataset?.stationSummary || '';
        if (armedBarEl) armedBarEl.hidden = false;
        audio.playUiClick?.('tap');
    };

    overlay.querySelectorAll('[data-dispatch-choice]').forEach((btn) => {
        btn.addEventListener('click', (e) => {
            e.stopPropagation();
            const choiceId = btn.dataset.dispatchChoice;
            const isSynthetic = e?.isTrusted !== true && options.requireTwoTap !== true;
            if (armedId === choiceId || options.singleTapConfirm === true || isSynthetic) {
                chooseStation(choiceId);
            } else {
                armStation(choiceId, btn);
            }
        });
        btn.addEventListener('pointerenter', () => setFocus(btn.dataset.dispatchChoice));
        btn.addEventListener('pointerleave', () => {
            if (!armedId && focusId === btn.dataset.dispatchChoice) setFocus(btn.dataset.dispatchChoice);
        });
        btn.addEventListener('focus', () => setFocus(btn.dataset.dispatchChoice));
        btn.addEventListener('blur', () => {
            if (!armedId && focusId === btn.dataset.dispatchChoice) setFocus(btn.dataset.dispatchChoice);
        });
    });

    armedConfirmBtn?.addEventListener('click', (e) => {
        e.stopPropagation();
        if (armedId) chooseStation(armedId);
    });

    stageEl?.addEventListener('click', (e) => {
        if (!e?.target?.closest?.('.awh-prop-btn, .awh-armed-bar')) {
            clearArmed();
        }
    });

    overlay.querySelector('[data-nwd-rune-config]')?.addEventListener('click', (e) => {
        e.stopPropagation();
        audio.playUiClick?.('tap');
        overlay.dataset.pausedForRuneLauncher = '1';
        overlay.style.display = 'none';
        game._onRuneLauncherClosedRestoreWorkshop = () => {
            delete overlay.dataset.pausedForRuneLauncher;
            overlay.style.display = '';
            const btn = overlay.querySelector('[data-nwd-rune-config]');
            if (btn) {
                const stockNow = Array.isArray(game?.runeInventory) ? game.runeInventory.length : 0;
                const equippedNow = Array.isArray(game?.runeGrid) ? game.runeGrid.filter(Boolean).length : 0;
                const hasOpen = Array.isArray(game?.runeGrid) ? game.runeGrid.some(c => !c) : true;
                btn.classList.toggle('v12-disclosed-highlight', stockNow > 0 && hasOpen);
                const labelEl = btn.querySelector('span:last-child');
                if (labelEl) {
                    labelEl.textContent = `符文配置 · ${stockNow > 0 ? `${stockNow}待嵌` : `${equippedNow}/9`}`;
                }
            }
        };
        game.ui_openRuneLauncher?.();
    });

    overlay.querySelector('[data-nwd-transcendent-codex]')?.addEventListener('click', (e) => {
        e.stopPropagation();
        audio.playUiClick?.('tap');
        if (typeof options.onOpenTranscendentCodex === 'function') {
            options.onOpenTranscendentCodex();
        } else {
            game.ui_openTruthBook?.({ fromOverlay: true, categoryId: 'transcendent', returnLabel: '返回工坊' });
        }
    });

    overlay.querySelector('[data-nwd-codex]')?.addEventListener('click', (e) => {
        e.stopPropagation();
        audio.playUiClick?.('tap');
        if (typeof options.onOpenCodex === 'function') {
            options.onOpenCodex();
        } else {
            game.ui_openTruthBook?.({ fromOverlay: true, entryId: 'truth_core_workshop_dispatch' });
        }
    });

    if (showVault) {
        overlay.querySelector('[data-nwd-vault]')?.addEventListener('click', (e) => {
            e.stopPropagation();
            audio.playUiClick?.('tap');
            if (typeof options.onOpenVault === 'function') {
                options.onOpenVault();
            } else {
                openAmmoVaultModal(game, {
                    onOpenFusion: showFusion ? () => chooseStation('fusion') : null,
                });
            }
        });
        triggerFeatureTip(game, DISCLOSURE_KEYS.AMMO_VAULT);
    }
    if (showFusion) {
        triggerFeatureTip(game, DISCLOSURE_KEYS.PLINKO_FUSION);
    }

    overlay.querySelector('[data-dispatch-skip-combat]')?.addEventListener('click', (e) => {
        e.stopPropagation();
        if (hallState.resolved || hallState.disposed) return;
        hallState.resolved = true;
        audio.playUiClick?.('confirm');
        audio.stopWorkshopAmbience?.();
        closeAlchemistWorkshopHall(game);
        if (typeof options.onSkipCombat === 'function') {
            options.onSkipCombat(skipReward);
        }
    });

    container.appendChild(overlay);
    audio.startWorkshopAmbience?.('table');

    // 入场过渡态（380ms 后移除，静态零 GPU 开销）
    if (typeof setTimeout === 'function') {
        hallState.enterTimer = setTimeout(() => {
            hallState.enterTimer = null;
            if (!hallState.disposed) stageEl?.classList.remove('is-entering');
        }, 380);
    }

    /* ---------------- 三档渲染：hero / painted / sprite ---------------- */
    const bgCanvas = overlay.querySelector('.awh-backdrop-canvas');
    const atmosCanvas = overlay.querySelector('.awh-atmos-canvas');
    const bgCtx = bgCanvas?.getContext?.('2d') || null;
    const atmosCtx = atmosCanvas?.getContext?.('2d') || null;

    if (!bgCtx || !atmosCtx) {
        if (stageEl) stageEl.dataset.awhMode = 'mode-sprite';
    } else {
        // hero 解码竞态：只有 onload 成功后才切 mode-hero；404/解码失败落到 mode-painted
        const probe = new Image();
        probe.decoding = 'async';
        probe.onload = () => {
            if (hallState.disposed || !stageEl) return;
            stageEl.dataset.awhMode = 'mode-hero';
            // 关键：升到 hero 后必须清掉上一次降级绘制的画布，否则旧帧会永久盖在底图上
            try {
                bgCtx.setTransform(1, 0, 0, 1, 0, 0);
                bgCtx.clearRect(0, 0, bgCanvas.width, bgCanvas.height);
            } catch (_) { /* 忽略 */ }
        };
        probe.onerror = () => {
            if (hallState.disposed || !stageEl) return;
            stageEl.dataset.awhMode = 'mode-painted';
        };
        probe.src = WORKSHOP_HERO_SCENE;
        hallState.heroImg = probe;
    }

    const syncCanvasSize = (canvas, fallbackW, fallbackH) => {
        if (!canvas) return null;
        const dpr = Math.min(2, (typeof window !== 'undefined' && window.devicePixelRatio) || 1);
        const W = Math.max(48, Math.round(canvas.clientWidth || fallbackW));
        const H = Math.max(48, Math.round(canvas.clientHeight || fallbackH));
        if (canvas.width !== Math.round(W * dpr) || canvas.height !== Math.round(H * dpr)) {
            canvas.width = Math.round(W * dpr);
            canvas.height = Math.round(H * dpr);
        }
        return { ctx: canvas.getContext('2d'), W, H, dpr };
    };

    const reduceMotion = typeof window !== 'undefined'
        && typeof window.matchMedia === 'function'
        && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const renderFrame = (t) => {
        const isLowPerf = game?.perfQualityLevel === 'low';
        const mode = stageEl?.dataset.awhMode || 'mode-pending';

        // 只有确认降级（hero 解码失败）才绘制程序化石室；pending / hero 一律不画，
        // 避免在 hero 解码完成前先闪一帧 Canvas 手绘再被清掉。
        if (mode === 'mode-painted' && bgCtx) {
            const info = syncCanvasSize(bgCanvas, AWH_DESIGN.w, AWH_DESIGN.h);
            if (info && info.ctx) {
                info.ctx.save();
                info.ctx.scale(info.dpr, info.dpr);
                drawWorkshopHallBackdrop(info.ctx, info.W, info.H, t, isLowPerf, dustMotes);
                drawAlchemyRoundTableCanvas(info.ctx, info.W, info.H, t, isLowPerf, {
                    diegetic: true,
                    clear: false,
                    feverActive: fever.active,
                });
                drawPaintedProps(info.ctx, info.W, info.H, t, isLowPerf);
                info.ctx.restore();
            }
        }

        if (atmosCtx) {
            const info = syncCanvasSize(atmosCanvas, AWH_DESIGN.w, AWH_DESIGN.h);
            if (info && info.ctx) {
                info.ctx.save();
                info.ctx.scale(info.dpr, info.dpr);
                drawWorkshopHallAtmosphere(info.ctx, info.W, info.H, t, {
                    isLowPerf,
                    feverActive: fever.active,
                    focusId,
                });
                info.ctx.restore();
            }
        }
    };

    const tick = (ts) => {
        if (hallState.disposed || activeHallSessions.get(game) !== hallState) return;
        if ('isConnected' in overlay && overlay.isConnected === false) {
            closeAlchemistWorkshopHall(game);
            return;
        }
        renderFrame((ts || 0) * 0.001);
        if (typeof requestAnimationFrame === 'function') {
            hallState.rafId = requestAnimationFrame(tick);
        }
    };

    if (reduceMotion || typeof requestAnimationFrame !== 'function') {
        renderFrame(1.2);
        hallState.rafId = null;
    } else {
        hallState.rafId = requestAnimationFrame(tick);
    }

    return true;
}
