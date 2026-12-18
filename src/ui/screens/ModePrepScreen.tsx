// 「择道备战室」单机秘境选角、难度劫数与种子装配屏幕（src/ui/screens/ModePrepScreen.tsx，L6 界面层）。
// 核心体验升级（v0.3.0 & 渐进式信息披露改造）：
// 1. 顶部内置「30 秒看懂怎么赢」三步大白话图卡（① 走1步棋 -> ② 打光免费手牌领蓝灵力/紫法力 -> ③ 谁先升满 9 级渡劫谁就赢），支持一键收起；
// 2. 六大修仙流派外层卡片直接展示大白话爽点标签（如“打怪对决 · 新手推荐”）并对 1 星易上手职业标注翠绿【新手推荐】角标；
// 3. 流派详情区遵循剥洋葱渐进披露（Progressive Disclosure）：外层默认只展示一句话选人定位、图标化战力/步数/遁令徽章、开局本命卡与天生技能（Lv1），
//    把后期 Lv2 / Lv3 双转职材料公式默认收纳进【📖 后期升级路线】折叠抽屉，把右栏种子输入收纳进【🎲 高级选项】折叠抽屉，首屏清爽不劝退；
// 4. 右侧装配 2/3/4 人局、四档 AI 难度（初窥门径 / 江湖历练 / 大荒争锋 / 九天劫数 1~5 阶挑战词条），单机 AI 对手统一赋予鲜明独立的修仙人物道号！
// 择道备战室双栏信息架构、AI 阵容装配与九天劫数挑战词条设计详解：
// 1. 左栏 —— 六大修仙流派深度预览与洞府外观联动：
//    - 顶部 3×2 流派阵列采用各宗门代表色描边（剑青 `#38bdf8` / 体铜 `#f97316` / 丹翠 `#34d399` / 魔紫 `#c084fc` / 阵蓝 `#60a5fa` / 器金 `#fbbf24`）；
//    - 下方详情卡左侧直接嵌入该流派开局唯一自带的 1 张专属本命卡实体 `<CardView />`（如剑修《养剑术》、阵符修《卜算天机》），
//      并在屏幕根部挂载 `<CardInspectOverlay />`，鼠标移上本命卡即可在左下唤醒 `2.2×` 高清无截断大卡检视，本命卡下方同步预览玩家当前在《洞府道果》穿戴的卡背主题；
//    - 下方详情卡右侧一次铺开该流派的基础战力、基础步数、开局自带 1 枚宗门遁令说明，以及从 `Lv1 -> Lv2 -> Lv3-A / Lv3-B` 每一阶所需的妖兽战利品经验与材料配方，
//      让新老玩家在开局前就能确立本局走“暴力重投夺宝流”还是“御剑采草速飞升流”的清晰构筑蓝图。
// 2. 单机 AI 对手差异化阵容与独立人物道号生成算法（`buildSinglePlayerSeats`）：
//    - 流派不撞车：从除真人玩家所选流派外的其余 5 大宗门中抽取 `playerCount - 1` 个不同流派分配给 AI，确保单机局百花齐放；
//    - 人格互补配比：依次为 AI 席位注入 `aggressor`（杀伐夺宝型）、`ascension`（求道冲关型）、`alchemist`（丹宝竞拍型）与 `collector`（猎妖转职型）四大策略权重；
//    - 独立人物姓名（回应“图标用名称、不要用流派命名”要求）：从 `XIANXIA_BOT_NAMES`（韩立、厉飞雨、南宫婉、玄骨上人、紫灵仙子、天机子）中自动剔除与真人重名项后分配，
//      进入牌桌后星盘圆形棋子与顶栏头像统一显示“韩立”“厉飞”“南宫”等鲜明人名短标，一眼分清场上恩怨对手！
// 3. 右栏 —— 四档难度阶梯与【九天劫数 1~5 阶】累进挑战词条（`buildTribulationModifiers`）：
//    - 🌱 初窥门径（`easy`）  ：AI 评估带温和随机扰动且克制场外强抢，适合首局熟悉 16 格星盘与 158 卡牌池；
//    - ⚔️ 江湖历练（`normal`）：标准桌游博弈强度，AI 均衡争夺外圈动态灵草与 3-5-4 坊市拍品；
//    - 🔥 大荒争锋（`hard`）  ：宗师级零失误算路，AI 会精准计算买命灵石与暗藏法宝威慑，并在有人引动元婴雷劫时全力围猎打断护道；
//    - ⚡ 九天劫数（`tribulation` 1~5 阶）：对标《杀戮尖塔》进阶挑战（Ascension）的长线重玩终局目标，阶位词条向上累加：
//      • 一阶：`monsterCostBonus = 1`（外圈讨伐全部妖兽法力消耗 +1，考验法力牌构筑密度）；
//      • 二阶：`auctionBasePriceBonus = 1`（万宝坊市起拍底价 +1 灵石，抬高破境仙丹获取门槛）；
//      • 三阶：`aiBonusStartingStones = 1`（所有 AI 对手开局额外多带 +1 枚灵石）；
//      • 四阶：`aiBonusStartingHerbs = 1`（所有 AI 对手开局额外多带 +1 株灵草，提速全局竞速压迫感）；
//      • 五阶：`tribulationTargetBonus = 1`（元婴终局雷劫总判定门槛由 `>= 9` 提升至严苛的 `>= 10`！）。
// 4. 确定性天机种子复现输入框（Custom Seed）：
//    - 输入框自动过滤非数字字符并限制 10 位无符号整数（通过 `Number(trimmedSeed) >>> 0` 规整为合法的 32 位 `Mulberry32` 初始种子）；
//    - 留空时默认采用 `Date.now() >>> 0` 生成全新随机牌局；粘贴来自《天机仙榜》或好友分享的数字种子时，可 100% 复刻一模一样的牌序与奇遇刷新！
// 5. 六大修仙流派核心构筑思路与双分支定位速览（供本界面选角参考与扩展第 7 流派时对齐颗粒度）：
//    - 太白剑修（`jian`）：前期靠大妖与主动决斗 `-1` 法力抢节奏；Lv3-A【诛仙剑狂】主宰外圈 2D6 重投与买命敲诈，Lv3-B【御剑谪仙】走高速绕圈顺路采草飞升；
//    - 镇狱体修（`ti`）  ：自带防守 `+1` 与买命 `-1` 石极难被打崩；Lv3-A【不灭武神】单骰保底 3 点稳如泰山且渡劫 `+2`，Lv3-B【蛮荒霸体】夺宝获胜免跳过回合持续压制；
//    - 神农丹修（`dan`） ：小阶冲关省灵且采草赠石；Lv3-A【九转丹圣】跨大境少耗 1 草且能烧草爆 4 灵力极速冲元婴，Lv3-B【毒蛊药王】远程施毒逼对手交石或减抽手牌；
//    - 天魔魔修（`mo`）  ：本命噬魂高法力爆发、决斗获胜赚灵石；Lv3-A【血海魔尊】把对手打跌境即可白升 1 小阶，Lv3-B【诡道阴魔】拥有全场最远 3 格夺宝半径与买命减半；
//    - 奇门阵修（`zhen`）：踏入奇遇暗翻 2 张择 1 控运、首购减灵；Lv3-A【周天阵皇】全外圈常享坊市东道主 `-1` 石且别人攻他多耗 2 法力，Lv3-B【神符天师】6 手牌上限加战中焚符 `+2`；
//    - 百炼器修（`qi`）  ：全期常驻法宝槽额外 `+1`、买拍法宝双减费；Lv3-A【多宝天君】满身法宝叠加决斗战力与冲关减灵，Lv3-B【破界巨灵】可引爆循环法宝零法力秒大妖或战中 `+4`。
// 6. 人数规模平衡规则回显说明（2人 / 3人 / 4人局）：
//    - `4 人标准局`：完整的顺时针夺宝威慑链与 3-5-4 万宝坊市四人竞价博弈，1/2 号位开局 1 石、3/4 号位开局 2 石；
//    - `3 人紧凑局`：外圈荒野回旋空间更宽裕，适合中等时长对决；
//    - `2 人宿命对决`：界面按钮醒目标注 `(坊市+1石)`，引擎自动将坊市全部拍品起拍底价 `+1` 灵石，防止双人竞争强度下降导致低价白拿破境仙丹。
// 7. 劫数阶位解锁渐进护栏（`maxUnlockedTier`）：
//    - 读取玩家生涯档案 `profile.unlockedTribulationTier`（最低保底开放第 1 阶供老手尝鲜，最高至第 5 阶）；
//    - 尚未解锁的高阶劫数按钮渲染 `🔒` 锁标并置 `disabled`，每当玩家在当前最高已解锁劫数夺魁，赛后结算自动点亮下一阶劫数按钮！
// 8. 输入防错细节：
//    - 种子输入框采用 `e.target.value.replace(/[^\d]/g, '').slice(0, 10)` 在输入源头剔除空格、字母与负号，避免后续解析出现 `NaN` 或超出 32 位无符号整数范围；
//    - 点击左上角流派卡片或底部开局金印均同步触发 `audioBus.play` 清脆玉石/破境音效，保持进入星盘前的沉浸手感。
// 9. 响应式双栏比例说明：
//    - 采用 `gridTemplateColumns: '1.25fr 1fr'` 黄金双栏：左栏给足本命卡实体卡面与四段功法描述舒展排版，右栏紧凑聚合人数、难度、劫数词条与开局主按钮，一屏尽览无需上下翻找。
// 10. 本命卡与双分支材料同屏对照的构筑教学价值：
//    - 新手在选流派时最常问的两个问题是：“这个流派开局牌库有什么不一样？”与“我进外圈该优先杀哪种颜色材料的妖兽？”；
//    - 左栏下半区左侧直接摆放该流派的 0 费本命卡实体 `<CardView cardId={linCfg.signatureCardId} />`，右侧在 Lv2、Lv3-A、Lv3-B 标题括号内
//      直接读取配表 `reqExp` 与 `reqMaterials` 动态拼出 `(2经+玄铁)`、`(4经+玄铁+灵蕴)` 等精确配方，选角阶段即完成第一课战略规划！
// 11. AI 席位姓名防碰撞与双语适配（`buildSinglePlayerSeats`）：
//    - 中文环境下采用 `['韩立', '厉飞雨', '南宫婉', '玄骨上人', '紫灵仙子', '天机子']` 经典修仙道号池，英文环境下自动切为对应拼音仙号池；
//    - 通过 `.filter(n => n !== cfg.humanName)` 自动避让玩家自己在《洞府道果》中起的道号（例如玩家自己改名叫“韩立”时，AI 对手绝不会再刷出第二个“韩立”！）；
//    - 返回的席位数组严格保证 `seats[0]` 为 `id: 'human_0'` 真人先手观察席，其余 `1..playerCount-1` 为 `isBot: true` 的互补人格 AI。
// 12. 劫数词条动态折叠与视觉警示：
//    - 仅当玩家点选第四档难度【⚡ 九天劫数（1~5阶）】时，下方才平滑展开紫霄边框的 1~5 阶选择器与当前阶位生效的天道词条清单；
//    - 选择前三个常规难度时自动收起劫数子面板并将 `activeTier` 归 `0`，确保常规休闲与标准对局绝不误挂载任何额外加费词条。
// 13. 跨模块复用说明：
//    - 本文件导出的纯工具函数 `buildSinglePlayerSeats` 与 `buildTribulationModifiers` 同时供顶层 `App.tsx` 的「论道天梯同段位拟真补位局」直接复用，保持单机与天梯补位阵容生成逻辑单一真源。
// 14. 渐进式信息披露（Progressive Disclosure）备战室三层减负规范（遵循 docs/ux-design-laws.md 法则 1 & 法则 2）：
//    - 第一层（顶部 30 秒看懂怎么赢）：用三张并排白话小卡讲透“① 走 1 步棋 -> ② 打光免费手牌领蓝灵力/紫法力 -> ③ 谁先升满 9 级渡劫谁就赢”，老手可随时点击右上按钮一键收起；
//    - 第二层（六大流派外层卡片）：每张流派按钮直接展示大白话玩法标签（如“打怪对决 · 新手推荐”）并对 1 星易上手职业（剑修/体修/丹修）打上醒目翠绿【新手推荐】角标；
//    - 第三层（详情区剥洋葱折叠）：
//      • 外层常驻区仅展示：一句话选人定位、`⚔️ 初始战力 / 👣 每次走几格 / 🪙 开局带 1 枚保命遁令` 独立图标徽章、左侧开局自带本命牌实体预览与纯大白话天生技能（Lv1）；
//      • 内层折叠区将后期 `Lv2 / Lv3A / Lv3B` 所需妖兽经验与三色材料（玄铁/妖丹/灵蕴）默认收起于【📖 后期升级路线】抽屉中，避免新玩家尚未见到妖兽就被高阶公式劝退；
//      • 右栏将高玩复盘专用的 32 位确定性种子输入框默认收起于【🎲 高级选项】抽屉中，使人数选择、四档难度与主发射金印动线干净利落。
// 15. 上手星级（`easeStars`）分级设计依据：
//    - `1 星（新手推荐）`：剑修（直接减打怪/挑战费用）、体修（被动加防守与减买命费）、丹修（被动减突破灵力），全程零额外操作心智负担，拿起来就能爽玩；
//    - `2 星（进阶策略）`：阵符修（奇遇二选一控底 + 首购打折）、器修（多宝槽蓄爆或引爆法宝秒怪），适合打过 1~2 局熟悉牌池后体验组合技；
//    - `3 星（高手博弈）`：魔修（以战养战、献祭战利品与 3 格远程夺宝威慑），适合喜爱主动算血猎杀对手的进阶桌游玩家。
// 16. 响应式双栏自适应与《修仙第一步》七大境二十一阶目标文案对齐说明：
//    - 顶部三步赢法横幅已同步更新为“从练气一路突破筑基、结丹、元婴、化神、婴变直至问鼎（共 21 阶，大小境界均可厚积薄发连续升级）”；
//    - 顶部横幅采用 `repeat(auto-fit, minmax(220px, 1fr))` 弹性网格，在窄窗口下自动折行不挤压正文；
//    - 屏幕底部常驻挂载 `<CardInspectOverlay />`，鼠标移至左侧本命卡上即可在左下弹出 2.2× 高清无截断大卡与关键词白话词典。

import React, { useState } from 'react';
import { resolveLineageAvatarUrl } from '../../data/asset-resolver';
import { getBundle } from '../../data/i18n';
import { loadGameDatabase } from '../../data/loader';
import { COSMETIC_CARD_BACKS, getProfileSync } from '../../data/profile-store';
import { audioBus } from '../../presentation/audio/audio-bus';
import { hexToCss, LINEAGE_COLORS } from '../../presentation/board/board-geometry';
import type {
  AiDifficulty,
  AiProfileId,
  ChallengeModifiers,
  LineageId,
  LocaleCode,
} from '../../shared/types';
import { CardInspectOverlay } from '../cards/CardInspectOverlay';
import { CardView } from '../cards/CardView';

export interface SinglePlayerSetupConfig {
  playerCount: 2 | 3 | 4;
  humanLineage: LineageId;
  humanName: string;
  difficulty: AiDifficulty;
  tribulationTier: number;
  challengeModifiers?: ChallengeModifiers;
  customSeed?: number;
}

export interface ModePrepScreenProps {
  locale: LocaleCode;
  onStartMatch: (cfg: SinglePlayerSetupConfig) => void;
  onBack: () => void;
}

const ALL_LINEAGES: LineageId[] = ['jian', 'ti', 'dan', 'mo', 'zhen', 'qi'];

// 鲜明独立的修仙人物 AI 名单（确保星盘棋子与顶栏席位一律用人物姓名标识，绝不用流派字充数）
const XIANXIA_BOT_NAMES_ZH = ['韩立', '厉飞雨', '南宫婉', '玄骨上人', '紫灵仙子', '天机子'];
const XIANXIA_BOT_NAMES_EN = ['Han Li', 'Li Feiyu', 'Nangong', 'Xuangu', 'Ziling', 'Tianji'];

/**
 * 根据九天劫数阶位（取值 `1..5`，`<=0` 表示常规难度无词条）阶梯累加构造秘境挑战修饰符：
 * - 1 阶：大荒妖兽讨伐灵力门槛 `+1`；2 阶：叠加万宝坊市起拍底价 `+1`；
 * - 3 阶：叠加 AI 开局额外 `+1` 枚灵石；4 阶：叠加 AI 开局额外 `+1` 株灵草；
 * - 5 阶：叠加元婴九霄雷劫目标点数 `+1`（由 `2D6 >= 9` 升为 `2D6 >= 10`）。
 */
export function buildTribulationModifiers(tier: number): ChallengeModifiers | undefined {
  if (tier <= 0) return undefined;
  return {
    monsterCostBonus: tier >= 1 ? 1 : 0,
    auctionBasePriceBonus: tier >= 2 ? 1 : 0,
    aiBonusStartingStones: tier >= 3 ? 1 : 0,
    aiBonusStartingHerbs: tier >= 4 ? 1 : 0,
    tribulationTargetBonus: tier >= 5 ? 1 : 0,
  };
}

/**
 * 为单机或天梯补位组装不撞流派、不重名的差异化 AI 对手阵容。
 * 数据样例：输入 `{ playerCount: 4, humanLineage: 'jian', humanName: '问道散修' }`
 * -> 输出 1 号真人席位 + 3 名独立姓名与互补策略人格（杀伐/破境/丹宝）的 AI 修士。
 */
export function buildSinglePlayerSeats(
  cfg: Pick<SinglePlayerSetupConfig, 'playerCount' | 'humanLineage' | 'humanName'>,
  isEn = false,
) {
  const db = loadGameDatabase();
  const otherLineages = db.lineages
    .map((l) => l.id)
    .filter((id) => id !== cfg.humanLineage)
    .sort(() => Math.random() - 0.5);
  const profiles: AiProfileId[] = ['aggressor', 'ascension', 'alchemist', 'collector'];
  const namePool = (isEn ? XIANXIA_BOT_NAMES_EN : XIANXIA_BOT_NAMES_ZH).filter(
    (n) => n !== cfg.humanName,
  );

  const seats = [
    {
      id: 'human_0',
      name: cfg.humanName || (isEn ? 'Daoist' : '问道散修'),
      lineageId: cfg.humanLineage,
      isBot: false,
    },
  ];

  for (let i = 0; i < cfg.playerCount - 1; i++) {
    const lid = otherLineages[i];
    seats.push({
      id: `ai_${i + 1}`,
      name: namePool[i % namePool.length],
      lineageId: lid,
      isBot: true,
      botProfile: profiles[i % profiles.length],
    } as (typeof seats)[number]);
  }
  return seats;
}

export const ModePrepScreen: React.FC<ModePrepScreenProps> = ({
  locale,
  onStartMatch,
  onBack,
}) => {
  const isZh = locale === 'zh-CN';
  const db = loadGameDatabase();
  const bundle = getBundle(locale);
  const profile = getProfileSync();

  const [humanLineage, setHumanLineage] = useState<LineageId>('jian');
  const [playerCount, setPlayerCount] = useState<2 | 3 | 4>(4);
  const [difficulty, setDifficulty] = useState<AiDifficulty>('normal');
  const [tribTier, setTribTier] = useState<number>(1);
  const [seedInput, setSeedInput] = useState<string>('');
  // 渐进披露三组折叠状态（遵循 docs/ux-design-laws.md 法则 1）：
  // - `showQuickGuide`（默认展开）：首次进入备战室立刻通过 3 步白话卡片明白核心获胜循环，熟悉后可一键折叠；
  // - `showUpgradeTree`（默认折叠）：隐藏后期 Lv2 / Lv3A / Lv3B 经验与三色妖兽材料公式，避免玩家还没见过妖兽就被术语吓退；
  // - `showAdvancedSeed`（默认折叠）：将高玩复盘专用的 32 位确定性随机种子输入框收入抽屉，保持主发射按钮上方视觉纯粹。
  const [showQuickGuide, setShowQuickGuide] = useState<boolean>(true);
  const [showUpgradeTree, setShowUpgradeTree] = useState<boolean>(false);
  const [showAdvancedSeed, setShowAdvancedSeed] = useState<boolean>(false);

  // 读取当前选中流派的静态数值配置、双语文本、头像立绘及玩家洞府穿戴的卡背纹样预览
  const linCfg = db.lineageById[humanLineage];
  const linText = bundle.lineages[humanLineage];
  const avatarUrl = resolveLineageAvatarUrl(humanLineage);
  const cardBack =
    COSMETIC_CARD_BACKS[profile.equippedCosmetics.cardBackId] ?? COSMETIC_CARD_BACKS.back_taixu;
  // 九天劫数阶梯解锁上限（通关第 N 阶自动在生涯档案解锁第 N+1 阶，最高 5 阶，保底开放第 1 阶）
  const maxUnlockedTier = Math.max(1, profile.unlockedTribulationTier);

  // 组装单机开局配置并发射：
  // - 对自定义种子执行 `/^\d+$/` 纯数字校验与 `>>> 0` 无符号 32 位整型转换（样例：`"38492011"` -> `38492011`），留空则由引擎随机生成；
  // - 仅在难度显式选为 `tribulation`（九天劫数）时激活 `tribTier` 及其累进词条，其余三档难度强制归 `0` 防词条串扰
  const handleLaunch = () => {
    audioBus.play('realm_up');
    const trimmedSeed = seedInput.trim();
    const parsedSeed =
      trimmedSeed && /^\d+$/.test(trimmedSeed) ? Number(trimmedSeed) >>> 0 : undefined;
    const activeTier = difficulty === 'tribulation' ? tribTier : 0;

    onStartMatch({
      playerCount,
      humanLineage,
      humanName: profile.daoName,
      difficulty,
      tribulationTier: activeTier,
      challengeModifiers: buildTribulationModifiers(activeTier),
      customSeed: parsedSeed,
    });
  };

  return (
    <div className="xx-menu-screen">
      <div
        className="xx-menu-box"
        style={{
          width: 'min(calc(1200 * var(--u)), 96vw)',
          display: 'flex',
          flexDirection: 'column',
          gap: 16,
        }}
      >
        {/* 顶栏 */}
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            borderBottom: '1px solid rgba(201,164,92,0.32)',
            paddingBottom: 10,
          }}
        >
          <div>
            <h2 style={{ margin: 0, color: '#facc15', fontFamily: 'var(--font-serif)' }}>
              ⚔️ {isZh ? '择道备战室 · 秘境历练' : 'Cultivation Prep Room · Solo Adventure'}
            </h2>
            <div style={{ fontSize: 'calc(12.5 * var(--u))', color: 'var(--text-secondary)', marginTop: 2 }}>
              {isZh
                ? '选一个喜欢的修仙职业直接开玩！标有【新手推荐】的职业最简单痛快'
                : 'Pick a class and start playing! Classes marked [Beginner Pick] are super easy to learn'}
            </div>
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button className="xx-btn" onClick={() => setShowQuickGuide((v) => !v)}>
              💡 {isZh ? (showQuickGuide ? '收起玩法简介' : '30秒看懂怎么赢') : '30s How to Win'}
            </button>
            <button className="xx-btn" onClick={onBack}>
              ← {isZh ? '返回太虚主殿' : 'Back to Main Hub'}
            </button>
          </div>
        </div>

        {/* 渐进引导第一层：「30 秒看懂怎么赢」三步极简大白话横幅（小学生一眼掌握全局目标与蓝/紫资源分工） */}
        {showQuickGuide && (
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
              gap: 10,
              background: 'linear-gradient(90deg, rgba(17, 94, 89, 0.34), rgba(24, 78, 94, 0.85))',
              border: '1px solid rgba(52, 211, 153, 0.45)',
              borderRadius: 11,
              padding: '10px 14px',
              fontSize: '0.9em',
              lineHeight: 1.45,
            }}
          >
            <div>
              <strong style={{ color: '#6ee7b7' }}>
                {isZh ? '① 每回合先走 1 步棋' : '① Step 1 Space Each Turn'}
              </strong>
              <div style={{ color: '#e2e8f0' }}>
                {isZh
                  ? '内圈宗门很安全；走出外圈能白捡【🌿灵草】、踩【❓奇遇】和打怪物！'
                  : 'Inner Sects are safe; step out to Outer Ring for free 🌿Herbs, ❓Events & Monsters!'}
              </div>
            </div>
            <div>
              <strong style={{ color: '#7dd3fc' }}>
                {isZh ? '② 按顺序打牌与留牌蓄力' : '② Card Order & Pin 1 Card'}
              </strong>
              <div style={{ color: '#e2e8f0' }}>
                {isZh
                  ? '【蓝灵力】买好牌/连升境界，【紫法力】打怪拿金币；还能点手牌右上 📌 留 1 张牌到下回合凑 6 张爆发！'
                  : 'Blue Qi buys cards/levels up, Purple Mana fights Monsters; pin 📌 1 card for a 6-card burst next turn!'}
              </div>
            </div>
            <div>
              <strong style={{ color: '#facc15' }}>
                {isZh ? '③ 厚积薄发连升 21 阶夺冠！' : '③ Chain 21 Stages to Win!'}
              </strong>
              <div style={{ color: '#e2e8f0' }}>
                {isZh
                  ? '练气→筑基→结丹→元婴→化神→婴变→问鼎（每境前中后期共 21 阶），大小境界点数够都能连升，渡过终极天劫夺冠！'
                  : 'Climb 7 Realms × 3 Stages (21 total) with continuous breakthroughs and pass Final Tribulation to win!'}
              </div>
            </div>
          </div>
        )}

        {/* 主体双栏：左栏六大流派择定与双分支详情，右栏人数/四档难度/劫数词条/种子 */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: '1.25fr 1fr',
            gap: 18,
            alignItems: 'start',
          }}
        >
          {/* 左栏：6流派矩阵 + 当前流派本命卡 & Lv1->Lv3 双分支转职树 */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {/* 六大修仙流派 3×2 选择矩阵：点击即时刷新下方本命卡实体预览与 Lv1~Lv3 双分支转职需求树 */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8 }}>
              {ALL_LINEAGES.map((lid) => {
                const lt = bundle.lineages[lid];
                const selected = humanLineage === lid;
                const col = hexToCss(LINEAGE_COLORS[lid]);
                return (
                  <button
                    key={lid}
                    className="xx-btn"
                    onClick={() => {
                      audioBus.play('ui_click');
                      setHumanLineage(lid);
                    }}
                    style={{
                      padding: '10px 10px',
                      flexDirection: 'column',
                      alignItems: 'flex-start',
                      gap: 4,
                      background: selected ? 'rgba(130, 90, 22, 0.42)' : 'rgba(16, 62, 76, 0.85)',
                      borderColor: selected ? '#facc15' : col,
                      borderWidth: selected ? 2 : 1,
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', width: '100%', alignItems: 'center' }}>
                      <span style={{ fontWeight: 800, color: '#fffbeb', fontSize: '1.05em' }}>
                        {lt?.name}
                      </span>
                      {lt?.easeStars === 1 && (
                        <span
                          style={{
                            fontSize: '0.72em',
                            padding: '1px 6px',
                            borderRadius: 999,
                            background: 'rgba(16, 185, 129, 0.25)',
                            border: '1px solid #34d399',
                            color: '#a7f3d0',
                          }}
                        >
                          {isZh ? '新手推荐' : 'Easy'}
                        </span>
                      )}
                    </div>
                    <span style={{ fontSize: '0.8em', color: '#fde68a', whiteSpace: 'normal', textAlign: 'left' }}>
                      {lt?.tag ?? `《${lt?.artName}》`}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* 选中流派的完整本命卡与双分支成长档案 */}
            <div
              style={{
                background: 'rgba(16, 62, 76, 0.86)',
                border: `1.5px solid ${hexToCss(LINEAGE_COLORS[humanLineage], 0.7)}`,
                borderRadius: 12,
                padding: '14px 16px',
                display: 'flex',
                gap: 16,
                alignItems: 'flex-start',
              }}
            >
              {/* 左侧：该流派开局自带本命卡实体渲染（悬停联动高清放大镜）及当前洞府装备的卡背样式预览条 */}
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8 }}>
                <CardView
                  cardId={linCfg.signatureCardId}
                  zoneLabel={isZh ? '开局自带本命卡' : 'Starter Signature Card'}
                />
                <div
                  style={{
                    width: '100%',
                    padding: '4px 8px',
                    borderRadius: 6,
                    background: cardBack.gradient,
                    border: `1px solid ${cardBack.border}`,
                    fontSize: '0.8em',
                    textAlign: 'center',
                    color: '#f8fafc',
                  }}
                >
                  {isZh ? `卡背：${cardBack.zh}` : `Back: ${cardBack.en}`}
                </div>
              </div>

              {/* 右侧：外层默认只展示一句话打法定位 + 图标化属性 + 大白话初始能力，后期升级路线默认折叠按需展开 */}
              <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 8, fontSize: '0.94em', lineHeight: 1.5 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  {avatarUrl && (
                    <img
                      src={avatarUrl}
                      alt={linText?.name}
                      style={{ width: 38, height: 38, borderRadius: '50%', objectFit: 'cover' }}
                    />
                  )}
                  <div>
                    <div style={{ fontSize: '1.18em', fontWeight: 800, color: '#fffbeb' }}>
                      {linText?.name} · 《{linText?.artName}》
                    </div>
                    {linText?.summary && (
                      <div style={{ fontSize: '0.9em', color: '#fde68a', marginTop: 2 }}>
                        {linText.summary}
                      </div>
                    )}
                  </div>
                </div>

                {/* 图标化初始属性徽章条（彻底替代旧版“战2/移1”缩写） */}
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                  <span className="xx-tag" style={{ background: 'rgba(251,113,133,0.18)', color: '#fecdd3' }}>
                    ⚔️ {isZh ? `初始战力 ${linCfg.lv1.combat}` : `Start Power ${linCfg.lv1.combat}`}
                  </span>
                  <span className="xx-tag" style={{ background: 'rgba(56,189,248,0.18)', color: '#bae6fd' }}>
                    👣 {isZh ? `每次走 ${linCfg.lv1.move} 格` : `Move ${linCfg.lv1.move} Step`}
                  </span>
                  <span className="xx-tag" style={{ background: 'rgba(250,204,21,0.18)', color: '#fef08a' }}>
                    🪙 {isZh ? '开局带 1 枚保命遁令' : '1 Escape Token'}
                  </span>
                </div>

                <div
                  style={{
                    background: 'rgba(24, 78, 94, 0.72)',
                    border: '1px solid rgba(201,164,92,0.28)',
                    borderRadius: 8,
                    padding: '8px 10px',
                  }}
                >
                  <strong style={{ color: '#fde68a' }}>
                    {isZh ? '✨ 开局天生技能：' : '✨ Starting Ability: '}
                  </strong>
                  <span>{linText?.lv1Desc}</span>
                </div>

                {/* 渐进披露折叠抽屉：后期 Lv2 与 Lv3 双转职路线默认收起，想深究再点开 */}
                <div>
                  <button
                    className="xx-btn"
                    style={{ width: '100%', justifyContent: 'space-between', padding: '6px 10px', fontSize: '0.86em' }}
                    onClick={() => setShowUpgradeTree((v) => !v)}
                  >
                    <span>
                      {isZh
                        ? '📖 后期升级路线（局内去外圈打败妖兽就能升级）'
                        : '📖 Late-Game Upgrade Tree (Defeat Monsters in Outer Ring)'}
                    </span>
                    <span>{showUpgradeTree ? (isZh ? '收起 ▴' : 'Hide ▴') : isZh ? '展开查看 ▾' : 'Expand ▾'}</span>
                  </button>

                  {showUpgradeTree && (
                    <div
                      style={{
                        marginTop: 6,
                        padding: '8px 10px',
                        borderRadius: 8,
                        background: 'rgba(9, 13, 22, 0.85)',
                        border: '1px solid rgba(148,163,184,0.25)',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 6,
                        fontSize: '0.88em',
                      }}
                    >
                      <div>
                        <strong style={{ color: '#34d399' }}>
                          {isZh
                            ? `升到 2 级（⚔️战力${linCfg.lv2.combat}/👣走${linCfg.lv2.move}格 · 需打怪攒 ${linCfg.lv2.reqExp} 经验 + ${linCfg.lv2.reqMaterials.map((m) => bundle.materials[m]).join('+')}）：`
                            : `Lv2 (⚔️${linCfg.lv2.combat}/👣${linCfg.lv2.move} · ${linCfg.lv2.reqExp} Exp + ${linCfg.lv2.reqMaterials.map((m) => bundle.materials[m]).join('+')}): `}
                        </strong>
                        <span>{linText?.lv2Desc}</span>
                      </div>
                      <div style={{ color: '#fde68a' }}>
                        <strong>
                          {isZh
                            ? `3级路线A【${linText?.lv3AName}】（⚔️${linCfg.lv3A.combat}/👣${linCfg.lv3A.move} · 需 ${linCfg.lv3A.reqExp} 经验 + ${linCfg.lv3A.reqMaterials.map((m) => bundle.materials[m]).join('+')}）：`
                            : `Lv3-A [${linText?.lv3AName}] (⚔️${linCfg.lv3A.combat}/👣${linCfg.lv3A.move}): `}
                        </strong>
                        <span>{linText?.lv3ADesc}</span>
                      </div>
                      <div style={{ color: '#7dd3fc' }}>
                        <strong>
                          {isZh
                            ? `3级路线B【${linText?.lv3BName}】（⚔️${linCfg.lv3B.combat}/👣${linCfg.lv3B.move} · 需 ${linCfg.lv3B.reqExp} 经验 + ${linCfg.lv3B.reqMaterials.map((m) => bundle.materials[m]).join('+')}）：`
                            : `Lv3-B [${linText?.lv3BName}] (⚔️${linCfg.lv3B.combat}/👣${linCfg.lv3B.move}): `}
                        </strong>
                        <span>{linText?.lv3BDesc}</span>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* 右栏：对局人数规模、四档 AI 道行（含按需展开的九天劫数 1~5 阶词条）、折叠高级种子与开局主按钮 */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {/* 人数规模卡片：默认高亮 4 人标准局；仅当点选 2 人局时在下方补充“拍卖起拍价 +1 灵石”白话小注 */}
            <div
              style={{
                background: 'rgba(16, 62, 76, 0.82)',
                border: '1px solid rgba(201,164,92,0.3)',
                borderRadius: 11,
                padding: '12px 14px',
                display: 'flex',
                flexDirection: 'column',
                gap: 10,
              }}
            >
              <div style={{ fontWeight: 700, color: '#fde68a' }}>
                👥 {isZh ? '入局修士规模' : 'Player Count'}
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8 }}>
                {([2, 3, 4] as const).map((cnt) => (
                  <button
                    key={cnt}
                    className={`xx-btn ${playerCount === cnt ? 'xx-btn-gold' : ''}`}
                    onClick={() => setPlayerCount(cnt)}
                  >
                    {isZh
                      ? cnt === 4
                        ? '4 人局（标准推荐）'
                        : `${cnt} 人局`
                      : cnt === 4
                        ? '4 Players (Standard)'
                        : `${cnt} Players`}
                  </button>
                ))}
              </div>
              {playerCount === 2 && (
                <div style={{ fontSize: '0.82em', color: '#94a3b8' }}>
                  {isZh
                    ? '注：2 人对决节奏更快，拍卖神装的起拍价会自动 +1 枚灵石。'
                    : 'Note: In 2-player duels, Auction starting bids increase by +1 Stone.'}
                </div>
              )}
            </div>

            <div
              style={{
                background: 'rgba(16, 62, 76, 0.82)',
                border: '1px solid rgba(201,164,92,0.3)',
                borderRadius: 11,
                padding: '12px 14px',
                display: 'flex',
                flexDirection: 'column',
                gap: 10,
              }}
            >
              <div style={{ fontWeight: 700, color: '#fde68a' }}>
                🌩️ {isZh ? '对手道行与九天劫数挑战' : 'AI Difficulty & Ascension Tier'}
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                {(
                  [
                    {
                      id: 'easy',
                      zh: '🌱 初窥门径（休闲）',
                      en: '🌱 Initiate (Easy)',
                      subZh: 'AI 性情温和，适合熟悉星盘与牌组',
                      subEn: 'Relaxed AI for learning cards',
                    },
                    {
                      id: 'normal',
                      zh: '⚔️ 江湖历练（标准）',
                      en: '⚔️ Adept (Normal)',
                      subZh: '均衡竞速、猎妖与坊市出价',
                      subEn: 'Balanced tabletop contention',
                    },
                    {
                      id: 'hard',
                      zh: '🔥 大荒争锋（宗师）',
                      en: '🔥 Grandmaster (Hard)',
                      subZh: '精准算血夺宝与围猎元婴护道者',
                      subEn: 'Sharp snatching & tribulation hunting',
                    },
                    {
                      id: 'tribulation',
                      zh: '⚡ 九天劫数（1~5阶）',
                      en: '⚡ Tribulation (Tier 1~5)',
                      subZh: '宗师 AI + 残酷天道叠加挑战词条',
                      subEn: 'Grandmaster AI + stacked modifiers',
                    },
                  ] as const
                ).map((d) => (
                  <button
                    key={d.id}
                    className={`xx-btn ${difficulty === d.id ? 'xx-btn-gold' : ''}`}
                    style={{ flexDirection: 'column', alignItems: 'flex-start', padding: '8px 10px' }}
                    onClick={() => setDifficulty(d.id)}
                  >
                    <span>{isZh ? d.zh : d.en}</span>
                    <span style={{ fontSize: '0.78em', color: '#cbd5e1', fontWeight: 400, whiteSpace: 'normal', textAlign: 'left' }}>
                      {isZh ? d.subZh : d.subEn}
                    </span>
                  </button>
                ))}
              </div>

              {/* 九天劫数阶梯子面板：仅当玩家主动点选 `difficulty === 'tribulation'` 时动态挂载，列出已解锁阶位与累加挑战词条 */}
              {difficulty === 'tribulation' && (
                <div
                  style={{
                    marginTop: 4,
                    padding: '10px 12px',
                    borderRadius: 9,
                    background: 'rgba(59, 7, 100, 0.36)',
                    border: '1px solid #c084fc',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 8,
                  }}
                >
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    {[1, 2, 3, 4, 5].map((t) => {
                      const locked = t > maxUnlockedTier;
                      return (
                        <button
                          key={t}
                          className={`xx-btn ${tribTier === t ? 'xx-btn-gold' : ''}`}
                          style={{ padding: '4px 10px', fontSize: '0.86em' }}
                          disabled={locked}
                          onClick={() => setTribTier(t)}
                        >
                          {locked ? '🔒 ' : ''}
                          {isZh ? `劫数 ${t} 阶` : `Tier ${t}`}
                        </button>
                      );
                    })}
                  </div>
                  <div style={{ fontSize: '0.84em', color: '#e9d5ff', lineHeight: 1.5 }}>
                    {tribTier >= 1 && <div>• {isZh ? '一阶：外圈讨伐妖兽法力消耗 +1' : 'T1: Monster Mana cost +1'}</div>}
                    {tribTier >= 2 && <div>• {isZh ? '二阶：万宝坊市起拍底价 +1 灵石' : 'T2: Auction starting bid +1 Stone'}</div>}
                    {tribTier >= 3 && <div>• {isZh ? '三阶：所有 AI 对手开局额外 +1 灵石' : 'T3: AI starts with +1 Stone'}</div>}
                    {tribTier >= 4 && <div>• {isZh ? '四阶：所有 AI 对手开局额外 +1 灵草' : 'T4: AI starts with +1 Herb'}</div>}
                    {tribTier >= 5 && (
                      <div>
                        •{' '}
                        {isZh
                          ? '五阶：终极问鼎天劫成功门槛提升至总分 10 点或以上'
                          : 'T5: Final Tribulation requires 10 points or higher'}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* 高级选项折叠栏：默认收起自定义种子输入框，保持开局主按钮上方清爽 */}
            <div>
              <button
                className="xx-btn"
                style={{ width: '100%', justifyContent: 'space-between', padding: '7px 12px', fontSize: '0.86em', color: '#cbd5e1' }}
                onClick={() => setShowAdvancedSeed((v) => !v)}
              >
                <span>🎲 {isZh ? '高级选项：输入种子复现特定牌局（选填）' : 'Advanced: Custom Match Seed (Optional)'}</span>
                <span>{showAdvancedSeed ? '▴' : '▾'}</span>
              </button>
              {showAdvancedSeed && (
                <div
                  style={{
                    marginTop: 6,
                    background: 'rgba(16, 62, 76, 0.82)',
                    border: '1px solid rgba(201,164,92,0.3)',
                    borderRadius: 11,
                    padding: '10px 14px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 10,
                  }}
                >
                  <span style={{ fontSize: '0.9em', color: '#e2e8f0' }}>
                    {isZh ? '牌局数字种子（留空则每局随机）：' : 'Numeric Seed (blank = random):'}
                  </span>
                  <input
                    type="text"
                    placeholder={isZh ? '粘贴历史种子号' : 'Paste seed'}
                    value={seedInput}
                    onChange={(e) => setSeedInput(e.target.value.replace(/[^\d]/g, '').slice(0, 10))}
                    style={{
                      width: 170,
                      padding: '6px 10px',
                      borderRadius: 7,
                      border: '1px solid rgba(201,164,92,0.45)',
                      background: '#134656',
                      color: '#fef08a',
                      fontFamily: 'monospace',
                    }}
                  />
                </div>
              )}
            </div>

            <button
              className="xx-btn xx-btn-gold"
              style={{ padding: '14px 20px', fontSize: '1.15em', width: '100%' }}
              onClick={handleLaunch}
            >
              ⚡ {isZh ? '踏入太虚星盘 · 开启历练' : 'Enter Star Compass · Start Match'}
            </button>
          </div>
        </div>
      </div>

      {/* 挂载 2.2× 高清大卡悬浮检视层，悬停本命卡即可阅读零截断大字详情 */}
      <CardInspectOverlay />
    </div>
  );
};
