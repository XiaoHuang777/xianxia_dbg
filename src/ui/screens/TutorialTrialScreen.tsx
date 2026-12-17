// 「问道试炼殿」序章与四大高阶机制残局试炼选择及实操宿主屏幕（src/ui/screens/TutorialTrialScreen.tsx，L6 界面层）。
// 职责：
// 1. 列表态：展示 3 分钟脚本序章《初入仙门》与 4 道 2 分钟策略解谜残局（洗髓烧草、坊市东道主竞拍、猎妖双途转职、千里截劫破护道）及各自通关印章；
// 2. 实操态：通过 TutorialTransport 直接挂载真实 GameTable 牌桌与 TutorialSpotlightOverlay 实时导师指引，通关瞬间自动写入生涯档案并发放限定称号/卡背/头像框！
//
// 渐进式新手引导架构与生命周期契约（为什么不用静态图文幻灯片做教程）：
// 1. 真实牌桌同构复用（Zero Fake UI）：
//    - 在策略卡牌桌游中，看十页说明书不如亲手打出一套“洗髓删废牌 + 烧 1 草抵 3 灵破筑基”连招；
//    - 本组件在玩家进入任一关卡时实例化 `TutorialTransport(stage.id)`，向下直接渲染正式对局使用的 `<GameTable />`（包含完整的 PixiJS 星盘、扇形手牌飞牌、2.2× 高清大卡悬停检视与可收起决斗卷轴），
//      仅在左下方额外叠加 `<TutorialSpotlightOverlay />` 实时评估当前盘面进度并给出下一步高亮指引；
// 2. 双入口无缝衔接（`initialStageId`）：
//    - 入口 A（首次启动温柔邀请函）：新玩家在太虚主殿点击“开启《初入仙门》序章”时，顶层 `App` 传入 `initialStageId='prologue'`，
//      本屏幕在 `useEffect` 挂载瞬间跳过列表页直接拉起序章星盘，通关或退出后自动回送至太虚主殿；
//    - 入口 B（主殿点击「🕯️ 问道试炼」）：`initialStageId=null`，默认展示五关试炼画卷列表，清晰标出每关的残局解谜目标、通关状态（`✓ 已证道通关`）与限定外观奖励；
// 3. 奖励幂等发放与随时重玩：
//    - 当 `onSync` 侦测到 `nextPrompt.cleared === true` 时立即调用 `markTutorialOrTrialCleared(activeStage.id)`：
//      通关序章点亮 `ACH_PROLOGUE_CLEAR`（解锁【初问大道】+【青锋剑韵】卡背），四试炼全通点亮 `ACH_TRIALS_ALL`（解锁【破阵真传】+【温润青玉】头像框）；
//    - 已通关关卡在列表中开放【重温试炼 →】，重复通关不会重复刷取道果经验，且组件卸载时必定调用 `transport.disconnect()` 清理陪练 AI 定时器。
// 4. 五大试炼关卡教学目标与核心机制覆盖矩阵（确保新手打完 10 分钟即掌握 100% 进阶博弈技巧）：
//    - 《序章 · 初入仙门》     ：覆盖【1 步出宗门山门】【顺路采灵草】【打 0 费手牌与装备常驻法宝】【法力斩杀外圈妖兽】【引动并渡过九天元婴雷劫】；
//    - 《试炼一 · 洗髓烧草》   ：覆盖【凝神洗髓放逐基础废牌提纯牌组】【冲关时主动多烧 1 株灵草代替 3 点灵力】【跨入筑基大境免费洗髓奖励】；
//    - 《试炼二 · 坊市东道主》 ：覆盖【观察万宝楼船顺时针步进】【抢占坊市格享东道主实付 -1 灵石特权绝杀同资金对手】【拍得仙丹直置个人抽牌堆顶】；
//    - 《试炼三 · 双途转职》   ：覆盖【阅读右下功法常驻升级条件看板】【按三色材料缺口定向狩猎外圈大妖】【Lv3-A 与 Lv3-B 双分支永久转职抉择】；
//    - 《试炼四 · 千里截劫》   ：覆盖【外圈主动发起 1v1 2D6 决斗】【战中激发常驻战斗法宝叠爆发】【击败护道者迫使其破财移位逃脱从而打断元婴雷劫】。
// 5. 暂停与重置联动：
//    - 在试炼实操牌桌中按下 `[ESC]` 键点击【同配置重新开局】，或直接点击左下导师浮层的【🔄 重置本关】，均统一调用 `launchStage(activeStage)` 秒级复位初始残局。
// 6. 列表态卡片视觉分层与进度激励细节：
//    - 序章《初入仙门》（`st.kind === 'prologue'`）采用暖金渐变底纹与金色高亮边框置顶陈列，突出其作为新道友第一站的主线地位；
//    - 已通关的关卡边框自动翻转为神农翠玉色（`#34d399`）并挂载 `✓ 已证道通关` 徽章，右侧主操作按钮文案由鎏金【入阵试炼 →】切换为素雅【重温试炼 →】；
//    - 每张试炼卡片底部均以 `🎁` 醒目标出对应的荣誉称号、限定卡背或核心高阶技巧收益，给予玩家清晰的破局目标感。
// 7. 状态清理与返回主殿路径区分（`initialStageId === 'prologue'`）：
//    - 若玩家是从「首次启动温柔邀请函」一键直入序章（`initialStageId === 'prologue'`），当其通关点击【领奖返回】或中途退出时，
//      直接调用 `onBackToHub()` 送回「太虚主殿」，让刚拿完【青锋剑韵】卡背的新玩家立刻见到主殿四大模式全貌；
//    - 若玩家是从主殿主动点进「问道试炼殿」挑选残局（`initialStageId === null`），通关单道残局后点击返回则先退回五关试炼列表页，方便一鼓作气连闯下一关！
// 8. 内存与订阅安全：
//    - `launchStage` 每次拉起新残局前必定先执行 `transport?.disconnect()` 销毁旧实例；
//    - `useEffect([transport, activeStage])` 返回 `unsub` 解绑监听闭包，杜绝多次重开关卡时产生重复的音效播放或档案写入。

import React, { useEffect, useState } from 'react';
import { getProfileSync, markTutorialOrTrialCleared } from '../../data/profile-store';
import {
  evaluateTutorialProgress,
  TUTORIAL_STAGES,
  TutorialTransport,
  type TutorialDynamicPrompt,
  type TutorialStageConfig,
} from '../../engine/tutorial-controller';
import { audioBus } from '../../presentation/audio/audio-bus';
import type { StateSyncEnvelope } from '../../shared/transport';
import type { LocaleCode } from '../../shared/types';
import { TutorialSpotlightOverlay } from '../hud/TutorialSpotlightOverlay';
import type { DisplayPreferences } from '../state/display-prefs';
import { GameTable } from './GameTable';

export interface TutorialTrialScreenProps {
  locale: LocaleCode;
  displayPrefs: DisplayPreferences;
  animSpeed: 1 | 2;
  initialStageId?: TutorialStageConfig['id'] | null;
  onOpenSettings: () => void;
  onOpenRulebook: () => void;
  onToggleFullscreen: () => void;
  onCycleFontZoom: () => void;
  onToggleLocale: () => void;
  onToggleAnimSpeed: () => void;
  onBackToHub: () => void;
}

export const TutorialTrialScreen: React.FC<TutorialTrialScreenProps> = ({
  locale,
  displayPrefs,
  animSpeed,
  initialStageId = null,
  onOpenSettings,
  onOpenRulebook,
  onToggleFullscreen,
  onCycleFontZoom,
  onToggleLocale,
  onToggleAnimSpeed,
  onBackToHub,
}) => {
  const isZh = locale === 'zh-CN';
  // 读取生涯档案快照以渲染序章与 4 道残局的 `✓ 已通关` 绿标及限定外观奖励领取状态
  const [profile, setProfile] = useState(() => getProfileSync());
  // 当前正在实操游玩的试炼关卡配置（`null` 表示处于试炼选择大殿列表态，非空则挂载 100% 真实 `<GameTable />`）
  const [activeStage, setActiveStage] = useState<TutorialStageConfig | null>(() =>
    initialStageId ? TUTORIAL_STAGES.find((s) => s.id === initialStageId) ?? null : null,
  );
  // 专用于教学残局的内存确定性传输适配器（内置纯 L2 轻量陪练响应，与正式单机自动存档彻底物理隔离）
  const [transport, setTransport] = useState<TutorialTransport | null>(null);
  const [initialEnv, setInitialEnv] = useState<StateSyncEnvelope | null>(null);
  // 左下角导师高亮指引浮层的实时步骤文案与通关判定快照
  const [prompt, setPrompt] = useState<TutorialDynamicPrompt | null>(null);

  // 启动或一键重置指定教学/残局试炼关卡：先销毁旧传输实例再按固定关卡种子重建初始残局，支持无限次零惩罚重试
  const launchStage = (stage: TutorialStageConfig) => {
    transport?.disconnect();
    const nextTransport = new TutorialTransport(stage.id);
    const env = nextTransport.buildInitialEnvelope();
    setActiveStage(stage);
    setTransport(nextTransport);
    setInitialEnv(env);
    setPrompt(evaluateTutorialProgress(stage.id, env.view));
  };

  // 首次启动直通序章生命周期：若由首启弹窗传入 `initialStageId="prologue"` 则直接进桌，卸载时断开教学传输器
  useEffect(() => {
    if (initialStageId) {
      const found = TUTORIAL_STAGES.find((s) => s.id === initialStageId);
      if (found) launchStage(found);
    }
    return () => {
      transport?.disconnect();
    };
  }, []);

  // 监听残局每步推进，实时刷新导师指引并在首次达成通关条件时立即发放道果奖励
  // 首次启动直通序章生命周期：若由首启弹窗传入 `initialStageId="prologue"` 则直接进桌，卸载时断开教学传输器
  useEffect(() => {
    if (!transport || !activeStage) return;
    const unsub = transport.onSync((env) => {
      const nextPrompt = evaluateTutorialProgress(activeStage.id, env.view);
      setPrompt(nextPrompt);
      if (nextPrompt.cleared) {
        audioBus.play('realm_up');
        const updated = markTutorialOrTrialCleared(activeStage.id);
        setProfile(updated);
      }
    });
    return unsub;
  }, [transport, activeStage]);

  // 实操态：复用 100% 真实牌桌 + 左下实时导师指引浮层
  if (activeStage && transport && initialEnv && prompt) {
    return (
      <>
        <GameTable
          transport={transport}
          initialEnvelope={initialEnv}
          displayPrefs={displayPrefs}
          locale={locale}
          animSpeed={animSpeed}
          onOpenSettings={onOpenSettings}
          onOpenRulebook={onOpenRulebook}
          onRestartSolo={() => launchStage(activeStage)}
          onToggleFullscreen={onToggleFullscreen}
          onCycleFontZoom={onCycleFontZoom}
          onToggleLocale={onToggleLocale}
          onToggleAnimSpeed={onToggleAnimSpeed}
          onExitToMenu={() => {
            transport.disconnect();
            setTransport(null);
            setActiveStage(null);
            if (initialStageId === 'prologue') {
              onBackToHub();
            }
          }}
        />
        <TutorialSpotlightOverlay
          stage={activeStage}
          prompt={prompt}
          locale={locale}
          onResetStage={() => launchStage(activeStage)}
          onFinishAndReturn={() => {
            transport.disconnect();
            setTransport(null);
            setActiveStage(null);
            if (initialStageId === 'prologue') {
              onBackToHub();
            }
          }}
        />
      </>
    );
  }

  // 列表态：序章《初入仙门》与 4 大核心博弈残局关卡画卷
  return (
    <div className="xx-menu-screen">
      <div
        className="xx-menu-box"
        style={{ width: 'min(calc(1080 * var(--u)), 95vw)', display: 'flex', flexDirection: 'column', gap: 16 }}
      >
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            borderBottom: '1px solid rgba(201,164,92,0.32)',
            paddingBottom: 10,
          }}
        >
          <div>
            <h2 style={{ margin: 0, color: '#facc15', fontFamily: 'var(--font-serif)' }}>
              🕯️ {isZh ? '问道试炼殿 · 序章与博弈残局' : 'Dao Trials · Prologue & Tactical Puzzles'}
            </h2>
            <div style={{ fontSize: 'calc(12.5 * var(--u))', color: 'var(--text-secondary)', marginTop: 2 }}>
              {isZh
                ? '拒绝枯燥长文说教——每关 2 分钟亲手实操破解仙途残局，赢取限定称号、卡背与青玉头像框'
                : 'Hands-on 2-minute playable puzzles teaching high-level deckbuilding & board tactics'}
            </div>
          </div>
          <button className="xx-btn" onClick={onBackToHub}>
            ← {isZh ? '返回太虚主殿' : 'Back to Main Hub'}
          </button>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {TUTORIAL_STAGES.map((st) => {
            const isCleared =
              st.id === 'prologue'
                ? profile.prologueCompleted
                : profile.completedTrials.includes(st.id);

            return (
              <div
                key={st.id}
                style={{
                  background:
                    st.kind === 'prologue'
                      ? 'linear-gradient(165deg, rgba(46, 35, 14, 0.88), rgba(16, 62, 76, 0.92))'
                      : 'rgba(16, 62, 76, 0.84)',
                  border: `1.5px solid ${
                    isCleared ? '#34d399' : st.kind === 'prologue' ? '#facc15' : 'rgba(201,164,92,0.34)'
                  }`,
                  borderRadius: 12,
                  padding: '14px 18px',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: 14,
                }}
              >
                <div style={{ flex: 1, minWidth: 260, display: 'flex', flexDirection: 'column', gap: 5 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <span style={{ fontSize: '1.15em', fontWeight: 800, color: '#fffbeb', fontFamily: 'var(--font-serif)' }}>
                      {isZh ? st.titleZh : st.titleEn}
                    </span>
                    {isCleared ? (
                      <span
                        className="xx-tag"
                        style={{ background: 'rgba(16,185,129,0.22)', border: '1px solid #34d399', color: '#6ee7b7' }}
                      >
                        ✓ {isZh ? '已证道通关' : 'Cleared'}
                      </span>
                    ) : (
                      <span
                        className="xx-tag"
                        style={{ background: 'rgba(250,204,21,0.16)', border: '1px solid rgba(250,204,21,0.45)', color: '#fde68a' }}
                      >
                        {isZh ? '待挑战' : 'Available'}
                      </span>
                    )}
                  </div>
                  <div style={{ fontSize: '0.94em', color: '#e2e8f0', lineHeight: 1.48 }}>
                    {isZh ? st.subtitleZh : st.subtitleEn}
                  </div>
                  <div style={{ fontSize: '0.85em', color: '#fde68a' }}>
                    🎁 {isZh ? st.rewardDescZh : st.rewardDescEn}
                  </div>
                </div>

                <button
                  className={`xx-btn ${isCleared ? '' : 'xx-btn-gold'}`}
                  style={{ padding: '10px 20px' }}
                  onClick={() => {
                    audioBus.play('ui_click');
                    launchStage(st);
                  }}
                >
                  {isCleared
                    ? isZh
                      ? '重温试炼 →'
                      : 'Replay →'
                    : isZh
                      ? '入阵试炼 →'
                      : 'Start Trial →'}
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
