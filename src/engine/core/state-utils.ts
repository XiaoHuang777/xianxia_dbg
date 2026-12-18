// 规则引擎内部共享状态原语（src/engine/core/state-utils.ts，处于 L2 规则引擎核心工具层）。
// 职责：封装抽牌洗混、中央牌列补齐、法宝槽容量裁剪、地图灵草采集及双轨终局胜利检测。
// 架构边界与确定性契约：
// 1. 仅在 src/engine/* 内部复用，绝不向 L3~L6 上层暴露，确保外部只能通过 applyAction 驱动状态变迁；
// 2. 所有涉及洗牌的操作（个人弃牌堆回洗、中央牌库耗尽重洗）必须消费传入的 SeededRng 实例并推进 state.rngState，禁止调用 Math.random()；
// 3. 每次改变卡牌归属、地图灵草或玩家境界时，必须在同一事务内向 events 数组追加有序 GameEvent，供 L5 演出导演播放飞牌与音效。
// 数据样例：drawCardsForPlayer(p, 2) 当 p.deck 仅剩 1 张且 p.discard 有 4 张时 -> 先抽完顶牌，再将 4 张弃牌用 SeededRng 洗入 deck 并补抽第 2 张。
//
// v0.3.0 原位补牌（replaceCentralRowSlot）与外圈动态刷新（refreshOuterDynamicMapForNewRound）核心不变量：
// 1. 原位补牌不移位：
//    旧版 `splice(idx, 1)` 会把右侧所有展示牌向左挤压一格；新版 `replaceCentralRowSlot` 直接对 `row[slotIndex]` 原下标赋值新翻开的卡牌并递增 `seqBox.nextRowSeq`：
//    - 仅当暗牌堆已彻底枯竭且无弃牌堆可回洗（如内圈 24 张宗门牌被全部买空）时，才移除该空槽缩减数组长度；
//    - 万宝楼船进坊市汰换外圈老牌时，按 `enteredSeq` 最小值定位驻场最久的槽位下标原地换新，其余 5 张牌视觉位置纹丝不动。
// 2. 外圈 9 格每大轮双资源无冲突洗牌刷新：
//    - 筛选外圈 `type !== 'market'` 的全部 9 个节点（4 座山门 O-1/O-4/O-7/O-10 + 5 处荒野 O-2/O-5/O-6/O-9/O-11），用 `SeededRng.shuffle` 确定性打乱；
//    - 前 4 个节点铺设明置奇遇迷雾（`nodeEncounters[id] = true`），紧随其后的 3 个节点铺设野生灵草（`nodeHerbs[id] = 1`），剩余 2 格留白，
//      既保证同一节点同一轮不会既刷草又刷奇遇造成结算歧义，又让每轮大荒走位充满新鲜博弈。

import { loadGameDatabase } from '../../data/loader';
import type { GameEvent } from '../../shared/events';
import type {
  CardInstance,
  FullGameState,
  LineageTierConfig,
  PlayerFullState,
} from '../../shared/types';
import { SeededRng } from './rng';

/**
 * 创建新回合开始时的空白单回合标记对象。
 * 重置时机：在 startCurrentPlayerTurn 阶段统一调用，确保上一回合的冲关限额、主动进攻限额、流派折扣与禁攻减益全部自动过期。
 */
export function createEmptyTurnFlags(): PlayerFullState['turnFlags'] {
  return {
    hasMoved: false,
    breakthroughUsed: false,
    activeAttackUsed: false,
    slainMonsterCount: 0,
    zhanyaoBonusActiveCount: 0,
    hasSlainOrAttacked: false,
    jianDiscountUsed: false,
    zhenFirstBuyUsed: false,
    passHerbPicked: false,
    lineageSkillUsed: false,
    jiuqiaoQiDiscount: 0,
    disablePvpAttack: false,
    activatedTreasureIds: [],
  };
}

/**
 * 针对 FullGameState 扁平纯数据结构的定制深拷贝。
 * 性能意图：替代通用 structuredClone 反射序列化，将千局模拟约 50 万次状态跃迁耗时从 ~74s 降至 ~3.6s（提速 20 倍）。
 * 不变性契约：所有会被引擎原地 push/splice/修改属性的嵌套数组与子对象均在此处断开引用，顶层只读标量直接值拷贝。
 */
export function fastCloneFullState(s: FullGameState): FullGameState {
  const groundDrops: FullGameState['groundDrops'] = {};
  for (const key of Object.keys(s.groundDrops)) {
    const d = s.groundDrops[key];
    groundDrops[key] = { stones: d.stones, herbs: d.herbs };
  }

  // 深拷贝每位修士的 6 组可变容器（手牌、当回合已打出法术区、暗抽牌堆、弃牌堆、法宝栏、战利品栏）与回合标记，
  // 确保任何模拟分支或异常回滚均不会污染入参快照 s。
  return {
    ...s,
    players: s.players.map((p) => ({
      ...p,
      hand: p.hand.map((c) => ({ instanceId: c.instanceId, cardId: c.cardId })),
      playedCards: p.playedCards.map((c) => ({ instanceId: c.instanceId, cardId: c.cardId })),
      deck: p.deck.map((c) => ({ instanceId: c.instanceId, cardId: c.cardId })),
      discard: p.discard.map((c) => ({ instanceId: c.instanceId, cardId: c.cardId })),
      treasures: p.treasures.map((t) => ({
        instanceId: t.instanceId,
        cardId: t.cardId,
        usedThisTurn: t.usedThisTurn,
        revealed: t.revealed,
      })),
      trophies: p.trophies.map((tr) => ({
        id: tr.id,
        cardId: tr.cardId,
        sourceInstanceId: tr.sourceInstanceId,
        exp: tr.exp,
        materials: [...tr.materials],
      })),
      turnFlags: {
        ...p.turnFlags,
        activatedTreasureIds: p.turnFlags.activatedTreasureIds
          ? [...p.turnFlags.activatedTreasureIds]
          : [],
      },
    })),
    // 中央三组牌列（宗门/大荒/坊市）、奇遇牌堆、全局放逐堆与挂起选择栈同样做独立浅拷贝断链，
    // 而子状态上下文（夺宝窗口、2D6 决斗骰子元组、坊市竞拍队列、雷劫骰子）按需拷贝内部可变数组。
    nodeHerbs: { ...s.nodeHerbs },
    nodeEncounters: { ...(s.nodeEncounters ?? {}) },
    challengeModifiers: s.challengeModifiers ? { ...s.challengeModifiers } : undefined,
    groundDrops,
    innerDeck: s.innerDeck.map((c) => ({ ...c })),
    innerRow: s.innerRow.map((c) => ({ ...c })),
    outerDeck: s.outerDeck.map((c) => ({ ...c })),
    outerRow: s.outerRow.map((c) => ({ ...c })),
    outerDiscard: s.outerDiscard.map((c) => ({ ...c })),
    auctionDeck: s.auctionDeck.map((c) => ({ ...c })),
    auctionRow: s.auctionRow.map((c) => ({ ...c })),
    auctionDiscard: s.auctionDiscard.map((c) => ({ ...c })),
    encounterDeck: s.encounterDeck.slice(),
    banishedCards: s.banishedCards.slice(),
    pendingChoices: s.pendingChoices.map((c) =>
      c.kind === 'ENCOUNTER_PICK_CARD'
        ? { ...c, encounterIds: [c.encounterIds[0], c.encounterIds[1]] }
        : c.kind === 'TELEPORT_OUTER'
          ? { ...c, candidateNodeIds: c.candidateNodeIds.slice() }
          : { ...c },
    ),
    snatchWindow: s.snatchWindow
      ? {
          ...s.snatchWindow,
          candidatePlayerIds: s.snatchWindow.candidatePlayerIds.slice(),
        }
      : null,
    tokenEscapeWindow: s.tokenEscapeWindow
      ? {
          ...s.tokenEscapeWindow,
          snatchCard: s.tokenEscapeWindow.snatchCard
            ? { ...s.tokenEscapeWindow.snatchCard }
            : null,
        }
      : null,
    combat: s.combat
      ? {
          ...s.combat,
          attackerDice: [s.combat.attackerDice[0], s.combat.attackerDice[1]],
          defenderDice: [s.combat.defenderDice[0], s.combat.defenderDice[1]],
        }
      : null,
    auction: s.auction
      ? {
          ...s.auction,
          activeBidderIds: s.auction.activeBidderIds.slice(),
        }
      : null,
    tribulation: s.tribulation
      ? {
          ...s.tribulation,
          rolledDice: s.tribulation.rolledDice
            ? [s.tribulation.rolledDice[0], s.tribulation.rolledDice[1]]
            : null,
        }
      : null,
  };
}

/**
 * 按玩家 ID 精确检索权威状态中的玩家实体；若传入非法 ID 立即抛错拦截，防止静默写入幽灵对象。
 */
export function getPlayerOrThrow(state: FullGameState, playerId: string): PlayerFullState {
  const found = state.players.find((p) => p.id === playerId);
  if (!found) {
    throw new Error(`未找到玩家: ${playerId}`);
  }
  return found;
}

/**
 * 读取玩家当前功法等级对应的面板战力与移动力配置。
 * 分支回退契约：lineageLevel === 3 时按 lineageBranch ('A' | 'B') 索引双分支；若异常缺失则安全回退至 lv3A。
 */
export function getPlayerLineageTier(
  player: Pick<PlayerFullState, 'lineageId' | 'lineageLevel' | 'lineageBranch'>,
): LineageTierConfig {
  const db = loadGameDatabase();
  const lin = db.lineageById[player.lineageId];
  if (player.lineageLevel === 1) return lin.lv1;
  if (player.lineageLevel === 2) return lin.lv2;
  return player.lineageBranch === 'B' ? lin.lv3B : lin.lv3A;
}

/**
 * 判断指定法宝卡在从手牌装备入常驻槽时是否默认进入【暗藏纳戒】（revealed = false）保密态。
 * 判定契约：仅纯攻防战斗法宝（treasure.kind === 'combat' 且无回合初显式灵力/法力产出）默认暗藏；
 * 资源类法宝及每回合初显式产法力的《赤霄灵剑》《诛仙古剑阵》入槽即明置公开。
 */
export function isTreasureConcealedOnEquip(cardId: string): boolean {
  const db = loadGameDatabase();
  const t = db.cardById[cardId]?.treasure;
  if (!t) return false;
  return t.kind === 'combat' && (t.passiveQi ?? 0) === 0 && (t.passiveMana ?? 0) === 0;
}

/**
 * 清理已淘汰出局玩家（PVP 击杀 / 天劫陨落 / 奇遇陨落）遗留的跨实体引用与实体妖兽牌：
 * 1. 将死者面前所有带真实 sourceInstanceId 的实体妖兽战利品归还至中央 state.outerDiscard 循环池，防止全牌池稀缺材料怪随死人永久蒸发；
 * 2. 清除场上仍存活修士身上指向该死者的毒蛊标记（poisonedBy）。
 */
export function cleanupEliminatedPlayerArtifacts(
  state: FullGameState,
  deadPlayer: PlayerFullState,
): void {
  for (const tr of deadPlayer.trophies) {
    if (tr.sourceInstanceId !== null) {
      state.outerDiscard.push({
        instanceId: tr.sourceInstanceId,
        cardId: tr.cardId,
      });
    }
  }
  deadPlayer.trophies = [];
  for (const p of state.players) {
    if (p.poisonedBy === deadPlayer.id) {
      p.poisonedBy = null;
    }
  }
}

/**
 * 计算玩家当前常驻法宝槽上限（规则 2）。
 * 公式样例：练气(2) / 筑基结丹(3) / 元婴化神(4) / 婴变问鼎(5) + 器修《百炼天工典》常驻被动(+1) -> 最高可达 6 槽。
 */
export function getPlayerTreasureCap(player: PlayerFullState): number {
  const db = loadGameDatabase();
  const baseCap = db.realms[player.realmIndex].treasureCap;
  return baseCap + (player.lineageId === 'qi' ? 1 : 0);
}

/**
 * 跌破大境界导致法宝槽上限缩减时（如筑基初期 3 槽战败重伤跌回练气后期 2 槽），自动移除超出上限的法宝：
 * - 循环法宝（lifecycle='cycle'）退入个人弃牌堆，后续洗牌仍可重抽；
 * - 一次性法宝（lifecycle='once'）直接移入全局放逐堆永久销毁，并补发 CARDS_BANISHED 视觉事件。
 */
export function enforceTreasureCap(
  state: FullGameState,
  player: PlayerFullState,
  events: GameEvent[],
): void {
  const db = loadGameDatabase();
  const cap = getPlayerTreasureCap(player);
  const banishedIds: string[] = [];

  // LIFO 弹出顺序约定：后装备入槽的法宝位于 player.treasures 队尾，跌境缩槽时优先从队尾 pop 卸下最近装备的法宝；
  // 循环法宝（如青钢飞剑/聚灵蒲团）仅退回个人弃牌堆保住构筑资产，一次性仙丹/玉牌/神雷则按规则直接移入放逐区。
  while (player.treasures.length > cap) {
    const removed = player.treasures.pop()!;
    const cardCfg = db.cardById[removed.cardId];
    if (cardCfg.treasure?.lifecycle === 'once') {
      state.banishedCards.push({ instanceId: removed.instanceId, cardId: removed.cardId });
      banishedIds.push(removed.cardId);
    } else {
      player.discard.push({ instanceId: removed.instanceId, cardId: removed.cardId });
    }
  }

  if (banishedIds.length > 0) {
    events.push({
      type: 'CARDS_BANISHED',
      playerId: player.id,
      cardIds: banishedIds,
      reason: 'treasure_cap_overflow',
    });
  }
}

/**
 * 从个人牌库抽 count 张牌：
 * 严格遵循 DBG 规则 2——仅当个人抽牌堆耗尽且仍需抽牌时，才将个人弃牌堆洗混补充进抽牌堆。
 */
export function drawCardsForPlayer(
  player: PlayerFullState,
  count: number,
  rng: SeededRng,
  events: GameEvent[],
): void {
  if (count <= 0) return;

  const drawnCardIds: string[] = [];
  let shuffledDiscard = false;

  // 逐张执行“空库才洗混”抽牌循环：
  // 示例：deck 剩 2 张、discard 有 6 张、需抽 5 张 -> 先抽完 deck 的 2 张，此时仍缺 3 张触发 shuffle(discard) 得新 6 张 deck，再抽 3 张；
  // 若 deck 恰剩 5 张、需抽 5 张 -> 抽完 5 张后 deck=0，但本轮抽牌需求已满，绝不提前把 discard 洗入 deck（留待下次抽牌再洗）。
  for (let i = 0; i < count; i++) {
    if (player.deck.length === 0) {
      if (player.discard.length === 0) {
        break;
      }
      player.deck = rng.shuffle(player.discard);
      player.discard = [];
      shuffledDiscard = true;
    }
    const card = player.deck.shift()!;
    player.hand.push(card);
    drawnCardIds.push(card.cardId);
  }

  // 抽牌事件汇总通知：仅当实际抽到了至少 1 张牌，或触发了弃牌堆重洗（shuffledDiscard=true）时才推送 CARDS_DRAWN，
  // 避免 0 张抽牌（如同时背负霸体减抽与奇毒减抽再遇残局减益）刷出无意义的空抽牌音效。
  if (drawnCardIds.length > 0 || shuffledDiscard) {
    events.push({
      type: 'CARDS_DRAWN',
      playerId: player.id,
      count: drawnCardIds.length,
      cardIds: drawnCardIds,
      shuffledDiscard,
    });
  }
}

/**
 * 补齐中央展示牌列（内圈 3 格 / 外圈 6 格 / 坊市 3 格）。
 * 牌堆回收规则：
 * - 外圈与坊市传入对应中央弃牌堆 discard，抽空时自动重洗复用；
 * - 内圈宗门牌库（24 张）传入 discard=null，抽空后不再重洗补充，符合宗门仅供前期过渡的边界设定。
 */
export function refillCentralRow(
  deck: CardInstance[],
  discard: CardInstance[] | null,
  row: CardInstance[],
  targetSize: number,
  rng: SeededRng,
  seqState?: { nextRowSeq: number },
): void {
  // 循环从中央暗牌堆顶 shift 补牌直至展示列填满 targetSize（内圈3 / 外圈6 / 坊市3）：
  // 当暗牌堆抽干且关联了中央弃牌堆（外圈 outerDiscard / 坊市 auctionDiscard）时，原地用确定性 PRNG 重洗弃牌堆无缝续供；
  // 注意通过 `discard.length = 0` 与 `deck.push(...)` 原地修改数组内容，确保外部持有的 state.outerDeck / outerDiscard 引用不断裂！
  while (row.length < targetSize) {
    const drawn = drawSingleCentralCard(deck, discard, rng);
    if (!drawn) break;
    if (seqState) {
      drawn.enteredSeq = seqState.nextRowSeq++;
    }
    row.push(drawn);
  }
}

/**
 * 从中央暗牌堆抽取单张补充卡牌（暗牌堆为空时自动用 SeededRng 重洗对应弃牌堆续供）。
 */
export function drawSingleCentralCard(
  deck: CardInstance[],
  discard: CardInstance[] | null,
  rng: SeededRng,
): CardInstance | null {
  if (deck.length === 0) {
    if (!discard || discard.length === 0) {
      return null;
    }
    const reshuffled = rng.shuffle(discard);
    discard.length = 0;
    deck.push(...reshuffled);
  }
  const card = deck.shift()!;
  return { ...card };
}

/**
 * 内/外圈中央展示列【原位槽位补牌】：
 * 当第 slotIndex 格的卡牌被买走、斩杀、免费抓取或被坊市作为最旧牌淘汰时，
 * 直接将新抽出的补充牌填入原 slotIndex 位置并盖上递增 enteredSeq 时间戳，绝不左移改变相邻卡牌的槽位顺序！
 * 边界处理：若内圈 24 张暗牌库已彻底买空无牌可补，则安全移除该空槽。
 */
export function replaceCentralRowSlot(
  state: FullGameState,
  deck: CardInstance[],
  discard: CardInstance[] | null,
  row: CardInstance[],
  slotIndex: number,
  rng: SeededRng,
): void {
  const replacement = drawSingleCentralCard(deck, discard, rng);
  if (replacement) {
    replacement.enteredSeq = state.nextRowSeq++;
    row[slotIndex] = replacement;
  } else {
    row.splice(slotIndex, 1);
  }
}

/**
 * 每大轮开始时（含第 1 轮开局），在外圈 9 个非坊市动态历练格（4 山门 + 5 荒野）中重新随机刷新：
 * - 4 处大荒奇遇迷雾（地图位置明置 `❓`，踩入触发后清除并暗翻事件卡）；
 * - 3 株野生灵草（地图位置明置 `🌿`）；
 * - 其余 2 格留作平静通行格，彻底打破固定蹲点采草的单调走位。
 */
export function refreshOuterDynamicMapForNewRound(
  state: FullGameState,
  rng: SeededRng,
  events: GameEvent[],
): void {
  const db = loadGameDatabase();
  const dynamicNodes = db.outerNodesByOrder
    .filter((n) => n.type !== 'market')
    .map((n) => n.id);
  const shuffled = rng.shuffle(dynamicNodes);
  const herbNodeIds = shuffled.slice(0, 3);
  const encounterNodeIds = shuffled.slice(3, 7);

  state.nodeHerbs = {};
  state.nodeEncounters = {};
  for (const id of herbNodeIds) {
    state.nodeHerbs[id] = 1;
  }
  for (const id of encounterNodeIds) {
    state.nodeEncounters[id] = true;
  }

  events.push({
    type: 'OUTER_MAP_REFRESHED',
    round: state.round,
    encounterNodeIds,
    herbNodeIds,
  });
}

/**
 * 从地图节点采集 1 株灵草（自动触发丹修 Lv2+ 采草额外 +1 灵石被动）。
 * 调用场景：1) 正常移动停留于有草的外圈灵草格；2) 御剑谪仙移动路径中间路过有草格；3) 缩地成寸瞬移落点有草。
 * 幂等保护：若该格当前灵草已被前人采空（nodeHerbs <= 0），直接无副作用返回。
 */
export function collectHerbFromMapNode(
  state: FullGameState,
  player: PlayerFullState,
  nodeId: string,
  events: GameEvent[],
): void {
  if ((state.nodeHerbs[nodeId] ?? 0) <= 0) return;

  state.nodeHerbs[nodeId] -= 1;
  player.herbs += 1;
  let bonusStones = 0;
  // 丹修《神农百草经》Lv2 及以上核心经济引擎：每次成功采得地图灵草均额外获赠 1 枚公共灵石
  if (player.lineageId === 'dan' && player.lineageLevel >= 2) {
    player.stones += 1;
    bonusStones = 1;
  }
  events.push({
    type: 'RESOURCE_CHANGED',
    playerId: player.id,
    herbsDelta: 1,
    stonesDelta: bonusStones || undefined,
    reason: 'collect_map_herb',
  });
}

/**
 * 免费晋升 1 个同境小阶（供奇遇顿悟、大梦千秋功、已破境后单吃仙丹及血海魔尊调用）。
 * 隐含契约：
 * 1. 仅非大境瓶颈阶（即 0->1, 1->2, 3->4, 4->5, 6->7, 7->8）可顿悟直升，绝不允许靠顿悟跳过筑基/结丹/元婴大瓶颈；
 * 2. 不占用玩家每回合限 1 次的 turnFlags.breakthroughUsed 灵力冲关额度（同一回合可既顿悟又灵力冲关连升两阶）。
 */
export function promoteFreeSmallRealm(
  player: PlayerFullState,
  events: GameEvent[],
): boolean {
  // 校验非瓶颈小阶直升合法性：
  // 1. 结丹后期（realmIndex >= 8）已是凡间巅峰，必须通过正式元婴雷劫飞升，绝不可靠顿悟直接跳过雷劫获胜；
  // 2. 练气后期(2) 与筑基后期(5) 带有 isBottleneck=true 大瓶颈锁，必须走正式 BREAKTHROUGH 交足灵草方可破境。
  const db = loadGameDatabase();
  const currentRealm = db.realms[player.realmIndex];
  if (player.realmIndex >= db.realms.length - 1 || currentRealm.isBottleneck) {
    return false;
  }
  const from = player.realmIndex;
  player.realmIndex += 1;
  events.push({
    type: 'REALM_CHANGED',
    playerId: player.id,
    fromRealm: from,
    toRealm: player.realmIndex,
    tribulationStarted: false,
  });
  return true;
}

/**
 * 检查场上是否仅剩 1 名存活玩家，若达成则立即宣判【唯我独尊】获胜（规则 7 胜利条件二）。
 * 清理契约：一旦触发 GAME_OVER，同步清空所有未决挂起栈、夺宝窗口与决斗/拍卖上下文，防止前端残留幽灵弹窗。
 */
export function checkLastSurvivorVictory(state: FullGameState, events: GameEvent[]): boolean {
  // 唯我独尊触发条件：初始开局人数 >= 2 人，且经天劫、奇遇或 PVP 击杀后全场仅剩唯一 1 名 alive=true 的在世修士
  // （单测若构造极端同归于尽 0 人存活场景则不误判唯我独尊）。
  if (state.phase === 'GAME_OVER') return true;
  const alivePlayers = state.players.filter((p) => p.alive);
  if (alivePlayers.length === 1 && state.playerCount >= 2) {
    const winner = alivePlayers[0];
    state.phase = 'GAME_OVER';
    state.winnerId = winner.id;
    state.victoryReason = 'last_survivor';
    state.pendingChoices = [];
    state.snatchWindow = null;
    state.tokenEscapeWindow = null;
    state.combat = null;
    state.auction = null;
    state.tribulation = null;
    events.push({
      type: 'GAME_WON',
      winnerId: winner.id,
      reason: 'last_survivor',
    });
    return true;
  }
  return false;
}
