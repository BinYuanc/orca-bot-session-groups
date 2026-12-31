let flowLines = (() => {
  try {
    return localStorage.getItem('orca-flow-lines') !== 'false';
  } catch {
    return true;
  }
})();
function setFlowLines(on) {
  flowLines = !!on;
  document.documentElement.dataset.flow = String(flowLines);
  try {
    localStorage.setItem('orca-flow-lines', String(flowLines));
  } catch {}
  if (flowLines) syncFlowLines();
  else list.querySelectorAll('.flow-svg').forEach((el) => el.remove());
}
function syncFlowLines() {
  document.documentElement.dataset.flow = String(flowLines);
  if (!list) return;
  list.querySelectorAll('.flow-svg').forEach((el) => el.remove());
  if (
    !flowLines ||
    !view ||
    motionMedia.matches ||
    settingsMode ||
    hiddenMode ||
    jumpMode ||
    reminderMode ||
    aboutMode ||
    bentoMode ||
    sortDrag
  )
    return;
  const ns = 'http://www.w3.org/2000/svg';
  let globalIdx = 0;
  const totalRunning = [...list.querySelectorAll('section.g:not([data-closed=true]) .row[data-chat]')].filter(
    (r) => statusFor(current, r.dataset.chat)?.state === 'working',
  ).length;
  for (const wrap of list.querySelectorAll('section.g')) {
    if (wrap.dataset.closed === 'true') continue;
    const rows = [...wrap.querySelectorAll('.row[data-chat]')];
    if (!rows.length) continue;
    const running = rows.filter((r) => statusFor(current, r.dataset.chat)?.state === 'working');
    if (!running.length) continue;
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('class', 'flow-svg');
    svg.setAttribute('aria-hidden', 'true');
    const first = rows[0];
    const trunkX = first.offsetLeft - 9;
    const startY = Math.max(0, first.offsetTop - 3);
    const rad = 7;
    running.forEach((row) => {
      const ty = row.offsetTop + row.offsetHeight / 2;
      const endX = row.offsetLeft + 1;
      const d = `M ${trunkX} ${startY} L ${trunkX} ${Math.max(startY, ty - rad)} Q ${trunkX} ${ty} ${trunkX + rad} ${ty} L ${endX} ${ty}`;
      const delay = -((globalIdx++ * 1.7) / Math.max(2, totalRunning));
      const addPath = (cls, withDelay = false) => {
        const p = document.createElementNS(ns, 'path');
        p.setAttribute('d', d);
        p.setAttribute('class', cls);
        if (withDelay) p.style.animationDelay = delay.toFixed(3) + 's';
        svg.append(p);
      };
      addPath('flow-base', false);
      addPath('flow-tail', true);
      addPath('flow-mid', true);
      addPath('flow-head', true);
    });
    wrap.append(svg);
  }
}
window.addEventListener(
  'resize',
  () => {
    clearTimeout(window.__flowRsz);
    window.__flowRsz = setTimeout(syncFlowLines, 120);
  },
  { passive: true },
);
