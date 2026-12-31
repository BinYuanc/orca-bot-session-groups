function launchUndo(bot, ids, rev) {
  if (!ids.length) return;
  const t = Date.now() + 10000;
  undoByBot.set(bot, { ids, t, rev });
  setTimeout(() => {
    if (undoByBot.get(bot)?.t === t) {
      undoByBot.delete(bot);
      if (current === bot) drawUndo();
    }
  }, 10030);
}
function drawUndo() {
  const u = $('undo');
  u.replaceChildren();
  const bot = current,
    ticket = serial,
    x = undoByBot.get(bot);
  if (!x || x.t < Date.now() || settingsMode || hiddenMode || reminderMode || aboutMode) return;
  u.append(
    tag('span', '', '已隐藏 ' + x.ids.length + ' 条会话'),
    btn(
      '撤销',
      async () => {
        if (busy || current !== bot || serial !== ticket || undoByBot.get(bot) !== x) return;
        if (view?.state?.rev !== x.rev) {
          undoByBot.delete(bot);
          drawUndo();
          say('分组配置已变更，请在已隐藏会话中恢复。', true);
          return;
        }
        await change('batchRestore', null, { chats: x.ids });
      },
      '',
      '撤销隐藏',
    ),
  );
}
function syncBulk() {
  const b = list.querySelector('.bulk');
  if (!b) return;
  b.querySelector('strong').textContent = '已选 ' + marked.size + ' 条';
  b.querySelectorAll('button[data-batch]').forEach((e) => (e.disabled = !marked.size || busy));
}
function drawBulk(groups) {
  const b = tag('div', 'bulk');
  b.append(
    tag('strong', '', '已选 ' + marked.size + ' 条'),
    btn('退出整理', () => {
      organizing = false;
      marked.clear();
      draw();
    }),
  );
  const sel = tag('select');
  sel.setAttribute('aria-label', '批量目标分组');
  sel.add(new Option('请选择目标组', ''));
  for (const g of groups) sel.add(new Option(g.name, g.id || '_none'));
  b.append(sel);
  const go = btn('批量移动', () => {
    if (!sel.value) {
      say('请先选择目标组', true);
      return;
    }
    change('batchMove', sel.value === '_none' ? null : sel.value, { chats: [...marked] });
  });
  go.dataset.batch = 'move';
  const hide = btn('批量隐藏', () => change('batchHide', null, { chats: [...marked] }));
  hide.dataset.batch = 'hide';
  b.append(go, hide);
  list.append(b);
  syncBulk();
}
