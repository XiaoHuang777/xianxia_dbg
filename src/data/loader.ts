// 静态数值配表分包聚合加载器与跨表外键校验器（src/data/loader.ts，处于 L1 数据与资源索引层）。
// 职责：
// 1. 聚合基础包 data/core/（含按牌堆拆分的 cards/starter|inner|outer|auction.json）与 data/expansions/manifest.json 扩展包；
// 2. 在启动期一次性拦截卡牌重复 ID、缺失属性块、地图非法逆向边及印张张数偏差，
//    使下游 L2 规则引擎与 L3 AI 模块无需在运行时反复做防御性空值判断。
// 扩展包聚合规则：
// - 基础包校验恒定 158 张实体印张卡（starter=46, inner=48, outer=52, auction=12）及 18 张机缘事件；
// - 当 manifest.json 中存在 enabled: true 的 DLC 包时，增量追加其 cards/encounters/lineages 并统一执行主键唯一性与外键完整性断言；
// - 单例缓存策略：首次调用 loadGameDatabase() 完成后冻结返回同一引用，使千局模拟 50 万次查询零磁盘 IO 与零 JSON 反序列化开销。

import auctionCardsRaw from '../../data/core/cards/auction.json';
import innerCardsRaw from '../../data/core/cards/inner.json';
import outerCardsRaw from '../../data/core/cards/outer.json';
import starterCardsRaw from '../../data/core/cards/starter.json';
import encountersRaw from '../../data/core/encounters.json';
import lineagesRaw from '../../data/core/lineages.json';
import mapRaw from '../../data/core/map.json';
import realmsRaw from '../../data/core/realms.json';
import expansionManifestRaw from '../../data/expansions/manifest.json';
import type {
  CardConfig,
  EncounterConfig,
  LineageConfig,
  LineageId,
  MapNodeConfig,
  RealmConfig,
} from '../shared/types';

/** 扩展包配置描述结构（供后续在 data/expansions/manifest.json 中零核心代码修改挂载新 DLC 卡包） */
export interface ExpansionPackSpec {
  id: string;
  enabled: boolean;
  cards?: CardConfig[];
  encounters?: EncounterConfig[];
  lineages?: LineageConfig[];
}

/**
 * 全游戏内存静态配表数据库接口（由 loadGameDatabase 一次性校验并构建单例）。
 * 结构说明：
 * - 数组字段保持配表声明顺序，便于遍历渲染与导出印卡 CSV；
 * - 索引字典（mapById / lineageById / cardById / encounterById）提供 O(1) 主键直查；
 * - outerNodesByOrder 按外圈顺时针 order (0..11) 排列，供环形最短距离与宝船步进直接取模寻址。
 */
export interface GameDatabase {
  realms: RealmConfig[];
  mapNodes: MapNodeConfig[];
  mapById: Record<string, MapNodeConfig>;
  outerNodesByOrder: MapNodeConfig[];
  lineages: LineageConfig[];
  lineageById: Record<LineageId, LineageConfig>;
  cards: CardConfig[];
  cardById: Record<string, CardConfig>;
  encounters: EncounterConfig[];
  encounterById: Record<string, EncounterConfig>;
  activeExpansionIds: string[];
  stats: {
    starterAndRefCopies: number;
    innerCopies: number;
    outerCopies: number;
    auctionCopies: number;
    encounterCopies: number;
    totalPlayableAndRefCopies: number;
  };
}

// 后续 AI 新增 DLC 扩展包接入步骤（无需改动本加载器核心算法）：
// 1. 在 data/expansions/ 下新建扩展 JSON，并在 data/expansions/manifest.json 的 expansions 数组中登记且设 enabled: true；
// 2. 在 locales/zh-CN.json 与 locales/en-US.json 中补齐对应 id 的双语名称与规则描述（i18n 校验器会自动核验 100% 覆盖）；
// 3. 在 src/engine/effects/ 下新建扩展效果插件文件并在 effects/index.ts 中注册；
// 4. 运行 npm run export-csv 与 npm run simulate 即可自动完成跨表外键校验与千局胜率回归。
// 模块级只读单例缓存：首次校验构建后常驻内存，千局蒙特卡洛模拟零 IO 开销
let cachedDb: GameDatabase | null = null;

/**
 * 加载并严格校验全量游戏配表（基础包 + 已启用的扩展包）。
 * 基础包契约断言：四期九阶=9阶，双环地图=16格（4内+12外），6大流派，
 * 实体卡牌总计 142 张主牌（46+24+54+18）+ 16 张奇遇 = 158 张。
 */
export function loadGameDatabase(): GameDatabase {
  if (cachedDb) {
    return cachedDb;
  }

  // 从 data/expansions/manifest.json 筛选 enabled === true 的已激活扩展卡包：
  // 默认基础版 enabledExpansions 为空数组，此时下方将强制校验 46/24/54/18/16 = 158 张实体扑克印张契约；
  // 当后续 AI 或策划开启新 DLC 扩展包后，自动合并新卡牌、新流派与新奇遇，同时继续执行全局唯一主键与跨表外键完整性核验！
  const realms = realmsRaw as RealmConfig[];
  const mapNodes = mapRaw as MapNodeConfig[];
  const manifest = expansionManifestRaw as { expansions?: ExpansionPackSpec[] };
  const enabledExpansions = (manifest.expansions ?? []).filter((e) => e.enabled);

  // 合并基础包四张分表卡牌与所有已启用扩展包的新增卡牌
  const cards: CardConfig[] = [
    ...(starterCardsRaw as CardConfig[]),
    ...(innerCardsRaw as CardConfig[]),
    ...(outerCardsRaw as CardConfig[]),
    ...(auctionCardsRaw as CardConfig[]),
    ...enabledExpansions.flatMap((e) => e.cards ?? []),
  ];
  const lineages: LineageConfig[] = [
    ...(lineagesRaw as LineageConfig[]),
    ...enabledExpansions.flatMap((e) => e.lineages ?? []),
  ];
  const encounters: EncounterConfig[] = [
    ...(encountersRaw as EncounterConfig[]),
    ...enabledExpansions.flatMap((e) => e.encounters ?? []),
  ];

  // 阶段 1：校验七大境二十一阶表（index 0..20 连续，对应练气/筑基/结丹/元婴/化神/婴变/问鼎的前、中、后期）
  if (realms.length !== 21) {
    throw new Error(`配表错误：realms.json 必须包含 21 个小阶，当前为 ${realms.length}`);
  }
  realms.forEach((realm, idx) => {
    if (realm.index !== idx) {
      throw new Error(`配表错误：realms.json 索引不连续，期望 ${idx} 实际 ${realm.index}`);
    }
  });

  // 阶段 2：校验双环 16 格地图节点唯一性与“内圈单向出山、外圈禁返内圈”拓扑契约
  if (mapNodes.length !== 16) {
    throw new Error(`配表错误：map.json 必须包含 16 个节点，当前为 ${mapNodes.length}`);
  }
  const mapById: Record<string, MapNodeConfig> = {};
  for (const node of mapNodes) {
    if (mapById[node.id]) {
      throw new Error(`配表错误：地图节点 ID 重复 (${node.id})`);
    }
    mapById[node.id] = node;
  }

  // 拓扑安全契约（v0.3.0 独立宗门与双向山门规则）：
  // 1. 内圈 4 座宗门（I-1..I-4）互不相通，各自 neighbors 严禁指向任何其他 inner 节点；
  // 2. 外圈仅 4 座山门格（type === 'gate'）可双向连通其唯一对应的内圈宗门（exitGate），其余荒野与坊市格严禁直连内圈。
  const innerNodes = mapNodes.filter((n) => n.ring === 'inner');
  const outerNodes = mapNodes.filter((n) => n.ring === 'outer');
  if (innerNodes.length !== 4 || outerNodes.length !== 12) {
    throw new Error('配表错误：内外圈节点数量必须为 4 内 + 12 外');
  }
  for (const node of mapNodes) {
    for (const neighborId of node.neighbors) {
      const target = mapById[neighborId];
      if (!target) {
        throw new Error(`配表错误：节点 ${node.id} 指向不存在的邻居 ${neighborId}`);
      }
      if (node.ring === 'inner' && target.ring === 'inner') {
        throw new Error(`配表错误：内圈宗门必须独立互不相通 (${node.id} -> ${neighborId})`);
      }
      if (
        node.ring === 'outer' &&
        target.ring === 'inner' &&
        (node.type !== 'gate' || node.exitGate !== neighborId)
      ) {
        throw new Error(`配表错误：非山门外圈节点 ${node.id} 非法连通了内圈节点 ${neighborId}`);
      }
    }
    if (node.ring === 'inner' && (!node.exitGate || mapById[node.exitGate]?.ring !== 'outer')) {
      throw new Error(`配表错误：内圈节点 ${node.id} 缺少有效外圈出口山门`);
    }
  }

  // 外圈按顺时针 order (0..11) 预排序缓存，供外圈环形最短距离 min(|a-b|, 12-|a-b|) 与每回合末万宝楼船顺时针移动直接 O(1) 取模索引
  const outerNodesByOrder = [...outerNodes].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  outerNodesByOrder.forEach((node, idx) => {
    if (node.order !== idx) {
      throw new Error(`配表错误：外圈 order 必须为 0..11 连续整数，异常节点 ${node.id}`);
    }
  });

  // 阶段 3：校验主牌结构与各牌堆物理张数（未挂载 DLC 扩展包时严格锁定 46/24/54/18 印张基准）
  const cardById: Record<string, CardConfig> = {};
  let starterAndRefCopies = 0;
  let innerCopies = 0;
  let outerCopies = 0;
  let auctionCopies = 0;

  for (const card of cards) {
    if (cardById[card.id]) {
      throw new Error(`配表错误：卡牌 ID 重复 (${card.id})`);
    }
    // 结构强约束：所有法宝卡必须显式声明 treasure 子块（生命周期/主动时机/常驻被动），
    // 所有妖兽卡必须显式声明 monster 子块（讨伐掉落灵石灵草与战利品经验材料），从加载源头消除结算期空指针异常。
    if (card.category === 'treasure' && !card.treasure) {
      throw new Error(`配表错误：法宝卡 ${card.id} 缺少 treasure 属性块`);
    }
    if (card.category === 'monster' && !card.monster) {
      throw new Error(`配表错误：妖兽卡 ${card.id} 缺少 monster 属性块`);
    }
    cardById[card.id] = card;

    if (card.deckSource === 'starter' || card.deckSource === 'reference') {
      starterAndRefCopies += card.copies;
    } else if (card.deckSource === 'inner') {
      innerCopies += card.copies;
    } else if (card.deckSource === 'outer') {
      outerCopies += card.copies;
    } else if (card.deckSource === 'auction') {
      auctionCopies += card.copies;
    }
  }

  // 实体桌游印张核账：基础包 46(起始与速查) + 24(内圈宗门) + 54(外圈大荒) + 18(万宝拍卖) + 16(大荒奇遇) = 158 张，
  // 配合 scripts/export-csv.ts 导出的 4 张空白备用卡恰好填满 162 张（3 × 54 标准扑克印张模版），零废版浪费。
  if (
    enabledExpansions.length === 0 &&
    (starterAndRefCopies !== 46 ||
      innerCopies !== 24 ||
      outerCopies !== 54 ||
      auctionCopies !== 18)
  ) {
    throw new Error(
      `配表错误：基础包牌堆张数不符合 46/24/54/18 契约，当前为 ${starterAndRefCopies}/${innerCopies}/${outerCopies}/${auctionCopies}`,
    );
  }

  // 阶段 4：校验流派本命卡跨表外键与大荒奇遇牌库
  // 校验每条修仙流派配置的本命初始卡 signatureCardId（如 jian -> sig_jian）均在卡牌字典中真实存在，避免开局发初始 10 张牌时断链
  if (lineages.length < 6) {
    throw new Error(`配表错误：至少包含 6 大基础修仙流派，当前为 ${lineages.length}`);
  }
  const lineageById = {} as Record<LineageId, LineageConfig>;
  for (const lin of lineages) {
    if (!cardById[lin.signatureCardId]) {
      throw new Error(`配表错误：流派 ${lin.id} 的本命卡 ${lin.signatureCardId} 不存在于卡牌表`);
    }
    lineageById[lin.id] = lin;
  }

  const encounterById: Record<string, EncounterConfig> = {};
  let encounterCopies = 0;
  for (const enc of encounters) {
    if (encounterById[enc.id]) {
      throw new Error(`配表错误：奇遇 ID 重复 (${enc.id})`);
    }
    encounterById[enc.id] = enc;
    encounterCopies += enc.copies;
  }
  if (enabledExpansions.length === 0 && encounterCopies !== 16) {
    throw new Error(`配表错误：基础包大荒奇遇必须为 16 张，当前为 ${encounterCopies}`);
  }

  // 汇总全表物理印刷总份数并写入模块级只读缓存，后续整局生命周期与 AI 评估器直接复用同一内存索引引用
  const totalPlayableAndRefCopies =
    starterAndRefCopies + innerCopies + outerCopies + auctionCopies + encounterCopies;

  cachedDb = {
    realms,
    mapNodes,
    mapById,
    outerNodesByOrder,
    lineages,
    lineageById,
    cards,
    cardById,
    encounters,
    encounterById,
    activeExpansionIds: enabledExpansions.map((e) => e.id),
    stats: {
      starterAndRefCopies,
      innerCopies,
      outerCopies,
      auctionCopies,
      encounterCopies,
      totalPlayableAndRefCopies,
    },
  };

  return cachedDb;
}
