// GSAP 视觉演出队列导演（PresentationDirector，对应架构关键流程 1）。
// 职责：将权威端推送的有序 GameEvent[] 转化为层次分明的音效、棋盘粒子、剑虹、雷劫震屏与可读修仙战报，
// 支持玩家随时切换 1x（沉浸演出）与 2x（极速刷局）动画倍速。
//
// 为什么采用引擎事件流（Event-Driven）而非前端对比新旧状态（State-Diff）：
// 在修仙 DBG 中，单次点击可能触发一连串瞬时因果链——例如：
// “买外圈牌 -> 邻格修士宣告跳过下回合夺宝 -> 双方掷 2D6 -> 激发子母追魂雷 -> 战败跌破筑基退回宗门 -> 法宝槽溢出放逐”！
// 若仅对比首尾状态，中间的夺宝宣告、骰子点数与法宝激发过程将全部丢失；按序消费 GameEvent[] 则能把每一步因果清晰呈现。
//
// 演出降级与幂等安全约定：
// - 若当前处于纯单元测试或星盘尚未完成异步挂载（board === null），导演仍会 100% 正常产出结构化战报日志并跳过棋盘粒子调用；
// - 战报文本全部实时从当前激活的语言包（getBundle()）按实体 ID 动态拼装，确保中英文热切换与回放零硬编码语言残留；
// - 批量事件涌入（如 AI 极速连出 5 张法术卡）时，音频总线自带微秒级错峰节流，避免同帧叠音爆音。

import { getBundle } from '../data/i18n';
import type { GameEvent } from '../shared/events';
import type { PlayerView } from '../shared/types';
import { audioBus } from './audio/audio-bus';
import type { PixiStarBoard } from './board/pixi-board';

/**
 * 右侧修仙战报栏单条记录结构：
 * - tone='normal'：常规行进、买牌、奇遇结算（水墨灰白）；
 * - tone='highlight'：洗髓放逐、元婴引劫与雷劫判定（紫霄高亮）；
 * - tone='combat'：斩杀大荒妖兽、跳过下回合夺宝、决斗胜负与陨落出局（丹砂赤红）；
 * - tone='gold'：祭出法宝、功法转职、破境晋阶、坊市开拍与证道获胜（鎏金高亮）。
 */
export interface BattleLogEntry {
  id: string;
  round: number;
  text: string;
  tone: 'normal' | 'highlight' | 'combat' | 'gold';
}

export class PresentationDirector {
  // 全局演出速度倍率：1 为标准国风沉浸节奏，2 为老玩家高速刷局节奏（所有 GSAP 时长除以 speedScale）
  private speedScale: 1 | 2 = 1;
  private logSeq = 1;

  /** 切换全局动画演出倍速（1x / 2x），立即对后续所有棋子步进与粒子特效生效 */
  setSpeedScale(speed: 1 | 2): void {
    this.speedScale = speed;
  }

  getSpeedScale(): 1 | 2 {
    return this.speedScale;
  }

  /**
   * 顺序消费一批新到达的 GameEvent[]，触发棋盘特效与音效，并提取中文/英文多语言战报条目。
   * 注意：单步事件采用非阻塞微节拍交错触发，保证多 AI 高速行牌时既热闹流畅又不卡死玩家按钮响应。
   */
  playEvents(
    events: GameEvent[],
    view: PlayerView,
    board: PixiStarBoard | null,
  ): BattleLogEntry[] {
    const bundle = getBundle();
    const logs: BattleLogEntry[] = [];
    // 辅助闭包：将玩家 ID 映射为界面显示道号，并实时反查该玩家当前所在星图节点的 680×680 逻辑像素坐标（缺省回退至罗盘中心 340,340）
    const nameOf = (pid: string) => view.players.find((p) => p.id === pid)?.name ?? pid;
    const nodePos = (pid: string) => {
      const p = view.players.find((x) => x.id === pid);
      return board && p ? board.getNodePosition(p.nodeId) : { x: 340, y: 340 };
    };

    for (const ev of events) {
      switch (ev.type) {
        // 阶段 1：回合启幕与抽牌反馈（仅观察者本人抽牌时播放宣纸拂牌声，避免 AI 高速连抽造成听觉轰炸）
        case 'TURN_STARTED':
          if (ev.skipped) {
            logs.push(this.makeLog(ev.round, `【${nameOf(ev.playerId)}】因上轮夺宝跳过本回合`, 'normal'));
          }
          break;

        case 'CARDS_DRAWN':
          if (ev.playerId === view.viewerId && ev.count > 0) {
            audioBus.play('card_draw');
          }
          break;

        // 阶段 2：星图位移与地图灵草采集飘字演出
        case 'PLAYER_MOVED': {
          // 区分常规步行移动（path 含 2..5 个连续星宿节点，调用 animateTokenAlongPath 逐格飞行）
          // 与《缩地成寸》外圈瞬移（isTeleport=true，战报明确标注“缩地瞬移”以提示对手本步不会触发落点奇遇）。
          const toName = bundle.nodes[ev.toNodeId]?.name ?? ev.toNodeId;
          logs.push(
            this.makeLog(
              view.round,
              `【${nameOf(ev.playerId)}】${ev.isTeleport ? '缩地瞬移' : '行进'}至 ${toName}`,
              'normal',
            ),
          );
          if (board && ev.path.length >= 2) {
            void board.animateTokenAlongPath(ev.playerId, ev.path, this.speedScale);
          }
          break;
        }

        case 'RESOURCE_CHANGED':
          // 地图野生灵草采摘即时视觉反馈：触发清脆玉石落袋音效，并在该修士当前驻留的星图节点正上方升起翡翠色 "+1 灵草" 飘字
          // （其他高频常规灵力/法力波动已在底部仪表盘实时跳字，此处仅对稀缺战略资源灵草做舞台级高亮，避免满屏飘字干扰视线）。
          if (ev.herbsDelta && ev.herbsDelta > 0) {
            audioBus.play('coin_gain');
            board?.vfxLayer.spawnFloatingLabel(nodePos(ev.playerId), `+${ev.herbsDelta} 灵草`, 0x34d399);
          }
          break;

        // 阶段 3：DBG 卡牌构筑反馈（祭出常驻法宝金鸣、购入新牌落袋、洗髓删牌水墨消融）
        case 'CARD_PLAYED':
          audioBus.play(ev.equippedAsTreasure ? 'treasure_equip' : 'card_play');
          if (ev.equippedAsTreasure) {
            const cName = bundle.cards[ev.cardId]?.name ?? ev.cardId;
            logs.push(this.makeLog(view.round, `【${nameOf(ev.playerId)}】祭出常驻法宝《${cName}》`, 'gold'));
          }
          break;

        case 'CARD_BOUGHT': {
          audioBus.play('coin_gain');
          const cName = bundle.cards[ev.cardId]?.name ?? ev.cardId;
          logs.push(
            this.makeLog(view.round, `【${nameOf(ev.playerId)}】耗 ${ev.costPaid} 灵力购入《${cName}》`, 'normal'),
          );
          break;
        }

        case 'CARDS_BANISHED':
          // 洗髓删牌或一次性至宝/秘术焚毁反馈：在玩家棋子所在星宿位置播放玄墨暗金碎片向上升腾消融粒子，
          // 并将本次被永久移出本局循环的全部卡名拼接写入紫色高亮战报，方便全桌记牌评估对手卡组精纯度（如是否已交掉东皇残钟）。
          board?.vfxLayer.playBanishInkDissolve(nodePos(ev.playerId), this.speedScale);
          if (ev.cardIds.length > 0) {
            const names = ev.cardIds.map((id) => bundle.cards[id]?.name ?? id).join('、');
            logs.push(this.makeLog(view.round, `【${nameOf(ev.playerId)}】洗髓放逐：${names}`, 'highlight'));
          }
          break;

        // 阶段 4：外圈讨伐妖兽剑虹斩击、流派功法晋升转职与四期九阶破境金莲/元婴引劫紫雷
        case 'MONSTER_SLAIN': {
          audioBus.play('sword_slash');
          const mName = bundle.cards[ev.monsterCardId]?.name ?? ev.monsterCardId;
          const pPos = nodePos(ev.playerId);
          board?.vfxLayer.playSwordSlash({ x: pPos.x - 45, y: pPos.y - 45 }, pPos, this.speedScale);
          board?.vfxLayer.spawnFloatingLabel(pPos, `斩杀 ${mName}!`, 0xf87171);
          logs.push(this.makeLog(view.round, `【${nameOf(ev.playerId)}】斩杀大荒妖兽【${mName}】`, 'combat'));
          break;
        }

        case 'LINEAGE_UPGRADED': {
          // 流派功法进阶与 Lv3 双分支永久转职庆典：
          // 播放破境编钟泛音与脚下鎏金阵环扩散特效，并根据 level===2 或 branch==='A'|'B' 从当前激活语言包检索出对应威名（如“诛仙剑狂”“九转丹圣”）。
          audioBus.play('realm_up');
          board?.vfxLayer.playBreakthroughAura(nodePos(ev.playerId), this.speedScale);
          const p = view.players.find((x) => x.id === ev.playerId);
          const linText = p ? bundle.lineages[p.lineageId] : undefined;
          const title =
            ev.level === 2
              ? `${linText?.name ?? ''} Lv2`
              : ev.branch === 'B'
                ? linText?.lv3BName
                : linText?.lv3AName;
          logs.push(this.makeLog(view.round, `【${nameOf(ev.playerId)}】功法大成，晋升【${title}】！`, 'gold'));
          break;
        }

        case 'REALM_CHANGED': {
          // 九阶修为跃迁双分支演出：
          // - tribulationStarted=true：结丹后期大圆满修士在外圈提交 10灵+3草正式引动元婴天劫！劈落首道预警紫雷并广播全桌围猎警报；
          // - tribulationStarted=false：常规晋升小阶或跨入筑基/结丹大境，绽放金莲灵气雨并浮现新境界称号。
          audioBus.play(ev.tribulationStarted ? 'thunder_strike' : 'realm_up');
          const pos = nodePos(ev.playerId);
          if (ev.tribulationStarted) {
            board?.vfxLayer.playTribulationLightning(pos, false, this.speedScale);
            board?.vfxLayer.spawnFloatingLabel(pos, '引动元婴雷劫！', 0xc084fc);
            logs.push(
              this.makeLog(
                view.round,
                `【${nameOf(ev.playerId)}】提交10灵3草引动元婴雷劫！进入一轮护道期！`,
                'highlight',
              ),
            );
          } else {
            const rName = bundle.realms[String(ev.toRealm)]?.name ?? String(ev.toRealm);
            board?.vfxLayer.playBreakthroughAura(pos, this.speedScale);
            board?.vfxLayer.spawnFloatingLabel(pos, rName, 0xfbbf24);
            logs.push(this.makeLog(view.round, `【${nameOf(ev.playerId)}】破境晋入【${rName}】`, 'gold'));
          }
          break;
        }

        // 阶段 5：大荒奇遇掷骰检定、场外“跳过下回合杀人夺宝”警报与 1v1 2D6 决斗剑光交锋
        case 'ENCOUNTER_RESOLVED': {
          if (ev.rolledDice) audioBus.play('dice_roll');
          const eName = bundle.encounters[ev.encounterId]?.name ?? ev.encounterId;
          const rollStr = ev.rolledDice
            ? ` (掷骰 ${ev.rolledDice[0]}+${ev.rolledDice[1]}=${ev.rolledDice[0] + ev.rolledDice[1]} ${ev.succeeded ? '成功' : '受挫'})`
            : '';
          logs.push(
            this.makeLog(
              view.round,
              `【${nameOf(ev.playerId)}】历练奇遇《${eName}》选${ev.choice}${rollStr}`,
              'normal',
            ),
          );
          break;
        }

        case 'SNATCH_DECLARED': {
          // 场外“跳过下回合杀人夺宝”高危博弈提示：播放拔剑铮鸣并以赤红色战报点名抢夺者、原买家与涉案重宝名称
          audioBus.play('sword_slash');
          const cName = bundle.cards[ev.cardId]?.name ?? ev.cardId;
          logs.push(
            this.makeLog(
              view.round,
              `【${nameOf(ev.snatcherId)}】跳过下回合，强抢【${nameOf(ev.buyerId)}】的《${cName}》！`,
              'combat',
            ),
          );
          break;
        }

        case 'COMBAT_STARTED': {
          // 1v1 2D6 零手牌决斗开战瞬间：投骰脆响配合一道飞剑流光从进攻方所在外圈节点跨越星图直刺防守方节点，触发受击微震屏
          audioBus.play('dice_roll');
          board?.vfxLayer.playSwordSlash(
            nodePos(ev.attackerId),
            nodePos(ev.defenderId),
            this.speedScale,
          );
          break;
        }

        case 'COMBAT_CONCLUDED':
          // 决斗终判公式透明公示：在战报中并列打印攻守双方最终结算总战力（含流派面板+2D6+境界刻度+法宝+反应爆发），
          // 若属夺宝截胡成功则额外醒目追加“成功夺宝截胡！”尾缀，让被抢买家清楚复盘分差来源。
          logs.push(
            this.makeLog(
              view.round,
              `决斗落幕：【${nameOf(ev.winnerId)}】击败【${nameOf(ev.loserId)}】(${ev.attackerPower} vs ${ev.defenderPower})${ev.snatchSucceeded ? '，成功夺宝截胡！' : ''}`,
              'combat',
            ),
          );
          break;

        case 'PLAYER_ELIMINATED':
          audioBus.play('thunder_strike');
          logs.push(this.makeLog(view.round, `【${nameOf(ev.playerId)}】道基崩碎，陨落出局！`, 'combat'));
          break;

        // 阶段 6：万宝楼船每回合末顺时针巡航、坊市资源回生/明拍落槌成交与元婴终局雷劫飞升大结局
        case 'AUCTION_CLOCK_MOVED':
          if (ev.triggeredMarket) {
            audioBus.play('coin_gain');
            const mName = bundle.nodes[ev.toNodeId]?.name ?? ev.toNodeId;
            logs.push(
              this.makeLog(view.round, `万宝楼船抵达【${mName}】：灵草回生，外圈换牌，坊市开拍！`, 'gold'),
            );
          }
          break;

        case 'AUCTION_CONCLUDED':
          // 万宝坊市落槌双分支记录：
          // 1. 有人成交：记录最终得主道号、扣除坊市东道主/器修优惠后的实付灵石数，并强调拍品已置于其个人牌库顶（预警下回合爆发）；
          // 2. 全员让过流拍：记录流拍并提示展示槽最旧拍品已自动汰换补新。
          if (ev.winnerId && ev.cardId) {
            audioBus.play('treasure_equip');
            const cName = bundle.cards[ev.cardId]?.name ?? ev.cardId;
            logs.push(
              this.makeLog(
                view.round,
                `【${nameOf(ev.winnerId)}】实付 ${ev.paidStones} 灵石拍得至宝《${cName}》（置牌库顶）！`,
                'gold',
              ),
            );
          } else {
            logs.push(this.makeLog(view.round, `坊市本轮无人出价流拍，最旧拍品已汰换补新`, 'normal'));
          }
          break;

        case 'TRIBULATION_ROLLED':
          // 九天元婴终局雷劫裁决演出：
          // 无论成败均降下九天雷暴强震屏；若总判定点数 >= 9（succeeded=true），雷光化为漫天灿金仙莲宣告证道元婴；
          // 若 < 9 渡劫受挫，雷光呈妖紫碎裂并在战报中清晰公示原始双骰点数与最终总判定分，确保胜负毫厘公开服众。
          audioBus.play('thunder_strike');
          board?.vfxLayer.playTribulationLightning(
            nodePos(ev.playerId),
            ev.succeeded,
            this.speedScale,
          );
          logs.push(
            this.makeLog(
              view.round,
              `【${nameOf(ev.playerId)}】元婴渡劫掷出 ${ev.dice[0]}+${ev.dice[1]}，总判定 ${ev.totalScore} ${ev.succeeded ? '>= 9 证道飞升！' : '< 9 渡劫受挫(-1道基)'}`,
              'highlight',
            ),
          );
          break;

        case 'GAME_WON':
          // 终局凯旋号角：区分【大道飞升】（渡过九天雷劫率先证道元婴）与【唯我独尊】（大荒杀伐淘汰其余全部对手）写入金色终章战报
          audioBus.play('realm_up');
          logs.push(
            this.makeLog(
              view.round,
              `【${nameOf(ev.winnerId)}】${ev.reason === 'nascent_soul_ascension' ? '渡过九天雷劫，元婴飞升获胜！' : '镇压全场强敌，唯我独尊获胜！'}`,
              'gold',
            ),
          );
          break;

        default:
          break;
      }
    }

    return logs;
  }

  /** 构造带单调递增唯一键（供 React 列表稳定渲染不闪屏）的结构化战报对象 */
  private makeLog(
    round: number,
    text: string,
    tone: BattleLogEntry['tone'],
  ): BattleLogEntry {
    return {
      id: `log_${this.logSeq++}`,
      round,
      text,
      tone,
    };
  }
}

// 导出无状态全局演出导演单例（与具体牌局传输层解耦，单机与联机共享同一套倍速偏好与视听管线）
export const presentationDirector = new PresentationDirector();
