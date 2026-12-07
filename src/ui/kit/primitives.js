/**
 * src/ui/kit/primitives.js — L2 暗黑炼金像素 UI 原子原语组件库
 *
 * 单向依赖：仅消费 L0 (tokens.js) + L1 (icon_registry.js)，严禁依赖业务状态或 window.game。
 * 导出：
 *  - renderAlchButton
 *  - renderAlchChip
 *  - renderAlchSkillCard（64px 精简卡 · 折叠长说明）
 *  - renderAlchModalHeader
 *  - getSkillCompactDelta（全量 27 技能单行量化跃升公式）
 * @module ui/kit/primitives
 */
import {
    renderGameIcon,
    renderLevelPipsHtml,
    renderSpPipsHtml,
    renderRuneTierPipsHtml,
} from './icon_registry.js';

function escapeHtml(value) {
    return String(value ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

function serializeAttrs(attrs) {
    if (!attrs || typeof attrs !== 'object') return '';
    return Object.entries(attrs)
        .filter(([, v]) => v !== undefined && v !== null && v !== false)
        .map(([k, v]) => (v === true ? k : `${k}="${escapeHtml(v)}"`))
        .join(' ');
}

/**
 * P1: AlchButton — 全站 4 态暗黑炼金标准按钮（WCAG 2.1 AAA，禁用态 opacity: 1 + 虚线暗铁）
 */
export function renderAlchButton(opts = {}) {
    const variant = opts.variant || 'secondary';
    const size = opts.size || 'sm';
    const disabled = Boolean(opts.disabled);
    const full = opts.fullWidth ? ' is-full' : '';
    const extraCls = opts.className ? ` ${escapeHtml(opts.className)}` : '';
    const cls = `alch-btn is-${escapeHtml(variant)} is-${escapeHtml(size)}${full}${disabled ? ' is-disabled' : ''}${extraCls}`;

    const iconHtml = opts.iconId
        ? renderGameIcon(opts.iconId, {
            size: opts.iconSize || (size === 'lg' ? 16 : 14),
            state: disabled ? 'disabled' : 'normal',
        })
        : '';

    let costHtml = '';
    if (opts.costChip) {
        const cIcon = opts.costChip.iconId
            ? renderGameIcon(opts.costChip.iconId, { size: 12, state: opts.costChip.insufficient ? 'dim' : 'normal' })
            : '';
        const valStyle = opts.costChip.insufficient ? ' style="color:#fca5a5;"' : '';
        costHtml = `<span class="alch-btn-cost" style="display:inline-flex;align-items:center;gap:2px;"${valStyle}>${cIcon}<span>${escapeHtml(opts.costChip.value)}</span></span>`;
    }

    const labelHtml = opts.label ? `<span>${escapeHtml(opts.label)}</span>` : '';
    const attrStr = serializeAttrs({
        ...(opts.attrs || {}),
        'aria-label': opts.ariaLabel || undefined,
        title: opts.title || opts.disabledHint || undefined,
        disabled: disabled || undefined,
        'aria-disabled': disabled ? 'true' : undefined,
    });

    return `<button type="button" class="${cls}"${attrStr ? ` ${attrStr}` : ''}>${iconHtml}${labelHtml}${costHtml}</button>`;
}

/**
 * P2: AlchChip — 单行不折「像素 ICON + 数值/短标」信息微片
 */
export function renderAlchChip(opts = {}) {
    const tone = opts.tone || 'default';
    const extraCls = opts.className ? ` ${escapeHtml(opts.className)}` : '';
    const iconHtml = opts.iconId
        ? renderGameIcon(opts.iconId, { size: opts.iconSize || 13 })
        : '';
    const labelHtml = opts.label ? `<span>${escapeHtml(opts.label)}</span>` : '';
    const valueHtml = opts.value !== undefined && opts.value !== null && opts.value !== ''
        ? `<b>${escapeHtml(opts.value)}</b>`
        : '';
    const attrStr = serializeAttrs({
        ...(opts.attrs || {}),
        title: opts.title || undefined,
    });
    return `<span class="alch-chip is-${escapeHtml(tone)}${extraCls}"${attrStr ? ` ${attrStr}` : ''}>${iconHtml}${labelHtml}${valueHtml}</span>`;
}

/**
 * P4-Head: AlchModalHeader — 统一 44px 暗黑炼金弹窗顶栏（左图标+标题 · 右筹码+📖直达+✕关闭）
 */
export function renderAlchModalHeader(opts = {}) {
    const iconHtml = opts.iconId ? renderGameIcon(opts.iconId, { size: 18 }) : '';
    const chipsHtml = Array.isArray(opts.chips)
        ? opts.chips.map(ch => (typeof ch === 'string' ? ch : renderAlchChip(ch))).join('')
        : '';

    const codexBtn = opts.showCodex
        ? renderAlchButton({
            iconId: 'ui:codex',
            variant: 'secondary',
            size: 'sm',
            className: 'alch-modal-icon-btn',
            ariaLabel: opts.codexAriaLabel || '打开真理之书查看详细规则',
            title: '真理之书',
            attrs: opts.codexAttrs || { 'data-alch-codex': opts.codexEntryId || 'true' },
        })
        : '';

    const closeBtn = opts.showClose !== false
        ? renderAlchButton({
            iconId: 'ui:close',
            variant: 'secondary',
            size: 'sm',
            className: 'alch-modal-icon-btn vbc-anatomy-close',
            ariaLabel: opts.closeAriaLabel || '关闭',
            attrs: opts.closeAttrs || { 'data-alch-close': 'true' },
        })
        : '';

    return `<div class="alch-modal-header">`
        + `<div class="alch-modal-title-wrap">${iconHtml}<span class="alch-modal-title">${escapeHtml(opts.title || '')}</span></div>`
        + `<div class="alch-modal-actions">${chipsHtml}${codexBtn}${closeBtn}</div>`
        + `</div>`;
}

/**
 * 全量 27 技能「单行量化数值跃升」纯计算函数（对齐 03_ui_icon_component_catalog.md §4.4）
 */
export function getSkillCompactDelta(skill, level = 1, maxLevel = 3) {
    const id = String(skill?.id || '');
    const lv = Math.max(1, Math.min(maxLevel, Math.floor(Number(level) || 1)));
    const isMax = lv >= maxLevel;

    if (id === 'skill_overload_chamber') {
        const p = skill?.params || {};
        const d1 = (p.damageFlat ?? 1) + (lv - 1) * (p.damagePerLv ?? 1);
        const d2 = (p.damageFlat ?? 1) + lv * (p.damagePerLv ?? 1);
        const b1 = lv >= 3 ? (p.bounceBonusLv3 ?? 3) : (p.bounceBonus ?? 2);
        const b2 = (lv + 1) >= 3 ? (p.bounceBonusLv3 ?? 3) : (p.bounceBonus ?? 2);
        if (isMax) return `增伤 +${d1} · 弹+${b1} · 属+1`;
        return b2 !== b1 ? `增伤 +${d1}→+${d2} · 弹+${b1}→+${b2}` : `增伤 +${d1}→+${d2} · 弹+${b1}`;
    }

    const TABLE = {
        skill_res_volley: ['复制威力 75%→98%', '复制威力 98%→124%', '复制 124% · 易伤+20%'],
        skill_res_pyro: ['火伤倍率 ×1.0→×1.3', '火伤倍率 ×1.3→×1.65', '火伤 ×1.65 · 破2盾'],
        skill_res_cryo: ['冻结易伤 +35%→+46%', '冻结易伤 +46%→+58%', '全场冻结 · 易伤+58%'],
        skill_res_lightning: ['5道链雷 ×1.0→×1.3', '5道链雷 ×1.3→×1.65', '5道链雷 ×1.65 · 感电'],
        skill_res_echo: ['伤×1.4→×1.8 · 弹+10', '伤×1.8→×2.3 · 弹+10', '伤×2.3 · 弹+10 穿+2'],
        skill_res_venom: ['毒爆倍率 ×1.0→×1.3', '毒爆倍率 ×1.3→×1.65', '毒层×1.5 · 毒爆×1.65'],
        skill_alchemy_aegis: ['屏障 +2→+3 · 退3敌', '屏障 +3→+4 · 退3敌', '屏障 +4 · 退3敌破盾'],
        skill_frost_prison: ['冻结易伤 +30%→+39%', '冻结易伤 +39%→+50%', '全场冻3s · 易伤+50%'],
        skill_thunder_call: ['天雷倍率 ×1.0→×1.3', '天雷倍率 ×1.3→×1.65', '全场天雷 ×1.65'],
        skill_kinetic_burst: ['弹跳伤 +3→+4 · 弹+15', '弹跳伤 +4→+5 · 弹+15', '弹跳伤 +5 · 弹+15'],
        skill_meltdown_nova: ['过热倍率 ×1.0→×1.3', '过热倍率 ×1.3→×1.65', '过热 80% · 伤×1.65'],
        skill_blade_rain: ['5道飞剑 ×1.0→×1.3', '5道飞剑 ×1.3→×1.65', '5道飞剑 ×1.65'],
        skill_prismatic_shot: ['聚变威力 ×1.0→×1.3', '聚变威力 ×1.3→×1.65', '三元各5 · 聚变×1.65'],
        skill_frost_nova_burst: ['冰新星 ×1.0→×1.3', '冰新星 ×1.3→×1.65', '全场冰新星 ×1.65'],
        skill_irradiate_field: ['易伤 +25%→+33%', '易伤 +33%→+41%', '全场辐照 · 易伤+41%'],
        skill_flame_sword_dance: ['4道炎剑 ×1.0→×1.3', '4道炎剑 ×1.3→×1.65', '4道炎剑 ×1.65 · 升温'],
        skill_static_field: ['12级链雷 ×1.0→×1.3', '12级链雷 ×1.3→×1.65', '全场感电 · 链雷×1.65'],
        skill_precision_volley: ['必暴附伤 +8→+10', '必暴附伤 +10→+13', '必暴200% · 附伤+13'],
        skill_gravity_well: ['拉退2行 · 伤×1.0→×1.3', '拉退2行 · 伤×1.3→×1.65', '拉退2行 · 伤×1.65'],
        skill_chrono_freeze: ['冻4s 返1SP · ×1.0→×1.3', '冻4s 返1SP · ×1.3→×1.65', '全场冻4s · 返1SP'],
        skill_phoenix_blessing: ['屏障 +3→+4 · 全场火', '屏障 +4→+5 · 全场火', '屏障 +5 · 全场火×1.65'],
        skill_meteor_strike: ['陨石伤 ×1.0→×1.3', '陨石伤 ×1.3→×1.65', '全场陨石 ×1.65 · 过热'],
        skill_prism_overload: ['三元素 3→4 · 连+1', '三元素 4→5 · 连+1', '火冰雷各5 · 连+1'],
        skill_fortune_strike: ['伤害 ×1.0→×1.3 · 杀+6碎', '伤害 ×1.3→×1.65 · 杀+6碎', '全场×1.65 · 杀+6碎'],
        skill_arcane_missiles: ['3枚飞弹 ×1.0→×1.3', '3枚飞弹 ×1.3→×1.65', '3枚飞弹 ×1.65'],
        skill_kinetic_charge: ['附伤 +6→+8 · 弹+3 连+1', '附伤 +8→+10 · 弹+3 连+1', '附伤 +10 · 弹+3 连+1'],
    };

    const row = TABLE[id];
    if (row) return row[Math.min(row.length - 1, lv - 1)];

    const mults = [1.0, 1.3, 1.65];
    if (isMax) return `效果倍率 ×${mults[Math.min(mults.length - 1, lv - 1)]}`;
    return `效果倍率 ×${mults[lv - 1] || 1.0}→×${mults[lv] || 1.65}`;
}

/**
 * P7: AlchSkillCard — 64px 极简技能卡（像素 ICON + 技能名 + 3 格宝石点 + 单行量化跃升 + 单消耗按钮）
 * 长篇机制说明默认折叠在 <details> 内并附 📖 真理之书直达，默认态单卡文字砍掉 ≥75%！
 */
export function renderAlchSkillCard(opts = {}) {
    const skillId = String(opts.skillId || '');
    const name = String(opts.name || skillId);
    const spCost = Math.max(0, Math.floor(Number(opts.spCost) || 1));
    const level = Math.max(1, Math.min(3, Math.floor(Number(opts.level) || 1)));
    const maxLevel = Math.max(1, Math.floor(Number(opts.maxLevel) || 3));
    const isEquipped = Boolean(opts.isEquipped);
    const selectable = Boolean(opts.selectable);
    const deltaText = opts.deltaText || getSkillCompactDelta({ id: skillId, params: opts.params }, level, maxLevel);
    const detailDesc = String(opts.detailDesc || '').trim();
    const codexEntryId = opts.codexEntryId || 'truth_core_skill_charge';

    let actionHtml;
    if (level >= maxLevel || !opts.nextLevel) {
        actionHtml = `<span class="alch-skill-max-badge">✦ 满级</span>`;
    } else {
        const cost = Math.max(0, Math.floor(Number(opts.upgradeCost) || 0));
        const canUpgrade = Boolean(opts.canUpgrade);
        actionHtml = renderAlchButton({
            label: '⬆',
            variant: canUpgrade ? 'primary' : 'secondary',
            size: 'sm',
            disabled: !canUpgrade,
            disabledHint: canUpgrade ? `消耗 ${cost} 局内碎片升阶` : `局内碎片不足（需 ${cost}）`,
            ariaLabel: `${name} 升至 ${opts.nextLevel} 阶，消耗 ${cost} 局内碎片`,
            className: 'alch-skill-upgrade-btn',
            costChip: {
                iconId: 'currency:run_fragment',
                value: cost,
                insufficient: !canUpgrade,
            },
            attrs: { 'data-msg-upgrade': skillId },
        });
    }

    const pickAttr = selectable && opts.pickValue
        ? ` data-msg-pick="${escapeHtml(opts.pickValue)}" role="button" tabindex="0"`
        : '';

    const eqMark = isEquipped
        ? `<span class="alch-skill-eq-mark" aria-label="已装备">✓</span>`
        : '';

    const detailsHtml = detailDesc
        ? `<details class="alch-skill-details">`
            + `<summary><span>机制说明</span><span>▸</span></summary>`
            + `<div class="alch-skill-details-body">`
                + `<div class="alch-skill-details-desc">${escapeHtml(detailDesc)}</div>`
                + renderAlchButton({
                    iconId: 'ui:codex',
                    label: '图鉴',
                    variant: 'secondary',
                    size: 'sm',
                    ariaLabel: `在真理之书查看 ${name}`,
                    attrs: { 'data-msg-codex': codexEntryId },
                })
            + `</div>`
        + `</details>`
        : '';

    return `<div class="msg-card alch-skill-card${isEquipped ? ' is-equipped' : ''}${selectable ? ' is-selectable' : ''}" data-msg-skill-id="${escapeHtml(skillId)}" data-skill-level="${level}">`
        + `<div class="alch-skill-card-main"${pickAttr}>`
            + `<div class="alch-skill-icon-col">`
                + renderGameIcon(`skill:${skillId}`, { size: 24 })
                + renderSpPipsHtml(spCost)
            + `</div>`
            + `<div class="alch-skill-info-col">`
                + `<div class="alch-skill-name-row">`
                    + `<span class="alch-skill-name">${escapeHtml(name)}</span>`
                    + renderLevelPipsHtml(level, maxLevel)
                    + eqMark
                + `</div>`
                + `<div class="alch-skill-delta">${escapeHtml(deltaText)}</div>`
            + `</div>`
            + `<div class="alch-skill-action-col">${actionHtml}</div>`
        + `</div>`
        + detailsHtml
        + `</div>`;
}

/**
 * 辅助导出：零文字 AlchRuneTile HTML 渲染（稀有度框 + 像素符文 + 1–3 宝石点，无 "L1"/"Lv.1"）
 */
export function renderAlchRuneTile(opts = {}) {
    return renderGameIcon(`rune:${opts.runeId || 'rune_pyro_1'}`, {
        size: opts.size || 48,
        variant: 'object',
        rarity: opts.rarity,
        level: opts.level || 1,
        ariaLabel: opts.ariaLabel,
        className: opts.className,
    });
}

export { renderRuneTierPipsHtml, renderLevelPipsHtml, renderSpPipsHtml };
