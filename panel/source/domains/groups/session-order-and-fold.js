const recent = (a, b) => (b.lastActivityAt || 0) - (a.lastActivityAt || 0);
function groupChatSort(g) {
  return g?.sort || prefs.chatSort;
}
function orderedRows(rows, g) {
  const a = rows.slice();
  if (groupChatSort(g) === 'name')
    return a.sort(
      (x, y) => x.title.localeCompare(y.title, 'zh-CN', { numeric: true }) || x.id.localeCompare(y.id),
    );
  if (groupChatSort(g) === 'manual') {
    const rank = new Map((view.state.order || []).map((id, i) => [id, i]));
    a.sort(
      (x, y) =>
        (rank.get(x.id) ?? Number.MAX_SAFE_INTEGER) - (rank.get(y.id) ?? Number.MAX_SAFE_INTEGER) ||
        recent(x, y),
    );
  } else a.sort(recent);
  return a;
}
function toggleFold(g) {
  if (prefs.rememberFold) {
    change('fold', g.id);
    return;
  }
  localFold.set(g.id ?? '_none', !g.fold);
  draw();
}
