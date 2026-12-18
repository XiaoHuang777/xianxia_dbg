// 序章强锁步 7 阶段进度与试炼残局实时聚光导师浮层（src/ui/hud/TutorialSpotlightOverlay.tsx，L6 界面层）。
// 模块职责与上下游关系：
// - 上游输入：由 `TutorialTrialScreen` 传入当前试炼静态元数据 `stage`（关卡标题）与 `evaluateTutorialProgress` 实时产出的动态指引 `prompt`（步骤号、高亮区、双语文案与通关状态）；
// - 下游回调：触发 `onOpenCoreLogic` 随时重开「10 秒基本游玩逻辑三图弹窗」、`onResetStage` 秒级重置当前残局、或 `onFinishAndReturn` 领取限定外观奖励返回大殿。
// 空间落位与交互层级契约（Why）：
// 1. 落位坐标：`bottom: calc(180 * var(--u))` 精准悬停在底部紧凑手牌栏（高 `166u`）正上方、`left: calc(16 * var(--u))` 贴靠左缘，既不遮挡中央放大后的星盘节点，也不遮挡右侧零滚动仙市/境界/法宝/功法栏；
// 2. 层级避让：本浮层 `z-index: 87` 刻意低于左下 2.2× 高清大卡悬浮检视器（`z-index: 95` 且 `pointer-events: none`）与系统模态框（`z-index >= 90`），
// 3. 按钮动态显隐与防误触设计：
//    - 【📖 玩法逻辑】按钮仅在序章传入 `onOpenCoreLogic` 回调时显现，方便新手在 7 步途中随时重温“怎么赢 / 每回两步 / 怎么动脑打牌”三张总览卡；
//    - 【🔄 重置】按钮在达成 `prompt.cleared === true` 通关瞬间自动收起，把右上角视觉焦点 100% 集中到鎏金闪烁的【🏆 领奖毕业】主按钮上；
//    - 浮层宽度采用 `min(calc(510 * var(--u)), 90vw)` 响应式钳制，在 1280×720 至 3840×2160 全分辨率下均保持舒适的 2~3 行阅读行宽。
// 4. 步骤胶囊色彩语义：
//    - `#34d399`（神农翠玉）：已完成的历史教学步骤；
//    - `#facc15`（太白耀金）：当前正在等待玩家点击的目标步骤；
//    - `rgba(148,163,184,0.25)`（云石暗灰）：后续即将解锁的教学步骤。

import React from 'react';
import type { TutorialDynamicPrompt, TutorialStageConfig } from '../../engine/tutorial-controller';
import type { LocaleCode } from '../../shared/types';

export interface TutorialSpotlightOverlayProps {
  stage: TutorialStageConfig;
  prompt: TutorialDynamicPrompt;
  locale: LocaleCode;
  onOpenCoreLogic?: () => void;
  onResetStage: () => void;
  onFinishAndReturn: () => void;
}

export const TutorialSpotlightOverlay: React.FC<TutorialSpotlightOverlayProps> = ({
  stage,
  prompt,
  locale,
  onOpenCoreLogic,
  onResetStage,
  onFinishAndReturn,
}) => {
  const isZh = locale === 'zh-CN';
  // 序章 `prologue` 具备 1..7 明确步骤刻度（渲染 7 段式进度胶囊条）；4 道自由解谜试炼残局无固定步数（`totalSteps = 0`，自动隐藏分段进度条保持简洁）
  const totalSteps = prompt.totalSteps ?? 0;
  const stepIndex = prompt.stepIndex ?? 0;

  return (
    <div
      style={{
        position: 'fixed',
        left: 'calc(16 * var(--u))',
        bottom: 'calc(180 * var(--u))',
        width: 'min(calc(510 * var(--u)), 90vw)',
        zIndex: 87,
        // 视觉反馈翻转：未通关前采用暖金边框配深青底色提示“导师正在指引下一步”；达成通关目标瞬间翻转为神农翠玉渐变并点亮鎏金【领奖毕业】主按钮
        background: prompt.cleared
          ? 'linear-gradient(160deg, rgba(17, 94, 89, 0.97), rgba(8, 47, 73, 0.98))'
          : 'linear-gradient(160deg, rgba(30, 24, 14, 0.97), rgba(18, 66, 80, 0.98))',
        border: `2px solid ${prompt.cleared ? '#34d399' : '#facc15'}`,
        borderRadius: 13,
        padding: '11px 15px',
        boxShadow: '0 18px 44px rgba(0,0,0,0.85), 0 0 24px rgba(250,204,21,0.3)',
        display: 'flex',
        flexDirection: 'column',
        gap: 7,
      }}
    >
      {/* 顶部标题与工具按钮行：左侧拼接「关卡名 · 当前步标题」，右侧依次排列【玩法逻辑回看】【本关重置】【跳过/领奖毕业】 */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
        <span style={{ fontWeight: 800, color: prompt.cleared ? '#6ee7b7' : '#facc15', fontSize: '0.98em' }}>
          🕯️ {isZh ? stage.titleZh : stage.titleEn} · {isZh ? prompt.stepLabelZh : prompt.stepLabelEn}
        </span>
        <div style={{ display: 'flex', gap: 5 }}>
          {onOpenCoreLogic && (
            <button
              className="xx-btn"
              style={{ padding: '2px 8px', fontSize: '0.78em' }}
              onClick={onOpenCoreLogic}
            >
              📖 {isZh ? '玩法逻辑' : 'Core Loop'}
            </button>
          )}
          {!prompt.cleared && (
            <button
              className="xx-btn"
              style={{ padding: '2px 8px', fontSize: '0.78em' }}
              onClick={onResetStage}
            >
              🔄 {isZh ? '重置' : 'Reset'}
            </button>
          )}
          <button
            className={`xx-btn ${prompt.cleared ? 'xx-btn-gold' : ''}`}
            style={{ padding: '2px 9px', fontSize: '0.78em' }}
            onClick={onFinishAndReturn}
          >
            {prompt.cleared
              ? isZh
                ? '🏆 领奖毕业'
                : '🏆 Claim & Finish'
              : isZh
                ? '跳过/退出'
                : 'Skip / Exit'}
          </button>
        </div>
      </div>

      {/* 7 步强引导可视化进度点阵：让新手清晰感知当前学到第几步、离毕业还有几步 */}
      {totalSteps > 0 && (
        <div style={{ display: 'grid', gridTemplateColumns: `repeat(${totalSteps}, 1fr)`, gap: 4 }}>
          {Array.from({ length: totalSteps }, (_, i) => {
            const done = prompt.cleared || i + 1 < stepIndex;
            const active = !prompt.cleared && i + 1 === stepIndex;
            return (
              <div
                key={i}
                style={{
                  height: 5,
                  borderRadius: 99,
                  background: done ? '#34d399' : active ? '#facc15' : 'rgba(148,163,184,0.25)',
                }}
              />
            );
          })}
        </div>
      )}

      {/* 当前步核心白话指令正文：严格禁用骰子公式黑话，直接写明“点哪个发光区域 -> 产生什么收益” */}
      <div style={{ fontSize: '0.93em', lineHeight: 1.5, color: '#f8fafc' }}>
        {isZh ? prompt.instructionZh : prompt.instructionEn}
      </div>
    </div>
  );
};
