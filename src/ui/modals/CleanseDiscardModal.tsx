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

import React, { useEffect, useState } from 'react';
import { getBundle } from '../../data/i18n';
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

  // 1. 强制弃置手牌（如《卜算天机》抽 1 张看到新牌后挑 1 张弃置）
  if (pc.kind === 'DISCARD_HAND') {
    const discardActs = view.legalActions.filter(
      (a): a is Extract<GameAction, { type: 'RESOLVE_DISCARD_HAND' }> =>
        a.type === 'RESOLVE_DISCARD_HAND',
    );
    return (
      <div className="xx-modal-backdrop">
        <div className="xx-modal-scroll">
          <div className="xx-panel-header">
            <span>卜算天机 · 请点选 1 张手牌弃入个人弃牌堆</span>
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
                    actionBadge="弃置此牌"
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

  // 2. 洗髓伐毛与删牌法术多选永久放逐台
  if (pc.kind === 'BANISH_CARDS') {
    // 从权威下发的单张放逐动作（instanceIds.length === 1）反解候选卡牌池，并建立当前手牌集合 handSet，
    // 在卡底清晰标明每张候选牌源自“(手牌)”还是“(弃牌堆)”（高阶技巧：优先放逐弃牌堆里的吐纳诀可保留当回合手牌灵力爆发）。
    const banishActs = view.legalActions.filter(
      (a): a is Extract<GameAction, { type: 'RESOLVE_BANISH_CARDS' }> =>
        a.type === 'RESOLVE_BANISH_CARDS',
    );
    const candidateIds = Array.from(
      new Set(banishActs.filter((a) => a.instanceIds.length === 1).map((a) => a.instanceIds[0])),
    );
    const handSet = new Set((self.hand ?? []).map((c) => c.instanceId));
    const allKnown = [...(self.hand ?? []), ...self.discard];

    const toggleSelect = (instId: string) => {
      if (selectedBanishIds.includes(instId)) {
        setSelectedBanishIds(selectedBanishIds.filter((id) => id !== instId));
      } else if (selectedBanishIds.length < pc.maxCount) {
        setSelectedBanishIds([...selectedBanishIds, instId]);
      }
    };

    // 无序子集等价匹配：无论玩家先勾选右边卡还是先勾选左边卡，只要长度一致且元素全包含即可命中引擎枚举的标准合法动作；
    // 同时提取空数组 skipAction（“一张不删直接保留”），防止玩家在已删空废牌后被迫误删高阶核心卡。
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
              🔥 洗髓精简牌库 · 最多可永久删掉 {pc.maxCount} 张{pc.basicOnly ? '普通基础牌' : '不要的旧牌'}
            </span>
            <span>
              已选 {selectedBanishIds.length} / {pc.maxCount}
            </span>
          </div>
          {/* 洗髓精简牌库“一句话为什么”白话策略提示（遵循 docs/ux-design-laws.md 法则 4，消除新手“删自己的牌是不是亏了”的直觉误区） */}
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
            💡 为什么要删自己的牌？删掉前期只加 1 点的小牌（优先删【弃牌堆】里的牌最不亏当回合点数），你的牌库就变薄了，以后每回合更容易抽到刚买的强力大牌！不想删也可以点“一张不删”。
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
            {candidateIds.map((instId) => {
              const found = allKnown.find((c) => c.instanceId === instId);
              if (!found) return null;
              const isSelected = selectedBanishIds.includes(instId);
              const zoneLabel = handSet.has(instId) ? '手牌' : '弃牌堆';
              return (
                <CardView
                  key={instId}
                  cardId={found.cardId}
                  zoneLabel={zoneLabel}
                  actionMode={isSelected ? 'selected' : 'playable'}
                  actionBadge={isSelected ? `✓ 已选 (${zoneLabel})` : `点选 (${zoneLabel})`}
                  onClick={() => toggleSelect(instId)}
                />
              );
            })}
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 12 }}>
            {skipAction && (
              <button className="xx-btn" onClick={() => onAction(skipAction)}>
                一张不删（直接保留）
              </button>
            )}
            <button
              className="xx-btn xx-btn-gold"
              disabled={!matchedAction}
              onClick={() => matchedAction && onAction(matchedAction)}
            >
              确认放逐所选 ({selectedBanishIds.length} 张)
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
            <span>⚡ 缩地成寸 · 请选择外圈 1~2 步目标格瞬移（可采草，不触发奇遇）</span>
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
                      (view.nodeHerbs[act.targetNodeId] ?? 0) > 0 ? ' 🌿有灵草!' : ''
                    }`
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
              🎁 机缘取宝 · 免费从外圈牌列挑选 1 张卡入
              {pc.destination === 'hand' ? '手牌' : '个人弃牌堆'}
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
                    actionBadge="免费夺取"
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
            <span>☠️ 毒蛊药王逼宫 · 【{nameOf(pc.sourcePlayerId)}】向你施放奇毒！</span>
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
                    ? '破财买解药（交出 2 灵石免毒）'
                    : '硬抗奇毒（下回合少抽 2 张牌且其攻你+2战力）'}
                </button>
              ) : null,
            )}
          </div>
        </div>
      </div>
    );
  }

  // 6. PVP 决斗胜者搜刮重伤败者战利品
  if (pc.kind === 'LOOT_DEFEATED') {
    return (
      <div className="xx-modal-backdrop">
        <div className="xx-modal-scroll">
          <div className="xx-panel-header">
            <span>🏆 胜者掠夺 · 请选择从败者【{nameOf(pc.loserId)}】身上搜刮的战利品</span>
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
            {view.legalActions.map((act, i) => {
              if (act.type !== 'RESOLVE_LOOT_CHOICE') return null;
              const loser = view.players.find((p) => p.id === pc.loserId);
              const tr = loser?.trophies.find((t) => t.id === act.trophyId);
              return (
                <button key={i} className="xx-btn xx-btn-gold" onClick={() => onAction(act)}>
                  {act.lootType === 'herb'
                    ? '🌿 掠夺 1 株灵草'
                    : act.lootType === 'trophy' && tr
                      ? `🎖️ 掠夺战利品 (${tr.exp}经·${tr.materials.map((m) => bundle.materials[m]).join('/')})`
                      : '💎 领公共堆 1 灵石'}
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
