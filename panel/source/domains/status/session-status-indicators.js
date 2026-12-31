function statusFresh() {
  return !!statusSnap && !statusSnap.failed && Date.now() - statusSnap.at <= 90000;
}
function statusFor(bot, id) {
  return statusFresh() ? statusSnap.bots.find((b) => b.bot === bot)?.chats.find((c) => c.id === id) : null;
}
const stateLabels = { needs: '等你', working: '运行中', done: '已完成', idle: '空闲', unknown: '状态未确认' };
function statusGlyph(state) {
  if (state === 'working') {
    const wave = tag('span', 'status-wave');
    wave.setAttribute('aria-hidden', 'true');
    for (let n = 0; n < 3; n++) wave.append(tag('i'));
    return wave;
  }
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 20 20');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('class', 'status-glyph');
  if (state === 'needs')
    svg.innerHTML =
      '<path d="M10 2.4a7.1 7.1 0 0 1 7.1 7.1c0 4-3.1 7.1-7.1 7.1H6.2l-3.6 1.7.8-3.7A7.1 7.1 0 0 1 10 2.4Z"/><path d="M10 6.2v4.6m0 2.5h.01"/>';
  else if (state === 'done' || state === 'idle')
    svg.innerHTML = '<circle cx="10" cy="10" r="7.2"/><path d="m6.3 10.1 2.5 2.5 4.9-5.2"/>';
  else svg.innerHTML = '<circle cx="10" cy="10" r="3.1" class="status-unknown-core"/>';
  return svg;
}

function stampStatus(parent, bot, id) {
  const c = statusFor(bot, id),
    state = c?.state || 'unknown',
    label = stateLabels[state] + (c?.source ? ' · ' + c.source : ''),
    old = parent.querySelector('.status-dot');
  if (
    old?.className === 'status-dot ' + state &&
    old.title === label &&
    parent.getAttribute('aria-description') === label
  )
    return;
  old?.remove();
  parent.setAttribute('aria-description', label);
  const dot = tag('span', 'status-dot ' + state);
  dot.title = label;
  dot.setAttribute('aria-label', label);
  dot.setAttribute('role', 'img');
  dot.append(statusGlyph(state));
  parent.prepend(dot);
}
function allStatusRows() {
  if (!statusFresh()) return [];
  return statusSnap.bots.flatMap((b) =>
    b.chats.map((c) => ({
      ...c,
      bot: b.bot,
      botName: b.name,
      hidden:
        b.bot === current
          ? hiddenIds().has(c.id)
          : knownHiddenByBot.has(b.bot)
            ? knownHiddenByBot.get(b.bot).has(c.id)
            : c.hidden,
    })),
  );
}
function waitingRows() {
  return allStatusRows().filter((c) => c.state === 'needs');
}
