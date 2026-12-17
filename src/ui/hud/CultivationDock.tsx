// 修行道途破境、常驻法宝坞与功法转职指挥台（src/ui/hud/CultivationDock.tsx，L6 界面层）。
// 可读性与打击感升级：
// 1. 彻底解除常驻法宝槽的单行 ellipsis 截断，允许双行完整排布，且鼠标悬停任意已装法宝或功法标题均同步在左下弹出 2.2× 高清大卡；
// 2. 绑定 data-vfx-anchor="treasure-dock" 接收手牌装备法宝飞入流光；
// 3. 悬停【主动决斗挑战】按钮时，自动从法力晶石球拉出金色飞剑瞄准弧线，强化杀伐指向感。

// 右侧三大核心修仙成长与对抗分区说明：
// - 模块 A（修行道途）：展示四期九阶当前刻度与下一阶灵力/灵草门槛；条件就绪时亮起灵力冲关（含服仙丹减费变体）及外圈邻格主动 PVP 挑战按钮；
// - 模块 B（常驻法宝坞）：展示当前留场护身法宝与槽位容量上限（练气2/筑基3/结丹4，器修+1），完整双行呈现效果文本并提供主动激发与循环卸下入口；
// - 模块 C（功法与战利品匣）：展示流派当前被动神通与已收集的妖兽战利品（经验+玄铁/妖丹/灵蕴），达标时一键晋升 Lv2 或永久转职 Lv3-A/B。
// 防误触铁律：尚未跨过对应瓶颈的【筑基灵丹】【九转结金丹】与【紫府破婴丹】在模块 B 不暴露单独激发按钮，统一收敛于模块 A 冲关按钮中配套服用！

// 视觉层级、交互防呆与后续扩展规范（供 AI 扩展新突破丹药、灵宠槽位或新流派主动神通时遵守）：
// 1. 权威合法动作驱动原则（Zero Client-Side Rule Duplication）：
//    本组件严禁自行拼接 `{ type: 'BREAKTHROUGH', ... }` 或猜测法力/灵草是否够用；
//    所有可点击按钮 100% 直接遍历自 `view.legalActions`，确保多宝天君减灵、九转丹圣减草、剑修首击减法力等交叉规则与后端引擎绝对一致。
// 2. 高清检视无缝联动：
//    - 悬停模块 B 中的任意已装备法宝条 -> 调用 `setInspectedTarget({ kind: 'card', ... })` 在左下展开 2.2× 完整大卡与循环/一次性说明；
//    - 悬停模块 C 功法卡片 -> 调用 `setInspectedTarget({ kind: 'lineage', ... })` 在左下完整对照 Lv1/Lv2/Lv3-A/Lv3-B 成长路线；
//    - 悬停模块 A 的【主动决斗挑战】按钮 -> 调用 `renderSwordTargetArc(...)` 从法力球拉出金色飞剑瞄准弧线。
// 3. 常驻法宝双动作布局：
//    每件在场法宝右侧最多同时出现两枚小按钮：【激发】（或九窍蕴灵玉的 `-4灵` / `化1灵草` 双按钮）与循环法宝专属的【卸下】（满槽时腾空位入弃牌堆）。

// 九阶修为冲关、烧草抵灵与三大坊市仙丹协同交互详解（与后端 src/engine/rules/breakthrough.ts 严格对齐）：
// 1. 最少烧草自动防呆：
//    规则 3 允许玩家在冲关时“每额外销毁 1 株灵草抵扣 3 点突破灵力”；后端引擎会自动反推补齐当前灵力缺口所需的最小烧草株数 `minBurn`，
//    前端在冲关按钮后缀透明打印 `(烧1草)` / `(-1 Herb)`，绝不展示多烧冤枉草的劣势按钮，让新手零算错账风险！
// 2. 三大瓶颈仙丹专属组合冲关按钮：
//    - 练气后期(2->3 破筑基)：若场上装有【筑基灵丹】，引擎同时给出“常规交草冲关”与“`⚡ [筑基灵丹] 破境冲关`（免1草且-3灵）”两个并列按钮；
//    - 筑基后期(5->6 破结丹)：若场上装有【九转结金丹】，同时给出常规冲关与服丹免2草-3灵按钮；
//    - 结丹后期(8->引元婴劫)：若身处外圈且装有【紫府破婴丹】，同时给出常规引劫与服丹免2草-3灵引劫按钮（提交引劫后当回合立即结束转入护道期）。
// 3. 功法转职材料速查提示：
//    模块 C 战利品匣将玩家已斩杀的每张妖兽浓缩为 `经验·材料` 金色标签（如 `2经·玄铁/灵蕴`），
//    当累计经验 >=2 且含本流派核心材时自动亮起 `✨ 晋升功法 Lv2`；当累计经验 >=4 且凑齐双分支对应双材时并列亮起 `Lv3-A` 与 `Lv3-B` 永久转职金印！
// 4. 五大流派主动神通按钮（每回合限发动 1 次）：
//    - 九转丹圣（丹修 Lv3-A）：并列展示“烧1草 -> +4灵力”与（道基未满 3 时）“烧1草 -> +1道基”；
//    - 毒蛊药王（丹修 Lv3-B）：身处外圈时为每位环形距离 <=2 格的在世对手生成“☠️ 毒蛊逼宫 -> [道号]”定向打击按钮；
//    - 天魔噬魂策（魔修 Lv2+）：为战利品匣内每件战利品提供“献祭毁1战利品 -> +2灵力”爆发入口；
//    - 破界巨灵（器修 Lv3-B）：身处外圈且留有循环法宝时，对场上 <=5 法力妖兽生成“💥 巨灵爆宝秒杀”零法力斩妖按钮。
//
// 布局空间预算：
// 本组件内三大卡片面板全部采用紧凑弹性间距（gap: 6~7px）与等比 `--u` 字号，确保在 1080p / 2K / 4K 及 1280×800 掌机上与上方仙市、下方战报同屏共处。
//
// 典型输入 -> 按钮输出转换样例（方便后续 AI 核对动作绑定关系）：
// - 输入 `legalActions` 含 `{ type: 'BREAKTHROUGH', burnHerbCount: 1, usePillCardId: 'auc_zhujidan' }`
//   -> 模块 A 渲染高亮金钮：`⚡ [筑基灵丹] 破境冲关 (烧1草)`，点击直接透传该原始动作对象；
// - 输入 `legalActions` 含 `{ type: 'ACTIVATE_TREASURE', instanceId: 'c_19', mode: 'herb' }`（九窍蕴灵玉第二模态）
//   -> 模块 B 在该法宝行右侧渲染双模态小钮：`-4灵` 与 `化1灵草`，悬停整行同步在左下弹出《九窍蕴灵玉》2.2× 高清大卡；
// - 输入 `legalActions` 含 `{ type: 'ATTACK_PLAYER', targetPlayerId: 'p2' }`
//   -> 模块 A 渲染赤金杀伐钮：`⚔️ 主动决斗挑战 -> [韩立]`，鼠标滑入时从左下 `data-vfx-anchor="res-mana"` 法力球向该按钮画出金色飞剑瞄准虚线，滑出即刻擦除；
// - 输入 `legalActions` 含 `{ type: 'UPGRADE_LINEAGE', targetLevel: 3, branch: 'A', consumeTrophyIds: ['t1','t2'] }`
//   -> 模块 C 自动对同一 `(targetLevel, branch)` 去重取首条极小战利品消耗组合，避免多件同类妖兽战利品在界面刷出重复转职按钮。
//
// 常驻法宝品性色彩与容量反馈约定：
// - 循环法宝（cycle）：激发或手动卸下后退回个人弃牌堆，随下次洗牌重新上手反复使用；
// - 一次性至宝（once）：激发后永久移入全局放逐堆（换取跨量级爆发收益，如万年灵药匣或破境仙丹）。
import React from 'react';
import { getBundle, getLocale } from '../../data/i18n';
import { loadGameDatabase } from '../../data/loader';
import { renderSwordTargetArc } from '../../presentation/vfx/card-flight';
import type { GameAction } from '../../shared/actions';
import type { PlayerView } from '../../shared/types';
import { setInspectedTarget } from '../state/inspect-context';

export interface CultivationDockProps {
  view: PlayerView;
  onAction: (action: GameAction) => void;
}

export const CultivationDock: React.FC<CultivationDockProps> = ({ view, onAction }) => {
  const db = loadGameDatabase();
  const isEn = getLocale() === 'en-US';
  const bundle = getBundle();
  const self = view.players.find((p) => p.id === view.viewerId);
  if (!self) return null;

  const linText = bundle.lineages[self.lineageId];
  const realmCfg = db.realms[self.realmIndex];
  const realmName = bundle.realms[String(self.realmIndex)]?.name ?? '';
  const nextRealmName =
    self.realmIndex < 8
      ? bundle.realms[String(self.realmIndex + 1)]?.name ?? ''
      : isEn
        ? 'Tribulation'
        : '元婴雷劫';
  const treasureCap = realmCfg.treasureCap + (self.lineageId === 'qi' ? 1 : 0);

  // 从权威 legalActions 中分类筛选三大行动阶段高阶战术动作：
  // 1. breakthroughs：灵力冲关（引擎已自动算出弥补缺口所需的最少烧草数，绝不生成多烧草的亏损选项）；
  // 2. pvpAttacks   ：外圈环形距离 <=1 格主动发起 1v1 2D6 零手牌决斗（受每回 1 次与奇遇禁武双重约束）；
  // 3. lineageSkills：流派专属主动神通（九转丹圣烧草爆灵/回血、毒蛊药王远程施毒、魔修献祭战利品、破界巨灵爆循环法宝秒杀大妖）。
  const breakthroughs = view.legalActions.filter(
    (a): a is Extract<GameAction, { type: 'BREAKTHROUGH' }> => a.type === 'BREAKTHROUGH',
  );
  const pvpAttacks = view.legalActions.filter(
    (a): a is Extract<GameAction, { type: 'INITIATE_PVP' }> => a.type === 'INITIATE_PVP',
  );
  const lineageSkills = view.legalActions.filter(
    (a): a is Extract<GameAction, { type: 'USE_LINEAGE_SKILL' }> => a.type === 'USE_LINEAGE_SKILL',
  );

  // 对等价战利品子集按 (targetLevel + branch) 聚合去重，保持按钮精炼不臃肿
  const upgradeMap = new Map<string, Extract<GameAction, { type: 'UPGRADE_LINEAGE' }>>();
  for (const act of view.legalActions) {
    if (act.type === 'UPGRADE_LINEAGE') {
      const key = `${act.targetLevel}_${act.branch ?? ''}`;
      if (!upgradeMap.has(key)) upgradeMap.set(key, act);
    }
  }

  /** 将五大流派主动神通子类型格式化为直观的双语“消耗 -> 收益/目标”按钮文案 */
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
      {/* 模块 A：四期九阶破境与外圈邻格挑战区 */}
      <div className="xx-panel-card">
        <div className="xx-panel-header">
          <span>
            {bundle.ui.realmHeader} · {realmName} ({self.realmIndex + 1}/9)
          </span>
          <span style={{ fontSize: '0.9em', color: '#fde68a' }}>
            {isEn ? 'Next: ' : '下阶需 '}
            {realmCfg.nextCostQi}
            {bundle.ui.unitQi}
            {realmCfg.nextCostHerbs > 0
              ? ` + ${realmCfg.nextCostHerbs}${isEn ? ' Herb' : '草'}`
              : ''}
          </span>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 7 }}>
          {breakthroughs.length === 0 && pvpAttacks.length === 0 && (
            <span style={{ fontSize: '0.92em', color: '#94a3b8', lineHeight: 1.4 }}>
              {self.tribulationPending
                ? isEn
                  ? '⚡ Tribulation Pending (Roll 2D6 ≥ 9 at next turn start!)'
                  : '⚡ 正在元婴护道期（下回合初引雷渡劫飞升！）'
                : self.turnFlags.breakthroughUsed
                  ? isEn
                    ? 'Breakthrough completed this turn'
                    : '本回合已完成灵力冲关'
                  : isEn
                    ? 'Gather enough Qi/Herbs to Breakthrough (+1 extra Herb = -3 Qi)'
                    : '积攒足够灵力/灵草后可在此破境冲关（多烧 1 株草可抵 3 点灵力）'}
            </span>
          )}

          {/* 枚举所有合法冲关方案：若场上装有对应瓶颈仙丹，引擎同时下发“不吃丹硬冲”与“服丹免草减灵冲”两枚并列金印按钮供玩家抉择 */}
          {breakthroughs.map((bt, idx) => {
            const pill = bt.useTreasureInstanceId
              ? self.treasures.find((t) => t.instanceId === bt.useTreasureInstanceId)
              : undefined;
            const pillText = pill ? `[${bundle.cards[pill.cardId]?.name}] ` : '';
            const burnText =
              bt.burnHerbs > 0
                ? isEn
                  ? `(-${bt.burnHerbs} Herb)`
                  : `(烧${bt.burnHerbs}草)`
                : '';
            return (
              <button
                key={idx}
                className="xx-btn xx-btn-gold"
                onClick={() => onAction(bt)}
              >
                ⚡ {pillText}
                {bundle.ui.breakthrough} → {nextRealmName} {burnText}
              </button>
            );
          })}

          {/* 外圈邻格主动 PVP 挑战按钮：鼠标悬停时自动从左下法力晶石球向该战帖拉出金色飞剑瞄准弧线，直观提示法力消耗与杀伐指向 */}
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

      {/* 模块 B：常驻法宝坞（绑定飞牌装备锚点 + 悬停 2.2× 高清大卡完整检视） */}
      <div className="xx-panel-card" data-vfx-anchor="treasure-dock">
        <div className="xx-panel-header">
          <span>
            {bundle.ui.treasureHeader} ({self.treasures.length}/{treasureCap})
          </span>
        </div>

        {self.treasures.length === 0 ? (
          <div style={{ fontSize: '0.92em', color: '#94a3b8' }}>
            {isEn
              ? 'No Treasures equipped (play Treasure cards from hand for passive bonuses)'
              : '暂无护身法宝（从手牌打出法宝卡即可常驻留场提供每回加成）'}
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            {self.treasures.map((eq) => {
              const cText = bundle.cards[eq.cardId];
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
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 8,
                    padding: '7px 10px',
                    borderRadius: 7,
                    background: 'rgba(30, 41, 59, 0.78)',
                    border: '1px solid rgba(201,164,92,0.35)',
                  }}
                >
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: '0.98em', fontWeight: 700, color: '#fffbeb' }}>
                      {cText?.name}
                      <span style={{ fontSize: '0.84em', color: '#a8b5ca', marginLeft: 8 }}>
                        {cText?.typeLabel}
                      </span>
                    </div>
                    <div style={{ fontSize: '0.88em', color: '#e2e8f0', lineHeight: 1.35 }}>
                      {cText?.desc}
                    </div>
                  </div>

                  <div style={{ display: 'flex', gap: 5, flexShrink: 0 }}>
                    {actActions.map((act, i) => (
                      <button
                        key={i}
                        className="xx-btn xx-btn-gold"
                        style={{ padding: '4px 8px', fontSize: '0.88em' }}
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
                        style={{ padding: '4px 7px', fontSize: '0.85em' }}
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

      {/* 模块 C：功法双分支转职树与妖兽战利品匣 */}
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
          <span style={{ fontSize: '0.88em', color: '#a8b5ca' }}>
            {isEn ? `Trophies: ${self.trophies.length}` : `战利品: ${self.trophies.length} 件`}
          </span>
        </div>

        <div style={{ fontSize: '0.92em', color: '#e2e8f0', lineHeight: 1.45 }}>
          {self.lineageLevel === 1 && linText?.lv1Desc}
          {self.lineageLevel === 2 && linText?.lv2Desc}
          {self.lineageLevel === 3 &&
            (self.lineageBranch === 'B' ? linText?.lv3BDesc : linText?.lv3ADesc)}
        </div>

        {/* 战利品经验与材料胶囊条：如千年蛟龙皇浓缩展示为 "2经·玄铁/妖丹/灵蕴"，一眼核对距离 Lv2(2经1材) / Lv3(4经2材) 缺口 */}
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

        {/* 功法晋升转职与流派主动神通操作栏：所有按钮均仅在满足前置条件且本回合限额未用时动态点亮，零无效灰按钮堆砌 */}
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
              style={{ fontSize: '0.9em' }}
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
