// 基础起始牌、六大流派本命卡与内圈宗门法术效果插件（src/engine/effects/starter-sect-effects.ts）。
// 职责：管理 data/core/cards/starter.json 与 inner.json 中全部法术牌的原子结算逻辑。
// 顺序敏感博弈说明：
// - 剑修《养剑术》(sig_jian)：必须在本回合尚未斩妖或主动 PVP 前打出才能多拿 +1 灵力；
// - 器修《淬器火种》(sig_qi)：先从手牌装备常驻法宝再打此卡才能多拿 +1 法力；
// - 阵符修《卜算天机》(sig_zhen)：先抽 1 张牌看到新牌面后，再压入 DISCARD_HAND 选择弃置哪张。

import { drawCardsForPlayer } from '../core/state-utils';
import {
  pushBanishChoiceIfAvailable,
  pushPendingChoice,
  registerSpellEffects,
} from './registry';

let registered = false;

/** 幂等挂载起始包与内圈宗门包法术效果 */
export function installStarterAndSectEffects(): void {
  if (registered) return;
  registered = true;

  registerSpellEffects({
    // --- 基础牌（isBasic=true，无顺序依赖，支持 UI「一键打基础牌」自动连打） ---
    starter_tuna: ({ player }) => {
      player.qi += 1;
    },
    starter_yuqi: ({ player }) => {
      player.mana += 1;
    },

    // --- 六大修仙流派专属开局本命卡（每名玩家初始 10 张牌库中唯一 1 张核心引擎牌） ---
    sig_jian: ({ player }) => {
      player.mana += 1;
      if (!player.turnFlags.hasSlainOrAttacked) {
        player.qi += 1;
      }
    },
    sig_ti: ({ player }) => {
      // 金刚血气：无条件双产 +1 灵力与 +1 法力，兼顾前期买牌与外圈肉搏抗压
      player.qi += 1;
      player.mana += 1;
    },
    sig_dan: ({ player }) => {
      // 催灵手：持有至少 1 株底仓灵草时产出翻倍（+2 灵力）
      player.qi += player.herbs >= 1 ? 2 : 1;
    },
    sig_mo: ({ player }) => {
      // 噬魂魔功：起步即产 +2 法力，支撑第 2 回合出山直斩大荒妖兽或压制邻格
      player.mana += 2;
    },
    sig_zhen: ({ state, player, rng, events }) => {
      // 卜算天机（v0.3.8 平衡调优）：稳定提供 +2 灵力并抽 1 弃 1 滤牌，对齐其余五脉本命功法的起手 2 点资源基准
      player.qi += 2;
      drawCardsForPlayer(player, 1, rng, events);
      if (player.hand.length > 0) {
        pushPendingChoice(state, { kind: 'DISCARD_HAND', playerId: player.id, count: 1 });
      }
    },
    sig_qi: ({ player }) => {
      player.qi += 1;
      if (player.treasures.length > 0) {
        player.mana += 1;
      }
    },

    // --- 内圈宗门过渡法术包（平稳提供前期灵法基底与凝神洗髓精简能力） ---
    in_yinqi: ({ player }) => {
      player.qi += 2;
    },
    in_xisui: ({ state, player }) => {
      // 凝神洗髓术：前期核心删牌卡，允许跨手牌或个人弃牌堆永久放逐至多 1 张废牌
      player.qi += 1;
      pushBanishChoiceIfAvailable(state, player, 1, false, true, true);
    },
    in_jianzhi: ({ player }) => {
      player.mana += 2;
    },
    in_zhoutian: ({ player, rng, events }) => {
      player.qi += 2;
      drawCardsForPlayer(player, 1, rng, events);
    },
    in_jinchan: ({ player }) => {
      // 金蝉护身符：提供 +2 灵力并补满 1 枚宗门遁令；若玩家当前已持有 1 枚遁令则转化为 +1 永久灵石防溢出浪费
      player.qi += 2;
      if (player.escapeTokens < 1) {
        player.escapeTokens = 1;
      } else {
        player.stones += 1;
      }
    },
    in_fenglu: ({ player }) => {
      player.qi += 1;
      player.stones += 1;
    },
    in_ziqi: ({ player, inInner }) => {
      // 紫气东来诀：在内圈宗门打出额外 +1 灵石，即便重伤退回宗门亦可借此快速攒回买命钱
      player.qi += 3;
      if (inInner) {
        player.stones += 1;
      }
    },
  });
}
