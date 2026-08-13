# FH6 汽车 Wiki 与收藏![[主页.png]]

> 车辆清单规则：`Initial Drive` 后缀条目一律不加入车辆清单。

一个面向《极限竞速：地平线 6》玩家的本地化网站，用于查询车辆资料、记录本地收藏进度。

> 本项目与 Microsoft、Xbox、Playground Games 或 Turn 10 Studios 没有隶属、合作或授权关系。

## 更新日志

- 新增车辆：1968 Alfa Romeo Autodelta Tipo 33/2 Daytona、2024 Chevrolet Camaro ZL1、2018 Exomotive Exocet Sport V8 XP-5、1957 Ford Thunderbird、1970 Honda N600、1988 Mitsubishi Starion ESI-R、1983 Nissan Skyline 2000 Turbo RS、1987 Porsche 203 Porsche AG 961、1974 Toyota Celica GT
- 优化了车辆标签
- 增加可筛选重复项

## 功能

- 查询车辆名称、车厂、车型、性能等级、驱动方式、获取途径与六维性能![车辆详情与六维性能](详细信息.png)
- 按车厂、车型、稀有度、性能等级、国家、驱动方式和获取途径筛选![车辆筛选界面](筛选界面.png)
- 在本地保存收藏状态、调教标签和车辆备注
- 展示收藏进度、仓库价值和车厂价值统计
- 提供猜车和车厂知识游戏![猜车游戏界面](游戏界面.png)
- 支持电脑与同一局域网内的移动设备共享收藏

## 界面预览

### 收藏主页

![FH6 汽车收藏主页](主页.png)

### 车辆详情

![车辆详情与六维性能](详细信息.png)

### 筛选界面

![车辆筛选界面](筛选界面.png)

### 猜车游戏

![猜车游戏界面](游戏界面.png)

## 使用方式

### 公共网站

公共版本只提供车辆图鉴和猜车功能：后续会增加其他功能

<https://fh6car.de5.net/>国内访问

https://fh6carwiki.carwiki.workers.dev/ 国外访问


### Windows 单文件版

从 [GitHub Releases](https://github.com/jebhi/FH6-Car-Collection/releases) 下载最新的 `FH6-Car-Collection-*-Single.exe`，双击即可运行，不需要安装 Node.js。

首次运行时，启动器会将网页资源释放到用户缓存目录。收藏记录保存在 EXE 同一目录下的 `portable-collection.json`，方便查看、复制和备份。

启动前可以选择：

- 仅本机访问，默认且推荐
- 允许同一局域网内的手机和电脑访问
- 自定义本地服务端口




## 构建

环境要求：

- Node.js 22.13.0 或更高版本
- 构建 Windows 启动器时需要 .NET Framework 4.x 自带的 C# 编译器

构建完整本地网站：

```bash
npm install
npm run build
```

构建公共网站：

```bash
npm run build:public
```

构建传统目录启动器：

```bat
scripts\build-launcher.cmd
```

构建单文件启动器：

```powershell
powershell -ExecutionPolicy Bypass -File scripts\build-single-file-launcher.ps1
```

启动器源代码位于 `launcher/`。

## 数据结构

- `data/cars.json`：网站使用的统一车辆数据库
- `images/cars/manifest.json`：车辆图片索引
- `collection.json`：空白收藏数据模板
- `portable-collection.json`：单文件启动器运行后生成的用户收藏文件，不提交到仓库

收藏记录也会保存在浏览器本地存储中。使用便携启动器时，同一服务地址下的设备可以通过本机服务进行同步；下载备份得到的 JSON 可以用于迁移收藏记录。

## 数据与图片

车辆资料和图片主要参考以下页面：

- [Forza 官方 FH6 车辆页面](https://forza.net/fh6cars)
- [Forza Wiki / Fandom 的 FH6 车辆页面](https://forza.fandom.com/wiki/Forza_Horizon_6/Cars)

更具体的来源记录见 `data/image-sources.json` 和 `data/wiki-source-audit.json`。

游戏名称、车辆品牌、商标、车辆图片、第三方数据和其他第三方素材的权利归各自权利人所有。这些内容不属于本项目原创源代码，也不包含在本项目的代码许可授权范围内。详细说明见 [NOTICE.md](NOTICE.md)。

## 许可协议

本项目原创源代码采用 [PolyForm Noncommercial License 1.0.0](LICENSE)，属于源码可见软件，不是 OSI 定义的开源软件。

该协议允许个人学习、研究、测试、娱乐和其他非商业用途，也允许协议规定的非商业组织使用、修改和分发本项目原创源代码。商业使用、商业部署、付费服务及以商业利益为目的的再分发，需要另行取得授权。

车辆图片、商标、游戏素材及第三方数据不包含在该许可授权范围内。本段仅为中文摘要，具体权利和义务以 `LICENSE` 中的英文协议正文为准。

## 反馈

欢迎通过 [GitHub Issues](https://github.com/jebhi/FH6-Car-Collection/issues) 提交问题或建议，也可以在[小黑盒](https://www.xiaoheihe.cn/bbs/user_profile_share?user_id=63246a07f347&h_src=heyboxapp)联系作者。
