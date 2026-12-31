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
