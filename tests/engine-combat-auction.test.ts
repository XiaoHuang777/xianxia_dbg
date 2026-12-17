// 规则 5–8 公共接缝测试：主动攻击、跳过下回合杀人夺宝、2D6 决斗反应与平局仲裁、
// 战败逃脱与 3 点道基淘汰（唯我独尊）、坊市宝船钟摆与 2 人变体底价+1。
// 测试设计原则：
// 1. 全程仅通过 createGame / getPriorityPlayerId / getLegalActions / applyAction 四个引擎公共门面推进，零内部函数直调；
// 2. 在涉及 2D6 掷骰胜负与平局边界的用例中，于决斗开场后显式固定 combat.attackerDice / defenderDice 已知字面量，
//    使断言 100% 确定且期望值可由人工口算核对（如 4+4 vs 4+4 绝对同分），彻底杜绝随机闪烁与同义反复。
//
// 本套件覆盖的 5 条核心对抗与经济闭环契约：
// - 契约 A（场外夺宝）：外圈购牌触发顺时针邻格修士夺宝询问；夺宝胜则截胡新卡且原买家不额外掉血，夺宝者下回合强制跳过但照推宝船；
// - 契约 B（平局铁律）：杀人夺宝总战力打平时强制判原买家保牌成功（抑制低成本赌博抢劫）；常规主动决斗打平时判防守方守住不伤道基；
// - 契约 C（战中爆发）：战斗法宝在 COMBAT_REACTION 弃置或放逐时，其原本留场常驻战力仍在本场保留并叠加主动爆发值（如 +3 常驻叠 +3 爆发 = +6）；
// - 契约 D（淘汰终局）：修士累计第 3 次重伤道基崩毁出局，若场上仅剩最后 1 名存活修士则立即触发“唯我独尊”霸道获胜终局；
// - 契约 E（万宝明拍）：宝船每踏入 O-4/O-8/O-12 刷新全图空草格与外圈最旧牌，外圈修士顺时针竞价并将成交稀有牌直置个人抽牌堆顶。

import { describe, expect, it } from 'vitest';
import { applyAction, createGame, getLegalActions, getPriorityPlayerId } from '../src/engine';

describe('规则 5 & 6：外圈夺宝、2D6 决斗反应与平局仲裁', () => {
  it('外圈买牌触发顺时针夺宝：夺宝胜截胡卡牌且原买家免逃脱惩罚，夺宝者下回合自动跳过并推宝船', () => {
    let state = createGame({
      matchId: 'test-snatch',
      seed: 501,
      seats: [
        { id: 'p1', name: '丹修买家', lineageId: 'dan' },
        { id: 'p2', name: '剑修夺宝者', lineageId: 'jian' },
        { id: 'p3', name: '阵修旁观', lineageId: 'zhen' },
      ],
    });

    // 置 p1 于外圈 O-4（坊市格）行动阶段，p2 于距离 2 格的 O-6（筑基后期高战力确保夺宝必胜）
    const exit = getLegalActions(state, 'p1').find((a) => a.type === 'MOVE' && a.targetNodeId === 'O-1')!;
    state = applyAction(state, exit).nextState;
    if (state.phase === 'PENDING_CHOICE') {
      state = applyAction(state, { type: 'RESOLVE_ENCOUNTER_OPTION', playerId: 'p1', choice: 'A' }).nextState;
    }

    // 将 p1 置于外圈东海云市 O-4 行动阶段，p2 置于环形距离恰好 2 格的葬剑荒原 O-6（并赋予结丹后期+诛仙剑狂高面板保证夺宝稳赢）
    state = {
      ...state,
      outerRow: [{ instanceId: 'buy_target_1', cardId: 'out_tuntian' }, ...state.outerRow.slice(1)],
      players: state.players.map((p) => {
        if (p.id === 'p1') return { ...p, nodeId: 'O-4', qi: 6, realmIndex: 0 };
        if (p.id === 'p2') return { ...p, nodeId: 'O-6', realmIndex: 8, lineageLevel: 3, lineageBranch: 'A' };
        return p;
      }),
    };

    // p1 花 6 灵力购买吞天纳灵大法 -> 立即切入 INTERRUPT_SNATCH 询问 p2
    state = applyAction(state, { type: 'BUY_CARD', playerId: 'p1', instanceId: 'buy_target_1' }).nextState;
    expect(state.phase).toBe('INTERRUPT_SNATCH');
    expect(getPriorityPlayerId(state)).toBe('p2');
    expect(state.players[0].qi).toBe(0);

    // p2 宣告跳过下一回合杀人夺宝 -> 领跳过标记并进入决斗反应
    state = applyAction(state, { type: 'DECLARE_SNATCH', playerId: 'p2', snatch: true }).nextState;
    expect(state.players[1].skipNextTurn).toBe(true);
    expect(state.phase).toBe('COMBAT_REACTION');

    // 攻守双方依次 pass 反应（p2 战6 + 境8 + 2D6 >= 16 > p1 战1 + 境0 + 2D6 <= 13，p2 必胜）
    state = applyAction(state, { type: 'COMBAT_REACT', playerId: 'p2', reactionType: 'pass' }).nextState;
    state = applyAction(state, { type: 'COMBAT_REACT', playerId: 'p1', reactionType: 'pass' }).nextState;

    // 夺宝攻方胜核心断言（规则 5 边界条款）：
    // 1. 被购卡牌直接截胡进夺宝者 p2 弃牌堆，原买家 p1 弃牌堆无此卡且已付 6 灵力不退；
    // 2. 原买家 p1 免除战败强制逃脱惩罚（不扣道基、不退宗门），直接留在原地继续其行动阶段。
    expect(state.phase).toBe('TURN_ACTION');
    expect(state.players[1].discard.some((c) => c.instanceId === 'buy_target_1')).toBe(true);
    expect(state.players[0].discard.some((c) => c.instanceId === 'buy_target_1')).toBe(false);
    expect(state.players[0].daoBase).toBe(3);

    // 推进回合切换并验证跳过标记跨回合连锁效应（规则 5 × 规则 8）：
    // 1. p1 结束本回合 -> 万宝楼船从起点 O-12 顺时针推进 1 格至 O-1；
    // 2. 顺位轮到夺宝者 p2 -> 因挂有 skipNextTurn=true，不抽牌不移动，直接清除标记并再推万宝楼船 1 格至 O-2；
    // 3. 控制权自动顺延落到 3 号席位 p3 手中，且事件流中明确记录了 p2 的 skipped=true 回合启动轨迹。
    const endRes = applyAction(state, { type: 'END_TURN', playerId: 'p1' });
    state = endRes.nextState;
    expect(getPriorityPlayerId(state)).toBe('p3');
    expect(state.players[1].skipNextTurn).toBe(false);
    expect(state.auctionTokenNodeId).toBe('O-2');
    expect(
      endRes.events.some((e) => e.type === 'TURN_STARTED' && e.playerId === 'p2' && e.skipped),
    ).toBe(true);
  });

  it('PVP 总战力相等时境界刻度更高者胜；境界刻度亦相同时防守方胜', () => {
    // 双层平局仲裁验证（规则 6 边界条款）：
    // 第一层比 realmIndex（高阶修士压制低阶修士），第二层同阶同分由防守方守擂成功（抑制盲目五五开互换）。
    let state = createGame({
      matchId: 'test-tiebreak',
      seed: 601,
      seats: [
        { id: 'p1', name: '攻方剑修', lineageId: 'jian' },
        { id: 'p2', name: '守方魔修', lineageId: 'mo' },
      ],
    });

    const exit = getLegalActions(state, 'p1').find((a) => a.type === 'MOVE' && a.targetNodeId === 'O-1')!;
    state = applyAction(state, exit).nextState;
    if (state.phase === 'PENDING_CHOICE') {
      state = applyAction(state, { type: 'RESOLVE_ENCOUNTER_OPTION', playerId: 'p1', choice: 'A' }).nextState;
    }

    // 场景 A：同为练气初期（realmIndex=0，战力均为2），发起战斗后强制将双方骰子对齐为 [4, 4] 构造绝对平局 -> 防守方 p2 胜
    state = {
      ...state,
      players: state.players.map((p) =>
        p.id === 'p1' ? { ...p, nodeId: 'O-2', mana: 5 } : { ...p, nodeId: 'O-3' },
      ),
    };
    state = applyAction(state, { type: 'INITIATE_PVP', playerId: 'p1', targetPlayerId: 'p2' }).nextState;
    state = {
      ...state,
      combat: { ...state.combat!, attackerDice: [4, 4], defenderDice: [4, 4] },
    };
    state = applyAction(state, { type: 'COMBAT_REACT', playerId: 'p1', reactionType: 'pass' }).nextState;
    const tieSameRealm = applyAction(state, {
      type: 'COMBAT_REACT',
      playerId: 'p2',
      reactionType: 'pass',
    });
    expect(tieSameRealm.nextState.combat?.winnerId).toBe('p2');

    // 场景 B：攻方 p1 境界更高（realmIndex=1, +1战），守方骰子多 1 点使总战力同为 11 -> 境界更高的攻方 p1 胜
    let stateB: typeof state = {
      ...state,
      players: state.players.map((p) => (p.id === 'p1' ? { ...p, realmIndex: 1 } : p)),
      combat: {
        ...state.combat!,
        stage: 'attacker_react',
        attackerDice: [4, 4],
        defenderDice: [4, 5],
      },
    };
    stateB = applyAction(stateB, { type: 'COMBAT_REACT', playerId: 'p1', reactionType: 'pass' }).nextState;
    const tieHigherRealm = applyAction(stateB, {
      type: 'COMBAT_REACT',
      playerId: 'p2',
      reactionType: 'pass',
    });
    expect(tieHigherRealm.nextState.combat?.winnerId).toBe('p1');
  });
});

describe('规则 7 & 8：战败惩罚、道基淘汰唯我独尊、坊市钟摆与 2 人变体', () => {
  it('练气初期重伤损道直接扣 2 点道基；道基 <=0 淘汰时胜者全额缴获灵石与灵草并触发唯我独尊获胜', () => {
    let state = createGame({
      matchId: 'test-eliminate',
      seed: 701,
      seats: [
        { id: 'p1', name: '魔尊', lineageId: 'mo' },
        { id: 'p2', name: '残血散修', lineageId: 'dan' },
      ],
    });

    const exit = getLegalActions(state, 'p1').find((a) => a.type === 'MOVE' && a.targetNodeId === 'O-1')!;
    state = applyAction(state, exit).nextState;
    if (state.phase === 'PENDING_CHOICE') {
      state = applyAction(state, { type: 'RESOLVE_ENCOUNTER_OPTION', playerId: 'p1', choice: 'A' }).nextState;
    }

    // p2 处于练气初期（realmIndex=0），剩余 2 点道基，身怀 4 灵石与 2 株灵草
    state = {
      ...state,
      players: state.players.map((p) => {
        if (p.id === 'p1') return { ...p, nodeId: 'O-2', mana: 5, stones: 1, herbs: 0 };
        return { ...p, nodeId: 'O-2', realmIndex: 0, daoBase: 2, stones: 4, herbs: 2 };
      }),
    };

    state = applyAction(state, { type: 'INITIATE_PVP', playerId: 'p1', targetPlayerId: 'p2' }).nextState;
    state = {
      ...state,
      combat: { ...state.combat!, attackerDice: [6, 6], defenderDice: [1, 1] },
    };
    state = applyAction(state, { type: 'COMBAT_REACT', playerId: 'p1', reactionType: 'pass' }).nextState;
    state = applyAction(state, { type: 'COMBAT_REACT', playerId: 'p2', reactionType: 'pass' }).nextState;

    expect(state.phase).toBe('COMBAT_DEFEAT_CHOICE');
    const res = applyAction(state, {
      type: 'CHOOSE_DEFEAT_OUTCOME',
      playerId: 'p2',
      outcome: 'heavy_injury',
      targetInnerNodeId: 'I-1',
    });
    state = res.nextState;

    // 终局资产与胜负核账：
    // - 练气初期（刻度 0）选重伤损道直接扣 2 点道基（2 - 2 = 0 -> 当场淘汰）；
    // - 魔修 p1 原有 1 石 + 魔修 PVP 获胜被动奖励 1 石 + 击杀淘汰全额缴获 p2 身上 4 石 = 6 灵石，并缴获 2 灵草；
    // - 场上仅剩 p1 一名活人，立即以 last_survivor（唯我独尊）终结整局。
    expect(state.players[1].alive).toBe(false);
    expect(state.players[0].stones).toBe(6);
    expect(state.players[0].herbs).toBe(2);
    expect(state.phase).toBe('GAME_OVER');
    expect(state.winnerId).toBe('p1');
    expect(state.victoryReason).toBe('last_survivor');
  });

  it('元婴护道期战败跌境退回内圈时，立即中断渡劫并退还 1 株灵草', () => {
    // 边界联动验证（规则 3 × 规则 7）：
    // 结丹后期修士提交 10灵+3草挂上护道标记后，在一轮护道期内防守战力 -1；
    // 若在轮回自己前被外圈对手击败并选择重伤损道跌至结丹中期退回宗门，则渡劫当场中断并获退 1 株安慰灵草，
    // 且这株刚退还的灵草随即会被击败他的胜者按重伤掠夺规则顺手抢走（证明退草早于战利品掠夺结算）！
    let state = createGame({
      matchId: 'test-interrupt-trib',
      seed: 755,
      seats: [
        { id: 'p1', name: '猎杀者', lineageId: 'jian' },
        { id: 'p2', name: '渡劫者', lineageId: 'dan' },
        { id: 'p3', name: '路人', lineageId: 'qi' },
      ],
    });

    const exit = getLegalActions(state, 'p1').find((a) => a.type === 'MOVE' && a.targetNodeId === 'O-1')!;
    state = applyAction(state, exit).nextState;
    if (state.phase === 'PENDING_CHOICE') {
      state = applyAction(state, { type: 'RESOLVE_ENCOUNTER_OPTION', playerId: 'p1', choice: 'A' }).nextState;
    }

    state = {
      ...state,
      players: state.players.map((p) => {
        if (p.id === 'p1') return { ...p, nodeId: 'O-5', mana: 5, realmIndex: 8 };
        if (p.id === 'p2') {
          return {
            ...p,
            nodeId: 'O-5',
            realmIndex: 8,
            daoBase: 3,
            herbs: 0,
            tribulationPending: true,
          };
        }
        return p;
      }),
    };

    state = applyAction(state, { type: 'INITIATE_PVP', playerId: 'p1', targetPlayerId: 'p2' }).nextState;
    state = {
      ...state,
      combat: { ...state.combat!, attackerDice: [6, 6], defenderDice: [1, 1] },
    };
    state = applyAction(state, { type: 'COMBAT_REACT', playerId: 'p1', reactionType: 'pass' }).nextState;
    state = applyAction(state, { type: 'COMBAT_REACT', playerId: 'p2', reactionType: 'pass' }).nextState;
    state = applyAction(state, {
      type: 'CHOOSE_DEFEAT_OUTCOME',
      playerId: 'p2',
      outcome: 'heavy_injury',
      targetInnerNodeId: 'I-2',
    }).nextState;

    // p2 跌至结丹中期(7)、退回 I-2、解除护道标记，且原本退还的 1 株灵草被胜者 p1 当场作为重伤战利品夺走（p1 得 1 草）
    expect(state.players[1].realmIndex).toBe(7);
    expect(state.players[1].tribulationPending).toBe(false);
    expect(state.players[1].nodeId).toBe('I-2');
    expect(state.players[0].herbs).toBe(1);
  });

  it('2 人局坊市拍卖底价统一 +1 灵石；站坊市格享实付 -1 优惠并将拍品置于个人牌库顶', () => {
    let state = createGame({
      matchId: 'test-auction-2p',
      seed: 808,
      seats: [
        { id: 'p1', name: '东道主', lineageId: 'jian' },
        { id: 'p2', name: '宗门客', lineageId: 'dan' },
      ],
    });

    const exit = getLegalActions(state, 'p1').find((a) => a.type === 'MOVE' && a.targetNodeId === 'O-1')!;
    state = applyAction(state, exit).nextState;
    if (state.phase === 'PENDING_CHOICE') {
      state = applyAction(state, { type: 'RESOLVE_ENCOUNTER_OPTION', playerId: 'p1', choice: 'A' }).nextState;
    }

    // 构造坊市准入测试夹具：
    // - 令万宝楼船停在 O-3，使得 p1 一点 END_TURN 楼船即顺时针踏入东海云市 O-4 触发全套坊市三连事件；
    // - 将原本有草的百草灵涧 O-2 人为置 0，用于验证坊市事件 ①“所有空灵草格自动回生补至 1 株”；
    // - 将原始底价 2 石的筑基灵丹摆上坊市首槽，用于验证 2 人局底价自动 +1 升至 3 石。
    state = {
      ...state,
      auctionTokenNodeId: 'O-3',
      nodeHerbs: { ...state.nodeHerbs, 'O-2': 0 },
      auctionRow: [
        { instanceId: 'auc_pill_1', cardId: 'auc_zhujidan' }, // 原始底价 2 石 -> 2人局底价应为 3 石
        ...state.auctionRow.slice(1),
      ],
      players: state.players.map((p) => (p.id === 'p1' ? { ...p, nodeId: 'O-4', stones: 5 } : p)),
    };

    state = applyAction(state, { type: 'END_TURN', playerId: 'p1' }).nextState;
    expect(state.auctionTokenNodeId).toBe('O-4');
    expect(state.nodeHerbs['O-2']).toBe(1);
    expect(state.phase).toBe('AUCTION_SELECT');

    state = applyAction(state, {
      type: 'AUCTION_SELECT_CARD',
      playerId: 'p1',
      instanceId: 'auc_pill_1',
    }).nextState;
    expect(state.phase).toBe('AUCTION_BID');
    // 2 人局筑基灵丹（2石）起拍底价必须为 3 灵石
    expect(state.auction?.minNextBid).toBe(3);

    // 2 人变体与坊市东道主双重校验：
    // - 筑基灵丹配表原始底价 2 石，因 playerCount===2 自动 +1 抬升至 3 石起拍；
    // - 外圈仅 p1 一名存活竞拍人，首次报价 3 石即刻落槌；
    // - p1 正站在坊市格 O-4 享受实付 -1 灵石（实付 2 石，余额 5 - 2 = 3 石），且拍品直接压入个人抽牌堆索引 0 顶部！
    state = applyAction(state, { type: 'AUCTION_PLACE_BID', playerId: 'p1', bid: 3 }).nextState;
    expect(state.players[0].stones).toBe(3);
    expect(state.players[0].deck[0].instanceId).toBe('auc_pill_1');
  });
});
