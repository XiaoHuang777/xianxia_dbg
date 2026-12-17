// 星图主舞台顶部阶段聚光引导条（src/ui/hud/PhaseSpotlightBanner.tsx，L6 界面层）。
// 上手引导设计：
// 1. 用鲜明的步骤徽章（【第1步·移动走位】->【第2步·出牌与行动】->【高潮中断响应】）告诉新手当前唯一焦点；
// 2. 在移动阶段同步平铺所有合法落点快捷按钮（带野生灵草 🌿 提醒），兼容触控屏与偏好按钮点击的玩家。

// 状态机阶段与新手引导文案映射逻辑：
// - 非本人优先权（!isMyTurn）：显示“场外调息”并点名当前正在思考或响应中断的修士道号，消除联机等待焦虑；
// - TURN_MOVE   ：高亮亮金徽章“第1步 · 星图走位”，并在右侧并列渲染可达节点快捷按钮（含野生灵草 🌿 角标与悬停地形检视）；
// - TURN_ACTION ：高亮“第2步 · 运功博弈”，提示先打 0 费手牌攒灵力/法力，再去右侧仙市购卡、斩妖或灵力冲关；
// - 其余中断窗口：显示“机缘决断”，引导玩家在中央弹出的专属卷轴中完成奇遇、洗髓、夺宝或雷劫抉择。
//
// 双通道走位输入等价性（星图直点 vs 横幅快捷钮）：
// - 无论玩家直接在下方 PixiJS 星盘点击发光圆盘，还是点击本横幅右侧自动铺开的 `[O-1 苍梧山门 🌿]` 快捷按钮，
//   派发的均为 `view.legalActions` 中完全相同的 `MOVE` 动作对象，同时鼠标划过快捷钮也会在左下唤醒该星宿的 2.2× 高清地形检视。

import React from 'react';
import { getBundle } from '../../data/i18n';
import type { GameAction } from '../../shared/actions';
import type { LocaleCode, PlayerView } from '../../shared/types';
import { setInspectedTarget } from '../state/inspect-context';

/**
 * 星图上方阶段聚光横幅入参：
 * 与外层 .xx-table-layout 的 spotlight-move / spotlight-action 聚光灯样式联动，
 * 让新手玩家在任何时刻只需扫一眼本横幅左侧的亮色步骤标签，即可明确当前该点星图走位还是该打手牌买卡。
 */
export interface PhaseSpotlightBannerProps {
  view: PlayerView;
  locale: LocaleCode;
  onAction: (action: GameAction) => void;
}

export const PhaseSpotlightBanner: React.FC<PhaseSpotlightBannerProps> = ({
  view,
  locale,
  onAction,
}) => {
  const bundle = getBundle(locale);
  const isEn = locale === 'en-US';
  const isMyTurn = view.priorityPlayerId === view.viewerId;
  const priorityPlayer = view.players.find((p) => p.id === view.priorityPlayerId);

  const moveActions = view.legalActions.filter(
    (a): a is Extract<GameAction, { type: 'MOVE' }> => a.type === 'MOVE',
  );

  // 合成高辨识度的分步提示，降低首次游玩认知门槛
  let stepBadge = '';
  let guideText = '';
  if (!isMyTurn) {
    stepBadge = isEn ? 'OPPONENT' : '场外调息';
    guideText = `${bundle.ui.guideWait} (${priorityPlayer?.name ?? ''})`;
  } else if (view.phase === 'TURN_MOVE') {
    stepBadge = isEn ? 'STEP 1 · MOVE' : '第1步 · 星图走位';
    guideText = bundle.ui.guideMove;
  } else if (view.phase === 'TURN_ACTION') {
    stepBadge = isEn ? 'STEP 2 · ACTION' : '第2步 · 运功博弈';
    guideText = bundle.ui.guideAction;
  } else {
    stepBadge = isEn ? 'INTERRUPT' : '机缘决断';
    guideText = bundle.ui.guideInterrupt;
  }

  return (
    <div className="xx-phase-banner">
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <span
          className="xx-tag"
          style={{
            background: isMyTurn ? 'rgba(250, 204, 21, 0.24)' : 'rgba(148, 163, 184, 0.16)',
            border: isMyTurn ? '1px solid #facc15' : '1px solid rgba(148, 163, 184, 0.35)',
            color: isMyTurn ? '#fef08a' : '#cbd5e1',
          }}
        >
          {stepBadge}
        </span>
        <span style={{ color: isMyTurn ? '#fffbeb' : '#cbd5e1', fontWeight: 600 }}>
          {guideText}
        </span>
      </div>

      {/* 移动阶段快捷目标按钮组：悬停按钮同样在左下 2.2× 高清检视器预览目标节点规则与野生灵草，点击效果与直接点星图圆盘完全等价 */}
      {isMyTurn && moveActions.length > 0 && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          {moveActions.map((mv) => {
            const herbs = view.nodeHerbs[mv.targetNodeId] ?? 0;
            return (
              <button
                key={mv.targetNodeId}
                className="xx-btn xx-btn-gold"
                style={{ padding: '4px 10px', fontSize: '0.92em' }}
                onMouseEnter={() =>
                  setInspectedTarget({
                    kind: 'node',
                    nodeId: mv.targetNodeId,
                    herbCount: herbs,
                    hasBoat: view.auctionTokenNodeId === mv.targetNodeId,
                  })
                }
                onMouseLeave={() => setInspectedTarget(null)}
                onClick={() => onAction(mv)}
              >
                → {bundle.nodes[mv.targetNodeId]?.name}
                {herbs > 0 ? ' 🌿' : ''}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};
