// 玩家生涯道果双轨存储、外观字典、段位升降与 24 项成就结算中心（src/data/profile-store.ts，L1 数据层）。
// 存储契约：
// 1. 桌面端（Electron）优先同步本地 userData/saves/xianxia_dbg_profile_v1.json 与 Steam Cloud 云端档案；
// 2. 网页开发试玩端平滑回退至 localStorage，且合并读写时取解锁集合的并集，绝不因离线游玩丢失已获成就与图鉴进度；
// 3. 所有外观字典（称号/卡背/头像框/棋子光环）集中在此声明双语展示信息与视觉色值，供太虚主殿、备战室与牌桌直接消费。
//
// 生涯成长体系、跨端云同步合并与零数值付费/成就公平契约深度导读（供后续扩展新赛季天梯或 DLC 成就查阅）：
// 1. 纯视觉荣誉奖励红线（100% Pure Cosmetics Policy）：
//    - 本模块托管的四大装扮槽位：`COSMETIC_TITLES`（12 款道号称号）、`COSMETIC_CARD_BACKS`（6 款卡背纹样）、
//      `COSMETIC_AVATAR_FRAMES`（6 款席位头像框）与 `COSMETIC_TOKEN_AURAS`（5 款星盘棋子光环底座），均严格只包含双语名称与 CSS / RGB 渲染色值；
//    - 引擎层 `src/engine/*` 对 `PlayerProfileData` 保持零引用与零感知，从物理依赖方向上杜绝“穿戴高级称号或高段位头像框改变抽牌率/掷骰点数”的任何可能！
// 2. 双轨云存档防回档合并策略（loadAndSyncCloudProfile）：
//    - 桌面 Steam 玩家经常在“家用台式机”与“轻薄本 / Steam Deck 掌机（离线飞行模式）”之间交替游玩；
//    - 若简单用 Steam Cloud 远端文件粗暴覆盖本地 `localStorage`，玩家离线通关的四试炼或新刷出的【太白剑首】成就将在联网瞬间被旧云档抹除！
//    - 因此 `loadAndSyncCloudProfile` 采用**单调并集合并算子**：
//      ① 主标量（道果总经验 `daoExp`、论道天梯段位与星级）取云端与本地中 `daoExp` 更高的一侧作为最新时间线基准；
//      ② 集合与计数映射（`unlockedAchievements`、`completedTrials`、`discoveredCards`）严格执行集合求并（`Set` 去重合并），确保任何一端已点亮的图鉴和成就永不倒退；
//      ③ 若玩家尚未手动改过默认道号（仍为 `"问道散修"`）且 Steam 客户端返回了真实昵称，自动将其平滑初始化为 Steam 昵称，实现零弹窗静默登录。
// 3. 道途等级公式与边界（saveProfile）：
//    - 每满 `100` 点道果经验自动晋升 `1` 级道途等级：`daoLevel = Math.max(1, Math.floor(daoExp / 100) + 1)`；
//    - 数据样例：`daoExp = 0 -> Lv.1 (0/100)`；赢下一局标准局 `+120 EXP -> daoExp = 120 -> Lv.2 (20/100)`。
// 4. 论道天梯六大段位升降星状态机（settleFinishedMatchToProfile）：
//    - 段位阶梯：`凡人(3★) -> 练气士(4★) -> 筑基真人(5★) -> 金丹宗师(5★) -> 元婴老祖(6★) -> 化神天尊(99★无上限传奇榜)`；
//    - 四人局按终局名次记星：第 1 名魁首 `+2★`，第 2 名 `+1★`，第 3 名 `0★`，第 4 名 `-1★`；
//    - 连胜跨段进位样例：若当前为【凡人 2★】（`maxStars = 3`），夺得第 1 名 `+2★` -> `stars = 4 >= 3` -> 自动扣除 3 星晋升为【练气士 1★】！
//    - 新手护航掉段保护：当 `tierIdx <= 1`（凡人或练气士）且扣星导致 `stars < 0` 时，星数下限钳制为 `0★` 绝不掉回上一大段；
//      从【筑基真人】（`tierIdx >= 2`）起若在 `0★` 再遭第 4 名扣星，则退回上一大段的满星减一状态（`maxStars - 1`）。
// 5. 二十四项成就一次性批量核定与防重复记账：
//    - 同一局 `view.matchId` 通过 `recentMatches.some(m => m.matchId === view.matchId)` 幂等去重，防止 React StrictMode 或重绘触发二次加星；
//    - 每当 `grantAchievementIfNew` 首次点亮某项成就时，在同一同步事务内自动解锁其关联的 `rewardTitleId / rewardCardBackId / rewardAvatarFrameId / rewardTokenAuraId`，
//      并异步调用 `window.xianxiaBridge?.unlockAchievement(achId)` 同步弹出 Steam 客户端右下角原生徽章通知。
// 6. 万象藏经阁识破追踪与高频写盘节流（recordCardDiscovered）：
//    - 开局默认点亮两张人人皆知的通用基础牌 `starter_tuna`（吐纳诀）与 `starter_yuqi`（御气术）；
//    - 实战中每当本机玩家亲手打出、购入、斩杀妖兽、拍得至宝或在终局结算仍持有某卡时（排除脱敏占位符 `'hidden_treasure'`），在内存热档案中累加其识破频次；
//    - 性能铁律（v0.3.7 写盘节流）：仅当该卡牌属于**生涯首次识破**（计数 `0 -> 1`）或恰好触发 30 种不同典籍里程碑成就 `ACH_COMPENDIUM_60` 时，才执行磁盘与 Steam Cloud 持久化落盘；
//      重复打出已知的《吐纳诀》仅更新内存计数，彻底消除出牌动画期间同步写盘与跨进程 IPC 造成的帧率抖动！
// 7. v0.3.7 跨设备对称单调合并、穿戴合法性归一化与教学防刷分契约：
//    - 对称单调并集（`mergeProfileSnapshots`）：合并本地与 Steam Cloud 档案时，不仅对 `unlockedAchievements / completedTrials` 求并集，
//      还对称合并 `unlockedTitles / unlockedCardBacks / unlockedAvatarFrames / unlockedTokenAuras` 四大外观解锁列表、`discoveredCards` 单卡最大识破数、
//      `unlockedTribulationTier` 最高劫数阶位与 `recentMatches` 按 `matchId` 去重后的最近 20 局仙录，并由 `normalizeProfileData` 按已解锁成就自动补发全部关联奖励；
//    - 穿戴越权自愈：若损坏存档或跨端合并后 `equippedCosmetics` 指向了尚未解锁的外观 ID，归一化器自动将其安全回退至默认散修外观，杜绝越权穿戴；
//    - 幂等防刷分双门禁：`markTutorialOrTrialCleared` 仅在首次通关序章或残局时发放 `+50 / +35` 道果经验（重复重温试炼零刷分）；
//      `settleFinishedMatchToProfile` 在函数首行校验 `recentMatches` 中的 `view.matchId` 幂等锁，且教学模式（`mode === 'tutorial'`）在 `GameTable` 层物理阻断进入生涯胜场与成就结算。
// 8. 跨设备单调合并具体数据转换样例（`mergeProfileSnapshots(local, cloud)`）：
//    - 输入本地档（掌机离线刚玩）：`{ daoExp: 80, unlockedCardBacks: ['back_taixu', 'back_danxia'], discoveredCards: { out_wanjian: 3 } }`
//    - 输入云端档（台式机历史档）：`{ daoExp: 320, unlockedTitles: ['title_wanderer', 'title_jian'], discoveredCards: { out_wanjian: 1, auc_donghuang: 1 } }`
//    - 输出合并档：`{ daoExp: 320, daoLevel: 4, unlockedCardBacks: ['back_taixu', 'back_danxia'], unlockedTitles: ['title_wanderer', 'title_jian'], discoveredCards: { out_wanjian: 3, auc_donghuang: 1 } }`；
//    - 合并完成后由 `loadAndSyncCloudProfile` 同步回写本地与 Steam Cloud，确保双端立即收敛至同一份超集快照。
// 9. 二十四项成就分类与触发时机概览：
//    - 新手启蒙类（2 项）：`ACH_PROLOGUE_CLEAR`（序章通关）、`ACH_TRIALS_ALL`（四试炼全通），由 `markTutorialOrTrialCleared` 即时核发；
//    - 境界与胜利类（4 项）：`ACH_FIRST_ZHUJI`、`ACH_FIRST_JIEDAN`、`ACH_WIN_ASCENSION`（问鼎飞升）、`ACH_WIN_SURVIVOR`（唯我独尊）；
//    - 六脉宗师类（7 项）：剑/体/丹/魔/阵/器单流派夺冠及 `ACH_ALL_SIX_LINEAGES`（六脉全制霸，奖励帝金头像框）；
//    - 杀伐挑战与经济类（9 项）：首次夺宝、单局三夺宝、遁令化虹、13 轮速通飞升、7 卡极简牌组、0 法宝裸装渡劫、10 灵石富甲仙城、宗师难度与劫数三阶；
//    - 收集与天梯类（2 项）：`ACH_COMPENDIUM_60`（藏经阁识破 30 种卡，可在局中实时点亮）、`ACH_RANK_ZHUJI`（论道天梯晋升筑基真人）。
// 10. 观察者订阅总线（`subscribeProfile`）内存契约：
//    - 返回无参解绑闭包 `() => listeners.delete(fn)`，供 `MainHubScreen` 在 `useEffect` 卸载时自动注销，零悬挂引用。
// 11. Node 测试环境与浏览器生产环境存储双态适配：
//    - 在 Vitest 纯 Node 进程（`typeof window === 'undefined'`）中，读写自动收敛于模块内 `cachedProfile` 内存单例，无需 Mock DOM 即可毫秒级验证完整结算链路；
//    - 在 Chromium / Electron 渲染进程中，同步写 `localStorage` 保证刷新零丢失，并异步经 `xianxiaBridge.saveProfile` 原子落盘与上传 Steam Cloud。
// 7. 观察者订阅总线（subscribeProfile）：
//    - 采用轻量内存 `Set` 监听器模式：玩家在《洞府道果》刚点选新称号或新头像框的同一毫秒，`saveProfile` 立即广播最新副本，
//      使「太虚主殿」左上角修士铭牌与牌桌顶栏头像框无需刷新页面即刻响应换装。
// 8. 九天劫数进阶难度解锁链（unlockedTribulationTier）：
//    - 通关【大荒争锋（hard）】解锁劫数 1 阶；此后每打通当前最高阶 `tribulationTier` 即自动解锁下一阶（封顶 5 阶），打通 3 阶授予【逆天劫主】紫金称号。
//
// 核心接口入参与返回结构速查：
// - `getProfileSync()`             : 零异步开销返回内存热缓存档案（首调自动从 localStorage 反序列化，缺省建默认档）；
// - `loadAndSyncCloudProfile(name)`: 启动闪屏期异步拉取 Electron / Steam Cloud 云档并执行单调并集合并；
// - `updateProfileCosmeticsOrName` : 局部更新道号（截断至 14 字符防撑破顶栏）或四槽位穿戴 ID；
// - `markTutorialOrTrialCleared`   : 记录序章 `'prologue'` 或四试炼通关，幂等发放教学经验与专属外观；
// - `settleFinishedMatchToProfile` : 终局统一结算入口，返回 `PostMatchSettlementSummary` 供终局仙榜第二阶段渲染升级动画与新成就勋章。
//
// 离线无痕窗口容错说明：
// - 部分受限浏览器无痕模式在调用 `localStorage.setItem` 时可能抛出 `QuotaExceededError` 或 `SecurityError`，
//   本模块所有落盘点均包裹 `try / catch` 并始终更新内存单例 `cachedProfile`，确保极端受限环境下当次会话内换装与通关依然 100% 正常工作。
//
// 终局名次排序仲裁公式（与前端 TribulationVictoryModal 排行榜严格同构）：
//   `winnerId 魁首置顶 -> 在世存活优先于道消淘汰 -> 九阶小阶刻度 realmIndex 高者优先 -> 剩余灵石 stones 多者优先`。
//   数据样例：4 人局 p3 渡劫飞升（第1名），p1 结丹中期存活 5 石（第2名），p2 结丹中期存活 2 石（第3名），p4 筑基后期道基归零淘汰（第4名）。
// 二十四项洞府成就分类触发时机速查表：
//   - 新手与试炼类（2项）：`ACH_PROLOGUE_CLEAR`（通关序章）、`ACH_TRIALS_ALL`（四道残局全通）；
//   - 境界与飞升类（5项）：首次破筑基、首次破结丹、大道飞升获胜、唯我独尊淘汰获胜、13 轮内极速飞升；
//   - 六脉流派夺魁类（7项）：剑/体/丹/魔/阵/器单流派各自获胜 + `ACH_ALL_SIX_LINEAGES` 六大流派大满贯获胜；
//   - 高阶操作技巧类（6项）：首次夺宝成功、单局夺宝 3 次、宗门遁令成功脱身、零法宝裸装渡过元婴雷劫、终局总牌组 <=7 张极简道心、终局结余 >=10 灵石；
//   - 收藏与硬核挑战类（4项）：藏经阁识破满 30 种卡、论道天梯晋升筑基真人、通关大荒争锋宗师难度、通关九天劫数三阶以上挑战。
// 外观解锁幂等保护说明：
//   - 玩家初始默认拥有 `title_wanderer`（云游散修）、`back_taixu`（太虚玄墨）、`frame_default`（古木素框）与 `aura_default`（素雅本色）四件基础仙装；
//   - 每次调用 `grantAchievementIfNew` 前必先检查 `unlockedAchievements.includes(achId)`，对已解锁项短路退出，防止重复推送 Steam 弹窗；
//   - 当玩家在衣橱更换装扮调用 `updateProfileCosmeticsOrName` 时，未传入的槽位自动保持当前已穿戴 ID，支持单槽位原子级换装。

import achievementsRaw from '../../data/core/achievements.json';
import type {
  AchievementConfig,
  CosmeticLoadout,
  DaoRankTier,
  MatchHistoryRecord,
  PlayerProfileData,
  PostMatchSettlementSummary,
} from '../shared/profile';
import type { AiDifficulty, LineageId, PlayerView } from '../shared/types';

const PROFILE_STORAGE_KEY = 'xianxia_dbg_profile_v1';

/** 全部 24 项洞府道果成就静态列表 */
export const ACHIEVEMENTS_LIST: AchievementConfig[] = achievementsRaw as AchievementConfig[];

/** 可穿戴道号称号元数据表 */
export const COSMETIC_TITLES: Record<string, { zh: string; en: string; color: string }> = {
  title_wanderer: { zh: '云游散修', en: 'Wandering Cultivator', color: '#94a3b8' },
  title_initiate: { zh: '初问大道', en: 'Dao Initiate', color: '#38bdf8' },
  title_tactician: { zh: '破阵真传', en: 'Array Breaker', color: '#2dd4bf' },
  title_zhuji: { zh: '筑基道人', en: 'Foundation Adept', color: '#60a5fa' },
  title_yuanying: { zh: '元婴真君', en: 'Nascent True Lord', color: '#fbbf24' },
  title_overlord: { zh: '唯我独尊', en: 'Supreme Overlord', color: '#fb7185' },
  title_jian: { zh: '太白剑首', en: 'Taibai Sword Sovereign', color: '#38bdf8' },
  title_ti: { zh: '镇狱武神', en: 'Vajra War God', color: '#f97316' },
  title_sixpaths: { zh: '六脉天尊', en: 'Six-Paths Celestial', color: '#fde047' },
  title_marauder: { zh: '大荒悍匪', en: 'Wilds Marauder', color: '#f43f5e' },
  title_swift: { zh: '乘风谪仙', en: 'Swift Immortal', color: '#34d399' },
  title_defier: { zh: '逆天劫主', en: 'Heaven Defier', color: '#c084fc' },
};

/** 可穿戴卡背主题纹样表 */
export const COSMETIC_CARD_BACKS: Record<string, { zh: string; en: string; gradient: string; border: string }> = {
  back_taixu: {
    zh: '太虚青玉',
    en: 'Taixu Celadon',
    gradient: 'linear-gradient(155deg, #1f6b7d, #154c5c)',
    border: '#facc15',
  },
  back_qingfeng: {
    zh: '青锋剑韵',
    en: 'Azure Sword',
    gradient: 'linear-gradient(155deg, #1b6ca8, #164e78)',
    border: '#7dd3fc',
  },
  back_danxia: {
    zh: '丹霞翠玉',
    en: 'Danxia Emerald',
    gradient: 'linear-gradient(155deg, #15806a, #11584b)',
    border: '#6ee7b7',
  },
  back_zixiao: {
    zh: '紫霄雷纹',
    en: 'Violet Thunder',
    gradient: 'linear-gradient(155deg, #6b3fa0, #462870)',
    border: '#e9d5ff',
  },
  back_xuanjin: {
    zh: '百炼玄金',
    en: 'Forged Gold',
    gradient: 'linear-gradient(155deg, #9a6b1f, #63410e)',
    border: '#fde047',
  },
  back_ink: {
    zh: '大道留白',
    en: 'Pure Essence',
    gradient: 'linear-gradient(155deg, #3b7c8c, #275a68)',
    border: '#f0fdfa',
  },
};

/** 可穿戴头像框表 */
export const COSMETIC_AVATAR_FRAMES: Record<string, { zh: string; en: string; border: string; glow: string }> = {
  frame_default: { zh: '古木素框', en: 'Plain Wood', border: '#64748b', glow: 'none' },
  frame_jade: { zh: '温润青玉', en: 'Warm Jade', border: '#2dd4bf', glow: '0 0 10px rgba(45,212,191,0.45)' },
  frame_starlight: { zh: '周天星辰', en: 'Starlight', border: '#60a5fa', glow: '0 0 12px rgba(96,165,250,0.5)' },
  frame_thunder: { zh: '九霄雷环', en: 'Thunder Halo', border: '#c084fc', glow: '0 0 12px rgba(192,132,252,0.55)' },
  frame_celestial: { zh: '论道仙环', en: 'Celestial Ring', border: '#38bdf8', glow: '0 0 14px rgba(56,189,248,0.6)' },
  frame_emperor: { zh: '六脉帝金', en: 'Imperial Gold', border: '#facc15', glow: '0 0 16px rgba(250,204,21,0.65)' },
};

/** 可穿戴棋盘棋子光环底座表 */
export const COSMETIC_TOKEN_AURAS: Record<string, { zh: string; en: string; hex: number; css: string }> = {
  aura_default: { zh: '素雅本色', en: 'Default Aura', hex: 0xfef08a, css: '#fef08a' },
  aura_gold: { zh: '金丹瑞气', en: 'Golden Core', hex: 0xf59e0b, css: '#f59e0b' },
  aura_crimson: { zh: '杀伐血煞', en: 'Crimson Edge', hex: 0xf43f5e, css: '#f43f5e' },
  aura_abyss: { zh: '幽冥魔焰', en: 'Abyssal Flame', hex: 0xa855f7, css: '#a855f7' },
  aura_jade: { zh: '清虚仙莲', en: 'Jade Lotus', hex: 0x10b981, css: '#10b981' },
};

/** 六大天梯段位配置（名称、晋级所需满星数） */
export const RANK_TIER_META: Array<{ id: DaoRankTier; zh: string; en: string; maxStars: number; color: string }> = [
  { id: 'mortal', zh: '凡人', en: 'Mortal', maxStars: 3, color: '#94a3b8' },
  { id: 'lianqi', zh: '练气士', en: 'Qi Disciple', maxStars: 4, color: '#38bdf8' },
  { id: 'zhuji', zh: '筑基真人', en: 'Foundation True', maxStars: 5, color: '#34d399' },
  { id: 'jiedan', zh: '金丹宗师', en: 'Core Grandmaster', maxStars: 5, color: '#fbbf24' },
  { id: 'yuanying', zh: '元婴老祖', en: 'Nascent Ancestor', maxStars: 6, color: '#c084fc' },
  { id: 'huashen', zh: '化神天尊', en: 'Deity Celestial', maxStars: 99, color: '#fb7185' },
];

/** 构造全新空白生涯档案（开局默认点亮 8 张初始基础与本命卡） */
export function createDefaultProfile(defaultName = '问道散修'): PlayerProfileData {
  return {
    schemaVersion: 1,
    daoName: defaultName,
    daoExp: 0,
    daoLevel: 1,
    rankTier: 'mortal',
    rankStars: 0,
    prologueCompleted: false,
    prologuePromptDismissed: false,
    completedTrials: [],
    seenSmartTips: [],
    discoveredCards: {
      starter_tuna: 1,
      starter_yuqi: 1,
    },
    unlockedAchievements: [],
    unlockedTitles: ['title_wanderer'],
    unlockedCardBacks: ['back_taixu'],
    unlockedAvatarFrames: ['frame_default'],
    unlockedTokenAuras: ['aura_default'],
    unlockedTribulationTier: 0,
    equippedCosmetics: {
      titleId: 'title_wanderer',
      cardBackId: 'back_taixu',
      avatarFrameId: 'frame_default',
      tokenAuraId: 'aura_default',
    },
    stats: {
      totalMatches: 0,
      totalWins: 0,
      fastestWinRound: null,
      totalSnatchWins: 0,
      winsByLineage: { jian: 0, ti: 0, dan: 0, mo: 0, zhen: 0, qi: 0 },
    },
    recentMatches: [],
  };
}

let cachedProfile: PlayerProfileData | null = null;
const profileListeners = new Set<(p: PlayerProfileData) => void>();

function notifyProfileChanged(next: PlayerProfileData): void {
  cachedProfile = next;
  for (const cb of profileListeners) cb(next);
}

/** 订阅生涯档案变更（供太虚主殿铭牌与外观穿戴即时刷新） */
export function subscribeProfile(cb: (p: PlayerProfileData) => void): () => void {
  profileListeners.add(cb);
  return () => {
    profileListeners.delete(cb);
  };
}

/**
 * 归一化并补齐反序列化出的生涯档案嵌套字段，同时遍历已解锁成就重新校验并补发所有关联外观，
 * 确保跨版本/跨设备合并或残缺 JSON 读取后绝不出现 undefined 嵌套崩溃或“有成就却缺奖励外观”的状态分裂。
 */
function normalizeProfileData(
  raw: Partial<PlayerProfileData> | null | undefined,
  fallbackName = '问道散修',
): PlayerProfileData {
  const base = createDefaultProfile(fallbackName);
  if (!raw || typeof raw !== 'object') return base;

  const discoveredCards: Record<string, number> = { ...base.discoveredCards };
  if (raw.discoveredCards && typeof raw.discoveredCards === 'object') {
    for (const [cardId, count] of Object.entries(raw.discoveredCards)) {
      if (!cardId || cardId === 'hidden_treasure' || typeof count !== 'number') continue;
      discoveredCards[cardId] = Math.max(discoveredCards[cardId] ?? 0, count);
    }
  }

  const normalized: PlayerProfileData = {
    ...base,
    ...raw,
    daoName: typeof raw.daoName === 'string' && raw.daoName.trim() ? raw.daoName : base.daoName,
    daoExp: typeof raw.daoExp === 'number' && Number.isFinite(raw.daoExp) ? Math.max(0, raw.daoExp) : 0,
    daoLevel: Math.max(
      1,
      Math.floor(
        (typeof raw.daoExp === 'number' && Number.isFinite(raw.daoExp) ? Math.max(0, raw.daoExp) : 0) /
          100,
      ) + 1,
    ),
    completedTrials: Array.from(new Set(Array.isArray(raw.completedTrials) ? raw.completedTrials : [])),
    seenSmartTips: Array.from(new Set(Array.isArray(raw.seenSmartTips) ? raw.seenSmartTips : [])),
    discoveredCards,
    unlockedAchievements: Array.from(
      new Set(Array.isArray(raw.unlockedAchievements) ? raw.unlockedAchievements : []),
    ),
    unlockedTitles: Array.from(
      new Set([...base.unlockedTitles, ...(Array.isArray(raw.unlockedTitles) ? raw.unlockedTitles : [])]),
    ),
    unlockedCardBacks: Array.from(
      new Set([
        ...base.unlockedCardBacks,
        ...(Array.isArray(raw.unlockedCardBacks) ? raw.unlockedCardBacks : []),
      ]),
    ),
    unlockedAvatarFrames: Array.from(
      new Set([
        ...base.unlockedAvatarFrames,
        ...(Array.isArray(raw.unlockedAvatarFrames) ? raw.unlockedAvatarFrames : []),
      ]),
    ),
    unlockedTokenAuras: Array.from(
      new Set([
        ...base.unlockedTokenAuras,
        ...(Array.isArray(raw.unlockedTokenAuras) ? raw.unlockedTokenAuras : []),
      ]),
    ),
    equippedCosmetics: {
      ...base.equippedCosmetics,
      ...(raw.equippedCosmetics ?? {}),
    },
    stats: {
      ...base.stats,
      ...(raw.stats ?? {}),
      winsByLineage: {
        ...base.stats.winsByLineage,
        ...(raw.stats?.winsByLineage ?? {}),
      },
    },
    recentMatches: Array.isArray(raw.recentMatches) ? raw.recentMatches.slice(0, 20) : [],
  };

  // 为所有已点亮的成就幂等补齐对应外观奖励，杜绝旧版云档合并丢失外观
  for (const achId of normalized.unlockedAchievements) {
    const cfg = ACHIEVEMENTS_LIST.find((a) => a.id === achId);
    if (!cfg) continue;
    if (cfg.rewardTitleId && !normalized.unlockedTitles.includes(cfg.rewardTitleId)) {
      normalized.unlockedTitles.push(cfg.rewardTitleId);
    }
    if (cfg.rewardCardBackId && !normalized.unlockedCardBacks.includes(cfg.rewardCardBackId)) {
      normalized.unlockedCardBacks.push(cfg.rewardCardBackId);
    }
    if (cfg.rewardAvatarFrameId && !normalized.unlockedAvatarFrames.includes(cfg.rewardAvatarFrameId)) {
      normalized.unlockedAvatarFrames.push(cfg.rewardAvatarFrameId);
    }
    if (cfg.rewardTokenAuraId && !normalized.unlockedTokenAuras.includes(cfg.rewardTokenAuraId)) {
      normalized.unlockedTokenAuras.push(cfg.rewardTokenAuraId);
    }
  }

  // 若穿戴槽位引用了尚未解锁的外观 ID，自动回退至基础默认装扮
  if (!normalized.unlockedTitles.includes(normalized.equippedCosmetics.titleId)) {
    normalized.equippedCosmetics.titleId = 'title_wanderer';
  }
  if (!normalized.unlockedCardBacks.includes(normalized.equippedCosmetics.cardBackId)) {
    normalized.equippedCosmetics.cardBackId = 'back_taixu';
  }
  if (!normalized.unlockedAvatarFrames.includes(normalized.equippedCosmetics.avatarFrameId)) {
    normalized.equippedCosmetics.avatarFrameId = 'frame_default';
  }
  if (!normalized.unlockedTokenAuras.includes(normalized.equippedCosmetics.tokenAuraId)) {
    normalized.equippedCosmetics.tokenAuraId = 'aura_default';
  }

  return normalized;
}

/**
 * 双向对称单调并集合并算子（供本地缓存与 Steam Cloud 云端档案跨设备同步）：
 * 无论哪一侧的 daoExp 更高，两侧已解锁的成就、四槽位外观、通关试炼、识破卡牌计数与最高劫数阶位均 100% 求并保留！
 */
export function mergeProfileSnapshots(
  localRaw: Partial<PlayerProfileData>,
  cloudRaw: Partial<PlayerProfileData>,
  fallbackName = '问道散修',
): PlayerProfileData {
  const local = normalizeProfileData(localRaw, fallbackName);
  const cloud = normalizeProfileData(cloudRaw, fallbackName);
  const primary = cloud.daoExp >= local.daoExp ? cloud : local;
  const secondary = cloud.daoExp >= local.daoExp ? local : cloud;

  const mergedCards: Record<string, number> = { ...secondary.discoveredCards };
  for (const [cardId, count] of Object.entries(primary.discoveredCards)) {
    mergedCards[cardId] = Math.max(mergedCards[cardId] ?? 0, count);
  }

  const matchById = new Map<string, MatchHistoryRecord>();
  for (const rec of [...primary.recentMatches, ...secondary.recentMatches]) {
    if (rec?.matchId && !matchById.has(rec.matchId)) {
      matchById.set(rec.matchId, rec);
    }
  }
  const mergedRecent = Array.from(matchById.values())
    .sort((a, b) => (b.timestamp ?? 0) - (a.timestamp ?? 0))
    .slice(0, 20);

  const fastestCandidates = [primary.stats.fastestWinRound, secondary.stats.fastestWinRound].filter(
    (v): v is number => typeof v === 'number' && v > 0,
  );

  return normalizeProfileData(
    {
      ...secondary,
      ...primary,
      daoName:
        primary.daoName !== '问道散修'
          ? primary.daoName
          : secondary.daoName !== '问道散修'
            ? secondary.daoName
            : fallbackName,
      prologueCompleted: Boolean(local.prologueCompleted || cloud.prologueCompleted),
      prologuePromptDismissed: Boolean(local.prologuePromptDismissed || cloud.prologuePromptDismissed),
      unlockedTribulationTier: Math.max(local.unlockedTribulationTier, cloud.unlockedTribulationTier),
      completedTrials: [...local.completedTrials, ...cloud.completedTrials],
      seenSmartTips: [...local.seenSmartTips, ...cloud.seenSmartTips],
      discoveredCards: mergedCards,
      unlockedAchievements: [...local.unlockedAchievements, ...cloud.unlockedAchievements],
      unlockedTitles: [...local.unlockedTitles, ...cloud.unlockedTitles],
      unlockedCardBacks: [...local.unlockedCardBacks, ...cloud.unlockedCardBacks],
      unlockedAvatarFrames: [...local.unlockedAvatarFrames, ...cloud.unlockedAvatarFrames],
      unlockedTokenAuras: [...local.unlockedTokenAuras, ...cloud.unlockedTokenAuras],
      stats: {
        totalMatches: Math.max(local.stats.totalMatches, cloud.stats.totalMatches),
        totalWins: Math.max(local.stats.totalWins, cloud.stats.totalWins),
        totalSnatchWins: Math.max(local.stats.totalSnatchWins, cloud.stats.totalSnatchWins),
        fastestWinRound: fastestCandidates.length > 0 ? Math.min(...fastestCandidates) : null,
        winsByLineage: {
          jian: Math.max(local.stats.winsByLineage.jian, cloud.stats.winsByLineage.jian),
          ti: Math.max(local.stats.winsByLineage.ti, cloud.stats.winsByLineage.ti),
          dan: Math.max(local.stats.winsByLineage.dan, cloud.stats.winsByLineage.dan),
          mo: Math.max(local.stats.winsByLineage.mo, cloud.stats.winsByLineage.mo),
          zhen: Math.max(local.stats.winsByLineage.zhen, cloud.stats.winsByLineage.zhen),
          qi: Math.max(local.stats.winsByLineage.qi, cloud.stats.winsByLineage.qi),
        },
      },
      recentMatches: mergedRecent,
    },
    fallbackName,
  );
}

/** 同步读取内存或 localStorage 中的当前生涯档案 */
export function getProfileSync(fallbackName = '问道散修'): PlayerProfileData {
  if (cachedProfile) return cachedProfile;
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      const raw = window.localStorage.getItem(PROFILE_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<PlayerProfileData>;
        cachedProfile = normalizeProfileData(parsed, fallbackName);
        return cachedProfile;
      }
    } catch {
      // 本地 JSON 异常损坏时安全重建默认档案
    }
  }
  cachedProfile = createDefaultProfile(fallbackName);
  return cachedProfile;
}

/** 异步从 Electron / Steam Cloud 加载并执行双向对称单调并集合并（启动闪屏预载期调用） */
export async function loadAndSyncCloudProfile(steamName?: string): Promise<PlayerProfileData> {
  const local = getProfileSync(steamName || '问道散修');
  if (steamName && local.daoName === '问道散修') {
    local.daoName = steamName;
  }
  if (typeof window !== 'undefined' && window.xianxiaBridge?.loadProfile) {
    try {
      const cloudRaw = await window.xianxiaBridge.loadProfile();
      if (cloudRaw) {
        const cloud = JSON.parse(cloudRaw) as Partial<PlayerProfileData>;
        const merged = mergeProfileSnapshots(local, cloud, steamName || '问道散修');
        saveProfile(merged);
        return merged;
      }
    } catch {
      // 云端无档案或格式异常时以本地归一化档案为准
    }
  }
  saveProfile(local);
  return local;
}

/** 双轨持久化生涯档案（localStorage 即时落盘 + Electron 主进程与 Steam Cloud 异步镜像） */
export function saveProfile(next: PlayerProfileData): void {
  const copy: PlayerProfileData = {
    ...next,
    daoLevel: Math.max(1, Math.floor(next.daoExp / 100) + 1),
  };
  const raw = JSON.stringify(copy);
  if (typeof window !== 'undefined') {
    try {
      window.localStorage?.setItem(PROFILE_STORAGE_KEY, raw);
    } catch {
      // 忽略无痕窗口配额限制
    }
    void window.xianxiaBridge?.saveProfile?.(raw);
  }
  notifyProfileChanged(copy);
}

/** 授予成就及其绑定的称号/卡背/头像框/棋子光环奖励，并通知 Steam 平台解锁 */
export function grantAchievementIfNew(
  profile: PlayerProfileData,
  achId: string,
  newlyUnlockedOut?: string[],
): void {
  if (profile.unlockedAchievements.includes(achId)) return;
  const cfg = ACHIEVEMENTS_LIST.find((a) => a.id === achId);
  if (!cfg) return;

  profile.unlockedAchievements.push(achId);
  newlyUnlockedOut?.push(achId);
  if (cfg.rewardTitleId && !profile.unlockedTitles.includes(cfg.rewardTitleId)) {
    profile.unlockedTitles.push(cfg.rewardTitleId);
  }
  if (cfg.rewardCardBackId && !profile.unlockedCardBacks.includes(cfg.rewardCardBackId)) {
    profile.unlockedCardBacks.push(cfg.rewardCardBackId);
  }
  if (cfg.rewardAvatarFrameId && !profile.unlockedAvatarFrames.includes(cfg.rewardAvatarFrameId)) {
    profile.unlockedAvatarFrames.push(cfg.rewardAvatarFrameId);
  }
  if (cfg.rewardTokenAuraId && !profile.unlockedTokenAuras.includes(cfg.rewardTokenAuraId)) {
    profile.unlockedTokenAuras.push(cfg.rewardTokenAuraId);
  }
  if (typeof window !== 'undefined') {
    void window.xianxiaBridge?.unlockAchievement?.(achId);
  }
}

/** 更新玩家穿戴的外观（严格校验仅可穿戴已解锁项）或修改修士道号 */
export function updateProfileCosmeticsOrName(
  patch: Partial<CosmeticLoadout> & { daoName?: string },
): PlayerProfileData {
  const cur = normalizeProfileData(getProfileSync());
  if (patch.daoName && patch.daoName.trim()) {
    cur.daoName = patch.daoName.trim().slice(0, 14);
  }
  cur.equippedCosmetics = {
    titleId:
      patch.titleId && cur.unlockedTitles.includes(patch.titleId)
        ? patch.titleId
        : cur.equippedCosmetics.titleId,
    cardBackId:
      patch.cardBackId && cur.unlockedCardBacks.includes(patch.cardBackId)
        ? patch.cardBackId
        : cur.equippedCosmetics.cardBackId,
    avatarFrameId:
      patch.avatarFrameId && cur.unlockedAvatarFrames.includes(patch.avatarFrameId)
        ? patch.avatarFrameId
        : cur.equippedCosmetics.avatarFrameId,
    tokenAuraId:
      patch.tokenAuraId && cur.unlockedTokenAuras.includes(patch.tokenAuraId)
        ? patch.tokenAuraId
        : cur.equippedCosmetics.tokenAuraId,
  };
  saveProfile(cur);
  return cur;
}

/**
 * 记录实战中点亮/使用过的卡牌（在买牌、打牌时调用以激活万象藏经阁“已识破”徽记）。
 * 写盘节流优化：仅在首次遇见全新卡牌（prevCount === 0）或刚刚触发藏经阁成就时才执行同步落盘与 Steam Cloud IPC；
 * 已识破旧卡的重复打出仅累加内存热缓存（随终局结算统一刷盘），消除单局 150+ 次冗余磁盘与云端同步写入！
 */
export function recordCardDiscovered(cardId: string): void {
  if (!cardId || cardId === 'hidden_treasure') return;
  const base = getProfileSync();
  const prevCount = base.discoveredCards[cardId] ?? 0;
  const cur: PlayerProfileData = {
    ...base,
    discoveredCards: { ...base.discoveredCards, [cardId]: prevCount + 1 },
  };
  const newlyUnlocked: string[] = [];
  if (Object.keys(cur.discoveredCards).length >= 30) {
    grantAchievementIfNew(cur, 'ACH_COMPENDIUM_60', newlyUnlocked);
  }
  if (prevCount === 0 || newlyUnlocked.length > 0) {
    saveProfile(cur);
  } else {
    cachedProfile = cur;
  }
}

/** 标记某条首次机制智能微提示已读，或一键重置全部引导提示 */
export function markSmartTipSeen(tipId: string): void {
  const cur = getProfileSync();
  if (cur.seenSmartTips.includes(tipId)) return;
  saveProfile({ ...cur, seenSmartTips: [...cur.seenSmartTips, tipId] });
}

export function resetAllSmartTips(): void {
  const cur = getProfileSync();
  saveProfile({ ...cur, seenSmartTips: [], prologuePromptDismissed: false });
}

/** 标记序章《初入仙门》或《问道试炼》残局通关并发放对应荣誉外观（严格首通幂等，重玩不重复刷道果经验） */
export function markTutorialOrTrialCleared(trialId: 'prologue' | string): PlayerProfileData {
  const cur: PlayerProfileData = JSON.parse(JSON.stringify(getProfileSync()));
  if (trialId === 'prologue') {
    if (!cur.prologueCompleted) {
      cur.daoExp += 60;
    }
    cur.prologueCompleted = true;
    cur.prologuePromptDismissed = true;
    grantAchievementIfNew(cur, 'ACH_PROLOGUE_CLEAR');
  } else {
    if (!cur.completedTrials.includes(trialId)) {
      cur.completedTrials.push(trialId);
      cur.daoExp += 40;
    }
    if (cur.completedTrials.length >= 4) {
      grantAchievementIfNew(cur, 'ACH_TRIALS_ALL');
    }
  }
  saveProfile(cur);
  return getProfileSync();
}

/**
 * 赛后统一道果结算引擎：
 * 根据终局 PlayerView 计算名次、道果经验、论道天梯段位星级升降、点亮本局拥有的全部卡牌并核查 24 项成就！
 */
export function settleFinishedMatchToProfile(params: {
  view: PlayerView;
  mode: 'solo' | 'ranked' | 'online';
  seed: number;
  difficulty: AiDifficulty;
  tribulationTier: number;
  matchSnatchWins: number;
  usedEscapeTokenSuccess: boolean;
  passedNakedTribulation?: boolean;
}): PostMatchSettlementSummary {
  const { view, mode, seed, difficulty, tribulationTier, matchSnatchWins, usedEscapeTokenSuccess } =
    params;
  const cur: PlayerProfileData = JSON.parse(JSON.stringify(getProfileSync()));

  // 严格首行幂等锁：若同一 matchId 已经结算入账（如 React StrictMode 双挂载或终局界面重绘），立即零副作用短路返回！
  if (cur.recentMatches.some((m) => m.matchId === view.matchId)) {
    return {
      expGained: 0,
      prevLevel: cur.daoLevel,
      newLevel: cur.daoLevel,
      rankStarDelta: 0,
      prevRankTier: cur.rankTier,
      newRankTier: cur.rankTier,
      newRankStars: cur.rankStars,
      newlyDiscoveredCardIds: [],
      newlyUnlockedAchievementIds: [],
    };
  }

  const self = view.players.find((p) => p.id === view.viewerId) ?? view.players[0];

  // 计算 1..4 名次
  const sorted = [...view.players].sort(
    (a, b) =>
      Number(b.id === view.winnerId) - Number(a.id === view.winnerId) ||
      Number(b.alive) - Number(a.alive) ||
      b.realmIndex - a.realmIndex ||
      b.stones - a.stones,
  );
  const placement = Math.min(4, Math.max(1, sorted.findIndex((p) => p.id === self.id) + 1)) as
    | 1
    | 2
    | 3
    | 4;
  const won = view.winnerId === self.id;

  const prevLevel = cur.daoLevel;
  const expGained = won ? 120 + tribulationTier * 20 : placement === 2 ? 75 : 45;
  cur.daoExp += expGained;

  // 点亮本局结束时手牌、弃牌堆与在场法宝中的全部新卡牌
  const newlyDiscoveredCardIds: string[] = [];
  const ownedCards = [
    ...(self.hand ?? []),
    ...self.discard,
    ...self.treasures,
  ];
  for (const c of ownedCards) {
    if (c.cardId === 'hidden_treasure') continue;
    if (!cur.discoveredCards[c.cardId]) {
      newlyDiscoveredCardIds.push(c.cardId);
    }
    cur.discoveredCards[c.cardId] = (cur.discoveredCards[c.cardId] ?? 0) + 1;
  }

  // 论道天梯模式结算段位道星（第1名 +2 星，第2名 +1 星，第3名 0 星，第4名 -1 星；凡人/练气段位保护不掉段）
  const prevRankTier = cur.rankTier;
  let rankStarDelta = 0;
  if (mode === 'ranked') {
    rankStarDelta = placement === 1 ? 2 : placement === 2 ? 1 : placement === 3 ? 0 : -1;
    let tierIdx = RANK_TIER_META.findIndex((r) => r.id === cur.rankTier);
    let stars = cur.rankStars + rankStarDelta;
    while (tierIdx < RANK_TIER_META.length - 1 && stars >= RANK_TIER_META[tierIdx].maxStars) {
      stars -= RANK_TIER_META[tierIdx].maxStars;
      tierIdx += 1;
    }
    if (stars < 0) {
      if (tierIdx > 1) {
        tierIdx -= 1;
        stars = RANK_TIER_META[tierIdx].maxStars - 1;
      } else {
        stars = 0;
      }
    }
    cur.rankTier = RANK_TIER_META[tierIdx].id;
    cur.rankStars = stars;
  }

  // 更新生涯累计统计与进阶解锁
  cur.stats.totalMatches += 1;
  cur.stats.totalSnatchWins += matchSnatchWins;
  if (won) {
    cur.stats.totalWins += 1;
    cur.stats.winsByLineage[self.lineageId] = (cur.stats.winsByLineage[self.lineageId] ?? 0) + 1;
    if (cur.stats.fastestWinRound === null || view.round < cur.stats.fastestWinRound) {
      cur.stats.fastestWinRound = view.round;
    }
    if (difficulty === 'hard' && cur.unlockedTribulationTier < 1) {
      cur.unlockedTribulationTier = 1;
    } else if (difficulty === 'tribulation' && tribulationTier >= cur.unlockedTribulationTier) {
      cur.unlockedTribulationTier = Math.min(5, tribulationTier + 1);
    }
  }

  // 写入最近 20 局历史仙榜（避免同一 matchId 重复记账）
  if (!cur.recentMatches.some((m) => m.matchId === view.matchId)) {
    const rec: MatchHistoryRecord = {
      matchId: view.matchId,
      timestamp: Date.now(),
      mode,
      seed,
      difficulty,
      tribulationTier,
      lineageId: self.lineageId,
      lineageBranch: self.lineageBranch,
      finalRealmIndex: self.realmIndex,
      rounds: view.round,
      placement,
      won,
      victoryReason: view.victoryReason,
    };
    cur.recentMatches = [rec, ...cur.recentMatches].slice(0, 20);
  }

  // 逐项核查 24 项成就解锁条件
  const newlyUnlockedAchievementIds: string[] = [];
  if (self.realmIndex >= 3) grantAchievementIfNew(cur, 'ACH_FIRST_ZHUJI', newlyUnlockedAchievementIds);
  if (self.realmIndex >= 6) grantAchievementIfNew(cur, 'ACH_FIRST_JIEDAN', newlyUnlockedAchievementIds);
  if (matchSnatchWins >= 1) grantAchievementIfNew(cur, 'ACH_FIRST_SNATCH', newlyUnlockedAchievementIds);
  if (matchSnatchWins >= 3) grantAchievementIfNew(cur, 'ACH_BANDIT_THREE', newlyUnlockedAchievementIds);
  if (usedEscapeTokenSuccess) grantAchievementIfNew(cur, 'ACH_TOKEN_ESCAPE', newlyUnlockedAchievementIds);
  if (Object.keys(cur.discoveredCards).length >= 30) {
    grantAchievementIfNew(cur, 'ACH_COMPENDIUM_60', newlyUnlockedAchievementIds);
  }
  if (['zhuji', 'jiedan', 'yuanying', 'huashen'].includes(cur.rankTier)) {
    grantAchievementIfNew(cur, 'ACH_RANK_ZHUJI', newlyUnlockedAchievementIds);
  }

  if (won) {
    if (view.victoryReason === 'nascent_soul_ascension') {
      grantAchievementIfNew(cur, 'ACH_WIN_ASCENSION', newlyUnlockedAchievementIds);
      if (view.round <= 13) {
        grantAchievementIfNew(cur, 'ACH_SPEED_ASCEND', newlyUnlockedAchievementIds);
      }
      // 「身外无物」成就精确核定：必须是在未放逐东皇残钟、0 献祭法宝且 0 留场法宝的纯裸装条件下硬抗天劫成功（杜绝献祭清空法宝槽误解锁）
      if (params.passedNakedTribulation === true) {
        grantAchievementIfNew(cur, 'ACH_NAKED_TRIBULATION', newlyUnlockedAchievementIds);
      }
    } else if (view.victoryReason === 'last_survivor') {
      grantAchievementIfNew(cur, 'ACH_WIN_SURVIVOR', newlyUnlockedAchievementIds);
    }

    const linAchMap: Record<LineageId, string> = {
      jian: 'ACH_WIN_JIAN',
      ti: 'ACH_WIN_TI',
      dan: 'ACH_WIN_DAN',
      mo: 'ACH_WIN_MO',
      zhen: 'ACH_WIN_ZHEN',
      qi: 'ACH_WIN_QI',
    };
    grantAchievementIfNew(cur, linAchMap[self.lineageId], newlyUnlockedAchievementIds);

    const allSixWon = (['jian', 'ti', 'dan', 'mo', 'zhen', 'qi'] as LineageId[]).every(
      (lid) => (cur.stats.winsByLineage[lid] ?? 0) >= 1,
    );
    if (allSixWon) {
      grantAchievementIfNew(cur, 'ACH_ALL_SIX_LINEAGES', newlyUnlockedAchievementIds);
    }

    const totalDeck = self.handCount + self.deckCount + self.discard.length + self.treasures.length;
    if (totalDeck <= 7) {
      grantAchievementIfNew(cur, 'ACH_MINIMAL_DECK', newlyUnlockedAchievementIds);
    }
    if (self.stones >= 10) {
      grantAchievementIfNew(cur, 'ACH_WEALTHY_IMMORTAL', newlyUnlockedAchievementIds);
    }
    if (difficulty === 'hard' || difficulty === 'tribulation') {
      grantAchievementIfNew(cur, 'ACH_HARD_CLEAR', newlyUnlockedAchievementIds);
    }
    if (difficulty === 'tribulation' && tribulationTier >= 3) {
      grantAchievementIfNew(cur, 'ACH_TRIBULATION_TIER_3', newlyUnlockedAchievementIds);
    }
  }

  saveProfile(cur);
  const updated = getProfileSync();

  return {
    expGained,
    prevLevel,
    newLevel: updated.daoLevel,
    rankStarDelta,
    prevRankTier,
    newRankTier: updated.rankTier,
    newRankStars: updated.rankStars,
    newlyDiscoveredCardIds,
    newlyUnlockedAchievementIds,
  };
}
