# cattca

**Cattca 互动小说语言的 JavaScript 解释器** —— 用 `</ ... />` 命令块让文字“活”起来，可运行在浏览器与 Node.js 中。

[![npm version](https://img.shields.io/npm/v/cattca.svg)](https://www.npmjs.com/package/cattca)
[![CI](https://github.com/raricycms/cattcajs/actions/workflows/ci.yml/badge.svg)](https://github.com/raricycms/cattcajs/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

## Cattca 是什么？

Cattca 是一种文本标记语言，用来创作互动小说 / 文字互动游戏。在普通文本里穿插几行命令，就能实现分支、循环、算分、让读者做选择：

```cattca
你叫莱莉菥。
现在是早上六点，你醒了。

</let 睡觉次数 = 0; label 故事开始;/>
你要怎么做？
</input case:
  '继续睡觉' -> goto 睡觉:
  '起床' -> goto 起床;
/>
</label 睡觉; set 睡觉次数 = 睡觉次数 + 1;
if 睡觉次数 > 3 -> goto 睡过头/>
你睡不着，翻了个身。
</goto 故事开始;/>
</label 起床/>
结局一：你起床了。
</exit/>
</label 睡过头/>
结局二：你睡过头了。
</exit/>
```

`cattca` 是这套语言的 **JavaScript 实现**；Python 参考实现见 [Cattca](https://github.com/WiseDragon-chem/Cattca)。

### 特性

- **零运行时依赖**：纯 JavaScript，浏览器与 Node.js 通用
- **双格式**：ESM + CommonJS，附带完整 TypeScript 类型
- **回调式 API**：输出、日志、文本输入、选项选择全部可自定义，方便接入任何 UI
- **可定制定界符**：默认 `</ ... />`，也可以换成 `{{ ... }}`
- **自带 CLI**：`npx cattca story.cattca` 直接在终端跑剧本
- **完整本地 Demo**：`npm run demo:web` 一条命令打开 [Cattca Playground](demo/README.md)
  （示例库 / 8 章引导教程 / 可视化剧本工坊），零依赖、零构建
- **单元测试** 覆盖解析、求值、控制流、输入、CLI、Demo 与包元数据

## 安装

```bash
npm install cattca
```

浏览器里也可以直接通过 CDN 使用（无需构建工具）：

```html
<script type="module">
  import { CattcaInterpreter } from 'https://cdn.jsdelivr.net/npm/cattca@0.1.0/dist/index.mjs';
</script>
```

## 快速开始

### Node.js

```js
import { CattcaInterpreter } from 'cattca';

const story = `
你站在一扇门前。
</let 尝试次数 = 0;/>
</label 门口;
input case:
  '推门' -> goto 推门:
  '离开' -> goto 离开;
/>
</label 推门; set 尝试次数 = 尝试次数 + 1;
if 尝试次数 > 2 -> goto 放弃/>
门纹丝不动。
</goto 门口;/>
</label 放弃/>
你放弃了，转身离开。
</exit/>
</label 离开/>
你离开了。
</exit/>
`;

const interpreter = new CattcaInterpreter({
  output: (value) => process.stdout.write(String(value)),
  log: (value) => console.error('[log]', value),
  choice: async (options) => {
    // 这里换成你自己的 UI；为了让示例可直接运行，默认选择第一项
    return options[0];
  },
});

interpreter.load(story);
await interpreter.run();
```

### 一次性运行

如果不需要自定义 UI，可以直接用 `run()`：

```js
import { run } from 'cattca';

const { output, logs, error } = await run('</let a = 1; apply a + 1/>');
console.log(output); // [2]
console.log(logs);   // []
console.log(error);  // null
```

### 浏览器

```html
<script type="module">
  import { CattcaInterpreter } from './src/index.js'; // 或 CDN 的 dist/index.mjs

  const screen = document.createElement('pre');
  document.body.appendChild(screen);

  const interpreter = new CattcaInterpreter({
    output: (value) => { screen.textContent += String(value); },
    choice: async (options) => {
      const index = Number(prompt('请选择：\n' + options.map((o, i) => `${i + 1}. ${o}`).join('\n')));
      return options[index - 1];
    },
  });

  interpreter.load('</apply "你好，Cattca！"/>');
  await interpreter.run();
</script>
```

### 命令行

```bash
npx cattca examples/stories/sleep.cattca
# 或者从标准输入读取
cat story.cattca | npx cattca -
```

## 本地 Demo（Cattca Playground）

仓库自带一个可以直接在浏览器里玩的完整 Demo：**读故事、学语法、写剧本**。
纯静态页面，零第三方依赖，改完 `src/` 刷新即可看到效果。

```bash
npm run demo:web
# 自动打开 http://127.0.0.1:4173/demo/
```

| 页面 | 地址 | 说明 |
| --- | --- | --- |
| 🏠 首页 | `/demo/` | 项目介绍与迷你试玩 |
| 📚 示例库 | `/demo/examples.html` | 7 个示例剧本，可搜索 / 筛选 / 预览 |
| 🧭 引导教程 | `/demo/tutorial.html` | 8 章交互式教程，带可运行片段与习题校验 |
| 🛠️ 剧本工坊 | `/demo/play.html` | 编辑器 + 播放器 + 变量/日志面板，支持分享与导出 |

Demo 直接 `import '../src/index.js'`，因此**必须从仓库根目录**提供静态服务器
（`npm run demo:web` 已经内置了一个零依赖的 `node:http` 服务器；用任意静态服务器把仓库根目录作为站点根也可以）。
浏览器不允许 `file://` 下加载 ES module，所以不能直接双击打开。

完整说明见 **[demo/README.md](demo/README.md)**。

## 语法速览

| 写法 | 作用 |
| --- | --- |
| `普通文本` | 原样输出 |
| `</ 命令; 命令 />` | 命令块，`;` 分隔多条命令 |
| `let a = 1` | 声明变量（`let a` 声明为 `null`） |
| `set a = a + 1` | 给已声明变量赋值 |
| `apply a + 1` | 输出表达式结果 |
| `log a` | 写入日志（不进入正文） |
| `label name` / `goto name` | 标记位置 / 跳转 |
| `if 条件 -> 命令` | 条件为真时执行一条命令 |
| `input text name` | 读取一行文本到变量 |
| `input case: '选项' -> 命令: ...` | 让用户选择，可记录选择结果并跳转 |
| `exit` | 结束程序 |

完整语法、求值规则与边界情况见 **[docs/syntax.md](docs/syntax.md)**；API 见 **[docs/api.md](docs/api.md)**。

## API 摘要

```js
import { CattcaInterpreter, run, parseScript, evalExpression } from 'cattca';
```

- `new CattcaInterpreter({ output, log, input, choice, delimiters })`
  或旧版位置参数 `new CattcaInterpreter(outputCb, logCb, inputCb, choiceCb, delimiters)`
- `interpreter.load(source)` 载入脚本（会重置状态）
- `await interpreter.run()` 从头运行到结束
- `interpreter.reset()` 清空变量、标签与指针
- `interpreter.error` 最近一次运行错误
- `run(source, options)` 一次性运行的便捷函数
- `parseScript(source, delimiters)` / `evalExpression(expr, vars)` 底层工具

## 与 Python 参考实现的差异

`cattca` 目前实现了核心的文本、变量、运算、控制流与输入命令。以下能力尚未移植，欢迎贡献：

- `say` / `pass` 命令
- Cattca 对象与函数系统（`{@ ... }`、`{\ ... }`）
- 大括号语法糖（`{# ... }`、`{@ ... }`、`{\ ... }`）
- 注释语法

表达式求值使用 `new Function`（第 5 步兜底），因此只能运行可信脚本；如果页面启用了禁止 `unsafe-eval` 的严格 CSP，请只使用字面量和变量。

## 项目结构

```
cattca/
├─ src/               # 解释器源码（ESM，浏览器可直接加载）
│  ├─ parser.js       # 词法/行解析、定界符处理
│  ├─ evaluator.js    # 表达式求值
│  ├─ interpreter.js  # 解释器核心（执行循环）
│  ├─ cli.js          # CLI 实现（可注入 IO，便于测试）
│  ├─ index.js        # 公共入口
│  └─ index.d.ts      # TypeScript 类型声明
├─ bin/cattca.js      # CLI 入口
├─ dist/              # 构建产物：index.mjs / index.cjs / index.d.ts
├─ demo/              # Cattca Playground：首页 / 示例库 / 引导教程 / 剧本工坊
├─ examples/          # 最小示例：Node 脚本、浏览器 prompt/按钮示例与 .cattca 剧本
├─ test/              # node:test 单元测试 + 类型声明检查
├─ docs/              # 语法、API、发布文档
├─ scripts/build.mjs  # 构建脚本（rollup）
├─ scripts/serve.mjs  # 本地静态服务器（零依赖，npm run demo:web）
└─ tsconfig.json      # 类型声明检查配置
```

## 开发

```bash
npm install        # 安装开发依赖（rollup + typescript）
npm run build      # 生成 dist/（发布与 CJS 必需）
npm run typecheck  # 校验 TypeScript 类型声明
npm test           # 运行单元测试（node:test，含 demo 剧本与教程校验）
npm run demo       # 运行 Node 终端示例
npm run demo:web   # 启动 Cattca Playground（自动打开浏览器，零依赖）
npm run verify     # 构建 + 类型检查 + 测试 + npm pack 内容检查
```

浏览器里的 Demo 用 `npm run demo:web` 打开（见上文「本地 Demo」）。
`examples/browser-*.html` 保留为「最小接入示例」，同样需要静态服务器；它们的说明见
[examples/README.md](examples/README.md)。

## 发布

发布到 npm 的完整步骤（含 2FA、版本管理、GitHub Actions 自动发布）见 **[docs/publishing.md](docs/publishing.md)**。

## 贡献

见 [CONTRIBUTING.md](CONTRIBUTING.md)。提交前请确保 `npm run verify` 通过。

## License

[MIT](LICENSE) © 2026 Raricy
