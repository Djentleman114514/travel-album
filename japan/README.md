# After the Lights · 日本旅行相册

日本为第 2 册，承接川大，下一册为新加坡。旅程区显示「日本·2026」。本册页序与照片资源不变。

本轮优化保留日本册 53 跨、封面、封底和 9 张横屏轮播的全部图片与页序。入口字体按字形裁剪，Chrome 冷开时 Noto 从 595 KB 降至 78 KB。直接打开阅读器第 12 跨时，桌面先加载该跨及下一跨，正文图片约 743 KB。连续翻页后再扩大预取范围。全站 420 个 WebP 与优化前逐字节一致，根目录构建及 41 项测试通过。

轻点画面后选择四格图标或按 `G` 分章查看缩略图，红框标出当前跨页。玻璃控制条及其预留空间已移除。桌面左侧、手机左下角的页码逐位滚动。拖动条按需显示，沉浸模式下隐藏页码。索引沿用原清单的分段，01–28 与 37–53 为 After the Lights，29–36 为「君の名は。」。页序、图像和文案未变。根目录构建及 36 项测试通过，已在 Chrome 桌面 1440 × 900、手机模拟 390 × 844 和 844 × 390 检查侧边页码进退位、拖动、索引跳转和沉浸模式。

本目录保存画册清单与素材。开发和测试统一使用[仓库根目录](../README.md)的命令。先运行 `npm run build`，再运行 `npm test` 和 `python3 serve.py --no-browser`。

[相册目录](http://127.0.0.1:4180/journeys/japan/) · [从封面开始](http://127.0.0.1:4180/journeys/japan/view/) · [第 14 跨页](http://127.0.0.1:4180/journeys/japan/view/#14)

- `src/books.js` 中的 `frontCover` 和 `backCover` 指定封面、封底，`chapters` 决定正文顺序。
- 路径相对 `public/`。优先读取章节的 `artwork`，未指定时使用 `assets/spreads/<id>.png`。正文使用完整跨页，历史左右分图不参与构建。
- `source-assets/` 为制作素材。不要将原片、工作文件和生成日志放进站点。
- 观看器和手势由 `../homepage/quiet/` 统一维护。详见 [AGENTS.md](../AGENTS.md)。

## 原片排版版次

本分支的 53 个完整跨页均在 `public/assets/spreads/`。42 个 WebP 直接发布，11 个 PNG 在构建时转换为 Q90 WebP。封面、封底和历史左右分图没有替换。第 29–36 跨页使用已有的《你的名字》专题素材，其中的对照图和字幕保留原样。

从仓库构建站点不依赖私人原片。需要编辑排版时，查看 [版式与素材编号](../scripts/japan-layout/layout.mjs)、[图案和题字](../scripts/japan-layout/imprints.mjs) 和 [六张基准跨页](../scripts/japan-layout/margins.mjs)。排版坐标为 1536 × 1024，制作时按两倍尺寸合成，使用本机 Baskerville 与 Hiragino Mincho ProN 字体。

仅制作机上保存了排版所需的 `.local-workspace/japan-source/public/originals.json`、`originals/` 和第 50 页的 `.work/japan-photo/wires.png`。在仓库根目录执行 `node scripts/japan-layout/export.mjs 12 13` 可按正文页码导出指定跨页，省略页码则导出全部。导出程序校验摄影区域，向 `.work/japan-layout/masters/` 写入无损母版，向 `.work/japan-layout/spreads/` 写入发布尺寸的候选图。它不会覆盖正式资源。只将确认后的成品按同名文件更新到 `japan/public/assets/spreads/`。
