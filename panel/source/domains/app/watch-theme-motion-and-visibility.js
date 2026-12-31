function sceneTick() {
  if (!document.hidden) renderDecor();
}

themeMedia.addEventListener('change', () => {
  if (prefs.theme !== 'dark' && prefs.theme !== 'light') {
    syncTheme();
    renderDecor();
  }
});
motionMedia.addEventListener('change', () => {
  decorScope = '';
  decorTracker?.reset();
  renderDecor();
  if (!motionMedia.matches && !document.hidden) refreshStatus();
});
const syncWindowMotion = () => {
  document.documentElement.dataset.windowActive = String(!document.hidden);
};
syncWindowMotion();
document.addEventListener('visibilitychange', () => {
  syncWindowMotion();
  if (document.hidden) stopGreet();
  decorScope = '';
  decorTracker?.reset();
  stopMeteor();
  renderDecor();
  if (!document.hidden) refreshStatus();
});
setInterval(sceneTick, 30000);
