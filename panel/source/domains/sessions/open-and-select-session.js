function isSelected(bot, chat) {
  return selectedTarget?.bot === bot && selectedTarget?.chat === chat;
}
function openChat(c) {
  return openSession('open', { bot: current, chat: c.id }, { bot: current, chat: c.id }, '未能打开原会话。');
}
// Unique success path for panel tree, waiting, Bento and numbered navigation. No optimistic selection.
async function openSession(name, p, target, failure, onFailure) {
  if (busy || !view) return false;
  const origin = current,
    source = view,
    ticket = serial,
    chosen = { bot: target.bot, chat: target.chat },
    live = () => serial === ticket && current === origin && view === source;
  lock(true);
  try {
    const result = name === 'openSlot' ? await jumpRpc(name, p, 32000) : await api(name, p);
    if (!live()) return false;
    if (result?.ok !== true) throw Error(failure);
    selectedTarget = chosen;
    paintChatSelection();
    say('已打开原会话', false, true);
    return true;
  } catch (e) {
    if (live()) {
      say(e.message || failure, true);
      onFailure?.();
    }
    return false;
  } finally {
    if (live()) {
      lock(false);
      if (name === 'open') updateStatus();
    }
  }
}
function paintChatSelection() {
  for (const row of list.querySelectorAll('.row[data-chat]')) {
    const selected = isSelected(current, row.dataset.chat),
      button = row.querySelector('.open');
    row.classList.toggle('selected', selected);
    if (button) {
      button.setAttribute('aria-pressed', String(selected));
      button.removeAttribute('title');
    }
  }
  for (const home of list.querySelectorAll('[data-homechat]'))
    home
      .querySelector('.home-open')
      ?.setAttribute('aria-pressed', String(isSelected(current, home.dataset.homechat)));
  syncFlowLines();
}
