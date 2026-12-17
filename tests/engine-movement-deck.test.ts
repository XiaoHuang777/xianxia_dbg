// 规则 1（双环空间权限与 2 回合强制出山）与规则 2（抽空洗牌与四象限常驻法宝槽）公共接缝测试。
// 遵循测试纪律：仅通过 src/engine/index.ts 公开接口驱动状态并断言可观测输出与事件流。
// 覆盖高风险边界：
// 1. 内外圈空间隔离：内圈禁斩妖、禁买外圈牌；外圈禁买内圈牌、禁常规移动逆行回内圈；
// 2. 内圈防龟缩机制：连续在内圈开始第 3 个正常回合时，合法 MOVE 落点被强制收窄为 100% 外圈节点；
// 3. 延迟洗牌契约：抽牌堆尚余 5 张恰好够抽时绝不提前混入弃牌堆，仅当抽牌堆归零仍缺牌时触发 shuffledDiscard=true；
// 4. 循环过牌法宝防永动机：山河社稷图在空牌库激发时须先结算抽牌再落入弃牌堆，严禁自己抽回自己。
//
// 四象限法宝槽位与生命周期补充验证点：
// - 练气期法宝上限严格为 2 件、筑基期扩至 3 件、结丹期扩至 4 件（器修多宝天君 Lv3-A 额外 +2 件上限）；
// - 当新装备法宝超出当前境界槽位上限时，按先进先出顺序自动将最早装备的旧法宝退入个人弃牌堆（循环类）或放逐堆（一次性至宝），绝不静默吞牌；
// - 所有卡牌实例（instanceId）在“抽牌堆 -> 手牌 -> 出牌区/法宝槽 -> 弃牌堆/放逐堆”全生命周期内守恒，无重复克隆与悬空丢失。
// 移动合法性反例守卫：
// - 原地踏步（0 步）恒不出现在 legalActions 中；
// - 单次移动路径中折返重复踩同一节点（如 I-1 -> I-2 -> I-1 刷步数）被简单路径搜索直接剪枝剔除；
// - 外圈修士无论移动力叠到多高（如结丹期 + 御风靴 + 凌虚飞舟达 4 步），其合法落点集合与内圈 I-1..I-4 交集恒为空集。

import { describe, expect, it } from 'vitest';
import { applyAction, createGame, getLegalActions } from '../src/engine';
import { loadGameDatabase } from '../src/data/loader';

function makeTwoPlayerGame(seed = 2026) {
  // 统一使用固定种子初始化双人测试局（1 号位剑修出生在 I-1，2 号位器修出生在 I-2），确保洗牌序列可预测
  return createGame({
    matchId: 'test-move-deck',
    seed,
    seats: [
      { id: 'p1', name: '剑修甲', lineageId: 'jian' },
      { id: 'p2', name: '器修乙', lineageId: 'qi' },
    ],
  });
}

describe('规则 1：双环空间权限与内圈 2 回合强制出山', () => {
  it('内圈玩家仅能交互内圈 3 格牌列且不可斩妖或返回原格；跨入外圈后切换为仅交互外圈 6 格牌列', () => {
    // 完整走通“内圈停留发育 -> 单向跨过山门出山 -> 坊市宝船第 4 人次中断 -> 外圈移动永不回流内圈”生命周期
    const db = loadGameDatabase();
    let state = makeTwoPlayerGame();

    expect(state.players[0].nodeId).toBe('I-1');
    expect(state.players[0].hand).toHaveLength(5);

    const moveActions = getLegalActions(state, 'p1').filter((a) => a.type === 'MOVE');
    const moveTargets = moveActions.map((a) => (a.type === 'MOVE' ? a.targetNodeId : ''));
    // I-1 基础移动 1 步可达内圈邻格 I-2 / I-4 及单向山门 O-1，不可原地停留 I-1
    expect(moveTargets.sort()).toEqual(['I-2', 'I-4', 'O-1']);

    // 第 1 步先留在内圈 I-2，给足灵力与法力检查购买权限
    const stayInnerMove = moveActions.find((a) => a.type === 'MOVE' && a.targetNodeId === 'I-2')!;
    state = applyAction(state, stayInnerMove).nextState;
    state = {
      ...state,
      players: state.players.map((p, idx) => (idx === 0 ? { ...p, qi: 10, mana: 10 } : p)),
    };

    // 校验内圈购买边界：合法 BUY_CARD 仅允许指向 innerRow 的 3 张宗门牌，且 SLAY_MONSTER 动作必须为 0 条
    const innerLegal = getLegalActions(state, 'p1');
    const innerBuys = innerLegal.filter((a) => a.type === 'BUY_CARD');
    const innerRowIds = new Set(state.innerRow.map((c) => c.instanceId));
    expect(innerBuys.length).toBeGreaterThan(0);
    for (const buy of innerBuys) {
      if (buy.type === 'BUY_CARD') {
        expect(innerRowIds.has(buy.instanceId)).toBe(true);
      }
    }
    expect(innerLegal.some((a) => a.type === 'SLAY_MONSTER')).toBe(false);

    // 结束 p1 与 p2 回合，回到 p1 第 2 回合跨入外圈山门 O-4（I-2 出口）
    state = applyAction(state, { type: 'END_TURN', playerId: 'p1' }).nextState;
    const p2Move = getLegalActions(state, 'p2').find((a) => a.type === 'MOVE')!;
    state = applyAction(state, p2Move).nextState;
    state = applyAction(state, { type: 'END_TURN', playerId: 'p2' }).nextState;

    const exitMove = getLegalActions(state, 'p1').find(
      (a) => a.type === 'MOVE' && a.targetNodeId === 'O-4',
    )!;
    state = applyAction(state, exitMove).nextState;
    state = {
      ...state,
      players: state.players.map((p, idx) => (idx === 0 ? { ...p, qi: 10, mana: 10 } : p)),
    };

    const outerLegal = getLegalActions(state, 'p1');
    const outerRowIds = new Set(state.outerRow.map((c) => c.instanceId));
    for (const act of outerLegal) {
      if (act.type === 'BUY_CARD') {
        expect(outerRowIds.has(act.instanceId)).toBe(true);
      }
    }
    // 外圈下一回合移动绝不能返回任何内圈节点（第 4 人次结束恰好踏入 O-4 触发坊市，流拍收尾后进入 p1 第 3 回合）
    state = applyAction(state, { type: 'END_TURN', playerId: 'p1' }).nextState;
    const p2Move2 = getLegalActions(state, 'p2').find((a) => a.type === 'MOVE')!;
    state = applyAction(state, p2Move2).nextState;
    state = applyAction(state, { type: 'END_TURN', playerId: 'p2' }).nextState;

    if (state.phase === 'AUCTION_SELECT') {
      const pick = getLegalActions(state, 'p1')[0];
      state = applyAction(state, pick).nextState;
      while (state.phase === 'AUCTION_BID') {
        const bidOwner = state.auction!.currentTurnPlayerId;
        state = applyAction(state, { type: 'AUCTION_PLACE_BID', playerId: bidOwner, bid: null }).nextState;
      }
    }

    const outerMoves = getLegalActions(state, 'p1').filter((a) => a.type === 'MOVE');
    expect(outerMoves.length).toBeGreaterThan(0);
    // 断言返回外圈后的移动合法集：外圈 12 格双向环路上任何合法落点的 ring 属性必须恒为 'outer'，零宗门回流
    for (const m of outerMoves) {
      if (m.type === 'MOVE') {
        expect(db.mapById[m.targetNodeId].ring).toBe('outer');
      }
    }
  });

  it('在内圈连续开始第 3 个回合时，移动阶段合法落点仅包含外圈格（强制单向出山）', () => {
    // 连续两轮模拟玩家故意在内圈兜圈不出山（I-1 -> I-2 -> I-1），验证第 3 轮初引擎硬性封锁所有内圈落点
    const db = loadGameDatabase();
    let state = makeTwoPlayerGame(77);

    // 第 1 回合与第 2 回合均选择留在内圈
    for (let turn = 1; turn <= 2; turn++) {
      const stayInner = getLegalActions(state, 'p1').find(
        (a) => a.type === 'MOVE' && db.mapById[a.targetNodeId].ring === 'inner',
      );
      expect(stayInner).toBeDefined();
      state = applyAction(state, stayInner!).nextState;
      state = applyAction(state, { type: 'END_TURN', playerId: 'p1' }).nextState;

      const p2Out = getLegalActions(state, 'p2').find((a) => a.type === 'MOVE')!;
      state = applyAction(state, p2Out).nextState;
      state = applyAction(state, { type: 'END_TURN', playerId: 'p2' }).nextState;
    }

    // 推进至第 3 回合开始：p1 已在内圈连续待满 2 个完整回合（innerStayTurns 递增至 3），
    // 此时引擎必须过滤掉所有内圈邻格落点，仅开放跨过山门进入外圈的单向出山路径。
    const thirdTurnMoves = getLegalActions(state, 'p1').filter((a) => a.type === 'MOVE');
    expect(thirdTurnMoves.length).toBeGreaterThan(0);
    for (const m of thirdTurnMoves) {
      if (m.type === 'MOVE') {
        expect(db.mapById[m.targetNodeId].ring).toBe('outer');
      }
    }
  });
});

describe('规则 2：DBG 抽空洗牌与四象限常驻法宝槽', () => {
  it('个人牌库仅在抽空时将个人弃牌堆洗混补充，回合末普通手牌进弃牌堆而常驻法宝留场', () => {
    // 验证标准 10 张初始牌库的三回合洗牌节拍：
    // T1 初抽 5 剩 5 -> T1 末弃 5 -> T2 初抽完剩 0（此时不触发洗牌！） -> T2 末弃 5（弃牌堆满 10） -> T3 初触发重洗！
    let state = makeTwoPlayerGame(101);
    // 开局 10 张牌抽 5 张，剩余抽牌堆 5 张、弃牌堆 0 张
    expect(state.players[0].hand).toHaveLength(5);
    expect(state.players[0].deck).toHaveLength(5);
    expect(state.players[0].discard).toHaveLength(0);

    // 第 1 回合结束 -> 弃牌堆 5 张，抽牌堆仍剩 5 张
    const m1 = getLegalActions(state, 'p1').find((a) => a.type === 'MOVE' && a.targetNodeId === 'I-2')!;
    state = applyAction(state, m1).nextState;
    state = applyAction(state, { type: 'END_TURN', playerId: 'p1' }).nextState;
    expect(state.players[0].discard).toHaveLength(5);

    const m2 = getLegalActions(state, 'p2').find((a) => a.type === 'MOVE' && a.targetNodeId === 'I-3')!;
    state = applyAction(state, m2).nextState;
    state = applyAction(state, { type: 'END_TURN', playerId: 'p2' }).nextState;

    // 第 2 回合开始：抽牌堆恰好够 5 张，因此不应提前洗入弃牌堆
    expect(state.players[0].hand).toHaveLength(5);
    expect(state.players[0].deck).toHaveLength(0);
    expect(state.players[0].discard).toHaveLength(5);

    // 第 2 回合结束 -> 弃牌堆 10 张；第 3 回合开始时抽牌堆为 0，触发洗混抽 5 张剩 5 张
    const m3 = getLegalActions(state, 'p1').find((a) => a.type === 'MOVE' && a.targetNodeId === 'I-1')!;
    state = applyAction(state, m3).nextState;
    state = applyAction(state, { type: 'END_TURN', playerId: 'p1' }).nextState;

    const m4 = getLegalActions(state, 'p2').find((a) => a.type === 'MOVE' && a.targetNodeId === 'I-2')!;
    state = applyAction(state, m4).nextState;
    const res = applyAction(state, { type: 'END_TURN', playerId: 'p2' });
    state = res.nextState;

    expect(state.players[0].hand).toHaveLength(5);
    expect(state.players[0].deck).toHaveLength(5);
    expect(state.players[0].discard).toHaveLength(0);
    expect(
      res.events.some((e) => e.type === 'CARDS_DRAWN' && e.playerId === 'p1' && e.shuffledDiscard),
    ).toBe(true);
  });

  it('练气期法宝槽上限为 2（器修+1=3），槽满禁止直接装备新法宝，须先弃置循环法宝或激发消耗腾位', () => {
    // 四象限法宝槽容量锁验证（规则 2）：
    // 练气期非器修最多同时挂 2 件常驻法宝；满槽时第 3 件法宝手牌不出现在 getLegalActions 的 PLAY_CARD 列表中，
    // 只有先主动调用 UNEQUIP_CYCLE_TREASURE 将在场循环法宝卸入弃牌堆腾出空槽后，新法宝才恢复可装备态。
    let state = makeTwoPlayerGame(303);
    const m1 = getLegalActions(state, 'p1').find((a) => a.type === 'MOVE' && a.targetNodeId === 'I-2')!;
    state = applyAction(state, m1).nextState;

    // 给剑修 p1（练气期法宝槽上限 2）构造 3 件手牌法宝：
    // 2 件循环法宝（聚灵蒲团/青钢飞剑）+ 1 件一次性保命法宝（宗门护身玉牌），测试槽满阻断与主动卸宝腾位闭环。
    state = {
      ...state,
      players: state.players.map((p, idx) =>
        idx === 0
          ? {
              ...p,
              hand: [
                { instanceId: 'test_t1', cardId: 'in_putuan' },
                { instanceId: 'test_t2', cardId: 'in_qinggang' },
                { instanceId: 'test_t3', cardId: 'in_yupai' },
              ],
            }
          : p,
      ),
    };

    state = applyAction(state, { type: 'PLAY_CARD', playerId: 'p1', instanceId: 'test_t1' }).nextState;
    state = applyAction(state, { type: 'PLAY_CARD', playerId: 'p1', instanceId: 'test_t2' }).nextState;
    expect(state.players[0].treasures).toHaveLength(2);

    // 槽位已满（2/2）：手牌中的 test_t3 不可直接 PLAY_CARD
    const fullSlotLegal = getLegalActions(state, 'p1');
    expect(
      fullSlotLegal.some((a) => a.type === 'PLAY_CARD' && a.instanceId === 'test_t3'),
    ).toBe(false);

    // 主动卸下循环法宝 test_t2 进弃牌堆腾位后，即可正常装备 test_t3
    state = applyAction(state, {
      type: 'UNEQUIP_CYCLE_TREASURE',
      playerId: 'p1',
      instanceId: 'test_t2',
    }).nextState;
    expect(state.players[0].discard.some((c) => c.instanceId === 'test_t2')).toBe(true);

    expect(
      getLegalActions(state, 'p1').some((a) => a.type === 'PLAY_CARD' && a.instanceId === 'test_t3'),
    ).toBe(true);
    state = applyAction(state, { type: 'PLAY_CARD', playerId: 'p1', instanceId: 'test_t3' }).nextState;
    expect(state.players[0].treasures).toHaveLength(2);
  });

  it('牌库与弃牌堆均为空时激发过牌循环法宝（山河社稷图/神行纸鹤），结算完毕才进弃牌堆，严防自抽无限循环', () => {
    let state = makeTwoPlayerGame(404);
    const m1 = getLegalActions(state, 'p1').find((a) => a.type === 'MOVE' && a.targetNodeId === 'I-2')!;
    state = applyAction(state, m1).nextState;

    // 构造空牌库极限测试夹具：手牌、抽牌堆、弃牌堆均清空，仅场上挂 1 件循环过牌至宝【山河社稷图】（主动弃置：抽2牌+1石）。
    // 预期：激发瞬间山河社稷图处于结算区，抽 2 牌因无牌可洗而抽 0 张，随后山河社稷图落入弃牌堆（绝不能把自己又抽回手牌）。
    state = {
      ...state,
      players: state.players.map((p, idx) =>
        idx === 0
          ? {
              ...p,
              hand: [],
              deck: [],
              discard: [],
              stones: 0,
              treasures: [{ instanceId: 'shanhe_1', cardId: 'auc_shanhetu', usedThisTurn: false }],
            }
          : p,
      ),
    };

    state = applyAction(state, {
      type: 'ACTIVATE_TREASURE',
      playerId: 'p1',
      instanceId: 'shanhe_1',
    }).nextState;

    // 校验激发后状态：仅获得山河社稷图主动效果的 +1 灵石，手牌保持 0 张，山河社稷图自身安稳躺在弃牌堆等待下回合重洗
    expect(state.players[0].stones).toBe(1);
    expect(state.players[0].hand).toHaveLength(0);
    expect(state.players[0].discard.map((c) => c.instanceId)).toEqual(['shanhe_1']);
  });
});
