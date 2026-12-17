// 可序列化确定性伪随机数生成器（基于 Mulberry32 算法）。
// 设计契约：src/engine 内严禁调用 Math.random()；一切洗牌与 2D6 掷骰均通过推进 state.rngState 完成，
// 从而保证：1) 相同种子与动作序列在任何机器上 100% 复现同一结果；2) Save/Load 读档无法通过重试刷骰子。

export class SeededRng {
  public state: number;

  constructor(seed: number) {
    // 强制转为无符号 32 位整数，且避免全 0 退化种子
    this.state = (seed >>> 0) || 0x6d2b79f5;
  }

  /**
   * 推进一次 32 位状态并返回 [0, 1) 区间的浮点数。
   * 示例：seed=42 时首次调用 state 跃迁至 1831565855，输出固定小数。
   */
  nextFloat(): number {
    this.state = (this.state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(this.state ^ (this.state >>> 15), 1 | this.state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  /** 投掷单颗六面骰，等概率返回 1..6 整数 */
  rollD6(): number {
    return Math.floor(this.nextFloat() * 6) + 1;
  }

  /** 投掷双六面骰（2D6），用于 PVP 决斗、奇遇检定与元婴雷劫 */
  roll2D6(): [number, number] {
    return [this.rollD6(), this.rollD6()];
  }

  /**
   * Fisher-Yates 洗牌算法，返回打乱后的新数组（不原地修改入参）。
   * 示例：shuffle(['a', 'b', 'c']) -> ['c', 'a', 'b']
   */
  shuffle<T>(items: readonly T[]): T[] {
    const copy = [...items];
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(this.nextFloat() * (i + 1));
      const temp = copy[i];
      copy[i] = copy[j];
      copy[j] = temp;
    }
    return copy;
  }
}
