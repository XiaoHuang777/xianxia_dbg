// 《天机仙榜》生涯战绩统计、流派胜场分布与近 20 局历史种子复现大屏（src/ui/screens/MatchHistoryScreen.tsx，L6 界面层）。
// 职责：统计总场次、总胜率、最快飞升轮次、累计夺宝截胡数、六大流派夺魁分布，并支持一键复制任意历史对局的确定性 Seed。
// 生涯数据口径与确定性种子复现原理（对应 src/data/profile-store.ts 结算中心）：
// 1. 四维核心生涯指标：
//    - 累计历练场次（`totalMatches`）：统计所有正常推进至 `GAME_OVER` 的单机秘境、论道天梯与万界仙盟正式对局（不含教学残局试炼，防刷胜率）；
//    - 问鼎夺魁胜率（`winRate`）：`Math.round((totalWins / totalMatches) * 100)`，0 场时安全回退显示 `0%` 避免 `NaN`；
//    - 最快证道轮次（`fastestWinRound`）：记录生涯获胜对局中的最小完局轮数（例如 ≤13 轮飞升同步解锁成就【乘风破浪】与称号【乘风谪仙】）；
//    - 累计杀人夺宝截胡（`totalSnatchWins`）：统计生涯在外圈通过“跳过下一回合杀人夺宝”决斗成功抢走原买家新购卡牌的总次数；
// 2. 六脉夺魁功绩看板：
//    - 按 `['jian', 'ti', 'dan', 'mo', 'zhen', 'qi']` 固定顺序平铺六大修仙流派的累计夺冠次数，方便玩家查漏补缺冲击全流派制霸成就【六道全通】（解锁帝金头像框）；
// 3. 最近 20 局仙录与天机种子（Seed）一键复现闭环：
//    - 每条完结记录保存时间戳、模式（`SOLO / RANKED / ONLINE`）、使用流派、终局境界、完局轮数、第 1~4 名次以及 32 位整数 `seed`；
//    - 玩家点击任意一局右侧的【复制种子】按钮后，前往「择道备战室」粘贴该数字种子并以相同人数与流派开局，
//      引擎 `Mulberry32(seed)` 将 100% 逐张还原该局的中央牌列翻牌顺序、外圈每轮动态刷草/奇遇位置以及掷骰序列，便于高玩复盘推演最优路线！
// 4. 历史队列固定容量裁剪与存储体积控制：
//    - `profile-store.ts` 在写入 `recentMatches` 时严格执行 `[rec, ...cur.recentMatches].slice(0, 20)` 头插定长裁剪，
//      确保最新打完的一局永远排在仙录第一行，同时将生涯档案 JSON 总体积恒定控制在 `< 8 KB`，Steam Cloud 毫秒级瞬时同步零负担。
// 5. 剪贴板复制即时视觉反馈（`copiedId`）：
//    - 点击某条战绩右侧的【复制种子】后，仅将该条记录的 `matchId` 记入局部状态 `copiedId`，使对应按钮文案即时切换为 `✓ 已复制 / ✓ Copied`，
//      明确告知玩家哪一局的种子已进入系统剪贴板，避免多条记录并列时复制错行。
// 6. 列表项语义化视觉编码：
//    - 玩家夺得第 1 名魁首（`m.won === true`）的对局采用鎏金高亮边框与暖金底纹（`#1 魁首`），未夺冠对局采用沉稳青灰边框（`#2 / #3 / #4`），胜负走势一目了然。
// 7. 数据结构与跨语言展示转换样例（`MatchHistoryRecord` -> UI 行）：
//    - 输入记录：`{ matchId: 'sp_173...', mode: 'solo', seed: 38492011, lineageId: 'jian', finalRealmIndex: 8, rounds: 16, placement: 1, won: true }`
//    - 中文渲染：`[#1 魁首] 剑修 结丹后期 第16轮 · SOLO · 2026/12/17 23:15 | Seed: 38492011 [复制种子]`
//    - 英文渲染：`[#1 WIN] Sword Cultivator Core Late R16 · SOLO · ... | Seed: 38492011 [Copy Seed]`
// 8. 空状态新手引导友好性：
//    - 首次安装尚未完结任何正式对局时（`recentMatches.length === 0`），列表区居中展示温和修仙寄语引导玩家前往秘境历练或论道天梯，避免出现突兀的空表格边框；
//    - 内部滚动区采用 `flex: 1; minHeight: 0; overflowY: auto` 标准弹性盒约束，保证 20 条记录满载时仅在列表框内平滑滚屏，顶栏生涯四维指标卡始终固定可见。

import React, { useState } from 'react';
import { getBundle } from '../../data/i18n';
import { getProfileSync } from '../../data/profile-store';
import type { LineageId, LocaleCode } from '../../shared/types';

export interface MatchHistoryScreenProps {
  locale: LocaleCode;
  onBack: () => void;
}

const LINEAGE_ORDER: LineageId[] = ['jian', 'ti', 'dan', 'mo', 'zhen', 'qi'];

export const MatchHistoryScreen: React.FC<MatchHistoryScreenProps> = ({ locale, onBack }) => {
  const isZh = locale === 'zh-CN';
  const bundle = getBundle(locale);
  // 同步获取当前生涯档案快照（本屏为纯历史复盘只读视图，打开期间无需额外监听高频战斗事件）
  const profile = getProfileSync();
  // 记录刚刚点击过【复制种子】的历史对局 `matchId`，用于驱动对应行按钮切换为 `✓ 已复制` 即时反馈
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // 计算百分比整数胜率（0 场时短路返回 0 防除零 NaN；样例：`totalWins=7, totalMatches=16` -> `44`）
  const winRate =
    profile.stats.totalMatches > 0
      ? Math.round((profile.stats.totalWins / profile.stats.totalMatches) * 100)
      : 0;

  return (
    <div className="xx-menu-screen">
      <div
        className="xx-menu-box"
        style={{
          width: 'min(calc(1120 * var(--u)), 96vw)',
          height: '89vh',
          display: 'flex',
          flexDirection: 'column',
          gap: 14,
        }}
      >
        {/* 顶部标题与天机种子复现机制说明栏 */}
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            borderBottom: '1px solid rgba(201,164,92,0.34)',
            paddingBottom: 10,
          }}
        >
          <div>
            <h2 style={{ margin: 0, color: '#facc15', fontFamily: 'var(--font-serif)' }}>
              📊 {isZh ? '天机仙榜 · 生涯修为与历史种子录' : 'Celestial Leaderboard · Career & Match Seeds'}
            </h2>
            <div style={{ fontSize: 'calc(12.5 * var(--u))', color: 'var(--text-secondary)', marginTop: 2 }}>
              {isZh
                ? '复制任意一局的天机种子（Seed）粘贴至择道备战室，即可 100% 还原相同初始牌堆与奇遇序列'
                : 'Copy any historical Match Seed into the Prep Room to replay the exact deterministic shuffle'}
            </div>
          </div>
          <button className="xx-btn" onClick={onBack}>
            ← {isZh ? '返回主殿' : 'Back'}
          </button>
        </div>

        {/* 顶部四维生涯核心指标卡 */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 10 }}>
          {[
            {
              label: isZh ? '累计历练场次' : 'Total Matches',
              val: `${profile.stats.totalMatches}`,
              color: '#e2e8f0',
            },
            {
              label: isZh ? '问鼎夺魁胜场（胜率）' : 'Total Wins (Win Rate)',
              val: `${profile.stats.totalWins} (${winRate}%)`,
              color: '#facc15',
            },
            {
              label: isZh ? '最快证道轮次' : 'Fastest Victory',
              val: profile.stats.fastestWinRound
                ? isZh
                  ? `第 ${profile.stats.fastestWinRound} 轮`
                  : `Round ${profile.stats.fastestWinRound}`
                : '—',
              color: '#34d399',
            },
            {
              label: isZh ? '累计杀人夺宝截胡' : 'Total Snatch Wins',
              val: `${profile.stats.totalSnatchWins}`,
              color: '#fb7185',
            },
          ].map((item, idx) => (
            <div
              key={idx}
              style={{
                background: 'rgba(16, 62, 76, 0.85)',
                border: '1px solid rgba(201,164,92,0.32)',
                borderRadius: 10,
                padding: '10px 14px',
                textAlign: 'center',
              }}
            >
              <div style={{ fontSize: '0.86em', color: '#94a3b8' }}>{item.label}</div>
              <div style={{ fontSize: '1.45em', fontWeight: 900, color: item.color, marginTop: 4 }}>
                {item.val}
              </div>
            </div>
          ))}
        </div>

        {/* 六大流派夺魁场次横条 */}
        <div className="xx-panel-card">
          <div className="xx-panel-header">
            <span>⚔️ {isZh ? '六脉夺魁功绩' : 'Wins by Cultivation Lineage'}</span>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(6, 1fr)', gap: 8 }}>
            {LINEAGE_ORDER.map((lid) => {
              // 读取该流派生涯累计夺得魁首（第 1 名）的总场次，未夺冠流派置灰以提示冲击【六道全通】成就
              const cnt = profile.stats.winsByLineage[lid] ?? 0;
              return (
                <div
                  key={lid}
                  style={{
                    background: 'rgba(24, 78, 94, 0.72)',
                    borderRadius: 8,
                    padding: '8px 10px',
                    textAlign: 'center',
                  }}
                >
                  <div style={{ fontWeight: 700, color: '#fffbeb' }}>{bundle.lineages[lid]?.name}</div>
                  <div style={{ color: cnt > 0 ? '#facc15' : '#64748b', fontWeight: 800, marginTop: 2 }}>
                    {cnt} {isZh ? '胜' : 'W'}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* 最近 20 局历史记录与种子复制 */}
        <div className="xx-panel-card" style={{ flex: 1, minHeight: 0 }}>
          <div className="xx-panel-header">
            <span>📜 {isZh ? '最近 20 局历练仙录' : 'Recent 20 Matches'}</span>
          </div>
          {profile.recentMatches.length === 0 ? (
            <div style={{ color: '#94a3b8', textAlign: 'center', padding: '32px 0' }}>
              {isZh ? '尚无完结对局记录，快去秘境历练或论道天梯一展身手吧！' : 'No completed matches yet.'}
            </div>
          ) : (
            <div style={{ flex: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 7 }}>
              {profile.recentMatches.map((m) => {
                const lin = bundle.lineages[m.lineageId];
                const realmName = bundle.realms[String(m.finalRealmIndex)]?.name ?? '';
                // 将 UTC 毫秒时间戳格式化为玩家本机时区的易读日期时间字符串
                const dateStr = new Date(m.timestamp).toLocaleString();
                return (
                  <div
                    key={m.matchId}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      flexWrap: 'wrap',
                      gap: 10,
                      padding: '9px 14px',
                      borderRadius: 9,
                      background: m.won ? 'rgba(120, 83, 20, 0.36)' : 'rgba(16, 62, 76, 0.78)',
                      border: `1px solid ${m.won ? '#facc15' : 'rgba(148,163,184,0.24)'}`,
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                      <span
                        className="xx-tag"
                        style={{
                          background: m.won ? 'rgba(250,204,21,0.22)' : 'rgba(51,65,85,0.6)',
                          color: m.won ? '#fef08a' : '#cbd5e1',
                        }}
                      >
                        #{m.placement} {m.won ? (isZh ? '魁首' : 'WIN') : ''}
                      </span>
                      <strong>{lin?.name}</strong>
                      <span style={{ color: '#fde68a' }}>{realmName}</span>
                      <span style={{ color: '#94a3b8', fontSize: '0.88em' }}>
                        {isZh ? `第${m.rounds}轮` : `R${m.rounds}`} · {m.mode.toUpperCase()} · {dateStr}
                      </span>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <code style={{ color: '#7dd3fc', fontSize: '0.88em' }}>Seed: {m.seed}</code>
                      {/* 调用浏览器异步 Clipboard API（`navigator.clipboard?.writeText`）写入 32 位整数种子；非安全上下文缺失该 API 时可选链安全降级不抛错 */}
                      <button
                        className="xx-btn"
                        style={{ padding: '3px 10px', fontSize: '0.82em' }}
                        onClick={() => {
                          void navigator.clipboard?.writeText(String(m.seed));
                          setCopiedId(m.matchId);
                        }}
                      >
                        {copiedId === m.matchId
                          ? isZh
                            ? '✓ 已复制'
                            : '✓ Copied'
                          : isZh
                            ? '复制种子'
                            : 'Copy Seed'}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
