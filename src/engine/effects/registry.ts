// 插件式卡牌与法宝效果注册表核心（src/engine/effects/registry.ts，处于 L2 规则引擎层）。
// 设计背景：为支撑卡牌游戏后续扩展上百张新卡/新流派/DLC 卡包，将原本单一巨型 switch 改造为按 cardId 索引的处理器注册表。
// 后续 AI 开发新扩展包时，只需在 src/engine/effects/ 下新增一个独立效果文件调用 registerSpellEffects / registerTreasureEffects，
// 零修改引擎核心状态机与既有卡包代码即可无缝接入。
//
// v0.3.7 注册表完整性与挂起栈安全防护契约：
// 1. 重复注册硬拦截：`registerSpellEffects` 与 `registerTreasureEffects` 在检测到重复 `cardId` 时立即抛错，防止扩展包静默覆盖核心卡效果；
// 2. 条件洗髓防空框（`pushBanishChoiceIfAvailable`）：仅当玩家当前手牌 + 弃牌堆确实存在至少 1 张符合 `basicOnly` 过滤条件的候选牌时才压入 `BANISH_CARDS`，
//    若玩家已达成极限精简牌组无可删之牌，自动静默跳过弹窗避免打断出牌节奏；
// 3. 奇遇空牌库容错：当罕见扩展配置下奇遇牌堆与弃牌堆均为空时安全短路返回，杜绝 `undefined` 事件 ID 压入挂起栈。

import { loadGameDatabase } from '../../data/loader';
import type { GameEvent } from '../../shared/events';
import type {
  CardInstance,
  FullGameState,
  PendingChoice,
  PlayerFullState,
} from '../../shared/types';
import type { SeededRng } from '../core/rng';

/** 法术/秘术卡牌效果执行上下文（包含权威状态、施法玩家、当前实体牌、确定性随机数与事件收集器） */
export interface SpellEffectContext {
  state: FullGameState;
  player: PlayerFullState;
  card: CardInstance;
  inInner: boolean;
  rng: SeededRng;
  events: GameEvent[];
}

/** 法术处理器返回结构：banishPlayedCard=true 代表一次性秘术（如大梦千秋功）打出后直接永久放逐而非进当回合出牌区 */
export interface SpellEffectResult {
  banishPlayedCard?: boolean;
}

export type SpellEffectHandler = (ctx: SpellEffectContext) => SpellEffectResult | void;

/** 常驻资源法宝与破境仙丹主动激发执行上下文 */
export interface TreasureActivateContext {
  state: FullGameState;
  player: PlayerFullState;
  mode: 'discount' | 'herb' | undefined;
  rng: SeededRng;
  events: GameEvent[];
}

export type TreasureActivateHandler = (ctx: TreasureActivateContext) => void;

// 模块级效果处理器哈希表（O(1) 路由派发，零线性扫描开销）。
// 异常兜底契约：若配表中新增了某张法术或主动法宝卡但尚未注册对应 cardId 处理器，
// 执行器会按配表静态数值（若含通用字段）安全回退或抛出带明确 cardId 的开发期配置错误，便于新卡联调秒级定位漏注项。
const spellRegistry = new Map<string, SpellEffectHandler>();
const treasureRegistry = new Map<string, TreasureActivateHandler>();

/**
 * 批量注册一组法术/秘术卡牌效果处理器。
 * 冲突保护：若同一 cardId 被不同扩展包重复注册且引用不同函数，抛出明确错误防止静默覆盖既有卡牌机制。
 */
export function registerSpellEffects(handlers: Record<string, SpellEffectHandler>): void {
  for (const [cardId, fn] of Object.entries(handlers)) {
    const existing = spellRegistry.get(cardId);
    if (existing && existing !== fn) {
      throw new Error(`卡牌效果注册冲突：法术 ${cardId} 已被其他模块注册`);
    }
    spellRegistry.set(cardId, fn);
  }
}

/** 批量注册一组常驻法宝主动激发效果处理器 */
export function registerTreasureEffects(handlers: Record<string, TreasureActivateHandler>): void {
  for (const [cardId, fn] of Object.entries(handlers)) {
    const existing = treasureRegistry.get(cardId);
    if (existing && existing !== fn) {
      throw new Error(`法宝效果注册冲突：法宝 ${cardId} 已被其他模块注册`);
    }
    treasureRegistry.set(cardId, fn);
  }
}

/**
 * 将需要玩家二次确认的选择压入挂起栈顶（LIFO），并将主状态机切入 PENDING_CHOICE 阻塞态。
 * 栈结构优势：即便单次行动连续触发两项选择（如奇遇仙人讲道同时触发顿悟与删 1 牌），也会按栈顺序逐一弹窗结算不丢项。
 */
export function pushPendingChoice(state: FullGameState, choice: PendingChoice): void {
  state.pendingChoices.push(choice);
  state.phase = 'PENDING_CHOICE';
}

/**
 * 检查玩家是否拥有可供放逐的候选卡牌，无牌可删时自动跳过挂起弹窗避免空操作打断心流。
 * 过滤契约：
 * - 破筑基洗髓传入 basicOnly=true，严格只把基础牌（吐纳诀/御气术）纳入候选，保护流派本命卡不被误删；
 * - 赤铜傀儡斩杀奖励传入 allowHand=false, allowDiscard=true，严格只从个人弃牌堆选牌放逐。
 */
export function pushBanishChoiceIfAvailable(
  state: FullGameState,
  player: PlayerFullState,
  maxCount: number,
  basicOnly: boolean,
  allowHand: boolean,
  allowDiscard: boolean,
): void {
  if (maxCount <= 0) return;
  const db = loadGameDatabase();
  const candidates: CardInstance[] = [
    ...(allowHand ? player.hand : []),
    ...(allowDiscard ? player.discard : []),
  ].filter((c) => (!basicOnly ? true : db.cardById[c.cardId].isBasic));

  if (candidates.length === 0) return;

  pushPendingChoice(state, {
    kind: 'BANISH_CARDS',
    playerId: player.id,
    maxCount: Math.min(maxCount, candidates.length),
    basicOnly,
    allowHand,
    allowDiscard,
  });
}

/**
 * 分发并执行从手牌打出的一张法术/秘术效果。
 * 归宿契约：普通法术返回 banishPlayedCard=false（暂存 playedCards 至回合末进弃牌堆，防同回合洗牌复读）；
 * 一次性上古秘术返回 banishPlayedCard=true（打出当场移入全局放逐堆）。
 */
export function executeRegisteredSpellEffect(
  state: FullGameState,
  player: PlayerFullState,
  card: CardInstance,
  rng: SeededRng,
  events: GameEvent[],
): { banishPlayedCard: boolean } {
  const db = loadGameDatabase();
  const inInner = db.mapById[player.nodeId].ring === 'inner';
  // 若某张测试桩卡或纯白板卡未注册专属自定义回调，安全返回 banishPlayedCard=false 使其正常在回合末进入个人弃牌堆
  const handler = spellRegistry.get(card.cardId);
  if (!handler) {
    return { banishPlayedCard: false };
  }
  const res = handler({ state, player, card, inInner, rng, events });
  return { banishPlayedCard: Boolean(res?.banishPlayedCard) };
}

/**
 * 分发并执行行动阶段主动激发一件常驻资源法宝（按生命周期移入个人弃牌堆或永久放逐）。
 * 防死循环铁律：先将法宝从常驻槽取下，待抽牌等效果全部结算完毕后再置入弃牌堆/放逐堆，
 * 严防牌库抽空时过牌法宝（如神行纸鹤/山河社稷图）把刚刚弃置的自己当场洗回抽到手构成无限永动机。
 */
export function activateRegisteredTreasure(
  state: FullGameState,
  player: PlayerFullState,
  instanceId: string,
  mode: 'discount' | 'herb' | undefined,
  rng: SeededRng,
  events: GameEvent[],
): void {
  const db = loadGameDatabase();
  const idx = player.treasures.findIndex((t) => t.instanceId === instanceId);
  if (idx < 0) {
    throw new Error(`未装备法宝: ${instanceId}`);
  }
  const candidate = player.treasures[idx];
  const cfg = db.cardById[candidate.cardId];
  if (cfg.treasure?.activeTiming !== 'action') {
    throw new Error(`法宝 ${candidate.cardId} 不支持在行动阶段主动激发`);
  }
  if ((player.turnFlags.activatedTreasureIds ?? []).includes(candidate.instanceId)) {
    throw new Error(`法宝 ${candidate.instanceId} 本回合已主动激发过`);
  }
  if (candidate.cardId === 'auc_poyingdan') {
    throw new Error('紫府破婴丹仅限在大境瓶颈冲关时配套服用');
  }
  if (
    candidate.cardId === 'auc_zhujidan' &&
    (player.realmIndex < 3 || db.realms[player.realmIndex]?.isBottleneck)
  ) {
    throw new Error('筑基灵丹单服仅限筑基及以上非瓶颈小阶使用');
  }
  if (
    candidate.cardId === 'auc_jiedandan' &&
    (player.realmIndex < 6 || db.realms[player.realmIndex]?.isBottleneck)
  ) {
    throw new Error('九转结金丹单服仅限结丹及以上非瓶颈小阶使用');
  }
  const [equipped] = player.treasures.splice(idx, 1);
  if (!player.turnFlags.activatedTreasureIds) {
    player.turnFlags.activatedTreasureIds = [];
  }
  player.turnFlags.activatedTreasureIds.push(equipped.instanceId);

  const handler = treasureRegistry.get(equipped.cardId);
  if (handler) {
    handler({ state, player, mode, rng, events });
  }

  // 依据法宝静态配表的 lifecycle 决定离场归宿：
  // 'once'（一次性仙丹/玉匣/九窍玉）永久送入全局放逐堆并广播水墨焚毁事件；'cycle'（循环蒲团/纸鹤/聚宝盆/飞舟）退回个人弃牌堆等洗回。
  if (cfg.treasure?.lifecycle === 'once') {
    state.banishedCards.push({ instanceId: equipped.instanceId, cardId: equipped.cardId });
    events.push({
      type: 'CARDS_BANISHED',
      playerId: player.id,
      cardIds: [equipped.cardId],
      reason: 'activate_once_treasure',
    });
  } else {
    player.discard.push({ instanceId: equipped.instanceId, cardId: equipped.cardId });
  }
}
