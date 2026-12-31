let flowLines = (() => {
  try {
    return localStorage.getItem('orca-flow-lines') !== 'false';
  } catch {
    return true;
  }
})();
const flowMotionLimit = 8;
const flowRunningRows = new Set(),
  flowVisibleRows = new Set(),
  flowGlints = new Map();
let flowRowOrder = [],
  flowObserver = null,
  flowExpiryTimer = null,
  flowExpirySnapshot = null;
let flowTreeEnabled = false,
  flowMotionEnabled = false;

function flowTreeActive() {
  return (
    flowLines &&
    !!view &&
    !document.hidden &&
    !pendingBot &&
    !settingsMode &&
    !hiddenMode &&
    !jumpMode &&
    !reminderMode &&
    !aboutMode &&
    !bentoMode &&
    document.documentElement.dataset.secondary !== 'true' &&
    document.documentElement.dataset.navigating !== 'true' &&
    statusFresh()
  );
}
function flowMotionActive() {
  return flowTreeActive() && !sortDrag && !motionMedia.matches && typeof IntersectionObserver === 'function';
}
function clearFlowGlints() {
  for (const dot of flowGlints.values()) dot.remove();
  flowGlints.clear();
}
function stopFlowObserver() {
  flowObserver?.disconnect();
  flowObserver = null;
  flowVisibleRows.clear();
  clearFlowGlints();
}
function stopFlowExpiry() {
  if (flowExpiryTimer !== null) clearTimeout(flowExpiryTimer);
  flowExpiryTimer = null;
  flowExpirySnapshot = null;
}
function resetFlowTree() {
  stopFlowObserver();
  stopFlowExpiry();
  for (const row of flowRunningRows) delete row.dataset.flowRunning;
  flowRunningRows.clear();
  flowRowOrder = [];
}

function setFlowLines(on) {
  flowLines = !!on;
  document.documentElement.dataset.flow = String(flowLines);
  try {
    localStorage.setItem('orca-flow-lines', String(flowLines));
  } catch {}
  syncFlowLines();
}

// Browser-native viewport observations avoid synchronous row geometry reads.
// Keep only eight single glints alive: selected > first per group > other visible rows.
function selectFlowGlints() {
  if (!flowMotionActive()) {
    stopFlowObserver();
    return;
  }
  const candidates = flowRowOrder.filter((row) => flowVisibleRows.has(row) && flowRunningRows.has(row));
  const chosen = new Set(),
    grouped = new Set();
  const add = (row) => {
    if (chosen.size >= flowMotionLimit || chosen.has(row)) return;
    chosen.add(row);
    grouped.add(row.parentElement);
  };
  for (const row of candidates) if (row.classList.contains('selected')) add(row);
  for (const row of candidates) if (!grouped.has(row.parentElement)) add(row);
  for (const row of candidates) add(row);
  for (const [row, dot] of flowGlints) {
    if (!chosen.has(row)) {
      dot.remove();
      flowGlints.delete(row);
    }
  }
  for (const row of chosen) {
    if (flowGlints.has(row)) continue;
    const dot = tag('span', 'flow-glint');
    dot.setAttribute('aria-hidden', 'true');
    // Stagger by the target identity, not list index, so reorder/scroll does not churn animation.
    let phase = 0;
    for (const ch of row.dataset.chat || '') phase = (phase * 31 + ch.charCodeAt(0)) | 0;
    dot.style.setProperty('--flow-delay', -((phase >>> 0) % 3600) + 'ms');
    row.append(dot);
    flowGlints.set(row, dot);
  }
}

function createFlowObserver() {
  const observer = new IntersectionObserver(
    (entries) => {
      // Queued callbacks from a departed page/disabled observer cannot resurrect animations.
      if (flowObserver !== observer || !flowMotionActive()) return;
      for (const entry of entries) {
        const row = entry.target;
        if (!flowRunningRows.has(row) || !row.isConnected) continue;
        if (entry.isIntersecting && entry.intersectionRatio >= 0.4) flowVisibleRows.add(row);
        else flowVisibleRows.delete(row);
      }
      selectFlowGlints();
    },
    { root: list, threshold: [0.4] },
  );
  flowObserver = observer;
  for (const row of flowRunningRows) observer.observe(row);
}

// One-shot expiry prevents stale activity from staying animated if a status request hangs.
// Ordinary updates cancel/replace it; this does not request data or poll.
function scheduleFlowExpiry() {
  if (flowExpirySnapshot === statusSnap && flowExpiryTimer !== null) return;
  stopFlowExpiry();
  if (!flowRunningRows.size || !statusFresh()) return;
  flowExpirySnapshot = statusSnap;
  const snap = statusSnap;
  flowExpiryTimer = setTimeout(() => {
    flowExpiryTimer = null;
    flowExpirySnapshot = null;
    if (statusSnap === snap) syncFlowLines();
  }, Math.max(1, snap.at + 90001 - Date.now()));
}

function syncFlowLines() {
  const root = document.documentElement;
  if (root.dataset.flow !== String(flowLines)) root.dataset.flow = String(flowLines);
  flowTreeEnabled = flowTreeActive();
  flowMotionEnabled = flowMotionActive();
  if (!list || !flowTreeEnabled) {
    resetFlowTree();
    return;
  }
  // Only mounted rows are inspected; virtual windows never make logical rows DOM nodes.
  const order = [];
  for (const row of list.querySelectorAll('section.g:not([data-closed=true]) > .row[data-chat]')) {
    if (statusFor(current, row.dataset.chat)?.state === 'working') order.push(row);
  }
  const next = new Set(order);
  for (const row of flowRunningRows) {
    if (!next.has(row)) {
      flowObserver?.unobserve(row);
      flowVisibleRows.delete(row);
      const dot = flowGlints.get(row);
      dot?.remove();
      flowGlints.delete(row);
      delete row.dataset.flowRunning;
      flowRunningRows.delete(row);
    }
  }
  for (const row of order) {
    if (flowRunningRows.has(row)) continue;
    flowRunningRows.add(row);
    row.dataset.flowRunning = 'true';
    flowObserver?.observe(row);
  }
  flowRowOrder = order;
  if (!flowRunningRows.size) {
    stopFlowObserver();
    stopFlowExpiry();
    return;
  }
  scheduleFlowExpiry();
  if (!flowMotionActive()) {
    stopFlowObserver();
    return;
  }
  if (!flowObserver) createFlowObserver();
  selectFlowGlints();
}

// Modes can change before normal tree/status rendering; stop immediately and
// release old DOM references. Scrolling itself is handled by the browser observer.
new MutationObserver(() => {
  if (flowTreeEnabled !== flowTreeActive() || flowMotionEnabled !== flowMotionActive())
    syncFlowLines();
}).observe(document.documentElement, {
  attributes: true,
  attributeFilter: ['data-secondary', 'data-bento', 'data-navigating', 'data-interaction-locked'],
});
document.addEventListener('visibilitychange', syncFlowLines);
motionMedia.addEventListener('change', syncFlowLines);
