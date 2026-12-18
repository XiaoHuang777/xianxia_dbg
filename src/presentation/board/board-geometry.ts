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

// 定制国风多态硬件鼠标指针（SVG Data-URI，由 DOM CSS 与 WebGL/Canvas2D 星盘画布同源共享，0ms 硬件级响应）：
// 1. DEFAULT：墨玉镶金基础仙简游标；
// 2. ACTION ：鎏金灵指点选游标（可走星宿、可打出手牌、可点击按钮）；
// 3. BUY    ：鎏金古铜钱买牌游标（仙市灵力足够可购入的卡牌）；
// 4. ATTACK ：赤金飞剑准星游标（仙市法力足够可讨伐的妖兽、邻格挑战对手按钮）；
// 5. INSPECT：青玉琉璃灵眸检视游标（条件暂未满足的仙市牌、非目标星宿、法宝槽与战报词条，既有交互反馈又明确区分可执行操作）。
export const GAME_CURSORS = {
  default: `url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='28' height='28' viewBox='0 0 28 28'><path d='M3 2L11 23L14.5 15.2L22.5 12L3 2Z' fill='%23163b47' stroke='%23eab308' stroke-width='1.8' stroke-linejoin='round'/><path d='M5.5 5.2L11.2 18.8L13.5 14L18.4 12L5.5 5.2Z' fill='%2338bdf8' fill-opacity='0.35'/></svg>") 3 2, default`,
  action: `url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='28' height='28' viewBox='0 0 28 28'><path d='M3 2L10.8 23.5L14.6 15.5L23 12L3 2Z' fill='%23d97706' stroke='%23fef08a' stroke-width='2' stroke-linejoin='round'/><circle cx='10.5' cy='10.5' r='2.3' fill='%23fffbeb'/></svg>") 3 2, pointer`,
  buy: `url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='28' height='28' viewBox='0 0 28 28'><circle cx='14' cy='14' r='10.5' fill='%2378350f' fill-opacity='0.94' stroke='%23fde047' stroke-width='2.2'/><rect x='10.5' y='10.5' width='7' height='7' rx='1' fill='none' stroke='%23fef08a' stroke-width='1.7'/><path d='M14 2V5M14 23V26M2 14H5M23 14H26' stroke='%23fde047' stroke-width='1.8' stroke-linecap='round'/></svg>") 14 14, pointer`,
  attack: `url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='28' height='28' viewBox='0 0 28 28'><circle cx='14' cy='14' r='9.5' fill='%234c0519' fill-opacity='0.6' stroke='%23fb7185' stroke-width='1.8' stroke-dasharray='4 2.5'/><path d='M6 22L21.5 6.5M21.5 6.5H16.5M21.5 6.5V11.5M7.5 16.5L11.5 20.5' stroke='%23fef08a' stroke-width='2.2' stroke-linecap='round' stroke-linejoin='round'/></svg>") 14 14, crosshair`,
  inspect: `url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='28' height='28' viewBox='0 0 28 28'><circle cx='12' cy='12' r='7.8' fill='%23133844' fill-opacity='0.84' stroke='%237dd3fc' stroke-width='2'/><circle cx='12' cy='12' r='2.3' fill='%23fde047'/><path d='M17.8 17.8L24.5 24.5' stroke='%23eab308' stroke-width='2.6' stroke-linecap='round'/></svg>") 12 12, help`,
} as const;

export const DESIGN_SIZE = 760;
export const CENTER = DESIGN_SIZE / 2;
export const INNER_RADIUS = 126;
export const OUTER_RADIUS = 286;

/**
 * 星盘棋盘随全局字号倍率（`100% / 115% / 130%`）等比缩放的排版与容器防溢出几何参数包。
 * 设计约束（基于 760×760 逻辑空间严格推导不重叠上界）：
 * - 外圈相邻两格圆心弦距为 `2 * 286 * sin(15°) = 148.04px`，即使在 `130%` 特大字号下 `2 * outerNodeRadius = 95px < 148.04px`，仍留足 `53px` 安全净距；
 * - 阵心圆章与内圈宗门径向间距：`centerSealRadius(55.9) + innerNodeRadius(44.9) = 100.8px < INNER_RADIUS(126px)`，留有 `25.2px` 清晰间隙；
 * - 节点字号放大时同步微扩星宿圆盘、灵草/奇遇光珠、宝船木牌与修士道号棋子半径，彻底杜绝大字冲出圆框或遮挡地名。
 */
export interface BoardTypographyMetrics {
  /** 钳制在 [0.85, 1.45] 安全区间内的有效字号倍率（对应 100% / 115% / 130% 三档） */
  zoom: number;
  /** 星盘最外层鎏金护圈半径（单位：760×760 逻辑像素，随大字模式外海宝船泊位轻微外扩） */
  diskRadius: number;
  /** 阵心“四宗独立·入山补令”青玉圆章半径（单位：逻辑像素） */
  centerSealRadius: number;
  centerFontSize: number;
  centerLineOffset: number;
  innerNodeRadius: number;
  outerNodeRadius: number;
  nodeTitleFontSize: number;
  nodeTitleOffsetY: number;
  nodeSubFontSize: number;
  nodeSubOffsetY: number;
  orbRadius: number;
  orbFontSize: number;
  boatRadialOffset: number;
  boatWidth: number;
  boatHeight: number;
  boatFontSize: number;
  tokenRadius: number;
  tokenPrioRadius: number;
  tokenSelfRingRadius: number;
  tokenTribRingRadius: number;
  tokenFontSingle: number;
  tokenFontPair: number;
}

/**
 * 读取当前激活的全局 UI 字号缩放倍率（优先使用显式传入的 `explicitZoom`，未传时回退读取根元素 CSS 变量 `--ui-zoom`）。
 * 数据样例：输入 `1.3` -> `1.3`；未传参且 DOM `--ui-zoom: 1.15` -> `1.15`；Node 无头单测未传参 -> `1`。
 */
export function readActiveBoardFontZoom(explicitZoom?: number): number {
  if (typeof explicitZoom === 'number' && Number.isFinite(explicitZoom) && explicitZoom > 0) {
    return Math.min(1.45, Math.max(0.85, explicitZoom));
  }
  if (typeof document !== 'undefined') {
    const raw = document.documentElement.style.getPropertyValue('--ui-zoom').trim();
    const parsed = Number.parseFloat(raw);
    if (Number.isFinite(parsed) && parsed > 0) {
      return Math.min(1.45, Math.max(0.85, parsed));
    }
  }
  return 1;
}

/**
 * 按全局字号倍率（`1 / 1.15 / 1.3`）与当前语言（中/英）一次性计算星盘全部文字字号与圆盘包围盒尺寸。
 * 关键边界校核样例（以 `rawZoom = 1.3` 特大字号、中文 `isEn = false` 为例）：
 * - 地名主字号：`13.5 * 1.3 -> 17.6px`（4 字宽 `70.4px`），外圈圆盘直径 `47.5 * 2 = 95px`，圆内弦宽留白充裕；
 * - 宝船外海极径：`OUTER_RADIUS(286) + boatRadialOffset(63.7) + boatHeight(32.5)/2 = 365.95px < CENTER(380px)`，距画布边缘仍有 `14px` 安全余量；
 * - 修士棋子外缘停靠：棋子圆心停在 `nodeRadius + 2.5 * zoom` 处，使放大至 `r=20.8px` 的道号棋子始终贴靠星宿左上外弧而不遮盖圆心地名。
 */
export function computeBoardTypographyMetrics(
  rawZoom?: number,
  isEn = false,
): BoardTypographyMetrics {
  const zoom = readActiveBoardFontZoom(rawZoom);
  const round1 = (n: number): number => Math.round(n * 10) / 10;
  return {
    zoom,
    diskRadius: round1(OUTER_RADIUS + 54 + (zoom - 1) * 44),
    centerSealRadius: round1(43 * zoom),
    centerFontSize: round1(12.5 * zoom),
    centerLineOffset: round1(8.2 * zoom),
    innerNodeRadius: round1(34.5 * zoom),
    outerNodeRadius: round1(36.5 * zoom),
    nodeTitleFontSize: round1((isEn ? 11.2 : 13.5) * zoom),
    nodeTitleOffsetY: round1(-6.5 * zoom),
    nodeSubFontSize: round1(10.5 * zoom),
    nodeSubOffsetY: round1(11.5 * zoom),
    orbRadius: round1(11 * zoom),
    orbFontSize: round1(10.5 * zoom),
    boatRadialOffset: round1(49 * zoom),
    boatWidth: round1((isEn ? 92 : 76) * zoom),
    boatHeight: round1(25 * zoom),
    boatFontSize: round1(11.5 * zoom),
    tokenRadius: round1(21.5 * zoom),
    tokenPrioRadius: round1(26.5 * zoom),
    tokenSelfRingRadius: round1(24.5 * zoom),
    tokenTribRingRadius: round1(28.5 * zoom),
    tokenFontSingle: round1(12.2 * zoom),
    tokenFontPair: round1(10.8 * zoom),
  };
}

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
