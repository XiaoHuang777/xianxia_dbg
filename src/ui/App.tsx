// 前端顶层场景路由、显示偏好同步与平台会话编排组件（src/ui/App.tsx，L6 界面层）。
// 职责：
// 1. 统一管理【主菜单 MainMenu】、【公开联机大厅 LobbyBrowser】与【动态牌桌舞台 GameTable】三大屏幕；
// 2. 启动即恢复并应用玩家的无边框全屏/窗口偏好与全局字号缩放倍率（100% / 115% / 130%），监听 F11 状态同步；
// 3. 托管单机自动存档读取、双语热切换、演出倍速与 Steam 里程碑成就解锁。

// 全局状态所有权与单向数据流架构说明（供后续 AI 扩展新屏幕或新系统设置时遵守）：
// 1. 传输层多态隔离：App 是全前端唯一感知“当前究竟是单机 LocalTransport 还是联机 DevWsTransport/SteamSdrTransport”的装配层；
//    一旦进入 GameTable，牌桌内部所有 HUD 与弹窗一律只面对抽象接口 GameTransport，禁止在牌桌组件内写单机/联机分支逻辑。
// 2. 显示与字号缩放链路：
//    displayPrefs 同时控制 Electron 宿主窗口的无边框全屏（window:set-fullscreen IPC）与 CSS 根变量 `--ui-zoom`（1 / 1.15 / 1.3），
//    配合 xianxia-theme.css 中的 `--u: calc(clamp(0.78px, 100vh / 1040, 1.9px) * var(--ui-zoom))`，
//    自动适配 Windows 1080p / 2K / 4K 原生分辨率而无需逐个组件传字号 props。
// 3. 会话防泄漏铁律：任何开新单机局（handleStartSinglePlayer）、读档续玩（handleResumeSave）或退回主菜单（handleExitToMenu）动作，
//    第一步必先调用 `activeTransport?.disconnect()` 销毁上一局的 AI 思考定时器或 WebSocket 连接。

// Steam 桌面端四大里程碑成就触发映射表（在 activeTransport.onSync 中基于权威确认事件判定，杜绝客户端伪造提前跳成就）：
// - ACH_FIRST_ZHUJI    : 本人席位首次跨过练气大瓶颈晋入筑基期（REALM_CHANGED 且 toRealm >= 3）；
// - ACH_FIRST_SNATCH   : 本人席位首次在场外“跳过下一回合杀人夺宝”决斗中战胜原买家成功截胡（snatchSucceeded === true）；
// - ACH_WIN_ASCENSION  : 本人席位渡过九天元婴雷劫达成【大道飞升】获胜；
// - ACH_WIN_SURVIVOR   : 本人席位击碎其余全部修士道基达成【唯我独尊】获胜。
// 离线无 Steam 客户端运行时，window.xianxiaBridge.unlockAchievement 在主进程内部安全静默返回 false，绝不阻塞单机结算。
//
// 键盘快捷键与原生窗口事件闭环：
// - Electron 主进程拦截 F11 切换原生窗口全屏后，前端通过窗口 resize 事件同步刷新 `displayPrefs.fullscreen` 按钮文案；
// - 纯浏览器试玩环境下点击【全屏/窗口】则平滑降级调用 Web 标准 `document.documentElement.requestFullscreen()`。
import React, { useEffect, useState } from 'react';
import enUSRaw from '../../locales/en-US.json';
import {
  getLocale,
  registerLocaleBundle,
  setLocale,
  type LocaleBundle,
} from '../data/i18n';
import { LocalTransport, loadSinglePlayerSnapshot } from '../net/local-transport';
import { presentationDirector } from '../presentation/director';
import type { GameTransport, SaveSnapshot, StateSyncEnvelope } from '../shared/transport';
import type { LocaleCode } from '../shared/types';
import { GameTable } from './screens/GameTable';
import { LobbyBrowser } from './screens/LobbyBrowser';
import {
  MainMenu,
  buildSinglePlayerSeats,
  type SinglePlayerSetupConfig,
} from './screens/MainMenu';
import {
  applyAndSaveDisplayPreferences,
  loadDisplayPreferences,
  nextFontZoomStep,
  syncWindowFullscreenMode,
  type DisplayPreferences,
} from './state/display-prefs';

// 预注册英文语言包（en-US.json）以支持主菜单与牌桌局内随时零刷新双语热切换；
// 若扩展语言包在开发期临时校验未过，catch 分支确保默认简体中文（zh-CN）主流程依然稳健启动。
try {
  registerLocaleBundle('en-US', enUSRaw as LocaleBundle);
} catch {
  // 容错保护：保持默认 zh-CN 安全运行
}

// 顶层三大互斥屏幕枚举：主菜单（选角/读档/显示偏好） -> 万界仙盟（公开房间匹配） -> 动态牌桌舞台（单机与联机同构）
type AppScreen = 'menu' | 'lobby' | 'table';

export const App: React.FC = () => {
  const [screen, setScreen] = useState<AppScreen>('menu');
  const [locale, setLocaleState] = useState<LocaleCode>(getLocale());
  const [animSpeed, setAnimSpeed] = useState<1 | 2>(1);
  // 初始化时同步从 localStorage 恢复上次的显示模式（默认无边框全屏跟随 Windows 系统分辨率）与字号缩放倍率，并写入根 CSS 变量 --ui-zoom
  const [displayPrefs, setDisplayPrefs] = useState<DisplayPreferences>(() => {
    const initial = loadDisplayPreferences();
    applyAndSaveDisplayPreferences(initial);
    return initial;
  });
  const [savedSnapshot, setSavedSnapshot] = useState<SaveSnapshot | null>(null);
  const [activeTransport, setActiveTransport] = useState<GameTransport | null>(null);
  const [initialEnvelope, setInitialEnvelope] = useState<StateSyncEnvelope | null>(null);
  const [steamStatus, setSteamStatus] = useState<{ available: boolean; playerName: string }>({
    available: false,
    playerName: '问道修士',
  });

  // 桌面端启动时按玩家记忆的偏好（默认 true = 无边框全屏跟随 Windows 系统分辨率）同步宿主窗口模式
  useEffect(() => {
    if (typeof window !== 'undefined' && window.xianxiaBridge?.setFullscreen) {
      void window.xianxiaBridge.setFullscreen(displayPrefs.fullscreen);
    }
  }, []);

  // 启动与每次返回主菜单时刷新最新单机存档快照及 Steam 登录身份
  useEffect(() => {
    if (screen !== 'menu') return;
    void loadSinglePlayerSnapshot().then((snap) => setSavedSnapshot(snap));
    if (typeof window !== 'undefined' && window.xianxiaBridge) {
      void window.xianxiaBridge.getSteamStatus().then((st) => {
        setSteamStatus({
          available: st.available,
          playerName: st.playerName || '问道修士',
        });
      });
    }
  }, [screen]);

  // 监听对局关键事件触发桌面端 Steam 成就解锁
  useEffect(() => {
    if (!activeTransport) return;
    const unsub = activeTransport.onSync((env) => {
      if (typeof window === 'undefined' || !window.xianxiaBridge) return;
      const myId = env.view.viewerId;
      for (const ev of env.events) {
        if (ev.type === 'REALM_CHANGED' && ev.playerId === myId && ev.toRealm >= 3) {
          void window.xianxiaBridge.unlockAchievement('ACH_FIRST_ZHUJI');
        }
        if (ev.type === 'COMBAT_CONCLUDED' && ev.winnerId === myId && ev.snatchSucceeded) {
          void window.xianxiaBridge.unlockAchievement('ACH_FIRST_SNATCH');
        }
        if (ev.type === 'GAME_WON' && ev.winnerId === myId) {
          void window.xianxiaBridge.unlockAchievement(
            ev.reason === 'nascent_soul_ascension' ? 'ACH_WIN_ASCENSION' : 'ACH_WIN_SURVIVOR',
          );
        }
      }
    });
    return unsub;
  }, [activeTransport]);

  /** 一键切换无边框全屏（贴合 Windows 原生桌面分辨率）与 90% 居中窗口模式，并立即持久化偏好 */
  const handleToggleFullscreen = () => {
    const nextFull = !displayPrefs.fullscreen;
    const updated: DisplayPreferences = { ...displayPrefs, fullscreen: nextFull };
    setDisplayPrefs(updated);
    applyAndSaveDisplayPreferences(updated);
    void syncWindowFullscreenMode(nextFull);
  };

  /** 循环切换全局 UI 字号与面板矢量缩放档位（100% 标准 -> 115% 大字 -> 130% 特大 -> 100%） */
  const handleCycleFontZoom = () => {
    const nextZoom = nextFontZoomStep(displayPrefs.fontZoom);
    const updated: DisplayPreferences = { ...displayPrefs, fontZoom: nextZoom };
    setDisplayPrefs(updated);
    applyAndSaveDisplayPreferences(updated);
  };

  /** 切换全局语言包（zh-CN / en-US）并触发整棵 React UI 树与星图罗盘节点文本即时重绘 */
  const handleChangeLocale = (next: LocaleCode) => {
    setLocale(next);
    setLocaleState(next);
  };

  /** 切换全局动画演出倍速（1x 标准国风沉浸节奏 / 2x 高速刷局节奏），同步更新 GSAP 导演时间标尺 */
  const handleChangeSpeed = (speed: 1 | 2) => {
    presentationDirector.setSpeedScale(speed);
    setAnimSpeed(speed);
  };

  /** 启动全新单机对局：先安全断开可能残留的旧会话定时器，再按当前倍速注入 AI 思考节拍拉起本地权威房间 */
  const handleStartSinglePlayer = (cfg: SinglePlayerSetupConfig) => {
    activeTransport?.disconnect();
    const seats = buildSinglePlayerSeats(cfg);
    const aiDelay = animSpeed === 2 ? 220 : 420;
    const transport = LocalTransport.startNewGame(
      'human_0',
      {
        matchId: `sp_${Date.now()}`,
        seed: Date.now() >>> 0,
        seats,
      },
      aiDelay,
    );
    setInitialEnvelope(null);
    setActiveTransport(transport);
    setScreen('table');
  };

  /** 从本地磁盘 / Steam Cloud 存档快照无缝恢复未完结单机牌局（完整保留确定性 Mulberry32 随机种子进度） */
  const handleResumeSave = () => {
    if (!savedSnapshot) return;
    activeTransport?.disconnect();
    const aiDelay = animSpeed === 2 ? 220 : 420;
    const transport = LocalTransport.resumeSavedGame(savedSnapshot, aiDelay);
    setInitialEnvelope(null);
    setActiveTransport(transport);
    setScreen('table');
  };

  /** 退出当前牌桌返回主菜单：单机进度已在每步结算后自动保存，联机会话则主动关闭底层连接释放房间句柄 */
  const handleExitToMenu = () => {
    activeTransport?.disconnect();
    setActiveTransport(null);
    setInitialEnvelope(null);
    setScreen('menu');
  };

  if (screen === 'lobby') {
    return (
      <LobbyBrowser
        defaultPlayerName={steamStatus.playerName}
        onMatchStarted={(t, env) => {
          setInitialEnvelope(env);
          setActiveTransport(t);
          setScreen('table');
        }}
        onBack={() => setScreen('menu')}
      />
    );
  }

  if (screen === 'table' && activeTransport) {
    return (
      <GameTable
        transport={activeTransport}
        initialEnvelope={initialEnvelope}
        locale={locale}
        animSpeed={animSpeed}
        fullscreen={displayPrefs.fullscreen}
        fontZoom={displayPrefs.fontZoom}
        onToggleFullscreen={handleToggleFullscreen}
        onCycleFontZoom={handleCycleFontZoom}
        onToggleLocale={() => handleChangeLocale(locale === 'zh-CN' ? 'en-US' : 'zh-CN')}
        onToggleAnimSpeed={() => handleChangeSpeed(animSpeed === 1 ? 2 : 1)}
        onExitToMenu={handleExitToMenu}
      />
    );
  }

  return (
    <MainMenu
      savedSnapshot={savedSnapshot}
      locale={locale}
      animSpeed={animSpeed}
      fullscreen={displayPrefs.fullscreen}
      fontZoom={displayPrefs.fontZoom}
      steamStatus={steamStatus}
      onStartSinglePlayer={handleStartSinglePlayer}
      onResumeSave={handleResumeSave}
      onOpenOnlineLobby={() => setScreen('lobby')}
      onToggleFullscreen={handleToggleFullscreen}
      onCycleFontZoom={handleCycleFontZoom}
      onChangeLocale={handleChangeLocale}
      onChangeAnimSpeed={handleChangeSpeed}
    />
  );
};
