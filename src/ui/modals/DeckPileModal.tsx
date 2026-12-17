// 个人牌库（防剧透无序统计）/ 弃牌堆 / 全局放逐堆检视模态框（src/ui/modals/DeckPileModal.tsx，L6 界面层）。
// 安全与体验契约：
// 1. 抽牌堆防剧透原则：仅消费权威端聚合下发的 deckCardCounts 无序频次字典，让玩家心算抽牌率而不泄露顶底牌序；
// 2. 弹窗内的任意卡牌同样支持鼠标悬停唤醒左下 2.2× 高清完整大卡检视浮层。

// 三类牌堆信息透明度对照（严格对齐后端 src/engine/core/view-projection.ts 防作弊裁剪契约）：
// - 抽牌堆（deck）：后端绝不下发真实有序数组，仅下发按 cardId 聚合的无序频次表 `deckCardCounts`，前端据此渲染 `剩余 ×N` 角标；
// - 弃牌堆（discard）与全局放逐堆（banished）：均属桌游公开历史区，按卡牌进入先后顺序完整陈列，供全桌精准记牌算概率；
// - 弹窗层级（z-index）：高于牌桌 HUD 而低于左下 2.2× 高清大卡浮层（`.xx-inspect-overlay`），保证在弹窗内滑过任意小卡时高清放大镜依然清晰浮于最顶层。
// 记牌辅助价值：DBG 高手在冲刺结丹或准备外圈买重宝前点开个人抽牌堆，可一眼确认剩余牌库中还有几张高法力牌或《护身玉牌》，将随机抽牌转化为可控概率决策。

import React from 'react';
import { getLocale } from '../../data/i18n';
import type { PlayerView } from '../../shared/types';
import { CardView } from '../cards/CardView';

/**
 * 三合一牌堆检视模态框入参：
 * - 'deck'    : 个人剩余未抽暗牌堆（严格按 cardId 聚合剩余张数，不泄露顶底真实顺序，对标《杀戮尖塔》防剧透标准）；
 * - 'discard' : 个人公开弃牌堆（抽牌堆抽空且仍需抽牌时洗混重抽）；
 * - 'banished': 全场公开永久放逐区（洗髓删掉的废牌与已服用的一次性仙丹/秘术，本局不再洗回）。
 */
export interface DeckPileModalProps {
  view: PlayerView;
  pileType: 'deck' | 'discard' | 'banished' | null;
  onClose: () => void;
}

export const DeckPileModal: React.FC<DeckPileModalProps> = ({ view, pileType, onClose }) => {
  if (!pileType) return null;
  const isEn = getLocale() === 'en-US';
  const self = view.players.find((p) => p.id === view.viewerId);
  if (!self) return null;

  let title = '';
  let cardsToRender: Array<{ key: string; cardId: string; countBadge?: string }> = [];

  // 按所选牌堆类型转换展示数组：抽牌堆按 cardId 聚合张数，弃牌堆与全局放逐堆按实例平铺
  if (pileType === 'deck') {
    title = isEn
      ? `Remaining Draw Pile (${self.deckCount} cards · grouped by type, order hidden)`
      : `个人剩余抽牌堆（共 ${self.deckCount} 张 · 按种类合并显示，不剧透真实顶底顺序）`;
    const counts = self.deckCardCounts ?? {};
    cardsToRender = Object.entries(counts).map(([cardId, cnt]) => ({
      key: cardId,
      cardId,
      countBadge: isEn ? `Left ×${cnt}` : `剩余 ×${cnt}`,
    }));
  } else if (pileType === 'discard') {
    title = isEn
      ? `Your Discard Pile (${self.discard.length} cards · reshuffled when Draw Pile empties)`
      : `个人弃牌堆（共 ${self.discard.length} 张 · 抽牌堆耗尽时洗混重抽）`;
    cardsToRender = self.discard.map((c) => ({ key: c.instanceId, cardId: c.cardId }));
  } else {
    title = isEn
      ? `Global Banished Zone (${view.banishedCards.length} cards · permanently removed)`
      : `全局永久放逐区（共 ${view.banishedCards.length} 张 · 本局不再洗回）`;
    cardsToRender = view.banishedCards.map((c) => ({ key: c.instanceId, cardId: c.cardId }));
  }

  // 外围深空遮罩点击即关，内部卷轴主体通过 stopPropagation 阻断冒泡，方便玩家在弹窗内悬停检视每张卡牌详情而不误关弹窗
  return (
    <div className="xx-modal-backdrop" onClick={onClose}>
      <div className="xx-modal-scroll" onClick={(e) => e.stopPropagation()}>
        <div className="xx-panel-header">
          <span>{title}</span>
          <button className="xx-btn" onClick={onClose}>
            {isEn ? 'Close' : '关闭'}
          </button>
        </div>

        {cardsToRender.length === 0 ? (
          <div style={{ color: '#94a3b8', padding: '22px 0', textAlign: 'center' }}>
            {isEn ? 'This pile is currently empty' : '当前区域空无一物'}
          </div>
        ) : (
          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              gap: 12,
              maxHeight: '64vh',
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
