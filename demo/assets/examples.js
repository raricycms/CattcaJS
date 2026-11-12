/**
 * Cattca Playground · 示例库交互
 *
 * 页面逻辑：
 *   - 统计数字来自 stories.js 的 CATALOG；
 *   - 卡片网格按 CATALOG 渲染，搜索（防抖）+ 难度 + 标签三重筛选；
 *   - 预览弹窗复用同一个 compact 播放器，打开时异步载入剧本并自动开始阅读，
 *     关闭时取消运行（播放器实例保留复用，避免重复创建泄漏）；
 *   - 支持 URL hash 深链（#story-<id> / #<id>）：滚动定位、高亮并自动打开预览；
 *   - 筛选状态同步到查询参数（?q=&level=&tag=），方便分享与 QA。
 */

import { createPlayer } from './player.js';
import { CATALOG, allTags, getStory, loadStorySource } from './stories.js';
import { debounce, initSite, toast, truncate } from './ui.js';

/** 表示「不筛选」的哨兵值。 */
const ALL = '全部';

/** 固定难度筛选顺序由 CATALOG 推导。 */
const LEVELS = [ALL, ...new Set(CATALOG.map((story) => story.level))];

/** 全部标签：全部 + CATALOG 里出现过的标签。 */
const TAGS = [ALL, ...allTags()];

/** @typedef {{ query: string, level: string, tag: string }} FilterState */

/** @type {FilterState} */
const state = { query: '', level: ALL, tag: ALL };

/* --------------------------------------------------------------------------
   DOM 引用
   -------------------------------------------------------------------------- */

const grid = /** @type {HTMLElement} */ (document.getElementById('story-grid'));
const levelFilters = /** @type {HTMLElement} */ (document.getElementById('level-filters'));
const tagFilters = /** @type {HTMLElement} */ (document.getElementById('tag-filters'));
const searchInput = /** @type {HTMLInputElement} */ (document.getElementById('story-search'));
const countEl = /** @type {HTMLElement} */ (document.querySelector('[data-result-count]'));
const resetButton = /** @type {HTMLButtonElement} */ (document.getElementById('reset-filters'));
const emptyResetButton = /** @type {HTMLButtonElement} */ (document.getElementById('empty-reset'));
const emptyState = /** @type {HTMLElement} */ (document.getElementById('empty-state'));

const dialog = /** @type {HTMLDialogElement} */ (document.getElementById('preview-modal'));
const previewTitle = /** @type {HTMLElement} */ (document.getElementById('preview-title'));
const previewMeta = /** @type {HTMLElement} */ (document.getElementById('preview-meta'));
const previewDesc = /** @type {HTMLElement} */ (document.getElementById('preview-desc'));
const previewChips = /** @type {HTMLElement} */ (document.getElementById('preview-chips'));
const previewStatus = /** @type {HTMLElement} */ (document.getElementById('preview-status'));
const previewMount = /** @type {HTMLElement} */ (document.getElementById('preview-player'));
const previewPlayButton = /** @type {HTMLButtonElement} */ (document.getElementById('preview-play'));
const previewChapter = /** @type {HTMLElement} */ (document.getElementById('preview-chapter'));
const previewOpenPlay = /** @type {HTMLAnchorElement} */ (document.getElementById('preview-open-play'));

/* --------------------------------------------------------------------------
   小工具
   -------------------------------------------------------------------------- */

/**
 * @param {string} tag
 * @param {string} [className]
 * @param {string} [text]
 * @returns {HTMLElement}
 */
function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

/** @param {string} text @param {string} [className] @returns {HTMLElement} */
function chip(text, className = 'chip') {
  return el('span', className, text);
}

/** 是否处于「有筛选条件」状态。 @returns {boolean} */
function isFiltered() {
  return state.query.trim() !== '' || state.level !== ALL || state.tag !== ALL;
}

/**
 * 一个故事是否命中当前筛选条件。
 * @param {import('./assets/stories.js').StoryMeta} story
 * @returns {boolean}
 */
function matchesStory(story) {
  if (state.level !== ALL && story.level !== state.level) return false;
  if (state.tag !== ALL && !story.tags.includes(state.tag)) return false;

  const query = state.query.trim().toLowerCase();
  if (!query) return true;
  const haystack = [story.title, story.tagline, story.description, ...story.tags]
    .join('\n')
    .toLowerCase();
  return haystack.includes(query);
}

/* --------------------------------------------------------------------------
   统计与卡片渲染
   -------------------------------------------------------------------------- */

/** 填充 Hero 里的统计数字（数据全部来自 CATALOG）。 */
function renderStats() {
  const endings = CATALOG.reduce((sum, story) => sum + story.endings, 0);
  document.querySelectorAll('[data-stat-stories]').forEach((node) => {
    node.textContent = String(CATALOG.length);
  });
  document.querySelectorAll('[data-stat-endings]').forEach((node) => {
    node.textContent = String(endings);
  });
}

/** @type {Map<string, HTMLElement>} */
const cardById = new Map();

/**
 * 创建一张示例卡片。
 * @param {import('./assets/stories.js').StoryMeta} story
 * @returns {HTMLElement}
 */
function createStoryCard(story) {
  // 卡片直接可见（不套 .reveal）：筛选是高频操作，避免重排后内容还停在透明状态。
  const card = el('article', `card card--hover book-card tone-${story.tone}`);
  card.id = `story-${story.id}`;
  card.dataset.storyId = story.id;

  // 头部：图标 + 标题 / tagline
  const head = el('div', 'book-card__head');
  const icon = el('span', 'card__icon', story.emoji);
  icon.setAttribute('aria-hidden', 'true');
  const heading = el('div', 'book-card__heading');
  const title = el('h3', 'book-card__title');
  title.id = `story-title-${story.id}`;
  const titleLink = el('a', '', story.title);
  titleLink.href = `./play.html?story=${encodeURIComponent(story.id)}`;
  title.append(titleLink);
  const tagline = el('p', 'story-card__tagline', story.tagline);
  heading.append(title, tagline);
  head.append(icon, heading);
  card.setAttribute('aria-labelledby', title.id);

  // 描述（按显示宽度截断）
  const desc = el('p', 'book-card__desc', truncate(story.description, 132));

  // 元数据 chips：难度 / 时长 / 结局数
  const meta = el('div', 'chip-row book-card__meta');
  meta.append(
    chip(story.level, 'chip chip--tone'),
    chip(`${story.minutes} 分钟`),
    chip(`${story.endings} 个结局`)
  );

  // 命令 chips：前 4 个 + 剩余数量
  const commands = el('div', 'chip-row book-card__commands');
  const visibleCommands = story.commands.slice(0, 4);
  visibleCommands.forEach((command) => commands.append(chip(command, 'chip chip--mono')));
  if (story.commands.length > visibleCommands.length) {
    const rest = story.commands.slice(visibleCommands.length);
    const restChip = chip(`+${rest.length}`, 'chip chip--mono');
    restChip.title = `还会用到：${rest.join('、')}`;
    commands.append(restChip);
  }

  // 操作区
  const foot = el('div', 'book-card__foot');
  const actions = el('div', 'book-card__actions');
  const previewButton = el('button', 'btn btn--ghost btn--sm', '快速预览');
  previewButton.type = 'button';
  previewButton.addEventListener('click', () => {
    void openPreview(story);
  });
  const playLink = el('a', 'btn btn--soft btn--sm', '试玩 →');
  playLink.href = `./play.html?story=${encodeURIComponent(story.id)}`;
  actions.append(previewButton, playLink);
  foot.append(actions);

  card.append(head, desc, meta, commands, foot);
  return card;
}

/** 渲染整个示例卡片网格。 */
function renderCatalog() {
  const fragment = document.createDocumentFragment();
  for (const story of CATALOG) {
    const card = createStoryCard(story);
    cardById.set(story.id, card);
    fragment.append(card);
  }
  grid.replaceChildren(fragment);
}

/* --------------------------------------------------------------------------
   筛选
   -------------------------------------------------------------------------- */

/**
 * 创建一组筛选按钮并绑定点击回调。
 * @param {HTMLElement} container
 * @param {string[]} values
 * @param {(value: string) => void} onSelect
 */
function createChips(container, values, onSelect) {
  const fragment = document.createDocumentFragment();
  for (const value of values) {
    const button = el('button', 'chip filter-chip', value);
    button.type = 'button';
    button.dataset.value = value;
    button.setAttribute('aria-pressed', 'false');
    button.addEventListener('click', () => onSelect(value));
    fragment.append(button);
  }
  container.replaceChildren(fragment);
}

/**
 * 更新某一组 chip 的选中状态。
 * @param {HTMLElement} container
 * @param {string} active
 */
function updateChipStates(container, active) {
  container.querySelectorAll('button').forEach((button) => {
    const pressed = button.dataset.value === active;
    button.setAttribute('aria-pressed', String(pressed));
  });
}

/** 把筛选状态同步到 URL 查询参数（保留 theme 等其它参数与 hash）。 */
function syncUrl() {
  const params = new URLSearchParams(window.location.search);
  const query = state.query.trim();
  if (query) params.set('q', query);
  else params.delete('q');
  if (state.level !== ALL) params.set('level', state.level);
  else params.delete('level');
  if (state.tag !== ALL) params.set('tag', state.tag);
  else params.delete('tag');

  const search = params.toString();
  const next = `${window.location.pathname}${search ? `?${search}` : ''}${window.location.hash}`;
  window.history.replaceState(null, '', next);
}

/** 应用筛选：显示 / 隐藏卡片、更新计数、空态与 URL。 */
function applyFilters() {
  let visible = 0;
  for (const story of CATALOG) {
    const card = cardById.get(story.id);
    if (!card) continue;
    const matched = matchesStory(story);
    card.hidden = !matched;
    if (matched) visible += 1;
  }

  countEl.textContent = `${visible} / ${CATALOG.length} 个故事`;
  emptyState.hidden = visible !== 0;
  resetButton.hidden = !isFiltered();
  updateChipStates(levelFilters, state.level);
  updateChipStates(tagFilters, state.tag);
  syncUrl();
}

/** 清除所有筛选条件。 */
function resetFilters() {
  state.query = '';
  state.level = ALL;
  state.tag = ALL;
  searchInput.value = '';
  applyFilters();
}

/** 从 URL 查询参数读取初始筛选条件。 */
function readFiltersFromUrl() {
  const params = new URLSearchParams(window.location.search);

  const query = params.get('q');
  if (query) {
    state.query = query;
    searchInput.value = query;
  }

  const level = params.get('level');
  if (level && LEVELS.includes(level)) state.level = level;

  const tag = params.get('tag');
  if (tag && TAGS.includes(tag)) state.tag = tag;
}

/* --------------------------------------------------------------------------
   预览弹窗
   -------------------------------------------------------------------------- */

/** 复用的播放器实例（只创建一次）。 @type {ReturnType<typeof createPlayer> | null} */
let previewPlayer = null;
/** 每次打开预览递增，用于丢弃过期的异步载入结果。 */
let previewToken = 0;
/** 当前正在预览的剧本 id。 @type {string | null} */
let previewStoryId = null;
/** 当前预览的源码是否已经就绪（控制「开始阅读」按钮）。 */
let previewReady = false;

/** 惰性创建预览播放器，之后一直复用它。 @returns {ReturnType<typeof createPlayer>} */
function ensurePreviewPlayer() {
  if (previewPlayer) return previewPlayer;

  previewPlayer = createPlayer(previewMount, {
    compact: true,
    speed: 'normal',
    idleHint: '',
    onState: (playerState) => {
      const busy =
        playerState.status === 'running' ||
        playerState.status === 'choice' ||
        playerState.status === 'input';
      previewPlayButton.disabled = !previewReady;
      previewPlayButton.textContent = busy
        ? '停止'
        : playerState.status === 'ended' || playerState.status === 'error'
          ? '↻ 重新阅读'
          : '▶ 开始阅读';
      previewChapter.textContent = playerState.chapter ? `§ ${playerState.chapter}` : '';
    },
  });
  return previewPlayer;
}

/** 关闭弹窗并做清理（ESC / 点关闭 / 点背景都会走到这里）。 */
function closePreview() {
  if (dialog.open) dialog.close();
}

/**
 * 打开某个故事的预览弹窗。
 * @param {import('./assets/stories.js').StoryMeta} story
 */
async function openPreview(story) {
  const token = ++previewToken;
  previewStoryId = story.id;
  previewReady = false;

  // 1. 先填元信息，保证弹窗立刻有内容。
  previewTitle.textContent = story.title;
  previewMeta.textContent = `${story.level} · ${story.minutes} 分钟 · ${story.endings} 个结局`;
  previewDesc.textContent = story.description;
  previewChips.replaceChildren(...story.tags.map((tag) => chip(tag)));
  previewOpenPlay.href = `./play.html?story=${encodeURIComponent(story.id)}`;

  // 2. 载入中状态：隐藏播放器，禁用控制按钮。
  previewReady = false;
  previewStatus.hidden = false;
  previewStatus.classList.remove('preview__status--error');
  previewStatus.textContent = '正在载入剧本…';
  previewMount.hidden = true;
  previewPlayButton.disabled = true;
  previewPlayButton.textContent = '▶ 开始阅读';
  previewChapter.textContent = '';

  if (!dialog.open) {
    dialog.showModal();
    document.body.classList.add('has-dialog');
  }
  window.history.replaceState(null, '', `#story-${encodeURIComponent(story.id)}`);

  // 3. 复用播放器载入源码，成功后自动开始阅读。
  const player = ensurePreviewPlayer();
  player.cancel();

  try {
    const source = await loadStorySource(story.id);
    if (token !== previewToken) return; // 弹窗已经切换 / 关闭
    player.load(source);
    previewReady = true;
    previewStatus.hidden = true;
    previewMount.hidden = false;
    previewPlayButton.disabled = false;
    void player.start();
  } catch (error) {
    if (token !== previewToken) return;
    previewReady = false;
    previewStatus.hidden = false;
    previewStatus.classList.add('preview__status--error');
    previewStatus.textContent = `剧本加载失败：${error instanceof Error ? error.message : String(error)}`;
    previewMount.hidden = true;
    previewPlayButton.disabled = true;
    previewPlayButton.textContent = '▶ 开始阅读';
    toast('剧本加载失败，请稍后重试', { type: 'error' });
  }
}

/** 绑定弹窗相关事件。 */
function setupPreviewDialog() {
  document.getElementById('preview-close')?.addEventListener('click', closePreview);
  document.getElementById('preview-close-foot')?.addEventListener('click', closePreview);

  // 点击 backdrop 关闭（dialog 自身 padding 为 0，点在弹窗外面时 target 就是 dialog）。
  dialog.addEventListener('click', (event) => {
    if (event.target === dialog) closePreview();
  });

  // 关闭时：丢弃未完成的载入、停止播放、清掉 hash、恢复页面滚动。
  dialog.addEventListener('close', () => {
    previewToken += 1;
    previewReady = false;
    previewPlayer?.cancel();
    document.body.classList.remove('has-dialog');

    if (previewStoryId && window.location.hash === `#story-${encodeURIComponent(previewStoryId)}`) {
      window.history.replaceState(
        null,
        '',
        `${window.location.pathname}${window.location.search}`
      );
    }
    previewStoryId = null;
  });

  previewPlayButton.addEventListener('click', () => {
    const player = ensurePreviewPlayer();
    const status = player.getState().status;
    if (status === 'running' || status === 'choice' || status === 'input') {
      player.cancel();
    } else if (previewReady) {
      void player.start();
    }
  });
}

/* --------------------------------------------------------------------------
   Hash 深链
   -------------------------------------------------------------------------- */

/** 读取 hash 里的剧本 id（兼容 #cat-cafe 与 #story-cat-cafe）。 @returns {string | null} */
function readHashStoryId() {
  const raw = window.location.hash.replace(/^#/, '');
  if (!raw) return null;

  let decoded = raw;
  try {
    decoded = decodeURIComponent(raw);
  } catch {
    /* 非法编码就按原样处理 */
  }
  const id = decoded.startsWith('story-') ? decoded.slice('story-'.length) : decoded;
  return getStory(id) ? id : null;
}

/**
 * 高亮并滚动到某张卡片。
 * @param {HTMLElement} card
 */
function highlightCard(card) {
  const reduced =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  card.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'center' });
  card.classList.add('is-highlighted');
  window.setTimeout(() => card.classList.remove('is-highlighted'), 2600);
}

/** 处理当前 hash：定位卡片，必要时重置筛选并打开预览。 */
async function handleHash() {
  const id = readHashStoryId();
  if (!id) return;

  const story = getStory(id);
  if (!story) return;

  // 目标被筛选条件藏起来时先清空筛选，保证卡片可见。
  if (!matchesStory(story)) resetFilters();

  const card = cardById.get(id);
  if (card) highlightCard(card);

  if (!dialog.open || previewStoryId !== id) {
    await openPreview(story);
  }
}

/** 绑定 hash 导航：首屏带 hash 直接定位并预览，之后监听 hashchange。 */
function setupHashNavigation() {
  if (readHashStoryId()) {
    // 等首屏渲染与布局完成后再滚动，避免 scrollIntoView 落空。
    window.requestAnimationFrame(() => {
      void handleHash();
    });
  }

  window.addEventListener('hashchange', () => {
    if (readHashStoryId()) {
      void handleHash();
    } else if (dialog.open) {
      closePreview();
    }
  });
}

/* --------------------------------------------------------------------------
   事件绑定与启动
   -------------------------------------------------------------------------- */

/** 绑定搜索、筛选 chip 与清除按钮。 */
function setupFilters() {
  createChips(levelFilters, LEVELS, (value) => {
    state.level = value;
    applyFilters();
  });
  createChips(tagFilters, TAGS, (value) => {
    state.tag = value;
    applyFilters();
  });

  const applySearch = debounce(() => {
    state.query = searchInput.value;
    applyFilters();
  }, 220);
  searchInput.addEventListener('input', applySearch);

  resetButton.addEventListener('click', resetFilters);
  emptyResetButton.addEventListener('click', resetFilters);
}

renderStats();
readFiltersFromUrl();
renderCatalog();
setupFilters();
applyFilters();
setupPreviewDialog();
setupHashNavigation();

// 主题切换、导航高亮、滚动入场与年份，最后初始化。
initSite();
