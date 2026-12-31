let petWorkshop = null;
let workshopImportQueue = Promise.resolve();

function workshopLive(s) {
  return (
    petWorkshop === s &&
    s.page.isConnected &&
    settingsMode === 'petWorkshop' &&
    s.bot === current &&
    s.ticket === serial &&
    s.source === view &&
    !pendingBot
  );
}

function closePetWorkshop() {
  const s = petWorkshop;
  if (!s) return;
  petWorkshop = null;
  s.previewPlayer?.dispose();
  s.previewPlayer = null;
  s.preview = null;
  s.items = [];
}

function workshopMessage(s, message = '', error = false) {
  if (!workshopLive(s)) return;
  s.notice.textContent = message;
  s.notice.classList.toggle('err', error);
}

function workshopBusy(s, value) {
  s.mutating = value;
  if (!workshopLive(s)) return;
  for (const element of s.page.querySelectorAll('[data-workshop-mutation]')) {
    element.disabled = value || element.dataset.workshopUnavailable === 'true';
  }
  s.input.disabled = value;
}

function workshopMutationButton(s, title, run, cls = 'action', unavailable = false) {
  const button = btn(title, run, cls, title);
  button.dataset.workshopMutation = 'true';
  button.dataset.workshopUnavailable = String(unavailable);
  button.disabled = s.mutating || unavailable;
  return button;
}

function renderWorkshopCards(s) {
  if (!workshopLive(s)) return;
  if (document.hidden) {
    s.cardsDirty = true;
    return;
  }
  s.cardsDirty = false;
  const selected = prefs.selectedPetId || 'classic';
  const loadingEmpty = s.listLoading && !s.items.length;
  const errorEmpty = s.listError && !s.items.length;
  if (
    s.renderedItems === s.items &&
    s.renderedSelection === selected &&
    s.renderedLoading === loadingEmpty &&
    s.renderedError === errorEmpty
  ) {
    // Changing the preview must not rebuild or re-decode the library thumbnails.
    for (const card of s.cards.querySelectorAll('[data-pet-id]')) {
      card.setAttribute(
        'aria-pressed',
        String(s.preview?.pack.id === card.dataset.petId && !s.preview.token),
      );
      card.disabled = s.mutating;
    }
    return;
  }
  s.renderedItems = s.items;
  s.renderedSelection = selected;
  s.renderedLoading = loadingEmpty;
  s.renderedError = errorEmpty;
  const display = (id, name, source) => {
    const card = btn('', () => chooseWorkshopPreview(s, id), 'pet-workshop-card', '预览 ' + name);
    card.dataset.petId = id;
    card.dataset.currentPet = String(selected === id);
    card.dataset.workshopMutation = 'true';
    card.disabled = s.mutating;
    card.setAttribute('aria-pressed', String(s.preview?.pack.id === id && !s.preview.token));
    const art = tag('span', 'pet-workshop-card-art'),
      image = petPackImage(source, true);
    art.append(image);
    card.append(art, tag('span', 'pet-workshop-card-name', name));
    if (selected === id) card.append(tag('span', 'pet-workshop-badge', '当前使用'));
    return card;
  };
  const builtIns = tag('div', 'pet-workshop-grid');
  for (const pack of builtInPetPacks)
    builtIns.append(display(pack.id, pack.displayName, packFrameSource(pack, pack.preview)));
  const local = tag('div', 'pet-workshop-grid');
  for (const meta of s.items) local.append(display(meta.id, meta.displayName, meta.preview));
  const count = s.limits ? ` ${s.items.length}/${s.limits.maxPacks}` : '';
  s.cards.replaceChildren(tag('h3', '', '内置宠物'), builtIns, tag('h3', '', '我的宠物' + count));
  if (s.items.length) s.cards.append(local);
  else if (s.listError)
    s.cards.append(
      tag('p', 'help', '无法读取自定义宠物。'),
      btn('重试', () => refreshPetWorkshop(s), 'action'),
    );
  else s.cards.append(tag('p', 'help', s.listLoading ? '正在加载…' : '还没有自定义宠物'));
}

async function refreshPetWorkshop(s) {
  const request = ++s.listRequest;
  s.listLoading = true;
  s.listError = false;
  renderWorkshopCards(s);
  try {
    const result = await api('petWorkshopList', {});
    if (!workshopLive(s) || request !== s.listRequest) return;
    s.items = Array.isArray(result?.items) ? result.items : [];
    s.limits = result?.limits || null;
  } catch (e) {
    if (workshopLive(s) && request === s.listRequest) {
      s.listError = true;
      workshopMessage(s, e.message || '宠物列表加载失败', true);
    }
  } finally {
    if (workshopLive(s) && request === s.listRequest) {
      s.listLoading = false;
      renderWorkshopCards(s);
    }
  }
}

function clearWorkshopPreviewPlayer(s) {
  s.previewPlayer?.dispose();
  s.previewPlayer = null;
}

function renderWorkshopPreview(s) {
  clearWorkshopPreviewPlayer(s);
  if (!workshopLive(s)) return;
  if (document.hidden) {
    s.previewDirty = true;
    return;
  }
  s.previewDirty = false;
  s.previewHost.replaceChildren();
  if (s.previewLoading) {
    s.previewHost.append(tag('p', 'help', '正在准备预览…'));
    return;
  }
  const preview = s.preview;
  if (!preview) {
    s.previewHost.append(tag('p', 'help', '选择一只宠物，查看状态与点击动作。'));
    return;
  }
  const { pack, token } = preview;
  const currentPet = (prefs.selectedPetId || 'classic') === pack.id;
  const title = tag('div', 'pet-workshop-preview-head');
  title.append(
    tag('strong', '', pack.displayName),
    tag('span', 'pet-workshop-badge', token ? '待确认导入' : currentPet ? '当前使用' : '预览'),
  );
  const content = tag('div', 'pet-workshop-preview-content');
  const controls = tag('div', 'pet-workshop-buttons');
  s.previewHost.append(title, content, controls);
  s.previewPlayer = mountPetWorkshopPreview(content, pack, () => workshopLive(s) && s.preview === preview);
  if (token) {
    controls.append(
      workshopMutationButton(s, '确认导入', () => applyWorkshopImport(s, preview), 'primary'),
      workshopMutationButton(s, '放弃', () => {
        s.preview = null;
        renderWorkshopPreview(s);
        renderWorkshopCards(s);
        workshopMessage(s, '未写入任何宠物。');
      }),
    );
    return;
  }
  controls.append(
    workshopMutationButton(
      s,
      currentPet ? '正在使用' : '设为当前',
      () => useWorkshopPreview(s, preview),
      'primary',
      currentPet,
    ),
  );
  if (isCustomPetId(pack.id)) {
    controls.append(workshopMutationButton(s, '导出', () => exportWorkshopPet(s, preview)));
    let armed = false;
    const remove = workshopMutationButton(
      s,
      currentPet ? '当前宠物不可删除' : '删除',
      () => {
        if (!armed) {
          armed = true;
          remove.textContent = '确认删除';
          remove.setAttribute('aria-label', '确认删除 ' + pack.displayName);
          return;
        }
        removeWorkshopPet(s, preview);
      },
      'pet-workshop-remove',
      currentPet,
    );
    controls.append(remove);
  }
}

async function chooseWorkshopPreview(s, id) {
  if (!workshopLive(s) || s.mutating) return;
  if (s.preview?.pack.id === id && !s.preview.token) return;
  const request = ++s.previewRequest;
  s.preview = null;
  s.previewLoading = true;
  renderWorkshopPreview(s);
  renderWorkshopCards(s);
  workshopMessage(s);
  try {
    const pack = await getWorkshopPetPack(id);
    if (!workshopLive(s) || request !== s.previewRequest) return;
    s.preview = { pack };
  } catch (e) {
    if (workshopLive(s) && request === s.previewRequest)
      workshopMessage(s, e.message || '宠物预览失败', true);
  } finally {
    if (workshopLive(s) && request === s.previewRequest) {
      s.previewLoading = false;
      renderWorkshopPreview(s);
      renderWorkshopCards(s);
    }
  }
}

// Structural validation is done in the worker; this second pass rejects images
// the browser cannot actually decode. One image at a time, released after use.
async function validateWorkshopImages(pack, limits, active, progress) {
  const sources = [...new Set(Object.keys(pack.frames || {}).map((id) => packFrameSource(pack, id)))];
  if (!sources.length || sources.some((source) => !source)) throw Error('宠物图片格式无效');
  let size = '';
  for (let i = 0; i < sources.length; i++) {
    if (!active()) throw Error('预览已取消，请重新选择文件');
    const image = new Image();
    image.decoding = 'async';
    let timer = null;
    try {
      const decoded = new Promise((resolve, reject) => {
        if (typeof image.decode === 'function') {
          image.src = sources[i];
          image.decode().then(resolve, reject);
        } else {
          image.onload = resolve;
          image.onerror = reject;
          image.src = sources[i];
        }
      });
      const deadline = new Promise((_, reject) => {
        timer = setTimeout(() => reject(Error('图片解码超时')), 5000);
      });
      await Promise.race([decoded, deadline]);
      const dimensions = `${image.naturalWidth}x${image.naturalHeight}`;
      const maxDimension = limits?.maxDimension || 512;
      if (
        !image.naturalWidth ||
        !image.naturalHeight ||
        image.naturalWidth > maxDimension ||
        image.naturalHeight > maxDimension ||
        (size && dimensions !== size)
      )
        throw Error('宠物图片尺寸不一致或超限');
      size = dimensions;
    } finally {
      clearTimeout(timer);
      image.onload = image.onerror = null;
      image.removeAttribute('src');
    }
    if (!active()) throw Error('预览已取消，请重新选择文件');
    if (i === sources.length - 1 || i % 8 === 7) progress(i + 1, sources.length);
  }
}

async function previewWorkshopFile(s, file) {
  if (!workshopLive(s) || s.mutating || !file) return;
  const limit = s.limits?.maxImportChars || 900000;
  if (!file.name.toLowerCase().endsWith('.orcapet.json') || file.size > limit * 4) {
    workshopMessage(s, '请选择未超限的 .orcapet.json 宠物包。', true);
    return;
  }
  const request = ++s.previewRequest;
  const active = () => workshopLive(s) && request === s.previewRequest && !document.hidden;
  s.preview = null;
  s.previewLoading = true;
  renderWorkshopPreview(s);
  renderWorkshopCards(s);
  workshopMessage(s, '正在校验宠物包…');
  try {
    const text = await file.text();
    if (!active()) return;
    if (text.length > limit) throw Error('宠物包超过导入大小限制');
    // The worker permits only one outstanding preview token. Serialize requests
    // so a slow earlier import cannot invalidate the most recent visible draft.
    const pending = workshopImportQueue.then(() =>
      active() ? api('petWorkshopPreviewImport', { text }) : null,
    );
    workshopImportQueue = pending.then(
      () => {},
      () => {},
    );
    const result = await pending;
    if (!active()) return;
    if (!result?.token || !isCustomPetId(result.pack?.id) || result.meta?.id !== result.pack.id)
      throw Error('宠物预览返回无效');
    await validateWorkshopImages(result.pack, s.limits, active, (done, total) => {
      workshopMessage(s, `正在校验图片 ${done}/${total}`);
    });
    if (!active()) return;
    s.preview = { pack: result.pack, meta: result.meta, token: result.token };
    workshopMessage(s, '校验通过，尚未写入。');
  } catch (e) {
    if (workshopLive(s) && request === s.previewRequest)
      workshopMessage(s, e.message || '导入校验失败', true);
  } finally {
    if (workshopLive(s) && request === s.previewRequest) {
      if (document.hidden && !s.preview) workshopMessage(s, '预览已暂停，请重新选择文件。');
      s.previewLoading = false;
      renderWorkshopPreview(s);
      renderWorkshopCards(s);
    }
  }
}

async function applyWorkshopImport(s, preview) {
  if (!workshopLive(s) || s.mutating || s.preview !== preview || !preview.token) return;
  workshopBusy(s, true);
  try {
    const result = await api('petWorkshopApplyImport', { token: preview.token });
    if (!workshopLive(s)) return;
    if (!result?.ok || result.id !== preview.pack.id) throw Error('导入结果无效');
    s.preview = { pack: preview.pack, meta: result.meta };
    workshopMessage(s, '宠物已导入。可设为当前，或继续查看。');
    renderWorkshopPreview(s);
    await refreshPetWorkshop(s);
  } catch (e) {
    if (workshopLive(s)) workshopMessage(s, e.message || '导入失败，请重新预览', true);
  } finally {
    if (workshopLive(s)) workshopBusy(s, false);
  }
}

async function useWorkshopPreview(s, preview) {
  if (!workshopLive(s) || s.mutating || s.preview !== preview || preview.token) return;
  workshopBusy(s, true);
  try {
    if (await selectPetPack(preview.pack.id, false)) {
      rememberSelectedCustomPet(preview.pack);
      if (workshopLive(s)) {
        workshopMessage(s, '已设为当前宠物。');
        renderWorkshopCards(s);
        renderWorkshopPreview(s);
      }
    }
  } finally {
    if (workshopLive(s)) workshopBusy(s, false);
  }
}

async function removeWorkshopPet(s, preview) {
  const id = preview.pack.id;
  if (
    !workshopLive(s) ||
    s.mutating ||
    s.preview !== preview ||
    !isCustomPetId(id) ||
    prefs.selectedPetId === id
  )
    return;
  workshopBusy(s, true);
  try {
    const result = await api('petWorkshopRemove', { id });
    if (!workshopLive(s)) return;
    if (!result?.ok) throw Error('删除失败');
    s.preview = null;
    renderWorkshopPreview(s);
    workshopMessage(s, '宠物已删除。');
    await refreshPetWorkshop(s);
  } catch (e) {
    if (workshopLive(s)) workshopMessage(s, e.message || '删除失败', true);
  } finally {
    if (workshopLive(s)) workshopBusy(s, false);
  }
}

async function exportWorkshopPet(s, preview) {
  const id = preview.pack.id;
  if (!workshopLive(s) || s.mutating || s.preview !== preview || !isCustomPetId(id)) return;
  workshopBusy(s, true);
  try {
    const result = await api('petWorkshopExport', { id });
    if (!workshopLive(s)) return;
    if (typeof result?.text !== 'string') throw Error('导出结果无效');
    if (!window.orca.files?.saveAs) throw Error('当前环境不支持文件保存');
    const saved = await window.orca.files.saveAs({
      suggestedName: id + '.orcapet.json',
      mimeType: 'application/json',
      data: result.text,
    });
    if (workshopLive(s) && saved?.status === 'saved') workshopMessage(s, '宠物包已导出。');
  } catch (e) {
    if (workshopLive(s)) workshopMessage(s, e.message || '导出失败', true);
  } finally {
    if (workshopLive(s)) workshopBusy(s, false);
  }
}

function drawPetWorkshop(page) {
  closePetWorkshop();
  const section = tag('section', 'pet-workshop'),
    cards = tag('div', 'pet-workshop-library'),
    previewHost = tag('div', 'pet-workshop-preview'),
    notice = tag('p', 'pet-workshop-notice'),
    input = tag('input');
  const s = {
    page,
    bot: current,
    ticket: serial,
    source: view,
    items: [],
    limits: null,
    preview: null,
    previewPlayer: null,
    previewRequest: 0,
    listRequest: 0,
    previewLoading: false,
    listLoading: false,
    listError: false,
    mutating: false,
    cardsDirty: false,
    previewDirty: false,
    cards,
    previewHost,
    notice,
    input,
  };
  petWorkshop = s;
  input.type = 'file';
  input.accept = '.orcapet.json,application/json';
  input.hidden = true;
  input.setAttribute('aria-label', '选择宠物包文件');
  input.onchange = () => {
    const file = input.files?.[0];
    input.value = '';
    previewWorkshopFile(s, file);
  };
  const top = tag('div', 'pet-workshop-top');
  top.append(
    tag('span', 'help', '本地宠物包 · 先预览再导入'),
    workshopMutationButton(s, '导入宠物', () => input.click(), 'primary'),
  );
  notice.setAttribute('role', 'status');
  notice.setAttribute('aria-live', 'polite');
  section.append(top, input, notice, cards, previewHost);
  page.append(section);
  renderWorkshopPreview(s);
  refreshPetWorkshop(s);
}

const workshopLifecycle = new MutationObserver(() => {
  if (petWorkshop && !workshopLive(petWorkshop)) closePetWorkshop();
});
workshopLifecycle.observe(list, { childList: true });
workshopLifecycle.observe(document.documentElement, {
  attributes: true,
  attributeFilter: ['data-secondary', 'data-navigating'],
});

document.addEventListener('visibilitychange', () => {
  const s = petWorkshop;
  if (!s || !workshopLive(s)) return;
  if (document.hidden) s.previewPlayer?.pause();
  else {
    if (s.cardsDirty) renderWorkshopCards(s);
    if (s.previewDirty) renderWorkshopPreview(s);
    else s.previewPlayer?.resume();
  }
});
motionMedia.addEventListener?.('change', () => {
  const s = petWorkshop;
  if (s && workshopLive(s) && !document.hidden) s.previewPlayer?.resume();
});
