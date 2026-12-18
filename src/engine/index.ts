// 纯 TypeScript 确定性状态机规则引擎主门面（src/engine 唯一对外公共接口）。
// 上层模块（AI / Net / UI / Tests）仅通过本文件导出的 7 个顶层窄接口函数驱动游戏，零 DOM / 网络 / UI 依赖。
//
// 全局状态机中断优先级（由高到低）：
// 1. GAME_OVER：终局冻结态，getPriorityPlayerId 恒返回 null，拒绝任何后续输入；
// 2. pendingChoices 挂起栈（LIFO）：凡栈非空，强制由栈顶待决玩家优先响应二次点选（如抽牌后弃牌、洗髓选牌、奇遇二选一、重伤战利掠夺）；
// 3. 跨玩家中断态：
//    - TRIBULATION_DECISION：回合初结丹后期护道者结算元婴雷劫；
//    - INTERRUPT_SNATCH：外圈买牌后顺时针询问相邻外圈修士是否“跳过下一回合杀人夺宝”；
//    - COMBAT_REACTION / COMBAT_DEFEAT_CHOICE：1v1 2D6 决斗攻守反应窗口与败者逃脱二选一；
//    - AUCTION_SELECT / AUCTION_BID：回合末宝船踏入坊市格触发的稀有牌起拍与顺时针明拍加价；
// 4. 常规回合主流程：TURN_MOVE（必走 1..上限步） -> TURN_ACTION（自由排列出牌/买牌/斩妖/冲关/转职/攻击） -> END_TURN。

// 模块对外暴露的 7 个公共窄接口契约一览：
// - createGame(options)          : 用种子与席位流派初始化 2~4 人完整权威状态；
// - getPriorityPlayerId(state)   : 查询当前唯一拥有输入优先权的玩家 ID（驱动回合与跨玩家中断）；
// - getLegalActions(state, pid)  : 枚举该玩家此刻全部合法动作（UI 零校验渲染与 AI 零越界择优的唯一数据源）；
// - applyAction(state, action)   : 纯函数推进单步状态并同步产出有序视觉事件流 { nextState, events }；
// - projectPlayerView(state, id) : 按观察者席位剥离他人暗手牌与一切未翻牌堆顺序，生成防抓包透视视图；
// - serializeState(state)        : 将权威状态（含 PRNG 种子进度）序列化为存档快照；
// - deserializeState(raw)        : 校验并还原存档快照，保证离线续玩与联机房主迁移无损接续。
//
// 纯函数确定性回放公式（供自动化回归测试、联机断线续接与千局蒙特卡洛仿真依赖）：
//   给定相同初始参数 options（含整数 seed）与有序动作序列 [a_1, a_2, ..., a_n]，
//   连续折叠 s_{k} = applyAction(s_{k-1}, a_k).nextState 所得的终态及每一步 GameEvent[] 在任意平台与时间运行均 100% 逐字节一致。
//
// 回合切换生命周期与资源清零规则（endCurrentPlayerTurn -> startCurrentPlayerTurn）：
// 1. 回合末：当回合未用完的临时灵力（qi）与法力（mana）清零（永久灵石 stones 与灵草 herbs 跨回合保留，无携带上限）；
// 2. 弃牌与补抽：打出的法术区与剩余手牌（除主动点亮「留」字玉印保留的至多 1 张留牌外）全部移入个人弃牌堆，重新补抽至 5 张手牌；
// 3. 宝船推进：全局拍卖宝船顺时针前进 1 格；若踏入 O-3/O-8/O-12 坊市格则插入资源刷新与外圈明拍子状态机，拍毕再移交下家回合；
// 4. 下家回合初：若下家处于被跳过状态（因上轮发动“跳过下一回合杀人夺宝”）则消耗跳过标记并仍正常推进宝船；若处于问鼎护道态则优先进入雷劫判定。
//
// v0.3.0 核心玩法升级在主门面层的状态编排全貌（供后续扩展新模式、挑战词条或回放校验器查阅）：
// 1. 宗门遁令突围子状态机（COMBAT_TOKEN_ESCAPE）：
//    - 每位修士开局 `escapeTokens = 1`（硬上限 1 枚），从外圈山门（O-1/O-4/O-7/O-10）走 1 步退入对应独立宗门或打出《金蝉护身符》时补回 1 枚；
//    - 当外圈发起主动 PVP 或杀人夺宝且防守方 `escapeTokens >= 1` 时，不立即亮牌投 2D6，而是先进入 `COMBAT_TOKEN_ESCAPE` 交由防守方选择：
//      若选 `useToken: true` 则扣 1 枚遁令掷 `1D6 >= 3`（装备《虚空挪移令》时 100% 必成），成功即取消战斗并挪移至相邻安全格（夺宝战中原买家保住新牌）；
//      注意：若防守方正处于 `tribulationPending` 元婴护道期，遁令成功移位与战败破财逃脱一样会中断元婴渡劫并退还 1 株灵草！
// 2. 暗藏纳戒亮剑时机（Concealed Combat Treasures）：
//    - 从手牌打出 `treasure.kind === 'combat'` 且无回合初显式产灵/产法的纯攻防法宝时，入槽默认标记 `revealed = false`；
//    - 在 `projectPlayerView` 中对手仅见 `'hidden_treasure'`，直至进入 `startPvpCombat` 正式交锋或回合初进入 `TRIBULATION_DECISION` 时统一翻开 `revealed = true`。
// 3. 外圈每大轮动态双资源刷新与原位补牌：
//    - `createGame` 首轮及每次 `rotateToNextAlivePlayer` 顺位回绕使 `state.round + 1` 时，调用 `refreshOuterDynamicMapForNewRound`
//      在 9 个非坊市外圈节点上无重叠随机刷新 4 处明置奇遇迷雾（`nodeEncounters`）与 3 株明置灵草（`nodeHerbs`）；
//    - 中央 `innerRow(3)` 与 `outerRow(6)` 购牌、斩妖及坊市汰旧全部调用 `replaceCentralRowSlot` 原下标补新并写入单调递增 `enteredSeq`，
//      既保证相邻卡牌槽位零跳动，又能让万宝楼船进港时按最小 `enteredSeq` 精准淘汰在场最久的老牌。
// 4. 九天劫数挑战词条注入（ChallengeModifiers）：
//    - 支持在开局参数注入妖兽法力 +1、坊市底价 +1、AI 开局额外灵石/灵草及元婴雷劫门槛 +1（需 >= 10），与标准规则共享同一套确定性状态机。
// 5. 同源只读数值拆解导出：
//    - 额外向 UI 层导出无副作用只读计算器 `computeCombatPowerBreakdown`、`computeEscapeStoneCost` 与 `computeBreakthroughRequirement`，
//      使前端决斗面板五维战力条、买命灵石精确按钮与前人余韵冲关提示 100% 复用引擎算式，彻底杜绝前后端两套公式偏差。

import { loadGameDatabase } from '../data/loader';
import type { GameAction } from '../shared/actions';
import type { GameEvent } from '../shared/events';
import type {
  AiDifficulty,
  AiProfileId,
  CardInstance,
  ChallengeModifiers,
  FullGameState,
  LineageId,
  PlayerFullState,
  PlayerView,
} from '../shared/types';
import {
  applyPendingChoiceAction,
  getPendingChoiceLegalActions,
} from './core/pending-choices';
import { SeededRng } from './core/rng';
import {
  collectHerbFromMapNode,
  createEmptyTurnFlags,
  drawCardsForPlayer,
  fastCloneFullState,
  getPlayerLineageTier,
  getPlayerOrThrow,
  getPlayerTreasureCap,
  isTreasureConcealedOnEquip,
  refillCentralRow,
  refreshOuterDynamicMapForNewRound,
  replaceCentralRowSlot,
} from './core/state-utils';
import {
  buildProjectedPlayerView,
  deserializeFullGameState,
  projectEventsForViewer,
  serializeFullGameState,
} from './core/view-projection';
import {
  activateActionTreasure,
  executeSpellCardEffect,
  registerSpellEffects,
  registerTreasureEffects,
  triggerEncounterAtNode,
} from './effects';
import {
  advanceAuctionClockAtTurnEnd,
  applyAuctionBid,
  computeActualAuctionPayment,
  computeAuctionBasePrice,
  getLegalAuctionBidActions,
  selectAuctionCard,
} from './rules/auction';
import {
  applyBreakthroughAction,
  computeBreakthroughRequirement,
  computeTribulationFixedBonus,
  computeTribulationTargetScore,
  getLegalBreakthroughActions,
  resolveTribulationRoll,
} from './rules/breakthrough';
import {
  applyCombatReaction,
  applyDefeatChoice,
  computeCombatPowerBreakdown,
  computeEscapeStoneCost,
  findSnatchCandidates,
  getActivePvpManaCost,
  getBuyCardQiCost,
  getLegalCombatReactionActions,
  getLegalDefeatChoiceActions,
  initiateCombatOrTokenWindow,
  resolveEscapeTokenDecision,
} from './rules/combat-snatch';
import {
  analyzeBoardRouteForPlayer,
  computeNextMarketBoatEta,
  computePlayerMoveBreakdown,
  getLegalMoveOptions,
  getOuterDistance,
  type BoardRouteAnalysis,
  type MarketBoatEta,
  type PlayerMoveBreakdown,
} from './rules/map-logic';
import {
  applyLineageSkillAction,
  applyLineageUpgrade,
  getLegalLineageSkillActions,
  getLegalLineageUpgradeActions,
  getMonsterManaCost,
  resolveMonsterKill,
} from './rules/monster-lineage';

export {
  analyzeBoardRouteForPlayer,
  computeActualAuctionPayment,
  computeAuctionBasePrice,
  computeBreakthroughRequirement,
  computeCombatPowerBreakdown,
  computeEscapeStoneCost,
  computeNextMarketBoatEta,
  computePlayerMoveBreakdown,
  computeTribulationFixedBonus,
  computeTribulationTargetScore,
  getActivePvpManaCost,
  getBuyCardQiCost,
  getMonsterManaCost,
  getOuterDistance,
  getPlayerLineageTier,
  isTreasureConcealedOnEquip,
  projectEventsForViewer,
  registerSpellEffects,
  registerTreasureEffects,
  SeededRng,
  type BoardRouteAnalysis,
  type MarketBoatEta,
  type PlayerMoveBreakdown,
};

/** 开局单名入座玩家配置：若 isBot=true 且未指定 botProfile，将按席位轮询分配 4 种差异化 AI 性格 */
export interface CreateGameSeatInput {
  id: string;
  name: string;
  lineageId: LineageId;
  isBot?: boolean;
  botProfile?: AiProfileId;
}

/** 创建对局入参：seed 决定整局初始洗牌及后续所有 2D6 掷骰的确定性序列，可选附带单机难度与九天劫数挑战词条 */
export interface CreateGameOptions {
  matchId: string;
  seed: number;
  seats: CreateGameSeatInput[];
  aiDifficulty?: AiDifficulty;
  challengeModifiers?: ChallengeModifiers;
}

/** 状态跃迁双输出结构：nextState 供权威端落盘同步，events 供前端动画导演按序演出 */
export interface ActionResult {
  nextState: FullGameState;
  events: GameEvent[];
}

// 4 人局 AI 席位默认轮转分配的 4 种互补策略人格（破境冲关 / 杀伐夺宝 / 丹宝经营 / 猎妖转职）
const DEFAULT_PROFILES: AiProfileId[] = ['ascension', 'aggressor', 'alchemist', 'collector'];

/**
 * 按静态配表 copies 份数展开指定牌堆来源的所有运行时卡牌实例，并使用本局确定性 PRNG 洗混。
 * 数据样例：deckSource='inner' -> 为 copies=3 的凝神洗髓术生成 "in_xisui#1", "in_xisui#2", "in_xisui#3" 等共 24 张实例。
 */
function buildDeckInstances(
  deckSource: 'inner' | 'outer' | 'auction',
  rng: SeededRng,
): CardInstance[] {
  const db = loadGameDatabase();
  const list: CardInstance[] = [];
  for (const cfg of db.cards) {
    if (cfg.deckSource !== deckSource) continue;
    for (let i = 1; i <= cfg.copies; i++) {
      list.push({ instanceId: `${cfg.id}#${i}`, cardId: cfg.id });
    }
  }
  return rng.shuffle(list);
}

/**
 * 创建一局 2~4 人确定性新对局，并自动推进 1 号顺位玩家完成首回合抽牌进入移动阶段。
 * 开局基准契约：
 * - 每位玩家出生在对应宗门格（I-1..I-4），初始道基 3 点，初始牌库 10 张（7 吐纳 + 2 御气 + 1 流派本命卡）；
 * - 后手补偿：1/2 号顺位开局 1 灵石，3/4 号顺位开局 2 灵石；
 * - 中央明牌区初始化：内圈 3 格、外圈 6 格、坊市 3 格，万宝楼船置于 O-12。
 */
export function createGame(options: CreateGameOptions): FullGameState {
  if (options.seats.length < 2 || options.seats.length > 4) {
    throw new Error('《修仙第一步》仅支持 2~4 人对局');
  }
  const db = loadGameDatabase();
  const rng = new SeededRng(options.seed);

  // 为每位入座玩家组装初始 10 张个人牌库（7 张吐纳诀 + 2 张御气术 + 1 张本流派专属本命卡）并独立洗混
  const innerNodes = ['I-1', 'I-2', 'I-3', 'I-4'];
  const players: PlayerFullState[] = options.seats.map((seat, idx) => {
    const lin = db.lineageById[seat.lineageId];
    const starterDeck: CardInstance[] = [];
    for (let i = 1; i <= 7; i++) {
      starterDeck.push({ instanceId: `starter_tuna_p${idx}_${i}`, cardId: 'starter_tuna' });
    }
    for (let i = 1; i <= 2; i++) {
      starterDeck.push({ instanceId: `starter_yuqi_p${idx}_${i}`, cardId: 'starter_yuqi' });
    }
    starterDeck.push({
      instanceId: `${lin.signatureCardId}_p${idx}`,
      cardId: lin.signatureCardId,
    });

    return {
      id: seat.id,
      name: seat.name,
      seatIndex: idx,
      isBot: seat.isBot ?? false,
      botProfile: seat.botProfile ?? DEFAULT_PROFILES[idx % DEFAULT_PROFILES.length],
      lineageId: seat.lineageId,
      lineageLevel: 1,
      lineageBranch: null,
      realmIndex: 0,
      daoBase: 3,
      alive: true,
      nodeId: innerNodes[idx % 4],
      innerStayTurns: 0,
      qi: 0,
      mana: 0,
      // 桌游后手平衡补偿：1/2 号先手席位开局 1 灵石，3/4 号后手席位开局 2 灵石；全员开局自带 1 枚【宗门遁令】
      stones:
        (idx < 2 ? 1 : 2) +
        (seat.isBot ? (options.challengeModifiers?.aiBonusStartingStones ?? 0) : 0),
      herbs: seat.isBot ? (options.challengeModifiers?.aiBonusStartingHerbs ?? 0) : 0,
      escapeTokens: 1,
      skipNextTurn: false,
      drawPenaltyNextTurn: 0,
      tribulationPending: false,
      poisonedBy: null,
      hand: [],
      playedCards: [],
      deck: rng.shuffle(starterDeck),
      discard: [],
      treasures: [],
      trophies: [],
      turnFlags: createEmptyTurnFlags(),
    };
  });

  // 初始化三大中央牌堆并翻开首轮常驻展示列（带单调递增 enteredSeq 时间戳供原位补牌与坊市最旧牌淘汰使用）
  const seqBox = { nextRowSeq: 1 };
  const innerDeck = buildDeckInstances('inner', rng);
  const innerRow: CardInstance[] = [];
  refillCentralRow(innerDeck, null, innerRow, 3, rng, seqBox);

  const outerDeck = buildDeckInstances('outer', rng);
  const outerRow: CardInstance[] = [];
  refillCentralRow(outerDeck, null, outerRow, 6, rng, seqBox);

  const auctionDeck = buildDeckInstances('auction', rng);
  const auctionRow: CardInstance[] = [];
  refillCentralRow(auctionDeck, null, auctionRow, 3, rng, seqBox);

  // 万宝楼船（拍卖令牌）开局锚定于北冥仙城 O-12，沿 3-5-4 不规则坊市环路顺时针推进
  const startMarket = db.mapNodes.find((n) => n.isAuctionTokenStart)?.id ?? 'O-12';

  const state: FullGameState = {
    matchId: options.matchId,
    rngState: rng.state,
    playerCount: players.length,
    round: 1,
    activePlayerIndex: 0,
    phase: 'TURN_MOVE',
    players,
    nodeHerbs: {},
    nodeEncounters: {},
    nextRowSeq: seqBox.nextRowSeq,
    aiDifficulty: options.aiDifficulty ?? 'normal',
    challengeModifiers: options.challengeModifiers ? { ...options.challengeModifiers } : undefined,
    groundDrops: {},
    auctionTokenNodeId: startMarket,
    innerDeck,
    innerRow,
    outerDeck,
    outerRow,
    outerDiscard: [],
    auctionDeck,
    auctionRow,
    auctionDiscard: [],
    encounterDeck: rng.shuffle(db.encounters.map((e) => e.id)),
    banishedCards: [],
    pendingChoices: [],
    snatchWindow: null,
    tokenEscapeWindow: null,
    combat: null,
    auction: null,
    tribulation: null,
    winnerId: null,
    victoryReason: null,
  };

  // 第 1 大轮开局即在外圈 9 个非坊市动态历练格中随机刷新 4 处奇遇迷雾 + 3 株野生灵草，随后启动 1 号顺位玩家回合
  const bootEvents: GameEvent[] = [];
  refreshOuterDynamicMapForNewRound(state, rng, bootEvents);
  beginActivePlayerTurn(state, rng, bootEvents);
  // 重要：写回首回合抽牌消耗后的最新 RNG 内部指针，避免第 2 位玩家抽牌复读相同随机数序列
  state.rngState = rng.state;
  return state;
}

/** 启动当前 activePlayerIndex 玩家的回合（依次检查淘汰跳过、元婴雷劫、夺宝跳过标记，最后进入正常抽牌） */
function beginActivePlayerTurn(
  state: FullGameState,
  rng: SeededRng,
  events: GameEvent[],
): void {
  if (state.phase === 'GAME_OVER') return;
  const db = loadGameDatabase();
  const player = state.players[state.activePlayerIndex];

  // 若当前顺位席位此前已因道基归零淘汰出局，直接跳过他继续顺时针寻找下一位在世修士
  if (!player.alive) {
    rotateToNextAlivePlayer(state, rng, events);
    return;
  }

  // 1. 若挂有终极天劫护道标记且仍身处最高境后期（triggersTribulation=true）外圈，回合初优先切入天劫渡劫决策；
  //    防御性清理：若因异常状态挂着标记但人已不在最高境后期外圈，安全抹除标记转入正常回合。
  if (player.tribulationPending) {
    if (
      db.realms[player.realmIndex]?.triggersTribulation &&
      db.mapById[player.nodeId].ring === 'outer'
    ) {
      // 进入元婴雷劫渡劫台时翻开全部暗藏法宝，方便全桌与本人精准核对渡劫被动与献祭选项
      for (const eq of player.treasures) eq.revealed = true;
      state.tribulation = { playerId: player.id, rolledDice: null };
      state.phase = 'TRIBULATION_DECISION';
      return;
    }
    player.tribulationPending = false;
  }

  // 2. 若挂有夺宝跳过标记，消耗标记并直接推拍卖宝船进入回合末（不递增内圈停留计数）
  if (player.skipNextTurn) {
    player.skipNextTurn = false;
    events.push({
      type: 'TURN_STARTED',
      playerId: player.id,
      round: state.round,
      skipped: true,
    });
    finishCurrentTurnAndAdvance(state, true, rng, events);
    return;
  }

  enterNormalTurnDrawAndMove(state, player, rng, events);
}

/**
 * 进入玩家常规回合的抽牌与常驻被动结算阶段，随后停在 TURN_MOVE 等待玩家走位。
 * 关键边界：
 * 1. 内圈连续停留计数 innerStayTurns 仅在玩家于内圈实际开始正常回合时 +1（被夺宝跳过的回合不递增）；
 *    当计数达到 3（即在内圈连续开始第 3 个回合，此前已待满 2 回合）时，移动阶段将强制只能走出山路径。
 * 2. 抽牌数由基础 5 张（神符天师 6 张）扣除蛮荒霸体夺宝减抽（-2）与毒蛊药王挂毒减抽（-2），最低 0 张。
 */
function enterNormalTurnDrawAndMove(
  state: FullGameState,
  player: PlayerFullState,
  rng: SeededRng,
  events: GameEvent[],
): void {
  const db = loadGameDatabase();
  if (db.mapById[player.nodeId].ring === 'inner') {
    player.innerStayTurns += 1;
  } else {
    player.innerStayTurns = 0;
  }

  // 清空上一回合残留资源并复位单回合限次标记，同时把所有留场常驻法宝的本回合使用态复位
  player.qi = 0;
  player.mana = 0;
  player.turnFlags = createEmptyTurnFlags();
  for (const eq of player.treasures) {
    eq.usedThisTurn = false;
  }

  events.push({
    type: 'TURN_STARTED',
    playerId: player.id,
    round: state.round,
    skipped: false,
  });

  // 回合初抽牌计算样例：
  // 普通修士基础 5 张（神符天师 6 张）；若上回合触发蛮荒霸体夺宝胜（drawPenaltyNextTurn=2）且被毒蛊药王挂毒（poisonPenalty=2），
  // 则本回合实抽 max(0, 5 - 2 - 2) = 1 张，抽完后立即清零一次性 drawPenaltyNextTurn（毒蛊标记则在回合末清零）。
  const baseDraw =
    player.lineageId === 'zhen' && player.lineageLevel === 3 && player.lineageBranch === 'B'
      ? 6
      : 5;
  const poisonPenalty = player.poisonedBy ? 2 : 0;
  // 若上回合末启用了“战术留 1 张手牌蓄力”，新回合补抽 baseDraw 张后手牌最多可达 baseDraw + 1（常规 6 张 / 神符天师 7 张）
  const maxHandAfterDraw = baseDraw + (player.hand.length > 0 ? 1 : 0);
  const rawDraw = Math.max(0, baseDraw - player.drawPenaltyNextTurn - poisonPenalty);
  const drawCount = Math.max(0, Math.min(rawDraw, maxHandAfterDraw - player.hand.length));
  player.drawPenaltyNextTurn = 0;

  drawCardsForPlayer(player, drawCount, rng, events);

  // 结算场上留存法宝的回合初常驻资源产出（passiveQi / passiveMana）：
  // 常见产出样例：聚灵蒲团每回初 +1 灵力，凌虚飞舟每回初 +1 灵力 +1 移动，山河社稷图每回初 +2 灵力；
  // 剑修 Lv3-B【御剑谪仙】专属协同：只要面前装有至少 1 件任意常驻法宝（哪怕是纯战斗飞剑），每回合初额外再获 +1 灵力。
  // 这批被动灵力/法力在 TURN_MOVE 移动前即已到账，方便玩家看着当回合保底总资源规划本回合走内圈还是出外圈。
  // 结算场上常驻法宝每回被动灵力/法力 + 御剑谪仙有法宝每回 +1 灵力
  let passiveQi = 0;
  let passiveMana = 0;
  for (const eq of player.treasures) {
    const t = db.cardById[eq.cardId].treasure;
    if (!t) continue;
    passiveQi += t.passiveQi;
    passiveMana += t.passiveMana;
    // 若战斗法宝附带回合初显式灵力/法力产出（如赤霄灵剑/诛仙古剑阵），产出资源瞬间自动现形亮明
    if (t.passiveQi > 0 || t.passiveMana > 0) {
      eq.revealed = true;
    }
  }
  if (
    player.lineageId === 'jian' &&
    player.lineageLevel === 3 &&
    player.lineageBranch === 'B' &&
    player.treasures.length > 0
  ) {
    passiveQi += 1;
  }
  player.qi += passiveQi;
  player.mana += passiveMana;

  state.phase = 'TURN_MOVE';
}

/**
 * 结束当前玩家回合：
 * 1. 若非因夺宝被跳过的空回合（!wasSkipped），将该玩家本回合已打出的普通法术（playedCards）与剩余未打手牌（hand）
 *    一并归入个人弃牌堆，清零当回合临时灵力/法力，并解除本回合已承受完毕的毒蛊减抽状态；
 * 2. 推进万宝楼船沿外圈顺时针走 1 格：若踏入 O-4/O-8/O-12 坊市格且外圈有人，状态机暂停在 AUCTION_SELECT 等待竞拍；
 *    若未触发坊市或外圈空无一人，直接顺时针轮转启动下一位存活修士的新回合。
 */
function finishCurrentTurnAndAdvance(
  state: FullGameState,
  wasSkipped: boolean,
  rng: SeededRng,
  events: GameEvent[],
  keepCardInstanceId?: string,
): void {
  const player = state.players[state.activePlayerIndex];
  if (!wasSkipped) {
    if (player.playedCards.length > 0) {
      player.discard.push(...player.playedCards);
      player.playedCards = [];
    }
    if (player.hand.length > 0) {
      // 战术留牌蓄力契约：若玩家在结束回合时显式指定保留 1 张当前手牌（keepCardInstanceId），
      // 则仅将该张牌留存在手牌中带入下一回合（下回合并新抽 5 张形成 6 牌爆发），其余未打手牌照常归入个人弃牌堆。
      const keptCard = keepCardInstanceId
        ? player.hand.find((c) => c.instanceId === keepCardInstanceId)
        : undefined;
      for (const hc of player.hand) {
        if (!keptCard || hc.instanceId !== keptCard.instanceId) {
          player.discard.push(hc);
        }
      }
      player.hand = keptCard ? [keptCard] : [];
    }
    player.qi = 0;
    player.mana = 0;
    player.poisonedBy = null;
  }

  const pausedForAuction = advanceAuctionClockAtTurnEnd(state, rng, events);
  if (!pausedForAuction) {
    rotateToNextAlivePlayer(state, rng, events);
  }
}

/**
 * 按顺时针席位单步轮转至下一位存活玩家并启动其回合。
 * 轮次递增契约：每次仅单步推进 `(prevIdx + 1) % total`，仅当顺位索引回绕（`nextIdx <= prevIdx`，即跨过 0 号首席进入新一圈）时，
 * 全局 `round + 1` 并刷新一次外圈动态地图（杜绝某席位淘汰后跳过下家或 0 号席淘汰后跨圈双加轮次）。
 */
function rotateToNextAlivePlayer(
  state: FullGameState,
  rng: SeededRng,
  events: GameEvent[],
): void {
  if (state.phase === 'GAME_OVER') return;
  const total = state.players.length;
  for (let step = 0; step < total; step++) {
    const prevIdx = state.activePlayerIndex;
    const nextIdx = (prevIdx + 1) % total;
    if (nextIdx <= prevIdx) {
      state.round += 1;
      refreshOuterDynamicMapForNewRound(state, rng, events);
    }
    state.activePlayerIndex = nextIdx;
    if (state.players[nextIdx].alive) {
      beginActivePlayerTurn(state, rng, events);
      return;
    }
  }
}

/**
 * 返回当前拥有最高操作优先权的唯一玩家 ID（游戏结束时返回 null）。
 * 权威房间与单机循环均依据此函数决定：当前究竟该等待哪位真人客户端发包，或是由哪位托管 AI 代打一步。
 */
export function getPriorityPlayerId(state: FullGameState): string | null {
  if (state.phase === 'GAME_OVER') return null;

  // 挂起栈优先级高于一切主阶段：注意 LOOT_DEFEATED 虽记录了败者 ID，但挑拣战利品的操作权属于胜者 winnerId！
  if (state.pendingChoices.length > 0) {
    const top = state.pendingChoices[state.pendingChoices.length - 1];
    return top.kind === 'LOOT_DEFEATED' ? top.winnerId : top.playerId;
  }

  switch (state.phase) {
    // 回合初元婴雷劫：由挂有护道标记的渡劫者本人决定献祭几件法宝
    case 'TRIBULATION_DECISION':
      return state.tribulation?.playerId ?? null;
    // 场外夺宝窗口：按顺时针候选队列逐一询问当前索引对应的外圈邻近修士
    case 'INTERRUPT_SNATCH':
      return state.snatchWindow
        ? state.snatchWindow.candidatePlayerIds[state.snatchWindow.currentPromptIndex]
        : null;
    // 开战前宗门遁令突围询问：由被主动攻击的目标或被夺宝的原买家响应
    case 'COMBAT_TOKEN_ESCAPE':
      return state.tokenEscapeWindow?.defenderId ?? null;
    // 2D6 决斗反应窗口：严格遵守规则 6“攻方先执行 0..N 次反应并结束，再由守方执行 0..N 次反应”
    case 'COMBAT_REACTION':
      if (!state.combat) return null;
      return state.combat.stage === 'attacker_react'
        ? state.combat.attackerId
        : state.combat.defenderId;
    // 决斗败北结算：由败者本人选择破财消灾、重伤退回宗门或交保命法宝
    case 'COMBAT_DEFEAT_CHOICE':
      return state.combat?.loserId ?? null;
    // 坊市明拍：先由起拍人挑选拍品，再由竞拍环当前轮值玩家叫价或让过
    case 'AUCTION_SELECT':
      return state.auction?.initiatorId ?? null;
    case 'AUCTION_BID':
      return state.auction?.currentTurnPlayerId ?? null;
    // 常规移动与行动主阶段：归属当前回合活跃玩家
    case 'TURN_MOVE':
    case 'TURN_ACTION':
      return state.players[state.activePlayerIndex]?.id ?? null;
    default:
      return null;
  }
}

/** 获取指定玩家在当前状态下的全部合法动作列表（非优先权玩家恒返回空数组，供 UI 零校验直接渲染交互入口） */
export function getLegalActions(state: FullGameState, playerId: string): GameAction[] {
  if (getPriorityPlayerId(state) !== playerId) {
    return [];
  }
  const db = loadGameDatabase();
  const player = getPlayerOrThrow(state, playerId);

  if (state.pendingChoices.length > 0) {
    return getPendingChoiceLegalActions(state, player);
  }

  switch (state.phase) {
    // 元婴雷劫阶段：若场上装有东皇残钟，提供直接放逐保送飞升选项；同时提供献祭 0..N 件法宝掷骰选项
    case 'TRIBULATION_DECISION': {
      const actions: GameAction[] = [];
      const donghuang = player.treasures.find((t) => t.cardId === 'auc_donghuang');
      if (donghuang) {
        actions.push({
          type: 'RESOLVE_TRIBULATION',
          playerId,
          useDonghuangInstanceId: donghuang.instanceId,
        });
      }
      // 按位掩码枚举 0..N 件法宝的全部自选献祭子集（保持槽位原顺序，支持玩家跳过高渡劫被动法宝单独献祭循环法宝）
      const ids = player.treasures.map((t) => t.instanceId);
      const maskLimit = 1 << ids.length;
      for (let mask = 0; mask < maskLimit; mask++) {
        const picked: string[] = [];
        for (let i = 0; i < ids.length; i++) {
          if ((mask & (1 << i)) !== 0) {
            picked.push(ids[i]);
          }
        }
        actions.push({
          type: 'RESOLVE_TRIBULATION',
          playerId,
          sacrificeTreasureIds: picked,
        });
      }
      return actions;
    }

    // 场外杀人夺宝询问：仅二元决策（宣告跳过下回合开抢 vs 放弃让过）
    case 'INTERRUPT_SNATCH':
      return [
        { type: 'DECLARE_SNATCH', playerId, snatch: true },
        { type: 'DECLARE_SNATCH', playerId, snatch: false },
      ];

    // 开战前宗门遁令突围窗口：二选一（捏碎 1 枚遁令投 1D6>=3 免战突围 vs 保留遁令迎战）
    case 'COMBAT_TOKEN_ESCAPE':
      return [
        { type: 'USE_ESCAPE_TOKEN', playerId, useToken: true },
        { type: 'USE_ESCAPE_TOKEN', playerId, useToken: false },
      ];

    // 决斗攻守反应窗口：委托 combat-snatch 枚举可用战斗法宝、剑狂重投、天师焚符、巨灵爆宝及 pass
    case 'COMBAT_REACTION':
      return getLegalCombatReactionActions(state, player);

    // 决斗败北强制逃脱：委托 combat-snatch 枚举保命法宝、破财消灾外圈空格与重伤退回宗门格
    case 'COMBAT_DEFEAT_CHOICE':
      return getLegalDefeatChoiceActions(state, player);

    // 坊市选拍品阶段：从常驻翻开的 3 张稀有拍品中择一起拍
    case 'AUCTION_SELECT':
      return state.auctionRow.map((c) => ({
        type: 'AUCTION_SELECT_CARD',
        playerId,
        instanceId: c.instanceId,
      }));

    // 坊市顺时针叫价阶段：按实付优惠动态计算可承受报价上限并附带 pass 放弃项
    case 'AUCTION_BID':
      return getLegalAuctionBidActions(state, player);

    // 常规移动阶段：输出所有满足 1..maxMove 步数及内圈第 3 回合强制出山约束的落点与最优采草路径
    case 'TURN_MOVE':
      return getLegalMoveOptions(state, player).map((opt) => ({
        type: 'MOVE',
        playerId,
        targetNodeId: opt.targetNodeId,
        path: opt.path,
      }));

    // 常规行动主阶段（TURN_ACTION）：玩家可按任意战术顺序自由组合以下 6 大类动作，不限出牌与买牌次数
    // （仅灵力冲关、流派主动神通、外圈主动 PVP 攻击三项受每回合 1 次 turnFlags 限额约束）：
    case 'TURN_ACTION': {
      const actions: GameAction[] = [];
      const cap = getPlayerTreasureCap(player);
      const inInner = db.mapById[player.nodeId].ring === 'inner';

      // 1. 打出手牌（功法牌除瓶颈阶《大梦千秋功》防空打自毁外均可打；法宝仅在未满槽时可装备，槽满须先卸下或激发腾位）
      for (const card of player.hand) {
        const cfg = db.cardById[card.cardId];
        if (cfg.category === 'spell') {
          if (
            card.cardId === 'auc_dameng' &&
            (player.realmIndex >= db.realms.length - 1 || db.realms[player.realmIndex]?.isBottleneck)
          ) {
            continue;
          }
          actions.push({ type: 'PLAY_CARD', playerId, instanceId: card.instanceId });
        } else if (cfg.category === 'treasure' && player.treasures.length < cap) {
          actions.push({ type: 'PLAY_CARD', playerId, instanceId: card.instanceId });
        }
      }

      // 2. 主动卸下循环法宝腾位 + 激发场上 action 时机的资源法宝/已过瓶颈期仙丹
      // 防误触细节：紫府破婴丹（auc_poyingdan）及尚未跨过对应瓶颈的筑基丹/结金丹不在单点激发列表中暴露，
      // 而是统一收敛在 BREAKTHROUGH 冲关选项中配套服用，彻底防止玩家误点空吃仙丹白白放逐！
      for (const eq of player.treasures) {
        const t = db.cardById[eq.cardId].treasure;
        if (!t) continue;
        if (t.lifecycle === 'cycle') {
          actions.push({
            type: 'UNEQUIP_CYCLE_TREASURE',
            playerId,
            instanceId: eq.instanceId,
          });
        }
        if (
          t.activeTiming === 'action' &&
          !(player.turnFlags.activatedTreasureIds ?? []).includes(eq.instanceId)
        ) {
          if (eq.cardId === 'out_jiuqiao') {
            actions.push({
              type: 'ACTIVATE_TREASURE',
              playerId,
              instanceId: eq.instanceId,
              mode: 'discount',
            });
            actions.push({
              type: 'ACTIVATE_TREASURE',
              playerId,
              instanceId: eq.instanceId,
              mode: 'herb',
            });
          } else if (eq.cardId === 'auc_zhujidan') {
            if (player.realmIndex >= 3 && !db.realms[player.realmIndex].isBottleneck) {
              actions.push({ type: 'ACTIVATE_TREASURE', playerId, instanceId: eq.instanceId });
            }
          } else if (eq.cardId === 'auc_jiedandan') {
            if (player.realmIndex >= 6 && !db.realms[player.realmIndex].isBottleneck) {
              actions.push({ type: 'ACTIVATE_TREASURE', playerId, instanceId: eq.instanceId });
            }
          } else if (eq.cardId !== 'auc_poyingdan') {
            actions.push({ type: 'ACTIVATE_TREASURE', playerId, instanceId: eq.instanceId });
          }
        }
      }

      // 3. 按内外圈空间隔离权限购买卡牌与外圈斩妖（规则 1 & 规则 4）：
      //    - 身处内圈宗门（I-1..I-4）仅可购买 innerRow 3 格宗门牌，彻底屏蔽外圈牌列与斩妖入口；
      //    - 身处外圈大荒（O-1..O-12）仅可购买 outerRow 6 格中的非妖兽牌，或花费法力斩杀其中的妖兽牌。
      // 内圈与外圈购买结算分流：
      // - 内圈宗门（inInner=true）：宗门属于绝对安全禁武区，买下的宗门牌直接平安落入买家个人弃牌堆，且宗门牌库无弃牌重洗（买空即止）；
      // - 外圈大荒（inInner=false）：大荒丛林法则下财不露白，买牌瞬间触发顺时针邻近修士（<=2格，诡道阴魔<=3格）夺宝侦测！
      if (inInner) {
        for (const c of state.innerRow) {
          if (player.qi >= getBuyCardQiCost(player, c.cardId)) {
            actions.push({ type: 'BUY_CARD', playerId, instanceId: c.instanceId });
          }
        }
      } else {
        for (const c of state.outerRow) {
          const cfg = db.cardById[c.cardId];
          if (cfg.category === 'monster') {
            if (player.mana >= getMonsterManaCost(player, c.cardId, state)) {
              actions.push({ type: 'SLAY_MONSTER', playerId, instanceId: c.instanceId });
            }
          } else if (player.qi >= getBuyCardQiCost(player, c.cardId)) {
            actions.push({ type: 'BUY_CARD', playerId, instanceId: c.instanceId });
          }
        }
      }

      // 4. 灵力冲关（含主动多烧草省灵力与前人余韵减费）、功法升级、流派主动神通
      actions.push(...getLegalBreakthroughActions(player, state));
      actions.push(...getLegalLineageUpgradeActions(player));
      actions.push(...getLegalLineageSkillActions(state, player));

      // 5. 外圈主动攻击相邻（<=1 格，含同格距离 0）存活玩家：
      //    每回合限发动 1 次（activeAttackUsed=false），且本回合未因奇遇强夺灵草触发禁武惩罚（disablePvpAttack=false）。
      if (
        !inInner &&
        !player.turnFlags.activeAttackUsed &&
        !player.turnFlags.disablePvpAttack
      ) {
        for (const other of state.players) {
          if (!other.alive || other.id === player.id) continue;
          if (getOuterDistance(player.nodeId, other.nodeId) <= 1) {
            const manaCost = getActivePvpManaCost(player, other);
            if (player.mana >= manaCost) {
              actions.push({
                type: 'INITIATE_PVP',
                playerId,
                targetPlayerId: other.id,
              });
            }
          }
        }
      }

      // 6. 结束行动阶段：
      // - 首先推入默认不留牌的 `{ type: 'END_TURN', playerId }`（供超时防烧绳与常规收官优先命中）；
      // - 随后为当前手牌中的每一张卡显式枚举 `{ type: 'END_TURN', playerId, keepCardInstanceId }`，
      //   确保玩家锁定战术留牌（如将《斩妖剑气》留到下回合爆发）后点击结束回合时，100% 通过 RoomController 权威 JSON 合法性门禁。
      actions.push({ type: 'END_TURN', playerId });
      for (const handCard of player.hand) {
        actions.push({
          type: 'END_TURN',
          playerId,
          keepCardInstanceId: handCard.instanceId,
        });
      }
      return actions;
    }

    // 兜底保护分支：覆盖 GAME_OVER 等无需输入的终态
    default:
      return [];
  }
}

/**
 * O(1) 严格阶段与挂起栈动作类型门禁：
 * 确保直调 applyAction（不经 RoomController JSON 白名单，如单测或教学传输）时，绝不允许跨阶段偷发 END_TURN / PLAY_CARD 等越界动作。
 */
function assertActionMatchesPhase(state: FullGameState, action: GameAction): void {
  if (state.phase === 'GAME_OVER') {
    throw new Error('对局已结束，拒绝执行任何后续动作');
  }
  if (state.pendingChoices.length > 0) {
    const top = state.pendingChoices[state.pendingChoices.length - 1];
    const expectedByPending: Record<typeof top.kind, GameAction['type']> = {
      ENCOUNTER_PICK_CARD: 'RESOLVE_ENCOUNTER_PICK',
      ENCOUNTER_CHOOSE_OPTION: 'RESOLVE_ENCOUNTER_OPTION',
      DISCARD_HAND: 'RESOLVE_DISCARD_HAND',
      BANISH_CARDS: 'RESOLVE_BANISH_CARDS',
      TELEPORT_OUTER: 'RESOLVE_TELEPORT',
      CLAIM_OUTER_CARD: 'RESOLVE_CLAIM_OUTER_CARD',
      JIUQIAO_MODE: 'ACTIVATE_TREASURE',
      POISON_RESPONSE: 'RESOLVE_POISON_RESPONSE',
      LOOT_DEFEATED: 'RESOLVE_LOOT_CHOICE',
    };
    if (action.type !== expectedByPending[top.kind]) {
      throw new Error(`挂起选择 ${top.kind} 期间拒绝不匹配动作: ${action.type}`);
    }
    return;
  }

  const allowedInTurnAction = new Set<GameAction['type']>([
    'PLAY_CARD',
    'UNEQUIP_CYCLE_TREASURE',
    'ACTIVATE_TREASURE',
    'BUY_CARD',
    'SLAY_MONSTER',
    'BREAKTHROUGH',
    'UPGRADE_LINEAGE',
    'USE_LINEAGE_SKILL',
    'INITIATE_PVP',
    'END_TURN',
  ]);

  const valid =
    (state.phase === 'TURN_MOVE' && action.type === 'MOVE') ||
    (state.phase === 'TURN_ACTION' && allowedInTurnAction.has(action.type)) ||
    (state.phase === 'INTERRUPT_SNATCH' && action.type === 'DECLARE_SNATCH') ||
    (state.phase === 'COMBAT_TOKEN_ESCAPE' && action.type === 'USE_ESCAPE_TOKEN') ||
    (state.phase === 'COMBAT_REACTION' && action.type === 'COMBAT_REACT') ||
    (state.phase === 'COMBAT_DEFEAT_CHOICE' && action.type === 'CHOOSE_DEFEAT_OUTCOME') ||
    (state.phase === 'AUCTION_SELECT' && action.type === 'AUCTION_SELECT_CARD') ||
    (state.phase === 'AUCTION_BID' && action.type === 'AUCTION_PLACE_BID') ||
    (state.phase === 'TRIBULATION_DECISION' && action.type === 'RESOLVE_TRIBULATION');

  if (!valid) {
    throw new Error(`阶段门禁拦截：当前阶段 ${state.phase} 不允许执行动作 ${action.type}`);
  }
}

/**
 * 纯函数状态转移主入口：校验优先权归属与阶段门禁，在深拷贝状态副本上应用 action，输出 { nextState, events }。
 * 幂等与不可变保证：绝不原地修改入参 prevState，调用方可安全保留历史快照用于回放或撤销对比。
 */
export function applyAction(prevState: FullGameState, action: GameAction): ActionResult {
  const priorityId = getPriorityPlayerId(prevState);
  if (priorityId !== action.playerId) {
    throw new Error(`非法动作归属：当前优先权为 ${priorityId}，收到 ${action.playerId}`);
  }
  assertActionMatchesPhase(prevState, action);

  // 深度克隆入参状态并从快照 rngState 恢复确定性随机数发生器，确保每次 applyAction 均为零外部状态依赖的纯函数
  const state = fastCloneFullState(prevState);
  const db = loadGameDatabase();
  const rng = new SeededRng(state.rngState);
  const events: GameEvent[] = [];
  const actor = getPlayerOrThrow(state, action.playerId);

  // 若动作属于 RESOLVE_* 挂起栈响应（如奇遇选牌、抽牌后弃牌、洗髓删牌、缩地成寸瞬移、重伤掠夺等），
  // 优先委托给 pending-choices 子状态机消费栈顶项，并在玩家因奇遇阵亡时自动触发顺位轮转。
  const pendingRes = applyPendingChoiceAction(state, actor, action, rng, events);
  if (pendingRes.handled) {
    if (pendingRes.needRotateNextPlayer && state.phase !== 'GAME_OVER') {
      finishCurrentTurnAndAdvance(state, false, rng, events);
    }
    state.rngState = rng.state;
    return { nextState: state, events };
  }

  switch (action.type) {
    // 常规移动阶段落子：
    // 1. 校验目标节点属于 getLegalMoveOptions（内含 0 步拦截、折返拦截与内圈 3 回合强制出山拦截）；
    // 2. 若玩家跨入外圈，立即将 innerStayTurns 清零；
    // 3. 依次结算：御剑谪仙中间路径顺手采草（限 1 株） -> 拾取地面天劫/奇遇遗物 -> 终点停留采草或翻大荒奇遇。
    case 'MOVE': {
      const legal = getLegalMoveOptions(state, actor).find(
        (m) => m.targetNodeId === action.targetNodeId,
      );
      if (!legal) throw new Error(`非法移动目标: ${action.targetNodeId}`);

      const fromNodeId = actor.nodeId;
      const usedPath = action.path?.length >= 1 ? action.path : legal.path;
      const stayedInPlace = fromNodeId === action.targetNodeId;
      actor.nodeId = action.targetNodeId;
      actor.turnFlags.hasMoved = true;

      const destNode = db.mapById[actor.nodeId];
      if (destNode.ring === 'outer') {
        actor.innerStayTurns = 0;
      } else if (!stayedInPlace) {
        // 从外圈山门格走 1 步退入内圈独立宗门：停留计数归 0（使后续仍可连续原地闭关满 3 回合）并立即补满 1 枚【宗门遁令】！
        actor.innerStayTurns = 0;
        actor.escapeTokens = 1;
      }

      events.push({
        type: 'PLAYER_MOVED',
        playerId: actor.id,
        fromNodeId,
        toNodeId: actor.nodeId,
        path: usedPath,
        isTeleport: false,
      });

      // 御剑谪仙（剑修 Lv3-B）：路过中间有草节点顺手采 1 株/回合
      if (
        !stayedInPlace &&
        actor.lineageId === 'jian' &&
        actor.lineageLevel === 3 &&
        actor.lineageBranch === 'B' &&
        !actor.turnFlags.passHerbPicked
      ) {
        for (const midId of usedPath.slice(1, -1)) {
          if ((state.nodeHerbs[midId] ?? 0) > 0) {
            collectHerbFromMapNode(state, actor, midId, events);
            actor.turnFlags.passHerbPicked = true;
            break;
          }
        }
      }

      // 拾取落脚格可能存在的天劫/奇遇淘汰遗物
      const drop = state.groundDrops[actor.nodeId];
      if (drop && (drop.stones > 0 || drop.herbs > 0)) {
        actor.stones += drop.stones;
        actor.herbs += drop.herbs;
        delete state.groundDrops[actor.nodeId];
      }

      // 落脚格动态资源与奇遇结算：
      // - 若该格当前刷有明置灵草（nodeHerbs > 0），停留立即采集 1 株；
      // - 若该格当前刷有奇遇迷雾（nodeEncounters[nodeId] === true，或扩展包静态 encounter 格），消耗该处迷雾并暗翻奇遇卡！
      if ((state.nodeHerbs[actor.nodeId] ?? 0) > 0) {
        collectHerbFromMapNode(state, actor, actor.nodeId, events);
      }
      if (
        !stayedInPlace &&
        destNode.ring === 'outer' &&
        (state.nodeEncounters?.[actor.nodeId] || destNode.type === 'encounter')
      ) {
        delete state.nodeEncounters[actor.nodeId];
        state.phase = 'TURN_ACTION';
        triggerEncounterAtNode(state, actor, rng);
      } else {
        state.phase = 'TURN_ACTION';
      }
      break;
    }

    // 行动阶段从手牌打出一张牌：
    // - 若为法宝卡（category === 'treasure'），直接挂入面前常驻法宝槽（万年灵药匣等在此刻即时发放 onEquipHerbs 入场灵草）；
    // - 若为普通法术/秘术，执行原子效果后暂存入当回合出牌区 playedCards（大梦千秋功直接放逐），
    //   严守规则 2“回合末手牌与普通法术一并进弃牌堆”，杜绝同回合抽牌重洗把刚打出的过牌法术又抽回来无限刷灵力。
    case 'PLAY_CARD': {
      const hIdx = actor.hand.findIndex((c) => c.instanceId === action.instanceId);
      if (hIdx < 0) throw new Error(`手牌不存在: ${action.instanceId}`);
      const [card] = actor.hand.splice(hIdx, 1);
      const cfg = db.cardById[card.cardId];

      if (cfg.category === 'treasure') {
        if (actor.treasures.length >= getPlayerTreasureCap(actor)) {
          throw new Error('常驻法宝槽已满，不可直接装备');
        }
        // 战斗法宝默认【暗藏纳戒】（revealed: false）盖伏入槽，隐藏真实战力与免死底牌，直至开战或产出每回法力/渡劫时亮明！
        const isConcealedCombat = isTreasureConcealedOnEquip(card.cardId);
        actor.treasures.push({
          instanceId: card.instanceId,
          cardId: card.cardId,
          usedThisTurn: false,
          revealed: !isConcealedCombat,
        });
        if (cfg.treasure?.onEquipHerbs) {
          actor.herbs += cfg.treasure.onEquipHerbs;
          events.push({
            type: 'RESOURCE_CHANGED',
            playerId: actor.id,
            herbsDelta: cfg.treasure.onEquipHerbs,
            reason: 'equip_treasure_herbs',
          });
        }
        events.push({
          type: 'CARD_PLAYED',
          playerId: actor.id,
          cardId: card.cardId,
          instanceId: card.instanceId,
          equippedAsTreasure: true,
          concealed: isConcealedCombat,
        });
      } else {
        events.push({
          type: 'CARD_PLAYED',
          playerId: actor.id,
          cardId: card.cardId,
          instanceId: card.instanceId,
          equippedAsTreasure: false,
        });
        const { banishPlayedCard } = executeSpellCardEffect(state, actor, card, rng, events);
        if (banishPlayedCard) {
          state.banishedCards.push(card);
          events.push({
            type: 'CARDS_BANISHED',
            playerId: actor.id,
            cardIds: [card.cardId],
            reason: 'self_banish_spell',
          });
        } else {
          actor.playedCards.push(card);
        }
      }
      break;
    }

    // 主动卸下在场循环法宝（仅用于常驻槽已满时腾出空位装备新法宝，不触发该法宝的主动弃置爆发效果）
    case 'UNEQUIP_CYCLE_TREASURE': {
      const tIdx = actor.treasures.findIndex((t) => t.instanceId === action.instanceId);
      if (tIdx < 0) throw new Error('未找到要卸下的循环法宝');
      const cfg = db.cardById[actor.treasures[tIdx].cardId];
      if (cfg.treasure?.lifecycle !== 'cycle') {
        throw new Error('仅循环法宝可主动卸入弃牌堆');
      }
      const [removed] = actor.treasures.splice(tIdx, 1);
      actor.discard.push({ instanceId: removed.instanceId, cardId: removed.cardId });
      break;
    }

    // 主动激发在场资源法宝的标记技能（循环法宝结算后进弃牌堆，一次性法宝结算后永久放逐）
    case 'ACTIVATE_TREASURE':
      activateActionTreasure(state, actor, action.instanceId, action.mode, rng, events);
      break;

    // 花费灵力从当前所在环（内圈 3 格 / 外圈 6 格）购买非妖兽牌：
    // 关键时序契约（规则 5）：外圈买牌必须“先补齐外圈 6 格新牌列”，随后再顺时针询问距离 <=2（诡道阴魔 <=3）且无跳标的外圈修士是否夺宝；
    // 若无人可抢则直接归入买家弃牌堆，否则将所购卡牌悬置在 snatchWindow 中等待夺宝窗口裁决。
    case 'BUY_CARD': {
      const inInner = db.mapById[actor.nodeId].ring === 'inner';
      const row = inInner ? state.innerRow : state.outerRow;
      const cIdx = row.findIndex((c) => c.instanceId === action.instanceId);
      if (cIdx < 0) throw new Error('所购卡牌不在当前环牌列中');
      const targetCard = row[cIdx];
      const cfg = db.cardById[targetCard.cardId];
      if (cfg.category === 'monster') throw new Error('妖兽卡不可用灵力购买');

      // 校验并扣减实付灵力（含阵符修首次购牌 -1 与器修买法宝 -1），随即将 zhenFirstBuyUsed 置位防止同回合二次购牌重复减费
      const cost = getBuyCardQiCost(actor, targetCard.cardId);
      if (actor.qi < cost) throw new Error('购买卡牌灵力不足');

      actor.qi -= cost;
      actor.turnFlags.zhenFirstBuyUsed = true;

      if (inInner) {
        // 原位槽位补牌：新宗门牌直接补在 cIdx 原位置，其余槽位卡牌顺序零跳动
        replaceCentralRowSlot(state, state.innerDeck, null, state.innerRow, cIdx, rng);
        actor.discard.push(targetCard);
        events.push({
          type: 'CARD_BOUGHT',
          playerId: actor.id,
          cardId: targetCard.cardId,
          costPaid: cost,
          ring: 'inner',
        });
      } else {
        // 外圈买牌原位补新后再询问邻近修士是否跳过下回合杀人夺宝
        replaceCentralRowSlot(state, state.outerDeck, state.outerDiscard, state.outerRow, cIdx, rng);
        events.push({
          type: 'CARD_BOUGHT',
          playerId: actor.id,
          cardId: targetCard.cardId,
          costPaid: cost,
          ring: 'outer',
        });
        const snatchers = findSnatchCandidates(state, actor);
        if (snatchers.length > 0) {
          state.snatchWindow = {
            buyerId: actor.id,
            purchasedCard: targetCard,
            candidatePlayerIds: snatchers,
            currentPromptIndex: 0,
          };
          state.phase = 'INTERRUPT_SNATCH';
        } else {
          actor.discard.push(targetCard);
        }
      }
      break;
    }

    // 外圈花费法力斩杀妖兽：剑修首次斩杀原始费用 >=4 法力的大妖自动消费本回合 1 次减费名额
    case 'SLAY_MONSTER': {
      if (db.mapById[actor.nodeId].ring !== 'outer') throw new Error('内圈禁止斩妖');
      const mIdx = state.outerRow.findIndex((c) => c.instanceId === action.instanceId);
      if (mIdx < 0) throw new Error('目标妖兽不在外圈牌列');
      const monCard = state.outerRow[mIdx];
      const baseCost = db.cardById[monCard.cardId].cost;
      const cost = getMonsterManaCost(actor, monCard.cardId, state);
      if (actor.mana < cost) throw new Error('斩妖法力不足');

      actor.mana -= cost;
      // 剑修《太白剑诀》大妖减费核销：仅当妖兽牌面原始法力费用 baseCost >= 4 且本回合尚未用过减费时，
      // 才将 jianDiscountUsed 置为 true（斩杀 2~3 费小妖本身未享减免，故保留该减费额度给同回合后续大妖或主动 PVP 使用）。
      if (actor.lineageId === 'jian' && baseCost >= 4 && !actor.turnFlags.jianDiscountUsed) {
        actor.turnFlags.jianDiscountUsed = true;
      }
      resolveMonsterKill(state, actor, monCard, cost, mIdx, rng, events);
      break;
    }

    // 灵力冲关破境：若在结丹后期（刻度 8）成功提交元婴引劫，必须立即强制结束本回合进入一轮护道期
    case 'BREAKTHROUGH': {
      const { endTurnImmediately } = applyBreakthroughAction(
        state,
        actor,
        action.burnHerbs,
        action.useTreasureInstanceId,
        events,
      );
      // 元婴引劫特例：按照规则 3，玩家在结丹后期外圈交齐 10灵+3草引动元婴雷劫后，
      // 必须立刻强制结束当前回合（哪怕手里还有未打完的手牌或剩余法力），全身心转入一轮高危护道期迎接全桌围猎！
      if (endTurnImmediately) {
        finishCurrentTurnAndAdvance(state, false, rng, events);
      }
      break;
    }

    // 消耗极小满足战利品子集晋升流派功法（Lv1->Lv2 或 Lv2->Lv3 双分支永久转职）
    case 'UPGRADE_LINEAGE':
      applyLineageUpgrade(
        state,
        actor,
        action.targetLevel,
        action.branch,
        action.trophyIds,
        events,
      );
      break;

    // 发动流派专属主动神通（九转丹圣烧草、毒蛊药王施毒、魔修献祭战利品、破界巨灵爆循环法宝秒妖兽）
    case 'USE_LINEAGE_SKILL':
      applyLineageSkillAction(state, actor, action, rng, events);
      break;

    // 外圈主动发起 1v1 零手牌决斗（每回合限 1 次，且受受伤灵兽托孤奇遇强夺灵草后的禁武标记约束）
    case 'INITIATE_PVP': {
      // 校验外圈主动进攻三大硬性门槛：本回合未攻过、未中奇遇禁武、且与目标在外圈环形距离 <=1（同格为 0 亦合法）
      const defender = getPlayerOrThrow(state, action.targetPlayerId);
      if (
        actor.turnFlags.activeAttackUsed ||
        actor.turnFlags.disablePvpAttack ||
        getOuterDistance(actor.nodeId, defender.nodeId) > 1
      ) {
        throw new Error('不满足外圈主动攻击条件');
      }
      const manaCost = getActivePvpManaCost(actor, defender);
      if (actor.mana < manaCost) throw new Error('主动攻击法力不足');

      // 主动 PVP 进攻扣费与状态标记：
      // 置位 activeAttackUsed=true 锁死每回合最多主动出击 1 次；置位 hasSlainOrAttacked=true 使后续再打养剑术不再享和平灵力加成；
      // 剑修若此前未在斩大妖时用掉首次法力减免，本次主动进攻已享受 -1 法力优惠，同步核销 jianDiscountUsed。
      actor.mana -= manaCost;
      actor.turnFlags.activeAttackUsed = true;
      actor.turnFlags.hasSlainOrAttacked = true;
      if (actor.lineageId === 'jian' && !actor.turnFlags.jianDiscountUsed) {
        actor.turnFlags.jianDiscountUsed = true;
      }
      initiateCombatOrTokenWindow(state, 'active_attack', actor, defender, null, rng, events);
      break;
    }

    // 玩家主动宣告结束行动阶段：支持可选保留 1 张手牌蓄力至下回合，回收其余法术与手牌入弃牌堆，并推进万宝楼船顺时针走 1 格
    case 'END_TURN':
      finishCurrentTurnAndAdvance(state, false, rng, events, action.keepCardInstanceId);
      break;

    // 场外夺宝顺时针询问响应（规则 5 边界：每次买牌至多触发 1 次夺宝）：
    // - 首个选择 snatch=true 的候选人立即挂上 skipNextTurn=true 标记，关闭询问队列并进入遁令突围窗口或 2D6 决斗；
    // - 选择 snatch=false 则顺延询问下一位候选人；若全员放弃，卡牌平安落入原买家弃牌堆并恢复买家行动阶段。
    case 'DECLARE_SNATCH': {
      const win = state.snatchWindow!;
      const buyer = getPlayerOrThrow(state, win.buyerId);
      if (action.snatch) {
        actor.skipNextTurn = true;
        state.snatchWindow = null;
        events.push({
          type: 'SNATCH_DECLARED',
          snatcherId: actor.id,
          buyerId: buyer.id,
          cardId: win.purchasedCard.cardId,
        });
        initiateCombatOrTokenWindow(state, 'snatch', actor, buyer, win.purchasedCard, rng, events);
      } else if (win.currentPromptIndex + 1 < win.candidatePlayerIds.length) {
        win.currentPromptIndex += 1;
      } else {
        buyer.discard.push(win.purchasedCard);
        state.snatchWindow = null;
        state.phase = 'TURN_ACTION';
      }
      break;
    }

    // 防守方在开战前响应是否捏碎【宗门遁令】投 1D6>=3 免战突围
    case 'USE_ESCAPE_TOKEN':
      resolveEscapeTokenDecision(state, actor, action.useToken, rng, events);
      break;

    // 决斗反应窗口动作（激发战斗法宝 / 剑狂重投 / 天师焚符 / 巨灵爆宝 / pass 交棒或裁定胜负）
    case 'COMBAT_REACT':
      applyCombatReaction(state, actor, action, rng, events);
      break;

    // 决斗败北逃脱执行：若败者恰为当前回合主动出击者且因重伤道基归零淘汰出局（对局尚未结束），
    // 必须立即调用 finishCurrentTurnAndAdvance 回收死者手牌、推进宝船并顺位切给下一位存活修士（杜绝死者继续停在 TURN_ACTION 行动）！
    case 'CHOOSE_DEFEAT_OUTCOME':
      applyDefeatChoice(state, actor, action, events);
      if (!state.players[state.activePlayerIndex].alive && state.phase !== 'GAME_OVER') {
        finishCurrentTurnAndAdvance(state, false, rng, events);
      }
      break;

    // 坊市明拍阶段 1：起拍人从 3 张常驻翻开的坊市稀有牌中挑 1 张作为本轮竞拍标的
    case 'AUCTION_SELECT_CARD':
      selectAuctionCard(state, action.instanceId);
      break;

    // 坊市明拍阶段 2：顺时针叫价或让牌；当 applyAuctionBid 返回 true（落槌成交或全员放弃流拍）时，正式轮转至下一玩家回合
    case 'AUCTION_PLACE_BID': {
      const done = applyAuctionBid(state, actor, action.bid, rng, events);
      if (done) {
        rotateToNextAlivePlayer(state, rng, events);
      }
      break;
    }

    // 回合初元婴雷劫渡劫结算：
    // - 若飞升成功或因天劫阵亡触发唯我独尊（gameEnded=true），直接停在 GAME_OVER；
    // - 若天劫阵亡但场上仍有 >=2 人存活（playerDied=true），跳过死者切入下一顺位玩家；
    // - 若渡劫失败扣 1 道基后仍存活，解除引劫标记并继续执行该玩家本回合正常的抽牌与移动！
    case 'RESOLVE_TRIBULATION': {
      const { gameEnded, playerDied } = resolveTribulationRoll(
        state,
        actor,
        action.sacrificeTreasureIds ?? [],
        action.useDonghuangInstanceId,
        rng,
        events,
      );
      if (!gameEnded) {
        if (playerDied) {
          rotateToNextAlivePlayer(state, rng, events);
        } else {
          enterNormalTurnDrawAndMove(state, actor, rng, events);
        }
      }
      break;
    }

    default:
      break;
  }

  // 每次状态跃迁收尾时，务必将本步所有洗牌/掷骰推进后的最新 PRNG 种子写回 nextState，保证随机链条严格单向延续
  state.rngState = rng.state;
  return { nextState: state, events };
}

/** 投影特定观察者席位的防透视安全视图（严禁泄露他人暗手牌与任何未翻牌库顺序） */
export function projectPlayerView(
  state: FullGameState,
  viewerId: string,
  stateVersion = 0,
): PlayerView {
  // 仅当观察者本人恰好是当前唯一优先权玩家时，一并下发其可执行的合法动作集，使前端 UI 无需重复实现规则算费逻辑
  const priorityId = getPriorityPlayerId(state);
  const viewerLegal = priorityId === viewerId ? getLegalActions(state, viewerId) : [];
  return buildProjectedPlayerView(state, viewerId, priorityId, viewerLegal, stateVersion);
}

/** 将权威完整对局状态序列化为 JSON 存档快照字符串（供本地单机自动存档与 Steam Cloud 云同步调用） */
export function serializeState(state: FullGameState): string {
  return serializeFullGameState(state);
}

/** 从 JSON 存档快照无损还原权威完整对局状态（含确定性 RNG 当前种子进度） */
export function deserializeState(raw: string): FullGameState {
  return deserializeFullGameState(raw);
}
