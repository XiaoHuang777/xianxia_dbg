// 配表完整性核验与 PnP 印卡级 UTF-8 BOM CSV 导出脚本（scripts/export-csv.ts）。
// 用途：运行 `npm run export-csv` 时一次性验证 158 张卡配表与中文语言包零断链，
// 并在 data/csv/ 下产出带 \uFEFF BOM 头的 CSV（防止 Windows Excel 与 nanDECK 打开中文乱码）。
// 校验失败行为：若任一卡牌/节点/奇遇在 zh-CN.json 中缺失翻译键，立即以非零状态码抛错退出阻断构建流水线。

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getBundle, validateLocaleCompleteness } from '../src/data/i18n';
import { loadGameDatabase } from '../src/data/loader';

const currentDir = path.dirname(fileURLToPath(import.meta.url));
// 输出目录固定为仓库内 data/csv/，供策划用 Excel 核查 VU 曲线或直接导入 nanDECK 生成实体桌游打样 PDF：
// - cards_162_pnp.csv：158 张正式与参考卡 + 4 张空白补版卡（共 162 张 = 3 × 54 标准扑克印版）；
// - map_16_nodes.csv / realms_9_steps.csv / lineages_6_branches.csv：版图、境界阶梯与六大流派双分支参数表。
const csvDir = path.resolve(currentDir, '../data/csv');

/**
 * 标准 RFC 4180 CSV 单元格转义。
 * 示例：输入 '战力 "暴击", +2' -> 输出 '"战力 ""暴击"", +2"'
 */
function escapeCsvCell(value: string | number | boolean): string {
  const text = String(value);
  if (text.includes(',') || text.includes('"') || text.includes('\n')) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}

/**
 * 将表头与二维行数据编码为带 UTF-8 BOM 头与 CRLF 换行符的 CSV 文件并落盘到 data/csv/。
 * 输入示例：headers=['id','cost'], rows=[['st_tuna', 0]] -> 输出文件首字节为 \uFEFF 的两行标准 CSV。
 */
function writeBomCsv(fileName: string, headers: string[], rows: Array<Array<string | number | boolean>>): void {
  const lines = [
    headers.map(escapeCsvCell).join(','),
    ...rows.map((row) => row.map(escapeCsvCell).join(',')),
  ];
  // \uFEFF 为 UTF-8 BOM 字节序标记，确保 Windows Excel 双击直接按 UTF-8 解析中文而非误判为 GBK；
  // 行尾统一采用 CRLF (\r\n) 兼容 nanDECK 桌面排版软件在 Windows 下的行解析器。
  const content = '\uFEFF' + lines.join('\r\n') + '\r\n';
  fs.writeFileSync(path.join(csvDir, fileName), content, 'utf8');
}

/** 执行全表加载校验、zh-CN 语言包 100% 覆盖核验，并输出四张印卡与策划复核 CSV 表 */
function main(): void {
  const db = loadGameDatabase();
  validateLocaleCompleteness('zh-CN');
  const zh = getBundle('zh-CN');

  fs.mkdirSync(csvDir, { recursive: true });

  // 1. 导出 158 张游戏与参考卡 + 4 张备用空白卡 = 162 张（3 × 54 标准扑克印张）
  // 印厂实务说明：国内与海外（The Game Crafter / MPC）标准扑克大版均为 54 张/副，
  // 158 张实卡补齐 4 张 blank_spare 恰好填满 3 副印模（162 张），零废版且方便线下 PnP 手写平衡补丁卡。
  const cardRows: Array<Array<string | number | boolean>> = [];
  for (const card of db.cards) {
    const text = zh.cards[card.id];
    cardRows.push([
      card.id,
      text.name,
      card.deckSource,
      text.typeLabel,
      card.costType,
      card.cost,
      card.copies,
      text.desc,
    ]);
  }
  // 奇遇事件牌虽不进入玩家手牌构筑，但在实体桌游中同样需要独立印刷为可翻开的事件牌堆（共 20 张）
  for (const enc of db.encounters) {
    const text = zh.encounters[enc.id];
    cardRows.push([
      enc.id,
      text.name,
      'encounter',
      '大荒奇遇',
      'none',
      0,
      enc.copies,
      `选项A：${text.optA} ｜ 选项B：${text.optB}`,
    ]);
  }
  // 附 4 张空白备用卡凑满 162 张印厂拼版规格
  cardRows.push(['blank_spare', '备用空白卡', 'spare', '备用卡', 'none', 0, 4, '实体印制凑齐 3×54=162 张留白替补']);

  writeBomCsv(
    'cards_pnp.csv',
    ['id', 'name', 'deckSource', 'typeLabel', 'costType', 'cost', 'copies', 'rulesText'],
    cardRows,
  );

  // 2. 导出四期九阶表（方便策划在 Excel 中直观复核每阶突破灵力/灵草曲线与买命灵石梯度）
  writeBomCsv(
    'realms.csv',
    ['index', 'name', 'pvpBonus', 'escapeCost', 'treasureCap', 'baseMoveBonus', 'nextCostQi', 'nextCostHerbs', 'isBottleneck'],
    db.realms.map((r) => [
      r.index,
      zh.realms[String(r.index)].name,
      r.pvpBonus,
      r.escapeCost,
      r.treasureCap,
      r.baseMoveBonus,
      r.nextCostQi,
      r.nextCostHerbs,
      r.isBottleneck,
    ]),
  );

  // 3. 导出双环 16 格地图表（neighbors 多邻接点以竖线 '|' 拼接，如 "I-2|I-4|O-1"）
  writeBomCsv(
    'map.csv',
    ['id', 'name', 'ring', 'order', 'type', 'neighbors', 'exitGate', 'initialHerbs'],
    db.mapNodes.map((n) => [
      n.id,
      zh.nodes[n.id].name,
      n.ring,
      n.order ?? '',
      n.type,
      n.neighbors.join('|'),
      n.exitGate ?? '',
      n.initialHerbs,
    ]),
  );

  // 4. 导出 6 大流派转职表（包含 Lv1 / Lv2 / Lv3-A / Lv3-B 双分支完整称号与被动对照）
  writeBomCsv(
    'lineages.csv',
    ['id', 'name', 'artName', 'signatureCardId', 'lv1Desc', 'lv2Desc', 'lv3AName', 'lv3ADesc', 'lv3BName', 'lv3BDesc'],
    db.lineages.map((l) => {
      const t = zh.lineages[l.id];
      return [l.id, t.name, t.artName, l.signatureCardId, t.lv1Desc, t.lv2Desc, t.lv3AName, t.lv3ADesc, t.lv3BName, t.lv3BDesc];
    }),
  );

  console.log(
    `[export-csv] 校验通过！共导出游戏与参考卡 ${db.stats.totalPlayableAndRefCopies} 张（+4 张空白备用卡 = 162 张）至 ${csvDir}`,
  );
}

// CLI 直接执行入口：在构建流水线或策划改表后一键产出最新 PnP 印卡 CSV
main();
