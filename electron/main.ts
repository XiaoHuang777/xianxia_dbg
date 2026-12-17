// Electron 桌面宿主主进程（electron/main.ts）。
// 分辨率、安全与沉浸体验契约（对标 Steam 主流商业卡牌游戏标准）：
// 1. 默认采用无边框全屏（Borderless Fullscreen, fullscreen: true）直接 1:1 运行在当前 Windows 系统主显示器的原生分辨率上，
//    零黑屏切显卡信号闪烁，Alt+Tab 秒切桌面；当玩家切换至窗口模式时，自动按系统可用工作区的 90% 高清居中展开；
// 2. 强制 contextIsolation: true 且 nodeIntegration: false，仅通过 preload 窄白名单暴露受控 IPC；
// 3. 屏蔽浏览器原生右键菜单、Ctrl+R 误刷新及 Ctrl+/- 网页乱缩放，保留 F11 与界面按钮双向同步切换全屏/窗口。

import path from 'node:path';
import { app, BrowserWindow, ipcMain, screen } from 'electron';
import { SteamPlatformBridge } from './steam-bridge';

// 为 Steam Overlay 帧缓冲注入开启 GPU 光栅化兼容开关
app.commandLine.appendSwitch('enable-gpu-rasterization');

let mainWindow: BrowserWindow | null = null;
let steamBridge: SteamPlatformBridge | null = null;

function createGameWindow(): void {
  const preloadPath = path.join(__dirname, 'preload.cjs');
  // 读取当前 Windows 系统主显示器的原生分辨率与工作区尺寸（支持 1080p / 2K / 4K / 带鱼屏 / Steam Deck）。
  // Electron screen.getPrimaryDisplay() 说明：
  // - bounds / size 返回显示器逻辑像素分辨率（已自动折算 Windows 系统 DPI 缩放比例，如 4K 150% 缩放对应 2560×1440 逻辑像素）；
  // - workAreaSize 扣除底部任务栏占用，用作切回窗口模式时的 90% 居中尺寸计算基准（如 1920×1040 -> 1728×936）。
  const primaryDisplay = screen.getPrimaryDisplay();
  const { width: workW, height: workH } = primaryDisplay.workAreaSize;
  const windowedWidth = Math.max(1152, Math.round(workW * 0.9));
  const windowedHeight = Math.max(720, Math.round(workH * 0.9));

  // BrowserWindow 安全与高清全屏配置说明：
  // - fullscreen: true 启动默认进入无边框全屏贴合 Windows 原生桌面分辨率，退出全屏后回落至 90% 居中窗口；
  // - contextIsolation: true + nodeIntegration: false 彻底隔离渲染层与 Node 系统权限。
  mainWindow = new BrowserWindow({
    width: windowedWidth,
    height: windowedHeight,
    minWidth: 1024,
    minHeight: 680,
    center: true,
    fullscreen: true,
    autoHideMenuBar: true,
    backgroundColor: '#070a11',
    title: '问鼎元婴 (Ascend to Nascent Soul)',
    webPreferences: {
      preload: preloadPath,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      spellcheck: false,
    },
  });

  mainWindow.setMenuBarVisibility(false);

  // 屏蔽浏览器右键原生菜单与网页乱缩放/刷新热键（保留 F11 全屏/窗口切换）
  mainWindow.webContents.on('context-menu', (event) => {
    event.preventDefault();
  });

  // 拦截 F11 与浏览器默认热键：
  // - F11 触发原生窗口全屏/90%居中窗口切换；
  // - 吞掉 Ctrl/Cmd + R（网页重载会导致内存态联机房间掉线）与 Ctrl + +/-/0（改由局内无损矢量 --ui-zoom 控制字号缩放）。
  mainWindow.webContents.on('before-input-event', (event, input) => {
    if (input.type === 'keyDown') {
      if (input.key === 'F11' && mainWindow) {
        mainWindow.setFullScreen(!mainWindow.isFullScreen());
        event.preventDefault();
      }
      if (
        (input.control || input.meta) &&
        ['r', 'R', '+', '-', '=', '0'].includes(input.key)
      ) {
        event.preventDefault();
      }
    }
  });

  // 开发期若传入 VITE_DEV_SERVER_URL 则接入热更新服务，生产打包则加载本地 dist/index.html
  const devServerUrl = process.env.VITE_DEV_SERVER_URL;
  if (devServerUrl) {
    void mainWindow.loadURL(devServerUrl);
  } else {
    const indexHtml = path.join(__dirname, '../dist/index.html');
    void mainWindow.loadFile(indexHtml);
  }

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

/**
 * 注册主进程窄白名单 IPC 处理器（与 electron/preload.ts 中的 invoke 通道名严格一一对应）。
 * 涵盖窗口全屏/原生分辨率查询、双轨存档、成就解锁与 Steam SDR 消息转发。
 */
function registerIpcHandlers(bridge: SteamPlatformBridge): void {
  ipcMain.handle('window:set-fullscreen', (_ev, enable: boolean) => {
    if (mainWindow) {
      mainWindow.setFullScreen(Boolean(enable));
      return mainWindow.isFullScreen();
    }
    return Boolean(enable);
  });
  ipcMain.handle('window:display-info', () => {
    const disp = screen.getPrimaryDisplay();
    return {
      width: disp.size.width,
      height: disp.size.height,
      scaleFactor: disp.scaleFactor,
      fullscreen: mainWindow?.isFullScreen() ?? true,
    };
  });
  ipcMain.handle('steam:status', () => bridge.getStatus());
  ipcMain.handle('steam:save', (_ev, json: string) => bridge.saveGame(json));
  ipcMain.handle('steam:load', () => bridge.loadGame());
  ipcMain.handle('steam:clear-save', () => bridge.clearSave());
  ipcMain.handle('steam:unlock-ach', (_ev, id: string) => bridge.unlockAchievement(id));
  ipcMain.handle('steam:lobby-create', (_ev, maxPlayers: number) =>
    bridge.createLobby(maxPlayers),
  );
  ipcMain.handle('steam:lobby-list', () => bridge.listLobbies());
  ipcMain.handle('steam:lobby-join', (_ev, lobbyId: string) => bridge.joinLobby(lobbyId));
  ipcMain.handle('steam:lobby-leave', (_ev, lobbyId: string) => bridge.leaveLobby(lobbyId));
  ipcMain.handle('steam:sdr-send', (_ev, peerId: string, payload: string) => {
    if (bridge.getStatus().steamId === peerId && mainWindow) {
      mainWindow.webContents.send('steam:sdr-msg', peerId, payload);
    }
  });
}

// Electron 应用就绪生命周期：初始化 Steamworks 原生桥 -> 挂载窄白名单 IPC -> 创建原生分辨率全屏视窗
void app.whenReady().then(() => {
  steamBridge = new SteamPlatformBridge(app.getPath('userData'));
  registerIpcHandlers(steamBridge);
  createGameWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createGameWindow();
    }
  });
});

// macOS 平台关闭窗口保留常驻进程，Windows 与 SteamOS Linux 关闭主游戏视窗即干净退出宿主进程释放 Steam 会话锁
app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
