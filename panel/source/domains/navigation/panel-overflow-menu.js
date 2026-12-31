function openHeaderMenu(ev) {
  const anchor = $('options'),
    entries = [
      { label: '刷新会话', glyph: 'refresh', key: 'F5', run: () => boot() },
      { label: '刷新状态', glyph: 'refresh', run: () => refreshStatus(true) },
    ];
  if (view) {
    const n = waitingRows().filter((c) => c.dismissed).length,
      hidden = hiddenChats().length;
    entries.push(
      null,
      { label: '编号跳转', glyph: 'number', key: 'Ctrl+J', run: () => goJump() },
      {
        label: '已收起提醒',
        glyph: 'bell',
        badge: n > 0 ? n : statusFresh() && !statusSnap.partial ? 0 : '—',
        run: () => {
          reminderMode = true;
          menu = '';
          edit = null;
          draw();
        },
      },
      {
        label: '整理会话',
        glyph: 'list',
        run: () => {
          bentoMode = false;
          organizing = true;
          marked.clear();
          menu = '';
          draw();
        },
      },
      null,
      {
        label: '设置',
        glyph: 'settings',
        run: () => {
          hiddenMode = false;
          settingsDraft = { ...prefs };
          settingsBase = { ...prefs };
          settingsMode = 'main';
          list.scrollTop = 0;
          dataText = '';
          importPreview = null;
          draw();
        },
      },
      {
        label: '已隐藏会话',
        aria: '已隐藏会话（' + hidden + '）',
        glyph: 'eyeOff',
        badge: hidden,
        run: () => {
          hiddenMode = true;
          settingsMode = '';
          menu = '';
          edit = null;
          list.scrollTop = 0;
          draw();
        },
      },
      {
        label: '关于',
        glyph: 'info',
        run: () => {
          aboutMode = true;
          aboutEditing = false;
          menu = '';
          edit = null;
          draw();
        },
      },
    );
  }
  openOverflowMenu('header', '更多选项', ev, anchor, entries);
}
