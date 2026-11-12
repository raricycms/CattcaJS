/**
 * Cattca Playground · 教程练习校验器
 *
 * 纯逻辑模块：不接触 window / document / localStorage，
 * Node 与浏览器都可以直接 `import`。
 *
 * 对外只有一个函数：
 *
 *   validateExercise(exercise, source) → { ok: boolean, message: string }
 *
 * 设计说明（为什么这里没有直接 await interpreter.execute()）：
 * - 解释器的 `execute()` 是 async 的，而教程「检查答案」需要**同步**拿到结果，
 *   所以这里用官方解析器拿到 `lines` / `labels`，再按 `src/interpreter.js`
 *   的语义写一个同步、带步数上限的执行循环；
 * - 表达式求值复用官方的 `evalExpression()`，命令切分复用官方 `parseScript()`，
 *   保证和真实解释器的语法判定一致；
 * - 所有运行都有 MAX_STEPS 上限，死循环会得到友好提示，而不是卡死页面。
 */

import {
  CattcaInterpreter,
  evalExpression,
  findTopLevelChar,
  isIdentifier,
  normCmd,
  parseScript,
  splitByArrowTopLevel,
  splitTopLevelByChar,
} from '../../src/index.js';

/** 单次运行的步数上限（防死循环）。 */
const MAX_STEPS = 800;

/** `input text` 的默认输入值。 */
const DEFAULT_INPUT = '小猫';

/**
 * 多组确定性的选择策略：覆盖第 1/2/3 个选项、最后一个选项和轮换选择。
 * `multiple-endings` / `no-error` 会把它们各跑一遍。
 */
const CHOICE_STRATEGIES = [
  { label: '总是选第一个选项', pick: () => 0 },
  { label: '总是选第二个选项', pick: () => 1 },
  { label: '总是选第三个选项', pick: () => 2 },
  { label: '总是选最后一个选项', pick: (options) => options.length - 1 },
  { label: '轮流选前两个选项', pick: (options, index) => index % 2 },
  { label: '轮流选前三个选项', pick: (options, index) => index % 3 },
];

/* --------------------------------------------------------------------------
   小工具
   -------------------------------------------------------------------------- */

/**
 * 把任意异常统一成一句人类能读的话。
 * @param {unknown} error
 * @returns {string}
 */
function toMessage(error) {
  if (error instanceof Error) return error.message;
  return String(error == null ? '未知错误' : error);
}

/**
 * 构造校验结果。
 * @param {boolean} ok
 * @param {string} message
 * @returns {{ ok: boolean, message: string }}
 */
function result(ok, message) {
  return { ok: Boolean(ok), message: String(message) };
}

/**
 * 把模板里写出的值数组规整成字符串数组。
 * @param {unknown} values
 * @returns {string[]}
 */
function toValues(values) {
  if (Array.isArray(values)) return values.map((value) => String(value));
  if (values == null) return [];
  return [String(values)];
}

/**
 * 从源码里取出所有命令行（不含文本行）。
 * @param {string} source
 * @returns {string[]}
 */
function commandList(source) {
  let lines = [];
  try {
    lines = parseScript(String(source == null ? '' : source)).lines;
  } catch {
    return [];
  }
  return lines.filter((line) => line.type === 'command').map((line) => normCmd(line.content));
}

/**
 * 把命令行展开成「顶层命令 + 箭头后面 / input case 选项里的嵌套命令」。
 *
 * 例：`if 次数 >= 3 -> exit` 会同时产出 `if 次数 >= 3 -> exit` 与 `exit`，
 * 这样 `command-used: exit` 也能认出「写在 if 后面的 exit」。
 *
 * @param {string[]} commands 顶层命令行
 * @returns {string[]}
 */
function expandCommands(commands) {
  /** @type {Set<string>} */
  const expanded = new Set();

  /**
   * @param {string} command
   * @param {number} depth
   */
  const visit = (command, depth) => {
    const cmd = normCmd(command);
    if (!cmd || depth > 4) return;
    expanded.add(cmd);
    const pair = splitByArrowTopLevel(cmd);
    if (pair) {
      visit(pair[0], depth + 1);
      visit(pair[1], depth + 1);
    }
  };

  for (const command of commands) visit(command, 0);
  return [...expanded];
}

/**
 * 某条命令是否用上了指定前缀的命令。
 * 例如 prefix 为 `if` / `if ` 都能匹配 `if a > 1 -> apply "通过"`。
 * @param {string[]} commands
 * @param {string} prefix
 * @returns {boolean}
 */
function usesCommand(commands, prefix) {
  const wanted = String(prefix == null ? '' : prefix).trim();
  if (!wanted) return false;
  return commands.some((command) => command === wanted || command.startsWith(`${wanted} `));
}

/* --------------------------------------------------------------------------
   同步执行循环（语义对齐 src/interpreter.js）
   -------------------------------------------------------------------------- */

/**
 * 解析 `input case` 冒号后面的选项部分。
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
    options.push({ label: String(evalExpression(pair[0], variables)), action: pair[1] ? normCmd(pair[1]) : '' });
  }
  return { variableName, options };
}

/**
 * 运行一次脚本（同步、限步）。
 *
 * @param {string} source
 * @param {{ input?: string, chooser?: (options: string[], index: number) => number }} [options]
 * @returns {{
 *   output: string,
 *   chunks: string[],
 *   logs: string[],
 *   warnings: Array<{ type: 'unknown' | 'goto' | 'choice', message: string }>,
 *   choices: string[],
 *   error: string | null,
 *   halted: boolean,
 *   steps: number,
 * }}
 */
function runScript(source, options = {}) {
  const inputValue = options.input === undefined ? DEFAULT_INPUT : String(options.input);
  const chooser = typeof options.chooser === 'function' ? options.chooser : () => 0;

  /** @type {ReturnType<typeof runScript>} */
  const run = {
    output: '',
    chunks: [],
    logs: [],
    warnings: [],
    choices: [],
    error: null,
    halted: false,
    steps: 0,
  };

  /** 真实解释器只用来做「解析」：lines / labels / vars，执行由下面的同步循环负责。 */
  const interpreter = new CattcaInterpreter();
  try {
    interpreter.load(String(source == null ? '' : source));
  } catch (error) {
    run.error = toMessage(error);
    return run;
  }

  const lines = interpreter.lines;
  const labels = interpreter.labels;
  const vars = interpreter.vars;
  const state = { pointer: 0, running: true };
  let choiceCount = 0;

  /** @param {unknown} value */
  const emit = (value) => {
    run.chunks.push(value == null ? '' : String(value));
  };

  /**
   * 执行一条已解析的命令（递归用于 if / input case 的分支命令）。
   * 出错时抛异常，由主循环捕获成 run.error。
   * @param {string} command
   */
  function execCommand(command) {
    const cmd = normCmd(command);
    if (!cmd) return;

    // let：声明 / 赋值
    if (cmd.startsWith('let ')) {
      const after = cmd.slice(4).trim();
      const eq = findTopLevelChar(after, '=');
      if (eq === -1) {
        if (!after) throw new Error('let 缺少变量名');
        vars[after] = null;
      } else {
        const name = after.slice(0, eq).trim();
        if (!name) throw new Error('let 缺少变量名');
        vars[name] = evalExpression(after.slice(eq + 1), vars);
      }
      return;
    }

    // set：给已声明变量赋值
    if (cmd.startsWith('set ')) {
      const after = cmd.slice(4).trim();
      const eq = findTopLevelChar(after, '=');
      if (eq === -1) throw new Error('set 缺少 =');
      const name = after.slice(0, eq).trim();
      if (!Object.prototype.hasOwnProperty.call(vars, name)) throw new Error(`变量未声明：${name}`);
      vars[name] = evalExpression(after.slice(eq + 1), vars);
      return;
    }

    // label：解析阶段已登记，运行时是空操作
    if (cmd.startsWith('label ')) return;

    // goto：跳转（run 循环会再 +1，于是从标签的下一行开始）
    if (cmd.startsWith('goto ')) {
      const label = cmd.slice(5).trim().replace(/^['"]|['"]$/g, '');
      if (Object.prototype.hasOwnProperty.call(labels, label)) state.pointer = labels[label];
      else run.warnings.push({ type: 'goto', message: label });
      return;
    }

    // exit：结束
    if (cmd === 'exit') {
      state.running = false;
      return;
    }

    // if：条件 / 单条命令
    if (cmd.startsWith('if ')) {
      const pair = splitByArrowTopLevel(cmd.slice(3));
      if (!pair) throw new Error('if 语句缺少 ->');
      const [condition, action] = pair;
      const actionCmd = normCmd(action || '');
      if (evalExpression(condition, vars) && actionCmd) execCommand(actionCmd);
      return;
    }

    // log：写入日志（不参与正文与判定）
    if (cmd.startsWith('log ')) {
      run.logs.push(String(evalExpression(cmd.slice(4), vars) ?? ''));
      return;
    }

    // apply：输出表达式的值
    if (cmd.startsWith('apply ')) {
      emit(evalExpression(cmd.slice(6), vars));
      return;
    }

    // input text：读取一行文本（同步回调，直接写变量）
    if (cmd.startsWith('input text')) {
      const name = cmd.slice('input text'.length).trim();
      if (!name) throw new Error('input text 缺少变量名');
      if (!Object.prototype.hasOwnProperty.call(vars, name)) throw new Error(`变量未声明：${name}`);
      vars[name] = inputValue;
      return;
    }

    // input case：让读者选择，可选记录选择结果并执行一条命令
    if (cmd.startsWith('input case')) {
      const inner = cmd.slice('input case'.length).trim();
      const { variableName, options } = parseInputCase(inner, vars);
      const labelsList = options.map((option) => option.label);
      const rawPick = chooser(labelsList, choiceCount++);
      const safePick = Math.max(0, Math.min(labelsList.length - 1, Number.isFinite(Number(rawPick)) ? Number(rawPick) : 0));
      const selected = labelsList[safePick] ?? '';
      run.choices.push(selected);
      const chosen = options.find((option) => option.label === String(selected));
      if (!chosen) {
        if (variableName) vars[variableName] = '';
        run.warnings.push({ type: 'choice', message: String(selected) });
        return;
      }
      if (variableName) vars[variableName] = chosen.label;
      if (chosen.action) execCommand(chosen.action);
      return;
    }

    // 未知命令：只写日志，不中断（与解释器一致）
    run.warnings.push({ type: 'unknown', message: cmd });
  }

  while (state.running && state.pointer < lines.length) {
    if (run.steps >= MAX_STEPS) {
      run.halted = true;
      break;
    }
    run.steps += 1;
    const line = lines[state.pointer];
    try {
      if (line.type === 'text') {
        if (line.content !== '') emit(line.content);
      } else {
        execCommand(line.content);
      }
    } catch (error) {
      run.error = toMessage(error);
      run.logs.push(`执行错误：${run.error}`);
      state.running = false;
    }
    state.pointer += 1;
  }

  // 步数用完但脚本还在跑 → 死循环保护触发
  if (!run.error && state.running && state.pointer < lines.length) run.halted = true;

  run.output = run.chunks.join('');
  return run;
}

/**
 * 把运行结果里的错误 / 死循环 / 未知命令整理成一句话。
 * @param {ReturnType<typeof runScript>} run
 * @param {string} [context] 出错时的上下文（例如「用『总是选第二个选项』运行时」）
 * @returns {string | null} 没有问题时返回 null
 */
function describeRunProblem(run, context = '') {
  const prefix = context ? `${context}，` : '';
  if (run.error) return `${prefix}脚本出错了：${run.error}`;
  if (run.halted) return `${prefix}看起来循环没有停下来——执行超过 ${MAX_STEPS} 步，检查一下 if 条件、计数器和 exit。`;
  const unknown = run.warnings.find((warning) => warning.type === 'unknown');
  if (unknown) return `${prefix}解释器不认识这条命令：${unknown.message}。检查一下拼写（命令之间用分号分隔）。`;
  const missingLabel = run.warnings.find((warning) => warning.type === 'goto');
  if (missingLabel) return `${prefix}goto 找不到标签「${missingLabel.message}」，看看 label 的名字有没有写对。`;
  const unmatchedChoice = run.warnings.find((warning) => warning.type === 'choice');
  if (unmatchedChoice) return `${prefix}input case 没匹配到选项「${unmatchedChoice.message}」。`;
  return null;
}

/**
 * 提取「结局签名」：输出最后 3 个非空行。
 * 用结尾而不是全文，可以避免把中段不同的文字误判成不同结局。
 * @param {string} output
 * @returns {string}
 */
function endingSignature(output) {
  const lines = String(output)
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);
  if (lines.length === 0) return '';
  return lines.slice(-3).join('\n');
}

/* --------------------------------------------------------------------------
   单项检查
   -------------------------------------------------------------------------- */

/**
 * output-includes：输出里必须出现全部 values。
 * @param {{ values?: unknown }} check
 * @param {string} source
 * @returns {{ ok: boolean, message: string }}
 */
function checkOutputIncludes(check, source) {
  const values = toValues(check.values);
  if (values.length === 0) return result(false, '这道题的判定配置有误：output-includes 缺少 values。');

  const run = runScript(source);
  const problem = describeRunProblem(run);
  if (problem) return result(false, problem);

  const missing = values.filter((value) => !run.output.includes(value));
  if (missing.length > 0) {
    return result(false, `还差一点：输出里没有找到「${missing.join('」「')}」。`);
  }
  return result(true, `通过：输出里出现了「${values.join('」「')}」。`);
}

/**
 * output-excludes：输出里不能出现这些 values。
 * @param {{ values?: unknown }} check
 * @param {string} source
 * @returns {{ ok: boolean, message: string }}
 */
function checkOutputExcludes(check, source) {
  const values = toValues(check.values);
  if (values.length === 0) return result(false, '这道题的判定配置有误：output-excludes 缺少 values。');

  const run = runScript(source);
  const problem = describeRunProblem(run);
  if (problem) return result(false, problem);

  const found = values.filter((value) => run.output.includes(value));
  if (found.length > 0) {
    return result(false, `输出里不应该出现「${found.join('」「')}」——检查一下循环的出口条件。`);
  }
  return result(true, `很好：输出里没有出现「${values.join('」「')}」。`);
}

/**
 * no-error：脚本能正常跑完，没有报错、没有未知命令、没有死循环。
 * 会用多组选择策略各跑一遍，保证每条分支都走得通。
 * @param {string} source
 * @returns {{ ok: boolean, message: string }}
 */
function checkNoError(source) {
  for (const strategy of CHOICE_STRATEGIES) {
    const run = runScript(source, { chooser: strategy.pick });
    const problem = describeRunProblem(run, `用「${strategy.label}」的方式运行时`);
    if (problem) return result(false, problem);
  }
  return result(true, '脚本顺利跑完了，没有报错。');
}

/**
 * command-used：解析后的命令行里存在以 prefix 开头的命令。
 * @param {{ prefix?: string }} check
 * @param {string} source
 * @returns {{ ok: boolean, message: string }}
 */
function checkCommandUsed(check, source) {
  const prefix = String(check.prefix == null ? '' : check.prefix).trim();
  if (!prefix) return result(false, '这道题的判定配置有误：command-used 缺少 prefix。');

  const commands = expandCommands(commandList(source));
  if (!usesCommand(commands, prefix)) {
    return result(false, `还差一点：还没用上「${prefix}」命令。`);
  }
  return result(true, `用上了「${prefix}」命令。`);
}

/**
 * min-options：源码里 input case 的选项数 ≥ count。
 * @param {{ count?: number }} check
 * @param {string} source
 * @returns {{ ok: boolean, message: string }}
 */
function checkMinOptions(check, source) {
  const wanted = Number(check.count);
  if (!Number.isFinite(wanted) || wanted <= 0) {
    return result(false, '这道题的判定配置有误：min-options 的 count 必须是正数。');
  }

  const caseCommands = commandList(source).filter((command) => command.startsWith('input case'));
  if (caseCommands.length === 0) {
    return result(false, '还没有找到 input case 选项——先把选择写出来。');
  }

  let maxOptions = 0;
  let broken = false;
  for (const command of caseCommands) {
    const inner = command.slice('input case'.length).trim();
    const colonIndex = findTopLevelChar(inner, ':');
    if (colonIndex === -1) {
      broken = true;
      continue;
    }
    const header = inner.slice(0, colonIndex).trim();
    const rest = isIdentifier(header) ? inner.slice(colonIndex + 1) : inner;
    const chunks = splitTopLevelByChar(rest, ':').filter((chunk) => splitByArrowTopLevel(chunk));
    maxOptions = Math.max(maxOptions, chunks.length);
  }

  if (broken) {
    return result(false, 'input case 缺少冒号与选项，检查一下格式：input case 变量: \'选项\' -> 命令 : ...');
  }
  if (maxOptions < wanted) {
    return result(false, `现在只有 ${maxOptions} 个选项，还差 ${wanted - maxOptions} 个。`);
  }
  return result(true, `选项数 ${maxOptions} 个，够了。`);
}

/**
 * input-output：用指定输入运行后，输出里包含全部 values。
 * @param {{ input?: string, values?: unknown }} check
 * @param {string} source
 * @returns {{ ok: boolean, message: string }}
 */
function checkInputOutput(check, source) {
  const values = toValues(check.values);
  if (values.length === 0) return result(false, '这道题的判定配置有误：input-output 缺少 values。');

  const input = check.input == null ? DEFAULT_INPUT : String(check.input);
  const run = runScript(source, { input });
  const problem = describeRunProblem(run);
  if (problem) return result(false, problem);

  const missing = values.filter((value) => !run.output.includes(value));
  if (missing.length > 0) {
    return result(
      false,
      `还差一点：输入「${input}」之后，输出里没有找到「${missing.join('」「')}」。`
    );
  }
  return result(true, `输入「${input}」之后，输出里出现了「${values.join('」「')}」。`);
}

/**
 * multiple-endings：用多组选择策略运行，不同结局数 ≥ min。
 * @param {{ min?: number }} check
 * @param {string} source
 * @returns {{ ok: boolean, message: string }}
 */
function checkMultipleEndings(check, source) {
  const min = Number.isFinite(Number(check.min)) ? Math.max(1, Number(check.min)) : 2;

  /** @type {Map<string, string>} */
  const endings = new Map();
  for (const strategy of CHOICE_STRATEGIES) {
    const run = runScript(source, { chooser: strategy.pick });
    const problem = describeRunProblem(run, `用「${strategy.label}」的方式运行时`);
    if (problem) return result(false, problem);
    const signature = endingSignature(run.output);
    if (signature && !endings.has(signature)) endings.set(signature, strategy.label);
  }

  if (endings.size < min) {
    return result(
      false,
      `目前只跑出了 ${endings.size} 种不同的结局，至少要 ${min} 种。试试让不同的选择 goto 到不同分支，各自写完结尾再 exit。`
    );
  }
  return result(true, `跑出了 ${endings.size} 种不同的结局（要求至少 ${min} 种）。`);
}

/**
 * all：组合检查，全部通过才算通过。
 * @param {{ checks?: unknown }} check
 * @param {string} source
 * @returns {{ ok: boolean, message: string }}
 */
function checkAll(check, source) {
  const checks = Array.isArray(check.checks) ? check.checks : [];
  if (checks.length === 0) return result(false, '这道题的判定配置有误：all 缺少 checks。');

  for (const child of checks) {
    if (!child || typeof child !== 'object') {
      return result(false, '这道题的判定配置有误：all 里有一项不是检查对象。');
    }
    const childResult = runCheck(/** @type {{ type?: string }} */ (child), source);
    if (!childResult.ok) return childResult;
  }
  return result(true, '全部检查都通过了——这一章的语法你都用对了。');
}

/* --------------------------------------------------------------------------
   分派入口
   -------------------------------------------------------------------------- */

/**
 * 按 check.type 分派。
 * @param {{ type?: string }} check
 * @param {string} source
 * @returns {{ ok: boolean, message: string }}
 */
function runCheck(check, source) {
  const type = check && check.type ? String(check.type) : '';
  switch (type) {
    case 'output-includes':
      return checkOutputIncludes(/** @type {any} */ (check), source);
    case 'output-excludes':
      return checkOutputExcludes(/** @type {any} */ (check), source);
    case 'no-error':
      return checkNoError(source);
    case 'command-used':
      return checkCommandUsed(/** @type {any} */ (check), source);
    case 'min-options':
      return checkMinOptions(/** @type {any} */ (check), source);
    case 'input-output':
      return checkInputOutput(/** @type {any} */ (check), source);
    case 'multiple-endings':
      return checkMultipleEndings(/** @type {any} */ (check), source);
    case 'all':
      return checkAll(/** @type {any} */ (check), source);
    default:
      return result(false, `这道题的判定方式还不认识（${type || '缺少 type'}），请报告给页面维护者。`);
  }
}

/* --------------------------------------------------------------------------
   对外入口
   -------------------------------------------------------------------------- */

/**
 * 校验一道教程练习题。
 *
 * @param {{ check?: { type?: string } }} exercise 练习定义（只用其中的 check 字段）
 * @param {string} source 用户写的 Cattca 源码
 * @returns {{ ok: boolean, message: string }}
 *
 * @example
 * validateExercise({ check: { type: 'output-includes', values: ['早安'] } }, '</apply "早安"/>');
 * // → { ok: true, message: '通过：输出里出现了「早安」。' }
 */
export function validateExercise(exercise, source) {
  if (!exercise || typeof exercise !== 'object') {
    return result(false, '这道题缺少判定配置。');
  }
  const check = exercise.check;
  if (!check || typeof check !== 'object' || !check.type) {
    return result(false, '这道题缺少判定配置。');
  }

  const code = typeof source === 'string' ? source : String(source == null ? '' : source);
  if (code.trim() === '') {
    return result(false, '编辑器还是空的——先照着 starter 改一点什么吧。');
  }

  try {
    return runCheck(check, code);
  } catch (error) {
    return result(false, `检查的时候出了点问题：${toMessage(error)}。检查一下代码里的括号和引号是否成对。`);
  }
}

/** 供页面展示「支持的检查类型」用（也方便测试时枚举）。 */
export const CHECK_TYPES = Object.freeze([
  'output-includes',
  'output-excludes',
  'no-error',
  'command-used',
  'min-options',
  'input-output',
  'multiple-endings',
  'all',
]);
