// 联机传输抽象契约（GameTransport）与存档/房主迁移检查点快照结构。
// 之所以提取此接口，是因为系统真实存在 3 套可切换实现：
// 1. LocalTransport（单机直连与教学残局） 2. DevWsTransport（开发期本地多窗口仿真） 3. SteamSdrTransport（正式版 Steam 中继）。
// v0.3.0 联机体验扩展：
// - PublicLobbySummary 新增 `hasPasscode`（4 位数字密令房锁标）与 `isRanked`（论道天梯分池标记，隔离普通大厅与天梯队列）；
// - StateSyncEnvelope 新增 `turnDeadlineMs`（75s 主回合 / 15s 中断防烧绳截止毫秒时间戳）与 `quickChat`（3s 限流仙侠快捷传音事件）。

import type { GameAction } from './actions';
import type { GameEvent } from './events';
import type {
  AiDifficulty,
  AiProfileId,
  FullGameState,
  LineageId,
  PlayerView,
} from './types';

/** 房间席位公开信息（用于大厅准备室与局内掉线/AI 托管状态指示） */
export interface RoomSeatInfo {
  seatIndex: number;
  playerId: string;
  name: string;
  lineageId: LineageId;
  isBot: boolean;
  botProfile: AiProfileId;
  connected: boolean;
  /** 当真人客机掉线超过 30 秒时置为 true，由房主 AI 临时接管出牌，重连后恢复 false */
  aiTakeover: boolean;
}

/** 公开大厅列表单条房间摘要（hasPasscode=true 表示需输入 4 位数字房间密令方可加入） */
export interface PublicLobbySummary {
  lobbyId: string;
  hostName: string;
  playerCount: number;
  maxPlayers: number;
  status: 'waiting' | 'playing';
  hasPasscode?: boolean;
  isRanked?: boolean;
}

/** 单机/天梯补位本地与 Steam Cloud 存档快照结构（附带可选 matchMeta 防止续玩丢失初始种子、劫数阶与天梯模式标记） */
export interface SaveSnapshotMatchMeta {
  mode: 'solo' | 'ranked';
  seed: number;
  difficulty: AiDifficulty;
  tribulationTier: number;
}

export interface SaveSnapshot {
  schemaVersion: 1;
  savedAt: string;
  humanPlayerId: string;
  stateVersion: number;
  fullState: FullGameState;
  matchMeta?: SaveSnapshotMatchMeta;
}

/**
 * 联机房主迁移（Host Migration）检查点载荷：
 * 房主每步结算后随状态版本号下发不透明恢复包（encodedState），
 * 普通客机正常对局时绝不解析它；仅当房主掉线、顺位客机晋升为新房主时用于无损恢复权威房间。
 */
export interface MigrationCheckpoint {
  matchId: string;
  stateVersion: number;
  seats: RoomSeatInfo[];
  encodedState: string;
}

/** 权威端向单名客户端推送的帧同步数据包（含可选联机回合截止时间戳与快捷传音事件） */
export interface StateSyncEnvelope {
  stateVersion: number;
  view: PlayerView;
  events: GameEvent[];
  seats: RoomSeatInfo[];
  hostPlayerId: string;
  checkpoint?: MigrationCheckpoint;
  turnDeadlineMs?: number;
  quickChat?: {
    playerId: string;
    emoteId: string;
    sentAt: number;
  };
  /** 当客机因网络竞态重复发包或提交过期动作被权威房间拒绝时，定向回传非致命提示而不中断连接 */
  actionRejected?: {
    playerId: string;
    reason: string;
    atMs: number;
  };
}

export type TransportConnectionStatus =
  | 'disconnected'
  | 'connecting'
  | 'connected'
  | 'migrating_host';

/** 前端 UI 唯一依赖的会话传输窄接口，使 UI 代码对单机或联机保持 100% 零分支 */
export interface GameTransport {
  readonly mode: 'local' | 'dev-ws' | 'steam-sdr';
  getLocalPlayerId(): string;
  getStatus(): TransportConnectionStatus;
  sendAction(action: GameAction): Promise<void>;
  sendQuickChat?(emoteId: string): Promise<void>;
  onSync(listener: (envelope: StateSyncEnvelope) => void): () => void;
  onStatusChange(listener: (status: TransportConnectionStatus) => void): () => void;
  disconnect(): void;
}
