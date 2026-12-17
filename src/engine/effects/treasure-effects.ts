// 常驻资源法宝与破境仙丹行动阶段主动激发插件（src/engine/effects/treasure-effects.ts）。
// 职责：管理所有 activeTiming === 'action' 的法宝主动爆发技能。
// 生命周期说明：激发后究竟退入个人弃牌堆（cycle）还是永久移入全局放逐堆（once）由 registry.ts 按配表统一收口处理。
// 仙丹双模态设计：三大破境仙丹在对应大境瓶颈处作为冲关材料抵草减灵；若玩家已跨过该大境才摸到，则允许在此作为一次性激发道具直接白升 1 小阶。

import { drawCardsForPlayer, promoteFreeSmallRealm } from '../core/state-utils';
import { registerTreasureEffects } from './registry';

let registered = false;

/**
 * 幂等挂载全部行动阶段可激发的资源法宝与仙丹效果：
 * - 循环法宝：聚灵蒲团(+2灵)、神行纸鹤(抽2牌)、乾坤聚宝盆(+2石)、凌虚飞舟(+3灵)、山河社稷图(抽2牌+1石)；
 * - 一次性至宝：九窍蕴灵玉(冲关-4灵 或 +1草)、万年灵药匣(+1草+2灵)；
 * - 已过瓶颈期仙丹：筑基灵丹（已筑基单吃白升1小阶）、九转结金丹（已结丹单吃白升1小阶）。
 */
export function installTreasureActiveEffects(): void {
  if (registered) return;
  registered = true;

  registerTreasureEffects({
    in_putuan: ({ player }) => {
      player.qi += 2;
    },
    in_zhihe: ({ player, rng, events }) => {
      drawCardsForPlayer(player, 2, rng, events);
    },
    out_jubaopen: ({ player }) => {
      player.stones += 2;
    },
    out_jiuqiao: ({ player, mode }) => {
      if (mode === 'herb') {
        player.herbs += 1;
      } else {
        player.turnFlags.jiuqiaoQiDiscount += 4;
      }
    },
    out_feizhou: ({ player }) => {
      player.qi += 3;
    },
    out_xukong: ({ player, rng, events }) => {
      // 虚空挪移令主动放逐：补满 1 枚宗门遁令（已有遁令则改为 +1 灵石）并过 1 张牌
      if (player.escapeTokens < 1) {
        player.escapeTokens = 1;
      } else {
        player.stones += 1;
      }
      drawCardsForPlayer(player, 1, rng, events);
    },
    auc_lingyaoxia: ({ player }) => {
      player.herbs += 1;
      player.qi += 2;
    },
    auc_shanhetu: ({ player, rng, events }) => {
      drawCardsForPlayer(player, 2, rng, events);
      player.stones += 1;
    },
    auc_zhujidan: ({ player, events }) => {
      // 玩家在已跨入筑基期（realmIndex >= 3）后单独服用，直接免费晋升 1 个非瓶颈小阶
      if (player.realmIndex >= 3) {
        promoteFreeSmallRealm(player, events);
      }
    },
    auc_jiedandan: ({ player, events }) => {
      // 玩家在已跨入结丹期（realmIndex >= 6）后单独服用，直接免费晋升 1 个非瓶颈小阶
      if (player.realmIndex >= 6) {
        promoteFreeSmallRealm(player, events);
      }
    },
  });
}
