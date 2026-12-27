# Quiet Light · 仓库协作指南

## 当前进度

- 继续开发使用 `codex/japan-photo-edition`。两册定稿已推送至同名远端分支，画册基准提交为 `acfd5f3`。`12.26new-version` 是早期基线。不要从旧分支、旧交接快照或素描试样恢复正式图片。
- 开始前运行 `git status --short --branch` 和 `git log -1 --oneline`，保留已有改动和未跟踪素材。需要核对远端时运行 `git ls-remote origin refs/heads/codex/japan-photo-edition`。后续用户确认的改动优先。
- 日本《After the Lights》已完成 53 跨原片排版（`4ce44ee`）。新加坡《Between facades》已完成 23 跨改版（`d74a345`、`e3b5005`、`de72b3d`、`acfd5f3`）。共 76 个正文跨页。封面和封底各自竖向显示，不计入正文编号。
- 现行站点只用根目录构建和 `homepage/quiet/` 共用平面观看器。旧书架、单册 3D 阅读器、独立构建及图库界面已移除。旧书签由构建生成的跳转页兼容。不要恢复嵌套框架、独立阅读器或日本子项目。
- 两册定稿已通过根目录构建、17 项测试和桌面、手机横竖屏浏览器验收。本次清理后不保留本地 `site/`，再次预览先运行 `npm run dev`。分支推送不等于合并或生产部署。

## 站点入口与源码

首页从大图滚动到旅程区，可切换日本、新加坡的实体书封面。目录为 `/journeys/<slug>/`，验收和截图使用 `/journeys/<slug>/view/`。`#12` 指第 12 个正文跨页。首页和介绍首屏可裁切，正文始终完整显示 3∶2 跨页，翻页时平移。

| 内容 | 源文件 |
|---|---|
| 共用入口、相册顺序、稳定 ID、代表跨页、配色和简介 | `homepage/index.html`、`homepage/books.js`，仅带 `slug` 的条目进入站点 |
| 首页、目录、关于页、路由、返回位置和轮播 | `homepage/quiet/main.js`、`site.css` |
| 正文、目录弹层、沉浸模式、跨册过渡 | `homepage/quiet/viewer.js`、`viewer.css` |
| 滚轮、点按、滑动、缩放和拖动 | `homepage/quiet/gestures.js` |
| 图片预解码、响应式选图、缩略图、阅读进度 | `homepage/quiet/shared.js` |
| 构建、图片编码、字体、缓存版本、静态路由和旧书签跳转 | `build-site.mjs`、`scripts/build-journeys.mjs` |

## 素材与页序

- 日本按 `japan/src/books.js` 的 `books[0].chapters` 读取。路径相对 `japan/public/`，优先用 `artwork`，缺省为 `assets/spreads/<id>.png`。42 个 WebP 直接发布，11 个 PNG 转 Q90 WebP。封面和封底由 `frontCover`、`backCover` 指定。更新完整跨页即可。保留历史分图和 `japan/source-assets/`。排版脚本、原片及第 50 跨的特殊素材见 [日本册说明](japan/README.md)。
- 新加坡保留 `singapore/book-data.js` 的 `window.PHOTOBOOK`。按 `spreads` 的 `left.file`、`right.file` 读取 `singapore/assets/pages/` 下的 768 × 1024 WebP。含封面和封底共 48 面。构建按左右顺序拼为 1536 × 1024 并编码为 Q90 WebP。换图同步核对标题和两侧替代文字。
- 新加坡第 12 跨 `s08` 小印度街景之后是第 13 跨 `s17` 小印度拱廊，随后第 14 跨 `s09` 圣淘沙以右侧工程船为主图。第 17 跨晚霞用浅雾蓝底，第 18 跨烟花用暖杏色底，第 21 跨巨蜥与路牌底边对齐，第 23 跨福康宁收尾。完整序列见 [新加坡册说明](docs/SINGAPORE_HANDOFF.md)。
- 切勿按文件名排序。代表跨页为日本第 14 跨 `new-45-crossing-at-night-wide` 和新加坡第 9 跨 `s07`。轮播和关于页按 slug 与跨页 ID 定位。新增画册或调序要核对 `feature`、`HERO_SLIDES`、`ABOUT_SPREAD`、构建来源映射与测试。
- 保留浏览器存储键 `<slug>-reading`。新加坡当前 `orderVersion: 2`。读旧记录时先处理 22 跨版第 3 跨的插入，再将原 23 跨版第 22 跨移至第 13 跨。续读位置和已读集合只迁移一次。以后调序即使总数不变也要验证旧记录。
- 保持既有公开图片路径和版本参数。移动图高 640，缩略图高 360。只改源码，构建会重建 `site/`，包括 `quiet/catalog.js`、`art/`、字体及路由 HTML。
- `homepage/quiet/` 整目录会发布。私人原片、内部文档、试验母版、日志留在 Git 忽略的 `.local-workspace/`、`.work/` 或 `japan/art-direction/`。保留第三方许可、历史素材及图库照片索引，尤其是 `japan/public/assets/originals/photos/040.jpg`。未经确认不要用样稿覆盖正式作品。

## 本地运行与验收

使用 Node.js 22.12+、npm 和 Python 3.9+。所有命令均在仓库根目录执行。

```sh
npm run build
npm test
python3 serve.py --no-browser
```

- 缺少 sharp 时构建会运行根目录 `npm ci`。测试读取构建产物，须先构建。也可用 `npm run dev` 构建后启动本地服务。修改源码后重新构建并刷新。
- 预览 <http://127.0.0.1:4180/>。检查首页、封面、目录跳页、左右键、缩略图、返回位置、续读和跨册过渡。手机横竖屏检查滑动、双击或双指缩放和下滑返回。视觉调整同时查看前后相邻跨页。
- 根目录 `test.mjs` 使用 `node:test` 和严格断言。行为变化需补回归测试，核对图像尺寸、顺序、缓存版本与跳转。不要运行日本子目录构建或测试。

## 代码与交付

JavaScript 使用 ES 模块、两空格缩进、双引号、分号和 camelCase。Python 使用四空格。画册 ID 和资源文件名用小写连字符。提交聚焦单一改动，使用祈使式摘要。PR 写明结果、关联问题、验证命令和结果，视觉改动附截图。Vercel 从仓库根目录按 `vercel.json` 发布 `site/`。
