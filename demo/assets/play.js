/**
 * Cattca Playground · 剧本工坊
 *
 * 一个「左编辑器 + 右阅读器」的互动小说工作台：
 *   - 编辑器：行号、手写语法高亮、当前执行行 / 出错行定位、Tab 缩进、
 *     Ctrl/⌘ + Enter 运行、草稿自动保存（localStorage `cattca.play.draft`）。
 *   - 阅读器：复用 `createPlayer()`（demo/assets/player.js），支持运行 / 停止 /
 *     重来、速度与打字机开关；下方检查器展示变量、日志、命令帮助与嵌入代码。
 *   - 分享：`#s=<base64>` 链接；导入 / 导出 `.cattca` 文件。
 *   - URL 参数：`?story=`、`?speed=`、`?autorun=1`（`?theme=` 由 theme-boot.js 处理）。
 *
 * 说明：演示页面只导入仓库里的 ES module，不依赖任何第三方库。
 * 语法高亮是自己扫的 tokenizer，不引入 highlight.js；表达式求值回退
 * 使用 `new Function`（见 docs/syntax.md），因此页面会提示只运行可信剧本。
 */

import {
  initSite,
  toast,
  copyText,
  downloadText,
  pickFile,
  readTextFile,
  encodeShare,
  decodeShare,
  store,
  debounce,
  getQuery,
  escapeHtml,
  formatDuration,
} from './ui.js';
import { createPlayer } from './player.js';
import { CATALOG, getStory, loadStorySource } from './stories.js';
import { parseScript, version } from '../../src/index.js';

/* --------------------------------------------------------------------------
   常量
   -------------------------------------------------------------------------- */

/** 草稿存储 key（实际写入 localStorage 时为 `cattca.play.draft`）。 */
const DRAFT_KEY = 'play.draft';
/** 设置存储 key（`cattca.play.settings`）。 */
const SETTINGS_KEY = 'play.settings';

const SPEED_VALUES = ['slow', 'normal', 'fast', 'instant'];
const DEFAULT_SPEED = 'normal';

/** 下拉框里代表「我的剧本 / 草稿」的特殊值，不会和示例 id 冲突。 */
const STORY_MINE = 'my';

/** 两种可切换的定界符预设。 */
const DELIMITER_PRESETS = Object.freeze({
  slash: Object.freeze({ open: '</', close: '/>' }),
  brace: Object.freeze({ open: '{{', close: '}}' }),
});

const STATUS_LABELS = Object.freeze({
  idle: '待运行',
  running: '阅读中',
  choice: '等待选择',
  input: '等待输入',
  ended: '已结束',
  error: '出错了',
});

const LOG_TYPE_LABELS = Object.freeze({
  log: '日志',
  choice: '选择',
  input: '输入',
  error: '错误',
  run: '运行',
});

/** 日志面板最多保留的条目数。 */
const MAX_LOG_ENTRIES = 400;

/* --------------------------------------------------------------------------
   DOM
   -------------------------------------------------------------------------- */

const $ = (/** @type {string} */ id) => document.getElementById(id);

const els = {
  shell: $('play-shell'),
  subtitle: $('play-subtitle'),

  // 编辑器
  editorPanel: $('editor-panel'),
  storySelect: $('story-select'),
  btnImport: $('btn-import'),
  btnDownload: $('btn-download'),
  btnShare: $('btn-share'),
  btnNew: $('btn-new'),
  editor: $('editor'),
  gutter: $('editor-gutter'),
  editorHighlight: $('editor-highlight'),
  editorSource: $('editor-source'),
  editorPosition: $('editor-position'),
  editorPointer: $('editor-pointer'),
  editorLock: $('editor-lock'),

  // 阅读器
  readerPanel: $('reader-panel'),
  readerTitle: $('reader-title'),
  readerChapter: $('reader-chapter'),
  btnRun: $('btn-run'),
  btnRestart: $('btn-restart'),
  speedSelect: $('speed-select'),
  typewriterToggle: $('typewriter-toggle'),
  btnSettings: $('btn-settings'),
  playerMount: $('player-mount'),
  inspectorBody: $('inspector-body'),
  varsList: $('vars-list'),
  logBadge: $('log-badge'),
  logsList: $('logs-list'),
  logsCount: $('logs-count'),
  logsEmpty: $('logs-empty'),
  btnClearLogs: $('btn-clear-logs'),
  btnCopyEmbed: $('btn-copy-embed'),
  embedSnippet: $('embed-snippet'),

  // 视图切换（移动端）
  viewButtons: Array.from(document.querySelectorAll('[data-view-btn]')),
  viewTabEditor: $('view-tab-editor'),
  viewTabReader: $('view-tab-reader'),

  // 状态栏
  statusbar: $('statusbar'),
  statusText: $('status-text'),
  statusPointer: $('status-pointer'),
  statusChapter: $('status-chapter'),
  statusVars: $('status-vars'),
  statusChars: $('status-chars'),
  statusDuration: $('status-duration'),
  statusVersion: $('status-version'),

  // 设置
  settingsDialog: $('settings-dialog'),
  btnSettingsClose: $('btn-settings-close'),
  btnSettingsDone: $('btn-settings-done'),
  settingTypewriter: $('setting-typewriter'),
  settingSpeed: $('setting-speed'),
  settingDelimiters: $('setting-delimiters'),

  // tabs
  inspectorTabs: document.querySelector('.inspector__tabs'),
  tabButtons: Array.from(document.querySelectorAll('.inspector__tabs [role="tab"]')),
  tabPanels: Array.from(document.querySelectorAll('.inspector__panel')),
};

/* --------------------------------------------------------------------------
   运行时状态
   -------------------------------------------------------------------------- */

/** 播放器实例（createPlayer 返回）。 @type {ReturnType<typeof createPlayer> | null} */
let player = null;
/** 当前设置（持久化到 localStorage）。 */
const settings = {
  typewriter: true,
  speed: DEFAULT_SPEED,
  delimiters: { ...DELIMITER_PRESETS.slash },
};
/** 当前生效的定界符。 */
let delimiters = { ...DELIMITER_PRESETS.slash };

/** 最近一次载入到编辑器的内容（用于判断「有未载入修改」）。 */
let loadedSource = '';
/** 当前剧本 id：示例 id 或 STORY_MINE。 */
let loadedStoryId = STORY_MINE;
/** 会话内「我的剧本」内容，切到示例再切回来时用它恢复。 */
let mineSource = '';

/** 解析行 → 源码行号映射（1 起），失败时为空数组。 */
let lineMap = [];
/** 当前执行行（源码行号，0 表示无）。 */
let currentLine = 0;
/** 出错行（源码行号，0 表示无）。 */
let errorLine = 0;
/** 光标所在行（编辑器底栏显示）。 */
let cursorLine = 1;

/** 状态栏里最近一次运行耗时（毫秒）。 */
let lastDuration = null;

/** 运行状态。 */
let isRunning = false;
let runSeq = 0;
let activeRunSeq = 0;
let runCounter = 0;
let lastErrorKey = '';

/** 编辑器高亮 / 行号节点缓存。 @type {HTMLElement[]} */
let gutterEls = [];
/** @type {HTMLElement[]} */
let lineEls = [];
let markedCurrent = 0;
let markedError = 0;
let gutterInner = null;

/** 变量行缓存。 @type {Map<string, { row: HTMLElement, valueEl: HTMLElement, typeEl: HTMLElement, value: string, type: string }>} */
const varsCache = new Map();

/** 日志面板状态。 */
let logs = [];
let logNodes = [];
let errorCount = 0;
let logsStick = true;
/** @type {'vars'|'logs'|'help'|'embed'} */
let activeTab = 'vars';

/** 当前移动端视图。 @type {'editor'|'reader'} */
let view = 'editor';

/* --------------------------------------------------------------------------
   小工具
   -------------------------------------------------------------------------- */

/** @param {string} value */
function isSpeed(value) {
  return SPEED_VALUES.includes(value);
}

/** @param {unknown} value @returns {{ open: string, close: string } | null} */
function normalizeDelimiters(value) {
  if (!value || typeof value !== 'object') return null;
  const record = /** @type {{ open?: unknown, close?: unknown }} */ (value);
  const open = typeof record.open === 'string' ? record.open : '';
  const close = typeof record.close === 'string' ? record.close : '';
  if (!open || !close) return null;
  return { open, close };
}

/** @param {{ open: string, close: string }} value */
function sameDelimiters(value) {
  return value.open === delimiters.open && value.close === delimiters.close;
}

/** @param {{ open: string, close: string }} value @returns {string} */
function delimiterPresetKey(value) {
  for (const [key, preset] of Object.entries(DELIMITER_PRESETS)) {
    if (preset.open === value.open && preset.close === value.close) return key;
  }
  return '';
}

/** @returns {HTMLElement} */
function makeElement(tagName, className, text) {
  const node = document.createElement(tagName);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

/** 是否窄屏（<960px，单栏模式）。 */
function isMobileLayout() {
  return window.matchMedia('(max-width: 960px)').matches;
}

/* --------------------------------------------------------------------------
   设置与草稿
   -------------------------------------------------------------------------- */

/** @returns {{ typewriter: boolean, speed: string, delimiters: { open: string, close: string } }} */
function readSettings() {
  const raw = store.get(/** @type {string} */ (SETTINGS_KEY), null) || {};
  const record = /** @type {{ typewriter?: unknown, speed?: unknown, delimiters?: unknown }} */ (raw);
  return {
    typewriter: record.typewriter !== false,
    speed: typeof record.speed === 'string' && isSpeed(record.speed) ? record.speed : DEFAULT_SPEED,
    delimiters:
      normalizeDelimiters(record.delimiters) ?? {
        ...DELIMITER_PRESETS.slash,
      },
  };
}

function saveSettings() {
  store.set(SETTINGS_KEY, {
    typewriter: settings.typewriter,
    speed: settings.speed,
    delimiters: { ...settings.delimiters },
  });
}

/** @returns {{ source: string, storyId: string, delimiters: { open: string, close: string } } | null} */
function readDraft() {
  const raw = store.get(/** @type {string} */ (DRAFT_KEY), null);
  if (!raw || typeof raw !== 'object') return null;
  const record = /** @type {{ source?: unknown, storyId?: unknown, delimiters?: unknown }} */ (raw);
  if (typeof record.source !== 'string' || record.source.trim() === '') return null;
  const storyId =
    record.storyId === STORY_MINE || (typeof record.storyId === 'string' && getStory(record.storyId))
      ? /** @type {string} */ (record.storyId)
      : STORY_MINE;
  return {
    source: record.source,
    storyId,
    delimiters: normalizeDelimiters(record.delimiters) ?? { ...settings.delimiters },
  };
}

function persistDraftNow() {
  const source = els.editorSource.value;
  if (loadedStoryId === STORY_MINE) mineSource = source;
  store.set(DRAFT_KEY, {
    source,
    storyId: loadedStoryId,
    delimiters: { ...delimiters },
  });
}

const scheduleDraftSave = debounce(persistDraftNow, 500);

/* --------------------------------------------------------------------------
   初始内容
   -------------------------------------------------------------------------- */

/**
 * 初始化内容优先级：`#s=` 分享源码 > `?story=` > 本地草稿 > 默认 tour。
 * @returns {Promise<{ source: string, storyId: string, delimiters: { open: string, close: string } }>}
 */
async function resolveInitialContent() {
  const hash = window.location.hash;
  if (hash.startsWith('#s=')) {
    try {
      const source = decodeShare(hash.slice(3));
      return { source, storyId: STORY_MINE, delimiters: { ...settings.delimiters } };
    } catch (error) {
      console.warn('[play] 分享链接解码失败，改用本地草稿。', error);
      toast('分享链接看起来不完整，已改用本地草稿。', { type: 'error' });
    }
  }

  const queryStory = getQuery('story');
  if (queryStory) {
    if (getStory(queryStory)) {
      try {
        const source = await loadStorySource(queryStory);
        return { source, storyId: queryStory, delimiters: { ...settings.delimiters } };
      } catch (error) {
        console.error('[play] 示例剧本加载失败：', error);
        toast(`示例「${queryStory}」加载失败，已回退到本地草稿。`, { type: 'error' });
      }
    } else {
      toast(`未知示例：${queryStory}`, { type: 'error' });
    }
  }

  const draft = readDraft();
  if (draft) return draft;

  try {
    const source = await loadStorySource('tour');
    return { source, storyId: 'tour', delimiters: { ...settings.delimiters } };
  } catch (error) {
    console.error('[play] 默认示例加载失败：', error);
    toast('默认示例加载失败，已打开空白模板。', { type: 'error' });
    return {
      source: makeTemplate(settings.delimiters),
      storyId: STORY_MINE,
      delimiters: { ...settings.delimiters },
    };
  }
}

/**
 * 生成「新建剧本」模板（跟随当前定界符）。
 * @param {{ open: string, close: string }} pair
 * @returns {string}
 */
function makeTemplate(pair) {
  const { open, close } = pair;
  const cmd = (/** @type {string} */ body) => `${open}${body}${close}`;
  return [
    '（这是你的剧本。下面是最小可运行的骨架，直接改就行。）',
    '',
    cmd('let 名字; input text 名字;'),
    `你好，${cmd('apply 名字;')}。`,
    '',
    cmd('let 热情 = 3; let 选择; label 开始;'),
    `此刻的热情值是 ${cmd('apply 热情;')}。`,
    `${open}input case 选择:`,
    "  '继续写' -> goto 继续:",
    "  '去休息' -> goto 休息;",
    close,
    cmd('label 继续; set 热情 = 热情 + 1;'),
    cmd('if 热情 > 5 -> goto 结束;'),
    cmd('goto 开始;'),
    cmd('label 休息;'),
    '脚本也需要散散步。',
    cmd('exit;'),
    cmd('label 结束;'),
    '你写出了一个会循环的剧本。',
    cmd('exit;'),
  ].join('\n');
}

/* --------------------------------------------------------------------------
   剧本切换 / 文件操作 / 分享
   -------------------------------------------------------------------------- */

/** 当前剧本标题。 @returns {string} */
function currentStoryTitle() {
  const story = getStory(loadedStoryId);
  return story ? story.title : '我的剧本';
}

/** 更新阅读器标题等与「当前剧本」相关的静态文案。 */
function updateStoryChrome() {
  const title = currentStoryTitle();
  els.readerTitle.textContent = title;
  els.readerTitle.title = loadedStoryId === STORY_MINE ? '我的剧本' : `示例剧本：${title}`;
  if (els.subtitle) {
    els.subtitle.textContent =
      loadedStoryId === STORY_MINE
        ? '左边写，右边读。改完点运行，变量和日志都在手边。'
        : `正在编辑示例《${title}》。改完点运行，草稿会自动保存。`;
  }
}

/**
 * 切换前确认：编辑器内容与最近载入的内容不一致时询问用户。
 * @param {string} action 动作名（用于提示文案）
 * @returns {boolean}
 */
function confirmReplace(action) {
  if (isRunning) {
    toast('运行中不能切换剧本，请先停止。', { type: 'info' });
    return false;
  }
  if (els.editorSource.value === loadedSource) return true;
  return window.confirm(
    `当前编辑内容与已载入的《${currentStoryTitle()}》不同。${action}会替换编辑器里的内容，继续吗？`
  );
}

/**
 * 把一份源码载入编辑器并同步给播放器。
 * @param {{ source: string, storyId: string, delimiters?: { open: string, close: string } }} payload
 */
function applySource(payload) {
  const source = String(payload.source ?? '');
  const nextDelimiters = normalizeDelimiters(payload.delimiters);
  if (nextDelimiters && !sameDelimiters(nextDelimiters)) {
    delimiters = nextDelimiters;
    settings.delimiters = { ...nextDelimiters };
    saveSettings();
  }

  loadedSource = source;
  loadedStoryId =
    payload.storyId === STORY_MINE || getStory(payload.storyId) ? payload.storyId : STORY_MINE;
  if (loadedStoryId === STORY_MINE) mineSource = source;

  els.editorSource.value = source;
  els.storySelect.value = loadedStoryId;
  currentLine = 0;
  errorLine = 0;
  cursorLine = 1;
  updateStoryChrome();
  updateEditorStats();
  renderEditorNow();
  if (player) player.load(source, { delimiters: { ...delimiters } });
  syncSettingsUi();
  persistDraftNow();
}

/** 选择下拉框变化。 */
async function onStorySelectChange() {
  const next = els.storySelect.value;
  if (next === loadedStoryId) return;

  const nextStory = getStory(next);
  const action = next === STORY_MINE ? '切换到「我的剧本」' : `加载示例《${nextStory?.title ?? next}》`;
  if (!confirmReplace(action)) {
    els.storySelect.value = loadedStoryId;
    return;
  }

  if (next === STORY_MINE) {
    applySource({ source: mineSource || makeTemplate(delimiters), storyId: STORY_MINE });
    toast(mineSource ? '已切换到你的剧本。' : '已新建一页剧本模板。', { type: 'success' });
    return;
  }

  try {
    const source = await loadStorySource(next);
    applySource({ source, storyId: next });
    toast(`已加载示例《${getStory(next)?.title ?? next}》。`, { type: 'success' });
  } catch (error) {
    console.error('[play] 示例剧本加载失败：', error);
    toast('示例加载失败，已保留当前编辑器内容。', { type: 'error' });
    els.storySelect.value = loadedStoryId;
  }
}

/** 新建（清空为模板）。 */
function newScript() {
  if (!confirmReplace('新建剧本')) return;
  const template = makeTemplate(delimiters);
  mineSource = template;
  applySource({ source: template, storyId: STORY_MINE });
  toast('已新建一页剧本模板。', { type: 'success' });
  els.editorSource.focus();
}

/** 导入文件。 */
async function importScript() {
  if (isRunning) {
    toast('运行中不能导入，请先停止。', { type: 'info' });
    return;
  }
  if (!confirmReplace('导入文件')) return;
  try {
    const file = await pickFile('.cattca,.txt');
    if (!file) return;
    const text = await readTextFile(file);
    mineSource = text;
    applySource({ source: text, storyId: STORY_MINE });
    toast(`已导入 ${file.name}。`, { type: 'success' });
  } catch (error) {
    console.error('[play] 读取文件失败：', error);
    toast('读取文件失败，已保留当前内容。', { type: 'error' });
  }
}

/** 下载当前剧本。 */
function downloadCurrent() {
  const base = (getStory(loadedStoryId)?.title || 'my-story').replace(/[\\/:*?"<>|]+/g, '-');
  downloadText(`${base}.cattca`, els.editorSource.value);
  toast(`已下载 ${base}.cattca。`, { type: 'success' });
}

/** 生成分享链接并复制。 */
async function shareCurrent() {
  try {
    const source = els.editorSource.value;
    const url = `${window.location.origin}${window.location.pathname}#s=${encodeShare(source)}`;
    window.history.replaceState(null, '', url);
    const copied = await copyText(url);
    toast(
      copied ? '分享链接已复制，打开就能还原这份剧本。' : '分享链接已生成，可直接复制地址栏里的链接。',
      { type: copied ? 'success' : 'info', duration: 3200 }
    );
  } catch (error) {
    console.error('[play] 生成分享链接失败：', error);
    toast('生成分享链接失败。', { type: 'error' });
  }
}

/* --------------------------------------------------------------------------
   语法高亮（手写 tokenizer，先转义再包 span）
   -------------------------------------------------------------------------- */

const COMMAND_KEYWORDS = ['input', 'label', 'apply', 'goto', 'exit', 'let', 'set', 'log', 'if'];
const ID_CONTINUE_RE = /[\p{ID_Continue}$\u200c\u200d]/u;

/** @param {string | undefined} ch */
function isWordChar(ch) {
  return typeof ch === 'string' && ch !== '' && ID_CONTINUE_RE.test(ch);
}

/** @param {string} ch */
function isDigit(ch) {
  return ch >= '0' && ch <= '9';
}

/**
 * 从 start 处的引号开始扫描字符串 token（含引号本身），返回结束位置。
 * @param {string} text
 * @param {number} start
 * @param {number} end
 * @returns {number}
 */
function scanStringToken(text, start, end) {
  const quote = text[start];
  let i = start + 1;
  while (i < end) {
    const ch = text[i];
    if (ch === '\\') {
      i += 2;
      continue;
    }
    i += 1;
    if (ch === quote) break;
  }
  return Math.min(i, end);
}

/**
 * 判断 index 处是否是命令关键字（要求左右都是词边界）。
 * @param {string} text
 * @param {number} index
 * @param {number} end
 * @returns {string | null}
 */
function matchKeywordAt(text, index, end) {
  if (isWordChar(text[index - 1])) return null;
  for (const keyword of COMMAND_KEYWORDS) {
    const after = index + keyword.length;
    if (after > end || !text.startsWith(keyword, index)) continue;
    if (isWordChar(text[after])) continue;
    return keyword;
  }
  return null;
}

/**
 * index 处是否是一个新 token 的起点（供普通段扫描使用）。
 * @param {string} text
 * @param {number} index
 * @param {number} end
 */
function isTokenStart(text, index, end) {
  const ch = text[index];
  if (ch === '"' || ch === "'") return true;
  if (ch === '-' && text[index + 1] === '>') return true;
  if (isDigit(ch) && !isWordChar(text[index - 1])) {
    let j = index + 1;
    while (j < end && /[0-9.]/.test(text[j])) j += 1;
    return true;
  }
  return matchKeywordAt(text, index, end) !== null;
}

/**
 * 把一个命令块拆成带 class 的 token。
 * @param {string} block 含定界符的完整命令块
 * @param {{ text: string, cls: string }[]} tokens
 */
function tokenizeCommandBlock(block, tokens) {
  const { open, close } = delimiters;
  const openLen = open.length;
  const closeLen = close.length;
  const innerEnd = close && block.endsWith(close) ? block.length - closeLen : block.length;

  if (openLen) tokens.push({ text: block.slice(0, openLen), cls: 'tok-cmd' });

  let i = openLen;
  while (i < innerEnd) {
    const ch = block[i];

    if (ch === '"' || ch === "'") {
      const end = scanStringToken(block, i, innerEnd);
      tokens.push({ text: block.slice(i, end), cls: 'tok-str' });
      i = end;
      continue;
    }

    if (ch === '-' && block[i + 1] === '>') {
      tokens.push({ text: '->', cls: 'tok-arrow' });
      i += 2;
      continue;
    }

    if (isDigit(ch) && !isWordChar(block[i - 1])) {
      let j = i + 1;
      while (j < innerEnd && /[0-9.]/.test(block[j])) j += 1;
      tokens.push({ text: block.slice(i, j), cls: 'tok-num' });
      i = j;
      continue;
    }

    const keyword = matchKeywordAt(block, i, innerEnd);
    if (keyword) {
      tokens.push({ text: keyword, cls: 'tok-key' });
      i += keyword.length;
      continue;
    }

    let j = i + 1;
    while (j < innerEnd && !isTokenStart(block, j, innerEnd)) j += 1;
    tokens.push({ text: block.slice(i, j), cls: 'tok-cmd' });
    i = j;
  }

  if (i < block.length) tokens.push({ text: block.slice(i), cls: 'tok-cmd' });
}

/**
 * 把源码拆成 token 列表；命令块整体标记为 `tok-cmd`。
 * @param {string} source
 * @returns {{ text: string, cls: string }[]}
 */
function tokenizeSource(source) {
  /** @type {{ text: string, cls: string }[]} */
  const tokens = [];
  if (!source) return tokens;
  const { open, close } = delimiters;
  let i = 0;
  let textStart = 0;

  while (i < source.length) {
    if (open && source.startsWith(open, i)) {
      if (i > textStart) tokens.push({ text: source.slice(textStart, i), cls: '' });
      const closeIndex = close ? source.indexOf(close, i + open.length) : -1;
      const blockEnd = closeIndex === -1 ? source.length : closeIndex + close.length;
      tokenizeCommandBlock(source.slice(i, blockEnd), tokens);
      i = blockEnd;
      textStart = blockEnd;
    } else {
      i += 1;
    }
  }

  if (textStart < source.length) tokens.push({ text: source.slice(textStart), cls: '' });
  return tokens;
}

/* --------------------------------------------------------------------------
   编辑器渲染
   -------------------------------------------------------------------------- */

/** @param {string} source */
function countLines(source) {
  let count = 1;
  for (let i = 0; i < source.length; i += 1) {
    if (source.charCodeAt(i) === 10) count += 1;
  }
  return count;
}

/** 渲染行号 gutter。 @param {number} lineCount */
function renderGutter(lineCount) {
  if (!gutterInner) return;
  const fragment = document.createDocumentFragment();
  for (let line = 1; line <= lineCount; line += 1) {
    const item = document.createElement('div');
    item.className = 'editor__line editor__gutter-line';
    item.dataset.line = String(line);
    item.textContent = String(line);
    fragment.append(item);
  }
  gutterInner.replaceChildren(fragment);
  gutterEls = Array.from(gutterInner.children);
  const digits = String(lineCount).length;
  els.gutter.style.width = `calc(${Math.max(2, digits)}ch + 1.55rem)`;
}

/** 渲染语法高亮层。 */
function renderHighlight() {
  const source = els.editorSource.value;
  const tokens = tokenizeSource(source);

  /** @type {{ text: string, cls: string }[][]} */
  const rows = [[]];
  for (const token of tokens) {
    const segments = token.text.split('\n');
    for (let i = 0; i < segments.length; i += 1) {
      if (segments[i]) rows[rows.length - 1].push({ text: segments[i], cls: token.cls });
      if (i < segments.length - 1) rows.push([]);
    }
  }

  let html = '';
  for (let i = 0; i < rows.length; i += 1) {
    let inner = '';
    for (const part of rows[i]) {
      const escaped = escapeHtml(part.text);
      inner += part.cls ? `<span class="${part.cls}">${escaped}</span>` : escaped;
    }
    html += `<div class="editor__line" data-line="${i + 1}">${inner}</div>`;
  }
  els.editorHighlight.innerHTML = html;
  lineEls = Array.from(els.editorHighlight.children);
  markedCurrent = 0;
  markedError = 0;
}

/**
 * 构建「解析行下标 → 源码行号（1 起）」的映射。
 * 用 parseScript 的结果在源码里顺序找内容；找不到的行沿用上一行的位置。
 * @param {string} source
 * @param {{ content: string }[]} lines
 * @returns {number[]}
 */
function buildLineMap(source, lines) {
  if (!source || lines.length === 0) return [];
  /** @type {number[]} */
  const lineStarts = [0];
  for (let i = 0; i < source.length; i += 1) {
    if (source.charCodeAt(i) === 10) lineStarts.push(i + 1);
  }

  /** @type {number[]} */
  const map = [];
  let cursor = 0;
  let lastLine = 1;

  for (const line of lines) {
    const content = line.content;
    let at = -1;
    if (content) {
      at = source.indexOf(content, cursor);
      if (at === -1) at = source.indexOf(content);
    }
    if (at === -1) {
      map.push(lastLine);
      continue;
    }
    cursor = at + 1;
    let low = 0;
    let high = lineStarts.length - 1;
    let lineNumber = 1;
    while (low <= high) {
      const mid = (low + high) >> 1;
      if (lineStarts[mid] <= at) {
        lineNumber = mid + 1;
        low = mid + 1;
      } else {
        high = mid - 1;
      }
    }
    map.push(lineNumber);
    lastLine = lineNumber;
  }
  return map;
}

/** 重建行号映射；解析失败时静默降级（不显示执行行高亮）。 */
function rebuildLineMap() {
  const source = els.editorSource.value;
  if (!source) {
    lineMap = [];
    return;
  }
  try {
    const parsed = parseScript(source, delimiters);
    lineMap = buildLineMap(source, parsed.lines);
  } catch (error) {
    console.warn('[play] 行号映射构建失败，已降级。', error);
    lineMap = [];
  }
}

/** 应用 / 清除某一行的高亮标记。 @param {number} lineNo @param {'current'|'error'} kind @param {boolean} on */
function applyLineMark(lineNo, kind, on) {
  if (!lineNo) return;
  const attr = kind === 'current' ? 'data-current' : 'data-error';
  const gutterLine = gutterEls[lineNo - 1];
  const sourceLine = lineEls[lineNo - 1];
  for (const node of [gutterLine, sourceLine]) {
    if (!node) continue;
    if (on) node.setAttribute(attr, 'true');
    else node.removeAttribute(attr);
  }
}

function updateLineMarks() {
  if (markedCurrent !== currentLine) {
    applyLineMark(markedCurrent, 'current', false);
    applyLineMark(currentLine, 'current', true);
    markedCurrent = currentLine;
  }
  if (markedError !== errorLine) {
    applyLineMark(markedError, 'error', false);
    applyLineMark(errorLine, 'error', true);
    markedError = errorLine;
  }
}

/** 滚动同步：高亮层与行号跟随 textarea。 */
function syncEditorScroll() {
  const textarea = els.editorSource;
  els.editorHighlight.scrollTop = textarea.scrollTop;
  els.editorHighlight.scrollLeft = textarea.scrollLeft;
  if (gutterInner) {
    gutterInner.style.transform = `translate3d(0, ${-textarea.scrollTop}px, 0)`;
  }
}

/** textarea 光标所在行（1 起）。 @returns {number} */
function cursorLineNumber() {
  const textarea = els.editorSource;
  const value = textarea.value;
  const position = Number.isFinite(textarea.selectionStart) ? textarea.selectionStart : 0;
  let line = 1;
  const limit = Math.min(position, value.length);
  for (let i = 0; i < limit; i += 1) {
    if (value.charCodeAt(i) === 10) line += 1;
  }
  return line;
}

/** 编辑器底栏 / 状态栏里的文字统计。 */
function updateEditorStats() {
  const source = els.editorSource.value;
  cursorLine = cursorLineNumber();
  els.editorPosition.textContent = `第 ${cursorLine} 行 · ${source.length} 字符`;
  els.statusChars.textContent = String(source.length);
}

/** 把正在执行的行滚动到可见区域。 @param {number} lineNo */
function revealLine(lineNo) {
  const textarea = els.editorSource;
  if (!lineNo || textarea.offsetParent === null) return;
  const style = window.getComputedStyle(textarea);
  const lineHeight = Number.parseFloat(style.lineHeight) || 21;
  const paddingTop = Number.parseFloat(style.paddingTop) || 0;
  const lineTop = paddingTop + (lineNo - 1) * lineHeight;
  const viewTop = textarea.scrollTop;
  const viewBottom = viewTop + textarea.clientHeight;
  let nextScroll = null;
  if (lineTop < viewTop + lineHeight) nextScroll = Math.max(0, lineTop - lineHeight * 2);
  else if (lineTop + lineHeight * 2 > viewBottom) {
    nextScroll = Math.max(0, lineTop - textarea.clientHeight + lineHeight * 3);
  }
  if (nextScroll != null && nextScroll !== textarea.scrollTop) {
    textarea.scrollTop = nextScroll;
    syncEditorScroll();
  }
}

/** 立即完整重渲染编辑器。 */
function renderEditorNow() {
  const source = els.editorSource.value;
  renderGutter(countLines(source));
  renderHighlight();
  rebuildLineMap();
  updateEditorStats();
  updateLineMarks();
  syncEditorScroll();
}

const scheduleEditorRender = debounce(renderEditorNow, 45);

/* --------------------------------------------------------------------------
   编辑器事件
   -------------------------------------------------------------------------- */

function insertTwoSpaces() {
  const textarea = els.editorSource;
  if (textarea.readOnly) return;
  const start = textarea.selectionStart ?? 0;
  const end = textarea.selectionEnd ?? start;
  textarea.setRangeText('  ', start, end, 'end');
  textarea.dispatchEvent(new Event('input', { bubbles: true }));
  updateEditorStats();
}

/** @param {KeyboardEvent} event */
function onEditorKeydown(event) {
  if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
    event.preventDefault();
    onRunButton();
    return;
  }
  if ((event.ctrlKey || event.metaKey) && (event.key === 's' || event.key === 'S')) {
    event.preventDefault();
    downloadCurrent();
    return;
  }
  if (event.key === 'Tab' && !event.ctrlKey && !event.metaKey && !event.altKey) {
    event.preventDefault();
    insertTwoSpaces();
  }
}

function onEditorInput() {
  errorLine = 0;
  updateLineMarks();
  updateEditorStats();
  scheduleEditorRender();
  scheduleDraftSave();
}

function initEditor() {
  gutterInner = document.createElement('div');
  gutterInner.className = 'editor__gutter-inner';
  els.gutter.replaceChildren(gutterInner);

  const textarea = els.editorSource;
  textarea.addEventListener('input', onEditorInput);
  textarea.addEventListener('scroll', syncEditorScroll);
  textarea.addEventListener('keydown', onEditorKeydown);
  textarea.addEventListener('keyup', updateEditorStats);
  textarea.addEventListener('click', updateEditorStats);
  textarea.addEventListener('select', updateEditorStats);

  document.addEventListener('selectionchange', () => {
    if (document.activeElement === textarea) updateEditorStats();
  });
  window.addEventListener('resize', syncEditorScroll);

  // Ctrl/⌘ + Enter 全局运行（textarea 之外的焦点也能用）。
  document.addEventListener('keydown', (event) => {
    if (!(event.ctrlKey || event.metaKey) || event.key !== 'Enter') return;
    if (els.settingsDialog.open) return;
    const target = /** @type {HTMLElement | null} */ (event.target);
    if (target === textarea) return;
    if (target && /^(INPUT|SELECT|TEXTAREA)$/.test(target.tagName)) return;
    event.preventDefault();
    onRunButton();
  });

  renderEditorNow();
}

/* --------------------------------------------------------------------------
   播放器
   -------------------------------------------------------------------------- */

/** 根据 settings 创建播放器实例。 */
function createPlayerInstance() {
  player = createPlayer(els.playerMount, {
    source: '',
    typewriter: settings.typewriter,
    speed: settings.speed,
    idleHint: '点击「运行」开始阅读。',
    delimiters: { ...delimiters },
    onState: handlePlayerState,
    onLog: handlePlayerLog,
    onEnd: handlePlayerEnd,
  });
}

/** 把设置同步到播放器。 */
function applySettingsToPlayer() {
  if (!player) return;
  player.setTypewriter(settings.typewriter);
  player.setSpeed(settings.speed);
}

/**
 * 播放器状态回调：刷新状态栏、章节、变量、当前执行行与错误高亮。
 * @param {import('./player.js').PlayerState} state
 */
function handlePlayerState(state) {
  renderStatus(state);
  updateVars(state.vars || {});
  updateExecutionLine(state);
  if (state.error) handleRuntimeError(state.error);
}

/**
 * 根据播放器状态更新执行行 / 出错行高亮。
 * @param {import('./player.js').PlayerState} state
 */
function updateExecutionLine(state) {
  const nextCurrent = state.running ? lineMap[state.pointer] || 0 : 0;
  let changed = false;
  if (nextCurrent !== currentLine) {
    currentLine = nextCurrent;
    changed = true;
    if (currentLine) revealLine(currentLine);
  }

  if (state.status === 'error' && state.error) {
    const mapped = lineMap[state.error.line - 1] || 0;
    if (mapped !== errorLine) {
      errorLine = mapped;
      changed = true;
    }
  } else if (errorLine !== 0) {
    errorLine = 0;
    changed = true;
  }

  if (changed) updateLineMarks();
}

/**
 * 运行期错误：高亮源码行、切到日志 tab、弹 toast（每次错误只提示一次）。
 * @param {{ kind: 'runtime'|'runaway', message: string, line: number, content: string }} info
 */
function handleRuntimeError(info) {
  const key = `${info.line}:${info.message}`;
  if (key === lastErrorKey) return;
  lastErrorKey = key;
  activateTab('logs');
  toast(`执行出错（第 ${info.line} 个执行行）：${info.message}`, {
    type: 'error',
    duration: 4600,
  });
}

/**
 * 播放器日志回调。
 * @param {{ type: 'log'|'choice'|'input'|'error', message: string, detail?: unknown }} entry
 */
function handlePlayerLog(entry) {
  appendLogEntry({ type: entry.type, message: entry.message, detail: entry.detail });
}

/**
 * 播放器结束回调：记录本次耗时。
 * @param {{ status: 'ended'|'error'|'cancelled', steps?: number, duration?: number }} result
 */
function handlePlayerEnd(result) {
  if (result && typeof result.duration === 'number') {
    lastDuration = result.duration;
    els.statusDuration.textContent = formatDuration(lastDuration);
  }
}

/* --------------------------------------------------------------------------
   运行控制
   -------------------------------------------------------------------------- */

/** 运行 / 停止按钮的行为切换。 */
function onRunButton() {
  if (isRunning) stopRun();
  else void beginRun();
}

/**
 * 开始一次运行（或从最新源码重来）。
 * @param {{ restart?: boolean }} [options]
 */
async function beginRun(options = {}) {
  if (!player) return;
  const source = els.editorSource.value;
  if (!source.trim()) {
    toast('编辑器还是空的，先写点什么再运行吧。', { type: 'info' });
    els.editorSource.focus();
    return;
  }

  runSeq += 1;
  const seq = runSeq;
  activeRunSeq = seq;
  isRunning = true;
  lastErrorKey = '';
  runCounter += 1;
  enterRunningUi();

  const startDuration = performance.now();
  try {
    appendLogEntry({
      type: 'run',
      message: `第 ${runCounter} 次运行 · ${currentStoryTitle()} · ${source.length} 字符`,
    });
    persistDraftNow();

    player.load(source, { delimiters: { ...delimiters } });
    const result = options.restart ? await player.restart() : await player.start();
    if (seq !== activeRunSeq) return;

    if (result && typeof result.duration === 'number') {
      lastDuration = result.duration;
      els.statusDuration.textContent = formatDuration(lastDuration);
    } else {
      lastDuration = performance.now() - startDuration;
    }
    if (result && result.status === 'error') {
      console.warn('[play] 剧本执行出错：', result.error);
    }
  } catch (error) {
    if (seq === activeRunSeq) {
      console.error('[play] 运行失败：', error);
      toast(`运行失败：${error instanceof Error ? error.message : String(error)}`, {
        type: 'error',
      });
    }
  } finally {
    if (seq === activeRunSeq) {
      isRunning = false;
      exitRunningUi();
    }
  }
}

/** 停止当前运行。 */
function stopRun() {
  if (!player || !isRunning) return;
  player.cancel();
  toast('已停止运行。', { type: 'info', duration: 1800 });
}

/** 运行中锁定编辑器并切换按钮文案。 */
function enterRunningUi() {
  els.editorSource.readOnly = true;
  els.editorLock.hidden = false;
  els.editorPanel.classList.add('is-running');
  setRunButtonState(true);
  els.storySelect.disabled = true;
  els.btnImport.disabled = true;
  els.btnNew.disabled = true;
  els.settingDelimiters.disabled = true;
  if (isMobileLayout()) switchView('reader');
  els.editorSource.blur();
}

/** 结束运行后恢复可编辑状态。 */
function exitRunningUi() {
  els.editorSource.readOnly = false;
  els.editorLock.hidden = true;
  els.editorPanel.classList.remove('is-running');
  setRunButtonState(false);
  els.storySelect.disabled = false;
  els.btnImport.disabled = false;
  els.btnNew.disabled = false;
  els.settingDelimiters.disabled = false;
  currentLine = 0;
  updateLineMarks();
  updateEditorStats();
}

/** @param {boolean} running */
function setRunButtonState(running) {
  els.btnRun.dataset.running = String(running);
  els.btnRun.textContent = running ? '⏹ 停止' : '▶ 运行';
  els.btnRun.title = running ? '停止运行（Ctrl / ⌘ + Enter）' : '运行（Ctrl / ⌘ + Enter）';
  els.btnRun.setAttribute('aria-label', running ? '停止运行' : '运行剧本');
}

/* --------------------------------------------------------------------------
   状态栏 / 变量
   -------------------------------------------------------------------------- */

/**
 * 刷新状态栏与章节 chip。
 * @param {import('./player.js').PlayerState} state
 */
function renderStatus(state) {
  els.statusText.textContent = STATUS_LABELS[state.status] ?? state.status;
  els.statusbar.dataset.status = state.status;

  const total = Number.isFinite(state.total) ? state.total : 0;
  const pointer = state.status === 'idle' ? 0 : Math.min(state.pointer + 1, total || 0);
  const pointerText = total ? `${pointer} / ${total}` : '0 / 0';
  els.statusPointer.textContent = pointerText;
  els.editorPointer.textContent = `执行行 ${pointerText}`;

  const chapter = state.chapter || '';
  els.statusChapter.textContent = chapter || '—';
  els.statusChapter.title = chapter ? `当前章节：${chapter}` : '尚未进入任何章节';
  if (chapter) {
    els.readerChapter.hidden = false;
    els.readerChapter.textContent = chapter;
    els.readerChapter.title = `当前章节：${chapter}`;
  } else {
    els.readerChapter.hidden = true;
    els.readerChapter.textContent = '';
  }

  els.statusVars.textContent = String(Object.keys(state.vars || {}).length);
}

/** 值与类型的展示文案。 @param {unknown} value */
function formatVarValue(value) {
  if (value === null) return 'null';
  if (value === undefined) return 'undefined';
  if (typeof value === 'string') {
    const json = JSON.stringify(value);
    return json.length > 160 ? `${json.slice(0, 157)}…"` : json;
  }
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  try {
    const json = JSON.stringify(value);
    if (json === undefined) return String(value);
    return json.length > 160 ? `${json.slice(0, 157)}…` : json;
  } catch {
    return String(value);
  }
}

/** @param {unknown} value */
function varTypeLabel(value) {
  if (value === null) return '空值';
  switch (typeof value) {
    case 'string':
      return '文本';
    case 'number':
      return '数字';
    case 'boolean':
      return '布尔';
    case 'object':
      return '对象';
    case 'undefined':
      return '未定义';
    default:
      return typeof value;
  }
}

/**
 * 变量面板：键集合变化时重建行，值变化时原地刷新并 flash。
 * @param {Record<string, unknown>} vars
 */
function updateVars(vars) {
  const entries = Object.entries(vars || {});

  if (entries.length === 0) {
    if (varsCache.size > 0 || !els.varsList.querySelector('.inspector__empty')) {
      varsCache.clear();
      els.varsList.replaceChildren(makeElement('p', 'inspector__empty', '运行后这里会显示变量。'));
    }
    return;
  }

  const names = entries.map(([name]) => name);
  const sameSet = names.length === varsCache.size && names.every((name) => varsCache.has(name));

  if (!sameSet) {
    varsCache.clear();
    const fragment = document.createDocumentFragment();
    for (const [name, value] of entries) {
      const formatted = formatVarValue(value);
      const type = varTypeLabel(value);
      const row = makeElement('div', 'var-row');
      const nameEl = makeElement('code', 'var-row__name', name);
      const eqEl = makeElement('span', 'var-row__eq', '=');
      const valueEl = makeElement('code', 'var-row__value', formatted);
      const typeEl = makeElement('span', 'var-row__type', `（${type}）`);
      row.append(nameEl, eqEl, valueEl, typeEl);
      fragment.append(row);
      varsCache.set(name, { row, valueEl, typeEl, value: formatted, type });
    }
    els.varsList.replaceChildren(fragment);
    return;
  }

  for (const [name, value] of entries) {
    const cached = varsCache.get(name);
    if (!cached) continue;
    const formatted = formatVarValue(value);
    const type = varTypeLabel(value);
    if (cached.value === formatted && cached.type === type) continue;
    cached.valueEl.textContent = formatted;
    cached.typeEl.textContent = `（${type}）`;
    cached.value = formatted;
    cached.type = type;
    cached.row.classList.remove('is-flash');
    // 触发重排，让动画可以重复播放。
    void cached.row.offsetWidth;
    cached.row.classList.add('is-flash');
  }
}

/* --------------------------------------------------------------------------
   日志
   -------------------------------------------------------------------------- */

/**
 * 追加一条日志。
 * @param {{ type: string, message: string, detail?: unknown }} entry
 */
function appendLogEntry(entry) {
  const type = LOG_TYPE_LABELS[entry.type] ? entry.type : 'log';
  const record = {
    type,
    message: String(entry.message ?? ''),
    detail: entry.detail,
  };
  logs.push(record);
  if (type === 'error') errorCount += 1;

  const row = renderLogEntry(record);
  logNodes.push(row);

  while (logs.length > MAX_LOG_ENTRIES) {
    logs.shift();
    const old = logNodes.shift();
    old?.remove();
  }

  updateLogBadge();
  updateLogSummary();
  if (activeTab === 'logs' && logsStick) scrollLogsToBottom();
}

/**
 * @param {{ type: string, message: string, detail?: unknown }} entry
 * @returns {HTMLElement}
 */
function renderLogEntry(entry) {
  const row = makeElement('div', `log-entry log-entry--${entry.type}`);
  row.append(makeElement('span', 'log-entry__tag', LOG_TYPE_LABELS[entry.type] ?? '日志'));

  const message = makeElement('div', 'log-entry__msg');
  if (entry.type === 'choice') message.textContent = `选择「${entry.message}」`;
  else if (entry.type === 'input') message.textContent = `输入「${entry.message}」`;
  else message.textContent = entry.message;

  const detail = /** @type {{ line?: number, content?: string } | undefined} */ (entry.detail);
  if (entry.type === 'error' && detail && typeof detail === 'object') {
    const line = Number.isFinite(detail.line) ? detail.line : 0;
    const content = typeof detail.content === 'string' ? detail.content : '';
    const where = makeElement(
      'span',
      'log-entry__where',
      line ? `第 ${line} 个执行行${content ? `：${content}` : ''}` : ''
    );
    if (where.textContent) message.append(where);
  }

  row.append(message);
  els.logsList.append(row);
  return row;
}

function updateLogBadge() {
  if (errorCount > 0) {
    els.logBadge.hidden = false;
    els.logBadge.textContent = String(errorCount);
    els.logBadge.title = `${errorCount} 条错误`;
    els.logBadge.setAttribute('aria-label', `${errorCount} 条错误`);
  } else {
    els.logBadge.hidden = true;
    els.logBadge.textContent = '0';
    els.logBadge.removeAttribute('title');
    els.logBadge.removeAttribute('aria-label');
  }
}

function updateLogSummary() {
  els.logsCount.textContent = `${logs.length} 条记录`;
  els.logsEmpty.hidden = logs.length > 0;
}

function scrollLogsToBottom() {
  const body = els.inspectorBody;
  body.scrollTop = body.scrollHeight;
}

function clearLogs() {
  logs = [];
  logNodes = [];
  errorCount = 0;
  els.logsList.replaceChildren();
  updateLogBadge();
  updateLogSummary();
  logsStick = true;
}

/** 清空日志的点击处理。 */
function onClearLogs() {
  clearLogs();
  toast('已清空日志面板。', { type: 'info', duration: 1600 });
}

/* --------------------------------------------------------------------------
   检查器 tabs
   -------------------------------------------------------------------------- */

/** @param {string} name @param {{ focus?: boolean }} [options] */
function activateTab(name, options = {}) {
  if (!['vars', 'logs', 'help', 'embed'].includes(name)) return;
  activeTab = /** @type {'vars'|'logs'|'help'|'embed'} */ (name);

  for (const button of els.tabButtons) {
    const selected = button.dataset.tab === name;
    button.setAttribute('aria-selected', String(selected));
    button.tabIndex = selected ? 0 : -1;
    if (selected && options.focus) button.focus();
  }
  for (const panel of els.tabPanels) {
    panel.hidden = panel.id !== `panel-${name}`;
  }
  els.inspectorBody.scrollTop = 0;
  logsStick = true;
}

/** @param {KeyboardEvent} event */
function onTablistKeydown(event) {
  const keys = ['ArrowLeft', 'ArrowRight', 'Home', 'End'];
  if (!keys.includes(event.key)) return;
  const order = ['vars', 'logs', 'help', 'embed'];
  const currentIndex = order.indexOf(activeTab);
  let nextIndex = currentIndex;
  if (event.key === 'ArrowLeft') nextIndex = (currentIndex - 1 + order.length) % order.length;
  else if (event.key === 'ArrowRight') nextIndex = (currentIndex + 1) % order.length;
  else if (event.key === 'Home') nextIndex = 0;
  else nextIndex = order.length - 1;
  event.preventDefault();
  activateTab(order[nextIndex], { focus: true });
}

function initTabs() {
  for (const button of els.tabButtons) {
    button.addEventListener('click', () => activateTab(button.dataset.tab ?? 'vars'));
  }
  els.inspectorTabs?.addEventListener('keydown', onTablistKeydown);
  els.inspectorBody.addEventListener('scroll', () => {
    const body = els.inspectorBody;
    logsStick = body.scrollHeight - body.scrollTop - body.clientHeight < 48;
  });
  activateTab('vars');
  updateLogSummary();
}

/* --------------------------------------------------------------------------
   设置弹层与定界符
   -------------------------------------------------------------------------- */

function openSettings() {
  syncSettingsUi();
  if (typeof els.settingsDialog.showModal === 'function') {
    if (!els.settingsDialog.open) els.settingsDialog.showModal();
  } else {
    els.settingsDialog.setAttribute('open', '');
  }
}

function closeSettings() {
  if (typeof els.settingsDialog.close === 'function') {
    if (els.settingsDialog.open) els.settingsDialog.close();
  } else {
    els.settingsDialog.removeAttribute('open');
  }
}

/** 把 settings / delimiters 同步到所有控件。 */
function syncSettingsUi() {
  els.speedSelect.value = settings.speed;
  els.typewriterToggle.checked = settings.typewriter;
  els.settingSpeed.value = settings.speed;
  els.settingTypewriter.checked = settings.typewriter;
  const presetKey = delimiterPresetKey(delimiters);
  if (presetKey) els.settingDelimiters.value = presetKey;
}

/** @param {string} speed */
function setSpeed(speed) {
  if (!isSpeed(speed)) return;
  settings.speed = speed;
  if (player) player.setSpeed(speed);
  syncSettingsUi();
  saveSettings();
}

/** @param {boolean} enabled */
function setTypewriter(enabled) {
  settings.typewriter = Boolean(enabled);
  if (player) player.setTypewriter(settings.typewriter);
  syncSettingsUi();
  saveSettings();
}

/**
 * 切换命令定界符（斜杠 ↔ 花括号），会同步替换当前源码里的定界符。
 * @param {string} presetKey
 */
function changeDelimiters(presetKey) {
  const next = DELIMITER_PRESETS[presetKey];
  if (!next) return;
  if (sameDelimiters(next)) {
    syncSettingsUi();
    return;
  }
  if (isRunning) {
    toast('运行中不能切换定界符，请先停止。', { type: 'info' });
    syncSettingsUi();
    return;
  }

  const source = els.editorSource.value;
  const affected = source.includes(delimiters.open) || source.includes(delimiters.close);
  if (
    affected &&
    !window.confirm(
      `切换定界符会把当前源码里的「${delimiters.open}」「${delimiters.close}」替换成「${next.open}」「${next.close}」。\n\n如果正文里恰好也出现了这些字符，同样会被替换。继续吗？`
    )
  ) {
    syncSettingsUi();
    return;
  }

  const nextSource = affected
    ? source.replaceAll(delimiters.open, next.open).replaceAll(delimiters.close, next.close)
    : source;

  delimiters = { ...next };
  settings.delimiters = { ...next };
  loadedSource = nextSource;
  els.editorSource.value = nextSource;
  if (loadedStoryId === STORY_MINE) mineSource = nextSource;
  currentLine = 0;
  errorLine = 0;
  renderEditorNow();
  updateEditorStats();
  if (player) player.load(nextSource, { delimiters: { ...delimiters } });
  saveSettings();
  persistDraftNow();
  syncSettingsUi();
  toast(`已切换到「${next.open} … ${next.close}」定界符。`, { type: 'success' });
}

function initSettingsDialog() {
  els.btnSettings.addEventListener('click', openSettings);
  els.btnSettingsClose.addEventListener('click', closeSettings);
  els.btnSettingsDone.addEventListener('click', closeSettings);
  els.settingsDialog.addEventListener('click', (event) => {
    if (event.target === els.settingsDialog) closeSettings();
  });

  els.settingTypewriter.addEventListener('change', () => {
    setTypewriter(els.settingTypewriter.checked);
  });
  els.settingSpeed.addEventListener('change', () => {
    setSpeed(els.settingSpeed.value);
  });
  els.settingDelimiters.addEventListener('change', () => {
    changeDelimiters(els.settingDelimiters.value);
  });
}

/* --------------------------------------------------------------------------
   视图切换（移动端单栏）
   -------------------------------------------------------------------------- */

/** @param {'editor'|'reader'} next */
function switchView(next) {
  if (next !== 'editor' && next !== 'reader') return;
  view = next;
  els.shell.dataset.view = next;
  for (const button of els.viewButtons) {
    const selected = button.dataset.viewBtn === next;
    button.setAttribute('aria-pressed', String(selected));
  }
}

function initViewSwitch() {
  for (const button of els.viewButtons) {
    button.addEventListener('click', () => {
      switchView(/** @type {'editor'|'reader'} */ (button.dataset.viewBtn));
    });
  }
  switchView(view);
}

/* --------------------------------------------------------------------------
   事件绑定与启动
   -------------------------------------------------------------------------- */

function buildStoryOptions() {
  const fragment = document.createDocumentFragment();
  const mine = document.createElement('option');
  mine.value = STORY_MINE;
  mine.textContent = '我的剧本 / 草稿';
  fragment.append(mine);

  const group = document.createElement('optgroup');
  group.label = '示例剧本';
  for (const story of CATALOG) {
    const option = document.createElement('option');
    option.value = story.id;
    option.textContent = `${story.emoji} ${story.title}`;
    option.title = story.tagline;
    group.append(option);
  }
  fragment.append(group);
  els.storySelect.replaceChildren(fragment);
}

function initControls() {
  buildStoryOptions();
  initViewSwitch();

  els.storySelect.addEventListener('change', () => void onStorySelectChange());
  els.btnRun.addEventListener('click', onRunButton);
  els.btnRestart.addEventListener('click', () => void beginRun({ restart: true }));
  els.btnImport.addEventListener('click', () => void importScript());
  els.btnDownload.addEventListener('click', downloadCurrent);
  els.btnShare.addEventListener('click', () => void shareCurrent());
  els.btnNew.addEventListener('click', newScript);

  els.speedSelect.addEventListener('change', () => setSpeed(els.speedSelect.value));
  els.typewriterToggle.addEventListener('change', () => {
    setTypewriter(els.typewriterToggle.checked);
  });
  els.btnClearLogs.addEventListener('click', onClearLogs);
  els.btnCopyEmbed.addEventListener('click', () => void copyEmbedSnippet());
}

/** 复制「嵌入」面板里的接入代码。 */
async function copyEmbedSnippet() {
  const text = els.embedSnippet?.textContent ?? '';
  const copied = await copyText(text);
  toast(copied ? '接入代码已复制。' : '复制失败，请手动选中复制。', {
    type: copied ? 'success' : 'error',
  });
}

/** 首次启动。 */
async function boot() {
  try {
    Object.assign(settings, readSettings());
    const querySpeed = getQuery('speed');
    if (querySpeed && isSpeed(querySpeed)) settings.speed = querySpeed;
    // 注意：URL 上的 ?theme= 由 theme-boot.js 在首屏绘制前处理，这里无需重复。

    initEditor();
    initTabs();
    initControls();
    initSettingsDialog();

    const initial = await resolveInitialContent();
    delimiters = normalizeDelimiters(initial.delimiters) ?? { ...DELIMITER_PRESETS.slash };
    settings.delimiters = { ...delimiters };

    createPlayerInstance();
    applySource({
      source: initial.source,
      storyId: initial.storyId,
    });
    applySettingsToPlayer();
    syncSettingsUi();
    els.statusVersion.textContent = `cattca v${version}`;

    if (getQuery('autorun') === '1') {
      switchView('reader');
      await beginRun();
    }
  } catch (error) {
    console.error('[play] 页面初始化失败：', error);
    toast('页面初始化失败，请刷新重试。', { type: 'error' });
  }
}

initSite();
void boot();
