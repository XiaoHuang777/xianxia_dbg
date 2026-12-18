// 七大境二十一阶（练气 -> 筑基 -> 结丹 -> 元婴 -> 化神 -> 婴变 -> 问鼎，每境前/中/后期）厚积薄发连续灵力冲关、烧灵草抵灵力、仙丹减免与终极天劫飞升模块（src/engine/rules/breakthrough.ts）。
// 核心业务契约（Why）：
// 1. 大小境界均可连续升级（厚积薄发）：
//    - 只要玩家当前回合拥有的蓝灵力与绿灵草足够支付下一阶费用，无论跨小阶还是跨大境瓶颈，均允许在同一回合内无限次连续点击突破（例如囤够资源一回合连破三阶直入筑基），彻底释放攒牌爆发爽感；
//    - 丹修与器修 Lv3-A 的“每回合首次冲关减灵”借助 `turnFlags.breakthroughUsed` 限定为每回合首破生效，既保留高频小步快跑流派特色，又防止单回合 0 费无限白嫖连跳；
// 2. 烧草抵灵机制：额外消耗 1 株绿灵草可抵扣 3 点突破蓝灵力（例如升筑基需 3 灵 + 1 草，手头 0 灵 + 2 草时，可烧掉第 2 株草抵 3 灵直接破境）；
// 3. 第 21 阶终极天劫（问鼎后期，`realmIndex=20`，`triggersTribulation=true`）：
//    - 必须身处外圈危险格才能提交引劫（基础 9 灵 + 2 草），提交后挂上 `tribulationPending=true` 护道标记并立即结束本回合；
//    - 护道期间防守战力 -1，若在轮回自己回合初前战败移位（无论重伤回宗门还是花灵石逃往邻格），渡劫当场中断并退还 1 株灵草；
//    - 守住原格轮回自己回合初：掷双骰 + 功法等级(1..3) + 法宝渡劫加值 + 献祭法宝数×2 达到 9 点（或放逐《东皇残钟》免掷必成）即踏破问鼎大道飞升获胜！
//
// 渡劫失败惩罚阶梯（防止高风险赌劫完全无代价，同时避免单次脸黑直接暴毙）：
// - 若总判定点数 < 9：渡劫失败，境界由结丹后期（8）跌落至结丹中期（7），卸去护道标记并正常继续该回合，允许重整旗鼓二次引劫；
// - 唯独当玩家在此前 PVP 重伤逃脱中已被迫打上“道基受损”标记且在重伤阴影下再度遭劫败跌境，才会按道基崩毁规则判定出局。
// 破境大境洗髓奖励：每当玩家首次跨入筑基初期（3）或结丹初期（6）大境门槛时，自动压入最多放逐 2 张废牌的洗髓精简窗口。

import { loadGameDatabase } from '../../data/loader';
import type { GameAction } from '../../shared/actions';
import type { GameEvent } from '../../shared/events';
import type { ChallengeModifiers, FullGameState, PlayerFullState } from '../../shared/types';
import { pushBanishChoiceIfAvailable } from '../effects';
import { SeededRng } from '../core/rng';
import { checkLastSurvivorVictory, cleanupEliminatedPlayerArtifacts } from '../core/state-utils';

/**
 * 计算终极问鼎天劫所需的达标判定总分（标准为 9 点，叠加九天劫数五阶词条 tribulationTargetBonus 后为 10 点）。
 * 导出供引擎结算、渡劫弹窗成功率计算器、天机战报导演与 AI 估值器 100% 同源调用。
 */
export function computeTribulationTargetScore(
  state?: { challengeModifiers?: ChallengeModifiers } | null,
): number {
  return 9 + (state?.challengeModifiers?.tribulationTargetBonus ?? 0);
}

/**
 * 计算终极问鼎天劫掷骰前确定的保底固定加值（流派心法等级 + 未献祭留场法宝渡劫被动 + 不灭武神 +2 + 献祭法宝数 × 2）。
 * 导出供引擎 `resolveTribulationRoll` 与前端 `TribulationVictoryModal` 100% 同源共用，杜绝两处手写公式脱节。
 * 数据样例：Lv3-A 不灭武神（3+2=5），留场 1 件玄龟镇海盾（+2），勾选献祭 1 件聚灵蒲团（1×2=2） -> 返回保底加值 `9`。
 */
export function computeTribulationFixedBonus(
  player: Pick<PlayerFullState, 'lineageId' | 'lineageLevel' | 'lineageBranch' | 'treasures'>,
  sacrificeTreasureIds: ReadonlyArray<string> = [],
): number {
  const db = loadGameDatabase();
  const sacSet = new Set(sacrificeTreasureIds);
  let passiveBonus = 0;
  let validSacCount = 0;
  for (const eq of player.treasures) {
    if (sacSet.has(eq.instanceId)) {
      validSacCount += 1;
    } else {
      passiveBonus += db.cardById[eq.cardId]?.treasure?.passiveTribulation ?? 0;
    }
  }
  if (player.lineageId === 'ti' && player.lineageLevel === 3 && player.lineageBranch === 'A') {
    passiveBonus += 2;
  }
  return player.lineageLevel + passiveBonus + validSacCount * 2;
}

/** 三大坊市破境仙丹在对应大境瓶颈处配套冲关时的灵草与灵力抵扣规格（支持 21 阶七大境界全覆盖） */
interface PillDiscountSpec {
  cardId: string;
  targetRealmIndices: number[];
  herbDiscount: number;
  qiDiscount: number;
}

const BOTTLENECK_PILLS: PillDiscountSpec[] = [
  // 筑基灵丹：练气后期(2)破筑基免 1 草且 -3 灵（已达筑基及以上也可单独服用直升 1 小阶）
  { cardId: 'auc_zhujidan', targetRealmIndices: [2], herbDiscount: 1, qiDiscount: 3 },
  // 九转结金丹：筑基后期(5)破结丹或结丹后期(8)破元婴免 2 草且 -3 灵（已达结丹及以上也可单独服用直升 1 小阶）
  { cardId: 'auc_jiedandan', targetRealmIndices: [5, 8], herbDiscount: 2, qiDiscount: 3 },
  // 紫府破婴丹：结丹后期(8)及以上任意大境瓶颈（破元婴/化神/婴变/问鼎及终极天劫）免 2 草且 -3 灵
  { cardId: 'auc_poyingdan', targetRealmIndices: [8, 11, 14, 17, 20], herbDiscount: 2, qiDiscount: 3 },
];

/**
 * 计算指定仙丹配置下完成当前境界冲关所需的净灵力与净灵草（不含额外烧草抵灵）。
 * 交叉减免叠加顺序说明：
 * 1. 先扣除丹修被动（冲破非瓶颈小阶灵力 -1；九转丹圣 Lv3-A 跨大境瓶颈灵草 -1）；
 * 2. 再扣除器修多宝天君（Lv3-A）面前每件留场法宝的冲关减灵（若正在吞服场上的破境仙丹，excludingPillInSlot=true 排除该仙丹自身防双算）；
 * 3. 再扣除当回已主动激发的《九窍蕴灵玉》折扣（jiuqiaoQiDiscount）及配套吞服的三大破境仙丹减免，最终灵力消耗保底 >= 1。
 */
export function computeBreakthroughRequirement(
  player: Pick<
    PlayerFullState,
    'id' | 'realmIndex' | 'lineageId' | 'lineageLevel' | 'lineageBranch' | 'treasures' | 'turnFlags'
  >,
  pillCardId?: string,
  excludingPillInSlot = false,
  state?: { players: ReadonlyArray<{ id: string; alive: boolean; realmIndex: number }> },
): { reqQi: number; reqHerbs: number; trailblazerDiscount: number } {
  const db = loadGameDatabase();
  const realm = db.realms[player.realmIndex];
  let reqQi = realm.nextCostQi;
  let reqHerbs = realm.nextCostHerbs;

  // 丹修被动：每回合首次冲破非瓶颈小阶消耗 -1 灵力（连续破境时首破享折扣，既保高频小步优势又防单回无限白嫖）
  if (player.lineageId === 'dan' && !realm.isBottleneck && !player.turnFlags.breakthroughUsed) {
    reqQi -= 1;
  }
  // 九转丹圣（丹修 Lv3-A）：跨大境所需灵草 -1（最低保留 1 株）
  if (
    player.lineageId === 'dan' &&
    player.lineageLevel === 3 &&
    player.lineageBranch === 'A' &&
    realm.isBottleneck &&
    reqHerbs > 0
  ) {
    reqHerbs = Math.max(1, reqHerbs - 1);
  }
  // 多宝天君（器修 Lv3-A）：每回合首次冲关时每件留场常驻法宝 -1 灵力（至多减 3；正在被放逐服用的仙丹不重复计入留场减免）
  if (
    player.lineageId === 'qi' &&
    player.lineageLevel === 3 &&
    player.lineageBranch === 'A' &&
    !player.turnFlags.breakthroughUsed
  ) {
    const activeTreasureCount = Math.max(
      0,
      player.treasures.length - (excludingPillInSlot ? 1 : 0),
    );
    reqQi -= Math.min(3, activeTreasureCount);
  }

  // 【天道追赶·前人余韵】：场上每有 1 名存活修士的大境界高于当前玩家（7大境 0..6），每步连续冲关灵力均自动 -1（至多 -2），助落后玩家厚积薄发连追多阶！
  let trailblazerDiscount = 0;
  if (state) {
    const myMajor = Math.floor(player.realmIndex / 3);
    const higherMajorCount = state.players.filter(
      (o) => o.alive && o.id !== player.id && Math.floor(o.realmIndex / 3) > myMajor,
    ).length;
    trailblazerDiscount = Math.min(2, higherMajorCount);
    reqQi -= trailblazerDiscount;
  }

  // 常驻被动减免保底保留 1 点灵力消耗，随后再叠加一次性法宝（九窍蕴灵玉）与破境仙丹抵扣
  reqQi = Math.max(1, reqQi);
  reqQi -= player.turnFlags.jiuqiaoQiDiscount;

  // 仙丹减免叠加规则：当所选仙丹覆盖玩家当前大境瓶颈时，叠加抵扣灵草与灵力，最终下限钳制为 0
  if (pillCardId) {
    const spec = BOTTLENECK_PILLS.find(
      (p) => p.cardId === pillCardId && p.targetRealmIndices.includes(player.realmIndex),
    );
    if (spec) {
      reqHerbs = Math.max(0, reqHerbs - spec.herbDiscount);
      reqQi -= spec.qiDiscount;
    }
  }

  return { reqQi: Math.max(0, reqQi), reqHerbs: Math.max(0, reqHerbs), trailblazerDiscount };
}

/**
 * 枚举当前行动阶段玩家可执行的最优灵力冲关动作。
 * 输入防呆设计：
 * 1. 自动计算出弥补当前灵力缺口所需的“最少额外烧草数” minBurn = ceil((reqQi - player.qi) / 3)，
 *    不生成多烧多余灵草的劣势动作（如灵力已够却烧 1 草白白亏损），从源头保护玩家操作；
 * 2. 若玩家正处于练气后期(2)/筑基后期(5)/结丹后期(8)瓶颈且场上装有对应破境仙丹，
 *    同步额外生成一条携带 useTreasureInstanceId 的服丹冲关选项供玩家对比抉择。
 */
export function getLegalBreakthroughActions(
  player: PlayerFullState,
  state?: FullGameState,
): GameAction[] {
  const db = loadGameDatabase();
  // 厚积薄发连续破境规则：不再限制每回合只能突破 1 次！无论是小阶还是跨大境界，只要灵力与灵草足够均可当回合连续突破；
  // 唯独已挂上终极天劫护道标记（tribulationPending === true）期间不可重复冲关。
  if (player.tribulationPending) {
    return [];
  }
  const currentRealm = db.realms[player.realmIndex];
  // 终极引劫硬性前提校验：最高境后期（triggersTribulation=true，问鼎后期）若仍躲在内圈宗门避战，必须先走 1 步出山踏入外圈方可引动天劫
  if (currentRealm.triggersTribulation && db.mapById[player.nodeId].ring !== 'outer') {
    return [];
  }

  const actions: GameAction[] = [];

  // 方案 1：不使用仙丹直接冲关——支持玩家在 minBurn..maxBurn 范围内主动多烧灵草（1 草顶 3 灵力）以留出当回灵力购牌或继续连升！
  const baseReq = computeBreakthroughRequirement(player, undefined, false, state);
  if (player.herbs >= baseReq.reqHerbs) {
    const qiShortfall = Math.max(0, baseReq.reqQi - player.qi);
    const minBurn = Math.ceil(qiShortfall / 3);
    const maxUsefulBurn = Math.ceil(baseReq.reqQi / 3);
    const maxBurn = Math.min(maxUsefulBurn, player.herbs - baseReq.reqHerbs);
    for (let burn = minBurn; burn <= maxBurn; burn++) {
      actions.push({
        type: 'BREAKTHROUGH',
        playerId: player.id,
        burnHerbs: burn,
      });
    }
  }

  // 方案 2：若正处于大境瓶颈且场上装有对应破境仙丹，生成携仙丹放逐冲关选项（同样支持主动烧草省灵力）
  for (const eq of player.treasures) {
    const matched = BOTTLENECK_PILLS.find(
      (p) => p.cardId === eq.cardId && p.targetRealmIndices.includes(player.realmIndex),
    );
    if (!matched) continue;
    const pillReq = computeBreakthroughRequirement(player, eq.cardId, true, state);
    if (player.herbs < pillReq.reqHerbs) continue;
    const shortfall = Math.max(0, pillReq.reqQi - player.qi);
    const minBurn = Math.ceil(shortfall / 3);
    const maxUsefulBurn = Math.ceil(pillReq.reqQi / 3);
    const maxBurn = Math.min(maxUsefulBurn, player.herbs - pillReq.reqHerbs);
    for (let burn = minBurn; burn <= maxBurn; burn++) {
      actions.push({
        type: 'BREAKTHROUGH',
        playerId: player.id,
        burnHerbs: burn,
        useTreasureInstanceId: eq.instanceId,
      });
    }
  }

  return actions;
}

/**
 * 执行灵力冲关：扣除灵力与灵草、晋升境界或触发元婴护道。
 * 返回值契约：endTurnImmediately=true 仅发生在结丹后期提交元婴引劫时，调用方须立刻终止本回合推宝船；
 * 若跨过练气后期(2->3)或筑基后期(5->6)，则自动压入洗髓删牌挂起子状态（破筑基仅删基础牌，破结丹可删任意牌）。
 */
export function applyBreakthroughAction(
  state: FullGameState,
  player: PlayerFullState,
  burnHerbs: number,
  useTreasureInstanceId: string | undefined,
  events: GameEvent[],
): { endTurnImmediately: boolean } {
  const db = loadGameDatabase();
  let pillCardId: string | undefined;

  // 若本次冲关绑定了辅助破境仙丹（筑基丹/结金丹/破婴丹），须先将其从法宝槽剥离并移入全局放逐堆（lifecycle='once'），
  // 然后再调用 computeBreakthroughRequirement 以确保多宝天君不会把已吃下肚的仙丹重复算作留场法宝减费。
  if (useTreasureInstanceId) {
    const tIdx = player.treasures.findIndex((t) => t.instanceId === useTreasureInstanceId);
    if (tIdx < 0) throw new Error(`未找到用于辅助破境的仙丹: ${useTreasureInstanceId}`);
    const [pill] = player.treasures.splice(tIdx, 1);
    pillCardId = pill.cardId;
    state.banishedCards.push({ instanceId: pill.instanceId, cardId: pill.cardId });
    events.push({
      type: 'CARDS_BANISHED',
      playerId: player.id,
      cardIds: [pill.cardId],
      reason: 'breakthrough_pill',
    });
  }

  const { reqQi, reqHerbs } = computeBreakthroughRequirement(player, pillCardId, false, state);
  const netQiToPay = Math.max(0, reqQi - burnHerbs * 3);
  const totalHerbsToPay = reqHerbs + burnHerbs;

  if (player.qi < netQiToPay || player.herbs < totalHerbsToPay) {
    throw new Error('冲关灵力或灵草不足');
  }

  // 校验通过后一次性原子扣减当回合灵力与灵草，并清零本回合九窍蕴灵玉冲关减免缓冲
  player.qi -= netQiToPay;
  player.herbs -= totalHerbsToPay;
  player.turnFlags.breakthroughUsed = true;
  player.turnFlags.jiuqiaoQiDiscount = 0;

  const currentRealm = db.realms[player.realmIndex];
  if (currentRealm.triggersTribulation) {
    player.tribulationPending = true;
    events.push({
      type: 'REALM_CHANGED',
      playerId: player.id,
      fromRealm: player.realmIndex,
      toRealm: player.realmIndex,
      tribulationStarted: true,
    });
    return { endTurnImmediately: true };
  }

  const fromRealm = player.realmIndex;
  player.realmIndex += 1;
  events.push({
    type: 'REALM_CHANGED',
    playerId: player.id,
    fromRealm,
    toRealm: player.realmIndex,
    tribulationStarted: false,
  });

  // 跨过筑基（cleanseMaxCount=2, basicOnly=true）或结丹（cleanseMaxCount=2, basicOnly=false）大瓶颈时，
  // 自动向 pendingChoices 压入洗髓删牌交互，允许玩家立刻精简手牌或弃牌堆中的前期废牌（实现越突破卡组越精纯）。
  if (currentRealm.cleanseMaxCount > 0) {
    pushBanishChoiceIfAvailable(
      state,
      player,
      currentRealm.cleanseMaxCount,
      currentRealm.cleanseBasicOnly,
      true,
      true,
    );
  }

  return { endTurnImmediately: false };
}

/**
 * 结算下回合初的元婴雷劫渡劫判定。
 * 公式样例：掷出 [3, 4]=7 + 功法 Lv3(+3) + 护身玉牌被动(+1) + 献祭 1 件聚灵蒲团(+2) = 13 >= 9 -> 大道飞升！
 * 失败分支：扣 1 点道基并解除护道标记；若道基扣至 <=0 则陨落于天劫，灵石与灵草掉落在原地外圈格供后人拾取。
 */
export function resolveTribulationRoll(
  state: FullGameState,
  player: PlayerFullState,
  sacrificeTreasureIds: string[],
  useDonghuangInstanceId: string | undefined,
  rng: SeededRng,
  events: GameEvent[],
): { gameEnded: boolean; playerDied: boolean } {
  const db = loadGameDatabase();
  player.tribulationPending = false;
  state.tribulation = null;

  // 若直接放逐东皇残钟，无视点数直接大道飞升获胜
  if (useDonghuangInstanceId) {
    const idx = player.treasures.findIndex(
      (t) => t.instanceId === useDonghuangInstanceId && t.cardId === 'auc_donghuang',
    );
    if (idx < 0) throw new Error('未装备东皇残钟');
    const [clock] = player.treasures.splice(idx, 1);
    state.banishedCards.push({ instanceId: clock.instanceId, cardId: clock.cardId });
    events.push({
      type: 'CARDS_BANISHED',
      playerId: player.id,
      cardIds: [clock.cardId],
      reason: 'donghuang_ascension',
    });
    state.phase = 'GAME_OVER';
    state.winnerId = player.id;
    state.victoryReason = 'nascent_soul_ascension';
    events.push({
      type: 'TRIBULATION_ROLLED',
      playerId: player.id,
      dice: [6, 6],
      totalScore: 99,
      succeeded: true,
      usedDonghuang: true,
      sacrificedCount: 0,
      remainingTreasureCount: player.treasures.length,
    });
    events.push({ type: 'GAME_WON', winnerId: player.id, reason: 'nascent_soul_ascension' });
    return { gameEnded: true, playerDied: false };
  }

  // 先处理主动献祭的常驻法宝（每件提供 +2 渡劫判定点）
  // 生命周期区分：循环法宝献祭后仅退入个人弃牌堆（即便渡劫失败后续仍能洗回），一次性法宝献祭后永久放逐；
  // 踩坑注意：献祭掉的法宝已从 player.treasures 移除，下方统计留场法宝 passiveTribulation 时不会重复累加其被动渡劫值。
  let sacrificedCount = 0;
  const banishedIds: string[] = [];
  for (const sacId of sacrificeTreasureIds) {
    const idx = player.treasures.findIndex((t) => t.instanceId === sacId);
    if (idx < 0) continue;
    const [removed] = player.treasures.splice(idx, 1);
    sacrificedCount += 1;
    const cfg = db.cardById[removed.cardId];
    if (cfg.treasure?.lifecycle === 'once') {
      state.banishedCards.push({ instanceId: removed.instanceId, cardId: removed.cardId });
      banishedIds.push(removed.cardId);
    } else {
      player.discard.push({ instanceId: removed.instanceId, cardId: removed.cardId });
    }
  }
  if (banishedIds.length > 0) {
    events.push({
      type: 'CARDS_BANISHED',
      playerId: player.id,
      cardIds: banishedIds,
      reason: 'tribulation_sacrifice',
    });
  }

  // 同源调用 computeTribulationFixedBonus 计算留场法宝渡劫加值 + 不灭武神加成 + 已献祭法宝数 × 2 + 流派心法等级
  // （此时献祭法宝已从 player.treasures 剥离，传空献祭集合再叠回 sacrificedCount * 2 即严格等价）
  const fixedWithoutSac = computeTribulationFixedBonus(player, []);
  const dice = rng.roll2D6();
  const totalScore = dice[0] + dice[1] + fixedWithoutSac + sacrificedCount * 2;
  const targetScore = computeTribulationTargetScore(state);
  const succeeded = totalScore >= targetScore;

  if (succeeded) {
    events.push({
      type: 'TRIBULATION_ROLLED',
      playerId: player.id,
      dice,
      totalScore,
      succeeded: true,
      usedDonghuang: false,
      sacrificedCount,
      remainingTreasureCount: player.treasures.length,
    });
    state.phase = 'GAME_OVER';
    state.winnerId = player.id;
    state.victoryReason = 'nascent_soul_ascension';
    events.push({ type: 'GAME_WON', winnerId: player.id, reason: 'nascent_soul_ascension' });
    return { gameEnded: true, playerDied: false };
  }

  // 渡劫失败兜底：若场上仍留有尚未激发的《东皇残钟》（auc_donghuang），自动放逐逆天改命直接飞升！
  // 先放逐残钟再推送 succeeded=true 的渡劫成功与获胜事件，避免表现层先播报“渡劫受挫”再突兀弹出飞升金榜。
  const autoClockIdx = player.treasures.findIndex((t) => t.cardId === 'auc_donghuang');
  if (autoClockIdx >= 0) {
    const [clock] = player.treasures.splice(autoClockIdx, 1);
    state.banishedCards.push({ instanceId: clock.instanceId, cardId: clock.cardId });
    events.push({
      type: 'CARDS_BANISHED',
      playerId: player.id,
      cardIds: [clock.cardId],
      reason: 'donghuang_auto_rescue',
    });
    events.push({
      type: 'TRIBULATION_ROLLED',
      playerId: player.id,
      dice,
      totalScore: Math.max(totalScore, targetScore),
      succeeded: true,
      usedDonghuang: true,
      sacrificedCount,
      remainingTreasureCount: player.treasures.length,
    });
    state.phase = 'GAME_OVER';
    state.winnerId = player.id;
    state.victoryReason = 'nascent_soul_ascension';
    events.push({ type: 'GAME_WON', winnerId: player.id, reason: 'nascent_soul_ascension' });
    return { gameEnded: true, playerDied: false };
  }

  events.push({
    type: 'TRIBULATION_ROLLED',
    playerId: player.id,
    dice,
    totalScore,
    succeeded: false,
    usedDonghuang: false,
    sacrificedCount,
    remainingTreasureCount: player.treasures.length,
  });

  // 常规渡劫失败惩罚：扣 1 点道基并解除引劫（保留问鼎后期境界，下回合可重攒灵力灵草再次引劫）；
  // 若玩家此前仅剩 1 点道基则陨落于天劫，遗产掉落在原地外圈格，实体妖兽战利品归还外圈弃牌堆。
  player.daoBase -= 1;
  if (player.daoBase <= 0) {
    player.alive = false;
    const drop = state.groundDrops[player.nodeId] ?? { stones: 0, herbs: 0 };
    state.groundDrops[player.nodeId] = {
      stones: drop.stones + player.stones,
      herbs: drop.herbs + player.herbs,
    };
    player.stones = 0;
    player.herbs = 0;
    cleanupEliminatedPlayerArtifacts(state, player);
    events.push({ type: 'PLAYER_ELIMINATED', playerId: player.id, killerId: null });
    const ended = checkLastSurvivorVictory(state, events);
    return { gameEnded: ended, playerDied: true };
  }

  return { gameEnded: false, playerDied: false };
}
