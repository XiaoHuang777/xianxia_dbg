// 博弈卷轴弹窗统一分发路由器（src/ui/modals/ModalRouter.tsx，L6 界面层）。
// 职责：遵循引擎状态机中断优先级金字塔，将当前活跃的中断/挂起交互精确路由至对应独立领域弹窗，
// 非本人优先权期间（除 GAME_OVER 终局仙榜外）绝不弹出遮罩，保障流畅观战与记牌体验。
// 路由互斥保证：任一时刻至多返回 1 个模态弹窗组件，严格按【终局/雷劫 -> 挂起二次点选栈 -> 夺宝/决斗 -> 坊市明拍】四级优先级短路匹配。

import React from 'react';
import type { GameAction } from '../../shared/actions';
import type { PlayerView } from '../../shared/types';
import { AuctionModal } from './AuctionModal';
import { CleanseDiscardModal } from './CleanseDiscardModal';
import { CombatDuelModal } from './CombatDuelModal';
import { EncounterModal } from './EncounterModal';
import { TribulationVictoryModal } from './TribulationVictoryModal';

export interface ModalRouterProps {
  view: PlayerView;
  onAction: (action: GameAction) => void;
  onExitToMenu: () => void;
}

export const ModalRouter: React.FC<ModalRouterProps> = ({ view, onAction, onExitToMenu }) => {
  // 1. 终局仙榜与元婴雷劫（GAME_OVER 对全员开放，雷劫仅对本人开放）
  if (view.phase === 'GAME_OVER' || view.phase === 'TRIBULATION_DECISION') {
    return (
      <TribulationVictoryModal view={view} onAction={onAction} onExitToMenu={onExitToMenu} />
    );
  }

  // 非本人优先权时保持零遮罩，允许自由检视桌面卡牌、弃牌堆与星图节点。
  // 例外说明：唯独 GAME_OVER 终局仙榜已在上方第 1 分支提前拦截放行，确保任何席位渡劫飞升瞬间全房 4 人同时看到荣耀仙榜。
  if (view.priorityPlayerId !== view.viewerId) {
    return null;
  }

  // 2. 挂起二次选择栈（奇遇翻牌与 A/B 检定 vs 洗髓/弃牌/瞬移/取宝/毒蛊/掠夺）
  if (view.pendingChoice) {
    if (
      view.pendingChoice.kind === 'ENCOUNTER_PICK_CARD' ||
      view.pendingChoice.kind === 'ENCOUNTER_CHOOSE_OPTION'
    ) {
      return <EncounterModal view={view} onAction={onAction} />;
    }
    return <CleanseDiscardModal view={view} onAction={onAction} />;
  }

  // 3. 场外杀人夺宝、2D6 零手牌决斗反应与战败逃脱
  if (
    view.phase === 'INTERRUPT_SNATCH' ||
    view.phase === 'COMBAT_REACTION' ||
    view.phase === 'COMBAT_DEFEAT_CHOICE'
  ) {
    return <CombatDuelModal view={view} onAction={onAction} />;
  }

  // 4. 万宝坊市起拍选牌与顺时针明拍加价
  if (view.phase === 'AUCTION_SELECT' || view.phase === 'AUCTION_BID') {
    return <AuctionModal view={view} onAction={onAction} />;
  }

  return null;
};
