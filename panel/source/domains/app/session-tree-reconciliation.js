// Shared tree layout for initial renders and native-directory reconciliation.
const sessionGroupRenderKeys = new WeakMap(),
  sessionGroupRenderData = new WeakMap(),
  sessionRowRenderKeys = new WeakMap(),
  sessionHomeRenderKeys = new WeakMap();

function sessionTreeLayout() {
  const s = view.state,
    links = new Map(s.links.map((l) => [l.chat, l.group]));
  let gs = s.groups.slice();
  const visible = visibleChats(),
    ordinary = visible.filter((c) => !c.home),
    byGroup = new Map();
  for (const c of ordinary) {
    const gid = links.get(c.id) || null;
    if (!byGroup.has(gid)) byGroup.set(gid, []);
    byGroup.get(gid).push(c);
  }
  if (prefs.groupSort === 'recent') {
    const latest = (g) =>
      (byGroup.get(g.id) || []).reduce((maximum, c) => Math.max(maximum, c.lastActivityAt || 0), 0);
    gs.sort((a, b) => latest(b) - latest(a));
  }
  gs.sort((a, b) => Number(!!b.pinned) - Number(!!a.pinned));
  const groups = [...gs, { id: null, name: '未分组', fold: !s.unfolded }].map((g) => ({
    ...g,
    fold: prefs.rememberFold ? g.fold : (localFold.get(g.id ?? '_none') ?? false),
  }));
  return { visible, groups, byGroup };
}
function renderSessionGroup(g, rows, groups, oldWrap = null) {
  const origin = current,
    ticket = serial,
    live = () => !busy && current === origin && serial === ticket;
  const wrap = tag('section', 'g');
  const oldWasVirtual = oldWrap && !!virtualSessionGroup(oldWrap);
  if (oldWasVirtual) unregisterVirtualSessionGroup(oldWrap);
  wrap.dataset.group = g.id || '';
  wrap.dataset.pinned = String(!!g.pinned);
  wrap.dataset.closed = String(g.fold);
  if (g.id) {
    wrap.dataset.color = g.color && g.color !== 'auto' ? g.color : groupColor(g.id);
    if (customColor(g.color)) {
      wrap.dataset.custom = 'true';
      wrap.style.setProperty('--custom-color', g.color);
    }
  }
  const pinnedCount = sessionPinnedPrefix(rows);
  const h = tag('div', 'ghead'),
    fold = btn('', () => toggleFold(g), 'fold', (g.fold ? '▸ ' : '▾ ') + g.name);
  fold.removeAttribute('title');
  fold.setAttribute('aria-expanded', String(!g.fold));
  const tile = tag('span', 'group-icon');
  tile.append(icon(g.id ? (g.icon ?? 'folder') : 'layers'));
  if (g.id && g.icon === '') tile.hidden = true;
  fold.append(icon(g.fold ? 'right' : 'down', 'arrow'), tile, tag('span', 'name', g.name));
  h.append(fold);
  if (g.pinned) {
    const pin = tag('span', 'group-pin');
    pin.dataset.tip = '已置顶分组';
    pin.append(icon('pin'));
    h.append(pin);
  }
  const latestChat = rows.reduce((latest, c) => (!latest || recent(c, latest) < 0 ? c : latest), null),
    latest = latestChat?.lastActivityAt || 0;
  if (g.fold) {
    if (latestChat) {
      const pv = sessionTitleNode('span', 'fold-preview', latestChat);
      pv.dataset.tip = '最新：' + (pv.dataset.tip || sessionDisplayTitle(latestChat));
      delete pv.dataset.truncTip;
      h.append(pv);
    }
    appendTime(h, latest);
  }
  if (prefs.showCount) fold.append(tag('span', 'count', String(rows.length)));
  if (g.id) {
    if (prefs.groupSort === 'manual' && !organizing) h.append(makeGrip('group', wrap, g));
    let trigger;
    const gm = (e) => {
      if (!live()) return;
      openGroupMenu(g, e, trigger);
    };
    trigger = menuButton(gm, '管理 ' + g.name, false);
    h.append(trigger);
    h.onkeydown = (e) => {
      if (e.key === 'F2' && live() && !e.target.matches('input,textarea')) {
        e.preventDefault();
        e.stopPropagation();
        openGroupMenu(g, e, trigger, true);
      }
    };
    h.oncontextmenu = (e) => {
      e.preventDefault();
      gm(e);
    };
  }
  wrap.append(h);
  wrap.ondragover = (e) => {
    if (live() && drag && drag.bot === origin) {
      e.preventDefault();
      wrap.classList.add('drop');
    }
  };
  wrap.ondragleave = (e) => {
    if (!wrap.contains(e.relatedTarget)) wrap.classList.remove('drop');
  };
  wrap.ondrop = (e) => {
    e.preventDefault();
    wrap.classList.remove('drop');
    if (live() && drag && drag.bot === origin && drag.group !== g.id) {
      const c = drag.chat;
      drag = null;
      change('move', g.id, { chat: c });
    }
  };
  if (!g.fold) {
    if (!rows.length) wrap.append(tag('div', 'empty', g.id ? '拖会话到这里' : '没有未分组会话'));
    if (rows.length >= virtualSessionThreshold)
      registerVirtualSessionGroup(wrap, h, g, rows, groups, pinnedCount);
    else {
      const reusable = new Map(
        oldWrap && !oldWasVirtual
          ? [...oldWrap.querySelectorAll(':scope > .row[data-chat]')].map((n) => [n.dataset.chat, n])
          : [],
      );
      rows.forEach((c, i) => {
        const sig = sessionRowKey(g, c, i, rows.length, pinnedCount),
          old = reusable.get(c.id);
        const row =
          old && sessionRowRenderKeys.get(old) === sig && !organizing
            ? old
            : drawRow(wrap, g, c, i, rows.length, groups, pinnedCount);
        if (row === old) wrap.append(row);
        sessionRowRenderKeys.set(row, sig);
      });
    }
  }
  rememberSessionGroup(wrap, g, rows);
  return wrap;
}
// No full-panel draw during a native membership update. Unchanged groups, headers and rows remain
// connected. Rebuild only an affected group, reusing still-valid nonvirtual row nodes.
function syncNativeSessionTree() {
  const anchor = visibleAnchor(),
    scroll = list.scrollTop,
    active = document.activeElement;
  const focusRow = active?.closest('.row[data-chat]'),
    focusChat = focusRow?.dataset.chat,
    focusIndex = focusRow ? [...focusRow.querySelectorAll('button,input')].indexOf(active) : -1;
  const { visible, groups, byGroup } = sessionTreeLayout();
  const knownHomes = new Map(
    [...list.querySelectorAll(':scope > .pinned[data-homechat]')].map((n) => [n.dataset.homechat, n]),
  );
  let first = list.firstChild;
  for (const c of visible.filter((c) => c.home)) {
    let node = knownHomes.get(c.id);
    if (node && sessionHomeRenderKeys.get(node) !== JSON.stringify(c)) {
      patchActivityTime(node.querySelector('.home-open'), c.lastActivityAt);
      sessionHomeRenderKeys.set(node, JSON.stringify(c));
    }
    if (!node) {
      const next = drawHome(c);
      sessionHomeRenderKeys.set(next, JSON.stringify(c));
      node = next;
    }
    knownHomes.delete(c.id);
    if (node !== first) list.insertBefore(node, first);
    first = node.nextSibling;
  }
  for (const node of knownHomes.values()) node.remove();
  const existing = new Map(
    [...list.querySelectorAll(':scope > .g[data-group]')].map((n) => [n.dataset.group || null, n]),
  );
  let previous =
    list.querySelector(':scope > .waiting-zone') ||
    [...list.querySelectorAll(':scope > .pinned')].at(-1) ||
    null;
  for (const g of groups) {
    const rows = orderedRows(byGroup.get(g.id) || [], g),
      sig = sessionGroupKey(g, rows);
    let wrap = existing.get(g.id);
    if (!wrap || (sessionGroupRenderKeys.get(wrap) !== sig && !patchGroupTimes(wrap, g, rows))) {
      const old = wrap;
      wrap = renderSessionGroup(g, rows, groups, old);
      if (old) old.replaceWith(wrap);
    }
    existing.delete(g.id);
    const next = previous ? previous.nextSibling : list.firstChild;
    if (wrap !== next) list.insertBefore(wrap, next);
    previous = wrap;
  }
  for (const node of existing.values()) {
    unregisterVirtualSessionGroup(node);
    node.remove();
  }
  drawBots();
  list.scrollTop = scroll;
  syncVirtualSessionWindows(false);
  if (anchor) {
    const row = locateSessionRow(anchor.chat, anchor.offset);
    if (row)
      list.scrollTop +=
        row.getBoundingClientRect().top - list.getBoundingClientRect().top - anchor.offset;
  }
  if (focusChat && focusIndex >= 0 && !active.isConnected) {
    const row = [...list.querySelectorAll('.row[data-chat]')].find((n) => n.dataset.chat === focusChat);
    row?.querySelectorAll('button,input')[focusIndex]?.focus({ preventScroll: true });
  }
  updateStatus();
}
function rememberSessionGroup(wrap, g, rows) {
  sessionGroupRenderKeys.set(wrap, sessionGroupKey(g, rows));
  sessionGroupRenderData.set(wrap, { g, rows });
}
// Native activity timestamps commonly advance while an agent runs. Keep the entire group
// and its animation/controls connected if membership, labels, ordering and group presentation match.
function patchGroupTimes(wrap, g, rows) {
  const old = sessionGroupRenderData.get(wrap);
  if (
    !old ||
    g.fold ||
    JSON.stringify(old.g) !== JSON.stringify(g) ||
    old.rows.length !== rows.length ||
    rows.some(
      (c, i) => c.id !== old.rows[i].id || c.title !== old.rows[i].title || c.home !== old.rows[i].home,
    )
  )
    return false;
  const virtual = virtualSessionGroup(wrap);
  if (virtual) virtual.rows = rows;
  const byId = new Map(rows.map((c, i) => [c.id, { c, i }]));
  const pinnedCount = sessionPinnedPrefix(rows);
  for (const row of wrap.querySelectorAll(':scope > .row[data-chat]')) {
    const { c, i } = byId.get(row.dataset.chat);
    if (c.lastActivityAt !== old.rows[i].lastActivityAt)
      patchActivityTime(row.querySelector('.open'), c.lastActivityAt);
    sessionRowRenderKeys.set(row, sessionRowKey(g, c, i, rows.length, pinnedCount));
  }
  rememberSessionGroup(wrap, g, rows);
  return true;
}
function sessionGroupKey(g, rows) {
  return JSON.stringify([g, rows]);
}
function sessionRowKey(g, c, i, length, pinnedCount) {
  return JSON.stringify([c, i, length, pinnedCount, g.id]);
}
