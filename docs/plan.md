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
  - **功能规格**：L0–L6 模块化拆分、零 404 美术插槽、原生全屏与 `2.2×` 高清悬浮检视、空闲 `0% GPU` 按需休眠与客户端体积瘦身（`-132.28 MB`）。
  - **验收方式**：全工程 73 个 TS/TSX 文件 `>= 15%` 有效中文注释；`typecheck`、`export-csv`、`test`、`simulate`、`build:steam` 全绿。

- [x] 任务 10（v0.3.0 核心玩法深度调优）：宗门进出与动态星盘刷新、宗门遁令系统、暗藏纳戒法宝博弈、原位补牌与天道追赶平衡 — 依赖「任务 9」，验收见[产品需求](product.md)与[数值与配表契约](game-data-spec.md)
  - **涉及路径**：`data/core/{realms,map}.json`、`data/core/cards/{inner,outer}.json`、`locales/{zh-CN,en-US}.json`、`src/shared/`、`src/engine/`、`src/ai/`、`tests/`
  - **功能规格**：
    1. 内圈 4 宗门独立闭关（可原地停留 `<=3` 回合、双向进出山门固定限 1 格、入宗补满 1 枚宗门遁令）；外圈 3 坊市按 `3-5-4` 不规则排布，其余 9 格每大轮随机刷 `4 奇遇 + 3 灵草`；内/外圈中央牌列原位补牌。
    2. 新增【宗门遁令】机制（开战前掷 `1D6>=3` 免战突围）及《金蝉护身符》《虚空挪移令》新卡；战斗法宝入槽默认【暗藏纳戒 `❓`】（防客机抓包透视，开战/渡劫翻开）；破财逃脱与遁令逃离均中断元婴护道。
    3. 控速拉长对局厚度至 `16~23 轮`，支持冲关主动选烧灵草抵 3 灵力，实装【前人余韵】大境落后减费与【道首悬赏】以弱胜强灵石奖励。
  - **验收方式**：`npm run export-csv`、`npm test`（含新增遁令/暗藏防透视/原位补牌/动态刷新单测）与 `npm run simulate` 千局模拟全绿（0 死锁，6 流派胜率均衡）。

- [x] 任务 11（v0.3.0 牌桌信息透明与交互升级）：弹窗暂收看桌面、富文本悬停战报、他人法宝/弃牌检视、2D6 滚骰演出与键盘热键 — 依赖「任务 10」
  - **涉及路径**：`src/presentation/`、`src/ui/hud/`、`src/ui/modals/`、`src/ui/screens/GameTable.tsx`
  - **功能规格**：所有博弈弹窗支持一键暂收观察桌面；战报完整记录奇遇选项收益且卡牌/奇遇名可悬停检视；棋盘棋子与头像改用玩家道号简称；顶栏公开展示转职称号并支持点开查看他人法宝（含暗藏纳戒 `❓`）/战利品/公开弃牌堆；右侧功法栏常驻显示升级进度缺口；决斗面板展示 2D6 滚骰动画、五维战力公式明细与精确买命灵石；支持 `1~6 / Space / Tab / ESC / ?` 热键。
  - **验收方式**：`npm run typecheck` 0 错误，局内交互与悬停检视零报错。

- [x] 任务 12（v0.3.0 商业级完整外围系统）：生涯双轨档案、统一设置/ESC 暂停、启动闪屏、太虚主殿、三阶新手引导、藏经阁/道果与天梯烧绳 — 依赖「任务 11」
  - **涉及路径**：`data/core/{tutorials,achievements}.json`、`src/shared/profile.ts`、`src/data/profile-store.ts`、`src/engine/tutorial-controller.ts`、`src/net/`、`scripts/dev-ws-relay.ts`、`electron/`、`src/ui/screens/`、`src/ui/modals/`
  - **功能规格**：实装 `profile_v1.json` + Steam Cloud 生涯档案；三轨音量/后台静音/震屏/跳过 AI 统一设置中心与局内 `ESC` 暂停菜单；水墨闪屏预载 +【太虚主殿 + 择道备战室】（退役 `MainMenu.tsx`）；单机 4 档难度 + 九天劫数词条 + 两段式赛后道果结算；三阶新手引导（4 回合《初入仙门》+ 4 关残局《问道试炼》+ 首遇微提示 +《仙门律典》）；《万象藏经阁》四卷图鉴 +《洞府道果》24 项纯外观成就 +《天机仙榜》20 局战绩；【论道天梯】20s 智能匹配、联机 75s/15s 烧绳保护、4 位私密房码与 6 句国风快捷气泡。
  - **验收方式**：全工程 `.ts`/`.tsx` 文件 100% 满足 `>= 15%` 有效中文注释且 `0` JSX 泄漏；`typecheck / export-csv / test / simulate` 全绿；`1920×1080` 实机巡检 `0` 报错；`npm run build:steam` 确认打包就绪。

- [x] 任务 13（v0.3.1 渐进式信息披露、全游大白话重写、四阶回合指引与窗口分辨率升级）：沉淀行业卡牌 UX 设计规范、彻底消灭公式黑话、构建四阶回合行动罗盘、默认居中窗口与多档分辨率 — 依赖「任务 12」，验收见[交互与白话设计法则](ux-design-laws.md)
  - **涉及路径**：`docs/ux-design-laws.md`、`Memory.md`、`AGENTS.md`、`locales/{zh-CN,en-US}.json`、`src/data/i18n.ts`、`electron/{main,preload}.ts`、`src/ui/state/display-prefs.ts`、`src/ui/hud/{turn-advisor.ts,PhaseSpotlightBanner.tsx,HandFanBar.tsx,CultivationDock.tsx,MarketPanel.tsx,TopSeatsBar.tsx}`、`src/ui/screens/{ModePrepScreen.tsx,GameTable.tsx}`、`src/ui/modals/{SettingsModal.tsx,CleanseDiscardModal.tsx,AuctionModal.tsx,CombatDuelModal.tsx}`、`tests/v03-commercial-systems.test.ts`
  - **功能规格**：
    1. 沉淀《杀戮尖塔》《炉石》《Balatro》三层渐进披露、小学生 2 秒白话门禁、四阶回合感知与窗口人机规范入库。
    2. 全游 6 大流派、56 种卡牌、16 张奇遇、9 阶境界与 16 星宿 100% 大白话重写（清除 `PVP / >= / <= / 战2移1` 缩写黑话）。
    3. 择道备战室新增「30 秒看懂怎么赢」三步横幅、流派新手推荐星级标签，并默认折叠后期转职树与高级种子栏；局内空法宝槽与 0 战利品升级表智能折叠、获战利品后自动展开；首次单机第 1 回合提供 4 步实时指向微气泡。
    4. 构建 `turn-advisor.ts` 四阶回合行动罗盘（切回合中央 1.35s 鎏金横幅 + 顶栏 `⚡ 你的回合` + 可干事项胶囊条 + 9 级差额直算 + 智能下一步建议 + 无事可做自动变翠绿的结束回合按钮）。
    5. 客户端默认开启【居中窗口模式】（避让系统任务栏安全居中），设置中心新增【画面分辨率】切换（默认跟随系统分辨率，支持 `1280×720` ~ `3840×2160`）。
  - **验收方式**：全工程 90 个 `.ts`/`.tsx` 文件 `>= 15%` 有效中文注释；`27/27` 单测（含零黑话门禁与参谋绿灯测试）与千局仿真全绿；实机巡检 `0` 报错；`WendingYuanying.exe` 重打包就绪。

- [x] 任务 14（v0.3.2 全套国风音乐音效压制与七场景动态切歌集成）：7 首无损 WAV 母带无缝循环压制、12 项高保真立体声拟音音效及 `650ms` 跨场景动态交叉淡入淡出 — 依赖「任务 13」
  - **涉及路径**：`public/assets/audio/bgm/*.ogg`、`public/assets/audio/sfx/*.ogg`、`public/assets/README.md`、`src/presentation/audio/audio-bus.ts`、`src/presentation/director.ts`、`src/ui/state/display-prefs.ts`、`src/ui/App.tsx`、`src/ui/screens/GameTable.tsx`、`tests/v03-commercial-systems.test.ts`
  - **功能规格**：将 7 首 `48kHz` 无损修仙配乐（`179.35 MB`）切首尾静音、响度均衡与 `2.2s` 等功率正余弦无缝循环压制为 `10.55 MB` `OGG Vorbis`，配齐 12 项零前导空白高保真音效（含 `your_turn` 回合玉磬与 `auction_bell` 坊市铜锣）；升级 `audio-bus.ts` 实现太虚主殿、藏经阁/备战辅殿、牌桌日常算牌、夺宝对决/坊市竞拍、元婴护道雷劫及终局飞升胜利/道消惜败七大场景 `650ms` 自动平滑切歌，默认开启配乐。
  - **验收方式**：全工程 90 个 `.ts`/`.tsx` 文件 `>= 15%` 有效中文注释；`npm run typecheck`、`npm test`、`npm run build:steam` 全绿。

- [x] 任务 15（v0.3.2「仙山云海 · 天青碧玉」全局界面换肤与 80 张明亮国风卡通全立绘集成）：全量 80 张 `.webp` 高清美术满配落盘、天青碧玉通透面板与 16 张奇遇 `4:3` 情景插画全接入 — 依赖「任务 13」
  - **涉及路径**：`public/assets/board/*.webp`（3 张）、`public/assets/avatars/*.webp`（6 张）、`public/assets/cards/*.webp`（71 张）、`public/assets/README.md`、`src/data/{asset-resolver,profile-store}.ts`、`src/presentation/board/{board-geometry,pixi-board,canvas2d-fallback}.ts`、`src/ui/styles/xianxia-theme.css`、`src/ui/{App.tsx,cards/CardInspectOverlay.tsx,screens/CompendiumScreen.tsx,modals/EncounterModal.tsx}`
  - **功能规格**：告别早期暗黑底色，升级为「仙山云海 · 天青碧玉」通透面板配暖金描边；落盘 `compass_bg / hub_bg / table_bg` 三大全景星盘图、6 大流派明亮卡通头像、55 张不重复主牌及 16 张大荒奇遇 `4:3` 情景插画（总计 **80 张 `.webp`，仅 `3.74 MB`**，画内零文字零边框），WebGL 与 Canvas 2D 双渲染器同构适配。
  - **验收方式**：80 张 `.webp` 与 19 项 `.ogg` 零 404 加载；`90/90` 模块中文注释率 `>= 15%`；`typecheck`、`27/27` 单测与 `npm run build:steam` 全绿。

- [x] 任务 16（v0.3.3 星盘棋盘字号与节点圆盘随全局倍率联动缩放）：WebGL 与 Canvas 2D 双渲染器字号及防溢出圆盘联动 `100% / 115% / 130%` 全局倍率 — 依赖「任务 15」
  - **涉及路径**：`src/presentation/board/{board-geometry,pixi-board,canvas2d-fallback}.ts`、`src/ui/screens/GameTable.tsx`、`tests/v03-commercial-systems.test.ts`
  - **功能规格**：新增 `computeBoardTypographyMetrics` 与 `readActiveBoardFontZoom`，使星盘 16 节点地名（`13.5px -> 15.5px -> 17.6px`）、编号副标、阵心圆章、灵草/奇遇光珠、4 字拍卖宝船木牌与修士道号棋子随 `--ui-zoom` 等比放大，同时按空间弦距不重叠上界同步微扩节点圆盘与命中热区，彻底消除大字模式下棋盘字号不生效及文字冲出圆框的问题。
  - **验收方式**：`90/90` 模块中文注释率 `>= 15%`；`28/28` 自动化测试（含 130% 特大倍率欧氏距离不重叠断言）与 `npm run build:steam` 全绿。

- [x] 任务 17（v0.3.4 更名《修仙第一步》、七大境二十一阶厚积薄发连升、强锁步全盘聚光新手引导、星盘头像棋子放大与右栏零滚动重构） — 依赖「任务 16」
  - **涉及路径**：`package.json`、`index.html`、`electron/main.ts`、`data/core/{realms,tutorials}.json`、`locales/{zh-CN,en-US}.json`、`src/shared/{types,actions}.ts`、`src/data/loader.ts`、`src/engine/{index,tutorial-controller,core/state-utils,rules/breakthrough,rules/combat-snatch}.ts`、`src/ai/evaluator.ts`、`src/presentation/{director.ts,audio/audio-bus.ts,board/{board-geometry,pixi-board,canvas2d-fallback}.ts}`、`src/ui/{App.tsx,styles/xianxia-theme.css,state/inspect-context.tsx,cards/{CardView,CardInspectOverlay}.tsx,hud/{MarketPanel,CultivationDock,HandFanBar,ChronicleLog,TutorialSpotlightOverlay,turn-advisor}.tsx,modals/{TribulationVictoryModal,CombatDuelModal,EncounterModal,RulebookModal,CreditsModal}.tsx,screens/{BootSplashScreen,GameTable,TutorialTrialScreen,CompendiumScreen,ModePrepScreen}.tsx}`、`tests/{data-loader,engine-realm-lineage,engine-combat-auction,v03-commercial-systems}.test.ts`
  - **功能规格**：
    1. **解绑境界正式定名《修仙第一步》**：窗口标题、主殿门匾、启动屏、律典与终局凯旋横幅统一更名为《修仙第一步》（`First Step to Immortality`）。
    2. **七大境 × 前中后期 = 21 阶连续突破（厚积薄发）+ 战术留牌**：扩充为【练气 → 筑基 → 结丹 → 元婴 → 化神 → 婴变 → 问鼎】共 21 阶，前期仅需 `2~3` 灵力即可频繁体验小步升级快感，且**大小境界均允许同回合无限次连续突破**；新增手牌右上角 `📌 留牌`（`END_TURN.keepCardInstanceId`），允许保留 1 张好牌跨回合凑 6 张牌爆发。
    3. **新手引导重做与双 BGM 叠音根治**：修复 `audio-bus.ts` 极速切场景时异步解码导致双 BGM 混叠的竞态；将硬编码错误地名“苍梧山门”改为动态读取语言包真实地名“青云山门”；新增开场「10 秒看懂基本游玩逻辑」三图弹窗，并将《初入仙门》升级为 **7 步强锁步（`filterTutorialLegalActions`）+ 牌桌 6 大功能区聚光高亮（`.tut-focus-*`）** 全流程实操教学，彻底消除第 2 步无限打牌循环。
    4. **放大星盘与人物头像棋子 + 右栏一屏零滚动**：压缩右栏（`486u -> 364u`）与底栏（`212u -> 166u`）使中央大转盘放大约 38%；星盘人物棋子升级为带流派卡通头像、黑底金框铭牌与本地玩家头顶 `★我` 金冠底座；右栏仙市改为 `88u` 微缩牌面、法宝栏改为单行横向图标槽、剑诀功法改为单行图标+基础信息条（完整说明均由鼠标悬停左下 2.2× 高清大卡即时呈现，右栏 100% 零滚动）。
    5. **全源码零黑话门禁**：彻底清除所有弹窗、战报导演、图鉴与律典中残余的 `2D6>=2`、`1D6>=3` 等公式黑话，并写入自动化源码扫描单测。
  - **验收方式**：`90/90` 模块中文注释率 `>= 15%`（`0` JSX 泄漏）；`typecheck` 0 错误；`30/30` 自动化测试全绿；1,000 局蒙特卡洛模拟 `0` 死锁（平均 `20.55` 轮，6 流派胜率 `17.6% ~ 31.8%`）；`npm run build:steam` 重打包就绪。

- [x] 任务 18（v0.3.5 六色稀有度同源统一、四大标准卡牌分类、五态国风游戏鼠标指针、古风留牌玉印、引导目标放大闪烁与宋韵高级感双背景实装） — 依赖「任务 17」
  - **涉及路径**：`public/assets/board/{hub_bg,table_bg}.webp`、`locales/{zh-CN,en-US}.json`、`data/core/tutorials.json`、`data/csv/*.csv`、`src/data/asset-resolver.ts`、`src/engine/tutorial-controller.ts`、`src/presentation/board/{board-geometry,pixi-board,canvas2d-fallback}.ts`、`src/ui/{App.tsx,styles/xianxia-theme.css,state/inspect-context.tsx,cards/{CardView,CardInspectOverlay}.tsx,hud/{MarketPanel,CultivationDock,HandFanBar,ChronicleLog,turn-advisor}.tsx,modals/{AuctionModal,RulebookModal}.tsx,screens/{GameTable,CompendiumScreen,ModePrepScreen,TutorialTrialScreen}.tsx}`、`tests/v03-commercial-systems.test.ts`
  - **功能规格**：
    1. **消除冗余颜色词**：全库清除“蓝灵力/紫法力/绿灵草/金灵石/红框妖兽”等冗余颜色前缀，统一为清爽专业的【灵力 / 法力 / 灵石 / 灵草】。
    2. **六色稀有度（`白 → 绿 → 蓝 → 紫 → 金 → 红`）全位置同源一致 + 四大标准分类**：新增全局唯一视觉真源 `resolveCardVisualMeta`，使手牌、商店微缩牌、已装备法宝槽、战报词条、藏经阁及悬停 2.2× 大卡 100% 保持同框同色（彻底根治“手牌紫色、悬停变蓝色”）；统一常驻展示 `📜 法术（含本命法术）`、`🔄 循环法宝`（直观循环图标）、`🔥 消耗秘宝`、`👹 妖兽` 四大分类徽章，右上角采用日常直观符号 `🛒 4灵 / ⚔️ 2法 / 🔨 3石`（手牌区隐藏买价防误导）。
    3. **五态国风游戏鼠标指针与全态势卡牌物理反馈**：定制仙简默认、灵指点选、古铜钱买牌、赤金飞剑讨伐、琉璃灵眸检视五款硬件 SVG 光标（DOM 与 WebGL 星盘同构）；未满足条件的商店牌悬停同样轻盈上浮并在左下大卡提示差额，点击给予轻柔摇头微反馈。
    4. **古风封灵留牌玉印与引导目标放大闪烁**：以温润内敛的古风圆形「留」字玉印（`.xx-hold-seal-btn`）替代突兀的 `📌` 图钉；新手引导直接对当步真正要点击的目标按钮、卡牌及星盘节点施加周期性放大弹跳（`scale 1.0 -> 1.085~1.13`）与金白高频闪烁光环。
    5. **宋韵高级感双背景落盘与打包路径修复**：生成并压制宋韵深墨青玉乌木星轨牌桌背景（`table_bg.webp`）与山间木阁云海主殿背景（`hub_bg.webp`），修复 `App.tsx` 打包后 CSS 变量相对路径多拼一层 `assets/` 导致背景 404 回退纯色的缺陷。
  - **验收方式**：`90/90` 模块中文注释率 `>= 15%`（`0` JSX 泄漏）；`typecheck` 0 错误；`31/31` 自动化测试全绿；`npm run build:steam` 重打包 `WendingYuanying.exe` 就绪。

- [x] 任务 19（v0.3.6 战术留牌权威过回合修复、战利品用途闭环可视化、三大分类统一、无歧义费用全称与夺宝三结局战果演出升级） — 依赖「任务 18」
  - **涉及路径**：`locales/{zh-CN,en-US}.json`、`data/csv/*.csv`、`src/shared/events.ts`、`src/data/asset-resolver.ts`、`src/engine/{index,rules/combat-snatch,rules/monster-lineage}.ts`、`src/ai/evaluator.ts`、`src/presentation/{director.ts,vfx/card-flight.ts}`、`src/ui/{styles/xianxia-theme.css,cards/{CardView,CardInspectOverlay}.tsx,hud/{CultivationDock,HandFanBar}.tsx,modals/CombatDuelModal.tsx,screens/{GameTable,CompendiumScreen}.tsx}`、`tests/v03-commercial-systems.test.ts`
  - **功能规格**：
    1. **修复战术留牌无法结束回合 Bug**：在 `getLegalActions`（`TURN_ACTION`）中显式枚举无留牌与保留任一手牌 `keepCardInstanceId` 的 `END_TURN` 合法动作，并在 `HandFanBar.tsx` 直接匹配原引用派发，彻底打通 `RoomController.handlePlayerAction` 权威 JSON 白名单校验。
    2. **妖兽战利品（功法经验 + 玄铁/妖丹/灵蕴）用途透明化与飞入特效**：妖兽牌面与悬停大卡改用零黑话大白话直指“用于右下角【职业功法】升级与转职”；斩妖瞬间发射 `🏆 功法材料` 金印流光飞入右下 `lineage-dock` 并点亮脉冲；右下单行职业功法条内联显示升级材料进度（保持右栏 100% 零滚动），天机战报同步打印灵石+功法材料收获。
    3. **移除悬停仙市卡牌跨屏箭头 & 升级无歧义双字费用全称**：移除 `CardView.tsx` 悬停妖兽卡从法力球拉出的跨屏虚线箭头；右上角费用角标由单字 `灵/法/石` 全面升级为无歧义双字 **`🛒 4灵力 / ⚔️ 2法力 / 🔨 3灵石`**。
    4. **三大标准分类统一（功法 / 法宝 / 妖兽）**：将原“法术”改为更贴合修仙语境的“功法”，并取消 `循环法宝 / 消耗秘宝` 顶层拆分，全游戏卡牌简化为 **`📜 功法`（含本命功法）、`🔮 法宝`、`👹 妖兽`** 三大核心分类（藏经阁筛选栏与多语言 `typeLabel` 同步简化）。
    5. **夺宝三结局战报 100% 闭环 & 2.6s 高潮战果揭晓金榜**：扩展 `COMBAT_CONCLUDED` 与 `ESCAPE_TOKEN_USED` 携带 `combatKind` 和 `snatchCardId`，在 `director.ts` 完整播报夺宝三结局（横刀截胡 / 护宝反杀 / 遁令保宝，均带六色稀有度可悬停《卡名》）；夺宝询问窗增加双方公开保底战力对比与暗藏纳戒预警，决斗台中央陈列《争夺重宝赌注条》，决斗结束弹出 **2.6s 高潮战果金榜**（支持点击即关）；适度激活普通及以上难度 AI 对外圈中高阶重宝的夺宝积极性。
  - **验收方式**：`90/90` 模块中文注释率 `>= 15%`（`0` JSX 泄漏）；`typecheck` 0 错误；`32/32` 自动化测试全绿；1,000 局蒙特卡洛模拟 `0` 死锁（平均 `20.88` 轮，6 流派胜率 `17.1% ~ 32.4%`）；`npm run build:steam` 重打包 `WendingYuanying.exe` 就绪。

- [x] 任务 20（v0.3.7 全仓代码深度体检修复与 7 项围桌沉浸式界面升级） — 依赖「任务 19」
  - **涉及路径**：`index.html`、`package.json`、`electron/{main,preload,steam-bridge}.ts`、`scripts/dev-ws-relay.ts`、`data/core/achievements.json`、`data/csv/*.csv`、`locales/{zh-CN,en-US}.json`、`src/shared/{types,events,transport,profile}.ts`、`src/data/{i18n,profile-store}.ts`、`src/engine/{index,tutorial-controller,core/{state-utils,view-projection,pending-choices},rules/{breakthrough,combat-snatch,auction,monster-lineage},effects/{registry,wild-auction-effects,encounter-effects}}.ts`、`src/ai/{index,evaluator}.ts`、`src/net/{room-controller,local-transport,dev-ws-transport,steam-sdr-transport}.ts`、`src/presentation/{director,audio/audio-bus,vfx/{card-flight,stage-vfx},board/{pixi-board,canvas2d-fallback}}.ts`、`src/ui/{App.tsx,styles/xianxia-theme.css,cards/{CardView,CardInspectOverlay}.tsx,hud/{TopSeatsBar,PhaseSpotlightBanner,MarketPanel,CultivationDock,HandFanBar,ChronicleLog,turn-advisor}.tsx,modals/{ModalRouter,PauseMenuModal,CombatDuelModal,TribulationVictoryModal,AuctionModal,CleanseDiscardModal,EncounterModal,RulebookModal,CreditsModal,PlayerInspectModal,SettingsModal}.tsx,screens/{GameTable,TutorialTrialScreen,LobbyBrowser,RankedMatchScreen,CompendiumScreen,ModePrepScreen,MainHubScreen}.tsx}`、`tests/*.test.ts`
  - **功能规格**：
    1. **规则引擎与权威输入强校验修复**：导出同源算费函数（购牌/斩妖/主动挑战/突破/起拍底价/竞拍实付/天劫动态门槛）；修复《斩妖剑气》全回合前后双向斩妖奖石、《九窍蕴灵玉》跨连升减费清零、15+ 战利品极小组合回溯防截断、器修坊市拍法宝减费、外圈满员遁令防碰撞、战败回宗重置闭关计数、暗翻奇遇事件流防泄漏，并在 `applyAction` / `upgradeLineage` / `pending-choices` 补齐防伪造硬校验。
    2. **AI 算路修复与联机反作弊加固**：修复 AI 乱烧《东皇残钟》、先烧草后打免费牌与空放《九窍玉》缺陷；联机开启主机 CSPRNG 熵混入防开局种子推演，中继托管剥离 `MigrationCheckpoint` 防顺位客机 F12 透视，跨房主迁移延续预断线客机 30s 托管计时，并在 `DevWsTransport / SteamSdrTransport / dev-ws-relay` 实施严格发送方与单调 `stateVersion` 鉴权。
    3. **生涯存档幂等防刷分、桌面安全沙盒与 Steam Overlay 修复**：修复教学关与重复 `matchId` 刷成就/经验漏洞，实现跨端对称单调并集合并（覆盖全部四类外观与图鉴计数）及 `recordCardDiscovered` 写盘节流；在 `app.whenReady()` 前激活 `electronEnableSteamOverlay(true)`，开启渲染层 `sandbox: true`、严格 CSP（接入 `pixi.js/unsafe-eval` 兼容包）、打包态禁用 DevTools、原子临时文件落盘与 `F11` 全屏状态双向同步。
    4. **落地用户指定的 7 项围桌沉浸式 UI/UX 升级**：① 彻底删除 `renderSwordTargetArc` 全部跨屏虚线引导箭头；② 将修士角色名牌移至星盘地图左右两侧顺时针围桌排布（零遮挡节点），并将全界面单字缩写（`石/草/令/手/宝/弃/经`）全部改为完整双字名称；③ 仙市标题精简为单行不换行的 `仙市商店`；④ 右上角移除字号/全屏/语言/倍速冗余按钮，仅保留单一 `☰ 菜单`；⑤ 暂停菜单选项统一为工整对齐的四字文案（`继续游戏 / 系统设置 / 游戏规则 / 重新开局 / 返回主殿 / 退出游戏`）；⑥ PK 对决、杀人夺宝与遁令脱身战果揭晓金榜延长至 `6.0s`；⑦ 天机战报扩容至 `300` 条，最新战况置顶并在新战报写入时自动复位 `scrollTop = 0`。
    5. **表现层内存安全与全双语补齐**：修复 `PixiStarBoard` 重绘时不误毁共享立绘纹理并彻底释放 `Text/Graphics` 显存、交互式法宝献祭勾选清单替代 `2^N` 按钮爆炸、暂收卷轴保留多选草稿态，以及补齐全部弹窗与战报导演的 `en-US` 双语支持。
  - **验收方式**：`90/90` 模块中文注释率 `>= 15%`（`0` JSX 泄漏）；`typecheck` 0 错误；`39/39` 自动化测试全绿；1,000 局蒙特卡洛模拟 `0` 死锁（平均 `20.79` 轮，6 流派胜率 `17.1% ~ 32.2%`）；`npm run build:steam` 重打包 `WendingYuanying.exe` 就绪。

- [x] 任务 21（v0.3.8 二轮审查缺陷清零、流派心法消歧、八步跨回合洗牌序章、零桌游基础牌袋循环图解与跨回合路线规划导航） — 依赖「任务 20」
  - **涉及路径**：`index.html`、`vite.config.ts`、`package.json`、`electron/{main,preload,steam-bridge}.ts`、`data/core/tutorials.json`、`data/csv/*.csv`、`locales/{zh-CN,en-US}.json`、`src/shared/events.ts`、`src/data/profile-store.ts`、`src/engine/{index,tutorial-controller,rules/{breakthrough,auction,map-logic},effects/starter-sect-effects}.ts`、`src/ai/evaluator.ts`、`src/net/{local-transport,steam-sdr-transport}.ts`、`src/presentation/{director.ts,vfx/card-flight.ts,board/{board-geometry,pixi-board,canvas2d-fallback}.ts}`、`src/ui/{App.tsx,state/inspect-context.tsx,cards/CardInspectOverlay.tsx,hud/{HandFanBar,TopSeatsBar,PhaseSpotlightBanner,turn-advisor,CultivationDock,MarketPanel}.tsx,modals/{DeckPileModal,CleanseDiscardModal,TribulationVictoryModal,RulebookModal,CombatDuelModal,CreditsModal}.tsx,screens/{GameTable,RankedMatchScreen,CompendiumScreen,MainHubScreen,LobbyBrowser}.tsx}`、`tests/{net-multiplayer-migration,v03-commercial-systems}.test.ts`
  - **功能规格**：
    1. **二轮全仓审查缺陷清零**：修复 `SteamSdrTransport` 3~4 人局非继承席位在 `latestCheckpoint === null` 时拒收新房主同步包的故障（缓存公开 `latestSeats` 独立推演继承顺位）；修复 `src/ai/evaluator.ts` 三处实战估值盲区（非练气前期 `daoBase === 1` 重伤致死漏判、`COMBAT_REACT` 攻守角色布尔参数传反及同境守方平局稳赢防浪费、空法宝槽有免费武器先穿再发起挑战）；改为由 `vite.config.ts` 构建插件仅在 `vite build` 生产产物注入严格 CSP（解除对 `npm run dev` React HMR 内联脚本的误拦）；将单机秘境（`'solo'`）与天梯 AI 补位局（`'ranked'`）拆分为物理隔离双存档槽并在天梯页提供独立断点续战横幅；收紧 `ACH_NAKED_TRIBULATION`（「身外无物」）仅在未用东皇钟、未献祭法宝且场上 0 法宝时解锁；导出 `computeTribulationFixedBonus` 统一天劫固加计算；心法升级/魔修祭炼按钮明示具体被消耗的战利品；二次确认过回合按钮显示具体保留《卡名》；移除联机离线提示中的开发者命令 `npm run dev:relay`。
    2. **「流派心法」术语消歧与阵符修温和补强**：保留顶层三大卡牌分类 **`📜 功法`、`🔮 法宝`、`👹 妖兽`** 不变，将右下职业被动升级系统与妖兽掉落全面改称 **`流派心法 / 心法材料 / 心法经验`**（`Heart Art / Heart Art Trophy / Heart Art Exp`）；将阵符修初始本命卡 `sig_zhen`（《卜算天机》）产出由 `+1 灵力` 温和上调为 **`+2 灵力`**（仍抽 1 弃 1）。
    3. **《初入仙门》升级为 8 步跨回合洗牌闭环**：在第 6 步连破两阶入筑基前期后，新增第 7 步引导点击【结束回合】亲历对手行动、空抽牌堆自动重洗弃牌堆（把刚从商店买进弃牌堆的《五气朝元功》洗入第 2 轮 5 张新摸手牌！）并再走 1 步至 `O-2 百草灵涧`，第 8 步掌门灌顶渡劫飞升。
    4. **面向零卡牌桌游基础玩家的「循环摸牌袋」自解释引导**：左下三枚牌堆按钮升级为双行白话胶囊（`抽牌堆 · 待摸的牌` / `弃牌堆 · 打完/新买↺` / `已删牌 · 永久移除`，抽空时高亮 `摸空待洗!`），悬停即刻在左下 `2.2×` 浮层展开三步循环流程图解；`DeckPileModal` 升级为三页签自由切换 + 循环总牌数分母公示；仙市买牌副标、洗髓弹窗、删牌飘字与规则书第一章同步加入零术语大白话说明。
    5. **每次步数拆解、地形红利/禁忌与跨回合长线走位导航**：在 `map-logic.ts` 导出无状态纯函数 `computePlayerMoveBreakdown`、`computeNextMarketBoatEta` 与 `analyzeBoardRouteForPlayer`；两侧角色名牌常驻显示 `👣 X步`（悬停拆解心法+元婴+法宝加成与进出山门固定 1 步铁律）；顶栏宝船常驻显示 `（再 K 回抵 [坊市] 开拍）`，走棋阶段展开步数边界胶囊与带 `步数 + 地形特权 + 场上资源 + 对手预警` 的去处按钮；星盘可达节点渲染底部居中 `闭关 / 1步 / 2步` 药丸角标与宝船 `↻` 顺时针航向；悬停星盘任一星宿在左下 `2.2×` 大卡直显跨回合预计到达回合数、最短路径链、四大地形要点/隐藏禁忌与 1 格挑战/2~3 格夺宝态势预警；`turn-advisor.ts` 新增抢坊市东道主、跨回合追草与 0 遁令靠山门三条长线走位建议。
  - **验收方式**：`90/90` 模块中文注释率 `>= 15%`（`0` JSX 泄漏）；`typecheck` 0 错误；`42/42` 自动化测试全绿；1,000 局蒙特卡洛模拟 `0` 死锁（平均 `20.59` 轮，6 流派胜率 `17.3% ~ 29.0%`，其中阵符修 `25.8%`）；`npm run build:steam` 重打包 `WendingYuanying.exe`（`v0.3.8`）就绪。

## 最近一次交接

- **做到哪里**：已完成 **v0.3.8 二轮审查缺陷清零、流派心法消歧、八步洗牌序章、零基础牌袋循环与跨回合路线规划导航（任务 1 ~ 任务 21）**；全工程 **90 个** `.ts`/`.tsx` 文件 100% 满足有效简体中文注释行占比 **`>= 15%`**（受 `tests/v03-commercial-systems.test.ts` 自动化门禁守护）。
- **实测结果**：
  - `npm run typecheck`：0 错误；
  - `npm run export-csv`：`158 + 4 = 162` 张印卡 CSV 零断链更新；
  - `npm test`：7 个测试套件共 **42 项**自动化测试全部通过（新增 4P SDR 无检查点席位顺位迁移、AI 三大实战估值修复、8 步序章跨回合洗回新买卡、跨回合 BFS 路线与宝船航期、阵符修 `sig_zhen` +2 灵力、单机/天梯双存档槽隔离、「身外无物」防误解锁及全仓中文注释率门禁）；
  - `npm run simulate`：1,000 局 4 人蒙特卡洛模拟 `0` 死锁，平均完局 `20.59` 轮，6 大流派胜率全部落入健康区间（剑 `29.0%`、丹 `27.8%`、阵 `25.8%`、体 `25.0%`、魔 `25.0%`、器 `17.3%`）；
  - Steam 独立桌面版最新构建（`npm run build:steam`）：`dist/index.html` 生产期自动注入严格 CSP（源码 `index.html` 保持开发态 HMR 畅通），`release/win-unpacked/WendingYuanying.exe` 已重打包更新至 `v0.3.8`。
- **接手动作**：v0.3.8 全部修复、零基础牌袋循环引导与长线走位导航已完成全量测试、千局模拟、注释门禁及桌面打包验证，并已提交同步至 `origin/main`；后续任务建议开启新会话从 `main` 最新提交接力。
