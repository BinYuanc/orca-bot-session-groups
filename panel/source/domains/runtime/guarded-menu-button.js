function menuButton(fn, label, expanded) {
  const e = btn('', fn, 'more', label);
  e.append(icon('more'));
  e.setAttribute('aria-expanded', String(expanded));
  return e;
}
