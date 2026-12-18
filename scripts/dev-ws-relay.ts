// 开发期本地多窗口联机 WebSocket 轻量大厅与 SDR 中继仿真脚本（npm run dev:relay）。
// 职责：纯消息路由与公开房间登记（不运行任何游戏逻辑，模拟 Steam Lobby + Valve SDR 点对点定向转发），
// 当检测到房主窗口关闭时立即向同房客机广播 PEER_DISCONNECTED(wasHost=true) 以触发客机顺位房主迁移。
//
// 本地多窗口联机实测步骤：
// 1. 终端 1 运行 `npm run dev:relay` 启动本中继（默认监听 ws://127.0.0.1:8787）；
// 2. 终端 2 运行 `npm run dev`，同时打开 2~4 个浏览器标签页进入【万界仙盟（联机大厅）】；
// 3. 1 号窗口创建房间或点快速匹配，其余窗口加入房间，房主开局后即可跨窗口实时交互夺宝、决斗与拍卖；
// 4. 任意时刻直接关掉 1 号房主标签页，观察 2 号顺位窗口自动接管王冠（👑）并将原 1 号房主切为 (AI托管) 继续完局。
//
// v0.3.0 中继服密令隔离、天梯分池与快捷传音转发规范：
// 1. 4 位房间密令零明文下行（ServerLobbyRecord -> toPublicDetail）：
//    服务端在内存 `ServerLobbyRecord` 中保存房主设定的 4 位数字 `passcode`，但在执行 `LOBBY_UPDATED` 与 `LOBBY_LIST_RESULT` 广播前，
//    一律通过 `toPublicDetail` 剥离 `passcode` 原文，仅下发布尔摘要 `hasPasscode: true`，从网络协议层杜绝打开浏览器 F12 偷看他人密令房密码；
// 2. 凭密令直连（Direct Passcode Join）：
//    当客机提交 `{ type: 'JOIN_LOBBY', passcode: '8866' }`（未传 `lobbyId`）时，中继自动匹配当前处于 `waiting` 招募态且密令吻合的好友房入座；
//    若密令不符或房间已开局，单独向该请求套接字回推 `{ type: 'LOBBY_ERROR', message: '...' }` 友好中文提示；
// 3. 论道天梯与休闲仙盟物理分池（isRanked）：
//    `QUICK_MATCH` 严格按 `Boolean(l.isRanked) === Boolean(msg.isRanked)` 且 `!l.passcode` 检索等待房，防止休闲匹配排进天梯记星房或误闯私密好友房；
// 4. 独立修仙人物 AI 道号池（BOT_DAO_NAMES）：
//    房主在大厅点击补入 AI 时，自动从 `['韩立', '厉飞雨', '南宫婉', '玄骨上人', '紫灵仙子', '天机子']` 中挑选未重名人物入座，配合棋盘道号短名渲染直观好认；
// 5. 快捷传音上行转发（CLIENT_QUICK_CHAT）：
//    中继服收到客机的 `CLIENT_QUICK_CHAT` 后与 `CLIENT_ACTION` 同构，仅单向投递给房间当前 `hostId` 套接字，
//    由房主进程内的 `RoomController.handleQuickChat` 执行每玩家 3 秒冷却限流后再随 `HOST_SYNC_ENVELOPE` 分发，保持中继服零业务计时状态；
// 6. 房间自动垃圾回收：
//    每当任一 WebSocket 触发 `close` 事件，中继立即检查该 `lobbyId` 是否还剩至少 1 条活跃真人连接（`stillAlive`）；
//    若全员均已关闭页面，当场 `lobbies.delete(lobby.lobbyId)` 释放房间内存并向大厅广播最新空表，长时间运行零僵尸房间堆积。
// 7. v0.3.7 中继层反作弊与全量检查点托管隔离契约（Checkpoint Escrow & Strict Sender Auth）：
//    - 权威身份强校验：仅当发送套接字真实等于当前房间 `lobby.hostId` 时才放行 `HOST_SYNC_ENVELOPE` 下行广播，阻断恶意客机伪造房主同步帧篡改全局状态；
//    - 发送方防冒名：`CLIENT_ACTION` 与 `CLIENT_QUICK_CHAT` 强制以服务端绑定的 `client.playerId` 覆写报文发送者，杜绝客机冒充其他席位出牌或投降；
//    - 迁移检查点服务端托管防透视：房主下发的 `envelope.checkpoint`（内含全牌库顺序与所有玩家暗手牌）由中继服保存在服务端内存 `lobby.latestCheckpoint` 中，
//      向在线客机转发常规同步帧前一律剥离 `checkpoint` 字段！仅当房主真实断线触发顺位迁移的瞬间，中继服才将该托管检查点单独点对点单播给唯一新任房主，彻底根治顺位继承人开 F12 透视全桌手牌的漏洞！

import { WebSocketServer, WebSocket } from 'ws';
import type { DevLobbyDetail, RelayWireMessage } from '../src/net/dev-ws-transport';
import { electNextHostPlayerId } from '../src/net/host-migration';
import type { MigrationCheckpoint, PublicLobbySummary } from '../src/shared/transport';

// 默认监听本地 8787 端口（可通过环境变量 RELAY_PORT 覆盖，与前端 VITE_DEV_WS_URL 保持对齐）。
// 协议帧方向约定：
// - 大厅管控帧（CREATE_LOBBY / JOIN_LOBBY / QUICK_MATCH / START_LOBBY）由本中继维护房间席位并回推 LOBBY_STATE；
// - 局内业务帧（DIRECT_TO_PEER / BROADCAST_IN_LOBBY）仅按 targetId 或同房广播原样透传 payload，中继绝不解包干预规则引擎。
const PORT = Number(process.env.RELAY_PORT ?? 8787);

/**
 * 单个 WebSocket 客户端连接会话上下文。
 * 约束：刚建立 TCP 握手尚未发 CREATE_LOBBY / JOIN_LOBBY / QUICK_MATCH 前，playerId 与 lobbyId 均为 null（仅可拉取公开房间列表）。
 */
interface ClientSession {
  ws: WebSocket;
  playerId: string | null;
  lobbyId: string | null;
}

interface ServerLobbyRecord extends DevLobbyDetail {
  passcode?: string;
  /** 中继内存托管的最新容灾检查点：对局正常进行时不向任何客机浏览器下发，仅在房主真断线时定向移交给唯一顺位继承人 */
  escrowedCheckpoint?: MigrationCheckpoint;
}

// 内存态房间注册表与活跃连接集合（本进程遵循“零权威逻辑”原则，不持有也不解析 FullGameState）
const lobbies = new Map<string, ServerLobbyRecord>();
const sessions = new Set<ClientSession>();
let nextLobbySeq = 1001;
const BOT_DAO_NAMES = ['韩立', '厉飞雨', '南宫婉', '玄骨上人', '紫灵仙子', '天机子'];

/** 安全写入单条 JSON 报文：仅当底层 WebSocket 处于 OPEN (readyState === 1) 时投递，忽略半关闭套接字 */
function sendToSocket(ws: WebSocket, msg: RelayWireMessage): void {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(msg));
  }
}

/**
 * 将内存房间详情裁剪为大厅浏览器所需的轻量摘要列表。
 * 数据转换示例：DevLobbyDetail(hostId='p1', seats=[{playerId:'p1',name:'韩立'}, ...])
 *   -> PublicLobbySummary({ lobbyId:'仙盟_1001', hostName:'韩立', playerCount:2, maxPlayers:4, status:'waiting' })
 */
function toPublicDetail(rec: ServerLobbyRecord): DevLobbyDetail {
  const { passcode, escrowedCheckpoint: _escrowed, ...rest } = rec;
  return {
    ...rest,
    hasPasscode: Boolean(passcode),
  };
}

function buildLobbySummaries(): PublicLobbySummary[] {
  return Array.from(lobbies.values()).map((l) => {
    const hostSeat = l.seats.find((s) => s.playerId === l.hostId);
    return {
      lobbyId: l.lobbyId,
      hostName: hostSeat?.name ?? '未知房主',
      playerCount: l.seats.length,
      maxPlayers: l.maxPlayers,
      status: l.status,
      hasPasscode: Boolean(l.passcode),
      isRanked: Boolean(l.isRanked),
    };
  });
}

/** 向当前连接到本中继的所有大厅浏览客户端推送最新公开房间快照 */
function broadcastLobbyList(): void {
  const list = buildLobbySummaries();
  for (const s of sessions) {
    sendToSocket(s.ws, { type: 'LOBBY_LIST_RESULT', lobbies: list });
  }
}

/** 向指定 lobbyId 房间内的全体在线成员广播房间控制信令（如席位变更、断线告警、房主迁移通知） */
function broadcastToLobby(lobbyId: string, msg: RelayWireMessage): void {
  for (const s of sessions) {
    if (s.lobbyId === lobbyId) {
      sendToSocket(s.ws, msg);
    }
  }
}

// 启动 Node ws 服务端监听：
// 第三方调用说明：WebSocketServer({ port }) 内部自建独立 HTTP Upgrade 握手服务，无需额外挂载 Express；
// 每个连入的浏览器标签页分配唯一 ClientSession 引用，在 close 事件中按引用 O(1) 摘除。
// 联调排障提示：若本地 8787 端口被占用，可通过 `$env:RELAY_PORT=8788; npm run dev:relay` 并在大厅界面填入对应端口启动。
const wss = new WebSocketServer({ port: PORT });
console.log(`[dev-ws-relay] 本地联机大厅与 SDR 仿真中继已启动: ws://127.0.0.1:${PORT}`);

wss.on('connection', (ws) => {
  const session: ClientSession = { ws, playerId: null, lobbyId: null };
  sessions.add(session);

  ws.on('message', (raw) => {
    let msg: RelayWireMessage;
    try {
      msg = JSON.parse(raw.toString()) as RelayWireMessage;
    } catch {
      return;
    }
    if (!msg || typeof msg !== 'object') return;

    switch (msg.type) {
      // 阶段 1：大厅发现与房间生命周期管理（查询列表、建房、快速匹配、按房间号加入/断线重连）
      case 'LIST_LOBBIES':
        sendToSocket(ws, { type: 'LOBBY_LIST_RESULT', lobbies: buildLobbySummaries() });
        break;

      case 'CREATE_LOBBY': {
        // 分配自增中文房间号（如 "仙盟_1001" 或 "天梯_1002"），支持可选 4 位数字房间密令保护私密好友对局
        const prefix = msg.isRanked ? '天梯' : '仙盟';
        const lobbyId = `${prefix}_${nextLobbySeq++}`;
        const cleanCode = msg.passcode?.trim() || undefined;
        const detail: ServerLobbyRecord = {
          lobbyId,
          hostId: msg.playerId,
          maxPlayers: msg.maxPlayers,
          status: 'waiting',
          passcode: cleanCode,
          isRanked: Boolean(msg.isRanked),
          hasPasscode: Boolean(cleanCode),
          seats: [{ playerId: msg.playerId, name: msg.name, lineageId: msg.lineageId, isBot: false }],
        };
        lobbies.set(lobbyId, detail);
        session.playerId = msg.playerId;
        session.lobbyId = lobbyId;
        broadcastToLobby(lobbyId, { type: 'LOBBY_UPDATED', lobby: toPublicDetail(detail) });
        broadcastLobbyList();
        break;
      }

      case 'QUICK_MATCH': {
        // 快速匹配寻房规则：严格跳过设有 4 位密令的私密房，并按普通大厅与论道天梯分池匹配
        const openLobby = Array.from(lobbies.values()).find(
          (l) =>
            l.status === 'waiting' &&
            !l.passcode &&
            Boolean(l.isRanked) === Boolean(msg.isRanked) &&
            l.seats.length < l.maxPlayers,
        );
        if (!openLobby) {
          const prefix = msg.isRanked ? '天梯' : '仙盟';
          const lobbyId = `${prefix}_${nextLobbySeq++}`;
          const detail: ServerLobbyRecord = {
            lobbyId,
            hostId: msg.playerId,
            maxPlayers: 4,
            status: 'waiting',
            isRanked: Boolean(msg.isRanked),
            hasPasscode: false,
            seats: [
              { playerId: msg.playerId, name: msg.name, lineageId: msg.lineageId, isBot: false },
            ],
          };
          lobbies.set(lobbyId, detail);
          session.playerId = msg.playerId;
          session.lobbyId = lobbyId;
          broadcastToLobby(lobbyId, { type: 'LOBBY_UPDATED', lobby: toPublicDetail(detail) });
          broadcastLobbyList();
        } else {
          session.playerId = msg.playerId;
          session.lobbyId = openLobby.lobbyId;
          if (!openLobby.seats.some((s) => s.playerId === msg.playerId)) {
            openLobby.seats.push({
              playerId: msg.playerId,
              name: msg.name,
              lineageId: msg.lineageId,
              isBot: false,
            });
          }
          broadcastToLobby(openLobby.lobbyId, {
            type: 'LOBBY_UPDATED',
            lobby: toPublicDetail(openLobby),
          });
          broadcastLobbyList();
        }
        break;
      }

      case 'JOIN_LOBBY': {
        // 支持按房间号加入，或直接输入 4 位密令匹配对应的私密等待房
        const lobby = msg.lobbyId
          ? lobbies.get(msg.lobbyId)
          : msg.passcode
            ? Array.from(lobbies.values()).find(
                (l) => l.status === 'waiting' && l.passcode === msg.passcode?.trim(),
              )
            : undefined;
        if (!lobby) {
          sendToSocket(ws, {
            type: 'LOBBY_ERROR',
            message: '未找到对应仙盟房间或 4 位密令无匹配等待房！',
          });
          break;
        }
        if (lobby.status === 'waiting' && lobby.passcode && lobby.passcode !== msg.passcode?.trim()) {
          sendToSocket(ws, {
            type: 'LOBBY_ERROR',
            message: '仙盟 4 位房间密令不符，请向房主核对密令！',
          });
          break;
        }

        if (lobby.status === 'playing') {
          // 断线重连安全门禁：
          // 1. 请求加入的 playerId 必须原本就属于该房间的真人席位（禁止路人中途闯入窥探）；
          // 2. 该 playerId 此刻不能已有另一条活跃 OPEN 连接在线（禁止伪造在线玩家 ID 窃听其手牌同步帧）！
          const isExistingHumanSeat = lobby.seats.some(
            (s) => !s.isBot && s.playerId === msg.playerId,
          );
          if (!isExistingHumanSeat) {
            sendToSocket(ws, {
              type: 'LOBBY_ERROR',
              message: '该仙盟牌局已开战，无法中途旁观或插队入座！',
            });
            break;
          }
          const alreadyOnline = Array.from(sessions).some(
            (s) =>
              s !== session &&
              s.lobbyId === lobby.lobbyId &&
              s.playerId === msg.playerId &&
              s.ws.readyState === WebSocket.OPEN,
          );
          if (alreadyOnline) {
            sendToSocket(ws, {
              type: 'LOBBY_ERROR',
              message: '该席位当前仍在线，拒绝重复顶号连接！',
            });
            break;
          }
          session.playerId = msg.playerId;
          session.lobbyId = lobby.lobbyId;
          broadcastToLobby(lobby.lobbyId, {
            type: 'PEER_RECONNECTED',
            lobbyId: lobby.lobbyId,
            playerId: msg.playerId,
          });
        } else {
          if (
            lobby.seats.length >= lobby.maxPlayers &&
            !lobby.seats.some((s) => s.playerId === msg.playerId)
          ) {
            sendToSocket(ws, {
              type: 'LOBBY_ERROR',
              message: '该仙盟房间席位已满！',
            });
            break;
          }
          session.playerId = msg.playerId;
          session.lobbyId = lobby.lobbyId;
          if (!lobby.seats.some((s) => s.playerId === msg.playerId)) {
            lobby.seats.push({
              playerId: msg.playerId,
              name: msg.name,
              lineageId: msg.lineageId,
              isBot: false,
            });
            broadcastToLobby(lobby.lobbyId, { type: 'LOBBY_UPDATED', lobby: toPublicDetail(lobby) });
            broadcastLobbyList();
          }
        }
        break;
      }

      // 阶段 2：开局前房间准备（切换本席修仙流派、房主补齐 AI 傀儡席位、房主宣告正式开局）
      case 'SELECT_LINEAGE': {
        const lobby = lobbies.get(msg.lobbyId);
        if (!lobby || session.lobbyId !== lobby.lobbyId || session.playerId !== msg.playerId) break;
        const seat = lobby.seats.find((s) => !s.isBot && s.playerId === session.playerId);
        if (seat && lobby.status === 'waiting') {
          seat.lineageId = msg.lineageId;
          broadcastToLobby(lobby.lobbyId, { type: 'LOBBY_UPDATED', lobby: toPublicDetail(lobby) });
        }
        break;
      }

      case 'ADD_BOT_SEAT': {
        const lobby = lobbies.get(msg.lobbyId);
        if (
          lobby &&
          session.lobbyId === lobby.lobbyId &&
          session.playerId === lobby.hostId &&
          lobby.status === 'waiting' &&
          lobby.seats.length < lobby.maxPlayers
        ) {
          const usedNames = new Set(lobby.seats.map((s) => s.name));
          const botName =
            BOT_DAO_NAMES.find((n) => !usedNames.has(n)) ?? `道友${lobby.seats.length + 1}`;
          const botIdx = lobby.seats.length + 1;
          lobby.seats.push({
            playerId: `bot_seat_${botIdx}_${Date.now() % 1000}`,
            name: botName,
            lineageId: msg.lineageId,
            isBot: true,
          });
          broadcastToLobby(lobby.lobbyId, { type: 'LOBBY_UPDATED', lobby: toPublicDetail(lobby) });
          broadcastLobbyList();
        }
        break;
      }

      case 'START_MATCH': {
        const lobby = lobbies.get(msg.lobbyId);
        if (
          lobby &&
          session.lobbyId === lobby.lobbyId &&
          session.playerId === lobby.hostId &&
          lobby.status === 'waiting'
        ) {
          lobby.status = 'playing';
          broadcastToLobby(lobby.lobbyId, { type: 'LOBBY_UPDATED', lobby: toPublicDetail(lobby) });
          broadcastLobbyList();
        }
        break;
      }

      // 阶段 3：对局期 Host-Authority 点对点消息路由
      // 安全边界：
      // - CLIENT_ACTION / CLIENT_QUICK_CHAT 强制用当前套接字已绑定的 session.playerId 覆写 fromPlayerId，彻底封死伪造他人 ID 出牌；
      // - HOST_SYNC_ENVELOPE 严格校验发送者即当前 lobby.hostId，并将 checkpoint 扣留在中继内存 escrowedCheckpoint，
      //   向所有客机浏览器下发时一律剥离 checkpoint: undefined，确保对局中任何客机 F12 抓包也无法偷看牌堆与暗牌！
      case 'CLIENT_ACTION':
      case 'CLIENT_QUICK_CHAT': {
        const lobby = lobbies.get(msg.lobbyId);
        if (!lobby || session.lobbyId !== lobby.lobbyId || !session.playerId) break;
        const verifiedMsg: RelayWireMessage =
          msg.type === 'CLIENT_ACTION'
            ? { ...msg, fromPlayerId: session.playerId }
            : { ...msg, fromPlayerId: session.playerId };
        for (const s of sessions) {
          if (s.lobbyId === lobby.lobbyId && s.playerId === lobby.hostId) {
            sendToSocket(s.ws, verifiedMsg);
          }
        }
        break;
      }

      case 'HOST_SYNC_ENVELOPE': {
        const lobby = lobbies.get(msg.lobbyId);
        if (!lobby || session.lobbyId !== lobby.lobbyId || session.playerId !== lobby.hostId) break;
        if (msg.envelope?.checkpoint) {
          lobby.escrowedCheckpoint = msg.envelope.checkpoint;
        }
        // 对非房主客机剥离完整状态检查点后再投递，物理根除客机浏览器内存/网络面板透视隐患
        const outboundMsg: RelayWireMessage =
          msg.targetPlayerId === lobby.hostId
            ? msg
            : {
                ...msg,
                envelope: { ...msg.envelope, checkpoint: undefined },
              };
        for (const s of sessions) {
          if (s.lobbyId === msg.lobbyId && s.playerId === msg.targetPlayerId) {
            sendToSocket(s.ws, outboundMsg);
          }
        }
        break;
      }

      // 阶段 4：顺位房主接管登记（仅在原房主连接确已断开且申请者即当前在线合法真人席位时批准晋升）
      case 'PROMOTE_NEW_HOST': {
        const lobby = lobbies.get(msg.lobbyId);
        if (!lobby || session.lobbyId !== lobby.lobbyId || session.playerId !== msg.newHostId) {
          break;
        }
        const oldHostStillConnected = Array.from(sessions).some(
          (s) =>
            s.lobbyId === lobby.lobbyId &&
            s.playerId === lobby.hostId &&
            s.ws.readyState === WebSocket.OPEN,
        );
        const isValidHumanSeat = lobby.seats.some(
          (s) => !s.isBot && s.playerId === msg.newHostId,
        );
        if (!oldHostStillConnected && isValidHumanSeat) {
          lobby.hostId = msg.newHostId;
          broadcastToLobby(lobby.lobbyId, { type: 'LOBBY_UPDATED', lobby: toPublicDetail(lobby) });
          broadcastLobbyList();
        }
        break;
      }

      default:
        break;
    }
  });

  // 客户端连接关闭（关闭窗口、刷新页面或意外断网）清理与故障广播：
  // 1. 若整个房间内所有真人连接均已走光，自动回收销毁该房间号释放内存；
  // 2. 若仍在大厅招募等待期（status='waiting'），直接移除离开者席位，若离开者是房主则自动将房主移交给下一位真人；
  // 3. 若对局已在进行中（status='playing'），保留席位不删，向房间广播 PEER_DISCONNECTED(wasHost) 触发 30s 托管倒计时或立即房主迁移！
  ws.on('close', () => {
    sessions.delete(session);
    if (!session.lobbyId || !session.playerId) return;
    const lobby = lobbies.get(session.lobbyId);
    if (!lobby) return;

    const stillAlive = Array.from(sessions).some((s) => s.lobbyId === lobby.lobbyId);
    if (!stillAlive) {
      lobbies.delete(lobby.lobbyId);
      broadcastLobbyList();
      return;
    }

    const wasHost = lobby.hostId === session.playerId;
    if (lobby.status === 'waiting') {
      lobby.seats = lobby.seats.filter((s) => s.playerId !== session.playerId);
      if (wasHost) {
        const nextHuman = lobby.seats.find((s) => !s.isBot);
        if (nextHuman) lobby.hostId = nextHuman.playerId;
      }
      broadcastToLobby(lobby.lobbyId, { type: 'LOBBY_UPDATED', lobby: toPublicDetail(lobby) });
      broadcastLobbyList();
    } else {
      // 若断开者恰为当前房主且中继托管有最新检查点，按实时活跃套接字同步修正检查点在线标记后，
      // 仅向唯一当选的顺位继承人定向附带解封 checkpoint，其余普通客机仅收到无密文的断线信令。
      let successorId: string | null = null;
      let syncedCheckpoint: MigrationCheckpoint | undefined = undefined;
      if (wasHost && lobby.escrowedCheckpoint) {
        const livePlayerIds = new Set(
          Array.from(sessions)
            .filter((s) => s.lobbyId === lobby.lobbyId && s.playerId !== null)
            .map((s) => s.playerId!),
        );
        syncedCheckpoint = {
          ...lobby.escrowedCheckpoint,
          seats: lobby.escrowedCheckpoint.seats.map((st) =>
            st.isBot ? st : { ...st, connected: livePlayerIds.has(st.playerId) },
          ),
        };
        lobby.escrowedCheckpoint = syncedCheckpoint;
        successorId = electNextHostPlayerId(syncedCheckpoint.seats, session.playerId);
      }
      for (const s of sessions) {
        if (s.lobbyId !== lobby.lobbyId) continue;
        sendToSocket(s.ws, {
          type: 'PEER_DISCONNECTED',
          lobbyId: lobby.lobbyId,
          playerId: session.playerId,
          wasHost,
          checkpoint: wasHost && s.playerId === successorId ? syncedCheckpoint : undefined,
        });
      }
    }
  });
});
