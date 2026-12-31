function elapsed(t) {
  if (!Number.isSafeInteger(t) || t < 946684800000 || t > Date.now() + 60000) return '';
  let m = Math.max(0, Math.floor((Date.now() - t) / 60000));
  return m < 1
    ? 'now'
    : m < 60
      ? m + 'm'
      : m < 1440
        ? Math.floor(m / 60) + 'h'
        : Math.floor(m / 1440) + 'd';
}
function heatLevel(t) {
  if (!Number.isSafeInteger(t) || t < 946684800000) return 'cool';
  const m = Math.max(0, Math.floor((Date.now() - t) / 60000));
  return m <= 15 ? 'hot' : m <= 120 ? 'warm' : m <= 1440 ? 'cool' : 'cold';
}
function timeNode(t) {
  if (!prefs.showTime) return null;
  const label = elapsed(t);
  if (!label) return null;
  const e = tag('span', 'meta', label);
  e.dataset.activityAt = String(t);
  e.dataset.heat = heatLevel(t);
  e.dataset.tip = new Date(t).toLocaleString('zh-CN');
  return e;
}
function appendTime(parent, t) {
  const e = timeNode(t);
  if (e) parent.append(e);
}

function syncActivityTimes() {
  for (const node of list.querySelectorAll('[data-activity-at]')) {
    const at = Number(node.dataset.activityAt),
      text = elapsed(at),
      heat = heatLevel(at);
    if (node.textContent !== text) node.textContent = text;
    if (node.dataset.heat !== heat) node.dataset.heat = heat;
  }
}

function patchActivityTime(parent, at) {
  if (!parent) return;
  const old = parent.querySelector(':scope > [data-activity-at]'),
    next = timeNode(at);
  if (old && next) old.replaceWith(next);
  else if (old) old.remove();
  else if (next) parent.append(next);
}
