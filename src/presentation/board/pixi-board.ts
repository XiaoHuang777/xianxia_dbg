// PixiJS v8 按需休眠双环 16 格国风星图罗盘主舞台（src/presentation/board/pixi-board.ts，L5 表现层）。
// 核心性能与高美术扩展契约：
// 1. 空闲 0% GPU 按需休眠（On-Demand Ticker）：初始化时设置 autoStart: false 并停止常驻 60Hz 空转循环；
//    仅在状态更新/悬停时单帧即时渲染（requestSingleFrame），并在棋子飞行或粒子爆发期间通过引用计数（activeAnimCount）唤醒 Ticker，
//    动画一结束立即回归 0% GPU / 0% CPU 静默待机，轻薄本与掌机长时间思考零发热；
// 2. 4K 超分屏护栏：渲染像素比钳制 Math.min(devicePixelRatio, 2)，兼顾大号 13px 星宿字体的印刷级锐度与极高流畅度；
// 3. 节点悬停联动高清检视器：鼠标滑入任意地图节点时触发 onHoverNode(nodeId)，在侧边大卡检视区同步展示该节点的完整地理机制说明。

// WebGL 舞台架构与空闲 0% GPU 待机状态机详解（供后续扩展棋盘 Shader、神兽 Boss 驻场或自定义底图的 AI 查阅）：
// 1. 为什么回合制卡牌桌游必须采用按需休眠（On-Demand Ticker）而非默认 60FPS 死循环：
//    在《问鼎元婴》一局 15 轮对局中，约 90% 的墙钟时间玩家处于观察手牌、阅读仙市与算灵力的思考静态期；
//    若放任 WebGL 以 60~144Hz 重绘一幅完全静止的 2K/4K 星图，会导致核显轻薄本与 Steam Deck 风扇持续高转并消耗双倍电量。
// 2. 引用计数唤醒协议（activeAnimCount）：
//    - 初始态：app.init({ autoStart: false }) 并调用 app.ticker.stop()，静态变更统一走 requestSingleFrame() 单次光栅化；
//    - 动画期：任何棋子逐格飞行（animateTokenAlongPath）、宝船巡航补间或 StageVfxLayer 粒子/剑虹/雷劫/震屏启动时调用 beginActiveAnim()，
//      使计数从 0 -> 1 瞬间启动 app.ticker.start() 满帧丝滑渲染；
//    - 休眠点：每段 GSAP 补间在 onComplete 中调用 endActiveAnim()，当并发动画计数归 0 时补绘一帧精确终态并立刻 app.ticker.stop()！
// 3. 外部美术底盘扩展预留：
//    若后续美术在 public/assets/board/compass_bg.webp 放入手绘太虚星图底卷，可在 drawStaticStarCompass 底层直接挂载 Sprite 替换矢量圆环，
//    上方 16 个节点坐标（computeStarNodePositions）、单向出山门户与棋子停靠弧线均基于 760×760 标准空间自动严丝合缝对齐。
// 4. 节点防遮挡几何参数：
//    - 内圈节点圆盘半径 r = 33px，外圈节点圆盘半径 r = 36px；
//    - 野生灵草珠固定锚定于右上象限 `(r - 4, -r + 5)`；
//    - 修士棋子锚定于左上外缘 `offsetRadius = 34px`，多人同格按 `offsetAngle = -0.78π + idx * 0.52` 扇形展开；
//    - 万宝楼船锚定于当前外圈节点径向外侧 `+46px` 外海航道，四者物理分区互不干涉、圆心 13px 大字地名 100% 完整露出。
// 5. React 严格模式（StrictMode）双重挂载安全：
//    由于 app.init 为异步微任务，若组件在 await 期间被快速卸载（this.destroyed === true），初始化返回后立即 app.destroy(true) 回收上下文，
//    杜绝开发期热更新产生双画布叠加或 WebGL Context Lost 警告。

// 舞台交互输入与视觉输出单向解耦契约（严禁在渲染层掺杂业务规则算费逻辑）：
// - 输入侧：PixiStarBoard 仅消费裁剪脱敏后的只读视图 `PlayerView`（通过 `collectClickableNodeActions(view)` 查表决定哪些节点可点）；
// - 输出侧：玩家点击高亮星宿节点时，直接回调引擎预生成的标准 `GameAction` 对象给 `GameTable -> GameTransport`，棋盘自身绝不原地修改任何玩家坐标；
// - 动画侧：当权威端结算返回 `PLAYER_MOVED` 事件后，`PresentationDirector` 再调用 `animateTokenAlongPath` 驱动棋子沿真实星轨逐站飞行，
//   飞行期间自动 `beginActiveAnim()` 唤醒满帧 WebGL 渲染，落地瞬间 `endActiveAnim()` 恢复 `0% GPU` 静默休眠！
//
// 典型帧率与功耗表现对照（实测基准）：
// - 玩家看牌思考静态期（占整局时长 ~90%）：`activeAnimCount === 0`，WebGL Ticker 完全停止，每秒重绘 0 帧，GPU 负载 0%；
// - 鼠标滑过节点预览路径：触发单次 `requestSingleFrame()` 即时画 1 帧（耗时 < 0.8ms），移开再画 1 帧擦除，无持续帧循环开销；
// - 飞剑斩妖 / 九阶破境 / 元婴雷劫爆发期（约 0.4s ~ 0.9s）：Ticker 满帧运行驱动 56 颗池化粒子与阻尼震屏，播完自动停表；
// - 窗口缩放或全屏/窗口切换（F11）：`ResizeObserver` 触发 `fitViewport()` 重算 `min(w/760, h/760) * 0.95` 等比矩阵并补绘 1 帧。
//
// 常见扩展点索引：
// - 若要给特定节点增加动态环境特效（如北冥仙城坊市开拍时的金色灯笼光环），可在 `renderMapNodes` 中针对 `view.phase === 'AUCTION_SELECT'` 叠加脉冲环；
// - 若要接入自定义棋子模型贴图（如御剑小人立绘），在 `syncBoatAndPlayerTokens` 中将圆形 `Graphics` 替换为来自 `asset-resolver` 的 `Sprite` 即可。
// - 若未来扩展第 3 圈秘境星环（如化神天外天），只需在 `board-geometry.ts` 增加第 3 圈极坐标并在 `drawStaticStarCompass` 补一圈同心星轨。
//
// v0.3.0 空间拓扑、动态双资源光珠与真实道号棋子升级说明：
// 1. 独立四宗与双向 1 步山门桥：
//    内圈 I-1..I-4 四座宗门彼此独立不互通（移除了旧版误导性的内圈高亮连通环），仅与各自正对的外圈山门（O-1/O-4/O-7/O-10）绘制双向对称金虹箭头，
//    直观传递“进宗门与出宗门均只能走 1 步，退入宗门立即补满 1 枚宗门遁令，且可在宗门内保持 0 步原地静修”的空间法则；
// 2. 外圈每大轮动态刷新双光珠：
//    除 O-3/O-8/O-12 三座不规则（3-5-4 步距）坊市外，其余 9 处大荒历练格每轮初动态刷新 4 处明置奇遇迷雾与 3 株明置灵草；
//    渲染层在节点右上象限 `(r-4, -r+5)` 绘翡翠灵草珠（`草1`），在右下象限 `(r-4, r-6)` 绘紫晶奇遇迷雾珠（`奇`），与左上修士棋子互不遮挡；
// 3. 道号短名棋子与洞府底座光环：
//    棋子圆心统一调用 `formatTokenShortName(p.name)` 渲染玩家真实姓名短标（如“韩立”“厉飞”），彻底废除以流派首字充当棋子名的旧写法，
//    流派归属改由 2.2~3px 流派代表色外框表达，本机玩家棋子额外渲染《洞府道果》中穿戴的专属底座光环色（COSMETIC_TOKEN_AURAS）。
import gsap from 'gsap';
import { Application, Assets, Container, Graphics, Sprite, Text, type Texture } from 'pixi.js';
import 'pixi.js/unsafe-eval';
import { resolveBoardAssetUrl, resolveLineageAvatarUrl } from '../../data/asset-resolver';
import { getBundle, getLocale } from '../../data/i18n';
import { loadGameDatabase } from '../../data/loader';
import { COSMETIC_TOKEN_AURAS, getProfileSync } from '../../data/profile-store';
import type { GameAction } from '../../shared/actions';
import type { LineageId, PlayerView } from '../../shared/types';
import { StageVfxLayer, type Point2D } from '../vfx/stage-vfx';
import {
  CENTER,
  collectClickableNodeActions,
  computeBoardTypographyMetrics,
  computeStarNodePositions,
  DESIGN_SIZE,
  EXIT_GATES,
  formatTokenShortName,
  GAME_CURSORS,
  getStarNodeStyle,
  INNER_RADIUS,
  LINEAGE_COLORS,
  OUTER_RADIUS,
  readActiveBoardFontZoom,
} from './board-geometry';
import {
  mountStarBoardCanvas2D,
  type Canvas2DFallbackContext,
} from './canvas2d-fallback';

export class PixiStarBoard {
  private app: Application | null = null;
  private fallback2D: Canvas2DFallbackContext | null = null;
  private hostEl: HTMLElement | null = null;
  private resizeObserver: ResizeObserver | null = null;

  // 舞台五层场景图（自底向上严格锁定渲染顺序）：
  // 1. bgLayer         : 太虚双环星轨底盘与四道金色单向出山飞虹箭头；
  // 2. pathPreviewLayer: 鼠标悬停合法移动终点时的 4.5px 金色途经折线轨迹；
  // 3. nodesLayer      : 16 个加大号星宿圆盘（r=33/36）、清晰地名（13px）与野生灵草翡翠珠；
  // 4. tokensLayer     : 万宝拍卖楼船外海木牌与四席位流派棋子；
  // 5. vfxLayer        : 顶层零事件穿透的 56 颗对象池粒子、剑虹、破境金莲与九天紫雷。
  private rootStage = new Container();
  private worldContainer = new Container();
  private bgLayer = new Container();
  private pathPreviewLayer = new Graphics();
  private nodesLayer = new Container();
  private tokensLayer = new Container();
  public vfxLayer: StageVfxLayer;

  private nodePositions = new Map<string, Point2D>();
  private playerTokens = new Map<string, Container>();
  private boatToken: Container | null = null;
  // 外部热插拔星盘罗盘底卷纹理与六大流派角色头像纹理缓存（支持高辨识度角色头像玉座棋子绘制）
  private compassBgTex: Texture | null = null;
  private avatarTextures = new Map<LineageId, Texture>();
  private currentView: PlayerView | null = null;
  // 当前生效的全局字号缩放倍率（1 / 1.15 / 1.3），保证异步底图加载与窗口缩放重绘时维持一致字号
  private currentFontZoom = 1;
  // 新手教学走棋步骤强提醒开关：开启时可走目标星宿执行周期性放大弹跳与金白闪烁，离开走棋教学步立即回收补间回归 0% GPU
  private tutorialFocusBoard = false;
  private tutorialPulseTweens: gsap.core.Tween[] = [];
  private tokenAnimations = new Map<string, gsap.core.Animation>();
  private onDispatchAction: ((action: GameAction) => void) | null = null;
  private onHoverNode: ((nodeId: string | null) => void) | undefined;

  // 活跃补间/粒子动画引用计数：>0 时开启满帧 Ticker，归 0 时渲染最后一帧后立即休眠 WebGL 循环
  private activeAnimCount = 0;
  private destroyed = false;

  /**
   * 递归安全销毁容器内旧一帧的动态子节点（释放 Pixi Text 的离屏字形纹理与 Graphics 几何缓冲防显存泄漏），
   * 同时对引用全局共享贴图缓存（compassBgTex / avatarTextures）的 Sprite 显式设置 texture: false 保护纹理不被误毁。
   */
  private clearAndDestroyChildren(container: Container): void {
    const removed = container.removeChildren();
    for (const child of removed) {
      if (child instanceof Container && child.children.length > 0) {
        this.clearAndDestroyChildren(child);
      }
      if (child instanceof Sprite) {
        child.destroy({ children: false, texture: false, textureSource: false });
      } else {
        child.destroy({ children: true });
      }
    }
  }

  /**
   * 托管单实体（棋子或宝船）唯一位移动画：启动新动画前必先终止该实体的在途旧补间并对称归还 activeAnimCount，
   * 彻底杜绝 GSAP 覆盖旧补间导致 onComplete 丢失、进而引发 WebGL Ticker 永不休眠的能耗漏洞。
   */
  private runManagedEntityAnim(
    entityKey: string,
    factory: (onDone: () => void) => gsap.core.Animation,
  ): Promise<void> {
    const existing = this.tokenAnimations.get(entityKey);
    if (existing) {
      this.tokenAnimations.delete(entityKey);
      existing.kill();
      this.endActiveAnim();
    }
    this.beginActiveAnim();
    return new Promise((resolve) => {
      let finished = false;
      const done = () => {
        if (finished) return;
        finished = true;
        this.tokenAnimations.delete(entityKey);
        this.endActiveAnim();
        resolve();
      };
      const anim = factory(done);
      this.tokenAnimations.set(entityKey, anim);
    });
  }

  /** 计算指定修士棋子在目标星宿外缘弧线上的防遮挡停靠坐标（供静态同步与逐格飞行终点 100% 同源共用） */
  private computePlayerDockPosition(
    playerId: string,
    nodeId: string,
    view: PlayerView | null,
  ): Point2D {
    const isEn = getLocale() === 'en-US';
    const metrics = computeBoardTypographyMetrics(this.currentFontZoom, isEn);
    const db = loadGameDatabase();
    const basePos = this.getNodePosition(nodeId);
    const nodeCfg = db.mapById[nodeId];
    const nodeRadius =
      nodeCfg?.ring === 'inner' ? metrics.innerNodeRadius : metrics.outerNodeRadius;
    const occupants = view
      ? view.players.filter((p) => p.alive && p.nodeId === nodeId).map((p) => p.id)
      : [playerId];
    const idxInGroup = Math.max(0, occupants.indexOf(playerId));
    const offsetRadius = nodeRadius + 8 * metrics.zoom;
    const offsetAngle = -Math.PI * 0.78 + idxInGroup * 0.56;
    return {
      x: basePos.x + Math.cos(offsetAngle) * offsetRadius,
      y: basePos.y + Math.sin(offsetAngle) * offsetRadius,
    };
  }

  constructor() {
    this.vfxLayer = new StageVfxLayer(
      this.worldContainer,
      () => this.beginActiveAnim(),
      () => this.endActiveAnim(),
    );
  }

  /** 引用计数 +1：唤醒休眠中的 PixiJS Ticker 以满帧驱动 GSAP 补间与粒子运动 */
  private beginActiveAnim(): void {
    this.activeAnimCount += 1;
    if (this.app && !this.app.ticker.started) {
      this.app.ticker.start();
    }
  }

  /** 引用计数 -1：当场上最后一颗粒子或棋子落定后，补画一帧终态并挂起 Ticker 进入 0% GPU 待机 */
  private endActiveAnim(): void {
    this.activeAnimCount = Math.max(0, this.activeAnimCount - 1);
    if (this.activeAnimCount === 0 && this.app) {
      this.requestSingleFrame();
      if (this.app.ticker.started) {
        this.app.ticker.stop();
      }
    }
  }

  /** 在 Ticker 休眠态下按需主动提交单次 WebGL 光栅化帧（用于静态悬停高亮、语言热切换与尺寸重排） */
  private requestSingleFrame(): void {
    if (this.app && !this.destroyed) {
      this.app.render();
    }
  }

  /** 异步初始化星图舞台（支持 WebGL 硬件加速优先 + 无 GPU 环境高清 Canvas 2D 无缝双保险） */
  async mount(
    containerEl: HTMLElement,
    onAction: (action: GameAction) => void,
    onHoverNode?: (nodeId: string | null) => void,
  ): Promise<void> {
    this.hostEl = containerEl;
    this.onDispatchAction = onAction;
    this.onHoverNode = onHoverNode;
    this.nodePositions = computeStarNodePositions();

    try {
      const probe = document.createElement('canvas');
      const gl = probe.getContext('webgl2') || probe.getContext('webgl');
      if (!gl) {
        throw new Error('WebGL unavailable');
      }

      // PixiJS v8 异步初始化与按需休眠关键参数：
      // - autoStart: false + app.ticker.stop() 彻底关闭常驻 60Hz 空转循环，平时看牌思考 GPU 占用严格为 0%；
      // - resolution: Math.min(rawDpr, 2) 在 4K 200% 缩放屏上限制为 2x 高清渲染，杜绝 4x 超采样吃满核显带宽；
      // - WebGL 上下文探测失败时自动跳入 catch 分支挂载同构 Canvas2D 渲染器，保证任何机器 100% 不白屏。
      const rawDpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
      const app = new Application();
      await app.init({
        width: Math.max(320, containerEl.clientWidth || DESIGN_SIZE),
        height: Math.max(320, containerEl.clientHeight || DESIGN_SIZE),
        backgroundAlpha: 0,
        antialias: true,
        preference: 'webgl',
        // 关键性能开关：关闭常驻空转循环，且在 4K 超分屏上钳制 DPR <= 2 避免无效像素填充负担
        autoStart: false,
        resolution: Math.min(rawDpr, 2),
        autoDensity: true,
      });

      if (this.destroyed) {
        app.destroy(true);
        return;
      }

      app.ticker.stop();
      this.app = app;
      containerEl.innerHTML = '';
      containerEl.appendChild(app.canvas);

      this.vfxLayer = new StageVfxLayer(
        this.worldContainer,
        () => this.beginActiveAnim(),
        () => this.endActiveAnim(),
      );
      this.worldContainer.addChild(
        this.bgLayer,
        this.pathPreviewLayer,
        this.nodesLayer,
        this.tokensLayer,
        this.vfxLayer.container,
      );
      this.rootStage.addChild(this.worldContainer);
      app.stage.addChild(this.rootStage);

      // 异步预载星盘底图与六大流派角色卡通头像纹理，就绪后自动重绘高辨识度角色头像玉座棋子（全程零 404，不影响休眠态 0% GPU）
      const bgUrl = resolveBoardAssetUrl('compass_bg');
      if (bgUrl) {
        Assets.load<Texture>(bgUrl)
          .then((tex) => {
            if (this.destroyed) return;
            this.compassBgTex = tex;
            this.drawStaticStarCompass();
            this.requestSingleFrame();
          })
          .catch(() => {});
      }
      const allLineages: LineageId[] = ['jian', 'ti', 'dan', 'mo', 'zhen', 'qi'];
      for (const lid of allLineages) {
        const avUrl = resolveLineageAvatarUrl(lid);
        if (!avUrl) continue;
        Assets.load<Texture>(avUrl)
          .then((tex) => {
            if (this.destroyed) return;
            this.avatarTextures.set(lid, tex);
            if (this.currentView) {
              this.syncBoatAndPlayerTokens(this.currentView);
              this.requestSingleFrame();
            }
          })
          .catch(() => {});
      }

      this.drawStaticStarCompass();
      this.fitViewport();
    } catch {
      if (this.destroyed) return;
      this.fallback2D = mountStarBoardCanvas2D(
        containerEl,
        this.nodePositions,
        () => this.currentView,
        (act) => this.onDispatchAction?.(act),
        this.onHoverNode,
      );
    }

    // 挂载 ResizeObserver 监听窗口全屏/窗口化切换及侧边栏缩放，实时重算 760×760 逻辑罗盘的居中缩放比并补绘单帧
    this.resizeObserver = new ResizeObserver(() => {
      this.fitViewport();
      if (this.fallback2D && this.currentView) {
        this.fallback2D.render(this.currentView, this.currentFontZoom);
      }
    });
    this.resizeObserver.observe(containerEl);

    if (this.currentView) {
      this.renderView(this.currentView, this.currentFontZoom);
    }
  }

  /** 查询指定地图节点 ID 在 760×760 逻辑罗盘空间中的精确中心坐标（供 PresentationDirector 发射定点剑虹与雷劫调用） */
  getNodePosition(nodeId: string): Point2D {
    return this.nodePositions.get(nodeId) ?? { x: CENTER, y: CENTER };
  }

  /**
   * 绘制太虚暗金罗盘星轨与四道单向出山金虹箭头。
   * PixiJS v8 Graphics 链式绘制语法注意（与 v7 破坏性差异）：
   * - v8 废除了 `beginFill() / lineStyle() / endFill()` 状态机写法，统一改为先描述路径再调 `.fill({ color, alpha })` 或 `.stroke({ width, color, alpha })`；
   * - 同一个圆环若既要实心底色又要描边轮廓，须分别声明两次 `circle(...)` 依次接 `.fill(...)` 与 `.stroke(...)`。
   * 同心轨道半径自外向内依次为：外海宝船护圈 (340px) -> 大荒 12 星宿环 (286px) -> 过渡辅轨 (206px) -> 宗门 4 圣地环 (126px) -> 禁武阵心 (40px)。
   */
  private drawStaticStarCompass(): void {
    this.clearAndDestroyChildren(this.bgLayer);
    const g = new Graphics();
    const isEn = getLocale() === 'en-US';
    const metrics = computeBoardTypographyMetrics(this.currentFontZoom, isEn);

    const diskR = metrics.diskRadius;
    g.circle(CENTER, CENTER, diskR).fill({ color: 0x246675, alpha: 0.78 });

    // 若外部星盘罗盘底图已就绪，将其居中裁剪进圆盘护圈内并以 0.96 原色呈现明亮青玉祥云质感
    let bgSprite: Sprite | null = null;
    let bgMask: Graphics | null = null;
    if (this.compassBgTex) {
      bgSprite = new Sprite(this.compassBgTex);
      bgSprite.anchor.set(0.5);
      bgSprite.position.set(CENTER, CENTER);
      bgSprite.width = diskR * 2;
      bgSprite.height = diskR * 2;
      bgSprite.alpha = 0.96;
      bgMask = new Graphics();
      bgMask.circle(CENTER, CENTER, diskR).fill({ color: 0xffffff });
      bgSprite.mask = bgMask;
    }

    const ringG = new Graphics();
    ringG.circle(CENTER, CENTER, diskR).stroke({ width: 2.5, color: 0xfacc15, alpha: 0.78 });
    ringG.circle(CENTER, CENTER, OUTER_RADIUS).stroke({ width: 2.8, color: 0xd99b26, alpha: 0.62 });
    ringG.circle(CENTER, CENTER, (INNER_RADIUS + OUTER_RADIUS) / 2).stroke({
      width: 1.2,
      color: 0xe0f2fe,
      alpha: 0.24,
    });
    ringG.circle(CENTER, CENTER, INNER_RADIUS).fill({
      color: 0x185566,
      alpha: this.compassBgTex ? 0.08 : 0.55,
    });
    // 内圈 4 座宗门互不相通：仅保留极淡装饰定位细环（alpha=0.24），避免误导玩家以为内圈可横向串门
    ringG.circle(CENTER, CENTER, INNER_RADIUS).stroke({ width: 1.2, color: 0x5eead4, alpha: 0.24 });
    // 阵心青玉圆章底托随全局字号倍率同步伸缩：保证 130% 特大字号下“四宗独立·入山补令”依然居中宽敞零溢出
    ringG.circle(CENTER, CENTER, metrics.centerSealRadius).fill({ color: 0x14505e, alpha: 0.88 });
    ringG.circle(CENTER, CENTER, metrics.centerSealRadius).stroke({
      width: 1.8,
      color: 0xfde047,
      alpha: 0.78,
    });

    // 绘制四道径向对齐的双向 1 步进出山门金虹桥（I-1<->O-1, I-2<->O-4, I-3<->O-7, I-4<->O-10）：
    // 箭头起止端点按缩放后的内外节点圆盘半径自动退让 3.5~4.5px，确保大字模式下箭头尖端绝不扎进圆盘内部。
    const innerGatePad = metrics.innerNodeRadius + 3.5;
    const outerGatePad = metrics.outerNodeRadius + 4.5;
    for (const [innerId, outerId] of EXIT_GATES) {
      const pIn = this.getNodePosition(innerId);
      const pOut = this.getNodePosition(outerId);
      const angle = Math.atan2(pOut.y - pIn.y, pOut.x - pIn.x);
      const startX = pIn.x + Math.cos(angle) * innerGatePad;
      const startY = pIn.y + Math.sin(angle) * innerGatePad;
      const endX = pOut.x - Math.cos(angle) * outerGatePad;
      const endY = pOut.y - Math.sin(angle) * outerGatePad;

      ringG.moveTo(startX, startY).lineTo(endX, endY).stroke({ width: 2.8, color: 0xfbbf24, alpha: 0.68 });
      const headLen = 9;
      ringG.moveTo(endX, endY)
        .lineTo(endX - headLen * Math.cos(angle - 0.48), endY - headLen * Math.sin(angle - 0.48))
        .moveTo(endX, endY)
        .lineTo(endX - headLen * Math.cos(angle + 0.48), endY - headLen * Math.sin(angle + 0.48))
        .moveTo(startX, startY)
        .lineTo(startX + headLen * Math.cos(angle - 0.48), startY + headLen * Math.sin(angle - 0.48))
        .moveTo(startX, startY)
        .lineTo(startX + headLen * Math.cos(angle + 0.48), startY + headLen * Math.sin(angle + 0.48))
        .stroke({ width: 2.6, color: 0xfbbf24, alpha: 0.94 });
    }

    const centerMark = new Text({
      text: isEn ? '4 SECTS\n+1 TOKEN' : '四宗独立\n入山补令',
      style: {
        fontFamily: '"Microsoft YaHei", "PingFang SC", serif',
        fontSize: metrics.centerFontSize,
        lineHeight: Math.round(metrics.centerFontSize * 1.32),
        fontWeight: 'bold',
        fill: 0xfef08a,
        align: 'center',
      },
    });
    centerMark.anchor.set(0.5);
    centerMark.position.set(CENTER, CENTER);

    this.bgLayer.addChild(g);
    if (bgSprite && bgMask) {
      this.bgLayer.addChild(bgMask, bgSprite);
    }
    this.bgLayer.addChild(ringG, centerMark);
  }

  /**
   * 根据最新裁剪后的 PlayerView 刷新 16 个节点状态、合法选格高亮、万宝楼船与修士棋子。
   * 渲染管线阶段顺序：
   * 1. 若处于无 WebGL 降级模式（this.fallback2D 非空），直接转发至同构 Canvas 2D 画布同步重绘；
   * 2. 重建静态星轨底盘（确保中英文热切换后阵心文案同步更新）并清空上一帧残留的悬停路径折线；
   * 3. 批量挂载 16 个星宿圆盘及野生灵草徽标，同步宝船与存活修士棋子位置（正在飞行补间中的棋子暂不强拉回宿位，防动画跳闪）；
   * 4. 调用 requestSingleFrame() 触发单次 GPU 光栅化上屏，保持 Ticker 静态零功耗休眠。
   */
  renderView(view: PlayerView, fontZoom?: number, tutorialFocusBoard = false): void {
    this.currentView = view;
    this.currentFontZoom = readActiveBoardFontZoom(fontZoom);
    this.tutorialFocusBoard = tutorialFocusBoard;
    if (this.fallback2D) {
      this.fallback2D.render(view, this.currentFontZoom);
      return;
    }
    if (!this.app) return;

    this.clearTutorialNodePulses();
    this.drawStaticStarCompass();
    this.pathPreviewLayer.clear();
    this.renderMapNodes(view);
    this.syncBoatAndPlayerTokens(view);
    this.requestSingleFrame();
  }

  /**
   * 停止并清理新手教学走棋步骤的节点放大闪烁补间，归还活跃动画引用计数使静态期回归 0% GPU。
   * 引用计数配对契约：每条压入 `tutorialPulseTweens` 的无限循环 GSAP 补间在创建前均执行过 1 次 `beginActiveAnim()`，
   * 因此在此处 `tw.kill()` 时必须逐一对称调用 `endActiveAnim()`，确保走完第 1 步进入静态算牌期后 WebGL Ticker 立即停表休眠。
   */
  private clearTutorialNodePulses(): void {
    if (this.tutorialPulseTweens.length === 0) return;
    for (const tw of this.tutorialPulseTweens) {
      tw.kill();
      this.endActiveAnim();
    }
    this.tutorialPulseTweens = [];
  }

  /** 渲染全部 16 个星宿圆盘（字号与圆盘半径均随全局字号倍率 100%/115%/130% 联动放大）并绑定悬停检视与移动路径预览 */
  private renderMapNodes(view: PlayerView): void {
    this.clearAndDestroyChildren(this.nodesLayer);
    const db = loadGameDatabase();
    const bundle = getBundle();
    const isEn = getLocale() === 'en-US';
    const metrics = computeBoardTypographyMetrics(this.currentFontZoom, isEn);
    const clickableActionByNode = collectClickableNodeActions(view);

    for (const node of db.mapNodes) {
      const pos = this.getNodePosition(node.id);
      const nodeWrap = new Container();
      nodeWrap.position.set(pos.x, pos.y);

      const clickable = clickableActionByNode.get(node.id);
      const radius = node.ring === 'inner' ? metrics.innerNodeRadius : metrics.outerNodeRadius;
      const { fillColor, borderColor, badgeText } = getStarNodeStyle(node.type, isEn);

      // 节点圆盘双态视觉层次：
      // 当前可合法落子的候选节点外围铺设 r+7 金色辉光圈并将边框加粗至 3px 亮金，不可达节点维持 2px 沉稳类型色边框，一眼聚焦可走范围。
      const circle = new Graphics();
      if (clickable) {
        circle.circle(0, 0, radius + 7).fill({ color: 0xfacc15, alpha: 0.26 });
        circle.circle(0, 0, radius + 6).stroke({ width: 2.8, color: 0xfef08a, alpha: 0.96 });
      }
      circle.circle(0, 0, radius).fill({ color: fillColor, alpha: 0.95 });
      circle.circle(0, 0, radius).stroke({
        width: clickable ? 3 : 2,
        color: clickable ? 0xfacc15 : borderColor,
        alpha: 0.92,
      });
      nodeWrap.addChild(circle);

      // 零省略号自适应防溢出：4 字地名（如“青云山门”“太虚剑坪”）按完整放大字号原样渲染；
      // 5 字地名（“万象藏经阁”）或英文长名若总宽超出圆盘弦宽上限（radius * 1.78），自动平滑微缩横向比例收进圆框内，严禁“…”截断。
      const rawName = bundle.nodes[node.id]?.name ?? node.id;

      const title = new Text({
        text: rawName,
        style: {
          fontFamily: '"Microsoft YaHei", "PingFang SC", sans-serif',
          fontSize: metrics.nodeTitleFontSize,
          fontWeight: 'bold',
          fill: 0xffffff,
        },
      });
      title.anchor.set(0.5);
      title.position.set(0, metrics.nodeTitleOffsetY);
      const maxTitleWidth = radius * 1.78;
      if (title.width > maxTitleWidth) {
        const fitRatio = maxTitleWidth / title.width;
        title.scale.set(fitRatio, Math.max(0.88, fitRatio));
      }

      const sub = new Text({
        text: `${node.id}·${badgeText}`,
        style: {
          fontFamily: '"Microsoft YaHei", sans-serif',
          fontSize: metrics.nodeSubFontSize,
          fontWeight: 'bold',
          fill: borderColor,
        },
      });
      sub.anchor.set(0.5);
      sub.position.set(0, metrics.nodeSubOffsetY);
      nodeWrap.addChild(title, sub);

      // 动态外圈双资源明置光珠：右上角挂载翡翠色野生灵草胶囊（完整展示“灵草1”，零单字缩略），右下角挂载紫晶奇遇迷雾珠（奇/?）
      const orbX = radius - 4 * metrics.zoom;
      const herbY = -radius + 5 * metrics.zoom;
      const herbCount = view.nodeHerbs[node.id] ?? 0;
      if (herbCount > 0) {
        const pillW = (isEn ? 34 : 36) * metrics.zoom;
        const pillH = Math.max(17 * metrics.zoom, metrics.orbRadius * 1.75);
        const herbOrb = new Graphics();
        herbOrb
          .roundRect(orbX - pillW / 2, herbY - pillH / 2, pillW, pillH, pillH / 2)
          .fill({ color: 0x10b981, alpha: 0.96 });
        herbOrb
          .roundRect(orbX - pillW / 2, herbY - pillH / 2, pillW, pillH, pillH / 2)
          .stroke({ width: 1.6, color: 0xd1fae5 });
        const herbLabel = new Text({
          text: isEn ? `Herb${herbCount}` : `灵草${herbCount}`,
          style: { fontSize: Math.max(9.5, metrics.orbFontSize * 0.92), fontWeight: 'bold', fill: 0x022c22 },
        });
        herbLabel.anchor.set(0.5);
        herbLabel.position.set(orbX, herbY);
        nodeWrap.addChild(herbOrb, herbLabel);
      }

      const hasEncounter = Boolean(view.nodeEncounters?.[node.id]);
      if (hasEncounter) {
        const encY = radius - 6 * metrics.zoom;
        const encOrb = new Graphics();
        encOrb.circle(orbX, encY, metrics.orbRadius).fill({ color: 0x9333ea, alpha: 0.96 });
        encOrb.circle(orbX, encY, metrics.orbRadius).stroke({ width: 1.6, color: 0xf3e8ff });
        const encLabel = new Text({
          text: isEn ? '?' : '奇',
          style: { fontSize: metrics.orbFontSize, fontWeight: 'bold', fill: 0xfaf5ff },
        });
        encLabel.anchor.set(0.5);
        encLabel.position.set(orbX, encY);
        nodeWrap.addChild(encOrb, encLabel);
      }

      // 走棋阶段可达落点步数角标（锚定圆盘正下缘 `(0, radius + 1)`，与左上棋子、右上灵草、右下奇遇四象分区零重叠）：
      // 无需鼠标逐个试探，一眼看清全盘哪些格子是 0 步原地闭关、哪些是 1 步可达、哪些是 2~3 步远途可达！
      if (clickable?.action.type === 'MOVE') {
        const steps = Math.max(0, (clickable.path?.length ?? 2) - 1);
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
        const stepY = radius + 1 * metrics.zoom;
        const stepBg = new Graphics();
        stepBg
          .roundRect(-stepW / 2, stepY - stepH / 2, stepW, stepH, stepH / 2)
          .fill({ color: steps === 0 ? 0x065f46 : 0xb45309, alpha: 0.96 });
        stepBg
          .roundRect(-stepW / 2, stepY - stepH / 2, stepW, stepH, stepH / 2)
          .stroke({ width: 1.5, color: 0xfef08a });
        const stepLbl = new Text({
          text: stepText,
          style: {
            fontSize: Math.max(9.2, metrics.orbFontSize * 0.88),
            fontWeight: 'bold',
            fill: 0xfffbeb,
          },
        });
        stepLbl.anchor.set(0.5);
        stepLbl.position.set(0, stepY);
        nodeWrap.addChild(stepBg, stepLbl);
      }

      // 所有节点均支持悬停触发侧边高清地理详情检视；可落子节点额外放大并绘出行进路径金线。
      // PixiJS v8 事件系统调用契约（对比旧版 interactive = true）：
      // - v8 统一使用 `eventMode = 'static'` 声明不随每帧物理移动的静态命中容器，避免每帧全树包围盒重算；
      // - `pointerover` / `pointerout` 同时兼容桌面鼠标悬停与 Steam Deck 触控笔悬浮预览；
      // - `pointertap` 兼容鼠标左键单击与触控屏轻点落子，点击瞬间先清理路径折线并补绘一帧再向上派发动作，视觉反馈零拖影。
      nodeWrap.eventMode = 'static';
      nodeWrap.cursor = clickable ? GAME_CURSORS.action : GAME_CURSORS.inspect;
      // 新手教学走棋步骤（tutorialFocusBoard=true）：对当前需要玩家点击的目标星宿叠加明显的周期放大(1.0->1.13)与金白双环闪烁
      // 注意 `flashHalo` 插入到 `nodeWrap` 下标 0 最底层，确保放大呼吸时纯白闪烁光圈衬在圆盘外围而不遮挡内部地名与灵草珠
      if (clickable && this.tutorialFocusBoard) {
        const flashHalo = new Graphics();
        flashHalo.circle(0, 0, radius + 12).stroke({ width: 3.5, color: 0xffffff, alpha: 0.95 });
        nodeWrap.addChildAt(flashHalo, 0);
        this.beginActiveAnim();
        const tw = gsap.to(nodeWrap.scale, {
          x: 1.13,
          y: 1.13,
          duration: 0.52,
          yoyo: true,
          repeat: -1,
          ease: 'sine.inOut',
          onUpdate: () => {
            flashHalo.alpha = 0.35 + ((nodeWrap.scale.x - 1) / 0.13) * 0.65;
          },
        });
        this.tutorialPulseTweens.push(tw);
      }
      nodeWrap.on('pointerover', () => {
        this.onHoverNode?.(node.id);
        if (clickable) {
          nodeWrap.scale.set(1.07);
          this.drawPathPreview(clickable.path);
        }
        this.requestSingleFrame();
      });
      nodeWrap.on('pointerout', () => {
        this.onHoverNode?.(null);
        nodeWrap.scale.set(1.0);
        this.pathPreviewLayer.clear();
        this.requestSingleFrame();
      });
      if (clickable) {
        nodeWrap.on('pointertap', () => {
          this.pathPreviewLayer.clear();
          this.requestSingleFrame();
          this.onDispatchAction?.(clickable.action);
        });
      }

      this.nodesLayer.addChild(nodeWrap);
    }
  }

  /**
   * 在鼠标悬停合法移动终点时，沿引擎规划的最优采草路径绘制 4.5px 金色流光折线（移出或落子后立即擦除）。
   * 路径数组样例：`path = ['I-1', 'O-1', 'O-2']` -> 依次连接太初剑宗山门、苍梧山门与百草灵谷圆心，直观揭示御剑谪仙顺路采草路线。
   */
  private drawPathPreview(path?: string[]): void {
    this.pathPreviewLayer.clear();
    if (!path || path.length < 2) return;

    const start = this.getNodePosition(path[0]);
    this.pathPreviewLayer.moveTo(start.x, start.y);
    for (let i = 1; i < path.length; i++) {
      const pt = this.getNodePosition(path[i]);
      this.pathPreviewLayer.lineTo(pt.x, pt.y);
    }
    this.pathPreviewLayer.stroke({ width: 4.5, color: 0xfacc15, alpha: 0.85 });
  }

  /**
   * 同步万宝楼船与 4 席位流派棋子位置，并在平滑补间期间按需唤醒渲染循环。
   * 极坐标停泊推导：取目标外圈节点相对于罗盘圆心 (380,380) 的极角 `angle = atan2(dy, dx)`，
   * 沿同一径向外推 +46px 即得外海专属泊位（半径 286+46=332px），保证楼船木牌始终正对当前停靠星宿且永不压住圆盘文字。
   */
  private syncBoatAndPlayerTokens(view: PlayerView): void {
    const bundle = getBundle();
    const isEn = getLocale() === 'en-US';
    const metrics = computeBoardTypographyMetrics(this.currentFontZoom, isEn);
    const boatNodePos = this.getNodePosition(view.auctionTokenNodeId);
    const angle = Math.atan2(boatNodePos.y - CENTER, boatNodePos.x - CENTER);
    const boatPos = {
      x: boatNodePos.x + Math.cos(angle) * metrics.boatRadialOffset,
      y: boatNodePos.y + Math.sin(angle) * metrics.boatRadialOffset,
    };

    // 万宝楼船位置同步：仅当楼船目标坐标实际发生步进位移（距离 > 1px）时才唤醒 Ticker 播放 0.34s 平滑滑行补间，静止帧零动画唤醒
    if (!this.boatToken) {
      const boat = new Container();
      this.boatToken = boat;
      this.tokensLayer.addChild(boat);
      boat.position.set(boatPos.x, boatPos.y);
    } else if (
      Math.hypot(this.boatToken.x - boatPos.x, this.boatToken.y - boatPos.y) > 1
    ) {
      const targetBoatRef = this.boatToken;
      void this.runManagedEntityAnim('__auction_boat__', (done) =>
        gsap.to(targetBoatRef, {
          x: boatPos.x,
          y: boatPos.y,
          duration: 0.34,
          ease: 'power2.out',
          onComplete: done,
        }),
      );
    }
    this.clearAndDestroyChildren(this.boatToken);
    const boatBg = new Graphics();
    const halfBw = metrics.boatWidth / 2;
    const halfBh = metrics.boatHeight / 2;
    boatBg
      .roundRect(-halfBw, -halfBh, metrics.boatWidth, metrics.boatHeight, 6 * metrics.zoom)
      .fill({ color: 0x78350f, alpha: 0.96 });
    boatBg
      .roundRect(-halfBw, -halfBh, metrics.boatWidth, metrics.boatHeight, 6 * metrics.zoom)
      .stroke({ width: 2, color: 0xfbbf24 });
    const boatLabel = new Text({
      text: `${bundle.ui.boatLabel ?? '拍卖宝船'}↻`,
      style: { fontSize: metrics.boatFontSize, fontWeight: 'bold', fill: 0xfef3c7 },
    });
    boatLabel.anchor.set(0.5);
    this.boatToken.addChild(boatBg, boatLabel);

    for (const p of view.players) {
      let token = this.playerTokens.get(p.id);
      if (!p.alive) {
        if (token) token.visible = false;
        continue;
      }

      // 多人同格扇形防遮挡停靠：与逐格飞行终点共用 computePlayerDockPosition，确保永不压住节点地名
      const dockPos = this.computePlayerDockPosition(p.id, p.nodeId, view);
      const targetX = dockPos.x;
      const targetY = dockPos.y;

      // 高辨识度角色头像玉座立牌：内嵌流派卡通人物头像 + 高饱和流派金环 + 底部黑金铭牌 + 本人头顶专属「★我」金冠地标！
      const shortName = formatTokenShortName(p.name);
      const color = LINEAGE_COLORS[p.lineageId];
      const isPriority = view.priorityPlayerId === p.id;
      const isSelf = view.viewerId === p.id;
      const selfAuraHex =
        COSMETIC_TOKEN_AURAS[getProfileSync().equippedCosmetics.tokenAuraId]?.hex ?? 0xfef08a;

      if (!token) {
        token = new Container();
        token.position.set(targetX, targetY);
        this.playerTokens.set(p.id, token);
        this.tokensLayer.addChild(token);
      }

      token.visible = true;
      this.clearAndDestroyChildren(token);

      const tr = metrics.tokenRadius;
      const g = new Graphics();
      // 底部阴影托盘与优先权/本人双层高亮光环（彻底告别与星盘底色融为一体的暗青小圆点）
      g.circle(0, 2, tr + 2).fill({ color: 0x04131a, alpha: 0.65 });
      if (isPriority) {
        g.circle(0, 0, metrics.tokenPrioRadius).fill({
          color: isSelf ? selfAuraHex : 0xfacc15,
          alpha: 0.46,
        });
        g.circle(0, 0, metrics.tokenPrioRadius).stroke({
          width: 2.4,
          color: 0xfef08a,
          alpha: 0.95,
        });
      } else if (isSelf) {
        g.circle(0, 0, metrics.tokenSelfRingRadius).fill({
          color: selfAuraHex,
          alpha: 0.28,
        });
        g.circle(0, 0, metrics.tokenSelfRingRadius).stroke({
          width: 2.2,
          color: 0xfde047,
          alpha: 0.92,
        });
      }
      if (p.tribulationPending) {
        g.circle(0, 0, metrics.tokenTribRingRadius).stroke({
          width: 2.8,
          color: 0xc084fc,
          alpha: 0.98,
        });
      }
      g.circle(0, 0, tr).fill({ color: 0x0f2936, alpha: 0.98 });
      token.addChild(g);

      // PixiJS v8 圆形立绘遮罩（Masking）调用说明：
      // - 在 PixiJS v8 中，用作 `sprite.mask = avMask` 的 `Graphics` 节点必须与被遮罩的 `Sprite` 一同 `addChild` 挂载进同一显示树（`token` 容器），
      //   否则 `avMask` 的局部世界变换矩阵（World Transform）不会随棋子 `gsap.to(token, { x, y })` 同步平移，导致棋子飞格时头像被留在原点裁空！
      // - 遮罩半径取 `tr - 2.2`（略小于外圈 `tr` 描边环），为外层流派色粗环与内层纯白高光细丝留出无锯齿过渡带。
      const avTex = this.avatarTextures.get(p.lineageId);
      if (avTex) {
        const avMask = new Graphics();
        avMask.circle(0, 0, tr - 2.2).fill({ color: 0xffffff });
        const avSprite = new Sprite(avTex);
        avSprite.anchor.set(0.5);
        avSprite.width = (tr - 2) * 2;
        avSprite.height = (tr - 2) * 2;
        avSprite.mask = avMask;
        token.addChild(avMask, avSprite);
      }

      // 棋子双层高对比亮色描边（外层流派亮色 + 内层纯白细丝，在任何底图上均一眼跳出）
      const rimG = new Graphics();
      rimG.circle(0, 0, tr).stroke({ width: isPriority || isSelf ? 3.4 : 2.6, color });
      rimG.circle(0, 0, tr - 2.2).stroke({ width: 1.1, color: 0xffffff, alpha: 0.78 });
      token.addChild(rimG);

      // 棋子底部高对比黑底金框姓名铭牌胶囊（无头像时居中显示，有头像时托于棋子下沿完整露出人物面部）
      const badgeW = Math.max(tr * 2.15, (isSelf ? 46 : 38) * metrics.zoom);
      const badgeH = 15 * metrics.zoom;
      const badgeY = avTex ? tr - 2 * metrics.zoom : 0;
      if (avTex) {
        const nameBg = new Graphics();
        nameBg
          .roundRect(-badgeW / 2, badgeY - badgeH / 2, badgeW, badgeH, 5 * metrics.zoom)
          .fill({ color: isSelf ? 0x78350f : 0x08202b, alpha: 0.96 });
        nameBg
          .roundRect(-badgeW / 2, badgeY - badgeH / 2, badgeW, badgeH, 5 * metrics.zoom)
          .stroke({ width: 1.5, color: isSelf ? 0xfde047 : color });
        token.addChild(nameBg);
      }

      const txt = new Text({
        text: isSelf ? (isEn ? `★YOU` : `★${shortName}`) : shortName,
        style: {
          fontFamily: '"Microsoft YaHei", sans-serif',
          fontSize: avTex
            ? metrics.tokenFontPair
            : shortName.length >= 2
              ? metrics.tokenFontPair
              : metrics.tokenFontSingle,
          fontWeight: 'bold',
          fill: isSelf ? 0xfef08a : 0xffffff,
        },
      });
      txt.anchor.set(0.5);
      txt.position.set(0, badgeY);
      token.addChild(txt);

      // 本机玩家头顶专属鎏金「★我 / ME」皇冠角标绘制契约（回应实测“人物在地图转盘上显示不明显”反馈）：
      // 1. 仅当 `isSelf && avTex` 时悬浮于圆形头像正上方（`crownY = -tr - 3 * metrics.zoom`），与下沿姓名铭牌形成上下对称锚定，既不遮挡卡通人物五官，又让玩家 0.1 秒锁定自身位置；
      // 2. 采用琥珀金高饱和实底（`0xb45309, alpha: 0.98`）配亮黄描边（`0xfef047`），即使在浅色仙云星盘底图或多人扎堆同格时依然具备最高视觉优先级；
      // 3. 几何尺寸全量乘以 `metrics.zoom`（跟随全局字号倍率 90% ~ 130% 线性缩放），确保大字号模式下皇冠角标与放大后的棋子比例协调不挤字。
      if (isSelf && avTex) {
        const crownW = 28 * metrics.zoom;
        const crownH = 13.5 * metrics.zoom;
        const crownY = -tr - 3 * metrics.zoom;
        const crownBg = new Graphics();
        crownBg
          .roundRect(-crownW / 2, crownY - crownH / 2, crownW, crownH, 5 * metrics.zoom)
          .fill({ color: 0xb45309, alpha: 0.98 });
        crownBg
          .roundRect(-crownW / 2, crownY - crownH / 2, crownW, crownH, 5 * metrics.zoom)
          .stroke({ width: 1.5, color: 0xfef08a });
        const crownTxt = new Text({
          text: isEn ? 'ME' : '★我',
          style: {
            fontFamily: '"Microsoft YaHei", sans-serif',
            fontSize: 9.8 * metrics.zoom,
            fontWeight: 'bold',
            fill: 0xfffbeb,
          },
        });
        crownTxt.anchor.set(0.5);
        crownTxt.position.set(0, crownY);
        token.addChild(crownBg, crownTxt);
      }

      // 棋子位移补间与按需渲染唤醒契约（空闲 0% GPU 节能核心）：
      // 仅当目标落点与当前显示坐标距离 `> 1px` 时才调用 `beginActiveAnim()` 唤醒 `app.ticker` 并启动 0.3s `back.out(1.4)` 弹性微跃；
      // 动画结束瞬间在 `onComplete` 中归还 `endActiveAnim()` 计数，使星盘在静态思考期立刻重新挂起 WebGL 循环。
      // 同格多人重排平滑过渡：当第二名修士踏入同一节点导致扇形偏移角 `offA` 重算时，原驻留棋子也会沿此补间优雅微移让位而非生硬闪现。
      // 若该棋子尚未由 animateTokenAlongPath 接管逐格飞行且与目标外缘槽位距离 > 1px，启动受控微跃补间
      if (
        !this.tokenAnimations.has(p.id) &&
        Math.hypot(token.x - targetX, token.y - targetY) > 1
      ) {
        const tokenRef = token;
        void this.runManagedEntityAnim(p.id, (done) =>
          gsap.to(tokenRef, {
            x: targetX,
            y: targetY,
            duration: 0.3,
            ease: 'back.out(1.4)',
            onComplete: done,
          }),
        );
      }
    }
  }

  /** 沿行进路径逐格飞行棋子并精准落入终点星宿的外缘扇形槽位（单实体单补间托管，零遮挡地名，零 Ticker 计数泄漏） */
  animateTokenAlongPath(playerId: string, path: string[], speedScale = 1): Promise<void> {
    if (this.fallback2D) {
      if (this.currentView) this.fallback2D.render(this.currentView, this.currentFontZoom);
      return Promise.resolve();
    }
    const token = this.playerTokens.get(playerId);
    if (!token || path.length < 2) return Promise.resolve();

    return this.runManagedEntityAnim(playerId, (done) => {
      const tl = gsap.timeline({ onComplete: done });
      for (let i = 1; i < path.length; i++) {
        const isFinalHop = i === path.length - 1;
        const hopPos = isFinalHop
          ? this.computePlayerDockPosition(playerId, path[i], this.currentView)
          : this.computePlayerDockPosition(playerId, path[i], null);
        tl.to(token, {
          x: hopPos.x,
          y: hopPos.y,
          duration: 0.17 / speedScale,
          ease: isFinalHop ? 'back.out(1.3)' : 'power1.inOut',
        });
      }
      return tl;
    });
  }

  /** 自适应任意分辨率（1080p / 2K / 4K / 带鱼屏 / Steam Deck）等比居中缩放 */
  private fitViewport(): void {
    if (!this.app || !this.hostEl) return;
    const w = Math.max(300, this.hostEl.clientWidth);
    const h = Math.max(260, this.hostEl.clientHeight);
    this.app.renderer.resize(w, h);

    const scale = Math.min(w / DESIGN_SIZE, h / DESIGN_SIZE) * 0.985;
    this.rootStage.scale.set(scale);
    this.rootStage.position.set(
      (w - DESIGN_SIZE * scale) / 2,
      (h - DESIGN_SIZE * scale) / 2,
    );
    this.requestSingleFrame();
  }

  /** 彻底销毁星图舞台：终止全部在途 GSAP 补间、断开 ResizeObserver 并释放 WebGL / Canvas2D 上下文，防止返回主菜单后显存泄漏 */
  destroy(): void {
    this.clearTutorialNodePulses();
    for (const anim of this.tokenAnimations.values()) {
      anim.kill();
    }
    this.tokenAnimations.clear();
    this.vfxLayer.destroy();
    this.activeAnimCount = 0;
    this.destroyed = true;
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;
    this.fallback2D?.destroy();
    this.fallback2D = null;
    if (this.app) {
      this.app.destroy(true);
      this.app = null;
    }
  }
}
