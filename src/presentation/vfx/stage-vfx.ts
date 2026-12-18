// 对象池化国风舞台粒子、剑虹、破境金莲与元婴雷劫视觉特效层（src/presentation/vfx/stage-vfx.ts，L5 表现层）。
// 性能与显存优化契约：
// 1. 固定容量粒子对象池（MAX_PARTICLE_POOL = 56）：复用预创建的白色单位圆 Graphics 节点（通过 tint 染色与 scale 控大小），
//    彻底消除每次出牌/斩妖时频繁 new Graphics() 与 .destroy() 造成的 WebGL 顶点缓冲重分配及 JS GC 掉帧；
// 2. 按需唤醒渲染钩子（onAnimStart / onAnimEnd）：配合 PixiStarBoard 的空闲 0% GPU 待机机制，
//    仅在特效补间存活期间唤醒 WebGL Ticker，最后一个粒子归还池中后立即允许渲染器重新休眠。

// 特效调优与扩展指南（供后续美术与动效迭代参考）：
// - 所有特效时长均统一除以入参 speedScale（1x 标准节奏 / 2x 极速刷局节奏），新增特效方法务必遵守此时间缩放约定；
// - 粒子池采用惰性初始化（ensurePool），首屏主菜单不预分配任何 WebGL 几何体，进入牌桌首次触发特效时一次性建好 56 颗常驻复用圆点；
// - 若后续在 public/assets/vfx/ 放入序列帧或星芒纹理贴图（如 spark_gold.webp），只需将 ensurePool 中的 Graphics 单位圆替换为 Sprite(texture)，
//   下方所有径向发射、向上升腾偏置（upwardBias）与染色（tint）补间代码均可 100% 原样复用！

// 五大内置仙侠舞台特效清单与适用事件映射（由 src/presentation/director.ts 统一调度）：
// 1. shakeScreen            : 受击阻尼震屏（飞剑命中强度 6 / 九天雷劫强度 12）；
// 2. spawnFloatingLabel     : 节点上方 17px 描边飘字（采得灵草 "+1 灵草" / 破境新阶名 / 斩妖提示）；
// 3. playSwordSlash         : 外圈讨伐妖兽或发起 1v1 2D6 决斗时的青金剑虹破空突刺 + 16 颗剑气星火；
// 4. playBreakthroughAura   : 九阶灵力冲关或功法转职成功时的脚下金莲阵环扩散 + 22 颗升腾灵雨；
// 5. playTribulationLightning: 结丹后期引劫与元婴渡劫时的 8 段锯齿天雷劈落 + 成败双色粒子星雨。
//
// 对象池借还闭环（acquireParticle -> GSAP tween -> releaseParticle）：
// - 借出时仅寻找 `visible === false` 的休眠圆点复位坐标、染色（tint）与不透明度，若 56 颗瞬间满载则优雅跳过末梢微粒绝不扩容卡顿；
// - 归还时统一将 `visible = false` 且 `alpha = 0` 并触发 `onAnimEnd()` 递减舞台动画引用计数。
import gsap from 'gsap';
import { Container, Graphics, Text } from 'pixi.js';

export interface Point2D {
  x: number;
  y: number;
}

// 最大同屏复用粒子池容量（56 颗）：
// 算账依据：单次破境（22 颗）+ 剑虹命中（16 颗）并发峰值约 38 颗，56 颗容量既充裕覆盖高潮连发，又将粒子总显存锁死在极低常数级。
const MAX_PARTICLE_POOL = 56;

// 全局震屏偏好开关（由统一设置中心实时驱动，照顾晕屏玩家）
let globalScreenShakeEnabled = true;

/** 开启或关闭受击与九天雷劫震屏动效 */
export function setGlobalScreenShakeEnabled(enabled: boolean): void {
  globalScreenShakeEnabled = enabled;
}

export class StageVfxLayer {
  // 顶层无交互特效容器（覆盖在星图节点与棋子之上）
  public readonly container = new Container();
  // 受击震屏绑定的世界父容器（仅抖动内部世界坐标，不影响外层响应式居中视口缩放矩阵）
  private readonly shakeTarget: Container;
  // 与 PixiStarBoard 联动的活跃动画引用计数增减钩子，实现“有特效唤醒满帧、无特效立即 0% GPU 休眠”
  private readonly onAnimStart?: () => void;
  private readonly onAnimEnd?: () => void;
  private readonly particlePool: Graphics[] = [];
  private poolInitialized = false;
  private activeShakeTween: gsap.core.Tween | null = null;

  constructor(shakeTarget: Container, onAnimStart?: () => void, onAnimEnd?: () => void) {
    this.shakeTarget = shakeTarget;
    this.onAnimStart = onAnimStart;
    this.onAnimEnd = onAnimEnd;
    // PixiJS v8 事件穿透：防止满屏粒子或飘字阻挡下方星图节点点击
    this.container.eventMode = 'none';
  }

  /** 惰性预热固定容量粒子池：所有粒子共享半径 4px 的白色圆几何体，运行时仅修改 tint / scale / alpha / x / y */
  private ensurePool(): void {
    if (this.poolInitialized) return;
    this.poolInitialized = true;
    for (let i = 0; i < MAX_PARTICLE_POOL; i++) {
      const g = new Graphics();
      g.circle(0, 0, 4).fill({ color: 0xffffff, alpha: 1 });
      g.visible = false;
      this.container.addChild(g);
      this.particlePool.push(g);
    }
  }

  /** 从对象池借出一颗空闲粒子；若当前同屏粒子已满 56 颗上限则安全熔断跳过，确保极端连击帧率恒稳 */
  private acquireParticle(): Graphics | null {
    this.ensurePool();
    for (const p of this.particlePool) {
      if (!p.visible) {
        p.visible = true;
        return p;
      }
    }
    return null;
  }

  /** 触发舞台受击或雷劫震屏（恒以世界原点 (0,0) 为归位锚点，并终止在途旧震屏防偏移累积与计数泄漏） */
  shakeScreen(intensity = 7, durationSec = 0.26): void {
    if (!globalScreenShakeEnabled) return;
    if (this.activeShakeTween) {
      this.activeShakeTween.kill();
      this.activeShakeTween = null;
      this.shakeTarget.position.set(0, 0);
      this.onAnimEnd?.();
    }
    const proxy = { t: 0 };
    this.onAnimStart?.();
    this.activeShakeTween = gsap.to(proxy, {
      t: 1,
      duration: durationSec,
      onUpdate: () => {
        const damp = 1 - proxy.t;
        this.shakeTarget.x = (Math.random() * 2 - 1) * intensity * damp;
        this.shakeTarget.y = (Math.random() * 2 - 1) * intensity * damp;
      },
      onComplete: () => {
        this.activeShakeTween = null;
        this.shakeTarget.position.set(0, 0);
        this.onAnimEnd?.();
      },
    });
  }

  /** 销毁舞台时回收所有在途粒子与震屏补间并将世界坐标复位至 (0,0) */
  destroy(): void {
    if (this.activeShakeTween) {
      this.activeShakeTween.kill();
      this.activeShakeTween = null;
    }
    this.shakeTarget.position.set(0, 0);
    for (const p of this.particlePool) {
      gsap.killTweensOf(p);
      p.visible = false;
    }
    gsap.killTweensOf(this.container.children);
  }

  /** 在星宿节点上方弹出大字高对比仙侠描边飘字（如 "+1 灵草"、"破境筑基！"） */
  spawnFloatingLabel(pos: Point2D, label: string, color = 0xfbbf24): void {
    // PixiJS v8 Text 参数契约：v8 废弃了旧版多入参构造器，统一接收 { text, style: { stroke: { color, width } } } 单配置对象；
    // 字号提升至 17px 粗体配 4px 深墨描边，确保在亮金节点光晕背景上依然醒目易读。
    const txt = new Text({
      text: label,
      style: {
        fontFamily: '"Microsoft YaHei", "PingFang SC", serif',
        fontSize: 17,
        fontWeight: 'bold',
        fill: color,
        stroke: { color: 0x060911, width: 4 },
      },
    });
    txt.anchor.set(0.5);
    txt.position.set(pos.x, pos.y - 28);
    this.container.addChild(txt);
    this.onAnimStart?.();

    gsap.to(txt, {
      y: pos.y - 68,
      alpha: 0,
      duration: 1.0,
      ease: 'power2.out',
      onComplete: () => {
        txt.destroy();
        this.onAnimEnd?.();
      },
    });
  }

  /** 飞剑破空斩击特效：一道冰青鎏金剑虹加速飞掠至目标节点，命中瞬间震屏并爆开剑气火花 */
  playSwordSlash(from: Point2D, to: Point2D, speedScale = 1): void {
    const beam = new Graphics();
    beam.circle(0, 0, 6).fill({ color: 0x7dd3fc, alpha: 0.96 });
    beam.circle(0, 0, 13).fill({ color: 0xfacc15, alpha: 0.36 });
    beam.position.set(from.x, from.y);
    this.container.addChild(beam);
    this.onAnimStart?.();

    gsap.to(beam, {
      x: to.x,
      y: to.y,
      duration: 0.22 / speedScale,
      ease: 'power3.in',
      onComplete: () => {
        beam.destroy();
        this.onAnimEnd?.();
        this.shakeScreen(6, 0.2);
        this.burstParticles(to, 16, [0x38bdf8, 0xfacc15, 0xffffff], 64, 0.44 / speedScale);
      },
    });
  }

  /** 九阶破境冲霄金莲：脚下金色阵环扩散 + 升腾鎏金灵雨 */
  playBreakthroughAura(pos: Point2D, speedScale = 1): void {
    const ring = new Graphics();
    ring.circle(0, 0, 28).stroke({ width: 3.2, color: 0xfbbf24, alpha: 0.95 });
    ring.position.set(pos.x, pos.y);
    this.container.addChild(ring);
    this.onAnimStart?.();

    gsap.to(ring.scale, { x: 2.6, y: 2.6, duration: 0.62 / speedScale, ease: 'power2.out' });
    gsap.to(ring, {
      alpha: 0,
      duration: 0.62 / speedScale,
      onComplete: () => {
        ring.destroy();
        this.onAnimEnd?.();
      },
    });

    this.burstParticles(pos, 22, [0xfbbf24, 0xfde68a, 0x38bdf8], 76, 0.72 / speedScale, true);
  }

  /** 洗髓删牌水墨暗金消融粒子：玄墨碎片与暗金火星向上飘散泯灭 */
  playBanishInkDissolve(pos: Point2D, speedScale = 1): void {
    this.burstParticles(pos, 18, [0x334155, 0x94a3b8, 0xf59e0b], 56, 0.62 / speedScale, true);
  }

  /** 元婴九天紫霄雷劫：从天穹劈落 8 段锯齿雷霆并伴随强震屏，证道成功时绽放灿金仙雨 */
  playTribulationLightning(pos: Point2D, succeeded: boolean, speedScale = 1): void {
    const bolt = new Graphics();
    const startX = pos.x + (Math.random() * 40 - 20);
    const startY = Math.max(12, pos.y - 250);
    const segments = 8;

    // 生成 8 段横向随机折线模拟九天劈落的锯齿神雷：渡劫成功（succeeded=true）渲染灿金仙雷并爆开 36 颗大范围金莲星雨，
    // 渡劫受挫（succeeded=false）渲染妖紫劫雷并伴随赤红破损火花，直观传递道基受损反馈。
    bolt.moveTo(startX, startY);
    for (let i = 1; i < segments; i++) {
      const ratio = i / segments;
      const nx = startX + (pos.x - startX) * ratio + (Math.random() * 34 - 17);
      const ny = startY + (pos.y - startY) * ratio;
      bolt.lineTo(nx, ny);
    }
    bolt.lineTo(pos.x, pos.y);
    bolt.stroke({ width: 4.2, color: succeeded ? 0xfef08a : 0xc084fc, alpha: 1 });
    this.container.addChild(bolt);
    this.onAnimStart?.();

    this.shakeScreen(12, 0.36);
    this.burstParticles(
      pos,
      succeeded ? 36 : 22,
      succeeded ? [0xfacc15, 0xfef08a, 0x38bdf8] : [0xa855f7, 0xef4444, 0xe2e8f0],
      succeeded ? 124 : 78,
      0.86 / speedScale,
    );

    gsap.to(bolt, {
      alpha: 0,
      duration: 0.44 / speedScale,
      ease: 'power2.in',
      onComplete: () => {
        bolt.destroy();
        this.onAnimEnd?.();
      },
    });
  }

  /** 从固定容量对象池发射 count 颗径向粒子，动画结束时仅置 visible=false 归还池中零销毁开销 */
  private burstParticles(
    origin: Point2D,
    count: number,
    palette: number[],
    radius: number,
    durationSec: number,
    upwardBias = false,
  ): void {
    for (let i = 0; i < count; i++) {
      const p = this.acquireParticle();
      if (!p) break;

      // 复用池中单颗单位圆 Graphics：直接改写 GPU 顶点着色器乘色属性 p.tint 与缩放比 sc，零几何体网格重建开销；
      // 动画结束回调仅置 p.visible = false 归还对象池并递减活跃动画计数，全程零 GC 垃圾回收压力。
      p.tint = palette[i % palette.length];
      const sc = 0.55 + Math.random() * 0.65;
      p.scale.set(sc);
      p.alpha = 0.96;
      p.position.set(origin.x, origin.y);

      const angle = Math.random() * Math.PI * 2;
      const dist = (0.3 + Math.random() * 0.7) * radius;
      const tx = origin.x + Math.cos(angle) * dist;
      const ty = origin.y + Math.sin(angle) * dist - (upwardBias ? 38 + Math.random() * 28 : 0);

      this.onAnimStart?.();
      gsap.to(p, {
        x: tx,
        y: ty,
        alpha: 0,
        duration: durationSec * (0.76 + Math.random() * 0.36),
        ease: 'power2.out',
        onComplete: () => {
          p.visible = false;
          this.onAnimEnd?.();
        },
      });
    }
  }
}
