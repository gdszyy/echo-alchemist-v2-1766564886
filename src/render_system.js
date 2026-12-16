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
import { isPixelArtMode } from './render/art_mode.js';
import { collectDamageReadoutRows, placePixelDamageText } from './pixel/enemy_render.js';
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
import { getCombatPlayfieldMetrics } from './utils/emitter_geometry.js';
import { calcPinballComboChipRect, pinballBoardHasMechanisms, pinballComboChipLabel } from './pinball_mechanisms.js';
import { renderCrystalTerrains } from './combat/crystal_terrain_system.js';
import { drawBossMechanismWorldLinks } from './pixel/boss_mechanism_vfx.js';
import { updateBossSoulsBar, hideBossSoulsBar } from './ui/boss_souls_bar.js';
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
        // [V15.4 §B.2] 自动格挡区渐变带：只在晶弹临近时 α>0，且压在实体层之下
        this.render_drawCrystalParryZone?.(ctx);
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

        // [V16.0] 100 关战役晶石地形机关渲染（低性能档位 0 shadowBlur）
        if (this.phase === 'combat' || this.phase === 'training') {
            renderCrystalTerrains(this.ctx, this, this.perfQualityLevel || 'high');
            drawBossMechanismWorldLinks(this.ctx, this, this.perfQualityLevel || 'high');
            this.render_drawLivingCrystalEnemies?.(this.ctx);
            this.render_drawEnemyCrystalProjectiles?.(this.ctx);
            if (this.phase === 'combat') updateBossSoulsBar(this);
            else hideBossSoulsBar();
        } else {
            hideBossSoulsBar();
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
            ctx.fillText("绞杀", 0, 0);

        } else {
            // 爆破：取消矩形闪烁，仅保留文字提示
            
            // 文字提示
            ctx.fillStyle = `rgba(255,255,255, ${progress})`;
            ctx.font = "bold 20px Cinzel";
            ctx.textAlign = "center";
            ctx.fillText("爆裂", rect.x + rect.w/2, rect.y + rect.h/2);
        }

        ctx.restore();
    },

/**
     * [RENDER] 绘制并更新全局浮动文字。
     * @param {number} timeScale - 时间缩放系数。
     */
    render_floatingTexts(timeScale) {
        // @perf-impact: 同帧伤害数字共享一次坐标变换与读数区查询，不改变非伤害提示或位图路径。
        let damageRows, matrix;
        for (let i = this.floatingTexts.length - 1; i >= 0; i--) {
            const floatingText = this.floatingTexts[i];
            floatingText.update(timeScale);
            if (floatingText.isDamageNumber && floatingText._floatingDamageOwner && floatingText.life > 0 && isPixelArtMode()) {
                damageRows ??= collectDamageReadoutRows(this.enemies || []);
                matrix ??= this.ctx.getTransform();
                placePixelDamageText(floatingText, matrix, damageRows);
            }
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
            ctx.fillText('伤害', 0, -6.4 * bodyScale);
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
            try {
                pxDrawLauncher(ctx, cx, cy, isCharging, chargeProgress, reloadProgress, aimRotation,
                    this, this._launcherBarrelFireFx, performance.now());
            } catch (err) {
                if (!this._pxLauncherDrawErrorLogged) {
                    this._pxLauncherDrawErrorLogged = true;
                    console.error('[render_combat_launcherEmitterBase] pxDrawLauncher failed, drawing fallback:', err);
                }
                const ang = Number.isFinite(aimRotation) ? aimRotation : -Math.PI / 2;
                ctx.save();
                ctx.fillStyle = '#2a2218';
                ctx.strokeStyle = '#d4a644';
                ctx.lineWidth = 2;
                ctx.beginPath();
                ctx.arc(cx, cy, 24, 0, Math.PI * 2);
                ctx.fill();
                ctx.stroke();
                ctx.translate(cx, cy);
                ctx.rotate(ang);
                ctx.fillStyle = '#c8a04a';
                ctx.fillRect(0, -4, 30, 8);
                ctx.restore();
            }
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

        // [V15.4 §B.3] 研磨屏 P0 机构硬件 + 连击芯片（无机构时两者都不画）
        const mechDrawn = this.render_drawPinballMechanisms?.(ctx, { exitProgress });
        if (mechDrawn > 0) {
            this.render_drawGatheringComboChip?.(ctx, { exitProgress });
        }
    },

    // ══════════════════════════════════════════════════════════════════════
    //  [V15.4] 研磨屏 P0 机构 · 连击芯片 · 晶弹 / 格挡区 / 活体晶石敌
    //  几何一律来自 getCombatPlayfieldMetrics() / calcPinballComboChipRect() /
    //  机构构件与槽位实体坐标，禁止字面量锚点（铁律 8）。
    // ══════════════════════════════════════════════════════════════════════

    /** 机构调色板（§B.4：黄铜 / 暗铁 / 激活紫 / 金白；禁用元素色与洋红系）。 */
    render_getPinballMechPalette() {
        return V154_MECH_PALETTE;
    },

    /**
     * 研磨屏 5 件 P0 机构硬件层：电磁蘑菇帽、弹射板、回旋闸、弹射洞扣留环、落靶 3 板 + 大奖光带。
     * @returns {number} 实际绘制的机构件数（0 = 盘上无机构，调用方据此不画连击芯片）
     */
    render_drawPinballMechanisms(ctx, options = {}) {
        if (!ctx) return 0;
        const pegs = Array.isArray(this.pegs) ? this.pegs : [];
        const slots = Array.isArray(this.specialSlots) ? this.specialSlots : [];
        const mechPegs = pegs.filter(peg => peg && peg.type === 'mech' && peg.mech);
        const mechSlots = slots.filter(slot => slot
            && (slot.type === 'spinner' || slot.type === 'kickout'
                || slot.type === 'ball_lock' || slot.type === 'jackpot'));
        if (mechPegs.length === 0 && mechSlots.length === 0) return 0;

        const exit = _v154Clamp01(Number(options.exitProgress) || 0);
        const alpha = Math.max(0, 1 - exit * 1.7);
        if (alpha <= 0.02) return 0;
        const P = V154_MECH_PALETTE;
        const nowSec = _v154NowSec();
        const quality = this.perfQualityLevel || 'high';
        const TAU = Math.PI * 2;
        let drawn = 0;

        ctx.save();
        ctx.globalAlpha = alpha;

        // ── 1. 构件硬件（机构钉已在 entities.js 画本体；这里补帽/裙/靶牌/导板质感） ──
        for (const peg of mechPegs) {
            const kind = peg.mech.kind;
            const flash = _v154Clamp01((Number(peg.litTimer) || 0) / 6);

            if (peg.shape === 'barrier' && peg.segment) {
                const seg = peg.segment;
                const thick = Math.max(6, Number(peg.thickness) || 8.5);
                ctx.beginPath();
                ctx.moveTo(seg.x1, seg.y1);
                ctx.lineTo(seg.x2, seg.y2);
                ctx.lineCap = 'round';
                ctx.strokeStyle = P.darkIron;
                ctx.lineWidth = thick + 3.2;
                ctx.stroke();
                ctx.strokeStyle = P.brass;
                ctx.lineWidth = Math.max(1.4, thick - 1.6);
                ctx.stroke();
                ctx.beginPath();
                ctx.moveTo(seg.x1, seg.y1);
                ctx.lineTo(seg.x2, seg.y2);
                ctx.strokeStyle = 'rgba(253, 233, 166, 0.55)';
                ctx.lineWidth = 1.1;
                ctx.stroke();
                // 主动面高光：仅在受击闪亮时点亮激活紫（§B.4 语义）
                const normal = peg.mech.faceNormal;
                if (flash > 0.02 && normal && Number.isFinite(normal.x)) {
                    const nx = normal.x * (thick * 0.34);
                    const ny = normal.y * (thick * 0.34);
                    ctx.beginPath();
                    ctx.moveTo(seg.x1 + nx, seg.y1 + ny);
                    ctx.lineTo(seg.x2 + nx, seg.y2 + ny);
                    ctx.strokeStyle = _v154Rgba(P.active, 0.25 + flash * 0.7);
                    ctx.lineWidth = 2.2;
                    ctx.stroke();
                }
                drawn += 1;
                continue;
            }

            const cx = Number(peg.pos?.x) || 0;
            const cy = Number(peg.pos?.y) || 0;

            if (kind === 'bumper') {
                const r = Math.max(9, Number(peg.radius) || 9);
                ctx.beginPath();
                ctx.arc(cx, cy, r + 5.4, 0, TAU);
                ctx.fillStyle = P.darkIron;
                ctx.fill();
                ctx.strokeStyle = P.darkIronEdge;
                ctx.lineWidth = 1.4;
                ctx.stroke();
                const cap = ctx.createRadialGradient(cx - r * 0.34, cy - r * 0.38, 1.2, cx, cy, r + 1.6);
                cap.addColorStop(0, P.brassHighlight);
                cap.addColorStop(0.52, P.brass);
                cap.addColorStop(1, P.brassShadow);
                ctx.beginPath();
                ctx.arc(cx, cy, r, 0, TAU);
                ctx.fillStyle = cap;
                ctx.fill();
                ctx.strokeStyle = P.darkIronEdge;
                ctx.lineWidth = 1.1;
                ctx.stroke();
                if (quality !== 'low') {
                    ctx.beginPath();
                    ctx.arc(cx, cy, r + 3.4, 0, TAU);
                    ctx.strokeStyle = _v154Rgba(P.brass, 0.55 + flash * 0.45);
                    ctx.lineWidth = 1.3;
                    ctx.stroke();
                }
                if (flash > 0.02) {
                    ctx.beginPath();
                    ctx.arc(cx, cy, r + 6 + flash * 4, 0, TAU);
                    ctx.strokeStyle = _v154Rgba(P.active, flash * 0.85);
                    ctx.lineWidth = 2.4;
                    ctx.stroke();
                }
                drawn += 1;
                continue;
            }

            if (kind === 'drop_target') {
                const down = !!peg.mech.down;
                const pw = 20;
                const ph = 12;
                ctx.save();
                ctx.translate(cx, cy);
                ctx.beginPath();
                ctx.roundRect(-pw / 2, -ph / 2, pw, ph, 3);
                ctx.fillStyle = down ? P.darkIron : P.brass;
                ctx.fill();
                ctx.strokeStyle = P.darkIronEdge;
                ctx.lineWidth = 1.2;
                ctx.stroke();
                // 靶面三道刻线（倒下后转为暗铁凹槽）
                ctx.strokeStyle = down ? 'rgba(184, 134, 59, 0.42)' : 'rgba(7, 6, 12, 0.62)';
                ctx.lineWidth = 1;
                for (let g = -4; g <= 4; g += 4) {
                    ctx.beginPath();
                    ctx.moveTo(-pw / 2 + 2.4, g);
                    ctx.lineTo(pw / 2 - 2.4, g);
                    ctx.stroke();
                }
                if (flash > 0.02) {
                    ctx.strokeStyle = _v154Rgba(P.active, 0.3 + flash * 0.65);
                    ctx.lineWidth = 1.8;
                    ctx.beginPath();
                    ctx.roundRect(-pw / 2 - 1.2, -ph / 2 - 1.2, pw + 2.4, ph + 2.4, 4);
                    ctx.stroke();
                }
                ctx.restore();
                drawn += 1;
                continue;
            }

            // post / 未列出的种类：黄铜立柱（暗铁底座 + 黄铜柱帽）
            const pr = Math.max(3.4, Number(peg.radius) || 4);
            ctx.beginPath();
            ctx.arc(cx, cy, pr + 2.6, 0, TAU);
            ctx.fillStyle = P.darkIron;
            ctx.fill();
            ctx.beginPath();
            ctx.arc(cx, cy, pr + 0.6, 0, TAU);
            ctx.fillStyle = P.brass;
            ctx.fill();
            ctx.strokeStyle = P.darkIronEdge;
            ctx.lineWidth = 1;
            ctx.stroke();
            if (flash > 0.02) {
                ctx.beginPath();
                ctx.arc(cx, cy, pr + 4.2, 0, TAU);
                ctx.strokeStyle = _v154Rgba(P.active, flash * 0.8);
                ctx.lineWidth = 1.8;
                ctx.stroke();
            }
            drawn += 1;
        }

        // ── 2. 槽位件（回旋闸转子 / 弹射洞扣留环 / 大奖光带） ──
        const holdBalls = Array.isArray(this.dropBalls) ? this.dropBalls : [];
        for (const slot of mechSlots) {
            const x1 = Number(slot.x) || 0;
            const y1 = Number(slot.y) || 0;
            const x2 = Number.isFinite(Number(slot.x2)) ? Number(slot.x2) : x1 + 18;
            const y2 = Number.isFinite(Number(slot.y2)) ? Number(slot.y2) : y1 + 8;
            const cx = (x1 + x2) / 2;
            const cy = (y1 + y2) / 2;
            const halfW = Math.max(7, Math.abs(x2 - x1) / 2);

            if (slot.type === 'spinner') {
                const rt = this._pinballRuntime;
                const entry = rt && Array.isArray(rt.spinners)
                    ? rt.spinners.find(item => item && item.slot === slot) : null;
                const omega = Number(entry?.omega) || 0;
                ctx.save();
                // 触发线（横跨两立轨的开口）：激活紫虚线
                ctx.beginPath();
                ctx.moveTo(x1, y1);
                ctx.lineTo(x2, y2);
                ctx.strokeStyle = _v154Rgba(P.active, 0.55 + 0.25 * _v154Pulse(nowSec, 3));
                ctx.lineWidth = 1.8;
                ctx.setLineDash([5, 4]);
                ctx.lineDashOffset = -((nowSec * 26) % 18);
                ctx.stroke();
                ctx.setLineDash([]);
                // 5 叶转子（黄铜桨叶 + 暗铁轴心）
                const angle = nowSec * 1.5 + omega * 0.22;
                const bladeHalf = halfW * 0.92;
                for (let i = 0; i < 5; i++) {
                    const a = angle + (i * Math.PI) / 5;
                    const dx = Math.cos(a) * bladeHalf;
                    const dy = Math.sin(a) * bladeHalf * 0.42;
                    ctx.beginPath();
                    ctx.moveTo(cx - dx, cy - dy);
                    ctx.lineTo(cx + dx, cy + dy);
                    ctx.strokeStyle = P.brass;
                    ctx.lineWidth = 2.2;
                    ctx.stroke();
                }
                ctx.beginPath();
                ctx.arc(cx, cy, 3.1, 0, TAU);
                ctx.fillStyle = P.darkIron;
                ctx.fill();
                ctx.strokeStyle = P.brassHighlight;
                ctx.lineWidth = 1;
                ctx.stroke();
                // 两端轴座
                for (const endX of [x1, x2]) {
                    ctx.beginPath();
                    ctx.arc(endX, (y1 + y2) / 2, 2.6, 0, TAU);
                    ctx.fillStyle = P.darkIron;
                    ctx.fill();
                    ctx.strokeStyle = _v154Rgba(P.brass, 0.9);
                    ctx.lineWidth = 1;
                    ctx.stroke();
                }
                ctx.restore();
                drawn += 1;
                continue;
            }

            if (slot.type === 'kickout' || slot.type === 'ball_lock') {
                const held = holdBalls.find(ball => ball && ball._mechHold && ball._mechHold.slot === slot) || null;
                ctx.save();
                // 弹射洞碗口（暗铁喉部 + 黄铜唇口）
                ctx.beginPath();
                ctx.arc(cx, cy, 12.5, 0, TAU);
                ctx.fillStyle = P.darkIron;
                ctx.fill();
                ctx.strokeStyle = P.brass;
                ctx.lineWidth = 2.2;
                ctx.stroke();
                if (held) {
                    const hold = held._mechHold;
                    const progress = _v154Clamp01((Number(hold.t) || 0) / Math.max(1, Number(hold.dwell) || 1));
                    const ringR = Math.max(11, (Number(held.radius) || 6) + 9);
                    // 符文环：12 段黄铜刻度随停留缓慢旋转
                    const spin = nowSec * 1.25;
                    for (let i = 0; i < 12; i++) {
                        const a = spin + (i * Math.PI) / 6;
                        const inner = ringR - 1.4;
                        const outer = ringR + 2.2;
                        ctx.beginPath();
                        ctx.moveTo(cx + Math.cos(a) * inner, cy + Math.sin(a) * inner);
                        ctx.lineTo(cx + Math.cos(a) * outer, cy + Math.sin(a) * outer);
                        ctx.strokeStyle = i % 3 === 0 ? P.jackpot : P.brass;
                        ctx.lineWidth = i % 3 === 0 ? 1.9 : 1.2;
                        ctx.stroke();
                    }
                    // 扣留进度弧（激活紫 → 金白收口）
                    ctx.beginPath();
                    ctx.arc(cx, cy, ringR + 5.2, -Math.PI / 2, -Math.PI / 2 + TAU * progress);
                    ctx.strokeStyle = progress >= 0.98 ? P.jackpot : P.active;
                    ctx.lineWidth = 2.6;
                    ctx.stroke();
                } else {
                    ctx.beginPath();
                    ctx.arc(cx, cy, 8.4, 0, TAU);
                    ctx.strokeStyle = _v154Rgba(P.brass, 0.42);
                    ctx.lineWidth = 1.2;
                    ctx.setLineDash([3, 4]);
                    ctx.stroke();
                    ctx.setLineDash([]);
                }
                ctx.restore();
                drawn += 1;
                continue;
            }

            // jackpot：金白光带 + 2px 倒计时（窗口未开启时压暗为暗铁牌位）
            const armed = !!slot._pinballArmed || (Number(slot._pinballWindow) || 0) > 0;
            const rectX = Math.min(x1, x2);
            const rectY = Math.min(y1, y2);
            const rectW = Math.max(18, Math.abs(x2 - x1));
            const rectH = Math.max(7, Math.abs(y2 - y1));
            ctx.save();
            ctx.beginPath();
            ctx.roundRect(rectX, rectY, rectW, rectH, 3);
            ctx.fillStyle = armed ? P.jackpot : P.darkIron;
            ctx.globalAlpha = alpha * (armed ? 0.82 + 0.16 * _v154Pulse(nowSec, 2.4) : 0.85);
            ctx.fill();
            ctx.globalAlpha = alpha;
            ctx.strokeStyle = armed ? P.brassHighlight : P.brass;
            ctx.lineWidth = 1.3;
            ctx.stroke();
            if (armed && quality !== 'low') {
                const glow = ctx.createLinearGradient(rectX, rectY, rectX, rectY + rectH);
                glow.addColorStop(0, _v154Rgba(P.jackpot, 0.42));
                glow.addColorStop(1, _v154Rgba(P.jackpot, 0));
                ctx.fillStyle = glow;
                ctx.fillRect(rectX + 1, rectY - 6, rectW - 2, 6);
            }
            const windowFrames = Number(slot._pinballWindow) || 0;
            if (windowFrames > 0) {
                const cap = Math.max(1, Number(CONFIG?.pinball?.jackpot?.windowFrames) || 300);
                const ratio = _v154Clamp01(windowFrames / cap);
                ctx.fillStyle = P.jackpot;
                ctx.fillRect(rectX + 1, rectY + rectH - 2, Math.max(0, (rectW - 2) * ratio), 2);
            }
            ctx.restore();
            drawn += 1;
        }

        ctx.restore();
        return drawn;
    },

    /**
     * 研磨屏连击芯片（263/38/104×14）+ spCharge 细条（右对齐 40×3）。
     * 只有盘上存在机构时才绘制；R1–5 只显示「连击 N」，R6+ 读 `combat_getEffectiveLayerMult('pin')`。
     */
    render_drawGatheringComboChip(ctx, options = {}) {
        if (!ctx) return false;
        if (typeof pinballBoardHasMechanisms === 'function' && !pinballBoardHasMechanisms(this)) return false;
        const exit = _v154Clamp01(Number(options.exitProgress) || 0);
        const alpha = Math.max(0, 1 - exit * 1.7);
        if (alpha <= 0.02) return false;

        const W = Math.max(1, Number(this.width) || 390);
        const chip = calcPinballComboChipRect(W);
        if (!chip) return false;
        // 进度条与芯片同列右对齐（390×844 → 327, 54, 40×3）
        const bar = {
            x: Math.round(chip.x + chip.w - 40),
            y: Math.round(Number(chip.bar?.y) || (chip.y + chip.h + 2)),
            w: 40,
            h: Math.max(2, Math.round(Number(chip.bar?.h) || 3)),
        };
        const label = pinballComboChipLabel(this);
        const led = this.pinballLedger || {};
        const spCap = Math.max(0.001, Number(CONFIG?.pinball?.ledger?.spChargePerGatherCap) || 1.4);
        const spRatio = _v154Clamp01((Number(led.spCharge) || 0) / spCap);
        const P = V154_MECH_PALETTE;

        ctx.save();
        ctx.globalAlpha = alpha;
        // 胶囊底（暗铁）+ 黄铜描边
        ctx.beginPath();
        ctx.roundRect(chip.x, chip.y, chip.w, chip.h, chip.h / 2);
        ctx.fillStyle = 'rgba(10, 14, 24, 0.92)';
        ctx.fill();
        ctx.strokeStyle = P.brass;
        ctx.lineWidth = 1.2;
        ctx.stroke();
        // 左侧三枚黄铜连击刻度（装饰，不承载文本）
        for (let i = 0; i < 3; i++) {
            const tx = chip.x + 6 + i * 3.4;
            ctx.beginPath();
            ctx.moveTo(tx, chip.y + 4.6);
            ctx.lineTo(tx + 2.2, chip.y + chip.h / 2);
            ctx.lineTo(tx, chip.y + chip.h - 4.6);
            ctx.strokeStyle = i === 2 && label.showMult ? P.jackpot : P.brass;
            ctx.lineWidth = 1.3;
            ctx.stroke();
        }
        // 文案：12px 粗体（可读下限），R6+ 用金白强调倍率
        ctx.font = 'bold 12px "Microsoft YaHei", "PingFang SC", sans-serif';
        ctx.textAlign = 'right';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = label.showMult ? P.jackpot : P.ink;
        ctx.fillText(label.text, chip.x + chip.w - 6, chip.y + chip.h / 2 + 0.5);

        // spCharge 细条
        ctx.beginPath();
        ctx.roundRect(bar.x, bar.y, bar.w, bar.h, bar.h / 2);
        ctx.fillStyle = P.darkIron;
        ctx.fill();
        if (spRatio > 0) {
            ctx.beginPath();
            ctx.roundRect(bar.x, bar.y, Math.max(1.4, bar.w * spRatio), bar.h, bar.h / 2);
            ctx.fillStyle = spRatio >= 1 ? P.jackpot : P.active;
            ctx.fill();
        }
        ctx.strokeStyle = _v154Rgba(P.brass, 0.75);
        ctx.lineWidth = 0.8;
        ctx.beginPath();
        ctx.roundRect(bar.x, bar.y, bar.w, bar.h, bar.h / 2);
        ctx.stroke();
        ctx.restore();
        return true;
    },

    /**
     * 自动格挡区渐变带（§B.2 0,526,390,646；pointer-events 不适用：纯画布）。
     * α > 0 仅在敌弹临近（进入 `parryZonePx` 半径）时成立，其余时刻完全不可见。
     */
    render_drawCrystalParryZone(ctx) {
        if (!ctx) return false;
        const metrics = getCombatPlayfieldMetrics(this.width, this.height);
        const zone = Math.max(0, Math.round(Number(metrics?.parryZonePx) || 0));
        if (zone <= 0) return false;
        const lineY = Number.isFinite(this.defeatLineY) ? this.defeatLineY : metrics.defeatLineY;
        const cannonX = Number(metrics.cannonX) || (Number(this.width) || 390) / 2;
        const shots = Array.isArray(this.enemyProjectiles) ? this.enemyProjectiles : [];

        let nearest = Infinity;
        for (const shot of shots) {
            if (!shot || shot.state === 'dead' || shot.state === 'settled' || shot.state === 'reflected') continue;
            const sy = Number(shot.y);
            if (!Number.isFinite(sy) || sy > lineY + 8) continue;
            const d = Math.hypot((Number(shot.x) || 0) - cannonX, lineY - sy);
            if (d < nearest) nearest = d;
        }
        if (!(nearest <= zone)) return false; // 无弹临近 → α 恒 0

        const closeness = _v154Clamp01((zone - nearest) / zone);
        const nowSec = _v154NowSec();
        const bandTop = lineY - zone;
        const width = Number(this.width) || 390;
        const alpha = 0.12 + closeness * 0.42;

        ctx.save();
        // 渐变带：底部（防线侧）最亮，向上淡出
        const band = ctx.createLinearGradient(0, bandTop, 0, lineY);
        band.addColorStop(0, 'rgba(240, 171, 252, 0)');
        band.addColorStop(0.55, `rgba(232, 121, 249, ${(alpha * 0.5).toFixed(3)})`);
        band.addColorStop(1, `rgba(217, 70, 239, ${alpha.toFixed(3)})`);
        ctx.fillStyle = band;
        ctx.fillRect(0, bandTop, width, zone);
        // 上缘警戒虚线
        ctx.beginPath();
        ctx.moveTo(0, bandTop + 0.5);
        ctx.lineTo(width, bandTop + 0.5);
        ctx.strokeStyle = `rgba(240, 171, 252, ${(0.25 + closeness * 0.5).toFixed(3)})`;
        ctx.lineWidth = 1.2;
        ctx.setLineDash([9, 8]);
        ctx.lineDashOffset = -((nowSec * 30) % 17);
        ctx.stroke();
        ctx.setLineDash([]);
        // 格挡可达范围（炮台为圆心的半弧，半径同 parryZonePx）
        ctx.beginPath();
        ctx.arc(cannonX, lineY, zone, Math.PI, Math.PI * 2);
        ctx.strokeStyle = `rgba(217, 70, 239, ${(0.16 + closeness * 0.34).toFixed(3)})`;
        ctx.lineWidth = 1.6;
        ctx.stroke();
        // 两端角标（几何取自 parryButtonRect，禁手写坐标）
        const btn = metrics.parryButtonRect;
        if (btn && Number.isFinite(btn.x) && Number.isFinite(btn.w)) {
            const tickY = bandTop + 6;
            ctx.strokeStyle = `rgba(255, 247, 214, ${(0.3 + closeness * 0.45).toFixed(3)})`;
            ctx.lineWidth = 1.4;
            for (const tx of [btn.x, btn.x + btn.w]) {
                ctx.beginPath();
                ctx.moveTo(tx, tickY);
                ctx.lineTo(tx, tickY + 8);
                ctx.stroke();
            }
        }
        ctx.restore();
        return true;
    },

    /**
     * 敌方晶弹（telegraph 虚线弹道 → flight 形状编码晶体）+ 玩家侧反射晶片。
     * 形状编码：α_flea 细菱形 / α_swoop 三角 / β_spire 六边形；视觉直径 ≥18px。
     */
    render_drawEnemyCrystalProjectiles(ctx) {
        const shots = Array.isArray(this.enemyProjectiles) ? this.enemyProjectiles : [];
        const shards = Array.isArray(this.crystalShards) ? this.crystalShards : [];
        if (shots.length === 0 && shards.length === 0) return 0;
        if (!ctx) return 0;

        const metrics = getCombatPlayfieldMetrics(this.width, this.height);
        const lineY = Number.isFinite(this.defeatLineY) ? this.defeatLineY : metrics.defeatLineY;
        const height = Number(this.height) || 844;
        const nowSec = _v154NowSec();
        const TAU = Math.PI * 2;
        let drawn = 0;

        ctx.save();
        for (const shot of shots) {
            if (!shot || shot.state === 'dead' || shot.state === 'settled' || shot.state === 'reflected') continue;
            const shape = _v154CrystalShotShape(shot);
            const color = _v154CrystalShotColor(shape);
            const sx = Number(shot.x);
            const sy = Number(shot.y);
            if (!Number.isFinite(sx) || !Number.isFinite(sy)) continue;
            // 视觉半径下限 9 → 直径 ≥18px（逻辑检测半径 crystalRadiusPx 只用于碰撞）
            const r = Math.max(9, Number(shot.radius) || 9);

            if (shot.state === 'telegraph') {
                const vx = Number(shot.vx) || 0;
                const vy = Number(shot.vy) || 1;
                const tEnd = Math.max(0, Math.min(height * 1.4, (lineY - sy) / (Math.abs(vy) < 0.001 ? 0.001 : vy)));
                const ex = sx + vx * tEnd;
                const frames = Math.max(0, Number(shot.telegraphFrames) || 0);
                const urgency = _v154Clamp01(1 - frames / 48);
                const laneAlpha = 0.3 + urgency * 0.5;
                // 预警弹道（品红虚线，随时间收紧虚线间距）
                ctx.beginPath();
                ctx.moveTo(sx, sy);
                ctx.lineTo(ex, lineY);
                ctx.strokeStyle = _v154Rgba(color, laneAlpha);
                ctx.lineWidth = 1.4 + urgency * 1.1;
                ctx.setLineDash([7 - urgency * 3, 6]);
                ctx.lineDashOffset = -((nowSec * 34) % 40);
                ctx.stroke();
                ctx.setLineDash([]);
                // 落点预告（马灯式三角）
                ctx.beginPath();
                ctx.moveTo(ex, lineY - 5);
                ctx.lineTo(ex - 5.5, lineY + 4);
                ctx.lineTo(ex + 5.5, lineY + 4);
                ctx.closePath();
                ctx.strokeStyle = _v154Rgba(color, 0.45 + urgency * 0.45);
                ctx.lineWidth = 1.5;
                ctx.stroke();
                // 蓄能晶体（未填充，呼吸）
                const ghost = 0.3 + 0.35 * _v154Pulse(nowSec, 4.2);
                _v154CrystalShotPath(ctx, sx, sy, r * 0.74, shape, nowSec * 0.9);
                ctx.fillStyle = _v154Rgba(color, ghost * 0.55);
                ctx.fill();
                ctx.strokeStyle = _v154Rgba(color, 0.55 + ghost * 0.35);
                ctx.lineWidth = 1.6;
                ctx.setLineDash([4, 4]);
                ctx.stroke();
                ctx.setLineDash([]);
                drawn += 1;
                continue;
            }

            // flight：实心晶体 + 高光芯 + 充能进度环
            _v154CrystalShotPath(ctx, sx, sy, r, shape, Math.atan2(Number(shot.vy) || 0, Number(shot.vx) || 0));
            const body = ctx.createRadialGradient(sx - r * 0.3, sy - r * 0.35, 1, sx, sy, r * 1.15);
            body.addColorStop(0, 'rgba(255, 255, 255, 0.92)');
            body.addColorStop(0.42, _v154Rgba(color, 0.95));
            body.addColorStop(1, _v154Rgba(color, 0.55));
            ctx.fillStyle = body;
            ctx.fill();
            ctx.strokeStyle = _v154Rgba(color, 0.95);
            ctx.lineWidth = 1.8;
            ctx.stroke();
            const charge = Math.max(0, Number(shot.crystalCharge) || 1);
            const filled = _v154Clamp01(Number(shot.filled) || 0);
            if (charge > 1 || filled < 1) {
                ctx.beginPath();
                ctx.arc(sx, sy, r + 3.4, -Math.PI / 2, -Math.PI / 2 + TAU * (filled > 0 ? filled : 0));
                ctx.strokeStyle = _v154Rgba('#f0abfc', 0.7);
                ctx.lineWidth = 1.6;
                ctx.stroke();
            }
            drawn += 1;
        }

        // 反射晶片（玩家侧，朝敌方飞出；菱形 + 拖尾）
        for (const shard of shards) {
            if (!shard || shard.active === false) continue;
            const px = Number(shard.x);
            const py = Number(shard.y);
            if (!Number.isFinite(px) || !Number.isFinite(py)) continue;
            const sr = Math.max(5.5, (Number(shard.radius) || 4) * 1.7);
            const vx = Number(shard.vx) || 0;
            const vy = Number(shard.vy) || 0;
            const speed = Math.hypot(vx, vy);
            if (speed > 0.2) {
                ctx.beginPath();
                ctx.moveTo(px, py);
                ctx.lineTo(px - vx * 4.6, py - vy * 4.6);
                ctx.strokeStyle = 'rgba(240, 171, 252, 0.42)';
                ctx.lineWidth = sr * 0.8;
                ctx.lineCap = 'round';
                ctx.stroke();
            }
            _v154CrystalShotPath(ctx, px, py, sr, 'diamond', nowSec * 6);
            ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
            ctx.fill();
            ctx.strokeStyle = _v154Rgba('#f0abfc', 0.92);
            ctx.lineWidth = 1.5;
            ctx.stroke();
            drawn += 1;
        }

        // 出界保护：不留在画布边缘
        if (drawn === 0) {
            ctx.restore();
            return 0;
        }
        ctx.restore();
        return drawn;
    },

    /**
     * 活体晶石寄生体：围绕敌体的晶簇 + 内核晶面 + β_spire 蓄力弧。
     * 只做叠加层，敌体本体仍由 enemy.draw() 负责（铁律 7：旧渲染不改写）。
     */
    render_drawLivingCrystalEnemies(ctx) {
        const enemies = Array.isArray(this.enemies) ? this.enemies : [];
        const living = enemies.filter(e => e && e.active !== false && e.hp !== 0
            && (e._livingArchetype
                || (typeof e.isLivingCrystalEnemy === 'function' && e.isLivingCrystalEnemy())));
        if (living.length === 0 || !ctx) return 0;

        const nowSec = _v154NowSec();
        const TAU = Math.PI * 2;
        let drawn = 0;
        ctx.save();
        for (const enemy of living) {
            const ex = Number(enemy.pos?.x);
            const ey = Number(enemy.pos?.y);
            if (!Number.isFinite(ex) || !Number.isFinite(ey)) continue;
            const bw = Math.max(24, Number(enemy.width) || 40);
            const bh = Math.max(24, Number(enemy.height) || 40);
            const arche = String(enemy._livingArchetype || '');
            const shape = /swoop/i.test(arche) ? 'triangle' : (/spire/i.test(arche) ? 'hexagon' : 'diamond');
            const color = _v154CrystalShotColor(shape);
            const pulse = _v154Pulse(nowSec, 2.6, ex * 0.03);

            // 1) 品红外溢光（叠加）
            ctx.save();
            ctx.globalCompositeOperation = 'lighter';
            const halo = ctx.createRadialGradient(ex, ey, Math.min(bw, bh) * 0.12, ex, ey, Math.max(bw, bh) * 0.78);
            halo.addColorStop(0, _v154Rgba(color, 0.2 + pulse * 0.12));
            halo.addColorStop(0.62, _v154Rgba(color, 0.09));
            halo.addColorStop(1, _v154Rgba(color, 0));
            ctx.fillStyle = halo;
            ctx.beginPath();
            ctx.ellipse(ex, ey, bw * 0.78, bh * 0.74, 0, 0, TAU);
            ctx.fill();
            ctx.restore();

            // 2) 寄生晶簇：沿体缘 4 处向外的短晶刺
            for (let i = 0; i < 4; i++) {
                const a = nowSec * 0.55 + (i * TAU) / 4 + 0.5;
                const bx = ex + Math.cos(a) * bw * 0.42;
                const by = ey + Math.sin(a) * bh * 0.42;
                const len = 4.6 + pulse * 3.2;
                ctx.beginPath();
                ctx.moveTo(bx + Math.cos(a) * len, by + Math.sin(a) * len);
                ctx.lineTo(bx + Math.cos(a + 2.5) * 3.2, by + Math.sin(a + 2.5) * 3.2);
                ctx.lineTo(bx + Math.cos(a - 2.5) * 3.2, by + Math.sin(a - 2.5) * 3.2);
                ctx.closePath();
                ctx.fillStyle = _v154Rgba(color, 0.72);
                ctx.fill();
                ctx.strokeStyle = 'rgba(255, 255, 255, 0.34)';
                ctx.lineWidth = 0.9;
                ctx.stroke();
            }

            // 3) 内核晶面（原型形状：细菱形 / 三角 / 六边形）
            _v154CrystalShotPath(ctx, ex, ey, Math.min(bw, bh) * 0.26, shape, nowSec * 0.8);
            ctx.fillStyle = _v154Rgba(color, 0.34 + pulse * 0.16);
            ctx.fill();
            ctx.strokeStyle = 'rgba(255, 255, 255, 0.62)';
            ctx.lineWidth = 1.3;
            ctx.stroke();

            // 4) β_spire 蓄力：外弧 + 晶体充能点
            const charge = Math.max(0, Math.floor(Number(enemy._spireCharge) || 0));
            if (charge > 0) {
                const arcR = Math.max(bw, bh) * 0.62;
                for (let i = 0; i < charge; i++) {
                    const a0 = -Math.PI / 2 + i * 0.9;
                    ctx.beginPath();
                    ctx.arc(ex, ey, arcR, a0, a0 + 0.62);
                    ctx.strokeStyle = _v154Rgba('#d946ef', 0.85);
                    ctx.lineWidth = 2.6;
                    ctx.stroke();
                }
                ctx.beginPath();
                ctx.arc(ex, ey - arcR - 6, 2.6 + pulse * 1.2, 0, TAU);
                ctx.fillStyle = '#f0abfc';
                ctx.fill();
            }
            drawn += 1;
        }
        ctx.restore();
        return drawn;
    },

    /** 晶石调色板（品红三档；形状编码优先，色相为辅证）。 */
    render_getCrystalPalette() {
        return V154_CRYSTAL_COLORS;
    },
};

// ────────────────────────────────────────────────────────────────────────────
//  [V15.4] SSOT 调色板与几何小工具（机构零元素色 / 敌弹零元素色）
// ────────────────────────────────────────────────────────────────────────────
const V154_MECH_PALETTE = Object.freeze({
    brass: '#b8863b',
    brassHighlight: '#fde9a6',
    brassShadow: '#7a4e14',
    darkIron: '#2a2233',
    darkIronEdge: '#07060c',
    active: '#a855f7',
    jackpot: '#fff7d6',
    ink: '#f8fafc',
});

/** 敌弹品红系（形状编码优先，色相仅做辅证）。 */
const V154_CRYSTAL_COLORS = Object.freeze({
    diamond: '#f0abfc',
    triangle: '#e879f9',
    hexagon: '#d946ef',
});

function _v154NowSec() {
    return (typeof performance !== 'undefined' && typeof performance.now === 'function'
        ? performance.now()
        : Date.now()) / 1000;
}

function _v154Clamp01(value) {
    const n = Number(value);
    if (!Number.isFinite(n)) return 0;
    return n <= 0 ? 0 : (n >= 1 ? 1 : n);
}

function _v154Pulse(nowSec, speed = 2.4, phase = 0) {
    return 0.5 + 0.5 * Math.sin(nowSec * speed + phase);
}

/** '#rrggbb' + α → 'rgba(...)'（避免调用方拼字符串出错）。 */
function _v154Rgba(hex, alpha = 1) {
    const a = _v154Clamp01(alpha);
    const m = /^#([0-9a-f]{6})$/i.exec(String(hex || ''));
    if (!m) return `rgba(240, 171, 252, ${a})`;
    const int = parseInt(m[1], 16);
    const r = (int >> 16) & 255;
    const g = (int >> 8) & 255;
    const b = int & 255;
    return `rgba(${r}, ${g}, ${b}, ${a})`;
}

/** 原型 → 形状（slim diamond / triangle / hexagon）。 */
function _v154CrystalShotShape(shot) {
    const arche = String(shot?.archetype || '');
    if (/swoop/i.test(arche)) return 'triangle';
    if (/spire/i.test(arche)) return 'hexagon';
    if (/flea/i.test(arche)) return 'diamond';
    const shape = String(shot?.shape || '').toLowerCase();
    if (shape === 'triangle' || shape === 'hexagon' || shape === 'diamond') return shape;
    return 'diamond';
}

function _v154CrystalShotColor(shape) {
    return V154_CRYSTAL_COLORS[shape] || V154_CRYSTAL_COLORS.diamond;
}

/** 形状路径（仅建路径，不填充）：细菱形 / 三角 / 六边形。 */
function _v154CrystalShotPath(ctx, cx, cy, r, shape, rotation = 0) {
    const radius = Math.max(2, Number(r) || 9);
    ctx.beginPath();
    if (shape === 'triangle') {
        for (let i = 0; i < 3; i++) {
            const a = rotation + Math.PI / 2 + (i * Math.PI * 2) / 3;
            const px = cx + Math.cos(a) * radius;
            const py = cy + Math.sin(a) * radius;
            if (i === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
        }
        ctx.closePath();
        return;
    }
    if (shape === 'hexagon') {
        for (let i = 0; i < 6; i++) {
            const a = rotation + (i * Math.PI) / 3;
            const px = cx + Math.cos(a) * radius;
            const py = cy + Math.sin(a) * radius;
            if (i === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
        }
        ctx.closePath();
        return;
    }
    // slim diamond：纵向 1.45× 拉伸的细菱形（横向仍 ≥ 2r，保证视觉 ≥18px）
    const long = radius * 1.45;
    const slim = radius;
    ctx.moveTo(cx, cy - long);
    ctx.lineTo(cx + slim, cy);
    ctx.lineTo(cx, cy + long);
    ctx.lineTo(cx - slim, cy);
    ctx.closePath();
}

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
