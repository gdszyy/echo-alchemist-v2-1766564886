import { 
    META_SHOP_CONFIG, ATTRIBUTES_FOR_SHOP, setDeepValue, CONFIG, RELIC_DB, SKILL_DB 
} from './config.js';
import { 
    Vec2, MarbleDefinition, SpecialSlot, FortuneWheel, Peg, DropBall, Enemy, SwordQi, 
    SlashAnim, SonSword, Projectile, CloneSpore, Particle, SlashEffect, CollectionBeam, 
    Shockwave, LaserBeam, FloatingText, EnergyOrb, LightningBolt, FireWave, showToast, 
    rotateTowards, adjustColorBrightness, lerpColor, lerp, hexToRgba,
    MuzzleFlashV2, FiringBurst
} from './entities.js';
import { UIManager, TrainingGround, TruthBook } from './systems.js';
import { audio } from './audio.js';
import { sb as _sb } from './utils/perf.js';
import { pixiIsActive } from './render/pixi_bridge.js';
import {
    floatingText_pixiDestroy,
    muzzleFlashV2_pixiDestroy,
    firingBurst_pixiDestroy,
} from './render/pixi_effect_adapter.js';
import {
    getUiBitmap,
    EMITTER_BASE_SRC,
    EMITTER_BARREL_SRC,
    EMITTER_RING_SRC,
    EMITTER_DRAW_SIZE,
    EMITTER_BARREL_DRAW_SIZE,
    EMITTER_RING_DRAW_SIZE,
    EMITTER_PORT_OFFSET_Y,
    AIM_GUIDE_NODE_SRCS,
    EMITTER_MUZZLE_FLASH_SRCS,
    EMITTER_CHARGING_SRCS,
    BG_MAIN_CANVAS_SRC,
    BG_EMITTER_ZONE_SRC,
    BG_COMBAT_TABLE_SRC,
    BG_COMBAT_EMITTER_ZONE_SRC,
    COMBAT_WALL_LEFT_SRC,
    COMBAT_WALL_RIGHT_SRC,
    COMBAT_WALL_TOP_SRC,
    COMBAT_DEFEAT_LINE_SRC,
    getAmmoIconSrc,
    getAttributeIconSrcByKey,
} from './bitmap_icons.js';
import { getAmmoReadabilityProfile } from './utils/ammo_readability.js';
import { pxDrawBackground, pxDrawCombatWalls, pxDrawDefeatLine } from './pixel/world_render.js';
import { drawPixelText } from './pixel/pixel_font.js';
import { ammoRamp, pxDrawLauncher } from './pixel/launcher_render.js';
import { pxDrawBall, drawBallChargeAura } from './pixel/board_render.js';
import { drawUnifiedOrb, resolveMarbleTier, MARBLE_TIER_SPEC } from './render/marble_craft_renderer.js';

export const render_system = {
/**
     * [RENDER] 清理画布并绘制背景色。
     */
    render_clearCanvas() {
        // [像素风] 场景层整体换成程序化像素场景（docs/design/pixel_art_mode.md）
        if (this.pixelArtMode) {
            pxDrawBackground(this, this.ctx);
            return;
        }
        this.ctx.clearRect(0, 0, this.width, this.height);
        this.ctx.fillStyle = CONFIG.colors.bg;
        this.ctx.fillRect(0, 0, this.width, this.height);
        // 主底图位图；战斗阶段使用更明确的反弹墙场地，其他阶段保留原共用底图。
        const bgMain = getUiBitmap(this.phase === 'combat' ? BG_COMBAT_TABLE_SRC : BG_MAIN_CANVAS_SRC);
        if (bgMain) {
            this.ctx.save();
            this.ctx.globalAlpha = 0.85;
            this.ctx.drawImage(bgMain, 0, 0, this.width, this.height);
            this.ctx.restore();
        }
        // 发射器区域（底部 220px 高的炼金台层），仅在战斗 / 研磨阶段叠加
        if (this.phase === 'combat' || this.phase === 'gathering') {
            const bgEmitter = getUiBitmap(this.phase === 'combat' ? BG_COMBAT_EMITTER_ZONE_SRC : BG_EMITTER_ZONE_SRC);
            if (bgEmitter) {
                const zoneH = Math.min(220, this.height * 0.24);
                const scale = Math.max(this.width / bgEmitter.width, zoneH / bgEmitter.height);
                const drawW = bgEmitter.width * scale;
                const drawH = bgEmitter.height * scale;
                const drawX = (this.width - drawW) / 2;
                const drawY = this.height - zoneH + (zoneH - drawH) / 2;
                this.ctx.save();
                this.ctx.beginPath();
                this.ctx.rect(0, this.height - zoneH, this.width, zoneH);
                this.ctx.clip();
                this.ctx.globalAlpha = 0.9;
                this.ctx.drawImage(bgEmitter, drawX, drawY, drawW, drawH);
                this.ctx.restore();
            }
        }
    },

/**
     * [RENDER] 绘制背景网格。
     */
    render_background() {
        if (this.pixelArtMode) return; // 像素背景已含石板网格
        this.ctx.save();
        const gridSpacing = 40;
        const tiltX = -this.boardTilt.current.x * 15; 
        const tiltY = this.boardTilt.current.y * 10;
        
        this.ctx.strokeStyle = 'rgba(71, 85, 105, 0.15)'; 
        this.ctx.lineWidth = 1;

        for (let x = (tiltX % gridSpacing); x < this.width; x += gridSpacing) {
            this.ctx.beginPath(); this.ctx.moveTo(x, 0); this.ctx.lineTo(x, this.height); this.ctx.stroke();
        }
        for (let y = (tiltY % gridSpacing); y < this.height; y += gridSpacing) {
            this.ctx.beginPath(); this.ctx.moveTo(0, y); this.ctx.lineTo(this.width, y); this.ctx.stroke();
        }
        this.ctx.restore();
    },

    /**
     * [RENDER] 绘制战斗可反弹边界墙。
     * 位图未加载时保留旧渐变线条 fallback，避免资产加载失败时丢失碰撞边界提示。
     */
    render_combat_walls(ctx, wallLeftX, wallRightX, wallTopY) {
        if (this.pixelArtMode) {
            pxDrawCombatWalls(this, ctx, wallLeftX, wallRightX, wallTopY);
            this.render_refineGroundEffects?.(ctx);
            return;
        }
        const wallH = Math.max(0, this.height - wallTopY);
        const leftImg = getUiBitmap(COMBAT_WALL_LEFT_SRC);
        const rightImg = getUiBitmap(COMBAT_WALL_RIGHT_SRC);
        const topImg = getUiBitmap(COMBAT_WALL_TOP_SRC);
        const wallW = Math.min(48, Math.max(28, (wallRightX - wallLeftX) * 0.055));
        const topH = Math.min(64, Math.max(42, this.enemyHeight * 0.72));
        const leftArtX = wallLeftX - wallW;
        const rightArtX = wallRightX;
        const topArtX = wallLeftX - wallW;
        const topArtW = (wallRightX - wallLeftX) + wallW * 2;
        const topArtY = wallTopY - topH;
        const hasWallArt = leftImg && rightImg && topImg;

        ctx.save();
        if (hasWallArt) {
            // @perf-impact: Combat wall V2 art adds up to three static drawImage calls per combat frame; no particles, gradients, or dynamic bitmap generation.
            ctx.globalAlpha = 0.9;
            // Keep decorative wall thickness outside the physics arena so enemies never overlap the art frame.
            ctx.drawImage(leftImg, leftArtX, wallTopY, wallW, wallH);
            ctx.drawImage(rightImg, rightArtX, wallTopY, wallW, wallH);
            ctx.drawImage(topImg, topArtX, topArtY, topArtW, topH);

            ctx.globalAlpha = 1;
            ctx.strokeStyle = 'rgba(148, 226, 232, 0.58)';
            ctx.lineWidth = 1.25;
            ctx.shadowColor = '#38bdf8';
            ctx.shadowBlur = _sb(8);
            ctx.beginPath();
            ctx.moveTo(wallLeftX, wallTopY);
            ctx.lineTo(wallLeftX, this.height);
            ctx.moveTo(wallRightX, wallTopY);
            ctx.lineTo(wallRightX, this.height);
            ctx.moveTo(wallLeftX, wallTopY);
            ctx.lineTo(wallRightX, wallTopY);
            ctx.stroke();
            ctx.restore();
            this.render_refineGroundEffects?.(ctx);
            return;
        }

        const fallbackWallW = Math.min(20, wallW);
        const wallGradLeft = ctx.createLinearGradient(wallLeftX - fallbackWallW, 0, wallLeftX, 0);
        wallGradLeft.addColorStop(0, 'rgba(56, 189, 248, 0.25)');
        wallGradLeft.addColorStop(0.3, 'rgba(148, 163, 184, 0.1)');
        wallGradLeft.addColorStop(1, 'rgba(148, 163, 184, 0)');
        ctx.fillStyle = wallGradLeft;
        ctx.fillRect(wallLeftX - fallbackWallW, wallTopY, fallbackWallW, wallH);
        ctx.fillStyle = 'rgba(255, 255, 255, 0.3)';
        ctx.fillRect(wallLeftX - 1, wallTopY, 1, wallH);

        const wallGradRight = ctx.createLinearGradient(wallRightX + fallbackWallW, 0, wallRightX, 0);
        wallGradRight.addColorStop(0, 'rgba(56, 189, 248, 0.25)');
        wallGradRight.addColorStop(0.3, 'rgba(148, 163, 184, 0.1)');
        wallGradRight.addColorStop(1, 'rgba(148, 163, 184, 0)');
        ctx.fillStyle = wallGradRight;
        ctx.fillRect(wallRightX, wallTopY, fallbackWallW, wallH);
        ctx.fillStyle = 'rgba(255, 255, 255, 0.3)';
        ctx.fillRect(wallRightX, wallTopY, 1, wallH);

        ctx.strokeStyle = 'rgba(148, 163, 184, 0.4)';
        ctx.lineWidth = 2;
        ctx.shadowColor = '#38bdf8';
        ctx.shadowBlur = _sb(15);
        ctx.beginPath();
        ctx.moveTo(wallLeftX, wallTopY); ctx.lineTo(wallLeftX, this.height);
        ctx.moveTo(wallRightX, wallTopY); ctx.lineTo(wallRightX, this.height);
        ctx.moveTo(wallLeftX, wallTopY); ctx.lineTo(wallRightX, wallTopY);
        ctx.stroke();
        ctx.restore();
        this.render_refineGroundEffects?.(ctx);
    },

    /**
     * [RENDER] 绘制战斗失败警戒线 / 护盾防线。
     * @perf-impact: Combat defeat line uses one static bitmap strip plus fixed-count line/text draws; high/medium keep small gated glow and low uses flat strokes only.
     */
    render_combat_defeatLine(ctx) {
        if (this.pixelArtMode) {
            pxDrawDefeatLine(this, ctx);
            return;
        }
        if (!Number.isFinite(this.defeatLineY)) return;
        const lineY = this.defeatLineY - 2;
        const shield = this.playerShield || 0;
        const enemies = Array.isArray(this.enemies) ? this.enemies : [];
        const dangerRange = Math.max(58, (this.enemyHeight || 42) * 1.45);
        const isDanger = enemies.some(e => e && !e.dead && e.pos && (e.pos.y + (e.height || this.enemyHeight || 0) / 2) >= lineY - dangerRange);
        const quality = this.perfQualityLevel || 'high';
        const lineImg = getUiBitmap(COMBAT_DEFEAT_LINE_SRC);
        const alpha = shield > 0 ? 0.9 : (isDanger ? 0.76 : 0.38);
        const color = shield > 0 ? '#93c5fd' : (isDanger ? '#f87171' : '#fbbf24');
        const label = shield > 0 ? `防线屏障 ${shield}` : (isDanger ? '警戒线 危险' : '警戒线');

        ctx.save();
        if (lineImg) {
            ctx.globalAlpha = alpha;
            ctx.drawImage(lineImg, 0, lineY - 16, this.width, 32);
        } else {
            ctx.globalAlpha = alpha * 0.75;
            ctx.fillStyle = shield > 0 ? 'rgba(147, 197, 253, 0.14)' : (isDanger ? 'rgba(248, 113, 113, 0.16)' : 'rgba(251, 191, 36, 0.10)');
            ctx.fillRect(0, lineY - 10, this.width, 20);
        }

        ctx.globalAlpha = 1;
        ctx.strokeStyle = color;
        ctx.lineWidth = shield > 0 || isDanger ? 2.5 : 1.5;
        ctx.setLineDash(shield > 0 ? [14, 10] : [18, 12]);
        ctx.lineDashOffset = -((Date.now() / (isDanger ? 90 : 150)) % 30);
        if (quality !== 'low') {
            ctx.shadowColor = color;
            ctx.shadowBlur = _sb(isDanger ? 12 : 7);
        }
        ctx.beginPath();
        ctx.moveTo(0, lineY);
        ctx.lineTo(this.width, lineY);
        ctx.stroke();

        ctx.setLineDash([]);
        ctx.shadowBlur = 0;
        ctx.font = 'bold 11px sans-serif';
        ctx.textAlign = 'right';
        ctx.fillStyle = shield > 0 ? 'rgba(191, 219, 254, 0.96)' : (isDanger ? 'rgba(254, 202, 202, 0.96)' : 'rgba(253, 230, 138, 0.82)');
        ctx.fillText(label, this.width - 16, lineY - 14);
        ctx.restore();
    },

    render_windAnchors() {
        if (this.windAnchors && this.windAnchors.length > 0) {
            this.ctx.save();
            
            // 增强连线视觉：1.5倍宽度虚线 + 发光
            const linePulse = (Math.sin(Date.now() / 400) + 1) / 2;
            this.ctx.strokeStyle = 'rgba(52, 211, 153, ' + (0.5 + linePulse * 0.3) + ')';
            this.ctx.lineWidth = 3;
            this.ctx.setLineDash([8, 12]);
            this.ctx.shadowBlur = _sb(10 + linePulse * 5);
            this.ctx.shadowColor = '#34d399';
            
            // [属性特效]：在连线上方绘制微小的风纹粒子
            if (Math.random() > 0.8) {
                const a1 = this.windAnchors[Math.floor(Math.random() * this.windAnchors.length)];
                const a2 = this.windAnchors[Math.floor(Math.random() * this.windAnchors.length)];
                if (a1 !== a2) {
                    const lerp = Math.random();
                    const px = a1.x + (a2.x - a1.x) * lerp;
                    const py = a1.y + (a2.y - a1.y) * lerp;
                    this.spawn_createParticle(px, py, '#34d399', 'spark');
                }
            }
            
            // 连线
            if (this.windAnchors.length > 1) {
                this.ctx.beginPath();
                this.ctx.moveTo(this.windAnchors[0].x, this.windAnchors[0].y);
                for (let i = 1; i < this.windAnchors.length; i++) {
                    this.ctx.lineTo(this.windAnchors[i].x, this.windAnchors[i].y);
                }
                if (this.windAnchors.length >= 4) this.ctx.closePath();
                this.ctx.stroke();
            }
            
            // 添加粒子扩散动画（防止被敌人遮挡）
            this.windAnchors.forEach((a, idx) => {
                if (Math.random() < 0.1) { // 10%概率生成粒子
                    const angle = Math.random() * Math.PI * 2;
                    const radius = 5 + Math.random() * 10;
                    const px = a.x + Math.cos(angle) * radius;
                    const py = a.y + Math.sin(angle) * radius;
                    this.spawn_createParticle(px, py, '#34d399', 'spark');
                }
            });
            
            // 绘制锥点（增强视觉效果）
            this.windAnchors.forEach((a, idx) => {
                const pulse = (Math.sin(Date.now() / 200 + idx) + 1) / 2;
                
                // 绘制外圈发光
                this.ctx.save();
                this.ctx.globalAlpha = 0.3 + pulse * 0.3;
                this.ctx.fillStyle = '#34d399';
                this.ctx.shadowBlur = _sb(15 + pulse * 10);
                this.ctx.shadowColor = '#34d399';
                this.ctx.beginPath();
                this.ctx.arc(a.x, a.y, 8 + pulse * 4, 0, Math.PI * 2);
                this.ctx.fill();
                this.ctx.restore();
                
                // 绘制主体
                this.ctx.save();
                this.ctx.fillStyle = '#d1fae5';
                this.ctx.shadowBlur = _sb(10);
                this.ctx.shadowColor = '#34d399';
                this.ctx.beginPath();
                this.ctx.arc(a.x, a.y, 5, 0, Math.PI * 2);
                this.ctx.fill();
                
                // 绘制中心亮点
                this.ctx.fillStyle = '#ffffff';
                this.ctx.beginPath();
                this.ctx.arc(a.x, a.y, 2, 0, Math.PI * 2);
                this.ctx.fill();
                this.ctx.restore();
                
                // 编号 (1-4 / Ⅲ阶 1-6)，让玩家知道成阵进度
                this.ctx.save();
                this.ctx.fillStyle = (a.refineRank || 0) >= 3 ? '#fde047' : '#34d399';
                this.ctx.font = 'bold 12px Arial';
                this.ctx.shadowBlur = _sb(5);
                this.ctx.shadowColor = 'rgba(0,0,0,0.5)';
                this.ctx.fillText(idx + 1, a.x + 8, a.y - 8);
                this.ctx.restore();
            });
            this.ctx.restore();
        }
    },

    /**
     * [RENDER][Ver 13.1] 战场地面层超凡特效：scorchedCells（熔核焦土格框）
     * @perf-impact: 固定每格 <= 6 条轻量路径，禁重度 shadowBlur，low 档跳过内部裂纹。
     */
    render_refineGroundEffects(ctx) {
        if (!ctx) return;
        const cells = Array.isArray(this.scorchedCells) ? this.scorchedCells : [];
        if (cells.length === 0) return;

        const quality = this.perfQualityLevel || 'high';
        const now = Date.now();
        const pulse = (Math.sin(now / 260) + 1) * 0.5;
        const fallbackW = this.enemyWidth || 50;
        const fallbackH = this.enemyHeight || 50;

        ctx.save();
        ctx.shadowBlur = 0;
        for (const cell of cells) {
            if (!cell || (cell.turnsLeft || 0) <= 0) continue;
            const w = Math.max(16, (cell.width || fallbackW) - 4);
            const h = Math.max(16, (cell.height || fallbackH) - 4);
            const left = (cell.x || 0) - w * 0.5;
            const top = (cell.y || 0) - h * 0.5;

            // 灼热熔岩格底色
            ctx.fillStyle = `rgba(234, 88, 12, ${(0.18 + pulse * 0.1).toFixed(3)})`;
            ctx.beginPath();
            if (typeof ctx.roundRect === 'function') ctx.roundRect(left, top, w, h, 4);
            else ctx.rect(left, top, w, h);
            ctx.fill();

            // 熔岩外框
            ctx.strokeStyle = `rgba(251, 146, 60, ${(0.72 + pulse * 0.24).toFixed(3)})`;
            ctx.lineWidth = (cell.rank || 1) >= 2 ? 2.2 : 1.7;
            ctx.stroke();

            // 内部裂纹与四角焦纹（low 档跳过以保帧率）
            if (quality !== 'low') {
                ctx.strokeStyle = `rgba(253, 224, 71, ${(0.42 + pulse * 0.28).toFixed(3)})`;
                ctx.lineWidth = 1.1;
                ctx.beginPath();
                ctx.moveTo(left + w * 0.22, top + h * 0.28);
                ctx.lineTo(left + w * 0.48, top + h * 0.52);
                ctx.lineTo(left + w * 0.78, top + h * 0.36);
                ctx.moveTo(left + w * 0.48, top + h * 0.52);
                ctx.lineTo(left + w * 0.62, top + h * 0.8);
                ctx.stroke();
            }

            // 回合角标
            ctx.fillStyle = '#fef08a';
            ctx.font = 'bold 10px sans-serif';
            ctx.textAlign = 'right';
            ctx.textBaseline = 'bottom';
            ctx.fillText(`🔥${cell.turnsLeft}`, left + w - 3, top + h - 2);
        }
        ctx.restore();
    },

    /**
     * [RENDER][Ver 13.1] 战场前景层超凡特效：
     *   1) icePillars（冰棺 Ⅱ 剔透冰棱柱路障）
     *   2) swordWalls（飞剑 Ⅱ 青白剑气光墙）
     *   3) lightningRods（磁暴 Ⅰ/Ⅱ 引雷针标与双针高压电网弧）
     *   4) vortex（疾风 Ⅱ/Ⅲ 格位安全聚怪气旋拉扯线）
     * @perf-impact: 严守画质性能预算，全程零重度 shadowBlur 泄漏，全部状态封闭在 save/restore 内。
     */
    render_refineOverlayEffects(ctx) {
        if (!ctx) return;
        const quality = this.perfQualityLevel || 'high';
        const now = Date.now();
        const pulse = (Math.sin(now / 220) + 1) * 0.5;
        const fallbackW = this.enemyWidth || 50;
        const fallbackH = this.enemyHeight || 50;

        // ─── 1. 🧊 icePillars（剔透冰棱柱路障） ─────────────────────────────
        const pillars = Array.isArray(this.icePillars)
            ? this.icePillars.filter(p => p && p.active !== false && (p.turnsLeft || 0) > 0)
            : [];
        if (pillars.length > 0) {
            ctx.save();
            ctx.shadowBlur = 0;
            for (const p of pillars) {
                const w = Math.max(18, (p.width || fallbackW) * 0.84);
                const h = Math.max(18, (p.height || fallbackH) * 0.84);
                const cx = p.x || 0;
                const cy = p.y || 0;
                const hw = w * 0.5;
                const hh = h * 0.5;

                // 冰棱柱六边形外轮廓
                ctx.beginPath();
                ctx.moveTo(cx, cy - hh);
                ctx.lineTo(cx + hw * 0.88, cy - hh * 0.45);
                ctx.lineTo(cx + hw * 0.94, cy + hh * 0.55);
                ctx.lineTo(cx, cy + hh);
                ctx.lineTo(cx - hw * 0.94, cy + hh * 0.55);
                ctx.lineTo(cx - hw * 0.88, cy - hh * 0.45);
                ctx.closePath();

                ctx.fillStyle = `rgba(103, 232, 249, ${(0.34 + pulse * 0.12).toFixed(3)})`;
                ctx.fill();
                ctx.strokeStyle = '#bae6fd';
                ctx.lineWidth = 2;
                ctx.stroke();

                // 晶体亮面与斜向高光
                if (quality !== 'low') {
                    ctx.beginPath();
                    ctx.moveTo(cx, cy - hh);
                    ctx.lineTo(cx + hw * 0.88, cy - hh * 0.45);
                    ctx.lineTo(cx, cy + hh * 0.08);
                    ctx.lineTo(cx - hw * 0.88, cy - hh * 0.45);
                    ctx.closePath();
                    ctx.fillStyle = 'rgba(224, 242, 254, 0.42)';
                    ctx.fill();

                    ctx.strokeStyle = 'rgba(255, 255, 255, 0.78)';
                    ctx.lineWidth = 1.3;
                    ctx.beginPath();
                    ctx.moveTo(cx - hw * 0.42, cy - hh * 0.25);
                    ctx.lineTo(cx + hw * 0.28, cy + hh * 0.42);
                    ctx.stroke();
                }

                // 路障回合数徽标
                ctx.fillStyle = '#e0f2fe';
                ctx.font = 'bold 10px sans-serif';
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                ctx.fillText(`🧊${p.turnsLeft}`, cx, cy + hh * 0.52);
            }
            ctx.restore();
        }

        // ─── 2. ⚔️ swordWalls（青白剑气光墙） ───────────────────────────────
        const walls = Array.isArray(this.swordWalls)
            ? this.swordWalls.filter(w => w && w.active !== false && ((w.remaining ?? w.life ?? 0) > 0))
            : [];
        if (walls.length > 0) {
            ctx.save();
            ctx.shadowBlur = 0;
            ctx.lineCap = 'round';
            for (const wall of walls) {
                const rem = Number(wall.remaining ?? wall.life ?? 0);
                const dur = Math.max(0.1, Number(wall.duration ?? wall.maxLife ?? 1.2));
                const alpha = Math.max(0.18, Math.min(1, rem / dur));

                // 外层青色剑气光带
                ctx.strokeStyle = `rgba(56, 189, 248, ${(0.32 * alpha).toFixed(3)})`;
                ctx.lineWidth = 10;
                ctx.beginPath();
                ctx.moveTo(wall.x1, wall.y1);
                ctx.lineTo(wall.x2, wall.y2);
                ctx.stroke();

                // 中层亮青剑幕
                ctx.strokeStyle = `rgba(125, 211, 252, ${(0.76 * alpha).toFixed(3)})`;
                ctx.lineWidth = 4;
                ctx.beginPath();
                ctx.moveTo(wall.x1, wall.y1);
                ctx.lineTo(wall.x2, wall.y2);
                ctx.stroke();

                // 纯白锋刃核心
                ctx.strokeStyle = `rgba(240, 249, 255, ${(0.95 * alpha).toFixed(3)})`;
                ctx.lineWidth = 1.6;
                ctx.beginPath();
                ctx.moveTo(wall.x1, wall.y1);
                ctx.lineTo(wall.x2, wall.y2);
                ctx.stroke();

                // 流动剑气刻痕（low 档省略）
                if (quality !== 'low') {
                    const dx = wall.x2 - wall.x1;
                    const dy = wall.y2 - wall.y1;
                    const len = Math.max(1, Math.hypot(dx, dy));
                    const nx = -dy / len;
                    const ny = dx / len;
                    const phase = (now / 180) % 1;
                    ctx.strokeStyle = `rgba(224, 242, 254, ${(0.7 * alpha).toFixed(3)})`;
                    ctx.lineWidth = 1.3;
                    for (let k = 0; k < 3; k++) {
                        const t = (k / 3 + phase) % 1;
                        const px = wall.x1 + dx * t;
                        const py = wall.y1 + dy * t;
                        ctx.beginPath();
                        ctx.moveTo(px + nx * 6, py + ny * 6);
                        ctx.lineTo(px - nx * 6, py - ny * 6);
                        ctx.stroke();
                    }
                }
            }
            ctx.restore();
        }

        // ─── 3. 🌩️ lightningRods（引雷针标与双针高压电网弧） ──────────────────
        const rodEnemies = (this.enemies || []).filter(e => e && e.active && e.pos && (e._lightningRodTurns || 0) > 0);
        const rodNodes = rodEnemies.length > 0
            ? rodEnemies.map(e => ({
                x: e.pos.x,
                y: e.pos.y,
                w: e.width || fallbackW,
                h: e.height || fallbackH,
                turnsLeft: e._lightningRodTurns || 1,
                rank: e._lightningRodRank || 1,
            }))
            : (Array.isArray(this.lightningRods) ? this.lightningRods.filter(r => r && (r.turnsLeft || 0) > 0).map(r => ({
                x: r.enemy?.pos?.x ?? r.x ?? 0,
                y: r.enemy?.pos?.y ?? r.y ?? 0,
                w: r.enemy?.width || fallbackW,
                h: r.enemy?.height || fallbackH,
                turnsLeft: r.turnsLeft || 1,
                rank: r.rank || 1,
            })) : []);

        if (rodNodes.length > 0) {
            ctx.save();
            ctx.shadowBlur = 0;
            // A. 双引雷针高压电网弧（至少 2 针且含 Ⅱ 阶以上）
            if (rodNodes.length >= 2 && rodNodes.some(r => (r.rank || 1) >= 2)) {
                const segs = quality === 'low' ? 4 : 7;
                for (let i = 0; i < rodNodes.length; i++) {
                    for (let j = i + 1; j < rodNodes.length; j++) {
                        const a = rodNodes[i];
                        const b = rodNodes[j];
                        const dx = b.x - a.x;
                        const dy = b.y - a.y;
                        const len = Math.max(1, Math.hypot(dx, dy));
                        const nx = -dy / len;
                        const ny = dx / len;
                        const pts = [{ x: a.x, y: a.y }];
                        for (let s = 1; s < segs; s++) {
                            const t = s / segs;
                            const jitter = Math.sin(now * 0.032 + s * 2.7 + i * 1.9 + j) * 7.5;
                            pts.push({ x: a.x + dx * t + nx * jitter, y: a.y + dy * t + ny * jitter });
                        }
                        pts.push({ x: b.x, y: b.y });

                        ctx.strokeStyle = 'rgba(192, 132, 252, 0.72)';
                        ctx.lineWidth = 3.5;
                        ctx.beginPath();
                        pts.forEach((pt, idx) => (idx === 0 ? ctx.moveTo(pt.x, pt.y) : ctx.lineTo(pt.x, pt.y)));
                        ctx.stroke();

                        ctx.strokeStyle = '#fef9c3';
                        ctx.lineWidth = 1.3;
                        ctx.beginPath();
                        pts.forEach((pt, idx) => (idx === 0 ? ctx.moveTo(pt.x, pt.y) : ctx.lineTo(pt.x, pt.y)));
                        ctx.stroke();
                    }
                }
            }

            // B. 单体引雷针头顶标与电环
            for (const r of rodNodes) {
                const topY = r.y - r.h * 0.5 - 6;
                ctx.strokeStyle = `rgba(250, 204, 21, ${(0.55 + pulse * 0.35).toFixed(3)})`;
                ctx.lineWidth = 1.6;
                ctx.beginPath();
                ctx.arc(r.x, r.y, Math.max(r.w, r.h) * 0.48 + pulse * 2.5, 0, Math.PI * 2);
                ctx.stroke();

                // 垂直避雷针尖与标识
                ctx.strokeStyle = '#fde047';
                ctx.lineWidth = 2;
                ctx.beginPath();
                ctx.moveTo(r.x, topY + 4);
                ctx.lineTo(r.x, topY - 10);
                ctx.moveTo(r.x - 4, topY - 6);
                ctx.lineTo(r.x, topY - 11);
                ctx.lineTo(r.x + 4, topY - 6);
                ctx.stroke();

                ctx.fillStyle = '#fef08a';
                ctx.font = 'bold 10px sans-serif';
                ctx.textAlign = 'center';
                ctx.textBaseline = 'bottom';
                ctx.fillText(`⚡${r.turnsLeft}`, r.x + 12, topY + 2);
            }
            ctx.restore();
        }

        // ─── 4. 🌪️ vortex（疾风 Ⅱ/Ⅲ 气旋拉扯线） ────────────────────────────
        const activeVortices = [];
        for (const m of (this.activeWindMatrices || [])) {
            if (m && m.active && m.vortex && !m.vortex.committed) activeVortices.push(m.vortex);
        }
        for (const bc of (this.butterflyCircles || [])) {
            if (bc && bc.active && bc.vortex && !bc.vortex.committed) activeVortices.push(bc.vortex);
        }
        if (activeVortices.length > 0) {
            ctx.save();
            ctx.shadowBlur = 0;
            const rot = (now / 260) % (Math.PI * 2);
            for (const v of activeVortices) {
                // 中心气旋收缩虚线环
                ctx.strokeStyle = 'rgba(52, 211, 153, 0.58)';
                ctx.lineWidth = 1.8;
                ctx.setLineDash([8, 8]);
                ctx.beginPath();
                ctx.arc(v.cx, v.cy, Math.max(20, (v.radius || 110) * (0.42 - pulse * 0.08)), rot, rot + Math.PI * 1.75);
                ctx.stroke();
                ctx.setLineDash([]);

                // 每个被吸附 1×1 敌军至风眼的弯曲拉扯气旋线
                const entries = v.slots instanceof Map ? Array.from(v.slots.keys()) : (v.enemies || []);
                for (const enemy of entries) {
                    if (!enemy || !enemy.active || !enemy.pos) continue;
                    const ex = enemy.pos.x + (Number(enemy._vortexPullX) || 0);
                    const ey = enemy.pos.y + (Number(enemy._vortexPullY) || 0);
                    const mx = (ex + v.cx) * 0.5;
                    const my = (ey + v.cy) * 0.5;
                    const dx = v.cx - ex;
                    const dy = v.cy - ey;
                    const bend = 0.24;
                    const cpx = mx - dy * bend;
                    const cpy = my + dx * bend;

                    ctx.strokeStyle = 'rgba(110, 231, 183, 0.72)';
                    ctx.lineWidth = 1.8;
                    ctx.beginPath();
                    ctx.moveTo(ex, ey);
                    ctx.quadraticCurveTo(cpx, cpy, v.cx, v.cy);
                    ctx.stroke();

                    if (quality !== 'low') {
                        ctx.fillStyle = '#d1fae5';
                        ctx.beginPath();
                        ctx.arc(cpx * 0.5 + v.cx * 0.5, cpy * 0.5 + v.cy * 0.5, 2.2, 0, Math.PI * 2);
                        ctx.fill();
                    }
                }
            }
            ctx.restore();
        }
    },

/**
     * [RENDER] 绘制风属性法阵激活特效（预兆/咏唱阶段）
     * @description 根据阵法类型（风道/旋风/爆破）显示不同的视觉预兆效果
     * @param {object} matrix - 法阵实例对象
     */
    /**
     * [VISUAL] 绘制蝴蝶法阵的路径波预览 (内部渲染版)
     */
    render_butterflyPathWave(ctx, anchors, center, progress) {
        ctx.save();
        const alpha = 0.3 + progress * 0.5;
        ctx.strokeStyle = `rgba(52, 211, 153, ${alpha})`;
        ctx.lineWidth = 2 + progress * 2;
        ctx.setLineDash([10, 10]);
        anchors.forEach((a, i) => {
            ctx.beginPath();
            ctx.moveTo(a.x, a.y);
            ctx.lineTo(center.x, center.y);
            ctx.stroke();
            const segments = 8;
            const offset = (Date.now() / 150) % 1;
            for(let j=0; j<segments; j++) {
                const t = (j / segments + offset) % 1;
                const px = a.x + (center.x - a.x) * t;
                const py = a.y + (center.y - a.y) * t;
                ctx.fillStyle = "#fff";
                ctx.beginPath();
                ctx.arc(px, py, 1.5 + progress * 2, 0, Math.PI * 2);
                ctx.fill();
            }
        });
        ctx.restore();
    },

    render_singleWindMatrix(matrix) {
        // @section:wind_matrix_init - 初始化进度参数并生成风属粒子特效
        if (!matrix || !matrix.active) return;
        const { timer, maxTimer, rect, type, anchors, tunnelVector } = matrix;
        const t = 1 - (timer / maxTimer);
        const progress = t === 0 ? 0 : Math.pow(2, 10 * t - 10);
        const ctx = this.ctx;
        const time = Date.now();
        this.spawn_windSkillParticles(type, rect, progress);
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        ctx.beginPath();
        ctx.moveTo(anchors[0].x, anchors[0].y);
        anchors.forEach(a => {
            const shakeX = (Math.random() - 0.5) * (3 + progress * 5);
            const shakeY = (Math.random() - 0.5) * (3 + progress * 5);
            ctx.lineTo(a.x + shakeX, a.y + shakeY);
        });
        ctx.closePath();
        const flash = Math.sin(time / 20) > 0;
        ctx.strokeStyle = flash ? "#fff" : "#34d399";
        ctx.lineWidth = 2;
        ctx.shadowBlur = _sb(20 * progress);
        ctx.shadowColor = "#34d399";
        ctx.stroke();
        // @section:wind_matrix_tunnel - 隧道型风阵：渐变光带 + 方向箭头动画
        if (type === "tunnel") {
            const isHorizontal = rect.w > rect.h;
            const centerX = rect.x + rect.w/2;
            const centerY = rect.y + rect.h/2;
            ctx.beginPath();
            let grad;
            if (isHorizontal) {
                grad = ctx.createLinearGradient(0, centerY - rect.h/2, 0, centerY + rect.h/2);
                ctx.moveTo(rect.x, centerY);
                ctx.lineTo(rect.x + rect.w, centerY);
            } else {
                grad = ctx.createLinearGradient(centerX - rect.w/2, 0, centerX + rect.w/2, 0);
                ctx.moveTo(centerX, rect.y);
                ctx.lineTo(centerX, rect.y + rect.h);
            }
            grad.addColorStop(0, "rgba(52, 211, 153, 0)");
            grad.addColorStop(0.5, "rgba(52, 211, 153, 0.2)");
            grad.addColorStop(1, "rgba(52, 211, 153, 0)");
            ctx.strokeStyle = grad;
            ctx.lineWidth = isHorizontal ? rect.h : rect.w;
            ctx.stroke();
            const arrowCount = 8;
            const arrowSize = 20 + progress * 10;
            const arrowAlpha = 0.4 + progress * 0.6;
            ctx.fillStyle = `rgba(255, 255, 255, ${arrowAlpha})`;
            ctx.strokeStyle = `rgba(52, 211, 153, ${arrowAlpha})`;
            ctx.lineWidth = 2;
            for(let k=0; k<arrowCount; k++) {
                const arrowPos = ((time / 300) + k/arrowCount) % 1;
                ctx.beginPath();
                if (isHorizontal) {
                    const ax = rect.x + arrowPos * rect.w;
                    const ay = centerY;
                    ctx.moveTo(ax - arrowSize, ay - arrowSize/2);
                    ctx.lineTo(ax, ay);
                    ctx.lineTo(ax - arrowSize, ay + arrowSize/2);
                } else {
                    const ax = centerX;
                    const ay = rect.y + arrowPos * rect.h;
                    ctx.moveTo(ax - arrowSize/2, ay - arrowSize);
                    ctx.lineTo(ax, ay + arrowSize/2);
                    ctx.lineTo(ax + arrowSize/2, ay - arrowSize);
                }
                ctx.stroke();
            }
        // @section:wind_matrix_bowtie - 蝴蝶结形风阵：蝴蝶路径波局线动画
        } else if (this.isBowtieShape(anchors)) {
            const intersection = this.getLineIntersectionPoint(anchors[0], anchors[2], anchors[1], anchors[3]);
            if (intersection) {
                this.render_butterflyPathWave(ctx, anchors, intersection, progress);
            }
        // @section:wind_matrix_cyclone - 旋风型风阵：高速切割刃 + 逆向符文环动画
        } else if (type === 'cyclone') {
            // === 旋风：绞肉机法阵 (Shredder Circle) ===
            const cx = rect.x + rect.w / 2;
            const cy = rect.y + rect.h / 2;
            const maxR = Math.min(rect.w, rect.h) * 0.45;
            
            ctx.translate(cx, cy);

            // 1. 暴风眼：核心高亮，且剧烈震动
            const shake = (Math.random() - 0.5) * 5 * progress;
            ctx.beginPath();
            ctx.arc(shake, shake, maxR * 0.2, 0, Math.PI * 2);
            ctx.fillStyle = '#fff'; // 纯白核心
            ctx.shadowBlur = _sb(30);
            ctx.shadowColor = '#fff';
            ctx.fill();
            
            // 2. 内层：高速切割刃 (顺时针)
            ctx.save();
            ctx.rotate(time / 50); // 极速旋转
            ctx.beginPath();
            const bladeCount = 6;
            for(let i=0; i<bladeCount; i++) {
                const angle = (i / bladeCount) * Math.PI * 2;
                const r = maxR * 0.6;
                ctx.moveTo(Math.cos(angle)*r, Math.sin(angle)*r);
                ctx.quadraticCurveTo(
                    Math.cos(angle + 0.3) * r * 1.5, 
                    Math.sin(angle + 0.3) * r * 1.5, 
                    Math.cos(angle + 0.6) * r * 0.8, 
                    Math.sin(angle + 0.6) * r * 0.8
                );
            }
            ctx.strokeStyle = '#6ee7b7';
            ctx.lineWidth = 3;
            ctx.stroke();
            ctx.fillStyle = 'rgba(52, 211, 153, 0.3)';
            ctx.fill();
            ctx.restore();

            // 3. 外层：逆向符文环 (产生视觉撕裂感)
            ctx.save();
            ctx.rotate(-time / 100); 
            ctx.beginPath();
            ctx.arc(0, 0, maxR * 0.9, 0, Math.PI * 2);
            ctx.strokeStyle = `rgba(255, 255, 255, ${0.5 + progress * 0.5})`;
            ctx.lineWidth = 2;
            ctx.setLineDash([20, 30]); 
            ctx.stroke();
            
            for(let j=0; j<4; j++) {
                ctx.rotate(Math.PI / 2);
                ctx.beginPath();
                ctx.moveTo(maxR * 0.9, -5);
                ctx.lineTo(maxR * 1.2, 0); 
                ctx.lineTo(maxR * 0.9, 5);
                ctx.fillStyle = '#fff';
                ctx.fill();
            }
            ctx.restore();

            // 文字提示
            ctx.fillStyle = `rgba(255,255,255, ${progress})`;
            ctx.font = "bold 20px Cinzel";
            ctx.textAlign = "center";
            ctx.fillText("SHREDDER", 0, 0);

        } else {
            // 爆破：取消矩形闪烁，仅保留文字提示
            
            // 文字提示
            ctx.fillStyle = `rgba(255,255,255, ${progress})`;
            ctx.font = "bold 20px Cinzel";
            ctx.textAlign = "center";
            ctx.fillText("BURST", rect.x + rect.w/2, rect.y + rect.h/2);
        }

        ctx.restore();
    },

/**
     * [RENDER] 绘制并更新全局浮动文字。
     * @param {number} timeScale - 时间缩放系数。
     */
    render_floatingTexts(timeScale) {
        for (let i = this.floatingTexts.length - 1; i >= 0; i--) {
            const floatingText = this.floatingTexts[i];
            floatingText.update(timeScale);
            floatingText.draw(this.ctx);
            if (floatingText.life <= 0) {
                const owner = floatingText._floatingDamageOwner;
                if (owner && this._floatingDamageTextsByEnemy && this._floatingDamageTextsByEnemy.get(owner) === floatingText) {
                    this._floatingDamageTextsByEnemy.delete(owner);
                }
                if (floatingText._pixi) { floatingText_pixiDestroy(floatingText._pixi); floatingText._pixi = null; }
                this.floatingTexts.splice(i, 1);
            }
        }
    },

/**
     * @method drawLauncherOrbitals
     * @description ??????????/??????????????????????????
     */
    render_combat_launcherOrbitals() {
        // Retired for the V3/V4 emitter art pass. Kept as a no-op for legacy callers.
    },
    /**
     * [RENDER] Draws generated aim guide node art with a flat fallback while the asset is loading.
     * @perf-impact: Aim guide nodes are fixed-size generated bitmap sprites; no particles, gradients, or new performance budgets.
     */
    render_combat_aimGuideNode(ctx, x, y, kind = 'wall', size = 18, alpha = 0.9) {
        if (this.pixelArtMode) {
            // 像素标记：起点青、反弹白、命中敌人黄、终点黄铜；3×3 + 1px 墨线
            const color = kind === 'origin' ? '#3ec6cc' : (kind === 'enemy' ? '#f8e34a' : (kind === 'endpoint' ? '#d29c2a' : '#d4dae0'));
            const m = ctx.getTransform();
            const bx = Math.round(m.a * x + m.c * y + m.e);
            const by = Math.round(m.b * x + m.d * y + m.f);
            ctx.save();
            ctx.setTransform(1, 0, 0, 1, 0, 0);
            ctx.globalAlpha = alpha;
            ctx.fillStyle = '#07060c';
            ctx.fillRect(bx - 2, by - 2, 5, 5);
            ctx.fillStyle = color;
            ctx.fillRect(bx - 1, by - 1, 3, 3);
            ctx.restore();
            return;
        }
        const src = AIM_GUIDE_NODE_SRCS[kind] || AIM_GUIDE_NODE_SRCS.wall;
        const img = getUiBitmap(src);
        ctx.save();
        ctx.globalAlpha = alpha;
        if (img) {
            ctx.drawImage(img, x - size / 2, y - size / 2, size, size);
        } else {
            ctx.fillStyle = kind === 'enemy' ? 'rgba(250, 204, 21, 0.92)' : 'rgba(255, 255, 255, 0.78)';
            ctx.beginPath();
            ctx.arc(x, y, size * 0.18, 0, Math.PI * 2);
            ctx.fill();
        }
        ctx.restore();
    },
/**
     * [RENDER] 绘制发射器的下一发可读性信号：左屏读数、中央弹仓、底部装填格和连射能量条。
     * @perf-impact: 发射器下一发信号 - 每帧固定绘制 6 个装填格、5 段连射能量条和少量文本；low 档关闭 shadowBlur。
     */
    render_combat_launcherSignal(ctx, cx, cy, portX, portY, recipe, visual = {}) {
        if (!recipe) return;
        // 像素炮体自行绘制装填信号。
        if (this.pixelArtMode) return;
        // Current-ammo readout lives on the launcher; the left wing starts at ammoQueue[1].
        const profile = getAmmoReadabilityProfile(recipe);
        const quality = this.perfQualityLevel || 'high';
        const glowFx = quality !== 'low';
        const accent = profile.primary.color || '#fbbf24';
        const time = Date.now();
        const pulse = (Math.sin(time / 260) + 1) / 2;
        ctx.save();
        ctx.translate(cx, cy);

        // @perf-impact: launcher readout UI uses fixed-count path/text/image draws; high/medium keep lightweight glow, low disables shadowBlur.
        const bodyScale = EMITTER_DRAW_SIZE / 128;
        const chargeProgress = Math.max(0, Math.min(1, visual.chargeProgress || 0));
        const reloadProgress = Math.max(0, Math.min(1, visual.reloadProgress || 0));
        const recoilY = visual.isReloading ? Math.sin(reloadProgress * Math.PI) * 4 * bodyScale : 0;
        // [reload-reveal] 发射后下一发弹药信息的“装填成形”进度：reloadProgress 0→1 期间
        // 整组信号（读数 / 弹仓 / 弹药本体）随之淡入，而不是瞬间出现。easeOutCubic 让收尾更顺。
        const revealT = visual.isReloading
            ? (1 - Math.pow(1 - reloadProgress, 3))
            : 1;
        const chamberX = 0;
        const chamberY = recoilY;
        const magazine = {
            y: 42.7 * bodyScale + recoilY,
            centers: [-32.5, -22, -11, 0, 11, 22].map(x => x * bodyScale),
        };
        const damageReadout = {
            x: -44.3 * bodyScale,
            y: 10.5 * bodyScale + recoilY,
        };
        const burstReadout = {
            x: 38.5 * bodyScale,
            cellTopY: -17.5 * bodyScale + recoilY,
            labelY: 33 * bodyScale + recoilY,
        };

        const drawDamageReadout = () => {
            ctx.save();
            ctx.globalAlpha *= revealT;
            const value = String(profile.damage);
            const maxValueWidth = 25 * bodyScale;
            let valueSize = 11.2 * bodyScale;
            ctx.translate(damageReadout.x, damageReadout.y);
            ctx.rotate(-Math.PI / 2);
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillStyle = 'rgba(103, 232, 249, 0.82)';
            ctx.font = `bold ${5.2 * bodyScale}px Cinzel`;
            ctx.fillText('DMG', 0, -6.4 * bodyScale);
            ctx.fillStyle = '#f8fafc';
            do {
                ctx.font = `bold ${valueSize}px Cinzel`;
                if (ctx.measureText(value).width <= maxValueWidth || valueSize <= 5.8 * bodyScale) break;
                valueSize -= 0.5 * bodyScale;
            } while (true);
            if (glowFx) {
                ctx.shadowColor = accent;
                ctx.shadowBlur = _sb(5 + pulse * 4);
            }
            ctx.fillText(value, 0, 4.5 * bodyScale);
            ctx.restore();
        };

        const drawBurstReadout = () => {
            ctx.save();
            ctx.globalAlpha = 0.96 * revealT;
            const maxCells = 6;
            const activeCells = Math.max(1, Math.min(maxCells, Math.round(profile.multicastCount || 1)));
            const cellW = 9.6 * bodyScale;
            const cellH = 6.2 * bodyScale;
            const cellStep = 7.4 * bodyScale;
            const cellX = burstReadout.x - 2.2 * bodyScale;
            const tubeTop = burstReadout.cellTopY - cellH * 0.74;
            const tubeH = (maxCells - 1) * cellStep + cellH * 1.48;
            ctx.beginPath();
            ctx.roundRect(cellX - cellW * 0.94, tubeTop, cellW * 1.88, tubeH, 3.4 * bodyScale);
            ctx.fillStyle = 'rgba(3, 7, 18, 0.68)';
            ctx.fill();
            for (let i = 0; i < maxCells; i++) {
                const lit = i >= maxCells - activeCells;
                const y = burstReadout.cellTopY + i * cellStep;
                ctx.beginPath();
                ctx.roundRect(cellX - cellW / 2, y - cellH / 2, cellW, cellH, 2 * bodyScale);
                ctx.fillStyle = lit
                    ? `rgba(251, 191, 36, ${0.48 + pulse * 0.2})`
                    : 'rgba(3, 7, 18, 0.9)';
                if (glowFx && lit) {
                    ctx.shadowColor = '#f59e0b';
                    ctx.shadowBlur = _sb(3 + chargeProgress * 4 + pulse * 3);
                }
                ctx.fill();
                ctx.shadowBlur = 0;
                ctx.strokeStyle = lit
                    ? `rgba(254, 243, 199, ${0.26 + pulse * 0.18})`
                    : 'rgba(148, 163, 184, 0.18)';
                ctx.lineWidth = 0.55 * bodyScale;
                ctx.stroke();
            }
            ctx.fillStyle = '#fef3c7';
            ctx.font = `bold ${8.6 * bodyScale}px Cinzel`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            if (glowFx) {
                ctx.shadowColor = '#f59e0b';
                ctx.shadowBlur = _sb(3 + chargeProgress * 3 + pulse * 2);
            }
            ctx.fillText(`x${profile.multicastCount}`, burstReadout.x - 0.5 * bodyScale, burstReadout.labelY);
            ctx.shadowBlur = 0;
            ctx.restore();
        };

        const drawAttributeMagazine = () => {
            const attributeEntries = profile.entries.slice(0, 6);
            ctx.save();
            for (let i = 0; i < 6; i++) {
                const entry = attributeEntries[i];
                const x = magazine.centers[i];
                if (!entry) continue;
                const color = entry.color || accent;
                const smallIcon = getUiBitmap(getAttributeIconSrcByKey(entry.key));
                if (glowFx) {
                    ctx.shadowColor = color;
                    ctx.shadowBlur = _sb(4);
                }
                if (smallIcon) {
                    const iconSize = 13.2 * bodyScale;
                    ctx.globalAlpha = 0.96 * revealT;
                    ctx.drawImage(smallIcon, x - iconSize / 2, magazine.y - iconSize / 2, iconSize, iconSize);
                } else {
                    ctx.fillStyle = color;
                    ctx.globalAlpha = 0.92 * revealT;
                    ctx.beginPath();
                    ctx.arc(x, magazine.y, 4.2 * bodyScale, 0, Math.PI * 2);
                    ctx.fill();
                }
                ctx.shadowBlur = 0;
                ctx.globalAlpha = revealT;
                ctx.font = `bold ${7 * bodyScale}px Cinzel`;
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                const stackText = String(entry.value);
                const textY = magazine.y + 13.4 * bodyScale;
                ctx.lineWidth = 2.3 * bodyScale;
                ctx.strokeStyle = 'rgba(3, 7, 18, 0.92)';
                ctx.strokeText(stackText, x, textY);
                ctx.fillStyle = '#fef3c7';
                ctx.fillText(stackText, x, textY);
            }
            ctx.globalAlpha = 1;
            ctx.restore();
        };

        const drawLoadedProjectile = () => {
            const params = visual.params || Projectile.calculateVisualParams(recipe, false);
            const deformation = visual.deformation || { x: 1, y: 1 };
            const rotation = Number.isFinite(visual.previewRotation) ? visual.previewRotation : -Math.PI / 2;
            let projectileRadius = Math.max(7, Math.min(12 * bodyScale, params.radius * 0.82 * (1 + chargeProgress * 0.16)));

            // [reload-load-in] 装填阶段：弹药从弹仓方向带轻微过冲地“弹入”弹膛并放大成形，
            // 而不是发射后瞬间满尺寸出现。
            let loadRiseY = 0;
            if (visual.isReloading) {
                const t = reloadProgress;
                // easeOutBack：带一点回弹过冲，强化“咔哒装填到位”的手感
                const c1 = 1.70158;
                const c3 = c1 + 1;
                const back = 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
                projectileRadius *= Math.max(0.05, back);
                // 前 80% 内从下方（弹仓）升入弹膛
                loadRiseY = (1 - Math.min(1, t / 0.8)) * 18 * bodyScale;
            }

            ctx.save();
            ctx.globalAlpha *= revealT;
            Projectile.drawVisuals(
                ctx,
                chamberX,
                chamberY + loadRiseY,
                projectileRadius,
                recipe,
                rotation,
                params.intensity,
                deformation
            );
            ctx.restore();
        };

        drawLoadedProjectile();
        drawDamageReadout();
        drawBurstReadout();
        drawAttributeMagazine();

        ctx.restore();
    },

    /**
     * [RENDER] 排队一次基于炮管方向的发射闪光（含发射后热辉余烬冷却）。
     * @perf-impact: launcher barrel fire FX is a capped (<=4) list of short-lived canvas overlays. Each entry draws one bright radial bloom + cone during the flash window and one cooling ember radial gradient that fades over ~600-900ms; quality!=='low' gates the gradients/shadow. No particles, shockwaves, or new CONFIG.performance budgets.
     */
    render_queueLauncherBarrelFireEffect(vel, recipe = {}) {
        const dir = vel && typeof vel.norm === 'function' && vel.mag && vel.mag() > 0.001
            ? vel.norm()
            : { x: 0, y: -1 };
        const color = recipe.pyro > 0 || recipe.explosive ? '#fb923c'
            : recipe.cryo > 0 ? '#67e8f9'
            : recipe.lightning > 0 || recipe.overcharge > 0 ? '#c084fc'
            : recipe.venom > 0 ? '#86efac'
            : recipe.wind > 0 ? '#7dd3fc'
            : '#fef3c7';
        // 开幕齐射那一发打得更狠：火光更大、冷却余烬更久。（普通发射本身已是大火光基线）
        const charged = !!recipe._openingSalvo;
        const now = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
        this._launcherBarrelFireFx = (this._launcherBarrelFireFx || []).slice(-3);
        this._launcherBarrelFireFx.push({
            dir,
            color,
            born: now,
            flashLife: charged ? 210 : 150,   // 明亮发射火光持续时长
            pixelRamp: this.pixelArtMode ? ammoRamp(recipe) : null,
            life: charged ? 900 : 700,        // 含热辉余烬冷却的总时长
            intensity: charged ? 1.65 : 1,
            charged,
            _v2Spawned: false,  // [开炮 VFX 增强] 标记是否已创建 PixiJS V2 特效
        });
    },

    /**
     * [RENDER] 绘制发射器底座 + 蓄力动画帧。
     * 运行时只绘制当前美术资产；资源缺失时静默跳过，避免回退到旧简陋炮台。
     * @param {CanvasRenderingContext2D} ctx
     * @param {number} cx
     * @param {number} cy
     * @param {boolean} isCharging
     * @param {number} chargeProgress  0~1
     * @param {number} reloadProgress  0~1
     */
    render_combat_launcherEmitterBase(ctx, cx, cy, isCharging, chargeProgress, reloadProgress = 0, aimRotation = -Math.PI / 2) {
        if (this.pixelArtMode) {
            pxDrawLauncher(ctx, cx, cy, isCharging, chargeProgress, reloadProgress, aimRotation,
                this, this._launcherBarrelFireFx, performance.now());
            return;
        }
        const baseImg = getUiBitmap(EMITTER_BASE_SRC);
        const barrelImg = getUiBitmap(EMITTER_BARREL_SRC);
        const ringImg = getUiBitmap(EMITTER_RING_SRC);
        // @perf-impact: Combat emitter art draw uses one stationary base draw, an optional rotating barrel draw, short-lived barrel fire overlays (capped <=4: one bright bloom+cone during the flash window + one cooling ember radial gradient that fades over ~600-900ms, both gated by quality!=='low'), and the existing optional charging overlay; no particles or dynamic bitmap generation.
        const baseSize = EMITTER_DRAW_SIZE;
        const barrelSize = EMITTER_BARREL_DRAW_SIZE;
        const ringSize = EMITTER_RING_DRAW_SIZE;
        const quality = this.perfQualityLevel || 'high';
        const barrelRotation = (Number.isFinite(aimRotation) ? aimRotation : -Math.PI / 2) + Math.PI / 2;
        const recoilY = Math.sin(Math.max(0, Math.min(1, reloadProgress || 0)) * Math.PI) * 4;
        const now = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
        if (baseImg) {
            ctx.save();
            ctx.translate(0, recoilY);
            ctx.drawImage(baseImg, cx - baseSize / 2, cy - baseSize / 2, baseSize, baseSize);
            ctx.restore();
        }

        if (ringImg) {
            ctx.save();
            ctx.translate(cx, cy + recoilY + 4);
            ctx.rotate(barrelRotation);
            ctx.drawImage(
                ringImg,
                -ringSize / 2,
                -ringSize / 2,
                ringSize,
                ringSize
            );
            ctx.restore();
        }

        if (barrelImg) {
            ctx.save();
            ctx.translate(cx, cy + recoilY);
            ctx.rotate(barrelRotation);
            const barrelPivotX = barrelSize * 0.5;
            const barrelPivotY = barrelSize * 0.84;
            ctx.drawImage(
                barrelImg,
                -barrelPivotX,
                -barrelPivotY,
                barrelSize,
                barrelSize
            );
            if (isCharging) {
                const t = Math.max(0, Math.min(1, chargeProgress || 0));
                const pulse = 0.72 + Math.sin(now * 0.018) * 0.12;
                const chargeStartY = -barrelPivotY + 28;
                const chargeEndY = -barrelPivotY + 90;
                ctx.globalCompositeOperation = 'screen';
                ctx.lineCap = 'round';
                if (quality !== 'low') {
                    ctx.shadowColor = '#67e8f9';
                    ctx.shadowBlur = _sb(9 + t * 13);
                }

                ctx.globalAlpha = (0.18 + t * 0.36) * pulse;
                ctx.strokeStyle = '#164e63';
                ctx.lineWidth = 14 + t * 8;
                ctx.beginPath();
                ctx.moveTo(0, chargeStartY);
                ctx.lineTo(0, chargeEndY);
                ctx.stroke();

                ctx.globalAlpha = (0.38 + t * 0.48) * pulse;
                ctx.strokeStyle = '#67e8f9';
                ctx.lineWidth = 4 + t * 3.5;
                ctx.beginPath();
                ctx.moveTo(0, chargeStartY + 2);
                ctx.lineTo(0, chargeEndY - 3);
                ctx.stroke();

                ctx.globalAlpha = 0.38 + t * 0.42;
                ctx.strokeStyle = '#fef3c7';
                ctx.lineWidth = 1.4 + t * 1.2;
                const railOffset = 6 + t * 1.5;
                ctx.beginPath();
                ctx.moveTo(-railOffset, chargeStartY + 8);
                ctx.lineTo(-railOffset * 0.45, chargeEndY - 8);
                ctx.moveTo(railOffset, chargeStartY + 8);
                ctx.lineTo(railOffset * 0.45, chargeEndY - 8);
                ctx.stroke();

                const ringCount = quality === 'low' ? 1 : 3;
                for (let i = 0; i < ringCount; i++) {
                    const y = chargeStartY + 13 + i * 18 + Math.sin(now * 0.014 + i) * 1.5;
                    ctx.globalAlpha = (0.22 + t * 0.28) * (1 - i * 0.14);
                    ctx.beginPath();
                    ctx.ellipse(0, y, 8 + t * 4 - i * 0.6, 2.2 + t * 1.2, 0, 0, Math.PI * 2);
                    ctx.stroke();
                }
            }
            ctx.restore();
        }

        const activeFx = [];
        (this._launcherBarrelFireFx || []).forEach(fx => {
            const age = now - fx.born;
            const life = fx.life || 700;
            if (age < 0 || age > life) return;
            activeFx.push(fx);

            const dir = fx.dir || { x: 0, y: -1 };
            const rotation = Math.atan2(dir.y, dir.x) + Math.PI / 2;
            const intensity = fx.intensity || 1;
            const elementColor = fx.color || '#fef3c7';
            const muzzleX = cx + dir.x * EMITTER_PORT_OFFSET_Y;
            const muzzleY = cy + recoilY + dir.y * EMITTER_PORT_OFFSET_Y;

            // ── 冷却热辉余烬层（贯穿整段生命：白炽 → 元素色 → 暗烬，半径收缩、渐隐） ──
            // 让"发射好了"之后炮口还残留一团逐渐冷却的热辉，而不是瞬间消失。
            const coolT = age / life;                          // 0→1 整体进度
            const coolFade = Math.pow(1 - coolT, 1.5);         // 余烬淡出曲线
            const heatColor = lerpColor('#fff4d6', elementColor, Math.min(1, coolT * 1.8));
            const emberColor = lerpColor(heatColor, '#1a1206', Math.max(0, coolT - 0.45) * 1.5);
            const glowR = (14 + 11 * intensity) * (0.55 + 0.6 * coolFade);
            const coolAlpha = coolFade * (0.24 + 0.12 * intensity);
            if (coolAlpha > 0.012) {
                ctx.save();
                ctx.translate(muzzleX, muzzleY);
                ctx.rotate(rotation);
                ctx.globalCompositeOperation = 'screen';
                if (quality !== 'low') {
                    const grad = ctx.createRadialGradient(0, glowR * 0.18, 0, 0, glowR * 0.18, glowR);
                    grad.addColorStop(0, hexToRgba(emberColor, coolAlpha));
                    grad.addColorStop(0.45, hexToRgba(emberColor, coolAlpha * 0.5));
                    grad.addColorStop(1, hexToRgba(emberColor, 0));
                    ctx.fillStyle = grad;
                } else {
                    ctx.globalAlpha = coolAlpha * 0.8;
                    ctx.fillStyle = emberColor;
                }
                // 沿炮管轴向(纵向)略拉长，模拟炮口余温向管内回退
                ctx.beginPath();
                ctx.ellipse(0, glowR * 0.18, glowR * 0.72, glowR, 0, 0, Math.PI * 2);
                ctx.fill();
                ctx.restore();
            }

            // ── 发射火光层（仅前段：大而炸裂的白核爆发 + 喷口光锥 + 美术帧） ──
            const flashLife = fx.flashLife || 150;
            if (age <= flashLife) {
                const t = age / flashLife;                     // 0→1 火光进度
                const ease = 1 - Math.pow(1 - t, 2);
                const pop = Math.sin(Math.min(1, t) * Math.PI);
                const frameIndex = Math.min(
                    EMITTER_MUZZLE_FLASH_SRCS.length - 1,
                    Math.floor(t * EMITTER_MUZZLE_FLASH_SRCS.length)
                );
                const flashImg = getUiBitmap(EMITTER_MUZZLE_FLASH_SRCS[frameIndex]);
                const baseFlash = 52 + 28 * intensity;          // 克制化（原 78+46*intensity，过于浮夸）
                const flashSize = baseFlash * (0.72 + 0.42 * ease);
                const flashAlpha = Math.min(0.85, (1 - t) * (0.5 + 0.28 * intensity));

                ctx.save();
                ctx.translate(muzzleX, muzzleY);
                ctx.rotate(rotation);
                ctx.globalCompositeOperation = 'screen';

                if (quality !== 'low') {
                    // 1) 径向爆发泛光：白核 → 暖白 → 元素色 → 透明
                    const bloomR = flashSize * 0.8;
                    const bloomY = -flashSize * 0.18;
                    const bloom = ctx.createRadialGradient(0, bloomY, 0, 0, bloomY, bloomR);
                    bloom.addColorStop(0, hexToRgba('#ffffff', flashAlpha));
                    bloom.addColorStop(0.26, hexToRgba('#fff3c4', flashAlpha * 0.9));
                    bloom.addColorStop(0.62, hexToRgba(elementColor, flashAlpha * 0.5));
                    bloom.addColorStop(1, hexToRgba(elementColor, 0));
                    ctx.fillStyle = bloom;
                    ctx.beginPath();
                    ctx.arc(0, bloomY, bloomR, 0, Math.PI * 2);
                    ctx.fill();

                    // 2) 喷口冲击光锥：沿炮管方向(−Y)喷出的尖瓣
                    const coneLen = flashSize * (0.95 + 0.35 * pop);
                    const coneW = flashSize * 0.24;
                    ctx.globalAlpha = flashAlpha * 0.85;
                    ctx.fillStyle = hexToRgba('#fff7e0', 1);
                    ctx.beginPath();
                    ctx.moveTo(0, -coneLen);
                    ctx.quadraticCurveTo(coneW, -coneLen * 0.28, 0, flashSize * 0.2);
                    ctx.quadraticCurveTo(-coneW, -coneLen * 0.28, 0, -coneLen);
                    ctx.fill();
                    ctx.globalAlpha = 1;
                }

                // 3) 美术帧叠加（带元素色辉光）
                if (flashImg) {
                    if (quality !== 'low') {
                        ctx.shadowColor = elementColor;
                        ctx.shadowBlur = _sb(10 * (1 - t) * intensity);
                    }
                    ctx.globalAlpha = Math.min(1, flashAlpha + 0.1);
                    ctx.drawImage(flashImg, -flashSize / 2, -flashSize * 0.72, flashSize, flashSize);
                    ctx.shadowBlur = 0;
                }
                ctx.restore();
            }
        });
        this._launcherBarrelFireFx = activeFx;

        // ── [开炮 VFX 增强] 开炮反馈：屏幕震动 + 边缘闪光（不依赖 PixiJS） ──
        for (const fx of activeFx) {
            if (!fx._v2Spawned) {
                fx._v2Spawned = true;
                // 开炮屏幕震动（开幕齐射更强烈）
                if (fx.charged) {
                    if (typeof this.triggerScreenShake === 'function') this.triggerScreenShake(1.5);
                    if (typeof this.triggerScreenShakeAdvanced === 'function') this.triggerScreenShakeAdvanced(1, 5);
                }
                // 开炮边缘闪光标记（克制：齐射 2 帧 / 普通 1 帧）
                this._fireFlashFrames = fx.charged ? 2 : 1;
            }
        }

        // ── [开炮 VFX 增强] PixiJS V2 特效：惰性创建 + 更新 + 绘制 + 清理 ──
        if (pixiIsActive()) {
            // 惰性创建：首次渲染时为每个火光 FX 创建 V2 特效
            for (const fx of activeFx) {
                if (fx._v2Spawned && !fx._v2Created) {
                    fx._v2Created = true;
                    const muzzleX = cx + fx.dir.x * EMITTER_PORT_OFFSET_Y;
                    const muzzleY = cy + recoilY + fx.dir.y * EMITTER_PORT_OFFSET_Y;
                    const angle = Math.atan2(fx.dir.y, fx.dir.x);

                    this._muzzleFlashesV2 = this._muzzleFlashesV2 || [];
                    this._muzzleFlashesV2.push(new MuzzleFlashV2(muzzleX, muzzleY, angle, fx.color, fx.intensity));

                    this._firingBursts = this._firingBursts || [];
                    this._firingBursts.push(new FiringBurst(muzzleX, muzzleY, angle, fx.color, fx.intensity));
                }
            }

            // 更新 & 绘制 MuzzleFlashV2
            const dtSec = (this.timeScale || 1) / 60;
            if (this._muzzleFlashesV2) {
                for (let i = this._muzzleFlashesV2.length - 1; i >= 0; i--) {
                    const mf = this._muzzleFlashesV2[i];
                    mf.update(dtSec);
                    mf.draw(ctx);
                    if (mf.dead) {
                        if (mf._pixi) { muzzleFlashV2_pixiDestroy(mf._pixi); mf._pixi = null; }
                        this._muzzleFlashesV2.splice(i, 1);
                    }
                }
            }

            // 更新 & 绘制 FiringBurst
            if (this._firingBursts) {
                for (let i = this._firingBursts.length - 1; i >= 0; i--) {
                    const fb = this._firingBursts[i];
                    fb.update(dtSec);
                    fb.draw(ctx);
                    if (fb.dead) {
                        if (fb._pixi) { firingBurst_pixiDestroy(fb._pixi); fb._pixi = null; }
                        this._firingBursts.splice(i, 1);
                    }
                }
            }
        }

        // ── [开炮 VFX 增强] 开炮边缘闪光（Canvas 2D 全屏叠加） ──
        if (this._fireFlashFrames > 0) {
            const flashAlpha = (this._fireFlashFrames / 2) * 0.045;
            ctx.save();
            // 抵消 translate(cx, cy) 以覆盖全屏
            ctx.translate(-cx, -cy);
            ctx.fillStyle = `rgba(255, 255, 255, ${flashAlpha})`;
            ctx.fillRect(0, 0, this.width, this.height);
            ctx.restore();
            this._fireFlashFrames--;
        }

        if (isCharging) {
            const t = Math.max(0, Math.min(1, chargeProgress || 0));
            const idx = Math.min(EMITTER_CHARGING_SRCS.length - 1, Math.floor(t * EMITTER_CHARGING_SRCS.length));
            const chargeImg = getUiBitmap(EMITTER_CHARGING_SRCS[idx]);
            if (chargeImg) {
                ctx.save();
                ctx.translate(0, recoilY);
                ctx.globalCompositeOperation = 'screen';
                ctx.globalAlpha = 0.6 + t * 0.4;
                ctx.drawImage(chargeImg, cx - baseSize / 2, cy - baseSize / 2, baseSize, baseSize);
                ctx.restore();
            }
        }
    },

/**
     * [RENDER] 绘制基于偏移量的屏幕边缘渐变泛光（Edge Vignette）。
     * @description 当手机/鼠标向左偏移时，屏幕左侧边缘出现蓝紫色发光；
     *              向右偏移时，右侧边缘发光。偏移越大，发光范围和透明度越高。
     * @param {CanvasRenderingContext2D} ctx - Canvas 2D 上下文
     * @param {object} tilt - 偏移对象，包含 x 属性（范围 -1 ~ 1）
     */
    drawTiltVignette(ctx, tilt) {
        const tiltX = tilt.x;
        const absTilt = Math.abs(tiltX);
        if (absTilt < 0.02) return; // 偏移量极小时不绘制，避免性能浪费

        ctx.save();
        ctx.globalCompositeOperation = 'screen'; // [T4-C] 从 'source-over' 改为 'screen'，让边缘泛光更有全息投影感

        const vignetteWidth = this.width * 0.35; // [修改] 泛光宽度从 0.45 降低到 0.35
        const maxAlpha = 0.35; // [T4-C] 最大透明度从 0.25 提升到 0.35，增强科幻感
        const alpha = absTilt * maxAlpha;

        if (tiltX < 0) {
            // 向左偏移：左侧边缘发光（蓝紫色）
            const grad = ctx.createLinearGradient(0, 0, vignetteWidth * absTilt, 0);
            grad.addColorStop(0, `rgba(99, 102, 241, ${alpha})`);   // Indigo-500
            grad.addColorStop(0.5, `rgba(139, 92, 246, ${alpha * 0.5})`); // Violet-500
            grad.addColorStop(1, 'rgba(139, 92, 246, 0)');
            ctx.fillStyle = grad;
            ctx.fillRect(0, 0, vignetteWidth * absTilt, this.height);
        } else {
            // 向右偏移：右侧边缘发光（蓝紫色）
            const startX = this.width - vignetteWidth * absTilt;
            const grad = ctx.createLinearGradient(this.width, 0, startX, 0);
            grad.addColorStop(0, `rgba(99, 102, 241, ${alpha})`);   // Indigo-500
            grad.addColorStop(0.5, `rgba(139, 92, 246, ${alpha * 0.5})`); // Violet-500
            grad.addColorStop(1, 'rgba(139, 92, 246, 0)');
            ctx.fillStyle = grad;
            ctx.fillRect(startX, 0, vignetteWidth * absTilt, this.height);
        }

        // [v10.3] 研磨钉盘 3D 玻璃斜向高光扫光：随台面左右倾角滑动，强化立体台面质感
        if (this.phase === 'gathering' && absTilt > 0.04) {
            const bandCenter = this.width * (0.5 + tiltX * 0.42);
            const bandHalf = this.width * 0.22;
            const sheen = ctx.createLinearGradient(bandCenter - bandHalf, 0, bandCenter + bandHalf, this.height * 0.45);
            sheen.addColorStop(0, 'rgba(255, 255, 255, 0)');
            sheen.addColorStop(0.5, `rgba(186, 230, 253, ${(absTilt * 0.16).toFixed(3)})`);
            sheen.addColorStop(1, 'rgba(255, 255, 255, 0)');
            ctx.fillStyle = sheen;
            ctx.fillRect(0, 0, this.width, this.height);
        }

        ctx.restore();
    },

/**
     * [RENDER] 绘制水平仪样式的偏移指示器（Tilt Gauge）。
     * @description 在屏幕底部绘制一个水平仪，中心为平衡点，光标随 boardTilt.current.x
     *              左右移动，偏移越大颜色越偏红。
     * @param {CanvasRenderingContext2D} ctx - Canvas 2D 上下文
     * @param {object} tilt - 偏移对象，包含 x 属性（范围 -1 ~ 1）
     */
    drawTiltIndicator(ctx, tilt) {
        const tiltX = Math.max(-1, Math.min(1, tilt.x)); // 限制在 -1 ~ 1 范围内

        ctx.save();

        // --- 布局参数 ---
        const gaugeWidth = this.width * 0.55;  // 仪表盘总宽度
        const gaugeHeight = 8;                  // 仪表盘轨道高度
        const gaugeX = (this.width - gaugeWidth) / 2; // 居中
        const gaugeY = this.height - 22;        // 距离底部 22px
        const cursorRadius = 7;                 // 光标半径

        // --- 颜色计算：偏移越大越红 ---
        const absTilt = Math.abs(tiltX);
        // 从青色(平衡) -> 黄色(中等偏移) -> 红色(大偏移)
        let r, g, b;
        if (absTilt < 0.5) {
            // 0 ~ 0.5: 青色 (0, 200, 255) -> 黄色 (255, 220, 0)
            const t = absTilt / 0.5;
            r = Math.round(0 + t * 255);
            g = Math.round(200 + t * 20);
            b = Math.round(255 - t * 255);
        } else {
            // 0.5 ~ 1: 黄色 (255, 220, 0) -> 红色 (255, 50, 0)
            const t = (absTilt - 0.5) / 0.5;
            r = 255;
            g = Math.round(220 - t * 170);
            b = 0;
        }
        const cursorColor = `rgb(${r}, ${g}, ${b})`;
        const cursorAlpha = 0.5 + absTilt * 0.5; // 偏移越大越不透明

        // --- 绘制轨道背景 ---
        ctx.globalAlpha = 0.6;
        ctx.fillStyle = 'rgba(15, 23, 42, 0.7)';
        const trackRadius = gaugeHeight / 2;
        ctx.beginPath();
        ctx.roundRect(gaugeX, gaugeY - trackRadius, gaugeWidth, gaugeHeight, trackRadius);
        ctx.fill();

        // --- 绘制轨道边框 ---
        ctx.strokeStyle = 'rgba(148, 163, 184, 0.4)';
        ctx.lineWidth = 1;
        ctx.stroke();

        // --- 绘制中心平衡线 ---
        ctx.globalAlpha = 0.7;
        ctx.strokeStyle = 'rgba(148, 163, 184, 0.8)';
        ctx.lineWidth = 1.5;
        ctx.setLineDash([3, 3]);
        ctx.beginPath();
        ctx.moveTo(this.width / 2, gaugeY - trackRadius - 3);
        ctx.lineTo(this.width / 2, gaugeY + trackRadius + 3);
        ctx.stroke();
        ctx.setLineDash([]);

        // --- 计算光标位置 ---
        const cursorX = this.width / 2 + tiltX * (gaugeWidth / 2 - cursorRadius);
        const cursorY = gaugeY;

        // --- 绘制光标发光效果 ---
        ctx.globalAlpha = cursorAlpha * 0.4;
        ctx.shadowBlur = _sb(12);
        ctx.shadowColor = cursorColor;
        ctx.fillStyle = cursorColor;
        ctx.beginPath();
        ctx.arc(cursorX, cursorY, cursorRadius + 3, 0, Math.PI * 2);
        ctx.fill();

        // --- 绘制光标主体 ---
        ctx.globalAlpha = cursorAlpha;
        ctx.shadowBlur = _sb(8);
        ctx.shadowColor = cursorColor;
        ctx.fillStyle = cursorColor;
        ctx.beginPath();
        ctx.arc(cursorX, cursorY, cursorRadius, 0, Math.PI * 2);
        ctx.fill();

        // --- 绘制光标高光 ---
        ctx.globalAlpha = cursorAlpha * 0.8;
        ctx.shadowBlur = 0;
        ctx.fillStyle = 'rgba(255, 255, 255, 0.6)';
        ctx.beginPath();
        ctx.arc(cursorX - 2, cursorY - 2, cursorRadius * 0.4, 0, Math.PI * 2);
         ctx.fill();
        ctx.restore();
    },

    /**
     * [自适应性能] 在 Canvas 左上角绘制 FPS 和性能等级指示层。
     * 仅在调试模式或性能降级时显示，不影响游戏玩法。
     */
    render_perfOverlay() {
        // 仅在非 HIGH 等级时显示（提示玩家性能已降级）
        if (this.perfQualityLevel === 'high') return;
        const ctx = this.ctx;
        if (this.pixelArtMode) {
            // 像素模式：顶栏下方一行小字，不压 HUD
            const label = this.perfQualityLevel === 'medium' ? 'FPS ' : 'LOW FPS ';
            drawPixelText(ctx, `${label}${this.avgFps || 0}`, 4, 33, {
                font: '3x5',
                color: this.perfQualityLevel === 'medium' ? '#efc75a' : '#e8685c',
            });
            return;
        }
        const level = this.perfQualityLevel;
        const fps = this.avgFps;
        const levelColor = level === 'medium' ? '#facc15' : '#f87171'; // 黄色=均衡，红色=省电
        const label = level === 'medium' ? '均衡模式' : '省电模式';
        ctx.save();
        ctx.globalAlpha = 0.75;
        ctx.fillStyle = 'rgba(0,0,0,0.55)';
        ctx.beginPath();
        ctx.roundRect(6, 6, 108, 36, 6);
        ctx.fill();
        ctx.globalAlpha = 1;
        ctx.font = 'bold 11px monospace';
        ctx.fillStyle = '#94a3b8';
        ctx.fillText(`FPS: ${fps}`, 14, 22);
        ctx.fillStyle = levelColor;
        ctx.fillText(label, 14, 36);
        ctx.restore();
    },

    /**
     * [Ver 14.1 Item 4] 计算研磨阶段底部「黄铜锻铁接球漏斗 + 动态 N 槽装填导轨（支持 3..8+ 颗弹珠）」几何布局
     * - 3–5 颗：单排宽敞古铜凹槽（等距分布 + 自适应 socketR）；
     * - 6 颗及以上：双排错位古铜弹匣导轨（顶部漏斗导向，上/下排顺畅分流）。
     */
    render_getGatheringCatcherLayout() {
        const W = Math.max(260, Number(this.width) || 375);
        const H = Math.max(400, Number(this.height) || 667);
        const totalSlots = Math.max(
            3,
            Array.isArray(this.marbleQueue) ? this.marbleQueue.length : 0,
            Array.isArray(this.gatheringSessions) ? this.gatheringSessions.length : 0,
            Array.isArray(this._gatheringCatcherSlots) ? this._gatheringCatcherSlots.length : 0
        );
        const boardBottomY = Number.isFinite(this.boardBottomY) && this.boardBottomY > 0
            ? this.boardBottomY
            : Math.round(H * 0.58);
        let maxRewardBottom = boardBottomY;
        if (Array.isArray(this.bottomRewardZones)) {
            for (const z of this.bottomRewardZones) {
                if (!z) continue;
                const zb = (Number(z.y) || 0) + (Number(z.h) || 0);
                if (zb > maxRewardBottom) maxRewardBottom = zb;
            }
        }

        const isDualRow = totalSlots >= 6;
        const railLeft = Math.max(14, Math.round(W * (totalSlots <= 3 ? 0.075 : 0.048)));
        const railRight = W - railLeft;
        const railW = Math.max(200, railRight - railLeft);
        const slots = [];

        if (!isDualRow) {
            const socketR = totalSlots <= 3 ? 16 : (totalSlots === 4 ? 14.5 : 13);
            const railY = Math.round(Math.min(H - 114, Math.max(maxRewardBottom + 30, H * 0.745)));
            const funnelTopY = railY - 26;
            const catchTriggerY = railY - 12;
            const padRatio = totalSlots === 3 ? 0.175 : (totalSlots === 4 ? 0.12 : 0.095);
            for (let i = 0; i < totalSlots; i++) {
                const ratio = totalSlots === 1
                    ? 0.5
                    : padRatio + (i / (totalSlots - 1)) * (1 - 2 * padRatio);
                slots.push({
                    index: i,
                    row: 0,
                    col: i,
                    x: Math.round(railLeft + railW * ratio),
                    y: railY,
                    railY,
                });
            }
            return {
                W,
                H,
                totalSlots,
                rows: 1,
                railLeft,
                railRight,
                railW,
                railY,
                railTopY: railY,
                railBottomY: railY,
                rowYs: [railY],
                funnelTopY,
                catchTriggerY,
                socketR,
                slots,
            };
        }

        // 双排错位古铜弹匣导轨（6 / 7 / 8+ 颗弹珠）
        const topCount = Math.ceil(totalSlots / 2);
        const botCount = totalSlots - topCount;
        const socketR = totalSlots <= 6 ? 12.5 : (totalSlots <= 8 ? 11.5 : 10);
        const rowGap = Math.round(socketR * 2 + 28);
        const railTopY = Math.round(Math.min(H - 102 - rowGap, Math.max(maxRewardBottom + 20, H * 0.68)));
        const railBottomY = railTopY + rowGap;
        const funnelTopY = railTopY - 24;
        const catchTriggerY = railTopY - 10;

        const buildRowX = (count, staggerShift = 0) => {
            const padRatio = count <= 3 ? 0.175 : (count === 4 ? 0.125 : 0.095);
            const xs = [];
            for (let c = 0; c < count; c++) {
                const baseRatio = count === 1
                    ? 0.5
                    : padRatio + (c / (count - 1)) * (1 - 2 * padRatio);
                const r = Math.max(0.08, Math.min(0.92, baseRatio + staggerShift));
                xs.push(Math.round(railLeft + railW * r));
            }
            return xs;
        };

        const stagger = topCount === botCount ? 0.028 : 0;
        const topXs = buildRowX(topCount, -stagger);
        const botXs = buildRowX(botCount, stagger);

        for (let c = 0; c < topCount; c++) {
            slots.push({
                index: slots.length,
                row: 0,
                col: c,
                x: topXs[c],
                y: railTopY,
                railY: railTopY,
            });
        }
        for (let c = 0; c < botCount; c++) {
            slots.push({
                index: slots.length,
                row: 1,
                col: c,
                x: botXs[c],
                y: railBottomY,
                railY: railBottomY,
            });
        }

        return {
            W,
            H,
            totalSlots,
            rows: 2,
            railLeft,
            railRight,
            railW,
            railY: railTopY,
            railTopY,
            railBottomY,
            rowYs: [railTopY, railBottomY],
            funnelTopY,
            catchTriggerY,
            socketR,
            slots,
        };
    },

    /**
     * [Ver 14.1 Item 4] 绘制研磨钉盘底部厚实黄铜锻铁接球漏斗、动态 N 槽装填导轨（单排 3-5 / 双排 6+）、5 档金属入槽弹珠与属性标签
     */
    render_drawGatheringCatcherRail(ctx, options = {}) {
        if (!ctx) return;
        const layout = this.render_getGatheringCatcherLayout();
        const exitProgress = Math.max(0, Math.min(1, Number(options.exitProgress) || 0));
        const nowSec = (typeof performance !== 'undefined' ? performance.now() : Date.now()) / 1000;
        const {
            W,
            totalSlots,
            rows,
            railLeft,
            railRight,
            railTopY,
            railBottomY,
            rowYs,
            funnelTopY,
            socketR,
            slots,
        } = layout;
        const railShiftY = exitProgress * 14;
        const funnelAlpha = Math.max(0, 1 - exitProgress * 1.45);
        const dockedSlots = Array.isArray(this._gatheringCatcherSlots) ? this._gatheringCatcherSlots : [];
        const incomingSlotSet = new Set();
        if (Array.isArray(this.dropBalls)) {
            for (const b of this.dropBalls) {
                if (b?._catchState && Number.isInteger(b._catchState.slotIndex)) {
                    incomingSlotSet.add(b._catchState.slotIndex);
                }
            }
        }

        ctx.save();

        // 1. 两侧厚实古铜锻铁接球斜漏斗颊板（将任意 X 落点导向顶部主轨，退场时随钉板淡出）
        if (funnelAlpha > 0.02) {
            ctx.save();
            ctx.globalAlpha = funnelAlpha;
            const drawFunnelWing = (isRight) => {
                const outerX = isRight ? W + 2 : -2;
                const innerX = isRight ? railRight - 4 : railLeft + 4;
                const topY = funnelTopY;
                const botY = railTopY - 7;
                const thick = 11;

                // 阴影
                ctx.fillStyle = 'rgba(4, 7, 16, 0.5)';
                ctx.beginPath();
                ctx.moveTo(outerX, topY + 4);
                ctx.lineTo(innerX, botY + 4);
                ctx.lineTo(innerX, botY + thick + 4);
                ctx.lineTo(outerX, topY + thick + 4);
                ctx.closePath();
                ctx.fill();

                // 锻铁本体 + 古铜斜顶面
                const wg = ctx.createLinearGradient(0, topY, 0, botY + thick);
                wg.addColorStop(0, '#c29242');
                wg.addColorStop(0.32, '#7a4e14');
                wg.addColorStop(0.72, '#2a2632');
                wg.addColorStop(1, '#0d111d');
                ctx.fillStyle = wg;
                ctx.strokeStyle = '#07060c';
                ctx.lineWidth = 2;
                ctx.beginPath();
                ctx.moveTo(outerX, topY);
                ctx.lineTo(innerX, botY);
                ctx.lineTo(innerX, botY + thick);
                ctx.lineTo(outerX, topY + thick);
                ctx.closePath();
                ctx.fill();
                ctx.stroke();

                // 倒角高光棱边
                ctx.strokeStyle = 'rgba(253, 233, 166, 0.68)';
                ctx.lineWidth = 1.6;
                ctx.beginPath();
                ctx.moveTo(outerX, topY + 1.5);
                ctx.lineTo(innerX, botY + 1.5);
                ctx.stroke();

                // 铆钉
                const mx = (outerX + innerX) * 0.5;
                const my = (topY + botY) * 0.5 + thick * 0.45;
                ctx.fillStyle = '#d29c2a';
                ctx.beginPath();
                ctx.arc(mx, my, 2.4, 0, Math.PI * 2);
                ctx.fill();
                ctx.fillStyle = '#fffbeb';
                ctx.beginPath();
                ctx.arc(mx - 0.7, my - 0.7, 0.8, 0, Math.PI * 2);
                ctx.fill();
            };
            drawFunnelWing(false);
            drawFunnelWing(true);
            ctx.restore();
        }

        // 2. 底部动态 N 槽黄铜装填导轨主体（退场时稳健微移衔接试车台）
        ctx.save();
        ctx.translate(0, railShiftY);

        const trackX = railLeft - 10;
        const trackW = (railRight - railLeft) + 20;

        // 若为双排古铜弹匣（6+ 颗），先绘制双排间锻铁背板与竖向黄铜落球滑槽桥
        if (rows >= 2) {
            const bridgeTop = railTopY + 6;
            const bridgeH = Math.max(12, railBottomY - railTopY - 12);
            ctx.fillStyle = 'rgba(7, 10, 18, 0.84)';
            ctx.strokeStyle = '#5e421b';
            ctx.lineWidth = 1.6;
            ctx.beginPath();
            ctx.roundRect(trackX + 6, bridgeTop, trackW - 12, bridgeH, 5);
            ctx.fill();
            ctx.stroke();

            for (const slot of slots) {
                if (slot.row !== 1) continue;
                ctx.fillStyle = '#070a13';
                ctx.fillRect(slot.x - 6, railTopY + 8, 12, Math.max(6, railBottomY - railTopY - 16));
                ctx.strokeStyle = 'rgba(210, 156, 42, 0.55)';
                ctx.lineWidth = 1.2;
                ctx.beginPath();
                ctx.moveTo(slot.x - 6, railTopY + 8);
                ctx.lineTo(slot.x - 6, railBottomY - 8);
                ctx.moveTo(slot.x + 6, railTopY + 8);
                ctx.lineTo(slot.x + 6, railBottomY - 8);
                ctx.stroke();
            }
        }

        const drawBrassRailBar = (yBar, hBar) => {
            const bg = ctx.createLinearGradient(0, yBar, 0, yBar + hBar);
            bg.addColorStop(0, '#fde9a6');
            bg.addColorStop(0.35, '#d29c2a');
            bg.addColorStop(0.8, '#7a4e14');
            bg.addColorStop(1, '#3a2209');
            ctx.fillStyle = bg;
            ctx.fillRect(trackX + 4, yBar, trackW - 8, hBar);
            ctx.fillStyle = 'rgba(255, 251, 235, 0.55)';
            ctx.fillRect(trackX + 5, yBar, trackW - 10, 1.1);
        };

        const trackH = rows >= 2 ? 20 : 24;
        for (const rY of rowYs) {
            const trackTop = rY - trackH * 0.5;
            // 导轨底阴影
            ctx.fillStyle = 'rgba(3, 6, 15, 0.62)';
            ctx.beginPath();
            ctx.roundRect(trackX + 2, trackTop + 4, trackW, trackH, 8);
            ctx.fill();

            // 锻铁深槽底座
            const baseGrad = ctx.createLinearGradient(0, trackTop, 0, trackTop + trackH);
            baseGrad.addColorStop(0, '#362d38');
            baseGrad.addColorStop(0.28, '#141926');
            baseGrad.addColorStop(0.72, '#0a0e18');
            baseGrad.addColorStop(1, '#261c16');
            ctx.fillStyle = baseGrad;
            ctx.strokeStyle = '#07060c';
            ctx.lineWidth = 2.0;
            ctx.beginPath();
            ctx.roundRect(trackX, trackTop, trackW, trackH, 8);
            ctx.fill();
            ctx.stroke();

            // 上下两条立体古铜导轨梁
            drawBrassRailBar(trackTop + 1.5, rows >= 2 ? 3.5 : 4.2);
            drawBrassRailBar(trackTop + trackH - (rows >= 2 ? 5.0 : 5.7), rows >= 2 ? 3.5 : 4.2);

            // 轨道两端锻铁端帽铆钉
            for (const endX of [trackX + 7, trackX + trackW - 7]) {
                ctx.fillStyle = '#090c14';
                ctx.beginPath();
                ctx.arc(endX, rY, 3.8, 0, Math.PI * 2);
                ctx.fill();
                ctx.fillStyle = '#d29c2a';
                ctx.beginPath();
                ctx.arc(endX, rY, 2.5, 0, Math.PI * 2);
                ctx.fill();
                ctx.fillStyle = '#fffbeb';
                ctx.beginPath();
                ctx.arc(endX - 0.7, rY - 0.7, 0.85, 0, Math.PI * 2);
                ctx.fill();
            }
        }

        // 3. 动态 N 个黄铜装填卡槽（Slot #1 .. #N）+ 5 档金属入槽弹珠 + 弹出紧凑属性标签
        for (let i = 0; i < slots.length; i++) {
            const slot = slots[i];
            const docked = dockedSlots[i] || null;
            const isIncoming = incomingSlotSet.has(i);
            const reveal = docked ? Math.max(0, Math.min(1, Number(docked.revealProgress) || 0)) : 0;
            const lockFlash = docked ? Math.max(0, Number(docked.lockFlash) || 0) : 0;
            const dockedTier = docked ? resolveMarbleTier(docked.marbleDef || docked.recipe || docked.ball) : 'common';
            const tierSpec = MARBLE_TIER_SPEC[dockedTier] || MARBLE_TIER_SPEC.common;

            // 退场衔接阶段：从 1 号槽向上升起金光能量导流预兆，顺畅引出试车台炮台
            if (exitProgress > 0.05 && i === 0 && docked) {
                ctx.save();
                ctx.globalCompositeOperation = 'lighter';
                const riseH = 18 + exitProgress * 64;
                const beamG = ctx.createLinearGradient(slot.x, slot.y, slot.x, slot.y - riseH);
                beamG.addColorStop(0, 'rgba(251, 191, 36, 0.72)');
                beamG.addColorStop(0.55, 'rgba(253, 224, 71, 0.28)');
                beamG.addColorStop(1, 'rgba(253, 224, 71, 0)');
                ctx.fillStyle = beamG;
                ctx.fillRect(slot.x - 10, slot.y - riseH, 20, riseH);
                ctx.restore();
            }

            // 槽位来球脉冲指引环
            if (isIncoming && !docked) {
                const pulse = 0.5 + 0.5 * Math.sin(nowSec * 12);
                ctx.save();
                ctx.globalCompositeOperation = 'lighter';
                ctx.strokeStyle = `rgba(251, 191, 36, ${(0.35 + pulse * 0.45).toFixed(2)})`;
                ctx.lineWidth = 2.0;
                ctx.beginPath();
                ctx.arc(slot.x, slot.y, socketR + 4.5 + pulse * 2.5, 0, Math.PI * 2);
                ctx.stroke();
                ctx.restore();
            }

            // 厚实黄铜锻铁卡槽外环（入槽后随弹珠 5 档金属品阶提亮外缘）
            ctx.fillStyle = '#07060c';
            ctx.beginPath();
            ctx.arc(slot.x, slot.y, socketR + 4.0, 0, Math.PI * 2);
            ctx.fill();

            const ringGrad = ctx.createLinearGradient(slot.x - socketR, slot.y - socketR, slot.x + socketR, slot.y + socketR);
            if (docked) {
                const stops = tierSpec.ringStops;
                ringGrad.addColorStop(0, stops[0] || '#fff4c2');
                ringGrad.addColorStop(0.45, stops[1] || '#efc75a');
                ringGrad.addColorStop(1, stops[stops.length - 1] || '#8c5a16');
            } else {
                ringGrad.addColorStop(0, '#b58435');
                ringGrad.addColorStop(0.5, '#5e421b');
                ringGrad.addColorStop(1, '#221b26');
            }
            ctx.fillStyle = ringGrad;
            ctx.beginPath();
            ctx.arc(slot.x, slot.y, socketR + 2.4, 0, Math.PI * 2);
            ctx.fill();

            // 槽位内凹暗井
            const wellGrad = ctx.createRadialGradient(slot.x - 3, slot.y - 3, 2, slot.x, slot.y, socketR);
            wellGrad.addColorStop(0, docked ? '#1d2740' : '#121826');
            wellGrad.addColorStop(1, '#050811');
            ctx.fillStyle = wellGrad;
            ctx.beginPath();
            ctx.arc(slot.x, slot.y, socketR - 1.2, 0, Math.PI * 2);
            ctx.fill();

            // 槽位编号铭刻徽记（#1 .. #N）
            ctx.save();
            const tagW = totalSlots >= 6 ? 15 : 18;
            const tagH = totalSlots >= 6 ? 10 : 12;
            ctx.fillStyle = '#090d16';
            ctx.strokeStyle = docked ? tierSpec.badgeColor : '#7a4e14';
            ctx.lineWidth = 1.2;
            ctx.beginPath();
            ctx.roundRect(slot.x - tagW * 0.5, slot.y - socketR - tagH + 2, tagW, tagH, 3);
            ctx.fill();
            ctx.stroke();
            ctx.fillStyle = docked ? '#fef3c7' : '#cbd5e1';
            ctx.font = `900 ${totalSlots >= 6 ? 8 : 9}px sans-serif`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(`${i + 1}`, slot.x, slot.y - socketR - tagH * 0.5 + 2);
            ctx.restore();

            // 落槽锁止金光脉冲
            if (lockFlash > 0.02) {
                ctx.save();
                ctx.globalCompositeOperation = 'lighter';
                ctx.globalAlpha = lockFlash * 0.85;
                ctx.strokeStyle = tierSpec.badgeColor || '#fde047';
                ctx.lineWidth = 2.4 * lockFlash;
                ctx.beginPath();
                ctx.arc(slot.x, slot.y, socketR + 3 + (1 - lockFlash) * 16, 0, Math.PI * 2);
                ctx.stroke();
                ctx.restore();
            }

            // 已精准滚入卡槽的统一单引擎弹珠本体（5 档亮金锻造环 + 高饱和多元素琉璃融合核 + 精炼微特效）
            if (docked?.ball) {
                const dockedBall = docked.ball;
                const drawR = Math.max(6.5, socketR * 0.68);
                if (docked.session && (Number(docked.session.multicast) || 0) > 0) {
                    drawBallChargeAura(ctx, dockedBall, slot.x, slot.y, drawR, nowSec);
                }
                let dockedBuffs = null;
                try { dockedBuffs = typeof dockedBall.getBuffState === 'function' ? dockedBall.getBuffState() : null; } catch (_) { dockedBuffs = null; }
                drawUnifiedOrb(ctx, {
                    x: slot.x,
                    y: slot.y,
                    radius: drawR,
                    marble: dockedBall,
                    recipe: docked.recipe,
                    buffs: dockedBuffs,
                    type: docked.marbleDef?.type || dockedBall.def?.type || 'white',
                    tier: dockedTier,
                    miracle: !!(docked.marbleDef?.miracle || dockedBall.def?.miracle),
                    rot: Number.isFinite(dockedBall.rollAngle) ? dockedBall.rollAngle : 0,
                    ts: nowSec * 1000,
                    shadow: true,
                    showRarityRing: true,
                    vfx: true,
                });
            }

            // 精准落槽后弹出紧凑属性标签（自适应 3–8+ 槽宽度，零重叠零裁切）
            if (docked && reveal > 0.02) {
                const rawChips = _extractCatcherSlotChips(docked.recipe, docked.marbleDef);
                const maxChips = rows >= 2 ? 2 : (totalSlots >= 5 ? 2 : (totalSlots === 4 ? 3 : 4));
                const chips = rawChips.slice(0, maxChips);
                if (chips.length > 0) {
                    const ease = reveal < 1
                        ? 1 + 1.35 * Math.pow(reveal - 1, 3) + 0.65 * Math.pow(reveal - 1, 2)
                        : 1;
                    const compactMode = totalSlots >= 4;
                    const plateTop = slot.y + socketR + (rows >= 2 ? 3 : 7);
                    const chipW = rows >= 2 ? 36 : (totalSlots === 5 ? 36 : (totalSlots === 4 ? 40 : 46));
                    const chipH = compactMode ? 14 : 16;
                    const gapX = compactMode ? 2.5 : 4;
                    const gapY = compactMode ? 2 : 3;
                    const cols = (rows >= 2 || totalSlots >= 5) ? Math.min(2, chips.length) : (chips.length === 1 ? 1 : 2);
                    const chipRows = Math.ceil(chips.length / cols);
                    const panelW = cols * chipW + (cols - 1) * gapX + (compactMode ? 6 : 8);
                    const panelH = chipRows * chipH + (chipRows - 1) * gapY + (compactMode ? 5 : 8);
                    const clampedPanelX = Math.max(panelW * 0.5 + 4, Math.min(W - panelW * 0.5 - 4, slot.x));

                    ctx.save();
                    ctx.translate(clampedPanelX, plateTop + panelH * 0.5);
                    ctx.scale(Math.max(0.2, ease), Math.max(0.2, ease));
                    ctx.globalAlpha = Math.min(1, reveal * 1.4);

                    // 黑曜石古铜属性背板
                    ctx.fillStyle = 'rgba(8, 12, 22, 0.94)';
                    ctx.strokeStyle = lockFlash > 0.1 ? '#fde047' : (tierSpec.badgeColor || '#b4832b');
                    ctx.lineWidth = lockFlash > 0.1 ? 1.6 : 1.15;
                    ctx.beginPath();
                    ctx.roundRect(-panelW * 0.5, -panelH * 0.5, panelW, panelH, 5);
                    ctx.fill();
                    ctx.stroke();

                    for (let cIdx = 0; cIdx < chips.length; cIdx++) {
                        const chip = chips[cIdx];
                        const col = cIdx % cols;
                        const row = Math.floor(cIdx / cols);
                        const rowItems = Math.min(cols, chips.length - row * cols);
                        const rowW = rowItems * chipW + (rowItems - 1) * gapX;
                        const cx = -rowW * 0.5 + col * (chipW + gapX);
                        const cy = -panelH * 0.5 + (compactMode ? 2.5 : 4) + row * (chipH + gapY);

                        ctx.fillStyle = 'rgba(15, 23, 42, 0.96)';
                        ctx.strokeStyle = chip.color;
                        ctx.lineWidth = 1.0;
                        ctx.beginPath();
                        ctx.roundRect(cx, cy, chipW, chipH, 3.5);
                        ctx.fill();
                        ctx.stroke();

                        // 左侧属性色点
                        ctx.fillStyle = chip.color;
                        ctx.beginPath();
                        ctx.arc(cx + (compactMode ? 5 : 6.5), cy + chipH * 0.5, compactMode ? 2.1 : 2.6, 0, Math.PI * 2);
                        ctx.fill();

                        // 清晰高对比属性名+数值
                        ctx.fillStyle = '#f8fafc';
                        ctx.font = `800 ${compactMode ? 8.5 : 9.5}px "Microsoft YaHei", sans-serif`;
                        ctx.textAlign = 'left';
                        ctx.textBaseline = 'middle';
                        ctx.fillText(chip.label, cx + (compactMode ? 9 : 11.5), cy + chipH * 0.5 + 0.5);
                    }
                    ctx.restore();
                }
            }
        }

        ctx.restore();
        ctx.restore();
    },
};

function _extractCatcherSlotChips(recipe, marbleDef) {
    const r = recipe || {};
    const attrCfg = CONFIG?.ui?.attributeDisplay || {};
    const out = [];
    const dmg = Math.max(1, Math.round(Number(r.damage) || 1));
    out.push({ label: `伤${dmg}`, color: attrCfg.damage?.color || '#ef4444' });

    const extraMc = Math.max(0, Math.floor(Number(r.multicast) || 0));
    if (extraMc > 0) {
        out.push({ label: `×${1 + extraMc}连`, color: attrCfg.multicast?.color || '#60a5fa' });
    }

    const attrDefs = [
        ['pyro', '火'],
        ['cryo', '冰'],
        ['lightning', '雷'],
        ['venom', '毒'],
        ['pierce', '穿'],
        ['bounce', '弹'],
        ['scatter', '散'],
        ['wind', '风'],
        ['flying_sword', '剑'],
        ['echo', '响'],
        ['overcharge', '载'],
    ];
    for (const [key, shortName] of attrDefs) {
        const val = Math.floor(Number(r[key]) || 0);
        if (val > 0) {
            out.push({ label: `${shortName}${val}`, color: attrCfg[key]?.color || '#fbbf24' });
        }
    }
    if (r.isLaser || Number(r.laser) > 0) {
        const laserLv = Math.max(1, Math.floor(Number(r.laser) || 1));
        out.push({ label: laserLv > 1 ? `光${laserLv}` : '激光', color: attrCfg.laser?.color || '#38bdf8' });
    }
    if (r.explosive) {
        out.push({ label: '爆破', color: attrCfg.explosive?.color || '#fca5a5' });
    }
    if (out.length === 1 && marbleDef?.type && marbleDef.type !== 'white' && attrCfg[marbleDef.type]) {
        const nm = String(attrCfg[marbleDef.type].name || marbleDef.type).slice(0, 2);
        out.push({ label: nm, color: attrCfg[marbleDef.type].color || '#cbd5e1' });
    }
    return out.slice(0, 4);
}
