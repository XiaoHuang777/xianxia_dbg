# 《问鼎元婴》热插拔美术与音频资源仓规范（`public/assets/`）

本目录与业务代码完全解耦。**直接按配表 `id` 放入对应文件，重新启动或构建后游戏将自动识别并替换内置的程序化国风水墨纹章与合成音效；未放入的文件保持零报错、零 404 请求回退。**

---

## 1. 目录槽位与命名契约

| 子目录 | 命名规则（`<id>` 对应 `data/` 配表主键） | 推荐分辨率与格式 | 单文件体积预算 |
| :--- | :--- | :--- | :--- |
| `cards/` | `<cardId>.webp`（如 `out_wanjian.webp`、`auc_donghuang.webp`），奇遇卡为 `<encounterId>.webp`（如 `enc_01.webp`） | `512 × 384`（4:3 横幅插画窗），`WebP` 质量 `80~85%` | `<= 45 KB` |
| `frames/` | `frame_starter.webp` / `frame_inner.webp` / `frame_outer.webp` / `frame_auction.webp` / `frame_monster.webp` | `520 × 720`（带透明通道九宫或全框），`WebP` 或 `PNG` | `<= 60 KB` |
| `avatars/` | `<lineageId>.webp`（`jian.webp` / `ti.webp` / `dan.webp` / `mo.webp` / `zhen.webp` / `qi.webp`） | `256 × 256`（圆形或半身立绘），`WebP` | `<= 35 KB` |
| `board/` | `compass_bg.webp`（星图底盘画卷）、`boat_token.webp`（万宝楼船图标） | 底盘 `1400 × 1400` `WebP`；图标 `128 × 128` | 底盘 `<= 250 KB` |
| `vfx/` | 预留自定义粒子贴图（如 `spark_gold.webp`、`slash_arc.webp`） | `128 × 128` 带 Alpha 通道 `WebP/PNG` | `<= 20 KB` |
| `audio/sfx/` | `<sfxKey>.ogg`（支持：`ui_click`、`card_draw`、`card_play`、`treasure_equip`、`coin_gain`、`sword_slash`、`dice_roll`、`realm_up`、`thunder_strike`） | `44.1kHz` 单/双声道 `OGG Vorbis` | `<= 45 KB` |
| `audio/bgm/` | `main_theme.ogg`（主界面与闲置太虚琴韵） | `44.1kHz` 循环无缝 `OGG Vorbis` | `<= 2.5 MB` |

---

## 2. 性能与总包体控制原则

1. **严禁直接塞入未压缩的 `4096×4096` 原始 PSD/PNG 大图或无损 `.wav` 音乐**：158 张卡若采用 `WebP`（均值 `35 KB`），整套全立绘卡面总增量仅 **`~5.5 MB`**，显存解码快且 Steam 下载秒完。
2. **渐进式替换**：支持只先放 6 张本命卡或 18 张坊市至宝立绘，其余未放立绘的卡牌会自动维持内置流派/类别国风矢量纹章，风格统一不违和。
