/**
 * Cattca Playground · 引导教程页面逻辑
 *
 * 负责三件事：
 *   1. 渲染章节 / 目录 / 进度（数据来自 tutorial-data.js）；
 *   2. 懒创建可运行片段播放器（同一片段只创建一次，可重跑）；
 *   3. 练习题的编辑、检查、完成标记与 localStorage 持久化。
 *
 * 练习结果的判定完全交给 tutorial-checks.js（纯逻辑，Node 可测）。
 * 进度存 `cattca.tutorial.progress`，草稿存 sessionStorage。
 */

import { initSite, toast, store, escapeHtml } from './ui.js';
import { createPlayer } from './player.js';
import { CHAPTERS, TOTAL_CHAPTERS } from './tutorial-data.js';
import { validateExercise } from './tutorial-checks.js';

/** localStorage key：store 会自动加 `cattca.` 前缀 → `cattca.tutorial.progress`。 */
const PROGRESS_KEY = 'tutorial.progress';

/** 练习草稿（会话级，刷新页面还在，换标签页不串）。 */
const DRAFTS_KEY = 'cattca.tutorial.drafts';

/** @returns {HTMLElement} */
const contentEl = /** @type {HTMLElement} */ (document.querySelector('#tut-content'));
const tocEl = /** @type {HTMLElement} */ (document.querySelector('[data-toc]'));
const alldoneEl = /** @type {HTMLElement} */ (document.querySelector('#tut-alldone'));
const startBtn = /** @type {HTMLButtonElement} */ (document.querySelector('[data-start]'));

/** 页面状态。 */
const state = {
  /** 当前章节下标 */
  index: 0,
  /** @type {Record<string, boolean>} 已完成的章节 id */
  completed: Object.create(null),
  /** @type {Record<string, string>} 练习题草稿：exerciseId → 源码 */
  drafts: Object.create(null),
  /** @type {Map<string, ReturnType<typeof createPlayer>>} 片段 id → 播放器 */
  players: new Map(),
};

/* --------------------------------------------------------------------------
   小工具
   -------------------------------------------------------------------------- */

/**
 * 转义后把反引号包起来的内容变成 <code>。
 * @param {string} text
 * @returns {string}
 */
function inlineCode(text) {
  return escapeHtml(text).replace(/`([^`]+)`/g, '<code>$1</code>');
}

/**
 * 简易防抖（不额外依赖 ui.js 的实现，避免耦合）。
 * @param {() => void} fn
 * @param {number} [wait]
 * @returns {() => void}
 */
function debounce(fn, wait = 400) {
  /** @type {number | undefined} */
  let timer;
  return () => {
    window.clearTimeout(timer);
    timer = window.setTimeout(fn, wait);
  };
}

/** @returns {typeof CHAPTERS[number]} */
function currentChapter() {
  return CHAPTERS[state.index] ?? CHAPTERS[0];
}

/** @returns {number} 已完成的章节数 */
function completedCount() {
  return CHAPTERS.reduce((count, chapter) => count + (state.completed[chapter.id] ? 1 : 0), 0);
}

/**
 * @param {number} index
 * @returns {boolean}
 */
function isCompleteAt(index) {
  const chapter = CHAPTERS[index];
  return Boolean(chapter && state.completed[chapter.id]);
}

/** @returns {number} 第一个未完成章节的下标；全部完成时返回 -1 */
function nextIncompleteIndex() {
  return CHAPTERS.findIndex((chapter) => !state.completed[chapter.id]);
}

/** 是否开启「减少动态效果」。 */
function prefersReducedMotion() {
  return Boolean(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
}

/* --------------------------------------------------------------------------
   持久化：进度与草稿
   -------------------------------------------------------------------------- */

function loadProgress() {
  const saved = store.get(PROGRESS_KEY, null);
  const completed = saved && typeof saved === 'object' ? saved.completed : null;
  if (!completed || typeof completed !== 'object') return;
  for (const chapter of CHAPTERS) {
    if (completed[chapter.id] === true) state.completed[chapter.id] = true;
  }
}

function saveProgress() {
  store.set(PROGRESS_KEY, { completed: { ...state.completed } });
}

function loadDrafts() {
  try {
    const raw = window.sessionStorage.getItem(DRAFTS_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object') {
      for (const [key, value] of Object.entries(parsed)) {
        if (typeof value === 'string') state.drafts[key] = value;
      }
    }
  } catch {
    /* 隐私模式 / 存储被禁用时静默降级 */
  }
}

function saveDrafts() {
  try {
    window.sessionStorage.setItem(DRAFTS_KEY, JSON.stringify(state.drafts));
  } catch {
    /* 忽略 */
  }
}

const saveDraftsDebounced = debounce(saveDrafts, 350);

/* --------------------------------------------------------------------------
   进度面板 / 目录
   -------------------------------------------------------------------------- */

function renderHeroStats() {
  const totalMinutes = CHAPTERS.reduce((sum, chapter) => sum + (Number(chapter.minutes) || 0), 0);
  const totalChaptersEl = document.querySelector('[data-total-chapters]');
  const totalMinutesEl = document.querySelector('[data-total-minutes]');
  const totalExercisesEl = document.querySelector('[data-total-exercises]');
  if (totalChaptersEl) totalChaptersEl.textContent = String(TOTAL_CHAPTERS);
  if (totalMinutesEl) totalMinutesEl.textContent = String(totalMinutes);
  if (totalExercisesEl) totalExercisesEl.textContent = String(TOTAL_CHAPTERS);
}

function renderProgress() {
  const done = completedCount();
  const total = TOTAL_CHAPTERS;
  const percent = total === 0 ? 0 : Math.round((done / total) * 100);

  const countEl = document.querySelector('[data-progress-count]');
  const fillEl = /** @type {HTMLElement | null} */ (document.querySelector('[data-progress-fill]'));
  const barEl = document.querySelector('[data-progressbar]');
  const percentEl = document.querySelector('[data-progress-percent]');
  const hintEl = document.querySelector('[data-progress-hint]');

  if (countEl) countEl.textContent = `已完成 ${done} / ${total} 章`;
  if (fillEl) fillEl.style.width = `${percent}%`;
  if (percentEl) percentEl.textContent = `${percent}%`;
  if (barEl) {
    barEl.setAttribute('aria-valuenow', String(done));
    barEl.setAttribute('aria-valuemax', String(total));
    barEl.setAttribute('aria-valuetext', `已完成 ${done} / ${total} 章`);
  }
  if (hintEl) {
    if (done === 0) {
      hintEl.textContent = `从第一章开始，大约 ${CHAPTERS.reduce((sum, chapter) => sum + chapter.minutes, 0)} 分钟走完。`;
    } else if (done >= total) {
      hintEl.textContent = '八章全部完成——随时可以回看，也可以去工坊写自己的故事。';
    } else {
      hintEl.textContent = `还剩 ${total - done} 章，可以随时从上次的位置继续。`;
    }
  }

  if (startBtn) {
    if (done === 0) startBtn.textContent = '开始学习';
    else if (done >= total) startBtn.textContent = '回看第一章';
    else startBtn.textContent = '继续学习';
  }

  updateAlldone();
}

/** 渲染左侧目录（8 章 + 完成勾选 + 当前高亮）。 */
function renderToc() {
  const current = currentChapter();
  tocEl.innerHTML = CHAPTERS.map((chapter, index) => {
    const done = isCompleteAt(index);
    const classes = ['tut-toc__link'];
    if (done) classes.push('is-done');
    if (chapter.id === current.id) classes.push('is-current');
    return `<li>
      <a class="${classes.join(' ')}" href="#${chapter.id}" data-chapter="${chapter.id}"${
        chapter.id === current.id ? ' aria-current="step"' : ''
      }>
        <span class="tut-toc__num" aria-hidden="true">${chapter.number}</span>
        <span class="tut-toc__title">${escapeHtml(chapter.title)}</span>
        <span class="tut-toc__check" aria-hidden="true">✓</span>
      </a>
    </li>`;
  }).join('');
}

/* --------------------------------------------------------------------------
   章节渲染
   -------------------------------------------------------------------------- */

/**
 * @param {typeof CHAPTERS[number]} chapter
 * @returns {string}
 */
function snippetHtml(chapter) {
  return chapter.snippets
    .map(
      (snippet) => `<article class="tut-snippet" data-snippet-id="${escapeHtml(snippet.id)}">
        <div class="tut-snippet__head">
          <h3 class="tut-snippet__title">${escapeHtml(snippet.title)}</h3>
          <span class="chip chip--mono">可运行</span>
        </div>
        ${snippet.note ? `<p class="tut-snippet__note">${escapeHtml(snippet.note)}</p>` : ''}
        <pre class="code-block tut-snippet__code"><code>${escapeHtml(snippet.source)}</code></pre>
        <div class="tut-snippet__actions">
          <button class="btn btn--soft btn--sm" type="button" data-run-snippet>
            <span data-run-label>▶ 运行</span>
          </button>
          <span class="tut-snippet__hint" data-run-hint>在页面里直接跑这段代码</span>
        </div>
        <div class="tut-snippet__stage" data-snippet-stage hidden></div>
      </article>`
    )
    .join('');
}

/**
 * @param {typeof CHAPTERS[number]} chapter
 * @returns {string}
 */
function exerciseHtml(chapter) {
  const exercise = chapter.exercise;
  const done = isCompleteAt(state.index);
  const draft = Object.prototype.hasOwnProperty.call(state.drafts, exercise.id)
    ? state.drafts[exercise.id]
    : exercise.starter;

  return `<article class="tut-exercise${done ? ' is-complete' : ''}" data-exercise-id="${escapeHtml(exercise.id)}">
    <div class="tut-exercise__head">
      <span class="tut-exercise__badge">练习 ${chapter.number}</span>
      <h3 class="tut-exercise__title">动手写一写</h3>
      <span class="tut-exercise__status" data-exercise-status>${done ? '✓ 已通过' : ''}</span>
    </div>
    <p class="tut-exercise__prompt">${inlineCode(exercise.prompt)}</p>
    <label class="sr-only" for="editor-${escapeHtml(exercise.id)}">练习代码编辑器</label>
    <textarea class="tut-exercise__editor" id="editor-${escapeHtml(exercise.id)}" data-editor spellcheck="false" rows="8">${escapeHtml(
      draft
    )}</textarea>
    <details class="tut-exercise__hint">
      <summary>需要提示？</summary>
      <p>${inlineCode(exercise.hint)}</p>
    </details>
    <div class="tut-exercise__actions">
      <button class="btn btn--primary" type="button" data-check>检查答案</button>
      <button class="btn btn--ghost btn--sm" type="button" data-reset-code>恢复 starter</button>
      <span class="tut-exercise__shortcut">Ctrl / ⌘ + Enter 也可以检查</span>
    </div>
    <div class="tut-result" data-result hidden aria-live="polite"></div>
  </article>`;
}

/**
 * @param {typeof CHAPTERS[number]} chapter
 * @returns {string}
 */
function chapterNavHtml(chapter) {
  const prev =
    state.index > 0
      ? `<button class="btn btn--ghost" type="button" data-nav="prev">← 上一章</button>`
      : `<span class="tut-chapter__nav-placeholder" aria-hidden="true"></span>`;

  /** @type {string} */
  let next;
  if (state.index < TOTAL_CHAPTERS - 1) {
    const nextChapter = CHAPTERS[state.index + 1];
    const primary = isCompleteAt(state.index);
    next = `<button class="btn ${
      primary ? 'btn--primary' : 'btn--ghost'
    } tut-chapter__next" type="button" data-nav="next">下一章：${escapeHtml(nextChapter.title)} →</button>`;
  } else if (isCompleteAt(state.index)) {
    next = `<a class="btn btn--primary" href="#tut-alldone" data-goto-alldone>全部完成 →</a>`;
  } else {
    next = `<span class="chip">这是最后一章</span>`;
  }

  return `<div class="tut-chapter__nav-prev">${prev}</div><div class="tut-chapter__nav-next">${next}</div>`;
}

/** 把当前编辑器里的内容存进内存草稿（切章 / 重绘之前调用）。 */
function saveCurrentDraft() {
  const article = contentEl.querySelector('[data-exercise-id]');
  const editor = contentEl.querySelector('[data-editor]');
  if (!article || !editor) return;
  const id = article.getAttribute('data-exercise-id');
  if (!id) return;
  state.drafts[id] = /** @type {HTMLTextAreaElement} */ (editor).value;
  saveDrafts();
}

function renderChapter() {
  saveCurrentDraft();
  const chapter = currentChapter();

  contentEl.innerHTML = `<article class="tut-chapter" data-chapter-id="${chapter.id}">
    <header class="tut-chapter__head">
      <p class="eyebrow">第 ${chapter.number} 章 · 约 ${chapter.minutes} 分钟</p>
      <h2 class="tut-chapter__title">${escapeHtml(chapter.title)}</h2>
      <p class="tut-chapter__subtitle">${escapeHtml(chapter.subtitle)}</p>
    </header>
    <div class="tut-body">${chapter.body}</div>
    <div class="tut-snippets">${snippetHtml(chapter)}</div>
    ${exerciseHtml(chapter)}
    <div class="tut-takeaway">${inlineCode(chapter.takeaway)}</div>
    <nav class="tut-chapter__nav" aria-label="章节切换">${chapterNavHtml(chapter)}</nav>
  </article>`;

  wireChapter(chapter);
  renderToc();
  document.title = `${chapter.title} · 引导教程 · Cattca Playground`;
}

/* --------------------------------------------------------------------------
   章节内交互：片段运行 / 练习检查
   -------------------------------------------------------------------------- */

/**
 * 把练习结果渲染到结果区。
 * @param {HTMLElement | null} resultEl
 * @param {{ ok: boolean, message: string }} outcome
 */
function showResult(resultEl, outcome) {
  if (!resultEl) return;
  resultEl.hidden = false;
  resultEl.className = `tut-result ${outcome.ok ? 'is-ok' : 'is-fail'}`;
  resultEl.innerHTML = `<span class="tut-result__icon" aria-hidden="true">${
    outcome.ok ? '✓' : '✗'
  }</span><span class="tut-result__text">${inlineCode(outcome.message)}</span>`;
}

/**
 * 检查一道练习。
 * @param {typeof CHAPTERS[number]} chapter
 * @param {HTMLElement} article
 */
function checkExercise(chapter, article) {
  const exercise = chapter.exercise;
  const editor = /** @type {HTMLTextAreaElement | null} */ (article.querySelector('[data-editor]'));
  const resultEl = /** @type {HTMLElement | null} */ (article.querySelector('[data-result]'));
  const source = editor ? editor.value : '';

  // 检查前先保存，避免手快的用户丢内容
  state.drafts[exercise.id] = source;
  saveDrafts();

  const outcome = validateExercise(exercise, source);
  showResult(resultEl, outcome);

  if (!outcome.ok) {
    toast('还差一点，看看练习里的提示', { type: 'error' });
    return;
  }

  const firstTime = !isCompleteAt(state.index);
  state.completed[chapter.id] = true;
  saveProgress();

  article.classList.add('is-complete');
  const statusEl = article.querySelector('[data-exercise-status]');
  if (statusEl) statusEl.textContent = '✓ 已通过';

  // 通过后把「下一章」高亮成主按钮
  const nextBtn = /** @type {HTMLButtonElement | null} */ (contentEl.querySelector('[data-nav="next"]'));
  if (nextBtn) {
    nextBtn.classList.remove('btn--ghost');
    nextBtn.classList.add('btn--primary');
  }

  renderToc();
  renderProgress();

  if (firstTime) {
    toast(`第 ${chapter.number} 章完成 ✓`, { type: 'success' });
    if (completedCount() >= TOTAL_CHAPTERS) {
      window.setTimeout(() => {
        alldoneEl?.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth', block: 'start' });
      }, 450);
    }
  } else {
    toast('这一章已经完成过了，可以继续下一章', { type: 'success' });
  }
}

/**
 * 渲染练习卡片的事件绑定。
 * @param {typeof CHAPTERS[number]} chapter
 */
function wireExercise(chapter) {
  const article = /** @type {HTMLElement | null} */ (contentEl.querySelector('[data-exercise-id]'));
  if (!article) return;

  const exercise = chapter.exercise;
  const editor = /** @type {HTMLTextAreaElement | null} */ (article.querySelector('[data-editor]'));
  const checkBtn = article.querySelector('[data-check]');
  const resetBtn = article.querySelector('[data-reset-code]');

  if (editor) {
    editor.addEventListener('input', () => {
      state.drafts[exercise.id] = editor.value;
      saveDraftsDebounced();
    });

    editor.addEventListener('keydown', (event) => {
      // Tab → 插入两个空格（保持键盘可操作，不跳出编辑器）
      if (event.key === 'Tab' && !event.shiftKey) {
        event.preventDefault();
        const start = editor.selectionStart;
        const end = editor.selectionEnd;
        const value = editor.value;
        editor.value = `${value.slice(0, start)}  ${value.slice(end)}`;
        editor.selectionStart = start + 2;
        editor.selectionEnd = start + 2;
        state.drafts[exercise.id] = editor.value;
        saveDraftsDebounced();
        return;
      }
      // Ctrl / Cmd + Enter → 检查答案
      if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
        event.preventDefault();
        checkExercise(chapter, article);
      }
    });
  }

  if (checkBtn) checkBtn.addEventListener('click', () => checkExercise(chapter, article));

  if (resetBtn) {
    resetBtn.addEventListener('click', () => {
      if (!editor) return;
      editor.value = exercise.starter;
      state.drafts[exercise.id] = exercise.starter;
      saveDrafts();
      const resultEl = article.querySelector('[data-result]');
      if (resultEl) {
        resultEl.hidden = true;
        resultEl.innerHTML = '';
      }
      toast('已恢复本章的初始代码');
    });
  }
}

/**
 * 运行 / 重跑一个片段：首次点击时才创建 compact 播放器。
 * @param {typeof CHAPTERS[number]['snippets'][number]} snippet
 * @param {HTMLElement} article
 */
function runSnippet(snippet, article) {
  const stage = /** @type {HTMLElement | null} */ (article.querySelector('[data-snippet-stage]'));
  const label = article.querySelector('[data-run-label]');
  const hint = article.querySelector('[data-run-hint]');
  if (!stage) return;

  let player = state.players.get(snippet.id);
  if (!player) {
    player = createPlayer(stage, {
      source: snippet.source,
      compact: true,
      typewriter: true,
      speed: 'fast',
      showRestart: false,
      maxSteps: 2000,
      idleHint: '点击「重跑」再放一次',
    });
    state.players.set(snippet.id, player);
    if (label) label.textContent = '↻ 重跑';
    if (hint) hint.textContent = '播放器就在下面：选项点一下，输入按回车';
  } else if (player.root.parentElement !== stage) {
    // 章节重绘后把播放器迁回新的容器，输出保持原样
    stage.append(player.root);
  }

  stage.hidden = false;
  void player.restart();
  stage.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth', block: 'nearest' });
}

/**
 * 渲染片段卡片的事件绑定；已有播放器时恢复「重跑」状态。
 * @param {typeof CHAPTERS[number]} chapter
 */
function wireSnippets(chapter) {
  const articles = contentEl.querySelectorAll('[data-snippet-id]');
  for (const node of articles) {
    const article = /** @type {HTMLElement} */ (node);
    const id = article.getAttribute('data-snippet-id');
    const snippet = chapter.snippets.find((item) => item.id === id);
    if (!snippet) continue;

    const runBtn = article.querySelector('[data-run-snippet]');
    if (runBtn) runBtn.addEventListener('click', () => runSnippet(snippet, article));

    const existing = state.players.get(snippet.id);
    if (existing) {
      const label = article.querySelector('[data-run-label]');
      const hint = article.querySelector('[data-run-hint]');
      const stage = /** @type {HTMLElement | null} */ (article.querySelector('[data-snippet-stage]'));
      if (label) label.textContent = '↻ 重跑';
      if (hint) hint.textContent = '上一次的运行结果还在下面';
      if (stage) {
        stage.hidden = false;
        if (existing.root.parentElement !== stage) stage.append(existing.root);
      }
    }
  }
}

/**
 * 绑定当前章节里所有交互。
 * @param {typeof CHAPTERS[number]} chapter
 */
function wireChapter(chapter) {
  wireSnippets(chapter);
  wireExercise(chapter);

  const prevBtn = contentEl.querySelector('[data-nav="prev"]');
  if (prevBtn) prevBtn.addEventListener('click', () => goToChapter(state.index - 1));

  const nextBtn = contentEl.querySelector('[data-nav="next"]');
  if (nextBtn) nextBtn.addEventListener('click', () => goToChapter(state.index + 1));
}

/* --------------------------------------------------------------------------
   章节切换 / 进度 / 深链
   -------------------------------------------------------------------------- */

/** 深链：?chapter=ch-3 或 #ch-3。@returns {string} */
function readDeepLinkId() {
  const fromQuery = new URLSearchParams(window.location.search).get('chapter');
  if (fromQuery) return fromQuery;
  const fromHash = window.location.hash.replace(/^#/, '');
  return fromHash || '';
}

/**
 * @param {string} deepId
 * @returns {number}
 */
function resolveInitialIndex(deepId) {
  if (deepId) {
    const index = CHAPTERS.findIndex((chapter) => chapter.id === deepId);
    if (index !== -1) return index;
  }
  const next = nextIncompleteIndex();
  return next === -1 ? 0 : next;
}

/** 把当前章节写进 URL（replaceState，不产生历史记录）。@param {string} id */
function updateUrlForChapter(id) {
  try {
    const url = new URL(window.location.href);
    url.searchParams.set('chapter', id);
    url.hash = '';
    window.history.replaceState(null, '', url);
  } catch {
    /* file:// 或受限环境里忽略 */
  }
}

/**
 * 把学习区滚到视野里。
 * @param {boolean} [immediate] 为 true 时不做平滑滚动（深链首次进入用）
 */
function scrollToContent(immediate = false) {
  contentEl.scrollIntoView({
    behavior: immediate || prefersReducedMotion() ? 'auto' : 'smooth',
    block: 'start',
  });
}

/**
 * 切换到某一章。
 * @param {string} id
 * @param {{ scroll?: boolean, updateUrl?: boolean }} [options]
 */
function setChapter(id, options = {}) {
  const index = CHAPTERS.findIndex((chapter) => chapter.id === id);
  if (index === -1) return;

  const changed = index !== state.index;
  if (changed) {
    // 离开当前章节前收尾：停止还在打字 / 等待选择的播放器（输出保留，回来可重跑）
    for (const player of state.players.values()) player.cancel();
    state.index = index;
    renderChapter();
  }
  renderProgress();
  if (options.updateUrl !== false) updateUrlForChapter(currentChapter().id);
  if (options.scroll !== false) scrollToContent();
}

/**
 * 按相对位置切章（上一章 / 下一章）。
 * @param {number} index
 */
function goToChapter(index) {
  if (index < 0 || index >= TOTAL_CHAPTERS) return;
  setChapter(CHAPTERS[index].id);
}

/** 首页按钮：开始 / 继续学习。 */
function startLearning() {
  const done = completedCount();
  const target = done >= TOTAL_CHAPTERS ? 0 : Math.max(0, nextIncompleteIndex());
  setChapter(CHAPTERS[target].id);
}

/** 重置进度（等待用户确认；不清空练习草稿）。 */
function resetProgress() {
  if (completedCount() === 0) {
    toast('还没有完成任何章节，进度是干净的');
    return;
  }
  const confirmed =
    typeof window.confirm === 'function'
      ? window.confirm('确定要清空教程进度吗？已完成的章节会变回未完成，练习草稿会保留。')
      : true;
  if (!confirmed) return;

  state.completed = Object.create(null);
  store.remove(PROGRESS_KEY);
  renderChapter();
  renderProgress();
  toast('教程进度已重置', { type: 'info' });
}

/** 全部完成时显示状态卡（章节回看入口）。 */
function updateAlldone() {
  const allDone = completedCount() >= TOTAL_CHAPTERS;
  if (alldoneEl) alldoneEl.hidden = !allDone;
  const chipsEl = document.querySelector('[data-alldone-chapters]');
  if (!chipsEl || !allDone || chipsEl.childElementCount > 0) return;
  chipsEl.innerHTML = CHAPTERS.map(
    (chapter) =>
      `<a class="chip chip--accent tut-alldone__chip" href="#${chapter.id}" data-chapter="${chapter.id}">第 ${chapter.number} 章 · ${escapeHtml(
        chapter.title
      )}</a>`
  ).join('');
}

/* --------------------------------------------------------------------------
   全局事件
   -------------------------------------------------------------------------- */

/** @param {MouseEvent} event */
function onDocumentClick(event) {
  const target = event.target instanceof Element ? event.target : null;
  if (!target) return;
  const link = target.closest('[data-chapter]');
  if (!link) return;
  const id = link.getAttribute('data-chapter');
  if (!id || !CHAPTERS.some((chapter) => chapter.id === id)) return;
  event.preventDefault();
  setChapter(id);
}

function onHashChange() {
  const id = window.location.hash.replace(/^#/, '');
  if (!id || !CHAPTERS.some((chapter) => chapter.id === id)) return;
  setChapter(id);
}

/* --------------------------------------------------------------------------
   启动
   -------------------------------------------------------------------------- */

function init() {
  initSite();
  loadProgress();
  loadDrafts();
  renderHeroStats();

  const deepId = readDeepLinkId();
  state.index = resolveInitialIndex(deepId);
  renderChapter();
  renderProgress();

  if (startBtn) startBtn.addEventListener('click', startLearning);
  document.querySelectorAll('[data-reset]').forEach((button) => {
    button.addEventListener('click', resetProgress);
  });
  document.addEventListener('click', onDocumentClick);
  window.addEventListener('hashchange', onHashChange);
  window.addEventListener('pagehide', () => {
    saveCurrentDraft();
    saveDrafts();
  });

  updateUrlForChapter(currentChapter().id);

  // 通过深链进入时，把学习区直接滚到视野里（不做平滑动画，避免首屏晃一下）
  if (deepId && CHAPTERS.some((chapter) => chapter.id === deepId)) {
    window.requestAnimationFrame(() => scrollToContent(true));
  }
}

init();
