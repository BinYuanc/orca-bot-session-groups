async function jumpRpc(name, p = {}, ms = 32000) {
  let timer;
  try {
    return await Promise.race([
      api(name, p),
      new Promise((_, reject) => {
        timer = setTimeout(
          () => reject(Error('未收到操作回执，可能已执行；请确认原会话或重新读取编号后再试。')),
          ms,
        );
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}
function jumpPending(n, text) {
  const row = list.querySelector('.slot-row[data-slot="' + n + '"] .slot-text');
  if (!row) return () => {};
  let meta = row.querySelector('.slot-meta'),
    created = false;
  if (!meta) {
    meta = tag('span', 'slot-meta');
    row.append(meta);
    created = true;
  }
  const before = meta.textContent;
  meta.textContent = text;
  return () => {
    if (meta.isConnected) {
      if (created) meta.remove();
      else meta.textContent = before;
    }
  };
}
