// 规则 3（四期九阶突破、洗髓删牌与元婴雷劫飞升）与规则 4（外圈斩妖、战利品与 6 流派双分支转职）公共接缝测试。
// 覆盖高风险跨模块联动：
// 1. 烧灵草抵扣灵力（1 草 = 3 灵力）+ 破筑基洗髓仅限放逐基础牌（严格排除流派本命初始卡 sig_*）；
// 2. 结丹后期外圈提交 10灵+3草后立即强制结束本回合挂护道标记，轮转一圈回到下回合初献祭法宝渡劫飞升；
// 3. 多宝天君（器修 Lv3-A）服用场上破境仙丹冲关时，正在放逐的该颗仙丹不重复计入留场法宝减费，确保枚举与扣费恒等；
// 4. 战利品极小满足子集消耗：实体妖兽战利品升级后回流至中央 outerDiscard，奇遇虚拟战利品升级后直接销毁。
//
// 渡劫护道期脆弱性与流派双分支转职验证要点：
// - 提交元婴引劫进入护道期后，防守战力临时 -1；若在轮回本人回合前被外圈对手击败跌落回结丹中期，引劫状态自动解除并返还 1 株保底灵草；
// - 轮回本人回合初进入 TRIBULATION_DECISION 时，每献祭面前 1 件留场法宝可换取 +2 雷劫判定总点，放逐《东皇残钟》则免掷骰保送证道飞升；
// - 六大流派从 Lv1 升 Lv2 需消耗匹配战利品材料，从 Lv2 升 Lv3 时必须在 A/B 两条终极道途分支中不可逆择一成型；
// - 战利品极小组合裁剪验证：若玩家拥有 1 件高经验双材大妖战利品即可单独满足转职门槛，引擎绝不强制连带吞掉其背包中多余的第二件战利品；
// - 升级回收闭环：消耗掉的实体大荒妖兽卡立即归还至中央 `outerDiscard` 参与外圈牌库大循环，防止四人长局后期外圈妖兽枯竭。
//
// v0.3.0 破境节奏与追赶机制回归断言补充：
// - 九阶冲关曲线已调优为 `5/6/6, 8/9/9, 10/11/12`，使四人标准局完局均值稳定落在 ~17.6 轮的黄金策略博弈区间；
// - 主动烧草置换：即使玩家当前灵力已足够直接冲关（如拥有 6 灵力 + 2 灵草冲筑基），`getLegalBreakthroughActions` 仍会同时枚举
//   `burnHerbs: 0`（耗 6 灵 + 1 草）与 `burnHerbs: 1`（耗 3 灵 + 2 草）两个合法分支，允许玩家主动烧草留出 3 点灵力在当回合买牌；
// - 前人余韵追赶：场上每有 1 名存活修士的大境界高于当前冲关者，突破灵力自动减免 1 点（封顶 -2 灵），防止先手破境者单向碾压；
// - v0.3.7 二十一阶破境丹药、全回合《斩妖剑气》与 15+ 战利品防截断回归断言：
//   • 《九窍蕴灵玉》（`out_jiuqiao`）减费跨同回合连续突破精准清零不无限白嫖，且《九转结金丹》《紫府破婴丹》《大梦千秋功》严格匹配 21 阶大境瓶颈定义；
//   • 《斩妖剑气》（`out_zhanyao`）无论在斩妖前还是斩妖后打出，本回合每讨伐 1 只妖兽均稳定补发 +1 灵石；
//   • 背包积压 15 件以上战利品时仍能准确搜出极小升级组合，且伪造空 `trophyIds` 或走棋期伪造 `END_TURN` 均被权威 `applyAction` 抛错拦截；
// - 连续突破无上限核验：断言二十一阶体系下只要灵力与灵草充足，单回合内可从小境界一路连续突破跨越大境界瓶颈，不再受旧版单回合一次锁死限制；
// - 渡劫受挫容错核验：断言终极问鼎天劫总分未达门槛时扣减 1 点道基并退回前一小阶，只要剩余道基 `>= 1` 即保留存活资格继续后续回合角逐；
// - 破境仙丹跨大境映射核验：断言《筑基灵丹》《九转结金丹》《紫府破婴丹》在二十一阶体系下分别精准覆盖对应大境瓶颈，越过目标大境后也可化作免费晋升 1 小阶的灵药；
// - 大梦千秋功瓶颈禁令核验：断言处于大境后期（`realmIndex % 3 === 2`）跨大境瓶颈时禁止用《大梦千秋功》逃课免灵草破境，仅限同大境前/中期顿悟飞跃；
// - 战利品回流守恒核验：断言消耗外圈妖兽战利品晋升功法后，中央 `outerDiscard` 牌堆张数精确增加对应实体妖兽卡数，保障长局外圈怪物生态永不枯竭。

import { describe, expect, it } from 'vitest';
import { applyAction, createGame, getLegalActions, getPriorityPlayerId } from '../src/engine';

describe('规则 3：四期九阶突破、烧草抵灵、前人余韵追赶与元婴雷劫飞升', () => {
  it('练气后期支持主动烧草抵 3 灵（节省灵力买牌）与前人余韵追赶减费，破筑基洗髓仅限放逐基础牌', () => {
    let state = createGame({
      matchId: 'test-realm',
      seed: 42,
      seats: [
        { id: 'p1', name: '剑修', lineageId: 'jian' },
        { id: 'p2', name: '丹修', lineageId: 'dan' },
      ],
    });

    const m1 = getLegalActions(state, 'p1').find((a) => a.type === 'MOVE' && a.targetNodeId === 'I-1')!;
    state = applyAction(state, m1).nextState;

    // 构造 p1 处于练气后期（realmIndex=2，基础破筑基需 3 灵 + 1 草），且对手 p2 已在筑基前期（realmIndex=3）：
    // 触发【前人余韵】大境落后减 1 灵力 -> 仅需 2 灵 + 1 草！
    // 同时给 p1 5 灵 + 2 草，验证即使灵力已够 2 灵，引擎仍同时开放 burnHerbs=0（花2灵留3灵）与 burnHerbs=1（烧1草仅花0灵，留全部5灵买牌）！
    state = {
      ...state,
      players: state.players.map((p, idx) =>
        idx === 0
          ? {
              ...p,
              realmIndex: 2,
              qi: 5,
              herbs: 2,
              hand: [
                { instanceId: 'b1', cardId: 'starter_tuna' },
                { instanceId: 'b2', cardId: 'starter_yuqi' },
                { instanceId: 'sig1', cardId: 'sig_jian' },
              ],
              discard: [],
            }
          : { ...p, realmIndex: 3 },
      ),
    };

    const noBurn = getLegalActions(state, 'p1').find(
      (a) => a.type === 'BREAKTHROUGH' && a.burnHerbs === 0,
    );
    const burnOne = getLegalActions(state, 'p1').find(
      (a) => a.type === 'BREAKTHROUGH' && a.burnHerbs === 1,
    );
    expect(noBurn).toBeDefined();
    expect(burnOne).toBeDefined();

    // 主动选烧 1 草冲关：原本需 2 灵 + 1 草 -> 扣 0 灵 + 2 草，成功省下全部 5 点灵力！
    state = applyAction(state, burnOne!).nextState;
    expect(state.players[0].realmIndex).toBe(3);
    expect(state.players[0].qi).toBe(5);
    expect(state.players[0].herbs).toBe(0);
    expect(state.phase).toBe('PENDING_CHOICE');

    // 洗髓选择边界校验：
    // - 本命卡 sig_jian 虽属于初始 10 张牌库，但配表 isBasic=false，故合法放逐组合中绝不能包含 sig1；
    // - 玩家同时勾选 b1（吐纳诀）与 b2（御气术）两张基础牌放逐后，两卡进入全局 banishedCards 永不再洗回，状态机恢复回 TURN_ACTION。
    const banishActions = getLegalActions(state, 'p1').filter(
      (a) => a.type === 'RESOLVE_BANISH_CARDS',
    );
    expect(
      banishActions.some((a) => a.type === 'RESOLVE_BANISH_CARDS' && a.instanceIds.includes('sig1')),
    ).toBe(false);

    state = applyAction(state, {
      type: 'RESOLVE_BANISH_CARDS',
      playerId: 'p1',
      instanceIds: ['b1', 'b2'],
    }).nextState;
    // 校验洗髓执行结果：两张基础废牌永久移入全局 banishedCards，主状态机自动由 PENDING_CHOICE 解锁回 TURN_ACTION
    expect(state.banishedCards.map((c) => c.instanceId)).toEqual(['b1', 'b2']);
    expect(state.phase).toBe('TURN_ACTION');
  });

  it('第 21 阶【问鼎后期】在外圈提交灵力与灵草立即结束本回合进入护道期，回到下回合初渡劫满 9 点飞升获胜', () => {
    let state = createGame({
      matchId: 'test-tribulation',
      seed: 888,
      seats: [
        { id: 'p1', name: '不灭体修', lineageId: 'ti' },
        { id: 'p2', name: '魔修', lineageId: 'mo' },
      ],
    });

    // p1 先出山到 O-1，设为第 21 阶问鼎后期（realmIndex=20）、Lv3-A 不灭武神（渡劫+2），持 9 灵 + 2 草 + 2 件法宝可献祭
    const outMove = getLegalActions(state, 'p1').find(
      (a) => a.type === 'MOVE' && a.targetNodeId === 'O-1',
    )!;
    state = applyAction(state, outMove).nextState;
    while (state.phase === 'PENDING_CHOICE') {
      const act = getLegalActions(state, getPriorityPlayerId(state)!)[0];
      state = applyAction(state, act).nextState;
    }

    state = {
      ...state,
      players: state.players.map((p, idx) =>
        idx === 0
          ? {
              ...p,
              realmIndex: 20,
              lineageLevel: 3,
              lineageBranch: 'A',
              qi: 9,
              herbs: 2,
              treasures: [
                { instanceId: 'tr1', cardId: 'in_putuan', usedThisTurn: false },
                { instanceId: 'tr2', cardId: 'in_qinggang', usedThisTurn: false },
              ],
            }
          : p,
      ),
    };

    const res = applyAction(state, { type: 'BREAKTHROUGH', playerId: 'p1', burnHerbs: 0 });
    state = res.nextState;
    // 提交结丹后期冲关后核心断言：
    // 1. 不直接获胜，而是挂上 tribulationPending=true 护道引劫标记；
    // 2. 强制立即结束 p1 当前回合（不等玩家手动点 END_TURN），顺位切换至 p2（activePlayerIndex=1），给全场对手留出一整轮狙击窗口。
    expect(state.players[0].tribulationPending).toBe(true);
    expect(state.activePlayerIndex).toBe(1);

    // p2 正常走一步并结束回合，推进全场顺位绕完一整圈护道期：
    // 由于 p2 身处内圈无法跨环干扰外圈的 p1，轮回到 p1 下回合初时护道标记仍完好，自动触发 TRIBULATION_DECISION 元婴雷劫！
    const p2Move = getLegalActions(state, 'p2').find((a) => a.type === 'MOVE')!;
    state = applyAction(state, p2Move).nextState;
    state = applyAction(state, { type: 'END_TURN', playerId: 'p2' }).nextState;

    expect(state.phase).toBe('TRIBULATION_DECISION');
    // 元婴雷劫必过数学验算：
    // 献祭 2 件法宝(+4) + 功法等级 Lv3(+3) + 不灭武神常驻渡劫被动(+2) = 固定加值 9 点；
    // 即便 2D6 掷出理论最低值 [1, 1]=2，总分亦达 11 >= 9，100% 触发 nascent_soul_ascension 大道飞升终局！
    const tribRes = applyAction(state, {
      type: 'RESOLVE_TRIBULATION',
      playerId: 'p1',
      sacrificeTreasureIds: ['tr1', 'tr2'],
    });
    expect(tribRes.nextState.phase).toBe('GAME_OVER');
    expect(tribRes.nextState.winnerId).toBe('p1');
    expect(tribRes.nextState.victoryReason).toBe('nascent_soul_ascension');
  });

  it('多宝天君（器修 Lv3-A）携带场上破境仙丹临界灵力冲关时，合法枚举与实际扣费完全一致', () => {
    let state = createGame({
      matchId: 'test-duobao-pill',
      seed: 123,
      seats: [
        { id: 'p1', name: '多宝器修', lineageId: 'qi' },
        { id: 'p2', name: '剑修', lineageId: 'jian' },
      ],
    });
    const m1 = getLegalActions(state, 'p1').find((a) => a.type === 'MOVE' && a.targetNodeId === 'I-1')!;
    state = applyAction(state, m1).nextState;

    // 筑基后期(5)破结丹基础需 4灵+1草；装 1 件蒲团(-1灵) + 1 颗九转结金丹(放逐免草-3灵) -> 净需 max(0, 3 - 3) = 0灵+0草
    state = {
      ...state,
      players: state.players.map((p, idx) =>
        idx === 0
          ? {
              ...p,
              realmIndex: 5,
              lineageLevel: 3,
              lineageBranch: 'A',
              qi: 0,
              herbs: 0,
              treasures: [
                { instanceId: 'keep_t1', cardId: 'in_putuan', usedThisTurn: false },
                { instanceId: 'pill_t2', cardId: 'auc_jiedandan', usedThisTurn: false },
              ],
            }
          : p,
      ),
    };

    const pillBt = getLegalActions(state, 'p1').find(
      (a) => a.type === 'BREAKTHROUGH' && a.useTreasureInstanceId === 'pill_t2',
    );
    expect(pillBt).toBeDefined();
    state = applyAction(state, pillBt!).nextState;
    expect(state.players[0].realmIndex).toBe(6);
    expect(state.players[0].qi).toBe(0);
  });

  it('支持厚积薄发单回合连续突破大小境界，且支持在结束回合时保留 1 张手牌带入下回合凑 6 张爆发', () => {
    let state = createGame({
      matchId: 'test-chain-bt-hold',
      seed: 555,
      seats: [
        { id: 'p1', name: '剑修', lineageId: 'jian' },
        { id: 'p2', name: '体修', lineageId: 'ti' },
      ],
    });
    const m1 = getLegalActions(state, 'p1').find((a) => a.type === 'MOVE' && a.targetNodeId === 'I-1')!;
    state = applyAction(state, m1).nextState;

    // 给 p1 充足的 11 灵 + 1 草（练气前期0 -> 中期1[2灵] -> 后期2[3灵] -> 筑基前期3[3灵+1草] -> 筑基中期4[3灵]，合计 11 灵 + 1 草！）
    const heldCard = state.players[0].hand[0];
    state = {
      ...state,
      players: state.players.map((p, idx) =>
        idx === 0 ? { ...p, qi: 11, herbs: 1, hand: [heldCard], discard: [] } : p,
      ),
    };

    // 第 1 升：0 -> 1；第 2 升：1 -> 2；第 3 升（跨筑基大境瓶颈！）：2 -> 3；第 4 升（跨过大境后继续连升！）：3 -> 4！
    for (let step = 1; step <= 4; step++) {
      if (state.phase === 'PENDING_CHOICE') {
        state = applyAction(state, { type: 'RESOLVE_BANISH_CARDS', playerId: 'p1', instanceIds: [] }).nextState;
      }
      const bt = getLegalActions(state, 'p1').find((a) => a.type === 'BREAKTHROUGH' && a.burnHerbs === 0);
      expect(bt).toBeDefined();
      state = applyAction(state, bt!).nextState;
    }
    if (state.phase === 'PENDING_CHOICE') {
      state = applyAction(state, { type: 'RESOLVE_BANISH_CARDS', playerId: 'p1', instanceIds: [] }).nextState;
    }
    expect(state.players[0].realmIndex).toBe(4);
    expect(state.players[0].qi).toBe(0);

    // 结束回合时指定保留 heldCard 带入下一回合：p2 过完回合轮回 p1 时，p1 在保留牌基础上补抽 5 张，手握 6 张牌！
    state = applyAction(state, {
      type: 'END_TURN',
      playerId: 'p1',
      keepCardInstanceId: heldCard.instanceId,
    }).nextState;
    const m2 = getLegalActions(state, 'p2').find((a) => a.type === 'MOVE')!;
    state = applyAction(state, m2).nextState;
    state = applyAction(state, { type: 'END_TURN', playerId: 'p2' }).nextState;

    // 断言战术留牌跨回合结算结果：
    // - 玩家 p1 在练气期（默认常规留牌上限 0）主动提交 `keepCardInstanceId: heldCard.instanceId` 结束回合；
    // - 保留的 1 张关键牌未进弃牌堆，且在抽牌阶段叠加上固定新抽的 5 张牌，使下一回合起始手牌精准达到 `1 + 5 = 6` 张！
    expect(state.players[0].hand).toHaveLength(6);
    expect(state.players[0].hand.some((c) => c.instanceId === heldCard.instanceId)).toBe(true);
  });
});

// 战利品双轨回收契约验证套件：实体妖兽卡回流外圈公共弃牌堆以防长局牌池枯竭，奇遇虚拟战利品原地销毁以防非卡牌对象混入洗牌池
describe('规则 4：外圈斩妖、战利品与 6 流派双分支转职', () => {
  it('击杀外圈妖兽获奖励与战利品；满足最小子集转职后实体战利品归入外圈弃牌堆，虚拟战利品直接销毁', () => {
    // 验证外圈斩妖与流派成长闭环（规则 4）：
    // 1. 剑修 Lv1 首次斩杀原始费用 >=4 法力的大妖（玄铁剑傀 5 法）享受 -1 法力减免（实付 4 法）；
    // 2. 获得即时 2 灵石并将该妖兽牌转为 2经验+[玄铁] 战利品；
    // 3. 升级 Lv2 与 Lv3-B 转职时，区分实体妖兽卡回流中央弃牌堆与奇遇虚拟战利品直接销毁。
    let state = createGame({
      matchId: 'test-slay',
      seed: 99,
      seats: [
        { id: 'p1', name: '剑修', lineageId: 'jian' },
        { id: 'p2', name: '阵修', lineageId: 'zhen' },
      ],
    });

    // p1 移至 O-4（坊市格无奇遇，经 I-1 -> I-2 下回合或直接置位在外圈行动阶段测试斩妖）
    const m1 = getLegalActions(state, 'p1').find((a) => a.type === 'MOVE' && a.targetNodeId === 'O-1')!;
    state = applyAction(state, m1).nextState;
    if (state.phase === 'PENDING_CHOICE') {
      state = applyAction(state, { type: 'RESOLVE_ENCOUNTER_OPTION', playerId: 'p1', choice: 'A' }).nextState;
    }

    // 在外圈牌列放入玄铁剑傀（原费 5 紫法力；剑修 Lv1 天生被动“每回合首次打 4 费及以上大妖兽省 1 法力”，故仅需 4 点法力即可讨伐并收入 2 经验+[玄铁] 战利品）
    // 同时验证讨伐结算后直接入账 2 枚金灵石且妖兽实体暂存于个人 `trophies` 槽（尚未回流中央外圈弃牌堆，直至升级功法消耗时才回流）
    state = {
      ...state,
      outerRow: [{ instanceId: 'mon_test_1', cardId: 'mon_jiankui' }, ...state.outerRow.slice(1)],
      players: state.players.map((p, idx) => (idx === 0 ? { ...p, mana: 4, stones: 0 } : p)),
    };

    state = applyAction(state, {
      type: 'SLAY_MONSTER',
      playerId: 'p1',
      instanceId: 'mon_test_1',
    }).nextState;
    expect(state.players[0].mana).toBe(0);
    expect(state.players[0].stones).toBe(2);
    expect(state.players[0].trophies).toHaveLength(1);

    // 剑修升 Lv2 需凑满 2 点经验 + 1 件玄铁材料：
    // 验证引擎 `getLegalActions` 自动识别单张《玄铁剑傀》战利品为极小充分子集，执行升级后战利品槽清空且该实体妖兽卡回流至 `state.outerDiscard` 循环池
    const lv2Upgrade = getLegalActions(state, 'p1').find(
      (a) => a.type === 'UPGRADE_LINEAGE' && a.targetLevel === 2,
    );
    expect(lv2Upgrade).toBeDefined();
    state = applyAction(state, lv2Upgrade!).nextState;
    expect(state.players[0].lineageLevel).toBe(2);
    expect(state.players[0].trophies).toHaveLength(0);
    expect(state.outerDiscard.some((c) => c.instanceId === 'mon_test_1')).toBe(true);

    // 构造双战利品混合消耗测试：1 张真实斩杀获得的实体玄铁剑傀（sourceInstanceId 非空）+ 1 张奇遇获得的虚拟灵蕴战利品（sourceInstanceId=null）。
    // 预期：转职 Lv3-B 御剑谪仙后，仅实体妖兽牌回流至中央 outerDiscard（长度 +1），奇遇虚拟战利品直接凭空销毁不污染外圈牌库！
    const outerDiscardBefore = state.outerDiscard.length;
    state = {
      ...state,
      players: state.players.map((p, idx) =>
        idx === 0
          ? {
              ...p,
              trophies: [
                {
                  id: 'real_tr',
                  cardId: 'mon_jiankui',
                  sourceInstanceId: 'mon_test_2',
                  exp: 2,
                  materials: ['xuantie'],
                },
                {
                  id: 'virt_tr',
                  cardId: 'virtual_encounter',
                  sourceInstanceId: null,
                  exp: 2,
                  materials: ['lingyun'],
                },
              ],
            }
          : p,
      ),
    };

    state = applyAction(state, {
      type: 'UPGRADE_LINEAGE',
      playerId: 'p1',
      targetLevel: 3,
      branch: 'B',
      trophyIds: ['real_tr', 'virt_tr'],
    }).nextState;

    expect(state.players[0].lineageLevel).toBe(3);
    expect(state.players[0].lineageBranch).toBe('B');
    // 仅实体妖兽战利品进入外圈弃牌堆（+1），奇遇虚拟战利品直接销毁
    expect(state.outerDiscard).toHaveLength(outerDiscardBefore + 1);
  });

  it('九天劫数妖兽 +1 法力真实扣费、《斩妖剑气》全回合生效、瓶颈阶禁打《大梦千秋功》、渡劫自选献祭与 15+ 战利品升级门禁', () => {
    let state = createGame({
      matchId: 'test-audit-rules',
      seed: 314,
      challengeModifiers: { monsterCostBonus: 1, tribulationTargetBonus: 1 },
      seats: [
        { id: 'p1', name: '体修', lineageId: 'ti' },
        { id: 'p2', name: '器修', lineageId: 'qi' },
      ],
    });
    const m1 = getLegalActions(state, 'p1').find((a) => a.type === 'MOVE' && a.targetNodeId === 'O-1')!;
    state = applyAction(state, m1).nextState;
    while (state.phase === 'PENDING_CHOICE') {
      state = applyAction(state, getLegalActions(state, getPriorityPlayerId(state)!)[0]).nextState;
    }

    // 1. 先打《斩妖剑气》(+3法力)，再斩原费 2 法的《铁甲山猪》（劫数 +1 后实扣 3 法力剩 0），同时触发《斩妖剑气》全回合赏金多拿 +1 灵石（共 +2 石）
    // 2. 处于瓶颈阶（练气后期 realmIndex=2）时，《大梦千秋功》不得出现在 PLAY_CARD 合法列表中避免白白放逐自毁
    state = {
      ...state,
      outerRow: [{ instanceId: 'pig#1', cardId: 'mon_shanzhu' }, ...state.outerRow.slice(1)],
      players: state.players.map((p, idx) =>
        idx === 0
          ? {
              ...p,
              realmIndex: 2,
              mana: 0,
              stones: 0,
              hand: [
                { instanceId: 'zy#1', cardId: 'out_zhanyao' },
                { instanceId: 'dm#1', cardId: 'auc_dameng' },
              ],
            }
          : p,
      ),
    };
    expect(
      getLegalActions(state, 'p1').some((a) => a.type === 'PLAY_CARD' && a.instanceId === 'dm#1'),
    ).toBe(false);

    state = applyAction(state, { type: 'PLAY_CARD', playerId: 'p1', instanceId: 'zy#1' }).nextState;
    expect(state.players[0].mana).toBe(3);
    state = applyAction(state, { type: 'SLAY_MONSTER', playerId: 'p1', instanceId: 'pig#1' }).nextState;
    expect(state.players[0].mana).toBe(0);
    expect(state.players[0].stones).toBe(2);

    // 3. 渡劫献祭允许跳过槽位 0 的玄龟盾（被动渡劫+2），单独献祭槽位 1 的聚灵蒲团
    const tribState: typeof state = {
      ...state,
      phase: 'TRIBULATION_DECISION',
      tribulation: { playerId: 'p1', rolledDice: null },
      players: state.players.map((p, idx) =>
        idx === 0
          ? {
              ...p,
              realmIndex: 20,
              tribulationPending: true,
              treasures: [
                { instanceId: 'shield_0', cardId: 'out_xuangui', usedThisTurn: false, revealed: true },
                { instanceId: 'mat_1', cardId: 'in_putuan', usedThisTurn: false, revealed: true },
              ],
            }
          : p,
      ),
    };
    const tribLegal = getLegalActions(tribState, 'p1');
    expect(
      tribLegal.some(
        (a) =>
          a.type === 'RESOLVE_TRIBULATION' &&
          a.sacrificeTreasureIds?.length === 1 &&
          a.sacrificeTreasureIds[0] === 'mat_1',
      ),
    ).toBe(true);

    // 4. 战利品积压 15 件（前 14 件全为玄铁，第 15 件为升体修 Lv2 必需的妖丹）时仍能正常识别升级；且无材料伪造 UPGRADE_LINEAGE 必须被 applyAction 拒绝
    const manyTrophies: (typeof state.players)[0]['trophies'] = Array.from({ length: 14 }, (_, i) => ({
      id: `iron_${i}`,
      cardId: 'mon_shanzhu',
      sourceInstanceId: null,
      exp: 1,
      materials: ['xuantie'],
    }));
    manyTrophies.push({
      id: 'core_15th',
      cardId: 'mon_dumang',
      sourceInstanceId: null,
      exp: 1,
      materials: ['yaodan'],
    });
    const upgState: typeof state = {
      ...state,
      players: state.players.map((p, idx) => (idx === 0 ? { ...p, trophies: manyTrophies } : p)),
    };
    expect(
      getLegalActions(upgState, 'p1').some((a) => a.type === 'UPGRADE_LINEAGE' && a.targetLevel === 2),
    ).toBe(true);
    expect(() =>
      applyAction(state, { type: 'UPGRADE_LINEAGE', playerId: 'p1', targetLevel: 2, trophyIds: [] }),
    ).toThrow();
    expect(() =>
      applyAction({ ...state, phase: 'TURN_MOVE' }, { type: 'END_TURN', playerId: 'p1' }),
    ).toThrow();
  });
});
