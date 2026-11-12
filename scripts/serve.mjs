#!/usr/bin/env node
/**
 * 本地静态服务器（零依赖，只用 node:http）。
 *
 * demo/ 使用浏览器原生 ES module 直接 import `../src/index.js`，
 * 因此不能用 `file://` 打开，需要一个静态服务器；这个脚本就是为此准备的，
 * 不需要安装 serve / http-server / vite 等任何额外依赖。
 *
 * 用法：
 *   npm run demo:web                     # http://127.0.0.1:4173/demo/
 *   node scripts/serve.mjs --no-open     # 不自动打开浏览器（CI/远程环境）
 *   node scripts/serve.mjs --port 5000   # 指定端口（被占用时自动顺延）
 *   node scripts/serve.mjs --host 0.0.0.0
 *
 * 服务器只把仓库根目录作为根（这样 `/src/index.js`、`/demo/`、`/examples/` 都能访问），
 * 并屏蔽 .git、node_modules 等不该被本地预览的目录。
 */

import http from 'node:http';
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

/** 仓库根目录（scripts/ 的上一级）。 */
export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/** 扩展名 → Content-Type。 */
const MIME_TYPES = Object.freeze({
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.cattca': 'text/plain; charset=utf-8',
  '.md': 'text/plain; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.yml': 'text/plain; charset=utf-8',
  '.yaml': 'text/plain; charset=utf-8',
});

/**
 * 根据文件路径返回 Content-Type。
 * @param {string} filePath
 * @returns {string}
 */
export function mimeFor(filePath) {
  return MIME_TYPES[path.extname(String(filePath)).toLowerCase()] || 'application/octet-stream';
}

/** 不允许通过静态服务器访问的顶层目录 / 文件片段。 */
const BLOCKED_SEGMENTS = new Set(['.git', 'node_modules', '.npm-cache', '.idea', '.vscode']);

/**
 * 把 URL 路径解析为仓库内的真实文件路径；越界或不合法时返回 null。
 * @param {string} root
 * @param {string} urlPath
 * @returns {string | null}
 */
export function resolveRequestPath(root, urlPath) {
  let decoded;
  try {
    decoded = decodeURIComponent(urlPath);
  } catch {
    return null;
  }
  if (decoded.includes('\0')) return null;

  const normalized = path.posix.normalize(decoded);
  const segments = normalized.split('/').filter(Boolean);
  if (segments.some((segment) => BLOCKED_SEGMENTS.has(segment))) return null;

  const absolute = path.resolve(root, `.${normalized}`);
  const relative = path.relative(root, absolute);
  if (relative.startsWith('..') || path.isAbsolute(relative)) return null;
  return absolute;
}

/**
 * 生成一个只服务静态文件的 http server。
 * @param {{ root?: string }} [options]
 * @returns {http.Server}
 */
export function createStaticServer({ root = ROOT } = {}) {
  const rootPath = path.resolve(root);

  return http.createServer(async (req, res) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405, { Allow: 'GET, HEAD', 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('405 Method Not Allowed\n');
      return;
    }

    let urlPath;
    try {
      urlPath = new URL(req.url || '/', 'http://localhost').pathname;
    } catch {
      res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('400 Bad Request\n');
      return;
    }

    // `/` 与 `/demo` 统一跳到 demo 首页，避免出现目录列表。
    if (urlPath === '/' || urlPath === '/index.html') {
      res.writeHead(302, { Location: '/demo/' });
      res.end();
      return;
    }
    if (urlPath === '/demo') {
      res.writeHead(302, { Location: '/demo/' });
      res.end();
      return;
    }

    const wantsDirectory = urlPath.endsWith('/');
    const target = resolveRequestPath(rootPath, wantsDirectory ? `${urlPath}index.html` : urlPath);
    if (!target) {
      sendNotFound(res);
      return;
    }

    let fileInfo;
    try {
      fileInfo = await stat(target);
    } catch {
      sendNotFound(res);
      return;
    }

    const filePath = target;
    if (fileInfo.isDirectory()) {
      // 访问目录时补上结尾斜杠再找 index.html。
      res.writeHead(302, { Location: `${urlPath}/` });
      res.end();
      return;
    }

    const headers = {
      'Content-Type': mimeFor(filePath),
      'Content-Length': String(fileInfo.size),
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    };

    res.writeHead(200, headers);
    if (req.method === 'HEAD') {
      res.end();
      return;
    }

    const stream = createReadStream(filePath);
    stream.on('error', () => {
      if (!res.headersSent) {
        res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
      }
      res.end('500 Internal Server Error\n');
    });
    stream.pipe(res);
  });
}

/**
 * @param {import('node:http').ServerResponse} res
 */
function sendNotFound(res) {
  const body = `<!DOCTYPE html>
<html lang="zh-CN">
<head><meta charset="utf-8"><title>404 · Cattca Playground</title>
<style>body{font-family:system-ui,sans-serif;max-width:40rem;margin:4rem auto;padding:0 1.5rem;color:#3d3529;background:#f6f1e7;line-height:1.7}
a{color:#b4542a}code{background:#efe8da;padding:.15em .4em;border-radius:.3em}</style></head>
<body>
<p><strong>404</strong> · 找不到这个文件。</p>
<p>本地 demo 的入口是 <a href="/demo/">/demo/</a>；示例剧本在 <code>/demo/stories/</code>。</p>
</body></html>`;
  res.writeHead(404, {
    'Content-Type': 'text/html; charset=utf-8',
    'Content-Length': String(Buffer.byteLength(body)),
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

/**
 * 按操作系统打开默认浏览器。
 * @param {string} url
 */
function openBrowser(url) {
  const opts = { stdio: 'ignore', detached: true };
  try {
    if (process.platform === 'win32') {
      spawn('cmd', ['/c', 'start', '', url], opts).unref();
    } else if (process.platform === 'darwin') {
      spawn('open', [url], opts).unref();
    } else {
      spawn('xdg-open', [url], opts).unref();
    }
  } catch {
    // 打开失败不致命，用户仍可手动访问打印出的地址。
  }
}

/**
 * @param {string[]} argv
 * @returns {{ port: number, host: string, open: boolean }}
 */
function parseArgs(argv) {
  /** @type {{ port: number, host: string, open: boolean }} */
  const result = { port: Number(process.env.PORT) || 4173, host: '127.0.0.1', open: true };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--no-open') result.open = false;
    else if (arg === '--port' && argv[i + 1]) result.port = Number(argv[++i]) || result.port;
    else if (arg.startsWith('--port=')) result.port = Number(arg.slice(7)) || result.port;
    else if (arg === '--host' && argv[i + 1]) result.host = argv[++i];
    else if (arg.startsWith('--host=')) result.host = arg.slice(7);
    else if (arg === '--help' || arg === '-h') {
      console.log(`用法：node scripts/serve.mjs [--port 4173] [--host 127.0.0.1] [--no-open]

启动本地静态服务器并（默认）打开 demo 首页。
  --port <n>    端口，默认 4173，被占用时自动往后顺延
  --host <ip>   监听地址，默认 127.0.0.1
  --no-open     不自动打开浏览器

页面：
  /demo/            首页
  /demo/examples.html   示例库
  /demo/tutorial.html   引导教程
  /demo/play.html       剧本工坊`);
      process.exit(0);
    }
  }
  return result;
}

/**
 * @param {http.Server} server
 * @param {string} host
 * @param {number} port
 * @param {boolean} open
 * @returns {Promise<void>}
 */
function listenWithFallback(server, host, port, open) {
  return new Promise((resolve, reject) => {
    let attempt = 0;

    const onError = (error) => {
      if (error && error.code === 'EADDRINUSE' && attempt < 10) {
        attempt += 1;
        server.listen(port + attempt, host);
        return;
      }
      reject(error);
    };

    server.on('error', onError);
    server.listen(port, host, () => {
      server.off('error', onError);
      const address = server.address();
      const actualPort = typeof address === 'object' && address ? address.port : port;
      const url = `http://${host}:${actualPort}/demo/`;
      console.log(`\n  Cattca Playground 已启动\n`);
      console.log(`    首页      ${url}`);
      console.log(`    示例库    ${url.replace(/\/$/, '/examples.html')}`);
      console.log(`    教程      ${url.replace(/\/$/, '/tutorial.html')}`);
      console.log(`    工坊      ${url.replace(/\/$/, '/play.html')}`);
      console.log(`\n  Ctrl+C 停止服务器。\n`);
      if (open) openBrowser(url);
      resolve();
    });
  });
}

/**
 * 作为脚本直接运行时的入口。
 */
async function main() {
  const { port, host, open } = parseArgs(process.argv.slice(2));
  const server = createStaticServer();
  await listenWithFallback(server, host, port, open);
}

const isDirectRun =
  process.argv[1] != null && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url;

if (isDirectRun) {
  main().catch((error) => {
    console.error('启动 demo 服务器失败：', error);
    process.exitCode = 1;
  });
  process.on('SIGINT', () => {
    console.log('\n已停止 demo 服务器。');
    process.exit(0);
  });
}
