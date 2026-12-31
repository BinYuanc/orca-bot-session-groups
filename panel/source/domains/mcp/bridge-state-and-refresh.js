let bridgeInfo = null,
  bridgeError = false,
  bridgeReading = false,
  bridgeConfigBusy = false,
  bridgeSequence = 0,
  bridgeAutoConfirm = false,
  bridgeDetail = null,
  bridgeNotice = '',
  bridgeActions = new Set(),
  bridgeStarted = false,
  bridgeReceiptStamp = null,
  bridgeRefreshNeeded = false,
  bridgeViewBusy = false;
const bridgeLabels = {
  pending: '待确认',
  applied: '已应用',
  rejected: '已拒绝',
  expired: '已过期',
  cancelled: '已取消',
  undone: '已撤销',
  preparing: '正在核对',
  conflict: '冲突未应用',
  failed: '应用失败',
};
const validBridge = (x) =>
  x &&
  typeof x.enabled === 'boolean' &&
  typeof x.auto === 'boolean' &&
  typeof x.connected === 'boolean' &&
  Array.isArray(x.proposals);
const bridgeKey = (p) => JSON.stringify([p.id, p.digest]);
function bridgeText(v, kind = '', label = '', when = '') {
  if (v === undefined || v === null || v === '') return '未设置';
  if (/avatar|头像|形象|图片图标/i.test(kind + ' ' + label)) {
    if (typeof v === 'string' && ['未设置', '原形象', '沿用默认', '默认形象', '无'].includes(v)) return v;
    if (v === false) return '未设置';
    return (when === 'before' ? '旧' : when === 'after' ? '新' : '') + '自定义形象';
  }
  if (typeof v === 'boolean') return v ? '开启' : '关闭';
  if (typeof v === 'number') return String(v);
  if (typeof v !== 'string') return '配置已变更';
  if (
    /data:|file:|base64|bearer|api[_-]?key|secret|token|凭据|密钥/i.test(v) ||
    /[A-Za-z]:[\\/]|(?:^|[\s"'(])\/(?:Users|home|tmp|var|mnt|etc|private)\//.test(v) ||
    /^[A-Za-z\d+/=]{70,}$/.test(v)
  )
    return '受保护内容已隐藏';
  return v.replace(/[\u0000-\u001f\u007f]/g, ' ').slice(0, 240);
}
async function refreshBridgeView() {
  if (
    !bridgeRefreshNeeded ||
    bridgeViewBusy ||
    !view ||
    busy ||
    document.hidden ||
    sortDrag ||
    drag ||
    edit ||
    menu ||
    choice ||
    groupMenu ||
    organizing ||
    jumpMode ||
    aboutMode ||
    hiddenMode ||
    (settingsMode === 'main' && isSettingsDirty()) ||
    (settingsMode === 'import' && dataText.trim())
  )
    return;
  bridgeViewBusy = true;
  const bot = current,
    source = view,
    ticket = serial;
  bridgeRefreshNeeded = false;
  try {
    const v = await api('view', { bot });
    if (
      ticket !== serial ||
      current !== bot ||
      view !== source ||
      busy ||
      organizing ||
      edit ||
      menu ||
      choice ||
      groupMenu ||
      (settingsMode === 'main' && isSettingsDirty()) ||
      !v?.state
    ) {
      bridgeRefreshNeeded = true;
      return;
    }
    view = v;
    prefs = v.prefs || prefs;
    viewCache.set(bot, structuredClone(v));
    knownHiddenByBot.set(bot, new Set(v.state.hidden || []));
    if (settingsMode === 'bridge') {
      settingsDraft = { ...prefs };
      settingsBase = { ...prefs };
      syncTheme();
      renderBridge();
    } else draw();
  } catch {
    bridgeRefreshNeeded = true;
  } finally {
    bridgeViewBusy = false;
  }
}
function acceptBridge(x) {
  if (!validBridge(x)) throw Error('invalid bridge');
  const stamp = JSON.stringify(
    x.proposals
      .filter((p) => p.status === 'applied' || p.receipt)
      .map((p) => [p.id, p.status, p.receipt?.revision, p.canUndo])
      .sort(),
  );
  if (stamp !== bridgeReceiptStamp && (bridgeReceiptStamp !== null || stamp !== '[]')) {
    bridgeRefreshNeeded = true;
    viewCache.clear();
  }
  bridgeReceiptStamp = stamp;
  if (bridgeDetail && !x.proposals.some((p) => bridgeKey(p) === bridgeDetail && p.status === 'pending'))
    bridgeDetail = null;
  if (!x.enabled) bridgeAutoConfirm = false;
  const differs = bridgeError || JSON.stringify(bridgeInfo) !== JSON.stringify(x);
  bridgeInfo = x;
  bridgeError = false;
  if (differs) renderBridge();
  refreshBridgeView();
}
// Poll only while the panel is visible. No proposal operation locks authorization.
async function refreshBridgeInfo() {
  if (document.hidden || !view || bridgeReading || bridgeConfigBusy) return;
  bridgeStarted = true;
  bridgeReading = true;
  const ticket = bridgeSequence;
  try {
    const x = await api('bridgeInfo', {});
    if (ticket === bridgeSequence) acceptBridge(x);
  } catch {
    if (ticket === bridgeSequence) {
      bridgeError = true;
      renderBridge();
    }
  } finally {
    bridgeReading = false;
  }
  refreshBridgeView();
}
