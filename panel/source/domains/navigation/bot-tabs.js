function drawBots() {
  if (current && view) tabCounts.set(current, visibleChats().length);
  const previous = [...bots.querySelectorAll('[data-bot]')],
    rebuild = previous.length !== botList.length || previous.some((t, i) => t.dataset.bot !== botList[i]?.id);
  if (rebuild) {
    bots.replaceChildren();
    for (const b of botList) {
      const t = tag('button', 'tab');
      t.type = 'button';
      t.setAttribute('role', 'tab');
      t.dataset.bot = b.id;
      t.append(tag('span', 'tab-name', b.name), tag('span', 'badge tab-badge', ''));
      t.onclick = () => {
        if (!busy) load(b.id);
      };
      t.onkeydown = (e) => {
        if (busy || !['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return;
        e.preventDefault();
        const i = botList.findIndex((x) => x.id === b.id),
          j =
            e.key === 'Home'
              ? 0
              : e.key === 'End'
                ? botList.length - 1
                : (i + (e.key === 'ArrowRight' ? 1 : -1) + botList.length) % botList.length;
        load(botList[j].id).then(() => bots.querySelector('[aria-selected=true]')?.focus());
      };
      bots.append(t);
    }
  }
  for (const t of bots.querySelectorAll('[data-bot]')) {
    const b = botList.find((x) => x.id === t.dataset.bot),
      active = b.id === current,
      badge = t.querySelector('.tab-badge'),
      name = t.querySelector('.tab-name'),
      n = tabCounts.get(b.id),
      show = prefs.showCount && Number.isInteger(n);
    if (name.textContent !== b.name) name.textContent = b.name;
    t.setAttribute('aria-label', b.name);
    t.setAttribute('aria-selected', String(active));
    t.setAttribute('aria-busy', String(pendingBot === b.id));
    t.tabIndex = active ? 0 : -1;
    t.disabled = busy;
    const value = show ? String(n) : '';
    if (badge.textContent !== value) badge.textContent = value;
    badge.dataset.visible = String(show);
  }
  const active = bots.querySelector('[aria-selected=true]');
  if (active) {
    const a = active.getBoundingClientRect(),
      b = bots.getBoundingClientRect();
    if (a.left < b.left) bots.scrollLeft -= b.left - a.left;
    else if (a.right > b.right) bots.scrollLeft += a.right - b.right;
  }
}
