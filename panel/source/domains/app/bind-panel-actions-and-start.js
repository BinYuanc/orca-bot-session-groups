runtimePorts.closeChoice = closeChoice;
runtimePorts.draw = renderPanel;
runtimePorts.renderDecor = renderHeaderDecor;
bots.addEventListener(
  'wheel',
  (e) => {
    if (Math.abs(e.deltaY) > Math.abs(e.deltaX) && bots.scrollWidth > bots.clientWidth) {
      e.preventDefault();
      bots.scrollLeft += e.deltaY;
    }
  },
  { passive: false },
);
$('style-toggle').onclick = () => setBannerStyle(bannerStyle === 'pixel' ? 'art' : 'pixel');
$('theme-toggle').onclick = toggleTheme;
$('pixel-robot').onclick = greetRobot;
syncTheme();
renderDecor();
syncBannerStyle();
document.addEventListener('visibilitychange', () => {
  if (document.hidden) stopSkyFx();
  else startSkyFx();
});
$('bento-toggle').onclick = () => {
  if (!busy) toggleBento();
};
$('jump').onclick = () => {
  if (!busy) goJump();
};
setInterval(() => {
  if (!document.hidden && !busy) refreshStatus();
}, 45000);
$('add').append(icon('plus'));
$('options').append(icon('sliders'));
$('options').onclick = (e) => {
  if (!busy) openHeaderMenu(e);
};
$('add').onclick = () => {
  if (!busy && view) {
    hiddenMode = false;
    settingsMode = '';
    topMenu = false;
    organizing = false;
    marked.clear();
    form('create', null);
  }
};
boot();
