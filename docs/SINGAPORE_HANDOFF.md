# 新加坡《Between facades》改版交接

## 给下一段对话

> 请先读 AGENTS.md 和 docs/SINGAPORE_HANDOFF.md，从 codex/japan-photo-edition 继续。重新设计新加坡《Between facades》的文字与跨页，风格要和日本册明显不同。先看原片和整本的阅读顺序，再选有代表性的单图、多图和夜景跨页做样稿，放在一起比较。保留摄影原片，日本册保持不变。

## 这次交到了哪里

日本《After the Lights》已完成 53 个正文跨页，封面、封底及页序保留。新加坡仍是原版，尚未选定新风格，也没有制作新样稿。新对话负责创意方向、试排与后续制作。

[当前分支](https://github.com/Djentleman114514/travel-album/tree/codex/japan-photo-edition) 从 `12.26new-version` 的 `e189b74` 分出，包含共享观看器构建调整 `4974994` 和日本定稿 `4ce44ee`。后续保留这两项修改。开始前在仓库根目录核对状态。

```sh
git status --short --branch
git log -1 --oneline
git ls-remote origin refs/heads/codex/japan-photo-edition
```

本机已有旧阅读器文件删除、`singapore/book-data.js` 移除 `faithfulDisplay` 等未提交改动，以及未跟踪素材。先看实际差异，保留已有工作，按文件或改动块暂存。

## 设计取舍

- 延续用户对摄影的偏好。照片要足够大，保持原片比例与色彩，完整展示主体。文字和图形单独排在版面上，保留原文件。
- 文字要短，避免连续出现没有叙事意义的拍摄时间。地点、天气、经纬度等信息只在有依据且能补充画面时使用。无需每页都放同一种注释。
- 让新加坡照片决定字体、用色、图文比例和翻页节奏。日本册的竖排明朝体、边注和小纹样属于那本书的设计，避免整体套用。检查相邻跨页，尤其留意重复构图和多图页中照片过小的问题。
- 可用 `s07`（单图）、`s04`（双图）、`s03`（三图）了解不同的素材组合。按实际照片再选一组夜景。样稿先留在 `.work/`，确认后再替换正式页面。

## 找到原片和正式页

| 用途 | 位置与读法 |
| --- | --- |
| 正式页序 | `singapore/book-data.js` 的 `window.PHOTOBOOK.spreads`。读取每项的 `id`、`left.file`、`right.file`，不要按文件名排序。换文案时同步核对标题和两侧的替代文字。 |
| 正式页面 | `singapore/assets/pages/` 共 46 面，单面为 768 × 1024 WebP。封面 `cover-right.webp`、封底 `cover-left.webp` 独立展示，不计入 22 个正文跨页。 |
| 本机原片索引 | `.local-workspace/legacy-root/albums/singapore/generation-manifest.json` 的 `spreads`。按 ID 对应到 `sources` 文件名。交接时已核对 22 组正文和一组 `cover`，共 35 个不同的原片文件，均在本机。 |
| 本机原片目录 | `.local-workspace/legacy-root/albums/singapore/assets/originals/`。结合索引和缩略图逐组核图。旧索引只用于找照片，历史合成稿、素描和试样不作原片。 |

原片与索引未上传。换机器后若只有 Git 仓库，可以浏览正式页面，重新排版需先接回原片目录和索引。不要把原片、工作母版或日志放进发布目录。

正文第 1 至 22 跨页依次为

```text
s02  s03  s04  s04b  s05  s06  s06b  s07  s07b  s08a  s08
s09  s10  s10b s11   s12  s13  s14   s15  s16   s17   s18
```

## 制作与验收

1. 在完整的 3∶2 跨页上设计，按中线输出左右两面。保留 ID 和公开路径。`scripts/build-journeys.mjs` 按左右顺序拼成 1536 × 1024，编码为 Q90 WebP，生成高 640 的移动图与高 360 的缩略图。检查中缝、细字、图像比例和左右页顺序。
2. 核对 `homepage/books.js` 的代表跨页第 8 张 `s07`，以及 `homepage/quiet/main.js` 的首页轮播第 9 张 `s07b`、第 13 张 `s10`。首页可裁切，正文应完整显示。日本册第 14 张代表页和第 53 张关于页背景保持原样。
3. 共用 `homepage/quiet/` 的平面观看器。只在根目录构建，勿直接编辑 `site/`。无需运行日本排版脚本、子目录构建或旧版 3D 阅读器。

```sh
npm run build
npm test
python3 serve.py --no-browser
```

从[目录](http://127.0.0.1:4180/journeys/singapore/)进入[第 8 跨页](http://127.0.0.1:4180/journeys/singapore/view/#8)，前后翻页检查节奏。再检查首页、封面和封底、缩略图、跳页、返回位置、续读与跨册过渡。手机横竖屏均检查滑动、缩放和下滑返回。
