# 项目架构（Steam 商业联机版 · L0~L6 可扩展分层架构）

## 技术栈、性能与体积预算

- **语言与构建工具链**：`TypeScript 5.x`（严格模式 `strict: true`）+ `Node.js >= 22` + `Vite`（`manualChunks` 按需分包与生产构建）+ `Vitest`（单元与联机集成测试）。
- **渲染与视听表现层（精品 2D 国风动态牌桌）**：
  - **2D WebGL 动态舞台与特效**：`PixiJS v8`（双环 16 格星图罗盘、棋子与宝船飞行、对象池化剑虹/破境/雷劫粒子、全屏震屏演出；内置无 WebGL 环境高清 Canvas 2D 同构回退）。
  - **动画时间轴与飞牌管线**：`GSAP` + 纯 GPU 合成层（`transform: translate3d / scale` + `opacity`）飞牌与斩妖材料流光层（无跨屏虚线箭头），零 Layout 重排。
  - **HUD 与高密度交互 UI**：`React 19`（宋韵深墨青玉乌木桌面与山间木阁水墨主殿主题、六色稀有度同源 + 三大分类 `📜功法/🔮法宝/👹妖兽` 牌面图层、五态国风 SVG 硬件光标、侧边 `2.2×` 高清悬浮检视器、四阶回合行动罗盘、右栏一屏零滚动、屏幕高度等比矢量缩放 + `100% / 115% / 130%` 全桌与星盘同步字号档位）。
  - **音频总线**：`Howler.js`（默认开启国风仙乐，支持 **7 大场景动态配乐 `650ms` 交叉淡入淡出无缝切歌** 与 **12 项高保真立体声短音效**，主音量/BGM/SFX 三轨独立控制 + 切后台自动静音，缺失外部 `.ogg` 时无缝回退内存合成音）。
- **桌面打包与 Steam 平台集成**：
  - **桌面宿主**：`Electron` + `electron-builder`（默认**居中窗口模式**并按系统当前分辨率安全适配可用工作区，设置中心支持切换多档分辨率或按 `F11` 一键切无边框全屏并记忆偏好）。
  - **Steamworks SDK**：`steamworks.js`（公开大厅 `Steam Lobby`、Valve 免费全球中继 `SDR`、Steam Cloud 云存档、Steam 成就与离线单机平滑降级）。
- **性能流畅度与包体积硬性基线**：
  1. **空闲 `0% GPU` 按需休眠渲染**：回合制思考静态期自动挂起 WebGL `Ticker`，仅在指针悬停路径、棋子位移或粒子爆发期间唤醒高帧率渲染，渲染分辨率上限智能钳制 `DPR <= 2.0`（4K 屏防止超采样填充率过载）。
  2. **粒子对象池化与细粒度组件隔离**：棋盘粒子复用固定容量对象池（零高频 `new/destroy` GC 抖动）；手牌悬停推牌与侧边高清大卡检视采用局部状态与 `React.memo` 隔离，杜绝整桌重绘。
  3. **安装包与音画资源瘦身契约**：已被 Vite 打包进 `dist/` 的前端依赖全部置于 `devDependencies`，`electron-builder` 仅打包 `zh-CN / en-US` 双语 Chromium 语言包并开启最高压缩（纯代码包 `< 1.5 MB`；集成全量 **80 张 `.webp` 高清卡通立绘 `3.74 MB`** 与 **19 项 `.ogg` 正式音乐音效 `10.67 MB`** 后，`app.asar` 总计仅 **`~15.8 MB`**，独立客户端总目录 **`~258 MB`**）。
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
├── docs/                               # 产品、数值契约、UX 法则、架构、模块与计划（供 AI 读）
│   ├── product.md
│   ├── game-data-spec.md
│   ├── ux-design-laws.md
│   ├── architecture.md
│   ├── modules.md
│   └── plan.md
├── output_to_human/                    # 面向开发者的简明说明与阶段交付（供人读）
├── .gitignore / package.json / tsconfig.json / vite.config.ts / index.html
├── public/assets/                      # 【热插拔美术与音频资源仓】（已 100% 实装 80 张 WebP + 19 项 OGG）
│   ├── README.md                       # 美术尺寸、WebP/OGG 格式预算与实装清单说明
│   ├── cards/                          # 71 张 4:3 卡牌与奇遇插画：<cardId>.webp (55张) + <encounterId>.webp (16张)
│   ├── frames/                         # 可选稀有度牌框扩展槽
│   ├── board/                          # 3 张全景与星盘底图：compass_bg.webp / hub_bg.webp / table_bg.webp
│   ├── avatars/                        # 6 张流派明亮卡通立绘：<lineageId>.webp（jian/ti/dan/mo/zhen/qi）
│   ├── vfx/                            # 序列帧或粒子纹理扩展槽
│   └── audio/                          # 正式音频：bgm/*.ogg（7首多场景配乐与结算曲）与 sfx/<sfxKey>.ogg（12项立体声音效）
├── data/                               # 【纯数值配表层】（零硬编码显示文案）
│   ├── core/                           # 基础包配表：realms.json / map.json / lineages.json / encounters.json / tutorials.json / achievements.json
│   │   └── cards/                      # 按牌堆分表：starter.json / inner.json / outer.json / auction.json
│   ├── expansions/                     # ★ 扩展包插槽：manifest.json（后续新增 DLC 卡包直接在此登记挂载）
│   └── csv/                            # 由 export-csv 自动导出的 UTF-8 BOM 印卡与策划复核表
├── locales/                            # 【多语言词条层】zh-CN.json / en-US.json
├── src/
│   ├── shared/                         # 【L0 跨层契约层】types.ts / actions.ts / events.ts / transport.ts / profile.ts（零外部依赖）
│   ├── data/                           # 【L1 数据与资源索引层】loader.ts / i18n.ts / asset-resolver.ts / profile-store.ts（生涯与设置双轨持久化）
│   ├── engine/                         # 【L2 纯逻辑规则引擎层】（零 DOM/UI/网络依赖）
│   │   ├── index.ts                    # 引擎唯一对外窄门面（createGame / getLegalActions / applyAction / projectPlayerView）
│   │   ├── tutorial-controller.ts      # 序章 7 步强锁步全盘聚光《初入仙门》与 4 关残局试炼状态编排控制器
│   │   ├── core/                       # rng.ts / state-utils.ts / view-projection.ts / pending-choices.ts
│   │   ├── rules/                      # map-logic.ts / breakthrough.ts / monster-lineage.ts / combat-snatch.ts / auction.ts
│   │   └── effects/                    # ★ 插件化卡牌与奇遇效果注册表（告别巨型 switch，新卡包独立建文件注册）
│   │       ├── registry.ts             # 效果处理器类型与注册表分发核心
│   │       ├── starter-sect-effects.ts # 基础牌、六流派本命卡与内圈宗门法术（含金蝉护身符）效果集
│   │       ├── wild-auction-effects.ts # 外圈大荒法术与万宝坊市稀有法术/上古秘术效果集
│   │       ├── treasure-effects.ts     # 常驻资源法宝（含虚空挪移令）与破境仙丹主动激发效果集
│   │       └── encounter-effects.ts    # 大荒奇遇翻牌与 A/B 检定原子结算器
│   ├── ai/                             # 【L3 AI 决策层】index.ts / evaluator.ts（4 策略 × 4 档难度零透视估值器）
│   ├── net/                            # 【L4 联机与房间层】room-controller.ts（含烧绳超时保护 & 快捷气泡） / host-migration.ts / local|dev-ws|steam-sdr-transport.ts
│   ├── presentation/                   # 【L5 视听与特效引擎层】（专供美术、舞台与打牌打击感演进）
│   │   ├── director.ts                 # GameEvent[] 事件序列演出总导演（产出可悬停富文本战报 Token）
│   │   ├── board/                      # pixi-board.ts（按需休眠 WebGL 舞台 + 道号棋子 + 底座光环）+ canvas2d-fallback.ts
│   │   ├── vfx/                        # stage-vfx.ts（对象池化粒子/剑虹/雷劫/可开关震屏）+ card-flight.ts（飞牌轨迹与斩妖材料流光）
│   │   └── audio/                      # audio-bus.ts（7场景 650ms 交叉淡入淡出切歌 + 12项SFX + 三轨混音 + 后台静音）
│   └── ui/                             # 【L6 React 19 商业级界面交互层】（按职责域拆分为高内聚小组件）
│       ├── main.tsx / App.tsx
│       ├── state/                      # display-prefs.ts（显示/音频/震屏/跳过AI设置持久化）+ inspect-context.tsx（局部悬停检视总线）
│       ├── screens/                    # BootSplashScreen.tsx / MainHubScreen.tsx / ModePrepScreen.tsx / TutorialTrialScreen.tsx / CompendiumScreen.tsx / ProfileDaoScreen.tsx / MatchHistoryScreen.tsx / RankedMatchScreen.tsx / LobbyBrowser.tsx / GameTable.tsx
│       ├── hud/                        # TopSeatsBar.tsx（星盘左右两侧围桌席位 BoardSideSeats）/ PhaseSpotlightBanner.tsx / turn-advisor.ts / MarketPanel.tsx / HandFanBar.tsx / CultivationDock.tsx / ChronicleLog.tsx（300条置顶战报）/ TutorialSpotlightOverlay.tsx
│       ├── cards/                      # CardView.tsx（5 层 TCG 牌面 + 可穿戴卡背纹样）+ CardInspectOverlay.tsx（2.2× 高清大卡与节点悬浮检视器）
│       ├── modals/                     # ModalRouter.tsx / EncounterModal.tsx / CleanseDiscardModal.tsx / CombatDuelModal.tsx（含滚骰演出与暂收看桌面） / AuctionModal.tsx / TribulationVictoryModal.tsx / DeckPileModal.tsx / PlayerInspectModal.tsx / SettingsModal.tsx / PauseMenuModal.tsx / RulebookModal.tsx / CreditsModal.tsx
│       └── styles/                     # xianxia-theme.css（基于屏幕高度等比矢量缩放 + 阶段聚光灯 + GPU 合成层动效）
├── electron/                           # 【桌面宿主与 Steam 原生层】main.ts（默认居中窗口 + 系统/多档分辨率切换）/ preload.ts / steam-bridge.ts / build-electron.ts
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
1. 玩家在手牌或仙市悬停 → `inspect-context` 局部更新侧边 `2.2×` 高清大卡检视器（不触发整桌重渲染，无任何跨屏虚线干扰线）。
2. 点击出牌/买牌/装法宝 → `card-flight` 立即从源 DOM 矩形发射一张残影飞牌飞向舞台/资源球/法宝槽（`0.30s` 纯 `transform3d` 补间，支持连续点击并发飞行不锁死输入），同时 `GameTransport` 将 `GameAction` 送达权威 `RoomController`。
3. 引擎纯函数 `applyAction` 返回 `{ nextState, events }` → `PresentationDirector` 唤醒休眠中的 `PixiStarBoard` WebGL `Ticker`，从固定容量粒子池取出节点播放剑虹/破境金莲/雷劫震屏与 `Howler` 音效，动画落定后自动重新休眠 `Ticker` 回归 `0% GPU` 待机。

### 流程 2：默认居中窗口模式、系统/多档分辨率切换与高 DPI 等比矢量缩放
1. `electron/main.ts` 启动时读取 Windows 主显示器分辨率与扣除任务栏后的 `workAreaSize`，默认以**居中窗口模式（`fullscreen: false`）**按系统工作区安全居中展开；玩家可在系统设置中自由切换「跟随系统默认」或 `1280×720 ~ 3840×2160` 分辨率档位，也可按 `F11` 一键切换无边框全屏并自动记忆。
2. `xianxia-theme.css` 以当前窗口/画幅高度为基准动态计算等比矢量单位 `--u`（叠加用户自选 `100% / 115% / 130%` 字号倍率），驱动全局卡牌、面板与字体等比缩放，确保任意窗口分辨率与高 DPI 屏幕上文字清晰锐利、零省略号丢失关键信息。

模块详细职责与扩展接缝见 [功能模块](modules.md)，业务规则见 [产品需求](product.md)。
