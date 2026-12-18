// 局内 ESC 暂停控制中枢弹窗（src/ui/modals/PauseMenuModal.tsx，L6 界面层）。
// 职责与防误触契约：
// 1. 在牌桌任意时刻按下 ESC 键或点击顶部【☰ 暂停】按钮唤出，提供【继续论道】【系统设置】【仙门律典】【重新开局】【保存并返回太虚主殿】【退出游戏至桌面】六大标准桌面游戏动作；
// 2. 联机/天梯对局隐藏【重新开局】按钮，且点击【离开对局】或【退出桌面】时要求二次确认，防止激烈博弈中误触掉星。
//
// 单机与联机双态菜单行为差异详解：
// 1. 单机秘境历练与试炼残局（`isOnlineMatch === false`）：
//    - 由于 `LocalTransport` 在每一步 `applyAction` 结算后均已自动将完整状态与 Mulberry32 当前随机种子进度写入本地磁盘及 Steam Cloud，
//      因此点击【🏛️ 保存进度并返回太虚主殿】无需冗余弹窗拦截即可秒退回主殿，且主殿右上角立即浮现【📜 继续未完道途】按钮供随时无损续玩；
//    - 开放【🔄 同配置重新开局】按钮（带红色二次确认框防手滑清掉好局），点击后沿用上一次择道备战室选定的流派、人数与难度重新生成新种子秒开新局；
// 2. 万界仙盟与论道天梯联机局（`isOnlineMatch === true`）：
//    - 联机对局时钟仍在推进（开启了 75s/15s 防烧绳保护），本暂停菜单仅覆盖本机视图而不冻结远端对手思考；
//    - 自动隐藏【重新开局】按钮，且点击【退出房间返回太虚主殿】会先展开醒目赤红确认框警告“中途离开将放弃当前联机席位”，最大限度保护联机竞技体验；
// 3. 天机种子分享（Match Seed Copy）：
//    - 顶部展示本局 32 位无符号确定性随机种子（`matchSeed`），调用浏览器标准 `navigator.clipboard.writeText` 一键复制，方便玩家将神仙奇遇局分享给好友复现。
// 4. 二次确认状态机（`confirmAction: 'restart' | 'exit' | 'quit' | null`）防误触细节：
//    - 默认 `confirmAction = null` 保持面板清爽，仅当玩家点击不可逆高危按钮（重开单机新局 / 中途退出联机房间 / 关闭客户端退回桌面）时，
//      才在面板底部原地展开赤红警示框，明确说明当前存档保护状态或联机弃席后果；
//    - 点击外层半透明遮罩或按下键盘 `[ESC]` 键等价于点击首行金色主按钮【▶ 继续论道 (ESC)】，实现零阻力秒回牌局；
//    - 从本暂停菜单点击【⚙️ 系统设置】或【📖 查阅《仙门律典》】时，父组件自动收起暂停框并平滑切入对应全局模态框，杜绝多层遮罩叠黑。
// 5. 六项菜单动作可见性与四字等宽对齐规范（v0.3.7 极简视觉升级）：
//    - 遵循用户极简对齐要求，所有中文菜单项统一收敛为工整四字短语，并采用左侧固定 `22u` 图标槽 + 右侧等宽文字排版（消除长短参差不齐感）：
//      • 【▶ 继续游戏】(`Resume`)  : 全模式可见，置顶鎏金主按钮，一击恢复牌桌操作；
//      • 【⚙️ 系统设置】(`Settings`): 全模式可见，局内随时调整窗口/全屏、100%~130% 字号、三轨音量、震屏、中英双语与 AI 加速；
//      • 【📖 游戏规则】(`Rulebook`): 全模式可见，零中断翻阅《仙门律典》六卷权威规则与快捷键表；
//      • 【🔄 重新开局】(`Restart`) : 仅单机秘境与试炼关卡（`canRestartSolo === true`）可见，联机与天梯模式物理隐藏防误操作；
//      • 【🏛️ 返回主殿】(`Main Hub`): 单机模式利用已自动落盘的双轨快照秒退回主殿；联机模式自动切为需二次确认的“退出房间”；
//      • 【🚪 退出游戏】(`Quit`)    : 全模式带二次确认保护，确认后调用 `requestQuitApplication()` 安全关闭桌面宿主进程。
// 6. 顶层全局模态 ESC 优先级协同：
//    - 当玩家从本菜单点开【系统设置】或【游戏规则】后，`App.tsx` 捕获阶段优先拦截 `Escape` 关闭顶层设置/规则窗，不会误把底层牌桌暂停状态反向弹开。
// 7. 视觉宽度与无模糊渲染保障：
//    - 菜单主体宽度锁定 `min(calc(400 * var(--u)), 90vw)` 紧凑居中，遮罩层严格禁用高开销 `backdrop-filter: blur()`，4K 分辨率下呼出与收起均为零掉帧瞬时响应；
//    - 每次切换 `confirmAction` 二次确认态时原位展开内联提示框，不弹嵌套浏览器 `window.confirm` 原生阻塞窗，保持全屏仙侠视觉统一。

import React, { useState } from 'react';
import type { LocaleCode } from '../../shared/types';
import { requestQuitApplication } from '../state/display-prefs';

export interface PauseMenuModalProps {
  locale: LocaleCode;
  matchSeed?: number;
  canRestartSolo: boolean;
  isOnlineMatch: boolean;
  onResume: () => void;
  onOpenSettings: () => void;
  onOpenRulebook: () => void;
  onRestartSolo?: () => void;
  onExitToHub: () => void;
}

export const PauseMenuModal: React.FC<PauseMenuModalProps> = ({
  locale,
  matchSeed,
  canRestartSolo,
  isOnlineMatch,
  onResume,
  onOpenSettings,
  onOpenRulebook,
  onRestartSolo,
  onExitToHub,
}) => {
  const isZh = locale === 'zh-CN';
  // 不可逆操作二次防呆锁：`restart`（放弃本局重开单机）、`exit`（中途退出联机房间）、`quit`（关闭客户端回桌面）
  const [confirmAction, setConfirmAction] = useState<'restart' | 'exit' | 'quit' | null>(null);
  // 当前局 32 位确定性随机种子复制成功反馈标记
  const [seedCopied, setSeedCopied] = useState(false);

  // 一键复制当前牌局随机种子到系统剪贴板（调用浏览器 `navigator.clipboard?.writeText`，便于分享奇遇神局或复现测试）
  const handleCopySeed = (): void => {
    if (matchSeed === undefined || typeof navigator === 'undefined') return;
    void navigator.clipboard?.writeText(String(matchSeed));
    setSeedCopied(true);
  };

  return (
    <div className="xx-modal-backdrop" style={{ zIndex: 105 }} onClick={onResume}>
      <div
        className="xx-modal-scroll"
        style={{ width: 'min(calc(460 * var(--u)), 92vw)', textAlign: 'center' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div>
          <h2 style={{ margin: 0, color: '#facc15', fontFamily: 'var(--font-serif)' }}>
            ⏸️ {isZh ? '暂歇调息 · 牌局暂停' : 'Match Paused'}
          </h2>
          {matchSeed !== undefined && (
            <div
              style={{
                marginTop: 6,
                fontSize: 'calc(12.5 * var(--u))',
                color: 'var(--text-secondary)',
                display: 'flex',
                justifyContent: 'center',
                alignItems: 'center',
                gap: 8,
              }}
            >
              <span>
                {isZh ? '天机种子 Seed:' : 'Match Seed:'} <strong>{matchSeed}</strong>
              </span>
              <button
                className="xx-btn"
                style={{ padding: '2px 8px', fontSize: 'calc(11.5 * var(--u))' }}
                onClick={handleCopySeed}
              >
                {seedCopied ? (isZh ? '已复制' : 'Copied') : isZh ? '复制种子' : 'Copy'}
              </button>
            </div>
          )}
        </div>

        {/* 暂停控制主动作栈：统一精简为工整对齐的 4 字短词（固定图标列宽 + 等宽文字居中列，视觉首尾严丝合缝对齐） */}
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: 9,
          }}
        >
          {(
            [
              {
                key: 'resume',
                icon: '▶',
                zh: '继续游戏',
                en: 'Resume',
                cls: 'xx-btn xx-btn-gold',
                show: true,
                onClick: onResume,
              },
              {
                key: 'settings',
                icon: '⚙️',
                zh: '系统设置',
                en: 'Settings',
                cls: 'xx-btn',
                show: true,
                onClick: onOpenSettings,
              },
              {
                key: 'rulebook',
                icon: '📖',
                zh: '游戏规则',
                en: 'Rulebook',
                cls: 'xx-btn',
                show: true,
                onClick: onOpenRulebook,
              },
              {
                key: 'restart',
                icon: '🔄',
                zh: '重新开局',
                en: 'Restart',
                cls: 'xx-btn',
                show: Boolean(canRestartSolo && onRestartSolo),
                onClick: () => setConfirmAction('restart'),
              },
              {
                key: 'hub',
                icon: '🏛️',
                zh: '返回主殿',
                en: 'Main Hub',
                cls: 'xx-btn',
                show: true,
                onClick: () => (isOnlineMatch ? setConfirmAction('exit') : onExitToHub()),
              },
              {
                key: 'quit',
                icon: '🚪',
                zh: '退出游戏',
                en: 'Quit',
                cls: 'xx-btn xx-btn-danger',
                show: true,
                onClick: () => setConfirmAction('quit'),
              },
            ] as const
          )
            .filter((item) => item.show)
            .map((item) => (
              <button
                key={item.key}
                className={item.cls}
                style={{
                  width: 'calc(248 * var(--u))',
                  padding: '10px 18px',
                  display: 'grid',
                  gridTemplateColumns: 'calc(28 * var(--u)) 1fr calc(28 * var(--u))',
                  alignItems: 'center',
                }}
                onClick={item.onClick}
              >
                <span style={{ textAlign: 'center' }}>{item.icon}</span>
                <span style={{ textAlign: 'center', letterSpacing: isZh ? '2px' : '0.5px', fontWeight: 700 }}>
                  {isZh ? item.zh : item.en}
                </span>
                <span />
              </button>
            ))}
        </div>

        {/* 关键不可逆动作二次确认区 */}
        {confirmAction && (
          <div
            style={{
              background: 'rgba(69, 10, 10, 0.72)',
              border: '1px solid #fb7185',
              borderRadius: 9,
              padding: '10px 12px',
              display: 'flex',
              flexDirection: 'column',
              gap: 8,
            }}
          >
            <div style={{ fontSize: 'calc(13 * var(--u))', color: '#ffe4e6' }}>
              {confirmAction === 'restart'
                ? isZh
                  ? '确认放弃当前单机进度并立即重开新局？'
                  : 'Abandon current solo progress and restart?'
                : confirmAction === 'exit'
                  ? isZh
                    ? '联机对局中途离开将无法恢复席位，确认退出？'
                    : 'Leaving an online match forfeits your seat. Confirm?'
                  : isZh
                    ? '单机进度已自动存盘，确认关闭客户端退回桌面？'
                    : 'Solo progress is auto-saved. Quit to Desktop?'}
            </div>
            <div style={{ display: 'flex', justifyContent: 'center', gap: 10 }}>
              <button className="xx-btn" onClick={() => setConfirmAction(null)}>
                {isZh ? '再想想' : 'Cancel'}
              </button>
              <button
                className="xx-btn xx-btn-danger"
                onClick={() => {
                  if (confirmAction === 'restart') {
                    onRestartSolo?.();
                  } else if (confirmAction === 'exit') {
                    onExitToHub();
                  } else {
                    void requestQuitApplication();
                  }
                }}
              >
                {isZh ? '确认执行' : 'Confirm'}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
