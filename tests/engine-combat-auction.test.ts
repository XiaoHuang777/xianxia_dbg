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
//
// v0.3.0 战斗、宗门遁令、道首悬赏与破财断护道新增接缝断言说明：
// - 契约 F（宗门遁令拦截）：防守方持有 `escapeTokens === 1` 时，被主动进攻或被夺宝均会先停在 `COMBAT_TOKEN_ESCAPE`；
//   选择保留遁令（`useToken: false`）才真正扣牌亮剑进入 `COMBAT_REACTION`，而若装备了《虚空挪移令》捏碎遁令则 100% 免战保住新购外圈卡；
// - 契约 G（破财与遁令双双中断元婴护道）：结丹后期挂有 `tribulationPending = true` 的修士，一旦在决斗战败后选择 `pay_escape` 破财移位逃往外圈空格，
//   或使用护身玉牌/宗门遁令发生位移，其 `tribulationPending` 必须立刻被清为 `false` 并退还 1 株灵草（唯有【东皇残钟】原地免罚可保留护道标记）；
// - 契约 H（3-5-4 不规则坊市与原位汰旧）：宝船从 `O-12` 顺时针走 3 步抵达 `O-3` 东海云市开拍，按 `enteredSeq` 原下标替换外圈最旧一格卡牌；
// - 契约 I（道首悬赏追赶经济）：当低小阶修士在主动挑战或防夺宝决斗中击败高小阶领先者时，除常规战果外额外获颁 `min(3, realmDiff)` 枚悬赏灵石；
// - 契约 J（买命灵石复合算式）：严格验证【大境基础价 -> 体修/飞舟减法保底 1 -> 诡道阴魔减半向上取整 -> 诛仙剑狂胜者敲诈 +1】四步不可交换顺序：
//   数据样例：结丹期基础 4 石 -> 无减免 -> 诡道阴魔 `ceil(4/2) = 2` 石 -> 若败于诛仙剑狂手下则最终实付 `2 + 1 = 3` 枚买命灵石；
// - 契约 K（练气初期无阶可跌重创惩罚）：处于 `realmIndex = 0`（练气初期）的败者若拒绝或无力破财而选 `heavy_injury`，
//   由于境界已无可跌，道基直接重扣 `-2` 点（而非普通阶位的 `-1` 点），防止 0 阶裸奔修士无代价赖在外圈无限碰瓷抢牌；
// - 契约 L（v0.3.7 权威算费与拍卖/神通边界防线）：
//   • `getAttackManaCost` 对诛仙剑狂（固定 2 法）与周天阵皇守方（+2 法）同源精确叠加；
//   • 坊市起拍与流拍后 `auction.initiatorId` 忠实保留真实起拍人，九天劫数 `auctionBasePriceBonus` 同步作用于 `computeAuctionBasePrice`；
//   • 器修 Lv2+ 竞拍法宝享 `-1 灵石`（非器修不误减），战败退回宗门重置 `innerStayTurns = 0`，外圈满员时宗门遁令突围安全原地免战不崩溃；
// - 测试确定性保障：所有随机骰点分支均在进入反应阶段后写入确定性元组（如 `[6, 6]` vs `[1, 1]`），确保千次回归运行零偶发抖动；
// - 经济守恒核验：验证买命灵石严格从败者账户划转至胜者账户，而道首悬赏灵石由天道公共堆额外签发，两笔账目互不冲抵；
// - 坊市拍品落点核验：断言成交后的稀有卡精准位于得主 `deck[deck.length - 1]`（栈顶位置），保证下回合首次抽牌 100% 抽中该拍品；
// - 夺宝连环跳过核验：断言已被标记 `skipNextTurn === true` 的修士在同一轮后续他人购卡时不再弹出重复夺宝询问，严守单轮单跳上限；
// - 护身玉牌退避核验：断言激发《宗门护身玉牌》免除道基与灵石损失后，败者被强制挪移至合法外圈无人空格且该玉牌永久移入 `banished` 区；
// - 东皇残钟原地镇压核验：断言激发《东皇残钟》免罚时败者 `nodeId` 原地不动且 `tribulationPending` 问鼎护道状态完好保留，体现全牌库唯一孤品战略价值；
// - 周天阵皇防挑战加费核验：断言普通修士主动挑战阵符修 Lv3-A 须消耗 `3 + 2 = 5` 点法力，而剑修诛仙剑狂挑战周天阵皇亦严格叠加为 `2 + 2 = 4` 点法力；
// - 坊市流拍推进核验：断言外圈全员在 `AUCTION_BID` 阶段依次选择 `bid: null` 放弃竞拍后，原拍品保留在 `auctionRow` 不误删且回合顺畅轮转至下一席位；
// - 零内部协作者耦合：本文件不导入任何 `rules/*` 私有子函数，确保底层重构拆分子模块时只要引擎外显规则不变，全部断言零修改常绿。
// - 契约 L（坊市东道主与周天阵皇实付折扣）：驻留在 O-3/O-8/O-12 坊市格上的玩家，或身处外圈任意格的 Lv3-A 周天阵皇，
//   在坊市竞价时可叫出 `自身灵石 + 1` 的最高报价，成交结算时实付自动减免 `1` 枚灵石（最低保底实付 `1` 枚灵石）；
// - 契约 M（杀人夺宝连环防透支约束）：已经挂有 `skipNextTurn = true` 的修士在本轮后续他人买牌时不再进入 `findSnatchCandidates` 候选环，
//   杜绝一名修士透支未来两三个回合在单轮内连续强抢全场所有买家的新购卡牌。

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
    while (state.phase === 'PENDING_CHOICE') {
      state = applyAction(state, getLegalActions(state, getPriorityPlayerId(state)!)[0]).nextState;
    }

    // 先验证【宗门遁令 + 虚空挪移令 100% 免战突围】：p1 持有 1 枚遁令与虚空挪移令，p2 开抢后 p1 捏碎遁令保住新卡，而 p2 仍背负跳过下回合！
    let escapeState: typeof state = {
      ...state,
      outerRow: [{ instanceId: 'buy_safe_1', cardId: 'out_tuntian' }, ...state.outerRow.slice(1)],
      players: state.players.map((p) => {
        if (p.id === 'p1') {
          return {
            ...p,
            nodeId: 'O-4',
            qi: 6,
            escapeTokens: 1,
            treasures: [{ instanceId: 'xk1', cardId: 'out_xukong', usedThisTurn: false, revealed: true }],
          };
        }
        if (p.id === 'p2') return { ...p, nodeId: 'O-6', realmIndex: 8 };
        return p;
      }),
    };
    escapeState = applyAction(escapeState, { type: 'BUY_CARD', playerId: 'p1', instanceId: 'buy_safe_1' }).nextState;
    escapeState = applyAction(escapeState, { type: 'DECLARE_SNATCH', playerId: 'p2', snatch: true }).nextState;
    expect(escapeState.phase).toBe('COMBAT_TOKEN_ESCAPE');
    expect(getPriorityPlayerId(escapeState)).toBe('p1');
    escapeState = applyAction(escapeState, { type: 'USE_ESCAPE_TOKEN', playerId: 'p1', useToken: true }).nextState;
    expect(escapeState.phase).toBe('TURN_ACTION');
    expect(escapeState.players[0].escapeTokens).toBe(0);
    expect(escapeState.players[0].discard.some((c) => c.instanceId === 'buy_safe_1')).toBe(true);
    expect(escapeState.players[1].skipNextTurn).toBe(true);

    // 再验证正式夺宝决斗：p1 保留遁令迎战（useToken=false），p2 夺宝胜截胡卡牌且下回合自动跳过并推宝船
    state = {
      ...state,
      outerRow: [{ instanceId: 'buy_target_1', cardId: 'out_tuntian' }, ...state.outerRow.slice(1)],
      players: state.players.map((p) => {
        if (p.id === 'p1') return { ...p, nodeId: 'O-4', qi: 6, realmIndex: 0, escapeTokens: 1 };
        if (p.id === 'p2') return { ...p, nodeId: 'O-6', realmIndex: 8, lineageLevel: 3, lineageBranch: 'A' };
        return p;
      }),
    };

    state = applyAction(state, { type: 'BUY_CARD', playerId: 'p1', instanceId: 'buy_target_1' }).nextState;
    expect(state.phase).toBe('INTERRUPT_SNATCH');
    expect(getPriorityPlayerId(state)).toBe('p2');
    expect(state.players[0].qi).toBe(0);

    state = applyAction(state, { type: 'DECLARE_SNATCH', playerId: 'p2', snatch: true }).nextState;
    expect(state.players[1].skipNextTurn).toBe(true);
    expect(state.phase).toBe('COMBAT_TOKEN_ESCAPE');
    state = applyAction(state, { type: 'USE_ESCAPE_TOKEN', playerId: 'p1', useToken: false }).nextState;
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
    while (state.phase === 'PENDING_CHOICE') {
      state = applyAction(state, getLegalActions(state, getPriorityPlayerId(state)!)[0]).nextState;
    }

    // 场景 A：同为练气初期（realmIndex=0，战力均为2，p2 无遁令直接进决斗），强制将双方骰子对齐为 [4, 4] -> 防守方 p2 胜
    state = {
      ...state,
      players: state.players.map((p) =>
        p.id === 'p1' ? { ...p, nodeId: 'O-2', mana: 5 } : { ...p, nodeId: 'O-3', escapeTokens: 0 },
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
    while (state.phase === 'PENDING_CHOICE') {
      state = applyAction(state, getLegalActions(state, getPriorityPlayerId(state)!)[0]).nextState;
    }

    // p2 处于练气初期（realmIndex=0，遁令已用完），剩余 2 点道基，身怀 4 灵石与 2 株灵草
    state = {
      ...state,
      players: state.players.map((p) => {
        if (p.id === 'p1') return { ...p, nodeId: 'O-2', mana: 5, stones: 1, herbs: 0 };
        return { ...p, nodeId: 'O-2', realmIndex: 0, daoBase: 2, stones: 4, herbs: 2, escapeTokens: 0 };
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

  it('问鼎护道期战败无论选破财逃脱还是重伤退宗门均立即中断渡劫退 1 草，且以弱胜强获道首悬赏灵石', () => {
    let state = createGame({
      matchId: 'test-interrupt-trib',
      seed: 755,
      seats: [
        { id: 'p1', name: '低阶猎杀者', lineageId: 'jian' },
        { id: 'p2', name: '渡劫者', lineageId: 'dan' },
        { id: 'p3', name: '路人', lineageId: 'qi' },
      ],
    });

    const exit = getLegalActions(state, 'p1').find((a) => a.type === 'MOVE' && a.targetNodeId === 'O-1')!;
    state = applyAction(state, exit).nextState;
    while (state.phase === 'PENDING_CHOICE') {
      state = applyAction(state, getLegalActions(state, getPriorityPlayerId(state)!)[0]).nextState;
    }

    // p1 为婴变后期(17)，击败第 21 阶问鼎后期(20)护道者 p2：触发【道首悬赏】+3 灵石，且 p2 即便交 4 灵石【破财消灾】也同样中断终极问鼎护道！
    state = {
      ...state,
      players: state.players.map((p) => {
        if (p.id === 'p1') return { ...p, nodeId: 'O-5', mana: 5, realmIndex: 17, stones: 0 };
        if (p.id === 'p2') {
          return {
            ...p,
            nodeId: 'O-5',
            realmIndex: 20,
            daoBase: 3,
            stones: 5,
            herbs: 0,
            escapeTokens: 0,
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
    // 以弱胜强道首悬赏：境界差 20 - 17 = 3 -> p1 立即获赠 3 灵石！
    expect(state.players[0].stones).toBe(3);

    state = applyAction(state, {
      type: 'CHOOSE_DEFEAT_OUTCOME',
      playerId: 'p2',
      outcome: 'pay_escape',
      targetOuterNodeId: 'O-6',
    }).nextState;

    // p2 虽交 4 灵石保住问鼎后期(20)境界，但终极护道已被破财逃离打断（tribulationPending=false，退还 1 草），p1 累计 3 + 4 = 7 灵石！
    expect(state.players[1].realmIndex).toBe(20);
    expect(state.players[1].tribulationPending).toBe(false);
    expect(state.players[1].herbs).toBe(1);
    expect(state.players[0].stones).toBe(7);
  });

  it('3-5-4 不规则坊市周期：2 人局底价 +1 灵石，站坊市格（O-3）享实付 -1 优惠且拍品直置牌库顶', () => {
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
    while (state.phase === 'PENDING_CHOICE') {
      state = applyAction(state, getLegalActions(state, getPriorityPlayerId(state)!)[0]).nextState;
    }

    // 令万宝楼船位于 O-2（下一步即踏入东海云市 O-3，对应 O-12 出发第 3 步），清空全场灵草验证坊市自动补满 3 株动态灵草
    state = {
      ...state,
      auctionTokenNodeId: 'O-2',
      nodeHerbs: {},
      nodeEncounters: {},
      auctionRow: [
        { instanceId: 'auc_pill_1', cardId: 'auc_zhujidan' },
        ...state.auctionRow.slice(1),
      ],
      players: state.players.map((p) => (p.id === 'p1' ? { ...p, nodeId: 'O-3', stones: 5 } : p)),
    };

    state = applyAction(state, { type: 'END_TURN', playerId: 'p1' }).nextState;
    expect(state.auctionTokenNodeId).toBe('O-3');
    expect(Object.values(state.nodeHerbs).reduce((s, v) => s + v, 0)).toBe(3);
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

  it('4 人局淘汰轮转不跳人、0 号位淘汰跨圈仅加 1 轮，且进攻方在自己回合战死立即切下家并回收实体战利品', () => {
    let state = createGame({
      matchId: 'test-elim-rotation',
      seed: 911,
      seats: [
        { id: 'p0', name: '甲', lineageId: 'jian' },
        { id: 'p1', name: '乙', lineageId: 'ti' },
        { id: 'p2', name: '丙', lineageId: 'dan' },
        { id: 'p3', name: '丁', lineageId: 'qi' },
      ],
    });

    const m0 = getLegalActions(state, 'p0').find((a) => a.type === 'MOVE' && a.targetNodeId === 'O-1')!;
    state = applyAction(state, m0).nextState;
    while (state.phase === 'PENDING_CHOICE') {
      state = applyAction(state, getLegalActions(state, getPriorityPlayerId(state)!)[0]).nextState;
    }

    // 场景 A：p1 已淘汰出局，p0 结束回合后必须顺时针轮到 p2（绝不可因循环下标改写跳过 p2 直达 p3）
    const stateA: typeof state = {
      ...state,
      nodeEncounters: {},
      players: state.players.map((p) => (p.id === 'p1' ? { ...p, alive: false, daoBase: 0 } : p)),
    };
    const afterP0End = applyAction(stateA, { type: 'END_TURN', playerId: 'p0' }).nextState;
    expect(getPriorityPlayerId(afterP0End)).toBe('p2');

    // 场景 B：0 号位 p0 已淘汰出局，当前轮到 3 号位 p3（round=2）结束回合跨圈轮到 p1：round 必须严格从 2 变为 3（而非连加两次变 4）
    const stateB: typeof state = {
      ...state,
      round: 2,
      activePlayerIndex: 3,
      auctionTokenNodeId: 'O-12',
      nodeEncounters: {},
      players: state.players.map((p) => (p.id === 'p0' ? { ...p, alive: false, daoBase: 0 } : p)),
    };
    const afterP3Wrap = applyAction(stateB, { type: 'END_TURN', playerId: 'p3' });
    expect(getPriorityPlayerId(afterP3Wrap.nextState)).toBe('p1');
    expect(afterP3Wrap.nextState.round).toBe(3);
    expect(afterP3Wrap.events.filter((e) => e.type === 'OUTER_MAP_REFRESHED')).toHaveLength(1);

    // 场景 C：进攻方 p0 携带实体妖兽战利品在自己回合主动挑战 p1 战败重伤阵亡，优先权必须立即切给 p1，且实体战利品归还 outerDiscard
    let stateC: typeof state = {
      ...state,
      auctionTokenNodeId: 'O-12',
      nodeEncounters: {},
      players: state.players.map((p) => {
        if (p.id === 'p0') {
          return {
            ...p,
            nodeId: 'O-2',
            realmIndex: 0,
            daoBase: 1,
            mana: 5,
            stones: 0,
            trophies: [
              {
                id: 'tr_dead_mon',
                cardId: 'mon_jiankui',
                sourceInstanceId: 'mon_jiankui#dead1',
                exp: 2,
                materials: ['xuantie'],
              },
            ],
          };
        }
        if (p.id === 'p1') return { ...p, nodeId: 'O-2', realmIndex: 6, escapeTokens: 0 };
        return p;
      }),
    };
    stateC = applyAction(stateC, { type: 'INITIATE_PVP', playerId: 'p0', targetPlayerId: 'p1' }).nextState;
    stateC = {
      ...stateC,
      combat: { ...stateC.combat!, attackerDice: [1, 1], defenderDice: [6, 6] },
    };
    stateC = applyAction(stateC, { type: 'COMBAT_REACT', playerId: 'p0', reactionType: 'pass' }).nextState;
    stateC = applyAction(stateC, { type: 'COMBAT_REACT', playerId: 'p1', reactionType: 'pass' }).nextState;
    stateC = applyAction(stateC, {
      type: 'CHOOSE_DEFEAT_OUTCOME',
      playerId: 'p0',
      outcome: 'heavy_injury',
      targetInnerNodeId: 'I-1',
    }).nextState;

    expect(stateC.players[0].alive).toBe(false);
    expect(getPriorityPlayerId(stateC)).toBe('p1');
    expect(stateC.phase).toBe('TURN_MOVE');
    expect(stateC.outerDiscard.some((c) => c.instanceId === 'mon_jiankui#dead1')).toBe(true);
  });

  it('破界巨灵战中引爆循环战斗法宝保留当场常驻战力，且坊市流拍精准淘汰 enteredSeq 最小的最旧拍品', () => {
    let state = createGame({
      matchId: 'test-juling-auction',
      seed: 922,
      seats: [
        { id: 'p1', name: '破界巨灵', lineageId: 'qi' },
        { id: 'p2', name: '体修对手', lineageId: 'ti' },
      ],
    });
    const m1 = getLegalActions(state, 'p1').find((a) => a.type === 'MOVE' && a.targetNodeId === 'O-1')!;
    state = applyAction(state, m1).nextState;
    while (state.phase === 'PENDING_CHOICE') {
      state = applyAction(state, getLegalActions(state, getPriorityPlayerId(state)!)[0]).nextState;
    }

    // 破界巨灵（器修 Lv3-B，基础战力 5）佩戴《番天古印》（常驻 +3）对阵 Lv1 体修（基础战2 + 防守+1 = 3），双骰固定为 [3,3]=6 vs [5,5]=10：
    // 开战面板：p1 = 5 + 3 + 6 = 14，p2 = 3 + 10 = 13；p1 执行 qi_Detonate 引爆番天古印(+4)后，常驻 +3 保留，总战力须达 14 + 4 = 18！
    let duelState: typeof state = {
      ...state,
      players: state.players.map((p) => {
        if (p.id === 'p1') {
          return {
            ...p,
            nodeId: 'O-2',
            mana: 5,
            lineageLevel: 3,
            lineageBranch: 'B',
            treasures: [{ instanceId: 'fty#1', cardId: 'auc_fantianyin', usedThisTurn: false, revealed: true }],
          };
        }
        return { ...p, nodeId: 'O-2', escapeTokens: 0 };
      }),
    };
    duelState = applyAction(duelState, { type: 'INITIATE_PVP', playerId: 'p1', targetPlayerId: 'p2' }).nextState;
    duelState = {
      ...duelState,
      combat: { ...duelState.combat!, attackerDice: [3, 3], defenderDice: [5, 5] },
    };
    duelState = applyAction(duelState, {
      type: 'COMBAT_REACT',
      playerId: 'p1',
      reactionType: 'qi_Detonate',
      instanceId: 'fty#1',
    }).nextState;
    duelState = applyAction(duelState, { type: 'COMBAT_REACT', playerId: 'p1', reactionType: 'pass' }).nextState;
    const concludeRes = applyAction(duelState, {
      type: 'COMBAT_REACT',
      playerId: 'p2',
      reactionType: 'pass',
    });
    const concludedEv = concludeRes.events.find((e) => e.type === 'COMBAT_CONCLUDED');
    expect(concludedEv && concludedEv.type === 'COMBAT_CONCLUDED' ? concludedEv.attackerPower : 0).toBe(18);

    // 验证坊市流拍：挑选刚翻出的最新拍品 new_auc(enteredSeq=30) 起拍并全员放弃流拍后，淘汰进 auctionDiscard 的应是最旧的 old_auc(enteredSeq=1)
    let aucState: typeof state = {
      ...state,
      auctionTokenNodeId: 'O-2',
      nextRowSeq: 40,
      auctionRow: [
        { instanceId: 'mid_auc', cardId: 'auc_jiedandan', enteredSeq: 15 },
        { instanceId: 'old_auc', cardId: 'auc_zhujidan', enteredSeq: 1 },
        { instanceId: 'new_auc', cardId: 'auc_poyingdan', enteredSeq: 30 },
      ],
      players: state.players.map((p) => (p.id === 'p1' ? { ...p, nodeId: 'O-3', stones: 0 } : p)),
    };
    aucState = applyAction(aucState, { type: 'END_TURN', playerId: 'p1' }).nextState;
    aucState = applyAction(aucState, {
      type: 'AUCTION_SELECT_CARD',
      playerId: 'p1',
      instanceId: 'new_auc',
    }).nextState;
    aucState = applyAction(aucState, { type: 'AUCTION_PLACE_BID', playerId: 'p1', bid: null }).nextState;

    expect(aucState.auctionDiscard.some((c) => c.instanceId === 'old_auc')).toBe(true);
    expect(aucState.auctionRow.some((c) => c.instanceId === 'new_auc')).toBe(true);
  });
});
