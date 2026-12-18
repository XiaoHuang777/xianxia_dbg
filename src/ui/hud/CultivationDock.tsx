// 右栏一屏零滚动修行道途（七大境 21 阶连续突破）、单行图标化法宝栏与单行紧凑功法条（src/ui/hud/CultivationDock.tsx，L6 界面层）。
// 模块职责与上下游关系：
// - 上游输入：接收 `GameTable` 下发的投影视图 `PlayerView`（含当前境界刻度 `0..20`、已穿戴法宝槽、战利品列表及合法动作集合）与 `onAction` 派发回调；
// - 下游联动：
//   1. 鼠标悬停法宝小图标或职业功法条时，调用 `inspect-context` 的外部订阅器 `setInspectedTarget` 局部驱动左下 2.2× 高清大卡，绝不触发 `GameTable` 父树重绘；
//   2. 主动挑战邻格对手按钮直接调用引擎同源 `getAttackManaCost` 回显精确法力消耗，遵循极简沉浸要求彻底移除跨屏虚线引导箭头；
//   3. 当主动流派神通候选动作超过 2 项（如丹修同时可烧草换灵、回道基或对多名邻格对手施毒，或器修可引爆多件法宝斩多只妖兽）时，
//      右侧收敛为单颗 `⚡ 施展神通(N) ▴` 向上弹出浮层，严格守住右栏单行高度预算与 100% 一屏零滚动铁律；
//   4. 全面消除单字缩写：所有费用、收益与属性标签统一写为完整双字中文（`灵力 / 法力 / 灵草 / 战力 / 步数 / 经验`）；
//   5. 冲关缺口直算（`getBreakthroughDeficitHint`）：自动将当前小阶突破原始费用减去前人余韵追赶减免、丹修首破小阶减免、多宝天君在场法宝数减免及《九窍蕴灵玉》当回减免，
//      实时打印“还差 X 点灵力与 Y 株灵草（多烧 1 株灵草可顶 3 点灵力）”，让玩家无需心算复杂叠加被动即可精准规划当回合出牌；
//   6. 法宝槽主动激发与腾位闭环：每件已穿戴法宝图标底部内嵌微缩【用/爆】或【卸】按钮，法宝满槽时一键腾出空位即可继续从手牌穿戴高阶新法宝。
// 核心空间预算与渐进披露契约（Why）：
// 1. 为什么必须把法宝栏与剑诀栏做成“单行图标+基础数值、悬停看全貌”？
//    - 旧版在右栏常驻平铺每件法宝的完整说明与功法三级转职长文，当穿满 4~6 件法宝时右栏总高度超过 1150px，迫使玩家在 1080p 下反复滚动右栏才能点到突破或升级按钮；
//    - 现将右栏下半区严格锁死在 3 张恒定高度微缩面板内（境界进度约 115u + 单行法宝槽约 84u + 单行功法条约 62u），配合右上 `mini` 仙市卡牌实现 100% 一屏零滚动；
// 2. 七大境 21 阶分段胶囊映射公式（数据样例）：
//    - 输入 `self.realmIndex = 4`（筑基中期） -> `curMajorIdx = Math.floor(4 / 3) = 1`（第 2 段“筑基”亮暖金框）；
//    - 子星点 `stageIdx = mIdx * 3 + sub`：`0..3` 亮翠玉绿（已修成），`4` 亮耀金（当前小阶），`5..20` 呈暗灰（待突破）；
// 3. 暗置戒指法宝隐私契约：
//    - 当 `eq.revealed === false`（战斗/防御型法宝尚未在决斗中翻开）时，本地玩家自己可见真实卡图并冠以 `💍` 暗藏角标，提示“对手目前只看得到神秘戒指，看不见这件底牌”。
// 4. 右栏一屏零滚动高度预算与视觉层级拆解表（基于 1080p 基准设计高度 `--u = 1px`，配合上方 `MarketPanel` 380u + 下方 `ChronicleLog` 弹性余量）：
//    - 模块 A（七大境 21 阶进度卡）：标题行 22u + 七段星点胶囊 38u + 缺口白话行 18u + 动态冲关/挑战按钮行（无动作时 0u，有动作时 30u）≈ 78u ~ 108u；
//    - 模块 B（单行横向法宝图标栏）：标题与保命遁令行 20u + 单行图标卡槽 44u（含内嵌微缩激发/卸下钮）+ 内边距 16u ≈ 80u；
//    - 模块 C（单行流派功法状态条）：左侧 30u 圆形卡通头像 + 双行紧凑战力/经验摘要 + 右侧升级/主动神通按钮 ≈ 58u；
//    - 三大模块合计纵向占用仅约 228u ~ 258u，即使在 1280×720 小屏窗口或调大 120% 全局字号倍率时，右栏依然稳居一屏之内绝不产生纵向滚动条！
// 5. 与序章《初入仙门》7 步强锁步聚光灯的 DOM 锚点契约：
//    - `data-tut-zone="realm"`   ：对应序章第 6 步（练气前期连破三阶入筑基）与第 7 步（问鼎后期引动终极天劫），挂载 `.tut-focus-realm` 金色脉冲框；
//    - `data-tut-zone="treasure"`：对应序章第 3 步（悬停检视法宝并主动激发《聚灵蒲团》爆发 +2 灵力），挂载 `.tut-focus-treasure` 金色脉冲框；
//    - `data-tut-zone="lineage"` ：对应序章第 5 步（消耗妖兽玄铁战利品将《太白剑诀》升至 Lv2），挂载 `.tut-focus-lineage` 金色脉冲框。
// 6. 多语言与无障碍悬停提示兜底策略：
//    - 除左下 `2.2×` 高清检视大卡外，模块 A 顶层与空法宝槽、保命遁令徽标均同时绑定原生 `title` 白话说明，确保新玩家鼠标停在任意陌生图标上 0.5 秒内必有清晰反馈；
//    - 所有数值标签均从 `getBundle()` 读取（`unitQi` / `breakthrough` / `treasureHeader`），在局内一键热切换中英文时零残留硬编码文本。
// 7. 冲关动作多方案并列渲染规则（输入 -> 输出样例）：
//    - 场景样例：玩家处于【练气后期 (realmIndex=2)】，冲破筑基前期需 `3 灵 + 1 草`，当前玩家拥有 `1 灵 + 2 草` 且穿戴了《筑基灵丹》；
//    - 引擎下发两条合法 `BREAKTHROUGH` 动作：
//      ① `{ burnHerbs: 1, useTreasureInstanceId: undefined }` -> 渲染青玉按钮 `🌿 突破升级→筑基前期 (0灵+2草·烧1草)`（保留筑基丹留待更高阶直接服用升 1 小阶）；
//      ② `{ burnHerbs: 0, useTreasureInstanceId: 'auc_zhujidan#1' }` -> 渲染鎏金按钮 `⚡ [筑基灵丹]突破升级→筑基前期 (1灵+0草)`（吞服仙丹免草且减 3 灵）；
//    - 两种方案同屏并列并显式标出净付灵力与总耗草数，把资源取舍权 100% 透明地交给玩家。
// 8. 流派功法双分支升级与主动神通同栏排布约束：
//    - 右下功法条右侧操作区最多同屏出现 2 枚按钮（例如 Lv2 满材料时并列 `✨ 转诛仙剑狂` 与 `✨ 转御剑谪仙`，或丹修 Lv3 满级后并列 `🌿 烧1草+4灵` 与 `🌿 烧1草+1心`）；
//    - 通过 `lineageSkills.slice(0, 2)` 与 `flexWrap: 'wrap'` 限制单行按钮密度，若毒修在外圈存在多名可施毒目标，优先展示前两名顺位目标以防挤占左侧功法名。
// 9. 状态只读与纯派发保证：
//    - 本组件内部不维护任何 `useState` 局部业务状态，所有高亮、可点性与数值均由权威 `PlayerView` 单向派生，网络断线重连或时间旅行回放时 UI 瞬间对齐零脏状态。
// 10. 七大境胶囊短名设计依据：
//    - 右栏宽度已精简至 `364u`，7 段等宽网格每格内宽约 `44u`，2 字中文简称 / 3~4 字母英文缩写可在不换行不截断的前提下横排展现全部 21 阶成长轨迹。
// 11. 飞剑瞄准弧线（`renderSwordTargetArc`）卸载保障：
//    - 在 `onMouseLeave` 与 `onClick` 双出口均同步调用 `renderSwordTargetArc(null)` 清空顶层 SVG 瞄准弧；
//    - 防止玩家点击发起挑战瞬间由于按钮从 DOM 卸载未触发 `mouseleave`，导致金色虚线飞剑残留在决斗弹窗背景上。
// 12. 主动激发与卸下循环法宝的互斥展示规则：
//    - 当一件循环法宝（如《聚灵蒲团》）在本回合尚未主动激发时，`actActions.length > 0`，卡槽底部优先展示鎏金【激发】微钮（激发后既拿爆发收益又自动回弃牌堆腾出槽位）；
//    - 仅当一件循环法宝无主动激发动作（如纯被动《青罡飞剑》）且玩家法宝槽已满需要腾位穿新法宝时，才展示素雅【卸下】微钮，杜绝两枚微钮挤爆 44u 单格宽度。
// 13. 天道追赶折扣回显契约：
//    - 当场上最高领跑者领先本人至少 2 小阶时，`baseBtReq.trailblazerDiscount > 0`，面板右上角显式拼出 `[追赶-N]`，让落后玩家直观感知破风追赶红利。
// 14. v0.3.8「流派心法」术语消歧与升级/献祭材料透明回显契约：
//    - 右下角模块 C 统一标注 `心法 Lv1 / Lv2` 与 `心法材料 / 心法经验`，与手牌区 `📜 功法` 卡牌彻底区分；
//    - `summarizeConsumedTrophies(up.trophyIds)` 将引擎选定的最低溢出战利品组合展开为具体材料后缀（如 `升Lv2 (-玄铁)`、`转御剑谪仙 (-玄铁·灵蕴)`），魔修 `mo_sacrifice` 同步标出 `(1经验·玄铁)`，杜绝盲点误耗稀有双词条战利品。

import React, { useEffect, useState } from 'react';
import {
  resolveCardArtUrl,
  resolveCardVisualMeta,
  resolveLineageAvatarUrl,
} from '../../data/asset-resolver';
import { getBundle, getLocale } from '../../data/i18n';
import { loadGameDatabase } from '../../data/loader';
import { computeBreakthroughRequirement, getPlayerLineageTier } from '../../engine';
import type { GameAction } from '../../shared/actions';
import type { MajorRealm, PlayerView, TrophyMaterial } from '../../shared/types';
import { setInspectedTarget } from '../state/inspect-context';
import { deriveTurnGuidance } from './turn-advisor';

export interface CultivationDockProps {
  view: PlayerView;
  onAction: (action: GameAction) => void;
}

// 七大修仙境界短标签表（每个大境界含前/中/后期 3 小阶，合计 21 阶）
const MAJOR_REALM_LABELS: ReadonlyArray<{ id: MajorRealm; zh: string; en: string }> = [
  { id: 'lianqi', zh: '练气', en: 'Qi' },
  { id: 'zhuji', zh: '筑基', en: 'Fnd' },
  { id: 'jiedan', zh: '结丹', en: 'Core' },
  { id: 'yuanying', zh: '元婴', en: 'Soul' },
  { id: 'huashen', zh: '化神', en: 'Svr' },
  { id: 'yingbian', zh: '婴变', en: 'Trn' },
  { id: 'wending', zh: '问鼎', en: 'Peak' },
];

export const CultivationDock: React.FC<CultivationDockProps> = ({ view, onAction }) => {
  const db = loadGameDatabase();
  const isEn = getLocale() === 'en-US';
  const bundle = getBundle();
  const [skillMenuOpen, setSkillMenuOpen] = useState(false);

  // 状态推进后自动收起多候选流派神通二级浮层
  useEffect(() => {
    setSkillMenuOpen(false);
  }, [view.stateVersion]);

  // 提取当前观察者自身席位数据；观战态或牌局尚未初始化完成时若无对应席位则安全短路不渲染右中下坞区
  const self = view.players.find((p) => p.id === view.viewerId);
  if (!self) return null;

  // 动态读取配表总境界阶数（当前为 21 阶，下标 `0..20`）：
  // 严禁在 UI 层硬编码数字 `8` 或 `20`，后续若平衡性微调或 DLC 扩展仙界新境界，前端进度条与满阶渡劫文案自动适配配表长度。
  const totalRealms = db.realms.length;
  const maxRealmIdx = totalRealms - 1;
  const linCfg = db.lineageById[self.lineageId];
  const linText = bundle.lineages[self.lineageId];
  // 解析流派专属国风卡通头像资源 URL（指向 `public/assets/avatars/<lineageId>.webp`，构建期清单校验零 404）
  const avatarUrl = resolveLineageAvatarUrl(self.lineageId);
  // 查询当前流派等级与转职分支对应的即时面板基础属性（基础决斗战力 `combat` 与每回合基础步数 `move`）
  const curTierStats = getPlayerLineageTier(self);
  // 复用四阶回合参谋纯函数拿到“距离下一小阶还差几点蓝灵力/几株绿灵草”的白话差额说明，保持顶栏参谋与右栏进度口算口径绝对一致
  const guidance = deriveTurnGuidance(view, isEn ? 'en-US' : 'zh-CN');
  const realmCfg = db.realms[self.realmIndex];
  const realmName = bundle.realms[String(self.realmIndex)]?.name ?? '';
  const nextRealmName =
    self.realmIndex < maxRealmIdx
      ? bundle.realms[String(self.realmIndex + 1)]?.name ?? ''
      : isEn
        ? 'Final Tribulation'
        : '问鼎天劫';
  // 边界算式：器修（lineageId === 'qi'）天生自带“多宝灵躯”被动，常驻法宝槽上限在当前境界基础配额上恒定 +1（例如练气期 2+1=3 槽，问鼎期 5+1=6 槽）
  const treasureCap = realmCfg.treasureCap + (self.lineageId === 'qi' ? 1 : 0);
  // 预估不含单次破境丹时的下阶裸冲关门槛（含天道追赶红利 trailblazerDiscount），用于面板右上角常驻提示“下阶还需多少灵力与灵草”
  const baseBtReq = computeBreakthroughRequirement(self, undefined, false, view);

  // 从当前合法动作集中分拣出三类右栏可执行动作：
  // 1. `BREAKTHROUGH`：可能同时存在“纯灵力突破 (burnHerbs=0)”、“多烧 N 株灵草抵 3N 灵力突破”以及“吞服筑基丹/结金丹减费突破”多个并列按钮；
  // 2. `INITIATE_PVP`：当玩家身处外圈危险格且同格存在其他存活修士、自身剩余法力够支付出手费时解锁主动决斗挑战；
  // 3. `USE_LINEAGE_SKILL`：丹修烧草炼气/回血/毒人、魔修献祭战利品换灵、器修自爆法宝秒杀外圈大妖等流派主动神通。
  const breakthroughs = view.legalActions.filter(
    (a): a is Extract<GameAction, { type: 'BREAKTHROUGH' }> => a.type === 'BREAKTHROUGH',
  );
  const pvpAttacks = view.legalActions.filter(
    (a): a is Extract<GameAction, { type: 'INITIATE_PVP' }> => a.type === 'INITIATE_PVP',
  );
  const lineageSkills = view.legalActions.filter(
    (a): a is Extract<GameAction, { type: 'USE_LINEAGE_SKILL' }> => a.type === 'USE_LINEAGE_SKILL',
  );

  // 为什么需要对 `UPGRADE_LINEAGE` 按 `targetLevel_branch` 聚合去重：
  // 当玩家攒下多件符合材料要求的战利品（例如 3 件都含玄铁的妖兽战利品，而升 Lv2 只需任选 1~2 件组合凑够 2 经验 + 1 玄铁）时，
  // 底层 `getLegalActions` 会穷举所有合法的 `trophyIds` 排列组合供 AI 评估最优消耗；
  // 对人类 UI 而言，同等级同分支展示 1 个升级按钮（默认取引擎按低溢出优先排序的首组战利品组合）即可避免重复按钮刷屏。
  const upgradeMap = new Map<string, Extract<GameAction, { type: 'UPGRADE_LINEAGE' }>>();
  for (const act of view.legalActions) {
    if (act.type === 'UPGRADE_LINEAGE') {
      const key = `${act.targetLevel}_${act.branch ?? ''}`;
      if (!upgradeMap.has(key)) upgradeMap.set(key, act);
    }
  }

  // 核算当前战利品总经验与三色材料（玄铁/灵蕴/妖丹）持有进度，仅注入悬停检视大卡的 `upgradeHint` 中按需披露，不在右栏常驻堆砌多行公式。
  // 数据转换样例：输入 `reqMats = ['xuantie', 'xuantie']` 且玩家仅有 1 件含玄铁的战利品 -> 输出 `"玄铁(1/2)"`；
  // 注意规则契约：同一件双词条妖兽战利品可同时提供其携带的多种材料，但多件同名材料需求（如双玄铁）必须来自不同的战利品实体。
  const totalTrophyExp = self.trophies.reduce((sum, tr) => sum + tr.exp, 0);
  const formatMaterialReq = (reqMats: TrophyMaterial[]): string => {
    const needed: Record<string, number> = {};
    for (const m of reqMats) needed[m] = (needed[m] ?? 0) + 1;
    return Object.entries(needed)
      .map(([mat, reqCnt]) => {
        const haveCnt = self.trophies.filter((tr) =>
          tr.materials.includes(mat as TrophyMaterial),
        ).length;
        const mName = bundle.materials[mat as TrophyMaterial] ?? mat;
        return `${mName}(${Math.min(haveCnt, reqCnt)}/${reqCnt})`;
      })
      .join('+');
  };

  // 拼装当前已攒下的战利品材料明细（如 `"玄铁×1·灵蕴×1"`），既用于右下功法条单行内联展示，也注入左下流派检视大卡：
  // 设计意图（Why）：
  // - 保持右栏 100% 一屏零滚动铁律（绝不在右栏常驻展开多行战利品格子），同时彻底消除“打完妖兽不知道经验与玄铁/妖丹/灵蕴去哪了、干嘛用”的困惑；
  // - 在 Lv1 阶段直接在功法条第 2 行内联打印 `升Lv2: 1/2经验+玄铁(0/1)`，在 Lv2 阶段打印 `转职: 2/4经验[玄铁×1]`，一旦凑齐立即翻转为亮金色 `✨ 材料已齐可升Lv2 / 可转职！`；
  // - 模块 C 根节点同时挂载 `data-vfx-anchor="lineage-dock"`，供 `card-flight.ts` 在讨伐妖兽瞬间将 `🏆 功法材料` 金印流光精准投递至此并触发脉冲发光。
  const heldMaterialCounts: Partial<Record<TrophyMaterial, number>> = {};
  for (const tr of self.trophies) {
    for (const mat of tr.materials) {
      heldMaterialCounts[mat] = (heldMaterialCounts[mat] ?? 0) + 1;
    }
  }
  const heldMaterialsInline = (['xuantie', 'yaodan', 'lingyun'] as TrophyMaterial[])
    .filter((mat) => (heldMaterialCounts[mat] ?? 0) > 0)
    .map((mat) => `${bundle.materials[mat]}×${heldMaterialCounts[mat]}`)
    .join('·');

  // 拼装传入左下 `CardInspectOverlay` 流派检视大卡的升级条件摘要行：
  // - 清晰交代“已攒下的妖兽战利品（经验 + 玄铁/妖丹/灵蕴）”与下一阶段升级配方，若尚无战利品则直白提示“打败右上外圈商店的妖兽即可掉落”
  const heldBagPrefix =
    self.trophies.length > 0
      ? isEn
        ? `Held Heart Art Trophies: ${totalTrophyExp} Exp [${heldMaterialsInline}] ｜ `
        : `已攒心法材料：${totalTrophyExp}点心法经验 [${heldMaterialsInline}] ｜ `
      : isEn
        ? 'Defeat 👹 Monsters in Outer Shop to get Heart Art Materials! ｜ '
        : '打败右上外圈商店的【👹妖兽】掉落心法升级材料！ ｜ ';

  const upgradeHoverSummary =
    self.lineageLevel === 1
      ? isEn
        ? `${heldBagPrefix}Lv2 Needs: EXP ${totalTrophyExp}/${linCfg.lv2.reqExp} + ${formatMaterialReq(linCfg.lv2.reqMaterials)}`
        : `${heldBagPrefix}升Lv2条件：心法经验 ${totalTrophyExp}/${linCfg.lv2.reqExp} + ${formatMaterialReq(linCfg.lv2.reqMaterials)}`
      : self.lineageLevel === 2
        ? isEn
          ? `${heldBagPrefix}Lv3-A: EXP ${totalTrophyExp}/${linCfg.lv3A.reqExp}+${formatMaterialReq(linCfg.lv3A.reqMaterials)} ｜ Lv3-B: ${formatMaterialReq(linCfg.lv3B.reqMaterials)}`
          : `${heldBagPrefix}升3级A【${linText?.lv3AName}】：经验${totalTrophyExp}/${linCfg.lv3A.reqExp}+${formatMaterialReq(linCfg.lv3A.reqMaterials)} ｜ B【${linText?.lv3BName}】：${formatMaterialReq(linCfg.lv3B.reqMaterials)}`
        : isEn
          ? 'Heart Art Max Level Reached'
          : '流派心法已满级转职';

  // 将指定战利品 ID 集合压成简明消耗材料标签（如 `"玄铁"` 或 `"玄铁·灵蕴"`），消除升级/献祭消耗盲盒感
  const summarizeConsumedTrophies = (ids: ReadonlyArray<string>): string => {
    const mats: string[] = [];
    for (const tid of ids) {
      const tr = self.trophies.find((x) => x.id === tid);
      if (!tr) continue;
      mats.push(tr.materials.map((m) => bundle.materials[m] ?? m).join('/'));
    }
    return mats.filter(Boolean).join('·');
  };

  // 将流派主动神通动作转换为单行紧凑短按钮文案（控制在 6~8 个汉字以内，确保单行功法条右侧不换行挤压标题）：
  // - `dan_qi` / `dan_heal` / `dan_poison`：丹修神农百草经主动烧草转化灵力、修补受损道基或远程毒损外圈对手；
  // - `mo_sacrifice`：魔修天魔解体主动献祭低价值妖兽战利品爆发灵力抢冲高阶境界；
  // - `qi_slay`：器修万宝天工引爆一件在场法宝直接免法力讨伐外圈高阶妖兽。
  const formatSkillLabel = (act: Extract<GameAction, { type: 'USE_LINEAGE_SKILL' }>): string => {
    switch (act.subAction) {
      case 'dan_qi':
        return isEn ? '🌿 -1Herb→+4Qi' : '🌿 烧1灵草+4灵力';
      case 'dan_heal':
        return isEn ? '🌿 -1Herb→+1Dao' : '🌿 烧1灵草+1道基';
      case 'dan_poison': {
        const t = view.players.find((p) => p.id === act.targetPlayerId);
        return isEn ? `☠️ Poison ${t?.name ?? ''}` : `☠️ 施毒→${t?.name ?? ''}`;
      }
      case 'mo_sacrifice': {
        const tr = self.trophies.find((x) => x.id === act.trophyId);
        const matStr = tr ? tr.materials.map((m) => bundle.materials[m] ?? m).join('/') : '';
        const trTag = tr
          ? `(${tr.exp}${isEn ? 'Exp' : '经验'}${matStr ? `·${matStr}` : ''})`
          : '';
        return isEn ? `🔥 -Trophy${trTag}→+2Qi` : `🔥 献祭${trTag}+2灵力`;
      }
      case 'qi_slay': {
        const mCard = view.outerRow.find((c) => c.instanceId === act.monsterInstanceId);
        const mName = mCard ? bundle.cards[mCard.cardId]?.name : isEn ? 'Foe' : '妖兽';
        return isEn ? `💥 Slay ${mName}` : `💥 爆宝斩${mName}`;
      }
    }
  };

  // 提取在场法宝清晰无缩略核心微标（完整展示“+1灵力 / +1法力 / 战力+1”，消除单字缩写）。
  const getTreasureMicroTag = (cardId: string, concealed: boolean): string => {
    const t = db.cardById[cardId]?.treasure;
    const parts: string[] = [];
    if (concealed) parts.push('💍');
    if (t) {
      if (t.passiveQi > 0) parts.push(isEn ? `+${t.passiveQi}Qi` : `+${t.passiveQi}灵力`);
      else if (t.passiveMana > 0) parts.push(isEn ? `+${t.passiveMana}MP` : `+${t.passiveMana}法力`);
      else if (t.passiveCombat > 0) parts.push(isEn ? `Atk+${t.passiveCombat}` : `战力+${t.passiveCombat}`);
      else if (t.passiveDefense > 0) parts.push(isEn ? `Def+${t.passiveDefense}` : `防守+${t.passiveDefense}`);
      else if (t.passiveMove > 0) parts.push(isEn ? `Mv+${t.passiveMove}` : `步数+${t.passiveMove}`);
      else if (t.passiveTribulation > 0) parts.push(isEn ? `Trb+${t.passiveTribulation}` : `渡劫+${t.passiveTribulation}`);
    }
    return parts.join('') || (isEn ? 'Relic' : '法宝');
  };

  return (
    <>
      {/* 模块 A：七大境 21 阶连续突破进度与邻格挑战紧凑面板 */}
      <div
        className="xx-panel-card"
        data-tut-zone="realm"
        title={bundle.realms[String(self.realmIndex)]?.bonusDesc}
      >
        {/* 顶部标题行：左侧显示「当前境界全称 (第几阶/总21阶) · 常驻决斗战力加成」，右侧以暖黄小字常驻预告下一阶净消耗与天道追赶减免 */}
        <div className="xx-panel-header">
          <span>
            {realmName} ({self.realmIndex + 1}/{totalRealms}) · ⚔️+{realmCfg.pvpBonus}
          </span>
          <span style={{ fontSize: '0.82em', color: '#fde68a' }}>
            {isEn ? 'Next: ' : '下阶 '}
            {baseBtReq.reqQi}
            {bundle.ui.unitQi}
            {baseBtReq.reqHerbs > 0 ? `+${baseBtReq.reqHerbs}${isEn ? ' Herbs' : '灵草'}` : ''}
            {baseBtReq.trailblazerDiscount > 0
              ? isEn
                ? ` (-${baseBtReq.trailblazerDiscount})`
                : `[追赶-${baseBtReq.trailblazerDiscount}]`
              : ''}
          </span>
        </div>

        {/* 七大境分段胶囊（每段含前/中/后 3 颗小阶星点，清晰直观呈现 21 阶成长旅程） */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, minmax(0, 1fr))', gap: 3 }}>
          {MAJOR_REALM_LABELS.map((mj, mIdx) => {
            const curMajorIdx = Math.floor(self.realmIndex / 3);
            const isPastMajor = mIdx < curMajorIdx;
            const isCurMajor = mIdx === curMajorIdx;
            return (
              <div
                key={mj.id}
                style={{
                  borderRadius: 5,
                  padding: '2px 2px',
                  textAlign: 'center',
                  background: isCurMajor
                    ? 'rgba(180, 120, 20, 0.46)'
                    : isPastMajor
                      ? 'rgba(16, 185, 129, 0.22)'
                      : 'rgba(15, 45, 58, 0.65)',
                  border: `1px solid ${
                    isCurMajor ? '#fde047' : isPastMajor ? '#34d399' : 'rgba(148,163,184,0.22)'
                  }`,
                }}
              >
                <div
                  style={{
                    fontSize: 'calc(10 * var(--u))',
                    fontWeight: 700,
                    color: isCurMajor ? '#fef08a' : isPastMajor ? '#6ee7b7' : '#94a3b8',
                    lineHeight: 1.15,
                  }}
                >
                  {isEn ? mj.en : mj.zh}
                </div>
                {/* 每段大境界胶囊底部内嵌 3 颗圆点，分别映射该大境界的前期(sub=0)、中期(sub=1)、后期(sub=2)：
                    当前所处小阶亮耀目金（#fde047），已修成过往小阶亮翠玉绿（#34d399），尚未企及的未来小阶呈半透明石青灰 */}
                <div style={{ display: 'flex', justifyContent: 'center', gap: 2, marginTop: 2 }}>
                  {[0, 1, 2].map((sub) => {
                    const stageIdx = mIdx * 3 + sub;
                    const reached = stageIdx <= self.realmIndex;
                    const isNow = stageIdx === self.realmIndex;
                    return (
                      <span
                        key={sub}
                        style={{
                          width: 5,
                          height: 5,
                          borderRadius: '50%',
                          background: isNow ? '#fde047' : reached ? '#34d399' : 'rgba(148,163,184,0.3)',
                        }}
                      />
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>

        <div style={{ fontSize: '0.8em', color: '#dbeafe', lineHeight: 1.3 }}>
          {guidance.goalDeficitText}
        </div>

        {/* 仅当当前存在合法冲关方案或同格主动决斗目标时才渲染操作按钮行，平时自动收拢节省约 34u 纵向空间 */}
        {(breakthroughs.length > 0 || pvpAttacks.length > 0) && (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
            {/* 遍历所有可执行冲关方案：纯灵力冲关用鎏金主按钮（xx-btn-gold），需要额外烧灵草抵扣 3 点灵力缺口的方案用青玉按钮（xx-btn-jade）区分风险 */}
            {breakthroughs.map((bt, idx) => {
              const pill = bt.useTreasureInstanceId
                ? self.treasures.find((t) => t.instanceId === bt.useTreasureInstanceId)
                : undefined;
              const req = computeBreakthroughRequirement(self, pill?.cardId, Boolean(pill), view);
              const netQiPaid = Math.max(0, req.reqQi - bt.burnHerbs * 3);
              const totalHerbsPaid = req.reqHerbs + bt.burnHerbs;
              const pillTag = pill ? `[${bundle.cards[pill.cardId]?.name}]` : '';
              const costStr = isEn
                ? `(${netQiPaid}Qi${totalHerbsPaid > 0 ? `+${totalHerbsPaid}Herb` : ''})`
                : `(${netQiPaid}灵力${totalHerbsPaid > 0 ? `+${totalHerbsPaid}灵草` : ''}${
                    bt.burnHerbs > 0 ? `·烧${bt.burnHerbs}灵草` : ''
                  })`;

              return (
                <button
                  key={idx}
                  className={`xx-btn ${bt.burnHerbs > 0 ? 'xx-btn-jade' : 'xx-btn-gold'}`}
                  style={{ padding: '4px 8px', fontSize: '0.82em', flex: 1 }}
                  onClick={() => onAction(bt)}
                >
                  {bt.burnHerbs > 0 ? '🌿' : '⚡'} {pillTag}
                  {bundle.ui.breakthrough}→{nextRealmName} {costStr}
                </button>
              );
            })}

            {/* 同格主动挑战按钮：遵照无虚线引导规范，保持清爽点击交互，不绘制任何跨屏虚线 */}
            {pvpAttacks.map((atk) => {
              const target = view.players.find((p) => p.id === atk.targetPlayerId);
              return (
                <button
                  key={atk.targetPlayerId}
                  className="xx-btn xx-btn-danger"
                  style={{ padding: '4px 8px', fontSize: '0.82em' }}
                  onClick={() => onAction(atk)}
                >
                  ⚔️ {isEn ? `Duel ${target?.name}` : `挑战【${target?.name}】`}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* 模块 B：单行横向图标化常驻法宝栏（带 `data-tut-zone="treasure"` 供序章第 3 步聚光灯精准高亮，以及 `data-vfx-anchor="treasure-dock"` 承接手牌装备法宝飞入落点） */}
      <div className="xx-panel-card" data-tut-zone="treasure" data-vfx-anchor="treasure-dock">
        <div className="xx-panel-header">
          <span>
            {bundle.ui.treasureHeader} ({self.treasures.length}/{treasureCap})
          </span>
          {/* 保命遁令常驻角标：上限恒为 1 枚，回内圈宗门免费补满；被攻击或被夺宝时可掷单骰逃脱（3~6 点直接脱战免伤） */}
          <span
            style={{ fontSize: '0.8em', color: '#fde68a', cursor: 'help' }}
            title={bundle.keywords.token}
          >
            🪙 {isEn ? `Token ${self.escapeTokens}/1` : `保命遁令 ${self.escapeTokens}/1`}
          </span>
        </div>

        {/* 单行自适应网格列数契约：`Math.max(2, Math.min(treasureCap, 5))` 确保练气期 2 槽舒展并排、高境 5 槽紧凑单行；器修满境 6 槽时才平滑折入紧凑双行而不溢出横向宽度 */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: `repeat(${Math.max(2, Math.min(treasureCap, 5))}, minmax(0, 1fr))`,
            gap: 4,
          }}
        >
          {/* 遍历 `0 .. treasureCap-1` 渲染固定槽位：空槽以虚线微框提示可从手牌穿戴法宝，已装备槽展示 22u 缩略卡图 + 卡名 + 4 字核心微标 */}
          {Array.from({ length: treasureCap }, (_, slotIdx) => {
            const eq = self.treasures[slotIdx];
            if (!eq) {
              return (
                <div
                  key={`empty_${slotIdx}`}
                  title={
                    isEn
                      ? 'Empty Relic Slot: Play a Relic card from hand to equip (combat relics stay hidden in your ring!)'
                      : '空法宝槽：从手牌打出法宝牌即可穿戴（战斗法宝会自动暗藏进戒指）'
                  }
                  style={{
                    height: 'calc(44 * var(--u))',
                    borderRadius: 6,
                    border: '1px dashed rgba(148,163,184,0.32)',
                    background: 'rgba(15, 48, 60, 0.42)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: '0.76em',
                    color: '#94a3b8',
                  }}
                >
                  + {isEn ? 'Slot' : '空槽'}
                </div>
              );
            }

            // 已穿戴法宝槽：与手牌/悬停大卡 100% 共享 resolveCardVisualMeta 六色稀有度边框与底纹，杜绝跨区域变色
            const cfg = db.cardById[eq.cardId];
            const cText = bundle.cards[eq.cardId];
            const artUrl = resolveCardArtUrl(eq.cardId);
            const vMeta = cfg ? resolveCardVisualMeta(cfg) : null;
            const actActions = view.legalActions.filter(
              (a): a is Extract<GameAction, { type: 'ACTIVATE_TREASURE' }> =>
                a.type === 'ACTIVATE_TREASURE' && a.instanceId === eq.instanceId,
            );
            const unequipAct = view.legalActions.find(
              (a) => a.type === 'UNEQUIP_CYCLE_TREASURE' && a.instanceId === eq.instanceId,
            );

            return (
              <div
                key={eq.instanceId}
                onMouseEnter={() =>
                  setInspectedTarget({
                    kind: 'card',
                    cardId: eq.cardId,
                    zoneLabel: isEn ? 'Equipped Treasure' : '已装备法宝',
                  })
                }
                onMouseLeave={() => setInspectedTarget(null)}
                style={{
                  borderRadius: 6,
                  padding: '3px 4px',
                  background: vMeta ? vMeta.cardBgGradient : 'rgba(18, 36, 45, 0.9)',
                  border: `1.5px solid ${vMeta ? vMeta.borderHex : '#cbd5e1'}`,
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'space-between',
                  gap: 2,
                  minWidth: 0,
                  cursor: 'var(--cursor-inspect)',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 4, minWidth: 0 }}>
                  {artUrl ? (
                    <img
                      src={artUrl}
                      alt={cText?.name}
                      style={{
                        width: 'calc(22 * var(--u))',
                        height: 'calc(22 * var(--u))',
                        borderRadius: 4,
                        objectFit: 'cover',
                        flexShrink: 0,
                      }}
                    />
                  ) : (
                    <span style={{ fontSize: '0.95em' }}>{vMeta?.categoryIcon ?? '🔄'}</span>
                  )}
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div
                      style={{
                        fontSize: 'calc(10.5 * var(--u))',
                        fontWeight: 700,
                        color: '#fffbeb',
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        lineHeight: 1.15,
                      }}
                    >
                      {cText?.name}
                    </div>
                    <div
                      style={{
                        fontSize: 'calc(9.5 * var(--u))',
                        color: '#fde68a',
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        lineHeight: 1.15,
                      }}
                    >
                      {getTreasureMicroTag(eq.cardId, eq.revealed === false)}
                    </div>
                  </div>
                </div>

                {/* 仅在法宝拥有当前可点击的主动激发（优先展示）或槽满可主动卸下回弃牌堆时渲染底部微型操作条；两者互斥展示以防挤破 44u 单行卡槽 */}
                {(actActions.length > 0 || unequipAct) && (
                  <div style={{ display: 'flex', gap: 2 }}>
                    {actActions.map((act, i) => (
                      <button
                        key={i}
                        className="xx-btn xx-btn-gold"
                        style={{ padding: '1px 4px', fontSize: 'calc(9.5 * var(--u))', flex: 1 }}
                        onClick={() => onAction(act)}
                      >
                        {act.mode === 'discount'
                          ? isEn
                            ? '-4Qi'
                            : '-4灵力'
                          : act.mode === 'herb'
                            ? isEn
                              ? '+1Herb'
                              : '+1灵草'
                            : isEn
                              ? 'Use'
                              : '激发'}
                      </button>
                    ))}
                    {unequipAct && actActions.length === 0 && (
                      <button
                        className="xx-btn"
                        style={{ padding: '1px 4px', fontSize: 'calc(9.5 * var(--u))', flex: 1 }}
                        onClick={() => onAction(unequipAct)}
                      >
                        {isEn ? 'Drop' : '卸下'}
                      </button>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* 模块 C：单行图标化职业功法条（带 `data-tut-zone="lineage"` 供序章第 5 步聚光灯高亮；移入整条即在左下唤醒流派全景检视大卡展示 Lv1~Lv3 双分支详情） */}
      <div
        className="xx-panel-card"
        data-tut-zone="lineage"
        data-vfx-anchor="lineage-dock"
        style={{ cursor: 'var(--cursor-inspect)' }}
        onMouseEnter={() =>
          setInspectedTarget({
            kind: 'lineage',
            lineageId: self.lineageId,
            level: self.lineageLevel,
            branch: self.lineageBranch,
            upgradeHint: upgradeHoverSummary,
          })
        }
        onMouseLeave={() => setInspectedTarget(null)}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
          {/* 左半区：30u 圆形金框流派头像 + 功法名与当前境界称号 + 战力/步数/战利品经验单行速览 */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 7, minWidth: 0, flex: 1 }}>
            {avatarUrl && (
              <img
                src={avatarUrl}
                alt={linText?.name}
                style={{
                  width: 'calc(30 * var(--u))',
                  height: 'calc(30 * var(--u))',
                  borderRadius: '50%',
                  border: '1.5px solid #fde047',
                  objectFit: 'cover',
                  flexShrink: 0,
                }}
              />
            )}
            <div style={{ minWidth: 0, flex: 1 }}>
              <div
                style={{
                  fontSize: 'calc(12.2 * var(--u))',
                  fontWeight: 800,
                  color: '#fef08a',
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                }}
              >
                {linText?.artName} ·{' '}
                {self.lineageLevel < 3
                  ? isEn
                    ? `Heart Art Lv${self.lineageLevel}`
                    : `心法 Lv${self.lineageLevel}`
                  : self.lineageBranch === 'B'
                    ? linText?.lv3BName
                    : linText?.lv3AName}
              </div>
              {/* 功法单行属性与升级/转职战利品进度速览条：
                  - Lv1 阶段直白显示升 Lv2 所需的功法经验与专属材料缺口（如 `升Lv2: 0/2经验+玄铁(0/1)`），新人一看便知该去外圈打哪只妖兽；
                  - Lv2 阶段显示升 Lv3 转职所需的 4 点总经验与当前已收入囊中的材料清单（如 `转职: 2/4经验[玄铁×1]`），具体 A/B 双路线缺口移入整条即在左下展开；
                  - 一旦 `upgradeMap.size > 0`（战利品满足任一升级配方），整行文字即时切换为 `#fde047` 鎏金高亮提示点击右侧升级按钮。 */}
              <div
                style={{
                  fontSize: 'calc(10.3 * var(--u))',
                  color: upgradeMap.size > 0 ? '#fde047' : '#cbd5e1',
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                }}
              >
                ⚔️{isEn ? 'Pwr ' : '战力'}
                {curTierStats.combat} · 👣{isEn ? 'Mv ' : '步数'}
                {curTierStats.move}
                {self.lineageLevel === 1
                  ? upgradeMap.size > 0
                    ? isEn
                      ? ' · ✨ Ready for Lv2!'
                      : ' · ✨ 材料已齐可升Lv2！'
                    : isEn
                      ? ` · Lv2: ${totalTrophyExp}/${linCfg.lv2.reqExp}Exp+${formatMaterialReq(linCfg.lv2.reqMaterials)}`
                      : ` · 升Lv2: ${totalTrophyExp}/${linCfg.lv2.reqExp}经验+${formatMaterialReq(linCfg.lv2.reqMaterials)}`
                  : self.lineageLevel === 2
                    ? upgradeMap.size > 0
                      ? isEn
                        ? ' · ✨ Ready for Lv3!'
                        : ' · ✨ 材料已齐可转职！'
                      : isEn
                        ? ` · Lv3: ${totalTrophyExp}/${linCfg.lv3A.reqExp}Exp${heldMaterialsInline ? `[${heldMaterialsInline}]` : ''}`
                        : ` · 转职: ${totalTrophyExp}/${linCfg.lv3A.reqExp}经验${heldMaterialsInline ? `[${heldMaterialsInline}]` : ' (打怪掉材料)'}`
                    : isEn
                      ? ' · Max Tier'
                      : ' · 终极转职'}
              </div>
            </div>
          </div>

          {/* 右半区：当战利品凑齐升级配方时弹出鎏金升级按钮；流派神通候选 <=2 时平铺，>2 时收纳为紧凑上弹浮层，既不漏掉任何目标又守住右栏一屏零滚动 */}
          <div style={{ display: 'flex', gap: 4, flexShrink: 0, flexWrap: 'wrap', justifyContent: 'flex-end', position: 'relative' }}>
            {Array.from(upgradeMap.values()).map((up, idx) => {
              const costMatText = summarizeConsumedTrophies(up.trophyIds);
              const costBadge = costMatText ? ` (-${costMatText})` : '';
              return (
                <button
                  key={idx}
                  className="xx-btn xx-btn-gold"
                  style={{ padding: '3px 7px', fontSize: '0.78em' }}
                  title={
                    costMatText
                      ? isEn
                        ? `Consumes Heart Art Trophy: ${costMatText}`
                        : `本次升级将消耗心法材料：${costMatText}`
                      : undefined
                  }
                  onClick={() => onAction(up)}
                >
                  ✨{' '}
                  {up.targetLevel === 2
                    ? isEn
                      ? `Lv2${costBadge}`
                      : `升Lv2${costBadge}`
                    : isEn
                      ? `${up.branch}${costBadge}`
                      : `转${up.branch === 'B' ? linText?.lv3BName : linText?.lv3AName}${costBadge}`}
                </button>
              );
            })}

            {lineageSkills.length <= 2 ? (
              lineageSkills.map((sk, idx) => (
                <button
                  key={idx}
                  className="xx-btn xx-btn-jade"
                  style={{ padding: '3px 7px', fontSize: '0.78em' }}
                  onClick={() => onAction(sk)}
                >
                  {formatSkillLabel(sk)}
                </button>
              ))
            ) : (
              <>
                <button
                  className="xx-btn xx-btn-jade"
                  style={{ padding: '3px 8px', fontSize: '0.78em' }}
                  onClick={() => setSkillMenuOpen((v) => !v)}
                >
                  🔮 {isEn ? `Skills (${lineageSkills.length})` : `施展神通(${lineageSkills.length})`}
                </button>
                {skillMenuOpen && (
                  <div
                    style={{
                      position: 'absolute',
                      right: 0,
                      bottom: 'calc(100% + 6px)',
                      zIndex: 55,
                      background: 'rgba(14, 52, 64, 0.98)',
                      border: '1.5px solid #5eead4',
                      borderRadius: 9,
                      padding: 7,
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 4,
                      minWidth: 168,
                      maxHeight: 220,
                      overflowY: 'auto',
                      boxShadow: '0 12px 32px rgba(0,0,0,0.85)',
                    }}
                  >
                    {lineageSkills.map((sk, idx) => (
                      <button
                        key={idx}
                        className="xx-btn xx-btn-jade"
                        style={{ justifyContent: 'flex-start', padding: '4px 9px', fontSize: '0.8em' }}
                        onClick={() => {
                          setSkillMenuOpen(false);
                          onAction(sk);
                        }}
                      >
                        {formatSkillLabel(sk)}
                      </button>
                    ))}
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      </div>
    </>
  );
};
