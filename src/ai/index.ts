// AI 策略模块对外公共门面（src/ai）。
// 职责：为单机 AI 对手、联机掉线 30 秒托管席位、以及千局蒙特卡洛模拟器输出单步合法动作。

import { getLegalActions, projectPlayerView } from '../engine';
import type { GameAction } from '../shared/actions';
import type { AiProfileId, FullGameState, PlayerView } from '../shared/types';
import { scoreLegalAction } from './evaluator';

/**
 * 基于裁剪后的安全视图 PlayerView 与候选合法动作列表选出最优动作。
 * 保证即使在客机或无暗牌权限视角下，AI 亦能零作弊稳定运行。
 */
export function chooseAiActionFromView(
  view: PlayerView,
  legalActions: GameAction[],
  profile?: AiProfileId,
): GameAction {
  if (legalActions.length === 0) {
    throw new Error(`AI 决策异常：玩家 ${view.viewerId} 当前无任何合法动作`);
  }
  // 若当前挂起窗口仅有唯一合法响应（例如强制单选确认或无牌可应只能 pass），直接短路返回以节省千局仿真算力
  if (legalActions.length === 1) {
    return legalActions[0];
  }

  // 若外部未临时覆盖性格，则沿用该席位开局分配的 botProfile（ascension/aggressor/alchemist/collector）
  const self = view.players.find((p) => p.id === view.viewerId);
  if (!self) {
    return legalActions[0];
  }
  const activeProfile = profile ?? self.botProfile;

  let bestAction = legalActions[0];
  let bestScore = Number.NEGATIVE_INFINITY;
  const isEasy = view.aiDifficulty === 'easy';

  for (let i = 0; i < legalActions.length; i++) {
    const act = legalActions[i];
    let s = scoreLegalAction(view, self, act, activeProfile);
    // 初窥门径（easy）温度抖动：基于公开视图版本号与动作序号混入 [-7, +7] 确定性扰动（零消耗权威 RNG），
    // 使新手难度下的 AI 走位与购牌更具松弛容错感，同时不改变出牌/破境大类优先级且保证回放确定性。
    if (isEasy && act.type !== 'END_TURN' && act.type !== 'UNEQUIP_CYCLE_TREASURE' && s > 0) {
      const hash = (((view.stateVersion * 2654435761) ^ ((view.round + 1) * 374761393) ^ ((i + 1) * 668265263)) >>> 0) % 15;
      s += hash - 7;
    }
    if (s > bestScore) {
      bestScore = s;
      bestAction = act;
    }
  }
  return bestAction;
}

/**
 * 权威端便捷入口：先为当前优先权席位投影防透视视图 PlayerView，再调用评分器返回决策动作。
 * 隐含防作弊契约：即使在持有 FullGameState 的房主端执行 AI 托管，也强制先经过 projectPlayerView 脱敏，
 * 确保 AI 托管不会因读取牌库顶牌顺序而获得超越真人玩家的非法信息优势。
 */
export function chooseAiActionForState(
  state: FullGameState,
  playerId: string,
  profile?: AiProfileId,
): GameAction {
  const legal = getLegalActions(state, playerId);
  const safeView = projectPlayerView(state, playerId);
  return chooseAiActionFromView(safeView, legal, profile);
}
