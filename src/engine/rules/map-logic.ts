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
import type { FullGameState, PlayerFullState } from '../../shared/types';
import { getPlayerLineageTier } from '../core/state-utils';

/** 移动阶段单条候选落点及其代表行进路径（原地闭关时 path 长度为 1，跨格移动时 path[0] 为起点、path[last] 为终点） */
export interface MoveOption {
  targetNodeId: string;
  path: string[];
}

/**
 * 计算玩家当前最大外圈移动步数（流派基础移动 + 结丹期境界加成 + 留场法宝如神行纸鹤/凌虚飞舟/山河社稷图的 passiveMove）。
 * 注意：进出内圈宗门山门时受“进出限 1 格”空间法则约束，不受额外移动力突破。
 */
export function getPlayerMaxMove(player: PlayerFullState): number {
  const db = loadGameDatabase();
  const tier = getPlayerLineageTier(player);
  const realmBonus = db.realms[player.realmIndex].baseMoveBonus;
  let treasureBonus = 0;
  for (const eq of player.treasures) {
    treasureBonus += db.cardById[eq.cardId].treasure?.passiveMove ?? 0;
  }
  return Math.max(1, tier.move + realmBonus + treasureBonus);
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
