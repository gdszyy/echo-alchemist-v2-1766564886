import { FIRST_LIFE_FORBIDDEN_SPOILER_TERMS } from '../data/narrative_fragments.js';
import { ALPHA_LOW_SIGNAL_THRESHOLD } from '../world_sim/campaign/alpha_network_telemetry.js';

const STEP_IDS = [
    'step1_unbankedLoss',
    'step2_eraDrift',
    'step3_alphaNetworkShift',
    'step4_imprintArchive',
    'step5_nextAwakening',
];

const STYLES = `
    #phase-gameover.cross-era-active { position: fixed; inset: 0; width: 100%; border: 0;
        padding: 0 !important; height: 100dvh !important; }
    #gameover-content.cross-era-active { width: 100%; max-width: none; padding: 0; border: 0;
        animation: none; transform: none; overflow: hidden !important; }
    .cross-era-cutscene { box-sizing: border-box; width: 100%; height: 100dvh; max-height: 100dvh;
        overflow: hidden; flex: none; display: flex; flex-direction: column; color: #f5ead1;
        background: #10121b; padding: max(16px, env(safe-area-inset-top)) 18px max(16px, env(safe-area-inset-bottom)); }
    .cross-era-cutscene * { box-sizing: border-box; }
    .cross-era-cutscene__inner { width: min(100%, 440px); height: 100%; min-height: 0;
        display: flex; flex-direction: column; align-self: center; }
    .cross-era-cutscene__head { flex: none; border-bottom: 1px solid #675636; padding-bottom: 12px; }
    .cross-era-cutscene__counter { margin: 0 0 10px; color: #cbb587; font-size: 13px; }
    .cross-era-cutscene h2 { margin: 0; color: #ffedbd; font-size: 22px; line-height: 1.35; }
    .cross-era-cutscene__body { flex: 1 1 auto; min-height: 0; display: flex; flex-direction: column;
        justify-content: center; gap: 12px; }
    .cross-era-cutscene__body p { margin: 0; line-height: 1.55; font-size: 15px; overflow-wrap: anywhere; }
    .cross-era-cutscene__lead { color: #f5ead1; font-weight: 700; }
    .cross-era-cutscene__sub { color: #c8d0d7; }
    .cross-era-cutscene__card { padding: 12px; border: 1px solid #675636; background: #1a1b23; }
    .cross-era-cutscene__card p + p { margin-top: 6px; }
    .cross-era-cutscene__rows { width: 100%; border-collapse: collapse; font-size: 14px; }
    .cross-era-cutscene__rows th, .cross-era-cutscene__rows td { text-align: left; padding: 6px 2px; border-bottom: 1px solid #4c483c; }
    .cross-era-cutscene__rows td:last-child { text-align: right; color: #ffdf89; font-weight: 700; }
    .cross-era-cutscene [data-low-signal] { border-inline-start: 4px dotted #ffc777; padding-inline-start: 8px;
        margin-top: 8px; color: #ffda96; font-weight: 700; }
    .cross-era-cutscene__footer, .cross-era-cutscene__story-nav { display: flex; gap: 8px; flex: none; }
    .cross-era-cutscene__footer { padding-top: 12px; }
    #phase-gameover .cross-era-cutscene button.cross-era-button,
    html.art-pixel.px-kit-ready #phase-gameover .cross-era-cutscene button.cross-era-button {
        min-height: 44px; flex: 1 1 0; padding: 8px; border: 1px solid #ae965f !important;
        border-image: none !important; background: #272630 !important; background-image: none !important;
        color: #fff2d0 !important; font-size: 14px; font-weight: 700; cursor: pointer; }
    #phase-gameover .cross-era-cutscene button.cross-era-button--primary,
    html.art-pixel.px-kit-ready #phase-gameover .cross-era-cutscene button.cross-era-button--primary {
        background: #dbc071 !important; background-image: none !important; color: #211809 !important; }
    #phase-gameover .cross-era-cutscene button:disabled { opacity: .45; cursor: default; }
    @media (max-height: 600px) {
        .cross-era-cutscene { padding-top: max(8px, env(safe-area-inset-top)); padding-bottom: max(8px, env(safe-area-inset-bottom)); }
        .cross-era-cutscene__head { padding-bottom: 6px; }
        .cross-era-cutscene__counter { margin-bottom: 4px; }
        .cross-era-cutscene__body { gap: 6px; }
        .cross-era-cutscene__card { padding: 7px; }
        .cross-era-cutscene__rows th, .cross-era-cutscene__rows td { padding: 3px 2px; }
    }
`;

function escapeHtml(value) {
    return String(value).replace(/[&<>"']/g, char => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
    })[char]);
}

function formatCount(value) {
    const number = Number(value);
    return Number.isFinite(number) ? Math.max(0, Math.floor(number)).toLocaleString() : '—';
}

function formatPercent(value) {
    const number = Number(value);
    return Number.isFinite(number) ? `${Number((number * 100).toFixed(1))}%` : '—';
}

function getStories(settlement, unlocked) {
    const chronicle = Array.isArray(settlement.step4?.chronicle) ? settlement.step4.chronicle : [];
    const forbidden = [...FIRST_LIFE_FORBIDDEN_SPOILER_TERMS, '载波', '印记', '蓝图', '记忆信道', 'A1', 'A2'];
    const stories = chronicle.map(entry => typeof entry === 'string' ? entry : entry?.story || entry?.title || '')
        .filter(story => story && (unlocked || !forbidden.some(term => story.includes(term))));
    if (stories.length) return stories.flatMap(story => {
        // Fixed-size segments remain readable on short screens; all parts are reachable in order.
        const characters = Array.from(story);
        const parts = [];
        for (let index = 0; index < characters.length; index += 52) {
            parts.push(characters.slice(index, index + 52).join(''));
        }
        return parts;
    });
    const terrain = settlement.step2?.tectonicSummary;
    if (Number.isFinite(terrain?.upliftedCells) && Number.isFinite(terrain?.riftedCells)) {
        return [`山脊抬升 ${terrain.upliftedCells} 格，裂谷下切 ${terrain.riftedCells} 格。`];
    }
    return ['这段年代没有可展示的聚落记录。'];
}

/** A read-only view of an already committed campaign settlement. */
export class CrossEraCutsceneUI {
    constructor(container, snapshot, options = {}) {
        this.container = container;
        this.snapshot = snapshot;
        this.settlement = snapshot?.crossEraSettlement ?? snapshot;
        this.options = options;
        this.unlocked = (options.gateState ?? snapshot?.metaGateState) === 'unlocked';
        this.stepIndex = Number.isFinite(options.stepIndex) ? Math.floor(options.stepIndex) : 0;
        this.storyIndex = Number.isFinite(options.storyIndex) ? Math.floor(options.storyIndex) : 0;
        this.awakenRequested = false;
    }

    setStep(index) {
        const count = this.unlocked ? STEP_IDS.length : STEP_IDS.length - 1;
        this.stepIndex = Math.max(0, Math.min(count - 1, index));
        this.options.onStepChange?.(this.stepIndex);
        this.render();
    }

    setStory(index, count) {
        this.storyIndex = Math.max(0, Math.min(count - 1, index));
        this.options.onStoryChange?.(this.storyIndex);
        this.render();
    }

    render() {
        const container = this.container;
        const settlement = this.settlement;
        if (!container || !settlement) return this;
        container.classList?.add('cross-era-active');
        container.parentElement?.classList?.add('cross-era-active');

        if (!settlement.ok) {
            container.innerHTML = `<style>${STYLES}</style><section class="cross-era-cutscene" data-cross-era-cutscene role="alert">
                <div class="cross-era-cutscene__inner"><header class="cross-era-cutscene__head"><h2>记录保存失败</h2></header>
                <div class="cross-era-cutscene__body"><p>请恢复浏览器存储空间后重试。</p></div>
                <div class="cross-era-cutscene__footer"><button type="button" class="cross-era-button cross-era-button--primary" data-cross-era-retry>重试结算</button></div></div></section>`;
            container.querySelector('[data-cross-era-retry]')?.addEventListener('click', () => this.options.onRetry?.());
            return this;
        }

        const steps = this.unlocked ? STEP_IDS : STEP_IDS.filter(id => id !== 'step3_alphaNetworkShift');
        this.stepIndex = Math.max(0, Math.min(steps.length - 1, this.stepIndex));
        const step = steps[this.stepIndex];
        const { step1 = {}, step2 = {}, step3 = {}, step4 = {}, step5 = {} } = settlement;
        const stories = getStories(settlement, this.unlocked);
        this.storyIndex = Math.max(0, Math.min(stories.length - 1, this.storyIndex));
        let title = '';
        let line1 = '';
        let line2 = '';
        let details = '';

        if (step === 'step1_unbankedLoss') {
            title = '随身物资散失';
            line1 = `碎片 ${formatCount(step1.lost?.runFragments)} · 晶萃 ${formatCount(step1.lost?.runVolatileAlphaExtract)} 已归零`;
            line2 = this.unlocked ? `已刻录 ${formatCount(step1.anchoredImprints)} 枚印记仍留在网络中。` : '音叉的微鸣渐渐远去。你闭上双眼。';
        } else if (step === 'step2_eraDrift') {
            title = `世界演进 ${formatCount(settlement.yearsDelta ?? step2.yearsDelta)} 年`;
            line1 = `设施变更 ${formatCount(step2.facilityChanges?.length)} 处 · 聚落迁徙 ${formatCount(step2.migrations?.length)} 次`;
            line2 = '岛上的故事仍在继续。';
            details = `<div class="cross-era-cutscene__card"><p>${escapeHtml(stories[this.storyIndex])}</p></div>`;
            if (stories.length > 1) {
                details += `<div class="cross-era-cutscene__story-nav" aria-label="年代记录翻页">
                    <button type="button" class="cross-era-button" data-cross-story-prev ${this.storyIndex === 0 ? 'disabled' : ''}>上一条</button>
                    <button type="button" class="cross-era-button" data-cross-story-next ${this.storyIndex === stories.length - 1 ? 'disabled' : ''}>下一条 ${this.storyIndex + 1}/${stories.length}</button></div>`;
            }
        } else if (step === 'step3_alphaNetworkShift') {
            const ratio = Number(step3.alpha?.alphaRatio);
            const multipliers = step3.modifiers?.multipliers || {};
            title = '记忆信道回传';
            line1 = `活跃 Alpha ${formatCount(step2.alphaBefore?.activeAlphaCells)} → ${formatCount(step2.alphaAfter?.activeAlphaCells)}`;
            line2 = `网络效能 ${formatPercent(step2.alphaBefore?.alphaNetworkFactor)} → ${formatPercent(step3.alpha?.alphaNetworkFactor)}`;
            const low = Number.isFinite(ratio) && ratio < ALPHA_LOW_SIGNAL_THRESHOLD;
            const warning = ratio === 0 ? '信号中断，A2 直觉暂时无法回传。'
                : low ? '信道噪点增多。信号低于 20%，A2 直觉降至 50%。' : 'A2 直觉按当前信号回传。';
            details = `<div class="cross-era-cutscene__card"><table class="cross-era-cutscene__rows" aria-label="跨世效能换算"><tbody>
                <tr><th scope="row">A1 · 知识蓝图</th><td>100% → ${formatPercent(multipliers.A1)}</td></tr>
                <tr><th scope="row">A2 · 神经直觉</th><td>100% → ${formatPercent(multipliers.A2)}</td></tr>
                <tr><th scope="row">B · 场域共振</th><td>100% → ${formatPercent(multipliers.B)}</td></tr>
                </tbody></table><p${low ? ' data-low-signal role="status"' : ''}>${escapeHtml(warning)}</p></div>`;
        } else if (step === 'step4_imprintArchive') {
            title = this.unlocked ? '相位印记档案' : '年代记录';
            line1 = `世界年 ${formatCount(step4.worldYear)}`;
            line2 = this.unlocked
                ? `${formatCount(step1.anchoredImprints)} 枚印记 · ${formatCount(step1.blueprints?.length)} 项蓝图`
                : '旧日留下的痕迹，仍在岛上。';
            details = this.unlocked
                ? `<div class="cross-era-cutscene__card"><p>已有 ${escapeHtml(formatCount(step1.legacyFacilities?.length))} 处你留下的设施。</p><p>已刻录的记录随网络留存。</p></div>`
                : '';
        } else {
            title = '新的苏醒';
            const coord = step5.spawnCoord;
            line1 = Number.isFinite(coord?.gx) && Number.isFinite(coord?.gy)
                ? `苏醒地点 ${coord.gx}, ${coord.gy}` : '新的旅途即将开始。';
            const equipped = step5.equippedFacilities || {};
            const ready = [equipped.fac_pinboard ? '钉板' : null, equipped.fac_fusion_furnace ? '冷炉' : null].filter(Boolean);
            line2 = ready.length ? `${ready.join('与')}已交接${step5.fogReset ? '，迷雾已重置' : ''}。`
                : (step5.fogReset ? '迷雾已重置。' : '');
        }

        container.innerHTML = `<style>${STYLES}</style><section class="cross-era-cutscene" data-cross-era-cutscene data-cross-step="${step}">
            <div class="cross-era-cutscene__inner"><header class="cross-era-cutscene__head">
                <p class="cross-era-cutscene__counter">${this.stepIndex + 1} / ${steps.length}</p><h2></h2></header>
            <div class="cross-era-cutscene__body" aria-live="polite"><p class="cross-era-cutscene__lead" data-cross-line="1"></p>
                <p class="cross-era-cutscene__sub" data-cross-line="2"></p><div data-cross-details>${details}</div></div>
            <div class="cross-era-cutscene__footer"><button type="button" class="cross-era-button" data-cross-prev ${this.stepIndex === 0 ? 'disabled' : ''}>上一步</button>
                <button type="button" class="cross-era-button cross-era-button--primary" data-cross-next>${step === 'step5_nextAwakening' ? '开始新世' : '下一步'}</button></div></div></section>`;
        container.querySelector('h2').textContent = title;
        container.querySelector('[data-cross-line="1"]').textContent = line1;
        container.querySelector('[data-cross-line="2"]').textContent = line2;
        container.querySelector('[data-cross-story-prev]')?.addEventListener('click', () => this.setStory(this.storyIndex - 1, stories.length));
        container.querySelector('[data-cross-story-next]')?.addEventListener('click', () => this.setStory(this.storyIndex + 1, stories.length));
        container.querySelector('[data-cross-prev]')?.addEventListener('click', () => this.setStep(this.stepIndex - 1));
        container.querySelector('[data-cross-next]')?.addEventListener('click', () => {
            if (step !== 'step5_nextAwakening') return this.setStep(this.stepIndex + 1);
            if (this.awakenRequested) return;
            this.awakenRequested = true;
            this.options.onAwaken?.();
        });
        return this;
    }
}

export function renderCrossEraCutscene(container, snapshot, options = {}) {
    return new CrossEraCutsceneUI(container, snapshot, options).render();
}
