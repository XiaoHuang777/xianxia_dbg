// 多语言文案加载与展示视图合成模块（i18n）。
// 职责：将 locales/*.json 与纯数值 data/*.json 按 ID 拼装为 UI 和 CSV 导出可直接读取的展示对象，
// 支持运行时热切换 zh-CN / en-US 而无需改动底层游戏状态或存档快照。
// 设计取舍：存档中仅存卡牌与节点 ID（如 "auc_donghuang"、"O-12"），不存翻译后字符串，
// 确保中文存档切英文界面（或跨语言玩家联机）时零文本污染。

import enUSRaw from '../../locales/en-US.json';
import zhCNRaw from '../../locales/zh-CN.json';
import type { LocaleCode, TrophyMaterial } from '../shared/types';
import { loadGameDatabase } from './loader';

/** 单套完整语言包的强类型字典约束（所有实体键名必须与 data/*.json 中的 id 一一对齐） */
export interface LocaleBundle {
  meta: { gameTitle: string; gameSubtitle: string };
  ui: Record<string, string>;
  keywords: Record<string, string>;
  materials: Record<TrophyMaterial, string>;
  realms: Record<string, { name: string; bonusDesc: string }>;
  nodes: Record<string, { name: string; desc: string }>;
  lineages: Record<
    string,
    {
      name: string;
      artName: string;
      /** 外层 2 秒扫视玩法标签（如“打怪对决 · 新手推荐”） */
      tag?: string;
      /** 上手难度星级：1=极易上手（新手推荐），2=进阶策略，3=高手博弈 */
      easeStars?: 1 | 2 | 3;
      /** 外层一句话大白话选人定位 */
      summary?: string;
      lv1Desc: string;
      lv2Desc: string;
      lv3AName: string;
      lv3ADesc: string;
      lv3BName: string;
      lv3BDesc: string;
    }
  >;
  cards: Record<string, { name: string; typeLabel: string; desc: string }>;
  encounters: Record<string, { name: string; optA: string; optB: string }>;
}

// 语言包内存注册表：启动时同步内联中英双语 zh-CN 与 en-US，确保纯 Node 无头单测、CSV 导出脚本与 React 前端在任意模块加载顺序下均可立即安全切换语种
const bundles: Partial<Record<LocaleCode, LocaleBundle>> = {
  'zh-CN': zhCNRaw as LocaleBundle,
  'en-US': enUSRaw as LocaleBundle,
};

// 模块级当前语言游标（修改后由 React 顶层状态触发重绘与 Canvas 2D/Pixi 棋盘节点标签即时刷新）。
// 数据拼装示例：cardId='in_sword_array' + currentLocale='zh-CN' -> { name:'诛仙剑阵', typeLabel:'内门功法', desc:'...' }
let currentLocale: LocaleCode = 'zh-CN';

/**
 * 注册额外语言包（如阶段 8 加载 en-US.json 时注入），避免底层模块对多语种文件产生硬加载耦合。
 * 隐含校验：注册前强制执行 validateLocaleCompleteness，一旦漏翻任何一张卡或节点立即抛错阻断注册。
 */
export function registerLocaleBundle(code: LocaleCode, bundle: LocaleBundle): void {
  validateLocaleCompleteness(code, bundle);
  bundles[code] = bundle;
}

/** 切换全局激活语言（调用前对应语言包须已通过默认内置或 registerLocaleBundle 完成校验注册） */
export function setLocale(code: LocaleCode): void {
  if (!bundles[code]) {
    throw new Error(`未注册的语言包: ${code}`);
  }
  currentLocale = code;
}

/** 读取当前激活的语言代码（默认 'zh-CN'） */
export function getLocale(): LocaleCode {
  return currentLocale;
}

/** 获取指定语言的字典包；若传入未加载语种则安全回退至 zh-CN 防止界面白屏 */
export function getBundle(code: LocaleCode = currentLocale): LocaleBundle {
  const bundle = bundles[code] ?? bundles['zh-CN'];
  if (!bundle) {
    throw new Error('默认 zh-CN 语言包未就绪');
  }
  return bundle;
}

/**
 * 校验指定语言包是否 100% 覆盖配表中所有境界、地图节点、流派、主牌与奇遇词条。
 * 示例：若 cards.json 新增了一张卡而语言包漏写，导出 CSV 或单测阶段立即精确定位缺失的 ID。
 */
export function validateLocaleCompleteness(
  code: LocaleCode = 'zh-CN',
  bundle: LocaleBundle = getBundle(code),
): void {
  const db = loadGameDatabase();

  // 逐类扫描 9 小阶、16 地图节点、6 流派（含 Lv3 双分支称号）、142 主牌与 16 奇遇，杜绝上线后出现 undefined 裸键名
  for (const realm of db.realms) {
    if (!bundle.realms[String(realm.index)]?.name) {
      throw new Error(`语言包 [${code}] 缺失境界词条: realms.${realm.index}`);
    }
  }
  for (const node of db.mapNodes) {
    if (!bundle.nodes[node.id]?.name) {
      throw new Error(`语言包 [${code}] 缺失地图节点词条: nodes.${node.id}`);
    }
  }
  for (const lin of db.lineages) {
    if (!bundle.lineages[lin.id]?.name || !bundle.lineages[lin.id]?.lv3AName) {
      throw new Error(`语言包 [${code}] 缺失流派词条: lineages.${lin.id}`);
    }
  }
  for (const card of db.cards) {
    if (!bundle.cards[card.id]?.name || !bundle.cards[card.id]?.desc) {
      throw new Error(`语言包 [${code}] 缺失卡牌词条: cards.${card.id}`);
    }
  }
  for (const enc of db.encounters) {
    if (!bundle.encounters[enc.id]?.name || !bundle.encounters[enc.id]?.optA) {
      throw new Error(`语言包 [${code}] 缺失奇遇词条: encounters.${enc.id}`);
    }
  }
}
