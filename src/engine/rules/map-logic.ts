// 双环 16 格地图寻路、外圈环形距离计算与内圈 2 回合强制出山校验模块（src/engine/rules/map-logic.ts）。
// 规则契约：移动步数须在 1..maxMove 之间，禁止停在原起点或单次路径重复踩格；
// 当 innerStayTurns >= 3（即在内圈连续开始第 3 个回合）时，终点必须位于外圈。
// 拓扑结构数据样例：
// - 内圈 4 格（I-1..I-4 双向四连环）通过 4 条山门通道分别连接外圈对应方位格，但严禁从外圈逆向走回内圈（仅重伤退避或特殊传送可归宗）；
// - 外圈 12 格（O-1..O-12，order 0..11）构成双向闭合圆环，任意两外圈格最短环距公式为 min(|a - b|, 12 - |a - b|)，最大直径为 6 步。

import { loadGameDatabase } from '../../data/loader';
import type { FullGameState, PlayerFullState } from '../../shared/types';
import { getPlayerLineageTier } from '../core/state-utils';

/** 移动阶段单条候选落点及其代表行进路径（path[0] 为当前起点，path[path.length-1] 为目标终点） */
export interface MoveOption {
  targetNodeId: string;
  path: string[];
}

/**
 * 计算玩家当前最大移动步数（流派基础移动 + 结丹期/元婴期境界加成 + 留场法宝如御风靴/凌虚飞舟的 passiveMove）。
 * 保底约束：即便未来扩展减速负面状态，单回合移动力上限最低钳制为 1 步，确保内圈强制出山永不卡死。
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
 * 搜索玩家在移动阶段的所有合法落点与最优行进路径。
 * 若同一终点存在多条合法步数内的简单路径，为御剑谪仙（Lv3-B）优先挑选途经灵草格的路径。
 */
export function getLegalMoveOptions(
  state: FullGameState,
  player: PlayerFullState,
): MoveOption[] {
  const db = loadGameDatabase();
  const maxMove = getPlayerMaxMove(player);
  const mustExitInner =
    db.mapById[player.nodeId].ring === 'inner' && player.innerStayTurns >= 3;
  const canPickPassHerb =
    player.lineageId === 'jian' &&
    player.lineageLevel === 3 &&
    player.lineageBranch === 'B' &&
    !player.turnFlags.passHerbPicked;

  // 深度优先枚举 1..maxMove 步内的所有无环简单路径，并按终点 targetNodeId 归并保留最优路径：
  // 优先级 1：对御剑谪仙优先保留“中间路过有草节点”（path.slice(1, -1) 含草）的路径，以便移动结算时自动顺手采摘；
  // 优先级 2：同条件下保留步数更短的直观路径，供前端棋盘悬停预览线与棋子逐格飞行动画直接渲染。
  const bestByTarget = new Map<string, { path: string[]; hasPassHerb: boolean }>();

  const dfs = (currentId: string, path: string[]) => {
    const stepsUsed = path.length - 1;
    if (stepsUsed >= 1) {
      const targetRing = db.mapById[currentId].ring;
      if (!mustExitInner || targetRing === 'outer') {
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
    }

    if (stepsUsed >= maxMove) return;

    for (const nextId of db.mapById[currentId].neighbors) {
      // 禁止单次移动路径折返经过已走过的格子（天然排除返回起点刷停留）
      if (path.includes(nextId)) continue;
      dfs(nextId, [...path, nextId]);
    }
  };

  dfs(player.nodeId, [player.nodeId]);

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
