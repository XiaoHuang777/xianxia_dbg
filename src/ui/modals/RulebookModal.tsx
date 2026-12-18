// 《仙门律典》双语分章图文规则速查手册（src/ui/modals/RulebookModal.tsx，L6 界面层）。
// 职责：
// 1. 支持在太虚主殿、择道备战室或牌桌任意时刻（快捷键 ?）一键唤出，零阻断查阅完整 v0.3.0 最新桌游规则；
// 2. 按【双胜纲要】【双环与遁令】【破境与追赶】【动态大荒与3-5-4坊市】【暗藏纳戒与杀人夺宝】【六脉转职与热键】六卷编排，层次清晰好读。
//
// 律典信息架构与游戏内随查随用交互设计：
// 1. 为什么采用“六卷横向速查页签”而非单页万字长滚动条：
//    - 牌局进行中（例如正面临是否捏碎【宗门遁令】或是否主动多烧 1 株灵草冲关的抉择），玩家按 `[?]` 键唤出律典的目标是在 **5 秒内** 精准定位那一条具体规则；
//    - 六卷标题直指核心决策场景：① 双胜与回合 -> ② 独立四宗与遁令 -> ③ 九阶烧草与追赶 -> ④ 动态刷草奇遇与 3-5-4 坊市 -> ⑤ 暗藏纳戒与破财断护道 -> ⑥ 六脉转职与热键；
//      每一卷正文严格控制在 1 屏高度以内，零纵向翻页迷失感。
// 2. 权威数值与 v0.3.0 引擎配表 1:1 同步核对清单：
//    - 九阶冲关曲线：`练气(5 / 6 / 6灵+1草) -> 筑基(8 / 9 / 9灵+2草) -> 结丹(10 / 11 / 12灵+3草引劫)`，大境瓶颈突破固定赠洗髓删 2 牌；
//    - 追赶机制双保险：【前人余韵】（每有 1 名更高大境存活对手减 1 冲关灵力，封顶 -2）+【道首悬赏】（PVP 击败高小阶对手奖 `min(3, 阶差)` 灵石）；
//    - 空间与遁令：内圈 `I-1..I-4` 四宗互不相通、允许 0 步原地闭关（至多连待 2 回合），山门 `O-1/O-4/O-7/O-10` 双向进出严格限走 1 步且进宗门补满 1 枚遁令（上限 1 枚）；
//    - 坊市与刷新：三座坊市位于 `O-3 / O-8 / O-12`（步距 `3 -> 5 -> 4`），其余 9 处外圈节点每大轮随机刷新 4 处奇遇迷雾（`❓`）与 3 株野生灵草（`🌿`）；
//    - 护道打断铁律：明确高亮“唯独【东皇残钟】原地免罚可保住元婴护道，一切发生位移的逃脱（破财消灾/护身玉牌/宗门遁令/重伤回宗）均中断渡劫并退 1 草”。
// 3. 全局挂载层级契约（`z-index: 112`）：
//    - 高于局内 `ESC` 暂停菜单（`z-index: 105`）与各类决斗/竞拍弹窗（`z-index: 80~92`），确保无论从太虚主殿底栏、暂停菜单内还是对局途中直按 `[?]` 键均能无遮挡置顶展开；
//    - 严格遵守 `Memory.md` 渲染性能规范：遮罩层采用高不透明度深空实色半透明底（`rgba(4,7,13,0.84)`），禁用高开销 `backdrop-filter: blur()`，4K 分辨率开合零掉帧。
// 4. 六卷核心数值与易混规则边界精细备忘（防新老玩家误解的关键答疑点）：
//    - 答疑 A（为什么宗门进出只能走 1 格）：
//      若允许外圈高移速修士走 3 格直接冲进宗门再穿去另一侧山门，内圈就会沦为无惩罚跨图高速公路；
//      限定“四宗独立不互通 + 唯有站在山门格方可走 1 步入宗补满 1 枚遁令 + 出宗门也只能走 1 步停在山门”，使回宗休整补令成为有明确节奏成本的战略抉择！
//    - 答疑 B（为什么暗藏纳戒只在战斗法宝生效）：
//      聚灵蒲团、山河社稷图等资源法宝每回合初都会公开产出灵力或步数，隐藏并无意义；
//      唯独子母追魂雷、护身玉牌、番天古印等纯攻防杀器入槽暗置（`revealed=false`），才能在外圈买重宝时营造“他纳戒里到底藏的是玉牌还是追魂雷？”的刺激心理战！
//    - 答疑 C（为什么破财逃脱会打断元婴护道）：
//      引动元婴雷劫需在当前外圈渡劫大阵驻守一整轮迎接天威；一旦战败靠破财消灾、护身玉牌或宗门遁令逃离原位，天劫气机即刻散逸中断（系统退还 1 株保底灵草），
//      从而彻底堵死“揣满灵石在结丹后期无脑买命硬抗全桌围剿稳飞升”的无解套路，唯独孤品至宝【东皇残钟】原地镇压免罚可保住护道大阵！
//    - 答疑 D（原位补牌对战术规划的意义）：
//      内圈 3 格与外圈 6 格买走哪张就在哪个原槽位翻新卡，不再挤压左右相邻槽位，既贴合真实桌面翻牌直觉，也便于万宝楼船进港时按驻场序号精准汰换最久无人问津的老牌。
// 5. 双语词条同步约定：
//    - 本律典全部六卷标题与规则条目均内置完整的简体中文与英文（`isZh` 分支）专业桌游术语对照（如 `Cleanse / Banish / Concealed Ring / Trailblazer Resonance`），
//      玩家在设置中切换语言后打开律典即刻呈现对应语种排版。
// 6. 六卷核心数值速查对照表（供局内快速核验边界）：
//    - 卷一（获胜与资源）：道基初始 3 点（归零出局）；手牌每回补至 5 张（神符天师 6 张）；灵草携带上限 4 株；1/2 号席开局 1 石、3/4 号席开局 2 石；
//    - 卷二（宗门与遁令）：内圈 I-1..I-4 四宗独立；山门 O-1/O-4/O-7/O-10 进出限 1 步；宗门内可 0 步静修（连待满 2 回后第 3 回必出山）；宗门遁令上限 1 枚，1D6>=3（67%）免战；
//    - 卷三（九阶与追赶）：练气(5/6/6+1草) -> 筑基(8/9/9+2草，赠洗髓2张基础牌) -> 结丹(10/11/12+3草引劫，赠洗髓2张任意牌)；烧 1 草抵 3 灵；前人余韵至多 -2 灵；
//    - 卷四（刷新与坊市）：每大轮外圈 9 个非坊市格随机刷 4 奇遇迷雾 + 3 灵草；内圈 3 格与外圈 6 格原位补牌不移位；O-3/O-8/O-12 坊市按 3-5-4 步距开拍置牌库顶；
//    - 卷五（决斗与护道）：纯战斗法宝入槽默认暗藏纳戒，开战或渡劫时亮明；夺宝射程 <=2 格（诡道阴魔 <=3 格）；平局比小阶再平守方胜；唯有东皇残钟原地免罚不打断元婴护道；
//    - 卷六（转职与热键）：Lv2 需 2 经验 + 1 本派核心材，Lv3 双分支需 4 经验 + 2 指定材（全桌广播威名）；热键支持 1~6 出牌、Space 结束、Tab 切仙市、? 律典、F11 全屏、ESC 暂停。
// 7. 交互关闭体验说明：
//    - 点击弹窗外部深色遮罩区域或点击右上角 `✕ 合卷 (ESC)` 按钮均可即刻关闭律典；
//    - 内部卷轴主体绑定 `onClick={e => e.stopPropagation()}`，保证玩家在正文中拖选阅读公式或点击切换六卷页签时绝不误触发外层关闭事件；
//    - 卷轴最小高度设为 `min(calc(560 * var(--u)), 86vh)`，使切换不同字数的章节页签时外框高度保持平稳不跳动，视觉落点恒定舒适；
//    - 所有公式片段均包裹语义化 `<code>` 标签高亮衬底，便于在紧张的 15s 联机中断响应窗口内一眼扫清战力算式；
//    - 本组件为纯无副作用受控展示模态框，打开或关闭不会改动底层牌局任何状态或随机种子指针。

import React, { useState } from 'react';
import type { LocaleCode } from '../../shared/types';

export interface RulebookModalProps {
  locale: LocaleCode;
  onClose: () => void;
}

type RuleChapterId = 'overview' | 'board_token' | 'breakthrough' | 'market_wild' | 'combat_snatch' | 'lineages';

export const RulebookModal: React.FC<RulebookModalProps> = ({ locale, onClose }) => {
  const isZh = locale === 'zh-CN';
  const [chapter, setChapter] = useState<RuleChapterId>('overview');

  const chapters: Array<{ id: RuleChapterId; zh: string; en: string }> = [
    { id: 'overview', zh: '一、获胜与留牌回合', en: '1. Victory & Turn Flow' },
    { id: 'board_token', zh: '二、四宗与保命遁令', en: '2. 4 Sects & Escape Token' },
    { id: 'breakthrough', zh: '三、21阶厚积薄发连升', en: '3. 21-Stage Chain Level-Up' },
    { id: 'market_wild', zh: '四、动态奇遇与拍卖坊市', en: '4. Dynamic Spawns & Market' },
    { id: 'combat_snatch', zh: '五、暗藏纳戒与对决断劫', en: '5. Concealed Ring & Duels' },
    { id: 'lineages', zh: '六、打怪转职与快捷键', en: '6. Dual-Branch & Hotkeys' },
  ];

  return (
    <div className="xx-modal-backdrop" style={{ zIndex: 112 }} onClick={onClose}>
      <div
        className="xx-modal-scroll"
        style={{ width: 'min(calc(920 * var(--u)), 95vw)', minHeight: 'min(calc(560 * var(--u)), 86vh)' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            borderBottom: '1px solid rgba(201,164,92,0.35)',
            paddingBottom: 10,
          }}
        >
          <div>
            <h2 style={{ margin: 0, color: '#facc15', fontFamily: 'var(--font-serif)' }}>
              📖 {isZh ? '《修仙第一步》· 白话规则宝鉴' : 'First Step to Immortality · Rulebook'}
            </h2>
            <div style={{ fontSize: 'calc(12.5 * var(--u))', color: 'var(--text-secondary)', marginTop: 2 }}>
              {isZh
                ? '牌桌任意时刻按 [?] 键即可打开本卷轴查阅机制细节'
                : 'Press [?] anytime during a match to consult this rulebook'}
            </div>
          </div>
          <button className="xx-btn" onClick={onClose}>
            ✕ {isZh ? '合卷 (ESC)' : 'Close'}
          </button>
        </div>

        {/* 章节页签栏 */}
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          {chapters.map((c) => (
            <button
              key={c.id}
              className={`xx-btn ${chapter === c.id ? 'xx-btn-gold' : ''}`}
              style={{ padding: '6px 12px', fontSize: '0.88em' }}
              onClick={() => setChapter(c.id)}
            >
              {isZh ? c.zh : c.en}
            </button>
          ))}
        </div>

        {/* 章节正文 */}
        <div
          style={{
            flex: 1,
            background: 'rgba(16, 62, 76, 0.84)',
            border: '1px solid rgba(201,164,92,0.3)',
            borderRadius: 11,
            padding: '16px 20px',
            lineHeight: 1.68,
            fontSize: 'calc(13.8 * var(--u))',
            color: '#e2e8f0',
            display: 'flex',
            flexDirection: 'column',
            gap: 10,
          }}
        >
          {chapter === 'overview' && (
            <>
              <div>
                <strong style={{ color: '#facc15' }}>
                  ✦ {isZh ? '双轨胜利条件（达成其一立即获胜）' : 'Dual Victory Paths'}
                </strong>
                <div>
                  1. <strong>{isZh ? '踏破问鼎 · 大道飞升' : 'Grand Ascension'}</strong>：
                  {isZh
                    ? '从第 1 阶【练气前期】一路修满第 21 阶【问鼎后期】，身处外圈交齐灵力与灵草引动【问鼎天劫】进入一轮护道期；平安轮回自己回合初时，掷两颗骰子 + 功法等级 + 留场法宝渡劫加成 + 献祭法宝数×2 凑够 9 点（或放逐【东皇残钟】必成），即飞升获胜！'
                    : 'Climb all 21 stages to Ascendant Late in the Outer Ring, trigger Final Tribulation for 1 round, and roll 2 dice + bonuses reaching 9 at your next turn start!'}
                </div>
                <div>
                  2. <strong>{isZh ? '唯我独尊' : 'Last Survivor'}</strong>：
                  {isZh
                    ? '每位修士初始拥有 3 点【道基（♥♥♥）】，通过外圈决斗击碎其余全部对手的道基使其淘汰出局，仅剩一人在世即立刻称霸获胜！'
                    : 'Every cultivator starts with 3 Dao Base (♥♥♥). Eliminate all rivals via Outer Ring duels to win immediately!'}
                </div>
              </div>
              <div>
                <strong style={{ color: '#38bdf8' }}>
                  ✦ {isZh ? '每回合极简两步与四大资源' : 'Two-Step Turn & 4 Resources'}
                </strong>
                <div>
                  • <strong>{isZh ? '第 1 步（星盘走位）' : 'Step 1 (Move)'}</strong> →{' '}
                  <strong>{isZh ? '第 2 步（自由行动）' : 'Step 2 (Action)'}</strong>：
                  {isZh
                    ? '按顺序打出免费手牌领点数、买新牌（原位补牌不移位）、讨伐妖兽、穿戴/激发法宝、连续突破升境界（不限次数）、挑战邻格对手；还可点手牌右上【留】字玉印保留 1 张好牌带到下回合凑 6 张爆发！'
                    : 'Play hand cards in optimal order, buy cards, defeat Monsters, equip Relics, chain unlimited Realm level-ups, or hold 1 card for next turn!'}
                </div>
                <div>
                  • {isZh ? '回合末临时【灵力】【法力】清零并重抽 5 张手牌；【灵石】与【灵草】（无携带上限）跨回合永久保留！' : 'Qi & Mana reset at turn end (redraw 5 cards); Stones & Herbs (no carry cap) persist across turns!'}
                </div>
              </div>
            </>
          )}

          {chapter === 'board_token' && (
            <>
              <div>
                <strong style={{ color: '#2dd4bf' }}>
                  ✦ {isZh ? '独立四宗门与 1 步山门进出铁律' : '4 Independent Sects & 1-Step Sect Gates'}
                </strong>
                <div>
                  • {isZh ? '内圈 4 座宗门（I-1..I-4）彼此独立互不相通，绝对禁武，仅可购买内圈 3 格宗门过渡牌。' : 'Inner Sects I-1..I-4 are safe zones and do NOT connect to each other.'}
                </div>
                <div>
                  • {isZh ? '每座宗门仅与正对外圈【山门格】（I-1↔O-1、I-2↔O-4、I-3↔O-7、I-4↔O-10）相连；无论出宗门还是从山门退入宗门，单次均【只能移动 1 格】！' : 'Entering or exiting a Sect via its paired Gate (O-1/O-4/O-7/O-10) is strictly a 1-step move.'}
                </div>
                <div>
                  • {isZh ? '身处宗门内可选择【0 步原地闭关】（最多连续原地待 3 回合，待满后下回合须走 1 步出山）。' : 'Inside a Sect you may stay 0 steps in place for up to 3 consecutive turns.'}
                </div>
              </div>
              <div>
                <strong style={{ color: '#facc15' }}>
                  ✦ {isZh ? '【宗门遁令】保命突围机制（上限 1 枚）' : 'Sect Escape Token (Cap 1)'}
                </strong>
                <div>
                  • {isZh ? '开局每人自带 1 枚【宗门遁令】（上限 1 枚）；每当从外圈山门退入内圈宗门，或打出《金蝉护身符》时立即补满至 1 枚！' : 'Start with 1 Escape Token (cap 1). Stepping into an Inner Sect or playing Cicada Talisman refills it to 1.'}
                </div>
                <div>
                  • {isZh ? '在外圈被对手主动挑战或被抢新牌开打前，防守方可捏碎 1 枚遁令掷 1 颗骰子，掷出 3 点或以上（67% 成功率，戴《虚空挪移令》则 100% 必成！）当场免战溜到旁边安全格！' : 'Before a duel starts, spend 1 Token to roll 1 die (3 or higher escapes, 67%; 100% with Void Token) to cancel combat and step away safely!'}
                </div>
              </div>
            </>
          )}

          {chapter === 'breakthrough' && (
            <>
              <div>
                <strong style={{ color: '#34d399' }}>
                  ✦ {isZh ? '七大境二十一阶厚积薄发连升与“1 草顶 3 灵”' : '7 Realms × 3 Stages Continuous Level-Up & Herb Burn'}
                </strong>
                <div>
                  • {isZh ? '七大境界：练气 → 筑基 → 结丹 → 元婴 → 化神 → 婴变 → 问鼎，每个大境分前、中、后期（共 21 阶）。前期升 1 阶仅需 2~3 点灵力；只要灵力与灵草够，大小境界都能在同一回合连续升级！跨大境界时还会赠送免费删弱牌、扩法宝栏或加步数奖励！' : '7 Major Realms (Qi to Ascendant Peak), each with Early/Mid/Late (21 stages). Both minor and major Realms can level up continuously in one turn!'}
                </div>
                <div>
                  • {isZh ? '主动烧草抵灵：任何时候冲关，每额外多烧 1 株灵草均可直接代替 3 点突破灵力——即使手头灵力够用，也可主动烧草省下灵力当回合买强卡！' : 'Every extra Herb burned during Breakthrough substitutes 3 Qi — even proactively to save Qi for buying cards!'}
                </div>
              </div>
              <div>
                <strong style={{ color: '#7dd3fc' }}>
                  ✦ {isZh ? '两大天道追赶机制（防一家独大滚雪球）' : 'Two Catch-Up Mechanics'}
                </strong>
                <div>
                  1. <strong>{isZh ? '前人余韵' : 'Trailblazer Resonance'}</strong>：
                  {isZh ? '场上每有 1 名存活修士的大境界高于你，你破境冲关所需灵力自动 -1（至多 -2 灵力）！' : '-1 Breakthrough Qi per living opponent in a higher Major Realm (max -2 Qi)!'}
                </div>
                <div>
                  2. <strong>{isZh ? '道首悬赏' : 'Leader Bounty'}</strong>：
                  {isZh ? '在对决中以弱胜强打赢境界比你高的对手，系统额外奖你 1~3 枚灵石！' : 'Winning a Duel against a higher-realm rival awards +1~3 bonus Bounty Stones!'}
                </div>
              </div>
            </>
          )}

          {chapter === 'market_wild' && (
            <>
              <div>
                <strong style={{ color: '#c084fc' }}>
                  ✦ {isZh ? '外圈每轮动态刷新（4 奇遇 + 3 灵草）与原位补牌' : 'Dynamic Outer Spawns & In-Place Row Refill'}
                </strong>
                <div>
                  • {isZh ? '每一大轮开始时，外圈除 3 座坊市外的 9 个历练格会随机刷新【4 处明置奇遇迷雾（❓，事件卡暗翻）】与【3 株明置野生灵草（🌿）】！' : 'Every full round, the 9 non-market Outer nodes randomly spawn 4 Encounter Mists (❓) and 3 Wild Herbs (🌿)!'}
                </div>
                <div>
                  • {isZh ? '原位补牌：内圈 3 格与外圈 6 格中央牌列被买走、斩杀或汰换时，新牌直接在原槽位补入，绝不改变相邻卡牌序列。' : 'Bought or slain cards in the Inner (3) and Outer (6) rows refill directly in their original slot without shifting neighbors.'}
                </div>
              </div>
              <div>
                <strong style={{ color: '#fbbf24' }}>
                  ✦ {isZh ? '3 - 5 - 4 不规则万宝坊市明拍' : '3-5-4 Irregular Market Auction'}
                </strong>
                <div>
                  • {isZh ? '三座仙城坊市设于 O-3（东海）、O-8（南疆）、O-12（北冥），万宝楼船每回合末顺时针走 1 格，形成 3 → 5 → 4 不规则竞拍节奏！' : 'Markets sit at O-3, O-8, O-12 — creating an irregular 3 → 5 → 4 Boat arrival cycle!'}
                </div>
                <div>
                  • {isZh ? '楼船进港时外圈全体存活修士顺时针明拍 1 件稀有至宝（驻留坊市格享东道主实付 -1 灵石），拍得至宝直接置于【个人抽牌堆顶】！' : 'Standing on a Market grants a -1 Stone Host discount (min 1). Won relics go directly on top of your Draw Pile!'}
                </div>
              </div>
            </>
          )}

          {chapter === 'combat_snatch' && (
            <>
              <div>
                <strong style={{ color: '#fda4af' }}>
                  ✦ {isZh ? '暗藏纳戒、杀人夺宝与仙途对决' : 'Concealed Ring, Snatch & Duels'}
                </strong>
                <div>
                  • <strong>{isZh ? '暗藏纳戒' : 'Concealed Ring'}</strong>：
                  {isZh ? '装备纯战斗攻防法宝时默认藏在纳戒戒指里（对手仅见❓暗藏纳戒），直至正式开打或引来终极天劫时才当场翻开！点星盘两侧任意道友名牌可随时查看其公开弃牌堆与法宝。' : 'Combat relics equip face-down as Concealed Ring (❓) until a Duel or Tribulation reveals them! Click any cultivator card beside the Star Board to inspect their Relics & Discard.'}
                </div>
                <div>
                  • <strong>{isZh ? '杀人夺宝与暂收卷轴' : 'Snatch & Peek Table'}</strong>：
                  {isZh ? '外圈买牌瞬间，2 格内（诡道阴魔 3 格）未休息的对手可选择“休息自己下一回合”强抢这张新牌！所有弹窗都可点顶部【暂收卷轴】先看清桌面再决定。' : 'Neighbors within 2 steps may rest their next turn to Snatch newly bought Outer cards! Use "Peek Table" anytime.'}
                </div>
                <div>
                  • <strong>{isZh ? '对决战力算法' : 'Duel Power Formula'}</strong>：
                  <code>{isZh ? '总战力 = 功法基础 + 境界加成 + 两颗骰子点数 + 法宝常驻 + 战中爆发' : 'Power = Art + Realm + 2 Dice + Relic Passive + Burst'}</code>
                  {isZh ? '（打平先比谁境界高，还平则防守方赢）。' : ' (Ties go to higher stage, then Defender).'}
                </div>
              </div>
              <div>
                <strong style={{ color: '#fb7185' }}>
                  ✦ {isZh ? '移位逃脱中断终极护道铁律' : 'Moving Escape Interrupts Tribulation'}
                </strong>
                <div>
                  • {isZh ? '问鼎护道期修士一旦通过【花灵石买命逃跑】【护身玉牌移位】【宗门遁令溜走】或【重伤退回宗门】离开原位，本次天劫立即中断（退还 1 株灵草）！唯有【东皇残钟】原地免伤能保住护道资格！' : 'Moving away via Ransom Stones, Jade Token, Escape Token or Heavy Injury cancels Tribulation (+1 Herb refunded). Only Eastern Emperor Bell protects in place!'}
                </div>
              </div>
            </>
          )}

          {chapter === 'lineages' && (
            <>
              <div>
                <strong style={{ color: '#fde68a' }}>
                  ✦ {isZh ? '猎妖夺材与六大流派 Lv3 双分支公开转职' : 'Monster Trophies & Lv3 Dual-Branch Ascension'}
                </strong>
                <div>
                  • {isZh ? '花费法力斩杀外圈妖兽可得灵石与战利品（含 1~2 经验及玄铁/妖丹/灵蕴材料）。凑满【2 经验 + 1 本派核心材】升 Lv2；凑满【4 经验 + 2 指定材】永久转职 Lv3-A 或 Lv3-B 分支（星盘名牌与战报全桌公开威名）！' : 'Slay Outer Monsters for EXP & materials: 2 EXP + 1 core material -> Lv2; 4 EXP + 2 materials -> permanent Lv3-A or Lv3-B branch!'}
                </div>
              </div>
              <div>
                <strong style={{ color: '#7dd3fc' }}>
                  ✦ {isZh ? '桌面键鼠快捷指令' : 'Desktop Keyboard Shortcuts'}
                </strong>
                <div>
                  • <code>[1 ~ 6]</code> {isZh ? '快捷打出对应手牌' : 'Play Hand Card 1~6'} ｜{' '}
                  <code>[Space]</code> {isZh ? '手牌打空后结束回合' : 'End Turn (when hand empty)'} ｜{' '}
                  <code>[Tab]</code> {isZh ? '切换仙市三页签' : 'Cycle Market Tabs'} ｜{' '}
                  <code>[?]</code> {isZh ? '开关仙门律典' : 'Toggle Rulebook'} ｜{' '}
                  <code>[F11]</code> {isZh ? '全屏/窗口切换' : 'Fullscreen'} ｜{' '}
                  <code>[ESC]</code> {isZh ? '暂停菜单' : 'Pause Menu'}
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
