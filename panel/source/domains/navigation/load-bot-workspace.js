function lock(b) {
  if (b && choice) closeChoice(false);
  if (b && groupMenu) closeGroupMenu(false);
  busy = b;
  document.documentElement.dataset.interactionLocked = String(b);
  bots.querySelectorAll('button').forEach((t) => (t.disabled = b));
  $('add').disabled = b || !view;
  $('options').disabled = b;
  $('jump').disabled = b || !view;
  $('bento-toggle').disabled = b || !view;
  $('theme-toggle').disabled = b || !view;
  $('pixel-robot').disabled = b || !view;
  list.inert = b;
  editor.inert = b;
  $('top-menu').inert = b;
  $('undo').inert = b;
}
async function boot(keep = current) {
  if (busy) return;
  const ticket = ++serial;
  lock(true);
  pendingBot = keep || current;
  markTabLoading();
  try {
    await persistAnchor();
    if (ticket !== serial) return;
    menu = '';
    edit = null;
    drag = null;
    topMenu = false;
    drawTop();
    say('');
    const a = await api('bots');
    if (ticket !== serial) return;
    botList = a;
    if (!a.length) {
      current = '';
      view = null;
      draw();
      say('没有可整理的本机 Bot。');
      return;
    }
    const bot = a.some((x) => x.id === keep) ? keep : a[0].id;
    await load(bot, ticket);
  } catch (e) {
    if (ticket === serial) say(e.message || '未能连接 Orca，请刷新。', true);
  } finally {
    if (ticket === serial) {
      pendingBot = null;
      markTabLoading();
      drawBots();
      lock(false);
    }
  }
}
function markTabLoading() {
  if (pendingBot) {
    decorScope = '';
    decorTracker?.reset();
    stopMeteor();
  }
  document.documentElement.dataset.navigating = String(!!pendingBot);
  for (const t of bots.querySelectorAll('[data-bot]'))
    t.setAttribute('aria-busy', String(t.dataset.bot === pendingBot));
}
function resetBotModes() {
  menu = '';
  edit = null;
  drag = null;
  hiddenMode = false;
  topMenu = false;
  settingsMode = '';
  jumpMode = false;
  jumpTarget = null;
  slotConfirm = null;
  organizing = false;
  bentoMode = false;
  reminderMode = false;
  aboutMode = false;
  aboutEditing = false;
  marked.clear();
  confirmDraft = null;
  localFold.clear();
}
function applyCachedAnchor(bot) {
  const a = lastAnchor.get(bot);
  if (!a) return;
  const row = [...list.querySelectorAll('.row[data-chat]')].find((e) => e.dataset.chat === a.chat);
  if (row) list.scrollTop += row.getBoundingClientRect().top - list.getBoundingClientRect().top - a.offset;
}
async function load(bot, internalTicket) {
  if (!botList.some((x) => x.id === bot)) return;
  if (internalTicket === undefined && busy) return;
  const ticket = internalTicket === undefined ? ++serial : internalTicket;
  if (ticket !== serial) return;
  const prior = { bot: current, view, prefs };
  lock(true);
  pendingBot = bot;
  markTabLoading();
  try {
    if (internalTicket === undefined) await persistAnchor();
    if (ticket !== serial) return;
    restoring = true;
    const cached = bot !== current ? viewCache.get(bot) : null;
    if (cached) {
      current = bot;
      view = structuredClone(cached);
      resetBotModes();
      draw();
      applyCachedAnchor(bot);
    }
    say('');
    const [v, a] = await Promise.all([
      api('view', { bot }),
      lastAnchor.has(bot)
        ? Promise.resolve(lastAnchor.get(bot))
        : api('readAnchor', { bot }).catch(() => null),
    ]);
    if (ticket !== serial) return;
    if (a) lastAnchor.set(bot, a);
    const same =
      !!cached &&
      current === bot &&
      JSON.stringify(view.chats) === JSON.stringify(v.chats) &&
      JSON.stringify(view.state) === JSON.stringify(v.state) &&
      JSON.stringify(prefs) === JSON.stringify(v.prefs || prefs);
    if (!cached) {
      current = bot;
      resetBotModes();
    }
    view = v;
    viewCache.set(bot, structuredClone(v));
    knownHiddenByBot.set(bot, new Set(v.state.hidden || []));
    prefs = v.prefs || prefs;
    say('');
    if (!same) {
      draw();
      applyCachedAnchor(bot);
    } else if (!lastAnchor.has(bot)) list.scrollTop = 0;
  } catch (e) {
    if (ticket === serial) {
      current = prior.bot;
      view = prior.view;
      prefs = prior.prefs;
      resetBotModes();
      draw();
      if (view) applyCachedAnchor(current);
      say('目标 Bot 未能加载，' + (view ? '保留原会话，请重试。' : '请刷新后重试。'), true);
    }
  } finally {
    if (ticket === serial) {
      pendingBot = null;
      markTabLoading();
      lock(false);
      setTimeout(() => {
        if (ticket === serial) restoring = false;
      }, 200);
      if (view) {
        refreshStatus();
        api('takeJump')
          .then((r) => {
            if (ticket === serial && (r.active || pendingJump)) {
              pendingJump = false;
              goJump();
            }
          })
          .catch(() => {});
      }
    }
  }
}
