/**
 * cattca —— Cattca 互动小说语言的 JavaScript 解释器。
 *
 * @example
 * import { run } from 'cattca';
 *
 * const { output } = await run('你醒了。</let a = 1; apply a/>');
 * console.log(output.join(''));
 */

import { CattcaInterpreter } from './interpreter.js';

export { CattcaInterpreter } from './interpreter.js';
export {
  DEFAULT_DELIMITERS,
  escapeRegExp,
  findTopLevelChar,
  isIdentifier,
  normCmd,
  parseScript,
  splitByArrowTopLevel,
  splitTopLevelByChar,
  splitTopLevelSemicolons,
} from './parser.js';
export { evalExpression } from './evaluator.js';

/** 与 package.json 保持一致的版本号（test/package.test.js 会校验）。 */
export const version = '0.1.0';

/**
 * @typedef {import('./interpreter.js').CattcaInterpreterOptions} CattcaInterpreterOptions
 * @typedef {import('./parser.js').CattcaLine} CattcaLine
 */

/**
 * 一次性运行脚本的便捷函数。
 *
 * @param {string} source Cattca 源码
 * @param {CattcaInterpreterOptions & {
 *   output?: (value: unknown) => void,
 *   log?: (value: unknown) => void,
 * }} [options]
 * @returns {Promise<{
 *   output: unknown[],
 *   logs: unknown[],
 *   interpreter: import('./interpreter.js').CattcaInterpreter,
 *   error: Error | null,
 * }>}
 */
export async function run(source, options = {}) {
  const { output: onOutput, log: onLog, input, choice, delimiters } = options || {};

  /** @type {unknown[]} */
  const output = [];
  /** @type {unknown[]} */
  const logs = [];

  const interpreter = new CattcaInterpreter({
    output: (value) => {
      output.push(value);
      if (typeof onOutput === 'function') onOutput(value);
    },
    log: (value) => {
      logs.push(value);
      if (typeof onLog === 'function') onLog(value);
    },
    input,
    choice,
    delimiters,
  });

  interpreter.load(source);
  await interpreter.run();

  return { output, logs, interpreter, error: interpreter.error };
}

export default CattcaInterpreter;
