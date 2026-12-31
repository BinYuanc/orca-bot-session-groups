function drawHidden() {
  const items = hiddenChats();
  const h = tag('div', 'hidden-head');
  h.append(
    btn(
      '‹ 返回',
      () => {
        hiddenMode = false;
        draw();
      },
      'back',
    ),
    tag('strong', '', '已隐藏会话（' + items.length + '）'),
  );
  if (items.length) h.append(btn('恢复全部', () => change('restoreAll', null), 'restore-all'));
  list.append(
    h,
    tag('div', 'hidden-bot', '当前 Bot：' + (botList.find((b) => b.id === current)?.name || '')),
  );
  if (!items.length) list.append(tag('p', 'empty-hidden', '没有隐藏的会话'));
  for (const c of items) {
    const r = tag('div', 'hidden-row'),
      n = tag('div', 'hidden-name'),
      group =
        view.state.groups.find((g) => g.id === view.state.links.find((l) => l.chat === c.id)?.group)?.name ||
        '未分组';
    n.append(sessionTitleNode('span', 'name', c), tag('span', 'destination', '恢复至 ' + group));
    const b = btn(
      '恢复',
      () => change('restore', null, { chat: c.id }),
      'restore',
      '恢复 ' + sessionDisplayTitle(c),
    );
    r.append(n, b);
    list.append(r);
  }
}
