// ai-workspace-regex-css-presets.js — 正则系统 10.4-A：全局 CSS 预设管理、静态自定义类名提取与 CSS 编写参考手册
(function(global) {
  'use strict';

  var MODULE_VERSION = '12-F7';
  var MAX_PRESET_NOTE_LEN = 200;
  var VALID_SCOPES = { zhiyu: true, dream: true };
  var MAX_CSS_LEN = 32768;
  var MAX_CSS_RULES = 400;
  var MAX_PRESETS_PER_SCOPE = 100;
  var MAX_PRESET_NAME_LEN = 64;

  // 内存兜底（仅当 Storage 不可用时使用，按 scope 严格隔离）
  var _memoryStore = {
    zhiyu: { presets: [], activePresetId: '' },
    dream: { presets: [], activePresetId: '' }
  };

  // 自定义类名静态提取有界缓存（按 scope + epoch/指纹）
  var _classCache = {
    zhiyu: { fingerprint: '', entries: [] },
    dream: { fingerprint: '', entries: [] }
  };

  function validateScope(scope) {
    var clean = String(scope || '').trim().toLowerCase();
    if (!VALID_SCOPES[clean]) {
      throw new Error('缺少或非法的业务作用域（仅支持 zhiyu / dream）');
    }
    return clean;
  }

  function getPresetsKey(scope) {
    return 'aiw_regex_global_css_presets_' + scope;
  }

  function getActivePresetKey(scope) {
    return 'aiw_regex_global_css_active_preset_' + scope;
  }

  function getStorageBackend() {
    var stg = global.AiWorkspaceStorage;
    if (stg && typeof stg.dbGetConfig === 'function' && typeof stg.dbPutConfig === 'function') {
      return stg;
    }
    if (global.localStorage && typeof global.localStorage.getItem === 'function' && typeof global.localStorage.setItem === 'function') {
      return {
        dbGetConfig: async function(key) {
          try {
            var raw = global.localStorage.getItem(key);
            return raw ? JSON.parse(raw) : null;
          } catch (_) {
            return null;
          }
        },
        dbPutConfig: async function(key, val) {
          global.localStorage.setItem(key, JSON.stringify(val));
        }
      };
    }
    return null;
  }

  // 已启用样式库同步缓存（供渲染器无异步开销读取）
  var _enabledLibraryCache = {
    zhiyu: [],
    dream: []
  };

  function syncEnabledLibraryCache(cleanScope, list) {
    var src = Array.isArray(list) ? list : [];
    var enabledList = src.filter(function(item) {
      return item && item.scope === cleanScope && item.enabled === true;
    }).sort(function(a, b) {
      var oa = Number.isFinite(Number(a.order)) ? Number(a.order) : 0;
      var ob = Number.isFinite(Number(b.order)) ? Number(b.order) : 0;
      if (oa !== ob) return oa - ob;
      return String(a.createdAt || '').localeCompare(String(b.createdAt || ''));
    });
    _enabledLibraryCache[cleanScope] = enabledList.map(function(item) {
      return Object.assign({}, item);
    });
    try {
      if (global.localStorage && typeof global.localStorage.setItem === 'function') {
        global.localStorage.setItem(getPresetsKey(cleanScope), JSON.stringify(src));
      }
    } catch (_) {}
  }

  function notifyStyleLibraryChanged(cleanScope, reason) {
    var stg = global.AiWorkspaceStorage;
    if (stg && typeof stg.bumpRegexGlobalCssRevision === 'function') {
      try {
        stg.bumpRegexGlobalCssRevision(cleanScope, reason || 'library_update');
      } catch (_) {}
    }
  }

  function normalizePresetRecord(raw, cleanScope, fallbackOrder, activePresetIdForMigration) {
    if (!raw || typeof raw !== 'object') return null;
    var id = String(raw.id || '').trim();
    var name = String(raw.name || '').trim().slice(0, MAX_PRESET_NAME_LEN);
    if (!id || !name) return null;
    var nowIso = new Date().toISOString();
    var hasExplicitEnabled = typeof raw.enabled === 'boolean';
    var enabledVal = hasExplicitEnabled
      ? raw.enabled === true
      : (activePresetIdForMigration ? id === activePresetIdForMigration : false);
    var orderNum = Number(raw.order);
    var orderVal = Number.isFinite(orderNum) ? orderNum : (Number.isFinite(Number(fallbackOrder)) ? Number(fallbackOrder) : 0);
    return {
      id: id,
      scope: cleanScope,
      name: name,
      note: raw.note != null ? String(raw.note).trim().slice(0, MAX_PRESET_NOTE_LEN) : '',
      css: raw.css != null ? String(raw.css) : '',
      enabled: enabledVal,
      order: orderVal,
      createdAt: typeof raw.createdAt === 'string' && raw.createdAt ? raw.createdAt : nowIso,
      updatedAt: typeof raw.updatedAt === 'string' && raw.updatedAt ? raw.updatedAt : nowIso
    };
  }

  async function listPresets(scope) {
    var cleanScope = validateScope(scope);
    var stg = getStorageBackend();
    var rawList = null;
    if (stg) {
      rawList = await stg.dbGetConfig(getPresetsKey(cleanScope));
    } else {
      rawList = _memoryStore[cleanScope].presets;
    }
    if (!Array.isArray(rawList)) {
      syncEnabledLibraryCache(cleanScope, []);
      return [];
    }
    var needsMigration = false;
    for (var m = 0; m < rawList.length; m++) {
      if (rawList[m] && typeof rawList[m] === 'object' && typeof rawList[m].enabled !== 'boolean') {
        needsMigration = true;
        break;
      }
    }
    var activeIdForMigration = needsMigration ? await getActivePresetId(cleanScope) : '';
    var out = [];
    for (var i = 0; i < rawList.length; i++) {
      var rec = normalizePresetRecord(rawList[i], cleanScope, i, activeIdForMigration);
      if (rec && rec.scope === cleanScope) {
        out.push(rec);
      }
    }
    out.sort(function(a, b) {
      var oa = Number.isFinite(Number(a.order)) ? Number(a.order) : 0;
      var ob = Number.isFinite(Number(b.order)) ? Number(b.order) : 0;
      if (oa !== ob) return oa - ob;
      return String(a.createdAt || '').localeCompare(String(b.createdAt || ''));
    });
    if (needsMigration && out.length > 0) {
      await persistPresets(cleanScope, out);
    } else {
      syncEnabledLibraryCache(cleanScope, out);
    }
    return out;
  }

  async function persistPresets(cleanScope, list) {
    var stg = getStorageBackend();
    if (stg) {
      await stg.dbPutConfig(getPresetsKey(cleanScope), list);
    } else {
      _memoryStore[cleanScope].presets = list.slice();
    }
    syncEnabledLibraryCache(cleanScope, list);
  }

  async function getActivePresetId(scope) {
    var cleanScope = validateScope(scope);
    var stg = getStorageBackend();
    var val = stg
      ? await stg.dbGetConfig(getActivePresetKey(cleanScope))
      : _memoryStore[cleanScope].activePresetId;
    return val ? String(val).trim() : '';
  }

  async function setActivePresetId(scope, presetId) {
    var cleanScope = validateScope(scope);
    var cleanId = String(presetId || '').trim();
    var stg = getStorageBackend();
    if (stg) {
      await stg.dbPutConfig(getActivePresetKey(cleanScope), cleanId);
    } else {
      _memoryStore[cleanScope].activePresetId = cleanId;
    }
    return cleanId;
  }

  // 以下预设 CRUD 绝不调用 saveRegexGlobalCss，绝不触发 styleRevision 变更或正则 Worker 重跑
  async function createPreset(scope, data) {
    var cleanScope = validateScope(scope);
    var src = data && typeof data === 'object' ? data : {};
    var name = String(src.name || '').trim().slice(0, MAX_PRESET_NAME_LEN);
    if (!name) {
      var e1 = new Error('请输入 CSS 预设名称');
      e1.code = 'EMPTY_NAME';
      throw e1;
    }
    var css = src.css != null ? String(src.css) : '';
    if (css.length > MAX_CSS_LEN) {
      var e2 = new Error('CSS 长度超过上限 ' + MAX_CSS_LEN + ' 字符');
      e2.code = 'OVER_LIMIT';
      throw e2;
    }
    var list = await listPresets(cleanScope);
    if (list.length >= MAX_PRESETS_PER_SCOPE) {
      var e3 = new Error('当前业务 CSS 预设数量已达上限（' + MAX_PRESETS_PER_SCOPE + '）');
      e3.code = 'PRESET_LIMIT';
      throw e3;
    }
    var nowIso = new Date().toISOString();
    var id = 'css_preset_' + Date.now() + '_' + Math.random().toString(36).slice(2, 8);
    var record = {
      id: id,
      scope: cleanScope,
      name: name,
      note: src.note != null ? String(src.note).trim().slice(0, MAX_PRESET_NOTE_LEN) : '',
      css: css,
      enabled: src.enabled === true,
      order: Number.isFinite(Number(src.order)) ? Number(src.order) : list.length,
      createdAt: nowIso,
      updatedAt: nowIso
    };
    list.push(record);
    await persistPresets(cleanScope, list);
    if (record.enabled) {
      notifyStyleLibraryChanged(cleanScope, 'library_enable');
    }
    if (src.select !== false) {
      await setActivePresetId(cleanScope, id);
    }
    return Object.assign({}, record);
  }

  async function savePreset(scope, presetId, data) {
    var cleanScope = validateScope(scope);
    var rid = String(presetId || '').trim();
    if (!rid) {
      var e0 = new Error('请先选择或新建一个 CSS 预设');
      e0.code = 'NO_PRESET_SELECTED';
      throw e0;
    }
    var src = data && typeof data === 'object' ? data : {};
    var css = src.css != null ? String(src.css) : '';
    if (css.length > MAX_CSS_LEN) {
      var e1 = new Error('CSS 长度超过上限 ' + MAX_CSS_LEN + ' 字符');
      e1.code = 'OVER_LIMIT';
      throw e1;
    }
    var list = await listPresets(cleanScope);
    var idx = -1;
    for (var i = 0; i < list.length; i++) {
      if (list[i].id === rid) {
        idx = i;
        break;
      }
    }
    if (idx < 0) {
      var e2 = new Error('指定的 CSS 预设不存在或不属于当前业务');
      e2.code = 'PRESET_NOT_FOUND';
      throw e2;
    }
    var updated = Object.assign({}, list[idx], {
      css: css,
      updatedAt: new Date().toISOString()
    });
    if (src.name != null && String(src.name).trim()) {
      updated.name = String(src.name).trim().slice(0, MAX_PRESET_NAME_LEN);
    }
    if (src.note !== undefined) {
      updated.note = src.note != null ? String(src.note).trim().slice(0, MAX_PRESET_NOTE_LEN) : '';
    }
    if (typeof src.enabled === 'boolean') {
      updated.enabled = src.enabled === true;
    }
    if (Number.isFinite(Number(src.order))) {
      updated.order = Number(src.order);
    }
    var wasEnabled = list[idx].enabled === true;
    var cssChanged = list[idx].css !== updated.css;
    var enabledChanged = wasEnabled !== (updated.enabled === true);
    list[idx] = updated;
    await persistPresets(cleanScope, list);
    if (enabledChanged || (updated.enabled && cssChanged)) {
      notifyStyleLibraryChanged(cleanScope, enabledChanged ? (updated.enabled ? 'library_enable' : 'library_disable') : 'library_update');
    }
    return Object.assign({}, updated);
  }

  async function renamePreset(scope, presetId, newName) {
    var cleanScope = validateScope(scope);
    var rid = String(presetId || '').trim();
    var cleanName = String(newName || '').trim().slice(0, MAX_PRESET_NAME_LEN);
    if (!cleanName) {
      var e1 = new Error('预设名称不能为空');
      e1.code = 'EMPTY_NAME';
      throw e1;
    }
    var list = await listPresets(cleanScope);
    var idx = -1;
    for (var i = 0; i < list.length; i++) {
      if (list[i].id === rid) {
        idx = i;
        break;
      }
    }
    if (idx < 0) {
      var e2 = new Error('指定的 CSS 预设不存在');
      e2.code = 'PRESET_NOT_FOUND';
      throw e2;
    }
    // 重命名仅修改名称，保留原 ID 与 CSS 内容
    var updated = Object.assign({}, list[idx], {
      name: cleanName,
      updatedAt: new Date().toISOString()
    });
    list[idx] = updated;
    await persistPresets(cleanScope, list);
    return Object.assign({}, updated);
  }

  async function deletePreset(scope, presetId) {
    var cleanScope = validateScope(scope);
    var rid = String(presetId || '').trim();
    if (!rid) return false;
    var list = await listPresets(cleanScope);
    var nextList = list.filter(function(item) { return item.id !== rid; });
    if (nextList.length === list.length) return false;
    var removedWasEnabled = list.some(function(item) { return item.id === rid && item.enabled === true; });
    await persistPresets(cleanScope, nextList);
    var activeId = await getActivePresetId(cleanScope);
    if (activeId === rid) {
      await setActivePresetId(cleanScope, '');
    }
    if (removedWasEnabled) {
      notifyStyleLibraryChanged(cleanScope, 'library_delete');
    }
    // 不自动清空当前已生效的基础全局 CSS
    return true;
  }

  async function setPresetEnabled(scope, presetId, enabled) {
    var cleanScope = validateScope(scope);
    var rid = String(presetId || '').trim();
    if (!rid) return null;
    var list = await listPresets(cleanScope);
    var idx = -1;
    for (var i = 0; i < list.length; i++) {
      if (list[i].id === rid) { idx = i; break; }
    }
    if (idx < 0) return null;
    var nextEnabled = enabled === true;
    if (list[idx].enabled === nextEnabled) return Object.assign({}, list[idx]);
    list[idx] = Object.assign({}, list[idx], {
      enabled: nextEnabled,
      updatedAt: new Date().toISOString()
    });
    await persistPresets(cleanScope, list);
    notifyStyleLibraryChanged(cleanScope, nextEnabled ? 'library_enable' : 'library_disable');
    return Object.assign({}, list[idx]);
  }

  async function reorderPreset(scope, presetId, direction) {
    var cleanScope = validateScope(scope);
    var rid = String(presetId || '').trim();
    var dir = direction === 'up' ? -1 : (direction === 'down' ? 1 : 0);
    if (!rid || !dir) return false;
    var list = await listPresets(cleanScope);
    var idx = -1;
    for (var i = 0; i < list.length; i++) {
      if (list[i].id === rid) { idx = i; break; }
    }
    var targetIdx = idx + dir;
    if (idx < 0 || targetIdx < 0 || targetIdx >= list.length) return false;
    var tmp = list[idx];
    list[idx] = list[targetIdx];
    list[targetIdx] = tmp;
    for (var k = 0; k < list.length; k++) {
      list[k] = Object.assign({}, list[k], { order: k });
    }
    await persistPresets(cleanScope, list);
    if (list[idx].enabled || list[targetIdx].enabled) {
      notifyStyleLibraryChanged(cleanScope, 'library_reorder');
    }
    return true;
  }

  async function duplicatePreset(scope, presetId) {
    var cleanScope = validateScope(scope);
    var rid = String(presetId || '').trim();
    if (!rid) return null;
    var list = await listPresets(cleanScope);
    var found = null;
    for (var i = 0; i < list.length; i++) {
      if (list[i].id === rid) { found = list[i]; break; }
    }
    if (!found) return null;
    return createPreset(cleanScope, {
      name: (found.name + ' 副本').slice(0, MAX_PRESET_NAME_LEN),
      note: found.note || '',
      css: found.css || '',
      enabled: false,
      select: false
    });
  }

  function detectSimpleSelectorConflicts(enabledEntries) {
    var selectorMap = Object.create(null);
    var blockRe = /([^{}]+)\{[^{}]*\}/g;
    for (var i = 0; i < enabledEntries.length; i++) {
      var entry = enabledEntries[i];
      var css = String(entry.css || '').replace(/\/\*[\s\S]*?\*\//g, '');
      blockRe.lastIndex = 0;
      var m;
      while ((m = blockRe.exec(css)) !== null) {
        var selRaw = m[1].trim();
        if (!selRaw || selRaw.charAt(0) === '@') continue;
        var parts = selRaw.split(',');
        for (var p = 0; p < parts.length; p++) {
          var sel = parts[p].trim();
          if (!sel) continue;
          if (!selectorMap[sel]) selectorMap[sel] = [];
          if (selectorMap[sel].indexOf(entry.name) === -1) {
            selectorMap[sel].push(entry.name);
          }
        }
      }
    }
    var conflicts = [];
    var keys = Object.keys(selectorMap);
    for (var k = 0; k < keys.length; k++) {
      if (selectorMap[keys[k]].length > 1) {
        conflicts.push({ selector: keys[k], styles: selectorMap[keys[k]] });
      }
    }
    return conflicts;
  }

  function buildLibraryCssFromEntries(entries) {
    var list = Array.isArray(entries) ? entries.filter(function(item) {
      return item && item.enabled === true;
    }) : [];
    list.sort(function(a, b) {
      var oa = Number.isFinite(Number(a.order)) ? Number(a.order) : 0;
      var ob = Number.isFinite(Number(b.order)) ? Number(b.order) : 0;
      if (oa !== ob) return oa - ob;
      return String(a.createdAt || '').localeCompare(String(b.createdAt || ''));
    });
    var chunks = [];
    var sources = [];
    var totalChars = 0;
    for (var i = 0; i < list.length; i++) {
      var e = list[i];
      var cssText = String(e.css || '');
      if (!cssText.trim()) continue;
      totalChars += cssText.length;
      sources.push({ id: e.id, name: e.name, chars: cssText.length, order: e.order });
      chunks.push('/* [style: ' + e.name.replace(/\*\//g, '') + '] */\n' + cssText);
    }
    var combined = chunks.join('\n\n');
    return {
      css: combined,
      enabledCount: list.length,
      totalChars: totalChars,
      combinedChars: combined.length,
      maxChars: MAX_CSS_LEN,
      overBudget: totalChars > MAX_CSS_LEN || combined.length > MAX_CSS_LEN,
      sources: sources,
      conflicts: detectSimpleSelectorConflicts(list)
    };
  }

  function getEnabledLibraryCssSync(scope) {
    var cleanScope = validateScope(scope);
    var cached = _enabledLibraryCache[cleanScope];
    if ((!cached || cached.length === 0) && global.localStorage && typeof global.localStorage.getItem === 'function') {
      try {
        var raw = global.localStorage.getItem(getPresetsKey(cleanScope));
        if (raw) {
          var parsed = JSON.parse(raw);
          if (Array.isArray(parsed)) {
            var norm = [];
            for (var i = 0; i < parsed.length; i++) {
              var rec = normalizePresetRecord(parsed[i], cleanScope, i, '');
              if (rec && rec.scope === cleanScope) norm.push(rec);
            }
            syncEnabledLibraryCache(cleanScope, norm);
            cached = _enabledLibraryCache[cleanScope];
          }
        }
      } catch (_) {}
    }
    return buildLibraryCssFromEntries(cached || []);
  }

  async function buildEnabledLibraryCss(scope) {
    var list = await listPresets(scope);
    return buildLibraryCssFromEntries(list);
  }

  function computeDraftStatus(options) {
    var opts = options && typeof options === 'object' ? options : {};
    var draftCss = String(opts.draftCss != null ? opts.draftCss : '');
    var activeGlobalCss = String(opts.activeGlobalCss != null ? opts.activeGlobalCss : '');
    var preset = opts.selectedPreset || null;
    return {
      dirtyVsPreset: preset ? draftCss !== String(preset.css || '') : draftCss !== activeGlobalCss,
      differsFromActiveGlobal: draftCss !== activeGlobalCss
    };
  }

  // ===== 真实源码组件类名 / CSS 变量 / 选择器 / 属性 / 安全限制参考表 =====
  var REFERENCE_COMPONENT_CLASSES = Object.freeze([
    {
      category: 'components',
      key: '.aiw-pv-img-placeholder',
      label: '图片占位提示',
      desc: '隔离渲染器对外部或受限图片降级生成的占位框样式。',
      scope: '隔离组件 iframe 内置',
      example: '.aiw-pv-img-placeholder {\n  border-radius: 8px;\n  padding: 6px 10px;\n}'
    },
    {
      category: 'components',
      key: '.aiw-pv-inert-link',
      label: '惰性安全链接',
      desc: '隔离渲染器将不可跳转链接安全降级后的文本样式。',
      scope: '隔离组件 iframe 内置',
      example: '.aiw-pv-inert-link {\n  color: var(--aiw-pv-accent);\n}'
    },
    {
      category: 'components',
      key: '.aiw-rt-collapsed',
      label: '折叠收起状态',
      desc: '声明式折叠组件收起时由宿主安全挂载的隐藏状态类。',
      scope: '隔离组件交互状态',
      example: '.aiw-rt-collapsed {\n  display: none;\n}'
    },
    {
      category: 'components',
      key: '.aiw-rt-tab-inactive',
      label: '未激活标签面板',
      desc: '声明式标签页切换组件中非当前显示面板的状态类。',
      scope: '隔离组件交互状态',
      example: '.aiw-rt-tab-inactive {\n  display: none;\n}'
    },
    {
      category: 'components',
      key: '.aiw-rt-tab-trigger-active',
      label: '当前激活标签按钮',
      desc: '声明式标签页切换组件中当前选中标签按钮的激活态。',
      scope: '隔离组件交互状态',
      example: '.aiw-rt-tab-trigger-active {\n  color: var(--aiw-pv-accent);\n  font-weight: 600;\n}'
    }
  ]);

  var REFERENCE_CSS_VARIABLES = Object.freeze([
    {
      category: 'variables',
      key: '--aiw-pv-bg',
      label: '背景色变量',
      desc: '隔离 iframe 根背景色（随浅/深色主题自动注入）。',
      scope: '隔离组件 iframe 可用',
      example: 'background: var(--aiw-pv-bg);',
      copyValue: 'var(--aiw-pv-bg)'
    },
    {
      category: 'variables',
      key: '--aiw-pv-surface',
      label: '卡片表面色变量',
      desc: '隔离 iframe 内卡片/气泡表面背景色。',
      scope: '隔离组件 iframe 可用',
      example: 'background: var(--aiw-pv-surface);',
      copyValue: 'var(--aiw-pv-surface)'
    },
    {
      category: 'variables',
      key: '--aiw-pv-text',
      label: '正文文字色变量',
      desc: '隔离 iframe 内主文字颜色。',
      scope: '隔离组件 iframe 可用',
      example: 'color: var(--aiw-pv-text);',
      copyValue: 'var(--aiw-pv-text)'
    },
    {
      category: 'variables',
      key: '--aiw-pv-sub',
      label: '辅助文字色变量',
      desc: '隔离 iframe 内次要说明、时间或副标题文字色。',
      scope: '隔离组件 iframe 可用',
      example: 'color: var(--aiw-pv-sub);',
      copyValue: 'var(--aiw-pv-sub)'
    },
    {
      category: 'variables',
      key: '--aiw-pv-border',
      label: '边框色变量',
      desc: '隔离 iframe 内分隔线与描边颜色。',
      scope: '隔离组件 iframe 可用',
      example: 'border: 1px solid var(--aiw-pv-border);',
      copyValue: 'var(--aiw-pv-border)'
    },
    {
      category: 'variables',
      key: '--aiw-pv-accent',
      label: '主题强调色变量',
      desc: '隔离 iframe 内强调文本、选中态或高亮边框色。',
      scope: '隔离组件 iframe 可用',
      example: 'color: var(--aiw-pv-accent);',
      copyValue: 'var(--aiw-pv-accent)'
    }
  ]);

  var REFERENCE_SELECTORS = Object.freeze([
    { category: 'selectors', key: '.class-name', label: '类选择器', desc: '匹配包含指定静态 class 的元素（需在组件 HTML 中真实存在）。', scope: '净化器允许', example: '.status-card {\n  border-radius: 12px;\n}' },
    { category: 'selectors', key: 'div / span / p', label: '标签选择器', desc: '按 HTML 标签匹配隔离组件内元素。', scope: '净化器允许', example: 'details {\n  padding: 8px 12px;\n}' },
    { category: 'selectors', key: '.parent .child', label: '后代选择器', desc: '限定父容器内部的子孙元素，避免误伤其他组件。', scope: '净化器允许', example: '.phone-shell .bubble {\n  padding: 8px 12px;\n}' },
    { category: 'selectors', key: '.parent > .child', label: '子元素选择器', desc: '仅匹配直接子元素。', scope: '净化器允许', example: '.card > .title {\n  font-weight: 700;\n}' },
    { category: 'selectors', key: 'details[open]', label: '折叠展开状态选择器', desc: '配合原生 <details>/<summary> 定制展开后样式。', scope: '净化器允许', example: 'details[open] > summary {\n  color: var(--aiw-pv-accent);\n}' },
    { category: 'selectors', key: ':hover / :active / :focus', label: '状态伪类', desc: '交互悬停、按下或聚焦时的反馈样式。', scope: '净化器允许', example: '.btn:hover {\n  opacity: 0.9;\n}' }
  ]);

  var REFERENCE_PROPERTIES = Object.freeze([
    { category: 'properties', key: 'color / background / border', label: '基础外观', desc: '设置文字颜色、背景填充与边框样式。', scope: '常用属性', example: '.box {\n  color: var(--aiw-pv-text);\n  background: var(--aiw-pv-surface);\n  border: 1px solid var(--aiw-pv-border);\n}' },
    { category: 'properties', key: 'border-radius / box-shadow', label: '圆角与阴影', desc: '塑造卡片柔和圆角与轻量层级阴影。', scope: '常用属性', example: '.card {\n  border-radius: 14px;\n  box-shadow: 0 2px 10px rgba(0,0,0,0.06);\n}' },
    { category: 'properties', key: 'padding / margin / gap', label: '间距排版', desc: '控制组件内边距、外边距和网格/弹性间隔。', scope: '常用属性', example: '.row {\n  display: flex;\n  gap: 8px;\n  padding: 10px 12px;\n}' },
    { category: 'properties', key: 'display: flex / grid', label: '弹性与网格布局', desc: '构建双栏、标签组或状态项对齐布局。', scope: '常用属性', example: '.grid {\n  display: grid;\n  grid-template-columns: repeat(2, 1fr);\n  gap: 8px;\n}' },
    { category: 'properties', key: 'font-size / font-weight / line-height', label: '字体排版', desc: '调整字号、字重与行高提升移动端可读性。', scope: '常用属性', example: '.title {\n  font-size: 14px;\n  font-weight: 600;\n  line-height: 1.5;\n}' },
    { category: 'properties', key: 'linear-gradient / transition', label: '渐变与过渡', desc: '支持安全线性渐变背景与轻量属性过渡动画。', scope: '常用属性', example: '.bar {\n  background: linear-gradient(90deg, #93c5fd, #c4b5fd);\n  transition: opacity 0.2s ease;\n}' },
    { category: 'properties', key: '@media / @keyframes', label: '响应式与有限动画', desc: '允许媒体查询适配窄屏及有限次关键帧动画。', scope: '受净化器约束', example: '@media (max-width: 480px) {\n  .grid { grid-template-columns: 1fr; }\n}' }
  ]);

  var REFERENCE_SECURITY = Object.freeze([
    { category: 'security', key: '作用域与宿主页隔离', label: '仅作用于隔离 iframe', desc: '全局 CSS 仅注入当前业务隔离组件沙箱，系统记忆档案、宿主悬浮球与聊天输入框不受此 CSS 控制。', scope: '安全边界', example: '/* 无法通过全局 CSS 修改宿主页面导航栏 */' },
    { category: 'security', key: '@import / @font-face / url()', label: '禁止外部资源加载', desc: '外部样式导入、外部字体与未授权远程资源 URL 会被安全净化器拦截。', scope: '禁止', example: '/* 禁止：@import url("https://..."); */' },
    { category: 'security', key: 'expression() / javascript:', label: '禁止危险 CSS 函数', desc: '任何可执行脚本表达或危险协议均会被直接移除。', scope: '禁止', example: '/* 禁止：background: url(javascript:...) */' },
    { category: 'security', key: 'position: fixed / 超大尺寸', label: '限制破坏布局写法', desc: '固定定位、高开销滤镜及超大尺寸会触发净化或降级。', scope: '受限', example: '/* 避免使用 position: fixed 与无限循环动画 */' },
    { category: 'security', key: '三层样式与层叠顺序', label: '多样式共存规则', desc: '顺序：宿主基础主题 → 基础全局 CSS → 已启用样式库（按排序）→ 当前正则专属 CSS → 组件 HTML <style> → 内联 style。', scope: '12-F7 架构', example: '/* 不同组件建议使用唯一根类名，例如 .heart-diary、.phone-chat、.weather-bar */' },
    { category: 'security', key: '全局 vs 专属 CSS', label: '作用域区别', desc: '全局 CSS 与样式库可跨多个组件复用；正则专属 CSS 仅注入该条正则生成的组件，互不污染。', scope: '12-F7 架构', example: '.heart-diary .entry { padding: 8px 12px; }' },
    { category: 'security', key: '@container aiw-regex', label: '响应式容器查询', desc: '系统组件容器已声明 container-name: aiw-regex，同一套正则可自动适配电脑、平板与手机。', scope: '12-F6 响应式', example: '@container aiw-regex (min-width: 600px) {\n  .grid { grid-template-columns: repeat(2, 1fr); }\n}' },
    { category: 'security', key: '32768 字符 / 400 条规则', label: '联合预算上限', desc: '基础全局 CSS、已启用样式库、专属 CSS 与组件 <style> 共用 32768 字符与 400 条规则上限；超限时提示而不静默丢弃。', scope: '预算上限', example: '/* 建议保持精简，优先使用 CSS 变量复用 */' }
  ]);

  // ===== 10.4-A 静态安全提取自定义类名（绝不注入 DOM、绝不运行正则或 JS） =====
  function computeRulesFingerprint(rules) {
    if (!Array.isArray(rules) || rules.length === 0) return 'empty';
    var parts = [];
    for (var i = 0; i < rules.length; i++) {
      var r = rules[i];
      if (!r) continue;
      parts.push(
        String(r.id || i) + ':' +
        (r.enabled ? '1' : '0') + ':' +
        String(r.name || '') + ':' +
        String((r.replacement || '').length) + ':' +
        String(r.updatedAt || '')
      );
    }
    return parts.join('|');
  }

  function extractCustomClassesFromRules(scope, rules) {
    var cleanScope = validateScope(scope);
    var list = Array.isArray(rules) ? rules : [];
    var fp = computeRulesFingerprint(list);
    if (_classCache[cleanScope].fingerprint === fp) {
      return _classCache[cleanScope].entries;
    }

    var map = {};
    var classAttrRe = /\bclass\s*=\s*(?:"([^"]*)"|'([^']*)')/gi;
    var dynamicTokenRe = /\$[0-9&`'<>]|\{\{[^}]*\}\}/;
    var validStaticClassRe = /^[A-Za-z_-][A-Za-z0-9_-]*$/;

    for (var i = 0; i < list.length; i++) {
      var r = list[i];
      if (!r || typeof r !== 'object') continue;
      if (r.scope && String(r.scope).trim() !== cleanScope) continue;
      var tpl = r.replacement != null ? String(r.replacement) : '';
      if (!tpl || tpl.toLowerCase().indexOf('class') < 0) continue;

      classAttrRe.lastIndex = 0;
      var m;
      while ((m = classAttrRe.exec(tpl)) !== null) {
        var rawAttr = m[1] !== undefined ? m[1] : (m[2] !== undefined ? m[2] : '');
        var tokens = rawAttr.split(/\s+/);
        for (var ti = 0; ti < tokens.length; ti++) {
          var tok = tokens[ti].trim();
          if (!tok) continue;
          var isDynamic = dynamicTokenRe.test(tok);
          if (!isDynamic && !validStaticClassRe.test(tok)) continue;

          var mapKey = isDynamic ? ('dyn:' + tok) : ('.' + tok);
          if (!map[mapKey]) {
            map[mapKey] = {
              category: 'custom',
              key: isDynamic ? tok : ('.' + tok),
              copyValue: isDynamic ? '' : ('.' + tok),
              label: isDynamic ? '动态类名（含捕获变量）' : '自定义类名',
              isDynamic: isDynamic,
              sources: [],
              _sourceSeen: {}
            };
          }
          var entry = map[mapKey];
          var srcId = String(r.id || r.name || i);
          if (!entry._sourceSeen[srcId]) {
            entry._sourceSeen[srcId] = true;
            entry.sources.push({
              id: String(r.id || ''),
              name: String(r.name || '未命名规则'),
              enabled: r.enabled !== false
            });
          }
        }
      }
    }

    var entries = Object.keys(map).map(function(k) {
      var e = map[k];
      var srcNames = e.sources.map(function(s) {
        return s.name + (s.enabled ? '' : '（已停用）');
      });
      return {
        category: 'custom',
        key: e.key,
        copyValue: e.copyValue,
        label: e.label,
        isDynamic: e.isDynamic,
        ruleCount: e.sources.length,
        sources: e.sources,
        desc: (e.isDynamic ? '包含捕获变量的动态值，无法静态确定最终类名。来源：' : '来源正则（' + e.sources.length + ' 条）：') + srcNames.join('、'),
        scope: '当前业务正则模板',
        example: e.isDynamic ? '' : (e.key + ' {\n  /* 在此编写样式 */\n}')
      };
    });

    entries.sort(function(a, b) {
      if (a.isDynamic !== b.isDynamic) return a.isDynamic ? 1 : -1;
      return a.key.localeCompare(b.key);
    });

    _classCache[cleanScope] = { fingerprint: fp, entries: entries };
    return entries;
  }

  function invalidateClassCache(scope) {
    if (scope && VALID_SCOPES[scope]) {
      _classCache[scope] = { fingerprint: '', entries: [] };
      return;
    }
    _classCache.zhiyu = { fingerprint: '', entries: [] };
    _classCache.dream = { fingerprint: '', entries: [] };
  }

  function getReferenceEntries(category, scope, rules) {
    if (category === 'components') return REFERENCE_COMPONENT_CLASSES.slice();
    if (category === 'custom') return extractCustomClassesFromRules(scope, rules);
    if (category === 'variables') return REFERENCE_CSS_VARIABLES.slice();
    if (category === 'selectors') return REFERENCE_SELECTORS.slice();
    if (category === 'properties') return REFERENCE_PROPERTIES.slice();
    if (category === 'security') return REFERENCE_SECURITY.slice();
    return REFERENCE_COMPONENT_CLASSES.slice();
  }

  function searchReferenceEntries(entries, query) {
    var list = Array.isArray(entries) ? entries : [];
    var q = String(query || '').trim().toLowerCase();
    if (!q) return list;
    return list.filter(function(item) {
      return [
        item.key,
        item.label,
        item.desc,
        item.scope,
        item.example
      ].some(function(field) {
        return String(field || '').toLowerCase().indexOf(q) >= 0;
      });
    });
  }

  function insertTextAtCursor(textarea, snippet) {
    if (!textarea || typeof snippet !== 'string') return '';
    var val = String(textarea.value || '');
    var start = typeof textarea.selectionStart === 'number' ? textarea.selectionStart : val.length;
    var end = typeof textarea.selectionEnd === 'number' ? textarea.selectionEnd : val.length;
    var next = val.slice(0, start) + snippet + val.slice(end);
    textarea.value = next;
    if (typeof textarea.setSelectionRange === 'function') {
      var pos = start + snippet.length;
      textarea.setSelectionRange(pos, pos);
    }
    return next;
  }

  var api = {
    MODULE_VERSION: MODULE_VERSION,
    MAX_CSS_LEN: MAX_CSS_LEN,
    MAX_CSS_RULES: MAX_CSS_RULES,
    MAX_PRESETS_PER_SCOPE: MAX_PRESETS_PER_SCOPE,
    MAX_PRESET_NAME_LEN: MAX_PRESET_NAME_LEN,
    MAX_PRESET_NOTE_LEN: MAX_PRESET_NOTE_LEN,
    listPresets: listPresets,
    getActivePresetId: getActivePresetId,
    setActivePresetId: setActivePresetId,
    createPreset: createPreset,
    savePreset: savePreset,
    renamePreset: renamePreset,
    deletePreset: deletePreset,
    setPresetEnabled: setPresetEnabled,
    togglePresetEnabled: setPresetEnabled,
    reorderPreset: reorderPreset,
    duplicatePreset: duplicatePreset,
    buildLibraryCssFromEntries: buildLibraryCssFromEntries,
    buildEnabledLibraryCss: buildEnabledLibraryCss,
    getEnabledLibraryCssSync: getEnabledLibraryCssSync,
    computeDraftStatus: computeDraftStatus,
    extractCustomClassesFromRules: extractCustomClassesFromRules,
    invalidateClassCache: invalidateClassCache,
    getReferenceEntries: getReferenceEntries,
    searchReferenceEntries: searchReferenceEntries,
    insertTextAtCursor: insertTextAtCursor,
    REFERENCE_COMPONENT_CLASSES: REFERENCE_COMPONENT_CLASSES,
    REFERENCE_CSS_VARIABLES: REFERENCE_CSS_VARIABLES,
    REFERENCE_SELECTORS: REFERENCE_SELECTORS,
    REFERENCE_PROPERTIES: REFERENCE_PROPERTIES,
    REFERENCE_SECURITY: REFERENCE_SECURITY
  };

  global.AiWorkspaceRegexCssPresets = api;
})(typeof window !== 'undefined' ? window : globalThis);
