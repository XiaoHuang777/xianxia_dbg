// 共享强类型数据契约：定义配表结构、权威完整状态 FullGameState 与客机防透视视图 PlayerView。
// 处于全工程最底层，供 data / engine / ai / net / presentation / ui 单向依赖，自身零外部导入。

import type { GameAction } from './actions';

// 全局语言代码：默认简体中文（zh-CN），桌面 Steam 国际版支持一键热切换英文（en-US）
export type LocaleCode = 'zh-CN' | 'en-US';

// 棋盘双环分区与外圈功能节点类型（山门历练格 / 大荒历练格 / 固定坊市格，兼容扩展包静态奇遇/灵草格）
export type RingType = 'inner' | 'outer';
export type OuterNodeType = 'gate' | 'wild' | 'market' | 'encounter' | 'herb';
// 单机与天梯 AI 四档循序渐进难度及九天劫数进阶挑战词条
export type AiDifficulty = 'easy' | 'normal' | 'hard' | 'tribulation';
export interface ChallengeModifiers {
  /** 问鼎天劫目标点数额外提升（默认 0，五阶劫数设为 +1 即需凑够 10 点） */
  tribulationTargetBonus?: number;
  /** 外圈大荒妖兽讨伐法力额外提升（默认 0，一阶劫数设为 +1） */
  monsterCostBonus?: number;
  /** 万宝坊市起拍底价额外提升（默认 0，二阶劫数设为 +1） */
  auctionBasePriceBonus?: number;
  /** AI 对手开局额外灵石（三阶劫数设为 +1） */
  aiBonusStartingStones?: number;
  /** AI 对手开局额外灵草（四阶劫数设为 +1） */
  aiBonusStartingHerbs?: number;
}
// 六大修仙流派 ID（剑修/体修/丹修/魔修/阵符修/器修）及 Lv3 双分支代号（A/B）
export type LineageId = 'jian' | 'ti' | 'dan' | 'mo' | 'zhen' | 'qi';
export type LineageBranch = 'A' | 'B';
// 妖兽战利品三大转职核心材料（玄铁 / 妖丹 / 灵韵）
export type TrophyMaterial = 'xuantie' | 'yaodan' | 'lingyun';

// 卡牌所属牌堆来源、主类别、费用货币类型与法宝生命周期枚举
export type DeckSource = 'starter' | 'reference' | 'inner' | 'outer' | 'auction';
export type CardCategory = 'spell' | 'treasure' | 'monster' | 'reference';
export type CostType = 'none' | 'qi' | 'mana' | 'stone';
export type TreasureKind = 'combat' | 'resource';
export type TreasureLifecycle = 'cycle' | 'once';
export type TreasureActiveTiming =
  | 'none'
  | 'action'
  | 'combat'
  | 'defeat'
  | 'defeat_or_tribulation';

/** 七大修仙境界代号（练气 -> 筑基 -> 结丹 -> 元婴 -> 化神 -> 婴变 -> 问鼎） */
export type MajorRealm =
  | 'lianqi'
  | 'zhuji'
  | 'jiedan'
  | 'yuanying'
  | 'huashen'
  | 'yingbian'
  | 'wending';

/** 七大境二十一阶静态配置（index 0..20 对应练气前期..问鼎后期，每大境含前/中/后期三小阶） */
export interface RealmConfig {
  index: number;
  major: MajorRealm;
  stage: 'early' | 'mid' | 'late';
  pvpBonus: number;
  escapeCost: number;
  treasureCap: number;
  baseMoveBonus: number;
  nextCostQi: number;
  nextCostHerbs: number;
  isBottleneck: boolean;
  /** 突破该阶瓶颈时允许洗髓放逐的最大张数 */
  cleanseMaxCount: number;
  /** true 表示洗髓仅限放逐基础牌（吐纳诀/御气术），false 表示可放逐任意牌 */
  cleanseBasicOnly: boolean;
  /** true 表示在最高境后期（问鼎后期）提交突破后挂上护道引劫标记，下回合初渡终极天劫飞升 */
  triggersTribulation: boolean;
}

/** 双环 16 格地图节点配置 */
export interface MapNodeConfig {
  id: string;
  ring: RingType;
  /** 外圈顺时针序号 0..11（内圈为 null），用于计算外圈环形最短距离与宝船推演 */
  order: number | null;
  type: 'sect' | OuterNodeType;
  neighbors: string[];
  /** 内圈节点单向出山连接的外圈山门 ID（如 I-1 -> O-1） */
  exitGate: string | null;
  /** 外圈山门对应的内圈来源 ID */
  gateFrom: string | null;
  initialHerbs: number;
  isAuctionTokenStart?: boolean;
}

/** 六大流派单级属性配置 */
export interface LineageTierConfig {
  combat: number;
  move: number;
  reqExp: number;
  reqMaterials: TrophyMaterial[];
}

export interface LineageConfig {
  id: LineageId;
  signatureCardId: string;
  lv1: LineageTierConfig;
  lv2: LineageTierConfig;
  lv3A: LineageTierConfig;
  lv3B: LineageTierConfig;
}

/** 142 张主牌静态机制配置（展示名称与规则文本按 id 从 locales 加载） */
export interface CardConfig {
  id: string;
  deckSource: DeckSource;
  category: CardCategory;
  isBasic: boolean;
  copies: number;
  costType: CostType;
  cost: number;
  /** 法宝专属配置（category === 'treasure' 时存在） */
  treasure?: {
    kind: TreasureKind;
    lifecycle: TreasureLifecycle;
    activeTiming: TreasureActiveTiming;
    passiveQi: number;
    passiveMana: number;
    passiveCombat: number;
    passiveDefense: number;
    passiveMove: number;
    passiveTribulation: number;
    passiveEscapeDiscount: number;
    onEquipHerbs: number;
  };
  /** 妖兽专属配置（category === 'monster' 时存在） */
  monster?: {
    rewardStones: number;
    rewardHerbs: number;
    rewardDraw: number;
    rewardBanishDiscard: number;
    trophyExp: number;
    trophyMaterials: TrophyMaterial[];
  };
}

/** 大荒奇遇单侧效果原子结构 */
export interface EncounterOutcome {
  qi?: number;
  mana?: number;
  stones?: number;
  herbs?: number;
  draw?: number;
  daoBaseDelta?: number;
  /** 道基扣减保底值（如 enc_02/07/09 失败扣 1 道基但最低留 1，不会直接致死） */
  minDaoBase?: number;
  freeSmallRealmUp?: boolean;
  banishMax?: number;
  virtualTrophy?: {
    exp: number;
    materials: TrophyMaterial[];
  };
  freeOuterCardToDiscard?: boolean;
  disablePvpAttackThisTurn?: boolean;
  /** enc_14 选项 A：有至少 1 灵石时付 1 石得 1 草+1 道基，无石则改为 +1 灵力 */
  fallbackQiIfNoStone?: number;
}

export interface EncounterOptionConfig {
  costStones: number;
  /** 需掷 2D6 达到的目标点数；null 表示无需掷骰直接触发 success */
  rollTarget: number | null;
  success: EncounterOutcome;
  failure?: EncounterOutcome;
}

export interface EncounterConfig {
  id: string;
  copies: number;
  optionA: EncounterOptionConfig;
  optionB: EncounterOptionConfig;
}

/** 运行时单张实体卡牌实例（instanceId 全局唯一，例如 "in_xisui#2"） */
export interface CardInstance {
  instanceId: string;
  cardId: string;
  /** 卡牌进入中央展示列的单调递增序号（用于原位补牌模式下由坊市精准淘汰在场最久的旧牌） */
  enteredSeq?: number;
}

/** 玩家面前已装备的常驻法宝状态（战斗法宝入槽默认 revealed=false 暗藏纳戒，开战或渡劫时翻开） */
export interface EquippedTreasure {
  instanceId: string;
  cardId: string;
  usedThisTurn: boolean;
  revealed?: boolean;
}

/** 战利品项（sourceInstanceId 为 null 表示奇遇获得的虚拟战利品，升级消耗时直接销毁不归入外圈弃牌堆） */
export interface TrophyItem {
  id: string;
  cardId: string;
  sourceInstanceId: string | null;
  exp: number;
  materials: TrophyMaterial[];
}

export type GamePhase =
  | 'TURN_MOVE'
  | 'TURN_ACTION'
  | 'PENDING_CHOICE'
  | 'INTERRUPT_SNATCH'
  | 'COMBAT_TOKEN_ESCAPE'
  | 'COMBAT_REACTION'
  | 'COMBAT_DEFEAT_CHOICE'
  | 'AUCTION_SELECT'
  | 'AUCTION_BID'
  | 'TRIBULATION_DECISION'
  | 'GAME_OVER';

/** 被主动攻击或被杀人夺宝开战前的【宗门遁令】突围询问窗口 */
export interface TokenEscapeWindowState {
  kind: 'active_attack' | 'snatch';
  attackerId: string;
  defenderId: string;
  snatchCard: CardInstance | null;
}

/**
 * 挂起二次交互子状态：解决“先抽牌看到新牌后再选弃哪张”或“洗髓多选放逐”的防呆流程。
 * 示例：打出卜算天机 -> 先抽 1 牌 -> 压入 { kind: 'DISCARD_HAND', playerId, minCount: 1, maxCount: 1 }。
 */
export type PendingChoice =
  | {
      kind: 'ENCOUNTER_PICK_CARD';
      playerId: string;
      encounterIds: [string, string];
    }
  | {
      kind: 'ENCOUNTER_CHOOSE_OPTION';
      playerId: string;
      encounterId: string;
    }
  | {
      kind: 'DISCARD_HAND';
      playerId: string;
      count: number;
    }
  | {
      kind: 'BANISH_CARDS';
      playerId: string;
      maxCount: number;
      basicOnly: boolean;
      allowHand: boolean;
      allowDiscard: boolean;
    }
  | {
      kind: 'TELEPORT_OUTER';
      playerId: string;
      candidateNodeIds: string[];
    }
  | {
      kind: 'CLAIM_OUTER_CARD';
      playerId: string;
      maxCost: number | null;
      destination: 'hand' | 'discard';
    }
  | {
      kind: 'JIUQIAO_MODE';
      playerId: string;
      treasureInstanceId: string;
    }
  | {
      kind: 'POISON_RESPONSE';
      playerId: string;
      sourcePlayerId: string;
    }
  | {
      kind: 'LOOT_DEFEATED';
      winnerId: string;
      loserId: string;
    };

/** 场外“跳过下回合杀人夺宝”顺时针询问上下文 */
export interface SnatchWindowState {
  buyerId: string;
  purchasedCard: CardInstance;
  candidatePlayerIds: string[];
  currentPromptIndex: number;
}

/**
 * PVP 2D6 零手牌决斗实时上下文（规则 5–6）。
 * 阶段流转契约：
 * 1. startPvpCombat 同时投出双方初始 2D6（不灭武神在此刻结算 <3 保底 3），进入 stage='attacker_react'；
 * 2. 攻方可执行 0..N 次法宝或流派反应，点选 pass 后切入 stage='defender_react'；
 * 3. 守方可执行 0..N 次反应，点选 pass 后裁定胜负：若为夺宝攻方胜则直接截胡结案，否则进入 stage='defeat_choice'。
 */
export interface CombatState {
  kind: 'active_attack' | 'snatch';
  attackerId: string;
  defenderId: string;
  snatchCard: CardInstance | null;
  attackerDice: [number, number];
  defenderDice: [number, number];
  attackerReactionBonus: number;
  defenderReactionBonus: number;
  attackerRerolled: boolean;
  defenderRerolled: boolean;
  attackerTalismanUsed: boolean;
  defenderTalismanUsed: boolean;
  stage: 'attacker_react' | 'defender_react' | 'defeat_choice';
  winnerId: string | null;
  loserId: string | null;
}

/** 坊市明拍上下文 */
export interface AuctionState {
  initiatorId: string;
  selectedCard: CardInstance | null;
  activeBidderIds: string[];
  currentTurnPlayerId: string;
  highestBidderId: string | null;
  highestBid: number;
  minNextBid: number;
}

/** 问鼎天劫渡劫决策上下文（允许玩家自由勾选献祭法宝组合或直接激发东皇残钟） */
export interface TribulationState {
  playerId: string;
  rolledDice: [number, number] | null;
}

/** 权威端完整玩家状态 */
export interface PlayerFullState {
  id: string;
  name: string;
  seatIndex: number;
  isBot: boolean;
  botProfile: AiProfileId;
  lineageId: LineageId;
  lineageLevel: 1 | 2 | 3;
  lineageBranch: LineageBranch | null;
  realmIndex: number;
  daoBase: number;
  alive: boolean;
  nodeId: string;
  /** 内圈连续原地闭关回合计数：回宗门/开局置 0，每在内圈开始正常回合 +1；1..3 可原地闭关，>=4 强制出山 */
  innerStayTurns: number;
  qi: number;
  mana: number;
  stones: number;
  herbs: number;
  /** 宗门遁令持有数（上限 1 枚：开局 1 枚，进入内圈宗门补满至 1 枚，被攻/夺宝开战前可掷 1D6>=3 突围免战） */
  escapeTokens: number;
  skipNextTurn: boolean;
  /** 蛮荒霸体夺宝胜替代惩罚：下回合少抽 2 张牌 */
  drawPenaltyNextTurn: number;
  tribulationPending: boolean;
  poisonedBy: string | null;
  hand: CardInstance[];
  /** 当回合已打出的普通法术暂存区（严格遵循规则 2：回合末手牌与普通法术一并归入个人弃牌堆，防同回合无限重洗） */
  playedCards: CardInstance[];
  deck: CardInstance[];
  discard: CardInstance[];
  treasures: EquippedTreasure[];
  trophies: TrophyItem[];
  /** 单回合临时标记集（每次轮到本人回合开始执行 resetTurnFlags 时统一清零复位） */
  turnFlags: {
    /** 本回合是否已完成移动阶段选格落子 */
    hasMoved: boolean;
    /** 本回合是否已执行过灵力冲关（用于限定丹修与多宝天君每回合首次冲关减费被动） */
    breakthroughUsed: boolean;
    /** 本回合是否已发起过外圈距离 <=1 的主动进攻（每回合限 1 次） */
    activeAttackUsed: boolean;
    /** 本回合累计斩杀外圈妖兽只数（供斩妖剑气结算额外灵石加成） */
    slainMonsterCount: number;
    /** 本回合已打出的《斩妖剑气》激活层数（后续每次斩杀妖兽即时额外获赠对应数量灵石） */
    zhanyaoBonusActiveCount?: number;
    /** 本回合是否已有斩妖或主动挑战战绩（用于剑修本命卡《养剑术》和平加成判定） */
    hasSlainOrAttacked: boolean;
    /** 剑修每回合首次讨伐 >=4 费大妖或主动进攻 -1 法力额度是否已核销 */
    jianDiscountUsed: boolean;
    /** 阵符修 Lv2+ 每回合首次购牌 -1 灵力额度是否已核销 */
    zhenFirstBuyUsed: boolean;
    /** 御剑谪仙（剑修 Lv3-B）每回合途经灵草格顺手采摘 1 株限额是否已用 */
    passHerbPicked: boolean;
    /** 流派主动神通（丹修烧草/施毒、破界巨灵爆宝斩妖、魔修献祭战利品）每回合限 1 次标记 */
    lineageSkillUsed: boolean;
    /** 九窍蕴灵玉主动模式（本回合下一次冲关灵力消耗 -4）暂存减免值 */
    jiuqiaoQiDiscount: number;
    /** 奇遇选项惩罚：本回合禁止主动对其他修士发起 PVP 进攻 */
    disablePvpAttack: boolean;
    /** 本回合已主动激发过的法宝实例 ID 列表（防极薄牌库同回合反复重抽重装双过牌法宝构成无限刷灵石永动机） */
    activatedTreasureIds?: string[];
  };
}

export type AiProfileId = 'ascension' | 'aggressor' | 'alchemist' | 'collector';
export type VictoryReason = 'nascent_soul_ascension' | 'last_survivor';

/** 权威端持有的完整对局状态（仅单机本机或联机房主内存持有，绝不直接发往客机） */
export interface FullGameState {
  matchId: string;
  /** Mulberry32 无符号 32 位当前种子快照，随存档一并持久化，杜绝读档重掷骰子（Save-Scumming） */
  rngState: number;
  playerCount: number;
  /** 全局大轮次计数（从 1 开始，顺位绕回首席时 +1；4 人局健康完局均值约 15 轮） */
  round: number;
  activePlayerIndex: number;
  phase: GamePhase;
  players: PlayerFullState[];
  /** 地图各节点当前剩余可采集灵草株数（每大轮初在外圈 9 个非坊市动态格中随机刷新 3 株明置灵草） */
  nodeHerbs: Record<string, number>;
  /** 外圈各节点当前是否刷有未触发的大荒奇遇迷雾（每大轮初在外圈无草动态格随机刷新 4 处，停留触发后清除） */
  nodeEncounters: Record<string, boolean>;
  /** 中央牌列原位补牌单调递增序号（用于精准识别在场最久的旧牌） */
  nextRowSeq: number;
  /** 当前对局 AI 难度档位与可选九天劫数挑战词条 */
  aiDifficulty?: AiDifficulty;
  challengeModifiers?: ChallengeModifiers;
  /** 地面掉落资源（死于天劫或奇遇淘汰时灵石/灵草掉落在原地格，后续任意停留或瞬移至该格者自动拾取） */
  groundDrops: Record<string, { stones: number; herbs: number }>;
  /** 万宝拍卖宝船当前所在外圈节点 ID（开局置于北冥仙城 O-12，每回合末含被跳过回合顺时针走 1 格） */
  auctionTokenNodeId: string;
  /** 内圈宗门暗牌堆（24 张，无弃牌堆；买完即止，对应内圈仅限前期过渡发育的规则定位） */
  innerDeck: CardInstance[];
  /** 内圈宗门常驻明牌展示列（固定补至 3 格，仅身处 I-1..I-4 的玩家可用灵力购买） */
  innerRow: CardInstance[];
  /** 外圈大荒暗牌堆（54 张 = 20 法术 + 12 法宝 + 22 妖兽；耗尽时重洗 outerDiscard 循环） */
  outerDeck: CardInstance[];
  /** 外圈大荒常驻明牌展示列（固定补至 6 格，宝船每次进坊市时淘汰 index=0 最旧 1 张补新） */
  outerRow: CardInstance[];
  /** 外圈中央弃牌堆（存放坊市汰旧牌以及玩家升级功法消耗掉的实体妖兽战利品） */
  outerDiscard: CardInstance[];
  /** 万宝坊市稀有暗牌堆（18 张仙丹/至宝/上古秘术） */
  auctionDeck: CardInstance[];
  /** 坊市常驻翻开展示槽（固定 3 格供起拍人挑选，流拍时淘汰最旧 1 张补新） */
  auctionRow: CardInstance[];
  auctionDiscard: CardInstance[];
  /** 大荒奇遇事件 ID 队列（16 种双选事件，结算后置底循环；阵符修触发时暗翻顶部 2 张选 1） */
  encounterDeck: string[];
  /** 全局放逐区（公开可见：存放洗髓删掉的废牌、激发消耗掉的一次性法宝与仙丹） */
  banishedCards: CardInstance[];
  /** 后进先出（LIFO）挂起二次选择栈：非空时优先阻塞主阶段，直至栈顶交互完成弹出 */
  pendingChoices: PendingChoice[];
  snatchWindow: SnatchWindowState | null;
  tokenEscapeWindow: TokenEscapeWindowState | null;
  combat: CombatState | null;
  auction: AuctionState | null;
  tribulation: TribulationState | null;
  winnerId: string | null;
  victoryReason: VictoryReason | null;
}

/** 裁剪后的单名玩家视图：他人手牌 ID 与所有未翻抽牌堆顺序已被彻底剥离 */
export interface PlayerProjectedState extends Omit<PlayerFullState, 'hand' | 'deck'> {
  handCount: number;
  /** 仅当 viewerId === id 时返回本人手牌数组；观察他人时恒为 null */
  hand: CardInstance[] | null;
  deckCount: number;
  /** 仅当 viewerId === id 时返回本人抽牌堆按 cardId 聚合的张数字典（不暴露顺序） */
  deckCardCounts: Record<string, number> | null;
}

/**
 * 面向前端 UI / 客机网络下发的安全防透视视图（规则 9）。
 * 与 FullGameState 的关键差异：中央四组暗牌库仅保留 Count 整数，他人手牌恒为 null，本人抽牌堆仅给无序频次统计。
 */
export interface PlayerView {
  viewerId: string;
  matchId: string;
  stateVersion: number;
  playerCount: number;
  round: number;
  activePlayerIndex: number;
  priorityPlayerId: string | null;
  phase: GamePhase;
  players: PlayerProjectedState[];
  nodeHerbs: Record<string, number>;
  nodeEncounters: Record<string, boolean>;
  groundDrops: Record<string, { stones: number; herbs: number }>;
  auctionTokenNodeId: string;
  innerDeckCount: number;
  innerRow: CardInstance[];
  outerDeckCount: number;
  outerRow: CardInstance[];
  outerDiscardCount: number;
  auctionDeckCount: number;
  auctionRow: CardInstance[];
  auctionDiscardCount: number;
  encounterDeckCount: number;
  banishedCount: number;
  banishedCards: CardInstance[];
  /** 若挂起选择含阵符修暗翻 2 张奇遇，非本人视角下隐藏具体 encounterIds */
  pendingChoice: PendingChoice | null;
  snatchWindow: SnatchWindowState | null;
  tokenEscapeWindow: TokenEscapeWindowState | null;
  combat: CombatState | null;
  auction: AuctionState | null;
  tribulation: TribulationState | null;
  aiDifficulty?: AiDifficulty;
  challengeModifiers?: ChallengeModifiers;
  /** 仅当 viewerId === priorityPlayerId 时填充本人当前可执行的所有合法动作，供前端 UI 零规则重复计算直接高亮渲染 */
  legalActions: GameAction[];
  winnerId: string | null;
  victoryReason: VictoryReason | null;
}
