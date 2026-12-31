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
  }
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
