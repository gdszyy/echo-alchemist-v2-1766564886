/**
 * rune_config.js - 符文词条系统数据层
 *
 * 职责：
 * - 定义所有符文的基础属性（RUNE_DB）
 * - 定义词条组合词典（RUNEWORD_DB）
 * - 定义属性显示与共鸣数据
 *
 * 设计约束：
 * - 符文 element 与现有属性类型保持一致：pyro, cryo, lightning, bounce, pierce, scatter, laser
 * - affinity_tags 与敌人 affixes 对应：shield, regen, haste, clone, devour, healer, jump
 * - 词条 stats 键与现有弹药属性对应
 *
 * 变更记录 (Task 1: 数据结构升级)：
 * - 为每个符文增加 baseStat 字段，映射到对应的弹药属性
 *   baseStat 表示该符文放置在网格中时，每级提供的属性层数加成类型（与 element 相同）
 *   供 Task 3 的 calcRuneBaseStats() 函数使用
 *
 * 变更记录 (稀有度层数加成 + 传说级)：
 * - 新增 rarity 字段标注稀有度：普通 / 稀有 / 史诗 / 传说
 * - 新增 baseStatPerLevel 字段，表示每级提供的基础属性层数
 * - 新增传说级（rarity: 'legendary'），baseDropWeight = 0.5
 * - 掉落权重方案（方案H）：
 *     普通（common）   : baseDropWeight = 12，baseStatPerLevel 按元素设定
 *     稀有（rare）     : baseDropWeight = 5~6，baseStatPerLevel 按元素设定
 *     史诗（epic）     : baseDropWeight = 2，baseStatPerLevel 按元素设定
 *     传说（legendary）: baseDropWeight = 0.5，baseStatPerLevel 按元素设定
 * - 概率分布（总权重≈61）：普通≈59%，稀有≈27.9%，史诗≈9.8%，传说≈3.3%
 * - calcRuneBaseStats() 使用 level × baseStatPerLevel 计算层数
 */

// ==================== 符文基础数据库 ====================
/**
 * RUNE_DB - 符文基础数据库
 * 每个符文对象包含：
 *   id: 唯一字符串标识符
 *   name: 显示名称（中文）
 *   rarity: 稀有度（'common' | 'rare' | 'epic' | 'legendary'）
 *   element: 对应属性类型
 *   baseStat: 基础属性层数对应的弹药属性键（与 element 相同，用于 calcRuneBaseStats 累加）
 *   baseStatPerLevel: 每级提供的基础属性层数（按元素强度与稀有度设定）
 *   icon: emoji 图标
 *   baseDropWeight: 基础掉落权重（普通=12, 稀有=5~6, 史诗=2, 传说=0.5）
 *   affinity_tags: 亲和标签数组（与敌人词缀对应，用于智能掉落权重计算）
 */
export const RUNE_COLUMN_INDICES = Object.freeze([
    Object.freeze([0, 3, 6]), Object.freeze([1, 4, 7]), Object.freeze([2, 5, 8]),
]);

// Per-level bonuses. Multipliers include the neutral 1; all other values are deltas.
const COLUMN_EFFECTS = {
    pyro:       { universal: { damageMult: 1.04 },      affinity: { burnThresholdDelta: -5 } },
    cryo:       { universal: { shieldIgnore: 0.04 },    affinity: { affinityBonusMult: 1.08 } },
    lightning:  { universal: { critChanceBonus: 0.02 }, affinity: { affinityBonusMult: 1.08 } },
    bounce:     { universal: { damageMult: 1.03 },      affinity: { bounceBonus: 1 } },
    pierce:     { universal: { shieldIgnore: 0.05 },    affinity: { pierceDecayReduction: 0.08 } },
    scatter:    { universal: { damageMult: 1.04 },      affinity: { scatterBonus: 1 } },
    venom:      { universal: { executePct: 0.02 },      affinity: { venomDotMult: 1.12 } },
    overcharge: { universal: { executePct: 0.02 },      affinity: { affinityBonusMult: 1.1 } },
    echo:       { universal: { fragOnKill: 1 },         affinity: { affinityBonusMult: 1.06 } },
    laser:      { universal: { critChanceBonus: 0.02 }, affinity: { affinityBonusMult: 1.1 } },
};

const RUNE_DB = [
    // ---- 火焰系 (Pyro) ----
    {
        id: 'rune_pyro_1',
        name: '烈焰符文',
        rarity: 'common',
        element: 'pyro',
        baseStat: 'pyro',
        baseStatPerLevel: 1,       // 普通，每级 1 层
        icon: '🔥',
        baseDropWeight: 12,
        affinity_tags: ['shield', 'regen']
    },
    {
        id: 'rune_pyro_2',
        name: '炎核符文',
        rarity: 'epic',
        element: 'pyro',
        baseStat: 'pyro',
        baseStatPerLevel: 2,       // 史诗，每级 2 层
        icon: '🌋',
        baseDropWeight: 2,
        affinity_tags: ['shield', 'healer']
    },

    // ---- 冰霜系 (Cryo) ----
    {
        id: 'rune_cryo_1',
        name: '寒冰符文',
        rarity: 'common',
        element: 'cryo',
        baseStat: 'cryo',
        baseStatPerLevel: 1,       // 普通，每级 1 层
        icon: '❄️',
        baseDropWeight: 12,
        affinity_tags: ['haste', 'jump']
    },
    {
        id: 'rune_cryo_2',
        name: '冰晶符文',
        rarity: 'epic',
        element: 'cryo',
        baseStat: 'cryo',
        baseStatPerLevel: 2,       // 史诗，每级 2 层
        icon: '🧊',
        baseDropWeight: 2,
        affinity_tags: ['haste', 'regen']
    },

    // ---- 闪电系 (Lightning) ----
    {
        id: 'rune_lightning_1',
        name: '雷霆符文',
        rarity: 'rare',
        element: 'lightning',
        baseStat: 'lightning',
        baseStatPerLevel: 1,       // 稀有，每级 1 层
        icon: '⚡',
        baseDropWeight: 6,
        affinity_tags: ['clone', 'healer']
    },
    {
        id: 'rune_lightning_2',
        name: '电弧符文',
        rarity: 'legendary',
        element: 'lightning',
        baseStat: 'lightning',
        baseStatPerLevel: 4,       // 传说，每级 4 层
        icon: '🌩️',
        baseDropWeight: 0.5,
        affinity_tags: ['clone', 'haste']
    },

    // ---- 弹射系 (Bounce) ----
    {
        id: 'rune_bounce_1',
        name: '弹跃符文',
        rarity: 'common',
        element: 'bounce',
        baseStat: 'bounce',
        baseStatPerLevel: 2,       // 普通，每级 2 层（弹射加量）
        icon: '🔄',
        baseDropWeight: 12,
        affinity_tags: ['clone', 'jump']
    },
    {
        id: 'rune_bounce_2',
        name: '回响符文',
        rarity: 'rare',
        element: 'bounce',
        baseStat: 'bounce',
        baseStatPerLevel: 4,       // 稀有，每级 4 层（弹射加量）
        icon: '↩️',
        baseDropWeight: 5,
        affinity_tags: ['clone', 'devour']
    },

    // ---- 穿透系 (Pierce) ----
    {
        id: 'rune_pierce_1',
        name: '穿刺符文',
        rarity: 'epic',
        element: 'pierce',
        baseStat: 'pierce',
        baseStatPerLevel: 1,       // 史诗，每级 1 层（穿透强力，层数克制）
        icon: '↗️',
        baseDropWeight: 2,
        affinity_tags: ['shield', 'jump']
    },
    {
        id: 'rune_pierce_2',
        name: '破甲符文',
        rarity: 'legendary',
        element: 'pierce',
        baseStat: 'pierce',
        baseStatPerLevel: 3,       // 传说，每级 3 层
        icon: '🗡️',
        baseDropWeight: 0.5,
        affinity_tags: ['shield', 'devour']
    },

    // ---- 散射系 (Scatter) ----
    {
        id: 'rune_scatter_1',
        name: '散裂符文',
        rarity: 'legendary',
        element: 'scatter',
        baseStat: 'scatter',
        baseStatPerLevel: 2,       // 传说，每级 2 层
        icon: '🔱',
        baseDropWeight: 0.5,
        affinity_tags: ['clone', 'healer']
    },

    // ---- 毒素系 (Venom) ----
    {
        id: 'rune_venom_1',
        name: '毒蚀符文',
        rarity: 'rare',
        element: 'venom',
        baseStat: 'venom',
        baseStatPerLevel: 1,
        icon: '☠️',
        baseDropWeight: 6,
        affinity_tags: ['regen', 'shield']
    },
    {
        id: 'rune_venom_2',
        name: '剧毒符文',
        rarity: 'epic',
        element: 'venom',
        baseStat: 'venom',
        baseStatPerLevel: 2,
        icon: '🧪',
        baseDropWeight: 2,
        affinity_tags: ['regen', 'shield']
    },

    // ---- 超载系 (Overcharge) ----
    {
        id: 'rune_overcharge_1',
        name: '超载符文',
        rarity: 'epic',
        element: 'overcharge',
        baseStat: 'overcharge',
        baseStatPerLevel: 1,
        icon: '💥',
        baseDropWeight: 2,
        affinity_tags: ['shield', 'devour']
    },

    // ---- 回响系 (Echo) ----
    {
        id: 'rune_echo_1',
        name: '回声符文',
        rarity: 'rare',
        element: 'echo',
        baseStat: 'echo',
        baseStatPerLevel: 1,
        icon: '🔁',
        baseDropWeight: 6,
        affinity_tags: ['clone', 'jump']
    },

    // ---- 激光系 (Laser) ----
    {
        id: 'rune_laser_1',
        name: '光束符文',
        rarity: 'rare',
        element: 'laser',
        baseStat: 'laser',
        baseStatPerLevel: 1,       // 稀有，每级 1 层
        icon: '☄️',
        baseDropWeight: 6,
        affinity_tags: ['regen', 'devour']
    },
    {
        id: 'rune_laser_2',
        name: '聚焦符文',
        rarity: 'legendary',
        element: 'laser',
        baseStat: 'laser',
        baseStatPerLevel: 4,       // 传说，每级 4 层
        icon: '🔦',
        baseDropWeight: 0.5,
        affinity_tags: ['shield', 'regen']
    }
].map(rune => ({ ...rune, columnEffect: COLUMN_EFFECTS[rune.element] }));

// ==================== 词条组合词典 ====================
/**
 * RUNEWORD_DB - 词条组合词典
 * 每个词条对象包含：
 *   id: 唯一字符串标识符
 *   name: 词条名称（中文）
 *   pattern: 符文 id 数组；3 符文词条默认按“外环试剂 + 中心核心 + 外环试剂”解析
 *            pattern[1] 必须位于 3x3 中心，pattern[0]/pattern[2] 位于同一穿心轴线两端
 *   spellFormula: 可选法阵公式覆写；shape: 'loose_line' 可回退旧版同一路径无序匹配
 *   effect_desc: 效果描述字符串
 *   stats: 属性加成对象（键与现有弹药属性对应）
 */
const RUNEWORD_DB = [
    // ---- 元素专属词条 (7个) ----
    {
        id: 'runeword_meltdown',
        name: '熔毁',
        effectId: 'meltdown',
        pattern: ['rune_pyro_1', 'rune_pyro_2', 'rune_pyro_1'],
        effect_desc: '【火焰系】火焰燃烧伤害与过热爆炸的最终伤害提升。',
        baseParams: { damageBonus: 0.50 },
        perLevelParams: { damageBonus: 0.25 }
    },
    {
        id: 'runeword_absolute_zero',
        name: '绝对零度',
        effectId: 'absolute_zero',
        pattern: ['rune_cryo_1', 'rune_cryo_2', 'rune_cryo_1'],
        effect_desc: '【冰霜系】敌人处于冰冻状态时，每次受到物理伤害，都会令该敌人本回合受到的所有伤害加深。',
        baseParams: { damageAmp: 0.01 },
        perLevelParams: { damageAmp: 0.005 }
    },
    {
        id: 'runeword_frost_nova',
        name: '冰霜新星',
        effectId: 'frost_nova',
        pattern: ['rune_cryo_1', 'rune_bounce_1', 'rune_cryo_2'],
        effect_desc: '【冰霜系】弹珠每弹跳数次，释放一次冰霜新星，造成冰属性伤害并降温。',
        baseParams: { requiredBounces: 5, radius: 80, tempDrop: 10, damageRatio: 0.30 },
        perLevelParams: { requiredBounces: -1, radius: 0, tempDrop: 0, damageRatio: 0.10 }
    },
    {
        id: 'runeword_thunderstorm',
        name: '雷暴之语',
        effectId: 'thunderstorm',
        pattern: ['rune_lightning_1', 'rune_lightning_2', 'rune_lightning_1'],
        effect_desc: '【闪电系】闪电链的伤害衰减系数提升。',
        baseParams: { decayBonus: 0.50 },
        perLevelParams: { decayBonus: 0.10 }
    },
    {
        id: 'runeword_thunder_scatter',
        name: '雷霆散射',
        effectId: 'thunder_scatter',
        pattern: ['rune_lightning_1', 'rune_scatter_1', 'rune_lightning_2'],
        effect_desc: '【闪电系】每次成功触发闪电链时，有概率额外释放一条同属性闪电链。',
        baseParams: { extraChains: 1 },
        perLevelParams: { extraChains: 1 }
    },
    {
        id: 'runeword_kinetic_surge',
        name: '动能激增',
        effectId: 'kinetic_surge',
        pattern: ['rune_bounce_1', 'rune_bounce_2', 'rune_bounce_1'],
        effect_desc: '【弹射系】本次发射的弹珠，后续的每一次弹射伤害固定增加。',
        baseParams: { flatDamage: 1 },
        perLevelParams: { flatDamage: 1 }
    },
    {
        id: 'runeword_irradiation',
        name: '照射',
        effectId: 'irradiation',
        pattern: ['rune_laser_1', 'rune_laser_2', 'rune_laser_1'],
        effect_desc: '【激光系】激光变为持续照射。累积照射同一个敌人，受到的伤害加深。',
        baseParams: { damageAmp: 0.15 },
        perLevelParams: { damageAmp: 0.05 }
    },

    // ---- 复合机制词条 (6个) ----
    {
        id: 'runeword_toxic_bloom',
        name: '毒花绽放',
        effectId: 'toxic_bloom',
        pattern: ['rune_venom_1', 'rune_venom_2', 'rune_venom_1'],
        effect_desc: '【剧毒系】剧毒命中时向附近敌人扩散少量毒层。',
        baseParams: { radius: 90, spreadStacks: 1, bonusStacks: 1 },
        perLevelParams: { radius: 10, spreadStacks: 0, bonusStacks: 1 }
    },
    {
        id: 'runeword_overload_core',
        name: '超载核心',
        effectId: 'overload_core',
        pattern: ['rune_overcharge_1', 'rune_bounce_1', 'rune_overcharge_1'],
        effect_desc: '【超载系】超载爆炸半径与爆炸伤害提升。',
        baseParams: { radiusBonus: 24, damageMult: 0.20 },
        perLevelParams: { radiusBonus: 8, damageMult: 0.10 }
    },
    {
        id: 'runeword_echo_chamber',
        name: '回响腔体',
        effectId: 'echo_chamber',
        pattern: ['rune_echo_1', 'rune_bounce_1', 'rune_echo_1'],
        effect_desc: '【回响系】回响触发率提升，并让回响子弹继承更多属性。',
        baseParams: { chanceBonus: 0.10, inheritBonus: 0.10 },
        perLevelParams: { chanceBonus: 0.05, inheritBonus: 0.05 }
    },
    {
        id: 'runeword_flame_sword',
        name: '炎光剑影',
        effectId: 'flame_sword',
        pattern: ['rune_pyro_1', 'rune_pierce_1', 'rune_pyro_2'],
        effect_desc: '【穿透系】子母飞剑穿透敌人时，命中点生成一道剑光 AOE 伤害（非爆炸），并对范围内敌人额外升温。',
        baseParams: { triggerChance: 0.30, damageRatio: 0.60, tempDamageRatio: 0.10, radius: 110 },
        perLevelParams: { triggerChance: 0.10, damageRatio: 0.10, tempDamageRatio: 0.05, radius: 15 }
    },
    {
        id: 'runeword_armor_piercing_meteor',
        name: '穿甲流星',
        effectId: 'armor_piercing_meteor',
        pattern: ['rune_pierce_2', 'rune_scatter_1', 'rune_pierce_1'],
        effect_desc: '【穿透系】散射出的子弹丸继承 100% 的穿透层数。',
        baseParams: { damageBonus: 0.15 },
        perLevelParams: { damageBonus: 0.15 }
    },
    {
        id: 'runeword_blazing_beam',
        name: '炽热光线',
        effectId: 'blazing_beam',
        pattern: ['rune_pyro_1', 'rune_laser_1', 'rune_laser_2'],
        effect_desc: '【复合系】激光照射敌人时，除了造成伤害，每 0.5 秒还会额外提升敌人温度。',
        baseParams: { tempIncrease: 5 },
        perLevelParams: { tempIncrease: 2 }
    },
    {
        id: 'runeword_lightning_shield',
        name: '雷电护盾',
        effectId: 'lightning_shield',
        pattern: ['rune_lightning_2', 'rune_bounce_2', 'rune_bounce_1'],
        effect_desc: '【复合系】弹珠弹射时有概率在自身周围生成静电场。',
        baseParams: { triggerChance: 0.15, damageRatio: 0.20, shockStacks: 1 },
        perLevelParams: { triggerChance: 0.05, damageRatio: 0.10, shockStacks: 0 }
    },
    {
        id: 'runeword_blade_storm',
        name: '剑刃风暴',
        effectId: 'blade_storm',
        pattern: ['rune_pierce_1', 'rune_pierce_2', 'rune_scatter_1'],
        effect_desc: '【复合系】首个子弹定期对范围内所有敌人生成一次剑光斩击。',
        baseParams: { radius: 120, damageRatio: 0.15, interval: 0.1 },
        perLevelParams: { radius: 0, damageRatio: 0.05, interval: -0.01 }
    },
    {
        id: 'runeword_elemental_fusion',
        name: '元素聚变',
        effectId: 'elemental_fusion',
        pattern: ['rune_pyro_2', 'rune_cryo_2', 'rune_lightning_2'],
        effect_desc: '【复合系】当敌人同时承受火、冰、雷三种状态时，引发元素聚变爆炸。',
        baseParams: { trueDamageRatio: 0.10 },
        perLevelParams: { trueDamageRatio: 0.05 }
    },
    {
        id: 'runeword_sword_resonance',
        name: '剑意共鸣',
        effectId: 'flying_sword_unlock',
        pattern: ['rune_pierce_1', 'rune_pierce_1', 'rune_pierce_1'],
        effect_desc: '【特殊系】解锁飞剑变异。收集阶段穿透弹珠碰撞穿透钉子时，有70%概率使其变异为飞剑钉子。词条等级提升时，飞剑将解锁自动索敌与全自动猎杀模式。',
        baseParams: { level: 1, mutationChance: 0.7 },
        perLevelParams: { level: 1, mutationChance: 0.1 }
    },
    {
        id: 'runeword_storm_resonance',
        name: '风暴共鸣',
        effectId: 'wind_unlock',
        pattern: ['rune_bounce_1', 'rune_bounce_1', 'rune_bounce_1'],
        effect_desc: '【特殊系】解锁风属性变异。收集阶段反弹弹珠碰撞反弹钉子时，有70%概率使其变异为风属性钉子。词条等级提升时，解锁蝶蝶法阵与风道形态。',
        baseParams: { level: 1, mutationChance: 0.7 },
        perLevelParams: { level: 1, mutationChance: 0.1 }
    },

    // ---- 成长型低级词条 (6个，Task A) ----
    {
        id: 'runeword_bloodthirst_edge',
        name: '嗜血初锋',
        effectId: 'bloodthirst_growth',
        pattern: ['rune_pierce_1', 'rune_pyro_1', 'rune_pierce_1'],
        effect_desc: '每累计击杀 1, 2, 3, 4… 个敌人后，本局全局基础伤害永久再 +1（三角阈值）。但你的冰霜与火焰属性层数降低 30%。',
        baseParams: { damagePerKill: 1, elementPenalty: 0.3 },
        perLevelParams: { damagePerKill: 1, elementPenalty: -0.1 }
    },
    {
        id: 'runeword_scatter_matrix',
        name: '散射矩阵',
        effectId: 'multicast_to_scatter',
        pattern: ['rune_bounce_1', 'rune_lightning_1', 'rune_bounce_1'],
        effect_desc: '连射次数全部转化为散射层数。该词条存在时，基础伤害降低 25%，散射子弹的发射夹角缩小 70%。',
        baseParams: { damagePenalty: 0.25, angleMultiplier: 0.3 },
        perLevelParams: { damagePenalty: -0.05, angleMultiplier: -0.1 }
    },
    {
        id: 'runeword_focused_fire',
        name: '专注射击',
        effectId: 'focused_fire',
        pattern: ['rune_cryo_1', 'rune_pierce_1', 'rune_cryo_1'],
        effect_desc: '将所有弹跳和连射层数转化为基础伤害。伤害有 20% 概率暴击，造成 200% 伤害。',
        baseParams: { critChance: 0.20, critDamage: 2.0 },
        perLevelParams: { critChance: 0.10, critDamage: 0.5 }
    },
    {
        id: 'runeword_mass_collapse',
        name: '质量坍缩',
        effectId: 'mass_collapse',
        pattern: ['rune_bounce_1', 'rune_pyro_1', 'rune_bounce_1'],
        effect_desc: '强制获得爆炸属性（范围减半）。清空所有散射层数，每清空 1 层散射，爆炸范围 +10%。',
        baseParams: { baseRadiusRatio: 0.5, radiusBonusPerLayer: 0.10 },
        perLevelParams: { baseRadiusRatio: 0.2, radiusBonusPerLayer: 0.05 }
    },
    {
        id: 'runeword_kinetic_decay',
        name: '动能衰变',
        effectId: 'kinetic_decay',
        pattern: ['rune_bounce_1', 'rune_pierce_1', 'rune_bounce_1'],
        effect_desc: '子弹初始获得 25% 的伤害加成。但该子弹每次对敌人造成伤害后，此加成会衰减 7%（最低衰减至 0% 加成）。',
        baseParams: { initialBonus: 0.25, decayPerHit: 0.07 },
        perLevelParams: { initialBonus: 0.10, decayPerHit: -0.02 }
    },
    {
        id: 'runeword_echo_shot',
        name: '回响射击',
        effectId: 'echo_shot',
        pattern: ['rune_scatter_1', 'rune_bounce_1', 'rune_scatter_1'],
        effect_desc: '子弹首次击中敌人时，有 25% 概率按原角度额外发射一颗单发子弹。',
        baseParams: { triggerChance: 0.25 },
        perLevelParams: { triggerChance: 0.07 }
    },

    // ---- 特殊召唤词条 (Task: 召剑之语) ----
    {
        id: 'runeword_son_sword_summon',
        name: '召剑之语',
        effectId: 'son_sword_summon',
        pattern: ['rune_pierce_2', 'rune_pierce_1', 'rune_bounce_1'],
        effect_desc: '【特殊系】弹珠每次命中敌人时，有 7% 概率在命中位置召唤一把三级子飞剑。子飞剑继承弹珠属性（火/冰/雷）。词条等级提升时，召唤概率 +3%，子飞剑伤害额外 +7%。',
        baseParams: { triggerChance: 0.07, swordLevel: 3, damageMultiplier: 1.0 },
        perLevelParams: { triggerChance: 0.03, swordLevel: 0, damageMultiplier: 0.07 }
    },

    // ---- 特殊变换词条 (Task: 化弹为剑) ----
    {
        id: 'runeword_bullet_to_sword',
        name: '化弹为剑',
        effectId: 'bullet_to_sword',
        pattern: ['rune_pierce_1', 'rune_bounce_1', 'rune_pierce_1'],
        effect_desc: '【穿透系】首轮发射的子弹被替换为子飞剑（取消连射）。原连射层数转化为子飞剑攻击次数。词条等级对应子飞剑等级（Lv1/Lv2/Lv3）。',
        baseParams: { swordLevel: 1 },
        perLevelParams: { swordLevel: 1 }
    }
];

// ==================== 属性显示名称映射 ====================
/**
 * STAT_DISPLAY - 属性显示名称与图标映射
 * 用于 UI 展示属性加成时的友好名称
 */
const STAT_DISPLAY = {
    pyro:      { name: '火焰', icon: '🔥' },
    cryo:      { name: '冰霜', icon: '❄️' },
    lightning: { name: '闪电', icon: '⚡' },
    bounce:    { name: '弹跳', icon: '🔄' },
    pierce:    { name: '穿透', icon: '💠' },
    scatter:   { name: '散射', icon: '🌟' },
    laser:     { name: '激光', icon: '🔦' },
    damage:    { name: '伤害', icon: '⚔️' },
    venom:     { name: '毒素', icon: '☠️' },
    overcharge:{ name: '超载', icon: '💥' },
    echo:      { name: '回响', icon: '🔁' },
};

// ==================== 稀有度显示映射 ====================
/**
 * RARITY_DISPLAY - 稀有度显示名称与颜色映射
 * 用于 UI 展示符文稀有度
 */
const RARITY_DISPLAY = {
    common:    { name: '普通',   color: '#aaaaaa' },
    rare:      { name: '稀有',   color: '#4a90d9' },
    epic:      { name: '史诗',   color: '#9b59b6' },
    legendary: { name: '传说',   color: '#f39c12' },
};

// ==================== 属性共鸣（已退役 · Ver 17.2） ====================
/**
 * [Ver 17.2] ELEMENT_RESONANCE_DB —— 属性共鸣已全面取消，保留空对象仅为兼容旧 import / 旧存档字段。
 *
 * 旧机制：3×3 符文盘同属性累计 3/6/9 层 → 激活 Tier1/2/3 共鸣（加属性层数 / 提高倍率）。
 * 现机制：所有非加属性效果都迁到「子弹属性分阶专属强化」（resolveBulletAttrPerks）与
 *        「精炼专精词条」（resolveBulletRefinementAffixes），由子弹自身层数 + 精炼等级驱动；
 *        符文盘只负责词条组合与钉板铭刻，绝不再参与任何属性共鸣计算。
 *
 * 任何仍读取该表的旧代码都会拿到空表，即零加成、零弹窗、零 UI 展示。
 */
const ELEMENT_RESONANCE_DB = Object.freeze({});

// ==================== 钉板符文转化限制 ====================
export const NON_INFUSABLE_PEG_ELEMENTS = Object.freeze(new Set([
    'lightning',
    'overcharge',
    'laser',
    'echo',
    'flying_sword',
    'wind',
    'explosive',
    'rainbow',
]));

export function getPegInfusionBlockReason(element) {
    if (!element) return '该符文没有可铭刻的元素属性';
    if (element === 'lightning') return '闪电符文无法直接铭刻为钉子，请通过冰火融合激发闪电';
    if (element === 'overcharge') return '超载符文无法直接转化钉子，请装配到 3×3 符文盘生效';
    if (element === 'laser') return '激光符文无法直接转化钉子，请装配到 3×3 符文盘生效';
    if (element === 'echo') return '回响符文无法直接转化钉子，请装配到 3×3 符文盘生效';
    if (NON_INFUSABLE_PEG_ELEMENTS.has(element)) return '特殊属性符文无法直接转化为钉子';
    return '';
}

export function isPegInfusableElement(element) {
    return Boolean(element) && !NON_INFUSABLE_PEG_ELEMENTS.has(element);
}

// ==================== 导出 ====================
export { RUNE_DB, RUNEWORD_DB, STAT_DISPLAY, RARITY_DISPLAY, ELEMENT_RESONANCE_DB };
