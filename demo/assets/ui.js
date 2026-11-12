/**
 * Cattca Playground · 公共 UI 工具
 *
 * 提供：主题切换、站点导航高亮、滚动入场动画、toast、剪贴板、文件读写、
 * 本地存储封装、分享链接编解码等所有页面共用的小工具。
 * 不依赖任何第三方库。
 */

/** 本地存储 key 前缀。 */
const PREFIX = 'cattca.';

/* --------------------------------------------------------------------------
   本地存储（JSON 封装，隐私模式下静默降级）
   -------------------------------------------------------------------------- */

/** @type {{ get<T>(key: string, fallback?: T): T, set(key: string, value: unknown): boolean, remove(key: string): void }} */
export const store = {
  /**
   * @template T
   * @param {string} key
   * @param {T} [fallback]
   * @returns {T}
   */
  get(key, fallback) {
    try {
      const raw = window.localStorage.getItem(PREFIX + key);
      if (raw == null) return /** @type {T} */ (fallback);
      return JSON.parse(raw);
    } catch {
      return /** @type {T} */ (fallback);
    }
  },
  /**
   * @param {string} key
   * @param {unknown} value
   * @returns {boolean}
   */
  set(key, value) {
    try {
      window.localStorage.setItem(PREFIX + key, JSON.stringify(value));
      return true;
    } catch {
      return false;
    }
  },
  /** @param {string} key */
  remove(key) {
    try {
      window.localStorage.removeItem(PREFIX + key);
    } catch {
      /* 忽略 */
    }
  },
};

/* --------------------------------------------------------------------------
   主题
   -------------------------------------------------------------------------- */

/** 可循环的主题偏好。 */
export const THEME_ORDER = /** @type {const} */ (['system', 'light', 'dark']);

const THEME_LABELS = {
  system: '跟随系统',
  light: '浅色',
  dark: '深色',
};

/** 主题切换按钮里的图标（内联 SVG，离线可用）。 */
const THEME_ICONS = {
  system:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="12.5" rx="2"/><path d="M8 20.5h8M12 16.5v4"/></svg>',
  light:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2.5 12h2M19.5 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>',
  dark: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M20.6 14.4A8.6 8.6 0 1 1 9.6 3.4a6.8 6.8 0 0 0 11 11Z"/></svg>',
};

/**
 * 读取主题偏好（system / light / dark）。
 * @returns {'system' | 'light' | 'dark'}
 */
export function getThemePreference() {
  try {
    const value = window.localStorage.getItem(PREFIX + 'theme');
    if (value === 'light' || value === 'dark') return value;
  } catch {
    /* 忽略 */
  }
  return 'system';
}

/** @returns {'light' | 'dark'} 当前解析出的实际主题。 */
export function getResolvedTheme() {
  const pref = getThemePreference();
  if (pref === 'light' || pref === 'dark') return pref;
  return window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches
    ? 'dark'
    : 'light';
}

/** @param {'system' | 'light' | 'dark'} pref */
export function applyThemePreference(pref) {
  const resolved = pref === 'system' ? getResolvedTheme() : pref;
  document.documentElement.dataset.theme = resolved;
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', resolved === 'dark' ? '#15120e' : '#f6f1e7');
}

/** @param {'system' | 'light' | 'dark'} pref */
export function setThemePreference(pref) {
  try {
    if (pref === 'system') window.localStorage.removeItem(PREFIX + 'theme');
    else window.localStorage.setItem(PREFIX + 'theme', pref);
  } catch {
    /* 忽略 */
  }
  applyThemePreference(pref);
}

/** 依次循环 system → light → dark → system。@returns {'system'|'light'|'dark'} */
export function cycleThemePreference() {
  const current = getThemePreference();
  const next = THEME_ORDER[(THEME_ORDER.indexOf(current) + 1) % THEME_ORDER.length];
  setThemePreference(next);
  return next;
}

/**
 * 绑定主题切换按钮：渲染当前图标、点击循环切换、系统主题变化时自动跟随。
 * @param {HTMLElement} button
 * @param {{ onChange?: (pref: 'system' | 'light' | 'dark') => void }} [options]
 */
export function setupThemeToggle(button, options = {}) {
  const render = () => {
    const pref = getThemePreference();
    button.innerHTML = THEME_ICONS[pref];
    button.dataset.themePref = pref;
    button.setAttribute('aria-label', `主题：${THEME_LABELS[pref]}（点击切换）`);
    button.title = `主题：${THEME_LABELS[pref]}`;
  };

  render();
  button.addEventListener('click', () => {
    const pref = cycleThemePreference();
    render();
    options.onChange?.(pref);
    document.dispatchEvent(new CustomEvent('cattca:themechange', { detail: { pref } }));
  });

  const mql = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
  if (mql) {
    const onChange = () => {
      if (getThemePreference() === 'system') applyThemePreference('system');
    };
    if (typeof mql.addEventListener === 'function') mql.addEventListener('change', onChange);
    else if (typeof mql.addListener === 'function') mql.addListener(onChange);
  }
}

/* --------------------------------------------------------------------------
   站点公共初始化
   -------------------------------------------------------------------------- */

/** 根据文件名给当前导航项加 aria-current。 */
export function markCurrentNav() {
  const file = window.location.pathname.split('/').pop() || 'index.html';
  document.querySelectorAll('.site-nav__links a').forEach((link) => {
    const href = link.getAttribute('href') || '';
    const name = href.split('/').pop() || '';
    if (name === file) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  });
}

/** 给带 .reveal 的元素加滚动入场动画（尊重 reduced-motion）。 */
export function initReveal() {
  const items = Array.from(document.querySelectorAll('.reveal'));
  if (items.length === 0) return;

  const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  if (reduced || typeof IntersectionObserver !== 'function') {
    items.forEach((item) => item.classList.add('is-visible'));
    return;
  }

  const observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        entry.target.classList.add('is-visible');
        observer.unobserve(entry.target);
      }
    },
    { rootMargin: '0px 0px -8% 0px', threshold: 0.08 }
  );
  items.forEach((item) => observer.observe(item));
}

/**
 * 所有页面都会调用的公共初始化：主题按钮、导航高亮、入场动画、年份。
 */
export function initSite() {
  const toggle = document.querySelector('#theme-toggle');
  if (toggle) setupThemeToggle(/** @type {HTMLElement} */ (toggle));
  markCurrentNav();
  initReveal();
  document.querySelectorAll('[data-year]').forEach((node) => {
    node.textContent = String(new Date().getFullYear());
  });
}

/* --------------------------------------------------------------------------
   Toast
   -------------------------------------------------------------------------- */

/** @type {HTMLElement | null} */
let toastRegion = null;

/** @returns {HTMLElement} */
function ensureToastRegion() {
  if (toastRegion && toastRegion.isConnected) return toastRegion;
  toastRegion = document.createElement('div');
  toastRegion.className = 'toast-region';
  toastRegion.setAttribute('role', 'status');
  toastRegion.setAttribute('aria-live', 'polite');
  document.body.append(toastRegion);
  return toastRegion;
}

/**
 * 弹一条轻提示。
 * @param {string} message
 * @param {{ type?: 'info' | 'success' | 'error', duration?: number }} [options]
 */
export function toast(message, { type = 'info', duration = 2600 } = {}) {
  const region = ensureToastRegion();
  const node = document.createElement('div');
  node.className = `toast${type === 'error' ? ' toast--error' : ''}${type === 'success' ? ' toast--success' : ''}`;
  node.textContent = message;
  region.append(node);

  window.setTimeout(() => {
    node.dataset.leaving = 'true';
    node.addEventListener('animationend', () => node.remove(), { once: true });
    // 兜底：动画被禁用时也能移除。
    window.setTimeout(() => node.remove(), 400);
  }, duration);
}

/* --------------------------------------------------------------------------
   剪贴板 / 文件
   -------------------------------------------------------------------------- */

/**
 * 复制文本到剪贴板（带降级方案）。
 * @param {string} text
 * @returns {Promise<boolean>}
 */
export async function copyText(text) {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    /* 继续走降级方案 */
  }

  try {
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.append(area);
    area.select();
    const ok = document.execCommand('copy');
    area.remove();
    return ok;
  } catch {
    return false;
  }
}

/**
 * 下载文本文件。
 * @param {string} filename
 * @param {string} text
 * @param {string} [mime]
 */
export function downloadText(filename, text, mime = 'text/plain;charset=utf-8') {
  const blob = new Blob([text], { type: mime });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.rel = 'noopener';
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * 让用户选一个文件。
 * @param {string} [accept]
 * @returns {Promise<File | null>}
 */
export function pickFile(accept = '.cattca,.txt,text/plain') {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = accept;
    input.addEventListener('change', () => {
      resolve(input.files && input.files[0] ? input.files[0] : null);
    });
    // 用户取消时不会触发 change；不需要额外处理。
    input.click();
  });
}

/**
 * 读取 File 为文本。
 * @param {File | Blob} file
 * @returns {Promise<string>}
 */
export function readTextFile(file) {
  if (typeof file.text === 'function') return file.text();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(reader.error ?? new Error('读取文件失败'));
    reader.readAsText(file);
  });
}

/* --------------------------------------------------------------------------
   分享链接
   -------------------------------------------------------------------------- */

/**
 * 把文本编码成 URL 安全的 base64（UTF-8）。
 * @param {string} text
 * @returns {string}
 */
export function encodeShare(text) {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return window.btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/**
 * 解码 encodeShare 生成的字符串。
 * @param {string} encoded
 * @returns {string}
 */
export function decodeShare(encoded) {
  const base64 = String(encoded).replace(/-/g, '+').replace(/_/g, '/');
  const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
  const binary = window.atob(padded);
  const bytes = Uint8Array.from(binary, (ch) => ch.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

/* --------------------------------------------------------------------------
   杂项
   -------------------------------------------------------------------------- */

/**
 * 读查询参数。
 * @param {string} name
 * @returns {string | null}
 */
export function getQuery(name) {
  return new URLSearchParams(window.location.search).get(name);
}

/**
 * 防抖。
 * @template {(...args: any[]) => void} F
 * @param {F} fn
 * @param {number} [wait]
 * @returns {((...args: Parameters<F>) => void) & { cancel(): void }}
 */
export function debounce(fn, wait = 300) {
  /** @type {number | undefined} */
  let timer;
  const wrapped = (...args) => {
    window.clearTimeout(timer);
    timer = window.setTimeout(() => fn(...args), wait);
  };
  wrapped.cancel = () => window.clearTimeout(timer);
  return wrapped;
}

/**
 * HTML 转义（用于把纯文本拼进模板字符串）。
 * @param {unknown} value
 * @returns {string}
 */
export function escapeHtml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * 毫秒 → 人类可读（如 1.2s / 3m 05s）。
 * @param {number} ms
 * @returns {string}
 */
export function formatDuration(ms) {
  if (!Number.isFinite(ms) || ms < 0) return '—';
  if (ms < 1000) return `${Math.round(ms)}ms`;
  const seconds = ms / 1000;
  if (seconds < 60) return `${seconds.toFixed(1)}s`;
  const minutes = Math.floor(seconds / 60);
  return `${minutes}m ${String(Math.floor(seconds % 60)).padStart(2, '0')}s`;
}

/**
 * 按显示宽度截断文本（中文按 2 计）。
 * @param {string} text
 * @param {number} max
 * @returns {string}
 */
export function truncate(text, max = 80) {
  const value = String(text);
  let width = 0;
  let out = '';
  for (const ch of value) {
    width += /[\u2e80-\u9fff\uff00-\uffef]/.test(ch) ? 2 : 1;
    if (width > max) return `${out}…`;
    out += ch;
  }
  return out;
}

/**
 * 简易 HTML 标签清洗（只用于展示用户剧本里的文本，避免注入）。
 * @param {string} html
 * @returns {string}
 */
export function stripTags(html) {
  const div = document.createElement('div');
  div.innerHTML = String(html);
  return div.textContent || '';
}
