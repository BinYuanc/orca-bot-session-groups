function hiddenIds() {
  return new Set(view?.state?.hidden || []);
}
function visibleChats() {
  const h = hiddenIds();
  return view ? view.chats.filter((c) => c.home || !h.has(c.id)) : [];
}
function hiddenChats() {
  const h = hiddenIds();
  return view ? view.chats.filter((c) => !c.home && h.has(c.id)) : [];
}

function visibleAnchor() {
  if (
    !view ||
    sortDrag ||
    settingsMode ||
    hiddenMode ||
    jumpMode ||
    reminderMode ||
    aboutMode ||
    bentoMode ||
    restoring
  )
    return null;
  const bounds = list.getBoundingClientRect(),
    top = Math.max(
      bounds.top,
      document.querySelector('.pinned')?.getBoundingClientRect().bottom || bounds.top,
    );
  const rows = [...document.querySelectorAll('.row[data-chat]')],
    r =
      rows.find((e) => {
        const a = e.getBoundingClientRect();
        return a.top >= top && a.bottom <= bounds.bottom;
      }) ||
      rows.find((e) => {
        const a = e.getBoundingClientRect();
        return a.bottom > top + 2 && a.top < bounds.bottom;
      });
  return r
    ? {
        chat: r.dataset.chat,
        offset: Math.max(-4000, Math.min(4000, Math.round(r.getBoundingClientRect().top - bounds.top))),
      }
    : null;
}
async function persistAnchor() {
  clearTimeout(anchorTimer);
  const bot = current,
    a = visibleAnchor();
  if (!a || !bot) return;
  const prev = lastAnchor.get(bot);
  if (prev && prev.chat === a.chat && Math.abs(prev.offset - a.offset) < 4) return;
  try {
    await api('saveAnchor', { bot, ...a });
    lastAnchor.set(bot, a);
  } catch {}
}
list.addEventListener(
  'scroll',
  () => {
    list.dataset.pinnedStuck = String(list.scrollTop > 2);
    if (
      restoring ||
      sortDrag ||
      !view ||
      settingsMode ||
      hiddenMode ||
      jumpMode ||
      reminderMode ||
      aboutMode ||
      bentoMode
    )
      return;
    clearTimeout(anchorTimer);
    anchorTimer = setTimeout(() => {
      persistAnchor();
    }, 320);
  },
  { passive: true },
);
async function restoreAnchor(bot, ticket) {
  restoring = true;
  try {
    const a = await api('readAnchor', { bot });
    if (ticket !== serial || current !== bot) return;
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    if (ticket !== serial) return;
    const row = a && [...document.querySelectorAll('.row[data-chat]')].find((e) => e.dataset.chat === a.chat);
    list.scrollTop = row
      ? list.scrollTop + row.getBoundingClientRect().top - list.getBoundingClientRect().top - a.offset
      : 0;
    if (a) lastAnchor.set(bot, a);
  } catch {
  } finally {
    if (ticket === serial)
      setTimeout(() => {
        restoring = false;
      }, 180);
  }
}
