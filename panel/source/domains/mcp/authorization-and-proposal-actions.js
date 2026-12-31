async function bridgeConfigure(enabled, auto) {
  if (bridgeConfigBusy) return;
  bridgeAutoConfirm = false;
  bridgeConfigBusy = true;
  const ticket = ++bridgeSequence;
  bridgeNotice = '';
  renderBridge();
  try {
    let x = await api('bridgeConfigure', { enabled, auto: enabled && auto });
    if (!validBridge(x)) x = await api('bridgeInfo', {});
    if (ticket !== bridgeSequence) return;
    acceptBridge(x);
    if (x.enabled !== enabled || x.auto !== (enabled && auto)) throw Error('not confirmed');
    bridgeNotice = enabled ? '授权已保存。' : '已关闭连接并撤销自主执行权限。';
  } catch {
    if (ticket === bridgeSequence) {
      bridgeNotice = '操作未获确认，请重新读取连接状态后再试。';
      bridgeError = true;
    }
  } finally {
    bridgeConfigBusy = false;
    renderBridge();
    refreshBridgeInfo();
  }
}
async function bridgeDecide(action, p) {
  const key = bridgeKey(p),
    live = bridgeInfo?.proposals.find((x) => bridgeKey(x) === key);
  if (!bridgeInfo?.enabled || bridgeError || bridgeActions.has(key) || !live) return;
  if (action === 'bridgeUndo' ? !live.canUndo : live.status !== 'pending' || bridgeDetail !== key) return;
  bridgeActions.add(key);
  bridgeNotice = '';
  const ticket = ++bridgeSequence;
  renderBridge();
  try {
    let x = await api(action, { id: live.id, digest: live.digest });
    if (!validBridge(x)) x = await api('bridgeInfo', {});
    if (ticket === bridgeSequence) {
      acceptBridge(x);
      const q = x.proposals.find((y) => y.id === live.id);
      if (q && ['conflict', 'failed', 'expired'].includes(q.status))
        bridgeNotice = bridgeLabels[q.status] + '，请查看最新提案。';
      if (action === 'bridgeUndo' || q?.status === 'applied') {
        bridgeRefreshNeeded = true;
        viewCache.clear();
        refreshBridgeView();
      }
    }
  } catch {
    if (ticket === bridgeSequence) {
      bridgeNotice = '操作结果未确认，请检查最新状态，不要重复提交。';
      bridgeError = true;
    }
  } finally {
    bridgeActions.delete(key);
    renderBridge();
    refreshBridgeInfo();
  }
}
