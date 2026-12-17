# 项目架构（Steam 商业联机版 · L0~L6 可扩展分层架构）

## 技术栈、性能与体积预算

- **语言与构建工具链**：`TypeScript 5.x`（严格模式 `strict: true`）+ `Node.js >= 22` + `Vite`（`manualChunks` 按需分包与生产构建）+ `Vitest`（单元与联机集成测试）。
- **渲染与视听表现层（精品 2D 国风动态牌桌）**：
  - **2D WebGL 动态舞台与特效**：`PixiJS v8`（双环 16 格星图罗盘、棋子与宝船飞行、对象池化剑虹/破境/雷劫粒子、全屏震屏演出；内置无 WebGL 环境高清 Canvas 2D 同构回退）。
  - **动画时间轴与飞牌管线**：`GSAP` + 纯 GPU 合成层（`transform: translate3d / scale` + `opacity`）飞牌与飞剑瞄准弧线层，零 Layout 重排。
  - **HUD 与高密度交互 UI**：`React 19`（5 层商业 TCG 卡牌图层、侧边 `2.2×` 高清大卡与节点悬浮检视器、阶段视觉聚光灯、屏幕高度等比矢量缩放 + `100% / 115% / 130%` 字号档位）。
  - **音频总线**：`Howler.js`（优先按 ID 热加载 `public/assets/audio/` 下的真实 `.ogg` 音频，缺失时自动无缝回退 `<10KB` 内存合成五声古琴、飞剑与九天紫雷）。
- **桌面打包与 Steam 平台集成**：
  - **桌面宿主**：`Electron` + `electron-builder`（默认**无边框全屏 `Borderless Fullscreen` 1:1 跟随 Windows 系统当前原生分辨率**，支持 `F11` 或局内【显示模式】一键切窗口模式并记忆偏好）。
  - **Steamworks SDK**：`steamworks.js`（公开大厅 `Steam Lobby`、Valve 免费全球中继 `SDR`、Steam Cloud 云存档、Steam 成就与离线单机平滑降级）。
- **性能流畅度与包体积硬性基线**：
  1. **空闲 `0% GPU` 按需休眠渲染**：回合制思考静态期自动挂起 WebGL `Ticker`，仅在指针悬停路径、棋子位移或粒子爆发期间唤醒高帧率渲染，渲染分辨率上限智能钳制 `DPR <= 2.0`（4K 屏防止超采样填充率过载）。
  2. **粒子对象池化与细粒度组件隔离**：棋盘粒子复用固定容量对象池（零高频 `new/destroy` GC 抖动）；手牌悬停推牌与侧边高清大卡检视采用局部状态与 `React.memo` 隔离，杜绝整桌重绘。
  3. **安装包与资源瘦身契约**：已被 Vite 打包进 `dist/` 的前端依赖全部置于 `devDependencies`，`electron-builder` 仅打包 `zh-CN / en-US` 双语 Chromium 语言包并开启最高压缩（`app.asar` 体积控制在 `< 2 MB`）；外部美术资产统一约定 `WebP`（单卡插画 `512×640 <= 45 KB`）与 `OGG Vorbis` 轻量格式。
- **本地验证命令**：
  - 类型检查：`npm run typecheck`
  - 单元与联机集成测试：`npm test`
  - 配表校验与导出印卡 CSV：`npm run export-csv`
  - 1,000 局蒙特卡洛平衡模拟：`npm run simulate`
  - 开发期热重载与本地多窗口联机中继：`npm run dev` / `npm run dev:relay`
  - Electron 桌面客户端调试与 Steam 瘦身打包：`npm run electron:dev` / `npm run build:steam`

## 目录结构与 L0~L6 分级分层规范（面向后续扩展与 AI 接力开发）

> 所有源码、配表、美术资源槽、测试与脚本严格落入以下分级目录树。后续新增 DLC 卡包、新流派或替换正式美术/特效时，直接在对应子目录新增独立模块并注册，禁止堆砌千行巨型单文件。

```text
xianxia-dbg/
├── AGENTS.md / CLAUDE.md / Memory.md   # AI 协作规则与编码要求（供 AI 读）
├── docs/                               # 产品、数值契约、架构、模块与计划（供 AI 读）
│   ├── product.md
│   ├── game-data-spec.md
│   ├── architecture.md
│   ├── modules.md
│   └── plan.md
├── output_to_human/                    # 面向开发者的简明说明与阶段交付（供人读）
├── .gitignore / package.json / tsconfig.json / vite.config.ts / index.html
├── public/assets/                      # 【热插拔美术与音频资源仓】按配表 ID 放入文件即自动覆盖程序化占位图/音
│   ├── README.md                       # 美术尺寸、WebP/OGG 格式预算与命名规范说明
│   ├── cards/                          # 卡牌插画槽：<cardId>.webp（如 out_wanjian.webp，推荐 512×400）
│   ├── frames/                         # 稀有度牌框与卡背槽：frame_starter/inner/outer/auction.webp
│   ├── board/                          # 星图底图与节点图标槽：compass_bg.webp / node_<type>.webp
│   ├── avatars/                        # 六大流派立绘槽：<lineageId>.webp（如 jian.webp）
│   ├── vfx/                            # 序列帧或粒子纹理槽
│   └── audio/                          # 真实音频槽：bgm/*.ogg 与 sfx/<sfxKey>.ogg
├── data/                               # 【纯数值配表层】（零硬编码显示文案）
│   ├── core/                           # 基础包配表：realms.json / map.json / lineages.json / encounters.json
│   │   └── cards/                      # 按牌堆分表：starter.json / inner.json / outer.json / auction.json
│   ├── expansions/                     # ★ 扩展包插槽：manifest.json（后续新增 DLC 卡包直接在此登记挂载）
│   └── csv/                            # 由 export-csv 自动导出的 UTF-8 BOM 印卡与策划复核表
├── locales/                            # 【多语言词条层】zh-CN.json / en-US.json
├── src/
│   ├── shared/                         # 【L0 跨层契约层】types.ts / actions.ts / events.ts / transport.ts（零外部依赖）
│   ├── data/                           # 【L1 数据与资源索引层】loader.ts（多包聚合校验）/ i18n.ts / asset-resolver.ts
│   ├── engine/                         # 【L2 纯逻辑规则引擎层】（零 DOM/UI/网络依赖）
│   │   ├── index.ts                    # 引擎唯一对外窄门面（createGame / getLegalActions / applyAction / projectPlayerView）
│   │   ├── core/                       # rng.ts / state-utils.ts / view-projection.ts / pending-choices.ts
│   │   ├── rules/                      # map-logic.ts / breakthrough.ts / monster-lineage.ts / combat-snatch.ts / auction.ts
│   │   └── effects/                    # ★ 插件化卡牌与奇遇效果注册表（告别巨型 switch，新卡包独立建文件注册）
│   │       ├── registry.ts             # 效果处理器类型与注册表分发核心
│   │       ├── starter-sect-effects.ts # 基础牌、六流派本命卡与内圈宗门法术效果集
│   │       ├── wild-auction-effects.ts # 外圈大荒法术与万宝坊市稀有法术/上古秘术效果集
│   │       ├── treasure-effects.ts     # 常驻资源法宝与破境仙丹主动激发效果集
│   │       └── encounter-effects.ts    # 大荒奇遇翻牌与 A/B 检定原子结算器
│   ├── ai/                             # 【L3 AI 决策层】index.ts / evaluator.ts（4 策略零透视估值器）
│   ├── net/                            # 【L4 联机与房间层】room-controller.ts / host-migration.ts / local|dev-ws|steam-sdr-transport.ts
│   ├── presentation/                   # 【L5 视听与特效引擎层】（专供美术、舞台与打牌打击感演进）
│   │   ├── director.ts                 # GameEvent[] 事件序列演出总导演
│   │   ├── board/                      # pixi-board.ts（按需休眠 WebGL 舞台）+ canvas2d-fallback.ts（同构 2D 渲染器）
│   │   ├── vfx/                        # stage-vfx.ts（对象池化粒子/剑虹/雷劫）+ card-flight.ts（DOM 飞牌轨迹与飞剑瞄准线总线）
│   │   └── audio/                      # audio-bus.ts（外部 .ogg 优先 + 程序化古琴 PCM 回退合成）
│   └── ui/                             # 【L6 React 19 界面交互层】（按职责域拆分为高内聚小组件）
│       ├── main.tsx / App.tsx
│       ├── state/                      # display-prefs.ts（全屏/窗口显示模式与 UI 字号缩放偏好持久化）+ inspect-context.tsx（局部悬停检视总线）
│       ├── screens/                    # MainMenu.tsx / LobbyBrowser.tsx / GameTable.tsx
│       ├── hud/                        # TopSeatsBar.tsx / PhaseSpotlightBanner.tsx / MarketPanel.tsx / HandFanBar.tsx / CultivationDock.tsx / ChronicleLog.tsx
│       ├── cards/                      # CardView.tsx（5 层 TCG 牌面 + 美术立绘槽）+ CardInspectOverlay.tsx（2.2× 高清大卡与节点悬浮检视器）
│       ├── modals/                     # ModalRouter.tsx / EncounterModal.tsx / CleanseDiscardModal.tsx / CombatDuelModal.tsx / AuctionModal.tsx / TribulationVictoryModal.tsx / DeckPileModal.tsx
│       └── styles/                     # xianxia-theme.css（基于屏幕高度等比矢量缩放 + 阶段聚光灯 + GPU 合成层动效）
├── electron/                           # 【桌面宿主与 Steam 原生层】main.ts（默认跟随系统分辨率无边框全屏）/ preload.ts / steam-bridge.ts / build-electron.ts
├── scripts/                            # export-csv.ts / simulate.ts / dev-ws-relay.ts
└── tests/                              # Vitest 公共接缝、多语言、防透视、掉线托管与房主迁移测试集
```

### 单向分层依赖铁律

```text
electron/  <── 受控窄白名单 IPC ──>  src/ui (L6) + src/presentation (L5)
  → src/net (L4)
  → src/ai (L3)
  → src/engine (L2)
  → src/data (L1)
  → src/shared (L0) + data/ + locales/ + public/assets/
```

- 上层只能单向调用下层接口；`src/engine/` 严禁依赖 React、PixiJS、Electron、DOM 或网络 API；随机行为必须经 `SeededRng` 注入。
- 后续 AI 扩展指南：
  - **新增卡牌/DLC 扩展包**：在 `data/expansions/` 增加配表 JSON 并在 `manifest.json` 登记 → 在 `locales/` 补充双语词条 → 在 `src/engine/effects/` 新建对应效果注册文件，无需改动状态机核心 `src/engine/index.ts`。
  - **替换正式美术/音效**：直接按 `public/assets/README.md` 命名规范放入 `.webp` / `.ogg` 文件，`asset-resolver.ts` 与 `audio-bus.ts` 自动探测启用。

## 关键流程

### 流程 1：逻辑结算、飞牌轨迹与棋盘特效解耦
1. 玩家在手牌或仙市悬停/瞄准 → `inspect-context` 局部更新侧边 `2.2×` 高清大卡检视器（不触发整桌重渲染），选目标动作拉出 GPU 合成层金色飞剑瞄准弧线。
2. 点击出牌/买牌/装法宝 → `card-flight` 立即从源 DOM 矩形发射一张残影飞牌飞向舞台/资源球/法宝槽（`0.30s` 纯 `transform3d` 补间，支持连续点击并发飞行不锁死输入），同时 `GameTransport` 将 `GameAction` 送达权威 `RoomController`。
3. 引擎纯函数 `applyAction` 返回 `{ nextState, events }` → `PresentationDirector` 唤醒休眠中的 `PixiStarBoard` WebGL `Ticker`，从固定容量粒子池取出节点播放剑虹/破境金莲/雷劫震屏与 `Howler` 音效，动画落定后自动重新休眠 `Ticker` 回归 `0% GPU` 待机。

### 流程 2：Windows 原生分辨率无边框全屏与高 DPI 等比矢量缩放
1. `electron/main.ts` 启动时读取 Windows 主显示器原生物理分辨率，默认以无边框全屏（`fullscreen: true`）铺满屏幕，按 `F11` 或点击游戏顶栏【全屏/窗口】按钮可随时切换至居中高清窗口模式。
2. `xianxia-theme.css` 以 `1920×1080` 为基准，利用 `clamp()` 与视口高度比例变量 `--ui-scale`（叠加用户自选 `100% / 115% / 130%` 字号倍率）驱动全局卡牌、面板与字体等比缩放，确保 `1080p`、`2K`、`4K` 及高 DPI 笔记本上文字均清晰锐利、零省略号丢失关键信息。

模块详细职责与扩展接缝见 [功能模块](modules.md)，业务规则见 [产品需求](product.md)。
