// 双环 16 格国风星图罗盘几何坐标、主题配色、道号短名提取与合法选格映射共享模块（src/presentation/board/board-geometry.ts，L5 表现层）。
// 升级契约（v0.3.0）：
// 1. 逻辑设计空间固定为 760×760（内圈半径 126px 承载四座互不相通的独立宗门 / 外圈半径 286px 承载 3-5-4 不规则坊市与 9 处动态历练格）；
// 2. 四道山门（I-1<->O-1, I-2<->O-4, I-3<->O-7, I-4<->O-10）为双向 1 步进出门户；
// 3. 棋盘棋子与头像一律提取玩家真实道号短名（formatTokenShortName），仅用外框颜色区分六大流派，彻底解决“多人同选剑修分不清谁是谁”的痛点。

import { loadGameDatabase } from '../../data/loader';
import type { GameAction } from '../../shared/actions';
import type { LineageId, PlayerView } from '../../shared/types';
import type { Point2D } from '../vfx/stage-vfx';

// 六大修仙流派专属棋子外框与光环代表色（十六进制 RGB）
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

// 四道双向 1 步进出宗门山门对（正北/正东/正南/正西径向一一对齐，进宗门自动补满 1 枚宗门遁令）
export const EXIT_GATES: ReadonlyArray<readonly [string, string]> = [
  ['I-1', 'O-1'],
  ['I-2', 'O-4'],
  ['I-3', 'O-7'],
  ['I-4', 'O-10'],
];

/**
 * 将玩家道号浓缩为适合 32px 圆形棋子内清晰显示的 1~2 字短名（严禁用流派字替代道号！）。
 * 数据样例："韩立" -> "韩立" | "南宫婉" -> "南宫" | "Player 2" -> "P2"
 */
export function formatTokenShortName(rawName: string): string {
  const clean = (rawName || '修士').trim();
  const asciiMatch = clean.match(/^([A-Za-z])[A-Za-z]*\s*(\d+)$/);
  if (asciiMatch) {
    return `${asciiMatch[1].toUpperCase()}${asciiMatch[2]}`;
  }
  if (/^[\x20-\x7e]+$/.test(clean)) {
    return clean.slice(0, 3);
  }
  return clean.slice(0, 2);
}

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

/** 按节点功能类型（宗门 sect / 山门 gate / 荒野 wild / 坊市 market）返回天青碧玉国风卡通底色、边框色与双语短徽章文案 */
export function getStarNodeStyle(type: string, isEn: boolean): {
  fillColor: number;
  borderColor: number;
  badgeText: string;
} {
  if (type === 'market') {
    return { fillColor: 0x7c5318, borderColor: 0xfde047, badgeText: isEn ? 'Market' : '坊市' };
  }
  if (type === 'gate') {
    return { fillColor: 0x1b5e7a, borderColor: 0x7dd3fc, badgeText: isEn ? 'Gate' : '山门' };
  }
  if (type === 'wild') {
    return { fillColor: 0x215769, borderColor: 0xbae6fd, badgeText: isEn ? 'Wild' : '大荒' };
  }
  if (type === 'herb') {
    return { fillColor: 0x146356, borderColor: 0x6ee7b7, badgeText: isEn ? 'Herb' : '灵草' };
  }
  if (type === 'encounter') {
    return { fillColor: 0x4c3575, borderColor: 0xe9d5ff, badgeText: isEn ? 'Event' : '奇遇' };
  }
  return { fillColor: 0x15686b, borderColor: 0x5eead4, badgeText: isEn ? 'Sect' : '宗门' };
}

/**
 * 从当前观察者的合法动作列表（view.legalActions）中提取所有可通过点击棋盘节点直接触发的动作字典。
 * 覆盖常规移动（MOVE，含 0 步宗门原地驻留与途经路径）、缩地成寸瞬移（RESOLVE_TELEPORT）与决斗败北选格逃脱（CHOOSE_DEFEAT_OUTCOME）。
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
