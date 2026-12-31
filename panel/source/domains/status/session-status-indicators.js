// The current snapshot is immutable by convention; all updates replace statusSnap.
let statusIndexSource = null;
let statusIndex = new Map();
function statusFresh() {
  const age = Date.now() - statusSnap?.at;
  return !!statusSnap && !statusSnap.failed && age >= 0 && age <= 90000 && Array.isArray(statusSnap.bots);
}
function statusFor(bot, id) {
  if (!statusFresh()) {
    if (statusIndexSource !== null) {
      statusIndexSource = null;
      statusIndex = new Map();
    }
    return null;
  }
  if (statusIndexSource !== statusSnap) {
    const index = new Map();
    for (const entry of statusSnap.bots) {
      if (index.has(entry.bot)) continue;
      const chats = new Map();
      for (const chat of entry.chats) if (!chats.has(chat.id)) chats.set(chat.id, chat);
      index.set(entry.bot, chats);
    }
    statusIndexSource = statusSnap;
    statusIndex = index;
  }
  return statusIndex.get(bot)?.get(id);
}
const stateLabels = { needs: '等你', working: '运行中', done: '已完成', idle: '空闲', unknown: '状态未确认' };
// A single native observer watches only mounted working glyphs. No per-frame JS,
// no animation for offscreen glyphs, and no detached-node references on redraw.
let runningIconObserver = null,
  runningIconCleanup = null;
const observedRunningIcons = new Set();
function watchRunningIcon(wave) {
  if (typeof IntersectionObserver !== 'function') return;
  if (!runningIconObserver) {
    const observer = new IntersectionObserver((entries) => {
      if (runningIconObserver !== observer) return;
      for (const e of entries) {
        if (observedRunningIcons.has(e.target))
          e.target.dataset.motionVisible = String(e.isIntersecting && e.intersectionRatio > 0);
      }
    });
    runningIconObserver = observer;
    runningIconCleanup = new MutationObserver(() => {
      for (const node of observedRunningIcons) {
        if (!node.isConnected) {
          observer.unobserve(node);
          observedRunningIcons.delete(node);
        }
      }
      if (!observedRunningIcons.size) {
        observer.disconnect();
        runningIconObserver = null;
        runningIconCleanup.disconnect();
        runningIconCleanup = null;
      }
    });
    runningIconCleanup.observe(list, { childList: true, subtree: true });
  }
  observedRunningIcons.add(wave);
  runningIconObserver.observe(wave);
}
function statusGlyph(state) {
  if (state === 'working') {
    const wave = tag('span', 'status-wave');
    wave.setAttribute('aria-hidden', 'true');
    for (let n = 0; n < 3; n++) wave.append(tag('i'));
    watchRunningIcon(wave);
    return wave;
  }
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 20 20');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('class', 'status-glyph');
  if (state === 'needs')
    svg.innerHTML =
      '<path d="M10 2.4a7.1 7.1 0 0 1 7.1 7.1c0 4-3.1 7.1-7.1 7.1H6.2l-3.6 1.7.8-3.7A7.1 7.1 0 0 1 10 2.4Z"/><path d="M10 6.2v4.6m0 2.5h.01"/>';
  else if (state === 'done' || state === 'idle')
    svg.innerHTML = '<circle cx="10" cy="10" r="7.2"/><path d="m6.3 10.1 2.5 2.5 4.9-5.2"/>';
  else svg.innerHTML = '<circle cx="10" cy="10" r="3.1" class="status-unknown-core"/>';
  return svg;
}

function stampStatus(parent, bot, id) {
  const c = statusFor(bot, id),
    state = c?.state || 'unknown',
    label = stateLabels[state] + (c?.source ? ' · ' + c.source : ''),
    old = parent.querySelector('.status-dot');
  if (
    old?.className === 'status-dot ' + state &&
    old.title === label &&
    parent.getAttribute('aria-description') === label
  )
    return;
  old?.remove();
  parent.setAttribute('aria-description', label);
  const dot = tag('span', 'status-dot ' + state);
  dot.title = label;
  dot.setAttribute('aria-label', label);
  dot.setAttribute('role', 'img');
  dot.append(statusGlyph(state));
  parent.prepend(dot);
}
function allStatusRows(predicate = null) {
  if (!statusFresh()) return [];
  return statusSnap.bots.flatMap((b) => {
    const chats = predicate ? b.chats.filter(predicate) : b.chats;
    if (!chats.length) return [];
    const hidden = b.bot === current ? hiddenIds() : knownHiddenByBot.get(b.bot);
    return chats.map((c) => ({
      ...c,
      bot: b.bot,
      botName: b.name,
      hidden: hidden ? hidden.has(c.id) : c.hidden,
    }));
  });
}
function waitingRows() {
  return allStatusRows((c) => c.state === 'needs');
}
