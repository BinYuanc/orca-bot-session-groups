// The group menu and full picker share a single preset palette.
function renderColorSwatches(container, { labels, selected, createButton, onSelect, variant = 'compact' }) {
  const picker = variant === 'picker',
    presets = ['none', 'gray', '0', '1', '2', '3', '4', '5'];
  const ordered = picker ? ['auto', ...presets] : [...presets, 'auto'];
  for (const key of ordered) {
    const label = labels[key],
      item = createButton('', () => onSelect(key), picker ? 'choice-option' : 'gm-swatch', label);
    if (picker) item.dataset.swatch = key;
    item.setAttribute('aria-pressed', String(selected === key));
    const swatch = tag('span', 'color-swatch');
    if (picker) swatch.setAttribute('aria-hidden', 'true');
    else {
      swatch.dataset.swatch = key;
      item.dataset.swatch = key;
    }
    item.append(swatch);
    if (picker) item.append(tag('span', 'choice-label', label));
    container.append(item);
  }
}
