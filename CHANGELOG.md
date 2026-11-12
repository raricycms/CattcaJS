# 更新日志

本项目遵循 [语义化版本](https://semver.org/lang/zh-CN/)；版本号变更见 `package.json`。

## [Unreleased]

### 新增

- **Cattca Playground**（`demo/`）：可本地打开的完整浏览器 Demo，含首页、示例库、
  8 章引导教程、可视化剧本工坊（编辑器 + 播放器 + 变量/日志面板）
- `npm run demo:web`：零依赖静态服务器（`scripts/serve.mjs`），自动打开 Demo
- 7 个示例剧本（`demo/stories/*.cattca`），覆盖语法导览、短篇剧情、循环、条件、
  随机表达式与多个结局
- 可复用播放器组件（`demo/assets/player.js`）：打字机、选项按钮、内联输入、
  章节/变量回调、取消/重来、死循环与输出量保护
- 引导教程的习题校验器（`demo/assets/tutorial-checks.js`）与进度保存
- `test/demo.test.js`：示例剧本多策略冒烟、教程片段与校验器、静态服务器与页面资源检查
- 发布包新增 `demo/` 目录

### 变更

- `README.md` 增加「本地 Demo」章节与开发命令；`examples/README.md` 说明与 Demo 的分工
- `package.json` 的 `files` 白名单加入 `demo`

## [0.1.0] - 2026-11-11

首个发布版本。

### 新增

- `CattcaInterpreter` 解释器：文本输出、命令块、`let` / `set` / `apply` / `log` /
  `label` / `goto` / `if` / `input text` / `input case` / `exit`
- 同时提供 ESM（`dist/index.mjs`）、CommonJS（`dist/index.cjs`）与 TypeScript 类型
- `run()` 一次性执行助手、`parseScript()` / `evalExpression()` 底层工具
- 浏览器 CDN 可直接使用，零运行时依赖
- 命令行工具 `cattca <file>` / `cattca -`
- 自定义命令定界符（默认 `</` 与 `/>`）
- 回调式 IO：输出、日志、文本输入、选项选择
- `node:test` 单元测试与 GitHub Actions CI / 发布工作流
- 语法、API、发布文档与示例

### 修复（相对仓库早期版本）

- 修正解析器中反斜杠转义被二次转义、导致转义与数字字面量判断失效的问题
- 修正文本片段行首换行未被去除的问题
- `set` / `let` 解析 `=` 时忽略引号内的等号
- `input case` 支持中文/Unicode 变量名与带引号的选项文本
- 运行期错误会被保存到 `interpreter.error` 并附带上行号无关的明确消息
