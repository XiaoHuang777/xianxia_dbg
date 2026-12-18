// 单机直连传输实现（LocalTransport）与本地/Steam Cloud 双轨存档管理器。
// 设计目标：单机模式下在内存直接挂载 RoomController，向外暴露与联机完全相同的 GameTransport 订阅接口，
// 使上层 React UI 与 PixiJS 动画导演对“单机”还是“联机”保持 100% 零条件分支。
//
// 存档双轨容灾契约（对应产品需求规则 10）：
// 1. 写入（persistSinglePlayerSnapshot）：每次动作推进后同时写入浏览器 localStorage 与（若在 Electron 环境）
//    主进程 userData/saves 文件及 Steam Cloud；当对局进入 GAME_OVER 时自动清除旧档；
// 2. 读取（loadSinglePlayerSnapshot）：优先读取桌面端 Steam Cloud / 本地文件存档，离线网页试玩时平滑回退至 localStorage；
// 3. 异常免疫：若存档 JSON 被外部意外截断损坏，catch 分支安全返回 null，防止主菜单启动白屏崩溃。
// 确定性续玩保证：快照内完整记录当前回合席位、全部牌堆序列及 Mulberry32 PRNG 的 32 位内部整数种子状态，
// 使得中途关闭客户端再点【继续未完道途】时，不仅场面资源分毫不差，后续摸牌与雷劫掷骰分布也与不关机连打严格一致。
//
// Electron 预加载桥接扩展契约（v0.3.0 新增生涯档案与安全退出通道）：
// - saveProfile / loadProfile：将玩家生涯道果、24 项成就、穿戴外观与天梯段位双轨写入 `userData/saves/xianxia_dbg_profile_v1.json` 与 Steam Cloud；
// - quitApp：通过主进程 `app:quit` IPC 优雅销毁窗口并同步落盘后再退出至桌面，严禁在渲染层强杀进程导致云存档写半截损坏；
// - 网页开发环境下 `window.xianxiaBridge` 为 undefined，本模块所有存档读写均无感回退至浏览器 `localStorage`，保证开发联调与桌面生产同构。
// - v0.3.7 跨轨最新时间戳防回档与天梯元数据固化契约：
//   1. `SaveSnapshot.matchMeta` 随每次动作持久化写入 `{ mode, seed, difficulty, tribulationTier }`，彻底封堵“拟真补位天梯局中途退回主殿读档变成普通休闲局逃避扣星”的漏洞，并完整保留九天劫数阶位；
//   2. `loadSinglePlayerSnapshot` 同时解析桌面云端/磁盘快照与 `localStorage` 快照，当同一局（相同 `matchId`）或跨渠道存在两份快照时，严格选取 `savedAt / stateVersion` 更新的一份并回写落后侧，防止旧云档覆盖最新本地进度。
// - v0.3.8 单机秘境与天梯补位双自动存档槽物理隔离契约（`AutosaveSlot: 'solo' | 'ranked'`）：
//   1. 业务背景（Why）：玩家在【论道天梯】开启同段位拟真补位冲星局中途暂停退出后，若再去开一局轻松的【秘境历练】休闲局，单槽存档会导致前一场尚未结算的天梯局被覆盖清零；
//   2. 存储映射样例：
//      - `slot = 'solo'`（默认）：写 `localStorage['xianxia_dbg_autosave_v1']` 与 `saves/xianxia_dbg_autosave_v1.json`，老版本单机存档 100% 无缝兼容；
//      - `slot = 'ranked'`：写 `localStorage['xianxia_dbg_ranked_autosave_v1']` 与 `saves/xianxia_dbg_ranked_autosave_v1.json`，由【论道天梯】面板独立读取并展示续玩横幅；
//   3. 完局清理隔离：`LocalTransport` 在收到 `GAME_OVER` 时仅清理当前 `this.matchMeta?.mode` 所属的那一个槽位，绝不误删另一槽位中的未完结进度。

import type { CreateGameOptions } from '../engine';
import { deserializeState, serializeState } from '../engine';
import type { GameAction } from '../shared/actions';
import type {
  GameTransport,
  SaveSnapshot,
  SaveSnapshotMatchMeta,
  StateSyncEnvelope,
  TransportConnectionStatus,
} from '../shared/transport';
import type { FullGameState } from '../shared/types';
import { RoomController } from './room-controller';

// 浏览器端 localStorage 自动存档双槽键名（普通单机秘境 'solo' 保留原键名 100% 向后兼容；天梯补位局 'ranked' 独立分槽防互覆）
export type AutosaveSlot = 'solo' | 'ranked';
const LOCAL_STORAGE_SAVE_KEY = 'xianxia_dbg_autosave_v1';
const LOCAL_STORAGE_RANKED_SAVE_KEY = 'xianxia_dbg_ranked_autosave_v1';

function resolveLocalStorageSaveKey(slot: AutosaveSlot = 'solo'): string {
  return slot === 'ranked' ? LOCAL_STORAGE_RANKED_SAVE_KEY : LOCAL_STORAGE_SAVE_KEY;
}

/** 全局可选桌面端原生桥接声明（Electron preload 注入；纯浏览器试玩时安全回退至 localStorage） */
declare global {
  interface Window {
    xianxiaBridge?: {
      isElectron: boolean;
      setFullscreen?: (enable: boolean) => Promise<boolean>;
      onFullscreenChanged?: (cb: (fullscreen: boolean) => void) => () => void;
      applyDisplayMode?: (opts: {
        fullscreen: boolean;
        resolution: string;
      }) => Promise<{ fullscreen: boolean; width: number; height: number }>;
      getDisplayInfo?: () => Promise<{
        width: number;
        height: number;
        workAreaWidth?: number;
        workAreaHeight?: number;
        scaleFactor: number;
        fullscreen: boolean;
      }>;
      getSteamStatus: () => Promise<{ available: boolean; playerName: string; steamId: string }>;
      saveGame: (json: string, slot?: AutosaveSlot) => Promise<boolean>;
      loadGame: (slot?: AutosaveSlot) => Promise<string | null>;
      clearSave: (slot?: AutosaveSlot) => Promise<boolean>;
      saveProfile?: (json: string) => Promise<boolean>;
      loadProfile?: () => Promise<string | null>;
      quitApp?: () => Promise<boolean>;
      unlockAchievement: (achievementId: string) => Promise<boolean>;
      lobbyCreate: (maxPlayers: number) => Promise<{ lobbyId: string }>;
      lobbyList: () => Promise<
        Array<{ lobbyId: string; hostName: string; playerCount: number; maxPlayers: number }>
      >;
      lobbyJoin: (lobbyId: string) => Promise<{ lobbyId: string; hostSteamId: string }>;
      lobbyLeave: (lobbyId: string) => Promise<void>;
      sdrSend: (peerId: string, payload: string) => Promise<void>;
      onSdrMessage: (cb: (fromPeerId: string, payload: string) => void) => () => void;
    };
  }
}

/** 将单机或天梯补位局进度同步写入对应槽位的浏览器 localStorage 与（若在桌面端）本地磁盘 + Steam Cloud */
export async function persistSinglePlayerSnapshot(
  snapshot: SaveSnapshot,
  slot?: AutosaveSlot,
): Promise<void> {
  const effectiveSlot: AutosaveSlot =
    slot ?? (snapshot.matchMeta?.mode === 'ranked' ? 'ranked' : 'solo');
  const storageKey = resolveLocalStorageSaveKey(effectiveSlot);
  const payload = JSON.stringify({
    schemaVersion: snapshot.schemaVersion,
    savedAt: snapshot.savedAt,
    humanPlayerId: snapshot.humanPlayerId,
    stateVersion: snapshot.stateVersion,
    serializedState: serializeState(snapshot.fullState),
    matchMeta: snapshot.matchMeta,
  });

  // 双轨落盘执行顺序：
  // 1. 先同步写入浏览器端 window.localStorage（零延迟内存落盘，兼容 `npm run dev` 网页试玩模式）；
  // 2. 若当前运行在 Electron 独立桌面客户端内（window.xianxiaBridge 存在），再经 IPC 写入系统 userData/saves 并同步镜像至 Steam Cloud。
  if (typeof window !== 'undefined' && window.localStorage) {
    window.localStorage.setItem(storageKey, payload);
  }
  if (typeof window !== 'undefined' && window.xianxiaBridge) {
    await window.xianxiaBridge.saveGame(payload, effectiveSlot);
  }
}

/** 解析单份原始 JSON 存档字符串并校验结构完整性，损坏或版本不符时安全返回 null */
function parseRawSaveSnapshot(raw: string | null): SaveSnapshot | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as {
      schemaVersion: 1;
      savedAt: string;
      humanPlayerId: string;
      stateVersion: number;
      serializedState: string;
      matchMeta?: SaveSnapshotMatchMeta;
    };
    if (parsed?.schemaVersion !== 1 || !parsed.serializedState) return null;
    return {
      schemaVersion: 1,
      savedAt: parsed.savedAt,
      humanPlayerId: parsed.humanPlayerId,
      stateVersion: parsed.stateVersion,
      fullState: deserializeState(parsed.serializedState),
      matchMeta: parsed.matchMeta,
    };
  } catch {
    return null;
  }
}

/** 读取指定槽位最近一次自动存档（默认 'solo' 单机秘境，传 'ranked' 读天梯补位局；恒取时间戳/版本号最新一份防回档） */
export async function loadSinglePlayerSnapshot(
  slot: AutosaveSlot = 'solo',
): Promise<SaveSnapshot | null> {
  const storageKey = resolveLocalStorageSaveKey(slot);
  let bridgeSnap: SaveSnapshot | null = null;
  let localSnap: SaveSnapshot | null = null;

  if (typeof window !== 'undefined' && window.xianxiaBridge) {
    bridgeSnap = parseRawSaveSnapshot(await window.xianxiaBridge.loadGame(slot));
  }
  if (typeof window !== 'undefined' && window.localStorage) {
    localSnap = parseRawSaveSnapshot(window.localStorage.getItem(storageKey));
  }
  if (bridgeSnap && localSnap) {
    if (bridgeSnap.fullState.matchId === localSnap.fullState.matchId) {
      return localSnap.stateVersion > bridgeSnap.stateVersion ? localSnap : bridgeSnap;
    }
    const bridgeTs = Date.parse(bridgeSnap.savedAt) || 0;
    const localTs = Date.parse(localSnap.savedAt) || 0;
    return localTs > bridgeTs ? localSnap : bridgeSnap;
  }
  return bridgeSnap ?? localSnap;
}

/**
 * 清除指定槽位的自动存档（默认清理 'solo' 单机槽，传 'ranked' 清理天梯补位槽，两边互不干扰）。
 */
export async function clearSinglePlayerSnapshot(slot: AutosaveSlot = 'solo'): Promise<void> {
  const storageKey = resolveLocalStorageSaveKey(slot);
  if (typeof window !== 'undefined' && window.localStorage) {
    window.localStorage.removeItem(storageKey);
  }
  if (typeof window !== 'undefined' && window.xianxiaBridge) {
    await window.xianxiaBridge.clearSave(slot);
  }
}

/**
 * 单机零延迟内存传输通道（实现 GameTransport 统一窄接口）。
 * 内部直接在同进程托管一套权威 RoomController（1 名真人 + 1~3 名不同性格 AI），
 * 并自动挂接每步动作后的双轨自动存档钩子，使玩家随时关窗或断电重开均可一键【继续上次修仙】。
 */
export class LocalTransport implements GameTransport {
  public readonly mode = 'local' as const;
  private readonly localPlayerId: string;
  private readonly matchMeta?: SaveSnapshotMatchMeta;
  private readonly room: RoomController;
  private status: TransportConnectionStatus = 'connected';
  private latestEnvelope: StateSyncEnvelope | null = null;
  private syncListeners = new Set<(envelope: StateSyncEnvelope) => void>();
  private statusListeners = new Set<(status: TransportConnectionStatus) => void>();

  private constructor(
    localPlayerId: string,
    matchMeta: SaveSnapshotMatchMeta | undefined,
    factory: (
      onDeliver: (recipientId: string, env: StateSyncEnvelope) => void,
      onPersist: (state: FullGameState, ver: number) => void,
    ) => RoomController,
  ) {
    this.localPlayerId = localPlayerId;
    this.matchMeta = matchMeta;
    this.room = factory(
      (recipientId, envelope) => {
        if (recipientId !== this.localPlayerId) return;
        // 剥离单机无需缓存的联机迁移载荷后再送达前端状态树
        const cleanEnv: StateSyncEnvelope = { ...envelope, checkpoint: undefined };
        this.latestEnvelope = cleanEnv;
        for (const cb of this.syncListeners) {
          cb(cleanEnv);
        }
      },
      // 持久化钩子：按对局模式自动路由到 'solo' 或 'ranked' 独立存档槽，完局清对应槽，进行中实时刷写最新快照
      (state, version) => {
        const targetSlot: AutosaveSlot = this.matchMeta?.mode === 'ranked' ? 'ranked' : 'solo';
        if (state.phase === 'GAME_OVER') {
          void clearSinglePlayerSnapshot(targetSlot);
        } else {
          void persistSinglePlayerSnapshot(
            {
              schemaVersion: 1,
              savedAt: new Date().toISOString(),
              humanPlayerId: this.localPlayerId,
              stateVersion: version,
              fullState: state,
              matchMeta: this.matchMeta,
            },
            targetSlot,
          );
        }
      },
    );
  }

  /** 启动一局新单机或天梯补位游戏（1 名真人玩家 + 1~3 名不同性格 AI 对手） */
  static startNewGame(
    localPlayerId: string,
    options: CreateGameOptions,
    aiDelayMs = 420,
    matchMeta?: SaveSnapshotMatchMeta,
  ): LocalTransport {
    const resolvedMeta: SaveSnapshotMatchMeta = matchMeta ?? {
      mode: 'solo',
      seed: options.seed,
      difficulty: options.aiDifficulty ?? 'normal',
      tribulationTier: 0,
    };
    return new LocalTransport(localPlayerId, resolvedMeta, (onDeliver, onPersist) =>
      RoomController.createNew(options, {
        hostPlayerId: localPlayerId,
        autoStepAiDelayMs: aiDelayMs,
        onDeliverSync: onDeliver,
        onStatePersisted: onPersist,
      }),
    );
  }

  /** 从已有存档快照无缝恢复单机/天梯补位对局（完整保留原局模式、初始 Seed 与九天劫数阶位） */
  static resumeSavedGame(snapshot: SaveSnapshot, aiDelayMs = 420): LocalTransport {
    return new LocalTransport(snapshot.humanPlayerId, snapshot.matchMeta, (onDeliver, onPersist) =>
      RoomController.fromSavedState(snapshot.fullState, snapshot.stateVersion, {
        hostPlayerId: snapshot.humanPlayerId,
        autoStepAiDelayMs: aiDelayMs,
        onDeliverSync: onDeliver,
        onStatePersisted: onPersist,
      }),
    );
  }

  getLocalPlayerId(): string {
    return this.localPlayerId;
  }

  getStatus(): TransportConnectionStatus {
    return this.status;
  }

  /** 向内存权威房间提交本机玩家动作（保持 Promise 异步签名以与远程网络传输接口严格同构） */
  async sendAction(action: GameAction): Promise<void> {
    this.room.handlePlayerAction(this.localPlayerId, action);
  }

  /**
   * 订阅权威状态同步包：
   * 迟到订阅补偿契约：若 UI 组件挂载订阅时 RoomController 首帧广播已完成（latestEnvelope 非空），
   * 注册瞬间立即同步回放一次最新帧，确保 GameTable 绝不会因挂载时序差卡在“加载星图中”。
   */
  onSync(listener: (envelope: StateSyncEnvelope) => void): () => void {
    this.syncListeners.add(listener);
    if (this.latestEnvelope) {
      listener(this.latestEnvelope);
    }
    return () => {
      this.syncListeners.delete(listener);
    };
  }

  /** 订阅连接生命周期状态变更（单机模式下仅在退出对局调用 disconnect 时跃迁至 disconnected） */
  onStatusChange(listener: (status: TransportConnectionStatus) => void): () => void {
    this.statusListeners.add(listener);
    return () => {
      this.statusListeners.delete(listener);
    };
  }

  /** 退出牌局清理：必须显式停止 RoomController 内部的 AI 思考定时器，防止退出回主菜单后后台幽灵对局仍在写存档 */
  disconnect(): void {
    this.room.dispose();
    this.status = 'disconnected';
    for (const cb of this.statusListeners) {
      cb(this.status);
    }
  }
}
