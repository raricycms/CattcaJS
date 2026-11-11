# 示例

| 文件 | 说明 |
| --- | --- |
| `stories/sleep.cattca` | 睡觉循环（input case + goto） |
| `stories/door.cattca` | 推门尝试（计数 + 多个 if 分支） |
| `node.mjs` | 在 Node.js 里接入自定义输入/选择回调 |
| `browser-prompt.html` | 浏览器 `prompt` 版示例 |
| `browser-buttons.html` | 浏览器按钮选择版示例 |

## 运行

```bash
# Node 示例（默认跑 sleep.cattca）
npm run demo

# 指定剧本
node examples/node.mjs examples/stories/door.cattca

# 用 CLI
npx cattca examples/stories/sleep.cattca
```

浏览器示例需要静态服务器（ES module 不能用 `file://` 直接打开）：

```bash
npx serve .
# 打开 http://localhost:3000/examples/browser-buttons.html
```

浏览器示例直接 `import '../src/index.js'`，因此改动 `src/` 后刷新即可看到效果，无需构建。
