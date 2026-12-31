const themeMedia = matchMedia('(prefers-color-scheme: dark)'),
  motionMedia = matchMedia('(prefers-reduced-motion: reduce)'),
  initialHostTheme = document.documentElement.classList.contains('dark')
    ? 'dark'
    : document.documentElement.classList.contains('light')
      ? 'light'
      : null;
let appliedTheme = '',
  decorScene = '',
  decorMood = '',
  decorScope = '',
  meteorTimeout = null,
  decorTracker = globalThis.PixelState?.createTracker();
function themeValue() {
  return prefs.theme === 'dark' || prefs.theme === 'light'
    ? prefs.theme
    : initialHostTheme || (themeMedia.matches ? 'dark' : 'light');
}
function syncTheme() {
  const value = themeValue();
  if (appliedTheme === value) return;
  appliedTheme = value;
  document.documentElement.classList.toggle('dark', value === 'dark');
  document.documentElement.classList.toggle('light', value === 'light');
  document.documentElement.dataset.pixelTheme = value;
  const e = $('theme-toggle');
  if (e) {
    e.replaceChildren(icon(value === 'dark' ? 'sun' : 'moon'));
    const label = value === 'dark' ? '切换浅色主题' : '切换深色主题';
    e.title = label;
    e.setAttribute('aria-label', label);
  }
  skyRenderedKey = '';
  if (typeof syncBannerStyle === 'function') syncBannerStyle();
}
async function toggleTheme() {
  if (busy || !view) return;
  const source = view,
    bot = current,
    ticket = serial,
    live = () => view === source && current === bot && serial === ticket;
  lock(true);
  try {
    const next = await api('saveSettings', {
      preferences: { ...prefs, theme: themeValue() === 'dark' ? 'light' : 'dark' },
      basePreferences: prefs,
    });
    if (live() && next) {
      prefs = next;
      syncTheme();
      renderDecor();
      say('主题已保存', false, true);
    }
  } catch (e) {
    if (live()) say(e.message || '主题切换未保存', true);
  } finally {
    if (live()) lock(false);
  }
}
