// 房主掉线顺位自动迁移模块（Host Migration，对应产品需求规则 9 边界场景）。
// 核心职责：
// 1. 当房主在联机中途意外断线时，全体存活客机按确定性席位顺位（最小 seatIndex）一致推选出同一位新房主；
// 2. 新房主解封最近一次同步收到的 MigrationCheckpoint 快照，将原房主席位标记为 AI 托管代打，无缝恢复权威房间。

import { deserializeState, serializeState } from '../engine';
import type { MigrationCheckpoint, RoomSeatInfo } from '../shared/transport';
import type { FullGameState } from '../shared/types';

/**
 * 将权威状态编码为不透明 Base64 检查点字符串（兼容 Node Buffer 与浏览器 TextEncoder/btoa）。
 * 示例：FullGameState JSON -> UTF-8 Base64 载荷，普通客机仅原样缓存不解析内部暗牌。
 */
export function encodeCheckpointState(state: FullGameState): string {
  const json = serializeState(state);
  // 跨运行时 UTF-8 Base64 编码：Node/Vitest 环境优先走原生 C++ Buffer.from 零循环编码；
  // 浏览器渲染进程无全局 Buffer，需先经 TextEncoder 转为 UTF-8 字节流再拼串调原生 btoa（直接对含中文字符串调 btoa 会抛 InvalidCharacterError）。
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(json, 'utf8').toString('base64');
  }
  const bytes = new TextEncoder().encode(json);
  let binary = '';
  for (const b of bytes) {
    binary += String.fromCharCode(b);
  }
  return btoa(binary);
}

/** 从检查点不透明载荷中还原完整权威状态（仅在新房主接管权威房间瞬间调用） */
export function decodeCheckpointState(encoded: string): FullGameState {
  let json: string;
  // 跨运行时 UTF-8 Base64 编码：Node/Vitest 环境优先走原生 C++ Buffer.from 零循环编码；
  // 浏览器渲染进程无全局 Buffer，需先经 TextEncoder 转为 UTF-8 字节流再拼串调原生 btoa（直接对含中文字符串调 btoa 会抛 InvalidCharacterError）。
  if (typeof Buffer !== 'undefined') {
    json = Buffer.from(encoded, 'base64').toString('utf8');
  } else {
    const binary = atob(encoded);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    json = new TextDecoder().decode(bytes);
  }
  return deserializeState(json);
}

/**
 * 按席位顺位（seatIndex 升序）从当前仍在线的真人客机中推选下一任房主。
 * 确定性保证：由于所有客机持有的最新检查点 seats 列表一致，各端独立计算出的新房主 ID 必然 100% 相同。
 */
export function electNextHostPlayerId(
  seats: readonly RoomSeatInfo[],
  previousHostId: string,
): string | null {
  // 过滤掉 AI 傀儡（isBot=true）、已断线席位（connected=false）以及刚刚掉线的前房主本人，
  // 再按开局固定的 seatIndex (0..3) 升序取首项；若房间内已无任何在线真人则返回 null。
  const candidates = seats
    .filter((s) => !s.isBot && s.connected && s.playerId !== previousHostId)
    .sort((a, b) => a.seatIndex - b.seatIndex);
  return candidates.length > 0 ? candidates[0].playerId : null;
}

/**
 * 基于最新检查点构建迁移后的席位列表与完整状态：
 * 自动将掉线的原房主席位转为 connected=false, aiTakeover=true，使其回合由新房主 AI 无缝接管代打。
 */
export function restoreFromMigrationCheckpoint(
  checkpoint: MigrationCheckpoint,
  previousHostId: string,
): {
  restoredState: FullGameState;
  updatedSeats: RoomSeatInfo[];
  newHostId: string;
} {
  const newHostId = electNextHostPlayerId(checkpoint.seats, previousHostId);
  if (!newHostId) {
    throw new Error('房主迁移失败：房间内已无其他在线真人客机可接管');
  }

  const restoredState = decodeCheckpointState(checkpoint.encodedState);
  const updatedSeats: RoomSeatInfo[] = checkpoint.seats.map((seat) => {
    if (seat.playerId === previousHostId) {
      return {
        ...seat,
        connected: false,
        aiTakeover: true,
      };
    }
    return { ...seat };
  });

  return {
    restoredState,
    updatedSeats,
    newHostId,
  };
}
