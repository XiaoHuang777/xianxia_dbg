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
// - 飞牌坐标捕获时机：必须在调用 `onClick()` 导致父树重排或移除该手牌节点【之前】，先同步读取 `cardRef.current.getBoundingClientRect()`，
//   否则卡牌从手牌数组移除后矩形将退化为 `{ left: 0, top: 0 }` 导致飞牌流光从屏幕左上角异常射出。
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
  actionMode?: 'none' | 'playable' | 'slayable' | 'selected';
  actionBadge?: string;
  overrideCost?: number;
  zoneLabel?: string;
  flightKind?: CardFlightKind;
  speedScale?: 1 | 2;
  onClick?: () => void;
}

const CardViewInner: React.FC<CardViewProps> = ({
  cardId,
  compact = false,
  actionMode = 'none',
  actionBadge,
  overrideCost,
  zoneLabel,
  flightKind,
  speedScale = 1,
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

  return (
    <div
      ref={cardRef}
      className={`xx-card ${compact ? 'compact' : ''} src-${cfg.deckSource} cat-${cfg.category} ${modeClass}`}
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
      onClick={actionMode !== 'none' ? handleClick : undefined}
      style={{
        ...(frameUrl ? { backgroundImage: `url(${frameUrl})`, backgroundSize: 'cover' } : {}),
        ...(actionMode === 'selected'
          ? { outline: '2.5px solid #34d399', transform: 'translate3d(0, -8px, 0)' }
          : {}),
      }}
    >
      {/* 顶栏：大字卡名 + 费用晶石 */}
      <div className="xx-card-top">
        <span className="xx-card-name">{text.name}</span>
        {cfg.costType !== 'none' && (
          <span className={`xx-cost-badge ${costClass}`}>{costUnit}</span>
        )}
      </div>

      {/* 中部：42% 立绘插画窗（有外部 WebP 显立绘，无图显国风流派/品阶纹章与品阶副标） */}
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
              padding: '0 8px',
            }}
          >
            <span style={{ fontSize: compact ? '1.35em' : '1.75em', lineHeight: 1 }}>
              {procVisual.emblem}
            </span>
            <span
              style={{
                fontSize: '0.82em',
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

      {/* 下部：高对比规则数值摘要（完整长文在悬停侧边 2.2× 高清大卡中无截断展开） */}
      <div className="xx-card-desc">{text.desc}</div>

      {/* 底部：动态交互动作角标 */}
      {actionBadge && (
        <div
          style={{
            fontSize: '0.82em',
            fontWeight: 700,
            textAlign: 'center',
            borderRadius: 5,
            padding: '2px 5px',
            background:
              actionMode === 'slayable'
                ? 'rgba(244, 63, 94, 0.28)'
                : actionMode === 'selected'
                  ? 'rgba(16, 185, 129, 0.28)'
                  : 'rgba(234, 179, 8, 0.26)',
            color:
              actionMode === 'slayable'
                ? '#ffe4e6'
                : actionMode === 'selected'
                  ? '#d1fae5'
                  : '#fef08a',
          }}
        >
          {actionBadge}
        </div>
      )}
    </div>
  );
};

// 使用 React.memo 严格隔离单卡重绘：其他卡牌或顶栏动画更新时，属性未变的卡牌 0 重渲染开销
export const CardView = React.memo(CardViewInner);
