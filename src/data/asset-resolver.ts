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

import type { CardCategory, DeckSource, LineageId } from '../shared/types';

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

/** 解析星图罗盘底层画卷、主殿/牌桌仙山云海全屏背景或宝船图标 URL（对应 public/assets/board/<key>.webp|.png） */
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
 * 为尚未放入手绘立绘的卡牌提供国风程序化纹章与渐变视觉主题（确保无外部图片时依然拥有鲜明高级的东方修仙辨识度）。
 * 输出包含：中央矢量徽记符号、立绘窗背景辉光渐变色与流派/牌堆品阶色。
 */
export interface ProceduralCardVisual {
  emblem: string;
  rarityTierLabel: string;
  artBgGradient: string;
  accentHex: string;
}

// 程序化品阶配色与纹章映射规则（当 public/assets/cards/ 下尚未放入对应手绘 WebP 立绘时自动生效）：
// - 剑道/本命飞剑系：冰青辉光 (#38bdf8) + ⚔ 剑徽；
// - 外圈大荒妖兽系：赤煞血光 (#fb7185) + 🐉 凶兽徽；
// - 万宝坊市拍卖系：帝王鎏金 (#fbbf24) + 🔔/📜 仙珍徽；
// - 常驻护身法宝系：琥珀铜金 (#f59e0b) + 💠 灵宝徽。
export function getProceduralCardVisual(
  cardId: string,
  deckSource: DeckSource,
  category: CardCategory,
): ProceduralCardVisual {
  // 0. 对手未翻开的暗藏纳戒战斗法宝与宗门遁令系专属纹章（统一采用明亮天青/紫晶玉石渐变，告别沉闷纯黑底）
  if (cardId === 'hidden_treasure') {
    return {
      emblem: '❓',
      rarityTierLabel: '暗藏纳戒',
      artBgGradient: 'radial-gradient(circle at 50% 42%, rgba(168,85,247,0.52), rgba(59,33,96,0.92))',
      accentHex: '#e9d5ff',
    };
  }
  if (cardId === 'in_jinchan' || cardId === 'out_xukong') {
    return {
      emblem: '令牌',
      rarityTierLabel: deckSource === 'outer' ? '虚空遁宝' : '宗门符令',
      artBgGradient: 'radial-gradient(circle at 50% 42%, rgba(52,211,153,0.48), rgba(19,83,74,0.92))',
      accentHex: '#6ee7b7',
    };
  }
  // 1. 优先识别六大流派专属本命卡与大荒妖兽卡
  if (cardId === 'sig_jian' || cardId.includes('jian') || cardId.includes('chixiao')) {
    return {
      emblem: '⚔',
      rarityTierLabel: deckSource === 'auction' ? '仙阶至宝' : '剑道秘传',
      artBgGradient: 'radial-gradient(circle at 50% 42%, rgba(56,189,248,0.52), rgba(22,78,108,0.92))',
      accentHex: '#7dd3fc',
    };
  }
  if (category === 'monster') {
    return {
      emblem: '🐉',
      rarityTierLabel: '大荒凶兽',
      artBgGradient: 'radial-gradient(circle at 50% 42%, rgba(251,113,133,0.48), rgba(92,28,48,0.92))',
      accentHex: '#fda4af',
    };
  }
  if (deckSource === 'auction') {
    return {
      emblem: category === 'treasure' ? '🔔' : '📜',
      rarityTierLabel: '万宝仙珍',
      artBgGradient: 'radial-gradient(circle at 50% 38%, rgba(251,191,36,0.55), rgba(102,64,18,0.92))',
      accentHex: '#fde047',
    };
  }
  if (category === 'treasure') {
    return {
      emblem: '💠',
      rarityTierLabel: deckSource === 'outer' ? '古修灵宝' : '宗门法器',
      artBgGradient: 'radial-gradient(circle at 50% 42%, rgba(245,158,11,0.46), rgba(88,56,20,0.92))',
      accentHex: '#fcd34d',
    };
  }
  if (deckSource === 'outer') {
    return {
      emblem: '☯',
      rarityTierLabel: '大荒神通',
      artBgGradient: 'radial-gradient(circle at 50% 42%, rgba(192,132,252,0.46), rgba(66,40,104,0.92))',
      accentHex: '#e9d5ff',
    };
  }
  if (deckSource === 'inner') {
    return {
      emblem: '✦',
      rarityTierLabel: '内门功法',
      artBgGradient: 'radial-gradient(circle at 50% 42%, rgba(45,212,191,0.48), rgba(20,82,88,0.92))',
      accentHex: '#5eead4',
    };
  }
  return {
    emblem: '气',
    rarityTierLabel: '吐纳筑基',
    artBgGradient: 'radial-gradient(circle at 50% 42%, rgba(125,211,252,0.42), rgba(27,77,94,0.92))',
    accentHex: '#bae6fd',
  };
}
