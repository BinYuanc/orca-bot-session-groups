// Visible-panel refresh. Independent membership and adaptive status clocks; neither overlaps itself.
let liveRefreshTimer = 0,
  liveDirectoryReading = false,
  liveStatusTimer = 0,
  liveStatusDirty = false,
  liveVisibilityEpoch = 0;
const liveRefreshMs = 5000,
  idleStatusMs = 20000;

function canSyncNativeDirectory() {
  return (
    !!view &&
    !busy &&
    !restoring &&
    !document.hidden &&
    !pendingBot &&
    !sortDrag &&
    !drag &&
    !edit &&
    !menu &&
    !choice &&
    !groupMenu &&
    !topMenu &&
    !organizing &&
    !settingsMode &&
    !jumpMode &&
    !hiddenMode &&
    !reminderMode &&
    !aboutMode
  );
}
async function refreshNativeDirectory() {
  if (liveDirectoryReading || !canSyncNativeDirectory()) return false;
  liveDirectoryReading = true;
  const source = view,
    bot = current,
    ticket = serial,
    epoch = liveVisibilityEpoch;
  try {
    const v = await api('view', { bot });
    if (
      !canSyncNativeDirectory() ||
      view !== source ||
      current !== bot ||
      serial !== ticket ||
      epoch !== liveVisibilityEpoch ||
      !Array.isArray(v?.chats)
    )
      return false;
    if (JSON.stringify(source.chats) === JSON.stringify(v.chats)) return false;
    // Native membership is separate from plugin edits. Never apply an unrelated preference or revision
    // from a directory read; MCP/config changes still use their existing authoritative paths.
    view = { ...source, chats: v.chats };
    // A rendering exception must not leave a partly applied view that never retries.
    try {
      if (bentoMode) drawBots();
      else syncNativeSessionTree();
      viewCache.set(bot, structuredClone(view));
    } catch {
      view = source;
      draw();
      return false;
    }
    return true;
  } catch {
    return false; // Keep last known good membership, retry at the next tick.
  } finally {
    liveDirectoryReading = false;
  }
}
function scheduleLiveStatus(delay) {
  if (liveStatusTimer) clearTimeout(liveStatusTimer);
  liveStatusTimer = 0;
  if (document.hidden || !view) return;
  const snap = statusSnap,
    active = !snap || snap.failed || snap.summary?.working > 0 || snap.summary?.needs > 0,
    interval = liveStatusDirty ? 2500 : active ? liveRefreshMs : idleStatusMs;
  // Anchor to the actual last attempt, including manual refresh and Bot navigation. The
  // minimum delay avoids an immediate retry storm when the native status read is slow.
  liveStatusTimer = setTimeout(
    () => {
      liveStatusTimer = 0;
      if (document.hidden || !view) return;
      if (busy || refreshing || aboutMode) {
        scheduleLiveStatus(1000);
        return;
      }
      liveStatusDirty = false;
      refreshStatus(true);
    },
    delay ?? Math.max(1000, interval - (Date.now() - statusRefreshStartedAt)),
  );
}
function liveStatusSettled() {
  if (liveStatusDirty && view && statusCoversDirectory(current, view.chats)) liveStatusDirty = false;
  scheduleLiveStatus();
}
async function liveRefreshTick(force = false) {
  if (document.hidden || !view) return;
  if (force) {
    if (!busy && !refreshing && !aboutMode) refreshStatus(true);
    else scheduleLiveStatus(1000);
  }
  const changed = await refreshNativeDirectory();
  if (document.hidden) return;
  if (changed && !statusCoversDirectory(current, view.chats)) {
    liveStatusDirty = true;
    if (!busy && !refreshing && !aboutMode) {
      // A new native session can turn an otherwise idle Bot busy. Respect the worker's
      // 2.5s force-cache window and avoid requesting the exact same stale snapshot.
      scheduleLiveStatus(Math.max(0, 2500 - (Date.now() - statusRefreshStartedAt)));
    }
  }
  if (canSyncNativeDirectory()) {
    if (statusPaintPending) updateStatus();
    if (!bentoMode) syncActivityTimes();
  }
}
function statusCoversDirectory(bot, chats) {
  const scope = statusSnap?.bots?.find((b) => b.bot === bot);
  if (!statusFresh() || !scope?.chatComplete || scope.chats.length !== chats.length) return false;
  const known = new Map(scope.chats.map((c) => [c.id, c]));
  return chats.every((c) => {
    const k = known.get(c.id);
    return (
      !!k &&
      k.lastActivityAt === c.lastActivityAt &&
      k.home === c.home &&
      k.title === c.title.slice(0, 240)
    );
  });
}
function syncLiveRefreshVisibility() {
  liveVisibilityEpoch++;
  if (liveRefreshTimer) clearInterval(liveRefreshTimer);
  if (liveStatusTimer) clearTimeout(liveStatusTimer);
  liveStatusTimer = 0;
  liveRefreshTimer = 0;
  if (document.hidden) return;
  liveRefreshTimer = setInterval(liveRefreshTick, liveRefreshMs);
  if (view) liveRefreshTick(true);
}
