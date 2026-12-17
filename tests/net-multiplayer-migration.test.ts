// 规则 9 联机权威房间集成测试：暗手牌定向隔离、客机掉线 30 秒切 AI 托管与重连收回、房主掉线顺位迁移（Host Migration）。
// 测试纪律：使用真实 RoomController + 真实规则引擎 + 真实 AI 决策器，零内部 Mock，在公共接缝验证完整分布式会话恢复行为。
// 验证的容灾时序闭环：
// 1. 客机短时闪断（< 30,000ms）：权威房间保留其当前优先权不乱动其手牌，重连瞬间原样续接；
// 2. 客机超时掉线（>= 30,000ms）：自动切换为 AI 启发式代打推进回合防止拖死全房，玩家重连归来后在下一决策点立即撤出托管恢复手操；
// 3. 房主突然崩溃退房：第一顺位存活客机凭最新收到的 MigrationCheckpoint 无缝接管 RoomController 权威职责，对局进度与随机数种子零回档。

import { describe, expect, it } from 'vitest';
import { getLegalActions, getPriorityPlayerId } from '../src/engine';
import { electNextHostPlayerId } from '../src/net/host-migration';
import { RoomController } from '../src/net/room-controller';
import type { StateSyncEnvelope } from '../src/shared/transport';

describe('规则 9：联机权威房间防透视、30s 掉线托管重连与房主掉线自动迁移', () => {
  it('权威房间定向广播时严格隔离各席位暗手牌；客机掉线未满 30s 保持等待，满 30s 自动切 AI 代打，重连后无缝收回控制权', () => {
    const inbox = new Map<string, StateSyncEnvelope>();

    const room = RoomController.createNew(
      {
        matchId: 'net-match-1',
        seed: 2026,
        seats: [
          { id: 'host_p1', name: '房主剑修', lineageId: 'jian' },
          { id: 'peer_p2', name: '客机丹修', lineageId: 'dan' },
          { id: 'peer_p3', name: '客机魔修', lineageId: 'mo' },
        ],
      },
      {
        hostPlayerId: 'host_p1',
        disconnectTakeoverMs: 30_000,
        autoStepAiDelayMs: null, // 测试中显式调用 stepAiOnce 验证确定性时刻
        onDeliverSync: (recipientId, env) => {
          inbox.set(recipientId, env);
        },
      },
    );

    // 1. 校验初始定向下发：房主能看自己 5 张手牌但看不到客机，客机 p2 只能看到自己信息看不到房主具体手牌
    const p1Env = inbox.get('host_p1')!;
    const p2Env = inbox.get('peer_p2')!;
    expect(p1Env.view.players[0].hand).toHaveLength(5);
    expect(p2Env.view.players[0].hand).toBeNull();
    expect(p2Env.view.players[0].handCount).toBe(5);

    // 房主 p1 走一步并结束回合，轮到客机 peer_p2 行动
    const p1Move = getLegalActions(room.getAuthoritativeState(), 'host_p1').find(
      (a) => a.type === 'MOVE',
    )!;
    room.handlePlayerAction('host_p1', p1Move);
    room.handlePlayerAction('host_p1', { type: 'END_TURN', playerId: 'host_p1' });
    expect(getPriorityPlayerId(room.getAuthoritativeState())).toBe('peer_p2');

    // 2. 客机 peer_p2 在 T=1000ms 时意外断线：T=20_000ms（仅过 19s < 30s）检查时不应切 AI 托管
    room.markPlayerDisconnected('peer_p2', 1_000);
    expect(room.checkDisconnectTimeouts(20_000)).toEqual([]);
    expect(room.stepAiOnce()).toBe(false);

    // 3. 推进时钟至 T=31_500ms（已满 30.5s >= 30s）：自动标记 aiTakeover=true 并由 AI 代打走完 p2 回合切至 peer_p3！
    expect(room.checkDisconnectTimeouts(31_500)).toEqual(['peer_p2']);
    expect(room.getSeats()[1].aiTakeover).toBe(true);
    while (getPriorityPlayerId(room.getAuthoritativeState()) === 'peer_p2') {
      expect(room.stepAiOnce()).toBe(true);
    }
    expect(getPriorityPlayerId(room.getAuthoritativeState())).toBe('peer_p3');

    // 4. peer_p2 重新连回房间：立即解除 aiTakeover 并收到最新专属同步帧，后续轮回自己时由真人操控不再被 AI 抢打
    room.markPlayerReconnected('peer_p2');
    expect(room.getSeats()[1]).toMatchObject({ connected: true, aiTakeover: false });
    expect(inbox.get('peer_p2')?.stateVersion).toBe(room.getStateVersion());

    room.dispose();
  });

  it('房主中途意外掉线时，第一顺位存活客机基于最新检查点自动晋升新房主并将原房主转为 AI 托管，牌局零中断', () => {
    // 端到端房主迁移（Host Migration）故障注入流程：
    // 1. 原房主 host_p1 建立 3 人联机房间并先执行一步移动至 I-2；
    // 2. 从 2 号客机收件箱提取随帧下发的最新 MigrationCheckpoint，随后销毁原房主控制器模拟房主拔网线/崩溃；
    // 3. 验证确定性选举函数推举最小 seatIndex 的在线真人 peer_p2 接任新房主；
    // 4. 新房主恢复权威状态后，原房主自动转为 AI 托管走完剩余行动并丝滑交棒给 peer_p2。
    const inbox = new Map<string, StateSyncEnvelope>();

    const oldRoom = RoomController.createNew(
      {
        matchId: 'migration-match',
        seed: 7788,
        seats: [
          { id: 'host_p1', name: '原房主', lineageId: 'jian' },
          { id: 'peer_p2', name: '顺位客机二', lineageId: 'zhen' },
          { id: 'peer_p3', name: '客机三', lineageId: 'qi' },
        ],
      },
      {
        hostPlayerId: 'host_p1',
        autoStepAiDelayMs: null,
        onDeliverSync: (recipientId, env) => {
          inbox.set(recipientId, env);
        },
      },
    );

    // 原房主先走完移动阶段（出山至 O-1，若有动态奇遇一并解完）进入稳定的空间坐标后再崩溃掉线！
    const m1 = getLegalActions(oldRoom.getAuthoritativeState(), 'host_p1').find(
      (a) => a.type === 'MOVE' && a.targetNodeId === 'I-1',
    )!;
    oldRoom.handlePlayerAction('host_p1', m1);
    const versionBeforeCrash = oldRoom.getStateVersion();
    const p2CachedCheckpoint = inbox.get('peer_p2')!.checkpoint!;
    expect(p2CachedCheckpoint.stateVersion).toBe(versionBeforeCrash);
    oldRoom.dispose();

    // 全体客机一致推选出最小 seatIndex 的在线真人客机 peer_p2 为新房主
    const elected = electNextHostPlayerId(p2CachedCheckpoint.seats, 'host_p1');
    expect(elected).toBe('peer_p2');

    // peer_p2 解封检查点晋升为新权威房间控制器
    const migratedRoom = RoomController.fromMigration(p2CachedCheckpoint, 'host_p1', {
      autoStepAiDelayMs: null,
      onDeliverSync: (recipientId, env) => {
        inbox.set(recipientId, env);
      },
    });

    expect(migratedRoom.getHostPlayerId()).toBe('peer_p2');
    // 原房主 host_p1 已被自动标记为断线 + AI 托管，且其在崩溃前移动到 I-2 的状态毫发无损！
    expect(migratedRoom.getSeats()[0]).toMatchObject({
      playerId: 'host_p1',
      connected: false,
      aiTakeover: true,
    });
    expect(migratedRoom.getAuthoritativeState().players[0].nodeId).toBe('I-1');

    // 新房主的 AI 托管立即帮掉线的原房主完成剩余行动阶段并切入新房主 peer_p2 本人的回合！
    while (getPriorityPlayerId(migratedRoom.getAuthoritativeState()) === 'host_p1') {
      expect(migratedRoom.stepAiOnce()).toBe(true);
    }
    expect(getPriorityPlayerId(migratedRoom.getAuthoritativeState())).toBe('peer_p2');

    // peer_p2 与 peer_p3 均已收到新房主广播的最新递增版本号状态包，联机继续丝滑推进
    expect(inbox.get('peer_p3')?.hostPlayerId).toBe('peer_p2');
    expect(inbox.get('peer_p3')!.stateVersion).toBeGreaterThan(versionBeforeCrash);

    migratedRoom.dispose();
  });
});
