function openChatMenu(g, c, index, length, groups, custom, ev, trigger) {
  const destinations = groups.filter((x) => x.id !== g.id),
    entries = [];
  if (destinations.length)
    entries.push({
      label: '移动到分组',
      glyph: 'move',
      key: '›',
      run: (a) =>
        openOverflowMenu(
          'move',
          '移动到分组',
          null,
          a,
          destinations.map((dest) => ({
            label: dest.name,
            glyph: 'folder',
            run: () => change('move', dest.id, { chat: c.id }),
          })),
        ),
    });
  entries.push({
    label: '会话图标',
    glyph: 'folder',
    run: (a) =>
      openChoice('chatIcon', { id: c.id, title: c.title, icon: custom || '' }, { currentTarget: a }),
  });
  if (groupChatSort(g) === 'manual' && (index > 0 || index < length - 1)) {
    entries.push(null);
    if (index > 0)
      entries.push({
        label: '上移会话',
        glyph: 'up',
        run: () => change('reorderChat', g.id, { chat: c.id, direction: 'up' }),
      });
    if (index < length - 1)
      entries.push({
        label: '下移会话',
        glyph: 'down',
        run: () => change('reorderChat', g.id, { chat: c.id, direction: 'down' }),
      });
  }
  entries.push(
    null,
    { label: '设置编号', glyph: 'number', run: () => goJump({ bot: current, chat: c.id, title: c.title }) },
    { label: '隐藏会话', glyph: 'eyeOff', run: () => change('hide', null, { chat: c.id }) },
  );
  openOverflowMenu('chat', '管理 ' + c.title, ev, trigger, entries);
}
