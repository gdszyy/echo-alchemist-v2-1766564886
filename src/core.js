/**
 * core.js - 游戏核心引擎层 (重构版 v2 - EventBus 架构)
 * 
 * 变更记录：
 * - 引入 EventBus 事件总线，挂载到 Game 实例
 * - 延迟初始化 SoundManager（首次用户交互后）
 * - 移除 window.audio 全局依赖
 * - 通过 _setAudioInstance 注入音频实例到 audio.js 的代理
 * - 通过 setAudioProvider 注入音频实例到 entities.js
 */

import { 
    META_SHOP_CONFIG, ATTRIBUTES_FOR_SHOP, setDeepValue, CONFIG, RELIC_DB, SKILL_DB 
} from './config.js';
import { RUNE_DB, RUNEWORD_DB } from './rune_config.js';
import { pixiInit, pixiDestroy } from './render/pixi_bridge.js';
import { isPixelArtMode } from './render/art_mode.js';
import { installPixelContextPatches, loadPixelFont } from './render/pixel_canvas.js';
import { applyPixelPaletteToConfig } from './pixel/config_palette.js';

import { 
    Vec2, MarbleDefinition, SpecialSlot, FortuneWheel, TriangleSideWheel, GhostPeg, Peg, DropBall, Enemy, SwordQi, 
    SlashAnim, SonSword, Projectile, CloneSpore, Particle, SlashEffect, CollectionBeam, 
    Shockwave, LaserBeam, FloatingText, EnergyOrb, LightningBolt, FireWave, RuneLoot, showToast, 
    rotateTowards, adjustColorBrightness, lerpColor, lerp, hexToRgba,
    setAudioProvider
} from './entities.js';

import { UIManager, TrainingGround, TruthBook } from './systems.js';
import { ecaEmit, ensureNarrativeProgress } from './campaign/eca_companion.js';
import { grantVolatileAlphaExtract, isCampaign100fMode } from './campaign/campaign_meta_economy.js';

// 导入事件总线
import { eventBus } from './event_bus.js';

// 导入 SoundManager 类和音频代理
import { SoundManager, audio, _setAudioInstance } from './audio.js';

// 导入暗黑炼金哥特室内乐实时音乐引擎 + [Ver 13.7] 方案 C 分轨混合总控
import { MusicEngine } from './music_engine.js';
import { HybridMusicController, StemBgmPlayer } from './audio/stem_bgm_player.js';
import { prepareOpeningMusic } from './audio/bgm_multi_stem.js';
import { fetchAudioPackManifest, getAudioPackMode } from './audio/audio_pack_manifest.js';

// 导入拆分后的子系统
import { game_system } from './game_system.js';
import { game_phase } from './game_phase.js';
import { combat_system } from './combat_system.js';
import { render_system } from './render_system.js';
import { spawn_system } from './spawn_system.js';
import { ui_system } from './ui_system.js';
import { createDefaultModuleLayout } from './pinboard_modules.js';
// [Task 2.4] 导入拆分后的 UI 子模块
import { hud_system } from './ui/hud.js';
import { shop_system } from './ui/shop.js';
import { run_shop } from './ui/run_shop.js';
import { marble_shop_system } from './ui/marble_shop.js';
import { attachPinboardReveal } from './ui/pinboard_reveal.js';
import { rune_launcher_system } from './ui/rune_launcher.js';
import { calc_utils } from './calc_utils.js';
import { tutorial_system } from './tutorial_system.js';
import { game_over_mixin } from './ui/game_over.js';
import { preloadAllSprites } from './render/sprite_renderer.js'; // [Phase 5B] 预加载所有 Sprite Sheet
import { preloadUiBitmaps } from './bitmap_icons.js';

// ==================== 延迟音频初始化 ====================
let _audioInitialized = false;
let _musicEngine = null;
let openingMusic = getAudioPackMode() === 'hybrid' ? prepareOpeningMusic() : null;

/**
 * 订阅游戏事件，驱动音乐自适应（垂直叠层 / 变速）。
 * 事件名取自 event_bus.js 的 EVENT_TYPES（此处用字面量以免扩展 import）。
 */
function _wireMusicAdaptivity(music) {
    // [Ver 13.5] 暗黑炼金哥特室内乐速度档位（告别 148~160 BPM 电子舞曲）
    const BPM_CALM = 96;       // 菜单 / 工坊 / 选遗物 / 分馏仪：圣所管风琴 + 羽管键琴 + 玻璃琴（0 电子底鼓）
    const BPM_BATTLE = 118;    // 战斗 / 试炼：仪式战鼓 + 弓弦大提琴 + 哥特羽管键琴
    const BPM_BOSS = 132;      // Boss 决战：全编暗黑管弦 + 修道院圣咏 + 钟鸣主奏
    const BPM_BOSS_RAGE = 144; // Boss 狂暴：疾速哥特快板 + 铁砧重音

    const ACTIVE_PHASES = new Set(['combat', 'training']);
    let _inBoss = false;
    let _wasActive = false;

    music.setSceneMode('sanctuary');
    music.setIntensity(0.30);
    music.setBpm(BPM_CALM);

    eventBus.on('phase:change', (data) => {
        const to = data && data.to;
        if (to === 'combat' || to === 'training' || to === 'meta' || to === 'gameover') {
            audio.stopWorkshopAmbience?.();
        } else if (to === 'gathering' || to === 'selection' || to === 'workshop') {
            audio.startWorkshopAmbience?.('workshop');
        }
        if (to !== 'combat' && typeof music.setPlayerDanger === 'function') {
            music.setPlayerDanger(0);
        }
        if (_inBoss) return;
        const active = ACTIVE_PHASES.has(to);
        if (active && !_wasActive) {
            music.riser(0.95);
            music.setSceneMode('combat');
            music.setIntensity(0.58);
            music.glideBpm(BPM_BATTLE);
        } else if (!active && _wasActive) {
            music.downlifter(0.9);
            music.setSceneMode('sanctuary');
            music.setIntensity(0.30);
            music.glideBpm(BPM_CALM);
        } else {
            music.setSceneMode(active ? 'combat' : 'sanctuary');
            music.setIntensity(active ? 0.58 : 0.30);
            music.glideBpm(active ? BPM_BATTLE : BPM_CALM);
        }
        _wasActive = active;
    });

    eventBus.on('boss:spawned', (data) => {
        _inBoss = true;
        if (data?.bossId && typeof music.setBossProfile === 'function') {
            music.setBossProfile(data.bossId);
        }
        music.setSceneMode('boss');
        music.impact();
        music.riser(0.85);
        music.setIntensity(0.95);
        music.glideBpm(BPM_BOSS);
    });
    eventBus.on('boss:phase_change', () => {
        if (typeof music.setRage === 'function') music.setRage(true);
        music.riser(0.6);
        music.setIntensity(1.0);
        music.glideBpm(BPM_BOSS_RAGE);
    });
    eventBus.on('boss:defeated', () => {
        _inBoss = false;
        music.clearBossProfile();
        music.downlifter(0.8);
        music.setSceneMode('combat');
        music.setIntensity(0.58);
        music.glideBpm(BPM_BATTLE);
        _wasActive = true;
    });
}

/**
 * 初始化音频系统（应在首次用户交互后调用）
 * 解决浏览器 AudioContext 策略限制
 */
function initAudio() {
    if (_audioInitialized) return;
    _audioInitialized = true;
    
    const instance = new SoundManager({ autoLoadManifest: false });
    
    // 注入到 audio.js 的代理层（所有 import { audio } from './audio.js' 的模块自动生效）
    _setAudioInstance(instance);
    
    // 注入到 entities.js（替代旧的 window.audio Proxy 方案）
    setAudioProvider(instance);
    
    // 通过事件总线广播音频就绪
    eventBus.emit('audio:ready', { audio: instance });

    // Declare the native source before start(), independently of Foley readiness.
    try {
        const synthEngine = new MusicEngine(instance);
        _musicEngine = new HybridMusicController(instance, synthEngine, { opening: openingMusic });
        openingMusic = null;
        _wireMusicAdaptivity(_musicEngine);
        _musicEngine.loadManifest(null, { multiStems: true });
        _musicEngine.start();
        if (typeof window !== 'undefined') {
            window.__music = _musicEngine; // 兼容全部调试指令：__music.setIntensity(1) / __music.setAudioMode('synth') / __music.getStatus()
            window.__audioPack = {
                getStatus: () => _musicEngine.getStatus(),
                setMode: (mode) => _musicEngine.setAudioMode(mode),
                toggleMode: () => _musicEngine.toggleAudioMode(),
                setDanger: (ratio) => _musicEngine.setPlayerDanger?.(ratio),
                setAmbience: (on) => instance.setWorkshopAmbienceEnabled?.(on),
                reload: () => fetchAudioPackManifest(undefined, { force: true }).then((m) => {
                    instance.applyProductionAudioPack(m);
                    return _musicEngine.loadManifest(m, { multiStems: true });
                }),
            };
        }
    } catch (e) {
        console.warn('[Core] HybridMusicController 启动失败：', e);
    }

    // The shared pack is only used for sound effects on this path.
    fetchAudioPackManifest().then((manifest) => {
        instance.applyProductionAudioPack(manifest);
        eventBus.emit('audio:pack_loaded', {
            manifest,
            status: _musicEngine?.getStatus?.() || instance.getAudioPackStatus(),
        });
    }).catch(() => {});

    console.log('[Core] SoundManager + Scheme C Hybrid Audio initialized on user interaction');
    return instance;
}

// ==================== 首次交互监听 ====================
function setupAudioInitListener() {
    const handler = () => {
        if (!_audioInitialized) {
            initAudio();
            window.removeEventListener('click', handler);
            window.removeEventListener('touchstart', handler);
            window.removeEventListener('keydown', handler);
        }
    };
    window.addEventListener('click', handler);
    window.addEventListener('touchstart', handler);
    window.addEventListener('keydown', handler);
}

// 立即设置监听
setupAudioInitListener();

class Game {
    constructor() {
        // ==================== [Task 3.3] 组合模式：将子系统方法绑定到实例 ====================
        // 替代原有的 Object.assign(Game.prototype, ...) Mixin 模式。
        // 通过 bind(this) 将各子系统的方法作为实例方法注入，保持 this 指向正确。
        // 各子系统仍以对象字面量形式维护，无需修改子系统文件。
        const _subsystems = [
            game_system, game_phase, combat_system, render_system, spawn_system,
            ui_system, hud_system, shop_system, rune_launcher_system,
            calc_utils, tutorial_system, game_over_mixin,
            run_shop, marble_shop_system
        ];
        for (const subsystem of _subsystems) {
            for (const [key, val] of Object.entries(subsystem)) {
                if (typeof val === 'function') {
                    // 函数：绑定到当前实例，确保 this 指向正确
                    this[key] = val.bind(this);
                } else if (typeof val !== 'undefined') {
                    // 非函数属性（如 _flyEffectPool、_flyEffectMaxNodes）：
                    // 直接赋值到实例（数组/对象会居于实例上，而非原型链）
                    this[key] = Array.isArray(val) ? [...val] : val;
                }
            }
        }

        // ==================== 事件总线挂载 =====================
        this.eventBus = eventBus;
        
        this.variantLevels = { flying_sword: 1 };
        this.marbleSizeBonus=0;
        this.isVisualEffectActive = false;
        this._relicCombatCinematicFrames = 0;
        this._roundStartRelicHookDelayActive = false;
        this._doomsdayTimerTriggerCount = 0;
        this._continuousLaserFiring = false;  // [照射词条] 持续照射状态标志
        this._continuousLaserState = null;    // [照射词条] 持续照射状态机数据
        this._laserFadeOutFrames = 0;         // [修复] 激光淡出等待帧计数（替代 setTimeout）
        this._roundFirstShotId = null;        // [剑刃风暴] 回合首发子弹ID
        this._bladeStormProjectile = null;    // [剑刃风暴] 绑定的首发子弹
        this._bladeStormTimer = 0;            // [剑刃风暴] 触发计时器
        this.isWheelSpinning = false;
        this.canvas = document.getElementById('gameCanvas'); 
        this.ctx = this.canvas.getContext('2d');
        this.pinboardReveal = attachPinboardReveal(this);
        // [像素风] 像素模式：主画布改为低分辨率美术像素缓冲（sys_resize 计算 pixelLayout），
        // ctx 装最近邻/像素字体/无模糊补丁；PixiJS 不初始化，全部特效走 Canvas 2D 后备路径，
        // 保证所有画面落在同一张像素网格上。见 docs/design/pixel_art_mode.md。
        this.pixelArtMode = isPixelArtMode();
        this.pixelLayout = null;
        if (this.pixelArtMode) {
            installPixelContextPatches(this.ctx, () => this.pixelLayout);
            loadPixelFont();
            // 配置里的属性色 / 材质色统一到像素调色板（世界、特效、DOM 标签共用一套颜色）
            applyPixelPaletteToConfig(CONFIG);
        }
        // [PixiJS 迁移] 初始化 WebGL 渲染管线（双层 Canvas Overlay）
        this._pixiReady = this.pixelArtMode ? false : pixiInit();
        this.boardTilt = { current: { x: 0, y: 0 }, target: { x: 0, y: 0 }, enabled: false };
        this.phase = 'meta'; 
        this.marblesPool = []; 
        this.selectedMarbles = []; 
        this.marbleQueue = []; 
        this.ammoQueue = []; 
        this.collectionBeams = [];
        this.skillPoints = 0;
        this.difficultyGrowthFactor = 1.0; 
        this.currentPlayerPower = 0;
        this.pinkPegCount = 0;      
        this.hasCombatWall = false; 
        this.unlockedSlots = ['multicast', 'skill_point']; // 初始特殊槽默认开启连射槽 + 技能槽
        this.slotCount = 2; // 初始 2 个随机槽位
        this.activeSkills = []; // 当前装备到技能栏的技能（equippedSkillIds 的有序映射）
        this.unlockedSkills = []; // [技能装配] 已解锁技能池（四类来源并集，可超过装备上限）
        this.equippedSkillIds = []; // [技能装配] 玩家选择装备的技能 id（≤ maxEquippedSkills）
        this._seenSkillIds = new Set(); // [技能装配] 上次池快照，用于识别「本次新解锁」以自动装备
        this.purchasedSkillIds = []; // [技能来源扩展] 局内商店购买解锁的技能 id 列表
        this.firstSkillChargeUnlocked = false; // [v13.0] 初始零技能，首次技能充能满条后觉醒解锁首技
        this.skillLevels = {}; // [v13.0] 技能局内等级映射 { [skillId]: 1..3 }
        this._activeRunewordIds = new Set(); // [技能来源扩展] 当前激活词条 id 集合（由 ui_updateRuneGrid 写入）
        this.pegs = [];
        this.enemies = []; 
        this.specialSlots = []; 
        this.dropBalls = []; 
        this.projectiles = []; 
        this.particles = [];
        // [Perf] 粒子分模式计数表 - 替代 this.particles.filter(p=>p.mode==='X').length 的 O(N) 扫描
        // 维护契约：所有 push 必走 spawn_createParticle / spawn_pushParticleWithLimit；
        // 所有删除必走 game_phase.js 的两指针压缩循环（同步 -- 计数）。
        this.particleCounts = { wind_slash: 0, line: 0, ember: 0, mist: 0, shard: 0, spark: 0, smoke: 0, venom: 0 };
        // [Perf] 粒子对象池 - 复用 Particle 实例，规避每帧 50-100 次 new 触发的 GC 停顿
        this._particlePool = [];
        this.shockwaves = [];
        this.floatingTexts = []; 
        this.rainbowBuffer = []; 
        this.lightningBolts = []; 
        this.pendingShots = []; 
        this.burstQueue = []; 
        this.sonSwordQueue = []; 
        this.swordQis = []; 
        this.ownedRelics = [];
        this.potionAlchemyUnlocked = true; // [v13.0] 符文炼药/合技炼成默认常驻开放
        this.preparedPotionSpell = null;
        this.knownPotionSpellIds = [];
        this.potionRecipeHistory = [];
        this._potionAlchemyDraft = null;
        this._selectedPotionRuneIndices = new Set();
        this.relicSelectionCount = 0; // 遗物选择计数器（用于前三次推荐逻辑）
        this.pendingRoundStartRewards = []; // 下一回合开始统一结算的延迟奖励队列
        this._roundStartResolverActive = false;
        this._roundStartBannerActive = false; // 回合开始横幅保护标志，横幅期间防止 phase_combat_update 触发敌人行动
        this.spores = []; 
        this.fireWaves = []; 
        this.healWaves = []; // 扩散治疗波特效数组
        this.sonSwords = [];
        this.windAnchors = []; 
        this.activeWindMatrices = []; 
        this.windMatrixDuration = 40; 
        // [Ver 13.1] 八大超凡精炼战场持续实体
        this.scorchedCells = [];
        this.icePillars = [];
        this.swordWalls = [];
        this.lightningRods = [];
        this.screenShake = 0; 
        this._hitstopFrames = 0;
        this._hitstopTotalFrames = 0;
        this._hitstopCooldown = 0;
        this._critFlashFrames = 0;
        this._bypassParticlesThisFrame = 0;
        this.isChargingShot = false;    
        this.chargeProgress = 0;        
        this.pendingFireVelocity = null;
        this.isReloading = false;       
        this.reloadProgress = 0;        
        this.orbitalAngle = 0;          
        this.spinBoost = 0;             
        this.showDamageNumbers = true;  
        this.energyOrbs = []; 
        this.rewardDropEffects = []; // 遗物/精华掉落特效数组
        this.greedyWheelEffects = [];
        this.doomsdayClockEffects = []; // 末日计时器遗物专属钟面演出
        this.fortuneWheel = new FortuneWheel(this);
        // [triangle 布局专属] 底部左右倍率转盘（初始为空数组，在 phase_gathering_initPachinko 中根据布局初始化）
        this.triangleSideWheels = [];
        // [diamond 布局专属] 裂变回响虚影钉子数组
        this.ghostPegs = [];
        this.unlockedWeights = { ...CONFIG.probabilities };
        this.guaranteedNextRound = [];
        this.assimilationBoostRounds = {}; // { marbleType: roundsLeft }（旧字段，兼容保留）
        this.doubleAssimilationBoostRounds = {}; // { marbleType: roundsLeft }
        this.pendingSelectionMode = null;
        this.selectionMode = 'standard';
        this.selectionRequiredCount = CONFIG.gameplay.selectionReq || 3;
        this.selectionInjectedRune = null;
        this.selectionPreviewState = null;
        this.selectionRerollUsed = false;
        this.relicRerollUsed = false;
        this._lastRelicSelectionOptions = null;
        this.relicOverlayReturnState = null;
        this.fateMomentContext = null;
        this.replaceAmmoContext = null; // [tsk-668f3dba] 替换当前子弹阶段上下文
        this._chargedAmmoQueue = null; // [ammo-replace] 充能子弹（上回合 marbleQueue 编译的 recipe），用于研磨后替换界面
        // [bullet-charge-fix] 上一回合战斗实际使用的子弹快照（在 phase_startCombatPhase 中拍下），
        // 用作下回合「子弹充能」/「精华触发时充能子弹」的真实数据源，避免使用 marbleQueue 误用未发射的子弹。
        this._lastFiredAmmoSnapshot = null;
        this.isDragging = false; 
        this.dragStart = new Vec2(0,0); 
        this.dragCurrent = new Vec2(0,0); 
        this.lastMousePos = new Vec2(0,0); 
        this.currentSession = null; 
        this.gatheringSessions = [];
        this.isTiltingGrip = false;
        this.gripStartPos = new Vec2(0, 0); 
        this.gameOver = false; 
        this.defeatLineY = 570; 
        this.combatGridTopY = 90; // 战斗网格第一行敌人中心 Y（由 sys_resize 动态计算并覆盖）
        this.combatSideInset = 0;
        this.combatGridLeftX = 0;
        this.combatGridRightX = this.width;
        this.combatGridWidth = this.width;
        this.timeScale = 1.0; 
        this.round = 1; 
        this.score = 0; 
        this.scoreMultiplier = 1.0; 
        this.hudExpanded = false; 
        this.roundDamage = 0; 
        this.prevRoundDamage = 0; 
        this.currentShotDamage = 0; 
        this.currentShotDamageByAttr = {}; 
        this.shotDamageHistory = []; 
        this.shotIdCounter = 0; 
        this.shotDamageMap = new Map(); 
        this.roundDamageHistory = [];
        this.currentViewingRound = 0;
        // 实时伤害统计：滑窗 DPS + rAF 节流刷新
        this._damageRecentSamples = []; // [{t, amount}] 用于计算最近窗口 DPS
        this._dps = 0;                  // 当前瞬时 DPS（基于 _dpsWindowMs 滑窗）
        this._dpsWindowMs = 3000;       // DPS 滑窗大小（毫秒）
        this._damageStatsRafScheduled = false; // rAF 节流标志，避免每帧多次重建
        this.isEnemyTurn = false;      
        this.enemyTurnTimer = 0;       
        this.enemyWaveY = 0;       
        this.enemyWaveActive = false; 
        this.waveSpeed = 4;        
        this.waveMomentumTimer = 0;
        this.nextRoundHpMultiplier = 1; 
        this.baseTimeScale = 1.0;
        this.frameDamageAccumulator = 0; 
        this.slowMotionTimer = 0;        
        this.slowMotionThreshold = 100;  
        this.saveData = { currency: 0, runeFragments: 0, resources: { rune_fragments: 0 }, upgrades: {}, temporaryUpgrades: {}, unlockedItems: [], highScore: 0, debugStartRelicId: null, debugStartRelicIds: [] };
        this.saveData.onboarding = { version: 1, mode: 'guided', completedRuns: 0 };
        this.runCurrency = 0;
        // ==================== 本局统计字段 ====================
        this.runKillCount = 0;          // 本局击杀数
        this.runDamageTotal = 0;
        this.runDamagePartial = false;
        this.runRuneFragmentsGained = 0; // 本局获得的符文碎片数
        this.bossDefeatedLog = [];       // 本局击败的 Boss 记录 [{bossId, bossName, round, isBigBoss}]
        this.runewordKillCount = 0;      // [词条 Hook] 嗜血初锋: 本局击杀累计数，跨回合持久

        // ==================== [v2 钉板模块化] 模块系统状态 ====================
        this.unlockedModuleTypes = []; // legacy save compatibility only; placement uses ownedModuleComponents.
        this.unlockedModuleSlots = CONFIG.gameplay.moduleDefaultSlots || 3;
        this.currentModuleLayout = createDefaultModuleLayout(
            (CONFIG.gameplay.moduleCols || 4) * (CONFIG.gameplay.moduleRows || 3),
            this.unlockedModuleSlots
        );
        this.ownedModuleComponents = [];
        this.pinboardCollectionVersion = 1;
        this.pinboardPacks = [];
        this.pinboardCleaners = 0;
        this.pinboardStarterSeeded = false;
        this.pinboardBonusStage = null;
        this.pinboardStartUpgradesApplied = false;
        this.pendingFusions = [];

        // ==================== [v2 局内商店 + 符文碎片经济] ====================
        this.runFragments = 0;
        // [Ver 13.1/13.3] 概率淬火、R3 首炼券与已觉醒超凡形态图鉴状态
        this.runRefineCount = 0;
        this.firstRefineTicket = false;
        this._firstRefineTicketGranted = false;
        this.discoveredRefinementForms = [];
        this.runShopInventory = [];
        this.runShopRefreshes = 0;
        this._runShopOpenedRound = -1;
        this.runShopNextOfferRound = CONFIG.gameplay.runShopFirstOfferRound || 3;
        this.runShopActiveUntilRound = 0;
        this.runShopLastArrivalRound = 0;
        this.runShopScheduleStartRound = 1;
        this.runShopScheduleGap = Math.max(1, (this.runShopNextOfferRound || 3) - 1);
        this.runShopStarterBoostClaimed = false;
        this.runShopStarterBoostDamageAmount = 0;
        this.runShopStarterBoostDamageRounds = 0;
        this._runShopInventoryGeneratedForRound = 0;

        // ==================== 符文词条系统状态变量 ====================
        // Task 1: 数据结构升级 - runeInventory 和 runeGrid 存储对象格式 { id: string, level: number }
        // 例如: { id: 'rune_pyro_1', level: 1 }
        this.runeInventory = [];
        this.runeGrid = Array(9).fill(null);
        this.activeRunewordStats = {};
        this.activeRunewordEffects = {}; // [词条 Hook] effectId -> { level, params } 的映射，供战斗层读取
        this.runeLootItems = [];

        this.sys_loadSaveData();
        this.sys_resize();
        this.sys_setupInputs(); 
        this.currentRows = CONFIG.gameplay.rows; 
        this.boardBottomY = 0;
        // ==================== 钉盘形态遗物状态字段 ====================
        // boardLayout: 异型布局枚举，可选值：
        //   'default'         - 标准交错矩形（默认）
        //   'triangle'        - 三角形布局（顶行最宽，每行递减1列）
        //   'diamond'         - 菱形布局（前半扩展，后半收缩）
        //   'sparse'          - 稀疏间隔（偶数行正常，奇数行减4列居中）
        //   'mirror_sync'     - 镜像同步（列数减2，奇偶行对齐不交错）
        //   'wide_narrow'     - 宽窄交替（偶数行+2列，奇数行-2列）
        this.boardLayout = 'default';
        // [概率分析] 当前布局类型（由 phase_gathering_initPachinko 存储）
        this.currentLayout = 'default';
        // [概率分析] 落点分布缓存（由 _updateDropDistribution 更新）
        this._dropDistribution = null;
        this._heatmapData = null;
        
        // [注意] 不在此处手动隐藏 .ui-overlay 元素。
        // 面板的显示/隐藏状态由 phase_switchPhase -> ui_updateUI 统一管理。
        // 手动隐藏会导致 phase-meta 在初始化时被隐藏后无法正确恢复（主页闪现消失 Bug）。
        
        // [Perf] 监听器具名化 + 重复注册保护
        // 之前匿名箭头闭包持有 game 实例，无法 GC；重启 / hot-reload 时也会重复注册。
        // 现在保存到实例字段，destroy() 时可以彻底清除。
        if (!this._onWindowResize) {
            this._onWindowResize = () => {
                this.ui_updatePCLayout();
                this.sys_resize();
            };
            window.addEventListener('resize', this._onWindowResize);
        }
        // [BUGFIX] 用 ResizeObserver 监听 game-container 尺寸变化，
        // 确保页面首次渲染后（CSS aspect-ratio 计算完成）canvas 尺寸能被正确设置。
        if (!this._resizeObserver) {
            this._resizeObserver = new ResizeObserver(() => {
                const rect = document.getElementById('game-container').getBoundingClientRect();
                if (this._displayWidth !== Math.round(rect.width) || this._displayHeight !== Math.round(rect.height)) {
                    this.sys_resize();
                }
            });
            this._resizeObserver.observe(document.getElementById('game-container'));
        }
        // 初始化时立即执行一次 PC 布局检测
        this.ui_updatePCLayout();
        this.ui = new UIManager();
        this.truthBook = new TruthBook(this);
        this.trainingGround = new TrainingGround(this);

        // ==================== 注册事件总线监听器 ====================
        this._setupEventListeners();

        // 最后切换到 meta 阶段
        this.phase_switchPhase('meta');

        // ==================== 自适应性能监控状态 ====================
        // 当前特效等级：'high' | 'medium' | 'low'
        this.perfQualityLevel = 'high';
        // [Perf] shadowBlur 全局开关 - 由 perfQualityLevel 同步驱动；particles.js / entities.js 引用此布尔
        // 像素模式下模糊光晕恒关（ctx 补丁同样把 shadowBlur 钉为 0，这里让走 sb() 的路径提前短路）
        this.shadowBlurEnabled = !this.pixelArtMode && CONFIG.performance.high.shadowBlurEnabled !== false;
        // FPS 滑动平均采样缓冲区（存储最近 N 帧的帧时间，单位 ms）
        this._fpsSamples = [];
        // 上一帧的时间戳（由 sys_loop 更新）
        this._lastFrameTime = 0;
        // 当前滑动平均 FPS（只读，由 sys_loop 计算）
        this.avgFps = 60;
        // 降级计时器（秒）：连续低帧时累加，达到阈值才真正降级
        this._perfDownTimer = 0;
        // 升级计时器（秒）：连续高帧时累加，达到阈值才真正升级
        this._perfUpTimer = 0;
        // 手动性能模式：null = 自动自适应；'high'|'medium'|'low' = 手动锁定
        this._perfManualMode = null;
        // [省电] 主循环节流/暂停状态
        this._lastRenderTime = 0;   // 上一渲染帧时间戳（静态阶段降帧节流用）
        this._loopStopped = false;  // 循环是否被后台 visibilitychange 硬停
        this._rafId = null;         // 当前 requestAnimationFrame 句柄（用于 cancel）
        // [Phase 5B] 预加载所有 Sprite Sheet（在游戏循环开始前触发异步加载）
        // 像素模式下敌人/首领/背景/发射器由程序化像素画绘制，不再预加载这些位图
        if (!this.pixelArtMode) {
            preloadAllSprites();
            preloadUiBitmaps();
        }
        // [省电] 注册页面可见性监听（后台硬停循环 + 挂起音频）
        this.sys_setupVisibilityHandling();
        // 启动游戏主循环
        this.sys_loop();
    }

    /**
     * 注册核心事件监听器
     * 将事件总线与游戏子系统连接
     * @private
     */
    _setupEventListeners() {
        // 阶段变化事件
        this.eventBus.on('phase:change', (data) => {
            // 其他子系统可以监听此事件来响应阶段变化
            // 例如：音频系统可以根据阶段切换背景音乐
        });

        // 伤害事件
        this.eventBus.on('damage:dealt', (data) => {
            // 可用于伤害统计面板的实时更新
            // [技能充能系统] 子弹击中敌人时充能（仅战斗阶段）
            if (this.phase === 'combat' && !data.killed) {
                const hitX = data.hitX || (data.enemy ? data.enemy.pos.x : this.width / 2);
                const hitY = data.hitY || (data.enemy ? data.enemy.pos.y : this.height / 2);
                this.combat_skillCharge_onHit(hitX, hitY, false);
            }
        });

        // 波次推进事件
        this.eventBus.on('wave:advance', (data) => {
            // 可用于触发波次相关的 UI 更新
        });

        // 敌人死亡事件
        this.eventBus.on('enemy:killed', (data) => {
            // 可用于成就系统、掉落系统等
            // [技能充能系统] 击杀敌人时额外充能（仅战斗阶段）
            if (this.phase === 'combat') {
                const hitX = data.hitX || (data.enemy ? data.enemy.pos.x : this.width / 2);
                const hitY = data.hitY || (data.enemy ? data.enemy.pos.y : this.height / 2);
                this.combat_skillCharge_onHit(hitX, hitY, true);
            }
            // [本局统计] 累计击杀数
            this.runKillCount = (this.runKillCount || 0) + 1;
        });

        // 音频就绪事件
        this.eventBus.on('audio:ready', (data) => {
            console.log('[Game] Audio system ready');
        });

        // [难度平衡] Boss 被击杀事件：触发战后高压因子
        this.eventBus.on('boss:defeated', (data = {}) => {
            const encounterId = data?.boss?.marchBossEncounterId;
            if (isCampaign100fMode(this) && encounterId) {
                const ringId = data.ringId || data.boss?.ringId || this.campaignMarchEngine?.currentRingId;
                const isDeepRing = ringId === 'ring_beta' || ringId === 'ring_core'
                    || (!ringId && (Number(data.round ?? this.round) || 0) >= 61);
                const isBigBoss = Boolean(data.isBigBoss || data.boss?.isBigBoss);
                grantVolatileAlphaExtract(this, isDeepRing || isBigBoss ? 30 : 15, {
                    sourceId: `boss_extract:${encounterId}`,
                });
            }
            this.postBossMultiplier = 1.3;
            this.postBossSurgeRoundsLeft = 3;
            // [Task C.2] 战后高压期：3 回合内双词缀精英概率临时提升 25%
            this.postBossRoundsLeft = 3;
            showToast('⚠️ 首领余波：接下来 3 回合敌军进入高压反扑');
            console.log('[DifficultyBalance] 首领击杀，战后高压因子激活: x1.3，持续3回合，双词缀精英概率提升25%');
            // [本局统计] 记录 Boss 击败日志
            if (!this.bossDefeatedLog) this.bossDefeatedLog = [];
            const defeatedBossId = data.bossId || (data.boss && data.boss.bossType) || 'unknown';
            const defeatedKey = String(defeatedBossId).replace(/^boss_/, '');
            this.bossDefeatedLog.push({
                bossId:    defeatedBossId,
                bossName:  data.bossName || (data.boss && data.boss.bossName) || 'Boss',
                round:     this.round,
                isBigBoss: !!(data.isBigBoss || (data.boss && data.boss.isBigBoss) || false),
            });
            const np = ensureNarrativeProgress(this);
            const clearedAct = Math.min(5, Math.max(1, Math.ceil((this.round || 1) / 20)));
            if (clearedAct > (np.highestActCleared || 0)) np.highestActCleared = clearedAct;
            ecaEmit(this, 'boss_defeated', { bossKey: defeatedKey, round: this.round });
            if (defeatedKey === 'arche' && isCampaign100fMode(this)
                && data.boss?._legalCampaignArcheKill && !this.gameOver) {
                this._r100CampaignVictoryPending = true;
                this.gameOver = true;
                this.sys_invalidateRunLifecycle?.('gameover');
                if (typeof this._gameover_triggerPhase === 'function') {
                    this._gameover_triggerPhase(this.round, null, { victory: true, isCampaignArcheVictory: true });
                }
                return;
            }
            // [Boss 调度] 根据击杀用时计算延期回合数，并预定下一个 Boss
            const cfg = CONFIG.balance.bossRounds;
            const spawnCount = this._bossSpawnCount || 0;
            const delayMaxBossIndex = (cfg && cfg.delayMaxBossIndex) || 3;
            let extraDelay = 0;
            // 第三个 Boss 之后（已生成数量 >= delayMaxBossIndex）不再延期
            if (spawnCount < delayMaxBossIndex) {
                const spawnRound = this._lastBossSpawnRound || this.round;
                const killDuration = this.round - spawnRound; // 击杀用了多少回合
                const fastThreshold = (cfg && cfg.delayFastKillThreshold) || 2;
                const midThreshold  = (cfg && cfg.delayMidKillThreshold)  || 3;
                const fastDelay     = (cfg && cfg.delayFastKillRounds)    || 2;
                const midDelay      = (cfg && cfg.delayMidKillRounds)     || 1;
                if (killDuration <= fastThreshold) {
                    extraDelay = fastDelay;
                } else if (killDuration <= midThreshold) {
                    extraDelay = midDelay;
                }
                if (extraDelay > 0) {
                    console.log(`[BossSchedule] 首领击杀用时 ${killDuration} 回合，延期 ${extraDelay} 回合`);
                }
            } else {
                console.log(`[BossSchedule] 第 ${spawnCount} 个首领已超过延期限制（${delayMaxBossIndex}），不延期`);
            }
            this.spawn_scheduleNextBoss(extraDelay);
        });

        // [Task 3.2] 注册 UI 层 EventBus 监听器
        // ui_initEventListeners: 全局 UI 事件（色差特效、全屏闪光）
        // hud_initEventListeners: HUD 事件（弹药动画、命中进度、技能充能）
        this.ui_initEventListeners();
        this.hud_initEventListeners();
        // [新手教程] 检测是否为首次游玩，触发教程
        this.tutorial_checkAndStart();
    }

    /**
     * [Perf] 释放全局监听器，避免重启 / hot-reload 时旧 game 实例无法 GC。
     * 当前未在显式重启入口调用，但提供给开发者工具与未来重构使用。
     */
    destroy() {
        if (this._onWindowResize) {
            window.removeEventListener('resize', this._onWindowResize);
            this._onWindowResize = null;
        }
        if (this._resizeObserver) {
            try { this._resizeObserver.disconnect(); } catch (e) {}
            this._resizeObserver = null;
        }
        // [PixiJS 迁移] 释放 WebGL 渲染管线资源
        pixiDestroy();
    }
}

// [Task 3.3] 已移除 Object.assign(Game.prototype, ...) Mixin 模式。
// 各子系统方法现在通过构造函数中的 bind(this) 注入为实例方法（组合模式）。
// 详见 .cursor/rules/global.md 第 5 节「子系统扩展规范」。

/** 获取当前音乐引擎实例（首次用户交互后才存在，否则为 null） */
function getMusic() { return _musicEngine; }

export { SoundManager, Game, audio, eventBus, initAudio, MusicEngine, HybridMusicController, StemBgmPlayer, getMusic };
