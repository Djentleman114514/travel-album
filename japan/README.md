# After the Lights · 日本旅行相册

本目录保存画册清单与素材。开发和测试统一使用[仓库根目录](../README.md)的命令。先运行 `npm run build`，再运行 `npm test` 和 `python3 serve.py --no-browser`。

[相册目录](http://127.0.0.1:4180/journeys/japan/) · [从封面开始](http://127.0.0.1:4180/journeys/japan/view/) · [第 14 跨页](http://127.0.0.1:4180/journeys/japan/view/#14)

- `src/books.js` 中的 `frontCover` 和 `backCover` 指定封面、封底，`chapters` 决定正文顺序。
- 路径相对 `public/`。优先读取章节的 `artwork`，未指定时使用 `assets/spreads/<id>.png`。正文使用完整跨页，历史左右分图不参与构建。
- `source-assets/` 为制作素材。不要将原片、工作文件和生成日志放进站点。
- 观看器和手势由 `../homepage/quiet/` 统一维护。详见 [AGENTS.md](../AGENTS.md)。
