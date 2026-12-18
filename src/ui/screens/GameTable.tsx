// 牌桌主舞台总装屏幕组件（src/ui/screens/GameTable.tsx，L6 界面层）。
// 职责与商业化特性（v0.3.0）：
// 1. 协调挂载按需休眠的 PixiStarBoard 星图舞台、阶段视觉聚光灯、六大 HUD 模块、2.2× 高清检视器与可收起博弈卷轴（ModalRouter）；
// 2. 完整支持 Steam 桌面键鼠快捷键：ESC（暂停菜单 / 关闭检视窗）、1~6（快捷打出手牌）、Space（结束本回合）、Tab（轮换仙市页签）、?（仙门律典）；
// 3. 托管首次实战机制智能微提示（Smart Tips，非阻塞右下轻提示，展示一次后自动记入生涯档案）与终局两段式道果结算。
//
// 牌桌主舞台渲染生命周期、性能隔离、键鼠热键防误触与生涯结算架构全解（供后续 AI 扩展牌桌观战或回放控制器查阅）：
// 1. 三栏黄金分割网格与零整树重绘性能隔离契约：
//    - 顶栏 `<TopSeatsBar />`：渲染 2~4 席位真实道号头像、Lv3 转职威名、宗门遁令、联机烧绳秒表与快捷传音气泡，点击任一席位唤出 `<PlayerInspectModal />` 看对手暗藏纳戒与公开弃牌堆；
//    - 左中 `<PixiStarBoard />`：延迟至首帧权威 `view` 抵达使 `.xx-board-canvas-host` 实际进入 DOM 后挂载；平时静态思考期 WebGL Ticker 完全挂起（`0% GPU` 待机），
//      节点悬停信号不走本组件 `useState`，而是直写 `inspect-context` 外部微存储唤醒左下 `<CardInspectOverlay />`（同步携带节点野生灵草数与动态奇遇迷雾标记），父树重绘次数严格为 0！
//    - 右栏三叠坞：`<MarketPanel />`（原位补牌仙市三页签）+ `<CultivationDock />`（前人余韵/主动烧草冲关 + 法宝坞 + 常驻功法升级条件进度）+ `<ChronicleLog />`（词条可悬停检视的富文本战报）；
//    - 底栏 `<HandFanBar />`：四维资源脉冲球 + 1.6° 微弧扇形推牌手牌区 + 一键倾泻基础牌与防漏打结束回合保护。
// 2. 阶段视觉聚光灯（Phase Spotlight）引导系统：
//    - 当轮到本机玩家且处于 `TURN_MOVE` 星图走位阶段时，根布局自动挂载 `.spotlight-move` 高亮星盘金色呼吸边框并微压暗右侧仙市干扰；
//    - 走位落定切入 `TURN_ACTION` 运功博弈阶段时，聚光灯平滑转移至 `.spotlight-action` 点亮底部扇形手牌操控台。
// 3. Steam 桌面键鼠热键优先级栈与防手滑设计（`onKeyDown`）：
//    - 输入框保护：当焦点位于任何 `INPUT / TEXTAREA` 时自动放行全部按键；
//    - `[ESC]` 逐层剥洋葱关闭：优先关闭已打开的对手检视窗（`inspectPlayerId`）或牌堆检视窗（`pileModal`），均无打开时才切换 `<PauseMenuModal />` 局内暂停菜单；
//    - `[?]` 键（含 `Shift + /`）：任意时刻一键呼出《仙门律典》六卷图文规则手册；
//    - `[Tab]` 键：无二级弹窗遮挡时递增 `marketTabTick` 轮换右侧天机宝阁【当前环 -> 跨环侦察 -> 万宝坊市】页签；
//    - `[1 ~ 6]` 数字键：仅在本人常规 `TURN_ACTION` 阶段且无挂起选择弹窗时，直接打出对应槽位下标（0..5）的可打出扇形手牌；
//    - `[Space]` 空格键防误触红线：仅当本人处于 `TURN_ACTION` 且**手牌中已无任何可打出的牌**（`!hasPlayableHand`）时按空格才直接触发 `END_TURN`，
//      彻底杜绝玩家打字习惯误碰空格键把满手未打的灵力牌直接弃光！
// 4. 极速跳过 AI 回合（`fastSkipAiAnim`）与联机快捷传音气泡生命周期：
//    - 当玩家在设置中开启“极速 AI 回合”后，凡收到 `envelope.view.priorityPlayerId !== myId` 的 AI 行动事件帧，临时将 `presentationDirector` 切至 `2x` 高速播完再恢复玩家原设倍速；
//    - 收到权威端广播的 `envelope.quickChat` 时，在发言席位名下挂载 `4200ms` 自动消散的仙侠传音气泡，且通过闭包比对 `prev[playerId] === emoteId` 防止新气泡被旧定时器提前擦除。
// 5. 第三阶段实战首遇智能微提示（Smart Onboarding Tips）与终局幂等结算：
//    - 实时侦测玩家生涯首次遭遇【场外杀人夺宝询问（提示可暂收看桌面）】【可主动烧草抵 3 灵冲关】【0 遁令停在山门外（提示退 1 步入宗门免费补令）】三大关键实战节点，
//      在右下角弹出一次非阻塞青玉轻提示并立即调用 `markSmartTipSeen` 记入档案永不复读；
// 6. v0.3.7 围桌沉浸式双列席位、6.0 秒高潮战果金榜与 300 条置顶天机战报契约：
//    - 星盘舞台 `.xx-board-arena` 采用 `左席位列 (BoardSideSeats left) + 中央等比星盘画布 + 右席位列 (BoardSideSeats right)` 围桌布局，彻底取消横跨顶部的旧版席位条；
//    - 凡发生外圈主动挑战胜负、跨回合杀人夺宝截胡/护宝反杀，或捏碎【宗门遁令】化虹避战，均在屏幕上方居中弹出持续 `6.0s`（前 `5.4s` 保持 100% 清晰不透明，支持单击提前收起与 `onAnimationEnd` 自清理）的战果揭晓金榜；
//    - `transport.onSync` 订阅严格仅依赖 `[transport]` 实例并按 `lastEventStateVersionRef` 幂等消费事件帧，确保局内热切语言或动画倍速绝不重播历史音效与弹窗，且天机战报保留最近 `300` 条记录并始终置顶显示最新战况；
//    - 当 `matchMeta?.mode === 'tutorial'`（序章与试炼残局）时，终局跳过 `settleFinishedMatchToProfile`，杜绝教学关污染正式生涯胜率或刷取正式对局成就。
// 7. 动作提交异常兜底与失步自愈（handleDispatch）：
//    - 所有经由 `transport.sendAction(action)` 发往本地或远端权威房间的动作均挂载 `.catch()` 拒绝捕获与 `ui_deny` 轻音效；
//    - 若联机网络抖动导致客机在优先权切换边缘双击送出过期动作，房主 `RoomController.sendRejectionToPlayer` 会单播携带 `actionRejected` 的最新权威快照，
//      本组件收到后即时弹出温和对齐提示并刷新盘面，保证前后端状态机永远零失步、零未捕获 Promise 报错。
// 8. 组件卸载与重开局资源回收清单：
//    - 顶层 `App` 与 `TutorialTrialScreen` 在每次新开对局、同配置重开或重置试炼关卡时均递增 `<GameTable key={...} />`，
//      配合卸载清理钩子一次性销毁 `PixiStarBoard` WebGL 上下文、`quickChatTimersRef` 传音气泡定时器与 `duelClimaxTimerRef` 战果金榜定时器，确保新局零旧战报残留。
// 9. 多情绪动态配乐切换防抖约定：
//    - 牌桌日常走棋与出牌播放 `bgm_table`；一旦场上任一修士挂起 `tribulationPending` 问鼎护道或进入雷劫决断即切入紧张雷鸣曲 `bgm_tribulation`；
//    - 进入杀人夺宝、宗门遁令、五维对决反应或万宝坊市竞拍时切入古筝激战曲 `bgm_duel`；终局落定瞬间奏响单次完结短曲 `jingle_victory / jingle_defeat`。
//    - 对局单次结算锁（`settledMatchIdRef`）：当 `phase === 'GAME_OVER'` 抵达时，结合单局内累计捕获的 `matchSnatchWinsRef`（夺宝胜场数）与 `usedEscapeTokenSuccessRef`（遁令成功脱身标记）
//      精确调用一次 `settleFinishedMatchToProfile`，将产出的经验、天梯道星与新解锁成就摘要送入 `<ModalRouter />` 驱动终局仙榜第二阶段庆典。
// 6. 星图画布异步挂载与 React 19 StrictMode 双重执行防护契约：
//    - 开发模式下 React StrictMode 会对 `useEffect` 执行“挂载 -> 立即清理卸载 -> 二次挂载”压力测试；
//    - 下方 `useEffect([hasView])` 在每次执行时创建独立局部实例 `const board = new PixiStarBoard()`，并在清理闭包中严格执行：
//      `setInspectedTarget(null)` -> `renderSwordTargetArc(null)` -> `board.destroy()` -> `boardRef.current = null`，
//      配合 `PixiStarBoard` 内部的 `this.destroyed` 异步中断守卫，确保无论热重载多少次，画布宿主内始终只有唯一一张干净的星盘 Canvas！
// 7. 闭包陈旧引用防护（`latestViewRef` & `dispatchRef`）：
//    - 由于 `PixiStarBoard.mount` 与 `window.addEventListener('keydown', ...)` 仅在挂载期绑定一次长生命周期回调，
//      若直接在回调闭包内捕获 React `view` state，会导致后续回合点击节点或按 `1~6` 快捷键读到第 1 回合的过期 `legalActions`；
//    - 因此通过每次渲染同步刷新的 `latestViewRef.current = view` 与 `dispatchRef.current = handleDispatch`，
//      既避免每回合反复销毁重建 WebGL 画布和全局键盘监听器，又保证任意时刻回调读到的永远是最新一帧权威状态！
// 8. 联机烧绳秒表高精度刷新策略：
//    - 仅当权威房间下发非空的 `turnDeadlineMs` 时才启动 `500ms` 间隔定时器计算 `Math.max(0, Math.ceil((turnDeadlineMs - Date.now()) / 1000))`；
//    - 单机秘境与试炼残局下 `turnDeadlineMs` 为 `undefined`，该 `useEffect` 直接短路不启动任何后台定时器，保持单机思考期绝对零 CPU 唤醒。
// 9. 战报历史滑动窗口裁剪：
//    - `setLogs(prev => [...prev.slice(-60), ...newEntries])` 将内存保留的战报总上限锁死在最近 60 条（`ChronicleLog` UI 默认倒序渲染最近 28 条），
//      防止极端长局或千步压力测试下前端日志数组无界增长。
// 10. 传输层多态透明验证：
//    - `transport.sendQuickChat` 通过可选属性探测：联机 `DevWsTransport / SteamSdrTransport` 自动在顶栏激活 `💬` 快捷传音按钮，
//      单机 `LocalTransport` 未定义该方法则自动隐藏 `💬` 按钮，无需写任何 `if (mode === ...)` 硬编码判断。
// 11. 子组件职责边界与布局锚点联动全表（供修改 CSS 或飞牌轨迹时核对）：
//    - `[data-vfx-anchor="res-qi"]`       : 位于 `<HandFanBar />` 左上灵力晶石球，接收打出产灵法术卡时的天青色飞牌流光落点；
//    - `[data-vfx-anchor="res-mana"]`     : 位于 `<HandFanBar />` 右上法力晶石球，既接收法力卡飞牌落点，又作为悬停斩妖/主动决斗时赤金飞剑瞄准弧线的发射起点；
//    - `[data-vfx-anchor="discard-pile"]` : 位于 `<HandFanBar />` 左下弃牌堆按钮，接收在 `<MarketPanel />` 购入新牌时的金色入袋飞牌落点；
//    - `[data-vfx-anchor="treasure-dock"]`: 位于 `<CultivationDock />` 中部常驻法宝坞，接收从手牌打出常驻法宝卡时的装备飞牌落点。
// 12. 三大模态检视层（牌堆 / 对手公开区 / 局内博弈卷轴）并行共存规则：
//    - `<DeckPileModal />`（查看本人无序抽牌堆统计、本人弃牌堆与全局放逐区）与 `<PlayerInspectModal />`（查看任意修士法宝、暗藏纳戒与公开弃牌堆）
//      均属于纯只读观察抽屉：即使当前正处于 `<ModalRouter />` 决断期（玩家点击了顶部【👁️ 暂收卷轴】），依然可以自由点开这两个检视窗查完牌再展开决断！
//    - `<PauseMenuModal />` 挂载于更高层级 `z-index: 105`，打开暂停菜单期间自动冻结牌桌 `1~6 / Space / Tab` 游戏热键，防止在菜单界面误打手牌。
// 13. 首帧加载态（`!view`）过渡保护：
//    - 单机 `LocalTransport` 具备同步回放最新帧机制，挂载首帧 `view` 即刻非空；
//    - 远端联机客机若在极弱网环境下首包 `StateSyncEnvelope` 尚在途中，先渲染居中金色提示“正在推演太虚星图…”，一旦首包到达立即切换完整三栏牌桌并自动触发 `PixiStarBoard.mount`。
// 14. 字号与语言切换对 WebGL 画布的即时同步（`useEffect([view, locale, displayPrefs.fontZoom])`）：
//    - 当玩家在局内点顶栏切换 `中/EN` 或切换 `100%/115%/130%` 字号时，除 React DOM 树自动重排外，显式通知 `boardRef.current?.renderView(view)`
//      即时重绘星盘中心文案与 16 颗星宿圆盘内的中英双语地名及灵草/奇遇光珠标签，实现 DOM 与 WebGL 双画布零延迟同步热切！
// 15. 高潮战果揭晓横幅（`duelClimaxBanner`）与瞬态决斗落幕补偿机制（v0.3.6）：
//    - 痛点背景：在 `COMBAT_REACTION` 阶段防守方点击【结印停手】（或 AI 在 420ms 后自动停手）瞬间，权威引擎调用 `concludePvpCombat`
//      将 `state.combat` 置为 `null`（若夺宝者获胜直接回 `TURN_ACTION`，若败者为 AI 则 420ms 后逃脱完毕同样回主回合），
//      导致 `<CombatDuelModal />` 在落槌同一帧即被卸载，玩家来不及看清最终总战力比分与被争夺重宝的归属去向；
//    - 补偿设计：本组件在 `transport.onSync` 消费 `envelope.events` 时，针对三类关键结算事件挂载持续 `2650ms` 的顶层战果金榜 `.xx-duel-climax-banner`：
//      ① `COMBAT_CONCLUDED (combatKind='snatch', snatchSucceeded=true)`  -> 琥珀金框 `🔥 杀人夺宝 · 横刀截胡！` + 最终比分 + 可悬停检视的《重宝卡名》；
//      ② `COMBAT_CONCLUDED (combatKind='snatch', snatchSucceeded=false)` -> 翠玉绿框 `🛡️ 护宝反杀 · 守住重宝！` + 最终比分 + 劫匪跳过下回合并败退提示；
//      ③ `ESCAPE_TOKEN_USED (kind='snatch', succeeded=true)`             -> 冰青玉框 `🪙 宗门遁令 · 化虹保宝！` + 遁令点数 + 劫匪扑空仍跳过下回合提示；
//      ④ `COMBAT_CONCLUDED (combatKind='active_attack')`                 -> 赤霞红框 `⚔️ 仙途决斗 · 胜负已分` + 双方总战力比分定格；
//    - 交互契约：战果金榜自身支持点击任意处提前收起（`onClick -> setDuelClimaxBanner(null)` 且同步清空 `setInspectedTarget(null)`），
//      金榜内的《卡牌名》药丸绑定 `onMouseEnter -> setInspectedTarget({ kind: 'card', cardId })`，方便玩家在夺宝结束后复盘刚才那张重宝的完整属性；
//    - 定时器生命周期：使用 `duelClimaxTimerRef` 保存唯一活跃的 `setTimeout` 句柄，连续触发新战斗或组件卸载时先行 `clearTimeout`，杜绝残留回调覆写新横幅。

import React, { useEffect, useRef, useState } from 'react';
import { getBundle } from '../../data/i18n';
import { loadGameDatabase } from '../../data/loader';
import {
  getProfileSync,
  markSmartTipSeen,
  settleFinishedMatchToProfile,
} from '../../data/profile-store';
import { audioBus } from '../../presentation/audio/audio-bus';
import { PixiStarBoard } from '../../presentation/board/pixi-board';
import { presentationDirector, type BattleLogEntry } from '../../presentation/director';
import type { GameAction } from '../../shared/actions';
import type { PostMatchSettlementSummary } from '../../shared/profile';
import type { GameTransport, RoomSeatInfo, StateSyncEnvelope } from '../../shared/transport';
import type { AiDifficulty, LocaleCode, PlayerView } from '../../shared/types';
import { CardInspectOverlay } from '../cards/CardInspectOverlay';
import { ChronicleLog } from '../hud/ChronicleLog';
import { CultivationDock } from '../hud/CultivationDock';
import { HandFanBar } from '../hud/HandFanBar';
import { MarketPanel } from '../hud/MarketPanel';
import { PhaseSpotlightBanner } from '../hud/PhaseSpotlightBanner';
import { BoardSideSeats } from '../hud/TopSeatsBar';
import type { TutorialHighlightZone } from '../../engine/tutorial-controller';
import { deriveTurnGuidance } from '../hud/turn-advisor';
import { DeckPileModal } from '../modals/DeckPileModal';
import { ModalRouter } from '../modals/ModalRouter';
import { PauseMenuModal } from '../modals/PauseMenuModal';
import { PlayerInspectModal } from '../modals/PlayerInspectModal';
import type { DisplayPreferences } from '../state/display-prefs';
import { buildNodeInspectTarget, setInspectedTarget } from '../state/inspect-context';

export interface MatchMetaContext {
  mode: 'solo' | 'ranked' | 'online' | 'tutorial';
  seed: number;
  difficulty: AiDifficulty;
  tribulationTier: number;
}

export interface GameTableProps {
  transport: GameTransport;
  initialEnvelope?: StateSyncEnvelope | null;
  matchMeta?: MatchMetaContext;
  tutorialHighlightZone?: TutorialHighlightZone;
  displayPrefs: DisplayPreferences;
  locale: LocaleCode;
  animSpeed: 1 | 2;
  onOpenSettings: () => void;
  onOpenRulebook: () => void;
  onRestartSolo?: () => void;
  onExitToMenu: () => void;
}

export const GameTable: React.FC<GameTableProps> = ({
  transport,
  initialEnvelope,
  matchMeta,
  tutorialHighlightZone = null,
  displayPrefs,
  locale,
  animSpeed,
  onOpenSettings,
  onOpenRulebook,
  onRestartSolo,
  onExitToMenu,
}) => {
  const isZh = locale === 'zh-CN';
  // PixiJS WebGL 星盘画布的 DOM 挂载宿主引用（卸载时确保调用 `board.destroy()` 彻底释放 GPU 纹理与上下文）
  const canvasHostRef = useRef<HTMLDivElement | null>(null);
  const boardRef = useRef<PixiStarBoard | null>(null);
  // 保持最新动作分发闭包的可变引用，避免每次 `view` 更新时重新解绑/挂载重量级 Pixi 画布实例
  const dispatchRef = useRef<(act: GameAction) => void>(() => {});

  // 权威房间下发的当前视角脱敏视图（对手暗手牌与未揭晓战斗法宝已在传输层裁剪为 `hidden_treasure`）
  const [view, setView] = useState<PlayerView | null>(initialEnvelope?.view ?? null);
  const [seats, setSeats] = useState<RoomSeatInfo[]>(initialEnvelope?.seats ?? []);
  const [hostId, setHostId] = useState<string>(initialEnvelope?.hostPlayerId ?? '');
  // 联机防烧绳绝对截止时间戳（单位：毫秒 `Date.now()` 基准；单机模式为 `undefined` 不显示倒计时）
  const [turnDeadlineMs, setTurnDeadlineMs] = useState<number | undefined>(
    initialEnvelope?.turnDeadlineMs,
  );
  // 距离 `turnDeadlineMs` 剩余的整秒数（每秒刷新，驱动顶栏 `⏳ Ns` 胶囊显示）
  const [turnRemainingSec, setTurnRemainingSec] = useState<number | null>(null);
  // 席位快捷传音瞬态映射表（键为 `playerId`，值为 `emoteId`，4.2 秒后自动移除隐藏气泡）
  const [quickChatBubbles, setQuickChatBubbles] = useState<Record<string, string>>({});
  // 牌桌右侧仙途战报富文本条目队列（上限保留最近 60 条，内含可悬浮检视的卡牌/奇遇/星宿标签片段）
  const [logs, setLogs] = useState<BattleLogEntry[]>([]);
  // 本人牌堆检视弹窗类型（`deck` 抽牌堆无序清单 / `discard` 弃牌堆 / `banished` 放逐区）
  const [pileModal, setPileModal] = useState<'deck' | 'discard' | 'banished' | null>(null);
  // 当前点击顶栏头像正在检视的任意修士 `playerId`（打开 `PlayerInspectModal` 查看其法宝、战利品与公开弃牌堆）
  const [inspectPlayerId, setInspectPlayerId] = useState<string | null>(null);
  const [pauseOpen, setPauseOpen] = useState(false);
  // 键盘 `Tab` 键循环切换左栏中央牌列（外圈机缘 / 内圈秘传 / 坊市压轴）的递增脉冲计数器
  const [marketTabTick, setMarketTabTick] = useState(0);
  // 局内情境首次智能锦囊浮条（如首次攒够破境灵力、首次遇坊市、首次遇杀人夺宝，触发后记入档案永不重复打扰）
  const [smartTipToast, setSmartTipToast] = useState<{ id: string; text: string } | null>(null);
  // 切入本人回合或本人场外决断瞬间的 1.35s 中央非阻塞鎏金流光横幅（「⚡ 轮到你的回合！」）
  const [turnBanner, setTurnBanner] = useState<{
    key: number;
    title: string;
    sub: string;
  } | null>(null);
  // 杀人夺宝、宗门遁令保宝与决斗落幕的 2.6s 高潮战果揭晓横幅（解决点完最后一下决斗弹窗 0ms 瞬秒消失导致没看清骰子比分与重宝归属的体验断层）
  const [duelClimaxBanner, setDuelClimaxBanner] = useState<{
    key: number;
    badge: string;
    title: string;
    detail: string;
    cardId?: string;
    cardName?: string;
    borderHex: string;
  } | null>(null);
  const duelClimaxTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const quickChatTimersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());
  const lastEventStateVersionRef = useRef<number>(-1);
  const prevOwnerKeyRef = useRef<string>('');
  // 终局两段式道果结算汇总数据（含道途经验增量、天梯星级升降与本局新解锁的成就及外观奖励）
  const [settlement, setSettlement] = useState<PostMatchSettlementSummary | null>(null);

  // 单局成就追踪计数器（本局成功杀人夺宝次数、是否成功靠宗门遁令脱身、是否真正零留场零献祭裸装渡劫、是否已结算归档防重入）
  const matchSnatchWinsRef = useRef(0);
  const usedEscapeTokenSuccessRef = useRef(false);
  const passedNakedTribulationRef = useRef(false);
  const settledMatchIdRef = useRef<string | null>(null);

  const latestViewRef = useRef<PlayerView | null>(view);
  latestViewRef.current = view;
  // 保持最新全局字号倍率、语种、AI 加速与对局模式引用，使 transport.onSync 仅需绑定一次而不因偏好切换重订阅重播旧事件
  const fontZoomRef = useRef(displayPrefs.fontZoom);
  fontZoomRef.current = displayPrefs.fontZoom;
  const tutZoneRef = useRef(tutorialHighlightZone);
  tutZoneRef.current = tutorialHighlightZone;
  const localeRef = useRef(locale);
  localeRef.current = locale;
  const fastSkipAiRef = useRef(displayPrefs.fastSkipAiAnim);
  fastSkipAiRef.current = displayPrefs.fastSkipAiAnim;
  const matchMetaRef = useRef(matchMeta);
  matchMetaRef.current = matchMeta;

  const handleDispatch = (action: GameAction) => {
    audioBus.play('ui_click');
    void transport.sendAction(action).catch(() => {
      audioBus.play('ui_deny');
    });
  };
  dispatchRef.current = handleDispatch;

  // 待首帧 view 就绪后挂载 PixiStarBoard 并连接节点悬停高清检视（同步传递野生灵草与动态奇遇迷雾状态）
  const hasView = view !== null;
  useEffect(() => {
    const el = canvasHostRef.current;
    if (!hasView || !el) return;
    const board = new PixiStarBoard();
    boardRef.current = board;
    void board
      .mount(
        el,
        (act) => dispatchRef.current(act),
        (hoveredNodeId) => {
          const cur = latestViewRef.current;
          if (!hoveredNodeId || !cur) {
            setInspectedTarget(null);
            return;
          }
          setInspectedTarget(buildNodeInspectTarget(cur, hoveredNodeId));
        },
      )
      .then(() => {
        if (latestViewRef.current) {
          board.renderView(
            latestViewRef.current,
            fontZoomRef.current,
            tutZoneRef.current === 'board',
          );
        }
      });

    return () => {
      setInspectedTarget(null);
      board.destroy();
      boardRef.current = null;
    };
  }, [hasView]);

  // 订阅权威房间同步帧（仅依赖 transport 实例，按 stateVersion 严格幂等消费事件，杜绝切语言/倍速触发历史事件重播）
  useEffect(() => {
    const unsub = transport.onSync((envelope) => {
      setView(envelope.view);
      setSeats(envelope.seats);
      setHostId(envelope.hostPlayerId);
      setTurnDeadlineMs(envelope.turnDeadlineMs);

      const curLocale = localeRef.current;
      if (envelope.actionRejected) {
        audioBus.play('ui_deny');
        setSmartTipToast({
          id: 'action_rejected',
          text:
            curLocale === 'en-US'
              ? 'Action expired or out of priority — board synced to latest state.'
              : '该操作已过期或优先权已转移，已为你同步最新牌桌态势。',
        });
      }

      if (envelope.quickChat) {
        const { playerId, emoteId } = envelope.quickChat;
        setQuickChatBubbles((prev) => ({ ...prev, [playerId]: emoteId }));
        const prevTimer = quickChatTimersRef.current.get(playerId);
        if (prevTimer) clearTimeout(prevTimer);
        const nextTimer = setTimeout(() => {
          quickChatTimersRef.current.delete(playerId);
          setQuickChatBubbles((prev) => {
            if (prev[playerId] !== emoteId) return prev;
            const next = { ...prev };
            delete next[playerId];
            return next;
          });
        }, 4200);
        quickChatTimersRef.current.set(playerId, nextTimer);
      }

      const myId = envelope.view.viewerId;
      const bundleCur = getBundle(curLocale);
      const playerName = (pid: string) =>
        envelope.view.players.find((x) => x.id === pid)?.name ?? pid;

      // 战果揭晓金榜调度器（延长至 6000ms = 6.0 秒从容展示，支持随时点击收起与 CSS onAnimationEnd 双重回收）：
      const showClimaxBanner = (payload: Omit<NonNullable<typeof duelClimaxBanner>, 'key'>) => {
        if (duelClimaxTimerRef.current) {
          clearTimeout(duelClimaxTimerRef.current);
        }
        const key = Date.now() + Math.floor(Math.random() * 1000);
        setDuelClimaxBanner({ ...payload, key });
        duelClimaxTimerRef.current = setTimeout(() => {
          setDuelClimaxBanner((prev) => (prev?.key === key ? null : prev));
        }, 6000);
      };

      const isNewEventFrame =
        envelope.events.length > 0 && envelope.stateVersion > lastEventStateVersionRef.current;
      if (isNewEventFrame) {
        lastEventStateVersionRef.current = envelope.stateVersion;

        for (const ev of envelope.events) {
          if (ev.type === 'COMBAT_CONCLUDED' && ev.winnerId === myId && ev.snatchSucceeded) {
            matchSnatchWinsRef.current += 1;
          }
          if (ev.type === 'ESCAPE_TOKEN_USED' && ev.playerId === myId && ev.succeeded) {
            usedEscapeTokenSuccessRef.current = true;
          }
          if (
            ev.type === 'TRIBULATION_ROLLED' &&
            ev.playerId === myId &&
            ev.succeeded &&
            !ev.usedDonghuang &&
            (ev.sacrificedCount ?? 0) === 0 &&
            (ev.remainingTreasureCount ?? 0) === 0
          ) {
            passedNakedTribulationRef.current = true;
          }

          if (ev.type === 'ESCAPE_TOKEN_USED' && ev.kind === 'snatch' && ev.succeeded) {
            const cName = ev.snatchCardId
              ? bundleCur.cards[ev.snatchCardId]?.name ?? ev.snatchCardId
              : undefined;
            showClimaxBanner({
              badge:
                curLocale === 'en-US'
                  ? '🪙 TOKEN ESCAPE · TREASURE SAVED!'
                  : '🪙 宗门遁令 · 化虹保宝！',
              title:
                curLocale === 'en-US'
                  ? `${playerName(ev.playerId)} dodged ${playerName(ev.attackerId)}'s Snatch!`
                  : `【${playerName(ev.playerId)}】化虹免战，稳稳保住新购重宝！`,
              detail:
                curLocale === 'en-US'
                  ? `Rolled ${ev.roll} · ${playerName(ev.attackerId)} still rests next turn`
                  : `遁令检定通过（${ev.guaranteed ? '虚空令必成' : `${ev.roll}点`}）· 劫匪【${playerName(ev.attackerId)}】扑空且下回合仍须跳过`,
              cardId: ev.snatchCardId,
              cardName: cName,
              borderHex: '#5eead4',
            });
          } else if (ev.type === 'ESCAPE_TOKEN_USED' && ev.kind === 'active_attack' && ev.succeeded) {
            showClimaxBanner({
              badge:
                curLocale === 'en-US'
                  ? '🪙 TOKEN ESCAPE · CHALLENGE DODGED!'
                  : '🪙 宗门遁令 · 化虹脱身！',
              title:
                curLocale === 'en-US'
                  ? `${playerName(ev.playerId)} escaped ${playerName(ev.attackerId)}'s challenge!`
                  : `【${playerName(ev.playerId)}】捏碎宗门遁令化虹溜走，避开【${playerName(ev.attackerId)}】的挑战！`,
              detail:
                curLocale === 'en-US'
                  ? `Rolled ${ev.roll} · Relocated safely without combat`
                  : `遁令检定通过（${ev.guaranteed ? '虚空令必成' : `${ev.roll}点`}）· 已挪移至相邻安全格免除交锋`,
              borderHex: '#5eead4',
            });
          } else if (ev.type === 'COMBAT_CONCLUDED') {
            const isSnatch =
              ev.combatKind === 'snatch' || ev.snatchSucceeded || Boolean(ev.snatchCardId);
            const cName = ev.snatchCardId
              ? bundleCur.cards[ev.snatchCardId]?.name ?? ev.snatchCardId
              : undefined;
            if (isSnatch && ev.snatchSucceeded) {
              showClimaxBanner({
                badge: curLocale === 'en-US' ? '🔥 SNATCH SUCCEEDED!' : '🔥 杀人夺宝 · 横刀截胡！',
                title:
                  curLocale === 'en-US'
                    ? `${playerName(ev.winnerId)} (${ev.attackerPower}) defeated ${playerName(ev.loserId)} (${ev.defenderPower})!`
                    : `决斗 ${ev.attackerPower} : ${ev.defenderPower}！【${playerName(ev.winnerId)}】强势截胡夺宝！`,
                detail:
                  curLocale === 'en-US'
                    ? `Seized straight into ${playerName(ev.winnerId)}'s Discard pile`
                    : `重宝已夺入【${playerName(ev.winnerId)}】弃牌堆（原买家【${playerName(ev.loserId)}】免受额外败退罚）`,
                cardId: ev.snatchCardId,
                cardName: cName,
                borderHex: '#fbbf24',
              });
            } else if (isSnatch && !ev.snatchSucceeded) {
              showClimaxBanner({
                badge: curLocale === 'en-US' ? '🛡️ TREASURE DEFENDED!' : '🛡️ 护宝反杀 · 守住重宝！',
                title:
                  curLocale === 'en-US'
                    ? `${playerName(ev.winnerId)} (${ev.defenderPower}) repelled ${playerName(ev.loserId)} (${ev.attackerPower})!`
                    : `决斗 ${ev.defenderPower} : ${ev.attackerPower}！【${playerName(ev.winnerId)}】击退劫匪守住新牌！`,
                detail:
                  curLocale === 'en-US'
                    ? `${playerName(ev.loserId)} failed to snatch, rests next turn & retreats`
                    : `劫匪【${playerName(ev.loserId)}】偷鸡不成，下回合仍须休息跳过并承受败退惩罚`,
                cardId: ev.snatchCardId,
                cardName: cName,
                borderHex: '#34d399',
              });
            } else {
              showClimaxBanner({
                badge: curLocale === 'en-US' ? '⚔️ DUEL CONCLUDED' : '⚔️ 仙途决斗 · 胜负已分',
                title:
                  curLocale === 'en-US'
                    ? `${playerName(ev.winnerId)} defeated ${playerName(ev.loserId)} (${ev.attackerPower} : ${ev.defenderPower})`
                    : `【${playerName(ev.winnerId)}】击败【${playerName(ev.loserId)}】（总战力 ${ev.attackerPower} : ${ev.defenderPower}）`,
                detail:
                  curLocale === 'en-US'
                    ? 'Click anywhere on this banner to dismiss'
                    : '点击此战果金榜可提前收起（展示 6 秒）',
                borderHex: '#fb7185',
              });
            }
          }
        }

        const prevSpeed = presentationDirector.getSpeedScale();
        const shouldFast = fastSkipAiRef.current && envelope.view.priorityPlayerId !== myId;
        if (shouldFast) presentationDirector.setSpeedScale(2);
        const newEntries = presentationDirector.playEvents(
          envelope.events,
          envelope.view,
          boardRef.current,
        );
        if (shouldFast) presentationDirector.setSpeedScale(prevSpeed);
        if (newEntries.length > 0) {
          // 天机战报扩充保留最近 300 条完整对局记录，配合 ChronicleLog 自动置顶回看整场博弈脉络
          setLogs((prev) => [...prev, ...newEntries].slice(-300));
        }
      }

      // 终局一次性结算生涯经验、天梯星级与 24 项成就（教学与试炼残局 mode==='tutorial' 严格跳过正式战绩入账，防止教学固定剧本刷成就！）
      const curMeta = matchMetaRef.current;
      if (
        envelope.view.phase === 'GAME_OVER' &&
        envelope.view.winnerId &&
        settledMatchIdRef.current !== envelope.view.matchId
      ) {
        settledMatchIdRef.current = envelope.view.matchId;
        if (curMeta?.mode !== 'tutorial') {
          const summary = settleFinishedMatchToProfile({
            view: envelope.view,
            mode: curMeta?.mode ?? (transport.mode === 'local' ? 'solo' : 'online'),
            seed: curMeta?.seed ?? 0,
            difficulty: curMeta?.difficulty ?? 'normal',
            tribulationTier: curMeta?.tribulationTier ?? 0,
            matchSnatchWins: matchSnatchWinsRef.current,
            usedEscapeTokenSuccess: usedEscapeTokenSuccessRef.current,
            passedNakedTribulation: passedNakedTribulationRef.current,
          });
          setSettlement(summary);
        }
      }
    });
    return () => {
      if (duelClimaxTimerRef.current) {
        clearTimeout(duelClimaxTimerRef.current);
      }
      for (const tid of quickChatTimersRef.current.values()) {
        clearTimeout(tid);
      }
      quickChatTimersRef.current.clear();
      unsub();
    };
  }, [transport]);

  // 联机烧绳倒计时每秒刷新器（仅在权威房间下发 turnDeadlineMs 时激活）
  useEffect(() => {
    if (!turnDeadlineMs) {
      setTurnRemainingSec(null);
      return;
    }
    const tick = () => {
      const rem = Math.max(0, Math.ceil((turnDeadlineMs - Date.now()) / 1000));
      setTurnRemainingSec(rem);
    };
    tick();
    const timer = setInterval(tick, 500);
    return () => clearInterval(timer);
  }, [turnDeadlineMs]);

  // 「轮到我了！」边沿侦测器：每当优先权从他人切回本人主回合（或切入本人场外决断）时，在屏幕中央弹出 1.35s 鎏金流光横幅
  // 防重入签名设计（curOwnerKey）：
  // - 本人常规主回合使用 `my_main_${round}` 作为唯一签名，保证同一回合内从 `TURN_MOVE` 走到 `TURN_ACTION` 或连打多张手牌时只播报 1 次“轮到你的回合”，不反复刷屏；
  // - 本人场外打断决断使用 `my_int_${phase}_${pendingKind}_${stateVersion}`，保证对手每次买宝触发抢牌或坊市轮到本人叫价时都能即时弹出醒目提醒；
  // - 对手行动期间记录 `opp_${priorityPlayerId}`，确保下一位轮回本人时边沿跳变 100% 触发。
  useEffect(() => {
    if (!view || view.phase === 'GAME_OVER') return;
    const guidance = deriveTurnGuidance(view, locale);
    const curOwnerKey =
      guidance.turnOwnerState === 'my_main_turn'
        ? `my_main_${view.round}`
        : guidance.turnOwnerState === 'my_interrupt'
          ? `my_int_${view.phase}_${view.pendingChoice?.kind ?? ''}_${view.stateVersion}`
          : `opp_${view.priorityPlayerId ?? ''}`;

    if (
      curOwnerKey !== prevOwnerKeyRef.current &&
      (guidance.turnOwnerState === 'my_main_turn' || guidance.turnOwnerState === 'my_interrupt')
    ) {
      setTurnBanner({
        key: Date.now(),
        title: guidance.announceTitle,
        sub: guidance.announceSub,
      });
      // 播放仙门玉磬醒神清音（your_turn），配合中央流光横幅构建鲜明且不刺耳的回合开启仪式感
      audioBus.play('your_turn');
      const timer = setTimeout(() => {
        setTurnBanner(null);
      }, 1380);
      prevOwnerKeyRef.current = curOwnerKey;
      return () => clearTimeout(timer);
    }
    prevOwnerKeyRef.current = curOwnerKey;
  }, [view?.priorityPlayerId, view?.round, view?.phase, view?.pendingChoice?.kind, locale]);

  // 局内多情绪动态配乐路由器：随牌局态势在【日常算牌 -> 杀人夺宝/对决/竞拍 -> 元婴雷劫护道 -> 飞升凯旋/道消惜败】间 650ms 无缝交叉淡入淡出：
  // 1. 终局结算期（GAME_OVER）：本人夺魁奏响单次凯旋乐章 jingle_victory，未能夺冠则奏响洞箫收尾曲 jingle_defeat；
  // 2. 元婴雷劫期：只要进入雷劫掷骰（TRIBULATION_DECISION）或全场任意存活修士挂起元婴护道警报（tribulationPending），全桌切入高张力编钟曲 bgm_tribulation；
  // 3. 杀伐与竞拍期：杀人夺宝、宗门遁令突围、2D6 决斗反应、败北逃脱及万宝坊市明拍期间，自动切入急促琵琶战鼓曲 bgm_duel；
  // 4. 常规走棋与运功期（TURN_MOVE / TURN_ACTION）：回落至轻巧耐听的古筝竹笛算牌心流曲 bgm_table。
  const anyTribPending = Boolean(view?.players.some((p) => p.alive && p.tribulationPending));
  useEffect(() => {
    if (!view) return;
    if (view.phase === 'GAME_OVER') {
      audioBus.setBgmScene(view.winnerId === view.viewerId ? 'jingle_victory' : 'jingle_defeat');
      return;
    }
    if (view.phase === 'TRIBULATION_DECISION' || anyTribPending) {
      audioBus.setBgmScene('bgm_tribulation');
      return;
    }
    if (
      view.phase === 'INTERRUPT_SNATCH' ||
      view.phase === 'COMBAT_TOKEN_ESCAPE' ||
      view.phase === 'COMBAT_REACTION' ||
      view.phase === 'COMBAT_DEFEAT_CHOICE' ||
      view.phase === 'AUCTION_SELECT' ||
      view.phase === 'AUCTION_BID'
    ) {
      audioBus.setBgmScene('bgm_duel');
      return;
    }
    audioBus.setBgmScene('bgm_table');
  }, [view?.phase, view?.winnerId, view?.viewerId, anyTribPending]);

  // 渐进式引导系统：
  // 1) 账号首次直接游玩单机「秘境历练」第 1 回合时，顺着玩家操作节奏提供 4 步手把手指向微气泡（走棋 -> 打免费手牌 -> 买新牌 -> 结束回合）；
  // 2) 7 类中高阶机制（外圈见妖兽、奇遇、坊市竞拍、主动烧草突破、杀人夺宝、暗藏战斗法宝、回宗门补遁令）在生涯首次真遇到时各用 1 句大白话点破
  useEffect(() => {
    if (!view || !displayPrefs.smartTipsEnabled) return;
    const db = loadGameDatabase();
    const prof = getProfileSync();
    const self = view.players.find((p) => p.id === view.viewerId);
    if (!self) return;

    // 单机秘境第 1 局首回合 4 步手把手实时引导（不锁屏幕，做完第 1 回合自动标记 coach_turn1_done 永久收工）：
    // - 为什么限定 `matchMeta?.mode === 'solo'`：独立教学关《问道试炼》已有专属左下导师面板 `TutorialSpotlightOverlay`，限定单机秘境可避免双浮层重叠；
    // - 四步状态驱动闭环：随玩家真实点击从 `TURN_MOVE`（提示走棋）-> `TURN_ACTION + 有未打手牌`（提示打免费牌）-> `有可买/可斩/可升`（提示花蓝灵力买牌）
    //   -> `点数花完绿灯亮起`（提示点绿色结束回合），当第 1 回合结束移交 AI 时自动写入 `coach_turn1_done` 归档，后续回合零打扰！
    if (
      matchMeta?.mode === 'solo' &&
      !prof.seenSmartTips.includes('coach_turn1_done') &&
      view.round === 1 &&
      view.priorityPlayerId === self.id &&
      !view.pendingChoice
    ) {
      if (view.phase === 'TURN_MOVE') {
        setSmartTipToast({
          id: 'coach_turn1',
          text: isZh
            ? '👆 新手第 1 步（走棋）：点击左边棋盘上标着【1步】的金圈格子走出宗门（鼠标移到棋盘任意格子都能看几回合能到和特殊好处）！'
            : '👆 First Turn Step 1 (Move): Click a gold circle marked with step count on the Star Board (hover any space to see route & perks)!',
        });
        return;
      }
      if (view.phase === 'TURN_ACTION') {
        const canPlay = view.legalActions.some((a) => a.type === 'PLAY_CARD');
        const canBuyOrSlay = view.legalActions.some(
          (a) => a.type === 'BUY_CARD' || a.type === 'SLAY_MONSTER' || a.type === 'BREAKTHROUGH',
        );
        if (canPlay) {
          setSmartTipToast({
            id: 'coach_turn1',
            text: isZh
              ? '🃏 新手第 2 步（打免费手牌）：点右下【一键打基础牌】再点发光的手牌！打手牌完全免费，能领到灵力和法力。'
              : '🃏 First Turn Step 2 (Play Free Cards): Click [Play All Basics] and glowing hand cards to collect Qi & Mana!',
          });
        } else if (canBuyOrSlay) {
          setSmartTipToast({
            id: 'coach_turn1',
            text: isZh
              ? '🛒 新手第 3 步（花灵力买牌）：点右上仙市商店可买的牌！买来的新牌先存进左下【弃牌堆(打完/新买)】，等【抽牌堆】摸完就会自动洗回手里反复免费用！'
              : '🛒 First Turn Step 3 (Buy a Card): Click an affordable Shop card! Bought cards go into your Discard Pile and reshuffle into your hand once Draw Pile hits 0!',
          });
        } else {
          setSmartTipToast({
            id: 'coach_turn1',
            text: isZh
              ? '✅ 新手第 4 步（完成本回合）：看到右下按钮变成绿色了吗？点击【✅ 结束回合】，下回合会自动为你抽满 5 张牌！'
              : '✅ First Turn Step 4 (Finish): Notice the green button at bottom-right? Click [✅ End Turn] to draw 5 fresh cards next turn!',
          });
        }
        return;
      }
    } else if (
      matchMeta?.mode === 'solo' &&
      !prof.seenSmartTips.includes('coach_turn1_done') &&
      (view.round >= 2 || (view.round === 1 && view.priorityPlayerId !== self.id))
    ) {
      markSmartTipSeen('coach_turn1_done');
      if (smartTipToast?.id === 'coach_turn1') {
        setSmartTipToast(null);
      }
    }

    // 单次去重弹窗辅助函数：检查生涯档案 `seenSmartTips` 是否已读，未读则立即落盘标记并在右下角弹出非阻塞翠玉锦囊
    const tryPopupTip = (id: string, zh: string, en: string): boolean => {
      if (prof.seenSmartTips.includes(id)) return false;
      markSmartTipSeen(id);
      setSmartTipToast({ id, text: isZh ? zh : en });
      return true;
    };

    // 情境锦囊 1：生涯首次遇到场外“杀人夺宝”窗口，教玩家利用顶部【暂收卷轴】先侦察买家实力再拍板
    if (view.phase === 'INTERRUPT_SNATCH' && view.priorityPlayerId === self.id) {
      if (
        tryPopupTip(
          'tip_snatch_peek',
          '💡 抢牌小技巧：可先点屏幕最上方的【👁️ 暂收卷轴】看看对方弃牌堆和法宝强不强，再决定要不要休息下回合去抢这张牌！',
          '💡 Snatch Tip: Click "Peek Table" at the top to check the buyer’s relics & discard before deciding!',
        )
      ) {
        return;
      }
    }

    // 情境锦囊 2：生涯首次参与万宝坊市拍卖，点明“成交神装直置抽牌堆顶下回合必上手 + 站坊市格少付 1 石”两大核心红利
    if (
      (view.phase === 'AUCTION_SELECT' || view.phase === 'AUCTION_BID') &&
      view.priorityPlayerId === self.id &&
      tryPopupTip(
        'tip_auction_first',
        '💡 拍卖小技巧：用灵石拍下来的神装不用等洗牌，会直接放到你抽牌堆最上面，下回合必抽到！站在坊市格还能少付 1 灵石。',
        '💡 Auction Tip: Won Auction relics go straight to the TOP of your draw deck so you draw them next turn!',
      )
    ) {
      return;
    }

    // 情境锦囊 3：生涯首次踩中大荒奇遇迷雾，点明“A 项稳拿保底 vs B 项掷双骰拼高回报（按钮直显精确成功率）”
    if (
      view.pendingChoice &&
      (view.pendingChoice.kind === 'ENCOUNTER_CHOOSE_OPTION' ||
        view.pendingChoice.kind === 'ENCOUNTER_PICK_CARD') &&
      view.priorityPlayerId === self.id &&
      tryPopupTip(
        'tip_encounter_first',
        '💡 奇遇小技巧：选项 A 100% 稳拿好处；选项 B 要掷两颗骰子拼手气（按钮上已帮你算好成功率百分比啦）！',
        '💡 Encounter Tip: Option A is 100% safe; Option B rolls 2 dice for bigger rewards (exact % chance is shown)!',
      )
    ) {
      return;
    }

    // 情境锦囊 4：生涯首次踏入外圈进入行动阶段，点明“法力专打妖兽牌，当场掉灵石与升级流派心法的材料”
    if (
      db.mapById[self.nodeId]?.ring === 'outer' &&
      view.priorityPlayerId === self.id &&
      view.phase === 'TURN_ACTION' &&
      tryPopupTip(
        'tip_outer_monsters',
        '💡 外圈打怪指南：右上商店里标着【👹 妖兽】的牌用法力就能打败它，当场拿灵石和升级右下【流派心法】的材料！',
        '💡 Outer Ring Tip: [👹 Monster] cards in the Shop are defeated with Mana for Stones & Heart Art upgrade trophies!',
      )
    ) {
      return;
    }

    // 情境锦囊 5：生涯首次装备暗藏战斗法宝，点明“战斗法宝默认藏入纳戒，开战或渡劫前对手无法窥探具体底牌”
    if (
      self.treasures.some((t) => t.revealed === false) &&
      tryPopupTip(
        'tip_concealed_ring',
        '💡 暗藏纳戒机制：你刚装备的战斗法宝已自动暗藏进戒指！在正式跟人对决或渡劫前，对手看不到它是什么，方便你藏底牌阴人！',
        '💡 Concealed Ring: Your combat Treasure is hidden from rivals until a Duel or Tribulation starts!',
      )
    ) {
      return;
    }

    // 情境锦囊 6：生涯首次满足“主动多烧 1 株灵草抵 3 点突破灵力”条件，教玩家烧草省灵力当回合兼顾突破与买牌
    if (
      view.legalActions.some((a) => a.type === 'BREAKTHROUGH' && a.burnHerbs > 0) &&
      tryPopupTip(
        'tip_herb_burn',
        '💡 灵草省钱妙招：突破时每主动多烧 1 株灵草就能代替 3 点灵力，省下来的灵力这回合还能顺手买新牌！',
        '💡 Herb Tip: Burning 1 extra Herb substitutes 3 Qi during Breakthrough, saving Qi to buy cards!',
      )
    ) {
      return;
    }

    // 情境锦囊 7：生涯首次在宗门遁令耗尽时停在山门外，教玩家走 1 步退回内圈宗门免费补满保命遁令
    if (
      ['O-1', 'O-4', 'O-7', 'O-10'].includes(self.nodeId) &&
      self.escapeTokens === 0 &&
      tryPopupTip(
        'tip_gate_refill',
        '💡 免费补保命牌：你就在山门外，下回合走 1 步退回内圈宗门就能免费补满 1 枚保命【宗门遁令】！',
        '💡 Sect Gate Tip: Step 1 space into the paired Inner Sect to refill your Escape Token for free!',
      )
    ) {
      return;
    }
  }, [view, displayPrefs.smartTipsEnabled, isZh, matchMeta?.mode]);

  // 全局桌面键鼠快捷键监听：ESC / 1~6 / Space / Tab / ?
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;

      if (e.key === 'Escape') {
        e.preventDefault();
        if (inspectPlayerId) {
          setInspectPlayerId(null);
        } else if (pileModal) {
          setPileModal(null);
        } else {
          setPauseOpen((v) => !v);
        }
        return;
      }

      if (e.key === '?' || (e.key === '/' && e.shiftKey)) {
        e.preventDefault();
        onOpenRulebook();
        return;
      }

      if (pauseOpen || inspectPlayerId || pileModal) return;
      const cur = latestViewRef.current;
      if (!cur) return;

      if (e.key === 'Tab') {
        e.preventDefault();
        setMarketTabTick((t) => t + 1);
        return;
      }

      // 1~6 快捷打出手牌与 Space 结束回合仅在本人常规 TURN_ACTION 阶段且无挂起弹窗时响应
      if (cur.priorityPlayerId !== cur.viewerId || cur.phase !== 'TURN_ACTION' || cur.pendingChoice) {
        return;
      }

      if (e.key >= '1' && e.key <= '6') {
        const slotIdx = Number(e.key) - 1;
        const self = cur.players.find((p) => p.id === cur.viewerId);
        const card = self?.hand?.[slotIdx];
        if (!card) return;
        const playAct = cur.legalActions.find(
          (a) => a.type === 'PLAY_CARD' && a.instanceId === card.instanceId,
        );
        if (playAct) {
          e.preventDefault();
          dispatchRef.current(playAct);
        }
      } else if (e.code === 'Space') {
        const hasPlayableHand = cur.legalActions.some((a) => a.type === 'PLAY_CARD');
        const endAct = cur.legalActions.find((a) => a.type === 'END_TURN');
        // 防误触：仅当手牌已打完时按空格直接结束回合，避免手牌没打完误碰空格白亏整回合
        if (endAct && !hasPlayableHand) {
          e.preventDefault();
          dispatchRef.current(endAct);
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [pauseOpen, inspectPlayerId, pileModal, onOpenRulebook]);

  // 双语、字号缩放或新手教学聚光步骤切换时同步将最新参数传入星图罗盘立即重绘（教学走棋步激活目标圆圈放大闪烁）
  useEffect(() => {
    if (view) {
      boardRef.current?.renderView(view, displayPrefs.fontZoom, tutorialHighlightZone === 'board');
    }
  }, [view, locale, displayPrefs.fontZoom, tutorialHighlightZone]);

  if (!view) {
    return (
      <div className="xx-menu-screen">
        <div style={{ color: '#facc15', fontSize: '1.25em' }}>
          {isZh ? '正在推演太虚星图…' : 'Divining Star Compass…'}
        </div>
      </div>
    );
  }

  // 计算当前牌桌的视觉聚光修饰类组合：
  // - `my-turn-active`  ：轮到本人优先权期间全程点亮牌桌暖金内发光边框，时刻强化“现在是我的回合”空间归属感；
  // - `spotlight-move`  ：主回合第 1 步走棋期重点照亮左侧星盘罗盘并适度压暗右栏，引导视线落向发光星宿；
  // - `spotlight-action`：主回合第 2 步行动期重点照亮底部扇形手牌操控台，引导玩家先把免费手牌打出去领点数。
  const isMyTurn = view.priorityPlayerId === view.viewerId;
  const spotlightClass = [
    isMyTurn ? 'my-turn-active' : '',
    tutorialHighlightZone
      ? `tut-focus-${tutorialHighlightZone}`
      : isMyTurn && view.phase === 'TURN_MOVE'
        ? 'spotlight-move'
        : isMyTurn && view.phase === 'TURN_ACTION'
          ? 'spotlight-action'
          : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div className={`xx-table-layout ${spotlightClass}`}>
      {/* 切入本人回合或本人场外决断瞬间的中央鎏金流光横幅（1.35s 自动消散，pointer-events: none 零挡鼠标） */}
      {turnBanner && (
        <div key={turnBanner.key} className="xx-turn-announce-banner">
          <div style={{ fontSize: 'calc(20 * var(--u))', fontWeight: 900, color: '#fef08a', fontFamily: 'var(--font-serif)' }}>
            {turnBanner.title}
          </div>
          <div style={{ fontSize: 'calc(12.5 * var(--u))', color: '#f8fafc', marginTop: 2 }}>
            {turnBanner.sub}
          </div>
        </div>
      )}

      {/* 夺宝截胡 / 护宝反杀 / 遁令保宝 / 决斗落幕 2.6s 高潮战果揭晓金榜：
          - 点击横幅任意区域立即卸载并清理 `setInspectedTarget(null)`，防止已卸载卡名残留在左下高清放大镜中；
          - 横幅内嵌的《卡牌名》徽章独立监听 `onMouseEnter/onMouseLeave`，无需翻找右侧战报即可直接复盘本场争夺重宝的完整词条。 */}
      {duelClimaxBanner && (
        <div
          key={duelClimaxBanner.key}
          className="xx-duel-climax-banner"
          style={{ borderColor: duelClimaxBanner.borderHex }}
          onAnimationEnd={() => {
            setInspectedTarget(null);
            setDuelClimaxBanner((prev) =>
              prev?.key === duelClimaxBanner.key ? null : prev,
            );
          }}
          onClick={() => {
            setInspectedTarget(null);
            setDuelClimaxBanner(null);
          }}
        >
          <div
            style={{
              fontSize: 'calc(12.5 * var(--u))',
              fontWeight: 900,
              letterSpacing: 1.2,
              color: duelClimaxBanner.borderHex,
            }}
          >
            {duelClimaxBanner.badge}
          </div>
          <div
            style={{
              fontSize: 'calc(17.5 * var(--u))',
              fontWeight: 900,
              color: '#fffbeb',
              fontFamily: 'var(--font-serif)',
              marginTop: 3,
            }}
          >
            {duelClimaxBanner.title}
          </div>
          {duelClimaxBanner.cardId && duelClimaxBanner.cardName && (
            <div
              onMouseEnter={() =>
                setInspectedTarget({
                  kind: 'card',
                  cardId: duelClimaxBanner.cardId!,
                  zoneLabel: locale === 'en-US' ? 'Snatch Result' : '夺宝战果重宝',
                })
              }
              onMouseLeave={() => setInspectedTarget(null)}
              style={{
                display: 'inline-block',
                marginTop: 5,
                padding: '2px 12px',
                borderRadius: 999,
                background: 'rgba(250, 204, 21, 0.16)',
                border: `1px solid ${duelClimaxBanner.borderHex}`,
                color: '#fef08a',
                fontWeight: 800,
                fontSize: 'calc(13.5 * var(--u))',
                cursor: 'var(--cursor-inspect)',
              }}
            >
              📜 《{duelClimaxBanner.cardName}》
            </div>
          )}
          <div style={{ fontSize: 'calc(11.8 * var(--u))', color: '#cbd5e1', marginTop: 4 }}>
            {duelClimaxBanner.detail}
          </div>
        </div>
      )}
      {/* 左上围桌主舞台：顶部为四阶回合行动罗盘（内嵌轮次/拍卖宝船与联机倒计时/传音），下方为左右修士席位环绕的自适应星盘竞技场 */}
      <main className="xx-board-stage">
        <PhaseSpotlightBanner
          view={view}
          locale={locale}
          turnRemainingSec={turnRemainingSec}
          onSendQuickChat={
            transport.sendQuickChat ? (emoteId) => void transport.sendQuickChat?.(emoteId) : undefined
          }
          onAction={handleDispatch}
        />
        <div className="xx-board-arena">
          <BoardSideSeats
            side="left"
            view={view}
            seats={seats}
            hostId={hostId}
            transportMode={transport.mode}
            locale={locale}
            quickChatBubbles={quickChatBubbles}
            onInspectPlayer={(pid) => setInspectPlayerId(pid)}
          />
          <div ref={canvasHostRef} className="xx-board-canvas-host" />
          <BoardSideSeats
            side="right"
            view={view}
            seats={seats}
            hostId={hostId}
            transportMode={transport.mode}
            locale={locale}
            quickChatBubbles={quickChatBubbles}
            onInspectPlayer={(pid) => setInspectPlayerId(pid)}
          />
        </div>
      </main>

      {/* 右侧操作与情报侧边栏：仙市商店（右上角仅保留唯一【☰ 菜单】按钮）、21阶境界与法宝功法坞、以及 300 条自动置顶的天机战报 */}
      <aside className="xx-right-sidebar">
        <MarketPanel
          view={view}
          speedScale={animSpeed}
          tabCycleTick={marketTabTick}
          onOpenPauseMenu={() => setPauseOpen(true)}
          onAction={handleDispatch}
        />
        <CultivationDock view={view} onAction={handleDispatch} />
        <ChronicleLog logs={logs} view={view} />
      </aside>

      {/* 底部扇形手牌、四维资源用途标签球与炉石式智能绿灯结束回合主控栏 */}
      <HandFanBar
        view={view}
        speedScale={animSpeed}
        onAction={handleDispatch}
        onOpenPileModal={(p) => setPileModal(p)}
      />

      {/* 右下非阻塞实战首遇微提示与首局 4 步手把手引导轻浮窗：支持点击右上角 ✕ 立即关闭（若关闭首局引导则永久标记已完成不再重弹） */}
      {smartTipToast && (
        <div
          style={{
            position: 'fixed',
            right: 'calc(380 * var(--u))',
            bottom: 'calc(178 * var(--u))',
            maxWidth: 'calc(390 * var(--u))',
            zIndex: 86,
            background: 'rgba(13, 38, 35, 0.96)',
            border: '1.5px solid #34d399',
            borderRadius: 11,
            padding: '10px 14px',
            boxShadow: '0 14px 32px rgba(0,0,0,0.8)',
            display: 'flex',
            alignItems: 'flex-start',
            gap: 10,
            fontSize: '0.92em',
            lineHeight: 1.48,
            color: '#ecfdf5',
          }}
        >
          <span style={{ flex: 1 }}>{smartTipToast.text}</span>
          <button
            className="xx-btn"
            style={{ padding: '2px 7px', fontSize: '0.82em', flexShrink: 0 }}
            onClick={() => {
              if (smartTipToast.id === 'coach_turn1') {
                markSmartTipSeen('coach_turn1_done');
              }
              setSmartTipToast(null);
            }}
          >
            ✕
          </button>
        </div>
      )}

      <CardInspectOverlay />

      <DeckPileModal view={view} pileType={pileModal} onClose={() => setPileModal(null)} />
      <PlayerInspectModal
        view={view}
        targetPlayerId={inspectPlayerId}
        onClose={() => setInspectPlayerId(null)}
      />
      <ModalRouter
        view={view}
        matchSeed={matchMeta?.seed}
        settlement={settlement}
        onAction={handleDispatch}
        onExitToMenu={onExitToMenu}
      />

      {pauseOpen && (
        <PauseMenuModal
          locale={locale}
          matchSeed={matchMeta?.seed}
          canRestartSolo={transport.mode === 'local' && Boolean(onRestartSolo)}
          isOnlineMatch={transport.mode !== 'local'}
          onResume={() => setPauseOpen(false)}
          onOpenSettings={() => {
            setPauseOpen(false);
            onOpenSettings();
          }}
          onOpenRulebook={() => {
            setPauseOpen(false);
            onOpenRulebook();
          }}
          onRestartSolo={
            onRestartSolo
              ? () => {
                  setPauseOpen(false);
                  onRestartSolo();
                }
              : undefined
          }
          onExitToHub={() => {
            setPauseOpen(false);
            onExitToMenu();
          }}
        />
      )}
    </div>
  );
};
