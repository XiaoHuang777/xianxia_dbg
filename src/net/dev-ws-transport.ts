// 开发期本地多窗口 WebSocket 联机仿真通道（DevWsTransport，对应架构决定 3）。
// 用途：无需多台电脑登录不同 Steam 账号，开发者在同一台电脑开 2~4 个浏览器/桌面窗口连接 scripts/dev-ws-relay.ts，
// 即可真实联机体验公开房间列表、快速匹配、场外夺宝、暗手牌防透视，以及关掉房主窗口触发的自动房主迁移（Host Migration）。
//
// 报文流转拓扑（严格模拟 Steam Lobby + SDR 定向中继，中继服本身无状态机不跑规则）：
// 1. 大厅阶段：LIST_LOBBIES / CREATE_LOBBY / QUICK_MATCH / JOIN_LOBBY / SELECT_LINEAGE / ADD_BOT_SEAT -> LOBBY_UPDATED；
// 2. 局内上行：客机点击操作 -> 发送 CLIENT_ACTION -> 中继服仅单播给房间当前 hostId；
// 3. 局内下行：房主 RoomController 结算并按每位席位裁剪视野 -> 发送 HOST_SYNC_ENVELOPE(targetPlayerId) -> 中继服仅单播给该目标客机；
// 4. 容灾恢复：任一连接断开触发 PEER_DISCONNECTED(wasHost)；若原房主掉线，顺位第 1 客机发送 PROMOTE_NEW_HOST 并原地拉起新 RoomController。
//
// 房主迁移（Host Migration）一致性与防脑裂保证：
// - 每包 HOST_SYNC_ENVELOPE 均附带递增 stateVersion 与房主序列化生成的加密/不透明检查点 MigrationCheckpoint；
// - 当原房主套接字关闭时，仅由 electNextHostPlayerId 按固定席位顺序选出的唯一新房主消费最新 latestCheckpoint 还原权威状态机；
// - 原房主席位立即标记为离线托管（满 30 秒无重连则由新房主的 AI 评估器自动代打，绝不卡死其他真人玩家的回合）；
// - 若原房主网络恢复并以相同 playerId 重连回同一 lobbyId，新房主立即推送最新专属裁剪视图并交还席位手操权。
// 本地多开端口与跨平台约定：
// - 默认中继地址为 `ws://127.0.0.1:8787`（纯 IPv4 环回地址，避免部分 Windows 主机将 `localhost` 解析至 IPv6 `::1` 产生握手超时）；
// - 传输报文体积：单帧 JSON 约 5KB~12KB，本地环回往返延迟 < 1ms，可高保真复现生产端 Steam SDR 多席位并发抢牌竞态；
// - 销毁幂等性：重复调用 `disconnect()` 会安全清理重连计时器与监听器集合，不会对已关闭的 WebSocket 抛出二次异常。
//
// v0.3.0 密令好友房、天梯分池、防烧绳巡检与快捷传音协议说明：
// 1. 4 位数字密令房（passcode）：
//    - 房主创建房间时可传入 4 位数字字符串 `passcode`（如 `"8866"`），中继服仅在 `ServerLobbyRecord` 内存保存明文密令，
//      向外广播的 `PublicLobbySummary` 与 `DevLobbyDetail` 仅暴露布尔值 `hasPasscode: true`，严防通过房间列表数据包嗅探他人房间密码！
//    - 好友既可在列表点击加锁房间携带密令加入，也可不填 `lobbyId` 直接凭 4 位密令调用 `joinLobby(undefined, lineage, "8866")` 一键精准入房；
//    - `QUICK_MATCH` 快速匹配严格跳过所有 `hasPasscode === true` 的私密房，并按 `isRanked` 布尔值将“万界仙盟休闲房”与“论道天梯冲段房”物理分池。
// 2. 房主双职看门狗（startDisconnectWatchdog）：
//    - 每 1000ms 执行一次巡检，同时调用 `checkDisconnectTimeouts()`（掉线满 30 秒转 AI 托管）与 `checkTurnTimeout()`（75s 主回合 / 15s 中断超时自动保守让过）。
// 3. 快捷传音上行（CLIENT_QUICK_CHAT）：
//    - 客机发送 `emoteId` 经中继单播至当前 Host，由 `RoomController.handleQuickChat` 统一执行每名玩家 3 秒冷却限流后再下发全房气泡。

import type { GameAction } from '../shared/actions';
import type {
  GameTransport,
  MigrationCheckpoint,
  PublicLobbySummary,
  StateSyncEnvelope,
  TransportConnectionStatus,
} from '../shared/transport';
import type { LineageId } from '../shared/types';
import { electNextHostPlayerId } from './host-migration';
import { RoomController } from './room-controller';

/** 大厅准备室单席位草稿结构（尚未调用引擎 createGame 分配手牌前的轻量选角信息） */
export interface LobbyRoomSeatDraft {
  playerId: string;
  name: string;
  lineageId: LineageId;
  isBot: boolean;
}

/** 联机房间完整元数据：status='waiting' 为大厅招募选角期，status='playing' 为对局进行期（仅支持原席位断线重连） */
export interface DevLobbyDetail {
  lobbyId: string;
  hostId: string;
  maxPlayers: number;
  status: 'waiting' | 'playing';
  hasPasscode?: boolean;
  isRanked?: boolean;
  seats: LobbyRoomSeatDraft[];
}

/**
 * 本地 WebSocket 中继线缆协议（RelayWireMessage 判别联合类型）。
 * 协议分层：
 * - 房间发现与选角：LIST_LOBBIES / LOBBY_LIST_RESULT / CREATE_LOBBY / QUICK_MATCH / JOIN_LOBBY / SELECT_LINEAGE / ADD_BOT_SEAT / START_MATCH / LOBBY_UPDATED；
 * - 权威对局同步：CLIENT_ACTION（客->主） / HOST_SYNC_ENVELOPE（主->指定单客，严禁广播）；
 * - 断线托管与房主迁移：PEER_DISCONNECTED / PEER_RECONNECTED / PROMOTE_NEW_HOST。
 */
export type RelayWireMessage =
  | { type: 'LIST_LOBBIES' }
  | { type: 'LOBBY_LIST_RESULT'; lobbies: PublicLobbySummary[] }
  | {
      type: 'CREATE_LOBBY';
      playerId: string;
      name: string;
      lineageId: LineageId;
      maxPlayers: number;
      passcode?: string;
      isRanked?: boolean;
    }
  | {
      type: 'QUICK_MATCH';
      playerId: string;
      name: string;
      lineageId: LineageId;
      isRanked?: boolean;
    }
  | {
      type: 'JOIN_LOBBY';
      lobbyId?: string;
      passcode?: string;
      playerId: string;
      name: string;
      lineageId: LineageId;
    }
  | { type: 'LOBBY_ERROR'; message: string }
  | { type: 'SELECT_LINEAGE'; lobbyId: string; playerId: string; lineageId: LineageId }
  | { type: 'ADD_BOT_SEAT'; lobbyId: string; lineageId: LineageId }
  | { type: 'START_MATCH'; lobbyId: string }
  | { type: 'LOBBY_UPDATED'; lobby: DevLobbyDetail }
  | { type: 'CLIENT_ACTION'; lobbyId: string; fromPlayerId: string; action: GameAction }
  | { type: 'CLIENT_QUICK_CHAT'; lobbyId: string; fromPlayerId: string; emoteId: string }
  | {
      type: 'HOST_SYNC_ENVELOPE';
      lobbyId: string;
      targetPlayerId: string;
      envelope: StateSyncEnvelope;
    }
  | {
      type: 'PEER_DISCONNECTED';
      lobbyId: string;
      playerId: string;
      wasHost: boolean;
      checkpoint?: MigrationCheckpoint;
    }
  | { type: 'PEER_RECONNECTED'; lobbyId: string; playerId: string }
  | { type: 'PROMOTE_NEW_HOST'; lobbyId: string; newHostId: string };

export class DevWsTransport implements GameTransport {
  public readonly mode = 'dev-ws' as const;
  // 实例内部私有会话状态：
  // - hostRoom：仅当本窗口当前担任权威房主（初始建房者，或原房主掉线后顺位接管的新房主）时非空；普通客机恒为 null；
  // - latestCheckpoint：普通客机静默缓存的最近一帧权威容灾检查点（不暴露给 UI 层，仅在收到 PEER_DISCONNECTED(wasHost=true) 时解封自救）；
  // - disconnectCheckInterval：房主端每 2 秒触发一次的断线 30s 超时托管巡检定时器句柄。
  private ws: WebSocket | null = null;
  private readonly url: string;
  private readonly localPlayerId: string;
  private localName: string;
  private status: TransportConnectionStatus = 'disconnected';
  private currentLobby: DevLobbyDetail | null = null;
  private hostRoom: RoomController | null = null;
  private latestCheckpoint: MigrationCheckpoint | null = null;
  private currentHostId: string | null = null;
  private lastSyncVersion = 0;
  private disconnectCheckInterval: ReturnType<typeof setInterval> | null = null;

  private syncListeners = new Set<(env: StateSyncEnvelope) => void>();
  private statusListeners = new Set<(st: TransportConnectionStatus) => void>();
  private lobbyListListeners = new Set<(list: PublicLobbySummary[]) => void>();
  private lobbyDetailListeners = new Set<(lobby: DevLobbyDetail) => void>();
  private lobbyErrorListeners = new Set<(msg: string) => void>();

  /**
   * 构造本地开发 WebSocket 联机传输实例。
   * 参数说明：
   * - localPlayerId：当前窗口会话玩家唯一 ID（建议存 sessionStorage，使同标签页刷新可按原 ID 触发断线重连，而新开标签页自动获得独立新席位）；
   * - localName：大厅展示道号；
   * - url：中继服务地址，默认指向 `npm run dev:relay` 监听的 `ws://127.0.0.1:8787`。
   */
  constructor(localPlayerId: string, localName: string, url = 'ws://127.0.0.1:8787') {
    this.localPlayerId = localPlayerId;
    this.localName = localName;
    this.url = url;
  }

  /** 建立到本地联机中继服的 WebSocket 长连接 */
  connect(): Promise<void> {
    return new Promise((resolve, reject) => {
      this.setStatus('connecting');
      const socket = new WebSocket(this.url);
      this.ws = socket;

      // WebSocket 四大生命周期回调绑定：
      // - onopen：握手就绪后立即置状态为 connected 并主动拉取首屏公开仙盟房间列表；
      // - onerror：本地未启动 `npm run dev:relay` 时给出带明确启动命令的可读中文指引；
      // - onclose：连接断开时同步销毁本机可能持有的权威 RoomController 定时器。
      socket.onopen = () => {
        this.setStatus('connected');
        this.requestLobbyList();
        resolve();
      };
      socket.onerror = () => {
        this.setStatus('disconnected');
        reject(new Error(`无法连接本地联机中继服 (${this.url})，请先运行 npm run dev:relay`));
      };
      socket.onclose = () => {
        this.stopHostRoom();
        this.setStatus('disconnected');
      };
      socket.onmessage = (ev) => {
        try {
          const msg = JSON.parse(String(ev.data)) as RelayWireMessage;
          this.handleWireMessage(msg);
        } catch {
          // 忽略畸形 JSON 帧，防止异常网络包打断客户端接收循环
        }
      };
    });
  }

  /** 请求最新公开仙盟房间列表（连接成功后自动拉取一次，亦支持大厅手动点刷新） */
  requestLobbyList(): void {
    this.sendWire({ type: 'LIST_LOBBIES' });
  }

  /** 创建公开房间或带 4 位数字密令的私密好友房（支持论道天梯队列标记） */
  createLobby(
    lineageId: LineageId,
    maxPlayers = 4,
    options?: { passcode?: string; isRanked?: boolean },
  ): void {
    this.sendWire({
      type: 'CREATE_LOBBY',
      playerId: this.localPlayerId,
      name: this.localName,
      lineageId,
      maxPlayers,
      passcode: options?.passcode,
      isRanked: options?.isRanked,
    });
  }

  /** 快速匹配：中继服优先将玩家排入未加密的公开/天梯等待房，无空房则自动新建 */
  quickMatch(lineageId: LineageId, isRanked = false): void {
    this.sendWire({
      type: 'QUICK_MATCH',
      playerId: this.localPlayerId,
      name: this.localName,
      lineageId,
      isRanked,
    });
  }

  /** 按房间 ID 或直接凭 4 位数字密令加入好友房（亦支持对局中断线重连） */
  joinLobby(lobbyId: string | undefined, lineageId: LineageId, passcode?: string): void {
    this.sendWire({
      type: 'JOIN_LOBBY',
      lobbyId,
      passcode,
      playerId: this.localPlayerId,
      name: this.localName,
      lineageId,
    });
  }

  /** 开局前在房间准备室内自由切换本命修仙流派 */
  selectLineage(lineageId: LineageId): void {
    if (!this.currentLobby) return;
    this.sendWire({
      type: 'SELECT_LINEAGE',
      lobbyId: this.currentLobby.lobbyId,
      playerId: this.localPlayerId,
      lineageId,
    });
  }

  /** 房主专属：向未满员准备室补入 1 名 AI 道童，方便 2 名真人带 2 名 AI 凑满 4 人标准局 */
  addBotToLobby(lineageId: LineageId): void {
    if (!this.currentLobby || this.currentLobby.hostId !== this.localPlayerId) return;
    this.sendWire({
      type: 'ADD_BOT_SEAT',
      lobbyId: this.currentLobby.lobbyId,
      lineageId,
    });
  }

  /** 房主点击开局：在本机实例化权威 RoomController 并通过中继向全体席位定向广播各自防透视视图 */
  startMatchAsHost(): void {
    if (!this.currentLobby || this.currentLobby.hostId !== this.localPlayerId) return;
    if (this.currentLobby.seats.length < 2) return;

    const lobbyId = this.currentLobby.lobbyId;
    this.sendWire({ type: 'START_MATCH', lobbyId });
    this.currentHostId = this.localPlayerId;

    // 房主本机实例化权威 RoomController：
    // autoStepAiDelayMs=420ms 为房间内的 AI 道童与后续掉线托管席位提供平滑的视觉观战节奏；
    // onDeliverSync 为每位目标席位生成独立脱敏后的 HOST_SYNC_ENVELOPE 交由中继服单播投递。
    this.hostRoom = RoomController.createNew(
      {
        matchId: lobbyId,
        seed: Date.now() >>> 0,
        seats: this.currentLobby.seats.map((s) => ({
          id: s.playerId,
          name: s.name,
          lineageId: s.lineageId,
          isBot: s.isBot,
        })),
      },
      {
        hostPlayerId: this.localPlayerId,
        autoStepAiDelayMs: 420,
        enableRopeTimer: true,
        enableOnlineRngReseed: true,
        onDeliverSync: (recipientId, envelope) => {
          this.sendWire({
            type: 'HOST_SYNC_ENVELOPE',
            lobbyId,
            targetPlayerId: recipientId,
            envelope,
          });
        },
      },
    );
    this.startDisconnectWatchdog();
  }

  getLocalPlayerId(): string {
    return this.localPlayerId;
  }

  getStatus(): TransportConnectionStatus {
    return this.status;
  }

  /**
   * 提交本机玩家动作：
   * - 若本窗口当前正担任房间权威 Host，直接走内存方法调用（省去本地环回序列化开销）；
   * - 若本窗口为远端客机，序列化为 CLIENT_ACTION 发往中继服路由给当前 Host 校验执行。
   */
  async sendAction(action: GameAction): Promise<void> {
    if (!this.currentLobby) return;
    if (this.hostRoom && this.currentHostId === this.localPlayerId) {
      this.hostRoom.handlePlayerAction(this.localPlayerId, action);
    } else {
      this.sendWire({
        type: 'CLIENT_ACTION',
        lobbyId: this.currentLobby.lobbyId,
        fromPlayerId: this.localPlayerId,
        action,
      });
    }
  }

  /** 发送仙侠快捷传音气泡（每玩家 3 秒防刷屏限流由权威 RoomController 统一把关） */
  async sendQuickChat(emoteId: string): Promise<void> {
    if (!this.currentLobby) return;
    if (this.hostRoom && this.currentHostId === this.localPlayerId) {
      this.hostRoom.handleQuickChat(this.localPlayerId, emoteId);
    } else {
      this.sendWire({
        type: 'CLIENT_QUICK_CHAT',
        lobbyId: this.currentLobby.lobbyId,
        fromPlayerId: this.localPlayerId,
        emoteId,
      });
    }
  }

  /** 订阅房间密令错误或满员提示 */
  onLobbyError(listener: (msg: string) => void): () => void {
    this.lobbyErrorListeners.add(listener);
    return () => {
      this.lobbyErrorListeners.delete(listener);
    };
  }
  /** 订阅权威帧同步包（返回解绑函数供 React 视图卸载时注销） */
  onSync(listener: (envelope: StateSyncEnvelope) => void): () => void {
    this.syncListeners.add(listener);
    return () => {
      this.syncListeners.delete(listener);
    };
  }

  /** 订阅底层连接与房主迁移状态变更（disconnected / connecting / connected / migrating_host） */
  onStatusChange(listener: (status: TransportConnectionStatus) => void): () => void {
    this.statusListeners.add(listener);
    return () => {
      this.statusListeners.delete(listener);
    };
  }

  /** 订阅大厅公开房间摘要列表刷新 */
  onLobbyList(listener: (list: PublicLobbySummary[]) => void): () => void {
    this.lobbyListListeners.add(listener);
    return () => {
      this.lobbyListListeners.delete(listener);
    };
  }

  /** 订阅当前所在准备室详情变更（若订阅时已在房间内，立即回放一次当前快照以消除 UI 竞态空白） */
  onLobbyDetail(listener: (lobby: DevLobbyDetail) => void): () => void {
    this.lobbyDetailListeners.add(listener);
    if (this.currentLobby) listener(this.currentLobby);
    return () => {
      this.lobbyDetailListeners.delete(listener);
    };
  }

  // 优雅退出当前联机房间：先停止本地权威房间定时器（若是房主），再主动关闭底层 WebSocket 套接字触发中继服 close 广播
  disconnect(): void {
    this.stopHostRoom();
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
    this.setStatus('disconnected');
  }

  /**
   * 处理来自中继服的下行控制与同步帧报文。
   * 重点安全细节（HOST_SYNC_ENVELOPE）：
   * 收到权威端同步包后，先将不透明恢复载荷 envelope.checkpoint 存入本实例私有字段 latestCheckpoint，
   * 随后立即置 checkpoint: undefined 再派发给上层 React UI，确保前端组件状态树里永远接触不到检查点密文。
   */
  private handleWireMessage(msg: RelayWireMessage): void {
    switch (msg.type) {
      case 'LOBBY_LIST_RESULT':
        for (const cb of this.lobbyListListeners) cb(msg.lobbies);
        break;

      case 'LOBBY_UPDATED':
        this.currentLobby = msg.lobby;
        this.currentHostId = msg.lobby.hostId;
        for (const cb of this.lobbyDetailListeners) cb(msg.lobby);
        break;

      case 'LOBBY_ERROR':
        for (const cb of this.lobbyErrorListeners) cb(msg.message);
        break;

      case 'CLIENT_ACTION':
        if (this.hostRoom && this.currentHostId === this.localPlayerId) {
          try {
            this.hostRoom.handlePlayerAction(msg.fromPlayerId, msg.action);
          } catch (err) {
            const reason = err instanceof Error ? err.message : '动作已过期或非法';
            this.hostRoom.sendRejectionToPlayer(msg.fromPlayerId, reason);
          }
        }
        break;

      case 'CLIENT_QUICK_CHAT':
        if (this.hostRoom && this.currentHostId === this.localPlayerId) {
          try {
            this.hostRoom.handleQuickChat(msg.fromPlayerId, msg.emoteId);
          } catch {
            // 忽略异常传音帧
          }
        }
        break;

      case 'HOST_SYNC_ENVELOPE': {
        if (msg.targetPlayerId !== this.localPlayerId) break;
        const env = msg.envelope;
        if (!env) break;
        // 本机为权威房主时只接受自己发出的回环帧；客机严格校验房主身份与版本号单调性防伪造回滚
        if (this.hostRoom && this.currentHostId === this.localPlayerId) {
          if (env.hostPlayerId !== this.localPlayerId) break;
        } else {
          const matchesKnownHost = !this.currentHostId || env.hostPlayerId === this.currentHostId;
          const matchesSuccessor =
            !matchesKnownHost &&
            this.currentLobby !== null &&
            this.currentLobby.seats.some((s) => !s.isBot && s.playerId === env.hostPlayerId) &&
            env.stateVersion > this.lastSyncVersion;
          if (!matchesKnownHost && !matchesSuccessor) break;
        }
        if (env.stateVersion < this.lastSyncVersion) break;
        this.lastSyncVersion = env.stateVersion;
        if (env.checkpoint) {
          this.latestCheckpoint = env.checkpoint;
        }
        this.currentHostId = env.hostPlayerId;
        const cleanEnv: StateSyncEnvelope = { ...env, checkpoint: undefined };
        for (const cb of this.syncListeners) cb(cleanEnv);
        break;
      }

      case 'PEER_DISCONNECTED': {
        if (this.hostRoom && this.currentHostId === this.localPlayerId) {
          this.hostRoom.markPlayerDisconnected(msg.playerId);
        } else if (msg.wasHost && this.currentLobby) {
          // 优先取中继服在原房主真断线瞬间定向解封下发的托管检查点，兼容内存缓存兜底
          const recoveryCheckpoint = msg.checkpoint ?? this.latestCheckpoint;
          if (!recoveryCheckpoint) break;
          this.latestCheckpoint = recoveryCheckpoint;
          // 房主意外掉线！检查本机是否为第一顺位存活客机，若是则立即执行 Host Migration 自动升格为新房主！
          const nextHostId = electNextHostPlayerId(recoveryCheckpoint.seats, msg.playerId);
          if (nextHostId === this.localPlayerId) {
            this.setStatus('migrating_host');
            const lobbyId = this.currentLobby.lobbyId;
            this.currentHostId = this.localPlayerId;
            this.sendWire({ type: 'PROMOTE_NEW_HOST', lobbyId, newHostId: this.localPlayerId });
            this.hostRoom = RoomController.fromMigration(recoveryCheckpoint, msg.playerId, {
              autoStepAiDelayMs: 420,
              enableRopeTimer: true,
              enableOnlineRngReseed: true,
              onDeliverSync: (recipientId, envelope) => {
                this.sendWire({
                  type: 'HOST_SYNC_ENVELOPE',
                  lobbyId,
                  targetPlayerId: recipientId,
                  envelope,
                });
              },
            });
            this.startDisconnectWatchdog();
            this.setStatus('connected');
          }
        }
        break;
      }

      case 'PEER_RECONNECTED':
        if (this.hostRoom && this.currentHostId === this.localPlayerId) {
          this.hostRoom.markPlayerReconnected(msg.playerId);
        }
        break;

      default:
        break;
    }
  }

  /**
   * 房主端断线超时巡检看门狗（每 2 秒巡检一次）：
   * 当某名真人客机断开连接累计满 30 秒仍未重连时，自动将其标记为 AI 托管并驱动 AI 代打，防止单人拔线拖死整桌对局。
   */
  private startDisconnectWatchdog(): void {
    if (this.disconnectCheckInterval) clearInterval(this.disconnectCheckInterval);
    this.disconnectCheckInterval = setInterval(() => {
      this.hostRoom?.checkDisconnectTimeouts();
      this.hostRoom?.checkTurnTimeout();
    }, 1000);
  }

  /** 停止本机权威房间与断线巡检定时器（在退出房间或 WebSocket 意外关闭时幂等调用，防止后台孤儿定时器泄漏） */
  private stopHostRoom(): void {
    if (this.disconnectCheckInterval) {
      clearInterval(this.disconnectCheckInterval);
      this.disconnectCheckInterval = null;
    }
    this.hostRoom?.dispose();
    this.hostRoom = null;
  }

  // 底层 JSON 序列化发送守卫：仅在套接字处于 OPEN 态时写出帧数据，避免连接半关闭期抛 InvalidStateError
  private sendWire(msg: RelayWireMessage): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(msg));
    }
  }

  private setStatus(next: TransportConnectionStatus): void {
    this.status = next;
    for (const cb of this.statusListeners) cb(next);
  }
}
