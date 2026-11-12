# Cattca Playground

用浏览器打开的 **Cattca 互动小说工作台**：读故事、学语法、写剧本，全部在一个纯静态页面里完成。

零第三方依赖、零构建步骤——只用了浏览器原生的 ES module 与 `node:http`。

```bash
npm run demo:web
# 自动打开 http://127.0.0.1:4173/demo/
```

> 请从**仓库根目录**启动静态服务器（demo 直接 `import '../src/index.js'`）。
> 如果有自己的静态服务器，把仓库根目录作为站点根即可，例如 `npx serve .`。

---

## 页面地图

| 页面 | 地址 | 能做什么 |
| --- | --- | --- |
| 🏠 首页 | `/demo/` | 了解 Cattca、直接试玩一段迷你故事、进入其它页面 |
| 📚 示例库 | `/demo/examples.html` | 7 个示例剧本：搜索、按难度/标签筛选、快速预览、一键试玩 |
| 🧭 引导教程 | `/demo/tutorial.html` | 8 章循序渐进教程 + 可运行片段 + 习题校验 + 进度保存 |
| 🛠️ 剧本工坊 | `/demo/play.html` | 编辑 `.cattca` 剧本、即时运行、查看变量/日志、分享与导出 |

## 功能一览

**阅读体验**

- 逐字打字机（可调速度 / 可关闭 / 点击跳过 / 尊重 `prefers-reduced-motion`）
- `input case` 渲染成选项按钮，支持数字键 `1`–`9` 快速选择
- `input text` 使用内联输入框，兼容中文输入法
- 章节名、运行状态、结束分隔线、出错提示
- 深色 / 浅色 / 跟随系统主题，选择会记住

**剧本工坊**

- 行号 + 手写语法高亮（命令、关键字、字符串、数字、`->`）
- 当前执行行与出错行高亮（把解释器 `pointer` 映射回源码行）
- 变量面板实时刷新、日志面板记录 `log` / 选择 / 输入 / 错误
- 死循环保护：超过步数 / 时间 / 输出量会自动停止并提示
- 草稿自动保存到 localStorage，刷新不丢
- 导入 / 导出 `.cattca`，一键复制分享链接（源码编码进 URL hash）
- 自定义定界符（`</ … />` 或 `{{ … }}`）演示
- 快捷键：`Ctrl/Cmd + Enter` 运行、`Tab` 缩进、数字键选择、点击正文跳过打字

**引导教程**

- 8 章：`apply` → 文本与命令块 → 变量 → `if` → `label`/`goto` → `input case` →
  `input text` → 综合练习
- 每章都有可运行的代码片段与一道可自动校验的练习
- 进度保存在本地，随时继续；支持 `?chapter=ch-3` 深链

## 目录结构

```
demo/
├─ index.html          # 首页
├─ examples.html       # 示例库
├─ tutorial.html       # 引导教程
├─ play.html           # 剧本工坊
├─ assets/
│  ├─ base.css         # 设计令牌 + 公共组件（导航/页脚/按钮/卡片/弹层/toast）
│  ├─ ui.js            # 主题、toast、剪贴板、文件、localStorage、分享编解码
│  ├─ player.js        # 可复用播放器组件（执行循环/打字机/选择/输入/保护）
│  ├─ player.css       # 播放器样式
│  ├─ stories.js       # 示例清单（CATALOG）与加载器
│  ├─ theme-boot.js    # 首屏前确定主题，避免闪烁
│  ├─ favicon.svg      # 站点图标
│  ├─ home.* / examples.* / tutorial.* / play.*   # 各页面样式与逻辑
├─ stories/*.cattca    # 示例剧本源码（独立的 .cattca 文件，CLI 也能直接跑）
└─ README.md
scripts/serve.mjs      # 零依赖静态服务器（node:http），npm run demo:web 使用
```

## 技术要点

### 为什么不用 `interpreter.run()`？

`run()` 会一路跑到底，中途无法停止或重来；一个 `</label 循环; goto 循环;/>` 会直接卡死页面。
播放器按 [API 文档](../docs/api.md) 的「逐行调试」方式自建执行循环，因此可以做到：

- 取消 / 重来 / 暂停在输入点
- 限制最大步数（默认 6000）、最大运行时间（20s）、最大输出字符数
- 捕获错误时知道停在哪一行，并把行号与命令内容展示出来

### 打字机与执行循环

解释器的 `output` 回调只负责把文本压入打字机队列；队列在 `requestAnimationFrame` 里逐字消费。
在弹出选项 / 输入框之前会 `await typewriter.idle()`，保证文字先读完再让人选。

### 其他地方

- 不引入任何运行时依赖，也不引入外部字体 / 图片 / CDN 资源，断网可用。
- 真实存在于 `src/` 的解释器被直接 `import`，所以改了解释器刷新页面就能看到效果。
- 页面 360px 起可用，键盘可操作，播放器对屏幕阅读器有 `aria-live` 播报。

## URL 参数与本地存储

| 参数 / key | 说明 |
| --- | --- |
| `?theme=light\|dark` | 强制主题（优先级最高，方便截图/演示） |
| `?story=<id>` | 工坊 / 示例页加载指定剧本（id 见 `assets/stories.js`） |
| `?speed=slow\|normal\|fast\|instant` | 工坊默认打字速度 |
| `?autorun=1` | 工坊加载后自动开始运行 |
| `?chapter=ch-3` | 教程直接定位到指定章节 |
| `#s=<base64>` | 工坊分享链接中的源码（UTF-8 URL-safe base64） |
| `cattca.theme` | 主题偏好：`system` / `light` / `dark`（缺省跟随系统） |
| `cattca.play.draft` | 工坊草稿 `{ source, storyId, delimiters }` |
| `cattca.play.settings` | 工坊设置 `{ typewriter, speed, delimiters }` |
| `cattca.tutorial.progress` | 教程进度 `{ completed: { 'ch-1': true } }` |

## 新增一个示例剧本

1. 在 `demo/stories/` 下新建 `my-story.cattca`（语法见 [`docs/syntax.md`](../docs/syntax.md)）；
2. 在 `demo/assets/stories.js` 的 `CATALOG` 里加一条元数据（id 与文件名一致）；
3. 跑 `npm test`——`test/demo.test.js` 会用多组选择策略把每个示例跑一遍，防止剧本写坏。

## 在自己的页面里使用播放器

```js
import { createPlayer } from './demo/assets/player.js';

const player = createPlayer(document.querySelector('#mount'), {
  typewriter: true,
  speed: 'normal',
  onState: (state) => console.log(state.status, state.vars),
  onLog: (entry) => console.log(entry.type, entry.message),
});

player.load('</let a = 1; apply a + 1/>');
await player.start();
```

只需要回调、不需要现成 UI 的话，直接用解释器即可（见 [`docs/api.md`](../docs/api.md)）：

```js
import { CattcaInterpreter } from 'cattca';

const interpreter = new CattcaInterpreter({
  output: (value) => screen.append(String(value)),
  input: async (name) => prompt(name),
  choice: async (options) => /* 你的选择 UI */ options[0],
});
```

## 测试与验收

```bash
npm test                    # 含 test/demo.test.js：示例剧本、教程片段与校验器、静态服务器
npm run demo:web -- --no-open
```

浏览器实测建议（本地）：

- 首页试玩、示例库筛选/预览、教程 8 章切换与习题、工坊运行/停止/重来/分享
- 深浅主题、360px 窄屏、`prefers-reduced-motion`
- 故意写一段 `</label a; goto a;/>` 验证死循环保护

## 已知限制

- 不能直接双击 `file://` 打开：浏览器会在 `file://` 下拦截 ES module 与 `fetch`。
  如果确实需要单文件离线版，可以基于现有 `src/` 用 rollup 内联出一个自包含 HTML（当前未提供）。
- 表达式兜底求值使用 `new Function`（见 [语法文档](../docs/syntax.md)），
  因此 Playground 只适合运行**可信剧本**；严格 CSP（禁止 `unsafe-eval`）的页面里只能使用字面量与变量。
- 所有逻辑跑在浏览器主线程：脚本写得太大时请用「跳过打字 / 停止」。

---

License: [MIT](../LICENSE) © 2026 Raricy
