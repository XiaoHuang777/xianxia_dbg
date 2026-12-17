// 权威房间对局控制器（RoomController）。
// 核心职责：
// 1. 唯一持有完整 FullGameState，严格核验客机发来的 Action 归属与合法性；
// 2. 每次状态跃迁后按席位调用 projectPlayerView + projectEventsForViewer 定向下发防透视数据包，杜绝抓包看手牌；
// 3. 驱动单机 AI 对手与联机掉线满 30 秒玩家的自动托管出牌，并支持掉线玩家重连后无缝收回控制权；
// 4. 每步随帧附带最新 MigrationCheckpoint 供顺位客机在房主意外掉线时零丢失接管房间。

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
import { encodeCheckpointState, restoreFromMigrationCheckpoint } from './host-migration';

export interface RoomControllerOptions {
  hostPlayerId: string;
  /** 真人客机断线后自动切换 AI 托管的超时阈值（单位：毫秒，默认 30_000ms = 30 秒） */
  disconnectTakeoverMs?: number;
  /** 自动连续驱动 AI 席位出牌的间隔延迟（单位：毫秒；UI 对局建议 420ms 留出演出节拍，单测可设 null 手动步进或 0） */
  autoStepAiDelayMs?: number | null;
  /** 单向定向发送回调：由具体传输层（Local / DevWs / SteamSdr）将裁剪后的包投递至对应 recipientId */
  onDeliverSync: (recipientPlayerId: string, envelope: StateSyncEnvelope) => void;
  /** 单机存档持久化钩子：每次状态推进后触发，供本地磁盘与 Steam Cloud 自动保存进度 */
  onStatePersisted?: (fullState: FullGameState, stateVersion: number) => void;
}

export class RoomController {
  private state: FullGameState;
  // 权威状态单调递增版本号（每次成功提交动作后 +1，重连与房主迁移均依赖此版本号校验快照新旧）
  private stateVersion: number;
  private hostPlayerId: string;
  private seats: RoomSeatInfo[];
  // 记录断线但尚未满 30 秒触发 AI 托管的真人席位及其断线起始毫秒时间戳
  private disconnectedAtMs: Map<string, number> = new Map();
  private readonly takeoverTimeoutMs: number;
  private readonly autoStepAiDelayMs: number | null;
  private readonly onDeliverSync: RoomControllerOptions['onDeliverSync'];
  private readonly onStatePersisted?: RoomControllerOptions['onStatePersisted'];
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

  /** 仅供权威端存档或集成测试只读核验内部状态；严禁直接将此返回值发往客机网络 */
  getAuthoritativeState(): FullGameState {
    return this.state;
  }

  /**
   * 接收并执行来自真人玩家（或内部 AI 托管）的一条动作。
   * 边界安全校验：1) 发送者必须是当前唯一优先权玩家；2) 动作必须严格存在于引擎枚举的合法动作集中。
   */
  handlePlayerAction(senderPlayerId: string, action: GameAction): void {
    if (this.disposed || this.state.phase === 'GAME_OVER') return;

    // 双重身份鉴权：既核验网络信令层的真实发包人 senderPlayerId 是否持有当前唯一输入优先权，
    // 又核验动作负载内的 action.playerId 与发包人一致，彻底封堵“轮到自己时提交伪造他人 ID 动作”的协议越权漏洞。
    const priorityId = getPriorityPlayerId(this.state);
    if (priorityId !== senderPlayerId || action.playerId !== senderPlayerId) {
      throw new Error(`房间拒绝动作：当前优先权属于 ${priorityId}，拒绝 ${senderPlayerId} 越权提交`);
    }

    // 白名单全等核验：拒绝相信客机传来的任何未经校验字段（如伪造减费后的 burnHerbs 或非法目标节点），
    // 只有序列化后与引擎当前枚举出的某条合法候选动作逐字节完全一致的请求才允许落入状态机！
    const legalActions = getLegalActions(this.state, priorityId);
    const actionJson = JSON.stringify(action);
    const isLegal = legalActions.some((candidate) => JSON.stringify(candidate) === actionJson);
    if (!isLegal) {
      throw new Error(`房间拒绝动作：玩家 ${senderPlayerId} 提交了不在合法集合内的篡改参数`);
    }

    this.commitActionAndBroadcast(action);
  }

  /** 记录某名真人客机断线时间戳（尚未满 30 秒前暂不剥夺其操作权，给予闪断重连宽限期） */
  markPlayerDisconnected(playerId: string, nowMs = Date.now()): void {
    const seat = this.seats.find((s) => s.playerId === playerId);
    if (!seat || seat.isBot || !seat.connected) return;
    seat.connected = false;
    this.disconnectedAtMs.set(playerId, nowMs);
    this.broadcastAll([]);
  }

  /**
   * 轮询检查断线玩家是否已超过 30 秒宽限期；一旦超时立即置 aiTakeover=true 并触发 AI 代打推进牌局。
   * 返回本次新转入 AI 托管的玩家 ID 列表。
   */
  checkDisconnectTimeouts(nowMs = Date.now()): string[] {
    const newlyTakenOver: string[] = [];
    // 超时判定算式：`nowMs - since >= takeoverTimeoutMs`（默认 30,000ms = 30 秒）：
    // 为什么保留 30 秒宽限期而非断线即刻托管：桌游思考节奏下，玩家偶发 Wi-Fi 闪断或切窗口重连通常在 5~15 秒内完成，
    // 30 秒宽限期可防止短暂网络抖动导致 AI 乱打掉玩家珍藏的破境仙丹；满 30 秒后再由 AI 接管则能确保整桌绝不永久僵死。
    for (const seat of this.seats) {
      if (seat.isBot || seat.connected || seat.aiTakeover) continue;
      const since = this.disconnectedAtMs.get(seat.playerId) ?? nowMs;
      if (nowMs - since >= this.takeoverTimeoutMs) {
        seat.aiTakeover = true;
        newlyTakenOver.push(seat.playerId);
      }
    }
    if (newlyTakenOver.length > 0) {
      this.broadcastAll([]);
      this.scheduleAiStepIfNeeded();
    }
    return newlyTakenOver;
  }

  /** 掉线真人玩家重连回归：立即解除 AI 托管标记并为其单独下发最新专属防透视视图 */
  markPlayerReconnected(playerId: string): void {
    const seat = this.seats.find((s) => s.playerId === playerId);
    if (!seat || seat.isBot) return;
    seat.connected = true;
    seat.aiTakeover = false;
    this.disconnectedAtMs.delete(playerId);
    this.broadcastAll([]);
  }

  /** 同步立即执行一步当前应由 AI（原生 Bot 或掉线托管席位）代打的动作；返回是否实际推进了一步 */
  stepAiOnce(): boolean {
    if (this.disposed || this.state.phase === 'GAME_OVER') return false;
    // 双重身份鉴权：既核验网络信令层的真实发包人 senderPlayerId 是否持有当前唯一输入优先权，
    // 又核验动作负载内的 action.playerId 与发包人一致，彻底封堵“轮到自己时提交伪造他人 ID 动作”的协议越权漏洞。
    const priorityId = getPriorityPlayerId(this.state);
    if (!priorityId) return false;

    const seat = this.seats.find((s) => s.playerId === priorityId);
    if (!seat || (!seat.isBot && !seat.aiTakeover)) {
      return false;
    }

    const aiAction = chooseAiActionForState(this.state, priorityId, seat.botProfile);
    this.commitActionAndBroadcast(aiAction);
    return true;
  }

  /**
   * 销毁当前房间实例并清理挂起的 AI 思考定时器。
   * 幂等保证：设置 disposed=true 后，任何残余异步回调或迟到的网络报文进入 handlePlayerAction / stepAiOnce 均立即静默丢弃。
   */
  dispose(): void {
    this.disposed = true;
    if (this.aiTimer) {
      clearTimeout(this.aiTimer);
      this.aiTimer = null;
    }
  }

  /**
   * 内部状态提交与广播核心流水线：
   * 1. 调用纯函数引擎 applyAction 推进状态并收获本步结构化视觉事件流 GameEvent[]；
   * 2. 单调递增 stateVersion（供客机识别最新帧与验证检查点新旧）；
   * 3. 触发单机存档落盘钩子（若配置），随后向全体在线真人席位定向广播各自裁剪后的视野包，并预约下一步 AI 思考。
   */
  private commitActionAndBroadcast(action: GameAction): void {
    const { nextState, events } = applyAction(this.state, action);
    this.state = nextState;
    this.stateVersion += 1;

    this.onStatePersisted?.(this.state, this.stateVersion);
    this.broadcastAll(events);
    this.scheduleAiStepIfNeeded();
  }

  /**
   * AI 自动节拍调度器：
   * 当检测到当前优先权席位属于原生 AI（isBot=true）或掉线超时托管席位（aiTakeover=true）时，
   * 按 autoStepAiDelayMs（默认 ~380-420ms）设置单次定时器驱动 stepAiOnce，既避免同步递归栈过深，又给前端留出观战动画间隔。
   */
  private scheduleAiStepIfNeeded(): void {
    if (this.disposed || this.autoStepAiDelayMs === null || this.state.phase === 'GAME_OVER') {
      return;
    }
    if (this.aiTimer) {
      clearTimeout(this.aiTimer);
      this.aiTimer = null;
    }

    // 双重身份鉴权：既核验网络信令层的真实发包人 senderPlayerId 是否持有当前唯一输入优先权，
    // 又核验动作负载内的 action.playerId 与发包人一致，彻底封堵“轮到自己时提交伪造他人 ID 动作”的协议越权漏洞。
    const priorityId = getPriorityPlayerId(this.state);
    if (!priorityId) return;
    const seat = this.seats.find((s) => s.playerId === priorityId);
    if (!seat || (!seat.isBot && !seat.aiTakeover)) return;

    this.aiTimer = setTimeout(() => {
      this.aiTimer = null;
      this.stepAiOnce();
    }, this.autoStepAiDelayMs);
  }

  /** 向每位在线真人席位分别构建并投递专属裁剪后的 PlayerView、脱敏事件流与房主迁移检查点 */
  private broadcastAll(events: GameEvent[]): void {
    // 预编码当前最新版本的房主迁移检查点（含完整状态与席位在线表）：
    // 仅由各传输层在自身私有内存中缓存最近一帧用于防房主掉线容灾，绝不向前端 React 组件树暴露。
    const checkpoint: MigrationCheckpoint = {
      matchId: this.state.matchId,
      stateVersion: this.stateVersion,
      seats: this.getSeats(),
      encodedState: encodeCheckpointState(this.state),
    };

    // 逐席位独立投影防透视数据包（O(N) 裁剪，N <= 4 开销极微）：
    // - 原生 AI（seat.isBot）与当前断线中的玩家（!seat.connected）无需浪费带宽投递网络包；
    // - 每位在线真人收到的 envelope.view 与 envelope.events 均严格按其本人 seat.playerId 脱敏，物理阻断外挂透视他人暗手牌；
    // - hostPlayerId 随每帧显式下发，使新房主接管后全体客机顶栏皇冠（👑）标识在下一帧立即同步切换。
    for (const seat of this.seats) {
      if (seat.isBot || !seat.connected) continue;
      const envelope: StateSyncEnvelope = {
        stateVersion: this.stateVersion,
        view: projectPlayerView(this.state, seat.playerId, this.stateVersion),
        events: projectEventsForViewer(events, seat.playerId),
        seats: this.getSeats(),
        hostPlayerId: this.hostPlayerId,
        checkpoint,
      };
      this.onDeliverSync(seat.playerId, envelope);
    }
  }
}
