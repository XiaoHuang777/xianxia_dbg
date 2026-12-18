// 玩家生涯道果档案、纯荣誉外观穿戴、论道天梯段位与 24 项成就跨层强类型契约（src/shared/profile.ts，L0 契约层）。
// 公平性红线（对应商业化定稿决策 3）：
// 1. 生涯等级（daoLevel）、成就（unlockedAchievements）与天梯段位（rankTier）100% 仅解锁道号称号、卡背纹样、头像框、棋子光环及进阶挑战词条；
// 2. 严禁任何生涯字段反向注入局内初始灵力、灵石、道基或掷骰概率，确保买断制竞技绝对公平；
// 3. 本模块处于 L0 最底层，零外部依赖，同时服务于本地存储、Steam Cloud 云同步与主殿/赛后结算界面；
// 4. 跨端序列化稳定性契约：所有接口字段均为纯 JSON 可序列化的原始标量、字符串数组或键值字典（不含 Date / Map / Set 实例），
//    确保在 Electron IPC 结构化克隆、`localStorage` 与 Steam Cloud 跨操作系统同步时 100% 无损往返。

import type { AiDifficulty, LineageBranch, LineageId, VictoryReason } from './types';

/** 论道天梯六大修仙段位（按 1~4 名结算道星升降） */
export type DaoRankTier =
  | 'mortal'    // 凡人（3 星晋升）
  | 'lianqi'    // 练气士（4 星晋升）
  | 'zhuji'     // 筑基真人（5 星晋升）
  | 'jiedan'    // 金丹宗师（5 星晋升）
  | 'yuanying'  // 元婴老祖（6 星晋升）
  | 'huashen';  // 化神天尊（巅峰无限攒星）

/** 24 项洞府道果成就静态配置结构（对应 data/core/achievements.json） */
export interface AchievementConfig {
  id: string;
  category: 'onboarding' | 'cultivation' | 'victory' | 'lineage' | 'combat' | 'challenge' | 'economy' | 'difficulty' | 'collection' | 'ranked';
  nameZh: string;
  nameEn: string;
  descZh: string;
  descEn: string;
  rewardTitleId?: string;
  rewardCardBackId?: string;
  rewardAvatarFrameId?: string;
  rewardTokenAuraId?: string;
}

/** 玩家当前穿戴的四维纯荣誉外观配置 */
export interface CosmeticLoadout {
  titleId: string;
  cardBackId: string;
  avatarFrameId: string;
  tokenAuraId: string;
}

/** 天机仙榜最近 20 局单条历史战报快照（支持一键复制 Seed 复现牌局） */
export interface MatchHistoryRecord {
  matchId: string;
  timestamp: number;
  mode: 'solo' | 'ranked' | 'online' | 'tutorial';
  seed: number;
  difficulty: AiDifficulty;
  tribulationTier: number;
  lineageId: LineageId;
  lineageBranch: LineageBranch | null;
  finalRealmIndex: number;
  rounds: number;
  placement: 1 | 2 | 3 | 4;
  won: boolean;
  victoryReason: VictoryReason | null;
}

/** 赛后两段式道果结算增量摘要（供终局仙榜第二页动效展示本局新点亮图鉴、新解锁成就与段位升降） */
export interface PostMatchSettlementSummary {
  expGained: number;
  prevLevel: number;
  newLevel: number;
  rankStarDelta: number;
  prevRankTier: DaoRankTier;
  newRankTier: DaoRankTier;
  newRankStars: number;
  newlyDiscoveredCardIds: string[];
  newlyUnlockedAchievementIds: string[];
}

/** 玩家完整生涯档案持久化结构（对应 profile_v1.json） */
export interface PlayerProfileData {
  schemaVersion: 1;
  daoName: string;
  daoExp: number;
  daoLevel: number;
  rankTier: DaoRankTier;
  rankStars: number;
  prologueCompleted: boolean;
  prologuePromptDismissed: boolean;
  completedTrials: string[];
  seenSmartTips: string[];
  /** 万象藏经阁已识破卡牌及累计获取/打出次数映射（cardId -> count） */
  discoveredCards: Record<string, number>;
  unlockedAchievements: string[];
  unlockedTitles: string[];
  unlockedCardBacks: string[];
  unlockedAvatarFrames: string[];
  unlockedTokenAuras: string[];
  /** 已通关的最高九天劫数进阶阶数（0..5，通关困难解锁第 1 阶，逐阶攀登至第 5 阶） */
  unlockedTribulationTier: number;
  equippedCosmetics: CosmeticLoadout;
  stats: {
    totalMatches: number;
    totalWins: number;
    fastestWinRound: number | null;
    totalSnatchWins: number;
    winsByLineage: Record<LineageId, number>;
  };
  recentMatches: MatchHistoryRecord[];
}
