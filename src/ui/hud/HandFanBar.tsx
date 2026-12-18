// 底部物理弧形手牌扇区、四维资源脉冲球与新手防漏打结束回合操控台（src/ui/hud/HandFanBar.tsx，L6 界面层）。
// 核心体验升级：
// 1. 绑定 VFX 锚点（res-qi / res-mana / discard-pile）：手牌打出瞬间飞向对应灵力/法力球并激发球体缩放辉光脉冲；
// 2. 扇形邻牌让位（.xx-hand-slot）：悬停任一张手牌时自动抬升放大并推开右侧邻牌，配合侧边 2.2× 高清大卡浮层零遮挡；
// 3. 新手防呆提醒：当手牌中仍有可合法打出的 0 费手牌（如未打完本命卡或基础牌）便误点「结束回合」时，
//    原地轻提示二次确认，防止新手漏打白亏整回合资源！

// 扇形手牌人体工学、出牌顺序博弈与飞牌管线设计说明：
// 1. 为什么「一键打基础牌」严格只筛选 `db.cardById[id].isBasic === true`（吐纳诀/御气术），而不把所有 0 费手牌全打出去：
//    - 剑修本命卡《养剑术》若在斩妖或主动 PVP 之后打出，会白白损失 +1 灵力和平加成；
//    - 器修本命卡《淬器火种》必须先从手牌装备一件常驻法宝再打，才能多赚 +1 法力；
//    - 外圈法术《斩妖剑气》必须留在斩杀妖兽之后打出，才能按当回已斩妖数额外结算灵石；
//    - 法术《凝神洗髓术》《卜算天机》《缩地成寸》会压入挂起二次点选栈阻塞主阶段；
//    因此仅自动倾泻纯无副作用的基础牌，既省去每回合重复点 4~5 次吐纳诀的机械点击，又 100% 保留高阶出牌顺序微操乐趣！
// 2. 飞牌视觉目标推导（inferHandCardFlightKind）：
//    - 法宝类手牌 -> 'equip_treasure'（化作金印飞入右侧 `data-vfx-anchor="treasure-dock"` 常驻法宝坞）；
//    - 纯法力杀伐牌 -> 'play_mana'（化作紫电飞入左侧 `data-vfx-anchor="res-mana"` 法力球并触发球体缩放脉冲）；
//    - 其余产灵/综合法术 -> 'play_qi'（化作天青灵光飞入左侧 `data-vfx-anchor="res-qi"` 灵力球）。
// 3. 牌堆透明化入口：左下三枚紧凑按钮实时回显剩余暗抽牌堆、公开弃牌堆与全局放逐区张数，随时点击查阅卡组构成。

// 底部手牌栏响应式与交互状态流转备忘（供后续扩充手牌快捷键 1~9、拖拽出牌或手牌上限遗物时参考）：
// - 状态重置：每当权威状态版本号 `view.stateVersion` 递增（代表有新动作被成功结算），`useEffect` 自动将 `confirmEndWithPlayable` 复位为 false，
//   保证二次确认警告只在当步误点时短暂出现，一旦玩家接着打牌便立即恢复清爽的单颗金色【结束回合】主印章；
// - 扇形倾角算法：设当前手牌总数为 N，中心索引 `mid = (N - 1) / 2`，第 idx 张牌旋转 `(idx - mid) * 1.6°`（如 5 张牌依次为 -3.2°, -1.6°, 0°, +1.6°, +3.2°），
//   既保留实体纸牌桌游的弧形握持美感，又不会因边缘倾角过大导致首尾卡牌标题倾斜难认；
// - 法宝满槽即时诊断：当玩家在 `TURN_ACTION` 阶段抽到法宝牌但当前常驻法宝槽已满（如练气期已装满 2 件法宝）时，
//   该手牌不会莫名其妙变成无提示灰卡，而是在卡底明确打出 `法宝槽满 / Slots Full` 角标，引导玩家去右侧法宝坞点【激发】或【卸下】腾位！
//
// 四维修仙资源晶石球语义与跨回合生命周期对照（新手一眼区分“当回必花”与“长线囤积”）：
// - 灵力（Qi，天青色，`data-vfx-anchor="res-qi"`）：当回合临时购买力与破境冲关能量，回合结束自动清零，鼓励当回合尽数转化为新卡或修为；
// - 法力（Mana，紫晶色，`data-vfx-anchor="res-mana"`）：当回合临时讨伐外圈妖兽与主动挑战邻格对手的战意资源，回合结束同样清零；
// - 灵石（Stones，鎏金色）与灵草（Herbs，翠玉色，无携带上限）：跨回合永久保留的战略硬通货，用于万宝坊市竞拍、战败破财买命及跨大境瓶颈冲关。
// v0.3.7 留牌二次确认闭环与一键打基础牌防重入契约：
// - 当玩家已用右上角【留】字玉印锁定 1 张保留手牌，但手里还剩其他未打免费牌便点【结束回合】时，二次确认栏并列提供 `[直接结束]`、`[留1张过]` 与 `[继续打]`，确保留牌意图不被吞掉；
// - 【一键打基础牌】内置 `autoPlayingBasics` 重入锁并在组件卸载时清理全部 `85ms` 飞牌定时器，杜绝快速双击触发双重派发或内存泄漏。
// - 法力（Mana，紫电色，`data-vfx-anchor="res-mana"`）：当回合临时外圈讨伐妖兽与主动发起 1v1 决斗能量，回合结束自动清零；
// - 灵石（Stones，鎏金色）：跨回合永久保值硬通货，用于万宝坊市明拍竞价、大荒奇遇交易及 PVP 战败破财免灾；
// - 灵草（Herbs，翡翠色，跨回合无上限留存）：跨回合保留的天材地宝，既是跨越大境瓶颈的刚需引子，也可在冲关时按“1 灵草抵 3 灵力”燃烧冲刺。
//
// 新手防漏打保护（Unplayed-Card Guard）与 📌 战术留牌协同契约：
// - 常规防呆：当处于本人 `TURN_ACTION` 阶段、手牌中仍有未打出的可打手牌且玩家未主动锁定 `📌` 留牌时，首次点击【结束回合】会原地展开紧凑确认条；
// - 快速留牌直通：若玩家已主动点击某张手牌右上角 `📌`（`heldInstanceId !== null`），且其余未留手牌均已打完（`unheldPlayableCount === 0`），
//   点击【结束回合】直接携带 `keepCardInstanceId: heldInstanceId` 丝滑过回合，无需二次弹窗打断节奏；
// - 高度紧凑化适配：底部手牌栏总高度已从旧版 `212u` 精简至 `166u`，把宝贵的纵向视口空间让渡给上方放大约 38% 的星盘大转盘。
// - 强引导聚光锚点：顶层容器挂载 `data-tut-zone="hand"`，在序章第 2 步期间自动激活金色呼吸外框引导新手关注出牌顺序、洗髓删牌与四维资源球联动。
import React, { useEffect, useRef, useState } from 'react';
import { getBundle, getLocale } from '../../data/i18n';
import { loadGameDatabase } from '../../data/loader';
import type { CardFlightKind } from '../../presentation/vfx/card-flight';
import type { GameAction } from '../../shared/actions';
import type { PlayerView } from '../../shared/types';
import { CardView } from '../cards/CardView';
import { deriveTurnGuidance } from './turn-advisor';

/**
 * 底部手牌扇区与四维资源主控台入参契约：
 * 遵循视觉动线最短原则，将当回高频跳动的灵力/法力晶石球紧贴扇形手牌左侧排布，右侧固定一键连打基础牌与防漏打结束回合印章。
 */
export interface HandFanBarProps {
  view: PlayerView;
  speedScale: 1 | 2;
  onAction: (action: GameAction) => void;
  onOpenPileModal: (pile: 'deck' | 'discard' | 'banished') => void;
}

/** 依据卡牌类别与主要产出判断打牌飞牌轨迹应飞向灵力球、法力球还是常驻法宝坞 */
function inferHandCardFlightKind(cardId: string): CardFlightKind {
  const db = loadGameDatabase();
  const cfg = db.cardById[cardId];
  if (cfg?.category === 'treasure') return 'equip_treasure';
  if (
    cardId === 'starter_yuqi' ||
    cardId === 'sig_mo' ||
    cardId === 'in_jianzhi' ||
    cardId === 'out_lieyang' ||
    cardId === 'out_zhanyao' ||
    cardId === 'out_wanjian'
  ) {
    return 'play_mana';
  }
  return 'play_qi';
}

export const HandFanBar: React.FC<HandFanBarProps> = ({
  view,
  speedScale,
  onAction,
  onOpenPileModal,
}) => {
  const db = loadGameDatabase();
  const isEn = getLocale() === 'en-US';
  const bundle = getBundle();
  const self = view.players.find((p) => p.id === view.viewerId);
  const [confirmEndWithPlayable, setConfirmEndWithPlayable] = useState(false);
  // 战术留牌状态（最多锁定 1 张手牌跨回合保留）：
  // 业务规则（Why）：常规回合末手牌全弃并重抽 5 张；若玩家主动点亮某张关键牌右上角 `📌`，点击结束回合时会将 `keepCardInstanceId` 提交给引擎，
  // 引擎将该牌保留在手牌中并额外补抽 5 张（除了结丹及以上留牌上限外，全境界保底可留 1 张凑下回合 6 张牌大爆发），大幅提升手牌规划深度！
  const [heldInstanceId, setHeldInstanceId] = useState<string | null>(null);
  const playingBasicsRef = useRef(false);
  const basicTimersRef = useRef<Array<ReturnType<typeof setTimeout>>>([]);
  // 实时计算四阶回合态势：当 `hasMeaningfulActionLeft === false`（或仅剩玩家主动锁定的 1 张留牌）时点亮绿色结束按钮
  const turnGuidance = deriveTurnGuidance(view, isEn ? 'en-US' : 'zh-CN');
  const isTurnAllDone =
    view.priorityPlayerId === view.viewerId &&
    view.phase === 'TURN_ACTION' &&
    !view.pendingChoice &&
    !turnGuidance.hasMeaningfulActionLeft;

  // 状态推进后自动收起未打完牌的二次确认提示、释放一键连打防重入锁，并在锁定牌已被打出或离开手牌时自动清除留牌游标
  useEffect(() => {
    setConfirmEndWithPlayable(false);
    playingBasicsRef.current = false;
    if (heldInstanceId && !(self?.hand ?? []).some((c) => c.instanceId === heldInstanceId)) {
      setHeldInstanceId(null);
    }
  }, [view.stateVersion, heldInstanceId, self?.hand]);

  useEffect(() => {
    return () => {
      for (const tid of basicTimersRef.current) clearTimeout(tid);
      basicTimersRef.current = [];
    };
  }, []);

  if (!self) return null;

  // 建立当前可合法打出卡牌实例字典（playActionByInstance）与结束回合动作句柄（endTurnAction）：
  // 移动选格期或弹窗中断期这两项均为空，自动禁用手牌点击与结束按钮，从 UI 源头阻断越阶段误触。
  const hand = self.hand ?? [];
  const playActionByInstance = new Map<string, GameAction>();
  let endTurnAction: GameAction | null = null;

  // 为什么必须从 `view.legalActions` 中直接按 `keepCardInstanceId` 精确查找原引用 `matchedEndTurnAction`，而非自行拼装新对象：
  // - 权威端 `RoomController.handlePlayerAction` 采用 `JSON.stringify(candidate) === JSON.stringify(action)` 严格校验合法动作集合；
  // - 直接取出 `getLegalActions` 生成的原装 `END_TURN` 动作条目（无留牌时取 `!act.keepCardInstanceId`，锁定留牌时取 `act.keepCardInstanceId === heldInstanceId`），
  //   可从协议源头 100% 保证字段名、键顺序与可选属性有无完全一致，彻底杜绝因多出 `undefined` 键或残留上一张卡 ID 引发的权威门禁拒单。
  for (const act of view.legalActions) {
    if (act.type === 'PLAY_CARD') playActionByInstance.set(act.instanceId, act);
    if (act.type === 'END_TURN' && !act.keepCardInstanceId) endTurnAction = act;
  }
  const matchedEndTurnAction =
    view.legalActions.find(
      (a): a is Extract<GameAction, { type: 'END_TURN' }> =>
        a.type === 'END_TURN' &&
        (heldInstanceId ? a.keepCardInstanceId === heldInstanceId : !a.keepCardInstanceId),
    ) ?? endTurnAction;

  // 筛选无顺序依赖且未被标记“📌留牌”的基础牌（吐纳诀/御气术），支持一键自动倾泻连打
  const basicPlayableActions = hand
    .filter(
      (c) =>
        c.instanceId !== heldInstanceId &&
        db.cardById[c.cardId]?.isBasic &&
        playActionByInstance.has(c.instanceId),
    )
    .map((c) => playActionByInstance.get(c.instanceId)!);

  const unpinnedPlayableCount = Array.from(playActionByInstance.keys()).filter(
    (id) => id !== heldInstanceId,
  ).length;

  const isEffectiveTurnDone =
    isTurnAllDone ||
    (view.priorityPlayerId === view.viewerId &&
      view.phase === 'TURN_ACTION' &&
      !view.pendingChoice &&
      unpinnedPlayableCount === 0 &&
      !view.legalActions.some(
        (a) =>
          a.type === 'BUY_CARD' ||
          a.type === 'SLAY_MONSTER' ||
          a.type === 'BREAKTHROUGH' ||
          a.type === 'UPGRADE_LINEAGE',
      ));

  // 错峰 48ms 依次发射全部无顺序亏损的基础牌（吐纳诀/御气术），加防重入锁与定时器托管防快速双击重复提交：
  const handlePlayAllBasics = () => {
    if (playingBasicsRef.current || basicPlayableActions.length === 0) return;
    playingBasicsRef.current = true;
    for (const tid of basicTimersRef.current) clearTimeout(tid);
    basicTimersRef.current = [];
    basicPlayableActions.forEach((act, index) => {
      if (index === 0) {
        onAction(act);
      } else {
        const tid = setTimeout(() => {
          onAction(act);
          if (index === basicPlayableActions.length - 1) {
            playingBasicsRef.current = false;
          }
        }, index * 48);
        basicTimersRef.current.push(tid);
      }
    });
    if (basicPlayableActions.length === 1) {
      playingBasicsRef.current = false;
    }
  };

  const treasureCap = db.realms[self.realmIndex].treasureCap + (self.lineageId === 'qi' ? 1 : 0);

  // 新手防漏打保护（Onboarding Guard）：
  // 若玩家在 TURN_ACTION 阶段手牌里仍有尚未打出的可打卡牌（playActionByInstance.size > 0）便点击「结束回合」，
  // 首次点击先切换为内联醒目双按钮提示“仍有未打出的手牌！[仍结束] [继续打]”，彻底避免新手误触白白把满手灵力牌弃掉。
  const handleClickEndTurn = () => {
    if (!matchedEndTurnAction) return;
    if (unpinnedPlayableCount > 0 && !confirmEndWithPlayable) {
      setConfirmEndWithPlayable(true);
      return;
    }
    setConfirmEndWithPlayable(false);
    setHeldInstanceId(null);
    onAction(matchedEndTurnAction);
  };

  return (
    <div className="xx-bottom-hand-bar">
      {/* 左侧：本人核心四维资源晶石球（自带 3 字大白话用途副标 + 悬停详注）与牌堆查看入口 */}
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          gap: 7,
          minWidth: 'calc(216 * var(--u))',
          borderRight: '1px solid rgba(201,164,92,0.25)',
          paddingRight: 12,
        }}
      >
        {/* 四维资源双列矩阵：每个资源胶囊同时展示当前数值、3 字直白用途副标与悬停完整来源/花法提示（遵循资源自解释法则） */}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
          {/* 1. 天青蓝灵力球：当回合购买仙市卡牌与突破升境界的核心能量（回合末清零） */}
          <div
            data-vfx-anchor="res-qi"
            className="xx-tag"
            title={
              isEn
                ? 'Qi: Gained by playing hand cards. Spend to BUY new cards or LEVEL UP Realm (resets at turn end).'
                : '灵力：打出手牌获得，用来在右上【买新牌】或在右侧【突破升境界】（回合结束未花完会清零）'
            }
            style={{ background: 'rgba(56,189,248,0.18)', color: '#7dd3fc', justifyContent: 'space-between', padding: '5px 8px' }}
          >
            <span style={{ display: 'flex', flexDirection: 'column', lineHeight: 1.15 }}>
              <strong>{bundle.ui.labelQi}</strong>
              <small style={{ fontSize: '0.74em', opacity: 0.86 }}>{isEn ? 'Buy/LvUp' : '买牌/升级'}</small>
            </span>
            <strong style={{ fontSize: '1.25em' }}>{self.qi}</strong>
          </div>
          {/* 2. 紫电法力球：当回合在外圈讨伐红框妖兽与主动挑战邻格玩家的战斗能量（回合末清零） */}
          <div
            data-vfx-anchor="res-mana"
            className="xx-tag"
            title={
              isEn
                ? 'Mana: Gained by playing combat spells. Spend to FIGHT Monsters or CHALLENGE nearby players (resets at turn end).'
                : '法力：打出手牌获得，用来在外圈【讨伐妖兽】或【挑战邻格对手】（回合结束未花完会清零）'
            }
            style={{ background: 'rgba(192,132,252,0.18)', color: '#e9d5ff', justifyContent: 'space-between', padding: '5px 8px' }}
          >
            <span style={{ display: 'flex', flexDirection: 'column', lineHeight: 1.15 }}>
              <strong>{bundle.ui.labelMana}</strong>
              <small style={{ fontSize: '0.74em', opacity: 0.86 }}>{isEn ? 'Slay/Duel' : '打怪/对决'}</small>
            </span>
            <strong style={{ fontSize: '1.25em' }}>{self.mana}</strong>
          </div>
          {/* 3. 鎏金灵石球：跨回合永久留存的硬通货，用于万宝坊市竞拍神装、奇遇买宝与战败破财免伤 */}
          <div
            className="xx-tag"
            title={
              isEn
                ? 'Stones: Permanent currency! Kept across turns for Market Auctions, Events, and paying ransom on Duel defeat.'
                : '灵石：跨回合永久保留的硬通货！用来参加【坊市神装拍卖】、奇遇买宝，或对决打输时花钱免伤逃跑'
            }
            style={{ background: 'rgba(251,191,36,0.18)', color: '#fde68a', justifyContent: 'space-between', padding: '5px 8px' }}
          >
            <span style={{ display: 'flex', flexDirection: 'column', lineHeight: 1.15 }}>
              <strong>{bundle.ui.labelStone}</strong>
              <small style={{ fontSize: '0.74em', opacity: 0.86 }}>{isEn ? 'Auction' : '拍卖/免伤'}</small>
            </span>
            <strong style={{ fontSize: '1.2em' }}>{self.stones}</strong>
          </div>
          {/* 4. 翡翠灵草球：跨回合永久留存（无携带上限），突破各大境界瓶颈刚需，亦可随时按“1灵草抵3灵力”主动助推突破 */}
          <div
            className="xx-tag"
            title={
              isEn
                ? 'Herbs: Kept across turns with no cap! Needed for major Realm breakthroughs, and 1 Herb can substitute 3 Qi anytime!'
                : '灵草：跨回合永久保留！升大境界必用，而且平时突破也能每多烧 1 株灵草直接代替 3 点灵力'
            }
            style={{ background: 'rgba(52,211,153,0.18)', color: '#6ee7b7', justifyContent: 'space-between', padding: '5px 8px' }}
          >
            <span style={{ display: 'flex', flexDirection: 'column', lineHeight: 1.15 }}>
              <strong>{bundle.ui.labelHerb}</strong>
              <small style={{ fontSize: '0.74em', opacity: 0.86 }}>{isEn ? 'Big LvUp' : '破大境界'}</small>
            </span>
            <strong style={{ fontSize: '1.2em' }}>{self.herbs}</strong>
          </div>
        </div>

        {/* 牌堆三合一透明检视入口：
            1. 抽牌堆（统计剩余未抽牌种数量分布，防剧透洗牌顺序）；
            2. 弃牌堆（挂载 `data-vfx-anchor="discard-pile"` 承接仙市购入新卡的飞牌落点，提示玩家“买来的新牌先入弃牌堆，抽牌堆抽空后洗回手里”）；
            3. 放逐堆（已被洗髓永久删掉的弱牌与消耗掉的一次性仙丹）。 */}
        <div style={{ display: 'flex', gap: 5 }}>
          <button
            className="xx-btn"
            style={{ padding: '5px 7px', fontSize: '0.86em', flex: 1 }}
            onClick={() => onOpenPileModal('deck')}
          >
            {bundle.ui.labelDeck}({self.deckCount})
          </button>
          <button
            data-vfx-anchor="discard-pile"
            className="xx-btn"
            style={{ padding: '5px 7px', fontSize: '0.86em', flex: 1 }}
            onClick={() => onOpenPileModal('discard')}
          >
            {bundle.ui.labelDiscard}({self.discard.length})
          </button>
          <button
            className="xx-btn"
            style={{ padding: '5px 7px', fontSize: '0.86em' }}
            onClick={() => onOpenPileModal('banished')}
          >
            {bundle.ui.labelBanish}({view.banishedCount})
          </button>
        </div>
      </div>

      {/* 中央：物理感扇形微弧手牌列 */}
      <div className="xx-hand-fan-list">
        {hand.length === 0 ? (
          <div style={{ color: '#94a3b8', fontSize: '1em', alignSelf: 'center', textAlign: 'center' }}>
            {view.priorityPlayerId === view.viewerId
              ? isEn
                ? 'All hand cards played — Buy cards, Slay monsters, Breakthrough, or End Turn'
                : '本回合手牌已悉数打出，可在右侧购牌 / 斩妖 / 破境冲关或结束回合'
              : isEn
                ? 'Meditating off-turn (Hand refills at turn start; off-turn Duels & Snatch use equipped Treasures)'
                : '场外调息中（回合初自动抽满手牌；场外夺宝与对决直接比拼已穿戴法宝）'}
          </div>
        ) : (
          // 计算每张手牌相对于扇面中心的微旋转角（每张偏移 1.6°），外层包裹 .xx-hand-slot 实现悬停时右侧邻牌自动向右平移让位
          hand.map((item, idx) => {
            const playAct = playActionByInstance.get(item.instanceId);
            const cfg = db.cardById[item.cardId];
            const mid = (hand.length - 1) / 2;
            const angle = (idx - mid) * 1.6;
            return (
              <div
                key={item.instanceId}
                className="xx-hand-slot"
                style={{
                  transform: `rotate(${angle}deg)`,
                  transformOrigin: 'bottom center',
                }}
              >
                <CardView
                  cardId={item.cardId}
                  inHand
                  zoneLabel={isEn ? 'Your Hand' : '当前手牌'}
                  actionMode={playAct ? 'playable' : 'none'}
                  flightKind={playAct ? inferHandCardFlightKind(item.cardId) : undefined}
                  speedScale={speedScale}
                  isHeld={heldInstanceId === item.instanceId}
                  onToggleHold={
                    view.priorityPlayerId === view.viewerId && view.phase === 'TURN_ACTION'
                      ? () =>
                          setHeldInstanceId((prev) =>
                            prev === item.instanceId ? null : item.instanceId,
                          )
                      : undefined
                  }
                  actionBadge={
                    playAct
                      ? cfg?.category === 'treasure'
                        ? isEn
                          ? 'Equip'
                          : '装备法宝'
                        : isEn
                          ? 'Play'
                          : '打出运功'
                      : cfg?.category === 'treasure' &&
                          view.priorityPlayerId === view.viewerId &&
                          view.phase === 'TURN_ACTION' &&
                          self.treasures.length >= treasureCap
                        ? isEn
                          ? 'Slots Full'
                          : '法宝槽满'
                        : undefined
                  }
                  onClick={playAct ? () => onAction(playAct) : undefined}
                />
              </div>
            );
          })
        )}
      </div>

      {/* 右侧：一键连打基础牌与防漏打结束回合主印章 */}
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          gap: 8,
          minWidth: 'calc(152 * var(--u))',
          borderLeft: '1px solid rgba(201,164,92,0.25)',
          paddingLeft: 12,
        }}
      >
        {basicPlayableActions.length > 0 && (
          <button
            className="xx-btn xx-btn-jade"
            style={{ fontSize: '0.9em', padding: '7px 10px' }}
            onClick={handlePlayAllBasics}
          >
            {bundle.ui.playAllBasics}({basicPlayableActions.length})
          </button>
        )}

        {/* 结束回合主印章与未打完手牌二次防呆流转：
            - 若手牌中仍有未标 `📌` 的可打手牌便点结束，先原地切为紧凑双钮确认（可直接点【📌留1张过】把最后一张留到下回合，或点【继续打】返回出牌）；
            - 若所有非留牌动作均已做完（`isEffectiveTurnDone === true`），主印章自动切换为翠玉呼吸态 `.xx-endturn-ready` 提示放心过回合。 */}
        {confirmEndWithPlayable ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            <span style={{ fontSize: '0.76em', color: '#fde68a', textAlign: 'center' }}>
              {isEn ? 'Unplayed cards remain!' : '仍有手牌未打出，如何结束？'}
            </span>
            <div style={{ display: 'flex', gap: 3 }}>
              <button
                className="xx-btn xx-btn-gold"
                style={{ flex: 1, padding: '4px 5px', fontSize: '0.76em' }}
                onClick={() => {
                  if (endTurnAction) {
                    setConfirmEndWithPlayable(false);
                    setHeldInstanceId(null);
                    onAction(endTurnAction);
                  }
                }}
              >
                {isEn ? 'End Now' : '直接结束'}
              </button>
              <button
                className="xx-btn xx-btn-jade"
                style={{ flex: 1, padding: '4px 5px', fontSize: '0.76em' }}
                onClick={() => {
                  const keepId =
                    heldInstanceId ?? hand[hand.length - 1]?.instanceId ?? undefined;
                  const exactEndAct =
                    view.legalActions.find(
                      (a): a is Extract<GameAction, { type: 'END_TURN' }> =>
                        a.type === 'END_TURN' &&
                        (keepId ? a.keepCardInstanceId === keepId : !a.keepCardInstanceId),
                    ) ?? endTurnAction;
                  if (exactEndAct) {
                    setConfirmEndWithPlayable(false);
                    setHeldInstanceId(null);
                    onAction(exactEndAct);
                  }
                }}
              >
                {isEn ? 'Hold 1' : '留1张过'}
              </button>
              <button
                className="xx-btn"
                style={{ flex: 1, padding: '4px 5px', fontSize: '0.76em' }}
                onClick={() => setConfirmEndWithPlayable(false)}
              >
                {isEn ? 'Back' : '继续打'}
              </button>
            </div>
          </div>
        ) : (
          <button
            className={`xx-btn ${isEffectiveTurnDone ? 'xx-btn-jade xx-endturn-ready' : 'xx-btn-gold'}`}
            style={{
              padding: '8px 10px',
              fontSize: '0.96em',
              flexDirection: 'column',
              gap: 2,
            }}
            disabled={!endTurnAction}
            onClick={handleClickEndTurn}
          >
            <span>
              {isEffectiveTurnDone ? '✅ ' : ''}
              {bundle.ui.endTurn}
            </span>
            {endTurnAction && (
              <small style={{ fontSize: '0.72em', fontWeight: 500, opacity: 0.92 }}>
                {heldInstanceId
                  ? isEn
                    ? 'Sealed 1 Card → Next'
                    : '已留1张牌进下回'
                  : isEffectiveTurnDone
                    ? isEn
                      ? 'All Done! Click Here'
                      : '本回做完 · 点此过牌'
                    : isEn
                      ? 'Actions Available'
                      : '还有可做的事'}
              </small>
            )}
          </button>
        )}
      </div>
    </div>
  );
};
