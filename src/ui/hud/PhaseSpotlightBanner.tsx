// 星图主舞台顶部「四阶回合行动罗盘」横幅（src/ui/hud/PhaseSpotlightBanner.tsx，L6 界面层）。
// 设计目的（遵循 docs/ux-design-laws.md 法则 3）：
// 实时在牌桌最显眼位置向玩家传达三层关键信息：
// 1. 【现在是谁的回合 & 当前第几步】：用高对比亮金胶囊明确打出 `⚡ 你的回合 · 第1步走棋` / `⚡ 你的回合 · 第2步行动` / `⏳ [对手名] 行动中`；
// 2. 【我应该干什么】（智能参谋建议）：调用 `deriveTurnGuidance` 实时输出一句小学生秒懂的下一步最优操作建议；
// 3. 【我可以干什么】（实时可执行清单）：
//    - 走棋阶段：直接铺开所有可达落点快捷按钮（附 `🌿有灵草`、`❓有奇遇`、`🪙补遁令` 直观标注，悬停联动 2.2× 高清节点检视）；
//    - 行动阶段：动态点亮当前真正能做的动作胶囊（`🃏 打免费手牌`、`⚡ 可突破升级`、`✨ 可升级功法`、`⚔️ 可打妖兽`、`🛒 可买新牌`、`🗡️ 可挑战对手`）。
// 布局避让契约（对应 xianxia-theme.css `.xx-phase-banner`）：
// - 本组件在 `.xx-board-stage` 纵向弹性盒中固定置于顶部（`flex-shrink: 0`），下方 `.xx-board-canvas-host` 占满剩余 `flex: 1; min-height: 0` 高度；
// - 因此无论横幅当前展示 1 行还是展开第 2 行胶囊条，PixiJS 星盘的 `ResizeObserver` 均会自动收缩画布半径以完整露出顶部 `O-1 青云山门`，绝不遮挡星宿圆盘；
// - 走棋双通道输入等价性：玩家点击本横幅中的 `[→ 青云山门 🌿有灵草]` 按钮与直接点击下方 WebGL 星盘发光节点派发的 `MOVE` 动作 100% 同源，兼顾触控屏与键鼠习惯；
// - 胶囊五色预注意编码（Pre-Attentive Color Coding）：
//   • `gold`（鎏金）：核心推进项（走棋、打免费手牌、突破升境界）；
//   • `blue`（天青）：对应蓝灵力消费（仙市买新牌）；
//   • `purple`（紫电）：对应紫法力消费（讨伐外圈红框妖兽）；
//   • `jade`（翠玉）：职业功法升级、法宝技能或本回合事项全部完成绿灯态；
//   • `red`（赤砂）：外圈邻格主动决斗挑战（高风险对抗操作）。
// 状态流转样例：
// - 样例 1（开局走棋期）：`stepBadge = "⚡ 你的回合 · 第1步走棋"` -> 第二行渲染 `[🧘 原地留守 · 太虚剑坪]` 与 `[→ 青云山门 🌿有灵草]`；
// - 样例 2（刚走完棋手握 5 张牌）：`stepBadge = "⚡ 你的回合 · 第2步行动"` -> 参谋建议先打免费手牌，第二行渲染 `[🃏 打免费手牌 (5 张)]`；
// - 样例 3（手牌打完、灵力花光）：第二行自动切换为翠绿胶囊 `✅ 本回合事项已全部做完，可点右下绿色【结束回合】`，与右下角绿灯按钮前后呼应。

import React from 'react';
import { getBundle } from '../../data/i18n';
import { loadGameDatabase } from '../../data/loader';
import type { GameAction } from '../../shared/actions';
import type { LocaleCode, PlayerView } from '../../shared/types';
import { setInspectedTarget } from '../state/inspect-context';
import { deriveTurnGuidance, type TurnCanDoChip } from './turn-advisor';

export interface PhaseSpotlightBannerProps {
  view: PlayerView;
  locale: LocaleCode;
  onAction: (action: GameAction) => void;
}

// 五种可执行事项胶囊的视觉配色映射表：严格对齐游戏内资源颜色心智模型（金=核心推进、翠=功法/完成、蓝=灵力买牌、紫=法力打怪、红=对决挑战）
// 之所以采用静态常量表而非内联三元表达式，是为了让行动阶段渲染 1~6 枚胶囊时零对象重复分配且色彩对比度统一满足高可读标准。
const CHIP_STYLES: Record<
  TurnCanDoChip['tone'],
  { bg: string; border: string; color: string }
> = {
  gold: { bg: 'rgba(250, 204, 21, 0.2)', border: '#facc15', color: '#fef08a' },
  jade: { bg: 'rgba(52, 211, 153, 0.2)', border: '#34d399', color: '#a7f3d0' },
  blue: { bg: 'rgba(56, 189, 248, 0.2)', border: '#38bdf8', color: '#bae6fd' },
  purple: { bg: 'rgba(192, 132, 252, 0.22)', border: '#c084fc', color: '#e9d5ff' },
  red: { bg: 'rgba(251, 113, 133, 0.2)', border: '#fb7185', color: '#fecdd3' },
};

export const PhaseSpotlightBanner: React.FC<PhaseSpotlightBannerProps> = ({
  view,
  locale,
  onAction,
}) => {
  const db = loadGameDatabase();
  const bundle = getBundle(locale);
  const isEn = locale === 'en-US';
  const isMyTurn = view.priorityPlayerId === view.viewerId;
  const self = view.players.find((p) => p.id === view.viewerId);
  const priorityPlayer = view.players.find((p) => p.id === view.priorityPlayerId);
  // 调用四阶回合参谋纯函数，一次性算出本帧的智能下一步建议（shouldDoAdvice）与可执行事项胶囊列表（canDoChips）
  const guidance = deriveTurnGuidance(view, locale);

  // 提取当前合法走棋动作列表（仅在本人 `TURN_MOVE` 阶段非空，其余阶段为空数组自动收起目的地快捷钮）
  const moveActions = view.legalActions.filter(
    (a): a is Extract<GameAction, { type: 'MOVE' }> => a.type === 'MOVE',
  );

  // 组装左上回合归属与步骤主印章：严格区分本人常规两步、本人场外弹窗决断与等待其他席位落子四种状态
  let stepBadge = '';
  if (!isMyTurn) {
    stepBadge = isEn
      ? `⏳ ${priorityPlayer?.name ?? 'Rival'}'s Turn`
      : `⏳ ${priorityPlayer?.name ?? '对手'} 的回合`;
  } else if (view.phase === 'TURN_MOVE' && !view.pendingChoice) {
    stepBadge = isEn ? '⚡ YOUR TURN · STEP 1 MOVE' : '⚡ 你的回合 · 第1步走棋';
  } else if (view.phase === 'TURN_ACTION' && !view.pendingChoice) {
    stepBadge = isEn ? '⚡ YOUR TURN · STEP 2 ACT' : '⚡ 你的回合 · 第2步行动';
  } else {
    stepBadge = isEn ? '🔔 YOUR DECISION' : '🔔 轮到你决断';
  }

  return (
    <div
      className="xx-phase-banner"
      style={{
        borderColor: isMyTurn ? '#facc15' : 'rgba(148, 163, 184, 0.32)',
        boxShadow: isMyTurn ? '0 0 16px rgba(250, 204, 21, 0.18)' : 'none',
        flexDirection: 'column',
        alignItems: 'stretch',
        gap: 6,
      }}
    >
      {/* 第一行：醒目回合归属印章 + 「我应该干什么」智能参谋建议 */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
        <span
          className="xx-tag"
          style={{
            background: isMyTurn ? 'rgba(250, 204, 21, 0.26)' : 'rgba(148, 163, 184, 0.16)',
            border: isMyTurn ? '1.5px solid #facc15' : '1px solid rgba(148, 163, 184, 0.35)',
            color: isMyTurn ? '#fef08a' : '#cbd5e1',
            fontWeight: 800,
          }}
        >
          {stepBadge}
        </span>
        <span
          style={{
            color: isMyTurn ? '#fffbeb' : '#cbd5e1',
            fontWeight: 600,
            lineHeight: 1.4,
            flex: 1,
            minWidth: 200,
          }}
        >
          {guidance.shouldDoAdvice}
        </span>
      </div>

      {/* 第二行（走棋阶段）：平铺可达目的地按钮，直观标出灵草、奇遇与回宗补遁令 */}
      {isMyTurn && moveActions.length > 0 && (
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 6 }}>
          <span style={{ fontSize: '0.86em', color: '#fde68a', fontWeight: 700 }}>
            {isEn ? 'Can Move To:' : '现在可去：'}
          </span>
          {moveActions.map((mv) => {
            const selfNodeId = priorityPlayer?.nodeId;
            // 当目标格等于自身当前所在宗门格时，代表 0 步原地闭关留守（最多连待 2 回合，第 3 回合引擎强制出山）
            const isStay = mv.targetNodeId === selfNodeId;
            const targetInInner = db.mapById[mv.targetNodeId]?.ring === 'inner';
            // 当玩家从外圈山门退回对应内圈宗门且当前遁令已耗尽（`escapeTokens < 1`）时，醒目标注 `🪙补遁令` 提示免费回令收益
            const refillsToken = !isStay && targetInInner && (self?.escapeTokens ?? 1) < 1;
            const herbs = view.nodeHerbs[mv.targetNodeId] ?? 0;
            const hasEnc = Boolean(view.nodeEncounters?.[mv.targetNodeId]);
            return (
              <button
                key={mv.targetNodeId}
                className={`xx-btn ${isStay ? 'xx-btn-jade' : 'xx-btn-gold'}`}
                style={{ padding: '4px 10px', fontSize: '0.9em' }}
                onMouseEnter={() =>
                  setInspectedTarget({
                    kind: 'node',
                    nodeId: mv.targetNodeId,
                    herbCount: herbs,
                    hasEncounter: hasEnc,
                    hasBoat: view.auctionTokenNodeId === mv.targetNodeId,
                  })
                }
                onMouseLeave={() => setInspectedTarget(null)}
                onClick={() => onAction(mv)}
              >
                {isStay
                  ? isEn
                    ? `🧘 Stay at ${bundle.nodes[mv.targetNodeId]?.name}`
                    : `🧘 原地留守 · ${bundle.nodes[mv.targetNodeId]?.name}`
                  : `→ ${bundle.nodes[mv.targetNodeId]?.name}`}
                {herbs > 0 ? (isEn ? ' 🌿Herb' : ' 🌿有灵草') : ''}
                {hasEnc ? (isEn ? ' ❓Event' : ' ❓有奇遇') : ''}
                {refillsToken ? (isEn ? ' 🪙+Token' : ' 🪙补遁令') : ''}
              </button>
            );
          })}
        </div>
      )}

      {/* 第二行（行动阶段）：「我可以干什么」实时可执行事项胶囊清单 */}
      {isMyTurn && view.phase === 'TURN_ACTION' && !view.pendingChoice && (
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 6 }}>
          <span style={{ fontSize: '0.86em', color: '#94a3b8', fontWeight: 700 }}>
            {isEn ? 'Can Do Now:' : '现在能干：'}
          </span>
          {guidance.canDoChips.length === 0 ? (
            <span
              className="xx-tag"
              style={{
                background: 'rgba(16, 185, 129, 0.22)',
                border: '1px solid #34d399',
                color: '#a7f3d0',
                fontWeight: 700,
              }}
            >
              {isEn
                ? '✅ Nothing left to spend — Ready to End Turn!'
                : '✅ 本回合事项已全部做完，可点右下绿色【结束回合】'}
            </span>
          ) : (
            guidance.canDoChips.map((chip) => {
              const st = CHIP_STYLES[chip.tone];
              return (
                <span
                  key={chip.id}
                  className="xx-tag"
                  style={{
                    background: st.bg,
                    border: `1px solid ${st.border}`,
                    color: st.color,
                    fontWeight: 700,
                    fontSize: '0.86em',
                  }}
                >
                  {chip.label}
                </span>
              );
            })
          )}
        </div>
      )}
    </div>
  );
};
