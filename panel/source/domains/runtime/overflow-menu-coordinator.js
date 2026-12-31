function closeGroupMenu(restore = true) {
  const old = groupMenu;
  groupMenu = null;
  menu = '';
  topMenu = false;
  document.getElementById('group-menu-overlay')?.remove();
  if (old?.trigger?.isConnected) {
    old.trigger.setAttribute('aria-expanded', 'false');
    if (restore) old.trigger.focus();
  }
}
// Non-modal menus dismiss on outside interaction without swallowing the action.
// In-frame clicks bubble here; host-frame clicks may only transfer window focus.
function dismissOverflowOnOutside(event) {
  if (!groupMenu || !(event.target instanceof Node)) return;
  const overlay = document.getElementById('group-menu-overlay');
  const popup = overlay?.firstElementChild;
  if (popup?.contains(event.target) || groupMenu.trigger?.contains(event.target)) return;
  closeGroupMenu(false);
}
document.addEventListener('pointerdown', dismissOverflowOnOutside, true);
document.addEventListener('click', dismissOverflowOnOutside, true);
// Window blur (not descendant focusout) covers host focus transfers. Never
// restore the trigger or steal the host click, and leave guarded settings drafts alone.
window.addEventListener('blur', () => {
  if (groupMenu) closeGroupMenu(false);
});

function openMenuSurface(kind, label, ev, anchor) {
  if (busy) return null;
  // The trigger itself toggles the same menu (including native keyboard clicks).
  if (ev?.type === 'click' && groupMenu?.kind === kind && groupMenu.trigger === anchor) {
    closeGroupMenu(false);
    return null;
  }
  closeGroupMenu(false);
  runtimePorts.closeChoice(false);
  menu = kind;
  topMenu = kind === 'header';
  const source = view,
    ticket = serial,
    bot = current;
  const context = { trigger: anchor, bot, ticket, kind };
  groupMenu = context;
  anchor?.setAttribute('aria-expanded', 'true');
  const overlay = tag('div', 'group-menu-overlay');
  overlay.id = 'group-menu-overlay';
  const box = tag('div', 'group-context-menu overflow-menu');
  box.dataset.kind = kind;
  box.setAttribute('role', 'menu');
  box.setAttribute('aria-label', label);
  const live = () =>
    groupMenu === context && !busy && current === bot && serial === ticket && view === source;
  overlay.append(box);
  document.body.append(overlay);
  const place = () => {
    const rect = anchor?.getBoundingClientRect(),
      w = box.getBoundingClientRect().width,
      h = box.getBoundingClientRect().height,
      context = ev?.type === 'contextmenu' && kind !== 'group',
      atX = context ? ev.clientX : (rect?.right ?? innerWidth) - w,
      atY = context ? ev.clientY : (rect?.bottom ?? 8);
    box.style.left = Math.max(8, Math.min(innerWidth - w - 8, atX)) + 'px';
    box.style.top = Math.max(8, Math.min(innerHeight - h - 8, atY)) + 'px';
  };
  const focusables = () =>
    [...box.querySelectorAll('button:not(:disabled),input:not(:disabled)')].filter(
      (e) => e.getClientRects().length > 0,
    );
  box.addEventListener('keydown', (e) => {
    if (!live()) return;
    if (e.repeat && (e.key === 'Enter' || e.key === ' ')) {
      e.preventDefault();
      e.stopPropagation();
      return;
    }
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      closeGroupMenu();
      return;
    }
    if (e.target.matches('input') && e.key !== 'Tab') return;
    if (['ArrowDown', 'ArrowUp', 'Home', 'End', 'Tab'].includes(e.key)) {
      e.preventDefault();
      e.stopPropagation();
      const a = focusables(),
        i = a.indexOf(document.activeElement),
        j =
          e.key === 'Home'
            ? 0
            : e.key === 'End'
              ? a.length - 1
              : (i + (e.key === 'ArrowUp' || (e.key === 'Tab' && e.shiftKey) ? -1 : 1) + a.length) % a.length;
      a[j]?.focus();
    }
  });
  return { box, live, place, focusables };
}
function menuRow(v, fn) {
  const e = btn('', fn, 'context-item' + (v.danger ? ' context-danger' : ''), v.aria || v.label);
  e.setAttribute('role', 'menuitem');
  e.append(icon(v.glyph), tag('span', 'overflow-label', v.label));
  if (v.key) e.append(tag('span', 'overflow-key', v.key));
  if (v.badge !== undefined) e.append(tag('span', 'overflow-badge', String(v.badge)));
  if (v.trailing) e.append(icon(v.trailing));
  return e;
}
