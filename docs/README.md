# 文档索引（播放器）

| 文档 | 内容 |
|---|---|
| [../README.md](../README.md) | 面向使用者：功能、用法、打包、已知限制 |
| [PLAYER.md](PLAYER.md) | 面向改代码的人：本地 HTTP 伪装、预编译器、运行时补丁、运行信息面板、调试开关 |

`screenshots/` 是 README 引用的截图。

---

## 怎么查

| 你手上的问题 | 去哪 |
|---|---|
| 作品打不开 / 卡在「初始化」/ 云数据不连 | [PLAYER.md](PLAYER.md)（阶段 1、5） |
| 想让它跑得更快（数值、代码生成、解释器） | [PLAYER.md](PLAYER.md)（阶段 2、3） |
| 想加 / 改运行信息面板 | [PLAYER.md](PLAYER.md)（运行信息面板） |
| 忘了某个开关叫什么 | [PLAYER.md](PLAYER.md)（调试开关） |
| 环境起不来（`ELECTRON_RUN_AS_NODE` / `EBUSY`） | [PLAYER.md](PLAYER.md)（本地开发环境注意） |

---

## 代码边界

```
src/main/    Electron 主进程（窗口、本地服务、在线作品、登录）
src/player/  官方 player_v2 构建产物 + 预编译器 + 云数据 + 运行信息面板
src/shell/   自绘标题栏 + 欢迎页
tools/       打包 / 运行时补丁 / 基准 / CDP 探针
docs/        本目录
```

完整文件地图见 [PLAYER.md](PLAYER.md) 的「文件地图」。
