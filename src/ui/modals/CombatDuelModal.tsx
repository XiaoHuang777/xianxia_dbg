// 场外杀人夺宝警报、1v1 2D6 零手牌决斗对峙与战败逃脱三路抉择弹窗（src/ui/modals/CombatDuelModal.tsx，L6 界面层）。
// 职责：将规则 5–7 的全部 PVP 杀伐高潮聚合在独立决斗模块中，清晰展示双方公开骰面、已激发法宝加值与三梯度逃脱后果。

// 三大 PVP 杀伐子场景规则要点（对应产品需求规则 5–7）：
// 1. INTERRUPT_SNATCH（场外杀人夺宝）：外圈修士买牌补列后，顺时针询问距离 <=2 格（诡道阴魔 <=3 格）且无跳回标记的邻近修士；
//    宣告开抢立即挂上 skipNextTurn=true（蛮荒霸体夺宝胜改为下回少抽 2 牌），胜则截胡该卡入己方弃牌堆且原买家免逃脱罚；
// 2. COMBAT_REACTION（2D6 零手牌决斗）：开战即公开投出双方初始 2D6，攻方先执行 0..N 次法宝/重投/焚符/爆宝反应，再交棒守方后手反制；
//    平局三级仲裁链：总战力高者胜 -> 打平比小阶境界（0..8）高者胜 -> 再打平判守方稳守获胜；
// 3. COMBAT_DEFEAT_CHOICE（败北强制逃脱）：按保命至宝免罚（东皇残钟/护身玉牌）、破财消灾（付买命灵石遁往外圈无人空格）与重伤损道（扣道基跌小阶退回宗门，练气初期无阶可跌重扣 2 道基）三梯度陈列。

// 零手牌决斗视觉传达与玩家心理博弈设计说明：
// - 为什么《问鼎元婴》的 PVP 采用“零手牌 + 明牌 2D6 + 留场常驻法宝反应”：
//   传统桌游在他人回合留手牌打反制会导致漫长的跨回合等待；本游玩家在自己回合打光全部手牌爽快发育，
//   场外防身与夺宝底气全部摆在台面（常驻法宝槽 + 流派等级 + 境界刻度），开战瞬间双骰明牌落桌，双方只需围绕“交不交法宝/重投”做高纯度博弈！
// - 界面反馈层级：
//   1. 夺宝询问期：左侧完整展示原买家刚买下的外圈目标卡，右侧并列写出胜（直接截胡）负（跳回+战败逃脱罚）双面账本；
//   2. 反应对峙期：左右分列攻守实时战力构成（境界固定值 + 双骰点数和 + 已激发爆发值），避免玩家漏算对手体修防守+1或护道期防守-1；
//   3. 战败止损期：按【至宝免罚】->【破财留外圈】->【重伤回宗门】自上而下排布，并在练气初期醒目红字预警“无阶可跌直扣 2 道基”！
//
// 战中反应（COMBAT_REACTION）五类战术动作语义与数值规则对照：
// 1. 弃置/放逐留场战斗法宝（`COMBAT_USE_TREASURE`）：
//    - 循环战斗法宝（如青锋飞剑、玄铁重盾）激发后退入个人弃牌堆，一次性杀器（如子母追魂雷、诛仙剑阵图）激发后永久放逐；
//    - 关键不变量：法宝在战中激发时，其原本留场的常驻战力（passiveCombat / passiveDefense）在本场决斗中【不会被扣除】，而是在其基础上额外叠加主动爆发值！
// 2. 剑修 Lv3-A【诛仙剑狂】双骰重投（`COMBAT_REROLL_DICE`）：
//    - 每场决斗限 1 次，当初始 2D6 点数偏低（如投出 <= 6 点）时可重掷本人双骰逆天改命；
// 3. 阵符修 Lv3-B【神符天师】焚符助战（`COMBAT_BURN_TALISMAN`）：
//    - 将手牌化作符火弃置换取当场即时战力加成（是全游戏唯一打破“零手牌决斗”铁律的终极职业特权）；
// 4. 魔修 / 器修特定损毁战利品或爆宝增幅：全部直接按后端 `view.legalActions` 动态映射为高亮赤金反应按钮，点完可继续连招直至点击【结印停手】。
//
// 战败逃脱（COMBAT_DEFEAT_CHOICE）选格与免死结算细节：
// - 若败者选择“破财消灾（pay_stones）”，后端为外圈每一个无人占据的安全空格生成一条带 `escapeNodeId` 的动作，玩家可直接挑离灵草或坊市最近的空格落脚；
// - 若败者选择“重伤跌境（heavy_injury）”，自动退回内圈宗门安全区休整（避免在同一外圈位置被其余修士连续围猎致死）。

import React from 'react';
import { getBundle } from '../../data/i18n';
import type { GameAction } from '../../shared/actions';
import type { PlayerView } from '../../shared/types';
import { CardView } from '../cards/CardView';

export interface CombatDuelModalProps {
  view: PlayerView;
  onAction: (action: GameAction) => void;
}

export const CombatDuelModal: React.FC<CombatDuelModalProps> = ({ view, onAction }) => {
  const bundle = getBundle();
  const self = view.players.find((p) => p.id === view.viewerId);
  if (!self) return null;
  const nameOf = (pid: string | null | undefined) =>
    view.players.find((p) => p.id === pid)?.name ?? '';

  // 1. 场外“跳过下一回合杀人夺宝”顺时针询问警报：
  // 顺时针轮询规则：买牌人下单后，沿外圈席位顺时针逐一询问符合射程且未挂跳回标记的修士；
  // 一旦首位修士宣告开抢即刻进入 2D6 对决（不再询问后续旁观者），若首位隐忍放行则继续询问下一顺位邻近修士。
  if (view.phase === 'INTERRUPT_SNATCH' && view.snatchWindow) {
    const sw = view.snatchWindow;
    const yesAct = view.legalActions.find((a) => a.type === 'DECLARE_SNATCH' && a.snatch);
    const noAct = view.legalActions.find((a) => a.type === 'DECLARE_SNATCH' && !a.snatch);

    return (
      <div className="xx-modal-backdrop">
        <div className="xx-modal-scroll">
          <div className="xx-panel-header">
            <span>⚔️ 杀人夺宝良机！【{nameOf(sw.buyerId)}】刚在外圈购入重宝</span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 18 }}>
            <CardView cardId={sw.purchasedCard.cardId} />
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div style={{ lineHeight: 1.5 }}>
                <strong>{bundle.ui.snatchPrompt}</strong>
                <div style={{ color: '#a8b5ca', marginTop: 6 }}>
                  • 夺宝获胜：直接截胡此牌归入你的个人弃牌堆！
                  <br />• 夺宝败北：下回合照常跳过，且须承受战败强制逃脱惩罚。
                </div>
              </div>
              <div style={{ display: 'flex', gap: 12 }}>
                {yesAct && (
                  <button className="xx-btn xx-btn-danger" onClick={() => onAction(yesAct)}>
                    ⚔️ 跳过下回合，开抢！
                  </button>
                )}
                {noAct && (
                  <button className="xx-btn" onClick={() => onAction(noAct)}>
                    隐忍放行
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // 2. PVP 2D6 零手牌决斗实时反应舞台：
  // 反应优先权交替规则（与后端 src/engine/rules/combat-snatch.ts 严格同步）：
  // - 开局先由攻方（attackerId）连续执行 0..N 次法宝激发/剑狂重投/天师焚符/巨灵引爆，直至攻方点击“结束反应（pass）”；
  // - 随后优先权移交守方（defenderId），守方同样可看着攻方已经亮出的最终点数精准计算还差几点能守平（守方打平即判守住获胜！），避免盲目浪费保命法宝；
  // - 若当前轮到对手思考反应，ModalRouter 在顶层自动隐藏本遮罩，让本机玩家无遮挡观察牌桌与战报。
  // 战中反应动作文案映射样例：
  // - `{ reactionType: 'treasure', instanceId: 't_5' }` -> `🗡️ 祭出【番天古印】`（叠加主动爆发战力，原留场常驻战力本场不扣）；
  // - `{ reactionType: 'jian_reroll', dieIndex: 0 }`    -> `🎲 剑狂重投第 1 颗骰 (当前 2 点)`（诛仙剑狂精准重掷低点单骰）；
  // - `{ reactionType: 'zhen_burn_spell', ... }`        -> `🔥 天师焚符【五气朝元功】(+2战力)`（神符天师放逐弃牌堆法术化作符火）；
  // - `{ reactionType: 'qi_Detonate', ... }`            -> `💥 巨灵引爆【聚灵蒲团】(+4战力)`（破界巨灵炸毁循环法宝换取巨额爆发）。
  if (view.phase === 'COMBAT_REACTION' && view.combat) {
    const cb = view.combat;
    const atk = view.players.find((p) => p.id === cb.attackerId)!;
    const def = view.players.find((p) => p.id === cb.defenderId)!;

    return (
      <div className="xx-modal-backdrop">
        <div className="xx-modal-scroll">
          <div className="xx-panel-header">
            <span>⚔️ 2D6 仙途对决（{cb.kind === 'snatch' ? '杀人夺宝战' : '外圈遭遇战'}）</span>
            <span>轮到你施展战中反应</span>
          </div>

          {/* 攻守双方面板实时对照区：左侧赤红为攻方，右侧冰蓝为守方，公开展示境界固定加成、明牌双骰点数明细与累计已砸出的反应加值 */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: '1fr auto 1fr',
              alignItems: 'center',
              gap: 14,
              padding: 14,
              borderRadius: 10,
              background: 'rgba(15, 23, 42, 0.88)',
              border: '1px solid rgba(201,164,92,0.28)',
            }}
          >
            <div>
              <div style={{ fontWeight: 800, color: '#fda4af', fontSize: '1.1em' }}>
                攻方：{atk.name}
              </div>
              <div style={{ color: '#e2e8f0', marginTop: 4 }}>
                境界 +{atk.realmIndex} ｜ 骰子 [{cb.attackerDice[0]}, {cb.attackerDice[1]}] ={' '}
                <strong style={{ fontSize: '1.15em', color: '#fffbeb' }}>
                  {cb.attackerDice[0] + cb.attackerDice[1]}
                </strong>
              </div>
              <div style={{ color: '#fde68a' }}>已激发加成: +{cb.attackerReactionBonus}</div>
            </div>

            <div style={{ fontSize: '1.8em', fontWeight: 900, color: '#facc15' }}>VS</div>

            <div style={{ textAlign: 'right' }}>
              <div style={{ fontWeight: 800, color: '#93c5fd', fontSize: '1.1em' }}>
                守方：{def.name}
              </div>
              <div style={{ color: '#e2e8f0', marginTop: 4 }}>
                境界 +{def.realmIndex} ｜ 骰子 [{cb.defenderDice[0]}, {cb.defenderDice[1]}] ={' '}
                <strong style={{ fontSize: '1.15em', color: '#fffbeb' }}>
                  {cb.defenderDice[0] + cb.defenderDice[1]}
                </strong>
              </div>
              <div style={{ color: '#fde68a' }}>已激发加成: +{cb.defenderReactionBonus}</div>
            </div>
          </div>

          {/* 反应按钮组：金色“✓ 结束反应”居首方便无牌或稳赢时一键落锤，其余战斗法宝爆发、剑狂重投、天师焚符与巨灵引爆并列 */}
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
            {view.legalActions.map((act, i) => {
              if (act.type !== 'COMBAT_REACT') return null;
              if (act.reactionType === 'pass') {
                return (
                  <button key={i} className="xx-btn xx-btn-gold" onClick={() => onAction(act)}>
                    ✓ 结束反应（落子结算）
                  </button>
                );
              }
              let label = '激发法宝';
              if (act.reactionType === 'treasure') {
                const eq = self.treasures.find((t) => t.instanceId === act.instanceId);
                label = `🗡️ 祭出【${eq ? bundle.cards[eq.cardId]?.name : '法宝'}】`;
              } else if (act.reactionType === 'jian_reroll') {
                const myDice = cb.attackerId === self.id ? cb.attackerDice : cb.defenderDice;
                label = `🎲 剑狂重投第 ${(act.dieIndex ?? 0) + 1} 颗骰 (当前 ${myDice[act.dieIndex ?? 0]} 点)`;
              } else if (act.reactionType === 'zhen_burn_spell') {
                const sp = self.discard.find((c) => c.instanceId === act.instanceId);
                label = `🔥 天师焚符【${sp ? bundle.cards[sp.cardId]?.name : ''}】(+2战力)`;
              } else if (act.reactionType === 'qi_Detonate') {
                const eq = self.treasures.find((t) => t.instanceId === act.instanceId);
                label = `💥 巨灵引爆【${eq ? bundle.cards[eq.cardId]?.name : ''}】(+4战力)`;
              }
              return (
                <button key={i} className="xx-btn xx-btn-danger" onClick={() => onAction(act)}>
                  {label}
                </button>
              );
            })}
          </div>
        </div>
      </div>
    );
  }

  // 3. PVP 战败强制逃脱三梯度抉择台
  if (view.phase === 'COMBAT_DEFEAT_CHOICE') {
    const defeatActs = view.legalActions.filter(
      (a): a is Extract<GameAction, { type: 'CHOOSE_DEFEAT_OUTCOME' }> =>
        a.type === 'CHOOSE_DEFEAT_OUTCOME',
    );
    const prevents = defeatActs.filter((a) => a.outcome === 'prevent_treasure');
    const escapes = defeatActs.filter((a) => a.outcome === 'pay_escape');
    const injuries = defeatActs.filter((a) => a.outcome === 'heavy_injury');

    return (
      <div className="xx-modal-backdrop">
        <div className="xx-modal-scroll">
          <div className="xx-panel-header">
            <span>🩸 决斗受挫 · 请选择战败退路（当前道基: {self.daoBase} / 灵石: {self.stones}）</span>
          </div>

          {prevents.length > 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div style={{ color: '#fde68a' }}>① 激发护身至宝（免除全部战败惩罚）：</div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                {prevents.slice(0, 4).map((act, i) => (
                  <button key={i} className="xx-btn xx-btn-gold" onClick={() => onAction(act)}>
                    🛡️ 激发保命法宝
                    {act.targetOuterNodeId
                      ? ` → 遁往 ${bundle.nodes[act.targetOuterNodeId]?.name}`
                      : '（无损留原地）'}
                  </button>
                ))}
              </div>
            </div>
          )}

          {escapes.length > 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div style={{ color: '#34d399' }}>
                ② 破财消灾（向胜者支付买命灵石，无损移至外圈无人空格）：
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                {escapes.map((act) => (
                  <button
                    key={act.targetOuterNodeId}
                    className="xx-btn xx-btn-jade"
                    onClick={() => onAction(act)}
                  >
                    遁往 {bundle.nodes[act.targetOuterNodeId!]?.name} ({act.targetOuterNodeId})
                  </button>
                ))}
              </div>
            </div>
          )}

          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div style={{ color: '#fda4af' }}>
              ③ 重伤损道（
              {self.realmIndex === 0 ? '练气初期直接扣 2 点道基！' : '扣 1 点道基并跌 1 小阶'}
              ，退回内圈宗门并被胜者掠夺 1 草或 1 战利品）：
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              {injuries.map((act) => (
                <button
                  key={act.targetInnerNodeId}
                  className="xx-btn xx-btn-danger"
                  onClick={() => onAction(act)}
                >
                  退回 {bundle.nodes[act.targetInnerNodeId!]?.name}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    );
  }

  return null;
};
