// 实时天机战报滚动面板（src/ui/hud/ChronicleLog.tsx，L6 界面层）。
// 职责：倒序保留最近 24 条关键结算记录（最新置顶免手动滚屏），采用加大号高对比四色排版，清晰呈现修仙因果链。

// 视觉可读性与性能取舍：
// - 采用 `slice(-24).reverse()` 将最新发生的破境、夺宝、2D6 掷骰点数与坊市成交记录固定置顶，免去玩家频繁滚屏翻找最新战果；
// - 所有字号与最小高度全部采用 `--u` 屏幕高度等比矢量单位，在 2K/4K 大屏下自动等比放大不缩成细线。

// 四色语义分级规范：gold(#fef08a 鎏金破境/拍得至宝) | combat(#fda4af 赤红杀伐/夺宝) | highlight(#d8b4fe 紫霄洗髓/雷劫) | normal(#e2e8f0 常规行牌)
// 双语支持：轮次前缀根据当前激活语言自动切换 `[第N轮]` 与 `[RN]`。
import React from 'react';
import { getBundle, getLocale } from '../../data/i18n';
import type { BattleLogEntry } from '../../presentation/director';

/**
 * 天机战报面板入参：
 * 接收由 PresentationDirector 消费每步 GameEvent[] 生成的结构化战报数组，
 * 按四级语义色区分：鎏金（破境/祭法宝/坊市成交/飞升）、赤红（斩妖/夺宝/决斗/陨落）、紫霄（洗髓放逐/元婴雷劫）与素白（移动/买牌/奇遇）。
 */
export interface ChronicleLogProps {
  logs: BattleLogEntry[];
}

export const ChronicleLog: React.FC<ChronicleLogProps> = ({ logs }) => {
  const bundle = getBundle();
  const isEn = getLocale() === 'en-US';
  // 截取最近 24 条并倒序置顶最新事件，避免千步长局 DOM 列表膨胀
  const recent = logs.slice(-24).reverse();

  return (
    <div className="xx-panel-card" style={{ flex: 1, minHeight: 'calc(112 * var(--u))' }}>
      <div className="xx-panel-header">
        <span>{bundle.ui.battleLogHeader}</span>
      </div>
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          gap: 5,
          overflowY: 'auto',
          maxHeight: 'calc(180 * var(--u))',
          fontSize: '0.9em',
        }}
      >
        {recent.length === 0 ? (
          <span style={{ color: '#94a3b8' }}>
            {isEn
              ? 'Immortal contention begins — awaiting your first move…'
              : '大道争锋已启，静候仙缘演变…'}
          </span>
        ) : (
          // 每条战报前缀附带浅灰轮次时间戳 `[第N轮]`，方便多人长局回溯某件坊市至宝或夺宝恩怨发生的具体轮次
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
                lineHeight: 1.42,
              }}
            >
              <span style={{ color: '#94a3b8', marginRight: 6 }}>
                [{isEn ? `R${entry.round}` : `第${entry.round}轮`}]
              </span>
              {entry.text}
            </div>
          ))
        )}
      </div>
    </div>
  );
};
