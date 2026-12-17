// 牌桌顶栏四席位态势胶条、对手检视入口、联机烧绳倒计时与快捷传音栏（src/ui/hud/TopSeatsBar.tsx，L6 界面层）。
// 商业化升级要点（v0.3.0）：
// 1. 头像徽章一律展示玩家真实道号短名（formatTokenShortName，严禁用流派字替代名字），外框色彩标识流派，本人头像叠加洞府穿戴头像框；
// 2. 公开高亮展示 Lv3 双分支转职威名（如“剑修·诛仙剑狂”），并显示【宗门遁令】持有数（令1）；
// 3. 点击任一修士席位卡片直接唤出 PlayerInspectModal 查阅其常驻法宝（含❓暗藏纳戒）、战利品与公开弃牌堆；
// 4. 集成联机回合倒计时（烧绳提醒）、6 句仙侠快捷传音气泡、仙门律典 (?) 与局内暂停菜单 (ESC)。
//
// 顶栏四席位态势胶条视觉编码与人机工程设计详解（供后续扩展队伍语音图标或观战席参考）：
// 1. 为什么头像徽章必须展示【玩家真实道号短名】而非【流派首字】（回应核心体验反馈）：
//    - 在联机四人局或单机自定义局中，极易出现 2~3 名修士同选剑修或魔修；若头像和棋盘棋子都印“剑”，玩家根本分不清棋盘上哪个“剑”刚抢了自己的牌；
//    - 因此新版统一调用 `formatTokenShortName(p.name)` 提取每位修士的姓名短标（如“韩立”“厉飞”“南宫”），将流派身份交给头像外圈的 2px 流派主题色环（剑青/体铜/丹翠/魔紫/阵蓝/器金），
//      本机玩家席位额外叠加《洞府道果》中穿戴的发光荣誉头像框（`COSMETIC_AVATAR_FRAMES`），身份识别与流派辨识一举两得！
// 2. Lv3 双分支转职全桌公开透明化：
//    - 当任一修士完成 Lv3 转职（`p.lineageLevel === 3`）时，席位第二行不再笼统显示 `剑修Lv3`，而是以冰青亮色直接印出 `剑修·诛仙剑狂` 或 `魔修·诡道阴魔`，
//      且鼠标滑过该席位卡片时左下 `<CardInspectOverlay />` 即刻展开该流派双分支完整神通树，让全桌对手对潜在的 3 格远程夺宝或骰子重投零信息差。
// 3. 第三行高密度公开情报摘要与一键开盒检视：
//    - 紧凑并列：`石X（灵石）`、`草X（灵草）`、`令X（宗门遁令 0/1）`、`手X（暗手牌张数）` 以及亮蓝色 `🔍宝X·弃Y` 引导标；
//    - 玩家单击任意席位胶条即触发 `onInspectPlayer(p.id)` 弹出 `<PlayerInspectModal />`，完整检视其已亮明法宝、`❓暗藏纳戒`、妖兽战利品材料与公开个人弃牌堆！
// 4. 联机防烧绳倒计时胶囊与六句仙侠快捷传音（Quick Chat）：
//    - 当处于开启防烧绳保护的联机/天梯对局时，右栏实时跳动 `⏳ Ns` 剩余秒数；一旦剩余时间 `<= 12s` 自动翻转为赤红高亮警示提醒当前行动者尽快落子；
//    - 点击 `💬` 按钮展开 6 句地道仙侠传音（如“手下留情，莫夺我宝！”“此子欲渡元婴，速拦之！”），发送后在对应席位正下方浮现 4.2 秒鎏金对话气泡（权威端内置 3s 防刷屏冷却）。
// 5. 全局快捷控制印章：
//    - 右侧依次排布 `📖?`（一键查阅《仙门律典》）、`字号%`（100%/115%/130% 循环无损放大）、`窗口/全屏`（F11）、`中/EN` 双语热切、`1x/2x` 倍速与 `☰ 菜单`（ESC 暂停控制中枢）。
// 6. 四席位卡片状态高亮与威胁度一眼识别规范：
//    - `.active-priority`（鎏金呼吸流光框）：精准指向此刻唯一握有操作权的席位（无论是常规回合主人，还是正在思考是否杀人夺宝/出价竞拍的插队响应者）；
//    - `.eliminated`（灰度降暗遮罩）：道基三颗红心（`♡♡♡`）归零道消陨落的修士，仍保留其终态境界与可点击检视入口供全桌复盘，但视觉降噪不干扰存活者对抗；
//    - `[护道]`（紫霄高亮警报）：全场最高战略集火信号！代表该外圈结丹后期修士已交完引劫资源，若在轮回他之前没人打赢他逼其破财移位，下回初他即可掷骰飞升！
//    - `[跳回]`（丹砂赤红标记）：代表该修士刚发动过场外“跳过下一回合杀人夺宝”，不仅其紧接着的下一正常回合将被跳过，且在标记消除前无权再次参与夺宝；
//    - `👑`（权威房主皇冠）：仅在多人联机（`transportMode !== 'local'`）时渲染于当前权威 Host 姓名旁；当原房主关窗掉线触发顺位迁移时，皇冠在下一帧同步跃迁至新房主名下；
//    - `(托管)`（掉线 AI 接管标签）：当联机真人客机断线满 30 秒由房主 AI 临时接管出牌时自动挂载，该玩家重连归位瞬间自动摘除。
// 7. 头像立绘热插拔与无 404 回退契约：
//    - `resolveLineageAvatarUrl(p.lineageId)` 通过编译期静态资源集合 O(1) 检查 `public/assets/avatars/<jian|ti|dan|mo|zhen|qi>.webp`；
//    - 若美术已放入正式头像则渲染圆框立绘并套用流派色环（本人席位套用洞府穿戴头像框 `selfFrame.border` 与 `selfFrame.glow`）；
//    - 若尚未放入外部头像则零网络请求直接渲染深色圆章 + 玩家真实姓名短标（`shortName`），控制台严格保持 0 条 404 报错。
// 8. 响应式折行适配（Steam Deck 与紧凑分屏窗口）：
//    - 标准横屏（`> 1120px`）下 `.xx-seats-strip` 以 `repeat(4, minmax(130px, 1fr))` 四席并排；
//    - 窄屏小窗口下自动由 CSS 媒体查询折为 2×2 双行网格，配合姓名 `text-overflow: ellipsis` 防挤压，确保三颗道基红心与灵石/灵草/遁令数字永远完整露出。
// 9. 快捷传音下拉菜单局部开关隔离：
//    - `chatMenuOpen` 布尔值完全封闭在本顶栏组件内部，展开/收起 6 句仙侠传音列表时不会引发下方 PixiJS 星盘或扇形手牌任何连带重绘。
// 10. 六句仙侠快捷传音战术场景与社交礼仪设计（`QUICK_CHAT_EMOTES`）：
//    - `greet`（诸位道友请了！）        ：开局破冰抱拳行礼，营造东方仙门论道雅致氛围；
//    - `hurry`（道友速速决断！）        ：当对手在夺宝或坊市窗口犹豫不决接近烧绳时，温和催促替代公屏戾气打字；
//    - `mercy`（手下留情，莫夺我宝！）  ：在外圈刚买下核心破境卡被邻格盯上时讨饶博弈，增添熟人好友房欢乐戏剧效果；
//    - `praise`（妙哉！好手段！）       ：赞叹对手精妙的东道主绝杀竞拍或丝血重投翻盘；
//    - `market`（万宝盛会，灵石备好！） ：提醒全桌万宝楼船即将踏入 O-3/O-8/O-12 坊市格；
//    - `trib`（此子欲渡元婴，速拦之！）：当场上领跑者挂起紫色 `[护道]` 警报时，一键号召全外圈道友联手出击打断其元婴雷劫！
// 11. 席位溢出可见性与气泡定位细节：
//    - 席位外框 `.xx-seat-pill` 显式覆盖 `overflow: 'visible'`，保证绝对定位在 `top: calc(100% + 4px)` 的快捷传音气泡能完整悬垂于星盘上缘而不被顶栏裁剪；
//    - 气泡本身设置 `pointerEvents: 'none'`，即便浮现在星盘顶部也绝不遮挡下方星宿节点或阶段横幅快捷走位按钮的鼠标点击！
// 12. 指针提示与可发现性强化：
//    - 每张席位卡片均设置 `cursor: 'pointer'`、原生 `title` 悬停气泡以及亮蓝色 `🔍宝X·弃Y` 徽记，引导新玩家自然发现“点一下对手头像就能看他法宝和弃牌堆”。

import React, { useState } from 'react';
import { resolveLineageAvatarUrl } from '../../data/asset-resolver';
import { getBundle } from '../../data/i18n';
import { COSMETIC_AVATAR_FRAMES, getProfileSync } from '../../data/profile-store';
import {
  formatTokenShortName,
  hexToCss,
  LINEAGE_COLORS,
} from '../../presentation/board/board-geometry';
import type { GameTransport, RoomSeatInfo } from '../../shared/transport';
import type { LocaleCode, PlayerView } from '../../shared/types';
import type { UiFontZoom } from '../state/display-prefs';
import { setInspectedTarget } from '../state/inspect-context';

/** 六句仙侠对局快捷传音词典（供联机房间礼貌催牌与趣味互动） */
export const QUICK_CHAT_EMOTES: ReadonlyArray<{ id: string; zh: string; en: string }> = [
  { id: 'greet', zh: '诸位道友请了！', en: 'Greetings, fellow Daoists!' },
  { id: 'hurry', zh: '道友速速决断！', en: 'Make haste, friend!' },
  { id: 'mercy', zh: '手下留情，莫夺我宝！', en: 'Have mercy on my treasure!' },
  { id: 'praise', zh: '妙哉！好手段！', en: 'Brilliant move!' },
  { id: 'market', zh: '万宝盛会，灵石备好！', en: 'Auction approaches!' },
  { id: 'trib', zh: '此子欲渡元婴，速拦之！', en: 'Stop their Tribulation!' },
];

export interface TopSeatsBarProps {
  view: PlayerView;
  seats: RoomSeatInfo[];
  hostId: string;
  transportMode: GameTransport['mode'];
  locale: LocaleCode;
  animSpeed: 1 | 2;
  fullscreen: boolean;
  fontZoom: UiFontZoom;
  turnRemainingSec?: number | null;
  quickChatBubbles?: Record<string, string>;
  onInspectPlayer: (playerId: string) => void;
  onSendQuickChat?: (emoteId: string) => void;
  onOpenRulebook: () => void;
  onOpenPauseMenu: () => void;
  onToggleFullscreen: () => void;
  onCycleFontZoom: () => void;
  onToggleLocale: () => void;
  onToggleAnimSpeed: () => void;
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
  turnRemainingSec,
  quickChatBubbles,
  onInspectPlayer,
  onSendQuickChat,
  onOpenRulebook,
  onOpenPauseMenu,
  onToggleFullscreen,
  onCycleFontZoom,
  onToggleLocale,
  onToggleAnimSpeed,
}) => {
  const bundle = getBundle(locale);
  const isEn = locale === 'en-US';
  // 局部隔离快捷传音下拉浮层开关状态：点击展开/收起 6 句仙侠传音列表时，不触发父级 `GameTable` 与星盘重绘
  const [chatMenuOpen, setChatMenuOpen] = useState(false);
  // 读取本机玩家当前在《洞府道果》穿戴的荣誉头像框配置，仅作用于本人席位（`isSelf === true`）外圈光环与边框
  const profile = getProfileSync();
  const selfFrame = COSMETIC_AVATAR_FRAMES[profile.equippedCosmetics.avatarFrameId];

  return (
    <header className="xx-topbar" style={{ position: 'relative' }}>
      {/* 左侧：四席位实时修为、转职称号、遁令、道基与点击检视法宝/弃牌堆入口 */}
      <div className="xx-seats-strip">
        {view.players.map((p) => {
          // 关联房间网络席位元数据（用于判断是否处于断线 30s 后的 AI 临时托管态 `aiTakeover`）
          const seatMeta = seats.find((s) => s.playerId === p.id);
          // 判定当前唯一拥有出牌或场外响应优先权的焦点修士，为其挂载 `.active-priority` 鎏金呼吸高亮边框
          const isPriority = view.priorityPlayerId === p.id;
          const isSelf = view.viewerId === p.id;
          const linText = bundle.lineages[p.lineageId];
          const rName = bundle.realms[String(p.realmIndex)]?.name ?? '';
          const nodeName = bundle.nodes[p.nodeId]?.name ?? p.nodeId;
          // 构建期资源清单 O(1) 查表：若未放置外部头像 WebP 则返回 `null`，无缝回退至道号短名圆章且零 404 请求
          const avatarUrl = resolveLineageAvatarUrl(p.lineageId);
          const linBorderCss = hexToCss(LINEAGE_COLORS[p.lineageId]);
          // 提取修士真实道号 2 字短标（样例：`"南宫婉"` -> `"南宫"`），严禁用流派字替代人名防同门撞车混淆
          const shortName = formatTokenShortName(p.name);
          // 检索该席位是否正处于 4.2 秒快捷传音气泡展示期内
          const bubbleEmoteId = quickChatBubbles?.[p.id];
          const bubbleObj = bubbleEmoteId
            ? QUICK_CHAT_EMOTES.find((e) => e.id === bubbleEmoteId)
            : undefined;

          // 公开转职称号：Lv3 时直接显示“诛仙剑狂 / 御剑谪仙”等分支威名，让全桌对手零盲区看清转职路线
          const lineageBadge =
            p.lineageLevel === 3
              ? `${linText?.name}·${p.lineageBranch === 'B' ? linText?.lv3BName : linText?.lv3AName}`
              : `${linText?.name}Lv${p.lineageLevel}`;

          return (
            <div
              key={p.id}
              className={`xx-seat-pill ${isPriority ? 'active-priority' : ''} ${
                !p.alive ? 'eliminated' : ''
              }`}
              style={{ cursor: 'pointer', position: 'relative', overflow: 'visible' }}
              title={
                isEn
                  ? `Click to inspect ${p.name}'s Treasures & Discard Pile`
                  : `点击查看【${p.name}】的在场法宝、暗藏纳戒与公开弃牌堆`
              }
              onClick={() => onInspectPlayer(p.id)}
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
              {/* 联机快捷传音气泡浮标 */}
              {bubbleObj && (
                <div
                  style={{
                    position: 'absolute',
                    top: 'calc(100% + 4px)',
                    left: 10,
                    zIndex: 45,
                    background: 'rgba(16, 62, 76, 0.96)',
                    border: '1.5px solid #facc15',
                    borderRadius: 8,
                    padding: '4px 10px',
                    color: '#fef08a',
                    fontSize: '0.9em',
                    fontWeight: 700,
                    whiteSpace: 'nowrap',
                    boxShadow: '0 6px 18px rgba(0,0,0,0.75)',
                    pointerEvents: 'none',
                  }}
                >
                  💬 {isEn ? bubbleObj.en : bubbleObj.zh}
                </div>
              )}

              {/* 道号名牌头像圆章：外部立绘优先，缺省显示玩家自身名字短标（外圈颜色代表所属流派） */}
              {avatarUrl ? (
                <img
                  src={avatarUrl}
                  alt={p.name}
                  style={{
                    width: 'calc(34 * var(--u))',
                    height: 'calc(34 * var(--u))',
                    borderRadius: '50%',
                    objectFit: 'cover',
                    border: `2px solid ${isSelf && selfFrame ? selfFrame.border : linBorderCss}`,
                    boxShadow: isSelf && selfFrame ? selfFrame.glow : 'none',
                    flexShrink: 0,
                  }}
                />
              ) : (
                <div
                  style={{
                    width: 'calc(33 * var(--u))',
                    height: 'calc(33 * var(--u))',
                    borderRadius: '50%',
                    background: 'rgba(16, 62, 76, 0.96)',
                    border: `2px solid ${isSelf && selfFrame ? selfFrame.border : linBorderCss}`,
                    boxShadow: isSelf && selfFrame ? selfFrame.glow : 'none',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontWeight: 800,
                    fontSize: shortName.length >= 2 ? '0.86em' : '1em',
                    color: '#f8fafc',
                    flexShrink: 0,
                  }}
                >
                  {shortName}
                </div>
              )}

              <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 6 }}>
                  {/* 第一行左侧：修士真实道号、联机权威房主皇冠标记、掉线 AI 托管后缀，以及醒目的当前行动回合胶囊 */}
                  <span
                    style={{
                      fontWeight: 700,
                      color: '#fffbeb',
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 5,
                    }}
                  >
                    <span>
                      {isSelf ? '★ ' : ''}
                      {p.name}
                      {hostId === p.id && transportMode !== 'local' ? ' 👑' : ''}
                      {seatMeta?.aiTakeover ? (isEn ? ' (AI)' : ' (托管)') : ''}
                    </span>
                    {/* 回合优先权强提醒胶囊：轮到本机玩家时以亮金黑字醒目打出 `⚡ 你的回合`，轮到他人时以冰青色提示 `行动中`，消除谁在出牌的识别盲区 */}
                    {isPriority && (
                      <span
                        style={{
                          fontSize: '0.78em',
                          padding: '1px 6px',
                          borderRadius: 999,
                          background: isSelf ? '#facc15' : 'rgba(56, 189, 248, 0.25)',
                          color: isSelf ? '#0f172a' : '#bae6fd',
                          fontWeight: 900,
                        }}
                      >
                        {isSelf ? (isEn ? '⚡ YOUR TURN' : '⚡ 你的回合') : isEn ? 'ACTING' : '行动中'}
                      </span>
                    )}
                  </span>
                  <span style={{ color: '#fb7185', flexShrink: 0 }}>
                    {'♥'.repeat(Math.max(0, p.daoBase))}
                    {'♡'.repeat(Math.max(0, 3 - p.daoBase))}
                  </span>
                </div>

                {/* 第二行：公开职业等级（Lv3 直接显示转职威名）+ 当前小阶境界名 + 当前驻留星宿地名 */}
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 4, color: '#e2e8f0' }}>
                  <span
                    style={{
                      color: p.lineageLevel === 3 ? '#7dd3fc' : '#e2e8f0',
                      fontWeight: p.lineageLevel === 3 ? 700 : 500,
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                    }}
                  >
                    {lineageBadge} · <strong style={{ color: '#facc15' }}>{rName}</strong>
                  </span>
                  <span
                    style={{
                      color: '#a8b5ca',
                      whiteSpace: 'nowrap',
                      flexShrink: 0,
                    }}
                  >
                    @{nodeName}
                  </span>
                </div>

                <div style={{ display: 'flex', gap: 6, color: '#cbd5e1', fontSize: '0.9em', flexWrap: 'wrap' }}>
                  <span style={{ color: '#fbbf24' }}>{isEn ? `St:${p.stones}` : `石${p.stones}`}</span>
                  <span style={{ color: '#34d399' }}>{isEn ? `Hb:${p.herbs}` : `草${p.herbs}`}</span>
                  <span style={{ color: '#fde68a' }}>{isEn ? `Tk:${p.escapeTokens}` : `令${p.escapeTokens}`}</span>
                  <span>{isEn ? `Hd:${p.handCount}` : `手${p.handCount}`}</span>
                  <span style={{ color: '#93c5fd' }}>
                    🔍{isEn ? `Tr:${p.treasures.length}/Dc:${p.discard.length}` : `宝${p.treasures.length}·弃${p.discard.length}`}
                  </span>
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

      {/* 右侧：轮次/宝船钟摆 + 联机烧绳倒计时 + 快捷传音 + 律典/缩放/暂停控制栏 */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
        {/* 联机防烧绳倒计时胶囊：主回合 75 秒、场外打断 15 秒；剩余 `<= 12` 秒时切换赤红警戒底色提醒尽快落子 */}
        {typeof turnRemainingSec === 'number' && turnRemainingSec >= 0 && (
          <div
            className="xx-tag"
            style={{
              background: turnRemainingSec <= 12 ? 'rgba(185, 28, 28, 0.45)' : 'rgba(24, 78, 94, 0.9)',
              border: `1px solid ${turnRemainingSec <= 12 ? '#fb7185' : 'rgba(201,164,92,0.4)'}`,
              color: turnRemainingSec <= 12 ? '#ffe4e6' : '#fde68a',
              fontWeight: 800,
            }}
          >
            ⏳ {turnRemainingSec}s
          </div>
        )}

        {/* 当前大轮次与万宝楼船驻留星宿指示器（配合 3-5-4 不规则坊市预告帮助全桌提前卡位东道主） */}
        <div style={{ textAlign: 'right', marginRight: 2 }}>
          <div style={{ fontWeight: 800, color: '#facc15' }}>
            {(bundle.ui.roundFmt ?? '第 {n} 轮').replace('{n}', String(view.round))}
          </div>
          <div style={{ color: '#a8b5ca', fontSize: '0.84em' }}>
            {bundle.ui.boatLabel}: {bundle.nodes[view.auctionTokenNodeId]?.name}
          </div>
        </div>

        {/* 联机快捷传音入口：仅当上层传入 `onSendQuickChat`（联机/天梯模式）或支持快捷互动时挂载，服务端内置 3 秒防刷屏冷却 */}
        {onSendQuickChat && (
          <div style={{ position: 'relative' }}>
            <button
              className="xx-btn"
              style={{ padding: '5px 8px', fontSize: '0.9em' }}
              onClick={() => setChatMenuOpen((v) => !v)}
              title={isEn ? 'Quick Chat Emotes' : '仙侠快捷传音'}
            >
              💬
            </button>
            {chatMenuOpen && (
              <div
                style={{
                  position: 'absolute',
                  right: 0,
                  top: 'calc(100% + 6px)',
                  zIndex: 60,
                  background: 'rgba(18, 66, 80, 0.98)',
                  border: '1.5px solid #facc15',
                  borderRadius: 10,
                  padding: 8,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 5,
                  minWidth: 190,
                  boxShadow: '0 14px 36px rgba(0,0,0,0.85)',
                }}
              >
                {QUICK_CHAT_EMOTES.map((em) => (
                  <button
                    key={em.id}
                    className="xx-btn"
                    style={{ justifyContent: 'flex-start', padding: '5px 10px', fontSize: '0.88em' }}
                    onClick={() => {
                      onSendQuickChat(em.id);
                      setChatMenuOpen(false);
                    }}
                  >
                    {isEn ? em.en : em.zh}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {/* 牌桌右侧六大高频系统快捷印章：依次为仙门律典(?)、字号无损放大(100%~130%)、全屏切换(F11)、中英热切、演出倍速与暂停菜单(ESC) */}
        <button
          className="xx-btn"
          style={{ padding: '5px 8px', fontSize: '0.9em' }}
          onClick={onOpenRulebook}
          title={isEn ? 'Illustrated Rulebook (?)' : '查阅《仙门律典》图文规则 (?)'}
        >
          📖?
        </button>

        <button
          className="xx-btn"
          style={{ padding: '5px 8px', fontSize: '0.88em' }}
          onClick={onCycleFontZoom}
          title={isEn ? 'Cycle UI Font Scale' : '切换字号倍率 (100%/115%/130%)'}
        >
          {Math.round(fontZoom * 100)}%
        </button>

        <button
          className="xx-btn"
          style={{ padding: '5px 8px', fontSize: '0.88em' }}
          onClick={onToggleFullscreen}
          title={isEn ? 'Toggle Fullscreen (F11)' : '无边框全屏 / 窗口模式 (F11)'}
        >
          {fullscreen ? (isEn ? 'Win' : '窗口') : isEn ? 'Full' : '全屏'}
        </button>

        <button
          className="xx-btn"
          style={{ padding: '5px 8px', fontSize: '0.88em' }}
          onClick={onToggleLocale}
        >
          {isEn ? '中' : 'EN'}
        </button>

        <button
          className="xx-btn"
          style={{ padding: '5px 8px', fontSize: '0.88em' }}
          onClick={onToggleAnimSpeed}
        >
          {animSpeed}x
        </button>

        <button
          className="xx-btn xx-btn-gold"
          style={{ padding: '5px 10px', fontSize: '0.9em' }}
          onClick={onOpenPauseMenu}
          title={isEn ? 'Pause & Settings (ESC)' : '暂停与系统设置 (ESC)'}
        >
          ☰ {isEn ? 'Menu' : '菜单'}
        </button>
      </div>
    </header>
  );
};
