function drawReminderPage() {
  list.replaceChildren();
  const page = tag('section', 'reminder-page'),
    head = tag('div', 'settings-head');
  head.append(
    btn(
      '‹ 返回',
      () => {
        reminderMode = false;
        draw();
      },
      'back',
    ),
    tag('h2', '', '已收起提醒'),
  );
  page.append(head);
  const rows = waitingRows().filter((c) => c.dismissed);
  page.append(tag('p', 'help', '收起只影响分组面板，原待办仍然存在。'));
  if (!rows.length)
    page.append(
      tag('p', 'empty-hidden', statusFresh() ? '暂无已确认的已收起提醒' : '状态未确认，请刷新后查看。'),
    );
  for (const c of rows) {
    const r = tag('div', 'restore-reminder-row'),
      main = tag('div', 'restore-reminder-main');
    main.append(
      sessionTitleNode('span', 'name', c, c.bot),
      tag('span', 'destination', c.botName + ' · ' + (c.needsCount ? c.needsCount + ' 待办' : '等待')),
    );
    stampStatus(main, c.bot, c.id);
    r.append(
      main,
      btn(
        '恢复',
        () => changeReminder(c, true),
        'restore',
        '恢复提醒：' + c.botName + ' · ' + sessionDisplayTitle(c, c.bot),
      ),
    );
    page.append(r);
  }
  list.append(page);
}
