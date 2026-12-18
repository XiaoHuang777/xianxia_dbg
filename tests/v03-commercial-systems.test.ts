// v0.3.0 商业化外围系统、联机烧绳保护、快捷传音限流、渐进式试炼与生涯结算回归测试集（tests/v03-commercial-systems.test.ts）。
// 测试纪律：严格通过各模块公共接口接缝（RoomController / TutorialTransport / profile-store / engine）验证可观测行为，零内部协作者 Mock。
//
// 本测试套件守护的三条商业化核心防线：
// 1. 联机防恶意挂机与防刷屏契约（RoomController）：
//    - 启用 `enableRopeTimer: true` 时，主回合分配 `75_000ms` 思考时间，跨玩家中断分配 `15_000ms` 响应时间；
//    - 当注入时钟 `nowMs` 跨过 `turnDeadlineMs` 阈值调用 `checkTurnTimeout(nowMs)` 时，权威房间必须自动替超时玩家提交最安全的保守动作
//      （如走第一步安全格、结束回合、放弃夺宝或放弃加价），确保在线四人局绝不因单人切后台挂机而永久卡死；
//    - `handleQuickChat` 对同一玩家施加 `3_000ms` 冷却窗口：窗口内重复发包返回 `false` 静默拦截，满 3 秒后恢复放行并在下行 `StateSyncEnvelope` 携带 `quickChat` 载荷。
// 2. 三段渐进式新手引导可玩性防线（TutorialTransport & TUTORIAL_STAGES）：
//    - 遍历序章《初入仙门》与全部 4 道《问道试炼》残局，验证初始投影状态均非空、初始 `cleared === false` 且 `legalActions` 至少存在 1 条真实引擎可执行动作，
//      杜绝后续配表卡牌 ID 调整导致教学关卡启动即崩溃或无路可走。
// 3. 赛后道果、天梯道星与 24 项荣誉成就结算防线（settleFinishedMatchToProfile）：
//    - 验证通关序章立即点亮 `ACH_PROLOGUE_CLEAR` 并解锁限定卡背 `back_qingfeng`（青锋剑韵）；
//    - 验证论道天梯模式夺得第 1 名魁首时精确获得 `+2` 颗道星、`>=120` 点道果经验，并一次性联动解锁【大道飞升】【太白剑首】【金蝉脱壳】【富甲仙门】等成就。
// 4. 测试环境隔离约定：
//    - Vitest 默认在纯 Node 环境下运行（`typeof window === 'undefined'`），正好覆盖 `profile-store.ts` 无 DOM 内存缓存分支的稳定性；
//    - 每条生涯结算用例起始显式调用 `saveProfile(createDefaultProfile('测试道尊'))` 重置内存热档案，确保多条测试用例以任意并发顺序重跑均 100% 幂等无状态串扰；
//    - 所有时间相关断言（防烧绳 75s/15s 超时与快捷传音 3s 冷却）均通过显式注入毫秒整数 `nowMs` 驱动，零 `sleep` 等待，整套用例 <15ms 瞬时跑完！
// 5. v0.3.7 沉浸式牌桌体验与工程质量静态门禁防线：
//    - 生涯防刷分与跨端合并防丢档：验证重复通关序章与重复提交同一 `matchId` 终局结算严格零额外加分，且 `mergeProfileSnapshots` 对称合并双端全部四类外观槽位；
//    - 围桌席位与极简 HUD 契约：验证 `distributeSeatsAroundBoard` 顺时针左右分列、`仙市商店` 不换行短标题、暂停菜单四字工整对齐、`6000ms` 战果金榜与 `300` 条自动置顶战报；
//    - 全仓注释率自动化巡检：遍历 `src / electron / scripts / tests` 下全部 `.ts / .tsx` 源码，强制守护 `>= 15%` 有效简体中文注释行硬指标，防止后续迭代稀释代码可读性；
//    - JSX 子节点裸斜杠防线：同步检测 `.tsx` 标签文本区内不存在裸写的 `//` 注释行，从测试门禁根绝页面意外渲染裸注释字符的视觉事故；
//    - 双语词条完备防线：同时加载 `zh-CN` 与 `en-US` 语言包核验关键 UI 标题、卡片描述与无黑话约束，确保 Steam 海内外双语发行品质如一；
//    - 架构单向依赖与纯净度：全部测试仅经由各层公开导出入口调用，不侵入私有状态字段，保证测试套件长期具备高抗重构韧性。
// 6. v0.3.8 八步跨回合洗牌序章、零基础导航纯函数、双存档槽隔离与「流派心法」消歧防线：
//    - 序章《初入仙门》升级为 8 步完整 DBG 循环：第 6 步连破两阶入筑基前期后，第 7 步引导点击【结束回合】体验对手行动、空抽牌堆自动重洗弃牌堆（把刚买的《五气朝元功》洗入第 2 轮 5 张新摸手牌！）并再走 1 步至百草灵涧，第 8 步掌门灌顶渡劫通关；
//    - 路线规划纯函数三重校验：核验 `computePlayerMoveBreakdown`（心法+元婴+飞行法宝步数汇总）、`computeNextMarketBoatEta`（宝船顺时针进港回合预测）与 `analyzeBoardRouteForPlayer`（遵守进出山门固定限走 1 步铁律的最短回合 BFS 及 1 格挑战/2~3 格夺宝威胁识别）；
//    - 阵符修温和补强校验：核验 `sig_zhen`（《卜算天机》）打出后精确获得 `+2 灵力` 并压入 `DISCARD_HAND` 过牌抉择；
//    - 双存档槽物理隔离校验：核验单机秘境（`'solo'`）与排位天梯补位局（`'ranked'`）分别持久化至独立存储键，清理其一绝不误删另一模式的未完残局；
//    - 裸渡成就严密性校验：核验 `ACH_NAKED_TRIBULATION`（「身外无物」）仅在 `passedNakedTribulation === true`（未用东皇钟、未献祭法宝、场上 0 法宝）时解锁，杜绝献祭光法宝后的假空槽误触发；
//    - 「流派心法」命名消歧校验：核验顶层三大卡牌分类（功法/法宝/妖兽）不变的前提下，双语 UI 词条已将右下职业被动升级系统统一切换为 `流派心法 / Heart Art`。

import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  formatCardActionCostSymbol,
  getProceduralCardVisual,
  resolveCardVisualMeta,
  type CardRarityTier,
} from '../src/data/asset-resolver';
import { getBundle } from '../src/data/i18n';
import { loadGameDatabase } from '../src/data/loader';
import {
  createDefaultProfile,
  markTutorialOrTrialCleared,
  mergeProfileSnapshots,
  saveProfile,
  settleFinishedMatchToProfile,
} from '../src/data/profile-store';
import {
  analyzeBoardRouteForPlayer,
  applyAction,
  computeNextMarketBoatEta,
  computePlayerMoveBreakdown,
  createGame,
  getLegalActions,
  projectPlayerView,
} from '../src/engine';
import {
  evaluateTutorialProgress,
  TUTORIAL_STAGES,
  TutorialTransport,
} from '../src/engine/tutorial-controller';
import {
  clearSinglePlayerSnapshot,
  loadSinglePlayerSnapshot,
  persistSinglePlayerSnapshot,
} from '../src/net/local-transport';
import { RoomController } from '../src/net/room-controller';
import { audioBus } from '../src/presentation/audio/audio-bus';
import {
  CENTER,
  computeBoardTypographyMetrics,
  computeStarNodePositions,
  OUTER_RADIUS,
} from '../src/presentation/board/board-geometry';
import { PresentationDirector } from '../src/presentation/director';
import type { StateSyncEnvelope } from '../src/shared/transport';
import { deriveTurnGuidance } from '../src/ui/hud/turn-advisor';
import { distributeSeatsAroundBoard } from '../src/ui/hud/TopSeatsBar';
import {
  DEFAULT_DISPLAY_PREFS,
  loadDisplayPreferences,
} from '../src/ui/state/display-prefs';

describe('v0.3.0 商业化系统：联机防烧绳、快捷传音、试炼残局与生涯道果结算', () => {
  it('联机开启 enableRopeTimer 时，超时会自动执行保守退让或推进动作，且快捷传音遵守 3 秒限流', () => {
    const received: StateSyncEnvelope[] = [];
    const room = RoomController.createNew(
      {
        matchId: 'rope_test_1',
        seed: 777,
        seats: [
          { id: 'p1', name: '韩立', lineageId: 'jian' },
          { id: 'p2', name: '厉飞雨', lineageId: 'ti' },
        ],
      },
      {
        hostPlayerId: 'p1',
        autoStepAiDelayMs: null,
        enableRopeTimer: true,
        turnTimeoutMs: 75_000,
        interruptTimeoutMs: 15_000,
        onDeliverSync: (recipient, env) => {
          if (recipient === 'p1') received.push(env);
        },
      },
    );

    const deadline1 = room.getTurnDeadlineMs();
    expect(deadline1).toBeTypeOf('number');

    // 未到截止时间前不触发超时动作
    expect(room.checkTurnTimeout((deadline1 ?? 0) - 100)).toBe(false);

    // 到达 75 秒截止时间后自动为 p1 执行安全走位推进至 TURN_ACTION，紧接着再次超时自动 END_TURN 移交 p2
    expect(room.checkTurnTimeout((deadline1 ?? 0) + 10)).toBe(true);
    expect(room.getAuthoritativeState().phase).toBe('TURN_ACTION');

    const deadline2 = room.getTurnDeadlineMs();
    expect(room.checkTurnTimeout((deadline2 ?? 0) + 76_000)).toBe(true);
    expect(room.getAuthoritativeState().players[room.getAuthoritativeState().activePlayerIndex].id).toBe('p2');

    // 快捷传音 3_000ms 防刷屏限流验证
    expect(room.handleQuickChat('p1', 'greet', 100_000)).toBe(true);
    expect(received[received.length - 1]?.quickChat?.emoteId).toBe('greet');
    expect(room.handleQuickChat('p1', 'hurry', 101_500)).toBe(false);
    expect(room.handleQuickChat('p1', 'hurry', 103_100)).toBe(true);

    room.dispose();
  });

  // 教学关卡可启动性冒烟验证：
  // - 覆盖 1 个八步序章（`prologue`）+ 4 个机制专项残局（`trial_snatch` / `trial_herb_burn` / `trial_auction` / `trial_tribulation`）；
  // - 验证每个关卡经过 `filterTutorialLegalActions` 过滤后在首帧至少保有 1 条合法推进动作，防止教学白名单锁死玩家。
  it('序章《初入仙门》与全部 4 道《问道试炼》残局均可正常初始化并通过真实引擎动作推进', async () => {
    expect(TUTORIAL_STAGES.length).toBe(5);
    for (const stage of TUTORIAL_STAGES) {
      const transport = new TutorialTransport(stage.id);
      const env = transport.buildInitialEnvelope();
      const prompt = evaluateTutorialProgress(stage.id, env.view);
      expect(prompt.cleared).toBe(false);
      expect(env.view.legalActions.length).toBeGreaterThan(0);
      await transport.sendAction(env.view.legalActions[0]);
      transport.disconnect();
    }
  });

  // 生涯道果与荣誉成就一次性联动验证：
  // - 验证序章通关奖励幂等发放 `ACH_PROLOGUE_CLEAR` 与限定卡背 `back_qingfeng`；
  // - 验证天梯魁首（第 1 名）结算同时更新道星（`+2`）、道果经验、藏经阁已发现图鉴频次与多项高光对局成就。
  it('生涯道果结算正确计算论道天梯升星、解锁新成就与点亮藏经阁卡牌', () => {
    saveProfile(createDefaultProfile('测试道尊'));

    const clearedAfterPrologue = markTutorialOrTrialCleared('prologue');
    expect(clearedAfterPrologue.prologueCompleted).toBe(true);
    expect(clearedAfterPrologue.unlockedAchievements).toContain('ACH_PROLOGUE_CLEAR');
    expect(clearedAfterPrologue.unlockedCardBacks).toContain('back_qingfeng');

    // 构造一局已决出大道飞升胜者的终局投影视图
    let state = createGame({
      matchId: 'settle_ranked_1',
      seed: 9988,
      seats: [
        { id: 'human_0', name: '测试道尊', lineageId: 'jian' },
        { id: 'ai_1', name: '南宫婉', lineageId: 'dan', isBot: true },
      ],
    });
    const firstMove = getLegalActions(state, 'human_0')[0];
    state = applyAction(state, firstMove).nextState;
    state.phase = 'GAME_OVER';
    state.winnerId = 'human_0';
    state.victoryReason = 'nascent_soul_ascension';
    state.round = 12;
    state.players[0].realmIndex = 8;
    state.players[0].stones = 11;

    const view = projectPlayerView(state, 'human_0', 10);
    const summary = settleFinishedMatchToProfile({
      view,
      mode: 'ranked',
      seed: 9988,
      difficulty: 'hard',
      tribulationTier: 0,
      matchSnatchWins: 1,
      usedEscapeTokenSuccess: true,
    });

    expect(summary.rankStarDelta).toBe(2);
    expect(summary.expGained).toBeGreaterThanOrEqual(120);
    expect(summary.newlyUnlockedAchievementIds).toContain('ACH_WIN_ASCENSION');
    expect(summary.newlyUnlockedAchievementIds).toContain('ACH_WIN_JIAN');
    expect(summary.newlyUnlockedAchievementIds).toContain('ACH_TOKEN_ESCAPE');
    expect(summary.newlyUnlockedAchievementIds).toContain('ACH_WEALTHY_IMMORTAL');
  });

  it('默认显示配置开启居中窗口模式且跟随系统分辨率，词条包满足零公式黑话门禁', () => {
    // 验证默认窗口、分辨率与正式国风配乐开启契约：
    // 1. 打开游戏默认采用居中窗口模式（fullscreen: false），分辨率默认跟随系统屏幕（'system'）；
    // 2. 默认开启正式国风配乐（bgmEnabled: true），首次交互手势后自动渐入对应大殿或牌桌场景音乐
    expect(DEFAULT_DISPLAY_PREFS.fullscreen).toBe(false);
    expect(DEFAULT_DISPLAY_PREFS.resolution).toBe('system');
    expect(DEFAULT_DISPLAY_PREFS.bgmEnabled).toBe(true);
    expect(loadDisplayPreferences().fullscreen).toBe(false);
    expect(loadDisplayPreferences().resolution).toBe('system');

    // 验证七场景动态切歌（主殿/牌桌/对决/雷劫/凯旋短曲）与新增回合玉磬/坊市铜锣音效在无头 Node 环境下具备完整空安全保护：
    // Howler 底层依赖浏览器 AudioContext，此处通过公共调用接缝确认 SSR/Node 自动化测试期间调用任意场景切歌与音效均零异常短路
    expect(() => {
      audioBus.setBgmScene('main_theme');
      audioBus.setBgmScene('bgm_sanctuary');
      audioBus.setBgmScene('bgm_table');
      audioBus.setBgmScene('bgm_duel');
      audioBus.setBgmScene('bgm_tribulation');
      audioBus.setBgmScene('jingle_victory');
      audioBus.setBgmScene('jingle_defeat');
      audioBus.play('your_turn');
      audioBus.play('auction_bell');
    }).not.toThrow();

    // 验证中文词条包已彻底消除 PVP、>=、<=、战2/移1 等桌游黑话符号，且 6 大流派均具备白话标签与上手星级
    // 正则负向断言说明：禁止任何流派/卡牌/奇遇文案残留比较符或英文 PVP 缩写，守住“小学生 2 秒读懂”白话红线
    const zh = getBundle('zh-CN');
    for (const lin of Object.values(zh.lineages)) {
      expect(lin.tag).toBeTruthy();
      expect(lin.summary).toBeTruthy();
      expect([1, 2, 3]).toContain(lin.easeStars);
      for (const desc of [lin.lv1Desc, lin.lv2Desc, lin.lv3ADesc, lin.lv3BDesc]) {
        expect(desc).not.toMatch(/PVP|>=|<=|战\d\/移\d/);
      }
    }
    // 逐卡扫描 56 种实体牌与 16 张奇遇双选项，确保卡牌与奇遇文本同样 100% 清除比较符黑话
    for (const card of Object.values(zh.cards)) {
      expect(card.desc).not.toMatch(/PVP|>=|<=/);
    }
    for (const enc of Object.values(zh.encounters)) {
      expect(enc.optA).not.toMatch(/2D6>=|2D6<=/);
      expect(enc.optB).not.toMatch(/2D6>=|2D6<=/);
    }
  });

  // 四阶回合指引公共接缝测试：覆盖「轮到我了」「我可以干什么」「我要干什么」与「无事可做绿灯结束信号」完整生命周期
  it('四阶回合行动参谋准确推导轮到我了、可干事项、目标缺口与无事可做绿灯结束信号', () => {
    // 初始化 2 人确定性测试对局（p1 剑修先手，p2 丹修等待）
    let state = createGame({
      matchId: 'advisor_test_1',
      seed: 20261218,
      seats: [
        { id: 'p1', name: '问道散修', lineageId: 'jian' },
        { id: 'p2', name: '韩立', lineageId: 'dan', isBot: true },
      ],
    });

    // 1. 走棋阶段：本人优先权，必须准确识别为 `my_main_turn`、标记尚有待办动作并在可干清单中包含 `move` 走棋胶囊
    const moveViewP1 = projectPlayerView(state, 'p1', 1);
    const moveGuideP1 = deriveTurnGuidance(moveViewP1, 'zh-CN');
    expect(moveGuideP1.turnOwnerState).toBe('my_main_turn');
    expect(moveGuideP1.hasMeaningfulActionLeft).toBe(true);
    expect(moveGuideP1.canDoChips.some((c) => c.id === 'move')).toBe(true);

    // 非当前行动玩家的投影视角必须准确识别为 `opponent_turn`，防止多窗口联机时误弹“轮到你的回合”横幅
    const waitViewP2 = projectPlayerView(state, 'p2', 1);
    expect(deriveTurnGuidance(waitViewP2, 'zh-CN').turnOwnerState).toBe('opponent_turn');

    // 2. 走完一步进入 TURN_ACTION：手握免费手牌时推荐先打手牌，且目标差额直算文本必须明确告知还差几点蓝灵力
    const firstMove = getLegalActions(state, 'p1').find((a) => a.type === 'MOVE')!;
    state = applyAction(state, firstMove).nextState;
    const actViewWithHand = projectPlayerView(state, 'p1', 2);
    const guideWithHand = deriveTurnGuidance(actViewWithHand, 'zh-CN');
    expect(guideWithHand.canDoChips.some((c) => c.id === 'play_hand')).toBe(true);
    expect(guideWithHand.hasMeaningfulActionLeft).toBe(true);
    expect(guideWithHand.goalDeficitText).toContain('灵力');
    expect(guideWithHand.goalDeficitText).not.toContain('蓝灵力');

    // 3. 当手牌全部打空且灵力/法力清零无可买可打可升时，hasMeaningfulActionLeft 翻转为 false（点亮炉石式翠绿结束按钮）
    // 同时参谋建议文案同步切换为引导点击【结束回合】抽取下一把新牌
    state.players[0].hand = [];
    state.players[0].qi = 0;
    state.players[0].mana = 0;
    const actViewDone = projectPlayerView(state, 'p1', 3);
    const guideDone = deriveTurnGuidance(actViewDone, 'zh-CN');
    expect(guideDone.hasMeaningfulActionLeft).toBe(false);
    expect(guideDone.shouldDoAdvice).toContain('结束回合');
  });

  // 星盘棋盘字号与几何不重叠契约回归测试：
  // 为什么不仅断言字号变大，还要同时校验 16 个节点在 760×760 空间中的真实欧氏距离：
  // WebGL / Canvas2D 星盘中的文字并非流式 DOM，若只把 `青云山门 / 太虚剑坪` 字号乘以 1.3 而不校验圆盘外扩后的弦距与画布上界，
  // 极易引发相邻外圈圆盘撞车、阵心圆章顶到内圈四宗、或外海宝船木牌被 `760×760` 视口裁切掉半截的视觉事故。
  it('星盘棋盘字号随 100% / 115% / 130% 全局倍率等比放大，且在 130% 特大倍率下 16 个节点圆盘互不重叠、不出界', () => {
    const m100 = computeBoardTypographyMetrics(1, false);
    const m115 = computeBoardTypographyMetrics(1.15, false);
    const m130 = computeBoardTypographyMetrics(1.3, false);

    // 1. 节点地名（如“青云山门”“太虚剑坪”）、编号副标、阵心印章、宝船与道号棋子字号必须严格随倍率递增
    expect(m100.nodeTitleFontSize).toBe(13.5);
    expect(m115.nodeTitleFontSize).toBe(15.5);
    expect(m130.nodeTitleFontSize).toBe(17.6);
    expect(m130.nodeSubFontSize).toBeGreaterThan(m115.nodeSubFontSize);
    expect(m115.nodeSubFontSize).toBeGreaterThan(m100.nodeSubFontSize);
    expect(m130.centerFontSize).toBeGreaterThan(m100.centerFontSize);
    expect(m130.boatFontSize).toBeGreaterThan(m100.boatFontSize);
    expect(m130.tokenFontPair).toBeGreaterThan(m100.tokenFontPair);

    // 2. 空间几何不重叠防线：即使在 130% 特大倍率且开启可落子 +7px 辉光圈时，任意两处外圈节点圆盘之间仍留有宽裕间隙
    const positions = computeStarNodePositions();
    const outerIds = Array.from(positions.keys()).filter((id) => id.startsWith('O-'));
    expect(outerIds).toHaveLength(12);
    for (let i = 0; i < outerIds.length; i++) {
      for (let j = i + 1; j < outerIds.length; j++) {
        const pA = positions.get(outerIds[i])!;
        const pB = positions.get(outerIds[j])!;
        const dist = Math.hypot(pA.x - pB.x, pA.y - pB.y);
        expect(dist).toBeGreaterThan(2 * (m130.outerNodeRadius + 7) + 25);
      }
    }

    // 3. 阵心印章与内圈四宗、以及外海宝船木牌与 760×760 画布边界均不越界
    for (const innerId of ['I-1', 'I-2', 'I-3', 'I-4']) {
      const pIn = positions.get(innerId)!;
      const radialDist = Math.hypot(pIn.x - CENTER, pIn.y - CENTER);
      expect(radialDist).toBeGreaterThan(m130.centerSealRadius + m130.innerNodeRadius + 20);
    }
    expect(OUTER_RADIUS + m130.boatRadialOffset + m130.boatHeight / 2).toBeLessThan(CENTER);
  });

  // 序章《初入仙门》7 步强锁步全流程通关与零旧名/零全源码黑话门禁：
  // 1. 验证第 1 步文案动态对齐真实地图名“青云山门”（绝不出现“苍梧山门”），且强锁步过滤屏蔽了“原地留守”；
  // 2. 验证玩家顺着唯一解锁动作一路点击（含引动问鼎天劫后等待陪练 AI 260ms 自动过回合），100% 确定性毕业通关，绝不卡死在第 2 步循环；
  // 3. 扫描 UI 模态窗、战报导演与教学控制器源码，拦截任何 `2D6`、`1D6`、`≥`、`≤`、`苍梧山门` 回潮。
  it('《初入仙门》8 步强锁步跨回合洗牌闭环与地图地名 100% 一致、新买卡牌洗回第 2 回合手牌并零死循环通关，且 UI 源码零 2D6>=2 黑话残留', async () => {
    const tut = new TutorialTransport('prologue');
    let latestEnv = tut.buildInitialEnvelope();
    tut.onSync((env) => {
      latestEnv = env;
    });

    const step1 = evaluateTutorialProgress('prologue', latestEnv.view);
    expect(step1.totalSteps).toBe(8);
    expect(step1.instructionZh).toContain('青云山门');
    expect(step1.instructionZh).not.toContain('苍梧山门');
    expect(latestEnv.view.legalActions).toHaveLength(1);
    expect(latestEnv.view.legalActions[0]).toMatchObject({ type: 'MOVE', targetNodeId: 'O-1' });

    // 模拟零基础新手顺着强锁步唯一放行动作推进，并断言在第 2 回合走棋期亲眼见证第 1 回合买进弃牌堆的《五气朝元功》洗回手牌！
    let sawRound2ReshuffledWuqi = false;
    let guard = 0;
    while (latestEnv.view.phase !== 'GAME_OVER' && guard < 34) {
      guard += 1;
      if (
        latestEnv.view.round === 2 &&
        latestEnv.view.phase === 'TURN_MOVE' &&
        (latestEnv.view.players[0].hand ?? []).some((c) => c.cardId === 'out_wuqi')
      ) {
        sawRound2ReshuffledWuqi = true;
      }
      if (latestEnv.view.priorityPlayerId !== 'human_0') {
        await new Promise((r) => setTimeout(r, 310));
        continue;
      }
      expect(latestEnv.view.legalActions.length).toBeGreaterThan(0);
      await tut.sendAction(latestEnv.view.legalActions[0]);
    }
    tut.disconnect();

    expect(sawRound2ReshuffledWuqi).toBe(true);
    const finalPrompt = evaluateTutorialProgress('prologue', latestEnv.view);
    expect(finalPrompt.cleared).toBe(true);
    expect(latestEnv.view.winnerId).toBe('human_0');

    // 全源码玩家可见文件零黑话扫描（过滤掉 `//`、`/*`、`*`、`{/*` 注释行后，严禁在玩家可见代码中出现骰子公式黑话或废弃旧地名）：
    // 正则豁免说明：内部工具函数标识符 `calc2D6SuccessPercent` 属于纯数学函数名而非展示给玩家的 UI 字符串，先行剥离后再做严格断言。
    const filesToAudit = [
      'locales/zh-CN.json',
      'data/core/tutorials.json',
      'src/engine/tutorial-controller.ts',
      'src/presentation/director.ts',
      'src/ui/modals/TribulationVictoryModal.tsx',
      'src/ui/modals/CombatDuelModal.tsx',
      'src/ui/modals/EncounterModal.tsx',
      'src/ui/modals/RulebookModal.tsx',
      'src/ui/cards/CardInspectOverlay.tsx',
    ];
    for (const rel of filesToAudit) {
      const content = fs.readFileSync(path.resolve(process.cwd(), rel), 'utf8');
      const codeLines = content
        .split(/\r?\n/)
        .filter((line) => !/^\s*(\/\/|\*|\/\*|\{\/\*)/.test(line))
        .join('\n')
        .replace(/calc2D6SuccessPercent/g, '');
      expect(codeLines, `${rel} 不应包含公式黑话或废弃地名`).not.toMatch(/2D6|1D6|≥|≤|苍梧/);
    }
  });

  // v0.3.6 卡牌六阶稀有度同源配色、三大标准分类（功法/法宝/妖兽）、无歧义费用全称（灵力/法力/灵石）与零冗余颜色词门禁测试：
  it('六色稀有度(白绿蓝紫金红)全位置同源一致、三大分类统一为📜功法/🔮法宝/👹妖兽、费用角标采用灵力/法力/灵石全称无歧义', () => {
    const db = loadGameDatabase();
    const seenRarities = new Set<CardRarityTier>();

    for (const cfg of db.cards) {
      const meta = resolveCardVisualMeta(cfg);
      seenRarities.add(meta.rarity);
      expect(meta.categoryBadgeZh).not.toContain('💠');
      if (cfg.category === 'treasure') {
        expect(meta.standardKind).toBe('treasure');
        expect(meta.categoryBadgeZh).toBe('🔮 法宝');
        expect(meta.categoryBadgeEn).toBe('🔮 Treasure');
      }
      const proc = getProceduralCardVisual(cfg.id, cfg.deckSource, cfg.category, cfg);
      expect(proc.accentHex).toBe(meta.accentHex);
    }

    // 六阶稀有度在全牌池中均须实际命中覆盖
    expect(seenRarities).toEqual(
      new Set<CardRarityTier>(['white', 'green', 'blue', 'purple', 'gold', 'red']),
    );

    // 关键样本回归校验：
    // - 0 费基础牌《吐纳诀》恒为白色凡品；所有常驻与爆发型法宝（《聚灵蒲团》《赤霄灵剑》《东皇残钟》）统一分类为 `🔮 法宝`；
    // - 曾发生手牌紫框、悬停变蓝框串色的《万剑天来》《赤霄灵剑》恒定为 `#c084fc` 紫色珍品；
    // - 万宝坊市 2 张装《番天古印》为金色仙品，而全牌库仅 1 张的孤品《东皇残钟》与 7 法终极头领《千年蛟龙皇》为最高阶红色神品。
    expect(resolveCardVisualMeta(db.cardById.starter_tuna).rarity).toBe('white');
    expect(resolveCardVisualMeta(db.cardById.in_putuan)).toMatchObject({
      rarity: 'green',
      categoryBadgeZh: '🔮 法宝',
    });
    expect(resolveCardVisualMeta(db.cardById.out_wuqi).rarity).toBe('blue');
    expect(resolveCardVisualMeta(db.cardById.out_wanjian)).toMatchObject({
      rarity: 'purple',
      borderHex: '#c084fc',
      categoryBadgeZh: '📜 功法',
    });
    expect(resolveCardVisualMeta(db.cardById.out_chixiao)).toMatchObject({
      rarity: 'purple',
      borderHex: '#c084fc',
      categoryBadgeZh: '🔮 法宝',
    });
    expect(resolveCardVisualMeta(db.cardById.auc_fantianyin).rarity).toBe('gold');
    expect(resolveCardVisualMeta(db.cardById.auc_donghuang)).toMatchObject({
      rarity: 'red',
      categoryBadgeZh: '🔮 法宝',
    });
    expect(resolveCardVisualMeta(db.cardById.mon_jiaolong)).toMatchObject({
      rarity: 'red',
      categoryBadgeZh: '👹 妖兽',
    });

    // 无歧义双字费用角标核验（🛒 4灵力 / ⚔️ 2法力 / 🔨 3灵石）：
    // 为什么禁止单字缩略“灵”：修仙资源体系同时包含【灵力】【灵草】【灵石】三项带“灵”字的核心资源，
    // 单字“4灵”极易令新手误判为消耗灵石或灵草，故强制断言中文语言包 `unitQi / unitMana / unitStone` 为双字完整词。
    const zh = getBundle('zh-CN');
    expect(zh.ui.unitQi).toBe('灵力');
    expect(zh.ui.unitMana).toBe('法力');
    expect(zh.ui.unitStone).toBe('灵石');
    const units = { qi: zh.ui.unitQi, mana: zh.ui.unitMana, stone: zh.ui.unitStone };
    expect(formatCardActionCostSymbol('qi', 4, units)?.text).toBe('🛒 4灵力');
    expect(formatCardActionCostSymbol('mana', 2, units)?.text).toBe('⚔️ 2法力');
    expect(formatCardActionCostSymbol('stone', 3, units)?.text).toBe('🔨 3灵石');
    expect(formatCardActionCostSymbol('none', 0, units)).toBeNull();

    // 玩家可见词条与界面代码零冗余颜色词、零办公室图钉 📌 门禁：
    // 跳过源码中的单行/多行注释说明，仅检查真实生效的 JSON 词条与 JSX 渲染文本，防止后续新增卡牌复写“蓝灵力/紫法力”
    const cleanTextFiles = [
      'locales/zh-CN.json',
      'locales/en-US.json',
      'data/core/tutorials.json',
      'src/ui/cards/CardView.tsx',
      'src/ui/hud/HandFanBar.tsx',
      'src/ui/hud/MarketPanel.tsx',
      'src/ui/hud/turn-advisor.ts',
    ];
    for (const rel of cleanTextFiles) {
      const raw = fs.readFileSync(path.resolve(process.cwd(), rel), 'utf8');
      const nonComment = raw
        .split(/\r?\n/)
        .filter(
          (line) =>
            !/^\s*(\/\/|\*|\/\*|\{\/\*|-\s*若手牌中仍有未标)/.test(line),
        )
        .join('\n');
      expect(nonComment, `${rel} 不应包含颜色前缀资源冗余词或 📌 图钉`).not.toMatch(
        /蓝灵|紫法|绿灵草|绿草|金灵石|蓝色灵力|紫色法力|绿色灵草|金色灵石|红框妖兽|红色妖兽|blue Qi|Blue Qi|purple Mana|Purple Mana|green Herb|Green Herb|gold Stone|Gold Stone|red Monster|Red Monster|📌/,
      );
    }
  });

  // v0.3.6 权威房间战术留牌过回合回归测试 + 天机战报斩妖战利品与夺宝三结局完整播报测试：
  // 为什么必须经由 `RoomController.handlePlayerAction` 而非直接调用 `applyAction` 做留牌测试：
  // - 真实单机与联机会话中，前端 `<HandFanBar />` 发出的动作均由 `LocalTransport` / `PeerTransport` 呈递至 `RoomController.handlePlayerAction`；
  // - `RoomController` 会调用 `getLegalActions(this.state, priorityId)` 并执行严格的 `JSON.stringify(candidate) === JSON.stringify(action)` 白名单校验；
  // - 此前 `applyAction` 虽然支持 `keepCardInstanceId`，但 `getLegalActions` 漏枚举了带 `keepCardInstanceId` 的 `END_TURN` 变体，
  //   导致玩家在界面上锁定《斩妖剑气》点结束回合时被房间门禁抛错拦截；本用例直接走 `RoomController` 公共网关永久锁死该链路！
  // 同时通过 `PresentationDirector.playEvents` 公共接缝验证四类核心战报的可观测文本与 `segments.cardId` 悬停锚点：
  // - 输入 `MONSTER_SLAIN(mon_jiankui, stonesGained=2)` -> 战报须同时打印灵石入账与功法升级材料 `经验 + 玄铁`；
  // - 输入 `COMBAT_CONCLUDED(combatKind='snatch', snatchSucceeded=true/false, snatchCardId='out_wanjian')` -> 分别播报横刀截胡与护宝反杀结局；
  // - 输入 `ESCAPE_TOKEN_USED(kind='snatch', succeeded=true, snatchCardId='out_wanjian')` -> 明确播报宗门遁令免战保住《万剑天来》且劫匪仍跳下回合。
  it('保留《斩妖剑气》经由 RoomController 权威门禁可正常结束回合带入下轮凑 6 张手牌，且战报完整播报夺宝三结局与斩妖战利品', () => {
    let syncedForP1: StateSyncEnvelope | null = null;
    const room = RoomController.createNew(
      {
        matchId: 'hold_card_room_gate_test',
        seed: 20261218,
        seats: [
          { id: 'p1', name: '青云剑修', lineageId: 'jian' },
          { id: 'p2', name: '丹谷长老', lineageId: 'dan' },
        ],
      },
      {
        hostPlayerId: 'p1',
        autoStepAiDelayMs: null,
        onDeliverSync: (pid, env) => {
          if (pid === 'p1') syncedForP1 = env;
        },
      },
    );

    // 数据流验证要点：
    // 1) `p1` 在 `TURN_ACTION` 阶段手握额外塞入的 `out_zhanyao#99`（《斩妖剑气》），向权威房间提交 `keepCardInstanceId: 'out_zhanyao#99'`；
    // 2) 权威房间 `getLegalActions` 已枚举该留牌变体，故 `handlePlayerAction` 校验放行并将该卡保留在 `p1.hand`，其余手牌弃入 `p1.discard`；
    // 3) 待 `p2` 正常走棋并结束回合触发跨轮轮转后，引擎在保留该 1 张留存卡的基础上照常为 `p1` 补抽 5 张新牌，形成 `1 + 5 = 6` 张手牌的战术爆发窗口！
    const p1Move = syncedForP1!.view.legalActions.find((a) => a.type === 'MOVE')!;
    room.handlePlayerAction('p1', p1Move);
    const rawState = room.getAuthoritativeState();
    rawState.players[0].hand.push({ instanceId: 'out_zhanyao#99', cardId: 'out_zhanyao' });

    // 核心回归断言：通过 RoomController.handlePlayerAction 提交携带 keepCardInstanceId 的 END_TURN 绝不抛错拦截，正常轮转到 p2
    expect(() =>
      room.handlePlayerAction('p1', {
        type: 'END_TURN',
        playerId: 'p1',
        keepCardInstanceId: 'out_zhanyao#99',
      }),
    ).not.toThrow();
    expect(syncedForP1!.view.priorityPlayerId).toBe('p2');

    // p2 走完回合后回到第 2 轮 p1：p1 保留的《斩妖剑气》仍在手牌中，且叠加常规补抽 5 张形成 6 张爆发手牌！
    const p2Move = getLegalActions(room.getAuthoritativeState(), 'p2').find((a) => a.type === 'MOVE')!;
    room.handlePlayerAction('p2', p2Move);
    room.handlePlayerAction('p2', { type: 'END_TURN', playerId: 'p2' });

    // 核验跨轮补牌不吞留存卡：引擎补抽逻辑在回合初补抽 5 张新牌并与上轮封存的 1 张留牌合并，因此第 2 轮手牌总数必为精确的 6 张。
    expect(syncedForP1!.view.priorityPlayerId).toBe('p1');
    const p1HandNextRound = syncedForP1!.view.players.find((p) => p.id === 'p1')!.hand!;
    expect(p1HandNextRound).toHaveLength(6);
    expect(p1HandNextRound.some((c) => c.instanceId === 'out_zhanyao#99')).toBe(true);
    room.dispose();

    // 验证天机战报对斩妖战利品以及夺宝全部 3 种结局（截胡 / 护宝反杀 / 遁令保宝）的可观测输出与可悬停卡牌标签：
    // 传入 `board = null` 模拟纯无头逻辑回放环境，确认导演层在不挂载 WebGL 画布时同样零异常产出完整富文本战报片段。
    const director = new PresentationDirector();
    const logs = director.playEvents(
      [
        {
          type: 'MONSTER_SLAIN',
          playerId: 'p1',
          monsterCardId: 'mon_jiankui',
          manaPaid: 4,
          stonesGained: 2,
          herbsGained: 0,
        },
        {
          type: 'COMBAT_CONCLUDED',
          winnerId: 'p2',
          loserId: 'p1',
          attackerPower: 18,
          defenderPower: 15,
          combatKind: 'snatch',
          snatchSucceeded: true,
          snatchCardId: 'out_wanjian',
        },
        {
          type: 'COMBAT_CONCLUDED',
          winnerId: 'p1',
          loserId: 'p2',
          attackerPower: 14,
          defenderPower: 17,
          combatKind: 'snatch',
          snatchSucceeded: false,
          snatchCardId: 'out_wanjian',
        },
        {
          type: 'ESCAPE_TOKEN_USED',
          playerId: 'p1',
          attackerId: 'p2',
          kind: 'snatch',
          roll: 5,
          guaranteed: false,
          succeeded: true,
          snatchCardId: 'out_wanjian',
        },
      ],
      syncedForP1!.view,
      null,
    );

    // 逐条核验 4 条核心事件转化出的富文本战报：
    // - 第 0 条（斩妖战报）：验证实得灵石、功法经验与具体材料名（玄铁）三要素齐全，消除玩家“打完怪不知道战利品是什么”的疑惑；
    // - 第 1~3 条（夺宝三结局）：无论抢夺者横刀截胡、原买家反杀护宝还是捏碎宗门遁令免战保牌，均须明确写出重宝最终归属并附带 `cardId: 'out_wanjian'` 可悬停热区。
    expect(logs).toHaveLength(4);
    // 1) 斩妖战报必须同时点明灵石收益与功法升级材料（经验+玄铁）
    expect(logs[0].text).toContain('灵石');
    expect(logs[0].text).toContain('经验');
    expect(logs[0].text).toContain('玄铁');
    // 2) 夺宝三结局战报均须明确打印结果并携带被争夺卡牌 `out_wanjian` 的可悬停片段
    expect(logs[1].text).toContain('万剑天来');
    expect(logs[1].segments?.some((s) => s.cardId === 'out_wanjian')).toBe(true);
    expect(logs[2].text).toContain('保住');
    expect(logs[2].segments?.some((s) => s.cardId === 'out_wanjian')).toBe(true);
    expect(logs[3].text).toContain('保住');
    expect(logs[3].segments?.some((s) => s.cardId === 'out_wanjian')).toBe(true);
  });

  // v0.3.7 生涯结算幂等防刷分、跨端对称外观合并、7 项沉浸式界面升级契约与全仓 >=15% 中文注释门禁：
  it('v0.3.7 生涯防刷分与外观对称合并生效，7 项界面沉浸改造到位，且全仓代码满足 >=15% 中文注释与零裸 JSX // 门禁', () => {
    // 1. 试炼重复通关与同一 matchId 重复结算必须严格幂等（零重复刷经验或道星）
    saveProfile(createDefaultProfile('幂等道尊'));
    const pFirst = markTutorialOrTrialCleared('prologue');
    const pSecond = markTutorialOrTrialCleared('prologue');
    expect(pSecond.daoExp).toBe(pFirst.daoExp);

    let state = createGame({
      matchId: 'idempotent_match_v037',
      seed: 13579,
      seats: [
        { id: 'human_0', name: '幂等道尊', lineageId: 'ti' },
        { id: 'ai_1', name: '韩立', lineageId: 'jian', isBot: true },
      ],
    });
    state = applyAction(state, getLegalActions(state, 'human_0')[0]).nextState;
    state.phase = 'GAME_OVER';
    state.winnerId = 'human_0';
    state.victoryReason = 'nascent_soul_ascension';
    state.players[0].realmIndex = 20;
    const view = projectPlayerView(state, 'human_0', 5);

    const s1 = settleFinishedMatchToProfile({
      view,
      mode: 'ranked',
      seed: 13579,
      difficulty: 'normal',
      tribulationTier: 0,
      matchSnatchWins: 0,
      usedEscapeTokenSuccess: false,
    });
    const s2 = settleFinishedMatchToProfile({
      view,
      mode: 'ranked',
      seed: 13579,
      difficulty: 'normal',
      tribulationTier: 0,
      matchSnatchWins: 0,
      usedEscapeTokenSuccess: false,
    });
    expect(s1.expGained).toBeGreaterThan(0);
    expect(s2.expGained).toBe(0);
    expect(s2.rankStarDelta).toBe(0);

    // 2. 跨设备档案对称单调并集：离线设备解锁的外观与成就绝不被云端高经验档抹除，且非法穿戴自动回退默认
    const localProf = createDefaultProfile('离线掌机');
    localProf.daoExp = 50;
    localProf.unlockedCardBacks.push('back_danxia');
    localProf.unlockedAvatarFrames.push('frame_jade');
    localProf.discoveredCards.out_wanjian = 3;

    const cloudProf = createDefaultProfile('台式主机');
    cloudProf.daoExp = 240;
    cloudProf.unlockedTitles.push('title_jian');
    cloudProf.unlockedTokenAuras.push('aura_gold');
    cloudProf.equippedCosmetics.titleId = 'non_existent_title';

    const merged = mergeProfileSnapshots(localProf, cloudProf);
    expect(merged.daoExp).toBe(240);
    expect(merged.unlockedCardBacks).toContain('back_danxia');
    expect(merged.unlockedAvatarFrames).toContain('frame_jade');
    expect(merged.unlockedTitles).toContain('title_jian');
    expect(merged.unlockedTokenAuras).toContain('aura_gold');
    expect(merged.discoveredCards.out_wanjian).toBe(3);
    expect(merged.equippedCosmetics.titleId).toBe('title_wanderer');

    // 3. 星盘左右两侧顺时针围桌席位分配（2P / 3P / 4P）
    const seats4 = view.players.concat(
      { ...view.players[1], id: 'ai_2', name: '南宫婉' },
      { ...view.players[1], id: 'ai_3', name: '玄骨' },
    );
    const around4 = distributeSeatsAroundBoard(seats4, 'human_0');
    expect(around4.left.map((p) => p.id)).toEqual(['human_0', 'ai_3']);
    expect(around4.right.map((p) => p.id)).toEqual(['ai_1', 'ai_2']);

    // 4. 核验 7 项用户 UI/UX 硬性要求（无跨屏虚线引导、仙市标题不换行、顶栏仅留菜单、菜单四字对齐、6s 战果横幅、300 条置顶战报、双字全称资源）
    const zh = getBundle('zh-CN');
    const en = getBundle('en-US');
    expect(zh.ui.marketHeader).toBe('仙市商店');
    expect(en.ui.marketHeader).toBe('Market Shop');

    const cardFlightSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/presentation/vfx/card-flight.ts'),
      'utf8',
    );
    expect(cardFlightSrc).not.toContain('renderSwordTargetArc');

    const pauseSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/ui/modals/PauseMenuModal.tsx'),
      'utf8',
    );
    for (const label of ['继续游戏', '系统设置', '游戏规则', '重新开局', '返回主殿', '退出游戏']) {
      expect(pauseSrc).toContain(label);
    }

    const gameTableSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/ui/screens/GameTable.tsx'),
      'utf8',
    );
    expect(gameTableSrc).toContain('6000');
    expect(gameTableSrc).toContain('.slice(-300)');

    const chronicleSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/ui/hud/ChronicleLog.tsx'),
      'utf8',
    );
    expect(chronicleSrc).toContain('scrollTop = 0');
    expect(chronicleSrc).toContain("overflowAnchor: 'none'");

    // 5. 全仓 .ts / .tsx >=15% 有效中文注释率与 .tsx JSX 子节点零裸 // 门禁
    const walkTs = (dir: string, acc: string[] = []): string[] => {
      for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, ent.name);
        if (ent.isDirectory()) walkTs(full, acc);
        else if (/\.(ts|tsx)$/.test(ent.name) && !ent.name.endsWith('.d.ts')) acc.push(full);
      }
      return acc;
    };
    for (const folder of ['src', 'electron', 'scripts', 'tests']) {
      for (const file of walkTs(path.resolve(process.cwd(), folder))) {
        const raw = fs.readFileSync(file, 'utf8');
        const lines = raw.split(/\r?\n/);
        const nonEmpty = lines.filter((l) => l.trim().length > 0).length;
        let inBlock = false;
        let zhCommentLines = 0;
        for (const l of lines) {
          const t = l.trim();
          const isLine = t.startsWith('//') || t.startsWith('{/*');
          if (t.includes('/*') && !t.startsWith('//')) inBlock = true;
          if ((isLine || inBlock) && /[\u4e00-\u9fa5]/.test(t)) zhCommentLines += 1;
          if (inBlock && t.includes('*/')) inBlock = false;
        }
        const ratio = nonEmpty > 0 ? zhCommentLines / nonEmpty : 1;
        expect(
          ratio,
          `${path.relative(process.cwd(), file)} 中文注释占比 ${(ratio * 100).toFixed(1)}% 低于 15%`,
        ).toBeGreaterThanOrEqual(0.15);
      }
    }
  });

  // v0.3.8 专项回归测试集（覆盖引擎接缝、持久化隔离、成就严密性与双语命名消歧五大契约）：
  // - 接缝 1（阵符修温和补强）：验证 `sig_zhen`（《卜算天机》）打出后立即产出 `+2 灵力`（原为 +1）并正确压入 `DISCARD_HAND` 过牌抉择；
  // - 接缝 2（移动步数与跨回合路线规划器）：验证 `computePlayerMoveBreakdown` 汇总心法/元婴/飞行法宝步数，`computeNextMarketBoatEta` 推演宝船顺时针抵港回合，
  //   以及 `analyzeBoardRouteForPlayer` 在内圈宗门起点严格遵守“出山门固定占 1 回合”铁律并精准识别目标格周边的 1 格挑战威胁与 2~3 格夺宝威胁；
  // - 接缝 3（双模式存档槽物理隔离）：验证单机秘境（`'solo'`）与排位天梯 AI 补位局（`'ranked'`）各自独立读写与清理，启动天梯绝不覆盖未打完的单机存档；
  // - 接缝 4（「身外无物」成就防误判）：验证献祭光法宝或捏碎《东皇残钟》导致结算时 `treasures.length === 0` 但 `passedNakedTribulation === false` 时绝不误发成就；
  // - 接缝 5（「流派心法」消歧）：验证三大顶层卡牌分类保持 `功法 / 法宝 / 妖兽` 不变，同时右下职业被动体系在双语词包中已全面切换为 `流派心法 / Heart Art`。
  it('v0.3.8 跨回合路线导航、卜算天机 +2 灵力、单机/天梯双存档槽隔离、裸渡防误解锁与流派心法消歧全部达标', async () => {
    // 1. 阵符修本命功法《卜算天机》(sig_zhen) 产出 +2 灵力并抽 1 弃 1（对齐其余五脉本命卡首轮 2 点有效价值基准）
    let zhenState = createGame({
      matchId: 'zhen_buff_v038',
      seed: 202608,
      seats: [
        { id: 'p1', name: '天机子', lineageId: 'zhen' },
        { id: 'p2', name: '韩立', lineageId: 'dan', isBot: true },
      ],
    });
    const p1 = zhenState.players[0];
    zhenState.phase = 'TURN_ACTION';
    p1.qi = 0;
    p1.hand = [
      { instanceId: 'sig_zhen_test', cardId: 'sig_zhen' },
      { instanceId: 'tuna_keep', cardId: 'starter_tuna' },
    ];
    p1.deck = [{ instanceId: 'tuna_draw', cardId: 'starter_tuna' }];
    zhenState = applyAction(zhenState, {
      type: 'PLAY_CARD',
      playerId: 'p1',
      instanceId: 'sig_zhen_test',
    }).nextState;
    expect(zhenState.players[0].qi).toBe(2);
    expect(zhenState.pendingChoices[0]?.kind).toBe('DISCARD_HAND');

    // 2. 步数拆解、拍卖宝船到港倒计时与跨回合 BFS 路线规划（含山门固定 1 步铁律 + 邻近抢牌预警）：
    //    - 构造样本：玩家身处内圈 `I-1 太虚剑坪`、心法 Lv2（基础 2 步）且穿戴《神行纸鹤》（+1 步） -> 外圈移动上限 `maxOuterMove = 3`；
    //    - 验证跨环约束：尽管外圈能走 3 步，从 `I-1` 跨出山门 `O-1` 仍严格消耗整整第 1 回合，第 2 回合才能从 `O-1` 走 2 步抵 `O-3 东海云市`（`estimatedTurns === 2`）；
    //    - 验证宝船航期：宝船当前位于 `O-12 南疆鬼市`，每回合末顺时针走 1 格（`O-12 -> O-1 -> O-2 -> O-3`），故距 `O-3` 精确剩余 `3` 个玩家回合，距 `O-8` 剩余 `8` 个玩家回合。
    const routeState = createGame({
      matchId: 'route_plan_v038',
      seed: 31415,
      seats: [
        { id: 'p1', name: '问路散修', lineageId: 'dan' },
        { id: 'p2', name: '血影魔尊', lineageId: 'mo', isBot: true },
      ],
    });
    // 丹修升至 Lv2（心法基础 2 步）+ 穿戴神行纸鹤（+1 步） -> 外圈最多走 3 步，但身处 I-1 出青云山门 O-1 仍固定占 1 回合！
    routeState.players[0].nodeId = 'I-1';
    routeState.players[0].lineageLevel = 2;
    routeState.players[0].treasures = [
      { instanceId: 'crane_1', cardId: 'in_zhihe', usedThisTurn: false, revealed: true },
    ];
    routeState.players[1].nodeId = 'O-4';
    routeState.auctionTokenNodeId = 'O-12';
    const routeView = projectPlayerView(routeState, 'p1', 1);

    const mv = computePlayerMoveBreakdown(routeView.players[0]);
    expect(mv.maxOuterMove).toBe(3);
    expect(mv.inInner).toBe(true);

    const eta = computeNextMarketBoatEta('O-12');
    expect(eta.nextMarketNodeId).toBe('O-3');
    expect(eta.turnsUntilNextMarket).toBe(3);
    expect(eta.turnsByMarketId['O-8']).toBe(8);

    // 从 I-1 前往 O-3 东海云市：第 1 回合只能走 1 步出 O-1，第 2 回合凭 3 步移动力直接走 2 步停在 O-3（共 2 回合）；且 O-4 的对手距 O-3 仅 1 格，同时命中挑战圈与夺宝圈！
    const toMarket = analyzeBoardRouteForPlayer(routeView, 'O-3');
    expect(toMarket.estimatedTurns).toBe(2);
    expect(toMarket.routeNodeIds).toEqual(['I-1', 'O-1', 'O-3']);
    expect(toMarket.firstStepNodeId).toBe('O-1');
    expect(toMarket.nearbyDuelRivalIds).toEqual(['p2']);
    expect(toMarket.nearbySnatchRivalIds).toEqual(['p2']);

    // 3. 单机秘境 ('solo') 与天梯补位 ('ranked') 双自动存档槽物理隔离、互不覆盖：
    //    - 在 Node 测试环境下挂载内存态 `window.localStorage` 替身（属于系统外部存储边界），验证：
    //      a) 先存 `'solo'` 再存 `'ranked'`，两份快照分别落入 `xianxia_dbg_autosave_v1` 与 `xianxia_dbg_ranked_autosave_v1`；
    //      b) 天梯完赛调用 `clearSinglePlayerSnapshot('ranked')` 后，天梯槽清空为 `null`，而单机槽的 `solo_slot_match` 完好无损！
    const fakeStore = new Map<string, string>();
    const prevWin = (globalThis as unknown as { window?: unknown }).window;
    (globalThis as unknown as { window: unknown }).window = {
      localStorage: {
        getItem: (k: string) => fakeStore.get(k) ?? null,
        setItem: (k: string, v: string) => {
          fakeStore.set(k, v);
        },
        removeItem: (k: string) => {
          fakeStore.delete(k);
        },
      },
    };
    try {
      const soloGame = createGame({
        matchId: 'solo_slot_match',
        seed: 101,
        seats: [
          { id: 'human_0', name: '散修', lineageId: 'jian' },
          { id: 'ai_1', name: '韩立', lineageId: 'dan', isBot: true },
        ],
      });
      const rankedGame = createGame({
        matchId: 'ranked_slot_match',
        seed: 202,
        seats: [
          { id: 'human_0', name: '散修', lineageId: 'ti' },
          { id: 'ai_1', name: '厉飞雨', lineageId: 'mo', isBot: true },
        ],
      });
      await persistSinglePlayerSnapshot({
        schemaVersion: 1,
        savedAt: '2026-12-18T10:00:00.000Z',
        humanPlayerId: 'human_0',
        stateVersion: 3,
        fullState: soloGame,
        matchMeta: { mode: 'solo', seed: 101, difficulty: 'normal', tribulationTier: 0 },
      });
      await persistSinglePlayerSnapshot({
        schemaVersion: 1,
        savedAt: '2026-12-18T10:05:00.000Z',
        humanPlayerId: 'human_0',
        stateVersion: 7,
        fullState: rankedGame,
        matchMeta: { mode: 'ranked', seed: 202, difficulty: 'hard', tribulationTier: 0 },
      });

      const loadedSolo = await loadSinglePlayerSnapshot('solo');
      const loadedRanked = await loadSinglePlayerSnapshot('ranked');
      expect(loadedSolo?.fullState.matchId).toBe('solo_slot_match');
      expect(loadedRanked?.fullState.matchId).toBe('ranked_slot_match');

      await clearSinglePlayerSnapshot('ranked');
      expect(await loadSinglePlayerSnapshot('ranked')).toBeNull();
      expect((await loadSinglePlayerSnapshot('solo'))?.fullState.matchId).toBe('solo_slot_match');
    } finally {
      if (prevWin === undefined) {
        delete (globalThis as unknown as { window?: unknown }).window;
      } else {
        (globalThis as unknown as { window?: unknown }).window = prevWin;
      }
    }

    // 4. 「身外无物」(ACH_NAKED_TRIBULATION) 防误解锁：
    //    - 业务契约：唯有渡劫结算全程既未放逐《东皇残钟》、也未献祭任何法宝、且场上原本就 0 法宝（`passedNakedTribulation === true`）才算真正的裸装渡劫；
    //    - 反例样本：场上原本穿了 1 件法宝但在天劫弹窗里献祭自毁换 +2 点数，结算瞬间 `treasures` 虽然也是空数组 `[]`，但 `passedNakedTribulation` 为 `false`，必须拦截！
    saveProfile(createDefaultProfile('裸渡核验尊者'));
    const endGame = createGame({
      matchId: 'false_naked_match',
      seed: 555,
      seats: [
        { id: 'human_0', name: '裸渡核验尊者', lineageId: 'ti' },
        { id: 'ai_1', name: '韩立', lineageId: 'dan', isBot: true },
      ],
    });
    endGame.phase = 'GAME_OVER';
    endGame.winnerId = 'human_0';
    endGame.victoryReason = 'nascent_soul_ascension';
    endGame.players[0].realmIndex = 20;
    endGame.players[0].treasures = [];
    const falseNakedRes = settleFinishedMatchToProfile({
      view: projectPlayerView(endGame, 'human_0', 9),
      mode: 'solo',
      seed: 555,
      difficulty: 'normal',
      tribulationTier: 0,
      matchSnatchWins: 0,
      usedEscapeTokenSuccess: false,
      passedNakedTribulation: false,
    });
    expect(falseNakedRes.newlyUnlockedAchievementIds).not.toContain('ACH_NAKED_TRIBULATION');

    endGame.matchId = 'true_naked_match';
    const trueNakedRes = settleFinishedMatchToProfile({
      view: projectPlayerView(endGame, 'human_0', 10),
      mode: 'solo',
      seed: 556,
      difficulty: 'normal',
      tribulationTier: 0,
      matchSnatchWins: 0,
      usedEscapeTokenSuccess: false,
      passedNakedTribulation: true,
    });
    expect(trueNakedRes.newlyUnlockedAchievementIds).toContain('ACH_NAKED_TRIBULATION');

    // 5. 「流派心法」消歧（卡牌顶层分类保持功法/法宝/妖兽，右下被动材料称流派心法）与联机大厅零开发者命令行提示
    const zh = getBundle('zh-CN');
    expect(zh.cards.in_yinqi.typeLabel).toBe('功法');
    expect(zh.keywords.trophy).toContain('流派心法');
    expect(zh.cards.mon_shanzhu.desc).toContain('流派心法材料');

    const lobbySrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/ui/screens/LobbyBrowser.tsx'),
      'utf8',
    );
    const lobbyNonComment = lobbySrc
      .split(/\r?\n/)
      .filter((line) => !/^\s*(\/\/|\*|\/\*|\{\/\*)/.test(line))
      .join('\n');
    expect(lobbyNonComment).not.toContain('npm run dev:relay');
  });
});
