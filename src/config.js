/**
 * config.js - 游戏配置与数据层
 * 
 * 职责：
 * - 存放所有游戏常量、配置、平衡性数值
 * - 词缀字典、属性定义、商店商品列表
 * - NPC对话文本、大地图节点数据（未来扩展）
 * 
 * 优势：
 * - AI 可以在不破坏代码结构的情况下调整游戏平衡
 * - 数据与逻辑分离，便于维护和调试
 */

// ==================== 商店配置 ====================

const META_SHOP_CONFIG = {
    // 商店货币定义：每种元素类型的符文均可作为货币
    resources: {
        rune_fragments:  { id: 'rune_fragments',  name: '符文碎片', icon: '🔮', color: '#a855f7' },
        alchemy_essence: { id: 'alchemy_essence', name: '炼金精华', icon: '✨', color: '#fbbf24' },
        rune_pyro:      { id: 'rune_pyro',      name: '火焰符文', icon: '🔥', color: '#ef4444', element: 'pyro' },
        rune_cryo:      { id: 'rune_cryo',      name: '冰霜符文', icon: '❄️', color: '#60a5fa', element: 'cryo' },
        rune_lightning: { id: 'rune_lightning', name: '闪电符文', icon: '⚡',    color: '#facc15', element: 'lightning' },
        rune_bounce:    { id: 'rune_bounce',    name: '弹射符文', icon: '🔄', color: '#a3e635', element: 'bounce' },
        rune_pierce:    { id: 'rune_pierce',    name: '穿透符文', icon: '↗️', color: '#f97316', element: 'pierce' },
        rune_scatter:   { id: 'rune_scatter',   name: '散射符文', icon: '🔱', color: '#c084fc', element: 'scatter' },
        rune_laser:     { id: 'rune_laser',     name: '激光符文', icon: '☄️', color: '#34d399', element: 'laser' }
    },
    upgrades: [
        // ===== 通用升级（符文碎片） =====
        {
            id: 'defense_line',
            category: 'defense',
            name: '防线加固',
            desc: '减少初始生成的敌人行数。',
            icon: '🛡️',
            maxLevel: 2,
            cost: { resourceId: 'rune_fragments', values: [3, 8], type: 'fixed' },
            effect: { path: 'gameplay.startRows', valuePerLevel: -1, type: 'add' }
        },
        {
            id: 'relic_choice',
            category: 'resource',
            name: '博学多才',
            desc: '增加遗物选择时的可选数量。',
            icon: '📚',
            maxLevel: 2,
            cost: { resourceId: 'rune_fragments', values: [5, 15], type: 'fixed' },
            effect: { path: 'gameplay.relicChoiceNum', valuePerLevel: 1, type: 'add' }
        },
        {
            id: 'base_damage_up',
            category: 'attribute',
            name: '火药改良',
            desc: '所有子弹的初始基础伤害提升。',
            icon: '💥',
            maxLevel: 5,
            cost: { resourceId: 'rune_fragments', base: 4, growth: 1.5, type: 'exponential' },
            effect: { path: 'gameplay.baseDamage', valuePerLevel: 1, type: 'add' }
        },
        {
            id: 'sp_capacity',
            category: 'resource',
            name: '能量容器',
            desc: '插升技能点(SP)的最大存储上限。',
            icon: '⚡',
            maxLevel: 5,
            cost: { resourceId: 'rune_fragments', base: 6, growth: 2.0, type: 'exponential' },
            effect: { path: 'gameplay.maxSkillPoints', valuePerLevel: 1, type: 'add' }
        },
        {
            id: 'assimilation_boost',
            category: 'attribute',
            name: '同化共鸣',
            desc: '提升所有属性的基础同化概率。',
            icon: '🧪',
            maxLevel: 5,
            cost: { resourceId: 'rune_fragments', base: 3, growth: 2.0, type: 'exponential' },
            effect: { path: 'gameplay.assimilationChance', valuePerLevel: 0.02, type: 'add_all' }
        },

        // ===== 火焰系升级（火焰符文） =====
        {
            id: 'pyro_efficiency',
            category: 'attribute',
            name: '纯净燃油',
            desc: '提升 [火焰] 属性单层提供的热量值。',
            icon: '🔥',
            maxLevel: 5,
            cost: { resourceId: 'rune_pyro', base: 2, growth: 1.5, type: 'exponential' },
            effect: { path: 'balance.pyroAmount', valuePerLevel: 0.2, type: 'add' }
        },
        {
            id: 'init_weight_bounce',
            category: 'attribute',
            name: '弹性增幅',
            desc: '增加初始弹珠中 [反弹] 属性的权重。',
            icon: '🔄',
            maxLevel: 10,
            cost: { resourceId: 'rune_bounce', base: 1, growth: 1.4, type: 'exponential' },
            effect: { path: 'probabilities.bounce', valuePerLevel: 10, type: 'add' }
        },

        // ===== 冰霜系升级（冰霜符文） =====
        {
            id: 'cryo_efficiency',
            category: 'attribute',
            name: '极寒晶核',
            desc: '提升 [冰霜] 属性单层提供的冷冻值。',
            icon: '❄️',
            maxLevel: 5,
            cost: { resourceId: 'rune_cryo', base: 2, growth: 1.5, type: 'exponential' },
            effect: { path: 'balance.cryoAmount', valuePerLevel: 0.2, type: 'add' }
        },

        // ===== 闪电系升级（闪电符文） =====
        {
            id: 'sp_regen',
            category: 'resource',
            name: '雷光充能',
            desc: '每回合首次射击造成伤害后，每级额外填充 3% 技能充能条，满级每回合最多 9%。额外充能的 35% 保留，其余会衰减。',
            icon: '⚡',
            maxLevel: 3,
            cost: { resourceId: 'rune_lightning', base: 2, growth: 1.8, type: 'exponential' },
            effect: { path: 'gameplay.skillChargeFirstShotBonus', valuePerLevel: 0.03, type: 'add' }
        },

        // ===== 穿透系升级（穿透符文） =====
        {
            id: 'init_weight_pierce',
            category: 'attribute',
            name: '穿透解锁',
            desc: '解锁并增加初始 [穿透] 属性的权重。',
            icon: '↗️',
            maxLevel: 10,
            cost: { resourceId: 'rune_pierce', base: 2, growth: 1.5, type: 'exponential' },
            effect: { path: 'probabilities.pierce', valuePerLevel: 8, type: 'add' }
        },

        // ===== 激光系升级（激光符文） =====
        {
            id: 'laser_focus',
            category: 'attribute',
            name: '聚焦透镜',
            desc: '提升 [激光] 属性的初始射程/穿透深度。',
            icon: '🔦',
            maxLevel: 5,
            cost: { resourceId: 'rune_laser', base: 2, growth: 1.5, type: 'exponential' },
            effect: { path: 'gameplay.laserLengthBonus', valuePerLevel: 50, type: 'add' }
        },

        // ===== 临时增强（混合符文） =====
        {
            id: 'init_wind_peg',
            category: 'temporary',
            name: '风暴之眼',
            desc: '下局开场，1 枚普通钉变为风钉。',
            icon: '🌪️',
            maxLevel: 1,
            cost: { resourceId: 'rune_scatter', base: 2, growth: 1.0, type: 'exponential' },
            effect: { path: 'gameplay.initWindPegs', valuePerLevel: 1, type: 'add' },
            temporary: true
        },
        {
            id: 'init_sword_peg',
            category: 'temporary',
            name: '剑冢',
            desc: '下局开场，1 枚普通钉变为飞剑钉。',
            icon: '🗡️',
            maxLevel: 1,
            cost: { resourceId: 'rune_pierce', base: 3, growth: 1.0, type: 'exponential' },
            effect: { path: 'gameplay.initSwordPegs', valuePerLevel: 1, type: 'add' },
            temporary: true
        },
        {
            id: 'combo_mastery',
            category: 'resource',
            name: '充能加速',
            desc: '每级使研磨阶段首次「多发射 1 发」所需命中数 -1。',
            icon: '🔋',
            maxLevel: 3,
            cost: { resourceId: 'rune_lightning', base: 3, growth: 2.0, type: 'exponential' },
            effect: { path: 'gameplay.initTriggerThreshold', valuePerLevel: -1, type: 'add' }
        },
        // ===== [v10.0] 炼金倍率熔炉专属天赋 =====
        {
            id: 'plinko_slot_widen',
            category: 'plinko',
            name: '槽位拓宽',
            desc: '升级倍率弹珠机底槽：Lv1 将 1 个 ×0 变为 ×1；Lv2 极边缘 ×3 升为 ×4；Lv3 将 1 个 ×2 升为 ×3。',
            icon: '🎰',
            maxLevel: 3,
            cost: { resourceId: 'rune_fragments', values: [8, 18, 35], type: 'fixed' },
            effect: { path: 'plinkoFusion.slotWidenLevel', valuePerLevel: 1, type: 'add' }
        },
        {
            id: 'plinko_slag_salvage',
            category: 'plinko',
            name: '熔渣回收',
            desc: 'Lv1 每颗落 0 珠返还 2 局内碎片；Lv2 每 4 颗 0 珠自动挽救 1 颗按 ×1 生效；Lv3 每 3 颗挽救且返 3 碎片。',
            icon: '♻️',
            maxLevel: 3,
            cost: { resourceId: 'rune_fragments', values: [6, 15, 28], type: 'fixed' },
            effect: { path: 'plinkoFusion.slagSalvageLevel', valuePerLevel: 1, type: 'add' }
        },
        {
            id: 'plinko_magnet_bias',
            category: 'plinko',
            name: '偏折磁铁',
            desc: '解锁熔炉顶部的「左偏 / 居中 / 右偏」磁场开关，每级提供 4% 向高倍率边缘槽偏折的概率倾向。',
            icon: '🧲',
            maxLevel: 2,
            cost: { resourceId: 'rune_fragments', values: [10, 24], type: 'fixed' },
            effect: { path: 'plinkoFusion.magnetBiasLevel', valuePerLevel: 1, type: 'add' }
        },
        {
            id: 'plinko_essence_clone',
            category: 'plinko',
            name: '精华增殖',
            desc: '副弹拆解时，每级额外克隆 1 颗最高层数属性珠免费投入倍率机，大幅拉高爆发上限。',
            icon: '✨',
            maxLevel: 2,
            cost: { resourceId: 'rune_fragments', values: [12, 28], type: 'fixed' },
            effect: { path: 'plinkoFusion.essenceCloneLevel', valuePerLevel: 1, type: 'add' }
        },
        {
            id: 'plinko_crit_overload',
            category: 'plinko',
            name: '暴击过载',
            desc: '单次合成命中 ×2 及以上倍率槽时，Lv1 主弹基础伤害 +1；Lv2 基础伤害 +2 且立刻回复 +1 SP。',
            icon: '⚡',
            maxLevel: 2,
            cost: { resourceId: 'alchemy_essence', values: [3, 7], type: 'fixed' },
            effect: { path: 'plinkoFusion.critOverloadLevel', valuePerLevel: 1, type: 'add' }
        },
        {
            id: 'debug_pick_any_relic',
            category: 'debug',
            name: '测试遗物任选',
            desc: '测试用：打开全遗物列表，可任选多个遗物带入下一局游戏。',
            icon: '🧪',
            maxLevel: 999,
            cost: { resourceId: 'rune_fragments', values: [0], type: 'fixed' },
            effect: { type: 'debug_pick_any_relic' },
            debugOnly: true
        }
    ],
    categories: {
        plinko: { name: '熔炉天赋', icon: '🎰' },
        attribute: { name: '属性炼金', icon: '🧪' },
        defense: { name: '阵地防御', icon: '🏰' },
        resource: { name: '资源调度', icon: '📦' },
        temporary: { name: '临时增强', icon: '⏳' },
        debug: { name: '测试工具', icon: '🧰' }
    }
};

// ==================== 属性配置 ====================

const ATTRIBUTES_FOR_SHOP = [
    { id: 'scatter', icon: '🔱', name: '散射' },
    { id: 'cryo', icon: '❄️', name: '冰霜' },
    { id: 'pyro', icon: '🔥', name: '火焰' },
    { id: 'lightning', icon: '⚡', name: '闪电' },
    { id: 'laser', icon: '🔦', name: '激光' }
];

// 动态生成属性亲和升级（使用对应element的符文作为货币）
ATTRIBUTES_FOR_SHOP.forEach(attr => {
    // 尝试匹配对应的符文资源ID
    const runeResId = `rune_${attr.id}`;
    const hasRuneRes = META_SHOP_CONFIG.resources[runeResId];
    META_SHOP_CONFIG.upgrades.push({
        id: `prob_${attr.id}`,
        category: 'attribute',
        name: `${attr.name}亲和`,
        desc: `增加收集阶段 [${attr.name}] 属性出现的概率权重。`,
        icon: attr.icon,
        maxLevel: 5,
        // 如果有对应符文资源，使用对应符文；否则使用符文碎片
        cost: { resourceId: hasRuneRes ? runeResId : 'rune_fragments', base: 2, growth: 1.4, type: 'exponential' },
        effect: { path: `probabilities.${attr.id}`, valuePerLevel: 5, type: 'add' }
    });
});

// ==================== 工具函数 ====================

/**
 * 深度设置对象值
 */
function setDeepValue(obj, path, value, type) {
	console.log("setDeepValue")
    const keys = path.split('.');
    let current = obj;
    
    // 特殊处理：add_all (针对 assimilationChance 这种对象)
    if (type === 'add_all') {
        const target = keys.reduce((acc, key) => acc[key], obj);
        for (let k in target) {
            if (typeof target[k] === 'number') target[k] += value;
        }
        return;
    }

    for (let i = 0; i < keys.length - 1; i++) {
        if (!current[keys[i]]) current[keys[i]] = {};
        current = current[keys[i]];
    }
    const lastKey = keys[keys.length - 1];
    
    if (type === 'add') current[lastKey] = (current[lastKey] || 0) + value;
    else if (type === 'multiply') current[lastKey] = (current[lastKey] || 1) * value;
    else if (type === 'set') current[lastKey] = value;
	console.log(path,current[lastKey])
}


// ==================== 游戏核心配置 ====================

const CONFIG = {
    /** 调试日志总开关：玩家设备应保持 false，避免 console.* 在热路径产生开销 */
    debug: false,
    /** 局外商店测试工具默认关闭；设置 localStorage.echo_debug_shop = '1' 或 ?dev=1 可临时开启 */
    debugShopDefaultEnabled: false,
    /** 颜色配置 (保持不变) */
    ui: {
        damageStats: {
            bounce: '#f472b6',
            pierce: '#a855f7',
            scatter: '#f59e0b',
            damage: '#ef4444',
            cryo: '#67e8f9',
            pyro: '#fb923c',
            lightning: '#facc15',
            wind: '#5eead4',
            flying_sword: '#38bdf8',
            explosive: '#fca5a5',
            laser: '#38bdf8',
            resonance: '#fbbf24',
            venom: '#4ade80',
            overcharge: '#f59e0b',
            echo: '#cbd5e1',
            skill: '#c4b5fd',
            default: '#cbd5e1'
        },
        attributeDisplay: {
            'resonance': { name: '共鸣', icon: '🔔', color: '#f59e0b' },
            'white': { name: '纯净', icon: '⚪', color: '#f8fafc' },
            'explosive': { name: '爆破', icon: '🧨', color: '#fca5a5' },
            'rainbow': { name: '七彩', icon: '🌈', color: 'linear-gradient(135deg, #fca5a5, #facc15, #4ade80, #60a5fa)' },
            'matryoshka': { name: '套娃', icon: '🪆', color: '#d946ef' },
            'flying_sword': { name: '飞剑', icon: '🗡🗡', color: '#bae6fd' },
            'bounce': { name: '弹性', icon: '⤴️', color: '#f472b6' },
            'pierce': { name: '穿透', icon: '↗️', color: '#a855f7' },
            'scatter': { name: '散射', icon: '🔱', color: '#f59e0b' },
            'damage': { name: '增幅', icon: '⚔️', color: '#ef4444' },
            'cryo': { name: '冰霜', icon: '❄️', color: '#67e8f9' },
            'pyro': { name: '火焰', icon: '🔥', color: '#fb923c' },
            'lightning': { name: '闪电', icon: '⚡', color: '#facc15' },
            'laser': { name: '激光', icon: '☄️', color: '#38bdf8' },
            'wind': { name: '风', icon: '🌪️', color: '#5eead4' },
            'multicast': { name: '连射', icon: '🔗', color: '#60a5fa' },
            'echo': { name: '回响', icon: '🔊', color: '#cbd5e1' },
            'overcharge': { name: '超载', icon: '⚡', color: '#7dd3fc' },
            'venom': { name: '剧毒', icon: '☠️', color: '#4ade80' }
        }
    },
    colors: {
        flying_sword: '#0ea5e9', 
        flying_sword_lv2: '#6366f1', // 进阶紫色
        flying_sword_lv3: '#f43f5e', // 终极红色
        resonance: '#f59e0b', // 琥珀色
        resonanceRipple: '#99DFBA', // 青色波纹
        laser: '#0ea5e9', // 天蓝色.
        wheelPointer:'#ef4444',
        slotWheel:'rgba(230, 221, 155,0.42)',
        bg: '#0f172a',
        peg: '#475569',
        pegActive: '#cbd5e1',
        pegPink: '#f472b6',
        matBase: '#3b82f6',
        matBounce: '#f472b6',
        matPierce: '#a855f7',
        matScatter: '#f59e0b',
        matDamage: '#ef4444',
        matCryo: '#67e8f9',
        matPyro: '#fb923c',
        matLightning: '#facc15',
        matWind: '#5eead4',
        matWind_lv2: '#10b981', // 进阶深绿
        matWind_lv3: '#059669', // 终极墨绿
        matVenom: '#4ade80', // 剧毒绿
        matOvercharge: '#7dd3fc',
        matEcho: '#cbd5e1',
        marbleWhite: '#f8fafc',
        matMatryoshka: '#d946ef',
        marbleRedStripe: '#fca5a5',
        marbleRainbow: 'linear-gradient(135deg, #fca5a5, #facc15, #4ade80, #60a5fa)',
        enemy: '#eeeeee',
        enemyHit: '#d8b4fe',
        enemyFrozen: '#06b6d4',
        enemyOverheat: '#f97316',
        enemyShield: '#3b82f6',
        slotRecall: '#a855f7',
        slotMulticast: '#f97316',
         slotSplit: '#3b82f6',
         slotLauncher: '#22d3ee',
         slotEnergyWheel: '#fde047',
        // [新增]
        slotGiant: '#ef4444', // 红色 (变大)
        slotSkill: '#10b981', // 绿色 (技能点)
    },
    evolutionRules: {
        'pierce': {
            'pierce': { result: 'flying_sword', type: 'mutation', naturalChanceMult: 1.0 }, // 穿透球撞穿透钉 -> 突变飞剑（钉盘自然演变 + 超凡精炼双轨可达）
            'flying_sword': { result: 'flying_sword', type: 'upgrade' } // 穿透球撞飞剑钉 -> 升级
        },
        'bounce': {
            'bounce': { result: 'wind', type: 'mutation', naturalChanceMult: 1.0 }, // 反弹球撞反弹钉 -> 突变风属性（钉盘自然演变 + 超凡精炼双轨可达）
            'wind': { result: 'wind', type: 'upgrade' }     // 反弹球撞风钉 -> 升级
        }
    },
    /** 物理与尺寸配置 */
    physics: { 
        gravity: 0.30,      // 重力加速度
        friction: 0.99,     // 空气阻力
        elasticity: 0.89,    // 墙壁/钉子反弹系数
        tiltSmoothing: 0.11,
        tiltDragSensitivity: 0.008,
        tiltHoverInfluence: 0.45,
        tiltGripRadius: 72,
        tiltGravityScale: 0.16,
        tiltPegDeflectImpulse: 0.36,
        tiltVerticalGravityScale: 0.035,
        tiltDeadzone: 0.025,
        tiltBoostPeak: 1.35,
        tiltBoostDecay: 0.025,
        marbleRadius: 5.8,   // Collection marble radius; smaller balls make the pinboard feel less sparse.
        pegRadius: 4.0,      // Collection peg collision radius; kept fine to support denser module layouts.
        maxMarbleSizeBonus: 1.8, // Size-up relic increment; smaller than before to preserve dense-board passability.
        pinboardSpacingBuffer: 1.0, // Extra center-spacing buffer used by pinboard module generation.
        bulletRadius: 11,   // 【战斗阶段】弹丸半径 (原为11)
        bulletCopyRadius: 8, // 【战斗阶段】复制/散射弹丸半径
        pinkpegElasticityMuti:2.2
    },
    flyingSword : {
        sonSpeed: 5,
        sonTurnSpeed: 0.12,
        markDuration: 999999 // 标记持续帧数
    },
    /** 风属性系统配置 */
    wind_system: {
        // 蝴蝶法阵参数
        butterfly: {
            damageMult: 1.0,      // 风刃伤害倍率 (基于子弹伤害)
            baseCooldown: 27,     // 基础伤害冷却 (帧)
            minCooldown: 7,       // 最小伤害冷却 (帧)
            bladeSizeBase: 25,    // 风刃基础大小
            bladeSizeVar: 15,     // 风刃大小随机波动
            bladeSpeedBase: 25,   // 风刃基础速度
            bladeSpeedVar: 7,    // 风刃速度随机波动
            launchOffset: 150,    // 发射起点偏移 (屏幕外)
            deleteOffset: 200,    // 删除判定偏移 (屏幕外)
            duration: 5000        // 法阵持续时间 (ms)
        },
        // 风暴核心参数
        storm_core: {
            damageMult: 2.0,      // 大旋风伤害倍率
            radiusMax: 80,        // 最大核心半径（合并上限）
            energyPerSecond: 1,   // 每秒充能值
            energyMax: 20,        // 最大能量上限（合并累加上限）
            decayPerRound: 1,     // 每回合能量衰减
            cycloneRadiusMult: 1.5, // 大旋风半径相对于核心的倍率
            // 合并机制参数
            mergeDistanceMult: 1.0, // 合并触发距离 = (r1 + r2) * mergeDistanceMult
            mergeRadiusGrowth: 10,  // 合并后半径增量
            bonusTickThreshold: 15, // 能量达到此值时触发 bonusTicks
            bonusTicksOnMax: 4,     // 达到上限时额外增加的打击次数
            bonusDurationOnMax: 3   // 达到上限时额外增加的持续时间（秒）
        },
        // 基础风属性参数
        base: {
            anchorExplosionMult: 2.0, // 锚点消失爆炸伤害倍率
            smallWhirlwindMult: 1.0,  // 小旋风伤害倍率
			stormDamageMult: 1.5,
            tunnelDamageMult: 2.0,    // 风道伤害倍率
            shockwaveMult: 8.0,       // 冲击波伤害倍率
            blackholeMult: 9999,      // 黑洞伤害 (即死级)
            hitStopScale: 0.02,       // 强力顿挫时间缩放
            hitStopDuration: 15       // 强力顿挫持续帧数
        }
    },
    /** 属性与机制阈值配置 */
    mechanics: {
        // DDA (动态难度调整)
        dda: {
            playerPowerThresholdMult: 0.5, // 玩家战力阈值倍率 (基于敌人期望血量)
            difficultyGrowthFactorLow: 0.65, // 战力不足时的成长系数
        },
        // 慢动作系统 ([v12.0] 与 CONFIG.balance.v12Funnel.slowMotion 对齐，杜绝 1-5 滴血误触)
        slow_motion: {
            percentCurrent: 0.10, // 造成当前剩余总血量的 10% 伤害算“重击”
            percentMax: 0.05,     // 造成最大总血量的 5% 伤害算“重击”
            wCurrent: 0.7,        // 权重：更看重“当前血量”的比例
            wMax: 0.3,            // 权重：最大血量的比例
            minThreshold: 12,     // 绝对伤害保底值（单次或爆发伤害严禁低于 12）
            minTargetMaxHp: 10,   // 低血杂兵（maxHp < 10）不触发普通伤害慢动作
            minRoundHpRatio: 0.65, // 单次伤害慢动作占回合基准血量下限（65%）
            burstRoundHpRatio: 1.45, // 220ms 短爆发窗口慢动作占回合基准血量下限
            cooldownMs: 2200,     // 两次慢动作冷却下限 >= 2.2s
            burstWindowMs: 220,   // 爆发伤害采样窗口 (ms)
            duration: 18,         // 持续帧数 (~300ms)
            timeScale: 0.22,      // 触发时的降速值
            recoveryRate: 0.1     // 恢复速率
        },
        // 风属性系统
        wind: {
            stormAreaThreshold: 15000, // 判定为大型风暴的面积阈值
            stormCoreAreaThreshold: 6500, // 紧凑团簇判定为坍缩风暴核的面积阈值
            tunnelAspectRatio: 2.5,    // 狭长矩形判定为高速定向风道的长宽比阈值
        },
        // 火属性 (过热爆炸)
        pyro: {
            explodeThreshold: 200,    // 过热爆炸阈值
            baseExplodeChance: 0.15,   // 基础爆炸概率
            maxExplodeChance: 0.9,    // 最大爆炸概率
            tempForMaxChance: 800,    // 达到最大概率所需的温度
            heatConsumptionRate: 0.27, // 爆炸消耗热量比例
            damageMult: 0.5,          // 爆炸伤害倍率 (基于基础火伤)
            radius: 120,              // 爆炸半径
            aoeDamageMult: 0.5        // AOE伤害倍率
        },
        // 雷属性 (连锁闪电)
        lightning: {
            baseChainChance: 0.15,    // 基础连锁概率
            tempChainMult: 0.0085,    // 温度对连锁概率的加成系数
            maxChainChance: 1.0,      // 最大连锁概率
            chainDelayBase: 250,      // 基础连锁延迟 (ms)
            chainDelayMin: 50,        // 最小连锁延迟 (ms)
            chainDelayDecay: 10,      // 每次连锁减少的延迟
            damageDecayBase: 0.45,    // 基础伤害衰减系数
            damageDecayPerLevel: 0.05, // 每级闪电增加的伤害保持系数
            maxDecayFactor: 0.82,     // [v12.0] 无词条/共鸣时单跳保持上限，杜绝 level>=11 时 >=1.0 指数爆炸
            maxDecayFactorWithBonus: 0.88, // [v12.0] 叠加雷暴词条/共鸣后的绝对保持上限
            maxChainJumps: 16         // [v12.0] 单次闪电链最大跳跃次数上限（原 100）
        },
        // 飞剑属性
        flying_sword: {
            resonanceDamageMult: 0.5, // 共鸣额外伤害倍率
            recallDamageMult: 0.5,    // 回收伤害倍率
            dashDamageMult: 0.6,      // 穿透伤害倍率
            sonSwordDelayBase: 20,    // 子剑生成基础延迟
            sonSwordDelayMin: 2       // 子剑生成最小延迟
        },
        // 毒素属性 (Venom)
        venom: {
            dotPerStack: 0.8,         // 每层有效毒素每次结算的基础伤害系数
            linearStacks: 30,         // 前 N 层按完整层数结算，保证低层数手感
            overflowSqrtScale: 6,     // 超出线性段后按 sqrt(overflow) 放大，形成边际递减
            thawExtraTickMultiplier: 1.0, // 解冻时额外结算 1 次毒素回合伤害
            pyroExplosionSpreadRatio: 0.27, // 爆燃扩散的毒层比例，默认对齐热量消耗比例
            lightningProcRatio: 0.35, // 闪电命中中毒目标时立即触发的单次毒 tick 比例
            lightningProcChainFalloff: 0.85, // 闪电链每深入一跳后闪毒比例递减
            lightningProcMinRatio: 0.20 // 闪毒链跳比例下限，防止深链完全失去反馈
        },
        // 超载属性 (Overcharge)
        overcharge: {
            baseChargeMult: 0.3,      // 爆炸伤害基础系数: chargeCount × overcharge × baseDmg × baseChargeMult
            aoeBaseRadius: 60,        // AoE 基础半径
            aoeRadiusPerCharge: 4,    // 每点充能增加的 AoE 半径
        },
        // 回响属性 (Echo)
        echo: {
            baseTriggerChance: 0.25,  // 战斗阶段子弹弹跳触发回响的基础概率
            chancePerLevel: 0.05,     // 每层 echo 增加的触发概率
            inheritRatio: 0.5,        // 回响子弹继承属性比例
            phantomChance: 0.30,      // 弹珠碰 Peg 时生成虚影 Peg 的基础概率
            phantomChancePerLevel: 0.05, // 每层 echo 增加虚影概率
            phantomLifetimeMs: 1000,  // 虚影 Peg 存活时间 (ms)
            phantomChildChance: 0.25, // 虚影 Peg 被碰撞时再生成虚影的概率
            marbleSplitChance: 0.18,  // 钉盘阶段：回响弹珠撞击属性钉子的概率分裂（每球至多 1 次）
        }
    },
    /** 游戏平衡性：敌人与数值 */
    balance: {
        normalPegSecondEnergChancey:0.42,
        // [镜像同步] 中轴线特殊钉子：弹珠撞击后在对称位置复制弹珠的概率
        mirrorAxisCloneChance: 0.35,
        // 敌人血量 = (baseHp + 当前回合数 * hpPerRound) * 指数因子 * 难度系数
        // [v12.0] 校准 R1–R20 血量曲线：消除 R1 1–3 血纸片怪，保证开局轻快不刮痧且与慢动作下限对齐
        enemyBaseHp: 6,        // [v12.0] 基础血量 6（保证 0.5x 编队副怪在 R1 也有 5 血而非 1–2 血纸片）
        enemyHpPerRound: 4,    // 线性斜率：每回合 +4
        // [v12.0] 平滑前 8 回合普通敌人血量上限（R1=5 血不纸片也不刮痧；R3=12 血进入高血慢动作区）
        // Boss 与试炼场显式模板不经过该表。
        openingEnemyHpCaps: {
            1: 5,
            2: 8,
            3: 12,
            4: 17,
            5: 23,
            6: 29,
            7: 36,
            8: 44,
        },
        // [v12.0] 前 3 回合普通敌最低血量参考下限（防止低倍率变体跌回 1–2 血纸片）
        minEnemyHpByRound: {
            1: 4,
            2: 6,
            3: 8,
        },
        // [v12.0] 指数膨胀系数 1.055（经 20 回合蒙特卡洛验算：R9–R20 平滑爬升至 ~192 HP，匹配 V12 防爆软上限）
        hpExponent: 1.055,

        // ==================== [v12.0] 概率漏斗、钉盘稀缺、同化与防爆软上限单一事实源 ====================
        v12Funnel: {
            version: '15.3',
            // 1. 摇奖 40 球物理球舱配比（供 gacha_ceremony.js 消费）
            gachaChamber: {
                totalBalls: 40,
                miracleBallCount: 1,       // 未解锁稀有属性存在时，恰好投放 1 颗封印奇迹金珠（2.5%）
                miracleChance: 0.025,
                // R1 开局默认配比（白31 · 弹5 · 伤3 · ✦1 = 40，白珠占 77.5%）
                starterQuotas: {
                    bounce: 5,
                    damage: 3,
                },
                bounceQuotaByRound: { early: 5, mid: 4, late: 4 },
                damageQuotaByRound: { early: 3, mid: 3, late: 2 },
                // 已解锁的非开局属性稀缺名额（每类仅给极少数名额，避免泛滥）
                unlockedCategoryQuotas: {
                    rareCore: {
                        types: ['pierce', 'scatter', 'pyro', 'cryo', 'lightning', 'venom'],
                        baseCount: 1,           // 刚解锁给 1 颗（2.5%）
                        lateRoundThreshold: 8,  // R8+ 才可放宽到每类最多 2 颗
                        lateCount: 2,
                        maxPerType: 2,
                        totalCapEarly: 4,       // R1–R7 稀缺核心珠合计上限 4 颗
                        totalCapLate: 8,        // R8+ 稀缺核心珠合计上限 8 颗
                    },
                    highSpecial: {
                        types: ['laser', 'explosive', 'echo', 'resonance', 'rainbow', 'matryoshka'],
                        baseCount: 1,           // 高阶特殊珠每类绝对最多 1 颗
                        maxPerType: 1,
                        totalCapEarly: 1,       // R1–R7 全舱最多 1 颗高阶特殊珠
                        totalCapMid: 2,         // R8–R13 最多 2 颗
                        totalCapLate: 3,        // R14+ 最多 3 颗
                    },
                },
                // 白珠保底数量（随回合平滑演进，即使全解锁白珠仍占 >= 50%）
                minWhiteByRound: [
                    { maxRound: 4, minWhite: 28 },
                    { maxRound: 9, minWhite: 25 },
                    { maxRound: 14, minWhite: 22 },
                    { maxRound: 999, minWhite: 20 },
                ],
            },
            // 2. 初期钉盘稀缺参数（供 pinboard_modules.js / game_phase.js 消费）
            starterPinboard: {
                guaranteedCounts: {
                    bounce: 2,      // 开局保底 2 颗弹性钉
                    damage: 1,      // 开局保底 1 颗增伤钉
                },
                maxInitialCounts: {
                    bounce: 3,      // 开局全盘弹性钉上限 3 颗
                    damage: 2,      // 开局全盘增伤钉上限 2 颗
                    pierce: 0,      // 严禁开局白送穿透钉
                    scatter: 0,     // 严禁开局白送散射钉
                    elemental: 0,   // 严禁开局白送火/冰/电/毒/激光钉
                },
                extraRandomChances: {
                    bounce: 0.025,  // 其余白钉极低概率再刷至多 1 颗弹性钉（受 maxInitialCounts 封顶）
                    damage: 0.015,  // 其余白钉极低概率再刷至多 1 颗增伤钉（受 maxInitialCounts 封顶）
                },
                forbiddenStarterTypes: [
                    'pierce', 'scatter', 'pyro', 'cryo', 'lightning', 'venom',
                    'laser', 'explosive', 'echo', 'overcharge', 'wind', 'flying_sword',
                ],
            },
            // 3. 底部高阶特殊奖励区与特殊槽延后解锁门槛（供 game_phase.js 消费）
            bottomRewardGates: {
                minZoneRound: 4,    // R1–R3 不刷底部高阶奖励槽（爆破/超载/激光）
                unlockRoundByType: {
                    explosive: 4,
                    overcharge: 5,
                    laser: 6,
                },
                specialSlotMinRound: {
                    multicast: 1,   // R1–R2 仅开放基础连射槽
                    recall: 3,
                    split: 4,
                    wheel: 5,
                    giant: 5,
                },
                zoneChanceByRound: [
                    { maxRound: 3, chance: 0, maxCount: 0 },
                    { maxRound: 5, chance: 0.14, maxCount: 1 },
                    { maxRound: 9, chance: 0.20, maxCount: 2 },
                    { maxRound: 999, chance: 0.24, maxCount: 2 },
                ],
            },
            // 4. 稀缺珍贵同化参数（供 entities.js / game_phase.js 消费）
            assimilation: {
                enabled: true,
                baseChanceDefault: 0.10,        // 基础同化概率 8%–11%，默认 10%
                maxPerBallDrop: 1,              // 单颗弹珠单次下落最多同化 1 颗白钉
                maxPerRound: 2,                 // 单回合全盘自然同化上限 2 颗（符文定向灌注不受限）
                perRoundDecayFactor: 0.60,      // 本回合每已自然同化 1 颗，后续概率 ×0.60
                boardSaturationStartRatio: 0.35, // 盘面属性钉占比超 35% 后进入饱和衰减
                boardSaturationMinMult: 0.35,   // 饱和衰减最低保留 35% 基础概率
                relicBoostMult: 1.5,            // 对应属性倾向遗物的同化倍率
                maxEffectiveChance: 0.22,       // 单次碰白钉同化概率绝对封顶 22%
                forbiddenBallTypes: ['white', 'normal', 'laser', 'rainbow', 'matryoshka', 'explosive'],
            },
            // 5. 防数值爆炸软上限与递减收益参数（供 damage_calc.js / combat_system.js / plinko_fusion.js 消费）
            softCaps: {
                // 单发基础伤害对数软上限（<=12 原值，>12 平滑递减）
                damage: { knee: 12, scale: 16 },
                // 弹射逐次衰减（前 2 次弹射 100%，第 3 次起每次保留 86%，保底 35%）
                bounceDecay: { freeBounces: 2, decayPerBounce: 0.14, minRetention: 0.35 },
                // 穿透逐次衰减（与 combat_system.js 对齐）
                pierceDecay: { baseDecayRate: 0.35, minRetention: 0.15 },
                // 多维连乘防爆（multicast × scatter × (bounce+pierce)）
                multiAxisCombo: {
                    multicastKnee: 2,
                    multicastScale: 2.5,
                    scatterKnee: 3,
                    scatterScale: 4.0,
                    bounceKnee: 3,
                    bounceScale: 4.0,
                    pierceKnee: 2,
                    pierceScale: 3.0,
                    totalMultKnee: 10.0,
                    totalMultScale: 12.0,
                    minShotDamageScale: 0.18,
                },
                // 五大元素高叠层递减收益
                elements: {
                    pyro: { layerKnee: 6, layerScale: 8, tempKnee: 220, tempScale: 260 },
                    cryo: { layerKnee: 6, layerScale: 8, absoluteZeroAmpKnee: 0.60, absoluteZeroAmpCap: 1.50 },
                    lightning: { levelKnee: 5, levelScale: 6, maxDecayFactor: 0.82, maxDecayFactorWithBonus: 0.88, maxChainJumps: 16 },
                    venom: { applyKnee: 6, applyScale: 8, linearStacks: 30, overflowSqrtScale: 6 },
                    laser: { layerKnee: 4, layerScale: 5, maxRefractions: 14, multicastTickKnee: 2, multicastTickScale: 2.5 },
                },
                // 倍率熔炉高阶叠层递减（T1 全额，T2 85%，T3 70%，高存量平滑压缩）
                plinkoFusion: {
                    tierRetention: [1.0, 1.0, 0.85, 0.70],
                    existingAttrKnee: 6,
                    existingDamageKnee: 10,
                    existingDecayPerLayer: 0.08,
                    minExistingEfficiency: 0.45,
                    maxSingleAttrGainPerFusion: 8,
                },
            },
            // 6. 大额伤害慢动作严格门槛（供 combat_system.js / game_system.js / damage_calc.js 消费）
            slowMotion: {
                minAbsoluteDamage: 12,       // 单次/爆发实际伤害绝对下限（1–5 滴血绝对严禁触发）
                minRoundHpRatio: 0.65,       // 单次实际伤害 >= max(12, round(roundBaseHp * 0.65))
                burstRoundHpRatio: 1.45,     // 220ms 多段爆发窗口门槛 >= max(12, round(roundBaseHp * 1.45))
                minTargetMaxHp: 10,          // 目标最大血量 < 10 的低血杂兵不触发普通伤害慢动作
                cooldownMs: 2200,            // 两次慢动作冷却下限 >= 2.2s
                burstWindowMs: 220,
                durationFrames: 18,
                timeScale: 0.22,
                allowBossBreakBypass: true,  // 首领破绽击破豁免普通血量/伤害门槛
            },
        },
        
        // 特殊敌人血量倍率
        eliteHpMult: 7,     // 精英怪是普通怪的多少倍
        bossHpMult: 25,     // Boss是普通怪的多少倍
        
        // 敌人生成概率
        spawnProb: 0.42,     // 普通格子生成敌人的概率
        eliteChance: 0.05,   // (回合>2时) 尝试生成精英的概率
        bossChance: 0.2,    // (回合>5且触发精英时) 升级为Boss的概率
        advanceWaveMuti:2, // 
        // 词缀概率
        affixBaseChance: 0.05, // 基础词缀概率
        affixRoundGrowth: 0.05, // 每回合增加的词缀概率
        
        // 伤害系数
        cloneSpawnRate: 0.2, // "分身"词缀触发概率
        shieldDmgReduct: 0.5, // "护盾"词缀受到的伤害倍率 (0.8 = 减伤20%)
        unusedAmmoScoreMult: 1.5,   // 剩余每颗子弹让分数乘多少
        nextRoundDifficultyMult: 1.0, // [v9] 取消清屏惩罚性的下回合血量翻倍
        cryoAmount:1,
        pyroAmount:0.5,
        lightningTempIncrease:1,
        relicRarityWright:{
            'common': 60,    // 普通: 权重 60 (约 60%)
            'rare': 30,      // 稀有: 权重 30 (约 30%)
            'legendary': 10, // 传说: 权重 10 (约 10%)
            'cursed': 5     // 诅咒: 权重 10
        },
        affixes: {
            shieldReduction: 0.5,   // 护盾减伤 50%
            // [radiantAegis] 流彩护盾：Boss 满强度，非 Boss 精英使用半强度
            radiantAegisBossRegenPct: 0.02,   // Boss 每回合生成最大生命 2% 的数值护盾
            radiantAegisBossCapPct: 0.10,     // Boss 满层阈值：最大生命 10%
            radiantAegisEliteRegenPct: 0.01,  // 精英半强度：每回合最大生命 1%
            radiantAegisEliteCapPct: 0.05,    // 精英半强度满层阈值：最大生命 5%
            radiantAegisSpreadRangeCells: 1,  // 满层后再次获取护盾时，给周围一格敌人 +1 护盾层
            hasteActions: 2,        // 极速行动次数
            regenPercent: 0.03,     // [v9] 再生回血百分比（由 0.20 下调至 0.03，防自愈超输出）
            cloneChanceHit: 0.2,    // 受击分身概率
            cloneChanceTurn: 0.5,   // 回合开始分身概率
            berserkChanceMult: 0.5, // 狂暴概率系数 (Temp * 0.5)
            healerPercent: 0.12,     // 治疗百分比
            healerRange: 2,       // 治疗范围 (自身宽度的倍数)
            devourChance: 1,      // 吞噬触发概率
            devourRange: 2,       // 吞噬范围
            jumpRows: 2,            // 跳跃距离 (行数)
            energyArmorThresholdPct: 0.20, // 蓄能甲：单次超过最大生命 20% 的伤害溢出转护盾
            energyArmorShieldCapPct: 1.0,  // 蓄能甲临时数值护盾上限 = 最大生命 100%
            phaseShieldCycle: 3,           // 相位护盾：每 3 个敌方回合有 1 回合护盾失效
            phaseShieldMult: 2,            // 相位护盾：初始/新增护盾层数翻倍
            overloadStepPct: 0.20,         // 过量反应炉：每累积 20% 最大生命伤害 +1 行动/移动
            overloadMaxBonus: 3,           // 过量反应炉：每回合最多额外行动/移动次数
            lowDamageImmunePct: 0.05,      // 低伤免疫：低于最大生命 5% 的单次最终伤害无效
            livingArmorPct: 0.03,          // [v9] 活体护甲：护甲生命 = 来源最大生命 3%（原 10%）
            armorSporeStackPct: 0.50,      // 护甲孢子：已有活体护甲时按 50% 数值叠加
            siegeBreakerDamageMult: 2,     // 撞城者：防线伤害倍率
            deflectShellNormalRotateAmp: 0.85, // 偏折壳：反弹法线最大旋转弧度
            deflectShellNormalRotateSpeed: 1.8, // 偏折壳：边界旋转速度
            // [重装] 重装词条：血量翻倍，每2回合才移动一次
            heavyArmorHpMult: 2.0,      // 重装：血量倍率
            heavyArmorMoveInterval: 2,  // 重装：移动间隔（回合数）
            heavyArmorWideGridCols: 3,  // 重装变种：占3列宽
            runeBearerTempAffixPool: ['shield', 'regen', 'healer', 'haste', 'jump', 'clone', 'berserk'],
            adaptiveRuneElements: ['pyro', 'cryo', 'lightning', 'bounce', 'pierce', 'scatter', 'laser', 'venom', 'overcharge', 'echo'],

            // ============================================
            // [V2 基底专属词条] 详见 design_spec_bitmap.md / 敌人视觉重设计 V2 文档
            // 这些词条只通过 spawn_trySpawnArchetype 生成的大型基底敌人附带，
            // 不进入 ENEMY_CURVE_CONFIG.AFFIX_WEIGHT_CURVES 的随机词条池。
            // ============================================

            // [deflectionWard] 棱盾兽 2x1 偏折屏障
            deflectionWardBarrierPct: 0.10,   // 屏障值 = maxHp × 10%
            deflectionWardHpMult: 1.0,        // 棱盾兽血量倍率（基底 hp 系数）

            // [echoRelay] 共振尖塔 1x2 回响中继
            echoRelayHpPct: 0.5,              // 自身最大生命值为同回合标准精英的 50%
            echoRelayRange: 1.5,              // 触发周围敌人词条的范围（自身宽度倍数）
            echoRelayHpMult: 0.5,             // 与基底 hp 联动的最终倍率（与 echoRelayHpPct 等效）

            // [prism] 折光棱柱 1x3 折光（基础减伤 + 激光分束）
            prismLaserDeflect: 0.5,           // 激光命中时分束伤害衰减比
            prismHpMult: 1.4,                 // 折光棱柱血量倍率（高于普通敌人）

            // [hive] 孵化巢 2x3 周期生成弱小单位
            hiveSpawnInterval: 2,             // 每隔几回合孵化一次
            hiveSpawnHpPct: 0.15,             // 幼体血量为基底 baseHP 的比例
            hiveHpMult: 2.5,                  // 孵化巢自身血量倍率

            // [siege] 攻城履带 3x2 破阵推挤
            siegeHpMult: 3.5,                 // 攻城履带血量倍率
            siegeMoveInterval: 2,             // 普通回合移动间隔（迟缓）；移动被前方敌人阻挡时尝试将阻挡链条整体向前推 1 行

            // [gravityWell] 引力炉心 3x3 大型场控
            gravityWellPullStrength: 0.18,    // 弹道回拉强度（0~1，乘以方向矢量）
            gravityWellPullRadius: 220,       // 引力影响半径（像素）
            gravityWellHpMult: 6.0,           // 引力炉心血量倍率
            gravityWellMoveInterval: 3,       // 移动间隔（极慢）
            carrierHpMult: 3.2,                // 铸巢母架五格冂形血量倍率
            carrierSpawnInterval: 1,           // 铸巢母架每回合生成小型敌人
            carrierSpawnHpPct: 0.10,           // 小型敌人血量 = 母体最大生命比例
            carrierMoveInterval: 2,            // 铸巢母架移动间隔
        },

        // =========================================
        // Boss 系统配置
        // =========================================
        /** Boss 出现回合配置（v9：4 章节 × 5 回合 = 20 回合标准局，后续无尽每 5 回合一位） */
        bossRounds: {
            firstBoss: 5,             // 第一个 Boss 固定在 Round 5
            fixedInterval: 5,         // 标准局每章第 5 回合首领战
            healthCurveInterval: 5,   // 每个首领阶段推进 5 轮血量曲线
            schedule: [5, 10, 15, 20, 25, 30, 35, 40], // 8 位 Boss 的紧凑章节日程
            intervalMin: 5,
            intervalMax: 5,
            // 延期字段仅为旧档/旧调用兼容保留。固定日程模式下 extraDelay 不生效。
            // 快速击杀（≤ 2 回合）：延期 2 回合；中速（3 回合）：延期 1 回合；慢速（≥ 4 回合）：不延期
            delayFastKillThreshold: 2,  // 快速击杀阈值（回合数）
            delayFastKillRounds: 2,     // 快速击杀时延期回合数
            delayMidKillThreshold: 3,   // 中速击杀阈值（回合数）
            delayMidKillRounds: 1,      // 中速击杀时延期回合数
            delayMaxBossIndex: 0,       // 固定日程不启用击杀速度延期
        },

        /** Boss 血量公式参数 ([v12.0] 匹配防爆软上限后期的 R5–R20 实战 DPS，避免 R20 终极首领出现 12 回合刮痧) */
        bossHpFormula: {
            templateWeight: 0.25,        // [v12.0] 模板血量权重（由 0.40 下调至 0.25）
            dynamicWeight: 0.75,         // [v12.0] 动态血量权重（由 0.60 上调至 0.75，紧密贴合软上限后的玩家实时战力）
            miniBossKillRounds: 2.5,     // Mini-Boss 期望击杀回合数
            bigBossKillRounds: 3.5,      // [v12.0] 大 Boss 期望击杀回合数（由 4.0 微调至 3.5）
            floorMultiplier: 0.48,       // [v12.0] 保底：模板血量的 48%（由 0.65 下调至 0.48）
            miniBossMult: 6.5,           // [v12.0] Mini-Boss 血量倍率（由 8 校准至 6.5，对齐防爆软上限）
            bigBossMult: 8.5,            // [v12.0] 大 Boss 血量倍率（由 16 校准至 8.5，R20 约 3.4–4.7 回合决战）
            // ── 前期保护参数（Early-Game Protection）──
            // 越早期的 Boss，动态权重越高（更贴近玩家实时战力），模板权重越低
            // 线性插值区间：[earlyRound, lateRound]
            // round <= earlyRound 时：dynamicWeight = earlyDynamicWeight
            // round >= lateRound  时：dynamicWeight = dynamicWeight（后期稳定值）
            earlyRound: 5,               // 前期保护生效的最大回合数（第一个 Boss 所在回合）
            lateRound: 20,               // 过渡结束回合（完全切换为后期稳定权重）
            earlyDynamicWeight: 0.85,    // 前期动态权重（高度依赖玩家实时伤害）
            earlyFloorMultiplier: 0.45,  // 前期保底倍率（降低保底，避免卡死新手）
            // ── Boss 倍率梯度调整（Mult Gradient）──
            // 前期区间内，根据玩家实时战力动态缩放 bossMult，使前几个 Boss 血量更贴近玩家实际战力
            // 缩放比值下限：即使玩家战力极弱， bossMult 也不低于原始倍率的该比例
            bossMultGradientMin: 0.25    // [v9] Boss 倍率梯度下限（由 0.5 下调至 0.25，真正保护低战力）
        },

        /** 8 个 Boss 专属配置 */
        bossEnrageHpRatio: 0.2,

        bossConfigs: {
            ignis: {
                name: '熔炉守卫·伊格尼斯',
                isBigBoss: false,
                hpMult: 1.08,
                affixes: ['shield', 'haste', 'radiantAegis'],
                vulnerability: { attrs: ['pierce', 'pyro'], label: '破甲熔炉', mode: 'hits', hitThreshold: 3 },
                shieldChargesBonus: 5,    // 额外护盾层数
                berserkedShieldMult: 2,   // 狂暴后护盾层数翻倍系数
                berserkedTempRisePerTurn: 30, // 狂暴后每回合温度上升值
                furnacePressureThreshold: 45, // 温压达到阈值时触发一次流光彩护盾
                furnacePressureBaseGain: 5,   // 过热结算时的基础温压增量
                furnacePressureCryoVentRatio: 0.6, // 冰霜结算按低温绝对值泄压比例
                furnacePressurePulsePct: 0.02, // 温压脉冲授予最大生命 2% 的流光护盾
                berserkedFireSplashRadius: 80, // 狂暴后火焰溅射半径（像素）
                berserkedFireSplashDamage: 5,  // 狂暴后火焰溅射伤害
                moveInterval: 3,          // 每 3 回合移动一次；haste 只强化机制频率，不再让 Boss 连续位移
                themeWeights: { pyro: 1.5, pierce: 1.5 }
            },
            glacies: {
                name: '霜晶缝合怪·格拉西斯',
                isBigBoss: false,
                affixes: ['jump', 'regen'],
                regenPercentOverride: 0.12,
                vulnerability: { attrs: ['cryo', 'pierce'], label: '冻结裂隙', mode: 'damage', damageRatio: 0.10 },
                jumpRowsBonus: 2,         // 额外跳跃行数
                berserkedJumpRows: 3,     // 狂暴后每回合跳跃行数
                frostSeamRangeCells: 2,   // 霜缝选择 Boss 周围多少格内的敌人
                frostSeamMaxTargets: 3,   // 普通状态每次缝合目标数
                frostSeamBerserkMaxTargets: 5, // 狂暴后每次缝合目标数
                frostSeamDuration: 2,     // 被缝合敌人的霜缝持续回合
                frostSeamBerserkDurationBonus: 1, // 狂暴后霜缝额外持续
                frostSeamShieldCharges: 1, // 初次缝合时补一层标准护盾
                frostSeamRegenPct: 0.04,  // 霜缝每回合为目标回血
                frostSeamDamageReduction: 0.35, // 非 cryo / pierce 命中被缝合目标时的减伤
                frostSeamPierceBonusDamage: 0.20, // pierce 切断霜缝时本次命中增伤
                frostSeamCryoSkipTurns: 1, // cryo 切断霜缝后冻结 Glacies 下一次霜缝 tick
                frostSeamLandingBonusTargets: 1, // 跳跃落地时额外缝合目标
                moveInterval: 4,          // 每 4 回合移动一次；留出霜缝缝合与反制窗口
                themeWeights: { cryo: 1.5, pierce: 1.3 }
            },
            mikro: {
                name: '裂变母体·米克罗',
                isBigBoss: false,
                affixes: ['clone', 'healer'],
                vulnerability: { attrs: ['lightning', 'scatter'], label: '群体断链', mode: 'hits', hitThreshold: 5 },
                cloneChanceHitBonus: 0.3, // 额外受击分身概率
                berserkedCloneChance: 1.0, // 狂暴后分身概率 100%
                cloneDamageReductionPerClone: 0.10, // 每个存活分身提供的减伤比例
                cloneDamageReductionMax: 0.50,       // 分身减伤上限（5个分身即达上限）
                moveInterval: 4,          // 每 4 回合移动一次；让分裂与治疗网络成为主压力
                themeWeights: { lightning: 1.5, scatter: 1.5 }
            },
            devourer: {
                name: '贪婪之渊·噬神者',
                isBigBoss: false,
                affixes: ['devour', 'shield'],
                vulnerability: { attrs: ['bounce', 'laser'], label: '深渊开口', mode: 'damage', damageRatio: 0.08 },
                devourRangeBonus: 2,      // 额外吞噬范围
                berserkedDevourRange: 99, // 狂暴后全屏吞噬
                devourerMawRangeCells: 2,
                devourerPullCellsPerTurn: 1,
                devourerDigestInterval: 2,
                devourerBerserkDigestInterval: 1,
                devourerSummonInterval: 2,
                devourerSummonMaxPerTurn: 1,
                devourerMaxThralls: 5,
                devourerSummonHpPct: 0.12,
                // [废弃] devourer 已改用常规吞噬逻辑（获取血量上限/词条 + 继承负面状态/温度），
                // 不再走「吞噬回血百分比 / 每次喂养固定加盾」；保留键位仅为向后兼容，代码已不引用。
                devourerDigestHealPct: 0.08,        // DEPRECATED：旧版吞噬回血比例，现由 hp += 猎物当前血量取代
                devourerDigestShieldPerFeed: 2,     // DEPRECATED：旧版每次喂养固定加盾，现改为按猎物现有护盾叠加
                devourerFeedAffixes: ['devour', 'shield'],
                moveInterval: 3,          // 每 3 回合移动一次；胃域拉拽和召唤承担主要压迫
                themeWeights: { bounce: 1.5, laser: 1.5 }
            },
            viridis: {
                name: '翠绿共生体·维里迪斯',
                isBigBoss: true,
                affixes: ['regen', 'healer', 'livingArmor', 'armorSpore'],
                vulnerability: { attrs: ['pyro', 'venom'], label: '孢甲净化', mode: 'damage', damageRatio: 0.12 },
                berserkedHealerRange: 0,   // 狂暴后停止治疗其他敌人（放弃治疗他人）
                berserkedSelfRegenMult: 1.5, // [v9] 狂暴后自身回血倍率封顶 1.5x（原 3.0x）
                sporeBloomMax: 18,
                sporeBloomBaseGain: 1,
                sporeBloomPerVassal: 1,
                sporeBloomPerHeal: 2,
                sporeArmorThreshold: 4,
                sporeArmorMaxBursts: 2,
                sporeArmorTargets: 2,
                sporeArmorBerserkTargets: 3,
                sporeArmorStackMult: 1.1,
                sporeArmorBreakBloomGain: 2,
                sporeArmorCounterDrain: 4,
                sporeArmorPyroDamagePct: 0.60,
                sporeArmorVenomDamagePct: 0.45,
                sporeArmorCounterVenomStacks: 2,
                sporeArmorCorrodeTurns: 2,
                moveInterval: 4,          // 每 4 回合移动一次；让孢甲资源循环完整展开
                themeWeights: { pyro: 1.5, venom: 1.4 }
            },
            tesla: {
                name: '雷霆幻影·特斯拉',
                isBigBoss: true,
                affixes: ['haste', 'clone'],
                vulnerability: { attrs: ['cryo', 'bounce'], label: '导体接地', mode: 'hits', hitThreshold: 4 },
                hasteActionsBonus: 1,     // 额外行动次数（共3次）
                berserkedActionsBonus: 1, // 狂暴后再+1次行动
                teslaFieldPowerMax: 36,
                teslaConductorFieldGain: 3,
                teslaChargedConductorBonus: 2,
                teslaFieldDecay: 2,
                teslaFieldActionStep: 12,
                teslaFieldActionBonusMax: 2,
                teslaSummonThreshold: 18,
                teslaSummonMaxPerTurn: 2,
                teslaSummonHpPct: 0.18,
                teslaMaxConductors: 8,
                teslaShockDamage: 1,
                teslaShockTargets: 1,
                teslaShockHasteTurns: 2,
                teslaShockFieldGain: 4,
                teslaLightningHasteTurns: 2,
                teslaLightningFieldGain: 5,
                teslaCryoFieldDrain: 6,
                teslaBounceFieldDrain: 8,
                teslaGroundedTurns: 1,
                teslaGroundedGainMult: 0.35,
                teslaConductorAffixes: ['clone'],
                moveInterval: 3,          // 每 3 回合移动一次；导体网络承担速度压力
                themeWeights: { cryo: 1.5, bounce: 1.3 }
            },
            chimera: {
                name: '混沌融合体·奇美拉',
                isBigBoss: true,
                affixes: ['devour'],
                vulnerability: { attrs: ['venom', 'laser'], label: '污染胃域', mode: 'damage', damageRatio: 0.09 },
                initTemp: 60,             // 初始温度（半狂暴状态）
                chimeraDigestInterval: 1,
                chimeraDevourTargetsPerTurn: 2,
                chimeraBerserkShieldMult: 2,
                chimeraSummonMinPerTurn: 2,
                chimeraSummonMaxPerTurn: 3,
                chimeraMaxFeeders: 8,
                chimeraSummonHpPct: 0.14,
                chimeraDigestHealPct: 0.06,
                chimeraDigestShieldPerFeed: 0,
                chimeraThermalStackUnit: 1,
                chimeraThermalStackCap: 9999,
                chimeraThermalAbsorbMinTemp: 24,
                chimeraThermalFeedTemps: [100, -100],
                chimeraLeftFeedTemp: -100,
                chimeraRightFeedTemp: 100,
                chimeraFeedAffixes: [],
                moveInterval: 4,          // 每 4 回合移动一次；左右双侧吞噬与养料召唤承担主压力
                themeWeights: { venom: 1.5, laser: 1.5 }
            },
            ouroboros: {
                name: '永恒回声·奥罗波罗斯',
                isBigBoss: true,
                affixes: ['shield', 'haste'], // 初始词缀组（轮转起点）
                vulnerability: {
                    dynamic: true,
                    rotationAttrs: [
                        ['pierce', 'cryo'],
                        ['laser', 'pyro'],
                        ['lightning', 'scatter'],
                        ['cryo', 'bounce'],
                        ['pierce', 'laser'],
                        ['lightning', 'bounce']
                    ],
                    labels: ['鳞盾裂隙', '轮回再生核', '回声裂群', '疾步断环', '吞尾咽喉', '雷回涌核'],
                    rotationModes: ['hits', 'damage', 'hits', 'hits', 'damage', 'hits'],
                    rotationHitThresholds: [4, null, 5, 4, null, 5],
                    rotationDamageRatios: [null, 0.11, null, null, 0.10, null]
                },
                rotationSets: [             // 词缀轮转组
                    ['shield', 'haste'],
                    ['regen', 'healer'],
                    ['clone', 'shield'],
                    ['jump', 'haste'],
                    ['devour', 'regen'],
                    ['haste', 'berserk']
                ],
                orbitAttachments: [
                    { id: 'aegis', name: '鳞盾附体', icon: '盾', affixes: ['shield', 'haste'], attrs: ['pierce', 'cryo'], action: 'shield', color: '#93c5fd' },
                    { id: 'graft', name: '愈合附体', icon: '愈', affixes: ['regen', 'healer'], attrs: ['laser', 'pyro'], action: 'heal', color: '#86efac' },
                    { id: 'brood', name: '裂群附体', icon: '裂', affixes: ['clone', 'shield'], attrs: ['lightning', 'scatter'], action: 'summon', color: '#c084fc' },
                    { id: 'stride', name: '疾步附体', icon: '疾', affixes: ['jump', 'haste'], attrs: ['cryo', 'bounce'], action: 'haste', color: '#facc15' },
                    { id: 'maw', name: '吞尾附体', icon: '噬', affixes: ['devour', 'regen'], attrs: ['pierce', 'laser'], action: 'devour', color: '#ef4444' },
                    { id: 'surge', name: '雷回附体', icon: '雷', affixes: ['haste', 'berserk'], attrs: ['lightning', 'bounce'], action: 'charge', color: '#a78bfa' }
                ],
                orbitAttachmentDisruptTurns: 2,
                orbitDamageGatePct: 0.12,
                orbitDamageGateDisruptTurns: 2,
                orbitEchoMax: 4,
                orbitEchoHpPct: 0.10,
                orbitEchoSpawnPerPulse: 1,
                orbitShieldGain: 2,
                orbitHealPct: 0.05,
                rotationInterval: 1,        // 六附体每回合转位一次
                berserkedRotationInterval: 1, // 狂暴后每回合切换
                moveInterval: 4,          // 每 4 回合移动一次；六附体轮转是主机制
                themeWeights: { pierce: 1.2, cryo: 1.2, lightning: 1.2 }
            },
            custos: {
                id: 'boss_custos',
                name: '圣殿门誓·库斯托斯',
                isBigBoss: true,
                act: 4,
                scheduledRound: 80,
                hpMult: 1.25,
                affixes: ['phaseShield', 'radiantAegis', 'permissionLock'],
                vulnerability: {
                    attrs: ['bounce', 'pierce', 'wind', 'flying_sword', 'overcharge'],
                    label: '权限解耦',
                    mode: 'damage',
                    damageRatio: 0.11,
                    counterBonusMult: 1.35,
                },
                moveInterval: 4,
                repairIntegrityMax: 100,
                repairIntegrityPerPylon: 15,
                pylonSpawnCount: 2,
                pylonSealRotateIntervalP2: 2,
                onPylonConvertedByPlayer: { resetIntegrity: true, exposeTurns: 1 },
                themeWeights: { bounce: 2.5, pierce: 2.5, overcharge: 2.0 },
            },
            arche: {
                id: 'boss_arche',
                name: '零号残响·阿刻',
                isBigBoss: true,
                isFinalBoss: true,
                act: 5,
                scheduledRound: 100,
                hpMult: 1.55,
                affixes: ['radiantAegis', 'mirrorArchive'],
                vulnerability: {
                    attrs: ['pierce', 'pyro'],
                    label: '归档外壳',
                    mode: 'damage',
                    damageRatio: 0.10,
                },
                phases: [
                    {
                        phase: 1,
                        hpThreshold: 1.00,
                        label: 'Beta 归档壳',
                        vulnerability: { attrs: ['pierce', 'pyro'], label: '归档外壳', mode: 'damage', damageRatio: 0.10 },
                        terrainSpawn: [{ id: 'eternity_auth_pylon', count: 2, seals: ['pierce', 'pyro'] }],
                        cloneSummonInterval: 2,
                    },
                    {
                        phase: 2,
                        hpThreshold: 0.65,
                        label: 'Alpha 失控脉网',
                        vulnerability: { attrs: ['pyro', 'cryo', 'lightning', 'venom', 'laser'], label: '脉网断流', mode: 'reaction', threshold: 4 },
                        terrainSpawn: [{ id: 'alpha_collector_conduit_net', count: 2 }],
                        syncGainPerActiveLink: 25,
                        onAllLinksSevered: { exposeTurns: 1, exposedDamageMult: 1.45 },
                    },
                    {
                        phase: 3,
                        hpThreshold: 0.30,
                        label: '记忆共振奇点',
                        vulnerability: { attrs: ['any_refined_form', 'reaction'], label: '无声共鸣', mode: 'hits', hitThreshold: 6 },
                        memoryPillarCount: 2,
                        onMemoryPillarBroken: { tempMulticastBonus: 1, guaranteedRefinementProc: true, refillSp: true },
                    },
                ],
                moveInterval: 5,
                themeWeights: { pyro: 1.8, cryo: 1.8, lightning: 1.8, venom: 1.8, pierce: 1.8, bounce: 1.8, laser: 1.8 },
            }
        },
        /** Boss 破绽机制：不同 Boss 可按命中次数或实际伤害累积，回合越高条件越苛刻 */
        bossVulnerability: {
            breakThreshold: 3,        // 兼容旧默认值；未配置 hitThreshold 时使用
            baseDamageRatio: 0.10,    // 未配置 damageRatio 时，按 Boss 最大生命百分比累积
            exposedTurns: 1,          // 破绽触发后 Boss 暴露并跳过行动的回合数
            exposedDamageMult: 1.35,
            counterHitGain: 1,
            offPatternGain: 0,
            roundScalingStart: 5,
            roundScalingStep: 10,
            hitThresholdRoundBonus: 1,
            damageRatioRoundBonus: 0.015,
            maxRoundScaleSteps: 6,
            enrageDelayOnBreak: true,
            // Boss 每次累积满破绽并从暴露中恢复后，破绽槽上限按比例永久增长（+25%）。
            breakThresholdGrowthOnRecover: 0.25,
            // 破绽槽上限累计增长倍率上限（防止长局无限膨胀）；<=1 视为不封顶。
            maxThresholdGrowthMult: 4
        },
        /** Boss 进场冲击波效果配置 */
        bossEntranceShockwave: {
            waveCount: 3,           // 冲击波波数
            waveDelay: 120,         // 每圈延迟间隔（毫秒）
            shockwaveMaxRadius: 600, // 冲击波最大半径（像素）
            shakeDuration: 400,     // 屏幕震动持续时间（毫秒）
            affixChance: 0.35,      // 被冲击波命中后获得 Boss 特殊词条的概率
            minionChance: 0.05,     // 被冲击波命中后直接转化为 Boss 随从的概率（降低：减少异型敌人数量）
            bigBossBonus: 0.10,     // 大 Boss 进场时概率加成
            bossMinionProfiles: {
                ignis:    { role: 'furnace_guard', affixes: ['shield', 'radiantAegis'], tags: ['furnacePressure', 'radiantAegis'] },
                glacies:  { role: 'frost_stitch', affixes: ['regen', 'jump'], tags: ['frostStitch'] },
                mikro:    { role: 'fission_cell', affixes: ['clone', 'healer'], tags: ['fissionLink'] },
                devourer: { role: 'maw_thrall', affixes: ['devour', 'shield'], tags: ['mawFeed'] },
                viridis:  { role: 'spore_vassal', affixes: ['regen', 'healer', 'armorSpore'], tags: ['sporeArmor'] },
                tesla:    { role: 'conductor', affixes: ['clone'], tags: ['teslaConductor'] },
                chimera:  { role: 'chaos_feed', affixes: [], tags: ['chaosFeed'] },
                ouroboros:{ role: 'orbit_echo', affixes: ['shield', 'haste', 'regen'], tags: ['orbitAttachment'] }
            }
        },
        // ==================== [v15.4] CBL 五层复利（单一事实源：03 §B.3 / 05 §A.2） ====================
        // 五层 cap / Upc / H(d,τ) / BM(d,τ) / 单发安全阀只在这里；其它文件禁止硬编码这些值。
        // 回滚开关：enabled=false → 层倍率恒 1、HP_c≡calcRoundBaseEnemyHp、Boss 倍数恒 boss.mult（V15.3 逐位行为）。
        v154Compound: {
            enabled: true,
            gateStartDepth: 5,        // d ≤ 5 全层 1.00（R1–R5 与 V15.3 逐位一致）
            rampRho: 20,
            rampRefDepth: 100,
            endlessSoftCap: 1.25,
            rampPow: 1.5,
            layers: {
                // pin：上游 game.pinboardResonanceSnapshot（01 §5.3 p95 曲线，节点间对数线性）
                pin: { capMax: 5.0, upcKnots: [[5, 1], [6, 1.11], [15, 1.45], [30, 1.95], [60, 3.05], [100, 3.75], [150, 4.0]] },
                // cat：上游 game.skillCatalystMult（02 §4.4 深度参考值，阶梯：≤9 → 1.0，≤19 → 2.5，R20+ → 3.6）
                cat: { capMax: 5.0, upcSteps: [[9, 1], [19, 2.5], [null, 3.6]] },
                // rxn：上游 1 + 0.5 × enemy._rxnEscalation；Upc = 1 + perStep × maxSteps = 5.0
                rxn: { capMax: 5.0, perStep: 0.5, maxSteps: 8 },
                // od：上游 1 + 0.35 × game.crystalResonance；Upc = 1 + perResonance × resonanceCap = 5.2
                od: { capMax: 5.0, perResonance: 0.35, resonanceCap: 12 },
                vuln: { capMax: 2.5, floor: 1.35, perMatchedAttr: 0.25 },
            },
            // §B.2.5 构筑档阶梯：fill 上界 / 下界 / Boss 击杀回合目标（τ0 无目标 → H≡1，永不比旧版更难）
            buildTiers: [
                { maxFill: 0.25, minFill: 0.00, targetTurns: null },
                { maxFill: 0.50, minFill: 0.25, targetTurns: 3.2 },
                { maxFill: 0.75, minFill: 0.50, targetTurns: 2.6 },
                { maxFill: 1.01, minFill: 0.75, targetTurns: 2.0 },
            ],
            tierStepPerWave: 1,
            tierDowngradeWaves: 3,
            legacyTurnFloor: 0.98,
            // [d, H(τ0), H(τ1), H(τ2), H(τ3)]，节点间对数线性；τ0 列恒 1
            hpKnots: [
                [5, 1, 1, 1, 1], [6, 1, 1, 1, 1], [8, 1, 1, 1, 1], [10, 1, 1, 1, 1],
                [12, 1, 1.249, 1.361, 1.381], [15, 1, 1.5, 2.2, 2.756], [20, 1, 1.862, 3.148, 4.068],
                [25, 1, 2.286, 4.179, 6.03], [30, 1, 2.774, 5.756, 9.152], [40, 1, 2.74, 6.536, 11.986],
                [50, 1, 1.957, 5.451, 11.008], [60, 1, 1.399, 4.41, 9.573], [80, 1, 1, 1.87, 4.312],
                [100, 1, 1, 1, 1.898],
            ],
            // DECISION-1：Boss 血量倍数曲线（只加 Boss 血量，不动杂兵 / 守门 / 1M 口径）
            boss: {
                mult: 8.5,                                  // τ0 与 d ≤ 5 恒为此值 → R1–R5 逐位不变
                targets: { 1: 3.0, 2: 2.5, 3: 2.0 },        // 各档 Boss 击杀回合目标（在表 B-3 代表填充率上反解）
                // [d, BM(τ0), BM(τ1), BM(τ2), BM(τ3)]，节点间对数线性
                multKnots: [
                    [5, 8.5, 8.5, 8.5, 8.5], [6, 8.5, 5.531, 4.789, 9.211], [8, 8.5, 6.265, 5.622, 11.467],
                    [10, 8.5, 8.738, 8.417, 18.829], [12, 8.5, 9.981, 9.308, 22.267], [15, 8.5, 14.48, 10.912, 23.433],
                    [20, 8.5, 14.627, 10.549, 20.636], [25, 8.5, 15.379, 11.178, 18.075], [30, 8.5, 16.992, 11.742, 15.791],
                    [40, 8.5, 18.743, 12.618, 12.587], [50, 8.5, 21.327, 13.299, 13.765], [60, 8.5, 23.67, 13.844, 14.983],
                    [80, 8.5, 13.811, 14.324, 14.66], [100, 8.5, 5.749, 11.569, 14.145],
                ],
            },
            // 击杀溢出连锁：只传 1 跳，标记 origin:'derived', compounded:true
            overkill: { spillRatio: 0.30, maxFracOfTargetMaxHp: 1.0, rangeCells: 2, depth: 1 },
            // R2-A 兜底「共振补给」：只补生产端，永不补伤害乘区、不调血量
            aid: { triggerRatio: 0.55, needWaves: 2, maxGrantsPerAct: 2 },
            intercept: { skillPerTurn: 2, skillRatio: 3, ammoRatio: 1.2, pinBank: 2, shardXCoeff: 0.15, shardPCoeff: 0.5 },
            hitCeilMult: 40,
            hitCeilAbs: 1e12,
            hpCeilAbs: 1e12,
        },
        // ==================== [v15.4] 活体晶石敌（单一事实源：03 §A.3/§A.4/§A.8） ====================
        // 回滚开关：enabled=false → 不生成晶石敌、不产 crystalResonance（U_od 恒 1）。
        livingEnemies: {
            enabled: true,
            archetypes: {
                alpha_flea: {
                    id: 'α_flea', name: '棱隙跳蚤', minRound: 8, hpMult: 0.6,
                    move: 'phaseHop', shotsPerWave: 1, shape: 'diamond',
                    crystal: { speed: 3.2, hp: 1, wallDamage: 1, charge: 1 },
                },
                alpha_swoop: {
                    id: 'α_swoop', name: '晶翼掠食者', minRound: 11, hpMult: 0.8,
                    move: 'swoop', shotsPerWave: 1, spread: { count: 3, deg: 14 }, shape: 'triangle',
                    crystal: { speed: 2.2, hp: 1, wallDamage: 1, charge: 1 },
                },
                beta_spire: {
                    id: 'β_spire', name: '共鸣孢塔', minRound: 16, hpMult: 2.5,
                    move: 'static', moveInterval: 3, shotsPerWave: 0.5, chargeTurns: 2, shape: 'hexagon',
                    crystal: { speed: 1.6, hp: 2, wallDamage: 2, charge: 2 },
                },
            },
            // p_living(d) = 0 (d<8)，否则 min(max, base + perDepth×(d−8))
            spawn: { startRound: 8, chance: { base: 0.06, perDepth: 0.012, max: 0.30 }, liveCap: { base: 1, per10: 1, max: 4 }, bossAttendant: { archetype: 'alpha_flea', onBreakRecover: true } },
            shots: {
                maxInFlight: 6, maxShards: 8, lifeFrames: 600, releaseIdleFrames: 120,
                perEnemyPerWave: 1.4,              // α 系 1 + β_spire 0.5 → R100 = 4 敌 × 1.4 = 5 发/波
                crystalRadiusPx: 9,                // 圆对圆检测半径（视觉 ≥18 px）
                dedupeFrames: 12,                  // 同一「玩家弹 × 晶弹」12 帧内只结算 1 次
                parryZonePx: 120, parrySlowScale: 0.4, parrySlowBudgetMs: 2000,
            },
            resonance: { perTurnCap: 12, carry: 0.5, gateDepth: 5, pinBankCap: 2 },
            intercept: { skillPerTurn: 2, skillRatioMax: 3 },
            silt: { perStack: 0.12, max: 3, startRound: 13 },
        }
    },
    /** [v10.0] 倍率弹珠机合成天赋配置（由局外商店重放） */
    plinkoFusion: {
        slotWidenLevel: 0,
        slagSalvageLevel: 0,
        magnetBiasLevel: 0,
        essenceCloneLevel: 0,
        critOverloadLevel: 0,
    },
    /** [v15.4] 钉盘机构力学 / 子步进 / 看门狗 / 账本（单一事实源：01 §6 / 05 §A.2） */
    pinball: {
        enabled: true,
        mechEnabled: true,            // 回滚开关：false → 走 V15.3 钉盘行为
        hardSpeedCap: 14.5,
        mechMaxSpeed: 9.5,
        substepPx: 6.5,               // 每个子步 ≤6.5 px < 圆钉 9.8 / 线段 10.1 → 14.5 全速不隧穿
        substepMax: 4,
        mechAirtimeFrames: 90,        // 机构事件后 90 帧内整段跳过计分块（B3 双保险）
        attrCollectCapPerBall: 14,
        bumper: { radius: 9, kick: 4.2, minOut: 3.5, retriggerFrames: 10, kicksPerBall: 24 },
        sling: { kick: 3.6, activeFaceDot: 0.5, retriggerFrames: 12, kicksPerBall: 16 },
        flipper: {
            length: 30, thickness: 8, restDeg: 30, upDeg: -25, upFrames: 8, holdFrames: 6,
            downFrames: 10, cooldown: 30, sensorH: 22, usesPerBall: 3, surfaceGain: 1.6,
        },
        spinner: { boost: 1.15, revGain: 0.35, decay: 0.96, maxRevsPerPass: 6, passCooldown: 20 },
        dropTarget: { radius: 5, resetDelay: 90, raiseClearance: 2, raiseDeferMax: 60, completionsPerGathering: 2 },
        jackpot: { windowFrames: 300 },
        kickout: { dwell: 36, maxDwell: 60, ejectSpeed: 9.0, cooldown: 45, chargesPerSession: 2, escapeSpeed: 4 },
        lock: { capacity: 2, maxHoldFrames: 300, soloHoldFrames: 45, releaseStagger: 8, releaseVx: 2.5, releaseVy: 1.5 },
        multiball: { maxLiveBalls: 6, maxExtraSpawnsPerGathering: 3, extraAttrCap: 2 },
        watchdog: {
            windowFrames: 240, minProgressPx: 24, muteFrames: 120, escapeVy: 3.5, escapeVxMax: 1.2,
            noclipFrames: 30, maxLifetimeFrames: 1800, budgetP95Ms: 12000, budgetP99Ms: 20000,
        },
        ledger: {
            comboK: 80, chainWindow: 45, chainMax: 10, chainStep: 0.1,
            spChargePerGatherCap: 1.4, spChargeBankCap: 2.0, crystalBankPerGatherCap: 2,
            comboCapByRound: [[1, 1.0], [6, 1.5], [10, 2.0], [20, 2.6], [40, 3.2], [60, 4.0]],
        },
    },
    /** [v15.4] 技能联动：阶位 / 超频 / 催化 / 共鸣爆发 / 晶石拦截（单一事实源：02 §11.1 / 05 §A.2） */
    skillSynergy: {
        enabled: true,                // 回滚开关：false → 与 v15.3 等价
        tierRules: { t1: { requires: 'slot2_unlocked', minRound: 6 }, t2: { round: 10, bossKills: 1 }, t3: { round: 20, bossKills: 2 } },
        overclock: {
            capByTier: [0, 1, 2, 3], perRoundGainCap: 2, outputMult: 1.5, overflowCharge: 0.25,
            bankCap: 2.0, bankPerCharge: 1.0, bankChargesPerRound: 1, jackpotFirstPerRound: true,
        },
        catalyst: {
            stackValue: 0.2, stackCapByTier: [0, 0, 5, 10], uCapByTier: [1, 1, 2.5, 4.0],
            overclockExtraStack: 1,
            damageBudgetMult: 2.5,     // 唯一预算系数（02 §3.1/§6.3/§9 I8/§13⑤ 全仓一致）
            displayMinEffective: 1.15,
        },
        burst: { shots: 2, bonusByTier: [0, 0, 0.5, 1.0], openCatalystHits: 2, openReflects: 2 },
        mutation: { maxByTier: [0, 1, 1, 2], enabledHooks: 'P0' },
        pulse: { enabled: false /* P1 */, countByTier: [0, 0, 1, 2], overclockExtra: 1 },
        // DECISION-2：任意 defense tag 技能都可开反射窗（7 个技能 + lightning_shield 词条），不点名技能
        crystal: {
            interceptPerCost: 1, aegisParryBase: 2, parryTag: 'defense',
            reflectsPerTurnMax: 2, reflectResonanceRatio: 3, reflectAmmoCost: 0,
        },
        p2: { grandResonance: false, echoCast: false, pinboardEchoMarks: false, furnaceSeals: false, keepOverclockToggle: false },
    },
    /** 游戏玩法配置 */
    gameplay: {
        deviceTiltBaseAngle: 60,
	        initWindPegs: 0,
	        initSwordPegs: 0,
	        baseDamage: 1,
        potionAlchemyFailRefundRatio: 0.35,
        greedyWheelChance: 0.70,
        greedyWheelIntervalFrames: 24,
        greedyWheelPreludeFrames: 22,
        greedyWheelFireDelayFrames: 10,
        greedyWheelMaxChain: 4,
	        laserLengthBonus: 0,    
        enemyShowTimeFrames:72,
        relicChoiceNum:4,
        // Combat arena is narrower than the full canvas because the side bands are decorative.
        combatSideInsetRatio: 0.08,
        combatSideInsetMin: 24,
        combatSideInsetMax: 44,
        enemyCols:6,
        cols: 10,           // 网格列数 
        rows: 5,           // 钉子行数
        spacingX: 35,      // 钉子水平间距
        spacingY: 32,      // 钉子垂直间距
        startRows: 3,       // [难度调低] 原 4 -> 初始生成3行敌人，减少第1关压力
        spawnMin: 2,        // [难度调低] 原 3 -> 每波最少生成2个，降低前期压力
        selectionCount: 6,  // 选卡阶段提供多少张卡
        selectionReq: 3,     // 需要选择多少张卡
        assimilationDoubleMultiplier: 1.5,
        enemyDropBaseChance: 0.04,
        enemyDropRoundBonus: 0.004,
        enemyDropRoundBonusCap: 20,
        enemyDropAffixBonus: 0.03,
        enemyDropMaxChance: 0.24,
        enemyDropRelicBaseChance: 0.12,
        enemyDropRelicAffixBonus: 0.12,
        enemyDropRelicHighHpThreshold: 120,
        enemyDropRelicHighHpBonus: 0.08,
        enemyDropRelicMaxChance: 0.45,
        enemyDropPureEssenceChance: 0.35,
        hitCooldowns: 17,    // 默认基础冷却时间
        pegCooldownAdd: 7,   // 每次触发增加的冷却帧数
        pegCooldownDecay: 2, // 每秒减少的冷却帧数
        relicChance: 0.1,
        initTriggerThreshold: 15,
        nextTriggerThresholdIncrease: 8,
        // ==================== [v2 钉板模块化] 模块网格 ====================
        moduleCols: 5,                 // 模块网格列数（奇数列，保证初始钉盘中轴居中）
        moduleRows: 3,                 // 模块网格行数（共 15 槽）
        moduleDefaultSlots: 5,         // 默认开放的模块槽位数（初始只开放首行 5 个钉板）
        moduleInitialSlots: [0, 1, 2, 3, 4],
        moduleUnlockOrder: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 11, 12, 13, 10, 14],
        moduleAreaTopY: 60,            // 模块区域起始 Y 坐标（画布顶部留白）
        moduleAreaBottomMargin: 80,    // 模块区域底部留白
        moduleSpacingX: 0,             // 模块横向间距 px；接缝由相邻模块边缘钉共同形成
        moduleSpacingY: 0,             // 模块纵向间距 px；上下行边缘钉共同形成连续通道
        // 钉板左右两侧到画布墙的留白（每侧 1.5 个弹珠直径 = 1.5 × 2 × 7.7 ≈ 23 px）
        moduleAreaSideMargin: 23,
        bottomRewardZoneChance: 0.22,  // 每次研磨阶段生成至少一个底部奖励分栏的基础概率
        bottomRewardZoneAdditionalChance: 0.36, // 已生成 1 个后，继续生成下一个分栏的递减概率
        bottomRewardZoneMaxCount: 3,   // 少数回合可同时出现多个窄奖励分栏
        bottomRewardZoneWidthMultiplier: 2.8, // 分栏两侧为实体碰撞板，中心可通过窗口仍然很窄
        bottomRewardZoneHeight: 48,
        bottomRewardOnlyTypes: ['explosive', 'laser', 'overcharge'],
        bottomRewardZoneWeights: { explosive: 2, laser: 1, overcharge: 1 },
        // ==================== [v2 局内商店 + 符文碎片经济] ====================
        runShopFirstOfferRound: 3,     // 第一次商人固定在第 3 回合到访
        runShopRandomWaitMin: 3,       // 后续商人离开后，等待 3..当前回合数的随机回合数
        runShopVisitDurationRounds: 1, // 每次商人到访仅本回合开放（R3 / R8 / R13... 每 5 回合一次，绝不连出）
        runShopStarterBoostShield: 2,  // 首访免费临时援助：本局护盾层数
        runShopStarterBoostFlatDamage: 1, // 首访免费临时援助：临时基础伤害
        runShopStarterBoostDamageRounds: 2, // 首访免费临时援助：基础伤害持续回合
        runShopStarterBoostFragments: 12, // 首访免费临时援助：本局局内碎片
        runShopInterval: 0,            // 旧版固定周期入口已停用，由随机到访日程控制
        runShopOfferAfterBoss: false,  // 旧版 Boss 后强制入口已停用
        runShopMinFragmentsToOffer: 0, // 随机到访不再要求玩家预先持有碎片
        runShopSkipRelicBonus: 18,     // [v9] 放弃遗物补偿局内碎片（原 12）
        runShopRefreshCost: 5,         // [v9] 刷新商店消耗碎片（原 10）
        runShopItemsPerOffer: 5,       // 每次刷新提供的商品数
        runShopRunesRatio: 0.6,        // 商品中符文占比
        runShopMixedMarblePackPrice: 12, // [v9] 杂色三珠包价格（原 18）
        runResourcePackFragments: 48,  // 兼容旧资源包；普通弹珠倾向遗物按半包发局内碎片
        runShopEndOfRunFragmentSettle: 1.0, // [v9] 局末未消费碎片 100% 结转（原 30%）
        enemyDropFragmentChance: 0.75, // [v9] 普通敌人击杀掉落碎片概率（原 30%）
        enemyDropFragmentBaseAmount: 1,
        enemyDropFragmentRoundBonus: 0.01, // 每回合 +1%
        enemyDropFragmentChanceCap: 0.95,  // 普通敌人掉落概率上限
        eliteFragmentDrop: 8,           // [v9] 精英敌人击杀必掉 8 碎片（原 3）
        eliteFragmentDropChance: 1.0,
        bossFragmentDrop: 25,           // [v9] Boss 击杀必掉 25 碎片（原 8）
        maxSkillPoints: 3,  // 技能点上限
        maxEquippedSkills: 3,  // [v10.0] 精简为 3 槽高辨识度主动技（战术强化 / 流派奥义 / 战术王牌）
        skillChargeFirstShotBonus: 0,   // 局外雷光充能按已购等级重放
        skillChargeShotGain: 0.25,      // [v10.0] 每发射 1 发子弹 +25% 永久充能
        skillChargeHitGain: 0.05,       // [v10.0] 命中 +5% 永久充能
        skillChargeKillGain: 0.20,      // [v10.0] 击杀 +20% 永久充能
        skillChargeReactionGain: 0.35,  // [v10.0] 元素反应/破绽击破 +35% 永久充能
        skillChargeRetainRatio: 1.0,    // [v10.0] 100% 永久保留，取消隐蔽衰减
        skillChargeDecayRate: 0,        // [v10.0] 零衰减
        spSlotsStartRow:3,
        spSlotsEndRow:8,
        fireSpreadDamagePercent:0.25,
        fireSpreadTempIncrease:50,
        fireSpreadRadius:100,
        assimilationChance: {
            bounce: 0.11,
            damage: 0.10,
            cryo: 0.10,
            pyro: 0.10,
            lightning: 0.09,
            pierce: 0.08,
            scatter: 0.08,
            echo: 0.08,
            venom: 0.09,
            overcharge: 0.08
        },
        // [新增] 特殊变体概率乘子（双轨可达：钉盘提供克制的低概率自然突变基线，符文词条与超凡精炼可稳定定向达成）
        specialMutationMult: 0.18, // 自然变异概率乘子 (基于同化概率，约 1.4%~2.0% 自然惊喜突变)
        specialUpgradeMult: 0.42,   // 升级概率乘子 (基于同化概率)
        // [激光折射系统] 折射机制参数
        laserRefractionBaseChance: 0.30,  // 折射基础触发概率 (30%)
        laserRefractionBounceBonus: 0.05, // 每层 bounce 增加的触发概率 (+5%)
        laserRefractionMaxChance: 0.80,   // 折射触发概率上限 (80%)
        laserRefractionRadius: 150,       // 折射搜寻范围半径 (px)
        laserRefractionDamageDecay: 0.75, // 每次折射的伤害衰减系数 (75%)
        laserRefractionWidthDecay: 0.85,  // 每次折射的光线宽度衰减系数 (85%)
        laserRefractionMaxTotal: 14,      // [v12.0] 单次发射最大折射总次数 (由 50 收紧至 14，防激光叠层防爆)
        laserRefractionDepthDecay: 0.65,   // 每增加一层折射深度，概率乘以该系数 (65%)。第 1 层折射概率 × 0.65，第 2 层 × 0.65^2，以此类推
        
        // [动态掉落与保底系统 - V2 回合生成时判定]
        dropPity: {
            // 保底阈值：连续生成 N 行未命中掉落，下一行强制命中
            essenceSpawnMiss: 4,      // 精华保底：连续 4 行未掉落，第 5 行强制出精华
            relicSpawnMiss: 12,       // 遗物保底：连续 12 行未掉落遗物，第 13 行强制出遗物
            
            // 动态概率修正系数
            playerPowerWeight: 0.5,   // 玩家战力对掉率的影响权重（战力越低，掉率越高）
            enemyHpWeight: 0.3,       // 敌人血量对掉率的影响权重（血量越高，掉率越高）
            traceHpWeight: 0.4,       // 踪迹剩余血量对掉率的影响权重（踪迹血量越低，掉率越高）
            
            // 概率修正范围
            minChanceMult: 0.5,       // 最小概率倍率（战力极强时）
            maxChanceMult: 2.5,       // 最大概率倍率（战力极弱时）
            
            // 场上奖励密度控制
            fieldRewardLimit: 3,      // 场上带奖励敌人超过此数时开始衰减
            fieldRewardDecay: 0.4,    // 每多一个带奖励敌人，掉率乘以该系数
            fieldRewardHardCap: 5,    // 场上带奖励敌人达到此数时，强制将掉落概率归零且暂停保底累加
            
            // 战力碾压判定（禁用保底且暂停保底计数器累加）
            powerCrushThreshold: 2.0, // 玩家战力超过期望血量此倍数时禁用保底
            
            // 紧急救援机制（预测性提前送出）
            emergencyReliefThreshold: 0.7,  // 生存压力超过此阈值时触发紧急救援
            emergencyReliefCooldown: 3      // 紧急救援触发后的冷却回合数
        }
    },
    /**
     * [v13.0] 技能渐进解锁里程碑与 Lv.1 → Lv.3 升级曲线（单一事实源）
     */
    skillProgression: {
        maxLevel: 3,
        upgradeCosts: {
            2: 18, // Lv.1 → Lv.2 消耗局内碎片
            3: 36, // Lv.2 → Lv.3 消耗局内碎片
        },
        levelMultipliers: {
            1: 1.0,
            2: 1.30,
            3: 1.65,
        },
        slots: {
            slot1: {
                role: 'tactical',
                skillId: 'skill_overload_chamber',
                unlockRule: 'first_charge',
                label: '首次技能充能满条（100%）觉醒解锁',
            },
            slot2: {
                role: 'resonance',
                unlockRule: 'round_or_element_or_boss',
                unlockRound: 4,
                unlockElementLayers: 6,
                unlockOnBoss: true,
                label: '第 4 回合 / 主属性累计 ≥6 层 / 首领战解锁',
            },
            slot3: {
                role: 'trump',
                unlockRule: 'external_source_only',
                allowDefaultAegis: false,
                label: '激活符文词条 / 拾取技能遗物 / 局内商店购买解锁',
            },
        },
    },
    //  [v12.0] 初始概率权重配置（与 40 球漏斗稀缺哲学对齐：白珠大头、弹性/增伤少量、元素与高阶稀缺）
    probabilities: { 
        white: 100,
        bounce: 12,
        damage: 7,

        // 稀缺物理与元素系
        pierce: 3,
        scatter: 3,
        cryo: 4,
        pyro: 4,
        lightning: 4,
        venom: 3,

        // 极稀缺特殊系
        laser: 1,
        explosive: 1,
        echo: 2,
        resonance: 2,
        rainbow: 1,
        matryoshka: 1,
    },
    /** 视觉表现配置 (新增) */
    visuals: {
        baseRadius: 7,          // 基础半径 (原来是11，改小一点更精致)
        
        // --- 尺寸动态影响 ---
        damageGrowth: 0.4,      // 每 1 点伤害增加多少半径像素
        maxSizeBonus: 5,        // 伤害导致的半径增加上限 (防止子弹无限变大)
        
        // --- 类型缩放倍率 ---
        copyScale: 0.6,         // 复制/散射子弹的缩放比例 (0.6 = 60%大小)
        explosiveScale: 1.15,   // 爆炸子弹的放大倍率
        arrowScale: 0.9,        // 穿透(箭头)形状的视觉修正 (箭头显大，稍微缩一点)
        
        // --- 特效强度 ---
        glowBase: 10,           // 基础光晕模糊度
        glowPerDamage: 1.5,     // 每点伤害增加的光晕
        maxGlow: 30             // 最大光晕限制
    },

    // ==================== 敌人渲染管线增强参数 (Task A) ====================
    enemyRender: {
        // A1: Layer 1.5 材质光泽渐变
        // 顶部白色叠加 alpha（模拟凸起高光）
        glossTopAlpha: 0.08,
        // 底部黑色叠加 alpha（模拟底部阴影）
        glossBottomAlpha: 0.12,

        // A2: Layer 4 战损裂纹（血量联动）
        // 血量比例低于此阈值时显示战损裂纹
        battleDamageFissureThreshold: 0.3,
        // 裂纹最大 alpha（血量为 0 时达到）
        battleDamageFissureMaxAlpha: 0.6,

        // A3: 受击 Squash & Stretch 形变
        // 单次伤害占最大血量比例的上限（防止一次性大伤害导致过度形变）
        hitImpactMax: 0.15,
        // 每帧衰减系数（每帧 × hitImpactDecay）
        hitImpactDecay: 0.85,
        // X 轴拉伸系数（宽度放大倍率）
        hitImpactScaleX: 0.5,
        // Y 轴压缩系数（高度缩小倍率）
        hitImpactScaleY: 0.5,
        // Hit flash is intentionally subtle so damage numbers stay readable.
        hitFlashDuration: 2,
        hitFlashMaxAlpha: 0.16,
        // Delayed damage trail only marks recently lost HP; it should not whiten the current HP fill.
        delayedDamageTrailHold: 12,
        delayedDamageTrailAlpha: 0.18,
        delayedDamageTrailColor: '#fca5a5',

        // E1: 随机静态倾斜（Static Tilt）
        // 最大静态倾斜弧度（约 ±2.5°），普通敌人使用，elite 乘 0.6，boss 为 0
        staticTiltMax: 0.044,

        // E2: 纹理色调随机偏移（Hue Shift Overlay）
        // 色调偏移最小透明度
        hueShiftAlphaMin: 0.04,
        // 色调偏移透明度随机范围
        hueShiftAlphaRange: 0.04,

        // E3: 边角随机磨损点（Corner Wear Dots）
        // 磨损点最少数量
        wearDotCountMin: 2,
        // 磨损点最多数量
        wearDotCountMax: 4,
        // 磨损点最小透明度
        wearDotAlphaMin: 0.25,
        // 磨损点最大透明度
        wearDotAlphaMax: 0.45,

        // D1: 呼吸缩放（Breathing Scale）
        // 呼吸缩放幅度（scale 偏移量，如 0.018 表示 ±1.8%）
        breatheAmplitude: 0.018,
        // 呼吸周期（毫秒），越小越快
        breathePeriod: 3200,

        // D2: 待机微浮动（Idle Float）
        // 垂直浮动幅度（像素），如 1.5 表示上下各 1.5px
        idleFloatAmplitude: 1.5,
        // 浮动周期（毫秒），与呼吸错开节奏
        idleFloatPeriod: 2600,

        // D1/D3 升级：呼吸缓动曲线升级（Breathe Curve Upgrade）
        // 呼吸缓动指数（1.0=线性正弦，越大停留感越强）
        breatheEasingPower: 1.5,
        // 边框脉冲过曝叠加层最大透明度（lighter 模式高光描边）
        borderPulseOverglowAlpha: 0.25,
        // elite 边框光晕强度倍率（体现精英感）
        borderPulseEliteMultiplier: 1.8,
        // boss 边框光晕强度倍率（体现威压感）
        borderPulseBossMultiplier: 2.5,
        // boss 边框脉冲周期倍率（越小越快）
        borderPulseBossPeriodMult: 0.75,

        // D3: 边框脉冲光晕（Border Pulse Glow）
        // 光晕最大 shadowBlur 值
        borderPulseBlurMax: 8,
        // 脉冲周期（毫秒）
        borderPulsePeriod: 2800,
        // normal 敌人光晕颜色（冷灰蓝，微弱存在感）
        borderPulseColorNormal: '#94a3b8',
        // elite 敌人光晕颜色（金色脉冲）
        borderPulseColorElite: '#facc15',
        // boss 敌人光晕颜色（红色脉冲）
        borderPulseColorBoss: '#ef4444',

        // D4: 激光照射抖动反馈（Laser Hit Shake）
        // 照射抖动持续时间（帧数）
        laserHitShakeDuration: 12,
        // 照射抖动最大幅度（像素）
        laserHitShakeAmplitude: 3.5,
        // 照射抖动衰减系数（每帧乘以该值）
        laserHitShakeDecay: 0.88,

        // Enemy telegraph: special-action preview shown before enemies act.
        telegraphDuration: 48,
        telegraphPanelRadius: 12,
        telegraphIconSize: 24,
        telegraphLabelSize: 12,
        telegraphYOffset: 42,
        telegraphShake: 2.5,

        // Layer 3.5 Breathe: 词缀核心过曝叠加层最大透明度
        // 比 Boss 弱（Boss 约 0.4），避免普通/精英敌人词缀特效喜宾夺主
        // [降低护盾亮度] 0.2 → 0.12，减少 lighter 模式白色过曝对下层细节的遮盖
        affixCoreOverglowAlpha: 0.12,

        // T2: Boss 核心过曝模拟（Boss Core Overglow）
        // Boss 过曝叠加层最大透明度（0=关闭，1=最强），随呼吸周期动态变化
        bossOverglowAlpha: 0.35,
        // 狂暴状态下过曝强度倍率（叠加在 bossOverglowAlpha 上）
        bossOverglowBerserkMult: 1.5,
        // Boss 位图本体轻量分区呼吸：高/中画质下把 384x256 帧拆为本体与底座两段绘制，
        // 两段使用不同频率/相位；low 档回退为单次整图绘制以控制 drawImage 次数。
        bossSpriteMotion: {
            enabled: true,
            splitY: 0.72,
            overlapRatio: 0.018,
            easingPower: 1.45,
            mediumScale: 0.78,
            nonIdleScale: 0.32,
            bodyScaleX: 0.006,
            bodyScaleY: 0.022,
            bodyLiftRatio: 0.012,
            baseScaleX: 0.007,
            baseScaleY: 0.006,
            baseDropRatio: 0.004,
            profiles: {
                default: { bodyHz: 0.58, baseHz: 0.28, bodyAmp: 1.0, baseAmp: 0.6, phase: 0.0, basePhase: 1.5 },
                ignis: { bodyHz: 0.86, baseHz: 0.38, bodyAmp: 1.1, baseAmp: 0.62, phase: 0.2, basePhase: 1.8 },
                glacies: { bodyHz: 0.46, baseHz: 0.22, bodyAmp: 0.72, baseAmp: 0.46, phase: 0.4, basePhase: 2.1 },
                mikro: { bodyHz: 0.78, baseHz: 0.32, bodyAmp: 0.96, baseAmp: 0.55, phase: 1.0, basePhase: 2.6 },
                devourer: { bodyHz: 0.52, baseHz: 0.24, bodyAmp: 1.35, baseAmp: 0.7, phase: 0.8, basePhase: 2.4 },
                viridis: { bodyHz: 0.58, baseHz: 0.27, bodyAmp: 0.9, baseAmp: 0.6, phase: 1.4, basePhase: 2.8 },
                tesla: { bodyHz: 1.05, baseHz: 0.44, bodyAmp: 0.82, baseAmp: 0.42, phase: 2.2, basePhase: 0.6 },
                chimera: { bodyHz: 0.64, baseHz: 0.3, bodyAmp: 1.18, baseAmp: 0.64, phase: 2.7, basePhase: 1.2 },
                ouroboros: { bodyHz: 0.42, baseHz: 0.18, bodyAmp: 0.58, baseAmp: 0.32, phase: 0.0, basePhase: 2.9, splitY: 0.64 }
            }
        },

        // Arc Boss VFX 高阶视觉特效参数（Task T3）
        // Devourer 深渊核心震颤幅度（像素），DEVOURING 状态下核心的随机位移范围
        devourerCoreShakeAmplitude: 2,
        // Ouroboros 符文呼吸缓动指数，控制 Math.pow 的幂次，值越大呼吸越有停留感
        ouroborosRuneBreathePower: 1.5,
        // Ouroboros 狂暴共鸣光环三角形数量（均匀分布在环形外侧）
        ouroborosBerserkResonanceCount: 6,

        // ===== 精英（Elite）晶化变异装饰参数 =====
        // 虚空晶核旋转速度（弧度/秒）
        eliteCoreRotateSpeed: 0.8,
        // 虚空晶核半径（相对于 min(w,h) 的比例）
        eliteCoreRadiusRatio: 0.22,
        // 虚空晶核过曝叠加最大透明度（lighter 模式）
        eliteCoreOverglowAlpha: 0.45,
        // 流光金边：高光点沿边框移动的速度（0~1 循环，值越大越快）
        eliteBorderFlowSpeed: 0.4,
        // 流光金边：高光点宽度（0~1，相对于边框总周长）
        eliteBorderFlowWidth: 0.18,
        // 流光金边：炫彩流光速度（6+ 词条大BOSS 专用，比金边更快）
        eliteBorderRainbowFlowSpeed: 0.6,
        // 流光金边：炫彩流光宽度
        eliteBorderRainbowFlowWidth: 0.22,

        // ===== 精英/Boss 边框分级样式参数（Border Tier）=====
        // 根据词条数量决定边框颜色与线宽，共 6 档：
        //   0 词条 → 无特殊边框（normal 灰色）
        //   1 词条 → 铁边框
        //   2 词条 → 铜边框
        //   3 词条 → 银边框
        //   小BOSS / 4-5 词条 → 金边框（含流光）
        //   大BOSS / 6+ 词条 → 炫彩流光边框
        // 铁边框：哑光铁灰色
        borderTierIronColor: '#6b7280',
        borderTierIronWidth: 1.25,
        borderTierIronGlow: '#9ca3af',
        borderTierIronGlowBlur: 6,
        // 铜边框：暖铜橙色
        borderTierBronzeColor: '#b45309',
        borderTierBronzeWidth: 1.5,
        borderTierBronzeGlow: '#d97706',
        borderTierBronzeGlowBlur: 8,
        // 银边框：冷银白色
        borderTierSilverColor: '#94a3b8',
        borderTierSilverWidth: 1.5,
        borderTierSilverGlow: '#e2e8f0',
        borderTierSilverGlowBlur: 10,
        // 金边框：流光金色（与精英装饰 E4 共用流光逻辑）
        borderTierGoldColor: '#facc15',
        borderTierGoldWidth: 1.75,
        borderTierGoldGlow: '#fde68a',
        borderTierGoldGlowBlur: 14,
        // 炫彩流光边框：彩虹渐变循环（大BOSS / 6+ 词条）
        borderTierRainbowWidth: 2,
        borderTierRainbowGlowBlur: 18,

        // 晶化切面：叠加层最大透明度
        eliteCrystalFacetAlpha: 0.12,

        // ===== Boss（Boss）深渊熔炉装饰参数 =====
        // 深渊黑晕：紧贴身体的阴影 shadowBlur 值
        bossAbyssalAuraBlur: 28,
        // 深渊黑晕：阴影颜色（深红近黑）
        bossAbyssalAuraColor: '#450a0a',
        // 熔岩脉络：脉络呼吸周期（毫秒）
        bossMagmaVeinPeriod: 1800,
        // 熔岩脉络：脉络最大透明度（screen 模式）
        bossMagmaVeinAlpha: 0.22,
        // 狂暴闪烁：闪烁频率（Hz），值越大闪烁越快
        bossBerserkFlickerHz: 8,
        // 狂暴闪烁：过曝白核最大透明度（lighter 模式）
        bossBerserkCoreAlpha: 0.55,

        // ===== 词缀阶梯式渲染参数 =====
        // shield 精英：交点节点高光半径（像素）
        eliteShieldNodeRadius: 3.5,
        // shield 精英：交点节点高光最大透明度
        // [降低护盾亮度] 0.7 → 0.45，减少精英/Boss 节点高光对下层细节的遮盖
        eliteShieldNodeAlpha: 0.45,
        // regen 精英：上升气泡数量
        eliteRegenBubbleCount: 5,
        // regen Boss：生物脉络数量
        bossRegenVeinCount: 6,
        // haste 精英：电弧折线分段数
        eliteHasteArcSegments: 4,
        // clone 精英：重影偏移量（像素）
        eliteCloneGhostOffset: 4,
        // clone Boss：轨道卫星数量
        bossCloneSatelliteCount: 3,

        // ===== 奖励标记敌人专属光晕参数 (Pending Reward Halo) =====
        // 适用于 _pendingRewardType 不为空的敌人，在 idle 状态下显示专属光晕
        // 设计原则：借鉴精英晶化变异的视觉语言，三种类型必须一眼可辨

        // --- 遗物（relic）：「宝藏封印」风格 ---
        // 借用精英 E2 虚空晶核（金色版）+ E4 流光金边 + 双层脉冲环
        // 金色光晕：外圈 shadowBlur 最大值（像素）
        relicHaloBlurMax: 28,
        // 金色光晕：脉冲周期（毫秒）
        relicHaloPeriod: 1600,
        // 金色光晕：外圈描边颜色
        relicHaloColor: '#facc15',
        // 金色光晕：外圈描边最大透明度
        relicHaloStrokeAlpha: 0.9,
        // 金色内圈光晕颜色（琥珀色）
        relicHaloColorInner: '#f59e0b',
        // 内圈光晕 shadowBlur 最大值（像素）
        relicHaloInnerBlurMax: 16,
        // 王冠图标：浮动幅度（像素）
        relicIconFloatAmplitude: 5,
        // 王冠图标：浮动周期（毫秒）
        relicIconFloatPeriod: 1800,
        // 王冠图标：图标字体大小（像素）
        relicIconFontSize: 18,
        // 王冠图标：图标距敌人顶部的偏移（像素，负值为向上）
        relicIconOffsetY: -14,
        // 金色晶核：旋转速度（弧度/秒）
        relicCoreRotateSpeed: 0.6,
        // 金色晶核：半径（相对于 min(w,h) 的比例）
        relicCoreRadiusRatio: 0.20,
        // 流光金边：高光点移动速度（0~1 循环/秒）
        relicBorderFlowSpeed: 0.55,
        // 流光金边：高光点宽度（0~1，相对于边框总周长）
        relicBorderFlowWidth: 0.20,

        // --- 混沌精华（chaos_essence）：「混沌侵蚀」风格 ---
        // 借用精英 E1 晶化切面（紫/红混沌版）+ 快速旋转混沌晶核 + 六芒星符文
        // 混沌光晕：外圈 shadowBlur 最大值（像素）
        chaosHaloBlurMax: 24,
        // 混沌光晕：脉冲周期（毫秒，更快=更不稳定）
        chaosHaloPeriod: 900,
        // 混沌光晕：内圈颜色（紫色）
        chaosHaloColorInner: '#a855f7',
        // 混沌光晕：外圈颜色（红色）
        chaosHaloColorOuter: '#ef4444',
        // 混沌光晕：外圈描边最大透明度
        chaosHaloStrokeAlpha: 0.80,
        // 旋转符文粒子：数量（high 档）
        chaosRuneCount: 4,
        // 旋转符文粒子：轨道半径（相对于敌人宽度的倍率）
        chaosRuneOrbitRadius: 0.78,
        // 旋转符文粒子：旋转速度（弧度/毫秒，更快=更混沌）
        chaosRuneRotateSpeed: 0.0025,
        // 旋转符文粒子：字体大小（像素）
        chaosRuneFontSize: 12,
        // 混沌晶核：旋转速度（弧度/秒，快速旋转体现混沌）
        chaosCoreRotateSpeed: 2.2,
        // 混沌晶核：半径（相对于 min(w,h) 的比例）
        chaosCoreRadiusRatio: 0.18,
        // 混沌切面：叠加层最大透明度（E1 同款，紫/红色系）
        chaosCrystalFacetAlpha: 0.14,

        // --- 纯净精华（pure_essence）：「晶化净化」风格 ---
        // 借用精英 E2 虚空晶核（冰晶版）+ E3 过曝叠加 + 六角雪花旋转
        // 纯净光晕：外圈 shadowBlur 最大值（像素）
        pureHaloBlurMax: 22,
        // 纯净光晕：脉冲周期（毫秒，缓慢=纯净稳定）
        pureHaloPeriod: 2200,
        // 纯净光晕：内圈颜色（纯白）
        pureHaloColorInner: '#ffffff',
        // 纯净光晕：外圈颜色（冰蓝）
        pureHaloColorOuter: '#bfdbfe',
        // 纯净光晕：外圈描边最大透明度
        pureHaloStrokeAlpha: 0.85,
        // 晶化光效：晶体数量（high 档）
        pureCrystalCount: 5,
        // 晶化光效：晶体轨道半径（相对于敌人宽度的倍率）
        pureCrystalOrbitRadius: 0.72,
        // 晶化光效：旋转速度（弧度/毫秒，负值反向旋转）
        pureCrystalRotateSpeed: -0.0007,
        // 晶化光效：晶体大小（像素）
        pureCrystalSize: 5,
        // 冰晶核心：旋转速度（弧度/秒，缓慢旋转体现纯净）
        pureCoreRotateSpeed: 0.4,
        // 冰晶核心：半径（相对于 min(w,h) 的比例）
        pureCoreRadiusRatio: 0.22,
        // 冰晶切面：叠加层最大透明度（E1 同款，白/蓝冰晶色系）
        pureCrystalFacetAlpha: 0.10,
        // 纯净过曝叠加：lighter 模式白色过曝最大透明度（E3 同款）
        pureCoreOverglowAlpha: 0.30
    },

    // ==================== 自适应性能配置 (Adaptive Performance) ====================
    // 根据设备实时帧率动态调整特效等级，保障手机端流畅运行。
    // 等级共 3 档：HIGH（高画质）/ MEDIUM（均衡）/ LOW（省电/低端机）
    performance: {
        // Essential entity-rim healing marks persist in every quality tier; decorative links share the existing VFX cap.
        healingFeedbackFrames: 22,
        healingLinkLimit: 2,
        // --- FPS 采样参数 ---
        // 滑动平均窗口大小（帧数），用于平滑瞬时帧率波动
        fpsSampleWindow: 60,
        // 降级触发阈值：平均 FPS 低于此值持续 downgradeHoldSec 秒后降一档
        fpsThresholdDown: 45,
        // 升级触发阈值：平均 FPS 高于此值持续 upgradeHoldSec 秒后升一档
        fpsThresholdUp: 55,
        // 降级保护时间（秒）：连续低帧多久才真正降级，防止瞬时卡顿误触发
        downgradeHoldSec: 3,
        // 升级保护时间（秒）：连续高帧多久才真正升级，防止频繁抖动
        upgradeHoldSec: 10,

        // [省电] 静态阶段（非战斗/试炼/研磨的菜单阶段及暂停态）渲染节流间隔（毫秒）。
        // 这些阶段画面基本静止，无需满帧重绘；约 66ms ≈ 15fps，大幅降低移动端 GPU 占用与发热。
        // 活跃阶段（combat/training/gathering）不受此限制，始终满帧 rAF。
        idleFrameInterval: 66,

        // --- 各等级粒子预算 ---
        // HIGH：全效果，适合高端手机 / 桌面
        high: {
            maxParticles:    800,  // 全局粒子总上限
            windLimit:       120,  // wind_slash / line 风属性粒子上限
            emberLimit:       80,  // ember 火焰粒子上限（无风时）
            emberLimitWind:   30,  // ember 火焰粒子上限（风属性激活时）
            mistLimit:        80,  // mist 冰雾粒子上限（无风时）
            mistLimitWind:    30,  // mist 冰雾粒子上限（风属性激活时）
            shardLimit:       60,  // shard 冰渣粒子上限（无风时）
            shardLimitWind:   20,  // shard 冰渣粒子上限（风属性激活时）
            sparkLimit:      100,  // spark 通用火星粒子上限（含机械类受击电弧、能量泄漏等）
            smokeLimit:       60,  // smoke 烟雾粒子上限（含狂暴受击烟雾等）
            venomLimit:       60,  // venom 毒液粒子上限（中毒敌人漂浮毒液滴）
            // 特效对象上限（Shockwave / FireWave / HealWave / LightningBolt）
            shockwaveLimit:   20,
            waveLimit:        10,
            lightningLimit:   15,
            deathExplosionLimit: 14,  // 死亡爆炸特效上限（精英/普通；Boss 不受限）
            iceWaveLimit:        10,  // 冰冻死亡冰波环上限
            // Peg 软阴影与底部光晕开关（true = 开启）
            pegSoftShadow:    true,
            pegGlowHalo:      true,
            // 敌人材质光泽渐变开关
            enemyGloss:       true,
            // 弹珠环境光晕（LAYER 0 大面积 ambient 径向填充）开关
            ballAmbientGlow:  true,
            // Arc Boss VFX 特效密度控制（high: 完整效果）
            arcBossVfxTriCount:  6,   // Ouroboros 狂暴共鸣三角形数量（0=关闭）
            arcBossVfxLineCount: 6,   // Devourer 旋转引力线数量
            arcBossVfxWhiteGrad: true, // Devourer 深渊核心 lighter 白化叠加开关
            arcBossVfxSuckProb:  0.7, // Devourer 吸入粒子每帧生成概率
            // 奖励标记敌人光晕门控（high: 完整效果）
            rewardHaloEnabled: true,   // 光晕效果开关（false 时完全跳过）
            rewardRuneCount: 4,        // 混沌精华旋转符文数量
            rewardCrystalCount: 5,     // 纯净精华晶体数量
            enemyTelegraphGlow: true,   // 敌人意图预告：完整光晕 + 进度环
            // 回合开始横幅充能特效（high: 完整光晕扩散动画）
            roundStartBannerGlow: true,
            relicCinematicDelayMs: 900,
            relicCinematicSparkCount: 18,
            relicCinematicBoltCount: 8,
            greedyWheelEffectLimit: 8,
            doomsdayClockLimit: 5,
            // [开炮 VFX 增强] 枪口火光 V2 / 冲击波 / 屏幕反馈
            muzzleFlashV2: true,           // 枪口火光 V2 总开关
            muzzleFlashV2Sparks: 13,       // 火星粒子数
            firingBurst: true,             // 开炮冲击波总开关
            firingBurstDebris: 10,         // 碎片数
            firingScreenShake: true,       // 开炮屏幕震动
            firingScreenFlash: true,       // 开炮边缘闪光
            // [Trail V2] 拖尾 GPU 批渲染
            trailV2: true,                 // 拖尾 V2 总开关
            trailV2MaxSegments: 22,        // 最大拖尾渲染段数
            pixelTrailSteps: 36,           // 像素尾迹从当前位置向后最多绘制的栅格步数
            trailV2WidthMult: 1.0,         // 拖尾宽度倍率
            trailV2SpeedDynamic: true,     // 速度动态宽度（高速→宽尾）
            trailV2OpeningSalvo: true,     // 开幕齐射金色拖尾
            // [Bullet Glow V2] 弹道环境光照
            bulletGlow: true,              // 弹道光照总开关
            bulletGlowScale: 1.0,          // 光照范围倍率（128px 基准）
            bulletGlowHitFlash: true,      // 命中闪光脉冲
            // shadowBlur 全局开关（移动端 GPU 上 shadowBlur 是单帧最贵的 Canvas2D 操作）
            shadowBlurEnabled: true,
        },
        // MEDIUM：均衡模式，适合中端手机
        medium: {
            maxParticles:    400,
            windLimit:        60,
            emberLimit:       40,
            emberLimitWind:   15,
            mistLimit:        30,
            mistLimitWind:    12,
            shardLimit:       30,
            shardLimitWind:   10,
            sparkLimit:       50,  // spark 通用火星粒子上限（均衡模式）
            smokeLimit:       25,  // smoke 烟雾粒子上限（均衡模式）
            venomLimit:       30,  // venom 毒液粒子上限（均衡模式）
            shockwaveLimit:   12,
            waveLimit:         6,
            lightningLimit:    8,
            deathExplosionLimit: 8,
            iceWaveLimit:        6,
            pegSoftShadow:    true,
            pegGlowHalo:      false,  // 关闭 Peg 底部光晕（每帧径向渐变）
            enemyGloss:       true,
            ballAmbientGlow:  true,   // 弹珠环境光晕（均衡模式保留）
            // Arc Boss VFX 特效密度控制（medium: 减半）
            arcBossVfxTriCount:  3,   // 三角形减半，降低 shadowBlur 调用次数
            arcBossVfxLineCount: 6,   // 引力线保持，但 shadowBlur 已随脉冲降低
            arcBossVfxWhiteGrad: true, // 保留白化叠加
            arcBossVfxSuckProb:  0.5, // 吸入粒子概率降至 50%
            // 奖励标记敌人光晕门控（medium: 减少旋转装饰）
            rewardHaloEnabled: true,   // 保留光晕效果（主要开销为 shadowBlur）
            rewardRuneCount: 2,        // 混沌精华旋转符文减半
            rewardCrystalCount: 3,     // 纯净精华晶体减少
            enemyTelegraphGlow: true,   // 敌人意图预告：保留光晕，减少装饰复杂度
            // 回合开始横幅充能特效（medium: 保留光晕）
            roundStartBannerGlow: true,
            relicCinematicDelayMs: 650,
            relicCinematicSparkCount: 10,
            relicCinematicBoltCount: 4,
            greedyWheelEffectLimit: 5,
            doomsdayClockLimit: 3,
            // [开炮 VFX 增强] medium 降级
            muzzleFlashV2: true,
            muzzleFlashV2Sparks: 6,
            firingBurst: true,
            firingBurstDebris: 5,
            firingScreenShake: true,
            firingScreenFlash: true,
            // [Trail V2] 拖尾 GPU 批渲染（medium: 段数削减、宽度收窄）
            trailV2: true,
            trailV2MaxSegments: 14,
            pixelTrailSteps: 26,
            trailV2WidthMult: 0.8,
            trailV2SpeedDynamic: true,
            trailV2OpeningSalvo: false,
            // [Bullet Glow V2] 弹道环境光照（medium: 范围缩小、命中闪光关闭）
            bulletGlow: true,
            bulletGlowScale: 0.75,
            bulletGlowHitFlash: false,
            shadowBlurEnabled: true,
        },
        // LOW：省电模式，适合低端手机 / 发热严重时
        low: {
            maxParticles:    150,
            windLimit:        30,
            emberLimit:       15,
            emberLimitWind:    6,
            mistLimit:        10,
            mistLimitWind:     4,
            shardLimit:       12,
            shardLimitWind:    4,
            sparkLimit:       20,  // spark 通用火星粒子上限（省电模式）
            smokeLimit:        8,  // smoke 烟雾粒子上限（省电模式）
            venomLimit:        6,  // venom 毒液粒子上限（省电模式：保留少量毒液滴提示）
            shockwaveLimit:    6,
            waveLimit:         3,
            lightningLimit:    4,
            deathExplosionLimit: 4,
            iceWaveLimit:        3,
            pegSoftShadow:    false,  // 关闭 Peg 软阴影
            pegGlowHalo:      false,
            enemyGloss:       false,  // 关闭敌人材质光泽（省去 OffscreenCanvas 渐变叠加）
            ballAmbientGlow:  false,  // 关闭弹珠环境光晕（省去每球每帧 r*30 大面积径向填充）
            // Arc Boss VFX 特效密度控制（low: 大幅削减）
            arcBossVfxTriCount:  0,   // 关闭三角形符文（6 次 shadowBlur/帧 → 0）
            arcBossVfxLineCount: 3,   // 引力线减半（6 次 createLinearGradient → 3）
            arcBossVfxWhiteGrad: false, // 关闭 lighter 白化叠加（createRadialGradient）
            arcBossVfxSuckProb:  0.3, // 吸入粒子概率降至 30%
            // 奖励标记敌人光晕门控（low: 关闭完整光晕，但保留平面兜底描边）
            // 注意：rewardHaloEnabled=false 时，enemy.js Layer 6.8 会走 else 平面兜底分支，
            // 仍以纯色双层描边标出携带遗物/精华的敌人（无 shadowBlur/渐变/旋转），
            // 保证省电模式下「该敌人有掉落」这一核心玩法可读性不丢失。
            rewardHaloEnabled: false,  // 关闭完整光晕（省去 shadowBlur + createRadialGradient），降级为平面描边
            rewardRuneCount: 0,        // 关闭旋转符文
            rewardCrystalCount: 0,     // 关闭晶体装饰
            enemyTelegraphGlow: false,  // 敌人意图预告：保留平面图标/标签，关闭光晕
            // 回合开始横幅充能特效（low: 降级为简单淡入，无光晕）
            roundStartBannerGlow: false,
            relicCinematicDelayMs: 300,
            relicCinematicSparkCount: 4,
            relicCinematicBoltCount: 1,
            greedyWheelEffectLimit: 3,
            doomsdayClockLimit: 2,
            // [开炮 VFX 增强] low 档：关闭大部分视觉增强
            muzzleFlashV2: false,
            muzzleFlashV2Sparks: 0,
            firingBurst: false,
            firingBurstDebris: 0,
            firingScreenShake: true,
            firingScreenFlash: false,
            // [Trail V2] 拖尾 GPU 批渲染（low: 关闭 V2，回退 Canvas 2D 极简拖尾）
            trailV2: false,
            trailV2MaxSegments: 6,
            pixelTrailSteps: 18,
            trailV2WidthMult: 0.5,
            trailV2SpeedDynamic: false,
            trailV2OpeningSalvo: false,
            // [Bullet Glow V2] 弹道环境光照（low: 关闭）
            bulletGlow: false,
            bulletGlowScale: 0.5,
            bulletGlowHitFlash: false,
            // shadowBlur 在 low 等级一律关闭，是降温的关键开关
            shadowBlurEnabled: false,
        }
    }
};


// ==================== 钉盘结构遗物互斥集合 ====================
// 所有影响钉盘结构（行数、布局形态）的遗物 ID，单局内只能选择其中一个
// [v2 模块化] 行数/布局遗物保留作为 boardLayout 兼容入口（映射为预设模块组合），
// [v2 模块化] 钉盘结构遗物已全部迁移为 pinboard_modules.js 中的模块；保留空集合以维持导出兼容。
const BOARD_STRUCTURE_RELICS = new Set();

// ==================== 遗物数据库 ====================

function getRelicGiftFragments() {
    return Math.max(1, Math.round((CONFIG.gameplay.runResourcePackFragments || 48) * 0.5));
}

import { MARBLE_AFFINITY_PASSIVES } from './relic_passives.js';

function describeMarbleAffinity(type, id) {
    const opening = `${MARBLE_AFFINITY_PASSIVES[id].shortDesc}立即获得 ${getRelicGiftFragments()} 局内碎片。`;
    const name = CONFIG.ui.attributeDisplay[type].name;
    if (CONFIG.gameplay.bottomRewardOnlyTypes.includes(type)) {
        return opening + `提高${name}在研磨台底部奖励区出现的概率。`;
    }
    const assimilation = CONFIG.gameplay.assimilationChance[type] > 0
        ? `本局${name}弹珠同化钉子的概率变为 ${CONFIG.gameplay.assimilationDoubleMultiplier} 倍。`
        : '';
    return `${opening}提高${name}弹珠出现的概率。${assimilation}`;
}

const RELIC_ECHO_RULE = Object.freeze({
    threshold: 4,
    bonusRatio: 0.25,
    minBonus: 2,
    bonus: 2, // Legacy card previews read this as the guaranteed minimum.
    attributes: Object.freeze(['cryo', 'pyro', 'lightning', 'laser', 'overcharge', 'wind', 'damage']),
});

const RELIC_DB = [
    { 
    id: 'gigantism_relic', 
    name: '倍化之术', 
    icon: '🔮', 
    desc: '永久增大弹珠。单次研磨命中至少 10 次，成品基础伤害 +20%。',
    rarity: 'rare', 
    effect: 'permanent_size_up',
    maxStacks: 1,
    recommended: true,
    tags: ['伤害提升', '新手友好'],
    recommendTip: '弹珠变大后更容易命中钉子，大幅提升每回合伤害输出！'
},
    // [v2 模块化] 旧 dimension_shard / dimension_crystal 行数遗物已移除，迁移为
    // pinboard_modules.js 中的 dim_shard_module / dim_crystal_module（高密度钉板模块），
    // 通过商店购买后挂载到模块槽位。
    { id: 'stars_shines', name: '群星闪烁', icon: '✨', desc: describeMarbleAffinity('resonance', 'stars_shines'), rarity: 'rare', effect: 'unlock_marble', marbleType: 'resonance', boost: 8, maxStacks: 1 },
    { id: 'optical_lens', name: '聚焦透镜', icon: '🔭', desc: describeMarbleAffinity('laser', 'optical_lens'), rarity: 'legendary', effect: 'unlock_marble', marbleType: 'laser', boost: 10, maxStacks: 1 },
    //  1. 粉色钉子遗物
    { id: 'pink_slime', name: '粉红凝胶', icon: '💗', desc: '每次研磨随机染粉 3 次。每次命中粉钉使成品伤害 +1，每多一层再加 0.5，合计向上取整。', rarity: 'common', effect: 'pink_peg_up', maxStacks: 5},

    //  2. 战斗底部反弹墙（诅咒：每次墙体接触最多消耗 1 层反弹/穿透，但不吞子弹）
    { id: 'energy_shield', name: '力场护盾', icon: '🛡️', desc: '战斗阶段：底部边界可反弹子弹。但子弹每次触碰墙体（左/右/顶/底）最多消耗一层反弹或穿透；若已无耐久，仍按普通墙体反弹，不会被墙吞没。', rarity: 'cursed', effect: 'combat_wall' ,maxStacks: 1},

    {
        id: 'pinboard_second_row',
        name: '第二行钉盘',
        icon: '▦',
        desc: '解锁钉盘第二行 5 个模块槽位。新槽位会先放入密集交错模块，之后可以在钉盘编辑器中卸下并保持为空。',
        rarity: 'rare',
        effect: 'module_row_unlock',
        targetSlots: 10,
        maxStacks: 1,
        recommended: true,
        tags: ['钉盘扩容', '模块编辑'],
        recommendTip: '把可编辑钉盘扩展到第二行，提供更多模块组合空间。'
    },

    // [v2 模块化] 特殊槽解锁 (unlock_recall / unlock_multicast / unlock_split) 和
    // 槽数 +1 (slot_expander) 已从遗物池移除，迁移到局内商店出售
    // （详见 src/ui/run_shop.js 中 slot_unlock / slot_count 商品）。
    //  独立元素遗物
    { id: 'cryo_stone', name: '永恒冻土', icon: '❄️', desc: describeMarbleAffinity('cryo', 'cryo_stone'), rarity: 'rare', effect: 'unlock_marble', marbleType: 'cryo', boost: 15, maxStacks: 1 },
    { id: 'pyro_stone', name: '不灭火种', icon: '🔥', desc: describeMarbleAffinity('pyro', 'pyro_stone'), rarity: 'rare', effect: 'unlock_marble', marbleType: 'pyro', boost: 15, maxStacks: 1 },
    { id: 'lightning_stone', name: '雷霆之怒', icon: '⚡', desc: describeMarbleAffinity('lightning', 'lightning_stone'), rarity: 'rare', effect: 'unlock_marble', marbleType: 'lightning', boost: 15, maxStacks: 1 },

    //  物理套装遗物
    { id: 'tactical_kit_pierce', name: '穿透补给', icon: '↗', desc: describeMarbleAffinity('pierce', 'tactical_kit_pierce'), rarity: 'legendary', effect: 'unlock_marble', marbleType: 'pierce', boost: 5, maxStacks: 1 },
    { id: 'tactical_kit_scatter', name: '散射补给', icon: '🔱', desc: describeMarbleAffinity('scatter', 'tactical_kit_scatter'), rarity: 'legendary', effect: 'unlock_marble', marbleType: 'scatter', boost: 5, maxStacks: 1 },
    { id: 'tactical_kit_damage', name: '增幅补给', icon: '⚔️', desc: describeMarbleAffinity('damage', 'tactical_kit_damage'), rarity: 'common', effect: 'unlock_marble', marbleType: 'damage', boost: 5, maxStacks: 1, recommended: true, tags: ['伤害核心', '新手友好'], recommendTip: '18 局内碎片可在弹珠商店抽三颗，再上钉盘研磨。' },

    { id: 'explosive_ammo', name: '高爆火药', icon: '🧨', desc: describeMarbleAffinity('explosive', 'explosive_ammo'), rarity: 'rare', effect: 'unlock_marble', marbleType: 'explosive', boost: 10, maxStacks: 1 },
    { id: 'prism_shard', name: '七彩棱镜', icon: '🌈', desc: describeMarbleAffinity('rainbow', 'prism_shard'), rarity: 'legendary', effect: 'unlock_marble', marbleType: 'rainbow', boost: 5, maxStacks: 1 },
    { id: 'russian_doll', name: '俄罗斯套娃', icon: '🪆', desc: describeMarbleAffinity('matryoshka', 'russian_doll'), rarity: 'legendary', effect: 'unlock_marble', marbleType: 'matryoshka', boost: 5, maxStacks: 1 },

    // [v2 模块化] 旧的钉盘布局遗物（triangle_formation / diamond_formation /
    // sparse_interval / mirror_sync / wide_narrow）已从遗物池移除，迁移为
    // pinboard_modules.js 中的 triangle_module / diamond_module / sparse_module /
    // mirror_module / wide_narrow_module，通过商店购买后挂载到模块槽位。
    // ==================== 属性弹珠解锁遗物 ====================
    // 倾向遗物的卡面与领取效果使用同一份奖励区、碎片和同化配置。
    { id: 'surge_bounce', name: '弹性潮涌', icon: '🔵', desc: describeMarbleAffinity('bounce', 'surge_bounce'), rarity: 'rare', effect: 'unlock_marble', marbleType: 'bounce', boost: 10, maxStacks: 1 },
    { id: 'surge_echo',   name: '回响潮涌', icon: '🔊', desc: describeMarbleAffinity('echo', 'surge_echo'), rarity: 'rare', effect: 'unlock_marble', marbleType: 'echo',   boost: 10, maxStacks: 1 },
    { id: 'surge_venom',  name: '剧毒潮涌', icon: '☠️', desc: describeMarbleAffinity('venom', 'surge_venom'), rarity: 'rare', effect: 'unlock_marble', marbleType: 'venom',  boost: 10, maxStacks: 1 },

    // ==================== 新手前期过渡遗物 ====================
    {
        id: 'alchemist_powder_tube',
        name: '炼金火药管',
        icon: '⚗️',
        desc: '每层使所有子弹基础伤害 +3、最终伤害 +10%，最多 3 层。',
        rarity: 'common',
        effect: 'flat_damage_up',
        flatDamageValue: 3,
        maxStacks: 3,
        recommended: true,
        tags: ['伤害提升', '新手友好'],
        recommendTip: '立即提升所有弹珠的基础伤害，前期最稳定的输出加成！'
    },
    {
        id: 'guardian_barrier',
        name: '守护者结界',
        icon: '🔰',
        desc: '获得 5 层防线屏障，每 3 轮恢复 1 层，恢复上限 5 层。持有两件时每 2 轮恢复 1 层，恢复上限 8 层。',
        rarity: 'common',
        effect: 'early_temp_shield',
        shieldValue: 5,
        maxStacks: 2,
        recommended: true,
        tags: ['防线屏障', '新手友好'],
        recommendTip: '把漏怪变成可见的防线压力，给你更多时间处理贴线敌人。'
    },
    {
        id: 'fate_reroll_token',
        name: '命运重铸币·商店刷新',
        icon: '🪙',
        desc: '每轮进入局内商店可免费刷新 1 次（并保留旧选珠刷新）',
        rarity: 'rare',
        effect: 'selection_reroll',
        maxStacks: 1,
        recommended: true,
        tags: ['选择优化', '弹珠刷新'],
        recommendTip: '每轮可免费刷新一次局内商店，也可刷新选珠候选。'
    },
    {
        id: 'relic_reroll_seal',
        name: '鉴宝重掷印',
        icon: '🎟️',
        desc: '每次遗物选择可刷新一次遗物候选。刷新不会额外推进遗物选择计数。',
        rarity: 'rare',
        effect: 'relic_reroll',
        maxStacks: 1,
        tags: ['选择优化', '遗物刷新'],
        recommendTip: '遗物三选一不合心意时多看一轮，适合寻找关键构筑件。'
    },

    // ==================== [技能来源扩展] 解锁主动技能的遗物 ====================
    // effect: 'unlock_skill' + skillId 指向 SKILL_DB 中 source:'relic' 的技能。
    // 拾取后由 combat_recomputeActiveSkills() 读取 ownedRelics 并解锁对应技能。
    {
        id: 'relic_gravity_core',
        name: '引力核心',
        icon: '🕳️',
        desc: '解锁主动技能【引力坍缩】：消耗 SP 将所有敌人拉离防线并造成伤害。',
        rarity: 'epic',
        effect: 'unlock_skill',
        skillId: 'skill_gravity_well',
        maxStacks: 1,
        tags: ['主动技能', '控场'],
        recommendTip: '获得一个可用 SP 释放的范围控场技能，缓解贴线压力。'
    },
    {
        id: 'relic_chrono_shard',
        name: '时滞结晶',
        icon: '⏳',
        desc: '解锁主动技能【时滞冻结】：消耗 SP 冻结全场并返还 1 点 SP。',
        rarity: 'legendary',
        effect: 'unlock_skill',
        skillId: 'skill_chrono_freeze',
        maxStacks: 1,
        tags: ['主动技能', '控场'],
        recommendTip: '高价值控场技能，冻结全场且几乎零净消耗。'
    },
    {
        id: 'relic_phoenix_feather',
        name: '不死鸟之羽',
        icon: '🔥',
        desc: '解锁主动技能【不死鸟祝福】：消耗 SP 获得防线屏障并灼烧全场。',
        rarity: 'epic',
        effect: 'unlock_skill',
        skillId: 'skill_phoenix_blessing',
        maxStacks: 1,
        tags: ['主动技能', '防线'],
        recommendTip: '兼顾防守与清场的主动技能，适合稳住防线。'
    },
    {
        id: 'relic_sage_apothecary',
        name: '贤者药匣',
        icon: '🧪',
        desc: '施放药剂后，本轮子弹伤害 +35%，下一发主属性 +2。药剂初始装药与上限 +1，炼成失败或中断返还 75% 局内碎片。',
        rarity: 'legendary',
        effect: 'enhance_potion_alchemy',
        potionBonusCharges: 1,
        failRefundRatio: 0.75,
        maxStacks: 1,
        tags: ['炼金强化', '药剂炼成'],
        recommendTip: '药剂/合技炼成现已默认常驻开放；贤者药匣提供 +1 初始装药与 75% 失败碎片返还，大幅提升试错与容错。'
    },

    // 走私者系列：立即给予符文（按稀有度分为4个版本）
    {
        id: 'smuggler_pouch_common',
        name: '走私者的行囊',
        icon: '🎒',
        desc: '立即获得 2 个随机普通符文，每 4 轮再获得 1 个普通符文。',
        rarity: 'common',
        effect: 'grant_runes',
        grantRarity: 'common',
        grantCount: 2,
        maxStacks: 3,
        recommended: true,
        tags: ['符文加速', '新手友好'],
        recommendTip: '立即获得符文，快速激活符文词条，大幅提升战斗力！'
    },
    {
        id: 'smuggler_chest_rare',
        name: '走私者的宝箱',
        icon: '📦',
        desc: '立即获得 2 个随机稀有符文，每击杀一个精英或首领再获得 1 个稀有符文。',
        rarity: 'rare',
        effect: 'grant_runes',
        grantRarity: 'rare',
        grantCount: 2,
        maxStacks: 2
    },
    {
        id: 'smuggler_vault_epic',
        name: '走私者的密库',
        icon: '🗝️',
        desc: '立即获得 2 个随机史诗符文，每个激活的符文词条使子弹最终伤害 +10%。',
        rarity: 'epic',
        effect: 'grant_runes',
        grantRarity: 'epic',
        grantCount: 2,
        maxStacks: 1
    },
    {
        id: 'smuggler_sanctum_legendary',
        name: '走私者的圣所',
        icon: '🏛️',
        desc: '立即获得 2 个随机传说符文，每个激活的符文词条使子弹最终伤害 +15%。',
        rarity: 'legendary',
        effect: 'grant_runes',
        grantRarity: 'legendary',
        grantCount: 2,
        maxStacks: 1
    },

    {
        id: 'desperation_blade',
        name: '绝境之刃',
        icon: '🩸',
        desc: '最近敌人距防线 0、1、2、3、4 格时，子弹伤害分别 +65%、+45%、+30%、+18%、+10%。',
        rarity: 'cursed',
        effect: 'desperation_damage',
        maxStacks: 1
    },

    // ==================== 即时战斗强化遗物（v2 即时感重塑）====================
    // 设计目标：摆脱"立刻触发混沌精华"的钉板依赖，将"拿到=立刻强"的体感转移到战斗/弹药/掉落维度。

    // 猎人本能：血量最低的敌人始终被标记为"狩猎目标"，命中时伤害 +25%
    {
        id: 'hunter_instinct',
        name: '猎人本能',
        icon: '🎯',
        desc: '战斗阶段：场上血量最低的敌人始终被标记为「狩猎目标」，子弹命中该目标时伤害 +25%。',
        rarity: 'rare',
        effect: 'hunter_instinct',
        maxStacks: 1,
        recommended: true,
        tags: ['伤害提升', '集火'],
        recommendTip: '聚焦残血敌人，单点击杀效率大幅提升！'
    },
    {
        id: 'rune_resonance_core',
        name: '技能共鸣核',
        icon: '💠',
        desc: '击杀额外获得 15% 技能充能。施放主动技能后，本轮子弹伤害 +20%。',
        rarity: 'rare',
        effect: 'rune_resonance_core',
        maxStacks: 1,
        recommended: true,
        tags: ['技能充能', '击杀奖励'],
        recommendTip: '击杀越多，技能充能越快，SP 周转速度暴增！'
    },
    {
        id: 'rune_siphon',
        name: '技能虹吸管',
        icon: '〽️',
        desc: '技能点上限 +1。命中额外获得 4% 技能充能，击杀时改为 10%。',
        rarity: 'rare',
        effect: 'rune_siphon',
        maxStacks: 1,
        recommended: true,
        tags: ['技能充能', '持续命中'],
        recommendTip: '不只奖励击杀，连刮痧命中也能稳定推进技能充能。'
    },
    {
        id: 'opening_salvo',
        name: '开幕齐射管',
        icon: '📯',
        desc: '每回合首发伤害 +25%，普通弹另加 2 连射；风属性与飞剑不追加连射。可先换弹，把强弹排在首发。',
        rarity: 'epic',
        effect: 'opening_salvo',
        maxStacks: 1,
        tags: ['首发爆发', '连射'],
        recommendTip: '把最强弹珠排在第一位，开场就能打出一波漂亮爆发。'
    },
    {
        id: 'thunder_coil',
        name: '雷暴线圈',
        icon: '⚡',
        desc: '所有连射转为闪电，每层增加 1 层闪电、1 次必定连锁和 25% 连锁伤害。',
        rarity: 'epic',
        effect: 'thunder_coil',
        maxStacks: 1,
        tags: ['连射转化', '闪电构筑'],
        recommendTip: '连射越多，闪电层数、保底连锁次数和连锁伤害越高。'
    },
    {
        id: 'ember_fuse',
        name: '余烬保险丝',
        icon: '🧨',
        desc: '过热爆炸阈值降低 35（最低 60），爆炸伤害 +20%。',
        rarity: 'rare',
        effect: 'ember_fuse',
        maxStacks: 1,
        tags: ['火焰清场', '过热爆炸'],
        recommendTip: '把火焰的升温优势转成清场爆炸。'
    },
    {
        id: 'mirror_magazine',
        name: '镜像弹夹',
        icon: '🪞',
        desc: '每轮追加一发最强弹药的镜像，继承 65% 伤害。两层时继承 85% 伤害并增加 1 次弹射，不消耗库存。',
        rarity: 'rare',
        effect: 'mirror_magazine',
        maxStacks: 2
    },
    {
        id: 'doomsday_timer',
        name: '末日计时器',
        icon: '⏱️',
        desc: '每轮随机打击一个敌人，伤害取轮数 ×12 与最大生命 20% 的较高值（首领 8%）。击杀可追击一次，每触发 5 轮追击上限 +1。',
        rarity: 'rare',
        effect: 'doomsday_timer',
        maxStacks: 1,
        recommended: true,
        tags: ['持续伤害', '回合奖励'],
        recommendTip: '每回合自动削血，触发越久，击杀后的末日回响越多！'
    },
    {
        id: 'echo_reverberation',
        name: '余韵回响',
        icon: '🔔',
        desc: '研磨时最高属性达到 4，额外获得该属性的 25%（四舍五入，至少 +2）。',
        rarity: 'rare',
        effect: 'echo_reverberation',
        maxStacks: 1
    },
    {
        id: 'element_injector',
        name: '元素注入器',
        icon: '💉',
        desc: '每轮首发吸收其余每发弹药最高属性的 35%（向上取整），不消耗其余弹药。',
        rarity: 'epic',
        effect: 'element_injector',
        maxStacks: 1
    },
    {
        id: 'attribute_protocol',
        name: '属性协议',
        icon: '🧬',
        desc: '含当前弹的剩余弹匣共有至少 3 种属性时，当前弹每种属性使伤害 +8%。',
        rarity: 'rare',
        effect: 'attribute_protocol',
        maxStacks: 1,
        recommended: true,
        tags: ['多元素', '伤害提升'],
        recommendTip: '属性越杂越强，鼓励混搭流派！'
    },
    // 殒命爆裂：击杀敌人时，对附近敌人造成被杀敌人最大血量 10%（最小 2）的固定伤害
    {
        id: 'mortal_burst',
        name: '殒命爆裂',
        icon: '🎆',
        desc: '战斗阶段：每当敌人被击杀，在死亡位置爆炸，对附近敌人造成该敌人最大血量 10%（最小 2）的固定真实伤害。',
        rarity: 'rare',
        effect: 'mortal_burst',
        maxStacks: 1,
        recommended: true,
        tags: ['连锁清场', '群伤'],
        recommendTip: '击杀越凶，连锁爆炸越强！高血量精英死亡时清场尤为爽快。'
    },
    // 回廊电弧：撞击左右墙壁获得闪电属性；每回合开始对靠墙敌人发动闪电链
    {
        id: 'corridor_arc',
        name: '回廊电弧',
        icon: '⚡',
        desc: '子弹撞击左右墙壁获得 1 层闪电。每轮开始，距侧墙 72 像素内的敌人必受电击并触发闪电连锁。',
        rarity: 'epic',
        effect: 'corridor_arc',
        maxStacks: 1
    },
    // 混沌契约（诅咒）：无法研磨弹珠（精华只能跳过），但所有子弹伤害 ×2，立即获得 3 个稀有符文
    {
        id: 'chaos_pact',
        name: '混沌契约',
        icon: '🩸',
        desc: '立刻获得 3 枚随机稀有符文，本局子弹伤害 ×2；代价是不能研磨或借磨，之后买包直接编译成弹。',
        rarity: 'cursed',
        effect: 'chaos_pact',
        maxStacks: 1
    },
    {
        id: 'greedy_wheel',
        name: '贪婪轮盘',
        icon: '🎲',
        desc: '连射清零，每层转为 50% 基础伤害。发射后最多连续补射 4 次，概率依次为 70%、55%、40%、25%。',
        rarity: 'cursed',
        effect: 'greedy_wheel',
        maxStacks: 1
    },
];

// ==================== 技能数据库 ====================

export const BETA_GOLEM_COMBAT = Object.freeze({
    id: 'summon_beta_golem',
    repairSkillId: 'repair_beta_golem',
    bossId: 'boss_hijacked_golem',
    runewordId: 'runeword_lightning_shield',
    spCost: 2,
    rows: Object.freeze([6, 7]),
    minBodyHp: 8,
    roundHpShare: 0.35,
    shieldHpShare: 0.5,
});

const SKILL_DB = [
    {
        id: BETA_GOLEM_COMBAT.repairSkillId,
        methodId: BETA_GOLEM_COMBAT.repairSkillId,
        source: 'campaign',
        slotRole: 'trump',
        tags: ['defense'],
        name: '协防改造',
        icon: '🛠️',
        cost: 0,
        color: '#b5a85a',
        desc: '用长老提供的部件改造友军魔石人，使其能抵抗串频并加入守城。',
        params: {},
    },
    {
        id: BETA_GOLEM_COMBAT.id,
        methodId: BETA_GOLEM_COMBAT.id,
        source: 'campaign',
        slotRole: 'trump',
        tags: ['defense'],
        name: '协防晶石巨人',
        icon: '🛡️',
        cost: BETA_GOLEM_COMBAT.spCost,
        color: '#7dd3fc',
        desc: '在防线前方空格召唤 1 座晶石巨人，挡住敌人，并从背面折返己方弹珠。雷电护盾符文连携每回合可代付一次。',
        params: {},
    },
    {
        id: 'skill_frost_prison',
        methodId: 'skill_frost_prison',
        tags: ['cryo', 'freeze', 'defense'],
        source: 'runeword',
        unlockRuneword: 'runeword_absolute_zero', // 解锁词条：绝对零度
        name: '冰牢封印',
        icon: '🧊',
        cost: 2,
        color: '#67e8f9',
        desc: '冻结所有敌人 3 秒，冻结期间受到的伤害提升 30%。',
        params: {
            freezeDuration: 3,
            damageAmpBonus: 0.30,
            particleColor: '#67e8f9',
            flashColor: 'rgba(103, 232, 249, 0.15)'
        }
    },
    {
        id: 'skill_thunder_call',
        methodId: 'skill_thunder_call',
        tags: ['lightning', 'strike', 'aoe'],
        source: 'runeword',
        unlockRuneword: 'runeword_thunderstorm', // 解锁词条：雷暴之语
        name: '雷神降临',
        icon: '🌩️',
        cost: 3,
        color: '#a78bfa',
        desc: '对所有敌人各落一道天雷，伤害基于回合数 × 8，并施加感电。',
        params: {
            baseDmg: 8,
            roundMult: 8,
            boltColor: '#a78bfa',
            flashColor: 'rgba(167, 139, 250, 0.2)',
            chainLevel: 10
        }
    },
    {
        id: 'skill_kinetic_burst',
        methodId: 'skill_kinetic_burst',
        tags: ['ammo', 'bounce'],
        source: 'runeword',
        unlockRuneword: 'runeword_kinetic_surge', // 解锁词条：动能激增
        name: '动能爆发',
        icon: '🔄',
        cost: 2,
        color: '#34d399',
        desc: '下一发弹珠弹跳次数上限 +15，且每次弹跳伤害额外 +3。',
        params: {
            bounceBonus: 15,
            flatDamagePerBounce: 3,
            particleColor: '#34d399',
            floatText: 'KINETIC!'
        }
    },
    {
        id: 'skill_meltdown_nova',
        methodId: 'skill_meltdown_nova',
        tags: ['pyro', 'aoe'],
        source: 'runeword',
        unlockRuneword: 'runeword_meltdown', // 解锁词条：熔毁
        name: '熔毁新星',
        icon: '🌋',
        cost: 2,
        color: '#fb923c',
        desc: '对所有敌人施加过热状态，温度直接拉至爆炸阈值的 80%。',
        params: {
            tempRatio: 0.80,
            particleColor: '#fb923c',
            flashColor: 'rgba(251, 146, 60, 0.15)'
        }
    },
    {
        id: 'skill_blade_rain',
        methodId: 'skill_blade_rain',
        tags: ['summon', 'physical'],
        source: 'runeword',
        unlockRuneword: 'runeword_blade_storm', // 解锁词条：剑刃风暴
        name: '剑刃雨',
        icon: '⚔️',
        cost: 2,
        color: '#e2e8f0',
        desc: '召唤 5 道飞剑同时斩击随机敌人，每道伤害为回合数 × 4。',
        params: {
            swordCount: 5,
            roundMult: 4,
            particleColor: '#e2e8f0'
        }
    },
    {
        id: 'skill_prismatic_shot',
        methodId: 'skill_prismatic_shot',
        tags: ['ammo', 'prism'],
        source: 'runeword',
        unlockRuneword: 'runeword_elemental_fusion', // 解锁词条：元素聚变
        name: '棱光炮',
        icon: '🌈',
        cost: 3,
        color: '#f0abfc',
        desc: '下一发弹珠同时携带火/冰/雷三种属性，强制触发元素聚变判定。',
        params: {
            pyroStacks: 5,
            cryoStacks: 5,
            lightningStacks: 5,
            forceFusion: true,
            floatText: 'PRISMATIC!',
            explosionColor: '#f0abfc'
        }
    },

    // ==================== [v13.0 技能系统重做] 渐进 3 槽弹道/流派联动主动技 ====================
    {
        id: 'skill_overload_chamber',
        methodId: 'skill_overload_chamber',
        tags: ['ammo'],
        source: 'base',
        slotRole: 'tactical',
        name: '过载填装',
        shortName: '过载',
        icon: '⚡',
        cost: 1,
        color: '#fbbf24',
        desc: '强化炮膛内下一发子弹：基础伤害 +1（Lv2 +2 / Lv3 +3）、注入 1 层颜色/元素属性、弹射 +2（Lv3 +3）。',
        params: { damageFlat: 1, damagePerLv: 1, attrBonus: 1, bounceBonus: 2, bounceBonusLv3: 3, particleColor: '#fbbf24' }
    },
    {
        id: 'skill_res_volley',
        methodId: 'skill_res_volley',
        tags: ['ammo', 'physical'],
        source: 'resonance',
        slotRole: 'resonance',
        resonanceElements: ['pierce', 'scatter', 'damage'],
        name: '幻影齐射',
        shortName: '齐射',
        icon: '🏹',
        cost: 2,
        color: '#f87171',
        desc: '流派奥义（穿刺/散射/物理）：立刻沿正上方无消耗补射 1 发 75% 威力的当前炮膛复制弹，并使全敌易伤 +20%。',
        params: { damageScale: 0.75, ampBonus: 0.20, particleColor: '#f87171' }
    },
    {
        id: 'skill_res_pyro',
        methodId: 'skill_res_pyro',
        tags: ['pyro', 'aoe', 'detonate'],
        source: 'resonance',
        slotRole: 'resonance',
        resonanceElements: ['pyro'],
        name: '焦土引爆',
        shortName: '焦土',
        icon: '🔥',
        cost: 2,
        color: '#fb923c',
        desc: '流派奥义（火焰）：引爆全场热量，造成（炮膛伤害×2 + 火焰层数×4）火伤、升温 +45 并剥离 2 层护盾。',
        params: { dmgMult: 2, pyroScale: 4, tempUp: 45, shieldStrip: 2, particleColor: '#fb923c' }
    },
    {
        id: 'skill_res_cryo',
        methodId: 'skill_res_cryo',
        tags: ['cryo', 'freeze', 'defense'],
        source: 'resonance',
        slotRole: 'resonance',
        resonanceElements: ['cryo'],
        name: '绝对零度',
        shortName: '极冻',
        icon: '❄️',
        cost: 2,
        color: '#67e8f9',
        desc: '流派奥义（冰霜）：冻结全场敌人（大幅降温 + 跳过行动压力），冻结期间受到的伤害提升 35%。',
        params: { tempDown: 80, ampBonus: 0.35, particleColor: '#67e8f9' }
    },
    {
        id: 'skill_res_lightning',
        methodId: 'skill_res_lightning',
        tags: ['lightning', 'strike'],
        source: 'resonance',
        slotRole: 'resonance',
        resonanceElements: ['lightning'],
        name: '超导链雷',
        shortName: '链雷',
        icon: '🌩️',
        cost: 2,
        color: '#c4b5fd',
        desc: '流派奥义（闪电）：降下 5 道超导天雷轰击前排与高血敌人，每道伤害 = 炮膛伤害×1.6 + 闪电层数×3 并感电。',
        params: { strikes: 5, dmgMult: 1.6, lightningScale: 3, particleColor: '#c4b5fd' }
    },
    {
        id: 'skill_res_echo',
        methodId: 'skill_res_echo',
        tags: ['ammo', 'bounce'],
        source: 'resonance',
        slotRole: 'resonance',
        resonanceElements: ['bounce', 'laser'],
        name: '回声增幅',
        shortName: '回声',
        icon: '💎',
        cost: 2,
        color: '#34d399',
        desc: '流派奥义（弹射/激光）：下一发炮膛弹药弹射 +10、穿透 +2、基础伤害 ×1.4，把弹道拉满全屏回弹。',
        params: { bounceBonus: 10, pierceBonus: 2, damageMult: 1.4, particleColor: '#34d399' }
    },
    {
        id: 'skill_res_venom',
        methodId: 'skill_res_venom',
        tags: ['venom', 'aoe', 'detonate'],
        source: 'resonance',
        slotRole: 'resonance',
        resonanceElements: ['venom'],
        name: '瘟疫爆裂',
        shortName: '瘟疫',
        icon: '☠️',
        cost: 2,
        color: '#86efac',
        desc: '流派奥义（剧毒）：全场敌人附着剧毒并使现有毒层 ×1.5，立刻引爆 1 次全额毒伤结算。',
        params: { basePoison: 4, poisonMult: 1.5, particleColor: '#86efac' }
    },
    {
        id: 'skill_alchemy_aegis',
        methodId: 'skill_alchemy_aegis',
        tags: ['defense', 'push'],
        source: 'shop',
        shopPrice: 65,
        slotRole: 'trump',
        name: '炼金屏障',
        shortName: '屏障',
        icon: '🛡️',
        cost: 2,
        color: '#38bdf8',
        desc: '战术王牌（局内商店解锁）：立刻获得 +2 层防线屏障，并击碎最靠近防线的 3 名敌人的 2 层护盾。',
        params: { shieldGain: 2, pushCount: 3, shieldStrip: 2, particleColor: '#38bdf8' }
    },

    // ==================== [技能来源扩展] 兼容旧存档基础技能 ====================
    {
        id: 'skill_arcane_missiles',
        methodId: 'skill_arcane_missiles',
        tags: ['strike'],
        source: 'legacy',
        name: '奥术飞弹',
        icon: '✨',
        cost: 1,
        color: '#c4b5fd',
        desc: '向最靠近防线的 3 个敌人各发射一枚奥术飞弹，每枚造成 4 + 回合数 × 3 伤害。',
        params: {
            targetCount: 3,
            flatDamage: 4,
            roundMult: 3,
            particleColor: '#c4b5fd'
        }
    },
    {
        id: 'skill_kinetic_charge',
        methodId: 'skill_kinetic_charge',
        tags: ['ammo'],
        source: 'legacy',
        name: '蓄能填装',
        icon: '🔋',
        cost: 1,
        color: '#fcd34d',
        desc: '下一发弹珠基础伤害 +6、弹跳上限 +3、连射 +1。',
        params: {
            flatDamage: 6,
            bounceBonus: 3,
            multicastBonus: 1,
            floatText: 'CHARGED!',
            particleColor: '#fcd34d'
        }
    },

    // ==================== [技能来源扩展] 词条解锁技能（覆盖更多词条） ====================
    {
        id: 'skill_frost_nova_burst',
        methodId: 'skill_frost_nova_burst',
        tags: ['cryo', 'aoe'],
        source: 'runeword',
        unlockRuneword: 'runeword_frost_nova', // 解锁词条：冰霜新星
        name: '冰霜新星',
        icon: '❄️',
        cost: 2,
        color: '#7dd3fc',
        desc: '向全场释放冰霜新星，对所有敌人造成 回合数 × 3 冰属性伤害并大幅降温。',
        params: {
            roundMult: 3,
            tempDown: 60,
            particleColor: '#7dd3fc',
            flashColor: 'rgba(125, 211, 252, 0.15)'
        }
    },
    {
        id: 'skill_irradiate_field',
        methodId: 'skill_irradiate_field',
        tags: ['laser', 'aoe'],
        source: 'runeword',
        unlockRuneword: 'runeword_irradiation', // 解锁词条：照射
        name: '辐照领域',
        icon: '☢️',
        cost: 2,
        color: '#a3e635',
        desc: '展开辐照力场，对所有敌人造成 回合数 × 2 伤害，并使其本回合受到的伤害提升 25%。',
        params: {
            roundMult: 2,
            damageAmpBonus: 0.25,
            particleColor: '#a3e635',
            flashColor: 'rgba(163, 230, 53, 0.15)'
        }
    },
    {
        id: 'skill_flame_sword_dance',
        methodId: 'skill_flame_sword_dance',
        tags: ['summon', 'pyro'],
        source: 'runeword',
        unlockRuneword: 'runeword_flame_sword', // 解锁词条：炎光剑影
        name: '炎光剑舞',
        icon: '🗡️',
        cost: 2,
        color: '#fb7185',
        desc: '召唤 4 道炎光飞剑斩击随机敌人，每道造成 回合数 × 4 火属性伤害并升温。',
        params: {
            swordCount: 4,
            roundMult: 4,
            tempUp: 25,
            particleColor: '#fb7185'
        }
    },
    {
        id: 'skill_static_field',
        methodId: 'skill_static_field',
        tags: ['lightning', 'defense'],
        source: 'runeword',
        unlockRuneword: 'runeword_lightning_shield', // 解锁词条：雷电护盾
        name: '静电力场',
        icon: '⚡',
        cost: 2,
        color: '#38bdf8',
        desc: '对所有敌人施加感电，并从血量最高的敌人引发一次 12 级闪电链。',
        params: {
            shockStacks: 4,
            chainDmgBase: 6,
            chainLevel: 12,
            particleColor: '#38bdf8',
            flashColor: 'rgba(56, 189, 248, 0.15)'
        }
    },
    {
        id: 'skill_precision_volley',
        methodId: 'skill_precision_volley',
        tags: ['ammo', 'physical'],
        source: 'runeword',
        unlockRuneword: 'runeword_focused_fire', // 解锁词条：专注射击
        name: '精准齐射',
        icon: '🎯',
        cost: 2,
        color: '#f87171',
        desc: '下一发弹珠必定暴击（造成 200% 伤害），并附加 +8 基础伤害。',
        params: {
            flatDamage: 8,
            critChance: 1,
            critDamage: 2,
            floatText: 'PRECISION!',
            particleColor: '#f87171'
        }
    },

    // ==================== [技能来源扩展] 遗物解锁技能（配套 RELIC_DB 中 effect:'unlock_skill'） ====================
    {
        id: 'skill_gravity_well',
        methodId: 'skill_gravity_well',
        tags: ['defense', 'push'],
        source: 'relic',
        unlockRelic: 'relic_gravity_core', // 解锁遗物：引力核心
        name: '引力坍缩',
        icon: '🕳️',
        cost: 2,
        color: '#818cf8',
        desc: '以坍缩冲击震动所有敌人，造成回合数 × 3 伤害。',
        params: {
            roundMult: 3,
            shockwaveColor: '#818cf8',
            particleColor: '#818cf8'
        }
    },
    {
        id: 'skill_chrono_freeze',
        methodId: 'skill_chrono_freeze',
        tags: ['freeze', 'defense'],
        source: 'relic',
        unlockRelic: 'relic_chrono_shard', // 解锁遗物：时滞结晶
        name: '时滞冻结',
        icon: '⏳',
        cost: 3,
        color: '#5eead4',
        desc: '冻结所有敌人 4 秒，并立即返还 1 点 SP。',
        params: {
            freezeDuration: 4,
            spRefund: 1,
            particleColor: '#5eead4',
            flashColor: 'rgba(94, 234, 212, 0.15)'
        }
    },
    {
        id: 'skill_phoenix_blessing',
        methodId: 'skill_phoenix_blessing',
        tags: ['defense', 'pyro'],
        source: 'relic',
        unlockRelic: 'relic_phoenix_feather', // 解锁遗物：不死鸟之羽
        name: '不死鸟祝福',
        icon: '🔥',
        cost: 2,
        color: '#fdba74',
        desc: '获得 3 层防线屏障，并对所有敌人造成 回合数 × 2 火属性伤害。',
        params: {
            shieldGain: 3,
            roundMult: 2,
            particleColor: '#fdba74',
            flashColor: 'rgba(253, 186, 116, 0.15)'
        }
    },

    // ==================== [技能来源扩展] 局内商店购买技能（source:'shop' + shopPrice） ====================
    {
        id: 'skill_meteor_strike',
        methodId: 'skill_meteor_strike',
        tags: ['pyro', 'aoe'],
        source: 'shop',
        shopPrice: 90,
        name: '陨石轰击',
        icon: '☄️',
        cost: 3,
        color: '#f97316',
        desc: '天降陨石轰击全场，对所有敌人造成 回合数 × 6 伤害并施加过热。',
        params: {
            roundMult: 6,
            tempUp: 40,
            particleColor: '#f97316',
            flashColor: 'rgba(249, 115, 22, 0.2)'
        }
    },
    {
        id: 'skill_prism_overload',
        methodId: 'skill_prism_overload',
        tags: ['ammo', 'prism'],
        source: 'shop',
        shopPrice: 80,
        name: '棱镜超载',
        icon: '🌟',
        cost: 2,
        color: '#e879f9',
        desc: '下一发弹珠附加火/冰/雷各 3 层、强制爆破，且连射 +1。',
        params: {
            elemStacks: 3,
            multicastBonus: 1,
            floatText: 'OVERLOAD!',
            explosionColor: '#e879f9'
        }
    },
    {
        id: 'skill_fortune_strike',
        methodId: 'skill_fortune_strike',
        tags: ['aoe'],
        source: 'shop',
        shopPrice: 70,
        name: '财富打击',
        icon: '💰',
        cost: 2,
        color: '#fde047',
        desc: '对所有敌人造成 回合数 × 3 伤害；每击杀一个敌人额外获得 6 局内碎片。',
        params: {
            roundMult: 3,
            fragmentsPerKill: 6,
            particleColor: '#fde047'
        }
    }
];

// ==================== 药剂炼成法术数据库 ====================
// 由“贤者药匣”解锁。药剂法术不消耗 SP、无冷却，仅消耗 preparedPotionSpell.charges。
const POTION_SPELL_DB = [
    {
        id: 'potion_frost_seal',
        name: '霜封药剂',
        icon: '❄️',
        color: '#67e8f9',
        recipeLabel: '冰霜 + 冰霜',
        spellType: 'status',
        formId: 'bottle',
        nestingMode: 'shatter',
        vfxProfile: { targetMode: 'all_enemies', shatterStyle: 'mist_bloom', trailMode: 'mist', burstMode: 'shard', label: '霜封碎裂', radius: 118 },
        baseCharges: 2,
        maxCharges: 4,
        desc: '药瓶对全场敌人造成少量冰伤并使其降温。温度够低的敌人可能冻结，跳过行动。',
        params: { tempDown: 40, freezeFrames: 60, roundMult: 2 }
    },
    {
        id: 'potion_molten_flask',
        name: '熔火药瓶',
        icon: '🔥',
        color: '#fb923c',
        recipeLabel: '火焰 + 火焰',
        spellType: 'burst',
        formId: 'bottle',
        nestingMode: 'shatter',
        vfxProfile: { targetMode: 'all_enemies', shatterStyle: 'blast', trailMode: 'ember', burstMode: 'ember', label: '熔火碎裂', radius: 112 },
        baseCharges: 2,
        maxCharges: 4,
        desc: '灼热全场并造成火属性伤害。',
        params: { tempUp: 45, roundMult: 2 }
    },
    {
        id: 'potion_storm_lure',
        name: '引雷药剂',
        icon: '⚡',
        color: '#a78bfa',
        recipeLabel: '雷电 + 雷电/弹射/过载',
        spellType: 'status',
        formId: 'bottle',
        nestingMode: 'shatter',
        vfxProfile: { targetMode: 'primary_enemy', shatterStyle: 'mark', trailMode: 'spark', burstMode: 'spark', label: '引雷标记', radius: 82 },
        baseCharges: 2,
        maxCharges: 4,
        desc: '对高生命目标落雷，并触发一次连锁闪电。',
        params: { chainLevel: 8, roundMult: 2 }
    },
    {
        id: 'potion_blade_shadow',
        name: '刃影药剂',
        icon: '🗡️',
        color: '#e2e8f0',
        recipeLabel: '穿透 + 穿透/散射',
        spellType: 'construct',
        formId: 'bottle',
        nestingMode: 'shatter',
        vfxProfile: { targetMode: 'selected_targets', shatterStyle: 'shard_sigil', trailMode: 'shard', burstMode: 'shard', label: '刃影出鞘', radius: 74 },
        baseCharges: 2,
        maxCharges: 4,
        desc: '召唤飞剑斩击随机敌人。',
        params: { swordCount: 2, roundMult: 3 }
    },
    {
        id: 'potion_collapse_vial',
        name: '坍缩试剂',
        icon: '🌀',
        color: '#818cf8',
        recipeLabel: '弹射 + 火焰/过载',
        spellType: 'burst',
        formId: 'bottle',
        nestingMode: 'shatter',
        vfxProfile: { targetMode: 'cluster_center', shatterStyle: 'collapse_ring', trailMode: 'mist', burstMode: 'spark', label: '坍缩碎裂', radius: 118 },
        baseCharges: 1,
        maxCharges: 2,
        desc: '在目标区域制造坍缩冲击，对敌人造成伤害。',
        params: { radius: 95, roundMult: 3 }
    },
    {
        id: 'potion_echo_phial',
        name: '回响药剂',
        icon: '🔁',
        color: '#34d399',
        recipeLabel: '回响 + 任意符文',
        spellType: 'ammo_enchant',
        formId: 'bottle',
        nestingMode: 'shatter',
        vfxProfile: { targetMode: 'ammo_socket', shatterStyle: 'seal', trailMode: 'spark', burstMode: 'spark', label: '回响封装', radius: 58 },
        baseCharges: 3,
        maxCharges: 4,
        desc: '强化下一颗弹药，额外获得连射与回响复制倾向。',
        params: { multicastBonus: 1, copyChance: 0.45 }
    },
    {
        id: 'potion_venom_mist',
        name: '毒雾药剂',
        icon: '☣️',
        color: '#86efac',
        recipeLabel: '剧毒 + 剧毒/散射',
        spellType: 'status',
        formId: 'bottle',
        nestingMode: 'shatter',
        vfxProfile: { targetMode: 'all_enemies', shatterStyle: 'mist_bloom', trailMode: 'venom', burstMode: 'venom', label: '毒雾释散', radius: 126 },
        baseCharges: 2,
        maxCharges: 4,
        desc: '向全场扩散毒雾并叠加中毒。',
        params: { venomStacks: 3, roundMult: 1 }
    },
    {
        id: 'potion_prism_focus',
        name: '棱光聚焦剂',
        icon: '🌈',
        color: '#f0abfc',
        recipeLabel: '激光 + 任意符文（总等级 ≥ 4）',
        spellType: 'ammo_enchant',
        formId: 'bottle',
        nestingMode: 'shatter',
        vfxProfile: { targetMode: 'ammo_socket', shatterStyle: 'seal', trailMode: 'spark', burstMode: 'spark', label: '棱光封装', radius: 62 },
        baseCharges: 1,
        maxCharges: 2,
        desc: '强化下一颗弹药，追加激光、穿透与伤害。',
        params: { laserBonus: 2, pierceBonus: 2, damageBonus: 6 }
    },
    {
        id: 'potion_overload_vial',
        name: '过载药剂',
        icon: '💥',
        color: '#f87171',
        recipeLabel: '过载 + 火焰/雷电',
        spellType: 'burst',
        formId: 'bottle',
        nestingMode: 'shatter',
        vfxProfile: { targetMode: 'primary_enemy', shatterStyle: 'overload_blast', trailMode: 'ember', burstMode: 'spark', label: '过载裂解', radius: 122 },
        baseCharges: 1,
        maxCharges: 2,
        desc: '对核心目标引发过载爆破，范围伤害并升温。',
        params: { radius: 90, roundMult: 5, tempUp: 25 }
    }
];


// ==================== Boss 配置数据库 ====================
/**
 * BOSS_DB - Boss 配置数据库
 *
 * 每个 Boss 对象包含：
 *   id: 唯一标识符
 *   name: 显示名称（中文）
 *   affixes: 初始词缀数组（对应 Enemy.affixes）
 *   themeWeights: Boss 主题符文掉落权重加成（按符文 element 字段匹配）
 *     键为 RUNE_DB 中的 element 字段，值为额外权重加成量
 *     在 loot_calcRuneDrop 的第三层抽取中，与 BOSS_THEME_MULTIPLIER 相乘后叠加到符文权重
 *
 * 破绽谱来源：docs/boss_system_design.md
 * Boss 使用显式 vulnerability/themeWeights 配置，不再依赖全局属性克制关系表。
 */
const BOSS_DB = [
    {
        id: 'boss_ignis',
        name: '熔炉守卫·伊格尼斯',
        affixes: ['shield', 'haste', 'radiantAegis'],
        // 破绽谱：穿透 (Pierce) 与 火焰 (Pyro) —— 克制护盾
        themeWeights: { pierce: 3.0, pyro: 3.0 }
    },
    {
        id: 'boss_glacies',
        name: '霜晶缝合怪·格拉西斯',
        affixes: ['jump', 'regen'],
        // 破绽谱：冰霜 (Cryo) 与 穿透 (Pierce) —— 克制跳跃与再生
        themeWeights: { cryo: 3.0, pierce: 3.0 }
    },
    {
        id: 'boss_micro',
        name: '裂变母体·米克罗',
        affixes: ['clone', 'healer'],
        // 破绽谱：闪电 (Lightning) 与 散射 (Scatter) —— 克制分身与治疗
        themeWeights: { lightning: 3.0, scatter: 3.0 }
    },
    {
        id: 'boss_devourer',
        name: '贪婪之渊·噬神者',
        affixes: ['devour', 'shield'],
        // 破绽谱：弹射 (Bounce) 与 激光 (Laser) —— 克制吞噬
        themeWeights: { bounce: 3.0, laser: 3.0 }
    },
    {
        id: 'boss_viridis',
        name: '翠绿共生体·维里迪斯',
        affixes: ['regen', 'healer', 'livingArmor', 'armorSpore'],
        // 破绽谱：火焰 (Pyro) 与 毒素 (Venom) —— 克制孢甲再生网络
        themeWeights: { pyro: 3.0, venom: 3.0 }
    },
    {
        id: 'boss_tesla',
        name: '雷霆幻影·特斯拉',
        affixes: ['haste', 'clone'],
        // 破绽谱：冰霜 (Cryo) 与 弹射 (Bounce) —— 克制极速与分身
        themeWeights: { cryo: 3.0, bounce: 3.0 }
    },
    {
        id: 'boss_chimera',
        name: '混沌融合体·奇美拉',
        affixes: ['devour'],
        // 破绽谱：毒素 (Venom) 与 激光 (Laser) —— 扰乱热核 / 精准剖解
        themeWeights: { venom: 3.0, laser: 3.0 }
    },
    {
        id: 'boss_ouroboros',
        name: '永恒回声·奥罗波罗斯',
        affixes: ['shield', 'haste'], // 初始词缀，将按回合轮转
        // 动态破绽谱，暂时配置均衡权重（待导演系统实现后可根据当前词缀动态调整）
        themeWeights: { pierce: 1.5, pyro: 1.5, cryo: 1.5, lightning: 1.5, laser: 1.5, scatter: 1.5, bounce: 1.5 }
    },
    {
        id: 'boss_custos',
        name: '圣殿门誓·库斯托斯',
        affixes: ['phaseShield', 'radiantAegis', 'permissionLock'],
        themeWeights: { bounce: 2.5, pierce: 2.5, overcharge: 2.0 },
        campaignOnly: true,
        act: 4,
        scheduledRound: 80,
    },
    {
        id: 'boss_arche',
        name: '零号残响·阿刻',
        affixes: ['radiantAegis', 'mirrorArchive'],
        themeWeights: { pyro: 1.8, cryo: 1.8, lightning: 1.8, venom: 1.8, pierce: 1.8, bounce: 1.8, laser: 1.8 },
        campaignOnly: true,
        act: 5,
        scheduledRound: 100,
    }
];

// ==================== [Ver 16.0] 100 关战役模式配置 & 战役专属词缀 ====================
const CAMPAIGN_AFFIXES_DB = Object.freeze({
    crystalSiphon: {
        id: 'crystalSiphon',
        name: '晶石虹吸',
        unlockRound: 41,
        act: 3,
        desc: '受 Alpha 汲能脉网连通时每回合额外叠 1 层护盾；断源后陷入 1 回合易伤。',
    },
    thermalNull: {
        id: 'thermalNull',
        name: '绝热矿壳',
        unlockRound: 61,
        act: 4,
        desc: 'Beta 化石外壳令单回合温变幅度减半，引导混伤、穿透或棱镜破局。',
    },
    permissionLock: {
        id: 'permissionLock',
        name: '权限锁定',
        unlockRound: 76,
        act: 4,
        desc: '携带属性印记；命中对应属性或元素反应立刻解除减伤并眩晕 1 回合。',
    },
    mirrorArchive: {
        id: 'mirrorArchive',
        name: '残响覆写',
        unlockRound: 81,
        act: 5,
        desc: '首次受击触发玩家最高元素后，临时复制 1 项低阶抵抗，鼓励多槽轮换或棱镜。',
    },
});

const CAMPAIGN_100F_CONFIG = Object.freeze({
    modeId: 'campaign_100f',
    totalRounds: 100,
    endlessStartRound: 101,
    hpExponentByAct: [
        { act: 1, range: [1, 20], exponent: 1.055 },
        { act: 2, range: [21, 40], exponent: 1.046 },
        { act: 3, range: [41, 60], exponent: 1.038 },
        { act: 4, range: [61, 80], exponent: 1.032 },
        { act: 5, range: [81, 100], exponent: 1.028 },
        { act: 6, range: [101, 999], exponent: 1.025 },
    ],
    largeFootprintHpCap: { power: 0.72, maxMult: 20.0 },
    bossRounds: {
        firstBoss: 10,
        fixedInterval: 10,
        schedule: [10, 20, 30, 40, 50, 60, 70, 80, 90, 100],
        bossOrder: [
            { round: 10, id: 'ignis', tier: 'mid_boss', isBigBoss: false, act: 1 },
            { round: 20, id: 'glacies', tier: 'act_boss', isBigBoss: true, act: 1 },
            { round: 30, id: 'mikro', tier: 'mid_boss', isBigBoss: false, act: 2 },
            { round: 40, id: 'devourer', tier: 'act_boss', isBigBoss: true, act: 2 },
            { round: 50, id: 'viridis', tier: 'mid_boss', isBigBoss: true, act: 3 },
            { round: 60, id: 'tesla', tier: 'act_boss', isBigBoss: true, act: 3 },
            { round: 70, id: 'chimera', tier: 'mid_boss', isBigBoss: true, act: 4 },
            { round: 80, id: 'custos', tier: 'act_boss', isBigBoss: true, act: 4 },
            { round: 90, id: 'ouroboros', tier: 'mid_boss', isBigBoss: true, act: 5 },
            { round: 100, id: 'arche', tier: 'final_boss', isBigBoss: true, act: 5 },
        ],
        eliteVanguardRounds: [5, 15, 25, 35, 45, 55, 65, 75, 85, 95],
    },
    pacing: {
        merchantFirstRound: 3,
        merchantWaitRange: [3, 5],
        merchantPreBossGuaranteedOffset: 2,
        refinementBaseRunCap: 6,
        refinementPerActBonus: 4,
        preFinalDoubleWorkshopRound: 99,
    },
    acts: [
        {
            act: 1, id: 'act1_ember_frontier', name: '觉醒与余烬边镇', range: [1, 20],
            palette: { bg: '#14100e', accent: '#fb923c', trim: '#a6823c' },
            bgm: { bpmRange: [98, 108], intensityRange: [0.35, 0.52], leadBias: 'harpsichord' },
            terrainBudgetCells: 2,
            terrainPool: ['beta_vein_cluster'],
            newAffixes: [],
        },
        {
            act: 2, id: 'act2_adaptation_ruins', name: '迁徙古道与旧城遗址', range: [21, 40],
            palette: { bg: '#0f1621', accent: '#38bdf8', trim: '#94a3b8' },
            bgm: { bpmRange: [106, 118], intensityRange: [0.48, 0.65], leadBias: 'glassHarmonica' },
            terrainBudgetCells: 2,
            terrainPool: ['beta_vein_cluster', 'alpha_resonant_prism', 'stasis_vat_barrier'],
            newAffixes: [],
        },
        {
            act: 3, id: 'act3_alpha_rift', name: 'Alpha 裂隙与失控生态', range: [41, 60],
            palette: { bg: '#150c1d', accent: '#c084fc', trim: '#4ade80' },
            bgm: { bpmRange: [116, 128], intensityRange: [0.62, 0.80], leadBias: 'gothicReed' },
            terrainBudgetCells: 3,
            terrainPool: ['alpha_collector_conduit_net', 'alpha_resonant_prism', 'beta_vein_cluster'],
            newAffixes: ['crystalSiphon'],
        },
        {
            act: 4, id: 'act4_beta_sanctum', name: 'Beta 化石母脉与自修复圣殿', range: [61, 80],
            palette: { bg: '#0c1219', accent: '#67e8f9', trim: '#d4af37' },
            bgm: { bpmRange: [112, 124], intensityRange: [0.68, 0.86], leadBias: 'cathedralChoir' },
            terrainBudgetCells: 3,
            terrainPool: ['self_repair_aegis_wall', 'beta_vein_cluster', 'eternity_auth_pylon'],
            newAffixes: ['thermalNull', 'permissionLock'],
        },
        {
            act: 5, id: 'act5_gate_of_eternity', name: '永恒时代之门与首席之抉择', range: [81, 100],
            palette: { bg: '#07080f', accent: '#fef3c7', trim: '#e879f9' },
            bgm: { bpmRange: [120, 136], intensityRange: [0.78, 1.00], leadBias: 'fullOrchestra' },
            terrainBudgetCells: 4,
            terrainPool: ['eternity_auth_pylon', 'alpha_collector_conduit_net', 'self_repair_aegis_wall', 'alpha_resonant_prism'],
            newAffixes: ['mirrorArchive'],
        },
    ],
});

// ==================== 敌人词缀教学曲线配置 ====================

/**

 * ENEMY_CURVE_CONFIG - 敌人词缀教学曲线配置字典

 * 

 * 用于驱动 spawn_system.js 中的词缀生成概率，控制游戏节奏和难度曲线。

 * 包含八大主题段落，每个段落有核心词缀权重峰值。

 */

const ENEMY_CURVE_CONFIG = {

    // 双词缀精英基础概率

    ELITE_DUAL_AFFIX_BASE: 0.15,

    // Boss 战后高压提升值（持续 3 回合）

    ELITE_DUAL_AFFIX_POST_BOSS_BOOST: 0.25,

    

    // 八大段落的回合区间定义

    THEME_SEGMENTS: [

        { startRound: 1, endRound: 5, label: "基础教学段", bossId: "boss_ignis" },

        { startRound: 6, endRound: 12, label: "持续压力段", bossId: "boss_glacies" },

        { startRound: 13, endRound: 19, label: "群体控制段", bossId: "boss_micro" },

        { startRound: 20, endRound: 26, label: "机制复合段", bossId: "boss_devourer" },

        { startRound: 27, endRound: 33, label: "进阶测试段", bossId: "boss_viridis" },

        { startRound: 34, endRound: 40, label: "速度地狱段", bossId: "boss_tesla" },

        { startRound: 41, endRound: 47, label: "混沌段", bossId: "boss_chimera" },

        { startRound: 48, endRound: 54, label: "终极考验段", bossId: "boss_ouroboros" }

    ],

    // 导演系统模板权重调度表（与 THEME_SEGMENTS 一一对应）
    // 格式：{ phalanx, blitz, berserk_pack, jumper_pack, thermal_bomb, swarm_core, food_chain }（权重为 0 表示不出现）
    // 权重设计原则：核心模板高权重，引入模板中权重；swarm_core/food_chain 门槛 R12，故前两段为 0
    // 注：加入 swarm_core/food_chain 后各行权重之和不再强制为 100，加权随机用相对值即可
    TEMPLATE_WEIGHTS: [

        // R1-R5 基础教学段：引入 phalanx（教学流穿和治愈的配合）
        { phalanx: 60, blitz: 0, berserk_pack: 0, jumper_pack: 0, thermal_bomb: 0, swarm_core: 0, food_chain: 0 },

        // R6-R12 持续压力段：引入 blitz（教学极速和跳跃的应对）；swarm/food 门槛 R12，本段先不出
        { phalanx: 40, blitz: 40, berserk_pack: 0, jumper_pack: 20, thermal_bomb: 0, swarm_core: 0, food_chain: 0 },

        // R13-R19 群体控制段：引入 berserk_pack + swarm_core（群体压制）
        { phalanx: 20, blitz: 30, berserk_pack: 30, jumper_pack: 20, thermal_bomb: 0, swarm_core: 25, food_chain: 15 },

        // R20-R26 机制复合段：引入 thermal_bomb + food_chain（吞噬链）
        { phalanx: 15, blitz: 25, berserk_pack: 25, jumper_pack: 20, thermal_bomb: 15, swarm_core: 20, food_chain: 20 },

        // R27-R33 进阶测试段：强化 berserk 和 thermal_bomb
        { phalanx: 10, blitz: 20, berserk_pack: 30, jumper_pack: 15, thermal_bomb: 25, swarm_core: 15, food_chain: 20 },

        // R34-R40 速度地狱段：极速为主， thermal_bomb 开始高频出现
        { phalanx: 5, blitz: 35, berserk_pack: 20, jumper_pack: 20, thermal_bomb: 20, swarm_core: 20, food_chain: 10 },

        // R41-R47 混沌段： thermal_bomb 最高频，考验玩家全面应对能力
        { phalanx: 5, blitz: 20, berserk_pack: 20, jumper_pack: 15, thermal_bomb: 40, swarm_core: 15, food_chain: 20 },

        // R48-R54 终极考验段：全模板高压，均衡分布
        { phalanx: 10, blitz: 20, berserk_pack: 25, jumper_pack: 15, thermal_bomb: 30, swarm_core: 15, food_chain: 15 }

    ],

    

    // 每个段落内各词缀的权重值（0-100）

    // 权重设计原则：核心词缀 80-100，引入词缀 30-50，背景词缀 10-20，未引入词缀 0-5

    AFFIX_WEIGHT_CURVES: [

        // R1-R5 基础教学段：引入 shield (R3), regen (R5)

        { shield: 80, regen: 30, healer: 0, haste: 0, jump: 0, clone: 0, devour: 0, berserk: 0, radiantAegis: 0, livingArmor: 0, armorSpore: 0, siegeBreaker: 0, deflectShell: 0, energyArmor: 0, phaseShield: 0, overloadReactor: 0, lowDamageImmune: 0 },

        // R6-R12 持续压力段：引入 healer (R6), haste (R8), jump (R9)

        { shield: 40, regen: 80, healer: 50, haste: 30, jump: 30, clone: 0, devour: 0, berserk: 0, radiantAegis: 0, livingArmor: 25, armorSpore: 0, siegeBreaker: 0, deflectShell: 20, energyArmor: 0, phaseShield: 0, overloadReactor: 0, lowDamageImmune: 0 },

        // R13-R19 群体控制段：引入 clone (R12), devour (R12), berserk (R14)

        { shield: 20, regen: 40, healer: 80, haste: 50, jump: 50, clone: 80, devour: 40, berserk: 30, radiantAegis: 0, livingArmor: 45, armorSpore: 30, siegeBreaker: 0, deflectShell: 35, energyArmor: 25, phaseShield: 0, overloadReactor: 0, lowDamageImmune: 0 },

        // R20-R26 机制复合段：强化 haste, jump, devour

        { shield: 20, regen: 20, healer: 40, haste: 80, jump: 80, clone: 50, devour: 80, berserk: 50, radiantAegis: 12, livingArmor: 50, armorSpore: 45, siegeBreaker: 35, deflectShell: 50, energyArmor: 45, phaseShield: 25, overloadReactor: 30, lowDamageImmune: 25 },

        // R27-R33 进阶测试段：强化 regen, healer, berserk

        { shield: 30, regen: 80, healer: 80, haste: 40, jump: 40, clone: 40, devour: 50, berserk: 80, radiantAegis: 18, livingArmor: 55, armorSpore: 50, siegeBreaker: 45, deflectShell: 45, energyArmor: 55, phaseShield: 45, overloadReactor: 50, lowDamageImmune: 40 },

        // R34-R40 速度地狱段：极速与跳跃的极致

        { shield: 20, regen: 20, healer: 20, haste: 100, jump: 100, clone: 60, devour: 40, berserk: 60, radiantAegis: 22, livingArmor: 40, armorSpore: 35, siegeBreaker: 55, deflectShell: 55, energyArmor: 45, phaseShield: 50, overloadReactor: 55, lowDamageImmune: 45 },

        // R41-R47 混沌段：分身与吞噬的狂欢

        { shield: 40, regen: 40, healer: 40, haste: 40, jump: 40, clone: 100, devour: 100, berserk: 80, radiantAegis: 30, livingArmor: 45, armorSpore: 55, siegeBreaker: 45, deflectShell: 45, energyArmor: 60, phaseShield: 60, overloadReactor: 65, lowDamageImmune: 50 },

        // R48-R54 终极考验段：全词缀高压

        { shield: 80, regen: 80, healer: 80, haste: 80, jump: 80, clone: 80, devour: 80, berserk: 100, radiantAegis: 35, livingArmor: 60, armorSpore: 60, siegeBreaker: 60, deflectShell: 55, energyArmor: 70, phaseShield: 70, overloadReactor: 75, lowDamageImmune: 60 }

    ]

};


// ==================== 导出配置 ====================
// 注意：TRUTH_BOOK_DATA 已移动到 systems.js，因为它需要使用 Enemy 类

export {
    getRelicGiftFragments,
    META_SHOP_CONFIG,
    ATTRIBUTES_FOR_SHOP,
    setDeepValue,
    CONFIG,
    RELIC_DB,
    RELIC_ECHO_RULE,
    BOARD_STRUCTURE_RELICS,
    SKILL_DB,
    POTION_SPELL_DB,
    BOSS_DB,
    ENEMY_CURVE_CONFIG,
    CAMPAIGN_100F_CONFIG,
    CAMPAIGN_AFFIXES_DB,
};
