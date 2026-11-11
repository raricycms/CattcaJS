# 更新日志

本项目遵循 [语义化版本](https://semver.org/lang/zh-CN/)；版本号变更见 `package.json`。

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
