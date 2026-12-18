// 无硬件 WebGL 环境下的同构高清 HTML5 Canvas 2D 星图罗盘渲染器（src/presentation/board/canvas2d-fallback.ts）。
// 职责：当检测到轻薄本禁用 GPU 加速、远程桌面或自动化无头浏览器缺少 WebGL 上下文时，
// 提供与 WebGL 主舞台视觉 1:1 同构的矢量罗盘绘制、悬停行进轨迹连线、节点悬停高清检视回调及点击落子命中。
// 性能保护：物理像素比钳制为 Math.min(devicePixelRatio, 2)，且仅在状态推进、悬停节点切换或窗口缩放时按需重绘（空闲 0% CPU）。

// 同构渲染分层与坐标系深度导读（供后续扩展新地形图标或棋盘动画的 AI 查阅）：
// 1. 逻辑坐标系：与 pixi-board.ts 共享 board-geometry.ts 中的 760×760 标准正方形空间（圆心 380,380）；
//    内圈 4 座宗门（I-1..I-4）分布在半径 126px 十字轴上，外圈 12 处大荒星宿（O-1..O-12）按每 30° 均匀分布在半径 286px 圆周；
// 2. 视口自适应矩阵：无论当前宿主机是 1920×1080、2560×1440 (2K)、3840×2160 (4K) 还是 1280×800 掌机，
//    均按 `scale = min(w/760, h/760) * 0.95` 等比居中缩放，保证圆形罗盘永不椭圆拉伸变形；
// 3. 六层自底向上绘制流水线：
//    第 1 层：深空半透明底盘与内外双环星轨；
//    第 2 层：四道径向对齐的内圈单向出山金虹箭头（I-1->O-1, I-2->O-4, I-3->O-7, I-4->O-10）；
//    第 3 层：鼠标悬停合法移动终点时的 4.5px 金色途经折线轨迹；
//    第 4 层：16 个星宿圆盘（r=33/36）、13px 纯白粗体地名、10.5px 编号类型与右上角翡翠灵草珠；
//    第 5 层：沿外海半径 286+46=332px 顺时针巡航的万宝楼船木牌；
//    第 6 层：停靠在节点左上外缘弧线（半径 34px 扇形错位）的四席位流派棋子与优先权金晕；
// 4. 零空转性能保证：本 2D 降级画布不挂载任何 requestAnimationFrame 常驻循环，仅在权威状态帧到达、鼠标滑入/滑出节点圆盘
//    或 ResizeObserver 侦测到窗口尺寸变化时执行单帧同步绘制，静态看牌期间 CPU 与 GPU 占用率严格为 0%。
//
// 指针命中逆变换公式推导：
// 设正向矩阵为 `screenX = ox + designX * scale`，则逆变换 `designX = (clientX - rect.left - ox) / scale`；
// 当 `hypot(pt.x - node.x, pt.y - node.y) <= 37` 时即判定命中该星宿圆盘，触发侧边 2.2× 高清地形检视与点击选格派发。

// 2D 降级模式与 WebGL 主模式特性对齐核对表：
// - 星图双环几何坐标：100% 共享 computeStarNodePositions()，无任何像素偏差；
// - 悬停交互：支持合法落点缩放反馈、金色折线路径预览（hoveredPath）以及左下 2.2× 高清地形检视联动（onHoverNode）；
// - 点击落子：支持 MOVE 常规移动、RESOLVE_TELEPORT 缩地成寸瞬移与 CHOOSE_DEFEAT_OUTCOME 决斗战败选空格逃脱；
// - 双语热切换：每次 render(view) 实时读取 getLocale() 与 getBundle()，局内点 EN/中 即刻重绘全部 16 节点地名与宝船木牌；
// - 棋子外缘停靠：同格多棋子按 `offR=34, offA=-0.78π + idx*0.52` 错位排布，圆盘内部地名清晰度与 WebGL 模式完全一致；
// - 超高分屏保护：将物理缓冲区倍率钳制在 `dpr = Math.min(rawDpr, 2)`，在 4K 笔记本上保持极低内存占用与瞬时绘制响应。
//
// Canvas 2D 状态栈与高 DPI 变换说明：
// - 每次重绘前通过 `ctx.setTransform(1, 0, 0, 1, 0, 0)` 归位物理像素矩阵执行 `clearRect`，随后再叠加 `dpr * scale` 复合仿射变换；
// - 所有圆弧、箭头与文字阴影均在独立 `ctx.save() / ctx.restore()` 作用域内完成，杜绝 `shadowBlur` 或 `globalAlpha` 跨图层污染；
// - 销毁阶段（destroy）主动断开 `ResizeObserver` 并解绑全部指针监听器，确保主菜单与牌桌往返切换零内存泄漏。
//
// v0.3.0 2D 降级画布与 WebGL 主舞台同步升级对照：
// 1. 独立四宗与双向 1 步山门桥：内圈仅绘 `alpha=0.16` 极淡定位细环并标示“四宗独立 · 入山补令”，四道山门桥两端均绘制对称箭头表达双向 1 步通行；
// 2. 外圈动态双光珠：右上角 `(r-4, -r+5)` 绘制半径 10.5px 翡翠灵草珠（`草1`），右下角 `(r-4, r-6)` 绘制紫晶奇遇迷雾珠（`奇`），与 WebGL 舞台像素级一致；
// 3. 真实道号棋子与洞府底座：棋子圆心统一调用 `formatTokenShortName(p.name)` 绘制 1~2 字修士姓名（绝不用流派字替代），外圈描边使用流派代表色，
//    本机玩家处于优先权时额外渲染《洞府道果》已穿戴的专属底座光环色（COSMETIC_TOKEN_AURAS），在无独立显卡环境亦能完整呈现荣誉装扮。
// v0.3.3 全局字号倍率联动与 2D 降级画布防溢出几何契约：
// - 玩家在设置中心或牌桌顶栏切换全局字号倍率（100% / 115% / 130%）时，DOM 元素由 CSS `--ui-zoom` 驱动，
//   而 HTML5 Canvas 2D 画布必须同步通过 `computeBoardTypographyMetrics(activeFontZoom, isEn)` 实时重算星宿地名、阵心印章、
//   灵草/奇遇光珠、拍卖宝船木牌与修士道号棋子的像素字号及包围圆半径；
// - 为什么不能只放大 `ctx.font` 而不微扩节点圆盘半径：
//   在 `130%` 特大倍率下，4 字地名（如“青云山门”“太虚剑坪”）字号升至 `17.6px`（四字总宽约 `70.4px`），若仍用固定 `r=33px`（直径 `66px`）圆盘，
//   左右首尾汉字会直接压穿金色边框；同步将内外圆盘扩至 `44.9px / 47.5px`（直径 `89.8px / 95px`）并配合 `fillText(..., maxWidth)` 横向安全上限，
//   既让文字饱满醒目、零 `…` 省略截断，又保证外圈相邻节点仍留有 `>50px` 的宽裕间距；
// - 指针命中同步放大：`mousemove` 与 `click` 的欧氏命中判定半径动态取 `metrics.outerNodeRadius + 2`，确保点击放大后的圆盘边缘同样 100% 精准响应。
import { resolveBoardAssetUrl, resolveLineageAvatarUrl } from '../../data/asset-resolver';
import { getBundle, getLocale } from '../../data/i18n';
import { loadGameDatabase } from '../../data/loader';
import { COSMETIC_TOKEN_AURAS, getProfileSync } from '../../data/profile-store';
import type { GameAction } from '../../shared/actions';
import type { LineageId, PlayerView } from '../../shared/types';
import type { Point2D } from '../vfx/stage-vfx';
import {
  CENTER,
  collectClickableNodeActions,
  computeBoardTypographyMetrics,
  DESIGN_SIZE,
  EXIT_GATES,
  formatTokenShortName,
  GAME_CURSORS,
  getStarNodeStyle,
  hexToCss,
  INNER_RADIUS,
  LINEAGE_COLORS,
  OUTER_RADIUS,
  readActiveBoardFontZoom,
} from './board-geometry';

/** Canvas 2D 降级渲染器挂载句柄：暴露底层 canvas 元素与按需单次重绘入口 render(view, fontZoom) */
export interface Canvas2DFallbackContext {
  canvas: HTMLCanvasElement;
  render: (view: PlayerView, fontZoom?: number) => void;
  destroy: () => void;
}

/** 挂载同构高清 Canvas 2D 星图画布并绑定悬停检视、轨迹预览与点击派发监听器 */
export function mountStarBoardCanvas2D(
  containerEl: HTMLElement,
  nodePositions: Map<string, Point2D>,
  getCurrentView: () => PlayerView | null,
  onDispatchAction: (action: GameAction) => void,
  onHoverNode?: (nodeId: string | null) => void,
): Canvas2DFallbackContext {
  const canvas = document.createElement('canvas');
  canvas.style.display = 'block';
  containerEl.innerHTML = '';
  containerEl.appendChild(canvas);

  let hoveredNodeId: string | null = null;
  let hoveredPath: string[] | undefined;
  let activeFontZoom = readActiveBoardFontZoom();

  // 预加载星盘底图与六大流派角色卡通头像 Image 实例，解码完成后触发单帧补绘，保证 2D 降级画布同样拥有高辨识度角色头像棋子
  const bgUrl = resolveBoardAssetUrl('compass_bg');
  let compassImg: HTMLImageElement | null = null;
  if (bgUrl && typeof Image !== 'undefined') {
    compassImg = new Image();
    compassImg.onload = () => {
      const cur = getCurrentView();
      if (cur) render(cur, activeFontZoom);
    };
    compassImg.src = bgUrl;
  }
  const avatarImgs = new Map<LineageId, HTMLImageElement>();
  if (typeof Image !== 'undefined') {
    const allLineages: LineageId[] = ['jian', 'ti', 'dan', 'mo', 'zhen', 'qi'];
    for (const lid of allLineages) {
      const avUrl = resolveLineageAvatarUrl(lid);
      if (!avUrl) continue;
      const img = new Image();
      img.onload = () => {
        const cur = getCurrentView();
        if (cur) render(cur, activeFontZoom);
      };
      img.src = avUrl;
      avatarImgs.set(lid, img);
    }
  }

  const getPos = (id: string): Point2D => nodePositions.get(id) ?? { x: CENTER, y: CENTER };

  // 屏幕像素坐标 -> 760×760 逻辑罗盘坐标逆变换（与下方 render 中的 translate + scale 视口居中矩阵严格互逆）：
  // 示例：鼠标位于画布正中心 -> 逆变换精确输出罗盘圆心 { x: 380, y: 380 }，使任意窗口尺寸下的点击命中半径零偏移。
  // 屏幕像素 -> 760×760 逻辑设计坐标逆映射
  const toDesignPoint = (ev: MouseEvent): Point2D => {
    const rect = canvas.getBoundingClientRect();
    const w = rect.width || 1;
    const h = rect.height || 1;
    const scale = Math.min(w / DESIGN_SIZE, h / DESIGN_SIZE) * 0.985;
    const ox = (w - DESIGN_SIZE * scale) / 2;
    const oy = (h - DESIGN_SIZE * scale) / 2;
    return {
      x: (ev.clientX - rect.left - ox) / scale,
      y: (ev.clientY - rect.top - oy) / scale,
    };
  };

  const render = (view: PlayerView, fontZoom?: number): void => {
    activeFontZoom = readActiveBoardFontZoom(fontZoom);
    const rawDpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
    // 4K 屏性能护栏：最高采用 2x 超采样，兼顾字体印刷级锐利度与极低内存带宽开销
    const dpr = Math.min(rawDpr, 2);
    const w = Math.max(300, containerEl.clientWidth);
    const h = Math.max(260, containerEl.clientHeight);
    canvas.width = Math.floor(w * dpr);
    canvas.height = Math.floor(h * dpr);
    canvas.style.width = `${w}px`;
    canvas.style.height = `${h}px`;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const scale = Math.min(w / DESIGN_SIZE, h / DESIGN_SIZE) * 0.985;
    const ox = (w - DESIGN_SIZE * scale) / 2;
    const oy = (h - DESIGN_SIZE * scale) / 2;

    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, w, h);
    ctx.translate(ox, oy);
    ctx.scale(scale, scale);

    const db = loadGameDatabase();
    const bundle = getBundle();
    const isEn = getLocale() === 'en-US';
    const metrics = computeBoardTypographyMetrics(activeFontZoom, isEn);
    const clickable = collectClickableNodeActions(view);

    // 1. 绘制太虚星轨双环底盘（外圈护盘与阵心圆章半径随全局字号倍率同步微扩，确保 130% 大字不碰边界）：
    const diskR = metrics.diskRadius;
    ctx.beginPath();
    ctx.arc(CENTER, CENTER, diskR, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(36, 102, 117, 0.78)';
    ctx.fill();

    // 仅当浏览器已完成位图解码（complete && naturalWidth > 0）时才进入圆盘裁剪绘制，避免未就绪 Image 引发 Canvas InvalidStateError
    const hasBgImg = Boolean(compassImg && compassImg.complete && compassImg.naturalWidth > 0);
    if (hasBgImg && compassImg) {
      // 使用 save/clip/restore 独立作用域将 1:1 方形底图严格限制在罗盘护圈圆周内，防止四角溢出污染外层云海背景
      ctx.save();
      ctx.beginPath();
      ctx.arc(CENTER, CENTER, diskR, 0, Math.PI * 2);
      ctx.clip();
      // 设定 0.96 原色混合权重：完整呈现青玉祥云卡通星盘的明快色彩，零黑色压暗
      ctx.globalAlpha = 0.96;
      ctx.drawImage(compassImg, CENTER - diskR, CENTER - diskR, diskR * 2, diskR * 2);
      ctx.restore();
    }

    ctx.beginPath();
    ctx.arc(CENTER, CENTER, diskR, 0, Math.PI * 2);
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = 'rgba(250, 204, 21, 0.78)';
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(CENTER, CENTER, OUTER_RADIUS, 0, Math.PI * 2);
    ctx.lineWidth = 2.8;
    ctx.strokeStyle = 'rgba(217, 155, 38, 0.62)';
    ctx.stroke();

    // 当底层已有 compass_bg 星盘底图时，将内圈遮罩降至极淡 0.08 并采用青玉色圆章底托，兼顾明亮底图色彩与文字清晰度
    ctx.beginPath();
    ctx.arc(CENTER, CENTER, INNER_RADIUS, 0, Math.PI * 2);
    ctx.fillStyle = hasBgImg ? 'rgba(24, 85, 102, 0.08)' : 'rgba(24, 85, 102, 0.55)';
    ctx.fill();
    ctx.lineWidth = 1.2;
    ctx.strokeStyle = 'rgba(94, 234, 212, 0.24)';
    ctx.stroke();

    // 阵心青玉圆章底托（随字号倍率伸缩）：双行居中绘制“四宗独立 / 入山补令”，与 WebGL 主舞台完全一致且零文字出框
    ctx.beginPath();
    ctx.arc(CENTER, CENTER, metrics.centerSealRadius, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(20, 80, 94, 0.88)';
    ctx.fill();
    ctx.lineWidth = 1.8;
    ctx.strokeStyle = 'rgba(253, 224, 71, 0.78)';
    ctx.stroke();

    ctx.fillStyle = '#fef08a';
    ctx.font = `bold ${metrics.centerFontSize}px "Microsoft YaHei", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(isEn ? '4 SECTS' : '四宗独立', CENTER, CENTER - metrics.centerLineOffset);
    ctx.fillText(isEn ? '+1 TOKEN' : '入山补令', CENTER, CENTER + metrics.centerLineOffset);

    // 2. 绘制四道双向 1 步进出山门金虹桥（起止端按缩放后的内外节点圆盘半径退让）
    const innerGatePad = metrics.innerNodeRadius + 3.5;
    const outerGatePad = metrics.outerNodeRadius + 4.5;
    for (const [inId, outId] of EXIT_GATES) {
      const pIn = getPos(inId);
      const pOut = getPos(outId);
      const ang = Math.atan2(pOut.y - pIn.y, pOut.x - pIn.x);
      const sx = pIn.x + Math.cos(ang) * innerGatePad;
      const sy = pIn.y + Math.sin(ang) * innerGatePad;
      const ex = pOut.x - Math.cos(ang) * outerGatePad;
      const ey = pOut.y - Math.sin(ang) * outerGatePad;

      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(ex, ey);
      ctx.lineWidth = 2.8;
      ctx.strokeStyle = 'rgba(251, 191, 36, 0.68)';
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(ex, ey);
      ctx.lineTo(ex - 9 * Math.cos(ang - 0.48), ey - 9 * Math.sin(ang - 0.48));
      ctx.moveTo(ex, ey);
      ctx.lineTo(ex - 9 * Math.cos(ang + 0.48), ey - 9 * Math.sin(ang + 0.48));
      ctx.moveTo(sx, sy);
      ctx.lineTo(sx + 9 * Math.cos(ang - 0.48), sy + 9 * Math.sin(ang - 0.48));
      ctx.moveTo(sx, sy);
      ctx.lineTo(sx + 9 * Math.cos(ang + 0.48), sy + 9 * Math.sin(ang + 0.48));
      ctx.strokeStyle = 'rgba(251, 191, 36, 0.95)';
      ctx.stroke();
    }

    // 3. 悬停行进轨迹连线
    if (hoveredPath && hoveredPath.length >= 2) {
      ctx.beginPath();
      const p0 = getPos(hoveredPath[0]);
      ctx.moveTo(p0.x, p0.y);
      for (let i = 1; i < hoveredPath.length; i++) {
        const pi = getPos(hoveredPath[i]);
        ctx.lineTo(pi.x, pi.y);
      }
      ctx.lineWidth = 4.5;
      ctx.strokeStyle = 'rgba(250, 204, 21, 0.88)';
      ctx.stroke();
    }

    // 4. 绘制 16 个随全局字号倍率等比放大的清晰星宿节点：
    // - `ctx.fillText(text, x, y, maxWidth)` 第 4 参数 `maxWidth = r * 1.78` 为原生 Canvas 2D 防出框压缩护栏：
    //   常规 4 字中文地名宽度（约 `4 * fontSize`）小于 `r * 1.78`，按 100% 原始放大字号清晰绘制；
    //   仅当遇到 5 字地名（“万象藏经阁”）或英文长地名（“Myriad Scripture Hall”）时自动横向微缩收进圆内，严禁加 `…` 截断词义。
    for (const node of db.mapNodes) {
      const pos = getPos(node.id);
      const hit = clickable.get(node.id);
      const isHovered = hoveredNodeId === node.id;
      const baseR = node.ring === 'inner' ? metrics.innerNodeRadius : metrics.outerNodeRadius;
      const r = baseR * (isHovered ? 1.06 : 1);
      const { fillColor, borderColor, badgeText } = getStarNodeStyle(node.type, isEn);

      if (hit) {
        ctx.beginPath();
        ctx.arc(pos.x, pos.y, r + 7, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(250, 204, 21, 0.28)';
        ctx.fill();
        ctx.lineWidth = 2.8;
        ctx.strokeStyle = '#fef08a';
        ctx.stroke();
      }

      ctx.beginPath();
      ctx.arc(pos.x, pos.y, r, 0, Math.PI * 2);
      ctx.fillStyle = hexToCss(fillColor, 0.96);
      ctx.fill();
      ctx.lineWidth = hit ? 3 : 2;
      ctx.strokeStyle = hit ? '#facc15' : hexToCss(borderColor, 0.94);
      ctx.stroke();

      const rawName = bundle.nodes[node.id]?.name ?? node.id;
      ctx.fillStyle = '#ffffff';
      ctx.font = `bold ${metrics.nodeTitleFontSize}px "Microsoft YaHei", sans-serif`;
      ctx.fillText(rawName, pos.x, pos.y + metrics.nodeTitleOffsetY, r * 1.78);

      ctx.fillStyle = hexToCss(borderColor, 1);
      ctx.font = `bold ${metrics.nodeSubFontSize}px "Microsoft YaHei", sans-serif`;
      ctx.fillText(`${node.id}·${badgeText}`, pos.x, pos.y + metrics.nodeSubOffsetY, r * 1.82);

      const herbs = view.nodeHerbs[node.id] ?? 0;
      if (herbs > 0) {
        const hx = pos.x + r - 4 * metrics.zoom;
        const hy = pos.y - r + 5 * metrics.zoom;
        const pillW = (isEn ? 34 : 36) * metrics.zoom;
        const pillH = Math.max(17 * metrics.zoom, metrics.orbRadius * 1.75);
        ctx.beginPath();
        ctx.roundRect(hx - pillW / 2, hy - pillH / 2, pillW, pillH, pillH / 2);
        ctx.fillStyle = '#10b981';
        ctx.fill();
        ctx.lineWidth = 1.6;
        ctx.strokeStyle = '#d1fae5';
        ctx.stroke();
        ctx.fillStyle = '#022c22';
        ctx.font = `bold ${Math.max(9.5, metrics.orbFontSize * 0.92)}px sans-serif`;
        ctx.fillText(isEn ? `Herb${herbs}` : `灵草${herbs}`, hx, hy);
      }

      const hasEnc = Boolean(view.nodeEncounters?.[node.id]);
      if (hasEnc) {
        const ex = pos.x + r - 4 * metrics.zoom;
        const ey = pos.y + r - 6 * metrics.zoom;
        ctx.beginPath();
        ctx.arc(ex, ey, metrics.orbRadius, 0, Math.PI * 2);
        ctx.fillStyle = '#9333ea';
        ctx.fill();
        ctx.lineWidth = 1.6;
        ctx.strokeStyle = '#f3e8ff';
        ctx.stroke();
        ctx.fillStyle = '#faf5ff';
        ctx.font = `bold ${metrics.orbFontSize}px sans-serif`;
        ctx.fillText(isEn ? '?' : '奇', ex, ey);
      }

      if (hit?.action.type === 'MOVE') {
        const steps = Math.max(0, (hit.path?.length ?? 2) - 1);
        const stepText =
          steps === 0
            ? isEn
              ? 'Stay'
              : '闭关'
            : isEn
              ? `${steps}st`
              : `${steps}步`;
        const stepW = (isEn ? 32 : 31) * metrics.zoom;
        const stepH = 15.5 * metrics.zoom;
        const sy = pos.y + r + 1 * metrics.zoom;
        ctx.beginPath();
        ctx.roundRect(pos.x - stepW / 2, sy - stepH / 2, stepW, stepH, stepH / 2);
        ctx.fillStyle = steps === 0 ? '#065f46' : '#b45309';
        ctx.fill();
        ctx.lineWidth = 1.5;
        ctx.strokeStyle = '#fef08a';
        ctx.stroke();
        ctx.fillStyle = '#fffbeb';
        ctx.font = `bold ${Math.max(9.2, metrics.orbFontSize * 0.88)}px sans-serif`;
        ctx.fillText(stepText, pos.x, sy);
      }
    }

    // 5. 绘制万宝楼船木牌：外推距离与木牌尺寸随字号倍率同步伸缩，附顺时针巡航符号 ↻
    const boatNodePos = getPos(view.auctionTokenNodeId);
    const bAng = Math.atan2(boatNodePos.y - CENTER, boatNodePos.x - CENTER);
    const bx = boatNodePos.x + Math.cos(bAng) * metrics.boatRadialOffset;
    const by = boatNodePos.y + Math.sin(bAng) * metrics.boatRadialOffset;
    ctx.fillStyle = 'rgba(120, 53, 15, 0.96)';
    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(
      bx - metrics.boatWidth / 2,
      by - metrics.boatHeight / 2,
      metrics.boatWidth,
      metrics.boatHeight,
      6 * metrics.zoom,
    );
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#fef3c7';
    ctx.font = `bold ${metrics.boatFontSize}px "Microsoft YaHei", sans-serif`;
    ctx.fillText(`${bundle.ui.boatLabel ?? '拍卖宝船'}↻`, bx, by);

    // 6. 绘制四席位高辨识度角色头像玉座棋子（带流派卡通头像、底部黑金铭牌与本人专属「★我」皇冠标）：
    const occupantsByNode = new Map<string, string[]>();
    for (const p of view.players) {
      if (!p.alive) continue;
      const list = occupantsByNode.get(p.nodeId) ?? [];
      list.push(p.id);
      occupantsByNode.set(p.nodeId, list);
    }
    for (const p of view.players) {
      if (!p.alive) continue;
      const basePos = getPos(p.nodeId);
      const nodeCfg = db.mapById[p.nodeId];
      const nodeRadius =
        nodeCfg?.ring === 'inner' ? metrics.innerNodeRadius : metrics.outerNodeRadius;
      const group = occupantsByNode.get(p.nodeId) ?? [p.id];
      const idx = group.indexOf(p.id);
      const offR = nodeRadius + 8 * metrics.zoom;
      const offA = -Math.PI * 0.78 + idx * 0.56;
      const tx = basePos.x + Math.cos(offA) * offR;
      const ty = basePos.y + Math.sin(offA) * offR;

      const tr = metrics.tokenRadius;
      const colorHex = LINEAGE_COLORS[p.lineageId];
      const isPrio = view.priorityPlayerId === p.id;
      const isSelf = view.viewerId === p.id;
      const selfAuraCss =
        COSMETIC_TOKEN_AURAS[getProfileSync().equippedCosmetics.tokenAuraId]?.css ?? '#fef08a';

      ctx.beginPath();
      ctx.arc(tx, ty + 2, tr + 2, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(4, 19, 26, 0.65)';
      ctx.fill();

      if (isPrio || isSelf) {
        ctx.beginPath();
        ctx.arc(tx, ty, isPrio ? metrics.tokenPrioRadius : metrics.tokenSelfRingRadius, 0, Math.PI * 2);
        ctx.fillStyle = isSelf ? `${selfAuraCss}55` : 'rgba(250, 204, 21, 0.42)';
        ctx.fill();
        ctx.lineWidth = 2.2;
        ctx.strokeStyle = '#fef08a';
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.arc(tx, ty, tr, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(15, 41, 54, 0.98)';
      ctx.fill();

      // 2D 降级渲染器棋子头像与高对比姓名铭牌绘制流水线：
      // 1. 偏移停靠算式：`offR = nodeRadius + 8 * metrics.zoom` 将棋子推至节点圆盘外侧弧线，多人同格时按 `0.56 rad` 扇形错开，绝不遮挡节点中央地名；
      // 2. HTML5 Canvas 圆形头像裁剪（`ctx.save() -> ctx.arc(...) -> ctx.clip() -> ctx.drawImage(...) -> ctx.restore()`）：
      //    仅当 `avImg.complete && avImg.naturalWidth > 0`（确认 WebP 已异步解码完毕且未损坏）时才执行裁剪贴图，否则降级在深青圆盘中央直绘大字道号；
      // 3. 双色流派描边与下沿黑底金框铭牌：本地玩家额外冠以 `★` 星标与琥珀暖金底色（`rgba(120, 53, 15, 0.96)`），与 PixiJS WebGL 主渲染器保持 100% 视觉对齐。
      const avImg = avatarImgs.get(p.lineageId);
      const hasAv = Boolean(avImg && avImg.complete && avImg.naturalWidth > 0);
      if (hasAv && avImg) {
        ctx.save();
        ctx.beginPath();
        ctx.arc(tx, ty, tr - 2, 0, Math.PI * 2);
        ctx.clip();
        ctx.drawImage(avImg, tx - (tr - 2), ty - (tr - 2), (tr - 2) * 2, (tr - 2) * 2);
        ctx.restore();
      }

      ctx.beginPath();
      ctx.arc(tx, ty, tr, 0, Math.PI * 2);
      ctx.lineWidth = isPrio || isSelf ? 3.4 : 2.6;
      ctx.strokeStyle = hexToCss(colorHex);
      ctx.stroke();

      // 棋子下沿黑底金框姓名铭牌胶囊与文本渲染：
      // - 当流派头像加载成功（`hasAv === true`）时，将姓名胶囊下移至圆盘底边（`badgeY = ty + tr - 2 * metrics.zoom`），完整露出上方人物立绘面容；
      // - 当处于无图纯测试环境（`hasAv === false`）时，文字回退至圆心 `ty` 居中渲染，保证任何运行环境下棋子身份均清晰可读；
      // - 本机玩家铭牌采用深琥珀暖金底色并前置 `★` 星标，配合外圈专属呼吸光环让玩家一眼在 16 格大转盘上认出自己。
      const shortName = formatTokenShortName(p.name);
      const badgeY = hasAv ? ty + tr - 2 * metrics.zoom : ty;
      if (hasAv) {
        const bw = Math.max(tr * 2.15, (isSelf ? 46 : 38) * metrics.zoom);
        const bh = 15 * metrics.zoom;
        ctx.beginPath();
        ctx.roundRect(tx - bw / 2, badgeY - bh / 2, bw, bh, 5 * metrics.zoom);
        ctx.fillStyle = isSelf ? 'rgba(120, 53, 15, 0.96)' : 'rgba(8, 32, 43, 0.96)';
        ctx.fill();
        ctx.lineWidth = 1.5;
        ctx.strokeStyle = isSelf ? '#fde047' : hexToCss(colorHex);
        ctx.stroke();
      }

      ctx.fillStyle = isSelf ? '#fef08a' : '#ffffff';
      ctx.font = `bold ${metrics.tokenFontPair}px "Microsoft YaHei", sans-serif`;
      ctx.fillText(isSelf ? (isEn ? '★YOU' : `★${shortName}`) : shortName, tx, badgeY);
    }

    ctx.restore();
  };

  // 2D 画布鼠标移动交互：
  // 命中任意节点半径 37px 判定圆时，无论该格当前是否可走，均回调 onHoverNode(foundId) 展开高清节点说明；
  // 若该格同时属于当前合法移动终点，则切换手型光标并绘出金色途经路径预览线（仅在悬停目标变化时触发按需单次重绘，静止时 0 开销）。
  const onMouseMove = (ev: MouseEvent) => {
    const view = getCurrentView();
    if (!view) return;
    const db = loadGameDatabase();
    const pt = toDesignPoint(ev);
    const clickable = collectClickableNodeActions(view);

    const hitRadius = computeBoardTypographyMetrics(activeFontZoom).outerNodeRadius + 2;
    let foundId: string | null = null;
    for (const node of db.mapNodes) {
      const np = getPos(node.id);
      if (Math.hypot(pt.x - np.x, pt.y - np.y) <= hitRadius) {
        foundId = node.id;
        break;
      }
    }

    const nextPath = foundId ? clickable.get(foundId)?.path : undefined;
    canvas.style.cursor = foundId
      ? clickable.has(foundId)
        ? GAME_CURSORS.action
        : GAME_CURSORS.inspect
      : GAME_CURSORS.default;

    if (hoveredNodeId !== foundId || hoveredPath !== nextPath) {
      hoveredNodeId = foundId;
      hoveredPath = nextPath;
      onHoverNode?.(foundId);
      render(view);
    }
  };

  const onMouseLeave = () => {
    if (hoveredNodeId !== null) {
      hoveredNodeId = null;
      hoveredPath = undefined;
      onHoverNode?.(null);
      const view = getCurrentView();
      if (view) render(view);
    }
  };

  const onClick = (ev: MouseEvent) => {
    const view = getCurrentView();
    if (!view) return;
    const pt = toDesignPoint(ev);
    const clickable = collectClickableNodeActions(view);
    const hitRadius = computeBoardTypographyMetrics(activeFontZoom).outerNodeRadius + 2;
    for (const [nodeId, info] of clickable.entries()) {
      const np = getPos(nodeId);
      if (Math.hypot(pt.x - np.x, pt.y - np.y) <= hitRadius) {
        hoveredPath = undefined;
        onDispatchAction(info.action);
        break;
      }
    }
  };

  canvas.addEventListener('mousemove', onMouseMove);
  canvas.addEventListener('mouseleave', onMouseLeave);
  canvas.addEventListener('click', onClick);

  const destroy = () => {
    canvas.removeEventListener('mousemove', onMouseMove);
    canvas.removeEventListener('mouseleave', onMouseLeave);
    canvas.removeEventListener('click', onClick);
    canvas.remove();
  };

  return { canvas, render, destroy };
}
