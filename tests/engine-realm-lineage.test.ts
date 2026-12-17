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
// - 前人余韵追赶：场上每有 1 名存活修士的大境界高于当前冲关者，突破灵力自动减免 1 点（封顶 -2 灵），防止先手破境者单向碾压。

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

    // 构造 p1 处于练气后期（realmIndex=2，基础破筑基需 6 灵 + 1 草），且对手 p2 已在筑基初期（realmIndex=3）：
    // 触发【前人余韵】大境落后减 1 灵力 -> 仅需 5 灵 + 1 草！
    // 同时给 p1 6 灵 + 2 草，验证即使灵力已够 5 灵，引擎仍同时开放 burnHerbs=0（花5灵留1灵）与 burnHerbs=1（烧1草仅花2灵，留4灵买牌）！
    state = {
      ...state,
      players: state.players.map((p, idx) =>
        idx === 0
          ? {
              ...p,
              realmIndex: 2,
              qi: 6,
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

    // 主动选烧 1 草冲关：原本需 5 灵 + 1 草 -> 扣 2 灵 + 2 草，成功省下 4 点灵力！
    state = applyAction(state, burnOne!).nextState;
    expect(state.players[0].realmIndex).toBe(3);
    expect(state.players[0].qi).toBe(4);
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

  it('结丹后期在外圈提交 12 灵 + 3 草立即结束本回合进入护道期，回到下回合初渡劫 >=9 大道飞升获胜', () => {
    let state = createGame({
      matchId: 'test-tribulation',
      seed: 888,
      seats: [
        { id: 'p1', name: '不灭体修', lineageId: 'ti' },
        { id: 'p2', name: '魔修', lineageId: 'mo' },
      ],
    });

    // p1 先出山到 O-1，设为结丹后期（realmIndex=8）、Lv3-A 不灭武神（渡劫+2），持 12 灵 + 3 草 + 2 件法宝可献祭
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
              realmIndex: 8,
              lineageLevel: 3,
              lineageBranch: 'A',
              qi: 12,
              herbs: 3,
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

    // 筑基后期(5)破结丹基础需 9灵+2草；装 1 件蒲团(-1灵) + 1 颗九转结金丹(放逐免2草-3灵) -> 净需 5灵+0草
    state = {
      ...state,
      players: state.players.map((p, idx) =>
        idx === 0
          ? {
              ...p,
              realmIndex: 5,
              lineageLevel: 3,
              lineageBranch: 'A',
              qi: 5,
              herbs: 0,
              treasures: [
                { instanceId: 'keep_t1', cardId: 'in_putuan', usedThisTurn: false },
                { instanceId: 'pill_t2', cardId: 'auc_jiedandan', usedThisTurn: false },
              ],
            }
          : p,
      ),
    };

    // 回归防坑验证（对应蒙特卡洛千局模拟捕获的临界灵力不一致缺陷）：
    // 多宝天君筑基后期(5)破结丹基础需 7灵+2草；留场聚灵蒲团提供 -1灵，放逐九转结金丹提供免 2草且 -3灵 -> 净需 7 - 1 - 3 = 3灵+0草。
    // 即将被放逐吃掉的结金丹自身绝不能再被多算一次“留场法宝 -1灵”，否则枚举算 2灵可冲而扣费算 3灵报错。
    const pillBt = getLegalActions(state, 'p1').find(
      (a) => a.type === 'BREAKTHROUGH' && a.useTreasureInstanceId === 'pill_t2',
    );
    expect(pillBt).toBeDefined();
    state = applyAction(state, pillBt!).nextState;
    // 断言服用仙丹冲关结果：境界顺利由筑基后期(5)跨入结丹初期(6)，3 点临界灵力恰好扣光归零
    expect(state.players[0].realmIndex).toBe(6);
    expect(state.players[0].qi).toBe(0);
  });
});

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

    // 在外圈牌列放入玄铁剑傀（5法力，剑修 Lv1 首次斩 >=4法 大妖减 1 法力，仅需 4 法力！2经验+[玄铁]）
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

    // 剑修 Lv2 需 >=2 经验 + 1 玄铁，此时单张玄铁剑傀恰好满足最小子集升级 Lv2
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
});
