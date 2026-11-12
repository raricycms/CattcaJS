import test from 'node:test';
import assert from 'node:assert/strict';
import { access, readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

import { version } from '../src/index.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/**
 * 读取 package.json。
 */
async function readPackage() {
  return JSON.parse(await readFile(path.join(ROOT, 'package.json'), 'utf8'));
}

/**
 * 断言文件存在。
 * @param {string} relativePath
 */
async function assertFileExists(relativePath) {
  await access(path.join(ROOT, relativePath));
}

test('package.json 基本元数据完整', async () => {
  const pkg = await readPackage();
  assert.equal(pkg.name, 'cattca');
  assert.equal(pkg.version, version);
  assert.equal(pkg.type, 'module');
  assert.equal(pkg.license, 'MIT');
  assert.ok(pkg.description.length > 10);
  assert.ok(pkg.keywords.length >= 5);
  assert.ok(pkg.repository?.url.includes('github.com'));
  assert.ok(pkg.bugs?.url.includes('github.com'));
  assert.ok(pkg.homepage.includes('github.com'));
  assert.ok(pkg.engines?.node);
});

test('入口与导出映射指向 dist', async () => {
  const pkg = await readPackage();
  assert.equal(pkg.main, './dist/index.cjs');
  assert.equal(pkg.module, './dist/index.mjs');
  assert.equal(pkg.types, './dist/index.d.ts');
  assert.equal(pkg.exports['.'].import, './dist/index.mjs');
  assert.equal(pkg.exports['.'].require, './dist/index.cjs');
  assert.equal(pkg.exports['.'].types, './dist/index.d.ts');
});

test('运行时文件存在', async () => {
  await assertFileExists('src/index.js');
  await assertFileExists('src/index.d.ts');
  await assertFileExists('bin/cattca.js');
  await assertFileExists('README.md');
  await assertFileExists('LICENSE');
  await assertFileExists('CHANGELOG.md');
});

test('files 白名单包含运行时目录', async () => {
  const pkg = await readPackage();
  for (const entry of ['bin', 'demo', 'dist', 'docs', 'src']) {
    assert.ok(pkg.files.includes(entry), `files 应包含 ${entry}`);
  }
});

test('bin 入口已登记且文件存在', async () => {
  const pkg = await readPackage();
  assert.equal(pkg.bin.cattca, './bin/cattca.js');
  await assertFileExists(pkg.bin.cattca);
});

test('脚本包含构建、测试与预打包钩子', async () => {
  const pkg = await readPackage();
  assert.ok(pkg.scripts.build);
  assert.ok(pkg.scripts.test);
  assert.ok(pkg.scripts.prepack);
  assert.match(pkg.scripts['demo:web'], /scripts\/serve\.mjs/);
});

test('sideEffects 为 false，便于 tree-shaking', async () => {
  const pkg = await readPackage();
  assert.equal(pkg.sideEffects, false);
});
