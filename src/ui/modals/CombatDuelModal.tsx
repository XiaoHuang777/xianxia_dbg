// 场外杀人夺宝、宗门遁令突围、2D6 滚骰五维战力对峙与战败逃脱三路抉择弹窗（src/ui/modals/CombatDuelModal.tsx，L6 界面层）。
// 核心博弈透明化升级（v0.3.0）：
// 1. 新增 COMBAT_TOKEN_ESCAPE（开战前宗门遁令突围窗口）：被攻或被夺宝的防守方可在开战前消耗 1 枚遁令掷 1D6>=3（67%，持虚空挪移令 100%）化虹免战；
// 2. 2D6 动态滚骰与五维战力拆解公式条：开战或重投时播放 340ms 骰面滚动特效，并精确拆解【功法 + 境界 + 双骰 + 法宝常驻 + 特性修正 + 战中爆发 = 总战力】；
// 3. 买命灵石精确回显与破财中断护道警示：调用引擎同源 computeEscapeStoneCost 精确打印买命灵石数（即使灵石不足也透明显示缺口），并醒目提示移位逃脱将中断元婴护道。
// 四阶段 PVP 杀伐与夺宝博弈卷轴设计全解（完整覆盖规则 5–7 及 v0.3.0 新增博弈机制）：
// 1. 阶段一 —— 场外“跳过下一回合杀人夺宝”询问（`INTERRUPT_SNATCH`）：
//    - 触发时机：外圈修士用灵力购入非妖兽卡后，按顺时针席位逐一询问环形距离 `<= 2` 格（魔修诡道阴魔 `<= 3` 格）且未挂跳回标记的存活外圈修士；
//    - 情报辅助：弹窗顶栏直接回显原买家当前持有的【宗门遁令】枚数与【在场法宝】件数，并提示玩家可点击屏幕正上方的【👁️ 暂收卷轴】
//      先点开原买家顶栏席位检视其公开弃牌堆与 `❓暗藏纳戒` 数量，算准胜率再决定是否押上下回合行动权开抢！
// 2. 阶段二 —— 开战前防守方【宗门遁令】化虹突围询问（`COMBAT_TOKEN_ESCAPE`）：
//    - 触发条件：无论被邻格主动挑战还是被场外杀人夺宝，只要防守方当前 `escapeTokens >= 1`（上限 1 枚，进内圈宗门或打《金蝉护身符》补满），
//      在双方暗藏法宝翻开与投掷 2D6 之前优先切入本窗口；
//    - 概率与联动回显：自动检测防守方场上是否装有外圈法宝《虚空挪移令》（`out_xukong`）——若有则高亮提示 `100% 必成免战`，否则明确标注 `1D6 ≥ 3 (67% 免战)`；
//    - 元婴护道防坑红框警告：若防守方正挂着 `tribulationPending` 元婴护道标记，醒目警示“捏碎遁令突围会发生 1 格位移，将导致本次元婴雷劫中断（退还 1 株灵草）”，
//      防止战力占优的护道者误点遁令自断飞升大道！
// 3. 阶段三 —— 2D6 滚骰动画与五维透明战力对峙台（`COMBAT_REACTION`）：
//    - 暗藏纳戒亮剑：进入本阶段瞬间，后端 `startPvpCombat` 已将攻守双方纳戒中暗藏的战斗法宝全部翻转 `revealed = true` 明牌亮出；
//    - 320ms 桌面滚骰临场反馈：通过监听双骰签名 `diceSig`（覆盖开战首投与诛仙剑狂战中单骰重投），以 55ms 步进循环跳动 5 帧六面骰字符 `⚀..⚅` 后落定真实点数；
//    - 同源五维战力拆解（`computeCombatPowerBreakdown`）：
//      左右并列打印攻方与守方的每一分来源：`功法基础 ｜ 境界 +X ｜ 双骰 +Y ｜ 法宝常驻 +Z ｜ 特性修正(如体修守+1/护道守-1/多宝法宝数/毒蛊+2) ｜ 战中爆发 +W = 总战力`，
//      并在右上角常驻标明平局三级仲裁链（`总战力高者胜 -> 打平比小阶境界高者胜 -> 再平判守方稳守获胜`），让守方看着攻方亮完牌后的精确差值理性决定交不交保命法宝！
//    - 法宝激发数值守恒说明：在战中点击 `🗡️ 祭出【法宝】` 弃置/放逐战斗法宝时，其原本留场的常驻攻防加值在本场决斗中【保留不扣】，并在其基础上额外叠加主动爆发战力。
// 4. 阶段四 —— 战败强制逃脱三梯度止损与买命灵石精确账单（`COMBAT_DEFEAT_CHOICE`）：
//    - 彻底消灭“买命灵石不知道具体要付几颗”的黑盒痛点：直接调用引擎同源 `computeEscapeStoneCost(self, winner)`（自动计入大境底价、体修/飞舟减免、诡道阴魔减半与诛仙剑狂胜者敲诈+1），
//      在标题栏与每一颗破财逃脱按钮上直接印出精确买命价 `付 X 石 → 遁往 [外圈无人空格]`；即便玩家当前灵石不足无法破财，也在该栏透明写出 `本场买命需 X 枚灵石（你当前仅有 Y 枚）`！
//    - 破财与玉牌中断护道铁律公示：当败者处于 `tribulationPending` 时，顶部亮起琥珀色法则横幅，明确对比唯有【东皇残钟（无损留原地）】能保住元婴护道，
//      而选择【护身玉牌移位】【破财消灾移位】或【重伤退回内圈宗门（顺带补满 1 枚宗门遁令）】均会立即中断元婴护道并退还 1 株灵草。
// 5. 决斗五维战力拆解具体算账样例（方便后续 AI 维护 UI 排版与核对交叉被动）：
//    - 样例一（体修守方被挑战）：
//      筑基中期（`realmBonus = +4`）Lv2 体修（`lineageBase = 4`，体修防守额外 `specialMod = +1`），投出 `[3, 5]`（`diceSum = 8`），
//      场上装有《青钢飞剑》（`passiveCombat = +1`）与《玄铁护心镜》（`passiveDefense = +2` -> `treasurePassive = 3`），尚未激发主动反应（`reactionBonus = 0`）
//      -> 界面清晰打印：`功法 4 ｜ 境界 +4 ｜ 双骰 +8 ｜ 法宝常驻 +3 ｜ 特性 +1 = 总战力 20`！
//    - 样例二（护道期修士被围猎）：
//      结丹后期（`realmBonus = +8`）Lv3 丹修处于 `tribulationPending = true`（护道分心导致防守 `specialMod = -1`），界面自动显示 `特性 -1`，零暗箱扣分。
//    - 样例三（多宝天君与毒蛊药王交叉修正）：
//      器修 Lv3-A【多宝天君】面前每有 1 件在场法宝，决斗自动累加 `+1` 特性战力；丹修 Lv3-B【毒蛊药王】主动进攻已挂毒目标时自动累加 `+2` 特性战力，
//      全部由 `computeCombatPowerBreakdown` 一次性算出并呈现在 `Trait / 特性` 栏位。
// 6. 战中反应（COMBAT_REACT）四大高阶职业与法宝动作展示契约：
//    - `reactionType === 'pass'`          : 金色主按钮置顶 `✓ 结印停手（结算当前战力）`，稳赢或决定保存实力时一击落槌；
//    - `reactionType === 'treasure'`      : 赤红杀伐钮 `🗡️ 祭出【法宝名】`（循环法宝激发后退入弃牌堆，一次性雷珠/剑阵激发后永久放逐）；
//    - `reactionType === 'jian_reroll'`   : 剑修 Lv3-A【诛仙剑狂】专属 `🎲 剑狂重投第 1/2 颗骰 (当前 X 点)`，重投后取前后较高值且重新触发 320ms 滚骰反馈；
//    - `reactionType === 'zhen_burn_spell'`: 阵符修 Lv3-B【神符天师】专属 `🔥 天师焚符【弃牌堆法术名】(+2)`，边烧废旧吐纳诀提纯牌组边涨战力；
//    - `reactionType === 'qi_Detonate'`   : 器修 Lv3-B【破界巨灵】专属 `💥 巨灵引爆【循环法宝名】(+4)`，将聚灵蒲团等非战斗循环法宝化作巨额战力重锤！
// 7. 动态滚骰定时器清理安全（`useEffect([diceSig])`）：
//    - 采用 `55ms × 5 帧 = 275ms` 轻量整数步进动画，滚动期间总战力数字显示 `…` 营造开奖悬念，落定瞬间同步展示最终骰面与总分；
//    - 组件卸载或连续快速重投时 `return () => clearInterval(timer)` 立即回收旧定时器，绝无已卸载组件 `setState` 内存警告。
// 8. 与顶层 `ModalRouter`「暂收卷轴」的零冲突配合：
//    - 本组件内部所有状态均派生自权威 `view`（仅 `rollingTick` 为 275ms 瞬态视觉装饰），因此玩家在夺宝、遁令、反应或逃脱任一子阶段点击顶部【👁️ 暂收卷轴】
//      查看完星盘空位或对手弃牌堆后再点展开，所有合法决策按钮均分毫不差原样恢复。
// 9. 决斗反应窗口攻守先后手信息博弈深度说明（为什么攻方先全部交完、守方再后手应对）：
//    - 在 `COMBAT_REACTION` 中，引擎先固定 `cb.stage = 'attacker_react'`：进攻方（或主动开抢的夺宝者）必须先决定是否祭出追魂雷、是否使用剑狂单骰重投，直至攻方点击【结印停手】；
//    - 随后引擎切入 `cb.stage = 'defender_react'` 将优先权移交防守方：此时攻方的最终总战力（`atkBreak.total`）已彻底明牌锁死在左侧面板！
//    - 防守方看着右侧自己的当前总战力（`defBreak.total`）与顶部“平局先比小阶境界、再平守方胜”规则，能够精确口算出：
//      ① 若自身当前战力已追平（且境界不低于攻方）或已反超，直接点【结印停手】即可零损耗守住胜利，绝不白交珍贵的一次性保命杀器；
//      ② 若还差 `2` 点战力才能守平，可精准挑一件 `+2` 循环飞剑或焚一张废符逆转战局；若差距过大追无可追，也可果断停手保留战斗法宝留待下次再用！
// 10. 宗门遁令（`COMBAT_TOKEN_ESCAPE`）与战败护身至宝（`prevent_treasure`）战术差异对比：
//    - 【宗门遁令】是在**开战前**使用：一旦 `1D6 >= 3`（或持虚空挪移令 100%）突围成功，双方根本不进入决斗，你的暗藏纳戒底牌无需翻开暴露，且被夺宝的新购卡 100% 保住；
//    - 【护身玉牌 / 东皇残钟】是在**战败后**使用：若为被杀人夺宝战败，新购卡在决斗落幕瞬间已被抢夺者截胡（原买家本身免除战败逃脱罚，无需交玉牌）；
//      仅在常规遭遇战败北、或自己主动开抢别人反遭反杀败北时，才进入 `COMBAT_DEFEAT_CHOICE` 决定交至宝、付买命灵石还是重伤退回宗门。
// 11. 战败选格防拥堵与回宗补令提示：
//    - 破财消灾（`escapes`）仅列出当前外圈无其他存活修士驻留的安全空格，玩家可结合【暂收卷轴】挑选紧邻下轮野生灵草或万宝坊市的黄金空格落脚；
//    - 重伤损道（`injuries`）开放全部四座独立内圈宗门（`I-1..I-4`）任选退回：不仅能进入绝对禁武区喘息，还能在踏入宗门的瞬间白拿补满 `1` 枚【宗门遁令】！
// 12. 渲染健壮性守卫：
//    - 所有子分支入口均同时校验 `view.phase` 与对应上下文非空（`view.snatchWindow / view.tokenEscapeWindow / view.combat`），在极端网络帧切换间隙安全返回 `null` 零崩溃。
// 13. 夺宝决策前瞻战力天平与决斗台赌注重宝陈列契约（v0.3.6）：
//    - 为什么在 `INTERRUPT_SNATCH` 询问窗直接计算双方 `[0, 0]` 骰点下的固定保底战力：
//      以往玩家面对“要不要押上下回合开抢”时，需要自己心算双方境界加值、流派基础战力、体修守方加成与护道分心减值，门槛偏高；
//      调用引擎同源 `computeCombatPowerBreakdown(self, buyer, [0, 0], false, 0)` 与 `computeCombatPowerBreakdown(buyer, self, [0, 0], true, 0)` 后：
//      * 本人视角包含本人全部已装备法宝（含本人暗藏纳戒法宝，因为 `self.treasures` 对本人明牌可见）；
//      * 买家视角仅统计其已公开法宝（尚未翻开的暗藏战斗法宝在 `PlayerView` 中被投影为 `cardId: 'hidden_treasure'`，配表查无此卡自动计 0，不泄露底牌！）；
//      * 同时单独统计 `buyer.treasures.filter(t => t.cardId === 'hidden_treasure').length` 作为显著黄字风险预警（“留神：买家纳戒暗藏 N 件未亮明的战斗法宝”），
//        既帮玩家秒算公开面板优劣，又完整保留暗藏纳戒的心理博弈悬念！
//    - 为什么在 `COMBAT_REACTION` 台面中央增设【本场争夺赌注重宝】悬停条：
//      把本场正在争夺的 `cb.snatchCard` 按六色稀有度边框高光摆在攻守总分正上方，玩家在每一次决定交不交追魂雷、重不重投骰子时都能直观感受到“赢了这张紫卡/金卡就是我的”，大幅提升夺宝临场代入感。

import React, { useEffect, useState } from 'react';
import { resolveCardVisualMeta } from '../../data/asset-resolver';
import { getBundle, getLocale } from '../../data/i18n';
import { loadGameDatabase } from '../../data/loader';
import { computeCombatPowerBreakdown, computeEscapeStoneCost } from '../../engine';
import type { GameAction } from '../../shared/actions';
import type { PlayerView } from '../../shared/types';
import { CardView } from '../cards/CardView';
import { setInspectedTarget } from '../state/inspect-context';

const DICE_GLYPHS = ['⚀', '⚁', '⚂', '⚃', '⚄', '⚅'];

export interface CombatDuelModalProps {
  view: PlayerView;
  onAction: (action: GameAction) => void;
}

export const CombatDuelModal: React.FC<CombatDuelModalProps> = ({ view, onAction }) => {
  const bundle = getBundle();
  const isEn = getLocale() === 'en-US';
  const self = view.players.find((p) => p.id === view.viewerId);

  // 2D6 开战与重投动态滚骰状态：每次进入决斗或骰面更新时短暂滚动 5 帧 × 55ms = 275ms 强化桌面掷骰临场感
  const [rollingTick, setRollingTick] = useState(0);
  // 拼接攻守双方 4 颗骰子的组合签名（样例：`"3,5_2,6"`）；仅当首次开战掷骰或诛仙剑狂发动单骰重投导致点数变化时触发重滚
  const diceSig = view.combat
    ? `${view.combat.attackerDice.join(',')}_${view.combat.defenderDice.join(',')}`
    : '';

  // 滚骰帧步进副作用：组件卸载或连续重投时自动 `clearInterval` 回收旧句柄，防止异步回调污染已关闭弹窗
  useEffect(() => {
    if (!diceSig) return;
    let frame = 1;
    setRollingTick(frame);
    const timer = setInterval(() => {
      frame += 1;
      if (frame > 5) {
        setRollingTick(0);
        clearInterval(timer);
      } else {
        setRollingTick(frame);
      }
    }, 55);
    return () => clearInterval(timer);
  }, [diceSig]);

  if (!self) return null;
  const nameOf = (pid: string | null | undefined) =>
    view.players.find((p) => p.id === pid)?.name ?? '';

  // 1. 场外“跳过下一回合杀人夺宝”顺时针询问警报
  if (view.phase === 'INTERRUPT_SNATCH' && view.snatchWindow) {
    const sw = view.snatchWindow;
    const buyer = view.players.find((p) => p.id === sw.buyerId);
    const yesAct = view.legalActions.find((a) => a.type === 'DECLARE_SNATCH' && a.snatch);
    const noAct = view.legalActions.find((a) => a.type === 'DECLARE_SNATCH' && !a.snatch);
    // 实时推演双方不含两颗骰子随机数的公开保底战力（让玩家一眼算清抢夺胜算，告别盲抢或不敢抢！）：
    // - 算例：若本尊为筑基前期剑修 Lv2（功法 4 + 境界 2 + 青钢飞剑 1 = 保底 7），买家为练气后期丹修 Lv1（功法 2 + 境界 1 = 公开保底 3），
    //   面板直接并列呈现 `你的保底战力：7 vs 买家公开保底：3`，玩家无需切屏查表即可直观判断己方占优 4 点；
    // - 若买家装备了尚未亮剑的战斗法宝（投影层 `cardId === 'hidden_treasure'`），此处额外提取件数亮出黄字提醒，杜绝因漏看对手纳戒而轻敌翻车。
    const myStaticBase = buyer
      ? computeCombatPowerBreakdown(self, buyer, [0, 0], false, 0).total
      : 0;
    const buyerPublicBase = buyer
      ? computeCombatPowerBreakdown(buyer, self, [0, 0], true, 0).total
      : 0;
    const buyerHiddenRelics = buyer
      ? buyer.treasures.filter((t) => t.cardId === 'hidden_treasure').length
      : 0;

    return (
      <div className="xx-modal-backdrop">
        <div className="xx-modal-scroll">
          <div className="xx-panel-header">
            <span>
              ⚔️ {isEn ? 'Snatch Opportunity!' : '杀人夺宝良机！'}【{nameOf(sw.buyerId)}】
              {isEn ? 'just bought an Outer card' : '刚在外圈购入重宝'}
            </span>
            {buyer && (
              <span style={{ fontSize: '0.88em', color: '#fde68a' }}>
                {isEn
                  ? `Buyer Tokens: ${buyer.escapeTokens} · Relics: ${buyer.treasures.length}`
                  : `买家遁令: ${buyer.escapeTokens} 枚 · 在场法宝: ${buyer.treasures.length} 件`}
              </span>
            )}
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 18, flexWrap: 'wrap' }}>
            {/* 夺宝目标新购卡牌高清展示与抢夺收益/败北代价透明清单 */}
            <CardView cardId={sw.purchasedCard.cardId} />
            <div style={{ flex: 1, minWidth: 250, display: 'flex', flexDirection: 'column', gap: 10 }}>
              {/* 双方公开保底战力天平：直接消除玩家“不知道自己能不能打赢”的决策门槛 */}
              {buyer && (
                <div
                  style={{
                    background: 'rgba(15, 23, 42, 0.72)',
                    border: '1px solid rgba(251, 191, 36, 0.45)',
                    borderRadius: 9,
                    padding: '8px 12px',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 4,
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontWeight: 800 }}>
                    <span style={{ color: '#fda4af' }}>
                      🗡️ {isEn ? `Your Base: ${myStaticBase} (+2 dice)` : `你的保底战力：${myStaticBase}（+两颗骰子）`}
                    </span>
                    <span style={{ color: '#facc15' }}>VS</span>
                    <span style={{ color: '#93c5fd' }}>
                      🛡️ {isEn ? `Buyer Public: ${buyerPublicBase} (+2 dice)` : `买家公开保底：${buyerPublicBase}（+两颗骰子）`}
                    </span>
                  </div>
                  {(buyerHiddenRelics > 0 || buyer.escapeTokens > 0) && (
                    <div style={{ fontSize: '0.86em', color: '#fde68a' }}>
                      {buyerHiddenRelics > 0
                        ? isEn
                          ? `⚠️ Caution: Buyer hides ${buyerHiddenRelics} concealed combat Treasure(s) in ring! `
                          : `⚠️ 留神：买家纳戒暗藏 ${buyerHiddenRelics} 件未亮明的战斗法宝！ `
                        : ''}
                      {buyer.escapeTokens > 0
                        ? isEn
                          ? '🪙 Buyer holds 1 Escape Token (67% chance to dodge fight & keep card).'
                          : '🪙 买家手握 1 枚宗门遁令（有 67% 概率化虹免战保牌）。'
                        : ''}
                    </div>
                  )}
                </div>
              )}
              <div style={{ lineHeight: 1.55 }}>
                <strong>{bundle.ui.snatchPrompt}</strong>
                <div style={{ color: '#cbd5e1', marginTop: 6, lineHeight: 1.55 }}>
                  • {isEn ? 'Win Duel: Seize this new card straight into your Discard pile!' : '✅ 抢牌打赢：直接把对方刚买的这张好牌抢进你的弃牌堆（对方白花了灵力）！'}
                  <br />•{' '}
                  {isEn
                    ? 'Cost & Risk: Regardless of win/loss, you rest (skip) your next turn; if you lose, you also take defeat retreat.'
                    : '⚠️ 代价与风险：只要出手开抢，你的下一回合就要休息跳过一次；万一没打赢还要承受战败逃跑惩罚。'}
                  <br />•{' '}
                  {isEn
                    ? 'Tip: Click "Peek Table" on top to check their Relics & Discard on the side seats first!'
                    : '💡 拿不准打不打得过？先点屏幕最上方的【👁️ 暂收卷轴】点开星盘两侧他的名牌看看法宝和弃牌堆！'}
                </div>
              </div>
              <div style={{ display: 'flex', gap: 12 }}>
                {yesAct && (
                  <button className="xx-btn xx-btn-danger" onClick={() => onAction(yesAct)}>
                    ⚔️ {isEn ? 'Skip Next Turn & Snatch!' : '跳过下回合，开抢！'}
                  </button>
                )}
                {noAct && (
                  <button className="xx-btn" onClick={() => onAction(noAct)}>
                    {isEn ? 'Let Pass' : '隐忍放行'}
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // 1.5 开战前防守方【宗门遁令】化虹突围窗口（v0.3.0 新增令牌机制）
  if (view.phase === 'COMBAT_TOKEN_ESCAPE' && view.tokenEscapeWindow) {
    const tw = view.tokenEscapeWindow;
    const useAct = view.legalActions.find(
      (a) => a.type === 'USE_ESCAPE_TOKEN' && a.useToken,
    );
    const fightAct = view.legalActions.find(
      (a) => a.type === 'USE_ESCAPE_TOKEN' && !a.useToken,
    );
    const hasXukong = self.treasures.some((t) => t.cardId === 'out_xukong');

    return (
      <div className="xx-modal-backdrop">
        <div className="xx-modal-scroll">
          <div className="xx-panel-header">
            <span>
              🪙{' '}
              {tw.kind === 'snatch'
                ? isEn
                  ? `[${nameOf(tw.attackerId)}] is attempting to Snatch your new card!`
                  : `【${nameOf(tw.attackerId)}】欲杀人夺宝截胡你的新牌！`
                : isEn
                  ? `[${nameOf(tw.attackerId)}] launched a Duel against you!`
                  : `【${nameOf(tw.attackerId)}】向你发起外圈决斗挑战！`}
            </span>
            <span style={{ color: '#fde68a' }}>
              {isEn ? `Escape Tokens: ${self.escapeTokens}/1` : `持有宗门遁令: ${self.escapeTokens}/1`}
            </span>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 18, flexWrap: 'wrap' }}>
            {tw.snatchCard && <CardView cardId={tw.snatchCard.cardId} />}
            <div style={{ flex: 1, minWidth: 250, display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ lineHeight: 1.55, color: '#e2e8f0' }}>
                {isEn
                  ? `Spend 1 Sect Escape Token to roll 1 die (3 or higher escapes — ${hasXukong ? '100% Guaranteed via Void Token!' : '67% success'}) to cancel this duel and step away safely.`
                  : `要不要捏碎 1 枚【宗门遁令】免战溜走？掷 1 颗骰子，掷出 3 点或以上（${
                      hasXukong ? '当前装备《虚空挪移令》100% 必定成功！' : '成功率 67%'
                    }）就能当场取消这场战斗并退到旁边安全格（若被抢牌，刚买的新牌也能平安保住！）。`}
              </div>
              {/* 元婴护道期捏碎遁令防误触红框警报：提醒防守方移位突围会中断下回合初的雷劫 */}
              {self.tribulationPending && (
                <div
                  style={{
                    color: '#fda4af',
                    background: 'rgba(127, 29, 29, 0.38)',
                    border: '1px solid #fb7185',
                    borderRadius: 7,
                    padding: '6px 10px',
                    fontSize: '0.92em',
                  }}
                >
                  ⚠️{' '}
                  {isEn
                    ? 'Warning: Escaping via Token shifts your position and interrupts Final Tribulation (+1 Herb refunded)!'
                    : '护道警示：你正处于问鼎护道期！若捏碎遁令突围移位，将中断本次问鼎天劫（退还 1 株灵草）！'}
                </div>
              )}
              <div style={{ color: '#94a3b8', fontSize: '0.88em' }}>
                {isEn
                  ? 'Note: Tokens refill to 1 whenever you step back into an Inner Sect via its Sect Gate.'
                  : '补充途径：从外圈山门走 1 步退回内圈宗门，或打出《金蝉护身符》即可重新补满 1 枚遁令。'}
              </div>

              <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginTop: 4 }}>
                {useAct && (
                  <button className="xx-btn xx-btn-gold" onClick={() => onAction(useAct)}>
                    🪙{' '}
                    {hasXukong
                      ? isEn
                        ? 'Use Escape Token (100% Escape!)'
                        : '捏碎宗门遁令（虚空令 100% 必成免战！）'
                      : isEn
                        ? 'Use Escape Token (Roll 3+ on 1 die · 67%)'
                        : '捏碎宗门遁令溜走（1颗骰子掷3点以上免战 · 67%成功）'}
                  </button>
                )}
                {fightAct && (
                  <button className="xx-btn xx-btn-danger" onClick={() => onAction(fightAct)}>
                    ⚔️ {isEn ? 'Keep Token & Fight!' : '保留遁令，亮剑迎战！'}
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // 2. PVP 2D6 零手牌决斗实时反应舞台（开战瞬间暗藏法宝已全部亮明，透明展示五维战力拆解）
  if (view.phase === 'COMBAT_REACTION' && view.combat) {
    const cb = view.combat;
    const atk = view.players.find((p) => p.id === cb.attackerId)!;
    const def = view.players.find((p) => p.id === cb.defenderId)!;

    // 调用 L2 引擎只读同源公式计算攻守双方五维战力明细，确保前端展示的每一项加减分与后端胜负结算 100% 一致零偏差
    const atkBreak = computeCombatPowerBreakdown(
      atk,
      def,
      cb.attackerDice,
      false,
      cb.attackerReactionBonus,
    );
    const defBreak = computeCombatPowerBreakdown(
      def,
      atk,
      cb.defenderDice,
      true,
      cb.defenderReactionBonus,
    );

    // 渲染单颗六面骰字符：滚骰过渡期内按偏移量循环展示动态骰面，静止后展示真实点数符号与数字（样例：`val=5` -> `"⚄5"`）
    const renderDieFace = (val: number, seedOffset: number): string => {
      if (rollingTick > 0) {
        return DICE_GLYPHS[(rollingTick + seedOffset) % 6];
      }
      return `${DICE_GLYPHS[Math.max(0, Math.min(5, val - 1))]}${val}`;
    };

    // 将五维战力结构格式化为单行算式（样例：`"功法 4 ｜ 境界 +4 ｜ 双骰 +8 ｜ 法宝常驻 +3 ｜ 特性 +1"`），零值修饰项自动省略防干扰
    const formatBreakdownLine = (b: ReturnType<typeof computeCombatPowerBreakdown>): string => {
      const parts = [
        `${isEn ? 'Heart Art' : '心法'} ${b.lineageBase}`,
        `${isEn ? 'Realm' : '境界'} +${b.realmBonus}`,
        `${isEn ? 'Dice' : '两颗骰子'} +${b.diceSum}`,
        `${isEn ? 'Relics' : '法宝常驻'} +${b.treasurePassive}`,
      ];
      if (b.specialMod !== 0) {
        parts.push(`${isEn ? 'Trait' : '特性'} ${b.specialMod > 0 ? `+${b.specialMod}` : b.specialMod}`);
      }
      if (b.reactionBonus > 0) {
        parts.push(`${isEn ? 'Burst' : '战中爆发'} +${b.reactionBonus}`);
      }
      return parts.join(' ｜ ');
    };

    return (
      <div className="xx-modal-backdrop">
        <div className="xx-modal-scroll" style={{ width: 'min(calc(840 * var(--u)), 95vw)' }}>
          <div className="xx-panel-header">
            <span>
              ⚔️ {isEn ? 'Immortal Duel' : '仙途对决'}（
              {cb.kind === 'snatch'
                ? isEn
                  ? 'Snatch Battle · Hidden Relics Revealed!'
                  : '杀人夺宝战 · 双方暗藏纳戒已亮剑揭晓！'
                : isEn
                  ? 'Outer Encounter · Hidden Relics Revealed!'
                  : '外圈遭遇战 · 双方暗藏纳戒已亮剑揭晓！'}
              ）
            </span>
            <span style={{ color: '#fef08a' }}>
              {isEn ? 'Tie-breaker: Higher Realm > Defender wins' : '平局仲裁：比小阶境界 -> 再平守方胜'}
            </span>
          </div>

          {/* 夺宝战核心焦点赌注条：
              - 仅当 `cb.kind === 'snatch'` 且存在涉案卡牌 `cb.snatchCard` 时挂载于五维战力对峙台正上方；
              - 通过 `resolveCardVisualMeta` 同步提取该重宝的六阶稀有度边框色与高亮前景色，鼠标移入即刻联动左下 2.2× 高清大卡浮层。 */}
          {cb.kind === 'snatch' && cb.snatchCard && (() => {
            const db = loadGameDatabase();
            const stakeCfg = db.cardById[cb.snatchCard.cardId];
            const stakeMeta = stakeCfg ? resolveCardVisualMeta(stakeCfg) : undefined;
            const stakeName = bundle.cards[cb.snatchCard.cardId]?.name ?? cb.snatchCard.cardId;
            return (
              <div
                onMouseEnter={() =>
                  setInspectedTarget({
                    kind: 'card',
                    cardId: cb.snatchCard!.cardId,
                    zoneLabel: isEn ? 'Contested Prize' : '本场争夺重宝',
                  })
                }
                onMouseLeave={() => setInspectedTarget(null)}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 10,
                  padding: '7px 14px',
                  borderRadius: 9,
                  background: 'linear-gradient(90deg, rgba(120,53,15,0.45), rgba(88,28,135,0.52), rgba(120,53,15,0.45))',
                  border: `1.5px solid ${stakeMeta?.borderHex ?? '#fbbf24'}`,
                  cursor: 'var(--cursor-inspect)',
                }}
              >
                <span style={{ fontWeight: 800, color: '#fef08a' }}>
                  🔥 {isEn ? 'Contested Treasure:' : '本场争夺赌注重宝：'}
                </span>
                <span
                  style={{
                    fontWeight: 900,
                    fontSize: '1.08em',
                    color: stakeMeta?.accentHex ?? '#fffbeb',
                    textDecoration: 'underline',
                  }}
                >
                  《{stakeName}》
                </span>
                <span style={{ fontSize: '0.86em', color: '#e2e8f0' }}>
                  {isEn
                    ? `(Attacker ${atk.name} seizes on win · Defender ${def.name} keeps on win)`
                    : `（攻方【${atk.name}】赢则横刀截胡 ｜ 守方【${def.name}】赢则保住新牌）`}
                </span>
              </div>
            );
          })()}

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: '1fr auto 1fr',
              alignItems: 'center',
              gap: 14,
              padding: 14,
              borderRadius: 10,
              background: 'rgba(16, 62, 76, 0.9)',
              border: '1px solid rgba(201,164,92,0.34)',
            }}
          >
            {/* 攻方五维战力拆解卡 */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
                <span style={{ fontWeight: 800, color: '#fda4af', fontSize: '1.12em' }}>
                  🗡️ {isEn ? 'Attacker' : '攻方'}：{atk.name}
                </span>
                <span style={{ fontSize: '1.55em', fontWeight: 900, color: '#fffbeb' }}>
                  {rollingTick > 0 ? '…' : atkBreak.total}
                </span>
              </div>
              <div style={{ fontSize: '1.18em', color: '#fde68a', letterSpacing: 2 }}>
                🎲 {renderDieFace(cb.attackerDice[0], 1)} + {renderDieFace(cb.attackerDice[1], 4)} ={' '}
                <strong>{rollingTick > 0 ? '?' : atkBreak.diceSum}</strong>
              </div>
              <div style={{ fontSize: '0.86em', color: '#cbd5e1', lineHeight: 1.4 }}>
                {formatBreakdownLine(atkBreak)}
              </div>
              {atk.treasures.length > 0 && (
                <div style={{ fontSize: '0.82em', color: '#facc15' }}>
                  {isEn ? 'Relics: ' : '在场法宝：'}
                  {atk.treasures.map((t) => bundle.cards[t.cardId]?.name ?? t.cardId).join('、')}
                </div>
              )}
            </div>

            <div style={{ fontSize: '1.85em', fontWeight: 900, color: '#facc15', padding: '0 6px' }}>
              VS
            </div>

            {/* 守方五维战力拆解卡 */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 5, textAlign: 'right' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
                <span style={{ fontSize: '1.55em', fontWeight: 900, color: '#fffbeb' }}>
                  {rollingTick > 0 ? '…' : defBreak.total}
                </span>
                <span style={{ fontWeight: 800, color: '#93c5fd', fontSize: '1.12em' }}>
                  🛡️ {isEn ? 'Defender' : '守方'}：{def.name}
                </span>
              </div>
              <div style={{ fontSize: '1.18em', color: '#7dd3fc', letterSpacing: 2 }}>
                🎲 {renderDieFace(cb.defenderDice[0], 2)} + {renderDieFace(cb.defenderDice[1], 5)} ={' '}
                <strong>{rollingTick > 0 ? '?' : defBreak.diceSum}</strong>
              </div>
              <div style={{ fontSize: '0.86em', color: '#cbd5e1', lineHeight: 1.4 }}>
                {formatBreakdownLine(defBreak)}
              </div>
              {def.treasures.length > 0 && (
                <div style={{ fontSize: '0.82em', color: '#93c5fd' }}>
                  {isEn ? 'Relics: ' : '在场法宝：'}
                  {def.treasures.map((t) => bundle.cards[t.cardId]?.name ?? t.cardId).join('、')}
                </div>
              )}
            </div>
          </div>

          {/* 战中反应动作栏：仅当前握有 `priorityPlayerId` 的攻方或守方渲染合法的停手、祭法宝、剑狂重投、天师焚符与巨灵引爆按钮 */}
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
            {view.legalActions.map((act, i) => {
              if (act.type !== 'COMBAT_REACT') return null;
              // 结印停手按钮：攻方点击后锁定攻方最终战力并移交守方反应；守方点击后按三级平局仲裁链结算胜负
              if (act.reactionType === 'pass') {
                return (
                  <button key={i} className="xx-btn xx-btn-gold" onClick={() => onAction(act)}>
                    ✓ {isEn ? 'Pass / Finalize Duel' : '结印停手（结算当前战力）'}
                  </button>
                );
              }
              let label = isEn ? 'Activate Relic' : '激发法宝';
              if (act.reactionType === 'treasure') {
                const eq = self.treasures.find((t) => t.instanceId === act.instanceId);
                label = `🗡️ ${isEn ? 'Unleash' : '祭出'}【${eq ? bundle.cards[eq.cardId]?.name : ''}】`;
              } else if (act.reactionType === 'jian_reroll') {
                const myDice = cb.attackerId === self.id ? cb.attackerDice : cb.defenderDice;
                label = `🎲 ${isEn ? 'Reroll Die' : '剑狂重投第'} ${(act.dieIndex ?? 0) + 1} ${
                  isEn ? `(now ${myDice[act.dieIndex ?? 0]})` : `颗骰 (当前 ${myDice[act.dieIndex ?? 0]} 点)`
                }`;
              } else if (act.reactionType === 'zhen_burn_spell') {
                const sp = self.discard.find((c) => c.instanceId === act.instanceId);
                label = `🔥 ${isEn ? 'Burn Talisman' : '天师焚符'}【${sp ? bundle.cards[sp.cardId]?.name : ''}】(+2)`;
              } else if (act.reactionType === 'qi_Detonate') {
                const eq = self.treasures.find((t) => t.instanceId === act.instanceId);
                label = `💥 ${isEn ? 'Detonate Relic' : '巨灵引爆'}【${eq ? bundle.cards[eq.cardId]?.name : ''}】(+4)`;
              }
              return (
                <button key={i} className="xx-btn xx-btn-danger" onClick={() => onAction(act)}>
                  {label}
                </button>
              );
            })}
          </div>
        </div>
      </div>
    );
  }

  // 3. PVP 战败强制逃脱三梯度抉择台（精确显示买命灵石数与破财中断护道警示）
  if (view.phase === 'COMBAT_DEFEAT_CHOICE') {
    const winner = view.players.find((p) => p.id === view.combat?.winnerId);
    // 调用与引擎扣石完全同源的 `computeEscapeStoneCost` 算出真实买命价（已折算大境底价、体修/飞舟减免、阴魔减半与剑狂+1）
    const exactEscapeCost = winner ? computeEscapeStoneCost(self, winner) : 2;
    // 将合法逃脱动作按“护身至宝免罚 → 破财消灾移空位 → 重伤跌境退宗门”三档严重梯度分组渲染，杜绝误点重伤
    const defeatActs = view.legalActions.filter(
      (a): a is Extract<GameAction, { type: 'CHOOSE_DEFEAT_OUTCOME' }> =>
        a.type === 'CHOOSE_DEFEAT_OUTCOME',
    );
    const prevents = [...defeatActs.filter((a) => a.outcome === 'prevent_treasure')].sort(
      (a, b) => Number(Boolean(a.targetOuterNodeId)) - Number(Boolean(b.targetOuterNodeId)),
    );
    const escapes = defeatActs.filter((a) => a.outcome === 'pay_escape');
    const injuries = defeatActs.filter((a) => a.outcome === 'heavy_injury');

    return (
      <div className="xx-modal-backdrop">
        <div className="xx-modal-scroll">
          <div className="xx-panel-header">
            <span>
              🩸 {isEn ? 'Duel Defeat · Choose Retreat' : '决斗受挫 · 请选择战败退路'}（
              {isEn
                ? `Dao Base: ${self.daoBase}/3 · Stones: ${self.stones} · Ransom Cost: ${exactEscapeCost}`
                : `当前道基: ${self.daoBase}/3 ｜ 持有灵石: ${self.stones} ｜ 本场买命价: ${exactEscapeCost} 灵石`}
              ）
            </span>
          </div>

          {/* 战败时的元婴护道保留与中断对照横幅：明确区分原地免伤（东皇残钟）与移位逃脱（玉牌/破财/退宗）的护道后果 */}
          {self.tribulationPending && (
            <div
              style={{
                color: '#fde68a',
                background: 'rgba(120, 53, 15, 0.45)',
                border: '1px solid #f59e0b',
                borderRadius: 8,
                padding: '7px 11px',
                fontSize: '0.92em',
              }}
            >
              ⚡{' '}
              {isEn
                ? 'Tribulation Rule: Only [Eastern Emperor Bell] in-place immunity preserves your Tribulation! Fleeing via Ransom Stones, Jade Token or Heavy Injury interrupts Tribulation (+1 Herb refunded).'
                : '问鼎护道铁律：唯有【东皇残钟】原地免罚可保住护道渡劫！使用【破财逃脱】【护身玉牌移位】或【重伤退回宗门】均会中断问鼎护道（退还 1 株灵草）。'}
            </div>
          )}

          {/* 梯度一：护身至宝免罚区（东皇残钟原地免伤且唯一保留元婴护道；护身玉牌免扣血与灵石但需移往外圈空格并中断护道） */}
          {prevents.length > 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div style={{ color: '#fde68a' }}>
                ① {isEn ? 'Protective Relic (Negate defeat penalties):' : '激发护身至宝（免除战败扣血与买命钱）：'}
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                {prevents.map((act, i) => (
                  <button key={i} className="xx-btn xx-btn-gold" onClick={() => onAction(act)}>
                    🛡️{' '}
                    {act.targetOuterNodeId
                      ? `${isEn ? 'Jade Token → Flee to' : '护身玉牌 → 遁往'} ${
                          bundle.nodes[act.targetOuterNodeId]?.name
                        }${self.tribulationPending ? (isEn ? ' (Interrupts Trib)' : ' (中断护道)') : ''}`
                      : isEn
                        ? 'Eastern Emperor Bell (Stay Unharmed & Keep Trib!)'
                        : '东皇残钟（无损留原地 · 保住护道！）'}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* 梯度二：破财消灾买命区（即使灵石不足或无外圈空格也常驻展示本场精确买命灵石账单，彻底消除“不知差几颗灵石”的黑盒感） */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div style={{ color: escapes.length > 0 ? '#34d399' : '#94a3b8' }}>
              ②{' '}
              {isEn
                ? `Pay Ransom Escape (Pay exactly ${exactEscapeCost} Stones to [${winner?.name ?? ''}] & move to empty Outer node):`
                : `破财消灾（向胜者【${winner?.name ?? ''}】支付 ${exactEscapeCost} 枚买命灵石，无损移至外圈无人空格${
                    self.tribulationPending ? ' · 中断护道退1株灵草' : ''
                  }）：`}
            </div>
            {escapes.length > 0 ? (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                {escapes.map((act) => (
                  <button
                    key={act.targetOuterNodeId}
                    className="xx-btn xx-btn-jade"
                    onClick={() => onAction(act)}
                  >
                    💎 {isEn ? `Pay ${exactEscapeCost} Stones →` : `付 ${exactEscapeCost} 灵石 → 遁往`}{' '}
                    {bundle.nodes[act.targetOuterNodeId!]?.name} ({act.targetOuterNodeId})
                  </button>
                ))}
              </div>
            ) : (
              <div style={{ fontSize: '0.88em', color: '#94a3b8' }}>
                {isEn
                  ? `Unavailable: Requires ${exactEscapeCost} Stones (you have ${self.stones}).`
                  : `无法破财：本场买命需 ${exactEscapeCost} 枚灵石（你当前仅有 ${self.stones} 枚灵石，或外圈已无空格）。`}
              </div>
            )}
          </div>

          {/* 梯度三：重伤损道兜底区（扣道基跌小阶退入任一独立内圈宗门，踏入宗门瞬间自动将【宗门遁令】补满至 1 枚） */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div style={{ color: '#fda4af' }}>
              ③{' '}
              {isEn
                ? `Heavy Injury (${self.realmIndex === 0 ? '-2 Dao Base at Qi 1!' : '-1 Dao Base & -1 Minor Realm'}, retreat to Inner Sect & refill Escape Token to 1):`
                : `重伤损道（${
                    self.realmIndex === 0 ? '练气初期无阶可跌，直接重扣 2 点道基！' : '扣 1 点道基并跌 1 小阶'
                  }，退回内圈宗门补满 1 枚遁令，并被胜者掠夺 1 株灵草或 1 件战利品）：`}
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              {injuries.map((act) => (
                <button
                  key={act.targetInnerNodeId}
                  className="xx-btn xx-btn-danger"
                  onClick={() => onAction(act)}
                >
                  {isEn ? 'Retreat to' : '退回'} {bundle.nodes[act.targetInnerNodeId!]?.name}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    );
  }

  return null;
};
