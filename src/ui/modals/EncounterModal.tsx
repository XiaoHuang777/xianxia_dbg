// 大荒奇遇事件卷轴弹窗（src/ui/modals/EncounterModal.tsx，L6 界面层）。
// 职责：独立承载阵符修《奇门天机策》奇遇暗翻二选一（ENCOUNTER_PICK_CARD）与常规奇遇 A/B 风险抉择（ENCOUNTER_CHOOSE_OPTION），
// 支持热插拔奇遇插画槽（public/assets/cards/<encounterId>.webp）与 2D6 双骰精确理论成功率标注。

// 大荒奇遇双层交互与美术扩展说明：
// 1. 阵符修《奇门天机策》控运特权（ENCOUNTER_PICK_CARD）：
//    踏入奇遇格时暗翻牌库顶 2 张奇遇并列展示 A/B 全文，玩家挑最契合当前灵石/道基状态的一张应劫，另一张静默沉入奇遇牌库底（其他玩家不可见其 ID）；
// 2. 风险收益透明化（ENCOUNTER_CHOOSE_OPTION）：
//    选项 A 固定为稳健无门槛正收益（含 enc_14 无石安慰奖），选项 B 为灵石交易或 2D6 掷骰检定（按钮上直接标注精确到 1% 的理论胜率）；
// 3. 插画热插拔预留：若美术在 `public/assets/cards/<encounterId>.webp`（如 `enc_01.webp`）放入奇遇插画，卷轴顶部自动展开宽幅秘境画卷。
//
// 大荒 16 张奇遇事件设计平衡性背景（对应 docs/game-data-spec.md）：
// - 触发条件：仅当玩家在 `TURN_MOVE` 常规走位阶段【最终停步】于外圈奇遇格时触发 1 次（途经奇遇格、或《缩地成寸》瞬移落点均不触发，防止无限刷事件）；
// - 牌堆循环：奇遇牌库抽尽后自动将弃置奇遇重洗复用；阵符修二选一未选中的那张奇遇是沉入【牌库底】而非弃牌堆，创造中期记牌控顶空间；
// - 选项 B 门槛自动灰化：若某张奇遇的选项 B 需要支付灵石（如黑市商人花费 2 灵石换取稀有收益）而玩家当前灵石不足，
//   后端 `getLegalActions` 只会下发选项 A，前端据此将选项 B 渲染为置灰不可点状态并提示“灵石或前置条件不足”，从交互源头消除无效点击报错；
// - 奇遇派生挂起项衔接：部分奇遇结算后会继续压入 `BANISH_CARDS`（如高人指点洗髓删牌）或 `CLAIM_OUTER_CARD`（如秘境藏宝室免费取外圈牌），
//   本弹窗关闭瞬间由 `ModalRouter` 无缝接力切入 `CleanseDiscardModal` 完成下游选牌。
// - 双语零黑话合规契约（v0.3.7）：
//   无论在 `zh-CN` 还是 `en-US` 界面语言下，`ENCOUNTER_PICK_CARD` 与 `ENCOUNTER_CHOOSE_OPTION` 的标题栏、当前持有灵石数、稳健 A / 搏机缘 B 按钮及双骰理论成功率均同步双语渲染，
//   且玩家可见文案严禁出现数学不等号或骰子缩写代号，统一转化为“两颗骰子凑够 X 点，成功率 Y%”的自然白话。

import React from 'react';
import { resolveCardArtUrl } from '../../data/asset-resolver';
import { getBundle, getLocale } from '../../data/i18n';
import { loadGameDatabase } from '../../data/loader';
import type { GameAction } from '../../shared/actions';
import type { PlayerView } from '../../shared/types';

// 2D6 双六面骰概率分布速查基准（共 6×6 = 36 种等概率有序点数组合）：
// >=2: 100% | >=3: 97% | >=4: 92% | >=5: 83% | >=6: 72% | >=7: 58% | >=8: 42% | >=9: 28% | >=10: 17% | >=11: 8% | >=12: 3%。
// 直接将精确理论成功率印在奇遇选项 B 与元婴雷劫按钮上，让玩家享受透明纯粹的策略风险计算，免去背概率表的负担。
/** 精确计算双六面骰（2D6，共 36 种等概率有序组合）点数和 >= target 的理论概率百分比 */
export function calc2D6SuccessPercent(target: number): number {
  let wins = 0;
  for (let d1 = 1; d1 <= 6; d1++) {
    for (let d2 = 1; d2 <= 6; d2++) {
      if (d1 + d2 >= target) wins++;
    }
  }
  return Math.round((wins / 36) * 100);
}

export interface EncounterModalProps {
  view: PlayerView;
  onAction: (action: GameAction) => void;
}

export const EncounterModal: React.FC<EncounterModalProps> = ({ view, onAction }) => {
  const pc = view.pendingChoice;
  if (!pc) return null;

  const db = loadGameDatabase();
  const bundle = getBundle();
  const isEn = getLocale() === 'en-US';
  const self = view.players.find((p) => p.id === view.viewerId);
  if (!self) return null;

  // 分支 1：阵符修专属暗翻 2 张奇遇择一应劫，未选中的另 1 张将退回奇遇牌库底。
  // 控运优势解析：
  // - 当自身灵石充裕或道基健康时，可主动挑选高上限的 B 选项检定型奇遇（如上古剑冢试炼、残局赌斗）；
  // - 当自身正攒草备战大境突破或道基仅剩 1 点残血时，可稳选保底赠草/回道基的温和奇遇，将凶险奇遇压入牌底留给后方道友踩雷！
  // - 信息保密：在权威投影层中，这两个候选奇遇 ID 仅下发给当前阵符修本人席位，其余旁观客机仅知其正在推演天机而看不到被压底的那张奇遇内容。
  if (pc.kind === 'ENCOUNTER_PICK_CARD') {
    const pickActs = view.legalActions.filter(
      (a): a is Extract<GameAction, { type: 'RESOLVE_ENCOUNTER_PICK' }> =>
        a.type === 'RESOLVE_ENCOUNTER_PICK',
    );
    return (
      <div className="xx-modal-backdrop">
        <div className="xx-modal-scroll">
          <div className="xx-panel-header">
            <span>
              ☯️{' '}
              {isEn
                ? 'Qimen Divination · Peek 2 Encounters & Pick 1 (the other goes to deck bottom)'
                : '奇门天机策 · 奇遇暗翻二选一（未选中的奇遇将置于牌库底）'}
            </span>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
            {pickActs.map((act) => {
              const eText = bundle.encounters[act.encounterId];
              // 构建期清单 O(1) 探测该奇遇专属 4:3 卡通秘境插画（如 enc_01.webp），未放图时返回 null 自动保持纯文本卷轴排版
              const pickArt = resolveCardArtUrl(act.encounterId);
              return (
                <div
                  key={act.encounterId}
                  className="xx-panel-card"
                  style={{ cursor: 'pointer', borderColor: '#facc15', gap: 8 }}
                  onClick={() => onAction(act)}
                >
                  {/* 阵符修暗翻二选一顶部秘境缩略画卷：帮助玩家一眼区分两张候选奇遇的吉凶氛围 */}
                  {pickArt && (
                    <img
                      src={pickArt}
                      alt={eText?.name}
                      style={{
                        width: '100%',
                        height: 150,
                        objectFit: 'cover',
                        borderRadius: 8,
                        border: '1px solid rgba(245,208,122,0.45)',
                      }}
                    />
                  )}
                  <div style={{ fontSize: '1.15em', fontWeight: 700, color: '#fef08a' }}>
                    {eText?.name}
                  </div>
                  <div style={{ color: '#e2e8f0', lineHeight: 1.4 }}>
                    {isEn ? 'Option A: ' : '选项 A：'}
                    {eText?.optA}
                  </div>
                  <div style={{ color: '#d8b4fe', lineHeight: 1.4 }}>
                    {isEn ? 'Option B: ' : '选项 B：'}
                    {eText?.optB}
                  </div>
                  <button className="xx-btn xx-btn-gold" style={{ marginTop: 6 }}>
                    {isEn ? 'Choose This Encounter' : '择此奇遇应劫'}
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    );
  }

  // 分支 2：大荒奇遇稳健选项 A 与高回报检定/付费选项 B 抉择
  // 视觉预留：若 public/assets/cards/<encounterId>.webp 存在奇遇情景横幅插画，自动嵌入卷轴上方营造秘境临场感；
  // 灵石门槛：若玩家当前灵石不足以支付选项 B 前置费用，引擎已过滤掉 actB，此处自动置灰提示“灵石不足”。
  if (pc.kind === 'ENCOUNTER_CHOOSE_OPTION') {
    const eCfg = db.encounterById[pc.encounterId];
    const eText = bundle.encounters[pc.encounterId];
    const artUrl = resolveCardArtUrl(pc.encounterId);
    const actA = view.legalActions.find(
      (a) => a.type === 'RESOLVE_ENCOUNTER_OPTION' && a.choice === 'A',
    );
    const actB = view.legalActions.find(
      (a) => a.type === 'RESOLVE_ENCOUNTER_OPTION' && a.choice === 'B',
    );
    const probB =
      eCfg?.optionB.rollTarget !== null && eCfg?.optionB.rollTarget !== undefined
        ? isEn
          ? `(${calc2D6SuccessPercent(eCfg.optionB.rollTarget)}% success chance)`
          : `（两颗骰子凑够 ${eCfg.optionB.rollTarget} 点，成功率 ${calc2D6SuccessPercent(eCfg.optionB.rollTarget)}%）`
        : '';

    return (
      <div className="xx-modal-backdrop">
        <div className="xx-modal-scroll">
          <div className="xx-panel-header">
            <span>
              📜 {isEn ? `Wilds Encounter · [${eText?.name}]` : `大荒奇遇 · 《${eText?.name}》`}
            </span>
            <span style={{ color: '#fbbf24' }}>
              {isEn ? `Your Stones: ${self.stones}` : `当前灵石: ${self.stones}`}
            </span>
          </div>

          {artUrl && (
            <img
              src={artUrl}
              alt={eText?.name}
              style={{
                width: '100%',
                maxHeight: 220,
                objectFit: 'cover',
                borderRadius: 10,
                border: '1px solid rgba(245,208,122,0.5)',
              }}
            />
          )}

          {/* 奇遇双选项纵向对照大按钮：A 项采用青玉稳健色调，B 项采用鎏金高风险高回报色调 */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {actA && (
              <button
                className="xx-btn xx-btn-jade"
                style={{
                  justifyContent: 'space-between',
                  padding: '14px 18px',
                  fontSize: '1.05em',
                  whiteSpace: 'normal',
                  textAlign: 'left',
                }}
                onClick={() => onAction(actA)}
              >
                <span>
                  {isEn ? '[Option A · Safe] ' : '【选项 A · 稳健】'}
                  {eText?.optA}
                </span>
                <span style={{ whiteSpace: 'nowrap', flexShrink: 0, marginLeft: 14 }}>
                  {isEn ? 'Choose →' : '选择 →'}
                </span>
              </button>
            )}
            <button
              className="xx-btn xx-btn-gold"
              style={{
                justifyContent: 'space-between',
                padding: '14px 18px',
                fontSize: '1.05em',
                whiteSpace: 'normal',
                textAlign: 'left',
              }}
              disabled={!actB}
              onClick={() => actB && onAction(actB)}
            >
              <span>
                {isEn ? '[Option B · Gamble] ' : '【选项 B · 搏机缘】'}
                {eText?.optB} {probB}
              </span>
              <span style={{ whiteSpace: 'nowrap', flexShrink: 0, marginLeft: 14 }}>
                {actB ? (isEn ? 'Take Risk →' : '一搏 →') : isEn ? 'Need Stones' : '灵石不足'}
              </span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  return null;
};
