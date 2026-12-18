// 九天元婴雷劫终局渡劫台与两段式仙榜道果结算大屏（src/ui/modals/TribulationVictoryModal.tsx，L6 界面层）。
// 商业化升级要点（v0.3.0）：
// 1. TRIBULATION_DECISION：动态核算每档法宝献祭方案下的留场被动、最低 2D6 点数与精确理论飞升胜率；
// 2. GAME_OVER 两段式终局庆典：
//    - 上半卷展示四席位修为仙榜排行与一键复制天机种子（Seed）；
//    - 下半卷展示【道途结算】：道果经验升级条、论道天梯道星升降、本局新识破的藏经阁卡牌数与新解锁的洞府成就/外观奖励！
//
// 元婴雷劫精确胜率反算与终局两段式结算契约详解：
// 1. 雷劫防双计分保护（TRIBULATION_DECISION 阶段）：
//    - 判定公式：`2D6 + 功法等级(1..3) + 体修不灭武神(+2) + 未献祭留场法宝渡劫加值 + 献祭法宝件数×2 >= 9`（九天劫数五阶词条下为 >= 10）；
//    - 关键陷阱防护：若玩家面前装有《紫府破婴丹》（留场被动渡劫 +2）或《玄龟镇海盾》（留场被动渡劫 +2），一旦将其勾选进 `sacrificeTreasureIds` 献祭（+2），
//      该法宝已被焚毁不再留场，因此下方循环通过 `!sacSet.has(eq.instanceId)` 严格只累加**未被献祭的留场法宝**被动，确保界面显示的 `needRoll` 与 `winPct%` 零虚标！
//    - 东皇残钟必胜金印：若场上装有万宝至宝【东皇残钟】，首行单独置顶渲染“🔔 放逐东皇残钟镇压天威 → 100% 直接大道飞升获胜”，杜绝误点普通掷骰翻车。
// 2. 终局仙榜名次仲裁与种子复盘（GAME_OVER 上半卷）：
//    - 排序优先级：`本局获胜魁首 winnerId -> 存活状态 alive -> 九阶小阶刻度 realmIndex -> 剩余灵石数 stones`，与生涯档案名次计算公式 100% 同构；
//    - 姓名旁完整印出每位修士终局达成的小阶境界与 Lv3 转职威名（如“韩立 · 丹修 (九转丹圣)”），并提供一键复制本局 32 位 `matchSeed` 按钮供赛后复盘分享。
// 3. 洞府道果与论道天梯成长反馈（GAME_OVER 下半卷 `settlement`）：
//    - 由父级 `GameTable` 在首次收到 `GAME_OVER` 同步帧时幂等调用一次 `settleFinishedMatchToProfile` 并传入 `settlement` 摘要：
//      ① 直观打印本次获得的道果经验（魁首 `+120~220 EXP`、次席 `+75 EXP`、参与 `+45 EXP`）及道途等级跃升（`Lv.X -> Lv.Y`）；
//      ② 若为论道天梯模式，高亮展示最新段位徽章与道星增减（`+2★ / +1★ / 0★ / -1★`）；
//      ③ 列出本局在《万象藏经阁》新点亮的首见卡牌清单（至多预览前 6 张代表作）以及当场新达成的洞府成就勋章，赋予每一局饱满的长线成长获得感！
// 4. 元婴渡劫 2D6 双六面骰概率分布与实战献祭策略速查（供策划复核与玩家策略校验）：
//    - 双六面骰共 `6 × 6 = 36` 种等概率有序结果，调用 `calc2D6SuccessPercent(needRoll)` 输出精确理论胜率：
//      `needRoll <= 2 -> 100%` ｜ `3 -> 97%` ｜ `4 -> 92%` ｜ `5 -> 83%` ｜ `6 -> 72%` ｜ `7 -> 58%` ｜ `8 -> 42%` ｜ `9 -> 28%`；
//    - 算账样例 A（Lv3 剑修无渡劫被动法宝）：`fixedBonus = 3`，不献祭时需 `2D6 >= 6`（胜率 `72%`）；
//      若其勾选献祭面前 2 件普通法宝（`+4`），则 `fixedBonus = 7`，仅需 `2D6 >= 2`（胜率直接拉满至 `100%` 必胜飞升！）；
//    - 算账样例 B（Lv3-A 不灭武神体修，自带渡劫 `+2`）：`fixedBonus = 3 + 2 = 5`，仅需献祭 1 件法宝（`+2`）即可凑满 `fixedBonus = 7 -> 100%` 稳飞升！
// 5. 劫败不暴毙的容错边界提示：
//    - 若玩家未满 100% 胜率且不幸投出低点数（`< 9`），引擎判定渡劫受挫：扣减 1 点道基并跌回结丹中期（`realmIndex = 7`），
//      但只要扣完后道基仍 `>= 1` 则不会淘汰出局，而是卸除护道标记直接进入本人正常走位与行动阶段，保留东山再起二次冲劫的翻盘悬念！
// 6. 双胜主题标题自适应：
//    - 当 `view.victoryReason === 'nascent_soul_ascension'` 时展示金色巨幅标题【大道飞升 · 问鼎元婴】；
//    - 当 `view.victoryReason === 'last_survivor'`（其余对手全部道基崩毁出局）时自动切换为【唯我独尊 · 威震八荒】。
// 7. 跨端剪贴板容错：
//    - 复制天机种子按钮通过可选链 `navigator.clipboard?.writeText` 安全调用，在无剪贴板权限的受限沙盒中亦不抛出未捕获异常。
// 8. 联机全房同步谢幕：
//    - 在 4 人联机房中，无论谁率先证道，`ModalRouter` 均绕过本人优先权门禁向全房 4 台客户端同时弹出本仙榜，共享终局荣耀时刻。
// 9. 自动清档衔接：
//    - 单机局一旦跨入本 `GAME_OVER` 面板，`LocalTransport` 已在持久化钩子中自动调用 `clearSinglePlayerSnapshot()` 清理旧存档，
//      玩家点击底部【🏛️ 凯旋返回太虚主殿】后即可干干净净开启下一场新历练。
// 10. 赛后结算字段缺省降级保护（`settlement?: PostMatchSettlementSummary | null`）：
//    - 在《问道试炼》的序章《初入仙门》终局时，奖励由试炼控制器专项发放（`settlement` 可能为空），此时下半卷自动优雅隐藏，仅展示清爽的飞升排行榜；
//    - 在单机秘境、论道天梯与万界仙盟正式对局中，`settlement` 非空，自动根据 `rankStarDelta !== 0 || prevRankTier !== newRankTier` 智能决定是否展示天梯段位行，
//      避免玩家打单机休闲局时看到无关的天梯星数提示；
//    - 同样仅当 `newlyDiscoveredCardIds.length > 0` 或 `newlyUnlockedAchievementIds.length > 0` 时才渲染新图鉴与新成就勋章栏，界面零空状态废话！
// 11. 交互式法宝献祭勾选清单与动态天劫门槛契约（v0.3.7 升级）：
//    - 解决旧版 `2^N` 按钮爆炸痛点：当问鼎后期或器修穿满 5~6 件法宝时，旧版直接平铺所有子集按钮会生成 32~64 个冗长选项撑爆屏幕；
//    - 新版改为单行交互式法宝勾选栏（`sacrificedIds`）：每件非东皇残钟的在场法宝均可单独点击切换 `☐ 留场加成 (+X)` 与 `☑ 已选献祭 (+2)`，
//      下方唯一确认主按钮实时重算保底总加值、所需最低双骰点数与精确理论飞升成功率，并在 `tribActs` 中按无序集合等价匹配权威动作提交；
//    - 动态天劫目标分：直接调用引擎同源 `computeTribulationTargetScore(view)`（常规 `9` 点，九天劫数五阶挑战词条下自动对齐 `10` 点），杜绝高阶劫数下胜率虚高误导玩家！
//    - 暂收卷轴保持勾选：配合 `ModalRouter` 折叠态常驻挂载，玩家勾选献祭组合后暂收卷轴查看桌面再展开，已勾选的法宝列表分毫不丢。
// 12. 交互式献祭防双计分验算样例：
//    - 设问鼎后期修士功法 `Lv3 (+3)`，身穿《紫府破婴丹》（留场渡劫 `+2`）与《聚灵蒲团》（留场渡劫 `+0`）：
//      • 初始未勾选任何献祭：保底 `+3 + 2 = +5`，常规门槛 9 点下只需双骰 `4` 点或以上（成功率 `92%`）；
//      • 勾选献祭《聚灵蒲团》（`+0 -> +2`）：保底跃升至 `+3 + 2 + 2 = +7`，双骰最低也是 2 点，成功率直接锁死 `100%` 稳飞升；
//      • 若误勾选献祭《紫府破婴丹》（失去留场 `+2`，换取献祭 `+2`）：保底仍为 `+5`，按钮实时如实反映胜率不变，防止玩家白毁高加成灵丹！

import React, { useEffect, useState } from 'react';
import { getBundle, getLocale } from '../../data/i18n';
import { loadGameDatabase } from '../../data/loader';
import { ACHIEVEMENTS_LIST, RANK_TIER_META } from '../../data/profile-store';
import { computeTribulationTargetScore } from '../../engine';
import type { GameAction } from '../../shared/actions';
import type { PostMatchSettlementSummary } from '../../shared/profile';
import type { PlayerView } from '../../shared/types';
import { calc2D6SuccessPercent } from './EncounterModal';

export interface TribulationVictoryModalProps {
  view: PlayerView;
  matchSeed?: number;
  settlement?: PostMatchSettlementSummary | null;
  onAction: (action: GameAction) => void;
  onExitToMenu: () => void;
}

export const TribulationVictoryModal: React.FC<TribulationVictoryModalProps> = ({
  view,
  matchSeed,
  settlement,
  onAction,
  onExitToMenu,
}) => {
  const db = loadGameDatabase();
  const bundle = getBundle();
  const isEn = getLocale() === 'en-US';
  // 终局榜首天机种子复制成功反馈状态
  const [seedCopied, setSeedCopied] = useState(false);
  // 渡劫法宝交互式勾选清单（替代旧版 2^N 指数按钮堆砌，5 件法宝不再铺满 32 个按钮！）
  const [sacrificedIds, setSacrificedIds] = useState<string[]>([]);

  useEffect(() => {
    setSacrificedIds([]);
  }, [view.phase, view.round]);

  // 1. 终局两段式仙榜与生涯道果结算大屏（支持元婴渡劫飞升与大荒唯一幸存两种完局胜利原因）
  if (view.phase === 'GAME_OVER' && view.winnerId) {
    const winner = view.players.find((p) => p.id === view.winnerId);
    const isAscension = view.victoryReason === 'nascent_soul_ascension';
    // 四级确定性终局排名比较器：① 夺魁胜者绝对第一 → ② 存活优先于道消陨落 → ③ 小阶境界高者靠前 → ④ 剩余灵石多者靠前
    const sortedRank = [...view.players].sort(
      (a, b) =>
        Number(b.id === view.winnerId) - Number(a.id === view.winnerId) ||
        Number(b.alive) - Number(a.alive) ||
        b.realmIndex - a.realmIndex ||
        b.stones - a.stones,
    );

    // 匹配本局结算后的最新论道天梯段位色彩与多语言段位名称
    const rankMeta = settlement
      ? RANK_TIER_META.find((r) => r.id === settlement.newRankTier)
      : undefined;

    return (
      <div className="xx-modal-backdrop">
        <div
          className="xx-modal-scroll"
          style={{ width: 'min(calc(820 * var(--u)), 95vw)', textAlign: 'center' }}
        >
          <h2 className="xx-title-main" style={{ fontSize: '2.35em' }}>
            {isAscension ? bundle.ui.victoryAscension : bundle.ui.victorySurvivor}
          </h2>
          <div
            style={{
              fontSize: '1.12em',
              color: '#fde68a',
              display: 'flex',
              justifyContent: 'center',
              alignItems: 'center',
              gap: 10,
              flexWrap: 'wrap',
            }}
          >
            <span>
              {isEn ? `Round ${view.round} Finale · Champion:` : `第 ${view.round} 轮终局 · 魁首修士：`}【
              {winner?.name}】（{winner ? bundle.lineages[winner.lineageId]?.name : ''}）
            </span>
            {matchSeed !== undefined && (
              <button
                className="xx-btn"
                style={{ padding: '2px 9px', fontSize: '0.82em' }}
                onClick={() => {
                  void navigator.clipboard?.writeText(String(matchSeed));
                  setSeedCopied(true);
                }}
              >
                {seedCopied
                  ? isEn
                    ? '✓ Seed Copied'
                    : '✓ 种子已复制'
                  : isEn
                    ? `Copy Seed (${matchSeed})`
                    : `复制种子 (${matchSeed})`}
              </button>
            )}
          </div>

          {/* 第一段：四席位终局仙榜名次 */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 7, textAlign: 'left' }}>
            {sortedRank.map((p, idx) => {
              const lin = bundle.lineages[p.lineageId];
              const branchStr =
                p.lineageLevel === 3
                  ? p.lineageBranch === 'B'
                    ? lin?.lv3BName
                    : lin?.lv3AName
                  : `Lv${p.lineageLevel}`;
              return (
                <div
                  key={p.id}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    flexWrap: 'wrap',
                    gap: 8,
                    padding: '9px 14px',
                    borderRadius: 9,
                    background:
                      p.id === view.winnerId
                        ? 'rgba(120, 83, 20, 0.48)'
                        : 'rgba(16, 62, 76, 0.78)',
                    border: '1px solid rgba(201,164,92,0.38)',
                  }}
                >
                  <span>
                    #{idx + 1} <strong>{p.name}</strong> · {lin?.name} ({branchStr})
                  </span>
                  <span>
                    {p.alive
                      ? bundle.realms[String(p.realmIndex)]?.name
                      : isEn
                        ? 'Fallen'
                        : '道消陨落'}{' '}
                    ｜ {isEn ? 'Dao' : '道基'} {p.daoBase} ｜ {isEn ? 'Stones' : '灵石'} {p.stones}
                  </span>
                </div>
              );
            })}
          </div>

          {/* 第二段：生涯道果经验、论道天梯段位星级、新点亮图鉴与新解锁成就外观 */}
          {settlement && (
            <div
              style={{
                background: 'rgba(16, 62, 76, 0.88)',
                border: '1.5px solid rgba(250, 204, 21, 0.48)',
                borderRadius: 11,
                padding: '12px 16px',
                textAlign: 'left',
                display: 'flex',
                flexDirection: 'column',
                gap: 8,
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
                <span style={{ fontWeight: 800, color: '#facc15' }}>
                  ✨ {isEn ? 'Dao Fruit Settlement' : '洞府道果与天梯结算'}
                </span>
                <span style={{ color: '#34d399', fontWeight: 700 }}>
                  +{settlement.expGained} {isEn ? 'Dao EXP' : '道果经验'}（Lv.{settlement.prevLevel} → Lv.
                  {settlement.newLevel}）
                </span>
              </div>

              {/* 论道天梯星级变动明细行：仅在天梯对局产生星数增减或发生跨大段晋升/保段时动态展示 */}
              {settlement.rankStarDelta !== 0 || settlement.prevRankTier !== settlement.newRankTier ? (
                <div style={{ color: '#7dd3fc', fontSize: '0.95em' }}>
                  🏆 {isEn ? 'Ranked Tier:' : '论道天梯段位：'}
                  <strong style={{ color: rankMeta?.color ?? '#fde68a', marginLeft: 4 }}>
                    {isEn ? rankMeta?.en : rankMeta?.zh} ({'★'.repeat(settlement.newRankStars)})
                  </strong>{' '}
                  ({settlement.rankStarDelta > 0 ? `+${settlement.rankStarDelta}` : settlement.rankStarDelta}{' '}
                  {isEn ? 'Stars' : '道星'})
                </div>
              ) : null}

              {settlement.newlyDiscoveredCardIds.length > 0 && (
                <div style={{ color: '#e2e8f0', fontSize: '0.92em' }}>
                  📜{' '}
                  {isEn
                    ? `Compendium Unlocked ${settlement.newlyDiscoveredCardIds.length} new cards: `
                    : `《万象藏经阁》新识破 ${settlement.newlyDiscoveredCardIds.length} 张典籍：`}
                  <span style={{ color: '#fde68a' }}>
                    {settlement.newlyDiscoveredCardIds
                      .slice(0, 6)
                      .map((cid) => `《${bundle.cards[cid]?.name ?? cid}》`)
                      .join(' ')}
                  </span>
                </div>
              )}

              {settlement.newlyUnlockedAchievementIds.length > 0 && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                  <div style={{ color: '#facc15', fontWeight: 700, fontSize: '0.94em' }}>
                    🎖️ {isEn ? 'New Achievements & Cosmetics Unlocked!' : '新达成洞府道果成就与荣誉外观：'}
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                    {settlement.newlyUnlockedAchievementIds.map((aid) => {
                      const ach = ACHIEVEMENTS_LIST.find((x) => x.id === aid);
                      if (!ach) return null;
                      return (
                        <span
                          key={aid}
                          className="xx-tag"
                          style={{
                            background: 'rgba(138, 98, 31, 0.42)',
                            border: '1px solid #facc15',
                            color: '#fffbeb',
                          }}
                        >
                          🏆 {isEn ? ach.nameEn : ach.nameZh}
                        </span>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}

          <div style={{ display: 'flex', justifyContent: 'center', marginTop: 6 }}>
            <button className="xx-btn xx-btn-gold" style={{ padding: '10px 24px' }} onClick={onExitToMenu}>
              🏛️ {isEn ? 'Return to Taixu Main Hub' : '凯旋返回太虚主殿'}
            </button>
          </div>
        </div>
      </div>
    );
  }

  // 2. 终极问鼎天劫交互式法宝献祭决策台（支持动态目标分与逐件勾选实时测算胜率）
  const self = view.players.find((p) => p.id === view.viewerId);
  if (view.phase !== 'TRIBULATION_DECISION' || view.priorityPlayerId !== view.viewerId || !self) {
    return null;
  }

  const targetScore = computeTribulationTargetScore(view);
  const tribActs = view.legalActions.filter(
    (a): a is Extract<GameAction, { type: 'RESOLVE_TRIBULATION' }> =>
      a.type === 'RESOLVE_TRIBULATION',
  );
  const donghuangAct = tribActs.find((a) => Boolean(a.useDonghuangInstanceId));
  const candidateTreasures = self.treasures.filter((t) => t.cardId !== 'auc_donghuang');
  const activeSacSet = new Set(
    sacrificedIds.filter((id) => candidateTreasures.some((t) => t.instanceId === id)),
  );

  // 同源核算当前勾选方案下的保底加成、所需最低双骰点数与精确理论飞升成功率
  let fixedBonus =
    self.lineageLevel +
    (self.lineageId === 'ti' && self.lineageLevel === 3 && self.lineageBranch === 'A' ? 2 : 0) +
    activeSacSet.size * 2;
  for (const eq of self.treasures) {
    if (!activeSacSet.has(eq.instanceId)) {
      fixedBonus += db.cardById[eq.cardId]?.treasure?.passiveTribulation ?? 0;
    }
  }
  const needRoll = Math.max(2, targetScore - fixedBonus);
  const winPct = calc2D6SuccessPercent(needRoll);

  // 在引擎合法动作集中按无序集合精确匹配当前勾选的法宝实例列表
  const matchedRollAct =
    tribActs.find((a) => {
      if (a.useDonghuangInstanceId) return false;
      const ids = a.sacrificeTreasureIds ?? [];
      return ids.length === activeSacSet.size && ids.every((id) => activeSacSet.has(id));
    }) ?? tribActs.find((a) => !a.useDonghuangInstanceId);

  const toggleSacrifice = (instanceId: string) => {
    setSacrificedIds((prev) =>
      prev.includes(instanceId) ? prev.filter((x) => x !== instanceId) : [...prev, instanceId],
    );
  };

  return (
    <div className="xx-modal-backdrop">
      <div className="xx-modal-scroll">
        <div className="xx-panel-header">
          <span>
            🌩️{' '}
            {isEn
              ? `Final Ascendant Tribulation! (2 Dice + Bonus reaching ${targetScore} wins the game!)`
              : `终极问鼎天劫降临！（两颗骰子点数 + 你的保底加成凑够 ${targetScore} 点即飞升获胜！）`}
          </span>
        </div>
        <div style={{ color: '#e2e8f0', lineHeight: 1.5 }}>
          {isEn
            ? `How it works: Roll 2 dice + Class Level (+${self.lineageLevel}) + Kept Relic bonuses (+2 per Relic checked below to sacrifice) — reach ${targetScore} points to win!`
            : `渡劫大白话算法：投掷两颗骰子 + 你的职业功法等级（+${self.lineageLevel}）+ 留场法宝渡劫加成（在下方勾选献祭法宝每件改为 +2 点），加起来满 ${targetScore} 点直接夺冠！`}
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {donghuangAct && (
            <button
              className="xx-btn xx-btn-gold"
              style={{ padding: '14px 18px', fontSize: '1.08em' }}
              onClick={() => onAction(donghuangAct)}
            >
              🔔{' '}
              {isEn
                ? 'Banish [Eastern Emperor Bell] → 100% Guaranteed Grand Ascension!'
                : '放逐【东皇残钟】镇压天威 → 100% 直接踏破问鼎飞升获胜！'}
            </button>
          )}

          {candidateTreasures.length > 0 && (
            <div
              style={{
                background: 'rgba(16, 62, 76, 0.85)',
                border: '1px solid rgba(201,164,92,0.38)',
                borderRadius: 10,
                padding: '10px 12px',
                display: 'flex',
                flexDirection: 'column',
                gap: 8,
              }}
            >
              <div style={{ fontSize: '0.92em', color: '#fde68a', fontWeight: 700 }}>
                {isEn
                  ? 'Optional: Check Relics to Sacrifice (+2 bonus each; unchecked Relics keep passive bonus):'
                  : '可选献祭法宝助阵（勾选每件毁掉得 +2 点；不勾选则保留法宝自带渡劫加成）：'}
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                {candidateTreasures.map((eq) => {
                  const checked = activeSacSet.has(eq.instanceId);
                  const passive = db.cardById[eq.cardId]?.treasure?.passiveTribulation ?? 0;
                  const cName = bundle.cards[eq.cardId]?.name ?? eq.cardId;
                  return (
                    <button
                      key={eq.instanceId}
                      type="button"
                      className={`xx-btn ${checked ? 'xx-btn-gold' : ''}`}
                      style={{ padding: '8px 12px' }}
                      onClick={() => toggleSacrifice(eq.instanceId)}
                    >
                      {checked ? '☑ ' : '☐ '}
                      <strong>《{cName}》</strong>
                      <span style={{ fontSize: '0.84em', marginLeft: 6, color: checked ? '#fffbeb' : '#cbd5e1' }}>
                        {isEn
                          ? checked
                            ? 'Sacrifice (+2)'
                            : `Keep (+${passive})`
                          : checked
                            ? '已选献祭 (+2)'
                            : `留场加成 (+${passive})`}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {matchedRollAct && (
            <button
              className="xx-btn xx-btn-gold"
              style={{ justifyContent: 'space-between', padding: '13px 18px', fontSize: '1.04em' }}
              onClick={() => onAction(matchedRollAct)}
            >
              <span>
                ⚡{' '}
                {isEn
                  ? `Begin Tribulation · Sacrifice ${activeSacSet.size} Relic(s) (+${fixedBonus} bonus · need ${needRoll} or higher on 2 dice)`
                  : needRoll <= 2
                    ? `迎战天劫 · 献祭 ${activeSacSet.size} 件法宝（保底 +${fixedBonus}，两颗骰子最少 2 点，稳过天劫！）`
                    : `迎战天劫 · 献祭 ${activeSacSet.size} 件法宝（保底 +${fixedBonus}，两颗骰子只需掷出 ${needRoll} 点或以上）`}
              </span>
              <span style={{ color: '#34d399', fontWeight: 900 }}>
                {isEn ? `Win Chance ${winPct}% →` : `飞升成功率 ${winPct}% →`}
              </span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
