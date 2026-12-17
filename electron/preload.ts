// 受控窄白名单预加载桥接脚本（electron/preload.ts）。
// 安全红线：严禁将 ipcRenderer 原始对象直接暴露给 window；
// 仅通过 contextBridge.exposeInMainWorld 暴露有限且强类型的业务方法（全屏/原生分辨率控制、存档、成就、Steam 大厅与 SDR 收发）。
// 生命周期注意：onSdrMessage 返回显式取消订阅函数，防止 React 组件重挂载导致 IPC 监听器累积泄漏。

import { contextBridge, ipcRenderer } from 'electron';

// contextBridge 会对跨隔离域参数执行结构化克隆，确保仅纯 JSON 值与受控闭包穿过安全边界
contextBridge.exposeInMainWorld('xianxiaBridge', {
  isElectron: true,
  // 切换宿主窗口无边框全屏（true=跟随 Windows 系统当前原生分辨率，false=回落至 90% 居中可拖拽窗口）并回传实际状态
  setFullscreen: (enable: boolean): Promise<boolean> =>
    ipcRenderer.invoke('window:set-fullscreen', enable),
  // 查询 Windows 主显示器原生物理尺寸与系统 DPI 缩放系数（如 1.25 / 1.5 / 2.0）
  getDisplayInfo: (): Promise<{
    width: number;
    height: number;
    scaleFactor: number;
    fullscreen: boolean;
  }> => ipcRenderer.invoke('window:display-info'),
  getSteamStatus: (): Promise<{ available: boolean; playerName: string; steamId: string }> =>
    ipcRenderer.invoke('steam:status'),
  saveGame: (json: string): Promise<boolean> => ipcRenderer.invoke('steam:save', json),
  loadGame: (): Promise<string | null> => ipcRenderer.invoke('steam:load'),
  clearSave: (): Promise<boolean> => ipcRenderer.invoke('steam:clear-save'),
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
