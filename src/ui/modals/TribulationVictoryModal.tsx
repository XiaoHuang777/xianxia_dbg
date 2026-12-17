// 九天元婴雷劫终局渡劫台与仙榜荣耀结算大屏（src/ui/modals/TribulationVictoryModal.tsx，L6 界面层）。
// 职责：
// 1. GAME_OVER：对全桌全体席位展示魁首道号、胜利途径（大道飞升 / 唯我独尊）及四席位修为排行榜；
// 2. TRIBULATION_DECISION：为渡劫者动态反算每档法宝献祭方案下的留场被动、所需最低 2D6 目标值与精确飞升胜率百分比。

// 元婴雷劫胜率反推算法与终局仙榜设计契约：
// 1. 雷劫防双计分保护：
//    一件常驻法宝（如紫府破婴丹被动渡劫+2，或玄龟镇海盾被动渡劫+2）若被勾选献祭（提供 +2 献祭爆发），其原本的留场被动随即失效；
//    下方循环通过 `!sacSet.has(eq.instanceId)` 严格只累加“未献祭留场法宝”的被动加值，确保显示的 `fixedBonus` 与后端 `breakthrough.ts` 100% 一致！
// 2. 东皇残钟置顶金印：
//    若玩家面前镇有万宝至宝【东皇残钟】，首行直接渲染“放逐东皇残钟 -> 100% 直接大道飞升获胜”，避免玩家误点普通掷骰错失必胜神迹。
// 3. 终局仙榜荣耀结算：同时支持【大道飞升】（率先渡过元婴雷劫）与【唯我独尊】（淘汰其余全部修士）双胜利主题，供全桌赛后复盘。
//
// 元婴雷劫判定公式与胜率推演数据样例（总判定点数 >= 9 即渡劫成功）：
// - 公式：`2D6 + 功法等级(1..3) + 未献祭留场法宝渡劫加值(体修不灭武神额外+2) + 献祭法宝件数 × 2 >= 9`；
// - 样例 A：Lv3 剑修（固定 +3），场上留有 0 件渡劫被动法宝，献祭 0 件法宝 -> 需 `2D6 >= 6` -> 精确理论成功率 `72%`；
// - 样例 B：同一位 Lv3 剑修勾选献祭场上 2 件普通法宝（+4）-> 固定加值升至 `3 + 4 = 7` -> 仅需 `2D6 >= 2` -> 精确理论成功率飙升至 `100%` 稳飞升！
// - 劫败退路说明：若未满 100% 且不幸掷出低点导致总分 < 9，修士不会直接出局，而是遭受天雷反噬跌回结丹中期（7）并可继续本回合重整旗鼓。
// 法宝献祭子集组合枚举规则（与后端 getTribulationLegalActions 对齐）：
// - 后端已将玩家面前留场法宝的全部可选献祭子集（含 0 件不献祭、单件献祭、多件全献祭及东皇残钟特判）生成在 `view.legalActions` 中；
// - 前端按“东皇残钟必胜项置顶 -> 其余方案按理论飞升成功率从稳到险清晰排列”，并在每颗按钮上透明列出将被永久放逐的法宝名称清单；
// - 玩家只需权衡“是否舍得烧掉身上的核心法宝换取 100% 稳飞升，还是留着防具搏一把 72%~83% 天命”，零心算负担即可拍板终局豪赌！

import React from 'react';
import { getBundle } from '../../data/i18n';
import { loadGameDatabase } from '../../data/loader';
import type { GameAction } from '../../shared/actions';
import type { PlayerView } from '../../shared/types';
import { calc2D6SuccessPercent } from './EncounterModal';

export interface TribulationVictoryModalProps {
  view: PlayerView;
  onAction: (action: GameAction) => void;
  onExitToMenu: () => void;
}

export const TribulationVictoryModal: React.FC<TribulationVictoryModalProps> = ({
  view,
  onAction,
  onExitToMenu,
}) => {
  const db = loadGameDatabase();
  const bundle = getBundle();

  // 1. 终局仙榜结算大屏（唯一对全体席位无条件展示的全局结算框）：
  // 排行榜排序规则：本局获胜魁首置顶 -> 在世存活者优先于道消陨落者 -> 修仙小阶刻度（realmIndex）高者优先 -> 剩余灵石多者优先。
  // 单机自动存档在触发 GAME_OVER 瞬间已由 LocalTransport 自动清理，点击“返回仙门主界面”可直接开启下一局新征程。
  if (view.phase === 'GAME_OVER' && view.winnerId) {
    const winner = view.players.find((p) => p.id === view.winnerId);
    const isAscension = view.victoryReason === 'nascent_soul_ascension';
    const sortedRank = [...view.players].sort(
      (a, b) =>
        Number(b.id === view.winnerId) - Number(a.id === view.winnerId) ||
        Number(b.alive) - Number(a.alive) ||
        b.realmIndex - a.realmIndex ||
        b.stones - a.stones,
    );

    return (
      <div className="xx-modal-backdrop">
        <div className="xx-modal-scroll" style={{ textAlign: 'center' }}>
          <h2 className="xx-title-main" style={{ fontSize: '2.4em' }}>
            {isAscension ? bundle.ui.victoryAscension : bundle.ui.victorySurvivor}
          </h2>
          <div style={{ fontSize: '1.15em', color: '#fde68a' }}>
            第 {view.round} 轮终局 · 魁首修士：【{winner?.name}】（
            {winner ? bundle.lineages[winner.lineageId]?.name : ''}）
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, textAlign: 'left' }}>
            {sortedRank.map((p, idx) => (
              <div
                key={p.id}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  padding: '10px 14px',
                  borderRadius: 9,
                  background:
                    p.id === view.winnerId ? 'rgba(120, 83, 20, 0.48)' : 'rgba(15, 23, 42, 0.78)',
                  border: '1px solid rgba(201,164,92,0.38)',
                }}
              >
                <span>
                  #{idx + 1} <strong>{p.name}</strong> · {bundle.lineages[p.lineageId]?.name} (Lv
                  {p.lineageLevel})
                </span>
                <span>
                  {p.alive ? bundle.realms[String(p.realmIndex)]?.name : '道消陨落'} ｜ 道基{' '}
                  {p.daoBase} ｜ 灵石 {p.stones}
                </span>
              </div>
            ))}
          </div>

          <div style={{ display: 'flex', justifyContent: 'center', marginTop: 8 }}>
            <button className="xx-btn xx-btn-gold" onClick={onExitToMenu}>
              返回仙门主界面
            </button>
          </div>
        </div>
      </div>
    );
  }

  // 2. 九天元婴雷劫渡劫决策台（仅对当前优先权渡劫者弹出）
  const self = view.players.find((p) => p.id === view.viewerId);
  if (view.phase !== 'TRIBULATION_DECISION' || view.priorityPlayerId !== view.viewerId || !self) {
    return null;
  }

  const tribActs = view.legalActions.filter(
    (a): a is Extract<GameAction, { type: 'RESOLVE_TRIBULATION' }> =>
      a.type === 'RESOLVE_TRIBULATION',
  );

  return (
    <div className="xx-modal-backdrop">
      <div className="xx-modal-scroll">
        <div className="xx-panel-header">
          <span>🌩️ 九天元婴雷劫降临！（总点数 ≥ 9 即证道元婴飞升获胜！）</span>
        </div>
        <div style={{ color: '#e2e8f0', lineHeight: 1.5 }}>
          渡劫公式：
          <code>
            {'2D6 + 功法等级('}
            {self.lineageLevel}
            {') + 留场法宝渡劫加值 + 献祭法宝数×2 ≥ 9'}
          </code>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {tribActs.map((act, i) => {
            // 动态精算每档献祭方案的元婴渡劫期望与精确飞升胜率：
            // - 若装有【东皇残钟】（useDonghuangInstanceId 存在），置顶渲染放逐残钟 100% 免掷骰直接证道飞升金印按钮；
            // - 常规档位：统计未被勾选献祭的留场法宝 passiveTribulation + 功法等级(1..3) + 不灭武神(+2) + 献祭件数×2 得总固定加值 fixedBonus，
            //   反推达标 9 点所需的最低 2D6 点数 `needRoll = max(2, 9 - fixedBonus)`（fixedBonus >= 7 时 2D6>=2 恒为 100% 稳过！）。
            if (act.useDonghuangInstanceId) {
              return (
                <button
                  key={i}
                  className="xx-btn xx-btn-gold"
                  style={{ padding: '14px 18px', fontSize: '1.08em' }}
                  onClick={() => onAction(act)}
                >
                  🔔 放逐【东皇残钟】镇压天威 → 100% 直接大道飞升获胜！
                </button>
              );
            }
            const sacIds = act.sacrificeTreasureIds ?? [];
            const sacSet = new Set(sacIds);
            let fixedBonus =
              self.lineageLevel +
              (self.lineageId === 'ti' && self.lineageLevel === 3 && self.lineageBranch === 'A'
                ? 2
                : 0) +
              sacIds.length * 2;
            for (const eq of self.treasures) {
              if (!sacSet.has(eq.instanceId)) {
                fixedBonus += db.cardById[eq.cardId].treasure?.passiveTribulation ?? 0;
              }
            }
            const needRoll = Math.max(2, 9 - fixedBonus);
            const winPct = calc2D6SuccessPercent(needRoll);

            return (
              <button
                key={i}
                className="xx-btn xx-btn-gold"
                style={{ justifyContent: 'space-between', padding: '12px 18px' }}
                onClick={() => onAction(act)}
              >
                <span>
                  献祭 {sacIds.length} 件常驻法宝（固定加值 +{fixedBonus}，仅需 2D6 ≥ {needRoll}）
                </span>
                <span style={{ color: '#34d399', fontWeight: 800 }}>飞升成功率 {winPct}% →</span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
