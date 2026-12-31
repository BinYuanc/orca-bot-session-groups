function renderPanel() {
  document.documentElement.dataset.flow = String(flowPreference().enabled);
  document.documentElement.dataset.runningIconMotion = String(prefs.runningIconMotion !== false);
  document.documentElement.dataset.density = prefs.density;
  document.documentElement.dataset.settings = String(!!settingsMode);
  document.documentElement.dataset.secondary = String(
    !!settingsMode || hiddenMode || jumpMode || reminderMode || aboutMode,
  );
  document.documentElement.dataset.bento = String(
    bentoMode && !settingsMode && !hiddenMode && !jumpMode && !reminderMode && !aboutMode,
  );
  syncTheme();
  renderDecor();
  syncTitle(document.documentElement.dataset.secondary !== 'true' && !!view);
  $('bento-toggle').replaceChildren(
    icon(bentoMode ? 'right' : 'grid'),
    tag('span', '', bentoMode ? '会话树' : '总览'),
  );
  $('bento-toggle').setAttribute('aria-pressed', String(bentoMode));
  $('bento-toggle').setAttribute('aria-label', bentoMode ? '返回会话树' : 'Bento 总览');
  $('bento-toggle').title = bentoMode ? '返回会话树' : '总览';
  const mode = jumpMode
      ? 'jump'
      : settingsMode ||
        (hiddenMode
          ? 'hidden'
          : reminderMode
            ? 'reminders'
            : aboutMode
              ? 'about'
              : bentoMode
                ? 'bento'
                : 'main'),
    keepTop = lastDrawMode === mode && lastDrawBot === current ? list.scrollTop : 0;
  lastDrawMode = mode;
  lastDrawBot = current;
  drawTop();
  drawBots();
  drawUndo();
  stopAbout();
  resetVirtualSessionWindows();
  list.replaceChildren();
  editor.replaceChildren();
  if (!view) return;
  if (!bridgeStarted) {
    bridgeStarted = true;
    refreshBridgeInfo();
  }
  if (jumpMode) {
    drawJump();
    list.scrollTop = keepTop;
    return;
  }
  if (settingsMode) {
    settingsPage();
    list.scrollTop = keepTop;
    return;
  }
  if (hiddenMode) {
    drawHidden();
    list.scrollTop = keepTop;
    return;
  }
  if (reminderMode) {
    drawReminderPage();
    list.scrollTop = keepTop;
    return;
  }
  if (aboutMode) {
    drawAbout();
    list.scrollTop = keepTop;
    return;
  }
  if (bentoMode) {
    drawBento();
    list.scrollTop = keepTop;
    return;
  }
  drawEditor();
  const { visible, groups, byGroup } = sessionTreeLayout();
  for (const h of visible.filter((c) => c.home)) {
    const home = drawHome(h);
    sessionHomeRenderKeys.set(home, JSON.stringify(h));
  }
  drawWaiting();
  if (organizing) drawBulk(groups);
  for (const g of groups)
    list.append(renderSessionGroup(g, orderedRows(byGroup.get(g.id) || [], g), groups));
  list.scrollTop = keepTop;
  syncVirtualSessionWindows(false);
  syncGroupIndicators();
  syncFlowLines();
}
