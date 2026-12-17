// 《洞府道果》24 项荣誉成就与纯外观换装衣橱大屏（src/ui/screens/ProfileDaoScreen.tsx，L6 界面层）。
// 设计铁律：
// 1. 所有解锁项 100% 为纯视觉荣誉外观（道号称号、卡背纹样、头像框、棋盘底座光环），零数值属性加成，捍卫竞技公平；
// 2. 支持现场修改修士道号并实时预览穿戴效果，同步持久化至本地双轨存档与 Steam Cloud。
//
// 洞府衣橱四维个性化装扮与实战投影映射关系说明：
// 1. 修士尊号（`daoName`，最长 14 字符）：
//    - 点击【铭刻道号】后立即更新全局生涯档案；此后在单机秘境、论道天梯与万界仙盟中：
//      ①「太虚主殿」左上角铭牌显示完整道号；
//      ② 牌桌顶栏 `<TopSeatsBar />` 头像圆章与 `<PixiStarBoard />` 星盘移动棋子自动提取道号前 1~2 字短名（如改名“青莲剑仙”则棋子印“青莲”），彻底告别千篇一律的流派代称！
// 2. 四大纯外观槽位解锁与渲染落点：
//    - 🏷️ 荣誉称号（`COSMETIC_TITLES`）：如通关序章赠【初问大道】、全流派夺冠赠【六脉天尊】、劫数三阶赠【逆天劫主】，实时佩戴于主殿左上角修士铭牌；
//    - 🎴 典籍卡背（`COSMETIC_CARD_BACKS`）：包含太虚玄墨、青锋剑韵、丹霞翠玉、紫霄雷纹、百炼玄金、大道留白 6 套水墨鎏金渐变主题，同步展示于择道备战室牌组预览；
//    - 🖼️ 席位头像框（`COSMETIC_AVATAR_FRAMES`）：包含古木素框、温润青玉、周天星辰、九霄雷环、论道仙环、六脉帝金 6 套发光边环，在主殿铭牌与牌桌顶栏本人席位同步闪耀；
//    - ✨ 星盘棋子光环底座（`COSMETIC_TOKEN_AURAS`）：包含素雅本色、金丹瑞气、杀伐血煞、幽冥魔焰、清虚仙莲 5 套色环，在 WebGL 与 Canvas 2D 星盘上同步环绕本人棋子！
// 3. 二十四道果成就矩阵（`ACHIEVEMENTS_LIST`）：
//    - 已达成项以暖金边框高亮置亮（`🏆 已达成`），未达成项以半透明暗框清晰列出解锁条件（`🔒 未达成`，绝不做让人猜谜的隐藏黑盒条件），方便成就党按图索骥收集全套仙装。
// 4. 衣橱实时换装与防越权穿戴契约：
//    - 每一项称号、卡背、头像框与棋子光环按钮在渲染时均通过 `profile.unlockedTitles / unlockedCardBacks / unlockedAvatarFrames / unlockedTokenAuras` 校验解锁态；
//    - 未解锁外观自动置 `disabled={!unlocked}` 并前置 `🔒` 锁标，点击无效；已解锁且正穿戴中的外观前置 `✓` 并高亮 `2.5px` 金色选中框；
//    - 点击任意已解锁外观时立即调用 `updateProfileCosmeticsOrName` 落盘，并通过 `subscribeProfile` 观察者链同步刷新太虚主殿左上铭牌，零页面闪烁。
// 5. 道号输入清洗与长度边界防护（`handleSaveName`）：
//    - 输入框设 `maxLength={14}` 并在底层 `updateProfileCosmeticsOrName` 二次执行 `.trim().slice(0, 14)`：
//      若玩家全删空点保存则直接忽略不覆盖原名，避免产生空字符串道号导致星盘圆形棋子变成无字黑圆；
//      14 字符上限同时兼顾长英文昵称（如 `ImmortalSword`）与四字霸气中文尊号（如 `青莲剑仙`）。
// 6. 双页签（道号与外观穿戴 vs 二十四道果）空间复用设计：
//    - 将高频换装衣橱与 24 项成就长网格分置在两个顶栏页签下，固定在 `90vh` 仙门画卷容器内滚动，
//      使衣橱页无需长距离滚屏即可在同一视口内一眼看全【尊号】【荣誉称号】【卡背纹样】【席位头像框】【棋盘棋子光环】全套五项个性化配置。
// 7. Steam 平台成就双向联动说明：
//    - 本界面展示的 24 项洞府道果成就 ID（如 `ACH_PROLOGUE_CLEAR`、`ACH_ALL_SIX_LINEAGES`、`ACH_TRIBULATION_TIER_3`）与 `electron/steam-bridge.ts` 严格同名映射，
//      离线单机游玩时先在本地洞府点亮并发放外观，下次登录 Steam 客户端同步云档时无缝保持一致。
// 8. 四大外观字典与成就奖励一对一溯源对照（供美术扩充新赛季装扮时核对）：
//    - 称号组：`title_initiate`（序章通关）、`title_tactician`（四试炼全通）、`title_zhuji`（首破筑基）、`title_yuanying`（大道飞升）、
//      `title_overlord`（唯我独尊）、`title_jian`（剑修夺魁）、`title_ti`（体修夺魁）、`title_sixpaths`（六脉全通）、`title_marauder`（单局三夺宝）、
//      `title_swift`（13轮速通）、`title_defier`（通关劫数三阶）；
//    - 卡背组：`back_qingfeng`（序章通关）、`back_danxia`（丹修夺魁）、`back_zixiao`（阵修夺魁）、`back_xuanjin`（器修夺魁）、`back_ink`（极简牌组或30卡图鉴）；
//    - 头像框组：`frame_jade`（四试炼全通）、`frame_starlight`（首破结丹）、`frame_thunder`（裸装渡劫）、`frame_celestial`（天梯筑基）、`frame_emperor`（六脉全通）；
//    - 棋子光环组：`aura_gold`（富甲仙门10石完局）、`aura_crimson`（首次夺宝获胜）、`aura_abyss`（魔修夺魁）、`aura_jade`（宗门遁令脱身或宗师难度通关）。
// 9. 交互反馈与无障碍细节：
//    - 每次铭刻新道号播放 `coin_gain` 金石落印音效，每次切换穿戴装扮播放清脆 `ui_click` 玉石声；
//    - 所有卡背按钮直接将 `meta.gradient` 与 `meta.border` 渲染在按钮实体表面，所见即所得无需额外二级预览框；
//    - 棋子光环按钮前置对应色值的发光圆点 `●`，直观呈现进入牌桌后环绕本机棋子的底座色彩。

import React, { useState } from 'react';
import {
  ACHIEVEMENTS_LIST,
  COSMETIC_AVATAR_FRAMES,
  COSMETIC_CARD_BACKS,
  COSMETIC_TITLES,
  COSMETIC_TOKEN_AURAS,
  getProfileSync,
  updateProfileCosmeticsOrName,
} from '../../data/profile-store';
import { audioBus } from '../../presentation/audio/audio-bus';
import type { LocaleCode } from '../../shared/types';

export interface ProfileDaoScreenProps {
  locale: LocaleCode;
  onBack: () => void;
}

export const ProfileDaoScreen: React.FC<ProfileDaoScreenProps> = ({ locale, onBack }) => {
  const isZh = locale === 'zh-CN';
  // 读取双轨生涯档案本地快照，任何改名或外观穿戴操作均通过 `updateProfileCosmeticsOrName` 实时写回本地与 Steam Cloud
  const [profile, setProfile] = useState(() => getProfileSync());
  // 修士道号输入框受控草稿（最长 14 字符；保存后棋盘棋子自动取前 2 字短名展示，如“青莲剑仙” -> “青莲”）
  const [nameDraft, setNameDraft] = useState(profile.daoName);
  // 顶栏双页签切换状态：`wardrobe`（道号与四类纯视觉外观衣橱） / `achievements`（24 项洞府道果成就墙）
  const [activeTab, setActiveTab] = useState<'wardrobe' | 'achievements'>('wardrobe');

  // 校验并持久化新道号：过滤全空格无效输入，播放灵石清脆落袋音效并同步更新主殿左上角铭牌
  const handleSaveName = () => {
    if (!nameDraft.trim()) return;
    audioBus.play('coin_gain');
    setProfile(updateProfileCosmeticsOrName({ daoName: nameDraft }));
  };

  return (
    <div className="xx-menu-screen">
      <div
        className="xx-menu-box"
        style={{
          width: 'min(calc(1160 * var(--u)), 96vw)',
          height: '90vh',
          display: 'flex',
          flexDirection: 'column',
          gap: 14,
        }}
      >
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: 10,
            borderBottom: '1px solid rgba(201,164,92,0.34)',
            paddingBottom: 10,
          }}
        >
          <div>
            <h2 style={{ margin: 0, color: '#facc15', fontFamily: 'var(--font-serif)' }}>
              🎖️ {isZh ? '洞府道果 · 荣誉外观与二十四成就' : 'Dao Cave · Cosmetics & 24 Achievements'}
            </h2>
            <div style={{ fontSize: 'calc(12.5 * var(--u))', color: 'var(--text-secondary)', marginTop: 2 }}>
              {isZh
                ? `已结道果：${profile.unlockedAchievements.length} / ${ACHIEVEMENTS_LIST.length}（纯视觉荣誉装扮，零局内数值加成）`
                : `Achievements Unlocked: ${profile.unlockedAchievements.length} / ${ACHIEVEMENTS_LIST.length} (100% Pure Cosmetics)`}
            </div>
          </div>

          <div style={{ display: 'flex', gap: 8 }}>
            <button
              className={`xx-btn ${activeTab === 'wardrobe' ? 'xx-btn-gold' : ''}`}
              onClick={() => setActiveTab('wardrobe')}
            >
              👘 {isZh ? '道号与外观穿戴' : 'Dao Name & Wardrobe'}
            </button>
            <button
              className={`xx-btn ${activeTab === 'achievements' ? 'xx-btn-gold' : ''}`}
              onClick={() => setActiveTab('achievements')}
            >
              🏆 {isZh ? `二十四道果 (${profile.unlockedAchievements.length}/24)` : '24 Achievements'}
            </button>
            <button className="xx-btn" onClick={onBack}>
              ← {isZh ? '返回主殿' : 'Back'}
            </button>
          </div>
        </div>

        {/* 页签切换导航区：在外观穿戴衣橱与 24 项成就解锁条件名录之间无刷新切换 */}
        {activeTab === 'wardrobe' ? (
          <div style={{ flex: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 14 }}>
            {/* 道号改名栏：修改后立即作用于单机、论道天梯与万界仙盟的棋盘棋子名牌及顶栏席位显示 */}
            <div
              style={{
                background: 'rgba(16, 62, 76, 0.84)',
                border: '1px solid rgba(201,164,92,0.32)',
                borderRadius: 10,
                padding: '12px 16px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                flexWrap: 'wrap',
                gap: 10,
              }}
            >
              <div>
                <strong style={{ color: '#fde68a' }}>
                  ✍️ {isZh ? '修士尊号（星盘棋子与席位将直接显示你的道号短名）' : 'Cultivator Dao Name'}
                </strong>
              </div>
              <div style={{ display: 'flex', gap: 8 }}>
                <input
                  type="text"
                  maxLength={14}
                  value={nameDraft}
                  onChange={(e) => setNameDraft(e.target.value)}
                  style={{
                    padding: '6px 12px',
                    borderRadius: 7,
                    border: '1px solid rgba(201,164,92,0.5)',
                    background: '#134656',
                    color: '#fffbeb',
                    fontWeight: 700,
                  }}
                />
                <button className="xx-btn xx-btn-gold" onClick={handleSaveName}>
                  {isZh ? '铭刻道号' : 'Save Name'}
                </button>
              </div>
            </div>

            {/* 1. 称号穿戴区：未解锁项带 `🔒` 置灰禁点，已装备项带 `✓` 金框高亮，零局内战力数值倾斜 */}
            <div className="xx-panel-card">
              <div className="xx-panel-header">
                <span>🏷️ {isZh ? '荣誉称号' : 'Titles'}</span>
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                {Object.entries(COSMETIC_TITLES).map(([id, meta]) => {
                  const unlocked = profile.unlockedTitles.includes(id);
                  const equipped = profile.equippedCosmetics.titleId === id;
                  return (
                    <button
                      key={id}
                      className={`xx-btn ${equipped ? 'xx-btn-gold' : ''}`}
                      disabled={!unlocked}
                      onClick={() => {
                        audioBus.play('ui_click');
                        setProfile(updateProfileCosmeticsOrName({ titleId: id }));
                      }}
                    >
                      {unlocked ? (equipped ? '✓ ' : '') : '🔒 '}
                      <span style={{ color: meta.color }}>【{isZh ? meta.zh : meta.en}】</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 2. 卡背纹样穿戴区：实时作用于备战室预览、牌堆抽牌背面及对手暗藏纳戒牌背视觉 */}
            <div className="xx-panel-card">
              <div className="xx-panel-header">
                <span>🎴 {isZh ? '典籍卡背纹样' : 'Card Backs'}</span>
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
                {Object.entries(COSMETIC_CARD_BACKS).map(([id, meta]) => {
                  const unlocked = profile.unlockedCardBacks.includes(id);
                  const equipped = profile.equippedCosmetics.cardBackId === id;
                  return (
                    <button
                      key={id}
                      className="xx-btn"
                      disabled={!unlocked}
                      style={{
                        background: meta.gradient,
                        borderColor: equipped ? '#facc15' : meta.border,
                        borderWidth: equipped ? 2.5 : 1.5,
                        padding: '12px 18px',
                      }}
                      onClick={() => {
                        audioBus.play('ui_click');
                        setProfile(updateProfileCosmeticsOrName({ cardBackId: id }));
                      }}
                    >
                      {unlocked ? (equipped ? '✓ ' : '') : '🔒 '}
                      {isZh ? meta.zh : meta.en}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 3. 席位头像框与 4. 星盘棋子光环底座双栏并排衣橱（穿戴后同步作用于主殿铭牌、牌桌顶栏与 Pixi 星盘本机棋子） */}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              <div className="xx-panel-card">
                <div className="xx-panel-header">
                  <span>🖼️ {isZh ? '席位头像框' : 'Avatar Frames'}</span>
                </div>
                {/* 遍历全部席位头像框配置：比对 `unlockedAvatarFrames` 控制解锁锁头，比对 `equippedCosmetics.avatarFrameId` 高亮当前穿戴项 */}
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                  {Object.entries(COSMETIC_AVATAR_FRAMES).map(([id, meta]) => {
                    const unlocked = profile.unlockedAvatarFrames.includes(id);
                    const equipped = profile.equippedCosmetics.avatarFrameId === id;
                    return (
                      <button
                        key={id}
                        className={`xx-btn ${equipped ? 'xx-btn-gold' : ''}`}
                        disabled={!unlocked}
                        style={{ borderColor: meta.border }}
                        onClick={() => {
                          audioBus.play('ui_click');
                          setProfile(updateProfileCosmeticsOrName({ avatarFrameId: id }));
                        }}
                      >
                        {unlocked ? (equipped ? '✓ ' : '') : '🔒 '}
                        {isZh ? meta.zh : meta.en}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="xx-panel-card">
                <div className="xx-panel-header">
                  <span>✨ {isZh ? '星盘棋子光环底座' : 'Board Token Auras'}</span>
                </div>
                {/* 遍历全部星盘棋子光环底座：实时展示光环主题色圆点，解锁并穿戴后在 WebGL 星盘棋子外围绘制对应色彩呼吸光圈 */}
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                  {Object.entries(COSMETIC_TOKEN_AURAS).map(([id, meta]) => {
                    const unlocked = profile.unlockedTokenAuras.includes(id);
                    const equipped = profile.equippedCosmetics.tokenAuraId === id;
                    return (
                      <button
                        key={id}
                        className={`xx-btn ${equipped ? 'xx-btn-gold' : ''}`}
                        disabled={!unlocked}
                        style={{ borderColor: meta.css }}
                        onClick={() => {
                          audioBus.play('ui_click');
                          setProfile(updateProfileCosmeticsOrName({ tokenAuraId: id }));
                        }}
                      >
                        {unlocked ? (equipped ? '✓ ' : '') : '🔒 '}
                        <span style={{ color: meta.css }}>●</span> {isZh ? meta.zh : meta.en}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        ) : (
          /* 24 项洞府道果成就矩阵 */
          <div
            style={{
              flex: 1,
              overflowY: 'auto',
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(310px, 1fr))',
              gap: 10,
            }}
          >
            {ACHIEVEMENTS_LIST.map((ach) => {
              const unlocked = profile.unlockedAchievements.includes(ach.id);
              return (
                <div
                  key={ach.id}
                  style={{
                    background: unlocked
                      ? 'linear-gradient(165deg, rgba(46, 35, 14, 0.72), rgba(16, 62, 76, 0.9))'
                      : 'rgba(16, 62, 76, 0.65)',
                    border: `1.5px solid ${unlocked ? '#facc15' : 'rgba(148,163,184,0.22)'}`,
                    borderRadius: 10,
                    padding: '11px 14px',
                    opacity: unlocked ? 1 : 0.76,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 4,
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <strong style={{ color: unlocked ? '#fef08a' : '#e2e8f0' }}>
                      {unlocked ? '🏆 ' : '🔒 '}
                      {isZh ? ach.nameZh : ach.nameEn}
                    </strong>
                    <span style={{ fontSize: '0.8em', color: unlocked ? '#34d399' : '#94a3b8' }}>
                      {unlocked ? (isZh ? '已达成' : 'Unlocked') : isZh ? '未达成' : 'Locked'}
                    </span>
                  </div>
                  <div style={{ fontSize: '0.88em', color: '#cbd5e1', lineHeight: 1.4 }}>
                    {isZh ? ach.descZh : ach.descEn}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
