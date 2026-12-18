// 玩家与 AI 标准输入动作契约（Discriminated Union）。
// 设计原则：UI 与 AI 仅从 engine.getLegalActions 返回的合法动作集合中点选派发，
// 从输入源头消除越界与非法参数组合，权威端仅需在边界做一次归属核验。

import type { LineageBranch } from './types';

export type GameAction =
  | {
      /** 移动阶段：选择合法落点及经过路径（用于御剑谪仙路过采草精确判定） */
      type: 'MOVE';
      playerId: string;
      targetNodeId: string;
      path: string[];
    }
  | {
      /** 行动阶段：从手牌打出一张法术或装备一件常驻法宝 */
      type: 'PLAY_CARD';
      playerId: string;
      instanceId: string;
    }
  | {
      /** 行动阶段：主动弃置一件场上循环法宝（仅腾出槽位，不触发主动弃置效果） */
      type: 'UNEQUIP_CYCLE_TREASURE';
      playerId: string;
      instanceId: string;
    }
  | {
      /** 行动阶段：激发场上资源法宝的主动效果（循环法宝进弃牌堆，一次性法宝放逐） */
      type: 'ACTIVATE_TREASURE';
      playerId: string;
      instanceId: string;
      /** 仙丹与九窍蕴灵玉支持模式参数，如九窍选 'discount' | 'herb' */
      mode?: 'discount' | 'herb';
    }
  | {
      /** 行动阶段：花费灵力从当前所在环（内圈 3 格 / 外圈 6 格）购买非妖兽牌 */
      type: 'BUY_CARD';
      playerId: string;
      instanceId: string;
    }
  | {
      /** 行动阶段：在外圈花费法力斩杀外圈 6 格中的妖兽 */
      type: 'SLAY_MONSTER';
      playerId: string;
      instanceId: string;
    }
  | {
      /** 行动阶段：灵力冲关晋升下一小阶/大境（或结丹后期提交元婴引劫），可额外烧灵草抵扣 3 灵力/株 */
      type: 'BREAKTHROUGH';
      playerId: string;
      burnHerbs: number;
      useTreasureInstanceId?: string;
    }
  | {
      /** 行动阶段：消耗指定最小满足战利品子集升级流派功法（Lv2 或 Lv3 双分支 A/B） */
      type: 'UPGRADE_LINEAGE';
      playerId: string;
      targetLevel: 2 | 3;
      branch?: LineageBranch;
      trophyIds: string[];
    }
  | {
      /** 行动阶段：发动流派专属主动神通（九转丹圣烧草、毒蛊药王下毒、魔修Lv2献祭战利品、破界巨灵爆法宝秒怪） */
      type: 'USE_LINEAGE_SKILL';
      playerId: string;
      subAction: 'dan_qi' | 'dan_heal' | 'dan_poison' | 'mo_sacrifice' | 'qi_slay';
      targetPlayerId?: string;
      trophyId?: string;
      treasureInstanceId?: string;
      monsterInstanceId?: string;
    }
  | {
      /** 行动阶段：在外圈花费法力主动攻击距离 <= 1 格的外圈存活玩家 */
      type: 'INITIATE_PVP';
      playerId: string;
      targetPlayerId: string;
    }
  | {
      /** 行动阶段：主动结束本回合行动，支持可选保留 1 张当前手牌带入下一回合蓄力，其余手牌进弃牌堆并推进拍卖宝船 */
      type: 'END_TURN';
      playerId: string;
      keepCardInstanceId?: string;
    }
  | {
      /** 挂起子状态响应：阵符修从暗翻的 2 张奇遇中选 1 张结算（另一张置底） */
      type: 'RESOLVE_ENCOUNTER_PICK';
      playerId: string;
      encounterId: string;
    }
  | {
      /** 挂起子状态响应：在当前奇遇卡中选择选项 A（稳健）或选项 B（搏高回报） */
      type: 'RESOLVE_ENCOUNTER_OPTION';
      playerId: string;
      choice: 'A' | 'B';
    }
  | {
      /** 挂起子状态响应：按要求从手牌弃置指定卡牌（如卜算天机抽 1 后弃 1） */
      type: 'RESOLVE_DISCARD_HAND';
      playerId: string;
      instanceIds: string[];
    }
  | {
      /** 挂起子状态响应：洗髓或删牌法术从手牌/弃牌堆选择 0..N 张牌永久放逐 */
      type: 'RESOLVE_BANISH_CARDS';
      playerId: string;
      instanceIds: string[];
    }
  | {
      /** 挂起子状态响应：缩地成寸选择外圈 1~2 步目标格瞬移（或不瞬移传 null） */
      type: 'RESOLVE_TELEPORT';
      playerId: string;
      targetNodeId: string | null;
    }
  | {
      /** 挂起子状态响应：偷天换日诀或奇遇密室免费从外圈牌列拿取 1 张符合条件的非妖兽牌 */
      type: 'RESOLVE_CLAIM_OUTER_CARD';
      playerId: string;
      instanceId: string | null;
    }
  | {
      /** 挂起子状态响应：毒蛊药王目标选择支付 2 灵石消灾，或拒付承受挂毒 */
      type: 'RESOLVE_POISON_RESPONSE';
      playerId: string;
      payStones: boolean;
    }
  | {
      /** 挂起子状态响应：PVP 胜者在败者选择重伤损道后，选择掠夺其 1 株灵草或指定 1 张战利品 */
      type: 'RESOLVE_LOOT_CHOICE';
      playerId: string;
      lootType: 'herb' | 'trophy' | 'public_stone';
      trophyId?: string;
    }
  | {
      /** 场外夺宝窗口响应：外圈相邻玩家宣告“跳过下一回合杀人夺宝”或放弃让过 */
      type: 'DECLARE_SNATCH';
      playerId: string;
      snatch: boolean;
    }
  | {
      /** 开战前宗门遁令突围响应：被攻击方或被夺宝原买家选择是否捏碎 1 枚遁令投 1D6>=3 免战突围 */
      type: 'USE_ESCAPE_TOKEN';
      playerId: string;
      useToken: boolean;
    }
  | {
      /** PVP 2D6 决斗反应窗口：激发战斗法宝、诛仙剑狂重投单骰、神符天师焚符、破界巨灵爆法宝，或结束反应 */
      type: 'COMBAT_REACT';
      playerId: string;
      reactionType: 'treasure' | 'jian_reroll' | 'zhen_burn_spell' | 'qi_Detonate' | 'pass';
      instanceId?: string;
      dieIndex?: 0 | 1;
    }
  | {
      /** PVP 战败强制逃脱选择：破财消灾移至外圈空格、重伤损道退回内圈，或放逐护身玉牌/东皇残钟免罚 */
      type: 'CHOOSE_DEFEAT_OUTCOME';
      playerId: string;
      outcome: 'pay_escape' | 'heavy_injury' | 'prevent_treasure';
      targetOuterNodeId?: string;
      targetInnerNodeId?: string;
      treasureInstanceId?: string;
    }
  | {
      /** 坊市拍卖阶段 1：起拍人从坊市展示槽中选定 1 张稀有牌起拍 */
      type: 'AUCTION_SELECT_CARD';
      playerId: string;
      instanceId: string;
    }
  | {
      /** 坊市拍卖阶段 2：外圈存活玩家顺时针明拍出价或放弃（pass） */
      type: 'AUCTION_PLACE_BID';
      playerId: string;
      bid: number | null;
    }
  | {
      /** 元婴雷劫阶段：回合初选择献祭 0..N 件常驻法宝（每件+2）掷骰渡劫，或战败后激发东皇残钟逆天改命 */
      type: 'RESOLVE_TRIBULATION';
      playerId: string;
      sacrificeTreasureIds?: string[];
      useDonghuangInstanceId?: string;
    };
