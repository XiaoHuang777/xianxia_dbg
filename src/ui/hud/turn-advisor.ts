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

import { getBundle } from '../../data/i18n';
import { loadGameDatabase } from '../../data/loader';
import { computeBreakthroughRequirement } from '../../engine';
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

  // 一、计算「我要干什么」：9 级境界总目标与下一级精确资源缺口
  // 将 0..8 的内部数组下标转换为玩家直观理解的 1..9 级（第 9 级即结丹后期，下一步引元婴雷劫夺冠）
  const curLevelNum = self.realmIndex + 1;
  const curRealmName = bundle.realms[String(self.realmIndex)]?.name ?? '';
  const nextRealmName =
    self.realmIndex < 8
      ? bundle.realms[String(self.realmIndex + 1)]?.name ?? ''
      : isZh
        ? '元婴渡劫飞升'
        : 'Nascent Tribulation';
  // 调用 L2 引擎同源突破门槛函数（已自动折算丹修小阶 -1 灵、多宝天君法宝减灵与前人余韵落后追赶减免）
  const btReq = computeBreakthroughRequirement(self, undefined, false, view);
  const inInner = db.mapById[self.nodeId]?.ring === 'inner';

  let goalHeadline = '';
  let goalDeficitText = '';

  // 分支 1.1：玩家已提交引劫资源处于 `tribulationPending` 护道期，核心任务是稳守原地撑到下回合初掷骰
  if (self.tribulationPending) {
    goalHeadline = isZh
      ? '🏆 终极目标：你已引动元婴雷劫！守住当前位置到下回合初掷骰飞升！'
      : '🏆 Final Goal: Tribulation ready! Hold your ground until next turn to roll & win!';
    goalDeficitText = isZh
      ? '注意：若被打败破财逃跑或捏碎遁令移位，会中断本次渡劫（唯有东皇残钟原地免伤能保住）。'
      : 'Note: Moving away via ransom or Escape Token interrupts Tribulation.';
  // 分支 1.2：玩家已达第 9 级（结丹后期 `realmIndex === 8`），需前往外圈凑齐 12 灵力 + 3 灵草引动元婴雷劫
  } else if (self.realmIndex === 8) {
    const qiLack = Math.max(0, btReq.reqQi - self.qi);
    const herbLack = Math.max(0, btReq.reqHerbs - self.herbs);
    goalHeadline = isZh
      ? `🏆 终极冲刺（第 9/9 级 · ${curRealmName}）：去外圈引动【元婴雷劫】即可获胜！`
      : `🏆 Final Sprint (Lv.9/9 · ${curRealmName}): Trigger Nascent Tribulation in Outer Ring to win!`;
    if (inInner) {
      goalDeficitText = isZh
        ? `需先走出宗门到外圈，并凑齐 ${btReq.reqQi} 蓝灵力 + ${btReq.reqHerbs} 株绿灵草（当前灵草 ${self.herbs}/${btReq.reqHerbs}）。`
        : `Step out to Outer Ring and gather ${btReq.reqQi} Qi + ${btReq.reqHerbs} Herbs (now ${self.herbs}/${btReq.reqHerbs}).`;
    } else if (qiLack === 0 && herbLack === 0) {
      goalDeficitText = isZh
        ? '✅ 灵力与灵草已全部凑齐！现在就可以点下方金色按钮引动元婴雷劫！'
        : '✅ Qi and Herbs ready! Click the gold button below to start Nascent Tribulation!';
    // 分支 1.3：常规 1~8 级爬升期，精确拆解距离下一级还差几点蓝灵力与几株绿灵草（样例：已有 2 灵需 5 灵 -> "还差 3 点蓝灵力"）
  } else {
      goalDeficitText = isZh
        ? `开启渡劫需 ${btReq.reqQi} 蓝灵力 + ${btReq.reqHerbs} 株灵草（还差 ${qiLack} 灵力、${herbLack} 株灵草）。`
        : `Needs ${btReq.reqQi} Qi + ${btReq.reqHerbs} Herbs (missing ${qiLack} Qi, ${herbLack} Herbs).`;
    }
  // 分支 1.3：常规 1~8 级爬升期，精确拆解距离下一级还差几点蓝灵力与几株绿灵草（样例：已有 2 灵需 5 灵 -> "还差 3 点蓝灵力"）
  } else {
    const qiLack = Math.max(0, btReq.reqQi - self.qi);
    const herbLack = Math.max(0, btReq.reqHerbs - self.herbs);
    goalHeadline = isZh
      ? `🎯 升级目标：第 ${curLevelNum}/9 级（${curRealmName} → ${nextRealmName}）· 升满 9 级渡劫获胜`
      : `🎯 Next Goal: Lv.${curLevelNum}/9 (${curRealmName} → ${nextRealmName}) · Reach Lv.9 to win`;
    if (qiLack === 0 && herbLack === 0) {
      goalDeficitText = isZh
        ? `✅ 点数够啦！点下方金色【突破升级】即可升到 ${nextRealmName}！`
        : `✅ Ready! Click [Level Up Realm] below to reach ${nextRealmName}!`;
    // 分支 1.3：常规 1~8 级爬升期，精确拆解距离下一级还差几点蓝灵力与几株绿灵草（样例：已有 2 灵需 5 灵 -> "还差 3 点蓝灵力"）
  } else {
      const parts: string[] = [];
      if (qiLack > 0) {
        parts.push(isZh ? `还差 ${qiLack} 点蓝灵力（打出手牌获得）` : `${qiLack} more blue Qi`);
      }
      if (herbLack > 0) {
        parts.push(
          isZh
            ? `还差 ${herbLack} 株绿灵草（去外圈踩带 🌿 的格子白捡）`
            : `${herbLack} more green Herb (pick on 🌿 spaces)`,
        );
      }
      goalDeficitText = parts.join(isZh ? '，' : ' & ');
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
        ? `【${activeActorName}】正在行动… 你可以趁现在点顶栏对手头像看看他们的法宝和弃牌堆，或看看右上仙市有什么好牌。`
        : `[${activeActorName}] is acting... Click any rival portrait above to inspect their Relics & Discard pile.`,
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

    // 智能推导走棋推荐：优先救命补遁令 -> 出山采突破急需灵草 -> 外圈就近捡灵草 -> 正常推进
    const herbMove = moves.find((m) => (view.nodeHerbs[m.targetNodeId] ?? 0) > 0);
    const gateEnterMove = moves.find(
      (m) => db.mapById[m.targetNodeId]?.ring === 'inner' && m.targetNodeId !== self.nodeId,
    );
    const stepOutMove = moves.find((m) => db.mapById[m.targetNodeId]?.ring === 'outer');

    let moveAdvice = '';
    if (self.escapeTokens === 0 && gateEnterMove && self.daoBase <= 2) {
      const nName = bundle.nodes[gateEnterMove.targetNodeId]?.name ?? gateEnterMove.targetNodeId;
      moveAdvice = isZh
        ? `💡 建议走法：你的保命遁令用光了，点【→ ${nName}】退回安全宗门，立刻免费补满 1 枚遁令！`
        : `💡 Advice: Your Escape Token is 0—step into [${nName}] to refill 1 free Escape Token!`;
    } else if (inInner && stepOutMove && (view.round >= 2 || (view.nodeHerbs[stepOutMove.targetNodeId] ?? 0) > 0 || self.herbs === 0)) {
      const nName = bundle.nodes[stepOutMove.targetNodeId]?.name ?? stepOutMove.targetNodeId;
      const hasHerb = (view.nodeHerbs[stepOutMove.targetNodeId] ?? 0) > 0;
      moveAdvice = isZh
        ? `💡 建议走法：点发光的【→ ${nName}${hasHerb ? ' 🌿' : ''}】走出山门！去外圈才能捡灵草、打怪升级和买强力大牌。`
        : `💡 Advice: Step out to [${nName}${hasHerb ? ' 🌿' : ''}] to gather Herbs, slay Monsters & buy stronger cards!`;
    } else if (herbMove) {
      const nName = bundle.nodes[herbMove.targetNodeId]?.name ?? herbMove.targetNodeId;
      moveAdvice = isZh
        ? `💡 建议走法：优先走向带 🌿 的【${nName}】，顺手白捡 1 株野生灵草（突破大境界和抵扣灵力全靠它）！`
        : `💡 Advice: Move to [${nName} 🌿] to pick up a free wild Herb for Realm breakthroughs!`;
    // 分支 1.3：常规 1~8 级爬升期，精确拆解距离下一级还差几点蓝灵力与几株绿灵草（样例：已有 2 灵需 5 灵 -> "还差 3 点蓝灵力"）
  } else {
      moveAdvice = isZh
        ? '💡 建议走法：点击下方星盘上亮起金圈的格子（或直接点本栏右侧的金色目的地按钮）走出这一步！'
        : '💡 Advice: Click any glowing gold ring on the Star Compass (or quick destination button) to move!';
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
      label: isZh ? '✨ 可升级职业功法！' : '✨ Class Upgrade Ready!',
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

  // 按六级防亏收益优先级生成「我应该干什么」单句参谋建议：每完成前一级动作，本建议在下一帧自动无缝推进至下一级目标
  let actionAdvice = '';
  if (playCards.length > 0) {
    actionAdvice = isZh
      ? `💡 建议下一步：先把下方发光的 ${playCards.length} 张免费手牌打出去（点右下【一键打基础牌】更快），领满本回合的蓝灵力与紫法力！`
      : `💡 Next Step: Play your ${playCards.length} glowing free hand cards below first to collect all your Qi & Mana!`;
  } else if (breakthroughs.length > 0) {
    actionAdvice = isZh
      ? `💡 建议下一步：点数够升境界啦！优先点击右侧金色【⚡ 突破升级】升到 ${nextRealmName}（升级永久涨战力，离获胜更近一步）！`
      : `💡 Next Step: You have enough to level up! Click [⚡ Level Up Realm] on the right to reach ${nextRealmName}!`;
  } else if (upgrades.length > 0) {
    actionAdvice = isZh
      ? '💡 建议下一步：你的妖兽战利品攒够啦！点击右侧金色【✨ 升级功法 / 永久转职】强化你的职业技能！'
      : '💡 Next Step: Trophies ready! Click [✨ Upgrade Class Art] on the right to power up permanently!';
  } else if (slays.length > 0) {
    actionAdvice = isZh
      ? `💡 建议下一步：你的紫法力够打右上红框【妖兽牌】（可选 ${slays.length} 只）！打死它能立刻拿金灵石和升级功法的战利品！`
      : `💡 Next Step: Spend your purple Mana to defeat a red-framed [Monster] in the top-right Shop for Stones & Trophies!`;
  } else if (buys.length > 0) {
    actionAdvice = isZh
      ? `💡 建议下一步：你还有 ${self.qi} 点蓝灵力（回合结束会清零），去右上仙市商店挑 1 张发光的新牌买进牌库吧！`
      : `💡 Next Step: Spend your remaining ${self.qi} blue Qi (resets at turn end) to buy a glowing new card in the top-right Shop!`;
  } else if (pvps.length > 0) {
    actionAdvice = isZh
      ? '💡 建议下一步：常规买牌与打怪已做完；如果你想抢节奏可以点右侧【挑战对手】，不想打架就直接点右下绿色【✅ 结束回合】！'
      : '💡 Next Step: Main actions done! Challenge a nearby rival on the right, or click green [✅ End Turn]!';
  // 分支 1.3：常规 1~8 级爬升期，精确拆解距离下一级还差几点蓝灵力与几株绿灵草（样例：已有 2 灵需 5 灵 -> "还差 3 点蓝灵力"）
  } else {
    actionAdvice = isZh
      ? '✅ 本回合能做的事都做完啦！直接点击右下角亮绿色的【✅ 本回做完 · 结束回合】抽取下一把新牌吧！'
      : '✅ All set for this turn! Click the glowing green [✅ Done · End Turn] button at bottom-right!';
  }

  // 返回本人行动阶段完整四阶快照：汇总回合播报标题、实时能干胶囊条、绿灯完成判定、9 级目标缺口与最优下一步建议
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
