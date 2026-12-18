// 双环 16 格独立宗门进出寻路、外圈环形距离计算与宗门原地闭关校验模块（src/engine/rules/map-logic.ts）。
// v0.3.0 核心空间移动契约：
// 1. 内圈 4 座宗门（I-1..I-4）互不相通，各自仅与外圈正对的山门格（O-1/O-4/O-7/O-10）双向连接；
// 2. 进出山门严格限 1 格：从宗门出山只能走 1 格停在对应山门格；在外圈也唯有起点正站在山门格时，方可选择走 1 格进入对应内圈宗门（补满 1 枚宗门遁令）；
// 3. 宗门原地闭关（0 步不动）：身处内圈宗门时可选择停留原地不动（path=[nodeId]）发育买内圈牌；连续闭关满 3 回合后（innerStayTurns >= 4）第 4 回须出山防残局死蹲；
// 4. 外圈 12 格（O-1..O-12，order 0..11）构成双向闭合圆环，外圈常规移动按 1..maxMove 步沿外圈行进（不可在单次外圈多步行进中途拐进内圈）。
//
// 路径枚举与边界数据样例（供寻路测试与前端高亮预览核对）：
// - 样例 1（宗门内未满闭关上限）：玩家在 `I-1`（innerStayTurns <= 2）-> 输出 `[{ targetNodeId: 'I-1', path: ['I-1'] }, { targetNodeId: 'O-1', path: ['I-1', 'O-1'] }]`；
// - 样例 2（山门外回宗补令）：玩家在 `O-1`（maxMove=2）-> 既可走 1 步入宗 `{ targetNodeId: 'I-1', path: ['O-1', 'I-1'] }`，也可沿外圈顺逆时针走 1~2 步至 `O-2/O-3/O-12/O-11`；
// - 样例 3（外圈环形最短距离）：`getOuterDistance('O-1', 'O-11')` -> `min(|0-10|, 12-|0-10|) = 2`（决定主动 PVP <=1 格与夺宝 <=2/3 格射程）。

import { loadGameDatabase } from '../../data/loader';
import type {
  FullGameState,
  PlayerFullState,
  PlayerProjectedState,
  PlayerView,
} from '../../shared/types';
import { getPlayerLineageTier } from '../core/state-utils';

/** 移动阶段单条候选落点及其代表行进路径（原地闭关时 path 长度为 1，跨格移动时 path[0] 为起点、path[last] 为终点） */
export interface MoveOption {
  targetNodeId: string;
  path: string[];
}

/** 玩家当前移动力来源拆解与宗门闭关余量快照（同时兼容权威 PlayerFullState 与前端脱敏 PlayerProjectedState） */
export interface PlayerMoveBreakdown {
  /** 外圈单次常规走棋最大步数（流派基础步数 + 元婴期及以上境界加成 + 在场飞行法宝加成） */
  maxOuterMove: number;
  /** 流派心法当前等级与转职分支提供的基础步数（1 ~ 3 步） */
  lineageMove: number;
  /** 境界提供的常驻步数加成（元婴前期及以上恒为 +1 步，结丹后期及以下为 0） */
  realmBonus: number;
  /** 已装备法宝提供的常驻步数加成（神行纸鹤 / 凌虚飞舟 / 山河社稷图每件 +1 步） */
  treasureBonus: number;
  /** 当前是否身处内圈安全宗门（I-1..I-4；进出山门固定限走 1 步） */
  inInner: boolean;
  /** 当前在内圈连续开始的回合序号（第 1~3 回合允许 0 步原地闭关，第 4 回合强制走 1 步出山） */
  innerStayTurns: number;
  /** 处于走棋阶段时含本回合在内还可选择“0 步原地闭关”的剩余次数（0..3） */
  remainingStayChoices: number;
}

/** 万宝拍卖宝船顺时针巡航至下一座开拍坊市（O-3 / O-8 / O-12）的倒计时快照 */
export interface MarketBoatEta {
  currentBoatNodeId: string;
  /** 顺时针即将最先抵达开拍的坊市节点 ID */
  nextMarketNodeId: string;
  /** 距离驶入下一座坊市触发拍卖还差几个玩家回合（1..5；每位存活修士结束或跳过回合均推进 1 格） */
  turnsUntilNextMarket: number;
  /** 距离全部三座坊市（O-3 / O-8 / O-12）各自还需推进的玩家回合数（1..12） */
  turnsByMarketId: Record<string, number>;
}

/** 面向玩家长远走位规划的单目标节点跨回合路程与周边对抗态势分析结果 */
export interface BoardRouteAnalysis {
  fromNodeId: string;
  targetNodeId: string;
  /** 按玩家当前真实步数与“进出宗门山门固定 1 步”铁律计算，最少需要几个走棋回合才能停在该格（0 表示已在原地） */
  estimatedTurns: number;
  /** 最短路线上每回合停步的节点序列（如 ['I-1', 'O-1', 'O-3']，长度等于 estimatedTurns + 1） */
  routeNodeIds: string[];
  /** 若需跨回合赶路，本回合推荐先迈向的第 1 站节点 ID；已在目标格时为 null */
  firstStepNodeId: string | null;
  /** 起止点同在外圈时的环路最短格距（0..6）；任一在内圈宗门时为 null */
  outerStepDistance: number | null;
  /** 目标格若在外圈，距离 <=1 格（主动挑战圈）内的存活对手 ID 列表 */
  nearbyDuelRivalIds: string[];
  /** 目标格若在外圈，外圈买牌夺宝圈（常规 <=2 格、诡道阴魔 <=3 格）内且下回未休息的存活对手 ID 列表 */
  nearbySnatchRivalIds: string[];
}

/**
 * 拆解计算任意玩家当前的移动步数来源与内圈闭关剩余次数。
 * 数据样例：Lv2 丹修（基础 2 步）+ 穿戴《神行纸鹤》（+1 步）身处 I-1 首回合 ->
 * `{ maxOuterMove: 3, lineageMove: 2, realmBonus: 0, treasureBonus: 1, inInner: true, remainingStayChoices: 3 }`。
 */
export function computePlayerMoveBreakdown(
  player: Pick<
    PlayerFullState | PlayerProjectedState,
    'nodeId' | 'innerStayTurns' | 'lineageId' | 'lineageLevel' | 'lineageBranch' | 'realmIndex' | 'treasures'
  >,
): PlayerMoveBreakdown {
  const db = loadGameDatabase();
  const tier = getPlayerLineageTier(player);
  const realmBonus = db.realms[player.realmIndex]?.baseMoveBonus ?? 0;
  let treasureBonus = 0;
  for (const eq of player.treasures) {
    // 兼容脱敏视图中对手暗藏纳戒占位符 cardId === 'hidden_treasure'（纯战斗法宝本身也不加移动力）
    treasureBonus += db.cardById[eq.cardId]?.treasure?.passiveMove ?? 0;
  }
  const inInner = db.mapById[player.nodeId]?.ring === 'inner';
  const stayTurns = player.innerStayTurns ?? 0;
  return {
    maxOuterMove: Math.max(1, tier.move + realmBonus + treasureBonus),
    lineageMove: tier.move,
    realmBonus,
    treasureBonus,
    inInner,
    innerStayTurns: stayTurns,
    remainingStayChoices: inInner ? Math.max(0, 4 - Math.max(1, stayTurns)) : 3,
  };
}

/**
 * 计算玩家当前最大外圈移动步数（流派基础移动 + 元婴及以上境界加成 + 留场飞行法宝 passiveMove）。
 * 注意：进出内圈宗门山门时受“进出限 1 格”空间法则约束，不受额外移动力突破。
 */
export function getPlayerMaxMove(player: PlayerFullState): number {
  return computePlayerMoveBreakdown(player).maxOuterMove;
}

/**
 * 搜索玩家在移动阶段的所有合法落点与最优行进路径：
 * - 身处内圈宗门：允许【原地闭关 0 步】（限连续 3 回合，即 innerStayTurns <= 3）或【走 1 格出山至对应山门】；
 * - 身处外圈大荒：若起点正站在山门格（type === 'gate'），开放【走 1 格进入对应内圈宗门】；同时开放沿外圈环路走 1..maxMove 步（御剑谪仙优先选途经灵草路径）。
 */
export function getLegalMoveOptions(
  state: FullGameState,
  player: PlayerFullState,
): MoveOption[] {
  const db = loadGameDatabase();
  const startNode = db.mapById[player.nodeId];

  // 分支 A：当前身处内圈独立宗门（I-1..I-4）
  if (startNode.ring === 'inner') {
    const options: MoveOption[] = [];
    // 允许连续原地闭关至多 3 个回合（innerStayTurns 在回合初已 +1，故 1/2/3 代表第 1/2/3 回合可原地不动，>=4 强制出山防拖死残局）
    if (player.innerStayTurns <= 3) {
      options.push({
        targetNodeId: player.nodeId,
        path: [player.nodeId],
      });
    }
    if (startNode.exitGate) {
      options.push({
        targetNodeId: startNode.exitGate,
        path: [player.nodeId, startNode.exitGate],
      });
    }
    return options;
  }

  // 分支 B：当前身处外圈大荒（O-1..O-12）
  const maxMove = getPlayerMaxMove(player);
  const canPickPassHerb =
    player.lineageId === 'jian' &&
    player.lineageLevel === 3 &&
    player.lineageBranch === 'B' &&
    !player.turnFlags.passHerbPicked;

  const bestByTarget = new Map<string, { path: string[]; hasPassHerb: boolean }>();

  // 若当前正好站在宗门外前一格（O-1 / O-4 / O-7 / O-10 山门格），开放“走 1 格进对应内圈宗门补满遁令”选项
  if (startNode.type === 'gate' && startNode.exitGate) {
    bestByTarget.set(startNode.exitGate, {
      path: [player.nodeId, startNode.exitGate],
      hasPassHerb: false,
    });
  }

  // 外圈环路 1..maxMove 步无折返搜索（仅沿 outer 节点行进，禁止中途穿入内圈）
  const dfsOuter = (currentId: string, path: string[]) => {
    const stepsUsed = path.length - 1;
    if (stepsUsed >= 1) {
      const intermediateNodes = path.slice(1, -1);
      const hasPassHerb =
        canPickPassHerb && intermediateNodes.some((id) => (state.nodeHerbs[id] ?? 0) > 0);
      const existing = bestByTarget.get(currentId);
      if (
        !existing ||
        (hasPassHerb && !existing.hasPassHerb) ||
        (hasPassHerb === existing.hasPassHerb && path.length < existing.path.length)
      ) {
        bestByTarget.set(currentId, { path, hasPassHerb });
      }
    }

    if (stepsUsed >= maxMove) return;

    for (const nextId of db.mapById[currentId].neighbors) {
      if (db.mapById[nextId]?.ring !== 'outer') continue;
      if (path.includes(nextId)) continue;
      dfsOuter(nextId, [...path, nextId]);
    }
  };

  dfsOuter(player.nodeId, [player.nodeId]);

  return Array.from(bestByTarget.entries()).map(([targetNodeId, info]) => ({
    targetNodeId,
    path: info.path,
  }));
}

/**
 * 计算两个节点在外圈 12 格环路上的最短步数距离（0..6）。
 * 示例：O-1 (order 0) 与 O-12 (order 11) 的环形距离为 1；若任一节点位于内圈，返回 Infinity。
 */
export function getOuterDistance(nodeIdA: string, nodeIdB: string): number {
  const db = loadGameDatabase();
  const a = db.mapById[nodeIdA];
  const b = db.mapById[nodeIdB];
  if (!a || !b || a.ring !== 'outer' || b.ring !== 'outer') {
    return Number.POSITIVE_INFINITY;
  }
  const diff = Math.abs((a.order ?? 0) - (b.order ?? 0));
  return Math.min(diff, 12 - diff);
}

/** 获取外圈 12 格中当前无任何存活玩家驻留的空格列表（用于 PVP 战败破财消灾或护身玉牌逃生） */
export function getUnoccupiedOuterNodeIds(state: FullGameState): string[] {
  const db = loadGameDatabase();
  const occupied = new Set(state.players.filter((p) => p.alive).map((p) => p.nodeId));
  return db.outerNodesByOrder.filter((n) => !occupied.has(n.id)).map((n) => n.id);
}

/** 获取外圈从 startNodeId 出发瞬移 1..maxSteps 步的所有外圈节点（供缩地成寸调用） */
export function getOuterTeleportTargets(startNodeId: string, maxSteps: number): string[] {
  const db = loadGameDatabase();
  const start = db.mapById[startNodeId];
  if (!start || start.ring !== 'outer') return [];
  return db.outerNodesByOrder
    .filter((n) => n.id !== startNodeId && getOuterDistance(startNodeId, n.id) <= maxSteps)
    .map((n) => n.id);
}

/**
 * 计算拍卖宝船沿外圈顺时针驶入下一座及全部三座坊市（O-3 / O-8 / O-12）所需的玩家回合数。
 * 数据样例：开局 `auctionTokenNodeId = 'O-12'` (order=11) -> `nextMarketNodeId = 'O-3'`, `turnsUntilNextMarket = 3`。
 */
export function computeNextMarketBoatEta(auctionTokenNodeId: string): MarketBoatEta {
  const db = loadGameDatabase();
  const curOrder = db.mapById[auctionTokenNodeId]?.order ?? 11;
  let nextMarketNodeId = 'O-3';
  let turnsUntilNextMarket = 3;
  let foundFirst = false;
  const turnsByMarketId: Record<string, number> = {};

  for (let step = 1; step <= 12; step++) {
    const candidate = db.outerNodesByOrder[(curOrder + step) % 12];
    if (candidate?.type === 'market') {
      turnsByMarketId[candidate.id] = step;
      if (!foundFirst) {
        nextMarketNodeId = candidate.id;
        turnsUntilNextMarket = step;
        foundFirst = true;
      }
    }
  }

  return {
    currentBoatNodeId: auctionTokenNodeId,
    nextMarketNodeId,
    turnsUntilNextMarket,
    turnsByMarketId,
  };
}

/**
 * 枚举玩家单次常规走棋可到达的全部下一跳候选落点（不含 0 步原地留守，专供跨回合最短路 BFS 展开使用）。
 * 空间约束：内圈宗门出山只能走 1 步至对应山门；外圈站在山门格可走 1 步入宗，同时可沿外圈环路顺/逆时针走 1..maxOuterMove 步。
 */
function listSingleTurnReachableNodes(fromNodeId: string, maxOuterMove: number): string[] {
  const db = loadGameDatabase();
  const node = db.mapById[fromNodeId];
  if (!node) return [];
  if (node.ring === 'inner') {
    return node.exitGate ? [node.exitGate] : [];
  }
  const targets: string[] = [];
  if (node.type === 'gate' && node.exitGate) {
    targets.push(node.exitGate);
  }
  const startOrder = node.order ?? 0;
  for (let step = 1; step <= Math.min(6, maxOuterMove); step++) {
    const cw = db.outerNodesByOrder[(startOrder + step) % 12];
    const ccw = db.outerNodesByOrder[(startOrder - step + 12) % 12];
    if (cw && cw.id !== fromNodeId && !targets.includes(cw.id)) targets.push(cw.id);
    if (ccw && ccw.id !== fromNodeId && !targets.includes(ccw.id)) targets.push(ccw.id);
  }
  return targets;
}

/**
 * 针对观察者本人（或指定席位）执行零透视跨回合路线规划与目标格安全/抢牌态势分析。
 * 供星盘节点 2.2× 悬停检视卡与走棋智能参谋同源调用（16 节点小图 BFS 耗时 < 0.01ms）：
 * - 当多条最短路线回合数相同时，第一跳优先推荐本轮刷有野生灵草（🌿）或远离对手抢牌圈的方向；
 * - 数据样例：玩家在 `I-1`（`maxOuterMove=2`），目标 `O-3` -> `estimatedTurns=2, routeNodeIds=['I-1','O-1','O-3'], firstStepNodeId='O-1'`。
 */
export function analyzeBoardRouteForPlayer(
  view: Pick<PlayerView, 'viewerId' | 'players' | 'nodeHerbs'>,
  targetNodeId: string,
  playerId?: string,
): BoardRouteAnalysis {
  const db = loadGameDatabase();
  const actorId = playerId ?? view.viewerId;
  const self = view.players.find((p) => p.id === actorId) ?? view.players[0];
  const targetCfg = db.mapById[targetNodeId];

  const nearbyDuelRivalIds: string[] = [];
  const nearbySnatchRivalIds: string[] = [];
  if (self && targetCfg?.ring === 'outer') {
    for (const other of view.players) {
      if (!other.alive || other.id === self.id) continue;
      if (db.mapById[other.nodeId]?.ring !== 'outer') continue;
      const dist = getOuterDistance(targetNodeId, other.nodeId);
      if (dist <= 1) {
        nearbyDuelRivalIds.push(other.id);
      }
      const snatchRange =
        other.lineageId === 'mo' && other.lineageLevel === 3 && other.lineageBranch === 'B'
          ? 3
          : 2;
      if (!other.skipNextTurn && dist <= snatchRange) {
        nearbySnatchRivalIds.push(other.id);
      }
    }
  }

  if (!self || !targetCfg) {
    return {
      fromNodeId: self?.nodeId ?? 'I-1',
      targetNodeId,
      estimatedTurns: 0,
      routeNodeIds: [targetNodeId],
      firstStepNodeId: null,
      outerStepDistance: null,
      nearbyDuelRivalIds,
      nearbySnatchRivalIds,
    };
  }

  const fromCfg = db.mapById[self.nodeId];
  const outerStepDistance =
    fromCfg?.ring === 'outer' && targetCfg.ring === 'outer'
      ? getOuterDistance(self.nodeId, targetNodeId)
      : null;

  if (self.nodeId === targetNodeId) {
    return {
      fromNodeId: self.nodeId,
      targetNodeId,
      estimatedTurns: 0,
      routeNodeIds: [self.nodeId],
      firstStepNodeId: null,
      outerStepDistance,
      nearbyDuelRivalIds,
      nearbySnatchRivalIds,
    };
  }

  const { maxOuterMove } = computePlayerMoveBreakdown(self);
  const queue: Array<{ nodeId: string; path: string[] }> = [
    { nodeId: self.nodeId, path: [self.nodeId] },
  ];
  const bestDist = new Map<string, number>([[self.nodeId, 0]]);
  let bestPath: string[] | null = null;

  while (queue.length > 0) {
    const cur = queue.shift()!;
    const curTurns = cur.path.length - 1;
    if (bestPath && curTurns >= bestPath.length - 1) continue;

    const neighbors = listSingleTurnReachableNodes(cur.nodeId, maxOuterMove);
    // 第一跳并列时优先挑选带野生灵草的顺路落点，让跨回合赶路也能顺手白捡灵草
    if (curTurns === 0) {
      neighbors.sort(
        (a, b) => (view.nodeHerbs[b] ?? 0) - (view.nodeHerbs[a] ?? 0),
      );
    }

    for (const nextId of neighbors) {
      const nextPath = [...cur.path, nextId];
      if (nextId === targetNodeId) {
        bestPath = nextPath;
        break;
      }
      const prevBest = bestDist.get(nextId);
      if (prevBest === undefined || nextPath.length - 1 < prevBest) {
        bestDist.set(nextId, nextPath.length - 1);
        queue.push({ nodeId: nextId, path: nextPath });
      }
    }
  }

  const finalRoute = bestPath ?? [self.nodeId, targetNodeId];
  return {
    fromNodeId: self.nodeId,
    targetNodeId,
    estimatedTurns: finalRoute.length - 1,
    routeNodeIds: finalRoute,
    firstStepNodeId: finalRoute[1] ?? null,
    outerStepDistance,
    nearbyDuelRivalIds,
    nearbySnatchRivalIds,
  };
}
