const btn = (txt, fn, cl = '', label = '') => {
  let e = tag('button', cl, txt);
  e.type = 'button';
  if (label) {
    e.title = label;
    e.setAttribute('aria-label', label);
  }
  const origin = current,
    ticket = serial;
  e.onclick = (...args) => {
    if (!busy && origin === current && ticket === serial) return fn(...args);
  };
  return e;
};
