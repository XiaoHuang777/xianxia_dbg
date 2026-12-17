// 全场景显示（默认居中窗口 + 可调分辨率）、三轨音频与动效引导系统设置持久化管理（src/ui/state/display-prefs.ts，L6 状态层）。
// 设计契约（遵循 docs/ux-design-laws.md 法则 5）：
// 1. 游戏打开默认采用【居中窗口模式】（fullscreen: false），分辨率默认设为 `'system'`（与当前系统屏幕分辨率保持一致，避让任务栏安全居中）；
// 2. 支持在设置中切换多档标准分辨率（跟随系统默认 / 1280×720 / 1280×800 / 1600×900 / 1920×1080 / 2560×1440 / 3840×2160）以及一键切无边框全屏（F11）；
// 3. 提供 100% / 115% / 130% 三档全局矢量字号缩放（写入根元素 CSS 变量 --ui-zoom）；
// 4. 统一托管【主音量 / 琴韵 BGM / 法术 SFX】三轨 0~100% 独立音量、切后台自动静音、受击震屏开关、极速跳过 AI 演出与实战渐进引导提示开关。
// 版本平滑迁移与双端分辨率适配说明（v2 -> v3）：
// - 存储键升级为 `xianxia_dbg_display_prefs_v3`：当检测到旧版 `v2 / v1` 缓存时，自动继承玩家的音量、字号与震屏偏好，
//   但将首次升级时的 `fullscreen` 复位为 `false`、`resolution` 设为 `'system'`，确保本机旧环境立即切换至新的“默认居中窗口模式”；
//   一旦玩家在 `v3` 中手动改过窗口/全屏或分辨率，后续启动均严格按玩家在 `v3` 保存的选择还原；
// - 双宿主分辨率同步（`syncWindowDisplayMode`）：
//   • Electron 桌面端：调用主进程 `window:apply-display-mode` 真实调整窗口客户区尺寸并屏幕正中对齐；
//   • 网页浏览器预览（或全屏下指定小分辨率画幅）：将目标宽高写入根元素 `--stage-max-w / --stage-max-h / --stage-h` 变量，
//     使网页端点击不同分辨率档位同样能实时看到居中画幅缩放效果（选 `'system'` 时自动铺满 `100vw × 100vh`）；
// - 等比矢量单位联动算式样例：
//   当玩家在 1080p 浏览器中将分辨率切为 `'1280x720'` 时，`--stage-h` 更新为 `720px`，根字号单位 `--u` 随之按 `720 / 1040` 等比收缩，
//   保证 720p 画幅内牌桌三栏网格、扇形手牌与星盘罗盘依然严丝合缝零溢出；切回 `'system'` 瞬间恢复满视口高清尺寸；
// - Node 无头单测兼容守卫：所有 `window / document / localStorage` 访问均带 `typeof` 空值守卫，Vitest 纯 Node 环境下零 DOM 报错。

import { audioBus } from '../../presentation/audio/audio-bus';
import { setGlobalScreenShakeEnabled } from '../../presentation/vfx/stage-vfx';

export type UiFontZoom = 1 | 1.15 | 1.3;

/** 支持选择的画面分辨率档位（`'system'` 表示默认与操作系统当前屏幕分辨率保持一致） */
export type DisplayResolutionPreset =
  | 'system'
  | '1280x720'
  | '1280x800'
  | '1600x900'
  | '1920x1080'
  | '2560x1440'
  | '3840x2160';

// 七档标准分辨率元数据表（涵盖系统原生自适应、720p、Steam Deck 16:10、900p、1080p、2K 与 4K 主流显示器比例）
export const RESOLUTION_PRESETS: ReadonlyArray<{
  value: DisplayResolutionPreset;
  width?: number;
  height?: number;
  labelZh: string;
  labelEn: string;
}> = [
  { value: 'system', labelZh: '跟随系统默认', labelEn: 'Match System (Default)' },
  { value: '1280x720', width: 1280, height: 720, labelZh: '1280 × 720 (HD)', labelEn: '1280 × 720 (HD)' },
  { value: '1280x800', width: 1280, height: 800, labelZh: '1280 × 800 (16:10)', labelEn: '1280 × 800 (Deck)' },
  { value: '1600x900', width: 1600, height: 900, labelZh: '1600 × 900 (HD+)', labelEn: '1600 × 900 (HD+)' },
  { value: '1920x1080', width: 1920, height: 1080, labelZh: '1920 × 1080 (FHD)', labelEn: '1920 × 1080 (FHD)' },
  { value: '2560x1440', width: 2560, height: 1440, labelZh: '2560 × 1440 (2K)', labelEn: '2560 × 1440 (2K)' },
  { value: '3840x2160', width: 3840, height: 2160, labelZh: '3840 × 2160 (4K)', labelEn: '3840 × 2160 (4K)' },
];

// 分辨率白名单快速查询集合（O(1) 过滤 localStorage 中可能残留的废弃或手动篡改字符串，防止无效尺寸传入 Electron IPC）
const VALID_RESOLUTIONS = new Set<string>(RESOLUTION_PRESETS.map((r) => r.value));

export interface DisplayPreferences {
  fullscreen: boolean;
  resolution: DisplayResolutionPreset;
  fontZoom: UiFontZoom;
  screenShake: boolean;
  fastSkipAiAnim: boolean;
  smartTipsEnabled: boolean;
  masterVolume: number;
  bgmVolume: number;
  sfxVolume: number;
  bgmEnabled: boolean;
  muteInBackground: boolean;
}

// 升级版 v4 持久化存储键：平滑激活“默认居中窗口 + 跟随系统分辨率 + 默认开启正式国风配乐 BGM”新基线
const PREFS_STORAGE_KEY = 'xianxia_dbg_display_prefs_v4';
// 字号循环步进序列：供牌桌顶栏百分比按钮单键循环切换标准、大字与特大三档阅读尺寸
const ZOOM_STEPS: UiFontZoom[] = [1, 1.15, 1.3];

// 全局默认显示与音频配置：默认居中窗口（fullscreen: false）+ 跟随系统分辨率（resolution: 'system'）+ 默认开启正式仙乐（bgmEnabled: true）
export const DEFAULT_DISPLAY_PREFS: DisplayPreferences = {
  fullscreen: false,
  resolution: 'system',
  fontZoom: 1,
  screenShake: true,
  fastSkipAiAnim: false,
  smartTipsEnabled: true,
  masterVolume: 85,
  bgmVolume: 60,
  sfxVolume: 85,
  bgmEnabled: true,
  muteInBackground: true,
};

/**
 * 校验并返回合法的分辨率预设枚举（非法或旧版未知字符串统一安全回退至 `'system'` 跟随系统默认）。
 * 数据样例：输入 `'1600x900'` -> `'1600x900'`；输入 `'invalid_res'` 或 `undefined` -> `'system'`。
 */
function sanitizeResolution(val: unknown): DisplayResolutionPreset {
  return typeof val === 'string' && VALID_RESOLUTIONS.has(val)
    ? (val as DisplayResolutionPreset)
    : 'system';
}

/** 读取本地记忆的系统设置偏好（默认开启居中窗口模式与系统分辨率） */
export function loadDisplayPreferences(): DisplayPreferences {
  if (typeof window === 'undefined' || !window.localStorage) {
    return { ...DEFAULT_DISPLAY_PREFS };
  }
  try {
    // 优先读取最新 v4 偏好快照；若玩家曾手动关闭 BGM 或切换过特定分辨率，均在此分支原样还原
    const currentRaw = window.localStorage.getItem(PREFS_STORAGE_KEY);
    if (currentRaw) {
      const parsed = JSON.parse(currentRaw) as Partial<DisplayPreferences>;
      const zoom: UiFontZoom =
        parsed.fontZoom === 1.15 || parsed.fontZoom === 1.3 ? parsed.fontZoom : 1;
      return {
        ...DEFAULT_DISPLAY_PREFS,
        ...parsed,
        fullscreen: Boolean(parsed.fullscreen),
        resolution: sanitizeResolution(parsed.resolution),
        fontZoom: zoom,
      };
    }

    // 首次从旧版 v3 平滑迁移：完整保留玩家已设定的窗口/全屏、分辨率、字号与三轨音量，并默认开启新接入的 7 首国风配乐
    const legacyV3Raw = window.localStorage.getItem('xianxia_dbg_display_prefs_v3');
    if (legacyV3Raw) {
      const v3 = JSON.parse(legacyV3Raw) as Partial<DisplayPreferences>;
      const zoom: UiFontZoom =
        v3.fontZoom === 1.15 || v3.fontZoom === 1.3 ? v3.fontZoom : 1;
      return {
        ...DEFAULT_DISPLAY_PREFS,
        ...v3,
        fullscreen: Boolean(v3.fullscreen),
        resolution: sanitizeResolution(v3.resolution),
        fontZoom: zoom,
        bgmEnabled: true,
      };
    }

    // 从更早期的 v2/v1 迁移：保留音量与字号，同时切换至新版“默认居中窗口 + 跟随系统分辨率 + 默认开启配乐”基线
    const legacyRaw =
      window.localStorage.getItem('xianxia_dbg_display_prefs_v2') ??
      window.localStorage.getItem('xianxia_dbg_display_prefs_v1');
    if (!legacyRaw) return { ...DEFAULT_DISPLAY_PREFS };
    const legacy = JSON.parse(legacyRaw) as Partial<DisplayPreferences>;
    const zoom: UiFontZoom =
      legacy.fontZoom === 1.15 || legacy.fontZoom === 1.3 ? legacy.fontZoom : 1;
    return {
      ...DEFAULT_DISPLAY_PREFS,
      ...legacy,
      fullscreen: false,
      resolution: 'system',
      bgmEnabled: true,
      fontZoom: zoom,
    };
  } catch {
    return { ...DEFAULT_DISPLAY_PREFS };
  }
}

/** 将字号缩放、画幅分辨率变量、三轨音量、后台静音与震屏开关同步应用到全局并写入 localStorage */
export function applyAndSaveDisplayPreferences(prefs: DisplayPreferences): void {
  if (typeof document !== 'undefined') {
    const rootStyle = document.documentElement.style;
    rootStyle.setProperty('--ui-zoom', String(prefs.fontZoom));

    // 在纯网页预览（或全屏下手动指定固定分辨率）时通过 CSS 视口容器同步体现居中画幅尺寸；
    // Electron 窗口模式下由主进程直接改变物理窗口大小，内部容器自然 100% 贴合窗口客户区
    const isElectronWindowed =
      typeof window !== 'undefined' && Boolean(window.xianxiaBridge?.isElectron) && !prefs.fullscreen;
    const preset = RESOLUTION_PRESETS.find((r) => r.value === prefs.resolution);

    if (!isElectronWindowed && preset?.width && preset?.height) {
      rootStyle.setProperty('--stage-max-w', `${preset.width}px`);
      rootStyle.setProperty('--stage-max-h', `${preset.height}px`);
      rootStyle.setProperty('--stage-h', `min(100vh, ${preset.height}px)`);
    } else {
      rootStyle.setProperty('--stage-max-w', '100vw');
      rootStyle.setProperty('--stage-max-h', '100vh');
      rootStyle.setProperty('--stage-h', '100vh');
    }
  }

  // 同步舞台抖动总开关与 Howler 音频总线的三轨百分比音量、配乐启停及切后台自动静音守卫
  setGlobalScreenShakeEnabled(prefs.screenShake);
  audioBus.applyVolumeSettings({
    masterVolume: prefs.masterVolume,
    bgmVolume: prefs.bgmVolume,
    sfxVolume: prefs.sfxVolume,
    bgmEnabled: prefs.bgmEnabled,
    muteInBackground: prefs.muteInBackground,
  });
  if (typeof window !== 'undefined' && window.localStorage) {
    window.localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(prefs));
  }
}

/** 循环切换下一档 UI 字号缩放（100% -> 115% -> 130% -> 100%） */
export function nextFontZoomStep(current: UiFontZoom): UiFontZoom {
  const idx = ZOOM_STEPS.indexOf(current);
  return ZOOM_STEPS[(idx + 1) % ZOOM_STEPS.length];
}

/** 同步切换宿主窗口的居中窗口/全屏模式与目标分辨率档位（兼容 Electron IPC 与浏览器标准 Fullscreen API） */
export async function syncWindowDisplayMode(
  enableFullscreen: boolean,
  resolution: DisplayResolutionPreset = 'system',
): Promise<boolean> {
  if (typeof window === 'undefined') return enableFullscreen;
  if (window.xianxiaBridge?.applyDisplayMode) {
    const res = await window.xianxiaBridge.applyDisplayMode({
      fullscreen: enableFullscreen,
      resolution,
    });
    return res.fullscreen;
  }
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

/** 兼容旧调用签名的全屏/窗口切换包装函数 */
export async function syncWindowFullscreenMode(enableFullscreen: boolean): Promise<boolean> {
  const cur = loadDisplayPreferences();
  return syncWindowDisplayMode(enableFullscreen, cur.resolution);
}

/** 查询当前系统主显示器的原生分辨率（供设置面板动态展示“跟随系统默认 1920×1080”） */
export async function querySystemDisplayResolution(): Promise<{ width: number; height: number }> {
  if (typeof window === 'undefined') {
    return { width: 1920, height: 1080 };
  }
  if (window.xianxiaBridge?.getDisplayInfo) {
    try {
      const info = await window.xianxiaBridge.getDisplayInfo();
      return { width: info.width, height: info.height };
    } catch {
      // 回退至 window.screen
    }
  }
  return {
    width: window.screen?.width || window.innerWidth || 1920,
    height: window.screen?.height || window.innerHeight || 1080,
  };
}

/** 安全退出游戏至桌面（Electron 调用主进程 app:quit；浏览器试玩关闭当前标签页） */
export async function requestQuitApplication(): Promise<void> {
  if (typeof window !== 'undefined' && window.xianxiaBridge?.quitApp) {
    await window.xianxiaBridge.quitApp();
    return;
  }
  if (typeof window !== 'undefined') {
    window.close();
  }
}
