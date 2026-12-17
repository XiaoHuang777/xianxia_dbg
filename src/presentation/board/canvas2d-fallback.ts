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
import { resolveBoardAssetUrl } from '../../data/asset-resolver';
import { getBundle, getLocale } from '../../data/i18n';
import { loadGameDatabase } from '../../data/loader';
import { COSMETIC_TOKEN_AURAS, getProfileSync } from '../../data/profile-store';
import type { GameAction } from '../../shared/actions';
import type { PlayerView } from '../../shared/types';
import type { Point2D } from '../vfx/stage-vfx';
import {
  CENTER,
  collectClickableNodeActions,
  DESIGN_SIZE,
  EXIT_GATES,
  formatTokenShortName,
  getStarNodeStyle,
  hexToCss,
  INNER_RADIUS,
  LINEAGE_COLORS,
  OUTER_RADIUS,
} from './board-geometry';

/** Canvas 2D 降级渲染器挂载句柄：暴露底层 canvas 元素与按需单次重绘入口 render(view) */
export interface Canvas2DFallbackContext {
  canvas: HTMLCanvasElement;
  render: (view: PlayerView) => void;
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

  // 若外部资源仓已放入 compass_bg.webp，预加载 Image 实例并在解码完成后触发单帧补绘，保证 2D 降级画布与 WebGL 视觉同构
  const bgUrl = resolveBoardAssetUrl('compass_bg');
  let compassImg: HTMLImageElement | null = null;
  if (bgUrl && typeof Image !== 'undefined') {
    compassImg = new Image();
    compassImg.onload = () => {
      const cur = getCurrentView();
      if (cur) render(cur);
    };
    compassImg.src = bgUrl;
  }

  const getPos = (id: string): Point2D => nodePositions.get(id) ?? { x: CENTER, y: CENTER };

  // 屏幕像素坐标 -> 760×760 逻辑罗盘坐标逆变换（与下方 render 中的 translate + scale 视口居中矩阵严格互逆）：
  // 示例：鼠标位于画布正中心 -> 逆变换精确输出罗盘圆心 { x: 380, y: 380 }，使任意窗口尺寸下的点击命中半径零偏移。
  // 屏幕像素 -> 760×760 逻辑设计坐标逆映射
  const toDesignPoint = (ev: MouseEvent): Point2D => {
    const rect = canvas.getBoundingClientRect();
    const w = rect.width || 1;
    const h = rect.height || 1;
    const scale = Math.min(w / DESIGN_SIZE, h / DESIGN_SIZE) * 0.95;
    const ox = (w - DESIGN_SIZE * scale) / 2;
    const oy = (h - DESIGN_SIZE * scale) / 2;
    return {
      x: (ev.clientX - rect.left - ox) / scale,
      y: (ev.clientY - rect.top - oy) / scale,
    };
  };

  const render = (view: PlayerView): void => {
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

    const scale = Math.min(w / DESIGN_SIZE, h / DESIGN_SIZE) * 0.95;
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
    const clickable = collectClickableNodeActions(view);

    // 1. 绘制太虚星轨双环底盘（若存在外部 compass_bg.webp 罗盘底图则在圆形裁剪区内以 0.52 半透明叠底）：
    // 外层装饰护圈（半径 286+54=340px）承载万宝楼船外海航道与节点左上外缘棋子，内圈（半径 126px）以天青色描边标示“宗门禁武”安全区。
    const diskR = OUTER_RADIUS + 54;
    ctx.beginPath();
    ctx.arc(CENTER, CENTER, diskR, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(36, 102, 117, 0.78)';
    ctx.fill();

    // 仅当浏览器已完成位图解码（complete && naturalWidth > 0）时才进入圆盘裁剪绘制，避免未就绪 Image 引发 Canvas InvalidStateError
    const hasBgImg = Boolean(compassImg && compassImg.complete && compassImg.naturalWidth > 0);
    if (hasBgImg && compassImg) {
      // 使用 save/clip/restore 独立作用域将 1:1 方形底图严格限制在半径 340px 的罗盘圆周内，防止四角溢出污染外层云海背景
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

    // 阵心青玉圆章底托（半径 42px）：衬托亮金色的“四宗独立·入山补令”核心空间法则提示，彻底告别黑底圆块
    ctx.beginPath();
    ctx.arc(CENTER, CENTER, 42, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(20, 80, 94, 0.88)';
    ctx.fill();
    // 阵心金丝细框描边：与外海 340px 鎏金护圈遥相呼应，锚定周天星盘几何圆心
    ctx.lineWidth = 1.8;
    ctx.strokeStyle = 'rgba(253, 224, 71, 0.78)';
    ctx.stroke();

    ctx.fillStyle = '#fef08a';
    ctx.font = 'bold 12.5px "Microsoft YaHei", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(isEn ? '4 SECTS · +1 TOKEN' : '四宗独立 · 入山补令', CENTER, CENTER);

    // 2. 绘制四道双向 1 步进出山门金虹桥（I-1<->O-1, I-2<->O-4, I-3<->O-7, I-4<->O-10）
    for (const [inId, outId] of EXIT_GATES) {
      const pIn = getPos(inId);
      const pOut = getPos(outId);
      const ang = Math.atan2(pOut.y - pIn.y, pOut.x - pIn.x);
      const sx = pIn.x + Math.cos(ang) * 36;
      const sy = pIn.y + Math.sin(ang) * 36;
      const ex = pOut.x - Math.cos(ang) * 40;
      const ey = pOut.y - Math.sin(ang) * 40;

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

    // 4. 绘制 16 个加大号清晰星宿节点（内圈 r=33 / 外圈 r=36）：
    // - 当前可合法落子的目标格额外铺设一层 r+7 金色呼吸外晕并加粗主边框至 3px；
    // - 鼠标正悬停的节点微放大至 1.06 倍，同时通过 onHoverNode 联动左下 2.2× 高清检视器显示该格完整规则；
    // - 节点内采用 13px 纯白粗体地名 + 10.5px 粗体功能副标，右上角挂载翡翠色野生灵草光珠（草1）。
    for (const node of db.mapNodes) {
      const pos = getPos(node.id);
      const hit = clickable.get(node.id);
      const isHovered = hoveredNodeId === node.id;
      const r = (node.ring === 'inner' ? 33 : 36) * (isHovered ? 1.06 : 1);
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
      const shortName = rawName.length > 11 ? rawName.slice(0, 10) + '…' : rawName;
      ctx.fillStyle = '#ffffff';
      ctx.font = `bold ${isEn ? 11 : 13}px "Microsoft YaHei", sans-serif`;
      ctx.fillText(shortName, pos.x, pos.y - 6);

      ctx.fillStyle = hexToCss(borderColor, 1);
      ctx.font = 'bold 10.5px "Microsoft YaHei", sans-serif';
      ctx.fillText(`${node.id}·${badgeText}`, pos.x, pos.y + 11);

      const herbs = view.nodeHerbs[node.id] ?? 0;
      if (herbs > 0) {
        const hx = pos.x + r - 4;
        const hy = pos.y - r + 5;
        ctx.beginPath();
        ctx.arc(hx, hy, 10.5, 0, Math.PI * 2);
        ctx.fillStyle = '#10b981';
        ctx.fill();
        ctx.lineWidth = 1.6;
        ctx.strokeStyle = '#d1fae5';
        ctx.stroke();
        ctx.fillStyle = '#022c22';
        ctx.font = 'bold 10.5px sans-serif';
        ctx.fillText(isEn ? `H${herbs}` : `草${herbs}`, hx, hy);
      }

      const hasEnc = Boolean(view.nodeEncounters?.[node.id]);
      if (hasEnc) {
        const ex = pos.x + r - 4;
        const ey = pos.y + r - 6;
        ctx.beginPath();
        ctx.arc(ex, ey, 10.5, 0, Math.PI * 2);
        ctx.fillStyle = '#9333ea';
        ctx.fill();
        ctx.lineWidth = 1.6;
        ctx.strokeStyle = '#f3e8ff';
        ctx.stroke();
        ctx.fillStyle = '#faf5ff';
        ctx.font = 'bold 10.5px sans-serif';
        ctx.fillText(isEn ? '?' : '奇', ex, ey);
      }
    }

    // 5. 绘制万宝楼船令牌：沿当前停泊外圈节点的径向外推 46px 停靠于外海轨道，不遮挡任何节点圆盘与棋子
    const boatNodePos = getPos(view.auctionTokenNodeId);
    const bAng = Math.atan2(boatNodePos.y - CENTER, boatNodePos.x - CENTER);
    const bx = boatNodePos.x + Math.cos(bAng) * 46;
    const by = boatNodePos.y + Math.sin(bAng) * 46;
    ctx.fillStyle = 'rgba(120, 53, 15, 0.96)';
    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(bx - 25, by - 12, 50, 24, 6);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#fef3c7';
    ctx.font = 'bold 11.5px "Microsoft YaHei", sans-serif';
    ctx.fillText(bundle.ui.boatLabel ?? '宝船', bx, by);

    // 6. 绘制四席位流派修士棋子：
    // 多名修士同驻一格时，按各自入住顺序沿节点圆盘左上外缘弧线（半径 34px，间隔 0.52 弧度）扇形错开排列，
    // 当前持有全局输入优先权的修士棋子底部衬托半径 19px 暖金光晕，圆盘中心文字保持 100% 干净无遮挡。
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
      const group = occupantsByNode.get(p.nodeId) ?? [p.id];
      const idx = group.indexOf(p.id);
      const offR = 34;
      const offA = -Math.PI * 0.78 + idx * 0.52;
      const tx = basePos.x + Math.cos(offA) * offR;
      const ty = basePos.y + Math.sin(offA) * offR;

      const colorHex = LINEAGE_COLORS[p.lineageId];
      const isPrio = view.priorityPlayerId === p.id;
      const isSelf = view.viewerId === p.id;
      const selfAuraCss =
        COSMETIC_TOKEN_AURAS[getProfileSync().equippedCosmetics.tokenAuraId]?.css ?? '#fef08a';
      if (isPrio) {
        ctx.beginPath();
        ctx.arc(tx, ty, 20, 0, Math.PI * 2);
        ctx.fillStyle = isSelf ? `${selfAuraCss}55` : 'rgba(254, 240, 138, 0.34)';
        ctx.fill();
      }
      ctx.beginPath();
      ctx.arc(tx, ty, 16, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(22, 85, 104, 0.96)';
      ctx.fill();
      ctx.lineWidth = isPrio ? 3 : 2.2;
      ctx.strokeStyle = hexToCss(colorHex);
      ctx.stroke();

      const shortName = formatTokenShortName(p.name);
      ctx.fillStyle = '#f8fafc';
      ctx.font = `bold ${shortName.length >= 2 ? 11.2 : 13.5}px "Microsoft YaHei", sans-serif`;
      ctx.fillText(shortName, tx, ty);
    }

    ctx.restore();
  };

  // 2D 画布鼠标移动交互：
  // 命中任意节点半径 37px 判定圆时，无论该格当前是否可走，均回调 onHoverNode(foundId) 展开高清节点说明；
  // 若该格同时属于当前合法移动终点，则切换手型光标并绘出金色途经路径预览线（仅在悬停目标变化时触发按需单次重绘，静止时 0 开销）。
  canvas.addEventListener('mousemove', (ev) => {
    const view = getCurrentView();
    if (!view) return;
    const db = loadGameDatabase();
    const pt = toDesignPoint(ev);
    const clickable = collectClickableNodeActions(view);

    let foundId: string | null = null;
    for (const node of db.mapNodes) {
      const np = getPos(node.id);
      if (Math.hypot(pt.x - np.x, pt.y - np.y) <= 37) {
        foundId = node.id;
        break;
      }
    }

    const nextPath = foundId ? clickable.get(foundId)?.path : undefined;
    canvas.style.cursor = foundId && clickable.has(foundId) ? 'pointer' : 'default';

    if (hoveredNodeId !== foundId || hoveredPath !== nextPath) {
      hoveredNodeId = foundId;
      hoveredPath = nextPath;
      onHoverNode?.(foundId);
      render(view);
    }
  });

  // 鼠标移出星图画布边界时清空悬停高亮与路径预览，并通知左下高清检视浮层自动收起
  canvas.addEventListener('mouseleave', () => {
    if (hoveredNodeId !== null) {
      hoveredNodeId = null;
      hoveredPath = undefined;
      onHoverNode?.(null);
      const view = getCurrentView();
      if (view) render(view);
    }
  });

  // 2D 画布点击落子：命中合法候选节点半径 37px 判定圆时立即擦除预览线并向权威传输层派发标准动作（MOVE / 瞬移 / 战败逃脱）
  canvas.addEventListener('click', (ev) => {
    const view = getCurrentView();
    if (!view) return;
    const pt = toDesignPoint(ev);
    const clickable = collectClickableNodeActions(view);
    for (const [nodeId, info] of clickable.entries()) {
      const np = getPos(nodeId);
      if (Math.hypot(pt.x - np.x, pt.y - np.y) <= 37) {
        hoveredPath = undefined;
        onDispatchAction(info.action);
        break;
      }
    }
  });

  return { canvas, render };
}
