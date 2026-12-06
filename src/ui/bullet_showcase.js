/**
 * src/ui/bullet_showcase.js — [v11.0-M4] 子弹炼成「高张力实弹预演演出」
 *
 * 画面布局（严格适配 375×667，零上下裁切）：
 *  - 全屏高张力试炼舞台：暗金试炼场中央排列 3 枚晶体靶标，实时发射刚炼成的新子弹，
 *    完整呈现 M3 的 10 属性视觉（纯红裂纹暴击慢动作、紫/粉紫渐变穿透箭头贯穿、散射多发齐射、
 *    激光粉紫光球贯通光束、黄色闪电链、火焰爆燃、冰晶碎裂、毒绿腐蚀与回响虚影火星！）；
 *  - 左下角浮卡：紧凑高对比度炼成子弹铭牌（M3 复合精灵 + 名字 + 伤/连射 + 色彩属性标签 + 多弹切换）；
 *  - 右下角按钮：一键「装填出战」或「返回工坊」（不阻塞流程，随时可跳过）。
 */
import { drawCompositeAmmo, extractCompositeProfile, COMPOSITE_COLORS } from '../render/composite_ammo_visuals.js';
import { getAmmoTokenCanvas } from '../pixel/ammo_token.js';
import { buildBulletCardModel, getAttrMeta } from './bullet_card.js';

export function openBulletShowcaseCeremony(game, recipes = [], {
    primaryActionLabel = '⚔️ 装填并出战',
    onPrimaryAction = null,
    onDismiss = null,
} = {}) {
    if (typeof document === 'undefined' || !Array.isArray(recipes) || recipes.length === 0) {
        onDismiss?.();
        return false;
    }
    document.getElementById('bullet-showcase-overlay')?.remove();

    let activeIdx = 0;
    const root = document.createElement('div');
    root.id = 'bullet-showcase-overlay';
    root.setAttribute('role', 'dialog');
    root.setAttribute('aria-modal', 'true');
    root.setAttribute('aria-label', '子弹炼成实弹预演');

    // G3 门禁：阻断全部指针/鼠标/触控冒泡
    const stopLeak = (e) => { e.stopPropagation(); };
    ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'touchstart', 'touchend'].forEach(evt => {
        root.addEventListener(evt, stopLeak, { passive: true });
    });

    root.innerHTML = `
        <div class="bs-shell">
            <canvas id="bullet-showcase-canvas"></canvas>
            <div class="bs-top-banner">
                <div class="bs-top-badge">✦ 炼成实弹预演</div>
                <div class="bs-tabs" data-bs-tabs></div>
                <button type="button" class="pf-mini-btn" data-bs-close>工坊详情</button>
            </div>
            <div class="bs-bottom-hud">
                <div class="bs-info-card" data-bs-card></div>
                <div class="bs-cta-col">
                    <button type="button" class="pf-btn-primary bs-go-btn" data-bs-go style="background:#f59e0b;color:#0f172a;border:2px solid #fde68a;">${primaryActionLabel}</button>
                </div>
            </div>
        </div>
    `;

    const canvas = root.querySelector('#bullet-showcase-canvas');
    const tabsEl = root.querySelector('[data-bs-tabs]');
    const cardEl = root.querySelector('[data-bs-card]');
    const closeBtn = root.querySelector('[data-bs-close]');
    const goBtn = root.querySelector('[data-bs-go]');

    let rafId = null;
    let lastTs = 0;
    let fireCooldown = 0.25;
    let slowMoTimer = 0;
    let shakeTimer = 0;
    let projectiles = [];
    let particles = [];
    let beams = [];
    let rings = [];
    let floatNums = [];
    const targets = [
        { rx: 0.28, ry: 0.30, hitFlash: 0, hpPulse: 0 },
        { rx: 0.50, ry: 0.24, hitFlash: 0, hpPulse: 0 },
        { rx: 0.72, ry: 0.30, hitFlash: 0, hpPulse: 0 },
    ];

    const renderHud = () => {
        const recipe = recipes[activeIdx] || recipes[0];
        const m = buildBulletCardModel(recipe, activeIdx);
        const token = getAmmoTokenCanvas(recipe, 28);
        const url = typeof token?.toDataURL === 'function' ? token.toDataURL() : '';
        const pills = (m.traits || []).slice(0, 4).map(t => {
            const am = getAttrMeta(t.key);
            return `<span class="bs-pill" style="color:${am.color};border-color:${am.border};background:${am.bg};">${am.name}${t.value}</span>`;
        }).join('');

        if (tabsEl) {
            tabsEl.innerHTML = recipes.length > 1
                ? recipes.map((_, idx) => `<button type="button" class="bs-tab ${idx === activeIdx ? 'is-active' : ''}" data-bs-idx="${idx}">弹${idx + 1}</button>`).join('')
                : '';
            tabsEl.querySelectorAll('[data-bs-idx]').forEach(btn => {
                btn.addEventListener('click', (e) => {
                    e.stopPropagation();
                    activeIdx = Number(btn.dataset.bsIdx) || 0;
                    projectiles = [];
                    beams = [];
                    fireCooldown = 0.08;
                    renderHud();
                });
            });
        }

        if (cardEl) {
            cardEl.innerHTML = `
                <div class="bs-card-head">
                    <img src="${url}" alt="" class="bs-card-orb" />
                    <div class="bs-card-titles">
                        <div class="bs-card-name">${m.shapeLabel}${m.tier > 0 ? ` <span class="vbc-tier">★${m.tier}</span>` : ''}</div>
                        <div class="bs-card-stat">${m.statsBadge}</div>
                    </div>
                </div>
                <div class="bs-card-pills">${pills || '<span class="bs-pill" style="color:#cbd5e1;border-color:rgba(148,163,184,0.45);">基础炼金弹</span>'}</div>
            `;
        }
    };

    const spawnBurst = (x, y, color, count = 10, power = 3.2) => {
        for (let i = 0; i < count; i++) {
            const a = (Math.PI * 2 * i) / count + Math.random() * 0.4;
            const s = (0.45 + Math.random() * 0.9) * power;
            particles.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: 1, color, size: 2 + Math.random() * 2.5 });
        }
    };

    const fireVolley = (W, H) => {
        const recipe = recipes[activeIdx] || recipes[0];
        const comp = extractCompositeProfile(recipe);
        const sx = W * 0.5;
        const sy = H * 0.72;
        const target = targets[Math.floor(Math.random() * targets.length)];
        const tx = W * target.rx;
        const ty = H * target.ry;
        const baseAngle = Math.atan2(ty - sy, tx - sx);

        if (comp.isLaser) {
            // 激光：释放高能贯通光束 + 激光光球冲击
            const endX = sx + Math.cos(baseAngle) * H;
            const endY = sy + Math.sin(baseAngle) * H;
            const beamCol = comp.bounce > comp.pierce
                ? COMPOSITE_COLORS.bounce
                : (comp.pierce > 0 ? COMPOSITE_COLORS.pierce : COMPOSITE_COLORS.laser);
            beams.push({ x1: sx, y1: sy, x2: endX, y2: endY, life: 1, color: beamCol });
            projectiles.push({
                recipe, comp, x: sx, y: sy,
                vx: Math.cos(baseAngle) * 12, vy: Math.sin(baseAngle) * 12,
                bouncesLeft: Math.min(3, comp.bounce), piercesLeft: Math.min(4, comp.pierce + 2),
                life: 0.75, hitSet: new Set(),
            });
            shakeTimer = 0.14;
            return;
        }

        // 散射：实际多发扇形齐射
        const count = comp.scatter > 0 ? Math.min(5, 2 + comp.scatter) : 1;
        const spread = count > 1 ? 0.24 : 0;
        for (let i = 0; i < count; i++) {
            const offset = count > 1 ? (i - (count - 1) / 2) * (spread / (count - 1) * 2) : 0;
            const ang = baseAngle + offset;
            const speed = 9.5;
            projectiles.push({
                recipe, comp,
                x: sx, y: sy,
                vx: Math.cos(ang) * speed,
                vy: Math.sin(ang) * speed,
                bouncesLeft: Math.min(4, comp.bounce + 1),
                piercesLeft: Math.min(4, comp.pierce),
                life: 1.5,
                hitSet: new Set(),
            });
        }
    };

    const closeAll = (runPrimary) => {
        if (rafId) cancelAnimationFrame(rafId);
        root.style.opacity = '0';
        root.style.transition = 'opacity 70ms ease';
        setTimeout(() => {
            root.remove();
            if (runPrimary && typeof onPrimaryAction === 'function') onPrimaryAction();
            else onDismiss?.();
        }, 80);
    };

    closeBtn?.addEventListener('click', (e) => { e.stopPropagation(); closeAll(false); });
    goBtn?.addEventListener('click', (e) => { e.stopPropagation(); closeAll(true); });

    const draw = (ts) => {
        const rawDt = lastTs ? Math.min(0.05, (ts - lastTs) / 1000) : 0.016;
        lastTs = ts;
        if (slowMoTimer > 0) slowMoTimer = Math.max(0, slowMoTimer - rawDt);
        if (shakeTimer > 0) shakeTimer = Math.max(0, shakeTimer - rawDt);
        const dt = slowMoTimer > 0 ? rawDt * 0.35 : rawDt;

        const dpr = Math.min(2, window.devicePixelRatio || 1);
        const W = Math.max(260, Math.round(canvas.clientWidth || 375));
        const H = Math.max(300, Math.round(canvas.clientHeight || 667));
        if (canvas.width !== Math.round(W * dpr) || canvas.height !== Math.round(H * dpr)) {
            canvas.width = Math.round(W * dpr);
            canvas.height = Math.round(H * dpr);
        }

        fireCooldown -= dt;
        if (fireCooldown <= 0) {
            fireVolley(W, H);
            fireCooldown = 0.85;
        }

        const ctx = canvas.getContext('2d');
        ctx.save();
        ctx.scale(dpr, dpr);

        // 暗金高张力试炼场背景
        const bg = ctx.createRadialGradient(W * 0.5, H * 0.38, 20, W * 0.5, H * 0.45, H * 0.72);
        bg.addColorStop(0, slowMoTimer > 0 ? '#271738' : '#16223c');
        bg.addColorStop(0.6, '#091022');
        bg.addColorStop(1, '#03060f');
        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, W, H);

        if (shakeTimer > 0) {
            ctx.translate((Math.random() - 0.5) * 6, (Math.random() - 0.5) * 6);
        }

        // 试炼场网格透视线
        ctx.strokeStyle = 'rgba(251, 191, 36, 0.08)';
        ctx.lineWidth = 1;
        for (let i = 1; i < 6; i++) {
            ctx.beginPath();
            ctx.moveTo(0, (H * i) / 6);
            ctx.lineTo(W, (H * i) / 6);
            ctx.stroke();
        }

        // 发射台光环
        const launchX = W * 0.5, launchY = H * 0.72;
        ctx.strokeStyle = 'rgba(251, 191, 36, 0.45)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(launchX, launchY, 22, 0, Math.PI * 2);
        ctx.stroke();

        // 绘制 3 枚晶体靶标
        for (let i = 0; i < targets.length; i++) {
            const t = targets[i];
            const tx = W * t.rx;
            const ty = H * t.ry;
            if (t.hitFlash > 0) t.hitFlash = Math.max(0, t.hitFlash - rawDt * 4);
            const r = 22 + t.hitFlash * 5;
            ctx.save();
            ctx.translate(tx, ty);
            ctx.fillStyle = t.hitFlash > 0.1 ? '#fef08a' : '#1e293b';
            ctx.strokeStyle = t.hitFlash > 0.1 ? '#ffffff' : '#fbbf24';
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.moveTo(0, -r);
            ctx.lineTo(r * 0.86, 0);
            ctx.lineTo(0, r);
            ctx.lineTo(-r * 0.86, 0);
            ctx.closePath();
            ctx.fill();
            ctx.stroke();
            ctx.restore();
        }

        // 激光束与闪电链
        for (let i = beams.length - 1; i >= 0; i--) {
            const b = beams[i];
            b.life -= rawDt * 3.4;
            if (b.life <= 0) { beams.splice(i, 1); continue; }
            ctx.save();
            ctx.globalAlpha = Math.max(0, b.life);
            ctx.strokeStyle = b.color;
            ctx.shadowColor = b.color;
            ctx.shadowBlur = 16;
            ctx.lineWidth = 7 * b.life;
            ctx.beginPath();
            ctx.moveTo(b.x1, b.y1);
            ctx.lineTo(b.x2, b.y2);
            ctx.stroke();
            ctx.strokeStyle = '#ffffff';
            ctx.lineWidth = 2.5 * b.life;
            ctx.stroke();
            ctx.restore();
        }

        // 更新并绘制飞行中的复合子弹
        const timeSec = ts / 1000;
        for (let i = projectiles.length - 1; i >= 0; i--) {
            const p = projectiles[i];
            p.life -= dt;
            p.x += p.vx * (dt * 60);
            p.y += p.vy * (dt * 60);

            // 左右墙反弹
            if (p.x < 16 || p.x > W - 16) {
                p.vx *= -1;
                p.x = Math.max(16, Math.min(W - 16, p.x));
                p.bouncesLeft--;
            }
            if (p.y < 48 || p.y > H * 0.80) {
                p.vy *= -1;
                p.y = Math.max(48, Math.min(H * 0.80, p.y));
                p.bouncesLeft--;
            }

            // 命中晶体靶标
            for (let ti = 0; ti < targets.length; ti++) {
                if (p.hitSet.has(ti)) continue;
                const t = targets[ti];
                const tx = W * t.rx, ty = H * t.ry;
                if (Math.hypot(p.x - tx, p.y - ty) < 28) {
                    t.hitFlash = 1;
                    p.hitSet.add(ti);
                    const dmg = Math.max(1, Math.round(Number(p.recipe.damage) || 1));
                    floatNums.push({
                        x: tx + (Math.random() - 0.5) * 14,
                        y: ty - 18,
                        text: `-${dmg}`,
                        color: p.comp.damageLevel > 0 ? '#ff5252' : '#fef08a',
                        life: 1,
                    });
                    if (p.comp.damageLevel >= 2) {
                        slowMoTimer = 0.12;
                        shakeTimer = 0.14;
                    }
                    // 按属性绽放专属特效
                    if (p.comp.pyro > 0) spawnBurst(tx, ty, COMPOSITE_COLORS.pyro, 12, 3.6);
                    if (p.comp.cryo > 0) rings.push({ x: tx, y: ty, r: 8, maxR: 46, color: COMPOSITE_COLORS.cryo, life: 1 });
                    if (p.comp.venom > 0) spawnBurst(tx, ty, COMPOSITE_COLORS.venom, 8, 2.2);
                    if (p.comp.echo > 0) {
                        rings.push({ x: tx, y: ty, r: 6, maxR: 54, color: '#e2e8f0', life: 1 });
                        spawnBurst(tx, ty, '#fde047', 10, 4.0);
                    }
                    if (p.comp.lightning > 0) {
                        const other = targets[(ti + 1) % targets.length];
                        beams.push({ x1: tx, y1: ty, x2: W * other.rx, y2: H * other.ry, life: 0.9, color: COMPOSITE_COLORS.lightning });
                    }
                    if (p.piercesLeft > 0) {
                        p.piercesLeft--;
                    } else if (p.bouncesLeft > 0) {
                        p.bouncesLeft--;
                        p.vy = -p.vy;
                        p.vx += (Math.random() - 0.5) * 4;
                    } else {
                        p.life = 0;
                    }
                }
            }

            if (p.life <= 0 || p.bouncesLeft < -1) {
                projectiles.splice(i, 1);
                continue;
            }
            drawCompositeAmmo(ctx, p.recipe, {
                x: p.x,
                y: p.y,
                radius: 10.5,
                angle: Math.atan2(p.vy, p.vx),
                time: timeSec,
                animated: true,
            });
        }

        // 扩散冲击环与粒子
        for (let i = rings.length - 1; i >= 0; i--) {
            const rg = rings[i];
            rg.r += (rg.maxR - rg.r) * Math.min(1, rawDt * 8);
            rg.life -= rawDt * 2.4;
            if (rg.life <= 0) { rings.splice(i, 1); continue; }
            ctx.strokeStyle = rg.color;
            ctx.globalAlpha = Math.max(0, rg.life);
            ctx.lineWidth = 2.2;
            ctx.beginPath();
            ctx.arc(rg.x, rg.y, rg.r, 0, Math.PI * 2);
            ctx.stroke();
        }
        ctx.globalAlpha = 1;

        for (let i = particles.length - 1; i >= 0; i--) {
            const pt = particles[i];
            pt.x += pt.vx;
            pt.y += pt.vy;
            pt.life -= rawDt * 2.2;
            if (pt.life <= 0) { particles.splice(i, 1); continue; }
            ctx.globalAlpha = Math.max(0, pt.life);
            ctx.fillStyle = pt.color;
            ctx.beginPath();
            ctx.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2);
            ctx.fill();
        }
        ctx.globalAlpha = 1;

        for (let i = floatNums.length - 1; i >= 0; i--) {
            const fn = floatNums[i];
            fn.y -= rawDt * 34;
            fn.life -= rawDt * 1.4;
            if (fn.life <= 0) { floatNums.splice(i, 1); continue; }
            ctx.save();
            ctx.globalAlpha = Math.max(0, fn.life);
            ctx.font = '900 15px "Microsoft YaHei", sans-serif';
            ctx.textAlign = 'center';
            ctx.strokeStyle = '#020617';
            ctx.lineWidth = 3;
            ctx.strokeText(fn.text, fn.x, fn.y);
            ctx.fillStyle = fn.color;
            ctx.fillText(fn.text, fn.x, fn.y);
            ctx.restore();
        }

        ctx.restore();
        rafId = requestAnimationFrame(draw);
    };

    document.body.appendChild(root);
    renderHud();
    rafId = requestAnimationFrame(draw);
    return true;
}
