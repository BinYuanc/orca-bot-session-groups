function selectField(label, choices, value, fn) {
  const e = tag('select');
  e.setAttribute('aria-label', label);
  for (const [k, v] of Object.entries(choices)) e.add(new Option(v, k));
  e.value = value;
  const origin = current,
    ticket = serial;
  e.onchange = () => {
    if (!busy && origin === current && ticket === serial) fn(e.value);
  };
  return e;
}
