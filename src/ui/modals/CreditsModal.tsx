// 商业化版本印鉴与制作人员鸣谢弹窗（src/ui/modals/CreditsModal.tsx，L6 界面层）。
// 职责：展示《问鼎元婴 v0.3.0》核心设计理念、158 张实体桌游配表致敬、引擎架构栈及独立开发团队鸣谢。
// 界面交互与层级约定：
// - 从「太虚主殿」右下角版本印章（`✦ v0.3.0 · 鸣谢名录`）点击唤出，挂载于顶层 `z-index: 110`；
// - 点击外层深空遮罩（`onClick={onClose}`）或底部【合卷归位】金印均可立即关闭，内部卷轴容器调用 `e.stopPropagation()` 防止阅读点击误关；
// - 内容分四大核心板块记录本作从实体 PnP 桌游配表（158+4 张零废牌）、Mulberry32 确定性防透视内核、千局蒙特卡洛平衡校验到按需 0% GPU 国风视听表现的技术结晶；
// - 全程支持简体中文（`zh-CN`）与英文（`en-US`）即时双语切换，匹配 Steam 全球发行信息规范；
// - 商业化完整版（v0.3.0）里程碑印记：
//   1. 玩法层：融合独立四宗门 1 步双向山门、宗门遁令突围、暗藏纳戒心理博弈、3-5-4 不规则万宝坊市、外圈每轮动态奇遇灵草、破财断护道与前人余韵/道首悬赏追赶机制；
//   2. 系统层：完备承载太虚主殿、择道备战室、渐进式序章与四大残局试炼、万象藏经阁、洞府 24 成就纯外观衣橱、论道天梯与 4 位密令好友房；
//   3. 品质层：通过千局蒙特卡洛仿真零死锁校验（六大流派胜率全部落于健康竞争区间）及全分辨率无边框全屏高可读性质检；
// - 视觉与动效轻量化说明：
//   1. 本弹窗复用全局 `.xx-modal-backdrop` 与 `.xx-modal-scroll` 宣纸鎏金容器，所有字号绑定 `calc(X * var(--u))` 等比缩放单位，在 1080p ~ 4K 屏幕均居中端正；
//   2. 四个致敬分区分别采用帝王金（`#facc15`）、太白青（`#38bdf8`）、神农翠（`#34d399`）与紫霄紫（`#c084fc`）点亮小标题，呼应修仙四象色彩体系；
//   3. 无任何常驻动画定时器或外部大图请求，打开与合卷均为瞬时零内存抖动操作。

import React from 'react';
import type { LocaleCode } from '../../shared/types';

export interface CreditsModalProps {
  locale: LocaleCode;
  onClose: () => void;
}

export const CreditsModal: React.FC<CreditsModalProps> = ({ locale, onClose }) => {
  const isZh = locale === 'zh-CN';

  return (
    <div className="xx-modal-backdrop" style={{ zIndex: 110 }} onClick={onClose}>
      {/* 内层宣纸卷轴容器：阻止冒泡防止点击正文误关闭弹窗，宽度按视口自适应限制在 `620 * --u` 以内 */}
      <div
        className="xx-modal-scroll"
        style={{ width: 'min(calc(620 * var(--u)), 92vw)', textAlign: 'center' }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* 顶部鎏金版本抬头与东方仙侠桌游核心定位副标题 */}
        <div>
          <div style={{ fontSize: 'calc(12.5 * var(--u))', color: '#facc15', letterSpacing: 2 }}>
            FIRST STEP TO IMMORTALITY · STEAM COMMERCIAL EDITION
          </div>
          <h2 style={{ margin: '6px 0 4px', color: '#fffbeb', fontFamily: 'var(--font-serif)' }}>
            {isZh ? '《修仙第一步》v0.3.8 · 鸣谢名录' : 'First Step to Immortality v0.3.8 · Credits'}
          </h2>
          <div style={{ fontSize: 'calc(13 * var(--u))', color: 'var(--text-secondary)' }}>
            {isZh
              ? '东方仙侠星盘跑团 × 暗藏法宝牌库构筑 × 杀人夺宝博弈桌游'
              : 'Xianxia Star-Compass × Concealed-Treasure Deck-Building Board Game'}
          </div>
        </div>

        {/* 四象主题色技术与设计致敬名录（世界观原案 / 确定性内核与蒙特卡洛 AI / 音画技术栈 / 试玩道友致谢） */}
        <div
          style={{
            background: 'rgba(16, 62, 76,0.8)',
            border: '1px solid rgba(201,164,92,0.32)',
            borderRadius: 10,
            padding: '14px 18px',
            display: 'flex',
            flexDirection: 'column',
            gap: 12,
            textAlign: 'left',
            fontSize: 'calc(13.5 * var(--u))',
            lineHeight: 1.6,
          }}
        >
          <div>
            <strong style={{ color: '#facc15' }}>
              ✦ {isZh ? '桌游规则与世界观原案' : 'Original Game Design & Worldbuilding'}
            </strong>
            <div style={{ color: 'var(--text-secondary)' }}>
              {isZh
                ? '16 格周天星宿内外双环 · 七大境二十一阶厚积薄发连破 · 六大修仙流派双分支 · 158 张零废牌实体配表体系'
                : '16-Node Dual-Ring Star Board · 7-Realm 21-Stage Burst Breakthrough · 6 Lineages Dual-Branch · 158-Card System'}
            </div>
          </div>

          <div>
            <strong style={{ color: '#38bdf8' }}>
              ✦ {isZh ? '确定性权威引擎与 AI 博弈矩阵' : 'Deterministic Engine & Monte Carlo AI'}
            </strong>
            <div style={{ color: 'var(--text-secondary)' }}>
              {isZh
                ? 'Mulberry32 种子回放纯函数内核 · 视角反作弊裁剪（暗藏纳戒零剧透）· 千局蒙特卡洛零死锁平衡验证'
                : 'Mulberry32 Pure Reducer · Anti-Cheat View Projection · 1,000-Match Monte Carlo Verified'}
            </div>
          </div>

          <div>
            <strong style={{ color: '#34d399' }}>
              ✦ {isZh ? '音画表现与技术底座' : 'Audiovisual & Technical Stack'}
            </strong>
            <div style={{ color: 'var(--text-secondary)' }}>
              {isZh
                ? 'PixiJS v8 按需休眠星盘渲染 · GSAP 剑虹雷劫对象池粒子 · Web Audio 五声音阶古琴洞箫合成器 · Electron + Steamworks 云端同步'
                : 'PixiJS v8 On-Demand Renderer · GSAP Pooled VFX · Web Audio Pentatonic Synth · Electron + Steamworks'}
            </div>
          </div>

          <div>
            <strong style={{ color: '#c084fc' }}>
              ✦ {isZh ? '特别致谢' : 'Special Thanks'}
            </strong>
            <div style={{ color: 'var(--text-secondary)' }}>
              {isZh
                ? '感谢每一位参与试玩调优、提出宝贵玩法博弈建议的修仙桌游道友！愿诸君迈好修仙第一步，踏破问鼎大道飞升！'
                : 'Heartfelt thanks to every playtester and tabletop cultivator! May your First Step lead to Grand Ascension!'}
            </div>
          </div>
        </div>

        {/* 底部合卷归位确认操作区 */}
        <div style={{ display: 'flex', justifyContent: 'center' }}>
          <button className="xx-btn xx-btn-gold" onClick={onClose}>
            {isZh ? '合卷归位' : 'Close'}
          </button>
        </div>
      </div>
    </div>
  );
};
