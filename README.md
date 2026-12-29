# Quiet Light · 旅行摄影画册

「拾零 / Fragments」首页自动轮换日本与新加坡的 18 张旅行横屏原片。向下滚动后，旅程区默认展示《川大路二段》，列表下只显示中文名称和年份。各册目录首屏随机轮换该册的横屏原片。各册共用平面跨页观看器，旧书签自动跳转到新版。

当前分支、定稿进度和维护约定见 [AGENTS.md](AGENTS.md)。分册说明见[日本](japan/README.md)和[新加坡](docs/SINGAPORE_HANDOFF.md)。

## 本地运行

使用 Node.js 22.12+、npm 和 Python 3.9+。在仓库根目录运行以下命令。

```sh
npm run dev
```

打开 <http://127.0.0.1:4180/>。已经构建过的站点也可用 `python3 serve.py --no-browser` 或双击 `打开书架.command` 启动。

## 《川大路二段》文案版

[本地阅读器](http://127.0.0.1:4180/journeys/scu/view/) 保留原 34 跨页序，以第 34 跨《致谢》收尾（已移除原封底，全册含封面共 35 页、44 张照片、17 条照片文案）。第 2 跨保留简述和落款，右图无图注。第 26 跨《落叶》改为单图，保留第 24 跨的天桥。第 22–25、29 跨已撤下图注，照片与章名不变。第 4、8 跨用两列错开的竖排文字，第 10 跨用三列阶梯竖排，均从右向左读。

《川大路二段》翻页时默认隐藏进度条。点击画面中央可以显示或隐藏进度条，手机上轻点画面即可。底栏保留页码，跨页标题可在目录和侧栏查看。其他两本画册沿用原有操作。

`albums/scu/copy.json` 保存作者原文，照片文字按文件名匹配。改动后先运行 `node albums/scu/compose.mjs --copy-only`，再构建站点。当前版本已通过根目录构建、31 项测试、照片四边检查和发布图比对。

## 观看

- `/journeys/scu/`、`/journeys/japan/` 和 `/journeys/singapore/` 分别展示 34、53 和 23 张跨页。封面及可选封底不参与正文编号（川大册无封底，以第 34 跨《致谢》收尾）。
- 点击「开始观看」从封面开始，点击目录图片可直达对应跨页。阅读位置和看过的编号保存在当前浏览器。可分享形如 `/journeys/japan/view/#12` 的地址。
- 左右方向键、鼠标点按画面两侧或滚轮可以翻页。按 `G` 查看所有缩略图，按 `I` 或点击左侧 `☰` 打开/收起侧栏目录（全桌面视口默认收起，可点 `×` 关闭），按 `F` 或双击切换沉浸模式，按 `Esc` 逐层返回。
- 手机上左右滑动翻页，轻点显示操作栏，下滑返回目录。双击或双指缩放后可拖动画面。
- 各册独立观看，不再连续进入下一本相册；任一相册翻完最后一页后回到旅程选择区（`/#journeys`）并自动选中当前画册，配合与翻开进入呼应的 3D 合页（跨页合上封面）或封底翻回封面过渡动画。各册入口首屏不显示年份与 `Spreads` 行。站点文字禁用拖选，链接和翻页操作保持可用。

## 素材和构建

- `homepage/books.js` 定义历史画册（日本、新加坡）及首页轮播原片列表 `heroPhotos`。`homepage/quiet/` 包含首页、相册空间、关于页和观看器。
- `scripts/build-journeys.mjs` 负责构建全部画册：保留日本与新加坡的历史源映射，同时自动发现 `albums/<slug>/album.json` 定义的新画册，生成目录缩略图、移动端图、`1440w` 中尺寸 Hero 图、按需裁剪的 `Noto Serif SC` 字体分片、内容哈希路径及路由级预加载静态入口（阅读器样式与脚本在非阅读器路由按需懒加载）。原片目录不随站点发布。
- `build-site.mjs` 负责组装站点。整站只在根目录构建。不要手工修改 `site/`。旧工作区和私人素材不参与构建。
- 在仓库根目录执行下列命令完成验证。Vercel 按根目录的 `vercel.json` 发布 `site/`。

```sh
npm run build
npm test
```

## 新增相册

后续新增相册无需修改前端、构建脚本或测试，每本相册可自由采用全新的跨页排版与视觉风格，只需按标准格式放入 `albums/<slug>/`：

1. 导出成品图到 `albums/<slug>/`：封面与封底为 `768 × 1024`（WebP 或 PNG），正文跨页为 `1536 × 1024`（WebP 或 PNG）。干净的 WebP 会直接原样发布，PNG 或含元数据的图会在构建时转为 Q90 WebP 并输出到 `/art/`。
2. 新建 `albums/<slug>/album.json`：

```json
{
  "id": "kyoto-autumn",
  "order": 4,
  "title": "Kyoto",
  "zh": "京都",
  "subtitle": "Quiet Temples",
  "year": 2027,
  "accent": "#C98A63",
  "surface": "#12100e",
  "intro": "一句话简介。",
  "feature": "s01",
  "featurePosition": "center center",
  "introPhoto": "kyoto-courtyard",
  "heroPhotos": [
    { "id": "kyoto-courtyard", "file": "hero/courtyard.webp" }
  ],
  "frontCover": "cover-front.webp",
  "backCover": "cover-back.webp",
  "spreads": [
    { "id": "s01", "title": "First Spread", "file": "spreads/01.webp" }
  ]
}
```

其中 `id`、`slug`（默认取目录名）、`order`、`year`（默认 `2026`）、`intro`、`backCover`、`feature`（默认首跨）、`featurePosition`、`surface`、`introPhoto`、`heroPhotos` 均为可选字段。`heroPhotos` 仅接受横屏原片（推荐 `1920px` 宽 WebP），用于在进入该相册后的首屏背景随机轮换；未配置时回退为 `feature` 代表跨页。如需将该相册原片同时加入首页顶部轮播，把 `1920px` 宽横幅 WebP 放入 `homepage/hero/` 并在 `homepage/books.js` 的 `heroPhotos` 登记即可。
3. 运行 `npm run build && npm test` 验证，并同步更新 `AGENTS.md`、`README.md` 及对应画册说明文档后再提交推送。

书架上游许可证见 `LICENSE-library`，历史许可记录见 `japan/THIRD_PARTY_NOTICES.md`。Instrument Serif、Inter Tight 和 Noto Serif SC 由 Fontsource 提供，字体及许可证随站点一起构建。
