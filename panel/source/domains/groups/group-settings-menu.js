function openGroupMenu(g, ev, trigger, renameNow = false) {
  if (busy || !view || !g.id) return;
  const anchor = trigger || ev?.currentTarget,
    surf = openMenuSurface('group', '管理 ' + g.name, ev, anchor);
  if (!surf) return;
  const { box, live, place } = surf;
  const source = view,
    origin = current,
    rev = source.state.rev,
    valid = () => live() && source.state.rev === rev && source.state.groups.some((x) => x.id === g.id);
  const count = visibleChats().filter(
    (c) => !c.home && source.state.links.some((l) => l.chat === c.id && l.group === g.id),
  ).length;
  const focusGroup = () => {
    if (current === origin)
      (
        [...list.querySelectorAll('.g[data-group]')]
          .find((x) => x.dataset.group === g.id)
          ?.querySelector('.ghead > .more') || bots.querySelector('[aria-selected=true]')
      )?.focus({ preventScroll: true });
  };
  const commit = async (op, p = {}) => {
    if (!valid()) return;
    closeGroupMenu(false);
    await change(op, g.id, p);
    focusGroup();
  };
  const head = tag('div', 'gm-head'),
    dot = tag('span', 'gm-color-dot'),
    label = tag('span', 'gm-name', g.name),
    renameInput = tag('input', 'gm-name-input'),
    num = tag('span', 'overflow-badge', String(count));
  dot.dataset.swatch = g.color && g.color !== 'auto' ? g.color : groupColor(g.id);
  if (customColor(g.color)) dot.style.background = g.color;
  renameInput.value = g.name;
  renameInput.maxLength = 60;
  renameInput.setAttribute('aria-label', '分组名称');
  renameInput.hidden = true;
  const editName = () => {
    if (!valid()) return;
    label.hidden = true;
    renameInput.hidden = false;
    renameInput.focus();
    renameInput.select();
  };
  label.ondblclick = editName;
  renameInput.onkeydown = (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      if (renameInput.value.trim()) commit('rename', { name: renameInput.value });
    }
  };
  const iconEdit = btn(
    '',
    () => {
      if (!valid()) return;
      closeGroupMenu(false);
      openChoice('groupIcon', g, { currentTarget: anchor });
    },
    'gm-icon-edit',
    '分组图标',
  );
  iconEdit.append(icon(g.icon || 'folder'));
  head.append(dot, label, renameInput, iconEdit, num);
  box.append(head, menuSep());
  const rename = menuRow({ label: '重命名', glyph: 'pencil', key: 'F2' }, editName),
    pin = menuRow({ label: '置顶分组', glyph: 'pin', trailing: g.pinned ? 'check' : null }, () =>
      commit('setGroupPinned', { pinned: !g.pinned }),
    );
  pin.setAttribute('role', 'menuitemcheckbox');
  pin.setAttribute('aria-checked', String(!!g.pinned));
  box.append(rename, pin, menuSep(), tag('div', 'gm-caption', '外观与排序'));
  const colors = tag('div', 'gm-colors'),
    chosen = g.color || 'auto';
  renderColorSwatches(colors, {
    labels: colorNames,
    selected: chosen,
    createButton: btn,
    onSelect: (k) => commit('style', { color: k, icon: g.icon ?? 'folder' }),
  });
  const custom = btn(
    '',
    () => {
      if (!valid()) return;
      closeGroupMenu(false);
      openChoice('groupColor', g, { currentTarget: anchor, customOnly: true });
    },
    'gm-swatch gm-custom',
    '自定义颜色',
  );
  custom.setAttribute('aria-pressed', String(customColor(chosen)));
  custom.append(icon('palette'));
  colors.append(custom);
  box.append(colors);
  const seg = tag('div', 'gm-sort');
  seg.setAttribute('aria-label', '组内会话排序');
  for (const [k, n] of [
    ['recent', '最近'],
    ['name', '名称'],
    ['manual', '手动'],
  ]) {
    const b = btn(n, () => commit('setGroupSort', { sort: k }), '', n);
    b.setAttribute('aria-pressed', String(groupChatSort(g) === k));
    seg.append(b);
  }
  box.append(seg, menuSep());
  let armed = false;
  const danger = menuRow({ label: '解散分组', glyph: 'trash', danger: true, key: '会话保留' }, () => {
    if (!valid()) return;
    if (!armed) {
      armed = true;
      danger.classList.add('gm-armed');
      danger.querySelector('.overflow-label').textContent = '确认解散分组';
      danger.setAttribute('aria-label', '确认解散分组（会话保留）');
      return;
    }
    commit('remove');
  });
  box.append(danger, tag('div', 'gm-hint', '↑↓ 选择　Enter 确认　Esc 关闭'));
  box.addEventListener('keydown', (e) => {
    if (e.key === 'F2' && !e.target.matches('input')) {
      e.preventDefault();
      e.stopPropagation();
      editName();
    }
  });
  place();
  if (renameNow) editName();
  else rename.focus();
}
