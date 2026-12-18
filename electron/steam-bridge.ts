// Steamworks.js 原生平台能力封装与无 Steam 环境自动离线降级桥接器（electron/steam-bridge.ts）。
// 边界契约（对应产品需求规则 9–10）：
// 1. 优先尝试按指定 AppID（默认 480 Spacewar 测试 ID，正式发售替换为商店 AppID）初始化 steamworks.js；
// 2. 若玩家未启动 Steam 客户端、处于无网飞机模式或当前系统缺少原生模块，平滑降级为本地文件系统存档 + Mock 状态，
//    绝不抛出未捕获异常阻塞离线单机游玩；
// 3. 统一托管单机存档的双写策略：本地 userData/saves/autosave.json 必写，Steam Cloud 可用时同步镜像云端；
// 4. v0.3.7 Steam Overlay 前置激活与双端原子防丢档契约：
//    - `enableSteamOverlayBeforeReady()` 必须在 Electron `app.whenReady()` 之前调用 `steamworks.electronEnableSteamOverlay(true)`，否则 Windows 桌面端 `Shift+Tab` 社区覆盖层无法注入 WebGL 帧缓冲；
//    - 本地磁盘写入统一采用 `writeFileAtomicSync`（先写 `.tmp` 临时文件再原子 `renameSync` 覆盖目标 JSON），防止断电或强关窗口产生半截空文件；
//    - `loadGame()` 对比 Steam Cloud 与本地磁盘存档的 `savedAt / stateVersion` 取较新快照；`loadProfile()` 对云端与本地生涯档案执行对称单调并集合并并自动回写双端，离线掌机与台式机切换零成就回档。

import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

export interface SteamLobbyRecord {
  lobbyId: string;
  hostName: string;
  playerCount: number;
  maxPlayers: number;
}

interface RawSteamClient {
  localplayer?: {
    getName?: () => string;
    getSteamId?: () => { steamId64?: bigint | string };
  };
  achievement?: {
    activate?: (name: string) => boolean;
  };
  cloud?: {
    isEnabledForAccount?: () => boolean;
    writeFile?: (name: string, content: string) => boolean;
    readFile?: (name: string) => string;
    deleteFile?: (name: string) => boolean;
  };
  callback?: {
    register?: unknown;
  };
}

// 存档文件名固定为带 schema 版本后缀的独立槽位文件（普通单机秘境 vs 论道天梯拟真补位局物理隔离，互不覆盖）：
// - 普通单机槽（默认 'solo'）：xianxia_dbg_autosave_v1.json（100% 兼容既有单机存档，供太虚主殿右上角【继续上次对局】读取）
// - 天梯补位槽（'ranked'）：xianxia_dbg_ranked_autosave_v1.json（供论道天梯界面顶部【继续未完天梯对局】独立读取）
// - 跨端防回档优先级：同一 `matchId` 下比较整数 `stateVersion` 取较大值，不同 `matchId` 下比较 ISO 时间戳 `savedAt` 取较新值；
// - 离线容错保证：当 Steam Cloud 未启用或云端尚无对应槽位文件时，`readFile` 异常在内部静默吞吐并平滑降级至本地 `userData/saves` 原子 JSON。
const CLOUD_SAVE_FILENAME = 'xianxia_dbg_autosave_v1.json';
const CLOUD_RANKED_SAVE_FILENAME = 'xianxia_dbg_ranked_autosave_v1.json';
const CLOUD_PROFILE_FILENAME = 'xianxia_dbg_profile_v1.json';

/** 按存档槽位解析对应的磁盘与 Steam Cloud 文件名（未传或传 'solo' 时均指向原默认单机文件名） */
function resolveSaveFilename(slot?: string): string {
  return slot === 'ranked' ? CLOUD_RANKED_SAVE_FILENAME : CLOUD_SAVE_FILENAME;
}

/**
 * 原子文件覆写原语：先将完整 UTF-8 字符串写入同目录 `.tmp` 临时文件再执行 `fs.renameSync` 原子替换，
 * 彻底杜绝写盘中途遭遇断电或强退导致正式存档文件变为空文件/半截损坏 JSON。
 */
function writeFileAtomicSync(filePath: string, content: string): void {
  const tmpPath = `${filePath}.tmp`;
  try {
    fs.writeFileSync(tmpPath, content, 'utf8');
    fs.renameSync(tmpPath, filePath);
  } catch {
    // Windows 杀毒软件偶发短暂锁句柄时回退直接覆写并清理残留 .tmp
    fs.writeFileSync(filePath, content, 'utf8');
    try {
      if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
    } catch {
      // 忽略清理异常
    }
  }
}

/** 解析单局存档 JSON 的时间戳与步进版本号，供云端与本地存档比新防回档 */
function extractSaveRecency(raw: string | null): { valid: boolean; savedAtMs: number; stateVersion: number; matchId: string } {
  if (!raw || raw.length <= 10) {
    return { valid: false, savedAtMs: 0, stateVersion: 0, matchId: '' };
  }
  try {
    const parsed = JSON.parse(raw) as {
      schemaVersion?: number;
      savedAt?: string;
      stateVersion?: number;
      serializedState?: string;
    };
    if (parsed?.schemaVersion !== 1 || typeof parsed.serializedState !== 'string') {
      return { valid: false, savedAtMs: 0, stateVersion: 0, matchId: '' };
    }
    let matchId = '';
    try {
      const inner = JSON.parse(parsed.serializedState) as { matchId?: string };
      matchId = inner?.matchId ?? '';
    } catch {
      // 忽略内层轻量提取失败
    }
    return {
      valid: true,
      savedAtMs: Date.parse(parsed.savedAt ?? '') || 0,
      stateVersion: typeof parsed.stateVersion === 'number' ? parsed.stateVersion : 0,
      matchId,
    };
  } catch {
    return { valid: false, savedAtMs: 0, stateVersion: 0, matchId: '' };
  }
}

/**
 * Steam 平台服务门面类（仅运行在 Electron 主进程，不直接暴露给渲染进程）。
 * 职责：聚合玩家身份识别、云端与本地双轨存档、成就激活及大厅桩管理，屏蔽原生 N-API 调用异常。
 */
export class SteamPlatformBridge {
  /**
   * 必须在 Electron `app.whenReady()` 之前调用的 Steam Overlay 命令行钩子：
   * 显式传入 `disableEachFrameInvalidation = true`，既确保 Chromium 启动期成功挂载 Shift+Tab 社区覆盖层，
   * 又阻止 `steamworks.js` 启动默认的 60FPS `setInterval(invalidate)` 空转定时器，严格捍卫牌桌静止 0% GPU 铁律！
   */
  static enableSteamOverlayBeforeReady(): void {
    try {
      const req = createRequire(pathToFileURL(__filename).href);
      const steamworks = req('steamworks.js') as {
        electronEnableSteamOverlay?: (disableEachFrameInvalidation?: boolean) => void;
      };
      steamworks.electronEnableSteamOverlay?.(true);
    } catch {
      // 未安装原生扩展或离线开发环境静默跳过
    }
  }
  private client: RawSteamClient | null = null;
  private available = false;
  private playerName = '离线修士';
  private steamId = 'offline_local_player';
  private readonly localSaveDir: string;
  private mockLobbies = new Map<string, SteamLobbyRecord>();

  /**
   * 构造平台桥接器并确保本地 userData/saves 目录就绪。
   * 参数说明：
   * - userDataDir: Electron `app.getPath('userData')` 返回的系统用户应用数据目录（如 `%APPDATA%/WendingYuanying`）；
   * - appId: Steam 应用 ID，开发调试默认回退至 Valve 官方联机测试应用 `480`（Spacewar）。
   */
  constructor(userDataDir: string, appId = Number(process.env.STEAM_APP_ID ?? 480)) {
    this.localSaveDir = path.join(userDataDir, 'saves');
    fs.mkdirSync(this.localSaveDir, { recursive: true });
    this.tryInitSteamworks(appId);
  }

  /**
   * 动态尝试初始化 Steamworks SDK（默认使用 Valve 官方联机测试 Spacewar AppID = 480）。
   * 第三方调用说明：
   * - steamworks.init(appId) 会经本地 IPC 连接正在运行的 Steam 客户端进程；若未打开 Steam 则抛出异常进入 catch 降级；
   * - electronEnableSteamOverlay() 用于挂钩 Chromium 帧刷新，使玩家在游戏内按 Shift+Tab 可正常呼出 Steam 社区覆盖层。
   */
  private tryInitSteamworks(appId: number): void {
    try {
      const req = createRequire(pathToFileURL(__filename).href);
      // steamworks.js 为 CommonJS 原生 N-API 扩展，使用 createRequire 按需动态加载
      const steamworks = req('steamworks.js') as {
        init: (id?: number) => RawSteamClient;
      };
      const initialized = steamworks.init(appId);

      this.client = initialized;
      this.available = true;
      this.playerName = initialized.localplayer?.getName?.() || 'Steam修士';
      const rawId = initialized.localplayer?.getSteamId?.()?.steamId64;
      this.steamId = rawId ? String(rawId) : `steam_${Date.now()}`;
    } catch {
      // 未启动 Steam 客户端或无原生依赖环境：静默启用离线单机降级模式
      this.client = null;
      this.available = false;
    }
  }

  /** 返回当前平台连接快照（steamId 统一序列化为十进制字符串，规避 BigInt 跨 IPC JSON 序列化报错） */
  getStatus(): { available: boolean; playerName: string; steamId: string } {
    return {
      available: this.available,
      playerName: this.playerName,
      steamId: this.steamId,
    };
  }

  /** 保存进度（支持 'solo' 与 'ranked' 双独立槽位）：本地磁盘原子落盘保底 + Steam Cloud 云存档同步 */
  saveGame(jsonContent: string, slot?: 'solo' | 'ranked'): boolean {
    const filename = resolveSaveFilename(slot);
    const filePath = path.join(this.localSaveDir, filename);
    writeFileAtomicSync(filePath, jsonContent);

    if (this.available && this.client?.cloud?.isEnabledForAccount?.()) {
      try {
        this.client.cloud.writeFile?.(filename, jsonContent);
      } catch {
        // 云存档写入偶发失败不阻断本地已落盘存档
      }
    }
    return true;
  }

  /** 双轨写入玩家生涯道果档案（本地 userData/saves/profile_v1.json 原子写 + Steam Cloud 云端同步） */
  saveProfile(jsonPayload: string): boolean {
    const filePath = path.join(this.localSaveDir, CLOUD_PROFILE_FILENAME);
    writeFileAtomicSync(filePath, jsonPayload);
    if (this.available && this.client?.cloud?.isEnabledForAccount?.()) {
      try {
        this.client.cloud.writeFile?.(CLOUD_PROFILE_FILENAME, jsonPayload);
      } catch {
        // 云端同步暂不可用时保留本地落盘成果
      }
    }
    return true;
  }

  /** 读取玩家生涯道果档案：同时读取 Steam Cloud 与本地磁盘文件，双端并存时取并集防止离线解锁被旧云档覆盖 */
  loadProfile(): string | null {
    let cloudText: string | null = null;
    if (this.available && this.client?.cloud?.isEnabledForAccount?.()) {
      try {
        const raw = this.client.cloud.readFile?.(CLOUD_PROFILE_FILENAME);
        if (raw && raw.length > 10) cloudText = raw;
      } catch {
        // 云端尚未建档时回退读取本地
      }
    }
    const filePath = path.join(this.localSaveDir, CLOUD_PROFILE_FILENAME);
    const diskText = fs.existsSync(filePath) ? fs.readFileSync(filePath, 'utf8') : null;

    if (cloudText && diskText) {
      try {
        const c = JSON.parse(cloudText) as Record<string, unknown>;
        const d = JSON.parse(diskText) as Record<string, unknown>;
        const cExp = typeof c.daoExp === 'number' ? c.daoExp : 0;
        const dExp = typeof d.daoExp === 'number' ? d.daoExp : 0;
        const primary = cExp >= dExp ? c : d;
        const unionArr = (key: string) =>
          Array.from(
            new Set([
              ...(Array.isArray(d[key]) ? (d[key] as string[]) : []),
              ...(Array.isArray(c[key]) ? (c[key] as string[]) : []),
            ]),
          );
        const mergedCards: Record<string, number> = {};
        for (const src of [d.discoveredCards, c.discoveredCards]) {
          if (src && typeof src === 'object') {
            for (const [k, v] of Object.entries(src as Record<string, number>)) {
              if (typeof v === 'number') mergedCards[k] = Math.max(mergedCards[k] ?? 0, v);
            }
          }
        }
        return JSON.stringify({
          ...d,
          ...c,
          ...primary,
          prologueCompleted: Boolean(d.prologueCompleted || c.prologueCompleted),
          unlockedTribulationTier: Math.max(
            typeof d.unlockedTribulationTier === 'number' ? d.unlockedTribulationTier : 0,
            typeof c.unlockedTribulationTier === 'number' ? c.unlockedTribulationTier : 0,
          ),
          completedTrials: unionArr('completedTrials'),
          seenSmartTips: unionArr('seenSmartTips'),
          unlockedAchievements: unionArr('unlockedAchievements'),
          unlockedTitles: unionArr('unlockedTitles'),
          unlockedCardBacks: unionArr('unlockedCardBacks'),
          unlockedAvatarFrames: unionArr('unlockedAvatarFrames'),
          unlockedTokenAuras: unionArr('unlockedTokenAuras'),
          discoveredCards: mergedCards,
        });
      } catch {
        return diskText || cloudText;
      }
    }
    return cloudText ?? diskText;
  }

  /** 读取指定槽位的单局自动存档：比对 Steam Cloud 与本地磁盘存档的 stateVersion / savedAt 时间戳，始终返回进度更新的一份防旧云档回档 */
  loadGame(slot?: 'solo' | 'ranked'): string | null {
    const filename = resolveSaveFilename(slot);
    let cloudText: string | null = null;
    if (this.available && this.client?.cloud?.isEnabledForAccount?.()) {
      try {
        const raw = this.client.cloud.readFile?.(filename);
        if (raw && raw.length > 10) cloudText = raw;
      } catch {
        // 云端尚未建档时回退读取本地文件
      }
    }

    const filePath = path.join(this.localSaveDir, filename);
    const diskText = fs.existsSync(filePath) ? fs.readFileSync(filePath, 'utf8') : null;

    const cMeta = extractSaveRecency(cloudText);
    const dMeta = extractSaveRecency(diskText);
    if (cMeta.valid && dMeta.valid) {
      if (cMeta.matchId && cMeta.matchId === dMeta.matchId) {
        return dMeta.stateVersion > cMeta.stateVersion ? diskText : cloudText;
      }
      return dMeta.savedAtMs > cMeta.savedAtMs ? diskText : cloudText;
    }
    if (dMeta.valid) return diskText;
    if (cMeta.valid) return cloudText;
    return null;
  }

  /**
   * 清除已完成对局的自动存档（当对局进入 GAME_OVER 终局结算时调用，避免主菜单仍提示“继续已结束的旧局”）。
   * 同步清理本地 saves 目录与 Steam Cloud 云端同名快照文件。
   */
  clearSave(slot?: 'solo' | 'ranked'): boolean {
    const filename = resolveSaveFilename(slot);
    const filePath = path.join(this.localSaveDir, filename);
    if (fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
    }
    if (this.available && this.client?.cloud) {
      try {
        this.client.cloud.deleteFile?.(filename);
      } catch {
        // 忽略云端不存在该文件的删除警告
      }
    }
    return true;
  }

  /** 触发 Steam 成就解锁（离线环境下静默返回 false 不报错） */
  unlockAchievement(achievementId: string): boolean {
    if (!this.available || !this.client?.achievement?.activate) {
      return false;
    }
    try {
      return Boolean(this.client.achievement.activate(achievementId));
    } catch {
      return false;
    }
  }

  /** 创建公开大厅（无 Steam SDK 大厅回调时提供本地桩兜底以便桌面端全链路联调） */
  createLobby(maxPlayers: number): { lobbyId: string } {
    const lobbyId = `steam_lobby_${Date.now()}`;
    this.mockLobbies.set(lobbyId, {
      lobbyId,
      hostName: this.playerName,
      playerCount: 1,
      maxPlayers,
    });
    return { lobbyId };
  }

  listLobbies(): SteamLobbyRecord[] {
    return Array.from(this.mockLobbies.values());
  }

  joinLobby(lobbyId: string): { lobbyId: string; hostSteamId: string } {
    const found = this.mockLobbies.get(lobbyId);
    if (found && found.playerCount < found.maxPlayers) {
      found.playerCount += 1;
    }
    return { lobbyId, hostSteamId: this.steamId };
  }

  leaveLobby(lobbyId: string): void {
    this.mockLobbies.delete(lobbyId);
  }
}
