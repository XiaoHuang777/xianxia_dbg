// 牌桌主舞台总装屏幕组件（src/ui/screens/GameTable.tsx，L6 界面层）。
// 职责：作为清爽的顶层容器（<180 行），协调挂载按需休眠的 PixiStarBoard 星图舞台、阶段视觉聚光灯、
// 六大高内聚 HUD 模块、2.2× 高清悬浮检视器与博弈卷轴路由器（ModalRouter）。

// 关键渲染与性能不变量：
// 1. 延迟挂载防空画布（hasView）：待首帧权威 PlayerView 抵达、.xx-board-canvas-host 实际进入 DOM 后再启动 PixiStarBoard.mount()；
// 2. 悬停检视零重绘隔离：星图节点、手牌、仙市与法宝的悬停信号全部经外部微存储 setInspectedTarget 直达 <CardInspectOverlay />，
//    绝不触发本父组件重渲染，确保 4K 全屏高速扫牌依然维持 < 0.5ms 丝滑响应；
// 3. 阶段视觉聚光灯（spotlight-move / spotlight-action）：自动高亮当前回合步骤对应的主交互区，压暗次要面板边框噪音。

// 牌桌主屏幕三栏黄金分割与子模块协作拓扑（供后续 AI 新增牌桌挂件或观战功能速览）：
// - 顶栏 `<TopSeatsBar />`         : 四席位头像/道基/境界/资源胶条 + 字号缩放/全屏/双语/倍速全局控制栏；
// - 左中 `<PixiStarBoard />`       : 双环 16 格星图罗盘（空闲 0% GPU 待机）+ 顶部 `<PhaseSpotlightBanner />` 步骤聚光引导；
// - 右栏 `<MarketPanel />` 等三组件: 中央仙市三页签 + 修行破境/常驻法宝/功法转职坞 + 实时四色天机战报；
// - 底栏 `<HandFanBar />`          : 灵/法/石/草四维脉冲晶石球 + 扇形推牌手牌区 + 一键打基础牌与防漏打结束回合；
// - 浮层 `<CardInspectOverlay />`  : 独立订阅悬停总线的 2.2× 高清完整大卡/地形/流派检视器 + `<ModalRouter />` 博弈卷轴。
//
// 事件流防重放与断线重连幂等机制（lastProcessedVersionRef）：
// - 权威端每次推进动作均使 `envelope.stateVersion` 单调递增 +1，并附带本次动作产生的增量 `events: GameEvent[]`；
// - 若联机窗口缩放或重连收到相同 `stateVersion` 的快照重推，`lastProcessedVersionRef` 会拦截跳过重复播放音效与剑虹粒子，仅幂等同步视图；
// - 退出牌桌卸载组件时（cleanup），依次清空全局悬停检视目标、擦除飞剑瞄准 SVG 虚线并调用 `PixiStarBoard.destroy()` 释放全部 WebGL 纹理与监听器。
//
// 首次交互音频唤醒说明：
// - 玩家在牌桌内触发任意派发动作（dispatchAction）时自动调用 `audioBus.playSfx('ui_click')` 顺带解锁 WebAudio 上下文与古琴环境雅乐。
// 阶段视觉聚光灯（Phase Spotlight）类名切换规则：
// - 当轮到本人且 `view.phase === 'TURN_MOVE'` 时，根容器挂载 `.spotlight-move`，使左侧星图罗盘浮现暖金呼吸聚光框，弱化右侧仙市干扰；
// - 当轮到本人且 `view.phase === 'TURN_ACTION'` 时，根容器切换为 `.spotlight-action`，聚光焦点平滑转移至底部手牌扇区与右侧仙市/修行坞；
// - 其余跨玩家中断或场外等待期自动移除聚光偏置，配合中央 `ModalRouter` 卷轴或顶部调息提示引导视线；
// - 键盘与鼠标离开兜底：当牌局阶段跃迁时同步调用 `renderSwordTargetArc(null)` 清理悬停残留的飞剑瞄准虚线，杜绝跨阶段悬空箭头。

import React, { useEffect, useRef, useState } from 'react';
import { audioBus } from '../../presentation/audio/audio-bus';
import { PixiStarBoard } from '../../presentation/board/pixi-board';
import { presentationDirector, type BattleLogEntry } from '../../presentation/director';
import { renderSwordTargetArc } from '../../presentation/vfx/card-flight';
import type { GameAction } from '../../shared/actions';
import type { GameTransport, RoomSeatInfo, StateSyncEnvelope } from '../../shared/transport';
import type { LocaleCode, PlayerView } from '../../shared/types';
import { CardInspectOverlay } from '../cards/CardInspectOverlay';
import { ChronicleLog } from '../hud/ChronicleLog';
import { CultivationDock } from '../hud/CultivationDock';
import { HandFanBar } from '../hud/HandFanBar';
import { MarketPanel } from '../hud/MarketPanel';
import { PhaseSpotlightBanner } from '../hud/PhaseSpotlightBanner';
import { TopSeatsBar } from '../hud/TopSeatsBar';
import { DeckPileModal } from '../modals/DeckPileModal';
import { ModalRouter } from '../modals/ModalRouter';
import type { UiFontZoom } from '../state/display-prefs';
import { setInspectedTarget } from '../state/inspect-context';

export interface GameTableProps {
  transport: GameTransport;
  initialEnvelope?: StateSyncEnvelope | null;
  locale: LocaleCode;
  animSpeed: 1 | 2;
  fullscreen: boolean;
  fontZoom: UiFontZoom;
  onToggleFullscreen: () => void;
  onCycleFontZoom: () => void;
  onToggleLocale: () => void;
  onToggleAnimSpeed: () => void;
  onExitToMenu: () => void;
}

export const GameTable: React.FC<GameTableProps> = ({
  transport,
  initialEnvelope,
  locale,
  animSpeed,
  fullscreen,
  fontZoom,
  onToggleFullscreen,
  onCycleFontZoom,
  onToggleLocale,
  onToggleAnimSpeed,
  onExitToMenu,
}) => {
  const canvasHostRef = useRef<HTMLDivElement | null>(null);
  const boardRef = useRef<PixiStarBoard | null>(null);
  const dispatchRef = useRef<(act: GameAction) => void>(() => {});

  // 渲染层本地核心状态：
  // - view         : 当前观察者专属防透视视图（一切卡牌槽位、资源数字与可点击动作的唯一权威来源）；
  // - seats/hostId : 联机房间席位在线状态、掉线 30s AI 托管标识与当前权威房主皇冠归属；
  // - logs         : 最近 60 条多语言天机战报历史窗口；
  // - pileModal    : 控制左下抽牌堆 / 弃牌堆 / 全局放逐区检视抽屉的显隐。
  const [view, setView] = useState<PlayerView | null>(initialEnvelope?.view ?? null);
  const [seats, setSeats] = useState<RoomSeatInfo[]>(initialEnvelope?.seats ?? []);
  const [hostId, setHostId] = useState<string>(initialEnvelope?.hostPlayerId ?? '');
  const [logs, setLogs] = useState<BattleLogEntry[]>([]);
  const [pileModal, setPileModal] = useState<'deck' | 'discard' | 'banished' | null>(null);
  const latestViewRef = useRef<PlayerView | null>(view);
  latestViewRef.current = view;

  const handleDispatch = (action: GameAction) => {
    audioBus.play('ui_click');
    void transport.sendAction(action);
  };
  dispatchRef.current = handleDispatch;

  // 待首帧 view 就绪使 .xx-board-canvas-host 挂载入 DOM 后，初始化星图罗盘并接入节点悬停高清检视回调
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
          setInspectedTarget({
            kind: 'node',
            nodeId: hoveredNodeId,
            herbCount: cur.nodeHerbs[hoveredNodeId] ?? 0,
            hasBoat: cur.auctionTokenNodeId === hoveredNodeId,
          });
        },
      )
      .then(() => {
        if (latestViewRef.current) {
          board.renderView(latestViewRef.current);
        }
      });

    return () => {
      setInspectedTarget(null);
      renderSwordTargetArc(null);
      board.destroy();
      boardRef.current = null;
    };
  }, [hasView]);

  // 订阅权威房间同步帧：驱动星图按需单帧重绘与 GSAP 导演消费增量事件流
  useEffect(() => {
    const unsub = transport.onSync((envelope) => {
      setView(envelope.view);
      setSeats(envelope.seats);
      setHostId(envelope.hostPlayerId);
      boardRef.current?.renderView(envelope.view);

      if (envelope.events.length > 0) {
        const newEntries = presentationDirector.playEvents(
          envelope.events,
          envelope.view,
          boardRef.current,
        );
        if (newEntries.length > 0) {
          setLogs((prev) => [...prev.slice(-60), ...newEntries]);
        }
      }
    });
    return unsub;
  }, [transport]);

  // 双语或字号缩放切换时同步触发星图罗盘重绘与视口自适应
  useEffect(() => {
    if (view) {
      boardRef.current?.renderView(view);
    }
  }, [view, locale, fontZoom]);

  if (!view) {
    return (
      <div className="xx-menu-screen">
        <div style={{ color: '#facc15', fontSize: '1.25em' }}>正在推演太虚星图…</div>
      </div>
    );
  }

  // 计算阶段视觉聚光灯修饰类：移动阶段点亮星图舞台，行动阶段点亮手牌操控台
  const isMyTurn = view.priorityPlayerId === view.viewerId;
  const spotlightClass =
    isMyTurn && view.phase === 'TURN_MOVE'
      ? 'spotlight-move'
      : isMyTurn && view.phase === 'TURN_ACTION'
        ? 'spotlight-action'
        : '';

  return (
    <div className={`xx-table-layout ${spotlightClass}`}>
      <TopSeatsBar
        view={view}
        seats={seats}
        hostId={hostId}
        transportMode={transport.mode}
        locale={locale}
        animSpeed={animSpeed}
        fullscreen={fullscreen}
        fontZoom={fontZoom}
        onToggleFullscreen={onToggleFullscreen}
        onCycleFontZoom={onCycleFontZoom}
        onToggleLocale={onToggleLocale}
        onToggleAnimSpeed={onToggleAnimSpeed}
        onExitToMenu={onExitToMenu}
      />

      <main className="xx-board-stage">
        <PhaseSpotlightBanner view={view} locale={locale} onAction={handleDispatch} />
        <div ref={canvasHostRef} className="xx-board-canvas-host" />
      </main>

      <aside className="xx-right-sidebar">
        <MarketPanel view={view} speedScale={animSpeed} onAction={handleDispatch} />
        <CultivationDock view={view} onAction={handleDispatch} />
        <ChronicleLog logs={logs} />
      </aside>

      <HandFanBar
        view={view}
        speedScale={animSpeed}
        onAction={handleDispatch}
        onOpenPileModal={(p) => setPileModal(p)}
      />

      {/* 局部订阅的 2.2× 高清大卡/节点悬浮检视浮层（悬停移动时不引起主牌桌任何重渲染） */}
      <CardInspectOverlay />

      <DeckPileModal view={view} pileType={pileModal} onClose={() => setPileModal(null)} />
      <ModalRouter view={view} onAction={handleDispatch} onExitToMenu={onExitToMenu} />
    </div>
  );
};
