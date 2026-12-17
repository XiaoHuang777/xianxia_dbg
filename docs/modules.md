# 功能模块与后续 AI 扩展指南

## L0 & L1：跨层强类型契约、分包配表与美术资源寻址模块

- **对应目录**：`src/shared/`、`src/data/`、`data/core/`、`data/expansions/`、`locales/`、`public/assets/`、`scripts/export-csv.ts`
- **职责**：
  1. `src/shared/`：定义零依赖强类型契约（`FullGameState`、`PlayerView`、`GameAction`、`GameEvent`、`GameTransport`）。
  2. `src/data/loader.ts`：自动聚合 `data/core/`（含分表 `cards/starter|inner|outer|auction.json`）及 `data/expansions/manifest.json` 登记的扩展包，执行跨表外键与印张张数完整性校验。
  3. `src/data/i18n.ts`：运行时热切换 `zh-CN / en-US` 并执行 100% 词条覆盖核验。
  4. `src/data/asset-resolver.ts`：统一管理卡牌插画、稀有度牌框、流派立绘、星图底图与音频文件的标准路径映射及存在性探测缓存，实现**“放入 `public/assets/` 即自动显示真实美术，未放入即零报错回退高品质国风矢量纹章”**。
- **后续 AI 扩展接缝**：新增扩展卡包时，在 `data/expansions/` 下放入新 JSON 并在 `manifest.json` 注册即可被加载器与 CSV 导出工具自动识别。

## L2：纯逻辑规则引擎与插件化卡牌效果模块

- **对应目录**：`src/engine/`（细分为 `core/`、`rules/`、`effects/` 三级子目录）
- **职责**：
  - `index.ts`：引擎唯一对外门面（`createGame`、`getPriorityPlayerId`、`getLegalActions`、`applyAction`、`projectPlayerView`、`serializeState`、`deserializeState`）。
  - `core/`：确定性 `SeededRng`、20 倍极速扁平深拷贝 `fastCloneFullState`、抽空洗牌与法宝槽容量原语、LIFO 二次选择挂起栈、`projectPlayerView` 暗手牌防透视裁剪与存档序列化。
  - `rules/`：双环 16 格单向出山寻路、四期九阶灵力冲关与元婴雷劫、外圈斩妖极小满足战利品子集与双分支转职、跨回合杀人夺宝与 2D6 零手牌决斗、万宝楼船坊市钟摆（含 2 人局底价 +1）。
  - `effects/`：**插件式卡牌与奇遇效果注册表**（`registry.ts` + `starter-sect-effects.ts` + `wild-auction-effects.ts` + `treasure-effects.ts` + `encounter-effects.ts`），将单卡逻辑与主状态机彻底解耦。
- **后续 AI 扩展接缝**：新增新流派法术、新法宝或新奇遇时，只需在 `src/engine/effects/` 下新建一个效果注册文件并调用 `registerSpellEffects(...)` / `registerTreasureEffects(...)`，无需触碰 `index.ts` 主状态机。

## L3：零透视 AI 决策与千局蒙特卡洛模拟模块

- **对应目录**：`src/ai/`、`scripts/simulate.ts`
- **职责**：基于脱敏后的 `PlayerView` 与 VU 价值锚点，实现 `ascension / aggressor / alchemist / collector` 四种策略人格评分器，同时驱动单机 AI 对手、联机掉线 30 秒自动托管及 `npm run simulate` 千局无头平衡回归（`< 4s` 跑完 1,000 局）。

## L4：联机权威房间、房主迁移与多通道传输模块

- **对应目录**：`src/net/`、`scripts/dev-ws-relay.ts`
- **职责**：`RoomController` 唯一持有权威状态、白名单核验动作、管理 30 秒断线宽限期与重连恢复；`HostMigration` 实现房主掉线顺位零中断接管；提供 `LocalTransport`（单机双轨存档）、`DevWsTransport`（本地多窗口联机仿真）与 `SteamSdrTransport`（Steam 公开大厅 + Valve SDR 全球免费中继）。

## L5：按需休眠星图舞台、对象池特效与飞牌视听引擎模块

- **对应目录**：`src/presentation/`（细分为 `board/`、`vfx/`、`audio/` 与 `director.ts`）
- **职责**：
  - `board/`：`PixiJS v8` 双环 16 格星图罗盘（智能钳制 `DPR <= 2.0`，**静态期自动停止 WebGL Ticker 实现 0% GPU 待机**，仅在悬停/位移/特效期唤醒满帧渲染）及 `canvas2d-fallback.ts` 同构高清 2D 兜底渲染器。
  - `vfx/`：`stage-vfx.ts` 固定容量图形对象池（剑虹、破境金莲、水墨消融、九天雷劫与震屏，零运行期 GC 抖动）；`card-flight.ts` 纯 GPU 合成层（`translate3d`）出牌/买牌/装法宝飞牌轨迹、资源球脉冲与金色飞剑瞄准弧线。
  - `audio/`：`Howler.js` 音频总线，优先加载 `public/assets/audio/` 下的 `.ogg` 实录音频，缺失时自动回退内存合成的五声古琴、飞剑与雷劫音色。
  - `director.ts`：顺序消费 `GameEvent[]` 协同调度飞牌、棋盘特效、音效与多语言天机战报。
- **后续 AI 扩展接缝**：升级新粒子/Shader 或新打牌轨迹只需修改 `src/presentation/vfx/`，对底层规则与 React 业务状态零侵入。

## L6：高分等比缩放国风界面、5 层 TCG 卡牌与高清大卡检视模块

- **对应目录**：`src/ui/`（细分为 `state/`、`screens/`、`hud/`、`cards/`、`modals/`、`styles/`）
- **职责**：
  - `styles/xianxia-theme.css`：以 `1920×1080` 为基准，按屏幕高度比例自动等比放大（适配 `1080p / 2K / 4K / Steam Deck`），叠加 `100% / 115% / 130%` 三档字号缩放与**阶段视觉聚光灯（Phase Spotlight）**。
  - `cards/`：`CardView.tsx` 采用 5 层商业 TCG 结构（稀有度牌框 → 45% 立绘插画窗 → 顶栏费用水晶与大字卡名 → 图标化简明数值区 → 流光交互层，配合 `React.memo` 防重绘）；`CardInspectOverlay.tsx` 在鼠标悬停任意卡牌、已装法宝、流派或地图节点时于侧边即时弹出 **`2.2×` 高清完整大卡与发光关键词释义**，彻底消除小字与省略号截断。
  - `hud/` & `modals/`：每个 HUD 面板与博弈卷轴弹窗独立成单文件（`100~240 行`），结构扁平清晰，并提供「手牌仍有 0 费牌未打完就点结束回合」的新手防呆微提醒。

## 桌面宿主与自动化测试模块

- **对应目录**：`electron/`、`tests/`
- **职责**：
  - `electron/`：默认启用**无边框全屏（Borderless Fullscreen）1:1 跟随当前 Windows 系统原生分辨率**，支持 `F11` 或局内按钮随时切窗口模式；通过窄白名单 `preload` IPC 桥接 `steamworks.js` 与双轨存档；打包配置剥离全部冗余前端 `node_modules` 与无用语言包。
  - `tests/`：在公共接缝验证配表完整性、双语 100% 覆盖、10 条核心规则、防透视视野裁剪、存档一致性与联机掉线/房主迁移。
