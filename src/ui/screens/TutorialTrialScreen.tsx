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
// 9. 序章开场「10 秒看懂《修仙第一步》基本游玩逻辑」三卡片弹窗设计契约：
//    - 触发时机：首次进入 `prologue` 关卡时（`showIntro = stage.id === 'prologue'`）默认自动弹出；在牌桌点击【重置本关】时传 `showIntro = false` 跳过开场弹窗直接重开第 1 步，避免重复打断；
//    - 随时回看：关闭三卡弹窗进入 7 步实操后，左下 `<TutorialSpotlightOverlay />` 顶部常驻【📖 玩法逻辑】按钮，点击可随时再次唤起三卡弹窗温习全局目标；
//    - 聚光互斥：当 `showCoreLogicModal === true` 时，向底层 `<GameTable />` 传入 `tutorialHighlightZone={null}` 暂停底层金色呼吸框，待玩家点“看懂啦！开始 7 步实操”后再点亮第 1 步星盘金框。
// 10. 七大境二十一阶与战术留牌教学同步说明：
//    - 三卡弹窗与序章第 6 步同步传授“练气→筑基→结丹→元婴→化神→婴变→问鼎（每境前/中/后期共 21 阶）大小境界均可连续升级”的新版核心爽点；
//    - 第 3 张心智卡与序章第 2 步同步点明手牌右上角 `📌 留牌` 机制（可留 1 张关键好牌跨回合凑 6 张牌打爆发），彻底消除“每回合只会无脑打完所有牌”的误区。
// 11. 老手零阻碍跳过保证：
//    - 无论是首启直入序章弹出的三卡逻辑窗右上角【老手跳过教学 →】，还是实操途中左下导师框右上角【跳过/退出】，均可一键断开教学传输器直返太虚主殿，绝不强制锁死老玩家。
// 12. 内存与订阅安全闭环：
//    - `launchStage` 每次重建关卡前必先执行 `transport?.disconnect()` 清理 260ms 陪练定时器，组件卸载时同样双保险断连，防止后台残留异步动作。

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
  // 序章开场「10 秒看懂《修仙第一步》基本游玩逻辑」三图导览弹窗开关
  const [showCoreLogicModal, setShowCoreLogicModal] = useState(false);

  // 启动或一键重置指定教学/残局试炼关卡：先销毁旧传输实例再按固定关卡种子重建初始残局，序章自动展开三图基本逻辑导览
  const launchStage = (stage: TutorialStageConfig, showIntro = stage.id === 'prologue') => {
    transport?.disconnect();
    const nextTransport = new TutorialTransport(stage.id);
    const env = nextTransport.buildInitialEnvelope();
    setActiveStage(stage);
    setTransport(nextTransport);
    setInitialEnv(env);
    setPrompt(evaluateTutorialProgress(stage.id, env.view));
    setShowCoreLogicModal(showIntro);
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

  // 监听残局每步状态同步：实时刷新左下导师指引文案与高亮区域；当首次侦测到 `nextPrompt.cleared === true` 时播放晋升仙音并幂等写入生涯档案解锁称号与卡背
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

  // 实操态：同构挂载正式 `<GameTable />`（三图核心逻辑导览弹窗打开期间暂时传 `tutorialHighlightZone=null` 关闭底层面板呼吸框，防双重焦点闪烁）
  if (activeStage && transport && initialEnv && prompt) {
    return (
      <>
        <GameTable
          transport={transport}
          initialEnvelope={initialEnv}
          tutorialHighlightZone={showCoreLogicModal ? null : prompt.highlightZone}
          displayPrefs={displayPrefs}
          locale={locale}
          animSpeed={animSpeed}
          onOpenSettings={onOpenSettings}
          onOpenRulebook={onOpenRulebook}
          onRestartSolo={() => launchStage(activeStage, false)}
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
          onOpenCoreLogic={() => setShowCoreLogicModal(true)}
          onResetStage={() => launchStage(activeStage, false)}
          onFinishAndReturn={() => {
            transport.disconnect();
            setTransport(null);
            setActiveStage(null);
            if (initialStageId === 'prologue') {
              onBackToHub();
            }
          }}
        />
        {/* 序章开场与随时回看的「10 秒看懂《修仙第一步》基本游玩逻辑」三卡片导览弹窗：
            为什么必须在动手点第 1 张牌前先用 3 张极简卡片建立全局心智模型（Why）：
            新手只有先明白 ① 终极目标（21 阶连升渡劫获胜）、② 每回合固定两步（走棋抢地形 + 打牌分蓝紫双资源）、③ 为什么要动脑（出牌顺序奖励 / 删 +1 弱牌提纯牌库 / 📌留 1 张好牌下回合爆发），
            后续 7 步实操点击才不会变成机械盲点，同时右上角保留【老手跳过教学 →】一键直返主殿的自由度。 */}
        {showCoreLogicModal && (
          <div className="xx-modal-backdrop" style={{ zIndex: 109 }}>
            <div
              className="xx-modal-scroll"
              style={{ width: 'min(calc(860 * var(--u)), 95vw)', gap: 14 }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <h2 style={{ margin: 0, color: '#facc15', fontFamily: 'var(--font-serif)' }}>
                  🌟 {isZh ? '10 秒看懂《修仙第一步》基本游玩逻辑' : '10-Sec Core Gameplay Loop'}
                </h2>
                <button
                  className="xx-btn"
                  style={{ fontSize: '0.84em' }}
                  onClick={() => {
                    transport.disconnect();
                    setTransport(null);
                    setActiveStage(null);
                    onBackToHub();
                  }}
                >
                  {isZh ? '老手跳过教学 →' : 'Skip Tutorial →'}
                </button>
              </div>

              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
                  gap: 12,
                }}
              >
                {/* 第 1 张心智卡：建立终局胜利目标与“大小境界均可厚积薄发连续升级”的核心爽点认知 */}
                <div
                  style={{
                    background: 'rgba(16, 62, 76, 0.9)',
                    border: '1.5px solid rgba(250, 204, 21, 0.55)',
                    borderRadius: 11,
                    padding: '12px 14px',
                    lineHeight: 1.55,
                  }}
                >
                  <div style={{ fontWeight: 800, color: '#fde047', fontSize: '1.05em', marginBottom: 6 }}>
                    🏆 {isZh ? '1. 怎么赢？' : '1. How to Win?'}
                  </div>
                  <div style={{ fontSize: '0.92em', color: '#f1f5f9' }}>
                    {isZh
                      ? '从【练气前期】起步（练气→筑基→结丹→元婴→化神→婴变→问鼎，每境分前/中/后期共 21 阶）。只要点数够，大小境界都能连续升级！谁先修满第 21 阶渡过天劫（或把对手全淘汰）谁就赢！'
                      : 'Start at Qi Early and climb 7 Realms × 3 Stages (21 total)! Both minor & major Realms can level up continuously—pass Final Tribulation at Stage 21 to win!'}
                  </div>
                </div>

                {/* 第 2 张心智卡：拆解每回合固定的两步节奏（先大转盘走 1 步抢地形资源，再打手牌分流蓝灵力与紫法力） */}
                <div
                  style={{
                    background: 'rgba(16, 62, 76, 0.9)',
                    border: '1.5px solid rgba(56, 189, 248, 0.55)',
                    borderRadius: 11,
                    padding: '12px 14px',
                    lineHeight: 1.55,
                  }}
                >
                  <div style={{ fontWeight: 800, color: '#7dd3fc', fontSize: '1.05em', marginBottom: 6 }}>
                    👣 {isZh ? '2. 每回合干哪两步？' : '2. Two Steps Each Turn'}
                  </div>
                  <div style={{ fontSize: '0.92em', color: '#f1f5f9' }}>
                    {isZh
                      ? '① 左边大转盘走 1 步（去外圈捡绿灵草、踩奇遇、占拍卖坊市；没保命牌就回宗门免费补）；② 打下方手牌领点数：蓝灵力用来【买强牌 / 连升境界】，紫法力用来【打红框妖兽】拿金币和职业材料！'
                      : '1) Move 1 step on the Star Board for Herbs, Events & Markets; 2) Play hand cards: Blue Qi buys stronger cards or levels up Realms, Purple Mana defeats red Monsters!'}
                  </div>
                </div>

                {/* 第 3 张心智卡：点破牌库构筑三大核心抉择（出牌先后顺序奖励、删掉 +1 弱牌提纯抽牌质量、📌留 1 张好牌跨回合爆发） */}
                <div
                  style={{
                    background: 'rgba(16, 62, 76, 0.9)',
                    border: '1.5px solid rgba(52, 211, 153, 0.55)',
                    borderRadius: 11,
                    padding: '12px 14px',
                    lineHeight: 1.55,
                  }}
                >
                  <div style={{ fontWeight: 800, color: '#6ee7b7', fontSize: '1.05em', marginBottom: 6 }}>
                    🧠 {isZh ? '3. 怎么动脑抉择打牌？' : '3. Tactical Card Choices'}
                  </div>
                  <div style={{ fontSize: '0.92em', color: '#f1f5f9' }}>
                    {isZh
                      ? '不是无脑乱点！① 讲究出牌顺序（如先打养剑术再打怪多赚 1 灵）；② 买的新牌在抽牌堆抽空后洗回手里，永久删掉 +1 小弱牌能让好牌越抽越猛；③ 还能点手牌右上【📌留牌】留 1 张好牌到下回合凑 6 张牌爆发！'
                      : 'Not mindless clicking! 1) Play order grants bonus Qi/Mana; 2) Remove weak +1 starter cards to draw strong cards every turn; 3) Pin 📌 1 card to hold for a 6-card burst next turn!'}
                  </div>
                </div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'center', marginTop: 4 }}>
                <button
                  className="xx-btn xx-btn-gold"
                  style={{ padding: '11px 28px', fontSize: '1.06em' }}
                  onClick={() => {
                    audioBus.play('ui_click');
                    setShowCoreLogicModal(false);
                  }}
                >
                  👆 {isZh ? '看懂啦！开始 7 步全区域手把手实操 →' : 'Got It! Start 7-Step Hands-On Tour →'}
                </button>
              </div>
            </div>
          </div>
        )}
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
                {/* 左侧关卡详情区：标题 + 通关状态印章 + 残局破局目标简介 + 首次通关奖励说明 */}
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
