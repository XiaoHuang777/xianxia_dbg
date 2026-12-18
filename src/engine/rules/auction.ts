// 拍卖令牌全局钟摆、坊市资源刷新、明拍加价与 2 人变体模块（src/engine/rules/auction.ts，对应产品规则 8）。
// 流程契约：每回合末（含被跳过回合）宝船沿外圈顺时针走 1 格；每踏入坊市格（O-4/O-8/O-12）：
// 1) 空灵草格补至 1 株；2) 外圈 6 格最旧 1 牌淘汰补新；3) 外圈存活玩家明拍稀有牌并置于个人牌库顶。
// 顺时针选拍与竞价规则：
// - 由当前回合刚结束的玩家（若其在外圈存活，否则顺时针顺延至首位外圈存活修士）从本轮翻开的 2 张坊市牌（2 人局为翻 2 弃 1 后的唯一牌）中任选 1 张起拍；
// - 起拍价最低为 1 灵石（按扣除本人东道主/器修折扣后的实付承受力校验），随后沿外圈存活名单顺时针轮询加价或放弃（PASS），直至仅剩最高出价者成交并直置其个人抽牌堆顶。
//
// v0.3.0 不规则 3-5-4 坊市节拍与原位汰旧契约：
// - 三座固定仙城坊市改设于 `O-3`（order=2 东海云市）、`O-8`（order=7 南疆鬼市）、`O-12`（order=11 北冥仙城）；
//   万宝楼船自 `O-12` 顺时针巡航，每回合末前移 1 格，依次间隔 **3 步 -> 5 步 -> 4 步** 触发万宝盛会，打破固定 4 回合机械蹲点算路，强化抢占东道主之争；
// - 外圈牌列原位汰旧：楼船进港时不再左移整个 `outerRow` 数组，而是检索 `outerRow` 中 `enteredSeq` 最小（驻场最久）的那 1 个槽位下标，
//   将该旧牌移入 `outerDiscard` 并调用 `replaceCentralRowSlot` 在同一槽位下标翻入新牌，其余 5 格卡牌位置保持绝对稳定；
// - 挑战词条叠加：若开启了九天劫数二阶以上词条（`challengeModifiers.auctionBasePriceBonus`），起拍底价与 2 人局修正叠加计算。

import { loadGameDatabase } from '../../data/loader';
import type { GameAction } from '../../shared/actions';
import type { GameEvent } from '../../shared/events';
import type { ChallengeModifiers, FullGameState, PlayerFullState } from '../../shared/types';
import { SeededRng } from '../core/rng';
import { refillCentralRow, replaceCentralRowSlot } from '../core/state-utils';

/**
 * 计算坊市拍品的最低起拍底价（基础配表价 + 2人局修正+1 + 九天劫数二阶以上词条修正）。
 * 导出供引擎与前端 AuctionModal 同源渲染，彻底杜绝劫数模式下 UI 显示底价与权威起拍价脱节。
 */
export function computeAuctionBasePrice(
  cardId: string,
  state?: { playerCount?: number; challengeModifiers?: ChallengeModifiers } | null,
): number {
  const db = loadGameDatabase();
  return (
    db.cardById[cardId].cost +
    (state?.playerCount === 2 ? 1 : 0) +
    (state?.challengeModifiers?.auctionBasePriceBonus ?? 0)
  );
}

/**
 * 计算指定玩家若以 bid 价格拍得当前拍品时，扣除坊市东道主与流派优惠后的实付灵石（最低 1）。
 * 数据样例：站在 O-3 坊市格的 Lv2 器修以 bid=4 拍下番天古印（法宝） -> 东道主-1 且器修法宝-1 -> 实付 max(1, 4-2) = 2 灵石。
 */
export function computeActualAuctionPayment(
  player: Pick<PlayerFullState, 'nodeId' | 'lineageId' | 'lineageLevel' | 'lineageBranch'>,
  cardId: string,
  bid: number,
): number {
  const db = loadGameDatabase();
  const node = db.mapById[player.nodeId];
  const cfg = db.cardById[cardId];
  let discount = 0;

  // 正站在任意坊市格，或身处外圈的周天阵皇（阵符修 Lv3-A），享受 -1 灵石东道主优惠
  const atMarket = node.type === 'market';
  const isZhoutian =
    node.ring === 'outer' &&
    player.lineageId === 'zhen' &&
    player.lineageLevel === 3 &&
    player.lineageBranch === 'A';
  if (atMarket || isZhoutian) {
    discount += 1;
  }

  // 器修 Lv2+ 拍得法宝类拍品额外 -1 灵石
  if (
    player.lineageId === 'qi' &&
    player.lineageLevel >= 2 &&
    cfg.category === 'treasure'
  ) {
    discount += 1;
  }

  return Math.max(1, bid - discount);
}

/**
 * 找出外圈存活玩家列表（按从 startSeatIndex 开始的顺时针席位顺序排列）。
 * 规则契约：身处内圈宗门（I-1..I-4）的玩家处于闭关庇护态，既不能充当坊市起拍人，也不进入 activeBidderIds 竞拍队列。
 * 数据样例：4 人局 activePlayerIndex=2，若 p2 在内圈、p3/p0 在外圈、p1 已出局 -> 返回 [p3, p0]，由 p3 担任本轮起拍选牌人。
 */
function getClockwiseOuterAlivePlayers(
  state: FullGameState,
  startSeatIndex: number,
): PlayerFullState[] {
  const db = loadGameDatabase();
  const result: PlayerFullState[] = [];
  const total = state.players.length;
  for (let offset = 0; offset < total; offset++) {
    const p = state.players[(startSeatIndex + offset) % total];
    if (p.alive && db.mapById[p.nodeId].ring === 'outer') {
      result.push(p);
    }
  }
  return result;
}

/**
 * 推进拍卖宝船顺时针走 1 格并检查是否触发坊市结算。
 * 返回 true 表示已进入 AUCTION_SELECT 挂起交互（暂缓切到下一玩家回合，待拍卖收尾后再切）。
 */
export function advanceAuctionClockAtTurnEnd(
  state: FullGameState,
  rng: SeededRng,
  events: GameEvent[],
): boolean {
  // 万宝楼船顺时针步进算式：外圈共 12 格（order 0..11），每次取 `(currentOrder + 1) % 12` 恒走 1 格；
  // 坊市均匀分布在 O-4(order 3)、O-8(order 7)、O-12(order 11)，故无论玩家是否跳过回合，严格每 4 个玩家回合触发一次坊市盛会！
  // 示例：开局宝船位于 O-12(11) -> 第1回末 O-1(0) -> 第2回末 O-2(1) -> 第3回末 O-3(2) -> 第4回末 O-4(3, 触发首轮坊市)。
  // 这种与玩家个人行动无关的全局恒速钟摆，为全桌提供了可精确预判的攒灵石与抢东道主格子节奏。
  const db = loadGameDatabase();
  const fromId = state.auctionTokenNodeId;
  const currentOrder = db.mapById[fromId].order ?? 0;
  const nextNode = db.outerNodesByOrder[(currentOrder + 1) % 12];
  state.auctionTokenNodeId = nextNode.id;

  const triggeredMarket = nextNode.type === 'market';
  events.push({
    type: 'AUCTION_CLOCK_MOVED',
    fromNodeId: fromId,
    toNodeId: nextNode.id,
    triggeredMarket,
  });

  if (!triggeredMarket) {
    return false;
  }

  // 坊市事件 ①：若外圈当前剩余野生灵草总数不足 3 株，在无草且无奇遇迷雾的动态历练格上随机补足至 3 株
  const currentHerbs = Object.values(state.nodeHerbs).reduce((sum, n) => sum + n, 0);
  if (currentHerbs < 3) {
    const emptyCandidates = rng.shuffle(
      db.outerNodesByOrder
        .filter(
          (n) =>
            n.type !== 'market' &&
            (state.nodeHerbs[n.id] ?? 0) === 0 &&
            !state.nodeEncounters?.[n.id],
        )
        .map((n) => n.id),
    );
    const need = Math.min(3 - currentHerbs, emptyCandidates.length);
    for (let i = 0; i < need; i++) {
      state.nodeHerbs[emptyCandidates[i]] = 1;
    }
  }

  // 坊市事件 ②：外圈 6 格中【入场时间最旧（enteredSeq 最小）】的 1 张牌在原槽位淘汰入外圈弃牌堆并原地补新，其余 5 张牌不发生移位
  if (state.outerRow.length > 0) {
    let oldestIdx = 0;
    let oldestSeq = state.outerRow[0].enteredSeq ?? 0;
    for (let i = 1; i < state.outerRow.length; i++) {
      const seq = state.outerRow[i].enteredSeq ?? 0;
      if (seq < oldestSeq) {
        oldestSeq = seq;
        oldestIdx = i;
      }
    }
    const oldest = state.outerRow[oldestIdx];
    state.outerDiscard.push(oldest);
    replaceCentralRowSlot(state, state.outerDeck, state.outerDiscard, state.outerRow, oldestIdx, rng);
  }

  // 坊市事件 ③：若外圈有存活玩家且拍卖行有牌，启动起拍选牌（补牌时同步写入单调递增 enteredSeq）
  refillCentralRow(state.auctionDeck, state.auctionDiscard, state.auctionRow, 3, rng, state);
  const outerBidders = getClockwiseOuterAlivePlayers(state, state.activePlayerIndex);
  if (outerBidders.length === 0 || state.auctionRow.length === 0) {
    return false;
  }

  const initiator = outerBidders[0];
  state.auction = {
    initiatorId: initiator.id,
    selectedCard: null,
    activeBidderIds: outerBidders.map((p) => p.id),
    currentTurnPlayerId: initiator.id,
    highestBidderId: null,
    highestBid: 0,
    minNextBid: 1,
  };
  state.phase = 'AUCTION_SELECT';
  return true;
}

/**
 * 起拍人选定 1 张坊市稀有牌后，计算起拍底价并进入顺时针明拍。
 * 2 人变体契约（规则 8 边界场景）：当 state.playerCount === 2 时，外圈竞争密度减半，
 * 为防止 2 人局底价白捡至宝破坏经济节奏，所有坊市拍品起拍底价统一 +1 灵石（例如 2 石筑基灵丹变为 3 石起拍）。
 */
export function selectAuctionCard(state: FullGameState, instanceId: string): void {
  const auction = state.auction!;
  const idx = state.auctionRow.findIndex((c) => c.instanceId === instanceId);
  if (idx < 0) throw new Error('所选拍卖牌不在展示槽中');

  const [picked] = state.auctionRow.splice(idx, 1);
  const baseCost = computeAuctionBasePrice(picked.cardId, state);

  auction.selectedCard = picked;
  auction.minNextBid = baseCost;
  auction.currentTurnPlayerId = auction.initiatorId;
  state.phase = 'AUCTION_BID';
}

/** 枚举当前轮到叫价的外圈玩家合法出价列表（始终可 pass；灵石够实付时可叫 minNextBid..maxAffordable） */
export function getLegalAuctionBidActions(
  state: FullGameState,
  player: PlayerFullState,
): GameAction[] {
  const auction = state.auction!;
  const cardId = auction.selectedCard!.cardId;
  const actions: GameAction[] = [{ type: 'AUCTION_PLACE_BID', playerId: player.id, bid: null }];

  // 起拍扫描上界为何设为 player.stones + 2：玩家最多可叠加“坊市东道主 -1”与“器修 Lv2 法宝 -1”共 2 点灵石减免，
  // 因此名义报价 bid 最高可能比其手头实有灵石多 2 点（例如手握 3 灵石最高可合法喊出 5 灵石报价并实付 3 灵石）。
  // 生成从最低合法叫价到上限（当前灵石+2 封顶）的整数报价
  for (let bid = auction.minNextBid; bid <= player.stones + 2; bid++) {
    if (computeActualAuctionPayment(player, cardId, bid) <= player.stones) {
      actions.push({ type: 'AUCTION_PLACE_BID', playerId: player.id, bid });
    }
  }
  return actions;
}

/**
 * 处理一次竞拍出价或放弃。
 * 返回 true 表示本场坊市拍卖已全部结束（成交或流拍），外层可推进至下一顺位玩家开始回合。
 */
export function applyAuctionBid(
  state: FullGameState,
  player: PlayerFullState,
  bid: number | null,
  rng: SeededRng,
  events: GameEvent[],
): boolean {
  const auction = state.auction!;
  const card = auction.selectedCard!;
  const currIdx = auction.activeBidderIds.indexOf(player.id);
  if (currIdx < 0) throw new Error('玩家不在当前竞拍队列中');

  // 玩家动作分支：bid === null 代表永久退出本轮当前拍品争夺（移出 activeBidderIds）；
  // bid 为正整数代表加价，刷新当前最高得主并将下一口最低叫价推高至 bid + 1（严格单调递增，天然不会死循环）。
  if (bid === null) {
    auction.activeBidderIds.splice(currIdx, 1);
  } else {
    const actualPay = computeActualAuctionPayment(player, card.cardId, bid);
    if (bid < auction.minNextBid || player.stones < actualPay) {
      throw new Error('非法拍卖报价');
    }
    auction.highestBidderId = player.id;
    auction.highestBid = bid;
    auction.minNextBid = bid + 1;
  }

  // 情形 A：所有人都放弃且无人出价 -> 流拍（原拍品放回展示槽后，按 enteredSeq 最小值精准淘汰驻场最旧 1 张拍品并原位补新）
  if (auction.activeBidderIds.length === 0 && auction.highestBidderId === null) {
    if (card.enteredSeq === undefined) {
      card.enteredSeq = state.nextRowSeq++;
    }
    state.auctionRow.push(card);
    if (state.auctionRow.length > 0) {
      let oldestIdx = 0;
      let oldestSeq = state.auctionRow[0].enteredSeq ?? 0;
      for (let i = 1; i < state.auctionRow.length; i++) {
        const seq = state.auctionRow[i].enteredSeq ?? 0;
        if (seq < oldestSeq) {
          oldestSeq = seq;
          oldestIdx = i;
        }
      }
      const oldest = state.auctionRow[oldestIdx];
      state.auctionDiscard.push(oldest);
      replaceCentralRowSlot(
        state,
        state.auctionDeck,
        state.auctionDiscard,
        state.auctionRow,
        oldestIdx,
        rng,
      );
    }
    refillCentralRow(state.auctionDeck, state.auctionDiscard, state.auctionRow, 3, rng, state);
    state.auction = null;
    events.push({
      type: 'AUCTION_CONCLUDED',
      cardId: card.cardId,
      winnerId: null,
      paidStones: 0,
    });
    return true;
  }

  // 情形 B：已有最高出价人，且活跃竞拍队列只剩最高出价人自己 -> 落槌成交！
  if (
    auction.highestBidderId !== null &&
    auction.activeBidderIds.length === 1 &&
    auction.activeBidderIds[0] === auction.highestBidderId
  ) {
    const winner = state.players.find((p) => p.id === auction.highestBidderId)!;
    const paid = computeActualAuctionPayment(winner, card.cardId, auction.highestBid);
    winner.stones -= paid;
    // 规则 8 核心奖励：拍得稀有牌直接置于个人抽牌堆顶，下回合必抽到手！
    winner.deck.unshift(card);
    refillCentralRow(state.auctionDeck, state.auctionDiscard, state.auctionRow, 3, rng, state);
    state.auction = null;
    events.push({
      type: 'AUCTION_CONCLUDED',
      cardId: card.cardId,
      winnerId: winner.id,
      paidStones: paid,
    });
    return true;
  }

  // 情形 C：竞拍继续，顺时针切给下一位仍在 activeBidderIds 中的玩家
  // 索引细节：若当前玩家刚 pass 被 splice 移除，原 currIdx 位置恰好就是下一顺位玩家；若出价保留则 currIdx + 1
  const nextIdx =
    bid === null
      ? currIdx % auction.activeBidderIds.length
      : (currIdx + 1) % auction.activeBidderIds.length;
  auction.currentTurnPlayerId = auction.activeBidderIds[nextIdx];
  return false;
}
