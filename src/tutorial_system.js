/**
 * tutorial_system.js - 新手教程子系统
 *
 * 职责：
 * - 检测玩家是否为首次游玩，触发新手引导流程
 * - 在首页和局内提供对应操作的步骤提示
 * - 教程完成后写入 saveData.tutorialCompleted，不再重复触发
 * - 提供随时可重放教程的入口（设置面板）
 *
 * 架构规范：
 * - 遵循组合模式（Composition via bind），在 core.js 中注入
 * - 严禁直接修改全局 Game 状态，通过 eventBus 通信
 * - 所有 DOM 操作集中在本模块，不污染业务层
 *
 * 步骤按钮行为说明：
 * - waitForEvent 为 null：显示「下一步」按钮，玩家手动点击前进
 * - waitForEvent 有值 + actionLabel 有值：显示具体操作提示按钮（如「点击开始游戏」），
 *   按钮本身不前进教程，而是调用对应的游戏操作；教程在事件触发后自动前进
 * - waitForEvent 有值 + actionLabel 为 null：隐藏按钮，纯等待事件自动前进
 * - 「上一步」按钮已移除，教程只支持单向前进
 *
 * @module tutorial_system
 */

import { eventBus, EVENT_TYPES } from './event_bus.js';
import { Z_INDEX } from './ui/kit/tokens.js';
import { STARTER_LOADOUTS } from './data/starter_loadouts.js';
import { applyMaterialEssenceToBullet, getOnboardingCuratedEssence } from './workshop_flow.js';
import { drawRelicChoices } from './ui/relic_choices.js';

// ==================== 教程步骤定义 ====================
/**
 * 每个步骤的结构：
 * {
 *   id: string,                    // 步骤唯一标识
 *   phase: string|null,            // 需要处于的游戏阶段（null 表示任意阶段）
 *   homeHint: boolean,             // 是否在首页开始按钮前随文流显示
 *   nextLabel: string|null,        // 首页手动查看后续提示的按钮文字
 *   targetId: string|null,         // 高亮目标元素的 DOM id（null 表示无高亮）
 *   highlightSelector: string|null,// 优先使用的 CSS 选择器（覆盖 targetId）
 *   title: string,                 // 步骤标题
 *   content: string|Function,      // 步骤说明文本，或按输入设备返回 HTML 的函数
 *   position: string,              // 提示卡片位置：'top' | 'bottom' | 'center'
 *   noOverlay: boolean,            // 是否禁用遮罩（研磨阶段等需要玩家直接操作）
 *   waitForEvent: string|null,     // 等待某个 EventBus 事件后才自动前进
 *   waitForEventFilter: Function|null, // 过滤事件数据
 *   autoAdvance: boolean,          // 事件触发后是否自动前进
 *   actionLabel: string|null,      // 操作按钮文字（替代「下一步」，提示玩家执行具体操作）
 *   actionFn: string|null,         // 操作按钮点击时调用的 game 方法名（字符串形式）
 * }
 */
const TUTORIAL_STEPS = [
    // ── 第 0 步：欢迎 ────────────────────────────────────────────────────────
    {
        id: 'welcome',
        phase: 'meta',
        homeHint: true,
        noOverlay: true,
        content: '<p>第一次炼成？先选一件遗物，再把三枚弹珠磨成弹药。</p>',
        nextLabel: '查看开局提示',
    },
    // ── 第 1 步：开始游戏按钮 ─────────────────────────────────────────────────────
    {
        id: 'start_run',
        phase: 'meta',
        homeHint: true,
        noOverlay: true,
        content: '<p>点「开始炼成」，为这一局选一件遗物。</p>',
    }, // ── 第 2 步：遗物选择 ─────────────────────────────────────────────────────
    // 遗物面板全屏显示，卡片固定在底部中央，避免遮挡遗物
    {
        id: 'relic_selection',
        phase: null, // 遗物是 overlay；首局底层 phase 仍为 meta。
        targetId: null,
        highlightSelector: null,
        title: '选择你的起始遗物',
        content: ({ coarsePointer }) => `
            <p>先看效果，选这局想用的能力。</p>
            <p class="mt-2">${coarsePointer
                ? '轻触卡片预览，再次轻触同一张选定。'
                : '移到卡片上看效果，单击选定。'}</p>
        `,
        position: 'bottom-fixed',   // 特殊值：固定在屏幕底部，不跟随高亮元素
        noOverlay: true,            // 不遮罩，让玩家能点击遗物
        waitForEvent: EVENT_TYPES.PHASE_CHANGED,
        // 首局 resolver 在遗物后消费 marble_pack，并直接切入 gathering；不存在普通 selection。
        waitForEventFilter: (data) => data && data.to === 'gathering',
        autoAdvance: true,
        actionLabel: null,
        actionFn: null,
    },
    // ── 第 3 步：研磨阶段说明 ─────────────────────────────────────────────────
    // 取消遮罩，让玩家能直接操作钉板
    {
        id: 'gathering_intro',
        phase: 'gathering',
        targetId: null,
        highlightSelector: null,
        title: '先选落点，再确认',
        content: `
            <p>想碰哪片钉子，就点盘面把青线移到它上方。</p>
            <p class="mt-1">选好后点<strong>「投下 3 枚」</strong>。</p>
        `,
        position: 'bottom-fixed',   // 固定在底部，不遮挡钉板
        noOverlay: true,            // 取消遮罩，让玩家能操作
        waitForEvent: EVENT_TYPES.PHASE_CHANGED,
        waitForEventFilter: (data) => data && data.to === 'combat',
        autoAdvance: true,
        actionLabel: null,          // 纯等待玩家投入弹珠
        actionFn: null,
    },
    // ── 第 4 步：战斗阶段 ─────────────────────────────────────────────────────
    // noOverlay: true  → 不遮挡界面，玩家可直接操作
    // position: 'bottom-fixed' → 固定在底部，不遮挡战斗区域
    // waitForEvent: UI_AMMO_FIRED → 等玩家真正发射一颗子弹后自动推进
    {
        id: 'combat_intro',
        phase: 'combat',
        targetId: null,
        highlightSelector: null,
        title: '瞄准并开火',
        content: `
            <p>1 主膛 + 2 候补机械供弹轨 + 7 段液晶连射数，<strong>按住战场拖动，松手开火。</strong></p>
        `,
        position: 'bottom-fixed',
        noOverlay: true,
        waitForEvent: EVENT_TYPES.UI_AMMO_FIRED,
        waitForEventFilter: null,
        autoAdvance: true,
        actionLabel: null,
        actionFn: null,
    },
];

// ==================== 教程子系统 ====================
function snapshotDemo(game) {
    let runState = null;
    try {
        runState = globalThis.localStorage?.getItem('echo_alchemist_run_state') ?? null;
    } catch {
        // Private browsing may disable storage. The demonstration never needs write access.
    }
    const account = game.saveData;
    return {
        saveData: account, tutorialCompleted: account?.tutorialCompleted,
        onboarding: account?.onboarding, currency: account?.currency, upgrades: account?.upgrades,
        runState, metaCurrency: game.metaCurrency, campaignMarchEngine: game.campaignMarchEngine,
        campaignWorldSession: game.campaignWorldSession, stepIndex: game._tutorialStepIndex,
    };
}

function finishDemo(game) {
    const snapshot = game._onboardingDemoSnapshot;
    if (!snapshot) return;
    game._onboardingDemoSnapshot = null;
    snapshot.unsubscribe?.();
    game.saveData = snapshot.saveData;
    for (const key of ['metaCurrency', 'campaignMarchEngine', 'campaignWorldSession']) {
        if (game[key] !== snapshot[key]) game[key] = snapshot[key];
    }
    game._tutorialStepIndex = snapshot.stepIndex;
    game._isOnboardingReplay = false;
    snapshot.disposeOverlay?.();
    // Never replay an old storage value over a concurrent checkpoint.
}

// A modal makes the actual home controls inert. No phase changes, real shots,
// inventory writes, gameplay RNG or campaign actions are needed for these five steps.
function showDemoStep(game, index) {
    const demo = game._onboardingDemoSnapshot;
    game._tutorialStepIndex = index;
    if (!demo?.dialog) return;
    const dialog = demo.dialog;
    const step = TUTORIAL_STEPS[index];
    dialog.dataset.step = step.id;
    dialog.replaceChildren();
    function add(tag, text) {
        const el = document.createElement(tag);
        el.textContent = text;
        dialog.append(el);
        return el;
    }
    function action(label, select) {
        const button = add('button', label);
        button.type = 'button';
        button.style.cssText = 'width:100%;min-height:44px;margin-top:8px;padding:8px;background:#24212a;color:#f6dda0;border:1px solid #9a7433;font:inherit';
        button.onclick = () => {
            if (game._onboardingDemoSnapshot !== demo || game._tutorialStepIndex !== index) return;
            select?.();
            game.tutorial_nextStep();
        };
        return button;
    }
    add('small', `演示练习 · ${index + 1} / ${TUTORIAL_STEPS.length}`);
    const title = add('h2', step.title || (index === 0 ? '炼成练习' : '挑一套顺手的弹匣'));
    title.id = 'tutorial-demo-title';
    title.style.cssText = 'color:#e5be67;font-size:18px;margin:12px 0';
    if (step.id === 'welcome') {
        add('p', '练习选弹、强化和开火。演示不消耗资源，也不影响续局。');
        action('开始练习');
    } else if (step.id === 'start_run') {
        for (const pack of STARTER_LOADOUTS) {
            action(pack.name + ' · ' + pack.focus, () => { demo.pack = pack; });
        }
    } else if (step.id === 'relic_selection') {
        const sample = { ammoQueue: demo.pack.bullets, round: 2 };
        const choices = drawRelicChoices(sample, { source: 'run_start', choiceLimit: 3 }, () => 0);
        add('p', '挑一件遗物。本次选择只在演示中生效。');
        for (const relic of choices) action(relic.name, () => { demo.relic = relic.name; });
    } else if (step.id === 'gathering_intro') {
        title.textContent = '把素材喂给一号弹';
        const bullet = demo.pack.bullets[0];
        const essence = getOnboardingCuratedEssence(bullet);
        const attr = Object.keys(essence)[0];
        const name = { bounce: '反弹', scatter: '散射', pyro: '火焰' }[attr] || '主属性';
        add('p', `${demo.pack.name} · ${demo.relic}。一号弹有 ${bullet[attr]} 层${name}，试试注入同系素材。`);
        action('注入一号弹', () => {
            const infused = applyMaterialEssenceToBullet(bullet, essence);
            demo.result = `一号弹的${name}已升至 ${infused[attr]} 层。`;
        });
    } else {
        add('p', demo.result + '按住下方靶场，左右拖动瞄准，松手开火。');
        const target = action('发射练习弹');
        target.style.touchAction = 'none';
        target.onpointerdown = event => target.setPointerCapture(event.pointerId);
        target.onpointermove = event => {
            if (!target.hasPointerCapture(event.pointerId)) return;
            const box = target.getBoundingClientRect();
            const x = Math.max(0, Math.min(100, (event.clientX - box.left) * 100 / box.width));
            target.style.background = `linear-gradient(90deg,#24212a ${x - 1}%,#e5be67 ${x}%,#24212a ${x + 1}%)`;
        };
    }
    const leave = add('button', '退出练习');
    leave.type = 'button';
    leave.style.cssText = 'display:block;margin:10px auto 0;min-height:44px;color:#cbd5e1;background:transparent;border:0;font:inherit';
    leave.onclick = () => {
        if (game._onboardingDemoSnapshot === demo) game.tutorial_skipAll();
    };
    dialog.querySelector('button').focus();
}

export const tutorial_system = {

    // ── 内部状态 ──────────────────────────────────────────────────────────────
    _tutorialActive: false,
    _tutorialStepIndex: 0,
    _tutorialUnsubscribers: [],
    _tutorialOverlayEl: null,
    _tutorialCardEl: null,
    _tutorialHighlightEl: null,
    _tutorialStartCancel: null,
    _tutorialPendingStartUnsubscribe: null,
    _tutorialStartEpoch: 0,
    _tutorialStepEpoch: 0,

    // ==================== 公开 API ====================

    /**
     * @method tutorial_checkAndStart
     * @description 检查是否需要触发新手教程（首次游玩时自动调用）。
     */
    tutorial_checkAndStart() {
        // Standard accounts (including migrated veterans) use onboardingRun, never the legacy scheduler.
        if (!this.saveData?.onboarding && this.saveData?.tutorialCompleted === false && !this._isOnboardingReplay) {
            this._tutorial_scheduleStart();
        }
    },

    tutorial_resumeRun(resumePoint) {
        if (this._isOnboardingReplay) return this.tutorial_end();
        if (this._tutorialActive) this.tutorial_end();
        if (!this._isTutorialRun || this.round !== 1 || this.saveData?.tutorialCompleted === true) return;
        const stepId = { round_start: 'relic_selection', gathering_idle: 'gathering_intro', combat_idle: 'combat_intro' }[resumePoint];
        if (!stepId) return;
        this._tutorialActive = true;
        this._tutorial_createDOM();
        this._tutorial_showStep(TUTORIAL_STEPS.findIndex(step => step.id === stepId));
    },

    /**
     * @method tutorial_start
     * @description 启动新手教程（从第 0 步开始）。
     * 仅供游戏初始化时自动触发（tutorial_checkAndStart）调用。
     * 主页「重新开始教程」按钮请调用 tutorial_restartFromHome()。
     */
    tutorial_start() {
        this._tutorial_cancelPendingStart();
        if (this._isOnboardingReplay) {
            if (this.phase !== 'meta') return this.tutorial_end();
            if (this._tutorialActive) return;
            this._onboardingDemoSnapshot.unsubscribe = eventBus.on(EVENT_TYPES.PHASE_CHANGED, () => this.tutorial_end());
            this._tutorialActive = true;
            return showDemoStep(this, 0);
        }
        if (this.saveData?.tutorialCompleted === true || this.phase !== 'meta') return;
        if (this._tutorialActive) this.tutorial_end();
        this._tutorialActive = true;
        this._tutorialStepIndex = 0;
        // [爽游模式] 标记当前局为新手教程专属爽游局
        this._isTutorialRun = true;
        this._tutorial_createDOM();
        this._tutorial_showStep(0);
    },

    /** 首页设置专用。原账号只保留引用，演示期间所有临时数据均可丢弃。 */
    tutorial_restartFromHome() {
        if (this.phase !== 'meta') return false;
        this.tutorial_end();
        const demo = snapshotDemo(this);
        const account = structuredClone(this.saveData);
        this._onboardingDemoSnapshot = demo;
        this._isOnboardingReplay = true;
        this.saveData = account;
        try {
            if (globalThis.document?.body?.append) {
                const previousFocus = document.activeElement;
                const background = Array.from(document.body.children).filter(el => !el.inert);
                const overlay = document.createElement('div');
                overlay.style.cssText = 'position:fixed;inset:0;z-index:2147483647;display:grid;place-items:center;background:rgba(4,6,12,.78);pointer-events:auto;overscroll-behavior:contain';
                const dialog = document.createElement('div');
                demo.dialog = dialog;
                dialog.tabIndex = -1;
                dialog.setAttribute('role', 'dialog');
                dialog.setAttribute('aria-modal', 'true');
                dialog.setAttribute('aria-labelledby', 'tutorial-demo-title');
                dialog.style.cssText = 'box-sizing:border-box;width:min(340px,92vw);max-height:88dvh;overflow:auto;overscroll-behavior:contain;padding:20px;background:#141923;border:2px solid #9a7433;color:#e2e8f0;line-height:1.5';
                overlay.append(dialog);
                const onKeyDown = event => {
                    if (event.key === 'Escape') {
                        event.preventDefault();
                        event.stopImmediatePropagation();
                        this.tutorial_end();
                    } else if (event.key === 'Tab') {
                        const buttons = dialog.querySelectorAll('button:enabled');
                        const first = buttons[0] || dialog;
                        const last = buttons[buttons.length - 1] || dialog;
                        if (document.activeElement === (event.shiftKey ? first : last)) {
                            event.preventDefault();
                            (event.shiftKey ? last : first).focus();
                        }
                    }
                };
                demo.disposeOverlay = () => {
                    window.removeEventListener('keydown', onKeyDown, true);
                    overlay.remove();
                    for (const el of background) el.inert = false;
                    previousFocus?.focus?.({ preventScroll: true });
                };
                document.body.append(overlay);
                window.addEventListener('keydown', onKeyDown, true);
                dialog.focus({ preventScroll: true });
                for (const el of background) el.inert = true;
            }
            this._tutorial_scheduleStart();
            return true;
        } catch (error) {
            this.tutorial_end();
            throw error;
        }
    },

    /**
     * @method tutorial_end
     * @description 结束教程。
     */
    tutorial_end() {
        this._tutorialActive = false;
        this._tutorial_cancelPendingStart();
        this._tutorial_cleanupListeners();
        if (typeof document !== 'undefined') this._tutorial_removeDOM();
        finishDemo(this);
        // [爽游模式] 注意：_isTutorialRun 不在此处清除，而是在 sys_resetGame 中清除
        // 这样可以确保整个 5 回合内爽游配置持续生效，不因教程卡片关闭而失效
    },

    /**
     * @method tutorial_complete
     * @description 教程完成/跳过的唯一持久化入口；重复调用不会重复写存档。
     */
    tutorial_complete() {
        if (this._isOnboardingReplay) return this.tutorial_end();
        const shouldPersist = this.saveData?.tutorialCompleted !== true && (this._tutorialActive || !!this._tutorialStartCancel);
        this.tutorial_end();
        if (shouldPersist) {
            this.saveData.tutorialCompleted = true;
            this.sys_saveData();
        }
    },

    /**
     * @method tutorial_nextStep
     * @description 前进到下一个教程步骤。
     */
    tutorial_nextStep() {
        if (!this._tutorialActive) return;
        const nextIndex = this._tutorialStepIndex + 1;
        if (nextIndex >= TUTORIAL_STEPS.length) {
            this.tutorial_complete();
            return;
        }
        if (this._isOnboardingReplay) return showDemoStep(this, nextIndex);
        this._tutorial_showStep(nextIndex);
    },

    /**
     * @method tutorial_skipAll
     * @description 跳过全部教程。
     */
    tutorial_skipAll() {
        this.tutorial_complete();
    },

    // ==================== 内部方法 ====================

    /**
     * @method _tutorial_scheduleStart
     * @description 在下一次绘制启动教程，并持有可取消句柄与 phase 失效监听。
     * @private
     */
    _tutorial_scheduleStart() {
        this._tutorial_cancelPendingStart();
        if ((!this._isOnboardingReplay && this.saveData?.tutorialCompleted === true)
            || this._tutorialActive || this.phase !== 'meta') return;

        const startEpoch = this._tutorialStartEpoch;
        this._tutorialPendingStartUnsubscribe = eventBus.on(EVENT_TYPES.PHASE_CHANGED, data => {
            if (this._isOnboardingReplay) this.tutorial_end();
            else if (!data || data.to !== 'meta') this._tutorial_cancelPendingStart();
        });

        const runStart = () => {
            if (startEpoch !== this._tutorialStartEpoch) return;
            this._tutorialStartCancel = null;
            const unsubscribe = this._tutorialPendingStartUnsubscribe;
            this._tutorialPendingStartUnsubscribe = null;
            if (unsubscribe) unsubscribe();
            if (this.phase !== 'meta' && this._isOnboardingReplay) return this.tutorial_end();
            if ((!this._isOnboardingReplay && this.saveData?.tutorialCompleted === true)
                || this._tutorialActive || this.phase !== 'meta') return;
            this.tutorial_start();
        };

        if (typeof requestAnimationFrame === 'function') {
            const frameId = requestAnimationFrame(runStart);
            this._tutorialStartCancel = () => cancelAnimationFrame(frameId);
        } else {
            const timerId = setTimeout(runStart, 0);
            this._tutorialStartCancel = () => clearTimeout(timerId);
        }
    },

    /**
     * @method _tutorial_cancelPendingStart
     * @description 取消尚未运行的教程启动调度及其 phase 监听。
     * @private
     */
    _tutorial_cancelPendingStart() {
        this._tutorialStartEpoch = (this._tutorialStartEpoch || 0) + 1;
        const cancel = this._tutorialStartCancel;
        this._tutorialStartCancel = null;
        if (cancel) cancel();

        const unsubscribe = this._tutorialPendingStartUnsubscribe;
        this._tutorialPendingStartUnsubscribe = null;
        if (unsubscribe) unsubscribe();
    },

    /**
     * @method _tutorial_createDOM
     * @description 创建教程所需的 DOM 元素。
     * @private
     */
    _tutorial_createDOM() {
        // [BUGFIX] 如果 DOM 已存在，先尝试重新绑定引用并确保可见，防止引用丢失或隐藏状态导致后续逻辑失效
        const existingOverlay = document.getElementById('tutorial-overlay');
        if (existingOverlay) {
            this._tutorialOverlayEl = existingOverlay;
            this._tutorialHighlightEl = document.getElementById('tutorial-highlight');
            this._tutorialCardEl = document.getElementById('tutorial-card');
            
            // 确保元素可见
            if (this._tutorialOverlayEl) this._tutorialOverlayEl.style.display = 'block';
            if (this._tutorialHighlightEl) this._tutorialHighlightEl.style.display = 'block';
            if (this._tutorialCardEl) this._tutorialCardEl.style.display = 'block';
            return;
        }

        // 1. 遮罩层
        const overlay = document.createElement('div');
        overlay.id = 'tutorial-overlay';
        overlay.style.cssText = `
            display: none; position: fixed; inset: 0; z-index: 9000;
            pointer-events: none;
            background: rgba(2, 6, 23, 0.75);
            transition: opacity 0.3s ease;
        `;
        document.body.appendChild(overlay);
        this._tutorialOverlayEl = overlay;

        // 2. 高亮框
        const highlight = document.createElement('div');
        highlight.id = 'tutorial-highlight';
        highlight.style.cssText = `
            position: fixed; z-index: ${Z_INDEX.TUTORIAL - 1};
            border: 2px solid rgba(245, 158, 11, 0.9);
            border-radius: 0;
            box-shadow: 0 0 0 4000px rgba(2, 6, 23, 0.75), 0 0 20px rgba(245, 158, 11, 0.5);
            pointer-events: none;
            transition: all 0.4s cubic-bezier(0.34, 1.56, 0.64, 1);
            display: none;
        `;
        document.body.appendChild(highlight);
        this._tutorialHighlightEl = highlight;

        // 3. 教程卡片
        const card = document.createElement('div');
        card.id = 'tutorial-card';
        card.style.cssText = `
            position: fixed; z-index: ${Z_INDEX.TUTORIAL};
            width: min(340px, 90vw);
            background: linear-gradient(135deg, #0f172a 0%, #1e293b 100%);
            border: 1px solid rgba(245, 158, 11, 0.4);
            border-radius: 0;
            padding: 20px;
            box-shadow: 0 0 40px rgba(245, 158, 11, 0.15), 0 20px 60px rgba(0,0,0,0.5);
            font-family: 'Noto Serif TC', serif;
            color: #e2e8f0;
            pointer-events: auto;
            transition: all 0.35s cubic-bezier(0.34, 1.56, 0.64, 1);
        `;
        ['pointerdown', 'mousedown', 'touchstart', 'click'].forEach(evt => {
            card.addEventListener(evt, e => e.stopPropagation());
        });
        card.innerHTML = `
            <div id="tutorial-card-inner">
                <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:12px;">
                    <div id="tutorial-step-indicator" style="
                        font-size: 10px; font-family: 'Cinzel', serif;
                        color: rgba(245,158,11,0.7); letter-spacing: 0.15em; text-transform: uppercase;
                    ">步骤 1 / ${TUTORIAL_STEPS.length}</div>
                    <button id="tutorial-skip-btn" onclick="game.tutorial_skipAll()" style="
                        font-size: 11px; color: rgba(148,163,184,0.7);
                        background: none; border: none; cursor: pointer; padding: 2px 6px;
                        border-radius: 4px; transition: color 0.2s;
                    " onmouseover="this.style.color='#e2e8f0'" onmouseout="this.style.color='rgba(148,163,184,0.7)'">
                        跳过教程 ✕
                    </button>
                </div>
                <div style="
                    height: 3px; background: rgba(255,255,255,0.1); border-radius: 2px;
                    margin-bottom: 16px; overflow: hidden;
                ">
                    <div id="tutorial-progress-bar" style="
                        height: 100%; background: linear-gradient(90deg, #f59e0b, #fbbf24);
                        border-radius: 2px; transition: width 0.4s ease;
                        width: ${(1 / TUTORIAL_STEPS.length) * 100}%;
                    "></div>
                </div>
                <h3 id="tutorial-title" style="
                    font-family: 'Cinzel', serif; font-size: 16px; font-weight: 700;
                    color: #fbbf24; margin-bottom: 10px; line-height: 1.4;
                "></h3>
                <div id="tutorial-content" style="
                    font-size: 13px; line-height: 1.7; color: #cbd5e1;
                "></div>
                <div style="display:flex; justify-content:flex-end; margin-top:18px; gap:8px;">
                    <button id="tutorial-next-btn" style="
                        padding: 8px 20px; border-radius: 8px; font-size: 13px; font-weight: 700;
                        background: linear-gradient(135deg, #d97706, #f59e0b);
                        border: none; color: #0f172a; cursor: pointer;
                        transition: all 0.2s; box-shadow: 0 4px 12px rgba(245,158,11,0.3);
                        font-family: 'Noto Serif TC', serif;
                    " onmouseover="this.style.transform='scale(1.05)'"
                       onmouseout="this.style.transform='scale(1)'">
                        下一步 →
                    </button>
                </div>
            </div>
        `;
        document.body.appendChild(card);
        this._tutorialCardEl = card;
    },

    /**
     * @method _tutorial_removeDOM
     * @private
     */
    _tutorial_removeDOM() {
        ['tutorial-overlay', 'tutorial-highlight', 'tutorial-card'].forEach(id => {
            const el = document.getElementById(id);
            if (el) el.remove();
        });
        this._tutorialOverlayEl = null;
        this._tutorialHighlightEl = null;
        this._tutorialCardEl = null;
    },

    /**
     * @method _tutorial_showStep
     * @param {number} index
     * @private
     */
    _tutorial_showStep(index) {
        const step = TUTORIAL_STEPS[index];
        if (!step) return;

        this._tutorial_cleanupListeners();
        this._tutorialStepIndex = index;
        const card = this._tutorialCardEl;
        if (card) {
            // 离开首页教程步骤后，原卡片回到局内浮层容器。
            if (!step.homeHint && card.classList.contains('is-home-hint')) {
                document.body.append(card);
            }
            card.classList.toggle('is-home-hint', Boolean(step.homeHint));
            card.style.display = 'block';
        }
        const isGatheringStep = step.id === 'gathering_intro';
        card?.classList.toggle('is-gathering-compact', isGatheringStep || step.id === 'combat_intro');
        card?.classList.toggle('is-combat-hint', step.id === 'combat_intro');
        this._tutorial_updateCard(step, index);
        this._tutorial_updateHighlight(step);
        if (step.homeHint) {
            this._tutorial_bindHomeHint();
            return;
        }
        this._tutorial_positionCard(step);

        if (isGatheringStep) this._tutorial_bindGatheringFeedback();
        if (step.id === 'combat_intro') {
            const stage = document.getElementById('game-container');
            if (stage && typeof ResizeObserver === 'function') {
                const observer = new ResizeObserver(() => this._tutorial_positionCard(step));
                observer.observe(stage);
                observer.observe(this._tutorialCardEl);
                this._tutorialUnsubscribers.push(() => observer.disconnect());
            }
        }

        if (step.waitForEvent) {
            this._tutorial_registerWaitEvent(step);
        }
    },

    /**
     * @method _tutorial_bindHomeHint
     * @description 卡片随首页容器显隐，开局遗物事件可从两个首页步骤直达遗物教学。
     * @private
     */
    _tutorial_bindHomeHint() {
        const card = this._tutorialCardEl;
        const startButton = document.querySelector('#phase-meta .meta-content > button[onclick="game.meta_startRun()"]');
        if (card && startButton && card.nextElementSibling !== startButton) {
            startButton.before(card);
        }
        if (card && !startButton) card.style.display = 'none';

        this._tutorialUnsubscribers.push(eventBus.on('tutorial:relic_shown', () => {
            if (this.phase !== 'meta' || this._lastRelicSelectionOptions?.source !== 'run_start') return;
            this._tutorial_showStep(TUTORIAL_STEPS.findIndex(step => step.id === 'relic_selection'));
        }));
    },

    /**
     * @method _tutorial_bindGatheringFeedback
     * @description 研磨教程只保留一块小提示；投下后换成观察碰钉，结算时让位给结果区。
     * @private
     */
    _tutorial_bindGatheringFeedback() {
        const update = status => {
            const card = this._tutorialCardEl;
            if (!card) return;
            if (status === 'settled') {
                card.style.display = 'none';
                return;
            }
            card.style.display = 'block';
            const title = document.getElementById('tutorial-title');
            const content = document.getElementById('tutorial-content');
            if (title) title.textContent = '观察碰钉';
            if (content) {
                content.innerHTML = '<p>弹珠碰到<strong>元素钉</strong>会加属性；<strong>连射进度</strong>攒满才多打 1 发。</p>';
            }
        };
        this._tutorialUnsubscribers.push(
            eventBus.on('workshop:launched', () => update('launched')),
            eventBus.on('workshop:settled', () => update('settled')),
        );
        if (this.workshopState?.status === 'settled') update('settled');
    },

    /**
     * @method _tutorial_updateCard
     * @description 更新卡片内容和按钮状态。
     *
     * 按钮逻辑：
     * - actionLabel 有值（需要玩家操作游戏）：
     *     显示具体操作提示按钮（如「点击开始游戏」），点击时调用 actionFn 对应的游戏方法，
     *     按钮本身不推进教程，教程由 waitForEvent 事件自动推进
     * - waitForEvent 有值但 actionLabel 为 null：
     *     隐藏按钮区域，显示等待提示文字
     * - 普通步骤：「下一步」按钮
     * - 「上一步」按钮已移除，教程只支持单向前进
     * @private
     */
    _tutorial_updateCard(step, index) {
        const card = this._tutorialCardEl;
        if (!card) return;

        const total = TUTORIAL_STEPS.length;
        const progress = ((index + 1) / total) * 100;

        const indicator = document.getElementById('tutorial-step-indicator');
        if (indicator) indicator.textContent = `第 ${index + 1} / ${total} 步`;

        const progressBar = document.getElementById('tutorial-progress-bar');
        if (progressBar) progressBar.style.width = `${progress}%`;

        const titleEl = document.getElementById('tutorial-title');
        if (titleEl) titleEl.textContent = step.title || '';

        const contentEl = document.getElementById('tutorial-content');
        if (contentEl) contentEl.innerHTML = this._tutorial_resolveContent(step);

        const nextBtn = document.getElementById('tutorial-next-btn');
        if (!nextBtn) return;

        const skipBtn = document.getElementById('tutorial-skip-btn');
        const buttonRow = step.homeHint ? nextBtn.parentElement : indicator?.parentElement;
        if (skipBtn && buttonRow) {
            if (skipBtn.parentElement !== buttonRow) buttonRow.append(skipBtn);
            skipBtn.textContent = step.homeHint ? '跳过教程' : '跳过教程 ✕';
        }
        if (step.homeHint) {
            nextBtn.style.display = step.nextLabel ? 'inline-block' : 'none';
            nextBtn.textContent = step.nextLabel || '';
            nextBtn.onclick = step.nextLabel ? () => {
                if (this.phase !== 'meta') return;
                const startButton = card.nextElementSibling;
                this.tutorial_nextStep();
                startButton?.focus({ preventScroll: true });
            } : null;
            return;
        }

        // 重置按钮样式
        nextBtn.style.color = '#0f172a';
        nextBtn.style.cursor = 'pointer';
        nextBtn.style.opacity = '1';
        nextBtn.onmouseover = () => { nextBtn.style.transform = 'scale(1.05)'; };
        nextBtn.onmouseout = () => { nextBtn.style.transform = 'scale(1)'; };

        if (step.actionLabel) {
            // 需要玩家操作游戏：显示操作提示按钮
            // 按钮点击时调用对应游戏方法（如 meta_startRun），但不推进教程
            // 教程由 waitForEvent 事件自动推进
            nextBtn.textContent = step.actionLabel;
            nextBtn.style.background = 'linear-gradient(135deg, #1d4ed8, #3b82f6)';
            nextBtn.style.color = '#fff';
            nextBtn.style.display = 'inline-block';
            nextBtn.onclick = () => {
                if (step.actionFn && typeof this[step.actionFn] === 'function') {
                    this[step.actionFn]();
                }
                // 按钮点击后变为等待状态
                nextBtn.textContent = '等待操作...';
                nextBtn.style.background = 'rgba(255,255,255,0.08)';
                nextBtn.style.color = '#94a3b8';
                nextBtn.style.cursor = 'default';
                nextBtn.onmouseover = null;
                nextBtn.onmouseout = null;
                nextBtn.onclick = null;
            };

        } else if (step.waitForEvent && !step.actionLabel) {
            // 纯等待事件，无操作按钮：隐藏按钮，显示等待提示
            nextBtn.style.display = 'none';
            nextBtn.onclick = null;

            // 在内容区下方追加等待提示（若尚未存在）
            const waitHint = document.getElementById('tutorial-wait-hint');
            if (!waitHint && contentEl) {
                const hint = document.createElement('p');
                hint.id = 'tutorial-wait-hint';
                hint.style.cssText = 'margin-top: 12px; font-size: 11px; color: rgba(148,163,184,0.6); text-align: center;';
                hint.textContent = '请按游戏提示操作，教程将自动继续…';
                contentEl.parentNode.insertBefore(hint, nextBtn.parentNode);
            }

        } else {
            // 普通步骤：下一步按钮
            nextBtn.textContent = '下一步 →';
            nextBtn.style.background = 'linear-gradient(135deg, #d97706, #f59e0b)';
            nextBtn.style.display = 'inline-block';
            nextBtn.onclick = () => this.tutorial_nextStep();
        }

        // 清理等待提示（非等待步骤时移除）
        if (!step.waitForEvent || step.actionLabel) {
            const waitHint = document.getElementById('tutorial-wait-hint');
            if (waitHint) waitHint.remove();
        }
    },

    /**
     * @method _tutorial_resolveContent
     * @description 根据当前输入设备解析步骤文案。
     * @private
     */
    _tutorial_resolveContent(step) {
        if (!step) return '';
        const coarsePointer = typeof window !== 'undefined'
            && typeof window.matchMedia === 'function'
            && window.matchMedia('(pointer: coarse)').matches;
        const content = typeof step.content === 'function'
            ? step.content({ coarsePointer })
            : step.content;
        return typeof content === 'string' ? content : '';
    },

    /**
     * @method _tutorial_updateHighlight
     * @description 更新高亮框和遮罩状态。
     * noOverlay 为 true 时完全禁用遮罩，让玩家能直接操作游戏。
     * @private
     */
    _tutorial_updateHighlight(step) {
        const highlight = this._tutorialHighlightEl;
        const overlay = this._tutorialOverlayEl;
        if (overlay) overlay.style.display = step.noOverlay ? 'none' : 'block';
        if (!highlight) return;

        // noOverlay 步骤：完全隐藏遮罩和高亮框
        if (step.noOverlay) {
            highlight.style.display = 'none';
            if (overlay) {
                overlay.style.background = 'transparent';
                overlay.style.pointerEvents = 'none';
            }
            return;
        }

        const selector = step.highlightSelector || (step.targetId ? `#${step.targetId}` : null);
        const targetEl = selector ? document.querySelector(selector) : null;

        if (!targetEl) {
            highlight.style.display = 'none';
            if (overlay) {
                overlay.style.background = 'rgba(2, 6, 23, 0.75)';
                overlay.style.pointerEvents = 'none';
            }
            return;
        }

        const rect = targetEl.getBoundingClientRect();
        const padding = 8;
        highlight.style.display = 'block';
        highlight.style.left = `${rect.left - padding}px`;
        highlight.style.top = `${rect.top - padding}px`;
        highlight.style.width = `${rect.width + padding * 2}px`;
        highlight.style.height = `${rect.height + padding * 2}px`;

        // 高亮框自带 box-shadow 遮罩效果，overlay 设为透明
        if (overlay) {
            overlay.style.background = 'transparent';
            overlay.style.pointerEvents = 'none';
        }
    },

    /**
     * @method _tutorial_positionCard
     * @description 定位教程卡片。
     * 支持 position: 'bottom-fixed'，将卡片固定在屏幕底部中央，
     * 适用于遗物选择、研磨阶段等需要玩家操作整个屏幕的步骤。
     * @private
     */
    _tutorial_positionCard(step) {
        const card = this._tutorialCardEl;
        if (!card) return;

        const vw = window.innerWidth;
        const vh = window.innerHeight;
        const isGathering = step.id === 'gathering_intro';
        const stageRect = document.getElementById('game-container')?.getBoundingClientRect();
        const cardWidth = isGathering
            ? Math.min(228, Math.max(180, (stageRect?.width || vw) - 20))
            : Math.min(340, vw * 0.9);

        // 重置
        card.style.width = isGathering ? `${cardWidth}px` : 'min(340px, 90vw)';
        card.style.padding = isGathering ? '9px 10px' : '20px';
        card.style.left = '';
        card.style.right = '';
        card.style.top = '';
        card.style.bottom = '';
        card.style.transform = '';

        if (step.id === 'combat_intro') {
            // Keep the barrel, nine base sockets and feeding rail available during the first shot.
            const leftGutter = stageRect?.left || 0;
            const hasSideRoom = leftGutter >= 240;
            const width = hasSideRoom ? 216 : Math.min(vw - 16, (stageRect?.width || vw) - 16);
            card.style.width = `${width}px`;
            card.style.padding = '5px 8px';
            card.style.left = `${hasSideRoom ? leftGutter - width - 12 : leftGutter + 8}px`;
            const top = stageRect?.top || 0;
            const hintHeight = card.getBoundingClientRect().height;
            if (hasSideRoom || !stageRect) {
                card.style.top = `${top + 44}px`;
            } else if (top >= hintHeight) {
                card.style.top = `${Math.max(0, top - hintHeight - 4)}px`;
            } else if (vh - stageRect.bottom >= hintHeight) {
                card.style.top = `${Math.min(vh - hintHeight, stageRect.bottom + 4)}px`;
            } else {
                // Full-height phones have no letterbox. Find an open lane between the first
                // wave and the turret without moving the board or intercepting enemy taps.
                const scale = stageRect.height / Math.max(1, this.height);
                const bounds = (this.enemies || []).filter(enemy => !enemy.dead && enemy.pos)
                    .map(enemy => ({
                        top: top + (enemy.pos.y - enemy.height / 2) * scale - 8,
                        bottom: top + (enemy.pos.y + enemy.height / 2) * scale + 8,
                    }))
                    .sort((a, b) => a.top - b.top);
                const end = top + stageRect.height * 0.76;
                let cursor = top + stageRect.height * 0.30;
                let widest = { top: cursor, height: 0 };
                for (const band of [...bounds, { top: end, bottom: end }]) {
                    const gap = Math.min(end, band.top) - cursor;
                    if (gap > widest.height) widest = { top: cursor, height: gap };
                    cursor = Math.max(cursor, band.bottom);
                    if (cursor >= end) break;
                }
                card.style.top = `${Math.round(widest.top + Math.max(0, widest.height - hintHeight) / 2)}px`;
            }
            return;
        }

        // 固定在屏幕底部中央（遗物选择、研磨阶段使用）
        if (step.position === 'bottom-fixed') {
            card.style.left = isGathering
                ? `${Math.max(8, (stageRect?.left || 0) + 8)}px`
                : `${(vw - cardWidth) / 2}px`;
            if (step.id === 'gathering_intro') {
                // Keep the workshop's sole primary action unobstructed.
                card.style.top = `${Math.max(58, (stageRect?.top || 0) + 58)}px`;
                card.style.bottom = '';
            } else {
                card.style.bottom = '16px';
            }
            return;
        }

        // 居中
        if (step.position === 'center') {
            card.style.left = `${(vw - cardWidth) / 2}px`;
            card.style.top = `${(vh - 320) / 2}px`;
            return;
        }

        const selector = step.highlightSelector || (step.targetId ? `#${step.targetId}` : null);
        const targetEl = selector ? document.querySelector(selector) : null;

        if (!targetEl) {
            card.style.left = `${(vw - cardWidth) / 2}px`;
            card.style.top = `${(vh - 320) / 2}px`;
            return;
        }

        const rect = targetEl.getBoundingClientRect();
        const cardLeft = Math.max(8, Math.min(rect.left, vw - cardWidth - 8));

        if (step.position === 'bottom') {
            const topPos = rect.bottom + 16;
            if (topPos + 320 > vh) {
                card.style.left = `${cardLeft}px`;
                card.style.top = `${Math.max(8, rect.top - 340)}px`;
            } else {
                card.style.left = `${cardLeft}px`;
                card.style.top = `${topPos}px`;
            }
        } else if (step.position === 'top') {
            const topPos = rect.top - 340;
            if (topPos < 8) {
                card.style.left = `${cardLeft}px`;
                card.style.top = `${rect.bottom + 16}px`;
            } else {
                card.style.left = `${cardLeft}px`;
                card.style.top = `${topPos}px`;
            }
        } else {
            card.style.left = `${(vw - cardWidth) / 2}px`;
            card.style.top = `${(vh - 320) / 2}px`;
        }
    },

    /**
     * @method _tutorial_registerWaitEvent
     * @description 注册等待 EventBus 事件的监听器。
     * @private
     */
    _tutorial_registerWaitEvent(step) {
        const stepEpoch = this._tutorialStepEpoch;
        const stepIndex = this._tutorialStepIndex;
        const unsubscribe = eventBus.on(step.waitForEvent, (data) => {
            if (step.waitForEventFilter && !step.waitForEventFilter(data)) return;

            unsubscribe();
            this._tutorialUnsubscribers = this._tutorialUnsubscribers.filter(fn => fn !== unsubscribe);

            if (step.autoAdvance) {
                // 事件命中后立即切步，先注册下一步监听，避免固定延迟漏掉紧随其后的 phase 事件。
                if (this._tutorialActive
                    && this._tutorialStepEpoch === stepEpoch
                    && this._tutorialStepIndex === stepIndex) {
                    this.tutorial_nextStep();
                }
            } else {
                const nextBtn = document.getElementById('tutorial-next-btn');
                if (nextBtn) {
                    nextBtn.textContent = '下一步 →';
                    nextBtn.style.background = 'linear-gradient(135deg, #d97706, #f59e0b)';
                    nextBtn.style.color = '#0f172a';
                    nextBtn.style.display = 'inline-block';
                    nextBtn.onclick = () => this.tutorial_nextStep();
                }
            }
        });
        this._tutorialUnsubscribers.push(unsubscribe);
    },

    /**
     * @method _tutorial_cleanupListeners
     * @private
     */
    _tutorial_cleanupListeners() {
        this._tutorialStepEpoch = (this._tutorialStepEpoch || 0) + 1;
        this._tutorialUnsubscribers.forEach(fn => {
            try { fn(); } catch (e) { /* ignore */ }
        });
        this._tutorialUnsubscribers = [];
    },

};
