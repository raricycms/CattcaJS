/**
 * Cattca Playground · 可复用播放器组件
 *
 * 把 CattcaInterpreter 封装成一个可直接挂到页面上的阅读器：
 *   - 逐字打字机输出（可关闭 / 可调速 / 点击跳过，尊重 prefers-reduced-motion）
 *   - input case → 选项按钮（支持 1–9 数字键）
 *   - input text → 内联输入框（Enter 提交，兼容中文输入法）
 *   - 变量 / 章节 / 状态实时回调
 *   - 自建 execute() 执行循环：暂停、取消、重开、死循环保护
 *   - 出错时给出「解析行 + 命令内容」，方便作者定位
 *
 * 用法：
 *   import { createPlayer } from './assets/player.js';
 *   const player = createPlayer(document.querySelector('#player'));
 *   player.load(source);
 *   await player.start();
 *
 * 说明：这里刻意不用 `interpreter.run()`，而是按 docs/api.md 里的高级用法
 * 自己驱动 `execute()`。这样 demo 才能做到「停止 / 重来 / 死循环保护」，
 * 否则一个 `</label 循环; goto 循环;/>` 会让页面上的执行循环无法被打断。
 */

import { CattcaInterpreter } from '../../src/index.js';

/** 默认速度（字/秒）。 */
const SPEEDS = Object.freeze({
  slow: 20,
  normal: 46,
  fast: 90,
  instant: Number.POSITIVE_INFINITY,
});

const STATUS_TEXT = Object.freeze({
  idle: '待运行',
  running: '阅读中',
  choice: '等待选择',
  input: '等待输入',
  ended: '已结束',
  error: '出错了',
});

/** 用户主动取消 / 重开时抛出的哨兵错误。 */
class CancelledError extends Error {
  constructor() {
    super('cancelled');
    this.name = 'CancelledError';
  }
}

/** 死循环 / 超时 / 输出爆炸等保护性错误。 */
class RunawayError extends Error {
  constructor(message) {
    super(message);
    this.name = 'RunawayError';
  }
}

/**
 * 创建一个打字机。
 *
 * 按需创建文本节点逐字追加，避免每字符一个 DOM 节点；
 * 通过 requestAnimationFrame 控制节奏，队列空了就 resolve idle()。
 *
 * @param {HTMLElement} container
 * @param {{
 *   onGrow?: () => void,
 *   onTypingChange?: (typing: boolean) => void,
 * }} [callbacks]
 */
function createTypewriter(container, callbacks = {}) {
  /** @type {string[]} */
  let queue = [];
  /** @type {{ node: Text, text: string, shown: number } | null} */
  let current = null;
  /** @type {number} */
  let rafId = 0;
  /** @type {number} */
  let lastTime = 0;
  /** @type {number} */
  let charsPerSecond = SPEEDS.normal;
  /** @type {boolean} */
  let enabled = true;
  /** @type {boolean} */
  let typing = false;
  /** @type {Array<() => void>} */
  let idleResolvers = [];

  const reducedMotion =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /** @param {boolean} value */
  function setTyping(value) {
    if (typing === value) return;
    typing = value;
    callbacks.onTypingChange?.(value);
  }

  function resolveIdle() {
    if (idleResolvers.length === 0) return;
    const resolvers = idleResolvers;
    idleResolvers = [];
    resolvers.forEach((resolve) => resolve());
  }

  function schedule() {
    if (rafId) return;
    if (!lastTime) lastTime = performance.now();
    rafId = window.requestAnimationFrame(tick);
  }

  /** @param {number} now */
  function tick(now) {
    rafId = 0;
    const delta = Math.max(0, Math.min(now - lastTime, 120));
    lastTime = now;
    let budget = Math.max(1, Math.round((delta / 1000) * charsPerSecond));

    while (budget > 0) {
      if (current) {
        if (current.shown < current.text.length) {
          const take = Math.min(budget, current.text.length - current.shown);
          current.shown += take;
          current.node.data = current.text.slice(0, current.shown);
          budget -= take;
          continue;
        }
        current = null;
      }
      if (queue.length === 0) break;
      startChunk(queue.shift());
    }

    callbacks.onGrow?.();

    if (current || queue.length > 0) {
      schedule();
      return;
    }
    setTyping(false);
    resolveIdle();
  }

  /** @param {string} text */
  function startChunk(text) {
    if (!text) return;
    const node = document.createTextNode('');
    container.append(node);
    current = { node, text, shown: 0 };
  }

  /** 立即把队列里剩下的内容全部写出来。 */
  function flush() {
    if (rafId) {
      window.cancelAnimationFrame(rafId);
      rafId = 0;
    }
    if (current) {
      current.node.data = current.text;
      current = null;
    }
    for (const text of queue) {
      if (!text) continue;
      container.append(document.createTextNode(text));
    }
    queue = [];
    callbacks.onGrow?.();
    setTyping(false);
    resolveIdle();
  }

  return {
    /**
     * @param {string} text
     */
    feed(text) {
      if (!text) return;
      if (!enabled || reducedMotion || charsPerSecond === SPEEDS.instant) {
        if (current) {
          current.node.data = current.text;
          current = null;
        }
        container.append(document.createTextNode(text));
        callbacks.onGrow?.();
        return;
      }
      queue.push(text);
      if (!typing) setTyping(true);
      schedule();
    },
    /** 跳过当前打字动画。 */
    skip() {
      if (typing || current || queue.length > 0) flush();
    },
    /** @returns {Promise<void>} 队列清空后 resolve。 */
    idle() {
      if (!typing && !current && queue.length === 0) return Promise.resolve();
      return new Promise((resolve) => idleResolvers.push(resolve));
    },
    /** 清空内容和队列（不会触发 onGrow 之外的副作用）。 */
    reset() {
      if (rafId) {
        window.cancelAnimationFrame(rafId);
        rafId = 0;
      }
      queue = [];
      current = null;
      lastTime = 0;
      container.textContent = '';
      if (typing) setTyping(false);
      resolveIdle();
    },
    /** @param {boolean} value */
    setEnabled(value) {
      enabled = Boolean(value);
      if (!enabled) flush();
    },
    /** @param {string} speed */
    setSpeed(speed) {
      charsPerSecond = SPEEDS[/** @type {keyof typeof SPEEDS} */ (speed)] ?? SPEEDS.normal;
      if (charsPerSecond === SPEEDS.instant) flush();
    },
    /** @returns {boolean} */
    isTyping() {
      return typing;
    },
    /** @returns {number} */
    getSpeed() {
      return charsPerSecond;
    },
  };
}

/**
 * @typedef {object} PlayerState
 * @property {'idle'|'running'|'choice'|'input'|'ended'|'error'} status
 * @property {boolean} running
 * @property {number} pointer 当前解析行下标（0 起）
 * @property {number} total 解析行总数
 * @property {string} chapter 当前章节（最近的 label 名）
 * @property {Record<string, unknown>} vars 变量快照
 * @property {null | { kind: 'runtime'|'runaway', message: string, line: number, content: string }} error
 * @property {boolean} typing 是否正在打字
 */

/**
 * @typedef {object} PlayerOptions
 * @property {string} [source] 初始源码
 * @property {boolean} [typewriter] 是否启用打字机，默认 true
 * @property {'slow'|'normal'|'fast'|'instant'} [speed] 打字速度，默认 normal
 * @property {boolean} [compact] 紧凑模式（隐藏头部与底部工具栏，用于预览）
 * @property {boolean} [showRestart] 结束卡片是否显示「再读一次」，默认 true
 * @property {string} [idleHint] 未开始时的占位提示
 * @property {{ open: string, close: string }} [delimiters] 自定义命令定界符
 * @property {number} [maxSteps] 保护：最大执行步数
 * @property {number} [maxMs] 保护：最大运行毫秒数
 * @property {number} [maxOutputChars] 保护：最大输出字符数
 * @property {(state: PlayerState) => void} [onState]
 * @property {(entry: { type: 'log'|'choice'|'input'|'error', message: string, detail?: unknown }) => void} [onLog]
 * @property {(result: { status: 'ended'|'error'|'cancelled', steps?: number, duration?: number, error?: unknown }) => void} [onEnd]
 */

/**
 * @typedef {object} Player
 * @property {HTMLElement} root
 * @property {(source: string, options?: { delimiters?: { open: string, close: string } }) => void} load
 * @property {() => Promise<{ status: 'ended'|'error'|'cancelled', error?: unknown, steps?: number, duration?: number }>} start
 * @property {() => Promise<{ status: 'ended'|'error'|'cancelled', error?: unknown }>} restart
 * @property {() => void} cancel
 * @property {() => void} reset
 * @property {() => string} getSource
 * @property {() => string} getText
 * @property {() => PlayerState} getState
 * @property {() => Array<{ type: string, message: string, detail?: unknown }>} getLogs
 * @property {(enabled: boolean) => void} setTypewriter
 * @property {(speed: 'slow'|'normal'|'fast'|'instant') => void} setSpeed
 * @property {() => void} skipTyping
 * @property {() => void} destroy
 */

const DEFAULT_MAX_STEPS = 6000;
const DEFAULT_MAX_MS = 20_000;
const DEFAULT_MAX_OUTPUT = 120_000;

/**
 * 创建一个播放器实例。
 * @param {HTMLElement | string} mount
 * @param {PlayerOptions} [options]
 * @returns {Player}
 */
export function createPlayer(mount, options = {}) {
  const host = typeof mount === 'string' ? document.querySelector(mount) : mount;
  if (!host) throw new TypeError('createPlayer: 找不到挂载节点');

  const opts = {
    source: '',
    typewriter: true,
    speed: 'normal',
    compact: false,
    showRestart: true,
    idleHint: '',
    delimiters: undefined,
    maxSteps: DEFAULT_MAX_STEPS,
    maxMs: DEFAULT_MAX_MS,
    maxOutputChars: DEFAULT_MAX_OUTPUT,
    ...options,
  };

  const root = document.createElement('div');
  root.className = 'ct-player';
  if (opts.compact) root.classList.add('ct-player--compact');
  root.dataset.status = 'idle';
  root.dataset.typing = 'false';
  root.innerHTML = `
    <div class="ct-player__head">
      <span class="ct-player__chapter" data-chapter hidden></span>
      <span class="ct-player__status">
        <i class="ct-player__dot" aria-hidden="true"></i>
        <span data-status-text>${STATUS_TEXT.idle}</span>
      </span>
    </div>
    <div class="ct-player__stage" data-stage>
      <div class="ct-player__text" data-text></div>
      <div class="ct-player__choice" data-choice hidden></div>
      <div class="ct-player__input" data-input hidden>
        <form class="ct-player__input-form" data-input-form>
          <label class="ct-player__input-label" data-input-label>请输入</label>
          <div class="ct-player__input-row">
            <input class="ct-player__input-field" data-input-field type="text" autocomplete="off" spellcheck="false" />
            <button class="btn btn--primary btn--sm" type="submit">继续</button>
          </div>
        </form>
      </div>
      <div class="ct-player__notice" data-notice hidden></div>
      <div class="ct-player__end" data-end hidden></div>
    </div>
    <div class="ct-player__foot" data-foot>
      <button class="btn btn--ghost btn--sm" type="button" data-restart>↻ 再读一次</button>
      <button class="btn btn--ghost btn--sm" type="button" data-skip>跳过打字</button>
      <span class="ct-player__hint">点击正文也可以跳过打字</span>
    </div>
    <div class="sr-only" data-announcer aria-live="polite"></div>
  `;
  host.append(root);

  const stage = /** @type {HTMLElement} */ (root.querySelector('[data-stage]'));
  const textEl = /** @type {HTMLElement} */ (root.querySelector('[data-text]'));
  const choiceEl = /** @type {HTMLElement} */ (root.querySelector('[data-choice]'));
  const inputEl = /** @type {HTMLElement} */ (root.querySelector('[data-input]'));
  const inputForm = /** @type {HTMLFormElement} */ (root.querySelector('[data-input-form]'));
  const inputLabel = /** @type {HTMLElement} */ (root.querySelector('[data-input-label]'));
  const inputField = /** @type {HTMLInputElement} */ (root.querySelector('[data-input-field]'));
  const noticeEl = /** @type {HTMLElement} */ (root.querySelector('[data-notice]'));
  const endEl = /** @type {HTMLElement} */ (root.querySelector('[data-end]'));
  const chapterEl = /** @type {HTMLElement} */ (root.querySelector('[data-chapter]'));
  const statusTextEl = /** @type {HTMLElement} */ (root.querySelector('[data-status-text]'));
  const footEl = /** @type {HTMLElement} */ (root.querySelector('[data-foot]'));
  const restartBtn = /** @type {HTMLButtonElement} */ (root.querySelector('[data-restart]'));
  const skipBtn = /** @type {HTMLButtonElement} */ (root.querySelector('[data-skip]'));
  const announcer = /** @type {HTMLElement} */ (root.querySelector('[data-announcer]'));

  /** @type {PlayerState} */
  const state = {
    status: 'idle',
    running: false,
    pointer: 0,
    total: 0,
    chapter: '',
    vars: {},
    error: null,
    typing: false,
  };

  /** @type {CattcaInterpreter | null} */
  let interpreter = null;
  /** @type {Array<{ type: string, message: string, detail?: unknown }>} */
  const logs = [];
  /** @type {number} */
  let runGeneration = 0;
  /** 当前挂起的 choice / input。 */
  let pending = null;
  /** 本次运行的输出字符数（死循环保护）。 */
  let outputChars = 0;
  /** 用户是否停留在正文底部（用于自动滚动）。 */
  let stickToBottom = true;
  let hideFoot = false;

  const typewriter = createTypewriter(textEl, {
    onGrow: () => scrollToBottom(),
    onTypingChange: (typing) => {
      state.typing = typing;
      root.dataset.typing = String(typing);
      skipBtn.disabled = !typing;
    },
  });
  typewriter.setEnabled(opts.typewriter);
  typewriter.setSpeed(opts.speed);
  skipBtn.disabled = true;

  /* ------------------------------------------------------------------ 状态 */

  /**
   * @param {PlayerState['status']} status
   */
  function setStatus(status) {
    state.status = status;
    root.dataset.status = status;
    statusTextEl.textContent = STATUS_TEXT[status] ?? status;
  }

  /** @returns {PlayerState} */
  function getState() {
    return {
      ...state,
      vars: { ...state.vars },
      error: state.error ? { ...state.error } : null,
    };
  }

  /** 同步解释器状态到展示状态。 */
  function syncFromInterpreter() {
    if (!interpreter) return;
    state.pointer = interpreter.pointer;
    state.total = interpreter.lines.length;
    state.vars = { ...interpreter.vars };
    state.chapter = computeChapter();
  }

  /** @returns {string} 最近的 label 名。 */
  function computeChapter() {
    if (!interpreter) return '';
    let bestIndex = -1;
    let bestLabel = '';
    for (const [label, index] of Object.entries(interpreter.labels)) {
      if (index <= interpreter.pointer && index > bestIndex) {
        bestIndex = index;
        bestLabel = label;
      }
    }
    return bestLabel;
  }

  function notify() {
    renderChapter();
    try {
      opts.onState?.(getState());
    } catch (error) {
      console.error('[player] onState 回调出错：', error);
    }
  }

  function renderChapter() {
    if (state.chapter) {
      chapterEl.hidden = false;
      chapterEl.textContent = state.chapter;
      chapterEl.title = `当前章节：${state.chapter}`;
    } else {
      chapterEl.hidden = true;
    }
  }

  /* -------------------------------------------------------------- 滚动控制 */

  function scrollToBottom() {
    if (!stickToBottom) return;
    stage.scrollTop = stage.scrollHeight;
  }

  stage.addEventListener('scroll', () => {
    stickToBottom = stage.scrollHeight - stage.scrollTop - stage.clientHeight < 56;
  });

  /* -------------------------------------------------------------- 视图重置 */

  function clearWaitingUI() {
    choiceEl.hidden = true;
    choiceEl.innerHTML = '';
    inputEl.hidden = true;
    inputField.value = '';
    document.removeEventListener('keydown', onChoiceKeydown, true);
  }

  function resetView() {
    typewriter.reset();
    textEl.textContent = '';
    clearWaitingUI();
    noticeEl.hidden = true;
    noticeEl.innerHTML = '';
    endEl.hidden = true;
    endEl.innerHTML = '';
    state.error = null;
    setStatus('idle');
    stickToBottom = true;
    renderIdleHint();
  }

  function renderIdleHint() {
    if (!opts.idleHint) return;
    const hint = document.createElement('p');
    hint.className = 'ct-player__idle';
    hint.textContent = opts.idleHint;
    textEl.append(hint);
  }

  /* -------------------------------------------------------------- 结束 / 报错 */

  /**
   * @param {{ kind: 'runtime'|'runaway', message: string, line: number, content: string }} info
   */
  function renderErrorNotice(info) {
    noticeEl.hidden = false;
    noticeEl.className = 'ct-player__notice ct-player__notice--error';
    noticeEl.innerHTML = '';

    const title = document.createElement('p');
    title.className = 'ct-player__notice-title';
    title.textContent = info.kind === 'runaway' ? '脚本似乎停不下来了，已自动停止' : '脚本执行出错';
    noticeEl.append(title);

    const message = document.createElement('p');
    message.className = 'ct-player__notice-message';
    message.textContent = info.message;
    noticeEl.append(message);

    if (info.content) {
      const where = document.createElement('p');
      where.className = 'ct-player__notice-where';
      where.textContent = `第 ${info.line} 个执行行：`;
      const code = document.createElement('code');
      code.textContent = info.content;
      where.append(code);
      noticeEl.append(where);
    }

    const hint = document.createElement('p');
    hint.className = 'ct-player__notice-hint';
    hint.textContent =
      info.kind === 'runaway'
        ? '常见原因是 goto 回到了同一处却没有退出条件；加上计数器和 if 判断即可。'
        : '改正后可点击「重来」重新运行。';
    noticeEl.append(hint);
    scrollToBottom();
  }

  function renderEnding() {
    endEl.hidden = false;
    endEl.innerHTML = '';

    const rule = document.createElement('span');
    rule.className = 'ct-player__end-rule';
    rule.setAttribute('aria-hidden', 'true');

    const title = document.createElement('p');
    title.className = 'ct-player__end-title';
    title.textContent = '— 完 —';

    endEl.append(rule, title);

    if (opts.showRestart) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'btn btn--soft btn--sm';
      button.textContent = '↻ 再读一次';
      button.addEventListener('click', () => void restart());
      endEl.append(button);
    }
    scrollToBottom();
  }

  /* ------------------------------------------------------------ 视觉效果 */

  stage.addEventListener('click', (event) => {
    const target = /** @type {HTMLElement} */ (event.target);
    if (target.closest('button, input, form, a')) return;
    typewriter.skip();
  });

  restartBtn.addEventListener('click', () => void restart());
  skipBtn.addEventListener('click', () => typewriter.skip());

  /* ------------------------------------------------------------ 解释器回调 */

  /**
   * @param {unknown} value
   */
  function onOutput(value) {
    const text = String(value ?? '');
    if (!text) return;
    outputChars += text.length;
    if (outputChars > opts.maxOutputChars) {
      throw new RunawayError(`输出内容超过 ${opts.maxOutputChars} 个字符，已自动停止`);
    }
    syncFromInterpreter();
    typewriter.feed(text);
    announcer.textContent = `${state.chapter ? `【${state.chapter}】` : ''}${text}`.slice(-180);
    notify();
  }

  /**
   * @param {unknown} value
   */
  function onLog(value) {
    const entry = { type: 'log', message: String(value ?? ''), pointer: interpreter?.pointer ?? 0 };
    logs.push(entry);
    try {
      opts.onLog?.(entry);
    } catch (error) {
      console.error('[player] onLog 回调出错：', error);
    }
  }

  /**
   * 等待用户选择一个选项。
   * @param {string[]} options
   * @returns {Promise<string>}
   */
  async function onChoice(options) {
    syncFromInterpreter();
    setStatus('choice');
    notify();
    await typewriter.idle();
    if (!state.running) throw new CancelledError();
    return new Promise((resolve, reject) => {
      pending = { kind: 'choice', resolve, reject, choices: options };
      renderChoices(options);
    });
  }

  /**
   * @param {string[]} options
   */
  function renderChoices(options) {
    choiceEl.hidden = false;
    choiceEl.innerHTML = '';
    const group = document.createElement('div');
    group.className = 'ct-choice';
    group.setAttribute('role', 'group');
    group.setAttribute('aria-label', '请选择');

    options.forEach((label, index) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'ct-choice__btn';
      button.dataset.index = String(index);

      const key = document.createElement('span');
      key.className = 'ct-choice__key';
      key.setAttribute('aria-hidden', 'true');
      key.textContent = String(index + 1);

      const text = document.createElement('span');
      text.className = 'ct-choice__text';
      text.textContent = label;

      button.append(key, text);
      button.addEventListener('click', () => resolveChoice(index));
      group.append(button);
    });

    const hint = document.createElement('p');
    hint.className = 'ct-choice__hint';
    hint.textContent = '按数字键 ' + `1–${Math.min(options.length, 9)}` + ' 也可以选择';
    group.append(hint);

    choiceEl.append(group);
    document.addEventListener('keydown', onChoiceKeydown, true);
    scrollToBottom();
  }

  /** @param {KeyboardEvent} event */
  function onChoiceKeydown(event) {
    if (!pending || pending.kind !== 'choice') return;
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    const target = /** @type {HTMLElement | null} */ (event.target);
    if (target && /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)) return;
    const index = Number(event.key) - 1;
    if (!Number.isInteger(index) || index < 0 || index >= pending.choices.length) return;
    event.preventDefault();
    resolveChoice(index);
  }

  /** @param {number} index */
  function resolveChoice(index) {
    if (!pending || pending.kind !== 'choice') return;
    const { choices, resolve } = pending;
    pending = null;
    document.removeEventListener('keydown', onChoiceKeydown, true);
    clearWaitingUI();
    const label = choices[index] ?? '';
    logs.push({ type: 'choice', message: label, detail: { index } });
    try {
      opts.onLog?.({ type: 'choice', message: label, detail: { index } });
    } catch (error) {
      console.error('[player] onLog 回调出错：', error);
    }
    setStatus('running');
    notify();
    resolve(label);
  }

  /**
   * 等待用户输入一行文本。
   * @param {string} name
   * @returns {Promise<string>}
   */
  async function onInput(name) {
    syncFromInterpreter();
    setStatus('input');
    notify();
    await typewriter.idle();
    if (!state.running) throw new CancelledError();
    return new Promise((resolve, reject) => {
      pending = { kind: 'input', resolve, reject };
      renderInput(name);
    });
  }

  /** @param {string} name */
  function renderInput(name) {
    inputEl.hidden = false;
    inputLabel.textContent = name ? `请输入「${name}」` : '请输入';
    inputForm.dataset.name = name || '';
    inputField.value = '';
    inputField.setAttribute('aria-label', name ? `请输入 ${name}` : '请输入');
    window.setTimeout(() => inputField.focus(), 0);
    scrollToBottom();
  }

  inputForm.addEventListener('submit', (event) => {
    event.preventDefault();
    if (!pending || pending.kind !== 'input') return;
    const value = inputField.value;
    const { resolve } = pending;
    pending = null;
    clearWaitingUI();
    logs.push({ type: 'input', message: value, detail: { name: inputForm.dataset.name } });
    try {
      opts.onLog?.({ type: 'input', message: value, detail: { name: inputForm.dataset.name } });
    } catch (error) {
      console.error('[player] onLog 回调出错：', error);
    }
    setStatus('running');
    notify();
    resolve(value);
  });

  // 中文输入法按 Enter 确认候选词时不要误提交。
  inputField.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && /** @type {KeyboardEvent} */ (event).isComposing) {
      event.preventDefault();
    }
  });

  /* ------------------------------------------------------------ 解释器 / 循环 */

  function createInterpreter() {
    return new CattcaInterpreter({
      output: onOutput,
      log: onLog,
      choice: onChoice,
      input: onInput,
      delimiters: opts.delimiters,
    });
  }

  /**
   * 从头开始执行。
   * @returns {Promise<{ status: 'ended'|'error'|'cancelled', error?: unknown, steps?: number, duration?: number }>}
   */
  async function start() {
    if (state.running) cancel();

    runGeneration += 1;
    const generation = runGeneration;

    typewriter.reset();
    clearWaitingUI();
    noticeEl.hidden = true;
    noticeEl.innerHTML = '';
    endEl.hidden = true;
    endEl.innerHTML = '';
    state.error = null;
    state.pointer = 0;
    state.chapter = '';
    state.vars = {};

    interpreter = createInterpreter();
    interpreter.load(opts.source);
    state.total = interpreter.lines.length;
    state.running = true;
    setStatus('running');
    notify();

    const startedAt = performance.now();
    let steps = 0;
    outputChars = 0;

    try {
      while (
        generation === runGeneration &&
        interpreter.running &&
        interpreter.pointer < interpreter.lines.length
      ) {
        steps += 1;
        if (steps > opts.maxSteps) {
          throw new RunawayError(`执行步数超过 ${opts.maxSteps} 步，已自动停止`);
        }
        if (performance.now() - startedAt > opts.maxMs) {
          throw new RunawayError(`运行时间超过 ${Math.round(opts.maxMs / 1000)} 秒，已自动停止`);
        }

        const line = interpreter.lines[interpreter.pointer];
        await interpreter.execute(line);
        if (generation !== runGeneration) throw new CancelledError();
        interpreter.pointer += 1;
        syncFromInterpreter();
        notify();
      }

      if (generation !== runGeneration) throw new CancelledError();
      await typewriter.idle();
      if (generation !== runGeneration) throw new CancelledError();

      state.running = false;
      state.pointer = interpreter.pointer;
      syncFromInterpreter();
      setStatus('ended');
      renderEnding();
      notify();
      const result = {
        status: /** @type {const} */ ('ended'),
        steps,
        duration: performance.now() - startedAt,
      };
      opts.onEnd?.(result);
      return result;
    } catch (error) {
      if (generation !== runGeneration || error instanceof CancelledError) {
        return { status: 'cancelled' };
      }

      const isRunaway = error instanceof RunawayError;
      const message = error instanceof Error ? error.message : String(error);
      /** @type {{ kind: 'runtime'|'runaway', message: string, line: number, content: string }} */
      const info = {
        kind: isRunaway ? 'runaway' : 'runtime',
        message,
        line: (interpreter?.pointer ?? 0) + 1,
        content: interpreter?.lines?.[interpreter.pointer]?.content ?? '',
      };

      if (interpreter) {
        interpreter.error = error instanceof Error ? error : new Error(String(error));
        interpreter.running = false;
      }
      state.running = false;
      state.error = info;
      typewriter.skip();
      syncFromInterpreter();
      renderErrorNotice(info);
      setStatus('error');
      notify();
      logs.push({ type: 'error', message, detail: info });
      try {
        opts.onLog?.({ type: 'error', message, detail: info });
      } catch (logError) {
        console.error('[player] onLog 回调出错：', logError);
      }
      const result = {
        status: /** @type {const} */ ('error'),
        error: info,
        steps,
        duration: performance.now() - startedAt,
      };
      opts.onEnd?.(result);
      return result;
    }
  }

  /**
   * 取消当前运行（如果有）。
   */
  function cancel() {
    runGeneration += 1;
    if (pending) {
      const { reject } = pending;
      pending = null;
      reject(new CancelledError());
    }
    clearWaitingUI();
    // 把已经排队的内容显示完，避免取消后正文缺字。
    typewriter.skip();
    state.running = false;
    if (state.status !== 'ended' && state.status !== 'error') {
      setStatus('idle');
    }
    notify();
  }

  /**
   * 重来：取消当前运行，清空视图，从头开始。
   * @returns {Promise<{ status: 'ended'|'error'|'cancelled', error?: unknown }>}
   */
  async function restart() {
    cancel();
    resetView();
    return start();
  }

  /**
   * 载入新源码（不会自动开始）。
   * @param {string} source
   * @param {{ delimiters?: { open: string, close: string } }} [loadOptions]
   */
  function load(source, loadOptions = {}) {
    cancel();
    opts.source = String(source ?? '');
    if (loadOptions.delimiters) opts.delimiters = loadOptions.delimiters;
    interpreter = createInterpreter();
    interpreter.load(opts.source);
    syncFromInterpreter();
    state.vars = { ...interpreter.vars };
    resetView();
    notify();
  }

  /**
   * 清空视图与状态，保留源码。
   */
  function reset() {
    cancel();
    state.pointer = 0;
    state.chapter = '';
    state.vars = {};
    state.error = null;
    state.total = interpreter?.lines.length ?? 0;
    resetView();
    notify();
  }

  function destroy() {
    cancel();
    typewriter.reset();
    document.removeEventListener('keydown', onChoiceKeydown, true);
    root.remove();
  }

  /* ---------------------------------------------------------------- 对外 API */

  return {
    root,
    load,
    start,
    restart,
    cancel,
    reset,
    destroy,
    getSource: () => opts.source,
    getText: () => textEl.textContent ?? '',
    getState,
    getLogs: () => logs.map((entry) => ({ ...entry })),
    setTypewriter(enabled) {
      typewriter.setEnabled(enabled);
    },
    setSpeed(speed) {
      typewriter.setSpeed(speed);
    },
    skipTyping() {
      typewriter.skip();
    },
    /** 仅供页面内部使用：临时隐藏底部工具栏（例如嵌入预览时）。 */
    setFootVisible(visible) {
      hideFoot = !visible;
      footEl.hidden = hideFoot;
    },
  };
}

export { SPEEDS };
