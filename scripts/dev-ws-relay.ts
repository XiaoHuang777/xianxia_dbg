// 开发期本地多窗口联机 WebSocket 轻量大厅与 SDR 中继仿真脚本（npm run dev:relay）。
// 职责：纯消息路由与公开房间登记（不运行任何游戏逻辑，模拟 Steam Lobby + Valve SDR 点对点定向转发），
// 当检测到房主窗口关闭时立即向同房客机广播 PEER_DISCONNECTED(wasHost=true) 以触发客机顺位房主迁移。
//
// 本地多窗口联机实测步骤：
// 1. 终端 1 运行 `npm run dev:relay` 启动本中继（默认监听 ws://127.0.0.1:8787）；
// 2. 终端 2 运行 `npm run dev`，同时打开 2~4 个浏览器标签页进入【万界仙盟（联机大厅）】；
// 3. 1 号窗口创建房间或点快速匹配，其余窗口加入房间，房主开局后即可跨窗口实时交互夺宝、决斗与拍卖；
// 4. 任意时刻直接关掉 1 号房主标签页，观察 2 号顺位窗口自动接管王冠（👑）并将原 1 号房主切为 (AI托管) 继续完局。

import { WebSocketServer, WebSocket } from 'ws';
import type { DevLobbyDetail, RelayWireMessage } from '../src/net/dev-ws-transport';
import type { PublicLobbySummary } from '../src/shared/transport';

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

// 内存态房间注册表与活跃连接集合（本进程遵循“零权威逻辑”原则，不持有也不解析 FullGameState）
const lobbies = new Map<string, DevLobbyDetail>();
const sessions = new Set<ClientSession>();
let nextLobbySeq = 1001;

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
function buildLobbySummaries(): PublicLobbySummary[] {
  return Array.from(lobbies.values()).map((l) => {
    const hostSeat = l.seats.find((s) => s.playerId === l.hostId);
    return {
      lobbyId: l.lobbyId,
      hostName: hostSeat?.name ?? '未知房主',
      playerCount: l.seats.length,
      maxPlayers: l.maxPlayers,
      status: l.status,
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
    const msg = JSON.parse(raw.toString()) as RelayWireMessage;

    switch (msg.type) {
      // 阶段 1：大厅发现与房间生命周期管理（查询列表、建房、快速匹配、按房间号加入/断线重连）
      case 'LIST_LOBBIES':
        sendToSocket(ws, { type: 'LOBBY_LIST_RESULT', lobbies: buildLobbySummaries() });
        break;

      case 'CREATE_LOBBY': {
        // 分配自增中文房间号（如 "仙盟_1001"），并将建房者登记为 0 号房主席位
        const lobbyId = `仙盟_${nextLobbySeq++}`;
        const detail: DevLobbyDetail = {
          lobbyId,
          hostId: msg.playerId,
          maxPlayers: msg.maxPlayers,
          status: 'waiting',
          seats: [{ playerId: msg.playerId, name: msg.name, lineageId: msg.lineageId, isBot: false }],
        };
        lobbies.set(lobbyId, detail);
        session.playerId = msg.playerId;
        session.lobbyId = lobbyId;
        broadcastToLobby(lobbyId, { type: 'LOBBY_UPDATED', lobby: detail });
        broadcastLobbyList();
        break;
      }

      case 'QUICK_MATCH': {
        // 快速匹配寻房规则：优先排入已创建但尚未开局（status==='waiting'）且仍有空余席位的公开房间；
        // 若当前大厅无可用房间，则原地将呼叫者升格为新房间房主（maxPlayers=4），实现一键单排秒进。
        const openLobby = Array.from(lobbies.values()).find(
          (l) => l.status === 'waiting' && l.seats.length < l.maxPlayers,
        );
        if (!openLobby) {
          // 当前无空闲等待房间时自动新建公开房间（复刻 Steam 快速匹配标准体验）
          const lobbyId = `仙盟_${nextLobbySeq++}`;
          const detail: DevLobbyDetail = {
            lobbyId,
            hostId: msg.playerId,
            maxPlayers: 4,
            status: 'waiting',
            seats: [
              { playerId: msg.playerId, name: msg.name, lineageId: msg.lineageId, isBot: false },
            ],
          };
          lobbies.set(lobbyId, detail);
          session.playerId = msg.playerId;
          session.lobbyId = lobbyId;
          broadcastToLobby(lobbyId, { type: 'LOBBY_UPDATED', lobby: detail });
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
          broadcastToLobby(openLobby.lobbyId, { type: 'LOBBY_UPDATED', lobby: openLobby });
          broadcastLobbyList();
        }
        break;
      }

      case 'JOIN_LOBBY': {
        // 按房间号显式加入包含两类业务分支：
        // 1. 房间处于 waiting 招募态：将新玩家追加至 seats 列表并向全房同步最新席位视图；
        // 2. 房间已处于 playing 对局态：识别为掉线玩家按原 playerId 重连归位，触发 PEER_RECONNECTED 解除 AI 托管并下发最新快照。
        const lobby = lobbies.get(msg.lobbyId);
        if (!lobby) break;
        session.playerId = msg.playerId;
        session.lobbyId = lobby.lobbyId;

        if (lobby.status === 'playing') {
          // 对局中重连回归原席位
          broadcastToLobby(lobby.lobbyId, {
            type: 'PEER_RECONNECTED',
            lobbyId: lobby.lobbyId,
            playerId: msg.playerId,
          });
        } else if (
          lobby.seats.length < lobby.maxPlayers &&
          !lobby.seats.some((s) => s.playerId === msg.playerId)
        ) {
          lobby.seats.push({
            playerId: msg.playerId,
            name: msg.name,
            lineageId: msg.lineageId,
            isBot: false,
          });
          broadcastToLobby(lobby.lobbyId, { type: 'LOBBY_UPDATED', lobby });
          broadcastLobbyList();
        }
        break;
      }

      // 阶段 2：开局前房间准备（切换本席修仙流派、房主补齐 AI 傀儡席位、房主宣告正式开局）
      case 'SELECT_LINEAGE': {
        const lobby = lobbies.get(msg.lobbyId);
        const seat = lobby?.seats.find((s) => s.playerId === msg.playerId);
        if (lobby && seat && lobby.status === 'waiting') {
          seat.lineageId = msg.lineageId;
          broadcastToLobby(lobby.lobbyId, { type: 'LOBBY_UPDATED', lobby });
        }
        break;
      }

      case 'ADD_BOT_SEAT': {
        // 仅允许在开局前且席位未满时由房主塞入 AI 傀儡道童，其生成的 bot_seat_* ID 在整局生命周期内保持稳定
        const lobby = lobbies.get(msg.lobbyId);
        if (lobby && lobby.status === 'waiting' && lobby.seats.length < lobby.maxPlayers) {
          const botIdx = lobby.seats.length + 1;
          lobby.seats.push({
            playerId: `bot_seat_${botIdx}_${Date.now() % 1000}`,
            name: `傀儡道童${botIdx}`,
            lineageId: msg.lineageId,
            isBot: true,
          });
          broadcastToLobby(lobby.lobbyId, { type: 'LOBBY_UPDATED', lobby });
          broadcastLobbyList();
        }
        break;
      }

      case 'START_MATCH': {
        const lobby = lobbies.get(msg.lobbyId);
        if (lobby) {
          lobby.status = 'playing';
          broadcastToLobby(lobby.lobbyId, { type: 'LOBBY_UPDATED', lobby });
          broadcastLobbyList();
        }
        break;
      }

      // 阶段 3：对局期 Host-Authority 点对点消息路由
      // 安全边界：
      // - CLIENT_ACTION 仅单向路由给当前房主（lobby.hostId），客机之间互不可见彼此未校验的原始意图；
      // - HOST_SYNC_ENVELOPE 仅单向路由给 targetPlayerId 指定客机，因为其中包含该客机专属脱敏视图（maskedView）
      //   或仅发给顺位继承人的灾备状态备份（backupFullState），严禁改为房间广播！
      case 'CLIENT_ACTION': {
        const lobby = lobbies.get(msg.lobbyId);
        if (!lobby) break;
        for (const s of sessions) {
          if (s.lobbyId === lobby.lobbyId && s.playerId === lobby.hostId) {
            sendToSocket(s.ws, msg);
          }
        }
        break;
      }

      case 'HOST_SYNC_ENVELOPE': {
        // 点对点定向转发：仅投递给 targetPlayerId 对应的单一客户端连接，物理隔绝跨席位嗅探
        for (const s of sessions) {
          if (s.lobbyId === msg.lobbyId && s.playerId === msg.targetPlayerId) {
            sendToSocket(s.ws, msg);
          }
        }
        break;
      }

      // 阶段 4：顺位房主接管登记（原房主掉线后，由持有最新 backupFullState 的顺位真人客机宣告晋升为新 Host）
      case 'PROMOTE_NEW_HOST': {
        const lobby = lobbies.get(msg.lobbyId);
        if (lobby) {
          lobby.hostId = msg.newHostId;
          broadcastToLobby(lobby.lobbyId, { type: 'LOBBY_UPDATED', lobby });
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
      broadcastToLobby(lobby.lobbyId, { type: 'LOBBY_UPDATED', lobby });
      broadcastLobbyList();
    } else {
      broadcastToLobby(lobby.lobbyId, {
        type: 'PEER_DISCONNECTED',
        lobbyId: lobby.lobbyId,
        playerId: session.playerId,
        wasHost,
      });
    }
  });
});
