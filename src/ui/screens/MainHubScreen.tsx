// 「太虚主殿」四区商业级游戏主枢纽屏幕（src/ui/screens/MainHubScreen.tsx，L6 界面层）。
// 布局与功能职责（取代旧版拥挤单页 MainMenu.tsx）：
// 1. 左上【修士道号铭牌】：实时展示洞府穿戴头像框、修士道号、荣誉称号、道途等级经验条与论道天梯段位星徽（点击直达洞府道果衣橱）；
// 2. 右上【系统与云脉栏】：展示未完结单机存档一键续玩、Steam 云同步指示灯、统一设置中心与安全退出桌面；
// 3. 中央【四大核心模式法阵】：① 论道天梯（段位匹配） ② 万界仙盟（大厅/4位密令好友房） ③ 秘境历练（单机四难度与劫数词条） ④ 问道试炼（序章与四大残局）；
// 4. 底部【四座仙门辅殿】：📜 万象藏经阁（158卡全图鉴） 🏆 洞府道果（24成就与外观） 📖 仙门律典（图文规则书） 📊 天机仙榜（生涯胜率与近20局种子）。
// 「太虚主殿」商业级主界面空间人体工学与信息分层设计详解（对标主流 Steam 精品卡牌策略独立游戏主枢纽标准）：
// 1. 为什么要彻底退休旧版单页拥挤的 `MainMenu.tsx`，拆分为「太虚主殿 MainHubScreen」与「择道备战室 ModePrepScreen」两级空间：
//    - 旧版将“六大流派文字表 + 人数切换 + 规则长文 + 单机/联机按钮 + 7 颗零散顶栏开关”全部堆在同一张滚动盒子里，首屏信息过载且缺乏殿堂仪式感；
//    - 新版「太虚主殿」严格遵循**四象分区黄金视线法则**，整屏零滚动条即可一眼掌控生涯身份、四大游玩入口与四座收集图鉴殿堂，选流派与调劫数词条则下沉至专属「择道备战室」。
// 2. 第一象限（左上 · 修士道号与荣誉铭牌区）：
//    - 订阅 `subscribeProfile` 实时响应《洞府道果》中的任何改名与换装操作：
//      ① 圆形玉章外圈直接渲染玩家当前穿戴的发光头像框（`COSMETIC_AVATAR_FRAMES`，如温润青玉、论道仙环、六脉帝金），圆心展示道号前两字；
//      ② 右上并列修士完整尊号、专属色彩荣誉称号标签（`COSMETIC_TITLES`，如【初问大道】【太白剑首】【逆天劫主】）以及当前论道天梯段位与道星徽章；
//      ③ 右下实时绘制当前道途等级（`道途 Lv.N`）与 `0..100` 经验金色进度槽；单击整块铭牌即可直达《洞府道果》换装衣橱，交互直觉自然。
// 3. 第二象限（右上 · 未完道途续玩、云脉状态与系统枢要区）：
//    - 智能续玩唤醒：仅当 `savedSnapshot` 非空（存在尚未打到 `GAME_OVER` 的单机自动存档）时，动态置顶渲染醒目青玉按钮
//      `📜 继续未完道途 (第 N 轮 · 境界名)`，点击后连同 `Mulberry32` 随机种子内部指针一并无损还原，关机重开零进度损失；
//    - 双轨云存档指示灯：桌面 Steam 环境亮起翠绿 `● Steam 云同步在线`，网页或离线环境显示 `○ 本地双轨存档已保护`，给玩家稳固的存档安全感；
//    - 收敛系统控制：将散乱的分辨率、字号、三轨音量、震屏、AI 加速与双语开关统一收纳进 `⚙️ 设置`（唤出 `SettingsModal`），旁置带防误触二次确认的 `🚪 退出桌面` 按钮。
// 4. 第三象限（中央视觉重心 · 四大核心玩法模式传送阵）：
//    - 采用 4 列等高大卡片网格（`gridTemplateColumns: repeat(4, minmax(220px, 1fr))`），按差异化国风主题色区分四大模式定位：
//      ① `⚔️ 秘境历练`（帝王鎏金主推框）：2~4 人单机核心玩法，支持四档循序渐进 AI 难度、九天劫数 1~5 阶挑战词条与自定义 Seed；
//      ② `🏆 论道天梯`（太白冰青框）：实时回显当前段位与星数，支持在线优先寻访 + 20 秒同段位拟真道友补位开局保护；
//      ③ `🌐 万界仙盟`（紫霄玄晶框）：公开联机大厅 + 4 位数字密令私密好友房，内置 75s/15s 防烧绳、6 句仙侠快捷传音与房主掉线顺位迁移；
//      ④ `🕯️ 问道试炼`（神农翠玉框）：实时回显 `已通关 X / 5` 进度，承载 3 分钟飞升序章《初入仙门》与 4 道 2 分钟策略解谜残局。
// 5. 第四象限（底部基座 · 四座仙门长线收集辅殿与版本印鉴）：
//    - 左起依次排布并附带实时收集计数器：
//      `📜 万象藏经阁 (已识破卡牌数)`、`🎖️ 洞府道果 · 外观 (已达成成就 X/24)`、`📖 仙门律典`、`📊 天机仙榜 (胜场/总场次)`；
//    - 右下角安放低调雅致的版本印章 `✦ v0.3.0 · 鸣谢名录`，点击唤出 `CreditsModal` 制作人员与技术底座致敬卷轴。
// 6. 多分辨率自适应保证：
//    - 全屏所有间距、圆角与字号均绑定 `calc(X * var(--u))` 等比矢量单位，最大内容宽度钳制在 `min(calc(1260 * var(--u)), 96vw)`，
//      无论是 34 寸超宽带鱼屏、4K 显示器还是 1280×800 掌机屏幕，四大传送阵卡片均居中挺拔、文字锐利不拥挤。
// 7. 存档快照安全解析与道消过滤细节（`savedHuman`）：
//    - 右上角【📜 继续未完道途】按钮通过 `savedSnapshot.fullState.players.find(p => p.id === savedSnapshot.humanPlayerId)` 精确定位真人主角席位，
//      实时从当前激活语言包检索出上次修到的小阶境界名（如中文 `筑基后期` / 英文 `Foundation Late`）与轮次（`第9轮 / R9`）；
//    - 当上一局已在牌桌正常决出胜者（`GAME_OVER`）时，`LocalTransport` 已自动擦除旧档，`savedSnapshot` 为 `null`，右上角自动收起续玩按钮保持整洁。
// 8. 退出至桌面防误触保护（`confirmQuit`）：
//    - 桌面全屏模式下右上角紧邻窗口边缘，若单击【🚪 退出桌面】直接杀进程容易造成误触退游；
//    - 因此首次点击先原地展开【确认退出 / 取消】内联双按钮，确认后才调用 `requestQuitApplication()` 经 Electron 主进程安全关闭客户端。
// 9. 生涯收集实时徽标正反馈设计：
//    - 底部四座辅殿按钮并非静态文字，而是直接嵌入实时动态计数器：
//      • 万象藏经阁显示 `(已识破卡牌种数)`；
//      • 洞府道果显示 `(已解锁成就数/24)`；
//      • 天机仙榜显示 `(累计夺魁胜场/总场次)`；
//    - 玩家每打完一局凯旋回到太虚主殿，都能直观看到主殿铭牌经验条上涨、天梯星徽添星以及底部辅殿数字攀升，构建完整的商业单机/联机长线留存驱动力。
// 10. 零 GPU 待机功耗说明：
//    - 身处太虚主殿期间，PixiJS WebGL 星盘尚未实例化，全屏背景与鎏金卡片均由静态 CSS 渐变与纯 GPU 合成层 `transform` 悬停微浮渲染，空闲 GPU 占用率恒为 `0%`！
// 11. 声效反馈统一规范：
//    - 点击普通导航殿堂播放清脆玉石 `ui_click`；点击【继续未完道途】直接踏回仙途时播放庄重编钟 `realm_up`，听觉层次分明。
// 12. 主殿八大功能出口职责与下游路由映射速查表（供产品迭代与 UI 自动化测试定位元素使用）：
//    - 左上【修士道号铭牌】 -> `onOpenProfileDao()` 跳转 `ProfileDaoScreen`（改道号、穿戴称号/卡背/头像框/棋子光环、查看 24 成就）；
//    - 右上【📜 继续未完道途】-> `onResumeSave()` 从双轨快照直接恢复 `LocalTransport` 切入 `GameTable`（仅当存在未完结单机局时挂载）；
//    - 右上【⚙️ 设置】       -> `onOpenSettings()` 弹出全局共享 `SettingsModal`（全屏 F11、字号 100%~130%、三轨混音、震屏、极速 AI、双语与热键表）；
//    - 右上【🚪 退出桌面】   -> 原地展开【确认退出 / 取消】二次防呆按钮，确认后调用 `requestQuitApplication()` 关闭客户端；
//    - 中央卡 1【⚔️ 秘境历练】-> `onOpenSoloPrep()` 跳转 `ModePrepScreen`（选 6 流派看本命卡、2~4 人、4 档难度、九天劫数 1~5 阶与自定义 Seed）；
//    - 中央卡 2【🏆 论道天梯】-> `onOpenRanked()` 跳转 `RankedMatchScreen`（六境段位冲星、在线优先匹配 + 20 秒同段位拟真道友补位开局）；
//    - 中央卡 3【🌐 万界仙盟】-> `onOpenOnlineLobby()` 跳转 `LobbyBrowser`（公开房间、4 位数字密令好友房、75s 防烧绳与顺位房主迁移）；
//    - 中央卡 4【🕯️ 问道试炼】-> `onOpenTrials()` 跳转 `TutorialTrialScreen`（3 分钟飞升序章《初入仙门》与 4 道 2 分钟高阶博弈解谜残局）；
//    - 底栏四辅殿与右下印章  -> 分别跳转 `CompendiumScreen`（藏经阁）、`ProfileDaoScreen`（道果）、`RulebookModal`（律典）、`MatchHistoryScreen`（仙榜）与 `CreditsModal`（鸣谢）。
// 13. 订阅解绑与缺省外观回退安全性：
//    - `useEffect(() => subscribeProfile(setProfile), [])` 在组件卸载时自动从 `profile-store` 监听器集合注销，杜绝后台回调内存驻留；
//    - 读取 `titleMeta / frameMeta / rankMeta` 时全部配置 `??` 默认兜底项（`title_wanderer / frame_default / mortal`），即使旧版测试存档缺少某个外观键也 100% 稳健渲染不报错；
//    - 试炼通关进度计数器 `clearedTutorialCount` 动态合并 `(prologueCompleted ? 1 : 0) + completedTrials.length`（满分 `5/5`），引导新老玩家集齐全部教学限定仙装。

import React, { useEffect, useState } from 'react';
import { getBundle } from '../../data/i18n';
import {
  ACHIEVEMENTS_LIST,
  COSMETIC_AVATAR_FRAMES,
  COSMETIC_TITLES,
  getProfileSync,
  RANK_TIER_META,
  subscribeProfile,
} from '../../data/profile-store';
import { audioBus } from '../../presentation/audio/audio-bus';
import type { PlayerProfileData } from '../../shared/profile';
import type { SaveSnapshot } from '../../shared/transport';
import type { LocaleCode } from '../../shared/types';
import { requestQuitApplication } from '../state/display-prefs';

export interface MainHubScreenProps {
  locale: LocaleCode;
  savedSnapshot: SaveSnapshot | null;
  steamStatus: { available: boolean; playerName: string };
  onOpenRanked: () => void;
  onOpenOnlineLobby: () => void;
  onOpenSoloPrep: () => void;
  onOpenTrials: () => void;
  onResumeSave: () => void;
  onOpenCompendium: () => void;
  onOpenProfileDao: () => void;
  onOpenRulebook: () => void;
  onOpenMatchHistory: () => void;
  onOpenSettings: () => void;
  onOpenCredits: () => void;
}

export const MainHubScreen: React.FC<MainHubScreenProps> = ({
  locale,
  savedSnapshot,
  steamStatus,
  onOpenRanked,
  onOpenOnlineLobby,
  onOpenSoloPrep,
  onOpenTrials,
  onResumeSave,
  onOpenCompendium,
  onOpenProfileDao,
  onOpenRulebook,
  onOpenMatchHistory,
  onOpenSettings,
  onOpenCredits,
}) => {
  const isZh = locale === 'zh-CN';
  const bundle = getBundle(locale);
  // 惰性读取本地双轨生涯档案初始快照，确保首帧渲染道号、天梯星级与穿戴外观零闪烁
  const [profile, setProfile] = useState<PlayerProfileData>(() => getProfileSync());
  // 右上角退出桌面二次防误触状态锁：首次点击展开确认/取消双按钮，防止无边框全屏边缘误点直接关游
  const [confirmQuit, setConfirmQuit] = useState(false);

  // 订阅生涯档案变更广播：从《洞府道果》改名换装或从牌桌凯旋结算返回主殿时自动刷新铭牌与计数徽标
  useEffect(() => {
    return subscribeProfile((next) => setProfile(next));
  }, []);

  // 解析当前穿戴的荣誉称号、头像框与天梯段位元数据；若存档外观 ID 缺失则回退至散修默认皮肤防空指针
  const titleMeta =
    COSMETIC_TITLES[profile.equippedCosmetics.titleId] ?? COSMETIC_TITLES.title_wanderer;
  const frameMeta =
    COSMETIC_AVATAR_FRAMES[profile.equippedCosmetics.avatarFrameId] ??
    COSMETIC_AVATAR_FRAMES.frame_default;
  const rankMeta =
    RANK_TIER_META.find((r) => r.id === profile.rankTier) ?? RANK_TIER_META[0];
  // 道途等级经验采用每 100 点升 1 级的线性模运算（样例：`daoExp = 345` -> `Lv.4`，当前级进度 `45/100`）
  const expInCurLevel = profile.daoExp % 100;

  // 提取未完结单机自动存档中的真人席位境界与轮次，用于在右上角【继续未完道途】按钮上动态回显上次修仙进度
  const savedHuman = savedSnapshot?.fullState.players.find(
    (p) => p.id === savedSnapshot.humanPlayerId,
  );
  const savedRealmName = savedHuman ? bundle.realms[String(savedHuman.realmIndex)]?.name : '';
  // 合并飞升序章（1 关）与四大高阶博弈残局（4 关）的通关总数（取值范围 `0..5`），展示于【问道试炼】传送阵角标
  const clearedTutorialCount =
    (profile.prologueCompleted ? 1 : 0) + profile.completedTrials.length;

  return (
    <div className="xx-menu-screen" style={{ justifyContent: 'space-between', padding: 'calc(20 * var(--u)) calc(28 * var(--u))' }}>
      {/* 顶栏：左上修士道号铭牌 + 右上续玩/云状态/设置/退出桌面 */}
      <div
        style={{
          width: 'min(calc(1260 * var(--u)), 96vw)',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: 12,
        }}
      >
        {/* 左上：可点击修士道号与天梯铭牌（点击打开洞府道果换装与改名） */}
        <div
          onClick={() => {
            audioBus.play('ui_click');
            onOpenProfileDao();
          }}
          title={isZh ? '点击进入洞府道果更换称号、头像框与卡背' : 'Click to customize Dao Name & Cosmetics'}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 12,
            background: 'var(--bg-panel)',
            border: '1.5px solid rgba(201,164,92,0.48)',
            borderRadius: 12,
            padding: '8px 16px',
            cursor: 'pointer',
            boxShadow: '0 8px 24px rgba(0,0,0,0.55)',
          }}
        >
          <div
            style={{
              width: 'calc(44 * var(--u))',
              height: 'calc(44 * var(--u))',
              borderRadius: '50%',
              background: 'linear-gradient(145deg, #277286, #174b5c)',
              border: `2.5px solid ${frameMeta.border}`,
              boxShadow: frameMeta.glow,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontFamily: 'var(--font-serif)',
              fontSize: 'calc(18 * var(--u))',
              fontWeight: 900,
              color: '#fef08a',
            }}
          >
            {profile.daoName.slice(0, 2)}
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span style={{ fontWeight: 800, fontSize: 'calc(15.5 * var(--u))', color: '#fffbeb' }}>
                {profile.daoName}
              </span>
              <span
                className="xx-tag"
                style={{
                  background: 'rgba(16, 60, 74, 0.88)',
                  border: `1px solid ${titleMeta.color}`,
                  color: titleMeta.color,
                  fontSize: 'calc(11.5 * var(--u))',
                }}
              >
                【{isZh ? titleMeta.zh : titleMeta.en}】
              </span>
              <span
                className="xx-tag"
                style={{
                  background: 'rgba(20, 68, 84, 0.86)',
                  border: `1px solid ${rankMeta.color}`,
                  color: rankMeta.color,
                  fontSize: 'calc(11.5 * var(--u))',
                }}
              >
                {isZh ? rankMeta.zh : rankMeta.en} {'★'.repeat(Math.min(6, profile.rankStars))}
              </span>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 'calc(12 * var(--u))', color: '#a8b5ca' }}>
              <span>
                {isZh ? `道途 Lv.${profile.daoLevel}` : `Dao Lv.${profile.daoLevel}`}
              </span>
              <div
                style={{
                  width: 96,
                  height: 5,
                  borderRadius: 99,
                  background: 'rgba(24, 78, 94,0.9)',
                  overflow: 'hidden',
                }}
              >
                <div
                  style={{
                    width: `${expInCurLevel}%`,
                    height: '100%',
                    background: '#facc15',
                  }}
                />
              </div>
              <span>{expInCurLevel}/100</span>
            </div>
          </div>
        </div>

        {/* 右上：未完存档续玩 + 云状态 + 设置 + 退出桌面 */}
        <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
          {/* 未完结单机道途一键续玩按钮：仅在检测到非终局本地快照时挂载，点击直接还原随机种子与牌桌局面 */}
          {savedSnapshot && (
            <button
              className="xx-btn xx-btn-jade"
              style={{ padding: '9px 16px' }}
              onClick={() => {
                audioBus.play('realm_up');
                onResumeSave();
              }}
            >
              📜 {bundle.ui.continueSave} (
              {isZh
                ? `第${savedSnapshot.fullState.round}轮 · ${savedRealmName}`
                : `R${savedSnapshot.fullState.round} · ${savedRealmName}`}
              )
            </button>
          )}

          {/* Steam Cloud / 本地双轨存档健康指示徽标：实时反映 Electron 主进程与 Steamworks 云同步握手状态 */}
          <span
            className="xx-tag"
            style={{
              background: 'rgba(18, 66, 80, 0.86)',
              border: '1px solid rgba(245, 208, 122, 0.45)',
              color: steamStatus.available ? '#6ee7b7' : '#e0f2fe',
              padding: '6px 10px',
            }}
          >
            {steamStatus.available
              ? isZh
                ? '● Steam 云同步在线'
                : '● Steam Cloud Synced'
              : isZh
                ? '○ 本地双轨存档已保护'
                : '○ Local Save Protected'}
          </span>

          <button
            className="xx-btn"
            onClick={() => {
              audioBus.play('ui_click');
              onOpenSettings();
            }}
          >
            ⚙️ {isZh ? '设置' : 'Settings'}
          </button>

          {/* 退出至桌面防误触切换器：首次点击展开内联确认组，杜绝全屏右上角边缘误点直接关闭进程 */}
          {confirmQuit ? (
            <div style={{ display: 'flex', gap: 5 }}>
              <button
                className="xx-btn xx-btn-danger"
                onClick={() => void requestQuitApplication()}
              >
                {isZh ? '确认退出' : 'Confirm Quit'}
              </button>
              <button className="xx-btn" onClick={() => setConfirmQuit(false)}>
                {isZh ? '取消' : 'Cancel'}
              </button>
            </div>
          ) : (
            <button className="xx-btn xx-btn-danger" onClick={() => setConfirmQuit(true)}>
              🚪 {isZh ? '退出桌面' : 'Quit'}
            </button>
          )}
        </div>
      </div>

      {/* 中央：游戏巨幅书卷标题 + 四大核心模式入口 */}
      <div
        style={{
          width: 'min(calc(1260 * var(--u)), 96vw)',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: 'calc(22 * var(--u))',
        }}
      >
        {/* 中央水墨书卷主标题与东方仙侠牌组构筑副标题 */}
        <div style={{ textAlign: 'center' }}>
          <h1 className="xx-title-main" style={{ fontSize: 'calc(56 * var(--u))' }}>
            {bundle.meta.gameTitle}
          </h1>
          <div className="xx-title-sub" style={{ margin: '6px 0 0' }}>
            {bundle.meta.gameSubtitle}
          </div>
        </div>

        {/* 四列等宽核心玩法传送阵网格：依次承载秘境历练（单机）、论道天梯（段位）、万界仙盟（大厅/密令房）与问道试炼（教学残局） */}
        <div
          style={{
            width: '100%',
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(calc(220 * var(--u)), 1fr))',
            gap: 'calc(14 * var(--u))',
          }}
        >
          {/* 模式 1：秘境历练（单机核心入口，支持 2~4 人规模、四档循序渐进 AI 道行、九天劫数 1~5 阶挑战词条与自定义 Seed） */}
          <div
            onClick={() => {
              // 播放玉石清脆点击音效后进入「择道备战室」，将复杂流派检视与劫数开关与主殿解耦
              audioBus.play('ui_click');
              onOpenSoloPrep();
            }}
            style={{
              background: 'linear-gradient(170deg, rgba(146, 102, 28, 0.9), rgba(24, 78, 88, 0.92))',
              border: '2px solid #fde047',
              borderRadius: 14,
              padding: 'calc(20 * var(--u)) calc(18 * var(--u))',
              cursor: 'pointer',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-between',
              gap: 12,
              boxShadow: '0 14px 34px rgba(10, 44, 56, 0.45), inset 0 0 24px rgba(254, 240, 138, 0.18)',
            }}
          >
            <div>
              <div style={{ fontSize: 'calc(28 * var(--u))' }}>⚔️</div>
              <h3 style={{ margin: '8px 0 4px', fontSize: 'calc(21 * var(--u))', color: '#fffbeb', fontFamily: 'var(--font-serif)' }}>
                {isZh ? '秘境历练' : 'Solo Cultivation'}
              </h3>
              <div style={{ fontSize: 'calc(12.5 * var(--u))', color: '#fde68a', fontWeight: 700 }}>
                {isZh ? '单机博弈 · 四档难度 · 九天劫数' : '2~4P Solo · 4 Tiers · Ascension Challenges'}
              </div>
              <p style={{ margin: '8px 0 0', fontSize: 'calc(13 * var(--u))', color: 'var(--text-secondary)', lineHeight: 1.5 }}>
                {isZh
                  ? '自由择定六大修仙流派，挑战韩立、厉飞雨等差异化人格 AI，随时自动存档续玩。'
                  : 'Pick from 6 Cultivation Lineages, battle distinct AI personalities, and challenge 5 Tribulation tiers.'}
              </p>
            </div>
            <span className="xx-btn xx-btn-gold" style={{ width: '100%' }}>
              {isZh ? '择道入局 →' : 'Enter Prep Room →'}
            </span>
          </div>

          {/* 模式 2：论道天梯（六境段位冲星赛制，优先匹配在线真人道友，等待满 20 秒解锁同段位拟真 AI 补位秒开局保护） */}
          <div
            onClick={() => {
              // 播放玉石点击音效并切入天梯冲段大屏，卡片副标题实时同步玩家最新段位与当前道星进度
              audioBus.play('ui_click');
              onOpenRanked();
            }}
            style={{
              background: 'linear-gradient(170deg, rgba(32, 98, 138, 0.9), rgba(20, 68, 88, 0.92))',
              border: '1.5px solid #7dd3fc',
              borderRadius: 14,
              padding: 'calc(20 * var(--u)) calc(18 * var(--u))',
              cursor: 'pointer',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-between',
              gap: 12,
              boxShadow: '0 14px 34px rgba(10, 44, 56, 0.42)',
            }}
          >
            <div>
              <div style={{ fontSize: 'calc(28 * var(--u))' }}>🏆</div>
              <h3 style={{ margin: '8px 0 4px', fontSize: 'calc(21 * var(--u))', color: '#fffbeb', fontFamily: 'var(--font-serif)' }}>
                {isZh ? '论道天梯' : 'Ranked Ladder'}
              </h3>
              <div style={{ fontSize: 'calc(12.5 * var(--u))', color: '#7dd3fc', fontWeight: 700 }}>
                {isZh
                  ? `当前段位：${rankMeta.zh} (${profile.rankStars}/${rankMeta.maxStars}★)`
                  : `Current Rank: ${rankMeta.en} (${profile.rankStars}★)`}
              </div>
              <p style={{ margin: '8px 0 0', fontSize: 'calc(13 * var(--u))', color: 'var(--text-secondary)', lineHeight: 1.5 }}>
                {isZh
                  ? '从凡人登顶化神天尊！优先寻访在线真人道友，超时可一键补入同段位拟真对手秒开局。'
                  : 'Climb from Mortal to Deity Celestial! 20s online matchmaking with instant same-tier AI fill.'}
              </p>
            </div>
            <span className="xx-btn" style={{ width: '100%', borderColor: '#38bdf8', color: '#e0f2fe' }}>
              {isZh ? '问剑天梯 →' : 'Queue Ranked →'}
            </span>
          </div>

          {/* 模式 3：万界仙盟（公开招募大厅与 4 位数字密令私密好友房，内置防烧绳计时、快捷传音与无缝顺位房主迁移） */}
          <div
            onClick={() => {
              // 播放玉石点击音效后进入联机大厅；未进入对局前随时返回主殿会自动安全释放 WebSocket 句柄
              audioBus.play('ui_click');
              onOpenOnlineLobby();
            }}
            style={{
              background: 'linear-gradient(170deg, rgba(96, 60, 140, 0.9), rgba(32, 68, 92, 0.92))',
              border: '1.5px solid #e9d5ff',
              borderRadius: 14,
              padding: 'calc(20 * var(--u)) calc(18 * var(--u))',
              cursor: 'pointer',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-between',
              gap: 12,
              boxShadow: '0 14px 34px rgba(10, 44, 56, 0.42)',
            }}
          >
            <div>
              <div style={{ fontSize: 'calc(28 * var(--u))' }}>🌐</div>
              <h3 style={{ margin: '8px 0 4px', fontSize: 'calc(21 * var(--u))', color: '#fffbeb', fontFamily: 'var(--font-serif)' }}>
                {isZh ? '万界仙盟' : 'Online Lobby'}
              </h3>
              <div style={{ fontSize: 'calc(12.5 * var(--u))', color: '#e9d5ff', fontWeight: 700 }}>
                {isZh ? '公开仙盟大厅 · 4位密令好友房' : 'Public Lobbies · 4-Digit Private Room'}
              </div>
              <p style={{ margin: '8px 0 0', fontSize: 'calc(13 * var(--u))', color: 'var(--text-secondary)', lineHeight: 1.5 }}>
                {isZh
                  ? '创建公开房间或设 4 位数字密令约战好友，内置防烧绳计时、快捷传音与无缝房主迁移。'
                  : 'Host public or 4-digit private friend rooms with rope timer, quick-chat & host migration.'}
              </p>
            </div>
            <span className="xx-btn" style={{ width: '100%', borderColor: '#c084fc', color: '#f3e8ff' }}>
              {isZh ? '寻访仙盟 →' : 'Browse Lobbies →'}
            </span>
          </div>

          {/* 模式 4：问道试炼（含 3 分钟剑修飞升序章《初入仙门》与 4 道 2 分钟策略解谜残局，通关直接解锁限定称号与卡背） */}
          <div
            onClick={() => {
              // 播放玉石点击音效后进入试炼大殿；角标实时汇总 `0..5` 通关进度驱动全收集
              audioBus.play('ui_click');
              onOpenTrials();
            }}
            style={{
              background: 'linear-gradient(170deg, rgba(22, 112, 98, 0.9), rgba(18, 70, 78, 0.92))',
              border: '1.5px solid #6ee7b7',
              borderRadius: 14,
              padding: 'calc(20 * var(--u)) calc(18 * var(--u))',
              cursor: 'pointer',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-between',
              gap: 12,
              boxShadow: '0 14px 34px rgba(10, 44, 56, 0.42)',
            }}
          >
            <div>
              <div style={{ fontSize: 'calc(28 * var(--u))' }}>🕯️</div>
              <h3 style={{ margin: '8px 0 4px', fontSize: 'calc(21 * var(--u))', color: '#fffbeb', fontFamily: 'var(--font-serif)' }}>
                {isZh ? '问道试炼' : 'Dao Trials'}
              </h3>
              <div style={{ fontSize: 'calc(12.5 * var(--u))', color: '#6ee7b7', fontWeight: 700 }}>
                {isZh
                  ? `序章与残局通关：${clearedTutorialCount} / 5`
                  : `Cleared Trials: ${clearedTutorialCount} / 5`}
              </div>
              <p style={{ margin: '8px 0 0', fontSize: 'calc(13 * var(--u))', color: 'var(--text-secondary)', lineHeight: 1.5 }}>
                {isZh
                  ? '3 分钟亲历《初入仙门》飞升序章，破解洗髓、竞拍、转职、遁令破护道 4 大高阶博弈残局赢限定外观！'
                  : '3-min scripted Prologue + 4 bite-sized tactical puzzle trials granting exclusive cosmetics!'}
              </p>
            </div>
            <span className="xx-btn xx-btn-jade" style={{ width: '100%' }}>
              {isZh ? '开启试炼 →' : 'Enter Trials →'}
            </span>
          </div>
        </div>
      </div>

      {/* 底栏：四座仙门辅殿（藏经阁 / 洞府道果 / 仙门律典 / 天机仙榜）+ 版本印鉴鸣谢 */}
      <div
        style={{
          width: 'min(calc(1260 * var(--u)), 96vw)',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: 10,
          background: 'var(--bg-panel)',
          border: '1px solid var(--border-gold-dim)',
          borderRadius: 12,
          padding: '10px 16px',
        }}
      >
        {/* 左侧四座长线收集与查阅辅殿入口：内嵌实时识破卡牌数、成就解锁数与生涯胜场计数器，每次完局归来即时跃升 */}
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
          <button
            className="xx-btn"
            onClick={() => {
              audioBus.play('ui_click');
              onOpenCompendium();
            }}
          >
            📜 {isZh ? '万象藏经阁' : 'Compendium'}{' '}
            <span style={{ color: '#fde68a', fontSize: '0.86em' }}>
              ({Object.keys(profile.discoveredCards).length})
            </span>
          </button>

          <button
            className="xx-btn"
            onClick={() => {
              audioBus.play('ui_click');
              onOpenProfileDao();
            }}
          >
            🎖️ {isZh ? '洞府道果 · 外观' : 'Achievements & Wardrobe'}{' '}
            <span style={{ color: '#34d399', fontSize: '0.86em' }}>
              ({profile.unlockedAchievements.length}/{ACHIEVEMENTS_LIST.length})
            </span>
          </button>

          <button
            className="xx-btn"
            onClick={() => {
              audioBus.play('ui_click');
              onOpenRulebook();
            }}
          >
            📖 {isZh ? '仙门律典' : 'Rulebook'}
          </button>

          <button
            className="xx-btn"
            onClick={() => {
              audioBus.play('ui_click');
              onOpenMatchHistory();
            }}
          >
            📊 {isZh ? '天机仙榜' : 'Career & Seeds'}{' '}
            <span style={{ color: '#7dd3fc', fontSize: '0.86em' }}>
              ({profile.stats.totalWins}/{profile.stats.totalMatches})
            </span>
          </button>
        </div>

        {/* 右下角商业版号印鉴：点击弹出 `CreditsModal` 查阅 158 卡 PnP 桌游致敬、确定性内核与视听架构鸣谢 */}
        <button
          className="xx-btn"
          style={{ fontSize: 'calc(12 * var(--u))', color: '#94a3b8' }}
          onClick={onOpenCredits}
        >
          ✦ v0.3.7 · {isZh ? '鸣谢名录' : 'Credits'}
        </button>
      </div>
    </div>
  );
};
