function drawHome(c) {
  const p = tag('div', 'pinned'),
    r = tag('div', 'home-row'),
    o = btn('', () => openChat(c), 'home-open', '主聊天');
  o.removeAttribute('title');
  o.setAttribute('aria-pressed', String(isSelected(current, c.id)));
  p.dataset.homechat = c.id;
  const i = tag('span', 'home-icon');
  i.append(icon('home'));
  o.append(i, tag('span', 'name', '主聊天'), tag('span', 'pin-label', '置顶'));
  appendTime(o, c.lastActivityAt);
  stampStatus(o, current, c.id);
  r.append(o);
  p.append(r);
  list.append(p);
}
function drawRow(wrap, g, c, index, length, groups) {
  const origin = current,
    ticket = serial,
    live = () => !busy && current === origin && serial === ticket;
  const selected = isSelected(current, c.id),
    row = tag('div', 'row' + (selected ? ' selected' : '') + (index === length - 1 ? ' last' : ''));
  row.dataset.chat = c.id;
  row.draggable = !organizing;
  row.ondragstart = (e) => {
    if (!live()) {
      e.preventDefault();
      return;
    }
    drag = { bot: origin, chat: c.id, group: g.id };
    e.dataTransfer.setData('text/plain', 'orca-session-group');
    e.dataTransfer.effectAllowed = 'move';
  };
  row.ondragend = () => {
    drag = null;
    scheduleVirtualSessionWindows();
    document.querySelectorAll('.drop').forEach((n) => n.classList.remove('drop'));
  };
  let check = null;
  const toggle = () => {
    if (!live()) return;
    if (marked.has(c.id)) marked.delete(c.id);
    else if (marked.size < 500) marked.add(c.id);
    if (check) check.checked = marked.has(c.id);
    row.classList.toggle('checked', marked.has(c.id));
    syncBulk();
  };
  if (organizing) {
    check = tag('input');
    check.type = 'checkbox';
    check.setAttribute('aria-label', '选择 ' + c.title);
    check.checked = marked.has(c.id);
    check.onchange = toggle;
    row.classList.toggle('checked', check.checked);
    row.append(check);
  }
  const title = btn('', organizing ? toggle : () => openChat(c), 'open', c.title);
  title.removeAttribute('title');
  title.setAttribute('aria-pressed', String(selected));
  const custom = (view.state.icons || []).find((x) => x.chat === c.id)?.icon;
  if (custom) title.append(icon(custom));
  const nm = tag('span', 'name', c.title);
  nm.dataset.truncTip = c.title;
  title.append(nm);
  if (isCronTitle(c.title)) {
    const ct = tag('span', 'cron-tag');
    ct.append(icon('clock'), tag('span', '', '定时'));
    title.append(ct);
  }
  appendTime(title, c.lastActivityAt);
  stampStatus(title, current, c.id);
  let trigger;
  const cm = (e) => {
    if (!live()) return;
    openChatMenu(g, c, index, length, groups, custom, e, trigger);
  };
  row.append(title);
  if (!organizing) {
    if (groupChatSort(g) === 'manual') row.append(makeGrip('chat', row, g));
    trigger = menuButton(cm, '移动 ' + c.title, false);
    row.append(trigger);
    row.oncontextmenu = (e) => {
      e.preventDefault();
      cm(e);
    };
  }
  wrap.append(row);
  return row;
}
