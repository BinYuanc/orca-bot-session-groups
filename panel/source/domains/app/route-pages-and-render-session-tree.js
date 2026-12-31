function renderPanel() {
  document.documentElement.dataset.flow = String(flowPreference().enabled);
  document.documentElement.dataset.density = prefs.density;
  document.documentElement.dataset.settings = String(!!settingsMode);
  document.documentElement.dataset.secondary = String(
    !!settingsMode || hiddenMode || jumpMode || reminderMode || aboutMode,
  );
  document.documentElement.dataset.bento = String(
    bentoMode && !settingsMode && !hiddenMode && !jumpMode && !reminderMode && !aboutMode,
  );
  syncTheme();
  renderDecor();
  syncTitle(document.documentElement.dataset.secondary !== 'true' && !!view);
  $('bento-toggle').replaceChildren(
    icon(bentoMode ? 'right' : 'grid'),
    tag('span', '', bentoMode ? '会话树' : '总览'),
  );
  $('bento-toggle').setAttribute('aria-pressed', String(bentoMode));
  $('bento-toggle').setAttribute('aria-label', bentoMode ? '返回会话树' : 'Bento 总览');
  $('bento-toggle').title = bentoMode ? '返回会话树' : '总览';
  const mode = jumpMode
      ? 'jump'
      : settingsMode ||
        (hiddenMode
          ? 'hidden'
          : reminderMode
            ? 'reminders'
            : aboutMode
              ? 'about'
              : bentoMode
                ? 'bento'
                : 'main'),
    keepTop = lastDrawMode === mode && lastDrawBot === current ? list.scrollTop : 0;
  lastDrawMode = mode;
  lastDrawBot = current;
  drawTop();
  drawBots();
  drawUndo();
  stopAbout();
  resetVirtualSessionWindows();
  list.replaceChildren();
  editor.replaceChildren();
  if (!view) return;
  if (!bridgeStarted) {
    bridgeStarted = true;
    refreshBridgeInfo();
  }
  if (jumpMode) {
    drawJump();
    list.scrollTop = keepTop;
    return;
  }
  if (settingsMode) {
    settingsPage();
    list.scrollTop = keepTop;
    return;
  }
  if (hiddenMode) {
    drawHidden();
    list.scrollTop = keepTop;
    return;
  }
  if (reminderMode) {
    drawReminderPage();
    list.scrollTop = keepTop;
    return;
  }
  if (aboutMode) {
    drawAbout();
    list.scrollTop = keepTop;
    return;
  }
  if (bentoMode) {
    drawBento();
    list.scrollTop = keepTop;
    return;
  }
  drawEditor();
  const s = view.state,
    links = new Map(s.links.map((l) => [l.chat, l.group]));
  let gs = s.groups.slice();
  const visible = visibleChats(),
    ordinary = visible.filter((c) => !c.home),
    byGroup = new Map();
  for (const c of ordinary) {
    const gid = links.get(c.id) || null;
    if (!byGroup.has(gid)) byGroup.set(gid, []);
    byGroup.get(gid).push(c);
  }
  if (prefs.groupSort === 'recent') {
    const latest = (g) =>
      (byGroup.get(g.id) || []).reduce((maximum, c) => Math.max(maximum, c.lastActivityAt || 0), 0);
    gs.sort((a, b) => latest(b) - latest(a));
  }
  gs.sort((a, b) => Number(!!b.pinned) - Number(!!a.pinned));
  const groups = [...gs, { id: null, name: '未分组', fold: !s.unfolded }].map((g) => ({
    ...g,
    fold: prefs.rememberFold ? g.fold : (localFold.get(g.id ?? '_none') ?? false),
  }));
  for (const h of visible.filter((c) => c.home)) drawHome(h);
  drawWaiting();
  if (organizing) drawBulk(groups);
  for (const g of groups) {
    const origin = current,
      ticket = serial,
      live = () => !busy && current === origin && serial === ticket;
    const wrap = tag('section', 'g');
    wrap.dataset.group = g.id || '';
    wrap.dataset.pinned = String(!!g.pinned);
    wrap.dataset.closed = String(g.fold);
    if (g.id) {
      wrap.dataset.color = g.color && g.color !== 'auto' ? g.color : groupColor(g.id);
      if (customColor(g.color)) {
        wrap.dataset.custom = 'true';
        wrap.style.setProperty('--custom-color', g.color);
      }
    }
    const rows = orderedRows(byGroup.get(g.id) || [], g),
      pinnedCount = sessionPinnedPrefix(rows);
    const h = tag('div', 'ghead'),
      fold = btn('', () => toggleFold(g), 'fold', (g.fold ? '▸ ' : '▾ ') + g.name);
    fold.removeAttribute('title');
    fold.setAttribute('aria-expanded', String(!g.fold));
    const tile = tag('span', 'group-icon');
    tile.append(icon(g.id ? (g.icon ?? 'folder') : 'layers'));
    if (g.id && g.icon === '') tile.hidden = true;
    fold.append(icon(g.fold ? 'right' : 'down', 'arrow'), tile, tag('span', 'name', g.name));
    h.append(fold);
    if (g.pinned) {
      const pin = tag('span', 'group-pin');
      pin.dataset.tip = '已置顶分组';
      pin.append(icon('pin'));
      h.append(pin);
    }
    const latestChat = rows.reduce((latest, c) => (!latest || recent(c, latest) < 0 ? c : latest), null),
      latest = latestChat?.lastActivityAt || 0;
    if (g.fold) {
      if (latestChat) {
        const pv = sessionTitleNode('span', 'fold-preview', latestChat);
        pv.dataset.tip = '最新：' + (pv.dataset.tip || sessionDisplayTitle(latestChat));
        delete pv.dataset.truncTip;
        h.append(pv);
      }
      appendTime(h, latest);
    }
    if (prefs.showCount) fold.append(tag('span', 'count', String(rows.length)));
    if (g.id) {
      if (prefs.groupSort === 'manual' && !organizing) h.append(makeGrip('group', wrap, g));
      let trigger;
      const gm = (e) => {
        if (!live()) return;
        openGroupMenu(g, e, trigger);
      };
      trigger = menuButton(gm, '管理 ' + g.name, false);
      h.append(trigger);
      h.onkeydown = (e) => {
        if (e.key === 'F2' && live() && !e.target.matches('input,textarea')) {
          e.preventDefault();
          e.stopPropagation();
          openGroupMenu(g, e, trigger, true);
        }
      };
      h.oncontextmenu = (e) => {
        e.preventDefault();
        gm(e);
      };
    }
    wrap.append(h);
    wrap.ondragover = (e) => {
      if (live() && drag && drag.bot === origin) {
        e.preventDefault();
        wrap.classList.add('drop');
      }
    };
    wrap.ondragleave = (e) => {
      if (!wrap.contains(e.relatedTarget)) wrap.classList.remove('drop');
    };
    wrap.ondrop = (e) => {
      e.preventDefault();
      wrap.classList.remove('drop');
      if (live() && drag && drag.bot === origin && drag.group !== g.id) {
        const c = drag.chat;
        drag = null;
        change('move', g.id, { chat: c });
      }
    };
    if (!g.fold) {
      if (!rows.length) wrap.append(tag('div', 'empty', g.id ? '拖会话到这里' : '没有未分组会话'));
      if (rows.length >= virtualSessionThreshold)
        registerVirtualSessionGroup(wrap, h, g, rows, groups, pinnedCount);
      else rows.forEach((c, i) => drawRow(wrap, g, c, i, rows.length, groups, pinnedCount));
    }
    list.append(wrap);
  }
  list.scrollTop = keepTop;
  syncVirtualSessionWindows(false);
  syncGroupIndicators();
  syncFlowLines();
}
