/**
 * Cattca Playground · 首页交互
 *
 * 负责三件事：
 *   1. Hero 里的迷你故事窗口：预加载 hello 剧本、按需启动 / 重开播放器，
 *      剧本读取失败时降级为静态文本（绝不自动播放）。
 *   2. 「精选示例」卡片：从 stories.js 的 CATALOG 渲染，不硬编码故事数据。
 *   3. 代码面板的复制按钮。
 *
 * 页面本身是纯静态的，所有动态内容都来自 demo/assets/ 下的模块。
 */

import { createPlayer } from './player.js';
import { CATALOG, featuredStories, loadStorySource } from './stories.js';
import { copyText, initSite, toast } from './ui.js';

/** Hero 里试玩的剧本 id。 */
const HERO_STORY_ID = 'hello';

/** 剧本读取失败时展示的静态片段（与 hello.cattca 的开头一致）。 */
const HERO_FALLBACK_TEXT = '傍晚六点，风铃响了一声。\n店里没有客人，只有一只橘猫坐在收银台上看着你。';

/** 播放器状态 → 试玩按钮的文案。 */
const HERO_PLAY_LABEL = {
  idle: '▶ 试玩这段',
  running: '阅读中…',
  choice: '阅读中…',
  input: '阅读中…',
  ended: '↻ 再试一次',
  error: '↻ 再试一次',
};

/* --------------------------------------------------------------------------
   小工具
   -------------------------------------------------------------------------- */

/**
 * 创建元素的小助手，避免为了静态结构写 innerHTML。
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

/* --------------------------------------------------------------------------
   Hero：迷你播放器
   -------------------------------------------------------------------------- */

/**
 * 初始化 Hero 的迷你播放器。
 *
 * - 先预载剧本源码并显示空闲提示（不自动开始）；
 * - 点击「试玩这段」后才 start()，运行中按钮禁用，结束后变成「再试一次」；
 * - 源码读取失败时销毁播放器，改为静态文本 + toast，保证页面仍可读。
 */
async function initHeroPlayer() {
  const mount = document.getElementById('hero-player');
  const playButton = /** @type {HTMLButtonElement | null} */ (document.getElementById('hero-play'));
  if (!mount || !playButton) return;

  /** @type {ReturnType<typeof createPlayer> | null} */
  let player = null;
  /** 是否已经拿到可运行的源码（真实剧本或降级片段）。 */
  let ready = false;
  /** @type {string} */
  let source = '';

  /** 根据播放器状态刷新按钮。 @param {{ status: string }} state */
  const renderButton = (state) => {
    const status = /** @type {keyof typeof HERO_PLAY_LABEL} */ (state.status);
    const running = status === 'running' || status === 'choice' || status === 'input';
    playButton.disabled = !ready || running;
    playButton.textContent = ready
      ? HERO_PLAY_LABEL[status] ?? HERO_PLAY_LABEL.idle
      : '正在载入…';
  };

  player = createPlayer(mount, {
    compact: true,
    speed: 'normal',
    idleHint: '点下面「试玩这段」，读一段 1 分钟的迷你故事。',
    onState: (state) => renderButton(state),
  });
  // 先渲染空闲提示（此时还没有源码，按钮保持禁用）。
  player.load('');
  playButton.disabled = true;
  playButton.textContent = '正在载入…';

  try {
    source = await loadStorySource(HERO_STORY_ID);
    ready = true;
    player.load(source);
    renderButton(player.getState());
  } catch (error) {
    ready = false;
    console.warn('[home] 读取示例剧本失败，改为静态展示：', error);
    player.destroy();
    player = null;

    const fallback = el('p', 'hero__fallback', HERO_FALLBACK_TEXT);
    const note = el(
      'p',
      'hero__fallback-note',
      '没能载入 hello.cattca，先给你看第一句——请确认本地静态服务器（npm run demo:web）正在运行。'
    );
    mount.replaceChildren(fallback, note);

    playButton.disabled = true;
    playButton.textContent = '示例暂不可用';
    toast('示例剧本加载失败，已展示静态片段', { type: 'error' });
  }

  playButton.addEventListener('click', () => {
    if (!player || !ready || playButton.disabled) return;
    void player.start();
  });
}

/* --------------------------------------------------------------------------
   精选示例卡片
   -------------------------------------------------------------------------- */

/**
 * 根据剧本元数据创建一张精选示例卡片。
 * @param {import('./assets/stories.js').StoryMeta} story
 * @returns {HTMLElement}
 */
function createFeaturedCard(story) {
  const card = el('article', `card card--hover story-card tone-${story.tone} reveal`);

  const head = el('div', 'story-card__head');
  const icon = el('span', 'card__icon', story.emoji);
  icon.setAttribute('aria-hidden', 'true');
  const heading = el('div', 'story-card__heading');
  const title = el('h3', 'card__title');
  const titleLink = el('a', '', story.title);
  titleLink.href = `./play.html?story=${encodeURIComponent(story.id)}`;
  title.append(titleLink);
  const meta = el('p', 'card__meta', `${story.minutes} 分钟 · ${story.endings} 个结局`);
  heading.append(title, meta);
  head.append(icon, heading);

  const tagline = el('p', 'story-card__tagline', story.tagline);

  const foot = el('div', 'card__foot');
  const level = el('span', 'chip chip--tone', story.level);
  const readLink = el('a', 'btn btn--soft btn--sm', '阅读');
  readLink.href = `./play.html?story=${encodeURIComponent(story.id)}`;
  foot.append(level, readLink);

  card.append(head, tagline, foot);
  return card;
}

/** 渲染「精选示例」区块（取 CATALOG 中 featured 前 3 个）。 */
function renderFeaturedStories() {
  const grid = document.getElementById('featured-grid');
  if (!grid) return;

  const stories = featuredStories().slice(0, 3);
  const fragment = document.createDocumentFragment();
  stories.forEach((story, index) => {
    const card = createFeaturedCard(story);
    card.style.setProperty('--reveal-delay', `${index * 70}ms`);
    fragment.append(card);
  });
  grid.replaceChildren(fragment);
}

/* --------------------------------------------------------------------------
   复制按钮
   -------------------------------------------------------------------------- */

/**
 * 给「复制」按钮绑定剪贴板逻辑。
 * @param {string} buttonId
 * @param {string} codeId
 */
function setupCopyButton(buttonId, codeId) {
  const button = /** @type {HTMLButtonElement | null} */ (document.getElementById(buttonId));
  const code = document.getElementById(codeId);
  if (!button || !code) return;

  const originalLabel = button.textContent;
  button.addEventListener('click', async () => {
    const ok = await copyText(code.textContent ?? '');
    if (ok) {
      button.textContent = '已复制';
      toast('已复制到剪贴板', { type: 'success' });
      window.setTimeout(() => {
        button.textContent = originalLabel;
      }, 1600);
    } else {
      // 浏览器拒绝剪贴板时退化为「帮用户选中代码」，让 Ctrl/Cmd+C 可以复制。
      const selection = window.getSelection();
      if (selection) {
        const range = document.createRange();
        range.selectNodeContents(code);
        selection.removeAllRanges();
        selection.addRange(range);
      }
      toast('复制失败，已选中代码，按 Ctrl/Cmd + C 复制', { type: 'error' });
    }
  });
}

/* --------------------------------------------------------------------------
   启动
   -------------------------------------------------------------------------- */

/** 把 Hero 统计里的示例数量更新为 CATALOG 的真实长度。 */
function renderStoryCount() {
  document.querySelectorAll('[data-story-count]').forEach((node) => {
    node.textContent = String(CATALOG.length);
  });
}

renderStoryCount();
renderFeaturedStories();
setupCopyButton('copy-sleep', 'sleep-code');
setupCopyButton('copy-dev', 'dev-code');
void initHeroPlayer();

// initSite() 会做主题切换、导航高亮、滚动入场与年份填充，放在渲染之后执行。
initSite();
