/**
 * 类型声明编译检查：`npm run typecheck`。
 * 这个文件不会被 node:test 执行，只用于 tsc 校验 src/index.d.ts。
 */

import {
  CattcaInterpreter,
  DEFAULT_DELIMITERS,
  evalExpression,
  parseScript,
  run,
  version,
  type CattcaInterpreterOptions,
  type CattcaLine,
  type ChoiceCallback,
  type Delimiters,
  type InputCallback,
  type RunResult,
} from '../src/index.js';

const delimiters: Delimiters = { open: '</', close: '/>' };
const options: CattcaInterpreterOptions = {
  output: (value: unknown) => void value,
  log: (value: unknown) => void value,
  input: async (name: string) => name,
  choice: async (choices: string[]) => choices[0] ?? '',
  delimiters,
};

const interpreter = new CattcaInterpreter(options);
const legacy = new CattcaInterpreter(
  (value) => void value,
  (value) => void value,
  async () => '',
  async () => '',
  delimiters
);

const loaded: CattcaInterpreter = interpreter.load('</apply 1/>');
const reused: CattcaInterpreter = legacy.reset();

const input: InputCallback = async (name) => name;
const choice: ChoiceCallback = async (choices) => choices[0] ?? '';

async function check(): Promise<void> {
  await reused.run();

  const result: RunResult = await run('</apply 1/>', {
    output: (value) => void value,
    input,
    choice,
  });
  const output: unknown[] = result.output;
  const error: Error | null = result.error;
  void output;
  void error;
  void result.logs;
  void result.interpreter.pointer;
  void result.interpreter.error;
}

const parsed: { lines: CattcaLine[]; labels: Record<string, number> } = parseScript(
  '</label a; apply 1/>',
  DEFAULT_DELIMITERS
);
const value: unknown = evalExpression('a + 1', { a: 1 });

void loaded;
void check;
void parsed;
void value;
void version;
