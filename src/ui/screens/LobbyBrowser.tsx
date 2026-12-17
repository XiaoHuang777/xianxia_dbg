// 万界仙盟公开联机大厅与房间选角准备室屏幕（src/ui/screens/LobbyBrowser.tsx，L6 界面层）。
// 连接句柄所有权移交契约（handedOffRef）：
// - 未开局便返回主菜单时，组件卸载自动调用 transport.disconnect() 清理连接；
// - 房主开局收到首帧 StateSyncEnvelope 时置 handedOffRef.current = true，将长连接无损移交给顶层 App 与 GameTable。

// 本地同机多窗口联调与生产端同构契约：
// 1. 终端运行 `npm run dev:relay` 与 `npm run dev` 后，同一台电脑开 2~4 个窗口进入本大厅即可真实联机体验公开房间、快速匹配与暗手牌隔离；
// 2. 对局中途直接关闭房主（👑）窗口，顺位第一客机自动解封私有 MigrationCheckpoint 原地升格为新房主并将原房主切为 AI 托管继续完局；
// 3. 普通客机断线满 30 秒由当前房主自动切 AI 代打，重返大厅点击 playing 房间的「断线重连」即可即时夺回原席位操控权。

// 大厅交互流程与异常自愈设计细节：
// 1. 零门槛单机同机联调：未连接中继或本地 8787 端口未启动时，错误横幅直接给出 `npm run dev:relay` 一行启动指引；
// 2. 快速匹配智能兜底：点击「⚡ 快速匹配」时，中继服优先将玩家排入未满员的 waiting 公开房间；若全场无空房则自动为其新建 4 人公开房并升为房主；
// 3. 混合阵容支持：房主在准备室既可等待 2~4 名真人道友齐聚，也可随时点击「+ 补入 1 名 AI 道童」凑满 4 人标准局（如 2 真人 + 2 AI 同台竞技）；
// 4. 席位身份保持：连接成功后锁定昵称与中继地址输入框，防止开局握手期间中途篡改标识引发席位映射错位。
// 5. 生产平滑演进：本界面与桌面端 SteamSdrTransport 输出同构的 `(GameTransport, StateSyncEnvelope)` 二元组，下游 GameTable 完全零感知切换。
//
// 联机大厅两阶段状态机与席位权限矩阵：
// 1. 阶段 A（未入座浏览态 `currentLobby === null`）：
//    - 顶部配置区允许编辑本机修士道号、预设心仪流派与开发期 WebSocket 中继地址（默认 `ws://127.0.0.1:8787`）；
//    - 支持三大高频入口：【连接/刷新仙盟列表】、【创建 4 人公开洞府】、【⚡ 快速匹配（优先进空房，无房自建）】；
//    - 房间列表按状态分流展示：`waiting` 房间开放【加入房间】按钮，`playing` 对局中房间开放【断线重连（限原席位 ID 匹配）】入口。
// 2. 阶段 B（洞府选角准备室 `currentLobby !== null`）：
//    - 实时同步房间内 1..4 号席位的道号、房主王冠（👑）、真人/AI 标识以及各自选定的修仙流派；
//    - 每位真人修士均可点击下方六大流派切换按钮实时调整本席位开局流派（广播 `SELECT_LINEAGE`）；
//    - 仅当前房主（`currentLobby.hostId === localIdRef.current`）拥有【+ 补入 AI 道童】与满足 `>= 2` 人时的【🚀 开启修仙大局】权威开局按钮；
//    - 客机界面显示“等待房主开启大局…”动态提示，一旦房主点击开局并广播首包 `StateSyncEnvelope`，全房所有窗口在同一毫秒自动切入 `<GameTable />`。
//
// 资源生命周期防泄漏边界（handedOffRef 移交锁）：
// - 情况 1（半途退回主菜单）：玩家在大厅浏览或准备室等待期间点【返回主菜单】，`handedOffRef.current` 仍为 `false`，卸载钩子立即 `disconnect()` 释放连接；
// - 情况 2（成功开局进牌桌）：收到首帧 `onSync` 触发 `onMatchStarted(transport, env)` 前，先将 `handedOffRef.current = true` 置位，
//   阻止本大厅组件卸载时误杀正在移交给 `<GameTable />` 使用的活跃联机信道！

import React, { useEffect, useRef, useState } from 'react';
import { getBundle } from '../../data/i18n';
import { DevWsTransport, type DevLobbyDetail } from '../../net/dev-ws-transport';
import type {
  GameTransport,
  PublicLobbySummary,
  StateSyncEnvelope,
} from '../../shared/transport';
import type { LineageId } from '../../shared/types';

export interface LobbyBrowserProps {
  defaultPlayerName: string;
  onMatchStarted: (transport: GameTransport, initialEnvelope: StateSyncEnvelope) => void;
  onBack: () => void;
}

const LINEAGES: LineageId[] = ['jian', 'ti', 'dan', 'mo', 'zhen', 'qi'];

export const LobbyBrowser: React.FC<LobbyBrowserProps> = ({
  defaultPlayerName,
  onMatchStarted,
  onBack,
}) => {
  const bundle = getBundle();
  // 大厅本地交互状态：
  // - localIdRef  : 为当前浏览器会话生成独立 4 位道童编号（如 peer_4812），支持单机多开窗口互不串号；
  // - lobbies     : 中继广播的全量公开房间摘要（区分 waiting 招募中与 playing 对局中可重连）；
  // - currentLobby: 本窗口已入座的房间详情（非空时原地切换至四席位流派准备室）。
  const [playerName, setPlayerName] = useState(defaultPlayerName);
  const [selectedLineage, setSelectedLineage] = useState<LineageId>('jian');
  const [relayUrl, setRelayUrl] = useState('ws://127.0.0.1:8787');
  const [connected, setConnected] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [lobbies, setLobbies] = useState<PublicLobbySummary[]>([]);
  const [currentLobby, setCurrentLobby] = useState<DevLobbyDetail | null>(null);

  const transportRef = useRef<DevWsTransport | null>(null);
  const localIdRef = useRef(`peer_${Math.floor(1000 + Math.random() * 9000)}`);
  const handedOffRef = useRef(false);

  useEffect(() => {
    return () => {
      // 未进入牌桌即退出大厅时主动关闭临时套接字，避免中继服悬挂孤儿连接
      if (!handedOffRef.current) {
        transportRef.current?.disconnect();
      }
    };
  }, []);

  /**
   * 建立 WebSocket 中继连接并绑定房间列表、准备室席位变更及开局首帧同步包三大回调。
   * 状态同步与握手时序说明：
   * 1. 先断开可能残留的旧连接（`transportRef.current?.disconnect()`），确保重新点击连接时套接字干净单一；
   * 2. 实例化 `DevWsTransport(localId, playerName, relayUrl)` 并预先挂好三路监听：
   *    - `onLobbyList`  : 接收中继服实时推送的公开房间列表摘要（任何房间增减人数、开局或解散均触发全厅刷新）；
   *    - `onLobbyDetail`: 接收本窗口所在准备室的四席位流派与房主变更快照（含真人改选流派或房主添加 AI 道童）；
   *    - `onSync`       : 房主点击开局（或断线玩家重连回进行中牌局）收到首包 `StateSyncEnvelope` 时，立即置位 `handedOffRef = true` 并切入牌桌；
   * 3. 调用 `await t.connect()` 发起握手并在连通瞬间自动请求一次 `LIST_LOBBIES` 拉取当前大厅快照。
   * 本地多窗口联机排障提示：
   * - 若出现“连接联机大厅失败”，通常是尚未启动本地轻量中继脚本 `npm run dev:relay`（监听 8787 端口），按界面红框提示启动后重点连接即可秒通；
   * - 同机开 4 个浏览器标签页测试时，每个标签页的 `localIdRef` 独立随机生成（如 `peer_2104`、`peer_7839`），可分别扮演房主与 3 名客机验证夺宝及关房主迁移。
   */
  const handleConnectRelay = async () => {
    setErrorMsg(null);
    transportRef.current?.disconnect();
    const t = new DevWsTransport(localIdRef.current, playerName, relayUrl);
    transportRef.current = t;

    t.onLobbyList((list) => setLobbies(list));
    t.onLobbyDetail((detail) => setCurrentLobby(detail));
    t.onSync((envelope) => {
      handedOffRef.current = true;
      onMatchStarted(t, envelope);
    });

    try {
      await t.connect();
      setConnected(true);
    } catch (err) {
      // 连接握手失败容错：保持在大厅设置界面并以高对比赤红面板展示可读错误原因与本地中继启动命令，绝不白屏崩溃；
      // 玩家启动中继进程后无需刷新网页，直接再次点击【连接仙盟大厅】即可重新创建干净套接字完成握手。
      setConnected(false);
      setErrorMsg(err instanceof Error ? err.message : '连接联机大厅失败');
    }
  };

  // 准备室 AI 道童自动选流派辅助说明：
  // 房主每点一次【+ 补入 1 名 AI 道童】，优先按 `['jian', 'ti', 'dan', 'mo', 'zhen', 'qi']` 顺序查找当前房间内尚未被真人或既有 AI 占用的流派注入，
  // 保证四人联机混合局（如 2 真人 + 2 AI）默认呈现 4 种不同宗门同台博弈，且在达到 `maxPlayers`（4人）上限后自动隐藏补位按钮防越界。
  // 开局门槛保护：当房间总席位数 < 2（仅房主孤身 1 人且未补 AI）时，【开启大道争锋】主印章保持 disabled 禁用态，从 UI 源头阻止 1 人空局。
  // 断线重连入口判定：公开列表中处于 `playing` 对局态的房间允许原掉线窗口凭相同 `playerId` 重入接管，满员且非原席位的路人请求则由房主安全拒绝。
  return (
    <div className="xx-menu-screen">
      <div className="xx-menu-box">
        <div className="xx-panel-header" style={{ fontSize: '1.25em', paddingBottom: 10 }}>
          <span>🌐 {bundle.ui.onlineLobby}（公开房间 / 快速匹配 / 自动房主迁移）</span>
          <button className="xx-btn" onClick={onBack}>
            返回主菜单
          </button>
        </div>

        {/* 顶部中继连接设置栏 */}
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            gap: 10,
            alignItems: 'center',
            margin: '16px 0',
          }}
        >
          <input
            value={playerName}
            onChange={(e) => setPlayerName(e.target.value)}
            placeholder="道号昵称"
            disabled={connected}
            style={{
              background: '#0f172a',
              border: '1px solid rgba(201,164,92,0.45)',
              color: '#f8fafc',
              padding: '8px 12px',
              borderRadius: 7,
              fontSize: '1em',
              width: 170,
            }}
          />
          <input
            value={relayUrl}
            onChange={(e) => setRelayUrl(e.target.value)}
            disabled={connected}
            style={{
              background: '#0f172a',
              border: '1px solid rgba(201,164,92,0.45)',
              color: '#a8b5ca',
              padding: '8px 12px',
              borderRadius: 7,
              fontSize: '1em',
              width: 230,
            }}
          />
          {!connected ? (
            <button className="xx-btn xx-btn-gold" onClick={handleConnectRelay}>
              连接仙盟大厅
            </button>
          ) : (
            <span style={{ color: '#34d399', fontWeight: 700 }}>
              ● 已接入中继 ({localIdRef.current})
            </span>
          )}
        </div>

        {errorMsg && (
          <div
            style={{
              padding: '12px 14px',
              borderRadius: 9,
              background: 'rgba(127, 29, 29, 0.45)',
              border: '1px solid #fb7185',
              color: '#ffe4e6',
              marginBottom: 14,
            }}
          >
            {errorMsg}
            <div style={{ color: '#e2e8f0', marginTop: 6 }}>
              本地多窗口测试指引：先在终端运行 <code>npm run dev:relay</code>，再开 2~4
              个窗口进入本大厅即可同机联机测试夺宝与关房主自动迁移！
            </div>
          </div>
        )}

        {/* 公开房间检索与快速匹配区 */}
        {connected && !currentLobby && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
              <span style={{ color: '#e2e8f0' }}>入场流派：</span>
              {LINEAGES.map((lid) => (
                <button
                  key={lid}
                  className={`xx-btn ${selectedLineage === lid ? 'xx-btn-gold' : ''}`}
                  style={{ padding: '5px 12px' }}
                  onClick={() => setSelectedLineage(lid)}
                >
                  {bundle.lineages[lid]?.name}
                </button>
              ))}
            </div>

            <div style={{ display: 'flex', gap: 10 }}>
              <button
                className="xx-btn xx-btn-gold"
                onClick={() => transportRef.current?.quickMatch(selectedLineage)}
              >
                ⚡ {bundle.ui.quickMatch}
              </button>
              <button
                className="xx-btn xx-btn-jade"
                onClick={() => transportRef.current?.createLobby(selectedLineage, 4)}
              >
                + 创建公开房间
              </button>
              <button className="xx-btn" onClick={() => transportRef.current?.requestLobbyList()}>
                刷新列表
              </button>
            </div>

            <div className="xx-panel-card">
              <div className="xx-panel-header">
                <span>公开仙盟房间列表 ({lobbies.length})</span>
              </div>
              {lobbies.length === 0 ? (
                <div style={{ color: '#94a3b8', padding: '14px 0' }}>
                  当前暂无公开房间，点击上方「快速匹配」或「创建公开房间」即可开房。
                </div>
              ) : (
                lobbies.map((item) => (
                  <div
                    key={item.lobbyId}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      padding: '10px 12px',
                      borderRadius: 8,
                      background: 'rgba(15, 23, 42, 0.8)',
                    }}
                  >
                    <span>
                      <strong>{item.lobbyId}</strong> · 房主：{item.hostName} ({item.playerCount}/
                      {item.maxPlayers}) [{item.status === 'waiting' ? '招募中' : '对局中'}]
                    </span>
                    <button
                      className="xx-btn xx-btn-gold"
                      onClick={() => transportRef.current?.joinLobby(item.lobbyId, selectedLineage)}
                    >
                      {item.status === 'waiting' ? '加入仙盟' : '断线重连'}
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {/* 房间内四席位准备室 */}
        {connected && currentLobby && (
          <div className="xx-panel-card" style={{ marginTop: 12 }}>
            <div className="xx-panel-header">
              <span>
                房间【{currentLobby.lobbyId}】准备室 ({currentLobby.seats.length}/
                {currentLobby.maxPlayers})
              </span>
              <span style={{ color: '#a8b5ca' }}>至少 2 名修士即可开启对局</span>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {currentLobby.seats.map((s, idx) => (
                <div
                  key={s.playerId}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    padding: '10px 14px',
                    borderRadius: 8,
                    background: 'rgba(15, 23, 42, 0.85)',
                    border:
                      s.playerId === localIdRef.current
                        ? '1.5px solid #facc15'
                        : '1px solid rgba(148,163,184,0.22)',
                  }}
                >
                  <span>
                    席位 {idx + 1}：<strong>{s.name}</strong>{' '}
                    {s.playerId === currentLobby.hostId ? '👑(房主)' : ''}{' '}
                    {s.isBot ? '🤖(AI)' : ''}
                  </span>
                  <span style={{ color: '#fde68a', fontWeight: 700 }}>
                    {bundle.lineages[s.lineageId]?.name}《{bundle.lineages[s.lineageId]?.artName}》
                  </span>
                </div>
              ))}
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 8 }}>
              <span style={{ color: '#a8b5ca', alignSelf: 'center' }}>切换你的流派：</span>
              {LINEAGES.map((lid) => (
                <button
                  key={lid}
                  className="xx-btn"
                  style={{ padding: '5px 11px' }}
                  onClick={() => transportRef.current?.selectLineage(lid)}
                >
                  {bundle.lineages[lid]?.name}
                </button>
              ))}
            </div>

            {/* 房主专属控制区：仅当本机 localId 等于房间当前 hostId 时开放补入 AI 道童（自动挑未占用流派）与正式开局印章 */}
            {currentLobby.hostId === localIdRef.current && (
              <div style={{ display: 'flex', gap: 12, marginTop: 12 }}>
                {currentLobby.seats.length < currentLobby.maxPlayers && (
                  <button
                    className="xx-btn"
                    onClick={() => {
                      const used = new Set(currentLobby.seats.map((s) => s.lineageId));
                      const pick = LINEAGES.find((l) => !used.has(l)) ?? 'ti';
                      transportRef.current?.addBotToLobby(pick);
                    }}
                  >
                    + 补入 1 名 AI 道童
                  </button>
                )}
                <button
                  className="xx-btn xx-btn-gold"
                  disabled={currentLobby.seats.length < 2}
                  onClick={() => transportRef.current?.startMatchAsHost()}
                >
                  ⚔️ 开启大道争锋 ({currentLobby.seats.length}人局)
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
