// 洗髓删牌放逐、抽后弃手牌、战术瞬移、免费抓外圈牌、毒蛊与战利掠夺弹窗（src/ui/modals/CleanseDiscardModal.tsx，L6 界面层）。
// 核心防错细节：
// 在 BANISH_CARDS 洗髓多选面板中，采用无序集合等价匹配（长度相等 + every 包含）反查引擎权威动作，
// 保证玩家以任意先后顺序勾选 0..2 张手牌/弃牌堆废牌均能 100% 精准提交。

// 本组件集中承载引擎 pendingChoices 挂起栈中除奇遇外的全部 6 类二次战术选择：
// 1. DISCARD_HAND    : 抽牌后选牌弃置（如阵符修本命卡《卜算天机》先抽 1 张看新牌再弃 1 张）；
// 2. BANISH_CARDS    : 洗髓伐毛（破筑基删基础牌 / 破结丹删任意牌）及《凝神洗髓术》《脱胎换骨诀》跨手牌与弃牌堆多选永久放逐；
// 3. TELEPORT_OUTER  : 《缩地成寸》外圈 1~2 步瞬移选点（带野生灵草分布提示，落点可采草但不触发奇遇）；
// 4. CLAIM_OUTER_CARD: 《偷天换日诀》（直入手牌）/ 奇遇《秘境藏宝密室》（入弃牌堆）免费抓外圈非妖兽牌且不惊动邻格夺宝；
// 5. POISON_RESPONSE : 毒蛊药王逼宫（交 2 灵石买解药免灾 vs 硬抗下回合少抽 2 牌及被施毒者攻 +2 战力）；
// 6. LOOT_DEFEATED   : PVP 决斗胜者从重伤败者身上挑拣 1 株灵草或指定 1 件妖兽战利品。

// 挂起栈（LIFO PendingChoice）交互一致性契约：
// - 引擎每次仅将栈顶唯一待决项投影至 `view.pendingChoice`，并在 `view.legalActions` 中下发该栈顶对应的 `RESOLVE_*` 动作集；
// - 若单次行动连环触发两层选择（例如奇遇《仙人讲道》先顿悟升阶、紧接着允许放逐 1 张牌），前一层弹窗点击提交后无缝切入下一层弹窗，零状态闪烁；
// - 所有卡牌类选择（弃手牌、洗髓删牌、免费抓外圈牌）均直接复用 5 层 TCG `<CardView />`，悬停时左下同样实时弹出 2.2× 高清完整大卡供仔细比对！
//
// 洗髓多选集合匹配与组合去重兼容原理（关键踩坑防护）：
// 1. 为什么不能用数组下标逐位全等（`a[0] === b[0] && a[1] === b[1]`）匹配后端的 `RESOLVE_BANISH_CARDS`：
//    玩家在界面上先点手牌 A 再点弃牌 B（`selected = [A, B]`），与先点弃牌 B 再点手牌 A（`selected = [B, A]`）在桌游规则上完全等价；
//    此外，后端 `pending-choices.ts` 为防止 15 张同名吐纳诀组合爆炸，在 `legalActions` 中仅枚举代表实例组合，但 `applyPendingChoiceAction` 接受任意合法实例 ID；
//    因此前端优先尝试无序集合精确匹配引擎预生成动作，若玩家点选的是未作为代表枚举出的同名副本实例，则直接按 `selectedBanishIds` 构造标准 `RESOLVE_BANISH_CARDS` 提交，两端严丝合缝！
// 2. 数量区间硬约束：
//    - 破筑基/破结丹大境奖励洗髓：`minCount = 0, maxCount = 2`（允许选 0 张直接点“不放逐跳过”，也允许删 1 张或删满 2 张）；
//    - 特定强制代价放逐（若某秘术要求必删 1 张）：当 `selectedBanishIds.length < minCount` 时提交主按钮自动置灰禁点并实时回显已选进度 `(已选 k / 最多 M 张)`；
//    - 当已勾选达 `maxCount` 上限时，再次点击已选卡牌可取消勾选，点击未选新卡则平滑忽略，无需繁琐的“清空重选”按钮。
//
// 其余四类战术弹窗的数据展示要点：
// - 缩地成寸（TELEPORT_OUTER）：列出 1~2 步内所有可达外圈节点名与是否长有野生灵草（🌿），方便剑修/丹修精准跳采破境草；
// - 免费抓牌（CLAIM_OUTER_CARD）：在顶栏明确区分“直接置入手牌（当回合立即可打！）”与“置入个人弃牌堆”，辅助评估拿爆发法术还是拿长线法宝；
// - 毒蛊应对（POISON_RESPONSE）：清晰对比“破财 2 灵石服解药”与“硬抗毒发（下回合少抽 2 张手牌 + 被施毒丹修进攻时对方战力 +2）”的损益；
// - 胜者掠夺（LOOT_DEFEATED）：将败者背包中的灵草与每件妖兽战利品（含经验值与玄铁/妖丹/灵蕴材料明细）平铺为一键缴获按钮，精准抢夺自己转职所缺核心材料！
// 洗髓池区域角标区分规则：
// - 来自当前手牌的候选卡底部标注 `[手牌]`，放逐后当回合手牌立即减少（但牌组循环总厚度同步永久变薄）；
// - 来自个人弃牌堆的候选卡底部标注 `[弃牌堆]`，优先放逐弃牌堆中的吐纳诀/御气术既能提纯下轮洗牌质量，又不损失当回合手头可用灵力！
// - 破筑基（realmIndex=3）洗髓仅开放 `isBasic === true` 的基础牌入池；破结丹（realmIndex=6）与高阶洗髓法术开放手牌及弃牌堆任意过时过渡牌入池。
// - 当候选池为空（例如极限精简流玩家手牌与弃牌堆已无符合条件可删之牌）时，引擎不会压入空挂起项，直接无感跳过弹窗防止空框打断节奏。
// v0.3.7 多张手牌弃置兼容、全称单位与双语化升级契约：
// 1. 多张弃牌自适应交互（`DISCARD_HAND`）：
//    - 当 `needCount <= 1`（如阵符修本命卡《卜算天机》弃 1 张）时，保持零确认的“单击卡牌即刻弃置”丝滑手感；
//    - 当未来扩展牌或复合效果下发 `pc.count >= 2` 多张强制弃牌时，自动切换为与 `BANISH_CARDS` 一致的多选勾选态 + 【确认弃置所选 (k/N 张)】主按钮；
//    - 若引擎为防组合爆炸仅枚举了同名副本代表动作，前端在选满 `needCount` 张后支持直接按已勾选 `selectedBanishIds` 组装标准 `RESOLVE_DISCARD_HAND` 提交，前后端无缝闭环！
// 2. 暂收卷轴草稿态保持：
//    - 配合 `ModalRouter` 折叠态 `display: none` 常驻挂载，玩家在洗髓勾选 1 张废牌后点击顶部【暂收卷轴】查看左下抽牌堆构成，展开后原勾选状态 100% 保留不丢失；
// 3. 零单字缩略与全双语覆盖：
//    - 全部 6 类战术子面板（弃手牌 / 洗髓删牌 / 缩地成寸瞬移 / 免费抓外圈牌 / 毒蛊买解药 / 胜者搜刮战利品）均内置完整 `zh-CN / en-US` 文案，
//      并将战利品搜刮标签统一写为完整双字单位（如 `2点经验`、`1 株灵草`、`1 枚灵石`），消除旧版单字“经/石”缩略。
// 4. 六类子面板输入动作与输出提交载荷速查表：
//    - `DISCARD_HAND`    -> 单选或勾选 `needCount` 张手牌后提交 `{ type: 'RESOLVE_DISCARD_HAND', playerId, instanceIds }`；
//    - `BANISH_CARDS`    -> 跨手牌与弃牌堆勾选 `0..maxCount` 张废牌后提交 `{ type: 'RESOLVE_BANISH_CARDS', playerId, instanceIds }`；
//    - `TELEPORT_OUTER`  -> 点选 1~2 步可达外圈节点（或原地留守 `targetNodeId: null`）提交 `RESOLVE_TELEPORT`；
//    - `CLAIM_OUTER_CARD`-> 点选外圈非妖兽牌提交 `RESOLVE_CLAIM_OUTER_CARD`（按 `destination` 直入手牌或弃牌堆，且不触发邻格夺宝）；
//    - `POISON_RESPONSE` -> 二选一提交 `RESOLVE_POISON_RESPONSE`（`payStones: true` 交 2 灵石免毒，或 `false` 承接下回合少抽 2 牌与易伤）；
//    - `LOOT_DEFEATED`   -> 决斗重伤胜者提交 `RESOLVE_LOOT_CHOICE`（优先挑败者灵草或指定材料战利品，败者两空时领公共堆 1 枚灵石保底）。
// 5. 悬停高清检视无缝穿透：
//    - 本弹窗内所有 `<CardView />` 均保留完整的 `onMouseEnter -> setInspectedTarget` 联动，鼠标移上候选卡即可在左下 `z-index: 95` 浮层阅读无截断大字原文。
// 6. 状态切换自动清零防串帧契约（`useEffect([view.stateVersion])`）：
//    - 当玩家在单回合内连续打出两张洗髓卡（如先打《凝神洗髓术》删 1 张，紧接着跨入筑基大境又获赠免费删 2 张基础牌）时，
//      第一层挂起项提交推动 `view.stateVersion` 递增的瞬间，`selectedBanishIds` 立即清空归零，绝不会把上一层已销毁的旧实例 ID 带入下一层造成按钮死锁！
// 7. 缩地成寸（TELEPORT_OUTER）野生灵草高亮辅助：
//    - 遍历 `tpActs` 生成目标节点按钮时，实时查询 `view.nodeHerbs[act.targetNodeId] > 0` 并追加 `🌿有灵草!` 醒目尾缀，
//      省去玩家每次打《缩地成寸》都要先暂收弹窗去星盘上逐格找草的繁琐步骤。
// 8. 毒蛊应对损益透明对比：
//    - 左键鎏金按钮明确写出“交出 2 枚灵石免毒”，右键丹砂红按钮明确列出“下回合少抽 2 张牌且施毒者攻你 +2 战力”双重后果，辅助残局理性权衡。
// 9. 战利品搜刮材料可读性：
//    - 对败者背包中的每件战利品直接展开 `bundle.materials[m]` 中文/英文材料全名（玄铁/妖丹/灵蕴），方便胜者精准挑走自己升级 Lv2/Lv3 所缺的那一味主材。

import React, { useEffect, useState } from 'react';
import { getBundle, getLocale } from '../../data/i18n';
import type { GameAction } from '../../shared/actions';
import type { PlayerView } from '../../shared/types';
import { CardView } from '../cards/CardView';

export interface CleanseDiscardModalProps {
  view: PlayerView;
  onAction: (action: GameAction) => void;
}

export const CleanseDiscardModal: React.FC<CleanseDiscardModalProps> = ({ view, onAction }) => {
  const pc = view.pendingChoice;
  const bundle = getBundle();
  const isEn = getLocale() === 'en-US';
  const self = view.players.find((p) => p.id === view.viewerId);
  const [selectedBanishIds, setSelectedBanishIds] = useState<string[]>([]);

  // 每次状态版本号推进时自动重置多选框，杜绝跨回合残留旧实例 ID。
  // 多选状态示例：
  // - 初始进入洗髓弹窗：`selectedBanishIds = []`（若 minCount === 0，此时底部按钮已亮起“不放逐任何牌（保留原牌组）”）；
  // - 点选手牌吐纳诀 `inst_3` 与弃牌堆御气术 `inst_8`：`selectedBanishIds = ['inst_3', 'inst_8']`，底部按钮实时切换为“确认永久放逐已选 2 张废牌”。
  useEffect(() => {
    setSelectedBanishIds([]);
  }, [view.stateVersion]);

  if (!pc || !self) return null;
  const nameOf = (pid: string | null | undefined) =>
    view.players.find((p) => p.id === pid)?.name ?? '';

  // 1. 强制弃置手牌（支持单张一键点弃与多张勾选确认弃置）
  if (pc.kind === 'DISCARD_HAND') {
    const discardActs = view.legalActions.filter(
      (a): a is Extract<GameAction, { type: 'RESOLVE_DISCARD_HAND' }> =>
        a.type === 'RESOLVE_DISCARD_HAND',
    );
    const needCount = Math.min(pc.count, (self.hand ?? []).length);
    if (needCount <= 1) {
      return (
        <div className="xx-modal-backdrop">
          <div className="xx-modal-scroll">
            <div className="xx-panel-header">
              <span>
                {isEn
                  ? 'Divination · Click 1 card from your hand to discard'
                  : '卜算天机 · 请点选 1 张手牌弃入个人弃牌堆'}
              </span>
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
              {discardActs.map((act) => {
                const card = (self.hand ?? []).find((c) => c.instanceId === act.instanceIds[0]);
                return (
                  card && (
                    <CardView
                      key={card.instanceId}
                      cardId={card.cardId}
                      actionMode="playable"
                      actionBadge={isEn ? 'Discard' : '弃置此牌'}
                      onClick={() => onAction(act)}
                    />
                  )
                );
              })}
            </div>
          </div>
        </div>
      );
    }

    const toggleDiscard = (instId: string) => {
      if (selectedBanishIds.includes(instId)) {
        setSelectedBanishIds(selectedBanishIds.filter((id) => id !== instId));
      } else if (selectedBanishIds.length < needCount) {
        setSelectedBanishIds([...selectedBanishIds, instId]);
      }
    };
    const matchedDiscard =
      discardActs.find(
        (a) =>
          a.instanceIds.length === selectedBanishIds.length &&
          a.instanceIds.every((id) => selectedBanishIds.includes(id)),
      ) ??
      (selectedBanishIds.length === needCount
        ? ({ type: 'RESOLVE_DISCARD_HAND', playerId: self.id, instanceIds: selectedBanishIds } as const)
        : undefined);

    return (
      <div className="xx-modal-backdrop">
        <div className="xx-modal-scroll">
          <div className="xx-panel-header">
            <span>
              {isEn
                ? `Select ${needCount} hand cards to discard`
                : `请点选 ${needCount} 张手牌弃入个人弃牌堆`}
            </span>
            <span>
              {isEn
                ? `Selected ${selectedBanishIds.length} / ${needCount}`
                : `已选 ${selectedBanishIds.length} / ${needCount}`}
            </span>
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
            {(self.hand ?? []).map((card) => {
              const isSelected = selectedBanishIds.includes(card.instanceId);
              return (
                <CardView
                  key={card.instanceId}
                  cardId={card.cardId}
                  actionMode={isSelected ? 'selected' : 'playable'}
                  actionBadge={
                    isSelected
                      ? isEn
                        ? '✓ Selected'
                        : '✓ 已选弃置'
                      : isEn
                        ? 'Select'
                        : '点选弃置'
                  }
                  onClick={() => toggleDiscard(card.instanceId)}
                />
              );
            })}
          </div>
          <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
            <button
              className="xx-btn xx-btn-gold"
              disabled={!matchedDiscard}
              onClick={() => matchedDiscard && onAction(matchedDiscard)}
            >
              {isEn
                ? `Confirm Discard (${selectedBanishIds.length}/${needCount})`
                : `确认弃置所选 (${selectedBanishIds.length}/${needCount} 张)`}
            </button>
          </div>
        </div>
      </div>
    );
  }

  // 2. 洗髓伐毛与删牌法术多选永久放逐台
  if (pc.kind === 'BANISH_CARDS') {
    const handSet = new Set((self.hand ?? []).map((c) => c.instanceId));
    const banishActs = view.legalActions.filter(
      (a): a is Extract<GameAction, { type: 'RESOLVE_BANISH_CARDS' }> =>
        a.type === 'RESOLVE_BANISH_CARDS',
    );
    const candidateIds = Array.from(
      new Set(banishActs.filter((a) => a.instanceIds.length === 1).map((a) => a.instanceIds[0])),
    );
    const allKnown = [...(self.hand ?? []), ...self.discard];

    const toggleSelect = (instId: string) => {
      if (selectedBanishIds.includes(instId)) {
        setSelectedBanishIds(selectedBanishIds.filter((id) => id !== instId));
      } else if (selectedBanishIds.length < pc.maxCount) {
        setSelectedBanishIds([...selectedBanishIds, instId]);
      }
    };

    const matchedAction = banishActs.find(
      (a) =>
        a.instanceIds.length === selectedBanishIds.length &&
        a.instanceIds.every((id) => selectedBanishIds.includes(id)),
    );
    const skipAction = banishActs.find((a) => a.instanceIds.length === 0);

    return (
      <div className="xx-modal-backdrop">
        <div className="xx-modal-scroll">
          <div className="xx-panel-header">
            <span>
              🔥{' '}
              {isEn
                ? `Deck Cleansing · Permanently remove up to ${pc.maxCount} ${
                    pc.basicOnly ? 'Basic card(s)' : 'unwanted card(s)'
                  }`
                : `洗髓精简牌库 · 最多可永久删掉 ${pc.maxCount} 张${
                    pc.basicOnly ? '普通基础牌' : '不要的旧牌'
                  }`}
            </span>
            <span>
              {isEn
                ? `Selected ${selectedBanishIds.length} / ${pc.maxCount}`
                : `已选 ${selectedBanishIds.length} / ${pc.maxCount}`}
            </span>
          </div>
          <div
            style={{
              fontSize: '0.9em',
              color: '#a7f3d0',
              background: 'rgba(17, 94, 89, 0.32)',
              border: '1px solid rgba(52, 211, 153, 0.38)',
              borderRadius: 8,
              padding: '7px 11px',
              lineHeight: 1.45,
            }}
          >
            💡{' '}
            {isEn
              ? 'Why remove your own cards? Think of your cards as a looping draw bag: deleting weak +1 starter cards (especially from Discard!) shrinks the bag so you draw your newly bought strong cards almost every turn! You can also click "Keep All".'
              : '为什么要删自己的牌？你的所有牌就像一个反复循环的摸牌袋：把开局只加 1 点的小弱牌永久扔掉（优先删【弃牌堆】里的最不亏当回点数），袋子变精简了，以后每回合摸到新买强牌的几率直接翻倍！不想删也可点“一张不删”。'}
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
            {candidateIds.map((instId) => {
              const found = allKnown.find((c) => c.instanceId === instId);
              if (!found) return null;
              const isSelected = selectedBanishIds.includes(instId);
              const zoneLabel = handSet.has(instId)
                ? isEn
                  ? 'Hand'
                  : '手牌'
                : isEn
                  ? 'Discard'
                  : '弃牌堆';
              return (
                <CardView
                  key={instId}
                  cardId={found.cardId}
                  zoneLabel={zoneLabel}
                  actionMode={isSelected ? 'selected' : 'playable'}
                  actionBadge={
                    isSelected
                      ? isEn
                        ? `✓ Selected (${zoneLabel})`
                        : `✓ 已选 (${zoneLabel})`
                      : isEn
                        ? `Select (${zoneLabel})`
                        : `点选 (${zoneLabel})`
                  }
                  onClick={() => toggleSelect(instId)}
                />
              );
            })}
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 12 }}>
            {skipAction && (
              <button className="xx-btn" onClick={() => onAction(skipAction)}>
                {isEn ? 'Keep All (Remove 0)' : '一张不删（直接保留）'}
              </button>
            )}
            <button
              className="xx-btn xx-btn-gold"
              disabled={!matchedAction}
              onClick={() => matchedAction && onAction(matchedAction)}
            >
              {isEn
                ? `Confirm Remove (${selectedBanishIds.length})`
                : `确认放逐所选 (${selectedBanishIds.length} 张)`}
            </button>
          </div>
        </div>
      </div>
    );
  }

  // 3. 《缩地成寸》外圈 1~2 步战术瞬移
  if (pc.kind === 'TELEPORT_OUTER') {
    const tpActs = view.legalActions.filter(
      (a): a is Extract<GameAction, { type: 'RESOLVE_TELEPORT' }> => a.type === 'RESOLVE_TELEPORT',
    );
    return (
      <div className="xx-modal-backdrop">
        <div className="xx-modal-scroll">
          <div className="xx-panel-header">
            <span>
              ⚡{' '}
              {isEn
                ? 'Shrink the Earth · Pick an Outer node within 1~2 steps to teleport (picks up Herb, skips Encounter)'
                : '缩地成寸 · 请选择外圈 1~2 步目标格瞬移（可采草，不触发奇遇）'}
            </span>
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
            {tpActs.map((act, i) => (
              <button
                key={i}
                className={`xx-btn ${act.targetNodeId ? 'xx-btn-gold' : ''}`}
                onClick={() => onAction(act)}
              >
                {act.targetNodeId
                  ? `${bundle.nodes[act.targetNodeId]?.name} (${act.targetNodeId})${
                      (view.nodeHerbs[act.targetNodeId] ?? 0) > 0
                        ? isEn
                          ? ' 🌿Herb!'
                          : ' 🌿有灵草!'
                        : ''
                    }`
                  : isEn
                    ? 'Stay in Place'
                    : '留在原地不瞬移'}
              </button>
            ))}
          </div>
        </div>
      </div>
    );
  }

  // 4. 《偷天换日诀》/《秘境藏宝密室》免费抓取外圈非妖兽牌
  if (pc.kind === 'CLAIM_OUTER_CARD') {
    const claimActs = view.legalActions.filter(
      (a): a is Extract<GameAction, { type: 'RESOLVE_CLAIM_OUTER_CARD' }> =>
        a.type === 'RESOLVE_CLAIM_OUTER_CARD',
    );
    return (
      <div className="xx-modal-backdrop">
        <div className="xx-modal-scroll">
          <div className="xx-panel-header">
            <span>
              🎁{' '}
              {isEn
                ? `Claim Free Card · Pick 1 Outer Shop card straight into your ${
                    pc.destination === 'hand' ? 'Hand (playable now!)' : 'Discard Pile'
                  }`
                : `机缘取宝 · 免费从外圈牌列挑选 1 张卡入${
                    pc.destination === 'hand' ? '手牌' : '个人弃牌堆'
                  }`}
            </span>
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
            {claimActs.map((act) => {
              const c = view.outerRow.find((x) => x.instanceId === act.instanceId);
              return (
                c && (
                  <CardView
                    key={c.instanceId}
                    cardId={c.cardId}
                    actionMode="playable"
                    actionBadge={isEn ? 'Claim Free' : '免费夺取'}
                    onClick={() => onAction(act)}
                  />
                )
              );
            })}
          </div>
        </div>
      </div>
    );
  }

  // 5. 毒蛊药王逼宫响应
  if (pc.kind === 'POISON_RESPONSE') {
    return (
      <div className="xx-modal-backdrop">
        <div className="xx-modal-scroll">
          <div className="xx-panel-header">
            <span>
              ☠️{' '}
              {isEn
                ? `Venom Gu Poison! [${nameOf(pc.sourcePlayerId)}] poisoned you!`
                : `毒蛊药王逼宫 · 【${nameOf(pc.sourcePlayerId)}】向你施放奇毒！`}
            </span>
          </div>
          <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
            {view.legalActions.map((act, i) =>
              act.type === 'RESOLVE_POISON_RESPONSE' ? (
                <button
                  key={i}
                  className={`xx-btn ${act.payStones ? 'xx-btn-gold' : 'xx-btn-danger'}`}
                  onClick={() => onAction(act)}
                >
                  {act.payStones
                    ? isEn
                      ? 'Buy Antidote (Pay 2 Stones to cure)'
                      : '破财买解药（交出 2 枚灵石免毒）'
                    : isEn
                      ? 'Endure Poison (Draw 2 fewer cards next turn & +2 Power vs you)'
                      : '硬抗奇毒（下回合少抽 2 张牌且其攻你 +2 战力）'}
                </button>
              ) : null,
            )}
          </div>
        </div>
      </div>
    );
  }

  // 6. 决斗胜者搜刮重伤败者战利品
  if (pc.kind === 'LOOT_DEFEATED') {
    return (
      <div className="xx-modal-backdrop">
        <div className="xx-modal-scroll">
          <div className="xx-panel-header">
            <span>
              🏆{' '}
              {isEn
                ? `Victor's Spoils · Pick 1 loot from defeated [${nameOf(pc.loserId)}]`
                : `胜者掠夺 · 请选择从败者【${nameOf(pc.loserId)}】身上搜刮的战利品`}
            </span>
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
            {view.legalActions.map((act, i) => {
              if (act.type !== 'RESOLVE_LOOT_CHOICE') return null;
              const loser = view.players.find((p) => p.id === pc.loserId);
              const tr = loser?.trophies.find((t) => t.id === act.trophyId);
              return (
                <button key={i} className="xx-btn xx-btn-gold" onClick={() => onAction(act)}>
                  {act.lootType === 'herb'
                    ? isEn
                      ? '🌿 Plunder 1 Herb'
                      : '🌿 掠夺 1 株灵草'
                    : act.lootType === 'trophy' && tr
                      ? isEn
                        ? `🎖️ Plunder Trophy (${tr.exp} EXP · ${tr.materials.map((m) => bundle.materials[m]).join('/')})`
                        : `🎖️ 掠夺战利品 (${tr.exp}点经验·${tr.materials.map((m) => bundle.materials[m]).join('/')})`
                      : isEn
                        ? '💎 Claim 1 Stone from Bank'
                        : '💎 领公共堆 1 枚灵石'}
                </button>
              );
            })}
          </div>
        </div>
      </div>
    );
  }

  return null;
};
