function renderHeaderDecor() {
  const hero = $('pixel-header'),
    robot = $('pixel-robot');
  if (!hero || !robot) return;
  const visible =
      !!view && !document.hidden && !pendingBot && document.documentElement.dataset.secondary !== 'true',
    now = Date.now(),
    result = decorTracker?.sample(statusSnap, {
      activeBot: current,
      visible: visible && decorScope === current,
      reduced: motionMedia.matches,
      now,
    }) || { scene: { 6: 'sunrise' }[new Date(now).getHours()] || 'day', mood: 'idle', meteor: false };
  hero.dataset.active = String(visible);
  const scene = resolveScene(prefs.scene, now);
  if (decorScene !== scene) {
    decorScene = scene;
    hero.dataset.scene = decorScene;
    hero.setAttribute('aria-label', sceneLabels[decorScene] || '');
    skyRenderedKey = '';
    if (typeof syncBannerStyle === 'function') syncBannerStyle();
    stopTitle();
    syncTitle(visible);
  }
  if (decorMood !== result.mood) {
    decorMood = result.mood;
    robot.dataset.mood = decorMood;
    robot.setAttribute('aria-label', moodLabels[decorMood] + '；点击打招呼');
    robot.title = moodLabels[decorMood] + ' · 点击打招呼';
  }
  syncRobotAvatar(result.mood, visible);
  refreshWaitingRelay(visible, motionMedia.matches);
  if (!visible || motionMedia.matches) {
    stopMeteor();
    return;
  }
  if (result.meteor) {
    const el = $('pixel-meteor');
    stopMeteor();
    el.dataset.active = 'true';
    meteorTimeout = setTimeout(stopMeteor, 950);
  }
}
