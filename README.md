# FH6 汽车收藏

《极限竞速：地平线 6》车辆收藏网站，提供车辆筛选、收藏进度、仓库价值、车辆详情和猜车小游戏。

## 从 GitHub 部署到 Cloudflare

在 Cloudflare 的 **Workers & Pages** 选择创建或打开现有 Worker，连接这个 GitHub 仓库，在 **Settings → Builds** 使用下列设置。

| 设置 | 值 |
| --- | --- |
| 生产分支 | `main` |
| 根目录 | `/`（仓库根目录） |
| 构建命令 | 留空 |
| 部署命令 | `npm run deploy` |

Wrangler 会先运行 `npm run build`，再发布 Worker 和静态资源。Worker 名称默认是 `fh6-car-collection`。Cloudflare 可以自动配置 D1 绑定 `DB`。部署到一个已绑定 `DB` 的同名 Worker 时，部署前可在 Cloudflare 核对数据库绑定。

新站的 D1 为空时会从 `collection.json` 读取初始车库。收藏修改会写入当前站点的 D1，供访问同一站点的设备同步。

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/jebhi/FH6-Car-Collection)

## 下载后继续开发

需要 Node.js 22.13 或更新版本。克隆仓库或解压 GitHub 的源码 ZIP 后，在项目目录运行：

~~~bash
npm ci
npm run dev
~~~

打开 <http://localhost:8787>。本地 Worker 使用本地 D1。静态构建可以单独运行：

~~~bash
npm run build
~~~

站点文件位于 `dist/client`，生成的 Worker 入口位于 `dist/server/index.js`。也可以把 `dist/client` 作为 Cloudflare Pages 的构建输出目录，通过页面的浏览器存储使用收藏功能。

Windows 便携启动器的源码在 `launcher/`，可通过 `scripts/build-launcher.cmd` 重新编译。

## 数据与维护

- `data/cars.json` 是站点使用的车辆库。车辆清单排除名称带 `Initial Drive` 后缀的车辆。
- `data/game-car-ids.json` 记录游戏车辆编号和站点车辆 ID 的对应关系。
- `images/cars/manifest.json` 是车辆图片索引。
- `collection.json` 是可公开的初始车库，包含车辆和收藏状态。
- `scripts/` 保留站点构建和车辆数据维护脚本。
- `drizzle/` 提供 D1 表结构迁移。

车辆资料和图片来自公开游戏资料站与社区，数据与图片来源见 `data/image-sources.json`、`data/wiki-source-audit.json` 和 [第三方声明](NOTICE.md)。项目源码使用 [PolyForm Noncommercial License 1.0.0](LICENSE)。

原始游戏存档、私人收藏备份、账户信息、API 密钥和本机部署配置应保存在工作目录之外。
