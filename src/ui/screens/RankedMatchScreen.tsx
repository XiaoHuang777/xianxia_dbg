// 「论道天梯」六大修真段位匹配与 20s 智能补位保护大屏（src/ui/screens/RankedMatchScreen.tsx，L6 界面层）。
// 核心匹配保障（对应商业化完整游戏计划模块 5）：
// 1. 清晰展示凡人 -> 练气士 -> 筑基真人 -> 金丹宗师 -> 元婴老祖 -> 化神天尊六大段位晋级梯队与道星规则；
// 2. 启动匹配后优先检索在线天梯真人房间；为解决独立策略桌游在非高峰时段“排不到人干等退游”的行业顽疾，
//    寻访满 20 秒（或离线未开启中继时一键直达）自动解锁【补入同段位拟真道友立即开局】，保证玩家在任何时段均能畅享激烈冲段！
//
// 论道天梯段位体系、匹配状态机与连接生命周期设计详解：
// 1. 六境段位与护航记星规则（与 `src/data/profile-store.ts` `RANK_TIER_META` 严格同源）：
//    - 段位序列：`凡人(3★) -> 练气士(4★) -> 筑基真人(5★) -> 金丹宗师(5★) -> 元婴老祖(6★) -> 化神天尊(∞★)`；
//    - 标准 4 人混战名次结算：第 1 名 `+2★`、第 2 名 `+1★`、第 3 名 `0★`（保星）、第 4 名 `-1★`；
//    - 新手零挫败保护：处于【凡人】与【练气士】前两大段位时拥有天道护体不掉段保护（0 星战败维持 0 星），鼓励新道友大胆尝试不同流派冲上筑基拿限定仙环头像框。
// 2. 在线匹配与同段位拟真 AI 补位双轨闭环：
//    - 点击【🏆 开启论道天梯寻访】后，客户端生成独立会话标识连接中继天梯专用池（`t.quickMatch(selectedLineage, true)`，与普通万界仙盟休闲房物理隔离）；
//    - 若实时匹配凑满 4 名真人道友，担任房主的客户端立即自动触发 `t.startMatchAsHost()` 全员同步切入牌桌；
//    - 若当前处于离线单机试玩环境（`relayOnline === false`）或在线寻访超过黄金等待窗口（3s 起开放快捷按钮、满 20s 弹出高亮推荐横幅），
//      玩家可随时点击【⚡ 补入同段位拟真道友立即开局】：
//      `mapRankTierToDifficulty` 自动按玩家当前段位匹配等价强度的 AI 对手（凡人/练气 -> 标准博弈 `normal`；筑基/金丹 -> 宗师算路 `hard`；元婴/化神 -> 九天劫数 `tribulation`），
//      且完局后 100% 正常走 `mode: 'ranked'` 结算天梯道星升降与赛季成就！
// 3. 连接句柄无损移交锁（`handedOffRef`）：
//    - 若玩家在寻访途中点击【取消寻访】或返回主殿，`handedOffRef.current` 为 `false`，组件清理钩子自动调用 `wsRef.current?.disconnect()` 从天梯等待队列注销席位；
//    - 一旦在线凑齐开局收到首包 `StateSyncEnvelope`，先置 `handedOffRef.current = true` 再回调 `onStartOnlineRanked(t, env)`，保证活跃长连接平稳移交给 `<GameTable />`。
// 4. 六境段位与拟真补位 AI 强度精细映射规则（`mapRankTierToDifficulty`）：
//    - `mortal（凡人）` / `lianqi（练气士）`     -> 匹配 `normal`（江湖历练标准 AI），让初入天梯的玩家在公平有来有回的节奏中熟悉四人抢草与坊市叫价；
//    - `zhuji（筑基真人）` / `jiedan（金丹宗师）` -> 匹配 `hard`（大荒争锋宗师 AI），对手具备极强的杀人夺宝算路与围猎元婴护道者意识；
//    - `yuanying（元婴老祖）` / `huashen（化神天尊）` -> 匹配 `tribulation`（九天劫数巅峰 AI + 一阶凶煞词条），检验顶尖玩家的洗髓提纯极限与暗藏纳戒博弈功底！
// 5. 段位荣誉激励闭环：
//    - 首次晋升至【筑基真人】段位时，赛后结算自动触发 `ACH_RANK_ZHUJI` 解锁限定【论道仙环】发光头像框；
//    - 寻访计时器（`elapsedSec`）采用受控 1000ms `setInterval` 驱动，在退出或取消寻访时即时销毁定时器防止后台空转。
// 6. UI 锁定防重入保护：
//    - 当 `searching === true` 处于寻道队列期间，顶栏【← 返回主殿】按钮与六大流派切换按钮均自动置 `disabled`，
//      引导玩家若需改换流派先点【取消寻访】安全退队后再重选，避免握手瞬间改流派导致房主与客机席位元数据不一致。
// 7. 六大段位星级渲染算法细节（星槽可视化）：
//    - 对于玩家当前正身处的段位（`active === true`），卡片下方以实心金星 `★` 与空心星 `☆` 直观拼出晋级进度（如练气士 2/4 星渲染为 `★★☆☆`）；
//    - 对于最高传奇段位【化神天尊】（`maxStars = 99`），未到达时简洁渲染 `∞★` 无上限巅峰标志，到达后按上限钳制美观展示星徽；
//    - 每个段位各自绑定专属修真色彩（凡人素灰 `#94a3b8` -> 练气天青 `#38bdf8` -> 筑基翠玉 `#34d399` -> 金丹炽金 `#fbbf24` -> 元婴紫霄 `#c084fc` -> 化神丹砂 `#fb7185`）。
// 8. 在线天梯自动满员开局逻辑（零手点等待）：
//    - 不同于休闲仙盟大厅可由房主决定 2 人或 3 人提前开局，论道天梯统一采用标准 4 人混战局以确保 `+2 / +1 / 0 / -1` 四档记星数学零和平衡；
//    - 因此当 `t.onLobbyDetail` 侦测到天梯等待房 `lobby.seats.length >= 4` 且本机担任房主（`lobby.hostId === localId`）时，自动调用 `t.startMatchAsHost()` 秒进星盘！
// 9. 离线环境零报错无感体验（`relayOnline === false`）：
//    - 当单机玩家未启动本地中继或无外网连接时点击寻访，`try / catch` 静默捕获 WebSocket 连接异常并置 `relayOnline = false`，
//      立即在面板直接亮出【⚡ 补入同段位拟真道友立即开局】金印按钮，绝不抛红字报错阻断单人冲段体验！

import React, { useEffect, useRef, useState } from 'react';
import { getBundle } from '../../data/i18n';
import { getProfileSync, RANK_TIER_META } from '../../data/profile-store';
import { DevWsTransport } from '../../net/dev-ws-transport';
import { audioBus } from '../../presentation/audio/audio-bus';
import type { DaoRankTier } from '../../shared/profile';
import type { GameTransport, SaveSnapshot, StateSyncEnvelope } from '../../shared/transport';
import type { AiDifficulty, LineageId, LocaleCode } from '../../shared/types';

export interface RankedMatchScreenProps {
  locale: LocaleCode;
  savedRankedSnapshot?: SaveSnapshot | null;
  onResumeRankedSave?: () => void;
  onStartOnlineRanked: (transport: GameTransport, env: StateSyncEnvelope) => void;
  onStartAiFilledRanked: (cfg: { humanLineage: LineageId; difficulty: AiDifficulty }) => void;
  onBack: () => void;
}

const LINEAGES: LineageId[] = ['jian', 'ti', 'dan', 'mo', 'zhen', 'qi'];

/** 将玩家当前天梯段位映射为同水平拟真 AI 道行档位（凡人/练气 -> 筑基标准；筑基/金丹 -> 金丹老祖；元婴/化神 -> 元婴天劫） */
function mapRankTierToDifficulty(tier: DaoRankTier): AiDifficulty {
  if (tier === 'mortal' || tier === 'lianqi') return 'normal';
  if (tier === 'zhuji' || tier === 'jiedan') return 'hard';
  return 'tribulation';
}

export const RankedMatchScreen: React.FC<RankedMatchScreenProps> = ({
  locale,
  savedRankedSnapshot,
  onResumeRankedSave,
  onStartOnlineRanked,
  onStartAiFilledRanked,
  onBack,
}) => {
  const isZh = locale === 'zh-CN';
  const bundle = getBundle(locale);
  // 读取玩家最新天梯段位与星数，用于点亮六境阶梯卡片并决定 20s 补位对手的拟真道行强度
  const profile = getProfileSync();
  const curRank = RANK_TIER_META.find((r) => r.id === profile.rankTier) ?? RANK_TIER_META[0];

  const [selectedLineage, setSelectedLineage] = useState<LineageId>('jian');
  const [searching, setSearching] = useState(false);
  // 已进入寻道队列的累计等待秒数（满 `>= 20` 秒或检测到本地离线时，立刻解锁同段位拟真道友补位秒开按钮）
  const [elapsedSec, setElapsedSec] = useState(0);
  // 当前在线天梯等待房已汇聚的真人道友人数（满 4 人由房主自动触发发牌开局）
  const [peerCount, setPeerCount] = useState(1);
  // 在线中继探测三态：`null` 尚未探测、`true` 在线寻访中、`false` 未连中继（直接开放离线天梯补位冲星）
  const [relayOnline, setRelayOnline] = useState<boolean | null>(null);

  const wsRef = useRef<DevWsTransport | null>(null);
  // WebSocket 移交保护锁：收到在线天梯开局首包 `onSync` 后置为 `true`，防止本屏卸载时误断活跃对局连接
  const handedOffRef = useRef(false);

  // 组件卸载清理：若玩家在寻道中途取消或返回主殿，主动断开天梯排队套接字退出匹配池
  useEffect(() => {
    return () => {
      if (!handedOffRef.current) {
        wsRef.current?.disconnect();
      }
    };
  }, []);

  // 寻道计时器：仅在 `searching === true` 期间每秒递增 `elapsedSec`，驱动 20 秒超时保护开关
  useEffect(() => {
    if (!searching) return;
    const timer = setInterval(() => {
      setElapsedSec((s) => s + 1);
    }, 1000);
    return () => clearInterval(timer);
  }, [searching]);

  // 开启论道天梯寻道队列：尝试接入在线中继天梯池，若凑满 4 名真人则由房主自动开局
  const handleStartQueue = async () => {
    audioBus.play('ui_click');
    setSearching(true);
    setElapsedSec(0);
    setPeerCount(1);

    wsRef.current?.disconnect();
    const localId = `rank_${Math.floor(1000 + Math.random() * 9000)}`;
    const t = new DevWsTransport(localId, profile.daoName);
    wsRef.current = t;

    const unsubDetail = t.onLobbyDetail((lobby) => {
      setPeerCount(lobby.seats.length);
      if (lobby.status === 'waiting' && lobby.hostId === localId && lobby.seats.length >= 4) {
        t.startMatchAsHost();
      }
    });
    // 首帧移交牌桌瞬间注销排队期回调，杜绝局内每帧重复触发顶层 onStartOnlineRanked 重置状态
    const unsubSync = t.onSync((env) => {
      unsubSync();
      unsubDetail();
      handedOffRef.current = true;
      onStartOnlineRanked(t, env);
    });

    try {
      await t.connect();
      setRelayOnline(true);
      t.quickMatch(selectedLineage, true);
    } catch {
      setRelayOnline(false);
    }
  };

  // 主动取消寻道队列：立即断开未开局的天梯房间连接并复位秒表，恢复流派切换与返回主殿按钮
  const handleCancelQueue = () => {
    wsRef.current?.disconnect();
    wsRef.current = null;
    setSearching(false);
    setElapsedSec(0);
  };

  // 20 秒防鬼服智能补位开局：释放排队套接字后，按玩家当前天梯段位匹配同强度且拥有独立仙侠道号的 3 名拟真对手即刻开赛
  const handleFillAiAndStart = () => {
    audioBus.play('realm_up');
    wsRef.current?.disconnect();
    wsRef.current = null;
    onStartAiFilledRanked({
      humanLineage: selectedLineage,
      difficulty: mapRankTierToDifficulty(profile.rankTier),
    });
  };

  return (
    <div className="xx-menu-screen">
      <div
        className="xx-menu-box"
        style={{ width: 'min(calc(1020 * var(--u)), 95vw)', display: 'flex', flexDirection: 'column', gap: 16 }}
      >
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            borderBottom: '1px solid rgba(201,164,92,0.34)',
            paddingBottom: 10,
          }}
        >
          <div>
            <h2 style={{ margin: 0, color: '#facc15', fontFamily: 'var(--font-serif)' }}>
              🏆 {isZh ? '论道天梯 · 六境问剑榜' : 'Ranked Ladder · Six Realms Contention'}
            </h2>
            <div style={{ fontSize: 'calc(12.5 * var(--u))', color: 'var(--text-secondary)', marginTop: 2 }}>
              {isZh
                ? '标准 4 人混战记星制：魁首 +2★ ｜ 次席 +1★ ｜ 第三名 0★ ｜ 末席 -1★（凡人与练气段位享受不掉段保护）'
                : '4P Ranked Rules: 1st +2★ | 2nd +1★ | 3rd 0★ | 4th -1★ (Mortal & Qi Disciple tier protection)'}
            </div>
          </div>
          <button className="xx-btn" onClick={onBack} disabled={searching}>
            ← {isZh ? '返回主殿' : 'Back'}
          </button>
        </div>

        {/* 未完结天梯补位对局独立续玩入口（与主殿普通单机秘境存档物理分槽，互不覆盖） */}
        {savedRankedSnapshot && onResumeRankedSave && !searching && (
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: 12,
              background: 'rgba(120, 83, 20, 0.34)',
              border: '1.5px solid #facc15',
              borderRadius: 10,
              padding: '10px 16px',
            }}
          >
            <div style={{ color: '#fef08a', fontWeight: 700 }}>
              📜{' '}
              {isZh
                ? `检测到未完结的天梯对局（第 ${savedRankedSnapshot.fullState.round} 轮 · 与单机秘境独立保存）`
                : `Unfinished Ranked match found (Round ${savedRankedSnapshot.fullState.round})`}
            </div>
            <button className="xx-btn xx-btn-gold" onClick={onResumeRankedSave}>
              🏆 {isZh ? '继续未完天梯对局' : 'Resume Ranked Match'}
            </button>
          </div>
        )}

        {/* 六大修真段位阶梯总览 */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(6, 1fr)', gap: 8 }}>
          {RANK_TIER_META.map((tier) => {
            const active = tier.id === profile.rankTier;
            return (
              <div
                key={tier.id}
                style={{
                  background: active
                    ? 'linear-gradient(165deg, rgba(46, 35, 14, 0.85), rgba(16, 62, 76, 0.95))'
                    : 'rgba(16, 62, 76, 0.72)',
                  border: `${active ? '2px' : '1px'} solid ${active ? tier.color : 'rgba(148,163,184,0.22)'}`,
                  borderRadius: 10,
                  padding: '10px 8px',
                  textAlign: 'center',
                }}
              >
                <div style={{ fontWeight: 800, color: tier.color }}>
                  {isZh ? tier.zh : tier.en}
                </div>
                <div style={{ fontSize: '0.84em', color: '#fde68a', marginTop: 4 }}>
                  {active
                    ? `${'★'.repeat(Math.min(6, profile.rankStars))}${'☆'.repeat(
                        Math.max(0, Math.min(6, tier.maxStars) - profile.rankStars),
                      )}`
                    : tier.maxStars >= 99
                      ? '∞★'
                      : `${tier.maxStars}★`}
                </div>
              </div>
            );
          })}
        </div>

        {/* 本局出战流派选择 */}
        <div className="xx-panel-card">
          <div className="xx-panel-header">
            <span>
              ⚔️ {isZh ? '择定本场冲段流派' : 'Select Ranked Lineage'}（
              {isZh ? `当前段位：${curRank.zh} ${profile.rankStars}★` : `${curRank.en} ${profile.rankStars}★`}
              ）
            </span>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(6, 1fr)', gap: 8 }}>
            {LINEAGES.map((lid) => {
              const lt = bundle.lineages[lid];
              return (
                <button
                  key={lid}
                  className={`xx-btn ${selectedLineage === lid ? 'xx-btn-gold' : ''}`}
                  disabled={searching}
                  style={{ flexDirection: 'column', padding: '10px 8px' }}
                  onClick={() => setSelectedLineage(lid)}
                >
                  <strong>{lt?.name}</strong>
                  <span style={{ fontSize: '0.78em', color: '#cbd5e1' }}>《{lt?.artName}》</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* 匹配状态台与 20 秒智能补位保护 */}
        <div
          style={{
            background: 'rgba(16, 62, 76, 0.88)',
            border: '1.5px solid rgba(56, 189, 248, 0.45)',
            borderRadius: 12,
            padding: '18px 20px',
            textAlign: 'center',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: 12,
          }}
        >
          {!searching ? (
            <>
              <div style={{ color: '#cbd5e1', fontSize: '0.96em' }}>
                {isZh
                  ? '冲上【筑基真人】与【元婴老祖】段位将永久解锁洞府限定称号与论道仙环头像框！'
                  : 'Reach Foundation True & Nascent Ancestor to unlock exclusiveRanked cosmetics!'}
              </div>
              <button
                className="xx-btn xx-btn-gold"
                style={{ padding: '13px 34px', fontSize: '1.14em' }}
                onClick={() => void handleStartQueue()}
              >
                🏆 {isZh ? '开启论道天梯寻访' : 'Find Ranked Match'}
              </button>
            </>
          ) : (
            <>
              <div style={{ fontSize: '1.15em', fontWeight: 800, color: '#7dd3fc' }}>
                ⏳{' '}
                {isZh
                  ? `正在太虚灵脉寻访同段位道友… 已等待 ${elapsedSec}s（当前入座 ${peerCount}/4）`
                  : `Searching for Ranked Daoists… ${elapsedSec}s (${peerCount}/4)`}
              </div>

              {relayOnline === false && (
                <div style={{ fontSize: '0.88em', color: '#fde68a' }}>
                  {isZh
                    ? '检测到当前处于离线/未连中继环境，可直接开启同段位拟真天梯定级赛！'
                    : 'Offline mode detected — you can immediately start a same-tier simulated Ranked match!'}
                </div>
              )}

              {(elapsedSec >= 20 || relayOnline === false) && (
                <div
                  style={{
                    background: 'rgba(120, 83, 20, 0.35)',
                    border: '1px solid #facc15',
                    borderRadius: 9,
                    padding: '10px 16px',
                    color: '#fef08a',
                    fontSize: '0.92em',
                  }}
                >
                  {isZh
                    ? `寻访已满 ${Math.max(20, elapsedSec)} 秒：你可以继续等待在线真人，或立即补入与【${curRank.zh}】同水平的拟真修士开战（正常结算天梯道星）！`
                    : '20s reached: Keep waiting for live players, or fill remaining seats with same-tier AI to start immediately!'}
                </div>
              )}

              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, justifyContent: 'center' }}>
                {(elapsedSec >= 20 || relayOnline === false || elapsedSec >= 3) && (
                  <button
                    className="xx-btn xx-btn-gold"
                    style={{ padding: '10px 20px' }}
                    onClick={handleFillAiAndStart}
                  >
                    ⚡{' '}
                    {isZh
                      ? `补入同段位拟真道友立即开局 (${curRank.zh})`
                      : `Fill Same-Tier AI & Start Now`}
                  </button>
                )}
                <button className="xx-btn" onClick={handleCancelQueue}>
                  {isZh ? '取消寻访' : 'Cancel Queue'}
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
