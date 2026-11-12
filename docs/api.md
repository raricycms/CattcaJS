# API 参考

- [导入方式](#导入方式)
- [CattcaInterpreter](#cattcainterpreter)
- [回调](#回调)
- [方法与属性](#方法与属性)
- [run() 便捷函数](#run-便捷函数)
- [底层工具](#底层工具)
- [自定义定界符](#自定义定界符)
- [错误处理](#错误处理)
- [TypeScript 类型](#typescript-类型)
- [浏览器与 CDN](#浏览器与-cdn)

```js
import {
  CattcaInterpreter,
  run,
  parseScript,
  evalExpression,
  version,
  DEFAULT_DELIMITERS,
} from 'cattca';
```

CommonJS 同样可用：

```js
const { CattcaInterpreter, run } = require('cattca');
```

## 导入方式

| 环境 | 入口 |
| --- | --- |
| ESM（Node / 浏览器打包器） | `dist/index.mjs`（`import` 条件） |
| CommonJS | `dist/index.cjs`（`require` 条件） |
| 浏览器 CDN | `https://cdn.jsdelivr.net/npm/cattca@<version>/dist/index.mjs` |
| TypeScript | `dist/index.d.ts` |

运行时**零依赖**；`rollup` 只是开发期构建工具。

## CattcaInterpreter

```js
new CattcaInterpreter(options)
new CattcaInterpreter(outputCb, logCb, inputCb, choiceCb, delimiters) // 旧版位置参数
```

### 选项对象

```js
const interpreter = new CattcaInterpreter({
  output: (value) => {},   // 正文输出
  log: (value) => {},      // 日志 / 警告 / 错误
  input: async (name) => '',   // input text
  choice: async (options) => options[0], // input case
  delimiters: { open: '</', close: '/>' },
});
```

所有回调都是可选的；不传时使用安全默认值（输出与日志忽略，`input` 返回空字符串，`choice` 返回第一项）。

## 回调

### `output(value)`

收到两类值：

- 普通文本（`string`）
- `apply` 表达式的值（可能是 `number`、`boolean`、`string` 等）

```js
const interpreter = new CattcaInterpreter({
  output: (value) => screen.append(String(value)),
});
```

### `log(value)`

收到：

- `log` 命令的值
- `未知命令：...`、`goto 未找到标签：...`、`input case 未匹配到选项：...`
- `执行错误：<消息>`

### `input(name)`

`input text` 触发，参数是变量名，返回字符串（或 Promise）。

### `choice(options)`

`input case` 触发，参数是选项目文本数组，返回其中一个字符串（或 Promise）。

## 方法与属性

| 成员 | 说明 |
| --- | --- |
| `load(source)` | 载入源码并重置状态，返回 `this` |
| `run()` | 运行到结束，返回 `Promise<this>`；运行期错误不会 reject，而是写入 `error` |
| `reset()` | 清空变量、标签、指针与 `error`，保留回调与定界符 |
| `execute(line)` | 执行一条已解析的行（高级用法） |
| `source` | 当前源码字符串 |
| `lines` | 解析后的行数组：`{ type: 'text' \| 'command', content }` |
| `labels` | 标签名 → 行下标（无原型对象） |
| `vars` | 变量表（无原型对象） |
| `pointer` | 当前执行位置 |
| `running` | 是否仍在运行 |
| `error` | 最近一次运行错误（`Error \| null`） |
| `delimiters` | 当前定界符 `{ open, close }` |
| `outputCb` / `logCb` / `inputCb` / `choiceCb` | 当前回调 |

### 例：逐行调试

```js
const interpreter = new CattcaInterpreter({ output: console.log });
interpreter.load(source);

while (interpreter.running && interpreter.pointer < interpreter.lines.length) {
  const line = interpreter.lines[interpreter.pointer];
  console.log('执行：', line);
  await interpreter.execute(line);
  interpreter.pointer++;
}
```

### 例：自定义选择 UI

```js
const interpreter = new CattcaInterpreter({
  output: (value) => render(String(value)),
  choice: (options) => new Promise((resolve) => {
    renderButtons(options, (picked) => resolve(picked));
  }),
});
```

## run() 便捷函数

```js
const { output, logs, interpreter, error } = await run(source, {
  // 可选：和构造器一样的回调
  output: (value) => {},
  log: (value) => {},
  input: async (name) => '',
  choice: async (options) => options[0],
  delimiters: { open: '{{', close: '}}' },
});

console.log(output); // 输出值数组
console.log(logs);   // 日志值数组
console.log(error);  // Error | null
```

适合脚本、测试或不需要自定义 UI 的场景。

## 底层工具

### `parseScript(source, delimiters?)`

把源码解析为行与标签索引：

```js
const { lines, labels } = parseScript('你好</apply 1/>');
// lines: [{ type: 'text', content: '你好' }, { type: 'command', content: 'apply 1' }]
// labels: {}
```

### `evalExpression(expression, variables?)`

按 Cattca 规则求值：

```js
evalExpression('1 + 2');                 // 3
evalExpression('a + 1', { a: 1 });       // 2
evalExpression('"文本"');                // '文本'
evalExpression('未声明');                // '未声明'（回退为原文）
```

### 其他

- `DEFAULT_DELIMITERS`：`{ open: '</', close: '/>' }`（冻结对象）
- `version`：与 `package.json` 一致的版本号
- `splitTopLevelSemicolons` / `splitTopLevelByChar` / `splitByArrowTopLevel` / `normCmd` /
  `findTopLevelChar` / `escapeRegExp` / `isIdentifier`：解析辅助函数

## 自定义定界符

```js
const interpreter = new CattcaInterpreter({
  delimiters: { open: '{{', close: '}}' },
});
interpreter.load('你好{{ let a = 1; apply a }}');
```

定界符必须是两个非空字符串；不合法会抛出 `TypeError`。

## 错误处理

- 语法/运行期错误**不会**让 `run()` reject，而是：
  - 调用 `log('执行错误：...')`
  - 设置 `interpreter.error`
  - 停止运行
- 这样设计是为了让 UI 能统一展示错误，而不必到处 `try/catch`。
- 如果你需要失败即抛出，可以检查 `interpreter.error` 后自行 `throw`：

```js
await interpreter.run();
if (interpreter.error) throw interpreter.error;
```

## TypeScript 类型

```ts
import type {
  CattcaInterpreter,
  CattcaInterpreterOptions,
  CattcaLine,
  OutputCallback,
  InputCallback,
  ChoiceCallback,
  Delimiters,
  RunResult,
} from 'cattca';
```

声明文件随 `dist/index.d.ts` 一起发布，`exports` 已配置 `types` 条件。

## 浏览器与 CDN

```html
<script type="module">
  import { CattcaInterpreter } from 'https://cdn.jsdelivr.net/npm/cattca@0.1.0/dist/index.mjs';

  const interpreter = new CattcaInterpreter({
    output: (value) => { document.body.append(String(value)); },
  });
  interpreter.load('</apply "Hello, Cattca!"/>');
  await interpreter.run();
</script>
```

- 浏览器用户请使用 `dist/index.mjs`（已打包、无相对导入），不要直接引用 `src/` 之外的路径。
- 页面若启用严格 CSP（禁止 `unsafe-eval`），表达式兜底求值会失效，请只使用字面量与变量。
- 想直接看浏览器里的完整效果（编辑器、打字机、选项按钮、变量面板），
  在仓库根目录运行 `npm run demo:web` 打开 [Cattca Playground](../demo/README.md)；
  Demo 中的播放器组件（`demo/assets/player.js`）也可以直接抄进自己的项目。
