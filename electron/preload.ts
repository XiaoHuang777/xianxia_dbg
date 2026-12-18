// 受控窄白名单预加载桥接脚本（electron/preload.ts）。
// 安全红线：严禁将 ipcRenderer 原始对象直接暴露给 window；
// 仅通过 contextBridge.exposeInMainWorld 暴露有限且强类型的业务方法（全屏/原生分辨率控制、存档、成就、Steam 大厅与 SDR 收发）。
// 生命周期注意：onSdrMessage 返回显式取消订阅函数，防止 React 组件重挂载导致 IPC 监听器累积泄漏。

import { contextBridge, ipcRenderer } from 'electron';

// contextBridge 会对跨隔离域参数执行结构化克隆，确保仅纯 JSON 值与受控闭包穿过安全边界
contextBridge.exposeInMainWorld('xianxiaBridge', {
  isElectron: true,
  // 切换宿主窗口无边框全屏（true=全屏铺满，false=回落至居中窗口）并回传实际状态
  setFullscreen: (enable: boolean): Promise<boolean> =>
    ipcRenderer.invoke('window:set-fullscreen', enable),
  // 订阅宿主窗口原生全屏切换事件（例如玩家按 F11 热键时同步更新前端设置持久化）
  onFullscreenChanged: (cb: (fullscreen: boolean) => void): (() => void) => {
    const handler = (_event: Electron.IpcRendererEvent, fullscreen: boolean) => {
      cb(Boolean(fullscreen));
    };
    ipcRenderer.on('window:fullscreen-changed', handler);
    return () => {
      ipcRenderer.removeListener('window:fullscreen-changed', handler);
    };
  },
  // 联动应用居中窗口/全屏模式与指定分辨率档位（'system' 默认跟随系统工作区，或 '1280x720'~'3840x2160' 精准居中）
  applyDisplayMode: (opts: {
    fullscreen: boolean;
    resolution: string;
  }): Promise<{ fullscreen: boolean; width: number; height: number }> =>
    ipcRenderer.invoke('window:apply-display-mode', opts),
  // 查询 Windows 主显示器分辨率、可用工作区尺寸与系统 DPI 缩放系数（供设置界面展示“跟随系统默认 W×H”）
  getDisplayInfo: (): Promise<{
    width: number;
    height: number;
    workAreaWidth?: number;
    workAreaHeight?: number;
    scaleFactor: number;
    fullscreen: boolean;
  }> => ipcRenderer.invoke('window:display-info'),
  // 查询 Steam 客户端连接状态与当前登录玩家昵称/SteamID（未开 Steam 时返回离线可用态）
  getSteamStatus: (): Promise<{ available: boolean; playerName: string; steamId: string }> =>
    ipcRenderer.invoke('steam:status'),
  // 单局中途自动存档（支持 'solo' 单机秘境与 'ranked' 天梯补位双独立槽）与生涯道果档案的本地文件 + Steam Cloud 双轨读写通道
  saveGame: (json: string, slot?: 'solo' | 'ranked'): Promise<boolean> =>
    ipcRenderer.invoke('steam:save', json, slot),
  loadGame: (slot?: 'solo' | 'ranked'): Promise<string | null> =>
    ipcRenderer.invoke('steam:load', slot),
  clearSave: (slot?: 'solo' | 'ranked'): Promise<boolean> =>
    ipcRenderer.invoke('steam:clear-save', slot),
  saveProfile: (json: string): Promise<boolean> => ipcRenderer.invoke('steam:save-profile', json),
  loadProfile: (): Promise<string | null> => ipcRenderer.invoke('steam:load-profile'),
  quitApp: (): Promise<boolean> => ipcRenderer.invoke('app:quit'),
  unlockAchievement: (achievementId: string): Promise<boolean> =>
    ipcRenderer.invoke('steam:unlock-ach', achievementId),
  lobbyCreate: (maxPlayers: number): Promise<{ lobbyId: string }> =>
    ipcRenderer.invoke('steam:lobby-create', maxPlayers),
  lobbyList: (): Promise<
    Array<{ lobbyId: string; hostName: string; playerCount: number; maxPlayers: number }>
  > => ipcRenderer.invoke('steam:lobby-list'),
  lobbyJoin: (lobbyId: string): Promise<{ lobbyId: string; hostSteamId: string }> =>
    ipcRenderer.invoke('steam:lobby-join', lobbyId),
  lobbyLeave: (lobbyId: string): Promise<void> =>
    ipcRenderer.invoke('steam:lobby-leave', lobbyId),
  sdrSend: (peerId: string, payload: string): Promise<void> =>
    ipcRenderer.invoke('steam:sdr-send', peerId, payload),
  // 订阅 Steam SDR 点对点虚拟通道下行数据包，返回显式解绑函数供传输层 disconnect() 回收监听器
  onSdrMessage: (cb: (fromPeerId: string, payload: string) => void): (() => void) => {
    const handler = (_event: Electron.IpcRendererEvent, fromPeerId: string, payload: string) => {
      cb(fromPeerId, payload);
    };
    ipcRenderer.on('steam:sdr-msg', handler);
    return () => {
      ipcRenderer.removeListener('steam:sdr-msg', handler);
    };
  },
});
