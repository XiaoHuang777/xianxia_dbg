// 大荒奇遇事件牌堆翻取与 A/B 双分支检定结算器（src/engine/effects/encounter-effects.ts）。
// 设计优势：奇遇效果本身采用纯数据驱动原子结构（EncounterOutcome：qi/mana/stones/herbs/draw/daoBaseDelta/virtualTrophy 等），
// 因此后续在 data/expansions/ 中扩充任意数量的新奇遇事件 JSON，均无需修改本文件一行代码即可自动支持！

// 奇遇原子字段扩展契约（供后续新增奇遇 JSON 对照）：
// - fallbackQiIfNoStone：无灵石支付选项 A 时的保底灵力补偿；
// - minDaoBase：探险受挫扣减道基时的最低血线保护（设为 1 可避免残血直接意外致死）；
// - virtualTrophy：发放不占实体妖兽牌库的虚拟战利品（sourceInstanceId 恒置 null）。
import { loadGameDatabase } from '../../data/loader';
import type { GameEvent } from '../../shared/events';
import type { EncounterOutcome, FullGameState, PlayerFullState } from '../../shared/types';
import type { SeededRng } from '../core/rng';
import {
  checkLastSurvivorVictory,
  cleanupEliminatedPlayerArtifacts,
  drawCardsForPlayer,
  promoteFreeSmallRealm,
} from '../core/state-utils';
import { pushBanishChoiceIfAvailable, pushPendingChoice } from './registry';

/**
 * 触发大荒奇遇格停留翻牌。
 * 隐含契约：
 * 1. 当奇遇牌库剩余 <2 张时自动把当前不在顶部的其余奇遇重洗补齐，确保阵符修永远有 2 张可挑；
 * 2. 阵符修（zhen Lv1+）暗翻 2 张压入 ENCOUNTER_PICK_CARD，未选中的那 1 张在点选后置于牌库底。
 */
export function triggerEncounterAtNode(
  state: FullGameState,
  player: PlayerFullState,
  rng: SeededRng,
): void {
  const db = loadGameDatabase();
  if (state.encounterDeck.length < 2) {
    const allIds = db.encounters.map((e) => e.id);
    const remaining = new Set(state.encounterDeck);
    const recycled = rng.shuffle(allIds.filter((id) => !remaining.has(id)));
    state.encounterDeck.push(...recycled);
  }

  if (player.lineageId === 'zhen' && state.encounterDeck.length >= 2) {
    const first = state.encounterDeck.shift()!;
    const second = state.encounterDeck.shift()!;
    pushPendingChoice(state, {
      kind: 'ENCOUNTER_PICK_CARD',
      playerId: player.id,
      encounterIds: [first, second],
    });
  } else {
    const picked = state.encounterDeck.shift()!;
    pushPendingChoice(state, {
      kind: 'ENCOUNTER_CHOOSE_OPTION',
      playerId: player.id,
      encounterId: picked,
    });
  }
}

/**
 * 结算奇遇卡选项 A（稳健无风险）或选项 B（付费或 2D6 检定搏高回报）的原子结果。
 * 关键边界条款：
 * - enc_14（受伤灵兽托孤）选项 A 配有 fallbackQiIfNoStone=1：无石时不报错阻断，平滑降级为 +1 灵力安慰奖；
 * - 奇遇探险若扣减道基至 <=0 导致陨落，按规则 7 非玩家击杀条款，将死者灵石与灵草掉落在原地外圈格供后人拾取。
 */
export function applyEncounterOption(
  state: FullGameState,
  player: PlayerFullState,
  encounterId: string,
  choice: 'A' | 'B',
  rng: SeededRng,
  events: GameEvent[],
): void {
  const db = loadGameDatabase();
  const enc = db.encounterById[encounterId];
  const opt = choice === 'A' ? enc.optionA : enc.optionB;

  // 前置灵石门槛核验与受伤灵兽托孤（enc_14）无石降级特殊分支：
  // 若玩家身无分文（stones < costStones）且选项声明了 fallbackQiIfNoStone，不抛异常卡死，而是发放 +1 灵力安慰奖并将奇遇卡归回牌库底
  if (opt.costStones > 0 && player.stones < opt.costStones) {
    if (opt.success.fallbackQiIfNoStone) {
      player.qi += opt.success.fallbackQiIfNoStone;
      // 所有大荒奇遇结算完毕后统一放回 state.encounterDeck 队列尾部循环复用，并压入带双骰点数明细的 ENCOUNTER_RESOLVED 视觉事件
  state.encounterDeck.push(encounterId);
      events.push({
        type: 'ENCOUNTER_RESOLVED',
        playerId: player.id,
        encounterId,
        choice,
        rolledDice: null,
        succeeded: true,
      });
      return;
    }
    throw new Error('灵石不足以支付奇遇选项费用');
  }

  if (opt.costStones > 0) {
    player.stones -= opt.costStones;
  }

  // 检定分支裁决：若配置了 rollTarget（如 2D6 >= 7 / 8 / 9），消耗一次确定性 PRNG 投出双骰比对目标值；
  // 若 rollTarget === null（如稳健选项 A 或纯灵石买断交易 B），则不推进 RNG 直接判定为成功（succeeded=true）。
  let rolledDice: [number, number] | null = null;
  let succeeded = true;
  if (opt.rollTarget !== null) {
    rolledDice = rng.roll2D6();
    succeeded = rolledDice[0] + rolledDice[1] >= opt.rollTarget;
  }

  // 原子资源与状态变更结算：
  // 注意 enc_02/07/09 等奇遇探险失败扣减道基时配有 minDaoBase=1 保底锁，防止 1 血残血修士因翻到奇遇当场意外暴毙；
  // 而无保底锁的高危奇遇若将道基扣至 <= 0，将在下方触发非玩家击杀陨落（遗产掉落在原地外圈格）。
  const outcome: EncounterOutcome = succeeded ? opt.success : (opt.failure ?? {});
  if (outcome.qi) player.qi += outcome.qi;
  if (outcome.mana) player.mana += outcome.mana;
  if (outcome.stones) player.stones = Math.max(0, player.stones + outcome.stones);
  if (outcome.herbs) player.herbs = Math.max(0, player.herbs + outcome.herbs);
  if (outcome.daoBaseDelta) {
    const floor = outcome.minDaoBase ?? 0;
    player.daoBase = Math.min(3, Math.max(floor, player.daoBase + outcome.daoBaseDelta));
  }
  if (outcome.draw) {
    drawCardsForPlayer(player, outcome.draw, rng, events);
  }
  if (outcome.freeSmallRealmUp) {
    promoteFreeSmallRealm(player, events);
  }
  // 虚拟战利品显式标记 sourceInstanceId=null，升级消耗时直接销毁而不混入中央外圈弃牌堆
  if (outcome.virtualTrophy) {
    player.trophies.push({
      id: `virt_${encounterId}_${state.round}_${player.trophies.length}`,
      cardId: encounterId,
      sourceInstanceId: null,
      exp: outcome.virtualTrophy.exp,
      materials: [...outcome.virtualTrophy.materials],
    });
  }
  if (outcome.disablePvpAttackThisTurn) {
    player.turnFlags.disablePvpAttack = true;
  }
  // 所有大荒奇遇结算完毕后统一放回 state.encounterDeck 队列尾部循环复用，并压入带双骰点数明细的 ENCOUNTER_RESOLVED 视觉事件
  state.encounterDeck.push(encounterId);

  events.push({
    type: 'ENCOUNTER_RESOLVED',
    playerId: player.id,
    encounterId,
    choice,
    rolledDice,
    succeeded,
  });

  // 先执行致死判定：若玩家道基归零陨落，绝不向 pendingChoices 压入属于死者的删牌/取牌挂起项（防 LIFO 优先权死锁在死人身上），
  // 并将死者灵石/灵草掉落原地格、实体妖兽战利品归还外圈弃牌堆。
  if (player.daoBase <= 0) {
    player.alive = false;
    state.pendingChoices = state.pendingChoices.filter((c) => {
      const ownerId = c.kind === 'LOOT_DEFEATED' ? c.winnerId : c.playerId;
      return ownerId !== player.id;
    });
    const drop = state.groundDrops[player.nodeId] ?? { stones: 0, herbs: 0 };
    state.groundDrops[player.nodeId] = {
      stones: drop.stones + player.stones,
      herbs: drop.herbs + player.herbs,
    };
    player.stones = 0;
    player.herbs = 0;
    cleanupEliminatedPlayerArtifacts(state, player);
    events.push({ type: 'PLAYER_ELIMINATED', playerId: player.id, killerId: null });
    checkLastSurvivorVictory(state, events);
    return;
  }

  if (outcome.banishMax) {
    pushBanishChoiceIfAvailable(state, player, outcome.banishMax, false, true, true);
  }
  if (outcome.freeOuterCardToDiscard) {
    const hasNonMonster = state.outerRow.some((c) => db.cardById[c.cardId].category !== 'monster');
    if (hasNonMonster) {
      pushPendingChoice(state, {
        kind: 'CLAIM_OUTER_CARD',
        playerId: player.id,
        maxCost: null,
        destination: 'discard',
      });
    }
  }
}
