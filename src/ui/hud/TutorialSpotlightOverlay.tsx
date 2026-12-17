// 序章与试炼残局实时聚光导师横幅浮层（src/ui/hud/TutorialSpotlightOverlay.tsx，L6 界面层）。
// 职责：叠加在真实牌桌舞台顶部偏左的黄金视线区，实时指引当前步骤操作，并在残局目标达成瞬间弹出通关贺喜与领奖按钮。
//
// 引导浮层空间避让与状态反馈设计：
// 1. 为什么锚定在左下资源球上方（`left: 18u, bottom: 222u, z-index: 87`）而非全屏挖洞遮罩：
//    - 传统强锁死全屏黑洞引导会剥夺策略桌游玩家自由悬停看牌、观察星盘地形与试错的掌控感；
//    - 本浮层采用无遮挡紧凑书卷卡片：未通关时呈暖金玄黑配色指引当前步骤要点，玩家仍可随时悬停手牌查看完整词条或点击【🔄 重置本关】重新推演残局；
// 2. 通关瞬态反馈（`prompt.cleared === true`）：
//    - 一旦 `evaluateTutorialProgress` 检测到玩家靠真实引擎操作达成了本关胜利目标（如试炼二用东道主 -1 石特权拍下筑基灵丹置入牌库顶），
//      浮层边框与底色立即切换为青玉庆典渐变（`#34d399`），右上角按钮升级为鎏金高亮【🏆 领奖返回试炼殿】，一步闭环零多余弹窗嵌套。
// 3. 与左下 2.2× 高清大卡悬浮检视器（`CardInspectOverlay`）的层级协同：
//    - 本导师指引卡层级设为 `z-index: 87`，而 `<CardInspectOverlay />` 设为更高的 `z-index: 95` 且 `pointer-events: none`；
//    - 当试炼玩家把鼠标移到手牌或仙市妖兽卡上阅读详情时，2.2× 高清大卡会自然浮在导师指引卡上方展示完整卡面，鼠标移开即刻露回本关导师提示，二者丝毫不打架！
// 4. 视觉焦点与多语言自适应说明：
//    - 标题行自动拼接当前试炼总标题（`stage.titleZh / titleEn`）与当前动态子步骤标签（`prompt.stepLabelZh / stepLabelEn`），让玩家清楚知晓当前处于第几步；
//    - 未通关期间保留【🔄 重置本关】按钮，方便玩家在试炼残局中不小心打错牌序（例如试炼一先冲关忘了打洗髓术）时一键秒级重来，零读条负担。

import React from 'react';
import type { TutorialDynamicPrompt, TutorialStageConfig } from '../../engine/tutorial-controller';
import type { LocaleCode } from '../../shared/types';

export interface TutorialSpotlightOverlayProps {
  stage: TutorialStageConfig;
  prompt: TutorialDynamicPrompt;
  locale: LocaleCode;
  onResetStage: () => void;
  onFinishAndReturn: () => void;
}

export const TutorialSpotlightOverlay: React.FC<TutorialSpotlightOverlayProps> = ({
  stage,
  prompt,
  locale,
  onResetStage,
  onFinishAndReturn,
}) => {
  const isZh = locale === 'zh-CN';

  return (
    <div
      style={{
        position: 'fixed',
        left: 'calc(18 * var(--u))',
        bottom: 'calc(222 * var(--u))',
        width: 'min(calc(500 * var(--u)), 90vw)',
        zIndex: 87,
        background: prompt.cleared
          ? 'linear-gradient(160deg, rgba(17, 94, 89, 0.97), rgba(8, 47, 73, 0.98))'
          : 'linear-gradient(160deg, rgba(30, 24, 14, 0.96), rgba(18, 66, 80, 0.97))',
        border: `2px solid ${prompt.cleared ? '#34d399' : '#facc15'}`,
        borderRadius: 13,
        padding: '12px 16px',
        boxShadow: '0 18px 44px rgba(0,0,0,0.85), 0 0 22px rgba(250,204,21,0.25)',
        display: 'flex',
        flexDirection: 'column',
        gap: 8,
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
        <span style={{ fontWeight: 800, color: prompt.cleared ? '#6ee7b7' : '#facc15', fontSize: '1.02em' }}>
          🕯️ {isZh ? stage.titleZh : stage.titleEn} ·{' '}
          {isZh ? prompt.stepLabelZh : prompt.stepLabelEn}
        </span>
        <div style={{ display: 'flex', gap: 6 }}>
          {!prompt.cleared && (
            <button
              className="xx-btn"
              style={{ padding: '3px 9px', fontSize: '0.82em' }}
              onClick={onResetStage}
            >
              🔄 {isZh ? '重置本关' : 'Reset'}
            </button>
          )}
          <button
            className={`xx-btn ${prompt.cleared ? 'xx-btn-gold' : ''}`}
            style={{ padding: '3px 10px', fontSize: '0.82em' }}
            onClick={onFinishAndReturn}
          >
            {prompt.cleared
              ? isZh
                ? '🏆 领奖返回试炼殿'
                : '🏆 Claim & Return'
              : isZh
                ? '退出试炼'
                : 'Exit'}
          </button>
        </div>
      </div>

      <div style={{ fontSize: '0.94em', lineHeight: 1.52, color: '#f8fafc' }}>
        {isZh ? prompt.instructionZh : prompt.instructionEn}
      </div>
    </div>
  );
};
