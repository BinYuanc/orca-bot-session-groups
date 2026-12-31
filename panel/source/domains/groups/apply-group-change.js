async function change(op, group, extra = {}) {
  if (busy || !view) return;
  const bot = current,
    source = view,
    ticket = serial,
    rev = source.state.rev,
    old = new Set(source.state.hidden || []);
  const live = () => serial === ticket && current === bot && view === source,
    visibilityChange = ['hide', 'restore', 'restoreAll', 'batchHide', 'batchRestore'].includes(op),
    metadataChange = ['setChatAlias', 'setChatColor', 'setChatPinned'].includes(op);
  if (visibilityChange || metadataChange) {
    statusEpoch++;
    refreshing = false;
  }
  lock(true);
  say('');
  try {
    const next = await api('change', { op, group, bot, rev, ...extra });
    if (!live()) return;
    source.state = next;
    viewCache.set(bot, structuredClone(source));
    knownHiddenByBot.set(bot, new Set(next.hidden || []));
    menu = '';
    edit = null;
    if (op === 'hide' || op === 'batchHide') {
      launchUndo(
        bot,
        (next.hidden || []).filter((x) => !old.has(x)),
        next.rev,
      );
      marked.clear();
    }
    if (op === 'batchMove') marked.clear();
    if (['batchRestore', 'restore', 'restoreAll'].includes(op)) undoByBot.delete(bot);
    draw();
  } catch (e) {
    if (live()) say(e.message || '操作失败，请刷新后重试。', true);
  } finally {
    if (live()) {
      lock(false);
      if (visibilityChange || metadataChange) refreshStatus(metadataChange);
    }
  }
}
