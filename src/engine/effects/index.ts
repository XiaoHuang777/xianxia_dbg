// 卡牌、法宝与奇遇效果插件统一装配入口（src/engine/effects/index.ts）。
// 职责：在引擎启动首次加载时幂等挂载所有内置卡包（起始包、宗门包、大荒包、万宝拍卖包与法宝主动包），
// 并向 engine/core 与 engine/rules 暴露干净的效果执行接口。
// 后续扩展新 DLC 卡包时，只需在此引入新插件的 installDlcXEffects() 一行即可完成装配！

import { applyEncounterOption, triggerEncounterAtNode } from './encounter-effects';
import {
  activateRegisteredTreasure,
  executeRegisteredSpellEffect,
  pushBanishChoiceIfAvailable,
  pushPendingChoice,
  registerSpellEffects,
  registerTreasureEffects,
} from './registry';
import { installStarterAndSectEffects } from './starter-sect-effects';
import { installTreasureActiveEffects } from './treasure-effects';
import {
  installWildAndAuctionEffects,
  resolveClaimOuterCard,
  resolveOuterTeleport,
} from './wild-auction-effects';

// 模块加载瞬间自动幂等注册全部基础卡包处理器（包含起始基础牌、六大本命卡、宗门法术、大荒法术、坊市秘术与常驻法宝主动技能）。
// 幂等保证：各 install* 函数内部均维护布尔门闩，单测热重载或多入口重复导入本模块时不会重复覆写 Map 或产生副作用。
installStarterAndSectEffects();
installWildAndAuctionEffects();
installTreasureActiveEffects();

// 统一重导出插件注册器与效果执行函数，使 engine/core 与 engine/rules 仅依赖本门面而不耦合具体分包文件名
export {
  activateRegisteredTreasure as activateActionTreasure,
  applyEncounterOption,
  executeRegisteredSpellEffect as executeSpellCardEffect,
  pushBanishChoiceIfAvailable,
  pushPendingChoice,
  registerSpellEffects,
  registerTreasureEffects,
  resolveClaimOuterCard,
  resolveOuterTeleport,
  triggerEncounterAtNode,
};
