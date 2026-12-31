function renderBridge() {
  const body = document.querySelector('[data-bridge-body]');
  if (settingsMode !== 'bridge' || !body) return;
  body.replaceChildren();
  body.append(
    tag(
      'p',
      'help',
      '范围：所有已接入的本机 Bot，而非主聊天独占。可修改分组及全局外观（标题、主题、天空、头像）；不可删除或关闭原会话，不改其他权限。',
    ),
  );
  const info = bridgeInfo,
    enabled = !!info?.enabled;
  const field = (name, checked, disabled, handler) => {
    const row = tag('div', 'setting-row'),
      lab = tag('label', '', name),
      c = tag('input');
    c.type = 'checkbox';
    c.setAttribute('aria-label', name);
    c.checked = checked;
    c.disabled = disabled;
    c.onchange = () => {
      const v = c.checked;
      c.checked = checked;
      handler(v);
    };
    lab.style.display = 'contents';
    lab.append(c);
    row.append(lab);
    body.append(row);
  };
  const conn = tag(
    'p',
    'bridge-connection',
    bridgeError
      ? '连接状态未确认'
      : !info
        ? '正在读取连接状态…'
        : enabled
          ? info.connected
            ? '本机连接已就绪'
            : '本机连接未就绪 · 请重试'
          : '未启用连接',
  );
  conn.dataset.connected = String(!!info?.connected && !bridgeError);
  conn.setAttribute('role', 'status');
  body.append(conn);
  field('启用连接', enabled, !info || bridgeConfigBusy || (bridgeError && !enabled), (v) =>
    bridgeConfigure(v, v && !!info.auto),
  );
  body.append(
    tag(
      'p',
      'help',
      '需通过 Orca CLI 配置并授权本插件的 MCP 工具，不会自动安装或授权。面板不在线时停止连接；重新打开且服务仍在可恢复，服务重启需重新启用。',
    ),
  );
  field('自主执行', !!info?.auto, !enabled || bridgeConfigBusy || bridgeError, (v) => {
    if (v) {
      bridgeAutoConfirm = true;
      renderBridge();
    } else bridgeConfigure(true, false);
  });
  body.append(
    tag(
      'p',
      'help',
      '默认关闭。关闭时，Bot 只能提出变更，由你核对后应用；开启后，已经授权的本机 Bot 可以直接修改白名单内插件配置（含全局外观）。',
    ),
  );
  if (bridgeAutoConfirm) {
    const c = tag('div', 'settings-preview');
    c.append(
      tag('strong', '', '确认开启自主执行？'),
      tag(
        'p',
        'help',
        '所有已接入的本机 Bot 均可直接修改这些插件配置，不再逐条等待你审批；关闭连接立即撤销该权限。',
      ),
    );
    const controls = tag('div', 'data-actions');
    controls.append(
      btn('确认开启自主执行', () => bridgeConfigure(true, true), 'primary'),
      btn(
        '暂不开启',
        () => {
          bridgeAutoConfirm = false;
          renderBridge();
        },
        'action',
      ),
    );
    c.append(controls);
    body.append(c);
  }
  if (bridgeNotice) {
    const n = tag('p', 'bridge-notice', bridgeNotice);
    n.setAttribute('role', 'status');
    body.append(n);
  }
  if (bridgeError) {
    body.append(btn('重新读取连接状态', () => refreshBridgeInfo(), 'action'));
    return;
  }
  if (!info) return;
  const ordered = info.proposals.slice().sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0)),
    pending = ordered.filter((p) => p.status === 'pending'),
    history = ordered.filter((p) => p.status !== 'pending').slice(0, 10),
    latestUndo = history.find((p) => p.canUndo === true && p.status === 'applied');
  if (pending.length) body.append(tag('h3', '', '待确认（' + pending.length + '）'));
  function add(p) {
    const key = bridgeKey(p),
      active = bridgeDetail === key,
      acting = bridgeActions.has(key) || p.inFlight === true,
      row = tag('article', 'bridge-proposal'),
      head = tag('div', 'bridge-proposal-head'),
      title = Array.isArray(p.preview) && p.preview[0] ? bridgeText(p.preview[0].label) : '配置变更';
    head.append(
      tag('strong', 'bridge-proposal-name', title + '（' + (p.preview?.length || 0) + ' 项）'),
      tag(
        'span',
        'bridge-proposal-state',
        acting ? '正在处理 · 待回执' : bridgeLabels[p.status] || '状态未确认',
      ),
    );
    row.append(head);
    const botName = info.bots?.find((b) => b.id === p.bot)?.name;
    if (botName) row.append(tag('p', 'help', 'Bot：' + bridgeText(botName)));
    if (p.status === 'pending') {
      if (!active)
        row.append(
          btn(
            '查看变更',
            () => {
              bridgeDetail = key;
              renderBridge();
            },
            'action',
          ),
        );
      else {
        const preview = tag('div', 'bridge-preview');
        for (const x of Array.isArray(p.preview) ? p.preview : []) {
          if (!x || typeof x !== 'object') continue;
          const item = tag('div', 'bridge-preview-item');
          item.append(
            tag('strong', '', bridgeText(x.label)),
            tag('span', 'bridge-before', '修改前'),
            tag('div', 'bridge-value', bridgeText(x.before, x.kind, x.label, 'before')),
            tag('span', 'bridge-after', '修改后'),
            tag('div', 'bridge-value', bridgeText(x.after, x.kind, x.label, 'after')),
          );
          preview.append(item);
        }
        row.append(preview);
        const controls = tag('div', 'data-actions'),
          apply = btn('确认应用', () => bridgeDecide('bridgeApprove', p), 'primary'),
          reject = btn('拒绝提案', () => bridgeDecide('bridgeReject', p), 'action');
        apply.disabled = reject.disabled = acting || !enabled || !info.connected;
        controls.append(
          apply,
          reject,
          btn(
            '返回',
            () => {
              bridgeDetail = null;
              renderBridge();
            },
            'back',
          ),
        );
        row.append(controls);
        if (acting) row.append(tag('p', 'help', '正在等待回执；授权开关仍可操作。'));
      }
    } else if (latestUndo === p && enabled) {
      const undo = btn('撤销本次应用', () => bridgeDecide('bridgeUndo', p), 'action');
      undo.disabled = acting || !info.connected;
      row.append(undo);
    }
    body.append(row);
  }
  pending.forEach(add);
  if (history.length) {
    body.append(tag('h3', '', '最近记录'));
    history.forEach(add);
  }
}
