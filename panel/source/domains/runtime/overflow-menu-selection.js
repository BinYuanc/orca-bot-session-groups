function openOverflowMenu(kind, label, ev, anchor, entries) {
  const surf = openMenuSurface(kind, label, ev, anchor);
  if (!surf) return;
  const { box, live, place, focusables } = surf;
  for (const v of entries) {
    if (!v) {
      box.append(menuSep());
      continue;
    }
    box.append(
      menuRow(v, () => {
        if (!live()) return;
        closeGroupMenu(false);
        v.run(anchor);
      }),
    );
  }
  place();
  focusables()[0]?.focus();
}
