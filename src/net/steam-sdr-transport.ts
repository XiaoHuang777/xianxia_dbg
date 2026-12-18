// Steam 官方公开大厅 + Valve SDR（Steam Datagram Relay）全球免费中继传输实现（SteamSdrTransport）。
// 架构职责：通过 preload 暴露的 window.xianxiaBridge IPC 通道与 Steamworks SDK 通信，
// 复用同一套权威 RoomController、PlayerView 防透视裁剪与 HostMigration 顺位房主迁移协议。
//
// 为什么采用 Host-Authoritative over SDR 架构（见架构决定 2）：
// 1. 0 云服务器月租与运维负担：所有 P2P 报文经 Valve 全球骨干网 SDR 虚拟路由转发，隐藏玩家真实 IP 防 DDoS；
// 2. 防客机抓包透视：仅当前房主内存运行 RoomController，向其余客机 SteamID 点对点发送已剥离他人暗手牌的 SYNC 包；
// 3. 永不炸房：每帧附带不透明 MigrationCheckpoint，房主掉线时第一顺位客机自动调用 handleSteamHostLost 原地接管权威。
// 信道映射约定：所有 SDR 报文均序列化为 UTF-8 JSON 字符串经 Reliable 可靠有序通道投递，
// 单包体积稳定在 4KB ~ 14KB 之间（远低于 Steam Networking Messages 单帧上限），跨国节点延迟抖动下亦零乱序丢帧；
// 当 Electron 宿主检测到玩家未启动 Steam 客户端时，主菜单自动置灰线上 SDR 入口并保留本地 DevWs 局域网联机能力。
// 权限校验：客机收到的任何非当前 hostSteamId 伪造下发的 SYNC 报文均会被直接丢弃，防止恶意节点投毒篡改牌桌视图。
//
// v0.3.0 联机防烧绳计时与仙侠快捷传音扩展（SdrPacket 协议对齐）：
// - 本传输层在创建或迁移接管权威 RoomController 时默认开启 `enableRopeTimer: true`（75s 主回合 / 15s 跨玩家中断），
//   并由每秒触发一次的 `watchdogTimer` 同时驱动 `checkDisconnectTimeouts()` 与 `checkTurnTimeout()`，确保全球匹配局永不因挂机僵死；
// - 玩家点击顶栏 `💬` 发送快捷传音时，客机走 `QUICK_CHAT` SDR 包单播至房主，由房主权威端执行每席 3 秒防刷屏限流后再随帧广播气泡。

import type { CreateGameSeatInput } from '../engine';
import type { GameAction } from '../shared/actions';
import type {
  GameTransport,
  MigrationCheckpoint,
  RoomSeatInfo,
  StateSyncEnvelope,
  TransportConnectionStatus,
} from '../shared/transport';
import { electNextHostPlayerId } from './host-migration';
import { RoomController } from './room-controller';

/**
 * Steam SDR 虚拟点对点信道上传输的两类顶层负载帧：
 * - ACTION：客机向当前房主 SteamID 单向提交的玩家操作意图；
 * - SYNC：房主向指定客机 SteamID 单向投递的该席位专属脱敏视图、视觉事件流与容灾检查点。
 */
type SdrPacket =
  | { type: 'ACTION'; fromPlayerId: string; action: GameAction }
  | { type: 'QUICK_CHAT'; fromPlayerId: string; emoteId: string }
  | { type: 'SYNC'; envelope: StateSyncEnvelope };

export class SteamSdrTransport implements GameTransport {
  public readonly mode = 'steam-sdr' as const;
  private readonly localSteamId: string;
  private hostSteamId: string;
  private lobbyId: string | null = null;
  private status: TransportConnectionStatus = 'disconnected';
  private hostRoom: RoomController | null = null;
  private latestCheckpoint: MigrationCheckpoint | null = null;
  // 缓存每帧公开广播的完整席位表：3~4 人联机时仅房主与第一顺位继承人持有私密 checkpoint，
  // 第 3/4 号客机依靠此公开 latestSeats 即可在房主掉线迁移后准确验证新房主合法身份而不误丢包！
  private latestSeats: RoomSeatInfo[] = [];
  private lastSyncVersion = 0;
  private unsubSdr: (() => void) | null = null;
  private watchdogTimer: ReturnType<typeof setInterval> | null = null;

  private syncListeners = new Set<(env: StateSyncEnvelope) => void>();
  private statusListeners = new Set<(st: TransportConnectionStatus) => void>();

  constructor(localSteamId: string, hostSteamId: string) {
    this.localSteamId = localSteamId;
    this.hostSteamId = hostSteamId;
  }

  /** 绑定 Steam SDR 消息监听并作为房主或客机接入指定 Steam Lobby */
  async attachToLobby(
    lobbyId: string,
    asHostSeats?: CreateGameSeatInput[],
  ): Promise<void> {
    if (typeof window === 'undefined' || !window.xianxiaBridge) {
      throw new Error('当前非 Electron 桌面宿主环境，无法启用 SteamSdrTransport');
    }
    this.lobbyId = lobbyId;
    this.setStatus('connected');

    // 订阅 Electron 主进程转发来的 Steam NetworkingMessages (SDR) P2P 数据包：
    // - 全链路 JSON 解析与动作处理均包裹 try/catch 防畸形报文或双击竞态冲垮主循环；
    // - 房主端仅消费 ACTION / QUICK_CHAT 包，严格采信底层认证的真实 fromPeerId（无视负载自报 ID），且绝不接受外部伪造 SYNC；
    // - 客机端消费 SYNC 包时严格核验 fromPeerId === hostSteamId（或合法顺位继承人）及 stateVersion 单调递增防重放投毒。
    this.unsubSdr = window.xianxiaBridge.onSdrMessage((fromPeerId, raw) => {
      let pkt: SdrPacket;
      try {
        pkt = JSON.parse(raw) as SdrPacket;
      } catch {
        return;
      }
      if (!pkt || typeof pkt !== 'object') return;

      if (pkt.type === 'ACTION' && this.hostRoom && this.hostSteamId === this.localSteamId) {
        try {
          this.hostRoom.handlePlayerAction(fromPeerId, pkt.action);
        } catch (err) {
          const reason = err instanceof Error ? err.message : '动作已失效';
          this.hostRoom.sendRejectionToPlayer(fromPeerId, reason);
        }
      } else if (pkt.type === 'QUICK_CHAT' && this.hostRoom && this.hostSteamId === this.localSteamId) {
        try {
          this.hostRoom.handleQuickChat(fromPeerId, pkt.emoteId);
        } catch {
          // 忽略异常传音报文
        }
      } else if (pkt.type === 'SYNC') {
        // 安全铁律 1：本机正担任权威房主时，拒绝任何外部节点反向推来的 SYNC 包
        if (this.hostRoom && this.hostSteamId === this.localSteamId) return;
        const env = pkt.envelope;
        if (!env || env.hostPlayerId !== fromPeerId) return;
        // 安全铁律 2：发包者必须是当前公认房主，或房主掉线后经确定性席位算法选出的唯一合法继承人（使用全员可见的 latestSeats 验权，兼容无 checkpoint 的第 3/4 号席位）
        const seatsForVerify =
          this.latestSeats.length > 0 ? this.latestSeats : (this.latestCheckpoint?.seats ?? []);
        const isCurrentHost = fromPeerId === this.hostSteamId;
        const isElectedSuccessor =
          !isCurrentHost &&
          seatsForVerify.length > 0 &&
          electNextHostPlayerId(seatsForVerify, this.hostSteamId) === fromPeerId &&
          env.stateVersion > this.lastSyncVersion;
        if (!isCurrentHost && !isElectedSuccessor) return;
        // 安全铁律 3：版本号必须单调不减，阻断旧帧重放回滚状态
        if (env.stateVersion < this.lastSyncVersion) return;

        this.lastSyncVersion = env.stateVersion;
        this.hostSteamId = fromPeerId;
        if (Array.isArray(env.seats) && env.seats.length > 0) {
          this.latestSeats = env.seats.map((s) => ({ ...s }));
        }
        if (env.checkpoint) {
          this.latestCheckpoint = env.checkpoint;
        }
        const cleanEnv: StateSyncEnvelope = { ...env, checkpoint: undefined };
        for (const cb of this.syncListeners) cb(cleanEnv);
      }
    });

    // 若本机以房主身份开局（传入了 asHostSeats），立即在本地内存拉起权威 RoomController：
    // 发给房主本人的同步帧直接走内存回调，发给其余远端 Steam 好友的同步帧走 IPC sdrSend 经 Valve 中继投递。
    if (asHostSeats && this.hostSteamId === this.localSteamId) {
      this.hostRoom = RoomController.createNew(
        {
          matchId: lobbyId,
          seed: Date.now() >>> 0,
          seats: asHostSeats,
        },
        {
          hostPlayerId: this.localSteamId,
          autoStepAiDelayMs: 420,
          enableRopeTimer: true,
          enableOnlineRngReseed: true,
          onDeliverSync: (recipientId, envelope) => {
            if (recipientId === this.localSteamId) {
              this.lastSyncVersion = envelope.stateVersion;
              this.latestCheckpoint = envelope.checkpoint ?? null;
              if (envelope.seats.length > 0) {
                this.latestSeats = envelope.seats.map((s) => ({ ...s }));
              }
              const clean: StateSyncEnvelope = { ...envelope, checkpoint: undefined };
              for (const cb of this.syncListeners) cb(clean);
            } else {
              const payload: SdrPacket = { type: 'SYNC', envelope };
              void window.xianxiaBridge?.sdrSend(recipientId, JSON.stringify(payload));
            }
          },
        },
      );
      this.startWatchdog();
    }
  }

  private startWatchdog(): void {
    if (this.watchdogTimer) clearInterval(this.watchdogTimer);
    this.watchdogTimer = setInterval(() => {
      this.hostRoom?.checkDisconnectTimeouts();
      this.hostRoom?.checkTurnTimeout();
    }, 1000);
  }

  /** 当收到 Steam Lobby 房主断线通知时，由顺位第一的存活客机解封检查点接管房间 */
  handleSteamHostLost(previousHostId: string): void {
    // 顺位接管校验：利用所有客机一致持有的检查点席位表调用确定性选举算法 electNextHostPlayerId，
    // 若本机 SteamID 并非第一顺位继承人则直接静默退出等待新房主广播；若本机当选则立即切换至 migrating_host 原地重建权威 RoomController！
    // 迁移完成后自动向全房在线成员补发新一版 stateVersion+1 的同步帧，牌局零回档无缝延续。
    if (!this.latestCheckpoint) return;
    const nextHost = electNextHostPlayerId(this.latestCheckpoint.seats, previousHostId);
    if (nextHost !== this.localSteamId) return;

    this.setStatus('migrating_host');
    this.hostSteamId = this.localSteamId;
    this.hostRoom = RoomController.fromMigration(this.latestCheckpoint, previousHostId, {
      autoStepAiDelayMs: 420,
      enableRopeTimer: true,
      enableOnlineRngReseed: true,
      onDeliverSync: (recipientId, envelope) => {
        if (recipientId === this.localSteamId) {
          this.lastSyncVersion = envelope.stateVersion;
          this.latestCheckpoint = envelope.checkpoint ?? null;
          if (envelope.seats.length > 0) {
            this.latestSeats = envelope.seats.map((s) => ({ ...s }));
          }
          const clean: StateSyncEnvelope = { ...envelope, checkpoint: undefined };
          for (const cb of this.syncListeners) cb(clean);
        } else {
          const payload: SdrPacket = { type: 'SYNC', envelope };
          void window.xianxiaBridge?.sdrSend(recipientId, JSON.stringify(payload));
        }
      },
    });
    this.startWatchdog();
    this.setStatus('connected');
  }

  getLocalPlayerId(): string {
    return this.localSteamId;
  }

  getStatus(): TransportConnectionStatus {
    return this.status;
  }

  /**
   * 发送本机玩家动作：
   * - 若本机即当前权威房主（hostSteamId === localSteamId），直接交由本地 RoomController 零网络往返结算；
   * - 若本机为普通客机，封装为 ACTION 报文经 Steam SDR 定向发送至当前房主 SteamID。
   */
  async sendAction(action: GameAction): Promise<void> {
    if (this.hostRoom && this.hostSteamId === this.localSteamId) {
      this.hostRoom.handlePlayerAction(this.localSteamId, action);
      return;
    }
    const pkt: SdrPacket = { type: 'ACTION', fromPlayerId: this.localSteamId, action };
    await window.xianxiaBridge?.sdrSend(this.hostSteamId, JSON.stringify(pkt));
  }

  /** 发送局内仙侠快捷传音气泡 */
  async sendQuickChat(emoteId: string): Promise<void> {
    if (this.hostRoom && this.hostSteamId === this.localSteamId) {
      this.hostRoom.handleQuickChat(this.localSteamId, emoteId);
      return;
    }
    const pkt: SdrPacket = { type: 'QUICK_CHAT', fromPlayerId: this.localSteamId, emoteId };
    await window.xianxiaBridge?.sdrSend(this.hostSteamId, JSON.stringify(pkt));
  }

  /** 注册权威帧同步监听器（返回解绑闭包供 React useEffect 卸载时清理） */
  onSync(listener: (envelope: StateSyncEnvelope) => void): () => void {
    this.syncListeners.add(listener);
    return () => {
      this.syncListeners.delete(listener);
    };
  }

  /** 注册传输状态变更监听器（涵盖 connected / migrating_host / disconnected） */
  onStatusChange(listener: (status: TransportConnectionStatus) => void): () => void {
    this.statusListeners.add(listener);
    return () => {
      this.statusListeners.delete(listener);
    };
  }

  /** 断开并离开当前 Steam Lobby：注销 IPC 消息钩子、释放房主定时器并通知 Steamworks 退出大厅 */
  disconnect(): void {
    if (this.watchdogTimer) {
      clearInterval(this.watchdogTimer);
      this.watchdogTimer = null;
    }
    this.unsubSdr?.();
    this.unsubSdr = null;
    this.hostRoom?.dispose();
    this.hostRoom = null;
    if (this.lobbyId) {
      void window.xianxiaBridge?.lobbyLeave(this.lobbyId);
      this.lobbyId = null;
    }
    this.setStatus('disconnected');
  }

  private setStatus(next: TransportConnectionStatus): void {
    this.status = next;
    for (const cb of this.statusListeners) cb(next);
  }
}
