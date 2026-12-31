function openChatMenu(g, c, index, segmentStart, segmentEnd, groups, custom, ev, trigger) {
  const destinations = groups.filter((x) => x.id !== g.id),
    entries = [],
    meta = sessionMetadata(c),
    title = sessionDisplayTitle(c);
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
  entries.push(
    {
      label: '重命名',
      glyph: 'pencil',
      key: '仅显示',
      run: (a) =>
        openChoice(
          'chatAlias',
          { id: c.id, title, originalTitle: c.title, alias: meta?.alias || '' },
          { currentTarget: a },
        ),
    },
    {
      label: '会话颜色',
      glyph: 'palette',
      run: (a) =>
        openChoice('chatColor', { id: c.id, title, color: meta?.color || null }, { currentTarget: a }),
    },
    {
      label: '会话图标',
      glyph: 'folder',
      run: (a) => openChoice('chatIcon', { id: c.id, title, icon: custom || '' }, { currentTarget: a }),
    },
    {
      label: meta?.pinned ? '取消组内置顶' : '组内置顶',
      glyph: 'pin',
      run: () => change('setChatPinned', null, { chat: c.id, pinned: !meta?.pinned }),
    },
  );
  if (groupChatSort(g) === 'manual' && (index > segmentStart || index < segmentEnd)) {
    entries.push(null);
    if (index > segmentStart)
      entries.push({
        label: '上移会话',
        glyph: 'up',
        run: () => change('reorderChat', g.id, { chat: c.id, direction: 'up' }),
      });
    if (index < segmentEnd)
      entries.push({
        label: '下移会话',
        glyph: 'down',
        run: () => change('reorderChat', g.id, { chat: c.id, direction: 'down' }),
      });
  }
  entries.push(
    null,
    {
      label: '设置编号',
      glyph: 'number',
      run: () => goJump({ bot: current, chat: c.id, title: c.title, displayTitle: title }),
    },
    { label: '隐藏会话', glyph: 'eyeOff', run: () => change('hide', null, { chat: c.id }) },
  );
  openOverflowMenu('chat', '管理 ' + title, ev, trigger, entries);
}
