# 示例

> 想要更完整的浏览器体验（示例库 / 8 章引导教程 / 可视化剧本工坊）？
> 见 **[../demo/README.md](../demo/README.md)**，一条命令 `npm run demo:web` 即可打开。
> 本目录保留的是「最小接入示例」：每个文件只演示一件事，方便直接抄进自己的页面。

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
