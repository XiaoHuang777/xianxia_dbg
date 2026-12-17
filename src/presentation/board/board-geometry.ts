// 双环 16 格国风星图罗盘几何坐标、主题配色与合法选格映射共享模块（src/presentation/board/board-geometry.ts，L5 表现层）。
// 升级契约：
// 1. 逻辑设计空间提升至 760×760（内圈半径 126px / 外圈半径 286px），节点圆盘半径扩大至 33px(内)/36px(外)，
//    使高清屏与笔记本屏上圆盘内的地名（13px 粗体）和编号类型（10.5px）拥有充裕留白，彻底解决小字拥挤看不清问题；
// 2. 统一为 WebGL 主渲染器与 Canvas2D 降级渲染器提供零偏差的极坐标落点、流派代表色与可点击动作字典。

import { loadGameDatabase } from '../../data/loader';
import type { GameAction } from '../../shared/actions';
import type { LineageId, PlayerView } from '../../shared/types';
import type { Point2D } from '../vfx/stage-vfx';

// 六大修仙流派专属棋子与光环代表色（十六进制 RGB）
export const LINEAGE_COLORS: Record<LineageId, number> = {
  jian: 0x38bdf8, // 太白剑青
  ti: 0xf97316,   // 镇狱赤铜
  dan: 0x34d399,  // 神农翠玉
  mo: 0xc084fc,   // 天魔幽紫
  zhen: 0x60a5fa, // 奇门星蓝
  qi: 0xfbbf24,   // 百炼炽金
};

export const DESIGN_SIZE = 760;
export const CENTER = DESIGN_SIZE / 2;
export const INNER_RADIUS = 126;
export const OUTER_RADIUS = 286;

// 四道内圈宗门单向出山飞虹门户对（正北/正东/正南/正西径向一一对齐）
export const EXIT_GATES: ReadonlyArray<readonly [string, string]> = [
  ['I-1', 'O-1'],
  ['I-2', 'O-4'],
  ['I-3', 'O-7'],
  ['I-4', 'O-10'],
];

/**
 * 将 24-bit 十六进制颜色整数转换为 CSS / Canvas 2D 支持的 rgba() 字符串。
 * 数据样例：hexToCss(0x38bdf8, 0.5) -> "rgba(56, 189, 248, 0.5)"
 */
export function hexToCss(hex: number, alpha = 1): string {
  const r = (hex >> 16) & 255;
  const g = (hex >> 8) & 255;
  const b = hex & 255;
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

/** 计算全部 16 个地图节点在 760×760 标准罗盘坐标系下的圆心位置 */
export function computeStarNodePositions(): Map<string, Point2D> {
  const map = new Map<string, Point2D>();
  const innerAnglesDeg: Record<string, number> = {
    'I-1': -90,
    'I-2': 0,
    'I-3': 90,
    'I-4': 180,
  };
  for (const [id, deg] of Object.entries(innerAnglesDeg)) {
    const rad = (deg * Math.PI) / 180;
    map.set(id, {
      x: CENTER + Math.cos(rad) * INNER_RADIUS,
      y: CENTER + Math.sin(rad) * INNER_RADIUS,
    });
  }

  const db = loadGameDatabase();
  for (const node of db.outerNodesByOrder) {
    const deg = -90 + (node.order ?? 0) * 30;
    const rad = (deg * Math.PI) / 180;
    map.set(node.id, {
      x: CENTER + Math.cos(rad) * OUTER_RADIUS,
      y: CENTER + Math.sin(rad) * OUTER_RADIUS,
    });
  }
  return map;
}

/** 按节点功能类型返回国风底色、边框高亮色与双语短徽章文案 */
export function getStarNodeStyle(type: string, isEn: boolean): {
  fillColor: number;
  borderColor: number;
  badgeText: string;
} {
  if (type === 'herb') {
    return { fillColor: 0x0f2922, borderColor: 0x34d399, badgeText: isEn ? 'Herb' : '灵草' };
  }
  if (type === 'encounter') {
    return { fillColor: 0x1e1633, borderColor: 0xc084fc, badgeText: isEn ? 'Event' : '奇遇' };
  }
  if (type === 'market') {
    return { fillColor: 0x2b1f12, borderColor: 0xfbbf24, badgeText: isEn ? 'Market' : '坊市' };
  }
  return { fillColor: 0x152238, borderColor: 0x38bdf8, badgeText: isEn ? 'Sect' : '宗门' };
}

/**
 * 从当前观察者的合法动作列表（view.legalActions）中提取所有可通过点击棋盘节点直接触发的动作字典。
 * 覆盖常规移动（MOVE，含途经路径）、缩地成寸瞬移（RESOLVE_TELEPORT）与决斗败北选格逃脱（CHOOSE_DEFEAT_OUTCOME）。
 */
export function collectClickableNodeActions(
  view: PlayerView,
): Map<string, { action: GameAction; path?: string[] }> {
  const clickable = new Map<string, { action: GameAction; path?: string[] }>();
  for (const act of view.legalActions) {
    if (act.type === 'MOVE') {
      clickable.set(act.targetNodeId, { action: act, path: act.path });
    } else if (act.type === 'RESOLVE_TELEPORT' && act.targetNodeId) {
      clickable.set(act.targetNodeId, { action: act });
    } else if (act.type === 'CHOOSE_DEFEAT_OUTCOME') {
      const destId = act.targetOuterNodeId ?? act.targetInnerNodeId;
      if (destId && !clickable.has(destId)) {
        clickable.set(destId, { action: act });
      }
    }
  }
  return clickable;
}
