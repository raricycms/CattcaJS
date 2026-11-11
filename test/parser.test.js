import test from 'node:test';
import assert from 'node:assert/strict';

import {
  DEFAULT_DELIMITERS,
  escapeRegExp,
  findTopLevelChar,
  isIdentifier,
  normCmd,
  parseScript,
  splitByArrowTopLevel,
  splitTopLevelByChar,
  splitTopLevelSemicolons,
} from '../src/parser.js';

test('splitTopLevelSemicolons 切分多条命令', () => {
  assert.deepEqual(splitTopLevelSemicolons('let a = 1; let b = 2'), ['let a = 1', 'let b = 2']);
  assert.deepEqual(splitTopLevelSemicolons('  apply a ;;  '), ['apply a']);
});

test('splitTopLevelSemicolons 忽略引号内的分号', () => {
  assert.deepEqual(splitTopLevelSemicolons('let a = "x;y"; apply a'), ['let a = "x;y"', 'apply a']);
  assert.deepEqual(splitTopLevelSemicolons("let a = 'x;y'; apply a"), ["let a = 'x;y'", 'apply a']);
});

test('splitByArrowTopLevel 只切第一个顶层 ->', () => {
  assert.deepEqual(splitByArrowTopLevel("'选项A' -> goto a"), ["'选项A'", 'goto a']);
  assert.deepEqual(splitByArrowTopLevel("'a->b' -> apply a"), ["'a->b'", 'apply a']);
  assert.equal(splitByArrowTopLevel('没有箭头'), null);
});

test('findTopLevelChar 跳过引号内容', () => {
  assert.equal(findTopLevelChar('a = "x=y"', '='), 2);
  assert.equal(findTopLevelChar('a = 1', '='), 2);
  assert.equal(findTopLevelChar('没有等号', '='), -1);
});

test('normCmd 去掉尾部分号与空白', () => {
  assert.equal(normCmd('  let a = 1;; ; '), 'let a = 1');
  assert.equal(normCmd('exit;'), 'exit');
  assert.equal(normCmd(null), '');
});

test('isIdentifier 支持中文变量名', () => {
  assert.equal(isIdentifier('a'), true);
  assert.equal(isIdentifier('睡觉计数'), true);
  assert.equal(isIdentifier('$x'), true);
  assert.equal(isIdentifier('1a'), false);
  assert.equal(isIdentifier('a b'), false);
});

test('escapeRegExp 转义正则元字符', () => {
  assert.equal(escapeRegExp('</'), '</');
  assert.equal(escapeRegExp('a.b*c'), 'a\\.b\\*c');
});

test('parseScript 区分文本与命令', () => {
  const { lines, labels } = parseScript('你好\n</let a = 1; apply a/>\n再见');
  assert.deepEqual(lines, [
    { type: 'text', content: '你好\n' },
    { type: 'command', content: 'let a = 1' },
    { type: 'command', content: 'apply a' },
    { type: 'text', content: '再见' },
  ]);
  assert.deepEqual({ ...labels }, {});
});

test('parseScript 建立标签索引', () => {
  const { lines, labels } = parseScript('</label 开始; apply 1; label "结束"/>');
  assert.equal(lines.length, 3);
  assert.equal(labels['开始'], 0);
  assert.equal(labels['结束'], 2);
});

test('parseScript 支持自定义定界符', () => {
  const { lines } = parseScript('A{{ let a = 1; apply a }}B', { open: '{{', close: '}}' });
  assert.deepEqual(lines, [
    { type: 'text', content: 'A' },
    { type: 'command', content: 'let a = 1' },
    { type: 'command', content: 'apply a' },
    { type: 'text', content: 'B' },
  ]);
});

test('parseScript 处理空输入与非法定界符', () => {
  const empty = parseScript('');
  assert.deepEqual(empty.lines, []);
  assert.deepEqual({ ...empty.labels }, {});
  const emptyNull = parseScript(null);
  assert.deepEqual(emptyNull.lines, []);
  assert.deepEqual({ ...emptyNull.labels }, {});
  assert.throws(() => parseScript('x', { open: '', close: '/>' }), TypeError);
});

test('splitTopLevelByChar 按顶层冒号切分', () => {
  assert.deepEqual(splitTopLevelByChar("'a:b' -> goto 1: 'c' -> goto 2", ':'), [
    "'a:b' -> goto 1",
    "'c' -> goto 2",
  ]);
});

test('默认定界符是 </ 与 />', () => {
  assert.deepEqual({ ...DEFAULT_DELIMITERS }, { open: '</', close: '/>' });
});
