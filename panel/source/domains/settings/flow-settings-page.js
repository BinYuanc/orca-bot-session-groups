const flowColorModeLabels = { group: '跟随分组', session: '按会话自动配色', custom: '统一颜色' };

function flowDurationText(durationMs) {
  return (durationMs / 1000).toFixed(3).replace(/0+$/, '').replace(/\.$/, '.0') + ' 秒/轮';
}

function describeFlowPreference(value) {
  const flow = flowPreference(value);
  return (
    (flow.enabled ? '开启' : '关闭') +
    ' / ' +
    flowDurationText(flow.durationMs) +
    ' / ' +
    flowColorModeLabels[flow.colorMode] +
    (flow.colorMode === 'custom' ? ' ' + flow.color : '') +
    (value == null ? '（兼容旧设置）' : '')
  );
}

function equalFlowPreferences(a, b) {
  return (
    a.enabled === b.enabled &&
    a.durationMs === b.durationMs &&
    a.colorMode === b.colorMode &&
    a.color.toUpperCase() === b.color.toUpperCase()
  );
}

function flowDraftDirty() {
  return !equalFlowPreferences(flowPreference(settingsDraft?.flow), flowPreference(settingsBase?.flow));
}

function draftFlowPreference(value) {
  // Restore the original reference when all controls are returned to their
  // saved values, including an old null/legacy setting.
  const original = settingsBase?.flow;
  settingsDraft.flow = equalFlowPreferences(value, flowPreference(original)) ? original : { ...value };
}

function drawFlowSettings(page, head) {
  const form = tag('section', 'flow-settings');
  page.append(form);
  let draft = { ...flowPreference(settingsDraft.flow) };
  const enabled = tag('input'),
    iconMotion = tag('input'),
    speed = tag('input', 'flow-settings-range'),
    speedOutput = tag('output', 'flow-settings-speed'),
    speedControl = tag('span', 'flow-settings-speed-control'),
    picker = tag('input', 'custom-picker'),
    colorCode = tag('output', 'flow-settings-color-code'),
    colorControl = tag('span', 'custom-row'),
    preview = tag('div', 'flow-settings-preview'),
    example = tag('div', 'flow-settings-example'),
    branch = tag('div', 'flow-preview-branch'),
    previewStatus = tag('span', 'flow-settings-preview-status'),
    previewGlyph = tag('span', 'status-dot working');
  iconMotion.type = 'checkbox';
  iconMotion.setAttribute('aria-label', '开启运行图标动效');
  previewGlyph.append(statusGlyph('working'));
  previewGlyph.setAttribute('aria-hidden', 'true');
  enabled.type = 'checkbox';
  enabled.setAttribute('aria-label', '开启运行流光');
  speed.type = 'range';
  speed.min = '2000';
  speed.max = '8000';
  speed.step = '100';
  speed.setAttribute('aria-label', '运行流光速度');
  speedControl.append(speed, speedOutput);
  picker.type = 'color';
  picker.setAttribute('aria-label', '统一流光颜色');
  colorControl.append(picker, colorCode);

  appendSettingField(form, '运行图标动效', iconMotion);
  appendSettingField(form, '开启流光', enabled);
  appendSettingField(form, '速度', speedControl);
  const colorMode = selectField('配色方式', flowColorModeLabels, draft.colorMode, (value) =>
    update({ colorMode: value }),
  );
  appendSettingField(form, '配色方式', colorMode);
  const colorRow = appendSettingField(form, '统一颜色', colorControl);

  branch.style.setProperty('--group-color', 'var(--folder-0)');
  branch.append(createFlowRibbon());
  example.append(branch, previewGlyph, tag('span', 'flow-settings-example-title', '运行中的会话'), previewStatus);
  preview.append(tag('strong', '', '实时预览'), example);
  form.append(preview, tag('p', 'help', '两种动效独立控制，仅运行中的会话动，离开可见范围或隐藏面板后暂停。'));

  function refresh() {
    const text = flowDurationText(draft.durationMs);
    enabled.checked = draft.enabled;
    iconMotion.checked = settingsDraft.runningIconMotion !== false;
    previewGlyph.dataset.previewMotion = String(iconMotion.checked);
    speed.value = String(draft.durationMs);
    speedOutput.textContent = text;
    speed.setAttribute('aria-valuetext', text);
    colorMode.value = draft.colorMode;
    picker.value = draft.color;
    colorCode.textContent = draft.color.toUpperCase();
    colorRow.hidden = draft.colorMode !== 'custom';
    previewStatus.textContent = '运行中';
    branch.dataset.flowPreviewEnabled = String(draft.enabled);
    applyFlowAppearance(branch, draft, 'preview-bot', 'preview-session');
  }

  function update(patch) {
    draft = flowPreference({ ...draft, ...patch });
    draftFlowPreference(draft);
    refresh();
  }

  enabled.onchange = () => update({ enabled: enabled.checked });
  iconMotion.onchange = () => {
    settingsDraft.runningIconMotion = iconMotion.checked;
    refresh();
  };
  speed.oninput = () => update({ durationMs: Number(speed.value) });
  picker.oninput = () => {
    if (customColor(picker.value)) update({ color: picker.value.toUpperCase() });
  };
  head.append(
    btn(
      '保存设置',
      () => {
        // An explicit save also migrates an unchanged legacy value to the one
        // canonical preference. The original base is retained for conflict checks.
        settingsDraft.flow = { ...draft };
        return savePanelPreferences();
      },
      'primary',
    ),
  );
  refresh();
}
