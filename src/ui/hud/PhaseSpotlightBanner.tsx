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
// v0.3.7 围桌沉浸式顶栏收敛契约（承接原顶栏的全局轮次、拍卖宝船方位与联机烧绳/传音控件）：
// - 为什么将【第 N 轮 · ⛵ 宝船停泊节点】【⏳ 联机倒计时】与【💬 传音】合入本横幅首行右侧：
//   修士席位名牌移至星盘左右两侧后，彻底撤除了横跨全屏的旧版顶栏，使牌桌主网格简化为纯净的两行两列结构；
//   将全局轮次、宝船当前坐标（悬停即刻在左下 2.2× 大卡展示该坊市/外圈格详情）、联机防烧绳秒表（`<=15s` 自动泛红警示）与 6 句仙侠快捷传音下拉菜单内聚在首行右侧，
//   既做到零额外纵向空间占用，又让玩家视线在看回合指引的同时一眼掌握宝船离下一座拍卖坊市还有几步！
// - 快捷传音下拉防遮挡：传音菜单采用 `position: absolute; right: 0; z-index: 96` 浮层展开，选定一句传音后自动收起并由权威房主执行 3 秒防刷屏限流广播。
// - 联机烧绳紧急态色彩跳变契约（`turnRemainingSec`）：
//   • 单机模式下 `turnRemainingSec` 为 `null`，自动隐藏秒表保持界面宁静无压迫感；
//   • 联机常规思考期（`> 15s`）以柔和琥珀色展示剩余秒数；一旦进入最后 `<= 15s` 读秒阶段（或跨回合 15s 夺宝/遁令中断窗口），
//     胶囊立即切换为高对比丹砂红边框与浅红警示字，直观提醒当前优先权修士尽快落槌避免触发防烧绳自动保守代打。
// - 宝船坐标悬停检视联动：鼠标移至首行右侧 `⛵ [星宿名]` 胶囊时，直接向 `inspect-context` 写入 `{ kind: 'node', hasBoat: true }`，方便随时核对下一次万宝盛会开拍位置。
// - 触控与高倍率无折行保障：首行采用 `flex-wrap: wrap` 配合紧凑胶囊间距，在 1280×720 窗口 + 130% 字号下依然保持清晰双行层级而不挤压下方星盘。
// - 纯展示无状态约束：除联机快捷传音下拉开关 `chatMenuOpen` 外，本组件不持有任何游戏逻辑副本，100% 由传入 `view` 纯函数派生。
// v0.3.8 跨回合走位导航增强契约：
// 1. 宝船开拍倒计时常驻：首行右侧 `⛵ [星宿名]` 直接追加 `（再 K 回抵 [坊市名] 开拍）`，使攒够灵石的玩家提前 2~3 回合向目标坊市靠拢；
// 2. 步数边界前置披露：走棋阶段第二行首枚天青胶囊明确区分“宗门内（闭关剩余回数 / 1步出山）”与“外圈（可走 1~X 步）”；
// 3. 目的地标签一步看全：每个快捷落点按钮直接内联 `步数 + 地形特权（🛡️禁武 / 🪙补遁令 / 🏮坊市-1灵石 / ⛩️山门）+ 场上资源（🌿有灵草 / ❓有奇遇）+ ⚔️有对手`。

import React, { useState } from 'react';
import { getBundle } from '../../data/i18n';
import { loadGameDatabase } from '../../data/loader';
import {
  analyzeBoardRouteForPlayer,
  computeNextMarketBoatEta,
  computePlayerMoveBreakdown,
} from '../../engine';
import type { GameAction } from '../../shared/actions';
import type { LocaleCode, PlayerView } from '../../shared/types';
import { buildNodeInspectTarget, setInspectedTarget } from '../state/inspect-context';
import { QUICK_CHAT_EMOTES } from './TopSeatsBar';
import { deriveTurnGuidance, type TurnCanDoChip } from './turn-advisor';

export interface PhaseSpotlightBannerProps {
  view: PlayerView;
  locale: LocaleCode;
  turnRemainingSec?: number | null;
  onSendQuickChat?: (emoteId: string) => void;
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
  turnRemainingSec,
  onSendQuickChat,
  onAction,
}) => {
  const db = loadGameDatabase();
  const bundle = getBundle(locale);
  const isEn = locale === 'en-US';
  const [chatMenuOpen, setChatMenuOpen] = useState(false);
  const isMyTurn = view.priorityPlayerId === view.viewerId;
  const self = view.players.find((p) => p.id === view.viewerId);
  const priorityPlayer = view.players.find((p) => p.id === view.priorityPlayerId);
  // 调用四阶回合参谋纯函数，一次性算出本帧的智能下一步建议（shouldDoAdvice）与可执行事项胶囊列表（canDoChips）
  const guidance = deriveTurnGuidance(view, locale);

  // 提取当前合法走棋动作列表（仅在本人 `TURN_MOVE` 阶段非空，其余阶段为空数组自动收起目的地快捷钮）
  const moveActions = view.legalActions.filter(
    (a): a is Extract<GameAction, { type: 'MOVE' }> => a.type === 'MOVE',
  );
  // 计算万宝楼船顺时针驶入下一座外圈坊市（O-3/O-8/O-12）的精确剩余玩家回合数（样例：宝船在 O-12 -> 距 O-3 东海云市还差 3 个玩家回合）
  const boatEta = computeNextMarketBoatEta(view.auctionTokenNodeId);
  const nextMarketName =
    bundle.nodes[boatEta.nextMarketNodeId]?.name ?? boatEta.nextMarketNodeId;
  // 拆解本人当前步数上限与内外圈驻留约束（用于走棋横幅左侧展示“宗门闭关剩余次数/1步出山”或“外圈可走 1~X 步”）
  const selfMoveInfo = self ? computePlayerMoveBreakdown(self) : null;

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
            minWidth: 180,
          }}
        >
          {guidance.shouldDoAdvice}
        </span>

        {/* 右侧内嵌：当前大轮次 + 拍卖宝船位置（联机模式附带倒计时秒表与快捷传音气泡入口） */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
          {typeof turnRemainingSec === 'number' && turnRemainingSec >= 0 && (
            <span
              className="xx-tag"
              style={{
                background:
                  turnRemainingSec <= 12 ? 'rgba(185, 28, 28, 0.48)' : 'rgba(24, 78, 94, 0.9)',
                border: `1px solid ${turnRemainingSec <= 12 ? '#fb7185' : 'rgba(201,164,92,0.4)'}`,
                color: turnRemainingSec <= 12 ? '#ffe4e6' : '#fde68a',
                fontWeight: 800,
              }}
            >
              ⏳ {turnRemainingSec}s
            </span>
          )}
          <span
            className="xx-tag"
            style={{
              background: 'rgba(12, 34, 44, 0.78)',
              border: '1px solid rgba(250, 204, 21, 0.42)',
              color: '#fde68a',
              fontWeight: 700,
              fontSize: '0.86em',
              cursor: 'var(--cursor-inspect)',
            }}
            onMouseEnter={() =>
              setInspectedTarget(buildNodeInspectTarget(view, view.auctionTokenNodeId))
            }
            onMouseLeave={() => setInspectedTarget(null)}
          >
            {(bundle.ui.roundFmt ?? '第 {n} 轮').replace('{n}', String(view.round))} ·{' '}
            ⛵{bundle.nodes[view.auctionTokenNodeId]?.name}
            {isEn
              ? ` (${boatEta.turnsUntilNextMarket}t → ${nextMarketName})`
              : `（再${boatEta.turnsUntilNextMarket}回抵${nextMarketName}开拍）`}
          </span>

          {onSendQuickChat && (
            <div style={{ position: 'relative' }}>
              <button
                className="xx-btn"
                style={{ padding: '3px 8px', fontSize: '0.88em' }}
                onClick={() => setChatMenuOpen((v) => !v)}
                title={isEn ? 'Quick Chat Emotes' : '仙侠快捷传音'}
              >
                💬
              </button>
              {chatMenuOpen && (
                <div
                  style={{
                    position: 'absolute',
                    right: 0,
                    top: 'calc(100% + 6px)',
                    zIndex: 60,
                    background: 'rgba(18, 66, 80, 0.98)',
                    border: '1.5px solid #facc15',
                    borderRadius: 10,
                    padding: 8,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 5,
                    minWidth: 190,
                    boxShadow: '0 14px 36px rgba(0,0,0,0.85)',
                  }}
                >
                  {QUICK_CHAT_EMOTES.map((em) => (
                    <button
                      key={em.id}
                      className="xx-btn"
                      style={{ justifyContent: 'flex-start', padding: '5px 10px', fontSize: '0.88em' }}
                      onClick={() => {
                        onSendQuickChat(em.id);
                        setChatMenuOpen(false);
                      }}
                    >
                      {isEn ? em.en : em.zh}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* 第二行（走棋阶段）：显式展示当前步数上限/山门限制，并平铺带【步数 + 地形特殊点 + 风险】的可达目的地按钮：
          - 步数计算：引擎下发的 `mv.path` 含起点与终点（如 `['O-1', 'O-2', 'O-3']` -> `stepCount = path.length - 1 = 2 步`），原地闭关则标 `0步`；
          - 补遁令判定：仅当玩家当前 `escapeTokens < 1` 且目标格为内圈宗门（非原地闭关，即从外圈山门退入宗门）时才高亮 `🪙补遁令`；
          - 坊市开拍预警：当目标格是坊市且宝船距该坊市 `<= 2` 个玩家回合时追加 `⛵将开拍!`，提醒有灵石的玩家提前踩点享 -1 灵石优惠；
          - 悬停联动：滑过任一快捷去处按钮同步向 `inspect-context` 推送 `buildNodeInspectTarget`，在左下唤醒完整跨回合路线与对抗态势卡。 */}
      {isMyTurn && moveActions.length > 0 && (
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 6 }}>
          {selfMoveInfo && (
            <span
              className="xx-tag"
              style={{
                background: 'rgba(56, 189, 248, 0.16)',
                border: '1px solid rgba(125, 211, 252, 0.45)',
                color: '#bae6fd',
                fontSize: '0.82em',
                fontWeight: 700,
              }}
            >
              👣{' '}
              {selfMoveInfo.inInner
                ? isEn
                  ? `In Sect: Stay (${selfMoveInfo.remainingStayChoices} left) or 1-step out (Outer 1~${selfMoveInfo.maxOuterMove})`
                  : `宗门走法：闭关(还可待${selfMoveInfo.remainingStayChoices}回) 或 1步出山（外圈步数 1~${selfMoveInfo.maxOuterMove}）`
                : isEn
                  ? `Move Range: Outer 1~${selfMoveInfo.maxOuterMove} step(s)`
                  : `本回步数：外圈可走 1~${selfMoveInfo.maxOuterMove} 步`}
            </span>
          )}
          <span style={{ fontSize: '0.86em', color: '#fde68a', fontWeight: 700 }}>
            {isEn ? 'Destinations:' : '可选去处：'}
          </span>
          {moveActions.map((mv) => {
            const selfNodeId = priorityPlayer?.nodeId;
            const targetCfg = db.mapById[mv.targetNodeId];
            const isStay = mv.targetNodeId === selfNodeId;
            const stepCount = Math.max(0, (mv.path?.length ?? 2) - 1);
            const targetInInner = targetCfg?.ring === 'inner';
            const refillsToken = !isStay && targetInInner && (self?.escapeTokens ?? 1) < 1;
            const herbs = view.nodeHerbs[mv.targetNodeId] ?? 0;
            const hasEnc = Boolean(view.nodeEncounters?.[mv.targetNodeId]);
            const isMarket = targetCfg?.type === 'market';
            const isGate = targetCfg?.type === 'gate';
            const marketEta = isMarket ? boatEta.turnsByMarketId[mv.targetNodeId] : undefined;
            const routeInfo = analyzeBoardRouteForPlayer(view, mv.targetNodeId);
            const hasDuelRival = routeInfo.nearbyDuelRivalIds.length > 0;

            return (
              <button
                key={mv.targetNodeId}
                className={`xx-btn ${isStay ? 'xx-btn-jade' : 'xx-btn-gold'}`}
                style={{ padding: '4px 9px', fontSize: '0.88em' }}
                onMouseEnter={() =>
                  setInspectedTarget(buildNodeInspectTarget(view, mv.targetNodeId))
                }
                onMouseLeave={() => setInspectedTarget(null)}
                onClick={() => onAction(mv)}
              >
                {isStay
                  ? isEn
                    ? `🧘 Stay (0st) · ${bundle.nodes[mv.targetNodeId]?.name} 🛡️Safe`
                    : `🧘 原地闭关(0步) · ${bundle.nodes[mv.targetNodeId]?.name} 🛡️禁武`
                  : isEn
                    ? `→ ${bundle.nodes[mv.targetNodeId]?.name} (${stepCount}st)`
                    : `→ ${bundle.nodes[mv.targetNodeId]?.name}(${stepCount}步)`}
                {!isStay && targetInInner ? (isEn ? ' 🛡️Safe' : ' 🛡️禁武') : ''}
                {refillsToken ? (isEn ? ' 🪙+Token' : ' 🪙补遁令') : ''}
                {isMarket
                  ? isEn
                    ? ` 🏮Market(-1💎${marketEta && marketEta <= 2 ? '·⛵Soon!' : ''})`
                    : ` 🏮坊市(-1灵石${marketEta && marketEta <= 2 ? '·⛵将开拍!' : ''})`
                  : ''}
                {isGate ? (isEn ? ' ⛩️Gate' : ' ⛩️山门') : ''}
                {herbs > 0 ? (isEn ? ' 🌿Herb' : ' 🌿有灵草') : ''}
                {hasEnc ? (isEn ? ' ❓Event' : ' ❓有奇遇') : ''}
                {hasDuelRival ? (isEn ? ' ⚔️Rival' : ' ⚔️有对手') : ''}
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
