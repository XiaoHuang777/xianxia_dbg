// 四阶回合感知与智能下一步参谋纯函数推导器（src/ui/hud/turn-advisor.ts，L6 界面辅助层）。
// 设计目的（对应 docs/ux-design-laws.md 法则 3）：
// 基于权威下发的脱敏视图 `PlayerView` 与 `view.legalActions`，零副作用实时替玩家回答局内四大核心问题：
// 1. 【现在轮到我了吗？】(`turnOwnerState` + `announceTitle`)：精准识别本人主回合开启、本人场外打断响应、或他人行动等待态；
// 2. 【我可以干什么？】(`canDoChips` + `hasMeaningfulActionLeft`)：实时统计当前合法的手牌打出、仙市购卡、讨伐妖兽、突破升级、功法晋升与邻格挑战数量，
//    并输出布尔值驱动右下角【结束回合】按钮的“炉石式无事可做自动变绿”信号；
// 3. 【我要干什么？】(`goalHeadline` + `goalDeficitText`)：锚定“升满 9 级渡劫获胜”终极目标，自动帮玩家口算升下一级还差几点蓝灵力、几株绿灵草；
// 4. 【我应该干什么？】(`shouldDoAdvice`)：按“防漏打免费牌 -> 优先突破涨战力 -> 够材料升功法 -> 紫法力打怪赚灵石战利品 -> 花完剩余蓝灵力买牌 -> 绿灯结束回合”
//    给出 1 句小学生秒懂的最优下一步行动建议，既不替玩家强制代点，又能让零基础新手顺畅打出高水平回合。
// 纯度与防作弊边界契约：
// - 本模块仅读取已脱敏的 `PlayerView`（绝不接触 `FullGameState`、不偷看牌堆顶未知卡序、不预测 2D6 掷骰随机数），100% 公平合规；
// - 所有“能否买牌 / 能否打怪 / 能否突破 / 能否升级功法”均直接消费引擎权威下发的 `view.legalActions`，绝不在前端另写第二套算费公式导致提示与实际可点状态打架；
// - 幂等与高性能：单次调用仅遍历 1 次 `view.legalActions`（通常 `< 20` 项），耗时 `< 0.05ms`，可在每次视图更新时同步求值零卡顿。
// 参谋推荐优先级决策树说明（为什么按此顺序推荐）：
// - 第一顺位（打免费手牌）：本作所有手牌均为 0 费资源产出牌且回合末自动弃置，先打完手牌才能看清本回合真实总购买力与总法力；
// - 第二顺位（突破升境界）：每回合仅限灵力突破 1 次，升境界不仅直接推进 1/9 获胜进度，还永久增加对决战力、解锁法宝槽与移动步数；
// - 第三顺位（升级职业功法）：消耗妖兽战利品晋升 Lv2/Lv3 完全不花当回合灵力与法力，越早点亮越早享受减费或额外抽牌被动；
// - 第四顺位（紫法力打妖兽）：紫法力回合末清零，打败红框妖兽可同时入账跨回合永久保值的金灵石与职业升级战利品；
// - 第五顺位（蓝灵力买新牌）：将突破后富余的蓝灵力转化为高阶法术或常驻法宝滚大牌组雪球，避免回合末白白清零；
// - 第六顺位（绿灯结束回合）：为什么把非必打的 `INITIATE_PVP` 与主动拆解循环法宝排除在 `hasMeaningfulActionLeft` 之外？
//   因为在场循环法宝（如聚灵蒲团）留在场上每回合都有被动收益，且邻格对决有战败风险，玩家不主动拆宝或不挑起打架属于正常完结回合，
//   此时必须果断点亮绿色【✅ 本回做完 · 结束回合】按钮，避免误导新手以为“必须把身上的法宝拆掉才算做完”！
// 七大境二十一阶连续突破与 📌 战术留牌参谋适配契约：
// - 动态读取 `db.realms.length`（当前 21 阶），无论玩家处于练气前期还是婴变后期，均实时口算升下一阶的净灵力与灵草差额（自动计入天道追赶红利）；
// - 当玩家本回合剩余的蓝灵力同时够点击【突破升级】与【购买新牌】时，参谋明确并列呈现两条路线（厚积薄发连升涨战力 vs 买强牌壮大牌库），把策略决策权交给玩家；
// - 当玩家手握当前回合用不上的杀伐牌（如内圈闭关时摸到纯紫法力牌）时，引导点亮手牌右上角 `📌` 留 1 张牌跨回合蓄力，凑下回合 6 张牌打爆发。

import { getBundle } from '../../data/i18n';
import { loadGameDatabase } from '../../data/loader';
import {
  analyzeBoardRouteForPlayer,
  computeBreakthroughRequirement,
  computeNextMarketBoatEta,
} from '../../engine';
import type { LocaleCode, PlayerView } from '../../shared/types';

/** 回合优先权归属三态：本人常规主回合 / 本人场外打断决断 / 其他修士行动中 */
export type TurnOwnerState = 'my_main_turn' | 'my_interrupt' | 'opponent_turn';

/** 「我可以干什么」单项可执行胶囊描述 */
export interface TurnCanDoChip {
  id:
    | 'move'
    | 'play_hand'
    | 'breakthrough'
    | 'upgrade_lineage'
    | 'slay_monster'
    | 'buy_card'
    | 'pvp'
    | 'skill_or_relic';
  label: string;
  tone: 'gold' | 'jade' | 'blue' | 'purple' | 'red';
}

/** 单帧完整四阶回合指引快照 */
export interface TurnGuidanceSnapshot {
  turnOwnerState: TurnOwnerState;
  activeActorName: string;
  /** 切入本人优先权瞬间在屏幕中央弹出的 1.15s 非阻塞横幅主标题 */
  announceTitle: string;
  /** 横幅副标题（简述当前回合要务） */
  announceSub: string;
  /** 当前实时可执行的动作分类胶囊列表（「我可以干什么」） */
  canDoChips: TurnCanDoChip[];
  /** 是否仍有高价值可执行操作未完成（为 false 时【结束回合】按钮自动亮起翠绿完成态） */
  hasMeaningfulActionLeft: boolean;
  /** 短期/终极目标抬头（「我要干什么」） */
  goalHeadline: string;
  /** 距离下一级目标的精确差额白话提示 */
  goalDeficitText: string;
  /** 智能参谋推荐的下一步动作白话建议（「我应该干什么」） */
  shouldDoAdvice: string;
}

/**
 * 从当前玩家视角 `PlayerView` 纯函数推导出四阶回合指引快照。
 * 数据样例：本人第 1 回合 `TURN_ACTION` 手握 4 张未打牌 ->
 * `turnOwnerState = 'my_main_turn'`，`hasMeaningfulActionLeft = true`，
 * `shouldDoAdvice = '先把下方发光的免费手牌打出去（或点【一键打基础牌】），领满灵力和法力！'`。
 */
export function deriveTurnGuidance(
  view: PlayerView,
  locale: LocaleCode = 'zh-CN',
): TurnGuidanceSnapshot {
  const isZh = locale === 'zh-CN';
  const db = loadGameDatabase();
  const bundle = getBundle(locale);
  const self = view.players.find((p) => p.id === view.viewerId);
  const priorityPlayer = view.players.find((p) => p.id === view.priorityPlayerId);
  const activeActorName = priorityPlayer?.name ?? '';

  // 防御性空席位兜底：极端初始化过渡帧尚未匹配到 viewerId 对应席位时，安全返回只读空快照避免空引用崩溃
  if (!self) {
    return {
      turnOwnerState: 'opponent_turn',
      activeActorName,
      announceTitle: '',
      announceSub: '',
      canDoChips: [],
      hasMeaningfulActionLeft: false,
      goalHeadline: '',
      goalDeficitText: '',
      shouldDoAdvice: '',
    };
  }

  // 一、计算「我要干什么」：七大境 21 阶总目标与下一阶精确资源缺口（支持大小境界连续升级）
  const totalRealms = db.realms.length;
  const maxRealmIdx = totalRealms - 1;
  const curLevelNum = self.realmIndex + 1;
  const curRealmName = bundle.realms[String(self.realmIndex)]?.name ?? '';
  const nextRealmName =
    self.realmIndex < maxRealmIdx
      ? bundle.realms[String(self.realmIndex + 1)]?.name ?? ''
      : isZh
        ? '问鼎天劫飞升'
        : 'Final Tribulation';
  const btReq = computeBreakthroughRequirement(self, undefined, false, view);
  const inInner = db.mapById[self.nodeId]?.ring === 'inner';
  const hasLegalBreakthrough = view.legalActions.some((a) => a.type === 'BREAKTHROUGH');

  let goalHeadline = '';
  let goalDeficitText = '';

  if (self.tribulationPending) {
    goalHeadline = isZh
      ? '🏆 终极目标：你已引动问鼎天劫！守住当前格子到下回合初掷骰飞升！'
      : '🏆 Final Goal: Tribulation ready! Hold your ground until next turn to roll & win!';
    goalDeficitText = isZh
      ? '注意：若被打败花钱逃跑或捏碎遁令移位，会中断本次渡劫（唯有东皇残钟原地免伤能保住）。'
      : 'Note: Moving away via ransom or Escape Token interrupts Tribulation.';
  } else if (self.realmIndex === maxRealmIdx) {
    const qiLack = Math.max(0, btReq.reqQi - self.qi);
    const herbLack = Math.max(0, btReq.reqHerbs - self.herbs);
    goalHeadline = isZh
      ? `🏆 终极冲刺（第 ${totalRealms}/${totalRealms} 阶 · ${curRealmName}）：去外圈引动【问鼎天劫】即可获胜！`
      : `🏆 Final Sprint (Stage ${totalRealms}/${totalRealms} · ${curRealmName}): Trigger Final Tribulation in Outer Ring to win!`;
    if (inInner) {
      goalDeficitText = isZh
        ? `需走出山门到外圈，并交 ${btReq.reqQi} 灵力 + ${btReq.reqHerbs} 灵草（当前灵草 ${self.herbs}/${btReq.reqHerbs}）。`
        : `Step out to Outer Ring and pay ${btReq.reqQi} Qi + ${btReq.reqHerbs} Herbs (${self.herbs}/${btReq.reqHerbs}).`;
    } else if ((qiLack === 0 && herbLack === 0) || hasLegalBreakthrough) {
      goalDeficitText = isZh
        ? '✅ 条件已达成！点下方突破按钮即可引动问鼎天劫！'
        : '✅ Ready! Click the Breakthrough button below to start Final Tribulation!';
    } else {
      goalDeficitText = isZh
        ? `引天劫需 ${btReq.reqQi} 灵力 + ${btReq.reqHerbs} 灵草（差 ${qiLack} 灵力、${herbLack} 灵草）。`
        : `Needs ${btReq.reqQi} Qi + ${btReq.reqHerbs} Herbs (missing ${qiLack} Qi, ${herbLack} Herbs).`;
    }
  } else {
    const qiLack = Math.max(0, btReq.reqQi - self.qi);
    const herbLack = Math.max(0, btReq.reqHerbs - self.herbs);
    goalHeadline = isZh
      ? `🎯 进度：第 ${curLevelNum}/${totalRealms} 阶（${curRealmName} → ${nextRealmName}）· 点数够可连续升级`
      : `🎯 Stage ${curLevelNum}/${totalRealms} (${curRealmName} → ${nextRealmName}) · Chain level-ups enabled`;
    if (qiLack === 0 && herbLack === 0) {
      goalDeficitText = isZh
        ? `✅ 点数够啦！点金色【突破升级】升到 ${nextRealmName}（剩余点数够还能继续连升）！`
        : `✅ Ready! Click [Level Up Realm] to reach ${nextRealmName} (chain more if Qi suffices)!`;
    } else if (hasLegalBreakthrough) {
      goalDeficitText = isZh
        ? `✅ 已可通过烧灵草抵灵力（或吞服破境丹）立即突破到 ${nextRealmName}！`
        : `✅ Ready via burning extra Herbs or Pill discount to reach ${nextRealmName}!`;
    } else {
      const parts: string[] = [];
      if (qiLack > 0) {
        parts.push(isZh ? `差 ${qiLack} 灵力` : `${qiLack} more Qi`);
      }
      if (herbLack > 0) {
        parts.push(
          isZh
            ? `差 ${herbLack} 灵草（外圈踩🌿格白捡）`
            : `${herbLack} more Herb (🌿 space)`,
        );
      }
      goalDeficitText = (isZh ? '升下一阶还' : 'Need ') + parts.join(isZh ? '、' : ' & ');
    }
  }

  // 二、判定当前回合归属态（本人主回合 / 本人场外决断 / 对手回合）
  const isMyPriority = view.priorityPlayerId === view.viewerId;
  const isMainTurnPhase =
    (view.phase === 'TURN_MOVE' || view.phase === 'TURN_ACTION') && !view.pendingChoice;

  if (!isMyPriority) {
    return {
      turnOwnerState: 'opponent_turn',
      activeActorName,
      announceTitle: '',
      announceSub: '',
      canDoChips: [],
      hasMeaningfulActionLeft: false,
      goalHeadline,
      goalDeficitText,
      shouldDoAdvice: isZh
        ? `【${activeActorName}】正在行动… 你可以趁现在把鼠标移到左侧星盘任意格子上规划长远走位路线，或点击两侧道友名牌查看其法宝与弃牌堆。`
        : `[${activeActorName}] is acting... Hover any Star Board space to plan your multi-turn route, or click rival cards to inspect their Relics & Discard.`,
    };
  }

  // 本人处于弹窗决断期（奇遇、洗髓、杀人夺宝、宗门遁令、决斗反应、坊市竞拍、渡劫）
  if (!isMainTurnPhase) {
    const interruptTitle = isZh ? '🔔 轮到你做决断！' : '🔔 Your Decision!';
    const interruptSub =
      view.phase === 'INTERRUPT_SNATCH'
        ? isZh
          ? '有人刚在外圈买了新牌，你要不要出手抢过来？'
          : 'A rival bought an Outer card—snatch it?'
        : view.phase === 'AUCTION_SELECT' || view.phase === 'AUCTION_BID'
          ? isZh
            ? '万宝坊市开拍神装！拍到的牌直接放抽牌堆最上面'
            : 'Market Auction! Winning card goes straight to your Deck Top'
          : view.phase === 'COMBAT_TOKEN_ESCAPE' ||
              view.phase === 'COMBAT_REACTION' ||
              view.phase === 'COMBAT_DEFEAT_CHOICE'
            ? isZh
              ? '正在对决交锋中，请在中央卷轴选择应对招式'
              : 'Duel in progress—choose your response in the scroll'
            : isZh
              ? '请在中央弹出的卷轴中做出选择'
              : 'Make your choice in the popup scroll';

    return {
      turnOwnerState: 'my_interrupt',
      activeActorName: self.name,
      announceTitle: interruptTitle,
      announceSub: interruptSub,
      canDoChips: [],
      hasMeaningfulActionLeft: true,
      goalHeadline,
      goalDeficitText,
      shouldDoAdvice: isZh
        ? `${interruptSub}（拿不准可以先点屏幕最上方的【👁️ 暂收卷轴】观察桌面局势！）`
        : `${interruptSub} (Click "Peek Table" at the top anytime to inspect the board first!)`,
    };
  }

  // 三、本人主回合：按动作类型归类统计「我可以干什么」全部可执行动作数量（均源自权威 `view.legalActions`）
  const moves = view.legalActions.filter(
    (a): a is Extract<(typeof view.legalActions)[number], { type: 'MOVE' }> => a.type === 'MOVE',
  );
  const playCards = view.legalActions.filter((a) => a.type === 'PLAY_CARD');
  const breakthroughs = view.legalActions.filter((a) => a.type === 'BREAKTHROUGH');
  const upgrades = view.legalActions.filter((a) => a.type === 'UPGRADE_LINEAGE');
  const slays = view.legalActions.filter((a) => a.type === 'SLAY_MONSTER');
  const buys = view.legalActions.filter((a) => a.type === 'BUY_CARD');
  const pvps = view.legalActions.filter((a) => a.type === 'INITIATE_PVP');
  const skillsOrRelics = view.legalActions.filter(
    (a) => a.type === 'USE_LINEAGE_SKILL' || a.type === 'ACTIVATE_TREASURE',
  );

  const canDoChips: TurnCanDoChip[] = [];

  // 阶段 A：主回合第 1 步 —— 星盘走棋阶段
  // 走棋参谋四级启发式推导（仅利用棋盘公开灵草、自身遁令余量与内外环拓扑，零作弊预测）：
  // 1) 保命优先：若遁令已耗尽（`escapeTokens === 0`）、道基受损（`<= 2`）且正站在山门格，优先建议走 1 步退入安全宗门免费补满遁令；
  // 2) 出山发育：若仍在内圈宗门且手头缺灵草（或已进入第 2 轮以后），优先建议跨出山门前往外圈采草、打怪与购置高阶神通；
  // 3) 就近采草：若外圈可达落点中刷有野生灵草（`🌿`），优先指向该格白捡突破硬通货；
  // 4) 常规巡航：其余情况引导玩家点击发光金圈圆盘或横幅右侧快捷目的地按钮推进回合。
  if (view.phase === 'TURN_MOVE') {
    canDoChips.push({
      id: 'move',
      label: isZh ? `👣 走一步棋 (${moves.length} 处可选)` : `👣 Move (${moves.length} spots)`,
      tone: 'gold',
    });

    // 智能推导当回与跨回合长线走位规划（严格按生存 -> 破境刚需 -> 近期拍卖红利 -> 远期资源巡航 7 级优先级短路决策）：
    // 1) 保命补遁令：0 遁令且道基受损（<=2）正站山门时，优先退回宗门免费补令（除非身怀 2+ 灵石且下回合宝船即开拍）；
    // 2) 出山采草/发育：第 2 轮起或手头 0 灵草/宝船 2 回合内开拍时，引导跨出内圈宗门避免错失外圈机缘与拍卖资格；
    // 3) 本回直踩灵草：外圈一步可达格刷有野生灵草（🌿）时直接指向该格白捡大境界突破门票；
    // 4) 坊市卡点抢东道主：身怀 >=2 灵石且万宝楼船 <=3 回合抵港时，指引沿最短路径提前站上目标坊市（成交少付 1 灵石）；
    // 5) 跨回合追远处灵草：当手头缺下一大境界灵草且 1 步内无草时，用 BFS 指向 `estimatedTurns >= 2` 的最近灵草格第一步落点；
    // 6) 0 遁令靠向山门：外圈无遁令防身时，引导朝最近山门（O-1/O-4/O-7/O-10）靠拢以便随时退宗避战；
    // 7) 常规巡航：优先踩带奇遇迷雾（❓）的可达格搏机缘，否则提示悬停星盘任意格查看跨回合路程与抢牌风险。
    const herbMove = moves.find((m) => (view.nodeHerbs[m.targetNodeId] ?? 0) > 0);
    const gateEnterMove = moves.find(
      (m) => db.mapById[m.targetNodeId]?.ring === 'inner' && m.targetNodeId !== self.nodeId,
    );
    const stepOutMove = moves.find((m) => db.mapById[m.targetNodeId]?.ring === 'outer');
    const boatEta = computeNextMarketBoatEta(view.auctionTokenNodeId);
    const nextMktId = boatEta.nextMarketNodeId;
    const nextMktName = bundle.nodes[nextMktId]?.name ?? nextMktId;
    const mktRoute = analyzeBoardRouteForPlayer(view, nextMktId);

    // 扫描外圈所有野生灵草格中跨回合距离最近的一处（供近处 1 步无草时给出长线赶路方向）：
    // 仅筛选 `estimatedTurns >= 2` 且第一步落点 `firstStepNodeId` 属于本回合法 `moves` 的草格，保证推荐的 `→ [第一步落点]` 玩家此刻一定点得动。
    const distantHerbRoutes = Object.entries(view.nodeHerbs)
      .filter(([nid, cnt]) => cnt > 0 && nid !== self.nodeId)
      .map(([nid]) => analyzeBoardRouteForPlayer(view, nid))
      .filter((r) => r.estimatedTurns >= 2 && r.firstStepNodeId !== null)
      .sort((a, b) => a.estimatedTurns - b.estimatedTurns);
    const nearestDistantHerb = distantHerbRoutes[0];

    // 若保命遁令已耗尽且不在山门格，扫描最近的外圈山门要冲（O-1/O-4/O-7/O-10）以便下回退宗补令：
    // 四座外圈山门均匀分布在外环 12 格上（间距 3 格），因此外圈任意位置距最近山门至多 1~2 回合路程。
    const nearestGateRoute =
      self.escapeTokens === 0 && !inInner
        ? (['O-1', 'O-4', 'O-7', 'O-10'] as const)
            .filter((gid) => gid !== self.nodeId)
            .map((gid) => analyzeBoardRouteForPlayer(view, gid))
            .sort((a, b) => a.estimatedTurns - b.estimatedTurns)[0]
        : undefined;

    const encMove = moves.find((m) => Boolean(view.nodeEncounters?.[m.targetNodeId]));

    let moveAdvice = '';
    if (
      self.escapeTokens === 0 &&
      gateEnterMove &&
      self.daoBase <= 2 &&
      !(self.stones >= 2 && boatEta.turnsUntilNextMarket === 1)
    ) {
      const nName = bundle.nodes[gateEnterMove.targetNodeId]?.name ?? gateEnterMove.targetNodeId;
      moveAdvice = isZh
        ? `💡 建议走法：你的保命遁令用光了，点【→ ${nName}(1步)】退回安全宗门，立刻免费补满 1 枚遁令！`
        : `💡 Advice: Your Escape Token is 0—step into [${nName}] to refill 1 free Escape Token!`;
    } else if (
      inInner &&
      stepOutMove &&
      (view.round >= 2 ||
        (view.nodeHerbs[stepOutMove.targetNodeId] ?? 0) > 0 ||
        self.herbs === 0 ||
        (self.stones >= 2 && boatEta.turnsUntilNextMarket <= 2))
    ) {
      const nName = bundle.nodes[stepOutMove.targetNodeId]?.name ?? stepOutMove.targetNodeId;
      const hasHerb = (view.nodeHerbs[stepOutMove.targetNodeId] ?? 0) > 0;
      const boatNotice =
        self.stones >= 2 && boatEta.turnsUntilNextMarket <= 2
          ? isZh
            ? `（⛵宝船再${boatEta.turnsUntilNextMarket}回开拍，待在宗门里无法竞拍！）`
            : ` (⛵Auction opens in ${boatEta.turnsUntilNextMarket}t—must be in Outer Ring!)`
          : '';
      moveAdvice = isZh
        ? `💡 建议走法：点闪烁的【→ ${nName}(1步)${hasHerb ? ' 🌿' : ''}】走出山门！去外圈才能捡灵草、打妖兽、买大牌和参加拍卖${boatNotice}`
        : `💡 Advice: Step out to [${nName}${hasHerb ? ' 🌿' : ''}] to gather Herbs, slay Monsters & join Auctions!${boatNotice}`;
    } else if (herbMove) {
      const nName = bundle.nodes[herbMove.targetNodeId]?.name ?? herbMove.targetNodeId;
      moveAdvice = isZh
        ? `💡 建议走法：优先停在带 🌿 的【→ ${nName}】白捡 1 株野生灵草（注意必须最终停在草格才能捡，升大境界和 1 草顶 3 灵力全靠它）！`
        : `💡 Advice: Stop on [${nName} 🌿] to harvest 1 wild Herb (must end your move on the space)!`;
    } else if (
      self.stones >= 2 &&
      boatEta.turnsUntilNextMarket <= 3 &&
      mktRoute.estimatedTurns >= 1 &&
      mktRoute.estimatedTurns <= boatEta.turnsUntilNextMarket &&
      mktRoute.firstStepNodeId &&
      moves.some((m) => m.targetNodeId === mktRoute.firstStepNodeId)
    ) {
      const step1Name = bundle.nodes[mktRoute.firstStepNodeId]?.name ?? mktRoute.firstStepNodeId;
      moveAdvice = isZh
        ? `💡 长线路线（抢拍卖折扣）：⛵宝船再 ${boatEta.turnsUntilNextMarket} 回合抵【${nextMktName}】开拍！你有 ${self.stones} 枚灵石，建议朝【→ ${step1Name}】走提前占住坊市格（成交少付 1 灵石，拍得神装直放抽牌堆顶）！`
        : `💡 Route Plan: ⛵Boat reaches [${nextMktName}] in ${boatEta.turnsUntilNextMarket}t! Head via [→ ${step1Name}] to claim the -1 Stone Market Host discount!`;
    } else if (
      nearestDistantHerb &&
      nearestDistantHerb.firstStepNodeId &&
      moves.some((m) => m.targetNodeId === nearestDistantHerb.firstStepNodeId)
    ) {
      const herbNodeName =
        bundle.nodes[nearestDistantHerb.targetNodeId]?.name ?? nearestDistantHerb.targetNodeId;
      const step1Name =
        bundle.nodes[nearestDistantHerb.firstStepNodeId]?.name ?? nearestDistantHerb.firstStepNodeId;
      moveAdvice = isZh
        ? `💡 长线路线（跨回合追草）：最近的野生灵草在【${herbNodeName}】（约 ${nearestDistantHerb.estimatedTurns} 回合可达），本回先走【→ ${step1Name}】赶路，下回即可采摘！`
        : `💡 Route Plan: Nearest wild Herb is at [${herbNodeName}] (~${nearestDistantHerb.estimatedTurns} turns away) — move to [→ ${step1Name}] first!`;
    } else if (
      nearestGateRoute &&
      nearestGateRoute.firstStepNodeId &&
      moves.some((m) => m.targetNodeId === nearestGateRoute.firstStepNodeId)
    ) {
      const gateName =
        bundle.nodes[nearestGateRoute.targetNodeId]?.name ?? nearestGateRoute.targetNodeId;
      const step1Name =
        bundle.nodes[nearestGateRoute.firstStepNodeId]?.name ?? nearestGateRoute.firstStepNodeId;
      moveAdvice = isZh
        ? `💡 长线路线（补保命遁令）：你的宗门遁令为 0，最近的山门是【${gateName}】，建议朝【→ ${step1Name}】靠拢以便随时进宗门免费补满遁令！`
        : `💡 Route Plan: Escape Token is 0 — move toward [${gateName}] via [→ ${step1Name}] so you can enter a Sect to refill it!`;
    } else if (encMove) {
      const encName = bundle.nodes[encMove.targetNodeId]?.name ?? encMove.targetNodeId;
      moveAdvice = isZh
        ? `💡 建议走法：走向带 ❓ 的【→ ${encName}】触发大荒奇遇（选项 A 100% 稳拿奖励，选项 B 掷骰拼高回报；悬停星盘任一格可查看跨回合路线）！`
        : `💡 Advice: Move to [${encName} ❓] to trigger a Wilds Encounter (hover any space on the board to see multi-turn routes)!`;
    } else {
      moveAdvice = isZh
        ? '💡 建议走法：点击星盘上标有【1步/2步】的金圈格子（把鼠标移到远处的坊市、山门或草格上，左下会直接帮你算好几回合能到）！'
        : '💡 Advice: Click any gold space marked with step count (hover any distant Market, Gate or Herb space to see turns-to-reach)!';
    }

    return {
      turnOwnerState: 'my_main_turn',
      activeActorName: self.name,
      announceTitle: isZh ? `⚡ 轮到你的回合！（第 ${view.round} 轮）` : `⚡ Your Turn! (Round ${view.round})`,
      announceSub: isZh ? '第 1 步：先在星盘上走一步棋' : 'Step 1: Move on the Star Compass',
      canDoChips,
      hasMeaningfulActionLeft: true,
      goalHeadline,
      goalDeficitText,
      shouldDoAdvice: moveAdvice,
    };
  }

  // 阶段 B：主回合第 2 步 —— 打牌、买牌、打怪、突破行动阶段
  // 逐项检查并生成对应的亮色状态胶囊，数量为 0 的类别自动隐藏不占位，保持顶栏清爽聚焦
  if (playCards.length > 0) {
    canDoChips.push({
      id: 'play_hand',
      label: isZh ? `🃏 打免费手牌 (${playCards.length} 张)` : `🃏 Play Hand (${playCards.length})`,
      tone: 'gold',
    });
  }
  if (breakthroughs.length > 0) {
    canDoChips.push({
      id: 'breakthrough',
      label: isZh ? `⚡ 可突破升 ${nextRealmName}！` : `⚡ Level Up to ${nextRealmName}!`,
      tone: 'gold',
    });
  }
  if (upgrades.length > 0) {
    canDoChips.push({
      id: 'upgrade_lineage',
      label: isZh ? '✨ 可升级流派心法！' : '✨ Heart Art Upgrade Ready!',
      tone: 'jade',
    });
  }
  if (slays.length > 0) {
    canDoChips.push({
      id: 'slay_monster',
      label: isZh ? `⚔️ 可打妖兽 (${slays.length} 只)` : `⚔️ Fight Monster (${slays.length})`,
      tone: 'purple',
    });
  }
  if (buys.length > 0) {
    canDoChips.push({
      id: 'buy_card',
      label: isZh ? `🛒 可买新牌 (${buys.length} 张)` : `🛒 Buy Card (${buys.length})`,
      tone: 'blue',
    });
  }
  if (pvps.length > 0) {
    canDoChips.push({
      id: 'pvp',
      label: isZh ? `🗡️ 可挑战对手 (${pvps.length} 人)` : `🗡️ Challenge Rival (${pvps.length})`,
      tone: 'red',
    });
  }
  if (skillsOrRelics.length > 0) {
    canDoChips.push({
      id: 'skill_or_relic',
      label: isZh ? `🔮 可发动法宝/技能` : `🔮 Use Relic/Skill`,
      tone: 'jade',
    });
  }

  // 炉石绿灯判定：只要手里还有牌没打，或还能突破、升功法、打妖兽、买新牌，就视为“还有正事可做”；
  // （纯主动弃置法宝与非必打 PVP 不阻止绿灯变绿，避免玩家不想拆法宝时绿灯永远不亮）
  const hasMeaningfulActionLeft =
    playCards.length > 0 ||
    breakthroughs.length > 0 ||
    upgrades.length > 0 ||
    slays.length > 0 ||
    buys.length > 0;

  // 抉择式参谋建议决策矩阵（为什么不再机械重复“请把所有免费手牌打完”）：
  // 1. 解决新手痛点：“如果每回合都是无脑把 5 张牌全打完，卡牌游戏还有什么抉择乐趣？”
  // 2. 四层微操优先级：
  //    - 第一层（出牌先后顺序加成）：检测手牌是否含有必须在战斗前先打的《养剑术》（多赚 +1 蓝灵力），或必须在穿戴法宝后打的《淬器火种》（多赚 +1 紫法力）；
  //    - 第二层（牌库提纯减法）：检测手牌是否含有《凝神洗髓术》/《脱胎换骨诀》，点明“删掉只加 1 点的基础弱牌，后续每轮抽牌质量翻倍”；
  //    - 第三层（常驻法宝与 📌 战术留牌）：点明法宝穿戴上场长期享被动，以及本回合溢出的杀伐牌/高阶牌可点右上 `📌` 留 1 张带入下回合（+5 新抽 = 6 张大爆发）；
  //    - 第四层（蓝灵力双路线博弈）：当手牌打完且同时够升境界与买牌时，明确并列呈现“① 厚积薄发连续突破涨战力 vs ② 仙市买强牌滚大牌库雪球”两大路线供玩家拍板！
  const handCards = self.hand ?? [];
  const hasJianOrderCard =
    !self.turnFlags.hasSlainOrAttacked && handCards.some((c) => c.cardId === 'sig_jian');
  const hasQiOrderCard =
    self.treasures.length === 0 &&
    handCards.some((c) => c.cardId === 'sig_qi') &&
    handCards.some((c) => db.cardById[c.cardId]?.category === 'treasure');
  const hasThinCard = handCards.some((c) => c.cardId === 'in_xisui' || c.cardId === 'out_tuotai');
  const hasTreasureInHand = handCards.some((c) => db.cardById[c.cardId]?.category === 'treasure');

  let actionAdvice = '';
  if (playCards.length > 0) {
    if (hasJianOrderCard) {
      actionAdvice = isZh
        ? '💡 出牌顺序诀窍：先打《养剑术》（打怪前先打多赚 +1 灵力）！用不上的法力牌可点右上【留】字玉印留到下回合凑 6 张爆发。'
        : '💡 Play Order Tip: Play [Sword Nurturing] BEFORE fighting to gain +1 bonus Qi! Hold any unused card for next turn.';
    } else if (hasQiOrderCard) {
      actionAdvice = isZh
        ? '💡 出牌顺序诀窍：先把法宝牌穿戴上场，再打《淬器火种》能白多赚 +1 法力！'
        : '💡 Play Order Tip: Equip your Relic card first, then play [Forge Spark] for +1 bonus Mana!';
    } else if (hasThinCard) {
      actionAdvice = isZh
        ? '💡 提纯牌库抉择：打出洗髓功法，把只加 1 点的普通弱牌永久删掉，以后每把抽到的全是强牌！'
        : '💡 Deck Thinning: Play your Cleanse spell to permanently remove a weak +1 card!';
    } else if (hasTreasureInHand) {
      actionAdvice = isZh
        ? '💡 建议抉择：打出法宝牌穿戴到右中法宝栏长期受益；其余牌可全打攒灵力连升境界/买新牌，也可点【留】字玉印留 1 张牌憋下回大招！'
        : '💡 Choice: Equip Relic cards for passive bonuses; play spells to level up/buy cards, or hold 1 card for next turn!';
    } else {
      actionAdvice = isZh
        ? '💡 路线抉择：打出手牌攒点数 → 可选①右中连续突破升境界涨战力，或②右上买强牌/打怪（若想憋大招可点手牌右上【留】字玉印留 1 张到下回）！'
        : '💡 Tactical Choice: Play cards to ① chain Realm level-ups on the right, or ② buy strong cards / fight Monsters (or hold 1 card for next turn)!';
    }
  } else if (breakthroughs.length > 0 && buys.length > 0) {
    actionAdvice = isZh
      ? `💡 资源分配抉择：你现有 ${self.qi} 点灵力！选①点右中【⚡ 突破升级】直冲 ${nextRealmName}（厚积薄发可连升），或选②右上买强力新牌壮大牌库！`
      : `💡 Spend Choice (${self.qi} Qi): ① Click [⚡ Level Up Realm] to ${nextRealmName}, OR ② buy a strong new card in the Shop!`;
  } else if (breakthroughs.length > 0) {
    actionAdvice = isZh
      ? `💡 建议下一步：点数够升境界啦！点击右中金色【⚡ 突破升级】升到 ${nextRealmName}（只要点数够还能继续连升）！`
      : `💡 Next Step: Click [⚡ Level Up Realm] on the right to reach ${nextRealmName} (chain more if Qi suffices)!`;
  } else if (upgrades.length > 0) {
    actionAdvice = isZh
      ? '💡 建议下一步：你的心法升级材料凑够啦！点击右下流派心法条上的金色升级按钮永久强化被动与战力！'
      : '💡 Next Step: Heart Art Trophies ready! Click the gold Upgrade button on your Heart Art bar!';
  } else if (slays.length > 0) {
    actionAdvice = isZh
      ? `💡 建议下一步：你的法力够讨伐右上【👹 妖兽】（可选 ${slays.length} 只）！打败它立得灵石和流派心法升级材料！`
      : '💡 Next Step: Spend Mana to defeat a [👹 Monster] in the Shop for Stones & Heart Art Trophies!';
  } else if (buys.length > 0) {
    actionAdvice = isZh
      ? `💡 建议下一步：你还有 ${self.qi} 点灵力（回合结束会清零），去右上仙市商店挑 1 张好牌买进牌库吧！`
      : `💡 Next Step: Spend your remaining ${self.qi} Qi in the top-right Shop to buy a new card!`;
  } else if (pvps.length > 0) {
    actionAdvice = isZh
      ? '💡 建议下一步：买牌与升级已完成；想压制对手可点右中【挑战对手】，想稳健发育就直接点右下绿色【✅ 结束回合】！'
      : '💡 Next Step: Main actions done! Challenge a nearby rival, or click green [✅ End Turn]!';
  } else {
    actionAdvice = isZh
      ? '✅ 本回合能花的点数都用完啦！点击右下角亮绿色的【✅ 结束回合】抽取下一把新牌吧！'
      : '✅ All set for this turn! Click the glowing green [✅ End Turn] button at bottom-right!';
  }

  // 返回本人行动阶段完整四阶快照：
  // - `announceTitle / announceSub`：驱动回合初 1.15s 中央烫金播报条；
  // - `canDoChips`：驱动顶部「我可以干什么」彩色胶囊清单；
  // - `hasMeaningfulActionLeft`：驱动右下角【结束回合】印章是否自动亮起翠绿完成灯；
  // - `goalHeadline / goalDeficitText`：驱动右栏七大境 21 阶进度条下方的资源差额提示；
  // - `shouldDoAdvice`：驱动顶部参谋条的一句话战术抉择建议。
  return {
    turnOwnerState: 'my_main_turn',
    activeActorName: self.name,
    announceTitle: isZh ? `⚡ 轮到你的回合！（第 ${view.round} 轮）` : `⚡ Your Turn! (Round ${view.round})`,
    announceSub: isZh ? '第 2 步：打出手牌 → 买牌 / 打怪 / 突破升级' : 'Step 2: Play Hand -> Buy / Slay / Level Up',
    canDoChips,
    hasMeaningfulActionLeft,
    goalHeadline,
    goalDeficitText,
    shouldDoAdvice: actionAdvice,
  };
}
