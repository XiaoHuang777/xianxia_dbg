# 《问鼎元婴》热插拔美术与音频资源仓规范（`public/assets/`）

本目录与业务代码完全解耦，采用构建期静态清单（`asset-resolver.ts`）零 404 索引机制。**当前全量 80 张 `.webp` 明亮国风卡通高清美术（共 `3.74 MB`）与全套 19 项 `.ogg` 国风配乐/立体声音效（共 `10.67 MB`）已 100% 满配就绪；后续替换任意单张插画或单首曲目只需覆盖同名文件即可生效。**

---

## 1. 目录槽位、命名契约与实装清单

| 子目录 | 命名规则（`<id>` 对应 `data/` 配表主键） | 推荐规格与美术准则 | 当前实装状态 |
| :--- | :--- | :--- | :--- |
| `board/` | `compass_bg.webp`（青玉祥云八卦星盘底图 `1400×1400`）、`hub_bg.webp`（太虚主殿浮空仙阙云海全景 `1920×1080`）、`table_bg.webp`（牌桌晴空金霞云海全景 `1920×1080`） | `WebP`；明亮仙山云海色调，与天青碧玉 UI 面板通透呼应 | **已实装 3/3 张** |
| `avatars/` | `<lineageId>.webp`（`jian.webp` / `ti.webp` / `dan.webp` / `mo.webp` / `zhen.webp` / `qi.webp`） | `256 × 256` `WebP`；六大修仙流派明亮国风卡通头像 | **已实装 6/6 张** |
| `cards/` | 主牌 `<cardId>.webp`（55 张不重复主牌，覆盖全 158 张实体牌池）+ 奇遇 `<encounterId>.webp`（`enc_01.webp` ~ `enc_16.webp`） | `512 × 384`（`4:3` 黄金横幅），`WebP` `<= 55 KB`；**清晰墨线 + 灵动卡通比例 + 多彩自然仙境背景，画内严禁出现任何文字或外框** | **已实装 71/71 张**（55 主牌 + 16 奇遇） |
| `frames/` | 可选稀有度外框：`frame_starter/inner/outer/auction/monster.webp` | `520 × 720` `WebP/PNG`（缺省使用内置天青碧玉/鎏金 CSS 矢量框） | 可选扩展槽 |
| `vfx/` | 可选自定义粒子贴图（如 `spark_gold.webp`、`slash_arc.webp`） | `128 × 128` 带 Alpha 通道 `WebP/PNG` | 可选扩展槽 |
| `audio/bgm/` | 7 首多场景动态曲目：`main_theme.ogg`（太虚主殿）、`bgm_sanctuary.ogg`（藏经阁/洞府/仙榜/备战室/天梯/试炼殿）、`bgm_table.ogg`（牌桌走棋与算牌）、`bgm_duel.ogg`（夺宝/遁令/2D6 对决/竞拍）、`bgm_tribulation.ogg`（元婴护道与九天雷劫）、`jingle_victory.ogg`（夺魁结算，单次）、`jingle_defeat.ogg`（惜败收尾，单次） | `44.1kHz` 双声道 `OGG Vorbis`；循环曲须切除首尾静音并做 `2.2s` 等功率无缝循环融合，统一 RMS 响度 | **已实装 7/7 首**（共 `10.55 MB`） |
| `audio/sfx/` | 12 项短音效：`ui_click`、`card_hover`、`card_draw`、`card_play`、`treasure_equip`、`coin_gain`、`dice_roll`、`sword_slash`、`realm_up`、`thunder_strike`、`your_turn`（轮到本人回合玉磬音）、`auction_bell`（万宝楼船进港开拍金铃铜锣） | `44.1kHz` 双声道零前导空白 `OGG Vorbis`，单文件 `<= 45 KB` | **已实装 12/12 项**（共 `122.4 KB`） |

---

## 2. 性能与总包体控制原则

1. **严禁直接放入未压缩的原始 PSD/PNG 大图或无损 `.wav` 音频**：无损 WAV 原曲须先裁除首尾空白、统一响度并压制为 `OGG Vorbis`；插画统一压制为 `4:3` `WebP`（80 张全量高清美术合计仅 `3.74 MB`），显存占用低、加载瞬时完成。
2. **新增扩展卡包时的资源落位**：后续在 `data/expansions/` 新增卡牌 ID 时，按相同 `512×384` 明亮国风卡通无字规范将 `<newCardId>.webp` 放入 `cards/` 即可自动挂载，未放图期间自动回退天青/琥珀程序化纹章且零 `404` 报错。
