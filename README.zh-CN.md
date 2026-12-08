# Code Studio

![code-studio-cover](code-studio-cover.png)

[English](README.md) · **简体中文** · [☕ 赞助](#sponsor)

[![Release](https://img.shields.io/github/v/release/ChuanfuChen/obsidian-code-studio?display_name=tag)](https://github.com/ChuanfuChen/obsidian-code-studio/releases)
[![License](https://img.shields.io/github/license/ChuanfuChen/obsidian-code-studio)](LICENSE)
[![Obsidian](https://img.shields.io/badge/Obsidian-1.5.0%2B-7C3AED)](https://obsidian.md)

在仓库里直接打开 `.py`、`.js`、`.ts`、`.go`、`.rs` 等 30 多种代码文件，用真正的 CodeMirror 编辑器阅读和修改——语法高亮、自动保存、代码折叠一应俱全；HTML、SVG、JSON、CSV 还能和源码左右并排实时预览；需要时按下运行键，输出就在同一个视图里。网页存档同样能读：`.webarchive`、`.mhtml`、`.mht`、`.enex` 会在笔记里还原成页面，图片和样式一个不少。

Obsidian 默认把陌生后缀当作附件：点开 `.py` 只有一个空白标签页，为了看十行代码都得切到 VS Code。Code Studio 把这类后缀注册成一等的文件视图，把「读、改、看、跑」四步都留在应用内。

## 功能

| | |
| --- | --- |
| **真正的编辑器** | CodeMirror 6 内核：语法高亮、行号、代码折叠、括号匹配与自动补全括号、缩进参考线、`Cmd/Ctrl+F` 查找替换、多光标、矩形选择、按语言缩进。 |
| **像 Markdown 一样自动保存** | 停止输入约两秒后写回仓库，`Cmd/Ctrl+S` 立即保存；工具栏显示「已保存 / 保存中… / 未保存」。 |
| **30 多种语言** | Python、JavaScript、TypeScript、JSX/TSX、JSON、HTML、CSS/SCSS、C/C++、C#、Java、Kotlin、Scala、Dart、Objective-C、Go、Rust、PHP、SQL、YAML、TOML、XML/SVG、shell、PowerShell、Ruby、Lua、Perl、R、Julia、MATLAB/Octave、Haskell、OCaml、Clojure、Swift、LaTeX、Dockerfile、Nginx、Diff、CMake、Visual Basic、Verilog、Fortran；并按文件名识别 `Dockerfile`、`Makefile`、`CMakeLists.txt`、`.env`、`.gitignore`。 |
| **实时预览** | HTML 与 SVG 在沙箱 iframe 中渲染；JSON 变成可折叠结构树；CSV/TSV 变成表格；其余文件显示符号大纲，点一下即跳到声明处。 |
| **运行并查看输出** | 仅桌面版。stdout/stderr 实时流入底部面板，附带退出码与耗时，可随时停止，默认 30 秒超时。执行前会弹窗确认，并显示将要运行的确切命令。 |
| **笔记里直接看代码** | `![[脚本.py]]` 会渲染成带行号的高亮只读代码块，附复制按钮和「用编辑器打开」；插件接管的每个后缀都支持，`#L12-L30` 只显示这一区间。 |
| **跟随主题的配色** | 高亮使用 Obsidian 自带的 `--code-*` 变量，任何明暗主题都自动适配，不额外塞一套自己的色板。 |
| **中英双语界面** | 命令名、设置项和提示语跟随 Obsidian 界面语言。 |
| **纯离线** | 不联网、不上报、不打包外部二进制；只读写你仓库里的文件。 |

## 安装

### 从社区插件市场

插件上架后：设置 → 第三方插件 → 浏览，搜索 **Code Studio**，安装并启用。

### 用 BRAT（上架前也能装）

1. 安装并启用 [BRAT](https://github.com/TfTHacker/obsidian42-brat)；
2. BRAT → Add Beta plugin → 填写 `ChuanfuChen/obsidian-code-studio`；
3. 在 设置 → 第三方插件 中启用 **Code Studio**。

### 手动安装

1. 从 [Releases](https://github.com/ChuanfuChen/obsidian-code-studio/releases/latest) 下载 `main.js`、`manifest.json`、`styles.css`；
2. 放进 `<你的仓库>/.obsidian/plugins/code-studio/`；
3. 重启 Obsidian（或执行「重新加载应用」），再启用 **Code Studio**。

文件夹名必须与 `manifest.json` 里的 `id`（`code-studio`）一致。

## 使用

在文件列表里点击任意已注册的文件即可打开。也可以：

- 命令面板执行 **Code Studio: 打开代码文件…**，模糊搜索整个仓库；
- 右键代码文件 → **用 Code Studio 打开**；
- 点击左侧边栏的图标。

| 操作 | 方式 |
| --- | --- |
| 立即保存 | `Cmd/Ctrl+S` |
| 运行当前文件 | `Cmd/Ctrl+Enter`，或工具栏 ▶ |
| 停止进程 | 工具栏 ■（会杀掉整个进程组） |
| 切换预览面板 | 工具栏面板按钮，或命令「切换预览面板」 |
| 切换输出面板 | 工具栏终端按钮，或命令「切换输出面板」 |
| 跳到某个符号 | 在大纲里点它 |

### 运行脚本

运行按钮只在桌面版出现。每种后缀对应一条命令模板，`{file}` 替换为绝对路径，`{name}` 为文件名，`{dir}` 为所在目录：

| 后缀 | 默认命令 |
| --- | --- |
| `py`、`pyw` | `python3 {file}`（Windows 上为 `python {file}`） |
| `js`、`mjs`、`cjs` | `node {file}` |
| `ts` | `node --experimental-strip-types {file}` |
| `sh`、`bash`、`zsh` | `bash {file}` |
| `go` | `go run {file}` |
| `java` | `java {file}` |
| `rb`、`php`、`lua`、`pl`、`r`、`jl`、`kt`、`swift`、`ps1` | 对应解释器 |

可在 设置 → Code Studio → 解释器覆盖 里新增或改写，例如：

```json
{
  "py": "/opt/homebrew/bin/python3.12 -u {file}",
  "js": "node --enable-source-maps {file}"
}
```

运行流程是：先保存文件，再用当前用户身份、以文件所在目录为工作目录执行。中间没有 shell，因此管道、重定向、`&&` 都不生效——需要的话写成 `.sh` 脚本。虚拟环境不会自动识别，请把覆盖项指向 `.venv/bin/python`。

## 在笔记里内嵌代码

`![[脚本.py]]` 和 `![[图片.png]]` 一样，直接在你写下它的位置渲染出来——**阅读视图和实时预览都支持**。

```
![[experiment.py]]
![[experiment.py#L12-L30]]
```

渲染结果是只读块：光标仍归笔记，文件依然在编辑器里改。块上有语言标签、行号、复制按钮，以及一个「用编辑器打开」的铅笔图标。长文件在框内滚动，不会把笔记撑开；超过行数上限（默认 400 行）的部分会截断并在下方显示计数，但复制按钮复制的仍是整个文件。

两个设置控制它：**代码内嵌高度** 与 **每个内嵌渲染的行数**。把 **在笔记里内嵌代码文件** 关掉，就回到原来的附件卡片；文件依然能从文件列表用 Code Studio 打开。

这里用的是静态高亮 HTML，而不是在笔记里再塞一个编辑器实例。嵌套的 CodeMirror 会和笔记自己的编辑器抢焦点、选区和剪贴板，而预览本来就不需要光标。高亮用的是编辑器同一套 `@codemirror/lang-*` 解析器，所以你看到的就是点开铅笔之后看到的颜色。

`.json`、`.yaml`、`.xml` 这些也一样按源码高亮；`.html` 也是——把 HTML 实时渲染出来是预览面板的职责，内嵌始终是「可编辑源码的预览」，而不是第三种文档形态。

## 网页存档

存网页容易，几年后再打开就未必了：每个浏览器都发明自己的容器，Obsidian 则统一当成陌生附件。Code Studio 读其中真正重要的三种：

| 格式 | 从哪来 | 打开后 |
| --- | --- | --- |
| `.webarchive` | Safari →「文件 → 存储为 → 网页归档」 | 还原成页面，原来的图片、CSS、字体都在 |
| `.mhtml`、`.mht` | Chrome/Edge「网页另存为 → 单个文件」；旧版 IE 的「网页档案」 | 同一思路，MIME 为 `multipart/related` |
| `.enex` | 印象笔记「导出笔记」 | 每条笔记排成可读的文章，附件一起显示；一个文件里有多条时给出选择器 |

实现方式：在内存里解开容器，把标记和 CSS 里的每一处引用（`src`、`href`、`srcset`、`url(…)`、`cid:`）改写成指向文件内部字节的地址。样式表特别处理：以 `<style>` 文本内联，并按**样式表自己的地址**解析其中的 `url()`，`@import` 也一路跟进去——如果整份样式表被当作 `data:` 链接塞进去，它里面的 `url(../fonts/icon.woff2)` 就会相对笔记本身去解析，整页图标全丢。脚本由 CSP 一律禁掉，全程不联网：页面呈现的是当年抓下来的内容，而不是今天服务器给的内容。

顶部信息栏会交代来源地址、保存时间和内联了多少资源，另有两个按钮：**打开原网页** 跳到线上版本，**查看 HTML** 在排版异常时查看还原后的源码。

### 在笔记里内嵌

`![[xx.webarchive]]` 会像 `![[图片.png]]` 一样直接渲染出页面——**阅读视图和实时预览都支持**。标题栏带文件名和一个**打开**按钮，想整页看时点它单独开标签页。这一行仍然可以点进去编辑或删除，和别的内嵌一样；切到源码模式则始终显示原始的 `![[…]]`。

```
![[SVG 编辑器推荐.webarchive]]
```

高度可以在设置里改；如果你希望笔记保持原样，也可以整个关掉，文件照样能作为标签页打开。

### 阅读视图修了什么

存档文件本身就带着"被保存那一刻"的伤，所以阅读视图专门处理最常见的四种：

- **截在屏幕上的弹窗。** Cookie 提示、"请先绑定手机号"、登录框都被冻结在页面上：一个盖住正文的固定层，外加 `<body>` 被锁住滚动。凡是铺满视口的固定层都会被隐藏，滚动锁一并解除——别家预览里文字被压住，通常就是这一条。
- **相对样式表地址的资源。** 字体、图标字体、`background: url(...)` 都按样式表自身的地址解析，文字保持设计时的字号与行高，不会因为字体缺失而挤在一起。
- **两层滚动条。** 在标签页里，iframe 会长到与页面等高，于是整个视图只滚一次。
- **莫名其妙的空白。** 从未随文件保存的引用会被计数并写在信息栏里，缺图有解释，而不是无声无息。

三条实话：

- **脚本一律不执行。** 阅读视图注入了禁止 JavaScript 的 CSP，所以存档里的单页应用、懒加载图片不会动。这是有意的：存档属于不可信输入。
- **链接和表单不会跳转。** iframe 沙箱没有开 `allow-top-navigation`。
- **大存档要等一下。** 一页 60 张图就是 20 MB 的 base64，慢的是第一次渲染，之后滚动正常。

### 与 embeds-plus 共存

`embeds-plus` 注册的正是同一批后缀（`html`、`webarchive`、`mhtml`、`mht`、`enex`），连
`![[xx.webarchive]]` 内嵌也重叠。而 Obsidian 里一个后缀只能属于**一个**视图，两个插件硬抢只会互相添乱。

所以 Code Studio 在加载时会先看 `embeds-plus` 是否已启用。如果启用，它整体让位：不注册任何一个存档后缀，不添加内嵌，设置页里连这几项都不显示，"用 Code Studio 打开"也不会出现在这些文件的右键菜单里。`embeds-plus` 照旧工作，什么都不用配。

停用 `embeds-plus` 并重载，Code Studio 会自己把后缀接过来。不需要讲究先后顺序，也不会出现"两个都只接管了一半"的状态。

在"能用"之外，Code Studio 还多做四件事：

- 样式表保留自己的基地址，图标字体和背景图不会退化成零尺寸。
- 把截屏时留下的遮罩层摘掉，并解除随之而来的滚动锁。
- 标签页里让框与内容等高；内嵌笔记时高度由你定。
- 顺便支持 `.enex`（印象笔记导出），一个文件里有多条笔记时给出选择器。

## 设置

| 设置项 | 默认值 | 说明 |
| --- | --- | --- |
| 文件扩展名 | 23 个常用后缀 | 由 Code Studio 接管的后缀，修改后立即生效；被其他插件占用的后缀会自动跳过并在下方列出。 |
| 自动保存 | 开 | 停止输入约 2 秒后写回。 |
| 字号 | 14 px | 编辑器文字大小。 |
| 缩进宽度 | 4 | 每级缩进的空格数。 |
| 自动换行 | 关 | 软换行。 |
| 行号 | 开 | 左侧行号栏。 |
| 高亮当前行 | 开 | 当前行背景。 |
| 默认打开预览面板 | 关 | 打开文件时自动展开。 |
| 启用运行脚本 | 开 | 显示运行按钮与输出面板。 |
| 运行前确认 | 开 | 弹窗显示确切命令。 |
| 超时时间 | 30 秒 | 超时后终止进程，`0` 表示不限。 |
| 解释器覆盖 | 空 | 扩展名到命令模板的 JSON 映射。 |
| 在笔记里内嵌网页存档 | 开 | 让 `![[xx.webarchive]]` 就地渲染。 |
| embeds-plus 开启时仍内嵌 | 关 | 开启后只补它没渲染的那部分内嵌。 |
| 实时预览里也渲染 | 开 | 编辑时同样渲染，而不只在阅读视图。重载后生效。 |
| 内嵌高度 | 600 px | 内嵌页面的高度，超出部分在框内滚动。 |

## 实现要点

```
已注册的后缀
  → CodeStudioView（TextFileView）
      → CodeMirror 6 EditorState，每个文件一个语言扩展
      → 自动保存：requestSave() → vault.modify()
      → 预览：iframe / JSON 树 / 表格 / 大纲（400 ms 防抖）
      → 运行：window.require("child_process").spawn(模板, { cwd })
```

几个值得说明的取舍：

- **用 `TextFileView` 而不是自己造面板。** 文件读写、脏标记、会话恢复都交给 Obsidian，标签页恢复和「重新加载应用」的行为与 Markdown 笔记完全一致。
- **每个视图一份 CodeMirror 状态，语言放在 `Compartment` 里。** 切换文件只重配语言，不重建编辑器，同一个标签页内切换时撤销历史和滚动位置都还在。
- **`child_process` 是懒加载的。** 只有按下运行时才去 require，所以同一个 `main.js` 在移动端也能正常加载，只是按钮被隐藏。
- **后缀是逐个注册的。** Obsidian 里一个后缀只能属于一个视图，且批量注册时只要有一个被占用就整批失败；否则一个 `.html` 冲突就会让所有后缀都失效。Code Studio 逐个注册、跳过被占用的，并在设置页列出它们。
- **不经过 shell。** 命令被拆成 argv 直接 spawn，带空格或 `$` 的路径不会破坏命令行；代价是 shell 语法不支持。
- **进程组。** macOS/Linux 上以 detached 方式启动子进程，停止时能把 `go run` 编译出来的二进制一起杀掉，而不只是杀个壳。

## 兼容性与限制

- **没有语言服务器。** 高亮、折叠、括号匹配都是本地完成，没有类型补全、没有 lint、没有跳转定义。这些需求请继续用 VS Code。
- **运行仅限桌面版。** 编辑、预览、大纲在移动端可用，运行按钮不出现。
- **一个后缀只能有一个主人。** Obsidian 里一个后缀只归一个视图。Code Studio 逐个后缀注册，已被别人占用的直接跳过并记在设置页里。最常见的情形是 `embeds-plus` 占着 `html`、`webarchive`、`mhtml`、`mht`、`enex`——想让谁生效，就停用另一个。
- **HTML 预览不解析相对资源。** iframe 是沙箱 + `srcdoc`，`./style.css` 和本地图片都不会加载，请内联或使用绝对地址。
- **运行是真实执行。** 插件不做沙箱，脚本拥有你账户的全部权限；打开来路不明的文件时请保留「运行前确认」。
- **超大文件**可以打开，但几 MB 以上高亮会变慢；JSON 预览遇到第一个解析错误就停下。

## 开发

```bash
npm install
npm run dev        # esbuild 监听 → main.js
npm run build      # tsc --noEmit + 压缩生产包
npm test           # API 桩冒烟测试 + jsdom 视图测试
```

目录：

```
src/main.ts          插件入口：视图、扩展名、命令、侧栏图标、右键菜单
src/view.ts          CodeStudioView：工具栏、CodeMirror、预览、输出面板
src/languages.ts     后缀 → 语言注册表（CM6 官方包 + legacy 流式解析器）
src/preview.ts       HTML/SVG iframe、JSON 树、CSV 表格、大纲
src/outline.ts       按语言族提取符号
src/runner.ts        懒加载 child_process、argv 构造、超时与终止
src/settings.ts      设置页
src/settings-data.ts 默认值与解释器模板
src/archive-view.ts  网页存档阅读视图（webarchive / mhtml / enex）
src/bplist.ts        二进制与 XML property list 解析（webarchive 容器）
src/webarchive.ts    Safari 网页存档 → html + 资源
src/mhtml.ts         MHTML/MHT 的 MIME 解析
src/enex.ts          Evernote 导出 → 笔记 + 附件
src/html-doc.ts      内联资源、注入 CSP、合成单个文档
src/md5.ts           MD5，用于 Evernote en-media 哈希
src/archive-render.ts 分发解析、缓存、把页面挂进 iframe
src/embed.ts         阅读视图里的 `![[xx.webarchive]]`（Markdown 后置处理器）
src/embed-cm.ts      实时预览里的同一个内嵌（块级装饰）
```

两条必须守住的规则。其一：Obsidian 自己带的那几个 CodeMirror 包（`@codemirror/state`、`@codemirror/view` 等）在 `esbuild.config.mjs` 里标成 **external**，由插件拿到的 `require` 解析到 Obsidian 自带的同一份实例。一旦打包进第二份副本，Obsidian 会拒绝整个编辑器扩展集，结果是所有笔记一片空白——1.2.0 就是这么翻车的。`tests/livepreview.mjs` 按同样方式构建扩展，重复打包会让它以那个原始报错直接失败。其二：内嵌**不替换源码行**。Obsidian 本来就会把 `![[xx.webarchive]]` 渲染成原生 `.internal-embed` 元素，插件只往这个元素里填内容。覆盖同一段的装饰属于**块级装饰**，CodeMirror 不允许插件提供（`Block decorations may not be specified via plugins`），而且还得跟 Obsidian 自己那一行的 widget 抢位置——两条都是死路，加起来耗了一整天。

测试会把插件打包到一份 Obsidian API 桩上、在 jsdom 中加载，然后实例化真实视图（含 CodeMirror），验证 `.py` 能高亮、大纲能生成、JSON 变成树、HTML 挂上沙箱 iframe、保存能把缓冲区写回仓库；另有网页存档解析与内嵌的四组用例。

<a id="sponsor"></a>

## 赞助

插件免费、MIT 许可、不带遥测。赞助完全自愿，也不会解锁任何功能——只是请我喝杯咖啡。

**支付宝 / 微信支付**

| 支付宝 | 微信支付 |
| :---: | :---: |
| <img src="assets/sponsor/alipay.png" width="220" alt="支付宝收款码"> | <img src="assets/sponsor/wechat.png" width="220" alt="微信赞赏码"> |

用对应 App 扫码即可；在电脑上看 README 时，直接拿手机对着屏幕扫。目前只支持支付宝和微信，暂不接受银行卡和银行转账。

金额随意，不捐也完全不影响使用。谢谢你把插件用起来。

## 许可

[MIT](LICENSE) © 2026 ChuanfuChen

打包的第三方代码（CodeMirror 6、Lezer、legacy modes、各语言包）均为 MIT，详见 [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md)。

## 致谢

感谢 Obsidian 团队提供的插件 API，以及 Marijn Haverbeke 与 CodeMirror 贡献者——这个插件的编辑器完全建立在他们的工作之上。