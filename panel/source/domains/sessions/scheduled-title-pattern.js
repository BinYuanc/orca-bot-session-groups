const isCronTitle = (t) =>
  /^(每日|每周|每月|定时|巡检|自动|cron\b|\d{1,2}:\d{2})/i.test(String(t || '').trim());
