// 联机传输抽象契约（GameTransport）与存档/房主迁移检查点快照结构。
// 之所以提取此接口，是因为系统真实存在 3 套可切换实现：
// 1. LocalTransport（单机直连） 2. DevWsTransport（开发期本地多窗口仿真） 3. SteamSdrTransport（正式版 Steam 中继）。

import type { GameAction } from './actions';
import type { GameEvent } from './events';
import type { AiProfileId, FullGameState, LineageId, PlayerView } from './types';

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

/** 公开大厅列表单条房间摘要 */
export interface PublicLobbySummary {
  lobbyId: string;
  hostName: string;
  playerCount: number;
  maxPlayers: number;
  status: 'waiting' | 'playing';
}

/** 单机本地/Steam Cloud 存档快照结构 */
export interface SaveSnapshot {
  schemaVersion: 1;
  savedAt: string;
  humanPlayerId: string;
  stateVersion: number;
  fullState: FullGameState;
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

/** 权威端向单名客户端推送的帧同步数据包 */
export interface StateSyncEnvelope {
  stateVersion: number;
  view: PlayerView;
  events: GameEvent[];
  seats: RoomSeatInfo[];
  hostPlayerId: string;
  checkpoint?: MigrationCheckpoint;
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
  onSync(listener: (envelope: StateSyncEnvelope) => void): () => void;
  onStatusChange(listener: (status: TransportConnectionStatus) => void): () => void;
  disconnect(): void;
}
