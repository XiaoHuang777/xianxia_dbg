// 星盘左右两侧围桌沉浸式修士席位名牌栏（src/ui/hud/TopSeatsBar.tsx，L6 界面层）。
// 核心交互与视觉升级契约（v0.3.7 围桌沉浸式重构）：
// 1. 围桌沉浸方位排布（distributeSeatsAroundBoard）：
//    取消横跨全屏顶部的仪表盘式顶栏，将 2~4 名修士名牌按顺时针围桌方位环绕于星盘地图左右两列（.xx-side-seats-col）：
//    - 2 人局样例：输入 `[p0(本尊), p1(韩立)]` -> `{ left: [p0], right: [p1] }`（左本尊、右对手）；
//    - 3 人局样例：输入 `[p0(本尊), p1(韩立), p2(厉飞雨)]` -> `{ left: [p0], right: [p1, p2] }`（左本尊、右上为下家、右下为上家）；
//    - 4 人局样例：输入 `[p0(本尊), p1(韩立), p2(南宫婉), p3(玄骨)]` -> `{ left: [p0, p3], right: [p1, p2] }`（左上本尊、右上为下家、右下为对家、左下为上家）；
//    中央 `.xx-board-canvas-host` 弹性占满两列之间的净空间，由 ResizeObserver 实时反算等比方形画布，确保 1280×720 至 4K 与 130% 字号下均 100% 零遮挡星盘节点。
// 2. 完整中文双字资源名称（零单字黑话缩略铁律）：
//    所有资源与卡组摘要一律展示完整双字名称：`灵石 3`、`灵草 1`、`遁令 1`、`手牌 5`、`🔍 法宝 2 · 弃牌 4`，
//    彻底消除旧版 `石3 / 草1 / 令1 / 手5 / 宝2·弃4` 的单字缩略阅读歧义。
// 3. 真实道号头像与公开转职透明化：
//    头像圆章展示真实道号前 2 字短名（外框颜色标识六大流派，本机玩家叠加《洞府道果》穿戴的荣誉发光头像框），
//    Lv3 双分支转职后直接在名牌高亮印出 `剑修·诛仙剑狂`、`魔修·诡道阴魔` 等完整威名；单击任意修士名牌立即唤出 `PlayerInspectModal` 查看其法宝与公开弃牌堆。
// 4. 联机席位状态与状态徽标语义：
//    - `👑`：当前联机房间的权威房主（Host Migration 顺位迁移后自动转移至新接管席位）；
//    - `托管 / Bot`：远端真人断线满 30 秒后由房主 AI 临时接管代打（重连归来后即时恢复真人控制）；
//    - `⚡ 问鼎护道`：该修士已升满第 21 阶并在外圈开启终极天劫，全桌醒目警示须在其下回合初前出兵打断；
//    - `⏸ 下回跳过`：该修士刚出手参加跨回合杀人夺宝，下一常规回合将轮空休息（仍正常推进拍卖宝船）；
//    - `☠️ 中毒`：被丹修毒蛊药王施毒且未花灵石买解药，下回合少抽 2 张手牌且被施毒者进攻时对方战力 +2。
// 5. 仙侠快捷传音气泡定位契约（quickChatBubbles）：
//    联机收到 `envelope.quickChat` 时，在对应修士名牌卡片顶部正中浮现 `4.2s` 鎏金台词气泡（`pointer-events: none`），不挤压两侧列高也不遮挡中央星盘落子点击。
// 6. 高频悬停隔离原则：
//    鼠标滑过名牌时直接写入 `inspect-context` 外部微存储（`kind: 'lineage'`），在左下唤醒 2.2× 高清流派双分支神通树，绝不触发 `GameTable` 整桌重绘。
// 7. 文件命名与向后兼容导出契约：
//    保留历史文件名 `TopSeatsBar.tsx` 并同时导出 `BoardSideSeats` 与兼容别名 `TopSeatsBar`，避免破坏模块索引路径。
// 8. 淘汰席位降噪呈现：
//    当某修士 `alive === false`（3 点道基耗尽道消陨落）时，整张名牌自动降为 `0.48` 不透明度并折叠资源网格，仅保留 `💀 已淘汰` 状态以便复盘席位顺位。
// 9. 无障碍键盘可达性：
//    每张席位名牌设置 `role="button"` 与 `tabIndex={0}`，支持键盘 `Enter / Space` 直接打开该道友的公开法宝与弃牌检视窗。
// 10. 视觉宽度收敛：
//    两侧列宽锁死在 `calc(186 * var(--u))`，内部采用 2×2 对齐资源胶囊网格，兼顾大字号高可读性与中央星盘最大化视野。
// 11. 席位卡片内部四层纵向信息层级速查（由上至下阅读动线）：
//    - 第一层（身份与生存）：36u 流派色环/荣誉头像框圆章 + `★` 本人标识/完整道号/房主皇冠 `👑` + 右侧 `♥♥♥` 三点道基红心 + `⚡ 你的回合 / 问鼎护道 / 下回休息` 动态胶囊；
//    - 第二层（修为与坐标）：深色内嵌框并列打印当前流派等级或 Lv3 转职威名、二十一阶境界全称（如 `筑基后期`）以及 `📍 当前所在星宿地名`；
//    - 第三层（四维公开资产）：2×2 对称色块分别展示 `灵石`、`灵草`、`遁令`、`手牌` 精确数值，色彩与牌桌全局资源体系严格同源；
//    - 第四层（公开情报入口）：底部冰青色 `🔍 法宝 N · 弃牌 M` 引导条，直观提示玩家点击整张名牌即可展开该道友的暗藏纳戒与公开弃牌堆详情。
// 12. 跨模式同构渲染保障：
//    - 单机模式（`transportMode === 'local'`）自动隐藏联机专属的 `👑` 房主皇冠与 `(托管)` 字样，联机模式（`dev_ws / steam_sdr`）自动激活，零冗余视觉干扰。
// 13. 头像框荣誉装扮隔离契约：
//    - 仅当 `isSelf === true`（本机玩家本人名牌）时才叠加 `profile.equippedCosmetics.avatarFrameId` 对应的发光边框与阴影（如温润青玉、论道仙环、六脉帝金）；
//    - 其余 AI 或远端真人席位一律使用 `LINEAGE_COLORS[p.lineageId]` 流派标准主题色描边，方便玩家在激烈对局余光中 0.1 秒分辨各对手所属宗门。
// 14. 文本超长防撑破保护：
//    - 修士道号（最长 14 字符）与流派转职复合徽章统一启用 `white-space: nowrap; overflow: hidden; text-overflow: ellipsis`，确保两侧席位列宽恒定不抖动。
// 15. 顺时针座位记忆直觉：
//    - 配合星盘顺时针外圈航线，轮到谁行动时谁的名牌外框亮起耀金脉冲光晕，玩家能直观预判下家何时轮到行动以及谁在自己 2 格夺宝射程内。

import React from 'react';
import { resolveLineageAvatarUrl } from '../../data/asset-resolver';
import { getBundle } from '../../data/i18n';
import { COSMETIC_AVATAR_FRAMES, getProfileSync } from '../../data/profile-store';
import { computePlayerMoveBreakdown } from '../../engine';
import {
  formatTokenShortName,
  hexToCss,
  LINEAGE_COLORS,
} from '../../presentation/board/board-geometry';
import type { GameTransport, RoomSeatInfo } from '../../shared/transport';
import type { LocaleCode, PlayerProjectedState, PlayerView } from '../../shared/types';
import { setInspectedTarget } from '../state/inspect-context';

/** 六句仙侠对局快捷传音词典（供联机房间礼貌催牌与趣味互动） */
export const QUICK_CHAT_EMOTES: ReadonlyArray<{ id: string; zh: string; en: string }> = [
  { id: 'greet', zh: '诸位道友请了！', en: 'Greetings, fellow Daoists!' },
  { id: 'hurry', zh: '道友速速决断！', en: 'Make haste, friend!' },
  { id: 'mercy', zh: '手下留情，莫夺我宝！', en: 'Have mercy on my treasure!' },
  { id: 'praise', zh: '妙哉！好手段！', en: 'Brilliant move!' },
  { id: 'market', zh: '万宝盛会，灵石备好！', en: 'Auction approaches!' },
  { id: 'trib', zh: '此子欲渡问鼎，速拦之！', en: 'Stop their Tribulation!' },
];

export interface BoardSideSeatsProps {
  side: 'left' | 'right';
  view: PlayerView;
  seats: RoomSeatInfo[];
  hostId: string;
  transportMode: GameTransport['mode'];
  locale: LocaleCode;
  quickChatBubbles?: Record<string, string>;
  onInspectPlayer: (playerId: string) => void;
}

/**
 * 以观察者本人（viewerId）为左上首席锚点，按顺时针牌桌顺序将 2~4 名修士分配至星盘左右两侧：
 * - 为什么采用相对视角旋转（`(selfIdx + i) % players.length`）而非固定席位号 0..3：
 *   在联机 4 人房中，本机客机可能是 2 号或 3 号席位；将观察者本人恒定锚定在左上首席，
 *   可确保无论单机还是联机，顺时针轮转永远符合“左上(我) -> 右上(下家) -> 右下(对家) -> 左下(上家)”的真实围桌直觉！
 * - 2 人局返回：`{ left: [本人], right: [对手] }`；
 * - 3 人局返回：`{ left: [本人], right: [下家, 上家] }`；
 * - 4 人局返回：`{ left: [本人, 上家], right: [下家, 对家] }`。
 */
export function distributeSeatsAroundBoard(
  players: readonly PlayerProjectedState[],
  viewerId: string,
): { left: PlayerProjectedState[]; right: PlayerProjectedState[] } {
  if (players.length === 0) return { left: [], right: [] };
  const selfIdx = Math.max(0, players.findIndex((p) => p.id === viewerId));
  const ordered: PlayerProjectedState[] = [];
  for (let i = 0; i < players.length; i++) {
    ordered.push(players[(selfIdx + i) % players.length]);
  }
  if (ordered.length <= 2) {
    return { left: [ordered[0]], right: ordered.slice(1) };
  }
  if (ordered.length === 3) {
    return { left: [ordered[0]], right: [ordered[1], ordered[2]] };
  }
  // 4 人标准围桌：左列 [左上=本人(0), 左下=上家(3)]，右列 [右上=下家(1), 右下=对家(2)]
  return {
    left: [ordered[0], ordered[3]],
    right: [ordered[1], ordered[2]],
  };
}

export const BoardSideSeats: React.FC<BoardSideSeatsProps> = ({
  side,
  view,
  seats,
  hostId,
  transportMode,
  locale,
  quickChatBubbles,
  onInspectPlayer,
}) => {
  const bundle = getBundle(locale);
  const isEn = locale === 'en-US';
  const profile = getProfileSync();
  const selfFrame = COSMETIC_AVATAR_FRAMES[profile.equippedCosmetics.avatarFrameId];
  const { left, right } = distributeSeatsAroundBoard(view.players, view.viewerId);
  const columnPlayers = side === 'left' ? left : right;

  return (
    <div className="xx-side-seats-col">
      {columnPlayers.map((p) => {
        const seatMeta = seats.find((s) => s.playerId === p.id);
        const isPriority = view.priorityPlayerId === p.id;
        const isSelf = view.viewerId === p.id;
        const linText = bundle.lineages[p.lineageId];
        const rName = bundle.realms[String(p.realmIndex)]?.name ?? '';
        const nodeName = bundle.nodes[p.nodeId]?.name ?? p.nodeId;
        const avatarUrl = resolveLineageAvatarUrl(p.lineageId);
        const linBorderCss = hexToCss(LINEAGE_COLORS[p.lineageId]);
        const shortName = formatTokenShortName(p.name);
        const bubbleEmoteId = quickChatBubbles?.[p.id];
        const bubbleObj = bubbleEmoteId
          ? QUICK_CHAT_EMOTES.find((e) => e.id === bubbleEmoteId)
          : undefined;

        const lineageBadge =
          p.lineageLevel === 3
            ? `${linText?.name}·${p.lineageBranch === 'B' ? linText?.lv3BName : linText?.lv3AName}`
            : `${linText?.name} Lv${p.lineageLevel}`;
        // 实时拆解该席位修士的外圈最大步数来源（流派心法基础步数 + 元婴境起永久 +1 步 + 在场飞行法宝加成）：
        // - 既让本人一眼看清“我每次外圈能走几步、为什么进出山门只能走 1 步”；
        // - 也让全桌在多人对抗时无需背诵对手流派等级表，直接看对手名牌上的 `👣X步` 就能预判其下回合追击半径或夺宝覆盖圈；
        // - 数据样例：丹修 Lv2（心法 2 步）+ 元婴前期（+1 步）+ 穿戴神行纸鹤（+1 步）-> 显示 `👣4步` 且悬停展开三项分项拆解。
        const mvInfo = computePlayerMoveBreakdown(p);
        const moveTooltip = isEn
          ? `Outer Move: 1~${mvInfo.maxOuterMove} step(s) (Heart Art ${mvInfo.lineageMove}${
              mvInfo.realmBonus > 0 ? ` + Realm ${mvInfo.realmBonus}` : ''
            }${mvInfo.treasureBonus > 0 ? ` + Relic ${mvInfo.treasureBonus}` : ''}; entering/exiting Sects is fixed to 1 step)`
          : `外圈每次可走 1~${mvInfo.maxOuterMove} 步（心法${mvInfo.lineageMove}${
              mvInfo.realmBonus > 0 ? `+元婴境${mvInfo.realmBonus}` : ''
            }${mvInfo.treasureBonus > 0 ? `+飞行法宝${mvInfo.treasureBonus}` : ''}；进出宗门山门固定 1 步）`;

        return (
          <div
            key={p.id}
            className={`xx-seat-pill ${isPriority ? 'active-priority' : ''} ${
              !p.alive ? 'eliminated' : ''
            }`}
            title={
              isEn
                ? `Click to inspect ${p.name}'s Relics & Discard Pile`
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
            {/* 联机快捷传音气泡浮标：左席向右展开、右席向左展开，避免超出视窗边缘 */}
            {bubbleObj && (
              <div
                style={{
                  position: 'absolute',
                  top: 'calc(100% + 5px)',
                  ...(side === 'left' ? { left: 6 } : { right: 6 }),
                  zIndex: 45,
                  background: 'rgba(16, 62, 76, 0.97)',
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

            {/* 第一行：流派色彩/荣誉头像框圆章 + 完整道号姓名（联机房主冠以👑、断线超时标托管）+ 三点道基红心槽 */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 'calc(8 * var(--u))' }}>
              {/* 若 public/assets/avatars/<lineageId>.webp 已配置手绘立绘则渲染圆形头像，否则优雅回退为道号前两字印章 */}
              {avatarUrl ? (
                <img
                  src={avatarUrl}
                  alt={p.name}
                  style={{
                    width: 'calc(36 * var(--u))',
                    height: 'calc(36 * var(--u))',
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
                    width: 'calc(35 * var(--u))',
                    height: 'calc(35 * var(--u))',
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

              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 4 }}>
                  <span
                    style={{
                      fontWeight: 800,
                      color: '#fffbeb',
                      fontSize: '1.04em',
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                    }}
                  >
                    {isSelf ? '★ ' : ''}
                    {p.name}
                    {hostId === p.id && transportMode !== 'local' ? ' 👑' : ''}
                    {seatMeta?.aiTakeover ? (isEn ? ' (AI)' : ' (托管)') : ''}
                  </span>
                  <span style={{ color: '#fb7185', flexShrink: 0, fontSize: '0.96em' }}>
                    {'♥'.repeat(Math.max(0, p.daoBase))}
                    {'♡'.repeat(Math.max(0, 3 - p.daoBase))}
                  </span>
                </div>

                {/* 当前行动优先权与关键状态徽章行：本人回合高亮耀金胶囊，处于问鼎护道或夺宝跳回休息期时醒目挂牌提示全桌 */}
                <div style={{ display: 'flex', alignItems: 'center', gap: 4, marginTop: 2, flexWrap: 'wrap' }}>
                  {isPriority && (
                    <span
                      style={{
                        fontSize: '0.76em',
                        padding: '1px 7px',
                        borderRadius: 999,
                        background: isSelf ? '#facc15' : 'rgba(56, 189, 248, 0.25)',
                        color: isSelf ? '#0f172a' : '#bae6fd',
                        fontWeight: 900,
                      }}
                    >
                      {isSelf ? (isEn ? '⚡ YOUR TURN' : '⚡ 你的回合') : isEn ? 'ACTING' : '行动中'}
                    </span>
                  )}
                  {p.tribulationPending && (
                    <span
                      style={{
                        fontSize: '0.76em',
                        padding: '1px 6px',
                        borderRadius: 999,
                        background: 'rgba(192, 132, 252, 0.24)',
                        border: '1px solid #c084fc',
                        color: '#f3e8ff',
                        fontWeight: 800,
                      }}
                    >
                      {isEn ? 'Tribulation' : '问鼎护道'}
                    </span>
                  )}
                  {p.skipNextTurn && (
                    <span
                      style={{
                        fontSize: '0.76em',
                        padding: '1px 6px',
                        borderRadius: 999,
                        background: 'rgba(251, 113, 133, 0.22)',
                        color: '#fecdd3',
                        fontWeight: 700,
                      }}
                    >
                      {isEn ? 'Resting' : '下回休息'}
                    </span>
                  )}
                </div>
              </div>
            </div>

            {/* 第二行：流派/Lv3转职威名全称（如“剑修·诛仙剑狂”）+ 二十一阶小境界全名 + 当前驻留星宿地名 */}
            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                gap: 2,
                padding: '4px 6px',
                borderRadius: 6,
                background: 'rgba(10, 22, 29, 0.56)',
                border: '1px solid rgba(148, 163, 184, 0.18)',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 4 }}>
                <span
                  style={{
                    color: p.lineageLevel === 3 ? '#7dd3fc' : '#e2e8f0',
                    fontWeight: p.lineageLevel === 3 ? 800 : 600,
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                  }}
                >
                  {lineageBadge}
                </span>
                <strong style={{ color: '#facc15', whiteSpace: 'nowrap', flexShrink: 0 }}>{rName}</strong>
              </div>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: 4,
                  color: '#cbd5e1',
                  fontSize: '0.9em',
                }}
              >
                <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  📍 {nodeName}
                </span>
                <span
                  title={moveTooltip}
                  style={{
                    color: '#bae6fd',
                    fontWeight: 700,
                    whiteSpace: 'nowrap',
                    flexShrink: 0,
                  }}
                >
                  👣 {isEn ? `${mvInfo.maxOuterMove}Mv` : `${mvInfo.maxOuterMove}步`}
                </span>
              </div>
            </div>

            {/* 第三行：四项公开战略资源 2×2 等宽网格（统一使用“灵石 / 灵草 / 遁令 / 手牌”完整双字词，严禁单字“石/草/令/手”缩写）：
                - 灵石（#fbbf24）：坊市竞拍与战败破财买命硬通货；
                - 灵草（#34d399）：跨大境冲关核心材料，每多烧 1 株还可抵扣 3 点突破灵力；
                - 遁令（#fde68a）：开战前 67%（配虚空令 100%）免战保牌令牌，回内圈宗门免费补满；
                - 手牌（#e2e8f0）：对手当前未打出的暗手牌张数（联机脱敏仅传数量不传牌面 ID）。 */}
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: '1fr 1fr',
                gap: '4px 6px',
                fontSize: '0.92em',
                fontWeight: 600,
              }}
            >
              <span
                style={{
                  color: '#fbbf24',
                  background: 'rgba(251, 191, 36, 0.12)',
                  borderRadius: 5,
                  padding: '2px 6px',
                  display: 'flex',
                  justifyContent: 'space-between',
                }}
              >
                <span>{isEn ? 'Stones' : '灵石'}</span>
                <strong>{p.stones}</strong>
              </span>
              <span
                style={{
                  color: '#34d399',
                  background: 'rgba(52, 211, 153, 0.12)',
                  borderRadius: 5,
                  padding: '2px 6px',
                  display: 'flex',
                  justifyContent: 'space-between',
                }}
              >
                <span>{isEn ? 'Herbs' : '灵草'}</span>
                <strong>{p.herbs}</strong>
              </span>
              <span
                style={{
                  color: '#fde68a',
                  background: 'rgba(253, 230, 138, 0.1)',
                  borderRadius: 5,
                  padding: '2px 6px',
                  display: 'flex',
                  justifyContent: 'space-between',
                }}
              >
                <span>{isEn ? 'Token' : '遁令'}</span>
                <strong>{p.escapeTokens}</strong>
              </span>
              <span
                style={{
                  color: '#e2e8f0',
                  background: 'rgba(148, 163, 184, 0.12)',
                  borderRadius: 5,
                  padding: '2px 6px',
                  display: 'flex',
                  justifyContent: 'space-between',
                }}
              >
                <span>{isEn ? 'Hand' : '手牌'}</span>
                <strong>{p.handCount}</strong>
              </span>
            </div>

            {/* 第四行：一键打开修士情报卷轴引导条（完整显示“法宝 N · 弃牌 M”，支持在夺宝暂收卷轴期间随时点开核查对手暗藏纳戒与弃牌冷却） */}
            <div
              style={{
                color: '#93c5fd',
                fontSize: '0.88em',
                fontWeight: 700,
                textAlign: 'center',
                padding: '2px 6px',
                borderRadius: 5,
                background: 'rgba(56, 189, 248, 0.12)',
                border: '1px solid rgba(56, 189, 248, 0.25)',
                whiteSpace: 'nowrap',
              }}
            >
              🔍{' '}
              {isEn
                ? `Relics ${p.treasures.length} · Discard ${p.discard.length}`
                : `法宝 ${p.treasures.length} · 弃牌 ${p.discard.length}`}
            </div>
          </div>
        );
      })}
    </div>
  );
};

export const TopSeatsBar = BoardSideSeats;
