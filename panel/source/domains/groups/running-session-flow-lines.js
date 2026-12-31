// Legacy opt-out is read once only when the persisted preference is absent.
const legacyFlowEnabled = (() => {
  try {
    return localStorage.getItem('orca-flow-lines') !== 'false';
  } catch {
    return true;
  }
})();
function flowPreference(value = prefs.flow) {
  const fallback = { enabled: legacyFlowEnabled, durationMs: 4200, colorMode: 'group', color: '#20814F' };
  if (!value || typeof value !== 'object') return fallback;
  return {
    enabled: typeof value.enabled === 'boolean' ? value.enabled : fallback.enabled,
    durationMs:
      Number.isInteger(value.durationMs) && value.durationMs >= 2000 && value.durationMs <= 8000
        ? value.durationMs
        : fallback.durationMs,
    colorMode: ['group', 'session', 'custom'].includes(value.colorMode) ? value.colorMode : fallback.colorMode,
    color: typeof value.color === 'string' && /^#[0-9a-f]{6}$/i.test(value.color)
      ? value.color.toUpperCase()
      : fallback.color,
  };
}
function flowSessionHue(bot, chat) {
  let hash = 2166136261;
  for (const ch of JSON.stringify([bot, chat])) hash = Math.imul(hash ^ ch.charCodeAt(0), 16777619);
  return (hash >>> 0) % 360;
}
function flowStyle(element, name, value) {
  if (element.style.getPropertyValue(name) !== value) element.style.setProperty(name, value);
}
function flowData(element, name, value) {
  if (element.dataset[name] !== value) element.dataset[name] = value;
}
// Same CSS tokens for the real tree and a settings preview. No storage or DOM geometry.
function applyFlowAppearance(element, preference = flowPreference(), bot = '', chat = '') {
  const next = flowPreference(preference);
  flowData(element, 'flowEnabled', String(next.enabled));
  flowData(element, 'flowColorMode', next.colorMode);
  flowStyle(element, '--flow-duration', next.durationMs + 'ms');
  flowStyle(element, '--flow-custom', next.color);
  flowStyle(element, '--flow-branch-mask', flowBranchMask);
  flowStyle(element, '--flow-elbow-mask', flowElbowMask);
  flowStyle(element, '--flow-rail-mask', flowRailMask);
  if (next.colorMode === 'custom') {
    const rgb = next.color.slice(1).match(/../g).map((hex) => parseInt(hex, 16));
    // Only near-white/light and near-black/dark need a visible contrasting edge.
    const contrast = Math.min(...rgb) >= 230 ? 'light' : Math.max(...rgb) <= 35 ? 'dark' : '';
    flowData(element, 'flowCustomContrast', contrast);
  } else if (element.dataset.flowCustomContrast !== undefined) delete element.dataset.flowCustomContrast;
  if (next.colorMode === 'session' && bot && chat)
    flowStyle(element, '--flow-session-hue', String(flowSessionHue(bot, chat)));
  return next;
}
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
    flowPreference().enabled &&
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
  for (const row of flowRunningRows) {
    delete row.dataset.flowRunning;
    row.style.removeProperty('--flow-session-hue');
  }
  flowRunningRows.clear();
  flowRowOrder = [];
}

// Fixed local geometry: 9px down, an exact quarter-circle of radius 5px, 5px right.
// The lookup uses arc length, not parameter t on a Bezier, so lead speed never changes at the bend.
const flowRibbonRadius = 5;
const flowRibbonTrackLength = 9 + Math.PI * flowRibbonRadius / 2 + 5;
const flowRibbonTailLength = 9;
const flowRibbonStart = -1.3;
const flowRibbonEnd = flowRibbonTrackLength + flowRibbonTailLength + 1.3;
const flowRibbonActiveFraction = 0.84;
let flowGradientSerial = 0;
let flowRibbonMotionInstalled = false;
function flowRibbonPoint(distance) {
  if (distance <= 9) return [2, 1 + distance, 0, 1];
  const turnEnd = 9 + Math.PI * flowRibbonRadius / 2;
  if (distance <= turnEnd) {
    const theta = Math.PI - (distance - 9) / flowRibbonRadius;
    return [7 + 5 * Math.cos(theta), 10 + 5 * Math.sin(theta), Math.sin(theta), -Math.cos(theta)];
  }
  return [7 + distance - turnEnd, 15, 1, 0];
}
// The tree already draws a 1px vertical trunk. Draw only the elbow on a real
// row; the isolated settings preview uses the full 1px track. Both masks and
// the animated band use the same geometry, with no permanent endpoint dot.
function flowTrackMask(includeTrunk) {
  const [sx, sy] = flowRibbonPoint(0);
  const [, by] = flowRibbonPoint(9);
  const [bx, ey] = flowRibbonPoint(9 + Math.PI * flowRibbonRadius / 2);
  const [ex] = flowRibbonPoint(flowRibbonTrackLength);
  const begin = includeTrunk ? `M${sx} ${sy} V${by}` : `M${sx} ${by}`;
  const curve = `${begin} A${flowRibbonRadius} ${flowRibbonRadius} 0 0 0 ${bx} ${ey} H${ex}`;
  return flowSvgMask(curve, 19);
}
// The straight rail uses the same SVG x coordinate and 1-unit width as the
// elbow and ribbon. Unlike CSS borders, these do not quantize their geometry
// independently when Chromium applies a non-integer page zoom.
function flowSvgMask(path, height, stretch = false) {
  const markup = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 15 ${height}"${stretch ? ' preserveAspectRatio="none"' : ''}><path d="${path}" fill="none" stroke="white" stroke-width="1" stroke-linecap="butt"/></svg>`;
  return 'url("' + 'data:image/svg+xml,' + encodeURIComponent(markup) + '")';
}
const flowBranchMask = flowTrackMask(true),
  flowElbowMask = flowTrackMask(false),
  flowRailMask = flowSvgMask(`M${flowRibbonPoint(0)[0]} 0 V1`, 1, true);

// One closed, smoothly tapering silhouette; the round lead cap is a cubic
// semicircle. Coordinates outside the track are clipped, rather than clamped
// and piled up at the beginning or end of the elbow.
function flowRibbonOutline(head) {
  const precision = (n) => Number(n.toFixed(3));
  const side = (distance, radius, sign) => {
    const [x, y, dx, dy] = flowRibbonPoint(distance);
    return [precision(x - dy * radius * sign), precision(y + dx * radius * sign)];
  };
  const left = [], right = [], steps = 18;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const distance = head - flowRibbonTailLength * (1 - t);
    const width = 0.75 * Math.pow(t, 0.9);
    left.push(side(distance, width, 1));
    right.push(side(distance, width, -1));
  }
  const [x, y, dx, dy] = flowRibbonPoint(head), r = 0.75, k = r * 4 / 3;
  const c1 = [precision(x - dy * r + dx * k), precision(y + dx * r + dy * k)];
  const c2 = [precision(x + dy * r + dx * k), precision(y - dx * r + dy * k)];
  return 'M' + left.map((q) => q.join(' ')).join('L') +
    'C' + c1.join(' ') + ' ' + c2.join(' ') + ' ' + right.at(-1).join(' ') +
    right.slice(0, -1).reverse().map((q) => 'L' + q.join(' ')).join('') + 'Z';
}
function installFlowRibbonMotion() {
  if (flowRibbonMotionInstalled) return;
  flowRibbonMotionInstalled = true;
  const steps = 80, rules = [];
  const clamp = (n) => Math.min(1, Math.max(0, n));
  const ease = (n) => { const t = clamp(n); return t * t * (3 - 2 * t); };
  // Build once for the entire document. The browser interpolates matching path
  // commands linearly; there is no JS animation loop, per-frame CPU or geometry read.
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const distance = flowRibbonStart + (flowRibbonEnd - flowRibbonStart) * t;
    const opacity = ease((distance - flowRibbonStart) / 2.4) * ease((flowRibbonEnd - distance) / 2.8);
    rules.push((100 * flowRibbonActiveFraction * t).toFixed(3) + '%{d:path("' +
      flowRibbonOutline(distance) + '");--jade-flow-position:' + distance.toFixed(4) +
      ';opacity:' + opacity.toFixed(4) + '}');
  }
  rules.push('100%{d:path("' + flowRibbonOutline(flowRibbonEnd) + '");--jade-flow-position:' +
    flowRibbonEnd.toFixed(4) + ';opacity:0}');
  const sheet = tag('style');
  sheet.id = 'flow-ribbon-motion-keyframes';
  sheet.textContent = '@keyframes jade-branch-glint{' + rules.join('') + '}';
  document.head.append(sheet);
}
function createFlowRibbon() {
  installFlowRibbonMotion();
  const ns = 'http://www.w3.org/2000/svg';
  const element = (type, attrs) => {
    const el = document.createElementNS(ns, type);
    for (const [key, value] of Object.entries(attrs)) el.setAttribute(key, value);
    return el;
  };
  const svg = element('svg', {
    class: 'flow-glint',
    viewBox: '0 0 15 19',
    'aria-hidden': 'true',
    focusable: 'false',
  });
  const id = 'flow-ribbon-' + ++flowGradientSerial;
  const defs = element('defs', {});
  for (const edge of [false, true]) {
    const gradient = element('linearGradient', {
      id: id + (edge ? '-edge' : '-fill'),
      x1: '0%', y1: '0%', x2: '100%', y2: '100%',
    });
    for (const [offset, opacity] of [['0%', '0'], ['30%', '.16'], ['62%', '.55'], ['84%', '.88'], ['100%', '1']]) {
      gradient.append(element('stop', {
        class: edge ? 'flow-gradient-edge' : (offset === '84%' || offset === '100%') ? 'flow-gradient-head' : 'flow-gradient-tail',
        offset, 'stop-opacity': opacity,
      }));
    }
    defs.append(gradient);
  }
  const clip = element('clipPath', { id: id + '-clip', clipPathUnits: 'userSpaceOnUse' });
  clip.append(element('rect', { x: '0', y: '0', width: '13.1', height: '16.1' }));
  defs.append(clip);
  svg.append(defs);
  svg.append(element('path', {
    class: 'flow-ribbon-body',
    d: flowRibbonOutline(flowRibbonStart),
    fill: 'url(#' + id + '-fill)',
    stroke: 'url(#' + id + '-edge)',
    'clip-path': 'url(#' + id + '-clip)',
  }));
  return svg;
}

// Browser-native viewport observations avoid synchronous row geometry reads.
// Keep only eight local ribbons alive: selected > first per group > other visible rows.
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
    const dot = createFlowRibbon();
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
  const preference = applyFlowAppearance(root);
  flowData(root, 'flow', String(preference.enabled));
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
      row.style.removeProperty('--flow-session-hue');
      flowRunningRows.delete(row);
    }
  }
  for (const row of order) {
    if (preference.colorMode === 'session')
      flowStyle(row, '--flow-session-hue', String(flowSessionHue(current, row.dataset.chat)));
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
