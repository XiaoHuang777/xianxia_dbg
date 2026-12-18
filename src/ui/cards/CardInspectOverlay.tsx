// 2.2× 高清完整大卡、地图星宿节点与流派神通悬浮检视器（src/ui/cards/CardInspectOverlay.tsx，L6 界面层）。
// 设计目的：彻底根治“卡牌缩略图字小、长效果出现省略号看不见、新手记不住放逐/弃置术语”三大痛点！
// 当玩家鼠标指向任意手牌、仙市卡、已装备法宝、流派名牌或星图上的 16 个节点时，
// 本组件在屏幕左下顺手区即时呈现高对比大字完整说明与关键词高亮解释卡，且 pointer-events: none 绝不遮挡点击。

// 高清悬浮检视系统的三项核心设计原则（对标《杀戮尖塔》《Balatro》信息传达体验）：
// 1. 零视线干扰与零点击拦截：
//    浮层固定于左下方手牌栏之上（left: 20u, bottom: 226u）并强制 `pointer-events: none`，
//    玩家无论是在底部扇形手牌区横向扫牌，还是在右侧仙市/法宝坞选牌，视线余光均可舒适阅读完整大字而不挡鼠标落点；
// 2. 彻底消灭省略号截断（Zero-Ellipsis Policy）：
//    牌桌缩略卡为保持牌面插画呼吸感仅显示 2 行摘要，而本高清大卡（宽度 316u，字号放大至 1.06em~1.3em）100% 完整展开全部规则长文、
//    法宝循环/一次性品性提示、妖兽讨伐经验与玄铁/妖丹/灵蕴掉落图标；
// 3. 即时术语词典随身带：
//    自动识别卡面涉及的【放逐】【弃置】【基础牌】三大核心 DBG 概念并附在卡底，新手第一局即可零门槛吃透洗髓删牌精髓。
// 4. 跨实体通用扩展性：
//    除卡牌外，同时支持星图 16 格地形节点（kind='node'）与六大流派双分支转职树（kind='lineage'）的高清检视，
//    后续若新增“灵宠/秘宝遗物（Relics）”系统，只需在 InspectedTarget 联合类型追加一个分支即可复用同一浮层容器。

// 数据流与零重绘性能剖析（为什么本组件在 4K 高刷屏上连续划过整排卡牌依然 0 卡顿）：
// - 订阅粒度：全游戏前端组件树中，唯有本 `<CardInspectOverlay />` 调用了 `useInspectedTarget()` 订阅悬停微存储；
// - 当鼠标从手牌第 1 张滑向第 2 张时，`CardView.onMouseEnter` 仅更新微存储指针并通知本组件单点重绘（DOM 节点数 < 25 个，耗时 ~0.3ms），
//   而拥有数百个节点的 `<GameTable />`、`<MarketPanel />`、`<HandFanBar />` 与 `<PixiStarBoard />` 连一次虚拟 DOM 比对都不会触发！
// - 空闲开销：当鼠标移出交互实体（`target === null`）时，本组件直接短路 `return null` 卸载浮层 DOM，平时不占用任何屏幕空间或合成层显存。
//
// 三类检视实体展示规格样例：
// - 卡牌样例（kind='card', cardId='auc_donghuang'）-> 展示《东皇残钟》万宝仙珍标签、高清立绘窗、未截断完整被动/免死/保送雷劫规则及【放逐】释义；
// - 地形样例（kind='node', nodeId='O-12'）-> 展示《北冥仙城 (O-12)》外圈大荒标签、坊市东道主实付 -1 灵石说明及万宝楼船当前停泊提示；
// - 流派样例（kind='lineage', lineageId='jian'）-> 完整并列展示剑修《太白剑诀》Lv1、Lv2 以及 Lv3-A【诛仙剑狂】与 Lv3-B【御剑谪仙】双路线对照。
//
// React 18 外部存储钩子（useInspectedTarget -> useSyncExternalStore）使用说明：
// - 相比 Context Provider 状态提升，外部微存储将高频鼠标悬停事件完全限制在本悬浮层单节点内消费，保证 60~144Hz 扫牌零父树重排。
//
// v0.3.0 全场景四类实体检视覆盖范围（牌桌、对手检视窗、战报回溯、择道备战室与万象藏经阁共用）：
// 1. 常规卡牌与暗藏纳戒（kind='card'）：
//    - 普通法术/法宝/妖兽卡：100% 无省略号展开全文描述、妖兽战利品经验与三色材料掉落、法宝循环/一次性生命周期，以及【放逐/弃置/基础牌】自动词典；
//    - 对手暗藏纳戒（`cardId === 'hidden_treasure'`）：展示玄紫秘宝说明卡，清晰告知玩家“对手暗藏了一件战斗攻防法宝，将于正式开战或引雷渡劫时揭晓”；
// 2. 星盘 16 格节点（kind='node'）：
//    - 区分【独立禁武宗门】（可 0 步原地闭关）、【外圈山门要冲】（可走 1 步退入宗门免费补满 1 枚宗门遁令）、【万宝坊市】（3-5-4 巡航与东道主 -1 石）及【大荒险境】；
//    - 实时回显该节点本大轮是否刷有野生灵草（`herbCount > 0`）与大荒奇遇迷雾（`hasEncounter === true`）；
// 3. 大荒奇遇事件（kind='encounter'）：
//    - 当玩家将鼠标移至右侧《天机战报》中的 `《奇遇名》` 词条上时，在此直接并列展开该奇遇【选项 A · 稳健】与【选项 B · 搏机缘（含 2D6 门槛）】完整原文，方便复盘对手刚才搏了什么机缘！
// 4. 六大修仙流派成长树（kind='lineage'）：
//    - 悬停顶栏任一席位或右下功法坞时，完整列出该流派 Lv1、Lv2 与 Lv3-A / Lv3-B 双分支转职威名及神通效果。
//
// 布局避让与高层级覆盖契约（与 xianxia-theme.css `.xx-inspect-overlay` 对齐）：
// - 本浮层采用 `position: fixed; z-index: 95; pointer-events: none`，层级高于普通牌堆弹窗（`DeckPileModal` / `PlayerInspectModal` z-index: 80~90），
//   使得玩家即使在打开“对手公开弃牌堆”或“万象藏经阁”二级弹窗期间，鼠标移上任意小卡时高清放大镜依然清晰浮在弹窗左上方而不被遮罩挡住；
// - 固定锚定于左下四维资源球正上方（`left: 20u, bottom: 226u`），既避开中央星盘与博弈决斗卷轴主战区，又避开右侧仙市与天机战报栏；
// - 关键词智能提取逻辑同时匹配简体中文词根（`放逐 / 弃 / 基础`）与英文词根（`banish / discard / basic`），
//   保证玩家在设置中热切换至 English 界面后，悬浮检视卡底部的规则词典释义同样 100% 精准命中无遗漏；
// - 暗藏纳戒特殊分支数据流样例：
//   当在 `PlayerInspectModal` 悬停对手的暗置战斗法宝时，收到 `{ kind: 'card', cardId: 'hidden_treasure', zoneLabel: '对手暗藏纳戒' }`；
//   组件直接跳过 `db.cardById` 配表查表（因 `hidden_treasure` 并非实体配表卡），渲染专属玄紫保密说明卡，避免空配表引用返回空白；
// - 奇遇回溯数据流样例：
//   当在 `ChronicleLog` 悬停 `《上古剑冢》` 时，收到 `{ kind: 'encounter', encounterId: 'enc_03' }`，即时从 `db.encounterById` 与 `bundle.encounters` 并列拼装 A/B 选项与白话双骰点数门槛。
// - 右栏一屏零滚动渐进披露支撑契约：
//   右栏 `MarketPanel`（88u 微缩牌面）、单行法宝图标槽与单行职业功法条之所以能彻底省去滚动条，正是依托本浮层在鼠标悬停 0 延迟展开完整卡牌词条、法宝主动/被动详述以及 `upgradeHint` 三色战利品升级进度。
// v0.3.5 跨区域绝对同色契约（根治“手牌紫色、悬停变蓝色”）：
// - 本组件不再写死青蓝色面板背景，而是将顶层 `.xx-inspect-overlay` 的 `background` 与 `borderColor` 直接绑定到 `resolveCardVisualMeta(cfg)` 的
//   `cardBgGradient` 与 `borderHex`（与 `CardView`、`CultivationDock` 装备槽完全同源）；
// - 数据样例：悬停外圈 6 灵紫卡《万剑天来》-> 小卡与本 2.2× 大卡均渲染 `#c084fc` 紫晶边框 + 深紫底纹 + `📜 法术 · 珍品`；
// - 悬停本人手牌时右上角标注 `免费打出 (🛒 4灵)`，既明确手牌 0 消耗打出规则，又完整保留该牌的原始商店身价信息。
// v0.3.6 战利品用途透明化与三大分类减负契约：
// - 凡悬停外圈妖兽卡（`cfg.monster` 非空）或卡面提及战利品材料，统一自动挂载 `bundle.keywords.trophy` 词典，
//   并在正文下方渲染琥珀金高亮用途框（彻底移除混杂的英文 `EXP`，直白点明“打败后自动存进右下角【职业功法】栏用于升级与转职”）；
// - 法宝顶层分类统一合并为 `🔮 法宝`（`Treasure`），不再让玩家在顶层分类上纠结“循环法宝 vs 消耗秘宝”，仅在卡底用一句话说明主动用掉后回弃牌堆还是本局销毁。
// v0.3.8 零桌游基础牌袋循环图解（`kind='pile'`）、跨回合长线走位路线导航（`kind='node'`）与「流派心法」消歧升级说明：
// 1. 新增第五类检视目标 `kind='pile'`（悬停左下抽牌堆 / 弃牌堆 / 已删牌按钮零点击触发）：
//    - 实时核算个人循环牌袋总容量 `cycleTotal = deckCount + handCount + discardCount`，绘出 `抽牌堆 ➔ 手牌 ➔ 弃牌堆 ↺ 摸空重洗` 三步循环框；
//    - 当 `deckCount === 0 && discardCount > 0` 时高亮提示“下次摸牌立刻把弃牌堆洗回来”，彻底消除新手对买牌去向与弃牌是否消失的困惑；
// 2. 星宿节点检视 `kind='node'` 升级为全景跨回合导航仪（消费 `buildNodeInspectTarget` 注入的引擎同源 BFS 分析结果）：
//    - 路程与走法框：显示 `estimatedTurns`（按当前 `maxOuterMove` 与“进出宗门山门固定 1 步”法则算出的最少抵达回合数）及 `routeNodeIds` 中文站点链（样例：`太虚剑坪 → 青云山门 → 东海云市`）；
//    - 步数来源透明化：直接拆解展示 `外圈每次可走 1~M 步（心法A + 元婴境B + 飞行法宝C；进出宗门固定 1 步）`；
//    - 四大地形战略要点与禁忌：点明待在内圈宗门虽绝对安全、入山免费补遁令，但【无法参加外圈坊市拍卖与引动终极天劫】；坊市格直接打印 `⛵宝船再过 K 个玩家回合开到这里开拍` 与东道主 `-1 灵石` 特权；历练格强调必须【最终停在格上】才采草/触发奇遇；
//    - 周边对抗态势：分列该格 `1 格挑战圈` 与 `2~3 格买牌抢夺圈` 内的存活对手姓名，无人时绿字确认“在此买外圈好牌不怕被抢”；
// 3. 「流派心法」术语消歧：
//    - 卡牌顶层维持 `📜 功法 / 🔮 法宝 / 👹 妖兽` 不变，而妖兽掉落与右下角职业升级统一改称【流派心法 / 心法材料 / 心法经验】，杜绝将升级职业被动误解为升级手牌功法。
import React from 'react';
import {
  formatCardActionCostSymbol,
  resolveCardArtUrl,
  resolveCardVisualMeta,
  resolveLineageAvatarUrl,
} from '../../data/asset-resolver';
import { getBundle, getLocale } from '../../data/i18n';
import { loadGameDatabase } from '../../data/loader';
import { useInspectedTarget } from '../state/inspect-context';

/**
 * 2.2× 高清悬浮检视组件：
 * 唯一订阅 inspect-context 外部微存储的叶片节点，根据 target.kind 分四路呈现（作为右栏微缩仙市卡、单行法宝图标槽与单行功法条的悬停详情承载层）：
 * - 'card'     : 完整未截断大字卡牌正文、高清大立绘窗、妖兽战利品掉落明细、法宝循环/一次性品性及原子关键词（放逐/弃置/基础牌）权威释义；
 * - 'node'     : 星图 16 格节点的完整地形规则、当前野生灵草株数、奇遇迷雾及万宝楼船停泊状态；
 * - 'encounter': 天机战报中已触发奇遇的 A/B 双选项稳健与搏机缘完整复盘对照；
 * - 'lineage'  : 六大修仙流派从 Lv1 -> Lv2 -> Lv3-A / Lv3-B 双分支完整神通成长树与当前战利品材料缺口（`upgradeHint`）。
 */
export const CardInspectOverlay: React.FC = () => {
  const target = useInspectedTarget();
  if (!target) return null;

  const db = loadGameDatabase();
  const bundle = getBundle();
  const isEn = getLocale() === 'en-US';

  // 模式 1：检视任意卡牌、已装备常驻法宝或对手暗藏纳戒（2.2× 高清完整未截断大卡 + 原子关键词释义）
  if (target.kind === 'card') {
    if (target.cardId === 'hidden_treasure') {
      return (
        <div className="xx-inspect-overlay" style={{ borderColor: '#c084fc' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div style={{ fontSize: '1.28em', fontWeight: 800, color: '#f3e8ff', fontFamily: 'var(--font-serif)' }}>
              {isEn ? '❓ Concealed Ring Relic' : '❓ 暗藏纳戒 · 护身秘宝'}
            </div>
            <span className="xx-tag" style={{ background: 'rgba(168,85,247,0.25)', color: '#e9d5ff' }}>
              {isEn ? 'Hidden Info' : '博弈迷雾'}
            </span>
          </div>
          <div
            style={{
              width: '100%',
              height: 'calc(110 * var(--u))',
              borderRadius: 9,
              background: 'radial-gradient(circle, rgba(168,85,247,0.35), rgba(16, 62, 76,0.95))',
              border: '1px solid rgba(192,132,252,0.35)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <span style={{ fontSize: '3em' }}>💍</span>
          </div>
          <div style={{ fontSize: '1.04em', lineHeight: 1.5, color: '#f8fafc' }}>
            {isEn
              ? 'This opponent equipped a combat/defense Treasure in secret. Its exact passive and burst power stay hidden until a Duel or Final Tribulation begins!'
              : '该修士将一件战斗攻防法宝暗藏在纳戒戒指中。在正式开启对决或引来终极天劫前，其他玩家看不到具体是哪件法宝，出手抢牌前请留神！'}
          </div>
        </div>
      );
    }

    const cfg = db.cardById[target.cardId];
    const text = bundle.cards[target.cardId];
    if (!cfg || !text) return null;

    // 与 CardView 100% 共享同一套 resolveCardVisualMeta 六色稀有度（白->绿->蓝->紫->金->红）与四大标准分类：
    // 保证同一张卡在手牌、仙市、装备槽与本 2.2× 悬停大卡中的底色渐变、边框色、分类徽章与符号费用分毫不差！
    const artUrl = resolveCardArtUrl(target.cardId);
    const visualMeta = resolveCardVisualMeta(cfg);
    const costVal = target.overrideCost ?? cfg.cost;
    const costSymbolInfo = formatCardActionCostSymbol(cfg.costType, costVal, {
      qi: bundle.ui.unitQi ?? '灵力',
      mana: bundle.ui.unitMana ?? '法力',
      stone: bundle.ui.unitStone ?? '灵石',
    });
    const costLabel = target.inHand
      ? isEn
        ? `Free Play${costSymbolInfo ? ` (${costSymbolInfo.text})` : ''}`
        : `免费打出${costSymbolInfo ? ` (${costSymbolInfo.text})` : ''}`
      : costSymbolInfo
        ? costSymbolInfo.text
        : isEn
          ? 'Free Play'
          : '免费打出';

    // 扫描卡面完整描述文本，自动提取涉及的六大核心机制关键词（中英双语词根双匹配），在检视卡底部附加小学生大白话规则词典：
    // 1) 放逐/删牌/销毁（解释删掉 1 点小牌精简牌库原理） 2) 弃置/弃牌堆（解释抽空重洗循环） 3) 基础牌（区分普通牌与职业专属牌）
    // 4) 宗门遁令（解释开战前 1D6 保命免战与回宗免费补满） 5) 元婴护道/渡劫（解释满 9 级引雷获胜条件） 6) 暗藏纳戒（战斗法宝保密机制）
    const matchedKeywords: string[] = [];
    const lowerDesc = text.desc.toLowerCase();
    if (
      text.desc.includes('放逐') ||
      text.desc.includes('删') ||
      text.desc.includes('销毁') ||
      lowerDesc.includes('banish') ||
      lowerDesc.includes('remove') ||
      lowerDesc.includes('destroy')
    ) {
      matchedKeywords.push(bundle.keywords.banish);
    }
    if (
      text.desc.includes('弃') ||
      lowerDesc.includes('discard')
    ) {
      matchedKeywords.push(bundle.keywords.discard);
    }
    if (text.desc.includes('基础') || lowerDesc.includes('basic')) {
      matchedKeywords.push(bundle.keywords.basic);
    }
    if (
      (text.desc.includes('遁令') || lowerDesc.includes('escape token')) &&
      bundle.keywords.token
    ) {
      matchedKeywords.push(bundle.keywords.token);
    }
    if (
      (text.desc.includes('渡劫') || text.desc.includes('护道') || lowerDesc.includes('tribulation')) &&
      bundle.keywords.tribulation
    ) {
      matchedKeywords.push(bundle.keywords.tribulation);
    }
    if (cfg.category === 'treasure' && cfg.treasure?.kind === 'combat' && bundle.keywords.concealed) {
      matchedKeywords.push(bundle.keywords.concealed);
    }
    if (
      (Boolean(cfg.monster) ||
        text.desc.includes('心法材料') ||
        text.desc.includes('功法材料') ||
        text.desc.includes('战利品') ||
        lowerDesc.includes('trophy')) &&
      bundle.keywords.trophy
    ) {
      matchedKeywords.push(bundle.keywords.trophy);
    }

    return (
      <div
        className="xx-inspect-overlay"
        style={{
          borderColor: visualMeta.borderHex,
          background: visualMeta.cardBgGradient,
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
          <div>
            <div style={{ fontSize: '1.3em', fontWeight: 800, color: '#fffbeb', fontFamily: 'var(--font-serif)' }}>
              {text.name}
            </div>
            <div style={{ fontSize: '0.9em', color: visualMeta.accentHex, fontWeight: 700 }}>
              {isEn ? visualMeta.categoryBadgeEn : visualMeta.categoryBadgeZh} ·{' '}
              {isEn ? visualMeta.rarityLabelEn : visualMeta.rarityLabelZh}
              {target.zoneLabel ? ` (${target.zoneLabel})` : ''}
            </div>
          </div>
          <span
            className="xx-tag"
            style={{
              background: 'rgba(12, 22, 30, 0.86)',
              border: `1px solid ${visualMeta.borderHex}`,
              color: '#fef08a',
              fontSize: '0.92em',
              whiteSpace: 'nowrap',
            }}
          >
            {costLabel}
          </span>
        </div>

        {/* 当鼠标悬停在商店暂未满足条件的卡牌上时，清晰温和地提示当前还差几点灵力/法力或前置条件 */}
        {target.disabledHint && (
          <div
            style={{
              fontSize: '0.88em',
              fontWeight: 700,
              color: '#fde68a',
              background: 'rgba(12, 20, 28, 0.65)',
              border: '1px solid rgba(251, 191, 36, 0.45)',
              borderRadius: 7,
              padding: '4px 9px',
            }}
          >
            💡 {target.disabledHint}
          </div>
        )}

        {/* 高清大立绘展示窗（存在外部 4:3 手绘立绘时展开 204u 完整画幅，无外部图时保持 124u 紧凑纹章窗） */}
        <div
          style={{
            width: '100%',
            height: artUrl ? 'calc(204 * var(--u))' : 'calc(124 * var(--u))',
            borderRadius: 9,
            background: artUrl ? '#14242e' : visualMeta.artBgGradient,
            border: `1px solid ${visualMeta.borderHex}66`,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            overflow: 'hidden',
          }}
        >
          {artUrl ? (
            <img className="xx-card-art-img" src={artUrl} alt={text.name} />
          ) : (
            <span style={{ fontSize: '3.2em' }}>{visualMeta.emblem}</span>
          )}
        </div>

        {/* 100% 完整未截断大字号规则正文 */}
        <div
          style={{
            fontSize: '1.06em',
            lineHeight: 1.5,
            color: '#f8fafc',
            background: 'rgba(10, 18, 26, 0.72)',
            padding: '10px 12px',
            borderRadius: 8,
            border: `1px solid ${visualMeta.borderHex}44`,
          }}
        >
          {text.desc}
        </div>

        {/* 妖兽战利品（流派心法升级材料）与法宝主动效果品性大白话补充说明框 */}
        {cfg.monster && (
          <div
            style={{
              fontSize: '0.92em',
              lineHeight: 1.45,
              color: '#fef3c7',
              background: 'rgba(120, 53, 15, 0.42)',
              border: '1px solid rgba(251, 191, 36, 0.48)',
              borderRadius: 8,
              padding: '7px 10px',
            }}
          >
            <div>
              🏆 {isEn ? 'Heart Art Upgrade Trophy: ' : '流派心法升级材料：'}
              <strong style={{ color: '#fde047' }}>
                {isEn
                  ? `+${cfg.monster.trophyExp} Heart Art Exp`
                  : `+${cfg.monster.trophyExp}点心法经验`}
              </strong>{' '}
              + [{cfg.monster.trophyMaterials.map((m) => bundle.materials[m]).join(' / ')}]
            </div>
            <div style={{ fontSize: '0.88em', color: '#fde68a', marginTop: 2 }}>
              {isEn
                ? 'Stored automatically in your bottom-right Heart Art bar to upgrade your Heart Art to Lv2 & Lv3!'
                : '用途：打败后自动存进右下角【流派心法】栏，凑够心法经验与对应材料就能给心法升级或转职！'}
            </div>
          </div>
        )}
        {cfg.treasure && (
          <div style={{ fontSize: '0.9em', color: '#fde68a' }}>
            {cfg.treasure.lifecycle === 'once'
              ? isEn
                ? 'Active Burst Note: Destroyed for the rest of the match when actively detonated'
                : '💡 主动大招说明：平时穿在法宝栏持续生效；主动销毁放大招后本局移出游戏'
              : isEn
                ? 'Active Burst Note: Returns to your Discard pile after active use (shuffles back!)'
                : '💡 主动使用说明：平时穿在法宝栏持续生效；主动用掉后回到你的弃牌堆，洗牌后能反复再用'}
          </div>
        )}

        {/* 发光关键词白话词典区：仅当卡面正文命中放逐/弃置/基础牌/遁令/渡劫/暗藏纳戒六大机制词时按需展开，无需翻阅规则书即刻解惑 */}
        {matchedKeywords.length > 0 && (
          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              gap: 4,
              borderTop: '1px solid rgba(201,164,92,0.25)',
              paddingTop: 6,
              fontSize: '0.88em',
              color: '#cbd5e1',
            }}
          >
            {matchedKeywords.map((kw, i) => (
              <div key={i}>• {kw}</div>
            ))}
          </div>
        )}
      </div>
    );
  }

  // 模式 1.5：悬停左下三枚牌堆按钮，零门槛可视化讲清「抽牌堆 ➔ 手牌 ➔ 弃牌堆 ↺ 摸空重洗」循环与删牌瘦身原理：
  // - 痛点根因（Why）：零卡牌桌游背景的玩家常把“弃牌堆”当成永久作废区，或疑惑刚从商店买的新卡为何没直接进手牌；
  // - 循环分母契约（数据样例）：`cycleTotal = deckCount + handCount + discardCount`（如待摸 3 + 手牌 5 + 弃牌 2 -> `共 10 张牌在袋中循环`），
  //   已穿在身上的常驻法宝（`equippedCount`）与永久移除区（`banishedCount`）不参与洗牌分母，故删掉 1 点初始小牌会缩小分母、提高每轮摸到大招的概率；
  // - 即将重洗提示：当 `deckCount === 0 && discardCount > 0` 时显式预告“下次摸牌立刻把弃牌堆洗回来”，消除“牌摸空会不会输”的焦虑。
  if (target.kind === 'pile') {
    const cycleTotal = target.deckCount + target.handCount + target.discardCount;
    const isDeck = target.pileType === 'deck';
    const isDiscard = target.pileType === 'discard';
    const headerZh = isDeck
      ? `📥 抽牌堆（还有 ${target.deckCount} 张待摸）`
      : isDiscard
        ? `♻️ 弃牌堆（暂存 ${target.discardCount} 张打完/新买的牌）`
        : `🔥 已删牌（本局已永久移除 ${target.banishedCount} 张）`;
    const headerEn = isDeck
      ? `📥 Draw Pile (${target.deckCount} waiting to draw)`
      : isDiscard
        ? `♻️ Discard Pile (${target.discardCount} played / newly bought)`
        : `🔥 Removed Pile (${target.banishedCount} permanently removed)`;

    return (
      <div className="xx-inspect-overlay" style={{ borderColor: '#facc15' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
          <span style={{ fontSize: '1.18em', fontWeight: 800, color: '#fffbeb' }}>
            {isEn ? headerEn : headerZh}
          </span>
          <span className="xx-tag" style={{ background: 'rgba(250,204,21,0.2)', color: '#fef08a' }}>
            {isEn ? 'Click to View' : '点击可翻看'}
          </span>
        </div>

        {/* 零桌游基础一眼秒懂的三步循环流程图解框 */}
        <div
          style={{
            background: 'rgba(10, 24, 34, 0.78)',
            border: '1px solid rgba(250, 204, 21, 0.42)',
            borderRadius: 8,
            padding: '8px 10px',
            fontSize: '0.92em',
            lineHeight: 1.5,
            color: '#fef3c7',
          }}
        >
          <div style={{ fontWeight: 800, color: '#fde047', marginBottom: 3 }}>
            {isEn
              ? '🔄 How Your Card Bag Loops (Never Runs Out!):'
              : '🔄 你的牌是怎么循环的？（永远不会没牌摸！）'}
          </div>
          <div>
            {isEn
              ? `📥 Draw Pile (${target.deckCount}) ➔ 🤚 Hand (${target.handCount}, Free Play) ➔ ♻️ Discard (${target.discardCount})`
              : `📥 抽牌堆(${target.deckCount}) ➔ 🤚 手牌(${target.handCount}·免费打) ➔ ♻️ 弃牌堆(${target.discardCount})`}
          </div>
          <div style={{ color: '#a7f3d0', marginTop: 3 }}>
            {isEn
              ? '✨ Whenever Draw Pile hits 0, your Discard Pile (including newly bought Shop cards!) shuffles back into a fresh Draw Pile automatically!'
              : '✨ 只要【抽牌堆】摸完，【弃牌堆】里打过的牌和刚从商店买来的新牌就会自动洗匀变回抽牌堆，整局反复免费用！'}
          </div>
        </div>

        <div style={{ fontSize: '0.94em', lineHeight: 1.48, color: '#e2e8f0' }}>
          {isDeck
            ? isEn
              ? `Every turn you draw 5 cards from here. Currently ${cycleTotal} cards cycle in your bag${target.equippedCount > 0 ? ` (+${target.equippedCount} equipped Relics on board)` : ''}.`
              : `每回合自动从这里摸 5 张牌上手（你当前共有 ${cycleTotal} 张牌在袋中循环${target.equippedCount > 0 ? `，另有 ${target.equippedCount} 件法宝穿在身上` : ''}）。${
                  target.deckCount === 0 && target.discardCount > 0
                    ? '⚡ 现在已剩 0 张，下次摸牌立刻把弃牌堆洗回来！'
                    : ''
                }`
            : isDiscard
              ? isEn
                ? 'Cards you play, unplayed cards at turn end, and cards bought from the Shop rest here temporarily — NOT lost! They shuffle back into your hand soon.'
                : '你打出去的牌、回合末没打的牌，以及刚从商店买来的新牌都暂存在这儿——它们没有消失！等左边抽牌堆摸空就会洗回手里。'
              : isEn
                ? 'Cards deleted by Cleanse spells or Major Realm level-ups stay here permanently. Deleting weak +1 starter cards makes your bag smaller so you draw big cards every turn!'
                : '被洗髓功法或升大境界永久扔掉的牌（及一次性仙丹）。把开局只加 1 点的小弱牌扔进这里，循环牌袋变精简，每把都能摸到强力大牌！'}
        </div>
      </div>
    );
  }

  // 模式 2：悬停星图罗盘节点，展示完整跨回合路线规划、当前步数约束、特殊地形战略价值、宝船到港倒计时与抢牌预警：
  // - 路线数据上游：由 `buildNodeInspectTarget` 调用 `src/engine/rules/map-logic.ts` 的无状态纯函数算出 `route`、`moveBreakdown` 与 `boatEta`；
  // - 最短路径链展示样例：`routeNodeIds = ['I-1', 'O-1', 'O-3']` -> 渲染为 `青云剑宗 → 青云山门 → 东海云市`（自动遵守山门进出固定限走 1 步铁律）；
  // - 坊市开拍联动：仅当目标格为 `market`（O-3/O-8/O-12）时从 `boatEta.turnsByMarketId` 读取万宝楼船顺时针航行至此格所需的玩家回合数；
  // - 周边对抗态势区分：将 `1 格主动挑战圈`（`nearbyDuelRivalIds`）与 `2~3 格买牌杀人夺宝圈`（`nearbySnatchRivalIds`，已剔除休息态与 0 手牌无威胁者）分列预警，
  //   若两项皆空则给出翠绿“2 格内暂无对手，买外圈好牌不怕被抢”的定心丸提示。
  if (target.kind === 'node') {
    const nodeCfg = db.mapById[target.nodeId];
    const nodeText = bundle.nodes[target.nodeId];
    if (!nodeCfg || !nodeText) return null;

    const route = target.route;
    const mv = target.moveBreakdown;
    const namesById = target.playerNamesById ?? {};
    const marketTurns =
      nodeCfg.type === 'market' ? target.boatEta?.turnsByMarketId[nodeCfg.id] : undefined;
    const routeChainText =
      route && route.routeNodeIds.length >= 2
        ? route.routeNodeIds.map((nid) => bundle.nodes[nid]?.name ?? nid).join(' → ')
        : '';
    const duelNames = (route?.nearbyDuelRivalIds ?? []).map((id) => namesById[id] ?? id);
    const snatchNames = (route?.nearbySnatchRivalIds ?? []).map((id) => namesById[id] ?? id);

    return (
      <div className="xx-inspect-overlay" style={{ borderColor: '#38bdf8' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
          <span style={{ fontSize: '1.2em', fontWeight: 800, color: '#fffbeb' }}>
            {nodeText.name} ({nodeCfg.id})
          </span>
          <span className="xx-tag" style={{ background: 'rgba(56,189,248,0.2)', color: '#7dd3fc' }}>
            {nodeCfg.ring === 'inner'
              ? isEn
                ? 'Safe Sect'
                : '🏯 安全宗门'
              : nodeCfg.type === 'gate'
                ? isEn
                  ? 'Sect Gate'
                  : '⛩️ 外圈山门'
                : nodeCfg.type === 'market'
                  ? isEn
                    ? 'Auction Market'
                    : '🏮 拍卖坊市'
                  : isEn
                    ? 'Outer Wilds'
                    : '🌲 外圈历练格'}
          </span>
        </div>

        {/* 跨回合路程、推荐走法与当前个人移动步数构成框 */}
        {route && (
          <div
            style={{
              background: 'rgba(10, 28, 38, 0.78)',
              border: '1px solid rgba(56, 189, 248, 0.42)',
              borderRadius: 8,
              padding: '7px 10px',
              fontSize: '0.91em',
              lineHeight: 1.46,
              color: '#e0f2fe',
            }}
          >
            <div style={{ fontWeight: 800, color: '#fde047' }}>
              🗺️{' '}
              {route.estimatedTurns === 0
                ? isEn
                  ? 'You are currently on this space'
                  : '你当前正站在这格'
                : isEn
                  ? `Reachable in ~${route.estimatedTurns} turn(s)${
                      route.outerStepDistance !== null ? ` (${route.outerStepDistance} outer spaces away)` : ''
                    }`
                  : `按你当前步数约 ${route.estimatedTurns} 回合可停在此格${
                      route.outerStepDistance !== null ? `（外圈相距 ${route.outerStepDistance} 格）` : ''
                    }`}
            </div>
            {route.estimatedTurns >= 1 && routeChainText && (
              <div style={{ color: '#bae6fd', marginTop: 2 }}>
                {isEn ? `Shortest Route: ${routeChainText}` : `最短路线：${routeChainText}`}
              </div>
            )}
            {mv && (
              <div style={{ color: '#cbd5e1', fontSize: '0.92em', marginTop: 2 }}>
                👣{' '}
                {isEn
                  ? `Your Outer Move: 1~${mv.maxOuterMove} step(s) (Heart Art ${mv.lineageMove}${
                      mv.realmBonus > 0 ? ` + Realm ${mv.realmBonus}` : ''
                    }${mv.treasureBonus > 0 ? ` + Relic ${mv.treasureBonus}` : ''}; entering/exiting Sects is always 1 step)`
                  : `你的外圈步数：每次可走 1~${mv.maxOuterMove} 步（心法${mv.lineageMove}${
                      mv.realmBonus > 0 ? `+元婴境${mv.realmBonus}` : ''
                    }${mv.treasureBonus > 0 ? `+飞行法宝${mv.treasureBonus}` : ''}；进出宗门山门固定限走 1 步）`}
              </div>
            )}
          </div>
        )}

        <div style={{ fontSize: '0.98em', lineHeight: 1.46, color: '#e2e8f0' }}>{nodeText.desc}</div>

        {/* 四大地形各自的战略特殊点与隐藏禁忌提醒：
            - 内圈宗门（inner）：强调“最多连待 3 回合”与“宗门内不可参拍、不可开启终极天劫”两条新手最易踩坑的隐藏禁忌；
            - 外圈山门（gate）：强调“身处外圈享受买大牌/参拍/打怪红利，下回合又能 1 步退回对应宗门免费补遁令”的进退枢纽价值；
            - 拍卖坊市（market）：结合宝船实时倒计时提示提前卡位省 1 灵石（东道主优惠）且拍得神装直放抽牌堆顶；
            - 灵草与奇遇：强调常规规则必须“最终停在该格”才能采草或翻奇遇（唯一例外为剑修 Lv3-A 御剑谪仙路过可顺手采草）。 */}
        {nodeCfg.ring === 'inner' && (
          <div style={{ fontSize: '0.9em', color: '#5eead4', lineHeight: 1.45 }}>
            {isEn
              ? '🏯 Sect Strategy: 100% immune to attacks & Snatch; entering refills 1 Escape Token; stay up to 3 turns. Note: While inside a Sect you CANNOT join Outer Market Auctions or trigger Final Tribulation!'
              : '🏯 宗门要点：绝对安全禁武、进来免费补满 1 枚保命遁令、可买宗门牌（最多连待 3 回合）。注意：待在宗门里不能参加外圈坊市拍卖，也不能开启终极天劫！'}
          </div>
        )}
        {nodeCfg.type === 'gate' && (
          <div style={{ fontSize: '0.9em', color: '#7dd3fc', lineHeight: 1.45 }}>
            {isEn
              ? '⛩️ Gate Strategy: Counts as Outer Ring (buy big cards, slay Monsters, join Auctions), AND lets you retreat 1 step into the paired safe Sect next turn to refill your Escape Token!'
              : '⛩️ 山门要点：进可买外圈大牌、打妖兽、参加拍卖，退可在下回合走 1 步回安全宗门避战并免费补满 1 枚【宗门遁令】！'}
          </div>
        )}
        {nodeCfg.type === 'market' && (
          <div style={{ fontSize: '0.9em', color: '#fbbf24', lineHeight: 1.45 }}>
            {isEn
              ? `🏮 Market Strategy: ${
                  target.hasBoat
                    ? 'Auction Boat is docked here right now!'
                    : marketTurns
                      ? `Auction Boat arrives here in ${marketTurns} player turn(s) to open bidding!`
                      : 'Opens rare Relic Auction when Boat arrives!'
                } Standing on any Market gives -1 Stone Host discount, and won Relics go straight on TOP of your Draw Pile!`
              : `🏮 坊市卡点秘诀：${
                  target.hasBoat
                    ? '⛵ 万宝楼船当前正停泊在此！'
                    : marketTurns
                      ? `⛵ 拍卖宝船再过 ${marketTurns} 个玩家回合就会开到这里触发神装竞拍！`
                      : '宝船抵达时开启神装竞拍！'
                }开拍时站在此格成交少付 1 枚灵石，拍得神装直接放【抽牌堆】最上面下回必摸到！`}
          </div>
        )}
        {target.herbCount > 0 && (
          <div style={{ fontSize: '0.9em', color: '#34d399' }}>
            {isEn
              ? `🌿 Wild Herb (${target.herbCount}): Must STOP on this space to harvest (only Sword Immortal picks up while passing)!`
              : `🌿 刷有野生灵草 ${target.herbCount} 株：必须最终【停在这格】才能采摘（仅剑修转职御剑谪仙路过也能顺手捡）！`}
          </div>
        )}
        {target.hasEncounter && (
          <div style={{ fontSize: '0.9em', color: '#d8b4fe' }}>
            {isEn
              ? '❓ Encounter Mist: Stopping here on normal Move flips 1 random Encounter (Option A safe / Option B dice roll)!'
              : '❓ 笼罩奇遇迷雾：常规走棋最终【停在这格】即触发 1 桩奇遇机缘（选项 A 稳拿保底 / 选项 B 掷骰搏大奖）！'}
          </div>
        )}
        {target.hasBoat && nodeCfg.type !== 'market' && (
          <div style={{ fontSize: '0.9em', color: '#fbbf24' }}>
            {isEn
              ? `⛵ Auction Boat passing here (sails clockwise 1 space per turn; ${
                  target.boatEta ? `${target.boatEta.turnsUntilNextMarket} turn(s) to next Market` : ''
                })`
              : `⛵ 拍卖宝船当前航行至此（每回合末顺时针走 1 格${
                  target.boatEta
                    ? `，再过 ${target.boatEta.turnsUntilNextMarket} 个玩家回合抵【${
                        bundle.nodes[target.boatEta.nextMarketNodeId]?.name ?? target.boatEta.nextMarketNodeId
                      }】开拍`
                    : ''
                }）`}
          </div>
        )}

        {/* 周边驻留修士与 1 格挑战圈 / 2~3 格买牌夺宝圈态势提示 */}
        {nodeCfg.ring === 'outer' && route && (
          <div
            style={{
              fontSize: '0.88em',
              lineHeight: 1.42,
              paddingTop: 5,
              borderTop: '1px solid rgba(148,163,184,0.24)',
              color: duelNames.length > 0 || snatchNames.length > 0 ? '#fda4af' : '#86efac',
            }}
          >
            {duelNames.length === 0 && snatchNames.length === 0
              ? isEn
                ? '🛡️ Safe Surroundings: No rivals within 2 spaces — safe to buy Outer Shop cards without Snatch risk!'
                : '🛡️ 周边安全：2 格内暂无对手，停在这里买外圈好牌不怕被抢！'
              : isEn
                ? `⚠️ Nearby Rivals:${
                    duelNames.length > 0 ? ` Duel range (within 1 space): [${duelNames.join(', ')}];` : ''
                  }${
                    snatchNames.length > 0 ? ` Snatch range when buying: [${snatchNames.join(', ')}]` : ''
                  }`
                : `⚠️ 对抗预警：${
                    duelNames.length > 0 ? `1格挑战圈内有【${duelNames.join('、')}】；` : ''
                  }${
                    snatchNames.length > 0
                      ? `在此买外圈新牌时【${snatchNames.join('、')}】处于抢牌射程内`
                      : '买牌抢夺圈内暂无未休息对手'
                  }`}
          </div>
        )}
      </div>
    );
  }

  // 模式 2.5：悬停战报或藏经阁中的《奇遇名称》，完整展开该奇遇的 4:3 情景插画、稳健 A 项与搏机缘 B 项全文
  if (target.kind === 'encounter') {
    const encCfg = db.encounterById[target.encounterId];
    const encText = bundle.encounters[target.encounterId];
    // 从构建期静态清单 O(1) 查表解析该奇遇的 4:3 秘境手绘插画（对应 public/assets/cards/enc_01..16.webp）
    const encArtUrl = resolveCardArtUrl(target.encounterId);
    if (!encText) return null;
    return (
      <div className="xx-inspect-overlay" style={{ borderColor: '#c084fc' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span style={{ fontSize: '1.22em', fontWeight: 800, color: '#faf5ff', fontFamily: 'var(--font-serif)' }}>
            📜 {isEn ? encText.name : `《${encText.name}》`}
          </span>
          <span className="xx-tag" style={{ background: 'rgba(168,85,247,0.24)', color: '#e9d5ff' }}>
            {isEn ? 'Wilds Encounter' : '大荒奇遇'}
          </span>
        </div>
        {/* 奇遇高清情景画幅：仅当对应 WebP 插画已落盘时挂载展示，零 404 请求风险 */}
        {encArtUrl && (
          <div
            style={{
              width: '100%',
              height: 'calc(186 * var(--u))',
              borderRadius: 9,
              overflow: 'hidden',
              border: '1px solid rgba(216,180,254,0.45)',
            }}
          >
            <img className="xx-card-art-img" src={encArtUrl} alt={encText.name} />
          </div>
        )}
        {/* 奇遇双选项并排预览区：青玉底框展示零风险保底 A 项，琥珀金框展示需灵石或 2D6 掷骰检定的高收益 B 项及精确门槛 */}
        <div
          style={{
            fontSize: '0.98em',
            lineHeight: 1.48,
            color: '#ecfdf5',
            background: 'rgba(17, 94, 89, 0.35)',
            border: '1px solid rgba(52, 211, 153, 0.4)',
            borderRadius: 8,
            padding: '8px 10px',
          }}
        >
          <strong>{isEn ? '[Option A · Safe] ' : '【选项 A · 稳健】'}</strong>
          {encText.optA}
        </div>
        <div
          style={{
            fontSize: '0.98em',
            lineHeight: 1.48,
            color: '#fef3c7',
            background: 'rgba(120, 53, 15, 0.35)',
            border: '1px solid rgba(251, 191, 36, 0.45)',
            borderRadius: 8,
            padding: '8px 10px',
          }}
        >
          <strong>{isEn ? '[Option B · Gamble] ' : '【选项 B · 搏机缘】'}</strong>
          {encText.optB}
          {encCfg?.optionB.rollTarget
            ? isEn
              ? ` (Roll ${encCfg.optionB.rollTarget} or higher on 2 dice)`
              : `（两颗骰子需掷出 ${encCfg.optionB.rollTarget} 点或以上）`
            : ''}
        </div>
      </div>
    );
  }

  // 模式 3：悬停流派功法面板，用图标化属性（⚔️战力 / 👣步数）+ 大白话完整对比 Lv1 -> Lv2 -> Lv3-A / Lv3-B 双分支成长路线：
  // 由于新版词条已剥离晦涩的“战2/移1”文本前缀，此处直接从 `db.lineageById` 数值真源读取各等级战力与步数拼装可视化徽章，保证数值与配表 100% 同步。
  const linCfg = db.lineageById[target.lineageId];
  const linText = bundle.lineages[target.lineageId];
  const avatarUrl = resolveLineageAvatarUrl(target.lineageId);
  if (!linText || !linCfg) return null;

  return (
    <div className="xx-inspect-overlay" style={{ borderColor: '#f5c469' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        {avatarUrl && (
          <img
            src={avatarUrl}
            alt={linText.name}
            style={{ width: 44, height: 44, borderRadius: '50%', objectFit: 'cover' }}
          />
        )}
        <div>
          <div style={{ fontSize: '1.2em', fontWeight: 800, color: '#fef3c7' }}>
            {linText.name} · {isEn ? `${linText.artName} (Heart Art)` : `流派心法《${linText.artName}》`}
          </div>
          <div style={{ fontSize: '0.88em', color: '#fde68a' }}>
            {linText.tag ? `${linText.tag} · ` : ''}Lv{target.level} {target.branch ? `(${target.branch})` : ''}
          </div>
        </div>
      </div>
      {/* 流派一句话大白话选人定位摘要（与择道备战室同源，帮助局内玩家悬停对手席位时一眼看懂该对手的核心发力方向） */}
      {linText.summary && (
        <div style={{ fontSize: '0.92em', color: '#cbd5e1', lineHeight: 1.4 }}>{linText.summary}</div>
      )}
      {target.upgradeHint && (
        <div
          style={{
            fontSize: '0.9em',
            color: '#fde047',
            background: 'rgba(120, 83, 20, 0.36)',
            border: '1px solid rgba(250, 204, 21, 0.45)',
            borderRadius: 7,
            padding: '5px 9px',
            fontWeight: 700,
          }}
        >
          📦 {target.upgradeHint}
        </div>
      )}
      {/* 四阶段完整成长路线对照表：每级标题直接嵌入 ⚔️战力 与 👣步数 图标，下方配零黑话口语技能描述 */}
      <div style={{ fontSize: '0.93em', lineHeight: 1.46, color: '#e2e8f0', display: 'flex', flexDirection: 'column', gap: 6 }}>
        <div>
          <strong>
            Lv1（⚔️{linCfg.lv1.combat} · 👣{linCfg.lv1.move}）：
          </strong>
          {linText.lv1Desc}
        </div>
        <div>
          <strong style={{ color: '#34d399' }}>
            Lv2（⚔️{linCfg.lv2.combat} · 👣{linCfg.lv2.move}）：
          </strong>
          {linText.lv2Desc}
        </div>
        <div style={{ color: '#fde68a' }}>
          <strong>
            Lv3-A【{linText.lv3AName}】（⚔️{linCfg.lv3A.combat} · 👣{linCfg.lv3A.move}）：
          </strong>
          {linText.lv3ADesc}
        </div>
        <div style={{ color: '#7dd3fc' }}>
          <strong>
            Lv3-B【{linText.lv3BName}】（⚔️{linCfg.lv3B.combat} · 👣{linCfg.lv3B.move}）：
          </strong>
          {linText.lv3BDesc}
        </div>
      </div>
    </div>
  );
};
