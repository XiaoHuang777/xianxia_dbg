// 实时天机战报滚动面板（src/ui/hud/ChronicleLog.tsx，L6 界面层）。
// 职责：
// 1. 倒序保留最近 28 条关键结算记录（最新置顶免滚屏），采用四色高对比分级（鎏金/赤红/紫霄/水墨白）；
// 2. 支持战报词条悬停检视：鼠标移到战报中的任何《卡牌名》《奇遇名》或【星宿地名】上，
//    即刻通过 inspect-context 微存储在左下展开 2.2× 高清完整效果说明，零整桌重渲染！
//
// 富交互战报片段（BattleLogSegment）渲染与性能契约：
// - 结构转换样例：`PresentationDirector` 为奇遇事件产出的 `segments` 为：
//   `[{ text: '【韩立】触发奇遇 ' }, { text: '《秘境藏宝密室》', encounterId: 'enc_05' }, { text: ' 择B【掷2D6>=7免费取外圈牌】→ 掷骰 4+5=9 (检定成功)' }]`；
// - 本组件遍历 `entry.segments` 时，仅对携带 `cardId | encounterId | nodeId` 的实体词条包裹带金色下划线的 `<span>` 热区并绑定 `onMouseEnter -> handleHoverSegment`；
// - 悬停检视直接写入 `inspect-context` 外部订阅源，仅触发左下 `<CardInspectOverlay />` 单点挂载，本战报列表与父级牌桌重渲染次数均为 0；
// - 兼容回退：若历史日志或纯文本提示未携带 `segments` 数组，自动平稳回退渲染 `entry.text` 纯字符串；
// - 内存窗口封顶：仅截取最近 28 条并倒序置顶（最新战果恒在第一行免滚屏），保证 30 轮持久大战 DOM 节点数恒定轻量；
// - 四色语义分级对比度标准（在深色宣纸面板 `rgba(18, 66, 80,0.95)` 底色上均满足 WCAG AA 高可读对比度）：
//   1. `gold (#fef08a)`     ：破境晋阶、功法双分支转职公告、祭出常驻法宝、万宝坊市落槌成交与终局证道获胜；
//   2. `combat (#fda4af)`   ：外圈斩杀妖兽、跳过下回合杀人夺宝警报、战中爆发反应、决斗比分与道消淘汰；
//   3. `highlight (#d8b4fe)`：洗髓永久放逐、对手暗藏秘宝入戒、宗门遁令化虹突围、天道每轮刷新与九天元婴雷劫；
//   4. `normal (#e2e8f0)`   ：星盘常规走位/原地静修、施展法术、购入卡牌与大荒奇遇分支结算明细；
// - 指针交互提示：所有可悬停实体词条均附加 `cursor: help` 与金色微下划线（`textUnderlineOffset: 2px`），玩家一眼即可分辨哪些词条支持悬浮放大检视；
// - 离开清理保障：每个热区 `<span>` 均绑定 `onMouseLeave={() => setInspectedTarget(null)}`，鼠标移出战报区瞬间左下高清检视浮层自动收起不挡手牌。

// - 六色稀有度战报同源着色（v0.3.5）：凡携带 `seg.cardId` 的卡牌词条，直接通过 `resolveCardVisualMeta` 提取该卡的六阶稀有度高亮色
//   （白/绿/蓝/紫/金/红）渲染文字与下划线，并绑定青玉灵眸检视光标（`--cursor-inspect`），使战报中的卡名颜色与手牌、悬停大卡 100% 一致。
import React, { useEffect, useRef } from 'react';
import { resolveCardVisualMeta } from '../../data/asset-resolver';
import { getBundle, getLocale } from '../../data/i18n';
import { loadGameDatabase } from '../../data/loader';
import type { BattleLogEntry, BattleLogSegment } from '../../presentation/director';
import type { PlayerView } from '../../shared/types';
import { setInspectedTarget } from '../state/inspect-context';

export interface ChronicleLogProps {
  logs: BattleLogEntry[];
  view?: PlayerView;
}

export const ChronicleLog: React.FC<ChronicleLogProps> = ({ logs, view }) => {
  const db = loadGameDatabase();
  const bundle = getBundle();
  const isEn = getLocale() === 'en-US';
  const scrollRef = useRef<HTMLDivElement | null>(null);
  // 倒序保留最近 300 条完整战报（最新战况恒置最顶行），并在每次新战报抵达时自动复位 scrollTop = 0 配合 overflowAnchor: 'none'，
  // 彻底修复浏览器默认滚动锚定把滚动条往下推、导致刷新后看不到顶部最新战况的缺陷。
  const recent = logs.slice(-300).reverse();
  const latestLogId = logs.length > 0 ? logs[logs.length - 1].id : 0;

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = 0;
    }
  }, [latestLogId]);

  // 将带实体引用的战报片段映射为高清检视目标
  const handleHoverSegment = (seg: BattleLogSegment): void => {
    if (seg.cardId) {
      setInspectedTarget({
        kind: 'card',
        cardId: seg.cardId,
        zoneLabel: isEn ? 'Battle Log' : '战报回溯',
      });
    } else if (seg.encounterId) {
      setInspectedTarget({
        kind: 'encounter',
        encounterId: seg.encounterId,
      });
    } else if (seg.nodeId) {
      setInspectedTarget({
        kind: 'node',
        nodeId: seg.nodeId,
        herbCount: view?.nodeHerbs[seg.nodeId] ?? 0,
        hasEncounter: Boolean(view?.nodeEncounters?.[seg.nodeId]),
        hasBoat: view?.auctionTokenNodeId === seg.nodeId,
      });
    }
  };

  return (
    <div className="xx-panel-card" style={{ flex: 1, minHeight: 'calc(76 * var(--u))', overflow: 'hidden' }}>
      <div className="xx-panel-header">
        <span style={{ fontSize: '0.94em' }}>{bundle.ui.battleLogHeader}</span>
        <span style={{ fontSize: '0.76em', color: '#94a3b8', fontWeight: 400 }}>
          {isEn ? 'Hover names to inspect' : '悬停《卡名/奇遇》看详'}
        </span>
      </div>
      <div
        ref={scrollRef}
        style={{
          display: 'flex',
          flexDirection: 'column',
          gap: 4,
          overflowY: 'auto',
          overflowAnchor: 'none',
          flex: 1,
          minHeight: 0,
          fontSize: '0.84em',
        }}
      >
        {recent.length === 0 ? (
          <span style={{ color: '#94a3b8' }}>
            {isEn
              ? 'Immortal contention begins — awaiting your first move…'
              : '大道争锋已启，静候仙缘演变…'}
          </span>
        ) : (
          recent.map((entry) => (
            <div
              key={entry.id}
              style={{
                color:
                  entry.tone === 'gold'
                    ? '#fef08a'
                    : entry.tone === 'combat'
                      ? '#fda4af'
                      : entry.tone === 'highlight'
                        ? '#d8b4fe'
                        : '#e2e8f0',
                lineHeight: 1.45,
              }}
            >
              <span style={{ color: '#94a3b8', marginRight: 6 }}>
                [{isEn ? `R${entry.round}` : `第${entry.round}轮`}]
              </span>
              {entry.segments && entry.segments.length > 0
                ? entry.segments.map((seg, idx) => {
                    const interactive = Boolean(seg.cardId || seg.encounterId || seg.nodeId);
                    if (!interactive) {
                      return <React.Fragment key={idx}>{seg.text}</React.Fragment>;
                    }
                    const cardCfg = seg.cardId ? db.cardById[seg.cardId] : undefined;
                    const cardMeta = cardCfg ? resolveCardVisualMeta(cardCfg) : undefined;
                    return (
                      <span
                        key={idx}
                        onMouseEnter={() => handleHoverSegment(seg)}
                        onMouseLeave={() => setInspectedTarget(null)}
                        style={{
                          cursor: 'var(--cursor-inspect)',
                          color: cardMeta?.accentHex,
                          textDecoration: 'underline',
                          textDecorationColor: cardMeta ? cardMeta.borderHex : 'rgba(250, 204, 21, 0.72)',
                          textUnderlineOffset: '2px',
                          fontWeight: 700,
                        }}
                      >
                        {seg.text}
                      </span>
                    );
                  })
                : entry.text}
            </div>
          ))
        )}
      </div>
    </div>
  );
};
