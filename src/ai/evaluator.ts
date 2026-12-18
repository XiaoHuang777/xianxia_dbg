// 基于 VU 价值锚点与场面态势的启发式 AI 动作评分模型（src/ai/evaluator.ts，处于 L3 智能决策层）。
// 设计约束：AI 仅读取防透视裁剪后的 PlayerView（绝不偷看他人暗手牌或未翻牌库顺序），
// 并严格在引擎输出的 legalActions 集合中打分择优，同时服务于单机对手、掉线托管与千局蒙特卡洛模拟。
//
// 核心估值单位约定（1 VU = 1 灵气 = 1 灵力 ≈ 0.5 灵石）：
// - 突破一阶境界基础分 +120 ~ +260（随境界攀升递增，冲刺元婴渡劫最高优先级）；
// - 采集缺失属性灵草 +38 ~ +55（凑齐三色破境硬门槛时额外叠加破境紧迫度权重）；
// - 斩杀匹配本流派转职材料的妖兽 +45 ~ +75，废牌精简净化 +22 ~ +35，零收益空转动作严控 <= 0。
//
// v0.3.0 四档难度梯度（easy / normal / hard / tribulation）与新机制博弈估值契约：
// 1. 难度行为区分度（零作弊、纯靠估值视野深度与扰动幅度拉开梯度）：
//    - `easy`（初窥门径）：附加适度评分温度抖动，降低主动杀人夺宝与围猎护道者的侵略性，给新手留出从容构筑与体验奇遇的空间；
//    - `normal`（江湖历练）：标准 VU 价值评估，兼顾采草冲关、猎妖转职与高性价比坊市竞拍；
//    - `hard` / `tribulation`（大荒争锋 / 九天劫数）：零失误贪心算路，当侦测到场上任何对手挂上 `tribulationPending` 元婴护道标记时，
//      大幅拉高靠近该对手并发起主动 PVP 决斗的权重（迫使其破财逃脱中断渡劫），同时精准利用主动烧草省灵力买核心高费牌！
// 2. 宗门遁令（USE_ESCAPE_TOKEN）与补令走位估值：
//    - 当被夺取高价值外圈重宝、自身正处残血（`daoBase === 1`）或装备了 100% 必成的《虚空挪移令》时，AI 优先捏碎遁令免战保牌；
//    - 唯独当 AI 自身正处于 `tribulationPending` 元婴护道期且胜算占优时，会拒绝捏碎遁令（因遁令移位会自断元婴渡劫！）而选择正面迎敌；
//    - 当身处山门格（O-1/O-4/O-7/O-10）且 `escapeTokens === 0`、道基受损时，赋予 1 步退入宗门补令休整正向防身加分。

import { loadGameDatabase } from '../data/loader';
import {
  computeBreakthroughRequirement,
  computeTribulationTargetScore,
  getMonsterManaCost,
} from '../engine';
import type { GameAction } from '../shared/actions';
import type {
  AiProfileId,
  CardConfig,
  PlayerProjectedState,
  PlayerView,
  TrophyMaterial,
} from '../shared/types';

/** 四种差异化 AI 策略人格对核心行动维度的偏好乘数（对应单机不同风格对手与蒙特卡洛多流派生态） */
interface ProfileWeights {
  breakthrough: number;
  herb: number;
  slay: number;
  pvp: number;
  economy: number;
  thinDeck: number;
}

const PROFILE_WEIGHTS: Record<AiProfileId, ProfileWeights> = {
  // 求道破境型：优先抢占灵草、精简废牌、全速冲刺九阶与元婴雷劫，非必要不恋战
  ascension: { breakthrough: 1.35, herb: 1.4, slay: 1.0, pvp: 0.75, economy: 1.0, thinDeck: 1.35 },
  // 杀伐夺宝型：积极购买战斗法宝，高频率发起外圈主动进攻、场外截胡夺宝与护道者猎杀
  aggressor: { breakthrough: 1.0, herb: 1.0, slay: 1.2, pvp: 1.45, economy: 0.95, thinDeck: 1.0 },
  // 丹宝经营型：侧重常驻资源法宝、灵石积累与坊市稀有仙丹竞拍，靠中后期高经济爆发反超
  alchemist: { breakthrough: 1.1, herb: 1.15, slay: 0.95, pvp: 0.8, economy: 1.4, thinDeck: 1.15 },
  // 猎妖转职型：优先猎杀匹配本流派核心材料的妖兽，极速解锁 Lv2 与 Lv3 双分支神通成型
  collector: { breakthrough: 1.05, herb: 1.05, slay: 1.45, pvp: 1.1, economy: 1.1, thinDeck: 1.0 },
};

/**
 * 估算玩家静态面板战力期望（不含掷骰，双方平均 2D6=7 在做战力差比较时自然抵消）。
 * 计算涵盖：
 * - 流派当前层级基础战力（Lv1 / Lv2 / Lv3-A / Lv3-B）；
 * - 境界刻度固定加成（realmIndex 0..8）；
 * - 面前常驻战斗法宝的 passiveCombat，及作为防守方时的 passiveDefense；
 * - 体修常驻防守 +1、元婴护道期防守 -1、多宝天君每件法宝 +1；
 * - 不灭武神（体修 Lv3-A）因每颗骰子 <3 视为 3，单颗期望由 3.5 升至 (3+3+3+4+5+6)/6 = 4.0，双骰净增约 +1.0~1.3。
 */
function estimateStaticCombatPower(player: PlayerProjectedState, isDefender: boolean): number {
  const db = loadGameDatabase();
  const lin = db.lineageById[player.lineageId];
  const tier =
    player.lineageLevel === 1
      ? lin.lv1
      : player.lineageLevel === 2
        ? lin.lv2
        : player.lineageBranch === 'B'
          ? lin.lv3B
          : lin.lv3A;

  let power = tier.combat + db.realms[player.realmIndex].pvpBonus;
  for (const eq of player.treasures) {
    // 对手暗藏在纳戒中的未亮明战斗法宝（hidden_treasure）按平均 +1.8 威胁期望估算，严格遵守零透视公平原则
    if (eq.cardId === 'hidden_treasure') {
      power += 1.8;
      continue;
    }
    const t = db.cardById[eq.cardId]?.treasure;
    if (!t) continue;
    power += t.passiveCombat + (isDefender ? t.passiveDefense : 0);
  }
  if (isDefender && player.lineageId === 'ti') power += 1;
  if (isDefender && player.tribulationPending) power -= 1;
  if (player.lineageId === 'qi' && player.lineageLevel === 3 && player.lineageBranch === 'A') {
    power += player.treasures.length;
  }
  if (player.lineageId === 'ti' && player.lineageLevel === 3 && player.lineageBranch === 'A') {
    // 不灭武神骰子保底 3 点，2D6 期望约比常人高 +1.3
    power += 1.3;
  }
  return power;
}

/**
 * 计算玩家当前大境界距离下一次瓶颈（破筑基/破结丹/引元婴劫）还缺多少株灵草。
 * 数据样例：练气期(0..2)目标 1 草，筑基期(3..5)目标 2 草，结丹期(6..8)目标 3 草；
 * 九转丹圣（丹修 Lv3-A）享受跨大境灵草 -1（保底 1），故筑基期仅需备 1 草、结丹期仅需备 2 草。
 */
function getNeededHerbsForNextBottleneck(player: PlayerProjectedState): number {
  const db = loadGameDatabase();
  // 在 21 阶七大境曲线中向前扫描下一个跨大境瓶颈（isBottleneck=true）所需的灵草数
  let targetHerbs = 1;
  for (let i = player.realmIndex; i < db.realms.length; i++) {
    if (db.realms[i].isBottleneck && db.realms[i].nextCostHerbs > 0) {
      targetHerbs = db.realms[i].nextCostHerbs;
      break;
    }
  }
  const danDiscount =
    player.lineageId === 'dan' && player.lineageLevel === 3 && player.lineageBranch === 'A' ? 1 : 0;
  const effectiveTarget = Math.max(1, targetHerbs - danDiscount);
  return Math.max(0, effectiveTarget - player.herbs);
}

/**
 * 获取玩家下一级功法晋升/转职所需的核心材料集合（用于引导 AI 在外圈优先猎杀对应产出的妖兽）。
 * 数据样例：Lv1 剑修 -> Set{'xuantie'}；Lv2 剑修（可走诛仙剑狂或御剑谪仙） -> Set{'xuantie', 'lingyun'}。
 */
function getWantedMaterials(player: PlayerProjectedState): Set<TrophyMaterial> {
  const db = loadGameDatabase();
  if (player.lineageLevel >= 3) return new Set();
  const lin = db.lineageById[player.lineageId];
  const mats: TrophyMaterial[] =
    player.lineageLevel === 1
      ? lin.lv2.reqMaterials
      : [...lin.lv3A.reqMaterials, ...lin.lv3B.reqMaterials];
  return new Set(mats);
}

/**
 * 基于 VU（Value Unit）锚点评估购入或拍得一张卡牌对当前玩家的长期构筑价值。
 * 价值公式背景（见 docs/game-data-spec.md）：
 * - 1 灵力 = 1.0 VU | 1 法力 = 1.1 VU | 1 灵石 = 1.8 VU | 抽 1 牌 = 1.5 VU | 放逐 1 废牌 = 2.2 VU；
 * - 常驻循环法宝按单回合被动产出 × 2.5~3.2 折算跨回合复利价值；
 * - 坊市拍卖卡因成交后直接置于个人牌库顶（下回合 100% 立即上手无需等待洗牌周期），赋予更高基础系数；
 * - 牌组厚度动态负反馈：当总牌数 >=15 张时，购入 2 费低阶非删牌法术会降低核心卡上手率，主动扣减 8 分防牌库臃肿。
 */
function evaluateCardAcquisitionValue(
  cardCfg: CardConfig,
  player: PlayerProjectedState,
  weights: ProfileWeights,
): number {
  if (cardCfg.isBasic) return -10;

  const totalDeckSize =
    player.handCount + player.deckCount + player.discard.length + player.treasures.length;

  let score = cardCfg.cost * 2.4;
  if (cardCfg.deckSource === 'auction') {
    score = cardCfg.cost * 4.2;
  }

  if (cardCfg.category === 'treasure' && cardCfg.treasure) {
    const t = cardCfg.treasure;
    score +=
      (t.passiveQi * 3.0 + t.passiveMana * 2.6 + t.passiveMove * 3.2) * weights.economy +
      (t.passiveCombat * 2.5 + t.passiveDefense * 1.8) * weights.pvp +
      t.passiveTribulation * 2.0 * weights.breakthrough +
      t.onEquipHerbs * 5.0 * weights.herb;
    if (player.lineageId === 'qi') score += 3.5;
  } else {
    // 牌库已较臃肿（>=15 张）时抑制购入 2 费低阶过渡牌，防止稀释高阶核心卡抽率
    if (totalDeckSize >= 15 && cardCfg.cost <= 2 && cardCfg.id !== 'in_xisui') {
      score -= 8;
    }
    if (cardCfg.id === 'in_xisui' || cardCfg.id === 'out_tuotai') {
      score += 5.5 * weights.thinDeck;
    }
  }

  // 破境仙丹与宗门遁令卡按 21 阶七大境所处区间精准匹配价值
  if (cardCfg.id === 'auc_zhujidan' && player.realmIndex <= 5) score += 9 * weights.breakthrough;
  if (cardCfg.id === 'auc_jiedandan' && player.realmIndex <= 11) score += 11 * weights.breakthrough;
  if (cardCfg.id === 'auc_poyingdan' && player.realmIndex >= 8) score += 13 * weights.breakthrough;
  if (cardCfg.id === 'in_jinchan') score += player.escapeTokens === 0 ? 4.5 : 2.2;
  if (cardCfg.id === 'out_xukong') score += player.escapeTokens === 0 ? 6.0 : 3.5;

  return score;
}

/**
 * 为单条合法动作打分，分值最高者即为 AI 本步决策（核心行动优先级金字塔）：
 * 1. 最高优（115~200 分）：功法升级转职、元婴引劫与九阶破境、已破境后单吃仙丹白升小阶、东皇残钟保送渡劫；
 * 2. 次高优（88~112 分）：狙击正在元婴护道或仅剩 1 道基的残血对手、按最优增效顺序打光 0 费手牌与装备法宝；
 * 3. 中段（40~85 分）：流派主动神通、外圈猎杀匹配转职材料的妖兽、购入高 VU 进阶法术与法宝；
 * 4. 兜底（1 分）：无可增益操作时执行 END_TURN 推进回合，绝不空转。
 */
export function scoreLegalAction(
  view: PlayerView,
  player: PlayerProjectedState,
  action: GameAction,
  profile: AiProfileId,
): number {
  const db = loadGameDatabase();
  const weights = PROFILE_WEIGHTS[profile];
  const hand = player.hand ?? [];

  switch (action.type) {
    case 'MOVE': {
      // v0.3.0 移动选格策略（适配独立宗门原地闭关、单步进出山门补遁令、以及外圈每大轮动态刷新 4 奇遇 + 3 灵草）：
      // 1. 第 1 回合倾向留在内圈原地闭关买 1 张宗门过渡牌，第 2 回合起果断走 1 步出山门闯大荒；
      // 2. 在外圈唯有残血（daoBase === 1）且失去宗门遁令（escapeTokens === 0）时才考虑从山门退入内圈补令避祸，其余时刻不盲目回宗亏节奏；
      // 3. 动态追踪 view.nodeHerbs 与 view.nodeEncounters 抢夺当轮刷出的明置灵草与奇遇迷雾。
      const dest = db.mapById[action.targetNodeId];
      const difficulty = view.aiDifficulty ?? 'normal';
      const hardBoost = difficulty === 'hard' || difficulty === 'tribulation' ? 1.25 : 1.0;
      let score = 0;

      if (dest.ring === 'outer') {
        score += 14;
      } else if (player.nodeId === dest.id) {
        // 宗门原地闭关：仅首回合尚未购牌发育时推荐闭关 1 次，第 2 回合起尽快出山
        score += view.round === 1 ? 18 : 2;
      } else {
        // 从外圈山门退回内圈宗门：仅当无遁令且残血避险时赋予正收益，否则抑制回宗拖慢破境
        score += player.escapeTokens === 0 && player.daoBase <= 1 ? 22 : -8;
      }

      const needHerbs = getNeededHerbsForNextBottleneck(player);
      if ((view.nodeHerbs[dest.id] ?? 0) > 0) {
        score += (needHerbs > 0 ? 26 : 14) * Math.max(1.05, weights.herb) * hardBoost;
      }
      if (view.nodeEncounters?.[dest.id] || dest.type === 'encounter') {
        score += (player.lineageId === 'zhen' ? 17 : 12.5) * weights.economy;
      }
      if (dest.type === 'market' && player.stones >= 2) {
        score += 7.5 * weights.economy;
      }
      const drop = view.groundDrops[dest.id];
      if (drop) {
        score += drop.stones * 3 + drop.herbs * 6;
      }

      // 杀伐型、困难难度或场上有人正在元婴护道/高境界悬赏领跑时，主动贴近目标准备狙击
      for (const other of view.players) {
        if (!other.alive || other.id === player.id) continue;
        const dist =
          dest.ring === 'outer' && db.mapById[other.nodeId].ring === 'outer'
            ? Math.min(
                Math.abs((dest.order ?? 0) - (db.mapById[other.nodeId].order ?? 0)),
                12 - Math.abs((dest.order ?? 0) - (db.mapById[other.nodeId].order ?? 0)),
              )
            : 99;
        if (dist <= 1 && other.tribulationPending && difficulty !== 'easy') {
          score += 28 * hardBoost;
        } else if (dist <= 1 && profile === 'aggressor' && difficulty !== 'easy') {
          const advantage =
            estimateStaticCombatPower(player, false) - estimateStaticCombatPower(other, true);
          if (advantage >= 1.5) score += 9 + Math.max(0, other.realmIndex - player.realmIndex) * 2;
        }
      }
      return score;
    }

    case 'PLAY_CARD': {
      const card = hand.find((c) => c.instanceId === action.instanceId);
      if (!card) return 0;
      const cfg = db.cardById[card.cardId];
      // 优先装备法宝（使器修本命卡淬器火种吃满法力加成），剑修本命卡养剑术最先打出吃满灵力加成
      if (card.cardId === 'sig_jian') return 98;
      if (cfg.category === 'treasure') return 95;
      if (card.cardId === 'out_zhanyao') {
        // 斩妖剑气现已全回合持续生效（先打拿 3 法力再斩妖同样即时领灵石），场上有妖兽可借此凑够法力讨伐时优先打出
        const canSlayWithBoost = view.outerRow.some((c) => {
          const mCfg = db.cardById[c.cardId];
          if (mCfg.category !== 'monster') return false;
          const mCost = getMonsterManaCost(player, c.cardId, view);
          return player.mana + 3 >= mCost;
        });
        return canSlayWithBoost ? 94 : 88;
      }
      return 90;
    }

    case 'UNEQUIP_CYCLE_TREASURE': {
      // 防死循环铁律：仅当槽位已满，且手牌中有高价值新法宝急需腾位装备时才允许卸下旧循环法宝
      const cap = db.realms[player.realmIndex].treasureCap + (player.lineageId === 'qi' ? 1 : 0);
      if (player.treasures.length < cap) return -1000;
      const eq = player.treasures.find((t) => t.instanceId === action.instanceId);
      if (!eq) return -1000;
      const eqVal = evaluateCardAcquisitionValue(db.cardById[eq.cardId], player, weights);
      const bestHandTreasureVal = hand
        .map((c) => db.cardById[c.cardId])
        .filter((cfg) => cfg.category === 'treasure')
        .reduce((max, cfg) => Math.max(max, evaluateCardAcquisitionValue(cfg, player, weights)), -999);
      return bestHandTreasureVal > eqVal + 3 ? 60 + (bestHandTreasureVal - eqVal) : -1000;
    }

    case 'ACTIVATE_TREASURE': {
      // 主阶段法宝主动激发评估：
      // - 破境仙丹（筑基丹/结金丹）在跨越对应大境界后单吃可白拿 +1 小阶，优先级高于一切常规出牌（120 分）；
      // - 循环过牌/产源法宝（灵药玉匣、灵犀纸鹤、山河社稷图）每回合白赚资源且高于烧草冲关，保证先领免费灵力再算烧草；
      // - 一次性放逐/弃置爆发法宝（九窍蕴灵玉、聚灵蒲团 +2 灵力、凌虚飞舟 +3 灵力）仅在手牌已打完且当回合真能助推冲关时才激发，严禁无故空开浪费！
      const eq = player.treasures.find((t) => t.instanceId === action.instanceId);
      if (!eq) return -500;
      const hasUnplayedHandCard = view.legalActions.some((a) => a.type === 'PLAY_CARD');
      // 已筑基吃筑基丹或已结丹吃结金丹免费升小阶，无脑最高优
      if (eq.cardId === 'auc_zhujidan' || eq.cardId === 'auc_jiedandan') return 120;
      if (eq.cardId === 'auc_lingyaoxia') return 92;
      if (eq.cardId === 'in_zhihe' || eq.cardId === 'auc_shanhetu') return 91;
      if (eq.cardId === 'out_xukong') {
        return player.escapeTokens === 0 && player.daoBase <= 2 ? 77 : -30;
      }
      if (eq.cardId === 'out_jiuqiao') {
        if (action.mode === 'herb') {
          return getNeededHerbsForNextBottleneck(player) > 0 ? 78 : -40;
        }
        // 冲关减 4 灵力模式：仅在免费手牌已出完、灵草满足门槛且靠这 4 点折扣当回合即可破境（或少烧灵草破境）时才开启
        if (hasUnplayedHandCard) return -35;
        const { reqQi, reqHerbs } = computeBreakthroughRequirement(player, undefined, false, view);
        const spareHerbs = player.herbs - reqHerbs;
        if (
          spareHerbs >= 0 &&
          player.qi < reqQi &&
          player.qi + 4 + spareHerbs * 3 >= reqQi
        ) {
          return 86;
        }
        return -45;
      }
      if (eq.cardId === 'out_jubaopen') return player.stones < 4 ? 68 : -20;
      // 聚灵蒲团/凌虚飞舟：严格限定仅这两件一次性爆灵法宝在差一点灵力即可突破下一阶时主动弃置助推
      if (eq.cardId === 'in_putuan' || eq.cardId === 'out_feizhou') {
        if (hasUnplayedHandCard) return -30;
        const { reqQi, reqHerbs } = computeBreakthroughRequirement(player, undefined, false, view);
        const burstQi = eq.cardId === 'out_feizhou' ? 3 : 2;
        if (player.herbs >= reqHerbs && player.qi < reqQi && player.qi + burstQi >= reqQi) {
          return 85;
        }
      }
      return -50;
    }

    case 'UPGRADE_LINEAGE': {
      let score = action.targetLevel === 3 ? 135 : 125;
      if (action.targetLevel === 3) {
        // 杀伐型偏爱 A 分支猛攻，经营/破境型对丹修选 A（九转丹圣）、对剑修选 B（御剑谪仙）
        if (profile === 'aggressor' && action.branch === 'A') score += 5;
        if (player.lineageId === 'dan' && action.branch === 'A') score += 6;
        if (player.lineageId === 'ti' && action.branch === 'A') score += 5;
      }
      return score;
    }

    case 'BREAKTHROUGH': {
      // 21 阶连续破境评估：
      // 1. 若当前手牌仍有免费法术/法宝尚未打出，而本条破境方案需要烧毁永久灵草（burnHerbs > 0），
      //    必须压低分数至出牌（90~98 分）以下，迫使 AI 先打光免费产灵牌再决定是否真需烧草；
      // 2. 复用引擎同源 computeBreakthroughRequirement 精确核算净耗草量，避免在普通小阶烧光跨大境瓶颈刚需草。
      const curRealm = db.realms[player.realmIndex];
      const isBottleneck = curRealm.isBottleneck;
      const pillInSlot = action.useTreasureInstanceId
        ? player.treasures.find((t) => t.instanceId === action.useTreasureInstanceId)
        : undefined;
      const pillInHand =
        action.useTreasureInstanceId && !pillInSlot
          ? hand.find((c) => c.instanceId === action.useTreasureInstanceId)
          : undefined;
      const pillCardId = pillInSlot?.cardId ?? pillInHand?.cardId;
      const { reqHerbs } = computeBreakthroughRequirement(
        player,
        pillCardId,
        Boolean(pillInSlot),
        view,
      );
      const neededAfter = isBottleneck ? 0 : player.realmIndex < 15 ? 1 : 2;
      const herbsLeft = player.herbs - reqHerbs - action.burnHerbs;
      const hasFreeQiPlays = view.legalActions.some(
        (a) =>
          a.type === 'PLAY_CARD' ||
          (a.type === 'ACTIVATE_TREASURE' &&
            player.treasures.some(
              (t) =>
                t.instanceId === a.instanceId &&
                (t.cardId === 'auc_lingyaoxia' || t.cardId === 'in_zhihe'),
            )),
      );
      if (action.burnHerbs > 0 && hasFreeQiPlays) {
        return 80 - action.burnHerbs * 8;
      }
      let score = 115 * weights.breakthrough - action.burnHerbs * 7;
      if (action.useTreasureInstanceId) score += 15;
      if (curRealm.triggersTribulation) score += 85;
      if (!isBottleneck && action.burnHerbs > 0 && herbsLeft < neededAfter) {
        score -= action.burnHerbs * 24;
      }
      return score;
    }

    case 'SLAY_MONSTER': {
      // 外圈讨伐妖兽收益 = 即时灵石/灵草落袋 + 战利品经验与流派转职材料匹配奖励（匹配急需材料时额外 +12 权重）
      const mon = view.outerRow.find((c) => c.instanceId === action.instanceId);
      if (!mon) return 0;
      const cfg = db.cardById[mon.cardId];
      const m = cfg.monster!;
      const wanted = getWantedMaterials(player);
      const matchesMat = m.trophyMaterials.some((mat) => wanted.has(mat));
      let score =
        (m.rewardStones * 3.5 + m.rewardHerbs * 8 + m.trophyExp * 5 + (matchesMat ? 12 : 2)) *
        weights.slay;
      return 50 + score;
    }

    case 'BUY_CARD': {
      const row = db.mapById[player.nodeId].ring === 'inner' ? view.innerRow : view.outerRow;
      const card = row.find((c) => c.instanceId === action.instanceId);
      if (!card) return 0;
      const val = evaluateCardAcquisitionValue(db.cardById[card.cardId], player, weights);
      return val > 0 ? 40 + val : -10;
    }

    case 'USE_LINEAGE_SKILL': {
      if (action.subAction === 'dan_heal' && player.daoBase <= 2) return 85;
      if (action.subAction === 'dan_qi' && getNeededHerbsForNextBottleneck(player) === 0) return 75;
      if (action.subAction === 'dan_poison') return 70;
      if (action.subAction === 'qi_slay') return 84;
      if (action.subAction === 'mo_sacrifice' && player.lineageLevel === 3) return 66;
      return -15;
    }

    case 'INITIATE_PVP': {
      const difficulty = view.aiDifficulty ?? 'normal';
      if (difficulty === 'easy') return -60;
      const target = view.players.find((p) => p.id === action.targetPlayerId);
      if (!target) return -100;
      // 出战前整备检查：若手牌仍有未打的《养剑术》（战前先打白赚 +1 灵力）或空槽可穿的战斗法宝，暂压至 35 分让 AI 先穿好装备再拔剑
      const treasureCap =
        db.realms[player.realmIndex].treasureCap + (player.lineageId === 'qi' ? 1 : 0);
      const shouldPrepHandFirst =
        hand.some((c) => c.cardId === 'sig_jian') ||
        (player.treasures.length < treasureCap &&
          hand.some((c) => {
            const tr = db.cardById[c.cardId]?.treasure;
            return Boolean(tr && (tr.kind === 'combat' || tr.passiveCombat > 0));
          }));
      if (shouldPrepHandFirst) return 35;

      const myPow = estimateStaticCombatPower(player, false);
      const oppPow = estimateStaticCombatPower(target, true);
      const diff = myPow - oppPow;
      const bountyBonus = Math.max(0, target.realmIndex - player.realmIndex) * 4;
      // 对正在护道渡劫（破财亦会断护道！）、高境界悬赏领跑或残血敌人积极发起狙击
      if (target.tribulationPending && diff >= -1.5) {
        return difficulty === 'hard' || difficulty === 'tribulation' ? 128 : 114;
      }
      if (target.daoBase === 1 && diff >= 0.5) return 102 + bountyBonus;
      if (target.realmIndex > player.realmIndex && diff >= 0.5) {
        return 82 + bountyBonus;
      }
      if (diff >= (profile === 'aggressor' ? 1.0 : 2.5)) {
        return 52 + diff * 6 * weights.pvp + bountyBonus;
      }
      return -30;
    }

    case 'END_TURN': {
      // 战术留牌评估：无留牌常规结束回合基础分为 1；
      // 若此时手牌仍余下未打出的高价值功能牌（如本回合无怪可打而暂未交出的《斩妖剑气》），赋予 1.5 分顺手封存留到下回合凑 6 张手牌爆发，
      // 对 0 费基础牌（吐纳诀/御气术）则给负分绝不占用留牌位。
      if (!action.keepCardInstanceId) return 1;
      const kept = hand.find((c) => c.instanceId === action.keepCardInstanceId);
      if (!kept) return -10;
      const keptCfg = db.cardById[kept.cardId];
      if (!keptCfg || keptCfg.isBasic) return -10;
      return 1.5 + keptCfg.cost * 0.1;
    }

    case 'DECLARE_SNATCH': {
      // 场外“跳过下回合杀人夺宝”机会成本核算（初窥门径简单难度从不抢玩家牌，给新手舒适发育期）：
      // 普通及以上难度下，针对外圈 4 灵力及以上的中高阶重宝，当抢夺者面板战力占优时果断出手截胡，营造大荒“怀璧其罪”的刺激博弈感。
      if (!action.snatch) return 10;
      const difficulty = view.aiDifficulty ?? 'normal';
      if (difficulty === 'easy') return -50;
      const win = view.snatchWindow;
      if (!win) return 0;
      const buyer = view.players.find((p) => p.id === win.buyerId)!;
      const cardCfg = db.cardById[win.purchasedCard.cardId];
      const diff = estimateStaticCombatPower(player, false) - estimateStaticCombatPower(buyer, true);
      const isManhuang =
        player.lineageId === 'ti' && player.lineageLevel === 3 && player.lineageBranch === 'B';
      // 买家手握宗门遁令时有 66.7% 概率捏碎免战，适度计入 +3 机会风险成本（既不过度畏首畏尾，也能逼出买家的保命遁令！）
      const tokenRiskExtra = buyer.escapeTokens > 0 ? 3 : 0;
      const skipCost = (isManhuang ? 5 : 11) + tokenRiskExtra;
      const minAdv = isManhuang ? 0 : profile === 'aggressor' ? 0.5 : 1.0;
      const gain =
        evaluateCardAcquisitionValue(cardCfg, player, weights) +
        (cardCfg.cost >= 5 ? 3 : 0) +
        diff * 3.5 * weights.pvp;
      return gain > skipCost && diff >= minAdv ? 25 + gain : 0;
    }

    case 'USE_ESCAPE_TOKEN': {
      // 宗门遁令突围估值：
      // - 若本人正处于元婴护道期，捏碎遁令逃离会直接中断自己的元婴渡劫！除非战力大幅劣势必败（diff < -2.5），否则绝不自断护道；
      // - 若为被夺宝（护住刚买的高价值新卡且白赚袭击者跳过下回合）或战力处于劣势/残血，果断捏碎遁令突围！
      if (!action.useToken) return 15;
      const esc = view.tokenEscapeWindow;
      if (!esc) return 0;
      const attacker = view.players.find((p) => p.id === esc.attackerId);
      const diff = attacker
        ? estimateStaticCombatPower(player, true) - estimateStaticCombatPower(attacker, false)
        : 0;
      if (player.tribulationPending) {
        return diff < -2.5 ? 25 : 2;
      }
      if (esc.kind === 'snatch') {
        return diff <= 1.5 ? 45 : 12;
      }
      return diff <= 0.5 || player.daoBase <= 1 ? 42 : 8;
    }

    case 'COMBAT_REACT': {
      // PVP 决斗反应窗口算账：
      // approxGap > 0 代表当前面板+骰子总点暂时落后对手（平局由守方获胜，故攻方 approxGap===0 时同样处于败势需补点）；
      // 仅在交出单次法宝或灵符爆发（+2~+3 点）有望逆转战局（0 <= approxGap <= 6）时投入资源，大比分落后或已稳赢时果断 pass 留底牌。
      if (action.reactionType === 'pass') return 10;
      const combat = view.combat;
      if (!combat) return 0;
      const isAtk = combat.attackerId === player.id;
      const opp = view.players.find(
        (p) => p.id === (isAtk ? combat.defenderId : combat.attackerId),
      )!;
      const myDice = isAtk ? combat.attackerDice : combat.defenderDice;
      const oppDice = isAtk ? combat.defenderDice : combat.attackerDice;
      // 注意攻防身份布尔映射：我是攻方(isAtk=true) -> 对手是守方(isDefender=true)、我非守方(isDefender=false)
      const approxGap =
        estimateStaticCombatPower(opp, isAtk) +
        oppDice[0] +
        oppDice[1] +
        (isAtk ? combat.defenderReactionBonus : combat.attackerReactionBonus) -
        (estimateStaticCombatPower(player, !isAtk) +
          myDice[0] +
          myDice[1] +
          (isAtk ? combat.attackerReactionBonus : combat.defenderReactionBonus));
      // 平局裁定铁律：总战力相等时先比谁小阶境界更高，同境界则防守方获胜；已占平局胜势时绝不白交消耗法宝
      const winningOnTie =
        player.realmIndex > opp.realmIndex || (!isAtk && player.realmIndex === opp.realmIndex);

      // 诛仙剑狂骰子 <=3 且尚未稳赢时必重投
      if (action.reactionType === 'jian_reroll') {
        const dieVal = myDice[action.dieIndex ?? 0];
        const needReroll = approxGap > 0 || (approxGap === 0 && !winningOnTie);
        return dieVal <= 3 && needReroll ? 50 - dieVal : 5;
      }
      // 已经稳赢（含占优平局）时保留法宝不浪费；落后但能靠爆发翻盘时优先焚弃牌堆废符/回弃牌堆循环法宝，其次再交一次性消耗品！
      const needsBurst = (approxGap > 0 || (approxGap === 0 && !winningOnTie)) && approxGap <= 6;
      if (needsBurst) {
        if (action.reactionType === 'zhen_burn_spell') return 44;
        if (action.reactionType === 'treasure' && action.instanceId) {
          const tr = player.treasures.find((t) => t.instanceId === action.instanceId);
          const lifecycle = tr ? db.cardById[tr.cardId]?.treasure?.lifecycle : undefined;
          return lifecycle === 'cycle' ? 43 : 37;
        }
        return 38;
      }
      return 5;
    }

    case 'CHOOSE_DEFEAT_OUTCOME': {
      // 战败三选一止损策略：
      // 1. 严格区分终极至宝《东皇残钟》与常规替劫法宝（如玄龟护心甲）：
      //    《东皇残钟》可无视点数直接保送终极问鼎天劫，除非当前正处于问鼎护道期（保住护道资格下回合即胜）
      //    或处于仅剩 1 道基且买不起灵石买命的必死绝境，否则绝不为省 2 灵石或 1 小阶而白白烧掉残钟！
      // 2. 濒死（daoBase<=1）、处于大境初阶（不可退阶将直接崩毁道基）或问鼎护道期，优先交灵石买命或碎普通玉牌；
      // 3. 道基充裕且不在大境初阶时，若灵石拮据（<5 灵石）则主动选受罚跌 1 小阶回宗门休整，保留灵石竞争力。
      // 对齐引擎重伤扣血真值：练气前期（realmIndex===0 无阶可退）重伤扣 2 点道基，其余所有境界重伤均扣 1 点道基
      const heavyInjuryDamage = player.realmIndex === 0 ? 2 : 1;
      const wouldDieFromHeavyInjury = player.daoBase <= heavyInjuryDamage;
      if (action.outcome === 'prevent_treasure') {
        const tr = player.treasures.find((t) => t.instanceId === action.treasureInstanceId);
        if (tr?.cardId === 'auc_donghuang') {
          if (player.tribulationPending) return 125;
          const canPayEscape = view.legalActions.some(
            (a) => a.type === 'CHOOSE_DEFEAT_OUTCOME' && a.outcome === 'pay_escape',
          );
          return wouldDieFromHeavyInjury && !canPayEscape ? 115 : 5;
        }
        return wouldDieFromHeavyInjury || player.tribulationPending ? 105 : 65;
      }
      if (action.outcome === 'pay_escape') {
        const isCritical =
          wouldDieFromHeavyInjury ||
          player.realmIndex % 3 === 0 ||
          player.tribulationPending;
        if (isCritical) return 90;
        // 满血且非大境初阶时，若灵石不多则宁可退回宗门重整也不掏空拍卖资金
        return player.stones >= 5 ? 55 : 20;
      }
      return 30;
    }

    case 'AUCTION_SELECT_CARD': {
      const c = view.auctionRow.find((item) => item.instanceId === action.instanceId);
      return c ? evaluateCardAcquisitionValue(db.cardById[c.cardId], player, weights) : 0;
    }

    case 'AUCTION_PLACE_BID': {
      // 坊市明拍理性估值：将卡牌长期构筑分折算为灵石心理最高价 maxWilling，
      // 仅按当前最低合法阶梯价 minNextBid 稳步加价 +1（绝不一口气自抬高价白送灵石），超出心理价位立即 pass 让牌。
      if (action.bid === null) return 15;
      const auction = view.auction;
      if (!auction?.selectedCard) return 0;
      const cardCfg = db.cardById[auction.selectedCard.cardId];
      const maxWilling = Math.floor(
        evaluateCardAcquisitionValue(cardCfg, player, weights) / 3.6,
      );
      if (action.bid <= maxWilling && action.bid === auction.minNextBid) {
        return 30 + (maxWilling - action.bid);
      }
      return 0;
    }

    case 'RESOLVE_TRIBULATION': {
      // 问鼎天劫献祭策略：若装有东皇残钟则直接 200 分最高优保送飞升；
      // 否则接入引擎动态天劫门槛（标准 9 点 / 九天劫数高阶 10 点），按需仅献祭低天劫加值法宝凑够稳健修正，绝不倒贴献祭自带 >=+2 护体加值的法宝。
      if (action.useDonghuangInstanceId) return 200;
      const targetScore = computeTribulationTargetScore(view);
      const safeModifierGoal = Math.max(4, targetScore - 4);
      const sacIds = action.sacrificeTreasureIds ?? [];
      const sacSet = new Set(sacIds);
      let remainPassive =
        player.lineageLevel +
        (player.lineageId === 'ti' && player.lineageLevel === 3 && player.lineageBranch === 'A'
          ? 2
          : 0);
      let wastedHighPassivePenalty = 0;
      for (const eq of player.treasures) {
        const passiveTrib = db.cardById[eq.cardId]?.treasure?.passiveTribulation ?? 0;
        if (!sacSet.has(eq.instanceId)) {
          remainPassive += passiveTrib;
        } else if (passiveTrib >= 2) {
          // 自带 >=+2 渡劫加值的法宝留场即享同等或更高收益，献祭纯属净亏法宝，施加高额负分过滤
          wastedHighPassivePenalty += 60;
        }
      }
      const totalMod = remainPassive + sacIds.length * 2;
      const base =
        totalMod >= safeModifierGoal ? 100 - sacIds.length * 6 : totalMod * 15 - sacIds.length * 2;
      return base - wastedHighPassivePenalty;
    }

    case 'RESOLVE_ENCOUNTER_PICK':
      return action.encounterId === 'enc_11' || action.encounterId === 'enc_04' ? 20 : 10;

    case 'RESOLVE_ENCOUNTER_OPTION': {
      // 大荒奇遇 A/B 风险权衡：
      // - 无需掷骰的付费选项 B（如洗髓灵泉付 1 石删 2 抽 1、黑市散修付 2 石换灵草）性价比极高，优先选 B；
      // - 需掷 2D6>=7（成功率 58.3%）且道基 >=2 无暴毙之忧时积极搏 B；高难检定 >=8/9 则仅杀伐激进型尝试，其余稳拿 A。
      const top = view.pendingChoice;
      if (!top || top.kind !== 'ENCOUNTER_CHOOSE_OPTION') return 0;
      const enc = db.encounterById[top.encounterId];
      if (action.choice === 'B') {
        if (enc.optionB.rollTarget === null) return 25;
        if (enc.optionB.rollTarget <= 7 && player.daoBase >= 2) return 22;
        return profile === 'aggressor' ? 18 : 12;
      }
      return 16;
    }

    case 'RESOLVE_DISCARD_HAND': {
      // 支持单张或多张（如心魔反噬弃 2 张）组合评分：优先弃置 0 费基础牌，保留高费进阶牌
      let total = 0;
      for (const id of action.instanceIds) {
        const c = hand.find((item) => item.instanceId === id);
        if (!c) continue;
        const cfg = db.cardById[c.cardId];
        total += cfg.isBasic ? 50 : 10 - cfg.cost;
      }
      return total;
    }

    case 'RESOLVE_BANISH_CARDS': {
      // 洗髓删牌核心：只删基础废牌（吐纳诀/御气术），删得越多越好；绝不倒贴删高阶购入卡
      const allKnown = [...hand, ...player.discard];
      let score = 0;
      for (const id of action.instanceIds) {
        const found = allKnown.find((c) => c.instanceId === id);
        if (!found) continue;
        const cfg = db.cardById[found.cardId];
        score += cfg.isBasic ? 30 : -40;
      }
      return score;
    }

    case 'RESOLVE_TELEPORT': {
      if (!action.targetNodeId) return 5;
      if ((view.nodeHerbs[action.targetNodeId] ?? 0) > 0) return 40;
      if (db.mapById[action.targetNodeId].type === 'market') return 15;
      return 8;
    }

    case 'RESOLVE_CLAIM_OUTER_CARD': {
      const c = view.outerRow.find((item) => item.instanceId === action.instanceId);
      return c ? evaluateCardAcquisitionValue(db.cardById[c.cardId], player, weights) : 0;
    }

    case 'RESOLVE_POISON_RESPONSE':
      return action.payStones && player.stones >= 3 ? 20 : 15;

    case 'RESOLVE_LOOT_CHOICE':
      return action.lootType === 'herb' && getNeededHerbsForNextBottleneck(player) > 0 ? 30 : 20;
  }
}
