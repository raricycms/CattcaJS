import test from 'node:test';
import assert from 'node:assert/strict';
import { access, readFile } from 'node:fs/promises';
import path from 'node:path';

import { CattcaInterpreter, parseScript } from '../src/index.js';
import { CATALOG, getStory } from '../demo/assets/stories.js';
import { CHAPTERS, TOTAL_CHAPTERS } from '../demo/assets/tutorial-data.js';
import { validateExercise } from '../demo/assets/tutorial-checks.js';
import { ROOT, mimeFor, resolveRequestPath } from '../scripts/serve.mjs';

const DEMO_DIR = path.join(ROOT, 'demo');
const PAGES = ['index.html', 'examples.html', 'tutorial.html', 'play.html'];

/**
 * 断言仓库内文件存在。
 * @param {string} relativePath
 */
async function assertFileExists(relativePath) {
  await access(path.join(ROOT, relativePath));
}

/**
 * 用「自建执行循环」跑一段剧本：限制步数，注入确定性的选择与输入。
 *
 * @param {string} source
 * @param {{ seed?: number, maxSteps?: number, inputValue?: string }} [options]
 * @returns {Promise<{
 *   output: string,
 *   logs: string[],
 *   steps: number,
 *   ended: boolean,
 *   thrown: Error | null,
 *   error: Error | null,
 * }>}
 */
async function runCapped(source, options = {}) {
  const { seed = 0, maxSteps = 800, inputValue = '测试猫' } = options;
  /** @type {string[]} */
  const output = [];
  /** @type {string[]} */
  const logs = [];
  let pickCount = 0;

  const interpreter = new CattcaInterpreter({
    output: (value) => output.push(String(value)),
    log: (value) => logs.push(String(value)),
    input: async () => inputValue,
    choice: async (choices) => {
      if (choices.length === 0) return '';
      const index =
        seed === 0 ? 0 : seed === 1 ? choices.length - 1 : (pickCount++ + seed) % choices.length;
      return choices[index];
    },
  });

  interpreter.load(source);
  let steps = 0;
  let thrown = null;
  try {
    while (interpreter.running && interpreter.pointer < interpreter.lines.length && steps < maxSteps) {
      await interpreter.execute(interpreter.lines[interpreter.pointer]);
      interpreter.pointer += 1;
      steps += 1;
    }
  } catch (error) {
    thrown = error instanceof Error ? error : new Error(String(error));
  }

  return {
    output: output.join(''),
    logs,
    steps,
    ended: !interpreter.running || interpreter.pointer >= interpreter.lines.length,
    thrown,
    error: interpreter.error,
  };
}

/**
 * 找到一个可运行的输出与所有相关断言。
 * @param {string} source
 * @param {{ seed?: number, allowRunaway?: boolean }} [options]
 */
async function assertRunsCleanly(source, options = {}) {
  const result = await runCapped(source, options);
  assert.equal(result.thrown, null, `不应抛错：${result.thrown?.message}`);
  assert.equal(result.error, null, `不应有执行错误：${result.error?.message}`);
  const suspicious = result.logs.filter(
    (line) => line.startsWith('未知命令') || line.includes('未找到标签') || line.startsWith('执行错误')
  );
  assert.deepEqual(suspicious, [], `日志里不应出现未知命令 / 无效跳转：${suspicious.join(' | ')}`);
  if (!options.allowRunaway) {
    assert.ok(result.steps < 800 && result.ended, '剧本应在步数上限内自然结束');
  }
  return result;
}

/* -------------------------------------------------------------------------- */
/* 示例剧本                                                                    */
/* -------------------------------------------------------------------------- */

test('示例剧本清单合法且文件齐全', async () => {
  assert.ok(CATALOG.length >= 6, '至少应有 6 个示例剧本');

  const ids = new Set();
  for (const story of CATALOG) {
    assert.equal(typeof story.id, 'string');
    assert.ok(!ids.has(story.id), `剧本 id 重复：${story.id}`);
    ids.add(story.id);

    for (const field of ['title', 'tagline', 'description', 'emoji', 'level', 'tone']) {
      assert.ok(String(story[field] || '').length > 0, `${story.id} 缺少字段 ${field}`);
    }
    assert.ok(['入门', '进阶'].includes(story.level), `${story.id} 的难度不合法`);
    assert.ok(Array.isArray(story.tags) && story.tags.length > 0);
    assert.ok(Array.isArray(story.commands) && story.commands.length > 0);
    assert.ok(story.minutes > 0 && story.endings >= 1);

    await assertFileExists(`demo/stories/${story.id}.cattca`);
  }

  assert.equal(CATALOG.filter((story) => story.featured).length >= 3, true);
  assert.equal(getStory('tour')?.title, '语法导览');
  assert.equal(getStory('不存在的剧本'), null);
});

test('每个示例剧本都能在多种选择策略下干净跑完', async () => {
  for (const story of CATALOG) {
    const source = await readFile(path.join(DEMO_DIR, 'stories', `${story.id}.cattca`), 'utf8');
    assert.ok(source.trim().length > 0, `${story.id} 是空剧本`);

    for (const seed of [0, 1, 2, 3]) {
      const result = await assertRunsCleanly(source, { seed, maxSteps: 800 });
      assert.ok(result.output.trim().length > 0, `${story.id}（seed=${seed}）没有任何输出`);
      assert.ok(result.steps > 0, `${story.id}（seed=${seed}）没有执行任何步骤`);
    }
  }
});

test('示例剧本合计覆盖全部核心命令', async () => {
  const used = new Set();
  for (const story of CATALOG) {
    const source = await readFile(path.join(DEMO_DIR, 'stories', `${story.id}.cattca`), 'utf8');
    for (const line of parseScript(source).lines) {
      if (line.type !== 'command') continue;
      used.add(line.content.split(/\s+/)[0]);
    }
  }
  for (const command of [
    'let',
    'set',
    'apply',
    'log',
    'label',
    'goto',
    'if',
    'input',
    'exit',
  ]) {
    assert.ok(used.has(command), `示例剧本没有覆盖命令：${command}`);
  }
});

/* -------------------------------------------------------------------------- */
/* 引导教程                                                                    */
/* -------------------------------------------------------------------------- */

test('教程数据完整（8 章、唯一 id、片段与练习）', () => {
  assert.equal(TOTAL_CHAPTERS, CHAPTERS.length);
  assert.ok(CHAPTERS.length >= 8, '教程至少应有 8 章');

  const ids = new Set();
  for (const [index, chapter] of CHAPTERS.entries()) {
    assert.equal(chapter.number, index + 1, '教程章节编号应连续');
    assert.ok(chapter.id.startsWith('ch-'));
    assert.ok(!ids.has(chapter.id), `教程章节 id 重复：${chapter.id}`);
    ids.add(chapter.id);

    assert.ok(String(chapter.title || '').length > 0);
    assert.ok(String(chapter.subtitle || '').length > 0);
    assert.ok(String(chapter.body || '').length > 50, `${chapter.id} 的讲解内容太少`);
    assert.ok(Array.isArray(chapter.snippets) && chapter.snippets.length > 0);
    assert.ok(String(chapter.takeaway || '').length > 0);

    for (const snippet of chapter.snippets) {
      assert.ok(snippet.id && snippet.title && typeof snippet.source === 'string');
      assert.ok(snippet.source.trim().length > 0);
    }

    assert.ok(chapter.exercise && chapter.exercise.id, `${chapter.id} 缺少练习`);
    assert.ok(chapter.exercise.starter.trim().length > 0);
    assert.ok(chapter.exercise.check && typeof chapter.exercise.check.type === 'string');
  }
});

test('教程所有片段可运行，练习 starter 不产生执行错误', async () => {
  for (const chapter of CHAPTERS) {
    for (const snippet of chapter.snippets) {
      await assertRunsCleanly(snippet.source, { seed: 0 });
    }
    // starter 可能是一个故意没写完的循环（等用户修），所以只要求「不报错」，不要求立刻结束。
    const starter = await assertRunsCleanly(chapter.exercise.starter, {
      seed: 0,
      maxSteps: 200,
      allowRunaway: true,
    });
    assert.ok(starter.steps > 0, `${chapter.id} 的 starter 没有执行任何步骤`);
  }
});

test('教程校验器：正确 / 错误用例都能判断', async () => {
  /** @type {import('../demo/assets/tutorial-checks.js').Exercise | null} */
  const outputCheck = { check: { type: 'output-includes', values: ['早安'] } };
  assert.equal((await validateExercise(outputCheck, '</apply "早安"/>')).ok, true);
  assert.equal((await validateExercise(outputCheck, '</apply "晚安"/>')).ok, false);

  const ifCheck = { check: { type: 'command-used', prefix: 'if ' } };
  assert.equal((await validateExercise(ifCheck, '</if 1 > 0 -> apply "过了"/>')).ok, true);
  assert.equal((await validateExercise(ifCheck, '</apply "过了"/>')).ok, false);

  const noErrorCheck = { check: { type: 'no-error' } };
  assert.equal((await validateExercise(noErrorCheck, '</apply 1 + 1/>')).ok, true);
  assert.equal((await validateExercise(noErrorCheck, '</set 未声明 = 1/>')).ok, false);

  const optionsCheck = { check: { type: 'min-options', count: 3 } };
  const twoOptions = `</input case:
    '甲' -> goto 甲:
    '乙' -> goto 乙;
  /></label 甲/><exit/></label 乙/><exit/>`;
  const threeOptions = `</input case:
    '甲' -> goto 甲:
    '乙' -> goto 乙:
    '丙' -> goto 丙;
  /></label 甲/><exit/></label 乙/><exit/></label 丙/><exit/>`;
  assert.equal((await validateExercise(optionsCheck, twoOptions)).ok, false);
  assert.equal((await validateExercise(optionsCheck, threeOptions)).ok, true);

  const inputCheck = { check: { type: 'input-output', input: '小猫', values: ['你好，小猫'] } };
  const inputSource = '</let 名字; input text 名字; apply ("你好，" + 名字)/>';
  assert.equal((await validateExercise(inputCheck, inputSource)).ok, true);

  const endingCheck = { check: { type: 'multiple-endings', min: 2 } };
  const twoEndings = `</let 选择; label 开始;/>
  </input case 选择: '左' -> goto 左: '右' -> goto 右;/>
  </label 左/>你向左走。</exit/>
  </label 右/>你向右走。</exit/>`;
  const oneEnding = `你好。</exit/>`;
  assert.equal((await validateExercise(endingCheck, twoEndings)).ok, true);
  assert.equal((await validateExercise(endingCheck, oneEnding)).ok, false);

  const allCheck = {
    check: {
      type: 'all',
      checks: [
        { type: 'no-error' },
        { type: 'output-includes', values: ['完成'] },
      ],
    },
  };
  assert.equal((await validateExercise(allCheck, '</apply "完成"/>')).ok, true);
  assert.equal((await validateExercise(allCheck, '</set 未声明 = 1/>')).ok, false);
});

/* -------------------------------------------------------------------------- */
/* 静态服务器                                                                  */
/* -------------------------------------------------------------------------- */

test('静态服务器：MIME 类型与路径安全', () => {
  assert.match(mimeFor('a.html'), /text\/html/);
  assert.match(mimeFor('a.mjs'), /text\/javascript/);
  assert.match(mimeFor('a.cattca'), /text\/plain/);
  assert.match(mimeFor('a.css'), /text\/css/);
  assert.equal(mimeFor('a.unknown'), 'application/octet-stream');

  assert.equal(
    resolveRequestPath(ROOT, '/demo/index.html'),
    path.join(ROOT, 'demo', 'index.html')
  );
  for (const bad of ['/../.git/config', '/..%5c..%5cWindows', '/node_modules/rollup/package.json', '/%E0%A4%A']) {
    assert.equal(resolveRequestPath(ROOT, bad), null, `${bad} 应被拒绝`);
  }
});

/* -------------------------------------------------------------------------- */
/* 页面资源                                                                    */
/* -------------------------------------------------------------------------- */

test('Demo 页面存在，且引用的本地资源都存在', async () => {
  const checked = new Set();
  for (const page of PAGES) {
    const filePath = path.join(DEMO_DIR, page);
    const html = await readFile(filePath, 'utf8');
    assert.match(html, /<html lang="zh-CN"/);
    assert.match(html, /class="site-nav"/, `${page} 缺少站点导航`);
    assert.match(html, /class="site-footer"/, `${page} 缺少页脚`);
    assert.match(html, /assets\/theme-boot\.js/, `${page} 缺少主题引导脚本`);
    assert.match(html, /assets\/base\.css/, `${page} 缺少 base.css`);

    const refs = [...html.matchAll(/(?:src|href)="([^"]+)"/g)].map((match) => match[1]);
    for (const ref of refs) {
      if (/^(https?:|#|mailto:|data:)/.test(ref)) continue;
      const target = path.resolve(DEMO_DIR, ref.split('#')[0].split('?')[0]);
      if (checked.has(target)) continue;
      checked.add(target);
      await access(target).catch(() => {
        assert.fail(`${page} 引用了不存在的资源：${ref}`);
      });
    }
  }
});

test('Demo 不引用任何第三方网络资源', async () => {
  for (const page of PAGES) {
    const html = await readFile(path.join(DEMO_DIR, page), 'utf8');
    const external = [...html.matchAll(/<(?:script|link)[^>]+(?:src|href)="(https?:\/\/[^"]+)"/g)].map(
      (match) => match[1]
    );
    assert.deepEqual(external, [], `${page} 不应引用外部脚本/样式`);
  }
});

test('package.json 暴露 demo:web 且发布包包含 demo', async () => {
  const pkg = JSON.parse(await readFile(path.join(ROOT, 'package.json'), 'utf8'));
  assert.match(pkg.scripts['demo:web'], /serve\.mjs/);
  assert.ok(pkg.files.includes('demo'));
  await assertFileExists('scripts/serve.mjs');
  await assertFileExists('demo/README.md');
});
