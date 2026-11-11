import test from 'node:test';
import assert from 'node:assert/strict';

import { CattcaInterpreter, run } from '../src/index.js';

/**
 * 创建一个收集输出与日志的解释器。
 */
function createInterpreter(options = {}) {
  const output = [];
  const logs = [];
  const interpreter = new CattcaInterpreter({
    output: (value) => output.push(value),
    log: (value) => logs.push(value),
    ...options,
  });
  return { interpreter, output, logs };
}

/**
 * 运行一段脚本并返回收集结果。
 */
async function execute(source, options = {}) {
  const { interpreter, output, logs } = createInterpreter(options);
  interpreter.load(source);
  await interpreter.run();
  return { interpreter, output, logs };
}

test('普通文本原样输出', async () => {
  const { output } = await execute('你好，世界');
  assert.deepEqual(output, ['你好，世界']);
});

test('文本与命令混合输出', async () => {
  const { output } = await execute('你醒了。</let a = 1; apply a/>');
  assert.deepEqual(output, ['你醒了。', 1]);
});

test('let / set / apply 与算术运算', async () => {
  const { output } = await execute('</let a = 1; let b = 2; apply a + b; set a = 10; apply a * b/>');
  assert.deepEqual(output, [3, 20]);
});

test('log 只写日志，不进入输出', async () => {
  const { output, logs } = await execute('</log "调试信息"; apply 1/>');
  assert.deepEqual(output, [1]);
  assert.deepEqual(logs, ['调试信息']);
});

test('字符串中的分号与引号不会截断命令', async () => {
  const { output } = await execute('</let s = "a;b"; apply s; let q = "say \\"hi\\""; apply q/>');
  assert.deepEqual(output, ['a;b', 'say "hi"']);
});

test('if 条件为真时执行 -> 之后的命令', async () => {
  const { output } = await execute(
    '</let a = 1; if a == 1 -> apply "yes"; exit; apply "unreachable" />'
  );
  assert.deepEqual(output, ['yes']);
});

test('if 条件为假时跳过', async () => {
  const { output } = await execute('</let a = 2; if a == 1 -> apply "yes"; apply "no" />');
  assert.deepEqual(output, ['no']);
});

test('goto / label 能跳到标签之后继续执行', async () => {
  const source =
    '</let a = 1; if a == 1 -> goto yes; apply "no"; exit; label yes; apply "yes"; exit/>';
  const { output } = await execute(source);
  assert.deepEqual(output, ['yes']);
});

test('goto 循环累加', async () => {
  const source = '</let i = 0; label loop; set i = i + 1; if i < 3 -> goto loop; apply i; exit/>';
  const { output } = await execute(source);
  assert.deepEqual(output, [3]);
});

test('exit 立即结束程序', async () => {
  const { output } = await execute('a</exit/>b');
  assert.deepEqual(output, ['a']);
});

test('input text 写入变量', async () => {
  const source = '</let name; input text name; apply "你好，" + name; exit/>';
  const { output } = await execute(source, { input: async (name) => (name === 'name' ? '小明' : '') });
  assert.deepEqual(output, ['你好，小明']);
});

test('input case 无变量名时执行选中项的命令', async () => {
  const source =
    '</input case: \'A\' -> goto a: \'B\' -> goto b; label a; apply "A"; exit; label b; apply "B"; exit/>';
  const { output } = await execute(source, { choice: async () => 'B' });
  assert.deepEqual(output, ['B']);
});

test('input case 有变量名时记录选择结果', async () => {
  const source =
    '</let c; input case c: \'A\' -> goto a: \'B\' -> goto b; label a; apply "A"; exit; label b; apply "B"; exit/>';
  const { interpreter, output } = await execute(source, { choice: async () => 'B' });
  assert.deepEqual(output, ['B']);
  assert.equal(interpreter.vars.c, 'B');
});

test('input case 收到非法选择时记录日志并继续', async () => {
  const source = "</input case: 'A' -> apply \"A\"; apply \"继续\" />";
  const { output, logs } = await execute(source, { choice: async () => '不存在' });
  assert.deepEqual(output, ['继续']);
  assert.ok(logs.some((entry) => String(entry).includes('未匹配到选项')));
});

test('自定义定界符', async () => {
  const { output } = await execute('A{{ let a = 2; apply a }}B', {
    delimiters: { open: '{{', close: '}}' },
  });
  assert.deepEqual(output, ['A', 2, 'B']);
});

test('中文变量名', async () => {
  const source = '</let 睡觉计数 = 0; set 睡觉计数 = 睡觉计数 + 1; apply 睡觉计数/>';
  const { output } = await execute(source);
  assert.deepEqual(output, [1]);
});

test('运行期错误会写入日志、保存到 error 并停止执行', async () => {
  const source = '</set 未声明 = 1; apply "不会执行"/>';
  const { interpreter, output, logs } = await execute(source);
  assert.deepEqual(output, []);
  assert.ok(interpreter.error instanceof Error);
  assert.match(interpreter.error.message, /变量未声明/);
  assert.ok(logs.some((entry) => String(entry).includes('执行错误')));
});

test('未知命令写入日志但不中断', async () => {
  const { output, logs } = await execute('</frobnicate; apply "after"/>');
  assert.deepEqual(output, ['after']);
  assert.ok(logs.some((entry) => String(entry).includes('未知命令：frobnicate')));
});

test('goto 目标不存在时只记录日志', async () => {
  const { output, logs } = await execute('</goto 不存在; apply "after"/>');
  assert.deepEqual(output, ['after']);
  assert.ok(logs.some((entry) => String(entry).includes('goto 未找到标签')));
});

test('reset / load 可以重复运行', async () => {
  const { interpreter, output } = createInterpreter();
  interpreter.load('</apply 1/>');
  await interpreter.run();
  interpreter.load('</apply 2/>');
  await interpreter.run();
  assert.deepEqual(output, [1, 2]);
});

test('支持位置参数构造方式（向后兼容）', async () => {
  const output = [];
  const logs = [];
  const interpreter = new CattcaInterpreter(
    (value) => output.push(value),
    (value) => logs.push(value)
  );
  interpreter.load('</log "x"; apply 2/>');
  await interpreter.run();
  assert.deepEqual(output, [2]);
  assert.deepEqual(logs, ['x']);
});

test('文档中的睡觉循环示例', async () => {
  const source = `你醒了。现在是早上六点。
</let 睡觉次数 = 0;
label 故事开始;
input case:
  '继续睡觉' -> goto 睡觉:
  '起床' -> goto 起床;
/>
</label 睡觉; set 睡觉次数 = 睡觉次数 + 1;
if 睡觉次数 > 3 -> goto 睡过头/>
你睡不着，翻了个身。
</goto 故事开始;/>
</label 起床/>
结局一：你起床了。
</exit/>
</label 睡过头/>
结局二：你睡过头了。
</exit/>`;

  const choices = ['继续睡觉', '继续睡觉', '继续睡觉', '继续睡觉'];
  const { output } = await execute(source, {
    choice: async () => choices.shift() ?? '起床',
  });
  const text = output.join('');
  assert.match(text, /结局二：你睡过头了/);
  assert.equal(text.match(/你睡不着/g)?.length, 3);
});

test('run() 便捷函数返回输出、日志与错误', async () => {
  const { output, logs, error } = await run('</log "hi"; apply 1 + 1/>');
  assert.deepEqual(output, [2]);
  assert.deepEqual(logs, ['hi']);
  assert.equal(error, null);
});

test('run() 便捷函数把错误暴露在返回值中', async () => {
  const { error, interpreter } = await run('</set x = 1/>');
  assert.ok(error instanceof Error);
  assert.equal(interpreter.error, error);
});

test('重复调用 run() 会报错', async () => {
  const { interpreter } = createInterpreter();
  interpreter.load('</apply 1/>');
  const first = interpreter.run();
  await assert.rejects(() => interpreter.run(), /已在运行/);
  await first;
});
