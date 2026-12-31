// One event-driven header surface for the same verified waits as the existing queue.
// Snapshot tokens authorize dismissals; waitEpisode identifies new work across refreshes.
const waitingRelay = {
  snap: null,
  at: 0,
  baseline: false,
  seen: new Map(),
  rows: [],
  target: null,
  visible: false,
  reduced: false,
  opening: false,
  pulse: null,
  rendered: '',
};
const relayKey = (row) => JSON.stringify([row.bot, row.id]);

function relaySnapshotFresh(snap) {
  return (
    snap === statusSnap &&
    statusFresh() &&
    Number.isSafeInteger(snap?.at) &&
    snap.at <= Date.now() &&
    snap.at >= waitingRelay.at &&
    Array.isArray(snap.bots)
  );
}

function relayConfirmed(row) {
  return (
    row.state === 'needs' &&
    row.dismissed === false &&
    typeof row.bot === 'string' &&
    !!row.bot &&
    typeof row.id === 'string' &&
    !!row.id &&
    typeof row.dismissToken === 'string' &&
    !!row.dismissToken &&
    ((Number.isSafeInteger(row.needsCount) && row.needsCount > 0) || row.waiting === true)
  );
}

function stopWaitingRelayPulse() {
  waitingRelay.pulse?.cancel();
  waitingRelay.pulse = null;
}

function syncWaitingRelayButtons(locked = busy) {
  const disabled = locked || waitingRelay.opening || !waitingRelay.visible || !waitingRelay.target;
  for (const id of ['waiting-relay-open', 'waiting-relay-dismiss']) {
    const el = $(id);
    if (el && el.disabled !== disabled) el.disabled = disabled;
  }
}

function paintWaitingRelay() {
  const state = waitingRelay, wrap = $('waiting-relay');
  if (!wrap) return;
  const row = state.visible && relaySnapshotFresh(state.snap) ? state.target : null;
  if (!row) {
    if (!wrap.hidden) wrap.hidden = true;
    state.rendered = '';
    stopWaitingRelayPulse();
    syncWaitingRelayButtons();
    return;
  }
  const title = row.home ? '主聊天' : row.title || '未命名会话',
    label = row.botName + ' · ' + title,
    sig = JSON.stringify([row.bot, row.id, label]);
  if (state.rendered !== sig) {
    const open = $('waiting-relay-open'), dismiss = $('waiting-relay-dismiss');
    $('waiting-relay-name').textContent = title;
    open.title = '打开待你接力：' + label;
    open.setAttribute('aria-label', open.title);
    dismiss.title = '收起本次提醒（原待办保留）：' + label;
    dismiss.setAttribute('aria-label', dismiss.title);
    state.rendered = sig;
  }
  if (wrap.hidden) wrap.hidden = false;
  syncWaitingRelayButtons();
}

function refreshWaitingRelay(visible, reduced, snap = statusSnap) {
  const state = waitingRelay;
  state.visible = !!visible;
  state.reduced = !!reduced;
  if (!state.visible || state.reduced) stopWaitingRelayPulse();
  let newEpisode = null;
  if (!relaySnapshotFresh(snap)) {
    state.snap = null;
    state.rows = [];
    state.target = null;
    paintWaitingRelay();
    return;
  }
  if (snap !== state.snap) {
    state.snap = snap;
    state.at = snap.at;
    // Reuse the status projection, without re-reading on theme/scene rerenders.
    const waits = waitingRows(), confirmed = waits.filter(relayConfirmed);
    const fresh = [];
    for (const row of confirmed) {
      const key = relayKey(row), episode = row.waitEpisode;
      if (typeof episode === 'string' && episode) {
        if (state.baseline && state.seen.get(key) !== episode) fresh.push(row);
        state.seen.set(key, episode);
      }
    }
    // A dismissed episode is intentionally remembered; restoring it is not new work.
    for (const row of waits) {
      if (row.dismissed === true && typeof row.waitEpisode === 'string' && row.waitEpisode)
        state.seen.set(relayKey(row), row.waitEpisode);
    }
    state.rows = confirmed;
    const previous = state.target && relayKey(state.target);
    state.target = (previous && confirmed.find((row) => relayKey(row) === previous)) || confirmed[0] || null;
    state.baseline = true;
    // Put real new work first, but never move the target in an in-flight open.
    if (fresh.length && state.visible && !state.opening) {
      state.target = fresh[0];
      newEpisode = state.target;
    }
  }
  paintWaitingRelay();
  if (newEpisode && !state.reduced) {
    const dot = $('waiting-relay-dot');
    stopWaitingRelayPulse();
    // The animation is a bounded compositor pulse; no JS timer or polling loop.
    if (dot?.animate) {
      const run = dot.animate(
        [{ transform: 'scale(1)' }, { transform: 'scale(1.45)', offset: 0.35 }, { transform: 'scale(1)' }],
        { duration: 520, easing: 'ease-out', iterations: 1 },
      );
      state.pulse = run;
      run.onfinish = () => {
        if (state.pulse === run) state.pulse = null;
      };
    }
  }
}

function currentWaitingRelayTarget() {
  const state = waitingRelay;
  if (busy || !state.visible || state.opening || !relaySnapshotFresh(state.snap)) {
    if (!relaySnapshotFresh(state.snap)) paintWaitingRelay();
    return null;
  }
  return state.target;
}

async function openWaitingRelayTarget() {
  const row = currentWaitingRelayTarget();
  if (!row) return;
  const state = waitingRelay, key = relayKey(row);
  state.opening = true;
  syncWaitingRelayButtons();
  try {
    const opened = await openExternalTarget(row);
    // Only verified open success may advance. A failed open leaves its prompt in place.
    if (opened && state.target && relayKey(state.target) === key && state.rows.length > 1) {
      const index = state.rows.findIndex((entry) => relayKey(entry) === key);
      state.target = state.rows[(index + 1) % state.rows.length];
    }
  } finally {
    state.opening = false;
    paintWaitingRelay();
  }
}
async function dismissWaitingRelayTarget() {
  const row = currentWaitingRelayTarget();
  if (row) await changeReminder(row, false);
}

// Native controls keep keyboard navigation predictable without another global shortcut.
$('waiting-relay-open')?.addEventListener('click', openWaitingRelayTarget);
$('waiting-relay-dismiss')?.addEventListener('click', dismissWaitingRelayTarget);
