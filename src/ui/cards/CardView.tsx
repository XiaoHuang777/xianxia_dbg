// 5 层商业 TCG 实体卡牌组件（src/ui/cards/CardView.tsx，L6 界面层）。
// 图层与交互设计：
// 1. 第 1 层（品阶底框）：自动探测 public/assets/frames/ 自定义框贴图，未放入时按 starter/inner/outer/auction/monster 渲染国风渐变牌框；
// 2. 第 2 层（顶栏标题与费用晶石）：大字楷体卡名 + 高对比灵力/法力/灵石徽章；
// 3. 第 3 层（42% 立绘插画窗）：自动探测 public/assets/cards/<cardId>.webp 真实手绘插画，未放入时渲染发光程序化流派/品阶纹章；
// 4. 第 4 层（清晰简明规则区）：大字号展示核心数值效果；鼠标一悬停立即唤醒侧边 2.2× 高清完整大卡检视浮层（零省略号）；
// 5. 第 5 层（选牌与打牌特效联动）：点击出牌/购牌/斩妖瞬间自动从当前 DOM 矩形发射 GPU 飞牌流光轨迹，悬停可斩妖兽时拉出飞剑瞄准弧线！

// 美术立绘与特效替换约定（无需改动本组件 JSX 结构）：
// - 卡面主插画：放入 `public/assets/cards/<cardId>.webp`（推荐 512×384 WebP）即自动替换第 3 层程序化纹章；
// - 品阶外牌框：放入 `public/assets/frames/frame_<starter|inner|outer|auction|monster>.webp` 即自动作为卡牌底纹铺满；
// - 性能优化：组件末尾包裹 `React.memo`，确保顶栏席位状态或战报更新时，未发生属性变化的市场牌与手牌严格跳过 Virtual DOM diff。

// 五套品阶牌框视觉色彩规范（对应 xianxia-theme.css 中的 .src-* 与 .cat-* 修饰类）：
// - 起始与基础法术（src-starter）：青灰水墨框，低调清爽衬托高阶构筑卡；
// - 内圈宗门功法（src-inner）    ：青玉碧波框（#2dd4bf），象征宗门庇护期稳扎稳打；
// - 外圈大荒神通（src-outer）    ：紫晶玄妙框（#c084fc），象征大荒高倍率法力与瞬移精简；
// - 万宝坊市仙珍（src-auction）  ：帝王鎏金框（#fbbf24），突出拍得置牌库顶的镇派核心地位；
// - 大荒凶兽牌（cat-monster）    ：赤煞血纹框（#fb7185），配合可斩杀时的飞剑瞄准弧线一眼锁定讨伐目标。
// - 对手暗藏纳戒（hidden_treasure）：玄紫秘纹框（#c084fc），当对手装备尚未公开的纯战斗攻防法宝时，在 `PlayerInspectModal` 中以此神秘牌面呈现，
//   既忠实反映对手在场法宝占槽数量，又严格保守其底牌秘密直至 2D6 决斗开战或元婴渡劫时揭晓，悬停同样联动左下 2.2× 高清检视层。
//
// React.memo 渲染隔离保证：
// - 牌桌每秒更新联机倒计时（turnRemainingSec）或顶部快捷传音气泡时，由于传入单张手牌与市场牌的标量 props 未变，
//   `CardView` 100% 命中 memo 缓存短路跳过重绘，确保同屏 20+ 张实体卡牌始终维持 60~144Hz 满帧流畅度；
// 三档尺寸模式（默认手牌 / `compact` / `mini`）的空间分工契约：
// - 默认手牌模式（底部 `HandFanBar`，`114u × 154u`）：完整展示大立绘窗、2~3 行规则正文、右上角 `📌` 战术留牌微钮与底部“打出运功/装备法宝”状态角标；
// - `compact` 紧凑模式（备战室本命卡预览、牌堆检视弹窗、`100u × 132u`）：适度收紧内外边距，适合弹窗网格批量陈列；
// - `mini` 微缩图标牌面模式（右栏 `MarketPanel` 仙市 3×2 牌列，`88u` 固定高度）：
//   专为右栏“100% 一屏零滚动”打造——仅保留顶栏卡名+费用晶石、40u 横幅插画窗与 `summarizeMiniCardInfo` 提炼的 1 行核心数值短标，隐藏底部冗余角标，鼠标悬停即刻在左下弹出 `2.2×` 高清完整大卡！
// 战术留牌（`isHeld` / `onToggleHold`）视觉反馈规范：
// - 当玩家点击手牌右上角 `📌` 锁定时，卡牌外框切换为 `#38bdf8` 天青辉光描边，顶栏按钮变更为 `📌已留`，底部状态条同步翻转为“📌 已留至下回合”，三重反馈确保绝不误看。
// 六色稀有度同源、三大标准分类常驻与五态国风鼠标指针契约（v0.3.6）：
// 1. 颜色全位置一致性：卡牌底纹渐变与边框色唯一取自 `resolveCardVisualMeta(cfg).rarity`（`rarity-white/green/blue/purple/gold/red`），
//    可执行状态（`mode-play / mode-buy / mode-slay`）仅通过外层 `box-shadow` 辉光环提示可点性，绝不篡改卡牌自身的稀有度边框颜色；
// 2. 三大分类零高度常驻：立绘窗左下角叠加 `.xx-card-cat-pill`（`📜法术 / 🔮法宝 / 👹妖兽`），即使在 `88u` 微缩商店卡上也一眼分清机制；
// 3. 无歧义费用全称与古风留牌分流：商店/牌堆/图鉴右上展示无歧义资源全称（`🛒 4灵力 / ⚔️ 2法力 / 🔨 3灵石`）；
//    本人手牌区（打出恒为 0 消耗免费）隐藏商店买价以免误导，改为内敛的古风圆形「留」字封灵玉印（平时半透明融入牌角，悬停渐显，锁定亮青玉光）；
// 4. 全态势清爽交互：悬停仙市卡牌仅触发物理微抬、专属硬件光标与左下高清放大镜，不拉跨屏干扰箭头；未满足条件轻点触发摇头差额提示（`deny-shake`）。
import React, { useEffect, useRef, useState } from 'react';
import {
  formatCardActionCostSymbol,
  resolveCardArtUrl,
  resolveCardFrameUrl,
  resolveCardVisualMeta,
} from '../../data/asset-resolver';
import { getBundle, getLocale } from '../../data/i18n';
import { loadGameDatabase } from '../../data/loader';
import { audioBus } from '../../presentation/audio/audio-bus';
import {
  launchCardFlightVfx,
  type CardFlightKind,
} from '../../presentation/vfx/card-flight';
import { setInspectedTarget } from '../state/inspect-context';

/**
 * 5 层商业 TCG 卡牌视图入参契约：
 * - cardId       : 配表卡牌唯一主键（自动关联多语言名称、描述与 public/assets/cards/<cardId>.webp 美术槽位）；
 * - compact      : 仙市 3×2 牌列开启紧凑高度，底部主手牌扇区关闭紧凑模式以突显大立绘窗；
 * - actionMode   : 控制鎏金呼吸外框（playable）、赤煞斩妖外框（slayable）、翠玉勾选框（selected）或只读态（none）；
 * - overrideCost : 受 2 人局起拍底价 +1 或流派减费修正时的动态实付数值覆盖；
 * - zoneLabel    : 传入侧边 2.2× 高清检视器的当前所属区域说明（如“当前手牌”“大荒牌列”“已装备法宝”）；
 * - flightKind   : 点击瞬间发射的纯 GPU 飞牌流光轨迹类型（飞向灵力球/法力球/法宝坞/弃牌堆或原地剑痕斩裂）。
 */
export interface CardViewProps {
  cardId: string;
  compact?: boolean;
  /** 右栏商店微缩图标牌面模式：仅展示卡名+费用+立绘(内嵌分类徽章)与 1 行核心简标，完整说明移交悬停 2.2× 大卡 */
  mini?: boolean;
  /** 卡牌可执行交互态：playable=手牌打出(灵指光标) / buyable=商店可买(古铜钱光标) / slayable=妖兽可斩(飞剑光标) / none=检视态(灵眸光标) */
  actionMode?: 'none' | 'playable' | 'buyable' | 'slayable' | 'selected';
  actionBadge?: string;
  overrideCost?: number;
  zoneLabel?: string;
  /** 是否位于本人手牌扇区（手牌打出免费，右上角隐藏购买标价并切换为温润古风封灵留牌玉印） */
  inHand?: boolean;
  /** 商店卡牌暂不可买/不可打时的轻点与悬停差额反馈文案（如“还差 2 灵力”） */
  disabledHint?: string;
  flightKind?: CardFlightKind;
  speedScale?: 1 | 2;
  /** 战术留牌标记：点击右上角古风「留」字玉印锁定本牌带入下一回合 */
  isHeld?: boolean;
  onToggleHold?: () => void;
  onClick?: () => void;
}

/**
 * 为右栏仙市商店的微缩牌面（`mini=true`，高度锁死 88u）提炼 6~14 字以内的单行核心数值摘要，完整长句描述统一移交鼠标悬停 2.2× 高清大卡承载。
 * 三类卡牌提炼规则与输入 -> 输出样例：
 * 1. 妖兽卡（`category === 'monster'`）：提取击杀灵石/灵草奖励 + 战利品经验与材料词条，如 `mon_jiankui` -> `"得2石·2经[玄铁]"`；
 * 2. 常驻法宝卡（`category === 'treasure'`）：按优先级提取前 2 项被动/入场属性，如 `in_putuan` -> `"每回+1灵"`、`in_qinggang` -> `"战+1"`；
 * 3. 法术卡（`category === 'spell'`）：截取首句分号或括号前的核心收益短语，超过 14 字安全截断，杜绝多行文本撑破右栏零滚动预算。
 */
function summarizeMiniCardInfo(cardId: string, fullDesc: string, isEn: boolean): string {
  const db = loadGameDatabase();
  const bundle = getBundle();
  const cfg = db.cardById[cardId];
  if (!cfg) return fullDesc;
  if (cfg.category === 'monster' && cfg.monster) {
    const m = cfg.monster;
    const mats = m.trophyMaterials.map((x) => bundle.materials[x] ?? x).join('/');
    return isEn
      ? `+${m.rewardStones}St · Art+${m.trophyExp}Exp[${mats}]`
      : `得${m.rewardStones}灵石${m.rewardHerbs ? `+${m.rewardHerbs}灵草` : ''}·+${m.trophyExp}经验[${mats}]`;
  }
  if (cfg.category === 'treasure' && cfg.treasure) {
    const t = cfg.treasure;
    const tags: string[] = [];
    if (t.passiveQi > 0) tags.push(isEn ? `+${t.passiveQi}Qi/t` : `每回+${t.passiveQi}灵力`);
    if (t.passiveMana > 0) tags.push(isEn ? `+${t.passiveMana}MP/t` : `每回+${t.passiveMana}法力`);
    if (t.passiveCombat > 0) tags.push(isEn ? `Atk+${t.passiveCombat}` : `战力+${t.passiveCombat}`);
    if (t.passiveDefense > 0) tags.push(isEn ? `Def+${t.passiveDefense}` : `防守+${t.passiveDefense}`);
    if (t.passiveMove > 0) tags.push(isEn ? `Mv+${t.passiveMove}` : `步数+${t.passiveMove}`);
    if (t.passiveTribulation > 0) tags.push(isEn ? `Trib+${t.passiveTribulation}` : `渡劫+${t.passiveTribulation}`);
    if (t.onEquipHerbs > 0) tags.push(isEn ? `+${t.onEquipHerbs}Herb` : `入场+${t.onEquipHerbs}灵草`);
    if (tags.length > 0) return tags.slice(0, 2).join(' · ');
  }
  const firstClause = fullDesc.split(/[；｜|（(]/)[0]?.trim() ?? fullDesc;
  return firstClause.length > 14 ? firstClause.slice(0, 14) : firstClause;
}

const CardViewInner: React.FC<CardViewProps> = ({
  cardId,
  compact = false,
  mini = false,
  actionMode = 'none',
  actionBadge,
  overrideCost,
  zoneLabel,
  inHand = false,
  disabledHint,
  flightKind,
  speedScale = 1,
  isHeld = false,
  onToggleHold,
  onClick,
}) => {
  const cardRef = useRef<HTMLDivElement | null>(null);
  const denyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [denyShaking, setDenyShaking] = useState(false);
  const db = loadGameDatabase();
  const bundle = getBundle();
  const isEnCard = getLocale() === 'en-US';

  useEffect(() => {
    return () => {
      if (denyTimerRef.current) clearTimeout(denyTimerRef.current);
    };
  }, []);

  // 特判对手尚未亮剑翻开的【暗藏纳戒】战斗法宝（revealed === false 时由投影层脱敏为 cardId='hidden_treasure'）：
  // 渲染神秘玄紫金纹卡背式样，悬停同样联动左下 2.2× 高清检视器说明“开战或渡劫时揭晓”，严防剧透具体法宝种类。
  if (cardId === 'hidden_treasure') {
    const isEnHidden = isEnCard;
    return (
      <div
        className={`xx-card ${compact ? 'compact' : ''} cat-treasure`}
        style={{
          borderColor: '#c084fc',
          background: 'linear-gradient(160deg, #58358a 0%, #34225c 100%)',
        }}
        onMouseEnter={() =>
          setInspectedTarget({
            kind: 'card',
            cardId: 'hidden_treasure',
            zoneLabel,
          })
        }
        onMouseLeave={() => setInspectedTarget(null)}
      >
        <div className="xx-card-top">
          <span className="xx-card-name" style={{ color: '#e9d5ff' }}>
            {isEnHidden ? 'Concealed Relic' : '❓ 暗藏纳戒'}
          </span>
        </div>
        <div
          className="xx-card-art-window"
          style={{
            background: 'radial-gradient(circle, rgba(168,85,247,0.34), rgba(16, 62, 76,0.9))',
          }}
        >
          <span style={{ fontSize: compact ? '1.4em' : '1.85em' }}>💍</span>
        </div>
        <div className="xx-card-desc" style={{ color: '#d8b4fe' }}>
          {isEnHidden
            ? 'Unrevealed combat treasure. Flips face-up when duel or tribulation starts.'
            : '对手纳戒中暗藏的战斗法宝，发起决斗或引雷渡劫时当场揭晓。'}
        </div>
      </div>
    );
  }

  const cfg = db.cardById[cardId];
  const text = bundle.cards[cardId] ?? { name: cardId, typeLabel: '', desc: '' };

  if (!cfg) {
    return <div className="xx-card compact">{cardId}</div>;
  }

  // 统一从全局唯一的 resolveCardVisualMeta 解析六色稀有度（白->绿->蓝->紫->金->红）与四大标准分类徽章，确保手牌、商店与悬停大卡 100% 同色同框
  const artUrl = resolveCardArtUrl(cardId);
  const frameUrl = resolveCardFrameUrl(cfg.deckSource, cfg.category);
  const visualMeta = resolveCardVisualMeta(cfg);
  const isHandCard = inHand || Boolean(onToggleHold);

  // 按日常直观符号与无歧义全称（🛒4灵力 / ⚔️2法力 / 🔨3灵石）格式化右上角费用晶石；本人手牌打出免费，不挂商店买价
  const displayCost = overrideCost ?? cfg.cost;
  const costInfo = formatCardActionCostSymbol(cfg.costType, displayCost, {
    qi: bundle.ui.unitQi ?? '灵力',
    mana: bundle.ui.unitMana ?? '法力',
    stone: bundle.ui.unitStone ?? '灵石',
  });

  const modeClass =
    actionMode === 'buyable'
      ? 'mode-buy'
      : actionMode === 'playable' || actionMode === 'selected'
        ? 'mode-play'
        : actionMode === 'slayable'
          ? 'mode-slay'
          : 'mode-inspect';

  // 鼠标移入交互（全态势清爽反馈）：
  // 1. 无论当前卡牌是否买得起/打得出，均播放轻柔节流扫牌摩擦音并触发 CSS 物理微抬上浮，告别商店灰牌死板无反应；
  // 2. 同步唤醒左下同稀有度配色的 <CardInspectOverlay /> 2.2× 高清大卡（若条件不足同步提示差额），不绘制跨屏虚线箭头以免遮挡星盘。
  const handleMouseEnter = () => {
    audioBus.play('card_hover');
    setInspectedTarget({
      kind: 'card',
      cardId,
      overrideCost,
      zoneLabel,
      inHand: isHandCard,
      disabledHint: actionMode === 'none' ? disabledHint : undefined,
    });
  };

  const handleMouseLeave = () => {
    setInspectedTarget(null);
  };

  // 点击交互：可执行态发射 GPU 飞牌流光并派发权威动作；暂未满足条件态（如仙市灵力不够）触发轻柔摇头微动画给予明确触觉反馈
  const handleClick = () => {
    if (actionMode === 'none' || !onClick) {
      if (disabledHint) {
        setDenyShaking(true);
        if (denyTimerRef.current) clearTimeout(denyTimerRef.current);
        denyTimerRef.current = setTimeout(() => setDenyShaking(false), 260);
      }
      return;
    }
    if (flightKind && cardRef.current) {
      launchCardFlightVfx({
        title: text.name,
        emblem: visualMeta.emblem,
        accentHex: visualMeta.accentHex,
        kind: flightKind,
        fromRect: cardRef.current.getBoundingClientRect(),
        speedScale,
      });
    }
    onClick();
  };

  const categoryBadge = isEnCard ? visualMeta.categoryBadgeEn : visualMeta.categoryBadgeZh;

  return (
    <div
      ref={cardRef}
      className={`xx-card ${mini ? 'mini' : compact ? 'compact' : ''} rarity-${visualMeta.rarity} ${modeClass} ${denyShaking ? 'deny-shake' : ''}`}
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
      onClick={handleClick}
      style={{
        ...(frameUrl ? { backgroundImage: `url(${frameUrl})`, backgroundSize: 'cover' } : {}),
        ...(isHeld
          ? { outline: '2px solid #5eead4', boxShadow: '0 0 14px rgba(94, 234, 212, 0.48)' }
          : actionMode === 'selected'
            ? { outline: '2.5px solid #34d399', transform: 'translate3d(0, -8px, 0)' }
            : {}),
      }}
    >
      {/* 顶栏：左侧单行卡名；右侧按区域分流——非手牌区展示直观符号费用（🛒4灵 / ⚔️2法 / 🔨3石），本人手牌区展示温润内敛的古风「留」字封灵玉印 */}
      <div className="xx-card-top">
        <span className="xx-card-name">{text.name}</span>
        {!isHandCard && costInfo ? (
          <span className={`xx-cost-badge ${costInfo.cssClass}`}>{costInfo.text}</span>
        ) : onToggleHold ? (
          <button
            type="button"
            className={`xx-hold-seal-btn ${isHeld ? 'is-held' : ''}`}
            title={
              isEnCard
                ? 'Seal 1 card to hold for next turn (draw 5 + 1 = 6 cards next turn!)'
                : '战术留牌：封存此牌留到下回合（下回合照抽 5 张凑 6 张爆发！）'
            }
            onClick={(ev) => {
              ev.stopPropagation();
              onToggleHold();
            }}
          >
            <svg width="9" height="9" viewBox="0 0 12 12" fill="none" aria-hidden="true">
              <rect
                x="2.2"
                y="5.2"
                width="7.6"
                height="5.4"
                rx="1.4"
                stroke="currentColor"
                strokeWidth="1.4"
                fill={isHeld ? 'currentColor' : 'none'}
                fillOpacity={isHeld ? 0.28 : 0}
              />
              <path
                d="M3.8 5.2V3.7C3.8 2.48 4.78 1.5 6 1.5C7.22 1.5 8.2 2.48 8.2 3.7V5.2"
                stroke="currentColor"
                strokeWidth="1.4"
                strokeLinecap="round"
              />
            </svg>
            <span>{isHeld ? (isEnCard ? 'Held' : '已留') : isEnCard ? 'Hold' : '留'}</span>
          </button>
        ) : null}
      </div>

      {/* 中部：立绘插画窗 + 左下角常驻标准玩法分类胶囊（📜法术 / 🔄循环法宝 / 🔥消耗秘宝 / 👹妖兽） */}
      <div
        className="xx-card-art-window"
        style={{
          background: artUrl ? '#142630' : visualMeta.artBgGradient,
          borderColor: `${visualMeta.borderHex}55`,
        }}
      >
        {artUrl ? (
          <img className="xx-card-art-img" src={artUrl} alt={text.name} loading="lazy" />
        ) : (
          <span style={{ fontSize: mini || compact ? '1.3em' : '1.7em', lineHeight: 1 }}>
            {visualMeta.emblem}
          </span>
        )}
        <span
          className="xx-card-cat-pill"
          style={{
            color: visualMeta.accentHex,
            borderColor: `${visualMeta.borderHex}75`,
          }}
        >
          {categoryBadge}
        </span>
      </div>

      {/* 下部：若玩家刚点击了暂不满足条件的商店牌则短暂闪显直白差额原因，否则展示规则摘要 */}
      {denyShaking && disabledHint ? (
        <div
          style={{
            fontSize: 'calc(10.5 * var(--u))',
            color: '#fde047',
            fontWeight: 700,
            textAlign: 'center',
            lineHeight: 1.2,
          }}
        >
          {disabledHint}
        </div>
      ) : mini ? (
        <div
          style={{
            fontSize: 'calc(10.5 * var(--u))',
            color: actionMode === 'slayable' ? '#fecdd3' : actionMode === 'buyable' || actionMode === 'playable' ? '#fef08a' : '#e2e8f0',
            fontWeight: 600,
            whiteSpace: 'nowrap',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            lineHeight: 1.2,
          }}
        >
          {summarizeMiniCardInfo(cardId, text.desc, isEnCard)}
        </div>
      ) : (
        <div className="xx-card-desc">{text.desc}</div>
      )}

      {/* 底部动态交互状态条（手牌开启留牌锁定时切换为温润青玉色提示） */}
      {!mini && actionBadge && (
        <div
          style={{
            fontSize: '0.78em',
            fontWeight: 700,
            textAlign: 'center',
            borderRadius: 4,
            padding: '1px 4px',
            background:
              isHeld
                ? 'rgba(15, 118, 110, 0.38)'
                : actionMode === 'slayable'
                  ? 'rgba(244, 63, 94, 0.28)'
                  : actionMode === 'selected'
                    ? 'rgba(16, 185, 129, 0.28)'
                    : 'rgba(234, 179, 8, 0.24)',
            color:
              isHeld
                ? '#99f6e4'
                : actionMode === 'slayable'
                  ? '#ffe4e6'
                  : actionMode === 'selected'
                    ? '#d1fae5'
                    : '#fef08a',
          }}
        >
          {isHeld ? (isEnCard ? 'Sealed for Next Turn' : '已封存 · 留至下回合') : actionBadge}
        </div>
      )}
    </div>
  );
};

// 使用 React.memo 严格隔离单卡重绘：其他卡牌或顶栏动画更新时，属性未变的卡牌 0 重渲染开销
export const CardView = React.memo(CardViewInner);
