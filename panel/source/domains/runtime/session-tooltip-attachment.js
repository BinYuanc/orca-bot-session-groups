(function setupCoolTip() {
  const tip = $('cool-tip');
  if (!tip) return;
  let tmr = 0,
    cur = null;
  const hide = () => {
    clearTimeout(tmr);
    cur = null;
    tip.classList.remove('show');
  };
  const place = (el) => {
    const r = el.getBoundingClientRect(),
      tw = tip.offsetWidth || 110,
      th = tip.offsetHeight || 28;
    tip.style.left = Math.max(8, Math.min(innerWidth - tw - 8, r.left + r.width / 2 - tw / 2)) + 'px';
    tip.style.top = (r.top - th - 6 < 8 ? r.bottom + 6 : r.top - th - 6) + 'px';
  };
  document.addEventListener(
    'pointerover',
    (e) => {
      const el = e.target.closest?.('[data-trunc-tip],[data-tip]');
      if (!el || el === cur) return;
      hide();
      cur = el;
      tmr = setTimeout(
        () => {
          if (cur !== el) return;
          const trunc = el.dataset?.truncTip;
          if (trunc) {
            if (el.scrollWidth <= el.clientWidth + 1) return;
            tip.textContent = trunc;
            const m = el.closest('.open')?.querySelector('.meta')?.dataset?.tip;
            if (m) tip.append(tag('span', 'ct-meta', m));
          } else if (el.dataset?.tip) {
            tip.textContent = el.dataset.tip;
          } else return;
          tip.classList.add('show');
          place(el);
        },
        el.dataset?.truncTip ? 170 : 260,
      );
    },
    { passive: true },
  );
  document.addEventListener(
    'pointerout',
    (e) => {
      if (cur && !cur.contains(e.relatedTarget)) hide();
    },
    { passive: true },
  );
  document.addEventListener('pointerdown', hide, { passive: true });
  list.addEventListener('scroll', hide, { passive: true });
})();
