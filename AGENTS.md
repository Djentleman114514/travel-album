# Quiet Light · 仓库协作指南

## 当前版本

- 以 `12.26new-version` 分支为准。开始前运行 `git status --short --branch` 和 `git log -1 --oneline`，保留工作区已有改动和未跟踪的素材。
- 日本和新加坡共用 `homepage/quiet/` 的平面跨页观看器。旧 3D 翻页已弃用，开发、预览、截图和验收都用 `/journeys/<slug>/view/`。不要重新引入单本阅读器、嵌套框架或独立构建。
- 首页按大图、日本、新加坡整屏滚动。旅程入口保留实体书封面效果。进入画册后，封面和封底单独竖向显示，正文完整展示 3∶2 跨页，切换时平移。首页和相册介绍首屏允许裁切。
- `/journeys/<slug>/` 是目录，`/journeys/<slug>/view/#12` 指正文第 12 跨页。封面和封底不计入正文页码。旧书签仅跳转到新版。

## 从哪里修改

| 内容 | 源文件 |
|---|---|
| 共用入口、相册顺序、稳定 ID、代表跨页、配色和简介 | `homepage/index.html`、`homepage/books.js`，仅带 `slug` 的条目进入站点 |
| 首页、目录、关于页、路由、返回位置和跨页轮播 | `homepage/quiet/main.js`、`site.css` |
| 正文、目录弹层、沉浸模式、跨册过渡 | `homepage/quiet/viewer.js`、`viewer.css` |
| 滚轮、点按、滑动、缩放和拖动 | `homepage/quiet/gestures.js` |
| 图片预解码、响应式选图、缩略图、阅读进度 | `homepage/quiet/shared.js`，保留浏览器存储键 `<slug>-reading` |
| 构建、清单、图像编码、字体、缓存版本、静态路由和旧书签跳转 | 根目录 `build-site.mjs` 和 `scripts/build-journeys.mjs` |

`homepage/collection.*` 和 `shelf-order.js` 是旧书架文件，当前首页不加载它们。只改源码。构建会重建整个 `site/`，包括 `quiet/catalog.js`、`art/`、字体和各路由 HTML。

## 素材与页序

- 当前正式图片以 GitHub 的 `12.26new-version` 分支为准。已弃用的本地改图、素描试样和旧交接快照不得用于补页或覆盖正式图。核对素材时先确认远端分支提交，保留用户后续明确指定的改动。
- 日本《After the Lights》有 53 个正文跨页。以 `japan/src/books.js` 的 `books[0].chapters` 为准，在 `japan/public/` 下读取 `artwork`，缺省时读取 `assets/spreads/<id>.png`。封面和封底用 `frontCover`、`backCover`。更新正文只需完整跨页，无需拆左右页。保留历史分图和 `japan/source-assets/` 中的制作素材。
- 新加坡《Between facades》有 22 个正文跨页。保留 `singapore/book-data.js` 的 `window.PHOTOBOOK` 接口。按 `spreads` 的 `left.file`、`right.file` 读取 `singapore/assets/pages/` 下的 768 × 1024 WebP，两面拼成 1536 × 1024。含封面和封底共 46 面。
- 切勿按文件名排序。代表跨页为日本第 14 张和新加坡第 8 张。轮播和关于页按画册 slug 与跨页 ID 定位。调整页序时核对 `feature`、`HERO_SLIDES`、`ABOUT_SPREAD` 和测试。
- 新增画册时同步更新 `homepage/books.js`、构建来源映射和测试。保持既有公开图片路径和版本参数。日本现成 WebP 原样复制，PNG 和新加坡拼图编码为 Q90 WebP。移动图高 640，缩略图高 360。
- `homepage/quiet/` 整目录会发布。私人原片、内部文档、试验母版和日志留在 Git 忽略的 `.local-workspace/`、`.work/` 或 `japan/art-direction/`。样稿未经确认不要覆盖正式作品。保留第三方许可。

## 本地运行与验收

使用 Node.js 22.12+、npm 和 Python 3.9+。所有命令均在仓库根目录执行。

```sh
npm run build
npm test
python3 serve.py --no-browser
```

- 构建会在缺少 sharp 时运行根目录 `npm ci`。测试读取构建产物，须先构建。也可用 `npm run dev` 构建后启动本地服务。修改源文件后重新构建并刷新。
- 预览 <http://127.0.0.1:4180/>。检查首页、封面、目录跳页、左右键、缩略图、返回位置、续读和跨册过渡。手机横竖屏检查滑动、双击或双指缩放和下滑返回。视觉调整同时查看前后相邻跨页。
- 根目录 `test.mjs` 使用 `node:test` 和严格断言。行为变化需补回归测试，核对图像尺寸、顺序、缓存版本与跳转。不要运行日本子目录构建或测试。

## 代码与交付

JavaScript 使用 ES 模块、两空格缩进、双引号、分号和 camelCase。Python 使用四空格。画册 ID 和资源文件名用小写连字符。提交聚焦单一改动，使用祈使式摘要。PR 写明结果、关联问题、验证命令和结果，视觉改动附截图。Vercel 从仓库根目录按 `vercel.json` 发布 `site/`。
