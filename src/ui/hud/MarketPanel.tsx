// 中央三组公开仙市牌列组件（src/ui/hud/MarketPanel.tsx，L6 界面层）。
// 职责：
// 1. 自适应页签（内圈默认看宗门 3 格，出山自动切大荒 6 格，随时可切回看另一环或预览万宝坊市 3 件稀有拍品）；
// 2. 联动打牌/买牌飞牌特效：购入卡牌点击瞬间从该卡原位飞出一道金光落入左下个人弃牌堆，斩杀妖兽点击瞬间原地迸发赤金剑芒！

// 三大中央牌列规则与视觉反馈对照（供后续扩充新市场页签或特殊商店机制参考）：
// 1. 内圈宗门牌列（3 格）：总库 24 张过渡功法/基础法器，买空即止不重洗，仅限身处 I-1..I-4 宗门安全区的修士用灵力购入；
// 2. 外圈大荒牌列（6 格）：总库 54 张高阶神通、灵宝与妖兽，买牌或斩妖后当场补齐 6 格，且万宝楼船每次进坊市时自动淘汰最左侧 1 张旧牌；
//    点击可购牌发射飞向弃牌堆的金色流光（flightKind='buy_card'），点击可斩妖兽迸发原地十字剑芒（flightKind='slay_monster'）；
// 3. 万宝坊市预览列（3 格）：总库 18 张破境仙丹/上古秘术/镇教至宝，平时公开供全桌规划攒灵石策略，楼船抵 O-4/O-8/O-12 时开拍置牌库顶。

// 仙市交互权限与防误触设计细节：
// - 跨环空间隔离（规则 1）：内圈宗门修士点开【窥看大荒】页签时，由于引擎 `getLegalActions` 未下发外圈 `BUY_CARD / SLAY_MONSTER`，
//   全部 6 张外圈牌自然处于只读检视态（悬停仍可弹出 2.2× 高清大卡看清效果与战利品材料），顶栏同步提示“须出山后方可交互”；
// - 货币分流防呆：外圈法术与法宝牌仅绑定灵力购买动作 `buyAct`，外圈妖兽牌仅绑定法力讨伐动作 `slayAct`，从源头杜绝买错妖兽；
// - 高速查找性能：每次渲染前将 `view.legalActions` 中的购牌与斩妖动作转为 `Map<instanceId, GameAction>`，9 张展示卡查表总复杂度严格 O(1)。
//
// 实付动态折扣费用自动回显（overrideCost 数据流）：
// - 引擎仅负责判合法，但前端渲染仙市卡牌时若玩家触发了阵符修 Lv2+“首购 -1 灵”、器修 Lv2+“买法宝 -1 灵”或剑修“首战大妖 -1 法”，
//   玩家悬停与查看牌面时可结合自身当前灵力/法力球高亮绿色可买边框（`actionMode="buyable"`）或赤金可斩边框（`actionMode="slayable"`），
//   不可交互牌统一退为沉稳暗框（`actionMode="disabled"`），视觉焦点一目了然。
//
// 原位补牌（In-Place Slot Refill）与快捷键交互契约（v0.3.0）：
// - 内圈 3 格与外圈 6 格卡牌被购入、斩杀或坊市汰旧时，后端引擎通过 `replaceCentralRowSlot` 直接在原数组下标替换新卡并赋予递增 `enteredSeq`，
//   左右邻居卡牌绝不发生平移跳位，避免玩家伸手点击第 3 张卡时因前序位移误触买错；
// - 玩家在牌桌无模态遮罩期间按下键盘 `[Tab]` 键时，父容器递增 `tabCycleTick` 驱动本面板在【当前环 -> 跨环窥视 -> 万宝坊市】三页签间丝滑轮换；
// - 万宝坊市（auctionRow）遵循 3-5-4 不规则巡航节拍（O-3 东海 -> O-8 南疆 -> O-12 北冥），成交拍品直置得主个人抽牌堆顶。
// v0.3.7 右上极简顶栏与引擎同源折后实付回显契约：
// - 标题精简为单行不换行的 `仙市商店`（`Market Shop`），页签压缩为 `宗门(3) / 外圈(6) / 拍卖(3)`，右上角仅保留单一 `☰ 菜单` 按钮（字号、全屏、语言、倍速与律典均统一收口至菜单与系统设置中）；
// - 每张商店卡牌直接调用引擎导出的 `getBuyCardQiCost` 与 `getMonsterManaCost` 传入 `CardView.overrideCost` 及差额悬停提示，确保阵符修首购减灵、器修买法宝减灵、剑修斩大妖减法与九天劫数加费在卡面右上角 100% 实时精确显示。
import React, { useEffect, useState } from 'react';
import { getBundle, getLocale } from '../../data/i18n';
import { loadGameDatabase } from '../../data/loader';
import { getBuyCardQiCost, getMonsterManaCost } from '../../engine';
import type { GameAction } from '../../shared/actions';
import type { PlayerView } from '../../shared/types';
import { CardView } from '../cards/CardView';

/**
 * 中央三组公开牌列组件入参：
 * - view           : 包含宗门 innerRow(3张原位补牌)、大荒 outerRow(6张原位补牌) 与万宝坊市 auctionRow(3张) 明牌快照；
 * - speedScale     : 透传当前 1x/2x 演出倍速给飞牌特效引擎；
 * - tabCycleTick   : 响应键盘 Tab 快捷键轮换仙市三页签的递增信号；
 * - onOpenPauseMenu: 右上角唯一的【☰ 菜单】按钮回调（字号与全屏等低频设置统一收纳进菜单设置，保持右上角极简清爽）。
 */
export interface MarketPanelProps {
  view: PlayerView;
  speedScale: 1 | 2;
  tabCycleTick?: number;
  onOpenPauseMenu?: () => void;
  onAction: (action: GameAction) => void;
}

export const MarketPanel: React.FC<MarketPanelProps> = ({
  view,
  speedScale,
  tabCycleTick = 0,
  onOpenPauseMenu,
  onAction,
}) => {
  const db = loadGameDatabase();
  const isEn = getLocale() === 'en-US';
  const bundle = getBundle();
  const self = view.players.find((p) => p.id === view.viewerId);
  const inInner = self ? db.mapById[self.nodeId]?.ring === 'inner' : true;
  const [activeTab, setActiveTab] = useState<'current' | 'other' | 'auction'>('current');

  // 键盘 Tab 快捷键触发时按 current -> other -> auction 循环切换展示页签
  useEffect(() => {
    if (tabCycleTick <= 0) return;
    setActiveTab((prev) =>
      prev === 'current' ? 'other' : prev === 'other' ? 'auction' : 'current',
    );
  }, [tabCycleTick]);

  // 从引擎 legalActions 构建 O(1) 可购/可斩索引，避免前端重复算费
  const buyActionByInstance = new Map<string, GameAction>();
  const slayActionByInstance = new Map<string, GameAction>();
  for (const act of view.legalActions) {
    if (act.type === 'BUY_CARD') buyActionByInstance.set(act.instanceId, act);
    if (act.type === 'SLAY_MONSTER') slayActionByInstance.set(act.instanceId, act);
  }

  // 计算当前激活页签对应的展示目标：
  // 1. 'current' 页签智能绑定本人当前所在内外环（身处宗门看宗门 3 格，跨出山门自动切大荒 6 格）；
  // 2. 'other' 页签供跨环战略侦察（如身处宗门提前观察大荒刷出了哪些核心转职材料妖兽以决定往哪道山门出山）；
  // 3. 'auction' 页签常驻公示万宝楼船抵达 O-4/O-8/O-12 时可供起拍挑选的 3 张仙丹/上古秘术/高阶至宝。
  const showingInner =
    (activeTab === 'current' && inInner) || (activeTab === 'other' && !inInner);
  const showingOuter =
    (activeTab === 'current' && !inInner) || (activeTab === 'other' && inInner);

  // 计算商店卡牌暂未满足条件时的直白差额反馈（供鼠标悬停 2.2× 大卡与点击轻抖反馈共用，彻底告别商店灰卡无反应）
  const isMyActionStep =
    view.priorityPlayerId === view.viewerId &&
    view.phase === 'TURN_ACTION' &&
    !view.pendingChoice;

  const getShopDisabledHint = (cardId: string, zone: 'inner' | 'outer' | 'auction'): string => {
    if (zone === 'auction') {
      return isEn
        ? 'Bidding opens when the Auction Boat reaches a Market'
        : '拍卖宝船抵达坊市格时开启灵石竞拍';
    }
    if (zone === 'inner' && !inInner) {
      return isEn ? 'Return to an Inner Sect to buy here' : '需回到内圈宗门才可在此购买';
    }
    if (zone === 'outer' && inInner) {
      return isEn ? 'Step out of the Sect Gate first' : '需走出宗门山门后才可购买或讨伐';
    }
    if (!isMyActionStep) {
      return isEn ? 'Available in your Action step' : '到你的第 2 步行动阶段即可操作';
    }
    const cfg = db.cardById[cardId];
    if (!cfg || !self) return '';
    if (cfg.category === 'monster') {
      const realCost = getMonsterManaCost(self, cardId, view);
      const lack = Math.max(1, realCost - self.mana);
      return isEn ? `Need ${lack} more Mana to slay` : `还差 ${lack} 点法力可讨伐`;
    }
    const realCost = getBuyCardQiCost(self, cardId);
    const lack = Math.max(1, realCost - self.qi);
    return isEn ? `Need ${lack} more Qi to buy` : `还差 ${lack} 点灵力可购买`;
  };

  const resolveEffectiveShopCost = (cardId: string, zone: 'inner' | 'outer'): number | undefined => {
    const cfg = db.cardById[cardId];
    if (!cfg || !self) return undefined;
    if (cfg.category === 'monster') {
      return getMonsterManaCost(self, cardId, view);
    }
    if ((zone === 'inner' && inInner) || (zone === 'outer' && !inInner)) {
      return getBuyCardQiCost(self, cardId);
    }
    return cfg.cost;
  };

  return (
    <div className="xx-panel-card" data-tut-zone="market">
      <div className="xx-panel-header" style={{ flexWrap: 'nowrap' }}>
        <span style={{ fontSize: '0.96em', whiteSpace: 'nowrap', flexShrink: 0 }}>
          {bundle.ui.marketHeader}
        </span>
        <div style={{ display: 'flex', alignItems: 'center', gap: 4, flexShrink: 0 }}>
          <button
            className={`xx-btn ${activeTab === 'current' ? 'xx-btn-gold' : ''}`}
            style={{ padding: '2px 6px', fontSize: '0.78em' }}
            onClick={() => setActiveTab('current')}
          >
            {inInner ? bundle.ui.tabSect : bundle.ui.tabWild}
          </button>
          <button
            className={`xx-btn ${activeTab === 'other' ? 'xx-btn-gold' : ''}`}
            style={{ padding: '2px 6px', fontSize: '0.78em' }}
            onClick={() => setActiveTab('other')}
          >
            {inInner ? bundle.ui.tabPeekWild : bundle.ui.tabPeekSect}
          </button>
          <button
            className={`xx-btn ${activeTab === 'auction' ? 'xx-btn-gold' : ''}`}
            style={{ padding: '2px 6px', fontSize: '0.78em' }}
            onClick={() => setActiveTab('auction')}
          >
            {bundle.ui.tabAuction}
          </button>
          {onOpenPauseMenu && (
            <button
              className="xx-btn xx-btn-gold"
              style={{ padding: '2px 8px', fontSize: '0.8em', marginLeft: 2 }}
              onClick={onOpenPauseMenu}
              title={isEn ? 'Menu (ESC)' : '菜单 (ESC)'}
            >
              ☰ {isEn ? 'Menu' : '菜单'}
            </button>
          )}
        </div>
      </div>

      {/* 分支 1：内圈宗门 3 格过渡微缩牌列（可买牌显示古铜钱买牌光标，未够灵力牌显示灵眸检视光标并上浮提示差额） */}
      {showingInner && (
        <div>
          <div style={{ fontSize: '0.8em', color: '#cbd5e1', marginBottom: 4 }}>
            {isEn
              ? `Sect Shop (${view.innerDeckCount}) · 🛒 Qi buys into Discard (auto-reshuffles into hand!)`
              : `宗门商店(余${view.innerDeckCount}) · 🛒灵力买牌（新牌先存左下弃牌堆，摸空自动洗回手里）`}
          </div>
          <div className="xx-market-grid">
            {view.innerRow.map((item) => {
              const buyAct = buyActionByInstance.get(item.instanceId);
              return (
                <CardView
                  key={item.instanceId}
                  cardId={item.cardId}
                  compact
                  mini
                  overrideCost={resolveEffectiveShopCost(item.cardId, 'inner')}
                  zoneLabel={isEn ? 'Inner Sect' : '宗门牌列'}
                  actionMode={buyAct ? 'buyable' : 'none'}
                  disabledHint={buyAct ? undefined : getShopDisabledHint(item.cardId, 'inner')}
                  flightKind={buyAct ? 'buy_card' : undefined}
                  speedScale={speedScale}
                  onClick={buyAct ? () => onAction(buyAct) : undefined}
                />
              );
            })}
          </div>
        </div>
      )}

      {/* 分支 2：外圈大荒 6 格混合微缩牌列（🛒灵力买牌 / ⚔️法力讨伐妖兽，全态势悬停微抬交互） */}
      {showingOuter && (
        <div>
          <div style={{ fontSize: '0.8em', color: '#cbd5e1', marginBottom: 4 }}>
            {isEn
              ? `Wilds Shop (${view.outerDeckCount})${inInner ? ' · Exit Sect first' : ' · 🛒 Qi=Buy to Discard | ⚔️ Mana=Slay for Stones & Heart Art Trophy'}`
              : `外圈商店(余${view.outerDeckCount})${inInner ? ' · 走出山门后可买/打' : ' · 🛒买牌存弃牌堆循环｜⚔️法力打怪掉灵石与心法材料'}`}
          </div>
          <div className="xx-market-grid">
            {view.outerRow.map((item) => {
              const buyAct = buyActionByInstance.get(item.instanceId);
              const slayAct = slayActionByInstance.get(item.instanceId);
              const active = Boolean(slayAct || buyAct);
              return (
                <CardView
                  key={item.instanceId}
                  cardId={item.cardId}
                  compact
                  mini
                  overrideCost={resolveEffectiveShopCost(item.cardId, 'outer')}
                  zoneLabel={isEn ? 'Outer Wilds' : '大荒牌列'}
                  actionMode={slayAct ? 'slayable' : buyAct ? 'buyable' : 'none'}
                  disabledHint={active ? undefined : getShopDisabledHint(item.cardId, 'outer')}
                  flightKind={slayAct ? 'slay_monster' : buyAct ? 'buy_card' : undefined}
                  speedScale={speedScale}
                  onClick={
                    slayAct
                      ? () => onAction(slayAct)
                      : buyAct
                        ? () => onAction(buyAct)
                        : undefined
                  }
                />
              );
            })}
          </div>
        </div>
      )}

      {/* 分支 3：万宝坊市稀有拍品 3 格微缩预览区 */}
      {activeTab === 'auction' && (
        <div>
          <div style={{ fontSize: '0.8em', color: '#cbd5e1', marginBottom: 4 }}>
            {isEn
              ? `Auction Relics (${view.auctionDeckCount}) · 🔨 Boat at Market opens bidding (goes to Deck Top!)`
              : `坊市神装(余${view.auctionDeckCount}) · 🔨宝船到坊市开拍，拍得直放抽牌堆最上面！`}
          </div>
          <div className="xx-market-grid">
            {view.auctionRow.map((item) => (
              <CardView
                key={item.instanceId}
                cardId={item.cardId}
                compact
                mini
                zoneLabel={isEn ? 'Auction Preview' : '万宝坊市预览'}
                disabledHint={getShopDisabledHint(item.cardId, 'auction')}
              />
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
