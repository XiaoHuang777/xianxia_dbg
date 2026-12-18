# 功能模块与后续 AI 扩展指南

## L0 & L1：跨层强类型契约、分包配表与美术资源寻址模块

- **对应目录**：`src/shared/`、`src/data/`、`data/core/`、`data/expansions/`、`locales/`、`public/assets/`、`scripts/export-csv.ts`
- **职责**：
  1. `src/shared/`：定义零依赖强类型契约（`FullGameState`、`PlayerView`、`GameAction`、`GameEvent`、`GameTransport`）。
  2. `src/data/loader.ts`：自动聚合 `data/core/`（含分表 `cards/starter|inner|outer|auction.json`）及 `data/expansions/manifest.json` 登记的扩展包，执行跨表外键与印张张数完整性校验。
  3. `src/data/i18n.ts`：运行时热切换 `zh-CN / en-US` 并执行 100% 词条覆盖核验。
  4. `src/data/asset-resolver.ts`：统一管理全量 **80 张 `.webp` 美术资产**（55 张不重复主牌 + 16 张奇遇 `4:3` 插画、6 大流派卡通头像、`compass_bg / hub_bg / table_bg` 三大底图）、**六色稀有度（`白→绿→蓝→紫→金→红`）与三大标准分类（`📜 功法 / 🔮 法宝 / 👹 妖兽`）唯一视觉真源 `resolveCardVisualMeta`**、无歧义双字费用角标 `formatCardActionCostSymbol`（`🛒 4灵力 / ⚔️ 2法力 / 🔨 3灵石`）以及五态国风 SVG 鼠标指针 `GAME_CURSORS`，严禁产生运行时 `404` 或跨区域变色。
  5. `src/data/profile-store.ts`：统一托管生涯道果档案（`profile_v1.json` + Steam Cloud / `localStorage` 双写），含图鉴已识破卡牌、24 项成就进度、解锁外观（称号/卡背/头像框/棋子光环）、论道天梯段位与最近 20 局 `Seed` 战绩。
- **后续 AI 扩展接缝**：新增扩展卡包时，在 `data/expansions/` 下放入新 JSON 并在 `manifest.json` 注册即可被加载器与 CSV 导出工具自动识别。

## L2：纯逻辑规则引擎与插件化卡牌效果模块

- **对应目录**：`src/engine/`（细分为 `core/`、`rules/`、`effects/` 三级子目录及 `tutorial-controller.ts`）
- **职责**：
  - `index.ts`：引擎唯一对外门面（支持可选 `challengeModifiers` 驱动九天劫数进阶词条，导出同源算费函数 `getBuyCardQiCost / getMonsterManaCost / getAttackManaCost / computeBreakthroughRequirement / computeAuctionBasePrice / computeActualAuctionPayment / computeTribulationTargetScore`，并在 `TURN_ACTION` 完整枚举无留牌与携带 `keepCardInstanceId` 的 `END_TURN` 供权威门禁校验）。
  - `tutorial-controller.ts`：基于 `data/core/tutorials.json` 编排序章 **7 步强锁步全盘聚光 + 目标放大闪烁实操局《初入仙门》** 与 4 关残局《问道试炼》。
  - `core/`：确定性 `SeededRng`、20 倍极速扁平深拷贝 `fastCloneFullState`、**原位槽位补牌**与法宝槽容量原语、LIFO 二次选择挂起栈、`projectPlayerView`（对他人暗手牌及**未亮明的暗藏纳戒战斗法宝 `concealed`** 严格脱敏裁剪）与存档序列化。
  - `rules/`：双环独立宗门（双向单步进出、入宗补满 1 枚宗门遁令、至多 3 回合原地闭关）与外圈每大轮动态刷 4 奇遇 + 3 灵草、**七大境二十一阶厚积薄发连续突破**（主动烧草抵 3 灵力 + 前人余韵追赶减费 + 破财/遁令均中断护道）、外圈斩妖双分支公开转职、宗门遁令突围 + 道首悬赏与双骰决斗、万宝楼船 **`3 - 5 - 4` 不规则坊市周期**。
  - `effects/`：**插件式卡牌与奇遇效果注册表**（含令牌功法《金蝉护身符》与法宝《虚空挪移令》）。
- **后续 AI 扩展接缝**：新增新流派功法、新法宝或新奇遇时，只需在 `src/engine/effects/` 下新建一个效果注册文件并调用 `registerSpellEffects(...)` / `registerTreasureEffects(...)`，无需触碰 `index.ts` 主状态机。

## L3：零透视 AI 决策与千局蒙特卡洛模拟模块

- **对应目录**：`src/ai/`、`scripts/simulate.ts`
- **职责**：基于脱敏后的 `PlayerView` 与 VU 价值锚点，实现 `ascension / aggressor / alchemist / collector` 四种策略人格 × **四档难度阶梯（初窥门径简单免夺宝 / 江湖历练标准 / 大荒争锋困难集火控草 / 九天劫数进阶）**，同时驱动单机 AI、天梯拟真补位、联机掉线托管及千局平衡回归。

## L4：联机权威房间、房主迁移与多通道传输模块

- **对应目录**：`src/net/`、`scripts/dev-ws-relay.ts`
- **职责**：`RoomController` 唯一持有权威状态、白名单核验动作（越权或竞态过期动作回推 `actionRejected` 自愈快照）、开启联机真随机熵混入防种子剧透、仅向顺位继承人（中继模式由服务端托管剥离）下发迁移检查点、管理 30 秒断线宽限期（跨房主迁移延续倒计时）、**联机 75s/15s 烧绳超时自动安全放行**与 **6 句国风快捷互动气泡（3s 冷却）**；支持公开房间、**4 位口令私密好友房**与论道天梯 20 秒双保险匹配。

## L5：按需休眠星图舞台、对象池特效与飞牌视听引擎模块

- **对应目录**：`src/presentation/`（细分为 `board/`、`vfx/`、`audio/` 与 `director.ts`）
- **职责**：
  - `board/`：`PixiJS v8` 星图罗盘（同构挂载 `compass_bg.webp` 青玉祥云八卦底盘、随 `100%/115%/130%` 字号等比缩放的星宿地名、**流派卡通头像棋子** + 可穿戴底座光环 + 引导目标脉冲放大闪烁 + 外圈动态奇遇迷雾 `❓`/灵草 `🌿` 标记 + 空闲 `0% GPU` 待机）及 `canvas2d-fallback.ts`。
  - `vfx/`：`stage-vfx.ts` 固定容量粒子池（支持设置中开关震屏）；`card-flight.ts` 纯 GPU 合成层飞牌轨迹与**斩妖 `🏆 功法材料` 飞入右下职业功法槽脉冲特效**。
  - `audio/`：`Howler.js` 三轨独立音量总线（默认开启 BGM，支持主殿/辅殿/牌桌/对决竞拍/护道雷劫/夺魁/惜败 **7 场景 `650ms` 交叉淡入淡出动态切歌** 与含 `your_turn` / `auction_bell` 在内的 **12 项高保真立体声短音效** + 切后台自动静音）。
  - `director.ts`：顺序消费 `GameEvent[]`，输出**包含奇遇具体分支、斩妖灵石与功法材料收获、以及夺宝全部三结局（横刀截胡 / 护宝反杀 / 遁令保宝）的富文本可悬停天机战报**。

## L6：商业级全生命周期界面、可折叠弹窗与高清检视模块

- **对应目录**：`src/ui/`（细分为 `state/`、`screens/`、`hud/`、`cards/`、`modals/`、`styles/`）
- **职责**：
  - `screens/` & `styles/`：统一采用**宋韵深墨青玉乌木茶案（`table_bg.webp`）+ 山间木阁水墨云海（`hub_bg.webp`）**高级感桌面背景与五态国风硬件光标；`BootSplashScreen` → `MainHubScreen`（太虚主殿）→ `ModePrepScreen` → `TutorialTrialScreen` / `CompendiumScreen`（三大标准分类 `📜功法 / 🔮法宝 / 👹妖兽` 筛选与 16 奇遇插画全览）/ `ProfileDaoScreen` / `MatchHistoryScreen` / `RankedMatchScreen` / `LobbyBrowser` → `GameTable`（星盘左右双侧围桌席位 `BoardSideSeats`、右上唯一 `☰ 菜单` 与四字对齐暂停菜单、**6.0s 夺宝/对决/遁令高潮战果揭晓金榜**与实战首遇锦囊）。
  - `hud/` & `modals/`：`turn-advisor.ts` + `PhaseSpotlightBanner` 构成**四阶回合行动罗盘**（内嵌轮次、拍卖宝船方位与联机烧绳/传音，联动 `HandFanBar` 古风「留」字玉印与无事可做自动变翠绿的结束回合按钮）；右栏 `MarketPanel`（单行 `仙市商店` 标题、`88u` 微缩牌面，全态势悬停微抬与同源折后费用回显）+ `CultivationDock`（21 阶连续突破、单行法宝槽与单行内联升级材料进度的职业功法条）+ `ChronicleLog`（300 条自动置顶天机战报）实现 **100% 一屏零滚动**；`TribulationVictoryModal` 提供交互式法宝献祭勾选台，`CombatDuelModal` 提供夺宝前双方保底战力对比、对决台赌注重宝展示及全弹窗共用的**【暂收卷轴】**（折叠期间保留多选草稿态）。

## 桌面宿主与自动化测试模块

- **对应目录**：`electron/`、`tests/`
- **职责**：
  - `electron/`：默认启用**居中窗口模式（避让系统任务栏安全居中）且分辨率默认与系统一致**，支持在设置内切换 `1280×720 ~ 3840×2160` 多档分辨率或按 `F11` 一键切无边框全屏；通过窄白名单 `preload` IPC 桥接 `steamworks.js` 与双轨存档。
  - `tests/`：在公共接缝验证配表完整性、双语零公式黑话门禁、10 条核心规则、防透视视野裁剪、四阶回合参谋、七场景音频无头安全与联机掉线/房主迁移。
