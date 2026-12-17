// 规则 9（暗手牌与未翻牌库防透视零泄漏断言）与规则 10（Save/Load 确定性存档快照往返验证）公共接缝测试。
// 安全测试设计意图：
// - 不只检查对象顶层字段是否为 null，而是直接对下发给客机的整包 JSON.stringify 字符串做子串穷举扫描，
//   确保任何嵌套角落都不会意外夹带其他玩家暗手牌或任何未翻抽牌堆（含本人抽牌堆顺序）的 instanceId；
// - 存档测试验证 Mulberry32 的 rngState 随快照完整落地，读档后重演动作产出的 2D6 点数与洗牌顺序 100% 恒等。
// 覆盖的两类高频作弊攻击面：
// 1. 被动抓包透视攻击：拦截 WebSocket / SDR 下行 JSON 企图偷看对手手牌有什么反应卡（如是否握有《护体剑盾》）或自己牌库顶下一张是什么；
// 2. 事件流侧信道泄漏：对手抽牌时广播的 CARDS_DRAWN 事件在发往旁观者前必须由 projectEventsForViewer 抹除具体卡牌列表，仅保留抽牌张数。

import { describe, expect, it } from 'vitest';
import {
  applyAction,
  createGame,
  deserializeState,
  getLegalActions,
  projectEventsForViewer,
  projectPlayerView,
  serializeState,
} from '../src/engine';

describe('规则 9：projectPlayerView 暗手牌与未翻牌库防客机抓包透视', () => {
  it('任何观察者的 PlayerView 序列化载荷中绝对不包含他人手牌 ID 与任何未翻牌堆卡牌实例 ID', () => {
    let state = createGame({
      matchId: 'test-anti-cheat',
      seed: 909,
      seats: [
        { id: 'p1', name: '玩家一', lineageId: 'jian' },
        { id: 'p2', name: '玩家二', lineageId: 'zhen' },
        { id: 'p3', name: '玩家三', lineageId: 'mo' },
        { id: 'p4', name: '玩家四', lineageId: 'qi' },
      ],
    });

    // p1 完成首回合行动并结束，触发 p2 回合初抽满 5 张暗手牌（并产出含 p2 暗牌的权威 CARDS_DRAWN 事件）
    const m1 = getLegalActions(state, 'p1').find((a) => a.type === 'MOVE' && a.targetNodeId === 'I-2')!;
    state = applyAction(state, m1).nextState;
    const endRes = applyAction(state, { type: 'END_TURN', playerId: 'p1' });
    state = endRes.nextState;

    expect(state.players[1].hand).toHaveLength(5);

    // 以 p1 视角投影状态与事件流
    const p1View = projectPlayerView(state, 'p1', 12);
    const p1ViewJson = JSON.stringify(p1View);

    expect(p1View.players[1].hand).toBeNull();
    expect(p1View.players[1].handCount).toBe(5);
    expect(p1View.players[1].deckCardCounts).toBeNull();

    // 收集所有绝对不该出现在 p1 网络同步包中的机密卡牌实例 ID：
    // 包含对手 p2 已抽到手中的 5 张暗手牌、全体修士尚未翻开的个人抽牌堆，以及三大中央暗牌堆（内圈/外圈/坊市）。
    const secretInstanceIds: string[] = [
      ...state.players[1].hand.map((c) => c.instanceId),
      ...state.players[2].deck.map((c) => c.instanceId),
      ...state.players[3].deck.map((c) => c.instanceId),
      ...state.players[0].deck.map((c) => c.instanceId), // 连本人未翻抽牌堆的具体顺序实例也不暴露
      ...state.innerDeck.map((c) => c.instanceId),
      ...state.outerDeck.map((c) => c.instanceId),
      ...state.auctionDeck.map((c) => c.instanceId),
    ];

    for (const secretId of secretInstanceIds) {
      expect(p1ViewJson.includes(secretId)).toBe(false);
    }

    // 对比校验两份事件流投影：对手 p1 只允许知晓“p2 抽了 5 张牌”，而当事人 p2 本人必须能拿到全部 5 张具体 cardId 渲染手牌扇区
    const eventsForP1 = projectEventsForViewer(endRes.events, 'p1');
    const p2DrawForP1 = eventsForP1.find((e) => e.type === 'CARDS_DRAWN' && e.playerId === 'p2');
    expect(p2DrawForP1).toBeDefined();
    if (p2DrawForP1?.type === 'CARDS_DRAWN') {
      expect(p2DrawForP1.count).toBe(5);
      expect(p2DrawForP1.cardIds).toEqual([]);
    }

    const eventsForP2 = projectEventsForViewer(endRes.events, 'p2');
    // 当事人视角完整性验证：本人新抽上来的 5 张卡牌 ID 不得被误删
    const p2DrawForP2 = eventsForP2.find((e) => e.type === 'CARDS_DRAWN' && e.playerId === 'p2');
    if (p2DrawForP2?.type === 'CARDS_DRAWN') {
      expect(p2DrawForP2.cardIds).toHaveLength(5);
    }
  });
});

describe('规则 10：Save / Load 存档快照往返无损与防刷骰确定性', () => {
  it('序列化与反序列化后，继续执行相同动作产出的状态与 2D6 随机序列 100% 一致', () => {
    // 构造跨回合外圈探险存档切面：检验恢复快照后不仅静态属性相等，后续连续 4 步 RNG 演进亦无丝毫分叉
    let original = createGame({
      matchId: 'test-save-load',
      seed: 1024,
      seats: [
        { id: 'p1', name: '剑修', lineageId: 'jian' },
        { id: 'p2', name: '体修', lineageId: 'ti' },
      ],
    });

    // 推进到外圈奇遇前保存快照
    const m1 = getLegalActions(original, 'p1').find(
      (a) => a.type === 'MOVE' && a.targetNodeId === 'O-1',
    )!;
    original = applyAction(original, m1).nextState;

    const snapshot = serializeState(original);
    let restored = deserializeState(snapshot);
    // 校验深度值相等：反序列化产出的对象树须与落盘前原状态在所有嵌套数组与标量上 100% 一致
    expect(restored).toEqual(original);

    // 在原状态与读档恢复状态上同步连续执行 4 步（包含含 2D6 掷骰的奇遇选项或后续洗牌抽牌）
    for (let step = 0; step < 4; step++) {
      const pid = original.players[original.activePlayerIndex].id;
      const legalOrig = getLegalActions(original, pid);
      const legalRest = getLegalActions(restored, pid);
      expect(legalRest).toEqual(legalOrig);

      const chosen = legalOrig[legalOrig.length - 1];
      const r1 = applyAction(original, chosen);
      const r2 = applyAction(restored, chosen);

      expect(r2.events).toEqual(r1.events);
      expect(r2.nextState).toEqual(r1.nextState);
      original = r1.nextState;
      restored = r2.nextState;
    }
  });
});
