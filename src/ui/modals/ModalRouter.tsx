// 博弈卷轴弹窗统一分发路由器与「暂收看桌面」悬浮折叠控制器（src/ui/modals/ModalRouter.tsx，L6 界面层）。
// 核心博弈体验升级（v0.3.0）：
// 1. 遵循引擎状态机中断优先级金字塔，将当前活跃交互精确路由至对应领域弹窗（新增 COMBAT_TOKEN_ESCAPE 宗门遁令突围窗口）；
// 2. 所有需玩家决断的模态卷轴统一内置【👁️ 暂收卷轴（观察牌桌）】折叠开关：
//    玩家在考虑是否杀人夺宝、出价竞拍、激发战中法宝或选格逃脱时，点击暂收即可隐藏遮罩，自由点击对手席位查阅其法宝/弃牌堆与星盘态势，再一键展开继续决断！
//
// 模态优先级金字塔与「暂收看桌面」防卡死设计详解：
// 1. 为什么暂收控制器必须放在顶层 `ModalRouter` 而非散落在 5 个子弹窗内部：
//    - 统一状态生命周期：当玩家在 `INTERRUPT_SNATCH`（夺宝询问）期间暂收弹窗看了一眼对手弃牌堆，随后展开点击“开抢”瞬间状态跃迁至 `COMBAT_TOKEN_ESCAPE` 或 `COMBAT_REACTION`；
//      顶层 `useEffect([view.phase, view.pendingChoice?.kind, view.priorityPlayerId])` 会立即侦测到阶段变化并将 `collapsed` 自动复位为 `false`，保证新阶段的决斗框第一时间自动弹出！
//    - 保留子弹窗内部草稿态：例如在 `CleanseDiscardModal` 洗髓多选框中已勾选 1 张废牌后点暂收看一眼抽牌堆剩余构成，再点展开重新挂载；
// 2. 折叠态交互穿透契约（`collapsed === true`）：
//    - 彻底卸载全屏深色遮罩 `.xx-modal-backdrop`，仅在屏幕顶部正中（`top: 66u, z-index: 92`）保留胶囊形鎏金召回横幅；
//    - 此时底层 `<TopSeatsBar />`（点击任意对手打开 `PlayerInspectModal` 看暗藏纳戒与弃牌堆）、`<MarketPanel />`（切页签看仙市）、`<HandFanBar />`（点左下看个人抽牌堆统计）
//      以及 `<PixiStarBoard />`（悬停看星宿灵草与奇遇分布）全部 100% 正常响应鼠标事件；
//    - 同时由于引擎此时 `view.legalActions` 仅包含该中断弹窗对应的动作（不含越阶段的 `PLAY_CARD` 或 `BUY_CARD`），玩家在观察牌桌时绝无误打出牌的风险！
// 3. 终局例外：唯独 `GAME_OVER` 终局仙榜对全桌所有席位无条件完整展示且不显示暂收按钮，确保飞升谢幕仪式庄重完整。
// 4. 四级中断路由映射速查表（由高到低短路返回唯一模态框）：
//    - 第一级 `GAME_OVER`                         -> `<TribulationVictoryModal />`（全员可见两段式仙榜与生涯道果结算）；
//    - 第二级 `TRIBULATION_DECISION`（限本人优先） -> `<TribulationVictoryModal />`（元婴雷劫法宝献祭与东皇残钟飞升台）；
//    - 第三级 `view.pendingChoice`（限本人优先）   -> 奇遇类进 `<EncounterModal />`，洗髓/弃牌/瞬移/取宝/毒蛊/掠夺进 `<CleanseDiscardModal />`；
//    - 第四级 杀伐与坊市主状态（限本人优先）       -> 夺宝/遁令/2D6反应/败北逃脱进 `<CombatDuelModal />`，坊市选牌与叫价进 `<AuctionModal />`。

import React, { useEffect, useState } from 'react';
import { getLocale } from '../../data/i18n';
import type { GameAction } from '../../shared/actions';
import type { PostMatchSettlementSummary } from '../../shared/profile';
import type { PlayerView } from '../../shared/types';
import { AuctionModal } from './AuctionModal';
import { CleanseDiscardModal } from './CleanseDiscardModal';
import { CombatDuelModal } from './CombatDuelModal';
import { EncounterModal } from './EncounterModal';
import { TribulationVictoryModal } from './TribulationVictoryModal';

export interface ModalRouterProps {
  view: PlayerView;
  matchSeed?: number;
  settlement?: PostMatchSettlementSummary | null;
  onAction: (action: GameAction) => void;
  onExitToMenu: () => void;
}

export const ModalRouter: React.FC<ModalRouterProps> = ({
  view,
  matchSeed,
  settlement,
  onAction,
  onExitToMenu,
}) => {
  const isEn = getLocale() === 'en-US';
  const [collapsed, setCollapsed] = useState(false);

  // 每当权威状态阶段、挂起栈类型或优先权归属切换时，自动展开新弹出的决断卷轴，防止漏看新中断
  useEffect(() => {
    setCollapsed(false);
  }, [view.phase, view.pendingChoice?.kind, view.priorityPlayerId]);

  // 1. 终局仙榜（GAME_OVER 对全员开放且无需折叠）
  if (view.phase === 'GAME_OVER') {
    return (
      <TribulationVictoryModal
        view={view}
        matchSeed={matchSeed}
        settlement={settlement}
        onAction={onAction}
        onExitToMenu={onExitToMenu}
      />
    );
  }

  // 非本人优先权时保持零遮罩，允许自由检视桌面卡牌、对手弃牌堆与星图节点
  if (view.priorityPlayerId !== view.viewerId) {
    return null;
  }

  // 解析本人当前待决的唯一领域模态框
  let activeModal: React.ReactNode = null;
  let modalTitle = '';

  if (view.phase === 'TRIBULATION_DECISION') {
    modalTitle = isEn ? 'Final Peak Tribulation' : '终极问鼎天劫决断';
    activeModal = (
      <TribulationVictoryModal
        view={view}
        matchSeed={matchSeed}
        settlement={settlement}
        onAction={onAction}
        onExitToMenu={onExitToMenu}
      />
    );
  } else if (view.pendingChoice) {
    if (
      view.pendingChoice.kind === 'ENCOUNTER_PICK_CARD' ||
      view.pendingChoice.kind === 'ENCOUNTER_CHOOSE_OPTION'
    ) {
      modalTitle = isEn ? 'Wilds Encounter' : '大荒奇遇抉择';
      activeModal = <EncounterModal view={view} onAction={onAction} />;
    } else {
      modalTitle = isEn ? 'Tactical Selection' : '神通秘法抉择';
      activeModal = <CleanseDiscardModal view={view} onAction={onAction} />;
    }
  } else if (
    view.phase === 'INTERRUPT_SNATCH' ||
    view.phase === 'COMBAT_TOKEN_ESCAPE' ||
    view.phase === 'COMBAT_REACTION' ||
    view.phase === 'COMBAT_DEFEAT_CHOICE'
  ) {
    modalTitle = isEn ? 'Duel & Snatch Decision' : '杀伐决斗 / 夺宝决断';
    activeModal = <CombatDuelModal view={view} onAction={onAction} />;
  } else if (view.phase === 'AUCTION_SELECT' || view.phase === 'AUCTION_BID') {
    modalTitle = isEn ? 'Market Auction' : '万宝坊市竞拍';
    activeModal = <AuctionModal view={view} onAction={onAction} />;
  }

  if (!activeModal) return null;

  // 折叠态：仅在屏幕顶部居中悬挂醒目鎏金召回条，完全放开底层星盘、仙市与两侧道友席位点击检视，同时以 display:none 保持子弹窗草稿勾选态不丢失！
  if (collapsed) {
    return (
      <>
        <div
          style={{
            position: 'fixed',
            top: 'calc(66 * var(--u))',
            left: '50%',
            transform: 'translateX(-50%)',
            zIndex: 92,
            background: 'rgba(16, 62, 76, 0.96)',
            border: '2px solid #facc15',
            borderRadius: 999,
            padding: '8px 18px',
            boxShadow: '0 10px 28px rgba(0,0,0,0.85), 0 0 18px rgba(250,204,21,0.35)',
            display: 'flex',
            alignItems: 'center',
            gap: 12,
          }}
        >
          <span style={{ color: '#fef08a', fontWeight: 700 }}>
            📜 {isEn ? `Paused: ${modalTitle}` : `已暂收【${modalTitle}】· 可自由点击星盘两侧名牌查看法宝/弃牌`}
          </span>
          <button className="xx-btn xx-btn-gold" onClick={() => setCollapsed(false)}>
            👁️ {isEn ? 'Expand Decision' : '展开卷轴继续决断'}
          </button>
        </div>
        <div style={{ display: 'none' }}>{activeModal}</div>
      </>
    );
  }

  // 展开态：渲染当前决断弹窗，并在顶部正中附带一键【暂收看桌面】开关
  return (
    <>
      <div
        style={{
          position: 'fixed',
          top: 'calc(14 * var(--u))',
          left: '50%',
          transform: 'translateX(-50%)',
          zIndex: 88,
        }}
      >
        <button
          className="xx-btn"
          style={{
            background: 'rgba(16, 62, 76, 0.95)',
            borderColor: '#facc15',
            color: '#fef08a',
            boxShadow: '0 6px 20px rgba(0,0,0,0.75)',
          }}
          onClick={() => setCollapsed(true)}
        >
          👁️ {isEn ? 'Peek Table (Hide Modal)' : '暂收卷轴（观察场上局势 / 对手法宝弃牌）'}
        </button>
      </div>
      {activeModal}
    </>
  );
};
