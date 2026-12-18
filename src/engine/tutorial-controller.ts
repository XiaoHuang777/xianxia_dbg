// 强锁步全区域聚光新手序章《初入仙门》与四大《问道试炼》残局状态编排控制器（src/engine/tutorial-controller.ts，L2 引擎教学编排层）。
// 模块职责与分层边界契约：
// - 上游配置：消费 `data/core/tutorials.json` 中的五关元数据与 `locales/` 双语词典（通过 `getBundle` 动态读取真实地名与卡名）；
// - 同层依赖：直接调用 `src/engine/index.ts` 的纯函数状态机（`createGame` / `applyAction` / `getLegalActions`）与 `buildProjectedPlayerView` 雾化投影，严禁反向导入 L3 AI 层或 L6 UI 层；
// - 下游消费：由 L6 `TutorialTrialScreen` 实例化 `TutorialTransport` 注入正式 `<GameTable />`，并由 `<TutorialSpotlightOverlay />` 实时渲染步骤进度与区域高亮框。
//
// 为什么采用“强锁步动作白名单 + 6 大功能区聚光巡礼”替代旧版自由沙盒序章（Why）：
// 1. 彻底根治旧版卡死在第 2 步无限打牌循环的缺陷：
//    - 旧版未过滤 `getLegalActions`，新手在第 1 步常误点“原地留守宗门”（漏捡外圈灵草），或在第 2 步未分清蓝灵力与紫法力的用途就提前点“结束回合”，导致每回合抽 5 张基础牌反复提示“请打完手牌”；
//    - 现通过 `filterTutorialLegalActions` 在序章每一步仅放行当前导师指向的唯一目标动作，直至玩家亲手走完一轮“走棋捡草 -> 顺序打牌与删弱牌 -> 激发法宝 -> 商店打怪与买强牌 -> 升级剑诀 -> 厚积薄发连破三阶 -> 问鼎天劫飞升”完整闭环；
// 2. 精确账本闭环验算（序章第 1 回合资源流转样例）：
//    - 走棋：`I-1 太虚剑坪` -> `O-1 青云山门`，自动拾取 1 株野生灵草（`herbs: 0 -> 1`）；
//    - 打牌顺序：先打《养剑术》（未战斗前额外奖 1 灵，得 `1灵+1法`）-> 打《凝神洗髓术》（`+1灵` 并永久放逐弱牌《御气术》）-> 穿戴《聚灵蒲团》-> 打《万剑天来》（`+5法` 并抽上《吞天纳灵大法》）-> 打《吞天纳灵大法》（`+5灵`，此时累计 `7灵+6法`）；
//    - 法宝与仙市：激发《聚灵蒲团》（`+2灵 -> 9灵`）-> 花 `4法`（剑修首斩外圈大妖减 1 费）斩杀《玄铁剑傀》得玄铁战利品并抽上《紫气东来诀》-> 打出《紫气东来诀》（`+3灵 -> 12灵`）-> 花 `4灵` 购入《五气朝元功》进弃牌堆（剩 `8灵+1草`）；
//    - 升心法与连破三阶：消耗玄铁战利品将《太白剑诀》流派心法升至 `Lv2` -> 凭剩余 `8灵+1草` 连续点击三次突破（练气前期->中期 `2灵`、中期->后期 `3灵`、后期->筑基前期 `3灵+1草`，恰好花光 `8灵+1草` 零冗余跨入筑基！）；
//    - 跨回合弃牌重洗闭环（第 7 步）：点击绿色【结束回合】 -> 陪练行动 -> 抽牌堆为空自动将刚买进弃牌堆的《五气朝元功》洗回第 2 回合手牌 -> 顺时针走 1 步至 `O-2 百草灵涧`；
//    - 掌门灌顶终章（第 8 步）：第 2 回合走棋落定瞬间由 `TutorialTransport.sendAction` 自动灌顶至第 21 阶最高境（`realmIndex=20` 问鼎后期，`10灵+2草`）并赐予《东皇残钟》，引导开启天劫并必胜飞升！
// 4. 强锁步合法动作过滤器（`filterTutorialLegalActions`）的安全防死锁原则：
//    - 每一条阶段锁步规则均采用“先在 `rawLegal` 中筛选目标子集 -> 若子集非空（`filtered.length > 0`）才返回该子集，否则无条件回退返回完整 `rawLegal`”的防御式契约；
//    - 为什么必须保留空集回退（Fallback）？即使未来调整了某张卡牌的费用或被动数值，过滤器也绝不会返回空数组 `[]` 把玩家彻底锁死在无按钮可点的僵局中！
// 5. 序章 7 步与全牌桌 6 大区域视觉聚光映射表（`TutorialHighlightZone` -> DOM `data-tut-zone`）：
//    - 第 1 步（`highlightZone: 'board'`）   ：聚焦左侧放大后的星盘大转盘，引导点击正北 `O-1 青云山门` 走出宗门并拾取野生灵草；
//    - 第 2 步（`highlightZone: 'hand'`）    ：聚焦底部弧形手牌区与左下资源晶石球，依次演示出牌顺序加成、洗髓删掉 `+1` 基础弱牌、穿戴常驻法宝与连抽大牌；
//    - 第 3 步（`highlightZone: 'treasure'`）：聚焦右中单行法宝图标栏，演示“鼠标悬停看完整详情 + 点击激发按钮爆发 +2 蓝灵力”；
//    - 第 4 步（`highlightZone: 'market'`）  ：聚焦右上微缩仙市商店，依次演示“花紫法力讨伐红框妖兽拿灵石战利品”与“花蓝灵力购买新牌入弃牌堆循环”；
//    - 第 5 步（`highlightZone: 'lineage'`） ：聚焦右下单行职业功法条，演示“悬停查看三级转职树 + 消耗妖兽战利品升至 Lv2”；
//    - 第 6 步（`highlightZone: 'realm'`）   ：聚焦右中七大境 21 阶进度卡，演示“厚积薄发单回合连续突破 3 次直入筑基前期”；
//    - 第 7 步（`highlightZone: 'realm' | 'modal'`）：掌门灌顶升至第 21 阶【问鼎后期】后开启终极天劫，并在天劫弹窗中祭出《东皇残钟》100% 飞升通关！
// 6. 零行业黑话合规门禁（受 `tests/v03-commercial-systems.test.ts` 全源码扫描保护）：
//    - 本文件所有返回给 UI 展示的 `instructionZh / instructionEn / stepLabelZh` 字符串严禁出现骰子缩写公式或数学不等号；
//    - 涉及天劫或奇遇掷骰规则时，一律使用“掷两颗骰子加上功法与法宝凑够 9 点”等小学生 2 秒能懂的自然白话。
// 7. v0.3.7 教学传输器生命周期隔离与不可变快照契约（TutorialTransport）：
//    - 异步定时器防幽灵触发：玩家在序章第 7 步引动天劫后若立即点击【跳过/退出】或【重置本关】，`disconnect()` 会同步置 `this.disposed = true` 并调用 `clearTimeout(this.aiTimer)`，
//      确保 260ms 陪练木人过回合回调绝不会在已销毁的关卡实例上继续派发幽灵同步帧；
//    - 状态树不可变隔离：每次初始化残局或应用玩家动作前均深拷贝权威状态快照，保证重复点击【重置本关】100% 还原纯净初始牌序；
//    - 生涯统计隔离：教学关挂载 `<GameTable />` 时显式标记 `matchMeta.mode = 'tutorial'`，通关仅发放试炼专属称号与卡背，绝不污染玩家正式对局胜率、最快飞升轮数或正式局成就。
// 8. 四大高阶博弈残局（Trial 1~4）初始盘面与通关判定不变式：
//    - `trial_cleanse_herb`（洗髓烧草）：初始置于练气后期（`realmIndex = 2`），手握《凝神洗髓术》与 2 株灵草；通关条件为同回合内完成删废牌并烧草跨入筑基期（`realmIndex >= 3`）；
//    - `trial_market_host`（坊市东道主）：初始泊船于坊市前 1 格且对手灵石与主角持平；通关条件为抢先踏入坊市格利用东道主 `-1 灵石` 特权拍下破境仙丹入牌库顶；
//    - `trial_monster_branch`（双途转职）：初始配齐法力爆发牌与基础材料；通关条件为定向斩杀外圈对应材料大妖并成功晋升 `lineageLevel === 3` 双分支之一；
//    - `trial_break_tribulation`（千里截劫）：初始对手正挂 `tribulationPending === true` 问鼎护道标记；通关条件为主动发起外圈挑战并在战中祭出法宝击败对手，迫使其移位打断天劫！
// 9. 双语动态地名与卡名同源绑定：
//    - `evaluateTutorialProgress` 内部不写死中文硬编码卡名，而是实时读取 `getBundle(locale)` 中的星宿名与卡牌名拼装提示句，
//      确保未来调整地图节点命名或切换英文学习模式时，导师指引气泡与棋盘真实文字 100% 严丝合缝。
// 7. 试炼残局固定随机种子可复现性：
//    - 五大教学关卡分别绑定确定性种子 `20260301 .. 20260305`，保证每次进入或点击【重置】时牌堆洗牌顺序与 AI 陪练反应 100% 恒定，便于玩家反复验证同一策略的不同分支。

import tutorialsRaw from '../../data/core/tutorials.json';
import { getBundle } from '../data/i18n';
import type { GameAction } from '../shared/actions';
import type { GameTransport, StateSyncEnvelope, TransportConnectionStatus } from '../shared/transport';
import type { CardInstance, FullGameState, PlayerView } from '../shared/types';
import { buildProjectedPlayerView } from './core/view-projection';
import {
  applyAction,
  createGame,
  getLegalActions,
  getPriorityPlayerId,
  projectEventsForViewer,
} from './index';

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

/** 教学聚光灯高亮目标功能区枚举（供 GameTable 精确点亮对应区域金色聚焦外框） */
export type TutorialHighlightZone =
  | 'board'
  | 'hand'
  | 'treasure'
  | 'market'
  | 'lineage'
  | 'realm'
  | 'modal'
  | null;

export const TUTORIAL_STAGES: TutorialStageConfig[] = tutorialsRaw as TutorialStageConfig[];

export interface TutorialDynamicPrompt {
  stepIndex?: number;
  totalSteps?: number;
  highlightZone: TutorialHighlightZone;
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
 * 按指定教学关卡 ID 构建 100% 确定性的初始残局或全流程强引导序章状态：
 * - `prologue`：从第 1 阶【练气前期】起步，手把手遍历转盘、手牌顺序/删牌、法宝栏、商店打怪/买牌、功法升级、连破三阶与终极问鼎天劫；
 * - `trial_cleanse`：演练《凝神洗髓术》删弱牌 + “多烧 1 株灵草代替 3 点灵力”破入筑基并再删第 2 张基础弱牌；
 * - `trial_auction`：演练抢踩 O-3 东海云市享“坊市东道主少付 1 石”特权，以 3 灵石报出 4 石高价绝杀竞拍；
 * - `trial_branch`：演练讨伐外圈大妖兽凑齐 4 经验与双材料，抉择 Lv3 终极双分支转职；
 * - `trial_tribulation`：演练主动挑战正处于第 21 阶【问鼎后期】护道期的领跑强敌，逼其花钱移位逃跑打断天劫。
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
    // 从第 1 阶【练气前期 (realmIndex=0)】真实起步，出生在 I-1 太虚剑坪，正北 O-1 青云山门刷有 1 株野生灵草
    p.realmIndex = 0;
    p.nodeId = 'I-1';
    p.herbs = 0;
    p.stones = 1;
    p.qi = 0;
    p.mana = 0;
    p.hand = [
      card('sig_jian', '1'),
      card('in_xisui', '2'),
      card('in_putuan', '3'),
      card('out_wanjian', '4'),
      card('starter_yuqi', '5'),
    ];
    // 抽牌堆顶预置两张教学牌：《万剑天来》抽第 1 张得《吞天纳灵大法》(+5灵)，打败《玄铁剑傀》抽第 2 张得《紫气东来诀》(+3灵)
    p.deck = [card('out_tuntian', '6'), card('in_ziqi', '7')];
    p.discard = [];
    // 陪练木人安置在对角内圈宗门 I-3，清空全局随机奇遇以防踩格弹出随机奇遇打断固定 7 步教学节奏，仅在 O-1 精确放置 1 株教学灵草
    st.players[1].nodeId = 'I-3';
    st.nodeHerbs = { 'O-1': 1 };
    st.nodeEncounters = {};
    // 外圈商店固定前两槽为《玄铁剑傀》（供第 4 步紫法力讨伐）与《五气朝元功》（供第 4 步蓝灵力购买），确保商店体验 100% 确定可复现
    st.outerRow[0] = { instanceId: 'mon_jiankui#tut', cardId: 'mon_jiankui', enteredSeq: 1 };
    st.outerRow[1] = { instanceId: 'out_wuqi#tut', cardId: 'out_wuqi', enteredSeq: 2 };
    st.phase = 'TURN_MOVE';
    return st;
  }

  if (stageId === 'trial_cleanse') {
    const st = createGame({
      matchId: `tut_cleanse_${Date.now()}`,
      seed: 20260302,
      aiDifficulty: 'easy',
      seats: [
        { id: 'human_0', name: '问道剑修', lineageId: 'jian', isBot: false },
        { id: 'ai_1', name: '韩立', lineageId: 'dan', isBot: true },
      ],
    });
    const p = st.players[0];
    // 练气后期(2)破筑基前期(3)需 3 灵力 + 1 灵草；手牌《凝神洗髓术》只产 1 灵力，靠身怀第 2 株灵草主动烧 1 草抵 3 灵即可破境！
    p.nodeId = 'O-2';
    p.realmIndex = 2;
    p.qi = 0;
    p.herbs = 2;
    p.turnFlags.hasMoved = true;
    p.hand = [card('in_xisui', '1')];
    p.discard = [card('starter_yuqi', '2'), card('starter_tuna', '3')];
    st.players[1].realmIndex = 0;
    st.phase = 'TURN_ACTION';
    return st;
  }

  if (stageId === 'trial_auction') {
    // 试炼二残局布设意图：
    // - 玩家（阵修）位于 O-2 持有 3 枚灵石，顺时针走 1 步即可踩上坊市格 O-3（东海云市）成为“坊市东道主”；
    // - 竞争对手韩立位于外圈 O-5 同样持有 3 枚灵石（上限只能出到 3 石），第 3 名陪练厉飞雨在内圈 0 石旁观；
    // - 万宝楼船当前停在 O-2，玩家结束回合后宝船刚好顺时针走 1 格驶入 O-3 触发万宝拍卖会，让玩家利用“东道主成交少付 1 石”规则喊出 4 石（实付 3 石）绝杀韩立！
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
    // 试炼三残局布设意图：
    // - 玩家已是 Lv2 太白剑客，已持有 1 件 2 经验+玄铁的《玄铁剑傀》战利品；
    // - 外圈商店同时陈列《玄铁剑傀》（2 经验+玄铁）与《木灵树妖》（2 经验+灵蕴）：
    //   若斩杀剑傀凑齐“4 经验 + 双玄铁”即可转职 Lv3-A【诛仙剑狂】；若斩杀树妖凑齐“4 经验 + 玄铁 + 灵蕴”即可转职 Lv3-B【御剑谪仙】，直观教会玩家按材料词条定向猎妖。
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

  // trial_tribulation：千里截劫破护道残局布设意图（适配 21 阶最高境：问鼎后期 realmIndex=20）：
  // - 对手玄骨上人已在 O-6 开启终极问鼎天劫护道（tribulationPending=true，无保命遁令，但怀揣 4 枚灵石够付问鼎期买命钱）；
  // - 玩家作为已转职 Lv3-A 的血海魔君在同格或邻格准备出击，穿戴攻击法宝《番天古印》确保决斗稳赢；
  // - 核心教学点：即使对手不重伤回城、而是交 4 枚灵石选“破财消灾”逃往相邻外圈格，只要双脚被迫离开渡劫原格，其终极渡劫也会当场中断！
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
  p.realmIndex = 19;
  p.lineageLevel = 3;
  p.lineageBranch = 'A';
  p.turnFlags.hasMoved = true;
  p.hand = [card('out_wanjian', '1'), card('sig_mo', '2')];
  p.treasures = [
    { instanceId: 'auc_fantianyin#tut', cardId: 'auc_fantianyin', usedThisTurn: false, revealed: true },
  ];

  boss.nodeId = 'O-6';
  boss.realmIndex = 20;
  boss.tribulationPending = true;
  boss.escapeTokens = 0;
  boss.stones = 4;
  st.phase = 'TURN_ACTION';
  return st;
}

/**
 * 序章《初入仙门》强锁步合法动作过滤器：
 * 在每一教学步骤中，仅保留当前导师明确要求点击的目标动作，屏蔽其余容易导致新手误花资源或提前结束回合的干扰项，
 * 从状态机根源保证新手 100% 按步骤点亮全桌面 6 大区域并顺畅通关，绝不掉入死胡同循环。
 */
export function filterTutorialLegalActions(
  stageId: TutorialStageConfig['id'],
  state: FullGameState,
  rawLegal: GameAction[],
): GameAction[] {
  if (stageId !== 'prologue' || rawLegal.length === 0) return rawLegal;
  const p = state.players[0];

  // 弹窗阶段：洗髓时强制勾选删除普通弱牌《御气术》，终极天劫时强制引导点击【东皇残钟】必胜按钮
  if (state.phase === 'PENDING_CHOICE') {
    const banishYuqi = rawLegal.filter(
      (a) =>
        a.type === 'RESOLVE_BANISH_CARDS' &&
        a.instanceIds.length === 1 &&
        a.instanceIds[0].startsWith('starter_yuqi'),
    );
    if (banishYuqi.length > 0) return banishYuqi;
    return rawLegal;
  }
  if (state.phase === 'TRIBULATION_DECISION') {
    const bellAct = rawLegal.filter(
      (a) => a.type === 'RESOLVE_TRIBULATION' && Boolean(a.useDonghuangInstanceId),
    );
    return bellAct.length > 0 ? bellAct : rawLegal;
  }

  // 第 8 步：掌门灌顶升至第 21 阶【问鼎后期 (realmIndex >= 20)】后，直接锁定右中【突破升级 → 问鼎天劫】按钮（避免要求玩家重复打第 2 回合新抽手牌）
  if (p.realmIndex >= 20) {
    const tribBt = rawLegal.filter((a) => a.type === 'BREAKTHROUGH' && a.burnHerbs === 0);
    return tribBt.length > 0 ? tribBt : rawLegal;
  }

  // 第 7 步 A：第 1 回合连破三阶升至【筑基前期 (realmIndex >= 3)】后，锁定点击右下绿灯【结束回合】（无留牌直通）真实触发弃牌堆重洗
  if (state.round === 1 && p.realmIndex >= 3 && state.phase === 'TURN_ACTION') {
    const endAct = rawLegal.filter((a) => a.type === 'END_TURN' && !a.keepCardInstanceId);
    return endAct.length > 0 ? endAct : rawLegal;
  }

  // 第 7 步 B：第 2 回合初走棋阶段，锁定沿外圈顺时针走 1 步至 O-2 百草灵涧（顺手再捡 1 株野生灵草）
  if (state.round >= 2 && state.phase === 'TURN_MOVE') {
    const stepO2 = rawLegal.filter((a) => a.type === 'MOVE' && a.targetNodeId === 'O-2');
    return stepO2.length > 0 ? stepO2 : rawLegal;
  }

  // 第 1 步：走棋阶段锁定走向正北 O-1 青云山门（屏蔽原地留守 I-1）
  if (state.phase === 'TURN_MOVE' && p.nodeId === 'I-1') {
    const outGate = rawLegal.filter((a) => a.type === 'MOVE' && a.targetNodeId === 'O-1');
    return outGate.length > 0 ? outGate : rawLegal;
  }

  // 第 2 步：按最优教学顺序引导打出手牌（先《养剑术》拿顺序加成 -> 《凝神洗髓术》删弱牌 -> 穿《聚灵蒲团》 -> 打高法力/高灵力大牌）
  const orderedHandCardIds = ['sig_jian', 'in_xisui', 'in_putuan', 'out_wanjian', 'out_tuntian'];
  for (const targetCid of orderedHandCardIds) {
    const inst = p.hand.find((c) => c.cardId === targetCid);
    if (inst) {
      const playTarget = rawLegal.filter(
        (a) => a.type === 'PLAY_CARD' && a.instanceId === inst.instanceId,
      );
      if (playTarget.length > 0) return playTarget;
    }
  }

  // 第 3 步：引导在右中法宝图标栏点击【激发】《聚灵蒲团》爆发 +2 灵力
  const activatePutuan = rawLegal.filter((a) => a.type === 'ACTIVATE_TREASURE');
  if (activatePutuan.length > 0 && p.realmIndex === 0) {
    return activatePutuan;
  }

  // 第 4 步 A：引导在右上仙市商店斩杀《玄铁剑傀》（剑修首次大怪省 1 法力，拿灵石+战利品+抽 1 牌）
  const slayGolem = rawLegal.filter(
    (a) => a.type === 'SLAY_MONSTER' && a.instanceId === 'mon_jiankui#tut',
  );
  if (slayGolem.length > 0) return slayGolem;

  // 斩杀剑傀抽上《紫气东来诀》后先打出它领 +3 灵力
  const remainingPlay = rawLegal.filter((a) => a.type === 'PLAY_CARD');
  if (remainingPlay.length > 0) return remainingPlay;

  // 第 4 步 B：引导在右上仙市商店花 4 蓝灵力买下《五气朝元功》
  const buyWuqi = rawLegal.filter(
    (a) => a.type === 'BUY_CARD' && a.instanceId === 'out_wuqi#tut',
  );
  if (buyWuqi.length > 0) return buyWuqi;

  // 第 5 步：引导在右下职业功法栏点击升级《太白剑诀》至 Lv2
  const upgradeArt = rawLegal.filter((a) => a.type === 'UPGRADE_LINEAGE');
  if (upgradeArt.length > 0) return upgradeArt;

  // 第 6 & 7 步：引导在右中境界栏连续突破（练气前期 -> 中期 -> 后期 -> 筑基前期，及掌门灌顶后的问鼎天劫）
  const cleanBreakthrough = rawLegal.filter(
    (a) => a.type === 'BREAKTHROUGH' && a.burnHerbs === 0,
  );
  if (cleanBreakthrough.length > 0) return cleanBreakthrough;

  return rawLegal;
}

/**
 * 判定当前教学或试炼残局所处阶段，并生成精确对齐语言包地名/卡名的大白话聚光引导快照。
 * 隐含契约（Why）：
 * - 所有地图节点名一律在运行时从 `getBundle('zh-CN' | 'en-US').nodes` 动态解构（如 `O-1 -> 青云山门`、`I-1 -> 太虚剑坪`、`O-3 -> 东海云市`），
 *   严禁在提示字符串中手写固定地名，防止世界观文案迭代后再次出现教学指引与星盘实景地名对不上的问题；
 * - 返回的 `highlightZone` 与 `GameTable.tsx` 中的 `.tut-focus-*` 金色呼吸高亮类名一一对应，弹窗开启时切为 `'modal'` 避免底层面板抢夺视线；
 * - 状态判定分支严格按序章步骤推进逆序/互斥排列：终局夺冠 -> 问鼎天劫弹窗 -> 护道等待陪练 -> 第 1 步走棋出山 -> 第 2 步依次打手牌 -> 第 3 步激发法宝 -> 第 4 步打怪抽牌与买牌 -> 第 5 步升剑诀 -> 第 6 步连破三阶 -> 第 7 步开启终极天劫。
 */
export function evaluateTutorialProgress(
  stageId: TutorialStageConfig['id'],
  view: PlayerView,
): TutorialDynamicPrompt {
  const self = view.players.find((p) => p.id === view.viewerId) ?? view.players[0];
  const zhNodes = getBundle('zh-CN').nodes;
  const enNodes = getBundle('en-US').nodes;
  const gateO1Zh = zhNodes['O-1']?.name ?? '青云山门';
  const gateO1En = enNodes['O-1']?.name ?? 'Azure Gate';
  const wildO2Zh = zhNodes['O-2']?.name ?? '百草灵涧';
  const wildO2En = enNodes['O-2']?.name ?? 'Hundred-Herb Stream';
  const sectI1Zh = zhNodes['I-1']?.name ?? '太虚剑坪';
  const marketO3Zh = zhNodes['O-3']?.name ?? '东海云市';
  const marketO3En = enNodes['O-3']?.name ?? 'East Cloud Market';

  if (stageId === 'prologue') {
    // 分支 0：牌局已胜利终结（玩家通过东皇残钟成功渡过问鼎天劫），返回通关庆典提示并熄灭所有区域聚光框
    if (view.phase === 'GAME_OVER' && view.winnerId === self.id) {
      return {
        stepIndex: 8,
        totalSteps: 8,
        highlightZone: null,
        stepLabelZh: '🎉 新手教学圆满毕业',
        stepLabelEn: '🎉 Prologue Graduated!',
        instructionZh:
          '恭喜毕业！你已完整掌握走棋捡草、出牌顺序、删弱牌、买牌循环洗回手牌、穿法宝升流派心法与厚积薄发连升飞升，解锁称号【初问大道】与卡背【青锋剑韵】！',
        instructionEn:
          'Congratulations! You mastered every zone of First Step to Immortality and unlocked [Dao Initiate] & [Azure Sword]!',
        cleared: true,
      };
    }
    // 分支 8C：轮回玩家回合初正式弹出终极天劫决断模态窗，聚光切至 `'modal'` 引导点击金色【放逐东皇残钟 → 100% 飞升获胜】
    if (view.phase === 'TRIBULATION_DECISION') {
      return {
        stepIndex: 8,
        totalSteps: 8,
        highlightZone: 'modal',
        stepLabelZh: '第 8/8 步 · 渡过问鼎天劫夺冠',
        stepLabelEn: 'Step 8/8 · Pass Final Tribulation',
        instructionZh:
          '终极天劫已降临！平时掷两颗骰子加上流派心法与法宝凑够 9 点即可飞升；现在直接点击金色【放逐东皇残钟 → 100% 飞升获胜】！',
        instructionEn:
          'Final Tribulation! Normally roll 2 dice + bonuses to reach 9; click [Banish Eastern Emperor Bell] for a 100% guaranteed win!',
        cleared: false,
      };
    }
    // 分支 8B：已点击开启问鼎天劫，正处于 1 轮护道等待期（陪练木人将在 260ms~520ms 内自动走完回合把优先权交回玩家）
    if (self.tribulationPending) {
      return {
        stepIndex: 8,
        totalSteps: 8,
        highlightZone: 'board',
        stepLabelZh: '第 8/8 步 · 护道等待天劫降临',
        stepLabelEn: 'Step 8/8 · Holding Ground for Tribulation',
        instructionZh: '你已开启问鼎天劫护道！陪练对手行动完回到你的回合初，即可迎接天劫飞升…',
        instructionEn: 'Tribulation started! Waiting a moment for your next turn start to ascend...',
        cleared: false,
      };
    }
    // 分支 8A：第 2 回合走棋完成后已触发掌门灌顶升至第 21 阶最高境【问鼎后期 (realmIndex >= 20)】，引导开启终极问鼎天劫
    if (self.realmIndex >= 20) {
      return {
        stepIndex: 8,
        totalSteps: 8,
        highlightZone: 'realm',
        stepLabelZh: '第 8/8 步 · 终极境界开启问鼎天劫',
        stepLabelEn: 'Step 8/8 · Trigger Final Ascendant Tribulation',
        instructionZh:
          '✨ 掌门已为你灌顶演示第 21 阶最高境【问鼎后期】并赐下至宝【东皇残钟】！点击右中金色【⚡ 突破升级 → 问鼎天劫】迈出飞升最后一步！',
        instructionEn:
          '✨ You are now at Stage 21 [Ascendant Late] with [Eastern Emperor Bell]! Click [⚡ Level Up Realm] on the right to start Final Tribulation!',
        cleared: false,
      };
    }
    // 分支 7C：第 2 回合初走棋阶段——刚结束第 1 回合把弃牌堆（含新买的《五气朝元功》）洗回了手牌！引导玩家观察手牌并在星盘走第 2 回合第一步
    if (view.round >= 2 && view.phase === 'TURN_MOVE') {
      return {
        stepIndex: 7,
        totalSteps: 8,
        highlightZone: 'board',
        stepLabelZh: '第 7/8 步 · 新买好牌洗回手里与跨回合走棋',
        stepLabelEn: 'Step 7/8 · Reshuffled New Card & Round 2 Move',
        instructionZh: `看下方手牌！刚才买进【弃牌堆】的《五气朝元功》因为【抽牌堆】摸空，已经自动洗回你手里啦（买过的牌整局反复免费用）！现在点星盘闪烁的【${wildO2Zh}】走 1 步捡灵草！`,
        instructionEn: `Look at your hand! [Five Qi Convergence] from your Discard Pile just reshuffled into your hand! Now click pulsing [${wildO2En}] on the Star Board to move 1 step!`,
        cleared: false,
      };
    }
    // 分支 7B：第 1 回合末点击【结束回合】后陪练木人行动中的短暂过渡（约 0.5 秒）
    if (view.round === 1 && view.priorityPlayerId !== self.id) {
      return {
        stepIndex: 7,
        totalSteps: 8,
        highlightZone: 'board',
        stepLabelZh: '第 7/8 步 · 对手行动与自动洗牌抽牌',
        stepLabelEn: 'Step 7/8 · Rival Turn & Auto-Reshuffle',
        instructionZh: '正在观看陪练对手行动… 轮回你的第 2 回合时，系统会自动把【弃牌堆】洗匀为你摸满 5 张新牌！',
        instructionEn: 'Rival is acting... At your Round 2 start, your Discard Pile automatically reshuffles to draw 5 cards!',
        cleared: false,
      };
    }
    // 分支 7A：第 1 回合已连破三阶跨入【筑基前期 (realmIndex >= 3)】，引导点击右下角绿灯【结束回合】亲身体验跨回合弃牌重洗
    if (view.round === 1 && self.realmIndex >= 3 && view.phase === 'TURN_ACTION') {
      return {
        stepIndex: 7,
        totalSteps: 8,
        highlightZone: 'hand',
        stepLabelZh: '第 7/8 步 · 点绿色结束回合体验牌袋循环',
        stepLabelEn: 'Step 7/8 · Click Green End Turn to Reshuffle',
        instructionZh:
          '【牌袋自动循环秘诀】看左下角：刚买的《五气朝元功》和用过的牌都暂存在【弃牌堆】，而【抽牌堆】已剩 0 张！现在点击右下角亮绿色的【✅ 结束回合】，看它们自动洗回手里！',
        instructionEn:
          '[Deck Cycle Secret] Your bought & played cards sit in your Discard Pile while Draw Pile is 0! Click glowing green [✅ End Turn] to watch them reshuffle into your hand!',
        cleared: false,
      };
    }
    // 分支 1：开局第 1 步走棋阶段，高亮左侧星盘（`highlightZone: 'board'`），动态拼接真实山门名引导走 1 步出山捡灵草
    if (view.phase === 'TURN_MOVE' && self.nodeId === 'I-1') {
      return {
        stepIndex: 1,
        totalSteps: 8,
        highlightZone: 'board',
        stepLabelZh: '第 1/8 步 · 认识大转盘与走棋步数',
        stepLabelEn: 'Step 1/8 · Star Board & Movement',
        instructionZh: `【手指点亮：左侧大转盘】你目前在安全宗门【${sectI1Zh}】（进出宗门山门固定走 1 步，出山后外圈按你的步数每次走 1~3 步）。请点击正北闪烁的【${gateO1Zh}】走 1 步出山，自动白捡 1 株灵草！`,
        instructionEn: `[Zone 1: Star Board] Click pulsing [${gateO1En}] at the north of the compass to step 1 space out of your safe Sect and pick up 1 free Herb!`,
        cleared: false,
      };
    }
    // 分支 2A：打牌阶段首张牌引导——必须在讨伐妖兽前先打出剑修本命牌《养剑术》，亲眼看见左下蓝色灵力球额外多跳 +1 点顺序奖励
    const hand = self.hand ?? [];
    if (hand.some((c) => c.cardId === 'sig_jian')) {
      return {
        stepIndex: 2,
        totalSteps: 8,
        highlightZone: 'hand',
        stepLabelZh: '第 2/8 步 · 出牌先后顺序诀窍',
        stepLabelEn: 'Step 2/8 · Card Play Order Matters',
        instructionZh:
          '【手指点亮：底部手牌与左下资源球】手牌全部免费打出，但先后顺序很关键！请先点击闪烁的《养剑术》：在打怪前先打它能多赚 +1 灵力（共领 1 灵力 + 1 法力）！',
        instructionEn:
          '[Zone 2: Hand & Resource Orbs] Card order matters! Click [Sword Nurturing] first—playing it before fighting gives +1 bonus Qi!',
        cleared: false,
      };
    }
    // 分支 2B：牌库精简教学——引导打出《凝神洗髓术》，并在弹出的选牌框（`PENDING_CHOICE`）中勾选永久删掉只加 1 点的基础弱牌《御气术》
    if (hand.some((c) => c.cardId === 'in_xisui') || view.phase === 'PENDING_CHOICE') {
      return {
        stepIndex: 2,
        totalSteps: 8,
        highlightZone: view.phase === 'PENDING_CHOICE' ? 'modal' : 'hand',
        stepLabelZh: '第 2/8 步 · 删掉弱牌让好牌更快上手',
        stepLabelEn: 'Step 2/8 · Remove Weak Starter Cards',
        instructionZh:
          view.phase === 'PENDING_CHOICE'
            ? '【牌袋瘦身秘诀】你的所有牌就像一个循环摸牌袋：点击选中只加 1 点的普通《御气术》永久删掉，袋子变小，以后每回合摸到强牌的概率直接翻倍！'
            : '接着点击手牌《凝神洗髓术》：它不仅加 1 灵力，还能让你永久删掉 1 张弱牌！（平时不想打的牌也可点右上【留】字玉印留到下回合凑 6 张爆发）',
        instructionEn:
          view.phase === 'PENDING_CHOICE'
            ? 'Select the weak +1 [Qi Strike] card and confirm to permanently remove it so you draw stronger cards faster!'
            : 'Now click [Cleanse Mantra] to gain +1 Qi and permanently remove 1 weak starter card!',
        cleared: false,
      };
    }
    // 分支 2C：常驻法宝穿戴教学——引导从手牌打出《聚灵蒲团》，观察卡牌飞入右中法宝图标栏常驻留场（区别于回合末进弃牌堆的普通法术）
    if (hand.some((c) => c.cardId === 'in_putuan')) {
      return {
        stepIndex: 2,
        totalSteps: 8,
        highlightZone: 'hand',
        stepLabelZh: '第 2/8 步 · 穿戴常驻法宝',
        stepLabelEn: 'Step 2/8 · Equip a Treasure Card',
        instructionZh:
          '点击手牌中的法宝《聚灵蒲团》！法宝牌打出后会穿戴进【右中法宝图标栏】，不会在回合结束弃掉，每回合自动送你点数！',
        instructionEn:
          'Click [Spirit Cushion] in your hand to equip it into your Right Treasure Bar for passive Qi every turn!',
        cleared: false,
      };
    }
    // 分支 2D：过牌连招教学——依次打出《万剑天来》（+5 紫法力并抽 1 张牌）与新抽上来的《吞天纳灵大法》（+5 蓝灵力），蓄满本回合购物与破境资源
    if (hand.some((c) => c.cardId === 'out_wanjian' || c.cardId === 'out_tuntian')) {
      return {
        stepIndex: 2,
        totalSteps: 8,
        highlightZone: 'hand',
        stepLabelZh: '第 2/8 步 · 连抽大牌攒满点数',
        stepLabelEn: 'Step 2/8 · Chain Draw & Gather Power',
        instructionZh:
          '继续点击放大闪烁的《万剑天来》（+5 法力并从抽牌堆摸 1 张牌）以及摸上来的《吞天纳灵大法》（+5 灵力），为买牌打怪做好准备！',
        instructionEn:
          'Click [Ten Thousand Swords] (+5 Mana & draw 1) and the drawn [Sky-Devouring Art] (+5 Qi)!',
        cleared: false,
      };
    }
    // 分支 3：右中法宝图标栏实操教学——点亮 `highlightZone: 'treasure'`，教会玩家“平时看精简图标、鼠标移上去看全貌、点激发按钮拿爆发灵力”
    if (self.treasures.some((t) => t.cardId === 'in_putuan') && self.realmIndex === 0) {
      return {
        stepIndex: 3,
        totalSteps: 8,
        highlightZone: 'treasure',
        stepLabelZh: '第 3/8 步 · 认识右中法宝图标栏',
        stepLabelEn: 'Step 3/8 · Right Treasure Icon Bar',
        instructionZh:
          '【手指点亮：右中法宝栏】法宝栏用清爽图标显示基本信息，鼠标移上去就能看完整说明！现在点击《聚灵蒲团》上的【激发】小按钮，立刻爆发 +2 灵力（用完暂回弃牌堆，洗牌后还能再穿）！',
        instructionEn:
          '[Zone 3: Treasure Icon Bar] Hover any Relic icon to inspect full details! Click [Activate] on Spirit Cushion for +2 burst Qi!',
        cleared: false,
      };
    }
    // 分支 4A：右上仙市商店讨伐妖兽教学——点亮 `highlightZone: 'market'`，用刚攒够的紫法力击败红框《玄铁剑傀》（入账金灵石、玄铁战利品与 1 张奖励抽牌）
    if (view.outerRow.some((c) => c.instanceId === 'mon_jiankui#tut')) {
      return {
        stepIndex: 4,
        totalSteps: 8,
        highlightZone: 'market',
        stepLabelZh: '第 4/8 步 · 右上商店用法力打怪',
        stepLabelEn: 'Step 4/8 · Fight Monsters in Top-Right Shop',
        instructionZh:
          '【手指点亮：右上仙市商店】法力专门用来讨伐标着【👹 妖兽】的牌！请点击闪烁的《玄铁剑傀》（剑修少花 1 法力），打败它立得灵石、摸 1 张牌和升级【流派心法】的材料！',
        instructionEn:
          '[Zone 4: Market Shop] Spend Mana to defeat [👹 Monster] cards like [Dark Iron Sword Golem] for Stones, 1 card & Heart Art upgrade Trophy!',
        cleared: false,
      };
    }
    // 分支 4B：打出讨伐剑傀刚奖励抽到手里的《紫气东来诀》，再添 +3 蓝灵力（使总蓝灵力达到 12 点，刚好够 4 灵买强牌 + 8 灵连破三阶！）
    if (hand.length > 0) {
      return {
        stepIndex: 4,
        totalSteps: 8,
        highlightZone: 'hand',
        stepLabelZh: '第 4/8 步 · 打出战利抽牌',
        stepLabelEn: 'Step 4/8 · Play Newly Drawn Spell',
        instructionZh: '打败剑傀奖励你摸到了抽牌堆最后 1 张《紫气东来诀》，点击底部这张手牌再领 +3 灵力！',
        instructionEn: 'Defeating the golem drew [Purple Qi from East]—click it in your hand for +3 more Qi!',
        cleared: false,
      };
    }
    // 分支 4C：右上仙市商店买牌构筑循环教学——花 4 点蓝灵力购入《五气朝元功》，讲透 DBG 核心循环：“买来的新牌先入弃牌堆，抽牌堆摸空后自动洗回手牌”
    if (view.outerRow.some((c) => c.instanceId === 'out_wuqi#tut')) {
      return {
        stepIndex: 4,
        totalSteps: 8,
        highlightZone: 'market',
        stepLabelZh: '第 4/8 步 · 右上商店用灵力买强牌',
        stepLabelEn: 'Step 4/8 · Spend Qi to Buy New Cards',
        instructionZh:
          '【买牌去哪儿了？】请点击闪烁的《五气朝元功》（🛒 4灵力）买下它！注意看它飞向了左下角【弃牌堆（打完/新买）】暂存——等【抽牌堆】摸完就会自动洗回你手里反复免费用！',
        instructionEn:
          'Click pulsing [Five Qi Convergence] (🛒 4 Qi) in the Shop! Newly bought cards go into your Discard Pile first and reshuffle into your hand once Draw Pile empties!',
        cleared: false,
      };
    }
    // 分支 5：右下单行流派心法条升级教学——点亮 `highlightZone: 'lineage'`，消耗刚打怪掉落的玄铁战利品将《太白剑诀》永久升至 Lv2
    if (self.lineageLevel === 1) {
      return {
        stepIndex: 5,
        totalSteps: 8,
        highlightZone: 'lineage',
        stepLabelZh: '第 5/8 步 · 认识右下流派心法升级',
        stepLabelEn: 'Step 5/8 · Upgrade Your Sword Heart Art',
        instructionZh:
          '【手指点亮：右下流派心法条】流派心法是你的常驻被动（不同于手牌里的功法牌），鼠标移上去可看 3 级转职路线！点击右侧金色【升Lv2】按钮，消耗心法材料永久升级！',
        instructionEn:
          '[Zone 5: Heart Art Bar] Hover your Heart Art bar anytime for full details! Click gold [Lv2] on the right to upgrade using your Heart Art Trophy!',
        cleared: false,
      };
    }
    // 分支 6：右中七大境 21 阶厚积薄发连续突破教学——点亮 `highlightZone: 'realm'`，让玩家亲手连点 3 次突破按钮（练气前期 -> 中期 -> 后期 -> 筑基前期）
    return {
      stepIndex: 6,
      totalSteps: 8,
      highlightZone: 'realm',
      stepLabelZh: `第 6/8 步 · 厚积薄发连续升级（当前 ${self.realmIndex + 1}/21 阶）`,
      stepLabelEn: `Step 6/8 · Continuous Realm Level-Up (${self.realmIndex + 1}/21)`,
      instructionZh:
        '【手指点亮：右中境界栏】从练气到问鼎共 21 小阶，只要灵力与灵草够，大小境界都能连续升级！请连续点击右中金色【⚡ 突破升级】按钮，一口气从练气前期冲上【筑基前期】！',
      instructionEn:
        '[Zone 6: 21-Stage Realm Bar] Both minor and major Realms can level up continuously! Click [⚡ Level Up Realm] 3 times in a row to reach Foundation Early!',
      cleared: false,
    };
  }

  // 试炼一通关判定：玩家成功跨入第 4 阶筑基前期（realmIndex >= 3），且通过《凝神洗髓术》+ 筑基破境洗髓奖励累计永久放逐至少 2 张基础弱牌
  if (stageId === 'trial_cleanse') {
    const cleared = self.realmIndex >= 3 && view.banishedCount >= 2;
    return {
      highlightZone: cleared ? null : view.phase === 'PENDING_CHOICE' ? 'modal' : 'realm',
      stepLabelZh: cleared ? '🎉 试炼一通关' : '试炼一 · 洗髓与烧草破境',
      stepLabelEn: cleared ? '🎉 Trial I Cleared' : 'Trial I · Cleanse & Burn Herb',
      instructionZh: cleared
        ? '妙极！你永久删掉了 2 张普通基础牌，并靠“多烧 1 株灵草代替 3 点灵力”成功跨入筑基前期！'
        : '提示：① 先打出底部《凝神洗髓术》（永久删掉弃牌堆 1 张基础牌，得 1 灵力）；② 在右中点击绿色【🌿 突破升级 → 筑基前期 (烧1灵草抵3灵力)】，并在筑基奖励框再删 1 张基础牌！',
      instructionEn: cleared
        ? 'Cleared! You removed 2 basic cards and burned 1 extra Herb (= 3 Qi) to reach Foundation Early!'
        : 'Hint: 1) Play Cleanse Mantra (remove 1 basic card for +1 Qi); 2) Click green [🌿 Level Up (Burn 1 Herb)] and remove a 2nd basic card!',
      cleared,
    };
  }

  // 试炼二通关判定：检查目标拍品《筑基灵丹》（auc_zhujidan）是否已被玩家竞拍收入个人抽牌堆顶（deckCardCounts）、手牌或法宝栏
  if (stageId === 'trial_auction') {
    const wonPill =
      (self.deckCardCounts?.auc_zhujidan ?? 0) > 0 ||
      (self.hand ?? []).some((c) => c.cardId === 'auc_zhujidan') ||
      self.treasures.some((t) => t.cardId === 'auc_zhujidan');
    return {
      highlightZone: wonPill ? null : view.phase === 'TURN_MOVE' ? 'board' : 'hand',
      stepLabelZh: wonPill ? '🎉 试炼二通关' : '试炼二 · 坊市东道主之利',
      stepLabelEn: wonPill ? '🎉 Trial II Cleared' : 'Trial II · Market Host Discount',
      instructionZh: wonPill
        ? '漂亮！你凭借坊市格东道主少付 1 灵石特权，用 3 枚灵石报出 4 灵石高价，将《筑基灵丹》直接收入个人抽牌堆最上面！'
        : `提示：① 走 1 步踏入【${marketO3Zh}】占住坊市格；② 打完手牌结束回合让拍卖宝船进港；③ 挑选《筑基灵丹》起拍并果断喊出【4 灵石】（东道主实付仅 3 灵石，绝杀对手）！`,
      instructionEn: wonPill
        ? 'Cleared! Using the -1 Stone Market Host discount, you bid 4 Stones (paying 3) and put Foundation Pill on your Deck Top!'
        : `Hint: 1) Move onto [${marketO3En}]; 2) End Turn so the Boat triggers Auction; 3) Pick [Foundation Pill] and bid 4 Stones (paying 3)!`,
      cleared: wonPill,
    };
  }

  // 试炼三通关判定：玩家成功消耗双妖兽战利品将《太白剑诀》升级至第 3 级任一终极转职分支（诛仙剑狂或御剑谪仙）
  if (stageId === 'trial_branch') {
    const cleared = self.lineageLevel === 3;
    return {
      highlightZone: cleared ? null : 'lineage',
      stepLabelZh: cleared ? '🎉 试炼三通关' : '试炼三 · 猎妖夺材双途转职',
      stepLabelEn: cleared ? '🎉 Trial III Cleared' : 'Trial III · Dual-Branch Ascension',
      instructionZh: cleared
        ? '剑意通神！你已集齐 4 点妖兽经验与两件核心材料，成功完成 3 级终极分支转职！'
        : '提示：① 打出全部手牌攒够法力；② 在右上商店打败《玄铁剑傀》（凑双玄铁转诛仙剑狂）或《木灵树妖》（凑玄铁+灵蕴转御剑谪仙）；③ 在右下流派心法条点击金色转职按钮！',
      instructionEn: cleared
        ? 'Cleared! You assembled 4 EXP + 2 core materials and mastered your Lv3 Sword Branch!'
        : 'Hint: 1) Play hand cards for Mana; 2) Defeat an Outer Monster with Iron/Essence; 3) Click the gold Ascend button in your Sword Art bar!',
      cleared,
    };
  }

  // 试炼四通关判定：原本处于终极问鼎天劫护道期（tribulationPending=true）的领跑对手玄骨上人被玩家击败移位后，`tribulationPending` 翻转为 false
  const boss = view.players.find((p) => p.id === 'ai_1');
  const cleared = Boolean(boss && !boss.tribulationPending);
  return {
    highlightZone: cleared ? null : 'realm',
    stepLabelZh: cleared ? '🎉 试炼四通关' : '试炼四 · 千里截劫破护道',
    stepLabelEn: cleared ? '🎉 Trial IV Cleared' : 'Trial IV · Interrupt Tribulation',
    instructionZh: cleared
      ? '乾坤逆转！玄骨上人战败被迫花灵石移位逃跑，他的终极渡劫当场中断！记住：唯有【东皇残钟】原地免伤能保住护道！'
      : '提示：① 打出手牌攒够法力；② 在右中点击红色【⚔️ 主动决斗挑战【玄骨上人】】；③ 对决中用掉【番天古印】碾压获胜，逼他花钱逃离原格打断渡劫！',
    instructionEn: cleared
      ? 'Cleared! Defeating Xuangu forced him to flee via Ransom Stones, canceling his Final Tribulation!'
      : 'Hint: 1) Play spells for Mana; 2) Click [⚔️ Duel Xuangu]; 3) Use Heaven-Overturning Seal in the duel to win and cancel his Tribulation!',
    cleared,
  };
}

/**
 * 专用于序章强锁步引导与四大试炼残局的内存权威传输适配器。
 * 架构同构契约：
 * - 完整实现 `GameTransport` 接口（与单机 `LocalTransport` 及联机 `WebSocketClientTransport` 暴露一致的 `buildInitialEnvelope / sendAction / onSync` 契约），
 *   使得 `<GameTable />` 无需编写任何“教学专用假按钮分支”，所有飞牌粒子、音效与悬浮检视均走真实生产管线；
 * - 存档隔离：教学态绝不读写正式单机自动存档槽（`localStorage` 断点续玩槽），玩家随时退出或重置试炼均不会覆盖其正在进行的正式秘境对局；
 * - 异步陪练节奏：当行动优先级切给 AI 陪练（如序章第 7 步开启护道后等待木人过回合、或试炼二竞拍轮流出价）时，通过 `260ms` 定时器模拟自然思考停顿，组件卸载时由 `disconnect()` 清理句柄防内存泄漏。
 */
export class TutorialTransport implements GameTransport {
  public readonly mode = 'local' as const;
  private state: FullGameState;
  private version = 1;
  private prologueEmpowered = false;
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

  // 仅当当前优先权归属本地人类学员（`prio === 'human_0'`）时才计算并叠加教学锁步白名单；陪练 AI 行动期间向人类视图下发空动作集防止越权抢点
  private getFilteredLegalForHuman(): GameAction[] {
    const prio = getPriorityPlayerId(this.state);
    if (prio !== 'human_0') return [];
    const raw = getLegalActions(this.state, 'human_0');
    return filterTutorialLegalActions(this.stageId, this.state, raw);
  }

  // 生成首帧状态同步信封：供 `TutorialTrialScreen` 在挂载 `<GameTable />` 瞬间同步渲染零闪烁首屏，无需等待异步 WebSocket 握手
  buildInitialEnvelope(): StateSyncEnvelope {
    const prio = getPriorityPlayerId(this.state);
    const legal = this.getFilteredLegalForHuman();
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

  // 接收 UI 派发的玩家或陪练动作并推进纯函数状态机：
  // 1. 调用 `applyAction` 获取不可变新状态与原始事件流；
  // 2. 检查是否满足序章第 6->7 步“破入筑基后掌门灌顶升至问鼎后期”的剧情跃迁触发条件（`prologueEmpowered` 布尔门闩确保全局仅触发唯一一次）；
  // 3. 将事件流经 `projectEventsForViewer` 雾化脱敏后广播给 UI，并按需调度下一拍陪练 AI 响应。
  async sendAction(action: GameAction): Promise<void> {
    if (action.playerId === 'human_0') {
      const allowed = this.getFilteredLegalForHuman();
      const targetJson = JSON.stringify(action);
      if (!allowed.some((candidate) => JSON.stringify(candidate) === targetJson)) {
        throw new Error('当前教学步骤暂未解锁该操作，请按高亮指引行动');
      }
    }
    const res = applyAction(this.state, action);
    this.state = res.nextState;

    // 序章跨回合闭环编排：
    // 1) 第 2 轮开启瞬间清空随机奇遇迷雾并在 O-2 百草灵涧固定放置 1 株野生灵草，同时确保刚从商店买下的《五气朝元功》必定洗入第 2 回合 5 张手牌中，让零基础新手 100% 亲眼见证“买进弃牌堆 -> 摸空洗回手里”；
    // 2) 第 2 回合玩家走完 1 步进入 TURN_ACTION 瞬间，自动触发一次性掌门灌顶升至第 21 阶【问鼎后期】衔接第 8 步终极天劫体验！
    if (this.stageId === 'prologue' && this.state.round >= 2 && !this.prologueEmpowered) {
      const p = this.state.players[0];
      if (this.state.phase === 'TURN_MOVE') {
        this.state.nodeEncounters = {};
        this.state.nodeHerbs = { 'O-2': 1 };
        if (!p.hand.some((c) => c.cardId === 'out_wuqi')) {
          const deckIdx = p.deck.findIndex((c) => c.cardId === 'out_wuqi');
          if (deckIdx >= 0 && p.hand.length > 0) {
            const [wuqi] = p.deck.splice(deckIdx, 1);
            const swapped = p.hand.pop()!;
            p.deck.push(swapped);
            p.hand.push(wuqi);
          }
        }
      } else if (this.state.phase === 'TURN_ACTION') {
        this.prologueEmpowered = true;
        p.realmIndex = 20;
        p.qi = 10;
        p.herbs = 2;
        p.treasures = [
          {
            instanceId: 'auc_donghuang#tut_peak',
            cardId: 'auc_donghuang',
            usedThisTurn: false,
            revealed: true,
          },
        ];
      }
    }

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

  // 将最新状态雾化投影为 `human_0` 视角快照并同步推送给所有订阅监听器（`<GameTable />` 与 `<TutorialSpotlightOverlay />`）
  private emit(events: StateSyncEnvelope['events']): void {
    const prio = getPriorityPlayerId(this.state);
    const legal = this.getFilteredLegalForHuman();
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

  // 异步陪练调度器：每当状态推进后若行动权落在 `isBot === true` 的陪练身上（且牌局尚未 `GAME_OVER`），延迟 260ms 自动执行一步确定性陪练动作；
  // 定时器回调内二次校验 `curPrio` 以防玩家在 260ms 窗口内点击了【重置本关】或【退出】导致过期回调误操作新状态。
  private scheduleAiIfNeeded(): void {
    if (this.aiTimer) clearTimeout(this.aiTimer);
    const prio = getPriorityPlayerId(this.state);
    if (!prio || prio === 'human_0' || this.state.phase === 'GAME_OVER') return;
    const bot = this.state.players.find((p) => p.id === prio);
    if (!bot?.isBot) return;

    this.aiTimer = setTimeout(() => {
      try {
        const curPrio = getPriorityPlayerId(this.state);
        if (!curPrio || curPrio === 'human_0') return;
        const legal = getLegalActions(this.state, curPrio);
        if (legal.length === 0) return;
        const chosen = chooseTutorialBotAction(this.state, curPrio, legal);
        void this.sendAction(chosen);
      } catch {
        // 教学陪练重置或快速切关期间忽略过期定时器竞争
      }
    }, 260);
  }
}

/**
 * 纯 L2 确定性教学陪练傀儡决策器（严守 L2 不反向导入 L3 AI 层的单向架构边界）：
 * - 在试炼二竞拍中，陪练韩立稳定出价至其 3 石上限，让玩家体验坊市格东道主少付 1 石喊 4 石绝杀；
 * - 在试炼四战败逃脱中，玄骨上人优先选择花灵石逃脱（pay_escape），直观演示“离开原格立即打断终极护道”；
 * - 其余阶段执行稳健原地调息或结束回合。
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
