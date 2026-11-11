import test from 'node:test';
import assert from 'node:assert/strict';

import { createNumberedChoice, main } from '../src/cli.js';

/**
 * 构造一个可断言的假 IO。
 * @param {Partial<import('../src/cli.js').CliIo> & { answers?: string[] }} [options]
 */
function createIo(options = {}) {
  const out = [];
  const err = [];
  const answers = options.answers ? [...options.answers] : [];
  const io = {
    version: '0.1.0',
    cwd: process.cwd(),
    writeOut: (text) => out.push(text),
    writeErr: (text) => err.push(text),
    readFile: async () => '',
    readStdin: async () => '',
    ask: async () => answers.shift() ?? '',
    ...options,
  };
  return {
    io,
    out,
    err,
    stdout: () => out.join(''),
    stderr: () => err.join(''),
  };
}

test('--version 输出包版本', async () => {
  const { io, stdout, stderr } = createIo();
  assert.equal(await main(['--version'], io), 0);
  assert.equal(stdout(), '0.1.0\n');
  assert.equal(stderr(), '');
});

test('--help / -h 输出用法', async () => {
  const { io, stdout } = createIo();
  assert.equal(await main(['--help'], io), 0);
  assert.match(stdout(), /用法：/);

  const short = createIo();
  assert.equal(await main(['-h'], short.io), 0);
  assert.match(short.stdout(), /用法：/);
});

test('没有参数时输出用法并返回 2', async () => {
  const { io, stderr } = createIo();
  assert.equal(await main([], io), 2);
  assert.match(stderr(), /用法：/);
});

test('未知选项返回 2', async () => {
  const { io, stderr } = createIo();
  assert.equal(await main(['--nope'], io), 2);
  assert.match(stderr(), /未知选项：--nope/);
});

test('文件读取失败返回 2', async () => {
  const { io, stderr } = createIo({
    readFile: async () => {
      throw new Error('ENOENT');
    },
  });
  assert.equal(await main(['story.cattca'], io), 2);
  assert.match(stderr(), /无法读取文件：story\.cattca/);
});

test('运行普通脚本：正文写 stdout，末尾补换行', async () => {
  const { io, stdout, stderr } = createIo({
    readFile: async () => '</apply "hi"/>',
  });
  assert.equal(await main(['story.cattca'], io), 0);
  assert.equal(stdout(), 'hi\n');
  assert.equal(stderr(), '');
});

test('从标准输入读取脚本', async () => {
  const { io, stdout } = createIo({
    readStdin: async () => '来自 stdin',
  });
  assert.equal(await main(['-'], io), 0);
  assert.equal(stdout(), '来自 stdin\n');
});

test('运行期错误返回 1 并打印原因', async () => {
  const { io, stderr } = createIo({
    readFile: async () => '</set 未声明 = 1/>',
  });
  assert.equal(await main(['story.cattca'], io), 1);
  assert.match(stderr(), /运行失败：变量未声明：未声明/);
  assert.match(stderr(), /执行错误：变量未声明：未声明/);
});

test('input text 通过 ask 读取输入', async () => {
  const { io, stdout } = createIo({
    readFile: async () => '</let n; input text n; apply n; exit/>',
    ask: async () => '42',
  });
  assert.equal(await main(['story.cattca'], io), 0);
  assert.equal(stdout(), '42\n');
});

test('input case 使用编号选择，并重试非法输入', async () => {
  const { io, stdout, stderr } = createIo({
    readFile: async () =>
      '</input case: \'A\' -> goto a: \'B\' -> goto b; label a; apply "A"; exit; label b; apply "B"; exit/>',
    answers: ['x', '2'],
  });
  assert.equal(await main(['story.cattca'], io), 0);
  assert.equal(stdout(), 'B\n');
  assert.match(stderr(), /1\. A/);
  assert.match(stderr(), /2\. B/);
  assert.match(stderr(), /无效的选择：x/);
});

test('createNumberedChoice 也接受直接输入选项文本', async () => {
  const { io, err } = createIo({ answers: ['继续睡觉'] });
  const choice = createNumberedChoice(io);
  const selected = await choice(['继续睡觉', '起床']);
  assert.equal(selected, '继续睡觉');
  assert.match(err.join(''), /1\. 继续睡觉/);
});
