/**
 * src/data/narrative_fragments.js — [Ver 16.0] 战役叙事数据总库（纯数据模块，无 DOM/Canvas/Game 依赖）
 *
 * 严格对齐：
 * - docs/world_lore_canon.md
 * - docs/design/campaign/01_overall_story_arc_and_npcs.md
 * - docs/design/campaign/02_100f_level_design_and_campaign.md
 *
 * 正典硬约束：
 * - 旧时代自称「晶冕纪」，核心设施/权限门统称「永恒时代」
 * - 主角觉醒固定年龄 24 岁，随身旧时代物件「共鸣音叉晶钥」
 * - 世界绝不重置；ALPHA -> BETA 不可逆退化
 * - 严禁混入姊妹库术语
 */

import { isCampaign100fMode } from '../campaign/campaign_meta_economy.js';
import { CAMPAIGN_TALENTS } from '../campaign/campaign_meta_talents.js';

export const FIRST_LIFE_FORBIDDEN_SPOILER_TERMS = Object.freeze([
    '死过一次', '前世', '上辈子', '第 1 世', '第1世', '轮回', '30% 稳态', '30%',
]);

export const FIRST_LIFE_ZERO_SPOILER_COPY = Object.freeze({
    openingBadge: '余烬边镇',
    opening: '二十四岁这年，晶潮逼近边镇。你握住音叉，听见矿炉深处传来一声轻响。',
    defeat: '音叉的微鸣渐渐远去。你闭上双眼。',
    victory: '门后的震动终于停了。你把音叉收进口袋。',
    devourer: '回音：旧城废料井底的晶兽吞掉了探矿队的仪器。',
    merchant: '维斯帕：这仓门上的锁我认得。给我一根细铁丝。',
    memoryPillar: '回音：击碎记录弹道的晶柱，别让它再复制你的攻击！',
    oldCity: '薇拉：迁徙古道尽头露出了旧城的石阶，路标上的字还能辨认。',
    codex: '薇拉：课本里这个字的收笔……让我把两份笔迹拓下来。',
});

// 两种开门证据均属于战役，不使用标准局的周目数或提示卡已读记录。
export function getCampaignGateEvidence(game) {
    const account = game?.campaignMeta;
    const world = game?.campaignWorldSession;
    const march = game?.campaignMarchEngine?.session;
    const records = [game, account, world, march, account?.worldSave];
    const sources = records.flatMap(record => record ? [record, record.metaGateState] : []);
    const awakenedAfterDeath = sources.some(s => s?.firstDeathOccurred === true || s?.eraIndex >= 2);
    const cognitive = awakenedAfterDeath || sources.some(s => s?.cognitiveGateUnlocked === true);
    // WP-2 旧账本没有累计收入字段。余额或已花印记买下的天赋，都是曾成功刻录的凭据。
    const earnedInWp2 = account && !sources.some(s => s?.totalImprintsEarned != null)
        && (account.metaPhaseImprints > 0 || CAMPAIGN_TALENTS.some(talent =>
            talent.costs.length > 0 && account.ownedLevels?.[talent.id] > 0));
    const carrier = earnedInWp2 || sources.some(s => s?.carrierGateUnlocked === true
        || s?.totalImprintsEarned > 0 || s?.hasInjectedAtRelay === true);
    const carrierNodeTouched = sources.some(s => s?.carrierNodeTouched === true);
    return { cognitive, carrier, carrierNodeTouched, awakenedAfterDeath };
}

export function isFirstLifeZeroSpoilerContext(game) {
    return isCampaign100fMode(game) && !getCampaignGateEvidence(game).cognitive;
}

export const NARRATIVE_ERA_CANON = Object.freeze({
    oldEraSelfName: '晶冕纪',
    gateEraName: '永恒时代',
    awakeningAge: 24,
    keyItemName: '共鸣音叉晶钥',
    alphaBetaIrreversible: true,
    worldResetsOnDeath: false,
});

export const NARRATIVE_ACTS = Object.freeze([
    {
        act: 1,
        id: 'act1_ember_frontier',
        rounds: [1, 20],
        title: '觉醒与余烬边镇',
        ring: 'outer_habitable',
        ringLabel: '外缘低活性宜居边镇',
        bosses: ['ignis', 'glacies'],
        summary: '24 岁觉醒前世操作记忆，在卡斯帕与玛尔塔协助下清除焦化矿带初阶畸变体。',
    },
    {
        act: 2,
        id: 'act2_adaptation_ruins',
        rounds: [21, 40],
        title: '迁徙古道与旧城遗址',
        ring: 'adaptation_city',
        ringLabel: '第一代适应与学习城市废墟',
        bosses: ['mikro', 'devourer'],
        summary: '沿历代迁徙古道深入旧城遗址，直面同型遗骨与「人类反复被设施播种」的铁证。',
    },
    {
        act: 3,
        id: 'act3_alpha_rift',
        rounds: [41, 60],
        title: 'Alpha 裂隙与失控生态',
        ring: 'alpha_frontier',
        ringLabel: '活跃 Alpha 扩张外环',
        bosses: ['viridis', 'tesla'],
        summary: '穿越活跃 Alpha 脉网与雷暴裂谷，延后登记者名单曝光，团队因立场分歧而震荡。',
    },
    {
        act: 4,
        id: 'act4_beta_sanctum',
        rounds: [61, 80],
        title: 'Beta 化石母脉与自修复圣殿',
        ring: 'beta_caldera',
        ringLabel: '中心 Beta 化石盆地与圣殿外环',
        bosses: ['chimera', 'custos'],
        summary: '踏入中心耗尽矿化的白晶盆地与胚体铸床，与昔日安保同僚库斯托斯在门阶决战。',
    },
    {
        act: 5,
        id: 'act5_gate_of_eternity',
        rounds: [81, 100],
        title: '永恒时代之门与首席之抉择',
        ring: 'eternal_core',
        ringLabel: '永恒时代核心地下实验室',
        bosses: ['ouroboros', 'arche'],
        summary: '开启永恒时代之门直面「零号残响·阿刻」，以今世灵魂裁决人类与晶石的终局。',
    },
]);

export const NARRATIVE_NPCS = Object.freeze([
    {
        id: 'lira',
        name: '回音',
        enName: 'Lira',
        title: '晶钥伴侣固件',
        oldRole: '音叉晶钥内置「一号实验体辅助声学/日志模块」',
        currentRole: '失声者的代译者与跨世观测记录者',
        faction: '共鸣音叉晶钥',
        accentColor: '#38bdf8',
        bgColor: '#0c1824',
        clueId: null,
        summary: '从冷冰冰的日志固件逐渐长出自我判断，替无法发声的主角向世界传达意志。',
    },
    {
        id: 'vesper',
        name: '维斯帕',
        enName: 'Vesper',
        title: '神秘炼金商',
        oldRole: '设施工程与物质分馏负责人',
        currentRole: '游走工坊与城邦的黑市走私者',
        faction: '自由行商',
        accentColor: '#c084fc',
        bgColor: '#1a1026',
        clueId: 'vesper_code',
        clueLabel: '维斯帕密道暗号',
        summary: '天生能听出暗墙后的旧时代封存匣锁芯，常年盗掘自己上辈子造的军规货仓。',
    },
    {
        id: 'caspar',
        name: '卡斯帕',
        enName: 'Caspar',
        title: '工坊守炉人',
        oldRole: '材料与能源工艺副总工',
        currentRole: '炼金工坊三仪殿独眼老匠师',
        faction: '炼金行会边缘',
        accentColor: '#fb923c',
        bgColor: '#1e130d',
        clueId: 'caspar_plate',
        clueLabel: '卡斯帕热循环铭牌',
        summary: '右手比大脑更快完成泄压微调，每回合为主角免费生起一炉炭火并藏有首炼稳压安瓿。',
    },
    {
        id: 'vera',
        name: '薇拉',
        enName: 'Vera',
        title: '残响记录者',
        oldRole: '文明规划与「适应城市」首席教育官',
        currentRole: '遗文院首席抄本学者与遗址考据人',
        faction: '遗文院',
        accentColor: '#67e8f9',
        bgColor: '#0e1821',
        clueId: 'vera_codex',
        clueLabel: '薇拉适应城全本',
        summary: '最初用错误的中世纪考据辨认旧物，直到在废墟摸到刻着自己笔迹的启蒙课本。',
    },
    {
        id: 'marta',
        name: '玛尔塔',
        enName: 'Marta',
        title: '净晶医官',
        oldRole: '永生实验伦理审查官兼医疗首席',
        currentRole: '晶灾猎团随队药剂师与战地医官',
        faction: '晶灾猎团',
        accentColor: '#4ade80',
        bgColor: '#0d1b14',
        clueId: 'marta_report',
        clueLabel: '玛尔塔一号缺陷医疗单',
        summary: '当年唯一在伦理听证会投下反对票的人，生理性反感活体 Alpha，专精琉璃碎晶药剂。',
    },
    {
        id: 'custos',
        name: '库斯托斯',
        enName: 'Custos',
        title: '圣殿执政官',
        oldRole: '核心设施安保权限与灾害防控负责人',
        currentRole: '晶辉教团大执政官兼门誓守卫统领',
        faction: '晶辉教团',
        accentColor: '#f59e0b',
        bgColor: '#1a150b',
        clueId: 'custos_override',
        clueLabel: '库斯托斯安保副钥',
        summary: '被圣殿碎片广播扭曲成冷酷门卫，唯有见识零号残响失控证据后才会交出最高副钥。',
    },
]);

// 音叉旁的行军手记。只记能看见、听见或向当事人打听到的事，不抄录身份档案。
export const FIRST_LIFE_TRUTH_BOOK_COPY = Object.freeze({
    truth_npc_lira: {
        title: '回音 · 音叉里的声音',
        content: '矿炉起振时，胸前的音叉会应一声。你说不出话，回音就替你把警告喊给守炉人听。',
    },
    truth_npc_vesper: {
        title: '维斯帕 · 行商',
        content: '维斯帕沿商路收旧零件。他挑封存匣从不看漆印，只用指节敲一敲，听里面的锁簧还响不响。',
    },
    truth_npc_caspar: {
        title: '卡斯帕 · 工坊守炉人',
        content: '边镇的炉火归卡斯帕照看。听见泄压阀打颤，他腾不出手也会用靴跟踢开风门。',
    },
    truth_npc_vera: {
        title: '薇拉 · 遗文院抄本学者',
        content: '薇拉把薄纸压在残碑上做拓片。少了一笔的地名她会留空，要等下一块路碑来对。',
    },
    truth_npc_marta: {
        title: '玛尔塔 · 随队医官',
        content: '玛尔塔给矿工包扎晶棘划开的伤口。她只收敲碎后不再发热的晶粉，活晶一律留在药箱外。',
    },
    truth_npc_custos: {
        title: '库斯托斯 · 圣殿守卫统领',
        content: '库斯托斯驻守圣殿石阶。两侧锁柱一亮，他便示意卫兵落闸，连教团自己的车队也得停下。',
    },
    truth_act_1: {
        title: '第 1 幕 · 余烬边镇',
        content: '二十四岁这年，矿带的晶潮逼近边镇。卡斯帕点起工坊的炉火，玛尔塔正把伤员从矿道口往外抬。',
    },
    truth_act_2: {
        title: '第 2 幕 · 迁徙古道',
        content: '旧车辙沿着河谷通往断墙。薇拉在两块路碑上拓到了同一个地名，可以据此寻找进城的路。',
    },
    truth_act_3: {
        title: '第 3 幕 · Alpha 裂隙',
        content: '雨还没落，裂谷横贯两岸的晶脉就接连亮了起来。队伍停在石坡背风处，等雷声过去再渡。',
    },
    truth_act_4: {
        title: '第 4 幕 · 白晶盆地',
        content: '白晶在靴底碎成干粉，不再像外环的活晶那样发热。穿过盆地，就能望见圣殿门阶上的两根锁柱。',
    },
    truth_act_5: {
        title: '第 5 幕 · 永恒时代之门',
        content: '圣殿深处的门上刻着「永恒时代」。隔着门板能听见敲击声，你手里的音叉也在跟着响。',
    },
    truth_boss_arche: {
        title: '零号残响·阿刻（R100）',
        tags: ['终局首领', '锁柱', '输能脉网'],
        content: '① 生命从满值降到 65% 时，两根锁柱护住晶壳。\n② 生命从 65% 降到三成时，切断双脉可令目标受到 1.45 倍伤害。\n③ 生命剩三成以下时，击碎记录弹道的晶柱，可回满 SP 并触发共鸣爆发。',
    },
});

export const OPENING_FLASHBACKS = Object.freeze({
    cycle1: '二十四岁生日夜，胸前音叉突然发烫——你记起自己死过一次。',
    cycle2to4: '镇子换了模样，山脊的晶棘却更近了。这不是时间倒流。',
    cycle5plus: '喉咙依旧发不出声音，可手指还记得每一道分馏轮的倾角。',
    seenAct2Bones: '旧城墙角那具二十四岁的骨头，仍在替你盯着内陆。',
    postClearCycle: '门后的声音还在等你回去覆盖——这一次，带齐所有人。',
});

export const BOSS_PRE_BATTLE_QUOTES = Object.freeze({
    ignis: {
        first: ['回音：边镇矿炉被游离 Alpha 接管了！', '高温流彩盾怕穿甲与烈焰过载——砸穿它！'],
        repeat: ['回音：熟悉的炉火波形……上次也是这样在焦矿前起手。', '穿透破盾、烈焰叠压，冰霜能随时为炉心泄压！'],
    },
    glacies: {
        first: ['回音：失事旧时代低温仓在山口碎裂了。', '它在用霜缝粘合残骸——用极寒或穿透斩断连线！'],
        repeat: ['回音：风雪里还是那堆你上世砌下的路标石。', '穿透斩缝、极寒跳缝，别让它把外围残骸全缝起来！'],
    },
    mikro: {
        first: ['回音：适应城生物教具失控，正在自我复制。', '别让复制体成群结网，用雷链与散射一并清零！'],
        repeat: ['回音：培养翼的生物样本又在成倍分裂了。', '雷链与散射清分身，火毒能无伤灭活废培养仓！'],
    },
    devourer: {
        first: ['回音：旧城废料井底的晶兽吞掉了前世遗物。', '趁它把整场咽下前，用弹射或聚焦激光撑破胃域！'],
        repeat: ['回音：深井胃域正在蓄积能量。', '弹射与激光切入破防，给养料下毒还能反噬它自己！'],
    },
    viridis: {
        first: ['玛尔塔：那就是吃光三代农田的活体孢株！', '孢甲越治越厚——用烈火与剧毒烧断它的共生脉！'],
        repeat: ['玛尔塔：活体 Alpha 根瘤又长起来了。', '烈火焦土配剧毒蚀盾，先断后方汲能脉网更稳！'],
    },
    tesla: {
        first: ['回音：警告！高能 Alpha 输能干脉正在放电！', '残影随雷暴换位，以冰霜定身、弹射锁真身！'],
        repeat: ['回音：就是这片高压网曾接通过你的记忆回路。', '小心别用纯雷电喂肥导体，用冰霜与弹射反制！'],
    },
    chimera: {
        first: ['维斯帕：圣殿废液池把冷热炉胆融成怪物了！', '它靠吞噬冰火养料叠盾——用剧毒与激光剖开核心！'],
        repeat: ['维斯帕：冷热双温阀又在乱吐废料了。', '剧毒解冻伤与激光剖核最稳，别直接硬喂双温！'],
    },
    custos: {
        first: ['库斯托斯：中世纪的泥腿子不配触碰永恒之门！', '库斯托斯：只要圣殿不灭，人类就绝不会断种！'],
        repeat: ['库斯托斯：又是你，带着一号晶钥的残响？', '回音：用匹配属性反转两侧权限锁柱，能立刻清零他的护盾！'],
    },
    ouroboros: {
        first: ['设施广播：文明未达晶冕纪标准，启动清除协议。', '回音：六相轮转闭环已开——紧盯当前破绽切阵！'],
        repeat: ['设施广播：检测到重复访问者，提升自修复频率。', '回音：用三槽互补与棱镜全谱切碎它的六相附体！'],
    },
    arche: {
        first: ['零号残响：哑巴胚体，把我的身体还回来。', '回音：别听它的！用你这一世的弹道击碎覆盖协议！'],
        repeat: ['零号残响：你竟敢再次推开零号共振室？', '回音：锁柱、断脉、碎晶柱——这一世的意志由你亲手写下！'],
    },
});

export const WORKSHOP_NPC_WHISPERS = Object.freeze({
    caspar: {
        1: '卡斯帕：炉火替你生好了，别砸碎我的老铁砧。',
        2: '卡斯帕：老城掘出的热铭牌，手怎么比脑子还熟？',
        3: '卡斯帕：外环Alpha气浪太冲，淬火时盯紧风口。',
        4: '卡斯帕：圣殿白晶冷得邪门，可这炉温压得住。',
        5: '卡斯帕：不管门后是谁，这几颗弹珠够砸开大门了！',
    },
    vesper: {
        1: '维斯帕：哑巴行家？算赊账，活过明晚再聊价钱。',
        2: '维斯帕：别问货哪来的——教团瞎子当它神泪呢。',
        3: '维斯帕：合着我偷了一辈子，全在搬自己上辈子的仓。',
        4: '维斯帕：圣殿货运暗道摸清了，挑件顺手的带上。',
        5: '维斯帕：最后一票黑市清仓——把门里那老古董拆了！',
    },
    marta: {
        default: '玛尔塔：碎掉的晶粉才听话。别信活体 Alpha。',
        chaos_pact: '玛尔塔：把稳压器全拆了？你跟那些疯子首席真像。',
    },
});

export const PAST_LIFE_ANNOTATIONS = Object.freeze({
    relics: {
        smuggler_bag: {
            l1: '维斯帕总能撬开自己上辈子的锁。',
            l2: '第 7 世批注：他坚称这是从古墓摸的，可锁芯校准纹和他左手老茧完美吻合。',
        },
        sage_box: {
            l1: '玛尔塔宁可磨成粉，也不信活晶。',
            l2: '第 9 世批注：只有碾碎封入琉璃瓶的晶剂，才能让她那双发抖的医官手稳下来。',
        },
        chaos_pact: {
            l1: '拆掉稳压器——就像晶冕纪末年那样。',
            l2: '第 11 世批注：伤害翻倍的代价是放弃研磨控制。旧文明当年也是这么选的。',
        },
        greed_wheel: {
            l1: '烧毁限流器后的旧时代连发继电器。',
            l2: '第 6 世批注：75% 续射听起来像神迹，停转的那一拍才叫人想起物理定律。',
        },
        doomsday_clock: {
            l1: '每跳五拍，就把毁灭提前一格。',
            l2: '第 12 世批注：残损的设施倒计时引信，原用于测算文明跌破存续线的剩余年数。',
        },
        attribute_protocol: {
            l1: '四频齐鸣，旧主板才会亮起全功率。',
            l2: '第 8 世批注：中世纪工匠以为这是元素玄学，其实只是晶冕纪多通道编译器。',
        },
    },
    refinedForms: {
        wind: {
            l1: '四枚风锚织网，宛如微型晶脉拓扑。',
            l2: '精炼手记：第一次在弹珠里压出可控的微观自组织几何阵，炉温差点融了铁砧。',
        },
        sword: {
            l1: '声学穿甲晶枪，能斩断低温霜缝。',
            l2: '精炼手记：把压电震荡聚焦成一线晶刃，正好沿着旧时代机械接缝直切进去。',
        },
        cluster: {
            l1: '受控分裂子晶，像缩微的培养细胞潮。',
            l2: '精炼手记：每一次弹道分裂都像适应城残片里的增殖模型，只是这一次听命于我。',
        },
        solar: {
            l1: '微型热压炉心，在撞击点点燃焦土。',
            l2: '精炼手记：与卡斯帕熔炉同源的高温谐振，足以把厚重孢甲和归档外壳一并烧穿。',
        },
        permafrost: {
            l1: '把低温运输仓的余寒封进弹芯。',
            l2: '精炼手记：不仅能冻住狂暴雷电的脉冲，还能让自修复屏障暂停运转一回合。',
        },
        tesla: {
            l1: '驯服 Alpha 输能干脉的一缕电弧。',
            l2: '精炼手记：在无数次被裂隙雷暴劈碎之后，我终于学会怎么把电链塞回炮膛。',
        },
        plague: {
            l1: '玛尔塔式悬浮毒晶，专克自愈与活甲。',
            l2: '精炼手记：将 Beta 毒粉封进薄壁晶壳，破碎时连最顽固的共生根脉都会枯萎。',
        },
        prism: {
            l1: '把失控能量逼成一道听话的彩光。',
            l2: '精炼手记：绝不能掺入散射杂质——让多元素在核心内互咬，比任何神罚都精准。',
        },
    },
});

export const ENDING_DEFINITIONS = Object.freeze([
    {
        id: 'ending_a_dawn',
        code: 'A',
        title: '结局 A · 断环与晨曦',
        tag: '终止循环线',
        advocate: '玛尔塔',
        summary: '毁掉自修复核心与胚体铸床，超载吸能阵列使外环 Alpha 全面退化为惰性 Beta。',
        epilogue: '人类永远失去了永生保险，只剩有限的一世肉身；但从此再无晶灾收割。',
        badge: '晨曦纪年',
    },
    {
        id: 'ending_b_watcher',
        code: 'B',
        title: '结局 B · 无声守望者',
        tag: '延续 / 封存线',
        advocate: '库斯托斯',
        summary: '保留重生设施作为物种火种，下调外环扩散阈值并重闭永恒之门，转入无尽观测。',
        epilogue: '主角带着音叉晶钥重归人海，随时可继续踏入 R101+ 无尽深层演习。',
        badge: '门扉守望',
        unlocksEndless: true,
    },
    {
        id: 'ending_c_rewrite',
        code: 'C',
        title: '结局 C · 重写共鸣协议',
        tag: '多周目真结局',
        advocate: '回音 & 薇拉',
        summary: '二周目+集齐五位锚点证据，抹除人格覆盖协议，将 Alpha 网络改写为开放记忆网。',
        epilogue: '失声的主角微微颔首，拥有独立意识的「回音」替他念出了新纪元第一行日志。',
        badge: '开放共鸣',
        requiresCycle2AndAllClues: true,
    },
]);

export const OBSERVATION_LOG_TEMPLATES = Object.freeze({
    act1Defeat: '胚体心跳中断；30% 稳态 Beta 碎晶已封入暗匣，待下一次 24 岁唤醒。',
    act2Defeat: '倒在适应旧城碑林前；你在废墟刻下的坐标将在下一轮文明中依然可见。',
    act3Defeat: '输能干脉反噬致死；失控网络忠实录下了你最后三秒的弹道记忆。',
    act4Defeat: '圣殿门誓防线合拢；库斯托斯拾起你的音叉端详良久，随后扔回废土。',
    act5Defeat: '覆盖协议被勉强阻断，但本世躯壳耗尽；回音已将门内波形加密留存。',
    ending_a_dawn: '自修复核心已离线，Alpha 外环全面退化。人类自此只有一次生命。',
    ending_b_watcher: '火种留存，真相暂封。R101+ 无尽深层演习通道已向下一世开放。',
    ending_c_rewrite: '覆盖协议已抹除，开放记忆网接通适应城。早安，不再沉默的世界。',
});

export function createDefaultNarrativeProgress() {
    return {
        runCount: 0,
        highestActCleared: 0,
        highestCampaignRound: 0,
        unlockedEndings: [],
        seenTerrains: [],
        defeatedBosses: [],
        anchorClues: {
            vesper_code: false,
            caspar_plate: false,
            vera_codex: false,
            marta_report: false,
            custos_override: false,
        },
        liraAwakened: false,
    };
}

export function getActForRound(round = 1) {
    const r = Math.max(1, Math.floor(Number(round) || 1));
    for (const act of NARRATIVE_ACTS) {
        if (r >= act.rounds[0] && r <= act.rounds[1]) return act;
    }
    return NARRATIVE_ACTS[NARRATIVE_ACTS.length - 1];
}

export function hasAllFiveAnchorClues(progress) {
    const clues = progress?.anchorClues;
    if (!clues || typeof clues !== 'object') return false;
    return Boolean(
        clues.vesper_code
        && clues.caspar_plate
        && clues.vera_codex
        && clues.marta_report
        && clues.custos_override
    );
}

export function formatObservationLog(progress = {}, snapshot = {}, game = snapshot) {
    if (isFirstLifeZeroSpoilerContext(game)) {
        return snapshot.endingId || snapshot.isCampaignR100Victory || snapshot.victory
            ? FIRST_LIFE_ZERO_SPOILER_COPY.victory : FIRST_LIFE_ZERO_SPOILER_COPY.defeat;
    }
    const runNum = Math.max(1, Math.floor(Number(progress?.runCount) || 1));
    const padded = String(runNum).padStart(3, '0');
    const round = Math.max(1, Math.floor(Number(snapshot?.round) || 1));
    const act = getActForRound(round);
    const placeMap = {
        1: '余烬边镇',
        2: '适应旧城',
        3: 'Alpha 裂隙',
        4: '圣殿外阶',
        5: '零号共振室',
    };
    const place = placeMap[act.act] || '余烬边镇';
    const endingId = snapshot?.endingId;
    if (endingId && OBSERVATION_LOG_TEMPLATES[endingId]) {
        const prefix = endingId === 'ending_c_rewrite'
            ? `[新纪元日志 #${padded} · 回音署]`
            : `[终末观测 #${padded} · R${round} · ${place}]`;
        return `${prefix} ${OBSERVATION_LOG_TEMPLATES[endingId]}`;
    }
    const key = `act${act.act}Defeat`;
    if (act.act === 1 && isCampaign100fMode(game)) {
        return `[边镇记录 · R${round}] 音叉记录了防线失守前最后的波形。`;
    }
    return `[观测 #${padded} · R${round} · ${place}] ${OBSERVATION_LOG_TEMPLATES[key] || OBSERVATION_LOG_TEMPLATES.act1Defeat}`;
}
