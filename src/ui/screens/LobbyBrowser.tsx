// 万界仙盟公开联机大厅、4 位密令好友房与四席位准备室屏幕（src/ui/screens/LobbyBrowser.tsx，L6 界面层）。
// 商业化升级要点（v0.3.0）：
// 1. 新增 4 位数字房间密令（Passcode）支持：玩家既可创建公开洞府，也可设定 4 位密令（如 8866）开启私密好友房，好友输入 4 位密令即可一键精准入座（快速匹配池自动跳过密令房防路人误闯）；
// 2. 完整保留 handedOffRef 连接无损移交锁、掉线 30s AI 托管重连与房主掉线顺位迁移（Host Migration）。
// 万界仙盟联机大厅双阶段状态机、4 位密令隐私保护与同机多窗口联调全指南：
// 1. 本地同机 2~4 窗口真实联机验证流程（无需多台电脑或多个 Steam 账号）：
//    - 第一步：在终端运行 `npm run dev:relay` 启动本地零逻辑轻量中继服（默认监听 `ws://127.0.0.1:8787`）；
//    - 第二步：运行 `npm run dev` 打开 2~4 个浏览器窗口进入【🌐 万界仙盟】，每个窗口在初始化时由 `localIdRef` 自动生成互不冲突的独立席位 ID（如 `peer_3419`）；
//    - 第三步：1 号窗口可点【+ 创建公开房间】或输入 4 位数字点【🔒 设密建好友房】，其余窗口在列表点加入或直接输入 4 位密令点【🔑 凭密令入房】；
//    - 第四步：开局后即可跨窗口真实体验暗藏纳戒防透视（无法看到对手未翻开的战斗法宝）、场外跳过下回合杀人夺宝、宗门遁令 1D6 突围、6 句仙侠快捷传音气泡，
//      以及直接关掉 1 号房主窗口时 2 号顺位窗口零丢牌自动继承皇冠（`👑`）并将原房主切为 `(托管)` 的高可用房主迁移！
// 2. 4 位数字房间密令（Passcode）交互与防嗅探设计：
//    - 输入框强制做 `/[^\d]/g` 纯数字清洗并钳制 4 位长度（如 `"0042"`、`"8866"`），未满 4 位时创建/密令入房按钮自动置灰防呆；
//    - 服务端与协议层绝不在广播的房间列表中下发明文密码，仅标记 `hasPasscode: true`（列表渲染 `🔒` 锁头图标），路人点快速匹配时自动绕开所有加锁好友房；
//    - 好友入房支持两条便捷路径：① 无需在长列表翻找房间名，直接在上方输入 4 位密令点【🔑 凭密令入房】一步直达；② 先填好 4 位密令再点击列表中的对应 `🔒` 房间；
//    - 若输错密令或目标房间已开局，中继服单播返回 `LOBBY_ERROR`，界面顶部以醒目赤红横幅温和提示具体原因而不断开已有连接。
// 3. 准备室四席位混编与角色名规范：
//    - 准备室内的每位真人玩家可随时切换自己的开局修仙流派（实时广播 `SELECT_LINEAGE`）；
//    - 房主（`currentLobby.hostId === localIdRef.current`）在真人不足 4 人时可点击【+ 补入 1 名 AI 修士】，自动挑选尚未被占用的流派并赋予“韩立 / 厉飞雨 / 南宫婉”等独立道号，
//      彻底杜绝旧版“傀儡道童”或用流派名充当人名造成的棋盘识别混乱；
//    - 开局防呆：总入座人数 `< 2` 时【⚔️ 开启大道争锋】主印章保持禁用态，满 2~4 人后点击即刻在本机拉起开启了 `75s/15s` 防烧绳保护的权威 `RoomController`！
// 4. 连接句柄所有权移交锁（`handedOffRef` 关键踩坑防护）：
//    - 若玩家仅在大厅浏览或准备室半途点击【← 返回太虚主殿】，`handedOffRef.current` 仍为 `false`，React 卸载清理函数立即调用 `transportRef.current?.disconnect()` 关闭套接字，
//      通知中继服摘除该离开者的等待席位（若离开者是房主则自动将准备室房主顺延给下一位真人）；
//    - 一旦房主点击开局（或掉线玩家点击 `playing` 房间的【断线重连】）收到首包权威同步帧 `onSync(envelope)`，必须先置 `handedOffRef.current = true` 再切入 `<GameTable />`，
//      防止大厅组件卸载时误把正在移交给牌桌使用的活跃 WebSocket 信道关断！
// 5. 大厅房间列表过滤与状态语义说明：
//    - 天梯分池过滤：`t.onLobbyList(list => setLobbies(list.filter(l => !l.isRanked)))` 自动隐藏由「论道天梯」自动创建的冲段房间，保持万界仙盟列表清爽纯粹；
//    - 图标语义区分：设有 4 位数字密令的好友房前置 `🔒` 锁标，完全公开的仙盟房间前置 `🌐` 图标；
//    - 状态按钮自适应：处于 `waiting` 招募期的公开房显示【加入仙盟】，加锁房显示【带密令加入】（读取上方密令输入框的值校验入房）；
//      处于 `playing` 对局进行期的房间显示【断线重连】，供此前因刷新页面或闪断掉线的原席位玩家凭相同 `playerId` 一键夺回 AI 托管权！
// 6. 中继未启动时的开发者自愈引导：
//    - 若玩家在本地网页试玩模式下尚未开启 `npm run dev:relay` 便点击【连接仙盟大厅】，`handleConnectRelay` 捕获握手异常后不会白屏或卡死在 `connecting`，
//      而是立即复位 `connected = false` 并在红框内打印一行可直接复制运行的终端启动指令，中继启动后再次点击同一按钮即可秒通。
// 7. 身份锁定防错设计：
//    - 在尚未连接中继前（`!connected`），允许自由编辑本次入场的道号昵称与目标中继 WebSocket 地址（支持局域网联调填写同伴内网 IP，如 `ws://192.168.1.8:8787`）；
//    - 一旦握手成功（`connected === true`），道号与地址输入框自动置 `disabled` 锁定，杜绝入座准备室后中途篡改名字导致房主与客机名单错位。
// 8. 准备室流派错位补全策略：
//    - 房主每次点击【+ 补入 1 名 AI 修士】时，前端先扫描 `currentLobby.seats` 已选流派集合 `used`，优先从 `LINEAGES` 中挑选尚未出场的流派发送 `ADD_BOT_SEAT`，
//      确保 2 名真人好友带 2 名 AI 开局时，场上依然拥有 4 个不同宗门互博的丰富战术生态。
// 9. 双语全面覆盖：
//    - 从连接栏、4 位密令占位提示、房间招募状态到准备室防烧绳说明均支持 `zh-CN / en-US` 双语动态切换。
// 10. 仙盟大厅三类入房通道参数构造与交互防呆矩阵：
//    - 通道一【⚡ 快速匹配】：调用 `quickMatch(selectedLineage, false)`，无需选房号、自动跳过所有加密房与天梯房，有空位即入、无空位即自建 4 人公开房；
//    - 通道二【🔒 设密建好友房】：当 `createPasscode.length === 4`（严格 4 位纯数字）时点亮按钮，建房成功后准备室顶栏直接向房主本人回显 `好友密令: XXXX`，方便口头报给微信/语音好友；
//    - 通道三【🔑 凭密令入房】：好友无需在几十个房间列表里滚屏查找，直接在顶部输入房主告知的 4 位数字点击按钮，中继服自动定位该密令对应的招募房一步拉入准备室！
// 11. 断线重连（Reconnect）与房主顺位迁移（Host Migration）实战表现备忘：
//    - 场景 A（普通客机闪断重连）：客机在对局途中意外刷新页面或网络闪断后，30 秒内重连可无缝接回手操，超过 30 秒则由当前房主 AI 临时托管代打不卡局；
//      重返本大厅在列表中找到状态为 `[对局中]` 的原房间点击【断线重连】，房主立即解除 `(托管)` 标记并推送最新专属脱敏视图；
//    - 场景 B（房主本人意外关窗掉线）：其余在线客机无需退回大厅重开！原房主连接断开的同一毫秒，中继广播 `PEER_DISCONNECTED(wasHost=true)`，
//      第一顺位存活客机的 `DevWsTransport` 自动解封私有缓存的 `MigrationCheckpoint` 原地重建权威 `RoomController` 并广播 `stateVersion + 1` 新帧，牌桌顶栏 `👑` 皇冠自动移交，整局丝滑继续！
// 12. 协议报文与视图安全隔离契约：
//    - 本组件仅订阅轻量级的 `PublicLobbySummary[]` 与 `DevLobbyDetail`（仅含席位昵称、流派与 `hasPasscode` 布尔值）；
//    - 真正的卡牌牌序与手牌仅在房主点击【⚔️ 开启大道争锋】实例化 `RoomController` 后点对点加密/脱敏单播，准备室阶段零游戏状态暴露。
// 13. 组件状态清理幂等性：
//    - 重复点击【连接仙盟大厅】切换自定义内网中继地址前，首行必定执行 `transportRef.current?.disconnect()` 关闭旧连接并清空旧错误提示 `setErrorMsg(null)`。

import React, { useEffect, useRef, useState } from 'react';
import { getBundle } from '../../data/i18n';
import { DevWsTransport, type DevLobbyDetail } from '../../net/dev-ws-transport';
import type {
  GameTransport,
  PublicLobbySummary,
  StateSyncEnvelope,
} from '../../shared/transport';
import type { LineageId, LocaleCode } from '../../shared/types';

export interface LobbyBrowserProps {
  defaultPlayerName: string;
  locale?: LocaleCode;
  onMatchStarted: (transport: GameTransport, initialEnvelope: StateSyncEnvelope) => void;
  onBack: () => void;
}

const LINEAGES: LineageId[] = ['jian', 'ti', 'dan', 'mo', 'zhen', 'qi'];

export const LobbyBrowser: React.FC<LobbyBrowserProps> = ({
  defaultPlayerName,
  locale = 'zh-CN',
  onMatchStarted,
  onBack,
}) => {
  const isZh = locale === 'zh-CN';
  const bundle = getBundle(locale);
  const [playerName, setPlayerName] = useState(defaultPlayerName);
  const [selectedLineage, setSelectedLineage] = useState<LineageId>('jian');
  const [relayUrl, setRelayUrl] = useState('ws://127.0.0.1:8787');
  const [createPasscode, setCreatePasscode] = useState('');
  const [joinPasscode, setJoinPasscode] = useState('');
  const [connected, setConnected] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [lobbies, setLobbies] = useState<PublicLobbySummary[]>([]);
  const [currentLobby, setCurrentLobby] = useState<DevLobbyDetail | null>(null);

  const transportRef = useRef<DevWsTransport | null>(null);
  // 为同机多浏览器窗口联调在 sessionStorage 持久化 4 位随机尾号席位标识（既保证 4 个独立标签页互不顶号，又支持单标签页刷新后原号断线重连！）
  const localIdRef = useRef(
    (() => {
      const fallback = `peer_${Math.floor(1000 + Math.random() * 9000)}`;
      try {
        if (typeof window === 'undefined' || !window.sessionStorage) return fallback;
        const cached = window.sessionStorage.getItem('xianxia_online_peer_id');
        if (cached) return cached;
        window.sessionStorage.setItem('xianxia_online_peer_id', fallback);
        return fallback;
      } catch {
        return fallback;
      }
    })(),
  );
  // 连接句柄所有权移交锁：`false` 表示仍在准备室浏览（卸载需断连），`true` 表示已收到首帧 `STATE_SYNC` 移交牌桌接管
  const handedOffRef = useRef(false);

  // 组件卸载清理钩子：仅在尚未移交牌桌时主动关闭 WebSocket，通知中继服释放当前等待席位并顺延房主
  useEffect(() => {
    return () => {
      if (!handedOffRef.current) {
        transportRef.current?.disconnect();
      }
    };
  }, []);

  // 建立 WebSocket 中继连接并绑定公开列表、准备室详情、密令报错与开局首帧四大回调：
  // - `onLobbyList`：过滤掉 `isRanked === true` 的天梯自动匹配房，仅展示公开仙盟与 4 位密令好友房；
  // - `onLobbyDetail`：进入或退出准备室时同步 4 席位名单、房主 ID 与当前房间密令；
  // - `onLobbyError`：密令输错、房间已满或目标房间已开局时单播错误提示，不断开底层套接字；
  // - `onSync`：收到权威 `RoomController` 首包脱敏快照时置 `handedOffRef = true`，无缝切入 `<GameTable />`
  const handleConnectRelay = async () => {
    setErrorMsg(null);
    transportRef.current?.disconnect();
    const t = new DevWsTransport(localIdRef.current, playerName, relayUrl);
    transportRef.current = t;

    const unsubList = t.onLobbyList((list) => setLobbies(list.filter((l) => !l.isRanked)));
    const unsubDetail = t.onLobbyDetail((detail) => {
      setErrorMsg(null);
      setCurrentLobby(detail);
    });
    const unsubErr = t.onLobbyError((msg) => setErrorMsg(msg));
    // 首包权威同步帧到达后立即注销大厅准备期的全部一次性回调，防止局内每帧重复触发 App 层 setMatchMeta 重绘
    const unsubSync = t.onSync((envelope) => {
      unsubSync();
      unsubList();
      unsubDetail();
      unsubErr();
      handedOffRef.current = true;
      onMatchStarted(t, envelope);
    });

    try {
      await t.connect();
      setConnected(true);
    } catch (err) {
      setConnected(false);
      setErrorMsg(err instanceof Error ? err.message : '连接联机大厅失败');
    }
  };

  return (
    <div className="xx-menu-screen">
      <div className="xx-menu-box" style={{ width: 'min(calc(1120 * var(--u)), 96vw)' }}>
        <div className="xx-panel-header" style={{ fontSize: '1.22em', paddingBottom: 10 }}>
          <span>
            🌐 {bundle.ui.onlineLobby}（
            {isZh
              ? '公开仙盟 / 4位密令好友房 / 75s防烧绳 / 自动房主迁移'
              : 'Public Lobbies / 4-Digit Private Room / 75s Rope Timer / Host Migration'}
            ）
          </span>
          <button className="xx-btn" onClick={onBack}>
            ← {isZh ? '返回太虚主殿' : 'Back to Hub'}
          </button>
        </div>

        {/* 顶部中继连接设置栏：未连接前允许自定义道号与局域网/公网 WebSocket 中继地址，握手成功后锁定防串号 */}
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            gap: 10,
            alignItems: 'center',
            margin: '14px 0',
          }}
        >
          <input
            value={playerName}
            onChange={(e) => setPlayerName(e.target.value)}
            placeholder={isZh ? '道号昵称' : 'Dao Name'}
            disabled={connected}
            style={{
              background: '#144a5c',
              border: '1px solid rgba(201,164,92,0.45)',
              color: '#f8fafc',
              padding: '8px 12px',
              borderRadius: 7,
              width: 170,
            }}
          />
          <input
            value={relayUrl}
            onChange={(e) => setRelayUrl(e.target.value)}
            disabled={connected}
            style={{
              background: '#144a5c',
              border: '1px solid rgba(201,164,92,0.45)',
              color: '#a8b5ca',
              padding: '8px 12px',
              borderRadius: 7,
              width: 230,
            }}
          />
          {!connected ? (
            <button className="xx-btn xx-btn-gold" onClick={handleConnectRelay}>
              {isZh ? '连接仙盟大厅' : 'Connect Relay'}
            </button>
          ) : (
            <span style={{ color: '#34d399', fontWeight: 700 }}>
              ● {isZh ? '已接入仙盟中继' : 'Connected'} ({localIdRef.current})
            </span>
          )}
        </div>

        {/* 异常与本地联调指引横幅：捕获中继连接失败或密令校验拒绝（`LOBBY_ERROR`）时原位展示自愈提示 */}
        {errorMsg && (
          <div
            style={{
              padding: '11px 14px',
              borderRadius: 9,
              background: 'rgba(127, 29, 29, 0.48)',
              border: '1px solid #fb7185',
              color: '#ffe4e6',
              marginBottom: 14,
            }}
          >
            {errorMsg}
            {!connected && (
              <div style={{ color: '#e2e8f0', marginTop: 6, fontSize: '0.92em' }}>
                {isZh ? (
                  <>
                    本地多窗口联调指引：先在终端运行 <code>npm run dev:relay</code>，再开 2~4
                    个窗口进入本大厅即可同机联测 4 位密令房、快捷传音与关房主自动迁移！
                  </>
                ) : (
                  <>
                    Local multi-window test: Run <code>npm run dev:relay</code> in terminal first!
                  </>
                )}
              </div>
            )}
          </div>
        )}

        {/* 浏览与创建/加入区：仅在已连上中继且尚未坐入具体准备室（`!currentLobby`）时渲染 */}
        {connected && !currentLobby && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            {/* 入场初始流派预选条：点击快速匹配、创建房间或凭密令入房时携带此流派入座（进准备室后仍可随时改选） */}
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
              <span style={{ color: '#e2e8f0' }}>{isZh ? '入场流派：' : 'Lineage:'}</span>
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

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
              {/* 快速匹配与公开建房双主钮：快速匹配传 `isRanked = false` 自动避开加锁密令房与天梯冲段房 */}
              <button
                className="xx-btn xx-btn-gold"
                onClick={() => transportRef.current?.quickMatch(selectedLineage, false)}
              >
                ⚡ {bundle.ui.quickMatch}
              </button>

              <button
                className="xx-btn xx-btn-jade"
                onClick={() => transportRef.current?.createLobby(selectedLineage, 4)}
              >
                + {isZh ? '创建公开房间' : 'Create Public Room'}
              </button>

              {/* 4 位密令好友房创建栏：正则 `/[^\d]/g` 实时剥离非数字字符并截断 4 位（样例：`"88a69"` -> `"8869"`） */}
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                  background: 'rgba(16, 62, 76,0.85)',
                  border: '1px solid rgba(192,132,252,0.42)',
                  borderRadius: 8,
                  padding: '4px 8px',
                }}
              >
                <input
                  type="text"
                  maxLength={4}
                  placeholder={isZh ? '4位密令' : '4-Code'}
                  value={createPasscode}
                  onChange={(e) => setCreatePasscode(e.target.value.replace(/[^\d]/g, '').slice(0, 4))}
                  style={{
                    width: 72,
                    padding: '4px 8px',
                    borderRadius: 6,
                    border: '1px solid rgba(192,132,252,0.45)',
                    background: '#134656',
                    color: '#f3e8ff',
                    textAlign: 'center',
                    fontFamily: 'monospace',
                  }}
                />
                <button
                  className="xx-btn"
                  disabled={createPasscode.length !== 4}
                  onClick={() =>
                    transportRef.current?.createLobby(selectedLineage, 4, {
                      passcode: createPasscode,
                    })
                  }
                >
                  🔒 {isZh ? '设密建好友房' : 'Create Private'}
                </button>
              </div>

              {/* 4 位密令直进好友房：传入 `lobbyId = undefined` 与 4 位 `joinPasscode`，由中继服按密令哈希直接检索目标招募房 */}
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                  background: 'rgba(16, 62, 76,0.85)',
                  border: '1px solid rgba(250,204,21,0.42)',
                  borderRadius: 8,
                  padding: '4px 8px',
                }}
              >
                <input
                  type="text"
                  maxLength={4}
                  placeholder={isZh ? '输入密令' : 'Enter 4-Code'}
                  value={joinPasscode}
                  onChange={(e) => setJoinPasscode(e.target.value.replace(/[^\d]/g, '').slice(0, 4))}
                  style={{
                    width: 80,
                    padding: '4px 8px',
                    borderRadius: 6,
                    border: '1px solid rgba(250,204,21,0.45)',
                    background: '#134656',
                    color: '#fef08a',
                    textAlign: 'center',
                    fontFamily: 'monospace',
                  }}
                />
                <button
                  className="xx-btn xx-btn-gold"
                  disabled={joinPasscode.length !== 4}
                  onClick={() =>
                    transportRef.current?.joinLobby(undefined, selectedLineage, joinPasscode)
                  }
                >
                  🔑 {isZh ? '凭密令入房' : 'Join by Code'}
                </button>
              </div>

              {/* 手动拉取最新公开房间快照按钮（除自动广播外支持一键强制刷新列表） */}
              <button className="xx-btn" onClick={() => transportRef.current?.requestLobbyList()}>
                🔄 {isZh ? '刷新' : 'Refresh'}
              </button>
            </div>

            {/* 活跃仙盟房间列表：展示房间号、当前人数/上限、是否含 4 位密令锁标，以及按 `waiting/playing` 切换入房或断线重连 */}
            <div className="xx-panel-card">
              <div className="xx-panel-header">
                <span>
                  {isZh ? `仙盟房间列表 (${lobbies.length})` : `Online Lobbies (${lobbies.length})`}
                </span>
              </div>
              {lobbies.length === 0 ? (
                <div style={{ color: '#94a3b8', padding: '14px 0' }}>
                  {isZh
                    ? '当前暂无活跃房间，点击上方「快速匹配」「创建公开房间」或「设密建好友房」即可开局。'
                    : 'No active lobbies. Create a public or 4-digit private room above!'}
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
                      background: 'rgba(16, 62, 76, 0.8)',
                    }}
                  >
                    <span>
                      {item.hasPasscode ? '🔒 ' : '🌐 '}
                      <strong>{item.lobbyId}</strong> · {isZh ? '房主：' : 'Host: '}
                      {item.hostName} ({item.playerCount}/{item.maxPlayers}) [
                      {item.status === 'waiting'
                        ? isZh
                          ? '招募中'
                          : 'Waiting'
                        : isZh
                          ? '对局中'
                          : 'Playing'}
                      ]
                    </span>
                    {/* 入房/重连自适应动作钮：`waiting` 态按是否加密校验 `joinPasscode` 入座，`playing` 态供原掉线席位一键重连夺回控制权 */}
                    <button
                      className="xx-btn xx-btn-gold"
                      onClick={() =>
                        transportRef.current?.joinLobby(
                          item.lobbyId,
                          selectedLineage,
                          item.hasPasscode ? joinPasscode : undefined,
                        )
                      }
                    >
                      {item.status === 'waiting'
                        ? item.hasPasscode
                          ? isZh
                            ? '带密令加入'
                            : 'Join (Code)'
                          : isZh
                            ? '加入仙盟'
                            : 'Join'
                        : isZh
                          ? '断线重连'
                          : 'Reconnect'}
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {/* 房间内四席位准备室：入座成功后取代大厅列表渲染；向房主回显 4 位数字密令（路人不暴露），并实时展示席位流派与 AI 补位 */}
        {connected && currentLobby && (
          <div className="xx-panel-card" style={{ marginTop: 12 }}>
            {/* 准备室头部状态条：展示房间 ID、入座人数/容量上限，以及局内 75s 主回合 / 15s 场外打断防烧绳契约提示 */}
            <div className="xx-panel-header">
              <span>
                {currentLobby.hasPasscode ? '🔒 ' : '🌐 '}
                {isZh ? '房间' : 'Lobby'}【{currentLobby.lobbyId}】({currentLobby.seats.length}/
                {currentLobby.maxPlayers})
                {currentLobby.hasPasscode && createPasscode
                  ? isZh
                    ? ` · 好友密令: ${createPasscode}`
                    : ` · Code: ${createPasscode}`
                  : ''}
              </span>
              <span style={{ color: '#a8b5ca' }}>
                {isZh ? '局内启用 75s 回合 / 15s 中断防烧绳保护' : '75s Turn / 15s Interrupt Rope Active'}
              </span>
            </div>

            {/* 准备室四席位名册：本机席位以鎏金边框高亮，`👑` 标记当前权威房主，`🤖(AI)` 标记房主补入的独立道号电脑修士 */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {currentLobby.seats.map((s, idx) => (
                <div
                  key={s.playerId}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    padding: '10px 14px',
                    borderRadius: 8,
                    background: 'rgba(16, 62, 76, 0.85)',
                    border:
                      s.playerId === localIdRef.current
                        ? '1.5px solid #facc15'
                        : '1px solid rgba(148,163,184,0.22)',
                  }}
                >
                  <span>
                    {isZh ? `席位 ${idx + 1}：` : `Seat ${idx + 1}: `}
                    <strong>{s.name}</strong> {s.playerId === currentLobby.hostId ? '👑' : ''}{' '}
                    {s.isBot ? '🤖(AI)' : ''}
                  </span>
                  <span style={{ color: '#fde68a', fontWeight: 700 }}>
                    {bundle.lineages[s.lineageId]?.name}《{bundle.lineages[s.lineageId]?.artName}》
                  </span>
                </div>
              ))}
            </div>

            {/* 个人流派即时切换栏：点击后向中继服发送 `SELECT_LINEAGE`，全房间准备室成员毫秒级同步刷新功法显示 */}
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 8 }}>
              <span style={{ color: '#a8b5ca', alignSelf: 'center' }}>
                {isZh ? '切换本席流派：' : 'Switch Lineage:'}
              </span>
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

            {/* 房主专属控制区：支持错位补入尚未登场的修仙流派 AI，且在总席位数 `>= 2` 时解锁【开启大道争锋】权威发牌 */}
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
                    + {isZh ? '补入 1 名 AI 修士' : 'Add AI Rival'}
                  </button>
                )}
                <button
                  className="xx-btn xx-btn-gold"
                  disabled={currentLobby.seats.length < 2}
                  onClick={() => transportRef.current?.startMatchAsHost()}
                >
                  ⚔️ {isZh ? `开启大道争锋 (${currentLobby.seats.length}人局)` : `Start Match (${currentLobby.seats.length}P)`}
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
