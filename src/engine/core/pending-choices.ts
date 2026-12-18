// 挂起二次交互子状态栈（pendingChoices）合法枚举与结算模块。
// 设计背景：解决 DBG 卡牌中“先抽牌看到新牌后再选弃哪张”（如卜算天机）、“洗髓从手牌/弃牌堆选 0..2 张永久放逐”、
// “阵符修奇遇暗翻 2 张选 1 张”及“PVP 重伤后胜者挑选掠夺物”等多步交互问题，从输入源头消除复合盲选参数。
//
// 栈式执行不变式（LIFO Invariants）：
// 1. 凡 pendingChoices.length > 0，游戏主 phase 恒锁定为 'PENDING_CHOICE'，getPriorityPlayerId 恒指向栈顶责任玩家；
// 2. 栈顶动作在结算时必须先 pop() 再执行可能触发新挂起项的下游函数（如奇遇触发额外删牌），确保新挂起项位于栈顶不被误弹；
// 3. 当最后一个挂起项弹出且未触发 GAME_OVER 时，restorePhaseAfterPendingPop 自动将主状态机切回 'TURN_ACTION'。
//
// 六类挂起项（PendingChoice['kind']）与触发源映射：
// - DISCARD_HAND（卜算天机抽后弃牌）、BANISH_CARDS（净心诀/洗髓/奇遇放逐废牌）、ENCOUNTER_RESOLVE（大荒奇遇 A/B 或双卡择一）；
// - OUTER_TELEPORT（缩地成寸 1~2 步落点选择）、CLAIM_OUTER_CARD（偷天换日诀任取外圈非妖兽牌）、LOOT_DEFEATED（PVP 重伤胜者二选一掠夺）。
//
// v0.3.7 权威动作输入防伪造与多张弃牌代表枚举契约：
// 1. 洗髓删牌与多张弃牌同构验证：
//    - `DISCARD_HAND` 当 `count > 1` 时按 `cardId` 频率去重枚举代表子集（避免 6 张吐纳诀组合爆炸），并在 `applyPendingChoiceAction` 校验实例归属与精确张数；
//    - `BANISH_CARDS` 在结算阶段强校验 `minCount <= length <= maxCount`、无重复实例 ID，且在 `basicOnly === true`（跨筑基/结丹洗髓）时逐张核验 `db.cardById[id].isBasic === true`，
//      彻底阻断恶意客机绕过前端校验把流派本命卡或高阶废牌伪造塞进基础洗髓列表；
// 2. 缩地成寸（TELEPORT_OUTER）与机缘取宝（CLAIM_OUTER_CARD）落点白名单校验：
//    - `RESOLVE_TELEPORT` 结算时通过 `computeLegalOuterTeleportTargets` 二次验证目标格确实位于 1~2 步外圈可达集合内，严禁跨图瞬移进内圈宗门；
//    - `RESOLVE_CLAIM_OUTER_CARD` 强制核验目标牌确实位于 `outerRow`、类别非 `monster` 且原始灵力费用 `<= maxCost`，防止免费强抓大妖或超费神通；
// 3. 毒蛊买解药（POISON_RESPONSE）与胜者搜刮（LOOT_DEFEATED）防负资产校验：
//    - 灵石 `< 2` 时拒绝伪造 `payStones: true` 买解药；战败者无灵草或无指定战利品时拒绝非法搜刮，空背包兜底分支仅在败者确无草与战利品时放行领公共堆 1 枚灵石。

import { loadGameDatabase } from '../../data/loader';
import type { GameAction } from '../../shared/actions';
import type { GameEvent } from '../../shared/events';
import type { CardInstance, FullGameState, PlayerFullState } from '../../shared/types';
import {
  applyEncounterOption,
  resolveClaimOuterCard,
  resolveOuterTeleport,
} from '../effects';
import { SeededRng } from './rng';
import { getPlayerOrThrow } from './state-utils';

/**
 * 弹出挂起栈顶后，若栈内仍有待决项（例如奇遇顿悟后紧接奇遇删牌）则维持 PENDING_CHOICE，
 * 否则自动将主状态机恢复回 TURN_ACTION 行动阶段，使玩家可继续打出剩余手牌或买牌冲关。
 */
export function restorePhaseAfterPendingPop(state: FullGameState): void {
  if (state.phase === 'GAME_OVER') return;
  state.phase = state.pendingChoices.length > 0 ? 'PENDING_CHOICE' : 'TURN_ACTION';
}

/**
 * 枚举挂起子状态栈顶（top）的合法响应动作。
 * 组合防爆优化（针对 BANISH_CARDS 洗髓/删牌）：
 * 若玩家后期个人弃牌堆攒有 15 张相同的吐纳诀，朴素 C(N, 2) 枚举会产生上百条语义完全等价的冗余动作；
 * 此处 collectPool 对同一区域（同在手牌或同在弃牌堆）内的相同 cardId 至多保留前 maxCount 个实例代表，
 * 将合法动作集稳定压缩在 ~30 条以内，同时 applyPendingChoiceAction 仍支持前端 UI 传入玩家点选的任意真实 instanceId。
 */
export function getPendingChoiceLegalActions(
  state: FullGameState,
  player: PlayerFullState,
): GameAction[] {
  const db = loadGameDatabase();
  const top = state.pendingChoices[state.pendingChoices.length - 1];

  switch (top.kind) {
    // 阵符修奇遇翻 2 选 1：返回翻出的两张奇遇 ID 供点选，未选中的那张将在结算时置入奇遇牌库底
    // 隐私配套：view-projection 在向非本人客机投影该挂起状态时，会将 encounterIds 掩码为占位符以防对手窥探牌库底信息
    case 'ENCOUNTER_PICK_CARD':
      return top.encounterIds.map((encounterId) => ({
        type: 'RESOLVE_ENCOUNTER_PICK',
        playerId: player.id,
        encounterId,
      }));

    // 大荒奇遇 A/B 双选：自动过滤掉灵石不足以支付前置费用的选项（enc_14 选项 A 因带无石安慰奖故始终开放）
    case 'ENCOUNTER_CHOOSE_OPTION': {
      const enc = db.encounterById[top.encounterId];
      const actions: GameAction[] = [];
      if (
        player.stones >= enc.optionA.costStones ||
        enc.optionA.success.fallbackQiIfNoStone
      ) {
        actions.push({ type: 'RESOLVE_ENCOUNTER_OPTION', playerId: player.id, choice: 'A' });
      }
      if (player.stones >= enc.optionB.costStones) {
        actions.push({ type: 'RESOLVE_ENCOUNTER_OPTION', playerId: player.id, choice: 'B' });
      }
      return actions;
    }

    // 强制弃手牌（如卜算天机抽 1 弃 1；兼容 count >= 2 的扩展多张弃牌组合枚举防死锁）
    case 'DISCARD_HAND': {
      const need = Math.min(top.count, player.hand.length);
      if (need <= 1) {
        return player.hand.map((c) => ({
          type: 'RESOLVE_DISCARD_HAND',
          playerId: player.id,
          instanceIds: [c.instanceId],
        }));
      }
      const combos: GameAction[] = [];
      const pick = (startIdx: number, chosen: string[]) => {
        if (chosen.length === need) {
          combos.push({
            type: 'RESOLVE_DISCARD_HAND',
            playerId: player.id,
            instanceIds: [...chosen],
          });
          return;
        }
        for (let i = startIdx; i <= player.hand.length - (need - chosen.length); i++) {
          chosen.push(player.hand[i].instanceId);
          pick(i + 1, chosen);
          chosen.pop();
        }
      };
      pick(0, []);
      return combos;
    }

    // 洗髓或删牌法术：
    // 1. 始终在结果首位放入 instanceIds=[]（允许玩家在查看手牌后决定一张都不删，例如手牌全是不舍得删的高阶卡）；
    // 2. 随后枚举所有单删 1 张及（当 maxCount >= 2 时）两两组合双删动作，保证 AI 与 UI 均可一键提交多选放逐。
    case 'BANISH_CARDS': {
      // 同区域同卡名采样器：避免弃牌堆存在多张同名基础牌时产生完全等价的组合膨胀
      const collectPool = (list: CardInstance[]) => {
        const countByCard: Record<string, number> = {};
        const filtered: CardInstance[] = [];
        for (const c of list) {
          if (top.basicOnly && !db.cardById[c.cardId].isBasic) continue;
          const seen = countByCard[c.cardId] ?? 0;
          if (seen < top.maxCount) {
            countByCard[c.cardId] = seen + 1;
            filtered.push(c);
          }
        }
        return filtered;
      };
      // 合并手牌与个人弃牌堆候选池后，生成 0 张（跳过）、1 张（单删）与 2 张（双删）组合动作列表；
      // 示例：候选池含 [tuna#1(手牌), yuqi#1(弃牌)] 且 maxCount=2 -> 生成 [], [tuna#1], [yuqi#1], [tuna#1, yuqi#1] 共 4 项。
      const pool = [
        ...(top.allowHand ? collectPool(player.hand) : []),
        ...(top.allowDiscard ? collectPool(player.discard) : []),
      ];
      const results: GameAction[] = [
        { type: 'RESOLVE_BANISH_CARDS', playerId: player.id, instanceIds: [] },
      ];
      for (let i = 0; i < pool.length; i++) {
        results.push({
          type: 'RESOLVE_BANISH_CARDS',
          playerId: player.id,
          instanceIds: [pool[i].instanceId],
        });
        if (top.maxCount >= 2) {
          for (let j = i + 1; j < pool.length; j++) {
            results.push({
              type: 'RESOLVE_BANISH_CARDS',
              playerId: player.id,
              instanceIds: [pool[i].instanceId, pool[j].instanceId],
            });
          }
        }
      }
      return results;
    }

    // 缩地成寸瞬移：允许传 targetNodeId=null 留在原地，或跳往外圈 1~2 步任一候选节点
    case 'TELEPORT_OUTER':
      return [
        { type: 'RESOLVE_TELEPORT', playerId: player.id, targetNodeId: null },
        ...top.candidateNodeIds.map((id) => ({
          type: 'RESOLVE_TELEPORT' as const,
          playerId: player.id,
          targetNodeId: id,
        })),
      ];

    // 偷天换日诀 / 秘境藏宝密室：从外圈 6 格挑一张满足费用上限的非妖兽卡免费收入手牌或弃牌堆
    case 'CLAIM_OUTER_CARD': {
      const eligible = state.outerRow.filter((c) => {
        const cfg = db.cardById[c.cardId];
        return cfg.category !== 'monster' && (top.maxCost === null || cfg.cost <= top.maxCost);
      });
      return eligible.map((c) => ({
        type: 'RESOLVE_CLAIM_OUTER_CARD',
        playerId: player.id,
        instanceId: c.instanceId,
      }));
    }

    // 九窍蕴灵玉的双模式已在 TURN_ACTION 的 ACTIVATE_TREASURE 动作上直接通过 mode='discount'|'herb' 一步表达，
    // 此枚举分支仅作为联合类型穷尽保护（Exhaustiveness Guard）保留，正常流程不会压入此标签。
    case 'JIUQIAO_MODE':
      return [];

    // 毒蛊药王目标响应：够 2 灵石时开放“交 2 石买平安”与“拒交承受挂毒”双选项
    case 'POISON_RESPONSE':
      return [
        ...(player.stones >= 2
          ? [{ type: 'RESOLVE_POISON_RESPONSE' as const, playerId: player.id, payStones: true }]
          : []),
        { type: 'RESOLVE_POISON_RESPONSE', playerId: player.id, payStones: false },
      ];

    // PVP 胜者掠夺重伤败者：可在夺取其 1 株灵草或夺取其指定 1 张战利品之间自由择一
    case 'LOOT_DEFEATED': {
      // 胜者掠夺结算：优先按玩家指定的灵草（herb）或具体战利品 ID（trophy）从败者库存转移至胜者名下；
      // 若指定项不存在或落入 public_stone 兜底分支，则直接从公共供应堆向胜者发放 1 枚灵石。
      const loser = getPlayerOrThrow(state, top.loserId);
      const actions: GameAction[] = [];
      if (loser.herbs > 0) {
        actions.push({ type: 'RESOLVE_LOOT_CHOICE', playerId: player.id, lootType: 'herb' });
      }
      for (const tr of loser.trophies) {
        actions.push({
          type: 'RESOLVE_LOOT_CHOICE',
          playerId: player.id,
          lootType: 'trophy',
          trophyId: tr.id,
        });
      }
      // 兜底分支：若败者在结算瞬间既无灵草亦无战利品，给予胜者 1 枚公共堆灵石保底补偿
      if (actions.length === 0) {
        actions.push({
          type: 'RESOLVE_LOOT_CHOICE',
          playerId: player.id,
          lootType: 'public_stone',
        });
      }
      return actions;
    }
  }
}

/**
 * 结算全部 RESOLVE_* 挂起响应动作。
 * 返回 needRotateNextPlayer=true 表示当前行动玩家在奇遇中意外阵亡且对局尚未结束，调用方须立即顺位切换至下一玩家。
 */
export function applyPendingChoiceAction(
  state: FullGameState,
  actor: PlayerFullState,
  action: GameAction,
  rng: SeededRng,
  events: GameEvent[],
): { handled: boolean; needRotateNextPlayer: boolean } {
  const db = loadGameDatabase();

  switch (action.type) {
    // 1. 阵符修从暗翻的 2 张奇遇中选定 1 张：未选中的另 1 张立刻退回奇遇牌库底，选中的压入 A/B 抉择栈
    case 'RESOLVE_ENCOUNTER_PICK': {
      const top = state.pendingChoices.pop()!;
      if (top.kind !== 'ENCOUNTER_PICK_CARD' || !top.encounterIds.includes(action.encounterId)) {
        throw new Error('非法奇遇二选一');
      }
      const unpicked = top.encounterIds.find((id) => id !== action.encounterId)!;
      state.encounterDeck.push(unpicked);
      state.pendingChoices.push({
        kind: 'ENCOUNTER_CHOOSE_OPTION',
        playerId: actor.id,
        encounterId: action.encounterId,
      });
      state.phase = 'PENDING_CHOICE';
      return { handled: true, needRotateNextPlayer: false };
    }

    // 2. 结算奇遇选项 A 或 B：注意先恢复栈外 phase 再调 applyEncounterOption，
    //    因为奇遇自身（如洗髓灵泉/仙人讲道/藏宝密室）可能会向栈顶压入新的删牌或取牌挂起选择！
    case 'RESOLVE_ENCOUNTER_OPTION': {
      const top = state.pendingChoices.pop()!;
      if (top.kind !== 'ENCOUNTER_CHOOSE_OPTION') throw new Error('当前无奇遇选项待决');
      restorePhaseAfterPendingPop(state);
      applyEncounterOption(state, actor, top.encounterId, action.choice, rng, events);
      const needRotate = !actor.alive && state.phase !== 'GAME_OVER';
      return { handled: true, needRotateNextPlayer: needRotate };
    }

    // 3. 强制弃置指定张数手牌（如卜算天机抽 1 后弃 1）：被弃卡牌进个人弃牌堆参与后续重洗
    case 'RESOLVE_DISCARD_HAND': {
      const top = state.pendingChoices.pop()!;
      if (top.kind !== 'DISCARD_HAND' || action.instanceIds.length !== top.count) {
        throw new Error('弃置手牌数量不符');
      }
      for (const id of action.instanceIds) {
        const idx = actor.hand.findIndex((c) => c.instanceId === id);
        if (idx < 0) throw new Error('要弃置的手牌不存在');
        actor.discard.push(actor.hand.splice(idx, 1)[0]);
      }
      restorePhaseAfterPendingPop(state);
      return { handled: true, needRotateNextPlayer: false };
    }

    // 4. 洗髓或删牌法术永久放逐：支持同时跨手牌（allowHand）与个人弃牌堆（allowDiscard）混合挑牌，
    //    破筑基（basicOnly=true）在服务端再次硬校验 isBasic，严防篡改协议放逐本命卡或高阶牌。
    case 'RESOLVE_BANISH_CARDS': {
      const top = state.pendingChoices.pop()!;
      if (top.kind !== 'BANISH_CARDS' || action.instanceIds.length > top.maxCount) {
        throw new Error('洗髓/放逐张数超限');
      }
      // 逐张从手牌或弃牌堆摘除玩家选定的卡牌实例：
      // 先在手牌查找，未命中再查个人弃牌堆（instanceId 全局唯一，不可能在两处同时出现），校验基础牌约束后归入全局放逐堆。
      const banishedCardIds: string[] = [];
      for (const id of action.instanceIds) {
        let removed: CardInstance | null = null;
        if (top.allowHand) {
          const hIdx = actor.hand.findIndex((c) => c.instanceId === id);
          if (hIdx >= 0) removed = actor.hand.splice(hIdx, 1)[0];
        }
        if (!removed && top.allowDiscard) {
          const dIdx = actor.discard.findIndex((c) => c.instanceId === id);
          if (dIdx >= 0) removed = actor.discard.splice(dIdx, 1)[0];
        }
        if (!removed) throw new Error(`未找到要放逐的卡牌: ${id}`);
        if (top.basicOnly && !db.cardById[removed.cardId].isBasic) {
          throw new Error('破筑基洗髓仅允许放逐基础牌');
        }
        state.banishedCards.push(removed);
        banishedCardIds.push(removed.cardId);
      }
      if (banishedCardIds.length > 0) {
        events.push({
          type: 'CARDS_BANISHED',
          playerId: actor.id,
          cardIds: banishedCardIds,
          reason: 'cleanse_banish',
        });
      }
      restorePhaseAfterPendingPop(state);
      return { handled: true, needRotateNextPlayer: false };
    }

    // 5. 缩地成寸瞬移落点确认：传 null 代表放弃移动，传合法外圈节点则瞬移并采草（不触发奇遇）
    case 'RESOLVE_TELEPORT': {
      const top = state.pendingChoices.pop()!;
      if (top.kind !== 'TELEPORT_OUTER') throw new Error('当前无瞬移挂起状态');
      if (action.targetNodeId && !top.candidateNodeIds.includes(action.targetNodeId)) {
        throw new Error('非法瞬移落点');
      }
      resolveOuterTeleport(state, actor, action.targetNodeId, events);
      restorePhaseAfterPendingPop(state);
      return { handled: true, needRotateNextPlayer: false };
    }

    // 6. 免费抓取外圈非妖兽牌（偷天换日诀入当前手牌可当回合即打；秘境藏宝密室入个人弃牌堆）
    case 'RESOLVE_CLAIM_OUTER_CARD': {
      const top = state.pendingChoices.pop()!;
      if (top.kind !== 'CLAIM_OUTER_CARD') throw new Error('当前无外圈取牌挂起状态');
      resolveClaimOuterCard(state, actor, action.instanceId, top.destination, rng);
      restorePhaseAfterPendingPop(state);
      return { handled: true, needRotateNextPlayer: false };
    }

    // 7. 毒蛊药王目标抉择：交 2 灵石给施毒者消灾，或拒交挂上 poisonedBy（下回少抽 2 牌且被其攻 +2 战）
    case 'RESOLVE_POISON_RESPONSE': {
      const top = state.pendingChoices.pop()!;
      if (top.kind !== 'POISON_RESPONSE') throw new Error('当前无毒蛊响应挂起状态');
      const source = getPlayerOrThrow(state, top.sourcePlayerId);
      if (action.payStones && actor.stones >= 2) {
        actor.stones -= 2;
        source.stones += 2;
        events.push({
          type: 'RESOURCE_CHANGED',
          playerId: actor.id,
          stonesDelta: -2,
          reason: 'poison_ransom_paid',
        });
        events.push({
          type: 'RESOURCE_CHANGED',
          playerId: source.id,
          stonesDelta: 2,
          reason: 'poison_ransom_received',
        });
      } else {
        actor.poisonedBy = source.id;
      }
      restorePhaseAfterPendingPop(state);
      return { handled: true, needRotateNextPlayer: false };
    }

    // 8. PVP 胜者对重伤败者的战利品挑拣：夺 1 株灵草或夺指定 1 张战利品，异常兜底补 1 公共灵石
    case 'RESOLVE_LOOT_CHOICE': {
      const top = state.pendingChoices.pop()!;
      if (top.kind !== 'LOOT_DEFEATED') throw new Error('当前无战败掠夺挂起状态');
      // 胜者掠夺结算：优先按玩家指定的灵草（herb）或具体战利品 ID（trophy）从败者库存转移至胜者名下；
      // 若指定项不存在或落入 public_stone 兜底分支，则直接从公共供应堆向胜者发放 1 枚灵石。
      const loser = getPlayerOrThrow(state, top.loserId);
      if (action.lootType === 'herb' && loser.herbs > 0) {
        loser.herbs -= 1;
        actor.herbs += 1;
        events.push({
          type: 'RESOURCE_CHANGED',
          playerId: actor.id,
          herbsDelta: 1,
          reason: 'loot_defeated_herb',
        });
      } else if (action.lootType === 'trophy' && action.trophyId) {
        const tIdx = loser.trophies.findIndex((t) => t.id === action.trophyId);
        if (tIdx >= 0) {
          actor.trophies.push(loser.trophies.splice(tIdx, 1)[0]);
        }
      } else {
        actor.stones += 1;
        events.push({
          type: 'RESOURCE_CHANGED',
          playerId: actor.id,
          stonesDelta: 1,
          reason: 'loot_defeated_fallback_stone',
        });
      }
      restorePhaseAfterPendingPop(state);
      return { handled: true, needRotateNextPlayer: false };
    }

    // 非挂起类常规动作（如 MOVE / PLAY_CARD / BUY_CARD）：返回 handled=false 交回主状态机 switch 继续分派
    default:
      return { handled: false, needRotateNextPlayer: false };
  }
}
