# 播放器：实现笔记

面向「要改这个项目的人」。使用说明见根目录 [README](../README.md)。

播放器是纯前端产物（官方 `player_v2`），外面套一层 Electron 壳。外部行为只有三件事：
打开本地 `.bcm4`、用作品号拉线上作品、可选登录。为了做到这三件事，内部把一个官方播放器
需要的东西全部伪造成本地实现。

---

## 总线：一个本地 HTTP 服务，伪装成官网

播放器需要 `client_config.json` 告诉它接口在哪、需要一个路径拿到作品、需要 `/web/users/details` 拿用户。
`src/main/server.js` 起一个单端口服务把这些全接下来：

```
/kn/build/*              官方静态资源（原样托管）
/new/client_config.json  把 creation_api / api / open_service_api 全指向本地
/new/<token>             文档请求 → 播放器宿主页；数据请求 → 作品 JSON
/api/work/info/<id>      作品元信息
/web/users/details       未登录回 401，登录后透传官方用户对象
/k4p/compile.js, cloud.js  页面侧注入脚本
/k4p/compile-result      POST 编译结果回传
```

`/new/<token>` 一个路径担两个角色，靠 `Sec-Fetch-Dest` 和 `Accept` 区分是「请求页面」还是「请求作品数据」
——播放器加载非数字路径时会直接把 `location.pathname` 当数据地址拉。

有几个必须踩准的点：

- `/web/users/details` 回 200 空对象会让播放器 `reading 'nickname'` 崩掉，所以只能用 401；
- CORS 必须回显 Origin 加 `Allow-Credentials`，不能用 `*`；
- `HEAD /new/<token>` 不能带 `Content-Length`，否则注入后长度不符会让播放器提前断开连接。

---

## 阶段 1：让缺编译产物的作品能播

本地 `.bcm4` 是**编辑器工作区格式**，不是运行时格式。两处关键差异：

1. 积木参数在 `blocks[id].fields` / `shadows` 里，还有 `connections` 映射，而运行时只认 `params`
2. `theatre.scenes[].actors` 是空数组

第二点是致命伤。运行时按 `scenes[].actors` 建场景角色层，空数组会让 `o.actors` 只有 3 项，
克隆类积木按 id 找角色失败 → 抛 `throw_block_type_error('mirror')` → 界面卡在「初始化」
并提示「作品积木还有点小问题」。

修复分两步：

- **编译**：`src/player/compile.js` 在页面侧拦下作品 XHR，调用内核自带的 `JSONEntityCompiler`
  补出 `compile_result`，再按编辑器保存流水线补全（去循环引用 → `params.NUM` 转字符串 →
  建 `running_group_id` → 删 `block_data_json`）
- **排版**：`server.js` 的 `normalizeProject()` 按 `scene.group_order`（图层从上到下）+
  `theatre.groups[id].actors` 展平，然后**整体反转**（运行时数组是自底向上），
  已用线上同作品逐项比对验证一致

结果：florr 这类 4.72 MB / 15 个实体的作品，编译耗时 136~185 ms，补全后产物 22.7 MB 压到 10.1 MB。

> 内存里改 XHR 的 `responseText` 对这类作品无效——播放器读完就 `open_default` 了。
> 有效做法是页面编译完 POST 回服务端，服务端拼成完整作品缓存，再 `location.reload()` 走原生加载路径。

---

## 阶段 2：让它跑快一点

### 数值层

数学积木的分派器最终都 `.toNumber()`，所以不存在「decimal 保证精度」的实际收益，只有代价。
微基准（ns/次）：

| 实现 | 耗时 | 覆盖 |
|---|---|---|
| 原版 decimal.js | 1337 | 100% |
| 仅整数快路径 | 1159（−18%） | 42.7% |
| **全原生** | **21.7（60×）** | 100% |

代价是浮点会长尾（`0.030000000000001137`），用 `Math.round(x * 1e12) / 1e12` 收拾掉，
开销约 2 ns。`tools/patch_num.js apply` 应用，`window.__k4pNative(0)` 运行时可回退，`restore` 还原。

florr 实测「每帧用时」0.16 → 0~0.09。

### 代码生成器

真正生成 JS 的是 `BINDING.OptiCompiler`（不是 `Compiler`，后者只有 `compile` / `compile_entity`）。
它在每个表达式前插一句 `X.EB(...)` 只为编辑器高亮当前积木，永不 yield，纯开销。
页面侧替换掉让出点的生成逻辑，把 `X.EB` / `X.ED` 内联成 `X.DB[g] = n`：

- `X.EB` 15924 → 0，`X.ED` 52624 → 0
- 生成源码 9.86 MB → 4.59 MB（−53%）
- 性能只提升 0.5%（本来占比就小，主要收益是体积和解析时间）

**`case n:` 不能删。** 它是层级恢复点：内层 yield group 恢复时，外层 `switch` 必须先跳回
「正在执行这条语句」才能再进内层 switch。删掉之后作品会卡在「加载图片资源(0/174)」。

---

## 阶段 3：解释器自身的开销

阶段 2 解决了「积木做什么」的成本（数值、调度），阶段 3 转而处理「解释器怎么调积木」的成本
——每次都发生的通用路径。florr 采样里排名靠前的自时间：

| 函数 | 占比 | 干什么 |
|---|---|---|
| `optifun` | 16.9% | 生成代码主循环，switch 派发 + `pc` 写回 |
| `step_call_domain_function` | 11.1% | 每次积木调用都走的转发层 |
| `get_list_id` | 8.0% | 列表积木每次改动都要反查「这个数组是哪个变量」 |
| `do_step` | 7.6% | 每 tick 一次，含 `get_step_args` 的对象分配 |
| `current_interpreter_must_yield` | 2.6% | 让出判定，连查 3 张表 |
| `_wall_clock_now` | 2.0% | warp 循环每轮取时间 |

`tools/patch_rt.js` 一共改 8 处，全部是解释器自身的方法，不碰生成代码、不碰作品数据：

| 改动 | 做法 |
|---|---|
| `get_list_id` | 线性遍历全部变量（232 个）找数组引用 → `WeakMap` 反查缓存，命中后再校验 id 仍指向该数组 |
| `_wall_clock_now` | 每次都查 `typeof performance` 和 `performance.now` → 首次绑定后直接调用 |
| warp 时钟 | 每次迭代查一次 `performance.now()` → 每 64 次查一次（时间片 5 ms，损失可忽略） |
| 数值分派 `f` | 快路径提到 `try` 外、字符串键查表换成三元链；NaN / ±Infinity 直接返回，不再 new 两个 Decimal |
| `step_call_domain_function` | `Promise.resolve(o) === o` 每次都建一个 Promise → `o instanceof Promise` |
| `must_yield` | 内联判定，`running_interpreter_was_blocked` / `running_group_changed` 都没变时直接短路 |
| `step_after_potential_blocker` | 同上，省掉一次函数调用 + 两张表查询 |
| `get_var_or_list` | 变量读两次 `this.variables[t]` → 读一次 |

微基准（同一页面、同一变量表，10 万次平均）：

| 函数 | 改前 | 改后 | 倍数 |
|---|---|---|---|
| `get_list_id`（常态，命中） | 5915 ns | **30 ns** | **197×** |
| `wall_clock_now` | 609 ns | **83 ns** | 7.3× |
| `get_var_or_list` | 38 ns | 32 ns | 1.2× |

profile 里 `get_list_id`、`_wall_clock_now`、数值分派 `f`、`new Decimal` 全部从 Top 榜上消失。

**一个顺带修掉的 bug**：`f` 里原来写着 `var r = Math.round(...)`，而 `r` 正是外面 Decimal 构造器的名字
——`var` 提升把整个函数作用域的 `r` 都变成了局部变量，于是 `new r.Decimal(t)` 必然抛 `TypeError`，
被 `catch` 吞掉后退回原生运算。也就是说**慢路径（decimal）从来没有生效过**。改名成 `rr` 之后才真正按语义走：
只有结果为 NaN / ±Infinity 或操作数不是数字时才进 decimal。

> 端到端 fps 不能用来衡量这一阶段：florr 的场景负载每次启动都不同（一局里敌人数量、刷新区块数都在变），
> 同一份代码能跑出 23 fps 也能跑出 60 fps。只有微基准和「函数自时间占比」这两类指标跨运行可比。

### 阶段 3b：生成代码的骨架（`optifun`）

`optifun` 是 profile 里自时间最大的一项（16.9%），它本身不干游戏的事，只做 `switch` 派发和 `pc` 写回。
看完实际生成的源码后，骨架里有三块可以砍：

**一、循环体里还留着 `X.EB` 调用。** 阶段 2 只替换了 `state` 上的两个方法，而
`compile_repeat_forever` 那条路径是直接吐字符串的，压根没走它们：

```js
if (X.EB('bid', 'rbid', 'ent', 0, 23)) { return; }case 23:
```

`EB` 的实现是：

```js
step_before_expression(t, e, n, i, r) {
  return this.should_report_current_running_block && this.run_mgr.set_running_block(n, t),
         this.current_frame.program_counter[i] = r,
         false
}
```

播放器里 `should_report_current_running_block` 默认 `false`，`set_running_block` 只是给编辑器发
`block_running` 事件（播放器没有订阅者）。所以它**等价于一次纯 pc 写入 + 返回 false**，
`if (...) return;` 是死分支。

**二、嵌套语句连出一串空骨架。** 每层语句都会压一段 `pc` 写入，中间什么都不干：

```js
case 0: X.DB[0]=1;case 1: X.DB[0]=2;case 2: X.DB[0]=3;case 3: X.DA[1] = {};
```

只有最后一段可能被命中：中间没有让出点，跳转也只可能是「跳到该 case 然后立刻被下一段覆盖」。
删掉前两段对语义没有影响（真跳到被删的 case，也只是顺势落到下一段、pc 重新对齐）。

**三、`X.DB[0]=n` 每次都要查一次 `X` 的属性表。** 把帧字段提成函数局部变量即可：

```js
return function optifun(X) {var DB=X.DB,DA=X.DA,BC=X.BC,BA=X.BA;switch (DB[0]) {
```

帧对象是池化的：`frame.reset()` 会给 `program_counter` / `dynamic_data` 换新数组，
但那发生在**调用开始前**（`interpreter.reset()` 建帧时），单次 `optifun` 执行期间这些引用不变，
所以按调用取值是安全的。

三条都实现在 `src/player/compile.js` 的 `transformOptifun()` 里，通过包住
`OptiCompiler.prototype.wrap_with_top_level` 拿到「拼好的整段源码」再改写（这是唯一能拿到全文的位置）。
`?k4p_opt=0` 或 `localStorage.k4p_opt='0'` 可关闭，方便 A/B。

测量（骨架是纯 CPU 循环，没有场景方差）：

| 形态 | 每次遍历 300 块 | 相对官方 |
|---|---|---|
| 官方生成 | 0.170 ms | — |
| 阶段 2（EB/ED 内联） | 0.187 ms | −8.9% |
| ＋折叠空骨架 | 0.179 ms | −4.8% |
| ＋折叠＋帧字段提局部 | 0.118 ms | **+44%** |
| ＋再删裸 `X.DA[n]` 读 | 0.124 ms | +37%（无收益，已放弃这条） |

再拿**真实生成代码**（不是合成）在页面里跑全量遍历，`new Function` 两份对比，
`?k4p_opt=0` 时抓原始源码：

| 函数大小 | 原始 | 改写后 | 提升 |
|---|---|---|---|
| 587 KB | 16.6 µs | 9.7 µs | +71% |
| 305 KB | 1.75 µs | 1.20 µs | +46% |
| 223 KB | 0.50 µs | 0.35 µs | +43% |

结论：**收益几乎全来自「帧字段提局部」**，折叠骨架只占几个百分点，EB/ED 内联本身甚至是负的
（函数调用被 V8 内联后比手写 store 还便宜），但它是折叠的前提（统一成 `X.DB[g]=n` 后才好扫），所以留着。

一个副产品是生成源码小了约 12%（587 KB → 516 KB），`new Function` 的解析开销也跟着降。

### 阶段 3c：常用积木的域函数实现（`patch_df.js`）

阶段 3 优化的是「解释器怎么调积木」，这一层优化「积木本身怎么实现」。

**先踩清一个坑**：bundle 里有**三套**同名域函数实现。

| 位置 | 签名 | 用途 |
|---|---|---|
| `@557k` | `function(t)` | 编辑器 / 预览的 facade 版 |
| `@580k` | `function(t,e,n)` | **provider（移动端那套，运行时真正注册的）** |
| `@1649k` | `function(t,e,n,i)` | 主 `domain_function` 表 |

`Registry.register()` 里 `domain_function_list[u] = l` 是**无条件覆盖**，所以后注册的同名项会顶掉先注册的实现，但 index 不变。播放器里生效的是 provider 那套。

判断方法：`list[i].length` 保留 bind 前的元数——**len=3 才是真正在跑的**。实测 `math_arithmetic`、`get_time`、`change_variable`、全部 `lists_*` 都是 len=3；`text_*`、`logic_*`、`math_round/trig/single/number_property` 是 len=4（主表）。

**改了四项**（全部做过逐项对拍，约 30 万组随机/边界输入含异常路径）：

| 积木 | 改法 | 页面内实测 |
|---|---|---|
| `math_arithmetic` | 整数加/减/乘走原生，其余回落 `f` | 16.33 → 9.33 ns（**−43%**） |
| `lists_replace` | 合法下标内 `o[r]=v` 替代 `splice(r,1,v)` | 76.33 → 42.67 ns（**−44%**） |
| `text_join` | 前 4 个 `ADD` 直取，免逐次拼 `"ADD"+o` | 313 → 135 ns（**−57%**） |
| `change_variable` | 整数走原生加/减，其余回落 `f` | 116.67 → 109 ns（−7%，被门面调用淹没） |

整数分支必须保留 `f` 的回落：`f` 里那层 `Math.round(x*1e12)/1e12` 是浮点长尾收敛，绕过去就会漏出 `0.30000000000000004`。整数结果本身不会长尾，所以走原生是安全的。

**试过但放弃了**：把 `m[t.OP](t)` / `p[t.OP](t)` 这类小表派发改成 `switch`。node 微基准（轮转多个 OP）显示 −20%~−57%，但**真实作品里同一调用点的 OP 是常量**，V8 早把单态调用内联了；页面内实测 `logic_compare` 反而 +23%。判断依据要按「固定 OP」测，别按轮转测。

> 页面内微基准的噪声基线很大：未改动的对照项在不同轮次能差 ±25%。只有 ≥40% 的变化可信（同一项重复两轮方向一致）。

对拍脚本 `_tmp/df_equiv2.js`：从 `.df_orig` 取原实现、当前 bundle 取新实现，同一套桩 + 随机输入（含 `NaN` / `±Infinity` / `2^31` / 字符串 / 非数组）逐项比较返回值、抛错和数组终态。

---

### 阶段 3d：舞台数据控件同步（`patch_widget.js`）

数值浮点长尾会让「引擎与调度」暴涨——不是脚本慢，而是每帧 `after_update` 时把变量/列表更新
同步到舞台数据控件（监视器）的开销被放大：

- `set_variable` 每次赋值都发 `variable_update`（不判断值变没变），`list_update` 同理，帧末由
  `after_update` 处理器 flush 事件缓冲；播放器订阅者 `update_variables/update_lists` 对每个
  id 调 `draggable_container.get_variable(id).set_value(v)` / `get_list(id).update_values(arr)`，
  **不看控件是否可见**。florr 实测有 144 个变量控件（仅 8 个可见）+ 143 个列表控件（0 个可见），
  每帧约 46 个变量、27 个列表被同步。
- `VariableWidget.set_value` 里 `this.value.text === v` 拿字符串和数字比较恒为 false；真正决定
  重绘的是 PIXI Text 的字符串：整数短、经常同值时跳过；去掉四舍五入后 `-800.000000000002`
  这类长尾每帧都变 → 每帧重画文字纹理且字符串长数倍（微基准：100 次 set_value，整数 2.9 ms，
  长尾小数 16.2 ms，**5.6×**；宽度变化还会 `repaint()` 整个控件）。
- 改 4 处（全在播放器侧）：隐藏变量/列表控件只记 `__k4pPend` 不更新；控件基类 `set_visible`
  变可见时补刷 pending；`set_value` 先按 `String(v)` 比较。实测 florr「引擎与调度」
  2.3~3.0 ms（~30%）→ **0.5~0.7 ms（6~9%）**；A/B：给数字都加 `1e-13` 尾巴会明显反弹，还原即降回。
- **顺序**：`patch_widget.js` 的 `.widget_orig` 备份的是它 apply 前状态；`patch_num/rt/df/loader`
  的 restore 会把它盖掉，之后按 `num → rt → df → loader → widget` 重 apply 即可。

## 阶段 4：在线作品

官方有个匿名可用的接口：

```
GET https://api-creation.codemao.cn/kitten/r2/work/player/load/<id>
→ { name, preview, source_urls[], is_bcm4, updated_time, version }
```

- `source_urls` 是同一作品的多个历史版本，`[0]` 最新
- 不存在 → HTTP 422 + `{ error_code: "40204002" }`
- 线上产物**已经是运行时格式**（带 `compile_result`、`actors` 已排好），下载完不用再编译

PICKCAT 链接要先多解析一步：`GET pickcat.dao3.fun/api/v1/works/<uuid>` → `sourceWorkId` 就是原作品号。

实现上用 Electron 的 `net` 模块发请求（走 Chromium 网络栈，自动跟随系统代理和证书），
下载先写 `.tmp` 再 rename，每次打开都比对 `source_urls[0]` 与本地记录的 `sourceUrl` 决定是否重下。

**断网优先**：`net.isOnline()` 为 false 时直接走缓存，不发任何请求（否则每个请求都要等连接超时才报错，
体感是卡死）；造型离线化也会跳过。信息接口超时 8s（原来 20s），失败后同样退回上次的副本。
`K4P_OFFLINE=1` 可手动模拟断网。

**离线化**（`assets.js`，首次在线打开时做一次，`meta` 记 `stylesLocal` / `audioLocal`）：

- 造型图（`theatre.styles[].url`）：下载后内联成 data URI，整个作品 JSON 不依赖 CDN；
- 音频（`audio[].url`）：原文件按 url 的 sha1 落盘 `userData/audio/`，url 改成本地相对地址
  `/k4p/media/<sha1>`（`server.js` 同源回源）。不内联进 JSON（几 MB 一首，JSON 会爆），
  离线时 `Ot(url)` 的 XHR 走本机，一样能转成 data URL 给 AudioPlayer；
- MIDI 音色库（`kn-cdn /kitten/midi/*`，7 种乐器 × 22 音 + obb）：`main.js` 的
  `webRequest.onBeforeRequest` 重定向到 `server.js` 的 `/k4p/sf?u=...` 缓存代理，
  拉过一次后落盘 `userData/soundfont/`，下次断网也能初始化 MIDI。
  另外 `init_midi_module` 失败不再阻断加载（只是没有 MIDI 支持），避免「打开作品失败」。

---

## 阶段 5：登录与云数据

登录本身很简单——`POST /tiger/v3/web/accounts/login`，密码明文提交，官方客户端也没有前端加密，
拿回来的 JWT 存 `userData/account.json`。

麻烦的是云数据。播放器里的判定是：

```js
work_id && is_login && 作品声明了云变量 && auth_type
  → 连 wss://socketcv.codemao.cn:9096
否则
  → 「预览模式下，云数据会以本地形式运行」
```

我们直接把 `/new/<token>` 当顶层文档加载，没有父页面替它 postMessage，作品又是从本地 JSON 读的，
所以 **`work_id` 恒为空**——登录了也没用。`is_login` / `auth_type` 播放器自己请求
`/web/users/details` 就有了，不用管。

补法：`src/player/cloud.js` 轮询到内核就绪后 `dispatch(set_work_id)`。**但只写一次不够**——播放器加载作品时
会把 `project_states` 整个重置（实测写入后 33ms 被覆盖），而云数据入口 `Ct()`（模块 `TL4g` 导出 `d`）
只判一次、不重试，读到空值就锁死成预览模式。所以在 `store.dispatch` 外面包一层：
任何 action 落地后 `work_id` 若被清掉就立刻补回。同时 `client_config.json` 里的 `cloud_storage_api`
在登录时指回官方域名（未登录仍指本地，否则会卡住）。

> 别用 `__k4wreq('vxpV').m(true)` 事后补云变量：它就是整条 run 流程，会重建运行时/渲染容器，
> 把「盖章」画到画笔层的内容全部擦掉（florr 的花瓣卡槽变灰白就是这么来的）。

验证到 `CmCloud.socket.is_connected === true`、WS 地址里 `session_id` 等于作品号，就算真连上了。

---

## 运行信息面板

标题栏「运行信息」（或播放中按 F9）在播放器页面右侧挂一个浮层，实时显示当前作品跑得怎么样。
它挂的是**运行时自己的方法**，不解析生成代码，所以对「有积木数据」和「只剩编译产物」的作品都一样能用。

面板照任务管理器的样子分两页签：

- **进程**：一列角色，各自的总耗时、占脚本时间的比例、条状图。点某一行跳到「详细信息」并选中它。
- **详细信息**：**分列调用树**。根列是角色，点一行就在**左侧**冒出新的一列（它的子调用），
  每列按累计耗时降序；整条可以按住拖动或 Shift+滚轮横向平移，每列自己竖向滚动。列宽 176px，一屏差不多 3 列。

| 指标 | 取法 |
|---|---|
| 帧率 | 完整 tick 数 / 实际经过时间（跟下面的 ms 同一口径） |
| 脚本 / 帧 | 一个完整 tick 里所有 `run_mgr.update` 的耗时之和，窗口内均值；峰值放在 tooltip |
| 执行积木 | `interpreter.step_outputs.after_potential_blocker`（生成代码里的 `X.EC`）每个积木被调用一次，窗口内累计 ÷ 完整 tick 数 |
| 角色占比 | `OptiRunner.do_step` 的耗时按 `interp.metadata.typeclass_id` 归并 → 克隆体算在同一个角色下 |
| 角色内函数 | 同一次 `do_step` 的耗时归给栈顶 `proc_id`（自身）；栈上每个 `proc_id` 都累加（含子调用） |
| 调用边 | 栈顶换人时记一条 `proc_stack[-2] → proc_stack[-1]` 的边；栈变深算一次调用。详细信息的每一列就是某个 `proc_id` 的边表 |
| 其他开销 | `脚本/帧 − Σ角色`，即 update 内部除解释器之外的部分（任务调度、事件派发），面板里标成「其中·引擎与调度」 |
| 帧内空转 | `1000/帧率 − 脚本/帧`，update 之外（渲染合成、脚本让出后的空闲） |

几个实现上的取舍：

- **一帧 = 一个完整 tick，不是一次 `update()`**：warp 代码跑满时间片
  （`warp_interpreter_millisecond_time_limit`，播放器里是 100 ms）就会先让出、让屏幕刷新，
  于是同一个 tick 被切成好几次 `update()`（这是防 `while` 死循环的机制）。按 `update()`
  计帧的话，面板拿到的就是「某一帧执行了一半」的数。现在的做法：
  `step_outputs.after_iteration`（生成代码里每个循环末尾的 `X.EF`）在 warp 上下文里返回
  `true` 就说明本 tick 没跑完，把这几次 `update()` 的耗时、积木数先攒着，等整 tick 收尾
  才落一帧；面板也只在完整 tick 的边界上结算刷新，tick 很快时仍按 400 ms 的节拍，不会
  变成每帧刷。顶栏「切片 N×」＝窗口内平均一个 tick 被切成几次 `update()`。
  兜底：一直让不出去（warp 里真死循环）时，攒够 1 s 强行结算一帧，免得面板冻住。
- **只在面板打开时打补丁**：`hide()` 会把 `prototype.update` / `_step` / `do_step` 原样放回去，
  并把每个解释器 `step_outputs` 里换过的 `EC` / `EA` 恢复成原引用。关闭后零开销，
  这点用 `proto.update === orig`、`it.step_outputs.proc_call === raw` 验证过。
- **`do_step` 用「切换结算」而不是逐次取时间**：一次 `do_step` 只执行「栈顶函数的一段脚本」。
  计时只在栈顶 `proc_id` 变化或 `_step` 结束时取一次 `performance.now()`，把这段区间记给当时的函数。
  不这么做的话每次 `do_step` 要两次 `now()`（florr 每帧 2400 次），面板开着会吃掉 20% 帧率。
  调用边同理，只在栈顶变化时查一次表并把记录缓存在解释器上，结算时直接加。
- **`step_outputs` 必须逐实例替换**：解释器构造时就把 `step_after_potential_blocker` 等 `.bind(this)`
  存进 `step_outputs`，改原型对已有实例无效；新建的解释器在 `_step` 里补一次包装。
- **按 `typeclass_id` 而不是 `interpreter_id`**：florr 花瓣、子弹这类克隆体每个都是独立解释器，
  按解释器分组会得到一屏同名条目；按 typeclass 归并才是「这个角色一共吃了多少」。
- **`proc_id` 就是函数名**（`"墙碰撞"` / `"函数3"`，主脚本是 `__main__`），不需要额外的名字表。
- **不用 rAF 算帧率**：rAF 频率反映的是浏览器合成帧率，作品逻辑 tick 可能远低于它
  （实测面板里 rAF 60 fps、逻辑 22 fps 同时出现）。用完整 tick 数除以实际耗时才能和「脚本/帧」对上：
  `脚本 + 其他 + 空转 ≈ 1000/帧率`。
- **两页的数据口径不同**：进程页的条按「占脚本时间」画（同一根尺子，能看出这台机器被谁吃了），
  详细信息页的条按**本列第一名**归一（窄列里绝对值全挤在 2% 以下，看不出差异），右边数字仍是真实 ms。
- **换页/换选中才重建 DOM**：每次采样（400ms）只改数字和条宽，结构没变就不重建，
  所以横向平移位置不会被采样式刷新拽回去。
- 面板本身是 Shadow DOM，不吃播放器页面的全局样式；外层容器 `pointer-events:none`，只有面板本体接收鼠标。

对外入口：`window.__k4pProf.show() / hide() / toggle() / tab('proc'|'det') / snapshot()`；
壳侧的 `toggle-profiler` IPC 只是转发一次 `toggle()`。
`snapshot()` 返回 `{frame, roles: {tc: {ms, blk, fns: {pid: {self, inc, n}}, edges: {父: {子: {ms, n}}}}}, blocks}`，
方便外部脚本直接取数（`frame` 是每个**完整 tick** 的脚本耗时，不是每次 `update()` 的）。

---

## 运行时错误：停在报错画面 + 独立定位窗口

运行中抛运行时错误（典型：`lists_get_value_bad_index`，列表项越界 / 列表指针溢出）时，
不再只弹一条「作品积木还有点小问题」并自动重置成黑屏等待按播放，而是：

1. **冻结在报错那一刻**：`mt()` 补丁里 `cancelAnimationFrame(H)` + `rt = z.should_stop`，
   不调用 `ct()` / 不发 `set_run_error` / 不弹旧的 toast；同时 `AudioPlayer.stop_all_audio()` +
   MIDI `midiStop("all")` 静音。渲染循环不再 `G.update()`，所以 `RuntimeManager` 的
   `just_stopped` 不会走到 `clear()` + `runtime_manager.stop`，舞台画面原样保留。
2. **独立错误窗口**（不是播放器页面内的浮层）：
   - 播放器页面侧 `src/player/errbridge.js`（`/k4p/errbridge.js`，`page.html` 在 bundle 之前引入）
     定义 `window.__k4pShowRuntimeError(event)`：把错误事件整理成可跨进程传递的纯数据
     （`annotation.client_annotation` 的 `id` / `messages.index`、`block_id` / `block_type` /
     `entity_id`、`annotation.stack` 每帧 `proc_id`、`block_id`、`source_map_rbid`），经
     `src/player/preload.js` 暴露的 `k4pErr.report()` → IPC `k4p-runtime-error` 发给主进程；
     页面内不再插入任何浮层节点；
   - 主进程 `main.js` 用 `BrowserWindow` 新建「作品运行出错了 — Kitten4 播放器」窗口
     （`parent: win`，900×720 可缩放），加载本地服务 `/k4p/errview`（`src/player/errview.html`
     + `/k4p/errview.js`），预加载 `src/player/errpreload.js` 暴露 `k4pErrView.init/restart/onUpdate`；
     已有错误窗口时再次报错直接 `k4p-err-update` 刷新同一个窗口，不重复开窗；
   - `errview.js` 仍按原逻辑还原：**角色/场景 → 脚本（帽子积木）→ 函数 →（嵌套函数逐层）→
     出错积木**，并展示列表项越界的中文说明（含运行时实际项数 `messages.index`）；
   - **项数输入（INDEX）的积木结构**用缩进树展示（`math_arithmetic` → `A: 0 math_number`、
     `B: 变量[abcd] variables_get`），其它块参数（VAR/VALUE）也逐棵树列出；
     中文模板移植自 `tools4k4/tools/bcm4_read.py`，未知积木走 `type(k=v, ...)` 兜底；
   - 作品 JSON 由错误窗口同源 `fetch(payload.projectUrl)`（即 `/new/<token>`）取得，
     不再依赖播放器页面先保存原生 `fetch`；独立窗口模式下去掉半透明遮罩，内容铺满整个窗口。
3. **手动「重新开始」才重置**：窗口按钮经 `k4pErrView.restart()` → 主进程 `executeJavaScript`
   调播放器页面的 `window.__k4pErrRestart()`（补丁闭包里定义）：
   `set_run_error(false)` → `ct()` → `G.update()` 冲刷 `just_stopped`（触发 `pt()` 清舞台/状态）→
   发 `RESET` → `Lt()`（与封面播放键同一个启动入口）。确定性错误重新开始后会再次触发弹窗
   （主进程刷新同一个错误窗口）；若重启后 800ms 内没有再进入报错冻结（`window.__k4pErrFrozen`
   为假），主进程自动关闭错误窗口。直接关掉错误窗口不重置作品（画面保持冻结），可用主窗口
   工具栏「重新开始」/ Ctrl+R 重置（同时关闭错误窗口）。

测试：`_tmp/test_err.bcm4`（由 `examples/新的作品.bcm4` 改出，`函数1` 里直接读列表 `adf` 第 `(0 + abcd)` 项）。
验证点：错误内容显示在独立 `/k4p/errview` 窗口且播放器页面无浮层节点；窗口路径/标题/项数结构正确；
冻结时 `run_state=1`、`RuntimeManager` stopped 且未清场；点「重新开始」后再次报错刷新同一窗口，
重启成功路径错误窗口自动关闭；正常作品（`examples/预瞄.bcm4`）不会打开错误窗口。

---

## 性能数据

florr（335327306，7.6 MB，15 个实体），12 秒采样：

| 指标 | 数值 |
|---|---|
| 帧间隔 p50 | 66.7 ms（≈15 fps，官方有自动锁帧） |
| 脚本 / 渲染 / GC 占比 | 85.6% / 6.9% / 1.9% |
| 调度与状态机税 | ≈31%（optifun、do_step、increment_pc 等） |
| 积木函数 | ≈38%（其中 decimal 链约 40%） |

结论是脚本是唯一瓶颈，渲染只占 7%，所以优化全打在代码生成和数值层上。

> 注意：fps 和 ScriptDuration 占比都不可靠（fps 随场景剧烈波动，主线程本就 100% 饱和）。
> 只有受控微基准可信，`tools/bench.js` 用来定位热点、不用来比分数。

---

## 文件地图（播放器侧）

```
src/
  main/
    main.js      窗口、WebContentsView 布局、IPC、文件关联、最近打开
    server.js    本地 HTTP 服务；normalizeProject() 做工作区→运行时格式转换；
                 /k4p/media（离线化音频）、/k4p/sf（MIDI 音色库缓存代理）
    online.js    作品号解析、官方接口、缓存与断网降级；在线作品落盘后离线化
    assets.js    造型图内联为 data URI、音频下载到 userData/audio 并改写 url
    auth.js      账号登录、令牌持久化、cookie / Authorization 注入
  player/
    page.html    播放器宿主页（遮罩、自动点播放、隐藏登录条）
    compile.js   页面侧预编译器 + OptiCompiler 代码生成补丁
    cloud.js     注入 work_id，让云数据从模拟切到真实 socket
    profiler.js  运行信息面板（按需给 run_mgr.update / _step 计时，按角色归并）
    errbridge.js 运行时错误上报桥（播放器页内整理错误事件 → 主进程开独立错误窗口）
    errview.html 运行时错误窗口页面（独立 BrowserWindow 加载 /k4p/errview）
    errpreload.js 错误窗口预加载（k4pErrView.init / restart / onUpdate）
    errview.js   运行时错误窗口内容（角色→脚本/函数→积木定位 + 项数输入积木结构，重新开始按钮）
    build/       官方 player_v2 全套构建产物（已打补丁）
  shell/         自绘标题栏 + 欢迎页 + 登录弹窗
tools/
  build_portable.js  生成绿色版 dist/Kitten4播放器/
  patch_num.js       数值层改全原生，restore 可还原
  patch_rt.js        解释器热路径 8 处
  patch_df.js        常用积木域函数 4 项（整数快路径 / 下标赋值 / 免拼属性名）
  patch_widget.js    舞台变量/列表控件同步优化（隐藏跳过 + 显示补刷 + 字符串先比）
  patch_loader.js    加载阶段 4 处：运行时错误冻结+独立定位窗口（手动重新开始才重置）/ provider 列表
                     legacy / 造型加载进度计数 / MIDI 音色库初始化失败不再阻断加载
  patch_decimal.js   decimal 分派实验（count / stat / native / hybrid / int）
  bench.js           CPU 采样剖面 + 帧率
  probe.js           CDP 调试（执行 / 注入 / 截图 / 控制台捕获）
  instrument.js      给 bundle 埋运行时错误点，trace / restore
_probe/              一次性探针脚本（CDP 注入用），按主题命名
_bench/              profile / 截图 / 基准产物
```

应用代码约 3000 行，`src/player/build/` 是官方产物约 11 MB，不含在内。

---

## 调试开关

| 开关 | 作用 |
|---|---|
| `K4P_LOG=1` | 把播放器页面的 console 转发到终端，排查加载失败必开 |
| `K4P_DUMP=1` | 把页面编译拼装后的作品落盘到 `_probe/_assembled.bcm4`，可离线分析产物 |
| `?k4p_debug=1` | 保留 WebGL 绘制缓冲，便于外部截图读画面 |
| `?k4p_debug=2` | 把被吞掉的 Promise 拒绝打到控制台 |
| `?k4p_debug=3` | 打印所有 XHR 目标地址 |
| `?k4p_debug=4` | 记录每次 `Error` 构造，定位被吞的异常 |
| `?k4p_cg=0` / `localStorage.k4p_cg='0'` | 关掉代码生成器补丁，用于 A/B 对比 |
| `window.__k4pNative(0)` | 数值层回退到 decimal 原实现（`1` 切回全原生） |
| `F9` / 标题栏「运行信息」 | 开关右侧运行信息面板（`window.__k4pProf`） |

---

## 启动开关（和编辑器副本同步的一组）

`src/main/main.js` 顶部、`app.whenReady()` 之前：

```js
app.commandLine.appendSwitch('disable-renderer-backgrounding');
app.commandLine.appendSwitch('disable-background-timer-throttling');
app.commandLine.appendSwitch('enable-gpu-rasterization');
app.commandLine.appendSwitch('ignore-gpu-blocklist');
```

窗口失焦 / 被遮挡 / 最小化时，Chromium 默认把渲染进程降级、定时器压到 1 秒一次，作品里的计时器、
等待积木会跟着变慢；后两个让老显卡也走 GPU 光栅。`playerView` 本来就有
`backgroundThrottling: false`，这里补的是**全局**（含外壳窗口）并关掉定时器节流。
入参：`app.commandLine.appendSwitch` 必须在 ready 前调用。

---

## 踩过的坑

- **仓库不含 `.bak` / `.orig` / `.num_orig` 备份**（`.gitignore` 排除了），
  `patch_num.js restore` 在全新 clone 上会找不到源文件。要还原就先自己备份一份未打补丁的 bundle
- **`Compiler` 不是代码生成器**，`OptiCompiler` 才是。而且补丁必须容器就绪后立刻装，
  不能挂在 `compileProject` 里（第二次加载会跳过编译）
- **`instrument.js restore` 会冲掉数值补丁**（它用 `.bak` 覆盖 bundle），restore 之后要重跑 `patch_num.js apply`
- **自带 `compile_result` 但 `scenes[].actors` 为空的作品会卡在「初始化」**：页面侧看到有编译产物就跳过编译，
  `normalizeProject` 也就没机会补角色层。修法在 `server.js prepareProject()`——首次取作品数据时判断
  「有 compile_result 且哪个场景 actors 为空」，就地补齐后再返回（florr 21.7 MB → 10.5 MB）
- **CDP 回传 MB 级对象会被 SIGTERM**，大对象一律 `POST /k4p/dump` 落盘
- **截图要等 10~15 秒**，首帧加载图片资源慢，6 秒时可能还停在「正在加载图片资源(0/174)」
- 文件被占用时先 `taskkill //IM "Kitten4播放器.exe" //F`
- `lists_get_value` 的下标是 1-based，传 0 会抛 `lists_get_value_bad_index`（jelly car 就栽在这，属于作品自身问题）
- **改域函数前先看 `list[i].length`**：同名实现有三套，播放器跑的是 3 参数那套（provider）。改主表（4 参数）等于改死代码，页面里一点变化都不会有
- **`patch_df.js` 必须在 `patch_num.js` / `patch_rt.js` 之后 apply**：`.df_orig` 存的是 apply 前状态，`restore` 会把它整个盖回去
- **`patch_widget.js` 必须最后 apply**（`num → rt → df → loader → widget`）；任何前序补丁的 `restore` 都会把它盖掉，需重新 apply
- **`patch_num.js` 没有 `status` 命令**，任何非 `restore` 的参数都会从 `.num_orig` 重建整个 bundle——会把 `patch_rt` / `patch_df` 的改动一起冲掉。查状态就 `node tools/patch_df.js` / `node tools/patch_rt.js`，别对 `patch_num.js` 传参数。被冲掉后按 `rt apply` → `df apply` 顺序补回即可（两个脚本都幂等）

---

## 本地开发环境注意

Windows 上启动 Electron 和跑打包脚本建议加：

```bash
env -u ELECTRON_RUN_AS_NODE -u NODE_OPTIONS ./node_modules/electron/dist/electron.exe .
```

否则 Electron 会以 Node 模式启动（`ELECTRON_RUN_AS_NODE` 被继承），且某些环境下 `NODE_OPTIONS`
注入的 shim 会把 `fs.rmSync` 改成回收站操作，导致 G: 盘等路径删除报 `EBUSY`。

