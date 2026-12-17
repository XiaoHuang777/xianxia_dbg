// 显示模式（默认跟随 Windows 系统原生分辨率无边框全屏 vs 窗口化）与 UI 字号缩放偏好管理（src/ui/state/display-prefs.ts）。
// 设计背景：对标 Steam 主流精品卡牌游戏《杀戮尖塔》《Balatro》的显示习惯：
// 1. 首次启动默认 borderlessFullscreen = true（直接贴合 Windows 当前原生桌面分辨率，零黑屏切信号）；
// 2. 支持玩家随时按 F11 或点击顶栏/主菜单【全屏/窗口】按钮切换，并持久化至 localStorage 下次启动自动恢复；
// 3. 提供 100% / 115% / 130% 三档全局字号与 UI 缩放倍率（写入根元素 CSS 变量 --ui-zoom），照顾不同视距与高分屏阅读习惯。

export type UiFontZoom = 1 | 1.15 | 1.3;

export interface DisplayPreferences {
  fullscreen: boolean;
  fontZoom: UiFontZoom;
}

const PREFS_STORAGE_KEY = 'xianxia_dbg_display_prefs_v1';
const ZOOM_STEPS: UiFontZoom[] = [1, 1.15, 1.3];

/** 读取本地记忆的显示与字号缩放偏好（首次游玩默认无边框全屏 + 100% 标准等比缩放） */
export function loadDisplayPreferences(): DisplayPreferences {
  if (typeof window === 'undefined' || !window.localStorage) {
    return { fullscreen: true, fontZoom: 1 };
  }
  try {
    const raw = window.localStorage.getItem(PREFS_STORAGE_KEY);
    if (!raw) return { fullscreen: true, fontZoom: 1 };
    const parsed = JSON.parse(raw) as Partial<DisplayPreferences>;
    const zoom: UiFontZoom =
      parsed.fontZoom === 1.15 || parsed.fontZoom === 1.3 ? parsed.fontZoom : 1;
    return {
      fullscreen: parsed.fullscreen ?? true,
      fontZoom: zoom,
    };
  } catch {
    return { fullscreen: true, fontZoom: 1 };
  }
}

/** 将字号缩放倍率立即应用到 HTML 根元素的 --ui-zoom 变量并持久化 */
export function applyAndSaveDisplayPreferences(prefs: DisplayPreferences): void {
  if (typeof document !== 'undefined') {
    document.documentElement.style.setProperty('--ui-zoom', String(prefs.fontZoom));
  }
  if (typeof window !== 'undefined' && window.localStorage) {
    window.localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(prefs));
  }
}

/** 循环切换下一档 UI 字号缩放（100% -> 115% -> 130% -> 100%） */
export function nextFontZoomStep(current: UiFontZoom): UiFontZoom {
  const idx = ZOOM_STEPS.indexOf(current);
  return ZOOM_STEPS[(idx + 1) % ZOOM_STEPS.length];
}

/**
 * 同步切换窗口全屏/窗口化状态：
 * - 在 Electron 桌面客户端内通过 preload 窄白名单 IPC 通知主进程 BrowserWindow 无损切换无边框全屏或居中高清窗口；
 * - 在纯浏览器开发试玩模式下调用标准 Fullscreen API。
 */
export async function syncWindowFullscreenMode(enableFullscreen: boolean): Promise<boolean> {
  if (typeof window === 'undefined') return enableFullscreen;
  if (window.xianxiaBridge?.setFullscreen) {
    return window.xianxiaBridge.setFullscreen(enableFullscreen);
  }
  if (typeof document !== 'undefined') {
    try {
      if (enableFullscreen && !document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
      } else if (!enableFullscreen && document.fullscreenElement) {
        await document.exitFullscreen();
      }
    } catch {
      // 浏览器非用户手势自动触发时可能拒绝全屏请求，静默忽略不报错
    }
  }
  return enableFullscreen;
}
