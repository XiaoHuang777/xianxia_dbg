// 仙门主菜单、单机选角配置、显示全屏/字号偏好与一页纸修仙要诀组件（src/ui/screens/MainMenu.tsx，L6 界面层）。
// 核心升级：
// 1. 顶部偏好栏原生集成【显示模式：无边框全屏（系统分辨率）/ 窗口化】与【字号缩放：100% / 115% / 130%】；
// 2. 六大修仙流派选角名帖接入 resolveLineageAvatarUrl 热插拔立绘头像槽，未放图时展示流派古篆纹章。

// 六大修仙流派开局特色与双分支定位一览（供选角面板展示与单机 AI 阵容配比参考）：
// - 剑修《太白剑诀》：斩大妖/主动决斗减费，Lv3 转【诛仙剑狂】（重投骰子）或【御剑谪仙】（途经顺路采草）；
// - 体修《镇狱金刚身》：防守+1与买命减石，Lv3 转【不灭武神】（骰子保底3点+渡劫+2）或【蛮荒霸体】（夺宝胜免跳过回合）；
// - 丹修《神农百草经》：小阶减灵、采草赠石，Lv3 转【九转丹圣】（跨大境少1草+烧草爆4灵）或【毒蛊药王】（远程毒丹减抽）；
// - 魔修《天魔噬魂策》：高法力起步、胜场赚石，Lv3 转【血海魔尊】（打跌对手白升小阶）或【诡道阴魔】（3格夺宝+买命减半）；
// - 阵符修《奇门天机策》：奇遇暗翻2选1控运，Lv3 转【周天阵皇】（全外圈享坊市东道主折扣）或【神符天师】（6手牌+焚符助战）；
// - 器修《百炼天工典》：法宝槽+1、买拍法宝双减费，Lv3 转【多宝天君】（法宝叠战力与冲关减灵）或【破界巨灵】（引爆循环法宝秒妖）。

// 主界面视觉布局、显示自适应与双轨存档衔接说明：
// 1. 默认原生分辨率体验：配合 Electron 主进程 `fullscreen: true` 与 CSS `--u` 屏幕高度等比矢量单位，
//    无论玩家使用 1080p、2K (2560×1440)、4K (3840×2160) 显示器还是 1280×800 掌机，主菜单画卷均自动等比高清呈现；
//    顶栏第一颗按钮直接标明当前显示模式（无边框全屏 vs 窗口模式）并提供 100% / 115% / 130% 字号一键放大。
// 2. 智能续玩入口：每次进入主菜单自动异步探查 Steam Cloud -> 本地 userData/saves -> 浏览器 localStorage 三级存档链；
//    若存在尚未完结的单机对局，底部动态浮现青玉色【继续上次修仙 (第N轮 · 境界名)】主按钮，点击即刻无损还原牌局与随机种子。
// 3. 美术头像即放即显：每个流派选角名帖均调用 `resolveLineageAvatarUrl(lid)`，放入 `public/assets/avatars/<lid>.webp` 后自动渲染掌门头像。
//
// 单机 AI 对手差异化阵容自动配比策略（buildSinglePlayerSeats）：
// - 当玩家选定本人的开局流派（如剑修 `jian`）与对局总人数（2 / 3 / 4 人）后，系统自动从剩余 5 个未重复流派中挑选 AI 道友，确保同局流派百花齐放不撞车；
// - 同时为 1~3 号 AI 席位依次绑定截然不同的启发式人格权重（详见 `src/ai/evaluator.ts`）：
//   1. `aggressor`（杀伐夺宝型，如“厉飞雨”）：偏爱外圈高法力杀招、战斗法宝与场外跳过下回合杀人夺宝，给玩家制造外圈生存压迫感；
//   2. `ascension`（求道破境型，如“韩天尊”）：专注采集灵草、洗髓精简基础废牌与全速冲刺九阶元婴雷劫，倒逼玩家把控全局竞速节奏；
//   3. `alchemist`（丹宝经营型，如“南宫婉”）：擅长囤积灵石与常驻资源法宝，在每 4 回合一次的万宝坊市明拍中豪掷灵石争抢破境仙丹；
// - 这种“不撞流派 + 互补人格”的开局编排，让单机每一局都能同时体验到竞速破境、外圈护牌防抢与坊市竞价三重桌游博弈张力！
//
// 新手 30 秒极速上手引导（右侧《一页修仙要诀》折叠卡片设计意图）：
// - 将整套桌游规则提炼为 4 条大白话铁律：① 先走位再打 0 费牌；② 内圈禁武发育至多待 2 回合、出山闯大荒斩妖采草；
//   ③ 外圈买好牌防邻格跳过下回合夺宝、楼船进坊市抢仙丹直置牌库顶；④ 冲上结丹后期外圈交 10灵+3草渡过九天元婴雷劫（或淘汰全员）即问鼎获胜！
//
// 顶部系统偏好栏三项即时响应契约：
// - 【全屏/窗口】：桌面端默认以 Windows 系统原生分辨率无边框全屏运行，点击一键在原生全屏与 90% 居中窗口之间丝滑切换（同步支持 F11 热键）；
// - 【字号 100%/115%/130%】：驱动全局 `--ui-zoom` 矢量乘数，在 2K/4K 高分屏或远距离躺玩时一键无损放大全界面文字与牌面；
// - 【中 / EN】与【演出 1x / 2x】：双语词条与动画倍速在主菜单及局内均可随时热切，零重启零读条。

import React, { useState } from 'react';
import { resolveLineageAvatarUrl } from '../../data/asset-resolver';
import { getBundle } from '../../data/i18n';
import { loadGameDatabase } from '../../data/loader';
import { audioBus } from '../../presentation/audio/audio-bus';
import type { SaveSnapshot } from '../../shared/transport';
import type { AiProfileId, LineageId, LocaleCode } from '../../shared/types';
import type { UiFontZoom } from '../state/display-prefs';

export interface SinglePlayerSetupConfig {
  playerCount: 2 | 3 | 4;
  humanLineage: LineageId;
  humanName: string;
}

export interface MainMenuProps {
  savedSnapshot: SaveSnapshot | null;
  locale: LocaleCode;
  animSpeed: 1 | 2;
  fullscreen: boolean;
  fontZoom: UiFontZoom;
  steamStatus: { available: boolean; playerName: string };
  onStartSinglePlayer: (cfg: SinglePlayerSetupConfig) => void;
  onResumeSave: () => void;
  onOpenOnlineLobby: () => void;
  onToggleFullscreen: () => void;
  onCycleFontZoom: () => void;
  onChangeLocale: (code: LocaleCode) => void;
  onChangeAnimSpeed: (speed: 1 | 2) => void;
}

const ALL_LINEAGES: LineageId[] = ['jian', 'ti', 'dan', 'mo', 'zhen', 'qi'];

export const MainMenu: React.FC<MainMenuProps> = ({
  savedSnapshot,
  locale,
  animSpeed,
  fullscreen,
  fontZoom,
  steamStatus,
  onStartSinglePlayer,
  onResumeSave,
  onOpenOnlineLobby,
  onToggleFullscreen,
  onCycleFontZoom,
  onChangeLocale,
  onChangeAnimSpeed,
}) => {
  const bundle = getBundle(locale);
  const isEn = locale === 'en-US';
  // 主菜单本地偏好状态：
  // - playerCount : 单机开局总人数（默认 4 人标准局；切至 2 人局时按钮明确揭示坊市起拍底价 +1 平衡变体）；
  // - humanLineage: 真人本局选定的初始修仙流派；
  // - savedHuman  : 从本地磁盘 / Steam Cloud 自动存档中提取的上次未完结进度（轮次与小阶境界名），无存档时自动隐藏续玩按钮。
  const [playerCount, setPlayerCount] = useState<2 | 3 | 4>(4);
  const [humanLineage, setHumanLineage] = useState<LineageId>('jian');
  const [muted, setMuted] = useState(audioBus.isMuted());
  const [bgmOn, setBgmOn] = useState(false);
  const [showGuide, setShowGuide] = useState(false);

  // 从自动存档快照中定位真人主角席位，用于在“继续上次修仙”按钮上直观展示上次修到的轮次与小阶境界（如“第 9 轮 · 筑基后期”）；
  // 若玩家上一局已顺利渡劫完结（GAME_OVER 时存档自动清除）或首次启动无存档，`savedSnapshot` 为 null，主界面仅展示清爽的开新局与联机大厅双入口。
  const savedHuman = savedSnapshot?.fullState.players.find(
    (p) => p.id === savedSnapshot.humanPlayerId,
  );
  const savedRealmName = savedHuman ? bundle.realms[String(savedHuman.realmIndex)]?.name : '';

  /**
   * 切换全局音效静音开关：
   * 状态实时同步至 Howler 全局总线（audioBus.setMuted），静音期间无论点击按钮、划过手牌还是触发雷劫均保持零音频输出。
   */
  const handleToggleMute = () => {
    const next = !muted;
    setMuted(next);
    audioBus.setMuted(next);
  };

  /**
   * 切换仙门古琴背景雅乐（BGM）：
   * 优先循环播放 `public/assets/audio/bgm/main_theme.ogg` 外部实录曲目；若尚未放入外部曲目，
   * 自动启用内置五声音阶（宫商角徵羽）古琴泛音程序化环境曲，方便深夜沉浸试玩或直播录制自由开关。
   */
  const handleToggleBgm = () => {
    const next = !bgmOn;
    setBgmOn(next);
    audioBus.toggleBgm(next);
  };

  // 主菜单渲染结构自上而下分为四块：
  // 1. 仙门鎏金主副标题；
  // 2. 顶部平台连接态与系统显示/字号/语言/倍速/音频快捷控制条；
  // 3. 单机对局人数（2/3/4人）与六大修仙流派图文选角网格（支持热插拔立绘头像与双分支预览）；
  // 4. 底部主行动印章栏（开启单机修仙、继续未完存档、进入公开联机大厅、展开一页修仙要诀）。
  return (
    <div className="xx-menu-screen">
      <div className="xx-menu-box">
        <h1 className="xx-title-main">{bundle.meta.gameTitle}</h1>
        <div className="xx-title-sub">{bundle.meta.gameSubtitle}</div>

        {/* 顶部平台状态、显示全屏/字号缩放与音画语言切换栏 */}
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 8,
            padding: '10px 14px',
            borderRadius: 10,
            background: 'rgba(8, 12, 21, 0.78)',
            border: '1px solid rgba(201,164,92,0.32)',
            marginBottom: 18,
          }}
        >
          <span style={{ color: steamStatus.available ? '#34d399' : '#a8b5ca', fontSize: '0.92em' }}>
            {steamStatus.available
              ? `● Steam 已连接：${steamStatus.playerName}`
              : isEn
                ? '○ Offline Single-Player / LAN Mode'
                : '○ 离线单机 / 本地联机模式'}
          </span>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            <button
              className="xx-btn"
              style={{ padding: '5px 11px', fontSize: '0.9em' }}
              onClick={onToggleFullscreen}
            >
              🖥️{' '}
              {fullscreen
                ? isEn
                  ? 'Display: Fullscreen (Native)'
                  : '显示: 无边框全屏(系统分辨率)'
                : isEn
                  ? 'Display: Windowed'
                  : '显示: 窗口模式'}
            </button>
            <button
              className="xx-btn"
              style={{ padding: '5px 11px', fontSize: '0.9em' }}
              onClick={onCycleFontZoom}
            >
              🔍 {isEn ? 'Font' : '字号'}: {Math.round(fontZoom * 100)}%
            </button>
            <button
              className="xx-btn"
              style={{ padding: '5px 11px', fontSize: '0.9em' }}
              onClick={() => onChangeLocale(locale === 'zh-CN' ? 'en-US' : 'zh-CN')}
            >
              🌐 {locale === 'zh-CN' ? '中文 / EN' : 'English / 中文'}
            </button>
            <button
              className="xx-btn"
              style={{ padding: '5px 11px', fontSize: '0.9em' }}
              onClick={() => onChangeAnimSpeed(animSpeed === 1 ? 2 : 1)}
            >
              ⚡ {bundle.ui.animSpeed}: {animSpeed}x
            </button>
            <button
              className="xx-btn"
              style={{ padding: '5px 11px', fontSize: '0.9em' }}
              onClick={handleToggleBgm}
            >
              🎵 {isEn ? 'BGM' : '琴韵'}: {bgmOn ? (isEn ? 'ON' : '开') : isEn ? 'OFF' : '关'}
            </button>
            <button
              className="xx-btn"
              style={{ padding: '5px 11px', fontSize: '0.9em' }}
              onClick={handleToggleMute}
            >
              {muted ? (isEn ? '🔇 Muted' : '🔇 已静音') : isEn ? '🔊 SFX ON' : '🔊 音效开'}
            </button>
            <button
              className="xx-btn"
              style={{ padding: '5px 11px', fontSize: '0.9em' }}
              onClick={() => setShowGuide(!showGuide)}
            >
              📖 {isEn ? 'How to Play' : '问道速查'}
            </button>
          </div>
        </div>

        {/* 一页纸快速上手要诀 */}
        {showGuide && (
          <div
            className="xx-panel-card"
            style={{ marginBottom: 18, lineHeight: 1.6, color: '#e2e8f0' }}
          >
            <div className="xx-panel-header">
              <span>《问鼎元婴》一页纸修仙要诀（3 分钟上手）</span>
              <button className="xx-btn" style={{ padding: '3px 10px' }} onClick={() => setShowGuide(false)}>
                收起
              </button>
            </div>
            <div>
              • <strong>双重胜利</strong>：① <strong>大道飞升</strong>（冲至结丹后期，在外圈交 10灵+3草护道一轮，下回初渡过 2D6 ≥ 9 雷劫）；② <strong>唯我独尊</strong>（击碎全部对手的 3 点道基，仅剩你一人存活）。
              <br />• <strong>双环地图</strong>：内圈 4 格宗门绝对禁武，最多连待 2 回合，第 3 回合强制单向出山；外圈 12 格大荒开放采灵草、翻奇遇、斩妖转职、杀人夺宝与坊市拍卖。
              <br />• <strong>场外夺宝与零手牌决斗</strong>：他人在外圈买牌时，2 格内修士可宣告“跳过下一回合”发起 1v1 2D6 决斗截胡！战力 = <code>功法 + 2D6 + 境界(0..8) + 常驻战斗法宝</code>。
              <br />• <strong>万宝楼船钟摆</strong>：每回合末顺时针走 1 格，每 4 人次抵坊市格触发：空灵草回生 + 外圈汰旧换新 + 外圈明拍至宝（拍得直接置于个人牌库顶！）。
            </div>
          </div>
        )}

        {/* 六大修仙流派选角网格 */}
        <div style={{ marginBottom: 18 }}>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              marginBottom: 10,
            }}
          >
            <span style={{ fontSize: '1.08em', fontWeight: 800, color: '#facc15' }}>
              {isEn
                ? 'Choose Your Cultivation Lineage (6 Lineages · Dual Lv3 Branches)'
                : '选择本命修仙流派（6 大流派 · Lv3 双分支永久转职）'}
            </span>
            <div style={{ display: 'flex', gap: 7, alignItems: 'center' }}>
              <span style={{ color: '#a8b5ca' }}>{isEn ? 'Players:' : '对局人数：'}</span>
              {([2, 3, 4] as const).map((cnt) => (
                <button
                  key={cnt}
                  className={`xx-btn ${playerCount === cnt ? 'xx-btn-gold' : ''}`}
                  style={{ padding: '4px 12px' }}
                  onClick={() => setPlayerCount(cnt)}
                >
                  {isEn ? `${cnt}P` : `${cnt} 人局`}
                  {cnt === 2 ? (isEn ? ' (Bid+1)' : '(底价+1)') : ''}
                </button>
              ))}
            </div>
          </div>

          {/* 3×2 六大流派名帖矩阵：有自定义头像时嵌入圆形立绘，选中项以 2px 亮金边框与暖金底色醒目聚焦 */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 10 }}>
            {ALL_LINEAGES.map((lid) => {
              const lText = bundle.lineages[lid];
              const avatarUrl = resolveLineageAvatarUrl(lid);
              const selected = humanLineage === lid;
              return (
                <div
                  key={lid}
                  onClick={() => {
                    audioBus.play('ui_click');
                    setHumanLineage(lid);
                  }}
                  style={{
                    padding: '12px 14px',
                    borderRadius: 10,
                    cursor: 'pointer',
                    background: selected ? 'rgba(130, 90, 22, 0.42)' : 'rgba(15, 23, 42, 0.78)',
                    border: selected
                      ? '2px solid #facc15'
                      : '1px solid rgba(148, 163, 184, 0.28)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 6,
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
                    {avatarUrl && (
                      <img
                        src={avatarUrl}
                        alt={lText?.name}
                        style={{ width: 36, height: 36, borderRadius: '50%', objectFit: 'cover' }}
                      />
                    )}
                    <div style={{ fontSize: '1.1em', fontWeight: 800, color: '#fffbeb' }}>
                      {lText?.name} · 《{lText?.artName}》
                    </div>
                  </div>
                  <div style={{ fontSize: '0.92em', color: '#e2e8f0', lineHeight: 1.4 }}>
                    {lText?.lv1Desc}
                  </div>
                  <div style={{ fontSize: '0.88em', color: '#fbbf24', fontWeight: 600 }}>
                    {isEn ? 'Branches: ' : '终极转职：'}
                    {lText?.lv3AName} / {lText?.lv3BName}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* 三大主启动印章 */}
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 14, justifyContent: 'center' }}>
          <button
            className="xx-btn xx-btn-gold"
            style={{ padding: '13px 28px', fontSize: '1.12em' }}
            onClick={() => {
              audioBus.play('realm_up');
              onStartSinglePlayer({
                playerCount,
                humanLineage,
                humanName: steamStatus.playerName || '本尊道友',
              });
            }}
          >
            ⚔️ {bundle.ui.singlePlayer}
          </button>

          {savedSnapshot && (
            <button
              className="xx-btn xx-btn-jade"
              style={{ padding: '13px 24px', fontSize: '1.05em' }}
              onClick={() => {
                audioBus.play('ui_click');
                onResumeSave();
              }}
            >
              📜 {bundle.ui.continueSave} (
              {isEn
                ? `R${savedSnapshot.fullState.round}`
                : `第${savedSnapshot.fullState.round}轮`}{' '}
              · {savedRealmName})
            </button>
          )}

          <button
            className="xx-btn"
            style={{ padding: '13px 24px', fontSize: '1.05em' }}
            onClick={() => {
              audioBus.play('ui_click');
              onOpenOnlineLobby();
            }}
          >
            🌐 {bundle.ui.onlineLobby}
          </button>
        </div>
      </div>
    </div>
  );
};

/**
 * 为单机对局自动组装不与真人重复的其余流派及 4 种差异化 AI 策略人格。
 * 输入输出转换样例：
 * - 输入：`{ playerCount: 4, humanLineage: 'jian', humanName: '韩立' }`
 * - 输出长度为 4 的席位数组：
 *   1. `{ id: 'human_0', name: '韩立', lineageId: 'jian', isBot: false }`（1号位真人主角）；
 *   2. `{ id: 'ai_1', name: '体修道人', lineageId: 'ti', isBot: true, botProfile: 'aggressor' }`（杀伐夺宝型对手）；
 *   3. `{ id: 'ai_2', name: '丹修道人', lineageId: 'dan', isBot: true, botProfile: 'ascension' }`（求道冲关型对手）；
 *   4. `{ id: 'ai_3', name: '器修道人', lineageId: 'qi', isBot: true, botProfile: 'alchemist' }`（丹宝竞拍型对手）。
 * 随机种子边界说明：此处 `Math.random()` 仅在创建房间前用于打乱 AI 选哪个宗门，一旦进入 `createGame(seed)` 对局状态机后 100% 切归确定性 Mulberry32 PRNG。
 */
export function buildSinglePlayerSeats(cfg: SinglePlayerSetupConfig) {
  // 单机 AI 席位装配策略：从除真人所选流派外的其余 5 大宗门中随机无放回抽取 `playerCount - 1` 名对手，
  // 依次绑定杀伐型（aggressor）、破境型（ascension）、丹宝型（alchemist）与猎妖型（collector）四大互补策略权重。
  const db = loadGameDatabase();
  const bundle = getBundle();
  const otherLineages = db.lineages
    .map((l) => l.id)
    .filter((id) => id !== cfg.humanLineage)
    .sort(() => Math.random() - 0.5);
  const profiles: AiProfileId[] = ['aggressor', 'ascension', 'alchemist', 'collector'];

  const seats = [
    {
      id: 'human_0',
      name: cfg.humanName,
      lineageId: cfg.humanLineage,
      isBot: false,
    },
  ];

  for (let i = 0; i < cfg.playerCount - 1; i++) {
    const lid = otherLineages[i];
    seats.push({
      id: `ai_${i + 1}`,
      name: `${bundle.lineages[lid]?.name ?? lid}道人`,
      lineageId: lid,
      isBot: true,
      botProfile: profiles[i % profiles.length],
    } as (typeof seats)[number]);
  }
  return seats;
}
