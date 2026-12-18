// 万宝坊市稀有至宝起拍选牌与顺时针明拍竞价弹窗（src/ui/modals/AuctionModal.tsx，L6 界面层）。
// 规则衔接：
// 1. AUCTION_SELECT：由顺时针首位身处外圈的修士从 3 张坊市稀有牌中挑 1 张开拍（2 人局自动显示 +1 石修正底价）；
// 2. AUCTION_BID：实时提示玩家是否享受东道主（站在坊市格或周天阵皇）实付 -1 灵石优惠，成交直置个人抽牌堆顶。

// 坊市明拍数值与边界契约备忘（供后续 UI 展示优化与扩展拍品参考）：
// - 触发节拍：万宝楼船开局泊于 O-12，每回合末（含被夺宝跳过的回合）顺时针走 1 格，严格每 4 个玩家回合踏入一次坊市（O-4 / O-8 / O-12）；
// - 参拍资格：仅当前身处外圈（O-1..O-12）的在世修士进入竞拍环，躲在内圈宗门闭关者无权选牌与出价；
// - 2 人局平衡补丁：当 `view.playerCount === 2` 时外圈竞争减半，起拍底价统一在配表原价基础上 +1 灵石，防止低价白捡仙丹；
// - 牌库顶即时回报：成交拍品不进弃牌堆，而是直接置于得主个人抽牌堆最顶部，保证下回合抽牌 100% 第一时间上手兑现战力！
//
// 竞价实付折扣与叫价合法性契约（AUCTION_BID 阶段）：
// - 界面并列展示当前最高叫价（`highBid`）与领跑得主道号，并仅渲染引擎 `view.legalActions` 枚举出的合法加价档位与【放弃竞拍】按钮；
// - 若当前玩家站在 O-4/O-8/O-12 坊市格（东道主 -1 石）、身为外圈周天阵皇（-1 石）或 Lv2+ 器修竞拍法宝（-1 石），引擎已按折后实付灵石放宽其最高可叫上限，最低实付保底 1 灵石。
// 拍品成交去向与无人问津退场规则：
// - 有人出价成交：扣除赢家折后实付灵石，将该卡直接压入赢家个人 `deck` 顶部，未选中的其余坊市牌留场供下次楼船抵埠继续参选；
// - 全员放弃流拍：若起拍或竞价阶段外圈无人拥有 >=1 灵石，本轮坊市盛会直接流拍收场并平滑移交下一顺位玩家回合。
// v0.3.7 引擎同源算价与全双语透明化契约：
// - 起拍选牌阶段（`AUCTION_SELECT`）直接调用引擎导出的 `computeAuctionBasePrice(cardId, view)`，自动叠加 2 人局 `+1 灵石` 与九天劫数二阶以上 `auctionBasePriceBonus` 挑战词条，彻底根治 UI 显示底价与权威起拍价不一致；
// - 轮流叫价阶段（`AUCTION_BID`）不再截断前 6 个出价按钮，而是平铺全部合法报价档位供富裕修士一步跳叫震慑全场；
// - 每颗报价按钮直接调用引擎同源 `computeActualAuctionPayment(self, cardId, bid)` 实时对比叫价与折后实付：
//   数据样例：驻留坊市格的 Lv2 器修竞拍法宝《番天古印》叫价 `4` -> 按钮透明印出 `出价 4（实付 2 灵石）`，完整支持 `zh-CN / en-US` 双语切换且零单字“石”缩略；
// - 最低实付保底规则回显：无论叠加几重折扣（如坊市东道主 -1 + 器修法宝 -1），`computeActualAuctionPayment` 均严格保底最低实付 `1 灵石`，杜绝 0 灵石空手套白狼；
// - 暂收看桌面联动：在选拍品或轮到本人叫价时，玩家均可点击顶部【暂收卷轴】先点开两侧对手名牌核查其灵石储量与法宝缺口，再展开卷轴精准卡位出价。
// - 空保护退出：若当前阶段既非 `AUCTION_SELECT` 亦非 `AUCTION_BID`（或拍品尚未初始化），组件立即安全返回 `null` 释放模态层。

import React from 'react';
import { getLocale } from '../../data/i18n';
import { computeActualAuctionPayment, computeAuctionBasePrice } from '../../engine';
import type { GameAction } from '../../shared/actions';
import type { PlayerView } from '../../shared/types';
import { CardView } from '../cards/CardView';

/**
 * 万宝坊市竞拍弹窗入参：
 * 承载每 4 个玩家回合末万宝楼船踏入坊市格（O-4 / O-8 / O-12）触发的两阶段稀有至宝公开明拍交互。
 */
export interface AuctionModalProps {
  view: PlayerView;
  onAction: (action: GameAction) => void;
}

export const AuctionModal: React.FC<AuctionModalProps> = ({ view, onAction }) => {
  const isEn = getLocale() === 'en-US';
  const self = view.players.find((p) => p.id === view.viewerId);
  if (!self) return null;
  const nameOf = (pid: string | null | undefined) =>
    view.players.find((p) => p.id === pid)?.name ?? '';

  // 阶段 1：起拍人从 3 张常驻翻开的坊市稀有至宝/仙丹中挑选本轮拍品
  if (view.phase === 'AUCTION_SELECT') {
    return (
      <div className="xx-modal-backdrop">
        <div className="xx-modal-scroll">
          <div className="xx-panel-header">
            <span>
              🏮{' '}
              {isEn
                ? 'Market Auction Opened · Pick 1 of the 3 Rare Relics to Start Bidding!'
                : '万宝盛会开启 · 请从 3 件稀有神装中挑 1 件出来拍卖！'}
            </span>
            <span style={{ color: '#fbbf24' }}>
              {isEn ? `Your Stones: ${self.stones}` : `你的灵石: ${self.stones}`}
            </span>
          </div>
          <div
            style={{
              fontSize: '0.9em',
              color: '#fde68a',
              background: 'rgba(120, 83, 20, 0.32)',
              border: '1px solid rgba(250, 204, 21, 0.36)',
              borderRadius: 8,
              padding: '7px 11px',
            }}
          >
            💡{' '}
            {isEn
              ? 'Auction Perk: Won relics go straight on TOP of your Draw Deck — guaranteed in your hand next turn!'
              : '拍卖福利：拍下来的神装不用等洗牌，会直接放到得主【抽牌堆最上面】，下一回合 100% 抽到手！'}
          </div>
          <div style={{ display: 'flex', justifyContent: 'center', gap: 16, flexWrap: 'wrap' }}>
            {view.legalActions.map((act) => {
              if (act.type !== 'AUCTION_SELECT_CARD') return null;
              const c = view.auctionRow.find((x) => x.instanceId === act.instanceId);
              if (!c) return null;
              const basePrice = computeAuctionBasePrice(c.cardId, view);
              return (
                <CardView
                  key={c.instanceId}
                  cardId={c.cardId}
                  overrideCost={basePrice}
                  actionMode="playable"
                  actionBadge={
                    isEn
                      ? `Start Auction (Base ${basePrice} Stones)`
                      : `选定起拍 (底价 ${basePrice} 灵石)`
                  }
                  onClick={() => onAction(act)}
                />
              );
            })}
          </div>
        </div>
      </div>
    );
  }

  // 阶段 2：外圈存活修士顺时针阶梯明拍竞价（调用同源 computeActualAuctionPayment 透明回显东道主/阵皇/器修折后实付灵石）
  if (view.phase === 'AUCTION_BID' && view.auction?.selectedCard) {
    const auc = view.auction;
    const selectedCard = auc.selectedCard!;
    const bidActs = view.legalActions.filter(
      (a): a is Extract<GameAction, { type: 'AUCTION_PLACE_BID' }> =>
        a.type === 'AUCTION_PLACE_BID',
    );
    const probeDiscount = 5 - computeActualAuctionPayment(self, selectedCard.cardId, 5);

    return (
      <div className="xx-modal-backdrop">
        <div className="xx-modal-scroll">
          <div className="xx-panel-header">
            <span>
              🏮{' '}
              {isEn
                ? 'Market Auction Bidding (Winner gets card on TOP of Draw Deck next turn!)'
                : '万宝坊市轮流出价竞拍（成交直接放到抽牌堆最上面，下回合必抽到！）'}
            </span>
            <span style={{ color: '#fbbf24' }}>
              {isEn ? `Your Stones: ${self.stones}` : `你的灵石: ${self.stones}`}{' '}
              {probeDiscount > 0
                ? isEn
                  ? `(-${probeDiscount} Stone discount active, min 1!)`
                  : `(享成交少付 ${probeDiscount} 灵石特权，最少付 1 灵石！)`
                : ''}
            </span>
          </div>

          {/* 竞价图文对照台：左侧放大展示本轮竞拍标的实体卡面，右侧实时刷新最高出价人与全部合法递增报价（直接印出折后实付灵石） */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 18, flexWrap: 'wrap' }}>
            <CardView cardId={selectedCard.cardId} />
            <div style={{ flex: 1, minWidth: 260, display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div style={{ fontSize: '1.08em' }}>
                {auc.highestBidderId
                  ? isEn
                    ? `Current Highest Bid: [${nameOf(auc.highestBidderId)}] bid ${auc.highestBid} Stones`
                    : `当前最高报价：【${nameOf(auc.highestBidderId)}】出价 ${auc.highestBid} 灵石`
                  : isEn
                    ? `No bids yet (Opening bid: ${auc.minNextBid} Stones)`
                    : `尚未有人出价（最低起拍价 ${auc.minNextBid} 灵石）`}
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 9 }}>
                {bidActs.map((act, i) => {
                  const actualPay =
                    act.bid !== null
                      ? computeActualAuctionPayment(self, selectedCard.cardId, act.bid)
                      : 0;
                  return (
                    <button
                      key={i}
                      className={`xx-btn ${act.bid !== null ? 'xx-btn-gold' : ''}`}
                      onClick={() => onAction(act)}
                    >
                      {act.bid === null
                        ? isEn
                          ? 'Pass Auction'
                          : '放弃竞拍'
                        : actualPay < act.bid
                          ? isEn
                            ? `Bid ${act.bid} (Pay ${actualPay} Stones)`
                            : `出价 ${act.bid}（实付 ${actualPay} 灵石）`
                          : isEn
                            ? `Bid ${act.bid} Stones`
                            : `出价 ${act.bid} 灵石`}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return null;
};
