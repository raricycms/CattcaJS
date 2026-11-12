# 贡献指南

感谢你愿意为 Cattca 做贡献！本文说明本地开发、测试与提交约定。

## 环境

- Node.js >= 18（推荐 22，见 `.nvmrc`）
- npm >= 9

## 本地开发

```bash
git clone https://github.com/raricycms/cattcajs.git
cd cattcajs
npm install
npm run build     # 生成 dist/（CJS 入口与发布需要；日常改 src/ 可跳过）
npm test
```

浏览器 Demo（Cattca Playground）：

```bash
npm run demo:web  # 零依赖静态服务器，自动打开 http://127.0.0.1:4173/demo/
```

它直接 import `src/index.js`，改完源码刷新页面即可看到效果；示例剧本与教程校验也包含在 `npm test` 里。

## 目录约定

| 目录 | 说明 |
| --- | --- |
| `src/` | 解释器源码，纯 ESM，无运行时依赖 |
| `bin/` | CLI 入口，只负责接真实 stdio |
| `demo/` | Cattca Playground：纯静态 Demo（页面、播放器、示例剧本、教程） |
| `scripts/` | 构建脚本与本地静态服务器（`npm run demo:web`） |
| `test/` | `node:test` 测试，按模块拆分 |
| `docs/` | 语法、API、发布文档 |
| `examples/` | 最小接入示例与剧本 |
| `dist/` | 构建产物，**不要手动修改或提交** |

## 提交前检查

```bash
npm run verify    # 构建 + 测试 + npm pack 内容检查
```

- 新增/修改行为必须补测试（`test/*.test.js`）
- 文档与代码行为保持一致；改语法请同步 `docs/syntax.md` 与 `README.md`
- 不要提交 `node_modules/`、`dist/`、`*.tgz`
- 提交信息使用 [Conventional Commits](https://www.conventionalcommits.org/)：
  `feat: ...`、`fix: ...`、`docs: ...`、`test: ...`、`chore: ...`

## Pull Request

1. Fork 仓库并从 `main` 开分支
2. 保持改动聚焦，一个 PR 只做一件事
3. 在 PR 描述中说明动机、行为变化与测试方式
4. 确保 CI 通过

## 行为准则

保持友善、尊重不同经验水平的贡献者。技术争论对事不对人。
