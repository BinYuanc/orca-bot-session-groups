function closeChoice(restore = true) {
  const old = choice;
  choice = null;
  document.getElementById('choice-overlay')?.remove();
  if (restore && old?.trigger?.isConnected) old.trigger.focus();
}
function openChoice(kind, target, ev) {
  if (busy || !view) return;
  const colorMode = kind === 'groupColor' || kind === 'chatColor',
    aliasMode = kind === 'chatAlias',
    choiceLabel = {
      groupColor: '分组颜色',
      groupIcon: '分组图标',
      avatar: '机器人形象',
      chatColor: '会话颜色',
      chatAlias: '重命名会话显示名',
      chatIcon: '会话图标',
    }[kind];
  closeGroupMenu(false);
  closeChoice(false);
  const trigger = ev?.currentTarget || document.activeElement,
    rect = trigger?.getBoundingClientRect(),
    context = {
      kind,
      target: { ...target },
      bot: current,
      ticket: serial,
      trigger,
      source: view,
      rev: view.state.rev,
    };
  choice = context;
  const live = () =>
    choice === context &&
    context.bot === current &&
    context.ticket === serial &&
    context.source === view &&
    context.rev === view.state.rev &&
    !busy;
  const overlay = tag('div', 'choice-overlay');
  overlay.id = 'choice-overlay';
  overlay.addEventListener('click', (e) => {
    if (live() && e.target === overlay) closeChoice();
  });
  const box = tag('section', 'choice-popup'),
    fitChoice = () => {
      if (!rect || !box.isConnected) return;
      const w = box.getBoundingClientRect().width,
        h = box.getBoundingClientRect().height;
      box.style.left = Math.max(8, Math.min(innerWidth - w - 8, rect.left)) + 'px';
      box.style.top = Math.max(8, Math.min(innerHeight - h - 8, rect.bottom + 6)) + 'px';
    };
  box.setAttribute('role', 'dialog');
  box.setAttribute('aria-modal', 'true');
  box.setAttribute('aria-label', choiceLabel);
  box.tabIndex = -1;
  const head = tag('div', 'choice-head');
  head.append(
    tag('strong', '', choiceLabel),
    btn(
      '×',
      () => {
        if (live()) closeChoice();
      },
      'choice-close',
      '关闭选择器',
    ),
  );
  box.append(head, tag('div', 'choice-target', target.name || target.title || ''));
  const grid = tag('div', colorMode ? 'choice-grid color-grid' : 'choice-grid icon-grid'),
    value = colorMode
      ? target.color || 'auto'
      : kind === 'groupIcon'
        ? (target.icon ?? 'folder')
        : target.icon || '';
  const save = (v) => {
    if (!live()) return;
    closeChoice(false);
    if (kind === 'avatar') saveAvatar(target.key, v);
    else if (kind === 'chatIcon') change('chatIcon', null, { chat: target.id, icon: v });
    else if (kind === 'chatColor')
      change('setChatColor', null, { chat: target.id, color: v === 'auto' ? null : v });
    else if (aliasMode) change('setChatAlias', null, { chat: target.id, alias: v });
    else
      change('style', target.id, {
        color: kind === 'groupColor' ? v : target.color || 'auto',
        icon: kind === 'groupIcon' ? v : (target.icon ?? 'folder'),
      });
  };
  if (colorMode) {
    renderColorSwatches(grid, {
      labels: kind === 'chatColor' ? { ...colorNames, auto: '跟随分组' } : colorNames,
      selected: kind === 'chatColor' && target.color === 'auto' ? '' : value,
      createButton: btn,
      onSelect: save,
      variant: 'picker',
    });
  } else if (!aliasMode) {
    for (const k of ['', ...Object.keys(iconNames)]) {
      const label = k ? iconNames[k] : '无图标',
        item = btn('', () => save(k), 'choice-option', label);
      item.dataset.swatch = k;
      item.setAttribute('aria-pressed', String(value === k));
      const glyph = tag('span', 'choice-glyph');
      if (k) glyph.append(icon(k));
      else glyph.append(tag('span', 'no-glyph', '／'));
      item.append(glyph);
      item.append(tag('span', 'choice-label', label));
      grid.append(item);
    }
  }
  if (!ev?.customOnly && kind !== 'avatar' && !aliasMode) box.append(grid);
  if (aliasMode) {
    const area = tag('div', 'session-alias-editor'),
      original = tag('p', 'session-alias-original', '原名：' + (target.originalTitle || '')),
      input = tag('input', 'session-alias-input'),
      error = tag('span', 'custom-error'),
      controls = tag('div', 'session-alias-controls');
    input.type = 'text';
    input.value = target.alias || target.originalTitle || '';
    input.placeholder = '输入显示名';
    input.maxLength = 60;
    input.setAttribute('aria-label', '会话显示名');
    const apply = btn(
      '保存',
      () => {
        if (live() && !apply.disabled) {
          const next = input.value.trim();
          save(next && next !== target.originalTitle ? next : null);
        }
      },
      'custom-apply',
      '保存显示名',
    );
    const restore = btn('恢复原名', () => save(null), 'user-icon-entry');
    restore.disabled = !target.alias;
    const update = () => {
      const next = input.value.trim();
      const valid = next.length <= 60 && !/[\x00-\x1f\x7f]/.test(input.value);
      error.textContent = valid ? '' : '显示名最多60个字符';
      input.setAttribute('aria-invalid', String(!valid));
      apply.disabled =
        !valid || next === (target.alias || target.originalTitle || '') || (!target.alias && !next);
    };
    input.oninput = update;
    input.onkeydown = (e) => {
      if (e.key === 'Enter' && !apply.disabled) {
        e.preventDefault();
        apply.click();
      }
    };
    area.append(
      original,
      tag('p', 'session-alias-help', '仅改变插件中的显示名，不修改 Orca 原会话标题。'),
      input,
      error,
    );
    controls.append(restore, apply);
    area.append(controls);
    box.append(area);
    update();
  } else if (colorMode) {
    const custom = tag('div', 'custom-color'),
      title = tag('div', 'custom-title', customColor(value) ? '自定义颜色 · 当前' : '自定义颜色'),
      row = tag('div', 'custom-row'),
      pick = tag('input', 'custom-picker'),
      hex = tag('input', 'custom-hex'),
      sw = customColor(value) ? value : '#6993C1';
    pick.type = 'color';
    pick.value = sw;
    pick.setAttribute('aria-label', '自定义取色');
    hex.type = 'text';
    hex.placeholder = '#RRGGBB';
    hex.value = sw;
    hex.spellcheck = false;
    hex.setAttribute('aria-label', '自定义颜色 HEX');
    hex.autocomplete = 'off';
    const err = tag('span', 'custom-error');
    err.setAttribute('aria-live', 'polite');
    const apply = btn(
      '应用',
      () => {
        if (live() && customColor(hex.value)) save(hex.value.toUpperCase());
      },
      'custom-apply',
      '应用自定义颜色',
    );
    const update = () => {
      const valid = customColor(hex.value);
      apply.disabled = !valid;
      hex.setAttribute('aria-invalid', String(!valid));
      err.textContent = valid ? '' : '请输入 #RRGGBB（6 位十六进制）';
      if (valid) pick.value = hex.value.toUpperCase();
    };
    hex.oninput = update;
    pick.oninput = () => {
      hex.value = pick.value.toUpperCase();
      update();
    };
    hex.onkeydown = (e) => {
      if (e.key === 'Enter' && !apply.disabled) {
        e.preventDefault();
        apply.click();
      }
    };
    row.append(pick, hex, apply);
    custom.append(title, row, err);
    box.append(custom);
    update();
  } else {
    const custom = tag('div', 'custom-user-icon'),
      title = tag('div', 'custom-title', kind === 'avatar' ? '自定义形象' : '自定义图标'),
      actions = tag('div', 'user-icon-actions'),
      edit = tag('div', 'user-icon-edit'),
      preview = tag('span', 'user-icon-preview'),
      err = tag('span', 'custom-error'),
      file = tag('input', 'custom-icon-file'),
      input = tag('input', 'custom-emoji'),
      apply = btn(
        '应用',
        () => {
          if (live() && draft) save(draft);
        },
        'custom-apply',
        kind === 'avatar' ? '应用自定义形象' : '应用自定义图标',
      );
    file.type = 'file';
    file.accept = 'image/png,image/jpeg,image/webp';
    file.hidden = true;
    file.setAttribute('aria-label', '选择本地图片');
    input.type = 'text';
    input.maxLength = 64;
    input.placeholder = '输入一枚 Emoji';
    input.setAttribute('aria-label', '自定义 Emoji');
    input.autocomplete = 'off';
    err.setAttribute('aria-live', 'polite');
    let draft = '',
      mode = '',
      uploadSeq = 0;
    const show = () => {
      preview.replaceChildren();
      if (draft) preview.append(icon(draft));
      else preview.append(tag('span', 'no-glyph', '／'));
      apply.disabled = !draft;
      fitChoice();
    };
    const reset = (m) => {
      uploadSeq++;
      mode = m;
      draft = '';
      edit.hidden = false;
      input.hidden = m !== 'emoji';
      err.textContent = '';
      show();
    };
    const chooseEmoji = btn(
      'Emoji',
      () => {
        if (!live()) return;
        reset('emoji');
        input.value = isEmojiIcon(value) ? value.slice(6) : '';
        input.oninput();
        input.focus();
      },
      'user-icon-entry',
      '自定义 Emoji',
    );
    const chooseImage = btn(
      '上传图片',
      () => {
        if (!live()) return;
        reset('image');
        file.value = '';
        file.click();
      },
      'user-icon-entry',
      '上传本地图片',
    );
    input.oninput = () => {
      if (!live() || mode !== 'emoji') return;
      const v = input.value.trim();
      draft = validEmoji(v) ? 'emoji:' + v : '';
      err.textContent = v && !draft ? '请输入一枚 Emoji' : '';
      show();
    };
    input.onkeydown = (e) => {
      if (e.key === 'Enter' && draft) {
        e.preventDefault();
        apply.click();
      }
    };
    file.onchange = async () => {
      if (!live()) return;
      reset('image');
      const seq = ++uploadSeq,
        selected = file.files?.[0];
      file.value = '';
      if (!selected) {
        edit.hidden = true;
        return;
      }
      draft = '';
      err.textContent = '正在生成图标…';
      show();
      try {
        const x = await localIconImage(selected);
        if (!live() || seq !== uploadSeq || mode !== 'image') return;
        draft = x;
        err.textContent = '';
        show();
        apply.focus();
      } catch (e) {
        if (live() && seq === uploadSeq) {
          err.textContent = e.message || '图片读取失败';
          show();
        }
      }
    };
    const cancel = btn(
      '取消',
      () => {
        if (!live()) return;
        uploadSeq++;
        draft = '';
        edit.hidden = true;
        err.textContent = '';
        show();
        chooseEmoji.focus();
      },
      'user-icon-cancel',
    );
    if (kind !== 'avatar') actions.append(chooseEmoji);
    actions.append(chooseImage);
    edit.append(preview, input, apply, cancel);
    edit.hidden = true;
    if (isEmojiIcon(value) || isImageIcon(value)) {
      const existing = tag('div', 'current-user-icon');
      existing.append(icon(value), tag('span', '', kind === 'avatar' ? '当前自定义形象' : '当前自定义图标'));
      custom.append(existing);
    }
    custom.append(title, actions, edit, err, file);
    box.append(custom);
    show();
  }
  overlay.append(box);
  document.body.append(overlay);
  fitChoice();
  box.addEventListener('keydown', (e) => {
    if (!live()) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      closeChoice();
      return;
    }
    if (e.key === 'Tab') {
      const a = [...box.querySelectorAll('button:not(:disabled),input:not([hidden]):not(:disabled)')].filter(
          (x) => x.getClientRects().length,
        ),
        i = a.indexOf(document.activeElement);
      if (e.shiftKey && i <= 0) {
        e.preventDefault();
        a.at(-1)?.focus();
      } else if (!e.shiftKey && i === a.length - 1) {
        e.preventDefault();
        a[0]?.focus();
      }
    }
  });
  (ev?.customOnly
    ? box.querySelector('.custom-hex')
    : box.querySelector('.session-alias-input') ||
      box.querySelector('[aria-pressed=true]') ||
      (colorMode && customColor(value) ? box.querySelector('.custom-hex') : null) ||
      box.querySelector('button')
  )?.focus();
  if (aliasMode) box.querySelector('.session-alias-input')?.select();
}
