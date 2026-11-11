/**
 * 在 Node.js 中运行一段 Cattca 剧本的示例。
 *
 *   node examples/node.mjs
 *   node examples/node.mjs examples/stories/door.cattca
 */

import { readFile } from 'node:fs/promises';
import { createInterface } from 'node:readline/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

import { CattcaInterpreter } from '../src/index.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));

const storyPath = path.resolve(
  process.cwd(),
  process.argv[2] || path.join(HERE, 'stories', 'sleep.cattca')
);
const source = await readFile(storyPath, 'utf8');

const rl = createInterface({ input: process.stdin, output: process.stdout });

const interpreter = new CattcaInterpreter({
  output: (value) => process.stdout.write(String(value)),
  log: (value) => console.error('[log]', value),
  input: (name) => rl.question(`${name} > `),
  choice: async (options) => {
    process.stdout.write('\n');
    options.forEach((option, index) => process.stdout.write(`  ${index + 1}. ${option}\n`));
    for (;;) {
      const answer = (await rl.question('请选择编号 > ')).trim();
      const index = Number(answer);
      if (Number.isInteger(index) && index >= 1 && index <= options.length) {
        return options[index - 1];
      }
      process.stdout.write('无效的选择，请重试。\n');
    }
  },
});

try {
  interpreter.load(source);
  await interpreter.run();
} finally {
  rl.close();
}

if (interpreter.error) {
  console.error('运行失败：', interpreter.error.message);
  process.exitCode = 1;
}
