// 个人牌库（防剧透无序统计）/ 弃牌堆 / 全局放逐堆检视模态框（src/ui/modals/DeckPileModal.tsx，L6 界面层）。
// 安全与体验契约：
// 1. 抽牌堆防剧透原则：仅消费权威端聚合下发的 deckCardCounts 无序频次字典，让玩家心算抽牌率而不泄露顶底牌序；
// 2. 弹窗内的任意卡牌同样支持鼠标悬停唤醒左下 2.2× 高清完整大卡检视浮层。

// 三类牌堆信息透明度对照（严格对齐后端 src/engine/core/view-projection.ts 防作弊裁剪契约）：
// - 抽牌堆（deck）：后端绝不下发真实有序数组，仅下发按 cardId 聚合的无序频次表 `deckCardCounts`，前端据此渲染 `剩余 ×N` 角标；
// - 弃牌堆（discard）与全局放逐堆（banished）：均属桌游公开历史区，按卡牌进入先后顺序完整陈列，供全桌精准记牌算概率；
// - 弹窗层级（z-index）：高于牌桌 HUD 而低于左下 2.2× 高清大卡浮层（`.xx-inspect-overlay`），保证在弹窗内滑过任意小卡时高清放大镜依然清晰浮于最顶层。
// 记牌辅助价值：DBG 高手在冲刺结丹或准备外圈买重宝前点开个人抽牌堆，可一眼确认剩余牌库中还有几张高法力牌或《护身玉牌》，将随机抽牌转化为可控概率决策。
// v0.3.8 零卡牌桌游基础「循环摸牌袋」三页签一体化图解契约：
// 1. 痛点根因（Why）：从未玩过《杀戮尖塔》等牌组构筑桌游的新玩家，往往误以为“弃牌堆 = 扔掉作废的垃圾桶”，且在仙市买完新卡后疑惑“为什么新买的牌没进我的手牌”；
// 2. 弹窗内三页签无感切换（`activeTab: 'deck' | 'discard' | 'banished'`）：
//    - 外部通过 `pileType` 传入初始打开的牌堆，弹窗内部用 `useState + useEffect([pileType])` 托管激活页签，使玩家无需先关窗再点左下另两个按钮，即可在弹窗内对比三个区域；
//    - 顶部常驻水平流向公式条：`📥 抽牌堆(待摸) ➔ 🤚 手牌(免费打) ➔ ♻️ 弃牌堆(打完/新买) ↺ 抽完自动洗回抽牌堆！`，将抽象术语转化为一眼看懂的循环传送带；
// 3. 个人循环总牌数统计公式（数据样例）：
//    - `cycleCardTotal = self.deckCount + handLen + self.discard.length`（例如：待摸 3 张 + 手牌 5 张 + 弃牌 2 张 -> `共 10 张牌循环使用`）；
//    - 注意已穿戴在法宝栏的常驻法宝（`self.treasures`）与永久移除的已删牌（`view.banishedCards`）不参与每轮洗牌抽牌分母，故单独作为补充括号标注，帮助玩家直觉理解“删掉 1 点小牌为什么能让分母变小、更容易抽到大牌”！
// 4. 空状态正向引导：当 `activeTab === 'deck'` 且 `deckCount === 0` 时，空状态不再写冷冰冰的“空无一物”，而是明确预告“下次摸牌时会自动把弃牌堆洗匀变回新的抽牌堆”。

import React, { useEffect, useState } from 'react';
import { getLocale } from '../../data/i18n';
import type { PlayerView } from '../../shared/types';
import { CardView } from '../cards/CardView';

/**
 * 三合一牌堆检视与零桌游基础「牌袋循环」图解模态框入参：
 * - 'deck'    : 个人剩余待摸牌堆（按 cardId 聚合剩余张数，不泄露真实顶底顺序，对标《杀戮尖塔》防剧透标准）；
 * - 'discard' : 个人暂存弃牌堆（打出去的牌与刚从商店买来的新牌都暂存在这里，待抽牌堆摸空时自动洗混重抽）；
 * - 'banished': 全场公开永久已删牌区（洗髓删掉的弱牌与已用掉的一次性仙丹/秘术，本局不再洗回）。
 */
export interface DeckPileModalProps {
  view: PlayerView;
  pileType: 'deck' | 'discard' | 'banished' | null;
  onClose: () => void;
}

export const DeckPileModal: React.FC<DeckPileModalProps> = ({ view, pileType, onClose }) => {
  // 内部激活页签：每次外部点击左下不同牌堆按钮（pileType 变化）时同步对齐，同时允许玩家在打开弹窗后自由横向切页对比
  const [activeTab, setActiveTab] = useState<'deck' | 'discard' | 'banished'>(pileType ?? 'deck');
  useEffect(() => {
    if (pileType) setActiveTab(pileType);
  }, [pileType]);

  if (!pileType) return null;
  const isEn = getLocale() === 'en-US';
  const self = view.players.find((p) => p.id === view.viewerId);
  if (!self) return null;

  // 当前在玩家个人摸牌袋中循环流转的卡牌总数（待摸 + 当前手牌 + 弃牌暂存；已穿身上的常驻法宝与永久已删牌不计入洗牌分母）
  const handLen = self.hand?.length ?? self.handCount;
  const cycleCardTotal = self.deckCount + handLen + self.discard.length;

  let subtitleExplain = '';
  let cardsToRender: Array<{ key: string; cardId: string; countBadge?: string }> = [];

  // 按当前激活页签转换展示数组：抽牌堆按 cardId 聚合张数，弃牌堆与永久已删区按实例平铺
  if (activeTab === 'deck') {
    subtitleExplain = isEn
      ? 'Cards waiting to be drawn (5 per turn; grouped by card type so draw order stays a surprise). Once this hits 0, your Discard Pile automatically reshuffles back here!'
      : '每回合开始自动从这里摸 5 张牌到手牌（按种类合并显示，不剧透下一张摸谁）。等这里摸到 0 张时，右边【弃牌堆】里打过和新买的牌会自动洗匀放回来！';
    const counts = self.deckCardCounts ?? {};
    cardsToRender = Object.entries(counts).map(([cardId, cnt]) => ({
      key: cardId,
      cardId,
      countBadge: isEn ? `Left ×${cnt}` : `待摸 ×${cnt}`,
    }));
  } else if (activeTab === 'discard') {
    subtitleExplain = isEn
      ? 'Cards you played, unplayed cards at turn end, and NEW cards bought from the Shop rest here temporarily — they are NOT lost! They shuffle back into your hand once Draw Pile empties.'
      : '你打出去的牌、回合结束没打的牌，以及刚从仙市商店买来的新牌都暂存在这里——它们没有消失！等【抽牌堆】摸完就会全部洗回你手里反复免费用！';
    cardsToRender = self.discard.map((c) => ({ key: c.instanceId, cardId: c.cardId }));
  } else {
    subtitleExplain = isEn
      ? 'Cards permanently removed from this match (deleted weak +1 starter cards or one-use pills). Removing weak +1 cards makes your cycling bag smaller so you draw strong cards every turn!'
      : '本局被洗髓删掉的弱牌与已销毁的一次性仙丹（不再洗回）。把开局只加 1 点的小弱牌删进这里，你的循环总牌数变精简，每回合摸到强力大牌的概率就会翻倍！';
    cardsToRender = view.banishedCards.map((c) => ({ key: c.instanceId, cardId: c.cardId }));
  }

  // 外围深空遮罩点击即关，内部卷轴主体通过 stopPropagation 阻断冒泡，支持在弹窗内直接一键切换三类牌堆并悬停检视大卡
  return (
    <div className="xx-modal-backdrop" onClick={onClose}>
      <div
        className="xx-modal-scroll"
        style={{ width: 'min(calc(880 * var(--u)), 95vw)' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="xx-panel-header">
          <span>
            🔄{' '}
            {isEn
              ? `Your Cycling Card Bag (${cycleCardTotal} cards in loop${
                  self.treasures.length > 0 ? ` + ${self.treasures.length} equipped Relics` : ''
                })`
              : `个人循环牌袋总览（当前共 ${cycleCardTotal} 张牌循环使用${
                  self.treasures.length > 0 ? ` · 另有 ${self.treasures.length} 件法宝穿在身上` : ''
                }）`}
          </span>
          <button className="xx-btn" onClick={onClose}>
            {isEn ? 'Close' : '关闭'}
          </button>
        </div>

        {/* 零桌游基础可视化循环流程图解条 + 三牌堆页签一键切换 */}
        <div
          style={{
            background: 'rgba(10, 28, 38, 0.82)',
            border: '1px solid rgba(250, 204, 21, 0.38)',
            borderRadius: 9,
            padding: '9px 12px',
            display: 'flex',
            flexDirection: 'column',
            gap: 7,
          }}
        >
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 6 }}>
            <button
              type="button"
              className={`xx-btn ${activeTab === 'deck' ? 'xx-btn-gold' : ''}`}
              style={{ padding: '5px 11px', fontSize: '0.88em' }}
              onClick={() => setActiveTab('deck')}
            >
              📥 {isEn ? `Draw Pile (${self.deckCount} waiting)` : `抽牌堆 · 待摸 (${self.deckCount})`}
            </button>
            <span style={{ color: '#fde047', fontWeight: 800 }}>➔ 🤚 {isEn ? `Hand (${handLen})` : `手牌(${handLen})`} ➔</span>
            <button
              type="button"
              className={`xx-btn ${activeTab === 'discard' ? 'xx-btn-gold' : ''}`}
              style={{ padding: '5px 11px', fontSize: '0.88em' }}
              onClick={() => setActiveTab('discard')}
            >
              ♻️ {isEn ? `Discard (${self.discard.length} played/new)` : `弃牌堆 · 打完/新买 (${self.discard.length})`}
            </button>
            <span style={{ color: '#34d399', fontSize: '0.86em', fontWeight: 700 }}>
              {isEn ? '↺ (Auto-reshuffles at 0!)' : '↺ 抽完自动洗回抽牌堆！'}
            </span>
            <button
              type="button"
              className={`xx-btn ${activeTab === 'banished' ? 'xx-btn-gold' : ''}`}
              style={{ padding: '5px 11px', fontSize: '0.88em', marginLeft: 'auto' }}
              onClick={() => setActiveTab('banished')}
            >
              🔥 {isEn ? `Removed (${view.banishedCards.length})` : `已删牌 · 永久移除 (${view.banishedCards.length})`}
            </button>
          </div>
          <div style={{ fontSize: '0.9em', color: '#e2e8f0', lineHeight: 1.46 }}>
            💡 {subtitleExplain}
          </div>
        </div>

        {cardsToRender.length === 0 ? (
          <div style={{ color: '#94a3b8', padding: '22px 0', textAlign: 'center' }}>
            {activeTab === 'deck'
              ? isEn
                ? 'Draw Pile is at 0 — your Discard Pile will reshuffle automatically on your next draw!'
                : '当前待摸牌为 0 张 —— 下次摸牌时会自动把【弃牌堆】洗匀变回新的抽牌堆！'
              : activeTab === 'discard'
                ? isEn
                  ? 'No played or newly bought cards waiting in Discard yet'
                  : '当前还没有打过或新买暂存的牌'
                : isEn
                  ? 'No cards permanently removed in this match yet'
                  : '本局还没有永久删掉任何牌'}
          </div>
        ) : (
          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              gap: 12,
              maxHeight: '58vh',
              overflowY: 'auto',
              padding: 6,
            }}
          >
            {cardsToRender.map((item) => (
              <CardView key={item.key} cardId={item.cardId} actionBadge={item.countBadge} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
