// 主动攻击、跨回合“跳过下一回合杀人夺宝”、PVP 2D6 决斗反应、平局仲裁与战败逃脱淘汰模块（src/engine/rules/combat-snatch.ts，规则 5–7）。
// 关键数值契约：战斗法宝在战中主动弃置/放逐时，其本场基础常驻战力保留并叠加主动爆发值
// （例如番天古印常驻+3，战中弃置额外+3，合计本场贡献+6）。
//
// PVP 决斗四阶段完整状态流转：
// 1. 发起阶段：外圈修士消耗法力向距离 <= 射程的外圈对手发起主动攻击，或在对手外圈购卡瞬间宣告“跳过自己下回合”发动场外夺宝；
// 2. 战中反应（COMBAT_REACTION）：由攻方先、守方后交替选择战中爆发手段（弃置/放逐面前战斗法宝、弃手牌中的《护体剑盾》或激发流派战技），直至双方连续宣告结印停手；
// 3. 掷骰裁决：双方各投 2D6（体修 Lv3-A 不灭武神单颗 <3 保底作 3）叠加流派战力、境界战力、留场法宝常驻加成与战中爆发值；
//    平局仲裁规则：主动攻击平局算守方守住（无伤退回）；杀人夺宝平局算原购卡者保牌成功（袭击者白跳过下回合，高风险强抑制无脑抢劫）；
// 4. 败者结算（COMBAT_DEFEAT_CHOICE）：夺宝战败仅交出刚买的那张卡；主动攻击战败则由败者二选一：
//    -【破财免灾】：向胜者交出 2 灵石（或等值灵草）退避至外圈空安全格，道基无损；
//    -【重伤跌境】：拒绝或无力破财时跌落 1 小阶（大境初阶保底不跌破大境，若已带重伤印记再遭重创则道基崩毁淘汰），并由胜者挑选战利品。
//
// v0.3.0 五大战斗与夺宝博弈深化契约（对应开发者拍板的全部战斗改动项）：
// 1. 【宗门遁令】开战前突围拦截（initiateCombatOrTokenWindow -> resolveEscapeTokenDecision）：
//    - 无论遭遇外圈邻格主动挑战（`active_attack`）还是买牌后被跳过下回合杀人夺宝（`snatch`），只要防守方 `escapeTokens >= 1`，
//      必先挂起 `COMBAT_TOKEN_ESCAPE` 询问防守方是否捏碎 1 枚遁令突围；
//    - 选择捏碎遁令时消耗 1 枚遁令并投掷 `1D6`：若点数 `>= 3`（66.7% 概率），或防守方场上装有《虚空挪移令》（`out_xukong`，100% 必成），
//      当场化解本次战斗并将防守方挪移至相邻外圈无人安全格（若为夺宝战，原买家新购卡牌安然落入其个人弃牌堆，而抢夺者已付出的 `skipNextTurn` 惩罚不予退还！）；
//    - 若投出 `1` 或 `2` 突围受阻，或防守方选择保留遁令迎战，则立即转入 `startPvpCombat` 翻开双方暗藏法宝并投出初始 2D6。
// 2. 【暗藏纳戒】开战亮剑（Concealed Combat Treasures）：
//    - 平时纯战斗攻防法宝装备入槽时 `revealed = false`（对手视角仅见 `'hidden_treasure'`），增加外圈敢不敢开抢的心理博弈；
//    - 一旦正式进入 `startPvpCombat`，攻守双方所有在场法宝立刻翻转 `revealed = true` 明牌公示，确保后续战力明细核算公开透明。
// 3. 【五维战力拆解同源接口】（computeCombatPowerBreakdown）：
//    - 将单方总战力精确拆解为 `{ lineageBase, realmBonus, diceSum, treasurePassive, specialMod, reactionBonus, total }`，
//      引擎胜负裁定与前端决斗卷轴 UI 共用此唯一纯函数，彻底消除体修防守+1、护道期防守-1、多宝天君法宝数加成或毒蛊+2 的漏算歧义。
// 4. 【破财逃脱中断元婴护道铁律】：
//    - 处于 `tribulationPending === true` 的结丹后期护道修士，只要因【宗门遁令突围】、【战败破财消灾（pay_escape）】、【宗门护身玉牌逃脱（in_yupai）】
//      或【重伤跌境退回宗门（heavy_injury）】发生位移或跌境，其 `tribulationPending` 立即置为 `false` 并退还 `+1` 株保底灵草！
//    - 全游戏唯独万宝镇教至宝【东皇残钟（auc_donghuang）】的原地无损免罚分支不产生位移、不中断问鼎护道！
// 5. v0.3.7 边界安全加固契约：
//    - 外圈满员防碰撞兜底：当外圈极其罕见地无空安全格可供宗门遁令挪移时，突围成功后保留原格免战而不写入 `undefined` 坐标；
//    - 战败退宗门（heavy_injury）回满遁令且重置 `innerStayTurns = 0`，保证被击退回宗门的修士重新享有完整的 3 回合安全闭关休整窗口；
//    - 同源主动挑战算费导出（`getAttackManaCost`）：统一聚合基础 3 法力、剑修首战 `-1 法力`、剑修诛仙剑狂固定 `2 法力` 与阵符修周天阵皇守方 `+2 法力`，供引擎、AI 与 UI 共享。
// 6. 决斗三级平局仲裁链与夺宝风险对称性（resolveCombatConclusion）：
//    - 第一级比双方最终 `total` 总战力：点数高者直接获胜；
//    - 第二级（总战力相同时）比双方当前 `realmIndex`（0..20 二十一阶刻度）：小阶境界更高者凭借深厚修为压制获胜；
//    - 第三级（总战力与小阶境界均相同时）：一律裁定**防守方稳守获胜**（常规遭遇战守方毫发无伤，杀人夺宝战原买家稳保新牌而抢夺者白白轮空下回合）；
//    - 这一“平局归守方”铁律从数学期望上抑制了低战力散修无脑赌骰子强抢他人重宝的混乱体验。
// 7. 道首悬赏追赶经济（Leader Bounty）计算公式：
//    - 每当决斗胜者的 `realmIndex` 严格低于败者时，系统从天道公共堆额外奖励胜者 `Math.min(3, loser.realmIndex - winner.realmIndex)` 枚悬赏灵石；
//    - 数据样例：练气后期（阶 2）剑修以弱胜强击败结丹前期（阶 6）领跑者 -> 阶差 `4` -> 封顶获颁 `+3` 枚悬赏灵石，驱动落后方联手阻击领跑道首！
// 8. 魔修血海魔尊（Lv3-A）嗜血晋升边界：
//    - 当血海魔尊作为决斗胜者迫使败者选择 `heavy_injury`（重伤扣道基跌境）时，仅在魔尊自身尚未抵达当前大境后期瓶颈（`realmIndex % 3 < 2`）时当场免费晋升 1 小阶，
//      严守“跨大境必须走正式灵草冲关”的底层数值防线。
// 5. 【道首悬赏】（天道落后追赶机制）：
//    - 在 `concludePvpCombat` 中，当低境界修士战胜小阶高于自己的领先者（`loser.realmIndex > winner.realmIndex`）时，
//      胜者额外获颁天道悬赏 `+Math.min(3, loser.realmIndex - winner.realmIndex)` 枚公共堆灵石，鼓励中游联合阻击领跑道首！

import { loadGameDatabase } from '../../data/loader';
import type { GameAction } from '../../shared/actions';
import type { GameEvent } from '../../shared/events';
import type { CardInstance, FullGameState, PlayerFullState } from '../../shared/types';
import { pushPendingChoice } from '../effects';
import { getOuterDistance, getUnoccupiedOuterNodeIds } from './map-logic';
import { SeededRng } from '../core/rng';
import {
  checkLastSurvivorVictory,
  cleanupEliminatedPlayerArtifacts,
  enforceTreasureCap,
  getPlayerLineageTier,
  promoteFreeSmallRealm,
} from '../core/state-utils';

/**
 * 计算玩家购买中央牌列非妖兽卡的实际灵力费用（兼容权威完整状态与前端 PlayerView 席位投影）。
 * 双重减费叠加规则：
 * - 阵符修《奇门天机策》Lv2+：每回合首次从中央牌列购牌灵力 -1；
 * - 器修《百炼天工典》Lv2+：购买任何法宝卡（category === 'treasure'）灵力 -1；
 * - 无论叠加多少减免，单次购卡最低实付保底为 1 点灵力（不存在 0 费白嫖中央牌列）。
 */
export function getBuyCardQiCost(
  player: Pick<PlayerFullState, 'lineageId' | 'lineageLevel' | 'turnFlags'>,
  cardId: string,
): number {
  const db = loadGameDatabase();
  const cfg = db.cardById[cardId];
  let cost = cfg.cost;
  if (
    player.lineageId === 'zhen' &&
    player.lineageLevel >= 2 &&
    !player.turnFlags.zhenFirstBuyUsed
  ) {
    cost -= 1;
  }
  if (
    player.lineageId === 'qi' &&
    player.lineageLevel >= 2 &&
    cfg.category === 'treasure'
  ) {
    cost -= 1;
  }
  return Math.max(1, cost);
}

/**
 * 计算外圈主动攻击指定目标所需的法力（规则 5 & 流派交叉修正）。
 * 修正优先级：
 * 1. 基础费用为 3 法力；
 * 2. 若攻方为诛仙剑狂（剑修 Lv3-A），基础攻击费永久锁定为 2 法力（不消耗每回首次减费名额）；
 * 3. 若攻方为 Lv1/Lv2 剑修且本回合尚未享受过大妖减费，则本次攻击减为 2 法力；
 * 4. 若守方为周天阵皇（阵符修 Lv3-A），护体大阵迫使任何主动进攻者额外多付 +2 法力（即 4~5 法力）。
 */
export function getActivePvpManaCost(
  attacker: Pick<PlayerFullState, 'lineageId' | 'lineageLevel' | 'lineageBranch' | 'turnFlags'>,
  defender: Pick<PlayerFullState, 'lineageId' | 'lineageLevel' | 'lineageBranch'>,
): number {
  let cost = 3;
  if (
    attacker.lineageId === 'jian' &&
    attacker.lineageLevel === 3 &&
    attacker.lineageBranch === 'A'
  ) {
    cost = 2;
  } else if (attacker.lineageId === 'jian' && !attacker.turnFlags.jianDiscountUsed) {
    cost = 2;
  }
  if (
    defender.lineageId === 'zhen' &&
    defender.lineageLevel === 3 &&
    defender.lineageBranch === 'A'
  ) {
    cost += 2;
  }
  return cost;
}

/**
 * 外圈购牌补列后，按顺时针席位顺序检索可发起“跳过下一回合杀人夺宝”的候选玩家队列（规则 5）。
 * 准入四要素：
 * 1. 必须存活（alive === true）；
 * 2. 当前未背负跳过标记（skipNextTurn === false，即一轮内至多抢一次，不可连环透支未来多回合）；
 * 3. 必须同样身处外圈（内圈修士与外圈完全空间隔离，getOuterDistance 返回 Infinity 自然过滤）；
 * 4. 外圈环形距离 <= 2 格（魔修 Lv3-B 诡道阴魔扩展至 <= 3 格）。
 */
export function findSnatchCandidates(
  state: FullGameState,
  buyer: PlayerFullState,
): string[] {
  const candidates: string[] = [];
  const total = state.players.length;
  for (let offset = 1; offset < total; offset++) {
    const idx = (buyer.seatIndex + offset) % total;
    const candidate = state.players[idx];
    if (!candidate.alive || candidate.skipNextTurn) continue;
    const maxDist =
      candidate.lineageId === 'mo' &&
      candidate.lineageLevel === 3 &&
      candidate.lineageBranch === 'B'
        ? 3
        : 2;
    if (getOuterDistance(buyer.nodeId, candidate.nodeId) <= maxDist) {
      candidates.push(candidate.id);
    }
  }
  return candidates;
}

/**
 * 应用不灭武神（体修 Lv3-A）骰子保底规则：PVP 决斗中每颗原始点数 <3 的骰子均视为 3 点。
 * 数据样例：原始掷出 [1, 5] -> 修正为 [3, 5]；但若后续被对手激发玄龟镇海盾，则仍会被强制改写为 [2, 2]（4 点）。
 */
function applyBumieDiceFloor(player: PlayerFullState, dice: [number, number]): [number, number] {
  if (player.lineageId === 'ti' && player.lineageLevel === 3 && player.lineageBranch === 'A') {
    return [Math.max(3, dice[0]), Math.max(3, dice[1])];
  }
  return dice;
}

/**
 * 启动一场 1v1 2D6 零手牌决斗（主动攻击 kind='active_attack' 或场外截胡夺宝 kind='snatch'）。
 * 初始化契约：
 * - 开战瞬间即由权威 RNG 一次性投出攻守双方各自的初始 2D6 明牌点数（不灭武神立即套用单骰 >=3 保底），
 *   使得攻守双方在反应窗口均能看着公开透明的桌面骰面理性计算是否需要交出爆发法宝，体现“高确定性博弈、低盲赌运气”；
 * - 反应顺序固定为攻方先行动（stage='attacker_react'），攻方点选 pass 后再轮到守方后手反制（stage='defender_react'）。
 */
/**
 * 发起主动决斗或夺宝决斗前的【宗门遁令】突围拦截器（v0.3.0 令牌机制）：
 * - 若防守方当前持有 >=1 枚宗门遁令，先挂起 COMBAT_TOKEN_ESCAPE 询问防守方是否捏碎遁令突围；
 * - 若防守方无遁令（escapeTokens === 0），直接调用 startPvpCombat 翻开暗藏法宝并投出双方 2D6 开战。
 */
export function initiateCombatOrTokenWindow(
  state: FullGameState,
  kind: 'active_attack' | 'snatch',
  attacker: PlayerFullState,
  defender: PlayerFullState,
  snatchCard: CardInstance | null,
  rng: SeededRng,
  events: GameEvent[],
): void {
  if (defender.escapeTokens >= 1) {
    state.tokenEscapeWindow = {
      kind,
      attackerId: attacker.id,
      defenderId: defender.id,
      snatchCard,
    };
    state.phase = 'COMBAT_TOKEN_ESCAPE';
    return;
  }
  startPvpCombat(state, kind, attacker, defender, snatchCard, rng, events);
}

/**
 * 结算防守方在 COMBAT_TOKEN_ESCAPE 阶段的宗门遁令使用决策：
 * - useToken=false：保留遁令不捏碎，立即进入正式 2D6 决斗反应；
 * - useToken=true ：消耗 1 枚遁令；若场上装有《虚空挪移令》(out_xukong) 则 100% 必逃（视为掷出 6），否则掷 1D6 >= 3 (66.7%) 成功：
 *   - 突围成功：本场战斗直接取消！夺宝战原买家保住新卡（夺宝者依然背负跳过下回合）；遭遇战防守方免战退往相邻 1 格（优先选无人相邻外圈格），
 *     且若防守方正处于元婴护道期，离阵逃脱同样中断元婴护道并退还 1 株灵草；
 *   - 突围失败（掷出 1~2）：遁令消耗，正常进入 2D6 决斗反应。
 */
export function resolveEscapeTokenDecision(
  state: FullGameState,
  defender: PlayerFullState,
  useToken: boolean,
  rng: SeededRng,
  events: GameEvent[],
): void {
  const win = state.tokenEscapeWindow;
  if (!win || win.defenderId !== defender.id) {
    throw new Error('当前不存在归属该玩家的宗门遁令响应窗口');
  }
  const attacker = state.players.find((p) => p.id === win.attackerId)!;
  state.tokenEscapeWindow = null;

  if (!useToken) {
    startPvpCombat(state, win.kind, attacker, defender, win.snatchCard, rng, events);
    return;
  }

  if (defender.escapeTokens < 1) {
    throw new Error('宗门遁令数量不足');
  }
  defender.escapeTokens = 0;

  const guaranteed = defender.treasures.some((t) => t.cardId === 'out_xukong');
  const roll = guaranteed ? 6 : rng.rollD6();
  const succeeded = guaranteed || roll >= 3;

  events.push({
    type: 'ESCAPE_TOKEN_USED',
    playerId: defender.id,
    attackerId: attacker.id,
    kind: win.kind,
    roll,
    guaranteed,
    succeeded,
    snatchCardId: win.snatchCard?.cardId,
  });

  if (!succeeded) {
    startPvpCombat(state, win.kind, attacker, defender, win.snatchCard, rng, events);
    return;
  }

  // 突围成功：化解本场战斗
  if (win.kind === 'snatch') {
    if (win.snatchCard) {
      defender.discard.push(win.snatchCard);
    }
    state.phase = 'TURN_ACTION';
    return;
  }

  // 主动攻击突围成功：退往相邻外圈 1 格（优先无人占据的相邻外圈格），若处于元婴护道期则中断护道退 1 草
  const db = loadGameDatabase();
  const outerNeighbors = db.mapById[defender.nodeId].neighbors.filter(
    (nid) => db.mapById[nid]?.ring === 'outer',
  );
  const occupied = new Set(state.players.filter((p) => p.alive).map((p) => p.nodeId));
  const destId =
    outerNeighbors.find((nid) => !occupied.has(nid)) ?? outerNeighbors[0] ?? defender.nodeId;
  const fromId = defender.nodeId;
  defender.nodeId = destId;

  if (defender.tribulationPending) {
    defender.tribulationPending = false;
    defender.herbs += 1;
    events.push({
      type: 'RESOURCE_CHANGED',
      playerId: defender.id,
      herbsDelta: 1,
      reason: 'tribulation_interrupted_refund',
    });
  }

  events.push({
    type: 'PLAYER_MOVED',
    playerId: defender.id,
    fromNodeId: fromId,
    toNodeId: destId,
    path: fromId === destId ? [fromId] : [fromId, destId],
    isTeleport: true,
  });
  state.phase = 'TURN_ACTION';
}

export function startPvpCombat(
  state: FullGameState,
  kind: 'active_attack' | 'snatch',
  attacker: PlayerFullState,
  defender: PlayerFullState,
  snatchCard: CardInstance | null,
  rng: SeededRng,
  events: GameEvent[],
): void {
  // 开战亮剑：双方纳戒中暗藏的战斗法宝在正式交锋瞬间全部翻开公开（revealed = true），供决斗面板透明核算五维战力明细
  for (const eq of attacker.treasures) eq.revealed = true;
  for (const eq of defender.treasures) eq.revealed = true;

  const atkDice = applyBumieDiceFloor(attacker, rng.roll2D6());
  const defDice = applyBumieDiceFloor(defender, rng.roll2D6());

  state.combat = {
    kind,
    attackerId: attacker.id,
    defenderId: defender.id,
    snatchCard,
    attackerDice: atkDice,
    defenderDice: defDice,
    attackerReactionBonus: 0,
    defenderReactionBonus: 0,
    attackerRerolled: false,
    defenderRerolled: false,
    attackerTalismanUsed: false,
    defenderTalismanUsed: false,
    stage: 'attacker_react',
    winnerId: null,
    loserId: null,
  };
  state.phase = 'COMBAT_REACTION';

  events.push({
    type: 'COMBAT_STARTED',
    kind,
    attackerId: attacker.id,
    defenderId: defender.id,
    attackerDice: atkDice,
    defenderDice: defDice,
  });
}

/**
 * 计算战斗单方的实时总战力（规则 6 核心判定公式）：
 * 总战力 = 功法面板战力 + 当前双骰点数和 + 境界刻度(0..8) + 留场法宝常驻攻防 + 流派攻防修正 + 已激发反应加值。
 * 数据样例：筑基初期(+3) Lv2 体修(战4, 防守额外+1) 掷出 [3,5]=8，留场青钢飞剑(+1) -> 防守总战力 = 4+8+3+1+1 = 17。
 */
/** 决斗单方五维战力拆解结构（供规则判定与前端决斗面板透明公式条共用，杜绝 UI 漏算） */
export interface CombatPowerBreakdown {
  lineageBase: number;
  realmBonus: number;
  diceSum: number;
  treasurePassive: number;
  specialMod: number;
  reactionBonus: number;
  total: number;
}

export type CombatInspectPlayer = Pick<
  PlayerFullState,
  | 'id'
  | 'lineageId'
  | 'lineageLevel'
  | 'lineageBranch'
  | 'realmIndex'
  | 'treasures'
  | 'tribulationPending'
  | 'poisonedBy'
>;

/** 计算战斗单方的五维战力明细拆解（兼容权威完整状态与前端脱敏投影状态） */
export function computeCombatPowerBreakdown(
  player: CombatInspectPlayer,
  opponent: CombatInspectPlayer,
  dice: [number, number],
  isDefender: boolean,
  reactionBonus: number,
): CombatPowerBreakdown {
  const db = loadGameDatabase();
  const tier = getPlayerLineageTier(player);
  const realmBonus = db.realms[player.realmIndex].pvpBonus;

  let treasurePassive = 0;
  for (const eq of player.treasures) {
    const t = db.cardById[eq.cardId]?.treasure;
    if (!t) continue;
    treasurePassive += t.passiveCombat;
    if (isDefender) {
      treasurePassive += t.passiveDefense;
    }
  }

  let specialMod = 0;
  if (isDefender && player.lineageId === 'ti') specialMod += 1;
  if (isDefender && player.tribulationPending) specialMod -= 1;
  if (player.lineageId === 'qi' && player.lineageLevel === 3 && player.lineageBranch === 'A') {
    specialMod += player.treasures.length;
  }
  if (!isDefender && opponent.poisonedBy === player.id) {
    specialMod += 2;
  }

  const diceSum = dice[0] + dice[1];
  const total =
    tier.combat + realmBonus + diceSum + treasurePassive + specialMod + reactionBonus;

  return {
    lineageBase: tier.combat,
    realmBonus,
    diceSum,
    treasurePassive,
    specialMod,
    reactionBonus,
    total,
  };
}

export function computeCombatSidePower(
  player: PlayerFullState,
  opponent: PlayerFullState,
  dice: [number, number],
  isDefender: boolean,
  reactionBonus: number,
): number {
  return computeCombatPowerBreakdown(player, opponent, dice, isDefender, reactionBonus).total;
}

/**
 * 枚举当前处于决斗反应阶段一方的所有合法反应动作（规则 6）。
 * 反应窗口契约：
 * - 攻方在 stage='attacker_react' 期间可连续执行 0..N 次不同法宝或流派反应，每次反应后仍停留在攻方直至其主动发送 pass；
 * - 守方随后在 stage='defender_react' 看着攻方亮完底牌后的最终面板决定是否交己方保命/反杀反应，守方 pass 即刻结算胜负；
 * - 神符天师焚烧弃牌堆法术时按 cardId 去重采样，防止弃牌堆多张吐纳诀刷出重复反应按钮。
 */
export function getLegalCombatReactionActions(
  state: FullGameState,
  player: PlayerFullState,
): GameAction[] {
  const combat = state.combat!;
  const db = loadGameDatabase();
  const isAttacker = combat.attackerId === player.id;
  const actions: GameAction[] = [];

  // 1. 场上带 combat 主动时机的战斗法宝
  for (const eq of player.treasures) {
    const t = db.cardById[eq.cardId].treasure;
    if (t?.activeTiming === 'combat') {
      actions.push({
        type: 'COMBAT_REACT',
        playerId: player.id,
        reactionType: 'treasure',
        instanceId: eq.instanceId,
      });
    }
  }

  // 2. 诛仙剑狂（剑修 Lv3-A）：每场战斗可重投自己 1 颗骰子取较高值
  const alreadyRerolled = isAttacker ? combat.attackerRerolled : combat.defenderRerolled;
  if (
    !alreadyRerolled &&
    player.lineageId === 'jian' &&
    player.lineageLevel === 3 &&
    player.lineageBranch === 'A'
  ) {
    actions.push({
      type: 'COMBAT_REACT',
      playerId: player.id,
      reactionType: 'jian_reroll',
      dieIndex: 0,
    });
    actions.push({
      type: 'COMBAT_REACT',
      playerId: player.id,
      reactionType: 'jian_reroll',
      dieIndex: 1,
    });
  }

  // 3. 神符天师（阵符修 Lv3-B）：放逐弃牌堆 1 张法术牌战力 +2（每战限 1 次）
  const talismanUsed = isAttacker ? combat.attackerTalismanUsed : combat.defenderTalismanUsed;
  if (
    !talismanUsed &&
    player.lineageId === 'zhen' &&
    player.lineageLevel === 3 &&
    player.lineageBranch === 'B'
  ) {
    const seenCardIds = new Set<string>();
    for (const c of player.discard) {
      if (db.cardById[c.cardId].category === 'spell' && !seenCardIds.has(c.cardId)) {
        seenCardIds.add(c.cardId);
        actions.push({
          type: 'COMBAT_REACT',
          playerId: player.id,
          reactionType: 'zhen_burn_spell',
          instanceId: c.instanceId,
        });
      }
    }
  }

  // 4. 破界巨灵（器修 Lv3-B）：弃置任意尚未作为战斗法宝激发的循环法宝获得 +4 战力
  if (player.lineageId === 'qi' && player.lineageLevel === 3 && player.lineageBranch === 'B') {
    for (const eq of player.treasures) {
      if (db.cardById[eq.cardId].treasure?.lifecycle === 'cycle') {
        actions.push({
          type: 'COMBAT_REACT',
          playerId: player.id,
          reactionType: 'qi_Detonate',
          instanceId: eq.instanceId,
        });
      }
    }
  }

  // 任何反应窗口末尾均保底压入一条 'pass'（结束己方反应），确保即使身上空无法宝也永远有合法出路推进决斗结算
  actions.push({
    type: 'COMBAT_REACT',
    playerId: player.id,
    reactionType: 'pass',
  });

  return actions;
}

/**
 * 查询各战斗法宝在决斗反应窗口主动弃置（循环）或放逐（一次性）时提供的爆发战力加值：
 * - 青钢飞剑 / 赤霄灵剑 / 玄龟镇海盾（循环）：弃入弃牌堆，本战额外 +2（其中玄龟盾附带将对手双骰锁死为 [2,2]=4 点）；
 * - 追魂神雷（一次性）：永久放逐，本战爆发 +4；
 * - 番天古印（坊市循环至宝）：常驻已 +3，主动弃置再 +3，单卡贡献高达 +6；
 * - 诛仙剑阵图（坊市一次性杀器）：常驻已 +2，主动放逐爆发 +6，单卡贡献高达 +8 奠定必杀胜局。
 */
function getCombatTreasureBurstBonus(cardId: string): number {
  switch (cardId) {
    case 'in_qinggang':
      return 2;
    case 'out_zhuihunlei':
      return 4;
    case 'out_chixiao':
      return 2;
    case 'out_xuangui':
      return 2;
    case 'auc_fantianyin':
      return 3;
    case 'auc_zhuxian':
      return 6;
    default:
      return 0;
  }
}

/**
 * 执行一次决斗反应；当攻方 pass 时交棒给守方，当守方也选择 pass 时立即按平局仲裁规则裁定胜负。
 * 四类反应副作用契约：
 * - treasure：从常驻槽移除（循环进弃牌堆，一次性进放逐堆），将常驻面板与爆发值一并锁入 reactionBonus；
 *   其中玄龟镇海盾（out_xuangui）额外将对手双骰强制锁死为 [2, 2]（合计 4 点）；
 * - jian_reroll：诛仙剑狂对指定单颗骰子重投一次并取 max(原点数, 新点数)，每战限 1 次，绝不负收益；
 * - zhen_burn_spell：神符天师从个人弃牌堆挑 1 张法术永久放逐换取 +2 战力，每战限 1 次；
 * - qi_Detonate：破界巨灵把任意在场循环法宝（含资源类蒲团/飞舟）当炸弹卸入弃牌堆换取 +4 战力，不限次数。
 */
export function applyCombatReaction(
  state: FullGameState,
  player: PlayerFullState,
  action: Extract<GameAction, { type: 'COMBAT_REACT' }>,
  rng: SeededRng,
  events: GameEvent[],
): void {
  const db = loadGameDatabase();
  const combat = state.combat!;
  const isAttacker = combat.attackerId === player.id;

  if (action.reactionType === 'pass') {
    if (combat.stage === 'attacker_react') {
      combat.stage = 'defender_react';
      return;
    }
    concludePvpCombat(state, events);
    return;
  }

  if (action.reactionType === 'treasure') {
    const idx = player.treasures.findIndex((t) => t.instanceId === action.instanceId);
    if (idx < 0) throw new Error('反应法宝不存在');
    const tCfg = db.cardById[player.treasures[idx].cardId].treasure;
    if (!tCfg || tCfg.activeTiming !== 'combat') {
      throw new Error('该法宝不支持在决斗反应窗口激发');
    }
    const [eq] = player.treasures.splice(idx, 1);

    // 保留该战斗法宝入战时的面板常驻加成，并叠加主动爆发值（多宝天君同时补偿因离场少计的 +1）
    const duobaoComp =
      player.lineageId === 'qi' && player.lineageLevel === 3 && player.lineageBranch === 'A'
        ? 1
        : 0;
    const preservedPassive =
      tCfg.passiveCombat + (!isAttacker ? tCfg.passiveDefense : 0) + duobaoComp;
    const burst = getCombatTreasureBurstBonus(eq.cardId);
    const totalDelta = preservedPassive + burst;

    if (isAttacker) {
      combat.attackerReactionBonus += totalDelta;
      if (eq.cardId === 'out_xuangui') {
        combat.defenderDice = [2, 2];
      }
    } else {
      combat.defenderReactionBonus += totalDelta;
      if (eq.cardId === 'out_xuangui') {
        combat.attackerDice = [2, 2];
      }
    }

    // 生命周期分流：追魂神雷与诛仙剑阵图（lifecycle='once'）激发后直接送入全局放逐堆并广播焚毁事件，其余循环飞剑/古印归入个人弃牌堆
    if (tCfg.lifecycle === 'once') {
      state.banishedCards.push({ instanceId: eq.instanceId, cardId: eq.cardId });
      events.push({
        type: 'CARDS_BANISHED',
        playerId: player.id,
        cardIds: [eq.cardId],
        reason: 'combat_once_treasure',
      });
    } else {
      player.discard.push({ instanceId: eq.instanceId, cardId: eq.cardId });
    }

    events.push({
      type: 'COMBAT_REACTION_USED',
      playerId: player.id,
      reactionType: 'treasure',
      cardId: eq.cardId,
      powerDelta: burst,
    });
    return;
  }

  // 反应动作 2：诛仙剑狂（剑修 Lv3-A）每场决斗限 1 次重投单颗己方骰子
  // 为什么选 max(before, fresh) 而非直接覆盖：规则 4 明确约定“重投 1 颗骰取较高值”，从机制上消除重投越投越低的正反馈挫败感；
  // 数据样例：原骰面 [2, 5]，指定重投 dieIndex=0，若新掷出 6 -> 更新为 [6, 5] (+4 战力)；若新掷出 1 -> 维持 [2, 5] (+0 战力)。
  if (action.reactionType === 'jian_reroll') {
    const alreadyRerolled = isAttacker ? combat.attackerRerolled : combat.defenderRerolled;
    if (
      alreadyRerolled ||
      player.lineageId !== 'jian' ||
      player.lineageLevel !== 3 ||
      player.lineageBranch !== 'A'
    ) {
      throw new Error('不满足诛仙剑狂重投骰子条件');
    }
    const dieIdx = action.dieIndex ?? 0;
    const fresh = rng.rollD6();
    const targetDice = isAttacker ? combat.attackerDice : combat.defenderDice;
    const before = targetDice[dieIdx];
    targetDice[dieIdx] = Math.max(before, fresh);
    if (isAttacker) combat.attackerRerolled = true;
    else combat.defenderRerolled = true;

    events.push({
      type: 'COMBAT_REACTION_USED',
      playerId: player.id,
      reactionType: 'jian_reroll',
      powerDelta: targetDice[dieIdx] - before,
    });
    return;
  }

  // 反应动作 3：神符天师（阵符修 Lv3-B）将个人弃牌堆中的废旧法术牌转化为实战杀伤力
  // 构筑协同效应：前期用来过渡的 0 费吐纳诀/御气术进入弃牌堆后，在决斗中既能烧掉永久精简卡组厚度，又能白拿 +2 决斗战力！
  if (action.reactionType === 'zhen_burn_spell') {
    const talismanUsed = isAttacker ? combat.attackerTalismanUsed : combat.defenderTalismanUsed;
    if (
      talismanUsed ||
      player.lineageId !== 'zhen' ||
      player.lineageLevel !== 3 ||
      player.lineageBranch !== 'B'
    ) {
      throw new Error('不满足神符天师焚符条件');
    }
    const idx = player.discard.findIndex((c) => c.instanceId === action.instanceId);
    if (idx < 0 || db.cardById[player.discard[idx].cardId]?.category !== 'spell') {
      throw new Error('未找到要焚毁的弃牌堆法术');
    }
    const [burned] = player.discard.splice(idx, 1);
    state.banishedCards.push(burned);
    events.push({
      type: 'CARDS_BANISHED',
      playerId: player.id,
      cardIds: [burned.cardId],
      reason: 'zhen_burn_spell',
    });
    if (isAttacker) {
      combat.attackerTalismanUsed = true;
      combat.attackerReactionBonus += 2;
    } else {
      combat.defenderTalismanUsed = true;
      combat.defenderReactionBonus += 2;
    }
    events.push({
      type: 'COMBAT_REACTION_USED',
      playerId: player.id,
      reactionType: 'zhen_burn_spell',
      cardId: burned.cardId,
      powerDelta: 2,
    });
    return;
  }

  // 反应动作 4：破界巨灵（器修 Lv3-B）在战中引爆任意在场循环法宝（不限战斗类，聚灵蒲团/神行纸鹤亦可引爆）
  // 关键数值守恒：若被引爆的恰好是带常驻攻防面板的循环战斗法宝（如番天古印常驻+3），将其移出法宝槽会导致 computeCombatPowerBreakdown 少算常驻值，
  // 因此必须与上方普通法宝激发一致，先将离场损失的 preservedPassive 补入 ReactionBonus，再叠加巨灵固定的 +4 引爆战力！
  if (action.reactionType === 'qi_Detonate') {
    if (player.lineageId !== 'qi' || player.lineageLevel !== 3 || player.lineageBranch !== 'B') {
      throw new Error('不满足破界巨灵引爆循环法宝条件');
    }
    const idx = player.treasures.findIndex((t) => t.instanceId === action.instanceId);
    if (idx < 0 || db.cardById[player.treasures[idx].cardId]?.treasure?.lifecycle !== 'cycle') {
      throw new Error('未找到破界巨灵要引爆的循环法宝');
    }
    const [eq] = player.treasures.splice(idx, 1);
    const tCfg = db.cardById[eq.cardId].treasure;
    const preservedPassive =
      (tCfg?.passiveCombat ?? 0) + (!isAttacker ? (tCfg?.passiveDefense ?? 0) : 0);
    const totalDelta = preservedPassive + 4;
    player.discard.push({ instanceId: eq.instanceId, cardId: eq.cardId });
    if (isAttacker) combat.attackerReactionBonus += totalDelta;
    else combat.defenderReactionBonus += totalDelta;
    events.push({
      type: 'COMBAT_REACTION_USED',
      playerId: player.id,
      reactionType: 'qi_Detonate',
      cardId: eq.cardId,
      powerDelta: 4,
    });
  }
}

/**
 * 裁定 PVP 胜负并衔接夺宝归属或战败强制逃脱分支（规则 5–7）。
 * 平局仲裁优先级：
 * 1. 总战力严格高者胜；
 * 2. 总战力相等时，境界刻度（realmIndex 0..8）更高者胜；
 * 3. 总战力与境界刻度均相同时，防守方（主动被攻者，或夺宝战中的原买牌者）获胜。
 */
function concludePvpCombat(state: FullGameState, events: GameEvent[]): void {
  const combat = state.combat!;
  const attacker = state.players.find((p) => p.id === combat.attackerId)!;
  const defender = state.players.find((p) => p.id === combat.defenderId)!;

  const atkPower = computeCombatSidePower(
    attacker,
    defender,
    combat.attackerDice,
    false,
    combat.attackerReactionBonus,
  );
  const defPower = computeCombatSidePower(
    defender,
    attacker,
    combat.defenderDice,
    true,
    combat.defenderReactionBonus,
  );

  // 严格执行规则 6 三级平局仲裁链：
  // 第 1 级：比较双方实时总战力（atkPower vs defPower）；
  // 第 2 级：总战力打平时，比较双方当前修仙小阶刻度（realmIndex 0..8 较高者以境界压制胜出）；
  // 第 3 级：总战力与小阶刻度完全一致时，判防守方（原驻留者或夺宝原买家）稳守获胜，抑制无优势盲目偷袭。
  let attackerWon = false;
  if (atkPower > defPower) {
    attackerWon = true;
  } else if (atkPower < defPower) {
    attackerWon = false;
  } else if (attacker.realmIndex !== defender.realmIndex) {
    attackerWon = attacker.realmIndex > defender.realmIndex;
  } else {
    attackerWon = false;
  }

  const winner = attackerWon ? attacker : defender;
  const loser = attackerWon ? defender : attacker;
  combat.winnerId = winner.id;
  combat.loserId = loser.id;

  // 魔修被动：每次 PVP 获胜从公共堆 +1 灵石
  if (winner.lineageId === 'mo') {
    winner.stones += 1;
  }

  // 【天道追赶·道首悬赏】：以弱胜强击败境界高于自己的领跑修士时，按境界差从公共堆奖励至多 3 枚悬赏灵石！
  if (loser.realmIndex > winner.realmIndex) {
    const bounty = Math.min(3, loser.realmIndex - winner.realmIndex);
    winner.stones += bounty;
    events.push({
      type: 'RESOURCE_CHANGED',
      playerId: winner.id,
      stonesDelta: bounty,
      reason: 'underdog_bounty',
    });
  }

  const snatchSucceeded = combat.kind === 'snatch' && attackerWon;
  events.push({
    type: 'COMBAT_CONCLUDED',
    winnerId: winner.id,
    loserId: loser.id,
    attackerPower: atkPower,
    defenderPower: defPower,
    snatchSucceeded,
    combatKind: combat.kind,
    snatchCardId: combat.snatchCard?.cardId,
  });

  if (snatchSucceeded) {
    // 蛮荒霸体（体修 Lv3-B）：夺宝胜免跳过下回合，改为下回合少抽 2 张牌
    if (
      attacker.lineageId === 'ti' &&
      attacker.lineageLevel === 3 &&
      attacker.lineageBranch === 'B'
    ) {
      attacker.skipNextTurn = false;
      attacker.drawPenaltyNextTurn += 2;
    }
    if (combat.snatchCard) {
      attacker.discard.push(combat.snatchCard);
    }
    // 规则 5：夺宝攻方胜时，原买家灵力不退，但不承受额外逃脱惩罚，直接回到买家行动阶段
    state.combat = null;
    state.phase = 'TURN_ACTION';
    return;
  }

  // 若是夺宝战且防守方（原买家）守住，被购卡牌正常归入原买家弃牌堆，夺宝者须承受战败逃脱惩罚
  if (combat.kind === 'snatch' && combat.snatchCard) {
    defender.discard.push(combat.snatchCard);
  }

  combat.stage = 'defeat_choice';
  state.phase = 'COMBAT_DEFEAT_CHOICE';
}

/**
 * 计算战败方选择【破财消灾】须向胜者支付的买命灵石数。
 * 结算顺序契约（乘法与加减先后不可颠倒）：
 * 1. 取当前大境基础买命价（练气2 / 筑基3 / 结丹4）；
 * 2. 先算减法减免（体修 Lv2+ -1、每件凌虚飞舟 -1，保底 1）；
 * 3. 再算诡道阴魔（魔修 Lv3-B）减半向上取整 ceil(cost / 2)；
 * 4. 最后若胜者为诛仙剑狂（剑修 Lv3-A），额外追加 +1 敲诈灵石归胜者。
 */
export function computeEscapeStoneCost(
  loser: Pick<PlayerFullState, 'realmIndex' | 'lineageId' | 'lineageLevel' | 'lineageBranch' | 'treasures'>,
  winner: Pick<PlayerFullState, 'lineageId' | 'lineageLevel' | 'lineageBranch'>,
): number {
  const db = loadGameDatabase();
  let cost = db.realms[loser.realmIndex].escapeCost;

  if (loser.lineageId === 'ti' && loser.lineageLevel >= 2) {
    cost -= 1;
  }
  for (const eq of loser.treasures) {
    cost -= db.cardById[eq.cardId]?.treasure?.passiveEscapeDiscount ?? 0;
  }
  cost = Math.max(1, cost);

  // 诡道阴魔（魔修 Lv3-B）：战败买命灵石减半（向上取整）
  if (loser.lineageId === 'mo' && loser.lineageLevel === 3 && loser.lineageBranch === 'B') {
    cost = Math.max(1, Math.ceil(cost / 2));
  }
  // 诛仙剑狂（剑修 Lv3-A）：对手买命须额外多付 +1 灵石归胜者
  if (winner.lineageId === 'jian' && winner.lineageLevel === 3 && winner.lineageBranch === 'A') {
    cost += 1;
  }
  return cost;
}

/**
 * 枚举战败方合法的逃脱选择（规则 7：除夺宝攻方胜外，一切 PVP 败者必须二选一或交保命法宝逃脱）。
 * 空间隔离契约：
 * - 破财消灾与宗门护身玉牌均只能逃往当前无任何存活修士驻留的“外圈无人空格”（getUnoccupiedOuterNodeIds），
 *   避免败者原地赖着被连续追砍或挤占他人坊市位；
 * - 重伤损道则可在四座内圈宗门格（I-1..I-4）中任选一处退回休整，以便规划下一次出山方向。
 */
export function getLegalDefeatChoiceActions(
  state: FullGameState,
  loser: PlayerFullState,
): GameAction[] {
  const combat = state.combat!;
  const winner = state.players.find((p) => p.id === combat.winnerId)!;
  const emptyOuter = getUnoccupiedOuterNodeIds(state);
  const actions: GameAction[] = [];

  // 1. 破财消灾：灵石足够时支付买命钱，移至任意外圈无人空格（置于首位防止超时默认动作误烧珍贵免死至宝）
  const escapeCost = computeEscapeStoneCost(loser, winner);
  if (loser.stones >= escapeCost) {
    for (const nodeId of emptyOuter) {
      actions.push({
        type: 'CHOOSE_DEFEAT_OUTCOME',
        playerId: loser.id,
        outcome: 'pay_escape',
        targetOuterNodeId: nodeId,
      });
    }
  }

  // 2. 重伤损道：退回内圈宗门（I-1..I-4 任选落脚）
  for (const innerId of ['I-1', 'I-2', 'I-3', 'I-4']) {
    actions.push({
      type: 'CHOOSE_DEFEAT_OUTCOME',
      playerId: loser.id,
      outcome: 'heavy_injury',
      targetInnerNodeId: innerId,
    });
  }

  // 3. 免罚法宝：宗门护身玉牌（逃往外圈空格）或东皇残钟（无损留原地）
  for (const eq of loser.treasures) {
    if (eq.cardId === 'auc_donghuang') {
      actions.push({
        type: 'CHOOSE_DEFEAT_OUTCOME',
        playerId: loser.id,
        outcome: 'prevent_treasure',
        treasureInstanceId: eq.instanceId,
      });
    } else if (eq.cardId === 'in_yupai') {
      for (const nodeId of emptyOuter) {
        actions.push({
          type: 'CHOOSE_DEFEAT_OUTCOME',
          playerId: loser.id,
          outcome: 'prevent_treasure',
          treasureInstanceId: eq.instanceId,
          targetOuterNodeId: nodeId,
        });
      }
    }
  }

  return actions;
}

/**
 * 执行战败逃脱结果、元婴护道打断退草、道基淘汰缴获与血海魔尊晋升（规则 7）。
 * 三大逃脱结局契约：
 * 1. prevent_treasure：放逐东皇残钟（原地无损免罚）或宗门护身玉牌（无损飞往外圈无人空格），不扣灵石不跌境；
 * 2. pay_escape：向胜者支付买命灵石（练气2/筑基3/结丹4 经流派法宝修正）并退避至外圈无人空格，保住境界与护道进度；
 * 3. heavy_injury：扣道基跌小阶退回内圈宗门（若在元婴护道期被打回宗门则渡劫中断退还 1 草；若道基归零则淘汰出局，遗产全归击杀者）。
 */
export function applyDefeatChoice(
  state: FullGameState,
  loser: PlayerFullState,
  action: Extract<GameAction, { type: 'CHOOSE_DEFEAT_OUTCOME' }>,
  events: GameEvent[],
): void {
  const combat = state.combat!;
  const winner = state.players.find((p) => p.id === combat.winnerId)!;

  if (action.outcome === 'prevent_treasure') {
    const idx = loser.treasures.findIndex((t) => t.instanceId === action.treasureInstanceId);
    if (
      idx < 0 ||
      (loser.treasures[idx].cardId !== 'auc_donghuang' && loser.treasures[idx].cardId !== 'in_yupai')
    ) {
      throw new Error('免罚法宝不存在或不具备免罚属性');
    }
    const [eq] = loser.treasures.splice(idx, 1);
    state.banishedCards.push({ instanceId: eq.instanceId, cardId: eq.cardId });
    events.push({
      type: 'CARDS_BANISHED',
      playerId: loser.id,
      cardIds: [eq.cardId],
      reason: 'defeat_prevent_treasure',
    });
    if (eq.cardId === 'in_yupai') {
      const emptyOuter = getUnoccupiedOuterNodeIds(state);
      if (!action.targetOuterNodeId || !emptyOuter.includes(action.targetOuterNodeId)) {
        throw new Error('护身玉牌逃脱目标必须为外圈无人空格');
      }
      loser.nodeId = action.targetOuterNodeId;
      // 护身玉牌传送逃离原地（非东皇残钟原地镇守）：若正处于问鼎护道期，离阵逃跑同样中断护道并退还 1 株灵草
      if (loser.tribulationPending) {
        loser.tribulationPending = false;
        loser.herbs += 1;
        events.push({
          type: 'RESOURCE_CHANGED',
          playerId: loser.id,
          herbsDelta: 1,
          reason: 'tribulation_interrupted_refund',
        });
      }
    }
    events.push({
      type: 'PLAYER_DEFEAT_ESCAPED',
      playerId: loser.id,
      outcome: 'prevent_treasure',
      toNodeId: loser.nodeId,
    });
    state.combat = null;
    state.phase = 'TURN_ACTION';
    return;
  }

  if (action.outcome === 'pay_escape') {
    const cost = computeEscapeStoneCost(loser, winner);
    const emptyOuter = getUnoccupiedOuterNodeIds(state);
    if (
      loser.stones < cost ||
      !action.targetOuterNodeId ||
      !emptyOuter.includes(action.targetOuterNodeId)
    ) {
      throw new Error('买命灵石不足或未指定合法外圈逃脱空格');
    }
    loser.stones -= cost;
    winner.stones += cost;
    loser.nodeId = action.targetOuterNodeId;
    if (loser.tribulationPending) {
      loser.tribulationPending = false;
      loser.herbs += 1;
      events.push({
        type: 'RESOURCE_CHANGED',
        playerId: loser.id,
        herbsDelta: 1,
        reason: 'tribulation_interrupted_refund',
      });
    }
    events.push({
      type: 'PLAYER_DEFEAT_ESCAPED',
      playerId: loser.id,
      outcome: 'pay_escape',
      toNodeId: loser.nodeId,
    });
    state.combat = null;
    state.phase = 'TURN_ACTION';
    return;
  }

  // 重伤损道惩罚分支（规则 7）：
  // 边界重罚：练气初期（realmIndex === 0）因已无小阶可跌，直接重扣 2 点道基（防止练气初期光脚不怕穿鞋无限碰瓷夺宝）！
  // 常规重伤：其余境界扣 1 点道基并跌落 1 个小阶；若从筑基初期(3)跌回练气后期(2)或从结丹初期(6)跌回筑基后期(5)，
  // 立即调用 enforceTreasureCap 将超出新槽位上限的法宝自动卸入弃牌堆或放逐堆。
  if (loser.realmIndex === 0) {
    loser.daoBase -= 2;
    events.push({
      type: 'RESOURCE_CHANGED',
      playerId: loser.id,
      daoBaseDelta: -2,
      reason: 'heavy_injury',
    });
  } else {
    const prevRealm = loser.realmIndex;
    loser.daoBase -= 1;
    loser.realmIndex -= 1;
    events.push({
      type: 'RESOURCE_CHANGED',
      playerId: loser.id,
      daoBaseDelta: -1,
      reason: 'heavy_injury',
    });
    events.push({
      type: 'REALM_CHANGED',
      playerId: loser.id,
      fromRealm: prevRealm,
      toRealm: loser.realmIndex,
      tribulationStarted: false,
    });
    enforceTreasureCap(state, loser, events);
  }

  // 若败者正处于问鼎引劫护道期，因跌境并退回内圈导致渡劫中断，退还 1 株灵草
  if (loser.tribulationPending) {
    loser.tribulationPending = false;
    loser.herbs += 1;
    events.push({
      type: 'RESOURCE_CHANGED',
      playerId: loser.id,
      herbsDelta: 1,
      reason: 'tribulation_interrupted_refund',
    });
  }

  // 血海魔尊（魔修 Lv3-A）：打跌对手道基或境界时，自己免费升 1 同境小阶
  if (winner.lineageId === 'mo' && winner.lineageLevel === 3 && winner.lineageBranch === 'A') {
    promoteFreeSmallRealm(winner, events);
  }

  state.combat = null;

  // 道基彻底崩毁（loser.daoBase <= 0）淘汰结算（规则 7）：
  // 败者生前积攒的全部灵石与灵草当场由胜者全额缴获，同时将其面前实体妖兽战利品归还至外圈中央弃牌堆并清理毒标！
  if (loser.daoBase <= 0) {
    loser.alive = false;
    winner.stones += loser.stones;
    winner.herbs += loser.herbs;
    loser.stones = 0;
    loser.herbs = 0;
    cleanupEliminatedPlayerArtifacts(state, loser);
    events.push({ type: 'PLAYER_ELIMINATED', playerId: loser.id, killerId: winner.id });
    if (checkLastSurvivorVictory(state, events)) {
      return;
    }
    state.phase = 'TURN_ACTION';
    return;
  }

  // 若败者经本次重伤扣血后尚未出局（daoBase >= 1），将其传送回所选内圈宗门格（I-1..I-4）、清零停留计数并自动补满 1 枚宗门遁令！
  const innerTarget = action.targetInnerNodeId ?? 'I-1';
  loser.nodeId = innerTarget;
  loser.innerStayTurns = 0;
  loser.escapeTokens = 1;

  events.push({
    type: 'PLAYER_DEFEAT_ESCAPED',
    playerId: loser.id,
    outcome: 'heavy_injury',
    toNodeId: innerTarget,
  });

  // 胜者战利掠夺结算（规则 7）：胜者可从重伤败者身上夺取 1 株灵草或 1 张战利品；
  // 流程简化防呆：仅当败者“既有草又有战利品”或“拥有 >=2 张不同战利品需挑选”时才压入 LOOT_DEFEATED 询问胜者，
  // 若只有唯一可夺项则直接自动交割，若败者一贫如洗（0 草 0 战利品）则由公共堆向胜者补发 1 灵石保底奖励。
  if (loser.herbs === 0 && loser.trophies.length === 0) {
    winner.stones += 1;
    state.phase = 'TURN_ACTION';
  } else if (loser.herbs > 0 && loser.trophies.length === 0) {
    loser.herbs -= 1;
    winner.herbs += 1;
    state.phase = 'TURN_ACTION';
  } else if (loser.herbs === 0 && loser.trophies.length === 1) {
    winner.trophies.push(loser.trophies.pop()!);
    state.phase = 'TURN_ACTION';
  } else {
    state.phase = 'TURN_ACTION';
    pushPendingChoice(state, {
      kind: 'LOOT_DEFEATED',
      winnerId: winner.id,
      loserId: loser.id,
    });
  }
}
