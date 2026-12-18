// 热插拔美术与音频资源寻址器（src/data/asset-resolver.ts，处于 L1 数据与资源索引层）。
// 设计目的：为高美术迭代要求提供“零业务代码改动”的资源热替换接缝——
// 美术师只需按 public/assets/README.md 命名规范将 .webp 立绘或 .ogg 音效放入对应目录，
// 本模块即通过构建/启动期注入的 __ASSET_FILES__ 哈希集合以 O(1) 时间返回可用 URL；
// 若文件尚未放入，直接返回 null 触发 UI 与音频层的国风程序化矢量纹章/古琴合成音回退，全程零 404 控制台错误！
//
// 构建期清单注入机制说明（配合 vite.config.ts）：
// - Vite 启动或打包时递归扫描 `public/assets/` 目录生成相对路径字符串数组并注入全局常量 `__ASSET_FILES__`；
// - 在 Vitest 纯 Node 单元测试环境下 `__ASSET_FILES__` 为 `undefined`，下方初始化自动退化为空集合 `new Set()`，
//   所有探测函数恒定 O(1) 返回 `null`，确保规则引擎测试与无头环境完全不依赖文件系统或浏览器 Image 对象。

import type { CardCategory, CardConfig, DeckSource, LineageId } from '../shared/types';

declare const __ASSET_FILES__: string[] | undefined;

// 将编译期扫描到的可用自定义资源列表转为 Set，确保高频卡牌渲染查询耗时恒为 O(1)
const availableAssetSet: Set<string> = new Set(
  typeof __ASSET_FILES__ !== 'undefined' && Array.isArray(__ASSET_FILES__) ? __ASSET_FILES__ : [],
);

/**
 * 按候选扩展名顺序探测 public/assets/ 下是否存在指定相对路径资源。
 * 数据样例：probeAsset('cards/out_wanjian', ['webp', 'png'])
 *   -> 若存在 cards/out_wanjian.webp，返回 './assets/cards/out_wanjian.webp'（兼容 HTTP 与 Electron file://）；否则返回 null。
 */
function probeAsset(baseRelPath: string, exts: string[]): string | null {
  for (const ext of exts) {
    const candidate = `${baseRelPath}.${ext}`;
    if (availableAssetSet.has(candidate)) {
      return `./assets/${candidate}`;
    }
  }
  return null;
}

/** 解析单张主牌或奇遇卡的插画立绘 URL（对应 public/assets/cards/<id>.webp|.png） */
export function resolveCardArtUrl(cardOrEncounterId: string): string | null {
  return probeAsset(`cards/${cardOrEncounterId}`, ['webp', 'png', 'jpg']);
}

// 解析卡牌边框贴图优先级：妖兽卡优先匹配专用凶兽赤煞框 frame_monster，未放入时回退至其所在牌堆框（如 frame_outer）
export function resolveCardFrameUrl(deckSource: DeckSource, category: CardCategory): string | null {
  if (category === 'monster') {
    return probeAsset('frames/frame_monster', ['webp', 'png']) ??
      probeAsset(`frames/frame_${deckSource}`, ['webp', 'png']);
  }
  return probeAsset(`frames/frame_${deckSource}`, ['webp', 'png']);
}

/** 解析六大修仙流派掌门/角色头像立绘 URL（对应 public/assets/avatars/<lineageId>.webp|.png） */
export function resolveLineageAvatarUrl(lineageId: LineageId): string | null {
  return probeAsset(`avatars/${lineageId}`, ['webp', 'png']);
}

/** 解析星图罗盘底层画卷、主殿/牌桌全屏背景或宝船图标 URL（对应 public/assets/board/<key>.webp|.png） */
export function resolveBoardAssetUrl(
  key: 'compass_bg' | 'boat_token' | 'hub_bg' | 'table_bg',
): string | null {
  return probeAsset(`board/${key}`, ['webp', 'png', 'jpg']);
}

/** 解析自定义真实音效或背景音乐 URL（对应 public/assets/audio/sfx/<key>.ogg 或 audio/bgm/<key>.ogg） */
export function resolveAudioAssetUrl(kind: 'sfx' | 'bgm', key: string): string | null {
  return probeAsset(`audio/${kind}/${key}`, ['ogg', 'mp3', 'wav']);
}

/**
 * 全游戏全局唯一的卡牌六色稀有度阶梯枚举（从弱到强严格递增：白 -> 绿 -> 蓝 -> 紫 -> 金 -> 红）。
 * 设计契约（Why）：
 * - 手牌、商店微缩卡、单行已装备法宝槽、弃牌堆、天机战报词条、万象藏经阁以及左下 2.2× 悬停高清大卡必须 100% 共享本枚举派生的同一套颜色，
 *   彻底根除“在手牌里是紫色框，鼠标悬停大卡却变成蓝色框”的跨组件配色割裂问题！
 */
export type CardRarityTier = 'white' | 'green' | 'blue' | 'purple' | 'gold' | 'red';

/**
 * 与玩法操作逻辑 1:1 绑定的三大核心标准卡牌分类（外加速查卡）：
 * - `spell` / `signature_spell`：手牌打出立即生效，用完进弃牌堆（采用 `📜` 卷轴符号）；
 * - `treasure`                 ：统一归类为【法宝】，穿在法宝栏每回合持续生效，也可按卡面说明主动用掉（采用 `🔮` 法宝符号，不拆分顶层分类）；
 * - `monster`                  ：不买进牌库，在仙市直接花费法力讨伐，立得灵石与职业功法升级战利品（采用 `👹` 妖兽符号）。
 */
export type CardStandardKind =
  | 'spell'
  | 'signature_spell'
  | 'treasure'
  | 'monster'
  | 'reference';

/** 单张卡牌在全游戏任意位置保持 100% 一致的稀有度配色与标准分类元数据 */
export interface CardVisualMeta {
  rarity: CardRarityTier;
  rarityLabelZh: string;
  rarityLabelEn: string;
  standardKind: CardStandardKind;
  categoryIcon: string;
  categoryLabelZh: string;
  categoryLabelEn: string;
  /** 带直观图标的短分类角标（如 `"📜 功法"`、`"🔮 法宝"`、`"👹 妖兽"`） */
  categoryBadgeZh: string;
  categoryBadgeEn: string;
  /** 卡框主描边色（小卡边框、装备槽边框与悬停 2.2× 大卡边框完全同色） */
  borderHex: string;
  /** 高亮文字与徽章前景色（在深色卡底上满足 WCAG 高对比度） */
  accentHex: string;
  /** 卡面主体渐变底色（小卡与悬停 2.2× 大卡共享同源色调，拒绝跨位置变色） */
  cardBgGradient: string;
  /** 无外部插画时的立绘窗底纹渐变 */
  artBgGradient: string;
  /** 无外部插画时的中心纹章符号 */
  emblem: string;
}

// 六阶稀有度（白 -> 绿 -> 蓝 -> 紫 -> 金 -> 红）标准国风玉石/漆器调色板：
// 兼顾宋韵深墨青玉桌面的沉稳高级感与高辨识度，保证一眼看穿卡牌强弱档次
const RARITY_PALETTE: Record<
  CardRarityTier,
  {
    zh: string;
    en: string;
    borderHex: string;
    accentHex: string;
    cardBgGradient: string;
    artBgGradient: string;
  }
> = {
  white: {
    zh: '凡品',
    en: 'Common',
    borderHex: '#cbd5e1',
    accentHex: '#f1f5f9',
    cardBgGradient: 'linear-gradient(168deg, #3b4654 0%, #232a34 100%)',
    artBgGradient: 'radial-gradient(circle at 50% 42%, rgba(203,213,225,0.34), rgba(30,39,49,0.94))',
  },
  green: {
    zh: '良品',
    en: 'Uncommon',
    borderHex: '#34d399',
    accentHex: '#6ee7b7',
    cardBgGradient: 'linear-gradient(168deg, #1b4f3f 0%, #103026 100%)',
    artBgGradient: 'radial-gradient(circle at 50% 42%, rgba(52,211,153,0.42), rgba(16,52,41,0.94))',
  },
  blue: {
    zh: '上品',
    en: 'Rare',
    borderHex: '#38bdf8',
    accentHex: '#7dd3fc',
    cardBgGradient: 'linear-gradient(168deg, #184b70 0%, #0e2d45 100%)',
    artBgGradient: 'radial-gradient(circle at 50% 42%, rgba(56,189,248,0.45), rgba(14,48,74,0.94))',
  },
  purple: {
    zh: '珍品',
    en: 'Epic',
    borderHex: '#c084fc',
    accentHex: '#e9d5ff',
    cardBgGradient: 'linear-gradient(168deg, #4f2a78 0%, #2d1647 100%)',
    artBgGradient: 'radial-gradient(circle at 50% 42%, rgba(192,132,252,0.46), rgba(48,23,76,0.94))',
  },
  gold: {
    zh: '仙品',
    en: 'Legendary',
    borderHex: '#fbbf24',
    accentHex: '#fde047',
    cardBgGradient: 'linear-gradient(168deg, #755014 0%, #452d08 100%)',
    artBgGradient: 'radial-gradient(circle at 50% 40%, rgba(251,191,36,0.52), rgba(72,46,10,0.94))',
  },
  red: {
    zh: '神品',
    en: 'Mythic',
    borderHex: '#fb7185',
    accentHex: '#fda4af',
    cardBgGradient: 'linear-gradient(168deg, #7a1d31 0%, #470e1b 100%)',
    artBgGradient: 'radial-gradient(circle at 50% 40%, rgba(251,113,133,0.54), rgba(76,15,29,0.94))',
  },
};

/**
 * 根据配表 `CardConfig` 纯函数推导该牌的六色稀有度（白->绿->蓝->紫->金->红）与三大标准玩法分类（功法/法宝/妖兽）。
 * 分级规则样例：
 * - `starter_tuna`（0费基础牌） -> `white`（凡品 · 📜 功法）
 * - `sig_jian` / `in_putuan`（流派本命牌 / 内圈 2~3 灵力入门牌） -> `green`（良品 · 📜 本命功法 / 🔮 法宝）
 * - `out_wuqi` / `in_ziqi`（内外圈 3~4 灵力进阶主力牌） -> `blue`（上品 · 📜 功法）
 * - `out_wanjian` / `out_chixiao`（5~6 灵力核心大招/大妖） -> `purple`（珍品 · 📜 功法 / 🔮 法宝）
 * - `auc_fantianyin`（万宝坊市常规拍品） -> `gold`（仙品 · 🔮 法宝）
 * - `auc_donghuang` / `mon_jiaolong`（全牌库仅 1 张的绝世孤品与 7 法力终极头领） -> `red`（神品 · 🔮 法宝 / 👹 妖兽）
 */
export function resolveCardVisualMeta(cfg: CardConfig): CardVisualMeta {
  // 1. 判定六色稀有度（白 -> 绿 -> 蓝 -> 紫 -> 金 -> 红）
  let rarity: CardRarityTier = 'white';
  if (cfg.deckSource === 'auction') {
    rarity = cfg.copies === 1 ? 'red' : 'gold';
  } else if (cfg.category === 'monster') {
    if (cfg.cost >= 7) rarity = 'red';
    else if (cfg.cost >= 5) rarity = 'purple';
    else if (cfg.cost === 4) rarity = 'blue';
    else if (cfg.cost === 3) rarity = 'green';
    else rarity = 'white';
  } else if (cfg.isBasic || cfg.category === 'reference') {
    rarity = 'white';
  } else if (cfg.id.startsWith('sig_')) {
    rarity = 'green';
  } else if (cfg.cost >= 5) {
    rarity = 'purple';
  } else if (
    cfg.deckSource === 'outer' ||
    cfg.cost >= 4 ||
    cfg.id === 'in_zhoutian' ||
    cfg.id === 'in_jinchan'
  ) {
    rarity = 'blue';
  } else {
    rarity = 'green';
  }

  // 2. 判定三大核心标准玩法分类（功法 / 法宝 / 妖兽；法宝统一合并，不再在顶层拆分循环法宝与消耗秘宝）
  let standardKind: CardStandardKind = 'spell';
  let categoryIcon = '📜';
  let categoryLabelZh = '功法';
  let categoryLabelEn = 'Spell';

  if (cfg.category === 'monster') {
    standardKind = 'monster';
    categoryIcon = '👹';
    categoryLabelZh = '妖兽';
    categoryLabelEn = 'Monster';
  } else if (cfg.category === 'treasure') {
    standardKind = 'treasure';
    categoryIcon = '🔮';
    categoryLabelZh = '法宝';
    categoryLabelEn = 'Treasure';
  } else if (cfg.category === 'reference') {
    standardKind = 'reference';
    categoryIcon = '📖';
    categoryLabelZh = '速查卡';
    categoryLabelEn = 'Guide';
  } else if (cfg.id.startsWith('sig_')) {
    standardKind = 'signature_spell';
    categoryIcon = '📜';
    categoryLabelZh = '本命功法';
    categoryLabelEn = 'Signature';
  }

  const pal = RARITY_PALETTE[rarity];
  return {
    rarity,
    rarityLabelZh: pal.zh,
    rarityLabelEn: pal.en,
    standardKind,
    categoryIcon,
    categoryLabelZh,
    categoryLabelEn,
    categoryBadgeZh: `${categoryIcon} ${categoryLabelZh}`,
    categoryBadgeEn: `${categoryIcon} ${categoryLabelEn}`,
    borderHex: pal.borderHex,
    accentHex: pal.accentHex,
    cardBgGradient: pal.cardBgGradient,
    artBgGradient: pal.artBgGradient,
    emblem: categoryIcon,
  };
}

/**
 * 用日常一看就懂的通用符号与无歧义资源全称格式化卡牌右上角费用角标：
 * - `qi`（商店购买）  -> `🛒 4灵力` / `🛒 4 Qi`
 * - `mana`（讨伐妖兽）-> `⚔️ 2法力` / `⚔️ 2 MP`
 * - `stone`（坊市竞拍）-> `🔨 3灵石` / `🔨 3 St`
 */
export function formatCardActionCostSymbol(
  costType: CardConfig['costType'],
  costVal: number,
  units: { qi: string; mana: string; stone: string },
): { symbol: string; text: string; cssClass: string } | null {
  if (costType === 'qi') {
    return { symbol: '🛒', text: `🛒 ${costVal}${units.qi}`, cssClass: 'xx-cost-qi' };
  }
  if (costType === 'mana') {
    return { symbol: '⚔️', text: `⚔️ ${costVal}${units.mana}`, cssClass: 'xx-cost-mana' };
  }
  if (costType === 'stone') {
    return { symbol: '🔨', text: `🔨 ${costVal}${units.stone}`, cssClass: 'xx-cost-stone' };
  }
  return null;
}

/**
 * 兼容旧调用点的程序化视觉回退接口（内部直接代理至全局唯一的 `resolveCardVisualMeta`，杜绝双套颜色逻辑）。
 * 调用约定：传入完整 `cfg` 时 100% 返回与六阶稀有度表一致的纹章与主题色；仅对非配表虚拟卡 `'hidden_treasure'` 返回暗藏纳戒专属紫雾样式。
 */
export interface ProceduralCardVisual {
  emblem: string;
  rarityTierLabel: string;
  artBgGradient: string;
  accentHex: string;
}

export function getProceduralCardVisual(
  cardId: string,
  deckSource: DeckSource,
  category: CardCategory,
  cfg?: CardConfig,
): ProceduralCardVisual {
  if (cardId === 'hidden_treasure') {
    return {
      emblem: '❓',
      rarityTierLabel: '暗藏纳戒',
      artBgGradient: 'radial-gradient(circle at 50% 42%, rgba(168,85,247,0.52), rgba(59,33,96,0.92))',
      accentHex: '#e9d5ff',
    };
  }
  if (cfg) {
    const meta = resolveCardVisualMeta(cfg);
    return {
      emblem: meta.emblem,
      rarityTierLabel: meta.rarityLabelZh,
      artBgGradient: meta.artBgGradient,
      accentHex: meta.accentHex,
    };
  }
  const fallbackRarity: CardRarityTier =
    deckSource === 'auction'
      ? 'gold'
      : deckSource === 'outer'
        ? 'blue'
        : deckSource === 'inner'
          ? 'green'
          : 'white';
  const pal = RARITY_PALETTE[fallbackRarity];
  return {
    emblem: category === 'monster' ? '👹' : category === 'treasure' ? '🔮' : '📜',
    rarityTierLabel: pal.zh,
    artBgGradient: pal.artBgGradient,
    accentHex: pal.accentHex,
  };
}
