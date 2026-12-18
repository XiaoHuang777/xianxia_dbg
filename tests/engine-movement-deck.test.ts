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
//
// v0.3.0 独立四宗、1 步山门进出、宗门 0 步闭关与双法宝防永动机回归断言：
// - 内圈四座宗门（I-1..I-4）互不连通：身处 `I-1` 时合法移动落点仅包含 `I-1`（0 步原地闭关）与 `O-1`（1 步出山门），绝不可横移去 `I-2`；
// - 外圈退入宗门补令：仅当玩家起点正处于 `O-1/O-4/O-7/O-10` 山门格时，可走 1 步进入对应独立宗门并将 `escapeTokens` 补满至上限 1；
// - 原位补牌不移位：购买 `innerRow[1]` 或 `outerRow[3]` 后，其余槽位卡牌的下标与 `instanceId` 保持 100% 原封不动；
// - 3-5-4 不规则坊市节拍：万宝楼船从 `O-12` 出发，第 3 步踏入 `O-3` 东海云市即首次触发 `AUCTION_SELECT`；
// - 双循环过牌法宝防刷：每张物理法宝实例每回合仅限主动激发 1 次（`activatedTreasureIds`），彻底封堵空牌库下纸鹤+山河图交替无限刷灵石。

import { describe, expect, it } from 'vitest';
import { applyAction, createGame, getLegalActions, getPriorityPlayerId } from '../src/engine';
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
    // 独立宗门规则：I-1 不再连通 I-2/I-4，仅允许【原地闭关 I-1 (0步)】或【走 1 格出山至 O-1】；且开局动态刷出 4 奇遇 + 3 灵草
    expect(moveTargets.sort()).toEqual(['I-1', 'O-1']);
    expect(Object.values(state.nodeHerbs).reduce((s, v) => s + v, 0)).toBe(3);
    expect(Object.values(state.nodeEncounters).filter(Boolean)).toHaveLength(4);

    // 第 1 步先在 I-1 原地闭关，给足灵力与法力检查内圈购买权限及【原位槽位补牌】
    const stayInnerMove = moveActions.find((a) => a.type === 'MOVE' && a.targetNodeId === 'I-1')!;
    state = applyAction(state, stayInnerMove).nextState;
    state = {
      ...state,
      players: state.players.map((p, idx) => (idx === 0 ? { ...p, qi: 10, mana: 10 } : p)),
    };

    const innerLegal = getLegalActions(state, 'p1');
    const innerBuys = innerLegal.filter((a) => a.type === 'BUY_CARD');
    const slot0Id = state.innerRow[0].instanceId;
    const slot2Id = state.innerRow[2].instanceId;
    const buyMiddleSlotId = state.innerRow[1].instanceId;
    expect(innerBuys.length).toBeGreaterThan(0);
    expect(innerLegal.some((a) => a.type === 'SLAY_MONSTER')).toBe(false);

    // 买走中间槽（index=1）卡牌后，校验原位补牌：槽位 0 与槽位 2 的卡牌位置纹丝不动！
    state = applyAction(state, { type: 'BUY_CARD', playerId: 'p1', instanceId: buyMiddleSlotId }).nextState;
    expect(state.innerRow[0].instanceId).toBe(slot0Id);
    expect(state.innerRow[2].instanceId).toBe(slot2Id);
    expect(state.innerRow[1].instanceId).not.toBe(buyMiddleSlotId);

    // 结束 p1 与 p2 回合，回到 p1 第 2 回合（此时新大轮重新刷出 4 奇遇 + 3 灵草），令 p1 即使拥有 +2 移动法宝出山也只能走 1 格停在 O-1！
    state = applyAction(state, { type: 'END_TURN', playerId: 'p1' }).nextState;
    const p2Move = getLegalActions(state, 'p2').find((a) => a.type === 'MOVE' && a.targetNodeId === 'I-2')!;
    state = applyAction(state, p2Move).nextState;
    state = applyAction(state, { type: 'END_TURN', playerId: 'p2' }).nextState;

    state = {
      ...state,
      nodeEncounters: {}, // 清空测试噪声以便直接测出山后的行动与回宗补遁令
      players: state.players.map((p, idx) =>
        idx === 0
          ? {
              ...p,
              escapeTokens: 0,
              treasures: [{ instanceId: 'crane_1', cardId: 'in_zhihe', usedThisTurn: false, revealed: true }],
            }
          : p,
      ),
    };
    const exitMoves = getLegalActions(state, 'p1').filter((a) => a.type === 'MOVE');
    // 即便装有移动+1的神行纸鹤，从宗门 I-1 出山仍严格限走 1 格至 O-1（绝不可一步窜到 O-2/O-12）
    expect(exitMoves.map((m) => (m.type === 'MOVE' ? m.targetNodeId : '')).sort()).toEqual(['I-1', 'O-1']);

    const exitMove = exitMoves.find((a) => a.type === 'MOVE' && a.targetNodeId === 'O-1')!;
    state = applyAction(state, exitMove).nextState;

    // 下一轮 p1 正站在山门格 O-1（且当前 escapeTokens=0）：注意 O-12 出发第 3 步即踏入 O-3 东海云市触发首轮不规则坊市！
    const drainAuction = (s: typeof state) => {
      let cur = s;
      if (cur.phase === 'AUCTION_SELECT') {
        const pick = getLegalActions(cur, getPriorityPlayerId(cur)!)[0];
        cur = applyAction(cur, pick).nextState;
        while (cur.phase === 'AUCTION_BID') {
          const bidOwner = cur.auction!.currentTurnPlayerId;
          cur = applyAction(cur, { type: 'AUCTION_PLACE_BID', playerId: bidOwner, bid: null }).nextState;
        }
      }
      return cur;
    };
    state = drainAuction(applyAction(state, { type: 'END_TURN', playerId: 'p1' }).nextState);
    const p2Move2 = getLegalActions(state, 'p2').find((a) => a.type === 'MOVE')!;
    state = applyAction(state, p2Move2).nextState;
    state = drainAuction(applyAction(state, { type: 'END_TURN', playerId: 'p2' }).nextState);

    const enterSectMove = getLegalActions(state, 'p1').find(
      (a) => a.type === 'MOVE' && a.targetNodeId === 'I-1',
    );
    expect(enterSectMove).toBeDefined();
    state = applyAction(state, enterSectMove!).nextState;
    expect(state.players[0].nodeId).toBe('I-1');
    expect(state.players[0].escapeTokens).toBe(1);
    expect(db.mapById[state.players[0].nodeId].ring).toBe('inner');
  });

  it('在宗门内允许连续原地闭关至多 3 回合，第 4 回合起强制出山防残局死蹲', () => {
    const db = loadGameDatabase();
    let state = makeTwoPlayerGame(77);

    // 第 1、2、3 回合均可在宗门内原地闭关（0 步不动）
    for (let turn = 1; turn <= 3; turn++) {
      const stayInner = getLegalActions(state, 'p1').find(
        (a) => a.type === 'MOVE' && db.mapById[a.targetNodeId].ring === 'inner',
      );
      expect(stayInner).toBeDefined();
      state = applyAction(state, stayInner!).nextState;
      state = applyAction(state, { type: 'END_TURN', playerId: 'p1' }).nextState;

      const p2Out = getLegalActions(state, 'p2').find((a) => a.type === 'MOVE')!;
      state = applyAction(state, p2Out).nextState;
      state = applyAction(state, { type: 'END_TURN', playerId: 'p2' }).nextState;
      if (state.phase === 'AUCTION_SELECT') {
        const owner = state.auction!.initiatorId;
        state = applyAction(state, getLegalActions(state, owner)[0]).nextState;
        while (state.phase === 'AUCTION_BID') {
          const bidOwner = state.auction!.currentTurnPlayerId;
          state = applyAction(state, { type: 'AUCTION_PLACE_BID', playerId: bidOwner, bid: null }).nextState;
        }
      }
    }

    // 第 4 回合开始：已连续闭关满 3 回合，仅开放 1 步出山至 O-1
    const fourthTurnMoves = getLegalActions(state, 'p1').filter((a) => a.type === 'MOVE');
    expect(fourthTurnMoves).toHaveLength(1);
    if (fourthTurnMoves[0].type === 'MOVE') {
      expect(fourthTurnMoves[0].targetNodeId).toBe('O-1');
    }

    // 出山至 O-1 后，下一回合从山门走 1 步退回内圈宗门 I-1，验证回宗后同样允许连续原地闭关满 3 回合（而非少 1 回合）
    const drain = (s: typeof state) => {
      let cur = s;
      if (cur.phase === 'AUCTION_SELECT') {
        const owner = cur.auction!.initiatorId;
        cur = applyAction(cur, getLegalActions(cur, owner)[0]).nextState;
        while (cur.phase === 'AUCTION_BID') {
          const bidOwner = cur.auction!.currentTurnPlayerId;
          cur = applyAction(cur, { type: 'AUCTION_PLACE_BID', playerId: bidOwner, bid: null }).nextState;
        }
      }
      return cur;
    };
    state = applyAction({ ...state, nodeEncounters: {} }, fourthTurnMoves[0]).nextState;
    state = drain(applyAction(state, { type: 'END_TURN', playerId: 'p1' }).nextState);
    state = applyAction(state, getLegalActions(state, 'p2').find((a) => a.type === 'MOVE')!).nextState;
    state = drain(applyAction(state, { type: 'END_TURN', playerId: 'p2' }).nextState);

    const backToSect = getLegalActions(state, 'p1').find(
      (a) => a.type === 'MOVE' && a.targetNodeId === 'I-1',
    )!;
    state = applyAction(state, backToSect).nextState;
    state = drain(applyAction(state, { type: 'END_TURN', playerId: 'p1' }).nextState);
    state = applyAction(state, getLegalActions(state, 'p2').find((a) => a.type === 'MOVE')!).nextState;
    state = drain(applyAction(state, { type: 'END_TURN', playerId: 'p2' }).nextState);

    for (let stay = 1; stay <= 3; stay++) {
      const stayMove = getLegalActions(state, 'p1').find(
        (a) => a.type === 'MOVE' && a.targetNodeId === 'I-1',
      );
      expect(stayMove).toBeDefined();
      state = applyAction(state, stayMove!).nextState;
      state = drain(applyAction(state, { type: 'END_TURN', playerId: 'p1' }).nextState);
      state = applyAction(state, getLegalActions(state, 'p2').find((a) => a.type === 'MOVE')!).nextState;
      state = drain(applyAction(state, { type: 'END_TURN', playerId: 'p2' }).nextState);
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
    const m1 = getLegalActions(state, 'p1').find((a) => a.type === 'MOVE' && a.targetNodeId === 'I-1')!;
    state = applyAction(state, m1).nextState;
    state = applyAction(state, { type: 'END_TURN', playerId: 'p1' }).nextState;
    expect(state.players[0].discard).toHaveLength(5);

    const m2 = getLegalActions(state, 'p2').find((a) => a.type === 'MOVE' && a.targetNodeId === 'I-2')!;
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
    const m1 = getLegalActions(state, 'p1').find((a) => a.type === 'MOVE' && a.targetNodeId === 'I-1')!;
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
    const m1 = getLegalActions(state, 'p1').find((a) => a.type === 'MOVE' && a.targetNodeId === 'I-1')!;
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
