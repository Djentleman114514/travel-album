# Quiet Light · 仓库协作指南

## 当前进度

- 当前主线在 `main`（已快进合并 `codex/japan-photo-edition`，原 AI 插画版 `main` 备份在 `ai生成的插画` 分支）。`12.26new-version` 是早期基线。不要从旧分支、旧交接快照或素描试样恢复正式图片。
- 开始前运行 `git status --short --branch` 和 `git log -1 --oneline`，保留已有改动和未跟踪素材。后续用户确认的改动优先。
- 日本《After the Lights》已完成 53 跨原片排版（含第 1 跨 `e45a581` 浅草橋夜道重绘）。新加坡《Between facades》已完成 23 跨改版（`d74a345`、`e3b5005`、`de72b3d`、`acfd5f3`）。四川大学《川大路二段》当前为 35 跨无封底版（封面 + 35 个正文跨页共 36 页、45 张照片各一次，含 14 条照片文案，详见本机 `.local-workspace/scu/SCU_HANDOFF.md`）。封面和可选封底各自竖向显示，不计入正文编号。
- 现行站点只用根目录构建和 `homepage/quiet/` 共用平面观看器。旧书架、单册 3D 阅读器、独立构建及图库界面已移除。旧书签由构建生成的跳转页兼容。不要恢复嵌套框架、独立阅读器或日本子项目。
- 首页与每本相册入口首屏（`/journeys/<slug>/`）均采用**仅横屏原片随机轮换**（按轮洗牌、防刷新与跨轮相邻重复、切页或滚出视口自动暂停；从首页实体书翻开与返回时与书内图同步过渡；构建为对应入口 HTML 注入 `<head>` 早期非重复选图预加载与 `modulepreload`，并额外生成 `1440w` 中尺寸 Hero 档位适配常规笔记本视口）。
- 后续新增相册采用标准目录 `albums/<slug>/album.json`，由 `scripts/build-journeys.mjs` 自动发现并输出到 `/art/`，无需修改前端、构建脚本或测试；每册可自由采用独立排版风格与制作脚本，仅需导出符合尺寸的成品图，并可在清单中可选配置横屏 `heroPhotos`（用于本册入口页随机轮换）。当前已通过根目录构建与 33 项测试。

## 站点入口与源码

首页标题为「拾零 / Fragments」。旅程区按川大、日本、新加坡排列，默认选中《川大路二段》；各册均独立阅读、不再提供跨册连续观看，任一相册翻完最后一页（或从侧栏返回旅程区）均回到旅程选择区 `/#journeys` 并选中刚读完的画册，同时触发与进入时双面翻页呼应的 3D 合页动画（无封底跨页如川大 `#35` 先缩回摊开书页再沿中缝折叠合上封面，有封底画册如日本 `#54`、新加坡 `#24` 先落位封底再 3D 翻回封面，减少动态模式自动降级为直接切换）。首页目录列表下只显示中文名称和年份；各册入口首屏（`/journeys/<slug>/`）不再显示年份与 `Spreads` 行，川大副标题为 `SCU life` 且不显示样册简介。观看器左侧目录在所有桌面视口均默认收起，点击 `☰`（或按 `I`）打开并可点 `×` 关闭。站点文字禁用拖选，本机文稿工具不受影响。目录为 `/journeys/<slug>/`，验收和截图使用 `/journeys/<slug>/view/`。`#12` 指第 12 个正文跨页。首页和介绍首屏可裁切，正文始终完整显示 3∶2 跨页，翻页时平移。

| 内容 | 源文件 |
|---|---|
| 共用入口、历史相册清单、首页轮播列表与排序工具 | `homepage/index.html`、`homepage/books.js`，仅带 `slug` 的条目进入站点 |
| 新增标准相册清单与成品图 | `albums/<slug>/album.json`（封面/封底 `768 × 1024`，跨页 `1536 × 1024`，可选横屏 `heroPhotos`，自动发现） |
| 首页、目录、关于页、路由、返回位置和轮播 | `homepage/quiet/main.js`、`site.css` |
| 正文、目录弹层、沉浸模式与返程跳转 | `homepage/quiet/viewer.js`、`viewer.css` |
| 滚轮、点按、滑动、缩放和拖动 | `homepage/quiet/gestures.js` |
| 图片预解码、响应式选图、缩略图、阅读进度 | `homepage/quiet/shared.js` |
| 构建、图片编码、字体、缓存版本、静态路由和旧书签跳转 | `build-site.mjs`、`scripts/build-journeys.mjs` |

## 素材与页序

- 日本按 `japan/src/books.js` 的 `books[0].chapters` 读取。路径相对 `japan/public/`，优先用 `artwork`，缺省为 `assets/spreads/<id>.png`。42 个 WebP 直接发布，11 个 PNG 转 Q90 WebP。封面和封底由 `frontCover`、`backCover` 指定。更新完整跨页即可。保留历史分图和 `japan/source-assets/`。排版脚本、原片及第 50 跨的特殊素材见 [日本册说明](japan/README.md)。
- 新加坡保留 `singapore/book-data.js` 的 `window.PHOTOBOOK`。按 `spreads` 的 `left.file`、`right.file` 读取 `singapore/assets/pages/` 下的 768 × 1024 WebP。含封面和封底共 48 面。构建按左右顺序拼为 1536 × 1024 并编码为 Q90 WebP。换图同步核对标题和两侧替代文字。
- 新加坡第 12 跨 `s08` 小印度街景之后是第 13 跨 `s17` 小印度拱廊，随后第 14 跨 `s09` 圣淘沙以右侧工程船为主图。第 17 跨晚霞用浅雾蓝底，第 18 跨烟花用暖杏色底，第 21 跨巨蜥与路牌底边对齐，第 23 跨福康宁收尾。完整序列见 [新加坡册说明](docs/SINGAPORE_HANDOFF.md)。
- 新增画册：放成品图与 `albums/<slug>/album.json` 即可（支持 `year`、`intro`、`backCover`、`featurePosition`、`surface`、`introPhoto`、`heroPhotos` 可选配置），构建自动校验尺寸（含 `heroPhotos` 必须为横屏）、去除元数据、生成缩略图/移动图和路由并计算页数；若需要新相册原片同时进入首页顶部轮播，添加到 `homepage/hero/` 与 `homepage/books.js` 的 `heroPhotos`。
- 川大《川大路二段》页序更新为 35 跨，已移除原封底 `back.webp`（现以第 35 跨 `closing`《致谢》收尾，共 36 页 / 45 张照片）。第 2 跨左文右图，右图留白。第 26 跨 `fallen` 为《落叶》单图，原左图已移除。文案见 `albums/scu/copy.json`，以文件名匹配照片。调整文字和版面后先运行 `node albums/scu/compose.mjs --copy-only` 重绘全部正文跨页，清除撤下的文字。第 4、8 跨为右起两列错列竖排，第 10 跨为右起三列阶梯竖排。第 22–25、29 跨已按作者新稿撤下图注，保留章名和目录标题。川大阅读器进度条由点击画面中央唤出，翻页收起，仅保留页码和操作按钮。副标题为 `SCU life`，已移除 `摄影样册` 简介及入口页年份/`Spreads` 信息。根目录构建和 33 项测试通过。
- 每册入口页轮播源：`japan` 与 `singapore` 复用 `homepage/hero/` 中各自的 9 张横屏原片；标准相册（如 `scu`）优先读取自身 `album.json` 中的 `heroPhotos`（当前 `scu` 收录 6 张校园横屏原片于 `albums/scu/hero/`），并自动合并全局同 `slug` 轮播项；未配置时回退为 `feature` 代表跨页。
- 切勿按文件名排序。代表跨页为日本第 14 跨 `new-45-crossing-at-night-wide`、新加坡第 9 跨 `s07` 和川大第 11 跨 `glass`。轮播和关于页按 slug 与跨页 ID 定位。调整页序时要核对 `feature`、`ABOUT_SPREAD` 与旧进度迁移。
- 保留浏览器存储键 `<slug>-reading` 与轮播记忆键 `last-hero-photo` / `last-hero-photo-<slug>`。新加坡当前 `orderVersion: 2`。读旧记录时先处理 22 跨版第 3 跨的插入，再将原 23 跨版第 22 跨移至第 13 跨；川大册支持 24、25、31、34 跨旧记录迁移至 35 跨版。续读位置和已读集合只迁移一次。以后调序即使总数不变也要验证旧记录。
- 保持既有公开图片路径和版本参数。Hero 横屏轮播图额外输出 `1440w` 中尺寸档位（`hero-*-w.<hash>.webp`），移动图高 640，缩略图高 360；构建期按全站实际用到的非 ASCII 字符裁剪 `Noto Serif SC` 分片与 `unicode-range` 并改为非阻塞加载，非阅读器路由按需动态加载 `viewer.js` 与 `viewer.css`。只改源码，构建会重建 `site/`，包括 `quiet/catalog.js`、`art/`、字体及路由 HTML。
- `homepage/quiet/` 整目录会发布。私人原片、内部文档、试验母版、日志留在 Git 忽略的 `.local-workspace/`、`.work/` 或 `japan/art-direction/`。保留第三方许可、历史素材及图库照片索引，尤其是 `japan/public/assets/originals/photos/040.jpg`。未经确认不要用样稿覆盖正式作品。

## 本地运行与验收

使用 Node.js 22.12+、npm 和 Python 3.9+。所有命令均在仓库根目录执行。

```sh
npm run build
npm test
python3 serve.py --no-browser
```

- 缺少 sharp 时构建会运行根目录 `npm ci`。测试读取构建产物，须先构建。也可用 `npm run dev` 构建后启动本地服务。修改源码后重新构建并刷新。
- 预览 <http://127.0.0.1:4180/>。检查首页、封面、目录跳页、左右键、缩略图、返回位置、续读和末页返回旅程区。手机横竖屏检查滑动、双击或双指缩放和下滑返回。视觉调整同时查看前后相邻跨页。
- 根目录 `test.mjs` 使用 `node:test` 和严格断言。行为变化需补回归测试，核对图像尺寸、顺序、缓存版本与跳转。不要运行日本子目录构建或测试。

## 代码与交付

JavaScript 使用 ES 模块、两空格缩进、双引号、分号和 camelCase。Python 使用四空格。画册 ID 和资源文件名用小写连字符。**每次修改代码、排版或资源后，都必须同步更新对应文档**（`AGENTS.md`、`README.md` 及对应画册的交接文档如 `.local-workspace/scu/SCU_HANDOFF.md` 或 `docs/SINGAPORE_HANDOFF.md`），写清改动内容、页序/资源变化与验证结果。提交聚焦单一改动，使用祈使式摘要。PR 写明结果、关联问题、验证命令和结果，视觉改动附截图。Vercel 从仓库根目录按 `vercel.json` 发布 `site/`。

## 川大本机文稿

本机有私有素材时，运行 `node scripts/scu-writing/server.mjs` 打开[填写页](http://127.0.0.1:4181/)。按封面及 35 跨列出 45 张照片和 4 项独立文案，第 2 跨落款单独填写。新条目从 `copy.json` 载入，已有草稿和留白优先。已验证保存回读、旧修订冲突拦截、全部缩略图和跨页加载。

川大、日本、新加坡三册阅读器在桌面左侧目录按钮上方常显当前跨页和总数（如 07 / 35），手机在进度条收起时显示于左下角。封面和封底显示对应名称且不计入总数，沉浸、缩放和打开侧栏时隐藏。页序及图片不变。已实测目录从第 7 跨跳至第 8 跨，根目录构建和 33 项测试通过，含拖动和翻页同步检查。

修订 530 已同步到《川大路二段》。第 6 跨撤下陶艺配文，左右两张均从 3072 × 4096 等比缩至 576 × 768，位置和页序不变。全册含封面及 35 个正文跨页，45 张照片各一次，无封底。14 条配文按位置排版。9 条侧面配文竖排，长句从右向左错列。第 11、16、19、31、33 跨共 5 条配文在照片底部横排，其中《蓝花楹》保留斜体 *Jacaranda*。第 21、30、34 跨已撤下图注。新增 `IMG20260608200300 (2).png` 在「暮」第 32 跨《树影映晚霞》（`lake-canopy`），接在《湖面》之后。路灯、街灯与车流、致谢顺延至第 33–35 跨。

`albums/scu/sources.json` 将 15 个原文件名映射到新版调色图，文稿及排版继续按原文件名匹配。替换涉及封面、第 3、4、8、11、18、24、25、29、34、35 跨和入口轮播的玻璃幕墙、致谢两图。更新图片后运行 `node albums/scu/compose.mjs` 全量重绘。已检查全册缩略图及竖排文字边界。花枝、蓝花楹、湖面、路灯与原版 WebP 逐字节一致。根目录构建及 33 项测试通过，含旧进度迁移和末页返回。
