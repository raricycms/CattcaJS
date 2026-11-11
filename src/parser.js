/**
 * Cattca 语法解析的底层工具。
 *
 * 所有分隔逻辑都只识别「顶层」字符：
 * 单引号 / 双引号内的分隔符不会被当作分隔符，反斜杠可以转义下一个字符。
 */

/** 默认的命令定界符：`</ ... />` */
export const DEFAULT_DELIMITERS = Object.freeze({ open: '</', close: '/>' });

/** JavaScript 标识符（含 Unicode 字母，例如中文变量名）。 */
const IDENTIFIER_RE = /^[\p{ID_Start}$_][\p{ID_Continue}$\u200c\u200d]*$/u;

/**
 * 判断一个字符串是否可以作为 JavaScript 标识符（变量名）。
 * @param {unknown} name
 * @returns {boolean}
 */
export function isIdentifier(name) {
  return typeof name === 'string' && IDENTIFIER_RE.test(name);
}

/**
 * 转义字符串中的正则元字符。
 * @param {string} str
 * @returns {string}
 */
export function escapeRegExp(str) {
  return String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * 去掉命令末尾多余的分号和空白。
 * @param {unknown} command
 * @returns {string}
 */
export function normCmd(command) {
  return String(command == null ? '' : command)
    .replace(/[\s;]+$/, '')
    .trim();
}

/**
 * 扫描字符串，返回第一个位于顶层的目标字符下标；没有则返回 -1。
 * @param {string} source
 * @param {string} target
 * @returns {number}
 */
export function findTopLevelChar(source, target) {
  let inSingle = false;
  let inDouble = false;
  for (let i = 0; i < source.length; i++) {
    const ch = source[i];
    if (ch === '\\') {
      i++;
      continue;
    }
    if (ch === "'" && !inDouble) {
      inSingle = !inSingle;
      continue;
    }
    if (ch === '"' && !inSingle) {
      inDouble = !inDouble;
      continue;
    }
    if (!inSingle && !inDouble && ch === target) return i;
  }
  return -1;
}

/**
 * 按顶层分隔符切分字符串（结果会 trim，并过滤空片段）。
 * @param {string} source
 * @param {(ch: string) => boolean} isSeparator
 * @returns {string[]}
 */
function splitTopLevel(source, isSeparator) {
  const parts = [];
  let current = '';
  let inSingle = false;
  let inDouble = false;

  for (let i = 0; i < source.length; i++) {
    const ch = source[i];
    if (ch === '\\') {
      current += ch;
      if (i + 1 < source.length) current += source[++i];
      continue;
    }
    if (ch === "'" && !inDouble) {
      inSingle = !inSingle;
      current += ch;
      continue;
    }
    if (ch === '"' && !inSingle) {
      inDouble = !inDouble;
      current += ch;
      continue;
    }
    if (!inSingle && !inDouble && isSeparator(ch)) {
      const part = current.trim();
      if (part) parts.push(part);
      current = '';
      continue;
    }
    current += ch;
  }

  const tail = current.trim();
  if (tail) parts.push(tail);
  return parts;
}

/**
 * 按顶层的分号切分（用于一个命令块里的多条命令）。
 * @param {string} source
 * @returns {string[]}
 */
export function splitTopLevelSemicolons(source) {
  return splitTopLevel(String(source == null ? '' : source), (ch) => ch === ';');
}

/**
 * 按顶层的指定单字符切分（例如 `input case` 的冒号）。
 * @param {string} source
 * @param {string} sepChar
 * @returns {string[]}
 */
export function splitTopLevelByChar(source, sepChar) {
  const target = String(sepChar);
  return splitTopLevel(String(source == null ? '' : source), (ch) => ch === target);
}

/**
 * 找到第一个位于顶层的 `->` 并切分为 [左侧, 右侧]；没有则返回 null。
 * @param {string} source
 * @returns {[string, string] | null}
 */
export function splitByArrowTopLevel(source) {
  let inSingle = false;
  let inDouble = false;
  for (let i = 0; i < source.length - 1; i++) {
    const ch = source[i];
    if (ch === '\\') {
      i++;
      continue;
    }
    if (ch === "'" && !inDouble) {
      inSingle = !inSingle;
      continue;
    }
    if (ch === '"' && !inSingle) {
      inDouble = !inDouble;
      continue;
    }
    if (!inSingle && !inDouble && ch === '-' && source[i + 1] === '>') {
      return [source.slice(0, i).trim(), source.slice(i + 2).trim()];
    }
  }
  return null;
}

/**
 * 把源码解析为行序列，并建立标签索引。
 *
 * 每一行要么是 `{ type: 'text', content }`，要么是 `{ type: 'command', content }`。
 * 标签索引指向对应 `label` 命令所在的行，运行时 `goto` 跳到这里再前进一行。
 *
 * @param {string} [source]
 * @param {{ open?: string, close?: string }} [delimiters]
 * @returns {{ lines: CattcaLine[], labels: Record<string, number> }}
 * @typedef {{ type: 'text', content: string } | { type: 'command', content: string }} CattcaLine
 */
export function parseScript(source, delimiters = DEFAULT_DELIMITERS) {
  const text = source == null ? '' : String(source);
  const open = delimiters && delimiters.open != null ? String(delimiters.open) : DEFAULT_DELIMITERS.open;
  const close = delimiters && delimiters.close != null ? String(delimiters.close) : DEFAULT_DELIMITERS.close;
  if (!open || !close) {
    throw new TypeError('delimiters.open 和 delimiters.close 必须是非空字符串');
  }

  /** @type {CattcaLine[]} */
  const lines = [];
  /** @type {Record<string, number>} */
  const labels = Object.create(null);

  for (const line of splitByDelimiters(text, open, close)) lines.push(line);

  // 收集标签：指向 label 命令所在的行
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (line.type !== 'command' || !line.content.startsWith('label ')) continue;
    const name = normCmd(line.content.slice(6)).replace(/^['"]|['"]$/g, '');
    if (name) labels[name] = i;
  }

  return { lines, labels };
}

/**
 * @param {string} text
 * @param {string} open
 * @param {string} close
 * @returns {CattcaLine[]}
 */
function splitByDelimiters(text, open, close) {
  /** @type {CattcaLine[]} */
  const lines = [];
  if (text === '') return lines;

  const pattern = new RegExp(escapeRegExp(open) + '([\\s\\S]*?)' + escapeRegExp(close), 'g');
  let lastIndex = 0;
  let match;

  while ((match = pattern.exec(text)) !== null) {
    if (match.index > lastIndex) {
      pushText(lines, text.slice(lastIndex, match.index));
    }
    const inside = match[1] == null ? '' : match[1];
    for (const raw of splitTopLevelSemicolons(inside)) {
      const command = normCmd(raw);
      if (command) lines.push({ type: 'command', content: command });
    }
    lastIndex = pattern.lastIndex;
  }

  if (lastIndex < text.length) {
    pushText(lines, text.slice(lastIndex));
  }
  return lines;
}

/**
 * @param {CattcaLine[]} lines
 * @param {string} text
 */
function pushText(lines, text) {
  const content = text.replace(/^[\r\n]+/, '');
  if (content !== '') lines.push({ type: 'text', content });
}
