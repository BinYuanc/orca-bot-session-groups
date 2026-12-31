function syncGroupIndicators() {
  if (!view || !list) return;
  const links = new Map((view.state.links || []).map((l) => [l.chat, l.group]));
  const ordinary = visibleChats().filter((c) => !c.home);
  for (const wrap of list.querySelectorAll('section.g')) {
    const gid = wrap.dataset.group || null;
    const rows = ordinary.filter((c) => (links.get(c.id) || null) === gid);
    const hasNeeds = rows.some((c) => statusFor(current, c.id)?.state === 'needs');
    const hasWorking = rows.some((c) => statusFor(current, c.id)?.state === 'working');
    const fold = wrap.querySelector('.fold');
    if (!fold) continue;
    let dot = fold.querySelector('.grp-state-dot');
    if (hasNeeds || hasWorking) {
      const cls = hasNeeds ? 'needs' : 'working',
        tip = hasNeeds ? '组内有等你处理' : '组内有运行中会话';
      if (!dot) {
        dot = tag('span', 'grp-state-dot ' + cls);
        dot.setAttribute('role', 'img');
        fold.append(dot);
      } else dot.className = 'grp-state-dot ' + cls;
      dot.dataset.tip = tip;
      dot.setAttribute('aria-label', tip);
    } else dot?.remove();
  }
}
