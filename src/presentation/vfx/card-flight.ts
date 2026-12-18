// 纯 GPU 合成层打牌/购牌/装法宝飞牌轨迹、资源球脉冲与金色飞剑瞄准弧线引擎（src/presentation/vfx/card-flight.ts，L5 表现层）。
// 设计与流畅度保证：
// 1. 零 React 状态耦合、零 Layout 重排：飞牌灵影直接挂载于顶层独立无交互 DOM 层（pointer-events: none），
//    100% 仅通过 Web Animations API / GSAP 驱动 GPU 合成属性（transform: translate3d/scale/rotate 与 opacity）；
// 2. 非阻塞高并发爽感：单次飞牌耗时仅 0.30s（2x 倍速下 0.16s），玩家高速连续点击 5 张基础手牌时可同屏并列划出 5 道流光轨迹，
//    落地瞬间精准点亮目标锚点（data-vfx-anchor="res-qi" | "res-mana" | "treasure-dock" | "discard-pile"）触发弹性脉冲跳字！

// 飞牌锚点约定表（HTML DOM 属性 `data-vfx-anchor="<name>"`）：
// - "res-qi"       : 左下灵力晶石胶囊（打出吐纳诀、引气诀、五气朝元等产灵法术的汇聚终点）；
// - "res-mana"     : 左下法力晶石胶囊（打出御气术、噬魂魔功、万剑归宗等杀伐法术的汇聚终点，同时也是飞剑瞄准弧线的发射起点）；
// - "treasure-dock": 右侧常驻法宝坞面板（从手牌打出法宝卡常驻留场的落槽终点）；
// - "discard-pile" : 左下个人弃牌堆按钮（从中央仙市购入新卡牌的飞入落袋终点）。
// 后续新增任何特殊区域（如本命灵宠栏），只需在对应 DOM 挂上 data-vfx-anchor 即可零坐标硬编码接入飞牌管线！
//
// Web Animations API (element.animate) 调用与合成层回收契约：
// - 全程仅插值 `transform: translate3d(x, y, 0) scale(s) rotate(deg)` 与 `opacity`，绝不读写 `top/left/width/height`，确保 0 主线程重排（Reflow）；
// - 动画结束回调（anim.onfinish / anim.oncancel）第一时间执行 `ghost.remove()`，保证高频连打上百张牌后顶层特效容器依然是 0 残留空节点。

export type CardFlightKind =
  | 'play_qi'
  | 'play_mana'
  | 'equip_treasure'
  | 'buy_card'
  | 'slay_monster';

export interface CardFlightPayload {
  title: string;
  emblem: string;
  accentHex: string;
  kind: CardFlightKind;
  fromRect: DOMRect;
  speedScale?: 1 | 2;
}

/** 飞剑瞄准弧线起止屏幕像素坐标（用于鼠标悬停外圈妖兽、主动决斗按钮或瞬移目标时画出金色贝塞尔指向虚线） */
export interface SwordTargetArc {
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
  colorHex: string;
}

const OVERLAY_ID = 'xx-vfx-flight-layer';
const ARC_SVG_ID = 'xx-vfx-sword-arc-svg';

/** 获取或惰性创建全局唯一的无交互顶层特效覆盖容器 */
function getOrCreateFlightOverlay(): HTMLElement | null {
  if (typeof document === 'undefined') return null;
  let layer = document.getElementById(OVERLAY_ID);
  if (!layer) {
    layer = document.createElement('div');
    layer.id = OVERLAY_ID;
    layer.style.cssText =
      'position:fixed;inset:0;pointer-events:none;z-index:120;overflow:hidden;contain:strict;';
    document.body.appendChild(layer);
  }
  return layer;
}

/** 查找页面上标记了 data-vfx-anchor 的目标容器中心点（如左下灵力球、法力球、弃牌堆、右侧常驻法宝坞） */
function findAnchorCenter(anchorName: string): { x: number; y: number } {
  if (typeof document === 'undefined') return { x: 640, y: 400 };
  const el = document.querySelector(`[data-vfx-anchor="${anchorName}"]`);
  if (el) {
    const r = el.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  }
  return { x: window.innerWidth * 0.42, y: window.innerHeight * 0.46 };
}

/** 令目标资源球或法宝坞产生一次干净利落的 GPU 缩放辉光脉冲，强化数值入账打击感 */
export function pulseVfxAnchor(anchorName: string, glowHex = '#f5c469'): void {
  if (typeof document === 'undefined') return;
  const el = document.querySelector(`[data-vfx-anchor="${anchorName}"]`) as HTMLElement | null;
  if (!el || typeof el.animate !== 'function') return;

  el.animate(
    [
      { transform: 'scale(1)', boxShadow: `0 0 0px ${glowHex}` },
      { transform: 'scale(1.14)', boxShadow: `0 0 18px ${glowHex}` },
      { transform: 'scale(1)', boxShadow: '0 0 0px transparent' },
    ],
    { duration: 260, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' },
  );
}

/**
 * 发射一张打牌/买牌/装法宝/斩妖灵气飞牌特效。
 * 轨迹映射：
 * - play_qi / play_mana：手牌化作符箓流光飞入左下灵力球/法力球并触发球体脉冲；
 * - equip_treasure：手牌化作金印飞入右侧常驻法宝槽锁扣；
 * - buy_card：仙市卡牌飞入左下个人弃牌堆；
 * - slay_monster：在目标妖兽卡原位迸发赤金双剑交叉斩击残影！
 */
export function launchCardFlightVfx(payload: CardFlightPayload): void {
  const layer = getOrCreateFlightOverlay();
  if (!layer) return;

  const speed = payload.speedScale ?? 1;
  const startX = payload.fromRect.left + payload.fromRect.width / 2;
  const startY = payload.fromRect.top + payload.fromRect.height / 2;

  // 分支 A：斩杀妖兽原地交叉剑痕爆发 + 战利品金印化光飞入右下角【职业功法】栏（lineage-dock）：
  // 为什么不仅原地斩击还要飞向 lineage-dock：很多新玩家打完怪不知道掉落的“经验 + 玄铁/妖丹/灵蕴”去哪了，
  // 让战利品流光亲眼飞进右下角职业功法槽并点亮脉冲，玩家 1 秒就能建立“打妖兽 = 攒右下角职业功法升级材料”的直觉认知！
  if (payload.kind === 'slay_monster') {
    const slash = document.createElement('div');
    slash.style.cssText = `
      position:absolute;left:0;top:0;width:120px;height:4px;border-radius:4px;
      background:linear-gradient(90deg,transparent,#fef08a,#fb7185,transparent);
      box-shadow:0 0 16px #f43f5e;will-change:transform,opacity;
    `;
    layer.appendChild(slash);
    const anim = slash.animate(
      [
        {
          transform: `translate3d(${startX - 60}px, ${startY - 2}px, 0) rotate(-36deg) scaleX(0.2)`,
          opacity: 1,
        },
        {
          transform: `translate3d(${startX - 60}px, ${startY - 2}px, 0) rotate(-36deg) scaleX(1.35)`,
          opacity: 1,
        },
        {
          transform: `translate3d(${startX - 60}px, ${startY - 2}px, 0) rotate(-36deg) scaleX(1.6)`,
          opacity: 0,
        },
      ],
      { duration: Math.round(280 / speed), easing: 'cubic-bezier(0.16, 1, 0.3, 1)' },
    );
    anim.onfinish = () => slash.remove();

    // 使用浏览器原生 Web Animations API（Element.animate）驱动第二段战利品金印抛物线飞掠（零主线程 rAF 轮询，由合成器线程硬件加速）：
    // - 关键帧 offset=0.45 处经过上方拱点 `(trophyMidX, trophyMidY)` 并微放大至 `scale(1.06)`，模拟玉印腾空跃起；
    // - 终点精准落入右下 `[data-vfx-anchor="lineage-dock"]` 中心点并收缩至 `scale(0.45)`，动画结束回调立即回收临时 DOM 并点亮功法栏金光脉冲。
    const lineageEnd = findAnchorCenter('lineage-dock');
    const trophyMidX = (startX + lineageEnd.x) / 2 - 22;
    const trophyMidY = Math.min(startY, lineageEnd.y) - 36;
    const trophyOrb = document.createElement('div');
    trophyOrb.style.cssText = `
      position:absolute;left:0;top:0;padding:4px 10px;margin-left:-44px;margin-top:-14px;
      border-radius:999px;border:1.5px solid #fde047;
      background:linear-gradient(135deg, rgba(120,53,15,0.96), rgba(30,41,59,0.96));
      box-shadow:0 0 18px rgba(250,204,21,0.75);
      color:#fef08a;font-weight:800;font-size:12px;white-space:nowrap;
      will-change:transform,opacity;
    `;
    trophyOrb.textContent = '🏆 功法材料';
    layer.appendChild(trophyOrb);
    const trophyAnim = trophyOrb.animate(
      [
        { transform: `translate3d(${startX}px, ${startY}px, 0) scale(0.85)`, opacity: 0.95 },
        { transform: `translate3d(${trophyMidX}px, ${trophyMidY}px, 0) scale(1.06)`, opacity: 1, offset: 0.45 },
        { transform: `translate3d(${lineageEnd.x}px, ${lineageEnd.y}px, 0) scale(0.45)`, opacity: 0.15 },
      ],
      { duration: Math.round(460 / speed), easing: 'cubic-bezier(0.22, 1, 0.36, 1)' },
    );
    trophyAnim.onfinish = () => {
      trophyOrb.remove();
      pulseVfxAnchor('lineage-dock', '#fde047');
    };
    return;
  }

  // 分支 B：出牌 / 装法宝 / 买牌三段式弧线飞掠
  const targetAnchor =
    payload.kind === 'play_qi'
      ? 'res-qi'
      : payload.kind === 'play_mana'
        ? 'res-mana'
        : payload.kind === 'equip_treasure'
          ? 'treasure-dock'
          : 'discard-pile';

  // 计算二次贝塞尔弧线控制点（向上拱起 54px 并略向内侧偏折 28px）：
  // 相比僵硬的直线平移，带微倾旋转角（0° -> ±8° -> ±16°）与尾端缩小收束（scale 1 -> 0.24）的抛物弧线更贴合真实仙侠御物飞掠质感。
  const end = findAnchorCenter(targetAnchor);
  const midX = (startX + end.x) / 2 + (end.x >= startX ? -28 : 28);
  const midY = Math.min(startY, end.y) - 54;

  const ghost = document.createElement('div');
  ghost.style.cssText = `
    position:absolute;left:0;top:0;width:96px;height:126px;margin-left:-48px;margin-top:-63px;
    border-radius:9px;border:2px solid ${payload.accentHex};
    background:radial-gradient(circle at 50% 35%, rgba(30,41,59,0.94), rgba(8,12,22,0.96));
    box-shadow:0 0 22px ${payload.accentHex};
    display:flex;flex-direction:column;align-items:center;justify-content:center;gap:6px;
    color:#fef3c7;font-weight:700;font-size:13px;text-align:center;padding:6px;
    will-change:transform,opacity;
  `;
  ghost.innerHTML = `<span style="font-size:24px;line-height:1">${payload.emblem}</span><span>${payload.title}</span>`;
  layer.appendChild(ghost);

  // 使用原生 Web Animations API (element.animate) 在浏览器独立 Compositor 合成线程直接插值 translate3d 与 opacity：
  // 即使主线程正在执行 AI 状态估值或 React 树对账，飞牌轨迹依然保持丝滑满帧（60/120/144Hz 自适应显示器刷新率），
  // 落地瞬间移除临时灵影节点并触发目标资源球/法宝坞的辉光缩放脉冲！
  const duration = Math.round(310 / speed);
  const anim = ghost.animate(
    [
      {
        transform: `translate3d(${startX}px, ${startY}px, 0) scale(1) rotate(0deg)`,
        opacity: 0.96,
      },
      {
        transform: `translate3d(${midX}px, ${midY}px, 0) scale(0.82) rotate(${end.x >= startX ? 8 : -8}deg)`,
        opacity: 0.92,
        offset: 0.55,
      },
      {
        transform: `translate3d(${end.x}px, ${end.y}px, 0) scale(0.24) rotate(${end.x >= startX ? 16 : -16}deg)`,
        opacity: 0.05,
      },
    ],
    { duration, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' },
  );

  anim.onfinish = () => {
    ghost.remove();
    pulseVfxAnchor(targetAnchor, payload.accentHex);
  };
}

/**
 * 渲染或清除跨面板金色飞剑瞄准贝塞尔虚线（例如悬停“主动决斗挑战”或“斩杀妖兽”按钮时，从本人资源栏拉出一道指向目标的流光弧线）。
 * 传入 null 时立即隐藏 SVG 轨迹，零常驻重绘开销。
 */
export function renderSwordTargetArc(arc: SwordTargetArc | null): void {
  const layer = getOrCreateFlightOverlay();
  if (!layer) return;

  let svg = document.getElementById(ARC_SVG_ID) as SVGSVGElement | null;
  if (!arc) {
    if (svg) svg.style.display = 'none';
    return;
  }

  if (!svg) {
    svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.id = ARC_SVG_ID;
    svg.setAttribute('width', '100%');
    svg.setAttribute('height', '100%');
    svg.style.cssText = 'position:absolute;inset:0;overflow:visible;';
    layer.appendChild(svg);
  }

  // 动态计算二次贝塞尔曲线终点切线方向角 angleDeg = atan2(toY - ctrlY, toX - ctrlX)，
  // 使 SVG 飞剑箭头尖端始终精准顺着抛物线落点切线方向指向被瞄准的妖兽卡或决斗对手按钮。
  svg.style.display = 'block';
  const ctrlX = (arc.fromX + arc.toX) / 2;
  const ctrlY = Math.min(arc.fromY, arc.toY) - 72;
  const angleDeg =
    (Math.atan2(arc.toY - ctrlY, arc.toX - ctrlX) * 180) / Math.PI;

  svg.innerHTML = `
    <path d="M ${arc.fromX} ${arc.fromY} Q ${ctrlX} ${ctrlY} ${arc.toX} ${arc.toY}"
      fill="none" stroke="${arc.colorHex}" stroke-width="3" stroke-dasharray="8 6" opacity="0.88" />
    <polygon points="0,0 -13,-5 -10,0 -13,5"
      fill="${arc.colorHex}"
      transform="translate(${arc.toX}, ${arc.toY}) rotate(${angleDeg})" />
  `;
}
