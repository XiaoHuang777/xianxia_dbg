# 开发计划（Steam 商业联机版）

> 仅记录任务目标、规格契约、涉及路径与验收方式，不在此处编写具体实现代码。每完成并验收一项任务，更新「最近一次交接」并在 `output_to_human/` 写简明摘要，提交 Git 后建议开启新会话继续。

## 待办顺序

- [x] 任务 1：搭建 TypeScript + Vite + Vitest 工程骨架、强类型契约、纯数值 JSON 配表、中文词条包与 CSV 导出校验 — 验收见[数值与配表契约](game-data-spec.md)
  - **涉及路径**：`package.json`、`tsconfig.json`、`vite.config.ts`、`src/shared/`、`data/*.json`、`locales/zh-CN.json`、`src/data/`、`scripts/export-csv.ts`、`tests/data-loader.test.ts`
  - **功能规格**：建立严格模式 TS 工程与 `i18n` 文案分离结构；录入全量 158 张牌、6 大流派（含千局校准数值）、16 格地图与四期九阶表；实现同构加载校验与 UTF-8 BOM CSV 导出。
  - **验收方式**：运行 `npm run typecheck` 零错误；运行 `npm run export-csv` 输出 158 张零外键报错并生成 `data/csv/*.csv`。

- [x] 任务 2：实现纯 TS 核心状态机（回合、双环移动、四象限法宝、九阶破境与雷劫）及 `GameEvent[]` 事件流与单测 — 依赖「任务 1」，验收见[产品需求](product.md)「规则 1–4」
  - **涉及路径**：`src/engine/`、`tests/engine-movement-deck.test.ts`、`tests/engine-realm-lineage.test.ts`
  - **功能规格**：实现 `createGame`、`getPriorityPlayerId`、`getLegalActions`、`applyAction`（返回 `{ nextState, events }`），覆盖内圈 2 回合强制出山、抽空洗牌、循环/一次性法宝槽、斩妖转职与元婴雷劫护道飞升。
  - **验收方式**：运行 `npm test`，规则 1–4 公共接缝与事件流顺序单测 100% 通过。

- [x] 任务 3：实现 PVP 2D6 决斗、场外夺宝、6 流派神通、坊市钟摆、`projectPlayerView` 暗手牌防透视与 Save/Load 序列化单测 — 依赖「任务 2」，验收见[产品需求](product.md)「规则 5–8、9（防透视）、10（存档）」
  - **涉及路径**：`src/engine/`、`tests/engine-combat-auction.test.ts`、`tests/engine-security-save.test.ts`
  - **功能规格**：补齐主动攻击、顺时针夺宝、法宝反应与平局仲裁、战败逃脱与道基淘汰、坊市钟摆与 2 人变体；实现 `projectPlayerView(fullState, viewerId)`（严格断言不泄露他人手牌 ID 与暗牌库顺序）及 `serializeState / deserializeState` 往返无损校验。
  - **验收方式**：运行 `npm test`，规则 1–10 引擎层回归与防透视安全断言 100% 通过。

- [x] 任务 4：实现 4 策略 AI Bot 与 1,000 局蒙特卡洛平衡模拟器 — 依赖「任务 3」，验收见[数值与配表契约](game-data-spec.md)平衡基线
  - **涉及路径**：`src/ai/`、`scripts/simulate.ts`
  - **功能规格**：实现 4 种策略 AI（兼容单机对手与联机掉线托管）及千局无头模拟脚本，统计完局轮数、死锁数、双胜利占比与 6 流派胜率。
  - **验收方式**：运行 `npm run simulate`，验证 1,000 局 0 死锁报错，平均完局 `11~18 轮`，6 大流派胜率均在 `15%~36%` 区间。

- [x] 任务 5：实现 `GameTransport` 传输抽象、权威房间控制器、掉线 AI 托管、房主迁移（Host Migration）与本地联机集成测试 — 依赖「任务 4」，验收见[产品需求](product.md)「规则 9」
  - **涉及路径**：`src/net/`、`scripts/dev-ws-relay.ts`、`tests/net-multiplayer-migration.test.ts`
  - **功能规格**：实现 `RoomController`、`LocalTransport` 与开发期本地 WebSocket 转发 `DevWsTransport`；覆盖客机掉线超 30 秒切 AI 托管与重连收回、以及房主掉线顺位接管不炸房。
  - **验收方式**：运行 `npm test`，多客户端模拟联机测试（含暗手牌隔离、掉线重连、房主迁移）全部通过。

- [x] 任务 6：构建 PixiJS v8 双环星图动态舞台、GSAP 动画导演、Howler 音频总线与 React 19 国风定制牌桌 UI — 依赖「任务 5」，验收见[产品需求](product.md)「规则 10」与精品 2D 牌桌体验
  - **涉及路径**：`index.html`、`src/presentation/`、`src/ui/`
  - **功能规格**：实现主菜单、单机/继续存档、本地多窗口联机大厅、PixiJS v8 星图棋盘（含无 WebGL 环境高清 Canvas 2D 同构回退）/粒子与剑虹雷劫特效、`PresentationDirector` 消费 `GameEvent[]` 顺序演出、Howler 程序化国风音频总线与 React 19 定制水墨暗金牌桌/弹窗（无浏览器原生控件感）。
  - **验收方式**：实机浏览器 `1280×800` 验证单机 1 人 vs 3 AI 完整交互、星图棋子外缘停靠零遮挡、中英双语热切换与刷新/退出自动存档续玩，全程 0 控制台报错。

- [x] 任务 7：接入 Electron 桌面客户端与 `steamworks.js`（Steam 公开大厅/快速匹配 + SDR 中继、云存档、成就与 Steam Deck 适配） — 依赖「任务 6」，验收见[产品需求](product.md)「规则 9–10」
  - **涉及路径**：`electron/`、`src/net/steam-sdr-transport.ts`
  - **功能规格**：封装 Electron 沉浸桌面窗（屏蔽右键菜单与刷新/缩放快捷键，支持 `F11` 全屏与 `SteamDeck=1` 自适应）与受控窄白名单 `preload` IPC；接入 `steamworks.js` 实现公开 Lobby 列表/建房/加入、SDR 中继传输、本地+Steam Cloud 双轨存档、里程碑成就触发及无 Steam 环境离线平滑降级模式。
  - **验收方式**：`npm run build:electron` 编译输出 `dist-electron/main.cjs` 与 `preload.cjs`，离线单机与平台桥接桩全链路通过。

- [x] 任务 8：Steam 发行打包验收与多语言回归 — 依赖「任务 7」
  - **涉及路径**：`locales/en-US.json`、`package.json`（`electron-builder` 打包配置）、`tests/data-loader.test.ts`
  - **功能规格**：补齐英文词条包 `en-US.json` 并通过 100% 完整性单测与局内热切换视觉回归；配置 `electron-builder` 产出独立可分发 Windows 桌面目录 `release/win-unpacked/WendingYuanying.exe`；执行全量单测、类型检查、千局蒙特卡洛仿真与中文契约注释率核查。
  - **验收方式**：`npm run typecheck`、`npm run export-csv`、`npm test`、`npm run simulate`、`npm run build:steam` 全部通过，独立 `WendingYuanying.exe` 构建落盘就绪。

- [x] 任务 9（v0.2.0 全面升级）：L0–L6 清晰分级分模块重构、Windows 原生分辨率高清 UI、打牌特效/美术热插拔预留、空闲 `0% GPU` 性能调优与客户端瘦身 — 依赖「任务 8」，验收见[项目架构](architecture.md)与[功能模块](modules.md)
  - **涉及路径**：`docs/architecture.md`、`docs/modules.md`、`data/core/`、`data/expansions/manifest.json`、`public/assets/`、`vite.config.ts`、`src/data/asset-resolver.ts`、`src/engine/{core,rules,effects}/`、`src/presentation/{board,vfx,audio}/`、`src/ui/{screens,hud,cards,modals,state,styles}/`、`electron/main.ts`、`electron/preload.ts`、`package.json`
  - **功能规格**：
    1. **L0–L6 分层分模块重构与 DLC 扩展能力**：按牌堆拆分 `data/core/cards/{starter,inner,outer,auction}.json` 并预留 `data/expansions/manifest.json`；将单文件巨型卡牌效果重构为 `src/engine/effects/` 按 `cardId` O(1) 派发的插件注册表；将表现层与界面层彻底拆分为 `board/vfx/audio` 与 `screens/hud/cards/modals/state/styles` 子目录并清理全部旧平铺遗留文件。
    2. **美术零代码热插拔插槽与打牌/选牌特效**：建立 `public/assets/{cards,frames,board,avatars,vfx,audio}` 目录与编译期 `__ASSET_FILES__` 零 404 索引器；实现 5 层 TCG 卡面、扇形邻牌推让、飞剑贝塞尔瞄准虚线、纯 GPU `translate3d` 飞牌流光与四维资源球落点脉冲、阶段聚光灯（`第1步·星图走位` / `第2步·运功博弈`）及未打牌结束回合防呆守卫。
    3. **Windows 系统原生分辨率默认全屏与高清字号**：Electron 启动默认读取 `screen.getPrimaryDisplay()` 以无边框全屏（`fullscreen: true`）1:1 运行于宿主机原生分辨率（`F11` 或顶栏一键切回 `90%` 居中窗口）；引入 `--u` 视口高度等比矢量缩放、`100% / 115% / 130%` 三档字号放大、加大版 `760×760` 星盘（`13px` 粗体地名）及左下 **`2.2×` 零省略号高清悬浮检视器（`CardInspectOverlay`）**。
    4. **性能流畅度与包体积瘦身**：PixiJS `autoStart: false` 引用计数按需唤醒（静态思考期 `0% GPU`）、4K `DPR <= 2.0` 护栏、56 节点预分配粒子对象池、全界面禁用高耗能 `backdrop-filter`、`useSyncExternalStore` 悬停零父树重绘；将前端已打包库移入 `devDependencies` 并配置 `electronLanguages: ["zh-CN", "en-US"]` 与最大压缩。
  - **验收方式**：全工程 73 个 `.ts`/`.tsx` 文件严格满足 `>= 15%` 有效中文注释且 `0` JSX 泄漏；`typecheck`、`export-csv`、`test`、`simulate` 全绿；`1920×1080` 实机浏览器验证字号缩放、飞牌与 `2.2×` 高清大卡浮层 `0` 报错；重打包 `release/win-unpacked` 验证包体积显著下降。

## 最近一次交接

- **做到哪里**：已完成 **v0.2.0（任务 1 ~ 任务 9）** 全量模块化重构、高分屏与打牌特效升级、性能优化及独立客户端瘦身重打包；全工程 **73 个** `.ts`/`.tsx` 源码文件严格满足有效简体中文注释行占比 **`>= 15%`**（`Below 15%: 0`、`JSX leaks: 0`）。
- **实测结果**：
  - `npm run typecheck`：0 错误（覆盖全部 73 个分层重构后的 TS/TSX 模块）；
  - `npm run export-csv`：从分包配表 `data/core/` + `data/expansions/` 聚合导出 `158 + 4 = 162` 张印卡 CSV 零断链；
  - `npm test`：6 个测试套件共 **22 项**核心规则、双语完整性、防透视裁剪、掉线托管与房主迁移测试全部通过（`43ms`）；
  - `npm run simulate`：1,000 局 4 人蒙特卡洛模拟 **`3.74s`** 跑完，**0 死锁**，平均完局 **`15.45 轮`**，6 大流派胜率全部处于 `[15%, 36%]` 健康带；
  - `1920×1080` 高分屏实机浏览器验收：**0 Console Error、0 资源 404**，顶栏无边框全屏/窗口切换、`100% -> 115% -> 130%` 字号循环放大、`第1步 -> 第2步` 阶段聚光灯、手牌飞牌特效及左下 **`2.2×` 高清零截断悬浮大卡检视器** 全部实测通过；
  - 客户端体积瘦身实测（`npm run build:steam`）：
    - 前端构建产物 `dist/`：**`1.09 MB`**（Gzip 后约 `343 KB`）；
    - 游戏业务包 `resources/app.asar`：从 **`93.11 MB` 降至 `1.12 MB`**（**缩减 `98.8%`**）；
    - 多语言包 `locales/`：从 **`41.26 MB` 降至 `0.96 MB`**（**缩减 `97.7%`**）；
    - 独立桌面版总目录 `release/win-unpacked`：从 **`375.19 MB` 降至 `242.91 MB`**（**净减 `132.28 MB`，瘦身 `35.3%`**）。
- **接手动作**：v0.2.0 架构、高分屏视觉、特效预留、性能与体积优化已全部就绪；后续替换正式美术立绘或实录 `.ogg` 音频可直接放入 `public/assets/` 对应子目录（零代码改动即刻生效），新增 DLC 卡包可按 `docs/architecture.md` 指引在 `data/expansions/` 与 `src/engine/effects/` 独立挂载。
