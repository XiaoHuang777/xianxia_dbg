// 1,000 局 4 人无头蒙特卡洛平衡验证模拟器（npm run simulate）。
// 验收红线（见 docs/game-data-spec.md & docs/plan.md）：
// 1) 1,000 局 0 死锁、0 异常报错；2) 平均完局轮数位于 15~23 轮中策黄金区间；3) 6 大流派胜率均在 15%~36% 健康带内。

import { chooseAiActionForState } from '../src/ai';
import { applyAction, createGame, getPriorityPlayerId, SeededRng } from '../src/engine';
import type { AiProfileId, LineageId } from '../src/shared/types';

const ALL_LINEAGES: LineageId[] = ['jian', 'ti', 'dan', 'mo', 'zhen', 'qi'];
const ALL_PROFILES: AiProfileId[] = ['ascension', 'aggressor', 'alchemist', 'collector'];
// 固定主种子使整批 1000 局流派抽样与性格分配完全可复现，便于对单次平衡改动做严格 A/B 对比
const MASTER_SIMULATION_SEED = 20261216;

// 千局样本量可使单流派约 ~667 次出场的胜率标准误控制在 ~1.7% 以内，兼顾统计置信度与 <5s 极速回归
const TOTAL_GAMES = 1000;
// 单局安全熔断步数上限：v0.3.0 控速后正常 17~20 轮 4 人局约 500~950 步，拉锯残局约 2000~3200 步；若超过 4500 步视为潜在活锁并报错拦截
const MAX_STEPS_PER_GAME = 4500;

/**
 * 执行千局无头仿真并输出平衡性体检报表。
 * 每局固定派生独立确定性种子 `(g * 7919 + 104729) >>> 0`，任何一局异常均可通过该局号精准单步复现。
 */
function runMonteCarloSimulation(): void {
  const startTime = Date.now();
  const masterRng = new SeededRng(MASTER_SIMULATION_SEED);

  let totalRounds = 0;
  let minRound = Number.POSITIVE_INFINITY;
  let maxRound = 0;
  let deadlocks = 0;
  let ascensionWins = 0;
  let survivorWins = 0;

  const picksByLineage: Record<LineageId, number> = {
    jian: 0,
    ti: 0,
    dan: 0,
    mo: 0,
    zhen: 0,
    qi: 0,
  };
  const winsByLineage: Record<LineageId, number> = {
    jian: 0,
    ti: 0,
    dan: 0,
    mo: 0,
    zhen: 0,
    qi: 0,
  };

  for (let g = 1; g <= TOTAL_GAMES; g++) {
    // 每局从 6 大流派中等概率无放回抽选 4 个流派同台竞技，并将 4 种 AI 策略随机洗牌分配给各席位，
    // 以消除“某流派固定绑定某顺位或固定绑定某单一 AI 性格”带来的抽样偏差。
    const chosenLineages = masterRng.shuffle(ALL_LINEAGES).slice(0, 4);
    const chosenProfiles = masterRng.shuffle(ALL_PROFILES);

    for (const lid of chosenLineages) {
      picksByLineage[lid] += 1;
    }

    let state = createGame({
      matchId: `sim_${g}`,
      seed: (g * 7919 + 104729) >>> 0,
      seats: chosenLineages.map((lineageId, idx) => ({
        id: `bot_${idx}`,
        name: `AI_${lineageId}`,
        lineageId,
        isBot: true,
        botProfile: chosenProfiles[idx],
      })),
    });

    // 核心仿真主循环：每步 strictly 查询当前唯一优先权玩家并交由零透视 AI 决策推进，直至 GAME_OVER
    let steps = 0;
    while (state.phase !== 'GAME_OVER' && steps < MAX_STEPS_PER_GAME) {
      const actorId = getPriorityPlayerId(state);
      if (!actorId) {
        deadlocks += 1;
        break;
      }
      const act = chooseAiActionForState(state, actorId);
      state = applyAction(state, act).nextState;
      steps += 1;
    }

    if (state.phase !== 'GAME_OVER' || !state.winnerId) {
      deadlocks += 1;
      continue;
    }

    totalRounds += state.round;
    minRound = Math.min(minRound, state.round);
    maxRound = Math.max(maxRound, state.round);

    // 依据双终局规则分桶计数：
    // - nascent_soul_ascension：任意修士率先突破至第 8 阶【元婴真君】（大道飞升）；
    // - last_cultivator_standing：其余 3 名修士全部因道基崩毁（破产淘汰）出局，仅剩最后一人存活（唯我独尊）。
    if (state.victoryReason === 'nascent_soul_ascension') {
      ascensionWins += 1;
    } else {
      survivorWins += 1;
    }

    // 从终止状态反查本局唯一获胜者所属的修仙流派，累加至该流派胜场桶用于计算独立胜率
    const winner = state.players.find((p) => p.id === state.winnerId)!;
    winsByLineage[winner.lineageId] += 1;
  }

  // 汇总统计完局轮数均值、极值、双胜利途径（大道飞升 vs 唯我独尊）占比及各流派独立胜率
  const elapsedSec = ((Date.now() - startTime) / 1000).toFixed(2);
  const completedGames = TOTAL_GAMES - deadlocks;
  const avgRound = totalRounds / Math.max(1, completedGames);

  // 打印人类可读的对局平衡基线仪表盘报表（供策划每次调表后直观核对胜率偏移）
  console.log('============================================================');
  console.log(`《修仙第一步》${TOTAL_GAMES} 局 4 人蒙特卡洛平衡模拟报告 (耗时 ${elapsedSec}s)`);
  console.log('============================================================');
  console.log(`死锁 / 超步数局数 : ${deadlocks}`);
  console.log(`平均完局轮数      : ${avgRound.toFixed(2)} 轮 (最短 ${minRound} 轮 / 最长 ${maxRound} 轮)`);
  console.log(
    `胜利途径占比      : 大道飞升 ${((ascensionWins / completedGames) * 100).toFixed(1)}% (${ascensionWins}局) | 唯我独尊 ${((survivorWins / completedGames) * 100).toFixed(1)}% (${survivorWins}局)`,
  );
  console.log('------------------------------------------------------------');
  console.log('六大修仙流派胜率分布 (4人局理论期望均值 = 25.0%，健康带 15.0% ~ 36.0%)：');

  // 逐流派核算独立胜率（获胜局数 / 该流派被抽中参战的总局数）：
  // 示例：某流派在 1000 局中被抽中 670 次、夺冠 175 次 -> 独立胜率 = 175 / 670 = 26.1%
  let balanceFailed = false;
  for (const lid of ALL_LINEAGES) {
    const picks = picksByLineage[lid];
    const wins = winsByLineage[lid];
    const winRate = (wins / Math.max(1, picks)) * 100;
    const status = winRate >= 15 && winRate <= 36 ? 'OK' : 'OUT_OF_BAND';
    if (status !== 'OK') {
      balanceFailed = true;
    }
    console.log(
      `  - ${lid.padEnd(5)} : 出场 ${String(picks).padStart(3)} 次 | 获胜 ${String(wins).padStart(3)} 次 | 胜率 ${winRate.toFixed(1)}% [${status}]`,
    );
  }
  console.log('============================================================');

  // 硬性平衡门禁校验：以下任一红线失守均以非 0 退出码抛错，供 CI 与本地平衡调优即时阻断
  // 1) 死锁零容忍：1000 局必须 100% 在步数上限内决出胜者；
  // 2) 对局时长健康带：4 人局平均完局须落在 11~18 轮（对应真人桌面 60~90 分钟黄金时长）；
  // 3) 六流派生态平衡带：4 人局随机选角理论均值为 25.0%，任一流派胜率不得低于 15.0%（下水道）或高于 36.0%（超模霸权）。
  if (deadlocks > 0) {
    throw new Error(`模拟失败：出现 ${deadlocks} 局死锁或未在上限步数内完局`);
  }
  if (avgRound < 15 || avgRound > 23) {
    throw new Error(`模拟失败：平均完局轮数 ${avgRound.toFixed(2)} 超出 15~23 轮健康区间`);
  }
  if (balanceFailed) {
    throw new Error('模拟失败：存在流派胜率超出 15%~36% 平衡区间');
  }
}

// 直接作为 CLI 脚本执行千局蒙特卡洛回归
runMonteCarloSimulation();
