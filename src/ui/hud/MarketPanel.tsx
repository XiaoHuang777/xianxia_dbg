// 中央三组公开仙市牌列组件（src/ui/hud/MarketPanel.tsx，L6 界面层）。
// 职责：
// 1. 自适应页签（内圈默认看宗门 3 格，出山自动切大荒 6 格，随时可切回看另一环或预览万宝坊市 3 件稀有拍品）；
// 2. 联动打牌/买牌飞牌特效：购入卡牌点击瞬间从该卡原位飞出一道金光落入左下个人弃牌堆，斩杀妖兽点击瞬间原地迸发赤金剑芒！

// 三大中央牌列规则与视觉反馈对照（供后续扩充新市场页签或特殊商店机制参考）：
// 1. 内圈宗门牌列（3 格）：总库 24 张过渡功法/基础法器，买空即止不重洗，仅限身处 I-1..I-4 宗门安全区的修士用灵力购入；
// 2. 外圈大荒牌列（6 格）：总库 54 张高阶神通、灵宝与妖兽，买牌或斩妖后当场补齐 6 格，且万宝楼船每次进坊市时自动淘汰最左侧 1 张旧牌；
//    点击可购牌发射飞向弃牌堆的金色流光（flightKind='buy_card'），点击可斩妖兽迸发原地十字剑芒（flightKind='slay_monster'）；
// 3. 万宝坊市预览列（3 格）：总库 18 张破境仙丹/上古秘术/镇教至宝，平时公开供全桌规划攒灵石策略，楼船抵 O-4/O-8/O-12 时开拍置牌库顶。

// 仙市交互权限与防误触设计细节：
// - 跨环空间隔离（规则 1）：内圈宗门修士点开【窥看大荒】页签时，由于引擎 `getLegalActions` 未下发外圈 `BUY_CARD / SLAY_MONSTER`，
//   全部 6 张外圈牌自然处于只读检视态（悬停仍可弹出 2.2× 高清大卡看清效果与战利品材料），顶栏同步提示“须出山后方可交互”；
// - 货币分流防呆：外圈法术与法宝牌仅绑定灵力购买动作 `buyAct`，外圈妖兽牌仅绑定法力讨伐动作 `slayAct`，从源头杜绝买错妖兽；
// - 高速查找性能：每次渲染前将 `view.legalActions` 中的购牌与斩妖动作转为 `Map<instanceId, GameAction>`，9 张展示卡查表总复杂度严格 O(1)。
//
// 实付动态折扣费用自动回显（overrideCost 数据流）：
// - 引擎仅负责判合法，但前端渲染仙市卡牌时若玩家触发了阵符修 Lv2+“首购 -1 灵”、器修 Lv2+“买法宝 -1 灵”或剑修“首战大妖 -1 法”，
//   玩家悬停与查看牌面时可结合自身当前灵力/法力球高亮绿色可买边框（`actionMode="buyable"`）或赤金可斩边框（`actionMode="slayable"`），
//   不可交互牌统一退为沉稳暗框（`actionMode="disabled"`），视觉焦点一目了然。
import React, { useState } from 'react';
import { getBundle, getLocale } from '../../data/i18n';
import { loadGameDatabase } from '../../data/loader';
import type { GameAction } from '../../shared/actions';
import type { PlayerView } from '../../shared/types';
import { CardView } from '../cards/CardView';

/**
 * 中央三组公开牌列组件入参：
 * - view      : 包含宗门 innerRow(3张)、大荒 outerRow(6张) 与万宝坊市 auctionRow(3张) 明牌快照及剩余牌堆张数；
 * - speedScale: 透传当前 1x/2x 演出倍速给飞牌特效引擎，使购入飞入弃牌堆与斩妖剑痕动画与全局节奏严丝合缝。
 */
export interface MarketPanelProps {
  view: PlayerView;
  speedScale: 1 | 2;
  onAction: (action: GameAction) => void;
}

export const MarketPanel: React.FC<MarketPanelProps> = ({ view, speedScale, onAction }) => {
  const db = loadGameDatabase();
  const isEn = getLocale() === 'en-US';
  const bundle = getBundle();
  const self = view.players.find((p) => p.id === view.viewerId);
  const inInner = self ? db.mapById[self.nodeId]?.ring === 'inner' : true;
  const [activeTab, setActiveTab] = useState<'current' | 'other' | 'auction'>('current');

  // 从引擎 legalActions 构建 O(1) 可购/可斩索引，避免前端重复算费
  const buyActionByInstance = new Map<string, GameAction>();
  const slayActionByInstance = new Map<string, GameAction>();
  for (const act of view.legalActions) {
    if (act.type === 'BUY_CARD') buyActionByInstance.set(act.instanceId, act);
    if (act.type === 'SLAY_MONSTER') slayActionByInstance.set(act.instanceId, act);
  }

  // 计算当前激活页签对应的展示目标：
  // 1. 'current' 页签智能绑定本人当前所在内外环（身处宗门看宗门 3 格，跨出山门自动切大荒 6 格）；
  // 2. 'other' 页签供跨环战略侦察（如身处宗门提前观察大荒刷出了哪些核心转职材料妖兽以决定往哪道山门出山）；
  // 3. 'auction' 页签常驻公示万宝楼船抵达 O-4/O-8/O-12 时可供起拍挑选的 3 张仙丹/上古秘术/高阶至宝。
  const showingInner =
    (activeTab === 'current' && inInner) || (activeTab === 'other' && !inInner);
  const showingOuter =
    (activeTab === 'current' && !inInner) || (activeTab === 'other' && inInner);

  return (
    <div className="xx-panel-card">
      <div className="xx-panel-header">
        <span>{bundle.ui.marketHeader}</span>
        <div style={{ display: 'flex', gap: 5 }}>
          <button
            className={`xx-btn ${activeTab === 'current' ? 'xx-btn-gold' : ''}`}
            style={{ padding: '3px 9px', fontSize: '0.88em' }}
            onClick={() => setActiveTab('current')}
          >
            {inInner ? bundle.ui.tabSect : bundle.ui.tabWild}
          </button>
          <button
            className={`xx-btn ${activeTab === 'other' ? 'xx-btn-gold' : ''}`}
            style={{ padding: '3px 9px', fontSize: '0.88em' }}
            onClick={() => setActiveTab('other')}
          >
            {inInner ? bundle.ui.tabPeekWild : bundle.ui.tabPeekSect}
          </button>
          <button
            className={`xx-btn ${activeTab === 'auction' ? 'xx-btn-gold' : ''}`}
            style={{ padding: '3px 9px', fontSize: '0.88em' }}
            onClick={() => setActiveTab('auction')}
          >
            {bundle.ui.tabAuction}
          </button>
        </div>
      </div>

      {/* 分支 1：内圈宗门 3 格过渡牌列（24 张买完不重洗，仅限身处 I-1..I-4 的修士使用灵力购入） */}
      {showingInner && (
        <div>
          <div style={{ fontSize: '0.9em', color: '#a8b5ca', marginBottom: 6 }}>
            {isEn
              ? `Inner Sect Deck (${view.innerDeckCount} left)${!inInner ? ' · Outer Ring cannot buy' : ''}`
              : `内圈宗门牌库（余 ${view.innerDeckCount} 张）${!inInner ? ' · 当前身处外圈不可购' : ''}`}
          </div>
          <div className="xx-market-grid">
            {view.innerRow.map((item) => {
              const buyAct = buyActionByInstance.get(item.instanceId);
              return (
                <CardView
                  key={item.instanceId}
                  cardId={item.cardId}
                  compact
                  zoneLabel={isEn ? 'Inner Sect' : '宗门牌列'}
                  actionMode={buyAct ? 'playable' : 'none'}
                  actionBadge={buyAct ? (isEn ? 'Buy' : '点击购入') : undefined}
                  flightKind={buyAct ? 'buy_card' : undefined}
                  speedScale={speedScale}
                  onClick={buyAct ? () => onAction(buyAct) : undefined}
                />
              );
            })}
          </div>
        </div>
      )}

      {/* 分支 2：外圈大荒 6 格混合牌列（法术/法宝响应灵力购买并留意邻格夺宝风险；妖兽卡响应法力斩杀直接落袋灵石与转职战利品） */}
      {showingOuter && (
        <div>
          <div style={{ fontSize: '0.9em', color: '#a8b5ca', marginBottom: 6 }}>
            {isEn
              ? `Outer Wilds (${view.outerDeckCount} left / ${view.outerDiscardCount} disc.)${inInner ? ' · Exit Sect first' : ''}`
              : `外圈大荒牌库（余 ${view.outerDeckCount} / 弃 ${view.outerDiscardCount}）${inInner ? ' · 须出山后方可交互' : ''}`}
          </div>
          <div className="xx-market-grid">
            {view.outerRow.map((item) => {
              const buyAct = buyActionByInstance.get(item.instanceId);
              const slayAct = slayActionByInstance.get(item.instanceId);
              return (
                <CardView
                  key={item.instanceId}
                  cardId={item.cardId}
                  compact
                  zoneLabel={isEn ? 'Outer Wilds' : '大荒牌列'}
                  actionMode={slayAct ? 'slayable' : buyAct ? 'playable' : 'none'}
                  actionBadge={
                    slayAct
                      ? isEn
                        ? '⚔️ Slay'
                        : '⚔️ 斩杀妖兽'
                      : buyAct
                        ? isEn
                          ? 'Buy'
                          : '点击购入'
                        : undefined
                  }
                  flightKind={slayAct ? 'slay_monster' : buyAct ? 'buy_card' : undefined}
                  speedScale={speedScale}
                  onClick={
                    slayAct
                      ? () => onAction(slayAct)
                      : buyAct
                        ? () => onAction(buyAct)
                        : undefined
                  }
                />
              );
            })}
          </div>
        </div>
      )}

      {/* 分支 3：万宝坊市稀有拍品 3 格预览区（平时只读悬停检视，每 4 回合末宝船进港触发 AUCTION_SELECT 竞拍卷轴时开放选牌竞价） */}
      {activeTab === 'auction' && (
        <div>
          <div style={{ fontSize: '0.9em', color: '#a8b5ca', marginBottom: 6 }}>
            {isEn
              ? `Auction Relics (${view.auctionDeckCount} left · Triggered at O-4/O-8/O-12, placed on Deck Top)`
              : `万宝坊市稀有库（余 ${view.auctionDeckCount} 张 · 宝船抵 O-4/O-8/O-12 时开拍置牌库顶）`}
          </div>
          <div className="xx-market-grid">
            {view.auctionRow.map((item) => (
              <CardView
                key={item.instanceId}
                cardId={item.cardId}
                compact
                zoneLabel={isEn ? 'Auction Preview' : '万宝坊市预览'}
              />
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
