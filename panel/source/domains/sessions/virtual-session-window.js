const virtualSessionThreshold = 200,
  virtualSessionOverscan = 12;
const virtualSessionGroups = new Map(),
  virtualSessionTargets = new Map();
let virtualSessionFrame = 0;
function resetVirtualSessionWindows() {
  if (virtualSessionFrame) cancelAnimationFrame(virtualSessionFrame);
  virtualSessionFrame = 0;
  virtualSessionGroups.clear();
  virtualSessionTargets.clear();
}
function unregisterVirtualSessionGroup(wrap) {
  const group = virtualSessionGroups.get(wrap);
  if (!group) return;
  virtualSessionGroups.delete(wrap);
  for (const c of group.rows)
    if (virtualSessionTargets.get(c.id)?.group === group) virtualSessionTargets.delete(c.id);
}
function virtualSessionStride() {
  const style = getComputedStyle(document.documentElement);
  return (
    parseFloat(style.getPropertyValue('--virtual-row-height')) +
    parseFloat(style.getPropertyValue('--virtual-row-gap'))
  );
}
function registerVirtualSessionGroup(
  wrap,
  head,
  g,
  rows,
  groups,
  pinnedCount = sessionPinnedPrefix(rows),
) {
  wrap.dataset.virtual = 'true';
  wrap.dataset.logicalRows = String(rows.length);
  const group = {
    wrap,
    head,
    g,
    rows,
    groups,
    pinnedCount,
    nodes: new Map(),
    spacers: new Map(),
    signature: '',
  };
  virtualSessionGroups.set(wrap, group);
  rows.forEach((row, i) => virtualSessionTargets.set(row.id, { group, index: i }));
  materializeVirtualSessionRows(group, [], virtualSessionStride());
}
function materializeVirtualSessionRows(group, indices, stride) {
  const signature = stride + ':' + indices.join(',');
  if (group.signature === signature) return false;
  group.signature = signature;
  const { wrap, head, nodes, spacers, rows, g, groups, pinnedCount } = group;
  const needed = new Set(indices);
  for (const [i, node] of nodes) {
    if (!needed.has(i)) {
      node.remove();
      nodes.delete(i);
    }
  }
  const ordered = [],
    gaps = new Set();
  function gap(from, end) {
    if (end <= from) return;
    const key = from + ':' + end;
    gaps.add(key);
    let node = spacers.get(key);
    if (!node) {
      node = tag('div', 'virtual-spacer');
      node.setAttribute('aria-hidden', 'true');
      spacers.set(key, node);
    }
    node.style.height = (end - from) * stride + 'px';
    ordered.push(node);
  }
  let cursor = 0;
  for (const i of indices) {
    gap(cursor, i);
    let node = nodes.get(i);
    if (!node) {
      node = drawRow(document.createDocumentFragment(), g, rows[i], i, rows.length, groups, pinnedCount);
      node.dataset.virtualIndex = String(i);
      nodes.set(i, node);
    }
    ordered.push(node);
    cursor = i + 1;
  }
  gap(cursor, rows.length);
  for (const [key, node] of spacers) {
    if (!gaps.has(key)) {
      node.remove();
      spacers.delete(key);
    }
  }
  // Preserve the overlapping nodes (including keyboard focus and drag source), rather than replacing the list.
  let anchor = head.nextSibling;
  for (const child of ordered) {
    if (child === anchor) anchor = anchor.nextSibling;
    else wrap.insertBefore(child, anchor);
  }
  return true;
}
function syncVirtualSessionWindows(redrawFlow = true, duringSort = false) {
  if (!virtualSessionGroups.size || (sortDrag && !duringSort)) return false;
  const viewport = list.getBoundingClientRect(),
    stride = virtualSessionStride();
  const top = viewport.top,
    bottom = viewport.bottom;
  if (!(stride > 0) || bottom <= top) return false;
  const focused = document.activeElement?.closest('.row[data-virtual-index]');
  const trigger = (groupMenu?.trigger || choice?.trigger)?.closest('.row[data-virtual-index]');
  // Read all geometry together before writing any rows to avoid reflow for each group.
  const regions = [...virtualSessionGroups.values()].map((group) => ({
    group,
    origin: group.head.getBoundingClientRect().bottom,
  }));
  let changed = false;
  for (const { group, origin } of regions) {
    const { wrap, rows } = group,
      n = rows.length;
    const lo = Math.max(0, Math.min(n, Math.floor((top - origin) / stride) - virtualSessionOverscan));
    const hi = Math.max(0, Math.min(n, Math.ceil((bottom - origin) / stride) + virtualSessionOverscan));
    const indices = new Set();
    for (let i = lo; i < hi; i++) indices.add(i);
    for (const row of [focused, trigger, sortDrag?.item]) {
      if (row?.parentElement === wrap && row.dataset.virtualIndex !== undefined)
        indices.add(Number(row.dataset.virtualIndex));
    }
    if (drag?.bot === current) {
      const source = virtualSessionTargets.get(drag.chat);
      if (source?.group === group) indices.add(source.index);
    }
    if (
      materializeVirtualSessionRows(
        group,
        [...indices].sort((a, b) => a - b),
        stride,
      )
    )
      changed = true;
  }
  if (changed && redrawFlow && !sortDrag) syncFlowLines();
  return changed;
}
function scheduleVirtualSessionWindows() {
  if (!virtualSessionGroups.size || virtualSessionFrame || sortDrag) return;
  virtualSessionFrame = requestAnimationFrame(() => {
    virtualSessionFrame = 0;
    syncVirtualSessionWindows();
  });
}
function locateSessionRow(chat, offset = 0) {
  const virtual = virtualSessionTargets.get(chat);
  if (virtual && !virtual.group.nodes.has(virtual.index)) {
    const start = virtual.group.head.getBoundingClientRect().bottom;
    list.scrollTop +=
      start - list.getBoundingClientRect().top + virtual.index * virtualSessionStride() - offset;
    syncVirtualSessionWindows();
  }
  return (
    virtual?.group.nodes.get(virtual.index) ||
    [...list.querySelectorAll('.row[data-chat]')].find((row) => row.dataset.chat === chat)
  );
}
function virtualSessionGroup(wrap) {
  return virtualSessionGroups.get(wrap);
}
list.addEventListener('focusin', scheduleVirtualSessionWindows);
// Tab from a retained offscreen row must not skip the unmounted sessions in between.
list.addEventListener('keydown', (e) => {
  if (e.key !== 'Tab' || e.defaultPrevented || busy || sortDrag) return;
  const row = e.target.closest('.row[data-virtual-index]'),
    group = row && virtualSessionGroup(row.parentElement);
  if (!group) return;
  const index = Number(row.dataset.virtualIndex),
    adjacent = index + (e.shiftKey ? -1 : 1),
    controls = (node) => [...node.querySelectorAll('button:not(:disabled),input:not(:disabled)')];
  if (adjacent < 0 || adjacent >= group.rows.length || group.nodes.has(adjacent)) return;
  const here = controls(row);
  if (e.target !== (e.shiftKey ? here[0] : here.at(-1))) return;
  const next = locateSessionRow(group.rows[adjacent].id, Math.max(60, virtualSessionStride()));
  if (!next) return;
  const there = controls(next);
  (e.shiftKey ? there.at(-1) : there[0])?.focus();
  e.preventDefault();
});
window.addEventListener('resize', scheduleVirtualSessionWindows, {
  passive: true,
});
