function openExternalTarget(c) {
  return openSession('openTarget', { bot: c.bot, chat: c.id }, { bot: c.bot, chat: c.id }, '未能打开会话');
}
