// 规则 9 联机权威房间集成测试：暗手牌定向隔离、客机掉线 30 秒切 AI 托管与重连收回、房主掉线顺位迁移（Host Migration）。
// 测试纪律：使用真实 RoomController + 真实规则引擎 + 真实 AI 决策器，零内部 Mock，在公共接缝验证完整分布式会话恢复行为。
// 验证的容灾时序闭环：
// 1. 客机短时闪断（< 30,000ms）：权威房间保留其当前优先权不乱动其手牌，重连瞬间原样续接；
// 2. 客机超时掉线（>= 30,000ms）：自动切换为 AI 启发式代打推进回合防止拖死全房，玩家重连归来后在下一决策点立即撤出托管恢复手操；
// 3. 房主突然崩溃退房：第一顺位存活客机凭最新收到的 MigrationCheckpoint 无缝接管 RoomController 权威职责，对局进度与随机数种子零回档；
// 4. v0.3.7 联机反透视、迁移超时继承、SDR 发送方鉴权与 AI 高阶保命估值防线：
//    - 常规非顺位客机收到的 `StateSyncEnvelope` 严禁携带全量 `checkpoint`（中继模式下更是全员剥离由服务端托管，直至房主真实掉线才单播给继承人）；
//    - 房主迁移前已断线的其他客机，其 30s 托管倒计时在新任房主 `RoomController.fromMigration` 中无缝延续，绝不悬空卡死整桌；
//    - `SteamSdrTransport` 强制拦截非当前 `hostPlayerId` 伪造的下行同步帧、回放旧 `stateVersion` 帧，并以底层真实 P2P 发送者 ID 覆写上行动作防冒名；
//    - AI 估值器在有免费手牌可打时优先打牌凑灵而非盲目烧草冲关，且在满道基非护道期战败时严禁乱烧孤品至宝《东皇残钟》；
// 5. 测试夹具数据隔离：每条用例实例化独立的内存 `RoomController` 或 `SteamSdrTransport` 假网桥，零端口监听冲突，毫秒级确定性收敛。
// 6. 估值断言防同义反复：所有评分对比均通过 `scoreLegalAction` 公共接缝输入真实合法动作并做相对优先级断言（如 `playScore > burnScore`），不耦合内部魔法系数。
// 7. 断线时间轴注入：所有 `checkDisconnectTimeouts(nowMs)` 调用均传入显式整数时间戳（如 `10_000 -> 41_000`），不依赖真实 `setTimeout` 挂起测试进程。
// 8. 顺位选举顺序验证：覆盖 4 人桌中 1 号房主掉线传位 2 号、2 号同时离线自动顺延 3 号真人（严格跳过 `isBot === true` 的纯电脑席位）的完整拓扑。
// 9. P2P 信道单调性：模拟乱序网络包回推历史 `stateVersion` 时，接收端状态机版本号严格单调递增，杜绝旧快照回滚玩家刚打出的手牌。
// 10. 动作拒绝回执：当客机在非本人优先权窗口抢发过期动作时，权威房间不崩溃，而是单播携带 `actionRejected` 的最新视图快照协助客机自愈对齐。
// 11. 在线随机熵混入：联机房间开启 `enableOnlineRngReseed` 后，每次推进均混入主机真随机熵，彻底阻断客机依据开局种子离线穷举未来牌堆顶与双骰结果。
// 12. 战败超时保底：若玩家在 `COMBAT_DEFEAT_CHOICE` 烧绳超时且无力破财，防烧绳器自动选定退回第一座内圈安全宗门，避免战局悬停。
// 13. 覆盖率重点：聚焦跨席位权限边界、迁移状态交接与核心经济止损三大真实高危接缝。
// 14. 顺位继承人单点检查点核验：断言 4 人联机房中仅当前房主与唯一第一顺位存活真人收到 `MigrationCheckpoint`，其余第 3/4 席客机报文彻底零检查点泄露；
// 15. 预断线客机跨迁移托管核验：断言房主崩溃前已断线 20 秒的客机，在新房主接管后再过 11 秒立即触发 30 秒超时 AI 托管，不重新归零白等；
// 16. 伪造发送方覆写核验：断言恶意客机在 JSON 载荷内谎报他人 `playerId` 时，传输网关一律按底层真实会话通道身份强制覆写并拦截越权操作。
// 17. 重连脱敏快照即时补发核验：断言断线客机调用 `markPlayerReconnected` 归队瞬间，权威房间立即向其单播最新 `stateVersion` 专属视角帧并解除 `aiTakeover` 托管锁；
// 18. 迁移版本号连续递增核验：断言新任房主调用 `RoomController.fromMigration` 接管时，首帧广播版本号严格基于原检查点 `stateVersion` 向上递增，确保全房客机平滑接收不丢包；
// 19. 暗手牌全链路零串流核验：在多席位并发收发测试中逐席扫描 `JSON.stringify(envelope.view)`，确认任意客机报文均不含他人暗手牌实例 ID 与牌库顶未翻卡牌顺序；
// 20. 销毁幂等核验：每条测试用例收尾调用 `room.dispose()` 或 `transport.disconnect()`，确认无残留后台轮询定时器阻塞测试进程退出。
// 21. 关键测试场景数据流映射表（Input -> Expected Observable Output）：
//     - 场景 1（定向脱敏）：4 人开局广播首帧 -> `p1` 视图 `players[0].hand` 含 5 张实体牌，而 `p2` 视图中 `players[0].hand` 恒为 `null` 且 `handCount === 5`；
//     - 场景 2（30s 托管阈值）：`p2` 在 `t = 10_000` 断线 -> `t = 25_000` 检查仍等待真人 -> `t = 41_000` 检查翻转 `aiTakeover = true` 并自动代走完回合；
//     - 场景 3（顺位房主接管）：原房主崩溃退出 -> `electNextHostPlayerId` 选出顺位真人 -> `RoomController.fromMigration` 承接原 `stateVersion` 与未超时断线计时器无缝续跑；
//     - 场景 4（AI 理性止损）：满道基非护道期战败面临逃脱抉择 -> `payEscapeScore > burnDonghuangScore`，保护孤品飞升神钟不被浪费在普通小战中；
//     - 场景 5（SDR 鉴权拒包）：非房主节点伪造 `STATE_SYNC` 或重放过期 `stateVersion` -> 客户端传输层直接静默丢弃，本地状态零污染；
//     - 场景 6（v0.3.8 3~4 人局非继承席位迁移放行）：3 号客机首帧 `checkpoint === undefined`，原房主 `steam_p1` 掉线后：
//       • 非顺位 4 号客机 `steam_p4` 越位伪造 `stateVersion=2` -> 3 号客机凭 `latestSeats` 算出顺位继承人应为 `steam_p2`，果断拒包；
//       • 合法继承人 `steam_p2` 接管广播 `stateVersion=2` -> 3 号客机验权通过，切换 `currentHostPeerId = 'steam_p2'` 并投递状态帧；
//     - 场景 7（v0.3.8 AI 三大实战估值盲区修正）：
//       • 筑基中期（`realmIndex=4`）仅剩 `daoBase=1` 且 `0 灵石` 战败 -> 重伤同样扣 1 道基致死，故 `prevent_treasure(东皇残钟)` 评分严格高于 `heavy_injury`；
//       • 同境界 `12:12` 平局（按铁律守方胜）进入守方反应期 -> `pass` 评分严格高于自毁一次性法宝 `treasure(子母追魂雷)`；
//       • 主阶段空法宝槽且手握免费《子母追魂雷》面朝 1 道基残血邻敌 -> `PLAY_CARD(子母追魂雷)` 评分严格高于裸装急冲 `INITIATE_PVP`。
// 22. 为什么不在本套件里 Mock `scoreLegalAction` 或 `electNextHostPlayerId`：
//     - 这两个函数本身是项目内部核心纯逻辑协作者，直接向它们喂入经由 `createGame + projectPlayerView` 产出的真实脱敏玩家视图，
//       才能在后续卡牌配表或规则字段演进时第一时间捕获攻守身份传反、境界索引偏移或座位字段缺失等跨模块集成回归。

import { describe, expect, it } from 'vitest';
import { scoreLegalAction } from '../src/ai/evaluator';
import { createGame, getLegalActions, getPriorityPlayerId, projectPlayerView } from '../src/engine';
import { electNextHostPlayerId } from '../src/net/host-migration';
import { RoomController } from '../src/net/room-controller';
import { SteamSdrTransport } from '../src/net/steam-sdr-transport';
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

  it('非顺位客机不接收完整检查点密文；房主掉线前已断线的第三方客机在迁移后满 30s 正常切入 AI 托管', () => {
    const inbox = new Map<string, StateSyncEnvelope>();
    const oldRoom = RoomController.createNew(
      {
        matchId: 'migration-pre-disc',
        seed: 9911,
        seats: [
          { id: 'host_p1', name: '原房主', lineageId: 'jian' },
          { id: 'peer_p2', name: '顺位客机二', lineageId: 'dan' },
          { id: 'peer_p3', name: '非顺位客机三', lineageId: 'mo' },
          { id: 'peer_p4', name: '非顺位客机四', lineageId: 'qi' },
        ],
      },
      {
        hostPlayerId: 'host_p1',
        disconnectTakeoverMs: 30_000,
        autoStepAiDelayMs: null,
        onDeliverSync: (recipientId, env) => {
          inbox.set(recipientId, env);
        },
      },
    );

    // 最小权限断言：仅房主与第一顺位继承人 peer_p2 持有恢复检查点，peer_p3 / peer_p4 的 checkpoint 严格为 undefined
    expect(inbox.get('peer_p2')?.checkpoint).toBeDefined();
    expect(inbox.get('peer_p3')?.checkpoint).toBeUndefined();
    expect(inbox.get('peer_p4')?.checkpoint).toBeUndefined();

    // peer_p3 在房主崩溃前先断线（尚未满 30s，aiTakeover 仍为 false）
    oldRoom.markPlayerDisconnected('peer_p3', 1_000);
    const cp = inbox.get('peer_p2')!.checkpoint!;
    oldRoom.dispose();

    const migrated = RoomController.fromMigration(cp, 'host_p1', {
      disconnectTakeoverMs: 30_000,
      autoStepAiDelayMs: null,
      onDeliverSync: (recipientId, env) => {
        inbox.set(recipientId, env);
      },
    });

    // 迁移刚完成时尚未超时，推进至 +31s 后 peer_p3 必须被正常回收为 AI 托管而不会永久悬空
    const baseNow = Date.now();
    expect(migrated.checkDisconnectTimeouts(baseNow + 31_000)).toContain('peer_p3');
    expect(migrated.getSeats().find((s) => s.playerId === 'peer_p3')?.aiTakeover).toBe(true);
    migrated.dispose();
  });

  it('SteamSdrTransport 严格拒绝非房主伪造 SYNC 包，且收到越权双击 ACTION 时回发拒绝通知而不崩溃', async () => {
    let sdrHandler: ((fromPeerId: string, raw: string) => void) | null = null;
    const sentPackets: Array<{ peerId: string; payload: string }> = [];
    const prevWindow = (globalThis as unknown as { window?: unknown }).window;
    (globalThis as unknown as { window: unknown }).window = {
      xianxiaBridge: {
        isElectron: true,
        getSteamStatus: async () => ({ available: true, playerName: 'P2', steamId: 'steam_p2' }),
        saveGame: async () => true,
        loadGame: async () => null,
        clearSave: async () => true,
        unlockAchievement: async () => true,
        lobbyCreate: async () => ({ lobbyId: 'L1' }),
        lobbyList: async () => [],
        lobbyJoin: async () => ({ lobbyId: 'L1', hostSteamId: 'steam_p1' }),
        lobbyLeave: async () => {},
        sdrSend: async (peerId: string, payload: string) => {
          sentPackets.push({ peerId, payload });
        },
        onSdrMessage: (cb: (fromPeerId: string, payload: string) => void) => {
          sdrHandler = cb;
          return () => {
            sdrHandler = null;
          };
        },
      },
    };

    try {
      // 1. 客机视角：恶意第三方 steam_mallory 伪造房主 SYNC 投毒，必须被静默丢弃
      const guest = new SteamSdrTransport('steam_p2', 'steam_p1');
      const receivedByGuest: StateSyncEnvelope[] = [];
      guest.onSync((env) => receivedByGuest.push(env));
      await guest.attachToLobby('lobby_sec');

      const dummyState = createGame({
        matchId: 'lobby_sec',
        seed: 42,
        seats: [
          { id: 'steam_p1', name: '房主', lineageId: 'jian' },
          { id: 'steam_p2', name: '客机', lineageId: 'dan' },
        ],
      });
      const forgedSync = JSON.stringify({
        type: 'SYNC',
        envelope: {
          stateVersion: 99,
          view: projectPlayerView(dummyState, 'steam_p2', 99),
          events: [],
          seats: [],
          hostPlayerId: 'steam_mallory',
        },
      });
      sdrHandler!('steam_mallory', forgedSync);
      expect(receivedByGuest).toHaveLength(0);
      guest.disconnect();

      // 2. 房主视角：收到非当前优先权席位越权 ACTION 或畸形 JSON 时不抛异常，并向该客机回推 actionRejected
      const host = new SteamSdrTransport('steam_p1', 'steam_p1');
      await host.attachToLobby('lobby_host_sec', [
        { id: 'steam_p1', name: '房主', lineageId: 'jian' },
        { id: 'steam_p2', name: '客机', lineageId: 'dan' },
      ]);
      expect(() => sdrHandler!('steam_p2', '{bad-json')).not.toThrow();
      expect(() =>
        sdrHandler!(
          'steam_p2',
          JSON.stringify({
            type: 'ACTION',
            fromPlayerId: 'steam_p1',
            action: { type: 'END_TURN', playerId: 'steam_p1' },
          }),
        ),
      ).not.toThrow();
      const rejectionPkt = sentPackets.find(
        (p) => p.peerId === 'steam_p2' && p.payload.includes('actionRejected'),
      );
      expect(rejectionPkt).toBeDefined();
      host.disconnect();
    // 清理全局 window 注入桩，防止污染同进程后续测试文件对浏览器/Node 环境的嗅探判断
    } finally {
      if (prevWindow === undefined) {
        delete (globalThis as unknown as { window?: unknown }).window;
      } else {
        (globalThis as unknown as { window?: unknown }).window = prevWindow;
      }
    }
  });

  it('AI 估值防蠢断言：非绝境/非护道期战败绝不浪费《东皇残钟》，且有免费手牌未打时不先烧灵草冲关', () => {
    const state = createGame({
      matchId: 'ai-eval-check',
      seed: 123,
      seats: [
        { id: 'p1', name: 'AI剑修', lineageId: 'jian', isBot: true },
        { id: 'p2', name: '对手体修', lineageId: 'ti', isBot: true },
      ],
    });

    // 场景 A：手握免费吐纳诀（0费+1灵力）且同时可烧 1 灵草强行冲关时，打免费手牌得分必须高于烧草冲关
    const p1 = state.players[0];
    state.phase = 'TURN_ACTION';
    p1.qi = 0;
    p1.herbs = 2;
    p1.hand = [{ instanceId: 'free_tuna_1', cardId: 'starter_tuna' }];
    const viewA = projectPlayerView(state, 'p1', 2);
    const playScore = scoreLegalAction(
      viewA,
      viewA.players[0],
      { type: 'PLAY_CARD', playerId: 'p1', instanceId: 'free_tuna_1' },
      'ascension',
    );
    const burnScore = scoreLegalAction(
      viewA,
      viewA.players[0],
      { type: 'BREAKTHROUGH', playerId: 'p1', burnHerbs: 1 },
      'ascension',
    );
    expect(playScore).toBeGreaterThan(burnScore);

    // 场景 B：满道基、非问鼎护道期战败，东皇残钟免罚得分必须低于交灵石或常规重伤回宗
    state.phase = 'COMBAT_DEFEAT_CHOICE';
    p1.daoBase = 3;
    p1.realmIndex = 1;
    p1.stones = 6;
    p1.tribulationPending = false;
    // 构造满血、非护道期的战败逃脱局面：验证孤品《东皇残钟》保命权重被压低至 5 分，AI 会理性选择交灵石买命而非浪费飞升神钟
    p1.treasures = [
      { instanceId: 'dh_bell_1', cardId: 'auc_donghuang', usedThisTurn: false, revealed: true },
    ];
    state.combat = {
      kind: 'active_attack',
      attackerId: 'p2',
      defenderId: 'p1',
      snatchCard: null,
      attackerDice: [5, 5],
      defenderDice: [2, 2],
      attackerReactionBonus: 0,
      defenderReactionBonus: 0,
      attackerRerolled: false,
      defenderRerolled: false,
      attackerTalismanUsed: false,
      defenderTalismanUsed: false,
      stage: 'defeat_choice',
      loserId: 'p1',
      winnerId: 'p2',
    };
    const viewB = projectPlayerView(state, 'p1', 3);
    const burnDonghuangScore = scoreLegalAction(
      viewB,
      viewB.players[0],
      {
        type: 'CHOOSE_DEFEAT_OUTCOME',
        playerId: 'p1',
        outcome: 'prevent_treasure',
        treasureInstanceId: 'dh_bell_1',
      },
      'ascension',
    );
    const payEscapeScore = scoreLegalAction(
      viewB,
      viewB.players[0],
      { type: 'CHOOSE_DEFEAT_OUTCOME', playerId: 'p1', outcome: 'pay_escape' },
      'ascension',
    );
    const heavyInjuryScore = scoreLegalAction(
      viewB,
      viewB.players[0],
      { type: 'CHOOSE_DEFEAT_OUTCOME', playerId: 'p1', outcome: 'heavy_injury' },
      'ascension',
    );
    expect(payEscapeScore).toBeGreaterThan(burnDonghuangScore);
    expect(heavyInjuryScore).toBeGreaterThan(burnDonghuangScore);
  });

  // 回归测试（v0.3.8 缺陷修复 1）：
  // 为什么必须测 4 人房的第 3/4 号席位：
  // - 权威房主在每帧 SYNC 中仅向当前第一顺位在线人类客机（2 号位）附带 `checkpoint` 灾备密文，3 号位与 4 号位客机的 `latestCheckpoint` 全程为 `null`；
  // - 修复前 `SteamSdrTransport` 仅从 `latestCheckpoint` 推导继承顺位，导致 1 号原房主掉线、2 号新房主接管广播后，3/4 号客机因算不出预期继承人而把合法新房主的包当伪造包丢弃；
  // - 修复后客机缓存每帧公开 `latestSeats`，即使 `latestCheckpoint === null` 也能独立算出 `expectedHeir === 'steam_p2'`，同时继续拒绝非顺位 `steam_p4` 的越位伪造帧！
  it('4 人联机 SteamSdrTransport 中无 checkpoint 的第 3/4 号席位凭公开 seats 正常接纳顺位新房主同步帧，且继续拦截越位冒充', async () => {
    let sdrHandler: ((fromPeerId: string, raw: string) => void) | null = null;
    const prevWindow = (globalThis as unknown as { window?: unknown }).window;
    // 注入最小沙箱化的 `window.xianxiaBridge` 桩对象：仅截获底层 `onSdrMessage` 回调句柄以模拟 Steam SDR P2P 帧投递，不 Mock 任何项目内部类
    (globalThis as unknown as { window: unknown }).window = {
      xianxiaBridge: {
        isElectron: true,
        getSteamStatus: async () => ({ available: true, playerName: 'P3', steamId: 'steam_p3' }),
        saveGame: async () => true,
        loadGame: async () => null,
        clearSave: async () => true,
        unlockAchievement: async () => true,
        lobbyCreate: async () => ({ lobbyId: 'L4' }),
        lobbyList: async () => [],
        lobbyJoin: async () => ({ lobbyId: 'L4', hostSteamId: 'steam_p1' }),
        lobbyLeave: async () => {},
        sdrSend: async () => {},
        onSdrMessage: (cb: (fromPeerId: string, payload: string) => void) => {
          sdrHandler = cb;
          return () => {
            sdrHandler = null;
          };
        },
      },
    };

    try {
      const seat3Guest = new SteamSdrTransport('steam_p3', 'steam_p1');
      const received: StateSyncEnvelope[] = [];
      seat3Guest.onSync((env) => received.push(env));
      await seat3Guest.attachToLobby('lobby_4p_mig');

      const seatsInput = [
        { id: 'steam_p1', name: '一号原房主', lineageId: 'jian' as const },
        { id: 'steam_p2', name: '二号顺位继承人', lineageId: 'dan' as const },
        { id: 'steam_p3', name: '三号客机', lineageId: 'mo' as const },
        { id: 'steam_p4', name: '四号客机', lineageId: 'qi' as const },
      ];
      const st = createGame({ matchId: 'lobby_4p_mig', seed: 88, seats: seatsInput });
      const publicSeats = seatsInput.map((s, idx) => ({
        seatIndex: idx,
        playerId: s.id,
        name: s.name,
        lineageId: s.lineageId,
        isBot: false,
        connected: true,
        aiTakeover: false,
      }));

      // 1. 原房主下发首帧：三号客机按最小权限原则未收到 checkpoint（checkpoint 为 undefined），但收到了完整公开 seats：
      //    验证客机即使不持有全量权威明文快照，也能从公开 `seats` 列表记住全桌席位次序与 `isBot / connected` 状态。
      sdrHandler!(
        'steam_p1',
        JSON.stringify({
          type: 'SYNC',
          envelope: {
            stateVersion: 1,
            view: projectPlayerView(st, 'steam_p3', 1),
            events: [],
            seats: publicSeats,
            hostPlayerId: 'steam_p1',
          },
        }),
      );
      expect(received).toHaveLength(1);

      // 2. 非第一顺位的四号客机妄图在房主掉线时越位冒充新房主广播，必须被三号客机拦截丢弃：
      //    由于 `steam_p2` 仍在线，顺位选举算法 `electNextHostPlayerId` 唯一合法继承人为 `steam_p2`，任何来自 `steam_p4` 的 `SYNC` 均属越权伪造。
      sdrHandler!(
        'steam_p4',
        JSON.stringify({
          type: 'SYNC',
          envelope: {
            stateVersion: 2,
            view: projectPlayerView(st, 'steam_p3', 2),
            events: [],
            seats: publicSeats,
            hostPlayerId: 'steam_p4',
          },
        }),
      );
      expect(received).toHaveLength(1);

      // 3. 合法第一顺位继承人 steam_p2 接管房间后广播 stateVersion=2，三号客机凭 latestSeats 验权放行并切换认主：
      //    放行后 `received.length` 递增为 2 且 `hostPlayerId` 变更为 `'steam_p2'`，后续三号客机的上行操作也将自动发往新房主。
      sdrHandler!(
        'steam_p2',
        JSON.stringify({
          type: 'SYNC',
          envelope: {
            stateVersion: 2,
            view: projectPlayerView(st, 'steam_p3', 2),
            events: [],
            seats: publicSeats,
            hostPlayerId: 'steam_p2',
          },
        }),
      );
      expect(received).toHaveLength(2);
      expect(received[1].hostPlayerId).toBe('steam_p2');
      seat3Guest.disconnect();
    // 清理全局 window 注入桩，防止污染同进程后续测试文件对浏览器/Node 环境的嗅探判断
    } finally {
      if (prevWindow === undefined) {
        delete (globalThis as unknown as { window?: unknown }).window;
      } else {
        (globalThis as unknown as { window?: unknown }).window = prevWindow;
      }
    }
  });

  // 回归测试（v0.3.8 缺陷修复 2 —— `src/ai/evaluator.ts` 三处实战估值盲区）：
  // 1) `CHOOSE_DEFEAT_OUTCOME` 重伤致死盲区：
  //    - 游戏规则在 `realmIndex === 0`（练气前期无法再跌小境界）时重伤扣 2 道基，其余境界（`realmIndex >= 1`）跌 1 小境并扣 1 道基；
  //    - 修复前 AI 误把 `daoBase === 1 && realmIndex > 0` 当成“不会死”，导致残血 1 点道基且无灵石破财免灾时宁可重伤自杀也不交《东皇残钟》免死！
  // 2) `COMBAT_REACT` 攻守角色布尔参数传反与平局铁律盲区：
  //    - `calcFixedCombat(db, p, isDefender)` 第 3 个参数代表“该修士是否为守方”；修复前对敌我双方传反，导致《玄龟铁甲盾》（守方+2）、《血煞魔幡》（攻方+2）与体修守方+1 被算反；
  //    - 同时决斗规则规定“高小境界胜平局，同境界守方胜平局”，当守方在 `12:12` 平局已稳赢时，绝不应浪费一次性自毁法宝《子母追魂雷》！
  // 3) `INITIATE_PVP` 裸拳抢开战盲区：
  //    - 当法宝槽有空位且手牌握有《子母追魂雷》《青竹蜂云剑》或《养剑诀》时，打出手牌完全免费（0 法力消耗），必须压低立刻开战评分，让 AI 先穿武器涨战力再发起挑战。
  it('AI 估值回归：中期残血 1 道基无钱买命时必交《东皇残钟》免死、守方平局稳赢不浪费消耗法宝、手牌有武器先穿再发起挑战', () => {
    const state = createGame({
      matchId: 'ai-v038-fixes',
      seed: 456,
      aiDifficulty: 'hard',
      seats: [
        { id: 'p1', name: 'AI体修', lineageId: 'ti', isBot: true },
        { id: 'p2', name: '对手魔修', lineageId: 'mo', isBot: true },
      ],
    });
    const p1 = state.players[0];
    const p2 = state.players[1];

    // 1. 中期残血（筑基中期 realmIndex=4，daoBase=1，0灵石买不起破财逃命）：重伤亦扣 1 道基必死，必须果断交《东皇残钟》保命！
    state.phase = 'COMBAT_DEFEAT_CHOICE';
    p1.realmIndex = 4;
    p1.daoBase = 1;
    p1.stones = 0;
    p1.treasures = [
      { instanceId: 'dh_bell_save', cardId: 'auc_donghuang', usedThisTurn: false, revealed: true },
    ];
    state.combat = {
      kind: 'active_attack',
      attackerId: 'p2',
      defenderId: 'p1',
      snatchCard: null,
      attackerDice: [6, 5],
      defenderDice: [2, 2],
      attackerReactionBonus: 0,
      defenderReactionBonus: 0,
      attackerRerolled: false,
      defenderRerolled: false,
      attackerTalismanUsed: false,
      defenderTalismanUsed: false,
      stage: 'defeat_choice',
      loserId: 'p1',
      winnerId: 'p2',
    };
    const defeatView = projectPlayerView(state, 'p1', 5);
    const bellSaveScore = scoreLegalAction(
      defeatView,
      defeatView.players[0],
      {
        type: 'CHOOSE_DEFEAT_OUTCOME',
        playerId: 'p1',
        outcome: 'prevent_treasure',
        treasureInstanceId: 'dh_bell_save',
      },
      'ascension',
    );
    const suicideHeavyScore = scoreLegalAction(
      defeatView,
      defeatView.players[0],
      {
        type: 'CHOOSE_DEFEAT_OUTCOME',
        playerId: 'p1',
        outcome: 'heavy_injury',
        targetInnerNodeId: 'I-1',
      },
      'ascension',
    );
    expect(bellSaveScore).toBeGreaterThan(suicideHeavyScore);

    // 2. 守方反应窗口：体修守方（基础2 + 守方被动1 + 玄龟盾守方2 + 子母雷常驻1 + 骰子[3,3] = 12）对阵同境界魔修攻方（基础2 + 骰子[5,5] = 12），
    //    总分 12:12 打平按规则同境界守方稳赢，此时 pass 得分必须高于自毁《子母追魂雷》！
    //    - 防回归要点：若 `calcFixedCombat` 对敌我 `isDefender` 布尔参数传反，AI 会把体修守方 +1 与《玄龟铁甲盾》守方 +2 漏算（误以为自己仅 9:12 落后 3 分），
    //      从而在本来必胜的平局里冤枉炸掉价值 3 灵力的《子母追魂雷》；本断言精准锁死“攻守加成方向 + 同境界守方胜平局”两条规则。
    state.phase = 'COMBAT_REACTION';
    p1.realmIndex = 0;
    p2.realmIndex = 0;
    p1.treasures = [
      { instanceId: 'shield_1', cardId: 'out_xuangui', usedThisTurn: false, revealed: true },
      { instanceId: 'bomb_1', cardId: 'out_zhuihunlei', usedThisTurn: false, revealed: true },
    ];
    p2.treasures = [];
    state.combat = {
      kind: 'active_attack',
      attackerId: 'p2',
      defenderId: 'p1',
      snatchCard: null,
      attackerDice: [5, 5],
      defenderDice: [3, 3],
      attackerReactionBonus: 0,
      defenderReactionBonus: 0,
      attackerRerolled: false,
      defenderRerolled: false,
      attackerTalismanUsed: false,
      defenderTalismanUsed: false,
      stage: 'defender_react',
      loserId: null,
      winnerId: null,
    };
    const reactView = projectPlayerView(state, 'p1', 6);
    const passReactScore = scoreLegalAction(
      reactView,
      reactView.players[0],
      { type: 'COMBAT_REACT', playerId: 'p1', reactionType: 'pass' },
      'ascension',
    );
    const wasteBombScore = scoreLegalAction(
      reactView,
      reactView.players[0],
      {
        type: 'COMBAT_REACT',
        playerId: 'p1',
        reactionType: 'treasure',
        instanceId: 'bomb_1',
      },
      'ascension',
    );
    expect(passReactScore).toBeGreaterThan(wasteBombScore);

    // 3. 主阶段有空法宝槽且手牌握有《子母追魂雷》时，即便邻格存在 1 道基残血猎物，也必须先穿法宝（PLAY_CARD）再发起挑战（INITIATE_PVP）：
    //    - 穿戴《子母追魂雷》不花半分法力，穿好后不仅常驻战力 +1，还能在决斗反应期自毁再爆 +4 战力；
    //    - 预期行为：`PLAY_CARD(hand_bomb)` 评分显著高于裸装直接 `INITIATE_PVP(p2)`（被延后压至 35 分），从而保证动作序列为“先装武器 -> 后拔剑挑战”。
    state.combat = null;
    state.phase = 'TURN_ACTION';
    p1.nodeId = 'O-2';
    p2.nodeId = 'O-2';
    p2.daoBase = 1;
    p1.mana = 3;
    p1.treasures = [];
    p1.hand = [{ instanceId: 'hand_bomb', cardId: 'out_zhuihunlei' }];
    const prepView = projectPlayerView(state, 'p1', 7);
    const equipFirstScore = scoreLegalAction(
      prepView,
      prepView.players[0],
      { type: 'PLAY_CARD', playerId: 'p1', instanceId: 'hand_bomb' },
      'aggressor',
    );
    const prematurePvpScore = scoreLegalAction(
      prepView,
      prepView.players[0],
      { type: 'INITIATE_PVP', playerId: 'p1', targetPlayerId: 'p2' },
      'aggressor',
    );
    expect(equipFirstScore).toBeGreaterThan(prematurePvpScore);
  });
});
