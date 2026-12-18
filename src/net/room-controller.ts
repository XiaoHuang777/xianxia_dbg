// 权威房间对局控制器（src/net/room-controller.ts，L4 联机与房间层）。
// 核心职责：
// 1. 唯一持有完整 FullGameState，严格核验客机发来的 Action 归属与白名单合法性；
// 2. 每次状态跃迁后按席位调用 projectPlayerView + projectEventsForViewer 定向下发防透视数据包（含暗藏纳戒掩码）；
// 3. 驱动单机 AI 对手、联机掉线满 30 秒 AI 托管，以及联机【防烧绳回合计时器（75s 常规回合 / 15s 跨玩家中断）】超时保守自动让过；
// 4. 托管每名玩家 3 秒冷却限流的仙侠快捷传音气泡（handleQuickChat），并随每帧附带最新 MigrationCheckpoint 供房主迁移零丢失恢复。
//
// 权威房间三大安全与高可用机制深度导读（供后续联机协议演进或新增观战席查阅）：
// 1. 零信任动作校验双门禁（handlePlayerAction）：
//    - 门禁一（优先权核验）：同时校验底层信道发包人 `senderPlayerId === getPriorityPlayerId(state)` 与报文负载 `action.playerId === senderPlayerId`，
//      彻底杜绝恶意客机在他人回合抢发包，或在自己回合伪造其他玩家 ID 替别人乱交保命法宝；
//    - 门禁二（白名单全等比对）：权威端绝不直接采信客机传来的数值参数，而是先调用 `getLegalActions(state, priorityId)` 实时枚举合法候选集，
//      仅当序列化 JSON 与某条合法候选逐字节全等时才提交状态机，从根源消灭改内存免灵力买牌或跨格瞬移外挂。
// 2. 联机防烧绳计时器窗口合并算法（refreshRopeDeadline & checkTurnTimeout）：
//    - 为什么用 `currentRopeWindowKey` 区分主回合与中断：
//      在 `TURN_MOVE -> TURN_ACTION` 常规回合中，玩家可能连续打出 5 张手牌、买 2 张牌再冲关；若每打一张牌都重置 75 秒倒计时，恶意玩家即可每 74 秒打一张牌无限拖延整局！
//      因此主阶段采用 `MAIN_${round}_${prio}` 作为窗口键，整回合所有常规操作共享同一个 `75_000ms` 预算；
//      而一旦进入场外夺宝（`INTERRUPT_SNATCH`）、遁令突围（`COMBAT_TOKEN_ESCAPE`）、决斗反应（`COMBAT_REACTION`）或坊市竞价（`AUCTION_BID`），
//      窗口键切换为 `INT_${stateVersion}_${phase}_${prio}`，每次中断询问独立赋予响应者 `15_000ms` 快速决断时间；
//    - 超时保守退让策略优先级（checkTurnTimeout）：
//      优先寻找零亏损退让项：`不碎宗门遁令 -> 放弃杀人夺宝 -> 坊市 Pass 不加价 -> 决斗结印停手 -> 结束当前回合 -> 首条安全走位/选项`，绝不替玩家乱烧仙丹或盲目开抢。
// 3. 掉线 30 秒宽限期与房主顺位迁移（Host Migration）协同：
//    - 客机网络闪断时先调 `markPlayerDisconnected` 记录断线毫秒时间戳，30 秒内重连调 `markPlayerReconnected` 即可零损接回原手牌；
//    - 满 30 秒未归则由 `checkDisconnectTimeouts` 将其标为 `aiTakeover = true` 交由 AI 评估器代打推进；
//    - 若掉线者恰为房主本人，第一顺位存活客机通过上一帧缓存的 `MigrationCheckpoint` 调用 `RoomController.fromMigration` 原地重建本控制器，牌局零中断续航。
// 4. 仙侠快捷传音防刷屏限流与无副作用广播契约（handleQuickChat）：
//    - 使用 `lastQuickChatAtMs: Map<playerId, timestamp>` 记录每位入座席位最近一次成功发言的毫秒时钟；
//    - 当同一玩家在 `< 3_000ms` 冷却期内连续狂点传音按钮时，直接返回 `false` 丢弃，既不递增 `stateVersion` 也不产生网络风暴；
//    - 通过限流后复用 `broadcastAll([], { playerId, emoteId, sentAt })` 下发空事件同步帧，前端 `GameTable` 据此在对应席位头像下挂起 4.2s 传音气泡。
// 5. 单机与联机同构复用优势：
//    - 单机 `LocalTransport` 同样在内存挂载本 `RoomController`（设 `enableRopeTimer: false` 给单机玩家无限思考自由，并注入 `onStatePersisted` 每步自动双轨存档）；
//    - 联机 `DevWsTransport` 与 `SteamSdrTransport` 挂载本 `RoomController`（设 `enableRopeTimer: true` 开启 75s/15s 防烧绳，每秒由宿主看门狗驱动超时检测）；
//    - 两套环境共享 100% 相同的动作白名单校验、AI 托管调度与防透视视野裁剪逻辑，确保单机测通的规则在多人联机下零行为分叉！
// 6. 状态版本号（stateVersion）单调性契约：
//    - 新建房间从 `1` 起步，每次 `commitActionAndBroadcast` 严格 `+1`；
//    - 顺位客机执行 `fromMigration(checkpoint)` 接管房主时，从 `checkpoint.stateVersion + 1` 起步广播首帧接管快照，
//      确保所有其余客机能明确区分“原房主掉线前的旧帧”与“新房主登基后的权威新帧”；
// 7. 终局安全冻结（GAME_OVER Guard）：
//    - 一旦 `this.state.phase === 'GAME_OVER'` 成立，`handlePlayerAction`、`stepAiOnce`、`checkTurnTimeout` 与 `scheduleAiStepIfNeeded` 均在首行立即短路返回；
//    - 同时 `refreshRopeDeadline` 将 `turnDeadlineMs` 置为 `undefined`，使前端顶栏的联机烧绳倒计时胶囊在决出魁首瞬间自动熄灭，安心欣赏终局仙榜。

import { chooseAiActionForState } from '../ai';
import {
  applyAction,
  createGame,
  getLegalActions,
  getPriorityPlayerId,
  projectEventsForViewer,
  projectPlayerView,
  type CreateGameOptions,
} from '../engine';
import type { GameAction } from '../shared/actions';
import type { GameEvent } from '../shared/events';
import type {
  MigrationCheckpoint,
  RoomSeatInfo,
  StateSyncEnvelope,
} from '../shared/transport';
import type { FullGameState } from '../shared/types';
import {
  electNextHostPlayerId,
  encodeCheckpointState,
  restoreFromMigrationCheckpoint,
} from './host-migration';

/**
 * 为在线多人对局混入操作系统级密码学真随机熵（CSPRNG），阻断通过历史种子推演未来骰点与洗牌序列的外挂。
 * 单机存档与确定性回归单测默认关闭此项以维持 100% 种子可重放性；联机大厅与 Steam SDR 默认开启。
 */
function mixCryptographicEntropy(prevSeed: number): number {
  let fresh = 0;
  if (
    typeof globalThis.crypto !== 'undefined' &&
    typeof globalThis.crypto.getRandomValues === 'function'
  ) {
    const buf = new Uint32Array(1);
    globalThis.crypto.getRandomValues(buf);
    fresh = buf[0] >>> 0;
  } else {
    fresh = ((Math.random() * 0x100000000) >>> 0) ^ (Date.now() >>> 0);
  }
  const mixed = ((prevSeed ^ fresh) + 0x9e3779b9) >>> 0;
  return mixed === 0 ? 0x6d2b79f5 : mixed;
}

/** 从候选合法动作集中挑选零风险保守兜底项（供防烧绳超时与 AI 异常容错共用，严防误烧东皇残钟） */
function pickConservativeFallbackAction(legal: readonly GameAction[]): GameAction {
  return (
    legal.find((a) => a.type === 'USE_ESCAPE_TOKEN' && !a.useToken) ??
    legal.find((a) => a.type === 'DECLARE_SNATCH' && !a.snatch) ??
    legal.find((a) => a.type === 'AUCTION_PLACE_BID' && a.bid === null) ??
    legal.find((a) => a.type === 'COMBAT_REACT' && a.reactionType === 'pass') ??
    legal.find((a) => a.type === 'CHOOSE_DEFEAT_OUTCOME' && a.outcome === 'pay_escape') ??
    legal.find((a) => a.type === 'CHOOSE_DEFEAT_OUTCOME' && a.outcome === 'heavy_injury') ??
    legal.find((a) => a.type === 'END_TURN' && !a.keepCardInstanceId) ??
    legal.find((a) => a.type === 'END_TURN') ??
    legal[0]
  );
}

export interface RoomControllerOptions {
  hostPlayerId: string;
  /** 真人客机断线后自动切换 AI 托管的超时阈值（单位：毫秒，默认 30_000ms = 30 秒） */
  disconnectTakeoverMs?: number;
  /** 自动连续驱动 AI 席位出牌的间隔延迟（单位：毫秒；UI 对局建议 420ms，单测可设 null 手动步进） */
  autoStepAiDelayMs?: number | null;
  /** 是否启用联机防烧绳回合限时保护（单机默认 false 零限时压力，联机默认 true） */
  enableRopeTimer?: boolean;
  /** 是否在每次联机动作结算前向 PRNG 注入密码学随机新熵（联机默认 true 防算骰，单机/单测默认 false 保重放） */
  enableOnlineRngReseed?: boolean;
  /** 联机常规移动与行动主阶段总限时（单位：毫秒，默认 75_000ms = 75 秒） */
  turnTimeoutMs?: number;
  /** 联机跨玩家中断或二次点选窗口限时（单位：毫秒，默认 15_000ms = 15 秒） */
  interruptTimeoutMs?: number;
  /** 单向定向发送回调：将裁剪后的专属防透视包投递至对应 recipientId */
  onDeliverSync: (recipientPlayerId: string, envelope: StateSyncEnvelope) => void;
  /** 单机存档持久化钩子 */
  onStatePersisted?: (fullState: FullGameState, stateVersion: number) => void;
}

export class RoomController {
  private state: FullGameState;
  private stateVersion: number;
  private hostPlayerId: string;
  private seats: RoomSeatInfo[];
  private disconnectedAtMs: Map<string, number> = new Map();
  private lastQuickChatAtMs: Map<string, number> = new Map();
  private readonly takeoverTimeoutMs: number;
  private readonly autoStepAiDelayMs: number | null;
  private readonly enableRopeTimer: boolean;
  private readonly enableOnlineRngReseed: boolean;
  private readonly turnTimeoutMs: number;
  private readonly interruptTimeoutMs: number;
  private readonly onDeliverSync: RoomControllerOptions['onDeliverSync'];
  private readonly onStatePersisted?: RoomControllerOptions['onStatePersisted'];

  // 联机防烧绳计时锚点：记录当前优先权窗口标识（如 "p1_MAIN_1" 或 "p2_INTERRUPT_8"）与截止毫秒时间戳
  private currentRopeWindowKey: string | null = null;
  private turnDeadlineMs: number | undefined = undefined;
  private aiTimer: ReturnType<typeof setTimeout> | null = null;
  private disposed = false;

  private constructor(
    initialState: FullGameState,
    initialSeats: RoomSeatInfo[],
    initialVersion: number,
    options: RoomControllerOptions,
  ) {
    this.state = initialState;
    this.seats = initialSeats;
    this.stateVersion = initialVersion;
    this.hostPlayerId = options.hostPlayerId;
    this.takeoverTimeoutMs = options.disconnectTakeoverMs ?? 30_000;
    this.autoStepAiDelayMs =
      options.autoStepAiDelayMs === undefined ? 380 : options.autoStepAiDelayMs;
    this.enableRopeTimer = options.enableRopeTimer ?? false;
    this.enableOnlineRngReseed = options.enableOnlineRngReseed ?? false;
    this.turnTimeoutMs = options.turnTimeoutMs ?? 75_000;
    this.interruptTimeoutMs = options.interruptTimeoutMs ?? 15_000;
    this.onDeliverSync = options.onDeliverSync;
    this.onStatePersisted = options.onStatePersisted;
  }

  /** 创建全新权威房间对局并立即向全体真人席位广播初始帧 */
  static createNew(gameOptions: CreateGameOptions, roomOptions: RoomControllerOptions): RoomController {
    const fullState = createGame(gameOptions);
    const seats: RoomSeatInfo[] = fullState.players.map((p) => ({
      seatIndex: p.seatIndex,
      playerId: p.id,
      name: p.name,
      lineageId: p.lineageId,
      isBot: p.isBot,
      botProfile: p.botProfile,
      connected: true,
      aiTakeover: false,
    }));
    const room = new RoomController(fullState, seats, 1, roomOptions);
    room.refreshRopeDeadline();
    room.broadcastAll([]);
    room.scheduleAiStepIfNeeded();
    return room;
  }

  /** 从单机本地/Steam Cloud 存档快照恢复权威房间 */
  static fromSavedState(
    savedState: FullGameState,
    stateVersion: number,
    roomOptions: RoomControllerOptions,
  ): RoomController {
    const seats: RoomSeatInfo[] = savedState.players.map((p) => ({
      seatIndex: p.seatIndex,
      playerId: p.id,
      name: p.name,
      lineageId: p.lineageId,
      isBot: p.isBot,
      botProfile: p.botProfile,
      connected: true,
      aiTakeover: false,
    }));
    const room = new RoomController(savedState, seats, stateVersion, roomOptions);
    room.refreshRopeDeadline();
    room.broadcastAll([]);
    room.scheduleAiStepIfNeeded();
    return room;
  }

  /** 房主掉线后，由第一顺位客机基于最新检查点无缝晋升重建权威房间 */
  static fromMigration(
    checkpoint: MigrationCheckpoint,
    previousHostId: string,
    roomOptions: Omit<RoomControllerOptions, 'hostPlayerId'>,
  ): RoomController {
    const { restoredState, updatedSeats, newHostId } = restoreFromMigrationCheckpoint(
      checkpoint,
      previousHostId,
    );
    const room = new RoomController(restoredState, updatedSeats, checkpoint.stateVersion + 1, {
      ...roomOptions,
      hostPlayerId: newHostId,
    });
    // 补记在房主掉线前便已处于离线等待期（connected=false && !aiTakeover）的其他客机断线起始时刻，
    // 确保新房主接管后其 30 秒超时转 AI 托管计时器能够可靠闭合，绝不无限挂起。
    const migratedAt = Date.now();
    for (const seat of updatedSeats) {
      if (!seat.isBot && !seat.connected && !seat.aiTakeover) {
        room.disconnectedAtMs.set(seat.playerId, migratedAt);
      }
    }
    room.refreshRopeDeadline();
    room.broadcastAll([]);
    room.scheduleAiStepIfNeeded();
    return room;
  }

  getHostPlayerId(): string {
    return this.hostPlayerId;
  }

  getStateVersion(): number {
    return this.stateVersion;
  }

  getSeats(): RoomSeatInfo[] {
    return this.seats.map((s) => ({ ...s }));
  }

  getTurnDeadlineMs(): number | undefined {
    return this.turnDeadlineMs;
  }

  /** 仅供权威端存档或集成测试只读核验内部状态 */
  getAuthoritativeState(): FullGameState {
    return this.state;
  }

  /** 接收并执行来自真人玩家的合法动作 */
  handlePlayerAction(senderPlayerId: string, action: GameAction): void {
    if (this.disposed || this.state.phase === 'GAME_OVER') return;

    const priorityId = getPriorityPlayerId(this.state);
    if (priorityId !== senderPlayerId || action.playerId !== senderPlayerId) {
      throw new Error(`房间拒绝动作：当前优先权属于 ${priorityId}，拒绝 ${senderPlayerId} 越权提交`);
    }

    const legalActions = getLegalActions(this.state, priorityId);
    const actionJson = JSON.stringify(action);
    const isLegal = legalActions.some((candidate) => JSON.stringify(candidate) === actionJson);
    if (!isLegal) {
      throw new Error(`房间拒绝动作：玩家 ${senderPlayerId} 提交了不在合法集合内的篡改参数`);
    }

    this.commitActionAndBroadcast(action);
  }

  /**
   * 广播局内仙侠快捷传音气泡（每名玩家内置 3_000ms 防刷屏限流保护）。
   * 返回是否成功通过限流并广播。
   */
  handleQuickChat(senderPlayerId: string, emoteId: string, nowMs = Date.now()): boolean {
    if (this.disposed) return false;
    const seat = this.seats.find((s) => s.playerId === senderPlayerId);
    if (!seat) return false;
    const prev = this.lastQuickChatAtMs.get(senderPlayerId) ?? 0;
    if (nowMs - prev < 3_000) return false;

    this.lastQuickChatAtMs.set(senderPlayerId, nowMs);
    this.broadcastAll([], { playerId: senderPlayerId, emoteId, sentAt: nowMs });
    return true;
  }

  /**
   * 联机防烧绳超时检测：当真人席位超出当前窗口截止时间（75s 主回合 / 15s 中断）仍未响应时，
   * 自动执行最保守的安全退让动作（不夺宝 / 不碎遁令 / 不加价 / 结印停手 / 结束回合），杜绝恶意挂机卡死整桌。
   */
  checkTurnTimeout(nowMs = Date.now()): boolean {
    if (
      this.disposed ||
      !this.enableRopeTimer ||
      !this.turnDeadlineMs ||
      nowMs < this.turnDeadlineMs ||
      this.state.phase === 'GAME_OVER'
    ) {
      return false;
    }

    const priorityId = getPriorityPlayerId(this.state);
    if (!priorityId) return false;
    const legal = getLegalActions(this.state, priorityId);
    if (legal.length === 0) return false;

    const safeDefault = pickConservativeFallbackAction(legal);

    // 强制清空当前窗口标识，确保下一步重新计算新一轮倒计时
    this.currentRopeWindowKey = null;
    this.commitActionAndBroadcast(safeDefault);
    return true;
  }

  /**
   * 当远端客机因网络延迟或快速双击提交了过期/越权动作时，向该客机单向回推当前状态帧与拒绝提示，
   * 既避免权威房主进程抛未捕获异常，又让客机 UI 立即对齐最新权威视图。
   */
  sendRejectionToPlayer(recipientPlayerId: string, reason: string): void {
    if (this.disposed) return;
    const seat = this.seats.find((s) => s.playerId === recipientPlayerId);
    if (!seat || seat.isBot || !seat.connected) return;
    const envelope: StateSyncEnvelope = {
      stateVersion: this.stateVersion,
      view: projectPlayerView(this.state, recipientPlayerId, this.stateVersion),
      events: [],
      seats: this.getSeats(),
      hostPlayerId: this.hostPlayerId,
      turnDeadlineMs: this.turnDeadlineMs,
      actionRejected: {
        playerId: recipientPlayerId,
        reason,
        atMs: Date.now(),
      },
    };
    this.onDeliverSync(recipientPlayerId, envelope);
  }

  /** 记录某名真人客机断线时间戳（30 秒宽限期内保留席位等待闪断重连） */
  markPlayerDisconnected(playerId: string, nowMs = Date.now()): void {
    const seat = this.seats.find((s) => s.playerId === playerId);
    if (!seat || seat.isBot || !seat.connected) return;
    seat.connected = false;
    this.disconnectedAtMs.set(playerId, nowMs);
    this.broadcastAll([]);
  }

  /** 轮询检查断线玩家是否已超过 30 秒宽限期；超时置 aiTakeover=true 由 AI 代打 */
  checkDisconnectTimeouts(nowMs = Date.now()): string[] {
    const newlyTakenOver: string[] = [];
    for (const seat of this.seats) {
      if (seat.isBot || seat.connected || seat.aiTakeover) continue;
      const since = this.disconnectedAtMs.get(seat.playerId) ?? nowMs;
      if (nowMs - since >= this.takeoverTimeoutMs) {
        seat.aiTakeover = true;
        newlyTakenOver.push(seat.playerId);
      }
    }
    if (newlyTakenOver.length > 0) {
      this.refreshRopeDeadline(nowMs);
      this.broadcastAll([]);
      this.scheduleAiStepIfNeeded();
    }
    return newlyTakenOver;
  }

  /** 掉线真人玩家重连回归：立即解除 AI 托管标记并为其下发最新防透视视图 */
  markPlayerReconnected(playerId: string): void {
    const seat = this.seats.find((s) => s.playerId === playerId);
    if (!seat || seat.isBot) return;
    seat.connected = true;
    seat.aiTakeover = false;
    this.disconnectedAtMs.delete(playerId);
    this.refreshRopeDeadline();
    this.broadcastAll([]);
  }

  /** 同步立即执行一步当前应由 AI（原生 Bot 或掉线托管席位）代打的动作 */
  stepAiOnce(): boolean {
    if (this.disposed || this.state.phase === 'GAME_OVER') return false;
    const priorityId = getPriorityPlayerId(this.state);
    if (!priorityId) return false;

    const seat = this.seats.find((s) => s.playerId === priorityId);
    if (!seat || (!seat.isBot && !seat.aiTakeover)) {
      return false;
    }

    let aiAction: GameAction;
    try {
      aiAction = chooseAiActionForState(this.state, priorityId, seat.botProfile);
    } catch {
      const legal = getLegalActions(this.state, priorityId);
      if (legal.length === 0) return false;
      aiAction = pickConservativeFallbackAction(legal);
    }
    this.commitActionAndBroadcast(aiAction);
    return true;
  }

  dispose(): void {
    this.disposed = true;
    if (this.aiTimer) {
      clearTimeout(this.aiTimer);
      this.aiTimer = null;
    }
  }

  /**
   * 维护联机防烧绳截止时间：
   * - 同一名玩家在同轮 TURN_MOVE -> TURN_ACTION 主阶段内共享总计 75s 思考预算（防每 74s 打一张牌无限拖延）；
   * - 任何跨玩家中断（夺宝询问、遁令询问、决斗反应、坊市叫价）或二次挂起选择独立享有 15s 响应时间；
   * - 轮到 AI 或终局时置 turnDeadlineMs = undefined。
   */
  private refreshRopeDeadline(nowMs = Date.now()): void {
    if (!this.enableRopeTimer || this.state.phase === 'GAME_OVER') {
      this.currentRopeWindowKey = null;
      this.turnDeadlineMs = undefined;
      return;
    }
    const prio = getPriorityPlayerId(this.state);
    const seat = prio ? this.seats.find((s) => s.playerId === prio) : undefined;
    if (!prio || !seat || seat.isBot || seat.aiTakeover) {
      this.currentRopeWindowKey = null;
      this.turnDeadlineMs = undefined;
      return;
    }

    const isMainTurn =
      (this.state.phase === 'TURN_MOVE' || this.state.phase === 'TURN_ACTION') &&
      this.state.pendingChoices.length === 0;
    const nextKey = isMainTurn
      ? `MAIN_${this.state.round}_${prio}`
      : `INT_${this.stateVersion}_${this.state.phase}_${prio}`;

    if (this.currentRopeWindowKey !== nextKey) {
      this.currentRopeWindowKey = nextKey;
      this.turnDeadlineMs = nowMs + (isMainTurn ? this.turnTimeoutMs : this.interruptTimeoutMs);
    }
  }

  private commitActionAndBroadcast(action: GameAction): void {
    const inputState = this.enableOnlineRngReseed
      ? { ...this.state, rngState: mixCryptographicEntropy(this.state.rngState) }
      : this.state;
    const { nextState, events } = applyAction(inputState, action);
    this.state = nextState;
    this.stateVersion += 1;

    this.refreshRopeDeadline();
    this.onStatePersisted?.(this.state, this.stateVersion);
    this.broadcastAll(events);
    this.scheduleAiStepIfNeeded();
  }

  private scheduleAiStepIfNeeded(): void {
    if (this.disposed || this.autoStepAiDelayMs === null || this.state.phase === 'GAME_OVER') {
      return;
    }
    if (this.aiTimer) {
      clearTimeout(this.aiTimer);
      this.aiTimer = null;
    }

    const priorityId = getPriorityPlayerId(this.state);
    if (!priorityId) return;
    const seat = this.seats.find((s) => s.playerId === priorityId);
    if (!seat || (!seat.isBot && !seat.aiTakeover)) return;

    this.aiTimer = setTimeout(() => {
      this.aiTimer = null;
      try {
        this.stepAiOnce();
      } catch {
        // 后台异步步进异常已在 stepAiOnce 内降级为保守动作，此处兜底吞掉防止定时器链路中断
      }
    }, this.autoStepAiDelayMs);
  }

  private broadcastAll(
    events: GameEvent[],
    quickChat?: StateSyncEnvelope['quickChat'],
  ): void {
    const designatedSuccessorId = electNextHostPlayerId(this.seats, this.hostPlayerId);
    const checkpoint: MigrationCheckpoint = {
      matchId: this.state.matchId,
      stateVersion: this.stateVersion,
      seats: this.getSeats(),
      encodedState: encodeCheckpointState(this.state),
    };

    for (const seat of this.seats) {
      if (seat.isBot || !seat.connected) continue;
      // 最小权限原则：仅房主本人与唯一第一顺位容灾继承席位携带检查点（WebSocket 中继还会进一步托管剥离直至房主真断线），
      // 其余旁观/后续席位一律置 checkpoint: undefined，阻断多余节点接触完整状态。
      const canReceiveCheckpoint =
        seat.playerId === this.hostPlayerId || seat.playerId === designatedSuccessorId;
      const envelope: StateSyncEnvelope = {
        stateVersion: this.stateVersion,
        view: projectPlayerView(this.state, seat.playerId, this.stateVersion),
        events: projectEventsForViewer(events, seat.playerId),
        seats: this.getSeats(),
        hostPlayerId: this.hostPlayerId,
        checkpoint: canReceiveCheckpoint ? checkpoint : undefined,
        turnDeadlineMs: this.turnDeadlineMs,
        quickChat,
      };
      this.onDeliverSync(seat.playerId, envelope);
    }
  }
}
