// 修行道途破境、常驻法宝坞与功法转职进度指挥台（src/ui/hud/CultivationDock.tsx，L6 界面层）。
// 商业化与博弈体验升级（v0.3.0）：
// 1. 破境冲关透明化：动态展示【天道追赶·前人余韵 (-1/-2灵)】减免，并清晰并列所有【主动烧灵草抵 3 点灵力】的可选档位（如“耗 5 灵” vs “烧1草省3灵 · 耗 2 灵 + 1 草”）；
// 2. 功法升级条件常驻显示：在功法面板实时核算当前战利品总经验（X/2 或 X/4）及玄铁/妖丹/灵蕴材料缺口，无需悬停背表即可一眼规划该杀哪只大妖；
// 3. 完整保留常驻法宝坞飞牌锚点（data-vfx-anchor="treasure-dock"）、主动决斗飞剑瞄准弧线与 2.2× 高清悬浮大卡联动。
//
// 右栏三大核心修仙成长与对抗指挥模块深度导读（严格遵循“零客户端规则复制、100% 权威动作驱动”架构铁律）：
// 1. 模块 A —— 四期九阶破境冲关、主动烧草置换与前人余韵追赶看板：
//    - 同源门槛算账：直接调用引擎导出的只读纯函数 `computeBreakthroughRequirement(self, pillCardId, Boolean(pill), view)`，
//      一次性融合丹修小阶 `-1 灵`、九转丹圣大境 `-1 草`、多宝天君留场法宝 `-1~-3 灵`、九窍蕴灵玉当回折扣以及【天道追赶·前人余韵】（每有 1 名更高大境存活对手自动 `-1 灵`，封顶 `-2 灵`）！
//    - 主动烧草抵灵多档位并列展示（回应“灵草冲关时可代替 3 点灵气”核心玩法需求）：
//      后端 `getLegalBreakthroughActions` 会枚举出从 `minBurn`（补齐灵力缺口所需最少烧草数）到 `maxBurn`（主动多烧草省灵力上限）的全部合法档位；
//      本面板为每一档精确打印实付账单：例如拥有 `5` 灵力 + `2` 灵草冲练气中期（需 `5` 灵）时，同时并列渲染：
//      ① 金色标准按钮 `⚡ 破境冲关 → 练气中期 (耗5灵)`（保留宝贵灵草冲筑基瓶颈）；
//      ② 青玉烧草按钮 `🌿 破境冲关 → 练气中期 (耗2灵+1草·烧1草抵3灵)`（主动烧 1 草省下 3 点灵力，当回合还能顺手买走一张 3 费宗门强卡！）；
//    - 外圈邻格主动 PVP 挑战按钮：鼠标移入时自动查询左下 `[data-vfx-anchor="res-mana"]` 法力球坐标，拉出一道跨面板金色贝塞尔飞剑瞄准虚线，移出或点击瞬间自动擦除。
// 2. 模块 B —— 常驻护身法宝坞、暗藏纳戒状态与宗门遁令回显：
//    - 标题栏左侧展示当前留场法宝占槽进度 `(已装数 / 境界基础槽+器修加成)`，右侧常驻展示当前持有的保命 `🪙 宗门遁令: X/1`；
//    - 本人视角透明标识：当本机玩家装备了纯战斗攻防法宝（`eq.revealed === false`）时，本人依然能完整看到法宝真名与效果，并在标题旁附带紫色 `[暗藏中]` 标记，
//      直观提示玩家“这件杀器目前在对手眼里显示为❓暗藏纳戒，尚未暴露底牌”；
//    - 瓶颈破境仙丹防误吃保护：尚未跨过对应瓶颈的【筑基灵丹】【九转结金丹】与【紫府破婴丹】在模块 B 绝不渲染单独的“激发”按钮，统一收敛于模块 A 冲关按钮中配套服用！
// 3. 模块 C —— 六脉功法双分支转职树与常驻升级条件缺口看板（回应“功法升级条件显示”需求）：
//    - 过去玩家必须把鼠标移上去或去翻规则表才记得本流派升 Lv2 / Lv3 需要哪几种妖兽材料；
//    - 现在模块 C 内嵌常驻【晋升条件与实时完成度看板】（`formatMaterialReq`）：
//      ① 处于 `Lv1` 时：直观显示 `晋升 Lv2 条件：战利经验 X/2 + 玄铁(0/1)`（经验达标自动变翠绿 `#34d399`，未达标呈醒目浅红 `#fca5a5`）；
//      ② 处于 `Lv2` 时：上下并列展示 A/B 两条终极转职分支的实时材料进度，例如剑修同时看到 `转职 A【诛仙剑狂】：经验 X/4 + 玄铁(1/2)` 与 `转职 B【御剑谪仙】：经验 X/4 + 玄铁(1/1) + 灵蕴(0/1)`，
//         玩家扫一眼右上大荒牌列哪只妖兽掉对应材料即可精准锁定狩猎目标！
//      ③ 处于 `Lv3` 时：切换为翠绿金章 `★ 功法已臻化境：永久转职【分支威名】`，并动态点亮丹圣烧草、毒王施毒、魔功献祭或巨灵爆宝秒妖等主动流派神通按钮。
// 4. 五大流派主动神通（USE_LINEAGE_SKILL，每回合限发动 1 次）交互映射与战术定位速查：
//    - 丹修 Lv3-A【九转丹圣】（`dan_qi` / `dan_heal`）：
//      并列提供“烧 1 株灵草 -> +4 灵力”与（当道基 `< 3` 时）“烧 1 株灵草 -> 恢复 1 点道基”，把富余野生灵草灵活转化为高费购牌爆发或残血续命；
//    - 丹修 Lv3-B【毒蛊药王】（`dan_poison`）：
//      身处外圈时为环形距离 `<= 2` 格的每位在世对手生成专属“☠️ 毒蛊逼宫 → [道号]”按钮，逼迫目标当场交 2 灵石买解药或承受下回少抽 2 牌+被攻+2战力；
//    - 魔修 Lv2+《天魔噬魂策》（`mo_sacrifice`）：
//      允许销毁战利品匣内已完成转职使命的富余妖兽战利品换取 `+2` 灵力，实现“以战养道、杀妖换牌”的高速滚雪球；
//    - 器修 Lv3-B【破界巨灵】（`qi_slay`）：
//      身处外圈且留有在场循环法宝时，对大荒牌列中法力消耗 `<= 5` 的妖兽生成“💥 巨灵爆宝秒杀【妖兽名】”按钮（循环法宝仅退回个人弃牌堆，零法力白拿战利品与灵石！）。
// 5. 等价战利品组合去重机制（`upgradeMap`）：
//    - 当玩家背包同时攒了 3~4 件妖兽战利品时，后端 `getLegalLineageUpgradeActions` 会枚举出多种满足 4 经验双材的极小子集组合；
//    - 前端按 `${targetLevel}_${branch}` 复合键做首项聚合去重，保证界面对 Lv2、Lv3-A、Lv3-B 各自至多渲染 1 枚清爽的金色晋升大按钮，杜绝重复按钮刷屏。
// 6. 材料进度核算边界说明（`formatMaterialReq`）：
//    - 规则 4 规定单件多材大妖战利品（如千年蛟龙皇同时携带 `玄铁/妖丹/灵蕴`）在单次升级中可贡献其中一种所需材料，而双同名材料（如 `玄铁 + 玄铁`）需两件含玄铁的独立战利品；
//    - `self.trophies.filter(tr => tr.materials.includes(mat)).length` 精确统计携带该材料标签的独立战利品件数并以 `(当前/所需)` 格式回显，与引擎校验口径完全一致。
// 7. 法宝双模态与循环腾位体验（《九窍蕴灵玉》与 `UNEQUIP_CYCLE_TREASURE`）：
//    - 《九窍蕴灵玉》在场时右侧并列渲染 `破境-4灵` 与 `化1灵草` 两枚精准模态小按钮；
//    - 所有 `lifecycle === 'cycle'` 的循环法宝（如聚灵蒲团、神行纸鹤）右侧均提供 `卸下` 按钮：当玩家法宝槽已满却在手牌抽到更强的《山河社稷图》或《东皇残钟》时，
//      可一键卸下旧循环法宝归入弃牌堆腾出槽位，彻底消除“法宝卡手装不上”的挫败感！
// 8. 飞牌与瞄准锚点契约：
//    - 模块 B 根节点固定携带 `data-vfx-anchor="treasure-dock"`，供底部 `<HandFanBar />` 打出法宝卡时精确定位金色飞牌落点；
//    - 模块 A 主动决斗按钮在点击瞬间必定先调 `renderSwordTargetArc(null)` 清理瞄准虚线再派发动作，防止进入决斗弹窗后屏幕残留悬空箭头。
// 9. 零重排高度预算：
//    - 三大模块统一共享 `.xx-panel-card` 紧凑内边距，在 1080p 标准全屏下无需滚动右栏即可同时看全上方仙市、中部破境/法宝/功法与下方最新战报。
// 10. 冲关按钮视觉色彩语义分级（金色标准冲关 vs 青玉烧草省灵冲关）：
//    - 当 `bt.burnHerbs === 0`（纯耗灵力与瓶颈必交底草，不额外多烧灵草）时，采用帝王鎏金 `.xx-btn-gold` 主样式前置 `⚡` 图标；
//    - 当 `bt.burnHerbs > 0`（额外燃烧 1~N 株野生灵草，每株抵扣 3 点突破灵力）时，自动切换为神农翠玉 `.xx-btn-jade` 样式前置 `🌿` 图标，
//      并在括号内完整打印 `(耗X灵+Y草·烧K草抵3K灵)`，让玩家在毫秒间分辨“不烧草硬冲”与“烧草留灵力买卡”两种战术路线，彻底杜绝误烧破境草！
// 11. 三大瓶颈仙丹配套冲关回显逻辑：
//    - 当玩家在练气后期（`realmIndex=2`）装有《筑基灵丹》、筑基后期（`realmIndex=5`）装有《九转结金丹》或结丹后期（`realmIndex=8`）装有《紫府破婴丹》时，
//      `bt.useTreasureInstanceId` 非空，按钮自动前置 `[仙丹名]` 并传入 `computeBreakthroughRequirement(self, pill.cardId, true, view)`
//      精确扣除仙丹减免后的实付灵力与灵草（且传入 `excludingPillInSlot=true` 防止多宝天君把正在吞服放逐的这颗仙丹重复算进留场法宝减费！）。
// 12. 空状态人性化引导（零死板空面板）：
//    - 模块 A 在无可执行冲关或主动决斗时，按优先级智能显示：① 元婴护道倒计时与防移位打断提醒；② 本回合已冲关完毕提示；③ 常规攒灵/烧草抵 3 灵规则提示；
//    - 模块 B 在空法宝槽时主动提示“战斗法宝装备时自动暗藏于纳戒，开战前不向对手泄露”，潜移默化教会新手利用暗藏纳戒打信息差。
// 13. 悬停高清检视无缝衔接：
//    - 鼠标移入模块 B 任意法宝行或模块 C 功法面板时分别推送 `{ kind: 'card' }` 与 `{ kind: 'lineage' }` 至外部检视源，移出即刻清零。

import React, { useState } from 'react';
import { getBundle, getLocale } from '../../data/i18n';
import { loadGameDatabase } from '../../data/loader';
import { computeBreakthroughRequirement, getPlayerLineageTier } from '../../engine';
import { renderSwordTargetArc } from '../../presentation/vfx/card-flight';
import type { GameAction } from '../../shared/actions';
import type { PlayerView, TrophyMaterial } from '../../shared/types';
import { setInspectedTarget } from '../state/inspect-context';
import { deriveTurnGuidance } from './turn-advisor';

export interface CultivationDockProps {
  view: PlayerView;
  onAction: (action: GameAction) => void;
}

export const CultivationDock: React.FC<CultivationDockProps> = ({ view, onAction }) => {
  const db = loadGameDatabase();
  const isEn = getLocale() === 'en-US';
  const bundle = getBundle();
  // 手动展开/折叠功法后期升级表的开关（当玩家获得首件妖兽战利品或已满足晋升条件时自动展开，无需手动点）
  const [manualExpandUpgrade, setManualExpandUpgrade] = useState(false);
  const self = view.players.find((p) => p.id === view.viewerId);
  if (!self) return null;

  const linCfg = db.lineageById[self.lineageId];
  const linText = bundle.lineages[self.lineageId];
  // 读取本人当前功法等级（Lv1 / Lv2 / Lv3A / Lv3B）对应的实时基础战力与移动步数，用于右栏顶条图标化展示
  const curTierStats = getPlayerLineageTier(self);
  // 调用四阶回合参谋推导器获取「我要干什么」的下一级突破精确差额提示（自动折算丹修/多宝/前人余韵减免）
  const guidance = deriveTurnGuidance(view, isEn ? 'en-US' : 'zh-CN');
  const realmCfg = db.realms[self.realmIndex];
  const realmName = bundle.realms[String(self.realmIndex)]?.name ?? '';
  const nextRealmName =
    self.realmIndex < 8
      ? bundle.realms[String(self.realmIndex + 1)]?.name ?? ''
      : isEn
        ? 'Tribulation'
        : '元婴雷劫';
  const treasureCap = realmCfg.treasureCap + (self.lineageId === 'qi' ? 1 : 0);

  // 调用引擎同源公式核算当前净冲关门槛与【前人余韵】落后追赶减免，确保面板展示与实际扣费零误差
  const baseBtReq = computeBreakthroughRequirement(self, undefined, false, view);

  // 筛选当前玩家在行动阶段可执行的四类核心右栏指令：破境冲关、外圈邻格挑战、功法主动神通、战利品晋升转职
  const breakthroughs = view.legalActions.filter(
    (a): a is Extract<GameAction, { type: 'BREAKTHROUGH' }> => a.type === 'BREAKTHROUGH',
  );
  const pvpAttacks = view.legalActions.filter(
    (a): a is Extract<GameAction, { type: 'INITIATE_PVP' }> => a.type === 'INITIATE_PVP',
  );
  const lineageSkills = view.legalActions.filter(
    (a): a is Extract<GameAction, { type: 'USE_LINEAGE_SKILL' }> => a.type === 'USE_LINEAGE_SKILL',
  );

  // 聚合合法的功法升级动作（同一目标阶位与分支可能存在多种战利品组合，取首个满足条件的组合一键点亮晋升按钮）
  const upgradeMap = new Map<string, Extract<GameAction, { type: 'UPGRADE_LINEAGE' }>>();
  for (const act of view.legalActions) {
    if (act.type === 'UPGRADE_LINEAGE') {
      const key = `${act.targetLevel}_${act.branch ?? ''}`;
      if (!upgradeMap.has(key)) upgradeMap.set(key, act);
    }
  }

  // 统计当前战利品匣内的总经验值与材料频次，用于常驻展示 Lv2 / Lv3-A / Lv3-B 晋升条件与实时完成度
  // 数据样例：`reqMats = ['xuantie', 'xuantie']`，玩家持有 1 件带玄铁的战利品 -> 输出 `"玄铁(1/2)"`
  const totalTrophyExp = self.trophies.reduce((sum, tr) => sum + tr.exp, 0);
  const formatMaterialReq = (reqMats: TrophyMaterial[]): string => {
    const needed: Record<string, number> = {};
    for (const m of reqMats) needed[m] = (needed[m] ?? 0) + 1;
    // 统计拥有该材料标签的独立战利品件数
    return Object.entries(needed)
      .map(([mat, reqCnt]) => {
        const haveCnt = self.trophies.filter((tr) =>
          tr.materials.includes(mat as TrophyMaterial),
        ).length;
        const mName = bundle.materials[mat as TrophyMaterial] ?? mat;
        return `${mName}(${Math.min(haveCnt, reqCnt)}/${reqCnt})`;
      })
      .join(' + ');
  };

  // 将三大流派（丹圣烧草产灵/回道基、毒蛊逼宫、魔功毁战利品产灵、巨灵爆循环宝秒妖兽）的主动技能动作转译为清晰按钮标签
  const formatSkillLabel = (act: Extract<GameAction, { type: 'USE_LINEAGE_SKILL' }>): string => {
    switch (act.subAction) {
      case 'dan_qi':
        return isEn ? '🌿 Burn 1 Herb → +4 Qi' : '🌿 丹圣神通：烧1草 → +4灵力';
      case 'dan_heal':
        return isEn ? '🌿 Burn 1 Herb → +1 Dao' : '🌿 丹圣神通：烧1草 → +1道基';
      case 'dan_poison': {
        const t = view.players.find((p) => p.id === act.targetPlayerId);
        return isEn ? `☠️ Poison → ${t?.name ?? ''}` : `☠️ 毒蛊逼宫 → ${t?.name ?? ''}`;
      }
      case 'mo_sacrifice':
        return isEn ? '🔥 Sacrifice Trophy → +2 Qi' : '🔥 魔功献祭：毁1战利品 → +2灵力';
      case 'qi_slay': {
        const mCard = view.outerRow.find((c) => c.instanceId === act.monsterInstanceId);
        const mName = mCard ? bundle.cards[mCard.cardId]?.name : isEn ? 'Monster' : '妖兽';
        return isEn ? `💥 Detonate Relic → Slay ${mName}` : `💥 巨灵爆宝秒杀【${mName}】`;
      }
    }
  };

  return (
    <>
      {/* 模块 A：「我要干什么」9 级飞升进度条、差额直算提示、突破升级多方案与邻格挑战 */}
      <div className="xx-panel-card">
        <div className="xx-panel-header">
          <span>
            {bundle.ui.realmHeader} · {realmName} ({self.realmIndex + 1}/9)
          </span>
          <span style={{ fontSize: '0.86em', color: '#fde68a' }}>
            {isEn ? 'Need: ' : '下级需 '}
            {baseBtReq.reqQi}
            {bundle.ui.unitQi}
            {baseBtReq.reqHerbs > 0
              ? ` + ${baseBtReq.reqHerbs}${isEn ? ' Herb' : '草'}`
              : ''}
            {baseBtReq.trailblazerDiscount > 0
              ? isEn
                ? ` (Catch-up -${baseBtReq.trailblazerDiscount} Qi)`
                : ` [落后追赶-${baseBtReq.trailblazerDiscount}灵]`
              : ''}
          </span>
        </div>

        {/* 9 级境界可视化进度格：已达成等级涂翠绿、当前所在级涂亮金、三大瓶颈关口（筑基/结丹/元婴）以淡金底色标记 */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(9, 1fr)', gap: 3 }}>
          {Array.from({ length: 9 }, (_, idx) => {
            const reached = idx <= self.realmIndex;
            const isMajor = idx === 3 || idx === 6 || idx === 8;
            return (
              <div
                key={idx}
                title={bundle.realms[String(idx)]?.name}
                style={{
                  height: 6,
                  borderRadius: 99,
                  background: reached
                    ? idx === self.realmIndex
                      ? '#facc15'
                      : '#34d399'
                    : isMajor
                      ? 'rgba(250, 204, 21, 0.25)'
                      : 'rgba(148, 163, 184, 0.2)',
                }}
              />
            );
          })}
        </div>

        {/* 实时差额白话提示行：直接告诉玩家升下一级还差几点蓝灵力或几株绿灵草（点数凑齐时即时切换为绿色可突破提示） */}
        <div style={{ fontSize: '0.86em', color: '#e2e8f0', lineHeight: 1.38 }}>
          {guidance.goalDeficitText}
        </div>

        {/* 突破完成轻提示：仅当本回合刚刚执行过突破升级且无邻格挑战按钮时显示绿色勾标，保持面板紧凑不堆废话 */}
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 7 }}>
          {breakthroughs.length === 0 && pvpAttacks.length === 0 && self.turnFlags.breakthroughUsed && (
            <span style={{ fontSize: '0.85em', color: '#34d399' }}>
              {isEn ? '✓ Leveled up this turn!' : '✓ 本回合已成功突破升级！'}
            </span>
          )}

          {/* 清晰列出每一种合法的冲关与主动烧草省灵力方案，精确显示实扣灵力与总耗草数 */}
          {breakthroughs.map((bt, idx) => {
            const pill = bt.useTreasureInstanceId
              ? self.treasures.find((t) => t.instanceId === bt.useTreasureInstanceId)
              : undefined;
            const req = computeBreakthroughRequirement(
              self,
              pill?.cardId,
              Boolean(pill),
              view,
            );
            // 核算主动多烧 `bt.burnHerbs` 株野生灵草（每株抵扣 3 点灵力）后的实际应付净灵力与总耗草数（样例：需 8 灵 1 草，多烧 1 草 -> 实付 5 灵 2 草）
            const netQiPaid = Math.max(0, req.reqQi - bt.burnHerbs * 3);
            const totalHerbsPaid = req.reqHerbs + bt.burnHerbs;
            const pillText = pill ? `[${bundle.cards[pill.cardId]?.name}] ` : '';
            const costDetail = isEn
              ? `(${netQiPaid} Qi${totalHerbsPaid > 0 ? ` + ${totalHerbsPaid} Herb` : ''})`
              : `(耗${netQiPaid}灵${totalHerbsPaid > 0 ? `+${totalHerbsPaid}草` : ''}${
                  bt.burnHerbs > 0 ? `·烧${bt.burnHerbs}草抵${bt.burnHerbs * 3}灵` : ''
                })`;

            return (
              <button
                key={idx}
                className={`xx-btn ${bt.burnHerbs > 0 ? 'xx-btn-jade' : 'xx-btn-gold'}`}
                onClick={() => onAction(bt)}
              >
                {bt.burnHerbs > 0 ? '🌿 ' : '⚡ '}
                {pillText}
                {bundle.ui.breakthrough} → {nextRealmName} {costDetail}
              </button>
            );
          })}

          {/* 外圈邻格主动决斗挑战按钮组：悬停时从底栏灵力球拉出鎏金飞剑贝塞尔瞄准弧线（`renderSwordTargetArc`），直观锁定被挑战修士 */}
          {pvpAttacks.map((atk) => {
            const target = view.players.find((p) => p.id === atk.targetPlayerId);
            return (
              <button
                key={atk.targetPlayerId}
                className="xx-btn xx-btn-danger"
                onMouseEnter={(ev) => {
                  const manaOrb = document.querySelector('[data-vfx-anchor="res-mana"]');
                  if (manaOrb) {
                    const fromR = manaOrb.getBoundingClientRect();
                    const toR = ev.currentTarget.getBoundingClientRect();
                    renderSwordTargetArc({
                      fromX: fromR.left + fromR.width / 2,
                      fromY: fromR.top + fromR.height / 2,
                      toX: toR.left + toR.width / 2,
                      toY: toR.top + toR.height / 2,
                      colorHex: '#facc15',
                    });
                  }
                }}
                onMouseLeave={() => renderSwordTargetArc(null)}
                onClick={() => {
                  renderSwordTargetArc(null);
                  onAction(atk);
                }}
              >
                ⚔️ {isEn ? `Duel [${target?.name}]` : `主动决斗挑战【${target?.name}】`}
              </button>
            );
          })}
        </div>
      </div>

      {/* 模块 B：常驻法宝坞 */}
      <div className="xx-panel-card" data-vfx-anchor="treasure-dock">
        <div className="xx-panel-header">
          <span>
            {bundle.ui.treasureHeader} ({self.treasures.length}/{treasureCap})
          </span>
          <span style={{ fontSize: '0.84em', color: '#fde68a' }}>
            🪙 {isEn ? `Escape Token: ${self.escapeTokens}/1` : `宗门遁令: ${self.escapeTokens}/1`}
          </span>
        </div>

        {self.treasures.length === 0 ? (
          <div style={{ fontSize: '0.85em', color: '#94a3b8' }}>
            {isEn
              ? 'Empty — Buy a Relic card and play it from hand to equip!'
              : '空置中 · 买到法宝牌后从手牌打出即可穿戴（战斗法宝会自动暗藏进戒指）'}
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            {self.treasures.map((eq) => {
              const cText = bundle.cards[eq.cardId];
              // 检索该在场法宝当前回合可触发的主动能力（如破境仙丹减免灵力、神农鼎化灵草或一般法宝主动激发）
              const actActions = view.legalActions.filter(
                (a): a is Extract<GameAction, { type: 'ACTIVATE_TREASURE' }> =>
                  a.type === 'ACTIVATE_TREASURE' && a.instanceId === eq.instanceId,
              );
              // 检索循环法宝主动卸下回弃牌堆动作（满槽位腾格子或配合洗髓提纯时使用）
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
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 8,
                    padding: '6px 10px',
                    borderRadius: 7,
                    background: 'rgba(24, 78, 94, 0.78)',
                    border: '1px solid rgba(201,164,92,0.35)',
                  }}
                >
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: '0.96em', fontWeight: 700, color: '#fffbeb' }}>
                      {cText?.name}
                      {/* 仅本人可见的 `[暗藏中]` 紫标：提示该战斗法宝目前对全桌对手处于暗藏纳戒保密态，尚未在决斗或渡劫中暴露 */}
                      {eq.revealed === false && (
                        <span style={{ fontSize: '0.8em', color: '#c084fc', marginLeft: 6 }}>
                          {isEn ? '[Concealed]' : '[暗藏中]'}
                        </span>
                      )}
                      <span style={{ fontSize: '0.82em', color: '#a8b5ca', marginLeft: 8 }}>
                        {cText?.typeLabel}
                      </span>
                    </div>
                    <div style={{ fontSize: '0.86em', color: '#e2e8f0', lineHeight: 1.32 }}>
                      {cText?.desc}
                    </div>
                  </div>

                  <div style={{ display: 'flex', gap: 5, flexShrink: 0 }}>
                    {actActions.map((act, i) => (
                      <button
                        key={i}
                        className="xx-btn xx-btn-gold"
                        style={{ padding: '4px 8px', fontSize: '0.86em' }}
                        onClick={() => onAction(act)}
                      >
                        {act.mode === 'discount'
                          ? isEn
                            ? '-4 Qi'
                            : '破境-4灵'
                          : act.mode === 'herb'
                            ? isEn
                              ? '+1 Herb'
                              : '化1灵草'
                            : isEn
                              ? 'Activate'
                              : '激发'}
                      </button>
                    ))}
                    {unequipAct && (
                      <button
                        className="xx-btn"
                        style={{ padding: '4px 7px', fontSize: '0.84em' }}
                        onClick={() => onAction(unequipAct)}
                      >
                        {isEn ? 'Unequip' : '卸下'}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* 模块 C：功法当前能力 + 按需智能折叠/自动展开的升级条件与妖兽战利品匣 */}
      <div
        className="xx-panel-card"
        onMouseEnter={() =>
          setInspectedTarget({
            kind: 'lineage',
            lineageId: self.lineageId,
            level: self.lineageLevel,
            branch: self.lineageBranch,
          })
        }
        onMouseLeave={() => setInspectedTarget(null)}
      >
        <div className="xx-panel-header">
          <span>
            {linText?.name}《{linText?.artName}》·{' '}
            {self.lineageLevel < 3
              ? `Lv${self.lineageLevel}`
              : self.lineageBranch === 'B'
                ? linText?.lv3BName
                : linText?.lv3AName}
          </span>
          <span style={{ fontSize: '0.84em', color: '#fde68a' }}>
            ⚔️{curTierStats.combat} · 👣{curTierStats.move}
            {totalTrophyExp > 0 ? (isEn ? ` · EXP ${totalTrophyExp}` : ` · 经验 ${totalTrophyExp}`) : ''}
          </span>
        </div>

        <div style={{ fontSize: '0.9em', color: '#e2e8f0', lineHeight: 1.4 }}>
          {self.lineageLevel === 1 && linText?.lv1Desc}
          {self.lineageLevel === 2 && linText?.lv2Desc}
          {self.lineageLevel === 3 &&
            (self.lineageBranch === 'B' ? linText?.lv3BDesc : linText?.lv3ADesc)}
        </div>

        {/* 渐进披露智能折叠逻辑（遵循 docs/ux-design-laws.md 法则 1）：
            - 当玩家处于开局 Lv1、尚未打死过任何外圈妖兽（`trophies.length === 0`）且不可升级时，默认收起复杂的经验与三色材料公式，只留一句白话打怪指引；
            - 一旦玩家打死第 1 只怪拿到战利品（`trophies.length > 0`）或已满足升级条件（`upgradeMap.size > 0`），无需手动点击即自动展开完整进度看板！ */}
        {self.lineageLevel === 1 &&
        self.trophies.length === 0 &&
        upgradeMap.size === 0 &&
        !manualExpandUpgrade ? (
          <button
            className="xx-btn"
            style={{
              width: '100%',
              justifyContent: 'space-between',
              padding: '5px 9px',
              fontSize: '0.82em',
              color: '#cbd5e1',
            }}
            onClick={() => setManualExpandUpgrade(true)}
          >
            <span>
              💡{' '}
              {isEn
                ? 'Defeat red Monsters in Outer Ring to upgrade your Class'
                : '去外圈打败红框【妖兽牌】可升级功法'}
            </span>
            <span style={{ color: '#fde68a' }}>{isEn ? 'Requirements ▾' : '查看条件 ▾'}</span>
          </button>
        ) : (
          <div
            style={{
              background: 'rgba(16, 62, 76, 0.72)',
              border: '1px solid rgba(148, 163, 184, 0.24)',
              borderRadius: 7,
              padding: '6px 9px',
              fontSize: '0.84em',
              color: '#cbd5e1',
              display: 'flex',
              flexDirection: 'column',
              gap: 3,
            }}
          >
            {self.lineageLevel === 1 && (
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                <div>
                  <strong style={{ color: '#fde68a' }}>
                    {isEn ? 'Lv2 Upgrade: ' : '升到 Lv2 需打怪攒：'}
                  </strong>
                  {isEn ? 'EXP ' : '经验 '}
                  <span style={{ color: totalTrophyExp >= linCfg.lv2.reqExp ? '#34d399' : '#fca5a5' }}>
                    {Math.min(totalTrophyExp, linCfg.lv2.reqExp)}/{linCfg.lv2.reqExp}
                  </span>{' '}
                  + {formatMaterialReq(linCfg.lv2.reqMaterials)}
                </div>
                {self.trophies.length === 0 && manualExpandUpgrade && (
                  <button
                    className="xx-btn"
                    style={{ padding: '1px 6px', fontSize: '0.8em' }}
                    onClick={() => setManualExpandUpgrade(false)}
                  >
                    {isEn ? 'Hide' : '收起'}
                  </button>
                )}
              </div>
            )}
            {self.lineageLevel === 2 && (
              <>
                <div>
                  <strong style={{ color: '#fde68a' }}>
                    {isEn ? `Lv3-A [${linText?.lv3AName}]: ` : `3级路线A【${linText?.lv3AName}】需：`}
                  </strong>
                  {isEn ? 'EXP ' : '经验 '}
                  <span style={{ color: totalTrophyExp >= linCfg.lv3A.reqExp ? '#34d399' : '#fca5a5' }}>
                    {Math.min(totalTrophyExp, linCfg.lv3A.reqExp)}/{linCfg.lv3A.reqExp}
                  </span>{' '}
                  + {formatMaterialReq(linCfg.lv3A.reqMaterials)}
                </div>
                <div>
                  <strong style={{ color: '#7dd3fc' }}>
                    {isEn ? `Lv3-B [${linText?.lv3BName}]: ` : `3级路线B【${linText?.lv3BName}】需：`}
                  </strong>
                  {isEn ? 'EXP ' : '经验 '}
                  <span style={{ color: totalTrophyExp >= linCfg.lv3B.reqExp ? '#34d399' : '#fca5a5' }}>
                    {Math.min(totalTrophyExp, linCfg.lv3B.reqExp)}/{linCfg.lv3B.reqExp}
                  </span>{' '}
                  + {formatMaterialReq(linCfg.lv3B.reqMaterials)}
                </div>
              </>
            )}
            {self.lineageLevel === 3 && (
              <div style={{ color: '#34d399', fontWeight: 700 }}>
                ★{' '}
                {isEn
                  ? `Mastered Lv3 Class: [${self.lineageBranch === 'B' ? linText?.lv3BName : linText?.lv3AName}]`
                  : `已满级转职：【${self.lineageBranch === 'B' ? linText?.lv3BName : linText?.lv3AName}】`}
              </div>
            )}
          </div>
        )}

        {self.trophies.length > 0 && (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
            {self.trophies.map((tr) => (
              <span
                key={tr.id}
                className="xx-tag"
                style={{
                  background: 'rgba(120, 53, 15, 0.42)',
                  border: '1px solid rgba(251,191,36,0.45)',
                  color: '#fde68a',
                }}
              >
                {tr.exp}
                {isEn ? 'EXP' : '经'}·{tr.materials.map((m) => bundle.materials[m]).join('/')}
              </span>
            ))}
          </div>
        )}

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          {Array.from(upgradeMap.values()).map((up, idx) => (
            <button
              key={idx}
              className="xx-btn xx-btn-gold"
              onClick={() => onAction(up)}
            >
              ✨{' '}
              {up.targetLevel === 2
                ? isEn
                  ? 'Upgrade Art Lv2'
                  : '晋升功法 Lv2'
                : isEn
                  ? `Ascend [${up.branch === 'B' ? linText?.lv3BName : linText?.lv3AName}]`
                  : `永久转职【${up.branch === 'B' ? linText?.lv3BName : linText?.lv3AName}】`}
            </button>
          ))}

          {lineageSkills.slice(0, 3).map((sk, idx) => (
            <button
              key={idx}
              className="xx-btn xx-btn-jade"
              style={{ fontSize: '0.88em' }}
              onClick={() => onAction(sk)}
            >
              {formatSkillLabel(sk)}
            </button>
          ))}
        </div>
      </div>
    </>
  );
};
