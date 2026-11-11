#!/usr/bin/env node
/**
 * cattca 命令行入口。
 *
 *   cattca <story.cattca>   运行脚本
 *   cattca -                从标准输入读取脚本
 *   cattca --help           查看帮助
 *   cattca --version        查看版本
 */

import { readFile } from 'node:fs/promises';
import { createInterface } from 'node:readline/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import process from 'node:process';

import { main } from '../src/cli.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PACKAGE_JSON = path.resolve(HERE, '..', 'package.json');

/**
 * 读取标准输入的全部内容。
 * @returns {Promise<string>}
 */
async function readStdin() {
  const chunks = [];
  for await (const chunk of process.stdin) chunks.push(chunk);
  return Buffer.concat(
    chunks.map((chunk) => (Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)))
  ).toString('utf8');
}

const { version } = JSON.parse(await readFile(PACKAGE_JSON, 'utf8'));
const rl = createInterface({ input: process.stdin, output: process.stderr });
const lineIterator = rl[Symbol.asyncIterator]();

/**
 * 从 stdin 读取一行。使用异步迭代器而不是 rl.question，
 * 这样 `echo ... | cattca story` 的管道输入即使提前到达也不会丢。
 * @param {string} prompt
 * @returns {Promise<string>}
 */
async function ask(prompt) {
  process.stderr.write(prompt);
  const { value, done } = await lineIterator.next();
  if (done) throw new Error('标准输入已关闭（EOF）');
  return value;
}

const code = await main(process.argv.slice(2), {
  version,
  writeOut: (text) => process.stdout.write(text),
  writeErr: (text) => process.stderr.write(text),
  readFile: (filePath) => readFile(filePath, 'utf8'),
  readStdin,
  ask,
});

rl.close();
process.exitCode = code;
