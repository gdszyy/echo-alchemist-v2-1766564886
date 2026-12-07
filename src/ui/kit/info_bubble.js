/**
 * src/ui/kit/info_bubble.js — L1 暗黑炼金信息气泡组件（全站统一解释浮层）
 *
 * 规范：
 * - 暗黑炼金实底 #121723、2px 实线 #d4a644、0px 直角、z-index: 5150
 * - id="alch-info-bubble"、data-alch-info-bubble="true"
 * - 390×844 四象限智能避边定位（距视口边缘 ≥10px）
 * - G3 指针事件止泡；点击空白 / 再点同锚点 / Escape / 滚动自动关闭
 * - 渲染：标题 + 可选徽标 + 简洁条目列表（≥11px，高对比 #f0f3f5 / #cbd3dc）+ 可选「📖 查看图鉴」跳转钮
 *
 * @module ui/kit/info_bubble
 */

const BUBBLE_ID = 'alch-info-bubble';
const BUBBLE_Z_INDEX = 5150;
const VIEWPORT_MARGIN = 10;
const ANCHOR_GAP = 6;

let activeBubbleEl = null;
let activeAnchorEl = null;
let cleanupFns = [];

function escapeHtml(value) {
    return String(value ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

function stopPointerPropagation(el) {
    if (!el) return;
    const stop = (e) => {
        e.stopPropagation();
    };
    ['pointerdown', 'mousedown', 'touchstart', 'click'].forEach((evt) => {
        el.addEventListener(evt, stop);
    });
}

function positionBubble(bubbleEl, anchorEl) {
    const vw = (typeof window !== 'undefined' && window.innerWidth) ? window.innerWidth : 390;
    const vh = (typeof window !== 'undefined' && window.innerHeight) ? window.innerHeight : 844;
    const gc = (typeof document !== 'undefined' && typeof document.getElementById === 'function')
        ? document.getElementById('game-container')?.getBoundingClientRect?.()
        : null;
    const useGc = !!(gc && gc.width > 160 && gc.height > 200);
    const minLeftBound = (useGc ? Math.max(0, gc.left) : 0) + VIEWPORT_MARGIN;
    const maxRightBound = (useGc ? Math.min(vw, gc.right) : vw) - VIEWPORT_MARGIN;
    const minTopBound = (useGc ? Math.max(0, gc.top) : 0) + VIEWPORT_MARGIN;
    const maxBottomBound = (useGc ? Math.min(vh, gc.bottom) : vh) - VIEWPORT_MARGIN;

    const maxW = Math.max(180, maxRightBound - minLeftBound);
    bubbleEl.style.maxWidth = `${Math.min(320, maxW)}px`;

    const rect = bubbleEl.getBoundingClientRect();
    const w = rect.width || 240;
    const h = rect.height || 120;

    if (!anchorEl || typeof anchorEl.getBoundingClientRect !== 'function') {
        const left = Math.max(minLeftBound, Math.min(Math.round((minLeftBound + maxRightBound - w) / 2), maxRightBound - w));
        const top = Math.max(minTopBound, Math.min(Math.round((minTopBound + maxBottomBound - h) / 2), maxBottomBound - h));
        bubbleEl.style.left = `${left}px`;
        bubbleEl.style.top = `${top}px`;
        return;
    }

    const a = anchorEl.getBoundingClientRect();

    // 水平定位：优先左对齐锚点；右侧溢出则右对齐锚点；最终钳制在容器/视口内
    let left = a.left;
    if (left + w > maxRightBound) {
        left = a.right - w;
    }
    left = Math.max(minLeftBound, Math.min(left, maxRightBound - w));

    // 垂直定位：四象限避边，优先下方空间，不足时比较上下空间择优并钳制在容器/视口内
    const spaceBelow = maxBottomBound - a.bottom - ANCHOR_GAP;
    const spaceAbove = a.top - ANCHOR_GAP - minTopBound;
    let top;
    if (spaceBelow >= h || spaceBelow >= spaceAbove) {
        top = a.bottom + ANCHOR_GAP;
    } else {
        top = a.top - ANCHOR_GAP - h;
    }
    top = Math.max(minTopBound, Math.min(top, maxBottomBound - h));

    bubbleEl.style.left = `${Math.round(left)}px`;
    bubbleEl.style.top = `${Math.round(top)}px`;
}

/**
 * 关闭当前激活的 L1 信息气泡并清理所有监听
 */
export function closeInfoBubble() {
    while (cleanupFns.length > 0) {
        const fn = cleanupFns.pop();
        try {
            fn();
        } catch (_) {
            // ignore cleanup errors
        }
    }
    if (activeBubbleEl && activeBubbleEl.parentNode) {
        activeBubbleEl.parentNode.removeChild(activeBubbleEl);
    }
    const orphan = typeof document !== 'undefined' ? document.getElementById(BUBBLE_ID) : null;
    if (orphan && orphan.parentNode) {
        orphan.parentNode.removeChild(orphan);
    }
    activeBubbleEl = null;
    activeAnchorEl = null;
}

/**
 * 在指定锚点旁打开 L1 信息气泡；若再次点击同一锚点则自动关闭
 * @param {HTMLElement|null} anchorEl 触发气泡的锚点元素
 * @param {Object} opts
 * @param {string} [opts.title] 标题
 * @param {string|{label:string,color?:string,bg?:string,border?:string}} [opts.badge] 可选徽标
 * @param {Array<string|{label?:string,value:string,tone?:string}>} [opts.items] 简洁条目列表
 * @param {string} [opts.entryId] 真理之书条目 ID
 * @param {string} [opts.categoryId] 真理之书分类 ID
 * @param {boolean} [opts.showCodex] 是否显示「📖 查看图鉴」按钮
 * @param {Object} [opts.game] 游戏实例引用（默认取 window.game）
 * @returns {HTMLElement|null}
 */
export function openInfoBubble(anchorEl, opts = {}) {
    if (typeof document === 'undefined') return null;

    if (anchorEl && activeAnchorEl === anchorEl && activeBubbleEl && document.body.contains(activeBubbleEl)) {
        closeInfoBubble();
        return null;
    }

    closeInfoBubble();

    const bubble = document.createElement('div');
    bubble.id = BUBBLE_ID;
    bubble.setAttribute('data-alch-info-bubble', 'true');
    bubble.setAttribute('role', 'dialog');
    bubble.setAttribute('aria-label', String(opts.title || '详细信息'));

    bubble.style.cssText = [
        'position:fixed',
        `z-index:${BUBBLE_Z_INDEX}`,
        'background:#121723',
        'border:2px solid #d4a644',
        'border-radius:0px',
        'box-shadow:0 0 0 2px #07060c, 0 6px 0 #07060c',
        'padding:10px 12px',
        'color:#f0f3f5',
        "font-family:'Fusion Pixel 12px Proportional SC','Microsoft YaHei',monospace",
        'font-size:12px',
        'line-height:1.45',
        'min-width:200px',
        'max-width:320px',
        'box-sizing:border-box',
        'pointer-events:auto',
    ].join(';');

    let badgeHtml = '';
    if (opts.badge) {
        const b = typeof opts.badge === 'string' ? { label: opts.badge } : opts.badge;
        const bColor = b.color || '#f3dfaa';
        const bBg = b.bg || '#291f0d';
        const bBorder = b.border || '#a6823c';
        badgeHtml = `<span style="display:inline-block;padding:1px 6px;font-size:11px;line-height:1.3;color:${escapeHtml(bColor)};background:${escapeHtml(bBg)};border:1px solid ${escapeHtml(bBorder)};border-radius:0px;white-space:nowrap;">${escapeHtml(b.label)}</span>`;
    }

    const titleHtml = opts.title
        ? `<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:6px;padding-bottom:6px;border-bottom:1px solid #2b3342;">
            <div style="display:flex;align-items:center;gap:6px;min-width:0;flex-wrap:wrap;">
                <span style="font-size:13px;font-weight:700;color:#f0f3f5;letter-spacing:0.3px;">${escapeHtml(opts.title)}</span>
                ${badgeHtml}
            </div>
            <button type="button" data-alch-bubble-close="true" aria-label="关闭气泡" style="flex:0 0 auto;min-width:24px;min-height:24px;padding:0 5px;background:#1c222e;border:1px solid #3c4657;border-radius:0px;color:#cbd3dc;font-size:11px;line-height:1;cursor:pointer;">✕</button>
        </div>`
        : '';

    const rawItems = Array.isArray(opts.items) ? opts.items : [];
    const itemsHtml = rawItems.length > 0
        ? `<ul style="margin:0;padding:0;list-style:none;display:flex;flex-direction:column;gap:4px;">${rawItems.map((item) => {
            if (typeof item === 'string') {
                return `<li style="font-size:11px;line-height:1.45;color:#cbd3dc;word-break:break-word;">${escapeHtml(item)}</li>`;
            }
            const labelPart = item?.label
                ? `<span style="color:#f3dfaa;font-weight:700;margin-right:4px;">${escapeHtml(item.label)}:</span>`
                : '';
            const valColor = item?.tone === 'warn'
                ? '#fca5a5'
                : (item?.tone === 'gold' ? '#f3dfaa' : (item?.tone === 'main' ? '#f0f3f5' : '#cbd3dc'));
            return `<li style="font-size:11px;line-height:1.45;color:${valColor};word-break:break-word;">${labelPart}${escapeHtml(item?.value ?? '')}</li>`;
        }).join('')}</ul>`
        : '';

    const hasCodex = Boolean(opts.showCodex || opts.entryId || opts.categoryId);
    const codexBtnHtml = hasCodex
        ? `<div style="margin-top:8px;padding-top:6px;border-top:1px solid #2b3342;display:flex;justify-content:flex-end;">
            <button type="button" data-alch-bubble-codex="true" style="min-height:30px;padding:0 10px;background:#291f0d;border:1px solid #d4a644;border-radius:0px;color:#f3dfaa;font-size:11px;font-weight:700;cursor:pointer;display:inline-flex;align-items:center;gap:4px;">📖 查看图鉴</button>
        </div>`
        : '';

    bubble.innerHTML = `${titleHtml}${itemsHtml}${codexBtnHtml}`;
    stopPointerPropagation(bubble);

    const closeBtn = bubble.querySelector('[data-alch-bubble-close="true"]');
    if (closeBtn) {
        closeBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            closeInfoBubble();
        });
    }

    const codexBtn = bubble.querySelector('[data-alch-bubble-codex="true"]');
    if (codexBtn) {
        codexBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            const game = opts.game || (typeof window !== 'undefined' ? window.game : null);
            const payload = { fromOverlay: true };
            if (opts.entryId) payload.entryId = opts.entryId;
            if (opts.categoryId) payload.categoryId = opts.categoryId;
            closeInfoBubble();
            game?.ui_openTruthBook?.(payload);
        });
    }

    document.body.appendChild(bubble);
    activeBubbleEl = bubble;
    activeAnchorEl = anchorEl || null;

    positionBubble(bubble, anchorEl);

    const onDocPointerDown = (e) => {
        if (!activeBubbleEl) return;
        const target = e.target;
        if (activeBubbleEl.contains(target)) return;
        if (activeAnchorEl && activeAnchorEl.contains(target)) return;
        closeInfoBubble();
    };
    const onKeyDown = (e) => {
        if (e.key === 'Escape') {
            closeInfoBubble();
        }
    };
    const onScroll = (e) => {
        if (activeBubbleEl && e.target && activeBubbleEl.contains(e.target)) return;
        closeInfoBubble();
    };
    const onResize = () => {
        closeInfoBubble();
    };

    document.addEventListener('pointerdown', onDocPointerDown, true);
    document.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('scroll', onScroll, true);
    window.addEventListener('resize', onResize);

    cleanupFns.push(
        () => document.removeEventListener('pointerdown', onDocPointerDown, true),
        () => document.removeEventListener('keydown', onKeyDown, true),
        () => window.removeEventListener('scroll', onScroll, true),
        () => window.removeEventListener('resize', onResize),
    );

    return bubble;
}
