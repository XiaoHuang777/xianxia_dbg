// Steamworks.js 原生平台能力封装与无 Steam 环境自动离线降级桥接器（electron/steam-bridge.ts）。
// 边界契约（对应产品需求规则 9–10）：
// 1. 优先尝试按指定 AppID（默认 480 Spacewar 测试 ID，正式发售替换为商店 AppID）初始化 steamworks.js；
// 2. 若玩家未启动 Steam 客户端、处于无网飞机模式或当前系统缺少原生模块，平滑降级为本地文件系统存档 + Mock 状态，
//    绝不抛出未捕获异常阻塞离线单机游玩；
// 3. 统一托管单机存档的双写策略：本地 userData/saves/autosave.json 必写，Steam Cloud 可用时同步镜像云端。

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

// 存档文件名固定为带 schema 版本后缀的单文件，便于后续大版本升级存档结构时按文件名平滑迁移。
// 双轨存储映射示例：
// - 本地必写路径：%APPDATA%/WendingYuanying/saves/xianxia_dbg_autosave_v1.json
// - Steam Cloud 镜像键名：steamClient.cloud.writeFile('xianxia_dbg_autosave_v1.json', jsonPayload)
const CLOUD_SAVE_FILENAME = 'xianxia_dbg_autosave_v1.json';
const CLOUD_PROFILE_FILENAME = 'xianxia_dbg_profile_v1.json';

/**
 * Steam 平台服务门面类（仅运行在 Electron 主进程，不直接暴露给渲染进程）。
 * 职责：聚合玩家身份识别、云端与本地双轨存档、成就激活及大厅桩管理，屏蔽原生 N-API 调用异常。
 */
export class SteamPlatformBridge {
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
        electronEnableSteamOverlay?: () => void;
      };
      const initialized = steamworks.init(appId);
      steamworks.electronEnableSteamOverlay?.();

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

  /** 保存进度：本地磁盘落盘保底 + Steam Cloud 云存档同步 */
  saveGame(jsonContent: string): boolean {
    const filePath = path.join(this.localSaveDir, CLOUD_SAVE_FILENAME);
    fs.writeFileSync(filePath, jsonContent, 'utf8');

    if (this.available && this.client?.cloud?.isEnabledForAccount?.()) {
      try {
        this.client.cloud.writeFile?.(CLOUD_SAVE_FILENAME, jsonContent);
      } catch {
        // 云存档写入偶发失败不阻断本地已落盘存档
      }
    }
    return true;
  }

  /** 双轨写入玩家生涯道果档案（本地 userData/saves/profile_v1.json + Steam Cloud 云端同步） */
  saveProfile(jsonPayload: string): boolean {
    const filePath = path.join(this.localSaveDir, CLOUD_PROFILE_FILENAME);
    fs.writeFileSync(filePath, jsonPayload, 'utf8');
    if (this.available && this.client?.cloud?.isEnabledForAccount?.()) {
      try {
        this.client.cloud.writeFile?.(CLOUD_PROFILE_FILENAME, jsonPayload);
      } catch {
        // 云端同步暂不可用时保留本地落盘成果
      }
    }
    return true;
  }

  /** 读取玩家生涯道果档案：优先读取 Steam Cloud，缺失时回退本地 userData 文件 */
  loadProfile(): string | null {
    if (this.available && this.client?.cloud?.isEnabledForAccount?.()) {
      try {
        const cloudText = this.client.cloud.readFile?.(CLOUD_PROFILE_FILENAME);
        if (cloudText && cloudText.length > 10) {
          return cloudText;
        }
      } catch {
        // 云端尚未建档时回退读取本地
      }
    }
    const filePath = path.join(this.localSaveDir, CLOUD_PROFILE_FILENAME);
    if (fs.existsSync(filePath)) {
      return fs.readFileSync(filePath, 'utf8');
    }
    return null;
  }

  /** 读取进度：优先从 Steam Cloud 拉取跨设备最新存档，若无则读取本地磁盘存档 */
  loadGame(): string | null {
    if (this.available && this.client?.cloud?.isEnabledForAccount?.()) {
      try {
        const cloudText = this.client.cloud.readFile?.(CLOUD_SAVE_FILENAME);
        if (cloudText && cloudText.length > 10) {
          return cloudText;
        }
      } catch {
        // 云端尚未建档时回退读取本地文件
      }
    }

    const filePath = path.join(this.localSaveDir, CLOUD_SAVE_FILENAME);
    if (fs.existsSync(filePath)) {
      return fs.readFileSync(filePath, 'utf8');
    }
    return null;
  }

  /**
   * 清除已完成对局的自动存档（当对局进入 GAME_OVER 终局结算时调用，避免主菜单仍提示“继续已结束的旧局”）。
   * 同步清理本地 saves 目录与 Steam Cloud 云端同名快照文件。
   */
  clearSave(): boolean {
    const filePath = path.join(this.localSaveDir, CLOUD_SAVE_FILENAME);
    if (fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
    }
    if (this.available && this.client?.cloud) {
      try {
        this.client.cloud.deleteFile?.(CLOUD_SAVE_FILENAME);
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
