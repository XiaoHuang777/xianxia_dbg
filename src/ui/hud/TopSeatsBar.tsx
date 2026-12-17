// 牌桌顶栏四席位态势胶条与全局显示/字号/双语/倍速快捷栏（src/ui/hud/TopSeatsBar.tsx，L6 界面层）。
// 体验与美术预留设计：
// 1. 自动探测 public/assets/avatars/<lineageId>.webp 流派头像立绘，未放入时渲染流派首字圆形玉牌徽章；
// 2. 鼠标悬停任一席位名牌，即刻在左下 2.2× 高清检视器完整展开该流派 Lv1 -> Lv3-A/B 双分支功法详情；
// 3. 右侧直接集成【全屏/窗口】切换与【字号 100%/115%/130%】无损缩放印章，玩家在任何显示器上觉得字小点一下即刻放大。

// 顶栏信息密度与多分辨率自适应规范：
// 1. 四席位胶条（.xx-seats-strip）：在 >=1120px 标准宽屏（1080p / 2K / 4K / 1280×800）下采用 4 列等宽网格一字排开；
//    在极窄小窗口下自动折为 2×2 网格，确保玩家道号、道基三颗血心（♥♥♥）、当前九阶小阶与所在星宿地名绝不被挤压裁切。
// 2. 公开战略情报透明公示（防作弊红线合规）：
//    - 对手仅展示手牌总张数 `handCount`（具体暗手牌 ID 在引擎投影层已彻底抹除为 null），辅以灵石、灵草、留场法宝数；
//    - 当某位修士因上轮夺宝背负跳过惩罚时醒目亮起赤红 `[跳回]`，当其提交 10灵+3草准备渡元婴劫时亮起紫霄 `[护道]` 召集全桌阻击！
// 3. 联机高可用状态可视：
//    - 联机模式下（transportMode !== 'local'）当前权威 Host 道号旁佩戴 `👑` 皇冠；若原房主掉线触发顺位迁移，皇冠在下一帧同步跳至新房主名下；
//    - 掉线满 30 秒转入 AI 代打的真人席位自动标注 `(托管)`，重连归位瞬间自动摘除。
// 4. 局内零中断显示调校：无需退回主菜单或打开二级设置框，牌局任意时刻均可一键切换【字号 100%/115%/130%】、【无边框全屏/窗口】、【中/EN】与【1x/2x】。
//
// 席位卡片视觉状态编码速查（让玩家余光一扫即知全场威胁度）：
// - 金色流光外框（`.is-priority`）：当前拥有动作输入优先权的修士（含正常回合行动者，或正在响应夺宝/竞拍/决斗反应的插队修士）；
// - 青玉道号角标（`[你] / [YOU]`）：观察者本人所属席位，方便多开窗口联调或四人混战时瞬间定位自身面板；
// - 血色心形道基（`♥♥♥` -> `♥♥♡` -> `♥♡♡`）：直观呈现每位修士距离“3 点道基崩毁淘汰”还剩几次重伤容错；
// - 紫雷护道徽章（`[护道]`）：全场最高优先级战略警报！代表该修士已交完 10灵+3草进入元婴渡劫倒计时，其余外圈修士必须在轮回他之前出手将其打跌境；
// - 赤红跳回徽章（`[跳回]`）：代表该修士刚发动过“跳过下一回合杀人夺宝”，其紧接着的下一正常回合将被跳过且期间不能连环再抢；
// - 灰暗道消遮罩（`.is-dead`）：道基归零陨落出局的修士，保留终态境界供赛后复盘但不再参与顺时针轮询与坊市竞拍。
//
// 头像立绘热插拔规范：
// - 调用 `resolveLineageAvatarUrl(p.lineageId)` 在编译期生成的静态资源清单中 O(1) 探测 `public/assets/avatars/<jian|ti|dan|mo|zhen|qi>.webp`；
// - 命中外部头像时直接渲染高清圆框立绘，未放置外部图片时零 404 报错回退至流派主题色古篆首字玉章（如剑修青锋“剑”、丹修翠玉“丹”）。
//
// 右侧全局控制印章持久化行为：
// - 点击【字号 100%/115%/130%】或【全屏/窗口】不仅即时更新当前牌桌 CSS `--ui-zoom` 与 Electron 原生窗口态，还会同步写入 `localStorage`，下次启动自动继承；
// - 点击【1x/2x】立即调整 GSAP 演出导演与飞牌轨迹的速度除数，方便老玩家刷局提速；
// - 点击【退出】前单机进度已随每步动作自动落盘至双轨存档，退回主菜单可随时点“继续未完道途”秒回当步。
// 轮次与阶段状态胶囊展示格式样例：
// - 第 6 轮万宝楼船停泊东海云市时：`第 6 轮 · 坊市竞拍 (AUCTION_BID)`，配合对应席位卡片亮起金色流光外框，全桌竞价归属清晰无歧义；
// - 单机模式下隐藏冗余的房主皇冠图标，仅在多人联机（dev-ws / steam-sdr）模式下展示 `👑` 以指示当前权威结算节点。

import React from 'react';
import { resolveLineageAvatarUrl } from '../../data/asset-resolver';
import { getBundle } from '../../data/i18n';
import type { GameTransport, RoomSeatInfo } from '../../shared/transport';
import type { LocaleCode, PlayerView } from '../../shared/types';
import type { UiFontZoom } from '../state/display-prefs';
import { setInspectedTarget } from '../state/inspect-context';

/**
 * 牌桌顶栏组件入参契约：
 * - view / seats / hostId : 实时渲染 4 位修士的道基心形血槽（3 点上限）、小阶境界、所在星宿、灵石/灵草/手牌张数及房主皇冠 👑；
 * - fullscreen / fontZoom : 受控于顶层 App 的无边框全屏状态与三档全局矢量字号倍率（100% / 115% / 130%），一键切换即时生效。
 */
export interface TopSeatsBarProps {
  view: PlayerView;
  seats: RoomSeatInfo[];
  hostId: string;
  transportMode: GameTransport['mode'];
  locale: LocaleCode;
  animSpeed: 1 | 2;
  fullscreen: boolean;
  fontZoom: UiFontZoom;
  onToggleFullscreen: () => void;
  onCycleFontZoom: () => void;
  onToggleLocale: () => void;
  onToggleAnimSpeed: () => void;
  onExitToMenu: () => void;
}

export const TopSeatsBar: React.FC<TopSeatsBarProps> = ({
  view,
  seats,
  hostId,
  transportMode,
  locale,
  animSpeed,
  fullscreen,
  fontZoom,
  onToggleFullscreen,
  onCycleFontZoom,
  onToggleLocale,
  onToggleAnimSpeed,
  onExitToMenu,
}) => {
  const bundle = getBundle(locale);
  const isEn = locale === 'en-US';

  return (
    <header className="xx-topbar">
      {/* 左侧：四席位实时修为、道基血量与公开战略指标 */}
      <div className="xx-seats-strip">
        {/* 遍历全桌 2~4 名入座修士：当前持有全局唯一优先权者点亮鎏金呼吸边框（active-priority），道基归零淘汰者置灰降暗 */}
        {view.players.map((p) => {
          const seatMeta = seats.find((s) => s.playerId === p.id);
          const isPriority = view.priorityPlayerId === p.id;
          const linText = bundle.lineages[p.lineageId];
          const rName = bundle.realms[String(p.realmIndex)]?.name ?? '';
          const nodeName = bundle.nodes[p.nodeId]?.name ?? p.nodeId;
          const avatarUrl = resolveLineageAvatarUrl(p.lineageId);

          return (
            <div
              key={p.id}
              className={`xx-seat-pill ${isPriority ? 'active-priority' : ''} ${
                !p.alive ? 'eliminated' : ''
              }`}
              onMouseEnter={() =>
                setInspectedTarget({
                  kind: 'lineage',
                  lineageId: p.lineageId,
                  level: p.lineageLevel,
                  branch: p.lineageBranch,
                })
              }
              onMouseLeave={() => setInspectedTarget(null)}
            >
              {/* 流派立绘头像槽（有图显 WebP 头像，无图显国风首字圆章） */}
              {avatarUrl ? (
                <img
                  src={avatarUrl}
                  alt={linText?.name}
                  style={{
                    width: 'calc(34 * var(--u))',
                    height: 'calc(34 * var(--u))',
                    borderRadius: '50%',
                    objectFit: 'cover',
                    border: '1.5px solid #f5c469',
                    flexShrink: 0,
                  }}
                />
              ) : (
                <div
                  style={{
                    width: 'calc(32 * var(--u))',
                    height: 'calc(32 * var(--u))',
                    borderRadius: '50%',
                    background: 'rgba(30, 41, 59, 0.95)',
                    border: '1.5px solid rgba(245, 196, 105, 0.65)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontWeight: 800,
                    color: '#fde68a',
                    flexShrink: 0,
                  }}
                >
                  {(linText?.name ?? p.name).slice(0, 1)}
                </div>
              )}

              {/* 右半部三行紧凑高对比态势：第 1 行道号+道基血心，第 2 行流派等级+金色当前境界+所在地名，第 3 行石/草/手牌/法宝与跳回/护道预警 */}
              <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 6 }}>
                  <span
                    style={{
                      fontWeight: 700,
                      color: '#fffbeb',
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                    }}
                  >
                    {p.id === view.viewerId ? '★ ' : ''}
                    {p.name}
                    {hostId === p.id && transportMode !== 'local' ? ' 👑' : ''}
                    {seatMeta?.aiTakeover ? (isEn ? ' (AI)' : ' (托管)') : ''}
                  </span>
                  <span style={{ color: '#fb7185', flexShrink: 0 }}>
                    {'♥'.repeat(Math.max(0, p.daoBase))}
                    {'♡'.repeat(Math.max(0, 3 - p.daoBase))}
                  </span>
                </div>

                <div style={{ display: 'flex', justifyContent: 'space-between', color: '#e2e8f0' }}>
                  <span>
                    {linText?.name}Lv{p.lineageLevel} ·{' '}
                    <strong style={{ color: '#facc15' }}>{rName}</strong>
                  </span>
                  <span
                    style={{
                      color: '#a8b5ca',
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                    }}
                  >
                    @{nodeName}
                  </span>
                </div>

                <div style={{ display: 'flex', gap: 8, color: '#cbd5e1', fontSize: '0.92em' }}>
                  <span style={{ color: '#fbbf24' }}>{isEn ? `St:${p.stones}` : `石${p.stones}`}</span>
                  <span style={{ color: '#34d399' }}>{isEn ? `Hb:${p.herbs}` : `草${p.herbs}`}</span>
                  <span>{isEn ? `Hd:${p.handCount}` : `手牌${p.handCount}`}</span>
                  <span>{isEn ? `Tr:${p.treasures.length}` : `法宝${p.treasures.length}`}</span>
                  {p.skipNextTurn && (
                    <span style={{ color: '#fb7185', fontWeight: 700 }}>
                      {isEn ? '[Skip]' : '[跳回]'}
                    </span>
                  )}
                  {p.tribulationPending && (
                    <span style={{ color: '#c084fc', fontWeight: 700 }}>
                      {isEn ? '[Trib]' : '[护道]'}
                    </span>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* 右侧：轮次/宝船钟摆 + 显示全屏/字号缩放/双语/倍速控制栏 */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
        <div style={{ textAlign: 'right', marginRight: 4 }}>
          <div style={{ fontWeight: 800, color: '#facc15' }}>
            {(bundle.ui.roundFmt ?? '第 {n} 轮').replace('{n}', String(view.round))}
          </div>
          <div style={{ color: '#a8b5ca', fontSize: '0.86em' }}>
            {bundle.ui.boatLabel}: {bundle.nodes[view.auctionTokenNodeId]?.name}
          </div>
        </div>

        {/* 五枚全局系统控制印章：字号无损放大（100%/115%/130%）、无边框全屏/窗口切换、中英热切换、1x/2x 倍速与安全退回主菜单 */}
        <button
          className="xx-btn"
          style={{ padding: '5px 9px', fontSize: '0.9em' }}
          onClick={onCycleFontZoom}
          title={isEn ? 'Cycle UI Font Scale (100%/115%/130%)' : '切换界面字号缩放 (100% / 115% / 130%)'}
        >
          {isEn ? 'Font' : '字号'} {Math.round(fontZoom * 100)}%
        </button>
        <button
          className="xx-btn"
          style={{ padding: '5px 9px', fontSize: '0.9em' }}
          onClick={onToggleFullscreen}
          title={isEn ? 'Toggle Borderless Fullscreen (F11)' : '切换无边框全屏 / 窗口模式 (F11)'}
        >
          {fullscreen ? (isEn ? 'Window' : '窗口化') : isEn ? 'Full' : '全屏'}
        </button>
        <button
          className="xx-btn"
          style={{ padding: '5px 9px', fontSize: '0.9em' }}
          onClick={onToggleLocale}
        >
          {isEn ? '中' : 'EN'}
        </button>
        <button
          className="xx-btn"
          style={{ padding: '5px 9px', fontSize: '0.9em' }}
          onClick={onToggleAnimSpeed}
        >
          {animSpeed}x
        </button>
        <button
          className="xx-btn"
          style={{ padding: '5px 10px', fontSize: '0.9em' }}
          onClick={onExitToMenu}
        >
          {bundle.ui.exitBtn}
        </button>
      </div>
    </header>
  );
};
