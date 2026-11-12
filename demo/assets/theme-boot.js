/**
 * 主题引导脚本（经典 script，同步加载于 <head> 中）。
 *
 * 在首屏绘制前就确定 `data-theme`，避免浅色/深色主题闪烁。
 * 优先级：URL `?theme=light|dark` > localStorage 偏好 > 系统偏好。
 */
(function bootTheme() {
  var root = document.documentElement;
  try {
    var fromUrl = new URLSearchParams(window.location.search).get('theme');
    if (fromUrl === 'light' || fromUrl === 'dark') {
      root.dataset.theme = fromUrl;
      return;
    }
    var pref = window.localStorage.getItem('cattca.theme');
    if (pref === 'light' || pref === 'dark') {
      root.dataset.theme = pref;
      return;
    }
    var mql = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
    root.dataset.theme = mql && mql.matches ? 'dark' : 'light';
  } catch (error) {
    root.dataset.theme = 'light';
  }
})();
