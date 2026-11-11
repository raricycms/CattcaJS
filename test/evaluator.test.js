import test from 'node:test';
import assert from 'node:assert/strict';

import { evalExpression } from '../src/evaluator.js';

test('空表达式返回空字符串', () => {
  assert.equal(evalExpression(''), '');
  assert.equal(evalExpression('   '), '');
  assert.equal(evalExpression(null), null);
});

test('数字字面量', () => {
  assert.equal(evalExpression('42'), 42);
  assert.equal(evalExpression('-3.5'), -3.5);
  assert.equal(evalExpression('0.25'), 0.25);
});

test('字符串字面量与转义', () => {
  assert.equal(evalExpression('"你好"'), '你好');
  assert.equal(evalExpression("'你好'"), '你好');
  assert.equal(evalExpression('"a\\nb"'), 'a\nb');
  assert.equal(evalExpression('"a\\tb"'), 'a\tb');
  assert.equal(evalExpression('"say \\"hi\\""'), 'say "hi"');
  assert.equal(evalExpression('"a\\\\b"'), 'a\\b');
});

test('布尔与 null', () => {
  assert.equal(evalExpression('true'), true);
  assert.equal(evalExpression('false'), false);
  assert.equal(evalExpression('null'), null);
});

test('读取已声明的变量', () => {
  assert.equal(evalExpression('a', { a: 1 }), 1);
  assert.equal(evalExpression('名称', { 名称: '莱莉菥' }), '莱莉菥');
  assert.equal(evalExpression('a', { b: 2 }), 'a');
});

test('按 JavaScript 表达式求值', () => {
  assert.equal(evalExpression('1 + 2 * 3'), 7);
  assert.equal(evalExpression('a + b', { a: 1, b: 2 }), 3);
  assert.equal(evalExpression('a > 2', { a: 3 }), true);
  assert.equal(evalExpression('"x" + a', { a: 1 }), 'x1');
  assert.equal(evalExpression('a ? "yes" : "no"', { a: false }), 'no');
});

test('无法求值时回退为原始文本', () => {
  assert.equal(evalExpression('未加引号的选项'), '未加引号的选项');
  assert.equal(evalExpression('1 +'), '1 +');
});
