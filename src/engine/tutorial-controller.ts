// 渐进式新手序章《初入仙门》与四大《问道试炼》残局状态编排控制器（src/engine/tutorial-controller.ts，L2 引擎教学编排层）。
// 设计原则：
// 1. 零假规则模拟：所有教学关卡均基于真实的 createGame / applyAction / getLegalActions 纯函数引擎运行，玩家在真星盘与真手牌中实操通关；
// 2. 实现标准 GameTransport 接口：使得前端牌桌无需编写任何“教学特判分支”，仅叠加一层轻量指引横幅即可无缝驱动序章与残局试炼。
//
// 五大教学与残局关卡（1 序章 + 4 核心机制解谜试炼）精细数值设计图纸（供后续维护配表或扩充新流派试炼核对）：
// 1. 序章《初入仙门 · 四步证道》（`stageId = 'prologue'`）：
//    - 设计意图：让从未接触过 DBG 或星盘跑团的新玩家在 180 秒内亲手体验“出山采草 -> 打牌装宝 -> 飞剑斩妖 -> 渡过九天元婴雷劫飞升”的完整高潮正反馈！
//    - 盘面预设：玩家扮演【太白剑修】立于内圈宗门 `I-1`，修为预设为第九阶【结丹后期（`realmIndex = 8`）】，身怀 `2` 株灵草；正北山门 `O-1` 恰好刷有 `1` 株野生灵草；
//      手牌配齐：`《养剑术》+ 2×《吞天造化功》(+10灵) + 《万剑诀》(+4法) + 万宝镇教至宝《东皇残钟》`；外圈首槽驻有 3 法力妖兽 `《嗜血狂狼》`；
//    - 四步通关动线：
//      ① 移动阶段：从 `I-1` 走 1 步踏出 `O-1 苍梧山门`，自动采得第 3 株灵草（凑齐元婴引劫所需的 `3` 草且满足“身处外圈”硬前提）；
//      ② 行动阶段：打光手牌获得充沛灵力/法力并将《东皇残钟》装入右侧常驻法宝坞，顺手斩杀《嗜血狂狼》感受飞剑破空与战利品落袋；
//      ③ 引动雷劫：点击右侧【⚡ 破境冲关 → 元婴雷劫】进入护道期（回合自动结束，陪练木人走完 1 回合后轮回玩家）；
//      ④ 证道飞升：在弹出的 `TRIBULATION_DECISION` 雷劫台中点击【放逐东皇残钟 → 100% 直接大道飞升获胜】，劈落金色仙雷通关！
// 2. 试炼一《洗髓与烧草破境》（`stageId = 'trial_cleanse'`）：
//    - 教学核心：教会玩家 DBG 最关键的“删基础废牌提纯牌库（洗髓）”以及本作独创的“冲关时主动多烧 1 株灵草代替 3 点灵力”技巧！
//    - 盘面算账：玩家为练气后期（`realmIndex = 2` -> 破筑基需 `6 灵 + 1 草`），手头有 `2` 株灵草，但手牌仅有 `《凝神洗髓术》(+1灵+放逐1基础牌) + 2×《吐纳诀》(+2灵)` 共 `3` 点灵力；
//    - 唯一正解：打完 3 张手牌（途中放逐弃牌堆第 1 张基础牌）攒得 `3` 灵力 -> 点击【🌿 破境冲关 → 筑基初期 (耗3灵+2草·烧1草抵3灵)】跨入筑基 -> 在紧接着触发的“筑基大境洗髓奖励”中再放逐第 2 张基础牌，达成 `realmIndex >= 3 && banishedCount >= 2`！
// 3. 试炼二《坊市东道主竞拍》（`stageId = 'trial_auction'`）：
//    - 教学核心：教会玩家利用万宝楼船时钟预判占格，用“坊市格东道主成交实付 -1 灵石”特权在同资金下绝杀竞争对手，并理解“拍得至宝直置牌库顶”的战略爆发力！
//    - 盘面算账：玩家在 `O-2` 握有 `3` 枚灵石，万宝楼船同样泊于 `O-2`（回合末顺时针走 1 格即踏入 `O-3 东海云市` 开拍！）；外圈劲敌韩立在 `O-5` 同样握有 `3` 枚灵石且必会跟拍到 `3` 石；
//    - 唯一正解：走 1 步踩上 `O-3 东海云市` 成为坊市东道主 -> 结束回合触发万宝盛会 -> 挑选《筑基灵丹》起拍 -> 当韩立叫到 `3` 灵石时，果断叫出【出价 4 灵石】（因享东道主 `-1` 石折扣，实付仅需 `3` 石！），一锤定音拿下灵丹置入牌库顶！
// 4. 试炼三《猎妖夺材双途转职》（`stageId = 'trial_branch'`）：
//    - 教学核心：教会玩家阅读右下功法面板常驻的“晋升经验与三色材料条件”，按需狩猎外圈对应材料大妖完成 Lv3 双分支永久转职！
//    - 盘面算账：玩家为 `Lv2` 剑修，战利品匣已有 `2经验·玄铁`；手牌拥有《万剑诀》等高法力牌，外圈陈列着 `《太古玄铁剑傀》(2经·玄铁)` 与 `《千年青木树妖》(2经·灵蕴)`；
//    - 双路正解：打出法力牌后，斩杀剑傀即可凑齐 `4经 + 玄铁×2` 转职【诛仙剑狂（战中重投骰子）】，或斩杀树妖凑齐 `4经 + 玄铁+灵蕴` 转职【御剑谪仙（路过顺手采草）】，任选其一晋升 `Lv3` 即刻过关！
// 5. 试炼四《千里截劫破护道》（`stageId = 'trial_tribulation'`）：
//    - 教学核心：教会玩家本作终局最刺激的围猎规则——当领跑对手挂上 `[护道]` 准备下回合渡元婴劫时，只要击败他迫使其通过【破财消灾】【护身玉牌】或【宗门遁令】离开原格，其元婴渡劫当场中断！（唯独【东皇残钟】原地免罚能保住护道）。
//    - 盘面算账：相邻格 `O-6` 的玄骨上人已挂上 `tribulationPending = true`（持有 4 灵石、0 遁令），玩家扮演满级【血海魔尊】镇有《番天古印》；
//    - 唯一正解：打出《万剑诀》攒够法力 -> 点击【⚔️ 主动决斗挑战【玄骨上人】】 -> 战中祭出番天古印将其击败 -> 玄骨上人破财逃往外圈空格导致 `tribulationPending` 归 `false`，截劫大功告成！
//
// 单向分层洁净度说明（L2 纯度守卫）：
// - 本文件位于 `src/engine/tutorial-controller.ts`（L2 引擎层），严禁向上反向 `import` 处于 L3 的 `src/ai/*`；
// - 下方内置的 `chooseTutorialBotAction` 仅用 25 行纯 L2 确定性规则即可完美扮演各试炼中的陪练对手（如试炼二韩立稳定跟价至 3 石、试炼四玄骨上人战败稳定选破财逃脱），
//   既保障了 `L0 -> L1 -> L2 -> L3 -> L4 -> L5 -> L6` 单向依赖零环路，又令残局解谜体验 100% 稳定可预期！
//
// `TutorialTransport` 与正式 `LocalTransport` 的行为异同对照表：
// 1. 相同点（保证上层 `<GameTable />` 零感知零分支复用）：
//    - 同样实现 `GameTransport` 窄接口（`mode = 'local'`，`getLocalPlayerId() === 'human_0'`，`sendAction`、`onSync`、`disconnect`）；
//    - 每步动作同样经过 `applyAction` 纯函数跃迁并调用 `buildProjectedPlayerView` + `projectEventsForViewer` 产出标准 `StateSyncEnvelope`，
//      因此剑虹斩妖、雷劫金莲、扇形飞牌、音效与富文本悬停战报在教学局中 100% 原汁原味生效！
// 2. 刻意隔离的差异点（防教学残局污染玩家正式单机存档与生涯胜率）：
//    - 不挂载 `persistSinglePlayerSnapshot` 自动存档钩子：玩家在试炼殿半途退出时，绝不会覆盖其正在进行到第 12 轮的正式单机秘境存档！
//    - 不走常规对局 `settleFinishedMatchToProfile` 刷总胜率（除了序章打到 `GAME_OVER` 外，4 道残局在达成特定战术目标瞬间即判定 `cleared = true`），
//      统一由 `TutorialTrialScreen` 监听 `prompt.cleared` 调用专用的 `markTutorialOrTrialCleared(stageId)` 幂等发放道果经验与限定荣誉外观；
//    - AI 响应延迟缩短至轻快的 `260ms`，使序章第 3 步引动雷劫后陪练木人秒过回合，无需漫长等待即可直接迎接第 4 步九天元婴雷劫飞升大高潮！
//
// 导师动态进度判定函数（`evaluateTutorialProgress`）幂等性契约：
// - 该函数为无副作用纯查询：仅根据当前关卡 `stageId` 与只读 `PlayerView` 推导当前所处阶段标题、操作指引文案及 `cleared` 通关布尔值；
// - 即便玩家在任意一步反复悬停、切中英文或点击重置本关，均能即时返回精确匹配当前盘面的中英双语导师提示。
//
// 新增教学或流派专属残局试炼扩展指南（供后续 DLC 增加新流派教学时遵守）：
// 1. 配表注册：先在 `data/core/tutorials.json` 追加新关卡的 `id`、`kind`、双语标题副标题与奖励说明；
// 2. 初始盘面构造（`createTutorialGameState`）：
//    - 必须先调用标准 `createGame({ matchId, seed, seats })` 生成合法的完整牌堆、玩家初始属性与 RNG 状态，再在此基础上局部覆盖 `hand / nodeId / realmIndex / outerRow`；
//    - 严禁手写残缺的 `FullGameState` 字面量（否则容易遗漏 `turnFlags` 或 `enteredSeq` 导致引擎动作校验报错）；
//    - 所有覆写进 `hand`、`discard`、`treasures`、`outerRow` 或 `auctionRow` 的 `cardId` 必须真实存在于 `data/core/cards/*.json` 配表中（由 `tests/v03-commercial-systems.test.ts` 自动巡检守护！）。
// 3. 通关判定编写（`evaluateTutorialProgress`）：
//    - 仅基于投影后的只读 `PlayerView` 公开字段（如 `self.realmIndex`、`self.lineageLevel`、`view.banishedCount`、`self.deckCardCounts` 或对手的 `tribulationPending`）判断通关，
//      确保判定条件与玩家在牌桌上肉眼可见的战果 100% 同步吻合。
// 4. 陪练傀儡响应（`chooseTutorialBotAction`）：
//    - 保持确定性无随机分支选择，使玩家每次点击【🔄 重置本关】重打时，陪练对手的出价与逃脱路线均完全一致，形成纯粹的逻辑解谜乐趣。
//
// 数据样例（试炼二东道主竞拍算账闭环）：
// - 初始：`human_0` 在 `O-2`（3 石），`ai_1` 韩立在 `O-5`（3 石），宝船在 `O-2`；
// - 玩家走 1 步至 `O-3`（坊市格）并结束回合 -> 宝船顺时针推进 1 格踏入 `O-3` 触发 `AUCTION_SELECT`；
// - 玩家选定《筑基灵丹》-> 韩立按 `chooseTutorialBotAction` 出价 `3` 石 -> 玩家因驻留坊市格享东道主实付 `-1` 石优惠，`getLegalAuctionBidActions` 允许其最高叫出 `4` 石（实付 `4 - 1 = 3` 石）完成绝杀！

import tutorialsRaw from '../../data/core/tutorials.json';
import type { GameAction } from '../shared/actions';
import type { GameTransport, StateSyncEnvelope, TransportConnectionStatus } from '../shared/transport';
import type { CardInstance, FullGameState, PlayerView } from '../shared/types';
import {
  applyAction,
  createGame,
  getLegalActions,
  getPriorityPlayerId,
  projectEventsForViewer,
} from './index';
import { buildProjectedPlayerView } from './core/view-projection';

export interface TutorialStageConfig {
  id: 'prologue' | 'trial_cleanse' | 'trial_auction' | 'trial_branch' | 'trial_tribulation';
  kind: 'prologue' | 'trial';
  titleZh: string;
  titleEn: string;
  subtitleZh: string;
  subtitleEn: string;
  rewardDescZh: string;
  rewardDescEn: string;
}

export const TUTORIAL_STAGES: TutorialStageConfig[] = tutorialsRaw as TutorialStageConfig[];

export interface TutorialDynamicPrompt {
  stepLabelZh: string;
  stepLabelEn: string;
  instructionZh: string;
  instructionEn: string;
  cleared: boolean;
}

/** 构造单张教学预设实体卡实例（样例：`card('in_xisui', '1')` -> `{ instanceId: 'in_xisui_tut_1', cardId: 'in_xisui' }`） */
function card(cardId: string, tag: string): CardInstance {
  return { instanceId: `${cardId}_tut_${tag}`, cardId };
}

/**
 * 按指定教学关卡 ID 构建 100% 确定性的初始残局或飞升序章状态（L2 纯引擎层，零外部 I/O 依赖）：
 * - `prologue`：浓缩 4 步体验“1 步跨山门出宗采草 → 打剑修本命牌攒灵 → 引九霄雷劫护道 → 祭东皇残钟渡劫飞升”；
 * - `trial_cleanse`：演练《凝神洗髓术》精准放逐废牌抽回高灵牌，结合“主动多烧 1 株灵草抵 3 点灵力”越级破筑基；
 * - `trial_auction`：演练抢踩 O-3 东海云市坐享“坊市东道主 -1 灵石折扣”，以 3 枚灵石叫出 4 石高价绝杀竞拍；
 * - `trial_branch`：演练讨伐大荒妖兽凑齐经验与材料，抉择 Lv3 双分支（诛仙剑狂 vs 御剑谪仙）公开转职；
 * - `trial_tribulation`：演练用《千里神行符》跃迁追击正在护道渡劫的领跑对手，逼其捏碎遁令或破财移位打断元婴雷劫。
 */
export function createTutorialGameState(stageId: TutorialStageConfig['id']): FullGameState {
  if (stageId === 'prologue') {
    const st = createGame({
      matchId: `tut_prologue_${Date.now()}`,
      seed: 20260301,
      aiDifficulty: 'easy',
      seats: [
        { id: 'human_0', name: '新晋剑修', lineageId: 'jian', isBot: false },
        { id: 'ai_1', name: '陪练木人', lineageId: 'ti', isBot: true, botProfile: 'alchemist' },
      ],
    });
    const p = st.players[0];
    // 序章浓缩四步飞升爽感：玩家身处太初剑宗(I-1)结丹后期(realmIndex=8)，手握 2 株灵草，山门外 O-1 正好刷有第 3 株灵草！
    p.realmIndex = 8;
    p.nodeId = 'I-1';
    p.herbs = 2;
    p.stones = 3;
    p.hand = [
      card('sig_jian', '1'),
      card('out_tuntian', '2'),
      card('out_tuntian', '3'),
      card('out_wanjian', '4'),
      card('auc_donghuang', '5'),
    ];
    st.nodeHerbs = { 'O-1': 1 };
    st.nodeEncounters = {};
    st.outerRow[0] = { instanceId: 'mon_kuanglang#tut', cardId: 'mon_kuanglang', enteredSeq: 1 };
    st.phase = 'TURN_MOVE';
    return st;
  }

  if (stageId === 'trial_cleanse') {
    const st = createGame({
      matchId: `tut_cleanse_${Date.now()}`,
      seed: 20260302,
      aiDifficulty: 'easy',
      seats: [
        { id: 'human_0', name: '问道丹修', lineageId: 'dan', isBot: false },
        { id: 'ai_1', name: '韩立', lineageId: 'jian', isBot: true },
      ],
    });
    const p = st.players[0];
    // 练气后期(2)破筑基初期(3)需 6 灵力 + 1 灵草；手牌总共只够产 3 灵力，但身怀 2 株灵草且手握《凝神洗髓术》！
    p.nodeId = 'O-2';
    p.realmIndex = 2;
    p.qi = 0;
    p.herbs = 2;
    p.turnFlags.hasMoved = true;
    p.hand = [
      card('in_xisui', '1'),
      card('starter_tuna', '2'),
      card('starter_tuna', '3'),
    ];
    p.discard = [card('starter_yuqi', '4'), card('starter_tuna', '5')];
    st.phase = 'TURN_ACTION';
    return st;
  }

  if (stageId === 'trial_auction') {
    const st = createGame({
      matchId: `tut_auction_${Date.now()}`,
      seed: 20260303,
      aiDifficulty: 'normal',
      seats: [
        { id: 'human_0', name: '奇门阵师', lineageId: 'zhen', isBot: false },
        { id: 'ai_1', name: '韩立', lineageId: 'dan', isBot: true, botProfile: 'alchemist' },
        { id: 'ai_2', name: '厉飞雨', lineageId: 'ti', isBot: true },
      ],
    });
    const p = st.players[0];
    const rival = st.players[1];
    // 玩家在 O-2 距东海云市坊市(O-3)仅 1 步，宝船同样在 O-2 即将进港；双方各有 3 枚灵石，唯有踩住坊市东道主(-1石)可叫出 4 石绝杀！
    p.nodeId = 'O-2';
    p.stones = 3;
    p.hand = [card('starter_tuna', '1')];
    rival.nodeId = 'O-5';
    rival.stones = 3;
    st.players[2].nodeId = 'I-3';
    st.players[2].stones = 0;
    st.auctionTokenNodeId = 'O-2';
    st.nodeEncounters = {};
    st.nodeHerbs = {};
    st.auctionRow = [
      { instanceId: 'auc_zhujidan#tut', cardId: 'auc_zhujidan', enteredSeq: 1 },
      { instanceId: 'auc_shanhetu#tut', cardId: 'auc_shanhetu', enteredSeq: 2 },
      { instanceId: 'auc_poyingdan#tut', cardId: 'auc_poyingdan', enteredSeq: 3 },
    ];
    st.phase = 'TURN_MOVE';
    return st;
  }

  if (stageId === 'trial_branch') {
    const st = createGame({
      matchId: `tut_branch_${Date.now()}`,
      seed: 20260304,
      aiDifficulty: 'easy',
      seats: [
        { id: 'human_0', name: '太白剑客', lineageId: 'jian', isBot: false },
        { id: 'ai_1', name: '南宫婉', lineageId: 'dan', isBot: true },
      ],
    });
    const p = st.players[0];
    // 剑修 Lv2，已有 1 件 2经验·玄铁 战利品；再斩杀 1 只 2经验含玄铁或灵蕴的大妖即可凑满 4 经验双材转职 Lv3！
    p.nodeId = 'O-5';
    p.lineageLevel = 2;
    p.realmIndex = 4;
    p.turnFlags.hasMoved = true;
    p.hand = [card('out_wanjian', '1'), card('sig_jian', '2'), card('starter_yuqi', '3')];
    p.trophies = [
      {
        id: 'tut_tr_1',
        cardId: 'mon_jiankui',
        sourceInstanceId: null,
        exp: 2,
        materials: ['xuantie'],
      },
    ];
    st.outerRow[0] = { instanceId: 'mon_jiankui#tut', cardId: 'mon_jiankui', enteredSeq: 1 };
    st.outerRow[1] = { instanceId: 'mon_shuyao#tut', cardId: 'mon_shuyao', enteredSeq: 2 };
    st.phase = 'TURN_ACTION';
    return st;
  }

  // trial_tribulation：千里截劫破护道
  const st = createGame({
    matchId: `tut_trib_${Date.now()}`,
    seed: 20260305,
    aiDifficulty: 'normal',
    seats: [
      { id: 'human_0', name: '血海魔君', lineageId: 'mo', isBot: false },
      { id: 'ai_1', name: '玄骨上人', lineageId: 'dan', isBot: true },
    ],
  });
  const p = st.players[0];
  const boss = st.players[1];
  p.nodeId = 'O-5';
  p.realmIndex = 7;
  p.lineageLevel = 3;
  p.lineageBranch = 'A';
  p.turnFlags.hasMoved = true;
  p.hand = [card('out_wanjian', '1'), card('sig_mo', '2')];
  p.treasures = [
    { instanceId: 'auc_fantianyin#tut', cardId: 'auc_fantianyin', usedThisTurn: false, revealed: true },
  ];

  // 玄骨上人位于相邻格 O-6，正挂着元婴护道标记（tribulationPending=true），无遁令但有 4 枚灵石
  boss.nodeId = 'O-6';
  boss.realmIndex = 8;
  boss.tribulationPending = true;
  boss.escapeTokens = 0;
  boss.stones = 4;
  st.phase = 'TURN_ACTION';
  return st;
}

/** 判定当前教学或试炼残局是否已达成通关目标，并生成当前步骤的精准引导提示 */
export function evaluateTutorialProgress(
  stageId: TutorialStageConfig['id'],
  view: PlayerView,
): TutorialDynamicPrompt {
  const self = view.players.find((p) => p.id === view.viewerId) ?? view.players[0];

  if (stageId === 'prologue') {
    if (view.phase === 'GAME_OVER' && view.winnerId === self.id) {
      return {
        stepLabelZh: '🎉 序章圆满通关',
        stepLabelEn: '🎉 Prologue Cleared!',
        instructionZh: '善哉！你已亲手渡过九天元婴雷劫证道飞升，解锁称号【初问大道】与卡背【青锋剑韵】！',
        instructionEn: 'Congratulations! You ascended to Nascent Soul and unlocked [Dao Initiate] & [Azure Sword]!',
        cleared: true,
      };
    }
    if (view.phase === 'TRIBULATION_DECISION') {
      return {
        stepLabelZh: '第 4 步 · 镇压九天雷劫',
        stepLabelEn: 'Step 4 · Pass Nascent Tribulation',
        instructionZh: '元婴雷劫已降临！点击放逐刚才装备的【东皇残钟】（或献祭法宝）即可 100% 证道飞升获胜！',
        instructionEn: 'Tribulation is here! Banish [Donghuang Bell] (or sacrifice relics) for a 100% guaranteed Ascension!',
        cleared: false,
      };
    }
    if (view.phase === 'TURN_MOVE' && self.nodeId === 'I-1') {
      return {
        stepLabelZh: '第 1 步 · 步出宗门采灵草',
        stepLabelEn: 'Step 1 · Exit Sect Gate & Harvest Herb',
        instructionZh: '点击星盘正北发光的【苍梧山门 (O-1)】走 1 步出山，自动采下第 3 株野生灵草！',
        instructionEn: 'Click glowing [Cangwu Sect Gate (O-1)] on the Star Board to exit 1 step and harvest your 3rd Herb!',
        cleared: false,
      };
    }
    const hasUnplayed = (self.hand?.length ?? 0) > 0;
    if (hasUnplayed) {
      return {
        stepLabelZh: '第 2 步 · 倾泻手牌与装备至宝',
        stepLabelEn: 'Step 2 · Play Spells & Equip Relic',
        instructionZh: '点击底部扇形手牌（或按数字键 1~5），打出灵力/法力牌并将【东皇残钟】装备至右侧常驻法宝坞！',
        instructionEn: 'Click your bottom hand cards (or press 1~5) to gather Qi/Mana and equip [Donghuang Bell]!',
        cleared: false,
      };
    }
    return {
      stepLabelZh: '第 3 步 · 斩妖立威与引动雷劫',
      stepLabelEn: 'Step 3 · Slay Monster & Trigger Tribulation',
      instructionZh: '可先在右上大荒牌列点击【斩杀妖兽】体验飞剑讨伐，随后在右侧修行道途点击【⚡ 破境冲关 → 元婴雷劫】！',
      instructionEn: 'Optionally slay the Outer Monster, then click [⚡ Breakthrough → Tribulation] in the right dock!',
      cleared: false,
    };
  }

  if (stageId === 'trial_cleanse') {
    const cleared = self.realmIndex >= 3 && view.banishedCount >= 2;
    return {
      stepLabelZh: cleared ? '🎉 试炼一通关' : '试炼一 · 洗髓与烧草破境',
      stepLabelEn: cleared ? '🎉 Trial I Cleared' : 'Trial I · Cleanse & Burn Herb',
      instructionZh: cleared
        ? '妙极！你利用《凝神洗髓术》与筑基洗髓奖励放逐了 2 张基础废牌，并靠“烧 1 草抵 3 灵”成功破入筑基！'
        : '提示：① 先打出手牌《凝神洗髓术》（放逐弃牌堆 1 张基础牌）与两张《吐纳诀》攒到 3 灵力；② 在右侧点击【🌿 破境冲关 → 筑基初期 (烧1草抵3灵)】，并在弹出的筑基洗髓框再放逐 1 张基础牌！',
      instructionEn: cleared
        ? 'Cleared! You banished 2 basic cards and burned 1 extra Herb (= 3 Qi) to reach Foundation Early!'
        : 'Hint: 1) Play Cleanse Mantra (banish 1 basic card) + 2 Breath Mantras for 3 Qi; 2) Click [🌿 Breakthrough (Burn 1 Herb)] and banish a 2nd basic card!',
      cleared,
    };
  }

  if (stageId === 'trial_auction') {
    const wonPill =
      (self.deckCardCounts?.auc_zhujidan ?? 0) > 0 ||
      (self.hand ?? []).some((c) => c.cardId === 'auc_zhujidan') ||
      self.treasures.some((t) => t.cardId === 'auc_zhujidan');
    return {
      stepLabelZh: wonPill ? '🎉 试炼二通关' : '试炼二 · 坊市东道主之利',
      stepLabelEn: wonPill ? '🎉 Trial II Cleared' : 'Trial II · Market Host Discount',
      instructionZh: wonPill
        ? '漂亮！你凭借东道主 -1 石特权用 3 枚灵石喊出 4 石高价，将《筑基灵丹》直接收入个人牌库顶！'
        : '提示：① 移动 1 步踏入【东海云市 (O-3)】占住坊市东道主之位；② 打完手牌结束回合让万宝楼船进港；③ 选定《筑基灵丹》起拍并果断喊出【4 灵石】（东道主实付仅 3 石，绝杀对手）！',
      instructionEn: wonPill
        ? 'Cleared! Using the -1 Stone Market Host discount, you bid 4 Stones (paying 3) and placed Foundation Pill on your Deck Top!'
        : 'Hint: 1) Move onto [East Sea Market (O-3)]; 2) End Turn so the Boat triggers Auction; 3) Select [Foundation Pill] and bid 4 Stones (paying only 3)!',
      cleared: wonPill,
    };
  }

  if (stageId === 'trial_branch') {
    const cleared = self.lineageLevel === 3;
    return {
      stepLabelZh: cleared ? '🎉 试炼三通关' : '试炼三 · 猎妖夺材双途转职',
      stepLabelEn: cleared ? '🎉 Trial III Cleared' : 'Trial III · Dual-Branch Ascension',
      instructionZh: cleared
        ? '剑意通神！你已集齐 4 点妖兽经验与双核心材料，成功完成 Lv3 终极分支转职！'
        : '提示：① 打出全部手牌积攒充沛法力；② 在右上大荒牌列斩杀【太古玄铁剑傀】（凑双玄铁转诛仙剑狂）或【千年青木树妖】（凑玄铁+灵蕴转御剑谪仙）；③ 在右下功法面板点击【✨ 永久转职】！',
      instructionEn: cleared
        ? 'Cleared! You assembled 4 EXP + 2 core materials and mastered your Lv3 Sword Branch!'
        : 'Hint: 1) Play hand cards for Mana; 2) Slay an Outer Monster with Iron/Essence; 3) Click [✨ Ascend] in the Lineage panel!',
      cleared,
    };
  }

  // trial_tribulation
  const boss = view.players.find((p) => p.id === 'ai_1');
  const cleared = Boolean(boss && !boss.tribulationPending);
  return {
    stepLabelZh: cleared ? '🎉 试炼四通关' : '试炼四 · 千里截劫破护道',
    stepLabelEn: cleared ? '🎉 Trial IV Cleared' : 'Trial IV · Interrupt Tribulation',
    instructionZh: cleared
      ? '乾坤逆转！玄骨上人战败被迫破财移位逃脱，其元婴护道当场中断！记住：唯有【东皇残钟】原地免死能保住护道！'
      : '提示：① 打出手牌《万剑诀》获得法力；② 在右侧点击【⚔️ 主动决斗挑战【玄骨上人】】；③ 决斗中可祭出【番天古印】碾压获胜，逼迫其破财移位中断元婴渡劫！',
    instructionEn: cleared
      ? 'Cleared! Defeating Xuangu forced him to flee via Ransom Stones, interrupting his Nascent Tribulation!'
      : 'Hint: 1) Play Ten-Thousand Swords for Mana; 2) Click [⚔️ Duel Xuangu]; 3) Win the duel to force him off his node and cancel his Tribulation!',
    cleared,
  };
}

/** 专用于序章与四大试炼残局的内存权威传输适配器（与 GameTable 100% 兼容） */
export class TutorialTransport implements GameTransport {
  public readonly mode = 'local' as const;
  private state: FullGameState;
  private version = 1;
  private listeners = new Set<(env: StateSyncEnvelope) => void>();
  private aiTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(public readonly stageId: TutorialStageConfig['id']) {
    this.state = createTutorialGameState(stageId);
  }

  getLocalPlayerId(): string {
    return 'human_0';
  }

  getStatus(): TransportConnectionStatus {
    return 'connected';
  }

  buildInitialEnvelope(): StateSyncEnvelope {
    const prio = getPriorityPlayerId(this.state);
    const legal = prio === 'human_0' ? getLegalActions(this.state, 'human_0') : [];
    return {
      stateVersion: this.version,
      view: buildProjectedPlayerView(this.state, 'human_0', prio, legal, this.version),
      events: [],
      seats: this.state.players.map((p, idx) => ({
        seatIndex: idx,
        playerId: p.id,
        name: p.name,
        lineageId: p.lineageId,
        isBot: p.isBot,
        botProfile: p.botProfile,
        connected: true,
        aiTakeover: false,
      })),
      hostPlayerId: 'human_0',
    };
  }

  async sendAction(action: GameAction): Promise<void> {
    const res = applyAction(this.state, action);
    this.state = res.nextState;
    this.version += 1;
    this.emit(projectEventsForViewer(res.events, 'human_0'));
    this.scheduleAiIfNeeded();
  }

  onSync(listener: (envelope: StateSyncEnvelope) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  onStatusChange(): () => void {
    return () => {};
  }

  disconnect(): void {
    if (this.aiTimer) {
      clearTimeout(this.aiTimer);
      this.aiTimer = null;
    }
    this.listeners.clear();
  }

  private emit(events: StateSyncEnvelope['events']): void {
    const prio = getPriorityPlayerId(this.state);
    const legal = prio === 'human_0' ? getLegalActions(this.state, 'human_0') : [];
    const env: StateSyncEnvelope = {
      stateVersion: this.version,
      view: buildProjectedPlayerView(this.state, 'human_0', prio, legal, this.version),
      events,
      seats: this.state.players.map((p, idx) => ({
        seatIndex: idx,
        playerId: p.id,
        name: p.name,
        lineageId: p.lineageId,
        isBot: p.isBot,
        botProfile: p.botProfile,
        connected: true,
        aiTakeover: false,
      })),
      hostPlayerId: 'human_0',
    };
    for (const cb of this.listeners) cb(env);
  }

  private scheduleAiIfNeeded(): void {
    if (this.aiTimer) clearTimeout(this.aiTimer);
    const prio = getPriorityPlayerId(this.state);
    if (!prio || prio === 'human_0' || this.state.phase === 'GAME_OVER') return;
    const bot = this.state.players.find((p) => p.id === prio);
    if (!bot?.isBot) return;

    this.aiTimer = setTimeout(() => {
      const curPrio = getPriorityPlayerId(this.state);
      if (!curPrio || curPrio === 'human_0') return;
      const legal = getLegalActions(this.state, curPrio);
      if (legal.length === 0) return;
      const chosen = chooseTutorialBotAction(this.state, curPrio, legal);
      void this.sendAction(chosen);
    }, 260);
  }
}

/**
 * 纯 L2 确定性教学陪练傀儡决策器（严守 L2 不反向导入 L3 AI 层的单向架构边界）：
 * - 在试炼二竞拍中，陪练韩立会尽全力出价至其灵石上限（3石），逼迫玩家体验东道主 -1 石喊 4 石绝杀；
 * - 在试炼四战败逃脱中，玄骨上人优先选择破财逃脱（pay_escape），直观演示“破财移位中断元婴护道”；
 * - 其余阶段执行稳健走位、结印停手或结束回合。
 */
function chooseTutorialBotAction(
  state: FullGameState,
  botId: string,
  legal: GameAction[],
): GameAction {
  const bot = state.players.find((p) => p.id === botId);
  if (state.phase === 'AUCTION_BID' && bot) {
    const affordableBids = legal.filter(
      (a): a is Extract<GameAction, { type: 'AUCTION_PLACE_BID' }> =>
        a.type === 'AUCTION_PLACE_BID' && a.bid !== null && a.bid <= bot.stones,
    );
    if (affordableBids.length > 0) {
      return affordableBids[0];
    }
    return legal.find((a) => a.type === 'AUCTION_PLACE_BID' && a.bid === null) ?? legal[0];
  }
  if (state.phase === 'COMBAT_DEFEAT_CHOICE') {
    return (
      legal.find((a) => a.type === 'CHOOSE_DEFEAT_OUTCOME' && a.outcome === 'pay_escape') ??
      legal[0]
    );
  }
  return (
    legal.find((a) => a.type === 'COMBAT_REACT' && a.reactionType === 'pass') ??
    legal.find((a) => a.type === 'DECLARE_SNATCH' && !a.snatch) ??
    legal.find((a) => a.type === 'USE_ESCAPE_TOKEN' && !a.useToken) ??
    legal.find((a) => a.type === 'END_TURN') ??
    legal[0]
  );
}
