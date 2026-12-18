// 前端顶层商业级场景路由器、首次启动引导与全局模态编排中枢（src/ui/App.tsx，L6 界面层）。
// 核心职责（v0.3.0）：
// 1. 统一编排十大商业级屏幕：BootSplash（1.2s启动画卷） -> MainHub（太虚主殿） -> ModePrep（择道备战室）/ Ranked（论道天梯）/ Lobby（万界仙盟）/ Trials（问道试炼）/ Compendium（万象藏经阁）/ ProfileDao（洞府道果）/ MatchHistory（天机仙榜）/ GameTable（动态牌桌）；
// 2. 首次启动温柔引导：当检测到玩家尚未通关《初入仙门》序章且未点击跳过时，在太虚主殿弹出带限定卡背奖励预览的邀请函，右上保留“我是桌游老手，直接进入太虚主殿”一键跳过；
// 3. 全局托管三轨设置中心（SettingsModal）、仙门律典（RulebookModal）与版本鸣谢（CreditsModal），在主殿与牌桌局内均可零割裂随时唤出。
//
// 商业化完整版全局场景拓扑与单向数据流规范（供后续 AI 新增赛季活动屏、工坊创意模组屏或观战回放屏时遵守）：
// 1. 十大互斥屏幕（`AppScreen`）状态流转图：
//    - `'boot'`       : 启动首屏（`1.2s` 水墨印鉴预载配表、静默探测 Steam 身份、单调并集合并云端生涯道果档案），完成后自动转入 `'hub'`；
//    - `'hub'`        : 「太虚主殿」中枢大屏，承接四大核心玩法入口、四座仙门辅殿以及右上角未完结单机存档一键续玩；
//    - `'prep'`       : 「择道备战室」，单机秘境历练选角（6 流派双分支 + 本命卡预览）、2~4 人规模、四档难度 + 九天劫数 1~5 阶词条与自定义 Seed 输入；
//    - `'ranked'`     : 「论道天梯」，六境段位冲星队列，在线优先匹配 + 20 秒同段位拟真道友补位开局保护；
//    - `'lobby'`      : 「万界仙盟」，公开房间列表 + 4 位数字密令私密好友房 + 准备室混编 AI 与房主开局；
//    - `'trials'`     : 「问道试炼殿」，承载 3 分钟飞升序章《初入仙门》与 4 道 2 分钟高阶残局解谜（内部复用真 `<GameTable />` + 导师指引浮层）；
//    - `'compendium'` : 「万象藏经阁」，158+4 卡多维检索图鉴、六脉转职谱、十六奇遇与十六星宿全览；
//    - `'profile'`    : 「洞府道果」，修士尊号改名、称号/卡背/头像框/棋子底座四槽位纯外观衣橱与 24 项成就墙；
//    - `'history'`    : 「天机仙榜」，生涯总胜率、最快飞升轮次、六脉胜场柱状分布与近 20 局历史种子一键复制；
//    - `'table'`      : 动态星盘牌桌主舞台，对底层究竟是单机 `LocalTransport`、本地多窗 `DevWsTransport` 还是线上 `SteamSdrTransport` 完全零分支同构消费！
// 2. 传输会话与后台定时器防泄漏铁律：
//    - 任何开新单机局（`handleStartSinglePlayer`）、开拟真补位天梯局（`handleStartAiFilledRanked`）、读档续玩（`handleResumeSave`）或退回主殿（`handleExitToHub`）前，
//      第一行语句必须先调用 `activeTransport?.disconnect()` 彻底销毁旧房间的 AI 思考定时器与 WebSocket/SDR 句柄，严防后台幽灵对局串改自动存档！
// 3. 对局元数据上下文（`MatchMetaContext`）透传契约：
//    - `App` 在拉起牌桌时记录 `{ mode: 'solo' | 'ranked' | 'online', seed, difficulty, tribulationTier }` 传入 `<GameTable />`；
//    - 牌桌暂停菜单据此展示可一键复制的本局 `Seed` 并决定是否开放【同配置重新开局】（仅 `mode === 'solo'` 开放）；
//    - 牌桌终局仙榜据此调用 `settleFinishedMatchToProfile` 精准决定是否执行天梯段位道星加减、是否解锁更高阶【九天劫数】以及写入历史仙榜。
// 4. 全局设置与原生宿主双向同步链：
//    - 初始化时同步调用 `loadDisplayPreferences()` + `applyAndSaveDisplayPreferences(initial)`，首帧渲染前即将 `--ui-zoom`、全局震屏锁与三轨混音增益注入到位；
//    - 桌面端挂载时通过 `window.xianxiaBridge?.setFullscreen(displayPrefs.fullscreen)` 自动进入贴合 Windows 主屏幕原生分辨率的无边框全屏模式；
//    - `SettingsModal`、`RulebookModal` 与 `CreditsModal` 统一挂载在顶层 Fragment 末尾，使得玩家无论身处太虚主殿还是在激烈牌局按下 `ESC -> 系统设置` 或 `? -> 仙门律典`，
//      修改字号、切全屏、拖音量滑块或切中英文均保持 100% 状态同源且不重置底层牌桌画布！
// 5. 首次启动新手引导非强制原则（Anti-Friction Onboarding）：
//    - 仅当 `!prof.prologueCompleted && !prof.prologuePromptDismissed` 时弹出温柔邀请函；
//    - 一旦玩家点击右上角“我是桌游老手，直接进入太虚主殿”或通关序章，`prologuePromptDismissed` 立即持久化落盘，后续启动永不重复弹窗打扰（可在设置中手动点重置引导恢复）。
// 6. 单机重开（onRestartSolo）与确定性种子刷新契约：
//    - `lastSoloSetup` 缓存玩家最近一次在「择道备战室」确认的流派、人数、AI 难度与劫数词条；
//    - 当玩家在单机局内按 `ESC` 点击【同配置重新开局】时，自动剥离旧局的 `customSeed`（置为 `undefined`）以重新采纳 `Date.now() >>> 0` 新种子，
//      避免玩家重开新局却抽到与上局一模一样的起手五张牌。
// 7. 论道天梯双轨入局收敛说明（真人在线 vs 同段位拟真补位）：
//    - 路径 A（在线天梯匹配凑齐真人开局）：由 `RankedMatchScreen` 移交活跃 `DevWsTransport` 与首包 `StateSyncEnvelope`，标记 `matchMeta.mode = 'ranked'`；
//    - 路径 B（寻访满 20s 或离线环境点击同段位拟真道友补位）：由 `handleStartAiFilledRanked` 拉起本地 4 人 `LocalTransport` 并同样标记 `matchMeta.mode = 'ranked'`；
//    - 两条路径进入 `<GameTable />` 后完全共享相同的终局 `settleFinishedMatchToProfile` 天梯记星结算器，确保任何时段冲段体验闭环不断裂。
// 8. 存档恢复元数据还原细节（handleResumeSave）：
//    - 从本地或 Steam Cloud 恢复未完结单机牌局时，直接从 `savedSnapshot.fullState` 提取当时保存的 `rngState` 与 `aiDifficulty`，
//      并按玩家当前面板激活的 `animSpeed` 或 `fastSkipAiAnim` 动态注入 AI 节拍延迟（极速 `180ms` / 标准 `400ms`），读档后无需重调倍速。
// 9. 双语热切换异常免疫（registerLocaleBundle）：
//    - 模块顶层在首次加载时预注册 `en-US.json` 英文词条包；外层 `try / catch` 确保即使未来开发期新增卡牌尚未补齐英文翻译，
//      也不会在顶层模块求值阶段阻断默认简体中文（`zh-CN`）主界面的正常启动。
// 10. 全局模态层互斥与叠加层级关系：
//    - 首次启动序章邀请函：`z-index: 108`（仅在 `screen === 'hub'` 时展示）；
//    - 系统设置中心（`SettingsModal`）与制作鸣谢（`CreditsModal`）：`z-index: 110`；
//    - 仙门律典（`RulebookModal`）：`z-index: 112`（最高阅读优先级，支持在设置或暂停菜单之上随时查阅规则）。
// 11. 典型场景路由切换数据流样例：
//    - 启动流：`screen='boot'` -> `BootSplashScreen` 完成云档合并回调 `onBootComplete` -> 切换 `screen='hub'`（新玩家同时置 `showOnboardingInvite=true`）；
//    - 试炼流：新玩家点“开启序章” -> `setTrialEntryStageId('prologue')` + `setScreen('trials')` -> 通关点返回 -> `setTrialEntryStageId(null)` + `setScreen('hub')`；
//    - 秘境流：主殿点“秘境历练” -> `screen='prep'` -> 点“踏入太虚星盘” -> `handleStartSinglePlayer(cfg)` -> `screen='table'` -> 终局凯旋 -> `handleExitToHub()`。
// 12. 浏览器与 Electron 双宿主兼容守卫：
//    - 所有访问 `window.xianxiaBridge` 的原生窗口全屏与 Steam 状态调用均带 `typeof window !== 'undefined'` 与可选链 `?.` 保护，
//      确保同一套前端构建产物既能打包进 `WendingYuanying.exe`，也能在 `npm run dev` 浏览器端 100% 满功能运行。
// 13. 顶层重渲染开销控制：
//    - `App` 仅持有粗粒度路由枚举与全局偏好配置，绝不订阅牌桌内部的每步 `StateSyncEnvelope` 或鼠标悬停微状态；
//    - 牌局进行期间的数百次出牌、走位与悬停更新完全封闭在 `<GameTable />` 与 `<CardInspectOverlay />` 子树内部消化，顶层容器零无效重绘。
// 14. 音频上下文解锁衔接：
//    - 用户在 `BootSplashScreen` 点击跳过或在 `MainHubScreen` 点击任意模式传送阵时，`audioBus` 即在真实用户手势内完成 WebAudio 初始化，杜绝浏览器自动播放静音拦截。
// 15. 跨屏幕字号即时响应：
//    - `handleCycleFontZoom` 与 `SettingsModal` 共用 `handleUpdatePrefs`，写入 `document.documentElement` 的 `--ui-zoom` 对十大屏幕全部即时生效；
// 16. 存档与生涯状态解耦原则：
//    - `savedSnapshot`（单局中途自动存档）与 `PlayerProfileData`（跨局永久生涯道果、成就、外观与天梯段位）分存两套独立文件与存储键；
//    - 单局完结清档（`clearSinglePlayerSnapshot`）仅抹除单局进度，绝不触碰生涯道果档案；
//    - 反之玩家在设置中心点击“重置新手引导提示”仅复位生涯档案中的 `seenSmartTips` 与 `prologuePromptDismissed`，绝不破坏正在进行中的单局存档！
// 17. 组件树出口整洁度契约：
//    - 所有屏幕切换均采用条件短路挂载（非 `display: none` 常驻），离开某屏幕瞬间自动释放其子树 DOM 与局部事件监听，保持极低内存基线。

import React, { useEffect, useState } from 'react';
import enUSRaw from '../../locales/en-US.json';
import { resolveBoardAssetUrl } from '../data/asset-resolver';
import {
  getLocale,
  registerLocaleBundle,
  setLocale,
  type LocaleBundle,
} from '../data/i18n';
import { getProfileSync, saveProfile } from '../data/profile-store';
import { LocalTransport, loadSinglePlayerSnapshot } from '../net/local-transport';
import { audioBus } from '../presentation/audio/audio-bus';
import { presentationDirector } from '../presentation/director';
import type { GameTransport, SaveSnapshot, StateSyncEnvelope } from '../shared/transport';
import type { LocaleCode } from '../shared/types';
import { CreditsModal } from './modals/CreditsModal';
import { RulebookModal } from './modals/RulebookModal';
import { SettingsModal } from './modals/SettingsModal';
import { BootSplashScreen } from './screens/BootSplashScreen';
import { CompendiumScreen } from './screens/CompendiumScreen';
import { GameTable, type MatchMetaContext } from './screens/GameTable';
import { LobbyBrowser } from './screens/LobbyBrowser';
import { MainHubScreen } from './screens/MainHubScreen';
import { MatchHistoryScreen } from './screens/MatchHistoryScreen';
import {
  buildSinglePlayerSeats,
  buildTribulationModifiers,
  ModePrepScreen,
  type SinglePlayerSetupConfig,
} from './screens/ModePrepScreen';
import { ProfileDaoScreen } from './screens/ProfileDaoScreen';
import { RankedMatchScreen } from './screens/RankedMatchScreen';
import { TutorialTrialScreen } from './screens/TutorialTrialScreen';
import {
  applyAndSaveDisplayPreferences,
  loadDisplayPreferences,
  syncWindowDisplayMode,
  type DisplayPreferences,
} from './state/display-prefs';

try {
  registerLocaleBundle('en-US', enUSRaw as LocaleBundle);
} catch {
  // 语言包预注册保护
}

type AppScreen =
  | 'boot'
  | 'hub'
  | 'prep'
  | 'ranked'
  | 'lobby'
  | 'trials'
  | 'compendium'
  | 'profile'
  | 'history'
  | 'table';

export const App: React.FC = () => {
  const [screen, setScreen] = useState<AppScreen>('boot');
  const [locale, setLocaleState] = useState<LocaleCode>(getLocale());
  const [animSpeed, setAnimSpeed] = useState<1 | 2>(1);
  const [displayPrefs, setDisplayPrefs] = useState<DisplayPreferences>(() => {
    const initial = loadDisplayPreferences();
    applyAndSaveDisplayPreferences(initial);
    return initial;
  });

  const [savedSnapshot, setSavedSnapshot] = useState<SaveSnapshot | null>(null);
  const [savedRankedSnapshot, setSavedRankedSnapshot] = useState<SaveSnapshot | null>(null);
  const [activeTransport, setActiveTransport] = useState<GameTransport | null>(null);
  const [initialEnvelope, setInitialEnvelope] = useState<StateSyncEnvelope | null>(null);
  const [matchMeta, setMatchMeta] = useState<MatchMetaContext | undefined>(undefined);
  const [lastSoloSetup, setLastSoloSetup] = useState<SinglePlayerSetupConfig | null>(null);
  const [trialEntryStageId, setTrialEntryStageId] = useState<'prologue' | null>(null);
  // 递增会话键：确保每次同配置重开、切换模式或读档续玩时完整重挂载 GameTable，零残留旧局战报与引用
  const [tableSessionKey, setTableSessionKey] = useState(0);

  const [steamStatus, setSteamStatus] = useState<{ available: boolean; playerName: string }>({
    available: false,
    playerName: '问道散修',
  });
  const [showOnboardingInvite, setShowOnboardingInvite] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [rulebookOpen, setRulebookOpen] = useState(false);
  const [creditsOpen, setCreditsOpen] = useState(false);

  // 桌面端启动时同步应用窗口模式与分辨率档位，并将主殿/牌桌背景图转换为基于当前文档基准的完整绝对 URL 注入根 CSS 变量：
  // 踩坑防护（Why）：打包后样式表位于 `dist/assets/index-*.css`，若往 CSS 变量写入相对路径 `url("./assets/board/table_bg.webp")`，
  // 浏览器会相对于 CSS 所在子目录解析为 `dist/assets/assets/board/table_bg.webp` 导致加载失败回退纯色；转为 `new URL(..., window.location.href)` 可同时在 HTTP 与 Electron `file://` 下 100% 命中！
  useEffect(() => {
    void syncWindowDisplayMode(displayPrefs.fullscreen, displayPrefs.resolution);
    if (typeof document !== 'undefined' && typeof window !== 'undefined') {
      const toAbsCssUrl = (rel: string | null): string | null => {
        if (!rel) return null;
        try {
          return `url("${new URL(rel, window.location.href).href}")`;
        } catch {
          return `url("${rel}")`;
        }
      };
      const hubBg = toAbsCssUrl(resolveBoardAssetUrl('hub_bg'));
      const tableBg = toAbsCssUrl(resolveBoardAssetUrl('table_bg'));
      if (hubBg) {
        document.documentElement.style.setProperty('--hub-bg-image', hubBg);
      }
      if (tableBg) {
        document.documentElement.style.setProperty('--table-bg-image', tableBg);
      }
    }
    // 订阅原生窗口 F11 / OS 全屏状态变更推送，保持设置中心开关与真实窗口状态实时对齐
    const unsubFullscreen =
      typeof window !== 'undefined'
        ? window.xianxiaBridge?.onFullscreenChanged?.((full) => {
            setDisplayPrefs((prev) => {
              if (prev.fullscreen === full) return prev;
              const updated = { ...prev, fullscreen: full };
              applyAndSaveDisplayPreferences(updated);
              return updated;
            });
          })
        : undefined;
    return () => {
      if (typeof unsubFullscreen === 'function') {
        unsubFullscreen();
      }
    };
  }, []);

  // 全局顶层模态 ESC 捕获层：当仙门律典、系统设置或制作鸣谢打开时，优先在捕获阶段消费 Escape 关闭最顶层弹窗，避免穿透到底层 GameTable 误开关暂停菜单
  useEffect(() => {
    if (!rulebookOpen && !settingsOpen && !creditsOpen) return;
    const onKeyCapture = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      e.stopImmediatePropagation();
      if (rulebookOpen) {
        setRulebookOpen(false);
      } else if (settingsOpen) {
        setSettingsOpen(false);
      } else if (creditsOpen) {
        setCreditsOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyCapture, true);
    return () => window.removeEventListener('keydown', onKeyCapture, true);
  }, [rulebookOpen, settingsOpen, creditsOpen]);

  // 每次返回太虚主殿时自动刷新单机未完结存档快照，并按当前所处大殿平滑切换对应场景国风配乐
  useEffect(() => {
    if (screen === 'boot' || screen === 'hub') {
      audioBus.setBgmScene('main_theme');
    } else if (screen !== 'table' && !(screen === 'trials' && trialEntryStageId !== null)) {
      // 藏经阁、洞府道果、天机仙榜、择道备战室、天梯寻道与试炼选择列表页切换至清幽古琴曲 bgm_sanctuary；
      // 若是直通序章牌桌（trialEntryStageId !== null），直接跳过中间曲交由 GameTable 独占接管 bgm_table
      audioBus.setBgmScene('bgm_sanctuary');
    }
    if (screen === 'hub') {
      void loadSinglePlayerSnapshot('solo').then((snap) => setSavedSnapshot(snap));
    } else if (screen === 'ranked') {
      void loadSinglePlayerSnapshot('ranked').then((snap) => setSavedRankedSnapshot(snap));
    }
  }, [screen]);

  const handleUpdatePrefs = (next: DisplayPreferences) => {
    setDisplayPrefs(next);
    applyAndSaveDisplayPreferences(next);
  };

  const handleChangeLocale = (next: LocaleCode) => {
    setLocale(next);
    setLocaleState(next);
  };

  const handleChangeSpeed = (speed: 1 | 2) => {
    presentationDirector.setSpeedScale(speed);
    setAnimSpeed(speed);
  };

  // 启动单机秘境历练对局（支持自定义天机种子、四档难度与九天劫数 1~5 阶挑战词条）
  const handleStartSinglePlayer = (cfg: SinglePlayerSetupConfig) => {
    activeTransport?.disconnect();
    setLastSoloSetup(cfg);
    const seed = cfg.customSeed ?? Date.now() >>> 0;
    const seats = buildSinglePlayerSeats(cfg, locale === 'en-US');
    const aiDelay = animSpeed === 2 || displayPrefs.fastSkipAiAnim ? 180 : 400;
    const transport = LocalTransport.startNewGame(
      'human_0',
      {
        matchId: `sp_${Date.now()}`,
        seed,
        seats,
        aiDifficulty: cfg.difficulty,
        challengeModifiers: cfg.challengeModifiers,
      },
      aiDelay,
      {
        mode: 'solo',
        seed,
        difficulty: cfg.difficulty,
        tribulationTier: cfg.tribulationTier,
      },
    );
    setMatchMeta({
      mode: 'solo',
      seed,
      difficulty: cfg.difficulty,
      tribulationTier: cfg.tribulationTier,
    });
    setInitialEnvelope(null);
    setActiveTransport(transport);
    setTableSessionKey((k) => k + 1);
    setScreen('table');
  };

  // 启动同段位拟真 AI 补位的论道天梯对局（正常计入天梯段位道星升降，并将 mode='ranked' 写入存档防退回主殿洗分）
  const handleStartAiFilledRanked = (cfg: {
    humanLineage: SinglePlayerSetupConfig['humanLineage'];
    difficulty: SinglePlayerSetupConfig['difficulty'];
  }) => {
    activeTransport?.disconnect();
    const prof = getProfileSync();
    const seed = Date.now() >>> 0;
    const seats = buildSinglePlayerSeats(
      {
        playerCount: 4,
        humanLineage: cfg.humanLineage,
        humanName: prof.daoName,
      },
      locale === 'en-US',
    );
    const tier = cfg.difficulty === 'tribulation' ? 1 : 0;
    const aiDelay = animSpeed === 2 || displayPrefs.fastSkipAiAnim ? 180 : 400;
    const transport = LocalTransport.startNewGame(
      'human_0',
      {
        matchId: `ranked_${Date.now()}`,
        seed,
        seats,
        aiDifficulty: cfg.difficulty,
        challengeModifiers: buildTribulationModifiers(tier),
      },
      aiDelay,
      {
        mode: 'ranked',
        seed,
        difficulty: cfg.difficulty,
        tribulationTier: tier,
      },
    );
    setMatchMeta({
      mode: 'ranked',
      seed,
      difficulty: cfg.difficulty,
      tribulationTier: tier,
    });
    setInitialEnvelope(null);
    setActiveTransport(transport);
    setTableSessionKey((k) => k + 1);
    setScreen('table');
  };

  const handleResumeSave = (targetSnap?: SaveSnapshot | null) => {
    const snap = targetSnap ?? savedSnapshot;
    if (!snap) return;
    activeTransport?.disconnect();
    const aiDelay = animSpeed === 2 || displayPrefs.fastSkipAiAnim ? 180 : 400;
    const transport = LocalTransport.resumeSavedGame(snap, aiDelay);
    const restoredMode = snap.matchMeta?.mode === 'ranked' ? 'ranked' : 'solo';
    setMatchMeta({
      mode: restoredMode,
      seed: snap.matchMeta?.seed ?? snap.fullState.rngState,
      difficulty: snap.fullState.aiDifficulty ?? 'normal',
      tribulationTier: snap.matchMeta?.tribulationTier ?? 0,
    });
    setInitialEnvelope(null);
    setActiveTransport(transport);
    setTableSessionKey((k) => k + 1);
    setScreen('table');
  };

  const handleExitToHub = () => {
    activeTransport?.disconnect();
    setActiveTransport(null);
    setInitialEnvelope(null);
    setTrialEntryStageId(null);
    setScreen('hub');
  };

  const dismissOnboardingPrompt = () => {
    const cur = getProfileSync();
    saveProfile({ ...cur, prologuePromptDismissed: true });
    setShowOnboardingInvite(false);
  };

  const isZh = locale === 'zh-CN';

  return (
    <>
      {screen === 'boot' && (
        <BootSplashScreen
          locale={locale}
          onBootComplete={(res) => {
            setSteamStatus({ available: res.steamAvailable, playerName: res.steamName });
            const prof = getProfileSync();
            if (!prof.prologueCompleted && !prof.prologuePromptDismissed) {
              setShowOnboardingInvite(true);
            }
            setScreen('hub');
          }}
        />
      )}

      {screen === 'hub' && (
        <MainHubScreen
          locale={locale}
          savedSnapshot={savedSnapshot}
          steamStatus={steamStatus}
          onOpenRanked={() => setScreen('ranked')}
          onOpenOnlineLobby={() => setScreen('lobby')}
          onOpenSoloPrep={() => setScreen('prep')}
          onOpenTrials={() => {
            setTrialEntryStageId(null);
            setScreen('trials');
          }}
          onResumeSave={() => handleResumeSave(savedSnapshot)}
          onOpenCompendium={() => setScreen('compendium')}
          onOpenProfileDao={() => setScreen('profile')}
          onOpenRulebook={() => setRulebookOpen(true)}
          onOpenMatchHistory={() => setScreen('history')}
          onOpenSettings={() => setSettingsOpen(true)}
          onOpenCredits={() => setCreditsOpen(true)}
        />
      )}

      {screen === 'prep' && (
        <ModePrepScreen
          locale={locale}
          onStartMatch={handleStartSinglePlayer}
          onBack={() => setScreen('hub')}
        />
      )}

      {screen === 'ranked' && (
        <RankedMatchScreen
          locale={locale}
          savedRankedSnapshot={savedRankedSnapshot}
          onResumeRankedSave={() => handleResumeSave(savedRankedSnapshot)}
          onStartOnlineRanked={(t, env) => {
            setMatchMeta({ mode: 'ranked', seed: 0, difficulty: 'hard', tribulationTier: 0 });
            setInitialEnvelope(env);
            setActiveTransport(t);
            setTableSessionKey((k) => k + 1);
            setScreen('table');
          }}
          onStartAiFilledRanked={handleStartAiFilledRanked}
          onBack={() => setScreen('hub')}
        />
      )}

      {screen === 'lobby' && (
        <LobbyBrowser
          defaultPlayerName={getProfileSync().daoName || steamStatus.playerName}
          locale={locale}
          onMatchStarted={(t, env) => {
            setMatchMeta({ mode: 'online', seed: 0, difficulty: 'normal', tribulationTier: 0 });
            setInitialEnvelope(env);
            setActiveTransport(t);
            setTableSessionKey((k) => k + 1);
            setScreen('table');
          }}
          onBack={() => setScreen('hub')}
        />
      )}

      {screen === 'trials' && (
        <TutorialTrialScreen
          locale={locale}
          displayPrefs={displayPrefs}
          animSpeed={animSpeed}
          initialStageId={trialEntryStageId}
          onOpenSettings={() => setSettingsOpen(true)}
          onOpenRulebook={() => setRulebookOpen(true)}
          onBackToHub={() => {
            setTrialEntryStageId(null);
            setScreen('hub');
          }}
        />
      )}

      {screen === 'compendium' && (
        <CompendiumScreen locale={locale} onBack={() => setScreen('hub')} />
      )}

      {screen === 'profile' && (
        <ProfileDaoScreen locale={locale} onBack={() => setScreen('hub')} />
      )}

      {screen === 'history' && (
        <MatchHistoryScreen locale={locale} onBack={() => setScreen('hub')} />
      )}

      {screen === 'table' && activeTransport && (
        <GameTable
          key={tableSessionKey}
          transport={activeTransport}
          initialEnvelope={initialEnvelope}
          matchMeta={matchMeta}
          displayPrefs={displayPrefs}
          locale={locale}
          animSpeed={animSpeed}
          onOpenSettings={() => setSettingsOpen(true)}
          onOpenRulebook={() => setRulebookOpen(true)}
          onRestartSolo={
            lastSoloSetup && matchMeta?.mode === 'solo'
              ? () => handleStartSinglePlayer({ ...lastSoloSetup, customSeed: undefined })
              : undefined
          }
          onExitToMenu={handleExitToHub}
        />
      )}

      {/* 首次启动温柔新手引导邀请函（推荐体验 3 分钟飞升序章，右上角允许桌游老手一键直入主殿） */}
      {showOnboardingInvite && screen === 'hub' && (
        <div className="xx-modal-backdrop" style={{ zIndex: 108 }}>
          <div
            className="xx-modal-scroll"
            style={{ width: 'min(calc(600 * var(--u)), 92vw)', textAlign: 'center' }}
          >
            <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
              <button
                className="xx-btn"
                style={{ fontSize: '0.84em', color: '#94a3b8' }}
                onClick={dismissOnboardingPrompt}
              >
                {isZh ? '我是桌游老手，直接进入太虚主殿 →' : 'I am a veteran, skip to Main Hub →'}
              </button>
            </div>
            <div>
              <div style={{ fontSize: '2.4em' }}>🕯️</div>
              <h2 style={{ margin: '6px 0', color: '#facc15', fontFamily: 'var(--font-serif)' }}>
                {isZh ? '欢迎来到《修仙第一步》· 开启 3 分钟手把手教学？' : 'Welcome! Play the 3-Min Guided Prologue?'}
              </h2>
              <p style={{ color: '#e2e8f0', lineHeight: 1.6, margin: '8px 0 0' }}>
                {isZh
                  ? '在《初入仙门》强引导教学中，我们会手把手带你体验星盘走棋步数、出牌顺序抉择、打怪买牌、法宝与流派心法升级、二十一阶连续突破，以及结束回合弃牌自动洗回手牌的完整循环！通关即赠称号【初问大道】与卡背【青锋剑韵】。'
                  : 'Learn the deck cycle & route planning step-by-step across every board zone to unlock [Dao Initiate] & [Azure Sword]!'}
              </p>
            </div>
            <div style={{ display: 'flex', justifyContent: 'center', gap: 14, marginTop: 6 }}>
              <button
                className="xx-btn xx-btn-gold"
                style={{ padding: '12px 26px', fontSize: '1.08em' }}
                onClick={() => {
                  setShowOnboardingInvite(false);
                  setTrialEntryStageId('prologue');
                  setScreen('trials');
                }}
              >
                ⚔️ {isZh ? '开启《初入仙门》序章（推荐）' : 'Start Prologue (Recommended)'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 全局共享模态层：设置中心、仙门律典、鸣谢名录 */}
      {settingsOpen && (
        <SettingsModal
          prefs={displayPrefs}
          locale={locale}
          animSpeed={animSpeed}
          onUpdatePrefs={handleUpdatePrefs}
          onChangeLocale={handleChangeLocale}
          onChangeAnimSpeed={handleChangeSpeed}
          onClose={() => setSettingsOpen(false)}
        />
      )}

      {rulebookOpen && (
        <RulebookModal locale={locale} onClose={() => setRulebookOpen(false)} />
      )}

      {creditsOpen && (
        <CreditsModal locale={locale} onClose={() => setCreditsOpen(false)} />
      )}
    </>
  );
};
