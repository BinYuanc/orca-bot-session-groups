function drawJump() {
  const page = tag('section', 'jump-page');
  page.setAttribute('role', 'dialog');
  page.setAttribute('aria-modal', 'true');
  page.setAttribute('aria-label', '编号跳转');
  list.append(page);
  const head = tag('div', 'settings-head');
  head.append(
    btn(
      '‹ 返回',
      () => {
        jumpMode = false;
        jumpTarget = null;
        slotConfirm = null;
        draw();
        if (bentoMode) refreshStatus();
      },
      'back',
    ),
    tag('h2', '', '编号跳转'),
  );
  page.append(head);
  page.append(
    tag('p', 'help', '点击编号跳转，或点击面板后按 1–9。编号在所有 Bot 间唯一；不会影响会话分组。'),
  );
  const pick = tag('div', 'jump-picker'),
    sel = tag('select');
  sel.setAttribute('aria-label', '选择要编号的会话');
  sel.add(new Option('选择当前 Bot 的会话进行编号', ''));
  for (const c of view.chats)
    sel.add(
      new Option(sessionDisplayTitle(c) + (hiddenIds().has(c.id) && !c.home ? '（已隐藏）' : ''), c.id),
    );
  if (jumpTarget?.bot === current) sel.value = jumpTarget.chat;
  const origin = current,
    ticket = serial;
  sel.onchange = () => {
    if (busy || current !== origin || serial !== ticket || !jumpMode) return;
    const c = view.chats.find((c) => c.id === sel.value);
    jumpTarget = c
      ? { bot: current, chat: c.id, title: c.title, home: c.home, displayTitle: sessionDisplayTitle(c) }
      : null;
    slotConfirm = null;
    draw();
  };
  pick.append(sel);
  if (jumpTarget)
    pick.append(
      btn(
        '取消分配',
        () => {
          jumpTarget = null;
          slotConfirm = null;
          draw();
        },
        'slot-clear',
      ),
    );
  page.append(pick);
  if (!jumpData) {
    if (jumpLoading) page.append(tag('p', 'help', '正在读取编号…'));
    else {
      page.append(
        tag('p', 'help', jumpError || '编号清单未读取'),
        btn('重新读取编号', () => getJumpData(), 'primary'),
      );
    }
    return;
  }
  if (slotConfirm) {
    const c = tag('div', 'slot-confirm');
    c.append(
      tag('div', '', slotConfirm.message),
      btn('确认替换', () => saveSlot(slotConfirm.slot, true), 'primary'),
      btn('取消', () => {
        slotConfirm = null;
        draw();
      }),
    );
    page.append(c);
  }
  for (let n = 1; n <= 9; n++) {
    const s = jumpData.slots.find((v) => v.slot === n),
      r = tag('div', 'slot-row'),
      o = btn(
        '',
        () => (jumpTarget ? chooseSlot(n) : jumpNumber(n)),
        'slot-open',
        jumpTarget ? '绑定编号 ' + n : '跳转编号 ' + n,
      );
    r.dataset.slot = String(n);
    o.disabled = !jumpTarget && (!s || !s.available);
    const text = tag('div', 'slot-text');
    text.append(s ? sessionTitleNode('span', 'name', s, s.bot, '会话不可用') : tag('span', 'name', '未绑定'));
    if (s)
      text.append(
        tag(
          'span',
          'slot-meta',
          (s.botName || '未知 Bot') +
            (s.hidden ? ' · 已隐藏' : '') +
            (!s.available ? ' · ' + (s.verified ? '不可用' : '未确认') : ''),
        ),
      );
    else if (jumpTarget) text.append(tag('span', 'slot-meta', '绑定此编号'));
    o.append(tag('span', 'slot-number', String(n)), text);
    if (s?.available) stampStatus(o, s.bot, s.chat);
    r.append(o);
    if (s && !jumpTarget) r.append(btn('清除', () => clearSlot(n), 'slot-clear', '清除编号 ' + n));
    page.append(r);
  }
}
async function getJumpData() {
  if (busy || !view || !jumpMode) return;
  const bot = current,
    ticket = serial,
    source = view,
    live = () => current === bot && serial === ticket && view === source && jumpMode,
    priorReadError = jumpError;
  jumpLoading = true;
  jumpError = '';
  if (!jumpData) draw();
  lock(true);
  try {
    const v = await jumpRpc('listSlots', {}, 32000);
    if (!live()) return;
    if (!v || !Array.isArray(v.slots)) throw Error('编号列表回执无效');
    jumpData = v;
    if (priorReadError) say('');
    if (statusFresh()) {
      const m = new Map(v.slots.map((s) => [JSON.stringify([s.bot, s.chat]), s.slot]));
      for (const b of statusSnap.bots)
        for (const c of b.chats) c.slot = m.get(JSON.stringify([b.bot, c.id])) ?? null;
    }
    return v;
  } catch (e) {
    if (live()) {
      jumpData = null;
      jumpError = e.message || '未能读取编号';
      say(jumpError, true);
    }
  } finally {
    if (live()) {
      jumpLoading = false;
      draw();
      lock(false);
    }
  }
}
async function goJump(target = null) {
  if (busy || !view) {
    pendingJump = true;
    return;
  }
  if ((settingsMode === 'main' && isSettingsDirty()) || (settingsMode === 'import' && dataText.trim())) {
    say('请先处理尚未保存的内容，再打开编号清单。', true);
    return;
  }
  topMenu = false;
  settingsMode = '';
  hiddenMode = false;
  reminderMode = false;
  aboutMode = false;
  aboutEditing = false;
  organizing = false;
  menu = '';
  edit = null;
  jumpMode = true;
  jumpTarget = target;
  slotConfirm = null;
  jumpData = null;
  jumpLoading = true;
  jumpError = '';
  draw();
  await getJumpData();
}
function chooseSlot(n) {
  if (!jumpTarget || !jumpData || busy) return;
  const s = jumpData.slots.find((x) => x.slot === n),
    old = jumpData.slots.find((x) => x.bot === jumpTarget.bot && x.chat === jumpTarget.chat);
  if (s && s.bot === jumpTarget.bot && s.chat === jumpTarget.chat) {
    jumpTarget = null;
    draw();
    return;
  }
  if (s || old) {
    slotConfirm = {
      slot: n,
      message:
        (s ? '编号 ' + n + ' 当前绑定 ' + sessionDisplayTitle(s, s.bot, '已绑定会话') + '。' : '') +
        (old ? '此会话原编号为 ' + old.slot + '。' : '') +
        ' 确认将 ' +
        n +
        ' 绑定到 ' +
        sessionDisplayTitle(jumpTarget, jumpTarget.bot) +
        '？',
    };
    draw();
    return;
  }
  saveSlot(n, false);
}
async function saveSlot(n, confirm) {
  if (!jumpTarget || !jumpData || busy) return;
  const target = { bot: jumpTarget.bot, chat: jumpTarget.chat },
    rev = jumpData.rev,
    bot = current,
    ticket = serial,
    source = view,
    live = () => current === bot && serial === ticket && view === source && jumpMode,
    restore = jumpPending(n, '正在保存编号…');
  let ok = false;
  lock(true);
  try {
    const r = await jumpRpc('assignSlot', { ...target, slot: n, rev, confirm }, 20000);
    if (!live()) return;
    if (r?.ok !== true) throw Error('编号保存未获确认');
    ok = true;
    jumpTarget = null;
    slotConfirm = null;
    say('编号已保存', false, true);
  } catch (e) {
    if (live()) say(e.message || '未能保存编号', true);
  } finally {
    restore();
    if (live()) {
      lock(false);
      const x = await getJumpData();
      if (
        !ok &&
        live() &&
        x?.slots.some((a) => a.slot === n && a.bot === target.bot && a.chat === target.chat)
      ) {
        jumpTarget = null;
        slotConfirm = null;
        draw();
        say('已核实编号保存成功', false, true);
      }
    }
  }
}
async function clearSlot(n) {
  if (!jumpData || busy) return;
  const bot = current,
    ticket = serial,
    source = view,
    live = () => current === bot && serial === ticket && view === source && jumpMode,
    restore = jumpPending(n, '正在清除编号…');
  lock(true);
  try {
    const r = await jumpRpc('clearSlot', { slot: n, rev: jumpData.rev }, 16000);
    if (live()) {
      if (r?.ok !== true) throw Error('编号清除未获确认');
      say('编号已清除，不影响原会话', false, true);
    }
  } catch (e) {
    if (live()) say(e.message || '未能清除编号', true);
  } finally {
    restore();
    if (live()) {
      lock(false);
      await getJumpData();
    }
  }
}
async function jumpNumber(n) {
  if (busy || !jumpMode || jumpTarget || !jumpData) return;
  const s = jumpData.slots.find((x) => x.slot === n);
  if (!s || !s.available) {
    say('编号未绑定或不可用', true);
    return;
  }
  const restore = jumpPending(n, '正在打开编号…');
  try {
    return await openSession(
      'openSlot',
      { slot: n, expectedBot: s.bot, expectedChat: s.chat },
      { bot: s.bot, chat: s.chat },
      '编号不可用，请刷新',
      () => {
        jumpData = null;
        jumpError = '打开未获确认，请重新读取编号后再试。';
        draw();
      },
    );
  } finally {
    restore();
  }
}
document.addEventListener('keydown', (e) => {
  if (sortDrag) {
    if (e.key === 'Escape') {
      e.preventDefault();
      finishSort(false);
    }
    return;
  }
  if (choice || groupMenu) return;
  if (
    e.defaultPrevented ||
    e.repeat ||
    e.isComposing ||
    !document.hasFocus() ||
    e.target.closest?.('input,textarea,select,[contenteditable=true]')
  )
    return;
  if (e.key === 'F5' && !e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey) {
    if (busy || settingsMode || hiddenMode || jumpMode || aboutMode || reminderMode) return;
    e.preventDefault();
    boot();
    return;
  }
  if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'j') {
    if (busy) return;
    e.preventDefault();
    goJump();
    return;
  }
  if (jumpMode && e.key === 'Escape' && !busy) {
    e.preventDefault();
    jumpMode = false;
    jumpTarget = null;
    slotConfirm = null;
    draw();
    if (bentoMode) refreshStatus();
    return;
  }
  if (
    jumpMode &&
    !jumpTarget &&
    !e.ctrlKey &&
    !e.metaKey &&
    !e.altKey &&
    !e.shiftKey &&
    /^[1-9]$/.test(e.key)
  ) {
    e.preventDefault();
    jumpNumber(Number(e.key));
  }
});
window.orca.plugin.on?.('groups.jump', () => {
  api('takeJump').catch(() => {});
  goJump();
});
