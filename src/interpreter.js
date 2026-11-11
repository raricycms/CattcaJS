/**
 * Cattca 解释器核心。
 *
 * 语法概要（完整说明见 docs/syntax.md）：
 *
 *   </ let a = 1; apply a + 1 />
 *
 * `</` 与 `/>` 之间是可以包含多条命令的「命令块」，命令之间用 `;` 分隔。
 * 命令块之外的文本会原样输出。
 */

import {
  DEFAULT_DELIMITERS,
  findTopLevelChar,
  isIdentifier,
  normCmd,
  parseScript,
  splitByArrowTopLevel,
  splitTopLevelByChar,
} from './parser.js';
import { evalExpression } from './evaluator.js';

const noop = () => {};

/** @returns {Promise<string>} */
const defaultInput = async () => '';

/** @param {string[]} options @returns {Promise<string>} */
const defaultChoice = async (options) => (options.length > 0 ? options[0] : '');

/**
 * @typedef {{ type: 'text', content: string } | { type: 'command', content: string }} CattcaLine
 *
 * @typedef {(value: unknown) => void} OutputCallback
 * @typedef {(value: unknown) => void} LogCallback
 * @typedef {(name: string) => string | Promise<string>} InputCallback
 * @typedef {(options: string[]) => string | Promise<string>} ChoiceCallback
 * @typedef {{ open: string, close: string }} Delimiters
 *
 * @typedef {object} CattcaInterpreterOptions
 * @property {OutputCallback} [output]  输出回调（文本或 apply 的值）
 * @property {LogCallback} [log]        日志回调（log 命令、错误、警告）
 * @property {InputCallback} [input]    `input text` 的输入回调
 * @property {ChoiceCallback} [choice]  `input case` 的选择回调
 * @property {Delimiters} [delimiters]  自定义命令定界符
 */

/**
 * 把错误对象统一成 Error。
 * @param {unknown} err
 * @returns {Error}
 */
function toError(err) {
  return err instanceof Error ? err : new Error(String(err));
}

/**
 * @param {unknown} delimiters
 * @returns {Delimiters}
 */
function normalizeDelimiters(delimiters) {
  if (delimiters == null) return { ...DEFAULT_DELIMITERS };
  if (typeof delimiters !== 'object') {
    throw new TypeError('delimiters 必须是 { open, close } 对象');
  }
  const open = delimiters.open;
  const close = delimiters.close;
  if (typeof open !== 'string' || open === '') throw new TypeError('delimiters.open 必须是非空字符串');
  if (typeof close !== 'string' || close === '') throw new TypeError('delimiters.close 必须是非空字符串');
  return { open, close };
}

/**
 * 解析 `input case` 的参数部分。
 * @param {string} inner `input case` 之后的内容
 * @param {Record<string, unknown>} variables
 * @returns {{ variableName: string | null, options: Array<{ label: string, action: string }> }}
 */
function parseInputCase(inner, variables) {
  const colonIndex = findTopLevelChar(inner, ':');
  if (colonIndex === -1) throw new Error('input case 缺少冒号与选项');

  let variableName = null;
  let rest = inner;
  const header = inner.slice(0, colonIndex).trim();
  if (isIdentifier(header)) {
    variableName = header;
    rest = inner.slice(colonIndex + 1);
  }

  const chunks = splitTopLevelByChar(rest, ':');
  if (chunks.length === 0) throw new Error('input case 至少需要一个选项');

  const options = [];
  for (const chunk of chunks) {
    const pair = splitByArrowTopLevel(chunk);
    if (!pair) throw new Error(`input case 选项缺少 ->：${chunk}`);
    const labelValue = evalExpression(pair[0], variables);
    options.push({
      label: String(labelValue),
      action: pair[1] ? normCmd(pair[1]) : '',
    });
  }
  return { variableName, options };
}

/**
 * Cattca 解释器。
 *
 * @example
 * const interpreter = new CattcaInterpreter({ output: console.log });
 * interpreter.load('</ let a = 1; apply a />');
 * await interpreter.run();
 */
export class CattcaInterpreter {
  /**
   * 支持两种调用方式（向后兼容旧版位置参数）：
   *
   * ```js
   * new CattcaInterpreter(outputCb, logCb, inputCb, choiceCb, delimiters);
   * new CattcaInterpreter({ output, log, input, choice, delimiters });
   * ```
   *
   * @param {OutputCallback | CattcaInterpreterOptions | null} [outputCb]
   * @param {LogCallback | null} [logCb]
   * @param {InputCallback | null} [inputCb]
   * @param {ChoiceCallback | null} [choiceCb]
   * @param {Delimiters} [delimiters]
   */
  constructor(outputCb, logCb, inputCb, choiceCb, delimiters) {
    let options;
    if (outputCb !== null && typeof outputCb === 'object' && !Array.isArray(outputCb)) {
      options = /** @type {CattcaInterpreterOptions} */ (outputCb);
    }
    const resolved = options || {};

    const output = options ? resolved.output : outputCb;
    const log = options ? resolved.log : logCb;
    const input = options ? resolved.input : inputCb;
    const choice = options ? resolved.choice : choiceCb;
    const resolvedDelimiters = options ? resolved.delimiters : delimiters;

    /** @type {OutputCallback} */
    this.outputCb = typeof output === 'function' ? output : noop;
    /** @type {LogCallback} */
    this.logCb = typeof log === 'function' ? log : noop;
    /** @type {InputCallback} */
    this.inputCb = typeof input === 'function' ? input : defaultInput;
    /** @type {ChoiceCallback} */
    this.choiceCb = typeof choice === 'function' ? choice : defaultChoice;

    /** @type {Delimiters} */
    this.delimiters = normalizeDelimiters(resolvedDelimiters);

    /** @type {Error | null} 最近一次运行错误 */
    this.error = null;
    /** @type {boolean} */
    this._running = false;

    this.reset();
  }

  /**
   * 清空所有运行时状态（不清除回调与定界符）。
   * @returns {this}
   */
  reset() {
    /** @type {Record<string, unknown>} */
    this.vars = Object.create(null);
    /** @type {Record<string, number>} */
    this.labels = Object.create(null);
    this.pointer = 0;
    this.running = true;
    /** @type {CattcaLine[]} */
    this.lines = [];
    this.source = '';
    this.error = null;
    return this;
  }

  /**
   * 载入一段 Cattca 脚本（会重置状态）。
   * @param {string} [source]
   * @returns {this}
   */
  load(source) {
    this.reset();
    this.source = source == null ? '' : String(source);
    const { lines, labels } = parseScript(this.source, this.delimiters);
    this.lines = lines;
    this.labels = labels;
    return this;
  }

  /**
   * 执行一条已经解析好的行。
   * 执行 `goto` 时会修改 `pointer`；`run()` 负责在每步之后前进一行。
   * @param {CattcaLine} line
   * @returns {Promise<void>}
   */
  async execute(line) {
    if (line == null) return;
    if (line.type === 'text') {
      if (line.content !== '') this.outputCb(line.content);
      return;
    }

    const cmd = normCmd(line.content);

    // ---- let：声明 / 赋值 ----
    if (cmd.startsWith('let ')) {
      const after = cmd.slice(4).trim();
      const eq = findTopLevelChar(after, '=');
      if (eq === -1) {
        if (!after) throw new Error('let 缺少变量名');
        this.vars[after] = null;
      } else {
        const name = after.slice(0, eq).trim();
        if (!name) throw new Error('let 缺少变量名');
        this.vars[name] = evalExpression(after.slice(eq + 1), this.vars);
      }
      return;
    }

    // ---- set：给已声明变量赋值 ----
    if (cmd.startsWith('set ')) {
      const after = cmd.slice(4).trim();
      const eq = findTopLevelChar(after, '=');
      if (eq === -1) throw new Error('set 缺少 =');
      const name = after.slice(0, eq).trim();
      const expr = after.slice(eq + 1);
      if (!Object.prototype.hasOwnProperty.call(this.vars, name)) {
        throw new Error(`变量未声明：${name}`);
      }
      this.vars[name] = evalExpression(expr, this.vars);
      return;
    }

    // ---- label：解析阶段已经登记，运行时是空操作 ----
    if (cmd.startsWith('label ')) return;

    // ---- goto：跳转到标签 ----
    if (cmd.startsWith('goto ')) {
      const label = cmd.slice(5).trim().replace(/^['"]|['"]$/g, '');
      if (Object.prototype.hasOwnProperty.call(this.labels, label)) {
        this.pointer = this.labels[label];
      } else {
        this.logCb(`goto 未找到标签：${label}`);
      }
      return;
    }

    // ---- exit：结束程序 ----
    if (cmd === 'exit') {
      this.running = false;
      return;
    }

    // ---- if：条件 / 单条命令 ----
    if (cmd.startsWith('if ')) {
      const pair = splitByArrowTopLevel(cmd.slice(3));
      if (!pair) throw new Error('if 语句缺少 ->');
      const [condition, action] = pair;
      const actionCmd = normCmd(action || '');
      if (evalExpression(condition, this.vars) && actionCmd) {
        await this.execute({ type: 'command', content: actionCmd });
      }
      return;
    }

    // ---- log：写入日志 ----
    if (cmd.startsWith('log ')) {
      this.logCb(evalExpression(cmd.slice(4), this.vars));
      return;
    }

    // ---- apply：输出表达式的值 ----
    if (cmd.startsWith('apply ')) {
      this.outputCb(evalExpression(cmd.slice(6), this.vars));
      return;
    }

    // ---- input text：读取一行文本 ----
    if (cmd.startsWith('input text')) {
      const name = cmd.slice('input text'.length).trim();
      if (!name) throw new Error('input text 缺少变量名');
      if (!Object.prototype.hasOwnProperty.call(this.vars, name)) {
        throw new Error(`变量未声明：${name}`);
      }
      const value = await this.inputCb(name);
      this.vars[name] = String(value == null ? '' : value);
      return;
    }

    // ---- input case：让用户选择，可选记录选择结果并执行一条命令 ----
    if (cmd.startsWith('input case')) {
      const inner = cmd.slice('input case'.length).trim();
      const { variableName, options } = parseInputCase(inner, this.vars);
      const selected = await this.choiceCb(options.map((option) => option.label));
      const chosen = options.find((option) => option.label === String(selected));

      if (!chosen) {
        if (variableName) this.vars[variableName] = '';
        this.logCb(`input case 未匹配到选项：${String(selected)}`);
        return;
      }

      if (variableName) this.vars[variableName] = chosen.label;
      if (chosen.action) {
        await this.execute({ type: 'command', content: chosen.action });
      }
      return;
    }

    this.logCb(`未知命令：${cmd}`);
  }

  /**
   * 从头运行脚本，直到结束或执行 `exit`。
   * 运行期错误会写入 `log` 回调并保存在 `error` 中，然后停止运行。
   * @returns {Promise<this>}
   */
  async run() {
    if (this._running) throw new Error('解释器已在运行中，请勿重复调用 run()');
    this._running = true;
    this.running = true;

    try {
      while (this.running && this.pointer < this.lines.length) {
        const line = this.lines[this.pointer];
        try {
          await this.execute(line);
        } catch (err) {
          this.error = toError(err);
          this.logCb(`执行错误：${this.error.message}`);
          this.running = false;
          break;
        }
        this.pointer++;
      }
    } finally {
      this._running = false;
    }

    return this;
  }
}
