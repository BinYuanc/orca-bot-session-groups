function startSkyFx() {
  if (skyRaf || motionMedia.matches || bannerStyle !== 'pixel' || document.hidden) return;
  const tick = (now) => {
    skyRaf = 0;
    if (bannerStyle !== 'pixel' || motionMedia.matches || document.hidden) return;
    const c = $('pixel-sky-canvas');
    if (!c) return;
    const mode = decorScene || resolveScene(prefs.scene, Date.now());
    const bgHex = themeValue() === 'dark' ? '#131625' : '#ffffff';
    if (skyRenderedKey !== mode + '|' + bgHex) paintPixelSky(mode, c);
    const ctx = c.getContext('2d');
    // Soft tower beacon redraw in-place
    const pulse = 0.45 + 0.55 * (0.5 + 0.5 * Math.sin(now / 680));
    ctx.fillStyle = mode === 'day' ? '#ff7056' : mode === 'dusk' ? '#ffdd85' : '#ff9172';
    ctx.globalAlpha = pulse;
    ctx.fillRect(skyTower.x, skyTower.y, 1, 2);
    ctx.globalAlpha = 1;
    skyRaf = requestAnimationFrame(tick);
  };
  skyRaf = requestAnimationFrame(tick);
}
function stopSkyFx() {
  if (skyRaf) {
    cancelAnimationFrame(skyRaf);
    skyRaf = 0;
  }
}
function syncBannerStyle() {
  const hero = $('pixel-header'),
    sb = $('style-toggle');
  if (hero) hero.dataset.bannerStyle = bannerStyle;
  if (sb) {
    sb.replaceChildren(icon(bannerStyle === 'pixel' ? 'image' : 'sparkles'));
    const tip =
      bannerStyle === 'pixel' ? '头图风格：像素星空（点击切换插画）' : '头图风格：插画天空（点击切换像素）';
    sb.dataset.tip = tip;
    sb.setAttribute('aria-label', tip);
  }
  if (bannerStyle === 'pixel') {
    paintPixelSky(decorScene || resolveScene(prefs.scene, Date.now()));
    startSkyFx();
  } else stopSkyFx();
}
function setBannerStyle(next) {
  bannerStyle = next === 'art' ? 'art' : 'pixel';
  try {
    localStorage.setItem('orca-banner-style', bannerStyle);
  } catch {}
  syncBannerStyle();
  const preview = list?.querySelector('.scene-preview');
  if (preview) {
    preview.dataset.bannerStyle = bannerStyle;
    if (bannerStyle === 'pixel') {
      const cv = preview.querySelector('.pixel-sky-canvas');
      if (cv) paintPixelSky(preview.dataset.scene || resolveScene(settingsDraft?.scene), cv);
    }
  }
}
