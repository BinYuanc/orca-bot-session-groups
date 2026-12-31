function form(op, g) {
  bentoMode = false;
  menu = '';
  edit = { op, g };
  draw();
  editor.querySelector('input')?.focus();
}
function drawEditor() {
  if (!edit) return;
  const { op, g } = edit,
    f = tag('form', 'edit'),
    origin = current,
    ticket = serial,
    live = () => !busy && current === origin && serial === ticket;
  editor.append(f);
  if (op === 'remove') {
    f.append(tag('span', 'hint', '移除「' + g.name + '」？组内会话回到未分组。'));
    f.onsubmit = (e) => {
      e.preventDefault();
      if (!live()) return;
      change(op, g.id);
    };
  } else {
    const n = tag('input');
    n.placeholder = '分组名称';
    n.setAttribute('aria-label', '分组名称');
    n.maxLength = 60;
    n.value = g?.name || '';
    f.append(n);
    f.onsubmit = (e) => {
      e.preventDefault();
      if (!live()) return;
      change(op, g?.id || null, { name: n.value });
    };
  }
  const yes = tag('button', '', op === 'remove' ? '移除分组' : '保存');
  yes.type = 'submit';
  f.append(
    yes,
    btn(
      '取消',
      () => {
        edit = null;
        draw();
      },
      'ghost',
    ),
  );
}
