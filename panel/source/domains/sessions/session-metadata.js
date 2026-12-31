// Current view metadata is authoritative, including an explicitly cleared alias.
// Cross-Bot lists use the worker's projection without confusing duplicate IDs.
let sessionMetaState = null;
let sessionMetaIndex = new Map();

function currentSessionMetadata() {
  const state = view?.state;
  if (!Array.isArray(state?.chatMeta)) {
    if (sessionMetaState) {
      sessionMetaState = null;
      sessionMetaIndex = new Map();
    }
    return null;
  }
  if (state !== sessionMetaState) {
    sessionMetaState = state;
    sessionMetaIndex = new Map(state.chatMeta.map((meta) => [meta.chat, meta]));
  }
  return sessionMetaIndex;
}

function sessionMetadata(chat, bot = chat?.bot || current) {
  if (!chat || chat.home) return null;
  const id = typeof chat === 'string' ? chat : chat.id || chat.chat;
  const local = bot === current ? currentSessionMetadata() : null;
  if (local) return local.get(id) || null;
  return typeof chat === 'object' ? chat : null;
}

function sessionDisplayTitle(chat, bot = chat?.bot || current, fallback = '未命名会话') {
  if (chat?.home) return '主聊天';
  const meta = sessionMetadata(chat, bot);
  if (meta?.alias) return meta.alias;
  if (bot !== current || !currentSessionMetadata()) return chat?.displayTitle || chat?.title || fallback;
  return chat?.title || fallback;
}

function setSessionTitle(element, chat, bot = chat?.bot || current, fallback) {
  const label = sessionDisplayTitle(chat, bot, fallback);
  element.textContent = label;
  if (!chat?.home && chat?.title && label !== chat.title) {
    delete element.dataset.truncTip;
    element.dataset.tip = label + ' · 原名：' + chat.title;
  } else {
    delete element.dataset.tip;
    element.dataset.truncTip = label;
  }
  return element;
}

function sessionTitleNode(type, cls, chat, bot = chat?.bot || current, fallback) {
  return setSessionTitle(tag(type, cls), chat, bot, fallback);
}

function sessionPinned(chat, bot = chat?.bot || current) {
  return sessionMetadata(chat, bot)?.pinned === true;
}

function sessionPinnedPrefix(rows) {
  let count = 0;
  while (count < rows.length && sessionPinned(rows[count])) count++;
  return count;
}

function applySessionPresentation(row, chat, bot = current) {
  const meta = sessionMetadata(chat, bot),
    color = meta?.color;
  row.dataset.chatPinned = String(meta?.pinned === true);
  if (!color) return;
  const token = customColor(color)
    ? color
    : color === 'auto'
      ? 'var(--folder-' + groupColor(bot + ':' + chat.id) + ')'
      : /^[0-5]$/.test(color)
        ? 'var(--folder-' + color + ')'
        : 'var(--muted)';
  row.dataset.chatColor = 'custom';
  row.style.setProperty('--chat-color', token);
}
