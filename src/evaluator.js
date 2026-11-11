/**
 * Cattca 表达式求值。
 *
 * 求值顺序：
 * 1. 空表达式 → `''`
 * 2. 引号字符串（支持 `\n` `\r` `\t` `\\` `\'` `\"` 转义）
 * 3. 数字 / true / false / null
 * 4. 已声明的变量名 → 返回变量值
 * 5. 其余按 JavaScript 表达式求值（可访问 Math 等全局对象）
 * 6. 求值失败时原样返回文本
 *
 * 注意：第 5 步使用 `new Function` 构造器，只能运行可信脚本；
 * 如果页面设置了严格的 CSP（禁止 unsafe-eval），请自行关闭该能力或改用变量/字面量。
 */

import { isIdentifier } from './parser.js';

/** JavaScript 保留字，不能作为函数参数名。 */
const RESERVED_WORDS = new Set(
  (
    'break case catch class const continue debugger default delete do else enum export extends ' +
    'false finally for function if import in instanceof new null return super switch this throw ' +
    'true try typeof var void while with yield let static implements interface package private ' +
    'protected public await'
  ).split(' ')
);

/**
 * 处理字符串字面量内部的转义序列。
 * @param {string} raw
 * @returns {string}
 */
function unescapeString(raw) {
  let out = '';
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    if (ch !== '\\') {
      out += ch;
      continue;
    }
    const next = raw[i + 1];
    if (next === undefined) {
      out += '\\';
      break;
    }
    switch (next) {
      case 'n':
        out += '\n';
        break;
      case 'r':
        out += '\r';
        break;
      case 't':
        out += '\t';
        break;
      case '\\':
        out += '\\';
        break;
      case "'":
        out += "'";
        break;
      case '"':
        out += '"';
        break;
      default:
        out += next;
        break;
    }
    i++;
  }
  return out;
}

/**
 * 求一个 Cattca 表达式的值。
 * @param {unknown} expression 表达式文本
 * @param {Record<string, unknown>} [variables] 当前作用域里的变量
 * @returns {unknown}
 */
export function evalExpression(expression, variables = {}) {
  if (expression == null) return null;
  const expr = String(expression).trim();
  if (expr === '') return '';

  const first = expr[0];
  const last = expr[expr.length - 1];
  if ((first === '"' && last === '"') || (first === "'" && last === "'")) {
    return unescapeString(expr.slice(1, -1));
  }

  if (/^-?\d+(?:\.\d+)?$/.test(expr)) return Number(expr);
  if (expr === 'true') return true;
  if (expr === 'false') return false;
  if (expr === 'null') return null;

  if (Object.prototype.hasOwnProperty.call(variables, expr)) return variables[expr];

  try {
    const names = [];
    const values = [];
    for (const [name, value] of Object.entries(variables)) {
      if (isIdentifier(name) && !RESERVED_WORDS.has(name)) {
        names.push(name);
        values.push(value);
      }
    }
    // 只允许表达式返回一个值；变量作为函数参数注入，避免污染全局作用域。
    const fn = new Function(...names, `"use strict"; return (${expr});`);
    return fn(...values);
  } catch {
    // 无法求值时回退为原始文本（例如未加引号的选项名）。
    return expr;
  }
}
