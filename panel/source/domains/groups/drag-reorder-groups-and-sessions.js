function makeGrip(kind, item, g) {
  const h = tag('button', 'sort-grip');
  h.type = 'button';
  h.setAttribute(
    'aria-label',
    '拖动' +
      (kind === 'group' ? '分组 ' : '会话 ') +
      (kind === 'group' ? g?.name : item.querySelector('.name')?.textContent || ''),
  );
  h.title = '按住拖动排序；键盘可在菜单中上移/下移';
  h.append(icon('grip'));
  h.draggable = false;
  h.addEventListener('dragstart', (e) => {
    e.preventDefault();
    e.stopPropagation();
  });
  h.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
  });
  h.addEventListener('pointerdown', (e) => startSort(e, kind, item, g, h));
  return h;
}
function startSort(e, kind, item, g, handle) {
  if (e.button !== 0 || busy || !view || organizing || menu || edit || choice || groupMenu || sortDrag)
    return;
  const parent = kind === 'group' ? list : item.parentElement,
    virtual = kind === 'chat' ? virtualSessionGroup(parent) : null,
    items =
      kind === 'group'
        ? [...parent.children].filter(
            (x) =>
              x.matches('.g[data-group]:not([data-group=""])') && x.dataset.pinned === item.dataset.pinned,
          )
        : [...parent.children].filter((x) => x.matches('.row[data-chat]'));
  const index = virtual ? Number(item.dataset.virtualIndex) : items.indexOf(item);
  const count = virtual ? virtual.rows.length : items.length,
    pinnedCount =
      kind === 'chat'
        ? virtual
          ? virtual.pinnedCount
          : items.filter((x) => x.dataset.chatPinned === 'true').length
        : 0,
    pinned = kind === 'chat' && item.dataset.chatPinned === 'true',
    segmentStart = kind === 'chat' && !pinned ? pinnedCount : 0,
    segmentEnd = pinned ? pinnedCount - 1 : count - 1;
  if (index < segmentStart || index > segmentEnd || segmentEnd <= segmentStart) return;
  e.preventDefault();
  e.stopPropagation();
  const startRects = virtual ? [] : items.map((x) => x.getBoundingClientRect()),
    r = virtual ? item.getBoundingClientRect() : startRects[index],
    gap = virtual
      ? virtualSessionStride() - r.height
      : index < items.length - 1
        ? startRects[index + 1].top - r.bottom
        : index > 0
          ? r.top - startRects[index - 1].bottom
          : 0,
    extent = r.height + Math.max(0, gap);
  const ghost = item.cloneNode(true);
  ghost.classList.add('sort-ghost');
  ghost.removeAttribute('data-chat');
  ghost.removeAttribute('data-group');
  ghost.setAttribute('aria-hidden', 'true');
  ghost.inert = true;
  Object.assign(ghost.style, {
    width: r.width + 'px',
    left: r.left + 'px',
    top: r.top + 'px',
    maxHeight: kind === 'group' ? '180px' : 'none',
    transformOrigin: e.clientX - r.left + 'px ' + (e.clientY - r.top) + 'px',
    transform: 'translateY(-2px) scale(1.01)',
  });
  document.body.append(ghost);
  const d = {
    kind,
    item,
    g,
    handle,
    parent,
    items,
    virtual,
    startRect: r,
    index,
    target: index,
    segmentStart,
    segmentEnd,
    rects: startRects,
    extent,
    ghost,
    pointer: e.pointerId,
    bot: current,
    ticket: serial,
    source: view,
    rev: view.state.rev,
    scroll: list.scrollTop,
    x: e.clientX,
    y: e.clientY,
    dx: e.clientX - r.left,
    dy: e.clientY - r.top,
    valid: true,
    moved: false,
    frame: null,
    originalDraggable: item.draggable,
  };
  sortDrag = d;
  clearTimeout(anchorTimer);
  lock(true);
  list.inert = false;
  item.draggable = false;
  item.classList.add('sort-source');
  for (const x of items) if (x !== item) x.classList.add('sort-peer');
  try {
    handle.setPointerCapture(e.pointerId);
  } catch {}
  handle.addEventListener('pointermove', sortMove);
  handle.addEventListener('pointerup', sortUp);
  handle.addEventListener('pointercancel', sortCancel);
  handle.addEventListener('lostpointercapture', sortCancel);
  d.frame = requestAnimationFrame(sortTick);
}
function sortMove(e) {
  const d = sortDrag;
  if (!d || e.pointerId !== d.pointer) return;
  e.preventDefault();
  d.x = e.clientX;
  d.y = e.clientY;
  d.moved = true;
}
function sortTarget(d, y, scrollDelta) {
  if (d.virtual) {
    const distance = (y + scrollDelta - d.startRect.top - d.startRect.height / 2) / d.extent;
    const offset = distance > 0 ? Math.floor(distance) : Math.ceil(distance);
    return Math.max(d.segmentStart, Math.min(d.segmentEnd, d.index + offset));
  }
  let target = d.index;
  for (let i = 0; i < d.rects.length; i++) {
    if (i === d.index) continue;
    const middle = (d.rects[i].top + d.rects[i].bottom) / 2 - scrollDelta;
    if (i < d.index && y < middle) {
      target = i;
      break;
    }
    if (i > d.index && y > middle) target = i;
  }
  return Math.max(d.segmentStart, Math.min(d.segmentEnd, target));
}
function sortTick() {
  const d = sortDrag;
  if (!d) return;
  const bounds = list.getBoundingClientRect(),
    scope = d.parent.getBoundingClientRect(),
    delta = list.scrollTop - d.scroll,
    top = Math.max(bounds.top, d.kind === 'group' ? d.rects[0].top - delta : scope.top),
    bottom = Math.min(bounds.bottom, d.kind === 'group' ? d.rects.at(-1).bottom - delta : scope.bottom);
  d.valid = d.x >= bounds.left && d.x <= bounds.right && d.y >= top && d.y <= bottom;
  const edge = 28;
  if (d.x >= bounds.left && d.x <= bounds.right && d.y >= bounds.top && d.y <= bounds.bottom) {
    const velocity =
      d.y < bounds.top + edge
        ? -Math.min(12, bounds.top + edge - d.y)
        : d.y > bounds.bottom - edge
          ? Math.min(12, d.y - (bounds.bottom - edge))
          : 0;
    if (velocity) {
      list.scrollTop += velocity;
    }
  }
  const scrollDelta = list.scrollTop - d.scroll;
  const target = d.valid ? sortTarget(d, d.y, scrollDelta) : d.index;
  d.target = target;
  if (d.virtual) syncVirtualSessionWindows(false, true);
  const visibleItems = d.virtual ? [...d.virtual.nodes.values()] : d.items;
  for (let j = 0; j < visibleItems.length; j++) {
    const element = visibleItems[j],
      i = d.virtual ? Number(element.dataset.virtualIndex) : j;
    if (element !== d.item) {
      element.classList.add('sort-peer');
      const shift =
        target > d.index && i > d.index && i <= target
          ? -d.extent
          : target < d.index && i >= target && i < d.index
            ? d.extent
            : 0;
      const translate = shift ? 'translateY(' + shift + 'px)' : '';
      if (element.style.transform !== translate) element.style.transform = translate;
    }
  }
  d.ghost.style.transform =
    'translate(' +
    Math.round(d.x - d.dx - d.startRect.left) +
    'px,' +
    Math.round(d.y - d.dy - d.startRect.top - 2) +
    'px) scale(1.01)';
  d.ghost.classList.toggle('sort-invalid', !d.valid);
  d.frame = requestAnimationFrame(sortTick);
}
function sortCancel(e) {
  if (sortDrag && (!e || e.pointerId === sortDrag.pointer)) finishSort(false);
}
function sortUp(e) {
  if (!sortDrag || e.pointerId !== sortDrag.pointer) return;
  e.preventDefault();
  sortDrag.x = e.clientX;
  sortDrag.y = e.clientY;
  const d = sortDrag,
    bounds = list.getBoundingClientRect(),
    scope = d.parent.getBoundingClientRect(),
    delta = list.scrollTop - d.scroll,
    top = Math.max(bounds.top, d.kind === 'group' ? d.rects[0].top - delta : scope.top),
    bottom = Math.min(bounds.bottom, d.kind === 'group' ? d.rects.at(-1).bottom - delta : scope.bottom);
  const valid =
    e.clientX >= bounds.left && e.clientX <= bounds.right && e.clientY >= top && e.clientY <= bottom;
  if (valid) d.target = sortTarget(d, e.clientY, delta);
  finishSort(valid && d.moved);
}
async function finishSort(commit) {
  const d = sortDrag;
  if (!d) return;
  sortDrag = null;
  cancelAnimationFrame(d.frame);
  d.handle.removeEventListener('pointermove', sortMove);
  d.handle.removeEventListener('pointerup', sortUp);
  d.handle.removeEventListener('pointercancel', sortCancel);
  d.handle.removeEventListener('lostpointercapture', sortCancel);
  try {
    if (d.handle.hasPointerCapture(d.pointer)) d.handle.releasePointerCapture(d.pointer);
  } catch {}
  d.ghost.remove();
  d.item.draggable = d.originalDraggable;
  d.item.classList.remove('sort-source');
  for (const x of d.virtual ? d.virtual.nodes.values() : d.items) {
    x.classList.remove('sort-peer');
    x.style.transform = '';
  }
  const live = () => d.bot === current && d.ticket === serial && d.source === view;
  if (!live()) return;
  const target = d.target,
    index = d.index;
  if (!commit || target === index) {
    lock(false);
    d.handle.focus({ preventScroll: true });
    scheduleVirtualSessionWindows();
    updateStatus();
    return;
  }
  const ids = d.virtual
      ? d.virtual.rows.map((x) => x.id)
      : d.items.map((x) => (d.kind === 'group' ? x.dataset.group : x.dataset.chat)),
    moved = ids.splice(index, 1)[0];
  ids.splice(target, 0, moved);
  if (!d.virtual) {
    const reference = d.items[target];
    if (target > index) d.parent.insertBefore(d.item, reference.nextSibling);
    else d.parent.insertBefore(d.item, reference);
  }
  list.inert = true;
  try {
    const next = await api('change', {
      op: d.kind === 'group' ? 'reorderGroupsExact' : 'reorderChatsExact',
      group: d.kind === 'group' ? null : (d.g.id ?? null),
      bot: d.bot,
      rev: d.rev,
      ...(d.kind === 'group'
        ? {
            groups: [...list.querySelectorAll('.g[data-group]:not([data-group=""])')].map(
              (x) => x.dataset.group,
            ),
          }
        : { chats: ids }),
    });
    if (!live()) return;
    d.source.state = next;
    viewCache.set(d.bot, structuredClone(d.source));
    draw();
    say('顺序已保存', false, true);
  } catch (e) {
    if (live()) {
      draw();
      say((e.message || '排序保存失败') + '，已恢复原顺序', true);
    }
  } finally {
    if (live()) {
      lock(false);
      const q = d.kind === 'group' ? '.g[data-group]' : '.row[data-chat]',
        k = d.kind === 'group' ? 'group' : 'chat';
      (d.virtual
        ? locateSessionRow(moved, d.y - list.getBoundingClientRect().top)
        : [...list.querySelectorAll(q)].find((x) => x.dataset[k] === moved)
      )
        ?.querySelector('.sort-grip')
        ?.focus({ preventScroll: true });
    }
  }
}
