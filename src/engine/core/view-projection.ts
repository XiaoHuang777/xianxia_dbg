// 客机防透视视野裁剪（projectPlayerView）与中途存档快照序列化（Save/Load）模块（规则 9–10）。
// 安全红线：任何发往非权威客户端的 PlayerView 与 GameEvent[] 中，
// 绝对禁止出现其他玩家的手牌具体 cardId/instanceId，以及任何未翻开牌库（含本人抽牌堆）的真实排序。
// 联机防作弊闭环：客机即便通过调试工具篡改本地内存中的 PlayerView，因其仅向房主发送纯意图 GameAction，
// 房主权威引擎仍会基于未裁剪的 FullGameState 重新调用 getLegalActions 校验合法性，从架构根源杜绝透视牌序与伪造出牌。
//
// v0.3.0 暗藏纳戒（Concealed Combat Treasures）双重反作弊掩码契约：
// - 为什么必须同时掩码 `cardId` 与 `instanceId`：本工程运行时卡牌实例 ID 采用 `<cardId>#<copyIndex>` 命名（如 `out_zhuihunlei#1`）；
//   若仅将 `cardId` 替换为 `'hidden_treasure'` 而保留原始 `instanceId`，抓包外挂仍可从 `instanceId` 前缀直接读出是子母追魂雷！
// - 因此对于观察他人（`!isSelf`）且尚未公开亮剑（`t.revealed === false`）的常驻战斗法宝，投影层同时将 `cardId` 置为 `'hidden_treasure'`、
//   `instanceId` 置为 `'concealed_<playerId>_<slotIdx>'`，并通过 `projectEventsForViewer` 同步脱敏装备事件流，实现零字节侧信道泄漏。

import type { GameAction } from '../../shared/actions';
import type { GameEvent } from '../../shared/events';
import type {
  FullGameState,
  PendingChoice,
  PlayerProjectedState,
  PlayerView,
} from '../../shared/types';
import { isTreasureConcealedOnEquip } from './state-utils';

/**
 * 将权威完整状态裁剪为特定观察者（viewerId）的专属安全视图。
 * 示例：viewerId="p1" 时，p2.hand 恒为 null（仅保留 handCount=5），p1.deckCardCounts 仅统计剩余张数不暴露顺序。
 */
export function buildProjectedPlayerView(
  state: FullGameState,
  viewerId: string,
  priorityPlayerId: string | null,
  legalActions: GameAction[],
  stateVersion = 0,
): PlayerView {
  const projectedPlayers: PlayerProjectedState[] = state.players.map((p) => {
    const isSelf = p.id === viewerId;
    let deckCardCounts: Record<string, number> | null = null;

    // 即使对观察者本人（isSelf=true），也只统计剩余抽牌堆中每种 cardId 的数量字典（如 { starter_tuna: 3 }），
    // 绝不下发有序数组 p.deck，从而杜绝本机玩家通过内存检视器或控制台预知“下一抽具体是什么牌”。
    if (isSelf) {
      deckCardCounts = {};
      for (const card of p.deck) {
        deckCardCounts[card.cardId] = (deckCardCounts[card.cardId] ?? 0) + 1;
      }
    }

    // 解构剔除权威对象上的原始 hand 与 deck 数组，仅向本人开放 hand 副本，向所有其他观察者严格输出 hand: null；
    // 暗藏纳戒防透视保护：对手尚未亮剑翻开（revealed === false）的战斗法宝在投影层彻底脱敏为 cardId='hidden_treasure' 且掩码 instanceId，
    // 既让其他玩家看到“他纳戒里藏了 1 件护身法宝”，又杜绝网络抓包偷看具体是追魂雷还是护身玉牌！
    const { hand, deck, ...publicFields } = p;
    return {
      ...publicFields,
      playedCards: p.playedCards.slice(),
      treasures: p.treasures.map((t, idx) =>
        !isSelf && t.revealed === false
          ? {
              instanceId: `concealed_${p.id}_${idx}`,
              cardId: 'hidden_treasure',
              usedThisTurn: false,
              revealed: false,
            }
          : { ...t },
      ),
      trophies: p.trophies.map((tr) => ({ ...tr, materials: [...tr.materials] })),
      discard: p.discard.slice(),
      turnFlags: { ...p.turnFlags },
      handCount: hand.length,
      hand: isSelf ? hand.map((c) => ({ ...c })) : null,
      deckCount: deck.length,
      deckCardCounts,
    };
  });

  // 提取挂起选择栈顶项（若存在）供前端弹出对应二次确认模态框：
  // 隐私边界：阵符修踏入奇遇格触发的 ENCOUNTER_PICK_CARD 包含暗翻的 2 张奇遇 ID（其中未选中的 1 张将置入奇遇牌库底属于非公开暗信息），
  // 因此当 viewerId 不是该阵符修本人时，必须将 encounterIds 替换为 'hidden_encounter_*' 掩码占位符，严防对手记牌推算牌库底！
  const topPending =
    state.pendingChoices.length > 0
      ? { ...state.pendingChoices[state.pendingChoices.length - 1] }
      : null;

  // 若阵符修正在暗选 2 张奇遇，对其他玩家掩码具体奇遇 ID
  let safePending: PendingChoice | null = topPending;
  if (
    safePending &&
    safePending.kind === 'ENCOUNTER_PICK_CARD' &&
    safePending.playerId !== viewerId
  ) {
    safePending = {
      ...safePending,
      encounterIds: ['hidden_encounter_1', 'hidden_encounter_2'],
    };
  }

  // 组装最终下发给客机或前端 Store 的只读安全视图：
  // - innerDeck / outerDeck / auctionDeck / encounterDeck 全部压缩为纯整数剩余张数（*Count），零卡牌序列泄露；
  // - rngState 随机数种子绝不包含在 PlayerView 中，彻底斩断客户端通过种子离线推演未来骰子点数的作弊路径。
  return {
    viewerId,
    matchId: state.matchId,
    stateVersion,
    playerCount: state.playerCount,
    round: state.round,
    activePlayerIndex: state.activePlayerIndex,
    priorityPlayerId,
    phase: state.phase,
    players: projectedPlayers,
    nodeHerbs: { ...state.nodeHerbs },
    nodeEncounters: { ...(state.nodeEncounters ?? {}) },
    groundDrops: { ...state.groundDrops },
    auctionTokenNodeId: state.auctionTokenNodeId,
    innerDeckCount: state.innerDeck.length,
    innerRow: state.innerRow.slice(),
    outerDeckCount: state.outerDeck.length,
    outerRow: state.outerRow.slice(),
    outerDiscardCount: state.outerDiscard.length,
    auctionDeckCount: state.auctionDeck.length,
    auctionRow: state.auctionRow.slice(),
    auctionDiscardCount: state.auctionDiscard.length,
    encounterDeckCount: state.encounterDeck.length,
    banishedCount: state.banishedCards.length,
    banishedCards: state.banishedCards.slice(),
    pendingChoice: safePending,
    snatchWindow: state.snatchWindow
      ? { ...state.snatchWindow, candidatePlayerIds: state.snatchWindow.candidatePlayerIds.slice() }
      : null,
    tokenEscapeWindow: state.tokenEscapeWindow
      ? {
          ...state.tokenEscapeWindow,
          snatchCard: state.tokenEscapeWindow.snatchCard
            ? { ...state.tokenEscapeWindow.snatchCard }
            : null,
        }
      : null,
    combat: state.combat
      ? {
          ...state.combat,
          attackerDice: [...state.combat.attackerDice],
          defenderDice: [...state.combat.defenderDice],
        }
      : null,
    auction: state.auction
      ? { ...state.auction, activeBidderIds: state.auction.activeBidderIds.slice() }
      : null,
    tribulation: state.tribulation ? { ...state.tribulation } : null,
    aiDifficulty: state.aiDifficulty,
    challengeModifiers: state.challengeModifiers ? { ...state.challengeModifiers } : undefined,
    legalActions,
    winnerId: state.winnerId,
    victoryReason: state.victoryReason,
  };
}

/**
 * 按接收者裁剪事件流：
 * 1. 剥离其他玩家抽牌事件（CARDS_DRAWN）中的暗牌 cardIds；
 * 2. 对其他玩家装备入槽的暗藏纳戒战斗法宝（CARD_PLAYED），同步掩码 cardId 为 'hidden_treasure' 且抹去含卡名前缀的原始 instanceId，
 *    彻底杜绝旁观客机从战报事件或网络包实例 ID 反推对手纳戒底牌。
 */
export function projectEventsForViewer(events: GameEvent[], viewerId: string): GameEvent[] {
  // 对非脱敏事件仍执行 structuredClone，阻断单机模式下前端动画层意外修改事件属性污染回放日志
  return events.map((ev) => {
    if (ev.type === 'CARDS_DRAWN' && ev.playerId !== viewerId) {
      return { ...ev, cardIds: [] };
    }
    if (
      ev.type === 'CARD_PLAYED' &&
      ev.equippedAsTreasure &&
      ev.playerId !== viewerId &&
      (ev.concealed || isTreasureConcealedOnEquip(ev.cardId))
    ) {
      return {
        ...ev,
        cardId: 'hidden_treasure',
        instanceId: 'concealed_played',
        concealed: true,
      };
    }
    return structuredClone(ev);
  });
}

/**
 * 将完整权威状态序列化为可写入本地磁盘或 Steam Cloud 的确定性 JSON 字符串。
 * 附加 schemaVersion=1 信封，便于未来版本迭代时识别旧存档并给出迁移或兼容提示。
 */
export function serializeFullGameState(state: FullGameState): string {
  return JSON.stringify({
    schemaVersion: 1,
    fullState: state,
  });
}

/**
 * 从 JSON 字符串恢复并校验完整权威状态。
 * 信任边界防御：存档文件可能因磁盘断电写半截或玩家手动改坏 JSON，此处强制核验 schemaVersion 与关键数组结构，
 * 校验失败时抛出明确可读异常供 UI 提示“存档损坏”并回退主菜单，而非进入半残状态引发后续深层崩溃。
 */
export function deserializeFullGameState(raw: string): FullGameState {
  const parsed = JSON.parse(raw) as { schemaVersion?: number; fullState?: FullGameState };
  if (
    parsed?.schemaVersion !== 1 ||
    !parsed.fullState ||
    typeof parsed.fullState.matchId !== 'string' ||
    !Array.isArray(parsed.fullState.players)
  ) {
    throw new Error('存档快照格式损坏或版本不兼容');
  }
  return structuredClone(parsed.fullState);
}
