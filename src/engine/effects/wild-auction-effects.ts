// 外圈大荒法术、万宝坊市稀有法术/上古秘术与外圈位移取宝辅助结算插件（src/engine/effects/wild-auction-effects.ts）。
// 职责：管理 data/core/cards/outer.json 与 auction.json 中全部高阶法术效果，
// 以及《缩地成寸》战术瞬移（resolveOuterTeleport）与《偷天换日诀》免费抓外圈牌（resolveClaimOuterCard）二次结算。
// 边界防套娃约束：
// - 缩地成寸瞬移落点即使踩中大荒奇遇格，也仅结算地面遗落物与灵草采集，绝不嵌套触发新奇遇（防止回合内无限连环位移）；
// - 偷天换日诀直接攫取的外圈非妖兽牌属于“秘术抓取”而非“灵力购买”，因此不会触发相邻修士的“跳过下一回合杀人夺宝”中断窗口。

import { loadGameDatabase } from '../../data/loader';
import type { GameEvent } from '../../shared/events';
import type { FullGameState, PlayerFullState } from '../../shared/types';
import type { SeededRng } from '../core/rng';
import {
  collectHerbFromMapNode,
  drawCardsForPlayer,
  promoteFreeSmallRealm,
  replaceCentralRowSlot,
} from '../core/state-utils';
import { getOuterTeleportTargets } from '../rules/map-logic';
import {
  pushBanishChoiceIfAvailable,
  pushPendingChoice,
  registerSpellEffects,
} from './registry';

let registered = false;

/** 幂等挂载外圈大荒与万宝坊市稀有法术包效果 */
export function installWildAndAuctionEffects(): void {
  if (registered) return;
  registered = true;

  registerSpellEffects({
    // --- 外圈大荒高倍率法术包（支撑中后期冲破结丹高灵力门槛、连斩大妖与灵活控草精简） ---
    out_tanmai: ({ player }) => {
      // 寻龙探脉术：提供 +1 灵力与 +2 永久灵石，是外圈备战万宝坊市竞拍的高效攒石手段
      player.qi += 1;
      player.stones += 2;
    },
    out_lieyang: ({ player }) => {
      // 烈阳真火诀：纯粹爆发 +3 法力，单卡即可支撑外圈主动向相邻修士发起 PVP 决斗（基础 3 法力）
      player.mana += 3;
    },
    out_wuqi: ({ player }) => {
      // 五气朝元功：稳定产出 +3 灵力，替代前期基础吐纳诀提升单抽灵力密度
      player.qi += 3;
    },
    out_suodi: ({ state, player, inInner, rng, events }) => {
      // 缩地成寸：身处外圈时可瞬移 1~2 步（可采落点灵草与遗物，但明确不触发大荒奇遇防套娃）
      player.qi += 2;
      drawCardsForPlayer(player, 1, rng, events);
      if (!inInner) {
        const targets = getOuterTeleportTargets(player.nodeId, 2);
        if (targets.length > 0) {
          pushPendingChoice(state, {
            kind: 'TELEPORT_OUTER',
            playerId: player.id,
            candidateNodeIds: targets,
          });
        }
      }
    },
    out_zhanyao: ({ player, events }) => {
      // 斩妖剑气（本回合全回合生效）：提供 +3 法力，对本回合已斩杀妖兽立即补发 1 灵石/只，
      // 并将 zhanyaoBonusActiveCount +1，使同回合后续每次斩妖均即时额外获赠 +1 灵石！
      player.mana += 3;
      const alreadySlain = player.turnFlags.slainMonsterCount;
      if (alreadySlain > 0) {
        player.stones += alreadySlain;
        events.push({
          type: 'RESOURCE_CHANGED',
          playerId: player.id,
          stonesDelta: alreadySlain,
          reason: 'zhanyao_retro_bonus',
        });
      }
      player.turnFlags.zhanyaoBonusActiveCount =
        (player.turnFlags.zhanyaoBonusActiveCount ?? 0) + 1;
    },
    out_tuotai: ({ state, player }) => {
      // 脱胎换骨诀：+3 灵力并可跨手牌/弃牌堆一次性放逐至多 2 张任意废牌
      player.qi += 3;
      pushBanishChoiceIfAvailable(state, player, 2, false, true, true);
    },
    out_wanjian: ({ player, rng, events }) => {
      // 万剑归宗：外圈顶级杀伐法术，提供 +5 法力并过 1 张牌，单卡足以独力斩杀 5 费千年蛟龙皇
      player.mana += 5;
      drawCardsForPlayer(player, 1, rng, events);
    },
    out_tuntian: ({ player }) => {
      // 吞天纳灵大法：单卡提供 +5 灵力，配合常驻法宝可在结丹后期单回合轻松跨过 10 灵力元婴引劫门槛
      player.qi += 5;
    },

    // --- 万宝坊市拍卖稀有法术与上古一次性秘术（拍得直接置于个人抽牌堆顶，下回合 100% 首抽上手） ---
    auc_lingmaitu: ({ player, rng, events }) => {
      // 九州灵脉图：+4 灵力、+1 永久灵石并过 1 张牌，全面回血经济与当回突破灵力
      player.qi += 4;
      player.stones += 1;
      drawCardsForPlayer(player, 1, rng, events);
    },
    auc_sanqing: ({ player, rng, events }) => {
      // 一气化三清：连抽 3 张牌并补 +3 灵力，精简过牌流卡组的终极运转核心
      drawCardsForPlayer(player, 3, rng, events);
      player.qi += 3;
    },
    auc_toutian: ({ state, player }) => {
      // 偷天换日诀：直接白拿外圈牌列 <=5 费非妖兽卡入手牌（因非 BUY_CARD 购买行为，不触发他人场外夺宝！）
      const db = loadGameDatabase();
      player.qi += 3;
      const eligible = state.outerRow.filter((c) => {
        const cfg = db.cardById[c.cardId];
        return cfg.category !== 'monster' && cfg.cost <= 5;
      });
      if (eligible.length > 0) {
        pushPendingChoice(state, {
          kind: 'CLAIM_OUTER_CARD',
          playerId: player.id,
          maxCost: 5,
          destination: 'hand',
        });
      }
    },
    auc_dameng: ({ player, events }) => {
      // 大梦千秋功：立即免费晋升 1 个非瓶颈小阶并永久放逐此牌（若异常在瓶颈阶触发未升阶则保护不放逐）
      const promoted = promoteFreeSmallRealm(player, events);
      return { banishPlayedCard: promoted };
    },
  });
}

/**
 * 结算缩地成寸外圈瞬移（1~2 步）。
 * 与常规移动阶段 MOVE 的三点核心区别：
 * 1. 允许玩家传 null 放弃位移（仅拿法术本身的 +2 灵力与抽 1 牌收益）；
 * 2. 属于瞬移跳跃而非逐格步行，因此不触发御剑谪仙的“中间格路过采草”；
 * 3. 可正常采集落点灵草与地面掉落遗物，但严格不触发落点的 encounter 大荒奇遇。
 */
export function resolveOuterTeleport(
  state: FullGameState,
  player: PlayerFullState,
  targetNodeId: string | null,
  events: GameEvent[],
): void {
  if (!targetNodeId) return;
  const fromNodeId = player.nodeId;
  player.nodeId = targetNodeId;
  events.push({
    type: 'PLAYER_MOVED',
    playerId: player.id,
    fromNodeId,
    toNodeId: targetNodeId,
    path: [fromNodeId, targetNodeId],
    isTeleport: true,
  });
  collectHerbFromMapNode(state, player, targetNodeId, events);
  const drop = state.groundDrops[targetNodeId];
  if (drop && (drop.stones > 0 || drop.herbs > 0)) {
    player.stones += drop.stones;
    player.herbs += drop.herbs;
    delete state.groundDrops[targetNodeId];
  }
}

/**
 * 结算免费拿取外圈牌列 1 张非妖兽卡（偷天换日诀 destination='hand' / 秘境藏宝密室 destination='discard'）。
 * 规则区分：此行为属于法术或奇遇直接抓取而非 BUY_CARD 购买，因此补齐外圈 6 格牌列后不触发场外杀人夺宝询问！
 */
export function resolveClaimOuterCard(
  state: FullGameState,
  player: PlayerFullState,
  instanceId: string | null,
  destination: 'hand' | 'discard',
  rng: SeededRng,
): void {
  if (!instanceId) return;
  const idx = state.outerRow.findIndex((c) => c.instanceId === instanceId);
  if (idx < 0) return;
  const claimed = state.outerRow[idx];
  if (destination === 'hand') {
    player.hand.push(claimed);
  } else {
    player.discard.push(claimed);
  }
  // 原位槽位补牌：新抽出的大荒牌直接填入原 idx 槽位，保持其余 5 张牌位置序列不变
  replaceCentralRowSlot(state, state.outerDeck, state.outerDiscard, state.outerRow, idx, rng);
}
