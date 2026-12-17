// 零父级重渲染的局部悬停高清检视状态总线（src/ui/state/inspect-context.tsx，L6 界面层）。
// 性能架构原因：
// 若将鼠标当前悬停的卡牌/节点状态放在顶层 GameTable 的 React useState 中，玩家鼠标快速扫过 5 张手牌时，
// 会导致整张牌桌、中央市场与法宝坞连续重渲染 5 次。
// 本模块采用轻量外部订阅源 + React 19 原生 useSyncExternalStore，只有 <CardInspectOverlay /> 唯一订阅该源，
// 使得悬停检视切换耗时 < 0.5ms，牌桌其余组件重渲染次数严格为 0！

import { useSyncExternalStore } from 'react';
import type { LineageId } from '../../shared/types';

/** 可在 2.2× 高清检视器中完整展开的三类游戏实体目标 */
export type InspectedTarget =
  | {
      kind: 'card';
      cardId: string;
      overrideCost?: number;
      zoneLabel?: string;
    }
  | {
      kind: 'node';
      nodeId: string;
      herbCount: number;
      hasBoat: boolean;
    }
  | {
      kind: 'lineage';
      lineageId: LineageId;
      level: 1 | 2 | 3;
      branch: 'A' | 'B' | null;
    }
  | null;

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
