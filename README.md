# Quiet Light · 旅行摄影画册

首页自动轮换日本与新加坡的 18 张旅行原片，向下滚动可依次打开日本《After the Lights》和新加坡《Between facades》。两本画册各有目录，共用平面跨页观看器。旧书签自动跳转到新版。

当前分支、定稿进度和维护约定见 [AGENTS.md](AGENTS.md)。分册说明见[日本](japan/README.md)和[新加坡](docs/SINGAPORE_HANDOFF.md)。

## 本地运行

使用 Node.js 22.12+、npm 和 Python 3.9+。在仓库根目录运行以下命令。

```sh
npm run dev
```

打开 <http://127.0.0.1:4180/>。已经构建过的站点也可用 `python3 serve.py --no-browser` 或双击 `打开书架.command` 启动。

## 观看

- `/journeys/japan/` 和 `/journeys/singapore/` 分别展示 53 和 23 张跨页。封面、封底不参与正文编号。
- 点击「开始观看」从封面开始，点击目录图片可直达对应跨页。阅读位置和看过的编号保存在当前浏览器。可分享形如 `/journeys/japan/view/#12` 的地址。
- 左右方向键、鼠标点按画面两侧或滚轮可以翻页。按 `G` 查看所有缩略图，按 `I` 打开窄屏侧栏，按 `F` 或双击切换沉浸模式，按 `Esc` 逐层返回。
- 手机上左右滑动翻页，轻点显示操作栏，下滑返回目录。双击或双指缩放后可拖动画面。
- 日本封底之后是新加坡过渡页，再翻一次进入新加坡。新加坡封底后再翻回首页。

## 素材和构建

- `homepage/books.js` 定义相册顺序、入口、代表跨页 ID 和配色。`homepage/quiet/` 包含首页、相册空间、关于页和观看器。
- `scripts/build-journeys.mjs` 按 `japan/src/books.js` 的章节顺序读取已发布的完整跨页，按 `singapore/book-data.js` 的左右页顺序用 sharp 拼合跨页并编码为 Q90 WebP。构建会生成目录缩略图和各路由的静态入口。原片目录不随站点发布。
- `build-site.mjs` 负责组装站点。整站只在根目录构建。不要手工修改 `site/`。旧工作区和私人素材不参与构建。
- 在仓库根目录执行下列命令完成验证。Vercel 按根目录的 `vercel.json` 发布 `site/`。

```sh
npm run build
npm test
```

书架上游许可证见 `LICENSE-library`，历史许可记录见 `japan/THIRD_PARTY_NOTICES.md`。Instrument Serif、Inter Tight 和 Noto Serif SC 由 Fontsource 提供，字体及许可证随站点一起构建。
