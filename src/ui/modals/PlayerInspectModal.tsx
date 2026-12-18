// 任意席位修士公开情报检视弹窗（src/ui/modals/PlayerInspectModal.tsx，L6 界面层）。
// 职责与防作弊边界：
// 1. 点击顶栏任意修士名牌（本人或对手）即可展开，透明展示其【当前流派与 Lv3 转职分支能力】【留场法宝（含❓暗藏纳戒）】【妖兽战利品匣】与【公开个人弃牌堆】；
// 2. 严格遵守桌游公开信息准则：对手暗手牌与抽牌堆顺序不可见，对手尚未亮明的战斗法宝仅显示为 `hidden_treasure`（暗藏纳戒），其余已公开法宝与弃牌堆卡牌全部支持悬停 2.2× 高清大卡检视！
//
// 为什么在《问鼎元婴》中必须允许随时检视任意对手的法宝槽、转职分支与公开弃牌堆：
// 1. 支撑外圈“杀人夺宝”与“主动挑战”的深度记牌算路：
//    - 在决定是否押上“跳过自己下一回合”去强抢对手刚买的外圈卡前，高水平玩家需要核查两件事：
//      ① 对手面前装了几件常驻资源法宝、藏了几枚 `❓ 暗藏纳戒`（预估其潜在战中爆发上限），以及手上还握有几枚保命【宗门遁令】；
//      ② 对手的【公开个人弃牌堆】里已经用掉了哪些强力战斗法宝（例如若其《子母追魂雷》或《护身玉牌》刚在上轮用过躺在弃牌堆里，则此刻其纳戒空虚正是出手良机！）。
// 2. 彻底消除 Lv3 双分支转职信息盲区：
//    - 六大流派升至 Lv3 后的 A/B 双分支能力差异巨大（例如魔修转【血海魔尊】打跌人白升小阶，转【诡道阴魔】则夺宝射程扩至 3 格且买命灵石减半）；
//    - 本面板在顶部醒目印出该修士当前的转职威名并将该等级/分支的完整神通原文直接铺开，新手无需翻规则书背全职业表也能知己知彼。
// 3. 与「暂收卷轴」无缝协同（z-index 层级编排）：
//    - 当玩家在夺宝或竞拍弹窗点击顶部【暂收卷轴】后，点击顶栏任意席位即可在 `z-index: 90` 唤出本检视窗；
//    - 而在本检视窗内将鼠标滑过对手弃牌堆或已亮明法宝时，左下的 `<CardInspectOverlay />`（`z-index: 95`）会进一步浮于本窗口之上展示 2.2× 无截断高清大卡！
// 4. 防透视安全保证：
//    - 本组件消费的 `player` 对象源自后端 `buildProjectedPlayerView` 脱敏后的 `PlayerProjectedState`：
//      对手的暗手牌仅展示张数 `player.handCount`，抽牌堆仅展示剩余总张数 `player.deckCount`，从数据源头杜绝泄露任何非公开牌序。
// 5. 三分区公开情报阅读动线设计：
//    - 顶部铭牌区：一眼看清目标修士的【道号】【流派与 Lv3 转职分支威名】【当前小阶境界】【所在星宿地名】【道基血量 X/3】【灵石/灵草】以及【🪙 宗门遁令持有数】；
//    - 第一分区（常驻护身法宝槽）：回显 `(已装件数 / 该境界+器修槽位上限)`，对本人或已开战亮明过的法宝展示完整 `<CardView />`，对他人未翻开的战斗法宝展示 `❓ 暗藏纳戒`；
//    - 第二分区（妖兽战利品匣）：展示目标已猎杀的每只妖兽名称、经验值与三色材料标签，帮助玩家预判对手还差哪只妖兽就能完成 Lv3 转职（以便提前抢杀卡材料！）；
//    - 第三分区（公开个人弃牌堆）：设置 `maxHeight: 34vh; overflowY: auto` 自适应滚动网格，完整平铺目标已打出和刚购入的全部弃牌堆卡牌，记牌算概率一目了然。
// 6. 本人席位与对手席位同构检视价值：
//    - 点击对手席位：重点侦察其 `❓ 暗藏纳戒` 数量、剩余【宗门遁令】、已收集妖兽材料（预判其何时转职 Lv3）及公开弃牌堆核心杀招冷却情况；
//    - 点击本人席位：可在一张宽屏大卷轴内同时看全自己的功法全文、在场法宝、战利品与弃牌堆，方便在规划大境洗髓前做全局牌组盘点；
// 7. 键盘与遮罩快速关闭契约：
//    - 在 `GameTable` 全局快捷键栈中，当本检视窗处于打开态时按下 `[ESC]` 键会优先关闭本窗口（而不误弹暂停菜单）；
//    - 点击外层半透明背景遮罩或右上角 `✕ 关闭` 按钮同样即刻收起，保持博弈节奏轻快顺手。

import React from 'react';
import { getBundle, getLocale } from '../../data/i18n';
import { loadGameDatabase } from '../../data/loader';
import type { PlayerView } from '../../shared/types';
import { CardView } from '../cards/CardView';

export interface PlayerInspectModalProps {
  view: PlayerView;
  targetPlayerId: string | null;
  onClose: () => void;
}

export const PlayerInspectModal: React.FC<PlayerInspectModalProps> = ({
  view,
  targetPlayerId,
  onClose,
}) => {
  if (!targetPlayerId) return null;
  const player = view.players.find((p) => p.id === targetPlayerId);
  if (!player) return null;

  const db = loadGameDatabase();
  const bundle = getBundle();
  const isEn = getLocale() === 'en-US';
  const linText = bundle.lineages[player.lineageId];
  const realmName = bundle.realms[String(player.realmIndex)]?.name ?? '';
  const nodeName = bundle.nodes[player.nodeId]?.name ?? player.nodeId;
  const treasureCap =
    db.realms[player.realmIndex].treasureCap + (player.lineageId === 'qi' ? 1 : 0);

  // 解析当前流派等级与 Lv3 转职称号及完整神通说明
  const branchTitle =
    player.lineageLevel === 3
      ? player.lineageBranch === 'B'
        ? linText?.lv3BName
        : linText?.lv3AName
      : `Lv${player.lineageLevel}`;
  const currentArtDesc =
    player.lineageLevel === 1
      ? linText?.lv1Desc
      : player.lineageLevel === 2
        ? linText?.lv2Desc
        : player.lineageBranch === 'B'
          ? linText?.lv3BDesc
          : linText?.lv3ADesc;

  return (
    <div className="xx-modal-backdrop" style={{ zIndex: 90 }} onClick={onClose}>
      <div
        className="xx-modal-scroll"
        style={{ width: 'min(calc(860 * var(--u)), 95vw)' }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* 顶部：修士道号、境界、流派转职分支与核心公开指标 */}
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: 10,
            borderBottom: '1px solid rgba(201,164,92,0.32)',
            paddingBottom: 10,
          }}
        >
          <div>
            <h2 style={{ margin: 0, color: '#fffbeb', fontFamily: 'var(--font-serif)' }}>
              🔍 {player.name} · {linText?.name}【{branchTitle}】
            </h2>
            <div style={{ fontSize: '0.94em', color: '#fde68a', marginTop: 4 }}>
              {realmName} ｜ @{nodeName} ｜ {isEn ? 'Dao Base' : '道基'} {player.daoBase}/3 ｜{' '}
              {isEn ? 'Stones' : '灵石'} {player.stones} ｜ {isEn ? 'Herbs' : '灵草'} {player.herbs} ｜{' '}
              🪙 {isEn ? 'Escape Token' : '宗门遁令'} ×{player.escapeTokens}
            </div>
          </div>
          <button className="xx-btn" onClick={onClose}>
            ✕ {isEn ? 'Close' : '关闭'}
          </button>
        </div>

        {/* 流派与转职当前生效被动/主动神通说明 */}
        <div
          style={{
            background: 'rgba(16, 62, 76,0.82)',
            border: '1px solid rgba(245,196,105,0.3)',
            borderRadius: 9,
            padding: '10px 14px',
            fontSize: '0.95em',
            lineHeight: 1.5,
          }}
        >
          <strong style={{ color: '#facc15' }}>
            《{linText?.artName}》({branchTitle})：
          </strong>
          <span style={{ color: '#e2e8f0' }}>{currentArtDesc}</span>
        </div>

        {/* 分区 1：在场常驻法宝（对手未公开的战斗法宝自动显示为❓暗藏纳戒） */}
        <div>
          <div style={{ fontWeight: 700, color: '#fde68a', marginBottom: 8 }}>
            🛡️ {isEn ? 'Equipped Treasures' : '常驻护身法宝槽'} ({player.treasures.length}/
            {treasureCap})
          </div>
          {player.treasures.length === 0 ? (
            <div style={{ color: '#94a3b8', fontSize: '0.92em' }}>
              {isEn ? 'No treasures currently equipped.' : '当前未装备任何常驻法宝。'}
            </div>
          ) : (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
              {player.treasures.map((eq) => (
                <CardView
                  key={eq.instanceId}
                  cardId={eq.cardId}
                  zoneLabel={
                    eq.cardId === 'hidden_treasure'
                      ? isEn
                        ? 'Concealed Ring'
                        : '对手暗藏纳戒'
                      : isEn
                        ? `${player.name}'s Treasure`
                        : `${player.name}的在场法宝`
                  }
                />
              ))}
            </div>
          )}
        </div>

        {/* 分区 2：已猎获的妖兽战利品匣 */}
        <div>
          <div style={{ fontWeight: 700, color: '#fda4af', marginBottom: 6 }}>
            🎖️ {isEn ? 'Monster Trophies' : '妖兽战利品匣'} ({player.trophies.length})
          </div>
          {player.trophies.length === 0 ? (
            <div style={{ color: '#94a3b8', fontSize: '0.92em' }}>
              {isEn ? 'No monster trophies collected yet.' : '暂未收集妖兽战利品。'}
            </div>
          ) : (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              {player.trophies.map((tr) => (
                <span
                  key={tr.id}
                  className="xx-tag"
                  style={{
                    background: 'rgba(120, 53, 15, 0.45)',
                    border: '1px solid rgba(251,191,36,0.5)',
                    color: '#fde68a',
                  }}
                >
                  {bundle.cards[tr.cardId]?.name ?? tr.cardId} · {tr.exp}
                  {isEn ? ' EXP' : '经验'} [{tr.materials.map((m) => bundle.materials[m]).join('/')}]
                </span>
              ))}
            </div>
          )}
        </div>

        {/* 分区 3：公开个人弃牌堆（供全桌记牌核算对手卡组构成） */}
        <div>
          <div style={{ fontWeight: 700, color: '#7dd3fc', marginBottom: 8 }}>
            🗂️ {isEn ? 'Public Discard Pile' : '公开个人弃牌堆'} ({player.discard.length}{' '}
            {isEn
              ? `cards · Hand: ${player.handCount}, Draw Pile: ${player.deckCount}`
              : `张 · 当前暗手牌 ${player.handCount} 张 / 剩余抽牌堆 ${player.deckCount} 张`}
            )
          </div>
          {player.discard.length === 0 ? (
            <div style={{ color: '#94a3b8', fontSize: '0.92em' }}>
              {isEn ? 'Discard pile is currently empty.' : '个人弃牌堆当前为空。'}
            </div>
          ) : (
            <div
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                gap: 10,
                maxHeight: '34vh',
                overflowY: 'auto',
                padding: 4,
              }}
            >
              {player.discard.map((c) => (
                <CardView
                  key={c.instanceId}
                  cardId={c.cardId}
                  zoneLabel={
                    isEn ? `${player.name}'s Discard` : `${player.name}的公开弃牌堆`
                  }
                />
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
