runtimePorts.closeChoice = closeChoice;
runtimePorts.draw = renderPanel;
runtimePorts.renderDecor = renderHeaderDecor;
runtimePorts.statusRefreshSettled = liveStatusSettled;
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
$('bento-toggle').onclick = () => {
  if (!busy) toggleBento();
};
$('jump').onclick = () => {
  if (!busy) goJump();
};
syncLiveRefreshVisibility();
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
