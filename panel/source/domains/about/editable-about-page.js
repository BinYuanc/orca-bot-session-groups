function drawAbout() {
  const page = tag('section', 'about-page'),
    head = tag('div', 'settings-head');
  head.append(
    btn(
      '‹ 返回',
      () => {
        aboutMode = false;
        aboutEditing = false;
        draw();
        refreshStatus();
      },
      'back',
    ),
    tag('h2', '', '关于'),
  );
  page.append(head);
  const text = prefs.aboutText || '会话分组',
    stage = tag('div', 'about-stage');
  stage.setAttribute('role', 'img');
  stage.setAttribute('aria-label', text);
  stage.append(tag('div', 'about-plain', text));
  page.append(stage, tag('div', 'about-version', '会话分组 · v' + /* @plugin-version */ '0.0.0'));
  const edit = tag('div', 'about-editor');
  if (aboutEditing) {
    const input = tag('input', 'about-input');
    input.type = 'text';
    input.value = aboutDraft;
    input.setAttribute('aria-label', '关于页文字');
    input.placeholder = '1–18 个字符';
    const err = tag('span', 'custom-error'),
      save = btn(
        '保存',
        async () => {
          if (!valid()) return;
          lock(true);
          try {
            prefs = await api('saveSettings', {
              preferences: { ...prefs, aboutText: aboutDraft.trim() },
              basePreferences: prefs,
            });
            aboutEditing = false;
            draw();
            say('关于文字已保存', false, true);
          } catch (e) {
            say(e.message || '保存失败', true);
          } finally {
            lock(false);
          }
        },
        'custom-apply',
      ),
      valid = () => {
        const v = aboutDraft.trim(),
          ok = v.length > 0 && [...v].length <= 18 && !/[\x00-\x1f\x7f]/.test(v);
        save.disabled = !ok;
        err.textContent = ok ? '' : '请输入 1–18 个字符';
        return ok;
      };
    input.oninput = () => {
      aboutDraft = input.value;
      valid();
    };
    edit.append(
      input,
      save,
      btn(
        '取消',
        () => {
          aboutEditing = false;
          draw();
        },
        'back',
      ),
      err,
    );
    valid();
  } else
    edit.append(
      btn(
        '编辑文字',
        () => {
          aboutDraft = text;
          aboutEditing = true;
          draw();
        },
        'action',
      ),
    );
  page.append(edit);
  list.append(page);
  aboutCleanup = startParticles(stage, text) || null;
}
