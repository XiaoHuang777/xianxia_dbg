// 商业级全场景统一设置中心弹窗（src/ui/modals/SettingsModal.tsx，L6 界面层）。
// 职责与上下游关系：
// 1. 供「太虚主殿」右上角与局内「ESC 暂停菜单」共享复用，所有偏好变更即时同步至 display-prefs.ts、audio-bus.ts 与 stage-vfx.ts；
// 2. 分设【画面与操作】【三轨音频】【语言与引导】三组清晰面板，并附带完整桌面快捷键一览表（ESC / F11 / 1~6 / Space / Tab / ?）；
// 3. 性能契约：全弹窗不使用 backdrop-filter 高斯模糊，滑块拖动仅更新局部受控数值并同步 Web Audio GainNode 增益，零整树卡顿。
//
// 商业级桌面设置中心各控制项底层联动契约详解：
// 1. 默认居中窗口模式与可调分辨率系统（遵循 docs/ux-design-laws.md 法则 5）：
//    - 桌面客户端默认启动为 `fullscreen: false`（居中窗口模式）且 `resolution: 'system'`（默认与系统当前屏幕分辨率保持一致，按可用工作区安全居中不挡任务栏）；
//    - 玩家在本面板可自由切换 `跟随系统默认 (当前 W×H)` 或 `1280×720` ~ `3840×2160` 分辨率档位，也可随时切换【无边框全屏】（或按快捷键 `F11`）；
//    - `syncWindowDisplayMode` 在 Electron 端经 `window.xianxiaBridge.applyDisplayMode` 真实调整窗口客户区尺寸并屏幕正中对齐，
//      在网页预览端同步更新根容器 `--stage-max-w / --stage-max-h / --stage-h` 变量呈现等比居中画幅；
//    - 字号倍率三档开关（`100% 标准 / 115% 大字 / 130% 特大`）实时改写根元素 `--ui-zoom` 变量，满足高分屏远距离阅读需求。
// 2. 动效舒适度与刷局提速双开关：
//    - `⚡ 极速 AI 回合（fastSkipAiAnim）`：开启后，本人回合仍保持所选 1x 优雅仙韵节奏，而轮到 3 名 AI 思考行牌期间 `GameTable` 自动将导演临时切至 2x 倍速，省时省心；
//    - `💥 受击震屏（screenShake）`：实时调用 `setGlobalScreenShakeEnabled`，关闭后飞剑斩击与九天元婴雷劫保留粒子光效但跳过 `StageVfxLayer.shakeScreen` 镜头抖动，照顾易晕屏玩家。
// 3. 三轨独立混音与切后台静音（音频分区）：
//    - 独立暴露 `masterVolume（主音量）`、`bgmVolume（古琴洞箫 BGM）`、`sfxVolume（剑鸣雷劫音效）` 三条 `0..100%` 范围滑块；
//    - 每次拖动经 `applyAndSaveDisplayPreferences -> audioBus.applyVolumeSettings` 即时重算 `master * bgm * 0.55` 与 `master * sfx * 0.85` 线性乘积并写入 `localStorage`；
//    - `🪟 切后台静音（muteInBackground）`：开启后当游戏窗口失去焦点（Alt+Tab 切出回消息或看视频）时自动静默，切回游戏窗口即刻恢复仙乐。
// 4. 双语热切换与新手引导重置（语言与引导分区）：
//    - 点击【简体中文 / English】零刷新热切全界面、158+4 张卡面及星盘 16 节点地名；
//    - 点击【🔄 重置新手引导提示】调用 `resetAllSmartTips()` 清空已读微提示列表与序章跳过标记，方便老玩家把电脑借给朋友试玩时重现完整新手引导体验。
// 5. 六组桌面键鼠快捷键设计考量与人体工学布局（底部速查表说明）：
//    - `[ESC]`   : 遵循 PC/Steam 玩家肌肉记忆，逐级关闭当前打开的检视二级窗或呼出/收起暂停菜单；
//    - `[F11]`   : 与 Windows 桌面应用标准全屏热键一致，Electron 主进程原生拦截实现零黑屏闪动切换无边框全屏；
//    - `[1 ~ 6]` : 左手无需离开键盘主区即可按序倾泻扇形手牌（配合右手鼠标点选仙市购牌或星盘走位，双手协同行云流水）；
//    - `[Space]` : 打空当回合手牌后一指敲击大空格键结束回合，刷局手感干脆利落（手牌未打完时自动锁定防误触）；
//    - `[Tab]`   : 一键在右侧仙市【当前环 / 跨环侦察 / 万宝坊市】三页签间快速切换侦察大妖材料与下轮拍品；
//    - `[?]`     : 随时呼出《仙门律典》图文规则书查阅九阶曲线、坊市节拍与护道打断铁律。
// 6. 受控组件单向同步与持久化保证：
//    - 本弹窗自身不复制缓存偏好副本，所有按钮与 `<input type="range">` 滑块均直接绑定顶层传入的 `prefs` 并通过 `patchPref -> onUpdatePrefs` 回写；
//    - 每一次微调在 `applyAndSaveDisplayPreferences` 内同步完成 DOM CSS 变量更新、Howler 增益节点调整与 `localStorage` JSON 落盘，即使断电重启亦分毫不差。
// 7. 视觉无障碍与触控屏（Steam Deck）友好性：
//    - 所有开关按钮与音量滑块均留足 `>= 34px` 垂直点击热区，滑块右侧附带金色粗体精确百分比数字回显（如 `85%`），掌机触屏推拉同样轻松精准。
// 8. 音频首次手势安全唤醒：
//    - `handleToggleBgm` 在用户点击按钮的同步事件栈内调用 `audioBus.toggleBgm(enableBgm)`，100% 满足 Chromium WebAudio 用户交互解锁策略。
// 9. 泛型补丁更新器（`patchPref`）类型安全设计：
//    - 采用 `<K extends keyof DisplayPreferences>(key: K, val: DisplayPreferences[K])` 严格约束键值配对，
//      编译期自动拦截把百分比数值赋给布尔开关或把非法倍率赋给 `fontZoom` 的类型错误；
//    - 每次单项修改均基于最新 `prefs` 浅拷贝生成不可变新对象回传顶层 `App`，保持 React 单向数据流纯净可追溯。
// 10. 混音台三滑块网格对齐与防抖动细节：
//    - 三轨音量行统一使用 `gridTemplateColumns: '170px 1fr 52px'` 三列固定头尾网格：
//      无论右侧百分比从 `5%`（两字符）拖到 `100%`（四字符），右侧 `52px` 定宽数字槽保证中间滑块轨道长度绝不发生 1 像素伸缩抖动！
// 11. 引导重置即时反馈（`tipsResetToast`）：
//    - 点击【🔄 重置新手引导提示】后，不仅立即清空底层档案中的 `seenSmartTips` 数组，还在按钮下方展开一行翠绿确认提示
//      `✓ 已重置全部首次实战微提示与序章引导状态！`，消除玩家“点了按钮到底生没生效”的疑虑。
// 12. 遮罩关闭与局内零打断热调：
//    - 玩家在牌桌对局途中按 `ESC -> 系统设置` 打开本框调整音量或字号后，点击外层遮罩或右上 `✕ 关闭 (ESC)` 即可无缝退回牌局当步，
//      底层 PixiJS 星盘棋子位置、手牌扇区及未决弹窗均 100% 保持原状。

import React, { useEffect, useState } from 'react';
import { resetAllSmartTips } from '../../data/profile-store';
import { audioBus } from '../../presentation/audio/audio-bus';
import type { LocaleCode } from '../../shared/types';
import {
  querySystemDisplayResolution,
  RESOLUTION_PRESETS,
  syncWindowDisplayMode,
  type DisplayPreferences,
  type DisplayResolutionPreset,
  type UiFontZoom,
} from '../state/display-prefs';

export interface SettingsModalProps {
  prefs: DisplayPreferences;
  locale: LocaleCode;
  animSpeed: 1 | 2;
  onUpdatePrefs: (next: DisplayPreferences) => void;
  onChangeLocale: (next: LocaleCode) => void;
  onChangeAnimSpeed: (speed: 1 | 2) => void;
  onClose: () => void;
}

// 界面无损字号倍率三档预设（直接驱动根节点 `--ui-zoom` CSS 变量，1.0=标准 100%、1.15=大字 115%、1.3=特大 130%）
const ZOOM_OPTIONS: Array<{ value: UiFontZoom; zh: string; en: string }> = [
  { value: 1, zh: '100% 标准', en: '100% Standard' },
  { value: 1.15, zh: '115% 大字', en: '115% Large' },
  { value: 1.3, zh: '130% 特大', en: '130% Extra' },
];

export const SettingsModal: React.FC<SettingsModalProps> = ({
  prefs,
  locale,
  animSpeed,
  onUpdatePrefs,
  onChangeLocale,
  onChangeAnimSpeed,
  onClose,
}) => {
  const isZh = locale === 'zh-CN';
  // 点击【恢复首次实战智能提示】后的内联成功反馈标记（无需弹窗打断玩家调整其他滑条）
  const [tipsResetToast, setTipsResetToast] = useState(false);
  // 当前操作系统主显示器的原生分辨率（用于动态回显“跟随系统默认 1920×1080”并标注超屏幕档位）
  const [sysRes, setSysRes] = useState<{ width: number; height: number }>({
    width: 1920,
    height: 1080,
  });

  // 组件挂载时异步读取操作系统主显示器物理/逻辑宽高，用于拼装“跟随系统默认 (1920×1080)”实时标签与超界档位提醒
  useEffect(() => {
    void querySystemDisplayResolution().then((res) => setSysRes(res));
  }, []);

  // 合并单项偏好字段并即时落盘生效（单位约定：三轨音量均为 0..100 整数百分比，布尔开关立即同步至舞台特效与音频总线）
  const patchPref = <K extends keyof DisplayPreferences>(
    key: K,
    val: DisplayPreferences[K],
  ): void => {
    const next: DisplayPreferences = { ...prefs, [key]: val };
    onUpdatePrefs(next);
  };

  // 切换居中窗口/全屏模式时同步调整宿主窗口状态并保持当前选定的分辨率档位
  const handleToggleFullscreen = (enableFull: boolean): void => {
    patchPref('fullscreen', enableFull);
    void syncWindowDisplayMode(enableFull, prefs.resolution);
  };

  // 切换分辨率档位（默认 'system' 与系统保持一致，窗口模式下自动避让任务栏并屏幕正中对齐）：
  // 1) 先经 `patchPref('resolution', res)` 更新顶层受控状态、持久化写入 `localStorage` 并刷新网页端 CSS 画幅变量；
  // 2) 再异步调用 `syncWindowDisplayMode(prefs.fullscreen, res)` 通知 Electron 主进程按新分辨率重设客户区宽高并居中窗口。
  const handleSelectResolution = (res: DisplayResolutionPreset): void => {
    patchPref('resolution', res);
    void syncWindowDisplayMode(prefs.fullscreen, res);
  };

  // 切换古琴仙乐开关时，需在用户点击手势回调内驱动 Howler 启停环境泛音
  const handleToggleBgm = (enableBgm: boolean): void => {
    patchPref('bgmEnabled', enableBgm);
    audioBus.toggleBgm(enableBgm);
  };

  // 重置所有已读实战首遇提示与序章跳过标记，便于老玩家重温教学或给朋友演示
  const handleResetSmartTips = (): void => {
    resetAllSmartTips();
    setTipsResetToast(true);
    audioBus.play('ui_click');
  };

  return (
    <div className="xx-modal-backdrop" style={{ zIndex: 110 }} onClick={onClose}>
      <div
        className="xx-modal-scroll"
        style={{ width: 'min(calc(820 * var(--u)), 94vw)' }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* 顶部标题栏与一键关闭按钮（同样响应键盘 ESC 热键退出） */}
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            borderBottom: '1px solid rgba(201,164,92,0.32)',
            paddingBottom: 10,
          }}
        >
          <div>
            <h2 style={{ margin: 0, color: '#facc15', fontFamily: 'var(--font-serif)' }}>
              ⚙️ {isZh ? '天机枢要 · 系统设置' : 'System Settings'}
            </h2>
            <div style={{ fontSize: 'calc(12.5 * var(--u))', color: 'var(--text-secondary)', marginTop: 2 }}>
              {isZh
                ? '画面分辨率、三轨混音、动效舒适度与键鼠热键均会自动记忆'
                : 'Display, 3-track audio, comfort options and hotkeys auto-save locally'}
            </div>
          </div>
          <button className="xx-btn" onClick={onClose}>
            ✕ {isZh ? '关闭 (ESC)' : 'Close (ESC)'}
          </button>
        </div>

        {/* 第一分区：画面、字号与演出舒适度 */}
        <div
          style={{
            background: 'rgba(16, 62, 76,0.78)',
            border: '1px solid rgba(201,164,92,0.28)',
            borderRadius: 10,
            padding: '12px 14px',
            display: 'flex',
            flexDirection: 'column',
            gap: 10,
          }}
        >
          <div style={{ fontWeight: 700, color: '#fde68a' }}>
            🖥️ {isZh ? '画面与动效舒适度' : 'Display & Motion Comfort'}
          </div>

          {/* 窗口与无边框全屏切换行：默认开启居中窗口模式，方便多任务切换；支持按 F11 一键切全屏 */}
          <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
            <span>{isZh ? '窗口模式（快捷键 F11）' : 'Window Mode (F11)'}</span>
            <div style={{ display: 'flex', gap: 6 }}>
              <button
                className={`xx-btn ${!prefs.fullscreen ? 'xx-btn-gold' : ''}`}
                onClick={() => handleToggleFullscreen(false)}
              >
                {isZh ? '居中窗口模式（默认）' : 'Centered Windowed (Default)'}
              </button>
              <button
                className={`xx-btn ${prefs.fullscreen ? 'xx-btn-gold' : ''}`}
                onClick={() => handleToggleFullscreen(true)}
              >
                {isZh ? '无边框全屏' : 'Borderless Fullscreen'}
              </button>
            </div>
          </div>

          {/* 当前系统主显示器分辨率实时回显与七档分辨率切换矩阵（点击即刻应用并自动记忆） */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 6 }}>
              <span>{isZh ? '画面分辨率（默认与系统一致）' : 'Display Resolution (Default: Match System)'}</span>
              <span style={{ fontSize: '0.84em', color: '#94a3b8' }}>
                {isZh
                  ? `当前系统屏幕：${sysRes.width} × ${sysRes.height}`
                  : `System Display: ${sysRes.width} × ${sysRes.height}`}
              </span>
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              {RESOLUTION_PRESETS.map((opt) => {
                const isSelected = prefs.resolution === opt.value;
                // 检测固定预设宽高是否超出当前系统屏幕尺寸（若超出则追加悬停提示，并在主进程自动钳制于安全工作区内）
                const exceedsScreen =
                  Boolean(opt.width && opt.height) &&
                  ((opt.width ?? 0) > sysRes.width || (opt.height ?? 0) > sysRes.height);
                // 首项 `'system'` 动态嵌入实时探测到的系统屏幕宽高，让玩家一眼确认默认分辨率与本机一致
                const label =
                  opt.value === 'system'
                    ? isZh
                      ? `跟随系统默认 (${sysRes.width}×${sysRes.height})`
                      : `Match System (${sysRes.width}×${sysRes.height})`
                    : isZh
                      ? opt.labelZh
                      : opt.labelEn;
                return (
                  <button
                    key={opt.value}
                    className={`xx-btn ${isSelected ? 'xx-btn-gold' : ''}`}
                    style={{ padding: '5px 10px', fontSize: '0.88em' }}
                    title={
                      exceedsScreen
                        ? isZh
                          ? '该档位高于当前屏幕尺寸，窗口模式下会自动适配屏幕可用工作区'
                          : 'Larger than current screen; automatically clamped to safe work area'
                        : undefined
                    }
                    onClick={() => handleSelectResolution(opt.value)}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* 全局界面与卡牌字号倍率切换行：专为 2K/4K 高分屏远坐距或掌机小屏阅读优化，即时等比放大文字不破版 */}
          <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
            <span>{isZh ? '全局界面与卡牌字号倍率' : 'UI & Card Font Scale'}</span>
            <div style={{ display: 'flex', gap: 6 }}>
              {ZOOM_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  className={`xx-btn ${prefs.fontZoom === opt.value ? 'xx-btn-gold' : ''}`}
                  onClick={() => patchPref('fontZoom', opt.value)}
                >
                  {isZh ? opt.zh : opt.en}
                </button>
              ))}
            </div>
          </div>

          {/* 全局演出倍速（1x/2x）与 AI 回合极速快进开关行：开启极速 AI 后仅在电脑行动阶段临时切 2x，轮回玩家立即恢复原速 */}
          <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
            <span>{isZh ? '全局演出节奏与 AI 行动加速' : 'Animation Speed & AI Fast-Forward'}</span>
            {/* 语言即时热切换与智能微提示控制组：切换双语无需重开牌局，微提示支持一键重置供演示或重温引导 */}
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              <button
                className={`xx-btn ${animSpeed === 1 ? 'xx-btn-gold' : ''}`}
                onClick={() => onChangeAnimSpeed(1)}
              >
                {isZh ? '1x 沉浸仙韵' : '1x Standard'}
              </button>
              <button
                className={`xx-btn ${animSpeed === 2 ? 'xx-btn-gold' : ''}`}
                onClick={() => onChangeAnimSpeed(2)}
              >
                {isZh ? '2x 疾速论道' : '2x Turbo'}
              </button>
              <button
                className={`xx-btn ${prefs.fastSkipAiAnim ? 'xx-btn-jade' : ''}`}
                onClick={() => patchPref('fastSkipAiAnim', !prefs.fastSkipAiAnim)}
              >
                {prefs.fastSkipAiAnim
                  ? isZh
                    ? '⚡ 极速AI回合: 开'
                    : '⚡ Fast AI: ON'
                  : isZh
                    ? '⚡ 极速AI回合: 关'
                    : '⚡ Fast AI: OFF'}
              </button>
              <button
                className={`xx-btn ${prefs.screenShake ? 'xx-btn-jade' : ''}`}
                onClick={() => patchPref('screenShake', !prefs.screenShake)}
              >
                {prefs.screenShake
                  ? isZh
                    ? '💥 受击震屏: 开'
                    : '💥 Screen Shake: ON'
                  : isZh
                    ? '💥 受击震屏: 关'
                    : '💥 Screen Shake: OFF'}
              </button>
            </div>
          </div>
        </div>

        {/* 第二分区：三轨独立混音与后台静音 */}
        <div
          style={{
            background: 'rgba(16, 62, 76,0.78)',
            border: '1px solid rgba(201,164,92,0.28)',
            borderRadius: 10,
            padding: '12px 14px',
            display: 'flex',
            flexDirection: 'column',
            gap: 10,
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
            <span style={{ fontWeight: 700, color: '#fde68a' }}>
              🎵 {isZh ? '三轨仙音混音台' : '3-Track Audio Mixer'}
            </span>
            <div style={{ display: 'flex', gap: 6 }}>
              <button
                className={`xx-btn ${prefs.bgmEnabled ? 'xx-btn-gold' : ''}`}
                onClick={() => handleToggleBgm(!prefs.bgmEnabled)}
              >
                {prefs.bgmEnabled
                  ? isZh
                    ? '🎶 古琴洞箫 BGM: 开启中'
                    : '🎶 Ambient BGM: ON'
                  : isZh
                    ? '🔇 古琴洞箫 BGM: 已关闭'
                    : '🔇 Ambient BGM: OFF'}
              </button>
              <button
                className={`xx-btn ${prefs.muteInBackground ? 'xx-btn-jade' : ''}`}
                onClick={() => patchPref('muteInBackground', !prefs.muteInBackground)}
              >
                {prefs.muteInBackground
                  ? isZh
                    ? '🪟 切后台静音: 开'
                    : '🪟 Mute Unfocused: ON'
                  : isZh
                    ? '🪟 切后台静音: 关'
                    : '🪟 Mute Unfocused: OFF'}
              </button>
            </div>
          </div>

          {/* 三轨百分比线性音量推子（主音量 Master × 子轨 BGM/SFX 相乘输出，拖动实时作用于 WebAudio/Howler 增益节点） */}
          {(
            [
              { key: 'masterVolume', zh: '主音量 (Master)', en: 'Master Volume' },
              { key: 'bgmVolume', zh: '古琴仙乐 (BGM)', en: 'Music Volume' },
              { key: 'sfxVolume', zh: '剑鸣雷劫音效 (SFX)', en: 'SFX Volume' },
            ] as const
          ).map((row) => (
            <div
              key={row.key}
              style={{
                display: 'grid',
                gridTemplateColumns: '170px 1fr 52px',
                alignItems: 'center',
                gap: 10,
              }}
            >
              <span style={{ fontSize: 'calc(13 * var(--u))' }}>{isZh ? row.zh : row.en}</span>
              <input
                type="range"
                min={0}
                max={100}
                value={prefs[row.key]}
                onChange={(e) => patchPref(row.key, Number(e.target.value))}
                style={{ accentColor: '#facc15', cursor: 'pointer' }}
              />
              <span style={{ textAlign: 'right', color: '#fde68a', fontWeight: 700 }}>
                {prefs[row.key]}%
              </span>
            </div>
          ))}
        </div>

        {/* 第三分区：中英双语热切换、首次实战智能锦囊开关/重置，以及全局键鼠快捷键一览表 */}
        <div
          style={{
            background: 'rgba(16, 62, 76,0.78)',
            border: '1px solid rgba(201,164,92,0.28)',
            borderRadius: 10,
            padding: '12px 14px',
            display: 'flex',
            flexDirection: 'column',
            gap: 10,
          }}
        >
          <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
            <span style={{ fontWeight: 700, color: '#fde68a' }}>
              🌐 {isZh ? '语言与实战微提示' : 'Language & Smart Onboarding Tips'}
            </span>
            {/* 语言即时热切换与智能微提示控制组：切换双语无需重开牌局，微提示支持一键重置供演示或重温引导 */}
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              <button
                className={`xx-btn ${locale === 'zh-CN' ? 'xx-btn-gold' : ''}`}
                onClick={() => onChangeLocale('zh-CN')}
              >
                简体中文
              </button>
              <button
                className={`xx-btn ${locale === 'en-US' ? 'xx-btn-gold' : ''}`}
                onClick={() => onChangeLocale('en-US')}
              >
                English
              </button>
              <button
                className={`xx-btn ${prefs.smartTipsEnabled ? 'xx-btn-jade' : ''}`}
                onClick={() => patchPref('smartTipsEnabled', !prefs.smartTipsEnabled)}
              >
                {prefs.smartTipsEnabled
                  ? isZh
                    ? '💡 首次机制微提示: 开'
                    : '💡 Smart Tips: ON'
                  : isZh
                    ? '💡 首次机制微提示: 关'
                    : '💡 Smart Tips: OFF'}
              </button>
              <button className="xx-btn" onClick={handleResetSmartTips}>
                🔄 {isZh ? '重置新手引导提示' : 'Reset Tutorial Tips'}
              </button>
            </div>
          </div>

          {tipsResetToast && (
            <div style={{ fontSize: 'calc(12.5 * var(--u))', color: '#34d399' }}>
              ✓ {isZh ? '已重置全部首次实战微提示与序章引导状态！' : 'All onboarding tips have been reset!'}
            </div>
          )}

          {/* Steam 桌面键鼠快捷键一览表 */}
          <div
            style={{
              marginTop: 4,
              paddingTop: 8,
              borderTop: '1px solid rgba(148,163,184,0.18)',
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
              gap: 6,
              fontSize: 'calc(12.5 * var(--u))',
              color: 'var(--text-secondary)',
            }}
          >
            <div>
              <strong style={{ color: '#facc15' }}>[ESC]</strong>{' '}
              {isZh ? '唤出/关闭局内暂停菜单' : 'Toggle Pause Menu'}
            </div>
            <div>
              <strong style={{ color: '#facc15' }}>[F11]</strong>{' '}
              {isZh ? '无边框全屏 / 窗口切换' : 'Toggle Fullscreen'}
            </div>
            <div>
              <strong style={{ color: '#facc15' }}>[1 ~ 6]</strong>{' '}
              {isZh ? '快捷打出对应槽位手牌' : 'Quick-play Hand Card 1~6'}
            </div>
            <div>
              <strong style={{ color: '#facc15' }}>[Space]</strong>{' '}
              {isZh ? '结束本回合行动' : 'End Current Turn'}
            </div>
            <div>
              <strong style={{ color: '#facc15' }}>[Tab]</strong>{' '}
              {isZh ? '轮换右侧天机宝阁牌列页签' : 'Cycle Market Row Tabs'}
            </div>
            <div>
              <strong style={{ color: '#facc15' }}>[?]</strong>{' '}
              {isZh ? '随时查阅《仙门律典》规则书' : 'Open Illustrated Rulebook'}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
