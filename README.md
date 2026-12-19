# Kitten4 播放器

[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](LICENSE)
[![Platform](https://img.shields.io/badge/platform-Windows%20x64-lightgrey.svg)](#已知限制)
[![Download:Release](https://img.shields.io/badge/Download-kitten4%E6%92%AD%E6%94%BE%E5%99%A8-brightgreen.svg)](https://github.com/Demgden/kitten4_player_pro/releases/latest)

kitten4播放器的本地性能优化版本， `.bcm4` 双击就开，作品号粘进输入框就能玩

本项目对针对运行时进行性能优化，通常情况下能提供300%于官方的(最快)运行速度。

不同于[NecoC](https://github.com/NekoX-Lab/NekoC)（实验性编译器+运行时），本项目仅基于官方官方`player_v2`架构进行改良，故而兼容**所有**积木，就播放器方面综合表现目前最佳（注意仅限kitten4）

额外附有函数调用及性能消耗监测。

本readme对功能有详细介绍，如果想要更加简练的版本，见[pickcat](https://pickcat.dao3.fun/forum/post/01a1b445-701e-7307-8392-cf819aa8d815)

| 能做 | 不搞 |
|---|---|
| 打开本地 `.bcm4` / `.bcm` 作品 | 编辑作品、改积木 |
| 输入作品号或作品链接直接玩 | 上传、发布、分享作品 |
| 看「任务管理器」 | 改进程 |
| 登录后等同官方播放器（云变量） | 社区浏览、评论、点赞、小鱼干 |

实现笔记（逆向过程、接口细节、性能改动）见 [docs/PLAYER.md](docs/PLAYER.md)。

---

## 功能

**播本地作品**
- 拖进窗口、点「选择文件」、或把文件拖到 exe 图标上
- 运行一次 `安装文件关联.bat` 后，`.bcm4` 双击直接播
- 缺编译产物的作品（编辑器里没运行过、或被裁剪过）会自动现场编译补上，不再报「打开作品失败」

**按作品号播线上作品**
- 认这几种输入：`335327306`（作品id） / `player.codemao.cn/new/<id>` / `shequ.codemao.cn/work/<id>` / `pickcat.dao3.fun/works/<uuid>`
- 自动查版本，作者更新了会重下；下载完缓存在本地，第二次打开是秒级
- 断网时，之前打开过的作品照样能玩

**可选登录**
- 手机号 / 邮箱 + 密码登录编程猫账号，密码只在登录那一刻用一次，不落盘
- 登录后作品请求带身份，自己的未公开作品也能打开

**运行信息面板**（任务管理器式双页签）
- 标题栏「运行信息」或播放中按 `F9`，右侧浮层实时显示帧率、每帧脚本耗时、每帧执行积木数
- **进程**：按角色列出总耗时、占比和条形（克隆体归到所属角色），一眼看出是谁在拖性能
- **详细信息**：分列调用树，点一行就在左边展开它的子调用（自身 / 含子调用 / 调用次数），每列按消耗降序；
  可以按住拖动或 `Shift+滚轮` 横向平移，每列自己竖向滚动
- 点进程页的角色直接跳到它的调用树
- 面板关闭时不做任何计时，零开销；打开时约有 5~10% 的采样开销

**快捷键**
- `Ctrl+O` 打开文件 · `Ctrl+L` 输入作品号 · `Ctrl+R` 重开当前作品 · `F11` 全屏 · `F9` 运行信息

---

## 快速开始

### 绿色版

```bash
npm install
node tools/build_portable.js
```

产物在 `dist/Kitten4播放器/`，整个文件夹拷到任意位置，双击 `Kitten4播放器.exe` 即用，
不必安装、不写注册表。约 240 MB，体积主要是 Electron 运行时。

**或在[发布页](https://github.com/Demgden/kitten4_player_pro/releases/latest)直接下载编译版本（推荐）**

详细的中文使用说明是同目录的 `使用说明.txt`（打包时自动生成）。

### 编译源码

```bash
npm install
npm start          # 或 npm run dev，带开发者工具
```

需要 Node 18+ 和 Windows。首次运行会下载 Electron（约 100 MB）。

> 在 Windows Git Bash 里手动启动 Electron 时，前缀加上
> `env -u ELECTRON_RUN_AS_NODE -u NODE_OPTIONS`，否则可能以 Node 模式启动、
> 或打包脚本删除文件时报 `EBUSY`。原因写在 [docs/PLAYER.md](docs/PLAYER.md)。

---

## 用法

### 打开本地作品

三种方式，随便挑：

1. 把 `.bcm4` 文件拖进窗口
2. 点首页的「选择文件」
3. 把文件拖到 `Kitten4播放器.exe` 的图标上（等价于命令行带路径启动）

想双击就播，先运行一次 `安装文件关联.bat`（只写当前用户注册表）；不想用了运行 `卸载文件关联.bat`。

### 播线上作品

在首页输入框里填作品号，回车或点「在线播放」：

| 你手上的东西 | 直接粘进去就行 |
|---|---|
| 作品号 | `335327306` |
| 播放页链接 | `player.codemao.cn/new/335327306` |
| 社区作品页 | `shequ.codemao.cn/work/335327306` |
| PICKCAT 作品页 | `pickcat.dao3.fun/works/<uuid>`（会自动换成源作品号） |

第一次打开要下载作品数据（通常几 MB 到几十 MB），首页会显示解析、下载、启动的进度。
下载完存到本地，下次打开只比对版本，秒进画面。

### 登录（可选）

首页账号条点「登录」，填手机号或邮箱 + 密码。登录后：

- 拉作品、拉数据都带你的身份，**自己的私密作品可以直接用作品号打开**
- 作品里的云数据积木连官方服务器真实读写（排行榜、跨设备存档那类）

密码不保存。本地只留一个登录令牌，存在 `%APPDATA%\kitten4-player\account.json`，点「退出」即删。
不登录也能玩，只是云数据按本地模拟跑。

### 命令行 / 终端里控制

`tools/play.js` 把作品跑起来，全程在终端读数据，不用盯画面：

```bash
node tools/play.js 340256420                    # 作品号：自动下载到 _tmp/k4p_cache/ 再播
node tools/play.js examples/预瞄.bcm4 --seconds=5
node tools/play.js 340256420 --click=265,377 --hash=185,355,110,45
node tools/play.js 340256420 --var=pcKeyHeld --eval="document.title"
node tools/play.js 340256420 --shot=_tmp/a.png --keep
```

输出示例（`340256420` 实测）：

```
文件      340256420.bcm4  38.1 MB
打开      1.1s 到页面 / 9.0s 开跑，110 个解释器
帧率      1 fps   脚本 731.8 ms/帧   积木 1732.2k 块/帧
概况      41 角色 · 110 解释器 · 切片 7.0× · 空转 19.8 ms
  角色    386  708.0 ms/帧  96.7%
画面哈希  f39d26792346 → cb372282d95b  有变化
```

- `--click=x,y` 用**作品坐标**（960×720 那套），工具自己换算到窗口坐标
- `--hash=x,y,w,h` 取该区域的画面哈希：点击前后一样就是没反应，不用截图看
- `--var=名字,名字` 读全局变量（点击前后各读一次），`--eval=` 直接跑表达式
- 内部走 CDP（`--remote-debugging-port`），窗口只在你加了 `--keep` 时留着
- 拼着的官方打包版播放器开着时也能用：工具给每次运行单独的 `--user-data-dir`，
  不会被单实例锁挡住（手动 `npm start` 遇到「双击没反应、进程秒退」就是这个原因）

---

## 它为什么比官方页面快

不是因为播放器换了实现——用的就是官方 `player_v2`。快在两层：

**一、砍掉外壳。** 裸加载播放器。

**二、改运行时。** 

| 改动 | 效果 |
|---|---|
| 数学积木从 decimal.js 改原生浮点 | 单次运算 1337 ns → 21.7 ns（约 60×） |
| 去掉代码生成器里只为编辑器高亮服务的调度指令 | 生成源码 9.86 MB → 4.59 MB（−53%） |
| 解释器热路径（列表反查、时钟、让出判定、域函数转发） | 列表反查 5915 ns → 30 ns，时钟 609 ns → 83 ns |
| 生成代码骨架（死 pc 写入、帧字段提局部） | 真实脚本遍历 16.6 µs → 9.7 µs（+71%） |
| 作品数据本地托管 + 缓存 | 第二次打开 1 秒级，断网可玩 |

florr（335327306）实测「每帧用时」从 0.16 降到 0~0.09，画面里那个 `fps 51` 就是它跑出来的。
更完整的逆向过程、接口细节在 [docs/PLAYER.md](docs/PLAYER.md)。

---

## 数据存哪

```
%APPDATA%\kitten4-player\
  state.json      最近打开记录
  account.json    登录令牌（点退出即删）
  online\         在线作品缓存，删掉即可释放空间（会重新下载）
```

在资源管理器地址栏粘贴 `%APPDATA%\kitten4-player` 就能打开。

## 目录

```
src/main/     Electron 主进程：窗口、本地 HTTP 服务、在线作品、登录
src/player/   官方 player_v2 及构建产物、预编译器、运行信息面板
src/shell/    自绘标题栏 + 欢迎页 + 登录弹窗
tools/        打包、补丁、基准、CDP 探针脚本
docs/         PLAYER.md（实现笔记）、screenshots/
```

## 已知限制

**只有 Windows x64。** 目前只打包了 Windows x64，但代码本身是 Electron，
理论上换平台重新打包即可

---

## 声明与许可

本项目通过本地托管官方播放器，运行公开或自己拥有的作品。
**游戏内容、运行时、商标均归编程猫官方所有。**

本项目自身产物（`src/main`、`src/player` 下的脚本、`src/shell`、`tools`、文档）以
[MIT 许可](LICENSE) 发布

`src/player/build/` 里是官方播放器的构建产物，版权归官方。

请遵守官方服务条款：不要用登录态做自动化批量请求，不要用它分发他人作品，
也不要用于绕过平台的权限机制。

![欢迎页](docs/screenshots/welcome.png)
