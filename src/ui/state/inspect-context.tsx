// 零父级重渲染的局部悬停高清检视状态总线（src/ui/state/inspect-context.tsx，L6 界面层）。
// 性能架构原因：
// 若将鼠标当前悬停的卡牌/节点状态放在顶层 GameTable 的 React useState 中，玩家鼠标快速扫过 5 张手牌时，
// 会导致整张牌桌、中央市场与法宝坞连续重渲染 5 次。
// 本模块采用轻量外部订阅源 + React 19 原生 useSyncExternalStore，只有 <CardInspectOverlay /> 唯一订阅该源，
// 使得悬停检视切换耗时 < 0.5ms，牌桌其余组件重渲染次数严格为 0！
// v0.3.0 扩展：支持从天机战报（ChronicleLog）、对手检视窗（PlayerInspectModal）与万象藏经阁悬停卡牌、暗藏纳戒及大荒奇遇词条直接唤醒同一套高清检视器。

import { useSyncExternalStore } from 'react';
import {
  analyzeBoardRouteForPlayer,
  computeNextMarketBoatEta,
  computePlayerMoveBreakdown,
  type BoardRouteAnalysis,
  type MarketBoatEta,
  type PlayerMoveBreakdown,
} from '../../engine';
import type { LineageId, PlayerView } from '../../shared/types';

/** 可在 2.2× 高清检视器中完整展开的五类游戏实体目标（卡牌/暗藏纳戒、星宿节点路线规划、流派心法树、大荒奇遇、零基础牌袋循环图解） */
export type InspectedTarget =
  | {
      kind: 'card';
      cardId: string;
      overrideCost?: number;
      zoneLabel?: string;
      /** 是否位于玩家本人手牌区（手牌打出恒为 0 消耗免费，同时在检视卡中保留原身价说明） */
      inHand?: boolean;
      /** 当卡牌在商店暂不满足购买/讨伐条件时的直白差额提示（如“还差 2 灵力可购买”） */
      disabledHint?: string;
    }
  | {
      kind: 'node';
      nodeId: string;
      herbCount: number;
      hasEncounter?: boolean;
      hasBoat: boolean;
      /** 跨回合最短路程、首步方向及该格挑战圈/夺宝圈对手分析快照 */
      route?: BoardRouteAnalysis;
      /** 万宝拍卖宝船顺时针抵达各坊市开拍的剩余玩家回合数 */
      boatEta?: MarketBoatEta;
      /** 观察者本人当前移动步数来源拆解与宗门闭关余量 */
      moveBreakdown?: PlayerMoveBreakdown;
      /** 当前牌局席位 ID -> 玩家道号映射表（供渲染路径与邻近对手名字） */
      playerNamesById?: Record<string, string>;
      /** 当前正驻留在该节点上的存活修士道号列表 */
      occupantNames?: string[];
    }
  | {
      kind: 'lineage';
      lineageId: LineageId;
      level: 1 | 2 | 3;
      branch: 'A' | 'B' | null;
      /** 可选：本人悬停右栏紧凑流派心法条时附带的实时升级经验与材料缺口提示 */
      upgradeHint?: string;
    }
  | {
      kind: 'encounter';
      encounterId: string;
    }
  | {
      /** 零卡牌桌游基础「牌袋循环」悬停图解卡（悬停左下抽牌堆/弃牌堆/已删牌按钮时唤醒） */
      kind: 'pile';
      pileType: 'deck' | 'discard' | 'banished';
      deckCount: number;
      handCount: number;
      discardCount: number;
      banishedCount: number;
      equippedCount: number;
    }
  | null;

/**
 * 基于当前权威脱敏视图 `PlayerView` 与目标星宿 `nodeId`，一站式构建携带完整跨回合路程、宝船到港倒计时与抢牌预警的节点悬停载荷。
 * 供 `GameTable` 星盘悬停与 `PhaseSpotlightBanner` 快捷目的地按钮同源调用。
 */
export function buildNodeInspectTarget(
  view: PlayerView,
  nodeId: string,
): Extract<NonNullable<InspectedTarget>, { kind: 'node' }> {
  const self = view.players.find((p) => p.id === view.viewerId) ?? view.players[0];
  const playerNamesById: Record<string, string> = {};
  const occupantNames: string[] = [];
  for (const p of view.players) {
    playerNamesById[p.id] = p.name;
    if (p.alive && p.nodeId === nodeId) {
      occupantNames.push(p.name);
    }
  }
  return {
    kind: 'node',
    nodeId,
    herbCount: view.nodeHerbs[nodeId] ?? 0,
    hasEncounter: Boolean(view.nodeEncounters?.[nodeId]),
    hasBoat: view.auctionTokenNodeId === nodeId,
    route: analyzeBoardRouteForPlayer(view, nodeId),
    boatEta: computeNextMarketBoatEta(view.auctionTokenNodeId),
    moveBreakdown: self ? computePlayerMoveBreakdown(self) : undefined,
    playerNamesById,
    occupantNames,
  };
}

let currentTarget: InspectedTarget = null;
const listeners = new Set<() => void>();

/** 更新当前悬停检视实体（鼠标移入卡牌/法宝/流派/星图节点时调用，移出时传 null） */
export function setInspectedTarget(next: InspectedTarget): void {
  if (currentTarget === next) return;
  currentTarget = next;
  for (const cb of listeners) {
    cb();
  }
}

function subscribeInspect(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getInspectSnapshot(): InspectedTarget {
  return currentTarget;
}

/** 仅供高清悬浮检视浮层组件订阅当前悬停实体的专用 Hook */
export function useInspectedTarget(): InspectedTarget {
  return useSyncExternalStore(subscribeInspect, getInspectSnapshot, getInspectSnapshot);
}
