let statusRefreshStartedAt = 0,
  statusPaintPending = false;
function updateStatus() {
  statusPaintPending = true;
  if (document.hidden) return;
  renderDecor();
  if (sortDrag) return;
  if (
    !view ||
    busy ||
    settingsMode ||
    hiddenMode ||
    jumpMode ||
    aboutMode ||
    edit ||
    menu ||
    choice ||
    groupMenu ||
    topMenu ||
    organizing
  )
    return;
  statusPaintPending = false;
  if (reminderMode) {
    drawReminderPage();
    return;
  }
  if (bentoMode) {
    const top = list.scrollTop;
    drawBento();
    list.scrollTop = top;
    return;
  }
  const anchor = visibleAnchor(),
    row =
      anchor && [...list.querySelectorAll('[data-chat]')].find((e) => e.dataset.chat === anchor.chat),
    top = row?.getBoundingClientRect().top;
  drawWaiting();
  for (const e of list.querySelectorAll('.row[data-chat]')) {
    const b = e.querySelector('.open');
    if (b) stampStatus(b, current, e.dataset.chat);
  }
  for (const e of list.querySelectorAll('.pinned[data-homechat]')) {
    const b = e.querySelector('.home-open');
    if (b) stampStatus(b, current, e.dataset.homechat);
  }
  syncGroupIndicators();
  syncFlowLines();
  if (row && typeof top === 'number') list.scrollTop += row.getBoundingClientRect().top - top;
}
async function refreshStatus(force = false) {
  if (refreshing || !view || document.hidden || aboutMode) return;
  refreshing = true;
  statusRefreshStartedAt = Date.now();
  const run = ++statusEpoch,
    scope = current;
  if (!statusFresh()) updateStatus();
  try {
    const snap = await api('status', { force });
    if (run !== statusEpoch) return;
    knownHiddenByBot.clear();
    statusSnap = snap;
    if (scope === current && !pendingBot) decorScope = current;
  } catch {
    if (run === statusEpoch) statusSnap = { failed: true, at: Date.now() };
  } finally {
    if (run === statusEpoch) {
      refreshing = false;
      updateStatus();
      runtimePorts.statusRefreshSettled();
    }
  }
}
