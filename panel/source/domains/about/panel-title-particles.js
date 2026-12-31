function stopTitle() {
  if (titleLazy !== null) {
    clearTimeout(titleLazy);
    titleLazy = null;
  }
  if (titleCleanup) {
    titleCleanup();
    titleCleanup = null;
  }
  titleActive = false;
}
function syncTitle(visible) {
  const title = $('panel-title'),
    text = prefs.aboutText || '会话分组';
  if (!title) return;
  if (titleText !== text) {
    stopTitle();
    titleText = text;
    title.querySelector('.title-plain').textContent = text;
    title.setAttribute('aria-label', text);
  }
  if (!visible) {
    stopTitle();
    return;
  }
  if (titleActive || titleLazy !== null) return;
  titleLazy = setTimeout(() => {
    titleLazy = null;
    if (document.hidden || document.documentElement.dataset.secondary === 'true') return;
    titleActive = true;
    titleCleanup = startParticles(title, titleText, true) || null;
  }, 80);
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden) stopTitle();
  else syncTitle(document.documentElement.dataset.secondary !== 'true');
});
