/**
 * cattca 类型声明。
 */

export type CattcaLine =
  | { type: 'text'; content: string }
  | { type: 'command'; content: string };

export type OutputCallback = (value: unknown) => void;
export type LogCallback = (value: unknown) => void;
export type InputCallback = (name: string) => string | Promise<string>;
export type ChoiceCallback = (options: string[]) => string | Promise<string>;

export interface Delimiters {
  open: string;
  close: string;
}

export interface CattcaInterpreterOptions {
  /** 输出回调：普通文本，或 `apply` 表达式的值。 */
  output?: OutputCallback;
  /** 日志回调：`log` 命令、未知命令、运行期错误等。 */
  log?: LogCallback;
  /** `input text` 的输入回调。 */
  input?: InputCallback;
  /** `input case` 的选择回调，需要返回选项字符串之一。 */
  choice?: ChoiceCallback;
  /** 自定义命令定界符（默认 `</` 和 `/>`）。 */
  delimiters?: Delimiters;
}

export declare const DEFAULT_DELIMITERS: Readonly<Delimiters>;

export declare function isIdentifier(name: unknown): boolean;
export declare function escapeRegExp(str: string): string;
export declare function normCmd(command: unknown): string;
export declare function findTopLevelChar(source: string, target: string): number;
export declare function splitTopLevelSemicolons(source: string): string[];
export declare function splitTopLevelByChar(source: string, sepChar: string): string[];
export declare function splitByArrowTopLevel(source: string): [string, string] | null;
export declare function parseScript(
  source?: string | null,
  delimiters?: Delimiters
): { lines: CattcaLine[]; labels: Record<string, number> };
export declare function evalExpression(
  expression: unknown,
  variables?: Record<string, unknown>
): unknown;

export declare class CattcaInterpreter {
  constructor(
    outputCb?: OutputCallback | null,
    logCb?: LogCallback | null,
    inputCb?: InputCallback | null,
    choiceCb?: ChoiceCallback | null,
    delimiters?: Delimiters
  );
  constructor(options?: CattcaInterpreterOptions);

  readonly delimiters: Delimiters;
  outputCb: OutputCallback;
  logCb: LogCallback;
  inputCb: InputCallback;
  choiceCb: ChoiceCallback;

  vars: Record<string, unknown>;
  labels: Record<string, number>;
  pointer: number;
  running: boolean;
  lines: CattcaLine[];
  source: string;
  error: Error | null;

  reset(): this;
  load(source?: string | null): this;
  execute(line: CattcaLine): Promise<void>;
  run(): Promise<this>;
}

export interface RunOptions extends CattcaInterpreterOptions {
  output?: OutputCallback;
  log?: LogCallback;
}

export interface RunResult {
  output: unknown[];
  logs: unknown[];
  interpreter: CattcaInterpreter;
  error: Error | null;
}

export declare function run(source: string, options?: RunOptions): Promise<RunResult>;

export declare const version: string;

export default CattcaInterpreter;
