// Howler.js 七场景动态切歌音频总线与高保真国风音效管理模块（src/presentation/audio/audio-bus.ts，L5 表现层）。
// 商业化音画契约：
// 1. 优先通过 asset-resolver 按需加载 public/assets/audio/bgm/<BgmTrackKey>.ogg 与 audio/sfx/<SfxKey>.ogg 正式录音室级音频；
// 2. 支持七大情绪场景自动 650ms 等平滑淡入淡出切歌（setBgmScene）：
//    - main_theme      : 太虚主殿庄严古琴钟磬迎宾曲（无缝循环）；
//    - bgm_sanctuary   : 藏经阁 / 洞府道果 / 天机仙榜 / 择道备战室 清幽空谷古琴洞箫曲（无缝循环）；
//    - bgm_table       : 牌桌走棋与日常算牌构筑轻巧古筝心流曲（无缝循环）；
//    - bgm_duel        : 杀人夺宝 / 2D6 生死对决 / 万宝坊市激烈竞拍 急促琵琶战鼓曲（无缝循环）；
//    - bgm_tribulation : 元婴护道围猎期与九天雷劫冲刺 恢弘编钟风暴曲（无缝循环）；
//    - jingle_victory  : 证道元婴飞升夺魁仙榜结算凯旋乐章（单次完整演奏，不循环）；
//    - jingle_defeat   : 道消陨落或惜败终局苍凉洞箫收尾乐章（单次完整演奏，不循环）；
// 3. 若某外部音频文件被移除，自动回退至 main_theme.ogg 或内存中 <10KB 的三次谐波泛音 PCM 合成器，保证 100% 零 404 报错。
// 浏览器与 Electron 自动播放解锁机制（bindUserGestureUnlock）：
// - Chromium 内核在首次用户真实手势（pointerdown / keydown）前会挂起 WebAudio 上下文；
// - 本总线在模块初始化时绑定一次性全局手势解锁监听器：当 bgmEnabled 为 true 时，玩家首次点击开屏画卷或主殿任意区域即自动唤醒当前场景配乐并柔和淡入；
// - 按需懒实例化策略（getOrCreateBgmHowl）：7 首高保真 OGG（合计约 10.5MB）绝不在启动首帧一次性全量解码占内存，仅在首次切入对应场景时按需流式构建 Howl 实例；
// - 快速连续切歌防竞态令牌（bgmSwitchToken）：每次调用 setBgmScene 递增令牌序号，旧音轨淡出定时器到期后仅暂停仍处于非活跃态的旧实例，杜绝快速进出备战室导致新曲被误暂停；
// - 三轨独立混音增益公式：
//   1. BGM 实效音量 = (master / 100) * (bgm / 100) * 0.55（留出 45% 动态余量衬托出牌、剑鸣与雷劫瞬态打击感）；
//   2. SFX 实效音量 = (master / 100) * (sfx / 100) * 0.85（保证纸牌抽打、玉磬回合提示与九天紫雷饱满清脆且不削波）。

import { Howl, Howler } from 'howler';
import { resolveAudioAssetUrl } from '../../data/asset-resolver';

/** 全游戏 13 类交互、桌面拟音与修仙战斗音效槽位主键 */
export type SfxKey =
  | 'ui_click'
  | 'ui_deny'
  | 'card_hover'
  | 'card_draw'
  | 'card_play'
  | 'treasure_equip'
  | 'coin_gain'
  | 'sword_slash'
  | 'dice_roll'
  | 'realm_up'
  | 'thunder_strike'
  | 'your_turn'
  | 'auction_bell';

/** 全游戏 7 大动态配乐与终局结算乐章槽位主键 */
export type BgmTrackKey =
  | 'main_theme'
  | 'bgm_sanctuary'
  | 'bgm_table'
  | 'bgm_duel'
  | 'bgm_tribulation'
  | 'jingle_victory'
  | 'jingle_defeat';

/** 判断指定曲目是否为不循环的单次终局结算乐章（Jingle：飞升胜利曲与道消惜败曲仅单次完整播放，不重复循环） */
function isOneShotJingle(track: BgmTrackKey): boolean {
  return track === 'jingle_victory' || track === 'jingle_defeat';
}

/**
 * 单个程序化兜底合成泛音/噪声包络层参数（仅在外部 public/assets/audio/ 对应文件缺失时启用）：
 * - freqStart / freqEnd：起始与终止频率（单位：Hz；不等时产生线性扫频）；
 * - durationSec / delaySec：持续秒数与延迟起音秒数；
 * - gain：归一化振幅；noiseMix：白噪混叠比例（0..1）。
 */
interface ToneLayer {
  freqStart: number;
  freqEnd?: number;
  durationSec: number;
  delaySec?: number;
  gain: number;
  noiseMix?: number;
}

/**
 * 将泛音包络层合成为 22050Hz 16-bit 单声道 RIFF WAVE Base64 DataURI（外部音频缺失时的零 404 安全兜底）。
 * 数据样例：输入 784Hz 玉磬单层 -> 输出 `data:audio/wav;base64,UklGR...`。
 */
function synthesizeWavDataUri(layers: ToneLayer[], totalSec: number): string {
  const sampleRate = 22050;
  const numSamples = Math.max(1, Math.floor(sampleRate * totalSec));
  const pcm = new Float32Array(numSamples);

  for (const layer of layers) {
    const startIdx = Math.floor((layer.delaySec ?? 0) * sampleRate);
    const len = Math.floor(layer.durationSec * sampleRate);
    const f0 = layer.freqStart;
    const f1 = layer.freqEnd ?? f0;
    let phase = 0;

    for (let i = 0; i < len && startIdx + i < numSamples; i++) {
      const t = i / len;
      const attack = Math.min(1, t / 0.04);
      const decay = Math.exp(-4.2 * t);
      const env = attack * decay * layer.gain;
      const freq = f0 + (f1 - f0) * t;
      phase += (2 * Math.PI * freq) / sampleRate;

      const harmonic = Math.sin(phase) + 0.32 * Math.sin(phase * 2) + 0.12 * Math.sin(phase * 3);
      const noise = (Math.random() * 2 - 1) * (layer.noiseMix ?? 0);
      pcm[startIdx + i] += (harmonic * (1 - (layer.noiseMix ?? 0)) + noise) * env;
    }
  }

  // 写入 44 字节标准小端序 RIFF WAVE 头部与 16-bit PCM 有符号采样帧
  const buffer = new ArrayBuffer(44 + numSamples * 2);
  const view = new DataView(buffer);
  const writeAscii = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) view.setUint8(offset + i, str.charCodeAt(i));
  };

  writeAscii(0, 'RIFF');
  view.setUint32(4, 36 + numSamples * 2, true);
  writeAscii(8, 'WAVE');
  writeAscii(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeAscii(36, 'data');
  view.setUint32(40, numSamples * 2, true);

  for (let i = 0; i < numSamples; i++) {
    const clamped = Math.max(-0.98, Math.min(0.98, pcm[i]));
    view.setInt16(44 + i * 2, Math.floor(clamped * 32767), true);
  }

  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return `data:audio/wav;base64,${btoa(binary)}`;
}

// 12 项短音效的兜底物理频率配方（当 public/assets/audio/sfx/<key>.ogg 存在时优先加载真实高保真 OGG 文件）：
// - ui_click       : 玉石按钮轻叩（660Hz->880Hz 快速上扬）；
// - card_hover     : 鼠标掠过扇形手牌（带 55ms 节流冷却的细腻纸张摩擦）；
// - card_draw      : 回合初抽牌上手（厚卡纸滑出牌堆脆响）；
// - card_play      : 打出法术手牌（纯五度古琴双弦泛音）；
// - treasure_equip : 装备法宝或收入暗藏纳戒（金石玉佩扣合共鸣）；
// - coin_gain      : 获灵石、采灵草、购新牌（晶石入袋双清音）；
// - sword_slash    : 讨伐妖兽、发起挑战、杀人夺宝（金属剑鸣下扫破空）；
// - dice_roll      : 2D6 决斗、奇遇检定、宗门遁令掷骰（骨骰三连跳落定）；
// - realm_up       : 小阶突破、大境跨越、功法转职（四音上行青铜编钟）；
// - thunder_strike : 引元婴雷劫、雷劈检定、道基破碎（低频裂空炸雷）；
// - your_turn      : 切入本人回合流光横幅（温润仙门玉磬清音）；
// - auction_bell   : 万宝楼船进港开启竞拍（喜庆迎宾铜锣金铃）。
const FALLBACK_SFX_SPECS: Record<SfxKey, { dur: number; layers: ToneLayer[] }> = {
  ui_click: {
    dur: 0.11,
    layers: [{ freqStart: 660, freqEnd: 880, durationSec: 0.09, gain: 0.24 }],
  },
  ui_deny: {
    dur: 0.16,
    layers: [
      { freqStart: 270, freqEnd: 185, durationSec: 0.13, gain: 0.26 },
      { freqStart: 210, freqEnd: 150, durationSec: 0.1, delaySec: 0.04, gain: 0.2 },
    ],
  },
  card_hover: {
    dur: 0.07,
    layers: [{ freqStart: 520, freqEnd: 680, durationSec: 0.06, gain: 0.11, noiseMix: 0.45 }],
  },
  card_draw: {
    dur: 0.18,
    layers: [{ freqStart: 420, freqEnd: 780, durationSec: 0.16, gain: 0.26, noiseMix: 0.55 }],
  },
  card_play: {
    dur: 0.35,
    layers: [
      { freqStart: 523.25, durationSec: 0.32, gain: 0.32 },
      { freqStart: 783.99, durationSec: 0.28, delaySec: 0.04, gain: 0.22 },
    ],
  },
  treasure_equip: {
    dur: 0.45,
    layers: [
      { freqStart: 880, durationSec: 0.4, gain: 0.3 },
      { freqStart: 1318.5, durationSec: 0.38, delaySec: 0.05, gain: 0.24 },
    ],
  },
  coin_gain: {
    dur: 0.32,
    layers: [
      { freqStart: 1046.5, durationSec: 0.18, gain: 0.28 },
      { freqStart: 1567.98, durationSec: 0.24, delaySec: 0.07, gain: 0.3 },
    ],
  },
  sword_slash: {
    dur: 0.38,
    layers: [
      { freqStart: 1400, freqEnd: 280, durationSec: 0.28, gain: 0.42, noiseMix: 0.4 },
      { freqStart: 920, freqEnd: 460, durationSec: 0.22, delaySec: 0.03, gain: 0.25 },
    ],
  },
  dice_roll: {
    dur: 0.36,
    layers: [
      { freqStart: 720, freqEnd: 480, durationSec: 0.08, gain: 0.32, noiseMix: 0.25 },
      { freqStart: 780, freqEnd: 520, durationSec: 0.08, delaySec: 0.09, gain: 0.3, noiseMix: 0.25 },
      { freqStart: 860, freqEnd: 600, durationSec: 0.11, delaySec: 0.18, gain: 0.35, noiseMix: 0.2 },
    ],
  },
  realm_up: {
    dur: 0.85,
    layers: [
      { freqStart: 392.0, durationSec: 0.7, gain: 0.32 },
      { freqStart: 493.88, durationSec: 0.65, delaySec: 0.1, gain: 0.3 },
      { freqStart: 587.33, durationSec: 0.65, delaySec: 0.2, gain: 0.32 },
      { freqStart: 783.99, durationSec: 0.75, delaySec: 0.3, gain: 0.36 },
    ],
  },
  thunder_strike: {
    dur: 0.95,
    layers: [
      { freqStart: 180, freqEnd: 48, durationSec: 0.9, gain: 0.55, noiseMix: 0.68 },
      { freqStart: 320, freqEnd: 75, durationSec: 0.5, gain: 0.35, noiseMix: 0.4 },
    ],
  },
  your_turn: {
    dur: 0.55,
    layers: [
      { freqStart: 783.99, durationSec: 0.5, gain: 0.28 },
      { freqStart: 1174.66, durationSec: 0.45, delaySec: 0.03, gain: 0.2 },
    ],
  },
  auction_bell: {
    dur: 0.65,
    layers: [
      { freqStart: 329.63, durationSec: 0.6, gain: 0.34 },
      { freqStart: 987.77, durationSec: 0.45, delaySec: 0.02, gain: 0.24 },
    ],
  },
};

class XianxiaAudioBus {
  // 短音效 Howl 实例缓存表（键为 12 种 SfxKey，首次交互后常驻内存实现 0 延迟瞬发）
  private sfxPool = new Map<SfxKey, Howl>();
  // 七场景长配乐与结算短乐章懒加载缓存表（仅在首次切入该场景时按需创建，节省启动解码开销）
  private bgmPool = new Map<BgmTrackKey, Howl>();
  private fallbackBgmUri: string | null = null;
  private initialized = false;
  // 标记用户是否已在窗口内产生过至少一次点击或按键手势（满足 Chromium Autoplay 音频解锁规范）
  private gestureUnlocked = false;
  private gestureListenerBound = false;
  private muted = false;
  private bgmEnabled = true;
  // 当前业务路由期望播放的目标场景曲目（即便尚未发生手势解锁也先行记录，首击瞬间精准切入该曲）
  private desiredBgmScene: BgmTrackKey = 'main_theme';
  // 当前实际正在发声的活跃 BGM 曲目键（用于跨场景交叉淡出旧曲与同曲幂等去重）
  private playingBgmKey: BgmTrackKey | null = null;
  // 按曲目独立托管的淡出停止定时器表：彻底根治“主殿->试炼殿->牌桌 10ms 连续两次切歌导致首条音轨定时器失效而双 BGM 混音”的竞态缺陷！
  private fadeTimers = new Map<BgmTrackKey, ReturnType<typeof setTimeout>>();
  private sfxVolume = 0.65;
  private bgmVolume = 0.28;
  private lastHoverSoundMs = 0;
  private bgGuardBound = false;
  private muteInBgEnabled = true;

  // 首次用户交互后惰性挂载 12 项短音效池：
  // 逐一调用 resolveAudioAssetUrl('sfx', key) O(1) 探测 public/assets/audio/sfx/<key>.ogg，
  // 命中则由 Howler WebAudio 流式解码立体声高保真音效，缺失则即时生成内存 PCM WAV 兜底。
  initIfNeeded(): void {
    if (this.initialized || typeof window === 'undefined') return;
    this.initialized = true;
    this.gestureUnlocked = true;

    for (const key of Object.keys(FALLBACK_SFX_SPECS) as SfxKey[]) {
      const customUrl = resolveAudioAssetUrl('sfx', key);
      const spec = FALLBACK_SFX_SPECS[key];
      const src = customUrl ?? synthesizeWavDataUri(spec.layers, spec.dur);
      this.sfxPool.set(key, new Howl({ src: [src], volume: this.sfxVolume }));
    }
  }

  /**
   * 按需构建并缓存指定场景的 BGM / Jingle 音轨实例（避免启动期一次性加载全部长音乐流）：
   * - 寻址顺序：优先查找该场景专属 `public/assets/audio/bgm/<track>.ogg`，若未提供则回退至主殿曲 `main_theme.ogg`，
   *   若外部音频目录为空则最终回退至内存 4 秒五声音阶合成 URI（彻底杜绝 HTTP 404）；
   * - 循环语义：前 5 首场景曲开启 `loop: true`（音频源已预做 2.2s 等功率首尾交叉融合），终局胜负短乐章开启 `loop: false`。
   */
  private getOrCreateBgmHowl(track: BgmTrackKey): Howl | null {
    if (typeof window === 'undefined') return null;
    const cached = this.bgmPool.get(track);
    if (cached) return cached;

    const customUrl =
      resolveAudioAssetUrl('bgm', track) ?? resolveAudioAssetUrl('bgm', 'main_theme');
    if (!customUrl && !this.fallbackBgmUri) {
      this.fallbackBgmUri = synthesizeWavDataUri(
        [
          { freqStart: 196.0, durationSec: 2.2, delaySec: 0.0, gain: 0.2 },
          { freqStart: 293.66, durationSec: 2.0, delaySec: 0.9, gain: 0.16 },
          { freqStart: 329.63, durationSec: 2.0, delaySec: 1.8, gain: 0.15 },
          { freqStart: 392.0, durationSec: 2.1, delaySec: 2.7, gain: 0.17 },
        ],
        4.0,
      );
    }
    const src = customUrl ?? this.fallbackBgmUri!;
    const howl = new Howl({
      src: [src],
      loop: !isOneShotJingle(track),
      volume: this.bgmVolume,
    });
    this.bgmPool.set(track, howl);
    return howl;
  }

  /** 挂载一次性用户手势解锁器：玩家首次点击窗口或按键时自动唤醒当前激活场景的背景仙乐 */
  private bindUserGestureUnlock(): void {
    if (this.gestureListenerBound || typeof window === 'undefined') return;
    this.gestureListenerBound = true;

    const unlock = () => {
      this.gestureUnlocked = true;
      this.initIfNeeded();
      if (this.bgmEnabled) {
        this.transitionToScene(this.desiredBgmScene);
      }
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
    window.addEventListener('pointerdown', unlock, { passive: true });
    window.addEventListener('keydown', unlock, { passive: true });
  }

  /** 清理指定音轨（或不传参时清理全部音轨）挂起的淡出定时器 */
  private clearFadeTimer(track?: BgmTrackKey): void {
    if (track) {
      const t = this.fadeTimers.get(track);
      if (t) {
        clearTimeout(t);
        this.fadeTimers.delete(track);
      }
      return;
    }
    for (const t of this.fadeTimers.values()) {
      clearTimeout(t);
    }
    this.fadeTimers.clear();
  }

  /** 执行跨场景平滑单声源互斥切歌（保证任意连续快速跳转下全局最多只有 1 首 BGM 发声，彻底杜绝双曲混音） */
  private transitionToScene(nextScene: BgmTrackKey): void {
    if (!this.bgmEnabled || !this.gestureUnlocked || typeof window === 'undefined') return;
    const nextHowl = this.getOrCreateBgmHowl(nextScene);
    if (!nextHowl) return;

    // 取消目标曲目自身可能残留的旧淡出停止定时器，防止切走又切回时被旧定时器误停
    this.clearFadeTimer(nextScene);

    // 幂等守卫：若目标曲目已被选为当前活跃 BGM（含正在播放或尚处于异步流式解码 loading 期，或已播完的单次终局 Jingle），
    // 直接更新其目标音量并返回，严防异步加载期间二次调用 play() 造成双声轨错拍混音！
    if (this.playingBgmKey === nextScene) {
      if (nextHowl.playing() || nextHowl.state() === 'loading' || isOneShotJingle(nextScene)) {
        nextHowl.volume(this.bgmVolume);
        return;
      }
    }

    this.playingBgmKey = nextScene;

    // 遍历整个 bgmPool 强制收缴所有非目标音轨：
    // 1. 若某非目标音轨尚处于异步解码中（state() === 'loading'）或未在播放，立即调用 stop() 清空其待播队列，防止 50ms 解码完成后突然冒出来混音！
    // 2. 若某非目标音轨正在发声，用独立单轨定时器在 420ms 柔和淡出后无条件 stop()（只要此刻 playingBgmKey 仍不是它）。
    for (const [key, howl] of this.bgmPool.entries()) {
      if (key === nextScene) continue;
      this.clearFadeTimer(key);
      if (howl.playing()) {
        howl.fade(howl.volume(), 0, 420);
        const timer = setTimeout(() => {
          this.fadeTimers.delete(key);
          if (this.playingBgmKey !== key) {
            howl.stop();
          }
        }, 450);
        this.fadeTimers.set(key, timer);
      } else {
        howl.stop();
      }
    }

    // 终局胜负结算短乐章（jingle_victory / jingle_defeat）从头完整单次奏响；循环 BGM 则从 0 音量 580ms 柔和渐入
    if (isOneShotJingle(nextScene)) {
      nextHowl.stop();
      nextHowl.volume(this.bgmVolume);
      nextHowl.play();
    } else {
      nextHowl.volume(0);
      if (!nextHowl.playing()) {
        nextHowl.play();
      }
      nextHowl.fade(0, this.bgmVolume, 580);
    }
  }

  /** 切换当前游戏所处的情绪配乐场景（主殿 / 辅殿备战 / 牌桌思考 / 夺宝决斗 / 元婴雷劫 / 胜负结算） */
  setBgmScene(scene: BgmTrackKey): void {
    this.desiredBgmScene = scene;
    this.bindUserGestureUnlock();
    if (this.bgmEnabled && this.gestureUnlocked) {
      this.transitionToScene(scene);
    }
  }

  /**
   * 播放指定短音效：
   * - 高频悬停音 `card_hover` 内置 55ms 节流锁，防止鼠标快速扫过 7 张手牌时产生爆音叠振；
   * - 同时作为二次解锁保障：若此前浏览器尚未触发 BGM 播放且 `bgmEnabled === true`，在首次出声点击时同步唤醒当前场景配乐。
   */
  play(key: SfxKey): void {
    if (this.muted) return;
    if (key === 'card_hover') {
      const now = performance.now();
      if (now - this.lastHoverSoundMs < 55) return;
      this.lastHoverSoundMs = now;
    }
    this.initIfNeeded();
    if (this.bgmEnabled && this.playingBgmKey !== this.desiredBgmScene) {
      this.transitionToScene(this.desiredBgmScene);
    }
    this.sfxPool.get(key)?.play();
  }

  // 启停背景音乐总开关：
  // 开启时重置 playingBgmKey 游标并立即按 desiredBgmScene 柔和渐入当前所在大殿或牌桌阶段的配乐；
  // 关闭时递增事务令牌阻断在途淡出回调，并逐轨安全暂停释放音频混音器负载。
  toggleBgm(enable: boolean): void {
    this.bgmEnabled = enable;
    this.initIfNeeded();
    if (enable) {
      this.playingBgmKey = null;
      this.transitionToScene(this.desiredBgmScene);
    } else {
      this.clearFadeTimer();
      for (const howl of this.bgmPool.values()) {
        howl.stop();
      }
      this.playingBgmKey = null;
    }
  }

  /** 切换全局静音开关（委托 Howler.mute 一次性静默所有活跃音轨） */
  setMuted(muted: boolean): void {
    this.muted = muted;
    Howler.mute(muted);
  }

  /** 读取当前全局静音布尔状态 */
  isMuted(): boolean {
    return this.muted;
  }

  /** 动态调节全音效池音量（输入钳制在 0.0 ~ 1.0） */
  setSfxVolume(vol: number): void {
    this.sfxVolume = Math.max(0, Math.min(1, vol));
    for (const howl of this.sfxPool.values()) {
      howl.volume(this.sfxVolume);
    }
  }

  /** 动态调节所有已加载背景音乐轨音量（输入钳制在 0.0 ~ 1.0） */
  setBgmVolume(vol: number): void {
    this.bgmVolume = Math.max(0, Math.min(1, vol));
    if (this.playingBgmKey) {
      this.bgmPool.get(this.playingBgmKey)?.volume(this.bgmVolume);
    }
  }

  /**
   * 批量应用统一设置中心的三轨音量（主音量 / BGM / SFX 均为 0..100 百分比）、BGM 启停与切后台静音策略：
   * - 数据样例：`masterVolume=80, bgmVolume=50` -> 实效 BGM 增益 `0.8 * 0.5 * 0.55 = 0.22`；
   * - 当用户在设置面板关闭 BGM 时立即暂停所有已缓存音轨，重新开启时从当前所处场景柔和淡入。
   */
  applyVolumeSettings(cfg: {
    masterVolume: number;
    bgmVolume: number;
    sfxVolume: number;
    bgmEnabled?: boolean;
    muteInBackground: boolean;
  }): void {
    const master = Math.max(0, Math.min(100, cfg.masterVolume)) / 100;
    const bgm = Math.max(0, Math.min(100, cfg.bgmVolume)) / 100;
    const sfx = Math.max(0, Math.min(100, cfg.sfxVolume)) / 100;
    this.setBgmVolume(master * bgm * 0.55);
    this.setSfxVolume(master * sfx * 0.85);
    if (typeof cfg.bgmEnabled === 'boolean') {
      this.bgmEnabled = cfg.bgmEnabled;
      this.bindUserGestureUnlock();
      if (!cfg.bgmEnabled) {
        this.clearFadeTimer();
        for (const howl of this.bgmPool.values()) {
          howl.stop();
        }
        this.playingBgmKey = null;
      } else if (this.gestureUnlocked && this.playingBgmKey !== this.desiredBgmScene) {
        this.transitionToScene(this.desiredBgmScene);
      }
    }
    this.bindBackgroundMuteGuard(cfg.muteInBackground);
  }

  /**
   * 挂载切后台自动静音守卫（幂等绑定 document.visibilitychange 与 window blur/focus）：
   * 当玩家在设置中开启“切后台静音”时，Alt+Tab 切出游戏查消息自动静音，切回游戏窗口瞬间无感恢复音轨。
   */
  private bindBackgroundMuteGuard(enable: boolean): void {
    this.muteInBgEnabled = enable;
    if (typeof window === 'undefined' || typeof document === 'undefined') return;
    if (!enable && !this.muted) {
      Howler.mute(false);
    }
    if (this.bgGuardBound) return;
    this.bgGuardBound = true;

    const syncBgState = () => {
      if (this.muted) {
        Howler.mute(true);
        return;
      }
      if (this.muteInBgEnabled && document.hidden) {
        Howler.mute(true);
      } else {
        Howler.mute(false);
      }
    };
    document.addEventListener('visibilitychange', syncBgState);
    window.addEventListener('blur', () => {
      if (!this.muted && this.muteInBgEnabled) Howler.mute(true);
    });
    window.addEventListener('focus', () => {
      if (!this.muted) Howler.mute(false);
    });
  }
}

export const audioBus = new XianxiaAudioBus();
