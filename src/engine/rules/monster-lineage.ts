// 外圈斩妖、战利品最小满足子集匹配、6 大流派双分支转职及主动神通模块（规则 4）。
// 核心算法：精确计算满足经验与材料需求且不可再删减的极小战利品子集（Minimal Satisfying Subsets），
// 升级消耗时实体妖兽牌归入中央外圈弃牌堆循环，奇遇虚拟战利品直接销毁。

import { loadGameDatabase } from '../../data/loader';
import type { GameAction } from '../../shared/actions';
import type { GameEvent } from '../../shared/events';
import type {
  CardInstance,
  FullGameState,
  LineageBranch,
  LineageTierConfig,
  PlayerFullState,
  TrophyItem,
  TrophyMaterial,
} from '../../shared/types';
import { pushBanishChoiceIfAvailable, pushPendingChoice } from '../effects';
import { getOuterDistance } from './map-logic';
import { SeededRng } from '../core/rng';
import { drawCardsForPlayer, replaceCentralRowSlot } from '../core/state-utils';

/**
 * 计算玩家斩杀指定外圈妖兽所需的实际法力（支持九天劫数进阶词条 monsterCostBonus 修正）。
 * 剑修《太白剑诀》核心优势：Lv1 起每回合首次斩杀原始费用 >=4 法力的大妖（如木灵树妖/玄铁剑傀/烈焰虎/蛟龙皇）
 * 或首次发起主动 PVP 攻击时，共享一次 -1 法力减免（通过 turnFlags.jianDiscountUsed 互斥消费）。
 */
export function getMonsterManaCost(
  player: PlayerFullState,
  monsterCardId: string,
  state?: FullGameState,
): number {
  const db = loadGameDatabase();
  const baseCost =
    db.cardById[monsterCardId].cost + (state?.challengeModifiers?.monsterCostBonus ?? 0);
  if (
    player.lineageId === 'jian' &&
    !player.turnFlags.jianDiscountUsed &&
    db.cardById[monsterCardId].cost >= 4
  ) {
    return Math.max(1, baseCost - 1);
  }
  return baseCost;
}

/**
 * 发放击杀外圈妖兽的即时奖励与战利品，并立即补齐外圈 6 格牌列（规则 4）。
 * 结算顺序契约：
 * 1. 递增本回合斩妖计数 slainMonsterCount（供后续打出斩妖剑气结算额外灵石）并置位 hasSlainOrAttacked；
 * 2. 立即发放妖兽牌面灵石（剑修 Lv2+ 额外 +1 石）与灵草；
 * 3. 将该妖兽实体牌转化为玩家面前的战利品（保留 sourceInstanceId，待升级功法消耗时再归入外圈弃牌堆）；
 * 4. 触发妖兽亡语抽牌或弃牌堆精简删牌（如赤铜傀儡允许放逐弃牌堆 1 张废牌），最后将外圈展示列补回 6 张。
 */
export function resolveMonsterKill(
  state: FullGameState,
  player: PlayerFullState,
  monsterInstance: CardInstance,
  manaPaid: number,
  slotIndex: number,
  rng: SeededRng,
  events: GameEvent[],
): void {
  const db = loadGameDatabase();
  const cfg = db.cardById[monsterInstance.cardId];
  const m = cfg.monster!;

  player.turnFlags.slainMonsterCount += 1;
  player.turnFlags.hasSlainOrAttacked = true;

  let stonesGain = m.rewardStones;
  // 剑修 Lv2+ 被动：每次斩妖额外 +1 灵石
  if (player.lineageId === 'jian' && player.lineageLevel >= 2) {
    stonesGain += 1;
  }
  player.stones += stonesGain;
  player.herbs += m.rewardHerbs;

  player.trophies.push({
    id: `trophy_${monsterInstance.instanceId}`,
    cardId: monsterInstance.cardId,
    sourceInstanceId: monsterInstance.instanceId,
    exp: m.trophyExp,
    materials: [...m.trophyMaterials],
  });

  // 原位槽位补牌：新翻出的大荒牌直接填入刚刚被斩杀妖兽所在的 slotIndex，其余 5 张牌不发生左移
  replaceCentralRowSlot(state, state.outerDeck, state.outerDiscard, state.outerRow, slotIndex, rng);

  // 发射斩妖事件：将经流派被动修正后的实得灵石 `stonesGain`（例如剑修 Lv2+ 额外 +1 灵石后由 2 变 3）与实得灵草一并写入载荷，
  // 确保表现层战报与棋盘飘字展示的战利数值与玩家资源球实际入账分毫不差，无需表现层二次重复推导剑修等级加成。
  events.push({
    type: 'MONSTER_SLAIN',
    playerId: player.id,
    monsterCardId: monsterInstance.cardId,
    manaPaid,
    stonesGained: stonesGain,
    herbsGained: m.rewardHerbs,
  });

  if (m.rewardDraw > 0) {
    drawCardsForPlayer(player, m.rewardDraw, rng, events);
  }
  if (m.rewardBanishDiscard > 0) {
    pushBanishChoiceIfAvailable(state, player, m.rewardBanishDiscard, false, false, true);
  }
}

/**
 * 检验一组候选战利品是否满足目标功法层级的经验总和与多重材料图标需求。
 * 数据样例：千年蛟龙皇单张含 2经+[玄铁,妖丹,灵蕴]，配合 1 张木灵树妖 2经+[灵蕴] -> 合计 4经+[玄铁,妖丹,2灵蕴]，
 * 可同时满足九转丹圣（4经+2灵蕴）或御剑谪仙（4经+玄铁+灵蕴）。
 */
function doesSubsetSatisfyTier(subset: TrophyItem[], tier: LineageTierConfig): boolean {
  const totalExp = subset.reduce((sum, t) => sum + t.exp, 0);
  if (totalExp < tier.reqExp) return false;

  const pool: Record<TrophyMaterial, number> = { xuantie: 0, yaodan: 0, lingyun: 0 };
  for (const item of subset) {
    for (const mat of item.materials) {
      pool[mat] += 1;
    }
  }
  for (const req of tier.reqMaterials) {
    if (pool[req] <= 0) return false;
    pool[req] -= 1;
  }
  return true;
}

/**
 * 找出玩家当前战利品匣中所有满足目标等级需求的“极小满足子集”（规则 4）。
 * 算法原理：按位掩码从小到大枚举子集（最多截取前 14 张防指数爆炸，正常对局玩家战利品一般为 1~4 张），
 * 若当前掩码 mask 包含了已收录的某个合法真子集 sub（即 (mask & sub) === sub），则说明 mask 带有多余战利品，直接剪枝跳过。
 * 示例：3 张 [1经+玄铁] 升 Lv2（需 2经+1玄铁）-> 输出两两组合 [0,1], [0,2], [1,2]，排除冗余的 [0,1,2]。
 */
export function findMinimalTrophySubsets(
  trophies: TrophyItem[],
  tier: LineageTierConfig,
): string[][] {
  const n = trophies.length;
  if (n === 0) return [];

  // 位掩码子集枚举与极小性剪枝（Bitmask Minimal Subset Pruning）：
  // 设当前战利品数为 n（上限截断 14，2^14 = 16384 次轻量位运算耗时 < 0.2ms），掩码 mask 的二进制第 i 位为 1 代表选中 trophies[i]；
  // 由于 mask 按整数 1 -> 2^n-1 升序遍历（任何真子集 sub 必然满足整数值 sub < mask，即真子集一定比超集先被访问），
  // 因此只需检查已收录的 validMasks 中是否存在 `(mask & sub) === sub`，即可 100% 剔除一切包含多余战利品的非极小组合！
  const validMasks: number[] = [];
  const limit = 1 << Math.min(n, 14);
  for (let mask = 1; mask < limit; mask++) {
    // 若已存在某个真子集满足条件，则当前超集必非极小满足子集，直接剪枝
    if (validMasks.some((sub) => (mask & sub) === sub)) {
      continue;
    }
    const subset: TrophyItem[] = [];
    for (let i = 0; i < Math.min(n, 14); i++) {
      if ((mask & (1 << i)) !== 0) {
        subset.push(trophies[i]);
      }
    }
    if (doesSubsetSatisfyTier(subset, tier)) {
      validMasks.push(mask);
    }
  }

  // 逐位解码保留下来的极小满足位掩码，还原为对应的战利品唯一 ID 数组列表（每一组代表一种不浪费材料的合法升级配方）
  return validMasks.map((mask) => {
    const ids: string[] = [];
    for (let i = 0; i < Math.min(n, 14); i++) {
      if ((mask & (1 << i)) !== 0) {
        ids.push(trophies[i].id);
      }
    }
    return ids;
  });
}

/**
 * 枚举当前玩家可执行的流派功法晋升与 Lv3 双分支转职合法动作。
 * 分支不可逆契约：
 * - Lv1 -> Lv2 为唯一线性进阶（消耗 >=2 经验 + 1 指定核心材）；
 * - Lv2 -> Lv3 开放 'A' 与 'B' 两条永久互斥转职路线（消耗 >=4 经验 + 2 指定材），一旦转职本局不可洗点重选。
 */
export function getLegalLineageUpgradeActions(player: PlayerFullState): GameAction[] {
  const db = loadGameDatabase();
  const lin = db.lineageById[player.lineageId];
  const actions: GameAction[] = [];

  // 按玩家当前功法等级分流枚举升级配方：
  // - Lv1 -> Lv2：全流派统一验证 lin.lv2（2 点战利品经验 + 1 份本流派核心材料）；
  // - Lv2 -> Lv3：同时验证 'A' 与 'B' 两条终极分支（4 点经验 + 2 份对应材料），由玩家根据战局自主抉择杀伐路线或发育路线；
  // - 已达 Lv3 满级时直接返回空数组，不再提供升级动作。
  if (player.lineageLevel === 1) {
    for (const trophyIds of findMinimalTrophySubsets(player.trophies, lin.lv2)) {
      actions.push({
        type: 'UPGRADE_LINEAGE',
        playerId: player.id,
        targetLevel: 2,
        trophyIds,
      });
    }
  } else if (player.lineageLevel === 2) {
    for (const branch of ['A', 'B'] as LineageBranch[]) {
      const tier = branch === 'A' ? lin.lv3A : lin.lv3B;
      for (const trophyIds of findMinimalTrophySubsets(player.trophies, tier)) {
        actions.push({
          type: 'UPGRADE_LINEAGE',
          playerId: player.id,
          targetLevel: 3,
          branch,
          trophyIds,
        });
      }
    }
  }
  return actions;
}

/**
 * 执行流派功法晋升：消耗玩家选定的极小满足战利品子集，更新功法层级与永久分支。
 * 实体与虚拟战利品分流契约（规则 4 边界场景）：
 * - 正常斩杀外圈妖兽获得的战利品带有真实卡牌 sourceInstanceId，消耗后必须归入 state.outerDiscard 参与外圈重洗循环；
 * - 大荒奇遇（太古剑冢/妖王遗蜕/青莲灵露）奖励的虚拟战利品 sourceInstanceId 为 null，消耗后直接凭空销毁，严禁混入中央牌库。
 */
export function applyLineageUpgrade(
  state: FullGameState,
  player: PlayerFullState,
  targetLevel: 2 | 3,
  branch: LineageBranch | undefined,
  trophyIds: string[],
  events: GameEvent[],
): void {
  const idSet = new Set(trophyIds);
  const consumed = player.trophies.filter((t) => idSet.has(t.id));
  if (consumed.length !== trophyIds.length) {
    throw new Error('升级功法所选战利品不存在');
  }

  // 将被消耗的战利品从玩家面前移除：
  // 凡带有真实卡牌实例 ID（sourceInstanceId !== null）的实体妖兽卡，悉数回收至外圈中央弃牌堆供牌库耗尽重洗；
  // 凡来自奇遇的虚拟战利品（sourceInstanceId === null），在过滤移除后自然被 GC 回收，保持总实体牌 158 张恒定不变。
  player.trophies = player.trophies.filter((t) => !idSet.has(t.id));
  for (const item of consumed) {
    if (item.sourceInstanceId !== null) {
      state.outerDiscard.push({
        instanceId: item.sourceInstanceId,
        cardId: item.cardId,
      });
    }
  }

  player.lineageLevel = targetLevel;
  if (targetLevel === 3) {
    player.lineageBranch = branch ?? 'A';
  }

  events.push({
    type: 'LINEAGE_UPGRADED',
    playerId: player.id,
    level: targetLevel,
    branch: player.lineageBranch,
  });
}

/**
 * 枚举行动阶段流派专属主动神通动作（每回合共享 turnFlags.lineageSkillUsed 限发动 1 次）。
 * 覆盖四类主动神通：
 * 1. 九转丹圣（丹修 Lv3-A）：销毁 1 株灵草换取当回合 +4 灵力，或不满血时恢复 +1 道基；
 * 2. 毒蛊药王（丹修 Lv3-B）：身处外圈时销毁 1 株灵草对环形距离 <=2 格的外圈对手施放毒蛊；
 * 3. 魔修（Lv2 及以上）：献祭面前 1 张战利品换取当回合 +2 灵力；
 * 4. 破界巨灵（器修 Lv3-B）：身处外圈时将面前 1 件循环法宝卸入弃牌堆，直接秒杀外圈牌列 1 只 <=5 法力妖兽。
 */
export function getLegalLineageSkillActions(
  state: FullGameState,
  player: PlayerFullState,
): GameAction[] {
  if (player.turnFlags.lineageSkillUsed) return [];
  const db = loadGameDatabase();
  const actions: GameAction[] = [];

  // 九转丹圣（丹修 Lv3-A）：烧 1 灵草换 +4 灵力或 +1 道基
  if (player.lineageId === 'dan' && player.lineageLevel === 3 && player.lineageBranch === 'A') {
    if (player.herbs >= 1) {
      actions.push({ type: 'USE_LINEAGE_SKILL', playerId: player.id, subAction: 'dan_qi' });
      if (player.daoBase < 3) {
        actions.push({ type: 'USE_LINEAGE_SKILL', playerId: player.id, subAction: 'dan_heal' });
      }
    }
  }

  // 毒蛊药王（丹修 Lv3-B）：外圈耗 1 灵草毒 <=2 格对手
  if (
    player.lineageId === 'dan' &&
    player.lineageLevel === 3 &&
    player.lineageBranch === 'B' &&
    player.herbs >= 1 &&
    db.mapById[player.nodeId].ring === 'outer'
  ) {
    for (const other of state.players) {
      if (!other.alive || other.id === player.id) continue;
      if (getOuterDistance(player.nodeId, other.nodeId) <= 2) {
        actions.push({
          type: 'USE_LINEAGE_SKILL',
          playerId: player.id,
          subAction: 'dan_poison',
          targetPlayerId: other.id,
        });
      }
    }
  }

  // 魔修 Lv2+：献祭 1 张战利品换 +2 灵力
  if (player.lineageId === 'mo' && player.lineageLevel >= 2) {
    for (const tr of player.trophies) {
      actions.push({
        type: 'USE_LINEAGE_SKILL',
        playerId: player.id,
        subAction: 'mo_sacrifice',
        trophyId: tr.id,
      });
    }
  }

  // 破界巨灵（器修 Lv3-B）：在外圈弃置 1 件场上循环法宝秒杀 <=5 法力外圈妖兽
  if (
    player.lineageId === 'qi' &&
    player.lineageLevel === 3 &&
    player.lineageBranch === 'B' &&
    db.mapById[player.nodeId].ring === 'outer'
  ) {
    const cycleTreasures = player.treasures.filter(
      (t) => db.cardById[t.cardId].treasure?.lifecycle === 'cycle',
    );
    const eligibleMonsters = state.outerRow.filter((c) => {
      const cfg = db.cardById[c.cardId];
      return cfg.category === 'monster' && cfg.cost <= 5;
    });
    for (const eq of cycleTreasures) {
      for (const mon of eligibleMonsters) {
        actions.push({
          type: 'USE_LINEAGE_SKILL',
          playerId: player.id,
          subAction: 'qi_slay',
          treasureInstanceId: eq.instanceId,
          monsterInstanceId: mon.instanceId,
        });
      }
    }
  }

  return actions;
}

/**
 * 执行流派主动神通（每回合限 1 次）。
 * 各分支副作用契约：
 * - dan_qi / dan_heal：即时消耗 1 灵草换 4 灵力或回 1 道基（上限 3）；
 * - dan_poison：若目标灵石 >=2 则压入 POISON_RESPONSE 由目标决定是否交 2 石买平安，若目标 <2 石则免询问直接挂毒；
 * - mo_sacrifice：实体妖兽战利品献祭后仍须归还至中央外圈弃牌堆，防止外圈妖兽牌越打越少；
 * - qi_slay：循环法宝弃入个人弃牌堆，直接触发完整斩妖领奖与补牌流程（manaPaid 记为 0）。
 */
export function applyLineageSkillAction(
  state: FullGameState,
  player: PlayerFullState,
  action: Extract<GameAction, { type: 'USE_LINEAGE_SKILL' }>,
  rng: SeededRng,
  events: GameEvent[],
): void {
  player.turnFlags.lineageSkillUsed = true;

  switch (action.subAction) {
    case 'dan_qi':
      player.herbs -= 1;
      player.qi += 4;
      break;
    case 'dan_heal':
      player.herbs -= 1;
      player.daoBase = Math.min(3, player.daoBase + 1);
      break;
    case 'dan_poison': {
      // 毒蛊药王（丹修 Lv3-B）远程施毒分流：
      // 若目标手头持有 >=2 枚灵石，必须挂起 POISON_RESPONSE 给予其“破财交 2 灵石给丹修买解药”的自救机会；
      // 若目标灵石 <2 付不起买路钱，则无需弹窗询问直接挂上 poisonedBy 毒标（令其下回合少抽 2 张牌且被该丹修攻击时丹修 +2 战力）。
      player.herbs -= 1;
      const target = state.players.find((p) => p.id === action.targetPlayerId)!;
      if (target.stones >= 2) {
        pushPendingChoice(state, {
          kind: 'POISON_RESPONSE',
          playerId: target.id,
          sourcePlayerId: player.id,
        });
      } else {
        target.poisonedBy = player.id;
      }
      break;
    }
    case 'mo_sacrifice': {
      const idx = player.trophies.findIndex((t) => t.id === action.trophyId);
      if (idx >= 0) {
        const [removed] = player.trophies.splice(idx, 1);
        if (removed.sourceInstanceId !== null) {
          state.outerDiscard.push({
            instanceId: removed.sourceInstanceId,
            cardId: removed.cardId,
          });
        }
        player.qi += 2;
      }
      break;
    }
    case 'qi_slay': {
      // 破界巨灵祭宝斩妖：不消耗法力（manaPaid=0），也不占用剑修法力减免标记，
      // 仅将所选循环法宝卸入个人弃牌堆，即可直接将外圈 <=5 费妖兽斩落马下并全额领取其战利品与掉落物。
      const tIdx = player.treasures.findIndex((t) => t.instanceId === action.treasureInstanceId);
      const mIdx = state.outerRow.findIndex((c) => c.instanceId === action.monsterInstanceId);
      if (tIdx < 0 || mIdx < 0) throw new Error('破界巨灵目标法宝或妖兽不存在');
      const [eq] = player.treasures.splice(tIdx, 1);
      player.discard.push({ instanceId: eq.instanceId, cardId: eq.cardId });
      const mon = state.outerRow[mIdx];
      resolveMonsterKill(state, player, mon, 0, mIdx, rng, events);
      break;
    }
  }
}
