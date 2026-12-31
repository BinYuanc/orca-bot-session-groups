async function savePanelPreferences() {
  if (busy) return false;
  lock(true);
  try {
    prefs = await api('saveSettings', { preferences: settingsDraft, basePreferences: settingsBase });
    settingsDraft = { ...prefs };
    settingsBase = { ...prefs };
    localFold.clear();
    draw();
    syncFlowLines();
    say('设置已保存', false, true);
    return true;
  } catch (e) {
    say(e.message || '未能保存设置', true);
    return false;
  } finally {
    lock(false);
  }
}

function appendSettingField(page, label, control) {
  const row = tag('div', 'setting-row'),
    text = tag('label', '', label);
  text.append(control);
  text.style.display = 'contents';
  row.append(text);
  page.append(row);
  return row;
}

function settingsPage() {
  const page = tag('section', 'settings-page');
  list.append(page);
  const head = tag('div', 'settings-head');
  head.append(
    btn(
      '‹ 返回',
      () => {
        if (settingsMode === 'main') {
          guardedExit(() => {
            settingsMode = '';
            settingsDraft = { ...prefs };
            draw();
          });
        } else {
          const leavingFlow = settingsMode === 'flow';
          guardedExit(
            () => {
              if (leavingFlow) {
                settingsDraft = { ...prefs };
                settingsBase = { ...prefs };
              }
              settingsMode = settingsMode === 'petWorkshop' ? 'avatar' : 'main';
              dataText = '';
              importPreview = null;
              draw();
            },
            leavingFlow
              ? isSettingsDirty() || flowDraftDirty()
              : settingsMode === 'import' && !!dataText.trim(),
          );
        }
      },
      'back',
    ),
    tag(
      'h2',
      '',
      settingsMode === 'export'
        ? '导出分组配置'
        : settingsMode === 'import'
          ? '导入分组配置'
          : settingsMode === 'appearance'
            ? '分组外观'
            : settingsMode === 'avatar'
              ? '机器人形象'
              : settingsMode === 'petWorkshop'
                ? '宠物工坊'
                : settingsMode === 'flow'
                  ? '运行流光'
                  : settingsMode === 'bridge'
                    ? '主聊天操控'
                    : '设置',
    ),
  );
  page.append(head);
  discardPrompt(page);
  if (settingsMode === 'bridge') {
    const body = tag('div');
    body.dataset.bridgeBody = '1';
    page.append(body);
    renderBridge();
    refreshBridgeInfo();
    return;
  }
  if (settingsMode === 'petWorkshop') {
    drawPetWorkshop(page);
    return;
  }
  if (settingsMode === 'flow') {
    drawFlowSettings(page, head);
    return;
  }
  if (settingsMode === 'avatar') {
    const config = avatarValue();
    const selected = prefs.selectedPetId || 'classic';
    const packChoices = tag('div', 'pet-pack-choices');
    packChoices.setAttribute('role', 'group');
    packChoices.setAttribute('aria-label', '选择机器人形象');
    const addPetChoice = (id, name, artwork) => {
      const choice = btn('', () => selectPetPack(id), 'pet-pack-choice', '选择形象 ' + name);
      choice.dataset.packId = id;
      choice.setAttribute('aria-pressed', String(selected === id));
      const preview = tag('span', 'pet-pack-choice-preview');
      preview.append(artwork);
      choice.append(preview, tag('span', 'pet-pack-choice-name', name));
      packChoices.append(choice);
    };
    const classicImage = avatarFor('default', config);
    addPetChoice(
      'classic',
      '经典 / 自定义',
      classicImage ? icon(classicImage) : $('pixel-robot').querySelector('svg').cloneNode(true),
    );
    for (const pack of builtInPetPacks) addPetChoice(pack.id, pack.displayName, petPackPreview(pack));
    if (isCustomPetId(selected)) {
      const pack = selectedCustomPetPack();
      addPetChoice(
        selected,
        pack?.displayName || '当前自定义宠物',
        pack ? petPackPreview(pack) : tag('span', '', '…'),
      );
      if (!pack) requestSelectedCustomPet();
    }
    page.append(packChoices);
    page.append(
      btn(
        '宠物工坊',
        () => {
          settingsMode = 'petWorkshop';
          draw();
        },
        'action pet-workshop-entry',
        '打开宠物工坊',
      ),
    );
    if (isCustomPetId(selected) && selectedCustomPet.error && !selectedCustomPetPack()) {
      page.append(tag('p', 'help', selectedCustomPet.error));
      page.append(btn('重试加载', () => requestSelectedCustomPet(true), 'action'));
    }
    if (selected !== 'classic') {
      page.append(tag('p', 'help', '动态形象随会话状态变化。经典自定义图片仍保留，随时可切回。'));
      return;
    }
    page.append(
      tag(
        'p',
        'help',
        '上传自己的形象，支持透明 PNG / WebP / JPEG。各状态未设置时沿用默认形象；没有默认图则使用原像素机器人。',
      ),
    );
    for (const [key, name] of Object.entries(avatarLabels)) {
      const row = tag('div', 'avatar-setting-row'),
        preview = tag('span', 'avatar-setting-preview'),
        words = tag('div', 'avatar-setting-text'),
        image = avatarFor(key, config);
      if (image) preview.append(icon(image));
      else {
        const svg = $('pixel-robot').querySelector('svg').cloneNode(true);
        preview.append(svg);
      }
      words.append(
        tag('strong', '', name),
        tag(
          'span',
          'avatar-setting-note',
          config[key] ? '自定义' : key === 'default' ? '原形象' : '沿用默认',
        ),
      );
      const choose = btn(
        config[key] ? '更换' : '选择',
        (e) => openChoice('avatar', { key, name, icon: config[key] }, e),
        'appearance-choice',
        name + '选择图片',
      );
      const clear = btn('清除', () => saveAvatar(key, ''), 'appearance-choice', name + '清除');
      clear.disabled = !config[key];
      row.append(preview, words, choose, clear);
      page.append(row);
    }
    const reset = btn('恢复原形象', () => saveAvatar('*', ''), 'action', '恢复原形象');
    reset.disabled = !Object.values(config).some(Boolean);
    page.append(reset);
    return;
  }
  if (settingsMode === 'appearance') {
    page.append(
      tag(
        'p',
        'help',
        '当前 Bot：' + (botList.find((b) => b.id === current)?.name || '') + '。选择颜色或图标即保存。',
      ),
    );
    if (!view.state.groups.length) {
      page.append(tag('p', 'empty-hidden', '还没有分组'));
      return;
    }
    for (const g of view.state.groups) {
      const row = tag('div', 'appearance-row'),
        name = tag('span', 'appearance-name', g.name),
        color = btn('颜色', (e) => openChoice('groupColor', g, e), 'appearance-choice', '分组颜色 ' + g.name),
        ico = btn('图标', (e) => openChoice('groupIcon', g, e), 'appearance-choice', '分组图标 ' + g.name);
      const sw = tag('span', 'appearance-dot');
      sw.dataset.swatch = g.color === 'auto' || !g.color ? groupColor(g.id) : g.color;
      if (customColor(g.color)) sw.style.setProperty('--swatch', g.color);
      color.prepend(sw);
      ico.prepend(icon(g.icon ?? 'folder'));
      row.append(name, color, ico);
      page.append(row);
    }
    return;
  }
  if (settingsMode === 'main') {
    const save = btn('保存设置', savePanelPreferences, 'primary');
    head.append(save);
    const section = (n) => page.append(tag('h3', '', n));
    const field = (label, control) => appendSettingField(page, label, control);
    const check = (key, label) => {
      const c = tag('input');
      c.type = 'checkbox';
      c.setAttribute('aria-label', label);
      c.checked = settingsDraft[key];
      c.onchange = () => {
        settingsDraft[key] = c.checked;
      };
      field(label, c);
    };
    const select = (key, label, options) =>
      field(
        label,
        selectField(label, options, settingsDraft[key], (v) => (settingsDraft[key] = v)),
      );
    section('显示方式');
    select('theme', '主题', { system: '跟随系统', light: '浅色', dark: '深色' });
    field(
      '头图风格',
      selectField(
        '头图风格',
        { pixel: '像素星空（无缝+动态）', art: '插画天空（优化融边）' },
        bannerStyle,
        (v) => setBannerStyle(v),
      ),
    );
    const flowEntry = btn(
      '',
      () =>
        guardedExit(() => {
          settingsMode = 'flow';
          settingsDraft = { ...prefs };
          settingsBase = { ...prefs };
          draw();
        }),
      'action flow-settings-entry',
      '运行流光',
    );
    flowEntry.append(
      tag('span', '', '运行流光'),
      tag('span', 'flow-settings-entry-state', flowPreference().enabled ? '开启' : '关闭'),
      icon('right'),
    );
    page.append(flowEntry);
    const scenePreview = tag('div', 'pixel-banner scene-preview'),
      sceneArt = tag('div', 'pixel-bg'),
      sceneCanvas = tag('canvas', 'pixel-sky-canvas'),
      sceneCaption = tag('span', 'scene-caption');
    sceneCanvas.width = 240;
    sceneCanvas.height = 56;
    sceneCanvas.setAttribute('aria-hidden', 'true');
    sceneArt.setAttribute('aria-hidden', 'true');
    scenePreview.dataset.bannerStyle = bannerStyle;
    scenePreview.append(sceneArt, sceneCanvas, sceneCaption);
    const previewScene = () => {
      const resolved = resolveScene(settingsDraft.scene);
      scenePreview.dataset.scene = resolved;
      scenePreview.dataset.bannerStyle = bannerStyle;
      if (bannerStyle === 'pixel') paintPixelSky(resolved, sceneCanvas);
      scenePreview.setAttribute('aria-label', '场景预览：' + sceneLabels[resolved]);
      sceneCaption.textContent =
        (settingsDraft.scene === 'auto' ? '自动 · ' : '') +
        sceneLabels[resolved] +
        ' · ' +
        (bannerStyle === 'pixel' ? '像素' : '插画');
    };
    field(
      '天空场景',
      selectField('天空场景', sceneOptions, settingsDraft.scene || 'auto', (v) => {
        settingsDraft.scene = v;
        previewScene();
      }),
    );
    page.append(scenePreview);
    previewScene();
    check('showTime', '显示最近活动时间');
    check('showCount', '显示会话数量');
    select('density', '列表密度', { compact: '紧凑', comfortable: '舒适' });
    section('排序与展开');
    select('chatSort', '组内会话排序', { recent: '最近活动', manual: '手动' });
    select('groupSort', '分组排序', { manual: '手动', recent: '最近活动' });
    check('rememberFold', '记住各 Bot 的展开状态');
    page.append(
      tag(
        'p',
        'help',
        '手动排序时，在对应分组或会话菜单中上移 / 下移。关闭记忆后，重新进入 Bot 默认展开全部。',
      ),
    );
    section('连接与授权');
    page.append(
      btn(
        '主聊天操控',
        () =>
          guardedExit(() => {
            settingsMode = 'bridge';
            settingsDraft = { ...prefs };
            settingsBase = { ...prefs };
            draw();
          }),
        'action',
      ),
    );
    section('机器人');
    page.append(
      btn(
        '机器人形象',
        () =>
          guardedExit(() => {
            settingsMode = 'avatar';
            settingsDraft = { ...prefs };
            settingsBase = { ...prefs };
            draw();
          }),
        'action',
      ),
    );
    section('分组与会话外观');
    page.append(
      btn(
        '分组外观',
        () => {
          settingsMode = 'appearance';
          draw();
        },
        'action',
      ),
      tag('p', 'help', '普通会话默认无图标，可在会话菜单中设置或取消。'),
    );
    section('数据管理');
    const acts = tag('div', 'data-actions');
    acts.append(
      btn(
        '已隐藏会话（' + hiddenChats().length + '）',
        () =>
          guardedExit(() => {
            settingsMode = '';
            hiddenMode = true;
            settingsDraft = { ...prefs };
            draw();
          }),
        'action',
      ),
      btn(
        '导出配置',
        async () => {
          lock(true);
          try {
            const x = await api('exportConfig');
            dataText = JSON.stringify(x, null, 2);
            exportWarning =
              x.skippedReferences || x.skippedBots
                ? '导出已跳过 ' +
                  x.skippedReferences +
                  ' 条过期或主聊天引用、' +
                  x.skippedBots +
                  ' 个异常 Bot 配置；原配置未修改。'
                : '';
            settingsMode = 'export';
            draw();
          } catch (e) {
            say(e.message || '导出失败', true);
          } finally {
            lock(false);
          }
        },
        'action',
      ),
      btn(
        '导入配置',
        () => {
          settingsMode = 'import';
          dataText = '';
          importPreview = null;
          draw();
        },
        'action',
      ),
    );
    page.append(acts);
    return;
  }
  const t = tag('textarea');
  t.setAttribute('aria-label', settingsMode === 'export' ? '导出 JSON' : '导入 JSON');
  t.value = dataText;
  t.maxLength = 500000;
  if (settingsMode === 'export') {
    t.readOnly = true;
    if (exportWarning) page.append(tag('p', 'help', exportWarning));
    page.append(
      tag(
        'p',
        'help',
        '保存或复制下面的本地 JSON 作为备份。仅包含分组配置、稳定 ID 和显示偏好，不含消息正文、凭据和文件路径。',
      ),
      t,
    );
    const tools = tag('div', 'data-actions');
    tools.append(
      btn(
        '保存 JSON 文件',
        async () => {
          try {
            if (!window.orca.files?.saveAs) {
              say('当前宿主不支持文件保存，请全选复制 JSON。', true);
              return;
            }
            const r = await window.orca.files.saveAs({
              suggestedName: 'orca-session-groups.json',
              mimeType: 'application/json',
              data: dataText,
            });
            if (r.status === 'saved') say('JSON 已保存', false, true);
          } catch (e) {
            say('无法保存文件，请全选复制 JSON。', true);
          }
        },
        'action',
      ),
      btn(
        '全选 JSON',
        () => {
          t.focus();
          t.select();
        },
        'action',
      ),
    );
    page.append(tools);
    return;
  }
  const invalidate = () => {
    dataText = t.value;
    importPreview = null;
    page.querySelector('.settings-preview')?.remove();
    page.querySelector('.confirm-import')?.remove();
  };
  t.oninput = invalidate;
  const pick = tag('input');
  pick.type = 'file';
  pick.accept = '.json,application/json';
  pick.setAttribute('aria-label', '选择本地 JSON 文件');
  pick.hidden = true;
  pick.onchange = async () => {
    const file = pick.files?.[0];
    if (!file) return;
    try {
      if (file.size > 1000000) throw Error('文件超过 1 MB');
      const text = await file.text();
      if (text.length > 500000) throw Error('JSON 内容过长');
      t.value = text;
      invalidate();
      say('');
    } catch (e) {
      say(e.message || '无法读取文件，请粘贴 JSON。', true);
    } finally {
      pick.value = '';
    }
  };
  page.append(
    tag('p', 'help', '选择本地 JSON 文件或粘贴内容。先校验并预览影响，确认前不会写入任何配置。'),
    pick,
    btn('选择 JSON 文件', () => pick.click(), 'action'),
    t,
  );
  page.append(
    btn(
      '预览导入',
      async () => {
        lock(true);
        try {
          importPreview = await api('previewImport', { text: dataText });
          say('');
          draw();
        } catch (e) {
          importPreview = null;
          say(e.message || '配置无效，未写入', true);
          draw();
        } finally {
          lock(false);
        }
      },
      'action',
    ),
  );
  if (importPreview) {
    const x = importPreview,
      c = tag('div', 'settings-preview');
    c.append(
      tag('strong', '', '将替换配置（不修改 Orca 会话）'),
      tag('div', '', x.bots + ' 个 Bot · ' + x.changedBots + ' 个配置有变化'),
      tag('div', '', '分组 ' + x.oldGroups + ' → ' + x.groups + ' · 归组 ' + x.oldLinks + ' → ' + x.links),
      tag(
        'div',
        '',
        '隐藏 ' +
          x.oldHidden +
          ' → ' +
          x.hidden +
          ' · ' +
          (x.settings ? '显示/排序设置变化' : '显示/排序设置不变'),
      ),
    );
    if (x.detailCount) {
      const d = tag('details', 'import-details');
      d.append(tag('summary', '', '查看具体变更（' + x.detailCount + '）'));
      const u = tag('ul');
      for (const entry of x.details || []) {
        const li = tag('li');
        li.append(
          tag(
            'strong',
            '',
            entry.bot + ' · ' + entry.kind + ' · ' + (settingLabels[entry.label] || entry.label),
          ),
          tag(
            'div',
            'before-after',
            detailValue(entry.before, entry.label) + ' → ' + detailValue(entry.after, entry.label),
          ),
        );
        u.append(li);
      }
      d.append(u);
      if (x.detailCount > (x.details || []).length)
        d.append(
          tag(
            'p',
            'help',
            '仅展示前 300 项，其余 ' + (x.detailCount - x.details.length) + ' 项已计入变更数。',
          ),
        );
      c.append(d);
    }
    page.append(
      c,
      btn(
        '确认导入',
        async () => {
          if (!importPreview) return;
          lock(true);
          try {
            await api('applyImport', { token: importPreview.token });
            knownHiddenByBot.clear();
            viewCache.clear();
            statusSnap = null;
            statusEpoch++;
            refreshing = false;
            importPreview = null;
            settingsMode = '';
            await load(current, ++serial);
            say('配置已导入', false, true);
          } catch (e) {
            importPreview = null;
            say(e.message || '未能导入，请重新预览', true);
            draw();
          } finally {
            lock(false);
          }
        },
        'primary confirm-import',
      ),
    );
  }
}
