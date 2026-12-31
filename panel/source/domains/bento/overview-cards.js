function bindSpotlight(grid) {
  let active = null,
    frame = 0,
    last = null;
  const allowed = () =>
    !matchMedia('(prefers-reduced-motion: reduce)').matches && !matchMedia('(pointer: coarse)').matches;
  const clear = () => {
    if (active) active.removeAttribute('data-spotlight');
    active = null;
    last = null;
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
  };
  grid.addEventListener('pointermove', (e) => {
    if (!allowed() || e.pointerType === 'touch') {
      clear();
      return;
    }
    const card = e.target.closest('.bento-card');
    if (!card || !grid.contains(card)) {
      clear();
      return;
    }
    last = { card, x: e.clientX, y: e.clientY };
    if (frame) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      if (!last || !allowed() || !grid.isConnected) {
        clear();
        return;
      }
      const { card, x, y } = last;
      if (active && active !== card) active.removeAttribute('data-spotlight');
      active = card;
      const r = card.getBoundingClientRect();
      card.style.setProperty('--mx', Math.round(x - r.left) + 'px');
      card.style.setProperty('--my', Math.round(y - r.top) + 'px');
      card.dataset.spotlight = 'true';
    });
  });
  grid.addEventListener('pointerleave', clear);
  grid.addEventListener('pointercancel', clear);
}
function drawBento() {
  const prev = list.querySelector('.bento-page'),
    fresh = statusFresh(),
    rows = allStatusRows(),
    shown = rows.filter((c) => c.hidden === false),
    coverage = statusSnap?.coverage;
  const waiting = rows.filter((c) => c.state === 'needs' && !c.dismissed),
    dismissed = rows.filter((c) => c.state === 'needs' && c.dismissed),
    working = shown.filter((c) => c.state === 'working'),
    focus = shown.filter((c) => Number.isInteger(c.slot)).sort((a, b) => a.slot - b.slot),
    activity = shown.filter((c) => elapsed(c.lastActivityAt)).sort(recent);
  // Only rendered items and section counts affect the DOM. Never stringify the complete
  // cross-Bot snapshot simply to determine whether six preview cards changed.
  const preview = (key, items) => [items.length, items.slice(0, bentoExpand.has(key) ? items.length : 6)],
    sig = JSON.stringify([
      fresh,
      !fresh && refreshing,
      statusSnap?.partial,
      coverage?.chatsComplete,
      rows.some((c) => c.hidden === null),
      prefs.showTime,
      Math.floor(Date.now() / 60000),
      [...bentoExpand],
      dismissExpanded,
      preview('needs', waiting),
      preview('working', working),
      preview('focus', focus),
      preview('recent', activity),
      dismissed.length,
      dismissExpanded ? dismissed : null,
    ]);
  if (prev?.dataset.renderSig === sig) return;
  prev?.remove();
  const p = tag('section', 'bento-page');
  p.dataset.renderSig = sig;
  p.setAttribute('aria-label', 'Bento 总览');
  list.append(p);
  const head = tag('div', 'bento-head');
  head.append(
    tag('span', 'bento-scope', '全部本机 Bot'),
    btn('刷新', () => refreshStatus(true), 'bento-refresh', '刷新总览'),
  );
  p.append(head);
  if (!fresh) {
    p.append(tag('p', 'bento-note', refreshing ? '正在读取真实状态…' : '状态未确认，暂不展示会话统计。'));
  }
  const incomplete = !fresh || statusSnap.partial,
    visibleIncomplete = !fresh || !coverage?.chatsComplete || rows.some((c) => c.hidden === null),
    section = (key, title, items, tint, empty, partial) => {
      const block = tag('section', 'bento-section'),
        hd = tag('div', 'bento-heading');
      hd.append(
        tag('span', 'bento-marker ' + tint),
        tag('h3', '', title),
        tag(
          'span',
          'bento-count',
          fresh ? (items.length ? String(items.length) + (partial ? '+' : '') : partial ? '—' : '0') : '—',
        ),
      );
      block.append(hd);
      if (!items.length) {
        block.append(tag('p', 'bento-empty', fresh ? empty : '未确认'));
        p.append(block);
        return;
      }
      const cards = tag('div', 'bento-cards');
      bindSpotlight(cards);
      const max = bentoExpand.has(key) ? items.length : 6;
      for (const c of items.slice(0, max)) {
        const wrap = tag('div', 'bento-card ' + tint),
          open = btn(
            '',
            () => openExternalTarget(c),
            'bento-open',
            '打开 ' + c.botName + ' · ' + sessionDisplayTitle(c, c.bot),
          );
        const ct = sessionTitleNode('span', 'bento-title', c, c.bot);
        stampStatus(ct, c.bot, c.id);
        const info = tag('span', 'bento-meta');
        info.append(tag('span', 'bento-bot', c.botName));
        if (key === 'needs') {
          info.append(
            tag('span', '', c.needsCount ? c.needsCount + (c.itemComplete ? '' : '+') + ' 待办' : '等待'),
          );
          if (c.hidden) info.append(tag('span', '', '已隐藏'));
        } else if (key === 'focus') info.append(tag('span', 'bento-slot', '已编号 ' + c.slot));
        else if (prefs.showTime && elapsed(c.lastActivityAt))
          info.append(tag('span', '', elapsed(c.lastActivityAt)));
        open.append(ct, info);
        wrap.append(open);
        if (key === 'needs')
          wrap.append(
            btn(
              '×',
              () => changeReminder(c, false),
              'bento-dismiss',
              '收起本次提醒：' + c.botName + ' · ' + sessionDisplayTitle(c, c.bot),
            ),
          );
        cards.append(wrap);
      }
      block.append(cards);
      if (items.length > 6)
        block.append(
          btn(
            bentoExpand.has(key) ? '收起' : '展开其余 ' + (items.length - 6) + ' 条',
            () => {
              if (bentoExpand.has(key)) bentoExpand.delete(key);
              else bentoExpand.add(key);
              drawBento();
            },
            'bento-more',
          ),
        );
      p.append(block);
    };
  if (waiting.length)
    section(
      'needs',
      '等你拍板',
      waiting,
      'needs',
      incomplete ? '没有已确认未收起提醒' : '暂无已确认提醒',
      incomplete,
    );
  let dismissalBlock = null;
  if (dismissed.length) {
    const d = tag('div', 'bento-dismissed');
    d.append(
      btn(
        (dismissExpanded ? '收起列表' : '已收起提醒') + '（' + dismissed.length + '）',
        () => {
          dismissExpanded = !dismissExpanded;
          drawBento();
        },
        'dismiss-link',
      ),
    );
    if (dismissExpanded)
      for (const c of dismissed) {
        const r = tag('div', 'bento-restore');
        r.append(
          tag('span', '', c.botName + ' · ' + sessionDisplayTitle(c, c.bot)),
          btn(
            '恢复',
            () => changeReminder(c, true),
            '',
            '恢复提醒：' + c.botName + ' · ' + sessionDisplayTitle(c, c.bot),
          ),
        );
        d.append(r);
      }
    if (waiting.length) p.append(d);
    else dismissalBlock = d;
  }
  section(
    'working',
    '进行中',
    working,
    'working',
    incomplete ? '没有已确认运行会话' : '暂无运行会话',
    incomplete,
  );
  const drawFocus = () =>
    section(
      'focus',
      '重点 · 已编号',
      focus,
      'focus',
      visibleIncomplete ? '编号会话可见性未确认' : '暂无可见的已编号会话',
      visibleIncomplete,
    );
  if (focus.length) drawFocus();
  section(
    'recent',
    '最近活跃',
    activity,
    'recent',
    visibleIncomplete ? '最近活动未确认' : '没有带有效活动时间的可见会话',
    visibleIncomplete,
  );
  if (!focus.length) drawFocus();
  if (dismissalBlock) p.append(dismissalBlock);
  if (incomplete)
    p.append(
      tag(
        'p',
        'bento-note',
        '仅显示已确认数据。未覆盖原生 asks；未知状态不等于空闲。' +
          (coverage?.chatsComplete ? '' : '部分 Bot/会话未确认。'),
      ),
    );
}
async function toggleBento() {
  if (busy || !view || settingsMode || hiddenMode || jumpMode) return;
  const ticket = serial,
    bot = current;
  lock(true);
  try {
    if (!bentoMode) {
      await persistAnchor();
      if (ticket !== serial) return;
      bentoMode = true;
      menu = '';
      edit = null;
      organizing = false;
      marked.clear();
      topMenu = false;
      draw();
    } else {
      bentoMode = false;
      draw();
      await restoreAnchor(bot, ticket);
    }
  } finally {
    if (ticket === serial) {
      lock(false);
      if (bentoMode) refreshStatus();
    }
  }
}
