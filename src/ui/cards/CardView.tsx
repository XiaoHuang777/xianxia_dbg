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
import React, { useRef } from 'react';
import {
  getProceduralCardVisual,
  resolveCardArtUrl,
  resolveCardFrameUrl,
} from '../../data/asset-resolver';
import { getBundle } from '../../data/i18n';
import { loadGameDatabase } from '../../data/loader';
import { audioBus } from '../../presentation/audio/audio-bus';
import {
  launchCardFlightVfx,
  renderSwordTargetArc,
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
  /** 右栏商店微缩图标牌面模式：仅展示卡名+费用+立绘与 1 行核心简标，完整说明移交悬停 2.2× 大卡 */
  mini?: boolean;
  actionMode?: 'none' | 'playable' | 'slayable' | 'selected';
  actionBadge?: string;
  overrideCost?: number;
  zoneLabel?: string;
  flightKind?: CardFlightKind;
  speedScale?: 1 | 2;
  /** 战术留牌标记：手牌右上角点击 📌 锁定本牌带入下一回合 */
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
      ? `+${m.rewardStones}St · ${m.trophyExp}Exp[${mats}]`
      : `得${m.rewardStones}石${m.rewardHerbs ? `+${m.rewardHerbs}草` : ''}·${m.trophyExp}经[${mats}]`;
  }
  if (cfg.category === 'treasure' && cfg.treasure) {
    const t = cfg.treasure;
    const tags: string[] = [];
    if (t.passiveQi > 0) tags.push(isEn ? `+${t.passiveQi}Qi/t` : `每回+${t.passiveQi}灵`);
    if (t.passiveMana > 0) tags.push(isEn ? `+${t.passiveMana}MP/t` : `每回+${t.passiveMana}法`);
    if (t.passiveCombat > 0) tags.push(isEn ? `Atk+${t.passiveCombat}` : `战+${t.passiveCombat}`);
    if (t.passiveDefense > 0) tags.push(isEn ? `Def+${t.passiveDefense}` : `防+${t.passiveDefense}`);
    if (t.passiveMove > 0) tags.push(isEn ? `Mv+${t.passiveMove}` : `步+${t.passiveMove}`);
    if (t.passiveTribulation > 0) tags.push(isEn ? `Trib+${t.passiveTribulation}` : `劫+${t.passiveTribulation}`);
    if (t.onEquipHerbs > 0) tags.push(isEn ? `+${t.onEquipHerbs}Herb` : `入场+${t.onEquipHerbs}草`);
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
  flightKind,
  speedScale = 1,
  isHeld = false,
  onToggleHold,
  onClick,
}) => {
  const cardRef = useRef<HTMLDivElement | null>(null);
  const db = loadGameDatabase();
  const bundle = getBundle();

  // 特判对手尚未亮剑翻开的【暗藏纳戒】战斗法宝（revealed === false 时由投影层脱敏为 cardId='hidden_treasure'）：
  // 渲染神秘玄紫金纹卡背式样，悬停同样联动左下 2.2× 高清检视器说明“开战或渡劫时揭晓”，严防剧透具体法宝种类。
  if (cardId === 'hidden_treasure') {
    const isEnHidden = bundle.ui.unitQi === 'Qi';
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

  // 探测外部正式美术贴图与程序化国风回退方案：
  // 两者在 asset-resolver 内部均为 O(1) Set 查表，未放入外部图片时零网络请求、零 404 报错即时返回矢量纹章配色。
  const artUrl = resolveCardArtUrl(cardId);
  const frameUrl = resolveCardFrameUrl(cfg.deckSource, cfg.category);
  const procVisual = getProceduralCardVisual(cardId, cfg.deckSource, cfg.category);

  // 按费用货币类型（灵力 qi / 法力 mana / 灵石 stone / 0费基础牌 none）渲染高对比晶石角标
  const displayCost = overrideCost ?? cfg.cost;
  let costClass = '';
  let costUnit = '';
  if (cfg.costType === 'qi') {
    costClass = 'xx-cost-qi';
    costUnit = `${displayCost}${bundle.ui.unitQi ?? '灵'}`;
  } else if (cfg.costType === 'mana') {
    costClass = 'xx-cost-mana';
    costUnit = `${displayCost}${bundle.ui.unitMana ?? '法'}`;
  } else if (cfg.costType === 'stone') {
    costClass = 'xx-cost-stone';
    costUnit = `${displayCost}${bundle.ui.unitStone ?? '石'}`;
  }

  const modeClass =
    actionMode === 'playable' || actionMode === 'selected'
      ? 'playable'
      : actionMode === 'slayable'
        ? 'slayable'
        : '';

  // 鼠标移入交互：
  // 1. 对当前可打出或可斩杀的激活卡牌播放带 55ms 节流保护的轻捻宣纸摩擦音效；
  // 2. 通过外部订阅总线 setInspectedTarget 仅唤醒左下 <CardInspectOverlay /> 展开 2.2× 高清完整牌面（父级牌桌 0 重绘）；
  // 3. 若当前悬停的是可斩杀的外圈妖兽，同步拉出跨面板赤金色飞剑瞄准贝塞尔虚线。
  const handleMouseEnter = () => {
    if (actionMode === 'playable' || actionMode === 'slayable') {
      audioBus.play('card_hover');
    }
    setInspectedTarget({
      kind: 'card',
      cardId,
      overrideCost,
      zoneLabel,
    });

    // 悬停可斩杀妖兽时，从左下法力晶石球向该妖兽卡中心拉出一道赤金色飞剑瞄准弧线
    if (actionMode === 'slayable' && cardRef.current && typeof document !== 'undefined') {
      const manaOrb = document.querySelector('[data-vfx-anchor="res-mana"]');
      if (manaOrb) {
        const fromR = manaOrb.getBoundingClientRect();
        const toR = cardRef.current.getBoundingClientRect();
        renderSwordTargetArc({
          fromX: fromR.left + fromR.width / 2,
          fromY: fromR.top + fromR.height / 2,
          toX: toR.left + toR.width / 2,
          toY: toR.top + toR.height / 2,
          colorHex: '#fb7185',
        });
      }
    }
  };

  const handleMouseLeave = () => {
    setInspectedTarget(null);
    if (actionMode === 'slayable') {
      renderSwordTargetArc(null);
    }
  };

  // 点击执行流水线：先擦除飞剑瞄准虚线，从当前卡牌真实屏幕矩形（getBoundingClientRect）发射非阻塞 GPU 飞牌流光，再派发权威动作
  const handleClick = () => {
    if (actionMode === 'none' || !onClick) return;
    renderSwordTargetArc(null);
    if (flightKind && cardRef.current) {
      launchCardFlightVfx({
        title: text.name,
        emblem: procVisual.emblem,
        accentHex: procVisual.accentHex,
        kind: flightKind,
        fromRect: cardRef.current.getBoundingClientRect(),
        speedScale,
      });
    }
    onClick();
  };

  const isEnCard = (bundle.ui.unitQi ?? '').includes('Qi');

  return (
    <div
      ref={cardRef}
      className={`xx-card ${mini ? 'mini' : compact ? 'compact' : ''} src-${cfg.deckSource} cat-${cfg.category} ${modeClass}`}
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
      onClick={actionMode !== 'none' ? handleClick : undefined}
      style={{
        ...(frameUrl ? { backgroundImage: `url(${frameUrl})`, backgroundSize: 'cover' } : {}),
        ...(isHeld
          ? { outline: '2px solid #38bdf8', boxShadow: '0 0 14px rgba(56, 189, 248, 0.55)' }
          : actionMode === 'selected'
            ? { outline: '2.5px solid #34d399', transform: 'translate3d(0, -8px, 0)' }
            : {}),
      }}
    >
      {/* 顶栏：左侧单行卡名，右侧按区域分流——仙市商店牌展示蓝灵力/紫法力/金灵石费用徽章，底部 0 费手牌（传入 onToggleHold 时）展示 📌 战术留牌微钮；
          点击 📌 时必须调用 `ev.stopPropagation()` 阻断冒泡，防止把“锁定留到下回合的牌”当场误触打出去！ */}
      <div className="xx-card-top">
        <span className="xx-card-name">{text.name}</span>
        {cfg.costType !== 'none' ? (
          <span className={`xx-cost-badge ${costClass}`}>{costUnit}</span>
        ) : onToggleHold ? (
          <button
            type="button"
            title={
              isEnCard
                ? 'Pin 1 card to hold for next turn (up to 6 cards next turn!)'
                : '战术留牌：把这张牌留到下回合（下回合新抽 5 张凑 6 张爆发！）'
            }
            onClick={(ev) => {
              ev.stopPropagation();
              onToggleHold();
            }}
            style={{
              appearance: 'none',
              border: `1px solid ${isHeld ? '#38bdf8' : 'rgba(201,164,92,0.4)'}`,
              background: isHeld ? 'rgba(14, 116, 144, 0.92)' : 'rgba(15, 45, 58, 0.72)',
              color: isHeld ? '#e0f2fe' : '#cbd5e1',
              borderRadius: 4,
              padding: '0px 4px',
              fontSize: 'calc(10 * var(--u))',
              fontWeight: 700,
              cursor: 'pointer',
              lineHeight: 1.35,
              flexShrink: 0,
            }}
          >
            {isHeld ? (isEnCard ? '📌Held' : '📌已留') : '📌'}
          </button>
        ) : null}
      </div>

      {/* 中部：立绘插画窗（有外部 WebP 显立绘，无图显国风流派/品阶纹章） */}
      <div
        className="xx-card-art-window"
        style={{ background: artUrl ? '#185466' : procVisual.artBgGradient }}
      >
        {artUrl ? (
          <img className="xx-card-art-img" src={artUrl} alt={text.name} loading="lazy" />
        ) : (
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              width: '100%',
              padding: '0 6px',
            }}
          >
            <span style={{ fontSize: mini || compact ? '1.25em' : '1.6em', lineHeight: 1 }}>
              {procVisual.emblem}
            </span>
            <span
              style={{
                fontSize: '0.78em',
                color: procVisual.accentHex,
                fontWeight: 700,
                opacity: 0.92,
              }}
            >
              {text.typeLabel}
            </span>
          </div>
        )}
      </div>

      {/* 下部：mini 模式仅显 1 行核心简标防撑高右栏，手牌模式展示精炼规则（完整长文悬停 2.2× 大卡即刻呈现） */}
      {mini ? (
        <div
          style={{
            fontSize: 'calc(10.5 * var(--u))',
            color: actionMode === 'slayable' ? '#fecdd3' : actionMode === 'playable' ? '#fef08a' : '#dbeafe',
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

      {/* 底部动态交互状态条：
          - `mini` 仙市微缩模式下隐藏本栏以严控 88u 单卡总高；
          - 手牌被玩家点亮 `isHeld`（📌战术留牌）时，覆写为醒目天青色“📌 已留至下回合”标签，明确反馈该牌回合结束不会进弃牌堆。 */}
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
                ? 'rgba(14, 116, 144, 0.35)'
                : actionMode === 'slayable'
                  ? 'rgba(244, 63, 94, 0.28)'
                  : actionMode === 'selected'
                    ? 'rgba(16, 185, 129, 0.28)'
                    : 'rgba(234, 179, 8, 0.26)',
            color:
              isHeld
                ? '#bae6fd'
                : actionMode === 'slayable'
                  ? '#ffe4e6'
                  : actionMode === 'selected'
                    ? '#d1fae5'
                    : '#fef08a',
          }}
        >
          {isHeld ? (isEnCard ? '📌 Hold for Next Turn' : '📌 已留至下回合') : actionBadge}
        </div>
      )}
    </div>
  );
};

// 使用 React.memo 严格隔离单卡重绘：其他卡牌或顶栏动画更新时，属性未变的卡牌 0 重渲染开销
export const CardView = React.memo(CardViewInner);
