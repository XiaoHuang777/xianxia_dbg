// GSAP 视觉演出队列导演与富交互战报生成器（src/presentation/director.ts，L5 表现层）。
// 职责：
// 1. 将权威端推送的有序 GameEvent[] 转化为层次分明的音效、棋盘粒子、剑虹、雷劫震屏与可读修仙战报；
// 2. 战报结构化富文本片段（BattleLogSegment[]）：所有战报中提及的《卡牌名》《奇遇名》与星宿地名均携带实体 ID，
//    鼠标移至战报词条上即可在左下唤醒 2.2× 高清检视浮层看清完整效果；
// 3. 奇遇结算战报完整输出玩家所选分支的具体事件内容与双骰检定点数（彻底告别只打印“选A/选B”的黑盒日志）；
// 4. 联动生涯图鉴：本机玩家每次打出、购入或拍得卡牌时自动调用 recordCardDiscovered 点亮《万象藏经阁》。
//
// 为什么在《问鼎元婴》中必须采用“引擎有序事件流（GameEvent[]）”驱动视听导演与富文本战报：
// 1. 还原瞬时博弈因果链（State-Diff 无法做到的事）：
//    - 在一回合高潮中，单次点击购入外圈重宝可能在一瞬间连环触发：
//      `CARD_BOUGHT（买牌扣灵） -> SNATCH_DECLARED（邻格跳过下回合强抢） -> ESCAPE_TOKEN_USED（买家捏碎宗门遁令掷出 1D6=2 突围失败）`
//      `-> COMBAT_STARTED（双方暗藏纳戒亮剑、投出初始 2D6） -> COMBAT_REACTION_USED（祭出番天古印 +3 战力） -> COMBAT_CONCLUDED（截胡成交）`！
//    - 若前端仅对比首尾 `PlayerView`，玩家只会莫名其妙看到“灵力没了、遁令没了、牌在别人弃牌堆里”；
//      而通过本导演按序消费 `GameEvent[]`，每一环剑光、骰声与因果战报都能丝丝入扣地呈现在玩家眼前。
// 2. 富交互可悬停战报片段（BattleLogSegment[]）设计原理：
//    - 开发者与桌游玩家痛点：“战报里写对手买走了《偷天换日诀》或触发了奇遇《上古剑冢》，但我记不住这张卡/奇遇具体什么效果！”
//    - 本导演在拼装战报时，不再拼死成一段无结构纯字符串，而是构建 `BattleLogSegment[]` 令牌流：
//      凡涉及卡牌名（`cardId`）、奇遇名（`encounterId`）或星宿地名（`nodeId`）的片段均保留原始配表主键；
//    - 同时在 `makeLog` 内部由 `segments.map(s => s.text).join('')` 自动派生出纯文本 `text` 字段，既让 `<ChronicleLog />` 能为每个实体名挂上 `2.2×` 高清悬停放大镜，
//      又保持对单元测试文本断言与屏幕阅读器的 100% 向后兼容！
// 3. 典型事件 -> 富交互战报输出转换样例：
//    - 样例 A（奇遇完整事件日志）：
//      输入：`{ type: 'ENCOUNTER_RESOLVED', playerId: 'ai_1', encounterId: 'enc_01', choice: 'B', rolledDice: [3, 5], succeeded: true }`
//      输出片段：`['【韩立】触发奇遇 ', { text: '《仙人洞府遗刻》', encounterId: 'enc_01' }, ' 择B【掷2D6>=7顿悟免费升1小阶】 → 掷骰 3+5=8 (检定成功)']`；
//    - 样例 B（对手暗藏纳戒保密日志）：
//      输入（已经过 `projectEventsForViewer` 脱敏）：`{ type: 'CARD_PLAYED', playerId: 'ai_2', cardId: 'hidden_treasure', equippedAsTreasure: true }`
//      输出片段：`['【厉飞雨】将一件战斗秘宝收入 ', { text: '《暗藏纳戒》', cardId: 'hidden_treasure' }]`（悬停《暗藏纳戒》弹出保密规则说明，零底牌泄露！）；
//    - 样例 C（Lv3 双分支转职全桌公告）：
//      输入：`{ type: 'LINEAGE_UPGRADED', playerId: 'ai_3', level: 3, branch: 'B' }`（魔修席位）
//      输出：在棋盘该修士棋子头顶升起金色描边飘字 `晋升 诡道阴魔!`，并在战报置顶广播鎏金全能力摘要，彻底解决“对手转职了其他玩家没注意被 3 格远程偷袭”的痛点！
//    - 样例 D（宗门遁令 1D6 突围日志）：
//      输入：`{ type: 'ESCAPE_TOKEN_USED', playerId: 'p1', attackerId: 'ai_2', roll: 4, guaranteed: false, succeeded: true }`
//      输出：`🪙【本尊】捏碎宗门遁令应对【厉飞雨】（掷出 1D6=4 (≥3 突围成功)）→ 化虹远遁化解干戈！`
// 4. 演出倍速与无画布无头环境安全契约：
//    - 所有棋盘飞行与粒子特效时长均透传 `this.speedScale`（1x 标准国风节奏 / 2x 疾速刷局节奏；开启“极速跳过 AI 回合”时由 `GameTable` 在非本人回合临时切至 2x）；
//    - 入参 `board: PixiStarBoard | null` 采用可选链安全调用（`board?.vfxLayer...`），在纯逻辑集成测试或星盘异步初始化尚未落定前调用 `playEvents` 绝不抛空指针异常。
// 5. 音频防轰炸节流原则：
//    - `CARDS_DRAWN` 拂牌声仅在 `ev.playerId === view.viewerId` 本人抽牌时触发，避免 3 名 AI 回合初连抽 15 张牌产生密集噪音；
//    - `RESOURCE_CHANGED` 舞台飘字仅对战略稀缺资源 `herbsDelta > 0`（采得野生灵草）触发，常规每张吐纳诀的 +1 灵力由底部晶石球脉冲承接，保持星盘中心视野清爽。
// 6. 全量 21 种引擎事件（GameEvent）视听与战报路由对照总表：
//    - `TURN_STARTED`          : 若因上轮夺宝背负惩罚跳过（`skipped=true`），输出灰色跳过战报提醒全桌其跳回标记已核销；
//    - `OUTER_MAP_REFRESHED`   : 第 2 大轮起广播紫霄提示“天道轮转：外圈重新刷新 4 处奇遇迷雾与 3 株野生灵草”；
//    - `CARDS_DRAWN`           : 本机玩家抽牌时播放清脆拂牌音效 `card_draw`；
//    - `PLAYER_MOVED`          : 区分宗门 0 步原地静修、常规跨格逐站飞行动画（`animateTokenAlongPath`）与《缩地成寸》瞬移，地名片段挂 `nodeId` 悬停热区；
//    - `MONSTER_SLAIN`（v0.3.6 升级）：不仅播报讨伐哪只妖兽，还从事件载荷 `stonesGained / herbsGained`（含剑修 Lv2 额外 +1 灵石被动实得值）与配表 `monster`
//      同步拼出灵石/灵草落袋数及功法升级材料 `【+X经验 · 玄铁/妖丹/灵蕴】`，并在星盘棋子头顶飘出完整战利摘要；
//    - 杀人夺宝三大完整结局战报闭环（v0.3.6 根治“夺宝在战报里看不到结果”痛点）：
//      ① 抢夺者决斗胜出（`COMBAT_CONCLUDED` 且 `combatKind='snatch', snatchSucceeded=true`）：
//        输出鎏金高光战报 `🔥【夺宝成功】战力 A : B！【抢夺者】击败【原买家】，横刀截胡夺走《卡名》收入囊中！`，卡名挂 `cardId` 支持六色稀有度悬停检视；
//      ② 原买家决斗反杀（`COMBAT_CONCLUDED` 且 `combatKind='snatch', snatchSucceeded=false`）：
//        输出鎏金高光战报 `🛡️【护宝反杀】战力 B : A！【原买家】击退【抢夺者】，稳稳保住新牌《卡名》！（抢夺者夺宝落空，下回合仍须跳过并承受败退）`；
//      ③ 原买家开战前捏碎【宗门遁令】免战成功（`ESCAPE_TOKEN_USED` 且 `kind='snatch', succeeded=true`）：
//        输出紫霄高光战报 `🪙【遁令护宝】【原买家】捏碎宗门遁令化虹免战，成功保住新牌《卡名》！（抢夺者扑空，下回合仍须休息跳过）`！
//    - `RESOURCE_CHANGED`      : 采得灵草时播放玉石入袋音并在星盘节点上方弹出翡翠色 `+N 灵草` 描边飘字；
//    - `CARD_PLAYED`           : 点亮本机藏经阁图鉴；区分施展普通法术、公开祭出资源法宝与对手暗藏秘宝入戒（`hidden_treasure`）；
//    - `CARD_BOUGHT`           : 点亮本机图鉴，播放落袋音并生成带 `cardId` 悬停热区的购卡战报；
//    - `CARDS_BANISHED`        : 在玩家棋子处喷发玄墨暗金消融粒子（`playBanishInkDissolve`），逐张列出被永久放逐出局的卡牌悬停词条；
//    - `MONSTER_SLAIN`         : 点亮妖兽图鉴，播放冰青剑虹斩击（`playSwordSlash`）+ 赤红 `斩杀 X!` 飘字与杀伐战报；
//    - `LINEAGE_UPGRADED`      : 播放破境编钟与金莲阵环（`playBreakthroughAura`），飘起金色转职称号并在战报完整广播新分支威名与被动描述；
//    - `REALM_CHANGED`         : 常规破境放金莲飘新阶名；结丹后期引动元婴雷劫时劈落首道预警紫雷并广播全桌护道期围猎警报；
//    - `ENCOUNTER_RESOLVED`    : 完整打印奇遇名（可悬停看 A/B 双分支）、玩家所选分支的具体事件原文与 2D6 双骰点数成败结果；
//    - `SNATCH_DECLARED`       : 拔剑铮鸣并以赤红战报点名抢夺者、原买家与涉案重宝悬停卡名；
//    - `ESCAPE_TOKEN_USED`     : 掷骰音效配合紫霄/赤红战报公示 1D6 突围点数（或虚空挪移令必成）及化虹免战/迎战结果；
//    - `COMBAT_STARTED`        : 投骰脆响 + 从攻方星宿跨越罗盘直刺守方星宿的飞剑剑虹与受击微震屏；
//    - `COMBAT_REACTION_USED`  : 记录战中祭出法宝、剑狂重投、天师焚符或巨灵爆宝带来的 `+N` 战力爆发增量；
//    - `COMBAT_CONCLUDED`      : 公示攻守最终总战力对比比分（如 `19 vs 16`）及夺宝截胡尾缀；
//    - `PLAYER_DEFEAT_ESCAPED` : 记录败者通过破财消灾、护身至宝或重伤跌境退往的目标星宿（挂 `nodeId` 热区）；
//    - `AUCTION_CLOCK_MOVED` / `AUCTION_CONCLUDED` / `TRIBULATION_ROLLED` / `GAME_WON`：完整覆盖坊市开拍落槌与九天雷劫飞升终章！
// 7. 战报唯一标识（logSeq）与 React 列表稳定性：
//    - `this.logSeq` 为进程生命周期内单调递增的整数序号（`log_1, log_2, ...`），用作 React `key`；
//    - 相比使用数组下标作 `key`，当战报列表采用 `reverse()` 倒序置顶渲染且每回合压入新条目时，固定唯一 `id` 能让 React 精确只插入顶部新 DOM 节点，
//      避免下方 27 条既有战报重新挂载闪烁或打断玩家正在悬停阅读的《卡名》高清放大镜！
// 8. 坐标兜底保护说明（nodePos）：
//    - 若某名玩家在极端并发帧中尚未匹配到星宿节点，自动回退至 760×760 逻辑罗盘几何圆心 `{ x: 380, y: 380 }`，保证粒子发射器坐标恒为合法有限浮点数。
// 9. v0.3.7 全事件双语富文本战报、300 条长卷留存与天劫动态门槛契约：
//    - 中英双语对称模板：导演层根据 `getLocale() === 'en-US'` 为走棋、出牌、买牌、斩妖、突破、坊市起拍/成交/流拍、奇遇结算、杀人夺宝三结局、
//      宗门遁令突围、五维对决结果与终极问鼎天劫全部提供地道英文与简体中文双套 `BattleLogSegment[]` 令牌流，切换英文界面后战报不再混出中文句子；
//    - 终极天劫日志动态对齐目标分：在消费 `TRIBULATION_ROLLED` 事件时调用引擎同源 `computeTribulationTargetScore(view)`（常规 9 点、九天劫数五阶 10 点），
//      确保战报打印的成功门槛与权威胜负判定 100% 一致；
//    - 图鉴点亮写盘节流协同：本机玩家（`ev.playerId === view.viewerId`）打出、购入、斩杀或拍得卡牌时触发 `recordCardDiscovered`，
//      底层仅在首次解锁新卡（`0 -> 1`）或达成 30 卡里程碑成就时才落盘与写 Steam Cloud，高频打基础牌期间零磁盘 I/O 抖动；
//    - 300 条长卷回溯与自动置顶：配合 `GameTable` 与 `ChronicleLog` 扩容至 300 条历史容量，最新战报恒插于数组下标 0 并自动复位滚动条至最顶部。
// 10. 关键事件翻译输入 -> 输出对照样例（中英双语）：
//    - 输入 `MONSTER_SLAIN(mon_shanzhu, stonesGained=2)`：
//      • `zh-CN` -> `⚔️【韩立】讨伐《铁甲山猪》→ 获 2 枚灵石 + 功法材料【+1经验 · 玄铁】`
//      • `en-US` -> `⚔️ [Han Li] defeated [Ironclad Boar] → +2 Stones + Trophy [+1 EXP · Dark Iron]`
//    - 输入 `TRIBULATION_ROLLED(dice=[4,5], bonus=2, total=11, succeeded=true)`（五阶劫数门槛 10 点）：
//      • `zh-CN` -> `🌩️【本尊】迎战问鼎天劫：两颗骰子 4+5 + 加成 2 = 11 点（门槛 10 点）→ 踏破天威飞升获胜！`
//      • `en-US` -> `🌩️ [Daoist] Final Tribulation: Dice 4+5 + Bonus 2 = 11 (Target 10) → Grand Ascension!`
// 11. 富文本悬停锚点透传保障：
//    - 即使在 `en-US` 英文战报分支下，所有卡牌名、奇遇名与星宿地名依然使用 `cardSeg(id)` / `encSeg(id)` / `nodeSeg(id)` 封装，
//      保证英文玩家将鼠标移到战报中的 `[Stealing Heaven Art]` 上时，左下角同样零延迟弹出 2.2× 高清英文大卡检视浮层。
// 12. 战报色彩分级（`tone`）视觉语义规范：
//    - `'gold'`  ：关键修为突破、Lv3 双分支转职、万宝坊市成交、杀人夺宝胜负揭晓与终极问鼎飞升（最高视觉权重）；
//    - `'red'`   ：外圈讨伐妖兽、宣告杀人夺宝、主动发起决斗挑战与战败重伤跌境（对抗警报权重）；
//    - `'purple'`：大轮动态刷草刷奇遇、大荒奇遇检定结果与捏碎宗门遁令化虹突围（机缘秘术权重）；
//    - `'jade'`  ：采集野生灵草、购入仙市新牌与常规法宝穿戴（发育成长权重）；
//    - `'info'`  ：常规星盘走位、宗门闭关与夺宝轮空跳过（基础脉络权重）。
// 13. 上游防透视脱敏协同契约（`projectEventsForViewer`）：
//    - 本导演消费的 `events` 数组在离开 `RoomController` 前已针对当前观察者完成脱敏裁剪：
//      他人暗抽手牌的 `CARDS_DRAWN` 不含具体牌面 ID，他人穿戴纯战斗法宝的 `CARD_PLAYED` 已被替换为 `'hidden_treasure'`，他人阵符修暗翻奇遇二选一的 `ENCOUNTER_PICKED` 隐藏具体奇遇 ID；
//    - 因此导演层可放心将收到的事件全量渲染为富文本战报，绝无经由战报侧信道泄露对手暗牌的风险。
// 14. 导演实例无状态幂等性：
//    - 除单调递增的日志主键计数器 `logSeq` 与倍速系数 `speedScale` 外，`PresentationDirector` 不缓存任何上一局的盘面引用，切换单机/联机或重开新局零状态串扰。
// 15. 棋盘特效按需唤醒与 0% GPU 待机协同（board.vfxLayer）：
//    - 仅在剑虹斩击、破境金莲、洗髓水墨消融或天劫紫雷实际播放的 `250ms ~ 700ms` 窗口内唤醒 PixiJS `Ticker`；
//    - 特效Tween收尾回调自动归还固定容量粒子对象池并再次挂起 `Ticker`，确保玩家长考看战报期间显卡零空转。
// 16. 飞升与唯我独尊双终局庆典路由（`GAME_WON`）：
//    - `reason === 'nascent_soul_ascension'`：触发全屏九霄金雷加冕与飞升仙榜金字公告；
//    - `reason === 'last_survivor'`：触发霸主震屏与大荒唯一幸存者夺魁战报；
//    - 终局音乐本身不在此处切曲，而由 `GameTable` 监听 `view.phase === 'GAME_OVER'` 统一奏响 `jingle_victory` 或 `jingle_defeat` 单次收尾乐章。
// 17. 单帧复合事件顺序保真：
//    - 同一玩家单次行动产出的事件数组（如斩妖得石 -> 抽牌 -> 触发洗髓）严格按引擎发生先后顺序转换，交由 `ChronicleLog` 倒序置顶展示最新一环结果。

import { getBundle, getLocale } from '../data/i18n';
import { loadGameDatabase } from '../data/loader';
import { recordCardDiscovered } from '../data/profile-store';
import { computeTribulationTargetScore } from '../engine';
import type { GameEvent } from '../shared/events';
import type { PlayerView } from '../shared/types';
import { audioBus } from './audio/audio-bus';
import type { PixiStarBoard } from './board/pixi-board';

/** 战报内的可悬停富文本片段：若携带 cardId / encounterId / nodeId，ChronicleLog 将渲染为带下划线的悬浮检视热区 */
export interface BattleLogSegment {
  text: string;
  cardId?: string;
  encounterId?: string;
  nodeId?: string;
}

/**
 * 右侧修仙战报栏单条记录结构：
 * - tone='normal'   : 常规行进、买牌、奇遇结算（水墨灰白）；
 * - tone='highlight': 洗髓放逐、宗门遁令突围、元婴引劫与雷劫判定（紫霄高亮）；
 * - tone='combat'   : 斩杀大荒妖兽、跳过下回合夺宝、决斗胜负与陨落出局（丹砂赤红）；
 * - tone='gold'     : 祭出法宝、功法转职公告、破境晋阶、坊市开拍与证道获胜（鎏金高亮）。
 */
export interface BattleLogEntry {
  id: string;
  round: number;
  text: string;
  tone: 'normal' | 'highlight' | 'combat' | 'gold';
  segments?: BattleLogSegment[];
}

export class PresentationDirector {
  // 全局演出速度倍率：1 为标准国风沉浸节奏，2 为老玩家高速刷局节奏（所有 GSAP 时长除以 speedScale）
  private speedScale: 1 | 2 = 1;
  private logSeq = 1;

  /** 切换全局动画演出倍速（1x / 2x），立即对后续所有棋子步进与粒子特效生效 */
  setSpeedScale(speed: 1 | 2): void {
    this.speedScale = speed;
  }

  getSpeedScale(): 1 | 2 {
    return this.speedScale;
  }

  /**
   * 顺序消费一批新到达的 GameEvent[]，触发棋盘特效与音效，并提取带悬停实体引用的双语战报条目。
   */
  playEvents(
    events: GameEvent[],
    view: PlayerView,
    board: PixiStarBoard | null,
  ): BattleLogEntry[] {
    const bundle = getBundle();
    const isEn = getLocale() === 'en-US';
    const logs: BattleLogEntry[] = [];
    // 辅助闭包：将玩家 ID 映射为界面显示道号，并反查其当前所在星宿节点的 760×760 逻辑坐标（缺省回退圆心 380,380）
    const nameOf = (pid: string) => view.players.find((p) => p.id === pid)?.name ?? pid;
    const nodePos = (pid: string) => {
      const p = view.players.find((x) => x.id === pid);
      return board && p ? board.getNodePosition(p.nodeId) : { x: 380, y: 380 };
    };

    for (const ev of events) {
      switch (ev.type) {
        case 'TURN_STARTED':
          if (ev.skipped) {
            logs.push(
              this.makeLog(ev.round, 'normal', [
                {
                  text: isEn
                    ? `[${nameOf(ev.playerId)}] rests this turn after Snatching`
                    : `【${nameOf(ev.playerId)}】因上轮夺宝跳过本回合`,
                },
              ]),
            );
          }
          break;

        case 'OUTER_MAP_REFRESHED':
          if (ev.round > 1) {
            logs.push(
              this.makeLog(ev.round, 'highlight', [
                {
                  text: isEn
                    ? `Heaven's Cycle: Outer Ring refreshed ${ev.encounterNodeIds.length} Encounters & ${ev.herbNodeIds.length} wild Herbs`
                    : `天道轮转：外圈重新刷新 ${ev.encounterNodeIds.length} 处奇遇迷雾与 ${ev.herbNodeIds.length} 株野生灵草`,
                },
              ]),
            );
          }
          break;

        case 'CARDS_DRAWN':
          if (ev.playerId === view.viewerId && ev.count > 0) {
            audioBus.play('card_draw');
          }
          break;

        case 'PLAYER_MOVED': {
          const toName = bundle.nodes[ev.toNodeId]?.name ?? ev.toNodeId;
          const stayed = ev.fromNodeId === ev.toNodeId;
          logs.push(
            this.makeLog(view.round, 'normal', [
              {
                text: isEn
                  ? stayed
                    ? `[${nameOf(ev.playerId)}] meditated at `
                    : `[${nameOf(ev.playerId)}] ${ev.isTeleport ? 'teleported to ' : 'moved to '}`
                  : stayed
                    ? `【${nameOf(ev.playerId)}】于 `
                    : `【${nameOf(ev.playerId)}】${ev.isTeleport ? '缩地瞬移至 ' : '行进至 '}`,
              },
              { text: toName, nodeId: ev.toNodeId },
              ...(!isEn && stayed ? [{ text: ' 原地静修调息' }] : []),
            ]),
          );
          if (board && ev.path.length >= 2 && !stayed) {
            void board.animateTokenAlongPath(ev.playerId, ev.path, this.speedScale);
          }
          break;
        }

        case 'RESOURCE_CHANGED':
          if (ev.herbsDelta && ev.herbsDelta > 0) {
            audioBus.play('coin_gain');
            board?.vfxLayer.spawnFloatingLabel(
              nodePos(ev.playerId),
              isEn ? `+${ev.herbsDelta} Herb` : `+${ev.herbsDelta} 灵草`,
              0x34d399,
            );
          }
          break;

        case 'CARD_PLAYED': {
          audioBus.play(ev.equippedAsTreasure ? 'treasure_equip' : 'card_play');
          if (ev.playerId === view.viewerId) {
            recordCardDiscovered(ev.cardId);
          }
          const cName = bundle.cards[ev.cardId]?.name ?? ev.cardId;
          if (ev.equippedAsTreasure) {
            if (ev.cardId === 'hidden_treasure') {
              logs.push(
                this.makeLog(view.round, 'highlight', [
                  {
                    text: isEn
                      ? `[${nameOf(ev.playerId)}] hid a combat Relic in `
                      : `【${nameOf(ev.playerId)}】将一件战斗秘宝收入 `,
                  },
                  {
                    text: isEn ? '[Concealed Ring]' : '《暗藏纳戒》',
                    cardId: 'hidden_treasure',
                  },
                ]),
              );
            } else {
              logs.push(
                this.makeLog(view.round, 'gold', [
                  {
                    text: isEn
                      ? `[${nameOf(ev.playerId)}] equipped Relic `
                      : `【${nameOf(ev.playerId)}】祭出常驻法宝 `,
                  },
                  { text: isEn ? `[${cName}]` : `《${cName}》`, cardId: ev.cardId },
                ]),
              );
            }
          } else {
            logs.push(
              this.makeLog(view.round, 'normal', [
                {
                  text: isEn
                    ? `[${nameOf(ev.playerId)}] played `
                    : `【${nameOf(ev.playerId)}】施展 `,
                },
                { text: isEn ? `[${cName}]` : `《${cName}》`, cardId: ev.cardId },
              ]),
            );
          }
          break;
        }

        case 'CARD_BOUGHT': {
          audioBus.play('coin_gain');
          if (ev.playerId === view.viewerId) {
            recordCardDiscovered(ev.cardId);
          }
          const cName = bundle.cards[ev.cardId]?.name ?? ev.cardId;
          logs.push(
            this.makeLog(view.round, 'normal', [
              {
                text: isEn
                  ? `[${nameOf(ev.playerId)}] spent ${ev.costPaid} Qi to buy `
                  : `【${nameOf(ev.playerId)}】耗 ${ev.costPaid} 灵力购入 `,
              },
              { text: isEn ? `[${cName}]` : `《${cName}》`, cardId: ev.cardId },
            ]),
          );
          break;
        }

        case 'CARDS_BANISHED':
          board?.vfxLayer.playBanishInkDissolve(nodePos(ev.playerId), this.speedScale);
          if (ev.cardIds.length > 0) {
            const segs: BattleLogSegment[] = [
              {
                text: isEn
                  ? `[${nameOf(ev.playerId)}] banished: `
                  : `【${nameOf(ev.playerId)}】洗髓放逐：`,
              },
            ];
            ev.cardIds.forEach((cid, idx) => {
              if (idx > 0) segs.push({ text: isEn ? ', ' : '、' });
              const cLabel = bundle.cards[cid]?.name ?? cid;
              segs.push({ text: isEn ? `[${cLabel}]` : `《${cLabel}》`, cardId: cid });
            });
            logs.push(this.makeLog(view.round, 'highlight', segs));
          }
          break;

        case 'MONSTER_SLAIN': {
          audioBus.play('sword_slash');
          if (ev.playerId === view.viewerId) {
            recordCardDiscovered(ev.monsterCardId);
          }
          const db = loadGameDatabase();
          const mCfg = db.cardById[ev.monsterCardId]?.monster;
          const mName = bundle.cards[ev.monsterCardId]?.name ?? ev.monsterCardId;
          const stonesGain = ev.stonesGained ?? mCfg?.rewardStones ?? 0;
          const herbsGain = ev.herbsGained ?? mCfg?.rewardHerbs ?? 0;
          const matNames = mCfg
            ? mCfg.trophyMaterials.map((k) => bundle.materials[k] ?? k).join(isEn ? '/' : '·')
            : '';
          const pPos = nodePos(ev.playerId);
          board?.vfxLayer.playSwordSlash({ x: pPos.x - 45, y: pPos.y - 45 }, pPos, this.speedScale);
          board?.vfxLayer.spawnFloatingLabel(
            pPos,
            mCfg
              ? isEn
                ? `Slain +${stonesGain} Stones · +${mCfg.trophyExp} Exp [${matNames}]`
                : `斩妖 +${stonesGain}灵石 · +${mCfg.trophyExp}经验[${matNames}]`
              : isEn
                ? `Slain ${mName}!`
                : `斩杀 ${mName}!`,
            0xf87171,
          );
          const rewardParts: string[] = [];
          if (stonesGain > 0) rewardParts.push(isEn ? `+${stonesGain} Stones` : `+${stonesGain}灵石`);
          if (herbsGain > 0) rewardParts.push(isEn ? `+${herbsGain} Herbs` : `+${herbsGain}灵草`);
          const trophySuffix = mCfg
            ? isEn
              ? ` & Heart Art Trophy [+${mCfg.trophyExp} Exp · ${matNames}]`
              : ` 与流派心法材料【+${mCfg.trophyExp}心法经验 · ${matNames}】`
            : '';
          logs.push(
            this.makeLog(view.round, 'combat', [
              {
                text: isEn
                  ? `⚔️ [${nameOf(ev.playerId)}] defeated Monster `
                  : `⚔️【${nameOf(ev.playerId)}】讨伐妖兽 `,
              },
              { text: isEn ? `[${mName}]` : `《${mName}》`, cardId: ev.monsterCardId },
              {
                text: isEn
                  ? `${rewardParts.length > 0 ? ` for ${rewardParts.join(', ')}` : ''}${trophySuffix}!`
                  : `${rewardParts.length > 0 ? `，获 ${rewardParts.join('、')}` : ''}${trophySuffix}！`,
              },
            ]),
          );
          break;
        }

        case 'LINEAGE_UPGRADED': {
          audioBus.play('realm_up');
          const pos = nodePos(ev.playerId);
          board?.vfxLayer.playBreakthroughAura(pos, this.speedScale);
          const p = view.players.find((x) => x.id === ev.playerId);
          const linText = p ? bundle.lineages[p.lineageId] : undefined;
          const title =
            ev.level === 2
              ? `${linText?.name ?? ''} Lv2`
              : ev.branch === 'B'
                ? linText?.lv3BName
                : linText?.lv3AName;
          const branchDesc =
            ev.level === 3
              ? ev.branch === 'B'
                ? linText?.lv3BDesc
                : linText?.lv3ADesc
              : linText?.lv2Desc;
          board?.vfxLayer.spawnFloatingLabel(
            pos,
            isEn ? `Promoted: ${title}!` : `晋升 ${title}!`,
            0xfacc15,
          );
          logs.push(
            this.makeLog(view.round, 'gold', [
              {
                text: isEn
                  ? `★ Class Upgrade: [${nameOf(ev.playerId)}] advanced to [${title}]${branchDesc ? ` (${branchDesc})` : ''}!`
                  : `★ 功法转职：【${nameOf(ev.playerId)}】晋升【${title}】${branchDesc ? `（${branchDesc}）` : ''}！`,
              },
            ]),
          );
          break;
        }

        case 'REALM_CHANGED': {
          audioBus.play(ev.tribulationStarted ? 'thunder_strike' : 'realm_up');
          const pos = nodePos(ev.playerId);
          if (ev.tribulationStarted) {
            board?.vfxLayer.playTribulationLightning(pos, false, this.speedScale);
            board?.vfxLayer.spawnFloatingLabel(
              pos,
              isEn ? 'Tribulation Triggered!' : '引动问鼎天劫！',
              0xc084fc,
            );
            logs.push(
              this.makeLog(view.round, 'highlight', [
                {
                  text: isEn
                    ? `[${nameOf(ev.playerId)}] triggered Final Peak Tribulation! Hold ground until next turn to roll & ascend!`
                    : `【${nameOf(ev.playerId)}】引动终极问鼎天劫！进入一轮护道期（花钱逃跑或遁令移位会打断渡劫）！`,
                },
              ]),
            );
          } else {
            const rName = bundle.realms[String(ev.toRealm)]?.name ?? String(ev.toRealm);
            board?.vfxLayer.playBreakthroughAura(pos, this.speedScale);
            board?.vfxLayer.spawnFloatingLabel(pos, rName, 0xfbbf24);
            logs.push(
              this.makeLog(view.round, 'gold', [
                {
                  text: isEn
                    ? `[${nameOf(ev.playerId)}] broke through to [${rName}]`
                    : `【${nameOf(ev.playerId)}】破境晋入【${rName}】`,
                },
              ]),
            );
          }
          break;
        }

        case 'ENCOUNTER_RESOLVED': {
          if (ev.rolledDice) audioBus.play('dice_roll');
          const eObj = bundle.encounters[ev.encounterId];
          const eName = eObj?.name ?? ev.encounterId;
          const chosenDetail = ev.choice === 'A' ? eObj?.optA : eObj?.optB;
          const rollStr = ev.rolledDice
            ? isEn
              ? ` → Rolled ${ev.rolledDice[0]}+${ev.rolledDice[1]}=${ev.rolledDice[0] + ev.rolledDice[1]} (${ev.succeeded ? 'Success' : 'Failed'})`
              : ` → 掷骰 ${ev.rolledDice[0]}+${ev.rolledDice[1]}=${ev.rolledDice[0] + ev.rolledDice[1]} (${ev.succeeded ? '检定成功' : '检定受挫'})`
            : '';
          logs.push(
            this.makeLog(view.round, 'normal', [
              {
                text: isEn
                  ? `[${nameOf(ev.playerId)}] Encounter `
                  : `【${nameOf(ev.playerId)}】触发奇遇 `,
              },
              { text: isEn ? `[${eName}]` : `《${eName}》`, encounterId: ev.encounterId },
              {
                text: isEn
                  ? ` chose ${ev.choice}${chosenDetail ? ` (${chosenDetail})` : ''}${rollStr}`
                  : ` 择${ev.choice}${chosenDetail ? `【${chosenDetail}】` : ''}${rollStr}`,
              },
            ]),
          );
          break;
        }

        case 'SNATCH_DECLARED': {
          audioBus.play('sword_slash');
          const cName = bundle.cards[ev.cardId]?.name ?? ev.cardId;
          logs.push(
            this.makeLog(view.round, 'combat', [
              {
                text: isEn
                  ? `[${nameOf(ev.snatcherId)}] rested next turn to Snatch [${nameOf(ev.buyerId)}]'s `
                  : `【${nameOf(ev.snatcherId)}】跳过下回合，强抢【${nameOf(ev.buyerId)}】刚购入的 `,
              },
              { text: isEn ? `[${cName}]` : `《${cName}》`, cardId: ev.cardId },
              { text: isEn ? '!' : '！' },
            ]),
          );
          break;
        }

        case 'ESCAPE_TOKEN_USED': {
          audioBus.play('dice_roll');
          const rollInfo = ev.guaranteed
            ? isEn
              ? 'Void Token 100%'
              : '持虚空挪移令必成'
            : isEn
              ? `rolled ${ev.roll} (${ev.succeeded ? '3+ escaped' : 'under 3 failed'})`
              : `掷出 ${ev.roll} 点（${ev.succeeded ? '满3点免战成功' : '不足3点免战失败'}）`;
          if (ev.kind === 'snatch' && ev.succeeded && ev.snatchCardId) {
            const cName = bundle.cards[ev.snatchCardId]?.name ?? ev.snatchCardId;
            board?.vfxLayer.spawnFloatingLabel(
              nodePos(ev.playerId),
              isEn ? `Saved [${cName}]!` : `遁令保住《${cName}》!`,
              0x5eead4,
            );
            logs.push(
              this.makeLog(view.round, 'highlight', [
                {
                  text: isEn
                    ? `🪙 [Token Saved] [${nameOf(ev.playerId)}] used Escape Token (${rollInfo}) to save `
                    : `🪙【遁令护宝】【${nameOf(ev.playerId)}】捏碎宗门遁令（${rollInfo}）化虹免战，成功保住新牌 `,
                },
                { text: isEn ? `[${cName}]` : `《${cName}》`, cardId: ev.snatchCardId },
                {
                  text: isEn
                    ? `! ([${nameOf(ev.attackerId)}] still rests next turn)`
                    : `！（【${nameOf(ev.attackerId)}】抢夺扑空，下回合仍须休息跳过）`,
                },
              ]),
            );
          } else {
            logs.push(
              this.makeLog(view.round, ev.succeeded ? 'highlight' : 'combat', [
                {
                  text: isEn
                    ? `🪙 [${nameOf(ev.playerId)}] used Escape Token vs [${nameOf(ev.attackerId)}] (${rollInfo}) → ${
                        ev.succeeded ? 'Escaped safely!' : 'Intercepted, fight begins!'
                      }`
                    : `🪙【${nameOf(ev.playerId)}】捏碎宗门遁令应对【${nameOf(ev.attackerId)}】（${rollInfo}）→ ${
                        ev.succeeded ? '化虹远遁化解干戈！' : '遁光被截，拔剑迎战！'
                      }`,
                },
              ]),
            );
          }
          break;
        }

        case 'COMBAT_STARTED':
          audioBus.play('dice_roll');
          board?.vfxLayer.playSwordSlash(
            nodePos(ev.attackerId),
            nodePos(ev.defenderId),
            this.speedScale,
          );
          break;

        case 'COMBAT_REACTION_USED': {
          audioBus.play('sword_slash');
          const segs: BattleLogSegment[] = [
            {
              text: isEn
                ? `[${nameOf(ev.playerId)}] combat burst `
                : `【${nameOf(ev.playerId)}】战中爆发`,
            },
          ];
          if (ev.cardId) {
            const cName = bundle.cards[ev.cardId]?.name ?? ev.cardId;
            segs.push({ text: isEn ? `[${cName}]` : `《${cName}》`, cardId: ev.cardId });
          }
          segs.push({
            text: isEn ? ` (+${ev.powerDelta} Power)` : ` (+${ev.powerDelta} 战力)`,
          });
          logs.push(this.makeLog(view.round, 'combat', segs));
          break;
        }

        case 'COMBAT_CONCLUDED': {
          const isSnatchBattle =
            ev.combatKind === 'snatch' || ev.snatchSucceeded || Boolean(ev.snatchCardId);
          if (isSnatchBattle && ev.snatchSucceeded) {
            audioBus.play('realm_up');
            const cName = ev.snatchCardId
              ? bundle.cards[ev.snatchCardId]?.name ?? ev.snatchCardId
              : isEn
                ? 'Treasure'
                : '重宝';
            board?.vfxLayer.spawnFloatingLabel(
              nodePos(ev.winnerId),
              isEn ? `Snatched [${cName}]!` : `夺宝截胡《${cName}》!`,
              0xfbbf24,
            );
            const segs: BattleLogSegment[] = [
              {
                text: isEn
                  ? `🔥 [Snatch Won] ${ev.attackerPower} : ${ev.defenderPower}! [${nameOf(ev.winnerId)}] defeated [${nameOf(ev.loserId)}] and seized `
                  : `🔥【夺宝成功】战力 ${ev.attackerPower} : ${ev.defenderPower}！【${nameOf(ev.winnerId)}】击败【${nameOf(ev.loserId)}】，横刀截胡夺走 `,
              },
            ];
            if (ev.snatchCardId) {
              segs.push({ text: isEn ? `[${cName}]` : `《${cName}》`, cardId: ev.snatchCardId });
            } else {
              segs.push({ text: isEn ? `[${cName}]` : `《${cName}》` });
            }
            segs.push({
              text: isEn
                ? ` into Discard! ([${nameOf(ev.loserId)}] takes no extra defeat penalty)`
                : ` 收入囊中！（【${nameOf(ev.loserId)}】免受额外战败惩罚）`,
            });
            logs.push(this.makeLog(view.round, 'gold', segs));
          } else if (isSnatchBattle && !ev.snatchSucceeded) {
            audioBus.play('realm_up');
            const cName = ev.snatchCardId
              ? bundle.cards[ev.snatchCardId]?.name ?? ev.snatchCardId
              : isEn
                ? 'Treasure'
                : '重宝';
            board?.vfxLayer.spawnFloatingLabel(
              nodePos(ev.winnerId),
              isEn ? `Defended [${cName}]!` : `护宝成功《${cName}》!`,
              0x34d399,
            );
            const segs: BattleLogSegment[] = [
              {
                text: isEn
                  ? `🛡️ [Treasure Defended] ${ev.defenderPower} : ${ev.attackerPower}! [${nameOf(ev.winnerId)}] repelled [${nameOf(ev.loserId)}] and kept `
                  : `🛡️【护宝反杀】战力 ${ev.defenderPower} : ${ev.attackerPower}！【${nameOf(ev.winnerId)}】击退【${nameOf(ev.loserId)}】，稳稳保住新牌 `,
              },
            ];
            if (ev.snatchCardId) {
              segs.push({ text: isEn ? `[${cName}]` : `《${cName}》`, cardId: ev.snatchCardId });
            } else {
              segs.push({ text: isEn ? `[${cName}]` : `《${cName}》` });
            }
            segs.push({
              text: isEn
                ? `! ([${nameOf(ev.loserId)}] rests next turn & retreats)`
                : `！（【${nameOf(ev.loserId)}】夺宝落空，下回合仍须跳过并承受败退）`,
            });
            logs.push(this.makeLog(view.round, 'gold', segs));
          } else {
            board?.vfxLayer.spawnFloatingLabel(
              nodePos(ev.winnerId),
              isEn ? 'Duel Won!' : '决斗胜出!',
              0xfbbf24,
            );
            logs.push(
              this.makeLog(view.round, 'combat', [
                {
                  text: isEn
                    ? `⚔️ [Duel Result] [${nameOf(ev.winnerId)}] defeated [${nameOf(ev.loserId)}] (Power ${ev.attackerPower} : ${ev.defenderPower})!`
                    : `⚔️【决斗落幕】【${nameOf(ev.winnerId)}】击败【${nameOf(ev.loserId)}】（战力 ${ev.attackerPower} : ${ev.defenderPower}）！`,
                },
              ]),
            );
          }
          break;
        }

        case 'PLAYER_DEFEAT_ESCAPED': {
          const destName = bundle.nodes[ev.toNodeId]?.name ?? ev.toNodeId;
          const label = isEn
            ? ev.outcome === 'pay_escape'
              ? 'paid Stones to escape to '
              : ev.outcome === 'prevent_treasure'
                ? 'used Relic protection to retreat to '
                : 'suffered injury and retreated to '
            : ev.outcome === 'pay_escape'
              ? '破财消灾遁往 '
              : ev.outcome === 'prevent_treasure'
                ? '激发护身至宝退避 '
                : '重伤跌境退回 ';
          logs.push(
            this.makeLog(view.round, 'normal', [
              { text: isEn ? `[${nameOf(ev.playerId)}] ${label}` : `【${nameOf(ev.playerId)}】${label}` },
              { text: destName, nodeId: ev.toNodeId },
            ]),
          );
          break;
        }

        case 'PLAYER_ELIMINATED':
          audioBus.play('thunder_strike');
          logs.push(
            this.makeLog(view.round, 'combat', [
              {
                text: isEn
                  ? `[${nameOf(ev.playerId)}]'s Dao Base shattered — Eliminated!`
                  : `【${nameOf(ev.playerId)}】道基崩碎，陨落出局！`,
              },
            ]),
          );
          break;

        case 'AUCTION_CLOCK_MOVED':
          if (ev.triggeredMarket) {
            audioBus.play('auction_bell');
            const mName = bundle.nodes[ev.toNodeId]?.name ?? ev.toNodeId;
            logs.push(
              this.makeLog(view.round, 'gold', [
                { text: isEn ? 'Auction Boat reached ' : '万宝楼船抵达 ' },
                { text: isEn ? `[${mName}]` : `【${mName}】`, nodeId: ev.toNodeId },
                {
                  text: isEn
                    ? ': oldest Outer card rotated, Market Auction opens!'
                    : '：外圈淘汰最旧牌原位补新，坊市开拍！',
                },
              ]),
            );
          }
          break;

        case 'AUCTION_CONCLUDED':
          if (ev.winnerId && ev.cardId) {
            audioBus.play('treasure_equip');
            if (ev.winnerId === view.viewerId) {
              recordCardDiscovered(ev.cardId);
            }
            const cName = bundle.cards[ev.cardId]?.name ?? ev.cardId;
            logs.push(
              this.makeLog(view.round, 'gold', [
                {
                  text: isEn
                    ? `[${nameOf(ev.winnerId)}] paid ${ev.paidStones} Stones to win `
                    : `【${nameOf(ev.winnerId)}】实付 ${ev.paidStones} 灵石拍得至宝 `,
                },
                { text: isEn ? `[${cName}]` : `《${cName}》`, cardId: ev.cardId },
                { text: isEn ? ' (placed on Deck Top)!' : '（置牌库顶）！' },
              ]),
            );
          } else {
            logs.push(
              this.makeLog(view.round, 'normal', [
                {
                  text: isEn
                    ? 'Auction passed with no bids; oldest auction relic rotated'
                    : '坊市本轮无人出价流拍，最旧拍品已汰换补新',
                },
              ]),
            );
          }
          break;

        case 'TRIBULATION_ROLLED': {
          audioBus.play('thunder_strike');
          const targetScore = computeTribulationTargetScore(view);
          board?.vfxLayer.playTribulationLightning(
            nodePos(ev.playerId),
            ev.succeeded,
            this.speedScale,
          );
          logs.push(
            this.makeLog(view.round, 'highlight', [
              {
                text: isEn
                  ? `[${nameOf(ev.playerId)}] Tribulation rolled ${ev.dice[0]}+${ev.dice[1]}, Total ${ev.totalScore} (${
                      ev.succeeded
                        ? `Met ${targetScore}+ — Ascended!`
                        : `Under ${targetScore} — Failed, Dao Base -1`
                    })`
                  : `【${nameOf(ev.playerId)}】问鼎渡劫两颗骰子掷出 ${ev.dice[0]}+${ev.dice[1]}，总分 ${ev.totalScore} 点（${
                      ev.succeeded
                        ? `满 ${targetScore} 点踏破问鼎飞升！`
                        : `未满 ${targetScore} 点渡劫受挫，道基 -1`
                    }）`,
              },
            ]),
          );
          break;
        }

        case 'GAME_WON':
          audioBus.play('realm_up');
          logs.push(
            this.makeLog(view.round, 'gold', [
              {
                text: isEn
                  ? `[${nameOf(ev.winnerId)}] ${
                      ev.reason === 'nascent_soul_ascension'
                        ? 'conquered Final Peak Tribulation and won by Grand Ascension!'
                        : 'outlasted all rivals and won as Supreme Overlord!'
                    }`
                  : `【${nameOf(ev.winnerId)}】${
                      ev.reason === 'nascent_soul_ascension'
                        ? '渡过终极问鼎天劫，大道飞升获胜！'
                        : '镇压全场强敌，唯我独尊获胜！'
                    }`,
              },
            ]),
          );
          break;

        default:
          break;
      }
    }

    return logs;
  }

  /** 构造同时包含纯文本摘要（供测试与无障碍读取）与富交互片段数组的结构化战报对象 */
  private makeLog(
    round: number,
    tone: BattleLogEntry['tone'],
    segments: BattleLogSegment[],
  ): BattleLogEntry {
    return {
      id: `log_${this.logSeq++}`,
      round,
      text: segments.map((s) => s.text).join(''),
      tone,
      segments,
    };
  }
}

// 导出无状态全局演出导演单例
export const presentationDirector = new PresentationDirector();
