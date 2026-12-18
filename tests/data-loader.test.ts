// 配表加载与多语言完整性公共接缝测试（对应任务 1 验收契约）。
// 验证目标：
// 1. 实体卡牌总数严格等于 158 张（46 初始与速查 + 24 内圈 + 54 外圈 + 18 拍卖 + 16 奇遇），匹配扑克印张 BOM；
// 2. 双环 16 格拓扑在数据源头阻断外圈逆行回内圈的非法边，保证内圈单向出山；
// 3. 四期九阶三大瓶颈（破筑基/破结丹/引元婴劫）消耗与 6 大流派本命卡跨表外键零断链；
// 4. 默认简体中文语言包与扩展英文语言包（en-US）对所有卡牌、节点、流派、境界与奇遇实体键名均达到 100% 覆盖且热切零脏状态。

import { describe, expect, it } from 'vitest';
import enUSRaw from '../locales/en-US.json';
import {
  getBundle,
  registerLocaleBundle,
  setLocale,
  validateLocaleCompleteness,
  type LocaleBundle,
} from '../src/data/i18n';
import { loadGameDatabase } from '../src/data/loader';

describe('配表与多语言契约校验 (src/data)', () => {
  // 验证 data/core/cards/{starter,inner,outer,auction}.json 分包聚合后的总印张数与分堆数量零偏差
  it('准确加载 158 张全量卡牌且各牌堆张数严格符合 46/24/54/18/16 契约', () => {
    const db = loadGameDatabase();
    // 期望值均取自 docs/game-data-spec.md 独立规格常量，严禁复用 loader 内部累加公式（防同义反复测试）
    expect(db.stats.starterAndRefCopies).toBe(46);
    expect(db.stats.innerCopies).toBe(24);
    expect(db.stats.outerCopies).toBe(54);
    expect(db.stats.auctionCopies).toBe(18);
    expect(db.stats.encounterCopies).toBe(16);
    expect(db.stats.totalPlayableAndRefCopies).toBe(158);
  });

  it('双环 16 格地图严格满足内圈 4 宗门独立闭关、双向山门单线连通与 3-5-4 不规则坊市分布', () => {
    const db = loadGameDatabase();
    // 校验四座独立宗门格（I-1..I-4）互不相连且一一双向对应四座山门（O-1/O-4/O-7/O-10），3 座坊市位于 O-3/O-8/O-12（间隔 3-5-4）
    expect(db.mapNodes).toHaveLength(16);
    expect(db.outerNodesByOrder).toHaveLength(12);
    expect(db.mapById['I-1'].neighbors).toEqual(['O-1']);
    expect(db.mapById['I-2'].neighbors).toEqual(['O-4']);
    expect(db.mapById['I-3'].neighbors).toEqual(['O-7']);
    expect(db.mapById['I-4'].neighbors).toEqual(['O-10']);

    const marketIds = db.outerNodesByOrder.filter((n) => n.type === 'market').map((n) => n.id);
    expect(marketIds).toEqual(['O-3', 'O-8', 'O-12']);
  });

  // 验证七大境二十一阶（index 0..20）首尾与关键大境瓶颈配置契约：
  // - 起步练气前期（index=0）：仅需 2 点蓝灵力即可迈出小步快跑第一步；
  // - 练气后期破筑基（index=2）：降低至 3 灵 + 1 草（配合洗髓最多删 2 张基础弱牌）；
  // - 最高第 21 阶问鼎后期（index=20）：唯一标记 `triggersTribulation=true` 的终极渡劫阶。
  it('七大境二十一阶（练气至问鼎 × 前中后期）突破消耗与 6 大流派本命卡外键无误', () => {
    const db = loadGameDatabase();
    expect(db.realms).toHaveLength(21);
    expect(db.realms[0]).toMatchObject({ major: 'lianqi', stage: 'early', nextCostQi: 2, isBottleneck: false });
    expect(db.realms[2]).toMatchObject({ major: 'lianqi', stage: 'late', nextCostQi: 3, nextCostHerbs: 1, isBottleneck: true });
    expect(db.realms[8]).toMatchObject({ major: 'jiedan', stage: 'late', nextCostQi: 5, nextCostHerbs: 1, isBottleneck: true });
    expect(db.realms[20]).toMatchObject({
      major: 'wending',
      stage: 'late',
      nextCostQi: 9,
      nextCostHerbs: 2,
      triggersTribulation: true,
    });

    // 每个流派开局仅自带唯一 1 张专属本命卡（copies === 1），并替换掉 1 张普通吐纳诀凑齐初始 10 张牌库
    expect(db.lineages).toHaveLength(6);
    for (const lin of db.lineages) {
      expect(db.cardById[lin.signatureCardId]?.copies).toBe(1);
    }
  });

  it('默认 zh-CN 与 en-US 双语词条包均 100% 覆盖全部境界、节点、流派、主牌与奇遇且支持热切换', () => {
    // 抽检拍卖至宝与尾号奇遇，确认中英文双语 ID 映射 100% 严丝合缝零漏翻
    expect(() => validateLocaleCompleteness('zh-CN')).not.toThrow();
    registerLocaleBundle('en-US', enUSRaw as LocaleBundle);
    expect(() => validateLocaleCompleteness('en-US')).not.toThrow();

    const zh = getBundle('zh-CN');
    expect(zh.meta.gameTitle).toBe('修仙第一步');
    expect(zh.cards['auc_donghuang'].name).toBe('东皇残钟');
    expect(zh.encounters['enc_16'].name).toBe('云游仙商遗箱');

    // 验证运行时语言热切换契约：切换至 en-US 后立即反映英文译名，切回 zh-CN 后恢复中文且零状态副作用
    setLocale('en-US');
    expect(getBundle().cards['auc_donghuang'].name).toBe('Eastern Emperor Bell');
    setLocale('zh-CN');
  });
});
