function isSettingsDirty() {
  return (
    !!settingsBase &&
    !!settingsDraft &&
    Object.keys(settingsBase).some((k) =>
      k === 'avatar'
        ? JSON.stringify(settingsBase[k]) !== JSON.stringify(settingsDraft[k])
        : k === 'flow' && settingsBase[k] != null && settingsDraft[k] != null
          ? !equalFlowPreferences(flowPreference(settingsBase[k]), flowPreference(settingsDraft[k]))
          : settingsBase[k] !== settingsDraft[k],
    )
  );
}
function guardedExit(fn, dirty = isSettingsDirty()) {
  if (!dirty) {
    fn();
    return;
  }
  confirmDraft = fn;
  draw();
}
function exitSettingsToPreviousView() {
  settingsMode = '';
  settingsDraft = { ...prefs };
  settingsBase = { ...prefs };
  dataText = '';
  importPreview = null;
  confirmDraft = null;
  draw();
}
function outsideSettingsDirty() {
  return (
    isSettingsDirty() ||
    (settingsMode === 'flow' && flowDraftDirty()) ||
    (settingsMode === 'import' && !!dataText.trim())
  );
}
// Only receive clicks actually inside this panel document. A native picker or an
// unrelated host/iframe may blur the panel without delivering a click; blur is not dismissal.
document.addEventListener('click', (event) => {
  if (!settingsMode || busy || confirmDraft || choice || groupMenu || event.defaultPrevented) return;
  const target = event.target;
  if (!(target instanceof Element) || target.closest('.settings-page, .choice-overlay, .group-menu-overlay, [role=dialog]'))
    return;
  const page = list.querySelector('.settings-page');
  if (!page) return;
  const mode = settingsMode, source = view, ticket = serial, draft = settingsDraft;
  const live = () => settingsMode === mode && view === source && serial === ticket && settingsDraft === draft;
  if (outsideSettingsDirty()) {
    // The current draft stays exactly as it is until the existing confirmation resolves.
    event.preventDefault();
    event.stopImmediatePropagation();
    guardedExit(exitSettingsToPreviousView, true);
    return;
  }
  // Let the original target and all of its click handlers finish first. If that
  // action already moved to another page, do not redraw or undo it here.
  setTimeout(() => {
    if (live() && !confirmDraft && !choice && !groupMenu && !outsideSettingsDirty()) exitSettingsToPreviousView();
  }, 0);
}, true);

function discardPrompt(page) {
  if (!confirmDraft) return;
  const w = tag('div', 'draft-warning');
  w.append(tag('strong', '', '有尚未保存的内容，放弃并返回？'));
  const a = tag('div');
  a.append(
    btn('继续编辑', () => {
      confirmDraft = null;
      draw();
    }),
    btn('放弃并返回', () => {
      const fn = confirmDraft;
      confirmDraft = null;
      fn();
    }),
  );
  w.append(a);
  page.append(w);
}
const settingLabels = {
  showTime: '显示最近活动时间',
  showCount: '显示会话数量',
  density: '列表密度',
  chatSort: '组内会话排序',
  groupSort: '分组排序',
  rememberFold: '记住展开状态',
  aboutText: '关于文字',
  theme: '主题',
  scene: '天空场景',
  avatar: '机器人形象',
  runningIconMotion: '运行图标动效',
  flow: '运行流光',
};
const detailValue = (v, key) =>
  key === 'flow'
    ? describeFlowPreference(v)
    : typeof v === 'boolean'
      ? v
        ? '开启'
        : '关闭'
      : ({ compact: '紧凑', comfortable: '舒适', recent: '最近活动', manual: '手动' }[v] ?? String(v));
