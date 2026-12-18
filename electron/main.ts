// Electron 桌面宿主主进程（electron/main.ts）。
// 窗口模式、分辨率、安全与沉浸体验契约（遵循 docs/ux-design-laws.md 法则 5）：
// 1. 游戏打开默认采用【居中窗口模式】（fullscreen: false, center: true），默认分辨率与当前 Windows 系统主显示器保持一致，
//    并自动依据 workAreaSize 避让系统底部任务栏安全居中展开，不抢占全屏焦点、方便多任务切换；
// 2. 支持在游戏【系统设置】中自由切换「跟随系统默认」或 1280×720 ~ 3840×2160 多档窗口分辨率（超出当前屏幕工作区时自动安全钳制防越界），
//    亦可通过 F11 或界面按钮随时一键切换无边框全屏并自动记忆；
// 3. 强制 contextIsolation: true 且 nodeIntegration: false，仅通过 preload 窄白名单暴露受控 IPC；
// 4. 屏蔽浏览器原生右键菜单、Ctrl+R 误刷新及 Ctrl+/- 网页乱缩放。

import path from 'node:path';
import { app, BrowserWindow, ipcMain, screen } from 'electron';
import { SteamPlatformBridge } from './steam-bridge';

// 为 Steam Overlay 帧缓冲注入开启 GPU 光栅化兼容开关，并在 app.whenReady() 之前提前注册 Overlay 钩子（传入 true 禁用每帧 60FPS 空转重绘，守住静止期 0% GPU 契约）
app.commandLine.appendSwitch('enable-gpu-rasterization');
// 新版联机只连接项目自有公网中继；强制直连可避免 Windows 系统代理
// （如 Clash 等 127.0.0.1 代理）拦截 ws:// WebSocket 握手导致大厅连接失败。
app.commandLine.appendSwitch('no-proxy-server');
SteamPlatformBridge.enableSteamOverlayBeforeReady();

let mainWindow: BrowserWindow | null = null;
let steamBridge: SteamPlatformBridge | null = null;

/**
 * 根据目标分辨率档位字符串（如 `'system'` 或 `'1600x900'`）与当前显示器扣除任务栏后的 `workAreaSize`，
 * 计算不遮挡系统任务栏且容纳窗口标题栏的安全客户区宽高（单位：逻辑像素 DIP）。
 * 数据样例：1080p 屏幕 `workAreaSize = 1920×1040`：
 * - 输入 `'system'` -> 输出 `{ width: 1766, height: 956 }`（约 92% 工作区高清居中）；
 * - 输入 `'1600x900'` -> 输出 `{ width: 1600, height: 900 }`；
 * - 输入 `'2560x1440'`（大于 1080p 屏幕） -> 安全钳制为 `{ width: 1900, height: 1004 }` 防窗口卡出屏幕外。
 */
function computeSafeWindowContentSize(resolution: string): { width: number; height: number } {
  const primaryDisplay = screen.getPrimaryDisplay();
  const { width: workW, height: workH } = primaryDisplay.workAreaSize;
  const maxSafeW = Math.max(1024, workW - 16);
  const maxSafeH = Math.max(680, workH - 34);

  const match = /^(\d+)x(\d+)$/.exec(resolution);
  if (match) {
    // 解析显式选择的宽高档位（如 '1600x900'），并在上下边界之间与当前屏幕可用工作区取安全交集
    const reqW = Number(match[1]);
    const reqH = Number(match[2]);
    return {
      width: Math.max(1024, Math.min(reqW, maxSafeW)),
      height: Math.max(680, Math.min(reqH, maxSafeH)),
    };
  }

  // 默认 'system' 档位：贴合当前系统屏幕比例，按扣除系统任务栏后的可用工作区 92% 居中展开，不遮挡系统栏且留有舒适窗口边框
  return {
    width: Math.max(1152, Math.min(maxSafeW, Math.round(workW * 0.92))),
    height: Math.max(720, Math.min(maxSafeH, Math.round(workH * 0.92))),
  };
}

function createGameWindow(): void {
  const preloadPath = path.join(__dirname, 'preload.cjs');
  // 读取当前 Windows 系统主显示器的工作区尺寸，按“默认跟随系统分辨率的居中窗口模式”计算初始宽高
  const initialSize = computeSafeWindowContentSize('system');

  // BrowserWindow 安全与默认居中窗口配置说明：
  // - fullscreen: false + center: true 启动默认进入居中窗口模式，不遮挡任务栏且支持拖拽调整大小；
  // - useContentSize: true 确保设定分辨率精确对应游戏画面客户区尺寸（不含 Windows 标题栏边框厚度误差）；
  // - contextIsolation: true + nodeIntegration: false 彻底隔离渲染层与 Node 系统权限。
  mainWindow = new BrowserWindow({
    width: initialSize.width,
    height: initialSize.height,
    useContentSize: true,
    minWidth: 1024,
    minHeight: 680,
    center: true,
    resizable: true,
    fullscreen: false,
    autoHideMenuBar: true,
    backgroundColor: '#070a11',
    title: '修仙第一步 (First Step to Immortality)',
    webPreferences: {
      preload: preloadPath,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      devTools: !app.isPackaged,
      spellcheck: false,
    },
  });

  mainWindow.setMenuBarVisibility(false);

  // 安全围栏：严禁渲染层弹出任何外部新窗口或跳离本地应用源地址
  mainWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  mainWindow.webContents.on('will-navigate', (event, targetUrl) => {
    const allowedDev = process.env.VITE_DEV_SERVER_URL;
    if (allowedDev && targetUrl.startsWith(allowedDev)) return;
    if (!allowedDev && targetUrl.startsWith('file://')) return;
    event.preventDefault();
  });

  // 当玩家通过 F11 或系统窗口控制触发全屏/退出全屏时，主动回推最新布尔态给渲染层同步记忆至 displayPrefs
  mainWindow.on('enter-full-screen', () => {
    mainWindow?.webContents.send('window:fullscreen-changed', true);
  });
  mainWindow.on('leave-full-screen', () => {
    mainWindow?.webContents.send('window:fullscreen-changed', false);
  });

  // 屏蔽浏览器右键原生菜单与网页乱缩放/刷新热键（保留 F11 全屏/窗口切换）
  mainWindow.webContents.on('context-menu', (event) => {
    event.preventDefault();
  });

  // 拦截 F11 与浏览器默认热键：
  // - F11 触发原生窗口全屏/居中窗口切换并同步通知前端状态；
  // - 正式打包版屏蔽 F12 / Ctrl+Shift+I 开发者控制台防联机内存调试；
  // - 吞掉 Ctrl/Cmd + R（网页重载会导致内存态联机房间掉线）与 Ctrl + +/-/0（改由局内无损矢量 --ui-zoom 控制字号缩放）。
  mainWindow.webContents.on('before-input-event', (event, input) => {
    if (input.type === 'keyDown') {
      if (input.key === 'F11' && mainWindow) {
        const nextFull = !mainWindow.isFullScreen();
        mainWindow.setFullScreen(nextFull);
        mainWindow.webContents.send('window:fullscreen-changed', nextFull);
        event.preventDefault();
      }
      if (
        app.isPackaged &&
        (input.key === 'F12' ||
          ((input.control || input.meta) && input.shift && ['i', 'I', 'j', 'J'].includes(input.key)))
      ) {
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
      if (!enable) {
        mainWindow.center();
      }
      return mainWindow.isFullScreen();
    }
    return Boolean(enable);
  });
  // 统一应用窗口模式（居中窗口 / 无边框全屏）与目标分辨率档位，并在窗口模式下自动将视窗居中于主屏幕工作区
  ipcMain.handle(
    'window:apply-display-mode',
    (_ev, opts: { fullscreen?: boolean; resolution?: string }) => {
      const wantFull = Boolean(opts?.fullscreen);
      const resPreset = typeof opts?.resolution === 'string' ? opts.resolution : 'system';
      const targetSize = computeSafeWindowContentSize(resPreset);
      if (mainWindow) {
        if (wantFull) {
          mainWindow.setFullScreen(true);
        } else {
          if (mainWindow.isFullScreen()) {
            mainWindow.setFullScreen(false);
          }
          mainWindow.setContentSize(targetSize.width, targetSize.height);
          mainWindow.center();
        }
        const [curW, curH] = mainWindow.getContentSize();
        return {
          fullscreen: mainWindow.isFullScreen(),
          width: curW,
          height: curH,
        };
      }
      return {
        fullscreen: wantFull,
        width: targetSize.width,
        height: targetSize.height,
      };
    },
  );
  // 查询主显示器原生尺寸与可用工作区尺寸，供前端设置面板动态显示“跟随系统默认 (W×H)”并校验超界档位
  ipcMain.handle('window:display-info', () => {
    const disp = screen.getPrimaryDisplay();
    return {
      width: disp.size.width,
      height: disp.size.height,
      workAreaWidth: disp.workAreaSize.width,
      workAreaHeight: disp.workAreaSize.height,
      scaleFactor: disp.scaleFactor,
      fullscreen: mainWindow?.isFullScreen() ?? false,
    };
  });
  ipcMain.handle('steam:status', () => bridge.getStatus());
  ipcMain.handle('steam:save', (_ev, json: string, slot?: 'solo' | 'ranked') =>
    bridge.saveGame(json, slot),
  );
  ipcMain.handle('steam:load', (_ev, slot?: 'solo' | 'ranked') => bridge.loadGame(slot));
  ipcMain.handle('steam:clear-save', (_ev, slot?: 'solo' | 'ranked') => bridge.clearSave(slot));
  ipcMain.handle('steam:save-profile', (_ev, json: string) => bridge.saveProfile(json));
  ipcMain.handle('steam:load-profile', () => bridge.loadProfile());
  ipcMain.handle('steam:unlock-ach', (_ev, id: string) => bridge.unlockAchievement(id));
  // 安全退出桌面进程（解决无边框原生全屏下无标题栏关闭按钮的商业客户端刚需）
  ipcMain.handle('app:quit', () => {
    app.quit();
    return true;
  });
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
