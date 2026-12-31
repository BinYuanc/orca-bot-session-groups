function drawWaiting() {
  if (bentoMode) {
    drawBento();
    return;
  }
  const old = list.querySelector('.waiting-zone'),
    all = waitingRows(),
    active = all.filter((c) => !c.dismissed),
    dismissed = all.filter((c) => c.dismissed),
    sig = JSON.stringify([all, statusSnap?.partial, waitingExpanded, dismissExpanded]);
  if (!active.length) {
    old?.remove();
    return;
  }
  if (old?.dataset.renderSig === sig) return;
  old?.remove();
  const zone = tag('section', 'waiting-zone');
  zone.dataset.renderSig = sig;
  const heading = tag('div', 'waiting-heading');
  heading.append(tag('h3', '', '等你 · ' + active.length + (statusSnap.partial ? '+' : '')));
  if (dismissed.length)
    heading.append(
      btn(
        (dismissExpanded ? '收起列表' : '已收起') + '（' + dismissed.length + '）',
        () => {
          dismissExpanded = !dismissExpanded;
          drawWaiting();
        },
        'dismiss-link',
      ),
    );
  zone.append(heading);
  const row = (c, restoring = false) => {
    const wrap = tag('div', 'waiting-row'),
      r = btn(
        '',
        () => openExternalTarget(c),
        'waiting-open',
        c.botName + ' · ' + sessionDisplayTitle(c, c.bot),
      );
    r.append(sessionTitleNode('span', 'wait-title', c, c.bot), tag('span', 'wait-bot', c.botName));
    if (c.hidden) r.append(tag('span', 'wait-hidden', '已隐藏'));
    r.append(
      tag('span', 'wait-count', c.needsCount ? c.needsCount + (c.itemComplete ? '' : '+') + ' 待办' : '等待'),
    );
    stampStatus(r, c.bot, c.id);
    wrap.append(
      r,
      btn(
        restoring ? '↺' : '×',
        () => changeReminder(c, restoring),
        'dismiss-x',
        (restoring ? '恢复提醒：' : '收起本次提醒：') + c.botName + ' · ' + sessionDisplayTitle(c, c.bot),
      ),
    );
    return wrap;
  };
  for (const c of active.slice(0, waitingExpanded ? active.length : 6)) zone.append(row(c));
  if (active.length > 6)
    zone.append(
      btn(
        waitingExpanded ? '收起' : '展开其余 ' + (active.length - 6) + ' 条',
        () => {
          waitingExpanded = !waitingExpanded;
          drawWaiting();
        },
        'wait-more',
      ),
    );
  if (dismissExpanded && dismissed.length) {
    zone.append(tag('h3', '', '已收起提醒 · 原待办仍在'));
    for (const c of dismissed) zone.append(row(c, true));
  }
  const pin = list.querySelector('.pinned');
  if (pin) pin.after(zone);
  else list.prepend(zone);
}
async function changeReminder(c, restore) {
  if (busy || !view) return;
  const ticket = serial,
    bot = current,
    source = view,
    live = () => ticket === serial && bot === current && view === source;
  statusEpoch++;
  refreshing = false;
  lock(true);
  try {
    const r = await api(restore ? 'restoreReminder' : 'dismissReminder', {
      bot: c.bot,
      chat: c.id,
      token: c.dismissToken,
    });
    if (live() && r) {
      knownHiddenByBot.clear();
      statusSnap = r;
      say(restore ? '已恢复提醒' : '已收起本次提醒（原待办未改变）', false, true);
    }
  } catch (e) {
    if (live()) say(e.message || '提醒已变化，请刷新状态', true);
  } finally {
    if (live()) {
      lock(false);
      updateStatus();
    }
  }
}
