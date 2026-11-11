/**
 * CLI 的可测试实现。
 *
 * 所有与真实进程 / 终端相关的操作都通过 `io` 注入，
 * 便于单元测试；`bin/cattca.js` 只负责把真实的 stdio 接上来。
 */

import path from 'node:path';

import { CattcaInterpreter } from './interpreter.js';

export const USAGE = `cattca —— Cattca 互动小说语言解释器

用法：
  cattca <file>       运行 .cattca 脚本
  cattca -            从标准输入读取脚本
  cattca --help       显示帮助
  cattca --version    显示版本号

运行时的输入提示与日志输出到 stderr，正文输出到 stdout，
因此可以安全地重定向：cattca story.cattca > ending.txt
`;

/**
 * @typedef {object} CliIo
 * @property {(text: string) => void} writeOut
 * @property {(text: string) => void} writeErr
 * @property {(filePath: string) => Promise<string>} readFile
 * @property {() => Promise<string>} readStdin
 * @property {(prompt: string) => Promise<string>} ask
 * @property {string} version
 * @property {string} [cwd]
 */

/**
 * 把 `input case` 的选项渲染成编号列表，并反复询问直到得到合法选择。
 * @param {CliIo} io
 * @returns {import('./interpreter.js').ChoiceCallback}
 */
export function createNumberedChoice(io) {
  return async (options) => {
    io.writeErr('\n');
    options.forEach((option, index) => io.writeErr(`  ${index + 1}. ${option}\n`));
    for (;;) {
      let answer;
      try {
        answer = String(await io.ask('请选择编号 > ')).trim();
      } catch {
        throw new Error('标准输入已关闭，无法继续选择');
      }
      const index = Number(answer);
      if (Number.isInteger(index) && index >= 1 && index <= options.length) {
        return options[index - 1];
      }
      if (options.includes(answer)) return answer;
      io.writeErr(`无效的选择：${answer || '(空)'}\n`);
    }
  };
}

/**
 * 运行命令行入口。
 * @param {string[]} argv 不含 node 与脚本路径的参数
 * @param {CliIo} io
 * @returns {Promise<number>} 退出码：0 成功，1 运行错误，2 用法错误
 */
export async function main(argv, io) {
  if (argv.includes('-h') || argv.includes('--help')) {
    io.writeOut(USAGE);
    return 0;
  }

  if (argv.includes('-v') || argv.includes('--version')) {
    io.writeOut(`${io.version}\n`);
    return 0;
  }

  const unknownFlag = argv.find((arg) => arg.startsWith('-') && arg !== '-');
  if (unknownFlag) {
    io.writeErr(`未知选项：${unknownFlag}\n\n${USAGE}`);
    return 2;
  }

  const file = argv.find((arg) => !arg.startsWith('-')) || (argv.includes('-') ? '-' : null);
  if (!file) {
    io.writeErr(USAGE);
    return 2;
  }

  let source;
  if (file === '-') {
    source = await io.readStdin();
  } else {
    try {
      source = await io.readFile(path.resolve(io.cwd || process.cwd(), file));
    } catch (err) {
      io.writeErr(`无法读取文件：${file}\n${err instanceof Error ? err.message : String(err)}\n`);
      return 2;
    }
  }

  let lastChar = '\n';
  const interpreter = new CattcaInterpreter({
    output: (value) => {
      const text = String(value);
      io.writeOut(text);
      if (text !== '') lastChar = text[text.length - 1];
    },
    log: (value) => io.writeErr(`[log] ${String(value)}\n`),
    input: (name) => io.ask(`${name} > `),
    choice: createNumberedChoice(io),
  });

  interpreter.load(source);
  await interpreter.run();

  if (lastChar !== '\n') io.writeOut('\n');

  if (interpreter.error) {
    io.writeErr(`运行失败：${interpreter.error.message}\n`);
    return 1;
  }
  return 0;
}
