// 结构化视觉演出事件流契约（GameEvent[]）。
// 架构目的：规则引擎每次 applyAction 在推进状态的同时产出有序事件数组，
// 前端 PresentationDirector 按队列逐条播放飞牌、粒子、骰子与音效，彻底告别通过 State Diff 猜动画。
// 示例：一次买牌触发夺宝并决斗时，依次产出 CARD_BOUGHT -> SNATCH_DECLARED -> COMBAT_STARTED -> COMBAT_CONCLUDED。
// 联机隐私约束：所有含暗牌信息的事件在广播前均须经过 projectEventsForViewer 按接收者席位脱敏。

import type { LineageBranch, VictoryReason } from './types';

export type GameEvent =
  | {
      /** 玩家回合启动事件：skipped=true 表示因上一轮发起夺宝而消耗跳过标记直接跳至回合末 */
      type: 'TURN_STARTED';
      playerId: string;
      round: number;
      skipped: boolean;
    }
  | {
      /** 抽牌演出事件：非本人视角经 projectEventsForViewer 脱敏后 cardIds 恒为空数组，仅靠 count 播飞牌背动画 */
      type: 'CARDS_DRAWN';
      playerId: string;
      count: number;
      cardIds: string[];
      shuffledDiscard: boolean;
    }
  | {
      /** 棋盘走位或缩地成寸瞬移事件：path 含完整起止节点序列（如 ['I-1', 'O-1', 'O-2']），用于棋子逐格连跳 */
      type: 'PLAYER_MOVED';
      playerId: string;
      fromNodeId: string;
      toNodeId: string;
      path: string[];
      isTeleport: boolean;
    }
  | {
      /** 灵力/法力/灵石/灵草/道基数值增减事件：前端据此在对应席位头像或资源槽弹出飘字与粒子 */
      type: 'RESOURCE_CHANGED';
      playerId: string;
      qiDelta?: number;
      manaDelta?: number;
      stonesDelta?: number;
      herbsDelta?: number;
      daoBaseDelta?: number;
      reason: string;
    }
  | {
      /** 手牌打出事件：equippedAsTreasure=true 时卡牌飞入面前常驻法宝坞，false 时飞向中央化灵消散 */
      type: 'CARD_PLAYED';
      playerId: string;
      cardId: string;
      instanceId: string;
      equippedAsTreasure: boolean;
    }
  | {
      /** 中央牌列购卡事件：外圈购入时若后续跟有夺宝窗口，卡牌暂悬于桌面待夺宝裁定归属 */
      type: 'CARD_BOUGHT';
      playerId: string;
      cardId: string;
      costPaid: number;
      ring: 'inner' | 'outer';
    }
  | {
      /** 卡牌永久放逐事件：触发水墨焚毁消融 Shader 演出（洗髓删牌、一次性法宝激发或大梦千秋功） */
      type: 'CARDS_BANISHED';
      playerId: string;
      cardIds: string[];
      reason: string;
    }
  | {
      /** 外圈斩妖成功事件：触发飞剑斩击粒子、妖兽牌化为战利品飞入玩家战利品匣 */
      type: 'MONSTER_SLAIN';
      playerId: string;
      monsterCardId: string;
      manaPaid: number;
    }
  | {
      /** 流派功法晋升与 Lv3 双分支转职事件：branch 为 'A' | 'B' 时解锁永久高阶称号与神通 */
      type: 'LINEAGE_UPGRADED';
      playerId: string;
      level: 2 | 3;
      branch: LineageBranch | null;
    }
  | {
      /** 九阶破境事件：tribulationStarted=true 表示结丹后期已挂上护道引劫标记，桌面切入雷云压顶氛围 */
      type: 'REALM_CHANGED';
      playerId: string;
      fromRealm: number;
      toRealm: number;
      tribulationStarted: boolean;
    }
  | {
      /** 大荒奇遇结算事件：rolledDice 非 null 时前端先播双骰检定动画再揭晓奖惩 */
      type: 'ENCOUNTER_RESOLVED';
      playerId: string;
      encounterId: string;
      choice: 'A' | 'B';
      rolledDice: [number, number] | null;
      succeeded: boolean;
    }
  | {
      /** 场外玩家宣告“跳过下一回合杀人夺宝”事件：触发夺宝警报音效与对决切镜 */
      type: 'SNATCH_DECLARED';
      snatcherId: string;
      buyerId: string;
      cardId: string;
    }
  | {
      /** 1v1 零手牌决斗开场事件：同步展示双方初始 2D6 掷骰点数并展开决斗卷轴 */
      type: 'COMBAT_STARTED';
      kind: 'active_attack' | 'snatch';
      attackerId: string;
      defenderId: string;
      attackerDice: [number, number];
      defenderDice: [number, number];
    }
  | {
      /** 战中法宝或神通反应事件：powerDelta 记录本次反应带来的净战力跳升，驱动天平倾斜与震屏 */
      type: 'COMBAT_REACTION_USED';
      playerId: string;
      reactionType: string;
      cardId?: string;
      powerDelta: number;
    }
  | {
      /** 决斗胜负裁定事件：snatchSucceeded=true 表示夺宝者成功截胡卡牌且原买家免除额外逃脱惩罚 */
      type: 'COMBAT_CONCLUDED';
      winnerId: string;
      loserId: string;
      attackerPower: number;
      defenderPower: number;
      snatchSucceeded: boolean;
    }
  | {
      /** 战败逃脱落地事件：记录败者破财消灾移往外圈空格、重伤退回宗门或激发免罚法宝 */
      type: 'PLAYER_DEFEAT_ESCAPED';
      playerId: string;
      outcome: 'pay_escape' | 'heavy_injury' | 'prevent_treasure';
      toNodeId: string;
    }
  | {
      /** 道基归零淘汰事件：killerId 非 null 表示被玩家击杀全额缴获，null 表示陨落于天劫/奇遇掉落原地 */
      type: 'PLAYER_ELIMINATED';
      playerId: string;
      killerId: string | null;
    }
  | {
      /** 回合末万宝楼船顺时针推演 1 格事件：triggeredMarket=true（每 4 人次踏入坊市格）时衔接拍卖流程 */
      type: 'AUCTION_CLOCK_MOVED';
      fromNodeId: string;
      toNodeId: string;
      triggeredMarket: boolean;
    }
  | {
      /** 坊市明拍落槌或流拍事件：winnerId 非 null 时拍品飞入胜者个人抽牌堆顶 */
      type: 'AUCTION_CONCLUDED';
      cardId: string | null;
      winnerId: string | null;
      paidStones: number;
    }
  | {
      /** 元婴雷劫掷骰事件：totalScore >= 9（或东皇残钟兜底）触发全屏紫电化金莲飞升演出 */
      type: 'TRIBULATION_ROLLED';
      playerId: string;
      dice: [number, number];
      totalScore: number;
      succeeded: boolean;
    }
  | {
      /** 终局胜利宣告事件：区分【大道飞升】与【唯我独尊】两类结算画面与 Steam 成就 */
      type: 'GAME_WON';
      winnerId: string;
      reason: VictoryReason;
    };
