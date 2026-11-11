/**
 * 构建脚本：把 src/ 打包为 dist/ 下的 ESM + CJS + 类型声明。
 *
 * 只需要在发布或需要 CommonJS 入口时运行：
 *   npm run build
 */

import { copyFile, mkdir, rm } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { rollup } from 'rollup';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dist = path.join(root, 'dist');

await rm(dist, { recursive: true, force: true });
await mkdir(dist, { recursive: true });

const bundle = await rollup({
  input: path.join(root, 'src/index.js'),
  treeshake: true,
});

try {
  // 浏览器 / 现代 Node.js：ESM
  await bundle.write({
    file: path.join(dist, 'index.mjs'),
    format: 'esm',
    sourcemap: true,
  });

  // 旧版 Node.js / CommonJS 消费者
  await bundle.write({
    file: path.join(dist, 'index.cjs'),
    format: 'cjs',
    exports: 'named',
    sourcemap: true,
  });
} finally {
  await bundle.close();
}

await copyFile(path.join(root, 'src/index.d.ts'), path.join(dist, 'index.d.ts'));

console.log('构建完成：dist/index.mjs, dist/index.cjs, dist/index.d.ts');
