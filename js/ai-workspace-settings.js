// ai-workspace-settings.js — 知屿（AI 工作空间）第三阶段：个人设置中心、个性化、预设与提示词中心、外观与常规设置
(function(global) {
  'use strict';

  var ICON_CHOICES = [
    { icon: 'fa-solid fa-wand-magic-sparkles', label: '星芒' },
    { icon: 'fa-solid fa-feather-pointed', label: '羽笔' },
    { icon: 'fa-solid fa-compass', label: '罗盘' },
    { icon: 'fa-solid fa-code', label: '代码' },
    { icon: 'fa-solid fa-book-open', label: '阅读' },
    { icon: 'fa-solid fa-heart', label: '陪伴' },
    { icon: 'fa-solid fa-moon', label: '夜谈' },
    { icon: 'fa-solid fa-robot', label: '助手' }
  ];

  var AVATAR_IMAGE_CHOICES = [
    'img/ava-00.jpg',
    'img/ava-01.jpg',
    'img/ava-02.jpg',
    'img/ava-03.jpg',
    'img/ava-04.jpg'
  ];

  var TONE_OPTIONS = ['温和自然', '专业严谨', '活泼灵动', '简练冷静', '幽默风趣', '细腻陪伴'];
  var STYLE_OPTIONS = ['温和自然', '专业严谨', '细腻陪伴', '活泼灵动', '简练冷静', '创意脑暴'];
  var DETAIL_OPTIONS = ['精简', '适中', '详尽'];

  var APPEARANCE_LABELS = {
    system: '跟随系统',
    light: '浅色模式',
    dark: '深色模式'
  };

  var _ctx = {
    page: null,
    onStateChanged: null,
    viewStack: [],
    editingPresetId: null,
    editorDraft: null,
    profile: null,
    personalization: null,
    appearance: null,
    general: null,
    presets: [],
    customApi: null,
    auxApi: null,
    auxApiPanelOpen: false,
    summaryApiConfig: null,
    summaryApiPanelOpen: false,
    pluginSettings: null,
    pluginCategoryTab: 'all',
    summaryCustomPromptDraft: null,
    effectiveApi: null,
    memorySettings: {
      shortTermContext: true,
      autoSummary: true,
      crossChatMemory: true,
      useMemory: true,
      autoMemory: true,
      referenceHistoryChats: true,
      strategy: 'natural',
      summaryTriggerChars: 3200,
      recentRawMessagesLimit: 20,
      summaryIntervalMessages: 20,
      summaryMergeThreshold: 10,
      summaryModelMode: 'follow_chat',
      customSummaryPrompt: '',
      summaryReadWorldBook: false,
      maxMemoryRecallCount: 5,
      maxSingleMemoryLength: 260
    },
    memories: [],
    memoryTasks: [],
    worldbooks: [],
    activeWorldBookId: '',
    chats: [],
    activeChatId: '',
    recentSelectedChatId: '',
    summarySelectedChatId: '',
    advancedMemoryOpen: false,
    memorySearchQuery: '',
    memoryLifecycleTab: 'active',
    expiredPreview: null,
    expiredArchiveRunning: false,
    expiredArchiveResult: null,
    expiredPreviewEpoch: 0,
    favorites: [],
    favoritesSearchQuery: '',
    favoritesRoleFilter: 'all',
    apiPresets: [],
    selectedApiPresetId: '',
    summaryTimelineExpandedIds: {},
    onNavigateToChatMessage: null,
    zhiyuPromptPresets: [],
    zhiyuPromptPresetsStatus: 'idle',
    zhiyuPromptPresetsError: '',
    zhiyuPromptPresetsEpoch: 0,
    zhiyuSelectedPresetId: '',
    zhiyuPresetDetail: null,
    zhiyuPresetDetailStatus: 'idle',
    zhiyuPresetDetailError: '',
    zhiyuPresetDetailEpoch: 0,
    zhiyuPresetActivating: false,
    zhiyuPresetActivateError: '',
    zhiyuPresetCreateDraft: { name: '', description: '' },
    zhiyuPresetCreating: false,
    zhiyuPresetCreateEpoch: 0,
    zhiyuEditInfoPresetId: '',
    zhiyuEditInfoPreset: null,
    zhiyuEditInfoInitial: { name: '', description: '' },
    zhiyuEditInfoDraft: { name: '', description: '' },
    zhiyuEditInfoStatus: 'idle',
    zhiyuEditInfoError: '',
    zhiyuEditInfoSaving: false,
    zhiyuEditInfoEpoch: 0,
    zhiyuEditorPresetId: '',
    zhiyuEditorInitialMode: 'simple',
    zhiyuEditorModuleId: '',
    zhiyuEditorEntryId: '',
    zhiyuEditorHighlightEntryId: '',
    zhiyuEditorDeletedUndoPayload: null,
    zhiyuEditorEpoch: 0,
    zhiyuEditorCleanup: null
  };

  function S() {
    return global.AiWorkspaceStorage;
  }

  function AI() {
    return global.AiWorkspaceAI;
  }

  function P() {
    return global.AiWorkspacePlugins || null;
  }

  function M() {
    return global.AiWorkspaceMemory;
  }

  function Mgr() {
    return global.AiWorkspaceMemoryManager;
  }

  function ZPE() {
    return global.AiWorkspaceZhiyuPresetEditor || null;
  }

  function runZhiyuEditorCleanup() {
    if (typeof _ctx.zhiyuEditorCleanup === 'function') {
      try { _ctx.zhiyuEditorCleanup(); } catch (_err) {}
    }
    _ctx.zhiyuEditorCleanup = null;
  }

  function escapeHtml(str) {
    return String(str == null ? '' : str).replace(/[&<>"']/g, function(ch) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch];
    });
  }

  function notifyToast(msg) {
    if (typeof global.toast === 'function') {
      global.toast(msg);
    } else if (typeof global.showToast === 'function') {
      global.showToast(msg);
    }
  }

  async function copyTextSafely(text) {
    var content = String(text == null ? '' : text);
    if (!content) {
      notifyToast('当前没有可复制的内容');
      return false;
    }
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(content);
        notifyToast('已复制到剪贴板');
        return true;
      }
    } catch (_) {}

    try {
      var ta = document.createElement('textarea');
      ta.value = content;
      ta.setAttribute('readonly', 'readonly');
      ta.style.position = 'fixed';
      ta.style.left = '-9999px';
      document.body.appendChild(ta);
      ta.select();
      var ok = document.execCommand && document.execCommand('copy');
      ta.remove();
      if (ok) {
        notifyToast('已复制到剪贴板');
        return true;
      }
    } catch (_) {}

    notifyToast('复制失败，请手动长按选择文本复制');
    return false;
  }

  function downloadTextFile(filename, text, mimeType) {
    try {
      var blob = new Blob([String(text == null ? '' : text)], { type: mimeType || 'text/plain;charset=utf-8' });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url;
      a.download = filename;
      a.style.display = 'none';
      document.body.appendChild(a);
      a.click();
      setTimeout(function() {
        a.remove();
        URL.revokeObjectURL(url);
      }, 1500);
      notifyToast('已开始导出文件：' + filename);
      return true;
    } catch (_) {
      notifyToast('当前环境不支持直接下载，请使用复制导出');
      return false;
    }
  }

  function downloadBlobFile(filename, blob, successMsg) {
    try {
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url;
      a.download = filename;
      a.style.display = 'none';
      document.body.appendChild(a);
      a.click();
      setTimeout(function() {
        a.remove();
        URL.revokeObjectURL(url);
      }, 600);
      notifyToast(successMsg || ('已开始导出文件：' + filename));
      return true;
    } catch (_) {
      notifyToast('当前环境不支持直接下载压缩包，请稍后重试');
      return false;
    }
  }

  function formatPresetAvatarHtml(preset, sizeClass) {
    var cls = 'aiw-preset-avatar' + (sizeClass ? ' ' + sizeClass : '');
    if (preset && preset.avatarType === 'image' && preset.avatarValue) {
      return '<span class="' + cls + ' is-image"><img src="' + escapeHtml(preset.avatarValue) + '" alt="预设头像"></span>';
    }
    var iconCls = (preset && preset.avatarValue) || 'fa-solid fa-wand-magic-sparkles';
    return '<span class="' + cls + '"><i class="' + escapeHtml(iconCls) + '"></i></span>';
  }

  function getAccentInfo(accentId) {
    var list = (S() && S().ACCENT_PRESETS) || [];
    return list.find(function(a) { return a.id === accentId; }) || { id: 'pink', label: '粉色', color: '#ec4899' };
  }

  async function refreshAllData() {
    var store = S();
    if (!store) return;
    var results = await Promise.all([
      store.getProfile(),
      store.getPersonalization(),
      store.getAppearance(),
      store.getGeneralSettings(),
      store.listPresets('char'),
      store.getCustomApiConfig(),
      typeof store.getMemorySettings === 'function'
        ? store.getMemorySettings(_ctx.memoryScopeProjectId || '')
        : Promise.resolve({
            shortTermContext: true,
            autoSummary: true,
            crossChatMemory: true,
            useMemory: true,
            autoMemory: true,
            referenceHistoryChats: true,
            strategy: 'natural',
            summaryTriggerChars: 3200,
            recentRawMessagesLimit: 20,
            summaryIntervalMessages: 20,
            summaryMergeThreshold: 10,
            summaryModelMode: 'follow_chat',
            customSummaryPrompt: '',
            summaryReadWorldBook: false,
            maxMemoryRecallCount: 5,
            maxSingleMemoryLength: 260
          }),
      typeof store.listMemories === 'function' ? store.listMemories({ projectId: _ctx.memoryScopeProjectId || '' }) : Promise.resolve([]),
      typeof store.listMemoryTasks === 'function' ? store.listMemoryTasks() : Promise.resolve([]),
      typeof store.listChats === 'function' ? store.listChats() : Promise.resolve([]),
      typeof store.getSummaryApiConfig === 'function'
        ? store.getSummaryApiConfig()
        : Promise.resolve({ baseUrl: '', apiKey: '', model: '', temperature: 0.1, complete: false }),
      typeof store.listWorldBooks === 'function' ? store.listWorldBooks() : Promise.resolve([]),
      typeof store.listFavorites === 'function' ? store.listFavorites() : Promise.resolve([]),
      typeof store.listApiPresets === 'function' ? store.listApiPresets() : Promise.resolve([]),
      (P() && typeof P().loadPluginSettings === 'function')
        ? P().loadPluginSettings()
        : (typeof store.getPluginSettings === 'function'
            ? store.getPluginSettings()
            : Promise.resolve({ globalEnabled: true, plugins: {}, chatOverrides: {}, updatedAt: 0 })),
      typeof store.getAuxApiConfig === 'function'
        ? store.getAuxApiConfig()
        : Promise.resolve({
            enabled: false,
            baseUrl: '',
            apiKey: '',
            model: '',
            fetchedModels: [],
            temperature: 0.3,
            useForTitle: false,
            useForMemory: false,
            updatedAt: 0,
            complete: false
          }),
      typeof store.listPresets === 'function' ? store.listPresets('user') : Promise.resolve([])
    ]);
    _ctx.profile = results[0];
    _ctx.personalization = results[1];
    _ctx.appearance = results[2];
    _ctx.general = results[3];
    _ctx.presets = results[4];
    _ctx.userPresets = results[results.length - 1];
    _ctx.customApi = results[5];
    _ctx.memorySettings = results[6] || _ctx.memorySettings;
    _ctx.summaryCustomPromptDraft = null;
    _ctx.memories = results[7] || [];
    _ctx.memoryTasks = results[8] || [];
    _ctx.chats = results[9] || [];
    _ctx.summaryApiConfig = results[10] || { baseUrl: '', apiKey: '', model: '', temperature: 0.1, complete: false };
    _ctx.pluginSettings = results[14] || { globalEnabled: true, plugins: {}, chatOverrides: {}, updatedAt: 0 };
    _ctx.auxApi = results[15] || {
      enabled: false,
      baseUrl: '',
      apiKey: '',
      model: '',
      fetchedModels: [],
      temperature: 0.3,
      useForTitle: false,
      useForMemory: false,
      updatedAt: 0,
      complete: false
    };
    _ctx.worldbooks = results[11] || [];
    _ctx.favorites = results[12] || [];
    _ctx.apiPresets = results[13] || [];
    if (_ctx.selectedApiPresetId && !_ctx.apiPresets.some(function(p) { return p && p.id === _ctx.selectedApiPresetId; })) {
      _ctx.selectedApiPresetId = '';
    }
    if (AI() && typeof AI().resolveEffectiveApiConfig === 'function') {
      _ctx.effectiveApi = await AI().resolveEffectiveApiConfig();
    }
  }

  function dispatchWorldBookUpdated(detail) {
    try {
      if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function' && typeof CustomEvent === 'function') {
        window.dispatchEvent(new CustomEvent('aiw:worldbook-updated', { detail: detail || {} }));
        maybeRefreshZhiyuInjectionPanel();
      }
    } catch (_) {}
  }

  function maybeRefreshZhiyuInjectionPanel() {
    var topView = _ctx.viewStack && _ctx.viewStack.length ? _ctx.viewStack[_ctx.viewStack.length - 1] : '';
    if (topView === 'injection-panel') {
      var lyr = getLayer();
      if (lyr) renderZhiyuInjectionPanelView(lyr);
    }
  }

  function notifyWorkspaceStateChanged() {
    if (typeof _ctx.onStateChanged === 'function') {
      _ctx.onStateChanged({
        profile: _ctx.profile,
        appearance: _ctx.appearance,
        personalization: _ctx.personalization,
        general: _ctx.general,
        presets: _ctx.presets,
        customApi: _ctx.customApi,
        effectiveApi: _ctx.effectiveApi,
        memorySettings: _ctx.memorySettings,
        memories: _ctx.memories,
        worldbooks: _ctx.worldbooks,
        chats: _ctx.chats,
        favorites: _ctx.favorites
      });
    }
  }

  function getLayer() {
    if (!_ctx.page) return null;
    return _ctx.page.querySelector('#aiw-settings-layer');
  }

  function closeLayer() {
    var layer = getLayer();
    if (!layer) return;
    layer.classList.remove('open');
    setTimeout(function() {
      if (layer && !layer.classList.contains('open')) {
        layer.innerHTML = '';
        layer.hidden = true;
      }
    }, 260);
    _ctx.viewStack = [];
    _ctx.summaryApiPanelOpen = false;
    _ctx.auxApiPanelOpen = false;
    _ctx.summaryTimelineExpandedIds = {};
    _ctx.zhiyuPromptPresetsEpoch = (_ctx.zhiyuPromptPresetsEpoch || 0) + 1;
    _ctx.zhiyuPresetDetailEpoch = (_ctx.zhiyuPresetDetailEpoch || 0) + 1;
    _ctx.zhiyuPresetActivating = false;
    _ctx.zhiyuPresetActivateError = '';
    _ctx.zhiyuPresetCreateDraft = { name: '', description: '' };
    _ctx.zhiyuPresetCreating = false;
    _ctx.zhiyuPresetCreateEpoch = (_ctx.zhiyuPresetCreateEpoch || 0) + 1;
    _ctx.zhiyuEditInfoPresetId = '';
    _ctx.zhiyuEditInfoPreset = null;
    _ctx.zhiyuEditInfoInitial = { name: '', description: '' };
    _ctx.zhiyuEditInfoDraft = { name: '', description: '' };
    _ctx.zhiyuEditInfoStatus = 'idle';
    _ctx.zhiyuEditInfoError = '';
    _ctx.zhiyuEditInfoSaving = false;
    _ctx.zhiyuEditInfoEpoch = (_ctx.zhiyuEditInfoEpoch || 0) + 1;
    runZhiyuEditorCleanup();
    _ctx.zhiyuEditorPresetId = '';
    _ctx.zhiyuEditorInitialMode = 'simple';
    _ctx.zhiyuEditorModuleId = '';
    _ctx.zhiyuEditorEntryId = '';
    _ctx.zhiyuEditorHighlightEntryId = '';
    _ctx.zhiyuEditorDeletedUndoPayload = null;
    _ctx.zhiyuEditorEpoch = (_ctx.zhiyuEditorEpoch || 0) + 1;
    clearExpiredArchivePreviewState();
    notifyWorkspaceStateChanged();
  }

  function closeModalOverlay() {
    var layer = getLayer();
    if (!layer) return;
    var overlay = layer.querySelector('.aiw-st-modal-backdrop');
    if (overlay) overlay.remove();
  }

  function showCustomModal(title, bodyHtml, footerHtml) {
    var layer = getLayer();
    if (!layer) return null;
    closeModalOverlay();

    var wrap = document.createElement('div');
    wrap.className = 'aiw-st-modal-backdrop';
    wrap.innerHTML =
      '<div class="aiw-st-modal" role="dialog" aria-modal="true">' +
        '<div class="aiw-st-modal-head">' +
          '<div class="aiw-st-modal-title">' + escapeHtml(title) + '</div>' +
          '<button type="button" class="aiw-st-modal-close" aria-label="关闭"><i class="fa-solid fa-xmark"></i></button>' +
        '</div>' +
        '<div class="aiw-st-modal-body">' + bodyHtml + '</div>' +
        (footerHtml ? '<div class="aiw-st-modal-foot">' + footerHtml + '</div>' : '') +
      '</div>';

    layer.appendChild(wrap);
    requestAnimationFrame(function() { wrap.classList.add('open'); });

    wrap.addEventListener('click', function(e) {
      if (e.target === wrap) closeModalOverlay();
    });
    var closeBtn = wrap.querySelector('.aiw-st-modal-close');
    if (closeBtn) closeBtn.addEventListener('click', closeModalOverlay);
    return wrap;
  }

  function showConfirmModal(title, message, confirmLabel, danger, onConfirm) {
    var modal = showCustomModal(
      title,
      '<p class="aiw-st-modal-msg">' + escapeHtml(message) + '</p>',
      '<button type="button" class="aiw-st-btn-secondary" id="aiw-confirm-cancel">取消</button>' +
      '<button type="button" class="' + (danger ? 'aiw-st-btn-danger' : 'aiw-st-btn-primary') + '" id="aiw-confirm-ok">' + escapeHtml(confirmLabel || '确认') + '</button>'
    );
    if (!modal) return;
    modal.querySelector('#aiw-confirm-cancel').addEventListener('click', closeModalOverlay);
    modal.querySelector('#aiw-confirm-ok').addEventListener('click', async function() {
      closeModalOverlay();
      if (typeof onConfirm === 'function') await onConfirm();
    });
  }

  // ===== 视图 1：个人设置中心（参考 ChatGPT 手机端截图 4 样式，去除 Plus/会员/订阅） =====
  function getPluginHomeSummary() {
    var pApi = P();
    if (!pApi) return '框架未加载';
    var cfg = _ctx.pluginSettings || { globalEnabled: true, plugins: {}, chatOverrides: {} };
    var all = pApi.listPlugins('all');
    var enabledCount = all.filter(function(plg) {
      return pApi.resolvePluginEffectiveState(plg.id, cfg, _ctx.activeChatId).effectiveEnabled;
    }).length;
    if (cfg.globalEnabled === false) return '全局已停用';
    return '已启用 ' + enabledCount + ' / ' + all.length;
  }

  function renderPluginsHtml() {
    var pApi = P();
    var cfg = _ctx.pluginSettings || { globalEnabled: true, plugins: {}, chatOverrides: {} };
    var catTab = _ctx.pluginCategoryTab || 'all';
    var activeChatId = String(_ctx.activeChatId || '').trim();
    var activeChat = activeChatId && Array.isArray(_ctx.chats)
      ? _ctx.chats.find(function(c) { return c && c.id === activeChatId; })
      : null;

    var globalOn = cfg.globalEnabled !== false;
    var chatOv = (activeChatId && cfg.chatOverrides && cfg.chatOverrides[activeChatId])
      ? cfg.chatOverrides[activeChatId]
      : null;
    var chatMasterState = (chatOv && typeof chatOv.enabled === 'boolean')
      ? (chatOv.enabled ? 'on' : 'off')
      : 'inherit';

    var allPlugins = pApi ? pApi.listPlugins('all') : [];
    var builtinCount = allPlugins.filter(function(p) { return p.category === 'builtin'; }).length;
    var customCount = allPlugins.filter(function(p) { return p.category === 'custom'; }).length;
    var mcpCount = allPlugins.filter(function(p) { return p.category === 'mcp'; }).length;
    var shownPlugins = allPlugins.filter(function(p) {
      if (catTab === 'builtin') return p.category === 'builtin';
      if (catTab === 'custom') return p.category === 'custom';
      if (catTab === 'mcp') return p.category === 'mcp';
      return true;
    });

    var cardsHtml = shownPlugins.length
      ? shownPlugins.map(function(plg) {
          var eff = pApi.resolvePluginEffectiveState(plg.id, cfg, activeChatId);
          var isMcp = plg.category === 'mcp';
          var isCustom = plg.category === 'custom';
          var isZip = !!plg.isZipPlugin;
          var permBadge = plg.permissions && plg.permissions.readOnly
            ? '<span class="aiw-plg-badge is-ro">只读</span>'
            : '<span class="aiw-plg-badge is-warn">需用户确认</span>';
          var catBadge = isMcp
            ? '<span class="aiw-plg-badge is-mcp">MCP 插件</span>'
            : (isCustom
                ? (isZip
                    ? '<span class="aiw-plg-badge is-custom" style="background:#7c3aed; color:#fff;">ZIP 应用插件</span>'
                    : '<span class="aiw-plg-badge is-custom" style="background:#8b5cf6; color:#fff;">自定义插件</span>')
                : '<span class="aiw-plg-badge is-builtin">内置插件</span>');
          var statusText = eff.effectiveEnabled ? '已生效' : '未启用';
          if (!eff.effectiveEnabled) {
            if (eff.reason === 'disabled_by_chat_master') statusText = '本聊天已禁用';
            else if (eff.reason === 'disabled_by_global_master') statusText = '全局已关闭';
            else if (eff.reason === 'disabled_by_chat_plugin') statusText = '本聊天已停用';
          }

          var srvId = (plg.mcpMeta && plg.mcpMeta.serverId) || '';
          var srvRecord = (srvId && Array.isArray(cfg.mcpServers))
            ? cfg.mcpServers.find(function(s) { return s.id === srvId; })
            : null;
          var toolsHtml = (plg.tools || []).map(function(t) {
            var pNames = t.parameters && t.parameters.properties ? Object.keys(t.parameters.properties) : [];
            var toolDisabled = !!(srvRecord && srvRecord.disabledTools && srvRecord.disabledTools[t.name]);
            var toolNeedsConfirm = !!(t.permissions && t.permissions.requiresConfirmation);
            var toolBadge = srvId
              ? (toolNeedsConfirm
                  ? '<span class="aiw-plg-badge is-warn">需确认</span>'
                  : '<span class="aiw-plg-badge is-ro">只读</span>')
              : '';
            var toolActions = srvId
              ? ('<div class="aiw-mcp-tool-actions">' +
                  toolBadge +
                  '<button type="button" class="aiw-st-btn-secondary aiw-st-btn-sm" data-mcp-tool-run="' + escapeHtml(srvId) + '::' + escapeHtml(t.name) + '">测试</button>' +
                  '<label class="aiw-switch aiw-switch-sm" title="单独启停该工具">' +
                    '<input type="checkbox" data-mcp-tool-toggle="' + escapeHtml(srvId) + '::' + escapeHtml(t.name) + '"' + (!toolDisabled ? ' checked' : '') + '>' +
                    '<span class="aiw-switch-track"></span>' +
                  '</label>' +
                '</div>')
              : ('<code class="aiw-plg-tool-id">' + escapeHtml(t.fullName) + '</code>');
            return (
              '<div class="aiw-plg-tool-item' + (toolDisabled ? ' is-disabled' : '') + '">' +
                '<div class="aiw-plg-tool-head">' +
                  '<span class="aiw-plg-tool-name">' + escapeHtml(t.title || t.name) + (srvId ? (' <code class="aiw-plg-tool-id">' + escapeHtml(t.name) + '</code>') : '') + '</span>' +
                  toolActions +
                '</div>' +
                '<div class="aiw-plg-tool-desc">' + escapeHtml(t.description || '无描述') + (pNames.length ? (' · 参数：' + escapeHtml(pNames.join(', '))) : '') + '</div>' +
              '</div>'
            );
          }).join('');

          var chatPluginVal = eff.chatPluginOverride === true ? 'on' : (eff.chatPluginOverride === false ? 'off' : 'inherit');
          var chatOverrideHtml = activeChatId
            ? (
              '<div class="aiw-plg-chat-ov">' +
                '<span>本聊天独立覆盖：</span>' +
                '<select class="aiw-api-select aiw-plg-ov-select" data-plg-chat-ov="' + escapeHtml(plg.id) + '">' +
                  '<option value="inherit"' + (chatPluginVal === 'inherit' ? ' selected' : '') + '>跟随全局</option>' +
                  '<option value="on"' + (chatPluginVal === 'on' ? ' selected' : '') + '>本聊天启用</option>' +
                  '<option value="off"' + (chatPluginVal === 'off' ? ' selected' : '') + '>本聊天停用</option>' +
                '</select>' +
              '</div>'
            )
            : '';

          return (
            '<div class="aiw-st-card aiw-st-pad aiw-plg-card">' +
              '<div class="aiw-plg-card-top">' +
                '<div class="aiw-plg-title-wrap">' +
                  '<div class="aiw-plg-name-row">' +
                    '<strong class="aiw-plg-name">' + escapeHtml(plg.name) + '</strong>' +
                    catBadge +
                    permBadge +
                  '</div>' +
                  '<div class="aiw-plg-meta">v' + escapeHtml(plg.version || '1.0.0') + ' · ' + escapeHtml(plg.author || '知屿') + ' · ' + escapeHtml(statusText) + (isZip && plg.entryPath ? (' · 入口：' + escapeHtml(plg.entryPath)) : '') + (isMcp ? (srvId ? (plg.mcpMeta.connected ? (' · 已同步 ' + (plg.tools ? plg.tools.length : 0) + ' 个工具') : (plg.mcpMeta.lastError ? ' · 连接失败' : ' · 待测试连接')) : ' · 尚未添加 MCP 服务器') : '') + '</div>' +
                '</div>' +
                '<label class="aiw-switch" title="全局启用/停用该插件">' +
                  '<input type="checkbox" data-plg-toggle="' + escapeHtml(plg.id) + '"' + (eff.globalPluginEnabled ? ' checked' : '') + '>' +
                  '<span class="aiw-switch-track"></span>' +
                '</label>' +
              '</div>' +
              '<div class="aiw-plg-desc">' + escapeHtml(plg.description || '') + '</div>' +
              (toolsHtml ? ('<div class="aiw-plg-tools">' + toolsHtml + '</div>') : '') +
              '<div class="aiw-plg-foot">' +
                chatOverrideHtml +
                '<div style="display:flex; gap:6px; margin-left:auto; flex-wrap:wrap;">' +
                  (srvId
                    ? ('<button type="button" class="aiw-st-btn-secondary aiw-st-btn-sm" data-mcp-sync="' + escapeHtml(srvId) + '"><i class="fa-solid fa-plug"></i> 测试连接</button>' +
                       '<button type="button" class="aiw-st-btn-secondary aiw-st-btn-sm" data-mcp-edit="' + escapeHtml(srvId) + '"><i class="fa-regular fa-pen-to-square"></i> 编辑</button>' +
                       '<button type="button" class="aiw-st-btn-secondary aiw-st-btn-sm is-danger" data-mcp-delete="' + escapeHtml(srvId) + '"><i class="fa-regular fa-trash-can"></i> 删除</button>')
                    : (isCustom
                        ? (isZip
                            ? ('<button type="button" class="aiw-st-btn-primary aiw-st-btn-sm" data-zip-run="' + escapeHtml(plg.id) + '"><i class="fa-solid fa-play"></i> 打开运行</button>' +
                               (plg.tools && plg.tools.length ? ('<button type="button" class="aiw-st-btn-secondary aiw-st-btn-sm" data-zip-tool-test="' + escapeHtml(plg.id) + '"><i class="fa-solid fa-terminal"></i> 测试工具</button>') : '') +
                               '<button type="button" class="aiw-st-btn-secondary aiw-st-btn-sm is-danger" data-custom-delete="' + escapeHtml(plg.id) + '" data-is-zip="1"><i class="fa-regular fa-trash-can"></i> 卸载</button>')
                            : ('<button type="button" class="aiw-st-btn-secondary aiw-st-btn-sm" data-custom-edit="' + escapeHtml(plg.id) + '"><i class="fa-regular fa-pen-to-square"></i> 编辑</button>' +
                               '<button type="button" class="aiw-st-btn-secondary aiw-st-btn-sm" data-custom-export="' + escapeHtml(plg.id) + '"><i class="fa-solid fa-download"></i> 导出</button>' +
                               '<button type="button" class="aiw-st-btn-secondary aiw-st-btn-sm" data-custom-share="' + escapeHtml(plg.id) + '"><i class="fa-solid fa-copy"></i> 复制配置</button>' +
                               '<button type="button" class="aiw-st-btn-secondary aiw-st-btn-sm is-danger" data-custom-delete="' + escapeHtml(plg.id) + '"><i class="fa-regular fa-trash-can"></i> 删除</button>'))
                        : ('<button type="button" class="aiw-st-btn-secondary aiw-st-btn-sm" data-plg-test="' + escapeHtml(plg.id) + '">' +
                             '<i class="fa-solid fa-play"></i> 手动测试' +
                           '</button>' +
                           '<button type="button" class="aiw-st-btn-secondary aiw-st-btn-sm" data-plg-config="' + escapeHtml(plg.id) + '">' +
                             '<i class="fa-solid fa-sliders"></i> 配置与详情' +
                           '</button>'))) +
                '</div>' +
              '</div>' +
            '</div>'
          );
        }).join('')
      : '<div class="aiw-mem-empty"><div class="aiw-mem-empty-title">该分类暂无已注册插件</div></div>';

    var chatSwitchHtml = activeChatId
      ? (
        '<div class="aiw-st-row aiw-st-row-static">' +
          '<div class="aiw-st-row-col">' +
            '<div class="aiw-st-row-label">当前聊天插件开关 · ' + escapeHtml((activeChat && activeChat.title) || '当前对话') + '</div>' +
            '<div class="aiw-st-row-desc">优先级高于全局开关；选择「跟随全局」时继承上方全局设置</div>' +
          '</div>' +
          '<select class="aiw-api-select" id="aiw-plg-chat-master" style="width:auto; min-width:112px;">' +
            '<option value="inherit"' + (chatMasterState === 'inherit' ? ' selected' : '') + '>跟随全局</option>' +
            '<option value="on"' + (chatMasterState === 'on' ? ' selected' : '') + '>本聊天开启</option>' +
            '<option value="off"' + (chatMasterState === 'off' ? ' selected' : '') + '>本聊天禁用</option>' +
          '</select>' +
        '</div>'
      )
      : (
        '<div class="aiw-st-row aiw-st-row-static">' +
          '<div class="aiw-st-row-col">' +
            '<div class="aiw-st-row-label">单聊天插件开关</div>' +
            '<div class="aiw-st-row-desc">从具体对话内进入插件页面时，可为该对话单独开启或禁用插件（单聊天配置优先于全局配置）</div>' +
          '</div>' +
        '</div>'
      );

    return (
      '<div class="aiw-st-topbar">' +
        '<button type="button" class="aiw-circle-btn" id="aiw-st-sub-back" data-st-back aria-label="返回"><i class="fa-solid fa-angle-left"></i></button>' +
        '<div class="aiw-st-topbar-title">插件管理</div>' +
        '<div class="aiw-st-topbar-spacer"></div>' +
      '</div>' +
      '<div class="aiw-st-scroll">' +
        '<div class="aiw-st-group-title">总开关与优先级（单聊天 &gt; 全局）</div>' +
        '<div class="aiw-st-card">' +
          '<div class="aiw-st-row aiw-st-row-static">' +
            '<div class="aiw-st-row-col">' +
              '<div class="aiw-st-row-label">全局插件总开关</div>' +
              '<div class="aiw-st-row-desc">关闭后默认停用所有内置与 MCP 插件（除非单聊天显式开启）</div>' +
            '</div>' +
            '<label class="aiw-switch">' +
              '<input type="checkbox" id="aiw-plg-global-master"' + (globalOn ? ' checked' : '') + '>' +
              '<span class="aiw-switch-track"></span>' +
            '</label>' +
          '</div>' +
          chatSwitchHtml +
        '</div>' +

        '<div class="aiw-plg-tabs-bar">' +
          '<div class="aiw-plg-tabs" role="tablist" aria-label="插件分类">' +
            '<button type="button" class="aiw-plg-tab' + (catTab === 'all' ? ' is-active' : '') + '" data-plg-tab="all">全部 (' + allPlugins.length + ')</button>' +
            '<button type="button" class="aiw-plg-tab' + (catTab === 'builtin' ? ' is-active' : '') + '" data-plg-tab="builtin">内置插件 (' + builtinCount + ')</button>' +
            '<button type="button" class="aiw-plg-tab' + (catTab === 'custom' ? ' is-active' : '') + '" data-plg-tab="custom">自定义插件 (' + customCount + ')</button>' +
            '<button type="button" class="aiw-plg-tab' + (catTab === 'mcp' ? ' is-active' : '') + '" data-plg-tab="mcp">MCP 插件 (' + mcpCount + ')</button>' +
          '</div>' +
          '<div style="display:flex; gap:6px; flex-wrap:wrap;">' +
            '<button type="button" class="aiw-st-btn-secondary aiw-st-btn-sm" id="aiw-plg-template-lib"><i class="fa-solid fa-book-bookmark"></i> 模板库</button>' +
            '<button type="button" class="aiw-st-btn-secondary aiw-st-btn-sm" id="aiw-plg-import-cp"><i class="fa-solid fa-upload"></i> 导入</button>' +
            '<button type="button" class="aiw-st-btn-primary aiw-st-btn-sm" id="aiw-plg-add-custom"><i class="fa-solid fa-plus"></i> 自定义</button>' +
            '<button type="button" class="aiw-st-btn-primary aiw-st-btn-sm" id="aiw-plg-add-mcp"><i class="fa-solid fa-plus"></i> 添加 MCP</button>' +
          '</div>' +
        '</div>' +

        '<div class="aiw-plg-list">' + cardsHtml + '</div>' +
        '<div class="aiw-st-footnote">安全说明：当前已接入「时间感知」「随机骰子」「计算器」三个只读内置插件，支持独立启停与手动测试；已支持在聊天中由 AI 自动调用已启用的内置插件与远程 MCP Streamable HTTP 工具（暂不支持本地 stdio）。涉及外部操作或数据修改的 MCP 工具，执行前必须经过用户确认。</div>' +
      '</div>'
    );
  }

  function openPluginTestModal(pluginId) {
    var pApi = P();
    if (!pApi) return;
    var plg = pApi.getPlugin(pluginId);
    if (!plg) return;
    var cfg = _ctx.pluginSettings || { globalEnabled: true, plugins: {}, chatOverrides: {} };
    var eff = pApi.resolvePluginEffectiveState(plg.id, cfg, _ctx.activeChatId);
    var firstTool = (plg.tools && plg.tools[0]) || null;
    if (!firstTool) {
      notifyToast('该插件暂无可测试的工具');
      return;
    }

    var inputsHtml = '';
    if (plg.id === 'builtin_time_utils') {
      inputsHtml = '<div style="font-size:12px; color:#64748b;">点击下方「执行测试」将调用 <code>' + escapeHtml(firstTool.fullName) + '</code> 读取当前日期、星期、时间与用户时区。</div>';
    } else if (plg.id === 'builtin_dice_roller') {
      inputsHtml =
        '<div style="display:flex; gap:6px; flex-wrap:wrap; margin-bottom:8px;">' +
          '<button type="button" class="aiw-st-btn-secondary aiw-st-btn-sm" data-dice-preset="6,1">D6</button>' +
          '<button type="button" class="aiw-st-btn-secondary aiw-st-btn-sm" data-dice-preset="20,1">D20</button>' +
          '<button type="button" class="aiw-st-btn-secondary aiw-st-btn-sm" data-dice-preset="6,2">2D6</button>' +
          '<button type="button" class="aiw-st-btn-secondary aiw-st-btn-sm" data-dice-preset="100,1">D100</button>' +
        '</div>' +
        '<div style="display:grid; grid-template-columns:1fr 1fr; gap:10px;">' +
          '<div>' +
            '<label class="aiw-field-label" for="aiw-plg-test-sides">骰子面数（2~10000）</label>' +
            '<input type="number" inputmode="numeric" class="aiw-field-input" id="aiw-plg-test-sides" value="6" min="2" max="10000">' +
          '</div>' +
          '<div>' +
            '<label class="aiw-field-label" for="aiw-plg-test-count">投掷次数（1~100）</label>' +
            '<input type="number" inputmode="numeric" class="aiw-field-input" id="aiw-plg-test-count" value="1" min="1" max="100">' +
          '</div>' +
        '</div>';
    } else if (plg.id === 'builtin_calculator') {
      inputsHtml =
        '<div>' +
          '<label class="aiw-field-label" for="aiw-plg-test-expr">数学表达式（支持 + - * /、括号与小数）</label>' +
          '<input type="text" class="aiw-field-input" id="aiw-plg-test-expr" placeholder="例如：(12.5 + 7.5) * 3 / 4" value="(12.5 + 7.5) * 3 / 4">' +
        '</div>';
    } else if (plg.id === 'builtin_rp_random_event') {
      inputsHtml =
        '<div style="display:grid; grid-template-columns:1fr 1fr; gap:10px;">' +
          '<div>' +
            '<label class="aiw-field-label" for="aiw-plg-test-scene">场景提示（可选）</label>' +
            '<input type="text" class="aiw-field-input" id="aiw-plg-test-scene" placeholder="例如：雨夜咖啡馆">' +
          '</div>' +
          '<div>' +
            '<label class="aiw-field-label" for="aiw-plg-test-tone">氛围（可选）</label>' +
            '<input type="text" class="aiw-field-input" id="aiw-plg-test-tone" placeholder="例如：温馨 / 悬疑">' +
          '</div>' +
        '</div>';
    } else if (plg.id === 'builtin_rp_story_state') {
      inputsHtml =
        '<div>' +
          '<label class="aiw-field-label" for="aiw-plg-test-focus">关注重点（可选）</label>' +
          '<input type="text" class="aiw-field-input" id="aiw-plg-test-focus" placeholder="留空整理全部：人物关系、地点、事件、未解决事项">' +
        '</div>';
    } else {
      inputsHtml = '<div style="font-size:12px; color:#64748b;">点击下方「执行测试」将通过统一调用接口测试 <code>' + escapeHtml(firstTool.fullName) + '</code>。</div>';
    }

    var stateBanner = eff.effectiveEnabled
      ? '<span class="aiw-plg-badge is-ro">当前状态：已启用</span>'
      : '<span class="aiw-plg-badge is-warn">当前状态：已禁用（执行将被拦截）</span>';

    var bodyHtml =
      '<div class="aiw-import-box" style="display:flex; flex-direction:column; gap:10px;">' +
        '<div style="display:flex; align-items:center; justify-content:space-between; gap:8px;">' +
          '<span style="font-size:12px; color:#64748b;">工具：<code>' + escapeHtml(firstTool.fullName) + '</code></span>' +
          stateBanner +
        '</div>' +
        inputsHtml +
        '<pre id="aiw-plg-test-output" style="margin:0; padding:10px; border-radius:10px; background:rgba(15,23,42,0.04); font-size:12px; line-height:1.5; white-space:pre-wrap; word-break:break-word; display:none;"></pre>' +
      '</div>';

    var footerHtml =
      '<button type="button" class="aiw-st-btn-secondary" id="aiw-plg-test-close">关闭</button>' +
      '<button type="button" class="aiw-st-btn-primary" id="aiw-plg-test-run">执行测试</button>';

    var modal = showCustomModal('手动测试 · ' + plg.name, bodyHtml, footerHtml);
    if (!modal) return;

    modal.querySelectorAll('[data-dice-preset]').forEach(function(pBtn) {
      pBtn.addEventListener('click', function() {
        var parts = String(pBtn.getAttribute('data-dice-preset') || '').split(',');
        var sEl = modal.querySelector('#aiw-plg-test-sides');
        var cEl = modal.querySelector('#aiw-plg-test-count');
        if (sEl && parts[0]) sEl.value = parts[0];
        if (cEl && parts[1]) cEl.value = parts[1];
      });
    });

    var closeBtn = modal.querySelector('#aiw-plg-test-close');
    var runBtn = modal.querySelector('#aiw-plg-test-run');
    var outEl = modal.querySelector('#aiw-plg-test-output');
    if (closeBtn) closeBtn.addEventListener('click', closeModalOverlay);

    if (runBtn) {
      runBtn.addEventListener('click', async function() {
        var params = {};
        if (plg.id === 'builtin_dice_roller') {
          var sEl = modal.querySelector('#aiw-plg-test-sides');
          var cEl = modal.querySelector('#aiw-plg-test-count');
          params = {
            sides: sEl ? Number(sEl.value) : 6,
            count: cEl ? Number(cEl.value) : 1
          };
        } else if (plg.id === 'builtin_calculator') {
          var eEl = modal.querySelector('#aiw-plg-test-expr');
          params = { expression: eEl ? String(eEl.value || '') : '' };
        } else if (plg.id === 'builtin_rp_random_event') {
          var scEl = modal.querySelector('#aiw-plg-test-scene');
          var tnEl = modal.querySelector('#aiw-plg-test-tone');
          params = {
            sceneHint: scEl ? String(scEl.value || '') : '',
            tone: tnEl ? String(tnEl.value || '') : ''
          };
        } else if (plg.id === 'builtin_rp_story_state') {
          var fcEl = modal.querySelector('#aiw-plg-test-focus');
          params = { focus: fcEl ? String(fcEl.value || '') : '' };
        }
        var res = await pApi.invokeTool(firstTool.fullName, params, {
          chatId: _ctx.activeChatId,
          settings: _ctx.pluginSettings
        });
        if (outEl) {
          outEl.style.display = 'block';
          if (res && res.ok) {
            outEl.style.background = 'rgba(5, 150, 105, 0.08)';
            outEl.style.color = '#065f46';
            outEl.textContent = '执行成功：\n' + JSON.stringify(res.data, null, 2);
          } else {
            outEl.style.background = '#fef2f2';
            outEl.style.color = '#b91c1c';
            outEl.textContent = '执行失败：' + ((res && res.error) || '未知错误');
          }
        }
      });
    }
  }

  function openPluginConfigModal(pluginId) {
    var pApi = P();
    if (!pApi) return;
    var plg = pApi.getPlugin(pluginId);
    if (!plg) return;
    var cfg = _ctx.pluginSettings || { globalEnabled: true, plugins: {}, chatOverrides: {} };
    var eff = pApi.resolvePluginEffectiveState(plg.id, cfg, _ctx.activeChatId);
    var schema = Array.isArray(plg.configSchema) ? plg.configSchema : [];

    var fieldsHtml = schema.length
      ? schema.map(function(f) {
          var val = (eff.config && eff.config[f.key] !== undefined) ? String(eff.config[f.key]) : '';
          return (
            '<div style="margin-top:10px;">' +
              '<label class="aiw-field-label" for="aiw-plg-cfg-' + escapeHtml(f.key) + '">' + escapeHtml(f.label || f.key) + '</label>' +
              '<input type="text" class="aiw-field-input" id="aiw-plg-cfg-' + escapeHtml(f.key) + '" data-plg-cfg-key="' + escapeHtml(f.key) + '" placeholder="' + escapeHtml(f.placeholder || '') + '" value="' + escapeHtml(val) + '">' +
            '</div>'
          );
        }).join('')
      : '<div style="font-size:12px; color:#777; margin-top:8px;">该插件暂无可编辑配置项。</div>';

    var permsText = plg.permissions && plg.permissions.readOnly ? '只读安全权限' : '包含敏感/写入权限（默认拦截，需用户确认）';
    var bodyHtml =
      '<div class="aiw-import-box">' +
        '<div style="font-size:12px; color:#666; line-height:1.5;">' +
          '<div><strong>分类：</strong>' + escapeHtml(plg.categoryLabel) + '</div>' +
          '<div><strong>权限：</strong>' + escapeHtml(permsText) + '</div>' +
          '<div><strong>插件 ID：</strong><code>' + escapeHtml(plg.id) + '</code></div>' +
        '</div>' +
        fieldsHtml +
      '</div>';

    var footerHtml =
      '<button type="button" class="aiw-st-btn-secondary" id="aiw-plg-cfg-cancel">关闭</button>' +
      (schema.length ? '<button type="button" class="aiw-st-btn-primary" id="aiw-plg-cfg-save">保存配置</button>' : '');

    var modal = showCustomModal('配置 · ' + plg.name, bodyHtml, footerHtml);
    if (!modal) return;
    var cancelBtn = modal.querySelector('#aiw-plg-cfg-cancel');
    var saveBtn = modal.querySelector('#aiw-plg-cfg-save');
    if (cancelBtn) cancelBtn.addEventListener('click', closeModalOverlay);
    if (saveBtn) {
      saveBtn.addEventListener('click', async function() {
        var patch = {};
        modal.querySelectorAll('[data-plg-cfg-key]').forEach(function(inp) {
          var k = inp.getAttribute('data-plg-cfg-key');
          if (k) patch[k] = String(inp.value || '').trim();
        });
        try {
          _ctx.pluginSettings = await pApi.updatePluginConfig(plg.id, patch);
          closeModalOverlay();
          renderCurrentView();
          notifyToast('插件配置已保存');
        } catch (err) {
          notifyToast((err && err.message) || '保存插件配置失败');
        }
      });
    }
  }

  function bindPluginsEvents(layer) {
    var pApi = P();
    var globalMaster = layer.querySelector('#aiw-plg-global-master');
    if (globalMaster && pApi) {
      globalMaster.addEventListener('change', async function() {
        _ctx.pluginSettings = await pApi.setGlobalMasterEnabled(globalMaster.checked);
        renderCurrentView();
        notifyToast(globalMaster.checked ? '已开启全局插件总开关' : '已关闭全局插件总开关');
      });
    }

    var chatMaster = layer.querySelector('#aiw-plg-chat-master');
    if (chatMaster && pApi && _ctx.activeChatId) {
      chatMaster.addEventListener('change', async function() {
        var val = chatMaster.value;
        var mapped = val === 'on' ? true : (val === 'off' ? false : null);
        _ctx.pluginSettings = await pApi.setChatMasterOverride(_ctx.activeChatId, mapped);
        renderCurrentView();
        notifyToast(mapped === null ? '当前聊天已切换为「跟随全局」' : (mapped ? '当前聊天已开启插件' : '当前聊天已禁用插件'));
      });
    }

    layer.querySelectorAll('[data-plg-tab]').forEach(function(btn) {
      btn.addEventListener('click', function() {
        _ctx.pluginCategoryTab = btn.getAttribute('data-plg-tab') || 'all';
        renderCurrentView();
      });
    });

    layer.querySelectorAll('[data-plg-toggle]').forEach(function(chk) {
      chk.addEventListener('change', async function() {
        if (!pApi) return;
        var pid = chk.getAttribute('data-plg-toggle');
        _ctx.pluginSettings = await pApi.setPluginEnabled(pid, chk.checked, { scope: 'global' });
        renderCurrentView();
        notifyToast(chk.checked ? '插件已启用' : '插件已停用');
      });
    });

    layer.querySelectorAll('[data-plg-chat-ov]').forEach(function(sel) {
      sel.addEventListener('change', async function() {
        if (!pApi || !_ctx.activeChatId) return;
        var pid = sel.getAttribute('data-plg-chat-ov');
        var v = sel.value;
        var mapped = v === 'on' ? true : (v === 'off' ? false : null);
        _ctx.pluginSettings = await pApi.setPluginEnabled(pid, mapped, { scope: 'chat', chatId: _ctx.activeChatId });
        renderCurrentView();
        notifyToast('已更新当前聊天的插件覆盖设置');
      });
    });

    layer.querySelectorAll('[data-plg-test]').forEach(function(btn) {
      btn.addEventListener('click', function() {
        openPluginTestModal(btn.getAttribute('data-plg-test'));
      });
    });

    layer.querySelectorAll('[data-plg-config]').forEach(function(btn) {
      btn.addEventListener('click', function() {
        openPluginConfigModal(btn.getAttribute('data-plg-config'));
      });
    });

    var addMcpBtn = layer.querySelector('#aiw-plg-add-mcp');
    if (addMcpBtn) {
      addMcpBtn.addEventListener('click', function() {
        openMcpServerModal('');
      });
    }

    layer.querySelectorAll('[data-mcp-edit]').forEach(function(btn) {
      btn.addEventListener('click', function() {
        openMcpServerModal(btn.getAttribute('data-mcp-edit'));
      });
    });

    layer.querySelectorAll('[data-mcp-sync]').forEach(function(btn) {
      btn.addEventListener('click', async function() {
        if (!pApi || typeof pApi.testAndSyncMcpServer !== 'function') return;
        var sid = btn.getAttribute('data-mcp-sync');
        btn.disabled = true;
        btn.textContent = '连接中...';
        var res = await pApi.testAndSyncMcpServer(sid);
        _ctx.pluginSettings = res.settings || (await pApi.loadPluginSettings());
        renderCurrentView();
        if (res.ok) {
          notifyToast('连接成功，已同步 ' + (res.tools ? res.tools.length : 0) + ' 个 MCP 工具');
        } else {
          notifyToast(res.error || 'MCP 连接失败');
        }
      });
    });

    layer.querySelectorAll('[data-mcp-delete]').forEach(function(btn) {
      btn.addEventListener('click', async function() {
        if (!pApi || typeof pApi.deleteMcpServer !== 'function') return;
        var sid = btn.getAttribute('data-mcp-delete');
        _ctx.pluginSettings = await pApi.deleteMcpServer(sid);
        renderCurrentView();
        notifyToast('已删除 MCP 服务器');
      });
    });

    layer.querySelectorAll('[data-mcp-tool-toggle]').forEach(function(chk) {
      chk.addEventListener('change', async function() {
        if (!pApi || typeof pApi.setMcpToolEnabled !== 'function') return;
        var parts = String(chk.getAttribute('data-mcp-tool-toggle') || '').split('::');
        if (parts.length < 2) return;
        _ctx.pluginSettings = await pApi.setMcpToolEnabled(parts[0], parts.slice(1).join('::'), chk.checked);
        renderCurrentView();
        notifyToast(chk.checked ? '已启用该 MCP 工具' : '已停用该 MCP 工具');
      });
    });

    layer.querySelectorAll('[data-mcp-tool-run]').forEach(function(btn) {
      btn.addEventListener('click', function() {
        var parts = String(btn.getAttribute('data-mcp-tool-run') || '').split('::');
        if (parts.length < 2) return;
        openMcpToolTestModal(parts[0], parts.slice(1).join('::'));
      });
    });

    var templateLibBtn = layer.querySelector('#aiw-plg-template-lib');
    if (templateLibBtn) {
      templateLibBtn.addEventListener('click', function() {
        openPluginTemplateLibraryModal();
      });
    }

    var addCustomBtn = layer.querySelector('#aiw-plg-add-custom');
    if (addCustomBtn) {
      addCustomBtn.addEventListener('click', function() {
        openCustomPluginModal('');
      });
    }

    var importCpBtn = layer.querySelector('#aiw-plg-import-cp');
    if (importCpBtn) {
      importCpBtn.addEventListener('click', function() {
        openImportCustomPluginModal();
      });
    }

    function sanitizePluginForExport(plg) {
      return {
        format: 'wanwan-aiw-custom-plugin',
        version: 1,
        exportedAt: new Date().toISOString(),
        plugin: {
          name: plg.name,
          description: plg.description,
          icon: plg.icon,
          version: plg.version,
          author: plg.author,
          defaultEnabled: false,
          capabilityType: plg.capabilityType,
          templateResponse: plg.templateResponse,
          tool: clone(plg.tool)
        }
      };
    }

    layer.querySelectorAll('[data-custom-edit]').forEach(function(btn) {
      btn.addEventListener('click', function() {
        openCustomPluginModal(btn.getAttribute('data-custom-edit'));
      });
    });

    layer.querySelectorAll('[data-custom-export]').forEach(function(btn) {
      btn.addEventListener('click', async function() {
        var cid = btn.getAttribute('data-custom-export');
        var list = await pApi.listCustomPlugins();
        var target = list.find(function(item) { return item.id === cid; });
        if (!target) {
          notifyToast('未找到该自定义插件');
          return;
        }
        var exportObj = sanitizePluginForExport(target);
        downloadTextFile((target.name || 'custom_plugin') + '.json', JSON.stringify(exportObj, null, 2), 'application/json');
      });
    });

    layer.querySelectorAll('[data-custom-share]').forEach(function(btn) {
      btn.addEventListener('click', async function() {
        var cid = btn.getAttribute('data-custom-share');
        var list = await pApi.listCustomPlugins();
        var target = list.find(function(item) { return item.id === cid; });
        if (!target) {
          notifyToast('未找到该自定义插件');
          return;
        }
        var exportObj = sanitizePluginForExport(target);
        await copyTextSafely(JSON.stringify(exportObj, null, 2));
      });
    });

    layer.querySelectorAll('[data-zip-run]').forEach(function(btn) {
      btn.addEventListener('click', async function() {
        var cid = btn.getAttribute('data-zip-run');
        if (!window.db || !window.db.customPlugins) {
          notifyToast('本地插件存储不可用');
          return;
        }
        var rec = await window.db.customPlugins.get(cid);
        if (!rec || !rec.isZipPlugin) {
          notifyToast('未找到该 ZIP 插件资源');
          return;
        }
        if (window.CustomPluginRunner && typeof window.CustomPluginRunner.openZipPluginRunner === 'function') {
          window.CustomPluginRunner.openZipPluginRunner(rec);
        } else {
          notifyToast('ZIP 插件安全沙箱未加载');
        }
      });
    });

    layer.querySelectorAll('[data-zip-tool-test]').forEach(function(btn) {
      btn.addEventListener('click', async function() {
        var cid = btn.getAttribute('data-zip-tool-test');
        if (!window.db || !window.db.customPlugins) {
          notifyToast('本地插件存储不可用');
          return;
        }
        var rec = await window.db.customPlugins.get(cid);
        if (!rec || !rec.isZipPlugin) {
          notifyToast('未找到该 ZIP 插件');
          return;
        }
        if (window.CustomPluginRunner && typeof window.CustomPluginRunner.openZipPluginToolTester === 'function') {
          window.CustomPluginRunner.openZipPluginToolTester(rec);
        } else {
          notifyToast('ZIP 工具测试器未加载');
        }
      });
    });

    layer.querySelectorAll('[data-custom-delete]').forEach(function(btn) {
      btn.addEventListener('click', async function() {
        var cid = btn.getAttribute('data-custom-delete');
        var isZipDel = btn.getAttribute('data-is-zip') === '1';
        showConfirmModal(
          isZipDel ? '卸载 ZIP 应用插件' : '删除自定义插件',
          isZipDel
            ? '确定要卸载该 ZIP 应用插件吗？卸载后插件资源及关联工具将被清除。'
            : '确定要删除该自定义插件吗？删除后关联的工具将不可用。',
          isZipDel ? '确认卸载' : '确认删除',
          true,
          async function() {
            _ctx.pluginSettings = await pApi.deleteCustomPlugin(cid);
            renderCurrentView();
            notifyToast(isZipDel ? '已卸载 ZIP 应用插件' : '已删除自定义插件');
          }
        );
      });
    });
  }

  function buildZipPluginPreviewHtml(parseRes) {
    var manifest = (parseRes && parseRes.manifest) || {};
    var tools = Array.isArray(manifest.tools) ? manifest.tools : [];
    var perms = Array.isArray(manifest.permissions) ? manifest.permissions : [];
    var warnings = Array.isArray(parseRes && parseRes.warnings) ? parseRes.warnings : [];

    var permTags = perms.length
      ? perms.map(function(p) {
          return '<span class="aiw-plg-badge is-warn" style="margin-right:4px;">' + escapeHtml(p) + '</span>';
        }).join('')
      : '<span class="aiw-plg-badge is-ro">无额外敏感权限声明</span>';

    var toolsListHtml = tools.length
      ? '<div style="margin-top:6px; display:flex; flex-direction:column; gap:4px; max-height:110px; overflow-y:auto;">' +
          tools.map(function(t) {
            return '<div style="padding:5px 8px; border-radius:6px; background:rgba(15,23,42,0.04);">' +
              '<strong>' + escapeHtml(t.title || t.name) + '</strong> <code>' + escapeHtml(t.name) + '</code>' +
              '<div style="color:#64748b; font-size:11px;">' + escapeHtml(t.description || '无描述') + '</div>' +
            '</div>';
          }).join('') +
        '</div>'
      : '<span style="color:#64748b;">无 AI 工具声明（纯界面应用插件）</span>';

    var warnHtml = warnings.length
      ? '<div style="margin-top:6px; padding:6px 8px; border-radius:6px; background:#fffbeb; color:#b45309; font-size:11px;">' +
          '<strong>资源检查提示：</strong>' + warnings.map(escapeHtml).join('；') +
        '</div>'
      : '';

    return (
      '<div style="display:flex; flex-direction:column; gap:4px; line-height:1.5;">' +
        '<div><strong>插件名称：</strong>' + escapeHtml(manifest.name || '') + ' <span class="aiw-plg-badge" style="background:#ede9fe; color:#6d28d9;">v' + escapeHtml(manifest.version || '1.0.0') + '</span></div>' +
        '<div><strong>插件 ID：</strong><code>' + escapeHtml(manifest.id || '') + '</code> · <strong>入口：</strong><code>' + escapeHtml((parseRes && parseRes.entryPath) || manifest.main || 'index.html') + '</code></div>' +
        '<div><strong>作者：</strong>' + escapeHtml(manifest.author || '未知') + ' · <strong>文件数：</strong>' + escapeHtml(String((parseRes && parseRes.fileCount) || 0)) + '</div>' +
        '<div><strong>简介：</strong>' + escapeHtml(manifest.description || '暂无简介') + '</div>' +
        '<div><strong>权限声明：</strong>' + permTags + ' <span style="color:#64748b; font-size:11px;">（安装后默认关闭，不自动授予危险权限）</span></div>' +
        '<div><strong>AI 工具声明（' + tools.length + ' 个）：</strong>' + toolsListHtml + '</div>' +
        warnHtml +
      '</div>'
    );
  }

  async function installValidatedZipPlugin(zipFile, parsedRes, pApi) {
    if (!window.CustomPluginZipParser || typeof window.CustomPluginZipParser.installPluginZip !== 'function') {
      throw new Error('ZIP 插件安装模块未加载');
    }
    var manifestId = parsedRes && parsedRes.manifest && parsedRes.manifest.id;
    if (manifestId && pApi && typeof pApi.getPlugin === 'function') {
      var existingRegistered = pApi.getPlugin(manifestId);
      if (existingRegistered) {
        throw new Error('插件安装冲突：已存在相同 ID（' + manifestId + '）的插件，不允许重复安装或静默覆盖。');
      }
    }
    var installRes = await window.CustomPluginZipParser.installPluginZip(zipFile);
    if (!installRes || !installRes.ok) {
      throw new Error((installRes && installRes.error) || 'ZIP 插件安装失败');
    }
    var synced = false;
    if (pApi && typeof pApi.getPlugin === 'function') {
      synced = !!pApi.getPlugin(installRes.pluginId);
      if (!synced && typeof pApi.loadPluginSettings === 'function') {
        _ctx.pluginSettings = await pApi.loadPluginSettings();
        synced = !!pApi.getPlugin(installRes.pluginId);
      }
    }
    _ctx.pluginCategoryTab = 'custom';
    closeModalOverlay();
    renderCurrentView();
    if (synced) {
      notifyToast('成功安装 ZIP 插件「' + installRes.name + '」（默认已关闭，可手动启用）');
    } else {
      notifyToast('ZIP 插件「' + installRes.name + '」已安装，等待插件管理注册同步');
    }
    return installRes;
  }

  function openImportCustomPluginModal() {
    var pApi = P();
    if (!pApi) return;

    var bodyHtml =
      '<div class="aiw-import-box" style="display:flex; flex-direction:column; gap:12px; max-height:68vh; overflow-y:auto; padding-right:2px;">' +
        '<div>' +
          '<label class="aiw-field-label" for="aiw-import-file">方式一：上传 JSON 文件</label>' +
          '<input type="file" class="aiw-field-input" id="aiw-import-file" accept=".json,application/json">' +
        '</div>' +
        '<div>' +
          '<label class="aiw-field-label" for="aiw-import-textarea">方式二：粘贴 JSON 配置文本</label>' +
          '<textarea class="aiw-field-input" id="aiw-import-textarea" rows="5" placeholder="在此粘贴导出的插件 JSON 文本..." style="font-family:monospace; font-size:12px;"></textarea>' +
        '</div>' +
        '<div style="padding:10px; border:1px solid rgba(124,58,237,0.22); border-radius:10px; background:rgba(124,58,237,0.04);">' +
          '<label class="aiw-field-label" for="aiw-import-zip-file" style="display:flex; align-items:center; gap:6px;">' +
            '<i class="fa-solid fa-file-zipper" style="color:#7c3aed;"></i> 方式三：上传并安装 ZIP 插件包（.zip）' +
          '</label>' +
          '<input type="file" class="aiw-field-input" id="aiw-import-zip-file" accept=".zip,application/zip,application/x-zip-compressed">' +
          '<div style="font-size:11.5px; color:#64748b; margin-top:4px;">支持包含 HTML/CSS/JS、静态资源及 manifest.json 的完整插件包；预览阶段不执行插件脚本，需点击下方「确认安装」后方才写入本地存储。</div>' +
        '</div>' +
        '<div id="aiw-import-preview-area" style="display:none; background:rgba(15,23,42,0.03); padding:10px; border-radius:8px; font-size:12px;">' +
          '<div id="aiw-import-preview-title" style="font-weight:600; margin-bottom:6px; color:#0f172a;">解析预览：</div>' +
          '<div id="aiw-import-preview-info"></div>' +
        '</div>' +
        '<div id="aiw-import-err" style="font-size:12px; color:#dc2626;"></div>' +
      '</div>';

    var footerHtml =
      '<button type="button" class="aiw-st-btn-secondary" id="aiw-import-cancel">取消</button>' +
      '<button type="button" class="aiw-st-btn-secondary" id="aiw-import-parse">解析预览</button>' +
      '<button type="button" class="aiw-st-btn-primary" id="aiw-import-confirm" style="display:none;">确认导入</button>' +
      '<button type="button" class="aiw-st-btn-primary" id="aiw-import-zip-confirm" style="display:none;">确认安装</button>';

    var modal = showCustomModal('导入自定义插件', bodyHtml, footerHtml);
    if (!modal) return;

    var zipFileInput = modal.querySelector('#aiw-import-zip-file');
    var fileInput = modal.querySelector('#aiw-import-file');
    var textArea = modal.querySelector('#aiw-import-textarea');
    var previewArea = modal.querySelector('#aiw-import-preview-area');
    var previewTitle = modal.querySelector('#aiw-import-preview-title');
    var previewInfo = modal.querySelector('#aiw-import-preview-info');
    var errEl = modal.querySelector('#aiw-import-err');
    var parseBtn = modal.querySelector('#aiw-import-parse');
    var confirmBtn = modal.querySelector('#aiw-import-confirm');
    var zipConfirmBtn = modal.querySelector('#aiw-import-zip-confirm');

    var parsedPluginPayload = null;
    var pendingZipFile = null;
    var pendingZipParseRes = null;

    function resetPreviewState() {
      parsedPluginPayload = null;
      pendingZipFile = null;
      pendingZipParseRes = null;
      previewArea.style.display = 'none';
      previewInfo.innerHTML = '';
      confirmBtn.style.display = 'none';
      zipConfirmBtn.style.display = 'none';
      parseBtn.style.display = 'inline-flex';
      errEl.textContent = '';
    }

    if (zipFileInput) {
      zipFileInput.addEventListener('change', async function(e) {
        resetPreviewState();
        var file = e.target.files && e.target.files[0];
        if (!file) return;
        if (!window.CustomPluginZipParser || typeof window.CustomPluginZipParser.parsePluginZip !== 'function') {
          errEl.textContent = 'ZIP 安全解析模块未加载，请刷新页面后重试';
          return;
        }
        try {
          var parseRes = await window.CustomPluginZipParser.parsePluginZip(file);
          pendingZipFile = file;
          pendingZipParseRes = parseRes;
          if (previewTitle) previewTitle.textContent = 'ZIP 插件包解析预览（未执行任何脚本）：';
          previewInfo.innerHTML = buildZipPluginPreviewHtml(parseRes);
          previewArea.style.display = 'block';
          parseBtn.style.display = 'none';
          confirmBtn.style.display = 'none';
          zipConfirmBtn.style.display = 'inline-flex';
        } catch (err) {
          errEl.textContent = 'ZIP 插件解析失败：' + ((err && err.message) || err);
        }
      });
    }

    if (fileInput) {
      fileInput.addEventListener('change', async function(e) {
        resetPreviewState();
        if (zipFileInput) zipFileInput.value = '';
        var file = e.target.files && e.target.files[0];
        if (!file) return;
        try {
          var text = await file.text();
          textArea.value = text;
        } catch (err) {
          errEl.textContent = '读取 JSON 文件失败';
        }
      });
    }

    if (textArea) {
      textArea.addEventListener('input', function() {
        if (pendingZipFile) {
          resetPreviewState();
          if (zipFileInput) zipFileInput.value = '';
        }
      });
    }

    parseBtn.addEventListener('click', function() {
      resetPreviewState();
      if (zipFileInput) zipFileInput.value = '';
      var rawText = String(textArea.value || '').trim();
      if (!rawText) {
        errEl.textContent = '请先上传 JSON 文件或粘贴 JSON 配置文本';
        return;
      }
      try {
        var obj = JSON.parse(rawText);
        var src = obj && obj.plugin && typeof obj.plugin === 'object' ? obj.plugin : obj;
        if (!src || !src.name || !src.tool || !src.tool.name) {
          throw new Error('JSON 格式无效：缺少必要的插件名称或工具定义');
        }
        parsedPluginPayload = {
          name: String(src.name).trim(),
          description: String(src.description || ''),
          icon: String(src.icon || 'fa-solid fa-wand-magic-sparkles'),
          version: String(src.version || '1.0.0'),
          author: String(src.author || '外部导入'),
          defaultEnabled: false,
          capabilityType: String(src.capabilityType || 'template'),
          templateResponse: String(src.templateResponse || ''),
          tool: src.tool
        };

        if (previewTitle) previewTitle.textContent = 'JSON 插件解析预览：';
        previewArea.style.display = 'block';
        previewInfo.innerHTML =
          '<div><strong>名称：</strong>' + escapeHtml(parsedPluginPayload.name) + '</div>' +
          '<div><strong>描述：</strong>' + escapeHtml(parsedPluginPayload.description || '无') + '</div>' +
          '<div><strong>工具：</strong><code>' + escapeHtml(parsedPluginPayload.tool.name) + '</code>（' + escapeHtml(parsedPluginPayload.tool.title || parsedPluginPayload.name) + '）</div>' +
          '<div><strong>权限：</strong>只读安全权限（默认导入后关闭，需手动启用）</div>';

        parseBtn.style.display = 'none';
        confirmBtn.style.display = 'inline-flex';
      } catch (err) {
        errEl.textContent = (err && err.message) || 'JSON 解析失败，请检查格式';
        previewArea.style.display = 'none';
        parsedPluginPayload = null;
      }
    });

    modal.querySelector('#aiw-import-cancel').addEventListener('click', closeModalOverlay);

    if (zipConfirmBtn) {
      zipConfirmBtn.addEventListener('click', async function() {
        if (!pendingZipFile || !pendingZipParseRes) return;
        errEl.textContent = '';
        zipConfirmBtn.disabled = true;
        zipConfirmBtn.textContent = '正在安装...';
        try {
          await installValidatedZipPlugin(pendingZipFile, pendingZipParseRes, pApi);
        } catch (err) {
          errEl.textContent = (err && err.message) || 'ZIP 插件安装失败';
          zipConfirmBtn.disabled = false;
          zipConfirmBtn.textContent = '确认安装';
        }
      });
    }

    confirmBtn.addEventListener('click', async function() {
      if (!parsedPluginPayload) return;

      var cfg = _ctx.pluginSettings || { customPlugins: [] };
      var customList = Array.isArray(cfg.customPlugins) ? cfg.customPlugins : [];
      var existingMatch = customList.find(function(cp) {
        return cp && (cp.name === parsedPluginPayload.name || (cp.tool && cp.tool.name === parsedPluginPayload.tool.name));
      });

      if (existingMatch) {
        closeModalOverlay();
        showConfirmModal(
          '插件冲突提示',
          '检测到已存在同名或同工具标识的插件（「' + existingMatch.name + '」）。请选择处理方式：',
          '另存为新插件',
          false,
          async function() {
            parsedPluginPayload.id = 'custom_plugin_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6);
            parsedPluginPayload.name = parsedPluginPayload.name + '（导入副本）';
            parsedPluginPayload.tool.name = parsedPluginPayload.tool.name + '_' + Math.random().toString(36).slice(2, 4);
            parsedPluginPayload.defaultEnabled = false;
            try {
              var res = await pApi.saveCustomPlugin(parsedPluginPayload);
              _ctx.pluginSettings = res.settings;
              _ctx.pluginCategoryTab = 'custom';
              renderCurrentView();
              notifyToast('已将导入插件另存为新插件：' + parsedPluginPayload.name);
            } catch (err) {
              notifyToast((err && err.message) || '导入失败');
            }
          }
        );
        return;
      }

      try {
        parsedPluginPayload.defaultEnabled = false;
        var saveRes = await pApi.saveCustomPlugin(parsedPluginPayload);
        _ctx.pluginSettings = saveRes.settings;
        _ctx.pluginCategoryTab = 'custom';
        closeModalOverlay();
        renderCurrentView();
        notifyToast('成功导入插件「' + parsedPluginPayload.name + '」（默认已关闭）');
      } catch (err) {
        errEl.textContent = (err && err.message) || '保存插件失败';
      }
    });
  }

  function openPluginTemplateLibraryModal() {
    var pApi = P();
    if (!pApi || typeof pApi.listPluginTemplates !== 'function') return;
    var templates = pApi.listPluginTemplates();
    var activeCategory = 'all';

    function renderModalContent() {
      var filtered = templates.filter(function(t) {
        if (activeCategory === 'roleplay') return t.category === 'roleplay';
        if (activeCategory === 'utility') return t.category === 'utility';
        if (activeCategory === 'life') return t.category === 'life';
        return true;
      });

      var cards = filtered.length ? filtered.map(function(t) {
        return (
          '<div class="aiw-st-card" style="padding:12px; margin-bottom:10px; display:flex; flex-direction:column; gap:6px;">' +
            '<div style="display:flex; align-items:center; justify-content:space-between;">' +
              '<div style="display:flex; align-items:center; gap:8px;">' +
                '<i class="' + escapeHtml(t.icon || 'fa-solid fa-wand-magic-sparkles') + '" style="color:#8b5cf6;"></i>' +
                '<strong>' + escapeHtml(t.name) + '</strong>' +
                '<span class="aiw-plg-badge" style="background:#f3f4f6; color:#374151; font-size:11px;">' + escapeHtml(t.categoryLabel) + '</span>' +
              '</div>' +
              '<span class="aiw-plg-badge is-ro">只读权限</span>' +
            '</div>' +
            '<div style="font-size:12px; color:#475569; line-height:1.4;">' + escapeHtml(t.description) + '</div>' +
            '<div style="display:flex; align-items:center; justify-content:space-between; margin-top:4px;">' +
              '<code style="font-size:11px; color:#64748b;">工具: ' + escapeHtml(t.tool.name) + '</code>' +
              '<button type="button" class="aiw-st-btn-primary aiw-st-btn-sm" data-tpl-add="' + escapeHtml(t.id) + '"><i class="fa-solid fa-plus"></i> 预览并添加</button>' +
            '</div>' +
          '</div>'
        );
      }).join('') : '<div style="text-align:center; color:#64748b; padding:20px; font-size:13px;">该分类暂无模板</div>';

      return (
        '<div style="display:flex; flex-direction:column; gap:12px; max-height:65vh; overflow-y:auto; padding-right:4px;">' +
          '<div style="display:flex; gap:6px; flex-wrap:wrap; border-bottom:1px solid rgba(0,0,0,0.08); padding-bottom:8px;">' +
            '<button type="button" class="aiw-st-btn-secondary aiw-st-btn-sm' + (activeCategory === 'all' ? ' is-active' : '') + '" data-tpl-cat="all">全部 (' + templates.length + ')</button>' +
            '<button type="button" class="aiw-st-btn-secondary aiw-st-btn-sm' + (activeCategory === 'roleplay' ? ' is-active' : '') + '" data-tpl-cat="roleplay">角色扮演</button>' +
            '<button type="button" class="aiw-st-btn-secondary aiw-st-btn-sm' + (activeCategory === 'utility' ? ' is-active' : '') + '" data-tpl-cat="utility">实用工具</button>' +
            '<button type="button" class="aiw-st-btn-secondary aiw-st-btn-sm' + (activeCategory === 'life' ? ' is-active' : '') + '" data-tpl-cat="life">生活娱乐</button>' +
          '</div>' +
          '<div class="aiw-tpl-grid">' + cards + '</div>' +
        '</div>'
      );
    }

    var modal = showCustomModal('插件模板库', renderModalContent(), '<button type="button" class="aiw-st-btn-secondary" id="aiw-tpl-close">关闭</button>');
    if (!modal) return;

    modal.querySelector('#aiw-tpl-close').addEventListener('click', closeModalOverlay);

    function bindTplEvents() {
      modal.querySelectorAll('[data-tpl-cat]').forEach(function(b) {
        b.addEventListener('click', function() {
          activeCategory = b.getAttribute('data-tpl-cat') || 'all';
          var bodyDiv = modal.querySelector('.aiw-st-modal-body');
          if (bodyDiv) bodyDiv.innerHTML = renderModalContent();
          bindTplEvents();
        });
      });

      modal.querySelectorAll('[data-tpl-add]').forEach(function(b) {
        b.addEventListener('click', async function() {
          var tid = b.getAttribute('data-tpl-add');
          var tpl = templates.find(function(item) { return item.id === tid; });
          if (!tpl) return;

          var cfg = _ctx.pluginSettings || { customPlugins: [] };
          var customList = Array.isArray(cfg.customPlugins) ? cfg.customPlugins : [];
          var exists = customList.some(function(cp) {
            return cp && cp.tool && cp.tool.name === tpl.tool.name;
          });

          if (exists) {
            showConfirmModal(
              '模板已存在',
              '检测到名为「' + tpl.name + '」的工具已存在于自定义插件中。是否仍要添加为一个新的副本？',
              '添加副本',
              false,
              async function() {
                var copyTpl = JSON.parse(JSON.stringify(tpl));
                copyTpl.id = 'custom_plugin_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6);
                copyTpl.name = tpl.name + '（副本）';
                copyTpl.tool.name = tpl.tool.name + '_' + Math.random().toString(36).slice(2, 4);
                try {
                  var res = await pApi.saveCustomPlugin(copyTpl);
                  _ctx.pluginSettings = res.settings;
                  _ctx.pluginCategoryTab = 'custom';
                  closeModalOverlay();
                  renderCurrentView();
                  notifyToast('成功添加模板副本到自定义插件');
                } catch (err) {
                  notifyToast((err && err.message) || '添加失败');
                }
              }
            );
            return;
          }

          try {
            var saveRes = await pApi.saveCustomPlugin(tpl);
            _ctx.pluginSettings = saveRes.settings;
            _ctx.pluginCategoryTab = 'custom';
            closeModalOverlay();
            renderCurrentView();
            notifyToast('成功将模板「' + tpl.name + '」添加到自定义插件');
          } catch (err) {
            notifyToast((err && err.message) || '添加失败');
          }
        });
      });
    }

    bindTplEvents();
  }

  function openCustomPluginModal(pluginId) {
    var pApi = P();
    if (!pApi) return;
    var cfg = _ctx.pluginSettings || { customPlugins: [] };
    var existing = pluginId && Array.isArray(cfg.customPlugins)
      ? cfg.customPlugins.find(function(p) { return p.id === pluginId; })
      : null;

    var bodyHtml =
      '<div class="aiw-import-box" style="max-height:68vh; overflow-y:auto; padding-right:2px;">' +
        '<div style="margin-bottom:8px;">' +
          '<label class="aiw-field-label" for="aiw-cp-name">插件名称</label>' +
          '<input type="text" class="aiw-field-input" id="aiw-cp-name" placeholder="请输入插件名称" value="' + escapeHtml((existing && existing.name) || '') + '">' +
        '</div>' +
        '<div style="margin-bottom:8px;">' +
          '<label class="aiw-field-label" for="aiw-cp-desc">插件描述</label>' +
          '<input type="text" class="aiw-field-input" id="aiw-cp-desc" placeholder="简述插件用途" value="' + escapeHtml((existing && existing.description) || '') + '">' +
        '</div>' +
        '<div id="aiw-cp-error" style="font-size:12px; color:#dc2626; margin-top:6px;"></div>' +
      '</div>';

    var footerHtml =
      '<button type="button" class="aiw-st-btn-secondary" id="aiw-cp-cancel">取消</button>' +
      '<button type="button" class="aiw-st-btn-primary" id="aiw-cp-save">保存</button>';

    var modal = showCustomModal(existing ? '编辑自定义插件' : '添加自定义插件', bodyHtml, footerHtml);
    if (!modal) return;

    var cancelBtn = modal.querySelector('#aiw-cp-cancel');
    if (cancelBtn) cancelBtn.addEventListener('click', closeModalOverlay);

    var saveBtn = modal.querySelector('#aiw-cp-save');
    var errEl = modal.querySelector('#aiw-cp-error');

    if (saveBtn) {
      saveBtn.addEventListener('click', async function() {
        var name = String((modal.querySelector('#aiw-cp-name') && modal.querySelector('#aiw-cp-name').value) || '').trim();
        var desc = String((modal.querySelector('#aiw-cp-desc') && modal.querySelector('#aiw-cp-desc').value) || '').trim();

        if (!name) {
          errEl.textContent = '请填写插件名称';
          return;
        }

        var draft = existing
          ? Object.assign({}, existing, {
              name: name,
              description: desc
            })
          : {
              id: '',
              name: name,
              description: desc,
              icon: 'fa-solid fa-wand-magic-sparkles',
              version: '1.0.0',
              author: '用户自定义',
              defaultEnabled: true,
              hasExecutableTool: false,
              capabilityType: 'none',
              templateResponse: '',
              tool: null
            };

        try {
          var res = await pApi.saveCustomPlugin(draft);
          _ctx.pluginSettings = res.settings;
          _ctx.pluginCategoryTab = 'custom';
          closeModalOverlay();
          renderCurrentView();
          notifyToast('已保存自定义插件');
        } catch (err) {
          errEl.textContent = (err && err.message) || '保存失败';
        }
      });
    }
  }

  function openMcpServerModal(serverId) {
    var pApi = P();
    if (!pApi) return;
    var cfg = _ctx.pluginSettings || { mcpServers: [] };
    var existing = serverId && Array.isArray(cfg.mcpServers)
      ? cfg.mcpServers.find(function(s) { return s.id === serverId; })
      : null;

    var authType = (existing && existing.authType) || 'none';
    var hasToken = !!(existing && existing.authToken);
    var bodyHtml =
      '<div class="aiw-import-box">' +
        '<div style="margin-bottom:8px;">' +
          '<label class="aiw-field-label" for="aiw-mcp-name">服务器名称</label>' +
          '<input type="text" class="aiw-field-input" id="aiw-mcp-name" placeholder="例如：天气与工具服务" value="' + escapeHtml((existing && existing.name) || '') + '">' +
        '</div>' +
        '<div style="margin-bottom:8px;">' +
          '<label class="aiw-field-label" for="aiw-mcp-transport">连接协议</label>' +
          '<select class="aiw-api-select" id="aiw-mcp-transport">' +
            '<option value="streamable_http" selected>远程 MCP Streamable HTTP（https://...）</option>' +
            '<option value="stdio_unsupported" disabled>本地 stdio（暂不支持）</option>' +
          '</select>' +
        '</div>' +
        '<div style="margin-bottom:8px;">' +
          '<label class="aiw-field-label" for="aiw-mcp-url">服务器 URL</label>' +
          '<input type="url" class="aiw-field-input" id="aiw-mcp-url" placeholder="https://example.com/mcp" value="' + escapeHtml((existing && existing.url) || '') + '">' +
        '</div>' +
        '<div style="margin-bottom:8px;">' +
          '<label class="aiw-field-label" for="aiw-mcp-auth-type">认证方式</label>' +
          '<select class="aiw-api-select" id="aiw-mcp-auth-type">' +
            '<option value="none"' + (authType === 'none' ? ' selected' : '') + '>无认证</option>' +
            '<option value="bearer"' + (authType === 'bearer' ? ' selected' : '') + '>Bearer Token (Authorization)</option>' +
            '<option value="header"' + (authType === 'header' ? ' selected' : '') + '>自定义请求头</option>' +
          '</select>' +
        '</div>' +
        '<div id="aiw-mcp-header-name-wrap" style="margin-bottom:8px;' + (authType === 'header' ? '' : ' display:none;') + '">' +
          '<label class="aiw-field-label" for="aiw-mcp-header-name">请求头名称</label>' +
          '<input type="text" class="aiw-field-input" id="aiw-mcp-header-name" placeholder="X-API-Key" value="' + escapeHtml((existing && existing.authHeaderName) || 'X-API-Key') + '">' +
        '</div>' +
        '<div id="aiw-mcp-token-wrap" style="margin-bottom:8px;' + (authType === 'none' ? ' display:none;' : '') + '">' +
          '<label class="aiw-field-label" for="aiw-mcp-token">认证密钥 / Token</label>' +
          '<input type="password" class="aiw-field-input" id="aiw-mcp-token" autocomplete="off" placeholder="' + (hasToken ? '已保存密钥，留空保持不变' : '输入访问令牌或密钥') + '">' +
        '</div>' +
        '<div id="aiw-mcp-test-status" style="font-size:12px; color:#64748b; margin-top:6px; white-space:pre-wrap; word-break:break-word;"></div>' +
      '</div>';

    var footerHtml =
      '<button type="button" class="aiw-st-btn-secondary" id="aiw-mcp-cancel">取消</button>' +
      '<button type="button" class="aiw-st-btn-secondary" id="aiw-mcp-test-btn">测试连接</button>' +
      '<button type="button" class="aiw-st-btn-primary" id="aiw-mcp-save-btn">保存</button>';

    var modal = showCustomModal(existing ? '编辑 MCP 服务器' : '添加 MCP 服务器', bodyHtml, footerHtml);
    if (!modal) return;

    var authSel = modal.querySelector('#aiw-mcp-auth-type');
    var hdrWrap = modal.querySelector('#aiw-mcp-header-name-wrap');
    var tokWrap = modal.querySelector('#aiw-mcp-token-wrap');
    var statusEl = modal.querySelector('#aiw-mcp-test-status');
    var cachedPreviewTools = existing && Array.isArray(existing.cachedTools) ? existing.cachedTools.slice() : null;
    var lastSyncAtPreview = existing ? (existing.lastSyncAt || 0) : 0;

    if (authSel) {
      authSel.addEventListener('change', function() {
        var v = authSel.value;
        if (hdrWrap) hdrWrap.style.display = v === 'header' ? '' : 'none';
        if (tokWrap) tokWrap.style.display = v === 'none' ? 'none' : '';
      });
    }

    function collectFormDraft() {
      return {
        id: existing ? existing.id : '',
        name: String((modal.querySelector('#aiw-mcp-name') && modal.querySelector('#aiw-mcp-name').value) || '').trim() || 'MCP 服务器',
        transport: 'streamable_http',
        url: String((modal.querySelector('#aiw-mcp-url') && modal.querySelector('#aiw-mcp-url').value) || '').trim(),
        authType: authSel ? authSel.value : 'none',
        authHeaderName: String((modal.querySelector('#aiw-mcp-header-name') && modal.querySelector('#aiw-mcp-header-name').value) || 'X-API-Key').trim(),
        authToken: String((modal.querySelector('#aiw-mcp-token') && modal.querySelector('#aiw-mcp-token').value) || '').trim()
      };
    }

    var cancelBtn = modal.querySelector('#aiw-mcp-cancel');
    if (cancelBtn) cancelBtn.addEventListener('click', closeModalOverlay);

    var testBtn = modal.querySelector('#aiw-mcp-test-btn');
    if (testBtn) {
      testBtn.addEventListener('click', async function() {
        var draft = collectFormDraft();
        var urlCheck = pApi.validateMcpEndpointUrl(draft.url);
        if (!urlCheck.ok) {
          statusEl.style.color = '#dc2626';
          statusEl.textContent = urlCheck.error;
          return;
        }
        statusEl.style.color = '#64748b';
        statusEl.textContent = '正在连接 MCP 服务器并获取工具列表...';
        testBtn.disabled = true;
        var res = await pApi.testAndSyncMcpServer(draft);
        testBtn.disabled = false;
        if (res.ok) {
          cachedPreviewTools = res.tools || [];
          lastSyncAtPreview = Date.now();
          statusEl.style.color = '#059669';
          statusEl.textContent = '连接成功！发现 ' + cachedPreviewTools.length + ' 个工具：' +
            (cachedPreviewTools.length ? cachedPreviewTools.map(function(t) { return t.name; }).join(', ') : '（无）');
        } else {
          statusEl.style.color = '#dc2626';
          statusEl.textContent = res.error || '连接测试失败';
        }
      });
    }

    var saveBtn = modal.querySelector('#aiw-mcp-save-btn');
    if (saveBtn) {
      saveBtn.addEventListener('click', async function() {
        var draft = collectFormDraft();
        if (cachedPreviewTools !== null) {
          draft.cachedTools = cachedPreviewTools;
          draft.lastSyncAt = lastSyncAtPreview;
          draft.lastError = '';
        }
        try {
          var saved = await pApi.saveMcpServer(draft);
          _ctx.pluginSettings = saved.settings;
          _ctx.pluginCategoryTab = 'mcp';
          closeModalOverlay();
          renderCurrentView();
          notifyToast('已保存 MCP 服务器');
        } catch (err) {
          statusEl.style.color = '#dc2626';
          statusEl.textContent = (err && err.message) || '保存失败';
        }
      });
    }
  }

  function openMcpToolTestModal(serverId, toolName) {
    var pApi = P();
    if (!pApi) return;
    var fullName = serverId + '.' + toolName;
    var bodyHtml =
      '<div class="aiw-import-box">' +
        '<div style="font-size:12px; color:#64748b; margin-bottom:8px;">工具：<code>' + escapeHtml(fullName) + '</code></div>' +
        '<label class="aiw-field-label" for="aiw-mcp-tool-args">参数（JSON 对象）</label>' +
        '<textarea class="aiw-field-input" id="aiw-mcp-tool-args" rows="4" style="font-family:monospace;">{}</textarea>' +
        '<pre id="aiw-mcp-tool-out" style="margin:8px 0 0; padding:10px; border-radius:10px; background:rgba(15,23,42,0.04); font-size:12px; white-space:pre-wrap; word-break:break-all; display:none;"></pre>' +
      '</div>';
    var footerHtml =
      '<button type="button" class="aiw-st-btn-secondary" id="aiw-mcp-t-close">关闭</button>' +
      '<button type="button" class="aiw-st-btn-primary" id="aiw-mcp-t-run">执行（已确认）</button>';
    var modal = showCustomModal('测试 MCP 工具', bodyHtml, footerHtml);
    if (!modal) return;
    modal.querySelector('#aiw-mcp-t-close').addEventListener('click', closeModalOverlay);
    var outEl = modal.querySelector('#aiw-mcp-tool-out');
    modal.querySelector('#aiw-mcp-t-run').addEventListener('click', async function() {
      var raw = String((modal.querySelector('#aiw-mcp-tool-args') && modal.querySelector('#aiw-mcp-tool-args').value) || '{}').trim();
      var args = {};
      try { args = raw ? JSON.parse(raw) : {}; } catch (e) {
        outEl.style.display = 'block';
        outEl.style.color = '#dc2626';
        outEl.textContent = 'JSON 解析失败：' + e.message;
        return;
      }
      outEl.style.display = 'block';
      outEl.style.color = '#64748b';
      outEl.textContent = '正在调用远程 MCP 工具...';
      var res = await pApi.invokeTool(fullName, args, { chatId: _ctx.activeChatId, confirmed: true });
      if (res && res.ok) {
        outEl.style.color = '#059669';
        outEl.textContent = JSON.stringify(res.data !== undefined ? res.data : res.result, null, 2);
      } else {
        outEl.style.color = '#dc2626';
        outEl.textContent = (res && res.error) || '调用失败';
      }
    });
  }

  function renderSettingsHomeHtml() {
    var profile = _ctx.profile || { name: '我', avatar: 'img/ava-00.jpg', bio: '本地工作空间' };
    var appearance = _ctx.appearance || { mode: 'system', accent: 'pink' };
    var accentInfo = getAccentInfo(appearance.accent);
    var defaultPreset = (_ctx.presets || []).find(function(p) { return p.isDefault; }) || (_ctx.presets && _ctx.presets[0]);
    var presetSummary = defaultPreset ? defaultPreset.name : '未设置';
    var customApi = _ctx.customApi || {};
    var apiStatusVal = customApi.complete
      ? ('专属 · ' + (customApi.model || '已配置'))
      : '使用主 API';
    var memSettings = _ctx.memorySettings || { shortTermContext: true, crossChatMemory: true, useMemory: true, autoMemory: true };
    var memCount = (_ctx.memories || []).length;
    var anyMemoryActive = !!(memSettings.shortTermContext || memSettings.crossChatMemory || memSettings.useMemory || memSettings.autoMemory);
    var memorySummary = anyMemoryActive ? (memCount + ' 条') : '已关闭';
    var wbCount = (_ctx.worldbooks || []).length;
    var wbSummary = wbCount ? (wbCount + ' 本') : '暂无';
    var favCount = (_ctx.favorites || []).length;
    var favSummary = favCount ? (favCount + ' 条') : '暂无';

    return (
      '<div class="aiw-st-topbar">' +
        '<button type="button" class="aiw-circle-btn" id="aiw-st-back-home" title="返回知屿" aria-label="返回知屿">' +
          '<i class="fa-solid fa-arrow-left"></i>' +
        '</button>' +
        '<div class="aiw-st-topbar-title">设置</div>' +
        '<div class="aiw-st-topbar-spacer"></div>' +
      '</div>' +

      '<div class="aiw-st-scroll">' +
        '<div class="aiw-st-profile-hero">' +
          '<div class="aiw-st-avatar-wrap" id="aiw-st-edit-profile" role="button" tabindex="0" aria-label="编辑个人资料">' +
            '<img class="aiw-st-avatar-img" src="' + escapeHtml(profile.avatar) + '" alt="用户头像">' +
            '<span class="aiw-st-avatar-edit"><i class="fa-solid fa-pen"></i></span>' +
          '</div>' +
          '<div class="aiw-st-profile-name">' + escapeHtml(profile.name) + '</div>' +
          '<div class="aiw-st-profile-bio">' + escapeHtml(profile.bio || '本地工作空间') + '</div>' +
        '</div>' +

        '<div class="aiw-st-group-title">模型与接口</div>' +
        '<div class="aiw-st-card">' +
          '<button type="button" class="aiw-st-row" data-st-nav="custom-api">' +
            '<span class="aiw-st-row-icon"><i class="fa-solid fa-plug"></i></span>' +
            '<span class="aiw-st-row-label">知屿专属 API</span>' +
            '<span class="aiw-st-row-val">' + escapeHtml(apiStatusVal) + '</span>' +
            '<span class="aiw-st-row-arrow"><i class="fa-solid fa-angle-right"></i></span>' +
          '</button>' +
        '</div>' +

        '<div class="aiw-st-group-title">我的知屿</div>' +
        '<div class="aiw-st-card">' +
          '<button type="button" class="aiw-st-row" data-st-nav="personalization">' +
            '<span class="aiw-st-row-icon"><i class="fa-regular fa-face-smile"></i></span>' +
            '<span class="aiw-st-row-label">个性化</span>' +
            '<span class="aiw-st-row-val">' + (_ctx.personalization && _ctx.personalization.enabled ? '已启用' : '已关闭') + '</span>' +
            '<span class="aiw-st-row-arrow"><i class="fa-solid fa-angle-right"></i></span>' +
          '</button>' +
          '<button type="button" class="aiw-st-row" data-st-nav="presets">' +
            '<span class="aiw-st-row-icon"><i class="fa-solid fa-wand-magic-sparkles"></i></span>' +
            '<span class="aiw-st-row-label">角色预设</span>' +
            '<span class="aiw-st-row-val">' + escapeHtml(presetSummary) + '</span>' +
            '<span class="aiw-st-row-arrow"><i class="fa-solid fa-angle-right"></i></span>' +
          '</button>' +
          '<button type="button" class="aiw-st-row" data-st-nav="worldbooks">' +
            '<span class="aiw-st-row-icon"><i class="fa-solid fa-book-open"></i></span>' +
            '<span class="aiw-st-row-label">世界书</span>' +
            '<span class="aiw-st-row-val">' + escapeHtml(wbSummary) + '</span>' +
            '<span class="aiw-st-row-arrow"><i class="fa-solid fa-angle-right"></i></span>' +
          '</button>' +
          '<button type="button" class="aiw-st-row" data-st-nav="zhiyu-presets">' +
            '<span class="aiw-st-row-icon"><i class="fa-solid fa-sliders"></i></span>' +
            '<span class="aiw-st-row-label">预设</span>' +
            '<span class="aiw-st-row-arrow"><i class="fa-solid fa-angle-right"></i></span>' +
          '</button>' +
          '<button type="button" class="aiw-st-row" data-st-nav="regex">' +
            '<span class="aiw-st-row-icon"><i class="fa-solid fa-code"></i></span>' +
            '<span class="aiw-st-row-label">正则</span>' +
            '<span class="aiw-st-row-arrow"><i class="fa-solid fa-angle-right"></i></span>' +
          '</button>' +
          '<button type="button" class="aiw-st-row" data-st-nav="memory">' +
            '<span class="aiw-st-row-icon"><i class="fa-regular fa-bookmark"></i></span>' +
            '<span class="aiw-st-row-label">记忆</span>' +
            '<span class="aiw-st-row-val">' + escapeHtml(memorySummary) + '</span>' +
            '<span class="aiw-st-row-arrow"><i class="fa-solid fa-angle-right"></i></span>' +
          '</button>' +
          '<button type="button" class="aiw-st-row" data-st-nav="favorites">' +
            '<span class="aiw-st-row-icon"><i class="fa-regular fa-star"></i></span>' +
            '<span class="aiw-st-row-label">我的收藏</span>' +
            '<span class="aiw-st-row-val">' + escapeHtml(favSummary) + '</span>' +
            '<span class="aiw-st-row-arrow"><i class="fa-solid fa-angle-right"></i></span>' +
          '</button>' +
          '<button type="button" class="aiw-st-row" data-st-nav="plugins">' +
            '<span class="aiw-st-row-icon"><i class="fa-solid fa-puzzle-piece"></i></span>' +
            '<span class="aiw-st-row-label">插件</span>' +
            '<span class="aiw-st-row-val">' + escapeHtml(getPluginHomeSummary()) + '</span>' +
            '<span class="aiw-st-row-arrow"><i class="fa-solid fa-angle-right"></i></span>' +
          '</button>' +
        '</div>' +

        '<div class="aiw-st-group-title">外观</div>' +
        '<div class="aiw-st-card">' +
          '<button type="button" class="aiw-st-row" id="aiw-st-appearance-row">' +
            '<span class="aiw-st-row-icon"><i class="fa-regular fa-sun"></i></span>' +
            '<span class="aiw-st-row-label">外观</span>' +
            '<span class="aiw-st-row-val">' + escapeHtml(APPEARANCE_LABELS[appearance.mode] || '跟随系统') + '</span>' +
            '<span class="aiw-st-row-arrow"><i class="fa-solid fa-angle-down"></i></span>' +
          '</button>' +
          '<button type="button" class="aiw-st-row" id="aiw-st-accent-row">' +
            '<span class="aiw-st-row-icon"><i class="fa-solid fa-palette"></i></span>' +
            '<span class="aiw-st-row-label">强调色</span>' +
            '<span class="aiw-st-row-val aiw-st-accent-val">' +
              '<span class="aiw-accent-dot" style="background:' + escapeHtml(accentInfo.color) + '"></span>' +
              '<span>' + escapeHtml(accentInfo.label) + '</span>' +
            '</span>' +
            '<span class="aiw-st-row-arrow"><i class="fa-solid fa-angle-down"></i></span>' +
          '</button>' +
        '</div>' +

        '<div class="aiw-st-group-title">应用</div>' +
        '<div class="aiw-st-card">' +
          '<button type="button" class="aiw-st-row" data-st-nav="general">' +
            '<span class="aiw-st-row-icon"><i class="fa-solid fa-gear"></i></span>' +
            '<span class="aiw-st-row-label">常规设置</span>' +
            '<span class="aiw-st-row-arrow"><i class="fa-solid fa-angle-right"></i></span>' +
          '</button>' +
          '<button type="button" class="aiw-st-row" data-st-nav="injection-panel">' +
            '<span class="aiw-st-row-icon"><i class="fa-solid fa-list-check"></i></span>' +
            '<span class="aiw-st-row-label">注入面板</span>' +
            '<span class="aiw-st-row-arrow"><i class="fa-solid fa-angle-right"></i></span>' +
          '</button>' +
        '</div>' +
      '</div>'
    );
  }

  function openEditProfileModal() {
    var profile = _ctx.profile || { name: '我', avatar: 'img/ava-00.jpg', bio: '本地工作空间' };
    var draftAvatar = profile.avatar || 'img/ava-00.jpg';

    var thumbsHtml = AVATAR_IMAGE_CHOICES.map(function(src) {
      var activeCls = src === draftAvatar ? ' active' : '';
      return '<button type="button" class="aiw-avatar-pick-thumb' + activeCls + '" data-pick-avatar="' + escapeHtml(src) + '"><img src="' + escapeHtml(src) + '" alt="可选头像"></button>';
    }).join('');

    var bodyHtml =
      '<div class="aiw-profile-edit-form">' +
        '<div class="aiw-profile-edit-preview">' +
          '<img id="aiw-prof-preview-img" src="' + escapeHtml(draftAvatar) + '" alt="头像预览">' +
          '<button type="button" class="aiw-st-btn-secondary aiw-st-btn-sm" id="aiw-prof-pick-custom"><i class="fa-regular fa-image"></i> 自定义头像</button>' +
        '</div>' +
        '<div class="aiw-avatar-pick-strip">' + thumbsHtml + '</div>' +
        '<label class="aiw-field-label">昵称</label>' +
        '<input type="text" class="aiw-field-input" id="aiw-prof-name" maxlength="24" value="' + escapeHtml(profile.name) + '" placeholder="输入你的称呼">' +
        '<label class="aiw-field-label">个人简介 / 状态</label>' +
        '<input type="text" class="aiw-field-input" id="aiw-prof-bio" maxlength="48" value="' + escapeHtml(profile.bio || '') + '" placeholder="例如：本地工作空间">' +
      '</div>';

    var footerHtml =
      '<button type="button" class="aiw-st-btn-secondary" id="aiw-prof-cancel">取消</button>' +
      '<button type="button" class="aiw-st-btn-primary" id="aiw-prof-save">保存资料</button>';

    var modal = showCustomModal('个人资料', bodyHtml, footerHtml);
    if (!modal) return;

    var previewImg = modal.querySelector('#aiw-prof-preview-img');
    modal.querySelectorAll('[data-pick-avatar]').forEach(function(btn) {
      btn.addEventListener('click', function() {
        draftAvatar = btn.getAttribute('data-pick-avatar');
        previewImg.src = draftAvatar;
        modal.querySelectorAll('[data-pick-avatar]').forEach(function(b) {
          b.classList.toggle('active', b === btn);
        });
      });
    });

    modal.querySelector('#aiw-prof-pick-custom').addEventListener('click', function() {
      if (typeof global.showImagePicker === 'function') {
        global.showImagePicker(function(url) {
          if (url) {
            draftAvatar = url;
            previewImg.src = draftAvatar;
            modal.querySelectorAll('[data-pick-avatar]').forEach(function(b) { b.classList.remove('active'); });
          }
        });
      } else {
        notifyToast('图片选择器暂不可用');
      }
    });

    modal.querySelector('#aiw-prof-cancel').addEventListener('click', closeModalOverlay);
    modal.querySelector('#aiw-prof-save').addEventListener('click', async function() {
      var nameVal = modal.querySelector('#aiw-prof-name').value.trim();
      var bioVal = modal.querySelector('#aiw-prof-bio').value.trim();
      if (!nameVal) {
        notifyToast('请输入昵称');
        return;
      }
      _ctx.profile = await S().saveProfile({
        name: nameVal,
        bio: bioVal || '本地工作空间',
        avatar: draftAvatar
      });
      closeModalOverlay();
      renderCurrentView();
      notifyWorkspaceStateChanged();
      notifyToast('个人资料已保存');
    });
  }

  function openAppearancePickerModal() {
    var current = (_ctx.appearance && _ctx.appearance.mode) || 'system';
    var options = [
      { id: 'light', label: '浅色模式', desc: '始终使用纯净极简浅色界面', icon: 'fa-regular fa-sun' },
      { id: 'dark', label: '深色模式', desc: '适配暗光环境的护眼深色界面', icon: 'fa-regular fa-moon' },
      { id: 'system', label: '跟随系统', desc: '随设备系统或弯弯机暗夜模式自动切换', icon: 'fa-solid fa-circle-half-stroke' }
    ];

    var html = '<div class="aiw-picker-list">' + options.map(function(opt) {
      var active = opt.id === current ? ' is-selected' : '';
      return (
        '<button type="button" class="aiw-picker-item' + active + '" data-mode="' + opt.id + '">' +
          '<span class="aiw-picker-icon"><i class="' + opt.icon + '"></i></span>' +
          '<div class="aiw-picker-text">' +
            '<div class="aiw-picker-title">' + opt.label + '</div>' +
            '<div class="aiw-picker-desc">' + opt.desc + '</div>' +
          '</div>' +
          '<span class="aiw-picker-check">' + (opt.id === current ? '<i class="fa-solid fa-check"></i>' : '') + '</span>' +
        '</button>'
      );
    }).join('') + '</div>';

    var modal = showCustomModal('外观模式', html, '');
    if (!modal) return;

    modal.querySelectorAll('[data-mode]').forEach(function(btn) {
      btn.addEventListener('click', async function() {
        var mode = btn.getAttribute('data-mode');
        _ctx.appearance = await S().saveAppearance({ mode: mode });
        closeModalOverlay();
        notifyWorkspaceStateChanged();
        renderCurrentView();
        notifyToast('已切换为' + (APPEARANCE_LABELS[mode] || mode));
      });
    });
  }

  function openAccentPickerModal() {
    var current = (_ctx.appearance && _ctx.appearance.accent) || 'pink';
    var list = (S() && S().ACCENT_PRESETS) || [];

    var html = '<div class="aiw-accent-grid">' + list.map(function(item) {
      var active = item.id === current ? ' is-selected' : '';
      return (
        '<button type="button" class="aiw-accent-option' + active + '" data-accent="' + escapeHtml(item.id) + '">' +
          '<span class="aiw-accent-swatch" style="background:' + escapeHtml(item.color) + '">' +
            (item.id === current ? '<i class="fa-solid fa-check"></i>' : '') +
          '</span>' +
          '<span class="aiw-accent-label">' + escapeHtml(item.label) + '</span>' +
        '</button>'
      );
    }).join('') + '</div>';

    var modal = showCustomModal('强调色', html, '');
    if (!modal) return;

    modal.querySelectorAll('[data-accent]').forEach(function(btn) {
      btn.addEventListener('click', async function() {
        var accent = btn.getAttribute('data-accent');
        _ctx.appearance = await S().saveAppearance({ accent: accent });
        closeModalOverlay();
        notifyWorkspaceStateChanged();
        renderCurrentView();
        notifyToast('已应用强调色：' + getAccentInfo(accent).label);
      });
    });
  }

  // ===== 视图 2：个性化设置 =====
  function renderPersonalizationHtml() {
    var ps = _ctx.personalization || {};
    var tone = ps.tone || '温和自然';
    var detail = ps.detailLevel || '适中';

    var toneChips = TONE_OPTIONS.map(function(opt) {
      return '<button type="button" class="aiw-chip-btn' + (opt === tone ? ' active' : '') + '" data-ps-tone="' + escapeHtml(opt) + '">' + escapeHtml(opt) + '</button>';
    }).join('');

    var detailSegs = DETAIL_OPTIONS.map(function(opt) {
      return '<button type="button" class="aiw-seg-btn' + (opt === detail ? ' active' : '') + '" data-ps-detail="' + escapeHtml(opt) + '">' + escapeHtml(opt) + '</button>';
    }).join('');

    return (
      '<div class="aiw-st-topbar">' +
        '<button type="button" class="aiw-circle-btn" id="aiw-st-sub-back" aria-label="返回设置">' +
          '<i class="fa-solid fa-arrow-left"></i>' +
        '</button>' +
        '<div class="aiw-st-topbar-title">个性化</div>' +
        '<button type="button" class="aiw-st-top-action" id="aiw-ps-save-top">保存</button>' +
      '</div>' +

      '<div class="aiw-st-scroll">' +
        '<div class="aiw-st-card">' +
          '<div class="aiw-st-row aiw-st-row-static">' +
            '<div class="aiw-st-row-col">' +
              '<div class="aiw-st-row-label">启用个性化</div>' +
              '<div class="aiw-st-row-desc">开启后将在知屿对话中自动注入自定义指令与用户偏好</div>' +
            '</div>' +
            '<label class="aiw-switch">' +
              '<input type="checkbox" id="aiw-ps-enabled"' + (ps.enabled ? ' checked' : '') + '>' +
              '<span class="aiw-switch-track"></span>' +
            '</label>' +
          '</div>' +
        '</div>' +

        '<div class="aiw-st-group-title">回复风格配置</div>' +
        '<div class="aiw-st-card aiw-st-pad">' +
          '<label class="aiw-field-label">AI 回复语气</label>' +
          '<div class="aiw-chip-grid" id="aiw-ps-tone-group">' + toneChips + '</div>' +

          '<label class="aiw-field-label" style="margin-top:14px;">回复详细程度</label>' +
          '<div class="aiw-seg-control" id="aiw-ps-detail-group">' + detailSegs + '</div>' +
        '</div>' +

        '<div class="aiw-st-group-title">指令与用户偏好</div>' +
        '<div class="aiw-st-card aiw-st-pad">' +
          '<div class="aiw-field-head">' +
            '<label class="aiw-field-label" for="aiw-ps-instructions">自定义 AI 指令</label>' +
            '<span class="aiw-char-meta" id="aiw-ps-instr-count">' + String((ps.customInstructions || '').length) + ' 字符</span>' +
          '</div>' +
          '<textarea class="aiw-field-textarea" id="aiw-ps-instructions" rows="5" placeholder="例如：回答问题前先给出核心要点；若遇到不确定的内容请直说，不要编造。">' + escapeHtml(ps.customInstructions || '') + '</textarea>' +

          '<div class="aiw-field-head" style="margin-top:14px;">' +
            '<label class="aiw-field-label" for="aiw-ps-preferences">用户偏好</label>' +
            '<span class="aiw-char-meta" id="aiw-ps-pref-count">' + String((ps.userPreferences || '').length) + ' 字符</span>' +
          '</div>' +
          '<textarea class="aiw-field-textarea" id="aiw-ps-preferences" rows="4" placeholder="例如：可以叫我弯弯；平时偏好简体中文和清晰的列表排版。">' + escapeHtml(ps.userPreferences || '') + '</textarea>' +
        '</div>' +

        '<div class="aiw-st-bottom-bar">' +
          '<button type="button" class="aiw-st-btn-primary aiw-st-btn-block" id="aiw-ps-save-btn">保存个性化设置</button>' +
        '</div>' +
      '</div>'
    );
  }

  function bindPersonalizationEvents(layer) {
    var selectedTone = (_ctx.personalization && _ctx.personalization.tone) || '温和自然';
    var selectedDetail = (_ctx.personalization && _ctx.personalization.detailLevel) || '适中';

    layer.querySelectorAll('[data-ps-tone]').forEach(function(btn) {
      btn.addEventListener('click', function() {
        selectedTone = btn.getAttribute('data-ps-tone');
        layer.querySelectorAll('[data-ps-tone]').forEach(function(b) {
          b.classList.toggle('active', b === btn);
        });
      });
    });

    layer.querySelectorAll('[data-ps-detail]').forEach(function(btn) {
      btn.addEventListener('click', function() {
        selectedDetail = btn.getAttribute('data-ps-detail');
        layer.querySelectorAll('[data-ps-detail]').forEach(function(b) {
          b.classList.toggle('active', b === btn);
        });
      });
    });

    var instrEl = layer.querySelector('#aiw-ps-instructions');
    var prefEl = layer.querySelector('#aiw-ps-preferences');
    var instrCount = layer.querySelector('#aiw-ps-instr-count');
    var prefCount = layer.querySelector('#aiw-ps-pref-count');

    instrEl.addEventListener('input', function() {
      instrCount.textContent = instrEl.value.length + ' 字符';
    });
    prefEl.addEventListener('input', function() {
      prefCount.textContent = prefEl.value.length + ' 字符';
    });

    async function doSave() {
      var enabledEl = layer.querySelector('#aiw-ps-enabled');
      _ctx.personalization = await S().savePersonalization({
        enabled: !!(enabledEl && enabledEl.checked),
        tone: selectedTone,
        detailLevel: selectedDetail,
        customInstructions: instrEl.value,
        userPreferences: prefEl.value
      });
      notifyWorkspaceStateChanged();
      notifyToast('个性化设置已保存');
    }

    layer.querySelector('#aiw-ps-save-top').addEventListener('click', doSave);
    layer.querySelector('#aiw-ps-save-btn').addEventListener('click', doSave);
  }

  // ===== 视图 3：预设与提示词中心（列表） =====
  function renderPresetsListHtml() {
    var activeTab = (_ctx.activePresetTab === 'user') ? 'user' : 'char';
    var charList = Array.isArray(_ctx.presets) ? _ctx.presets : [];
    var userList = Array.isArray(_ctx.userPresets) ? _ctx.userPresets : [];
    var list = activeTab === 'user' ? userList : charList;
    var charCount = charList.length;
    var userCount = userList.length;
    var wbList = Array.isArray(_ctx.worldbooks) ? _ctx.worldbooks : [];
    var wbIdSet = {};
    for (var wi = 0; wi < wbList.length; wi++) {
      if (wbList[wi] && wbList[wi].id) wbIdSet[wbList[wi].id] = true;
    }

    var cardsHtml = list.length
      ? list.map(function(p) {
          var promptLen = String(p.systemPrompt || '').length;
          var boundIds = Array.isArray(p.worldBookIds) ? p.worldBookIds : [];
          var validBoundCount = 0;
          var seenWb = {};
          for (var bi = 0; bi < boundIds.length; bi++) {
            var bid = boundIds[bi];
            if (bid && wbIdSet[bid] && !seenWb[bid]) {
              seenWb[bid] = true;
              validBoundCount++;
            }
          }
          return (
            '<div class="aiw-preset-card' + (p.isDefault ? ' is-default' : '') + '" data-preset-card="' + escapeHtml(p.id) + '">' +
              '<div class="aiw-preset-top">' +
                formatPresetAvatarHtml(p, '') +
                '<div class="aiw-preset-meta">' +
                  '<div class="aiw-preset-title-row">' +
                    '<span class="aiw-preset-name">' + escapeHtml(p.charName || p.name || '未命名角色') + '</span>' +
                    (p.isDefault ? '<span class="aiw-preset-default-badge">默认</span>' : '') +
                  '</div>' +
                  '<div class="aiw-preset-desc">' + escapeHtml([p.identity ? ('身份：' + p.identity) : '', p.personality ? ('性格：' + p.personality) : ''].filter(Boolean).join(' · ') || '暂无身份/性格设定') + '</div>' +
                '</div>' +
              '</div>' +
              '<div class="aiw-preset-tags">' +
                (activeTab === 'char' ? ('<span class="aiw-preset-tag">风格：' + escapeHtml(p.replyStyle || '温和自然') + '</span>' +
                '<span class="aiw-preset-tag">详略：' + escapeHtml(p.detailLevel || '适中') + '</span>') : '') +
                (activeTab === 'user' && p.charName ? ('<span class="aiw-preset-tag">姓名：' + escapeHtml(p.charName) + '</span>') : '') +
                (activeTab === 'user' && p.identity ? ('<span class="aiw-preset-tag">身份：' + escapeHtml(p.identity) + '</span>') : '') +
                '<span class="aiw-preset-tag">设定：' + promptLen + ' 字</span>' +
                (validBoundCount > 0 ? '<span class="aiw-preset-tag is-wb-bound-tag"><i class="fa-solid fa-book-open"></i> 绑定世界书：' + validBoundCount + ' 本</span>' : '') +
              '</div>' +
              '<div class="aiw-preset-actions">' +
                '<button type="button" class="aiw-preset-act" data-pr-act="edit" data-pr-id="' + escapeHtml(p.id) + '"><i class="fa-regular fa-pen-to-square"></i> 编辑</button>' +
                '<button type="button" class="aiw-preset-act' + (p.isDefault ? ' is-active' : '') + '" data-pr-act="default" data-pr-id="' + escapeHtml(p.id) + '">' +
                  '<i class="fa-solid fa-star"></i> ' + (p.isDefault ? '已设为默认' : '设为默认') +
                '</button>' +
                '<button type="button" class="aiw-preset-act" data-pr-act="duplicate" data-pr-id="' + escapeHtml(p.id) + '"><i class="fa-regular fa-copy"></i> 复制</button>' +
                '<button type="button" class="aiw-preset-act" data-pr-act="export" data-pr-id="' + escapeHtml(p.id) + '"><i class="fa-solid fa-arrow-up-from-bracket"></i> 导出</button>' +
                '<button type="button" class="aiw-preset-act is-danger" data-pr-act="delete" data-pr-id="' + escapeHtml(p.id) + '"><i class="fa-regular fa-trash-can"></i> 删除</button>' +
              '</div>' +
            '</div>'
          );
        }).join('')
      : (
        '<div class="aiw-preset-empty">' +
          '<div class="aiw-preset-empty-icon"><i class="fa-solid ' + (activeTab === 'user' ? 'fa-user-pen' : 'fa-wand-magic-sparkles') + '"></i></div>' +
          '<div class="aiw-preset-empty-title">' + (activeTab === 'user' ? '还没有 USER 预设' : '还没有角色预设') + '</div>' +
          '<div class="aiw-preset-empty-sub">' + (activeTab === 'user' ? '创建与管理你在剧情对话中的自定义用户身份与视角设定' : '创建不同性格与分工的 AI 角色，或从文件/文本导入提示词') + '</div>' +
          '<button type="button" class="aiw-st-btn-primary" id="' + (activeTab === 'user' ? 'aiw-pr-user-empty-create' : 'aiw-pr-empty-create') + '">' + (activeTab === 'user' ? '新建第一个 USER 预设' : '新建第一个角色预设') + '</button>' +
        '</div>'
      );

    var countText = activeTab === 'user' ? ('共 ' + userCount + ' 个 USER 预设') : ('共 ' + charCount + ' 个角色预设（独立持久化）');
    var newButtonText = activeTab === 'user' ? '<i class="fa-solid fa-plus"></i> 新建 USER' : '<i class="fa-solid fa-plus"></i> 新建';
    var importButtonText = activeTab === 'user' ? '<i class="fa-solid fa-file-import"></i> 导入 USER 预设' : '<i class="fa-solid fa-file-import"></i> 导入角色预设';

    return (
      '<div class="aiw-st-topbar">' +
        '<button type="button" class="aiw-circle-btn" id="aiw-st-sub-back" aria-label="返回设置">' +
          '<i class="fa-solid fa-arrow-left"></i>' +
        '</button>' +
        '<div class="aiw-st-topbar-title">角色预设</div>' +
        '<button type="button" class="aiw-st-top-action" id="aiw-pr-new-btn">' + newButtonText + '</button>' +
      '</div>' +

      '<div class="aiw-st-scroll">' +
        '<div class="aiw-pr-tabs" role="tablist" aria-label="预设分类切换">' +
          '<button type="button" class="aiw-pr-tab' + (activeTab === 'char' ? ' is-active' : '') + '" data-pr-tab="char" role="tab" aria-selected="' + (activeTab === 'char' ? 'true' : 'false') + '">' +
            '<i class="fa-solid fa-robot"></i> CHAR 预设 (' + charCount + ')' +
          '</button>' +
          '<button type="button" class="aiw-pr-tab' + (activeTab === 'user' ? ' is-active' : '') + '" data-pr-tab="user" role="tab" aria-selected="' + (activeTab === 'user' ? 'true' : 'false') + '">' +
            '<i class="fa-solid fa-user"></i> USER 预设 (' + userCount + ')' +
          '</button>' +
        '</div>' +
        '<div class="aiw-pr-toolbar">' +
          '<span class="aiw-pr-count">' + countText + '</span>' +
          '<button type="button" class="aiw-st-btn-secondary aiw-st-btn-sm" id="aiw-pr-import-btn">' +
            importButtonText +
          '</button>' +
        '</div>' +
        '<div class="aiw-preset-list">' + cardsHtml + '</div>' +
      '</div>'
    );
  }

  function openExportPresetModal(preset) {
    if (!preset) return;
    var jsonStr = S().buildPresetExportJson(preset);
    var txtStr = String(preset.systemPrompt || '');

    var bodyHtml =
      '<div class="aiw-export-preview">' +
        '<div class="aiw-field-label">导出内容预览（支持完整 JSON 预设或纯文本提示词）</div>' +
        '<textarea class="aiw-field-textarea aiw-mono-ta" id="aiw-exp-preview-ta" rows="7" readonly>' + escapeHtml(jsonStr) + '</textarea>' +
      '</div>';

    var footerHtml =
      '<button type="button" class="aiw-st-btn-secondary" id="aiw-exp-copy-txt">复制提示词</button>' +
      '<button type="button" class="aiw-st-btn-secondary" id="aiw-exp-dl-txt">导出 .txt</button>' +
      '<button type="button" class="aiw-st-btn-primary" id="aiw-exp-dl-json">导出 .json</button>';

    var modal = showCustomModal('导出：' + preset.name, bodyHtml, footerHtml);
    if (!modal) return;

    modal.querySelector('#aiw-exp-copy-txt').addEventListener('click', function() {
      copyTextSafely(txtStr || jsonStr);
    });
    modal.querySelector('#aiw-exp-dl-txt').addEventListener('click', function() {
      downloadTextFile((preset.name || 'preset') + '-prompt.txt', txtStr, 'text/plain;charset=utf-8');
    });
    modal.querySelector('#aiw-exp-dl-json').addEventListener('click', function() {
      downloadTextFile((preset.name || 'preset') + '.json', jsonStr, 'application/json;charset=utf-8');
    });
  }

  function openImportPromptModal(mode, onImported) {
    var bodyHtml =
      '<div class="aiw-import-box">' +
        '<div class="aiw-import-file-row">' +
          '<input type="file" id="aiw-imp-file" accept=".json,.txt,.md,text/plain,application/json" style="display:none">' +
          '<button type="button" class="aiw-st-btn-secondary aiw-st-btn-block" id="aiw-imp-pick-file">' +
            '<i class="fa-regular fa-folder-open"></i> 选择本地 .json / .txt / .md 文件' +
          '</button>' +
        '</div>' +
        '<label class="aiw-field-label" style="margin-top:12px;">或直接粘贴预设 JSON / 提示词文本</label>' +
        '<textarea class="aiw-field-textarea" id="aiw-imp-textarea" rows="7" placeholder="粘贴导出的预设 JSON，或直接粘贴纯文本 System Prompt..."></textarea>' +
      '</div>';

    var footerHtml =
      '<button type="button" class="aiw-st-btn-secondary" id="aiw-imp-cancel">取消</button>' +
      '<button type="button" class="aiw-st-btn-primary" id="aiw-imp-confirm">' + (mode === 'editor' ? '导入到编辑器' : '导入并创建预设') + '</button>';

    var modal = showCustomModal(mode === 'editor' ? '导入提示词' : '导入预设 / 提示词', bodyHtml, footerHtml);
    if (!modal) return;

    var fileInput = modal.querySelector('#aiw-imp-file');
    var ta = modal.querySelector('#aiw-imp-textarea');
    var chosenFileName = '';

    modal.querySelector('#aiw-imp-pick-file').addEventListener('click', function() {
      fileInput.click();
    });

    fileInput.addEventListener('change', function(e) {
      var file = e.target.files && e.target.files[0];
      if (!file) return;
      chosenFileName = file.name || '';
      var reader = new FileReader();
      reader.onload = function() {
        ta.value = String(reader.result || '');
      };
      reader.readAsText(file, 'utf-8');
    });

    modal.querySelector('#aiw-imp-cancel').addEventListener('click', closeModalOverlay);
    modal.querySelector('#aiw-imp-confirm').addEventListener('click', async function() {
      var parsed = S().parseImportedPromptPayload(ta.value, chosenFileName);
      if (!parsed) {
        notifyToast('请先选择文件或粘贴有效的提示词内容');
        return;
      }
      closeModalOverlay();
      if (typeof onImported === 'function') {
        await onImported(parsed);
      }
    });
  }

  function filterValidWorldBookIds(ids) {
    var wbList = Array.isArray(_ctx.worldbooks) ? _ctx.worldbooks : [];
    var wbIdSet = {};
    for (var i = 0; i < wbList.length; i++) {
      if (wbList[i] && wbList[i].id) wbIdSet[wbList[i].id] = true;
    }
    var src = Array.isArray(ids) ? ids : [];
    var seen = {};
    var out = [];
    for (var j = 0; j < src.length; j++) {
      var id = String(src[j] || '').trim();
      if (!id || !wbIdSet[id] || seen[id]) continue;
      seen[id] = true;
      out.push(id);
    }
    return out;
  }

  function openNewPresetEditor(initialData, categoryOverride) {
    _ctx.editingPresetId = null;
    var targetCategory = (categoryOverride === 'user' || (initialData && initialData.category === 'user') || _ctx.activePresetTab === 'user')
      ? 'user'
      : 'char';
    _ctx.activePresetTab = targetCategory;
    var isUserCat = targetCategory === 'user';
    var base = Object.assign({
      category: targetCategory,
      name: '',
      avatarType: 'icon',
      avatarValue: isUserCat ? 'fa-solid fa-user' : 'fa-solid fa-wand-magic-sparkles',
      description: '',
      systemPrompt: '',
      replyStyle: '温和自然',
      detailLevel: '适中',
      charName: '',
      personality: '',
      identity: '',
      linkedUserPresetId: '',
      isDefault: isUserCat ? ((_ctx.userPresets || []).length === 0) : ((_ctx.presets || []).length === 0),
      worldBookIds: []
    }, initialData || {});
    base.category = targetCategory;
    if (isUserCat) {
      base.worldBookIds = [];
      base.linkedUserPresetId = '';
    } else {
      base.worldBookIds = filterValidWorldBookIds(base.worldBookIds);
    }
    _ctx.editorDraft = base;
    pushView('preset-editor');
  }

  function openEditPresetEditor(preset) {
    if (!preset) return;
    var isUserCat = preset.category === 'user' || preset.isUser === true;
    _ctx.activePresetTab = isUserCat ? 'user' : 'char';
    _ctx.editingPresetId = preset.id;
    _ctx.editorDraft = Object.assign({
      category: isUserCat ? 'user' : 'char',
      charName: '',
      personality: '',
      identity: '',
      linkedUserPresetId: ''
    }, preset, {
      category: isUserCat ? 'user' : 'char',
      linkedUserPresetId: isUserCat ? '' : String(preset.linkedUserPresetId || '').trim(),
      worldBookIds: isUserCat ? [] : filterValidWorldBookIds(preset.worldBookIds)
    });
    pushView('preset-editor');
  }

  function bindPresetsListEvents(layer) {
    var tabBtns = layer.querySelectorAll('[data-pr-tab]');
    tabBtns.forEach(function(btn) {
      btn.addEventListener('click', function() {
        var tabKey = btn.getAttribute('data-pr-tab');
        if (tabKey === 'user' || tabKey === 'char') {
          _ctx.activePresetTab = tabKey;
          renderCurrentView();
        }
      });
    });

    var newBtn = layer.querySelector('#aiw-pr-new-btn');
    if (newBtn) {
      newBtn.addEventListener('click', function() {
        openNewPresetEditor(null, _ctx.activePresetTab === 'user' ? 'user' : 'char');
      });
    }
    var emptyCreateBtn = layer.querySelector('#aiw-pr-empty-create');
    if (emptyCreateBtn) {
      emptyCreateBtn.addEventListener('click', function() { openNewPresetEditor(null, 'char'); });
    }
    var userEmptyCreateBtn = layer.querySelector('#aiw-pr-user-empty-create');
    if (userEmptyCreateBtn) {
      userEmptyCreateBtn.addEventListener('click', function() {
        openNewPresetEditor(null, 'user');
      });
    }

    var importBtn = layer.querySelector('#aiw-pr-import-btn');
    if (importBtn) {
      importBtn.addEventListener('click', function() {
        var targetCat = _ctx.activePresetTab === 'user' ? 'user' : 'char';
        openImportPromptModal('list', async function(parsed) {
          var payload = parsed.kind === 'preset'
            ? Object.assign({}, parsed.preset, {
                category: targetCat,
                isUser: targetCat === 'user',
                worldBookIds: targetCat === 'user' ? [] : parsed.preset.worldBookIds,
                linkedUserPresetId: targetCat === 'user' ? '' : parsed.preset.linkedUserPresetId
              })
            : {
                category: targetCat,
                isUser: targetCat === 'user',
                name: parsed.name || (targetCat === 'user' ? '导入的 USER 预设' : '导入的提示词'),
                description: targetCat === 'user' ? '从外部导入的用户人物预设' : '从外部导入的提示词预设',
                systemPrompt: parsed.systemPrompt,
                replyStyle: '温和自然',
                detailLevel: '适中',
                worldBookIds: [],
                linkedUserPresetId: ''
              };
          await S().createPreset(payload);
          _ctx.presets = await S().listPresets('char');
          _ctx.userPresets = await S().listPresets('user');
          notifyWorkspaceStateChanged();
          renderCurrentView();
          notifyToast('已导入并创建' + (targetCat === 'user' ? ' USER ' : '') + '预设「' + payload.name + '」');
        });
      });
    }

    layer.querySelectorAll('[data-pr-act]').forEach(function(btn) {
      btn.addEventListener('click', async function() {
        var act = btn.getAttribute('data-pr-act');
        var id = btn.getAttribute('data-pr-id');
        var isUserTab = _ctx.activePresetTab === 'user';
        var sourceList = isUserTab ? (_ctx.userPresets || []) : (_ctx.presets || []);
        var preset = sourceList.find(function(p) { return p.id === id; });
        if (!preset) return;

        if (act === 'edit') {
          openEditPresetEditor(preset);
        } else if (act === 'default') {
          if (preset.isDefault) {
            notifyToast('「' + preset.name + '」已是当前默认预设');
            return;
          }
          await S().setDefaultPreset(id);
          _ctx.presets = await S().listPresets('char');
          _ctx.userPresets = await S().listPresets('user');
          notifyWorkspaceStateChanged();
          renderCurrentView();
          notifyToast('已将「' + preset.name + '」设为默认' + (isUserTab ? ' USER 预设' : '预设'));
        } else if (act === 'duplicate') {
          var copied = await S().duplicatePreset(id);
          _ctx.presets = await S().listPresets('char');
          _ctx.userPresets = await S().listPresets('user');
          notifyWorkspaceStateChanged();
          renderCurrentView();
          if (copied) notifyToast('已复制创建「' + copied.name + '」');
        } else if (act === 'export') {
          openExportPresetModal(preset);
        } else if (act === 'delete') {
          showConfirmModal(
            isUserTab ? '删除 USER 预设' : '删除角色预设',
            '确定要删除「' + preset.name + '」吗？此操作会从本地存储永久移除该' + (isUserTab ? ' USER ' : '角色') + '预设。',
            '确认删除',
            true,
            async function() {
              await S().deletePreset(id);
              _ctx.presets = await S().listPresets('char');
              _ctx.userPresets = await S().listPresets('user');
              notifyWorkspaceStateChanged();
              renderCurrentView();
              notifyToast('已删除预设「' + preset.name + '」');
            }
          );
        }
      });
    });
  }

  // ===== 视图 4：预设与提示词编辑器 =====
  function renderPresetEditorHtml() {
    var d = _ctx.editorDraft || {
      name: '',
      avatarType: 'icon',
      avatarValue: 'fa-solid fa-wand-magic-sparkles',
      description: '',
      systemPrompt: '',
      replyStyle: '温和自然',
      detailLevel: '适中',
      isDefault: false,
      worldBookIds: []
    };
    var isEdit = !!_ctx.editingPresetId;
    var promptText = String(d.systemPrompt || '');
    var wbList = Array.isArray(_ctx.worldbooks) ? _ctx.worldbooks : [];
    var boundIds = filterValidWorldBookIds(d.worldBookIds);
    d.worldBookIds = boundIds;
    var boundSet = {};
    for (var bi = 0; bi < boundIds.length; bi++) {
      boundSet[boundIds[bi]] = true;
    }
    var globalWbCount = wbList.filter(function(wb) { return wb && wb.enabled !== false && wb.globalEnabled === true; }).length;

    var wbChecklistHtml = wbList.length
      ? (
        '<div class="aiw-pe-wb-list" id="aiw-pe-wb-list">' +
          wbList.map(function(wb) {
            var checked = !!boundSet[wb.id];
            var entryCount = Array.isArray(wb.entries) ? wb.entries.length : 0;
            var isEnabled = wb.enabled !== false;
            var isGlobal = wb.globalEnabled === true;
            var subParts = ['词条 ' + entryCount + ' 条'];
            if (wb.description && String(wb.description).trim()) {
              subParts.push(String(wb.description).trim());
            }
            return (
              '<label class="aiw-pe-wb-item' + (checked ? ' is-checked' : '') + (isEnabled ? '' : ' is-disabled') + '">' +
                '<input type="checkbox" class="aiw-pe-wb-checkbox" data-pe-wb-id="' + escapeHtml(wb.id) + '"' + (checked ? ' checked' : '') + '>' +
                '<span class="aiw-pe-wb-check-box" aria-hidden="true"><i class="fa-solid fa-check"></i></span>' +
                '<div class="aiw-pe-wb-info">' +
                  '<div class="aiw-pe-wb-title-row">' +
                    '<span class="aiw-pe-wb-name">' + escapeHtml(wb.name || '未命名世界书') + '</span>' +
                    (!isEnabled ? '<span class="aiw-wbe-badge is-disabled">已停用</span>' : '') +
                    (isGlobal ? '<span class="aiw-wbe-badge is-global"><i class="fa-solid fa-globe"></i> 全局启用</span>' : '') +
                  '</div>' +
                  '<div class="aiw-pe-wb-sub">' + escapeHtml(subParts.join(' · ')) + '</div>' +
                '</div>' +
              '</label>'
            );
          }).join('') +
        '</div>'
      )
      : (
        '<div class="aiw-pe-wb-empty">' +
          '<i class="fa-solid fa-book-open"></i>' +
          '<span>暂无可绑定的世界书，可前往「设置 → 世界书」新建或导入</span>' +
        '</div>'
      );

    var iconPicks = ICON_CHOICES.map(function(item) {
      var active = d.avatarType !== 'image' && d.avatarValue === item.icon ? ' active' : '';
      return '<button type="button" class="aiw-icon-pick-btn' + active + '" data-pe-icon="' + escapeHtml(item.icon) + '" title="' + escapeHtml(item.label) + '"><i class="' + escapeHtml(item.icon) + '"></i></button>';
    }).join('');

    var imgPicks = AVATAR_IMAGE_CHOICES.map(function(src) {
      var active = d.avatarType === 'image' && d.avatarValue === src ? ' active' : '';
      return '<button type="button" class="aiw-avatar-pick-thumb' + active + '" data-pe-img="' + escapeHtml(src) + '"><img src="' + escapeHtml(src) + '" alt="预设头像"></button>';
    }).join('');

    var styleChips = STYLE_OPTIONS.map(function(opt) {
      var active = d.replyStyle === opt ? ' active' : '';
      return '<button type="button" class="aiw-chip-btn' + active + '" data-pe-style="' + escapeHtml(opt) + '">' + escapeHtml(opt) + '</button>';
    }).join('');

    var detailSegs = DETAIL_OPTIONS.map(function(opt) {
      var active = d.detailLevel === opt ? ' active' : '';
      return '<button type="button" class="aiw-seg-btn' + active + '" data-pe-detail="' + escapeHtml(opt) + '">' + escapeHtml(opt) + '</button>';
    }).join('');

    var userPresetsList = Array.isArray(_ctx.userPresets) ? _ctx.userPresets : [];
    var currentLinkedId = String(d.linkedUserPresetId || '').trim();
    var linkedExists = !currentLinkedId || userPresetsList.some(function(up) { return up.id === currentLinkedId; });
    var effectiveLinkedId = linkedExists ? currentLinkedId : '';
    var userOptsHtml = '<option value="">不关联 USER 预设（默认）</option>' + userPresetsList.map(function(up) {
      var selected = up.id === effectiveLinkedId ? ' selected' : '';
      return '<option value="' + escapeHtml(up.id) + '"' + selected + '>' + escapeHtml(up.charName || up.name || '未命名用户') + '</option>';
    }).join('');

    var isUserEditor = (_ctx.activePresetTab === 'user') || (d && d.category === 'user');
    var pageTitle = isUserEditor ? (isEdit ? '编辑用户预设' : '新建用户预设') : (isEdit ? '编辑角色预设' : '新建角色预设');
    var saveButtonText = isUserEditor ? (isEdit ? '保存修改' : '创建并保存用户预设') : (isEdit ? '保存修改' : '创建并保存角色预设');

    return (
      '<div class="aiw-st-topbar">' +
        '<button type="button" class="aiw-circle-btn" id="aiw-st-sub-back" aria-label="返回角色预设列表">' +
          '<i class="fa-solid fa-arrow-left"></i>' +
        '</button>' +
        '<div class="aiw-st-topbar-title">' + escapeHtml(pageTitle) + '</div>' +
        '<button type="button" class="aiw-st-top-action" id="aiw-pe-save-top">保存</button>' +
      '</div>' +

      '<div class="aiw-st-scroll">' +
        '<div class="aiw-st-card aiw-st-pad">' +
          '<div class="aiw-pe-avatar-header">' +
            '<div id="aiw-pe-avatar-preview">' + formatPresetAvatarHtml(d, 'is-lg') + '</div>' +
            '<div class="aiw-pe-avatar-right">' +
              '<div class="aiw-field-label" style="margin-bottom:6px;">预设头像或图标</div>' +
              '<button type="button" class="aiw-st-btn-secondary aiw-st-btn-sm" id="aiw-pe-custom-img"><i class="fa-regular fa-image"></i> 上传/URL图片</button>' +
            '</div>' +
          '</div>' +
          '<div class="aiw-icon-pick-grid">' + iconPicks + '</div>' +
          '<div class="aiw-avatar-pick-strip" style="margin-top:8px;">' + imgPicks + '</div>' +

        '</div>' +

        '<div class="aiw-st-group-title">' + (isUserEditor ? '用户预设配置' : '角色预设配置') + '</div>' +
        '<div class="aiw-st-card aiw-st-pad">' +
          '<label class="aiw-field-label" for="aiw-pe-char-name">角色姓名 *</label>' +
          '<input type="text" class="aiw-field-input" id="aiw-pe-char-name" maxlength="40" value="' + escapeHtml(d.charName || d.name || '') + '" placeholder="请输入人物姓名">' +

          '<label class="aiw-field-label" for="aiw-pe-personality" style="margin-top:12px;">性格</label>' +
          '<input type="text" class="aiw-field-input" id="aiw-pe-personality" maxlength="100" value="' + escapeHtml(d.personality || '') + '" placeholder="例如温柔、慢热、独立">' +

          '<label class="aiw-field-label" for="aiw-pe-identity" style="margin-top:12px;">身份</label>' +
          '<input type="text" class="aiw-field-input" id="aiw-pe-identity" maxlength="100" value="' + escapeHtml(d.identity || '') + '" placeholder="例如学生、设计师、豪门千金">' +
          (!isUserEditor ? (
            '<label class="aiw-field-label" style="margin-top:14px;">回复风格</label>' +
            '<div class="aiw-chip-grid" id="aiw-pe-style-group">' + styleChips + '</div>' +
            '<input type="text" class="aiw-field-input" id="aiw-pe-style-input" style="margin-top:8px;" maxlength="20" value="' + escapeHtml(d.replyStyle != null ? d.replyStyle : '') + '" placeholder="也可自定义输入回复风格">' +

            '<label class="aiw-field-label" style="margin-top:14px;">回复详细程度</label>' +
            '<div class="aiw-seg-control" id="aiw-pe-detail-group">' + detailSegs + '</div>' +

            '<label class="aiw-field-label" style="margin-top:14px;" for="aiw-pe-linked-user">关联 USER 预设</label>' +
            '<div class="aiw-field-sub" style="font-size:12px; color:var(--aiw-text-muted); margin-bottom:6px;">选择与当前 CHAR 搭配的用户人物，创建聊天时可自动使用。</div>' +
            '<select class="aiw-field-input" id="aiw-pe-linked-user">' + userOptsHtml + '</select>'
          ) : '') +

          '<div class="aiw-st-row aiw-st-row-static" style="padding:14px 0 2px; border-top:1px solid var(--aiw-border); margin-top:14px;">' +
            '<div class="aiw-st-row-col">' +
              '<div class="aiw-st-row-label">设为默认预设</div>' +
              '<div class="aiw-st-row-desc">' + (isUserEditor ? '新建对话时优先使用的用户角色' : '新建对话时优先使用的默认角色') + '</div>' +
            '</div>' +
            '<label class="aiw-switch">' +
              '<input type="checkbox" id="aiw-pe-default"' + (d.isDefault ? ' checked' : '') + '>' +
              '<span class="aiw-switch-track"></span>' +
            '</label>' +
          '</div>' +
        '</div>' +

        (!isUserEditor ? (
          '<div class="aiw-st-group-title">绑定世界书</div>' +
          '<div class="aiw-st-card aiw-st-pad">' +
            '<div class="aiw-field-head">' +
              '<span class="aiw-field-label" style="margin:0;">选择该预设关联的世界书（支持多选）</span>' +
              '<span class="aiw-char-meta" id="aiw-pe-wb-count">已绑定 ' + boundIds.length + ' 本</span>' +
            '</div>' +
            '<div class="aiw-pe-wb-note" id="aiw-pe-wb-note">' +
              (isEdit ? '勾选变化将自动保存；' : '随预设创建一并保存；') +
              (globalWbCount > 0
                ? ('当前另有 ' + globalWbCount + ' 本全局世界书同时生效，重复世界书仅计算一次。')
                : '全局世界书与预设绑定可同时生效，重复世界书仅计算一次。') +
            '</div>' +
            wbChecklistHtml +
          '</div>'
        ) : '') +

        '<div class="aiw-st-group-title">' + (isUserEditor ? '详细人物设定（User Persona）' : '系统提示词（System Prompt）') + '</div>' +
        '<div class="aiw-st-card aiw-st-pad">' +
          '<div class="aiw-field-head">' +
            '<span class="aiw-field-label" style="margin:0;">' + (isUserEditor ? '人物设定编辑器（支持长文本）' : '提示词编辑器（支持长文本）') + '</span>' +
            '<span class="aiw-char-meta" id="aiw-pe-char-count">' + promptText.length + ' 字符</span>' +
          '</div>' +

          '<div class="aiw-editor-tools">' +
            '<button type="button" class="aiw-ed-tool-btn" id="aiw-pe-copy"><i class="fa-regular fa-copy"></i> 复制</button>' +
            '<button type="button" class="aiw-ed-tool-btn" id="aiw-pe-paste"><i class="fa-regular fa-paste"></i> 粘贴</button>' +
            '<button type="button" class="aiw-ed-tool-btn" id="aiw-pe-import"><i class="fa-solid fa-file-import"></i> 导入</button>' +
            '<button type="button" class="aiw-ed-tool-btn" id="aiw-pe-export"><i class="fa-solid fa-arrow-up-from-bracket"></i> 导出</button>' +
            '<button type="button" class="aiw-ed-tool-btn is-danger" id="aiw-pe-clear"><i class="fa-solid fa-eraser"></i> 清空</button>' +
          '</div>' +

          '<textarea class="aiw-field-textarea aiw-prompt-textarea" id="aiw-pe-prompt" rows="9" placeholder="' + escapeHtml(isUserEditor ? '在这里填写你所扮演的人物设定，例如年龄、外貌、性格细节、成长经历、生活习惯、喜好、人物关系及其他补充设定……' : '在这里编写 System Prompt，定义角色背景、思考方式、输出结构与约束规则...') + '">' + escapeHtml(promptText) + '</textarea>' +
        '</div>' +

        '<div class="aiw-st-bottom-bar">' +
          '<button type="button" class="aiw-st-btn-primary aiw-st-btn-block" id="aiw-pe-save-btn">' + escapeHtml(saveButtonText) + '</button>' +
        '</div>' +
      '</div>'
    );
  }

  function openManualPasteModal(onPasteText) {
    var modal = showCustomModal(
      '粘贴文本到提示词',
      '<label class="aiw-field-label">请在下方输入或长按粘贴文本：</label>' +
      '<textarea class="aiw-field-textarea" id="aiw-manual-paste-ta" rows="6" placeholder="在此粘贴提示词文本..."></textarea>',
      '<button type="button" class="aiw-st-btn-secondary" id="aiw-mp-cancel">取消</button>' +
      '<button type="button" class="aiw-st-btn-primary" id="aiw-mp-insert">插入/替换</button>'
    );
    if (!modal) return;
    var ta = modal.querySelector('#aiw-manual-paste-ta');
    setTimeout(function() { try { ta.focus(); } catch (_) {} }, 80);
    modal.querySelector('#aiw-mp-cancel').addEventListener('click', closeModalOverlay);
    modal.querySelector('#aiw-mp-insert').addEventListener('click', function() {
      var val = ta.value;
      closeModalOverlay();
      if (val && typeof onPasteText === 'function') onPasteText(val);
    });
  }

  function bindPresetEditorEvents(layer) {
    var draft = _ctx.editorDraft;
    var previewWrap = layer.querySelector('#aiw-pe-avatar-preview');
    var nameInput = null;
    var descInput = null;
    var styleInput = layer.querySelector('#aiw-pe-style-input');
    var defaultToggle = layer.querySelector('#aiw-pe-default');
    var promptTa = layer.querySelector('#aiw-pe-prompt');
    var charCountEl = layer.querySelector('#aiw-pe-char-count');
    var charNameInput = layer.querySelector('#aiw-pe-char-name');
    var personalityInput = layer.querySelector('#aiw-pe-personality');
    var identityInput = layer.querySelector('#aiw-pe-identity');

    function syncAvatarPreview() {
      previewWrap.innerHTML = formatPresetAvatarHtml(draft, 'is-lg');
      layer.querySelectorAll('[data-pe-icon]').forEach(function(b) {
        b.classList.toggle('active', draft.avatarType !== 'image' && b.getAttribute('data-pe-icon') === draft.avatarValue);
      });
      layer.querySelectorAll('[data-pe-img]').forEach(function(b) {
        b.classList.toggle('active', draft.avatarType === 'image' && b.getAttribute('data-pe-img') === draft.avatarValue);
      });
    }

    function updateCharCount() {
      charCountEl.textContent = promptTa.value.length + ' 字符';
    }

    layer.querySelectorAll('[data-pe-icon]').forEach(function(btn) {
      btn.addEventListener('click', function() {
        draft.avatarType = 'icon';
        draft.avatarValue = btn.getAttribute('data-pe-icon');
        syncAvatarPreview();
      });
    });

    layer.querySelectorAll('[data-pe-img]').forEach(function(btn) {
      btn.addEventListener('click', function() {
        draft.avatarType = 'image';
        draft.avatarValue = btn.getAttribute('data-pe-img');
        syncAvatarPreview();
      });
    });

    layer.querySelector('#aiw-pe-custom-img').addEventListener('click', function() {
      if (typeof global.showImagePicker === 'function') {
        global.showImagePicker(function(url) {
          if (url) {
            draft.avatarType = 'image';
            draft.avatarValue = url;
            syncAvatarPreview();
          }
        });
      } else {
        notifyToast('图片选择器暂不可用');
      }
    });

    layer.querySelectorAll('[data-pe-style]').forEach(function(btn) {
      btn.addEventListener('click', function() {
        var val = btn.getAttribute('data-pe-style');
        draft.replyStyle = val;
        if (styleInput) styleInput.value = val;
        layer.querySelectorAll('[data-pe-style]').forEach(function(b) {
          b.classList.toggle('active', b === btn);
        });
      });
    });

    if (styleInput) {
      styleInput.addEventListener('input', function() {
        draft.replyStyle = styleInput.value;
        layer.querySelectorAll('[data-pe-style]').forEach(function(b) {
          b.classList.toggle('active', b.getAttribute('data-pe-style') === styleInput.value.trim());
        });
      });
    }

    layer.querySelectorAll('[data-pe-detail]').forEach(function(btn) {
      btn.addEventListener('click', function() {
        draft.detailLevel = btn.getAttribute('data-pe-detail');
        layer.querySelectorAll('[data-pe-detail]').forEach(function(b) {
          b.classList.toggle('active', b === btn);
        });
      });
    });

    promptTa.addEventListener('input', updateCharCount);

    // 复制
    layer.querySelector('#aiw-pe-copy').addEventListener('click', function() {
      copyTextSafely(promptTa.value);
    });

    // 粘贴
    layer.querySelector('#aiw-pe-paste').addEventListener('click', async function() {
      var insertIntoPrompt = function(pasted) {
        var start = typeof promptTa.selectionStart === 'number' ? promptTa.selectionStart : promptTa.value.length;
        var end = typeof promptTa.selectionEnd === 'number' ? promptTa.selectionEnd : promptTa.value.length;
        var before = promptTa.value.slice(0, start);
        var after = promptTa.value.slice(end);
        promptTa.value = before + pasted + after;
        updateCharCount();
        notifyToast('已粘贴文本（共 ' + promptTa.value.length + ' 字符）');
      };

      try {
        if (navigator.clipboard && navigator.clipboard.readText) {
          var clip = await navigator.clipboard.readText();
          if (clip) {
            insertIntoPrompt(clip);
            return;
          }
          notifyToast('剪贴板为空，可手动粘贴');
        }
      } catch (_) {}

      openManualPasteModal(insertIntoPrompt);
    });

    // 导入
    layer.querySelector('#aiw-pe-import').addEventListener('click', function() {
      openImportPromptModal('editor', function(parsed) {
        if (parsed.kind === 'preset') {
          var p = parsed.preset;
          if (p.description && !draft.description) draft.description = p.description;
          if (p.replyStyle) {
            draft.replyStyle = p.replyStyle;
            if (styleInput) styleInput.value = p.replyStyle;
          }
          if (p.detailLevel) draft.detailLevel = p.detailLevel;
          var impCharName = p.charName || p.name || '';
          if (charNameInput && impCharName && !charNameInput.value.trim()) charNameInput.value = impCharName;
          if (personalityInput && p.personality && !personalityInput.value.trim()) personalityInput.value = p.personality;
          if (identityInput && p.identity && !identityInput.value.trim()) identityInput.value = p.identity;
          promptTa.value = p.systemPrompt || '';
        } else {
          if (charNameInput && parsed.name && !charNameInput.value.trim()) charNameInput.value = parsed.name;
          promptTa.value = parsed.systemPrompt || '';
        }
        updateCharCount();
        notifyToast('提示词已导入编辑器');
      });
    });

    var wbCountEl = layer.querySelector('#aiw-pe-wb-count');
    var wbCheckboxes = layer.querySelectorAll('[data-pe-wb-id]');

    function collectSelectedWorldBookIds() {
      var ids = [];
      wbCheckboxes.forEach(function(cb) {
        if (cb.checked) {
          var id = cb.getAttribute('data-pe-wb-id');
          if (id && ids.indexOf(id) === -1) ids.push(id);
        }
      });
      return ids;
    }

    wbCheckboxes.forEach(function(cb) {
      cb.addEventListener('change', async function() {
        var rowEl = cb.closest('.aiw-pe-wb-item');
        if (rowEl) rowEl.classList.toggle('is-checked', !!cb.checked);
        var nextIds = collectSelectedWorldBookIds();
        draft.worldBookIds = nextIds;
        if (wbCountEl) {
          wbCountEl.textContent = '已绑定 ' + nextIds.length + ' 本';
        }
        if (_ctx.editingPresetId && S() && typeof S().updatePreset === 'function') {
          try {
            await S().updatePreset(_ctx.editingPresetId, { worldBookIds: nextIds });
            _ctx.presets = await S().listPresets();
            notifyWorkspaceStateChanged();
            dispatchWorldBookUpdated({ action: 'binding', presetId: _ctx.editingPresetId, worldBookIds: nextIds.slice(), presetsUpdated: true });
            if (wbCountEl) {
              wbCountEl.textContent = '已绑定 ' + nextIds.length + ' 本 · 已自动保存';
            }
          } catch (_) {
            notifyToast('保存世界书绑定失败，请稍后重试');
          }
        }
      });
    });

    // 导出
    layer.querySelector('#aiw-pe-export').addEventListener('click', function() {
      var isUserExport = (_ctx.activePresetTab === 'user') || (draft && draft.category === 'user');
      var snapshot = Object.assign({}, draft, {
        category: isUserExport ? 'user' : 'char',
        name: (charNameInput ? charNameInput.value.trim() : '') || draft.charName || draft.name || '未命名角色',
        description: draft.description || '',
        charName: charNameInput ? charNameInput.value.trim() : (draft.charName || ''),
        personality: personalityInput ? personalityInput.value.trim() : (draft.personality || ''),
        identity: identityInput ? identityInput.value.trim() : (draft.identity || ''),
        replyStyle: styleInput ? styleInput.value.trim() : (draft.replyStyle != null ? String(draft.replyStyle).trim() : ''),
        systemPrompt: promptTa.value,
        linkedUserPresetId: isUserExport ? '' : (draft.linkedUserPresetId || ''),
        worldBookIds: isUserExport ? [] : filterValidWorldBookIds(draft.worldBookIds)
      });
      openExportPresetModal(snapshot);
    });

    // 清空
    layer.querySelector('#aiw-pe-clear').addEventListener('click', function() {
      if (!promptTa.value) {
        notifyToast('提示词已为空');
        return;
      }
      if (promptTa.value.length > 20) {
        showConfirmModal('清空提示词', '确定要清空当前编写的系统提示词内容吗？', '确认清空', true, function() {
          promptTa.value = '';
          updateCharCount();
          notifyToast('已清空提示词');
        });
      } else {
        promptTa.value = '';
        updateCharCount();
        notifyToast('已清空提示词');
      }
    });

    // 保存预设
    async function savePresetForm() {
      var charNameVal = charNameInput ? charNameInput.value.trim() : String(draft.charName || draft.name || '').trim();
      if (!charNameVal) {
        notifyToast('请填写角色姓名');
        if (charNameInput) charNameInput.focus();
        return;
      }

      var isUserCategory = (_ctx.activePresetTab === 'user') || (draft && draft.category === 'user');
      var linkedUserSelect = layer.querySelector('#aiw-pe-linked-user');
      var payload = {
        category: isUserCategory ? 'user' : 'char',
        isUser: isUserCategory,
        name: charNameVal,
        avatarType: draft.avatarType,
        avatarValue: draft.avatarValue,
        description: draft.description || '',
        replyStyle: styleInput ? styleInput.value.trim() : (draft.replyStyle != null ? String(draft.replyStyle).trim() : ''),
        detailLevel: draft.detailLevel || '适中',
        charName: charNameVal,
        personality: personalityInput ? personalityInput.value.trim() : (draft.personality || ''),
        identity: identityInput ? identityInput.value.trim() : (draft.identity || ''),
        linkedUserPresetId: isUserCategory ? '' : (linkedUserSelect ? linkedUserSelect.value.trim() : (draft.linkedUserPresetId || '')),
        isDefault: !!(defaultToggle && defaultToggle.checked),
        systemPrompt: promptTa.value,
        worldBookIds: isUserCategory ? [] : filterValidWorldBookIds(draft.worldBookIds)
      };

      if (_ctx.editingPresetId) {
        var updated = await S().updatePreset(_ctx.editingPresetId, payload);
        var freshPreset = updated || (typeof S().getPreset === 'function' ? await S().getPreset(_ctx.editingPresetId) : null);
        if (freshPreset && S() && (typeof S().syncChatsWithUpdatedPreset === 'function' || typeof S().syncDreamStoriesWithUpdatedPreset === 'function')) {
          var pType = freshPreset.category === 'user' ? 'user' : (_ctx.activePresetTab === 'user' ? 'user' : 'char');
          var chatSyncRes = null;
          var dreamSyncRes = null;
          if (typeof S().syncChatsWithUpdatedPreset === 'function') {
            try {
              chatSyncRes = await S().syncChatsWithUpdatedPreset(freshPreset, pType);
            } catch (syncErr) {
              console.warn('[AiWorkspaceSettings] sync chats after update preset error:', syncErr);
            }
          }
          if (typeof S().syncDreamStoriesWithUpdatedPreset === 'function') {
            try {
              dreamSyncRes = await S().syncDreamStoriesWithUpdatedPreset(freshPreset, pType);
            } catch (dreamSyncErr) {
              console.warn('[AiWorkspaceSettings] sync dream stories after update preset error:', dreamSyncErr);
            }
          }
          if (global.dispatchEvent) {
            global.dispatchEvent(new CustomEvent('aiw:preset-updated', {
              detail: { presetId: freshPreset.id, presetType: pType, preset: freshPreset }
            }));
          }
          var syncParts = [];
          if (chatSyncRes && chatSyncRes.updated > 0) {
            syncParts.push(chatSyncRes.updated + ' 个聊天');
          }
          if (dreamSyncRes && dreamSyncRes.updated > 0) {
            syncParts.push(dreamSyncRes.updated + ' 个织梦故事');
          }
          var failParts = [];
          if (chatSyncRes && chatSyncRes.failed > 0) {
            failParts.push('聊天 ' + chatSyncRes.failed);
          }
          if (dreamSyncRes && dreamSyncRes.failed > 0) {
            failParts.push('织梦故事 ' + dreamSyncRes.failed);
          }
          if (syncParts.length > 0 && failParts.length > 0) {
            notifyToast('预设「' + nameVal + '」已更新保存，同步了 ' + syncParts.join('、') + '（部分同步失败: ' + failParts.join('、') + '）');
          } else if (syncParts.length > 0) {
            notifyToast('预设「' + nameVal + '」已更新保存，并同步更新了 ' + syncParts.join('、'));
          } else if (failParts.length > 0) {
            notifyToast('预设「' + nameVal + '」已更新保存（部分同步失败: ' + failParts.join('、') + '）');
          } else {
            notifyToast('预设「' + nameVal + '」已更新保存');
          }
        } else {
          notifyToast('预设「' + nameVal + '」已更新保存');
        }
      } else {
        await S().createPreset(payload);
        notifyToast('已创建预设「' + nameVal + '」');
      }

      _ctx.presets = await S().listPresets('char');
      _ctx.userPresets = await S().listPresets('user');
      notifyWorkspaceStateChanged();
      popView();
    }

    layer.querySelector('#aiw-pe-save-top').addEventListener('click', savePresetForm);
    layer.querySelector('#aiw-pe-save-btn').addEventListener('click', savePresetForm);
  }

  // ===== 视图 5：常规设置 =====
  function renderGeneralHtml() {
    var gen = _ctx.general || {};
    return (
      '<div class="aiw-st-topbar">' +
        '<button type="button" class="aiw-circle-btn" id="aiw-st-sub-back" aria-label="返回设置">' +
          '<i class="fa-solid fa-arrow-left"></i>' +
        '</button>' +
        '<div class="aiw-st-topbar-title">常规设置</div>' +
        '<div class="aiw-st-topbar-spacer"></div>' +
      '</div>' +

      '<div class="aiw-st-scroll">' +
        '<div class="aiw-st-group-title">输入与会话习惯</div>' +
        '<div class="aiw-st-card">' +
          '<div class="aiw-st-row aiw-st-row-static">' +
            '<div class="aiw-st-row-col">' +
              '<div class="aiw-st-row-label">回车键发送消息</div>' +
              '<div class="aiw-st-row-desc">开启后按 Enter 直接发送，Shift+Enter 换行</div>' +
            '</div>' +
            '<label class="aiw-switch">' +
              '<input type="checkbox" id="aiw-gen-enter"' + (gen.enterToSend !== false ? ' checked' : '') + '>' +
              '<span class="aiw-switch-track"></span>' +
            '</label>' +
          '</div>' +
          '<div class="aiw-st-row aiw-st-row-static">' +
            '<div class="aiw-st-row-col">' +
              '<div class="aiw-st-row-label">新对话自动使用默认角色预设</div>' +
              '<div class="aiw-st-row-desc">新建知屿对话时自动展示当前默认角色预设信息</div>' +
            '</div>' +
            '<label class="aiw-switch">' +
              '<input type="checkbox" id="aiw-gen-autopreset"' + (gen.autoUseDefaultPreset !== false ? ' checked' : '') + '>' +
              '<span class="aiw-switch-track"></span>' +
            '</label>' +
          '</div>' +
        '</div>' +

        '<div class="aiw-st-group-title">本地工作空间数据</div>' +
        '<div class="aiw-st-card">' +
          '<button type="button" class="aiw-st-row" id="aiw-gen-export-all">' +
            '<span class="aiw-st-row-icon"><i class="fa-solid fa-download"></i></span>' +
            '<div class="aiw-st-row-col">' +
              '<div class="aiw-st-row-label">导出知屿完整备份</div>' +
              '<div class="aiw-st-row-desc">包含全部对话与消息、记忆数据、预设、世界书及其关联、个性化、接口与模型配置及常规设置</div>' +
            '</div>' +
            '<span class="aiw-st-row-arrow"><i class="fa-solid fa-angle-right"></i></span>' +
          '</button>' +
          '<button type="button" class="aiw-st-row" id="aiw-gen-import-backup">' +
            '<span class="aiw-st-row-icon"><i class="fa-solid fa-file-import"></i></span>' +
            '<div class="aiw-st-row-col">' +
              '<div class="aiw-st-row-label">导入知屿备份</div>' +
              '<div class="aiw-st-row-desc">支持 JSON 文件恢复（合并去重或覆盖恢复，兼容旧版备份，不影响弯弯机其他应用）</div>' +
            '</div>' +
            '<span class="aiw-st-row-arrow"><i class="fa-solid fa-angle-right"></i></span>' +
          '</button>' +
          '<input type="file" id="aiw-gen-import-file" accept=".json,application/json" style="display:none">' +
        '</div>' +

        '<div class="aiw-st-footnote">知屿完整备份包含对话记录、记忆、世界书及接口密钥等本地数据，保存在本地 WanWanDB 数据库中且不影响弯弯机其他应用，导出与恢复前请确认文件来源可靠。</div>' +
      '</div>'
    );
  }

  function formatBackupExportTime(raw) {
    if (!raw) return '未知时间';
    var d = new Date(raw);
    if (isNaN(d.getTime())) return String(raw);
    return d.getFullYear() + '-' +
      String(d.getMonth() + 1).padStart(2, '0') + '-' +
      String(d.getDate()).padStart(2, '0') + ' ' +
      String(d.getHours()).padStart(2, '0') + ':' +
      String(d.getMinutes()).padStart(2, '0');
  }

  function readFileAsUtf8Text(file) {
    if (file && typeof file.text === 'function') {
      return file.text();
    }
    return new Promise(function(resolve, reject) {
      var reader = new FileReader();
      reader.onload = function() {
        resolve(typeof reader.result === 'string' ? reader.result : '');
      };
      reader.onerror = function() {
        reject(reader.error || new Error('读取文件失败'));
      };
      reader.readAsText(file, 'utf-8');
    });
  }

  function buildBackupTagsHtml(summary) {
    var tags = [];
    if (summary.hasProfile) tags.push('账号资料');
    if (summary.hasPersonalization) tags.push('个性化');
    if (summary.hasAppearance) tags.push('外观设置');
    if (summary.hasGeneral) tags.push('常规设置');
    if (summary.hasApiConfig) tags.push('接口与模型配置');
    if (!tags.length) return '';
    return '<div class="aiw-bk-tags">' + tags.map(function(t) {
      return '<span class="aiw-bk-tag">' + escapeHtml(t) + '</span>';
    }).join('') + '</div>';
  }

  function formatBackupImportToast(res) {
    var s = (res && res.stats) || {};
    if (res && res.mode === 'overwrite') {
      return '已完成覆盖恢复（' +
        (s.chatsAdded || 0) + ' 个对话 / ' +
        (s.favoritesAdded || 0) + ' 条收藏 / ' +
        (s.memoriesAdded || 0) + ' 条记忆 / ' +
        (s.presetsAdded || 0) + ' 个预设' +
        (s.apiPresetsAdded ? ' / ' + s.apiPresetsAdded + ' 个 API 预设' : '') + ' / ' +
        (s.worldbooksAdded || 0) + ' 本世界书）';
    }
    var parts = [];
    if (s.chatsAdded) parts.push('新增对话 ' + s.chatsAdded);
    if (s.chatsMerged) parts.push('合并对话 ' + s.chatsMerged);
    if (s.messagesAdded) parts.push('新增消息 ' + s.messagesAdded);
    if (s.favoritesAdded) parts.push('新增收藏 ' + s.favoritesAdded);
    if (s.memoriesAdded) parts.push('新增记忆 ' + s.memoriesAdded);
    if (s.presetsAdded) parts.push('新增预设 ' + s.presetsAdded);
    if (s.apiPresetsAdded) parts.push('新增 API 预设 ' + s.apiPresetsAdded);
    if (s.worldbooksAdded) parts.push('新增世界书 ' + s.worldbooksAdded);
    return parts.length
      ? ('已完成合并导入（' + parts.join('，') + '）')
      : '已完成合并导入（已自动去重，无新增重复项）';
  }

  function bindGeneralEvents(layer) {
    var enterEl = layer.querySelector('#aiw-gen-enter');
    var autoPresetEl = layer.querySelector('#aiw-gen-autopreset');
    var exportAllBtn = layer.querySelector('#aiw-gen-export-all');
    var importBackupBtn = layer.querySelector('#aiw-gen-import-backup');
    var importFileInput = layer.querySelector('#aiw-gen-import-file');
    var isExportingBackup = false;
    var isImportingBackup = false;

    enterEl.addEventListener('change', async function() {
      _ctx.general = await S().saveGeneralSettings({ enterToSend: enterEl.checked });
      notifyWorkspaceStateChanged();
      notifyToast(enterEl.checked ? '已开启回车发送' : '已关闭回车发送');
    });

    autoPresetEl.addEventListener('change', async function() {
      _ctx.general = await S().saveGeneralSettings({ autoUseDefaultPreset: autoPresetEl.checked });
      notifyWorkspaceStateChanged();
      notifyToast(autoPresetEl.checked ? '新对话将显示默认预设' : '已关闭新对话默认预设展示');
    });

    exportAllBtn.addEventListener('click', async function() {
      if (isExportingBackup || isImportingBackup) return;
      var store = S();
      if (!store || typeof store.buildFullBackupJson !== 'function') {
        notifyToast('知屿存储模块尚未就绪，请稍后重试');
        return;
      }
      isExportingBackup = true;
      exportAllBtn.disabled = true;
      try {
        var result = await store.buildFullBackupJson();
        var now = new Date();
        var dateStr = now.getFullYear() + '-' +
          String(now.getMonth() + 1).padStart(2, '0') + '-' +
          String(now.getDate()).padStart(2, '0');
        var filename = 'zhiyu-full-backup-' + dateStr + '.json';
        var ok = downloadTextFile(filename, result.json, 'application/json;charset=utf-8');
        if (ok && result.payload && result.payload.counts) {
          var c = result.payload.counts;
          notifyToast('已导出知屿完整备份（' + c.chats + ' 个对话 / ' + c.memories + ' 条记忆 / ' + c.worldbooks + ' 本世界书）');
        }
      } catch (err) {
        console.warn('[AiWorkspaceSettings] export full backup failed:', err);
        notifyToast('导出知屿完整备份失败，请稍后重试');
      } finally {
        isExportingBackup = false;
        exportAllBtn.disabled = false;
      }
    });

    async function executeBackupImport(rawText, mode) {
      if (isImportingBackup) return false;
      var store = S();
      if (!store || typeof store.importBackupFromJson !== 'function') {
        notifyToast('知屿存储模块尚未就绪，请稍后重试');
        return false;
      }
      isImportingBackup = true;
      if (importBackupBtn) importBackupBtn.disabled = true;
      try {
        var res = await store.importBackupFromJson(rawText, { mode: mode });
        if (!res || !res.ok) {
          notifyToast((res && res.error) || '导入知屿备份失败，原数据已保留');
          return false;
        }
        await refreshAllData();
        var chatIds = (_ctx.chats || []).map(function(c) { return c && c.id; }).filter(Boolean);
        if (_ctx.activeChatId && chatIds.indexOf(_ctx.activeChatId) === -1) {
          _ctx.activeChatId = '';
        }
        if (_ctx.recentSelectedChatId && chatIds.indexOf(_ctx.recentSelectedChatId) === -1) {
          _ctx.recentSelectedChatId = _ctx.activeChatId || '';
        }
        if (_ctx.summarySelectedChatId && chatIds.indexOf(_ctx.summarySelectedChatId) === -1) {
          _ctx.summarySelectedChatId = _ctx.activeChatId || '';
        }
        clearExpiredArchivePreviewState();
        closeModalOverlay();
        notifyWorkspaceStateChanged();
        renderCurrentView();
        notifyToast(formatBackupImportToast(res));
        return true;
      } catch (err) {
        console.warn('[AiWorkspaceSettings] import backup failed:', err);
        notifyToast('导入知屿备份失败，原数据未受影响');
        return false;
      } finally {
        isImportingBackup = false;
        var curBtn = getLayer() && getLayer().querySelector('#aiw-gen-import-backup');
        if (curBtn) curBtn.disabled = false;
      }
    }

    function openImportBackupModeModal(fileName, rawText, parsed) {
      var sum = parsed.summary || {};
      var versionText = parsed.isLegacyBackup ? 'v1 旧版备份' : ('v' + parsed.version + ' 完整备份');
      var countParts = [
        '对话 ' + (sum.chatsCount || 0) + ' 个（' + (sum.messagesCount || 0) + ' 条消息）',
        '收藏 ' + (sum.favoritesCount || 0) + ' 条',
        '记忆 ' + (sum.memoriesCount || 0) + ' 条',
        '预设 ' + (sum.presetsCount || 0) + ' 个',
        '世界书 ' + (sum.worldbooksCount || 0) + ' 本（' + (sum.worldbookEntriesCount || 0) + ' 条词条）'
      ];
      if (sum.apiPresetsCount) {
        countParts.push('API 预设 ' + sum.apiPresetsCount + ' 个');
      }
      var legacyNoteHtml = parsed.isLegacyBackup
        ? '<div class="aiw-bk-legacy-note">检测到旧版（v1）知屿备份，仅包含资料、个性化、外观、常规设置与预设，不含对话/记忆/世界书/接口配置。若选择「覆盖恢复」，将会清空当前未包含的对话、记忆、世界书与专属接口配置；如需保留现有记录请选择「合并导入」。</div>'
        : '';

      var bodyHtml =
        '<div class="aiw-bk-summary">' +
          '<div class="aiw-bk-meta-row">' +
            '<span class="aiw-bk-filename" title="' + escapeHtml(fileName) + '">' + escapeHtml(fileName) + '</span>' +
            '<span>' + escapeHtml(versionText) + '</span>' +
          '</div>' +
          '<div class="aiw-bk-meta-row">' +
            '<span>导出时间</span>' +
            '<span>' + escapeHtml(formatBackupExportTime(parsed.exportedAt)) + '</span>' +
          '</div>' +
          '<div class="aiw-bk-counts">' + escapeHtml(countParts.join(' · ')) + '</div>' +
          buildBackupTagsHtml(sum) +
        '</div>' +
        legacyNoteHtml +
        '<div class="aiw-bk-modes">' +
          '<div class="aiw-bk-mode-item"><strong>合并导入</strong>：保留现有知屿数据，将备份中的对话、消息、记忆、预设与世界书（含关联）合并进来并自动去重；未配置的设置项会由备份补全。</div>' +
          '<div class="aiw-bk-mode-item is-warn"><strong>覆盖恢复</strong>：清空并替换当前全部知屿本地数据（对话、记忆、预设、世界书、设置与专属接口），不影响弯弯机其他应用。</div>' +
        '</div>';

      var footerHtml =
        '<button type="button" class="aiw-st-btn-secondary aiw-st-btn-sm" id="aiw-imp-bk-cancel">取消</button>' +
        '<button type="button" class="aiw-st-btn-primary aiw-st-btn-sm" id="aiw-imp-bk-merge">合并导入</button>' +
        '<button type="button" class="aiw-st-btn-danger aiw-st-btn-sm" id="aiw-imp-bk-overwrite">覆盖恢复</button>';

      var modal = showCustomModal('导入知屿备份', bodyHtml, footerHtml);
      if (!modal) return;
      var footEl = modal.querySelector('.aiw-st-modal-foot');
      if (footEl) footEl.classList.add('aiw-bk-modal-foot');

      var cancelBtn = modal.querySelector('#aiw-imp-bk-cancel');
      var mergeBtn = modal.querySelector('#aiw-imp-bk-merge');
      var overwriteBtn = modal.querySelector('#aiw-imp-bk-overwrite');

      if (cancelBtn) cancelBtn.addEventListener('click', closeModalOverlay);

      if (mergeBtn) {
        mergeBtn.addEventListener('click', async function() {
          mergeBtn.disabled = true;
          if (overwriteBtn) overwriteBtn.disabled = true;
          mergeBtn.textContent = '导入中...';
          var ok = await executeBackupImport(rawText, 'merge');
          if (!ok && modal.parentNode) {
            mergeBtn.disabled = false;
            if (overwriteBtn) overwriteBtn.disabled = false;
            mergeBtn.textContent = '合并导入';
          }
        });
      }

      if (overwriteBtn) {
        overwriteBtn.addEventListener('click', function() {
          var warnText = '确定要使用「' + fileName + '」覆盖当前全部知屿数据吗？此操作会替换知屿现有的对话记录、记忆、预设、世界书及配置（不影响弯弯机其他应用的数据），且覆盖后无法撤销。';
          if (parsed.isLegacyBackup) {
            warnText = '当前选择的是旧版（v1）备份，不包含对话、记忆、世界书和接口配置。覆盖恢复将清空这些现有知屿数据，仅恢复旧版设置与预设（不影响弯弯机其他应用）。确定继续吗？';
          }
          showConfirmModal('确认覆盖恢复', warnText, '确认覆盖恢复', true, async function() {
            await executeBackupImport(rawText, 'overwrite');
          });
        });
      }
    }

    if (importBackupBtn && importFileInput) {
      importBackupBtn.addEventListener('click', function() {
        if (isExportingBackup || isImportingBackup) return;
        importFileInput.value = '';
        importFileInput.click();
      });

      importFileInput.addEventListener('change', async function() {
        var file = importFileInput.files && importFileInput.files[0];
        importFileInput.value = '';
        if (!file) return;
        var store = S();
        if (!store || typeof store.parseFullBackupJson !== 'function') {
          notifyToast('知屿存储模块尚未就绪，请稍后重试');
          return;
        }
        try {
          var rawText = await readFileAsUtf8Text(file);
          var parsed = store.parseFullBackupJson(rawText);
          if (!parsed || !parsed.ok) {
            notifyToast((parsed && parsed.error) || '备份文件校验失败，原数据未更改');
            return;
          }
          openImportBackupModeModal(file.name || 'backup.json', rawText, parsed);
        } catch (err) {
          console.warn('[AiWorkspaceSettings] read backup file failed:', err);
          notifyToast('读取备份文件失败，请确认选择的是有效的 JSON 文件');
        }
      });
    }
  }

  // ===== 视图 6：知屿专属 API 配置 =====
  function formatTempReadout(val, fallback) {
    var num = Number(val);
    if (!Number.isFinite(num)) num = fallback !== undefined ? fallback : 0.7;
    return num.toFixed(2).replace(/0+$/, '').replace(/\.$/, '');
  }

  function getDefaultAuxApiConfig() {
    return {
      enabled: false,
      baseUrl: '',
      apiKey: '',
      model: '',
      fetchedModels: [],
      temperature: 0.3,
      useForTitle: false,
      useForMemory: false,
      updatedAt: 0,
      complete: false
    };
  }

  function buildAuxApiHeaderState(auxCfg) {
    var c = auxCfg && typeof auxCfg === 'object' ? auxCfg : getDefaultAuxApiConfig();
    var tasks = [];
    if (c.useForTitle) tasks.push('自动生成聊天标题');
    if (c.useForMemory) tasks.push('自动总结记忆');
    if (c.enabled && c.complete) {
      return {
        tagText: '已启用',
        tagClass: 'is-active',
        descText: '模型：' + c.model + (tasks.length ? ' · ' + tasks.join('、') : ' · 尚未分配任务')
      };
    }
    if (c.enabled && !c.complete) {
      return {
        tagText: '待完善',
        tagClass: 'is-warn',
        descText: '已开启开关，请填写完整的 Base URL、API Key 与模型名称'
      };
    }
    if (c.complete) {
      return {
        tagText: '未启用',
        tagClass: '',
        descText: '已保存配置（' + c.model + '），点击展开启用'
      };
    }
    return {
      tagText: '未启用',
      tagClass: '',
      descText: '用于聊天标题、记忆总结等轻量后台任务，点击展开配置'
    };
  }

  function buildApiPresetOptionsHtml(apiPresets, selectedId) {
    var list = Array.isArray(apiPresets) ? apiPresets : [];
    var activeId = String(selectedId || '').trim();
    return '<option value="">选择预设...</option>' + list.map(function(p) {
      if (!p || !p.id || !p.name) return '';
      var isSel = activeId && p.id === activeId ? ' selected' : '';
      return '<option value="' + escapeHtml(p.id) + '"' + isSel + '>' + escapeHtml(p.name) + '</option>';
    }).join('');
  }

  function renderCustomApiHtml() {
    var cfg = _ctx.customApi || { baseUrl: '', apiKey: '', model: '', fetchedModels: [], temperature: 0.7, complete: false };
    var models = Array.isArray(cfg.fetchedModels) ? cfg.fetchedModels.slice() : [];
    if (cfg.model && models.indexOf(cfg.model) === -1) {
      models.unshift(cfg.model);
    }
    var hasPartial = !cfg.complete && !!(cfg.baseUrl || cfg.apiKey || cfg.model);
    var statusBannerClass = cfg.complete ? 'is-custom' : (hasPartial ? 'is-partial' : 'is-primary');
    var statusTitle = cfg.complete
      ? '已启用知屿专属 API'
      : (hasPartial ? '专属 API 未配置完整（当前回退主 API）' : '未配置专属 API（当前使用弯弯机主 API）');
    var statusDesc = cfg.complete
      ? '知屿将严格优先使用下方专属接口；若请求失败会明确报错，不会偷偷切换回主 API，也不影响弯弯机其他应用。'
      : '只有 Base URL、API Key 与模型名称三项均填写完整后才会启用专属 API；留空或不完整时自动使用弯弯机现有主 API。';

    var modelOptionsHtml = '<option value="">拉取后选择模型</option>' + models.map(function(m) {
      var selected = cfg.model === m ? ' selected' : '';
      return '<option value="' + escapeHtml(m) + '"' + selected + '>' + escapeHtml(m) + '</option>';
    }).join('');

    var apiPresetOptionsHtml = buildApiPresetOptionsHtml(_ctx.apiPresets, _ctx.selectedApiPresetId);

    var auxCfg = _ctx.auxApi || getDefaultAuxApiConfig();
    var auxModels = Array.isArray(auxCfg.fetchedModels) ? auxCfg.fetchedModels.slice() : [];
    if (auxCfg.model && auxModels.indexOf(auxCfg.model) === -1) {
      auxModels.unshift(auxCfg.model);
    }
    var auxModelOptionsHtml = '<option value="">拉取后选择模型</option>' + auxModels.map(function(m) {
      var selected = auxCfg.model === m ? ' selected' : '';
      return '<option value="' + escapeHtml(m) + '"' + selected + '>' + escapeHtml(m) + '</option>';
    }).join('');
    var auxHeaderState = buildAuxApiHeaderState(auxCfg);
    var auxOpen = !!_ctx.auxApiPanelOpen;
    var auxEnabled = auxCfg.enabled === true;
    var auxTaskDisabledAttr = auxEnabled ? '' : ' disabled';
    var auxTaskDisabledCls = auxEnabled ? '' : ' is-disabled';

    return (
      '<div class="aiw-st-topbar">' +
        '<button type="button" class="aiw-circle-btn" id="aiw-st-sub-back" aria-label="返回设置">' +
          '<i class="fa-solid fa-arrow-left"></i>' +
        '</button>' +
        '<div class="aiw-st-topbar-title">知屿专属 API</div>' +
        '<button type="button" class="aiw-st-top-action" id="aiw-api-save-top">保存</button>' +
      '</div>' +

      '<div class="aiw-st-scroll">' +
        '<div class="aiw-st-group-title aiw-api-section-title">主 API</div>' +
        '<div class="aiw-api-status-banner ' + statusBannerClass + '" id="aiw-api-status-banner">' +
          '<div class="aiw-api-status-title"><i class="fa-solid fa-circle-info"></i> ' + escapeHtml(statusTitle) + '</div>' +
          '<div class="aiw-api-status-desc">' + escapeHtml(statusDesc) + '</div>' +
        '</div>' +

        '<div class="aiw-st-card aiw-st-pad">' +
          '<div class="aiw-api-preset-bar">' +
            '<select class="aiw-field-input aiw-api-preset-select" id="aiw-api-preset-select" aria-label="选择 API 配置预设">' +
              apiPresetOptionsHtml +
            '</select>' +
            '<button type="button" class="aiw-st-btn-secondary aiw-st-btn-sm aiw-api-preset-btn" id="aiw-api-preset-save">存预设</button>' +
            '<button type="button" class="aiw-st-btn-secondary aiw-st-btn-sm aiw-btn-text-danger aiw-api-preset-btn" id="aiw-api-preset-delete">删除</button>' +
          '</div>' +

          '<label class="aiw-field-label" for="aiw-api-base-url">Base URL</label>' +
          '<input type="url" class="aiw-field-input" id="aiw-api-base-url" autocomplete="off" spellcheck="false" value="' + escapeHtml(cfg.baseUrl || '') + '" placeholder="https://api.openai.com/v1">' +

          '<label class="aiw-field-label" for="aiw-api-key" style="margin-top:14px;">API Key</label>' +
          '<div class="aiw-api-key-row">' +
            '<input type="password" class="aiw-field-input" id="aiw-api-key" autocomplete="off" spellcheck="false" placeholder="sk-...">' +
            '<button type="button" class="aiw-st-btn-secondary aiw-st-btn-sm" id="aiw-api-toggle-key">显示</button>' +
          '</div>' +

          '<label class="aiw-field-label" for="aiw-api-model-input" style="margin-top:14px;">模型名称（支持手动输入）</label>' +
          '<input type="text" class="aiw-field-input" id="aiw-api-model-input" autocomplete="off" spellcheck="false" value="' + escapeHtml(cfg.model || '') + '" placeholder="手动输入模型名，例如 gpt-4o-mini">' +

          '<label class="aiw-field-label" for="aiw-api-model-select" style="margin-top:14px;">拉取模型列表</label>' +
          '<div class="aiw-api-model-row">' +
            '<select class="aiw-field-input aiw-api-select" id="aiw-api-model-select">' + modelOptionsHtml + '</select>' +
            '<button type="button" class="aiw-st-btn-secondary aiw-st-btn-sm" id="aiw-api-fetch-models">' +
              '<i class="fa-solid fa-arrows-rotate"></i> 获取' +
            '</button>' +
          '</div>' +

          '<div class="aiw-api-temp-block">' +
            '<div class="aiw-field-head" style="margin-bottom:4px;">' +
              '<label class="aiw-field-label" for="aiw-api-temp" style="margin:0;">温度调节（Temperature）</label>' +
              '<span class="aiw-api-temp-val" id="aiw-api-temp-val">' + escapeHtml(formatTempReadout(cfg.temperature, 0.7)) + '</span>' +
            '</div>' +
            '<input type="range" class="aiw-range-slider" id="aiw-api-temp" min="0" max="2" step="0.05" value="' + escapeHtml(String(cfg.temperature != null ? cfg.temperature : 0.7)) + '">' +
            '<div class="aiw-api-temp-hints"><span>0.0 严谨稳定</span><span>1.0 均衡自然</span><span>2.0 发散创意</span></div>' +
          '</div>' +

          '<div class="aiw-api-actions-row">' +
            '<button type="button" class="aiw-st-btn-secondary" id="aiw-api-test-btn">' +
              '<i class="fa-solid fa-plug-circle-check"></i> 连接测试' +
            '</button>' +
            '<button type="button" class="aiw-st-btn-primary" id="aiw-api-save-btn">' +
              '<i class="fa-solid fa-check"></i> 保存配置' +
            '</button>' +
          '</div>' +
        '</div>' +

        '<div class="aiw-st-bottom-bar">' +
          '<button type="button" class="aiw-st-btn-secondary aiw-st-btn-block aiw-btn-text-danger" id="aiw-api-clear-btn">' +
            '<i class="fa-regular fa-trash-can"></i> 清空知屿专属配置（切回主 API）' +
          '</button>' +
        '</div>' +

        '<div class="aiw-st-group-title aiw-aux-api-section-title">副 API</div>' +
        '<div class="aiw-st-card aiw-aux-api-card" id="aiw-aux-api-card">' +
          '<button type="button" class="aiw-st-row aiw-aux-api-header" id="aiw-aux-api-toggle" aria-expanded="' + (auxOpen ? 'true' : 'false') + '" aria-controls="aiw-aux-api-body">' +
            '<span class="aiw-st-row-icon"><i class="fa-solid fa-microchip"></i></span>' +
            '<div class="aiw-st-row-col">' +
              '<div class="aiw-st-row-label">副 API 配置</div>' +
              '<div class="aiw-st-row-desc" id="aiw-aux-api-summary">' + escapeHtml(auxHeaderState.descText) + '</div>' +
            '</div>' +
            '<span class="aiw-st-row-tag aiw-aux-api-tag' + (auxHeaderState.tagClass ? ' ' + auxHeaderState.tagClass : '') + '" id="aiw-aux-api-status-tag">' + escapeHtml(auxHeaderState.tagText) + '</span>' +
            '<span class="aiw-st-row-arrow"><i class="fa-solid fa-angle-' + (auxOpen ? 'up' : 'down') + '" id="aiw-aux-api-arrow"></i></span>' +
          '</button>' +

          '<div class="aiw-aux-api-body" id="aiw-aux-api-body"' + (auxOpen ? '' : ' hidden') + '>' +
            '<div class="aiw-aux-api-switch-row">' +
              '<div class="aiw-st-row-col">' +
                '<div class="aiw-st-row-label">启用副 API</div>' +
                '<div class="aiw-st-row-desc">开启后可为指定后台任务分配独立的副 API</div>' +
              '</div>' +
              '<label class="aiw-switch">' +
                '<input type="checkbox" id="aiw-aux-api-enabled"' + (auxEnabled ? ' checked' : '') + '>' +
                '<span class="aiw-switch-track"></span>' +
              '</label>' +
            '</div>' +

            '<label class="aiw-field-label" for="aiw-aux-api-base-url" style="margin-top:14px;">Base URL</label>' +
            '<input type="url" class="aiw-field-input" id="aiw-aux-api-base-url" autocomplete="off" spellcheck="false" value="' + escapeHtml(auxCfg.baseUrl || '') + '" placeholder="https://api.openai.com/v1">' +

            '<label class="aiw-field-label" for="aiw-aux-api-key" style="margin-top:14px;">API Key</label>' +
            '<div class="aiw-api-key-row">' +
              '<input type="password" class="aiw-field-input" id="aiw-aux-api-key" autocomplete="off" spellcheck="false" placeholder="sk-...">' +
              '<button type="button" class="aiw-st-btn-secondary aiw-st-btn-sm" id="aiw-aux-api-toggle-key">显示</button>' +
            '</div>' +

            '<label class="aiw-field-label" for="aiw-aux-api-model-input" style="margin-top:14px;">模型名称（支持手动输入）</label>' +
            '<input type="text" class="aiw-field-input" id="aiw-aux-api-model-input" autocomplete="off" spellcheck="false" value="' + escapeHtml(auxCfg.model || '') + '" placeholder="手动输入模型名，例如 gpt-4o-mini">' +

            '<label class="aiw-field-label" for="aiw-aux-api-model-select" style="margin-top:14px;">拉取模型列表</label>' +
            '<div class="aiw-api-model-row">' +
              '<select class="aiw-field-input aiw-api-select" id="aiw-aux-api-model-select">' + auxModelOptionsHtml + '</select>' +
              '<button type="button" class="aiw-st-btn-secondary aiw-st-btn-sm" id="aiw-aux-api-fetch-models">' +
                '<i class="fa-solid fa-arrows-rotate"></i> 获取' +
              '</button>' +
            '</div>' +

            '<div class="aiw-api-temp-block">' +
              '<div class="aiw-field-head" style="margin-bottom:4px;">' +
                '<label class="aiw-field-label" for="aiw-aux-api-temp" style="margin:0;">温度调节（Temperature）</label>' +
                '<span class="aiw-api-temp-val" id="aiw-aux-api-temp-val">' + escapeHtml(formatTempReadout(auxCfg.temperature, 0.3)) + '</span>' +
              '</div>' +
              '<input type="range" class="aiw-range-slider" id="aiw-aux-api-temp" min="0" max="2" step="0.05" value="' + escapeHtml(String(auxCfg.temperature != null ? auxCfg.temperature : 0.3)) + '">' +
              '<div class="aiw-api-temp-hints"><span>0.0 严谨稳定</span><span>1.0 均衡自然</span><span>2.0 发散创意</span></div>' +
            '</div>' +

            '<div class="aiw-aux-tasks-block">' +
              '<div class="aiw-aux-tasks-head">' +
                '<div class="aiw-field-label" style="margin:0;">副 API 工作分配</div>' +
                '<div class="aiw-aux-tasks-hint" id="aiw-aux-tasks-hint">' +
                  escapeHtml(auxEnabled ? '可单独开启或同时开启下方任务开关' : '副 API 未启用时将保留已保存的任务状态但不生效，开启上方总开关后可调整') +
                '</div>' +
              '</div>' +

              '<div class="aiw-aux-task-row' + auxTaskDisabledCls + '" id="aiw-aux-task-row-title">' +
                '<div class="aiw-st-row-col">' +
                  '<div class="aiw-st-row-label">自动生成聊天标题</div>' +
                  '<div class="aiw-st-row-desc">新对话首轮回复后自动生成简洁聊天标题</div>' +
                '</div>' +
                '<label class="aiw-switch' + auxTaskDisabledCls + '">' +
                  '<input type="checkbox" id="aiw-aux-api-use-title"' + (auxCfg.useForTitle ? ' checked' : '') + auxTaskDisabledAttr + '>' +
                  '<span class="aiw-switch-track"></span>' +
                '</label>' +
              '</div>' +

              '<div class="aiw-aux-task-row' + auxTaskDisabledCls + '" id="aiw-aux-task-row-memory">' +
                '<div class="aiw-st-row-col">' +
                  '<div class="aiw-st-row-label">自动总结记忆</div>' +
                  '<div class="aiw-st-row-desc">自动总结和整理长期记忆（不影响短期摘要专用 API）</div>' +
                '</div>' +
                '<label class="aiw-switch' + auxTaskDisabledCls + '">' +
                  '<input type="checkbox" id="aiw-aux-api-use-memory"' + (auxCfg.useForMemory ? ' checked' : '') + auxTaskDisabledAttr + '>' +
                  '<span class="aiw-switch-track"></span>' +
                '</label>' +
              '</div>' +
            '</div>' +

            '<div class="aiw-api-actions-row aiw-aux-api-actions-row">' +
              '<button type="button" class="aiw-st-btn-secondary" id="aiw-aux-api-test-btn">' +
                '<i class="fa-solid fa-plug-circle-check"></i> 连接测试' +
              '</button>' +
              '<button type="button" class="aiw-st-btn-primary" id="aiw-aux-api-save-btn">' +
                '<i class="fa-solid fa-check"></i> 保存副 API 配置' +
              '</button>' +
            '</div>' +

            '<div class="aiw-aux-api-clear-wrap">' +
              '<button type="button" class="aiw-st-btn-secondary aiw-st-btn-block aiw-btn-text-danger" id="aiw-aux-api-clear-btn">' +
                '<i class="fa-regular fa-trash-can"></i> 清空副 API 配置' +
              '</button>' +
            '</div>' +
          '</div>' +
        '</div>' +

        '<div class="aiw-st-footnote">说明：此处的主 API 与副 API 配置仅作用于「知屿」并相互独立存储，绝不会写入或改动弯弯机主设置中的全局 API 与短期摘要专用 API。</div>' +
      '</div>'
    );
  }

  function bindCustomApiEvents(layer) {
    var presetSelect = layer.querySelector('#aiw-api-preset-select');
    var savePresetBtn = layer.querySelector('#aiw-api-preset-save');
    var delPresetBtn = layer.querySelector('#aiw-api-preset-delete');
    var urlInput = layer.querySelector('#aiw-api-base-url');
    var keyInput = layer.querySelector('#aiw-api-key');
    var toggleKeyBtn = layer.querySelector('#aiw-api-toggle-key');
    var modelInput = layer.querySelector('#aiw-api-model-input');
    var modelSelect = layer.querySelector('#aiw-api-model-select');
    var fetchBtn = layer.querySelector('#aiw-api-fetch-models');
    var tempSlider = layer.querySelector('#aiw-api-temp');
    var tempValEl = layer.querySelector('#aiw-api-temp-val');
    var testBtn = layer.querySelector('#aiw-api-test-btn');
    var saveBtn = layer.querySelector('#aiw-api-save-btn');
    var saveTopBtn = layer.querySelector('#aiw-api-save-top');
    var clearBtn = layer.querySelector('#aiw-api-clear-btn');

    if (keyInput && _ctx.customApi && _ctx.customApi.apiKey) {
      keyInput.value = String(_ctx.customApi.apiKey);
    }

    var fetchedList = (_ctx.customApi && Array.isArray(_ctx.customApi.fetchedModels))
      ? _ctx.customApi.fetchedModels.slice()
      : [];

    function readFormDraft() {
      return {
        baseUrl: S().normalizeBaseUrl(urlInput.value),
        apiKey: String(keyInput.value || '').trim(),
        model: String(modelInput.value || (modelSelect && modelSelect.value) || '').trim(),
        temperature: S().normalizeTemperature(tempSlider.value, 0.7),
        fetchedModels: fetchedList
      };
    }

    function refreshPresetDropdown(selectedId) {
      if (!presetSelect) return;
      presetSelect.innerHTML = buildApiPresetOptionsHtml(_ctx.apiPresets, selectedId);
      presetSelect.value = selectedId || '';
    }

    function getPresetMissingFields(draft) {
      var missing = [];
      if (!draft.baseUrl) missing.push('Base URL');
      if (!draft.apiKey) missing.push('API Key');
      if (!draft.model) missing.push('模型名称');
      return missing;
    }

    function syncDropdownOptions(models, currentModel) {
      var list = Array.isArray(models) ? models.slice() : [];
      if (currentModel && list.indexOf(currentModel) === -1) {
        list.unshift(currentModel);
      }
      modelSelect.innerHTML = '<option value="">拉取后选择模型</option>' + list.map(function(m) {
        return '<option value="' + escapeHtml(m) + '">' + escapeHtml(m) + '</option>';
      }).join('');
      if (currentModel) {
        modelSelect.value = currentModel;
      }
    }

    if (presetSelect) {
      presetSelect.addEventListener('change', function() {
        var selectedId = String(presetSelect.value || '').trim();
        _ctx.selectedApiPresetId = selectedId;
        if (!selectedId) return;
        var preset = (_ctx.apiPresets || []).find(function(item) {
          return item && item.id === selectedId;
        });
        if (!preset) return;

        urlInput.value = preset.baseUrl || '';
        keyInput.value = preset.apiKey || '';
        // 切换预设时强制保持掩码显示，避免密钥意外明文暴露
        keyInput.type = 'password';
        toggleKeyBtn.textContent = '显示';
        modelInput.value = preset.model || '';
        fetchedList = Array.isArray(preset.fetchedModels) ? preset.fetchedModels.slice() : [];
        syncDropdownOptions(fetchedList, preset.model || '');
        if (preset.temperature !== undefined && preset.temperature !== null) {
          var nextTemp = S().normalizeTemperature(preset.temperature, 0.7);
          tempSlider.value = String(nextTemp);
          tempValEl.textContent = formatTempReadout(nextTemp);
        }
        notifyToast('已加载预设：' + preset.name);
      });
    }

    if (savePresetBtn) {
      savePresetBtn.addEventListener('click', function() {
        var draft = readFormDraft();
        var missing = getPresetMissingFields(draft);
        if (missing.length) {
          notifyToast('请先填写' + missing.join('、') + '后再存预设');
          return;
        }
        var modal = showCustomModal(
          '保存预设',
          '<label class="aiw-field-label" for="aiw-api-preset-name-input">预设名称</label>' +
          '<input type="text" class="aiw-field-input" id="aiw-api-preset-name-input" maxlength="60" autocomplete="off" spellcheck="false" placeholder="输入预设名称">',
          '<button type="button" class="aiw-st-btn-secondary aiw-st-btn-sm" id="aiw-api-preset-cancel">取消</button>' +
          '<button type="button" class="aiw-st-btn-primary aiw-st-btn-sm" id="aiw-api-preset-confirm">确定</button>'
        );
        if (!modal) return;
        var nameInput = modal.querySelector('#aiw-api-preset-name-input');
        var cancelBtn = modal.querySelector('#aiw-api-preset-cancel');
        var confirmBtn = modal.querySelector('#aiw-api-preset-confirm');
        if (nameInput) {
          setTimeout(function() { nameInput.focus(); }, 20);
          nameInput.addEventListener('keydown', function(ev) {
            if (ev.key === 'Enter') {
              ev.preventDefault();
              if (confirmBtn) confirmBtn.click();
            }
          });
        }
        if (cancelBtn) cancelBtn.addEventListener('click', closeModalOverlay);
        if (confirmBtn) {
          confirmBtn.addEventListener('click', async function() {
            var presetName = String((nameInput && nameInput.value) || '').trim();
            if (!presetName) {
              notifyToast('请输入预设名称');
              if (nameInput) nameInput.focus();
              return;
            }
            var latestDraft = readFormDraft();
            var latestMissing = getPresetMissingFields(latestDraft);
            if (latestMissing.length) {
              notifyToast('请先填写' + latestMissing.join('、'));
              closeModalOverlay();
              return;
            }
            confirmBtn.disabled = true;
            try {
              var saved = await S().saveApiPreset({
                name: presetName,
                baseUrl: latestDraft.baseUrl,
                apiKey: latestDraft.apiKey,
                model: latestDraft.model,
                temperature: latestDraft.temperature,
                fetchedModels: latestDraft.fetchedModels
              });
              _ctx.apiPresets = await S().listApiPresets();
              _ctx.selectedApiPresetId = saved.id;
              refreshPresetDropdown(saved.id);
              closeModalOverlay();
              notifyToast('预设已保存：' + saved.name);
            } catch (err) {
              confirmBtn.disabled = false;
              notifyToast((err && err.message) || '预设保存失败');
            }
          });
        }
      });
    }

    if (delPresetBtn) {
      delPresetBtn.addEventListener('click', function() {
        var selectedId = String((presetSelect && presetSelect.value) || '').trim();
        if (!selectedId) {
          notifyToast('请先选择预设');
          return;
        }
        var targetPreset = (_ctx.apiPresets || []).find(function(item) {
          return item && item.id === selectedId;
        });
        var targetName = (targetPreset && targetPreset.name) || '该预设';
        showConfirmModal(
          '删除预设',
          '确定要删除 API 预设「' + targetName + '」吗？删除后无法恢复。',
          '确认删除',
          true,
          async function() {
            await S().deleteApiPreset(selectedId);
            _ctx.apiPresets = await S().listApiPresets();
            _ctx.selectedApiPresetId = '';
            refreshPresetDropdown('');
            notifyToast('预设已删除');
          }
        );
      });
    }

    toggleKeyBtn.addEventListener('click', function() {
      var showing = keyInput.type === 'text';
      keyInput.type = showing ? 'password' : 'text';
      toggleKeyBtn.textContent = showing ? '显示' : '隐藏';
    });

    tempSlider.addEventListener('input', function() {
      tempValEl.textContent = formatTempReadout(tempSlider.value);
    });

    modelSelect.addEventListener('change', function() {
      if (modelSelect.value) {
        modelInput.value = modelSelect.value;
      }
    });

    modelInput.addEventListener('input', function() {
      var v = modelInput.value.trim();
      for (var i = 0; i < modelSelect.options.length; i++) {
        if (modelSelect.options[i].value === v) {
          modelSelect.value = v;
          return;
        }
      }
      modelSelect.value = '';
    });

    fetchBtn.addEventListener('click', async function() {
      var draft = readFormDraft();
      if (!AI() || typeof AI().fetchModels !== 'function') {
        notifyToast('AI 引擎模块未就绪');
        return;
      }
      var prevHtml = fetchBtn.innerHTML;
      fetchBtn.disabled = true;
      fetchBtn.textContent = '获取中...';
      try {
        var models = await AI().fetchModels({ url: draft.baseUrl, key: draft.apiKey });
        fetchedList = models.slice();
        if (!modelInput.value.trim() && models.length) {
          modelInput.value = models[0];
        }
        syncDropdownOptions(fetchedList, modelInput.value.trim());
        notifyToast('已拉取 ' + models.length + ' 个模型');
      } catch (err) {
        var msg = (err && err.message) || '获取模型失败';
        if (err && err.hint) msg += '（' + err.hint + '）';
        notifyToast(msg);
      } finally {
        fetchBtn.disabled = false;
        fetchBtn.innerHTML = prevHtml;
      }
    });

    testBtn.addEventListener('click', async function() {
      var draft = readFormDraft();
      if (!AI() || typeof AI().testConnection !== 'function') {
        notifyToast('AI 引擎模块未就绪');
        return;
      }
      var prevHtml = testBtn.innerHTML;
      testBtn.disabled = true;
      testBtn.textContent = '测试中...';
      try {
        var res = await AI().testConnection({
          url: draft.baseUrl,
          key: draft.apiKey,
          model: draft.model,
          temperature: draft.temperature
        });
        showCustomModal(
          '专属 API 连接成功',
          '<p class="aiw-st-modal-msg">模型 <strong>' + escapeHtml(res.model) + '</strong> 响应正常（耗时 ' + res.durationMs + ' ms）。</p>' +
          '<div class="aiw-api-test-reply">' + escapeHtml(res.reply) + '</div>',
          '<button type="button" class="aiw-st-btn-primary" id="aiw-api-test-ok">我知道了</button>'
        );
      } catch (err) {
        var errMsg = (err && err.message) || '连接测试失败';
        var hintHtml = err && err.hint
          ? '<div class="aiw-api-test-hint">' + escapeHtml(err.hint) + '</div>'
          : '';
        showCustomModal(
          '专属 API 连接失败',
          '<p class="aiw-st-modal-msg" style="color:#ef4444;">' + escapeHtml(errMsg) + '</p>' + hintHtml,
          '<button type="button" class="aiw-st-btn-primary" id="aiw-api-test-ok">我知道了</button>'
        );
      } finally {
        testBtn.disabled = false;
        testBtn.innerHTML = prevHtml;
        var okBtn = layer.querySelector('#aiw-api-test-ok');
        if (okBtn) okBtn.addEventListener('click', closeModalOverlay);
      }
    });

    async function doSaveCustomApi() {
      var draft = readFormDraft();
      var hasAny = !!(draft.baseUrl || draft.apiKey || draft.model);
      var isComplete = S().isCustomApiComplete(draft);

      _ctx.customApi = await S().saveCustomApiConfig(draft);
      if (_ctx.customApi.complete && _ctx.customApi.model) {
        await S().saveSelectedModel(_ctx.customApi.model);
      }
      if (AI() && typeof AI().resolveEffectiveApiConfig === 'function') {
        _ctx.effectiveApi = await AI().resolveEffectiveApiConfig();
      }
      notifyWorkspaceStateChanged();
      renderCurrentView();

      if (isComplete) {
        notifyToast('知屿专属 API 已保存并启用');
      } else if (hasAny) {
        notifyToast('已保存草稿（因未填完整，当前仍使用弯弯机主 API）');
      } else {
        notifyToast('已保存，当前使用弯弯机主 API');
      }
    }

    saveBtn.addEventListener('click', doSaveCustomApi);
    saveTopBtn.addEventListener('click', doSaveCustomApi);

    var okBtn = null;
    clearBtn.addEventListener('click', function() {
      showConfirmModal(
        '清空专属 API 配置',
        '确定要清空知屿专属 API 配置吗？清空后知屿将自动使用弯弯机现有的主 API，不会影响主设置。',
        '确认清空',
        true,
        async function() {
          _ctx.customApi = await S().clearCustomApiConfig();
          _ctx.selectedApiPresetId = '';
          await S().saveSelectedModel('');
          if (AI() && typeof AI().resolveEffectiveApiConfig === 'function') {
            _ctx.effectiveApi = await AI().resolveEffectiveApiConfig();
          }
          notifyWorkspaceStateChanged();
          renderCurrentView();
          notifyToast('已清空知屿专属 API，已切回主 API');
        }
      );
    });
    void okBtn;

    // ===== 副 API 配置区域事件绑定（独立存储 aiw_aux_api_config，不影响主 API / 弯弯机 API / 短期摘要专用 API） =====
    var auxToggleBtn = layer.querySelector('#aiw-aux-api-toggle');
    var auxBody = layer.querySelector('#aiw-aux-api-body');
    var auxArrow = layer.querySelector('#aiw-aux-api-arrow');
    var auxSummaryEl = layer.querySelector('#aiw-aux-api-summary');
    var auxStatusTagEl = layer.querySelector('#aiw-aux-api-status-tag');
    var auxEnabledInput = layer.querySelector('#aiw-aux-api-enabled');
    var auxUrlInput = layer.querySelector('#aiw-aux-api-base-url');
    var auxKeyInput = layer.querySelector('#aiw-aux-api-key');
    var auxToggleKeyBtn = layer.querySelector('#aiw-aux-api-toggle-key');
    var auxModelInput = layer.querySelector('#aiw-aux-api-model-input');
    var auxModelSelect = layer.querySelector('#aiw-aux-api-model-select');
    var auxFetchBtn = layer.querySelector('#aiw-aux-api-fetch-models');
    var auxTempSlider = layer.querySelector('#aiw-aux-api-temp');
    var auxTempValEl = layer.querySelector('#aiw-aux-api-temp-val');
    var auxTasksHintEl = layer.querySelector('#aiw-aux-tasks-hint');
    var auxTaskRowTitle = layer.querySelector('#aiw-aux-task-row-title');
    var auxTaskRowMemory = layer.querySelector('#aiw-aux-task-row-memory');
    var auxUseTitleInput = layer.querySelector('#aiw-aux-api-use-title');
    var auxUseMemoryInput = layer.querySelector('#aiw-aux-api-use-memory');
    var auxTestBtn = layer.querySelector('#aiw-aux-api-test-btn');
    var auxSaveBtn = layer.querySelector('#aiw-aux-api-save-btn');
    var auxClearBtn = layer.querySelector('#aiw-aux-api-clear-btn');

    if (auxKeyInput && _ctx.auxApi && _ctx.auxApi.apiKey) {
      auxKeyInput.value = String(_ctx.auxApi.apiKey);
    }

    var auxFetchedList = (_ctx.auxApi && Array.isArray(_ctx.auxApi.fetchedModels))
      ? _ctx.auxApi.fetchedModels.slice()
      : [];

    function readAuxFormDraft() {
      return {
        enabled: !!(auxEnabledInput && auxEnabledInput.checked),
        baseUrl: S().normalizeBaseUrl(auxUrlInput ? auxUrlInput.value : ''),
        apiKey: String((auxKeyInput && auxKeyInput.value) || '').trim(),
        model: String((auxModelInput && auxModelInput.value) || (auxModelSelect && auxModelSelect.value) || '').trim(),
        temperature: S().normalizeTemperature(auxTempSlider ? auxTempSlider.value : 0.3, 0.3),
        fetchedModels: auxFetchedList.slice(),
        useForTitle: !!(auxUseTitleInput && auxUseTitleInput.checked),
        useForMemory: !!(auxUseMemoryInput && auxUseMemoryInput.checked)
      };
    }

    function syncAuxDropdownOptions(models, currentModel) {
      if (!auxModelSelect) return;
      var list = Array.isArray(models) ? models.slice() : [];
      if (currentModel && list.indexOf(currentModel) === -1) {
        list.unshift(currentModel);
      }
      auxModelSelect.innerHTML = '<option value="">拉取后选择模型</option>' + list.map(function(m) {
        return '<option value="' + escapeHtml(m) + '">' + escapeHtml(m) + '</option>';
      }).join('');
      auxModelSelect.value = currentModel || '';
    }

    function syncAuxTaskSwitchState() {
      var enabled = !!(auxEnabledInput && auxEnabledInput.checked);
      [auxUseTitleInput, auxUseMemoryInput].forEach(function(inputEl) {
        if (!inputEl) return;
        inputEl.disabled = !enabled;
        var swLabel = inputEl.closest ? inputEl.closest('.aiw-switch') : null;
        if (swLabel) swLabel.classList.toggle('is-disabled', !enabled);
      });
      if (auxTaskRowTitle) auxTaskRowTitle.classList.toggle('is-disabled', !enabled);
      if (auxTaskRowMemory) auxTaskRowMemory.classList.toggle('is-disabled', !enabled);
      if (auxTasksHintEl) {
        auxTasksHintEl.textContent = enabled
          ? '可单独开启或同时开启下方任务开关'
          : '副 API 未启用时将保留已保存的任务状态但不生效，开启上方总开关后可调整';
      }
    }

    function syncAuxHeaderSummary(auxCfg) {
      var state = buildAuxApiHeaderState(auxCfg);
      if (auxSummaryEl) auxSummaryEl.textContent = state.descText;
      if (auxStatusTagEl) {
        auxStatusTagEl.textContent = state.tagText;
        auxStatusTagEl.className = 'aiw-st-row-tag aiw-aux-api-tag' + (state.tagClass ? ' ' + state.tagClass : '');
      }
    }

    if (auxToggleBtn && auxBody) {
      auxToggleBtn.addEventListener('click', function() {
        _ctx.auxApiPanelOpen = !_ctx.auxApiPanelOpen;
        auxBody.hidden = !_ctx.auxApiPanelOpen;
        auxToggleBtn.setAttribute('aria-expanded', _ctx.auxApiPanelOpen ? 'true' : 'false');
        if (auxArrow) {
          auxArrow.className = 'fa-solid fa-angle-' + (_ctx.auxApiPanelOpen ? 'up' : 'down');
        }
      });
    }

    if (auxEnabledInput) {
      auxEnabledInput.addEventListener('change', function() {
        syncAuxTaskSwitchState();
      });
    }

    if (auxToggleKeyBtn && auxKeyInput) {
      auxToggleKeyBtn.addEventListener('click', function() {
        var showing = auxKeyInput.type === 'text';
        auxKeyInput.type = showing ? 'password' : 'text';
        auxToggleKeyBtn.textContent = showing ? '显示' : '隐藏';
      });
    }

    if (auxTempSlider && auxTempValEl) {
      auxTempSlider.addEventListener('input', function() {
        auxTempValEl.textContent = formatTempReadout(auxTempSlider.value, 0.3);
      });
    }

    if (auxModelSelect && auxModelInput) {
      auxModelSelect.addEventListener('change', function() {
        if (auxModelSelect.value) {
          auxModelInput.value = auxModelSelect.value;
        }
      });

      auxModelInput.addEventListener('input', function() {
        var v = auxModelInput.value.trim();
        for (var i = 0; i < auxModelSelect.options.length; i++) {
          if (auxModelSelect.options[i].value === v) {
            auxModelSelect.value = v;
            return;
          }
        }
        auxModelSelect.value = '';
      });
    }

    if (auxFetchBtn) {
      auxFetchBtn.addEventListener('click', async function() {
        var draft = readAuxFormDraft();
        if (!AI() || typeof AI().fetchModels !== 'function') {
          notifyToast('AI 引擎模块未就绪');
          return;
        }
        var prevHtml = auxFetchBtn.innerHTML;
        auxFetchBtn.disabled = true;
        auxFetchBtn.textContent = '获取中...';
        try {
          var models = await AI().fetchModels({ url: draft.baseUrl, key: draft.apiKey });
          auxFetchedList = models.slice();
          if (auxModelInput && !auxModelInput.value.trim() && models.length) {
            auxModelInput.value = models[0];
          }
          syncAuxDropdownOptions(auxFetchedList, auxModelInput ? auxModelInput.value.trim() : '');
          notifyToast('副 API 已拉取 ' + models.length + ' 个模型');
        } catch (err) {
          var msg = (err && err.message) || '获取模型失败';
          if (err && err.hint) msg += '（' + err.hint + '）';
          notifyToast(msg);
        } finally {
          auxFetchBtn.disabled = false;
          auxFetchBtn.innerHTML = prevHtml;
        }
      });
    }

    if (auxTestBtn) {
      auxTestBtn.addEventListener('click', async function() {
        var draft = readAuxFormDraft();
        if (!AI() || typeof AI().testConnection !== 'function') {
          notifyToast('AI 引擎模块未就绪');
          return;
        }
        var prevHtml = auxTestBtn.innerHTML;
        auxTestBtn.disabled = true;
        auxTestBtn.textContent = '测试中...';
        try {
          var res = await AI().testConnection({
            url: draft.baseUrl,
            key: draft.apiKey,
            model: draft.model,
            temperature: draft.temperature
          });
          showCustomModal(
            '副 API 连接成功',
            '<p class="aiw-st-modal-msg">模型 <strong>' + escapeHtml(res.model) + '</strong> 响应正常（耗时 ' + res.durationMs + ' ms）。</p>' +
            '<div class="aiw-api-test-reply">' + escapeHtml(res.reply) + '</div>',
            '<button type="button" class="aiw-st-btn-primary" id="aiw-aux-api-test-ok">我知道了</button>'
          );
        } catch (err) {
          var errMsg = (err && err.message) || '连接测试失败';
          var hintHtml = err && err.hint
            ? '<div class="aiw-api-test-hint">' + escapeHtml(err.hint) + '</div>'
            : '';
          showCustomModal(
            '副 API 连接失败',
            '<p class="aiw-st-modal-msg" style="color:#ef4444;">' + escapeHtml(errMsg) + '</p>' + hintHtml,
            '<button type="button" class="aiw-st-btn-primary" id="aiw-aux-api-test-ok">我知道了</button>'
          );
        } finally {
          auxTestBtn.disabled = false;
          auxTestBtn.innerHTML = prevHtml;
          var auxOkBtn = layer.querySelector('#aiw-aux-api-test-ok');
          if (auxOkBtn) auxOkBtn.addEventListener('click', closeModalOverlay);
        }
      });
    }

    if (auxSaveBtn) {
      auxSaveBtn.addEventListener('click', async function() {
        if (!S() || typeof S().saveAuxApiConfig !== 'function') {
          notifyToast('副 API 存储模块未就绪');
          return;
        }
        var draft = readAuxFormDraft();
        auxSaveBtn.disabled = true;
        try {
          var saved = await S().saveAuxApiConfig(draft);
          _ctx.auxApi = saved;
          auxFetchedList = Array.isArray(saved.fetchedModels) ? saved.fetchedModels.slice() : [];
          if (auxUrlInput) auxUrlInput.value = saved.baseUrl || '';
          if (auxKeyInput) auxKeyInput.value = saved.apiKey || '';
          if (auxModelInput) auxModelInput.value = saved.model || '';
          syncAuxDropdownOptions(auxFetchedList, saved.model || '');
          if (auxTempSlider) auxTempSlider.value = String(saved.temperature != null ? saved.temperature : 0.3);
          if (auxTempValEl) auxTempValEl.textContent = formatTempReadout(saved.temperature, 0.3);
          if (auxEnabledInput) auxEnabledInput.checked = saved.enabled === true;
          if (auxUseTitleInput) auxUseTitleInput.checked = saved.useForTitle === true;
          if (auxUseMemoryInput) auxUseMemoryInput.checked = saved.useForMemory === true;
          syncAuxTaskSwitchState();
          syncAuxHeaderSummary(saved);

          if (saved.enabled && saved.complete) {
            notifyToast('副 API 配置已保存并启用');
          } else if (saved.enabled && !saved.complete) {
            notifyToast('副 API 配置已保存（请补全 Base URL、API Key 与模型名称）');
          } else {
            notifyToast('副 API 配置已保存');
          }
        } catch (err) {
          notifyToast((err && err.message) || '副 API 配置保存失败');
        } finally {
          auxSaveBtn.disabled = false;
        }
      });
    }

    if (auxClearBtn) {
      auxClearBtn.addEventListener('click', function() {
        showConfirmModal(
          '清空副 API 配置',
          '确定要清空副 API 的全部配置与任务开关吗？不会影响主 API、弯弯机 API 与短期摘要专用 API。',
          '确认清空',
          true,
          async function() {
            if (!S() || typeof S().clearAuxApiConfig !== 'function') {
              notifyToast('副 API 存储模块未就绪');
              return;
            }
            var cleared = await S().clearAuxApiConfig();
            _ctx.auxApi = cleared;
            auxFetchedList = [];
            if (auxEnabledInput) auxEnabledInput.checked = false;
            if (auxUrlInput) auxUrlInput.value = '';
            if (auxKeyInput) {
              auxKeyInput.value = '';
              auxKeyInput.type = 'password';
            }
            if (auxToggleKeyBtn) auxToggleKeyBtn.textContent = '显示';
            if (auxModelInput) auxModelInput.value = '';
            syncAuxDropdownOptions([], '');
            if (auxTempSlider) auxTempSlider.value = '0.3';
            if (auxTempValEl) auxTempValEl.textContent = formatTempReadout(0.3, 0.3);
            if (auxUseTitleInput) auxUseTitleInput.checked = false;
            if (auxUseMemoryInput) auxUseMemoryInput.checked = false;
            syncAuxTaskSwitchState();
            syncAuxHeaderSummary(cleared);
            notifyToast('已清空副 API 配置');
          }
        );
      });
    }
  }

  // ===== 视图 7：长期记忆管理（第五阶段） =====
  function formatMemoryDate(ts) {
    if (!ts) return '';
    var d = new Date(ts);
    if (isNaN(d.getTime())) return '';
    var pad = function(n) { return n < 10 ? '0' + n : String(n); };
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes());
  }

  function formatScopeLabel(scope) {
    if (scope === 'chat') return '仅当前对话';
    if (scope === 'project') return '项目记忆';
    return '跨窗口共享';
  }

  function isMemoryInLifecycleTab(mem, tab) {
    if (!mem) return false;
    var st = String(mem.status || 'active').toLowerCase();
    var isArchived = mem.archived === true;
    if (tab === 'active') return st === 'active' && !isArchived;
    if (tab === 'historical') return st !== 'active';
    if (tab === 'archived') return isArchived;
    return true;
  }

  function getMemoryLifecycleCounts(list) {
    var arr = Array.isArray(list) ? list : [];
    var counts = { active: 0, historical: 0, archived: 0, all: arr.length };
    for (var i = 0; i < arr.length; i++) {
      var m = arr[i];
      if (!m) continue;
      if (isMemoryInLifecycleTab(m, 'active')) counts.active++;
      if (isMemoryInLifecycleTab(m, 'historical')) counts.historical++;
      if (isMemoryInLifecycleTab(m, 'archived')) counts.archived++;
    }
    return counts;
  }

  function getFilteredMemories() {
    var list = Array.isArray(_ctx.memories) ? _ctx.memories : [];
    var tab = _ctx.memoryLifecycleTab || 'active';
    var q = String(_ctx.memorySearchQuery || '').trim().toLowerCase();
    return list.filter(function(m) {
      if (!isMemoryInLifecycleTab(m, tab)) return false;
      if (!q) return true;
      var entitiesStr = Array.isArray(m.entities) ? m.entities.join(' ') : '';
      return String(m.content || '').toLowerCase().indexOf(q) !== -1 ||
        String(m.category || '').toLowerCase().indexOf(q) !== -1 ||
        String(m.sourceChatTitle || '').toLowerCase().indexOf(q) !== -1 ||
        String(m.scenarioLabel || '').toLowerCase().indexOf(q) !== -1 ||
        String(m.archiveReason || '').toLowerCase().indexOf(q) !== -1 ||
        String(m.rawExpression || '').toLowerCase().indexOf(q) !== -1 ||
        entitiesStr.toLowerCase().indexOf(q) !== -1;
    });
  }

  function buildMemoryDecayDiagnostics(mem, nowTs) {
    var now = (typeof nowTs === 'number' && Number.isFinite(nowTs) && nowTs > 0) ? nowTs : Date.now();
    var m = mem && typeof mem === 'object' ? mem : null;
    var mgr = Mgr();
    var missingText = '暂无可靠记录';

    if (!m) {
      return {
        rawImportance: null,
        rawImportanceText: missingText,
        dynamicScore: null,
        dynamicScoreText: missingText,
        lastMentionAt: 0,
        lastMentionText: missingText,
        decayPenalty: null,
        decayPenaltyText: missingText,
        protectionReason: '',
        protectionText: missingText,
        protectionTone: 'neutral'
      };
    }

    var hasRawImp = m.importance != null && m.importance !== '' && Number.isFinite(Number(m.importance));
    var rawImp = hasRawImp ? Math.max(1, Math.min(5, Math.round(Number(m.importance)))) : null;
    var rawImportanceText = rawImp != null ? (rawImp + ' / 5') : missingText;

    var hasCalcFns = !!(
      mgr &&
      typeof mgr.computeDynamicScore === 'function' &&
      typeof mgr.computeTimeDecayPenalty === 'function' &&
      typeof mgr.getLastEffectiveMentionTimestamp === 'function'
    );

    if (!hasCalcFns) {
      return {
        rawImportance: rawImp,
        rawImportanceText: rawImportanceText,
        dynamicScore: null,
        dynamicScoreText: missingText,
        lastMentionAt: 0,
        lastMentionText: missingText,
        decayPenalty: null,
        decayPenaltyText: missingText,
        protectionReason: '',
        protectionText: missingText,
        protectionTone: 'neutral'
      };
    }

    var st = String(m.status || 'active').toLowerCase();
    var ts = String(m.temporalState || 'current').toLowerCase();
    var isArchived = m.archived === true;
    var isActive = st === 'active' && !isArchived &&
      ts !== 'cancelled' && ts !== 'completed' && ts !== 'past' && ts !== 'paused';

    var dynScore = mgr.computeDynamicScore(m, now);
    var lastMentionAt = mgr.getLastEffectiveMentionTimestamp(m, now);
    var decayInfo = mgr.computeTimeDecayPenalty(m, now);

    var formattedLastMention = lastMentionAt > 0 ? formatMemoryDate(lastMentionAt) : '';
    var lastMentionText = formattedLastMention || missingText;
    if (formattedLastMention && decayInfo && typeof decayInfo.daysSinceMention === 'number' && Number.isFinite(decayInfo.daysSinceMention)) {
      var wholeDays = Math.floor(decayInfo.daysSinceMention);
      if (wholeDays >= 1) {
        lastMentionText = formattedLastMention + '（' + wholeDays + '天前）';
      } else {
        lastMentionText = formattedLastMention + '（今天）';
      }
    }

    var penaltyVal = decayInfo && typeof decayInfo.penalty === 'number' && Number.isFinite(decayInfo.penalty)
      ? decayInfo.penalty
      : null;
    var decayPenaltyText = missingText;
    if (!isActive) {
      decayPenaltyText = '0 分（非活跃）';
    } else if (penaltyVal != null) {
      decayPenaltyText = penaltyVal > 0 ? ('-' + penaltyVal + ' 分') : '0 分';
    }

    var reason = (decayInfo && decayInfo.protectedReason) ? String(decayInfo.protectedReason) : '';
    var protectionText = '常规渐进衰减';
    var protectionTone = 'neutral';

    if (m.manualImportance === true || reason === 'manual_importance') {
      protectionText = '手动评分锁定（免衰减）';
      protectionTone = 'protected';
    } else if (!isActive) {
      protectionText = isArchived ? '已归档（状态降权）' : '非活跃状态（状态降权）';
      protectionTone = 'muted';
    } else if (reason === 'no_reliable_timestamp' || !(lastMentionAt > 0)) {
      protectionText = '无可靠时间戳（免衰减兜底）';
      protectionTone = 'muted';
    } else if (reason === 'core_importance_grace') {
      protectionText = '核心重要保护（30天免衰减）';
      protectionTone = 'protected';
    } else if (reason === 'core_importance_protected') {
      protectionText = '核心重要保护（低速衰减）';
      protectionTone = 'protected';
    } else if (reason === 'high_mention_protected') {
      protectionText = '高频提及保护（减缓衰减）';
      protectionTone = 'protected';
    } else if (reason === 'recent_grace_period') {
      protectionText = '近期宽限期（7天内免衰减）';
      protectionTone = 'safe';
    } else if (penaltyVal != null && penaltyVal > 0) {
      protectionText = '常规渐进衰减中';
      protectionTone = 'decaying';
    }

    return {
      rawImportance: rawImp,
      rawImportanceText: rawImportanceText,
      dynamicScore: dynScore,
      dynamicScoreText: Number.isFinite(dynScore) ? (Math.round(dynScore) + ' 分') : missingText,
      lastMentionAt: lastMentionAt,
      lastMentionText: lastMentionText,
      decayPenalty: isActive ? penaltyVal : 0,
      decayPenaltyText: decayPenaltyText,
      protectionReason: reason,
      protectionText: protectionText,
      protectionTone: protectionTone
    };
  }

  function renderMemoryCardsHtml(list, nowTs) {
    var allMemories = Array.isArray(_ctx.memories) ? _ctx.memories : [];
    var renderNow = (typeof nowTs === 'number' && Number.isFinite(nowTs) && nowTs > 0) ? nowTs : Date.now();
    var byId = {};
    for (var bi = 0; bi < allMemories.length; bi++) {
      if (allMemories[bi] && allMemories[bi].id) byId[allMemories[bi].id] = allMemories[bi];
    }

    if (!list.length) {
      var hasQuery = !!String(_ctx.memorySearchQuery || '').trim();
      var tab = _ctx.memoryLifecycleTab || 'active';
      var emptyTitle = hasQuery
        ? '没有匹配的长期记忆'
        : (tab === 'archived'
            ? '暂无已归档记忆'
            : (tab === 'historical' ? '暂无历史变更记忆' : '当前分类下暂无长期记忆'));
      var emptySub = hasQuery
        ? '换个关键词试试，或切换上方状态标签查看全部记忆。'
        : (tab === 'archived'
            ? '已完成项目、已取消计划、被替代的历史偏好或长期未使用的低价值备忘会自动归档于此，仍可随时检索与恢复。'
            : (tab === 'historical'
                ? '当你的偏好或计划状态发生变更时，旧记录会自动转入历史并保留完整演进脉络。'
                : '当开启「自动记忆」后，知屿会在对话中自动记住你的偏好、习惯、长期计划与重要决定，也可以点击右上角手动新增。'));
      return (
        '<div class="aiw-mem-empty">' +
          '<div class="aiw-mem-empty-icon"><i class="fa-regular fa-bookmark"></i></div>' +
          '<div class="aiw-mem-empty-title">' + escapeHtml(emptyTitle) + '</div>' +
          '<div class="aiw-mem-empty-sub">' + escapeHtml(emptySub) + '</div>' +
        '</div>'
      );
    }

    return list.map(function(m) {
      var sourceChats = Array.isArray(m.sourceChats) ? m.sourceChats : [];
      var sourceLabel = m.sourceChatTitle
        ? (m.sourceChatTitle === '手动添加' ? '来源：手动添加' : ('来源：' + m.sourceChatTitle))
        : (m.sourceChatId ? '来源：对话自动提取' : '来源：手动添加');
      if (sourceChats.length > 1) {
        sourceLabel += ' 等 ' + sourceChats.length + ' 个对话';
      }
      if (m.factSource === 'context_resolved') sourceLabel += ' · 上下文指代消解';
      var timeLabel = formatMemoryDate(m.updatedAt || m.createdAt);
      var statusLabel = '';
      var st = String(m.status || 'active').toLowerCase();
      var ts = String(m.temporalState || 'current').toLowerCase();
      if (st === 'cancelled' || ts === 'cancelled') statusLabel = '已取消';
      else if (st === 'paused' || ts === 'paused') statusLabel = '暂时搁置';
      else if (st === 'completed' || ts === 'completed') statusLabel = '已完成';
      else if (st === 'historical' || ts === 'past') statusLabel = '历史记录';
      else if (ts === 'future_plan') statusLabel = '计划中';

      var decayDiag = buildMemoryDecayDiagnostics(m, renderNow);
      var dynScore = decayDiag.dynamicScore != null
        ? Math.round(decayDiag.dynamicScore)
        : (typeof m.dynamicScore === 'number' && Number.isFinite(m.dynamicScore)
            ? Math.round(m.dynamicScore)
            : Math.round((Number(m.importance) || 3) * 18));
      var confPct = typeof m.confidence === 'number' && Number.isFinite(m.confidence)
        ? Math.round(m.confidence * 100) + '%'
        : '';

      var statsParts = [];
      if ((Number(m.mentionCount) || 1) > 1) statsParts.push('提及 ' + m.mentionCount + ' 次');
      if ((Number(m.usageCount) || 0) > 0) statsParts.push('召回 ' + m.usageCount + ' 次');
      var statsHint = statsParts.join(' · ');

      var rawExprHint = m.rawExpression && m.rawExpression !== m.content
        ? ('原句：' + m.rawExpression)
        : '';

      // 关联关系网络展示
      var rels = Array.isArray(m.relations) ? m.relations.filter(function(r) { return r && r.targetId && byId[r.targetId]; }) : [];
      var relationsHtml = '';
      if (rels.length > 0) {
        var relChips = rels.slice(0, 6).map(function(r) {
          var targetMem = byId[r.targetId];
          var relLabel = r.label || '关联';
          var snippet = targetMem ? String(targetMem.content || '').slice(0, 22) : '';
          if (targetMem && String(targetMem.content || '').length > 22) snippet += '…';
          return (
            '<span class="aiw-mem-rel-chip" title="' + escapeHtml(r.reason || relLabel) + '">' +
              '<span class="aiw-mem-rel-type">' + escapeHtml(relLabel) + '</span>' +
              '<span class="aiw-mem-rel-text">' + escapeHtml(snippet) + '</span>' +
            '</span>'
          );
        }).join('');
        relationsHtml = (
          '<div class="aiw-mem-rel-box">' +
            '<div class="aiw-mem-sub-title"><i class="fa-solid fa-diagram-project"></i> 记忆关联（' + rels.length + '）</div>' +
            '<div class="aiw-mem-rel-list">' + relChips + '</div>' +
          '</div>'
        );
      }

      // 合并与变更记录、归档原因展示
      var mergeRecs = Array.isArray(m.mergeRecords) ? m.mergeRecords : [];
      var histRecs = Array.isArray(m.history) ? m.history : [];
      var auditLines = [];
      if (m.archived && m.archiveReason) {
        auditLines.push('<div class="aiw-mem-audit-line is-archive"><i class="fa-solid fa-box-archive"></i> 归档原因：' + escapeHtml(m.archiveReason) + '</div>');
      }
      if (m.previousContent) {
        auditLines.push('<div class="aiw-mem-audit-line"><i class="fa-solid fa-clock-rotate-left"></i> 变更自：「' + escapeHtml(m.previousContent) + '」</div>');
      }
      if (mergeRecs.length > 0) {
        var latestMerge = mergeRecs[0];
        auditLines.push(
          '<div class="aiw-mem-audit-line"><i class="fa-solid fa-code-merge"></i> 合并记录（共 ' + mergeRecs.length + ' 次）：最近合并「' +
          escapeHtml((latestMerge.mergedContent || latestMerge.rawExpression || '').slice(0, 48)) + '」' +
          (latestMerge.sourceChatTitle ? ('（来自 ' + escapeHtml(latestMerge.sourceChatTitle) + '）') : '') +
          '</div>'
        );
      }
      if (histRecs.length > 0 && !m.previousContent) {
        auditLines.push('<div class="aiw-mem-audit-line"><i class="fa-solid fa-clock-rotate-left"></i> 历史记录（' + histRecs.length + ' 条）：曾为「' + escapeHtml(histRecs[0].content.slice(0, 48)) + '」</div>');
      }
      var auditHtml = auditLines.length ? ('<div class="aiw-mem-audit-box">' + auditLines.join('') + '</div>') : '';

      var decayDiagHtml = (
        '<div class="aiw-mem-decay-box" data-mem-decay-id="' + escapeHtml(m.id) + '">' +
          '<div class="aiw-mem-decay-head">' +
            '<span class="aiw-mem-decay-title"><i class="fa-regular fa-clock"></i> 时间衰减诊断</span>' +
            '<span class="aiw-mem-decay-status is-' + escapeHtml(decayDiag.protectionTone) + '">' + escapeHtml(decayDiag.protectionText) + '</span>' +
          '</div>' +
          '<div class="aiw-mem-decay-grid">' +
            '<div class="aiw-mem-decay-cell">' +
              '<span class="aiw-mem-decay-label">原始重要度</span>' +
              '<span class="aiw-mem-decay-val">' + escapeHtml(decayDiag.rawImportanceText) + '</span>' +
            '</div>' +
            '<div class="aiw-mem-decay-cell">' +
              '<span class="aiw-mem-decay-label">当前动态分</span>' +
              '<span class="aiw-mem-decay-val">' + escapeHtml(decayDiag.dynamicScoreText) + '</span>' +
            '</div>' +
            '<div class="aiw-mem-decay-cell">' +
              '<span class="aiw-mem-decay-label">时间衰减</span>' +
              '<span class="aiw-mem-decay-val' + (decayDiag.decayPenalty > 0 ? ' is-decayed' : '') + '">' + escapeHtml(decayDiag.decayPenaltyText) + '</span>' +
            '</div>' +
            '<div class="aiw-mem-decay-cell is-full">' +
              '<span class="aiw-mem-decay-label">最后有效提及</span>' +
              '<span class="aiw-mem-decay-val">' + escapeHtml(decayDiag.lastMentionText) + '</span>' +
            '</div>' +
          '</div>' +
        '</div>'
      );

      var cardCls = 'aiw-mem-card' + (m.archived ? ' is-archived' : '') + (m.conflictState === 'pending_confirmation' ? ' is-conflict' : '');
      var isManualImp = m.manualImportance === true;
      var impModeLabel = isManualImp ? '手动锁定' : '自动管理';
      var impModeCls = isManualImp ? 'is-imp-manual' : 'is-imp-auto';
      var archiveBtnHtml = m.archived
        ? '<button type="button" class="aiw-preset-act" data-mem-act="unarchive" data-mem-id="' + escapeHtml(m.id) + '"><i class="fa-solid fa-box-open"></i> 恢复有效</button>'
        : '<button type="button" class="aiw-preset-act" data-mem-act="archive" data-mem-id="' + escapeHtml(m.id) + '"><i class="fa-solid fa-box-archive"></i> 归档</button>';

      return (
        '<div class="' + cardCls + '" data-mem-id="' + escapeHtml(m.id) + '">' +
          '<div class="aiw-mem-card-top">' +
            '<div class="aiw-mem-badges">' +
              '<span class="aiw-mem-badge is-cat">' + escapeHtml(m.category || '备忘') + '</span>' +
              (statusLabel ? '<span class="aiw-mem-badge is-status">' + escapeHtml(statusLabel) + '</span>' : '') +
              (m.archived ? '<span class="aiw-mem-badge is-archived-tag">已归档</span>' : '') +
              (m.scenarioLabel ? '<span class="aiw-mem-badge is-scene">' + escapeHtml(m.scenarioLabel) + '</span>' : '') +
              (m.conflictState === 'pending_confirmation' ? '<span class="aiw-mem-badge is-conflict-tag">待确认冲突</span>' : '') +
              '<span class="aiw-mem-badge is-scope">' + escapeHtml(formatScopeLabel(m.scope)) + '</span>' +
              '<span class="aiw-mem-badge is-imp">重要度 ' + escapeHtml(String(m.importance || 3)) + '/5 · ' + escapeHtml(String(dynScore)) + '分</span>' +
              '<span class="aiw-mem-badge ' + impModeCls + '" data-mem-imp-mode="' + (isManualImp ? 'manual' : 'auto') + '">' + impModeLabel + '</span>' +
              (confPct ? '<span class="aiw-mem-badge is-conf">置信 ' + escapeHtml(confPct) + '</span>' : '') +
              (m.userConfirmed ? '<span class="aiw-mem-badge is-active-win">已确认</span>' : '') +
            '</div>' +
          '</div>' +
          '<div class="aiw-mem-content">' + escapeHtml(m.content) + '</div>' +
          (rawExprHint ? '<div class="aiw-mem-meta" style="margin-top:4px;"><span class="aiw-mem-source">' + escapeHtml(rawExprHint) + '</span></div>' : '') +
          decayDiagHtml +
          relationsHtml +
          auditHtml +
          '<div class="aiw-mem-meta">' +
            '<span class="aiw-mem-source">' + escapeHtml(sourceLabel) + (statsHint ? (' · ' + escapeHtml(statsHint)) : '') + '</span>' +
            (timeLabel ? '<span class="aiw-mem-time">' + escapeHtml(timeLabel) + '</span>' : '') +
          '</div>' +
          '<div class="aiw-mem-actions">' +
            '<button type="button" class="aiw-preset-act" data-mem-act="edit" data-mem-id="' + escapeHtml(m.id) + '"><i class="fa-regular fa-pen-to-square"></i> 编辑</button>' +
            archiveBtnHtml +
            '<button type="button" class="aiw-preset-act is-danger" data-mem-act="delete" data-mem-id="' + escapeHtml(m.id) + '"><i class="fa-regular fa-trash-can"></i> 删除</button>' +
          '</div>' +
        '</div>'
      );
    }).join('');
  }

  var MEMORY_TASK_STATUS_MAP = {
    pending: '等待中',
    running: '运行中',
    saved: '已保存',
    skipped: '已跳过',
    retry_waiting: '等待重试',
    failed: '失败'
  };

  var MEMORY_TASK_TYPE_MAP = {
    explicit_memory: '明确记住',
    explicit_update: '修改记忆',
    explicit_delete: '遗忘删除',
    extract_memory: '自动提取',
    summarize_chat: '短期摘要',
    summarize_range: '指定范围摘要',
    merge_summary: '摘要合并'
  };

  var DIAG_STAGE_MAP = {
    no_store: '存储未就绪',
    setting_disabled: '开关已关闭',
    privacy_guard: '敏感信息拦截',
    lightweight_filter: '轻量筛选跳过',
    deduplicate: '重复记忆去重',
    tombstone_guard: '已删除墓碑拦截',
    value_gate: '价值/置信度未达标',
    model_none: '模型判定无需保存',
    runtime_error: '执行异常'
  };

  var DIAG_SOURCE_MAP = {
    llm: '模型提取',
    high_certainty_rule: '高确定性规则',
    'llm+rule': '模型+规则补全',
    none: '无'
  };

  function renderTaskDiagnosticsStepsHtml(diag) {
    if (!diag || typeof diag !== 'object') return '';
    var stageLabel = diag.skipStage ? (DIAG_STAGE_MAP[diag.skipStage] || diag.skipStage) : '';
    var step2Val = stageLabel
      ? (diag.skipReason ? (stageLabel + '：' + diag.skipReason) : stageLabel)
      : '通过';
    var srcLabel = diag.candidateSource && diag.candidateSource !== 'none'
      ? ('（' + (DIAG_SOURCE_MAP[diag.candidateSource] || diag.candidateSource) + '）')
      : '';
    var candCount = diag.modelReturnedCandidates
      ? ((diag.candidateCount || 1) + ' 条' + srcLabel)
      : ((diag.candidateCount || 0) > 0 ? (diag.candidateCount + ' 条' + srcLabel) : '0 条');
    var writeResVal = !diag.dbWriteAttempted
      ? '未写入'
      : (diag.dbWriteSucceeded
          ? ('成功 · ' + (diag.writtenCount || 0) + ' 条' + (Array.isArray(diag.writtenMemoryIds) && diag.writtenMemoryIds.length ? (' (' + diag.writtenMemoryIds.join(', ') + ')') : ''))
          : '写入失败');

    var steps = [
      { idx: 1, label: '进入自动判断', val: diag.enteredAutoJudgment ? '是' : '否', ok: !!diag.enteredAutoJudgment },
      { idx: 2, label: '前置筛选/拦截', val: step2Val, ok: !stageLabel },
      { idx: 3, label: '请求提取模型', val: diag.modelRequested ? '已请求' : '未请求', ok: !!diag.modelRequested },
      { idx: 4, label: '候选结果', val: candCount, ok: !!(diag.modelReturnedCandidates || (diag.candidateCount || 0) > 0) },
      { idx: 5, label: '价值门槛判定', val: diag.passedValueGate ? '通过' : '未通过', ok: !!diag.passedValueGate },
      { idx: 6, label: '尝试写入库', val: diag.dbWriteAttempted ? '已执行' : '未执行', ok: !!diag.dbWriteAttempted },
      { idx: 7, label: '写库结果', val: writeResVal, ok: !!(diag.dbWriteAttempted && diag.dbWriteSucceeded) }
    ];

    return (
      '<div class="aiw-diag-steps">' +
        '<div class="aiw-diag-steps-title">七步诊断详情</div>' +
        '<div class="aiw-diag-step-grid">' +
          steps.map(function(st) {
            return (
              '<div class="aiw-diag-step-row">' +
                '<span class="aiw-diag-step-idx">' + st.idx + '</span>' +
                '<span class="aiw-diag-step-lbl">' + escapeHtml(st.label) + '</span>' +
                '<span class="aiw-diag-step-val' + (st.ok ? ' is-ok' : '') + '">' + escapeHtml(st.val) + '</span>' +
              '</div>'
            );
          }).join('') +
        '</div>' +
      '</div>'
    );
  }

  function renderMemoryTasksHtml(tasks) {
    var list = Array.isArray(tasks) ? tasks : [];
    if (!list.length) {
      return (
        '<div id="aiw-mem-task-section">' +
          '<div class="aiw-mem-empty" id="aiw-mem-task-panel">' +
            '<div class="aiw-mem-empty-icon"><i class="fa-regular fa-rectangle-list"></i></div>' +
            '<div class="aiw-mem-empty-title">暂无记忆写入诊断记录</div>' +
            '<div class="aiw-mem-empty-sub">发送对话并触发记忆提取、明确记住或短期摘要任务后，这里会完整展示任务状态、失败原因与七步诊断详情。</div>' +
          '</div>' +
        '</div>'
      );
    }

    var failedCount = list.filter(function(t) { return t && (t.status === 'failed' || t.status === 'retry_waiting'); }).length;
    var savedCount = list.filter(function(t) { return t && t.status === 'saved'; }).length;

    var rowsHtml = list.map(function(t) {
      var typeLabel = MEMORY_TASK_TYPE_MAP[t.type] || '自动提取';
      var stLabel = MEMORY_TASK_STATUS_MAP[t.status] || t.status || '等待中';
      var timeText = formatMemoryDate(t.createdAt);
      var writtenLabel = t.memoryWritten
        ? ('已写入' + (t.savedMemoryIds && t.savedMemoryIds.length ? (' ' + t.savedMemoryIds.length + ' 条 (' + t.savedMemoryIds.join(', ') + ')') : ''))
        : '未写入';
      var errLine = (t.status === 'failed' || t.status === 'retry_waiting') && t.lastError
        ? ('<div class="aiw-mem-task-err">失败原因：' + escapeHtml(t.lastError) + '</div>')
        : '';
      var summaryLine = t.resultSummary
        ? ('<div class="aiw-mem-task-sub">' + escapeHtml(t.resultSummary) + '</div>')
        : '';
      var diagBlock = renderTaskDiagnosticsStepsHtml(t.diagnostics);

      return (
        '<div class="aiw-mem-task-item is-' + escapeHtml(t.status || 'pending') + '">' +
          '<div class="aiw-mem-task-top">' +
            '<span class="aiw-mem-task-type">' + escapeHtml(typeLabel) + ' · ' + escapeHtml(t.chatTitle || '对话') + '</span>' +
            '<span class="aiw-mem-task-badge is-' + escapeHtml(t.status || 'pending') + '">' + escapeHtml(stLabel) + (t.attempts ? (' · ' + t.attempts + '次') : '') + '</span>' +
          '</div>' +
          '<div class="aiw-mem-task-meta">' +
            '<span>创建时间：' + (timeText ? escapeHtml(timeText) : '刚刚') + '</span>' +
            '<span class="aiw-mem-task-write ' + (t.memoryWritten ? 'is-written' : 'is-unwritten') + '">' + escapeHtml(writtenLabel) + '</span>' +
          '</div>' +
          errLine +
          summaryLine +
          diagBlock +
        '</div>'
      );
    }).join('');

    return (
      '<div id="aiw-mem-task-section">' +
        '<div class="aiw-st-card aiw-st-pad" id="aiw-mem-task-panel">' +
          '<div class="aiw-mem-task-head">' +
            '<span class="aiw-pr-count">共 ' + list.length + ' 条记录 · 已保存 ' + savedCount + ' 条' + (failedCount ? (' · ' + failedCount + ' 条待重试/失败') : '') + '</span>' +
            '<div class="aiw-mem-task-btns">' +
              (failedCount
                ? '<button type="button" class="aiw-st-btn-secondary aiw-st-btn-sm" id="aiw-mem-retry-tasks"><i class="fa-solid fa-rotate-right"></i> 重试失败</button>'
                : '') +
              '<button type="button" class="aiw-st-btn-secondary aiw-st-btn-sm" id="aiw-mem-clear-tasks">清理已完成</button>' +
            '</div>' +
          '</div>' +
          '<div class="aiw-mem-task-list">' + rowsHtml + '</div>' +
        '</div>' +
      '</div>'
    );
  }

  function resolveRecentTargetChat() {
    var chats = Array.isArray(_ctx.chats) ? _ctx.chats : [];
    if (!chats.length) return null;
    var targetId = _ctx.recentSelectedChatId || _ctx.activeChatId;
    var found = targetId ? chats.find(function(c) { return c && c.id === targetId; }) : null;
    return found || chats[0];
  }

  function resolveSummaryTargetChat() {
    var chats = Array.isArray(_ctx.chats) ? _ctx.chats : [];
    if (!chats.length) return null;
    var targetId = _ctx.summarySelectedChatId || _ctx.activeChatId;
    var found = targetId ? chats.find(function(c) { return c && c.id === targetId; }) : null;
    return found || chats[0];
  }

  function getRecentSummaryBadgeText() {
    var chat = resolveRecentTargetChat();
    if (!chat) return '暂无对话';
    var msgs = (chat.messages || []).filter(function(m) { return m && (m.role === 'user' || m.role === 'assistant') && String(m.content || '').trim(); });
    var upTo = Math.min(msgs.length, Math.max(0, Number(chat.summaryUpToCount) || 0));
    var unsummarized = Math.max(0, msgs.length - upTo);
    return unsummarized + ' 条近期消息';
  }

  function getShortSummaryEntryBadgeText() {
    var chats = Array.isArray(_ctx.chats) ? _ctx.chats : [];
    if (!chats.length) return '暂无对话';
    var summarizedChats = chats.filter(function(c) { return c && String(c.summary || '').trim(); });
    var target = resolveSummaryTargetChat();
    if (target && String(target.summary || '').trim()) {
      return summarizedChats.length > 1 ? (summarizedChats.length + ' 份摘要') : '已生成';
    }
    if (summarizedChats.length > 0) {
      return summarizedChats.length + ' 份摘要';
    }
    return '暂无摘要';
  }

  function getLongMemoryEntryBadgeText() {
    var list = Array.isArray(_ctx.memories) ? _ctx.memories : [];
    return list.length + ' 条';
  }

  function getDiagnosticsEntryBadgeInfo() {
    var tasks = Array.isArray(_ctx.memoryTasks) ? _ctx.memoryTasks : [];
    if (!tasks.length) return { text: '暂无记录', isWarn: false };
    var failedCount = tasks.filter(function(t) { return t && (t.status === 'failed' || t.status === 'retry_waiting'); }).length;
    if (failedCount > 0) {
      return { text: failedCount + ' 条异常', isWarn: true };
    }
    return { text: tasks.length + ' 条记录', isWarn: false };
  }

  function renderMemoryPageHtml() {
    var ms = _ctx.memorySettings || {};
    var strategyPresets = (S() && S().MEMORY_STRATEGY_PRESETS) || {
      natural: { id: 'natural', label: '自然 · 推荐', desc: '平衡上下文与召回' },
      token_saver: { id: 'token_saver', label: '省 Token', desc: '更早压缩、少条召回' },
      recall_more: { id: 'recall_more', label: '记得更多', desc: '保留更多近期轮数与记忆' }
    };
    var bounds = (S() && S().MEMORY_SETTING_BOUNDS) || {
      summaryTriggerChars: { min: 400, max: 12000, def: 3200 },
      recentRawMessagesLimit: { min: 2, max: 60, def: 20 },
      summaryIntervalMessages: { min: 4, max: 100, def: 20 },
      summaryMergeThreshold: { min: 2, max: 30, def: 10 },
      maxMemoryRecallCount: { min: 1, max: 12, def: 5 },
      maxSingleMemoryLength: { min: 60, max: 500, def: 260 }
    };
    var currentStrategy = ms.strategy || 'natural';
    var diagBadge = getDiagnosticsEntryBadgeInfo();
    var currentScopePid = _ctx.memoryScopeProjectId || '';
    var projectsList = Array.isArray(_ctx.projects) ? _ctx.projects : [];
    var currentScopeName = '普通聊天（默认范围）';
    if (currentScopePid) {
      var foundProj = projectsList.find(function(p) { return p && p.id === currentScopePid; });
      currentScopeName = foundProj ? ('项目：' + foundProj.name) : '已删除项目';
    }
    var mainScopeOptionsHtml = '<option value=""' + (!currentScopePid ? ' selected' : '') + '>普通聊天</option>' +
      projectsList.map(function(p) {
        var sel = p.id === currentScopePid ? ' selected' : '';
        return '<option value="' + escapeHtml(p.id) + '"' + sel + '>项目：' + escapeHtml(p.name) + '</option>';
      }).join('');

    var strategyHtml = ['natural', 'token_saver', 'recall_more'].map(function(key) {
      var item = strategyPresets[key] || { id: key, label: key, desc: '' };
      var activeCls = currentStrategy === key ? ' active' : '';
      return (
        '<button type="button" class="aiw-mem-strategy-card' + activeCls + '" data-mem-strategy="' + escapeHtml(key) + '">' +
          '<div class="aiw-mem-strategy-title">' + escapeHtml(item.label) + '</div>' +
          '<div class="aiw-mem-strategy-desc">' + escapeHtml(item.desc) + '</div>' +
        '</button>'
      );
    }).join('');

    return (
      '<div class="aiw-st-topbar">' +
        '<button type="button" class="aiw-circle-btn" id="aiw-st-sub-back" aria-label="返回设置">' +
          '<i class="fa-solid fa-arrow-left"></i>' +
        '</button>' +
        '<div class="aiw-st-topbar-title">记忆</div>' +
        '<div class="aiw-st-topbar-spacer"></div>' +
      '</div>' +

      '<div class="aiw-st-scroll">' +
        '<div class="aiw-st-group-title">记忆范围</div>' +
        '<div class="aiw-st-card" style="padding: 12px; margin-bottom: 14px;">' +
          '<select class="aiw-field-input" id="aiw-mem-main-scope-select" aria-label="记忆范围">' + mainScopeOptionsHtml + '</select>' +
          '<div class="aiw-proj-field-hint" style="margin-top:6px;">当前范围：<strong>' + escapeHtml(currentScopeName) + '</strong>。各范围的开关配置、长期记忆库与跨窗检索完全双向隔离。</div>' +
        '</div>' +

        '<div class="aiw-st-group-title">基础记忆开关</div>' +
        '<div class="aiw-st-card">' +
          '<div class="aiw-st-row aiw-st-row-static">' +
            '<div class="aiw-st-row-col">' +
              '<div class="aiw-st-row-label">短期上下文</div>' +
              '<div class="aiw-st-row-desc">保留当前对话近期原始消息，超长后自动生成阶段性摘要</div>' +
            '</div>' +
            '<label class="aiw-switch">' +
              '<input type="checkbox" id="aiw-mem-short-toggle"' + (ms.shortTermContext !== false ? ' checked' : '') + '>' +
              '<span class="aiw-switch-track"></span>' +
            '</label>' +
          '</div>' +
          '<div class="aiw-st-row aiw-st-row-static">' +
            '<div class="aiw-st-row-col">' +
              '<div class="aiw-st-row-label">跨窗口记忆</div>' +
              '<div class="aiw-st-row-desc">新建或切换对话时允许跨窗口共享用户级长期记忆</div>' +
            '</div>' +
            '<label class="aiw-switch">' +
              '<input type="checkbox" id="aiw-mem-cross-toggle"' + (ms.crossChatMemory !== false ? ' checked' : '') + '>' +
              '<span class="aiw-switch-track"></span>' +
            '</label>' +
          '</div>' +
          '<div class="aiw-st-row aiw-st-row-static">' +
            '<div class="aiw-st-row-col">' +
              '<div class="aiw-st-row-label">使用长期记忆</div>' +
              '<div class="aiw-st-row-desc">回答时自动检索长期记忆，并响应「帮我记住」等明确指令</div>' +
            '</div>' +
            '<label class="aiw-switch">' +
              '<input type="checkbox" id="aiw-mem-use-toggle"' + (ms.useMemory !== false ? ' checked' : '') + '>' +
              '<span class="aiw-switch-track"></span>' +
            '</label>' +
          '</div>' +
          '<div class="aiw-st-row aiw-st-row-static">' +
            '<div class="aiw-st-row-col">' +
              '<div class="aiw-st-row-label">自动记忆</div>' +
              '<div class="aiw-st-row-desc">普通聊天中自动识别偏好、习惯、计划与项目（绝不保存密钥）</div>' +
            '</div>' +
            '<label class="aiw-switch">' +
              '<input type="checkbox" id="aiw-mem-auto-toggle"' + (ms.autoMemory !== false ? ' checked' : '') + '>' +
              '<span class="aiw-switch-track"></span>' +
            '</label>' +
          '</div>' +
          '<div class="aiw-st-row aiw-st-row-static">' +
            '<div class="aiw-st-row-col">' +
              '<div class="aiw-st-row-label">参考历史聊天</div>' +
              '<div class="aiw-st-row-desc">检索其他聊天窗口的近期片段与摘要（独立于永久长期记忆库）</div>' +
            '</div>' +
            '<label class="aiw-switch">' +
              '<input type="checkbox" id="aiw-mem-ref-history-toggle"' + (ms.referenceHistoryChats !== false ? ' checked' : '') + '>' +
              '<span class="aiw-switch-track"></span>' +
            '</label>' +
          '</div>' +
        '</div>' +

        '<div class="aiw-st-group-title" style="margin-top:16px;">记忆策略</div>' +
        '<div class="aiw-mem-strategy-grid">' + strategyHtml + '</div>' +

        '<div class="aiw-st-card" style="margin-top:12px;">' +
          '<button type="button" class="aiw-st-row" id="aiw-mem-adv-toggle">' +
            '<span class="aiw-st-row-icon"><i class="fa-solid fa-sliders"></i></span>' +
            '<div class="aiw-st-row-col">' +
              '<div class="aiw-st-row-label">高级设置</div>' +
              '<div class="aiw-st-row-desc">摘要阈值 ' + escapeHtml(String(ms.summaryTriggerChars || 3200)) + ' 字 · 近期 ' + escapeHtml(String(ms.recentRawMessagesLimit || 20)) + ' 条 · 召回 ' + escapeHtml(String(ms.maxMemoryRecallCount || 5)) + ' 条</div>' +
            '</div>' +
            '<span class="aiw-st-row-arrow"><i class="fa-solid fa-angle-' + (_ctx.advancedMemoryOpen ? 'up' : 'down') + '"></i></span>' +
          '</button>' +
          '<div class="aiw-mem-adv-body" id="aiw-mem-adv-body"' + (_ctx.advancedMemoryOpen ? '' : ' hidden') + '>' +
            '<div class="aiw-mem-adv-grid">' +
              '<div class="aiw-mem-adv-field">' +
                '<label class="aiw-field-label" for="aiw-adv-trigger-chars">触发摘要字符阈值 (' + bounds.summaryTriggerChars.min + '-' + bounds.summaryTriggerChars.max + ')</label>' +
                '<input type="number" class="aiw-field-input" id="aiw-adv-trigger-chars" min="' + bounds.summaryTriggerChars.min + '" max="' + bounds.summaryTriggerChars.max + '" value="' + escapeHtml(String(ms.summaryTriggerChars || bounds.summaryTriggerChars.def)) + '">' +
              '</div>' +
              '<div class="aiw-mem-adv-field">' +
                '<label class="aiw-field-label" for="aiw-adv-recent-limit">近期原始消息条数 (' + bounds.recentRawMessagesLimit.min + '-' + bounds.recentRawMessagesLimit.max + ')</label>' +
                '<input type="number" class="aiw-field-input" id="aiw-adv-recent-limit" min="' + bounds.recentRawMessagesLimit.min + '" max="' + bounds.recentRawMessagesLimit.max + '" value="' + escapeHtml(String(ms.recentRawMessagesLimit || bounds.recentRawMessagesLimit.def)) + '">' +
              '</div>' +
              '<div class="aiw-mem-adv-field">' +
                '<label class="aiw-field-label" for="aiw-adv-recall-count">单次最多召回记忆 (' + bounds.maxMemoryRecallCount.min + '-' + bounds.maxMemoryRecallCount.max + ')</label>' +
                '<input type="number" class="aiw-field-input" id="aiw-adv-recall-count" min="' + bounds.maxMemoryRecallCount.min + '" max="' + bounds.maxMemoryRecallCount.max + '" value="' + escapeHtml(String(ms.maxMemoryRecallCount || bounds.maxMemoryRecallCount.def)) + '">' +
              '</div>' +
              '<div class="aiw-mem-adv-field">' +
                '<label class="aiw-field-label" for="aiw-adv-mem-len">单条记忆最大字符 (' + bounds.maxSingleMemoryLength.min + '-' + bounds.maxSingleMemoryLength.max + ')</label>' +
                '<input type="number" class="aiw-field-input" id="aiw-adv-mem-len" min="' + bounds.maxSingleMemoryLength.min + '" max="' + bounds.maxSingleMemoryLength.max + '" value="' + escapeHtml(String(ms.maxSingleMemoryLength || bounds.maxSingleMemoryLength.def)) + '">' +
              '</div>' +
            '</div>' +
            '<div class="aiw-mem-adv-actions">' +
              '<button type="button" class="aiw-st-btn-secondary aiw-st-btn-sm" id="aiw-mem-adv-reset">恢复默认设置</button>' +
              '<button type="button" class="aiw-st-btn-primary aiw-st-btn-sm" id="aiw-mem-adv-save">保存高级参数</button>' +
            '</div>' +
          '</div>' +
        '</div>' +

        '<div class="aiw-st-group-title" style="margin-top:18px;">记忆管理</div>' +
        '<div class="aiw-mem-entry-list">' +
          '<div class="aiw-st-card aiw-mem-entry-card">' +
            '<button type="button" class="aiw-st-row" id="aiw-mem-open-recent">' +
              '<span class="aiw-st-row-icon"><i class="fa-regular fa-comments"></i></span>' +
              '<div class="aiw-st-row-col">' +
                '<div class="aiw-st-row-label">近期记忆</div>' +
                '<div class="aiw-st-row-desc">查看当前对话保留的近期原始消息</div>' +
              '</div>' +
              '<span class="aiw-st-row-val" id="aiw-mem-badge-recent">' + escapeHtml(getRecentSummaryBadgeText()) + '</span>' +
              '<span class="aiw-st-row-arrow"><i class="fa-solid fa-angle-right"></i></span>' +
            '</button>' +
          '</div>' +

          '<div class="aiw-st-card aiw-mem-entry-card">' +
            '<button type="button" class="aiw-st-row" id="aiw-mem-open-summary">' +
              '<span class="aiw-st-row-icon"><i class="fa-regular fa-file-lines"></i></span>' +
              '<div class="aiw-st-row-col">' +
                '<div class="aiw-st-row-label">短期摘要</div>' +
                '<div class="aiw-st-row-desc">查看各对话的阶段性摘要与压缩进度</div>' +
              '</div>' +
              '<span class="aiw-st-row-val" id="aiw-mem-badge-summary">' + escapeHtml(getShortSummaryEntryBadgeText()) + '</span>' +
              '<span class="aiw-st-row-arrow"><i class="fa-solid fa-angle-right"></i></span>' +
            '</button>' +
          '</div>' +

          '<div class="aiw-st-card aiw-mem-entry-card">' +
            '<button type="button" class="aiw-st-row" id="aiw-mem-open-long">' +
              '<span class="aiw-st-row-icon"><i class="fa-regular fa-bookmark"></i></span>' +
              '<div class="aiw-st-row-col">' +
                '<div class="aiw-st-row-label">长期记忆</div>' +
                '<div class="aiw-st-row-desc">查看、搜索与管理永久保存的长期记忆</div>' +
              '</div>' +
              '<span class="aiw-st-row-val" id="aiw-mem-badge-long">' + escapeHtml(getLongMemoryEntryBadgeText()) + '</span>' +
              '<span class="aiw-st-row-arrow"><i class="fa-solid fa-angle-right"></i></span>' +
            '</button>' +
          '</div>' +

          '<div class="aiw-st-card aiw-mem-entry-card">' +
            '<button type="button" class="aiw-st-row" id="aiw-mem-open-diag">' +
              '<span class="aiw-st-row-icon"><i class="fa-regular fa-rectangle-list"></i></span>' +
              '<div class="aiw-st-row-col">' +
                '<div class="aiw-st-row-label">记忆诊断</div>' +
                '<div class="aiw-st-row-desc">查看记忆写入与摘要任务的七步诊断记录</div>' +
              '</div>' +
              '<span class="aiw-st-row-val' + (diagBadge.isWarn ? ' is-warn' : '') + '" id="aiw-mem-badge-diag">' + escapeHtml(diagBadge.text) + '</span>' +
              '<span class="aiw-st-row-arrow"><i class="fa-solid fa-angle-right"></i></span>' +
            '</button>' +
          '</div>' +
        '</div>' +
      '</div>'
    );
  }

  function renderRecentMemoryHtml() {
    var ms = _ctx.memorySettings || {};
    var chats = Array.isArray(_ctx.chats) ? _ctx.chats : [];
    var targetChat = resolveRecentTargetChat();
    var limit = Math.max(2, Number(ms.recentRawMessagesLimit) || 20);
    var cleanMsgs = targetChat && Array.isArray(targetChat.messages)
      ? targetChat.messages.filter(function(m) { return m && (m.role === 'user' || m.role === 'assistant') && String(m.content || '').trim(); })
      : [];
    var summaryUpTo = targetChat ? Math.min(cleanMsgs.length, Math.max(0, Number(targetChat.summaryUpToCount) || 0)) : 0;
    var unsummarized = cleanMsgs.slice(summaryUpTo);
    var activeStartIdx = Math.max(0, unsummarized.length - limit);

    var selectorHtml = chats.length
      ? (
        '<div class="aiw-st-card aiw-st-pad" style="margin-top:12px;">' +
          '<label class="aiw-field-label" for="aiw-rm-chat-select">当前聊天</label>' +
          '<select class="aiw-api-select" id="aiw-rm-chat-select">' +
            chats.map(function(c) {
              var selected = targetChat && c.id === targetChat.id ? ' selected' : '';
              return '<option value="' + escapeHtml(c.id) + '"' + selected + '>' + escapeHtml(c.title || '新对话') + ' (' + ((c.messages || []).length) + ' 条)</option>';
            }).join('') +
          '</select>' +
        '</div>'
      )
      : '';

    var overviewBodyHtml = !targetChat
      ? '<div class="aiw-mem-task-empty">当前还没有历史对话记录。发起对话后，近期消息将在这里展示。</div>'
      : (
        '<div class="aiw-rm-stats-row is-compact">' +
          '<div class="aiw-rm-stat"><span class="aiw-rm-stat-num">' + unsummarized.length + '</span><span class="aiw-rm-stat-lbl">最近消息数量</span></div>' +
          '<div class="aiw-rm-stat"><span class="aiw-rm-stat-num">' + Math.min(limit, unsummarized.length) + ' / ' + limit + '</span><span class="aiw-rm-stat-lbl">保留原文窗口</span></div>' +
          '<div class="aiw-rm-stat"><span class="aiw-rm-stat-num">' + cleanMsgs.length + '</span><span class="aiw-rm-stat-lbl">当前对话总消息</span></div>' +
        '</div>'
      );

    var messagesHtml = !unsummarized.length
      ? '<div class="aiw-mem-empty"><div class="aiw-mem-empty-title">暂无近期消息</div><div class="aiw-mem-empty-sub">在对话中发送消息后，这里会展示短期上下文保留的近期对话内容。</div></div>'
      : unsummarized.slice().reverse().map(function(m, revIdx) {
          var origIdx = unsummarized.length - 1 - revIdx;
          var inWindow = origIdx >= activeStartIdx;
          var roleText = m.role === 'user' ? '用户' : '知屿';
          var timeText = formatMemoryDate(m.createdAt);
          return (
            '<div class="aiw-mem-card aiw-rm-msg-card">' +
              '<div class="aiw-mem-card-top">' +
                '<div class="aiw-mem-badges">' +
                  '<span class="aiw-mem-badge ' + (m.role === 'user' ? 'is-cat' : 'is-scope') + '">' + roleText + '</span>' +
                  '<span class="aiw-mem-badge ' + (inWindow ? 'is-active-win' : '') + '">' + (inWindow ? '将直接注入近期上下文' : '待下次摘要压缩') + '</span>' +
                '</div>' +
                (timeText ? '<span class="aiw-mem-time">' + escapeHtml(timeText) + '</span>' : '') +
              '</div>' +
              '<div class="aiw-mem-content">' + escapeHtml(String(m.content || '').slice(0, 600)) + '</div>' +
              '<div class="aiw-mem-meta"><span class="aiw-mem-source">所属聊天：' + escapeHtml((targetChat && targetChat.title) || '新对话') + '</span></div>' +
            '</div>'
          );
        }).join('');

    return (
      '<div class="aiw-st-topbar">' +
        '<button type="button" class="aiw-circle-btn" id="aiw-st-sub-back" aria-label="返回记忆设置">' +
          '<i class="fa-solid fa-arrow-left"></i>' +
        '</button>' +
        '<div class="aiw-st-topbar-title">近期记忆</div>' +
        '<div class="aiw-st-topbar-spacer"></div>' +
      '</div>' +

      '<div class="aiw-st-scroll">' +
        '<div class="aiw-rm-notice">' +
          '<i class="fa-solid fa-circle-info"></i>' +
          '<span>近期记忆仅展示当前对话保留的近期原始消息，不会自动沉淀为跨窗口永久长期记忆；阶段性摘要请在「短期摘要」中查看。</span>' +
        '</div>' +

        '<div class="aiw-st-card">' +
          '<div class="aiw-st-row aiw-st-row-static">' +
            '<div class="aiw-st-row-col">' +
              '<div class="aiw-st-row-label">启用短期上下文</div>' +
              '<div class="aiw-st-row-desc">同步控制当前对话是否携带近期原始消息作为上下文</div>' +
            '</div>' +
            '<label class="aiw-switch">' +
              '<input type="checkbox" id="aiw-rm-short-toggle"' + (ms.shortTermContext !== false ? ' checked' : '') + '>' +
              '<span class="aiw-switch-track"></span>' +
            '</label>' +
          '</div>' +
        '</div>' +

        selectorHtml +

        '<div class="aiw-st-group-title" style="margin-top:16px;">近期消息概览' + (targetChat ? (' · ' + escapeHtml(targetChat.title || '新对话')) : '') + '</div>' +
        '<div class="aiw-st-card aiw-st-pad">' + overviewBodyHtml + '</div>' +

        '<div class="aiw-st-group-title" style="margin-top:16px;">近期消息明细</div>' +
        '<div class="aiw-mem-list">' + messagesHtml + '</div>' +
      '</div>'
    );
  }

  function bindRecentMemoryEvents(layer) {
    var shortToggle = layer.querySelector('#aiw-rm-short-toggle');
    if (shortToggle) {
      shortToggle.addEventListener('change', async function() {
        _ctx.memorySettings = await S().saveMemorySettings({ shortTermContext: shortToggle.checked });
        notifyWorkspaceStateChanged();
        notifyToast(shortToggle.checked ? '已开启短期上下文' : '已关闭短期上下文');
      });
    }

    var chatSelect = layer.querySelector('#aiw-rm-chat-select');
    if (chatSelect) {
      chatSelect.addEventListener('change', function() {
        _ctx.recentSelectedChatId = chatSelect.value;
        renderCurrentView();
      });
    }
  }

  function sortSummarySegmentsChronologically(segments) {
    var list = Array.isArray(segments)
      ? segments.filter(function(s) {
          return s && typeof s === 'object' && String(s.content || '').trim();
        }).map(function(s, idx) {
          return { seg: s, origIndex: idx };
        })
      : [];
    list.sort(function(a, b) {
      var ca = Number(a.seg.createdAt) || 0;
      var cb = Number(b.seg.createdAt) || 0;
      if (ca && cb && ca !== cb) return ca - cb;
      if (ca !== cb) return ca ? 1 : -1;
      var sa = Number(a.seg.startMessageIndex) || 0;
      var sb = Number(b.seg.startMessageIndex) || 0;
      if (sa !== sb) return sa - sb;
      var ea = Number(a.seg.endMessageIndex) || 0;
      var eb = Number(b.seg.endMessageIndex) || 0;
      if (ea !== eb) return ea - eb;
      return a.origIndex - b.origIndex;
    });
    return list.map(function(item) { return item.seg; });
  }

  function isTimelineMergedSegment(seg) {
    if (!seg || typeof seg !== 'object') return false;
    var id = String(seg.id || '');
    var isManual = !!(seg.source === 'manual_range' || seg.isManualRange === true || id.indexOf('manual_range_') === 0 || seg.source === 'manual_written' || seg.isManualWritten === true || id.indexOf('manual_') === 0);
    if (isManual) return false;
    return !!(seg.status === 'merged' || seg.source === 'merged' || id.indexOf('summerge_') === 0);
  }

  function buildTimelineSegmentNumberMap(segments) {
    var list = Array.isArray(segments) ? segments : [];
    var idToSeg = Object.create(null);
    for (var i = 0; i < list.length; i++) {
      var seg = list[i];
      if (seg && seg.id) idToSeg[seg.id] = seg;
    }

    var untrackedLegacyGaps = [];
    for (var j = 0; j < list.length; j++) {
      var item = list[j];
      if (!item || typeof item !== 'object') continue;
      if (isTimelineMergedSegment(item)) {
        var hasStoredIndices = Array.isArray(item.mergedFromIndices) && item.mergedFromIndices.length > 0;
        var fromIds = Array.isArray(item.mergedFromIds) ? item.mergedFromIds : [];
        var allIdsPresent = fromIds.length > 0 && fromIds.every(function(id) { return !!idToSeg[id]; });
        if (!hasStoredIndices && !allIdsPresent) {
          untrackedLegacyGaps.push(Math.max(0, Math.floor(Number(item.endMessageIndex) || 0)));
        }
      }
    }

    var aiList = list.filter(function(s) {
      if (!s || typeof s !== 'object') return false;
      var id = String(s.id || '');
      var isManual = !!(s.source === 'manual_range' || s.isManualRange === true || id.indexOf('manual_range_') === 0 || s.source === 'manual_written' || s.isManualWritten === true || id.indexOf('manual_') === 0);
      return !isManual && !isTimelineMergedSegment(s);
    }).map(function(s, idx) {
      return { seg: s, origIndex: idx };
    });

    aiList.sort(function(a, b) {
      var sa = Number(a.seg.startMessageIndex) || 0;
      var sb = Number(b.seg.startMessageIndex) || 0;
      if (sa !== sb) return sa - sb;
      var ea = Number(a.seg.endMessageIndex) || 0;
      var eb = Number(b.seg.endMessageIndex) || 0;
      if (ea !== eb) return ea - eb;
      var ca = Number(a.seg.createdAt) || 0;
      var cb = Number(b.seg.createdAt) || 0;
      if (ca && cb && ca !== cb) return ca - cb;
      return a.origIndex - b.origIndex;
    });

    var numMap = Object.create(null);
    var nextOrdinal = 1;
    for (var ai = 0; ai < aiList.length; ai++) {
      var cur = aiList[ai].seg;
      var storedNum = Math.floor(Number(cur.segmentNumber) || 0);
      if (storedNum >= 1) {
        if (cur.id) numMap[cur.id] = storedNum;
        if (storedNum >= nextOrdinal) nextOrdinal = storedNum + 1;
        continue;
      }
      var curStart = Math.max(0, Math.floor(Number(cur.startMessageIndex) || 0));
      var hasPriorUntrackedGap = untrackedLegacyGaps.some(function(gapEnd) {
        return gapEnd > 0 && gapEnd <= curStart;
      });
      if (!hasPriorUntrackedGap) {
        if (cur.id) numMap[cur.id] = nextOrdinal;
        nextOrdinal++;
      }
    }
    return numMap;
  }

  function formatMergedSegmentIndicesLabel(indices) {
    var clean = Array.from(new Set((Array.isArray(indices) ? indices : []).map(function(n) {
      return Math.floor(Number(n) || 0);
    }).filter(function(n) { return n >= 1; }))).sort(function(a, b) { return a - b; });
    if (!clean.length) return '';
    var parts = [];
    var runStart = clean[0];
    var runEnd = clean[0];
    for (var i = 1; i < clean.length; i++) {
      if (clean[i] === runEnd + 1) {
        runEnd = clean[i];
      } else {
        parts.push(runStart === runEnd ? String(runStart) : (runStart + '～' + runEnd));
        runStart = clean[i];
        runEnd = clean[i];
      }
    }
    parts.push(runStart === runEnd ? String(runStart) : (runStart + '～' + runEnd));
    return '合并第 ' + parts.join('、') + ' 段摘要';
  }

  function formatTimelineMessageRangeLabel(startIdx, endIdx) {
    if (!(endIdx > startIdx)) return '';
    var startNum = startIdx + 1;
    var endNum = Math.max(startNum, endIdx);
    return startNum === endNum
      ? ('第 ' + startNum + ' 条消息')
      : ('第 ' + startNum + '～' + endNum + ' 条消息');
  }

  function describeSummarySegment(seg, allOrderedSegments, segNumMap) {
    var s = seg && typeof seg === 'object' ? seg : {};
    var id = String(s.id || '');
    var isManualRange = !!(s.source === 'manual_range' || s.isManualRange === true || id.indexOf('manual_range_') === 0);
    var isManual = isManualRange || !!(s.source === 'manual_written' || s.isManualWritten === true || id.indexOf('manual_') === 0);
    var isMerged = !isManual && isTimelineMergedSegment(s);
    var isCompacted = s.status === 'compacted';
    var startIdx = Math.max(0, Math.floor(Number(s.startMessageIndex) || 0));
    var endIdx = Math.max(0, Math.floor(Number(s.endMessageIndex) || 0));
    var hasRange = (isManualRange || !isManual) && endIdx > startIdx;
    var rangeText = hasRange ? formatTimelineMessageRangeLabel(startIdx, endIdx) : '';

    var numMap = segNumMap || (Array.isArray(allOrderedSegments) ? buildTimelineSegmentNumberMap(allOrderedSegments) : Object.create(null));
    var segmentNumber = 0;
    if (!isManual && !isMerged) {
      segmentNumber = Math.floor(Number(s.segmentNumber) || 0) || (id ? (numMap[id] || 0) : 0);
    }
    var segmentNumberLabel = segmentNumber >= 1 ? ('第 ' + segmentNumber + ' 段') : '';

    var mergedFromIds = Array.isArray(s.mergedFromIds) ? s.mergedFromIds.filter(Boolean).map(String) : [];
    var resolvedMergedIndices = Array.isArray(s.mergedFromIndices)
      ? Array.from(new Set(s.mergedFromIndices.map(function(n) {
          return Math.floor(Number(n) || 0);
        }).filter(function(n) { return n >= 1; }))).sort(function(a, b) { return a - b; })
      : [];

    if (isMerged && !resolvedMergedIndices.length && mergedFromIds.length && Array.isArray(allOrderedSegments)) {
      var idLookup = Object.create(null);
      for (var li = 0; li < allOrderedSegments.length; li++) {
        var item = allOrderedSegments[li];
        if (item && item.id) idLookup[item.id] = item;
      }
      var allFound = mergedFromIds.every(function(fid) { return !!idLookup[fid]; });
      if (allFound) {
        var collected = [];
        var allResolved = true;
        for (var fi = 0; fi < mergedFromIds.length; fi++) {
          var srcSeg = idLookup[mergedFromIds[fi]];
          var srcManual = !!(srcSeg.source === 'manual_written' || srcSeg.isManualWritten === true || String(srcSeg.id || '').indexOf('manual_') === 0);
          if (srcManual) continue;
          var srcNum = Math.floor(Number(srcSeg.segmentNumber) || 0) || (srcSeg.id ? (numMap[srcSeg.id] || 0) : 0);
          if (srcNum >= 1) {
            collected.push(srcNum);
          } else {
            allResolved = false;
          }
        }
        if (allResolved && collected.length > 0) {
          resolvedMergedIndices = Array.from(new Set(collected)).sort(function(a, b) { return a - b; });
        }
      }
    }

    var mergedSourceCount = 0;
    if (isMerged) {
      var rawSrcCount = Math.floor(Number(s.mergedSourceCount) || 0);
      if (rawSrcCount >= 1) {
        mergedSourceCount = rawSrcCount;
      } else if (mergedFromIds.length > 0) {
        mergedSourceCount = mergedFromIds.length;
      } else if (resolvedMergedIndices.length > 0) {
        mergedSourceCount = resolvedMergedIndices.length;
      }
    }

    var sourceLabel = 'AI 摘要';
    if (isManualRange) {
      sourceLabel = '手动指定范围';
    } else if (isManual) {
      sourceLabel = '手写摘要';
    } else if (isMerged) {
      var mergedTitle = formatMergedSegmentIndicesLabel(resolvedMergedIndices);
      if (mergedTitle) {
        sourceLabel = mergedTitle;
      } else if (mergedSourceCount > 0) {
        sourceLabel = '合并 ' + mergedSourceCount + ' 段摘要';
      } else {
        sourceLabel = 'AI 合并摘要';
      }
    }

    var sourceClass = isManual ? 'is-manual' : (isMerged ? 'is-merged' : 'is-ai');
    var sourceCountLabel = (isMerged && mergedSourceCount > 0) ? ('来源 ' + mergedSourceCount + ' 段') : '';
    var statusLabel = isCompacted ? '已合并压缩' : ((isMerged && !sourceCountLabel) ? '阶段综合' : '');
    var createdAt = Number(s.createdAt) || 0;
    var updatedAt = Number(s.updatedAt) || 0;
    var timeText = createdAt ? formatMemoryDate(createdAt) : '暂无时间记录';
    var isEdited = updatedAt > 0 && updatedAt > createdAt;
    return {
      isManual: isManual,
      isMerged: isMerged,
      isCompacted: isCompacted,
      hasRange: hasRange,
      rangeText: rangeText,
      segmentNumber: segmentNumber,
      segmentNumberLabel: segmentNumberLabel,
      mergedSourceCount: mergedSourceCount,
      sourceCountLabel: sourceCountLabel,
      mergedIndices: resolvedMergedIndices,
      sourceLabel: sourceLabel,
      sourceClass: sourceClass,
      statusLabel: statusLabel,
      timeText: timeText,
      isEdited: isEdited
    };
  }

  function safeSliceTimelineText(text, maxLen) {
    var str = String(text || '');
    if (maxLen <= 0) return '';
    if (str.length <= maxLen) return str;
    var end = maxLen;
    var code = str.charCodeAt(end - 1);
    if (code >= 0xD800 && code <= 0xDBFF) {
      end -= 1;
    }
    return str.slice(0, Math.max(0, end));
  }

  function buildTimelinePreviewText(text, maxChars) {
    var clean = String(text || '').trim();
    var limit = Number(maxChars) || 96;
    var lines = clean.split('\n');
    var truncatedByLines = lines.length > 3;
    var sliceBase = truncatedByLines ? lines.slice(0, 3).join('\n') : clean;
    if (sliceBase.length > limit) {
      return safeSliceTimelineText(sliceBase, limit).trimEnd() + '…';
    }
    return truncatedByLines ? (sliceBase.trimEnd() + '…') : clean;
  }

  function isTimelineContentLong(text) {
    var clean = String(text || '').trim();
    return clean.length > 96 || clean.split('\n').length > 3;
  }

  function compileUpdatedChatSummaryFields(chat, nextSegments) {
    var legacyBase = String((chat && chat.summaryLegacyBase) || '').trim();
    var compiled = '';
    if (M() && typeof M().buildShortTermSummaryContext === 'function') {
      compiled = M().buildShortTermSummaryContext({
        summary: '',
        summaryLegacyBase: legacyBase,
        summarySegments: Array.isArray(nextSegments) ? nextSegments : []
      }, 1400);
    } else {
      compiled = safeSliceTimelineText((Array.isArray(nextSegments) ? nextSegments : [])
        .filter(function(s) { return s && (s.status === 'active' || s.status === 'merged') && String(s.content || '').trim(); })
        .map(function(s) { return String(s.content || '').trim(); })
        .join('\n'), 1400);
    }
    return {
      summary: compiled,
      summaryLegacyBase: legacyBase
    };
  }

  function renderSummaryTimelineSectionHtml(targetChat, summaryText) {
    var ordered = sortSummarySegmentsChronologically(targetChat && targetChat.summarySegments);
    if (!ordered.length) {
      var emptySub = summaryText
        ? '当前对话仅包含早期整体摘要（见上方「阶段性摘要」），后续自动生成或手写保存的摘要片段会按时间顺序显示在这里。'
        : '暂无摘要片段。可等待自动摘要触发，或点击上方「立即摘要」「手写摘要」新增摘要记录。';
      return (
        '<div class="aiw-st-group-title" style="margin-top:16px;">摘要时间线</div>' +
        '<div class="aiw-st-card aiw-st-pad">' +
          '<div class="aiw-mem-empty aiw-ss-empty-inner">' +
            '<div class="aiw-mem-empty-icon"><i class="fa-regular fa-clock"></i></div>' +
            '<div class="aiw-mem-empty-title">暂无摘要时间线记录</div>' +
            '<div class="aiw-mem-empty-sub">' + escapeHtml(emptySub) + '</div>' +
          '</div>' +
        '</div>'
      );
    }

    var segNumMap = buildTimelineSegmentNumberMap(ordered);
    var expandedMap = _ctx.summaryTimelineExpandedIds || {};
    var itemsHtml = ordered.map(function(seg) {
      var meta = describeSummarySegment(seg, ordered, segNumMap);
      var fullText = String(seg.content || '').trim();
      var longFlag = isTimelineContentLong(fullText);
      var isExpanded = !!expandedMap[seg.id];
      var displayText = (!isExpanded && longFlag) ? buildTimelinePreviewText(fullText, 96) : fullText;

      return (
        '<div class="aiw-ss-tl-item' + (meta.isCompacted ? ' is-compacted' : '') + '" data-ss-tl-id="' + escapeHtml(seg.id) + '">' +
          '<div class="aiw-ss-tl-dot ' + escapeHtml(meta.sourceClass) + '" aria-hidden="true"></div>' +
          '<div class="aiw-ss-tl-card">' +
            '<div class="aiw-ss-tl-head">' +
              '<div class="aiw-ss-tl-badges">' +
                '<span class="aiw-ss-tl-source ' + escapeHtml(meta.sourceClass) + '">' + escapeHtml(meta.sourceLabel) + '</span>' +
                (meta.segmentNumberLabel ? '<span class="aiw-ss-tl-status">' + escapeHtml(meta.segmentNumberLabel) + '</span>' : '') +
                (meta.rangeText ? '<span class="aiw-ss-tl-range">' + escapeHtml(meta.rangeText) + '</span>' : '') +
                (meta.sourceCountLabel ? '<span class="aiw-ss-tl-status">' + escapeHtml(meta.sourceCountLabel) + '</span>' : '') +
                (meta.statusLabel ? '<span class="aiw-ss-tl-status">' + escapeHtml(meta.statusLabel) + '</span>' : '') +
              '</div>' +
              '<span class="aiw-ss-tl-time">' + escapeHtml(meta.timeText) + (meta.isEdited ? ' · 已编辑' : '') + '</span>' +
            '</div>' +
            '<div class="aiw-ss-tl-body' + (isExpanded ? ' is-expanded' : '') + '">' + escapeHtml(displayText) + '</div>' +
            '<div class="aiw-ss-tl-actions">' +
              (longFlag
                ? '<button type="button" class="aiw-ss-tl-btn" data-ss-tl-act="toggle" data-ss-tl-id="' + escapeHtml(seg.id) + '">' +
                    (isExpanded ? '<i class="fa-solid fa-chevron-up"></i> 收起' : '<i class="fa-solid fa-chevron-down"></i> 展开全文') +
                  '</button>'
                : '') +
              '<button type="button" class="aiw-ss-tl-btn" data-ss-tl-act="edit" data-ss-tl-id="' + escapeHtml(seg.id) + '">' +
                '<i class="fa-regular fa-pen-to-square"></i> 编辑' +
              '</button>' +
              '<button type="button" class="aiw-ss-tl-btn is-danger" data-ss-tl-act="delete" data-ss-tl-id="' + escapeHtml(seg.id) + '">' +
                '<i class="fa-regular fa-trash-can"></i> 删除' +
              '</button>' +
            '</div>' +
          '</div>' +
        '</div>'
      );
    }).join('');

    return (
      '<div class="aiw-st-group-title" style="margin-top:16px;">摘要时间线 · ' + ordered.length + ' 条</div>' +
      '<div class="aiw-st-card aiw-st-pad">' +
        '<div class="aiw-ss-timeline" id="aiw-ss-timeline">' + itemsHtml + '</div>' +
      '</div>'
    );
  }

  // ===== 视图 7B：短期摘要独立页面 =====
  function renderShortSummaryHtml() {
    var ms = _ctx.memorySettings || {};
    var bounds = (S() && S().MEMORY_SETTING_BOUNDS) || {
      recentRawMessagesLimit: { min: 2, max: 60, def: 20 },
      summaryIntervalMessages: { min: 4, max: 100, def: 20 },
      summaryMergeThreshold: { min: 2, max: 30, def: 10 }
    };
    var recentLimitVal = Number(ms.recentRawMessagesLimit) || bounds.recentRawMessagesLimit.def;
    var intervalVal = Number(ms.summaryIntervalMessages) || bounds.summaryIntervalMessages.def;
    var mergeThresholdVal = Number(ms.summaryMergeThreshold) || bounds.summaryMergeThreshold.def;
    var autoSummaryOn = ms.autoSummary !== false;
    var summaryApiCfg = (_ctx.summaryApiConfig && typeof _ctx.summaryApiConfig === 'object')
      ? _ctx.summaryApiConfig
      : { baseUrl: '', apiKey: '', model: '', temperature: 0.1, complete: false };
    var hasSavedSummaryKey = !!String(summaryApiCfg.apiKey || '').trim();
    var maskedSummaryKey = hasSavedSummaryKey
      ? ((AI() && typeof AI().maskApiKey === 'function') ? AI().maskApiKey(summaryApiCfg.apiKey) : '••••')
      : '';
    var independentModelReady = !!(
      summaryApiCfg.complete &&
      (typeof (S() && S().isSummaryApiComplete) !== 'function' || S().isSummaryApiComplete(summaryApiCfg))
    );
    var summaryModelMode = (ms.summaryModelMode === 'independent' && independentModelReady) ? 'independent' : 'follow_chat';
    var summaryApiTempVal = Number.isFinite(Number(summaryApiCfg.temperature)) ? Number(summaryApiCfg.temperature) : 0.1;
    var hasAnySummaryApiField = !!(summaryApiCfg.baseUrl || hasSavedSummaryKey || summaryApiCfg.model);
    var summaryApiPanelOpen = !!_ctx.summaryApiPanelOpen;
    var maxCustomPromptLen = (S() && Number(S().MAX_CUSTOM_SUMMARY_PROMPT_LENGTH)) || 1000;
    var customPromptVal = (_ctx.summaryCustomPromptDraft !== null && _ctx.summaryCustomPromptDraft !== undefined)
      ? String(_ctx.summaryCustomPromptDraft)
      : String(ms.customSummaryPrompt || '');
    var customPromptLen = customPromptVal.replace(/\r\n/g, '\n').length;
    var customPromptOver = customPromptLen > maxCustomPromptLen;

    var chats = Array.isArray(_ctx.chats) ? _ctx.chats : [];
    var targetChat = resolveSummaryTargetChat();
    var cleanMsgs = targetChat && Array.isArray(targetChat.messages)
      ? targetChat.messages.filter(function(m) { return m && (m.role === 'user' || m.role === 'assistant') && String(m.content || '').trim(); })
      : [];
    var summaryUpTo = targetChat ? Math.min(cleanMsgs.length, Math.max(0, Number(targetChat.summaryUpToCount) || 0)) : 0;
    var unsummarizedCount = Math.max(0, cleanMsgs.length - summaryUpTo);
    var summaryText = '';
    if (targetChat) {
      summaryText = (M() && typeof M().buildShortTermSummaryContext === 'function')
        ? M().buildShortTermSummaryContext(targetChat)
        : String(targetChat.summary || '').trim();
    }
    var summaryTime = targetChat && targetChat.summaryUpdatedAt ? formatMemoryDate(targetChat.summaryUpdatedAt) : '';

    var chatSegments = targetChat && Array.isArray(targetChat.summarySegments) ? targetChat.summarySegments : [];
    var activeSegmentCount = chatSegments.filter(function(s) {
      if (!s || s.status !== 'active' || !String(s.content || '').trim()) return false;
      var idStr = String(s.id || '');
      var isMan = !!(s.source === 'manual_range' || s.isManualRange === true || idStr.indexOf('manual_range_') === 0 || s.source === 'manual_written' || s.isManualWritten === true || idStr.indexOf('manual_') === 0);
      return !isMan;
    }).length;
    var mergedSegmentCount = chatSegments.filter(function(s) { return s && s.status === 'merged'; }).length;

    var chatSummaryTasks = targetChat
      ? (Array.isArray(_ctx.memoryTasks) ? _ctx.memoryTasks : []).filter(function(t) {
          return t && (t.type === 'summarize_chat' || t.type === 'summarize_range' || t.type === 'merge_summary') && t.chatId === targetChat.id;
        })
      : [];
    var latestTask = chatSummaryTasks[0] || null;
    var taskStatusText = latestTask
      ? (MEMORY_TASK_STATUS_MAP[latestTask.status] || latestTask.status || '等待中')
      : (summaryText ? '已完成' : '未触发');
    var taskStatusCls = latestTask ? ('is-' + (latestTask.status || 'pending')) : (summaryText ? 'is-saved' : 'is-idle');

    var settingsCardHtml = (
      '<div class="aiw-st-group-title">摘要设置</div>' +
      '<div class="aiw-st-card">' +
        '<div class="aiw-st-row aiw-st-row-static">' +
          '<div class="aiw-st-row-col">' +
            '<div class="aiw-st-row-label">自动摘要</div>' +
            '<div class="aiw-st-row-desc">开启后按新消息增量自动生成与合并摘要；关闭后不影响读取已有摘要</div>' +
          '</div>' +
          '<label class="aiw-switch">' +
            '<input type="checkbox" id="aiw-ss-auto-summary"' + (autoSummaryOn ? ' checked' : '') + '>' +
            '<span class="aiw-switch-track"></span>' +
          '</label>' +
        '</div>' +
        '<div class="aiw-ss-settings-body">' +
          '<div class="aiw-ss-settings-grid">' +
            '<div class="aiw-ss-setting-field">' +
              '<label class="aiw-field-label" for="aiw-ss-recent-limit">最近原始消息（' + bounds.recentRawMessagesLimit.min + '-' + bounds.recentRawMessagesLimit.max + ' 条）</label>' +
              '<div class="aiw-ss-input-wrap">' +
                '<input type="number" inputmode="numeric" class="aiw-field-input" id="aiw-ss-recent-limit" min="' + bounds.recentRawMessagesLimit.min + '" max="' + bounds.recentRawMessagesLimit.max + '" value="' + escapeHtml(String(recentLimitVal)) + '">' +
                '<span class="aiw-ss-input-unit">条</span>' +
              '</div>' +
              '<div class="aiw-ss-field-hint">按实际消息条数保留直接带入上下文的最近原文</div>' +
            '</div>' +
            '<div class="aiw-ss-setting-field">' +
              '<label class="aiw-field-label" for="aiw-ss-interval-msgs">每 N 条新消息自动摘要（' + bounds.summaryIntervalMessages.min + '-' + bounds.summaryIntervalMessages.max + ' 条）</label>' +
              '<div class="aiw-ss-input-wrap">' +
                '<input type="number" inputmode="numeric" class="aiw-field-input" id="aiw-ss-interval-msgs" min="' + bounds.summaryIntervalMessages.min + '" max="' + bounds.summaryIntervalMessages.max + '" value="' + escapeHtml(String(intervalVal)) + '">' +
                '<span class="aiw-ss-input-unit">条</span>' +
              '</div>' +
              '<div class="aiw-ss-field-hint">超出近期保留窗口的未摘要新消息达到此条数时自动触发</div>' +
            '</div>' +
            '<div class="aiw-ss-setting-field">' +
              '<label class="aiw-field-label" for="aiw-ss-merge-threshold">每 N 条独立摘要合并（' + bounds.summaryMergeThreshold.min + '-' + bounds.summaryMergeThreshold.max + ' 条）</label>' +
              '<div class="aiw-ss-input-wrap">' +
                '<input type="number" inputmode="numeric" class="aiw-field-input" id="aiw-ss-merge-threshold" min="' + bounds.summaryMergeThreshold.min + '" max="' + bounds.summaryMergeThreshold.max + '" value="' + escapeHtml(String(mergeThresholdVal)) + '">' +
                '<span class="aiw-ss-input-unit">条</span>' +
              '</div>' +
              '<div class="aiw-ss-field-hint">未合并独立摘要段满此条数时自动压缩为综合摘要</div>' +
            '</div>' +
            '<div class="aiw-ss-setting-field">' +
              '<div class="aiw-ss-model-header">' +
                '<div class="aiw-field-label">摘要模型</div>' +
                '<button type="button" class="aiw-ss-model-expand-btn" id="aiw-ss-ind-toggle" aria-expanded="' + (summaryApiPanelOpen ? 'true' : 'false') + '">' +
                  (summaryApiPanelOpen ? '收起独立配置' : (independentModelReady ? '编辑独立配置' : '配置独立模型')) +
                '</button>' +
              '</div>' +
              '<div class="aiw-ss-model-radio-group" role="radiogroup" aria-label="摘要模型">' +
                '<label class="aiw-ss-model-option' + (summaryModelMode === 'follow_chat' ? ' is-active' : '') + '">' +
                  '<input type="radio" name="aiw-ss-model-mode" value="follow_chat"' + (summaryModelMode === 'follow_chat' ? ' checked' : '') + '>' +
                  '<span class="aiw-ss-model-option-body">' +
                    '<span class="aiw-ss-model-option-head">' +
                      '<span class="aiw-ss-model-option-title">跟随本对话</span>' +
                    '</span>' +
                    '<span class="aiw-ss-model-option-desc">按各对话自身使用的模型执行摘要与合并</span>' +
                  '</span>' +
                '</label>' +
                '<label class="aiw-ss-model-option' + (summaryModelMode === 'independent' ? ' is-active' : '') + (!independentModelReady ? ' is-disabled' : '') + '" id="aiw-ss-ind-option" aria-disabled="' + (!independentModelReady ? 'true' : 'false') + '">' +
                  '<input type="radio" name="aiw-ss-model-mode" value="independent"' + (summaryModelMode === 'independent' ? ' checked' : '') + (!independentModelReady ? ' disabled' : '') + '>' +
                  '<span class="aiw-ss-model-option-body">' +
                    '<span class="aiw-ss-model-option-head">' +
                      '<span class="aiw-ss-model-option-title">使用独立摘要模型</span>' +
                      (independentModelReady
                        ? '<span class="aiw-ss-model-badge is-ready">已配置</span>'
                        : '<span class="aiw-ss-coming-soon">未配置</span>') +
                    '</span>' +
                    '<span class="aiw-ss-model-option-desc">' +
                      (independentModelReady
                        ? ('已配置模型：' + escapeHtml(summaryApiCfg.model) + '（温度 ' + escapeHtml(String(summaryApiTempVal)) + '），与主聊天 API 隔离')
                        : '配置不完整时保持「跟随本对话」，请先完成下方独立模型配置') +
                    '</span>' +
                  '</span>' +
                '</label>' +
              '</div>' +
              (summaryApiPanelOpen
                ? (
                  '<div class="aiw-ss-model-panel" id="aiw-ss-ind-panel">' +
                    '<div class="aiw-ss-setting-field">' +
                      '<label class="aiw-field-label" for="aiw-ss-ind-baseurl">Base URL</label>' +
                      '<input type="url" class="aiw-field-input" id="aiw-ss-ind-baseurl" placeholder="https://api.openai.com/v1" autocomplete="off" value="' + escapeHtml(summaryApiCfg.baseUrl || '') + '">' +
                    '</div>' +
                    '<div class="aiw-ss-setting-field">' +
                      '<label class="aiw-field-label" for="aiw-ss-ind-apikey">API Key</label>' +
                      '<input type="password" class="aiw-field-input" id="aiw-ss-ind-apikey" placeholder="' + (hasSavedSummaryKey ? '留空保持已保存密钥，输入新值则更新' : '请输入独立摘要 API Key') + '" autocomplete="new-password" value="">' +
                      '<div class="aiw-ss-model-key-meta">' +
                        (hasSavedSummaryKey
                          ? ('<span>已保存：' + escapeHtml(maskedSummaryKey || '••••') + '（留空保存将保留原密钥）</span>' +
                             '<button type="button" class="aiw-ss-model-key-clear" id="aiw-ss-ind-clear-key">清除 API Key</button>')
                          : '<span>尚未保存 API Key</span>') +
                      '</div>' +
                    '</div>' +
                    '<div class="aiw-ss-setting-field">' +
                      '<label class="aiw-field-label" for="aiw-ss-ind-model">模型名称</label>' +
                      '<input type="text" class="aiw-field-input" id="aiw-ss-ind-model" placeholder="例如 gpt-4o-mini" autocomplete="off" value="' + escapeHtml(summaryApiCfg.model || '') + '">' +
                    '</div>' +
                    '<div class="aiw-ss-setting-field">' +
                      '<label class="aiw-field-label" for="aiw-ss-ind-temp">温度（0–2，默认 0.1）</label>' +
                      '<input type="number" inputmode="decimal" step="0.05" min="0" max="2" class="aiw-field-input" id="aiw-ss-ind-temp" value="' + escapeHtml(String(summaryApiTempVal)) + '">' +
                    '</div>' +
                    '<div class="aiw-ss-ind-actions">' +
                      (hasAnySummaryApiField
                        ? '<button type="button" class="aiw-st-btn-secondary aiw-st-btn-sm" id="aiw-ss-ind-clear-all">清空配置</button>'
                        : '<span></span>') +
                      '<button type="button" class="aiw-st-btn-primary aiw-st-btn-sm" id="aiw-ss-ind-save">保存独立配置</button>' +
                    '</div>' +
                  '</div>'
                )
                : '') +
            '</div>' +
            '<div class="aiw-ss-setting-field">' +
              '<div class="aiw-ss-prompt-header">' +
                '<label class="aiw-field-label" for="aiw-ss-custom-prompt">自定义摘要要求</label>' +
                '<span class="aiw-ss-prompt-counter' + (customPromptOver ? ' is-over' : '') + '" id="aiw-ss-custom-prompt-count">' + escapeHtml(String(customPromptLen)) + ' / ' + escapeHtml(String(maxCustomPromptLen)) + ' 字</span>' +
              '</div>' +
              '<textarea class="aiw-field-textarea aiw-ss-prompt-textarea' + (customPromptOver ? ' is-invalid' : '') + '" id="aiw-ss-custom-prompt" rows="4" placeholder="例如：重点记录人物关系、重要决定、未完成事项。">' + escapeHtml(customPromptVal) + '</textarea>' +
              '<div class="aiw-ss-field-hint' + (customPromptOver ? ' is-error' : '') + '" id="aiw-ss-custom-prompt-hint">' +
                (customPromptOver
                  ? ('已超出 ' + escapeHtml(String(maxCustomPromptLen)) + ' 字上限（超出 ' + escapeHtml(String(customPromptLen - maxCustomPromptLen)) + ' 字），请精简后再保存')
                  : ('可选，最多 ' + escapeHtml(String(maxCustomPromptLen)) + ' 字；留空时保持默认摘要行为')) +
              '</div>' +
            '</div>' +
          '</div>' +
          '<div class="aiw-ss-settings-actions">' +
            '<span class="aiw-ss-settings-scope-hint">仅作用于知屿 · 修改阈值不会重复摘要已处理消息</span>' +
            '<button type="button" class="aiw-st-btn-primary aiw-st-btn-sm" id="aiw-ss-settings-save">保存摘要设置</button>' +
          '</div>' +
        '</div>' +
      '</div>'
    );

    var selectorHtml = chats.length
      ? (
        '<div class="aiw-st-card aiw-st-pad" style="margin-top:14px;">' +
          '<div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">' +
            '<label class="aiw-field-label" for="aiw-ss-chat-select" style="margin:0;">切换聊天查看摘要</label>' +
            '<div style="display:flex; gap:6px; flex-wrap:wrap; justify-content:flex-end;">' +
              '<button type="button" class="aiw-st-btn-secondary aiw-st-btn-sm" id="aiw-ss-trigger-summary" style="display:inline-flex; align-items:center; gap:4px;">' +
                '<i class="fa-solid fa-wand-magic-sparkles"></i> 立即摘要' +
              '</button>' +
              '<button type="button" class="aiw-st-btn-secondary aiw-st-btn-sm" id="aiw-ss-range-summary" style="display:inline-flex; align-items:center; gap:4px;">' +
                '<i class="fa-solid fa-sliders"></i> 指定范围' +
              '</button>' +
              '<button type="button" class="aiw-st-btn-secondary aiw-st-btn-sm" id="aiw-ss-manual-summary" style="display:inline-flex; align-items:center; gap:4px;">' +
                '<i class="fa-solid fa-pen-nib"></i> 手写摘要' +
              '</button>' +
            '</div>' +
          '</div>' +
          '<select class="aiw-api-select" id="aiw-ss-chat-select">' +
            chats.map(function(c) {
              var selected = targetChat && c.id === targetChat.id ? ' selected' : '';
              var hasSum = !!(c && (String(c.summary || '').trim() || (Array.isArray(c.summarySegments) && c.summarySegments.some(function(s) { return s && (s.status === 'active' || s.status === 'merged') && String(s.content || '').trim(); }))));
              return '<option value="' + escapeHtml(c.id) + '"' + selected + '>' + escapeHtml(c.title || '新对话') + (hasSum ? '（已有摘要）' : '（暂无摘要）') + '</option>';
            }).join('') +
          '</select>' +
        '</div>'
      )
      : '';

    var mainBodyHtml = '';
    if (!targetChat) {
      mainBodyHtml = (
        '<div class="aiw-mem-empty" style="margin-top:12px;">' +
          '<div class="aiw-mem-empty-icon"><i class="fa-regular fa-file-lines"></i></div>' +
          '<div class="aiw-mem-empty-title">暂无可查看的对话</div>' +
          '<div class="aiw-mem-empty-sub">创建对话并发送消息后，达到摘要条件时系统会自动生成该对话的阶段性摘要。</div>' +
        '</div>'
      );
    } else {
      var summarizedRangeText = summaryUpTo > 0 ? ('第 1–' + summaryUpTo + ' 条') : '0 条';
      var emptyReasonText = autoSummaryOn
        ? ('当前对话尚未触发阶段性摘要（超出最近 ' + escapeHtml(String(recentLimitVal)) + ' 条原文窗口且累计新增满 ' + escapeHtml(String(intervalVal)) + ' 条消息时会自动生成）。')
        : '自动摘要当前已关闭，如需自动生成新摘要请在上方开启。';
      var summaryContentHtml = summaryText
        ? (
          '<div class="aiw-rm-summary-box">' +
            '<div class="aiw-rm-summary-head">' +
              '<span>阶段性摘要内容</span>' +
              '<span>' + (summaryTime ? ('生成于 ' + escapeHtml(summaryTime)) : '暂无时间记录') + '</span>' +
            '</div>' +
            '<div class="aiw-rm-summary-text">' + escapeHtml(summaryText) + '</div>' +
            '<div class="aiw-ss-meta-row">' +
              '<span>已摘要范围：' + escapeHtml(summarizedRangeText) + '（共 ' + summaryUpTo + ' 条）</span>' +
              '<span>尚未摘要：' + unsummarizedCount + ' 条</span>' +
            '</div>' +
          '</div>'
        )
        : (
          '<div class="aiw-mem-empty aiw-ss-empty-inner">' +
            '<div class="aiw-mem-empty-icon"><i class="fa-regular fa-file-lines"></i></div>' +
            '<div class="aiw-mem-empty-title">当前对话暂无短期摘要</div>' +
            '<div class="aiw-mem-empty-sub">' + emptyReasonText + '</div>' +
          '</div>'
        );

      var segmentInfoHtml = (activeSegmentCount > 0 || mergedSegmentCount > 0)
        ? (
          '<div class="aiw-ss-info-line">' +
            '<span>分段摘要状态</span>' +
            '<span>独立段 ' + activeSegmentCount + ' / ' + mergeThresholdVal + ' 条' + (mergedSegmentCount > 0 ? (' · 已合并 ' + mergedSegmentCount + ' 组') : '') + '</span>' +
          '</div>'
        )
        : '';

      var hasFailedSummaryTask = chatSummaryTasks.some(function(t) {
        return t && (t.status === 'failed' || t.status === 'retry_waiting');
      });
      var taskHistoryHtml = chatSummaryTasks.length
        ? (
          '<div class="aiw-st-group-title" style="margin-top:16px; display:flex; align-items:center; justify-content:space-between;">' +
            '<span>该对话的摘要任务状态</span>' +
            (hasFailedSummaryTask
              ? '<button type="button" class="aiw-st-btn-secondary aiw-st-btn-sm" id="aiw-ss-retry-tasks"><i class="fa-solid fa-rotate-right"></i> 重试失败</button>'
              : '') +
          '</div>' +
          '<div class="aiw-st-card aiw-st-pad">' +
            '<div class="aiw-mem-task-list">' +
              chatSummaryTasks.slice(0, 6).map(function(t) {
                var stText = MEMORY_TASK_STATUS_MAP[t.status] || t.status || '等待中';
                var tTime = formatMemoryDate(t.updatedAt || t.createdAt);
                var taskTitle = t.type === 'merge_summary' ? '摘要合并任务' : (t.type === 'summarize_range' ? '指定范围摘要任务' : '短期摘要任务');
                var fallbackResultText = t.status === 'saved'
                  ? '摘要已更新'
                  : (t.status === 'failed'
                    ? '执行失败'
                    : (t.status === 'retry_waiting'
                      ? '等待自动重试'
                      : (t.status === 'running'
                        ? '执行中'
                        : (t.status === 'skipped' ? '已跳过' : '等待执行'))));
                var rawSummaryText = String(t.resultSummary || '').trim();
                var displayResultText = (rawSummaryText && !(rawSummaryText === '等待执行' && t.status && t.status !== 'pending'))
                  ? rawSummaryText
                  : fallbackResultText;
                return (
                  '<div class="aiw-mem-task-item is-' + escapeHtml(t.status || 'pending') + '">' +
                    '<div class="aiw-mem-task-top">' +
                      '<span class="aiw-mem-task-type">' + taskTitle + (t.attempts ? (' · 第 ' + t.attempts + ' 次') : '') + '</span>' +
                      '<span class="aiw-mem-task-badge is-' + escapeHtml(t.status || 'pending') + '">' + escapeHtml(stText) + '</span>' +
                    '</div>' +
                    '<div class="aiw-mem-task-meta">' +
                      '<span>' + (tTime ? escapeHtml(tTime) : '刚刚') + '</span>' +
                      '<span>' + escapeHtml(displayResultText) + '</span>' +
                    '</div>' +
                    ((t.status === 'failed' || t.status === 'retry_waiting') && t.lastError
                      ? '<div class="aiw-mem-task-err">失败原因：' + escapeHtml(t.lastError) + '</div>'
                      : '') +
                  '</div>'
                );
              }).join('') +
            '</div>' +
          '</div>'
        )
        : '';

      var timelineHtml = renderSummaryTimelineSectionHtml(targetChat, summaryText);

      mainBodyHtml = (
        '<div class="aiw-st-group-title" style="margin-top:16px;">摘要状态概览 · ' + escapeHtml(targetChat.title || '新对话') + '</div>' +
        '<div class="aiw-st-card aiw-st-pad">' +
          '<div class="aiw-rm-stats-row">' +
            '<div class="aiw-rm-stat"><span class="aiw-rm-stat-num">' + escapeHtml(summarizedRangeText) + '</span><span class="aiw-rm-stat-lbl">已摘要范围/条数</span></div>' +
            '<div class="aiw-rm-stat"><span class="aiw-rm-stat-num">' + unsummarizedCount + ' 条</span><span class="aiw-rm-stat-lbl">尚未摘要消息</span></div>' +
            '<div class="aiw-rm-stat"><span class="aiw-ss-status-pill ' + escapeHtml(taskStatusCls) + '">' + escapeHtml(taskStatusText) + '</span><span class="aiw-ss-status-lbl">摘要任务状态</span></div>' +
          '</div>' +
          '<div class="aiw-ss-info-line">' +
            '<span>摘要生成时间</span>' +
            '<span>' + (summaryTime ? escapeHtml(summaryTime) : '尚未生成') + '</span>' +
          '</div>' +
          segmentInfoHtml +
        '</div>' +

        '<div class="aiw-st-group-title" style="margin-top:16px;">阶段性摘要</div>' +
        '<div class="aiw-st-card aiw-st-pad">' + summaryContentHtml + '</div>' +
        timelineHtml +
        taskHistoryHtml
      );
    }

    return (
      '<div class="aiw-st-topbar">' +
        '<button type="button" class="aiw-circle-btn" id="aiw-st-sub-back" aria-label="返回记忆设置">' +
          '<i class="fa-solid fa-arrow-left"></i>' +
        '</button>' +
        '<div class="aiw-st-topbar-title">短期摘要</div>' +
        '<div class="aiw-st-topbar-spacer"></div>' +
      '</div>' +

      '<div class="aiw-st-scroll">' +
        settingsCardHtml +
        selectorHtml +
        mainBodyHtml +
      '</div>'
    );
  }

  function openEditSummarySegmentModal(chatId, segId) {
    var targetChat = (_ctx.chats || []).find(function(c) { return c && c.id === chatId; }) || resolveSummaryTargetChat();
    if (!targetChat || !targetChat.id) {
      notifyToast('未找到当前聊天');
      return;
    }
    var segments = Array.isArray(targetChat.summarySegments) ? targetChat.summarySegments : [];
    var seg = segments.find(function(item) { return item && item.id === segId; });
    if (!seg) {
      notifyToast('未找到要编辑的摘要片段');
      return;
    }
    var orderedSegs = sortSummarySegmentsChronologically(segments);
    var segNumMap = buildTimelineSegmentNumberMap(orderedSegs);
    var meta = describeSummarySegment(seg, orderedSegs, segNumMap);
    var metaChips = [meta.sourceLabel];
    if (meta.segmentNumberLabel) metaChips.push(meta.segmentNumberLabel);
    if (meta.rangeText) metaChips.push(meta.rangeText);
    if (meta.sourceCountLabel) metaChips.push(meta.sourceCountLabel);
    metaChips.push(meta.timeText);

    var bodyHtml =
      '<div class="aiw-ss-edit-meta">' + escapeHtml(metaChips.join(' · ')) + '</div>' +
      '<label class="aiw-field-label" for="aiw-ss-edit-seg-input">摘要内容</label>' +
      '<textarea class="aiw-field-textarea" id="aiw-ss-edit-seg-input" rows="6" maxlength="1200" placeholder="请输入摘要内容..."></textarea>';

    var footerHtml =
      '<button type="button" class="aiw-st-btn-secondary aiw-st-btn-sm" id="aiw-ss-edit-seg-cancel">取消</button>' +
      '<button type="button" class="aiw-st-btn-primary aiw-st-btn-sm" id="aiw-ss-edit-seg-save">保存修改</button>';

    var modal = showCustomModal('编辑摘要片段', bodyHtml, footerHtml);
    if (!modal) return;
    var inputEl = modal.querySelector('#aiw-ss-edit-seg-input');
    var cancelBtn = modal.querySelector('#aiw-ss-edit-seg-cancel');
    var saveBtn = modal.querySelector('#aiw-ss-edit-seg-save');
    if (inputEl) {
      inputEl.value = String(seg.content || '');
      setTimeout(function() { inputEl.focus(); }, 20);
    }
    if (cancelBtn) cancelBtn.addEventListener('click', closeModalOverlay);

    var isSaving = false;
    if (saveBtn && inputEl) {
      saveBtn.addEventListener('click', async function() {
        var nextContent = String(inputEl.value || '').trim();
        if (!nextContent) {
          notifyToast('摘要内容不能为空');
          inputEl.focus();
          return;
        }
        if (isSaving) return;
        isSaving = true;
        saveBtn.disabled = true;
        saveBtn.textContent = '保存中...';

        try {
          var latestChat = await S().getChat(targetChat.id);
          if (!latestChat) {
            throw new Error('聊天记录不存在');
          }
          var latestSegs = Array.isArray(latestChat.summarySegments) ? latestChat.summarySegments.slice() : [];
          var foundIdx = -1;
          for (var i = 0; i < latestSegs.length; i++) {
            if (latestSegs[i] && latestSegs[i].id === segId) {
              foundIdx = i;
              break;
            }
          }
          if (foundIdx === -1) {
            closeModalOverlay();
            notifyToast('该摘要片段已不存在');
            await refreshAllData();
            renderCurrentView();
            return;
          }

          var nowTs = Date.now();
          var origSeg = latestSegs[foundIdx];
          latestSegs[foundIdx] = Object.assign({}, origSeg, {
            content: nextContent.slice(0, 1200),
            updatedAt: nowTs
          });

          var compiled = compileUpdatedChatSummaryFields(latestChat, latestSegs);
          // 仅更新目标摘要片段与汇总展示，绝不改动 summaryUpToCount，防止旧消息被重复摘要
          await S().saveChat({
            id: latestChat.id,
            summary: compiled.summary,
            summaryLegacyBase: compiled.summaryLegacyBase,
            summarySegments: latestSegs,
            summaryUpdatedAt: nowTs,
            updatedAt: latestChat.updatedAt || nowTs
          });

          closeModalOverlay();
          await refreshAllData();
          notifyWorkspaceStateChanged();
          renderCurrentView();
          notifyToast('摘要已更新');
        } catch (err) {
          console.warn('[AiWorkspaceSettings] edit summary segment failed:', err);
          notifyToast('保存摘要修改失败，请稍后重试');
          isSaving = false;
          saveBtn.disabled = false;
          saveBtn.textContent = '保存修改';
        }
      });
    }
  }

  function confirmDeleteSummarySegment(chatId, segId) {
    var targetChat = (_ctx.chats || []).find(function(c) { return c && c.id === chatId; }) || resolveSummaryTargetChat();
    if (!targetChat || !targetChat.id) {
      notifyToast('未找到当前聊天');
      return;
    }
    var segments = Array.isArray(targetChat.summarySegments) ? targetChat.summarySegments : [];
    var seg = segments.find(function(item) { return item && item.id === segId; });
    if (!seg) {
      notifyToast('未找到要删除的摘要片段');
      return;
    }
    var orderedSegs = sortSummarySegmentsChronologically(segments);
    var segNumMap = buildTimelineSegmentNumberMap(orderedSegs);
    var meta = describeSummarySegment(seg, orderedSegs, segNumMap);
    var detailParts = [];
    if (meta.rangeText) detailParts.push(meta.rangeText);
    if (meta.sourceCountLabel) detailParts.push(meta.sourceCountLabel);
    var msgText = '确定要删除这条' + meta.sourceLabel +
      (detailParts.length ? ('（' + detailParts.join(' · ') + '）') : '') +
      '吗？删除后仅移除选中的摘要片段，不会修改已摘要消息进度，旧消息不会被重复摘要。';

    showConfirmModal('删除摘要片段', msgText, '确认删除', true, async function() {
      try {
        var latestChat = await S().getChat(targetChat.id);
        if (!latestChat) return;
        var latestSegs = Array.isArray(latestChat.summarySegments) ? latestChat.summarySegments : [];
        var removedSeg = latestSegs.find(function(item) { return item && item.id === segId; });
        if (!removedSeg) {
          await refreshAllData();
          renderCurrentView();
          return;
        }
        var nextSegs = latestSegs.filter(function(item) { return item && item.id !== segId; });
        var preservedUpToCount = Math.max(
          Math.max(0, Math.floor(Number(latestChat.summaryUpToCount) || 0)),
          Math.max(0, Math.floor(Number(removedSeg.endMessageIndex) || 0))
        );
        var compiled = compileUpdatedChatSummaryFields(latestChat, nextSegs);
        var hasLiveOrLegacy = !!(compiled.summary || nextSegs.length);

        await S().saveChat({
          id: latestChat.id,
          summary: compiled.summary,
          summaryLegacyBase: compiled.summaryLegacyBase,
          summarySegments: nextSegs,
          summaryUpToCount: preservedUpToCount,
          summaryUpdatedAt: hasLiveOrLegacy ? Date.now() : 0,
          updatedAt: latestChat.updatedAt || Date.now()
        });

        if (_ctx.summaryTimelineExpandedIds) {
          delete _ctx.summaryTimelineExpandedIds[segId];
        }
        await refreshAllData();
        notifyWorkspaceStateChanged();
        renderCurrentView();
        notifyToast('已删除该摘要片段');
      } catch (err) {
        console.warn('[AiWorkspaceSettings] delete summary segment failed:', err);
        notifyToast('删除摘要片段失败，请稍后重试');
      }
    });
  }

  function bindShortSummaryEvents(layer) {
    var chatSelect = layer.querySelector('#aiw-ss-chat-select');
    if (chatSelect) {
      chatSelect.addEventListener('change', function() {
        _ctx.summarySelectedChatId = chatSelect.value;
        _ctx.summaryTimelineExpandedIds = {};
        renderCurrentView();
      });
    }

    layer.querySelectorAll('[data-ss-tl-act]').forEach(function(btn) {
      btn.addEventListener('click', function() {
        var act = btn.getAttribute('data-ss-tl-act');
        var segId = String(btn.getAttribute('data-ss-tl-id') || '').trim();
        var targetChat = resolveSummaryTargetChat();
        if (!segId || !targetChat || !targetChat.id) return;

        if (act === 'toggle') {
          if (!_ctx.summaryTimelineExpandedIds || typeof _ctx.summaryTimelineExpandedIds !== 'object') {
            _ctx.summaryTimelineExpandedIds = {};
          }
          _ctx.summaryTimelineExpandedIds[segId] = !_ctx.summaryTimelineExpandedIds[segId];
          renderCurrentView();
        } else if (act === 'edit') {
          openEditSummarySegmentModal(targetChat.id, segId);
        } else if (act === 'delete') {
          confirmDeleteSummarySegment(targetChat.id, segId);
        }
      });
    });

    var manualSummaryBtn = layer.querySelector('#aiw-ss-manual-summary');
    if (manualSummaryBtn) {
      manualSummaryBtn.addEventListener('click', function() {
        var targetChat = resolveSummaryTargetChat();
        if (!targetChat || !targetChat.id) {
          notifyToast('请先选择一个有效的聊天');
          return;
        }

        var bodyHtml =
          '<div class="aiw-import-box">' +
            '<label class="aiw-field-label" for="aiw-manual-summary-input">输入手写摘要内容（支持多行）</label>' +
            '<textarea class="aiw-field-textarea" id="aiw-manual-summary-input" rows="6" placeholder="在此输入自定义的手写阶段摘要或备注..."></textarea>' +
          '</div>';

        var footerHtml =
          '<button type="button" class="aiw-st-btn-secondary" id="aiw-manual-summary-cancel">取消</button>' +
          '<button type="button" class="aiw-st-btn-primary" id="aiw-manual-summary-save">保存</button>';

        var modal = showCustomModal('手写摘要 · ' + (targetChat.title || '当前聊天'), bodyHtml, footerHtml);
        if (!modal) return;

        var cancelBtn = modal.querySelector('#aiw-manual-summary-cancel');
        var saveBtn = modal.querySelector('#aiw-manual-summary-save');
        var inputEl = modal.querySelector('#aiw-manual-summary-input');

        if (cancelBtn) {
          cancelBtn.addEventListener('click', closeModalOverlay);
        }

        var isSaving = false;
        if (saveBtn && inputEl) {
          saveBtn.addEventListener('click', async function() {
            var val = String(inputEl.value || '').trim();
            if (!val) {
              notifyToast('摘要内容不能为空');
              return;
            }
            if (isSaving) return;
            isSaving = true;
            saveBtn.disabled = true;
            saveBtn.textContent = '保存中...';

            try {
              var latestChat = await S().getChat(targetChat.id) || targetChat;
              var segments = Array.isArray(latestChat.summarySegments) ? latestChat.summarySegments.slice() : [];
              var legacyBase = String(latestChat.summaryLegacyBase || '').trim();
              if (!legacyBase && segments.length === 0 && String(latestChat.summary || '').trim()) {
                legacyBase = String(latestChat.summary || '').trim();
              }
              var nowTs = Date.now();
              var curUpTo = Number(latestChat.summaryUpToCount) || 0;
              var newSeg = {
                id: 'manual_' + nowTs + '_' + Math.random().toString(36).slice(2, 7),
                startMessageIndex: curUpTo,
                endMessageIndex: curUpTo,
                content: val.slice(0, 1200),
                createdAt: nowTs,
                status: 'active',
                source: 'manual_written',
                isManualWritten: true
              };
              segments.push(newSeg);

              var compiled = compileUpdatedChatSummaryFields(
                Object.assign({}, latestChat, { summaryLegacyBase: legacyBase }),
                segments
              );
              await S().saveChat({
                id: latestChat.id,
                summary: compiled.summary,
                summaryLegacyBase: compiled.summaryLegacyBase,
                summarySegments: segments,
                summaryUpdatedAt: nowTs,
                updatedAt: latestChat.updatedAt || nowTs
              });

              closeModalOverlay();
              await refreshAllData();
              notifyWorkspaceStateChanged();
              renderCurrentView();
              notifyToast('手写摘要已保存');
            } catch (err) {
              console.warn('[AiWorkspaceSettings] save manual summary failed:', err);
              notifyToast('保存手写摘要失败，请稍后重试');
              isSaving = false;
              saveBtn.disabled = false;
              saveBtn.textContent = '保存';
            }
          });
        }
      });
    }

    var rangeSummaryBtn = layer.querySelector('#aiw-ss-range-summary');
    if (rangeSummaryBtn) {
      rangeSummaryBtn.addEventListener('click', async function() {
        var targetChat = resolveSummaryTargetChat();
        if (!targetChat || !targetChat.id) {
          notifyToast('请先选择一个有效的聊天');
          return;
        }
        var freshChat = typeof S().getChat === 'function' ? (await S().getChat(targetChat.id) || targetChat) : targetChat;
        var cleanMsgs = freshChat && Array.isArray(freshChat.messages)
          ? freshChat.messages.filter(function(m) { return m && (m.role === 'user' || m.role === 'assistant') && String(m.content || '').trim(); })
          : [];
        var totalCount = cleanMsgs.length;
        if (!totalCount) {
          notifyToast('当前对话暂无有效消息，无法指定范围摘要');
          return;
        }

        var defEnd = totalCount;
        var defStart = Math.max(1, totalCount - 19);
        var bodyHtml =
          '<div class="aiw-import-box" style="display:flex; flex-direction:column; gap:10px;">' +
            '<div style="font-size:12px; color:#666;">当前对话共 <strong>' + totalCount + '</strong> 条有效消息（编号 1～' + totalCount + '，仅统计有效对话消息）。生成后将作为独立「手动指定范围」片段保存，不覆盖已有摘要，也不影响自动摘要进度。</div>' +
            '<div style="display:grid; grid-template-columns:1fr 1fr; gap:10px;">' +
              '<div>' +
                '<label class="aiw-field-label" for="aiw-ss-range-start">起始消息编号</label>' +
                '<input type="number" inputmode="numeric" class="aiw-field-input" id="aiw-ss-range-start" min="1" max="' + totalCount + '" value="' + defStart + '">' +
              '</div>' +
              '<div>' +
                '<label class="aiw-field-label" for="aiw-ss-range-end">结束消息编号</label>' +
                '<input type="number" inputmode="numeric" class="aiw-field-input" id="aiw-ss-range-end" min="1" max="' + totalCount + '" value="' + defEnd + '">' +
              '</div>' +
            '</div>' +
            '<div id="aiw-ss-range-feedback" style="font-size:12px; line-height:1.5; display:none; padding:8px 10px; border-radius:8px;"></div>' +
          '</div>';

        var footerHtml =
          '<button type="button" class="aiw-st-btn-secondary" id="aiw-ss-range-cancel">取消</button>' +
          '<button type="button" class="aiw-st-btn-primary" id="aiw-ss-range-submit">开始生成</button>';

        var modal = showCustomModal('指定范围摘要 · ' + (freshChat.title || '当前聊天'), bodyHtml, footerHtml);
        if (!modal) return;

        var startEl = modal.querySelector('#aiw-ss-range-start');
        var endEl = modal.querySelector('#aiw-ss-range-end');
        var fbEl = modal.querySelector('#aiw-ss-range-feedback');
        var cancelBtn = modal.querySelector('#aiw-ss-range-cancel');
        var submitBtn = modal.querySelector('#aiw-ss-range-submit');

        function inspectRange() {
          var sVal = Number(startEl && startEl.value);
          var eVal = Number(endEl && endEl.value);
          if (!Number.isInteger(sVal) || !Number.isInteger(eVal) || sVal < 1 || eVal < 1 || sVal > totalCount || eVal > totalCount || sVal > eVal) {
            return {
              valid: false,
              error: '请输入有效的整数范围：1 ≤ 起始编号 ≤ 结束编号 ≤ ' + totalCount
            };
          }
          var sIdx = sVal - 1;
          var eIdx = eVal;
          var segs = Array.isArray(freshChat.summarySegments) ? freshChat.summarySegments : [];
          var overlapSegs = segs.filter(function(seg) {
            if (!seg || (seg.status !== 'active' && seg.status !== 'merged')) return false;
            var segStart = Math.max(0, Math.floor(Number(seg.startMessageIndex) || 0));
            var segEnd = Math.max(0, Math.floor(Number(seg.endMessageIndex) || 0));
            return segEnd > segStart && segEnd > sIdx && segStart < eIdx;
          });
          var upTo = Math.max(0, Math.floor(Number(freshChat.summaryUpToCount) || 0));
          var overlapsCursor = sIdx < upTo;
          var warning = '';
          if (overlapSegs.length || overlapsCursor) {
            warning = '提示：所选第 ' + sVal + '～' + eVal + ' 条与已有摘要范围存在重叠，生成后将新增独立片段，不会覆盖或修改原有摘要。';
          }
          return {
            valid: true,
            startNumber: sVal,
            endNumber: eVal,
            warning: warning
          };
        }

        function refreshRangeFeedback() {
          if (!fbEl) return;
          var info = inspectRange();
          if (!info.valid) {
            fbEl.style.display = 'block';
            fbEl.style.background = '#fef2f2';
            fbEl.style.color = '#b91c1c';
            fbEl.textContent = info.error;
            if (submitBtn) submitBtn.disabled = true;
          } else if (info.warning) {
            fbEl.style.display = 'block';
            fbEl.style.background = '#fffbeb';
            fbEl.style.color = '#b45309';
            fbEl.textContent = info.warning;
            if (submitBtn) submitBtn.disabled = false;
          } else {
            fbEl.style.display = 'none';
            fbEl.textContent = '';
            if (submitBtn) submitBtn.disabled = false;
          }
        }

        if (startEl) startEl.addEventListener('input', refreshRangeFeedback);
        if (endEl) endEl.addEventListener('input', refreshRangeFeedback);
        refreshRangeFeedback();

        if (cancelBtn) {
          cancelBtn.addEventListener('click', closeModalOverlay);
        }

        var isSubmitting = false;
        if (submitBtn) {
          submitBtn.addEventListener('click', async function() {
            if (isSubmitting) return;
            var info = inspectRange();
            if (!info.valid) {
              refreshRangeFeedback();
              notifyToast(info.error);
              return;
            }
            isSubmitting = true;
            submitBtn.disabled = true;
            submitBtn.textContent = '生成中...';

            try {
              var liveTasks = typeof S().listMemoryTasks === 'function'
                ? await S().listMemoryTasks()
                : (Array.isArray(_ctx.memoryTasks) ? _ctx.memoryTasks : []);
              var dupTask = liveTasks.find(function(t) {
                return t && t.type === 'summarize_range' && t.chatId === freshChat.id &&
                  (t.status === 'pending' || t.status === 'running' || t.status === 'retry_waiting') &&
                  t.payload && Number(t.payload.startNumber) === info.startNumber && Number(t.payload.endNumber) === info.endNumber;
              });
              if (dupTask) {
                notifyToast('该范围的摘要任务已在队列中，请勿重复提交');
                isSubmitting = false;
                submitBtn.disabled = false;
                submitBtn.textContent = '开始生成';
                return;
              }

              await S().enqueueMemoryTask({
                type: 'summarize_range',
                turnKey: 'range_sum:' + String(freshChat.id) + ':' + info.startNumber + ':' + info.endNumber + ':' + Date.now(),
                chatId: freshChat.id,
                chatTitle: freshChat.title || '',
                projectId: freshChat.projectId || '',
                userId: 'local_user',
                status: 'pending',
                memoryWritten: false,
                savedMemoryIds: [],
                payload: {
                  startNumber: info.startNumber,
                  endNumber: info.endNumber
                }
              });

              var qRes = null;
              if (M() && typeof M().processMemoryTaskQueue === 'function') {
                qRes = await M().processMemoryTaskQueue();
              }

              closeModalOverlay();
              await refreshAllData();
              notifyWorkspaceStateChanged();
              renderCurrentView();

              if (qRes && qRes.busy) {
                notifyToast('后台摘要任务正在运行，已加入队列稍后完成');
              } else {
                var failedForChat = qRes && Array.isArray(qRes.failedTasks)
                  ? qRes.failedTasks.find(function(t) { return t && t.chatId === freshChat.id && t.type === 'summarize_range'; })
                  : null;
                var summarizedForChat = qRes && Array.isArray(qRes.summarizedChats)
                  ? qRes.summarizedChats.some(function(c) { return c && c.id === freshChat.id; })
                  : false;
                if (failedForChat) {
                  notifyToast('指定范围摘要失败：' + (failedForChat.lastError || '请检查摘要模型配置或稍后重试'));
                } else if (summarizedForChat) {
                  notifyToast('已生成第 ' + info.startNumber + '～' + info.endNumber + ' 条指定范围摘要');
                } else {
                  notifyToast('指定范围摘要已加入处理');
                }
              }
            } catch (err) {
              console.warn('[AiWorkspaceSettings] range summary failed:', err);
              notifyToast((err && err.message) || '指定范围摘要失败，请稍后重试');
              isSubmitting = false;
              submitBtn.disabled = false;
              submitBtn.textContent = '开始生成';
            }
          });
        }
      });
    }

    var ssRetryBtn = layer.querySelector('#aiw-ss-retry-tasks');
    if (ssRetryBtn) {
      ssRetryBtn.addEventListener('click', async function() {
        if (!M() || typeof M().retryFailedMemoryTasks !== 'function') return;
        ssRetryBtn.disabled = true;
        ssRetryBtn.textContent = '重试中...';
        try {
          var res = await M().retryFailedMemoryTasks(_ctx.effectiveApi);
          await refreshAllData();
          notifyWorkspaceStateChanged();
          renderCurrentView();
          var targetChat = resolveSummaryTargetChat();
          var failedForChat = res && Array.isArray(res.failedTasks) && targetChat
            ? res.failedTasks.find(function(t) { return t && t.chatId === targetChat.id && (t.type === 'summarize_chat' || t.type === 'summarize_range' || t.type === 'merge_summary'); })
            : null;
          if (failedForChat) {
            notifyToast('摘要重试失败：' + (failedForChat.lastError || '请检查 API 配置或稍后重试'));
          } else if (res && Array.isArray(res.failedTasks) && res.failedTasks.length) {
            notifyToast('仍有 ' + res.failedTasks.length + ' 条任务失败，请检查 API 配置或网络');
          } else {
            notifyToast('摘要任务重试完成');
          }
        } catch (err) {
          notifyToast((err && err.message) || '重试失败');
          renderCurrentView();
        }
      });
    }

    var triggerSummaryBtn = layer.querySelector('#aiw-ss-trigger-summary');
    if (triggerSummaryBtn) {
      triggerSummaryBtn.addEventListener('click', async function() {
        if (_ctx.triggerSummaryInFlight) {
          notifyToast('摘要任务正在处理中，请稍候...');
          return;
        }
        var targetChat = resolveSummaryTargetChat();
        if (!targetChat || !targetChat.id) {
          notifyToast('请先选择一个有效的聊天');
          return;
        }

        var prevHtml = triggerSummaryBtn.innerHTML;
        _ctx.triggerSummaryInFlight = true;
        triggerSummaryBtn.disabled = true;
        triggerSummaryBtn.textContent = '摘要生成中...';

        try {
          var liveTasks = typeof S().listMemoryTasks === 'function'
            ? await S().listMemoryTasks()
            : (Array.isArray(_ctx.memoryTasks) ? _ctx.memoryTasks : []);
          var activeSumTask = liveTasks.find(function(t) {
            return t && t.type === 'summarize_chat' && t.chatId === targetChat.id &&
              (t.status === 'pending' || t.status === 'running' || t.status === 'retry_waiting');
          });
          if (activeSumTask) {
            notifyToast('摘要任务正在处理中，请稍候...');
            return;
          }

          var freshChat = typeof S().getChat === 'function' ? (await S().getChat(targetChat.id) || targetChat) : targetChat;
          var cleanMsgs = freshChat && Array.isArray(freshChat.messages)
            ? freshChat.messages.filter(function(m) { return m && (m.role === 'user' || m.role === 'assistant') && String(m.content || '').trim(); })
            : [];
          var alreadyUpTo = Math.max(0, Math.floor(Number(freshChat.summaryUpToCount) || 0));
          var segs = Array.isArray(freshChat.summarySegments) ? freshChat.summarySegments : [];
          for (var si = 0; si < segs.length; si++) {
            var s = segs[si];
            if (!s || typeof s !== 'object') continue;
            var endIdx = Math.max(0, Math.floor(Number(s.endMessageIndex) || 0));
            if (endIdx > alreadyUpTo) alreadyUpTo = endIdx;
          }

          var ms = _ctx.memorySettings || {};
          var keepRecent = Number(ms.recentRawMessagesLimit) || 20;
          var targetUpTo = Math.max(0, cleanMsgs.length - keepRecent);

          if (targetUpTo <= alreadyUpTo) {
            notifyToast('暂无需要摘要的新消息');
            return;
          }

          var intervalMsgs = Number(ms.summaryIntervalMessages) || 20;
          var chunkCap = Math.max(intervalMsgs, 40);
          var endIndex = Math.min(targetUpTo, alreadyUpTo + chunkCap);

          await S().enqueueMemoryTask({
            type: 'summarize_chat',
            turnKey: 'manual_sum:' + String(freshChat.id) + ':' + alreadyUpTo + ':' + endIndex + ':' + Date.now(),
            chatId: freshChat.id,
            chatTitle: freshChat.title || '',
            projectId: freshChat.projectId || '',
            userId: 'local_user',
            status: 'pending',
            memoryWritten: false,
            savedMemoryIds: [],
            payload: {
              startIndex: alreadyUpTo,
              endIndex: endIndex,
              targetUpTo: endIndex
            }
          });

          var qRes = null;
          if (M() && typeof M().processMemoryTaskQueue === 'function') {
            qRes = await M().processMemoryTaskQueue();
          }

          await refreshAllData();
          notifyWorkspaceStateChanged();
          renderCurrentView();

          if (qRes && qRes.busy) {
            notifyToast('后台摘要任务正在运行，已加入队列稍后完成');
          } else {
            var failedForChat = qRes && Array.isArray(qRes.failedTasks)
              ? qRes.failedTasks.find(function(t) { return t && t.chatId === freshChat.id && (t.type === 'summarize_chat' || t.type === 'merge_summary'); })
              : null;
            var summarizedForChat = qRes && Array.isArray(qRes.summarizedChats)
              ? qRes.summarizedChats.some(function(c) { return c && c.id === freshChat.id; })
              : false;
            if (failedForChat) {
              notifyToast('立即摘要生成失败：' + (failedForChat.lastError || '请检查摘要模型配置或稍后重试'));
            } else if (summarizedForChat) {
              notifyToast('立即摘要生成完成');
            } else {
              notifyToast('暂无需要摘要的新消息');
            }
          }
        } catch (err) {
          console.warn('[AiWorkspaceSettings] manual summarize failed:', err);
          notifyToast('立即摘要生成失败，请稍后重试');
        } finally {
          _ctx.triggerSummaryInFlight = false;
          if (triggerSummaryBtn && triggerSummaryBtn.isConnected) {
            triggerSummaryBtn.disabled = false;
            triggerSummaryBtn.innerHTML = prevHtml;
          }
        }
      });
    }

    var autoToggle = layer.querySelector('#aiw-ss-auto-summary');
    if (autoToggle && S() && typeof S().saveMemorySettings === 'function') {
      autoToggle.addEventListener('change', async function() {
        _ctx.memorySettings = await S().saveMemorySettings({
          autoSummary: autoToggle.checked,
          applyStrategyPreset: false
        });
        notifyWorkspaceStateChanged();
        renderCurrentView();
        notifyToast(autoToggle.checked ? '已开启自动摘要' : '已关闭自动摘要（已有摘要仍保留可用）');
      });
    }



    var maxCustomPromptLen = (S() && Number(S().MAX_CUSTOM_SUMMARY_PROMPT_LENGTH)) || 1000;
    var customPromptEl = layer.querySelector('#aiw-ss-custom-prompt');
    var customPromptCountEl = layer.querySelector('#aiw-ss-custom-prompt-count');
    var customPromptHintEl = layer.querySelector('#aiw-ss-custom-prompt-hint');
    if (customPromptEl) {
      var prevOverLimit = String(customPromptEl.value || '').replace(/\r\n/g, '\n').length > maxCustomPromptLen;
      customPromptEl.addEventListener('input', function() {
        var rawVal = String(customPromptEl.value || '');
        _ctx.summaryCustomPromptDraft = rawVal;
        var len = rawVal.replace(/\r\n/g, '\n').length;
        var isOver = len > maxCustomPromptLen;
        if (customPromptCountEl) {
          customPromptCountEl.textContent = len + ' / ' + maxCustomPromptLen + ' 字';
          customPromptCountEl.classList.toggle('is-over', isOver);
        }
        customPromptEl.classList.toggle('is-invalid', isOver);
        if (customPromptHintEl) {
          customPromptHintEl.classList.toggle('is-error', isOver);
          customPromptHintEl.textContent = isOver
            ? ('已超出 ' + maxCustomPromptLen + ' 字上限（超出 ' + (len - maxCustomPromptLen) + ' 字），请精简后再保存')
            : ('可选，最多 ' + maxCustomPromptLen + ' 字；留空时保持默认摘要行为');
        }
        if (!prevOverLimit && isOver) {
          notifyToast('自定义摘要要求最多 ' + maxCustomPromptLen + ' 字，请精简后再保存');
        }
        prevOverLimit = isOver;
      });
    }

    var saveBtn = layer.querySelector('#aiw-ss-settings-save');
    if (saveBtn && S() && typeof S().saveMemorySettings === 'function') {
      saveBtn.addEventListener('click', async function() {
        var bounds = S().MEMORY_SETTING_BOUNDS || {};
        var recentEl = layer.querySelector('#aiw-ss-recent-limit');
        var intervalEl = layer.querySelector('#aiw-ss-interval-msgs');
        var mergeEl = layer.querySelector('#aiw-ss-merge-threshold');
        var autoEl = layer.querySelector('#aiw-ss-auto-summary');
        var promptEl = layer.querySelector('#aiw-ss-custom-prompt');
        var promptHintEl = layer.querySelector('#aiw-ss-custom-prompt-hint');

        var rawRecent = recentEl ? Number(recentEl.value) : NaN;
        var rawInterval = intervalEl ? Number(intervalEl.value) : NaN;
        var rawMerge = mergeEl ? Number(mergeEl.value) : NaN;

        if (!Number.isFinite(rawRecent) || !Number.isFinite(rawInterval) || !Number.isFinite(rawMerge)) {
          notifyToast('请输入有效的数字参数');
          return;
        }

        var rawCustomPrompt = promptEl ? String(promptEl.value || '') : '';
        var normalizedCustomPrompt = rawCustomPrompt.replace(/\r\n/g, '\n');
        if (normalizedCustomPrompt.length > maxCustomPromptLen) {
          _ctx.summaryCustomPromptDraft = rawCustomPrompt;
          if (promptEl) {
            promptEl.classList.add('is-invalid');
            promptEl.focus();
          }
          if (promptHintEl) {
            promptHintEl.classList.add('is-error');
            promptHintEl.textContent = '已超出 ' + maxCustomPromptLen + ' 字上限（超出 ' + (normalizedCustomPrompt.length - maxCustomPromptLen) + ' 字），请精简后再保存';
          }
          notifyToast('自定义摘要要求不能超过 ' + maxCustomPromptLen + ' 字，请精简后再保存');
          return;
        }

        var outOfRange =
          (bounds.recentRawMessagesLimit && (rawRecent < bounds.recentRawMessagesLimit.min || rawRecent > bounds.recentRawMessagesLimit.max)) ||
          (bounds.summaryIntervalMessages && (rawInterval < bounds.summaryIntervalMessages.min || rawInterval > bounds.summaryIntervalMessages.max)) ||
          (bounds.summaryMergeThreshold && (rawMerge < bounds.summaryMergeThreshold.min || rawMerge > bounds.summaryMergeThreshold.max));

        var checkedModeEl = layer.querySelector('input[name="aiw-ss-model-mode"]:checked');
        var selectedSummaryModelMode = (checkedModeEl && !checkedModeEl.disabled && checkedModeEl.value === 'independent')
          ? 'independent'
          : 'follow_chat';

        try {
          _ctx.memorySettings = await S().saveMemorySettings({
            autoSummary: autoEl ? autoEl.checked : true,
            recentRawMessagesLimit: rawRecent,
            summaryIntervalMessages: rawInterval,
            summaryMergeThreshold: rawMerge,
            summaryModelMode: selectedSummaryModelMode,
            customSummaryPrompt: normalizedCustomPrompt.trim(),
            applyStrategyPreset: false
          });
          _ctx.summaryCustomPromptDraft = null;
          notifyWorkspaceStateChanged();
          renderCurrentView();
          notifyToast(outOfRange ? '部分参数超出安全范围，已自动修正并保存' : '摘要设置已保存');
        } catch (_) {
          _ctx.summaryCustomPromptDraft = rawCustomPrompt;
          if (promptHintEl) {
            promptHintEl.classList.add('is-error');
            promptHintEl.textContent = '保存失败，已保留当前输入，请稍后重试';
          }
          notifyToast('保存摘要设置失败，已保留当前输入，请稍后重试');
        }
      });
    }

    layer.querySelectorAll('input[name="aiw-ss-model-mode"]').forEach(function(radio) {
      radio.addEventListener('change', async function() {
        if (!radio.checked || radio.disabled) return;
        if (!S() || typeof S().saveMemorySettings !== 'function') return;
        var summaryApiReady = !!(_ctx.summaryApiConfig && _ctx.summaryApiConfig.complete);
        var nextMode = radio.value === 'independent' ? 'independent' : 'follow_chat';
        if (nextMode === 'independent' && !summaryApiReady) {
          _ctx.summaryApiPanelOpen = true;
          renderCurrentView();
          notifyToast('独立摘要配置不完整，请先完成配置');
          return;
        }
        try {
          _ctx.memorySettings = await S().saveMemorySettings({
            summaryModelMode: nextMode,
            applyStrategyPreset: false
          });
          notifyWorkspaceStateChanged();
          renderCurrentView();
          notifyToast(nextMode === 'independent' ? '摘要模型已切换为「使用独立摘要模型」' : '摘要模型已切换为「跟随本对话」');
        } catch (_) {
          notifyToast('保存摘要模型选择失败，请稍后重试');
        }
      });
    });

    var indToggleBtn = layer.querySelector('#aiw-ss-ind-toggle');
    if (indToggleBtn) {
      indToggleBtn.addEventListener('click', function() {
        _ctx.summaryApiPanelOpen = !_ctx.summaryApiPanelOpen;
        renderCurrentView();
      });
    }

    var indOptionEl = layer.querySelector('#aiw-ss-ind-option');
    if (indOptionEl) {
      indOptionEl.addEventListener('click', function() {
        var ready = !!(_ctx.summaryApiConfig && _ctx.summaryApiConfig.complete);
        if (!ready) {
          notifyToast('请先完成独立摘要模型配置（Base URL、API Key 与模型名称）');
          if (!_ctx.summaryApiPanelOpen) {
            _ctx.summaryApiPanelOpen = true;
            renderCurrentView();
          }
        }
      });
    }

    var indSaveBtn = layer.querySelector('#aiw-ss-ind-save');
    if (indSaveBtn && S() && typeof S().saveSummaryApiConfig === 'function') {
      indSaveBtn.addEventListener('click', async function() {
        var urlEl = layer.querySelector('#aiw-ss-ind-baseurl');
        var keyEl = layer.querySelector('#aiw-ss-ind-apikey');
        var modelEl = layer.querySelector('#aiw-ss-ind-model');
        var tempEl = layer.querySelector('#aiw-ss-ind-temp');

        var baseUrl = urlEl ? String(urlEl.value || '').trim().replace(/\/+$/, '') : '';
        var typedKey = keyEl ? String(keyEl.value || '').trim() : '';
        var modelName = modelEl ? String(modelEl.value || '').trim() : '';
        var tempRawStr = tempEl ? String(tempEl.value || '').trim() : '';
        var tempVal = tempRawStr === '' ? 0.1 : Number(tempRawStr);

        if (!Number.isFinite(tempVal) || tempVal < 0 || tempVal > 2) {
          notifyToast('温度需为 0 至 2 之间的数字');
          return;
        }
        if (baseUrl && !/^https?:\/\/[^\s/$.?#].[^\s]*$/i.test(baseUrl)) {
          notifyToast('Base URL 格式无效，需以 http:// 或 https:// 开头');
          return;
        }

        var patch = {
          baseUrl: baseUrl,
          model: modelName,
          temperature: Math.round(tempVal * 100) / 100
        };
        if (typedKey) {
          patch.apiKey = typedKey;
        }

        try {
          var saved = await S().saveSummaryApiConfig(patch);
          _ctx.summaryApiConfig = saved;
          if (!saved || !saved.complete) {
            if (typeof S().saveMemorySettings === 'function') {
              _ctx.memorySettings = await S().saveMemorySettings({
                summaryModelMode: 'follow_chat',
                applyStrategyPreset: false
              });
            }
            notifyWorkspaceStateChanged();
            renderCurrentView();
            notifyToast('配置已保存但尚不完整，请补全 Base URL、API Key 和模型名称，当前保持「跟随本对话」');
          } else {
            notifyWorkspaceStateChanged();
            renderCurrentView();
            notifyToast('独立摘要模型配置已保存，现可选择「使用独立摘要模型」');
          }
        } catch (_) {
          notifyToast('保存独立摘要配置失败，请稍后重试');
        }
      });
    }

    var indClearKeyBtn = layer.querySelector('#aiw-ss-ind-clear-key');
    if (indClearKeyBtn && S() && typeof S().saveSummaryApiConfig === 'function') {
      indClearKeyBtn.addEventListener('click', function() {
        showConfirmModal(
          '清除独立摘要 API Key',
          '确认清除已保存的独立摘要 API Key 吗？清除后配置将变为未完成状态，摘要模型会自动切回「跟随本对话」。',
          '确认清除',
          true,
          async function() {
            try {
              _ctx.summaryApiConfig = await S().saveSummaryApiConfig({ clearApiKey: true });
              if (typeof S().saveMemorySettings === 'function') {
                _ctx.memorySettings = await S().saveMemorySettings({
                  summaryModelMode: 'follow_chat',
                  applyStrategyPreset: false
                });
              }
              notifyWorkspaceStateChanged();
              renderCurrentView();
              notifyToast('已清除独立摘要 API Key，已切回「跟随本对话」');
            } catch (_) {
              notifyToast('清除 API Key 失败，请稍后重试');
            }
          }
        );
      });
    }

    var indClearAllBtn = layer.querySelector('#aiw-ss-ind-clear-all');
    if (indClearAllBtn && S() && typeof S().clearSummaryApiConfig === 'function') {
      indClearAllBtn.addEventListener('click', function() {
        showConfirmModal(
          '清空独立摘要配置',
          '确认清空独立摘要模型的 Base URL、API Key、模型名称与温度吗？清空后将切回「跟随本对话」。',
          '确认清空',
          true,
          async function() {
            try {
              _ctx.summaryApiConfig = await S().clearSummaryApiConfig();
              if (typeof S().saveMemorySettings === 'function') {
                _ctx.memorySettings = await S().saveMemorySettings({
                  summaryModelMode: 'follow_chat',
                  applyStrategyPreset: false
                });
              }
              notifyWorkspaceStateChanged();
              renderCurrentView();
              notifyToast('已清空独立摘要配置，已切回「跟随本对话」');
            } catch (_) {
              notifyToast('清空独立摘要配置失败，请稍后重试');
            }
          }
        );
      });
    }
  }

  // ===== 视图 7C：长期记忆独立页面 =====
  var EXPIRED_PREVIEW_MAX_DISPLAY = 10;
  var EXPIRED_PREVIEW_DEFAULT_REASON = '一次性计划日期已过，建议归档';

  function clearExpiredArchivePreviewState() {
    _ctx.expiredPreviewEpoch = (Number(_ctx.expiredPreviewEpoch) || 0) + 1;
    _ctx.expiredPreview = null;
    _ctx.expiredArchiveResult = null;
  }

  function isLongMemoryContextStillActive(expectedEpoch, expectedScopeKey) {
    if ((Number(_ctx.expiredPreviewEpoch) || 0) !== expectedEpoch) return false;
    var layer = getLayer();
    if (!layer || layer.hidden || !layer.classList.contains('open')) return false;
    var topView = _ctx.viewStack[_ctx.viewStack.length - 1] || '';
    if (topView !== 'long-memory') return false;
    var liveAccess = resolveTrustedMemoryAccessContext();
    if (!liveAccess.ok || liveAccess.scopeKey !== expectedScopeKey) return false;
    return true;
  }

  function formatExpiredArchiveResultMessage(archivedCount, skippedCount, failedCount) {
    var base = '成功归档 ' + archivedCount + ' 条、跳过 ' + skippedCount + ' 条、失败 ' + failedCount + ' 条';
    if (archivedCount === 0 && failedCount === 0 && skippedCount > 0) {
      return base + '。这些记忆可能已发生变化，请重新预览。';
    }
    if (failedCount > 0) {
      return base + '，可稍后重新预览重试。';
    }
    return base + '。';
  }

  function formatExpiredPlanDate(expirationAt) {
    var num = Number(expirationAt);
    if (!Number.isFinite(num) || num <= 0) return '未知日期';
    var d = new Date(num);
    if (isNaN(d.getTime())) return '未知日期';
    var pad = function(n) { return n < 10 ? '0' + n : String(n); };
    return d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate());
  }

  function formatExpiredPreviewSummary(content) {
    var clean = String(content || '')
      .replace(/\bsk-(?:proj-|live-|test-)?[A-Za-z0-9_-]{8,}\b/gi, '[已脱敏]')
      .replace(/\bBearer\s+[A-Za-z0-9._-]{8,}\b/gi, '[已脱敏]')
      .replace(/\bAIza[0-9A-Za-z_-]{10,}\b/g, '[已脱敏]')
      .replace(/\s+/g, ' ')
      .trim();
    if (!clean) return '（无内容摘要）';
    return clean.length > 72 ? (clean.slice(0, 72) + '…') : clean;
  }

  function buildExpiredArchivePreviewState(nowTs) {
    var mgrMod = Mgr();
    var access = resolveTrustedMemoryAccessContext();
    if (!access.ok || !mgrMod || typeof mgrMod.previewExpiredMemoryArchive !== 'function') {
      return {
        status: 'unavailable',
        scopeKey: access.scopeKey || '',
        totalCandidateCount: 0,
        displayedItems: [],
        remainingCount: 0
      };
    }

    var accessibleMemories = access.accessibleMemories;
    var effectiveNow = (typeof nowTs === 'number' && Number.isFinite(nowTs)) ? nowTs : Date.now();
    var previewRes = null;
    try {
      previewRes = mgrMod.previewExpiredMemoryArchive(accessibleMemories, effectiveNow);
    } catch (_) {
      return {
        status: 'unavailable',
        scopeKey: access.scopeKey,
        totalCandidateCount: 0,
        displayedItems: [],
        remainingCount: 0
      };
    }

    var rawCandidates = previewRes && Array.isArray(previewRes.candidates) ? previewRes.candidates : [];
    var accessibleById = new Map();
    for (var i = 0; i < accessibleMemories.length; i++) {
      var m = accessibleMemories[i];
      if (m && m.id) {
        accessibleById.set(String(m.id).trim(), m);
      }
    }

    var matchedItems = [];
    for (var j = 0; j < rawCandidates.length; j++) {
      var cand = rawCandidates[j];
      if (!cand || typeof cand !== 'object') continue;
      var memId = String(cand.memoryId || '').trim();
      if (!memId) continue;
      var mem = accessibleById.get(memId);
      if (!mem) continue;
      matchedItems.push({
        memoryId: memId,
        summary: formatExpiredPreviewSummary(mem.content),
        dateLabel: formatExpiredPlanDate(cand.expirationAt),
        reason: String(cand.reason || EXPIRED_PREVIEW_DEFAULT_REASON)
      });
    }

    var displayedItems = matchedItems.slice(0, EXPIRED_PREVIEW_MAX_DISPLAY);
    var remainingCount = Math.max(0, matchedItems.length - displayedItems.length);
    return {
      status: 'ready',
      scopeKey: access.scopeKey,
      totalCandidateCount: matchedItems.length,
      displayedItems: displayedItems,
      remainingCount: remainingCount
    };
  }

  function renderExpiredArchivePreviewHtml() {
    var liveAccess = resolveTrustedMemoryAccessContext();

    // 若刚完成一次确认归档且仍处于同一权限范围，展示简洁结果提示
    var resState = _ctx.expiredArchiveResult;
    if (resState && typeof resState === 'object') {
      if (!liveAccess.ok || liveAccess.scopeKey !== resState.scopeKey) {
        _ctx.expiredArchiveResult = null;
      } else if (!_ctx.expiredPreview) {
        var toneCls = resState.failedCount > 0 ? 'is-warn' : (resState.archivedCount > 0 ? 'is-ok' : 'is-neutral');
        return (
          '<div class="aiw-st-card aiw-st-pad aiw-expired-preview-card aiw-expired-result-card" id="aiw-expired-archive-result">' +
            '<div class="aiw-expired-preview-title-row">' +
              '<span class="aiw-expired-preview-title">' +
                '<i class="fa-solid fa-box-archive"></i> 归档执行结果' +
              '</span>' +
              '<button type="button" class="aiw-expired-preview-close" id="aiw-mem-expired-result-close" aria-label="关闭结果提示">收起</button>' +
            '</div>' +
            '<div class="aiw-expired-preview-state ' + toneCls + '" id="aiw-expired-archive-result-text">' +
              '<span>' + escapeHtml(resState.message || '') + '</span>' +
            '</div>' +
          '</div>'
        );
      }
    }

    var state = _ctx.expiredPreview;
    if (!state || typeof state !== 'object') return '';

    // 校验当前权限范围未发生变化，防止跨聊天/跨项目/切换用户后复用旧预演结果
    if (state.status === 'ready') {
      if (!liveAccess.ok || liveAccess.scopeKey !== state.scopeKey) {
        _ctx.expiredPreview = null;
        return '';
      }
    } else if (state.status === 'unavailable') {
      if (liveAccess.ok && state.scopeKey && liveAccess.scopeKey !== state.scopeKey) {
        _ctx.expiredPreview = null;
        return '';
      }
    }

    var headerHtml =
      '<div class="aiw-expired-preview-head">' +
        '<div class="aiw-expired-preview-title-row">' +
          '<span class="aiw-expired-preview-title">' +
            '<i class="fa-regular fa-clock"></i> 过期记忆预演' +
          '</span>' +
          '<button type="button" class="aiw-expired-preview-close" id="aiw-mem-expired-preview-close" aria-label="收起预演结果">收起</button>' +
        '</div>' +
        '<div class="aiw-expired-preview-note">仅只读预演，不会自动归档或修改任何记忆。</div>' +
      '</div>';

    if (state.status === 'unavailable') {
      return (
        '<div class="aiw-st-card aiw-st-pad aiw-expired-preview-card" id="aiw-expired-preview-card">' +
          headerHtml +
          '<div class="aiw-expired-preview-state is-unavailable" id="aiw-expired-preview-unavailable">' +
            '<i class="fa-solid fa-shield-halved"></i>' +
            '<span>当前无法安全预览记忆，请重新进入知屿后重试。</span>' +
          '</div>' +
        '</div>'
      );
    }

    var totalCount = Math.max(0, Number(state.totalCandidateCount) || 0);
    if (totalCount === 0) {
      return (
        '<div class="aiw-st-card aiw-st-pad aiw-expired-preview-card" id="aiw-expired-preview-card">' +
          headerHtml +
          '<div class="aiw-expired-preview-state is-empty" id="aiw-expired-preview-empty">' +
            '<i class="fa-regular fa-circle-check"></i>' +
            '<span>目前没有需要建议归档的一次性计划。</span>' +
          '</div>' +
        '</div>'
      );
    }

    var displayed = Array.isArray(state.displayedItems) ? state.displayedItems : [];
    var remaining = Math.max(0, Number(state.remainingCount) || 0);
    var itemsHtml = displayed.map(function(item, idx) {
      return (
        '<div class="aiw-expired-preview-item" data-preview-mem-id="' + escapeHtml(item.memoryId) + '">' +
          '<div class="aiw-expired-preview-item-top">' +
            '<span class="aiw-expired-preview-idx">#' + (idx + 1) + '</span>' +
            '<span class="aiw-expired-preview-date">' +
              '<i class="fa-regular fa-calendar"></i> 计划日期：' + escapeHtml(item.dateLabel) +
            '</span>' +
          '</div>' +
          '<div class="aiw-expired-preview-summary">' + escapeHtml(item.summary) + '</div>' +
          '<div class="aiw-expired-preview-reason">' + escapeHtml(item.reason) + '</div>' +
        '</div>'
      );
    }).join('');

    var moreHtml = remaining > 0
      ? '<div class="aiw-expired-preview-more" id="aiw-expired-preview-more">当前仅展示前 ' + displayed.length + ' 条，还有 ' + remaining + ' 条未展示。</div>'
      : '';

    var canExecute = !!(displayed.length > 0 && Mgr() && typeof Mgr().executeExpiredMemoryArchive === 'function');
    var batchCount = displayed.length;
    var confirmBtnLabel = _ctx.expiredArchiveRunning
      ? '正在归档...'
      : (remaining > 0 ? ('确认归档这 ' + batchCount + ' 条') : ('确认归档 ' + batchCount + ' 条'));
    var actionHtml = canExecute
      ? (
        '<div class="aiw-expired-preview-actions">' +
          '<div class="aiw-expired-preview-action-note">归档后记忆仍会保留，可在『已归档』中恢复。日期已过不代表任务已完成。</div>' +
          '<button type="button" class="aiw-st-btn-primary aiw-st-btn-sm aiw-expired-confirm-btn" id="aiw-mem-expired-confirm-btn"' + (_ctx.expiredArchiveRunning ? ' disabled' : '') + '>' +
            '<i class="fa-solid fa-box-archive"></i> ' + escapeHtml(confirmBtnLabel) +
          '</button>' +
        '</div>'
      )
      : '';

    return (
      '<div class="aiw-st-card aiw-st-pad aiw-expired-preview-card" id="aiw-expired-preview-card">' +
        headerHtml +
        '<div class="aiw-expired-preview-count" id="aiw-expired-preview-count">共找到 <strong>' + totalCount + '</strong> 条建议归档的过期一次性计划</div>' +
        '<div class="aiw-expired-preview-list" id="aiw-expired-preview-list">' + itemsHtml + '</div>' +
        moreHtml +
        actionHtml +
      '</div>'
    );
  }

  async function runConfirmedExpiredArchive(layer, expectedScopeKey, candidateIds, expectedEpoch) {
    if (_ctx.expiredArchiveRunning) return;

    var mgrMod = Mgr();
    if (!mgrMod || typeof mgrMod.executeExpiredMemoryArchive !== 'function') {
      notifyToast('当前无法执行归档，请稍后重试');
      return;
    }

    // 执行前重新获取当前可信权限上下文并比对 scopeKey，绝不直接信任旧预演上下文
    var liveAccess = resolveTrustedMemoryAccessContext();
    if (!liveAccess.ok) {
      clearExpiredArchivePreviewState();
      var slotUnavail = layer && layer.querySelector('#aiw-expired-preview-slot');
      if (slotUnavail) slotUnavail.innerHTML = '';
      notifyToast('当前无法安全预览记忆，请重新进入知屿后重试。');
      return;
    }
    if ((Number(_ctx.expiredPreviewEpoch) || 0) !== expectedEpoch || liveAccess.scopeKey !== expectedScopeKey) {
      clearExpiredArchivePreviewState();
      var slotChanged = layer && layer.querySelector('#aiw-expired-preview-slot');
      if (slotChanged) slotChanged.innerHTML = '';
      notifyToast('当前聊天或项目范围已变化，请重新预览后再试。');
      return;
    }

    // 仅允许提交当前展示批次（最多 10 条）的非空去重 ID
    var batchIds = [];
    var seenBatch = new Set();
    for (var i = 0; i < (Array.isArray(candidateIds) ? candidateIds.length : 0) && batchIds.length < EXPIRED_PREVIEW_MAX_DISPLAY; i++) {
      var idStr = String(candidateIds[i] || '').trim();
      if (!idStr || seenBatch.has(idStr)) continue;
      seenBatch.add(idStr);
      batchIds.push(idStr);
    }
    if (!batchIds.length) {
      clearExpiredArchivePreviewState();
      var slotEmpty = layer && layer.querySelector('#aiw-expired-preview-slot');
      if (slotEmpty) slotEmpty.innerHTML = '';
      notifyToast('没有可归档的候选记忆，请重新预览。');
      return;
    }

    _ctx.expiredArchiveRunning = true;
    var confirmBtn = layer && layer.querySelector('#aiw-mem-expired-confirm-btn');
    if (confirmBtn) {
      confirmBtn.disabled = true;
      confirmBtn.textContent = '正在归档...';
    }

    var runEpoch = expectedEpoch;
    var runScopeKey = liveAccess.scopeKey;
    var execRes = null;
    var execFailed = false;
    try {
      execRes = await mgrMod.executeExpiredMemoryArchive(batchIds, {
        userId: liveAccess.userId,
        chatId: liveAccess.chatId,
        projectId: liveAccess.projectId,
        allowCrossChat: liveAccess.allowCrossChat,
        nowTs: Date.now()
      });
    } catch (_) {
      execFailed = true;
    }

    try {
      // 若执行期间用户关闭设置、切换页面或切换聊天/项目，绝不将旧异步结果渲染到新页面或覆盖新状态
      if (!isLongMemoryContextStillActive(runEpoch, runScopeKey)) {
        return;
      }

      var archivedCount = (!execFailed && execRes && Array.isArray(execRes.archivedIds)) ? execRes.archivedIds.length : 0;
      var skippedCount = (!execFailed && execRes && Array.isArray(execRes.skippedIds)) ? execRes.skippedIds.length : 0;
      var failedCount = execFailed
        ? batchIds.length
        : ((execRes && Array.isArray(execRes.failedIds)) ? execRes.failedIds.length : 0);

      var freshMemories = (S() && typeof S().listMemories === 'function')
        ? await S().listMemories()
        : (_ctx.memories || []);

      if (!isLongMemoryContextStillActive(runEpoch, runScopeKey)) {
        return;
      }

      _ctx.memories = Array.isArray(freshMemories) ? freshMemories : [];
      _ctx.expiredPreview = null;
      var summaryMsg = formatExpiredArchiveResultMessage(archivedCount, skippedCount, failedCount);
      _ctx.expiredArchiveResult = {
        scopeKey: runScopeKey,
        archivedCount: archivedCount,
        skippedCount: skippedCount,
        failedCount: failedCount,
        message: summaryMsg
      };
      notifyWorkspaceStateChanged();
      renderCurrentView();
      notifyToast(summaryMsg);
    } finally {
      _ctx.expiredArchiveRunning = false;
    }
  }

  function openExpiredArchiveConfirmModal(layer) {
    if (_ctx.expiredArchiveRunning) return;

    var state = _ctx.expiredPreview;
    if (!state || state.status !== 'ready' || !Array.isArray(state.displayedItems) || !state.displayedItems.length) {
      return;
    }

    var liveAccess = resolveTrustedMemoryAccessContext();
    if (!liveAccess.ok) {
      clearExpiredArchivePreviewState();
      var slotUnavail = layer && layer.querySelector('#aiw-expired-preview-slot');
      if (slotUnavail) slotUnavail.innerHTML = '';
      notifyToast('当前无法安全预览记忆，请重新进入知屿后重试。');
      return;
    }
    if (liveAccess.scopeKey !== state.scopeKey) {
      clearExpiredArchivePreviewState();
      var slotChanged = layer && layer.querySelector('#aiw-expired-preview-slot');
      if (slotChanged) slotChanged.innerHTML = '';
      notifyToast('当前聊天或项目范围已变化，请重新预览后再试。');
      return;
    }

    // 仅提取当前展示的前 N 条（最多 10 条）候选 ID
    var visibleItems = state.displayedItems.slice(0, EXPIRED_PREVIEW_MAX_DISPLAY);
    var batchIds = visibleItems.map(function(it) { return it.memoryId; }).filter(Boolean);
    if (!batchIds.length) return;

    var batchCount = batchIds.length;
    var remaining = Math.max(0, Number(state.remainingCount) || 0);
    var expectedScopeKey = state.scopeKey;
    var expectedEpoch = Number(_ctx.expiredPreviewEpoch) || 0;

    var batchNote = remaining > 0
      ? ('本次最多尝试归档当前展示的 ' + batchCount + ' 条记忆（其余 ' + remaining + ' 条本次不会归档，可稍后重新预览分批处理）。')
      : ('本次最多尝试归档 ' + batchCount + ' 条记忆。');

    var bodyHtml =
      '<div class="aiw-expired-confirm-body">' +
        '<p class="aiw-st-modal-msg">' + escapeHtml(batchNote) + '</p>' +
        '<ul class="aiw-expired-confirm-list">' +
          '<li>执行前会逐条重新校验，仅归档仍符合条件的记忆。</li>' +
          '<li>不会删除记忆，也不会将其标记为已完成。</li>' +
          '<li>归档后可随时在「已归档」中查看和恢复。</li>' +
        '</ul>' +
      '</div>';

    var modal = showCustomModal(
      '确认归档过期记忆',
      bodyHtml,
      '<button type="button" class="aiw-st-btn-secondary" id="aiw-expired-confirm-cancel">取消</button>' +
      '<button type="button" class="aiw-st-btn-primary" id="aiw-expired-confirm-ok">确认归档</button>'
    );
    if (!modal) return;

    var handled = false;
    var cancelBtn = modal.querySelector('#aiw-expired-confirm-cancel');
    var okBtn = modal.querySelector('#aiw-expired-confirm-ok');
    if (cancelBtn) {
      cancelBtn.addEventListener('click', closeModalOverlay);
    }
    if (okBtn) {
      okBtn.addEventListener('click', async function() {
        if (handled || _ctx.expiredArchiveRunning) return;
        handled = true;
        closeModalOverlay();
        await runConfirmedExpiredArchive(layer, expectedScopeKey, batchIds, expectedEpoch);
      });
    }
  }

  function bindExpiredPreviewEvents(layer) {
    if (!layer) return;
    var closeBtn = layer.querySelector('#aiw-mem-expired-preview-close');
    if (closeBtn) {
      closeBtn.addEventListener('click', function() {
        clearExpiredArchivePreviewState();
        var slotEl = layer.querySelector('#aiw-expired-preview-slot');
        if (slotEl) slotEl.innerHTML = '';
      });
    }
    var closeResultBtn = layer.querySelector('#aiw-mem-expired-result-close');
    if (closeResultBtn) {
      closeResultBtn.addEventListener('click', function() {
        _ctx.expiredArchiveResult = null;
        var slotEl = layer.querySelector('#aiw-expired-preview-slot');
        if (slotEl) slotEl.innerHTML = '';
      });
    }
    var confirmBtn = layer.querySelector('#aiw-mem-expired-confirm-btn');
    if (confirmBtn) {
      confirmBtn.addEventListener('click', function() {
        openExpiredArchiveConfirmModal(layer);
      });
    }
  }

  function renderLongMemoryHtml() {
    var allList = _ctx.memories || [];
    var counts = getMemoryLifecycleCounts(allList);
    var curTab = _ctx.memoryLifecycleTab || 'active';
    var filtered = getFilteredMemories();

    var currentScopeProjId = _ctx.memoryScopeProjectId || '';
    var projectsList = Array.isArray(_ctx.projects) ? _ctx.projects : [];
    var scopeOptionsHtml = '<option value="">普通聊天（全局记忆）</option>' + projectsList.map(function(pr) {
      var sel = pr.id === currentScopeProjId ? ' selected' : '';
      return '<option value="' + escapeHtml(pr.id) + '"' + sel + '>项目：' + escapeHtml(pr.name) + '</option>';
    }).join('');

    var tabsSpec = [
      { id: 'active', label: '当前有效', count: counts.active },
      { id: 'historical', label: '历史记忆', count: counts.historical },
      { id: 'archived', label: '已归档', count: counts.archived },
      { id: 'all', label: '全部', count: counts.all }
    ];
    var tabsHtml = tabsSpec.map(function(t) {
      var activeCls = curTab === t.id ? ' active' : '';
      return (
        '<button type="button" class="aiw-mem-tab-btn' + activeCls + '" data-mem-tab="' + t.id + '">' +
          '<span>' + t.label + '</span>' +
          '<span class="aiw-mem-tab-num">' + t.count + '</span>' +
        '</button>'
      );
    }).join('');

    return (
      '<div class="aiw-st-topbar">' +
        '<button type="button" class="aiw-circle-btn" id="aiw-st-sub-back" aria-label="返回记忆设置">' +
          '<i class="fa-solid fa-arrow-left"></i>' +
        '</button>' +
        '<div class="aiw-st-topbar-title">长期记忆管理</div>' +
        '<button type="button" class="aiw-st-top-action" id="aiw-mem-add-btn"><i class="fa-solid fa-plus"></i> 新增</button>' +
      '</div>' +

      '<div class="aiw-st-scroll">' +
        '<div class="aiw-form-group" style="margin-bottom: 12px; background: var(--aiw-card); padding: 12px; border-radius: 12px; border: 1px solid var(--aiw-border);">' +
          '<label class="aiw-field-label" style="margin-bottom: 4px; display: block; font-weight: 600;">记忆范围</label>' +
          '<select class="aiw-input" id="aiw-mem-scope-select">' + scopeOptionsHtml + '</select>' +
        '</div>' +
        '<div class="aiw-mem-toolbar is-top">' +
          '<div class="aiw-mem-search-wrap">' +
            '<i class="fa-solid fa-magnifying-glass"></i>' +
            '<input type="search" class="aiw-mem-search-input" id="aiw-mem-search" value="' + escapeHtml(_ctx.memorySearchQuery || '') + '" placeholder="搜索长期记忆内容、场景、分类或来源对话">' +
          '</div>' +
        '</div>' +

        '<div class="aiw-mem-tabs" id="aiw-mem-tabs">' + tabsHtml + '</div>' +

        '<div class="aiw-mem-count-bar">' +
          '<span class="aiw-pr-count" id="aiw-mem-count-text">当前视图 ' + filtered.length + ' 条 / 共 ' + allList.length + ' 条</span>' +
          '<div class="aiw-mem-bar-btns">' +
            '<button type="button" class="aiw-st-btn-secondary aiw-st-btn-sm" id="aiw-mem-expired-preview-btn">' +
              '<i class="fa-regular fa-clock"></i> 预览过期记忆' +
            '</button>' +
            '<button type="button" class="aiw-st-btn-secondary aiw-st-btn-sm" id="aiw-mem-organize-btn"' + (allList.length ? '' : ' disabled') + '>' +
              '<i class="fa-solid fa-wand-magic-sparkles"></i> 智能整理' +
            '</button>' +
            '<button type="button" class="aiw-st-btn-secondary aiw-st-btn-sm aiw-btn-text-danger" id="aiw-mem-clear-all"' + (allList.length ? '' : ' disabled') + '>' +
              '<i class="fa-regular fa-trash-can"></i> 清空全部' +
            '</button>' +
          '</div>' +
        '</div>' +

        '<div class="aiw-expired-preview-slot" id="aiw-expired-preview-slot">' + renderExpiredArchivePreviewHtml() + '</div>' +

        '<div class="aiw-mem-list" id="aiw-mem-list">' + renderMemoryCardsHtml(filtered) + '</div>' +
      '</div>'
    );
  }

  function bindLongMemoryEvents(layer) {
    var searchInput = layer.querySelector('#aiw-mem-search');
    var addBtn = layer.querySelector('#aiw-mem-add-btn');
    var previewExpiredBtn = layer.querySelector('#aiw-mem-expired-preview-btn');
    var organizeBtn = layer.querySelector('#aiw-mem-organize-btn');
    var clearAllBtn = layer.querySelector('#aiw-mem-clear-all');
    var scopeSelect = layer.querySelector('#aiw-mem-scope-select');

    if (scopeSelect) {
      scopeSelect.addEventListener('change', async function() {
        _ctx.memoryScopeProjectId = scopeSelect.value || '';
        _ctx.memories = typeof S().listMemories === 'function' ? await S().listMemories({ projectId: _ctx.memoryScopeProjectId }) : [];
        renderCurrentView();
      });
    }

    layer.querySelectorAll('[data-mem-tab]').forEach(function(tabBtn) {
      tabBtn.addEventListener('click', function() {
        _ctx.memoryLifecycleTab = tabBtn.getAttribute('data-mem-tab') || 'active';
        renderCurrentView();
      });
    });

    if (searchInput) {
      searchInput.addEventListener('input', function() {
        _ctx.memorySearchQuery = searchInput.value || '';
        var filtered = getFilteredMemories();
        var listEl = layer.querySelector('#aiw-mem-list');
        var countEl = layer.querySelector('#aiw-mem-count-text');
        if (listEl) listEl.innerHTML = renderMemoryCardsHtml(filtered);
        if (countEl) {
          countEl.textContent = '当前视图 ' + filtered.length + ' 条 / 共 ' + (_ctx.memories || []).length + ' 条';
        }
        bindMemoryListItemEvents(layer);
      });
    }

    if (addBtn) {
      addBtn.addEventListener('click', function() {
        openMemoryEditorModal(layer, null);
      });
    }

    if (previewExpiredBtn) {
      previewExpiredBtn.addEventListener('click', function() {
        _ctx.expiredArchiveResult = null;
        _ctx.expiredPreview = buildExpiredArchivePreviewState(Date.now());
        var slotEl = layer.querySelector('#aiw-expired-preview-slot');
        if (slotEl) {
          slotEl.innerHTML = renderExpiredArchivePreviewHtml();
          bindExpiredPreviewEvents(layer);
        }
      });
    }

    if (organizeBtn) {
      organizeBtn.addEventListener('click', async function() {
        if (!Mgr() || typeof Mgr().runLifecycleMaintenance !== 'function') return;
        organizeBtn.disabled = true;
        try {
          var res = await Mgr().runLifecycleMaintenance({ userId: 'local_user' });
          _ctx.memories = await S().listMemories();
          clearExpiredArchivePreviewState();
          notifyWorkspaceStateChanged();
          renderCurrentView();
          var parts = [];
          if (res.mergedCount) parts.push('合并 ' + res.mergedCount + ' 条重复');
          if (res.archivedCount) parts.push('归档 ' + res.archivedCount + ' 条过时');
          if (res.rescoredCount) parts.push('更新 ' + res.rescoredCount + ' 条评分');
          if (res.linkedCount) parts.push('刷新 ' + res.linkedCount + ' 条关联');
          notifyToast(parts.length ? ('智能整理完成：' + parts.join('，')) : '记忆库状态整洁，无需额外调整');
        } catch (_) {
          organizeBtn.disabled = false;
          notifyToast('智能整理执行失败，请稍后重试');
        }
      });
    }

    if (clearAllBtn) {
      clearAllBtn.addEventListener('click', function() {
        if (!(_ctx.memories || []).length) return;
        showConfirmModal(
          '清空全部长期记忆',
          '确定要清空知屿保存的全部 ' + _ctx.memories.length + ' 条长期记忆吗？此操作不可恢复。',
          '确认清空',
          true,
          async function() {
            await S().clearAllMemories({ projectId: _ctx.memoryScopeProjectId || '' });
            _ctx.memories = [];
            _ctx.memorySearchQuery = '';
            clearExpiredArchivePreviewState();
            notifyWorkspaceStateChanged();
            renderCurrentView();
            notifyToast('已清空全部长期记忆');
          }
        );
      });
    }

    bindExpiredPreviewEvents(layer);
    bindMemoryListItemEvents(layer);
  }

  var RECALL_SOURCE_LABEL_MAP = {
    direct: '直接召回',
    semantic_fallback: '语义兜底',
    related: '关联补充'
  };

  var RECALL_RELATION_LABEL_MAP = {
    project_part: '同项目',
    supports_goal: '项目目标',
    uses_tech: '技术栈',
    related_plan: '关联计划',
    related_entity: '关联主题'
  };

  function formatRecallTimestamp(ts) {
    var num = Number(ts);
    if (!Number.isFinite(num) || num <= 0) return '暂无时间';
    var d = new Date(num);
    if (isNaN(d.getTime())) return '暂无时间';
    var pad = function(n) { return n < 10 ? '0' + n : String(n); };
    return (
      d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) +
      ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes()) + ':' + pad(d.getSeconds())
    );
  }

  function formatRecallRelationLabel(relationType) {
    var raw = String(relationType || '').trim();
    if (!raw) return '未标注关系';
    var mapped = RECALL_RELATION_LABEL_MAP[raw];
    return mapped ? (mapped + ' (' + raw + ')') : raw;
  }

  function getRecallSourceClass(source) {
    if (source === 'direct') return 'is-direct';
    if (source === 'semantic_fallback') return 'is-semantic';
    if (source === 'related') return 'is-related';
    return 'is-unknown';
  }

  function resolveSettingsTrustedUserId() {
    var store = S();
    if (!store) return '';
    if (typeof store.getCurrentUserId === 'function') {
      try {
        return String(store.getCurrentUserId() || '').trim();
      } catch (_) {
        return '';
      }
    }
    return 'local_user';
  }

  function resolveTrustedMemoryAccessContext() {
    var store = S();
    var memMod = M();
    if (!store || !memMod || typeof memMod.filterAccessibleMemories !== 'function') {
      return { ok: false, scopeKey: '', userId: '', chatId: '', projectId: '', allowCrossChat: false, accessibleMemories: [] };
    }

    var userId = resolveSettingsTrustedUserId();
    if (!userId || userId === '*' || userId.toLowerCase() === 'all' || userId.toLowerCase() === 'any') {
      return { ok: false, scopeKey: '', userId: '', chatId: '', projectId: '', allowCrossChat: false, accessibleMemories: [] };
    }

    var ms = _ctx.memorySettings;
    if (!ms || typeof ms !== 'object' || typeof ms.crossChatMemory !== 'boolean') {
      return { ok: false, scopeKey: '', userId: '', chatId: '', projectId: '', allowCrossChat: false, accessibleMemories: [] };
    }
    var allowCrossChat = ms.crossChatMemory;

    var rawActiveChatId = String(_ctx.activeChatId || '').trim();
    var chats = Array.isArray(_ctx.chats) ? _ctx.chats : [];
    var chatId = '';
    var projectId = '';

    if (rawActiveChatId) {
      var activeChat = chats.find(function(c) { return c && String(c.id || '').trim() === rawActiveChatId; });
      if (!activeChat) {
        return { ok: false, scopeKey: '', userId: '', chatId: '', projectId: '', allowCrossChat: false, accessibleMemories: [] };
      }
      if (activeChat.userId && String(activeChat.userId).trim() !== userId) {
        return { ok: false, scopeKey: '', userId: '', chatId: '', projectId: '', allowCrossChat: false, accessibleMemories: [] };
      }
      chatId = String(activeChat.id || '').trim();
      projectId = String(activeChat.projectId || '').trim();
    } else if (!allowCrossChat) {
      return { ok: false, scopeKey: '', userId: '', chatId: '', projectId: '', allowCrossChat: false, accessibleMemories: [] };
    }

    var allMemories = Array.isArray(_ctx.memories) ? _ctx.memories : [];
    var accessibleMemories = memMod.filterAccessibleMemories(allMemories, {
      userId: userId,
      chatId: chatId,
      projectId: projectId,
      allowCrossChat: allowCrossChat
    });

    return {
      ok: true,
      scopeKey: [userId, chatId, projectId, allowCrossChat ? '1' : '0'].join('|'),
      userId: userId,
      chatId: chatId,
      projectId: projectId,
      allowCrossChat: allowCrossChat,
      accessibleMemories: Array.isArray(accessibleMemories) ? accessibleMemories : []
    };
  }

  function buildRecallDiagnosticsFilter() {
    var memMod = M();
    if (!memMod || typeof memMod.getRecentRecallDiagnostics !== 'function') {
      return { ok: false, filter: null };
    }
    var access = resolveTrustedMemoryAccessContext();
    if (!access.ok) {
      return { ok: false, filter: null };
    }

    var validMemoryIds = [];
    for (var i = 0; i < access.accessibleMemories.length; i++) {
      if (access.accessibleMemories[i] && access.accessibleMemories[i].id) {
        validMemoryIds.push(String(access.accessibleMemories[i].id));
      }
    }

    return {
      ok: true,
      filter: {
        userId: access.userId,
        chatId: access.chatId,
        projectId: access.projectId,
        allowCrossChat: access.allowCrossChat,
        validMemoryIds: validMemoryIds
      }
    };
  }

  function renderRecentRecallDiagnosticsHtml() {
    var built = buildRecallDiagnosticsFilter();
    var headerHtml =
      '<div class="aiw-recall-diag-head">' +
        '<div class="aiw-recall-diag-title-row">' +
          '<span class="aiw-recall-diag-title"><i class="fa-solid fa-magnifying-glass-chart"></i> 最近召回诊断</span>' +
        '</div>' +
        '<div class="aiw-recall-diag-note">仅显示本次运行最近 5 次召回，不会永久保存。</div>' +
      '</div>';

    if (!built.ok) {
      return (
        '<div id="aiw-recall-diag-section" class="aiw-st-card aiw-st-pad aiw-recall-diag-card">' +
          headerHtml +
          '<div class="aiw-recall-diag-state is-unavailable" id="aiw-recall-diag-unavailable">' +
            '<i class="fa-solid fa-shield-halved"></i>' +
            '<span>当前无法读取召回诊断</span>' +
          '</div>' +
        '</div>'
      );
    }

    var snapshots = [];
    try {
      var raw = M().getRecentRecallDiagnostics(built.filter);
      snapshots = Array.isArray(raw) ? raw.slice() : [];
    } catch (_) {
      return (
        '<div id="aiw-recall-diag-section" class="aiw-st-card aiw-st-pad aiw-recall-diag-card">' +
          headerHtml +
          '<div class="aiw-recall-diag-state is-unavailable" id="aiw-recall-diag-unavailable">' +
            '<i class="fa-solid fa-shield-halved"></i>' +
            '<span>当前无法读取召回诊断</span>' +
          '</div>' +
        '</div>'
      );
    }

    if (!snapshots.length) {
      return (
        '<div id="aiw-recall-diag-section" class="aiw-st-card aiw-st-pad aiw-recall-diag-card">' +
          headerHtml +
          '<div class="aiw-recall-diag-state is-empty" id="aiw-recall-diag-empty">' +
            '<i class="fa-regular fa-clock"></i>' +
            '<span>本次运行暂无召回记录，发送消息后可查看。</span>' +
          '</div>' +
        '</div>'
      );
    }

    snapshots.sort(function(a, b) {
      return (Number(b && b.timestamp) || 0) - (Number(a && a.timestamp) || 0);
    });
    if (snapshots.length > 5) snapshots = snapshots.slice(0, 5);

    var snapsHtml = snapshots.map(function(snap, idx) {
      var timeText = formatRecallTimestamp(snap && snap.timestamp);
      var directCount = Math.max(0, Number(snap && snap.directCount) || 0);
      var semCount = Math.max(0, Number(snap && snap.semanticFallbackCount) || 0);
      var relCount = Math.max(0, Number(snap && snap.relatedCount) || 0);
      var items = Array.isArray(snap && snap.items) ? snap.items : [];

      var itemsHtml = items.length
        ? items.map(function(it) {
            var memId = String((it && it.memoryId) || '').trim();
            var src = String((it && it.source) || '').trim();
            var srcLabel = RECALL_SOURCE_LABEL_MAP[src] || src || '未知来源';
            var srcCls = getRecallSourceClass(src);
            var relExtraHtml = '';
            if (src === 'related') {
              var relLabel = formatRecallRelationLabel(it && it.relationType);
              var seedId = String((it && it.seedMemoryId) || '').trim();
              relExtraHtml =
                '<div class="aiw-recall-item-rel">' +
                  '<span class="aiw-recall-rel-type">关系：' + escapeHtml(relLabel) + '</span>' +
                  (seedId ? ('<span class="aiw-recall-rel-seed">起点：' + escapeHtml(seedId) + '</span>') : '') +
                '</div>';
            }
            return (
              '<div class="aiw-recall-item">' +
                '<div class="aiw-recall-item-main">' +
                  '<span class="aiw-recall-item-id">' + escapeHtml(memId || '未知ID') + '</span>' +
                  '<span class="aiw-recall-source-badge ' + srcCls + '">' + escapeHtml(srcLabel) + '</span>' +
                '</div>' +
                relExtraHtml +
              '</div>'
            );
          }).join('')
        : '<div class="aiw-recall-item-none">本次召回未命中可展示的长期记忆</div>';

      return (
        '<div class="aiw-recall-snap-item">' +
          '<div class="aiw-recall-snap-top">' +
            '<span class="aiw-recall-snap-idx">#' + (idx + 1) + '</span>' +
            '<span class="aiw-recall-snap-time">' + escapeHtml(timeText) + '</span>' +
          '</div>' +
          '<div class="aiw-recall-counts">' +
            '<div class="aiw-recall-count-cell is-direct">' +
              '<span class="aiw-recall-count-lbl">直接召回</span>' +
              '<span class="aiw-recall-count-val">' + directCount + '</span>' +
            '</div>' +
            '<div class="aiw-recall-count-cell is-semantic">' +
              '<span class="aiw-recall-count-lbl">语义兜底</span>' +
              '<span class="aiw-recall-count-val">' + semCount + '</span>' +
            '</div>' +
            '<div class="aiw-recall-count-cell is-related">' +
              '<span class="aiw-recall-count-lbl">关联补充</span>' +
              '<span class="aiw-recall-count-val">' + relCount + '</span>' +
            '</div>' +
          '</div>' +
          '<div class="aiw-recall-items">' + itemsHtml + '</div>' +
        '</div>'
      );
    }).join('');

    return (
      '<div id="aiw-recall-diag-section" class="aiw-st-card aiw-st-pad aiw-recall-diag-card">' +
        headerHtml +
        '<div class="aiw-recall-snap-list">' + snapsHtml + '</div>' +
      '</div>'
    );
  }

  // ===== 视图 7D：记忆诊断独立页面 =====
  function renderMemoryDiagnosticsHtml() {
    return (
      '<div class="aiw-st-topbar">' +
        '<button type="button" class="aiw-circle-btn" id="aiw-st-sub-back" aria-label="返回记忆设置">' +
          '<i class="fa-solid fa-arrow-left"></i>' +
        '</button>' +
        '<div class="aiw-st-topbar-title">记忆诊断</div>' +
        '<div class="aiw-st-topbar-spacer"></div>' +
      '</div>' +

      '<div class="aiw-st-scroll">' +
        renderRecentRecallDiagnosticsHtml() +
        '<div class="aiw-rm-notice">' +
          '<i class="fa-solid fa-circle-info"></i>' +
          '<span>此处记录自动提取、明确记住、修改删除及短期摘要任务的真实执行状态、失败原因与七步诊断详情，支持对失败任务发起重试。</span>' +
        '</div>' +
        renderMemoryTasksHtml(_ctx.memoryTasks) +
      '</div>'
    );
  }

  function bindMemoryDiagnosticsEvents(layer) {
    bindMemoryTaskActions(layer);
  }

  function computeRestoredAutoImportance(existingMem, draftOverrides) {
    var base = existingMem && typeof existingMem === 'object' ? existingMem : {};
    var ov = draftOverrides && typeof draftOverrides === 'object' ? draftOverrides : {};
    var mgr = Mgr();
    var origContent = String(base.content || '').trim();
    var contentVal = ov.content != null ? String(ov.content).trim() : origContent;
    if (!contentVal) contentVal = origContent;
    var categoryVal = ov.category != null ? String(ov.category).trim() : String(base.category || '').trim();

    // 显式解除手动锁定并移除旧手动分，确保 evaluateInitialImportance 基于内容与语义重新计算
    var autoDraft = {
      category: categoryVal,
      content: contentVal,
      rawExpression: contentVal === origContent ? String(base.rawExpression || '') : '',
      temporalState: base.temporalState || 'current',
      status: base.status || 'active',
      factType: base.factType || 'direct_fact',
      userConfirmed: base.userConfirmed === true,
      manualImportance: false
    };

    var initialImp = (mgr && typeof mgr.evaluateInitialImportance === 'function')
      ? mgr.evaluateInitialImportance(autoDraft, {})
      : 3;
    initialImp = Number.isFinite(Number(initialImp))
      ? Math.max(1, Math.min(5, Math.round(Number(initialImp))))
      : 3;

    var indepCount = Math.max(1, Math.round(Number(base.independentMentionCount) || 1));
    var mentionBoost = (mgr && typeof mgr.getIndependentMentionBoost === 'function')
      ? (Number(mgr.getIndependentMentionBoost(indepCount)) || 0)
      : 0;
    var finalImp = Math.max(1, Math.min(5, Math.round(initialImp + mentionBoost)));

    return {
      initialImportance: initialImp,
      independentMentionCount: indepCount,
      mentionBoost: mentionBoost,
      importance: finalImp
    };
  }

  function openMemoryEditorModal(layer, existingMem) {
    var isEdit = !!(existingMem && existingMem.id);
    var categories = (S() && S().MEMORY_CATEGORIES) || ['偏好', '习惯', '长期计划', '项目', '决定', '备忘', '身份信息'];
    var draftCat = (existingMem && existingMem.category) || '偏好';
    var draftScope = (existingMem && existingMem.scope) || 'user';
    var draftImp = (existingMem && existingMem.importance) || 3;
    var draftManualImp = isEdit ? (existingMem.manualImportance === true) : true;
    var lastAutoRestoreInfo = null;
    var maxSingleLen = (_ctx.memorySettings && _ctx.memorySettings.maxSingleMemoryLength) || 260;

    var catChips = categories.map(function(cat) {
      return '<button type="button" class="aiw-chip-btn' + (cat === draftCat ? ' active' : '') + '" data-mem-cat="' + escapeHtml(cat) + '">' + escapeHtml(cat) + '</button>';
    }).join('');

    var scopeChoices = [
      { id: 'user', label: '跨窗口共享' },
      { id: 'chat', label: '仅当前对话' }
    ];
    if (draftScope === 'project') {
      scopeChoices.push({ id: 'project', label: '项目记忆' });
    }
    var scopeSegs = scopeChoices.map(function(sc) {
      return '<button type="button" class="aiw-seg-btn' + (sc.id === draftScope ? ' active' : '') + '" data-mem-scope="' + sc.id + '">' + sc.label + '</button>';
    }).join('');

    var impBtns = [1, 2, 3, 4, 5].map(function(num) {
      return '<button type="button" class="aiw-seg-btn' + (num === draftImp ? ' active' : '') + '" data-mem-imp="' + num + '">' + num + '</button>';
    }).join('');

    var impHeaderHtml = isEdit
      ? (
        '<div class="aiw-mem-imp-head" style="margin-top:12px;">' +
          '<div class="aiw-mem-imp-title-wrap">' +
            '<label class="aiw-field-label" style="margin:0;">重要程度（1-5）</label>' +
            '<span class="aiw-mem-imp-mode ' + (draftManualImp ? 'is-manual' : 'is-auto') + '" id="aiw-mem-ed-imp-mode">' + (draftManualImp ? '手动锁定' : '自动评分') + '</span>' +
          '</div>' +
          '<button type="button" class="aiw-mem-imp-restore-btn" id="aiw-mem-ed-restore-auto"' + (draftManualImp ? '' : ' hidden') + '>' +
            '<i class="fa-solid fa-rotate-left"></i><span>恢复自动评分</span>' +
          '</button>' +
        '</div>'
      )
      : '<label class="aiw-field-label" style="margin-top:12px;">重要程度（1-5）</label>';

    var impHintHtml = isEdit
      ? '<div class="aiw-mem-imp-hint" id="aiw-mem-ed-imp-hint">' +
          (draftManualImp ? '当前为手动锁定评分，不受自动加权与时间衰减影响' : '当前为自动评分管理，将随重复提及与时间变化自动评估') +
        '</div>'
      : '';

    var bodyHtml =
      '<label class="aiw-field-label" for="aiw-mem-ed-content">记忆内容 *</label>' +
      '<textarea class="aiw-field-textarea" id="aiw-mem-ed-content" rows="4" maxlength="' + escapeHtml(String(maxSingleLen)) + '" placeholder="例如：用户不喜欢香菜，点外卖或推荐食谱时请避开">' + escapeHtml(existingMem ? existingMem.content : '') + '</textarea>' +
      '<label class="aiw-field-label" style="margin-top:12px;">记忆分类</label>' +
      '<div class="aiw-chip-grid">' + catChips + '</div>' +
      '<label class="aiw-field-label" style="margin-top:12px;">适用范围</label>' +
      '<div class="aiw-seg-control">' + scopeSegs + '</div>' +
      impHeaderHtml +
      '<div class="aiw-seg-control">' + impBtns + '</div>' +
      impHintHtml;

    var footerHtml =
      '<button type="button" class="aiw-st-btn-secondary" id="aiw-mem-ed-cancel">取消</button>' +
      '<button type="button" class="aiw-st-btn-primary" id="aiw-mem-ed-save">' + (isEdit ? '保存修改' : '添加记忆') + '</button>';

    var modal = showCustomModal(isEdit ? '编辑长期记忆' : '新增长期记忆', bodyHtml, footerHtml);
    if (!modal) return;

    function syncImportanceUi() {
      modal.querySelectorAll('[data-mem-imp]').forEach(function(b) {
        var val = Number(b.getAttribute('data-mem-imp')) || 3;
        b.classList.toggle('active', val === draftImp);
      });
      if (!isEdit) return;
      var modeEl = modal.querySelector('#aiw-mem-ed-imp-mode');
      var restoreBtn = modal.querySelector('#aiw-mem-ed-restore-auto');
      var hintEl = modal.querySelector('#aiw-mem-ed-imp-hint');
      if (modeEl) {
        modeEl.textContent = draftManualImp ? '手动锁定' : '自动评分';
        modeEl.classList.toggle('is-manual', draftManualImp);
        modeEl.classList.toggle('is-auto', !draftManualImp);
      }
      if (restoreBtn) {
        restoreBtn.hidden = !draftManualImp;
      }
      if (hintEl) {
        if (draftManualImp) {
          hintEl.textContent = '当前为手动锁定评分，不受自动加权与时间衰减影响';
        } else if (lastAutoRestoreInfo) {
          var boostPart = lastAutoRestoreInfo.mentionBoost > 0
            ? ('，含 ' + lastAutoRestoreInfo.independentMentionCount + ' 次独立提及 +' + lastAutoRestoreInfo.mentionBoost + ' 分')
            : '';
          hintEl.textContent = '已恢复自动评分，建议 ' + lastAutoRestoreInfo.importance + ' 分（基础 ' + lastAutoRestoreInfo.initialImportance + ' 分' + boostPart + '），保存后生效';
        } else {
          hintEl.textContent = '当前为自动评分管理，将随重复提及与时间变化自动评估';
        }
      }
    }

    modal.querySelectorAll('[data-mem-cat]').forEach(function(btn) {
      btn.addEventListener('click', function() {
        draftCat = btn.getAttribute('data-mem-cat');
        modal.querySelectorAll('[data-mem-cat]').forEach(function(b) {
          b.classList.toggle('active', b === btn);
        });
      });
    });

    modal.querySelectorAll('[data-mem-scope]').forEach(function(btn) {
      btn.addEventListener('click', function() {
        draftScope = btn.getAttribute('data-mem-scope');
        modal.querySelectorAll('[data-mem-scope]').forEach(function(b) {
          b.classList.toggle('active', b === btn);
        });
      });
    });

    modal.querySelectorAll('[data-mem-imp]').forEach(function(btn) {
      btn.addEventListener('click', function() {
        draftImp = Number(btn.getAttribute('data-mem-imp')) || 3;
        // 主动点击评分按钮即视为明确手动评分操作，即使与原分值相同也进入手动锁定
        draftManualImp = true;
        lastAutoRestoreInfo = null;
        syncImportanceUi();
      });
    });

    var restoreAutoBtn = modal.querySelector('#aiw-mem-ed-restore-auto');
    if (restoreAutoBtn && isEdit) {
      restoreAutoBtn.addEventListener('click', function() {
        var contentEl = modal.querySelector('#aiw-mem-ed-content');
        var currentContent = contentEl ? contentEl.value.trim() : '';
        var calc = computeRestoredAutoImportance(existingMem, {
          content: currentContent || existingMem.content,
          category: draftCat
        });
        draftManualImp = false;
        draftImp = calc.importance;
        lastAutoRestoreInfo = calc;
        syncImportanceUi();
      });
    }

    modal.querySelector('#aiw-mem-ed-cancel').addEventListener('click', closeModalOverlay);
    modal.querySelector('#aiw-mem-ed-save').addEventListener('click', async function() {
      var content = modal.querySelector('#aiw-mem-ed-content').value.trim();
      if (!content) {
        notifyToast('请输入记忆内容');
        return;
      }
      if (M() && typeof M().containsSensitiveSecret === 'function' && M().containsSensitiveSecret(content)) {
        notifyToast('为了安全，长期记忆不支持保存密码、API Key 或验证码等敏感信息');
        return;
      }
      var savedId = '';
      var mgr = Mgr();
      var sc = (mgr && typeof mgr.extractScenarioContext === 'function') ? mgr.extractScenarioContext(content) : { code: '', label: '' };
      var ents = (mgr && typeof mgr.extractConcreteEntities === 'function') ? mgr.extractConcreteEntities({ content: content, category: draftCat }) : [];
      if (isEdit) {
        var nextManualImp = draftManualImp === true;
        var updDraft = Object.assign({}, existingMem, {
          content: content,
          category: draftCat,
          scope: draftScope,
          importance: draftImp,
          manualImportance: nextManualImp,
          userConfirmed: true
        });
        var updScore = (mgr && typeof mgr.computeDynamicScore === 'function') ? mgr.computeDynamicScore(updDraft) : existingMem.dynamicScore;
        var editReason = (existingMem.manualImportance === true && !nextManualImp) ? '恢复自动评分' : '用户手动编辑';
        var updatedMem = await S().updateMemory(existingMem.id, {
          content: content,
          category: draftCat,
          scope: draftScope,
          importance: draftImp,
          manualImportance: nextManualImp,
          dynamicScore: updScore,
          userConfirmed: true,
          scenario: sc.code || existingMem.scenario || '',
          scenarioLabel: sc.label || existingMem.scenarioLabel || '',
          entities: ents
        }, { historyReason: editReason });
        savedId = updatedMem ? updatedMem.id : existingMem.id;
        notifyToast('记忆已更新');
      } else {
        if (typeof S().removeDeletedMemorySignatureByContent === 'function') {
          await S().removeDeletedMemorySignatureByContent(content);
        }
        var activeScopeProjId = _ctx.memoryScopeProjectId || '';
        var newDraft = { content: content, category: draftCat, importance: draftImp, manualImportance: true, userConfirmed: true, status: 'active' };
        var newScore = (mgr && typeof mgr.computeDynamicScore === 'function') ? mgr.computeDynamicScore(newDraft) : (draftImp * 18);
        var createdMem = await S().createMemory({
          content: content,
          category: draftCat,
          scope: activeScopeProjId ? 'project' : 'user',
          projectId: activeScopeProjId,
          importance: draftImp,
          manualImportance: true,
          dynamicScore: newScore,
          userConfirmed: true,
          scenario: sc.code || '',
          scenarioLabel: sc.label || '',
          entities: ents,
          sourceChatTitle: '手动添加'
        });
        savedId = createdMem ? createdMem.id : '';
        notifyToast('已添加长期记忆');
      }
      if (savedId && mgr && typeof mgr.syncRelationsForMemory === 'function') {
        await mgr.syncRelationsForMemory(savedId, 'local_user');
      }
      var activeScopeProjIdForList = _ctx.memoryScopeProjectId || '';
      _ctx.memories = await S().listMemories({ projectId: activeScopeProjIdForList });
      clearExpiredArchivePreviewState();
      closeModalOverlay();
      notifyWorkspaceStateChanged();
      renderCurrentView();
    });
  }

  function bindMemoryListItemEvents(layer) {
    layer.querySelectorAll('[data-mem-act]').forEach(function(btn) {
      btn.addEventListener('click', async function() {
        var act = btn.getAttribute('data-mem-act');
        var id = btn.getAttribute('data-mem-id');
        var mem = (_ctx.memories || []).find(function(m) { return m.id === id; });
        if (!mem) return;

        if (act === 'edit') {
          openMemoryEditorModal(layer, mem);
        } else if (act === 'archive') {
          if (Mgr() && typeof Mgr().archiveMemory === 'function') {
            await Mgr().archiveMemory(id, '用户手动归档留存');
          } else {
            await S().updateMemory(id, { archived: true, archivedAt: Date.now(), archiveReason: '用户手动归档留存' });
          }
          _ctx.memories = await S().listMemories();
          clearExpiredArchivePreviewState();
          notifyWorkspaceStateChanged();
          renderCurrentView();
          notifyToast('已归档该条记忆（仍可在「已归档」中查看和恢复）');
        } else if (act === 'unarchive') {
          if (Mgr() && typeof Mgr().unarchiveMemory === 'function') {
            await Mgr().unarchiveMemory(id);
          } else {
            await S().updateMemory(id, { archived: false, archivedAt: 0, archiveReason: '', status: 'active', temporalState: 'current' });
          }
          _ctx.memories = await S().listMemories();
          clearExpiredArchivePreviewState();
          notifyWorkspaceStateChanged();
          renderCurrentView();
          notifyToast('已恢复为当前有效记忆');
        } else if (act === 'delete') {
          showConfirmModal(
            '删除长期记忆',
            '确定要删除这条记忆吗？删除后将立即停止在对话中检索使用，并自动清理相关联记录中的断链。',
            '确认删除',
            true,
            async function() {
              await S().deleteMemory(id);
              _ctx.memories = await S().listMemories();
              clearExpiredArchivePreviewState();
              notifyWorkspaceStateChanged();
              renderCurrentView();
              notifyToast('记忆已删除');
            }
          );
        }
      });
    });
  }

  function bindMemoryTaskActions(layer) {
    var retryTasksBtn = layer.querySelector('#aiw-mem-retry-tasks');
    var clearTasksBtn = layer.querySelector('#aiw-mem-clear-tasks');

    if (retryTasksBtn) {
      retryTasksBtn.addEventListener('click', async function() {
        if (!M() || typeof M().retryFailedMemoryTasks !== 'function') return;
        retryTasksBtn.disabled = true;
        retryTasksBtn.textContent = '重试中...';
        try {
          var res = await M().retryFailedMemoryTasks(_ctx.effectiveApi);
          _ctx.memories = await S().listMemories();
          _ctx.memoryTasks = await S().listMemoryTasks();
          _ctx.chats = typeof S().listChats === 'function' ? await S().listChats() : _ctx.chats;
          notifyWorkspaceStateChanged();
          renderCurrentView();
          var savedTotal = (res.addedCount || 0) + (res.updatedCount || 0);
          if (res.failedTasks && res.failedTasks.length) {
            notifyToast('仍有 ' + res.failedTasks.length + ' 条任务失败，请检查 API 配置或网络');
          } else {
            notifyToast(savedTotal ? ('重试成功，已写入 ' + savedTotal + ' 条记忆') : '失败任务已重试完成');
          }
        } catch (err) {
          notifyToast((err && err.message) || '重试失败');
          renderCurrentView();
        }
      });
    }

    if (clearTasksBtn) {
      clearTasksBtn.addEventListener('click', async function() {
        if (typeof S().clearFinishedMemoryTasks === 'function') {
          _ctx.memoryTasks = await S().clearFinishedMemoryTasks();
          renderCurrentView();
          notifyToast('已清理已完成记录');
        }
      });
    }
  }

  function bindMemoryPageEvents(layer) {
    var openRecentBtn = layer.querySelector('#aiw-mem-open-recent');
    var openSummaryBtn = layer.querySelector('#aiw-mem-open-summary');
    var openLongBtn = layer.querySelector('#aiw-mem-open-long');
    var openDiagBtn = layer.querySelector('#aiw-mem-open-diag');
    var shortToggle = layer.querySelector('#aiw-mem-short-toggle');
    var crossToggle = layer.querySelector('#aiw-mem-cross-toggle');
    var useToggle = layer.querySelector('#aiw-mem-use-toggle');
    var autoToggle = layer.querySelector('#aiw-mem-auto-toggle');
    var refHistoryToggle = layer.querySelector('#aiw-mem-ref-history-toggle');
    var advToggle = layer.querySelector('#aiw-mem-adv-toggle');
    var advSaveBtn = layer.querySelector('#aiw-mem-adv-save');
    var advResetBtn = layer.querySelector('#aiw-mem-adv-reset');

    if (openRecentBtn) {
      openRecentBtn.addEventListener('click', function() {
        pushView('recent-memory');
      });
    }

    if (openSummaryBtn) {
      openSummaryBtn.addEventListener('click', function() {
        pushView('short-summary');
      });
    }

    if (openLongBtn) {
      openLongBtn.addEventListener('click', function() {
        pushView('long-memory');
      });
    }

    if (openDiagBtn) {
      openDiagBtn.addEventListener('click', function() {
        pushView('memory-diagnostics');
      });
    }

    var mainScopeSelect = layer.querySelector('#aiw-mem-main-scope-select');
    if (mainScopeSelect) {
      mainScopeSelect.addEventListener('change', async function() {
        var nextPid = mainScopeSelect.value || '';
        _ctx.memoryScopeProjectId = nextPid;
        if (S() && typeof S().getMemorySettings === 'function') {
          _ctx.memorySettings = await S().getMemorySettings(nextPid);
        }
        if (S() && typeof S().listMemories === 'function') {
          _ctx.memories = await S().listMemories({ projectId: nextPid });
        }
        renderCurrentView();
      });
    }

    if (shortToggle) {
      shortToggle.addEventListener('change', async function() {
        _ctx.memorySettings = await S().saveMemorySettings({ shortTermContext: shortToggle.checked }, _ctx.memoryScopeProjectId || '');
        notifyWorkspaceStateChanged();
        notifyToast(shortToggle.checked ? '已开启短期上下文' : '已关闭短期上下文');
      });
    }

    if (crossToggle) {
      crossToggle.addEventListener('change', async function() {
        _ctx.memorySettings = await S().saveMemorySettings({ crossChatMemory: crossToggle.checked }, _ctx.memoryScopeProjectId || '');
        notifyWorkspaceStateChanged();
        notifyToast(crossToggle.checked ? '已开启跨窗口记忆' : '已关闭跨窗口记忆');
      });
    }

    if (useToggle) {
      useToggle.addEventListener('change', async function() {
        _ctx.memorySettings = await S().saveMemorySettings({ useMemory: useToggle.checked }, _ctx.memoryScopeProjectId || '');
        notifyWorkspaceStateChanged();
        notifyToast(useToggle.checked ? '已开启长期记忆' : '已关闭长期记忆');
      });
    }

    if (autoToggle) {
      autoToggle.addEventListener('change', async function() {
        _ctx.memorySettings = await S().saveMemorySettings({ autoMemory: autoToggle.checked }, _ctx.memoryScopeProjectId || '');
        notifyWorkspaceStateChanged();
        notifyToast(autoToggle.checked ? '已开启自动记忆提取' : '已关闭自动记忆提取');
      });
    }

    if (refHistoryToggle) {
      refHistoryToggle.addEventListener('change', async function() {
        _ctx.memorySettings = await S().saveMemorySettings({ referenceHistoryChats: refHistoryToggle.checked }, _ctx.memoryScopeProjectId || '');
        notifyWorkspaceStateChanged();
        notifyToast(refHistoryToggle.checked ? '已开启参考历史聊天' : '已关闭参考历史聊天');
      });
    }

    layer.querySelectorAll('[data-mem-strategy]').forEach(function(btn) {
      btn.addEventListener('click', async function() {
        var stId = btn.getAttribute('data-mem-strategy');
        var scopePid = _ctx.memoryScopeProjectId || '';
        if (typeof S().applyMemoryStrategy === 'function') {
          _ctx.memorySettings = await S().applyMemoryStrategy(stId, scopePid);
        } else {
          _ctx.memorySettings = await S().saveMemorySettings({ strategy: stId }, scopePid);
        }
        notifyWorkspaceStateChanged();
        renderCurrentView();
        var presets = S().MEMORY_STRATEGY_PRESETS || {};
        notifyToast('已切换策略：' + ((presets[stId] && presets[stId].label) || stId));
      });
    });

    if (advToggle) {
      advToggle.addEventListener('click', function() {
        _ctx.advancedMemoryOpen = !_ctx.advancedMemoryOpen;
        var body = layer.querySelector('#aiw-mem-adv-body');
        var arrowIcon = advToggle.querySelector('.aiw-st-row-arrow i');
        if (body) body.hidden = !_ctx.advancedMemoryOpen;
        if (arrowIcon) arrowIcon.className = 'fa-solid fa-angle-' + (_ctx.advancedMemoryOpen ? 'up' : 'down');
      });
    }

    if (advSaveBtn) {
      advSaveBtn.addEventListener('click', async function() {
        var bounds = S().MEMORY_SETTING_BOUNDS || {};
        var rawTrigger = Number(layer.querySelector('#aiw-adv-trigger-chars').value);
        var rawRecent = Number(layer.querySelector('#aiw-adv-recent-limit').value);
        var rawRecall = Number(layer.querySelector('#aiw-adv-recall-count').value);
        var rawMaxLen = Number(layer.querySelector('#aiw-adv-mem-len').value);

        if (!Number.isFinite(rawTrigger) || !Number.isFinite(rawRecent) || !Number.isFinite(rawRecall) || !Number.isFinite(rawMaxLen)) {
          notifyToast('请输入有效的数字参数');
          return;
        }
        var outOfRange =
          (bounds.summaryTriggerChars && (rawTrigger < bounds.summaryTriggerChars.min || rawTrigger > bounds.summaryTriggerChars.max)) ||
          (bounds.recentRawMessagesLimit && (rawRecent < bounds.recentRawMessagesLimit.min || rawRecent > bounds.recentRawMessagesLimit.max)) ||
          (bounds.maxMemoryRecallCount && (rawRecall < bounds.maxMemoryRecallCount.min || rawRecall > bounds.maxMemoryRecallCount.max)) ||
          (bounds.maxSingleMemoryLength && (rawMaxLen < bounds.maxSingleMemoryLength.min || rawMaxLen > bounds.maxSingleMemoryLength.max));

        _ctx.memorySettings = await S().saveMemorySettings({
          summaryTriggerChars: rawTrigger,
          recentRawMessagesLimit: rawRecent,
          maxMemoryRecallCount: rawRecall,
          maxSingleMemoryLength: rawMaxLen,
          applyStrategyPreset: false
        }, _ctx.memoryScopeProjectId || '');
        notifyWorkspaceStateChanged();
        renderCurrentView();
        notifyToast(outOfRange ? '部分参数超出安全范围，已自动修正并保存' : '高级记忆参数已保存');
      });
    }

    if (advResetBtn) {
      advResetBtn.addEventListener('click', async function() {
        var scopePid = _ctx.memoryScopeProjectId || '';
        if (typeof S().resetMemorySettingsToDefaults === 'function') {
          _ctx.memorySettings = await S().resetMemorySettingsToDefaults(scopePid);
        } else {
          _ctx.memorySettings = await S().saveMemorySettings(S().DEFAULT_MEMORY_SETTINGS || {}, scopePid);
        }
        notifyWorkspaceStateChanged();
        renderCurrentView();
        notifyToast('已恢复默认记忆设置');
      });
    }
  }

  // ===== 导航栈管理 =====
  function pushView(viewName) {
    runZhiyuEditorCleanup();
    clearExpiredArchivePreviewState();
    _ctx.summaryApiPanelOpen = false;
    _ctx.auxApiPanelOpen = false;
    _ctx.viewStack.push(viewName);
    if (viewName === 'short-summary' && S() && typeof S().getSummaryApiConfig === 'function') {
      Promise.all([
        S().getSummaryApiConfig(),
        typeof S().getMemorySettings === 'function' ? S().getMemorySettings() : Promise.resolve(_ctx.memorySettings)
      ]).then(function(pair) {
        _ctx.summaryApiConfig = pair[0] || _ctx.summaryApiConfig;
        _ctx.memorySettings = pair[1] || _ctx.memorySettings;
        if ((_ctx.viewStack[_ctx.viewStack.length - 1] || '') === 'short-summary') {
          renderCurrentView();
        }
      }).catch(function() {});
    }
    if (viewName === 'zhiyu-presets') {
      loadZhiyuPromptPresets({ skipInitialRender: true });
    } else if (viewName === 'zhiyu-preset-detail') {
      loadZhiyuPresetDetail(_ctx.zhiyuSelectedPresetId, { skipInitialRender: true });
    } else if (viewName === 'zhiyu-preset-create') {
      _ctx.zhiyuPresetCreateDraft = { name: '', description: '' };
      _ctx.zhiyuPresetCreating = false;
      _ctx.zhiyuPresetCreateEpoch = (_ctx.zhiyuPresetCreateEpoch || 0) + 1;
    } else if (viewName === 'zhiyu-preset-edit-info') {
      loadZhiyuPresetForEditInfo(_ctx.zhiyuEditInfoPresetId, { skipInitialRender: true });
    } else if (
      viewName === 'zhiyu-preset-editor' ||
      viewName === 'zhiyu-preset-module-create' ||
      viewName === 'zhiyu-preset-module-edit' ||
      viewName === 'zhiyu-preset-module-detail' ||
      viewName === 'zhiyu-preset-module-entry-create' ||
      viewName === 'zhiyu-preset-module-entry-detail' ||
      viewName === 'zhiyu-preset-module-entry-edit' ||
      viewName === 'zhiyu-preset-module-entry-injection' ||
      viewName === 'zhiyu-preset-module-entry-priority' ||
      viewName === 'zhiyu-preset-final-preview'
    ) {
      _ctx.zhiyuEditorEpoch = (_ctx.zhiyuEditorEpoch || 0) + 1;
    }
    renderCurrentView();
  }

  function popView() {
    runZhiyuEditorCleanup();
    clearExpiredArchivePreviewState();
    _ctx.summaryApiPanelOpen = false;
    _ctx.auxApiPanelOpen = false;
    var poppedView = _ctx.viewStack[_ctx.viewStack.length - 1] || '';
    if (poppedView === 'zhiyu-preset-detail') {
      _ctx.zhiyuPresetDetailEpoch = (_ctx.zhiyuPresetDetailEpoch || 0) + 1;
      _ctx.zhiyuPresetActivating = false;
      _ctx.zhiyuPresetActivateError = '';
    } else if (poppedView === 'zhiyu-preset-create') {
      _ctx.zhiyuPresetCreateDraft = { name: '', description: '' };
      _ctx.zhiyuPresetCreating = false;
      _ctx.zhiyuPresetCreateEpoch = (_ctx.zhiyuPresetCreateEpoch || 0) + 1;
    } else if (poppedView === 'zhiyu-preset-edit-info') {
      _ctx.zhiyuEditInfoEpoch = (_ctx.zhiyuEditInfoEpoch || 0) + 1;
      _ctx.zhiyuEditInfoSaving = false;
      _ctx.zhiyuEditInfoPreset = null;
      _ctx.zhiyuEditInfoInitial = { name: '', description: '' };
      _ctx.zhiyuEditInfoDraft = { name: '', description: '' };
      _ctx.zhiyuEditInfoError = '';
    } else if (poppedView === 'zhiyu-preset-editor') {
      _ctx.zhiyuEditorEpoch = (_ctx.zhiyuEditorEpoch || 0) + 1;
      _ctx.zhiyuEditorInitialMode = 'simple';
      _ctx.zhiyuEditorModuleId = '';
      _ctx.zhiyuEditorEntryId = '';
      _ctx.zhiyuEditorHighlightEntryId = '';
      _ctx.zhiyuEditorDeletedUndoPayload = null;
    } else if (poppedView === 'zhiyu-preset-module-detail' || poppedView === 'zhiyu-preset-module-create') {
      _ctx.zhiyuEditorEpoch = (_ctx.zhiyuEditorEpoch || 0) + 1;
      _ctx.zhiyuEditorModuleId = '';
      _ctx.zhiyuEditorEntryId = '';
      _ctx.zhiyuEditorHighlightEntryId = '';
      _ctx.zhiyuEditorDeletedUndoPayload = null;
      _ctx.zhiyuEditorInitialMode = 'advanced';
    } else if (
      poppedView === 'zhiyu-preset-module-edit' ||
      poppedView === 'zhiyu-preset-module-entry-create' ||
      poppedView === 'zhiyu-preset-module-entry-detail'
    ) {
      _ctx.zhiyuEditorEpoch = (_ctx.zhiyuEditorEpoch || 0) + 1;
      _ctx.zhiyuEditorEntryId = '';
      _ctx.zhiyuEditorInitialMode = 'advanced';
    } else if (
      poppedView === 'zhiyu-preset-module-entry-edit' ||
      poppedView === 'zhiyu-preset-module-entry-injection' ||
      poppedView === 'zhiyu-preset-module-entry-priority'
    ) {
      _ctx.zhiyuEditorEpoch = (_ctx.zhiyuEditorEpoch || 0) + 1;
      _ctx.zhiyuEditorInitialMode = 'advanced';
    } else if (poppedView === 'zhiyu-preset-final-preview') {
      _ctx.zhiyuEditorEpoch = (_ctx.zhiyuEditorEpoch || 0) + 1;
    } else if (poppedView === 'zhiyu-presets') {
      _ctx.zhiyuPromptPresetsEpoch = (_ctx.zhiyuPromptPresetsEpoch || 0) + 1;
    }
    if (_ctx.viewStack.length <= 1) {
      closeLayer();
      return;
    }
    _ctx.viewStack.pop();
    renderCurrentView();
  }

  // ===== 视图 4B：世界书管理（创建、列表展示、修改名称与简介、删除确认） =====
  function renderWorldBooksHtml() {
    var list = Array.isArray(_ctx.worldbooks) ? _ctx.worldbooks : [];
    var enabledCount = list.filter(function(wb) { return wb && wb.enabled !== false; }).length;
    var globalCount = list.filter(function(wb) { return wb && wb.enabled !== false && wb.globalEnabled === true; }).length;

    var cardsHtml = list.length
      ? list.map(function(wb) {
          var entryCount = Array.isArray(wb.entries) ? wb.entries.length : 0;
          var descText = String(wb.description || '').trim() || '暂无简介';
          var isEnabled = wb.enabled !== false;
          var isGlobal = wb.globalEnabled === true;
          return (
            '<div class="aiw-preset-card' + (isEnabled && isGlobal ? ' is-wb-global' : '') + (isEnabled ? '' : ' is-wb-disabled') + '" data-wb-card="' + escapeHtml(wb.id) + '" style="cursor:pointer;">' +
              '<div class="aiw-preset-top aiw-wbe-card-head" data-wb-open="' + escapeHtml(wb.id) + '">' +
                '<span class="aiw-preset-avatar"><i class="fa-solid fa-book-open"></i></span>' +
                '<div class="aiw-preset-meta">' +
                  '<div class="aiw-preset-title-row">' +
                    '<span class="aiw-preset-name">' + escapeHtml(wb.name || '未命名世界书') + '</span>' +
                    '<span class="aiw-wbe-badge ' + (isEnabled ? 'is-enabled' : 'is-disabled') + '">' + (isEnabled ? '已启用' : '已停用') + '</span>' +
                    (isGlobal ? '<span class="aiw-wbe-badge is-global"><i class="fa-solid fa-globe"></i> 全局启用</span>' : '') +
                  '</div>' +
                  '<div class="aiw-preset-desc">' + escapeHtml(descText) + '</div>' +
                '</div>' +
                '<label class="aiw-switch aiw-wbe-card-switch aiw-wb-enable-switch" title="' + (isEnabled ? '已启用世界书，点击停用' : '已停用世界书，点击启用') + '">' +
                  '<input type="checkbox" data-wb-enabled-toggle="' + escapeHtml(wb.id) + '"' + (isEnabled ? ' checked' : '') + '>' +
                  '<span class="aiw-switch-track"></span>' +
                '</label>' +
              '</div>' +
              '<div class="aiw-preset-tags" data-wb-open="' + escapeHtml(wb.id) + '">' +
                '<span class="aiw-preset-tag">词条：' + escapeHtml(String(entryCount)) + ' 条</span>' +
                '<span class="aiw-preset-tag' + (isEnabled && isGlobal ? ' is-wb-global-tag' : '') + '">' + (isGlobal ? '范围：全局通用' : '范围：按预设绑定') + '</span>' +
              '</div>' +
              '<div class="aiw-wb-global-row">' +
                '<div class="aiw-wb-global-info">' +
                  '<span class="aiw-wb-global-label">全局启用</span>' +
                  '<span class="aiw-wb-global-hint">' + (!isEnabled ? '当前世界书已停用，启用后才会参与回复' : (isGlobal ? '所有聊天通用生效' : '关闭后仍可由预设单独绑定')) + '</span>' +
                '</div>' +
                '<label class="aiw-switch" title="' + (isGlobal ? '已全局启用，点击关闭' : '未全局启用，点击开启') + '">' +
                  '<input type="checkbox" data-wb-global-toggle="' + escapeHtml(wb.id) + '"' + (isGlobal ? ' checked' : '') + '>' +
                  '<span class="aiw-switch-track"></span>' +
                '</label>' +
              '</div>' +
              '<div class="aiw-preset-actions">' +
                '<button type="button" class="aiw-preset-act" data-wb-act="entries" data-wb-id="' + escapeHtml(wb.id) + '">' +
                  '<i class="fa-solid fa-list-ul"></i> 词条管理' +
                '</button>' +
                '<button type="button" class="aiw-preset-act" data-wb-act="edit" data-wb-id="' + escapeHtml(wb.id) + '">' +
                  '<i class="fa-regular fa-pen-to-square"></i> 编辑信息' +
                '</button>' +
                '<button type="button" class="aiw-preset-act" data-wb-act="export" data-wb-id="' + escapeHtml(wb.id) + '">' +
                  '<i class="fa-solid fa-arrow-up-from-bracket"></i> 导出' +
                '</button>' +
                '<button type="button" class="aiw-preset-act is-danger" data-wb-act="delete" data-wb-id="' + escapeHtml(wb.id) + '">' +
                  '<i class="fa-regular fa-trash-can"></i> 删除' +
                '</button>' +
              '</div>' +
            '</div>'
          );
        }).join('')
      : (
        '<div class="aiw-preset-empty">' +
          '<div class="aiw-preset-empty-icon"><i class="fa-solid fa-book-open"></i></div>' +
          '<div class="aiw-preset-empty-title">还没有世界书</div>' +
          '<div class="aiw-preset-empty-sub">创建专属设定集，或导入知屿世界书 JSON / TXT / DOC / DOCX 文件</div>' +
          '<div style="display:flex;align-items:center;justify-content:center;gap:10px;flex-wrap:wrap;">' +
            '<button type="button" class="aiw-st-btn-secondary" id="aiw-wb-empty-import"><i class="fa-solid fa-file-import"></i> 导入世界书</button>' +
            '<button type="button" class="aiw-st-btn-primary" id="aiw-wb-empty-create">新建世界书</button>' +
          '</div>' +
        '</div>'
      );

    return (
      '<div class="aiw-st-topbar">' +
        '<button type="button" class="aiw-circle-btn" id="aiw-st-sub-back" aria-label="返回设置">' +
          '<i class="fa-solid fa-arrow-left"></i>' +
        '</button>' +
        '<div class="aiw-st-topbar-title">世界书</div>' +
        '<button type="button" class="aiw-st-top-action" id="aiw-wb-new-btn"><i class="fa-solid fa-plus"></i> 新建世界书</button>' +
      '</div>' +

      '<div class="aiw-st-scroll">' +
        '<input type="file" id="aiw-wb-import-file" accept=".json,.txt,.docx,.doc,application/json,text/plain,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/msword" style="display:none;">' +
        '<div class="aiw-pr-toolbar">' +
          '<span class="aiw-pr-count">共 ' + escapeHtml(String(list.length)) + ' 本 · 已启用 ' + escapeHtml(String(enabledCount)) + ' 本 · 全局 ' + escapeHtml(String(globalCount)) + ' 本</span>' +
          '<div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">' +
            '<button type="button" class="aiw-st-btn-secondary aiw-st-btn-sm" id="aiw-wb-import-btn">' +
              '<i class="fa-solid fa-file-import"></i> 导入世界书' +
            '</button>' +
            '<button type="button" class="aiw-st-btn-secondary aiw-st-btn-sm" id="aiw-wb-export-all-btn">' +
              '<i class="fa-solid fa-file-zipper"></i> 导出全部' +
            '</button>' +
          '</div>' +
        '</div>' +
        '<div class="aiw-preset-list">' + cardsHtml + '</div>' +
      '</div>'
    );
  }

  function openWorldBookMetaModal(existingBook) {
    var isEdit = !!(existingBook && existingBook.id);
    var initName = isEdit ? String(existingBook.name || '') : '';
    var initDesc = isEdit ? String(existingBook.description || '') : '';

    var bodyHtml =
      '<div class="aiw-field-group">' +
        '<label class="aiw-field-label" for="aiw-wb-name-input">世界书名称</label>' +
        '<input type="text" class="aiw-field-input" id="aiw-wb-name-input" maxlength="80" placeholder="例如：浮光城设定集" value="' + escapeHtml(initName) + '">' +
      '</div>' +
      '<div class="aiw-field-group" style="margin-top:12px;">' +
        '<label class="aiw-field-label" for="aiw-wb-desc-input">简介（可选）</label>' +
        '<textarea class="aiw-field-textarea" id="aiw-wb-desc-input" rows="3" maxlength="500" placeholder="简要说明这本世界书的背景、人物或适用场景...">' + escapeHtml(initDesc) + '</textarea>' +
      '</div>';

    var footerHtml =
      '<button type="button" class="aiw-st-btn-secondary" id="aiw-wb-modal-cancel">取消</button>' +
      '<button type="button" class="aiw-st-btn-primary" id="aiw-wb-modal-save">' + (isEdit ? '保存修改' : '创建') + '</button>';

    var modal = showCustomModal(isEdit ? '修改世界书' : '新建世界书', bodyHtml, footerHtml);
    if (!modal) return;

    var nameInput = modal.querySelector('#aiw-wb-name-input');
    var descInput = modal.querySelector('#aiw-wb-desc-input');
    if (nameInput) {
      setTimeout(function() { nameInput.focus(); }, 60);
    }

    var cancelBtn = modal.querySelector('#aiw-wb-modal-cancel');
    if (cancelBtn) cancelBtn.addEventListener('click', closeModalOverlay);

    var saveBtn = modal.querySelector('#aiw-wb-modal-save');
    if (saveBtn) {
      saveBtn.addEventListener('click', async function() {
        var nameVal = nameInput ? String(nameInput.value || '').trim() : '';
        var descVal = descInput ? String(descInput.value || '').trim() : '';
        if (!nameVal) {
          notifyToast('请输入世界书名称');
          if (nameInput) nameInput.focus();
          return;
        }
        var store = S();
        if (!store) return;
        try {
          if (isEdit && typeof store.updateWorldBook === 'function') {
            await store.updateWorldBook(existingBook.id, {
              name: nameVal,
              description: descVal
            });
          } else if (typeof store.createWorldBook === 'function') {
            await store.createWorldBook({
              name: nameVal,
              description: descVal
            });
          }
          _ctx.worldbooks = typeof store.listWorldBooks === 'function' ? await store.listWorldBooks() : [];
          closeModalOverlay();
          notifyWorkspaceStateChanged();
          dispatchWorldBookUpdated({ action: isEdit ? 'update' : 'create', bookId: isEdit ? existingBook.id : '' });
          renderCurrentView();
          notifyToast(isEdit ? '已更新世界书信息' : '已创建世界书');
        } catch (_) {
          notifyToast(isEdit ? '保存世界书失败，请稍后重试' : '创建世界书失败，请稍后重试');
        }
      });
    }
  }

  function bindWorldBooksEvents(layer) {
    var newBtn = layer.querySelector('#aiw-wb-new-btn');
    var emptyCreateBtn = layer.querySelector('#aiw-wb-empty-create');
    var importBtn = layer.querySelector('#aiw-wb-import-btn');
    var emptyImportBtn = layer.querySelector('#aiw-wb-empty-import');
    var importFileInput = layer.querySelector('#aiw-wb-import-file');
    var exportAllBtn = layer.querySelector('#aiw-wb-export-all-btn');

    if (newBtn) {
      newBtn.addEventListener('click', function() {
        openWorldBookMetaModal(null);
      });
    }
    if (emptyCreateBtn) {
      emptyCreateBtn.addEventListener('click', function() {
        openWorldBookMetaModal(null);
      });
    }

    if (exportAllBtn) {
      exportAllBtn.addEventListener('click', async function() {
        var store = S();
        if (!store || typeof store.buildAllWorldBooksZipBlob !== 'function') {
          notifyToast('当前无法导出全部世界书');
          return;
        }
        try {
          var latestBooks = typeof store.listWorldBooks === 'function'
            ? await store.listWorldBooks()
            : (Array.isArray(_ctx.worldbooks) ? _ctx.worldbooks : []);
          if (!latestBooks || !latestBooks.length) {
            notifyToast('暂无可导出的世界书');
            return;
          }
          var result = await store.buildAllWorldBooksZipBlob(latestBooks);
          if (!result || !result.count || !result.blob) {
            notifyToast('暂无可导出的世界书');
            return;
          }
          var now = new Date();
          var y = String(now.getFullYear());
          var m = String(now.getMonth() + 1).padStart(2, '0');
          var d = String(now.getDate()).padStart(2, '0');
          var zipName = '知屿世界书-' + y + m + d + '.zip';
          downloadBlobFile(zipName, result.blob, '已导出全部 ' + result.count + ' 本世界书：' + zipName);
        } catch (_) {
          notifyToast('导出全部世界书失败，请稍后重试');
        }
      });
    }

    function triggerImportPicker() {
      if (!importFileInput) return;
      importFileInput.value = '';
      importFileInput.click();
    }
    if (importBtn) importBtn.addEventListener('click', triggerImportPicker);
    if (emptyImportBtn) emptyImportBtn.addEventListener('click', triggerImportPicker);

    if (importFileInput) {
      importFileInput.addEventListener('change', async function() {
        var file = importFileInput.files && importFileInput.files[0];
        importFileInput.value = '';
        if (!file) return;
        var store = S();
        if (!store) {
          notifyToast('当前无法导入世界书');
          return;
        }
        var fileName = String(file.name || '').trim();
        var fileMime = String(file.type || '').toLowerCase();
        var isDocxFile = /\.docx$/i.test(fileName) || fileMime === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
        var isDocFile = !isDocxFile && (/\.doc$/i.test(fileName) || fileMime === 'application/msword');
        var isTxtFile = !isDocxFile && !isDocFile && (/\.txt$/i.test(fileName) || (fileMime === 'text/plain' && !/\.json$/i.test(fileName)));

        if (isDocxFile && typeof store.importWorldBookFromDocx !== 'function') {
          notifyToast('当前无法导入 DOCX 世界书');
          return;
        }
        if (isDocFile && typeof store.importWorldBookFromDoc !== 'function') {
          notifyToast('当前无法导入 DOC 世界书');
          return;
        }
        if (isTxtFile && typeof store.importWorldBookFromTxt !== 'function') {
          notifyToast('当前无法导入 TXT 世界书');
          return;
        }
        if (!isDocxFile && !isDocFile && !isTxtFile && typeof store.importWorldBookFromJson !== 'function') {
          notifyToast('当前无法导入世界书');
          return;
        }
        try {
          var res;
          if (isDocxFile || isDocFile) {
            var buf;
            if (typeof file.arrayBuffer === 'function') {
              buf = await file.arrayBuffer();
            } else {
              buf = await new Promise(function(resolve, reject) {
                var reader = new FileReader();
                reader.onload = function() { resolve(reader.result); };
                reader.onerror = function() { reject(new Error('文件读取失败')); };
                reader.readAsArrayBuffer(file);
              });
            }
            res = isDocxFile
              ? await store.importWorldBookFromDocx(buf, fileName)
              : await store.importWorldBookFromDoc(buf, fileName);
          } else {
            var rawText = '';
            if (typeof file.text === 'function') {
              rawText = await file.text();
            } else {
              rawText = await new Promise(function(resolve, reject) {
                var reader = new FileReader();
                reader.onload = function() { resolve(String(reader.result || '')); };
                reader.onerror = function() { reject(new Error('文件读取失败')); };
                reader.readAsText(file, 'utf-8');
              });
            }
            res = isTxtFile
              ? await store.importWorldBookFromTxt(rawText, fileName)
              : await store.importWorldBookFromJson(rawText);
          }
          if (!res || !res.ok) {
            notifyToast((res && res.error) || '导入失败：文件格式无效');
            return;
          }
          _ctx.worldbooks = typeof store.listWorldBooks === 'function' ? await store.listWorldBooks() : [];
          notifyWorkspaceStateChanged();
          dispatchWorldBookUpdated({ action: 'import', bookId: (res.book && res.book.id) || '' });
          renderCurrentView();
          notifyToast('已导入世界书「' + (res.book && res.book.name ? res.book.name : '未命名世界书') + '」（共 ' + (res.entryCount || 0) + ' 条词条）');
        } catch (_) {
          notifyToast('导入世界书失败，请检查文件后重试');
        }
      });
    }

    layer.querySelectorAll('.aiw-wb-enable-switch').forEach(function(sw) {
      sw.addEventListener('click', function(e) {
        if (e && e.stopPropagation) e.stopPropagation();
      });
    });

    layer.querySelectorAll('[data-wb-enabled-toggle]').forEach(function(input) {
      input.addEventListener('change', async function(e) {
        if (e && e.stopPropagation) e.stopPropagation();
        var wbId = input.getAttribute('data-wb-enabled-toggle');
        if (!wbId) return;
        var nextEnabled = !!input.checked;
        var store = S();
        if (!store) {
          input.checked = !nextEnabled;
          notifyToast('当前无法更新世界书启用状态');
          return;
        }
        var targetBook = (_ctx.worldbooks || []).find(function(item) { return item && item.id === wbId; });
        try {
          if (typeof store.setWorldBookEnabled === 'function') {
            await store.setWorldBookEnabled(wbId, nextEnabled);
          } else if (typeof store.updateWorldBook === 'function') {
            await store.updateWorldBook(wbId, { enabled: nextEnabled });
          } else {
            throw new Error('UNSUPPORTED');
          }
          _ctx.worldbooks = typeof store.listWorldBooks === 'function' ? await store.listWorldBooks() : [];
          notifyWorkspaceStateChanged();
          dispatchWorldBookUpdated({ action: 'toggle_enabled', bookId: wbId, enabled: nextEnabled });
          renderCurrentView();
          var bookLabel = (targetBook && targetBook.name) ? ('「' + targetBook.name + '」') : '该世界书';
          notifyToast(nextEnabled ? ('已启用世界书 ' + bookLabel) : ('已停用世界书 ' + bookLabel));
        } catch (_) {
          input.checked = !nextEnabled;
          notifyToast('更新世界书启用状态失败，请稍后重试');
        }
      });
    });

    layer.querySelectorAll('.aiw-wb-global-row').forEach(function(row) {
      row.addEventListener('click', function(e) {
        if (e && e.stopPropagation) e.stopPropagation();
      });
    });

    layer.querySelectorAll('[data-wb-global-toggle]').forEach(function(input) {
      input.addEventListener('change', async function(e) {
        if (e && e.stopPropagation) e.stopPropagation();
        var wbId = input.getAttribute('data-wb-global-toggle');
        if (!wbId) return;
        var nextGlobal = !!input.checked;
        var store = S();
        if (!store) {
          input.checked = !nextGlobal;
          notifyToast('当前无法更新全局世界书设置');
          return;
        }
        var targetBook = (_ctx.worldbooks || []).find(function(item) { return item && item.id === wbId; });
        try {
          if (typeof store.setWorldBookGlobalEnabled === 'function') {
            await store.setWorldBookGlobalEnabled(wbId, nextGlobal);
          } else if (typeof store.updateWorldBook === 'function') {
            await store.updateWorldBook(wbId, { globalEnabled: nextGlobal });
          } else {
            throw new Error('UNSUPPORTED');
          }
          _ctx.worldbooks = typeof store.listWorldBooks === 'function' ? await store.listWorldBooks() : [];
          notifyWorkspaceStateChanged();
          dispatchWorldBookUpdated({ action: 'toggle_global', bookId: wbId, globalEnabled: nextGlobal });
          renderCurrentView();
          var bookLabel = (targetBook && targetBook.name) ? ('「' + targetBook.name + '」') : '该世界书';
          notifyToast(nextGlobal ? ('已全局启用 ' + bookLabel) : ('已关闭全局启用 ' + bookLabel));
        } catch (_) {
          input.checked = !nextGlobal;
          notifyToast('更新全局启用状态失败，请稍后重试');
        }
      });
    });

    layer.querySelectorAll('[data-wb-open]').forEach(function(el) {
      el.addEventListener('click', function() {
        var id = el.getAttribute('data-wb-open');
        if (!id) return;
        _ctx.activeWorldBookId = id;
        pushView('worldbook-entries');
      });
    });

    layer.querySelectorAll('[data-wb-act]').forEach(function(btn) {
      btn.addEventListener('click', async function(e) {
        if (e && e.stopPropagation) e.stopPropagation();
        var act = btn.getAttribute('data-wb-act');
        var id = btn.getAttribute('data-wb-id');
        var book = (_ctx.worldbooks || []).find(function(item) { return item && item.id === id; });
        if (!book) return;

        if (act === 'entries') {
          _ctx.activeWorldBookId = book.id;
          pushView('worldbook-entries');
        } else if (act === 'edit') {
          openWorldBookMetaModal(book);
        } else if (act === 'export') {
          var store = S();
          if (!store || typeof store.buildWorldBookExportJson !== 'function') {
            notifyToast('当前无法导出世界书');
            return;
          }
          try {
            var latestBook = (typeof store.getWorldBook === 'function' ? await store.getWorldBook(book.id) : null) || book;
            var jsonStr = store.buildWorldBookExportJson(latestBook);
            var filename = typeof store.buildWorldBookExportFilename === 'function'
              ? store.buildWorldBookExportFilename(latestBook)
              : ((latestBook.name || '世界书') + '.json');
            downloadTextFile(filename, jsonStr, 'application/json;charset=utf-8');
          } catch (_) {
            notifyToast('导出世界书失败，请稍后重试');
          }
        } else if (act === 'delete') {
          showConfirmModal(
            '删除世界书',
            '确定要删除世界书「' + (book.name || '未命名世界书') + '」吗？删除后将无法恢复。',
            '确认删除',
            true,
            async function() {
              var store = S();
              if (!store || typeof store.deleteWorldBook !== 'function') return;
              try {
                await store.deleteWorldBook(book.id);
                if (_ctx.activeWorldBookId === book.id) _ctx.activeWorldBookId = '';
                _ctx.worldbooks = typeof store.listWorldBooks === 'function' ? await store.listWorldBooks() : [];
                _ctx.presets = typeof store.listPresets === 'function' ? await store.listPresets() : _ctx.presets;
                notifyWorkspaceStateChanged();
                dispatchWorldBookUpdated({ action: 'delete', bookId: book.id, presetsUpdated: true });
                renderCurrentView();
                notifyToast('已删除世界书');
              } catch (_) {
                notifyToast('删除世界书失败，请稍后重试');
              }
            }
          );
        }
      });
    });
  }

  // ===== 视图 4C：世界书词条管理 =====
  function getActiveWorldBook() {
    var list = Array.isArray(_ctx.worldbooks) ? _ctx.worldbooks : [];
    return list.find(function(item) { return item && item.id === _ctx.activeWorldBookId; }) || null;
  }

  function renderWorldBookEntriesHtml() {
    var book = getActiveWorldBook();
    if (!book) {
      return (
        '<div class="aiw-st-topbar">' +
          '<button type="button" class="aiw-circle-btn" id="aiw-st-sub-back" aria-label="返回世界书列表">' +
            '<i class="fa-solid fa-arrow-left"></i>' +
          '</button>' +
          '<div class="aiw-st-topbar-title">词条管理</div>' +
          '<div class="aiw-st-topbar-spacer"></div>' +
        '</div>' +
        '<div class="aiw-st-scroll">' +
          '<div class="aiw-preset-empty">' +
            '<div class="aiw-preset-empty-icon"><i class="fa-solid fa-book-open"></i></div>' +
            '<div class="aiw-preset-empty-title">未找到该世界书</div>' +
            '<div class="aiw-preset-empty-sub">请返回世界书列表重新选择</div>' +
          '</div>' +
        '</div>'
      );
    }

    var entries = Array.isArray(book.entries) ? book.entries : [];
    var enabledCount = entries.filter(function(item) { return item && item.disable !== true; }).length;
    var cardsHtml = entries.length
      ? entries.map(function(entry) {
          var titleText = String(entry.comment || entry.name || '').trim() || '未命名词条';
          var contentText = String(entry.content || '').trim();
          var previewText = contentText
            ? (contentText.length > 140 ? contentText.slice(0, 140) + '…' : contentText)
            : '暂无词条内容';
          var isEnabled = entry.disable !== true;
          var isConstant = entry.constant === true;
          var keys = Array.isArray(entry.key) ? entry.key.filter(Boolean) : [];
          var orderVal = Number.isFinite(Number(entry.order)) ? Math.round(Number(entry.order)) : 100;
          var keysPreview = keys.length
            ? (keys.slice(0, 3).join('、') + (keys.length > 3 ? (' 等 ' + keys.length + ' 个') : ''))
            : '未设置关键词';
          return (
            '<div class="aiw-preset-card' + (isEnabled ? '' : ' is-wbe-disabled') + '" data-wbe-card="' + escapeHtml(entry.id) + '">' +
              '<div class="aiw-preset-top aiw-wbe-card-head">' +
                '<span class="aiw-preset-avatar"><i class="fa-regular fa-file-lines"></i></span>' +
                '<div class="aiw-preset-meta">' +
                  '<div class="aiw-preset-title-row">' +
                    '<span class="aiw-preset-name">' + escapeHtml(titleText) + '</span>' +
                    '<span class="aiw-wbe-badge ' + (isEnabled ? 'is-enabled' : 'is-disabled') + '">' + (isEnabled ? '已启用' : '已停用') + '</span>' +
                    '<span class="aiw-wbe-badge ' + (isConstant ? 'is-constant' : 'is-keyword') + '">' + (isConstant ? '常驻触发' : '关键词触发') + '</span>' +
                  '</div>' +
                  '<div class="aiw-preset-desc">' + escapeHtml(previewText) + '</div>' +
                '</div>' +
                '<label class="aiw-switch aiw-wbe-card-switch" title="' + (isEnabled ? '已启用，点击停用' : '已停用，点击启用') + '">' +
                  '<input type="checkbox" data-wbe-toggle="' + escapeHtml(entry.id) + '"' + (isEnabled ? ' checked' : '') + '>' +
                  '<span class="aiw-switch-track"></span>' +
                '</label>' +
              '</div>' +
              '<div class="aiw-preset-tags">' +
                '<span class="aiw-preset-tag">优先级：' + escapeHtml(String(orderVal)) + '</span>' +
                (!isConstant ? '<span class="aiw-preset-tag">关键词：' + escapeHtml(keysPreview) + '</span>' : '') +
                '<span class="aiw-preset-tag">内容：' + escapeHtml(String(contentText.length)) + ' 字</span>' +
              '</div>' +
              '<div class="aiw-preset-actions">' +
                '<button type="button" class="aiw-preset-act" data-wbe-act="edit" data-wbe-id="' + escapeHtml(entry.id) + '">' +
                  '<i class="fa-regular fa-pen-to-square"></i> 编辑' +
                '</button>' +
                '<button type="button" class="aiw-preset-act is-danger" data-wbe-act="delete" data-wbe-id="' + escapeHtml(entry.id) + '">' +
                  '<i class="fa-regular fa-trash-can"></i> 删除' +
                '</button>' +
              '</div>' +
            '</div>'
          );
        }).join('')
      : (
        '<div class="aiw-preset-empty">' +
          '<div class="aiw-preset-empty-icon"><i class="fa-regular fa-file-lines"></i></div>' +
          '<div class="aiw-preset-empty-title">还没有词条</div>' +
          '<div class="aiw-preset-empty-sub">为「' + escapeHtml(book.name || '未命名世界书') + '」添加人物、地点、规则或背景词条</div>' +
          '<button type="button" class="aiw-st-btn-primary" id="aiw-wbe-empty-create">新建词条</button>' +
        '</div>'
      );

    return (
      '<div class="aiw-st-topbar">' +
        '<button type="button" class="aiw-circle-btn" id="aiw-st-sub-back" aria-label="返回世界书列表">' +
          '<i class="fa-solid fa-arrow-left"></i>' +
        '</button>' +
        '<div class="aiw-st-topbar-title">' + escapeHtml(book.name || '世界书') + '</div>' +
        '<button type="button" class="aiw-st-top-action" id="aiw-wbe-new-btn"><i class="fa-solid fa-plus"></i> 新建词条</button>' +
      '</div>' +

      '<div class="aiw-st-scroll">' +
        (book.enabled === false
          ? '<div class="aiw-pe-wb-note" style="margin:0 0 10px;padding:8px 10px;border-radius:10px;border:1px solid var(--aiw-border);background:var(--aiw-surface);">当前世界书已停用，其词条暂不参与 AI 对话回复；返回世界书列表开启后生效。</div>'
          : '') +
        '<div class="aiw-pr-toolbar">' +
          '<span class="aiw-pr-count">共 ' + escapeHtml(String(entries.length)) + ' 条词条 · 已启用 ' + escapeHtml(String(enabledCount)) + ' 条' + (book.description ? (' · ' + escapeHtml(book.description.slice(0, 20)) + (book.description.length > 20 ? '…' : '')) : '') + '</span>' +
        '</div>' +
        '<div class="aiw-preset-list">' + cardsHtml + '</div>' +
      '</div>'
    );
  }

  function parseKeywordsInput(rawText) {
    if (S() && typeof S().normalizeWorldBookKeywords === 'function') {
      return S().normalizeWorldBookKeywords(rawText);
    }
    var parts = String(rawText || '').split(/[\n,，、]+/);
    var seen = {};
    var out = [];
    for (var i = 0; i < parts.length; i++) {
      var k = parts[i].trim();
      if (!k || seen[k]) continue;
      seen[k] = true;
      out.push(k);
    }
    return out;
  }

  function openWorldBookEntryModal(book, existingEntry) {
    if (!book || !book.id) return;
    var isEdit = !!(existingEntry && existingEntry.id);
    var initName = isEdit ? String(existingEntry.comment || existingEntry.name || '') : '';
    var initContent = isEdit ? String(existingEntry.content || '') : '';
    var initEnabled = isEdit ? (existingEntry.disable !== true) : true;
    var initConstant = isEdit ? (existingEntry.constant === true) : false;
    var initKeys = isEdit && Array.isArray(existingEntry.key) ? existingEntry.key.join(', ') : '';
    var initOrder = isEdit && Number.isFinite(Number(existingEntry.order)) ? Math.round(Number(existingEntry.order)) : 100;

    var bodyHtml =
      '<div class="aiw-field-group">' +
        '<label class="aiw-field-label" for="aiw-wbe-name-input">词条名称</label>' +
        '<input type="text" class="aiw-field-input" id="aiw-wbe-name-input" maxlength="120" placeholder="例如：银月议会" value="' + escapeHtml(initName) + '">' +
      '</div>' +

      '<div class="aiw-wbe-switch-row">' +
        '<div class="aiw-wbe-switch-col">' +
          '<div class="aiw-wbe-switch-title">启用词条</div>' +
          '<div class="aiw-wbe-switch-desc">关闭后保留内容，但不参与触发</div>' +
        '</div>' +
        '<label class="aiw-switch">' +
          '<input type="checkbox" id="aiw-wbe-enabled-toggle"' + (initEnabled ? ' checked' : '') + '>' +
          '<span class="aiw-switch-track"></span>' +
        '</label>' +
      '</div>' +

      '<div class="aiw-field-group" style="margin-top:12px;">' +
        '<div class="aiw-field-label">触发方式</div>' +
        '<div class="aiw-wbe-mode-grid" role="radiogroup" aria-label="触发方式">' +
          '<label class="aiw-wbe-mode-card' + (!initConstant ? ' is-active' : '') + '">' +
            '<input type="radio" name="aiw-wbe-trigger-mode" value="keyword"' + (!initConstant ? ' checked' : '') + '>' +
            '<span class="aiw-wbe-mode-title">关键词触发</span>' +
            '<span class="aiw-wbe-mode-desc">命中关键词时生效</span>' +
          '</label>' +
          '<label class="aiw-wbe-mode-card' + (initConstant ? ' is-active' : '') + '">' +
            '<input type="radio" name="aiw-wbe-trigger-mode" value="constant"' + (initConstant ? ' checked' : '') + '>' +
            '<span class="aiw-wbe-mode-title">常驻触发</span>' +
            '<span class="aiw-wbe-mode-desc">始终生效，无需关键词</span>' +
          '</label>' +
        '</div>' +
      '</div>' +

      '<div class="aiw-field-group" id="aiw-wbe-keywords-group" style="margin-top:12px;' + (initConstant ? 'display:none;' : '') + '">' +
        '<label class="aiw-field-label" for="aiw-wbe-keywords-input">关键词</label>' +
        '<input type="text" class="aiw-field-input" id="aiw-wbe-keywords-input" placeholder="多个关键词用逗号分隔，例如：银月议会, 白塔" value="' + escapeHtml(initKeys) + '">' +
        '<div class="aiw-ss-field-hint">支持中英文逗号或顿号分隔多个关键词</div>' +
      '</div>' +

      '<div class="aiw-field-group" style="margin-top:12px;">' +
        '<label class="aiw-field-label" for="aiw-wbe-order-input">触发优先级</label>' +
        '<input type="number" inputmode="numeric" class="aiw-field-input" id="aiw-wbe-order-input" placeholder="100" value="' + escapeHtml(String(initOrder)) + '">' +
        '<div class="aiw-ss-field-hint">数字优先级，默认 100</div>' +
      '</div>' +

      '<div class="aiw-field-group" style="margin-top:12px;">' +
        '<label class="aiw-field-label" for="aiw-wbe-content-input">词条内容</label>' +
        '<textarea class="aiw-field-textarea" id="aiw-wbe-content-input" rows="5" placeholder="输入该词条的详细设定、背景说明或人物资料...">' + escapeHtml(initContent) + '</textarea>' +
      '</div>';

    var footerHtml =
      '<button type="button" class="aiw-st-btn-secondary" id="aiw-wbe-modal-cancel">取消</button>' +
      '<button type="button" class="aiw-st-btn-primary" id="aiw-wbe-modal-save">' + (isEdit ? '保存修改' : '保存词条') + '</button>';

    var modal = showCustomModal(isEdit ? '编辑词条' : '新建词条', bodyHtml, footerHtml);
    if (!modal) return;

    var nameInput = modal.querySelector('#aiw-wbe-name-input');
    var enabledToggle = modal.querySelector('#aiw-wbe-enabled-toggle');
    var keywordsGroup = modal.querySelector('#aiw-wbe-keywords-group');
    var keywordsInput = modal.querySelector('#aiw-wbe-keywords-input');
    var orderInput = modal.querySelector('#aiw-wbe-order-input');
    var contentInput = modal.querySelector('#aiw-wbe-content-input');
    var modeRadios = modal.querySelectorAll('input[name="aiw-wbe-trigger-mode"]');

    if (nameInput) {
      setTimeout(function() { nameInput.focus(); }, 60);
    }

    modeRadios.forEach(function(radio) {
      radio.addEventListener('change', function() {
        var isConst = radio.value === 'constant' && radio.checked;
        modal.querySelectorAll('.aiw-wbe-mode-card').forEach(function(card) {
          var r = card.querySelector('input[type="radio"]');
          card.classList.toggle('is-active', !!(r && r.checked));
        });
        if (keywordsGroup) {
          keywordsGroup.style.display = isConst ? 'none' : '';
        }
      });
    });

    var cancelBtn = modal.querySelector('#aiw-wbe-modal-cancel');
    if (cancelBtn) cancelBtn.addEventListener('click', closeModalOverlay);

    var saveBtn = modal.querySelector('#aiw-wbe-modal-save');
    if (saveBtn) {
      saveBtn.addEventListener('click', async function() {
        var nameVal = nameInput ? String(nameInput.value || '').trim() : '';
        var contentVal = contentInput ? String(contentInput.value || '').replace(/\r\n/g, '\n').trim() : '';
        var isEnabledVal = enabledToggle ? !!enabledToggle.checked : true;
        var checkedModeEl = modal.querySelector('input[name="aiw-wbe-trigger-mode"]:checked');
        var isConstantVal = !!(checkedModeEl && checkedModeEl.value === 'constant');
        var keywordsVal = parseKeywordsInput(keywordsInput ? keywordsInput.value : '');
        var rawOrderStr = orderInput ? String(orderInput.value || '').trim() : '';
        var orderVal = rawOrderStr === '' ? 100 : Number(rawOrderStr);

        if (!nameVal) {
          notifyToast('请输入词条名称');
          if (nameInput) nameInput.focus();
          return;
        }
        if (!Number.isFinite(orderVal)) {
          notifyToast('触发优先级必须为有效数字');
          if (orderInput) orderInput.focus();
          return;
        }
        if (!contentVal) {
          notifyToast('请输入词条内容');
          if (contentInput) contentInput.focus();
          return;
        }
        var store = S();
        if (!store) return;
        var payload = {
          comment: nameVal,
          content: contentVal,
          disable: !isEnabledVal,
          constant: isConstantVal,
          key: keywordsVal,
          order: Math.round(orderVal)
        };
        try {
          if (isEdit && typeof store.updateWorldBookEntry === 'function') {
            await store.updateWorldBookEntry(book.id, existingEntry.id, payload);
          } else if (typeof store.createWorldBookEntry === 'function') {
            await store.createWorldBookEntry(book.id, payload);
          }
          _ctx.worldbooks = typeof store.listWorldBooks === 'function' ? await store.listWorldBooks() : [];
          closeModalOverlay();
          notifyWorkspaceStateChanged();
          dispatchWorldBookUpdated({ action: isEdit ? 'entry_update' : 'entry_create', bookId: book.id, entryId: isEdit ? existingEntry.id : '' });
          renderCurrentView();
          notifyToast(isEdit ? '已保存词条修改' : '已新建词条');
        } catch (_) {
          notifyToast(isEdit ? '保存词条失败，请稍后重试' : '新建词条失败，请稍后重试');
        }
      });
    }
  }

  function bindWorldBookEntriesEvents(layer) {
    var book = getActiveWorldBook();
    if (!book) return;

    var newBtn = layer.querySelector('#aiw-wbe-new-btn');
    var emptyCreateBtn = layer.querySelector('#aiw-wbe-empty-create');
    if (newBtn) {
      newBtn.addEventListener('click', function() {
        openWorldBookEntryModal(book, null);
      });
    }
    if (emptyCreateBtn) {
      emptyCreateBtn.addEventListener('click', function() {
        openWorldBookEntryModal(book, null);
      });
    }

    layer.querySelectorAll('[data-wbe-toggle]').forEach(function(input) {
      input.addEventListener('change', async function() {
        var entryId = input.getAttribute('data-wbe-toggle');
        var nextEnabled = !!input.checked;
        var store = S();
        if (!store || typeof store.updateWorldBookEntry !== 'function') return;
        try {
          await store.updateWorldBookEntry(book.id, entryId, { disable: !nextEnabled });
          _ctx.worldbooks = typeof store.listWorldBooks === 'function' ? await store.listWorldBooks() : [];
          notifyWorkspaceStateChanged();
          dispatchWorldBookUpdated({ action: 'entry_toggle', bookId: book.id, entryId: entryId, enabled: nextEnabled });
          renderCurrentView();
          notifyToast(nextEnabled ? '已启用词条' : '已停用词条');
        } catch (_) {
          input.checked = !nextEnabled;
          notifyToast('更新词条状态失败，请稍后重试');
        }
      });
    });

    layer.querySelectorAll('[data-wbe-act]').forEach(function(btn) {
      btn.addEventListener('click', function() {
        var act = btn.getAttribute('data-wbe-act');
        var entryId = btn.getAttribute('data-wbe-id');
        var entries = Array.isArray(book.entries) ? book.entries : [];
        var entry = entries.find(function(item) { return item && item.id === entryId; });
        if (!entry) return;

        if (act === 'edit') {
          openWorldBookEntryModal(book, entry);
        } else if (act === 'delete') {
          showConfirmModal(
            '删除词条',
            '确定要删除词条「' + (entry.comment || entry.name || '未命名词条') + '」吗？删除后将无法恢复。',
            '确认删除',
            true,
            async function() {
              var store = S();
              if (!store || typeof store.deleteWorldBookEntry !== 'function') return;
              try {
                await store.deleteWorldBookEntry(book.id, entry.id);
                _ctx.worldbooks = typeof store.listWorldBooks === 'function' ? await store.listWorldBooks() : [];
                notifyWorkspaceStateChanged();
                dispatchWorldBookUpdated({ action: 'entry_delete', bookId: book.id, entryId: entry.id });
                renderCurrentView();
                notifyToast('已删除词条');
              } catch (_) {
                notifyToast('删除词条失败，请稍后重试');
              }
            }
          );
        }
      });
    });
  }

  // ===== 视图 8：我的收藏中心 =====
  function formatFavoriteTime(ts) {
    var n = Number(ts) || 0;
    if (!n) return '';
    var d = new Date(n);
    if (isNaN(d.getTime())) return '';
    return d.getFullYear() + '-' +
      String(d.getMonth() + 1).padStart(2, '0') + '-' +
      String(d.getDate()).padStart(2, '0') + ' ' +
      String(d.getHours()).padStart(2, '0') + ':' +
      String(d.getMinutes()).padStart(2, '0');
  }

  function getFilteredFavorites() {
    var list = Array.isArray(_ctx.favorites) ? _ctx.favorites : [];
    var roleFilter = _ctx.favoritesRoleFilter || 'all';
    var q = String(_ctx.favoritesSearchQuery || '').trim().toLowerCase();
    var chatMap = {};
    (_ctx.chats || []).forEach(function(c) {
      if (c && c.id) chatMap[c.id] = c;
    });
    return list.filter(function(item) {
      if (!item) return false;
      if (roleFilter === 'assistant' && item.role !== 'assistant') return false;
      if (roleFilter === 'user' && item.role !== 'user') return false;
      if (!q) return true;
      var liveChat = item.chatId ? chatMap[item.chatId] : null;
      var sourceTitle = (liveChat && liveChat.title) || item.chatTitle || '';
      return String(item.content || '').toLowerCase().indexOf(q) !== -1 ||
        sourceTitle.toLowerCase().indexOf(q) !== -1 ||
        String(item.model || '').toLowerCase().indexOf(q) !== -1;
    });
  }

  function renderFavoritesListCardsHtml(filtered) {
    var allList = Array.isArray(_ctx.favorites) ? _ctx.favorites : [];
    if (!allList.length) {
      return (
        '<div class="aiw-fav-empty">' +
          '<div class="aiw-fav-empty-icon"><i class="fa-regular fa-star"></i></div>' +
          '<div class="aiw-fav-empty-title">还没有收藏消息</div>' +
          '<div class="aiw-fav-empty-desc">在聊天中点击任意消息的「⋯」菜单并选择「添加收藏」，即可把重要内容集中保存到这里。</div>' +
        '</div>'
      );
    }
    if (!filtered.length) {
      return (
        '<div class="aiw-fav-empty">' +
          '<div class="aiw-fav-empty-title">未找到匹配的收藏</div>' +
          '<div class="aiw-fav-empty-desc">尝试更换搜索关键词或切换筛选标签。</div>' +
          '<button type="button" class="aiw-st-btn-secondary aiw-st-btn-sm" id="aiw-fav-reset-filter">清空筛选条件</button>' +
        '</div>'
      );
    }
    var chatMap = {};
    (_ctx.chats || []).forEach(function(c) {
      if (c && c.id) chatMap[c.id] = c;
    });
    return filtered.map(function(item) {
      var liveChat = item.chatId ? chatMap[item.chatId] : null;
      var sourceTitle = (liveChat && liveChat.title) || item.chatTitle || '未知对话';
      var chatMissing = item.chatId && !liveChat;
      var roleLabel = item.role === 'user' ? '我的消息' : '知屿回复';
      var roleCls = item.role === 'user' ? 'is-user' : 'is-assistant';
      var timeText = formatFavoriteTime(item.createdAt || item.messageCreatedAt);
      var rawContent = String(item.content || '');
      var previewText = rawContent.length > 360 ? (rawContent.slice(0, 360) + '…') : rawContent;

      return (
        '<div class="aiw-fav-card" data-fav-id="' + escapeHtml(item.id) + '">' +
          '<div class="aiw-fav-card-head">' +
            '<span class="aiw-fav-role-tag ' + roleCls + '">' + escapeHtml(roleLabel) + '</span>' +
            '<span class="aiw-fav-source" title="' + escapeHtml(sourceTitle) + '">' +
              '<i class="fa-regular fa-comment-dots"></i> ' + escapeHtml(sourceTitle) +
              (chatMissing ? ' <span class="aiw-fav-missing-tag">(原对话已删除)</span>' : '') +
            '</span>' +
            (timeText ? '<span class="aiw-fav-time">' + escapeHtml(timeText) + '</span>' : '') +
          '</div>' +
          '<div class="aiw-fav-card-body" data-fav-jump="' + escapeHtml(item.id) + '" role="button" tabindex="0" title="点击跳转原聊天并定位消息">' +
            escapeHtml(previewText) +
          '</div>' +
          '<div class="aiw-fav-card-foot">' +
            '<button type="button" class="aiw-fav-act-btn is-jump" data-fav-jump="' + escapeHtml(item.id) + '">' +
              '<i class="fa-solid fa-location-crosshairs"></i> 定位原消息' +
            '</button>' +
            '<button type="button" class="aiw-fav-act-btn" data-fav-copy="' + escapeHtml(item.id) + '">' +
              '<i class="fa-regular fa-copy"></i> 复制' +
            '</button>' +
            '<button type="button" class="aiw-fav-act-btn is-danger" data-fav-remove="' + escapeHtml(item.id) + '">' +
              '<i class="fa-solid fa-star"></i> 取消收藏' +
            '</button>' +
          '</div>' +
        '</div>'
      );
    }).join('');
  }

  function renderFavoritesHtml() {
    var allList = Array.isArray(_ctx.favorites) ? _ctx.favorites : [];
    var filtered = getFilteredFavorites();
    var aiCount = allList.filter(function(it) { return it && it.role === 'assistant'; }).length;
    var userCount = allList.filter(function(it) { return it && it.role === 'user'; }).length;
    var filter = _ctx.favoritesRoleFilter || 'all';
    var q = _ctx.favoritesSearchQuery || '';

    return (
      '<div class="aiw-st-topbar">' +
        '<button type="button" class="aiw-circle-btn" id="aiw-st-sub-back" aria-label="返回设置">' +
          '<i class="fa-solid fa-arrow-left"></i>' +
        '</button>' +
        '<div class="aiw-st-topbar-title">我的收藏</div>' +
        '<div class="aiw-st-topbar-spacer"></div>' +
      '</div>' +

      '<div class="aiw-st-scroll">' +
        '<div class="aiw-fav-toolbar">' +
          '<div class="aiw-fav-search-wrap">' +
            '<i class="fa-solid fa-magnifying-glass"></i>' +
            '<input type="search" class="aiw-fav-search-input" id="aiw-fav-search-input" value="' + escapeHtml(q) + '" placeholder="搜索收藏内容或来源对话...">' +
            '<button type="button" class="aiw-fav-search-clear" id="aiw-fav-search-clear" aria-label="清空搜索"' + (q ? '' : ' hidden') + '><i class="fa-solid fa-xmark"></i></button>' +
          '</div>' +
          '<div class="aiw-fav-filter-row">' +
            '<button type="button" class="aiw-fav-filter-pill' + (filter === 'all' ? ' is-active' : '') + '" data-fav-role="all">全部 (' + allList.length + ')</button>' +
            '<button type="button" class="aiw-fav-filter-pill' + (filter === 'assistant' ? ' is-active' : '') + '" data-fav-role="assistant">AI 回复 (' + aiCount + ')</button>' +
            '<button type="button" class="aiw-fav-filter-pill' + (filter === 'user' ? ' is-active' : '') + '" data-fav-role="user">我的消息 (' + userCount + ')</button>' +
          '</div>' +
        '</div>' +
        '<div class="aiw-fav-list" id="aiw-fav-list">' +
          renderFavoritesListCardsHtml(filtered) +
        '</div>' +
      '</div>'
    );
  }

  function bindFavoritesItemEvents(layer) {
    var listEl = layer.querySelector('#aiw-fav-list');
    if (!listEl) return;

    var resetBtn = listEl.querySelector('#aiw-fav-reset-filter');
    if (resetBtn) {
      resetBtn.addEventListener('click', function() {
        _ctx.favoritesSearchQuery = '';
        _ctx.favoritesRoleFilter = 'all';
        renderCurrentView();
      });
    }

    listEl.querySelectorAll('[data-fav-jump]').forEach(function(el) {
      var handler = async function() {
        var favId = el.getAttribute('data-fav-jump');
        var target = (_ctx.favorites || []).find(function(it) { return it && it.id === favId; });
        if (!target) return;
        if (typeof _ctx.onNavigateToChatMessage === 'function') {
          await _ctx.onNavigateToChatMessage(target);
        } else {
          notifyToast('暂无法跳转到原对话');
        }
      };
      el.addEventListener('click', handler);
      if (el.getAttribute('role') === 'button') {
        el.addEventListener('keydown', function(e) {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            handler();
          }
        });
      }
    });

    listEl.querySelectorAll('[data-fav-copy]').forEach(function(btn) {
      btn.addEventListener('click', function(e) {
        e.stopPropagation();
        var favId = btn.getAttribute('data-fav-copy');
        var target = (_ctx.favorites || []).find(function(it) { return it && it.id === favId; });
        if (target) copyTextSafely(target.content || '');
      });
    });

    listEl.querySelectorAll('[data-fav-remove]').forEach(function(btn) {
      btn.addEventListener('click', async function(e) {
        e.stopPropagation();
        var favId = btn.getAttribute('data-fav-remove');
        var store = S();
        if (!store || typeof store.removeFavoriteById !== 'function') return;
        var res = await store.removeFavoriteById(favId);
        _ctx.favorites = res.favorites || [];
        notifyWorkspaceStateChanged();
        renderCurrentView();
        notifyToast('已取消收藏');
      });
    });
  }

  function bindFavoritesEvents(layer) {
    var searchEl = layer.querySelector('#aiw-fav-search-input');
    var clearBtn = layer.querySelector('#aiw-fav-search-clear');

    function refreshListOnly() {
      var listEl = layer.querySelector('#aiw-fav-list');
      if (!listEl) return;
      listEl.innerHTML = renderFavoritesListCardsHtml(getFilteredFavorites());
      bindFavoritesItemEvents(layer);
    }

    if (searchEl) {
      searchEl.addEventListener('input', function() {
        _ctx.favoritesSearchQuery = searchEl.value || '';
        if (clearBtn) clearBtn.hidden = !_ctx.favoritesSearchQuery;
        refreshListOnly();
      });
    }
    if (clearBtn) {
      clearBtn.addEventListener('click', function() {
        _ctx.favoritesSearchQuery = '';
        renderCurrentView();
      });
    }

    layer.querySelectorAll('[data-fav-role]').forEach(function(btn) {
      btn.addEventListener('click', function() {
        _ctx.favoritesRoleFilter = btn.getAttribute('data-fav-role') || 'all';
        renderCurrentView();
      });
    });

    bindFavoritesItemEvents(layer);
  }

  function loadZhiyuPromptPresets(options) {
    var opts = options && typeof options === 'object' ? options : {};
    _ctx.zhiyuPromptPresetsEpoch = (_ctx.zhiyuPromptPresetsEpoch || 0) + 1;
    var reqEpoch = _ctx.zhiyuPromptPresetsEpoch;
    var store = S();

    if (!store || typeof store.listZhiyuPromptPresets !== 'function') {
      _ctx.zhiyuPromptPresetsStatus = 'error';
      _ctx.zhiyuPromptPresetsError = '预设存储接口暂不可用，请刷新页面后重试。';
      if (!opts.skipInitialRender && (_ctx.viewStack[_ctx.viewStack.length - 1] || '') === 'zhiyu-presets') {
        renderCurrentView();
      }
      return;
    }

    _ctx.zhiyuPromptPresetsStatus = 'loading';
    _ctx.zhiyuPromptPresetsError = '';
    if (!opts.skipInitialRender && (_ctx.viewStack[_ctx.viewStack.length - 1] || '') === 'zhiyu-presets') {
      renderCurrentView();
    }

    Promise.resolve().then(function() {
      return store.listZhiyuPromptPresets();
    }).then(function(list) {
      if (reqEpoch !== _ctx.zhiyuPromptPresetsEpoch) return;
      if (!Array.isArray(list) || !list.length) {
        _ctx.zhiyuPromptPresetsStatus = 'error';
        _ctx.zhiyuPromptPresetsError = '预设列表数据异常，未能获取到有效预设。';
      } else {
        _ctx.zhiyuPromptPresets = list;
        _ctx.zhiyuPromptPresetsStatus = 'ready';
        _ctx.zhiyuPromptPresetsError = '';
      }
      if ((_ctx.viewStack[_ctx.viewStack.length - 1] || '') === 'zhiyu-presets') {
        renderCurrentView();
      }
    }).catch(function(err) {
      if (reqEpoch !== _ctx.zhiyuPromptPresetsEpoch) return;
      console.warn('[ZhiyuPreset] load list failed:', err);
      _ctx.zhiyuPromptPresetsStatus = 'error';
      _ctx.zhiyuPromptPresetsError = (err && err.message)
        ? String(err.message)
        : '读取预设列表失败，请稍后重试。';
      if ((_ctx.viewStack[_ctx.viewStack.length - 1] || '') === 'zhiyu-presets') {
        renderCurrentView();
      }
    });
  }

  function renderZhiyuPresetListCardHtml(preset) {
    if (!preset) return '';
    var isBuiltin = preset.type === 'builtin' || preset.isBuiltin === true;
    var isActive = !!preset.isActive;
    var nameText = String(preset.name || (isBuiltin ? '默认知屿预设' : '未命名预设'));
    var descText = String(preset.description || '').trim();
    var descHtml = descText
      ? '<div class="aiw-dream-active-preset-desc">' + escapeHtml(descText) + '</div>'
      : '<div class="aiw-dream-active-preset-desc is-empty">暂无简介</div>';
    var statusHtml = isActive
      ? '<span class="aiw-dream-active-preset-status">使用中</span>'
      : '';
    var typeTagHtml = isBuiltin
      ? '<span class="aiw-dream-preset-type-tag">内置预设</span>'
      : '<span class="aiw-dream-preset-type-tag is-custom">自定义预设</span>';
    var iconClass = isBuiltin ? 'fa-solid fa-sliders' : 'fa-solid fa-wand-magic-sparkles';

    return (
      '<button type="button" class="aiw-st-card aiw-st-pad aiw-dream-preset-item-card" data-zhiyu-preset-id="' + escapeHtml(String(preset.id || '')) + '">' +
        '<div class="aiw-dream-preset-item-main">' +
          '<span class="aiw-dream-active-preset-icon" aria-hidden="true"><i class="' + iconClass + '"></i></span>' +
          '<div class="aiw-dream-preset-item-info">' +
            '<div class="aiw-dream-active-preset-title-row">' +
              '<span class="aiw-dream-active-preset-name">' + escapeHtml(nameText) + '</span>' +
              statusHtml +
              typeTagHtml +
            '</div>' +
            descHtml +
          '</div>' +
        '</div>' +
        '<span class="aiw-dream-preset-item-arrow" aria-hidden="true"><i class="fa-solid fa-angle-right"></i></span>' +
      '</button>'
    );
  }

  function renderZhiyuPresetsCenterHtml() {
    var listHtml = '';
    if (_ctx.zhiyuPromptPresetsStatus === 'error') {
      listHtml =
        '<div class="aiw-st-card aiw-st-pad aiw-dream-preset-center-empty" role="alert">' +
          '<span class="aiw-dream-preset-center-icon" aria-hidden="true"><i class="fa-solid fa-circle-exclamation"></i></span>' +
          '<div class="aiw-dream-preset-center-slogan">预设列表读取失败</div>' +
          '<div class="aiw-dream-active-preset-desc">' + escapeHtml(_ctx.zhiyuPromptPresetsError || '读取本地预设数据失败，请稍后重试。') + '</div>' +
          '<button type="button" class="aiw-st-btn-secondary" id="aiw-zhiyu-preset-retry-btn">重新加载</button>' +
        '</div>';
    } else if (_ctx.zhiyuPromptPresetsStatus === 'ready' && Array.isArray(_ctx.zhiyuPromptPresets) && _ctx.zhiyuPromptPresets.length > 0) {
      listHtml = _ctx.zhiyuPromptPresets.map(renderZhiyuPresetListCardHtml).join('');
    } else {
      listHtml =
        '<div class="aiw-st-card aiw-st-pad aiw-dream-preset-center-empty">' +
          '<div class="aiw-dream-preset-center-slogan">正在加载预设列表…</div>' +
        '</div>';
    }

    return (
      '<div class="aiw-st-topbar">' +
        '<button type="button" class="aiw-circle-btn" id="aiw-st-sub-back" aria-label="返回设置">' +
          '<i class="fa-solid fa-arrow-left"></i>' +
        '</button>' +
        '<div class="aiw-st-topbar-title">预设中心</div>' +
        '<div class="aiw-st-topbar-spacer"></div>' +
      '</div>' +
      '<div class="aiw-st-scroll">' +
        '<div class="aiw-dream-preset-center-intro">为每一次对话，定制独一无二的表达与规则。</div>' +
        '<div class="aiw-st-group-title">我的预设</div>' +
        '<div class="aiw-dream-preset-list" id="aiw-zhiyu-preset-list">' +
          listHtml +
        '</div>' +
        '<div class="aiw-dream-preset-create-wrap">' +
          '<button type="button" class="aiw-dream-preset-create-btn" id="aiw-zhiyu-preset-create-btn">' +
            '<span>＋ 创建新预设</span>' +
          '</button>' +
        '</div>' +
      '</div>'
    );
  }

  function bindZhiyuPresetsCenterEvents(layer) {
    if (!layer) return;
    var retryBtn = layer.querySelector('#aiw-zhiyu-preset-retry-btn');
    if (retryBtn) {
      retryBtn.addEventListener('click', function() {
        loadZhiyuPromptPresets();
      });
    }
    var createBtn = layer.querySelector('#aiw-zhiyu-preset-create-btn');
    if (createBtn) {
      createBtn.addEventListener('click', function() {
        pushView('zhiyu-preset-create');
      });
    }
    layer.querySelectorAll('[data-zhiyu-preset-id]').forEach(function(cardBtn) {
      cardBtn.addEventListener('click', function() {
        var targetId = String(cardBtn.getAttribute('data-zhiyu-preset-id') || '').trim();
        if (!targetId) return;
        _ctx.zhiyuSelectedPresetId = targetId;
        pushView('zhiyu-preset-detail');
      });
    });
  }

  var ZHIYU_PRESET_CREATE_NAME_MAX = 30;
  var ZHIYU_PRESET_CREATE_DESC_MAX = 200;

  function validateZhiyuPresetCreateInput(rawName, rawDesc) {
    var name = String(rawName == null ? '' : rawName).trim();
    var description = String(rawDesc == null ? '' : rawDesc).trim();
    if (!name) {
      return {
        valid: false,
        field: 'name',
        code: 'EMPTY_NAME',
        message: '请输入预设名称，不能留空或仅填写空格'
      };
    }
    if (name.length > ZHIYU_PRESET_CREATE_NAME_MAX) {
      return {
        valid: false,
        field: 'name',
        code: 'NAME_TOO_LONG',
        message: '预设名称最多 ' + ZHIYU_PRESET_CREATE_NAME_MAX + ' 个字符'
      };
    }
    if (description.length > ZHIYU_PRESET_CREATE_DESC_MAX) {
      return {
        valid: false,
        field: 'description',
        code: 'DESC_TOO_LONG',
        message: '预设简介最多 ' + ZHIYU_PRESET_CREATE_DESC_MAX + ' 个字符'
      };
    }
    return {
      valid: true,
      name: name,
      description: description
    };
  }

  function hasZhiyuPresetCreateUnsavedChanges(layer) {
    var nameVal = '';
    var descVal = '';
    var nameInput = layer ? layer.querySelector('#aiw-zhiyu-preset-name-input') : null;
    var descInput = layer ? layer.querySelector('#aiw-zhiyu-preset-desc-input') : null;
    if (nameInput || descInput) {
      nameVal = nameInput ? String(nameInput.value || '') : '';
      descVal = descInput ? String(descInput.value || '') : '';
    } else if (_ctx.zhiyuPresetCreateDraft && typeof _ctx.zhiyuPresetCreateDraft === 'object') {
      nameVal = String(_ctx.zhiyuPresetCreateDraft.name || '');
      descVal = String(_ctx.zhiyuPresetCreateDraft.description || '');
    }
    return nameVal.length > 0 || descVal.length > 0;
  }

  function renderZhiyuPresetCreateHtml() {
    var draft = _ctx.zhiyuPresetCreateDraft && typeof _ctx.zhiyuPresetCreateDraft === 'object'
      ? _ctx.zhiyuPresetCreateDraft
      : { name: '', description: '' };
    var initName = String(draft.name == null ? '' : draft.name).slice(0, ZHIYU_PRESET_CREATE_NAME_MAX);
    var initDesc = String(draft.description == null ? '' : draft.description).slice(0, ZHIYU_PRESET_CREATE_DESC_MAX);
    var initValid = validateZhiyuPresetCreateInput(initName, initDesc).valid;
    var isCreating = !!_ctx.zhiyuPresetCreating;
    var submitDisabled = isCreating || !initValid;
    var submitText = isCreating ? '正在创建…' : '创建预设';

    return (
      '<div class="aiw-st-topbar">' +
        '<button type="button" class="aiw-circle-btn" id="aiw-zhiyu-preset-create-back" aria-label="返回预设中心">' +
          '<i class="fa-solid fa-arrow-left"></i>' +
        '</button>' +
        '<div class="aiw-st-topbar-title">创建预设</div>' +
        '<div class="aiw-st-topbar-spacer"></div>' +
      '</div>' +
      '<div class="aiw-st-scroll">' +
        '<div id="aiw-zhiyu-preset-create-wrap">' +
          '<form class="aiw-dream-preset-create-form" id="aiw-zhiyu-preset-create-form" novalidate>' +
            '<div class="aiw-st-card aiw-st-pad aiw-dream-preset-form-card">' +
              '<div class="aiw-dream-preset-field">' +
                '<div class="aiw-dream-preset-label-row">' +
                  '<label class="aiw-dream-preset-label" for="aiw-zhiyu-preset-name-input">' +
                    '预设名称 <span class="aiw-dream-preset-required" aria-hidden="true">*</span>' +
                  '</label>' +
                  '<span class="aiw-dream-preset-counter" id="aiw-zhiyu-preset-name-count">' + initName.length + ' / ' + ZHIYU_PRESET_CREATE_NAME_MAX + '</span>' +
                '</div>' +
                '<input type="text" class="aiw-field-input aiw-dream-preset-input" id="aiw-zhiyu-preset-name-input" maxlength="' + ZHIYU_PRESET_CREATE_NAME_MAX + '" autocomplete="off" placeholder="给你的预设起个名字" value="' + escapeHtml(initName) + '" />' +
                '<div class="aiw-dream-preset-error" id="aiw-zhiyu-preset-name-error" role="alert" hidden></div>' +
              '</div>' +
              '<div class="aiw-dream-preset-field">' +
                '<div class="aiw-dream-preset-label-row">' +
                  '<label class="aiw-dream-preset-label" for="aiw-zhiyu-preset-desc-input">' +
                    '预设简介 <span class="aiw-dream-preset-optional">选填</span>' +
                  '</label>' +
                  '<span class="aiw-dream-preset-counter" id="aiw-zhiyu-preset-desc-count">' + initDesc.length + ' / ' + ZHIYU_PRESET_CREATE_DESC_MAX + '</span>' +
                '</div>' +
                '<textarea class="aiw-field-input aiw-dream-preset-textarea" id="aiw-zhiyu-preset-desc-input" maxlength="' + ZHIYU_PRESET_CREATE_DESC_MAX + '" rows="4" placeholder="简单介绍这个预设的风格与特色">' + escapeHtml(initDesc) + '</textarea>' +
                '<div class="aiw-dream-preset-error" id="aiw-zhiyu-preset-desc-error" role="alert" hidden></div>' +
              '</div>' +
              '<div class="aiw-dream-preset-form-error" id="aiw-zhiyu-preset-form-error" role="alert" hidden></div>' +
            '</div>' +
            '<div class="aiw-dream-preset-submit-wrap">' +
              '<button type="submit" class="aiw-dream-preset-submit-btn" id="aiw-zhiyu-preset-submit-btn"' + (submitDisabled ? ' disabled aria-disabled="true"' : '') + '>' + submitText + '</button>' +
            '</div>' +
          '</form>' +
        '</div>' +
      '</div>'
    );
  }

  function bindZhiyuPresetCreateEvents(layer) {
    if (!layer) return;
    var formEl = layer.querySelector('#aiw-zhiyu-preset-create-form');
    var nameInput = layer.querySelector('#aiw-zhiyu-preset-name-input');
    var descInput = layer.querySelector('#aiw-zhiyu-preset-desc-input');
    var nameCountEl = layer.querySelector('#aiw-zhiyu-preset-name-count');
    var descCountEl = layer.querySelector('#aiw-zhiyu-preset-desc-count');
    var nameErrorEl = layer.querySelector('#aiw-zhiyu-preset-name-error');
    var descErrorEl = layer.querySelector('#aiw-zhiyu-preset-desc-error');
    var formErrorEl = layer.querySelector('#aiw-zhiyu-preset-form-error');
    var submitBtn = layer.querySelector('#aiw-zhiyu-preset-submit-btn');
    var backBtn = layer.querySelector('#aiw-zhiyu-preset-create-back');

    function syncSubmitButtonState() {
      if (!submitBtn) return;
      var curName = nameInput ? String(nameInput.value || '') : '';
      var curDesc = descInput ? String(descInput.value || '') : '';
      var isValid = validateZhiyuPresetCreateInput(curName, curDesc).valid;
      var shouldDisable = !!_ctx.zhiyuPresetCreating || !isValid;
      submitBtn.disabled = shouldDisable;
      if (shouldDisable) {
        submitBtn.setAttribute('aria-disabled', 'true');
      } else if (typeof submitBtn.removeAttribute === 'function') {
        submitBtn.removeAttribute('aria-disabled');
      }
      submitBtn.textContent = _ctx.zhiyuPresetCreating ? '正在创建…' : '创建预设';
    }

    function clearNameError() {
      if (nameErrorEl) {
        nameErrorEl.textContent = '';
        nameErrorEl.hidden = true;
      }
      if (nameInput) {
        nameInput.classList.remove('is-invalid');
      }
    }

    function showNameError(msg) {
      if (nameErrorEl) {
        nameErrorEl.textContent = String(msg || '请输入预设名称');
        nameErrorEl.hidden = false;
      }
      if (nameInput) {
        nameInput.classList.add('is-invalid');
      }
    }

    function clearDescError() {
      if (descErrorEl) {
        descErrorEl.textContent = '';
        descErrorEl.hidden = true;
      }
      if (descInput) {
        descInput.classList.remove('is-invalid');
      }
    }

    function showDescError(msg) {
      if (descErrorEl) {
        descErrorEl.textContent = String(msg || '预设简介字数超出限制');
        descErrorEl.hidden = false;
      }
      if (descInput) {
        descInput.classList.add('is-invalid');
      }
    }

    function clearFormError() {
      if (formErrorEl) {
        formErrorEl.textContent = '';
        formErrorEl.hidden = true;
      }
    }

    function showFormError(msg) {
      if (formErrorEl) {
        formErrorEl.textContent = String(msg || '创建预设失败，请稍后重试');
        formErrorEl.hidden = false;
      }
    }

    if (nameInput) {
      nameInput.addEventListener('input', function() {
        var val = String(nameInput.value == null ? '' : nameInput.value);
        if (val.length > ZHIYU_PRESET_CREATE_NAME_MAX) {
          val = val.slice(0, ZHIYU_PRESET_CREATE_NAME_MAX);
          nameInput.value = val;
        }
        _ctx.zhiyuPresetCreateDraft = {
          name: val,
          description: descInput ? String(descInput.value || '') : ''
        };
        if (nameCountEl) {
          nameCountEl.textContent = val.length + ' / ' + ZHIYU_PRESET_CREATE_NAME_MAX;
        }
        clearFormError();
        if (val.length > 0 && !val.trim()) {
          showNameError('请输入预设名称，不能留空或仅填写空格');
        } else {
          clearNameError();
        }
        syncSubmitButtonState();
      });

      nameInput.addEventListener('blur', function() {
        var val = String(nameInput.value == null ? '' : nameInput.value);
        if (!val.trim()) {
          showNameError('请输入预设名称，不能留空或仅填写空格');
        }
        syncSubmitButtonState();
      });
    }

    if (descInput) {
      descInput.addEventListener('input', function() {
        var val = String(descInput.value == null ? '' : descInput.value);
        if (val.length > ZHIYU_PRESET_CREATE_DESC_MAX) {
          val = val.slice(0, ZHIYU_PRESET_CREATE_DESC_MAX);
          descInput.value = val;
        }
        _ctx.zhiyuPresetCreateDraft = {
          name: nameInput ? String(nameInput.value || '') : '',
          description: val
        };
        if (descCountEl) {
          descCountEl.textContent = val.length + ' / ' + ZHIYU_PRESET_CREATE_DESC_MAX;
        }
        clearDescError();
        clearFormError();
        syncSubmitButtonState();
      });
    }

    if (formEl) {
      formEl.addEventListener('submit', function(ev) {
        ev.preventDefault();
        if (_ctx.zhiyuPresetCreating) return;
        clearNameError();
        clearDescError();
        clearFormError();

        var rawName = nameInput ? String(nameInput.value || '') : '';
        var rawDesc = descInput ? String(descInput.value || '') : '';
        var check = validateZhiyuPresetCreateInput(rawName, rawDesc);
        if (!check.valid) {
          if (check.field === 'name') {
            showNameError(check.message);
          } else if (check.field === 'description') {
            showDescError(check.message);
          }
          syncSubmitButtonState();
          return;
        }

        var store = S();
        if (!store || typeof store.createZhiyuPromptPreset !== 'function') {
          var noStoreMsg = '预设存储接口暂不可用，请刷新页面后重试';
          showFormError(noStoreMsg);
          notifyToast(noStoreMsg);
          return;
        }

        var reqEpoch = _ctx.zhiyuPresetCreateEpoch;
        _ctx.zhiyuPresetCreating = true;
        if (nameInput) nameInput.disabled = true;
        if (descInput) descInput.disabled = true;
        syncSubmitButtonState();

        Promise.resolve().then(function() {
          return store.createZhiyuPromptPreset({
            name: check.name,
            description: check.description
          });
        }).then(function(created) {
          if (reqEpoch !== _ctx.zhiyuPresetCreateEpoch) return;
          _ctx.zhiyuPresetCreating = false;
          _ctx.zhiyuPresetCreateDraft = { name: '', description: '' };

          var refreshPromise = (typeof store.listZhiyuPromptPresets === 'function')
            ? Promise.resolve().then(function() { return store.listZhiyuPromptPresets(); })
            : Promise.resolve(null);

          return refreshPromise.then(function(freshList) {
            if (Array.isArray(freshList) && freshList.length > 0) {
              _ctx.zhiyuPromptPresets = freshList;
              _ctx.zhiyuPromptPresetsStatus = 'ready';
              _ctx.zhiyuPromptPresetsError = '';
            }
            dispatchZhiyuPromptPresetUpdated('create', created && created.id, created || null);
            if (reqEpoch !== _ctx.zhiyuPresetCreateEpoch) return;
            notifyToast('已创建预设「' + (created && created.name ? created.name : check.name) + '」');
            if ((_ctx.viewStack[_ctx.viewStack.length - 1] || '') === 'zhiyu-preset-create') {
              popView();
            }
          }).catch(function() {
            if (reqEpoch !== _ctx.zhiyuPresetCreateEpoch) return;
            notifyToast('已创建预设「' + (created && created.name ? created.name : check.name) + '」');
            if ((_ctx.viewStack[_ctx.viewStack.length - 1] || '') === 'zhiyu-preset-create') {
              popView();
              loadZhiyuPromptPresets();
            }
          });
        }).catch(function(err) {
          console.warn('[ZhiyuPreset] create failed:', err);
          if (reqEpoch !== _ctx.zhiyuPresetCreateEpoch) return;
          _ctx.zhiyuPresetCreating = false;
          if (nameInput) nameInput.disabled = false;
          if (descInput) descInput.disabled = false;
          syncSubmitButtonState();

          var errMsg = (err && err.message) ? String(err.message) : '创建预设失败，请稍后重试';
          if (err && (err.code === 'EMPTY_NAME' || err.code === 'NAME_TOO_LONG')) {
            showNameError(errMsg);
          } else if (err && err.code === 'DESC_TOO_LONG') {
            showDescError(errMsg);
          } else {
            showFormError(errMsg);
          }
          notifyToast(errMsg);
        });
      });
    }

    if (backBtn) {
      backBtn.addEventListener('click', function() {
        if (_ctx.zhiyuPresetCreating) return;
        if (hasZhiyuPresetCreateUnsavedChanges(layer)) {
          showConfirmModal(
            '放弃未保存的内容？',
            '当前新建预设尚未保存，离开后填写内容将不会保留。',
            '放弃离开',
            true,
            function() {
              _ctx.zhiyuPresetCreateDraft = { name: '', description: '' };
              popView();
            }
          );
          return;
        }
        _ctx.zhiyuPresetCreateDraft = { name: '', description: '' };
        popView();
      });
    }

    syncSubmitButtonState();
  }

  function loadZhiyuPresetDetail(presetId, options) {
    var opts = options && typeof options === 'object' ? options : {};
    _ctx.zhiyuPresetDetailEpoch = (_ctx.zhiyuPresetDetailEpoch || 0) + 1;
    var reqEpoch = _ctx.zhiyuPresetDetailEpoch;
    var targetId = String(presetId || '').trim();
    _ctx.zhiyuSelectedPresetId = targetId;
    _ctx.zhiyuPresetDetail = null;
    _ctx.zhiyuPresetActivating = false;
    _ctx.zhiyuPresetActivateError = '';

    if (!targetId) {
      _ctx.zhiyuPresetDetailStatus = 'not-found';
      _ctx.zhiyuPresetDetailError = '';
      if (!opts.skipInitialRender && (_ctx.viewStack[_ctx.viewStack.length - 1] || '') === 'zhiyu-preset-detail') {
        renderCurrentView();
      }
      return;
    }

    var store = S();
    if (!store || typeof store.getZhiyuPromptPreset !== 'function') {
      _ctx.zhiyuPresetDetailStatus = 'error';
      _ctx.zhiyuPresetDetailError = '预设存储接口暂不可用，请刷新页面后重试。';
      if (!opts.skipInitialRender && (_ctx.viewStack[_ctx.viewStack.length - 1] || '') === 'zhiyu-preset-detail') {
        renderCurrentView();
      }
      return;
    }

    _ctx.zhiyuPresetDetailStatus = 'loading';
    _ctx.zhiyuPresetDetailError = '';
    if (!opts.skipInitialRender && (_ctx.viewStack[_ctx.viewStack.length - 1] || '') === 'zhiyu-preset-detail') {
      renderCurrentView();
    }

    Promise.resolve().then(function() {
      return store.getZhiyuPromptPreset(targetId);
    }).then(function(foundPreset) {
      if (reqEpoch !== _ctx.zhiyuPresetDetailEpoch) return;
      if ((_ctx.viewStack[_ctx.viewStack.length - 1] || '') !== 'zhiyu-preset-detail') return;
      if (_ctx.zhiyuSelectedPresetId !== targetId) return;

      if (!foundPreset || typeof foundPreset !== 'object') {
        _ctx.zhiyuPresetDetail = null;
        _ctx.zhiyuPresetDetailStatus = 'not-found';
        _ctx.zhiyuPresetDetailError = '';
      } else {
        _ctx.zhiyuPresetDetail = foundPreset;
        _ctx.zhiyuPresetDetailStatus = 'ready';
        _ctx.zhiyuPresetDetailError = '';
      }
      renderCurrentView();
    }).catch(function(err) {
      if (reqEpoch !== _ctx.zhiyuPresetDetailEpoch) return;
      if ((_ctx.viewStack[_ctx.viewStack.length - 1] || '') !== 'zhiyu-preset-detail') return;
      if (_ctx.zhiyuSelectedPresetId !== targetId) return;

      console.warn('[ZhiyuPreset] load detail failed:', err);
      _ctx.zhiyuPresetDetail = null;
      _ctx.zhiyuPresetDetailStatus = 'error';
      _ctx.zhiyuPresetDetailError = (err && err.message)
        ? String(err.message)
        : '读取预设详情失败，请稍后重试。';
      renderCurrentView();
    });
  }

  function renderZhiyuPresetDetailCardHtml(preset) {
    if (!preset) {
      return (
        '<div class="aiw-st-card aiw-st-pad aiw-dream-preset-center-empty">' +
          '<span class="aiw-dream-preset-center-icon" aria-hidden="true"><i class="fa-solid fa-circle-exclamation"></i></span>' +
          '<div class="aiw-dream-preset-center-slogan">未找到该预设信息</div>' +
        '</div>'
      );
    }
    var isBuiltin = preset.type === 'builtin' || preset.isBuiltin === true;
    var isActive = !!preset.isActive;
    var nameText = String(preset.name || (isBuiltin ? '默认知屿预设' : '未命名预设'));
    var descText = String(preset.description || '').trim();
    var iconClass = isBuiltin ? 'fa-solid fa-sliders' : 'fa-solid fa-wand-magic-sparkles';
    var typeTagHtml = isBuiltin
      ? '<span class="aiw-dream-preset-type-tag">内置预设</span>'
      : '<span class="aiw-dream-preset-type-tag is-custom">自定义预设</span>';
    var statusTagHtml = isActive
      ? '<span class="aiw-dream-active-preset-status">使用中</span>'
      : '<span class="aiw-dream-preset-status-inactive">未启用</span>';
    var descHtml = descText
      ? '<div class="aiw-dream-preset-detail-desc">' + escapeHtml(descText) + '</div>'
      : '<div class="aiw-dream-preset-detail-desc is-empty">暂无简介</div>';
    var isActivating = !!_ctx.zhiyuPresetActivating;
    var activateErrText = String(_ctx.zhiyuPresetActivateError || '').trim();
    var activateErrHtml = activateErrText
      ? '<div class="aiw-dream-preset-form-error" id="aiw-zhiyu-preset-activate-error" role="alert">' + escapeHtml(activateErrText) + '</div>'
      : '';
    var useBtnHtml = isActive
      ? (
          '<button type="button" class="aiw-dream-preset-use-btn is-active" id="aiw-zhiyu-preset-use-btn" disabled aria-disabled="true">' +
            '<i class="fa-solid fa-check" aria-hidden="true"></i>' +
            '<span>当前使用中</span>' +
          '</button>'
        )
      : (isActivating
          ? (
              '<button type="button" class="aiw-dream-preset-use-btn" id="aiw-zhiyu-preset-use-btn" disabled aria-disabled="true">' +
                '<i class="fa-solid fa-spinner fa-spin" aria-hidden="true"></i>' +
                '<span>正在切换…</span>' +
              '</button>'
            )
          : (
              '<button type="button" class="aiw-dream-preset-use-btn" id="aiw-zhiyu-preset-use-btn">' +
                '<i class="fa-solid fa-circle-check" aria-hidden="true"></i>' +
                '<span>使用此预设</span>' +
              '</button>'
            ));
    var editorBtnHtml = !isBuiltin
      ? (
          '<button type="button" class="aiw-dream-preset-editor-entry-btn" id="aiw-zhiyu-preset-editor-btn">' +
            '<i class="fa-solid fa-sliders" aria-hidden="true"></i>' +
            '<span>编辑预设内容</span>' +
          '</button>'
        )
      : '';
    var editBtnHtml = !isBuiltin
      ? (
          '<button type="button" class="aiw-dream-preset-edit-btn" id="aiw-zhiyu-preset-edit-btn">' +
            '<i class="fa-regular fa-pen-to-square" aria-hidden="true"></i>' +
            '<span>编辑信息</span>' +
          '</button>'
        )
      : '';

    return (
      '<div class="aiw-st-card aiw-st-pad aiw-dream-preset-detail-card">' +
        '<div class="aiw-dream-preset-detail-header">' +
          '<span class="aiw-dream-active-preset-icon" aria-hidden="true"><i class="' + iconClass + '"></i></span>' +
          '<div class="aiw-dream-preset-detail-heading">' +
            '<div class="aiw-dream-preset-detail-name">' + escapeHtml(nameText) + '</div>' +
            '<div class="aiw-dream-preset-detail-tags">' +
              typeTagHtml +
              statusTagHtml +
            '</div>' +
          '</div>' +
        '</div>' +
        descHtml +
      '</div>' +
      '<div class="aiw-dream-preset-detail-actions">' +
        activateErrHtml +
        useBtnHtml +
        editorBtnHtml +
        editBtnHtml +
      '</div>'
    );
  }

  function syncZhiyuPromptPresetActiveStateInList(activePresetId) {
    var activeId = String(activePresetId || '').trim();
    if (!activeId || !Array.isArray(_ctx.zhiyuPromptPresets)) return;
    _ctx.zhiyuPromptPresets = _ctx.zhiyuPromptPresets.map(function(item) {
      if (!item || typeof item !== 'object') return item;
      return Object.assign({}, item, {
        isActive: String(item.id || '') === activeId
      });
    });
  }

  function activateCurrentZhiyuPreset() {
    if (_ctx.zhiyuPresetActivating) return;
    var detail = _ctx.zhiyuPresetDetail;
    if (!detail || typeof detail !== 'object' || detail.isActive) return;

    var targetId = String(detail.id || '').trim();
    if (!targetId) return;

    var store = S();
    if (!store || typeof store.setZhiyuActivePromptPresetId !== 'function') {
      _ctx.zhiyuPresetActivateError = '预设存储接口暂不可用，请刷新页面后重试。';
      notifyToast(_ctx.zhiyuPresetActivateError);
      if ((_ctx.viewStack[_ctx.viewStack.length - 1] || '') === 'zhiyu-preset-detail') {
        renderCurrentView();
      }
      return;
    }

    var reqEpoch = _ctx.zhiyuPresetDetailEpoch;
    _ctx.zhiyuPresetActivating = true;
    _ctx.zhiyuPresetActivateError = '';
    if ((_ctx.viewStack[_ctx.viewStack.length - 1] || '') === 'zhiyu-preset-detail') {
      renderCurrentView();
    }

    Promise.resolve().then(function() {
      return store.setZhiyuActivePromptPresetId(targetId);
    }).then(function(result) {
      var activeId = (result && result.activePresetId) ? String(result.activePresetId) : targetId;
      syncZhiyuPromptPresetActiveStateInList(activeId);
      dispatchZhiyuPromptPresetUpdated('activate', activeId, (result && result.preset) || null);

      var currentTopView = _ctx.viewStack[_ctx.viewStack.length - 1] || '';
      if (reqEpoch !== _ctx.zhiyuPresetDetailEpoch || currentTopView !== 'zhiyu-preset-detail' || _ctx.zhiyuSelectedPresetId !== targetId) {
        if (currentTopView === 'zhiyu-presets') {
          renderCurrentView();
        }
        return;
      }

      _ctx.zhiyuPresetActivating = false;
      _ctx.zhiyuPresetActivateError = '';
      if (result && result.preset && typeof result.preset === 'object') {
        _ctx.zhiyuPresetDetail = Object.assign({}, result.preset, { isActive: true });
      } else {
        _ctx.zhiyuPresetDetail = Object.assign({}, detail, { isActive: true });
      }
      renderCurrentView();
      notifyToast('已切换知屿预设');
    }).catch(function(err) {
      console.warn('[ZhiyuPreset] activate failed:', err);
      var currentTopView = _ctx.viewStack[_ctx.viewStack.length - 1] || '';
      if (reqEpoch !== _ctx.zhiyuPresetDetailEpoch || currentTopView !== 'zhiyu-preset-detail' || _ctx.zhiyuSelectedPresetId !== targetId) {
        return;
      }
      _ctx.zhiyuPresetActivating = false;
      _ctx.zhiyuPresetActivateError = (err && err.message)
        ? String(err.message)
        : '切换预设失败，请稍后重试。';
      renderCurrentView();
      notifyToast(_ctx.zhiyuPresetActivateError);
    });
  }

  function renderZhiyuPresetDetailHtml() {
    var bodyHtml = '';
    if (_ctx.zhiyuPresetDetailStatus === 'error') {
      bodyHtml =
        '<div class="aiw-st-card aiw-st-pad aiw-dream-preset-center-empty" role="alert">' +
          '<span class="aiw-dream-preset-center-icon" aria-hidden="true"><i class="fa-solid fa-circle-exclamation"></i></span>' +
          '<div class="aiw-dream-preset-center-slogan">预设详情读取失败</div>' +
          '<div class="aiw-dream-active-preset-desc">' + escapeHtml(_ctx.zhiyuPresetDetailError || '读取本地预设详情失败，请稍后重试。') + '</div>' +
          '<button type="button" class="aiw-st-btn-secondary" id="aiw-zhiyu-preset-detail-retry-btn">重新加载</button>' +
        '</div>';
    } else if (_ctx.zhiyuPresetDetailStatus === 'not-found') {
      bodyHtml = renderZhiyuPresetDetailCardHtml(null);
    } else if (_ctx.zhiyuPresetDetailStatus === 'ready' && _ctx.zhiyuPresetDetail) {
      bodyHtml = renderZhiyuPresetDetailCardHtml(_ctx.zhiyuPresetDetail);
    } else {
      bodyHtml =
        '<div class="aiw-st-card aiw-st-pad aiw-dream-preset-center-empty">' +
          '<div class="aiw-dream-preset-center-slogan">正在加载预设详情…</div>' +
        '</div>';
    }

    return (
      '<div class="aiw-st-topbar">' +
        '<button type="button" class="aiw-circle-btn" id="aiw-st-sub-back" aria-label="返回预设中心">' +
          '<i class="fa-solid fa-arrow-left"></i>' +
        '</button>' +
        '<div class="aiw-st-topbar-title">预设详情</div>' +
        '<div class="aiw-st-topbar-spacer"></div>' +
      '</div>' +
      '<div class="aiw-st-scroll">' +
        '<div id="aiw-zhiyu-preset-detail-wrap">' +
          bodyHtml +
        '</div>' +
      '</div>'
    );
  }

  function bindZhiyuPresetDetailEvents(layer) {
    if (!layer) return;
    var retryBtn = layer.querySelector('#aiw-zhiyu-preset-detail-retry-btn');
    if (retryBtn) {
      retryBtn.addEventListener('click', function() {
        loadZhiyuPresetDetail(_ctx.zhiyuSelectedPresetId);
      });
    }
    var useBtn = layer.querySelector('#aiw-zhiyu-preset-use-btn');
    if (useBtn && !useBtn.disabled) {
      useBtn.addEventListener('click', function() {
        activateCurrentZhiyuPreset();
      });
    }
    var editorBtn = layer.querySelector('#aiw-zhiyu-preset-editor-btn');
    if (editorBtn && !editorBtn.disabled) {
      editorBtn.addEventListener('click', function() {
        var detail = _ctx.zhiyuPresetDetail;
        if (!detail || detail.type === 'builtin' || detail.isBuiltin === true) {
          notifyToast('内置默认预设不支持编辑');
          return;
        }
        var targetId = String(detail.id || '').trim();
        if (!targetId) return;
        _ctx.zhiyuEditorPresetId = targetId;
        _ctx.zhiyuEditorInitialMode = 'simple';
        _ctx.zhiyuEditorModuleId = '';
        _ctx.zhiyuEditorEntryId = '';
        _ctx.zhiyuEditorHighlightEntryId = '';
        _ctx.zhiyuEditorDeletedUndoPayload = null;
        pushView('zhiyu-preset-editor');
      });
    }
    var editBtn = layer.querySelector('#aiw-zhiyu-preset-edit-btn');
    if (editBtn && !editBtn.disabled) {
      editBtn.addEventListener('click', function() {
        var detail = _ctx.zhiyuPresetDetail;
        if (!detail || detail.type === 'builtin' || detail.isBuiltin === true) {
          notifyToast('内置默认预设不支持编辑');
          return;
        }
        var targetId = String(detail.id || '').trim();
        if (!targetId) return;
        _ctx.zhiyuEditInfoPresetId = targetId;
        pushView('zhiyu-preset-edit-info');
      });
    }
  }

  function loadZhiyuPresetForEditInfo(presetId, options) {
    var opts = options && typeof options === 'object' ? options : {};
    _ctx.zhiyuEditInfoEpoch = (_ctx.zhiyuEditInfoEpoch || 0) + 1;
    var reqEpoch = _ctx.zhiyuEditInfoEpoch;
    var targetId = String(presetId || '').trim();
    var builtinId = (S() && S().BUILTIN_ZHIYU_PROMPT_PRESET_ID) || 'builtin_default_zhiyu_preset';

    _ctx.zhiyuEditInfoPresetId = targetId;
    _ctx.zhiyuEditInfoPreset = null;
    _ctx.zhiyuEditInfoInitial = { name: '', description: '' };
    _ctx.zhiyuEditInfoDraft = { name: '', description: '' };
    _ctx.zhiyuEditInfoSaving = false;
    _ctx.zhiyuEditInfoError = '';

    if (!targetId || targetId === builtinId) {
      _ctx.zhiyuEditInfoStatus = 'builtin';
      if (!opts.skipInitialRender && (_ctx.viewStack[_ctx.viewStack.length - 1] || '') === 'zhiyu-preset-edit-info') {
        renderCurrentView();
      }
      return;
    }

    var store = S();
    if (!store || typeof store.getZhiyuPromptPreset !== 'function') {
      _ctx.zhiyuEditInfoStatus = 'error';
      _ctx.zhiyuEditInfoError = '预设存储接口暂不可用，请刷新页面后重试。';
      if (!opts.skipInitialRender && (_ctx.viewStack[_ctx.viewStack.length - 1] || '') === 'zhiyu-preset-edit-info') {
        renderCurrentView();
      }
      return;
    }

    _ctx.zhiyuEditInfoStatus = 'loading';
    if (!opts.skipInitialRender && (_ctx.viewStack[_ctx.viewStack.length - 1] || '') === 'zhiyu-preset-edit-info') {
      renderCurrentView();
    }

    Promise.resolve().then(function() {
      return store.getZhiyuPromptPreset(targetId);
    }).then(function(foundPreset) {
      if (reqEpoch !== _ctx.zhiyuEditInfoEpoch) return;
      if ((_ctx.viewStack[_ctx.viewStack.length - 1] || '') !== 'zhiyu-preset-edit-info') return;
      if (_ctx.zhiyuEditInfoPresetId !== targetId) return;

      if (!foundPreset || typeof foundPreset !== 'object') {
        _ctx.zhiyuEditInfoPreset = null;
        _ctx.zhiyuEditInfoStatus = 'not-found';
        _ctx.zhiyuEditInfoError = '';
      } else if (foundPreset.type === 'builtin' || foundPreset.isBuiltin === true || foundPreset.id === builtinId) {
        _ctx.zhiyuEditInfoPreset = null;
        _ctx.zhiyuEditInfoStatus = 'builtin';
        _ctx.zhiyuEditInfoError = '';
      } else {
        var initName = String(foundPreset.name == null ? '' : foundPreset.name).slice(0, ZHIYU_PRESET_CREATE_NAME_MAX);
        var initDesc = String(foundPreset.description == null ? '' : foundPreset.description).slice(0, ZHIYU_PRESET_CREATE_DESC_MAX);
        _ctx.zhiyuEditInfoPreset = foundPreset;
        _ctx.zhiyuEditInfoInitial = { name: initName, description: initDesc };
        _ctx.zhiyuEditInfoDraft = { name: initName, description: initDesc };
        _ctx.zhiyuEditInfoStatus = 'ready';
        _ctx.zhiyuEditInfoError = '';
      }
      renderCurrentView();
    }).catch(function(err) {
      if (reqEpoch !== _ctx.zhiyuEditInfoEpoch) return;
      if ((_ctx.viewStack[_ctx.viewStack.length - 1] || '') !== 'zhiyu-preset-edit-info') return;
      if (_ctx.zhiyuEditInfoPresetId !== targetId) return;

      console.warn('[ZhiyuPreset] load preset for edit info failed:', err);
      _ctx.zhiyuEditInfoPreset = null;
      _ctx.zhiyuEditInfoStatus = 'error';
      _ctx.zhiyuEditInfoError = (err && err.message)
        ? String(err.message)
        : '读取预设信息失败，请稍后重试。';
      renderCurrentView();
    });
  }

  function hasZhiyuPresetEditInfoUnsavedChanges(layer) {
    if (_ctx.zhiyuEditInfoStatus !== 'ready') return false;
    var init = _ctx.zhiyuEditInfoInitial && typeof _ctx.zhiyuEditInfoInitial === 'object'
      ? _ctx.zhiyuEditInfoInitial
      : { name: '', description: '' };
    var nameInput = layer ? layer.querySelector('#aiw-zhiyu-preset-edit-name-input') : null;
    var descInput = layer ? layer.querySelector('#aiw-zhiyu-preset-edit-desc-input') : null;
    var curName = nameInput
      ? String(nameInput.value || '')
      : String((_ctx.zhiyuEditInfoDraft && _ctx.zhiyuEditInfoDraft.name) || '');
    var curDesc = descInput
      ? String(descInput.value || '')
      : String((_ctx.zhiyuEditInfoDraft && _ctx.zhiyuEditInfoDraft.description) || '');
    return curName !== String(init.name || '') || curDesc !== String(init.description || '');
  }

  function renderZhiyuPresetEditInfoHtml() {
    var bodyHtml = '';
    if (_ctx.zhiyuEditInfoStatus === 'builtin') {
      bodyHtml =
        '<div class="aiw-st-card aiw-st-pad aiw-dream-preset-center-empty">' +
          '<span class="aiw-dream-preset-center-icon" aria-hidden="true"><i class="fa-solid fa-circle-exclamation"></i></span>' +
          '<div class="aiw-dream-preset-center-slogan">内置默认预设不支持编辑</div>' +
        '</div>';
    } else if (_ctx.zhiyuEditInfoStatus === 'not-found') {
      bodyHtml =
        '<div class="aiw-st-card aiw-st-pad aiw-dream-preset-center-empty">' +
          '<span class="aiw-dream-preset-center-icon" aria-hidden="true"><i class="fa-solid fa-circle-exclamation"></i></span>' +
          '<div class="aiw-dream-preset-center-slogan">未找到该自定义预设</div>' +
        '</div>';
    } else if (_ctx.zhiyuEditInfoStatus === 'error') {
      bodyHtml =
        '<div class="aiw-st-card aiw-st-pad aiw-dream-preset-center-empty" role="alert">' +
          '<span class="aiw-dream-preset-center-icon" aria-hidden="true"><i class="fa-solid fa-circle-exclamation"></i></span>' +
          '<div class="aiw-dream-preset-center-slogan">预设信息读取失败</div>' +
          '<div class="aiw-dream-active-preset-desc">' + escapeHtml(_ctx.zhiyuEditInfoError || '读取本地预设信息失败，请稍后重试。') + '</div>' +
          '<button type="button" class="aiw-st-btn-secondary" id="aiw-zhiyu-preset-edit-info-retry-btn">重新加载</button>' +
        '</div>';
    } else if (_ctx.zhiyuEditInfoStatus === 'ready' && _ctx.zhiyuEditInfoPreset) {
      var draft = _ctx.zhiyuEditInfoDraft && typeof _ctx.zhiyuEditInfoDraft === 'object'
        ? _ctx.zhiyuEditInfoDraft
        : { name: '', description: '' };
      var curName = String(draft.name == null ? '' : draft.name).slice(0, ZHIYU_PRESET_CREATE_NAME_MAX);
      var curDesc = String(draft.description == null ? '' : draft.description).slice(0, ZHIYU_PRESET_CREATE_DESC_MAX);
      var isValid = validateZhiyuPresetCreateInput(curName, curDesc).valid;
      var isSaving = !!_ctx.zhiyuEditInfoSaving;
      var submitDisabled = isSaving || !isValid;
      var submitText = isSaving ? '保存中…' : '保存修改';

      bodyHtml =
        '<form class="aiw-dream-preset-create-form" id="aiw-zhiyu-preset-edit-info-form" novalidate>' +
          '<div class="aiw-st-card aiw-st-pad aiw-dream-preset-form-card">' +
            '<div class="aiw-dream-preset-field">' +
              '<div class="aiw-dream-preset-label-row">' +
                '<label class="aiw-dream-preset-label" for="aiw-zhiyu-preset-edit-name-input">' +
                  '预设名称 <span class="aiw-dream-preset-required" aria-hidden="true">*</span>' +
                '</label>' +
                '<span class="aiw-dream-preset-counter" id="aiw-zhiyu-preset-edit-name-count">' + curName.length + ' / ' + ZHIYU_PRESET_CREATE_NAME_MAX + '</span>' +
              '</div>' +
              '<input type="text" class="aiw-field-input aiw-dream-preset-input" id="aiw-zhiyu-preset-edit-name-input" maxlength="' + ZHIYU_PRESET_CREATE_NAME_MAX + '" autocomplete="off" placeholder="给你的预设起个名字" value="' + escapeHtml(curName) + '" />' +
              '<div class="aiw-dream-preset-error" id="aiw-zhiyu-preset-edit-name-error" role="alert" hidden></div>' +
            '</div>' +
            '<div class="aiw-dream-preset-field">' +
              '<div class="aiw-dream-preset-label-row">' +
                '<label class="aiw-dream-preset-label" for="aiw-zhiyu-preset-edit-desc-input">' +
                  '预设简介 <span class="aiw-dream-preset-optional">选填</span>' +
                '</label>' +
                '<span class="aiw-dream-preset-counter" id="aiw-zhiyu-preset-edit-desc-count">' + curDesc.length + ' / ' + ZHIYU_PRESET_CREATE_DESC_MAX + '</span>' +
              '</div>' +
              '<textarea class="aiw-field-input aiw-dream-preset-textarea" id="aiw-zhiyu-preset-edit-desc-input" maxlength="' + ZHIYU_PRESET_CREATE_DESC_MAX + '" rows="4" placeholder="简单介绍这个预设的风格与特色">' + escapeHtml(curDesc) + '</textarea>' +
              '<div class="aiw-dream-preset-error" id="aiw-zhiyu-preset-edit-desc-error" role="alert" hidden></div>' +
            '</div>' +
            '<div class="aiw-dream-preset-form-error" id="aiw-zhiyu-preset-edit-form-error" role="alert" hidden></div>' +
          '</div>' +
          '<div class="aiw-dream-preset-submit-wrap">' +
            '<button type="submit" class="aiw-dream-preset-submit-btn" id="aiw-zhiyu-preset-edit-submit-btn"' + (submitDisabled ? ' disabled aria-disabled="true"' : '') + '>' + submitText + '</button>' +
          '</div>' +
        '</form>';
    } else {
      bodyHtml =
        '<div class="aiw-st-card aiw-st-pad aiw-dream-preset-center-empty">' +
          '<div class="aiw-dream-preset-center-slogan">正在加载预设信息…</div>' +
        '</div>';
    }

    return (
      '<div class="aiw-st-topbar">' +
        '<button type="button" class="aiw-circle-btn" id="aiw-zhiyu-preset-edit-info-back" aria-label="返回预设详情">' +
          '<i class="fa-solid fa-arrow-left"></i>' +
        '</button>' +
        '<div class="aiw-st-topbar-title">编辑预设信息</div>' +
        '<div class="aiw-st-topbar-spacer"></div>' +
      '</div>' +
      '<div class="aiw-st-scroll">' +
        '<div id="aiw-zhiyu-preset-edit-info-wrap">' +
          bodyHtml +
        '</div>' +
      '</div>'
    );
  }

  function bindZhiyuPresetEditInfoEvents(layer) {
    if (!layer) return;
    var backBtn = layer.querySelector('#aiw-zhiyu-preset-edit-info-back');
    var retryBtn = layer.querySelector('#aiw-zhiyu-preset-edit-info-retry-btn');
    var formEl = layer.querySelector('#aiw-zhiyu-preset-edit-info-form');
    var nameInput = layer.querySelector('#aiw-zhiyu-preset-edit-name-input');
    var descInput = layer.querySelector('#aiw-zhiyu-preset-edit-desc-input');
    var nameCountEl = layer.querySelector('#aiw-zhiyu-preset-edit-name-count');
    var descCountEl = layer.querySelector('#aiw-zhiyu-preset-edit-desc-count');
    var nameErrorEl = layer.querySelector('#aiw-zhiyu-preset-edit-name-error');
    var descErrorEl = layer.querySelector('#aiw-zhiyu-preset-edit-desc-error');
    var formErrorEl = layer.querySelector('#aiw-zhiyu-preset-edit-form-error');
    var submitBtn = layer.querySelector('#aiw-zhiyu-preset-edit-submit-btn');

    if (retryBtn) {
      retryBtn.addEventListener('click', function() {
        loadZhiyuPresetForEditInfo(_ctx.zhiyuEditInfoPresetId);
      });
    }

    if (backBtn) {
      backBtn.addEventListener('click', function() {
        if (_ctx.zhiyuEditInfoSaving) return;
        if (hasZhiyuPresetEditInfoUnsavedChanges(layer)) {
          showConfirmModal(
            '放弃未保存的修改？',
            '当前预设信息有未保存的更改，离开后修改内容将不会保留。',
            '放弃离开',
            true,
            function() {
              popView();
            }
          );
          return;
        }
        popView();
      });
    }

    if (!formEl) return;

    function syncSubmitButtonState() {
      if (!submitBtn) return;
      var curName = nameInput ? String(nameInput.value || '') : '';
      var curDesc = descInput ? String(descInput.value || '') : '';
      var isValid = validateZhiyuPresetCreateInput(curName, curDesc).valid;
      var shouldDisable = !!_ctx.zhiyuEditInfoSaving || !isValid;
      submitBtn.disabled = shouldDisable;
      if (shouldDisable) {
        submitBtn.setAttribute('aria-disabled', 'true');
      } else if (typeof submitBtn.removeAttribute === 'function') {
        submitBtn.removeAttribute('aria-disabled');
      }
      submitBtn.textContent = _ctx.zhiyuEditInfoSaving ? '保存中…' : '保存修改';
    }

    function clearNameError() {
      if (nameErrorEl) {
        nameErrorEl.textContent = '';
        nameErrorEl.hidden = true;
      }
      if (nameInput) nameInput.classList.remove('is-invalid');
    }

    function showNameError(msg) {
      if (nameErrorEl) {
        nameErrorEl.textContent = String(msg || '请输入预设名称');
        nameErrorEl.hidden = false;
      }
      if (nameInput) nameInput.classList.add('is-invalid');
    }

    function clearDescError() {
      if (descErrorEl) {
        descErrorEl.textContent = '';
        descErrorEl.hidden = true;
      }
      if (descInput) descInput.classList.remove('is-invalid');
    }

    function showDescError(msg) {
      if (descErrorEl) {
        descErrorEl.textContent = String(msg || '预设简介字数超出限制');
        descErrorEl.hidden = false;
      }
      if (descInput) descInput.classList.add('is-invalid');
    }

    function clearFormError() {
      if (formErrorEl) {
        formErrorEl.textContent = '';
        formErrorEl.hidden = true;
      }
    }

    function showFormError(msg) {
      if (formErrorEl) {
        formErrorEl.textContent = String(msg || '保存修改失败，请稍后重试');
        formErrorEl.hidden = false;
      }
    }

    if (nameInput) {
      nameInput.addEventListener('input', function() {
        var val = String(nameInput.value == null ? '' : nameInput.value);
        if (val.length > ZHIYU_PRESET_CREATE_NAME_MAX) {
          val = val.slice(0, ZHIYU_PRESET_CREATE_NAME_MAX);
          nameInput.value = val;
        }
        _ctx.zhiyuEditInfoDraft = {
          name: val,
          description: descInput ? String(descInput.value || '') : ''
        };
        if (nameCountEl) {
          nameCountEl.textContent = val.length + ' / ' + ZHIYU_PRESET_CREATE_NAME_MAX;
        }
        clearFormError();
        if (val.length > 0 && !val.trim()) {
          showNameError('请输入预设名称，不能留空或仅填写空格');
        } else {
          clearNameError();
        }
        syncSubmitButtonState();
      });

      nameInput.addEventListener('blur', function() {
        var val = String(nameInput.value == null ? '' : nameInput.value);
        if (!val.trim()) {
          showNameError('请输入预设名称，不能留空或仅填写空格');
        }
        syncSubmitButtonState();
      });
    }

    if (descInput) {
      descInput.addEventListener('input', function() {
        var val = String(descInput.value == null ? '' : descInput.value);
        if (val.length > ZHIYU_PRESET_CREATE_DESC_MAX) {
          val = val.slice(0, ZHIYU_PRESET_CREATE_DESC_MAX);
          descInput.value = val;
        }
        _ctx.zhiyuEditInfoDraft = {
          name: nameInput ? String(nameInput.value || '') : '',
          description: val
        };
        if (descCountEl) {
          descCountEl.textContent = val.length + ' / ' + ZHIYU_PRESET_CREATE_DESC_MAX;
        }
        clearDescError();
        clearFormError();
        syncSubmitButtonState();
      });
    }

    formEl.addEventListener('submit', function(ev) {
      ev.preventDefault();
      if (_ctx.zhiyuEditInfoSaving) return;
      clearNameError();
      clearDescError();
      clearFormError();

      var targetPreset = _ctx.zhiyuEditInfoPreset;
      var targetId = String((targetPreset && targetPreset.id) || _ctx.zhiyuEditInfoPresetId || '').trim();
      var builtinId = (S() && S().BUILTIN_ZHIYU_PROMPT_PRESET_ID) || 'builtin_default_zhiyu_preset';
      if (!targetPreset || !targetId || targetId === builtinId || targetPreset.type === 'builtin' || targetPreset.isBuiltin === true) {
        var roMsg = '内置默认预设不支持编辑';
        showFormError(roMsg);
        notifyToast(roMsg);
        return;
      }

      var rawName = nameInput ? String(nameInput.value || '') : '';
      var rawDesc = descInput ? String(descInput.value || '') : '';
      var check = validateZhiyuPresetCreateInput(rawName, rawDesc);
      if (!check.valid) {
        if (check.field === 'name') {
          showNameError(check.message);
        } else if (check.field === 'description') {
          showDescError(check.message);
        }
        syncSubmitButtonState();
        return;
      }

      var store = S();
      if (!store || typeof store.updateZhiyuPromptPresetBasicInfo !== 'function') {
        var noStoreMsg = '预设存储接口暂不可用，请刷新页面后重试';
        showFormError(noStoreMsg);
        notifyToast(noStoreMsg);
        return;
      }

      var reqEpoch = _ctx.zhiyuEditInfoEpoch;
      _ctx.zhiyuEditInfoSaving = true;
      if (nameInput) nameInput.disabled = true;
      if (descInput) descInput.disabled = true;
      syncSubmitButtonState();

      Promise.resolve().then(function() {
        return store.updateZhiyuPromptPresetBasicInfo(targetId, {
          name: check.name,
          description: check.description
        });
      }).then(function(updated) {
        // 同步刷新详情与预设中心列表（即便期间视图切换也保持缓存一致，同时校验 epoch 防止串台渲染）
        var refreshDetailPromise = (typeof store.getZhiyuPromptPreset === 'function')
          ? Promise.resolve().then(function() { return store.getZhiyuPromptPreset(targetId); }).catch(function() { return null; })
          : Promise.resolve(null);
        var refreshListPromise = (typeof store.listZhiyuPromptPresets === 'function')
          ? Promise.resolve().then(function() { return store.listZhiyuPromptPresets(); }).catch(function() { return null; })
          : Promise.resolve(null);

        return Promise.all([refreshDetailPromise, refreshListPromise]).then(function(pair) {
          var freshDetail = pair[0];
          var freshList = pair[1];

          if (Array.isArray(freshList) && freshList.length > 0) {
            _ctx.zhiyuPromptPresets = freshList;
            _ctx.zhiyuPromptPresetsStatus = 'ready';
            _ctx.zhiyuPromptPresetsError = '';
          } else if (Array.isArray(_ctx.zhiyuPromptPresets) && updated) {
            _ctx.zhiyuPromptPresets = _ctx.zhiyuPromptPresets.map(function(item) {
              if (!item || String(item.id || '') !== targetId) return item;
              return Object.assign({}, item, {
                name: updated.name,
                description: updated.description,
                updatedAt: updated.updatedAt
              });
            });
          }

          if (_ctx.zhiyuSelectedPresetId === targetId) {
            if (freshDetail && typeof freshDetail === 'object') {
              _ctx.zhiyuPresetDetail = freshDetail;
              _ctx.zhiyuPresetDetailStatus = 'ready';
              _ctx.zhiyuPresetDetailError = '';
            } else if (updated && typeof updated === 'object') {
              var keepActive = !!(_ctx.zhiyuPresetDetail && _ctx.zhiyuPresetDetail.isActive);
              _ctx.zhiyuPresetDetail = Object.assign({}, updated, { isActive: keepActive });
              _ctx.zhiyuPresetDetailStatus = 'ready';
              _ctx.zhiyuPresetDetailError = '';
            }
          }

          dispatchZhiyuPromptPresetUpdated('update', targetId, freshDetail || updated || null);

          if (reqEpoch !== _ctx.zhiyuEditInfoEpoch) return;
          _ctx.zhiyuEditInfoSaving = false;
          _ctx.zhiyuEditInfoInitial = { name: check.name, description: check.description };
          _ctx.zhiyuEditInfoDraft = { name: check.name, description: check.description };
          notifyToast('已保存预设信息');

          if ((_ctx.viewStack[_ctx.viewStack.length - 1] || '') === 'zhiyu-preset-edit-info') {
            popView();
          }
        });
      }).catch(function(err) {
        console.warn('[ZhiyuPreset] update basic info failed:', err);
        if (reqEpoch !== _ctx.zhiyuEditInfoEpoch) return;
        if ((_ctx.viewStack[_ctx.viewStack.length - 1] || '') !== 'zhiyu-preset-edit-info') return;
        _ctx.zhiyuEditInfoSaving = false;
        if (nameInput) nameInput.disabled = false;
        if (descInput) descInput.disabled = false;
        syncSubmitButtonState();

        var errMsg = (err && err.message) ? String(err.message) : '保存修改失败，请稍后重试';
        if (err && (err.code === 'EMPTY_NAME' || err.code === 'NAME_TOO_LONG')) {
          showNameError(errMsg);
        } else if (err && err.code === 'DESC_TOO_LONG') {
          showDescError(errMsg);
        } else {
          showFormError(errMsg);
        }
        notifyToast(errMsg);
      });
    });

    syncSubmitButtonState();
  }

  function dispatchZhiyuPromptPresetUpdated(action, presetId, preset) {
    try {
      if (global && typeof global.dispatchEvent === 'function' && typeof CustomEvent === 'function') {
        global.dispatchEvent(new CustomEvent('aiw:zhiyu-prompt-preset-updated', {
          detail: {
            action: String(action || 'update'),
            presetId: String(presetId || (preset && preset.id) || '').trim(),
            preset: preset || null,
            timestamp: Date.now()
          }
        }));
      }
    } catch (_) {}
  }

  function syncZhiyuPresetUpdatedFromEditor(updatedPreset) {
    if (!updatedPreset || typeof updatedPreset !== 'object' || !updatedPreset.id) return;
    var targetId = String(updatedPreset.id);
    if (_ctx.zhiyuPresetDetail && String(_ctx.zhiyuPresetDetail.id || '') === targetId) {
      _ctx.zhiyuPresetDetail = Object.assign({}, updatedPreset, {
        isActive: !!_ctx.zhiyuPresetDetail.isActive
      });
    }
    if (Array.isArray(_ctx.zhiyuPromptPresets) && _ctx.zhiyuPromptPresets.length > 0) {
      _ctx.zhiyuPromptPresets = _ctx.zhiyuPromptPresets.map(function(item) {
        if (!item || String(item.id || '') !== targetId) return item;
        return Object.assign({}, updatedPreset, {
          isActive: !!item.isActive
        });
      });
    }
    dispatchZhiyuPromptPresetUpdated('update', targetId, updatedPreset);
  }

  function getZhiyuEditorSubtitleName() {
    if (_ctx.zhiyuPresetDetail && String(_ctx.zhiyuPresetDetail.id || '') === String(_ctx.zhiyuEditorPresetId || '')) {
      return String(_ctx.zhiyuPresetDetail.name || '自定义预设');
    }
    if (Array.isArray(_ctx.zhiyuPromptPresets)) {
      for (var i = 0; i < _ctx.zhiyuPromptPresets.length; i++) {
        var item = _ctx.zhiyuPromptPresets[i];
        if (item && String(item.id || '') === String(_ctx.zhiyuEditorPresetId || '')) {
          return String(item.name || '自定义预设');
        }
      }
    }
    return '自定义预设';
  }

  async function resolveZhiyuPreviewVariableContext() {
    var userName = (_ctx.profile && typeof _ctx.profile === 'object' && _ctx.profile.name != null)
      ? String(_ctx.profile.name).trim()
      : '';

    var activeChatId = String(_ctx.activeChatId || '').trim();
    var activeChat = null;
    if (activeChatId) {
      if (Array.isArray(_ctx.chats)) {
        for (var ci = 0; ci < _ctx.chats.length; ci++) {
          if (_ctx.chats[ci] && String(_ctx.chats[ci].id || '') === activeChatId) {
            activeChat = _ctx.chats[ci];
            break;
          }
        }
      }
      if (!activeChat && S() && typeof S().getChat === 'function') {
        try {
          activeChat = await S().getChat(activeChatId);
        } catch (_) {
          activeChat = null;
        }
      }
    }

    var storyTitle = (activeChat && activeChat.title != null)
      ? String(activeChat.title).trim()
      : '';

    var charName = '';
    if (activeChat) {
      var boundRoleId = String(activeChat.presetId || '').trim();
      var matchedRole = null;
      if (boundRoleId) {
        if (Array.isArray(_ctx.presets)) {
          for (var pi = 0; pi < _ctx.presets.length; pi++) {
            if (_ctx.presets[pi] && String(_ctx.presets[pi].id || '') === boundRoleId) {
              matchedRole = _ctx.presets[pi];
              break;
            }
          }
        }
        if (!matchedRole && S() && typeof S().getPreset === 'function') {
          try {
            matchedRole = await S().getPreset(boundRoleId);
          } catch (_) {
            matchedRole = null;
          }
        }
      }
      if (matchedRole && matchedRole.name != null) {
        charName = String(matchedRole.name).trim();
      } else if (activeChat.presetSnapshot && typeof activeChat.presetSnapshot === 'object' && activeChat.presetSnapshot.name != null) {
        charName = String(activeChat.presetSnapshot.name).trim();
      }
    }

    return {
      char: charName,
      user: userName,
      story: storyTitle
    };
  }

  function createZhiyuPresetEditorBridge() {
    return {
      getStorage: S,
      getPresetId: function() {
        return String(_ctx.zhiyuEditorPresetId || _ctx.zhiyuSelectedPresetId || '').trim();
      },
      getInitialMode: function() {
        return _ctx.zhiyuEditorInitialMode === 'advanced' ? 'advanced' : 'simple';
      },
      setInitialMode: function(mode) {
        _ctx.zhiyuEditorInitialMode = mode === 'advanced' ? 'advanced' : 'simple';
      },
      getModuleId: function() {
        return String(_ctx.zhiyuEditorModuleId || '').trim();
      },
      getEntryId: function() {
        return String(_ctx.zhiyuEditorEntryId || '').trim();
      },
      consumeHighlightEntryId: function() {
        var val = String(_ctx.zhiyuEditorHighlightEntryId || '').trim();
        _ctx.zhiyuEditorHighlightEntryId = '';
        return val;
      },
      setHighlightEntryId: function(entryId) {
        _ctx.zhiyuEditorHighlightEntryId = String(entryId || '').trim();
      },
      consumeDeletedUndoPayload: function() {
        var payload = _ctx.zhiyuEditorDeletedUndoPayload || null;
        _ctx.zhiyuEditorDeletedUndoPayload = null;
        return payload;
      },
      setDeletedUndoPayload: function(payload) {
        _ctx.zhiyuEditorDeletedUndoPayload = payload && typeof payload === 'object' ? payload : null;
      },
      getEpoch: function() {
        return _ctx.zhiyuEditorEpoch || 0;
      },
      isActive: function(epoch, expectedView) {
        var curTop = _ctx.viewStack[_ctx.viewStack.length - 1] || '';
        return epoch === (_ctx.zhiyuEditorEpoch || 0) && curTop === expectedView;
      },
      popView: popView,
      showCustomModal: showCustomModal,
      showConfirmModal: showConfirmModal,
      closeModalOverlay: closeModalOverlay,
      notifyToast: notifyToast,
      copyText: copyTextSafely,
      getVariableContext: resolveZhiyuPreviewVariableContext,
      escapeHtml: escapeHtml,
      onPresetUpdated: syncZhiyuPresetUpdatedFromEditor,
      registerCleanup: function(fn) {
        _ctx.zhiyuEditorCleanup = typeof fn === 'function' ? fn : null;
      },
      openModuleCreate: function(presetRecord) {
        if (presetRecord && presetRecord.id) {
          _ctx.zhiyuEditorPresetId = String(presetRecord.id);
        }
        _ctx.zhiyuEditorInitialMode = 'advanced';
        _ctx.zhiyuEditorModuleId = '';
        _ctx.zhiyuEditorEntryId = '';
        pushView('zhiyu-preset-module-create');
      },
      openModuleDetail: function(presetRecord, modRecord) {
        if (presetRecord && presetRecord.id) {
          _ctx.zhiyuEditorPresetId = String(presetRecord.id);
        }
        _ctx.zhiyuEditorInitialMode = 'advanced';
        _ctx.zhiyuEditorModuleId = String((modRecord && modRecord.id) || '').trim();
        _ctx.zhiyuEditorEntryId = '';
        _ctx.zhiyuEditorHighlightEntryId = '';
        _ctx.zhiyuEditorDeletedUndoPayload = null;
        pushView('zhiyu-preset-module-detail');
      },
      openModuleEdit: function(presetRecord, modRecord) {
        if (presetRecord && presetRecord.id) {
          _ctx.zhiyuEditorPresetId = String(presetRecord.id);
        }
        _ctx.zhiyuEditorInitialMode = 'advanced';
        _ctx.zhiyuEditorModuleId = String((modRecord && modRecord.id) || '').trim();
        pushView('zhiyu-preset-module-edit');
      },
      openEntryCreate: function(presetRecord, modRecord) {
        if (presetRecord && presetRecord.id) {
          _ctx.zhiyuEditorPresetId = String(presetRecord.id);
        }
        if (modRecord && modRecord.id) {
          _ctx.zhiyuEditorModuleId = String(modRecord.id);
        }
        _ctx.zhiyuEditorInitialMode = 'advanced';
        _ctx.zhiyuEditorEntryId = '';
        pushView('zhiyu-preset-module-entry-create');
      },
      openEntryDetail: function(presetRecord, modRecord, entryRecord) {
        if (presetRecord && presetRecord.id) {
          _ctx.zhiyuEditorPresetId = String(presetRecord.id);
        }
        if (modRecord && modRecord.id) {
          _ctx.zhiyuEditorModuleId = String(modRecord.id);
        }
        _ctx.zhiyuEditorInitialMode = 'advanced';
        _ctx.zhiyuEditorEntryId = String((entryRecord && entryRecord.id) || '').trim();
        pushView('zhiyu-preset-module-entry-detail');
      },
      openEntryEdit: function(presetRecord, modRecord, entryRecord) {
        if (presetRecord && presetRecord.id) {
          _ctx.zhiyuEditorPresetId = String(presetRecord.id);
        }
        if (modRecord && modRecord.id) {
          _ctx.zhiyuEditorModuleId = String(modRecord.id);
        }
        if (entryRecord && entryRecord.id) {
          _ctx.zhiyuEditorEntryId = String(entryRecord.id);
        }
        _ctx.zhiyuEditorInitialMode = 'advanced';
        pushView('zhiyu-preset-module-entry-edit');
      },
      openEntryInjection: function(presetRecord, modRecord, entryRecord) {
        if (presetRecord && presetRecord.id) {
          _ctx.zhiyuEditorPresetId = String(presetRecord.id);
        }
        if (modRecord && modRecord.id) {
          _ctx.zhiyuEditorModuleId = String(modRecord.id);
        }
        if (entryRecord && entryRecord.id) {
          _ctx.zhiyuEditorEntryId = String(entryRecord.id);
        }
        _ctx.zhiyuEditorInitialMode = 'advanced';
        pushView('zhiyu-preset-module-entry-injection');
      },
      openEntryPriority: function(presetRecord, modRecord, entryRecord) {
        if (presetRecord && presetRecord.id) {
          _ctx.zhiyuEditorPresetId = String(presetRecord.id);
        }
        if (modRecord && modRecord.id) {
          _ctx.zhiyuEditorModuleId = String(modRecord.id);
        }
        if (entryRecord && entryRecord.id) {
          _ctx.zhiyuEditorEntryId = String(entryRecord.id);
        }
        _ctx.zhiyuEditorInitialMode = 'advanced';
        pushView('zhiyu-preset-module-entry-priority');
      },
      openFinalPreview: function(presetRecord) {
        if (presetRecord && presetRecord.id) {
          _ctx.zhiyuEditorPresetId = String(presetRecord.id);
        }
        pushView('zhiyu-preset-final-preview');
      }
    };
  }

  function renderZhiyuEditorMissingModuleHtml(titleText) {
    return (
      '<div class="aiw-st-topbar">' +
        '<button type="button" class="aiw-circle-btn" id="aiw-st-sub-back" aria-label="返回">' +
          '<i class="fa-solid fa-arrow-left"></i>' +
        '</button>' +
        '<div class="aiw-st-topbar-title">' + escapeHtml(titleText || '编辑预设') + '</div>' +
        '<div class="aiw-st-topbar-spacer"></div>' +
      '</div>' +
      '<div class="aiw-st-scroll">' +
        '<div class="aiw-st-card aiw-st-pad aiw-dream-preset-center-empty" role="alert">' +
          '<span class="aiw-dream-preset-center-icon" aria-hidden="true"><i class="fa-solid fa-circle-exclamation"></i></span>' +
          '<div class="aiw-dream-preset-center-slogan">预设编辑器模块尚未加载，请刷新页面后重试</div>' +
        '</div>' +
      '</div>'
    );
  }

  async function renderZhiyuInjectionPanelView(layer) {
    if (!layer) return;
    var ai = global.AiWorkspaceAI;
    if (!ai || typeof ai.renderInjectionPanelHtml !== 'function') {
      layer.innerHTML =
        '<div class="aiw-st-topbar">' +
          '<button type="button" class="aiw-icon-btn" id="aiw-st-sub-back" aria-label="返回"><i class="fa-solid fa-chevron-left"></i></button>' +
          '<div class="aiw-st-topbar-title">注入面板</div>' +
          '<span style="width:32px;"></span>' +
        '</div>' +
        '<div class="aiw-st-body"><div class="aiw-st-card" style="padding:16px;color:var(--aiw-hint);">诊断模块尚未就绪。</div></div>';
      var b0 = layer.querySelector('#aiw-st-sub-back');
      if (b0) b0.addEventListener('click', popView);
      return;
    }
    var cfg = { scope: 'zhiyu', sessionTitle: _ctx.activeChatId ? '当前聊天' : '无当前聊天', worldBooks: [], memoryEnabled: true };
    if (typeof _ctx.getInjectionPanelConfig === 'function') {
      try {
        var liveCfg = await _ctx.getInjectionPanelConfig();
        if (liveCfg && typeof liveCfg === 'object') cfg = liveCfg;
      } catch (_) {}
    }
    cfg.scope = 'zhiyu';
    if (typeof ai.computeInjectionConfigSignature === 'function') {
      cfg.configSignature = ai.computeInjectionConfigSignature(cfg);
    }
    var lastReq = typeof ai.getInjectionLastRequest === 'function'
      ? ai.getInjectionLastRequest('zhiyu', _ctx.activeChatId || '')
      : null;

    layer.innerHTML = ai.renderInjectionPanelHtml({
      scope: 'zhiyu',
      currentConfig: cfg,
      lastRequest: lastReq,
      activeTab: _ctx.injectionPanelTab || 'config',
      backBtnHtml: '<button type="button" class="aiw-icon-btn" id="aiw-st-sub-back" aria-label="返回"><i class="fa-solid fa-chevron-left"></i></button>'
    });
    var subBack = layer.querySelector('#aiw-st-sub-back');
    if (subBack) subBack.addEventListener('click', popView);
    if (typeof ai.mountInjectionPanelEvents === 'function') {
      ai.mountInjectionPanelEvents(layer, {
        scope: 'zhiyu',
        currentConfig: cfg,
        lastRequest: lastReq,
        onTabChange: function(tab) {
          _ctx.injectionPanelTab = tab;
          renderZhiyuInjectionPanelView(layer);
        },
        onRefresh: function() {
          renderZhiyuInjectionPanelView(layer);
          notifyToast('已刷新当前配置（未触发请求或匹配）');
        },
        onToast: notifyToast
      });
    }
  }

  function renderFlagCheckboxes(flagsStr) {
    var flg = String(flagsStr || 'g');
    var availableFlags = [
      { id: 'g', label: 'g', title: '全局匹配 (g)' },
      { id: 'i', label: 'i', title: '忽略大小写 (i)' },
      { id: 'm', label: 'm', title: '多行模式 (m)' },
      { id: 's', label: 's', title: '点号匹配换行 (s)' },
      { id: 'u', label: 'u', title: 'Unicode 模式 (u)' },
      { id: 'y', label: 'y', title: '粘连匹配 (y)' }
    ];
    return availableFlags.map(function(item) {
      var checked = flg.indexOf(item.id) !== -1;
      return (
        '<label class="aiw-regex-flag-btn' + (checked ? ' is-active' : '') + '" title="' + item.title + '">' +
          '<input type="checkbox" data-reg-flag-chk="' + item.id + '"' + (checked ? ' checked' : '') + '>' +
          '<span>' + item.label + '</span>' +
        '</label>'
      );
    }).join('');
  }

  var _regexEditorInstanceSeq = 0;

  function getRegexModalMountContainer() {
    if (typeof document === 'undefined') return null;
    if (_ctx && _ctx.page && _ctx.page.isConnected !== false) return _ctx.page;
    var page = document.getElementById('ai-workspace-page');
    if (page) return page;
    return document.body || null;
  }

  function closeRegexSharedModal(modalEl) {
    if (!modalEl) return;
    if (typeof modalEl._aiwRegexTeardown === 'function') {
      try { modalEl._aiwRegexTeardown(); } catch (_) {}
      modalEl._aiwRegexTeardown = null;
    }
    if (modalEl.parentNode) {
      modalEl.parentNode.removeChild(modalEl);
    }
  }

  function closeAllRegexSharedModals() {
    if (typeof document === 'undefined') return;
    var existing = document.querySelectorAll('.aiw-regex-modal-backdrop');
    for (var i = 0; i < existing.length; i++) {
      closeRegexSharedModal(existing[i]);
    }
  }

  function openRegexSharedModal(options) {
    var opts = options && typeof options === 'object' ? options : {};
    var mountTarget = getRegexModalMountContainer();
    if (!mountTarget) return null;

    closeAllRegexSharedModals();

    var wrap = document.createElement('div');
    wrap.className = 'aiw-regex-modal-backdrop';
    wrap.setAttribute('data-aiw-regex-modal', 'true');

    var extraCls = opts.extraModalClass ? (' ' + String(opts.extraModalClass)) : '';
    wrap.innerHTML =
      '<div class="aiw-regex-modal' + extraCls + '" role="dialog" aria-modal="true">' +
        '<div class="aiw-regex-modal-head">' +
          '<div class="aiw-regex-modal-title">' + escapeHtml(opts.title || '') + '</div>' +
          '<button type="button" class="aiw-regex-modal-close" data-re-modal-close="true" aria-label="关闭"><i class="fa-solid fa-xmark"></i></button>' +
        '</div>' +
        (opts.subHeaderHtml ? '<div class="aiw-regex-modal-subheader">' + opts.subHeaderHtml + '</div>' : '') +
        '<div class="aiw-regex-modal-body">' + (opts.bodyHtml || '') + '</div>' +
        (opts.footerHtml ? '<div class="aiw-regex-modal-foot">' + opts.footerHtml + '</div>' : '') +
      '</div>';

    var onKeyDown = function(e) {
      if (e && e.key === 'Escape') {
        closeRegexSharedModal(wrap);
      }
    };

    wrap._aiwRegexTeardown = function() {
      if (typeof document !== 'undefined' && typeof document.removeEventListener === 'function') {
        document.removeEventListener('keydown', onKeyDown);
      }
      if (typeof opts.onClose === 'function') {
        try { opts.onClose(); } catch (_) {}
      }
    };

    mountTarget.appendChild(wrap);
    if (typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(function() {
        wrap.classList.add('open');
      });
    } else {
      wrap.classList.add('open');
    }

    if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
      document.addEventListener('keydown', onKeyDown);
    }

    wrap.addEventListener('click', function(e) {
      if (e && e.target === wrap) {
        closeRegexSharedModal(wrap);
      }
    });

    var closeBtn = wrap.querySelector('[data-re-modal-close="true"]');
    if (closeBtn) {
      closeBtn.addEventListener('click', function() {
        closeRegexSharedModal(wrap);
      });
    }

    return wrap;
  }

  var SYMBOL_PRESETS = [
    { label: '中文双引号', start: '“', end: '”' },
    { label: '中文单引号', start: '‘', end: '’' },
    { label: '英文双引号', start: '"', end: '"' },
    { label: '英文单引号', start: "'", end: "'" },
    { label: '中文圆括号', start: '（', end: '）' },
    { label: '英文圆括号', start: '(', end: ')' },
    { label: '方括号', start: '[', end: ']' },
    { label: '中文方括号', start: '【', end: '】' },
    { label: '书名号', start: '《', end: '》' },
    { label: '直角引号', start: '「', end: '」' },
    { label: '双直角引号', start: '『', end: '』' },
    { label: '星号', start: '*', end: '*' },
    { label: '双星号', start: '**', end: '**' }
  ];

  var FILTER_SYMBOL_PRESETS = [
    { label: '隐藏块', start: '[隐藏]', end: '[/隐藏]' },
    { label: '思考块', start: '[思考]', end: '[/思考]' },
    { label: '旁白块', start: '【旁白】', end: '【/旁白】' },
    { label: 'HTML 注释', start: '<!--', end: '-->' }
  ];

  function renderSymbolPresetsHtml(presets, attrPrefix) {
    return presets.map(function(p) {
      return '<button type="button" class="aiw-st-btn-secondary aiw-st-btn-sm" ' + attrPrefix + '-start="' + escapeHtml(p.start) + '" ' + attrPrefix + '-end="' + escapeHtml(p.end) + '" style="padding:4px 8px;font-size:11px;cursor:pointer;">' +
        escapeHtml(p.label) + ' (' + escapeHtml(p.start) + '...' + escapeHtml(p.end) + ')' +
      '</button>';
    }).join('');
  }

  function mergeParsedWithGeneratorCaptures(parsedCaptures, genCaptures, patternMatchesGenerated) {
    var list = Array.isArray(parsedCaptures) ? parsedCaptures : [];
    var genList = patternMatchesGenerated && Array.isArray(genCaptures) ? genCaptures : [];
    var genByIdx = {};
    for (var i = 0; i < genList.length; i++) {
      var g = genList[i];
      if (g && Number.isFinite(Number(g.index))) {
        genByIdx[Number(g.index)] = g;
      }
    }
    return list.map(function(c) {
      var meta = genByIdx[Number(c.index)];
      if (meta) {
        return {
          index: c.index,
          token: c.token || ('$' + c.index),
          name: c.name || null,
          namedToken: c.namedToken || (c.name ? '$<' + c.name + '>' : null),
          fieldName: meta.fieldName || c.fieldName || c.name || null,
          label: meta.label || c.label || ('捕获组 #' + c.index)
        };
      }
      return c;
    });
  }

  function analyzeReplacementTokenWarnings(replacement, capturesList) {
    var tpl = String(replacement != null ? replacement : '');
    if (!tpl) return [];
    var warnings = [];
    var caps = Array.isArray(capturesList) ? capturesList : [];
    var maxIndex = caps.length;
    var namedMap = {};
    for (var c = 0; c < caps.length; c++) {
      if (caps[c] && caps[c].name) {
        namedMap[caps[c].name] = true;
      }
    }

    var i = 0;
    while (i < tpl.length) {
      if (tpl.charAt(i) === '$' && i + 1 < tpl.length) {
        var next = tpl.charAt(i + 1);
        if (next === '$') {
          i += 2;
          continue;
        }
        if (next >= '1' && next <= '9') {
          var twoStr = next;
          var nextIdx = i + 2;
          if (nextIdx < tpl.length && tpl.charAt(nextIdx) >= '0' && tpl.charAt(nextIdx) <= '9') {
            var twoDigit = next + tpl.charAt(nextIdx);
            if (parseInt(twoDigit, 10) > maxIndex && parseInt(next, 10) <= maxIndex) {
              twoStr = next;
            } else {
              twoStr = twoDigit;
              nextIdx++;
            }
          }
          var refNum = parseInt(twoStr, 10);
          if (refNum > maxIndex) {
            warnings.push('替换模板引用了 $' + refNum + '，但当前表达式仅有 ' + maxIndex + ' 个捕获组');
          }
          i = nextIdx;
          continue;
        }
        if (next === '<') {
          var closeIdx = tpl.indexOf('>', i + 2);
          if (closeIdx !== -1) {
            var gName = tpl.substring(i + 2, closeIdx);
            if (Object.keys(namedMap).length > 0 && !namedMap[gName]) {
              warnings.push('替换模板引用了命名捕获组 $<' + gName + '>，当前表达式未定义该名称');
            }
            i = closeIdx + 1;
            continue;
          }
        }
      }
      i++;
    }
    return warnings;
  }

  async function openSharedRegexEditor(options) {
    var opts = options && typeof options === 'object' ? options : {};
    var cleanScope = String(opts.scope || 'zhiyu').trim();
    if (cleanScope !== 'zhiyu' && cleanScope !== 'dream') cleanScope = 'zhiyu';
    var action = String(opts.action || 'create').trim() === 'edit' ? 'edit' : 'create';
    var ruleId = opts.ruleId ? String(opts.ruleId).trim() : null;
    var onSaved = typeof opts.onSaved === 'function' ? opts.onSaved : null;

    var existingRule = null;
    if (action === 'edit') {
      if (!ruleId) {
        notifyToast('缺少要编辑的正则规则 ID');
        return;
      }
      try {
        if (global.AiWorkspaceStorage && typeof global.AiWorkspaceStorage.getRegexRule === 'function') {
          existingRule = await global.AiWorkspaceStorage.getRegexRule(cleanScope, ruleId);
        }
      } catch (_) {}
      if (!existingRule) {
        notifyToast('未找到该正则规则或当前模块无权访问');
        return;
      }
    }

    var uid = 're' + (++_regexEditorInstanceSeq) + '_';
    var idOf = function(name) { return uid + name; };

    var initialMode = existingRule ? (existingRule.mode === 'tool' ? 'tool' : 'general') : 'general';
    var currentCategory = existingRule && existingRule.mode === 'tool' && existingRule.category
      ? existingRule.category
      : 'component';
    var currentComponentType = existingRule && existingRule.mode === 'tool' && existingRule.category === 'component' && existingRule.toolOptions
      ? (existingRule.toolOptions.componentType === 'dynamic' ? 'dynamic' : 'static')
      : 'static';

    var generalDraft = {
      name: existingRule ? (existingRule.name || '') : '',
      description: existingRule ? (existingRule.description || '') : '',
      target: existingRule && existingRule.mode === 'general' ? (existingRule.target || '') : '',
      pattern: existingRule && existingRule.mode === 'general' ? (existingRule.pattern || '') : '',
      flags: existingRule && existingRule.mode === 'general' ? (existingRule.flags || 'g') : 'g',
      replacement: existingRule && existingRule.mode === 'general' ? (existingRule.replacement != null ? existingRule.replacement : '') : '',
      enabled: existingRule ? (existingRule.enabled !== false) : true,
      userVisible: existingRule ? (existingRule.userVisible === true) : false
    };

    var toolCommon = {
      name: existingRule ? (existingRule.name || '') : '',
      description: existingRule ? (existingRule.description || '') : '',
      enabled: existingRule ? (existingRule.enabled !== false) : true,
      userVisible: existingRule ? (existingRule.userVisible === true) : false
    };

    var localCssDraft = {
      css: (existingRule && typeof existingRule.localCss === 'string') ? existingRule.localCss : '',
      enabled: Boolean(existingRule && existingRule.localCssEnabled === true),
      useGlobalCss: existingRule ? (existingRule.useGlobalCss !== false) : true
    };
    var aiOutputMod = global.AiWorkspaceRegexAIOutput || null;
    var rawExistingAO = (existingRule && existingRule.aiOutput && typeof existingRule.aiOutput === 'object')
      ? existingRule.aiOutput
      : {};
    var aiOutputDraft = (aiOutputMod && typeof aiOutputMod.normalizeAIOutputConfig === 'function')
      ? aiOutputMod.normalizeAIOutputConfig(rawExistingAO)
      : {
          enabled: rawExistingAO.enabled === true,
          template: rawExistingAO.template != null ? String(rawExistingAO.template) : '',
          timing: String(rawExistingAO.timing || 'replyEnd').trim() || 'replyEnd',
          timingCondition: rawExistingAO.timingCondition != null ? String(rawExistingAO.timingCondition) : '',
          requirements: rawExistingAO.requirements != null ? String(rawExistingAO.requirements) : '',
          constraints: rawExistingAO.constraints != null ? String(rawExistingAO.constraints) : '',
          customInstruction: rawExistingAO.customInstruction != null ? String(rawExistingAO.customInstruction) : '',
          instructionMode: rawExistingAO.instructionMode === 'custom' ? 'custom' : 'structured',
          outputGroup: rawExistingAO.outputGroup != null ? String(rawExistingAO.outputGroup).trim() : '',
          initialStateExample: rawExistingAO.initialStateExample != null ? String(rawExistingAO.initialStateExample) : '',
          revision: Number(rawExistingAO.revision) || 1,
          schemaVersion: 1
        };
    var aiOutputRuntime = {
      expanded: false,
      manualEdited: Boolean(aiOutputDraft.instructionMode === 'custom' && String(aiOutputDraft.customInstruction || '').trim()),
      aiBusy: false,
      abortCtrl: null,
      pendingDraft: null,
      lastError: ''
    };
    var aiOutputGlobalEnabled = Boolean(
      aiOutputMod && typeof aiOutputMod.isAIOutputInjectionEnabled === 'function' &&
      aiOutputMod.isAIOutputInjectionEnabled(cleanScope)
    );
    var aiOutputRuleKey = (existingRule && existingRule.id) ? String(existingRule.id) : ('draft_' + cleanScope + '_' + Date.now());

    var isDynamicExistingComp = !!(existingRule && existingRule.mode === 'tool' && existingRule.category === 'component' && existingRule.toolOptions && existingRule.toolOptions.componentType === 'dynamic');
    var isStaticExistingComp = !!(existingRule && existingRule.mode === 'tool' && existingRule.category === 'component' && (!existingRule.toolOptions || existingRule.toolOptions.componentType !== 'dynamic'));
    var isSymbolExisting = !!(existingRule && existingRule.mode === 'tool' && existingRule.category === 'symbol');
    var isTextStyleExisting = !!(existingRule && existingRule.mode === 'tool' && existingRule.category === 'textStyle');
    var isFilterExisting = !!(existingRule && existingRule.mode === 'tool' && existingRule.category === 'filter');

    var initialDynamicCaps = [];
    var dynamicGeneratedPattern = null;
    if (isDynamicExistingComp) {
      if (existingRule.target && global.AiWorkspaceRegexTools && typeof global.AiWorkspaceRegexTools.generateRegexFromTool === 'function') {
        var preComp = global.AiWorkspaceRegexTools.generateRegexFromTool({
          category: 'component',
          target: existingRule.target,
          options: { componentType: 'dynamic', flags: existingRule.flags || 'g' }
        });
        if (preComp && preComp.ok && preComp.pattern === existingRule.pattern) {
          initialDynamicCaps = preComp.captures || [];
          dynamicGeneratedPattern = existingRule.pattern || '';
        }
      } else if (Array.isArray(existingRule.captures) && existingRule.captures.length > 0) {
        initialDynamicCaps = existingRule.captures;
        dynamicGeneratedPattern = existingRule.pattern || '';
      }
    }

    var initialSymbolCaps = [{ index: 1, fieldName: 'content', label: '符号内部内容' }];
    var symbolGeneratedPattern = null;
    if (isSymbolExisting) {
      if (global.AiWorkspaceRegexTools && typeof global.AiWorkspaceRegexTools.generateRegexFromTool === 'function') {
        var preSym = global.AiWorkspaceRegexTools.generateRegexFromTool({
          category: 'symbol',
          target: '',
          options: Object.assign({}, existingRule.toolOptions || {}, { flags: existingRule.flags || 'g' })
        });
        if (preSym && preSym.ok && preSym.pattern === existingRule.pattern) {
          initialSymbolCaps = Array.isArray(preSym.captures) && preSym.captures.length > 0 ? preSym.captures : initialSymbolCaps;
          symbolGeneratedPattern = existingRule.pattern || '';
        } else {
          initialSymbolCaps = [];
          symbolGeneratedPattern = null;
        }
      } else {
        symbolGeneratedPattern = existingRule.pattern || '';
      }
    }

    var toolDrafts = {
      component: {
        static: {
          target: isStaticExistingComp ? (existingRule.target || '') : '',
          pattern: isStaticExistingComp ? (existingRule.pattern || '') : '',
          flags: isStaticExistingComp ? (existingRule.flags || 'g') : 'g',
          replacement: isStaticExistingComp ? (existingRule.replacement || '') : '',
          captures: [],
          generatedPattern: isStaticExistingComp ? (existingRule.pattern || '') : null
        },
        dynamic: {
          target: isDynamicExistingComp ? (existingRule.target || '') : '',
          pattern: isDynamicExistingComp ? (existingRule.pattern || '') : '',
          flags: isDynamicExistingComp ? (existingRule.flags || 'g') : 'g',
          replacement: isDynamicExistingComp ? (existingRule.replacement || '') : '',
          captures: initialDynamicCaps,
          generatedPattern: dynamicGeneratedPattern
        }
      },
      symbol: {
        startSymbol: isSymbolExisting && existingRule.toolOptions ? (existingRule.toolOptions.startSymbol || '“') : '“',
        endSymbol: isSymbolExisting && existingRule.toolOptions ? (existingRule.toolOptions.endSymbol || '”') : '”',
        allowMultiline: isSymbolExisting && existingRule.toolOptions ? (existingRule.toolOptions.allowMultiline === true) : false,
        target: isSymbolExisting ? (existingRule.target || '') : '',
        pattern: isSymbolExisting ? (existingRule.pattern || '') : '',
        flags: isSymbolExisting ? (existingRule.flags || 'g') : 'g',
        replacement: isSymbolExisting ? (existingRule.replacement || '') : '',
        captures: initialSymbolCaps,
        generatedPattern: symbolGeneratedPattern
      },
      textStyle: {
        styleType: isTextStyleExisting && existingRule.toolOptions ? (existingRule.toolOptions.styleType || 'text') : 'text',
        keywords: isTextStyleExisting && existingRule.toolOptions && Array.isArray(existingRule.toolOptions.keywords)
          ? existingRule.toolOptions.keywords.join('\n')
          : (isTextStyleExisting && existingRule.target ? existingRule.target : ''),
        caseSensitive: isTextStyleExisting && existingRule.toolOptions ? (existingRule.toolOptions.caseSensitive !== false) : true,
        textStyle: isTextStyleExisting && existingRule.toolOptions && existingRule.toolOptions.textStyle
          ? Object.assign({}, existingRule.toolOptions.textStyle)
          : { color: '#369b75', bold: true },
        emojiContent: isTextStyleExisting && existingRule.toolOptions ? (existingRule.toolOptions.emojiContent || '') : '',
        imageContent: isTextStyleExisting && existingRule.toolOptions && existingRule.toolOptions.imageContent
          ? Object.assign({}, existingRule.toolOptions.imageContent)
          : {},
        target: isTextStyleExisting ? (existingRule.target || '') : '',
        pattern: isTextStyleExisting ? (existingRule.pattern || '') : '',
        flags: isTextStyleExisting ? (existingRule.flags || 'g') : 'g',
        replacement: isTextStyleExisting ? (existingRule.replacement || '') : '',
        captures: [],
        generatedPattern: isTextStyleExisting ? (existingRule.pattern || '') : null,
        lastAutoReplacement: isTextStyleExisting ? (existingRule.replacement || '') : null,
        pendingReplacement: null
      },
      filter: {
        filterType: isFilterExisting && existingRule.toolOptions ? (existingRule.toolOptions.filterType || 'literal') : 'literal',
        keywords: isFilterExisting && existingRule.toolOptions && Array.isArray(existingRule.toolOptions.keywords)
          ? existingRule.toolOptions.keywords.join('\n')
          : (isFilterExisting && (!existingRule.toolOptions || existingRule.toolOptions.filterType === 'literal') && existingRule.target ? existingRule.target : ''),
        caseSensitive: isFilterExisting && existingRule.toolOptions ? (existingRule.toolOptions.caseSensitive !== false) : true,
        startSymbol: isFilterExisting && existingRule.toolOptions ? (existingRule.toolOptions.startSymbol || '[隐藏]') : '[隐藏]',
        endSymbol: isFilterExisting && existingRule.toolOptions ? (existingRule.toolOptions.endSymbol || '[/隐藏]') : '[/隐藏]',
        allowMultiline: isFilterExisting && existingRule.toolOptions ? (existingRule.toolOptions.allowMultiline !== false) : true,
        tagName: isFilterExisting && existingRule.toolOptions ? (existingRule.toolOptions.tagName || 'thoughts') : 'thoughts',
        target: isFilterExisting ? (existingRule.target || '') : '',
        pattern: isFilterExisting ? (existingRule.pattern || '') : '',
        flags: isFilterExisting ? (existingRule.flags || 'g') : 'g',
        replacement: isFilterExisting ? (existingRule.replacement != null ? existingRule.replacement : '') : '',
        captures: [],
        generatedPattern: isFilterExisting ? (existingRule.pattern || '') : null,
        pendingReplacement: null
      }
    };

    function getCurrentToolDraft() {
      if (currentCategory === 'component') {
        return toolDrafts.component[currentComponentType] || toolDrafts.component.static;
      }
      return toolDrafts[currentCategory] || toolDrafts.symbol;
    }

    var currentMode = initialMode;
    var capturePanelOpen = true;
    var matchDetailsOpen = false;
    var lastFocusedRepInfo = { role: null, start: null, end: null };

    var testState = {
      input: '',
      status: 'idle',
      activeRequestId: null,
      latestSeq: 0,
      isStale: false,
      result: null
    };

    var previewApi = global.AiWorkspaceRegexPreview;
    var initialPreviewMode = (previewApi && typeof previewApi.getRecommendedPreviewMode === 'function')
      ? previewApi.getRecommendedPreviewMode({ mode: currentMode, category: currentCategory })
      : 'text';
    var initialGlobalCssRec = (global.AiWorkspaceStorage && typeof global.AiWorkspaceStorage.getRegexGlobalCssSync === 'function')
      ? global.AiWorkspaceStorage.getRegexGlobalCssSync(cleanScope)
      : null;
    var previewState = {
      mode: initialPreviewMode,
      userChangedMode: false,
      themeMode: 'follow',
      expanded: false,
      applyGlobalCss: initialGlobalCssRec ? !!initialGlobalCssRec.enabled : false,
      userChangedApplyGlobalCss: false
    };
    var previewController = (previewApi && typeof previewApi.createPreviewController === 'function')
      ? previewApi.createPreviewController({
          scope: cleanScope,
          instanceId: uid,
          initialMode: previewState.mode,
          initialThemeMode: previewState.themeMode
        })
      : null;
    var editorGlobalCssUnsub = null;

    function cancelActiveTestRun() {
      if (testState.activeRequestId && global.AiWorkspaceRegexTest && typeof global.AiWorkspaceRegexTest.cancelRegexTest === 'function') {
        global.AiWorkspaceRegexTest.cancelRegexTest(testState.activeRequestId);
      }
      testState.activeRequestId = null;
      if (testState.status === 'running') {
        testState.status = 'idle';
      }
    }

    function destroyPreviewResources() {
      if (typeof editorGlobalCssUnsub === 'function') {
        try { editorGlobalCssUnsub(); } catch (_) {}
        editorGlobalCssUnsub = null;
      }
      if (previewController && typeof previewController.destroy === 'function') {
        previewController.destroy();
      }
    }

    function getActiveDraftState() {
      if (currentMode === 'general') {
        return {
          mode: 'general',
          category: null,
          pattern: generalDraft.pattern || '',
          flags: (generalDraft.flags || '').trim() || 'g',
          replacement: generalDraft.replacement != null ? generalDraft.replacement : '',
          replacementRole: 'general-replacement',
          genCaptures: [],
          patternMatchesGenerated: false
        };
      }
      var td = getCurrentToolDraft();
      var repRole = 'comp-replacement';
      if (currentCategory === 'symbol') repRole = 'sym-replacement';
      else if (currentCategory === 'textStyle') repRole = 'ts-replacement';
      else if (currentCategory === 'filter') repRole = 'filter-replacement';

      return {
        mode: 'tool',
        category: currentCategory,
        pattern: td.pattern || '',
        flags: (td.flags || '').trim() || 'g',
        replacement: td.replacement != null ? td.replacement : '',
        replacementRole: repRole,
        genCaptures: td.captures || [],
        patternMatchesGenerated: Boolean(td.generatedPattern && td.generatedPattern === td.pattern)
      };
    }

    function renderCapturesHtml(caps) {
      if (!Array.isArray(caps) || caps.length === 0) {
        return '<span style="color:var(--aiw-hint);">暂无特定字段映射（生成动态组件或符号匹配后将显示字段说明）</span>';
      }
      return caps.map(function(c) {
        return '<div style="display:flex;align-items:center;justify-content:space-between;padding:4px 0;border-bottom:1px dashed var(--aiw-border);">' +
          '<div><strong style="color:var(--aiw-pink-deep);">$' + escapeHtml(c.index) + '</strong> &nbsp; <code style="background:var(--aiw-surface-2);padding:2px 5px;border-radius:4px;">' + escapeHtml(c.fieldName || c.name || ('group_' + c.index)) + '</code></div>' +
          '<div style="color:var(--aiw-hint);">说明: ' + escapeHtml(c.label || '') + '</div>' +
        '</div>';
      }).join('');
    }

    var modalTitle = action === 'edit' ? '编辑正则规则' : '新建正则规则';
    var hasInitialNote = Boolean((currentMode === 'general' ? generalDraft.description : toolCommon.description || '').trim());
    var hasAttemptedValidate = (action === 'edit');
    var activeTab = 'config';

    var subHeaderHtml =
      '<div class="aiw-regex-editor-tabs" role="tablist" aria-label="正则编辑器页签">' +
        '<button type="button" class="aiw-regex-editor-tab is-active" role="tab" aria-selected="true" data-re-tab="config">规则配置</button>' +
        '<button type="button" class="aiw-regex-editor-tab" role="tab" aria-selected="false" data-re-tab="test">正则测试</button>' +
        '<button type="button" class="aiw-regex-editor-tab" role="tab" aria-selected="false" data-re-tab="preview">效果预览</button>' +
      '</div>';

    var bodyHtml =
      '<div class="aiw-regex-editor-grid" data-re="root">' +
        // ===== Tab 1: 规则配置 =====
        '<div class="aiw-regex-tab-pane is-active" data-re-pane="config" role="tabpanel">' +
          '<div>' +
            '<div class="aiw-regex-label-row">' +
              '<label class="aiw-regex-label" style="margin-bottom:0;" for="' + idOf('name') + '">规则名称 <span style="color:#ef4444;">*</span></label>' +
              '<button type="button" class="aiw-regex-note-toggle" data-re="note-toggle">' +
                '<i class="fa-solid ' + (hasInitialNote ? 'fa-minus' : 'fa-plus') + '" data-re="note-toggle-icon" style="font-size:11px;"></i> ' +
                '<span data-re="note-toggle-text">' + (hasInitialNote ? '收起备注' : '添加备注') + '</span>' +
              '</button>' +
            '</div>' +
            '<input type="text" id="' + idOf('name') + '" data-re="ed-name" class="aiw-field-input" value="' + escapeHtml(currentMode === 'general' ? generalDraft.name : toolCommon.name) + '" placeholder="为这条规则起个名字">' +
          '</div>' +

          '<div class="aiw-regex-note-wrap" data-re="note-wrap"' + (hasInitialNote ? '' : ' hidden') + '>' +
            '<label class="aiw-regex-label" for="' + idOf('desc') + '">备注</label>' +
            '<textarea id="' + idOf('desc') + '" data-re="ed-desc" class="aiw-field-textarea" rows="2" placeholder="填写该规则的用途说明（可选）">' + escapeHtml(currentMode === 'general' ? generalDraft.description : toolCommon.description) + '</textarea>' +
          '</div>' +

          '<div>' +
            '<label class="aiw-regex-label">创建模式</label>' +
            '<div class="aiw-regex-seg-control" role="radiogroup" aria-label="创建模式">' +
              '<button type="button" class="aiw-regex-seg-option' + (currentMode === 'general' ? ' is-active' : '') + '" data-re-mode-btn="general" aria-pressed="' + (currentMode === 'general' ? 'true' : 'false') + '">通用模式</button>' +
              '<button type="button" class="aiw-regex-seg-option' + (currentMode === 'tool' ? ' is-active' : '') + '" data-re-mode-btn="tool" aria-pressed="' + (currentMode === 'tool' ? 'true' : 'false') + '">工具模式</button>' +
            '</div>' +
            '<select id="' + idOf('mode') + '" data-re="ed-mode" hidden aria-hidden="true" tabindex="-1">' +
              '<option value="general"' + (currentMode === 'general' ? ' selected' : '') + '>通用模式</option>' +
              '<option value="tool"' + (currentMode === 'tool' ? ' selected' : '') + '>工具模式</option>' +
            '</select>' +
          '</div>' +

          '<div class="aiw-regex-field-group" data-re="ed-cat-wrap"' + (currentMode === 'tool' ? '' : ' hidden') + '>' +
            '<label class="aiw-regex-label">工具类型</label>' +
            '<div class="aiw-regex-cat-grid" role="radiogroup" aria-label="工具类型">' +
              '<button type="button" class="aiw-regex-cat-btn' + (currentCategory === 'component' ? ' is-active' : '') + '" data-re-cat-btn="component" aria-pressed="' + (currentCategory === 'component' ? 'true' : 'false') + '"><i class="fa-solid fa-code"></i><span>代码组件</span></button>' +
              '<button type="button" class="aiw-regex-cat-btn' + (currentCategory === 'symbol' ? ' is-active' : '') + '" data-re-cat-btn="symbol" aria-pressed="' + (currentCategory === 'symbol' ? 'true' : 'false') + '"><i class="fa-solid fa-quote-left"></i><span>符号匹配</span></button>' +
              '<button type="button" class="aiw-regex-cat-btn' + (currentCategory === 'textStyle' ? ' is-active' : '') + '" data-re-cat-btn="textStyle" aria-pressed="' + (currentCategory === 'textStyle' ? 'true' : 'false') + '"><i class="fa-solid fa-font"></i><span>文本样式</span></button>' +
              '<button type="button" class="aiw-regex-cat-btn' + (currentCategory === 'filter' ? ' is-active' : '') + '" data-re-cat-btn="filter" aria-pressed="' + (currentCategory === 'filter' ? 'true' : 'false') + '"><i class="fa-solid fa-filter"></i><span>内容过滤</span></button>' +
            '</div>' +
            '<select id="' + idOf('category') + '" data-re="ed-category" hidden aria-hidden="true" tabindex="-1">' +
              '<option value="component"' + (currentCategory === 'component' ? ' selected' : '') + '>代码组件</option>' +
              '<option value="symbol"' + (currentCategory === 'symbol' ? ' selected' : '') + '>符号匹配</option>' +
              '<option value="textStyle"' + (currentCategory === 'textStyle' ? ' selected' : '') + '>文本样式</option>' +
              '<option value="filter"' + (currentCategory === 'filter' ? ' selected' : '') + '>内容过滤</option>' +
            '</select>' +
          '</div>' +

          // General mode section
          '<div data-re="general-section" class="aiw-regex-tool-group" style="display:flex;flex-direction:column;gap:12px;"' + (currentMode === 'general' ? '' : ' hidden') + '>' +
            '<div>' +
              '<label class="aiw-regex-label" for="' + idOf('general-pattern') + '">正则表达式</label>' +
              '<textarea id="' + idOf('general-pattern') + '" data-re="general-pattern" class="aiw-field-textarea aiw-mono-ta" rows="3" placeholder="输入 Pattern">' + escapeHtml(generalDraft.pattern) + '</textarea>' +
            '</div>' +
            '<div>' +
              '<div class="aiw-regex-label-row">' +
                '<label class="aiw-regex-label" style="margin-bottom:0;">修饰符</label>' +
                '<input type="text" data-re="general-flags" class="aiw-field-input aiw-mono-ta" value="' + escapeHtml(generalDraft.flags) + '" placeholder="g" style="width:64px;height:28px;min-height:28px;text-align:center;padding:2px 6px;font-size:12px;" title="手动输入修饰符">' +
              '</div>' +
              '<div data-re="flags-container" class="aiw-regex-flags-row">' +
                renderFlagCheckboxes(generalDraft.flags) +
              '</div>' +
            '</div>' +
            '<div data-re="general-preview" class="aiw-regex-expr-preview">/' + escapeHtml(generalDraft.pattern || '') + '/' + escapeHtml((generalDraft.flags || '').trim() || 'g') + '</div>' +
            '<div data-re="general-validation" style="font-size:12px;padding:7px 10px;border-radius:8px;display:none;"></div>' +
            '<div>' +
              '<label class="aiw-regex-label" for="' + idOf('general-replacement') + '">替换字符串</label>' +
              '<textarea id="' + idOf('general-replacement') + '" data-re="general-replacement" class="aiw-field-textarea aiw-mono-ta" rows="3" placeholder="输入替换文本，留空则过滤匹配内容">' + escapeHtml(generalDraft.replacement) + '</textarea>' +
            '</div>' +
            '<div>' +
              '<label class="aiw-regex-label" for="' + idOf('general-target') + '">作用对象（选填）</label>' +
              '<input type="text" id="' + idOf('general-target') + '" data-re="general-target" class="aiw-field-input" value="' + escapeHtml(generalDraft.target) + '" placeholder="选择器或目标说明">' +
            '</div>' +
          '</div>' +

          // Tool mode section (FIXED: uses hidden attribute instead of conflicting display:none;display:flex;)
          '<div data-re="tool-section" class="aiw-regex-tool-group" style="display:flex;flex-direction:column;gap:12px;"' + (currentMode === 'tool' ? '' : ' hidden') + '>' +

            // Component section
            '<div data-re="component-section" class="aiw-regex-tool-group" style="display:flex;flex-direction:column;gap:12px;"' + (currentCategory === 'component' ? '' : ' hidden') + '>' +
              '<div>' +
                '<label class="aiw-regex-label" for="' + idOf('comp-type') + '">组件类型</label>' +
                '<select id="' + idOf('comp-type') + '" data-re="comp-type" class="aiw-field-input">' +
                  '<option value="static"' + (currentComponentType === 'static' ? ' selected' : '') + '>静态组件</option>' +
                  '<option value="dynamic"' + (currentComponentType === 'dynamic' ? ' selected' : '') + '>动态组件 (XML)</option>' +
                '</select>' +
              '</div>' +
              '<div>' +
                '<div class="aiw-regex-label-row">' +
                  '<label class="aiw-regex-label" style="margin-bottom:0;" for="' + idOf('comp-target') + '">目标结构 <span style="color:#ef4444;">*</span></label>' +
                  '<button type="button" class="aiw-st-btn-secondary aiw-st-btn-sm" data-re="comp-generate-btn"><i class="fa-solid fa-wand-magic-sparkles"></i> 生成表达式</button>' +
                '</div>' +
                '<textarea id="' + idOf('comp-target') + '" data-re="comp-target" class="aiw-field-textarea aiw-mono-ta" rows="3" placeholder="静态组件填写固定字面量（如 [悬浮球]），动态组件填写 XML（如 <StatusBar><Time>时间</Time></StatusBar>）">' + escapeHtml(toolDrafts.component[currentComponentType].target) + '</textarea>' +
              '</div>' +
              '<div style="display:grid;grid-template-columns:1fr 76px;gap:8px;">' +
                '<div>' +
                  '<label class="aiw-regex-label" for="' + idOf('comp-pattern') + '">正则表达式</label>' +
                  '<textarea id="' + idOf('comp-pattern') + '" data-re="comp-pattern" class="aiw-field-textarea aiw-mono-ta" rows="2" placeholder="点击「生成表达式」后自动填充">' + escapeHtml(toolDrafts.component[currentComponentType].pattern) + '</textarea>' +
                '</div>' +
                '<div>' +
                  '<label class="aiw-regex-label" for="' + idOf('comp-flags') + '">修饰符</label>' +
                  '<input type="text" id="' + idOf('comp-flags') + '" data-re="comp-flags" class="aiw-field-input aiw-mono-ta" value="' + escapeHtml(toolDrafts.component[currentComponentType].flags) + '" placeholder="g" style="text-align:center;">' +
                '</div>' +
              '</div>' +
              '<div data-re="comp-captures-container"' + (currentComponentType === 'dynamic' ? '' : ' hidden') + '>' +
                '<label class="aiw-regex-label">字段映射</label>' +
                '<div data-re="comp-captures-box" class="aiw-regex-expr-preview" style="font-family:inherit;max-height:110px;">' +
                  renderCapturesHtml(toolDrafts.component[currentComponentType].captures) +
                '</div>' +
              '</div>' +
              '<div>' +
                '<label class="aiw-regex-label" for="' + idOf('comp-replacement') + '">替换字符串</label>' +
                '<textarea id="' + idOf('comp-replacement') + '" data-re="comp-replacement" class="aiw-field-textarea aiw-mono-ta" rows="3" placeholder="填写 HTML 组件或替换模板（支持 $1, $2 等）">' + escapeHtml(toolDrafts.component[currentComponentType].replacement) + '</textarea>' +
              '</div>' +
            '</div>' +

            // Symbol section
            '<div data-re="symbol-section" class="aiw-regex-tool-group" style="display:flex;flex-direction:column;gap:12px;"' + (currentCategory === 'symbol' ? '' : ' hidden') + '>' +
              '<div>' +
                '<label class="aiw-regex-label">常用预设</label>' +
                '<div style="display:flex;gap:6px;flex-wrap:wrap;">' +
                  renderSymbolPresetsHtml(SYMBOL_PRESETS, 'data-sym-preset') +
                '</div>' +
              '</div>' +
              '<div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">' +
                '<div>' +
                  '<label class="aiw-regex-label" for="' + idOf('sym-start') + '">开始符号 <span style="color:#ef4444;">*</span></label>' +
                  '<input type="text" id="' + idOf('sym-start') + '" data-re="sym-start" class="aiw-field-input" value="' + escapeHtml(toolDrafts.symbol.startSymbol || '“') + '" placeholder="例如：“ 或 [旁白]">' +
                '</div>' +
                '<div>' +
                  '<label class="aiw-regex-label" for="' + idOf('sym-end') + '">结束符号 <span style="color:#ef4444;">*</span></label>' +
                  '<input type="text" id="' + idOf('sym-end') + '" data-re="sym-end" class="aiw-field-input" value="' + escapeHtml(toolDrafts.symbol.endSymbol || '”') + '" placeholder="例如：” 或 [/旁白]">' +
                '</div>' +
              '</div>' +
              '<div class="aiw-regex-label-row" style="margin-bottom:0;">' +
                '<label style="display:inline-flex;align-items:center;gap:6px;cursor:pointer;font-size:13px;">' +
                  '<input type="checkbox" data-re="sym-multiline"' + (toolDrafts.symbol.allowMultiline ? ' checked' : '') + '>' +
                  '<span>允许跨行匹配</span>' +
                '</label>' +
                '<button type="button" class="aiw-st-btn-secondary aiw-st-btn-sm" data-re="sym-generate-btn"><i class="fa-solid fa-wand-magic-sparkles"></i> 生成表达式</button>' +
              '</div>' +
              '<div style="display:grid;grid-template-columns:1fr 76px;gap:8px;">' +
                '<div>' +
                  '<label class="aiw-regex-label" for="' + idOf('sym-pattern') + '">正则表达式</label>' +
                  '<textarea id="' + idOf('sym-pattern') + '" data-re="sym-pattern" class="aiw-field-textarea aiw-mono-ta" rows="2" placeholder="点击「生成表达式」后自动填充">' + escapeHtml(toolDrafts.symbol.pattern) + '</textarea>' +
                '</div>' +
                '<div>' +
                  '<label class="aiw-regex-label" for="' + idOf('sym-flags') + '">修饰符</label>' +
                  '<input type="text" id="' + idOf('sym-flags') + '" data-re="sym-flags" class="aiw-field-input aiw-mono-ta" value="' + escapeHtml(toolDrafts.symbol.flags) + '" placeholder="g" style="text-align:center;">' +
                '</div>' +
              '</div>' +
              '<div data-re="sym-captures-box" class="aiw-regex-expr-preview" style="font-family:inherit;max-height:90px;">' +
                renderCapturesHtml(toolDrafts.symbol.captures) +
              '</div>' +
              '<div>' +
                '<label class="aiw-regex-label" for="' + idOf('sym-replacement') + '">替换字符串</label>' +
                '<textarea id="' + idOf('sym-replacement') + '" data-re="sym-replacement" class="aiw-field-textarea aiw-mono-ta" rows="3" placeholder="支持 $1 引用内部内容，$& 引用完整匹配">' + escapeHtml(toolDrafts.symbol.replacement) + '</textarea>' +
              '</div>' +
            '</div>' +

            // Text Style section
            '<div data-re="textstyle-section" class="aiw-regex-tool-group" style="display:flex;flex-direction:column;gap:12px;"' + (currentCategory === 'textStyle' ? '' : ' hidden') + '>' +
              '<div>' +
                '<label class="aiw-regex-label" for="' + idOf('ts-type') + '">替换类型</label>' +
                '<select id="' + idOf('ts-type') + '" data-re="ts-type" class="aiw-field-input">' +
                  '<option value="text"' + (toolDrafts.textStyle.styleType === 'text' ? ' selected' : '') + '>文字样式</option>' +
                  '<option value="emoji"' + (toolDrafts.textStyle.styleType === 'emoji' ? ' selected' : '') + '>表情替换</option>' +
                  '<option value="image"' + (toolDrafts.textStyle.styleType === 'image' ? ' selected' : '') + '>图片替换</option>' +
                '</select>' +
              '</div>' +
              '<div>' +
                '<label class="aiw-regex-label" for="' + idOf('ts-keywords') + '">目标关键词（每行一个） <span style="color:#ef4444;">*</span></label>' +
                '<textarea id="' + idOf('ts-keywords') + '" data-re="ts-keywords" class="aiw-field-textarea aiw-mono-ta" rows="2" placeholder="例如：\n任务完成\n重要提示">' + escapeHtml(toolDrafts.textStyle.keywords) + '</textarea>' +
              '</div>' +
              '<label style="display:inline-flex;align-items:center;gap:6px;cursor:pointer;font-size:13px;">' +
                '<input type="checkbox" data-re="ts-casesensitive"' + (toolDrafts.textStyle.caseSensitive ? ' checked' : '') + '>' +
                '<span>区分大小写</span>' +
              '</label>' +

              '<div data-re="ts-panel-text" style="' + (toolDrafts.textStyle.styleType === 'text' ? 'display:flex;' : 'display:none;') + 'flex-direction:column;gap:8px;padding:10px;border-radius:10px;background:var(--aiw-surface, #f9fafb);">' +
                '<div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">' +
                  '<div><label class="aiw-regex-label" style="font-size:12px;">文字颜色</label><input type="text" data-re="ts-color" class="aiw-field-input" value="' + escapeHtml(toolDrafts.textStyle.textStyle.color || '') + '" placeholder="#369b75"></div>' +
                  '<div><label class="aiw-regex-label" style="font-size:12px;">背景色</label><input type="text" data-re="ts-bgcolor" class="aiw-field-input" value="' + escapeHtml(toolDrafts.textStyle.textStyle.backgroundColor || '') + '" placeholder="rgba(54,155,117,0.12)"></div>' +
                  '<div><label class="aiw-regex-label" style="font-size:12px;">字号</label><input type="text" data-re="ts-fontsize" class="aiw-field-input" value="' + escapeHtml(toolDrafts.textStyle.textStyle.fontSize || '') + '" placeholder="14px"></div>' +
                  '<div><label class="aiw-regex-label" style="font-size:12px;">内边距</label><input type="text" data-re="ts-padding" class="aiw-field-input" value="' + escapeHtml(toolDrafts.textStyle.textStyle.padding || '') + '" placeholder="2px 6px"></div>' +
                '</div>' +
                '<div style="display:flex;align-items:center;gap:14px;flex-wrap:wrap;font-size:12.5px;">' +
                  '<label style="display:inline-flex;align-items:center;gap:4px;cursor:pointer;"><input type="checkbox" data-re="ts-bold"' + (toolDrafts.textStyle.textStyle.bold ? ' checked' : '') + '> <span>加粗</span></label>' +
                  '<label style="display:inline-flex;align-items:center;gap:4px;cursor:pointer;"><input type="checkbox" data-re="ts-italic"' + (toolDrafts.textStyle.textStyle.italic ? ' checked' : '') + '> <span>斜体</span></label>' +
                  '<label style="display:inline-flex;align-items:center;gap:4px;cursor:pointer;"><input type="checkbox" data-re="ts-underline"' + (toolDrafts.textStyle.textStyle.underline ? ' checked' : '') + '> <span>下划线</span></label>' +
                  '<label style="display:inline-flex;align-items:center;gap:4px;cursor:pointer;"><input type="checkbox" data-re="ts-strikethrough"' + (toolDrafts.textStyle.textStyle.strikeThrough ? ' checked' : '') + '> <span>删除线</span></label>' +
                '</div>' +
                '<div><label class="aiw-regex-label" style="font-size:12px;">圆角</label><input type="text" data-re="ts-radius" class="aiw-field-input" value="' + escapeHtml(toolDrafts.textStyle.textStyle.borderRadius || '') + '" placeholder="4px"></div>' +
              '</div>' +

              '<div data-re="ts-panel-emoji" style="' + (toolDrafts.textStyle.styleType === 'emoji' ? 'display:flex;' : 'display:none;') + 'flex-direction:column;gap:8px;padding:10px;border-radius:10px;background:var(--aiw-surface, #f9fafb);">' +
                '<div><label class="aiw-regex-label" style="font-size:12px;">目标表情 / 符号 <span style="color:#ef4444;">*</span></label><input type="text" data-re="ts-emoji" class="aiw-field-input" value="' + escapeHtml(toolDrafts.textStyle.emojiContent || '') + '" placeholder="例如：✨ 或 (^_^)"></div>' +
              '</div>' +

              '<div data-re="ts-panel-image" style="' + (toolDrafts.textStyle.styleType === 'image' ? 'display:flex;' : 'display:none;') + 'flex-direction:column;gap:8px;padding:10px;border-radius:10px;background:var(--aiw-surface, #f9fafb);">' +
                '<div><label class="aiw-regex-label" style="font-size:12px;">图片地址 <span style="color:#ef4444;">*</span></label><input type="text" data-re="ts-img-src" class="aiw-field-input" value="' + escapeHtml(toolDrafts.textStyle.imageContent.src || '') + '" placeholder="https://example.com/icon.png"></div>' +
                '<div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">' +
                  '<div><label class="aiw-regex-label" style="font-size:12px;">替代文本</label><input type="text" data-re="ts-img-alt" class="aiw-field-input" value="' + escapeHtml(toolDrafts.textStyle.imageContent.alt || '') + '" placeholder="图标"></div>' +
                  '<div><label class="aiw-regex-label" style="font-size:12px;">对齐方式</label>' +
                    '<select data-re="ts-img-align" class="aiw-field-input">' +
                      '<option value="middle"' + ((toolDrafts.textStyle.imageContent.align || 'middle') === 'middle' ? ' selected' : '') + '>垂直居中</option>' +
                      '<option value="baseline"' + (toolDrafts.textStyle.imageContent.align === 'baseline' ? ' selected' : '') + '>基线</option>' +
                      '<option value="top"' + (toolDrafts.textStyle.imageContent.align === 'top' ? ' selected' : '') + '>顶部</option>' +
                      '<option value="bottom"' + (toolDrafts.textStyle.imageContent.align === 'bottom' ? ' selected' : '') + '>底部</option>' +
                    '</select>' +
                  '</div>' +
                  '<div><label class="aiw-regex-label" style="font-size:12px;">宽度</label><input type="text" data-re="ts-img-width" class="aiw-field-input" value="' + escapeHtml(toolDrafts.textStyle.imageContent.width || '') + '" placeholder="20px"></div>' +
                  '<div><label class="aiw-regex-label" style="font-size:12px;">高度</label><input type="text" data-re="ts-img-height" class="aiw-field-input" value="' + escapeHtml(toolDrafts.textStyle.imageContent.height || '') + '" placeholder="20px"></div>' +
                '</div>' +
                '<div><label class="aiw-regex-label" style="font-size:12px;">圆角</label><input type="text" data-re="ts-img-radius" class="aiw-field-input" value="' + escapeHtml(toolDrafts.textStyle.imageContent.borderRadius || '') + '" placeholder="4px"></div>' +
              '</div>' +

              '<button type="button" class="aiw-st-btn-secondary aiw-st-btn-sm aiw-st-btn-block" data-re="ts-generate-btn"><i class="fa-solid fa-wand-magic-sparkles"></i> 生成表达式与模板</button>' +

              '<div style="display:grid;grid-template-columns:1fr 76px;gap:8px;">' +
                '<div>' +
                  '<label class="aiw-regex-label" for="' + idOf('ts-pattern') + '">正则表达式</label>' +
                  '<textarea id="' + idOf('ts-pattern') + '" data-re="ts-pattern" class="aiw-field-textarea aiw-mono-ta" rows="2" placeholder="生成后自动填充">' + escapeHtml(toolDrafts.textStyle.pattern) + '</textarea>' +
                '</div>' +
                '<div>' +
                  '<label class="aiw-regex-label" for="' + idOf('ts-flags') + '">修饰符</label>' +
                  '<input type="text" id="' + idOf('ts-flags') + '" data-re="ts-flags" class="aiw-field-input aiw-mono-ta" value="' + escapeHtml(toolDrafts.textStyle.flags) + '" placeholder="g" style="text-align:center;">' +
                '</div>' +
              '</div>' +

              '<div data-re="ts-overwrite-bar" class="aiw-regex-warn-banner" style="display:none;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">' +
                '<span>检测到已有手动编辑的替换模板，已保留当前内容。</span>' +
                '<button type="button" class="aiw-st-btn-secondary aiw-st-btn-sm" data-re="ts-apply-rep-btn">覆盖为新生成模板</button>' +
              '</div>' +

              '<div>' +
                '<label class="aiw-regex-label" for="' + idOf('ts-replacement') + '">替换字符串</label>' +
                '<textarea id="' + idOf('ts-replacement') + '" data-re="ts-replacement" class="aiw-field-textarea aiw-mono-ta" rows="3" placeholder="替换模板（支持 $& 引用原文本）">' + escapeHtml(toolDrafts.textStyle.replacement) + '</textarea>' +
              '</div>' +
            '</div>' +

            // Filter section
            '<div data-re="filter-section" class="aiw-regex-tool-group" style="display:flex;flex-direction:column;gap:12px;"' + (currentCategory === 'filter' ? '' : ' hidden') + '>' +
              '<div>' +
                '<label class="aiw-regex-label" for="' + idOf('filter-type') + '">过滤类型</label>' +
                '<select id="' + idOf('filter-type') + '" data-re="filter-type" class="aiw-field-input">' +
                  '<option value="literal"' + (toolDrafts.filter.filterType === 'literal' ? ' selected' : '') + '>固定文本 / 多关键词</option>' +
                  '<option value="symbol"' + (toolDrafts.filter.filterType === 'symbol' ? ' selected' : '') + '>符号起止区间</option>' +
                  '<option value="xml"' + (toolDrafts.filter.filterType === 'xml' ? ' selected' : '') + '>XML 标签块</option>' +
                '</select>' +
              '</div>' +

              '<div data-re="filter-panel-literal" style="' + (toolDrafts.filter.filterType === 'literal' ? 'display:flex;' : 'display:none;') + 'flex-direction:column;gap:8px;padding:10px;border-radius:10px;background:var(--aiw-surface, #f9fafb);">' +
                '<div>' +
                  '<label class="aiw-regex-label" style="font-size:12px;">过滤关键词（每行一个） <span style="color:#ef4444;">*</span></label>' +
                  '<textarea data-re="filter-keywords" class="aiw-field-textarea aiw-mono-ta" rows="2" placeholder="例如：\n[系统提示]\n免责声明">' + escapeHtml(toolDrafts.filter.keywords) + '</textarea>' +
                '</div>' +
                '<label style="display:inline-flex;align-items:center;gap:6px;cursor:pointer;font-size:12.5px;">' +
                  '<input type="checkbox" data-re="filter-casesensitive"' + (toolDrafts.filter.caseSensitive ? ' checked' : '') + '>' +
                  '<span>区分大小写</span>' +
                '</label>' +
              '</div>' +

              '<div data-re="filter-panel-symbol" style="' + (toolDrafts.filter.filterType === 'symbol' ? 'display:flex;' : 'display:none;') + 'flex-direction:column;gap:8px;padding:10px;border-radius:10px;background:var(--aiw-surface, #f9fafb);">' +
                '<div style="display:flex;gap:6px;flex-wrap:wrap;">' +
                  renderSymbolPresetsHtml(FILTER_SYMBOL_PRESETS, 'data-filter-preset') +
                '</div>' +
                '<div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">' +
                  '<div><label class="aiw-regex-label" style="font-size:12px;">开始标记 <span style="color:#ef4444;">*</span></label><input type="text" data-re="filter-start" class="aiw-field-input" value="' + escapeHtml(toolDrafts.filter.startSymbol || '[隐藏]') + '"></div>' +
                  '<div><label class="aiw-regex-label" style="font-size:12px;">结束标记 <span style="color:#ef4444;">*</span></label><input type="text" data-re="filter-end" class="aiw-field-input" value="' + escapeHtml(toolDrafts.filter.endSymbol || '[/隐藏]') + '"></div>' +
                '</div>' +
                '<label style="display:inline-flex;align-items:center;gap:6px;cursor:pointer;font-size:12.5px;">' +
                  '<input type="checkbox" data-re="filter-multiline"' + (toolDrafts.filter.allowMultiline ? ' checked' : '') + '>' +
                  '<span>允许跨行过滤</span>' +
                '</label>' +
              '</div>' +

              '<div data-re="filter-panel-xml" style="' + (toolDrafts.filter.filterType === 'xml' ? 'display:flex;' : 'display:none;') + 'flex-direction:column;gap:8px;padding:10px;border-radius:10px;background:var(--aiw-surface, #f9fafb);">' +
                '<div>' +
                  '<label class="aiw-regex-label" style="font-size:12px;">XML 标签名称 <span style="color:#ef4444;">*</span></label>' +
                  '<input type="text" data-re="filter-tagname" class="aiw-field-input aiw-mono-ta" value="' + escapeHtml(toolDrafts.filter.tagName || 'thoughts') + '" placeholder="例如：thoughts 或 thinking">' +
                '</div>' +
                '<div class="aiw-regex-hint">将匹配完整 &lt;tag&gt;...&lt;/tag&gt; 区块并移除。</div>' +
              '</div>' +

              '<button type="button" class="aiw-st-btn-secondary aiw-st-btn-sm aiw-st-btn-block" data-re="filter-generate-btn"><i class="fa-solid fa-wand-magic-sparkles"></i> 生成过滤表达式</button>' +

              '<div style="display:grid;grid-template-columns:1fr 76px;gap:8px;">' +
                '<div>' +
                  '<label class="aiw-regex-label" for="' + idOf('filter-pattern') + '">正则表达式</label>' +
                  '<textarea id="' + idOf('filter-pattern') + '" data-re="filter-pattern" class="aiw-field-textarea aiw-mono-ta" rows="2" placeholder="生成后自动填充">' + escapeHtml(toolDrafts.filter.pattern) + '</textarea>' +
                '</div>' +
                '<div>' +
                  '<label class="aiw-regex-label" for="' + idOf('filter-flags') + '">修饰符</label>' +
                  '<input type="text" id="' + idOf('filter-flags') + '" data-re="filter-flags" class="aiw-field-input aiw-mono-ta" value="' + escapeHtml(toolDrafts.filter.flags) + '" placeholder="g" style="text-align:center;">' +
                '</div>' +
              '</div>' +

              '<div data-re="filter-overwrite-bar" class="aiw-regex-warn-banner" style="display:none;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">' +
                '<span>保留了你手动填写的替换字符串。过滤规则通常需置为空以删除内容。</span>' +
                '<button type="button" class="aiw-st-btn-secondary aiw-st-btn-sm" data-re="filter-apply-rep-btn">置为空</button>' +
              '</div>' +

              '<div>' +
                '<label class="aiw-regex-label" for="' + idOf('filter-replacement') + '">替换字符串</label>' +
                '<textarea id="' + idOf('filter-replacement') + '" data-re="filter-replacement" class="aiw-field-textarea aiw-mono-ta" rows="2" placeholder="留空表示删除匹配到的内容">' + escapeHtml(toolDrafts.filter.replacement) + '</textarea>' +
              '</div>' +
            '</div>' +
          '</div>' +

          // Shared Capture Variable Panel (Collapsed by default)
          '<div class="aiw-regex-capture-collapse" data-re="capture-panel" style="background:transparent;border:none;border-top:1px solid var(--aiw-border,rgba(0,0,0,0.08));border-radius:0;">' +
            '<button type="button" class="aiw-regex-capture-toggle" data-re="capture-toggle" style="padding:10px 2px;background:transparent;">' +
              '<span><i class="fa-solid fa-code" style="margin-right:6px;color:var(--aiw-pink-deep);font-size:12px;"></i>捕获变量与快捷插入 <span data-re="capture-count-badge" style="color:var(--aiw-hint);font-weight:500;"></span></span>' +
              '<i class="fa-solid fa-chevron-down" data-re="capture-chevron" style="font-size:12px;color:var(--aiw-hint);"></i>' +
            '</button>' +
            '<div class="aiw-regex-capture-body" data-re="capture-body" hidden style="padding:6px 0 4px;">' +
              '<div class="aiw-regex-hint">点击下方变量芯片插入到替换字符串光标位置：</div>' +
              '<div class="aiw-regex-var-chips" data-re="capture-builtin-chips"></div>' +
              '<div class="aiw-regex-var-chips" data-re="capture-group-chips"></div>' +
              '<div data-re="capture-meta-status" class="aiw-regex-hint"></div>' +
              '<div data-re="capture-warnings" style="display:flex;flex-direction:column;gap:4px;"></div>' +
            '</div>' +
          '</div>' +

          // Shared AI Output Linkage Panel (Collapsed by default, available in both Tool & General modes)
          '<div class="aiw-regex-capture-collapse" data-re="ao-panel" style="background:transparent;border:none;border-top:1px solid var(--aiw-border,rgba(0,0,0,0.08));border-radius:0;">' +
            '<button type="button" class="aiw-regex-capture-toggle" data-re="ao-toggle" aria-expanded="false" style="padding:10px 2px;background:transparent;">' +
              '<span><i class="fa-solid fa-wand-magic-sparkles" style="margin-right:6px;color:var(--aiw-pink-deep);font-size:12px;"></i>AI 输出联动 <span data-re="ao-status-badge" style="color:var(--aiw-hint);font-weight:500;font-size:12px;">' + (aiOutputDraft.enabled ? '· 已启用' : '· 未启用') + '</span></span>' +
              '<i class="fa-solid fa-chevron-down" data-re="ao-chevron" style="font-size:12px;color:var(--aiw-hint);"></i>' +
            '</button>' +
            '<div class="aiw-regex-capture-body" data-re="ao-body" hidden style="padding:8px 0 6px;display:flex;flex-direction:column;gap:10px;">' +
              '<div class="aiw-regex-hint" data-re="ao-gate-notice" style="padding:7px 9px;border-radius:8px;background:var(--aiw-surface-2,rgba(0,0,0,0.03));line-height:1.5;">' +
                (function() {
                  if (!aiOutputGlobalEnabled) {
                    return '说明：当前业务「AI 输出联动」全局注入开关已关闭，保存后不会注入正式 AI 请求。';
                  }
                  var lastDiag = (aiOutputMod && typeof aiOutputMod.getLastRequestDiagnostic === 'function')
                    ? aiOutputMod.getLastRequestDiagnostic(cleanScope)
                    : null;
                  if (!lastDiag) {
                    return '正式注入已就绪：保存并启用后，下一次正式聊天请求将自动携带此指令（不注入摘要/凝练/记忆提取任务）。';
                  }
                  if (lastDiag.injected) {
                    return '最近一次正式请求已注入（共 ' + lastDiag.instructionCount + ' 条，' + lastDiag.totalChars + ' 字符）；不注入内部摘要/记忆任务。';
                  }
                  return '最近一次正式请求未注入（原因：' + (lastDiag.reason || '无匹配启用规则') + '）。保存并启用后将在下一次请求生效。';
                })() +
              '</div>' +

              '<label class="aiw-regex-switch-row" style="padding:6px 0;">' +
                '<div>' +
                  '<div class="aiw-regex-switch-title">启用 AI 输出联动</div>' +
                  '<div class="aiw-regex-switch-sub">告诉 AI 何时及如何输出供本规则匹配的结构</div>' +
                '</div>' +
                '<span class="aiw-switch" style="margin:0;">' +
                  '<input type="checkbox" data-re="ao-enabled"' + (aiOutputDraft.enabled ? ' checked' : '') + '>' +
                  '<span class="aiw-switch-track"></span>' +
                '</span>' +
              '</label>' +

              '<div>' +
                '<div class="aiw-regex-label-row">' +
                  '<label class="aiw-regex-label" style="margin-bottom:0;" for="' + idOf('ao-template') + '">输出结构</label>' +
                  '<button type="button" class="aiw-st-btn-secondary aiw-st-btn-sm" data-re="ao-use-target" style="padding:3px 8px;font-size:11.5px;">使用当前目标结构</button>' +
                '</div>' +
                '<textarea id="' + idOf('ao-template') + '" data-re="ao-template" class="aiw-field-textarea aiw-mono-ta" rows="4" placeholder="例如：\n<StatusBar>\n  <Affection>20%</Affection>\n  <Mood>平静</Mood>\n</StatusBar>">' + escapeHtml(aiOutputDraft.template || '') + '</textarea>' +
              '</div>' +

              '<div>' +
                '<label class="aiw-regex-label" for="' + idOf('ao-timing') + '">何时输出</label>' +
                '<select id="' + idOf('ao-timing') + '" data-re="ao-timing" class="aiw-field-input" style="min-height:38px;">' +
                  '<option value="replyEnd"' + (aiOutputDraft.timing === 'replyEnd' ? ' selected' : '') + '>每次回复结束时</option>' +
                  '<option value="replyStart"' + (aiOutputDraft.timing === 'replyStart' ? ' selected' : '') + '>每次回复开始时</option>' +
                  '<option value="condition"' + (aiOutputDraft.timing === 'condition' ? ' selected' : '') + '>符合指定条件时</option>' +
                  '<option value="greetingOnly"' + (aiOutputDraft.timing === 'greetingOnly' ? ' selected' : '') + '>仅在开场白中</option>' +
                  '<option value="custom"' + (aiOutputDraft.timing === 'custom' ? ' selected' : '') + '>自定义说明</option>' +
                '</select>' +
                '<input type="text" data-re="ao-timing-cond" class="aiw-field-input" style="margin-top:6px;' + ((aiOutputDraft.timing === 'condition' || aiOutputDraft.timing === 'custom') ? '' : 'display:none;') + '" placeholder="填写触发条件或自定义时机说明..." value="' + escapeHtml(aiOutputDraft.timingCondition || '') + '">' +
              '</div>' +

              '<div>' +
                '<label class="aiw-regex-label" for="' + idOf('ao-requirements') + '">内容要求</label>' +
                '<textarea id="' + idOf('ao-requirements') + '" data-re="ao-requirements" class="aiw-field-textarea" rows="2" placeholder="例如：根据当前剧情更新角色好感度、心情及状态。">' + escapeHtml(aiOutputDraft.requirements || '') + '</textarea>' +
              '</div>' +

              '<div>' +
                '<label class="aiw-regex-label" for="' + idOf('ao-constraints') + '">强制约束</label>' +
                '<textarea id="' + idOf('ao-constraints') + '" data-re="ao-constraints" class="aiw-field-textarea" rows="2" placeholder="例如：严格保持 XML 标签名称及顺序，不得省略字段，不在标签之间添加解释。">' + escapeHtml(aiOutputDraft.constraints || '') + '</textarea>' +
              '</div>' +

              '<div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">' +
                '<button type="button" class="aiw-st-btn-secondary aiw-st-btn-sm" data-re="ao-gen-local" style="min-height:36px;"><i class="fa-solid fa-bolt"></i> 本地生成指令</button>' +
                '<button type="button" class="aiw-st-btn-primary aiw-st-btn-sm" data-re="ao-gen-ai" style="min-height:36px;"><i class="fa-solid fa-sparkles"></i> AI 一键生成指令</button>' +
                '<button type="button" class="aiw-st-btn-secondary aiw-st-btn-sm" data-re="ao-cancel-ai" style="display:none;min-height:36px;">取消生成</button>' +
              '</div>' +
              '<div class="aiw-regex-hint" style="margin-top:-4px;">AI 一键生成仅在点击时调用当前已配置的模型，且仅发送规则名称、目标结构与上述要求，不发送聊天记录、记忆档案或 HTML/CSS 替换代码。</div>' +

              '<div data-re="ao-ai-status" class="aiw-regex-warn-banner" style="display:none;"></div>' +

              '<div data-re="ao-ai-draft-box" style="display:none;padding:9px;border-radius:8px;border:1px solid var(--aiw-border);background:var(--aiw-surface-2,rgba(0,0,0,0.03));flex-direction:column;gap:8px;">' +
                '<div style="font-size:12px;font-weight:600;color:var(--aiw-text);">AI 生成草稿预览（确认后才会应用到上方配置）</div>' +
                '<div data-re="ao-ai-draft-text" class="aiw-regex-code-box" style="max-height:140px;overflow-y:auto;white-space:pre-wrap;font-size:12px;"></div>' +
                '<div style="display:flex;align-items:center;gap:8px;">' +
                  '<button type="button" class="aiw-st-btn-primary aiw-st-btn-sm" data-re="ao-ai-apply">应用草稿</button>' +
                  '<button type="button" class="aiw-st-btn-secondary aiw-st-btn-sm" data-re="ao-ai-discard">放弃</button>' +
                '</div>' +
              '</div>' +

              '<div>' +
                '<div class="aiw-regex-label-row">' +
                  '<label class="aiw-regex-label" style="margin-bottom:0;" for="' + idOf('ao-instruction') + '">最终注入指令预览 / 编辑</label>' +
                  '<div style="display:flex;align-items:center;gap:6px;">' +
                    '<button type="button" class="aiw-st-btn-secondary aiw-st-btn-sm" data-re="ao-reset-auto" style="padding:3px 8px;font-size:11.5px;display:none;">恢复自动生成</button>' +
                    '<button type="button" class="aiw-st-btn-secondary aiw-st-btn-sm" data-re="ao-copy" style="padding:3px 8px;font-size:11.5px;"><i class="fa-regular fa-copy"></i> 复制指令</button>' +
                  '</div>' +
                '</div>' +
                '<textarea id="' + idOf('ao-instruction') + '" data-re="ao-instruction" class="aiw-field-textarea aiw-mono-ta" rows="5" placeholder="点击「本地生成指令」或直接编辑最终注入指令...">' + escapeHtml(aiOutputRuntime.manualEdited ? (aiOutputDraft.customInstruction || '') : '') + '</textarea>' +
                '<div style="display:flex;align-items:center;justify-content:space-between;margin-top:4px;gap:8px;flex-wrap:wrap;">' +
                  '<span data-re="ao-mode-hint" class="aiw-regex-hint">' + (aiOutputRuntime.manualEdited ? '当前为手动编辑指令' : '当前为结构化自动生成预览') + '</span>' +
                  '<span data-re="ao-token-est" class="aiw-regex-hint">约 0 Token（估算）</span>' +
                '</div>' +
              '</div>' +

              '<div data-re="ao-diagnostics" style="display:none;flex-direction:column;gap:4px;"></div>' +
            '</div>' +
          '</div>' +

          // 12-F7: 专属 CSS（默认折叠，工具模式与通用模式共用）
          '<details class="aiw-regex-local-css-section" data-re="local-css-section" style="margin-bottom:12px;border:1px solid var(--aiw-border);border-radius:10px;padding:8px 12px;background:var(--aiw-surface-soft, rgba(148,163,184,0.06));">' +
            '<summary style="cursor:pointer;font-size:13px;font-weight:600;color:var(--aiw-text);list-style-position:inside;user-select:none;">' +
              '专属 CSS <span data-re="local-css-badge" style="color:var(--aiw-hint);font-weight:500;font-size:12px;">' + (localCssDraft.enabled ? '· 已启用' : '· 未启用') + '</span>' +
            '</summary>' +
            '<div style="display:flex;flex-direction:column;gap:8px;margin-top:10px;">' +
              '<label class="aiw-regex-switch-row" style="padding:4px 0;">' +
                '<div>' +
                  '<div class="aiw-regex-switch-title">启用本条正则专属 CSS</div>' +
                  '<div class="aiw-regex-switch-sub">仅作用于本条正则生成的组件，不污染其他组件</div>' +
                '</div>' +
                '<span class="aiw-switch" style="margin:0;">' +
                  '<input type="checkbox" data-re="local-css-enabled"' + (localCssDraft.enabled ? ' checked' : '') + '>' +
                  '<span class="aiw-switch-track"></span>' +
                '</span>' +
              '</label>' +
              '<label class="aiw-regex-switch-row" style="padding:4px 0;">' +
                '<div>' +
                  '<div class="aiw-regex-switch-title">叠加全局 CSS 与已启用样式库</div>' +
                  '<div class="aiw-regex-switch-sub">关闭后此组件仅使用宿主基础主题与自身样式</div>' +
                '</div>' +
                '<span class="aiw-switch" style="margin:0;">' +
                  '<input type="checkbox" data-re="local-css-use-global"' + (localCssDraft.useGlobalCss ? ' checked' : '') + '>' +
                  '<span class="aiw-switch-track"></span>' +
                '</span>' +
              '</label>' +
              '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;">' +
                '<span class="aiw-regex-hint" data-re="local-css-counter">' + localCssDraft.css.length + ' / 32768</span>' +
                '<div style="display:flex;gap:6px;">' +
                  '<button type="button" class="aiw-st-btn-secondary aiw-st-btn-sm" data-re="local-css-copy" style="padding:2px 8px;font-size:11px;">复制</button>' +
                  '<button type="button" class="aiw-st-btn-secondary aiw-st-btn-sm" data-re="local-css-paste" style="padding:2px 8px;font-size:11px;">粘贴</button>' +
                  '<button type="button" class="aiw-st-btn-secondary aiw-st-btn-sm" data-re="local-css-clear" style="padding:2px 8px;font-size:11px;">清空</button>' +
                '</div>' +
              '</div>' +
              '<textarea data-re="local-css-ta" class="aiw-field-textarea aiw-mono-ta" rows="6" spellcheck="false" placeholder="例如：\n.heart-diary { border-radius: 14px; padding: 12px; }\n@container aiw-regex (min-width: 600px) { .heart-diary .grid { grid-template-columns: 1fr 1fr; } }">' + escapeHtml(localCssDraft.css) + '</textarea>' +
              '<div class="aiw-regex-hint" data-re="local-css-diag" style="display:none;color:var(--aiw-danger, #dc2626);"></div>' +
            '</div>' +
          '</details>' +

          // Enable & Visibility Switches
          '<div class="aiw-regex-switch-list">' +
            '<label class="aiw-regex-switch-row">' +
              '<div>' +
                '<div class="aiw-regex-switch-title">启用规则</div>' +
                '<div class="aiw-regex-switch-sub">执行时应用此规则</div>' +
              '</div>' +
              '<span class="aiw-switch" style="margin:0;">' +
                '<input type="checkbox" data-re="ed-enabled"' + (toolCommon.enabled ? ' checked' : '') + '>' +
                '<span class="aiw-switch-track"></span>' +
              '</span>' +
            '</label>' +
            '<label class="aiw-regex-switch-row">' +
              '<div>' +
                '<div class="aiw-regex-switch-title">用户可见</div>' +
                '<div class="aiw-regex-switch-sub">向用户开放规则设置</div>' +
              '</div>' +
              '<span class="aiw-switch" style="margin:0;">' +
                '<input type="checkbox" data-re="ed-visible"' + (toolCommon.userVisible ? ' checked' : '') + '>' +
                '<span class="aiw-switch-track"></span>' +
              '</span>' +
            '</label>' +
          '</div>' +
        '</div>' +

        // ===== Tab 2: 正则测试 =====
        '<div class="aiw-regex-tab-pane" data-re-pane="test" role="tabpanel" hidden>' +
          '<div class="aiw-regex-test-panel" data-re="test-panel" style="border:none;padding:0;background:transparent;">' +
            '<div class="aiw-regex-label-row" style="margin-bottom:0;">' +
              '<span class="aiw-regex-label" style="margin-bottom:0;">当前表达式</span>' +
              '<span data-re="test-syntax-badge" style="font-size:12px;color:var(--aiw-hint);">待校验</span>' +
            '</div>' +
            '<div data-re="test-expr-preview" class="aiw-regex-expr-preview"></div>' +

            '<div>' +
              '<div class="aiw-regex-label-row">' +
                '<label class="aiw-regex-label" style="margin-bottom:0;" for="' + idOf('test-input') + '">测试输入文本</label>' +
                '<div style="display:flex;align-items:center;gap:8px;">' +
                  '<span data-re="test-len-counter" class="aiw-regex-hint">0 / 102400</span>' +
                  '<button type="button" class="aiw-st-btn-secondary aiw-st-btn-sm" data-re="test-clear-btn" style="padding:3px 8px;font-size:11.5px;">清空</button>' +
                '</div>' +
              '</div>' +
              '<textarea id="' + idOf('test-input') + '" data-re="test-input" class="aiw-field-textarea aiw-mono-ta" rows="5" placeholder="输入用于测试匹配的文本（不影响聊天记录）..."></textarea>' +
            '</div>' +

            '<div style="display:flex;align-items:center;gap:8px;">' +
              '<button type="button" class="aiw-st-btn-primary aiw-st-btn-sm" data-re="test-run-btn" style="min-height:40px;padding:0 16px;"><i class="fa-solid fa-play"></i> 运行测试</button>' +
              '<button type="button" class="aiw-st-btn-secondary aiw-st-btn-sm" data-re="test-cancel-btn" style="display:none;min-height:40px;">取消测试</button>' +
            '</div>' +

            '<div data-re="test-status-box" class="aiw-regex-test-status is-idle">输入测试文本后点击「运行测试」，将在独立 Worker 中安全执行。</div>' +
            '<div data-re="test-stale-banner" class="aiw-regex-warn-banner" style="display:none;">内容已修改，请重新运行测试刷新结果。</div>' +

            '<div class="aiw-regex-test-results" data-re="test-results-wrap">' +
              '<div>' +
                '<label class="aiw-regex-label">匹配高亮</label>' +
                '<div data-re="test-highlight-box" class="aiw-regex-code-box" style="min-height:44px;color:var(--aiw-hint);">暂无匹配高亮</div>' +
              '</div>' +

              '<div class="aiw-regex-capture-collapse">' +
                '<button type="button" class="aiw-regex-capture-toggle" data-re="test-matches-toggle">' +
                  '<span>匹配项与捕获值 <span data-re="test-matches-count" style="color:var(--aiw-hint);font-weight:500;">(0)</span></span>' +
                  '<i class="fa-solid fa-chevron-right" data-re="test-matches-chevron"></i>' +
                '</button>' +
                '<div class="aiw-regex-capture-body" data-re="test-matches-body" style="display:none;max-height:190px;overflow-y:auto;"></div>' +
              '</div>' +

              '<div>' +
                '<div class="aiw-regex-label-row">' +
                  '<label class="aiw-regex-label" style="margin-bottom:0;">替换输出</label>' +
                  '<button type="button" class="aiw-st-btn-secondary aiw-st-btn-sm" data-re="test-copy-btn" style="padding:3px 8px;font-size:11.5px;"><i class="fa-regular fa-copy"></i> 复制结果</button>' +
                '</div>' +
                '<div data-re="test-output-box" class="aiw-regex-code-box" style="min-height:44px;color:var(--aiw-hint);">尚未运行测试</div>' +
              '</div>' +
            '</div>' +
          '</div>' +
        '</div>' +

        // ===== Tab 3: 效果预览 =====
        '<div class="aiw-regex-tab-pane" data-re-pane="preview" role="tabpanel" hidden>' +
          '<div class="aiw-regex-preview-panel" data-re="preview-panel" style="border:none;padding:0;background:transparent;">' +
            '<div class="aiw-regex-preview-head">' +
              '<div style="font-size:14px;font-weight:600;color:var(--aiw-text);">渲染效果</div>' +
              '<span data-re="preview-status-label" class="aiw-regex-preview-status is-idle">尚未测试</span>' +
            '</div>' +

            '<div class="aiw-regex-preview-toolbar">' +
              '<div class="aiw-regex-seg" role="group" aria-label="预览模式">' +
                '<button type="button" class="aiw-regex-seg-btn' + (previewState.mode === 'html' ? ' is-active' : '') + '" data-preview-mode="html">HTML</button>' +
                '<button type="button" class="aiw-regex-seg-btn' + (previewState.mode === 'text' ? ' is-active' : '') + '" data-preview-mode="text">纯文本</button>' +
              '</div>' +
              '<div class="aiw-regex-seg" role="group" aria-label="预览主题">' +
                '<button type="button" class="aiw-regex-seg-btn is-active" data-preview-theme="follow">跟随应用</button>' +
                '<button type="button" class="aiw-regex-seg-btn" data-preview-theme="light">浅色</button>' +
                '<button type="button" class="aiw-regex-seg-btn" data-preview-theme="dark">深色</button>' +
              '</div>' +
            '</div>' +

            '<div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">' +
              '<label class="aiw-regex-chk-inline" data-re="preview-global-css-wrap" title="仅控制当前预览是否叠加当前业务的全局 CSS">' +
                '<input type="checkbox" data-re="preview-apply-global-css"' + (previewState.applyGlobalCss ? ' checked' : '') + '>' +
                '<span>应用全局 CSS</span>' +
              '</label>' +
              '<button type="button" class="aiw-st-btn-secondary aiw-st-btn-sm" data-re="preview-refresh-btn" style="padding:4px 9px;font-size:12px;"><i class="fa-solid fa-rotate-right"></i> 刷新</button>' +
              '<button type="button" class="aiw-st-btn-secondary aiw-st-btn-sm" data-re="preview-clear-btn" style="padding:4px 9px;font-size:12px;"><i class="fa-regular fa-trash-can"></i> 清空</button>' +
              '<button type="button" class="aiw-st-btn-secondary aiw-st-btn-sm" data-re="preview-expand-btn" style="padding:4px 9px;font-size:12px;margin-left:auto;">展开预览</button>' +
            '</div>' +

            '<div data-re="preview-stale-banner" class="aiw-regex-warn-banner" style="display:none;">规则内容已修改，请重新运行测试以更新预览。</div>' +
            '<div data-re="preview-partial-hint" class="aiw-regex-info-banner" style="display:none;"></div>' +
            '<div data-re="preview-warnings" style="display:none;flex-direction:column;gap:4px;"></div>' +

            '<div data-re="preview-host" class="aiw-regex-preview-host" style="min-height:220px;">' +
              '<div class="aiw-regex-preview-empty">暂无可预览的测试结果，请先在「正则测试」页签运行测试。</div>' +
            '</div>' +

            '<div class="aiw-regex-hint" data-re="preview-safety-note">' +
              '安全隔离：HTML 预览运行在禁脚本、禁外链、禁跳转的独立沙箱中，不执行用户 JavaScript、不加载外部图片/字体。' +
            '</div>' +
          '</div>' +
        '</div>' +
      '</div>';

    var footerHtml =
      '<div class="aiw-regex-editor-foot-inner">' +
        '<button type="button" class="aiw-regex-foot-ghost" data-re="ed-cancel">取消</button>' +
        '<button type="button" class="aiw-regex-foot-link" data-re="ed-go-test">去测试</button>' +
        '<button type="button" class="aiw-regex-foot-primary" data-re="ed-save">保存规则</button>' +
      '</div>';

    var modal = openRegexSharedModal({
      title: modalTitle,
      subHeaderHtml: subHeaderHtml,
      bodyHtml: bodyHtml,
      footerHtml: footerHtml,
      extraModalClass: 'aiw-regex-editor-modal',
      onClose: function() {
        cancelActiveTestRun();
        destroyPreviewResources();
        if (aiOutputRuntime.abortCtrl) {
          try { aiOutputRuntime.abortCtrl.abort(); } catch (_) {}
          aiOutputRuntime.abortCtrl = null;
        }
        if (aiOutputMod && typeof aiOutputMod.cancelInstructionGeneration === 'function') {
          aiOutputMod.cancelInstructionGeneration(cleanScope, aiOutputRuleKey);
        }
      }
    });

    if (!modal) {
      notifyToast('弹窗容器初始化失败，请重试');
      return;
    }

    var q = function(role) {
      return modal.querySelector('[data-re="' + role + '"]');
    };
    var qAll = function(sel) {
      return modal.querySelectorAll(sel);
    };

    var setEditorTab = function(nextTab) {
      activeTab = (nextTab === 'test' || nextTab === 'preview') ? nextTab : 'config';
      qAll('[data-re-tab]').forEach(function(btn) {
        var isAct = btn.getAttribute('data-re-tab') === activeTab;
        btn.classList.toggle('is-active', isAct);
        btn.setAttribute('aria-selected', isAct ? 'true' : 'false');
      });
      qAll('[data-re-pane]').forEach(function(pane) {
        var isAct = pane.getAttribute('data-re-pane') === activeTab;
        pane.classList.toggle('is-active', isAct);
        pane.hidden = !isAct;
      });
      var bodyScroll = modal.querySelector('.aiw-regex-modal-body');
      if (bodyScroll) bodyScroll.scrollTop = 0;
      if (activeTab === 'test') {
        refreshDynamicInspectorAndTestHeader();
      } else if (activeTab === 'preview') {
        renderEffectPreviewNow();
      }
    };

    qAll('[data-re-tab]').forEach(function(btn) {
      btn.onclick = function() {
        gatherCurrentValues();
        setEditorTab(btn.getAttribute('data-re-tab'));
      };
    });

    var goTestBtn = q('ed-go-test');
    if (goTestBtn) {
      goTestBtn.onclick = function() {
        gatherCurrentValues();
        setEditorTab('test');
      };
    }

    var noteToggleBtn = q('note-toggle');
    var noteWrap = q('note-wrap');
    var noteToggleIcon = q('note-toggle-icon');
    var noteToggleText = q('note-toggle-text');
    if (noteToggleBtn && noteWrap) {
      noteToggleBtn.onclick = function() {
        var willShow = noteWrap.hidden;
        noteWrap.hidden = !willShow;
        if (noteToggleIcon) noteToggleIcon.className = 'fa-solid ' + (willShow ? 'fa-minus' : 'fa-plus');
        if (noteToggleText) noteToggleText.textContent = willShow ? '收起备注' : '添加备注';
      };
    }

    var rootEl = q('root');

    function gatherCurrentValues() {
      if (!rootEl) return;
      var nameInput = q('ed-name');
      var descInput = q('ed-desc');
      var enabledInput = q('ed-enabled');
      var visibleInput = q('ed-visible');

      toolCommon.name = nameInput ? nameInput.value.trim() : '';
      toolCommon.description = descInput ? descInput.value.trim() : '';
      toolCommon.enabled = enabledInput ? enabledInput.checked : true;
      toolCommon.userVisible = visibleInput ? visibleInput.checked : false;

      generalDraft.name = toolCommon.name;
      generalDraft.description = toolCommon.description;
      generalDraft.enabled = toolCommon.enabled;
      generalDraft.userVisible = toolCommon.userVisible;

      if (currentMode === 'general') {
        var targetInput = q('general-target');
        var patternInput = q('general-pattern');
        var flagsInput = q('general-flags');
        var replacementInput = q('general-replacement');
        generalDraft.target = targetInput ? targetInput.value.trim() : '';
        generalDraft.pattern = patternInput ? patternInput.value : '';
        generalDraft.flags = flagsInput ? (flagsInput.value.trim() || 'g') : 'g';
        generalDraft.replacement = replacementInput ? replacementInput.value : '';
      } else {
        var catInput = q('ed-category');
        if (catInput) currentCategory = catInput.value;

        if (currentCategory === 'component') {
          var compTypeSel = q('comp-type');
          if (compTypeSel) currentComponentType = compTypeSel.value === 'dynamic' ? 'dynamic' : 'static';
          var tdComp = toolDrafts.component[currentComponentType] || toolDrafts.component.static;
          var ctInp = q('comp-target');
          var cpInp = q('comp-pattern');
          var cfInp = q('comp-flags');
          var crInp = q('comp-replacement');
          if (ctInp) tdComp.target = ctInp.value.trim();
          if (cpInp) tdComp.pattern = cpInp.value;
          if (cfInp) tdComp.flags = cfInp.value.trim() || 'g';
          if (crInp) tdComp.replacement = crInp.value;
        } else if (currentCategory === 'symbol') {
          var tdSym = toolDrafts.symbol;
          var sInp = q('sym-start');
          var eInp = q('sym-end');
          var mInp = q('sym-multiline');
          var spInp = q('sym-pattern');
          var sfInp = q('sym-flags');
          var srInp = q('sym-replacement');
          if (sInp) tdSym.startSymbol = sInp.value;
          if (eInp) tdSym.endSymbol = eInp.value;
          if (mInp) tdSym.allowMultiline = mInp.checked;
          if (spInp) tdSym.pattern = spInp.value;
          if (sfInp) tdSym.flags = sfInp.value.trim() || 'g';
          if (srInp) tdSym.replacement = srInp.value;
          tdSym.target = (tdSym.startSymbol || '') + '...' + (tdSym.endSymbol || '');
        } else if (currentCategory === 'textStyle') {
          var tdTs = toolDrafts.textStyle;
          var tsTypeSel = q('ts-type');
          var kwInp = q('ts-keywords');
          var csInp = q('ts-casesensitive');
          var tpInp = q('ts-pattern');
          var tfInp = q('ts-flags');
          var trInp = q('ts-replacement');

          if (tsTypeSel) tdTs.styleType = tsTypeSel.value;
          if (kwInp) tdTs.keywords = kwInp.value;
          if (csInp) tdTs.caseSensitive = csInp.checked;
          if (tpInp) tdTs.pattern = tpInp.value;
          if (tfInp) tdTs.flags = tfInp.value.trim() || 'g';
          if (trInp) tdTs.replacement = trInp.value;

          var colorInp = q('ts-color');
          var bgInp = q('ts-bgcolor');
          var fsInp = q('ts-fontsize');
          var padInp = q('ts-padding');
          var boldInp = q('ts-bold');
          var italicInp = q('ts-italic');
          var underlineInp = q('ts-underline');
          var strikeInp = q('ts-strikethrough');
          var radiusInp = q('ts-radius');
          tdTs.textStyle = {
            color: colorInp ? colorInp.value : '',
            backgroundColor: bgInp ? bgInp.value : '',
            fontSize: fsInp ? fsInp.value.trim() : '',
            padding: padInp ? padInp.value.trim() : '',
            bold: boldInp ? boldInp.checked : false,
            italic: italicInp ? italicInp.checked : false,
            underline: underlineInp ? underlineInp.checked : false,
            strikeThrough: strikeInp ? strikeInp.checked : false,
            borderRadius: radiusInp ? radiusInp.value.trim() : ''
          };

          var emojiInp = q('ts-emoji');
          if (emojiInp) tdTs.emojiContent = emojiInp.value;

          var srcInp = q('ts-img-src');
          var altInp = q('ts-img-alt');
          var wInp = q('ts-img-width');
          var hInp = q('ts-img-height');
          var alignInp = q('ts-img-align');
          var imgRadInp = q('ts-img-radius');
          tdTs.imageContent = {
            src: srcInp ? srcInp.value.trim() : '',
            alt: altInp ? altInp.value.trim() : '',
            width: wInp ? wInp.value.trim() : '',
            height: hInp ? hInp.value.trim() : '',
            align: alignInp ? alignInp.value : 'middle',
            borderRadius: imgRadInp ? imgRadInp.value.trim() : ''
          };

          var tsKws = String(tdTs.keywords || '').split(/[\r\n]+/).map(function(s) { return s.trim(); }).filter(Boolean);
          tdTs.target = tsKws.join(', ');
        } else if (currentCategory === 'filter') {
          var tdF = toolDrafts.filter;
          var ftSel = q('filter-type');
          var fkInp = q('filter-keywords');
          var fcsInp = q('filter-casesensitive');
          var fsInp2 = q('filter-start');
          var feInp = q('filter-end');
          var fmInp = q('filter-multiline');
          var ftagInp = q('filter-tagname');
          var fpInp = q('filter-pattern');
          var ffInp = q('filter-flags');
          var frInp = q('filter-replacement');

          if (ftSel) tdF.filterType = ftSel.value;
          if (fkInp) tdF.keywords = fkInp.value;
          if (fcsInp) tdF.caseSensitive = fcsInp.checked;
          if (fsInp2) tdF.startSymbol = fsInp2.value;
          if (feInp) tdF.endSymbol = feInp.value;
          if (fmInp) tdF.allowMultiline = fmInp.checked;
          if (ftagInp) tdF.tagName = ftagInp.value.trim();
          if (fpInp) tdF.pattern = fpInp.value;
          if (ffInp) tdF.flags = ffInp.value.trim() || 'g';
          if (frInp) tdF.replacement = frInp.value;

          if (tdF.filterType === 'literal') {
            var fKws = String(tdF.keywords || '').split(/[\r\n]+/).map(function(s) { return s.trim(); }).filter(Boolean);
            tdF.target = fKws.join(', ');
          } else if (tdF.filterType === 'symbol') {
            tdF.target = (tdF.startSymbol || '') + '...' + (tdF.endSymbol || '');
          } else {
            tdF.target = tdF.tagName || '';
          }
        }
      }
    }

    function syncPreviewControlUi(pvState) {
      var st = pvState || (previewController && typeof previewController.getState === 'function' ? previewController.getState() : null);
      var statusLabelEl = q('preview-status-label');
      var staleBannerEl = q('preview-stale-banner');
      var warningsBox = q('preview-warnings');
      var hostEl = q('preview-host');
      var expandBtn = q('preview-expand-btn');
      var applyGlobalChk = q('preview-apply-global-css');

      qAll('[data-preview-mode]').forEach(function(btn) {
        var m = btn.getAttribute('data-preview-mode');
        btn.classList.toggle('is-active', m === previewState.mode);
      });
      qAll('[data-preview-theme]').forEach(function(btn) {
        var t = btn.getAttribute('data-preview-theme');
        btn.classList.toggle('is-active', t === previewState.themeMode);
      });

      if (applyGlobalChk) {
        applyGlobalChk.checked = !!previewState.applyGlobalCss;
      }

      if (hostEl) {
        hostEl.classList.toggle('is-expanded', !!previewState.expanded);
      }
      if (expandBtn) {
        expandBtn.textContent = previewState.expanded ? '收起高度' : '展开预览';
      }

      if (statusLabelEl && st) {
        statusLabelEl.textContent = st.statusLabel || '尚未测试';
        statusLabelEl.className = 'aiw-regex-preview-status is-' + (st.status || 'idle');
      }

      if (staleBannerEl) {
        var showStale = !!(st && st.status === 'stale') || !!(testState.isStale && testState.result && testState.result.ok);
        staleBannerEl.style.display = showStale ? 'block' : 'none';
      }

      if (warningsBox) {
        var list = (st && Array.isArray(st.warnings)) ? st.warnings : [];
        if (list.length > 0) {
          warningsBox.style.display = 'flex';
          warningsBox.innerHTML = list.map(function(w) {
            return '<div class="aiw-regex-warn-banner">' + escapeHtml(w) + '</div>';
          }).join('');
        } else {
          warningsBox.style.display = 'none';
          warningsBox.innerHTML = '';
        }
      }
    }

    function renderEffectPreviewNow() {
      if (!previewController || typeof previewController.render !== 'function') {
        var hostFallback = q('preview-host');
        if (hostFallback) {
          hostFallback.innerHTML = '';
          var pDiv = document.createElement('div');
          pDiv.className = 'aiw-regex-preview-plain';
          pDiv.textContent = (testState.result && testState.result.ok) ? (testState.result.output || '') : '预览模块尚未加载';
          hostFallback.appendChild(pDiv);
        }
        return;
      }
      var st = previewController.render({
        containerEl: q('preview-host'),
        previewMode: previewState.mode,
        themeMode: previewState.themeMode,
        applyGlobalCss: !!previewState.applyGlobalCss,
        testResult: testState.result,
        testStatus: testState.status,
        isStale: testState.isStale,
        testSeq: testState.latestSeq
      });
      syncPreviewControlUi(st);
    }

    function clearPreviewOnContextSwitch() {
      if (!previewState.userChangedMode && previewApi && typeof previewApi.getRecommendedPreviewMode === 'function') {
        previewState.mode = previewApi.getRecommendedPreviewMode({ mode: currentMode, category: currentCategory });
      }
      if (previewController && typeof previewController.clear === 'function') {
        var st = previewController.clear(q('preview-host'));
        syncPreviewControlUi(st);
      }
    }

    function markTestStaleIfNeeded() {
      if (testState.result) {
        testState.isStale = true;
        var staleBanner = q('test-stale-banner');
        if (staleBanner) staleBanner.style.display = 'block';
        if (previewController && typeof previewController.markStale === 'function') {
          var st = previewController.markStale();
          syncPreviewControlUi(st);
        }
      }
    }

    function updateGeneralValidationAndPreview() {
      var previewBox = q('general-preview');
      var feedbackBox = q('general-validation');
      var saveBtn = q('ed-save');

      var pat = generalDraft.pattern || '';
      var flg = (generalDraft.flags || '').trim() || 'g';

      if (previewBox) {
        previewBox.textContent = '/' + pat + '/' + flg;
      }

      if (currentMode !== 'general') {
        if (saveBtn) {
          saveBtn.disabled = false;
          saveBtn.style.opacity = '1';
        }
        return;
      }

      var validator = global.validateRegexPattern;
      var res = validator ? validator(pat, flg) : { valid: true, error: null };

      if (feedbackBox) {
        if (!pat) {
          if (hasAttemptedValidate) {
            feedbackBox.style.display = 'block';
            feedbackBox.style.background = 'rgba(234,179,8,0.12)';
            feedbackBox.style.color = '#b45309';
            feedbackBox.textContent = '提示：正则表达式不能为空';
          } else {
            feedbackBox.style.display = 'none';
            feedbackBox.textContent = '';
          }
          if (saveBtn) { saveBtn.disabled = false; saveBtn.style.opacity = '1'; }
        } else if (res.valid) {
          feedbackBox.style.display = 'block';
          feedbackBox.style.background = 'rgba(16,185,129,0.12)';
          feedbackBox.style.color = '#059669';
          feedbackBox.textContent = '校验通过：表达式语法正确';
          if (saveBtn) { saveBtn.disabled = false; saveBtn.style.opacity = '1'; }
        } else {
          feedbackBox.style.display = 'block';
          feedbackBox.style.background = 'rgba(239,68,68,0.12)';
          feedbackBox.style.color = '#dc2626';
          feedbackBox.textContent = '语法错误：' + res.error;
          if (saveBtn) { saveBtn.disabled = true; saveBtn.style.opacity = '0.5'; }
        }
      }
    }

    function insertVariableTokenIntoActiveReplacement(token) {
      var activeState = getActiveDraftState();
      var targetTa = q(activeState.replacementRole);
      if (!targetTa) return;

      var val = targetTa.value || '';
      var useSaved = lastFocusedRepInfo.role === activeState.replacementRole &&
        typeof lastFocusedRepInfo.start === 'number' &&
        typeof lastFocusedRepInfo.end === 'number';

      var start = useSaved ? Math.min(lastFocusedRepInfo.start, val.length) : val.length;
      var end = useSaved ? Math.min(lastFocusedRepInfo.end, val.length) : val.length;
      if (start > end) {
        var tmp = start;
        start = end;
        end = tmp;
      }

      if (typeof targetTa.focus === 'function') {
        targetTa.focus();
      }

      if (typeof targetTa.setRangeText === 'function') {
        targetTa.setRangeText(token, start, end, 'end');
      } else {
        targetTa.value = val.substring(0, start) + token + val.substring(end);
      }

      var newCursor = start + token.length;
      if (typeof targetTa.setSelectionRange === 'function') {
        try { targetTa.setSelectionRange(newCursor, newCursor); } catch (_) {}
      }
      lastFocusedRepInfo = { role: activeState.replacementRole, start: newCursor, end: newCursor };

      if (typeof Event === 'function') {
        targetTa.dispatchEvent(new Event('input', { bubbles: true }));
      } else {
        gatherCurrentValues();
        refreshDynamicInspectorAndTestHeader();
        markTestStaleIfNeeded();
      }
    }

    function refreshDynamicInspectorAndTestHeader() {
      gatherCurrentValues();
      var active = getActiveDraftState();
      var toolsApi = global.AiWorkspaceRegexTools;
      var parseRes = { ok: true, captures: [], count: 0, error: null };

      if (!active.pattern) {
        parseRes = { ok: true, captures: [], count: 0, error: null };
      } else if (toolsApi && typeof toolsApi.parseRegexCaptures === 'function') {
        parseRes = toolsApi.parseRegexCaptures(active.pattern, active.flags);
      } else if (typeof global.validateRegexPattern === 'function') {
        var vr = global.validateRegexPattern(active.pattern, active.flags);
        if (!vr.valid) {
          parseRes = { ok: false, captures: [], count: 0, error: { message: vr.error } };
        }
      }

      var mergedCaptures = parseRes.ok
        ? mergeParsedWithGeneratorCaptures(parseRes.captures, active.genCaptures, active.patternMatchesGenerated)
        : [];

      // Sync component/symbol capture mapping previews if visible
      if (currentMode === 'tool' && currentCategory === 'component') {
        var compBox = q('comp-captures-box');
        if (compBox) {
          compBox.innerHTML = active.patternMatchesGenerated
            ? renderCapturesHtml(mergedCaptures)
            : renderCapturesHtml(mergedCaptures.length ? mergedCaptures : []);
        }
      } else if (currentMode === 'tool' && currentCategory === 'symbol') {
        var symBox = q('sym-captures-box');
        if (symBox) {
          symBox.innerHTML = renderCapturesHtml(mergedCaptures);
        }
      }

      // Render Capture Variables Collapsible Panel
      var countBadge = q('capture-count-badge');
      if (countBadge) {
        countBadge.textContent = parseRes.ok ? ('(' + mergedCaptures.length + ' 个捕获组)') : '(表达式待修正)';
      }

      var builtinBox = q('capture-builtin-chips');
      if (builtinBox) {
        var builtins = [
          { token: '$&', label: '完整匹配' },
          { token: '$$', label: '字面量 $' },
          { token: '$`', label: '匹配前文本' },
          { token: "$'", label: '匹配后文本' }
        ];
        builtinBox.innerHTML = builtins.map(function(b) {
          return '<button type="button" class="aiw-regex-var-chip" data-insert-token="' + escapeHtml(b.token) + '" title="点击插入 ' + escapeHtml(b.token) + '">' +
            '<span class="aiw-regex-var-token">' + escapeHtml(b.token) + '</span>' +
            '<span>' + escapeHtml(b.label) + '</span>' +
          '</button>';
        }).join('');
      }

      var groupBox = q('capture-group-chips');
      var metaStatus = q('capture-meta-status');
      if (groupBox) {
        if (!active.pattern) {
          groupBox.innerHTML = '';
          if (metaStatus) metaStatus.textContent = '填写或生成正则表达式后，将自动识别编号与命名捕获组。';
        } else if (!parseRes.ok) {
          groupBox.innerHTML = '';
          if (metaStatus) metaStatus.textContent = '当前正则存在语法错误，修正后即可识别捕获组：' + ((parseRes.error && parseRes.error.message) || '');
        } else if (mergedCaptures.length === 0) {
          groupBox.innerHTML = '';
          if (metaStatus) metaStatus.textContent = '当前表达式暂无捕获组（可插入上方内置完整匹配变量 $&）。';
        } else {
          var chips = [];
          for (var i = 0; i < mergedCaptures.length; i++) {
            var cap = mergedCaptures[i];
            var capLabel = cap.label && cap.label !== ('捕获组 #' + cap.index)
              ? cap.label
              : (cap.fieldName ? cap.fieldName : ('捕获组 #' + cap.index));
            chips.push(
              '<button type="button" class="aiw-regex-var-chip" data-insert-token="' + escapeHtml('$' + cap.index) + '" title="插入位置捕获变量 $' + escapeHtml(cap.index) + '">' +
                '<span class="aiw-regex-var-token">$' + escapeHtml(cap.index) + '</span>' +
                '<span>' + escapeHtml(capLabel) + '</span>' +
              '</button>'
            );
            if (cap.name) {
              var namedTok = '$<' + cap.name + '>';
              chips.push(
                '<button type="button" class="aiw-regex-var-chip" data-insert-token="' + escapeHtml(namedTok) + '" title="插入命名捕获变量 ' + escapeHtml(namedTok) + '">' +
                  '<span class="aiw-regex-var-token">' + escapeHtml(namedTok) + '</span>' +
                  '<span>命名组</span>' +
                '</button>'
              );
            }
          }
          groupBox.innerHTML = chips.join('');
          if (metaStatus) {
            metaStatus.textContent = active.mode === 'tool' && !active.patternMatchesGenerated
              ? '表达式已手动修改，当前展示实时解析捕获组（点击即可插入）。'
              : '已识别 ' + mergedCaptures.length + ' 个捕获组，点击芯片即可插入替换模板。';
          }
        }
      }

      qAll('[data-insert-token]').forEach(function(btn) {
        btn.onclick = function() {
          var tok = btn.getAttribute('data-insert-token');
          if (tok != null) insertVariableTokenIntoActiveReplacement(tok);
        };
      });

      var warnContainer = q('capture-warnings');
      if (warnContainer) {
        var repWarnings = parseRes.ok ? analyzeReplacementTokenWarnings(active.replacement, mergedCaptures) : [];
        if (repWarnings.length > 0) {
          warnContainer.innerHTML = repWarnings.map(function(w) {
            return '<div class="aiw-regex-warn-banner">' + escapeHtml(w) + '</div>';
          }).join('');
        } else {
          warnContainer.innerHTML = '';
        }
      }

      // Sync Test Panel expression preview & syntax badge
      var exprPreview = q('test-expr-preview');
      var syntaxBadge = q('test-syntax-badge');
      var runBtn = q('test-run-btn');
      if (exprPreview) {
        exprPreview.textContent = active.pattern ? ('/' + active.pattern + '/' + active.flags) : '(尚未填写正则表达式)';
      }
      if (syntaxBadge) {
        if (!active.pattern) {
          syntaxBadge.textContent = '空表达式';
          syntaxBadge.style.color = 'var(--aiw-hint)';
        } else if (parseRes.ok) {
          syntaxBadge.textContent = '语法有效';
          syntaxBadge.style.color = '#059669';
        } else {
          syntaxBadge.textContent = '语法错误';
          syntaxBadge.style.color = '#dc2626';
        }
      }
      if (runBtn && testState.status !== 'running') {
        runBtn.disabled = false;
      }

      updateGeneralValidationAndPreview();
    }

    function renderTestResultUi() {
      var statusBox = q('test-status-box');
      var staleBanner = q('test-stale-banner');
      var runBtn = q('test-run-btn');
      var cancelBtn = q('test-cancel-btn');
      var highlightBox = q('test-highlight-box');
      var matchesCountEl = q('test-matches-count');
      var matchesBody = q('test-matches-body');
      var outputBox = q('test-output-box');

      if (staleBanner) {
        staleBanner.style.display = testState.isStale && testState.result ? 'block' : 'none';
      }

      var isRunning = testState.status === 'running';
      if (runBtn) {
        runBtn.disabled = isRunning;
        runBtn.innerHTML = isRunning
          ? '<i class="fa-solid fa-spinner fa-spin"></i> 测试运行中...'
          : '<i class="fa-solid fa-play"></i> 运行测试';
      }
      if (cancelBtn) {
        cancelBtn.style.display = isRunning ? 'inline-flex' : 'none';
      }

      if (!statusBox) return;

      if (testState.status === 'idle' && !testState.result) {
        statusBox.className = 'aiw-regex-test-status is-idle';
        statusBox.textContent = '输入测试文本后点击「运行测试」，将在独立 Worker 中安全执行。';
        return;
      }

      if (isRunning) {
        statusBox.className = 'aiw-regex-test-status is-running';
        statusBox.textContent = '正在独立 Worker 中执行匹配与替换测试（1000ms 超时保护）...';
        return;
      }

      var res = testState.result;
      if (!res) {
        statusBox.className = 'aiw-regex-test-status is-idle';
        statusBox.textContent = '测试已重置';
        return;
      }

      if (res.status === 'cancelled') {
        statusBox.className = 'aiw-regex-test-status is-idle';
        statusBox.textContent = '测试已取消';
        return;
      }

      if (!res.ok || res.status === 'error' || res.status === 'timeout') {
        statusBox.className = 'aiw-regex-test-status ' + (res.status === 'timeout' ? 'is-timeout' : 'is-error');
        statusBox.textContent = (res.error && res.error.message) || '正则测试执行失败';
        if (highlightBox) {
          highlightBox.textContent = '测试未成功完成';
          highlightBox.style.color = 'var(--aiw-hint)';
        }
        if (matchesCountEl) matchesCountEl.textContent = '(0)';
        if (matchesBody) matchesBody.innerHTML = '';
        if (outputBox) {
          outputBox.textContent = '';
        }
        return;
      }

      var truncNote = res.truncated ? '（部分明细或输出因超限已截断）' : '';
      if (res.matchCount === 0) {
        statusBox.className = 'aiw-regex-test-status is-empty';
        statusBox.textContent = '未命中任何内容 · 耗时 ' + res.durationMs + ' ms';
      } else {
        statusBox.className = 'aiw-regex-test-status is-success';
        statusBox.textContent = '匹配成功：共命中 ' + res.matchCount + ' 处 · 耗时 ' + res.durationMs + ' ms' + truncNote;
      }

      // Render safe plain-text highlighted preview using text nodes + <mark>
      if (highlightBox) {
        highlightBox.innerHTML = '';
        highlightBox.style.color = 'var(--aiw-text)';
        var srcText = String(res._testedInput != null ? res._testedInput : '');
        var list = Array.isArray(res.matches) ? res.matches : [];
        if (list.length === 0) {
          highlightBox.textContent = srcText || '(测试输入为空)';
          if (!srcText) highlightBox.style.color = 'var(--aiw-hint)';
        } else {
          var cursor = 0;
          var frag = document.createDocumentFragment();
          for (var i = 0; i < list.length; i++) {
            var m = list[i];
            if (m.start > cursor) {
              frag.appendChild(document.createTextNode(srcText.substring(cursor, m.start)));
            }
            var mark = document.createElement('mark');
            mark.className = 'aiw-regex-highlight-mark';
            mark.title = '匹配 #' + (m.index + 1) + ' [' + m.start + ', ' + m.end + ')';
            mark.textContent = m.start === m.end ? '∅' : srcText.substring(m.start, m.end);
            frag.appendChild(mark);
            cursor = Math.max(cursor, m.end);
          }
          if (cursor < srcText.length) {
            frag.appendChild(document.createTextNode(srcText.substring(cursor)));
          }
          highlightBox.appendChild(frag);
        }
      }

      // Render Match Details & Captures
      if (matchesCountEl) {
        matchesCountEl.textContent = '(' + res.matchCount + ')';
      }
      if (matchesBody) {
        var items = Array.isArray(res.matches) ? res.matches : [];
        if (items.length === 0) {
          matchesBody.innerHTML = '<div class="aiw-regex-hint">无匹配项</div>';
        } else {
          matchesBody.innerHTML = items.map(function(m) {
            var capsHtml = '';
            if (Array.isArray(m.captures) && m.captures.length > 0) {
              capsHtml = m.captures.map(function(cv, idx) {
                var valStr = cv === undefined
                  ? '<span style="color:var(--aiw-hint);font-style:italic;">(未匹配)</span>'
                  : (cv === '' ? '<span style="color:var(--aiw-hint);">"" (空字符串)</span>' : '<code>' + escapeHtml(cv) + '</code>');
                return '<div><strong style="color:var(--aiw-pink-deep);">$' + (idx + 1) + '</strong>: ' + valStr + '</div>';
              }).join('');
            }
            if (m.namedCaptures && Object.keys(m.namedCaptures).length > 0) {
              capsHtml += Object.keys(m.namedCaptures).map(function(k) {
                var nv = m.namedCaptures[k];
                var nValStr = nv === undefined
                  ? '<span style="color:var(--aiw-hint);font-style:italic;">(未匹配)</span>'
                  : (nv === '' ? '<span style="color:var(--aiw-hint);">"" (空字符串)</span>' : '<code>' + escapeHtml(nv) + '</code>');
                return '<div><strong style="color:var(--aiw-pink-deep);">$&lt;' + escapeHtml(k) + '&gt;</strong>: ' + nValStr + '</div>';
              }).join('');
            }
            return (
              '<div class="aiw-regex-match-item">' +
                '<div style="display:flex;justify-content:space-between;color:var(--aiw-hint);">' +
                  '<span>匹配 #' + (m.index + 1) + '</span>' +
                  '<span>位置 [' + m.start + ', ' + m.end + ')</span>' +
                '</div>' +
                '<div style="font-family:monospace;word-break:break-all;"><code>' + (m.text === '' ? '"" (零宽匹配)' : escapeHtml(m.text)) + '</code></div>' +
                (capsHtml ? ('<div style="border-top:1px dashed var(--aiw-border);padding-top:4px;margin-top:2px;display:flex;flex-direction:column;gap:2px;">' + capsHtml + '</div>') : '') +
              '</div>'
            );
          }).join('');
        }
      }

      // Render replacement output (safe textContent)
      if (outputBox) {
        if (res.output === '') {
          outputBox.textContent = '(替换结果为空字符串：匹配内容已全部清除)';
          outputBox.style.color = 'var(--aiw-hint)';
        } else {
          outputBox.textContent = res.output;
          outputBox.style.color = 'var(--aiw-text)';
        }
      }

      var partialHintEl = q('preview-partial-hint');
      if (partialHintEl) {
        var partialInfo = detectPartialHtmlFragmentHint(res && res.ok ? res.output : '');
        if (partialInfo.isPartial) {
          partialHintEl.style.display = 'block';
          partialHintEl.textContent = partialInfo.message;
        } else {
          partialHintEl.style.display = 'none';
          partialHintEl.textContent = '';
        }
      }
    }

    // Track cursor positions across all replacement textareas
    var repRoles = ['general-replacement', 'comp-replacement', 'sym-replacement', 'ts-replacement', 'filter-replacement'];
    repRoles.forEach(function(role) {
      var ta = q(role);
      if (!ta) return;
      var syncPos = function() {
        lastFocusedRepInfo = {
          role: role,
          start: typeof ta.selectionStart === 'number' ? ta.selectionStart : (ta.value || '').length,
          end: typeof ta.selectionEnd === 'number' ? ta.selectionEnd : (ta.value || '').length
        };
      };
      ta.addEventListener('focus', syncPos);
      ta.addEventListener('click', syncPos);
      ta.addEventListener('keyup', syncPos);
      ta.addEventListener('mouseup', syncPos);
      ta.addEventListener('input', function() {
        syncPos();
        refreshDynamicInspectorAndTestHeader();
        markTestStaleIfNeeded();
      });
    });

    // Wire capture collapse toggle
    var capToggle = q('capture-toggle');
    var capBody = q('capture-body');
    var capChevron = q('capture-chevron');
    if (capToggle && capBody) {
      capToggle.onclick = function() {
        capturePanelOpen = !capturePanelOpen;
        capBody.style.display = capturePanelOpen ? 'flex' : 'none';
        if (capChevron) {
          capChevron.className = 'fa-solid ' + (capturePanelOpen ? 'fa-chevron-down' : 'fa-chevron-right');
        }
      };
    }

    // Wire test panel controls
    var testInputEl = q('test-input');
    var testLenCounter = q('test-len-counter');
    if (testInputEl) {
      testInputEl.addEventListener('input', function() {
        testState.input = testInputEl.value || '';
        if (testLenCounter) {
          var len = testState.input.length;
          testLenCounter.textContent = len + ' / 102400';
          testLenCounter.style.color = len > 102400 ? '#dc2626' : 'var(--aiw-hint)';
        }
        markTestStaleIfNeeded();
      });
    }

    var testClearBtn = q('test-clear-btn');
    if (testClearBtn) {
      testClearBtn.onclick = function() {
        if (testInputEl) {
          testInputEl.value = '';
          testState.input = '';
          if (testLenCounter) {
            testLenCounter.textContent = '0 / 102400';
            testLenCounter.style.color = 'var(--aiw-hint)';
          }
          if (previewController && typeof previewController.clear === 'function') {
            var clearedSt = previewController.clear(q('preview-host'));
            syncPreviewControlUi(clearedSt);
          }
          markTestStaleIfNeeded();
        }
      };
    }

    // Wire Phase 8.3 Preview Controls
    qAll('[data-preview-mode]').forEach(function(btn) {
      btn.onclick = function() {
        var modeVal = btn.getAttribute('data-preview-mode');
        previewState.mode = modeVal === 'html' ? 'html' : 'text';
        previewState.userChangedMode = true;
        renderEffectPreviewNow();
      };
    });

    qAll('[data-preview-theme]').forEach(function(btn) {
      btn.onclick = function() {
        var tVal = btn.getAttribute('data-preview-theme');
        previewState.themeMode = (tVal === 'light' || tVal === 'dark') ? tVal : 'follow';
        renderEffectPreviewNow();
      };
    });

    var previewRefreshBtn = q('preview-refresh-btn');
    if (previewRefreshBtn) {
      previewRefreshBtn.onclick = function() {
        if (!testState.result || !testState.result.ok) {
          notifyToast('暂无有效测试结果，请先点击「运行测试」');
          renderEffectPreviewNow();
          return;
        }
        renderEffectPreviewNow();
      };
    }

    var previewClearBtn = q('preview-clear-btn');
    if (previewClearBtn) {
      previewClearBtn.onclick = function() {
        if (previewController && typeof previewController.clear === 'function') {
          var st = previewController.clear(q('preview-host'));
          syncPreviewControlUi(st);
        }
      };
    }

    var previewExpandBtn = q('preview-expand-btn');
    if (previewExpandBtn) {
      previewExpandBtn.onclick = function() {
        previewState.expanded = !previewState.expanded;
        syncPreviewControlUi();
      };
    }

    var applyGlobalCssChk = q('preview-apply-global-css');
    if (applyGlobalCssChk) {
      applyGlobalCssChk.onchange = function() {
        previewState.userChangedApplyGlobalCss = true;
        previewState.applyGlobalCss = !!applyGlobalCssChk.checked;
        if (testState.result && testState.result.ok) {
          renderEffectPreviewNow();
        } else {
          syncPreviewControlUi();
        }
      };
    }

    if (global.AiWorkspaceStorage && typeof global.AiWorkspaceStorage.getRegexGlobalCss === 'function') {
      global.AiWorkspaceStorage.getRegexGlobalCss(cleanScope).then(function(rec) {
        if (!modal.isConnected) return;
        if (!previewState.userChangedApplyGlobalCss && rec) {
          previewState.applyGlobalCss = !!rec.enabled;
          if (testState.result && testState.result.ok) {
            renderEffectPreviewNow();
          } else {
            syncPreviewControlUi();
          }
        }
      }).catch(function() {});
    }

    if (global.AiWorkspaceStorage && typeof global.AiWorkspaceStorage.onRegexGlobalCssChanged === 'function') {
      editorGlobalCssUnsub = global.AiWorkspaceStorage.onRegexGlobalCssChanged(function(evt) {
        if (!evt || evt.scope !== cleanScope || !modal.isConnected) return;
        if (!previewState.userChangedApplyGlobalCss) {
          previewState.applyGlobalCss = !!evt.enabled;
        }
        if (testState.result && testState.result.ok) {
          renderEffectPreviewNow();
        } else {
          syncPreviewControlUi();
        }
      });
    }

    var testMatchesToggle = q('test-matches-toggle');
    var testMatchesBody = q('test-matches-body');
    var testMatchesChevron = q('test-matches-chevron');
    if (testMatchesToggle && testMatchesBody) {
      testMatchesToggle.onclick = function() {
        matchDetailsOpen = !matchDetailsOpen;
        testMatchesBody.style.display = matchDetailsOpen ? 'flex' : 'none';
        if (testMatchesChevron) {
          testMatchesChevron.className = 'fa-solid ' + (matchDetailsOpen ? 'fa-chevron-down' : 'fa-chevron-right');
        }
      };
    }

    var testCopyBtn = q('test-copy-btn');
    if (testCopyBtn) {
      testCopyBtn.onclick = function() {
        if (!testState.result || !testState.result.ok) {
          notifyToast('暂无可复制的测试结果');
          return;
        }
        copyTextSafely(testState.result.output || '');
      };
    }

    var testCancelBtn = q('test-cancel-btn');
    if (testCancelBtn) {
      testCancelBtn.onclick = function() {
        testState.latestSeq++;
        cancelActiveTestRun();
        testState.status = 'idle';
        testState.result = { ok: false, status: 'cancelled' };
        renderTestResultUi();
        renderEffectPreviewNow();
      };
    }

    var testRunBtn = q('test-run-btn');
    if (testRunBtn) {
      testRunBtn.onclick = async function() {
        gatherCurrentValues();
        var active = getActiveDraftState();
        var inputStr = testInputEl ? (testInputEl.value || '') : '';
        testState.input = inputStr;

        var testApi = global.AiWorkspaceRegexTest;
        if (!testApi || typeof testApi.runRegexTest !== 'function') {
          notifyToast('测试执行模块尚未加载');
          return;
        }

        cancelActiveTestRun();
        var mySeq = ++testState.latestSeq;
        var reqId = typeof testApi.createRequestId === 'function'
          ? testApi.createRequestId()
          : ('req_' + mySeq + '_' + Date.now());

        testState.activeRequestId = reqId;
        testState.status = 'running';
        testState.isStale = false;
        renderTestResultUi();
        renderEffectPreviewNow();

        var res = await testApi.runRegexTest({
          requestId: reqId,
          pattern: active.pattern,
          flags: active.flags,
          replacement: active.replacement,
          input: inputStr,
          timeoutMs: 1000
        });

        if (mySeq !== testState.latestSeq || !modal.isConnected) {
          return;
        }

        testState.activeRequestId = null;
        testState.status = res.status || (res.ok ? 'success' : 'error');
        res._testedInput = inputStr;
        testState.result = res;
        testState.isStale = false;
        renderTestResultUi();
        renderEffectPreviewNow();
      };
    }

    // General pattern & flags input listeners
    function wireGeneralInputs() {
      var patInp = q('general-pattern');
      var flgInp = q('general-flags');
      var flgCont = q('flags-container');
      var tgtInp = q('general-target');

      if (tgtInp) {
        tgtInp.oninput = function() {
          gatherCurrentValues();
        };
      }

      var syncFlagBtnClasses = function() {
        if (!flgCont) return;
        flgCont.querySelectorAll('[data-reg-flag-chk]').forEach(function(chk) {
          var lbl = chk.closest && chk.closest('.aiw-regex-flag-btn');
          if (lbl) lbl.classList.toggle('is-active', !!chk.checked);
        });
      };

      if (patInp) {
        patInp.oninput = function() {
          hasAttemptedValidate = true;
          refreshDynamicInspectorAndTestHeader();
          markTestStaleIfNeeded();
        };
      }

      if (flgInp) {
        flgInp.oninput = function() {
          var val = flgInp.value.trim();
          if (flgCont) {
            flgCont.querySelectorAll('[data-reg-flag-chk]').forEach(function(chk) {
              var fid = chk.getAttribute('data-reg-flag-chk');
              chk.checked = val.indexOf(fid) !== -1;
            });
            syncFlagBtnClasses();
          }
          refreshDynamicInspectorAndTestHeader();
          markTestStaleIfNeeded();
        };
      }

      if (flgCont) {
        flgCont.querySelectorAll('[data-reg-flag-chk]').forEach(function(chk) {
          chk.onchange = function() {
            var activeFlags = [];
            flgCont.querySelectorAll('[data-reg-flag-chk]').forEach(function(c) {
              if (c.checked) activeFlags.push(c.getAttribute('data-reg-flag-chk'));
            });
            syncFlagBtnClasses();
            if (flgInp) flgInp.value = activeFlags.join('');
            refreshDynamicInspectorAndTestHeader();
            markTestStaleIfNeeded();
          };
        });
      }
    }

    // Wire tool pattern/flags input listeners
    ['comp-pattern', 'comp-flags', 'sym-pattern', 'sym-flags', 'ts-pattern', 'ts-flags', 'filter-pattern', 'filter-flags'].forEach(function(role) {
      var el = q(role);
      if (el) {
        el.addEventListener('input', function() {
          refreshDynamicInspectorAndTestHeader();
          markTestStaleIfNeeded();
        });
      }
    });

    // Wire Component actions
    var compTypeSel = q('comp-type');
    if (compTypeSel) {
      compTypeSel.onchange = function() {
        gatherCurrentValues();
        currentComponentType = compTypeSel.value === 'dynamic' ? 'dynamic' : 'static';
        var td = toolDrafts.component[currentComponentType] || toolDrafts.component.static;
        var tInp = q('comp-target');
        var pInp = q('comp-pattern');
        var fInp = q('comp-flags');
        var rInp = q('comp-replacement');
        var capWrap = q('comp-captures-container');

        if (tInp) tInp.value = td.target;
        if (pInp) pInp.value = td.pattern;
        if (fInp) fInp.value = td.flags;
        if (rInp) rInp.value = td.replacement;
        if (capWrap) capWrap.style.display = currentComponentType === 'dynamic' ? 'block' : 'none';

        cancelActiveTestRun();
        clearPreviewOnContextSwitch();
        markTestStaleIfNeeded();
        refreshDynamicInspectorAndTestHeader();
      };
    }

    var compGenBtn = q('comp-generate-btn');
    if (compGenBtn) {
      compGenBtn.onclick = function() {
        gatherCurrentValues();
        var td = toolDrafts.component[currentComponentType] || toolDrafts.component.static;
        if (!td.target) {
          notifyToast('请先填写目标字符或 XML 结构定义');
          var tInp = q('comp-target');
          if (tInp) tInp.focus();
          return;
        }
        var toolsApi = global.AiWorkspaceRegexTools;
        if (!toolsApi || typeof toolsApi.generateRegexFromTool !== 'function') {
          notifyToast('工具模式生成模块尚未加载');
          return;
        }
        var res = toolsApi.generateRegexFromTool({
          category: 'component',
          target: td.target,
          options: { componentType: currentComponentType, flags: td.flags || 'g' }
        });
        if (res.ok) {
          td.pattern = res.pattern;
          td.flags = res.flags || 'g';
          td.captures = res.captures || [];
          td.generatedPattern = res.pattern;

          var pInp = q('comp-pattern');
          var fInp = q('comp-flags');
          var capWrap = q('comp-captures-container');
          if (pInp) pInp.value = td.pattern;
          if (fInp) fInp.value = td.flags;
          if (capWrap) capWrap.style.display = currentComponentType === 'dynamic' ? 'block' : 'none';

          markTestStaleIfNeeded();
          refreshDynamicInspectorAndTestHeader();
          notifyToast('成功生成表达式');
        } else {
          notifyToast((res.error && res.error.message) || '生成正则表达式失败');
        }
      };
    }

    // Wire Symbol actions
    var symGenBtn = q('sym-generate-btn');
    if (symGenBtn) {
      symGenBtn.onclick = function() {
        gatherCurrentValues();
        var td = toolDrafts.symbol;
        if (!td.startSymbol.trim() || !td.endSymbol.trim()) {
          notifyToast('开始符号和结束符号不能为空');
          return;
        }
        var toolsApi = global.AiWorkspaceRegexTools;
        if (!toolsApi || typeof toolsApi.generateRegexFromTool !== 'function') {
          notifyToast('工具生成模块尚未加载');
          return;
        }
        var res = toolsApi.generateRegexFromTool({
          category: 'symbol',
          target: td.startSymbol,
          options: {
            startSymbol: td.startSymbol,
            endSymbol: td.endSymbol,
            allowMultiline: td.allowMultiline,
            flags: td.flags || 'g'
          }
        });
        if (res.ok) {
          td.pattern = res.pattern;
          td.flags = res.flags || 'g';
          td.captures = res.captures || [{ index: 1, fieldName: 'content', label: '符号内部内容' }];
          td.generatedPattern = res.pattern;

          var pInp = q('sym-pattern');
          var fInp = q('sym-flags');
          if (pInp) pInp.value = td.pattern;
          if (fInp) fInp.value = td.flags;

          markTestStaleIfNeeded();
          refreshDynamicInspectorAndTestHeader();
          notifyToast('成功生成符号匹配表达式');
        } else {
          notifyToast((res.error && res.error.message) || '生成失败');
        }
      };
    }

    qAll('[data-sym-preset-start]').forEach(function(btn) {
      btn.onclick = function() {
        var st = btn.getAttribute('data-sym-preset-start');
        var en = btn.getAttribute('data-sym-preset-end');
        var sInput = q('sym-start');
        var eInput = q('sym-end');
        if (sInput) sInput.value = st;
        if (eInput) eInput.value = en;
        if (symGenBtn) symGenBtn.onclick();
      };
    });

    // Wire TextStyle actions
    var tsTypeSel = q('ts-type');
    if (tsTypeSel) {
      tsTypeSel.onchange = function() {
        var t = tsTypeSel.value;
        var pText = q('ts-panel-text');
        var pEmoji = q('ts-panel-emoji');
        var pImage = q('ts-panel-image');
        if (pText) pText.style.display = t === 'text' ? 'flex' : 'none';
        if (pEmoji) pEmoji.style.display = t === 'emoji' ? 'flex' : 'none';
        if (pImage) pImage.style.display = t === 'image' ? 'flex' : 'none';
      };
    }

    var tsApplyRepBtn = q('ts-apply-rep-btn');
    if (tsApplyRepBtn) {
      tsApplyRepBtn.onclick = function() {
        var td = toolDrafts.textStyle;
        if (td.pendingReplacement != null) {
          td.replacement = td.pendingReplacement;
          td.lastAutoReplacement = td.pendingReplacement;
          td.pendingReplacement = null;
          var rInp = q('ts-replacement');
          if (rInp) rInp.value = td.replacement;
          var bar = q('ts-overwrite-bar');
          if (bar) bar.style.display = 'none';
          markTestStaleIfNeeded();
          refreshDynamicInspectorAndTestHeader();
        }
      };
    }

    var tsGenBtn = q('ts-generate-btn');
    if (tsGenBtn) {
      tsGenBtn.onclick = function() {
        gatherCurrentValues();
        var td = toolDrafts.textStyle;
        var kws = String(td.keywords || '').split(/[\r\n]+/).map(function(s) { return s.trim(); }).filter(Boolean);
        if (kws.length === 0) {
          notifyToast('目标关键词不能为空');
          var kwInp = q('ts-keywords');
          if (kwInp) kwInp.focus();
          return;
        }
        if (td.styleType === 'emoji' && !String(td.emojiContent || '').trim()) {
          notifyToast('表情替换内容不能为空');
          return;
        }
        if (td.styleType === 'image' && !String((td.imageContent && td.imageContent.src) || '').trim()) {
          notifyToast('图片地址不能为空');
          return;
        }
        var toolsApi = global.AiWorkspaceRegexTools;
        if (!toolsApi || typeof toolsApi.generateRegexFromTool !== 'function') {
          notifyToast('工具生成模块尚未加载');
          return;
        }
        var res = toolsApi.generateRegexFromTool({
          category: 'textStyle',
          options: {
            styleType: td.styleType,
            keywords: kws,
            caseSensitive: td.caseSensitive,
            textStyle: td.textStyle,
            emojiContent: td.emojiContent,
            imageContent: td.imageContent
          }
        });
        if (res.ok) {
          td.pattern = res.pattern;
          td.flags = res.flags || 'g';
          td.generatedPattern = res.pattern;

          var pInp = q('ts-pattern');
          var fInp = q('ts-flags');
          var rInp = q('ts-replacement');
          var bar = q('ts-overwrite-bar');
          if (pInp) pInp.value = td.pattern;
          if (fInp) fInp.value = td.flags;

          var existingRep = rInp ? rInp.value : td.replacement;
          var isManualModified = Boolean(existingRep && existingRep !== td.lastAutoReplacement && existingRep !== res.replacement);
          if (res.replacement !== undefined && res.replacement !== null) {
            if (!existingRep || !isManualModified) {
              td.replacement = res.replacement;
              td.lastAutoReplacement = res.replacement;
              td.pendingReplacement = null;
              if (rInp) rInp.value = res.replacement;
              if (bar) bar.style.display = 'none';
            } else {
              td.pendingReplacement = res.replacement;
              if (bar) bar.style.display = 'flex';
            }
          }

          markTestStaleIfNeeded();
          refreshDynamicInspectorAndTestHeader();
          notifyToast('成功生成文本样式表达式与替换模板');
        } else {
          notifyToast((res.error && res.error.message) || '生成失败');
        }
      };
    }

    // Wire Content Filter actions (Phase 6.5)
    var filterTypeSel = q('filter-type');
    if (filterTypeSel) {
      filterTypeSel.onchange = function() {
        var ft = filterTypeSel.value;
        var fpLit = q('filter-panel-literal');
        var fpSym = q('filter-panel-symbol');
        var fpXml = q('filter-panel-xml');
        if (fpLit) fpLit.style.display = ft === 'literal' ? 'flex' : 'none';
        if (fpSym) fpSym.style.display = ft === 'symbol' ? 'flex' : 'none';
        if (fpXml) fpXml.style.display = ft === 'xml' ? 'flex' : 'none';
      };
    }

    var filterApplyRepBtn = q('filter-apply-rep-btn');
    if (filterApplyRepBtn) {
      filterApplyRepBtn.onclick = function() {
        var td = toolDrafts.filter;
        td.replacement = '';
        td.pendingReplacement = null;
        var rInp = q('filter-replacement');
        if (rInp) rInp.value = '';
        var bar = q('filter-overwrite-bar');
        if (bar) bar.style.display = 'none';
        markTestStaleIfNeeded();
        refreshDynamicInspectorAndTestHeader();
      };
    }

    var filterGenBtn = q('filter-generate-btn');
    if (filterGenBtn) {
      filterGenBtn.onclick = function() {
        gatherCurrentValues();
        var td = toolDrafts.filter;
        var toolsApi = global.AiWorkspaceRegexTools;
        if (!toolsApi || typeof toolsApi.generateRegexFromTool !== 'function') {
          notifyToast('工具生成模块尚未加载');
          return;
        }
        var res = toolsApi.generateRegexFromTool({
          category: 'filter',
          target: td.target,
          options: {
            filterType: td.filterType,
            keywords: td.keywords,
            caseSensitive: td.caseSensitive,
            startSymbol: td.startSymbol,
            endSymbol: td.endSymbol,
            allowMultiline: td.allowMultiline,
            tagName: td.tagName,
            flags: td.flags || 'g'
          }
        });
        if (res.ok) {
          td.pattern = res.pattern;
          td.flags = res.flags || 'g';
          td.generatedPattern = res.pattern;

          var pInp = q('filter-pattern');
          var fInp = q('filter-flags');
          var rInp = q('filter-replacement');
          var bar = q('filter-overwrite-bar');
          if (pInp) pInp.value = td.pattern;
          if (fInp) fInp.value = td.flags;

          var existingRep = rInp ? rInp.value : td.replacement;
          if (existingRep && existingRep.length > 0) {
            td.pendingReplacement = '';
            if (bar) bar.style.display = 'flex';
          } else {
            td.replacement = '';
            td.pendingReplacement = null;
            if (rInp) rInp.value = '';
            if (bar) bar.style.display = 'none';
          }

          markTestStaleIfNeeded();
          refreshDynamicInspectorAndTestHeader();
          notifyToast('成功生成过滤表达式');
        } else {
          notifyToast((res.error && res.error.message) || '生成过滤表达式失败');
        }
      };
    }

    qAll('[data-filter-preset-start]').forEach(function(btn) {
      btn.onclick = function() {
        var st = btn.getAttribute('data-filter-preset-start');
        var en = btn.getAttribute('data-filter-preset-end');
        var sInp = q('filter-start');
        var eInp = q('filter-end');
        if (sInp) sInp.value = st;
        if (eInp) eInp.value = en;
        if (filterGenBtn) filterGenBtn.onclick();
      };
    });

    function syncActiveCategoryUi() {
      var compSec = q('component-section');
      var symSec = q('symbol-section');
      var tsSec = q('textstyle-section');
      var filterSec = q('filter-section');

      if (compSec) { compSec.hidden = currentCategory !== 'component'; compSec.style.display = currentCategory === 'component' ? 'flex' : 'none'; }
      if (symSec) { symSec.hidden = currentCategory !== 'symbol'; symSec.style.display = currentCategory === 'symbol' ? 'flex' : 'none'; }
      if (tsSec) { tsSec.hidden = currentCategory !== 'textStyle'; tsSec.style.display = currentCategory === 'textStyle' ? 'flex' : 'none'; }
      if (filterSec) { filterSec.hidden = currentCategory !== 'filter'; filterSec.style.display = currentCategory === 'filter' ? 'flex' : 'none'; }

      qAll('[data-re-cat-btn]').forEach(function(btn) {
        var isAct = btn.getAttribute('data-re-cat-btn') === currentCategory;
        btn.classList.toggle('is-active', isAct);
        btn.setAttribute('aria-pressed', isAct ? 'true' : 'false');
      });

      if (currentCategory === 'component') {
        var tdComp = toolDrafts.component[currentComponentType] || toolDrafts.component.static;
        if (compTypeSel) compTypeSel.value = currentComponentType;
        var ctInp = q('comp-target');
        var cpInp = q('comp-pattern');
        var cfInp = q('comp-flags');
        var crInp = q('comp-replacement');
        var cCapWrap = q('comp-captures-container');
        if (ctInp) ctInp.value = tdComp.target;
        if (cpInp) cpInp.value = tdComp.pattern;
        if (cfInp) cfInp.value = tdComp.flags;
        if (crInp) crInp.value = tdComp.replacement;
        if (cCapWrap) { cCapWrap.hidden = currentComponentType !== 'dynamic'; cCapWrap.style.display = currentComponentType === 'dynamic' ? 'block' : 'none'; }
      } else if (currentCategory === 'symbol') {
        var tdSym = toolDrafts.symbol;
        var sInp = q('sym-start');
        var eInp = q('sym-end');
        var mInp = q('sym-multiline');
        var spInp = q('sym-pattern');
        var sfInp = q('sym-flags');
        var srInp = q('sym-replacement');
        if (sInp) sInp.value = tdSym.startSymbol;
        if (eInp) eInp.value = tdSym.endSymbol;
        if (mInp) mInp.checked = !!tdSym.allowMultiline;
        if (spInp) spInp.value = tdSym.pattern;
        if (sfInp) sfInp.value = tdSym.flags;
        if (srInp) srInp.value = tdSym.replacement;
      } else if (currentCategory === 'textStyle') {
        var tdTs = toolDrafts.textStyle;
        if (tsTypeSel) {
          tsTypeSel.value = tdTs.styleType;
          tsTypeSel.onchange();
        }
        var kwInp = q('ts-keywords');
        var csInp = q('ts-casesensitive');
        var tpInp = q('ts-pattern');
        var tfInp = q('ts-flags');
        var trInp = q('ts-replacement');
        if (kwInp) kwInp.value = tdTs.keywords;
        if (csInp) csInp.checked = !!tdTs.caseSensitive;
        if (tpInp) tpInp.value = tdTs.pattern;
        if (tfInp) tfInp.value = tdTs.flags;
        if (trInp) trInp.value = tdTs.replacement;
      } else if (currentCategory === 'filter') {
        var tdF = toolDrafts.filter;
        if (filterTypeSel) {
          filterTypeSel.value = tdF.filterType;
          filterTypeSel.onchange();
        }
        var fkInp = q('filter-keywords');
        var fcsInp = q('filter-casesensitive');
        var fsInp = q('filter-start');
        var feInp = q('filter-end');
        var fmInp = q('filter-multiline');
        var ftagInp = q('filter-tagname');
        var fpInp = q('filter-pattern');
        var ffInp = q('filter-flags');
        var frInp = q('filter-replacement');
        if (fkInp) fkInp.value = tdF.keywords;
        if (fcsInp) fcsInp.checked = !!tdF.caseSensitive;
        if (fsInp) fsInp.value = tdF.startSymbol;
        if (feInp) feInp.value = tdF.endSymbol;
        if (fmInp) fmInp.checked = !!tdF.allowMultiline;
        if (ftagInp) ftagInp.value = tdF.tagName;
        if (fpInp) fpInp.value = tdF.pattern;
        if (ffInp) ffInp.value = tdF.flags;
        if (frInp) frInp.value = tdF.replacement;
      }
    }

    var catSelect = q('ed-category');
    var modeSelect = q('ed-mode');
    var catWrap = q('ed-cat-wrap');
    var genSection = q('general-section');
    var toolSection = q('tool-section');

    if (catSelect) {
      catSelect.onchange = function() {
        gatherCurrentValues();
        currentCategory = catSelect.value;
        syncActiveCategoryUi();
        cancelActiveTestRun();
        clearPreviewOnContextSwitch();
        markTestStaleIfNeeded();
        refreshDynamicInspectorAndTestHeader();
      };
    }

    if (modeSelect) {
      modeSelect.onchange = function() {
        gatherCurrentValues();
        currentMode = modeSelect.value === 'tool' ? 'tool' : 'general';
        qAll('[data-re-mode-btn]').forEach(function(btn) {
          var isAct = btn.getAttribute('data-re-mode-btn') === currentMode;
          btn.classList.toggle('is-active', isAct);
          btn.setAttribute('aria-pressed', isAct ? 'true' : 'false');
        });
        if (catWrap) { catWrap.hidden = currentMode !== 'tool'; catWrap.style.display = currentMode === 'tool' ? 'block' : 'none'; }
        if (genSection) { genSection.hidden = currentMode !== 'general'; genSection.style.display = currentMode === 'general' ? 'flex' : 'none'; }
        if (toolSection) { toolSection.hidden = currentMode !== 'tool'; toolSection.style.display = currentMode === 'tool' ? 'flex' : 'none'; }

        if (currentMode === 'general') {
          var pInp = q('general-pattern');
          var fInp = q('general-flags');
          var rInp = q('general-replacement');
          var tInp = q('general-target');
          if (pInp) pInp.value = generalDraft.pattern;
          if (fInp) fInp.value = generalDraft.flags;
          if (rInp) rInp.value = generalDraft.replacement;
          if (tInp) tInp.value = generalDraft.target;
          var flgCont = q('flags-container');
          if (flgCont) {
            flgCont.querySelectorAll('[data-reg-flag-chk]').forEach(function(chk) {
              var fid = chk.getAttribute('data-reg-flag-chk');
              chk.checked = (generalDraft.flags || 'g').indexOf(fid) !== -1;
              var lbl = chk.closest && chk.closest('.aiw-regex-flag-btn');
              if (lbl) lbl.classList.toggle('is-active', !!chk.checked);
            });
          }
        } else {
          if (catSelect) catSelect.value = currentCategory;
          syncActiveCategoryUi();
        }

        cancelActiveTestRun();
        clearPreviewOnContextSwitch();
        markTestStaleIfNeeded();
        refreshDynamicInspectorAndTestHeader();
      };
    }

    qAll('[data-re-mode-btn]').forEach(function(btn) {
      btn.onclick = function() {
        var nextMode = btn.getAttribute('data-re-mode-btn') === 'tool' ? 'tool' : 'general';
        if (modeSelect) {
          modeSelect.value = nextMode;
          if (typeof modeSelect.onchange === 'function') modeSelect.onchange();
        }
      };
    });

    qAll('[data-re-cat-btn]').forEach(function(btn) {
      btn.onclick = function() {
        var nextCat = btn.getAttribute('data-re-cat-btn');
        if (catSelect && nextCat) {
          catSelect.value = nextCat;
          if (typeof catSelect.onchange === 'function') catSelect.onchange();
        }
      };
    });

    wireGeneralInputs();
    refreshDynamicInspectorAndTestHeader();
    renderTestResultUi();
    syncPreviewControlUi();

    var cancelBtn = q('ed-cancel');
    if (cancelBtn) {
      cancelBtn.onclick = function() {
        closeRegexSharedModal(modal);
      };
    }

    var aoToggleBtn = q('ao-toggle');
    var aoBodyEl = q('ao-body');
    var aoChevronEl = q('ao-chevron');
    var aoStatusBadgeEl = q('ao-status-badge');
    var aoEnabledChk = q('ao-enabled');
    var aoTemplateEl = q('ao-template');
    var aoUseTargetBtn = q('ao-use-target');
    var aoTimingEl = q('ao-timing');
    var aoTimingCondEl = q('ao-timing-cond');
    var aoReqEl = q('ao-requirements');
    var aoConEl = q('ao-constraints');
    var aoGenLocalBtn = q('ao-gen-local');
    var aoGenAiBtn = q('ao-gen-ai');
    var aoCancelAiBtn = q('ao-cancel-ai');
    var aoAiStatusEl = q('ao-ai-status');
    var aoDraftBoxEl = q('ao-ai-draft-box');
    var aoDraftTextEl = q('ao-ai-draft-text');
    var aoApplyDraftBtn = q('ao-ai-apply');
    var aoDiscardDraftBtn = q('ao-ai-discard');
    var aoInstructionEl = q('ao-instruction');
    var aoResetAutoBtn = q('ao-reset-auto');
    var aoCopyBtn = q('ao-copy');
    var aoModeHintEl = q('ao-mode-hint');
    var aoTokenEstEl = q('ao-token-est');
    var aoDiagEl = q('ao-diagnostics');

    function buildRuleSnapshotForAIOutput() {
      var activeNow = getActiveDraftState();
      var nameNow = (currentMode === 'general' ? generalDraft.name : toolCommon.name) || '';
      var targetNow = currentMode === 'general' ? (generalDraft.target || '') : (getCurrentToolDraft().target || '');
      return {
        id: aiOutputRuleKey,
        name: nameNow.trim() || '未命名规则',
        mode: currentMode,
        category: currentMode === 'tool' ? currentCategory : null,
        target: targetNow,
        pattern: activeNow.pattern || '',
        flags: activeNow.flags || 'g',
        captures: activeNow.genCaptures || []
      };
    }

    function syncAIOutputDraftFromInputs() {
      if (aoEnabledChk) aiOutputDraft.enabled = Boolean(aoEnabledChk.checked);
      if (aoTemplateEl) aiOutputDraft.template = aoTemplateEl.value || '';
      if (aoTimingEl) aiOutputDraft.timing = aoTimingEl.value || 'replyEnd';
      if (aoTimingCondEl) aiOutputDraft.timingCondition = aoTimingCondEl.value || '';
      if (aoReqEl) aiOutputDraft.requirements = aoReqEl.value || '';
      if (aoConEl) aiOutputDraft.constraints = aoConEl.value || '';
      if (aoInstructionEl && aiOutputRuntime.manualEdited) {
        aiOutputDraft.instructionMode = 'custom';
        aiOutputDraft.customInstruction = aoInstructionEl.value || '';
      } else {
        aiOutputDraft.instructionMode = 'structured';
      }
      if (aoTimingCondEl) {
        var showCond = (aiOutputDraft.timing === 'condition' || aiOutputDraft.timing === 'custom');
        aoTimingCondEl.style.display = showCond ? '' : 'none';
      }
      if (aoStatusBadgeEl) {
        aoStatusBadgeEl.textContent = aiOutputDraft.enabled ? '· 已启用' : '· 未启用';
        aoStatusBadgeEl.style.color = aiOutputDraft.enabled ? 'var(--aiw-pink-deep)' : 'var(--aiw-hint)';
      }
    }

    function computeLocalInstructionText(forceStructured) {
      var ruleSnap = buildRuleSnapshotForAIOutput();
      var aoForBuild = Object.assign({}, aiOutputDraft, forceStructured ? { instructionMode: 'structured', customInstruction: '' } : {});
      if (aiOutputMod && typeof aiOutputMod.buildLocalInstruction === 'function') {
        return aiOutputMod.buildLocalInstruction(ruleSnap, aoForBuild);
      }
      var lines = ['【输出结构：' + ruleSnap.name + '】'];
      if (aoForBuild.template) lines.push('目标格式示例：\n' + aoForBuild.template.trim());
      if (aoForBuild.requirements) lines.push('内容要求：' + aoForBuild.requirements.trim());
      if (aoForBuild.constraints) lines.push('强制约束：' + aoForBuild.constraints.trim());
      return lines.join('\n');
    }

    function refreshAIOutputPreviewAndDiagnostics(forceInstructionText) {
      syncAIOutputDraftFromInputs();
      var text = typeof forceInstructionText === 'string'
        ? forceInstructionText
        : (aiOutputRuntime.manualEdited ? (aiOutputDraft.customInstruction || '') : computeLocalInstructionText(true));
      if (aoInstructionEl && (typeof forceInstructionText === 'string' || !aiOutputRuntime.manualEdited)) {
        aoInstructionEl.value = text;
      }
      if (aoModeHintEl) {
        aoModeHintEl.textContent = aiOutputRuntime.manualEdited ? '当前为手动编辑指令' : '当前为结构化自动生成预览';
      }
      if (aoResetAutoBtn) {
        aoResetAutoBtn.style.display = aiOutputRuntime.manualEdited ? '' : 'none';
      }
      if (aoTokenEstEl) {
        var est = (aiOutputMod && typeof aiOutputMod.estimateTokens === 'function')
          ? aiOutputMod.estimateTokens(text)
          : { chars: text.length, estimatedTokens: Math.ceil(text.length / 2) };
        aoTokenEstEl.textContent = '约 ' + est.estimatedTokens + ' Token（估算，' + est.chars + ' 字符）';
      }
      if (aoDiagEl) {
        var warnings = [];
        if (aiOutputMod && typeof aiOutputMod.checkTemplateConsistency === 'function') {
          var ruleSnap = buildRuleSnapshotForAIOutput();
          var cRes = aiOutputMod.checkTemplateConsistency(ruleSnap, aiOutputDraft);
          if (cRes && Array.isArray(cRes.warnings) && cRes.warnings.length > 0) {
            warnings = cRes.warnings;
          }
        }
        if (warnings.length > 0) {
          aoDiagEl.style.display = 'flex';
          aoDiagEl.innerHTML = warnings.map(function(w) {
            return '<div class="aiw-regex-warn-banner" style="margin:0;font-size:12px;">' + escapeHtml(w) + '</div>';
          }).join('');
        } else {
          aoDiagEl.style.display = 'none';
          aoDiagEl.innerHTML = '';
        }
      }
    }

    function setAIOutputBusy(busy, statusText) {
      aiOutputRuntime.aiBusy = Boolean(busy);
      if (aoGenAiBtn) {
        aoGenAiBtn.disabled = aiOutputRuntime.aiBusy;
        aoGenAiBtn.innerHTML = aiOutputRuntime.aiBusy
          ? '<i class="fa-solid fa-spinner fa-spin"></i> 生成中...'
          : '<i class="fa-solid fa-sparkles"></i> AI 一键生成指令';
      }
      if (aoCancelAiBtn) {
        aoCancelAiBtn.style.display = aiOutputRuntime.aiBusy ? '' : 'none';
      }
      if (aoAiStatusEl) {
        if (statusText) {
          aoAiStatusEl.style.display = '';
          aoAiStatusEl.textContent = statusText;
        } else {
          aoAiStatusEl.style.display = 'none';
          aoAiStatusEl.textContent = '';
        }
      }
    }

    if (aoToggleBtn && aoBodyEl) {
      aoToggleBtn.onclick = function() {
        aiOutputRuntime.expanded = !aiOutputRuntime.expanded;
        aoBodyEl.hidden = !aiOutputRuntime.expanded;
        aoToggleBtn.setAttribute('aria-expanded', aiOutputRuntime.expanded ? 'true' : 'false');
        if (aoChevronEl) {
          aoChevronEl.className = aiOutputRuntime.expanded ? 'fa-solid fa-chevron-up' : 'fa-solid fa-chevron-down';
        }
        if (aiOutputRuntime.expanded) {
          gatherCurrentValues();
          refreshAIOutputPreviewAndDiagnostics();
        }
      };
    }

    if (aoEnabledChk) {
      aoEnabledChk.onchange = function() { refreshAIOutputPreviewAndDiagnostics(); };
    }
    [aoTemplateEl, aoReqEl, aoConEl, aoTimingCondEl].forEach(function(el) {
      if (el) el.addEventListener('input', function() { refreshAIOutputPreviewAndDiagnostics(); });
    });
    if (aoTimingEl) {
      aoTimingEl.onchange = function() { refreshAIOutputPreviewAndDiagnostics(); };
    }
    if (aoInstructionEl) {
      aoInstructionEl.addEventListener('input', function() {
        aiOutputRuntime.manualEdited = true;
        aiOutputDraft.instructionMode = 'custom';
        aiOutputDraft.customInstruction = aoInstructionEl.value || '';
        refreshAIOutputPreviewAndDiagnostics(aiOutputDraft.customInstruction);
      });
    }
    if (aoResetAutoBtn) {
      aoResetAutoBtn.onclick = function() {
        aiOutputRuntime.manualEdited = false;
        aiOutputDraft.instructionMode = 'structured';
        aiOutputDraft.customInstruction = '';
        refreshAIOutputPreviewAndDiagnostics();
      };
    }
    if (aoUseTargetBtn) {
      aoUseTargetBtn.onclick = function() {
        gatherCurrentValues();
        var targetNow = currentMode === 'general' ? (generalDraft.target || '') : (getCurrentToolDraft().target || '');
        if (!targetNow.trim()) {
          notifyToast('当前规则尚未填写目标结构');
          return;
        }
        if (aoTemplateEl) aoTemplateEl.value = targetNow.trim();
        refreshAIOutputPreviewAndDiagnostics();
        notifyToast('已带入当前规则目标结构');
      };
    }
    if (aoGenLocalBtn) {
      aoGenLocalBtn.onclick = function() {
        gatherCurrentValues();
        if (aiOutputRuntime.manualEdited) {
          var ok = typeof global.confirm === 'function'
            ? global.confirm('检测到你已手动编辑过最终指令，本地生成将覆盖当前内容。是否继续？')
            : true;
          if (!ok) return;
        }
        aiOutputRuntime.manualEdited = false;
        aiOutputDraft.instructionMode = 'structured';
        aiOutputDraft.customInstruction = '';
        var generated = computeLocalInstructionText(true);
        refreshAIOutputPreviewAndDiagnostics(generated);
        notifyToast('已在本地生成输出指令（未调用 AI）');
      };
    }
    if (aoCopyBtn) {
      aoCopyBtn.onclick = async function() {
        var textToCopy = aoInstructionEl ? (aoInstructionEl.value || '') : computeLocalInstructionText(false);
        if (!textToCopy.trim()) {
          notifyToast('当前没有可复制的指令内容');
          return;
        }
        try {
          if (global.navigator && global.navigator.clipboard && typeof global.navigator.clipboard.writeText === 'function') {
            await global.navigator.clipboard.writeText(textToCopy);
            notifyToast('已复制输出指令');
          } else {
            notifyToast('当前环境不支持自动复制，请手动全选复制');
          }
        } catch (_) {
          notifyToast('复制失败，请手动全选复制');
        }
      };
    }
    if (aoCancelAiBtn) {
      aoCancelAiBtn.onclick = function() {
        if (aiOutputRuntime.abortCtrl) {
          try { aiOutputRuntime.abortCtrl.abort(); } catch (_) {}
          aiOutputRuntime.abortCtrl = null;
        }
        if (aiOutputMod && typeof aiOutputMod.cancelInstructionGeneration === 'function') {
          aiOutputMod.cancelInstructionGeneration(cleanScope, aiOutputRuleKey);
        }
        setAIOutputBusy(false, '已取消 AI 生成。');
      };
    }
    if (aoGenAiBtn) {
      aoGenAiBtn.onclick = async function() {
        if (aiOutputRuntime.aiBusy) return;
        gatherCurrentValues();
        syncAIOutputDraftFromInputs();
        if (!aiOutputMod || typeof aiOutputMod.generateInstructionWithAI !== 'function') {
          setAIOutputBusy(false, 'AI 输出指令助手模块未加载。');
          return;
        }
        var aiApi = AI();
        if (!aiApi || typeof aiApi.requestChatCompletion !== 'function') {
          setAIOutputBusy(false, '当前未检测到可用的 AI 请求服务，请先完成模型 API 配置。');
          return;
        }
        var ctrl = typeof AbortController === 'function' ? new AbortController() : null;
        aiOutputRuntime.abortCtrl = ctrl;
        aiOutputRuntime.pendingDraft = null;
        if (aoDraftBoxEl) aoDraftBoxEl.style.display = 'none';
        setAIOutputBusy(true, '');

        var res = await aiOutputMod.generateInstructionWithAI({
          scope: cleanScope,
          rule: buildRuleSnapshotForAIOutput(),
          aiOutput: aiOutputDraft,
          signal: ctrl ? ctrl.signal : undefined,
          requestFn: async function(reqOpts) {
            var resp = await aiApi.requestChatCompletion({
              messages: reqOpts.messages,
              temperature: 0.2,
              signal: reqOpts.signal
            });
            if (typeof resp === 'string') return resp;
            if (resp && typeof resp.content === 'string') return resp.content;
            if (resp && typeof resp.text === 'string') return resp.text;
            if (resp && resp.choices && resp.choices[0] && resp.choices[0].message) {
              return resp.choices[0].message.content || '';
            }
            return '';
          }
        });

        aiOutputRuntime.abortCtrl = null;
        if (!res || !res.ok) {
          var errMsg = (res && res.error) ? res.error : 'AI 生成失败，请稍后重试。';
          if (res && res.code === 'ABORTED') {
            setAIOutputBusy(false, '已取消生成。');
          } else if (res && res.code === 'STALE_RESULT') {
            setAIOutputBusy(false, '');
          } else {
            setAIOutputBusy(false, errMsg + '（可直接重试或使用「本地生成指令」）');
          }
          return;
        }

        aiOutputRuntime.pendingDraft = res;
        if (aoDraftTextEl) aoDraftTextEl.textContent = res.previewText || '';
        if (aoDraftBoxEl) aoDraftBoxEl.style.display = 'flex';
        setAIOutputBusy(false, '');
        notifyToast('已生成 AI 草稿，请预览确认后应用');
      };
    }
    if (aoApplyDraftBtn) {
      aoApplyDraftBtn.onclick = function() {
        var pending = aiOutputRuntime.pendingDraft;
        if (!pending || !pending.draft) return;
        if (pending.draft.requirements && aoReqEl) aoReqEl.value = pending.draft.requirements;
        if (pending.draft.constraints && aoConEl) aoConEl.value = pending.draft.constraints;
        aiOutputRuntime.manualEdited = false;
        aiOutputDraft.instructionMode = 'structured';
        aiOutputDraft.customInstruction = '';
        aiOutputRuntime.pendingDraft = null;
        if (aoDraftBoxEl) aoDraftBoxEl.style.display = 'none';
        refreshAIOutputPreviewAndDiagnostics(pending.previewText || computeLocalInstructionText(true));
        notifyToast('已应用 AI 草稿，点击「保存规则」后生效');
      };
    }
    if (aoDiscardDraftBtn) {
      aoDiscardDraftBtn.onclick = function() {
        aiOutputRuntime.pendingDraft = null;
        if (aoDraftBoxEl) aoDraftBoxEl.style.display = 'none';
      };
    }

    refreshAIOutputPreviewAndDiagnostics();

    var saveBtnEl = q('ed-save');
    if (saveBtnEl) {
      saveBtnEl.onclick = async function() {
        hasAttemptedValidate = true;
        gatherCurrentValues();
        updateGeneralValidationAndPreview();

        var nameVal = (currentMode === 'general' ? generalDraft.name : toolCommon.name).trim();
        if (!nameVal) {
          notifyToast('请输入正则规则名称');
          var nameInput = q('ed-name');
          if (nameInput) nameInput.focus();
          return;
        }

        var active = getActiveDraftState();
        var toolOptsPayload = null;
        var capturesToSave = [];

        if (currentMode === 'tool') {
          if (currentCategory === 'component') {
            toolOptsPayload = { componentType: currentComponentType };
          } else if (currentCategory === 'symbol') {
            toolOptsPayload = {
              startSymbol: toolDrafts.symbol.startSymbol,
              endSymbol: toolDrafts.symbol.endSymbol,
              allowMultiline: toolDrafts.symbol.allowMultiline
            };
          } else if (currentCategory === 'textStyle') {
            var tsKws = String(toolDrafts.textStyle.keywords || '').split(/[\r\n]+/).map(function(s) { return s.trim(); }).filter(Boolean);
            toolOptsPayload = {
              styleType: toolDrafts.textStyle.styleType,
              keywords: tsKws,
              caseSensitive: toolDrafts.textStyle.caseSensitive,
              textStyle: toolDrafts.textStyle.textStyle,
              emojiContent: toolDrafts.textStyle.emojiContent,
              imageContent: toolDrafts.textStyle.imageContent
            };
          } else if (currentCategory === 'filter') {
            var fltKws = String(toolDrafts.filter.keywords || '').split(/[\r\n]+/).map(function(s) { return s.trim(); }).filter(Boolean);
            toolOptsPayload = {
              filterType: toolDrafts.filter.filterType,
              keywords: fltKws,
              caseSensitive: toolDrafts.filter.caseSensitive,
              startSymbol: toolDrafts.filter.startSymbol,
              endSymbol: toolDrafts.filter.endSymbol,
              allowMultiline: toolDrafts.filter.allowMultiline,
              tagName: toolDrafts.filter.tagName
            };
          }

          if (active.patternMatchesGenerated && Array.isArray(active.genCaptures)) {
            capturesToSave = active.genCaptures;
          }
        }

        var payload = {
          name: nameVal,
          description: toolCommon.description,
          mode: currentMode,
          category: currentMode === 'tool' ? currentCategory : null,
          toolOptions: toolOptsPayload,
          captures: capturesToSave,
          target: currentMode === 'general' ? generalDraft.target : getCurrentToolDraft().target,
          pattern: active.pattern,
          flags: active.flags,
          replacement: active.replacement,
          enabled: currentMode === 'general' ? generalDraft.enabled : toolCommon.enabled,
          userVisible: currentMode === 'general' ? generalDraft.userVisible : toolCommon.userVisible,
          localCss: (function() {
            var lcTa = q('local-css-ta');
            return lcTa ? String(lcTa.value || '') : localCssDraft.css;
          })(),
          localCssEnabled: (function() {
            var lcChk = q('local-css-enabled');
            return lcChk ? Boolean(lcChk.checked) : localCssDraft.enabled;
          })(),
          useGlobalCss: (function() {
            var ugChk = q('local-css-use-global');
            return ugChk ? Boolean(ugChk.checked) : localCssDraft.useGlobalCss;
          })(),
          aiOutput: (function() {
            syncAIOutputDraftFromInputs();
            var nextAo = Object.assign({}, aiOutputDraft, {
              revision: (Number(aiOutputDraft.revision) || 1) + 1
            });
            if (aiOutputMod && typeof aiOutputMod.normalizeAIOutputConfig === 'function') {
              return aiOutputMod.normalizeAIOutputConfig(nextAo);
            }
            return nextAo;
          })()
        };

        if (payload.localCssEnabled && payload.localCss.trim() && global.AiWorkspaceRegexPreview && typeof global.AiWorkspaceRegexPreview.inspectGlobalCss === 'function') {
          var lcInsp = global.AiWorkspaceRegexPreview.inspectGlobalCss(payload.localCss);
          if (!lcInsp.valid || lcInsp.overLimit) {
            var lcErrMsg = (lcInsp.blockingErrors && lcInsp.blockingErrors[0]) || '专属 CSS 语法不合法或超出预算上限';
            notifyToast(lcErrMsg);
            var lcDiagEl = q('local-css-diag');
            if (lcDiagEl) {
              lcDiagEl.textContent = lcErrMsg;
              lcDiagEl.style.display = 'block';
            }
            var lcSec = q('local-css-section');
            if (lcSec) lcSec.open = true;
            return;
          }
        }
        if (!payload.pattern) {
          notifyToast(currentMode === 'general' ? '请输入正则表达式' : '请先自动生成或填写正则表达式主体');
          var patEl = q(currentMode === 'general' ? 'general-pattern' : (currentCategory === 'component' ? 'comp-pattern' : (currentCategory === 'symbol' ? 'sym-pattern' : (currentCategory === 'textStyle' ? 'ts-pattern' : 'filter-pattern'))));
          if (patEl) patEl.focus();
          return;
        }

        var validator = global.validateRegexPattern;
        var vRes = validator ? validator(payload.pattern, payload.flags) : { valid: true, error: null };
        if (!vRes.valid) {
          notifyToast('正则表达式语法错误：' + vRes.error);
          return;
        }

        saveBtnEl.disabled = true;
        saveBtnEl.style.opacity = '0.6';
        saveBtnEl.textContent = '保存中...';

        try {
          var storage = global.AiWorkspaceStorage;
          if (!storage) throw new Error('存储服务未就绪');

          if (action === 'edit' && ruleId) {
            await storage.updateRegexRule(cleanScope, ruleId, payload);
            notifyToast('已更新正则规则「' + nameVal + '」');
          } else {
            await storage.createRegexRule(cleanScope, payload);
            notifyToast('已创建正则规则「' + nameVal + '」');
          }

          closeRegexSharedModal(modal);
          if (onSaved) onSaved();
        } catch (err) {
          saveBtnEl.disabled = false;
          saveBtnEl.style.opacity = '1';
          saveBtnEl.textContent = '保存';
          notifyToast((err && err.message) || '保存正则规则失败');
        }
      };
    }
    // 12-F7: 专属 CSS 交互绑定
    (function wireLocalCssControls() {
      var lcChk = q('local-css-enabled');
      var ugChk = q('local-css-use-global');
      var lcTa = q('local-css-ta');
      var lcBadge = q('local-css-badge');
      var lcCounter = q('local-css-counter');
      var lcDiag = q('local-css-diag');
      var lcCopy = q('local-css-copy');
      var lcPaste = q('local-css-paste');
      var lcClear = q('local-css-clear');

      function updateLcState() {
        localCssDraft.enabled = lcChk ? Boolean(lcChk.checked) : localCssDraft.enabled;
        localCssDraft.useGlobalCss = ugChk ? Boolean(ugChk.checked) : localCssDraft.useGlobalCss;
        localCssDraft.css = lcTa ? String(lcTa.value || '') : localCssDraft.css;
        if (lcBadge) lcBadge.textContent = localCssDraft.enabled ? '· 已启用' : '· 未启用';
        if (lcCounter) lcCounter.textContent = localCssDraft.css.length + ' / 32768';
        if (lcDiag) {
          var errText = '';
          if (localCssDraft.css.length > 32768) {
            errText = '专属 CSS 超过 32768 字符上限';
          } else if (localCssDraft.css.trim() && global.AiWorkspaceRegexPreview && typeof global.AiWorkspaceRegexPreview.inspectGlobalCss === 'function') {
            var ins = global.AiWorkspaceRegexPreview.inspectGlobalCss(localCssDraft.css);
            if (!ins.valid) {
              errText = (ins.blockingErrors && ins.blockingErrors[0]) || 'CSS 语法或安全校验未通过';
            }
          }
          lcDiag.textContent = errText;
          lcDiag.style.display = errText ? 'block' : 'none';
        }
      }

      if (lcChk) lcChk.addEventListener('change', updateLcState);
      if (ugChk) ugChk.addEventListener('change', updateLcState);
      if (lcTa) lcTa.addEventListener('input', updateLcState);
      if (lcCopy) lcCopy.addEventListener('click', function() {
        copyTextSafely(lcTa ? lcTa.value : localCssDraft.css);
      });
      if (lcPaste) lcPaste.addEventListener('click', async function() {
        if (!navigator.clipboard || typeof navigator.clipboard.readText !== 'function') {
          notifyToast('当前浏览器不支持读取剪贴板，请手动粘贴');
          return;
        }
        try {
          var clip = await navigator.clipboard.readText();
          if (lcTa && clip) { lcTa.value = String(clip); updateLcState(); }
        } catch (_) {
          notifyToast('未获得剪贴板读取权限，请手动粘贴');
        }
      });
      if (lcClear) lcClear.addEventListener('click', function() {
        if (lcTa) { lcTa.value = ''; updateLcState(); }
      });
      updateLcState();
    })();
  }

  global.openSharedRegexEditor = openSharedRegexEditor;
  if (global.AiWorkspaceStorage) {
    global.AiWorkspaceStorage.openSharedRegexEditor = openSharedRegexEditor;
  }
  if (global.AiWorkspaceRegex) {
    global.AiWorkspaceRegex.openSharedRegexEditor = openSharedRegexEditor;
  }

  function detectPartialHtmlFragmentHint(outputText) {
    var src = String(outputText == null ? '' : outputText);
    if (!src || src.indexOf('<') === -1) {
      return { isPartial: false, message: '' };
    }
    var stripped = src
      .replace(/<!--[\s\S]*?-->/g, '')
      .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, '');
    var voidMap = { area: 1, base: 1, br: 1, col: 1, embed: 1, hr: 1, img: 1, input: 1, link: 1, meta: 1, param: 1, source: 1, track: 1, wbr: 1 };
    var stack = [];
    var hasMismatch = false;
    var tagRe = /<(\/)?([a-zA-Z][a-zA-Z0-9-]*)(?:\s[^>]*)?(\/?)>/g;
    var m;
    var seenAnyTag = false;
    while ((m = tagRe.exec(stripped)) !== null) {
      var isClose = m[1] === '/';
      var tag = String(m[2] || '').toLowerCase();
      var selfClosing = m[3] === '/';
      if (!tag) continue;
      seenAnyTag = true;
      if (voidMap[tag] || (!isClose && selfClosing)) continue;
      if (!isClose) {
        stack.push(tag);
      } else {
        if (stack.length > 0 && stack[stack.length - 1] === tag) {
          stack.pop();
        } else {
          hasMismatch = true;
          break;
        }
      }
    }
    if (seenAnyTag && (hasMismatch || stack.length > 0)) {
      return {
        isPartial: true,
        message: '提示：当前替换结果包含局部起始/闭合 HTML 标签片段（多规则模块化组合中的外框、子块或收尾片段属正常现象）；若需验证完整拼接组件，可保存规则后使用列表顶部的「组合测试」。'
      };
    }
    return { isPartial: false, message: '' };
  }

  function openGlobalCssEditorModal(opts) {
    var options = opts && typeof opts === 'object' ? opts : {};
    var cleanScope = String(options.scope || '').trim();
    if (cleanScope !== 'zhiyu' && cleanScope !== 'dream') {
      notifyToast('缺少明确的业务作用域，无法打开全局 CSS 编辑器');
      return null;
    }
    var scopeLabel = cleanScope === 'dream' ? '织梦' : '知屿';
    var storage = global.AiWorkspaceStorage;
    var previewApi = global.AiWorkspaceRegexPreview;
    var maxCssLen = (storage && Number(storage.MAX_REGEX_GLOBAL_CSS_LEN)) || 32768;
    var maxCssRules = (previewApi && previewApi.PREVIEW_LIMITS && Number(previewApi.PREVIEW_LIMITS.MAX_CSS_RULES)) || 400;

    var initialRec = (storage && typeof storage.getRegexGlobalCssSync === 'function')
      ? storage.getRegexGlobalCssSync(cleanScope)
      : { scope: cleanScope, enabled: false, css: '', updatedAt: '' };

    var draftState = {
      enabled: !!(initialRec && initialRec.enabled),
      css: initialRec && typeof initialRec.css === 'string' ? initialRec.css : '',
      updatedAt: (initialRec && initialRec.updatedAt) || '',
      dirty: false,
      saving: false,
      closed: false,
      saveError: ''
    };

    var uid = ++_regexEditorInstanceSeq;
    var textareaId = 'aiw-gcss-textarea-' + cleanScope + '-' + uid;
    var bodyHtml =
      '<div class="aiw-gcss-editor-wrap" data-gcss="root">' +
        '<div class="aiw-regex-import-banner">' +
          '<strong>作用域隔离说明：</strong>当前编辑的是「<strong>' + escapeHtml(scopeLabel) + '</strong>」专属全局 CSS，与另一业务完全隔离；仅注入当前业务受控渲染的组件隔离沙箱，不会影响主界面样式，也不会随单条/批量正则 JSON 导出。' +
        '</div>' +

        '<div class="aiw-gcss-preset-box" data-gcss="preset-box">' +
          '<div class="aiw-gcss-preset-head">' +
            '<strong>CSS 预设</strong>' +
            '<span class="aiw-regex-hint">' + escapeHtml(scopeLabel) + '专属</span>' +
          '</div>' +
          '<select class="aiw-gcss-preset-select" data-gcss="preset-select" aria-label="选择 CSS 预设">' +
            '<option value="">未选择预设（直接编辑全局 CSS）</option>' +
          '</select>' +
          '<div class="aiw-gcss-preset-actions">' +
            '<button type="button" class="aiw-st-btn-secondary aiw-st-btn-sm" data-gcss="preset-new">＋ 新建</button>' +
            '<button type="button" class="aiw-st-btn-secondary aiw-st-btn-sm" data-gcss="preset-save">保存预设</button>' +
            '<button type="button" class="aiw-st-btn-secondary aiw-st-btn-sm" data-gcss="preset-save-as">另存为</button>' +
            '<button type="button" class="aiw-st-btn-secondary aiw-st-btn-sm" data-gcss="preset-rename">重命名</button>' +
            '<button type="button" class="aiw-st-btn-secondary aiw-st-btn-sm" data-gcss="preset-delete">删除</button>' +
          '</div>' +
          '<div class="aiw-gcss-preset-status" data-gcss="preset-status"></div>' +
          '<div class="aiw-gcss-lib-summary" data-gcss="lib-summary" style="margin-top:8px;font-size:11.5px;color:var(--aiw-hint);"></div>' +
          '<div class="aiw-gcss-lib-list" data-gcss="lib-list" style="margin-top:6px;display:flex;flex-direction:column;gap:4px;max-height:180px;overflow-y:auto;"></div>' +
        '</div>' +

        '<div class="aiw-gcss-head-row">' +
          '<label class="aiw-gcss-toggle-label">' +
            '<label class="aiw-switch" style="margin:0;">' +
              '<input type="checkbox" data-gcss="enabled"' + (draftState.enabled ? ' checked' : '') + '>' +
              '<span class="aiw-switch-track"></span>' +
            '</label>' +
            '<span>启用「' + escapeHtml(scopeLabel) + '」全局 CSS</span>' +
            '<span class="aiw-regex-import-tag' + (draftState.enabled ? ' is-ok' : '') + '" data-gcss="enabled-tag">' + (draftState.enabled ? '已启用' : '已停用') + '</span>' +
          '</label>' +
          '<span class="aiw-regex-hint" data-gcss="updated-at">' + (draftState.updatedAt ? ('上次保存：' + escapeHtml(draftState.updatedAt.slice(0, 19).replace('T', ' '))) : '尚未保存过样式') + '</span>' +
        '</div>' +

        '<div class="aiw-gcss-transfer-bar">' +
          '<div class="aiw-gcss-transfer-actions">' +
            '<button type="button" class="aiw-st-btn-secondary aiw-st-btn-sm" data-gcss="import-css"><i class="fa-solid fa-file-import"></i> 导入 CSS</button>' +
            '<input type="file" accept=".css,.json,text/css,application/json" data-gcss="import-input" style="display:none;">' +
            '<div class="aiw-gcss-export-wrap">' +
              '<button type="button" class="aiw-st-btn-secondary aiw-st-btn-sm" data-gcss="export-toggle" aria-haspopup="menu" aria-expanded="false"><i class="fa-solid fa-file-export"></i> 导出 CSS <i class="fa-solid fa-chevron-down" style="font-size:10px;margin-left:2px;"></i></button>' +
              '<div class="aiw-gcss-export-menu" data-gcss="export-menu" role="menu" style="display:none;">' +
                '<button type="button" class="aiw-gcss-export-item" data-gcss-exp="raw-css" role="menuitem"><strong>导出当前 CSS (.css)</strong><span>仅导出当前编辑框中的纯 CSS 代码</span></button>' +
                '<button type="button" class="aiw-gcss-export-item" data-gcss-exp="single-json" role="menuitem"><strong>导出当前样式 (.json)</strong><span>含名称、备注与 CSS，不含基础全局 CSS</span></button>' +
                '<button type="button" class="aiw-gcss-export-item" data-gcss-exp="enabled-json" role="menuitem"><strong>导出全部已启用样式 (.json)</strong><span>仅导出当前已启用的全局 CSS 与样式条目</span></button>' +
                '<button type="button" class="aiw-gcss-export-item" data-gcss-exp="library-json" role="menuitem"><strong>导出完整 CSS 样式库 (.json)</strong><span>含基础全局 CSS 及全部启用/停用样式</span></button>' +
              '</div>' +
            '</div>' +
          '</div>' +
          '<span class="aiw-regex-hint">独立 CSS 备份协议，不混入正则规则导出</span>' +
        '</div>' +

        '<div class="aiw-gcss-ta-toolbar">' +
          '<label class="aiw-regex-label" style="margin-bottom:0;" for="' + textareaId + '">CSS 样式代码（支持普通类名、后代、状态伪类、CSS 变量、@media / @keyframes）</label>' +
          '<div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">' +
            '<span class="aiw-regex-hint" data-gcss="counter">0 / ' + maxCssLen + '</span>' +
            '<button type="button" class="aiw-st-btn-secondary aiw-st-btn-sm" data-gcss="copy" style="padding:3px 8px;font-size:11px;"><i class="fa-regular fa-copy"></i> 复制当前 CSS</button>' +
            '<button type="button" class="aiw-st-btn-secondary aiw-st-btn-sm" data-gcss="paste" style="padding:3px 8px;font-size:11px;"><i class="fa-regular fa-paste"></i> 从剪贴板粘贴</button>' +
            '<button type="button" class="aiw-st-btn-secondary aiw-st-btn-sm" data-gcss="clear" style="padding:3px 8px;font-size:11px;">清空</button>' +
          '</div>' +
        '</div>' +

        '<textarea id="' + textareaId + '" data-gcss="textarea" class="aiw-field-textarea aiw-mono-ta aiw-gcss-textarea" rows="12" spellcheck="false" placeholder="例如：\n.phone-shell {\n  border-radius: 16px;\n  border: 1px solid rgba(255,255,255,0.14);\n  padding: 12px;\n}">' + escapeHtml(draftState.css) + '</textarea>' +

        '<div data-gcss="save-error" class="aiw-regex-import-banner is-danger" style="display:none;"></div>' +

        '<div class="aiw-gcss-diag-panel" data-gcss="diag-panel"></div>' +

        '<details class="aiw-gcss-ref-box" data-gcss="ref-box">' +
          '<summary class="aiw-gcss-ref-summary">CSS 类名与样式参考</summary>' +
          '<div class="aiw-gcss-ref-body">' +
            '<div class="aiw-gcss-ref-tabs" data-gcss="ref-tabs">' +
              '<button type="button" class="aiw-gcss-ref-tab is-active" data-ref-tab="components">组件类名</button>' +
              '<button type="button" class="aiw-gcss-ref-tab" data-ref-tab="custom">自定义类名</button>' +
              '<button type="button" class="aiw-gcss-ref-tab" data-ref-tab="variables">CSS 变量</button>' +
              '<button type="button" class="aiw-gcss-ref-tab" data-ref-tab="selectors">选择器</button>' +
              '<button type="button" class="aiw-gcss-ref-tab" data-ref-tab="properties">CSS 属性与示例</button>' +
              '<button type="button" class="aiw-gcss-ref-tab" data-ref-tab="security">安全限制</button>' +
            '</div>' +
            '<input type="search" class="aiw-gcss-ref-search" data-gcss="ref-search" placeholder="搜索类名、变量、属性、来源正则或用途...">' +
            '<div class="aiw-gcss-ref-list" data-gcss="ref-list"></div>' +
          '</div>' +
        '</details>' +
      '</div>';

    var footerHtml =
      '<button type="button" class="aiw-st-btn-secondary aiw-st-btn-sm" data-gcss="cancel">取消</button>' +
      '<button type="button" class="aiw-st-btn-primary aiw-st-btn-sm" data-gcss="save">保存全局 CSS</button>';

    var modal = openRegexSharedModal({
      title: '全局 CSS · ' + scopeLabel,
      bodyHtml: bodyHtml,
      footerHtml: footerHtml,
      extraModalClass: 'aiw-regex-global-css-modal',
      onClose: function() {
        draftState.closed = true;
      }
    });
    if (!modal) return null;

    var q = function(role) {
      return modal.querySelector('[data-gcss="' + role + '"]');
    };

    var enabledChk = q('enabled');
    var enabledTag = q('enabled-tag');
    var updatedAtEl = q('updated-at');
    var taEl = q('textarea');
    var counterEl = q('counter');
    var diagPanel = q('diag-panel');
    var saveErrEl = q('save-error');
    var saveBtn = q('save');
    var cancelBtn = q('cancel');
    var copyBtn = q('copy');
    var pasteBtn = q('paste');
    var clearBtn = q('clear');

    function inspectDraft() {
      var raw = taEl ? String(taEl.value || '') : draftState.css;
      draftState.css = raw;
      draftState.enabled = enabledChk ? !!enabledChk.checked : draftState.enabled;

      if (previewApi && typeof previewApi.inspectGlobalCss === 'function') {
        return previewApi.inspectGlobalCss(raw);
      }
      var len = raw.length;
      return {
        valid: len <= maxCssLen,
        overLimit: len > maxCssLen,
        empty: !raw.trim(),
        rawLength: len,
        sanitizedLength: raw.trim().length,
        ruleCount: 0,
        sanitizedCss: raw.trim(),
        blockingErrors: len > maxCssLen ? ['全局 CSS 超过最大长度上限 ' + maxCssLen + ' 字符'] : [],
        securityWarnings: [],
        unsupportedFeatures: [],
        warnings: []
      };
    }

    function renderDiagnostics() {
      var ins = inspectDraft();
      if (enabledTag) {
        enabledTag.textContent = draftState.enabled ? '已启用' : '已停用';
        enabledTag.className = 'aiw-regex-import-tag' + (draftState.enabled ? ' is-ok' : '');
      }
      if (counterEl) {
        counterEl.textContent = ins.rawLength + ' / ' + maxCssLen;
        counterEl.style.color = ins.overLimit ? '#dc2626' : 'var(--aiw-hint)';
      }

      if (saveErrEl) {
        if (draftState.saveError) {
          saveErrEl.style.display = 'block';
          saveErrEl.textContent = draftState.saveError;
        } else {
          saveErrEl.style.display = 'none';
          saveErrEl.textContent = '';
        }
      }

      if (!diagPanel) return ins;

      var statusCls = 'is-ok';
      var statusText = '语法校验通过（可保存）';
      if (ins.blockingErrors.length > 0 || ins.overLimit) {
        statusCls = 'is-err';
        statusText = '存在语法错误或超出上限（将阻止保存并完整保留原输入）';
      } else if (draftState.enabled && ins.empty) {
        statusCls = 'is-warn';
        statusText = '当前样式为空：启用状态需先填写有效 CSS（停用状态下可保存为空）';
      } else if (ins.empty) {
        statusCls = 'is-neutral';
        statusText = '当前尚未输入样式内容';
      } else if (ins.securityWarnings.length > 0 || ins.unsupportedFeatures.length > 0) {
        statusCls = 'is-warn';
        statusText = '存在安全拦截或不受支持语法（可保存，渲染时将自动过滤或降级）';
      }

      var groupsHtml = '';
      if (ins.blockingErrors.length > 0) {
        groupsHtml +=
          '<div class="aiw-gcss-diag-group is-err">' +
            '<div class="aiw-gcss-diag-title">阻止保存的错误 (' + ins.blockingErrors.length + ')</div>' +
            '<ul>' + ins.blockingErrors.map(function(e) { return '<li>' + escapeHtml(e) + '</li>'; }).join('') + '</ul>' +
          '</div>';
      }
      if (ins.securityWarnings.length > 0) {
        groupsHtml +=
          '<div class="aiw-gcss-diag-group is-warn">' +
            '<div class="aiw-gcss-diag-title">安全限制与拦截 (' + ins.securityWarnings.length + ')</div>' +
            '<ul>' + ins.securityWarnings.map(function(w) { return '<li>' + escapeHtml(w) + '</li>'; }).join('') + '</ul>' +
          '</div>';
      }
      if (ins.unsupportedFeatures.length > 0) {
        groupsHtml +=
          '<div class="aiw-gcss-diag-group is-info">' +
            '<div class="aiw-gcss-diag-title">不支持或已降级语法 (' + ins.unsupportedFeatures.length + ')</div>' +
            '<ul>' + ins.unsupportedFeatures.map(function(u) { return '<li>' + escapeHtml(u) + '</li>'; }).join('') + '</ul>' +
          '</div>';
      }
      if (!groupsHtml && !ins.empty) {
        groupsHtml =
          '<div class="aiw-gcss-diag-group is-ok">' +
            '<div class="aiw-gcss-diag-title">可用样式摘要</div>' +
            '<div style="font-size:12px;">全部样式声明均已通过安全净化校验：共 ' + ins.ruleCount + ' 条规则（净化后 ' + ins.sanitizedLength + ' 字符），将与单组件局部样式共享 ' + maxCssLen + ' 字符 / ' + maxCssRules + ' 条规则联合上限。</div>' +
          '</div>';
      }

      diagPanel.innerHTML =
        '<div class="aiw-gcss-diag-head">' +
          '<span class="aiw-regex-import-tag ' + statusCls + '">' + escapeHtml(statusText) + '</span>' +
          '<span class="aiw-regex-hint">生效规则：' + ins.ruleCount + ' / ' + maxCssRules + ' 条 · 净化后 ' + ins.sanitizedLength + ' 字符</span>' +
        '</div>' +
        groupsHtml;

      return ins;
    }

    if (taEl) {
      taEl.addEventListener('input', function() {
        draftState.dirty = true;
        draftState.saveError = '';
        renderDiagnostics();
      });
    }
    if (enabledChk) {
      enabledChk.onchange = function() {
        draftState.dirty = true;
        draftState.saveError = '';
        renderDiagnostics();
      };
    }

    if (copyBtn) {
      copyBtn.onclick = function() {
        var text = taEl ? taEl.value : draftState.css;
        copyTextSafely(text);
      };
    }

    if (pasteBtn) {
      pasteBtn.onclick = async function() {
        if (!navigator.clipboard || typeof navigator.clipboard.readText !== 'function') {
          notifyToast('当前浏览器不支持读取剪贴板，请在文本框中手动粘贴');
          if (taEl) taEl.focus();
          return;
        }
        try {
          var clip = await navigator.clipboard.readText();
          if (draftState.closed || !taEl) return;
          if (!clip) {
            notifyToast('剪贴板中暂无文本内容');
            return;
          }
          taEl.value = String(clip);
          draftState.dirty = true;
          draftState.saveError = '';
          renderDiagnostics();
          notifyToast('已从剪贴板粘贴 CSS');
        } catch (_) {
          notifyToast('未获得剪贴板读取权限，请在文本框中手动粘贴');
        }
      };
    }

    if (clearBtn) {
      clearBtn.onclick = function() {
        if (taEl) {
          taEl.value = '';
          draftState.css = '';
          draftState.dirty = true;
          draftState.saveError = '';
          renderDiagnostics();
        }
      };
    }

    // ===== 10.4-A: CSS 预设管理与参考手册逻辑 =====
    var presetApi = global.AiWorkspaceRegexCssPresets;
    var presetSelectEl = q('preset-select');
    var presetStatusEl = q('preset-status');
    var presetNewBtn = q('preset-new');
    var presetSaveBtn = q('preset-save');
    var presetSaveAsBtn = q('preset-save-as');
    var presetRenameBtn = q('preset-rename');
    var presetDeleteBtn = q('preset-delete');
    var refBoxEl = q('ref-box');
    var refTabsEl = q('ref-tabs');
    var refSearchEl = q('ref-search');
    var refListEl = q('ref-list');

    var presetState = {
      list: [],
      selectedId: '',
      activeGlobalCss: draftState.css,
      activeRefTab: 'components',
      rulesForRef: []
    };

    function getSelectedPreset() {
      for (var pi = 0; pi < presetState.list.length; pi++) {
        if (presetState.list[pi].id === presetState.selectedId) return presetState.list[pi];
      }
      return null;
    }

    function updatePresetStatusUI() {
      if (!presetStatusEl || !presetApi) return;
      var curPreset = getSelectedPreset();
      var st = presetApi.computeDraftStatus({
        draftCss: taEl ? taEl.value : draftState.css,
        selectedPreset: curPreset,
        activeGlobalCss: presetState.activeGlobalCss
      });
      var msgs = [];
      if (curPreset && st.dirtyVsPreset) msgs.push('当前预设草稿有未保存修改');
      if (st.differsFromActiveGlobal) msgs.push('编辑器内容尚未应用为生效全局 CSS');
      presetStatusEl.textContent = msgs.join(' · ');
      presetStatusEl.style.display = msgs.length ? 'block' : 'none';
      if (presetSaveBtn) presetSaveBtn.disabled = !curPreset;
      if (presetRenameBtn) presetRenameBtn.disabled = !curPreset;
      if (presetDeleteBtn) presetDeleteBtn.disabled = !curPreset;
    }

    function renderStyleLibraryList() {
      var libListEl = q('lib-list');
      var libSummaryEl = q('lib-summary');
      if (!libListEl || !presetApi) return;
      var list = presetState.list || [];
      if (list.length === 0) {
        libListEl.innerHTML = '';
        if (libSummaryEl) libSummaryEl.textContent = '样式库暂无条目（可点击「＋ 新建」或「另存为」创建可共存样式）';
        return;
      }
      var libInfo = typeof presetApi.buildLibraryCssFromEntries === 'function'
        ? presetApi.buildLibraryCssFromEntries(list)
        : { enabledCount: 0, totalChars: 0, maxChars: maxCssLen, overBudget: false, conflicts: [] };
      if (libSummaryEl) {
        var summaryText = '样式库已启用 ' + libInfo.enabledCount + ' / ' + list.length + ' 个 · 合计 ' + libInfo.totalChars + ' / ' + maxCssLen + ' 字符';
        if (libInfo.overBudget) summaryText += '（⚠ 超出联合预算，未自动截断）';
        else if (libInfo.conflicts && libInfo.conflicts.length > 0) summaryText += '（检测到 ' + libInfo.conflicts.length + ' 处同名选择器覆盖，按排序靠后者生效）';
        libSummaryEl.textContent = summaryText;
        libSummaryEl.style.color = libInfo.overBudget ? 'var(--aiw-danger, #dc2626)' : 'var(--aiw-hint)';
      }
      libListEl.innerHTML = list.map(function(p, idx) {
        var checkedAttr = p.enabled ? ' checked' : '';
        var isEditing = p.id === presetState.selectedId;
        return '<div class="aiw-gcss-lib-row" data-lib-id="' + escapeHtml(p.id) + '" style="display:flex;align-items:center;gap:6px;padding:4px 8px;border-radius:8px;border:1px solid ' + (isEditing ? 'var(--aiw-pink-deep, #db2777)' : 'var(--aiw-border)') + ';font-size:12px;">' +
          '<input type="checkbox" data-lib-toggle="' + escapeHtml(p.id) + '"' + checkedAttr + ' aria-label="启用样式 ' + escapeHtml(p.name) + '">' +
          '<span data-lib-pick="' + escapeHtml(p.id) + '" style="flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;cursor:pointer;">' + escapeHtml(p.name) + '</span>' +
          '<span style="color:var(--aiw-hint);font-size:11px;">' + (p.css ? p.css.length : 0) + '字</span>' +
          '<button type="button" class="aiw-st-btn-secondary aiw-st-btn-sm" data-lib-up="' + escapeHtml(p.id) + '"' + (idx === 0 ? ' disabled' : '') + ' style="padding:1px 5px;font-size:10px;" title="上移">↑</button>' +
          '<button type="button" class="aiw-st-btn-secondary aiw-st-btn-sm" data-lib-down="' + escapeHtml(p.id) + '"' + (idx === list.length - 1 ? ' disabled' : '') + ' style="padding:1px 5px;font-size:10px;" title="下移">↓</button>' +
          '<button type="button" class="aiw-st-btn-secondary aiw-st-btn-sm" data-lib-dup="' + escapeHtml(p.id) + '" style="padding:1px 5px;font-size:10px;" title="复制">复制</button>' +
        '</div>';
      }).join('');

      Array.prototype.forEach.call(libListEl.querySelectorAll('[data-lib-toggle]'), function(chk) {
        chk.onchange = async function() {
          var id = chk.getAttribute('data-lib-toggle');
          if (typeof presetApi.setPresetEnabled === 'function') {
            await presetApi.setPresetEnabled(cleanScope, id, !!chk.checked);
            await refreshPresetsFromStorage(presetState.selectedId);
          }
        };
      });
      Array.prototype.forEach.call(libListEl.querySelectorAll('[data-lib-pick]'), function(el) {
        el.onclick = function() {
          var id = el.getAttribute('data-lib-pick');
          if (presetSelectEl && id !== presetState.selectedId) {
            presetSelectEl.value = id;
            presetSelectEl.onchange();
          }
        };
      });
      Array.prototype.forEach.call(libListEl.querySelectorAll('[data-lib-up]'), function(btn) {
        btn.onclick = async function() {
          var id = btn.getAttribute('data-lib-up');
          if (typeof presetApi.reorderPreset === 'function') {
            await presetApi.reorderPreset(cleanScope, id, 'up');
            await refreshPresetsFromStorage(presetState.selectedId);
          }
        };
      });
      Array.prototype.forEach.call(libListEl.querySelectorAll('[data-lib-down]'), function(btn) {
        btn.onclick = async function() {
          var id = btn.getAttribute('data-lib-down');
          if (typeof presetApi.reorderPreset === 'function') {
            await presetApi.reorderPreset(cleanScope, id, 'down');
            await refreshPresetsFromStorage(presetState.selectedId);
          }
        };
      });
      Array.prototype.forEach.call(libListEl.querySelectorAll('[data-lib-dup]'), function(btn) {
        btn.onclick = async function() {
          var id = btn.getAttribute('data-lib-dup');
          if (typeof presetApi.duplicatePreset === 'function') {
            var dup = await presetApi.duplicatePreset(cleanScope, id);
            await refreshPresetsFromStorage(dup ? dup.id : presetState.selectedId);
            if (dup) notifyToast('已复制样式「' + dup.name + '」（默认未启用）');
          }
        };
      });
    }

    function renderPresetSelect() {
      if (!presetSelectEl) return;
      var html = '<option value="">' + (presetState.list.length ? '未选择样式（直接编辑基础全局 CSS）' : '暂无样式库条目（直接编辑基础全局 CSS）') + '</option>';
      for (var pi = 0; pi < presetState.list.length; pi++) {
        var p = presetState.list[pi];
        html += '<option value="' + escapeHtml(p.id) + '"' + (p.id === presetState.selectedId ? ' selected' : '') + '>' + escapeHtml(p.name) + (p.enabled ? ' [已启用]' : '') + '</option>';
      }
      presetSelectEl.innerHTML = html;
      updatePresetStatusUI();
      renderStyleLibraryList();
    }

    async function refreshPresetsFromStorage(preferId) {
      if (!presetApi) return;
      try {
        presetState.list = await presetApi.listPresets(cleanScope);
        var activeId = preferId !== undefined ? preferId : await presetApi.getActivePresetId(cleanScope);
        var exists = presetState.list.some(function(p) { return p.id === activeId; });
        presetState.selectedId = exists ? activeId : '';
        renderPresetSelect();
      } catch (_) {}
    }

    function confirmDiscardIfDirty(actionLabel) {
      if (!presetApi) return true;
      var st = presetApi.computeDraftStatus({
        draftCss: taEl ? taEl.value : draftState.css,
        selectedPreset: getSelectedPreset(),
        activeGlobalCss: presetState.activeGlobalCss
      });
      if (!st.dirtyVsPreset) return true;
      return global.confirm ? global.confirm('当前有未保存的 CSS 预设修改，确定继续「' + actionLabel + '」并放弃当前草稿吗？') : true;
    }

    if (taEl) {
      taEl.addEventListener('input', updatePresetStatusUI);
    }

    if (presetSelectEl) {
      presetSelectEl.onchange = async function() {
        var nextId = String(presetSelectEl.value || '').trim();
        if (nextId === presetState.selectedId) return;
        if (!confirmDiscardIfDirty('切换预设')) {
          presetSelectEl.value = presetState.selectedId;
          return;
        }
        presetState.selectedId = nextId;
        if (presetApi) await presetApi.setActivePresetId(cleanScope, nextId);
        var chosen = getSelectedPreset();
        if (chosen && taEl) {
          taEl.value = chosen.css;
          draftState.css = chosen.css;
          draftState.dirty = true;
          renderDiagnostics();
          notifyToast('已将预设「' + chosen.name + '」载入编辑器草稿（点击底部「保存全局 CSS」后生效）');
        }
        updatePresetStatusUI();
      };
    }

    if (presetNewBtn && presetApi) {
      presetNewBtn.onclick = async function() {
        if (!confirmDiscardIfDirty('新建预设')) return;
        var name = global.prompt ? global.prompt('请输入新 CSS 预设名称：', '') : '';
        if (!name || !name.trim()) return;
        var copyCurrent = global.confirm ? global.confirm('是否基于当前编辑器中的 CSS 创建？（确定=复制当前 CSS，取消=创建空白预设）') : false;
        try {
          var created = await presetApi.createPreset(cleanScope, {
            name: name.trim(),
            css: copyCurrent ? (taEl ? taEl.value : draftState.css) : ''
          });
          if (taEl && !copyCurrent) {
            taEl.value = '';
            draftState.css = '';
            renderDiagnostics();
          }
          await refreshPresetsFromStorage(created.id);
          notifyToast('已新建 CSS 预设「' + created.name + '」');
        } catch (err) {
          notifyToast((err && err.message) || '新建预设失败');
        }
      };
    }

    if (presetSaveBtn && presetApi) {
      presetSaveBtn.onclick = async function() {
        var cur = getSelectedPreset();
        if (!cur) {
          notifyToast('尚未选择预设，请先点击「＋ 新建」或「另存为」');
          return;
        }
        try {
          var updated = await presetApi.savePreset(cleanScope, cur.id, {
            css: taEl ? taEl.value : draftState.css
          });
          await refreshPresetsFromStorage(updated.id);
          notifyToast('已保存至预设「' + updated.name + '」（未直接更改正式生效样式）');
        } catch (err) {
          notifyToast((err && err.message) || '保存预设失败');
        }
      };
    }

    if (presetSaveAsBtn && presetApi) {
      presetSaveAsBtn.onclick = async function() {
        var cur = getSelectedPreset();
        var defaultName = cur ? (cur.name + ' 副本') : '';
        var name = global.prompt ? global.prompt('另存为新 CSS 预设名称：', defaultName) : '';
        if (!name || !name.trim()) return;
        try {
          var created = await presetApi.createPreset(cleanScope, {
            name: name.trim(),
            css: taEl ? taEl.value : draftState.css
          });
          await refreshPresetsFromStorage(created.id);
          notifyToast('已另存为预设「' + created.name + '」');
        } catch (err) {
          notifyToast((err && err.message) || '另存为失败');
        }
      };
    }

    if (presetRenameBtn && presetApi) {
      presetRenameBtn.onclick = async function() {
        var cur = getSelectedPreset();
        if (!cur) return;
        var name = global.prompt ? global.prompt('重命名 CSS 预设：', cur.name) : '';
        if (!name || !name.trim() || name.trim() === cur.name) return;
        try {
          var renamed = await presetApi.renamePreset(cleanScope, cur.id, name.trim());
          await refreshPresetsFromStorage(renamed.id);
          notifyToast('已重命名为「' + renamed.name + '」');
        } catch (err) {
          notifyToast((err && err.message) || '重命名失败');
        }
      };
    }

    if (presetDeleteBtn && presetApi) {
      presetDeleteBtn.onclick = async function() {
        var cur = getSelectedPreset();
        if (!cur) return;
        var ok = global.confirm ? global.confirm('确定删除 CSS 预设「' + cur.name + '」吗？此操作不会清空当前已生效的全局 CSS。') : false;
        if (!ok) return;
        try {
          await presetApi.deletePreset(cleanScope, cur.id);
          await refreshPresetsFromStorage('');
          notifyToast('已删除预设「' + cur.name + '」，已生效全局 CSS 不受影响');
        } catch (err) {
          notifyToast((err && err.message) || '删除预设失败');
        }
      };
    }

    function renderReferenceList() {
      if (!refListEl || !presetApi) return;
      var entries = presetApi.getReferenceEntries(presetState.activeRefTab, cleanScope, presetState.rulesForRef);
      var qStr = refSearchEl ? refSearchEl.value : '';
      var filtered = presetApi.searchReferenceEntries(entries, qStr);
      if (filtered.length === 0) {
        refListEl.innerHTML = '<div class="aiw-regex-hint" style="padding:12px 4px;text-align:center;">未找到匹配的参考条目</div>';
        return;
      }
      refListEl.innerHTML = filtered.map(function(item, idx) {
        var copyVal = item.copyValue !== undefined ? item.copyValue : item.key;
        var snippet = item.example || copyVal;
        return '<div class="aiw-gcss-ref-item">' +
          '<div class="aiw-gcss-ref-item-main">' +
            '<div class="aiw-gcss-ref-key">' + escapeHtml(item.key) + (item.isDynamic ? ' <span class="aiw-regex-import-tag">动态</span>' : '') + '</div>' +
            '<div class="aiw-gcss-ref-desc">' + escapeHtml(item.desc || item.label || '') + '</div>' +
          '</div>' +
          '<div class="aiw-gcss-ref-item-ops">' +
            (copyVal ? '<button type="button" class="aiw-st-btn-secondary aiw-st-btn-sm" data-ref-copy="' + escapeHtml(copyVal) + '">复制</button>' : '') +
            (snippet && !item.isDynamic && presetState.activeRefTab !== 'security' ? '<button type="button" class="aiw-st-btn-secondary aiw-st-btn-sm" data-ref-insert="' + idx + '">插入</button>' : '') +
          '</div>' +
        '</div>';
      }).join('');

      var copyBtns = refListEl.querySelectorAll('[data-ref-copy]');
      for (var ci = 0; ci < copyBtns.length; ci++) {
        copyBtns[ci].onclick = function(ev) {
          copyTextSafely(ev.currentTarget.getAttribute('data-ref-copy') || '');
        };
      }
      var insertBtns = refListEl.querySelectorAll('[data-ref-insert]');
      for (var ii = 0; ii < insertBtns.length; ii++) {
        insertBtns[ii].onclick = function(ev) {
          var item = filtered[Number(ev.currentTarget.getAttribute('data-ref-insert'))];
          if (item && taEl && presetApi) {
            var txt = item.example || item.copyValue || item.key;
            presetApi.insertTextAtCursor(taEl, txt + '\n');
            draftState.css = taEl.value;
            draftState.dirty = true;
            renderDiagnostics();
            updatePresetStatusUI();
            taEl.focus();
          }
        };
      }
    }

    if (refTabsEl) {
      refTabsEl.onclick = function(ev) {
        var btn = ev.target.closest('[data-ref-tab]');
        if (!btn) return;
        presetState.activeRefTab = btn.getAttribute('data-ref-tab') || 'components';
        var allBtns = refTabsEl.querySelectorAll('[data-ref-tab]');
        for (var bi = 0; bi < allBtns.length; bi++) {
          allBtns[bi].classList.toggle('is-active', allBtns[bi] === btn);
        }
        renderReferenceList();
      };
    }
    if (refSearchEl) {
      refSearchEl.addEventListener('input', renderReferenceList);
    }
    if (refBoxEl) {
      refBoxEl.addEventListener('toggle', function() {
        if (refBoxEl.open && storage && typeof storage.listRegexRules === 'function' && presetState.rulesForRef.length === 0) {
          storage.listRegexRules(cleanScope).then(function(list) {
            if (draftState.closed) return;
            presetState.rulesForRef = Array.isArray(list) ? list : [];
            renderReferenceList();
          }).catch(function() {});
        } else if (refBoxEl.open) {
          renderReferenceList();
        }
      });
    }

    // ===== 12-F8: 全局 CSS 与 CSS 样式库导入/导出 =====
    var gcssImportBtn = q('import-css');
    var gcssImportInput = q('import-input');
    var gcssExportToggle = q('export-toggle');
    var gcssExportMenu = q('export-menu');

    function closeGcssExportMenu() {
      if (gcssExportMenu) gcssExportMenu.style.display = 'none';
      if (gcssExportToggle) gcssExportToggle.setAttribute('aria-expanded', 'false');
    }

    if (gcssExportToggle && gcssExportMenu) {
      gcssExportToggle.onclick = function(ev) {
        ev.stopPropagation();
        var isOpen = gcssExportMenu.style.display !== 'none';
        if (isOpen) {
          closeGcssExportMenu();
        } else {
          var curPreset = getSelectedPreset();
          var singleItem = gcssExportMenu.querySelector('[data-gcss-exp="single-json"]');
          if (singleItem) {
            singleItem.disabled = !curPreset;
            singleItem.style.opacity = curPreset ? '1' : '0.5';
          }
          gcssExportMenu.style.display = 'flex';
          gcssExportToggle.setAttribute('aria-expanded', 'true');
        }
      };
      modal.addEventListener('click', function(ev) {
        if (gcssExportMenu.style.display === 'none') return;
        if (!gcssExportMenu.contains(ev.target) && ev.target !== gcssExportToggle && !gcssExportToggle.contains(ev.target)) {
          closeGcssExportMenu();
        }
      });
      gcssExportMenu.addEventListener('click', async function(ev) {
        var btn = ev.target && ev.target.closest ? ev.target.closest('[data-gcss-exp]') : null;
        if (!btn || btn.disabled) return;
        var mode = btn.getAttribute('data-gcss-exp');
        closeGcssExportMenu();
        var transferApi = global.AiWorkspaceRegexTransfer;
        if (!transferApi) {
          notifyToast('导出模块尚未加载');
          return;
        }
        try {
          var freshBase = (storage && typeof storage.getRegexGlobalCss === 'function')
            ? await storage.getRegexGlobalCss(cleanScope)
            : { enabled: draftState.enabled, css: draftState.css };
          var freshStyles = (presetApi && typeof presetApi.listPresets === 'function')
            ? await presetApi.listPresets(cleanScope)
            : presetState.list;
          if (mode === 'raw-css') {
            var curPresetRaw = getSelectedPreset();
            var rawCss = taEl ? String(taEl.value || '') : String(draftState.css || '');
            var resRaw = transferApi.exportCurrentCssFile(cleanScope, rawCss, curPresetRaw ? curPresetRaw.name : '');
            notifyToast('已触发下载 CSS 文件：' + resRaw.filename);
          } else if (mode === 'single-json') {
            var chosen = getSelectedPreset();
            if (!chosen) {
              notifyToast('请先在上方样式库或下拉菜单中选择一个样式再导出');
              return;
            }
            var mergedSingle = Object.assign({}, chosen, {
              css: (taEl && draftState.dirty) ? String(taEl.value || '') : String(chosen.css || '')
            });
            var resSingle = transferApi.exportSingleCssStyle(cleanScope, mergedSingle);
            notifyToast('已触发下载当前样式：' + resSingle.filename);
          } else if (mode === 'enabled-json') {
            var resEn = transferApi.exportEnabledCssStyles(cleanScope, freshBase, freshStyles);
            notifyToast('已触发下载已启用样式集合（' + resEn.styleCount + ' 个样式）：' + resEn.filename);
          } else if (mode === 'library-json') {
            var resLib = transferApi.exportFullCssLibrary(cleanScope, freshBase, freshStyles);
            notifyToast('已触发下载完整 CSS 样式库（' + resLib.styleCount + ' 个样式）：' + resLib.filename);
          }
        } catch (err) {
          notifyToast((err && err.message) || '导出 CSS 失败');
        }
      });
    }

    if (gcssImportBtn && gcssImportInput) {
      gcssImportBtn.onclick = function() {
        var transferApi = global.AiWorkspaceRegexTransfer;
        if (!transferApi || typeof transferApi.parseCssImportFile !== 'function') {
          notifyToast('CSS 导入模块尚未加载');
          return;
        }
        gcssImportInput.value = '';
        gcssImportInput.click();
      };
      gcssImportInput.onchange = async function() {
        var file = gcssImportInput.files && gcssImportInput.files[0];
        gcssImportInput.value = '';
        if (!file) return;
        var transferApi = global.AiWorkspaceRegexTransfer;
        if (!transferApi || typeof transferApi.parseCssImportFile !== 'function') {
          notifyToast('CSS 导入模块尚未加载');
          return;
        }
        try {
          var parsed = await transferApi.parseCssImportFile(file);
          if (draftState.closed) return;
          var freshBase = (storage && typeof storage.getRegexGlobalCss === 'function')
            ? await storage.getRegexGlobalCss(cleanScope)
            : { enabled: draftState.enabled, css: draftState.css };
          var freshStyles = (presetApi && typeof presetApi.listPresets === 'function')
            ? await presetApi.listPresets(cleanScope)
            : presetState.list;
          var analysis = transferApi.analyzeCssImport(cleanScope, parsed, freshBase, freshStyles);
          openCssImportConfirmModal({
            scope: cleanScope,
            analysis: analysis,
            isParentClosed: function() { return draftState.closed; },
            onCommitted: async function(report) {
              if (draftState.closed) return;
              if (report && report.baseCssUpdated && storage && typeof storage.getRegexGlobalCss === 'function') {
                var updatedBase = await storage.getRegexGlobalCss(cleanScope);
                if (updatedBase && !draftState.closed) {
                  draftState.enabled = !!updatedBase.enabled;
                  draftState.css = typeof updatedBase.css === 'string' ? updatedBase.css : '';
                  draftState.updatedAt = updatedBase.updatedAt || '';
                  draftState.dirty = false;
                  presetState.activeGlobalCss = draftState.css;
                  if (enabledChk) enabledChk.checked = draftState.enabled;
                  if (taEl) taEl.value = draftState.css;
                  if (updatedAtEl) {
                    updatedAtEl.textContent = draftState.updatedAt
                      ? ('上次保存：' + draftState.updatedAt.slice(0, 19).replace('T', ' '))
                      : '尚未保存过样式';
                  }
                  if (typeof options.onSaved === 'function') {
                    try { await options.onSaved(updatedBase); } catch (_) {}
                  }
                }
              }
              await refreshPresetsFromStorage(report && report.lastAffectedId ? report.lastAffectedId : presetState.selectedId);
              renderDiagnostics();
            }
          });
        } catch (err) {
          notifyToast((err && err.message) || '解析 CSS 导入文件失败');
        }
      };
    }

    refreshPresetsFromStorage();
    renderReferenceList();

    if (cancelBtn) {
      cancelBtn.onclick = function() {
        if (draftState.saving) return;
        if (!confirmDiscardIfDirty('关闭编辑器')) return;
        closeRegexSharedModal(modal);
      };
    }

    if (saveBtn) {
      saveBtn.onclick = async function() {
        if (draftState.saving || draftState.closed) return;
        var ins = renderDiagnostics();
        if (ins.blockingErrors.length > 0 || ins.overLimit) {
          draftState.saveError = ins.blockingErrors[0] || ('全局 CSS 超出安全上限，无法保存');
          renderDiagnostics();
          notifyToast(draftState.saveError);
          if (taEl) taEl.focus();
          return;
        }
        if (draftState.enabled && ins.empty) {
          draftState.saveError = '启用全局 CSS 前请先填写有效的 CSS 样式内容';
          renderDiagnostics();
          notifyToast(draftState.saveError);
          if (taEl) taEl.focus();
          return;
        }
        if (!storage || typeof storage.saveRegexGlobalCss !== 'function') {
          draftState.saveError = '存储服务未就绪';
          renderDiagnostics();
          return;
        }

        draftState.saving = true;
        draftState.saveError = '';
        saveBtn.disabled = true;
        saveBtn.style.opacity = '0.6';
        saveBtn.textContent = '保存中...';

        try {
          var saved = await storage.saveRegexGlobalCss(cleanScope, {
            enabled: draftState.enabled,
            css: taEl ? taEl.value : draftState.css
          });
          if (draftState.closed) return;
          closeRegexSharedModal(modal);
          notifyToast(saved && saved.enabled ? ('已保存并启用「' + scopeLabel + '」全局 CSS') : ('已保存「' + scopeLabel + '」全局 CSS（当前停用）'));
          if (typeof options.onSaved === 'function') {
            try { await options.onSaved(saved); } catch (_) {}
          }
        } catch (err) {
          draftState.saving = false;
          if (draftState.closed) return;
          saveBtn.disabled = false;
          saveBtn.style.opacity = '1';
          saveBtn.textContent = '保存全局 CSS';
          draftState.saveError = (err && err.message) || '保存全局 CSS 失败';
          renderDiagnostics();
          notifyToast(draftState.saveError);
        }
      };
    }

    renderDiagnostics();

    if (storage && typeof storage.getRegexGlobalCss === 'function') {
      storage.getRegexGlobalCss(cleanScope).then(function(rec) {
        if (draftState.closed || !modal.isConnected || draftState.dirty || !rec) return;
        draftState.enabled = !!rec.enabled;
        draftState.css = typeof rec.css === 'string' ? rec.css : '';
        draftState.updatedAt = rec.updatedAt || '';
        if (enabledChk) enabledChk.checked = draftState.enabled;
        if (taEl) taEl.value = draftState.css;
        if (updatedAtEl) {
          updatedAtEl.textContent = draftState.updatedAt
            ? ('上次保存：' + draftState.updatedAt.slice(0, 19).replace('T', ' '))
            : '尚未保存过样式';
        }
        renderDiagnostics();
      }).catch(function() {});
    }

    return modal;
  }
  global.openGlobalCssEditorModal = openGlobalCssEditorModal;

  function openCssImportConfirmModal(opts) {
    var transferApi = global.AiWorkspaceRegexTransfer;
    if (!transferApi || !opts || !opts.analysis) {
      notifyToast('CSS 导入模块或预检数据无效');
      return null;
    }
    var scope = String(opts.scope || '').trim();
    if (scope !== 'zhiyu' && scope !== 'dream') {
      notifyToast('非法的 CSS 导入目标业务作用域');
      return null;
    }
    var scopeLabel = scope === 'dream' ? '织梦' : '知屿';
    var a = opts.analysis;
    var onCommitted = typeof opts.onCommitted === 'function' ? opts.onCommitted : null;
    var isParentClosed = typeof opts.isParentClosed === 'function' ? opts.isParentClosed : function() { return false; };
    var maxBudget = (transferApi.LIMITS && Number(transferApi.LIMITS.MAX_CSS_LEN)) || 32768;

    var cState = {
      preserveEnabled: false,
      importBaseCss: false,
      decisions: {},
      nameOverrides: {},
      descOverrides: {},
      committing: false,
      closed: false
    };

    for (var ii = 0; ii < a.items.length; ii++) {
      var it0 = a.items[ii];
      cState.decisions[it0.index] = { resolution: 'copy', overwriteTargetId: '' };
      if (a.fileKind === 'css') {
        cState.nameOverrides[it0.index] = it0.name;
        cState.descOverrides[it0.index] = it0.description || '';
      }
    }

    var modalEl = openRegexSharedModal({
      title: '确认导入 CSS 样式 · 目标：' + scopeLabel,
      extraModalClass: 'aiw-regex-import-modal',
      bodyHtml: '<div data-cimp-body="true"></div>',
      footerHtml:
        '<button type="button" class="aiw-st-btn-secondary aiw-st-btn-sm" data-cimp-cancel="true">取消</button>' +
        '<button type="button" class="aiw-st-btn-primary aiw-st-btn-sm" data-cimp-confirm="true">确认导入</button>',
      onClose: function() { cState.closed = true; }
    });
    if (!modalEl) return null;

    var bodyHost = modalEl.querySelector('[data-cimp-body="true"]');
    var cancelBtn = modalEl.querySelector('[data-cimp-cancel="true"]');
    var confirmBtn = modalEl.querySelector('[data-cimp-confirm="true"]');

    function formatExportTypeLabel() {
      if (a.fileKind === 'css') return '纯 CSS 样式文件 (.css)';
      if (a.exportType === 'single') return '单条 CSS 样式 (.json)';
      if (a.exportType === 'enabled_collection') return '已启用样式集合 (.json)';
      return '完整 CSS 样式库 (.json)';
    }

    function computePlanSafe() {
      try {
        var plan = transferApi.buildCssImportPlan(scope, a, {
          decisions: cState.decisions,
          preserveEnabled: cState.preserveEnabled,
          importBaseCss: cState.importBaseCss,
          nameOverrides: cState.nameOverrides,
          descOverrides: cState.descOverrides
        });
        return { ok: true, plan: plan, error: '' };
      } catch (err) {
        return { ok: false, plan: null, error: (err && err.message) || '导入配置无效' };
      }
    }

    function renderBody() {
      if (!bodyHost || cState.closed) return;
      var planCheck = computePlanSafe();
      var plan = planCheck.plan;
      var srcText = a.sourceScope === 'zhiyu'
        ? '知屿 (zhiyu)'
        : (a.sourceScope === 'dream' ? '织梦 (dream)' : (a.sourceScopeRaw ? escapeHtml(a.sourceScopeRaw) : '未标注'));
      var isCross = !!(a.sourceScope && a.sourceScope !== scope);
      var sizeText = a.byteLength >= 1024 ? ((a.byteLength / 1024).toFixed(1) + ' KB') : (a.byteLength + ' B');

      var banners =
        '<div class="aiw-regex-import-banner">' +
          '<strong>安全提示：</strong>新导入的样式默认处于<strong>停用</strong>状态，且不会自动覆盖基础全局 CSS。导入时仅保存样式数据，不会绕过隔离沙箱或污染主界面。' +
        '</div>';
      if (isCross) {
        var srcLbl = a.sourceScope === 'dream' ? '织梦' : '知屿';
        banners +=
          '<div class="aiw-regex-import-banner is-warn">' +
            '该样式文件来自「' + srcLbl + '」，将在「' + escapeHtml(scopeLabel) + '」中创建独立副本并分配新 ID，不会修改或同步至来源业务。' +
          '</div>';
      }
      if (a.totalSecurityWarnings > 0) {
        banners +=
          '<div class="aiw-regex-import-banner is-warn">' +
            '检测到 <strong>' + a.totalSecurityWarnings + '</strong> 项安全限制提示（如 @import、外链资源或受限属性），渲染时将被自动净化拦截。' +
          '</div>';
      }
      if (a.totalBlockingErrors > 0) {
        banners +=
          '<div class="aiw-regex-import-banner is-danger">' +
            '检测到 <strong>' + a.totalBlockingErrors + '</strong> 项阻断性语法/超限错误，相关条目将被阻止写入且未静默截断。' +
          '</div>';
      }
      if (plan && plan.wouldExceedBudget) {
        banners +=
          '<div class="aiw-regex-import-banner is-warn">' +
            '<strong>联合预算提醒：</strong>按当前启用配置，合计启用 CSS 预计达到 ' + plan.projectedEnabledChars + ' / ' + maxBudget + ' 字符，超出单容器安全预算。建议保持默认停用，导入后再按需启用。' +
          '</div>';
      }

      var baseSection = '';
      if (a.hasBaseCss && a.baseCss) {
        var b = a.baseCss;
        var bDiag = [];
        if (b.blockingErrors && b.blockingErrors.length) bDiag.push('阻断错误：' + b.blockingErrors.join('；'));
        if (b.securityWarnings && b.securityWarnings.length) bDiag.push('安全提示：' + b.securityWarnings.join('；'));
        baseSection =
          '<div class="aiw-regex-import-card' + (b.valid ? '' : ' is-invalid') + '">' +
            '<div class="aiw-regex-import-card-head">' +
              '<div class="aiw-regex-import-name">基础全局 CSS（' + b.rawLength + ' 字符 / ' + b.ruleCount + ' 条规则）</div>' +
              '<div class="aiw-regex-import-tags"><span class="aiw-regex-import-tag ' + (b.valid ? 'is-ok' : 'is-err') + '">' + (b.valid ? '校验通过' : '存在错误') + '</span></div>' +
            '</div>' +
            '<label class="aiw-regex-import-chk" style="margin-top:4px;">' +
              '<input type="checkbox" data-cimp-base="true"' + (cState.importBaseCss ? ' checked' : '') + ((!b.valid || cState.committing) ? ' disabled' : '') + '>' +
              '<span>显式覆盖当前「' + escapeHtml(scopeLabel) + '」基础全局 CSS（默认不覆盖）</span>' +
            '</label>' +
            (bDiag.length ? '<div class="aiw-regex-import-note" style="color:#b45309;">' + escapeHtml(bDiag.join(' | ')) + '</div>' : '') +
          '</div>';
      }

      var conflictBar = '';
      if (a.conflictCount > 0) {
        conflictBar =
          '<div class="aiw-regex-import-toolbar">' +
            '<span style="font-size:12px;color:#b45309;font-weight:600;">检测到 ' + a.conflictCount + ' 个样式存在同名冲突</span>' +
            '<div style="display:flex;gap:6px;flex-wrap:wrap;">' +
              '<button type="button" class="aiw-st-btn-secondary aiw-st-btn-sm" data-cimp-batch="copy">全部保留双方</button>' +
              '<button type="button" class="aiw-st-btn-secondary aiw-st-btn-sm" data-cimp-batch="skip">冲突全部跳过</button>' +
            '</div>' +
          '</div>';
      }

      var cardsHtml = a.items.map(function(it) {
        var idx = it.index;
        var dec = cState.decisions[idx] || { resolution: 'copy', overwriteTargetId: '' };
        var cands = it.conflictCandidates || [];
        var tags = '<span class="aiw-regex-import-tag">' + it.rawLength + ' 字符 / ' + it.ruleCount + ' 条</span>';
        if (!it.valid) tags += '<span class="aiw-regex-import-tag is-err">阻断错误</span>';
        else if (it.hasConflict) tags += '<span class="aiw-regex-import-tag is-warn">同名冲突</span>';
        else tags += '<span class="aiw-regex-import-tag is-ok">校验通过</span>';
        if (it.fileEnabled) tags += '<span class="aiw-regex-import-tag">原文件已启用</span>';

        var editFieldsHtml = '';
        if (a.fileKind === 'css') {
          editFieldsHtml =
            '<div class="aiw-gcss-import-fields">' +
              '<label class="aiw-gcss-import-field"><span>样式名称</span><input type="text" maxlength="64" data-cimp-name="' + idx + '" value="' + escapeHtml(cState.nameOverrides[idx] !== undefined ? cState.nameOverrides[idx] : it.name) + '"></label>' +
              '<label class="aiw-gcss-import-field"><span>备注（可选）</span><input type="text" maxlength="300" data-cimp-desc="' + idx + '" value="' + escapeHtml(cState.descOverrides[idx] !== undefined ? cState.descOverrides[idx] : (it.description || '')) + '" placeholder="例如：适用于某主题组件"></label>' +
            '</div>';
        }

        var diagLines = [];
        if (it.blockingErrors && it.blockingErrors.length) diagLines.push('错误：' + it.blockingErrors.join('；'));
        if (it.securityWarnings && it.securityWarnings.length) diagLines.push('安全提示：' + it.securityWarnings.join('；'));
        if (it.unsupportedFeatures && it.unsupportedFeatures.length) diagLines.push('降级语法：' + it.unsupportedFeatures.join('；'));

        var targetSelect = '';
        if (dec.resolution === 'overwrite' && cands.length > 0) {
          targetSelect =
            '<select class="aiw-regex-import-select" data-cimp-target="' + idx + '">' +
              '<option value="">-- 选择要覆盖的本地样式 --</option>' +
              cands.map(function(c) {
                var lbl = c.matchKind === 'exact_duplicate' ? '内容一致' : '同名不同内容';
                return '<option value="' + escapeHtml(c.id) + '"' + (dec.overwriteTargetId === c.id ? ' selected' : '') + '>' + escapeHtml(c.name) + ' [' + lbl + ' / ' + c.cssLength + '字]</option>';
              }).join('') +
            '</select>';
        }

        var controls = it.valid ? (
          '<div class="aiw-regex-import-controls">' +
            '<select class="aiw-regex-import-select" data-cimp-res="' + idx + '">' +
              '<option value="copy"' + (dec.resolution === 'copy' ? ' selected' : '') + '>保留双方（默认，重命名新增）</option>' +
              '<option value="skip"' + (dec.resolution === 'skip' ? ' selected' : '') + '>跳过此样式</option>' +
              '<option value="overwrite"' + (dec.resolution === 'overwrite' ? ' selected' : '') + (cands.length === 0 ? ' disabled' : '') + '>' + (cands.length ? '覆盖指定同名样式' : '覆盖（无同名候选）') + '</option>' +
            '</select>' +
            targetSelect +
          '</div>'
        ) : '';

        return (
          '<div class="aiw-regex-import-card' + (!it.valid ? ' is-invalid' : (it.hasConflict ? ' is-conflict' : '')) + '">' +
            '<div class="aiw-regex-import-card-head">' +
              '<div class="aiw-regex-import-name">#' + (idx + 1) + ' ' + escapeHtml(cState.nameOverrides[idx] || it.name) + '</div>' +
              '<div class="aiw-regex-import-tags">' + tags + '</div>' +
            '</div>' +
            (it.description && a.fileKind !== 'css' ? '<div class="aiw-regex-import-note">备注：' + escapeHtml(it.description) + '</div>' : '') +
            editFieldsHtml +
            (diagLines.length ? '<div class="aiw-regex-import-note" style="color:' + (it.valid ? '#b45309' : '#b91c1c') + ';">' + escapeHtml(diagLines.join(' | ')) + '</div>' : '') +
            controls +
          '</div>'
        );
      }).join('');

      var summaryLine = plan
        ? ('<div class="aiw-regex-import-note" style="font-weight:600;color:var(--aiw-text);">预计执行：新增 ' + plan.toCreate.length + ' 个、覆盖 ' + plan.toOverwrite.length + ' 个、跳过 ' + plan.toSkip.length + ' 个' + (plan.baseCssAction === 'overwrite' ? '、覆盖基础全局 CSS' : '') + ' · 预计总启用预算 ' + plan.projectedEnabledChars + ' / ' + maxBudget + ' 字符</div>')
        : ('<div class="aiw-regex-import-note" style="color:#dc2626;font-weight:600;">' + escapeHtml(planCheck.error) + '</div>');

      bodyHost.innerHTML =
        '<div class="aiw-regex-import-wrap">' +
          '<div class="aiw-regex-import-meta">' +
            '<div class="aiw-regex-import-meta-item"><span class="aiw-regex-import-meta-label">文件名</span><span class="aiw-regex-import-meta-val">' + escapeHtml(a.fileName) + ' (' + sizeText + ')</span></div>' +
            '<div class="aiw-regex-import-meta-item"><span class="aiw-regex-import-meta-label">文件类型</span><span class="aiw-regex-import-meta-val">' + escapeHtml(formatExportTypeLabel()) + '</span></div>' +
            '<div class="aiw-regex-import-meta-item"><span class="aiw-regex-import-meta-label">来源 / 目标作用域</span><span class="aiw-regex-import-meta-val">' + srcText + ' → ' + escapeHtml(scopeLabel) + '</span></div>' +
            '<div class="aiw-regex-import-meta-item"><span class="aiw-regex-import-meta-label">样式统计</span><span class="aiw-regex-import-meta-val">' + a.styleCount + ' 个样式 · ' + a.totalChars + ' 字符 · ' + a.totalRules + ' 条规则</span></div>' +
          '</div>' +
          banners +
          (a.fileKind !== 'css' ? (
            '<div class="aiw-regex-import-opts">' +
              '<label class="aiw-regex-import-chk">' +
                '<input type="checkbox" data-cimp-preserve-enabled="true"' + (cState.preserveEnabled ? ' checked' : '') + (cState.committing ? ' disabled' : '') + '>' +
                '<span>保留文件中的启用状态（默认不启用，导入后均为停用状态）</span>' +
              '</label>' +
            '</div>'
          ) : '') +
          baseSection +
          conflictBar +
          '<div class="aiw-regex-import-list">' + cardsHtml + '</div>' +
          summaryLine +
        '</div>';

      if (confirmBtn) {
        var canDo = !!planCheck.ok && !!plan && plan.plannedWriteCount > 0 && !cState.committing;
        confirmBtn.disabled = !canDo;
        confirmBtn.style.opacity = canDo ? '1' : '0.55';
        confirmBtn.textContent = cState.committing ? '正在导入...' : '确认导入';
      }
      if (cancelBtn) cancelBtn.disabled = cState.committing;
    }

    modalEl.addEventListener('input', function(e) {
      var t = e && e.target;
      if (!t) return;
      if (t.hasAttribute('data-cimp-name')) {
        cState.nameOverrides[Number(t.getAttribute('data-cimp-name'))] = t.value;
      } else if (t.hasAttribute('data-cimp-desc')) {
        cState.descOverrides[Number(t.getAttribute('data-cimp-desc'))] = t.value;
      }
    });

    modalEl.addEventListener('change', function(e) {
      if (cState.committing || cState.closed) return;
      var t = e && e.target;
      if (!t) return;
      if (t.hasAttribute('data-cimp-preserve-enabled')) {
        cState.preserveEnabled = !!t.checked;
        renderBody();
      } else if (t.hasAttribute('data-cimp-base')) {
        cState.importBaseCss = !!t.checked;
        renderBody();
      } else if (t.hasAttribute('data-cimp-res')) {
        var idx = Number(t.getAttribute('data-cimp-res'));
        var mode = t.value;
        var item = a.items.find(function(x) { return x.index === idx; });
        var cands = (item && item.conflictCandidates) || [];
        cState.decisions[idx] = {
          resolution: mode,
          overwriteTargetId: (mode === 'overwrite' && cands.length === 1) ? cands[0].id : ''
        };
        renderBody();
      } else if (t.hasAttribute('data-cimp-target')) {
        var tidx = Number(t.getAttribute('data-cimp-target'));
        if (!cState.decisions[tidx]) cState.decisions[tidx] = { resolution: 'overwrite', overwriteTargetId: '' };
        cState.decisions[tidx].overwriteTargetId = t.value;
        renderBody();
      }
    });

    modalEl.addEventListener('click', function(e) {
      var btn = e && e.target && e.target.closest ? e.target.closest('[data-cimp-batch]') : null;
      if (!btn || cState.committing) return;
      var mode = btn.getAttribute('data-cimp-batch');
      for (var i = 0; i < a.items.length; i++) {
        var it = a.items[i];
        if (it.valid && it.hasConflict) {
          cState.decisions[it.index] = { resolution: mode, overwriteTargetId: '' };
        }
      }
      renderBody();
    });

    if (cancelBtn) {
      cancelBtn.onclick = function() {
        if (cState.committing) return;
        closeRegexSharedModal(modalEl);
      };
    }

    if (confirmBtn) {
      confirmBtn.onclick = async function() {
        if (cState.committing || cState.closed) return;
        var planCheck = computePlanSafe();
        if (!planCheck.ok || !planCheck.plan) {
          notifyToast(planCheck.error || '导入配置无效');
          return;
        }
        cState.committing = true;
        renderBody();
        try {
          var report = await transferApi.commitCssImportPlan(scope, planCheck.plan, {
            shouldAbort: function() { return cState.closed || isParentClosed(); }
          });
          if (cState.closed) return;
          if (report.ok) {
            closeRegexSharedModal(modalEl);
            var msg = 'CSS 导入完成：新增 ' + report.addedCount + ' 个';
            if (report.overwrittenCount) msg += '，覆盖 ' + report.overwrittenCount + ' 个';
            if (report.skippedCount) msg += '，跳过 ' + report.skippedCount + ' 个';
            if (report.baseCssUpdated) msg += '，已更新基础全局 CSS';
            if (!cState.preserveEnabled) msg += '（默认未启用）';
            notifyToast(msg);
          } else {
            notifyToast('部分 CSS 写入失败（失败 ' + report.failedCount + ' 项）：' + ((report.failedItems[0] && report.failedItems[0].message) || '未知错误'));
            cState.committing = false;
            renderBody();
          }
          if (onCommitted) {
            try { await onCommitted(report); } catch (_) {}
          }
        } catch (err) {
          cState.committing = false;
          renderBody();
          notifyToast((err && err.message) || 'CSS 导入失败');
        }
      };
    }

    renderBody();
    return modalEl;
  }
  global.openCssImportConfirmModal = openCssImportConfirmModal;

  function openCombinedRegexTestModal(opts) {
    var options = opts && typeof opts === 'object' ? opts : {};
    var cleanScope = String(options.scope || '').trim();
    if (cleanScope !== 'zhiyu' && cleanScope !== 'dream') {
      notifyToast('缺少明确的业务作用域，无法打开组合测试');
      return null;
    }
    var scopeLabel = cleanScope === 'dream' ? '织梦' : '知屿';
    var storage = global.AiWorkspaceStorage;
    var engine = global.AiWorkspaceRegexEngine;
    var previewApi = global.AiWorkspaceRegexPreview;
    var initialGlobalCss = (storage && typeof storage.getRegexGlobalCssSync === 'function')
      ? storage.getRegexGlobalCssSync(cleanScope)
      : { enabled: false };

    var uid = ++_regexEditorInstanceSeq;
    var inputId = 'aiw-combo-input-' + cleanScope + '-' + uid;
    var previewController = (previewApi && typeof previewApi.createPreviewController === 'function')
      ? previewApi.createPreviewController({
          scope: cleanScope,
          instanceId: 'combo_' + uid,
          initialMode: 'html',
          initialThemeMode: 'follow'
        })
      : null;

    var state = {
      rules: [],
      enabledRules: [],
      loadingRules: true,
      status: 'idle',
      activeRequestId: null,
      latestSeq: 0,
      isStale: false,
      result: null,
      previewMode: 'html',
      themeMode: 'follow',
      expanded: false,
      applyGlobalCss: !!(initialGlobalCss && initialGlobalCss.enabled),
      userChangedApplyGlobalCss: false,
      closed: false,
      globalCssUnsub: null
    };

    function cancelComboRun() {
      if (state.activeRequestId && engine && typeof engine.cancelRegexExecution === 'function') {
        try { engine.cancelRegexExecution(state.activeRequestId); } catch (_) {}
      }
      state.activeRequestId = null;
      if (state.status === 'running') {
        state.status = 'idle';
      }
    }

    var bodyHtml =
      '<div class="aiw-regex-combo-wrap" data-combo="root">' +
        '<div class="aiw-regex-import-banner">' +
          '<strong>只读模拟说明：</strong>当前按「<strong>' + escapeHtml(scopeLabel) + '</strong>」列表顺序串联执行所有已启用规则，仅用于调试多条正则及全局 CSS 的组合组件效果，不会修改正则规则、全局 CSS、聊天记录或记忆数据。' +
        '</div>' +

        '<div class="aiw-regex-section-card">' +
          '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;">' +
            '<div style="font-size:13px;font-weight:600;color:var(--aiw-text);" data-combo="rules-summary">正在读取当前业务已启用规则...</div>' +
            '<button type="button" class="aiw-st-btn-secondary aiw-st-btn-sm" data-combo="reload-rules" style="padding:3px 9px;font-size:11.5px;"><i class="fa-solid fa-rotate"></i> 刷新规则顺序</button>' +
          '</div>' +
          '<div data-combo="rules-chips" class="aiw-combo-rules-list"></div>' +
        '</div>' +

        '<div>' +
          '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:5px;">' +
            '<label class="aiw-regex-label" style="margin-bottom:0;" for="' + inputId + '">组合测试输入文本</label>' +
            '<div style="display:flex;align-items:center;gap:8px;">' +
              '<span data-combo="len-counter" class="aiw-regex-hint">0 / 102400</span>' +
              '<button type="button" class="aiw-st-btn-secondary aiw-st-btn-sm" data-combo="clear-input" style="padding:3px 8px;font-size:11px;">清空输入</button>' +
            '</div>' +
          '</div>' +
          '<textarea id="' + inputId + '" data-combo="input" class="aiw-field-textarea aiw-mono-ta" rows="5" placeholder="输入包含多条标签或 Markdown 的完整样例文本，按规则顺序依次串联替换后统一预览效果..."></textarea>' +
        '</div>' +

        '<div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">' +
          '<button type="button" class="aiw-st-btn-primary aiw-st-btn-sm" data-combo="run"><i class="fa-solid fa-play"></i> 运行组合测试</button>' +
          '<button type="button" class="aiw-st-btn-secondary aiw-st-btn-sm" data-combo="cancel" style="display:none;">取消测试</button>' +
        '</div>' +

        '<div data-combo="status" class="aiw-regex-test-status is-idle">输入测试文本后点击「运行组合测试」，将在隔离 Worker 中按顺序执行全部已启用规则。</div>' +
        '<div data-combo="stale-banner" class="aiw-regex-warn-banner" style="display:none;">测试输入或规则配置已变更，下方仍显示上一次组合测试结果，请重新运行。</div>' +

        '<div data-combo="rule-summary-wrap" style="display:none;">' +
          '<label class="aiw-regex-label">逐规则执行摘要</label>' +
          '<div data-combo="rule-summary" class="aiw-combo-exec-summary"></div>' +
        '</div>' +

        '<div>' +
          '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:5px;">' +
            '<label class="aiw-regex-label" style="margin-bottom:0;">最终替换文本输出</label>' +
            '<button type="button" class="aiw-st-btn-secondary aiw-st-btn-sm" data-combo="copy-output" style="padding:3px 8px;font-size:11px;"><i class="fa-regular fa-copy"></i> 复制结果</button>' +
          '</div>' +
          '<div data-combo="output" class="aiw-regex-code-box" style="min-height:52px;color:var(--aiw-hint);">尚未运行组合测试</div>' +
        '</div>' +

        '<div class="aiw-regex-preview-panel" data-combo="preview-panel">' +
          '<div class="aiw-regex-preview-head">' +
            '<div style="font-size:13.5px;font-weight:600;color:var(--aiw-text);"><i class="fa-solid fa-eye" style="margin-right:6px;color:var(--aiw-pink-deep);"></i>组合效果隔离预览</div>' +
            '<span data-combo="pv-status-label" class="aiw-regex-preview-status is-idle">尚未测试</span>' +
          '</div>' +
          '<div class="aiw-regex-preview-toolbar">' +
            '<div class="aiw-regex-seg" role="group" aria-label="组合预览模式">' +
              '<button type="button" class="aiw-regex-seg-btn is-active" data-combo-pv-mode="html">HTML 预览</button>' +
              '<button type="button" class="aiw-regex-seg-btn" data-combo-pv-mode="text">纯文本预览</button>' +
            '</div>' +
            '<div class="aiw-regex-seg" role="group" aria-label="组合预览主题">' +
              '<button type="button" class="aiw-regex-seg-btn is-active" data-combo-pv-theme="follow">跟随应用</button>' +
              '<button type="button" class="aiw-regex-seg-btn" data-combo-pv-theme="light">浅色</button>' +
              '<button type="button" class="aiw-regex-seg-btn" data-combo-pv-theme="dark">深色</button>' +
            '</div>' +
          '</div>' +
          '<div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">' +
            '<label class="aiw-regex-chk-inline" title="切换预览是否应用当前业务的全局 CSS，不重新执行正则且不修改已保存开关">' +
              '<input type="checkbox" data-combo="apply-global-css"' + (state.applyGlobalCss ? ' checked' : '') + '>' +
              '<span>应用全局 CSS</span>' +
            '</label>' +
            '<button type="button" class="aiw-st-btn-secondary aiw-st-btn-sm" data-combo="pv-clear" style="padding:4px 9px;font-size:11.5px;"><i class="fa-regular fa-trash-can"></i> 清空预览</button>' +
            '<button type="button" class="aiw-st-btn-secondary aiw-st-btn-sm" data-combo="pv-expand" style="padding:4px 9px;font-size:11.5px;margin-left:auto;">展开预览</button>' +
          '</div>' +
          '<div data-combo="partial-hint" class="aiw-regex-info-banner" style="display:none;"></div>' +
          '<div data-combo="pv-warnings" style="display:none;flex-direction:column;gap:4px;"></div>' +
          '<div data-combo="pv-host" class="aiw-regex-preview-host">' +
            '<div class="aiw-regex-preview-empty">暂无组合预览结果，请先在上方点击「运行组合测试」。</div>' +
          '</div>' +
        '</div>' +
      '</div>';

    var footerHtml =
      '<button type="button" class="aiw-st-btn-secondary aiw-st-btn-sm" data-combo="close">关闭</button>';

    var modal = openRegexSharedModal({
      title: '多规则组合测试 · ' + scopeLabel,
      bodyHtml: bodyHtml,
      footerHtml: footerHtml,
      extraModalClass: 'aiw-regex-combo-modal',
      onClose: function() {
        state.closed = true;
        cancelComboRun();
        if (typeof state.globalCssUnsub === 'function') {
          try { state.globalCssUnsub(); } catch (_) {}
          state.globalCssUnsub = null;
        }
        if (previewController && typeof previewController.destroy === 'function') {
          previewController.destroy();
        }
      }
    });
    if (!modal) return null;

    var q = function(role) { return modal.querySelector('[data-combo="' + role + '"]'); };
    var qAll = function(sel) { return modal.querySelectorAll(sel); };

    function renderRulesSummary() {
      var sumEl = q('rules-summary');
      var chipsEl = q('rules-chips');
      if (!sumEl || !chipsEl) return;
      if (state.loadingRules) {
        sumEl.textContent = '正在加载「' + scopeLabel + '」正则规则...';
        chipsEl.innerHTML = '';
        return;
      }
      var total = state.rules.length;
      var en = state.enabledRules.length;
      sumEl.textContent = '已启用 ' + en + ' 条规则（共 ' + total + ' 条，按当前顺序串联执行）';
      if (en === 0) {
        chipsEl.innerHTML = '<div class="aiw-regex-hint">当前业务暂无已启用的正则规则；点击「运行组合测试」将按无匹配原样返回输入文本。</div>';
      } else {
        chipsEl.innerHTML = state.enabledRules.map(function(r, idx) {
          return '<span class="aiw-regex-import-tag" title="/' + escapeHtml(r.pattern) + '/' + escapeHtml(r.flags || 'g') + '">' +
            (idx + 1) + '. ' + escapeHtml(r.name || '未命名规则') +
          '</span>';
        }).join('');
      }
    }

    async function loadScopeRules() {
      state.loadingRules = true;
      renderRulesSummary();
      try {
        var list = (storage && typeof storage.listRegexRules === 'function')
          ? await storage.listRegexRules(cleanScope)
          : [];
        if (state.closed) return;
        state.rules = Array.isArray(list) ? list : [];
        state.enabledRules = state.rules.filter(function(r) { return r && r.enabled === true; });
      } catch (_) {
        if (state.closed) return;
        state.rules = [];
        state.enabledRules = [];
      } finally {
        state.loadingRules = false;
        if (!state.closed) renderRulesSummary();
      }
    }

    function renderComboPreview() {
      var hostEl = q('pv-host');
      var statusEl = q('pv-status-label');
      var warningsEl = q('pv-warnings');
      var expandBtn = q('pv-expand');
      var applyChk = q('apply-global-css');

      qAll('[data-combo-pv-mode]').forEach(function(btn) {
        btn.classList.toggle('is-active', btn.getAttribute('data-combo-pv-mode') === state.previewMode);
      });
      qAll('[data-combo-pv-theme]').forEach(function(btn) {
        btn.classList.toggle('is-active', btn.getAttribute('data-combo-pv-theme') === state.themeMode);
      });
      if (applyChk) applyChk.checked = !!state.applyGlobalCss;
      if (hostEl) hostEl.classList.toggle('is-expanded', !!state.expanded);
      if (expandBtn) expandBtn.textContent = state.expanded ? '收起高度' : '展开预览';

      if (!previewController || typeof previewController.render !== 'function') return;
      var syntheticResult = null;
      if (state.result && state.result.ok) {
        syntheticResult = {
          ok: true,
          status: 'success',
          output: state.result.output != null ? state.result.output : '',
          matchCount: state.result.totalMatches || 0
        };
      } else if (state.result) {
        syntheticResult = state.result;
      }

      var pvState = previewController.render({
        containerEl: hostEl,
        previewMode: state.previewMode,
        themeMode: state.themeMode,
        applyGlobalCss: !!state.applyGlobalCss,
        testResult: syntheticResult,
        testStatus: state.status === 'running' ? 'running' : (syntheticResult && syntheticResult.ok ? 'success' : state.status),
        isStale: state.isStale,
        testSeq: state.latestSeq
      });

      if (statusEl && pvState) {
        statusEl.textContent = pvState.statusLabel || '尚未测试';
        statusEl.className = 'aiw-regex-preview-status is-' + (pvState.status || 'idle');
      }
      if (warningsEl) {
        var list = (pvState && Array.isArray(pvState.warnings)) ? pvState.warnings : [];
        if (list.length > 0) {
          warningsEl.style.display = 'flex';
          warningsEl.innerHTML = list.map(function(w) {
            return '<div class="aiw-regex-warn-banner">' + escapeHtml(w) + '</div>';
          }).join('');
        } else {
          warningsEl.style.display = 'none';
          warningsEl.innerHTML = '';
        }
      }
    }

    function renderComboResultUi() {
      var statusBox = q('status');
      var staleBanner = q('stale-banner');
      var runBtn = q('run');
      var cancelBtn = q('cancel');
      var ruleSummaryWrap = q('rule-summary-wrap');
      var ruleSummaryEl = q('rule-summary');
      var outputBox = q('output');
      var partialHintEl = q('partial-hint');

      var isRunning = state.status === 'running';
      if (runBtn) {
        runBtn.disabled = isRunning;
        runBtn.innerHTML = isRunning
          ? '<i class="fa-solid fa-spinner fa-spin"></i> 组合执行中...'
          : '<i class="fa-solid fa-play"></i> 运行组合测试';
      }
      if (cancelBtn) cancelBtn.style.display = isRunning ? 'inline-flex' : 'none';
      if (staleBanner) staleBanner.style.display = (state.isStale && state.result) ? 'block' : 'none';
      if (!statusBox) return;

      if (state.status === 'idle' && !state.result) {
        statusBox.className = 'aiw-regex-test-status is-idle';
        statusBox.textContent = '输入测试文本后点击「运行组合测试」，将在隔离 Worker 中按顺序执行全部已启用规则。';
        if (ruleSummaryWrap) ruleSummaryWrap.style.display = 'none';
        return;
      }
      if (isRunning) {
        statusBox.className = 'aiw-regex-test-status is-running';
        statusBox.textContent = '正在隔离 Worker 中依次执行 ' + state.enabledRules.length + ' 条已启用规则...';
        return;
      }

      var r = state.result;
      if (!r || r.status === 'cancelled') {
        statusBox.className = 'aiw-regex-test-status is-idle';
        statusBox.textContent = '组合测试已取消';
        return;
      }

      if (!r.ok || r.status === 'error' || r.status === 'timeout') {
        statusBox.className = 'aiw-regex-test-status ' + (r.status === 'timeout' ? 'is-timeout' : 'is-error');
        statusBox.textContent = (r.error && r.error.message) || '组合测试执行失败';
        if (outputBox) {
          outputBox.textContent = r.output != null ? String(r.output) : '';
          outputBox.style.color = 'var(--aiw-hint)';
        }
      } else {
        var sum = r.summary && typeof r.summary === 'object' ? r.summary : {};
        var dList = Array.isArray(r.diagnostics) ? r.diagnostics : [];
        var totalMatchesCount = dList.reduce(function(acc, item) {
          return acc + (Number(item && item.matchCount) || 0);
        }, 0);
        var isPart = r.status === 'partial_success';
        statusBox.className = 'aiw-regex-test-status ' + (isPart ? 'is-empty' : 'is-success');
        statusBox.textContent =
          (isPart ? '部分规则跳过或失败：' : '组合执行完成：') +
          '执行 ' + (sum.attemptedRules != null ? sum.attemptedRules : dList.length) + ' 条 · 命中规则 ' + (sum.matchedRules || 0) + ' 条' +
          (sum.failedRules ? (' · 异常跳过 ' + sum.failedRules + ' 条') : '') +
          ' · 共替换 ' + totalMatchesCount + ' 处 · 耗时 ' + (sum.durationMs || 0) + ' ms';
        if (outputBox) {
          if (r.output === '') {
            outputBox.textContent = '(替换结果为空字符串)';
            outputBox.style.color = 'var(--aiw-hint)';
          } else {
            outputBox.textContent = r.output;
            outputBox.style.color = 'var(--aiw-text)';
          }
        }
      }

      if (ruleSummaryWrap && ruleSummaryEl) {
        var rList = Array.isArray(r.diagnostics) ? r.diagnostics : [];
        if (rList.length > 0) {
          ruleSummaryWrap.style.display = 'block';
          ruleSummaryEl.innerHTML = rList.map(function(rr, idx) {
            var badgeCls = rr.status === 'failed' || rr.status === 'timeout'
              ? 'is-err'
              : (rr.matched ? 'is-ok' : '');
            var statusLbl = rr.status === 'failed' || rr.status === 'timeout'
              ? ('失败跳过：' + (rr.errorMessage || rr.status))
              : (rr.status === 'skipped'
                ? '停用/跳过'
                : (rr.matched ? ('命中 ' + rr.matchCount + ' 处') : '未命中'));
            return (
              '<div class="aiw-combo-exec-item">' +
                '<span class="aiw-combo-exec-name">' + (idx + 1) + '. ' + escapeHtml(rr.name || rr.ruleId || '未命名') + '</span>' +
                '<span class="aiw-regex-import-tag ' + badgeCls + '">' + escapeHtml(statusLbl) + '</span>' +
              '</div>'
            );
          }).join('');
        } else {
          ruleSummaryWrap.style.display = 'none';
        }
      }

      if (partialHintEl) {
        var pInfo = detectPartialHtmlFragmentHint(r && r.ok ? r.output : '');
        if (pInfo.isPartial) {
          partialHintEl.style.display = 'block';
          partialHintEl.textContent = pInfo.message;
        } else {
          partialHintEl.style.display = 'none';
          partialHintEl.textContent = '';
        }
      }
    }

    var inputEl = q('input');
    var lenCounter = q('len-counter');
    if (inputEl) {
      inputEl.addEventListener('input', function() {
        var len = (inputEl.value || '').length;
        if (lenCounter) {
          lenCounter.textContent = len + ' / 102400';
          lenCounter.style.color = len > 102400 ? '#dc2626' : 'var(--aiw-hint)';
        }
        if (state.result) {
          state.isStale = true;
          renderComboResultUi();
          renderComboPreview();
        }
      });
    }

    var clearInputBtn = q('clear-input');
    if (clearInputBtn) {
      clearInputBtn.onclick = function() {
        if (inputEl) inputEl.value = '';
        if (lenCounter) {
          lenCounter.textContent = '0 / 102400';
          lenCounter.style.color = 'var(--aiw-hint)';
        }
        if (previewController && typeof previewController.clear === 'function') {
          previewController.clear(q('pv-host'));
        }
        if (state.result) {
          state.isStale = true;
          renderComboResultUi();
          renderComboPreview();
        }
      };
    }

    var reloadRulesBtn = q('reload-rules');
    if (reloadRulesBtn) {
      reloadRulesBtn.onclick = function() {
        loadScopeRules();
      };
    }

    var runBtnEl = q('run');
    if (runBtnEl) {
      runBtnEl.onclick = async function() {
        if (!engine || typeof engine.executeRegexPipeline !== 'function') {
          notifyToast('正则执行引擎尚未加载');
          return;
        }
        await loadScopeRules();
        if (state.closed || !modal.isConnected) return;

        cancelComboRun();
        var mySeq = ++state.latestSeq;
        var reqId = typeof engine.createRequestId === 'function'
          ? engine.createRequestId()
          : ('combo_' + mySeq + '_' + Date.now());
        state.activeRequestId = reqId;
        state.status = 'running';
        state.isStale = false;
        renderComboResultUi();
        renderComboPreview();

        var inputText = inputEl ? String(inputEl.value || '') : '';
        var res = await engine.executeRegexPipeline({
          requestId: reqId,
          scope: cleanScope,
          input: inputText,
          limits: {
            stepTimeoutMs: 1000,
            taskTimeoutMs: 2500
          }
        });

        if (mySeq !== state.latestSeq || state.closed || !modal.isConnected) return;
        state.activeRequestId = null;
        state.result = res;
        state.status = res && res.ok ? 'success' : ((res && res.status) || 'error');
        state.isStale = false;
        renderComboResultUi();
        renderComboPreview();
      };
    }

    var cancelRunBtn = q('cancel');
    if (cancelRunBtn) {
      cancelRunBtn.onclick = function() {
        state.latestSeq++;
        cancelComboRun();
        state.status = 'idle';
        state.result = { ok: false, status: 'cancelled' };
        renderComboResultUi();
        renderComboPreview();
      };
    }

    var copyOutBtn = q('copy-output');
    if (copyOutBtn) {
      copyOutBtn.onclick = function() {
        if (!state.result || !state.result.ok) {
          notifyToast('暂无可复制的组合测试输出');
          return;
        }
        copyTextSafely(state.result.output || '');
      };
    }

    qAll('[data-combo-pv-mode]').forEach(function(btn) {
      btn.onclick = function() {
        state.previewMode = btn.getAttribute('data-combo-pv-mode') === 'text' ? 'text' : 'html';
        renderComboPreview();
      };
    });
    qAll('[data-combo-pv-theme]').forEach(function(btn) {
      btn.onclick = function() {
        var t = btn.getAttribute('data-combo-pv-theme');
        state.themeMode = (t === 'light' || t === 'dark') ? t : 'follow';
        renderComboPreview();
      };
    });

    var comboApplyGlobalChk = q('apply-global-css');
    if (comboApplyGlobalChk) {
      comboApplyGlobalChk.onchange = function() {
        state.userChangedApplyGlobalCss = true;
        state.applyGlobalCss = !!comboApplyGlobalChk.checked;
        renderComboPreview();
      };
    }

    var pvClearBtn = q('pv-clear');
    if (pvClearBtn) {
      pvClearBtn.onclick = function() {
        if (previewController && typeof previewController.clear === 'function') {
          previewController.clear(q('pv-host'));
        }
      };
    }
    var pvExpandBtn = q('pv-expand');
    if (pvExpandBtn) {
      pvExpandBtn.onclick = function() {
        state.expanded = !state.expanded;
        renderComboPreview();
      };
    }

    var closeModalBtn = q('close');
    if (closeModalBtn) {
      closeModalBtn.onclick = function() {
        closeRegexSharedModal(modal);
      };
    }

    if (storage && typeof storage.getRegexGlobalCss === 'function') {
      storage.getRegexGlobalCss(cleanScope).then(function(rec) {
        if (state.closed || !modal.isConnected || !rec) return;
        if (!state.userChangedApplyGlobalCss) {
          state.applyGlobalCss = !!rec.enabled;
          renderComboPreview();
        }
      }).catch(function() {});
    }

    if (storage && typeof storage.onRegexGlobalCssChanged === 'function') {
      state.globalCssUnsub = storage.onRegexGlobalCssChanged(function(evt) {
        if (!evt || evt.scope !== cleanScope || state.closed || !modal.isConnected) return;
        if (!state.userChangedApplyGlobalCss) {
          state.applyGlobalCss = !!evt.enabled;
        }
        renderComboPreview();
      });
    }

    loadScopeRules();
    renderComboPreview();
    return modal;
  }
  global.openCombinedRegexTestModal = openCombinedRegexTestModal;

  var _regexMountTokenSeq = 0;

  function formatRegexCategoryBadge(mode, category) {
    if (mode !== 'tool') return '通用正则';
    if (category === 'component') return '工具 · 代码组件';
    if (category === 'symbol') return '工具 · 符号匹配';
    if (category === 'textStyle') return '工具 · 文本样式';
    if (category === 'filter') return '工具 · 内容过滤';
    return '工具模式';
  }

  function formatImportConflictSummary(item) {
    if (!item || !item.conflict) return '';
    var c = item.conflict;
    var parts = [];
    if (c.localType === 'exact_duplicate') {
      parts.push('与当前业务中 ' + (c.sameNameCandidates ? c.sameNameCandidates.length : 1) + ' 条本地规则完全一致');
    } else if (c.localType === 'same_name_diff_content') {
      if (c.detailKind === 'same_behavior_diff_style_and_ai_output') {
        parts.push('同名且行为相同，但专属 CSS 与 AI 输出配置不同');
      } else if (c.detailKind === 'same_behavior_diff_style') {
        parts.push('同名且行为相同，但专属 CSS / 全局 CSS 配置不同');
      } else if (c.detailKind === 'same_behavior_diff_ai_output') {
        parts.push('同名且行为相同，但 AI 输出联动配置不同');
      } else if (c.detailKind === 'same_behavior_diff_meta') {
        parts.push('同名且行为相同，但说明/参数等元数据不同');
      } else {
        parts.push('与当前业务中同名本地规则内容不同');
      }
    } else if (c.localType === 'diff_name_same_behavior') {
      if (c.detailKind === 'same_behavior_diff_style_and_ai_output') {
        parts.push('与本地不同名规则同行为，但专属 CSS 与 AI 输出配置不同');
      } else if (c.detailKind === 'same_behavior_diff_style') {
        parts.push('与本地不同名规则同行为，但专属 CSS / 全局 CSS 配置不同');
      } else if (c.detailKind === 'same_behavior_diff_ai_output') {
        parts.push('与本地不同名规则同行为，但 AI 输出联动配置不同');
      } else {
        parts.push('与当前业务中不同名规则具有相同表达式及替换模板');
      }
    }
    if (c.fileType === 'file_exact_duplicate') {
      parts.push('与文件内前序规则完全重复');
    } else if (c.fileType === 'file_same_name') {
      parts.push('与文件内前序规则同名');
    } else if (c.fileType === 'file_same_behavior') {
      parts.push('与文件内前序规则同行为');
    }
    if (Array.isArray(c.diffFields) && c.diffFields.length > 0) {
      parts.push('差异字段：' + c.diffFields.slice(0, 6).join('、') + (c.diffFields.length > 6 ? ' 等' : ''));
    }
    return parts.join('；');
  }

  function openRegexImportConfirmModal(opts) {
    var transferApi = global.AiWorkspaceRegexTransfer;
    if (!transferApi) {
      notifyToast('正则导入模块尚未就绪');
      return null;
    }

    var scope = String((opts && opts.scope) || '').trim();
    if (scope !== 'zhiyu' && scope !== 'dream') {
      notifyToast('非法的导入目标业务作用域');
      return null;
    }

    var scopeLabel = scope === 'dream' ? '织梦' : '知屿';
    var fileName = String((opts && opts.fileName) || 'import.json');
    var byteLength = Number(opts && opts.byteLength) || 0;
    var sourcePayload = opts && opts.sourcePayload ? opts.sourcePayload : null;
    var isPageStale = opts && typeof opts.isPageStale === 'function' ? opts.isPageStale : function() { return false; };
    var onCommitted = opts && typeof opts.onCommitted === 'function' ? opts.onCommitted : null;

    var state = {
      analysis: opts.analysis,
      preserveEnabled: false,
      preserveVisible: false,
      importOnlyValid: false,
      decisions: {},
      committedIndexes: {},
      committing: false,
      closed: false,
      staleBanner: '',
      resultReport: null
    };

    function initDefaultDecisions(analysisObj) {
      var nextDec = {};
      var items = (analysisObj && analysisObj.items) || [];
      for (var i = 0; i < items.length; i++) {
        var it = items[i];
        var prev = state.decisions[it.index];
        if (prev && (prev.resolution === 'copy' || prev.resolution === 'skip' || prev.resolution === 'overwrite')) {
          var validPrevTarget = '';
          var candsPrev = (it.conflict && it.conflict.overwriteCandidates) || [];
          if (prev.overwriteTargetId && candsPrev.some(function(c) { return c.id === prev.overwriteTargetId; })) {
            validPrevTarget = prev.overwriteTargetId;
          }
          nextDec[it.index] = {
            resolution: (prev.resolution === 'overwrite' && candsPrev.length === 0) ? 'copy' : prev.resolution,
            overwriteTargetId: validPrevTarget
          };
        } else {
          nextDec[it.index] = {
            resolution: 'copy',
            overwriteTargetId: ''
          };
        }
      }
      state.decisions = nextDec;
    }

    initDefaultDecisions(state.analysis);

    var modalEl = openRegexSharedModal({
      title: '确认导入正则规则 · 目标：' + scopeLabel,
      extraModalClass: 'aiw-regex-import-modal',
      bodyHtml: '<div data-imp-body="true"></div>',
      footerHtml:
        '<button type="button" class="aiw-st-btn-secondary aiw-st-btn-sm" data-imp-cancel="true">取消</button>' +
        '<button type="button" class="aiw-st-btn-primary aiw-st-btn-sm" data-imp-confirm="true">确认导入</button>',
      onClose: function() {
        state.closed = true;
      }
    });

    if (!modalEl) return null;

    var bodyHost = modalEl.querySelector('[data-imp-body="true"]');
    var cancelBtn = modalEl.querySelector('[data-imp-cancel="true"]');
    var confirmBtn = modalEl.querySelector('[data-imp-confirm="true"]');

    function computeCurrentPlan() {
      try {
        var p = transferApi.buildRegexImportPlan(scope, state.analysis, {
          decisions: state.decisions,
          preserveEnabled: state.preserveEnabled,
          preserveVisible: state.preserveVisible,
          importOnlyValid: state.importOnlyValid
        });
        return { ok: true, plan: p, error: null };
      } catch (err) {
        return { ok: false, plan: null, error: (err && err.message) || '导入方案存在未解决的配置' };
      }
    }

    function renderModalContent() {
      if (!modalEl || !bodyHost || state.closed) return;
      var listWrap = bodyHost.querySelector('.aiw-regex-import-list');
      var prevScrollTop = listWrap ? listWrap.scrollTop : 0;

      var a = state.analysis;
      var planCheck = computeCurrentPlan();
      var plan = planCheck.plan;

      var srcScopeText = a.sourceScope === 'zhiyu'
        ? '知屿 (zhiyu)'
        : (a.sourceScope === 'dream' ? '织梦 (dream)' : (a.sourceScopeRaw ? escapeHtml(a.sourceScopeRaw) : '未标注'));
      var isCrossScope = !!(a.sourceScope && a.sourceScope !== scope);
      var sizeText = byteLength >= 1024 ? ((byteLength / 1024).toFixed(1) + ' KB') : (byteLength + ' B');

      var hasAnyFileEnabledTrue = a.items.some(function(it) {
        return it.valid && it.rule && it.rule.fileEnabled === true;
      });

      var bannersHtml =
        '<div class="aiw-regex-import-banner">' +
          '<strong>安全提示：</strong>新导入的正则默认处于停用且用户不可见状态，且 <strong>AI 输出联动与专属 CSS 均默认不启用</strong>。请核对内容后再手动启用；导入阶段不会执行正则、渲染 HTML 或发送 AI 指令。' +
        '</div>';
      if (Number(a.schemaVersion) === 1) {
        bannersHtml +=
          '<div class="aiw-regex-import-banner">' +
            '该文件为旧版格式（v1），已按兼容模式导入，未伪造缺失的 AI 输出联动或专属 CSS 配置。' +
          '</div>';
      }

      if (isCrossScope) {
        var srcLabel = a.sourceScope === 'dream' ? '织梦' : '知屿';
        bannersHtml +=
          '<div class="aiw-regex-import-banner is-warn">' +
            '该文件来自「' + srcLabel + '」，将导入当前「' + escapeHtml(scopeLabel) + '」规则库。导入后的规则将分配新 ID 并独立保存，不会修改「' + srcLabel + '」中的原始规则，后续编辑也不会同步至来源业务。' +
          '</div>';
      }

      if (state.preserveEnabled && hasAnyFileEnabledTrue) {
        bannersHtml +=
          '<div class="aiw-regex-import-banner is-warn">' +
            '<strong>注意：</strong>您已勾选「保留文件中的启用状态」，导入后相关规则将保持启用状态，请确认文件来源可信。' +
          '</div>';
      }

      if (state.staleBanner) {
        bannersHtml +=
          '<div class="aiw-regex-import-banner is-danger">' + escapeHtml(state.staleBanner) + '</div>';
      }

      if (state.resultReport && state.resultReport.partialFailure) {
        var failLines = (state.resultReport.failedItems || []).map(function(fi) {
          return '<li>第 ' + (Number(fi.index) + 1) + ' 条「' + escapeHtml(fi.name || '') + '」：' + escapeHtml(fi.message || '写入失败') + '</li>';
        }).join('');
        bannersHtml +=
          '<div class="aiw-regex-import-banner is-danger">' +
            '<div><strong>部分写入失败：</strong>已新增 ' + state.resultReport.addedCount + ' 条，已覆盖 ' + state.resultReport.overwrittenCount + ' 条，跳过 ' + state.resultReport.skippedCount + ' 条，失败 ' + state.resultReport.failedCount + ' 条（浏览器端按条写入，已成功条目前置保留在库中，已标记避免重复写入）。</div>' +
            (failLines ? '<ul style="margin:6px 0 0 18px;padding:0;">' + failLines + '</ul>' : '') +
          '</div>';
      }

      var invalidConfirmHtml = '';
      if (a.invalidCount > 0) {
        invalidConfirmHtml =
          '<label class="aiw-regex-import-chk" style="color:#b91c1c;font-weight:600;">' +
            '<input type="checkbox" data-imp-only-valid="true"' + (state.importOnlyValid ? ' checked' : '') + (state.committing ? ' disabled' : '') + '>' +
            '<span>忽略以上 ' + a.invalidCount + ' 条无效规则，仅导入有效规则' + (a.validCount === 0 ? '（当前无有效规则可导入）' : '') + '</span>' +
          '</label>';
      }

      var conflictQuickToolbar = '';
      if (a.conflictCount > 0) {
        conflictQuickToolbar =
          '<div class="aiw-regex-import-toolbar">' +
            '<span style="font-size:12px;color:#b45309;font-weight:600;">检测到 ' + a.conflictCount + ' 条规则与当前业务或文件内存在重复/同名/同行为冲突</span>' +
            '<div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">' +
              '<button type="button" class="aiw-st-btn-secondary aiw-st-btn-sm" data-imp-batch="copy"' + (state.committing ? ' disabled' : '') + '>冲突项全部保留副本</button>' +
              '<button type="button" class="aiw-st-btn-secondary aiw-st-btn-sm" data-imp-batch="skip"' + (state.committing ? ' disabled' : '') + '>冲突项全部跳过</button>' +
            '</div>' +
          '</div>';
      }

      var cardsHtml = a.items.map(function(item) {
        var idx = item.index;
        var numLabel = '#' + (idx + 1);
        if (!item.valid || !item.rule) {
          var errBullets = (item.errors || []).map(function(e) {
            return '<div>· ' + escapeHtml(e) + '</div>';
          }).join('');
          return (
            '<div class="aiw-regex-import-card is-invalid">' +
              '<div class="aiw-regex-import-card-head">' +
                '<div class="aiw-regex-import-name">' + numLabel + ' ' + escapeHtml(item.rawName || '无效规则') + '</div>' +
                '<div class="aiw-regex-import-tags"><span class="aiw-regex-import-tag is-err">校验未通过（不会写入）</span></div>' +
              '</div>' +
              '<div style="font-size:12px;color:#b91c1c;line-height:1.45;">' + errBullets + '</div>' +
            '</div>'
          );
        }

        var r = item.rule;
        var dec = state.decisions[idx] || { resolution: 'copy', overwriteTargetId: '' };
        var cInfo = item.conflict || {};
        var hasConflict = !!cInfo.hasConflict;
        var cands = Array.isArray(cInfo.overwriteCandidates) ? cInfo.overwriteCandidates : [];
        var actionMeta = plan && plan.actionsByIndex ? plan.actionsByIndex[idx] : null;
        var alreadyCommitted = !!state.committedIndexes[idx];

        var tagsHtml = '<span class="aiw-regex-import-tag">' + escapeHtml(formatRegexCategoryBadge(r.mode, r.category)) + '</span>';
        var hasAiCfg = !!(r.aiOutput && typeof r.aiOutput === 'object');
        var hasLocalCssText = typeof r.localCss === 'string' && r.localCss.trim().length > 0;
        if (hasAiCfg) {
          tagsHtml += '<span class="aiw-regex-import-tag">含 AI 输出（默认停用）</span>';
        }
        if (hasLocalCssText) {
          tagsHtml += '<span class="aiw-regex-import-tag">含专属 CSS · ' + r.localCss.length + '字（默认停用）</span>';
        }
        if (r.useGlobalCss === false) {
          tagsHtml += '<span class="aiw-regex-import-tag">独立样式（不叠加全局 CSS）</span>';
        }
        if (alreadyCommitted) {
          tagsHtml += '<span class="aiw-regex-import-tag is-ok">本次已写入</span>';
        } else if (hasConflict) {
          tagsHtml += '<span class="aiw-regex-import-tag is-warn">存在冲突</span>';
        } else {
          tagsHtml += '<span class="aiw-regex-import-tag is-ok">校验通过</span>';
        }

        var patternLine = '/' + r.pattern + '/' + r.flags;
        var replacementSummary = r.replacement === '' ? '(空字符串)' : r.replacement;
        var conflictSummaryText = hasConflict ? formatImportConflictSummary(item) : '';
        var warnSummaryHtml = '';
        if (item.warnings && item.warnings.length > 0) {
          warnSummaryHtml = '<div class="aiw-regex-import-note" style="color:#b45309;">提示：' + escapeHtml(item.warnings.join('；')) + '</div>';
        }

        var controlsHtml = '';
        if (!alreadyCommitted) {
          var canOverwrite = cands.length > 0;
          var targetSelectHtml = '';
          if (dec.resolution === 'overwrite' && canOverwrite) {
            var optHtml = '<option value="">-- 请选择要覆盖的本地规则 --</option>';
            optHtml += cands.map(function(c) {
              var candKindLabel = c.matchKind === 'exact_duplicate'
                ? '完全一致'
                : (c.matchKind === 'same_name_diff_content' ? '同名' : '同行为');
              var selectedAttr = dec.overwriteTargetId === c.id ? ' selected' : '';
              return '<option value="' + escapeHtml(c.id) + '"' + selectedAttr + '>' +
                escapeHtml(c.name) + ' [' + candKindLabel + '] (/' + escapeHtml(String(c.pattern || '').slice(0, 28)) + '/)' +
              '</option>';
            }).join('');
            targetSelectHtml =
              '<select class="aiw-regex-import-select" data-imp-target="' + idx + '"' + (state.committing ? ' disabled' : '') + '>' +
                optHtml +
              '</select>';
          }

          var outcomeNote = '';
          if (dec.resolution === 'skip') {
            outcomeNote = '将跳过此规则（不写入）';
          } else if (dec.resolution === 'overwrite') {
            if (!dec.overwriteTargetId) {
              outcomeNote = '<span style="color:#dc2626;font-weight:600;">请选择要覆盖的本地规则目标</span>';
            } else {
              outcomeNote = '将覆盖选中本地规则（保留原 ID 与顺序，默认设为停用）';
            }
          } else if (actionMeta && actionMeta.action === 'copy') {
            outcomeNote = actionMeta.renamedFromConflict
              ? ('最终将保存为：「' + escapeHtml(actionMeta.finalName) + '」')
              : ('将作为新规则保存：「' + escapeHtml(actionMeta.finalName) + '」');
          }

          controlsHtml =
            '<div class="aiw-regex-import-controls">' +
              '<select class="aiw-regex-import-select" data-imp-res="' + idx + '"' + (state.committing ? ' disabled' : '') + '>' +
                '<option value="copy"' + (dec.resolution === 'copy' ? ' selected' : '') + '>保留副本（默认，新分配 ID）</option>' +
                '<option value="skip"' + (dec.resolution === 'skip' ? ' selected' : '') + '>跳过此条（不导入）</option>' +
                '<option value="overwrite"' + (dec.resolution === 'overwrite' ? ' selected' : '') + (!canOverwrite ? ' disabled' : '') + '>' +
                  (canOverwrite ? '覆盖已有本地规则' : '覆盖已有本地规则（无冲突候选）') +
                '</option>' +
              '</select>' +
              targetSelectHtml +
              '<span class="aiw-regex-import-note">' + outcomeNote + '</span>' +
            '</div>';
        }

        return (
          '<div class="aiw-regex-import-card' + (hasConflict ? ' is-conflict' : '') + '">' +
            '<div class="aiw-regex-import-card-head">' +
              '<div class="aiw-regex-import-name">' + numLabel + ' ' + escapeHtml(r.name) + '</div>' +
              '<div class="aiw-regex-import-tags">' + tagsHtml + '</div>' +
            '</div>' +
            (conflictSummaryText ? '<div class="aiw-regex-import-note" style="color:#b45309;font-weight:500;">冲突说明：' + escapeHtml(conflictSummaryText) + '</div>' : '') +
            '<div class="aiw-regex-import-code"><strong>表达式：</strong>' + escapeHtml(patternLine) + '\n<strong>替换值：</strong>' + escapeHtml(replacementSummary.slice(0, 400)) + (replacementSummary.length > 400 ? ' …' : '') + '</div>' +
            warnSummaryHtml +
            controlsHtml +
          '</div>'
        );
      }).join('');

      var planSummaryLine = '';
      if (plan) {
        planSummaryLine =
          '<div class="aiw-regex-import-note" style="font-weight:600;color:var(--aiw-text);">' +
            '本次将执行：新增 ' + plan.toCreate.length + ' 条、覆盖 ' + plan.toOverwrite.length + ' 条、跳过 ' + plan.toSkip.length + ' 条' +
            (plan.invalidItems.length > 0 ? ('、忽略无效 ' + plan.invalidItems.length + ' 条') : '') +
          '</div>';
      } else if (!planCheck.ok) {
        planSummaryLine =
          '<div class="aiw-regex-import-note" style="color:#dc2626;font-weight:600;">' + escapeHtml(planCheck.error) + '</div>';
      }

      bodyHost.innerHTML =
        '<div class="aiw-regex-import-wrap">' +
          '<div class="aiw-regex-import-meta">' +
            '<div class="aiw-regex-import-meta-item"><span class="aiw-regex-import-meta-label">文件名</span><span class="aiw-regex-import-meta-val">' + escapeHtml(fileName) + ' (' + sizeText + ')</span></div>' +
            '<div class="aiw-regex-import-meta-item"><span class="aiw-regex-import-meta-label">格式 / 版本</span><span class="aiw-regex-import-meta-val">' + escapeHtml(a.format) + ' v' + escapeHtml(String(a.schemaVersion)) + '</span></div>' +
            '<div class="aiw-regex-import-meta-item"><span class="aiw-regex-import-meta-label">文件来源 / 本次目标</span><span class="aiw-regex-import-meta-val">' + srcScopeText + ' → ' + escapeHtml(scopeLabel) + '</span></div>' +
            '<div class="aiw-regex-import-meta-item"><span class="aiw-regex-import-meta-label">规则统计</span><span class="aiw-regex-import-meta-val">共 ' + a.totalCount + ' 条（有效 ' + a.validCount + ' / 无效 ' + a.invalidCount + ' / 冲突 ' + a.conflictCount + '）</span></div>' +
          '</div>' +
          bannersHtml +
          '<div class="aiw-regex-import-opts">' +
            '<label class="aiw-regex-import-chk">' +
              '<input type="checkbox" data-imp-preserve-enabled="true"' + (state.preserveEnabled ? ' checked' : '') + (state.committing ? ' disabled' : '') + '>' +
              '<span>保留文件中的启用状态（默认不启用，取消勾选将以停用状态安全导入）</span>' +
            '</label>' +
            '<label class="aiw-regex-import-chk">' +
              '<input type="checkbox" data-imp-preserve-visible="true"' + (state.preserveVisible ? ' checked' : '') + (state.committing ? ' disabled' : '') + '>' +
              '<span>保留文件中的用户可见状态（默认设为不可见）</span>' +
            '</label>' +
            invalidConfirmHtml +
          '</div>' +
          conflictQuickToolbar +
          '<div class="aiw-regex-import-list">' + cardsHtml + '</div>' +
          planSummaryLine +
        '</div>';

      var newListWrap = bodyHost.querySelector('.aiw-regex-import-list');
      if (newListWrap && prevScrollTop > 0) {
        newListWrap.scrollTop = prevScrollTop;
      }

      if (confirmBtn) {
        var canCommit = !!planCheck.ok && !!plan && (plan.plannedWriteCount > 0 || plan.toSkip.length > 0) && a.validCount > 0 && !state.committing;
        confirmBtn.disabled = !canCommit;
        confirmBtn.style.opacity = canCommit ? '1' : '0.55';
        if (state.committing) {
          confirmBtn.textContent = '正在导入...';
        } else if (state.resultReport && state.resultReport.partialFailure) {
          confirmBtn.textContent = '重试未完成项';
        } else {
          confirmBtn.textContent = '确认导入';
        }
      }
      if (cancelBtn) {
        cancelBtn.disabled = state.committing;
        cancelBtn.textContent = (state.resultReport && state.resultReport.partialFailure) ? '关闭' : '取消';
      }
    }

    modalEl.addEventListener('change', function(e) {
      if (state.committing || state.closed) return;
      var target = e && e.target;
      if (!target) return;

      if (target.hasAttribute('data-imp-preserve-enabled')) {
        state.preserveEnabled = !!target.checked;
        renderModalContent();
        return;
      }
      if (target.hasAttribute('data-imp-preserve-visible')) {
        state.preserveVisible = !!target.checked;
        renderModalContent();
        return;
      }
      if (target.hasAttribute('data-imp-only-valid')) {
        state.importOnlyValid = !!target.checked;
        renderModalContent();
        return;
      }
      if (target.hasAttribute('data-imp-res')) {
        var idx = Number(target.getAttribute('data-imp-res'));
        var nextRes = target.value;
        var item = state.analysis.items.find(function(it) { return it.index === idx; });
        var cands = (item && item.conflict && item.conflict.overwriteCandidates) || [];
        var autoSingleTarget = '';
        if (nextRes === 'overwrite' && cands.length === 1) {
          // 唯一候选时展示预选，但仍允许清空；多候选时留空强制显式选择
          autoSingleTarget = cands[0].id;
        }
        state.decisions[idx] = {
          resolution: nextRes,
          overwriteTargetId: nextRes === 'overwrite' ? autoSingleTarget : ''
        };
        renderModalContent();
        return;
      }
      if (target.hasAttribute('data-imp-target')) {
        var tidx = Number(target.getAttribute('data-imp-target'));
        if (!state.decisions[tidx]) state.decisions[tidx] = { resolution: 'overwrite', overwriteTargetId: '' };
        state.decisions[tidx].overwriteTargetId = target.value || '';
        renderModalContent();
      }
    });

    modalEl.addEventListener('click', function(e) {
      if (state.committing || state.closed) return;
      var btn = e && e.target && e.target.closest ? e.target.closest('[data-imp-batch]') : null;
      if (!btn) return;
      var batchMode = btn.getAttribute('data-imp-batch');
      if (batchMode !== 'copy' && batchMode !== 'skip') return;
      for (var i = 0; i < state.analysis.items.length; i++) {
        var it = state.analysis.items[i];
        if (!it.valid || !it.conflict || !it.conflict.hasConflict) continue;
        if (state.committedIndexes[it.index]) continue;
        state.decisions[it.index] = { resolution: batchMode, overwriteTargetId: '' };
      }
      renderModalContent();
    });

    if (cancelBtn) {
      cancelBtn.onclick = function() {
        if (state.committing) return;
        closeRegexSharedModal(modalEl);
      };
    }

    if (confirmBtn) {
      confirmBtn.onclick = async function() {
        if (state.committing || state.closed) return;
        if (isPageStale()) {
          closeRegexSharedModal(modalEl);
          notifyToast('当前页面或业务已切换，已中止本次导入');
          return;
        }
        var planCheck = computeCurrentPlan();
        if (!planCheck.ok || !planCheck.plan) {
          notifyToast(planCheck.error || '请先完成导入配置');
          return;
        }

        state.committing = true;
        state.staleBanner = '';
        renderModalContent();

        try {
          var res = await transferApi.commitRegexImportPlan(scope, planCheck.plan, {
            committedIndexes: state.committedIndexes,
            shouldAbort: function() {
              return state.closed || isPageStale();
            }
          });
          if (res && res.committedIndexes) {
            state.committedIndexes = res.committedIndexes;
          }

          if (res && res.ok) {
            closeRegexSharedModal(modalEl);
            if (onCommitted) {
              try { await onCommitted(res); } catch (_) {}
            }
            var summaryMsg = '导入完成：新增 ' + res.addedCount + ' 条，覆盖 ' + res.overwrittenCount + ' 条，跳过 ' + res.skippedCount + ' 条';
            if (res.invalidCount > 0) {
              summaryMsg += '，忽略无效 ' + res.invalidCount + ' 条';
            }
            notifyToast(summaryMsg);
            return;
          }

          // 部分失败或写入失败：刷新后台列表，同时保留弹窗展示真实失败条目并防止重入
          state.resultReport = res;
          if (onCommitted && ((res && res.addedCount > 0) || (res && res.overwrittenCount > 0))) {
            try { await onCommitted(res); } catch (_) {}
          }
          notifyToast('导入部分完成：成功 ' + ((res ? res.addedCount + res.overwrittenCount : 0)) + ' 条，失败 ' + (res ? res.failedCount : 0) + ' 条');
        } catch (err) {
          if (err && err.code === 'PLAN_STALE_CONFLICT_CHANGED' && sourcePayload) {
            try {
              var reValidated = transferApi.validateRegexImportPayload(sourcePayload);
              var reAnalyzed = await transferApi.detectRegexImportConflicts(scope, reValidated);
              state.analysis = reAnalyzed;
              initDefaultDecisions(reAnalyzed);
              state.staleBanner = (err.message || '本地规则在确认期间发生变化') + ' 已自动重新检测冲突，请复核后再确认。';
            } catch (refreshErr) {
              state.staleBanner = (err && err.message) || '本地规则在确认期间发生变更，请关闭弹窗后重试';
            }
          } else {
            state.staleBanner = (err && err.message) || '导入规则写入失败';
            notifyToast(state.staleBanner);
          }
        } finally {
          state.committing = false;
          if (!state.closed) {
            renderModalContent();
          }
        }
      };
    }

    renderModalContent();
    return modalEl;
  }


  function mountRegexManagementPage(containerEl, scope) {
    if (!containerEl) return;
    if (typeof containerEl._aiwRegexCleanup === 'function') {
      try { containerEl._aiwRegexCleanup(); } catch (_) {}
    }
    var mountToken = ++_regexMountTokenSeq;
    containerEl._aiwRegexMountToken = mountToken;
    var explicitScope = String(scope || '').trim();
    var hasValidScope = (explicitScope === 'zhiyu' || explicitScope === 'dream');
    var cleanScope = hasValidScope ? explicitScope : 'zhiyu';
    var scopeLabel = cleanScope === 'dream' ? '织梦' : '知屿';

    var isMountStale = function() {
      return !containerEl || containerEl._aiwRegexMountToken !== mountToken || containerEl.isConnected === false;
    };

    var initGlobalCss = (global.AiWorkspaceStorage && typeof global.AiWorkspaceStorage.getRegexGlobalCssSync === 'function')
      ? global.AiWorkspaceStorage.getRegexGlobalCssSync(cleanScope)
      : null;

    var state = {
      rules: [],
      loading: true,
      error: null,
      expanded: {},
      openMenuId: null,
      actionBusy: {},
      exportAllBusy: false,
      batchExportBusy: false,
      batchDeleteBusy: false,
      importBusy: false,
      selectionMode: false,
      selectedRuleIds: new Set(),
      globalCss: {
        enabled: !!(initGlobalCss && initGlobalCss.enabled),
        hasCss: !!(initGlobalCss && typeof initGlobalCss.css === 'string' && initGlobalCss.css.trim().length > 0),
        cssLength: initGlobalCss && typeof initGlobalCss.css === 'string' ? initGlobalCss.css.length : 0,
        revision: initGlobalCss && Number(initGlobalCss.revision) ? Number(initGlobalCss.revision) : 0
      }
    };

    var globalCssChangedUnsub = null;
    if (global.AiWorkspaceStorage && typeof global.AiWorkspaceStorage.onRegexGlobalCssChanged === 'function') {
      globalCssChangedUnsub = global.AiWorkspaceStorage.onRegexGlobalCssChanged(function(evt) {
        if (!evt || evt.scope !== cleanScope || isMountStale()) return;
        loadGlobalCssStatus();
      });
    }

    containerEl._aiwRegexCleanup = function() {
      state.selectionMode = false;
      state.selectedRuleIds.clear();
      if (typeof globalCssChangedUnsub === 'function') {
        try { globalCssChangedUnsub(); } catch (_) {}
        globalCssChangedUnsub = null;
      }
    };

    var requestId = 0;

    async function loadGlobalCssStatus() {
      var stg = global.AiWorkspaceStorage;
      if (!stg || typeof stg.getRegexGlobalCss !== 'function') return;
      try {
        var rec = await stg.getRegexGlobalCss(cleanScope);
        if (isMountStale() || !rec) return;
        state.globalCss = {
          enabled: !!rec.enabled,
          hasCss: !!(typeof rec.css === 'string' && rec.css.trim().length > 0),
          cssLength: typeof rec.css === 'string' ? rec.css.length : 0,
          revision: Number(rec.revision) || 0
        };
        render();
      } catch (_) {}
    }

    function syncSelectionAfterLoad() {
      var validMap = {};
      for (var i = 0; i < state.rules.length; i++) {
        var r = state.rules[i];
        if (r && r.id && (!r.scope || r.scope === cleanScope)) {
          validMap[r.id] = true;
        }
      }
      var nextSet = new Set();
      state.selectedRuleIds.forEach(function(id) {
        if (validMap[id]) nextSet.add(id);
      });
      state.selectedRuleIds = nextSet;
      if (state.rules.length === 0) {
        state.selectionMode = false;
        state.selectedRuleIds.clear();
      }
    }

    function getSelectedOrderedRules() {
      var out = [];
      for (var i = 0; i < state.rules.length; i++) {
        var r = state.rules[i];
        if (r && r.id && state.selectedRuleIds.has(r.id)) {
          out.push(r);
        }
      }
      return out;
    }

    async function loadRules() {
      var currentReq = ++requestId;
      state.loading = true;
      state.error = null;
      render();

      try {
        var list = await (global.AiWorkspaceStorage && typeof global.AiWorkspaceStorage.listRegexRules === 'function'
          ? global.AiWorkspaceStorage.listRegexRules(cleanScope)
          : Promise.resolve([]));
        if (currentReq !== requestId || isMountStale()) return;
        state.rules = Array.isArray(list) ? list : [];
        state.loading = false;
        syncSelectionAfterLoad();
        render();
      } catch (err) {
        if (currentReq !== requestId || isMountStale()) return;
        state.loading = false;
        state.error = (err && err.message) || '加载正则规则失败';
        render();
      }
    }

    function render() {
      if (!containerEl) return;

      var totalCount = state.rules.length;
      var selectedCount = 0;
      if (state.selectionMode && totalCount > 0) {
        for (var sc = 0; sc < state.rules.length; sc++) {
          if (state.selectedRuleIds.has(state.rules[sc].id)) selectedCount++;
        }
      }
      var isBatchBusy = state.batchExportBusy || state.batchDeleteBusy;
      var canEnterSelection = !state.loading && !state.error && totalCount > 0;
      var disableTopSecondary = state.selectionMode || state.exportAllBusy || isBatchBusy;

      var gcss = state.globalCss || { enabled: false, hasCss: false, cssLength: 0 };
      var enabledCount = 0;
      for (var ec = 0; ec < state.rules.length; ec++) {
        if (state.rules[ec] && state.rules[ec].enabled) enabledCount++;
      }

      var gcssStatusText = gcss.hasCss
        ? ('组件共享样式 · ' + (gcss.enabled ? '已启用' : '已停用'))
        : ('组件共享样式 · ' + (gcss.enabled ? '已启用（未配置）' : '未配置'));

      var settingsGroupHtml =
        '<div class="aiw-regex-settings-group">' +
          '<button type="button" class="aiw-regex-setting-row" id="aiw-regex-global-css-entry-' + cleanScope + '" data-regex-action="global-css">' +
            '<div class="aiw-regex-setting-left">' +
              '<span class="aiw-regex-setting-icon"><i class="fa-solid fa-palette"></i></span>' +
              '<div class="aiw-regex-setting-text">' +
                '<div class="aiw-regex-setting-title">全局 CSS</div>' +
                '<div class="aiw-regex-setting-sub">' + escapeHtml(gcssStatusText) + '</div>' +
              '</div>' +
            '</div>' +
            '<i class="fa-solid fa-chevron-right aiw-regex-setting-chevron"></i>' +
          '</button>' +
          '<div class="aiw-regex-group-divider"></div>' +
          '<button type="button" class="aiw-regex-setting-row" id="aiw-regex-combo-btn-' + cleanScope + '" data-regex-action="combined-test"' + ((state.selectionMode || isBatchBusy) ? ' disabled' : '') + '>' +
            '<div class="aiw-regex-setting-left">' +
              '<span class="aiw-regex-setting-icon"><i class="fa-solid fa-layer-group"></i></span>' +
              '<div class="aiw-regex-setting-text">' +
                '<div class="aiw-regex-setting-title">组合测试</div>' +
                '<div class="aiw-regex-setting-sub">测试多条规则的组合效果</div>' +
              '</div>' +
            '</div>' +
            '<i class="fa-solid fa-chevron-right aiw-regex-setting-chevron"></i>' +
          '</button>' +
        '</div>';

      var listHeadHtml =
        '<div class="aiw-regex-list-head">' +
          '<div>' +
            '<div class="aiw-regex-list-title">正则规则</div>' +
            '<div class="aiw-regex-list-count">共 ' + totalCount + ' 条 · ' + enabledCount + ' 条已启用</div>' +
          '</div>' +
          '<button type="button" class="aiw-regex-new-btn" id="aiw-regex-new-btn-' + cleanScope + '" data-regex-action="new"' + ((state.selectionMode || isBatchBusy) ? ' disabled' : '') + '>' +
            '<i class="fa-solid fa-plus" style="font-size:12px;"></i> 新建正则' +
          '</button>' +
        '</div>';

      var actionBarHtml =
        '<div class="aiw-regex-action-bar">' +
          '<input type="file" id="aiw-regex-import-input-' + cleanScope + '" data-regex-import-input="true" accept=".json,application/json" style="display:none;">' +
          '<button type="button" class="aiw-regex-action-btn' + (state.selectionMode ? ' is-active' : '') + '" id="aiw-regex-select-btn-' + cleanScope + '" data-regex-action="toggle-select"' + ((!canEnterSelection && !state.selectionMode) || isBatchBusy ? ' disabled' : '') + '>' +
            '<i class="fa-solid ' + (state.selectionMode ? 'fa-xmark' : 'fa-list-check') + '"></i><span>' + (state.selectionMode ? '取消' : '选择') + '</span>' +
          '</button>' +
          '<button type="button" class="aiw-regex-action-btn" id="aiw-regex-import-btn-' + cleanScope + '" data-regex-action="import"' + ((state.importBusy || state.selectionMode || isBatchBusy) ? ' disabled' : '') + '>' +
            '<i class="fa-solid fa-upload"></i><span>' + (state.importBusy ? '读取中' : '导入') + '</span>' +
          '</button>' +
          '<button type="button" class="aiw-regex-action-btn" id="aiw-regex-export-btn-' + cleanScope + '" data-regex-action="export"' + (disableTopSecondary || totalCount === 0 ? ' disabled' : '') + '>' +
            '<i class="fa-solid fa-download"></i><span>' + (state.exportAllBusy ? '导出中' : '导出') + '</span>' +
          '</button>' +
        '</div>';

      var topBarHtml = '<div class="aiw-regex-home-wrap">' + settingsGroupHtml + listHeadHtml + actionBarHtml;

      if (state.loading) {
        containerEl.innerHTML = topBarHtml +
          '<div class="aiw-regex-empty">' +
            '<i class="fa-solid fa-spinner fa-spin" style="font-size:20px;color:var(--aiw-hint);"></i>' +
            '<div class="aiw-regex-empty-sub">正在加载正则规则...</div>' +
          '</div></div>';
        bindEvents();
        return;
      }

      if (state.error) {
        containerEl.innerHTML = topBarHtml +
          '<div class="aiw-regex-empty" style="border-color:rgba(239,68,68,0.32);">' +
            '<div class="aiw-regex-empty-title" style="color:#dc2626;">加载失败</div>' +
            '<div class="aiw-regex-empty-sub">' + escapeHtml(state.error) + '</div>' +
            '<button type="button" class="aiw-st-btn-primary aiw-st-btn-sm" id="aiw-regex-retry-btn-' + cleanScope + '" data-regex-action="retry" style="margin-top:6px;">重试</button>' +
          '</div></div>';
        bindEvents();
        return;
      }

      if (!totalCount) {
        containerEl.innerHTML = topBarHtml +
          '<div class="aiw-regex-empty">' +
            '<div class="aiw-regex-empty-icon"><i class="fa-solid fa-wand-magic-sparkles"></i></div>' +
            '<div class="aiw-regex-empty-title">暂无正则规则</div>' +
            '<div class="aiw-regex-empty-sub">通过规则实现文本匹配、内容过滤与组件美化</div>' +
          '</div></div>';
        bindEvents();
        return;
      }

      var batchBarHtml = '';
      if (state.selectionMode) {
        var allSelected = totalCount > 0 && selectedCount === totalCount;
        var batchActionsDisabled = selectedCount === 0 || isBatchBusy;
        batchBarHtml =
          '<div class="aiw-regex-batch-bar" data-regex-batch-bar="true">' +
            '<div class="aiw-regex-batch-left">' +
              '<label class="aiw-regex-chk-wrap" data-regex-chk-ignore="true" title="全选或取消全选当前业务全部规则">' +
                '<input type="checkbox" class="aiw-regex-row-chk" data-regex-select-all="true"' + (allSelected ? ' checked' : '') + (isBatchBusy ? ' disabled' : '') + '>' +
                '<span style="font-weight:600;">全选</span>' +
              '</label>' +
              '<span data-regex-selected-summary="true" style="color:var(--aiw-sub);font-variant-numeric:tabular-nums;">已选 <strong>' + selectedCount + '</strong> / ' + totalCount + ' 条</span>' +
            '</div>' +
            '<div class="aiw-regex-batch-right">' +
              '<button type="button" class="aiw-st-btn-secondary aiw-st-btn-sm" data-regex-batch-export="true"' + (batchActionsDisabled ? ' disabled style="opacity:0.5;"' : '') + '>' +
                '<i class="fa-solid fa-download"></i> ' + (state.batchExportBusy ? '导出中...' : ('导出选中 (' + selectedCount + ')')) +
              '</button>' +
              '<button type="button" class="aiw-st-btn-danger aiw-st-btn-sm" data-regex-batch-delete="true"' + (batchActionsDisabled ? ' disabled style="opacity:0.5;"' : '') + '>' +
                '<i class="fa-regular fa-trash-can"></i> ' + (state.batchDeleteBusy ? '删除中...' : ('删除选中 (' + selectedCount + ')')) +
              '</button>' +
            '</div>' +
          '</div>';
      }

      var getRuleTypeLabel = function(rule) {
        if (rule.mode !== 'tool') return '通用模式';
        var cat = rule.category || '';
        if (cat === 'component') return '代码组件';
        if (cat === 'symbol') return '符号匹配';
        if (cat === 'textStyle') return '文本样式';
        if (cat === 'filter') return '内容过滤';
        return '工具模式';
      };

      var cardsHtml = state.rules.map(function(rule, idx) {
        var isExpanded = !state.selectionMode && !!state.expanded[rule.id];
        var isMenuOpen = !state.selectionMode && state.openMenuId === rule.id;
        var isBusy = !!state.actionBusy[rule.id];
        var isSelected = state.selectionMode && state.selectedRuleIds.has(rule.id);
        var summary = '/' + (rule.pattern || '') + '/' + (rule.flags || 'g');
        var visIcon = rule.userVisible ? 'fa-regular fa-eye' : 'fa-regular fa-eye-slash';
        var visTitle = rule.userVisible ? '用户可见（点击设为不可见）' : '用户不可见（点击设为可见）';
        var enableTitle = rule.enabled ? '已启用（点击禁用）' : '已禁用（点击启用）';
        var isFirst = idx === 0;
        var isLast = idx === state.rules.length - 1;
        var typeLabel = getRuleTypeLabel(rule);

        var detailHtml = '';
        if (isExpanded) {
          detailHtml =
            '<div class="aiw-regex-detail-panel" style="margin-top:10px;padding-top:10px;border-top:1px solid var(--aiw-border);display:flex;flex-direction:column;gap:8px;font-size:12.5px;">' +
              (rule.description ? ('<div><strong>备注：</strong>' + escapeHtml(rule.description) + '</div>') : '') +
              '<div><strong>模式：</strong>' + escapeHtml(typeLabel) + '</div>' +
              (rule.target ? ('<div><strong>目标：</strong><code>' + escapeHtml(rule.target) + '</code></div>') : '') +
              '<div><strong>表达式：</strong><div class="aiw-regex-expr-preview" style="margin-top:4px;">' + escapeHtml(summary) + '</div></div>' +
              '<div><strong>替换内容：</strong><div class="aiw-regex-expr-preview" style="margin-top:4px;">' + escapeHtml(rule.replacement || '(空)') + '</div></div>' +
              (function() {
                var aoModList = global.AiWorkspaceRegexAIOutput || null;
                var rawAo = rule.aiOutput && typeof rule.aiOutput === 'object' ? rule.aiOutput : null;
                var hasAoConfigured = Boolean(
                  rawAo && (
                    rawAo.enabled === true ||
                    String(rawAo.template || '').trim() ||
                    String(rawAo.requirements || '').trim() ||
                    String(rawAo.constraints || '').trim() ||
                    String(rawAo.customInstruction || '').trim()
                  )
                );
                if (!hasAoConfigured) {
                  return '<div><strong>AI 输出联动：</strong><span style="color:var(--aiw-hint);">未配置 AI 输出联动</span></div>';
                }
                var aoStatusText = rawAo.enabled ? '已启用' : '已配置（未启用）';
                var aoInstPreview = (aoModList && typeof aoModList.buildLocalInstruction === 'function')
                  ? aoModList.buildLocalInstruction(rule, rawAo)
                  : (rawAo.customInstruction || rawAo.template || '');
                var aoShort = aoInstPreview.length > 90 ? (aoInstPreview.slice(0, 90) + '...') : aoInstPreview;
                return '<div style="display:flex;flex-direction:column;gap:4px;">' +
                  '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;">' +
                    '<span><strong>AI 输出联动：</strong><span style="color:' + (rawAo.enabled ? 'var(--aiw-pink-deep)' : 'var(--aiw-hint)') + ';">' + escapeHtml(aoStatusText) + '</span></span>' +
                    '<div style="display:flex;align-items:center;gap:6px;">' +
                      '<button type="button" class="aiw-st-btn-secondary aiw-st-btn-sm" data-regex-ao-view="' + escapeHtml(rule.id) + '" style="padding:2px 8px;font-size:11.5px;">查看指令</button>' +
                      '<button type="button" class="aiw-st-btn-secondary aiw-st-btn-sm" data-regex-ao-copy="' + escapeHtml(rule.id) + '" style="padding:2px 8px;font-size:11.5px;">复制指令</button>' +
                    '</div>' +
                  '</div>' +
                  (rawAo.template ? ('<div style="font-size:11.5px;color:var(--aiw-hint);">输出结构：<code>' + escapeHtml(String(rawAo.template).replace(/\s+/g, ' ').slice(0, 80)) + '</code></div>') : '') +
                  (aoShort ? ('<div class="aiw-regex-expr-preview" style="font-size:11.5px;">' + escapeHtml(aoShort) + '</div>') : '') +
                '</div>';
              })() +
              '<div style="display:flex;align-items:center;gap:14px;color:var(--aiw-hint);font-size:11.5px;flex-wrap:wrap;">' +
                '<span>创建：' + escapeHtml(String(rule.createdAt || '').slice(0, 19).replace('T', ' ')) + '</span>' +
                '<span>修改：' + escapeHtml(String(rule.updatedAt || '').slice(0, 19).replace('T', ' ')) + '</span>' +
              '</div>' +
            '</div>';
        }

        var moreMenuHtml = '';
        if (isMenuOpen) {
          moreMenuHtml =
            '<div class="aiw-regex-more-menu" data-regex-menu-popover="' + escapeHtml(rule.id) + '">' +
              '<button type="button" class="aiw-regex-more-item" data-regex-edit="' + escapeHtml(rule.id) + '"><i class="fa-regular fa-pen-to-square"></i><span>编辑规则</span></button>' +
              '<button type="button" class="aiw-regex-more-item" data-regex-toggle="' + escapeHtml(rule.id) + '"><i class="fa-regular fa-file-lines"></i><span>' + (isExpanded ? '收起详情' : '查看详情') + '</span></button>' +
              '<button type="button" class="aiw-regex-more-item" data-regex-move-up="' + escapeHtml(rule.id) + '"' + (isFirst ? ' disabled' : '') + '><i class="fa-solid fa-arrow-up"></i><span>上移顺序</span></button>' +
              '<button type="button" class="aiw-regex-more-item" data-regex-move-down="' + escapeHtml(rule.id) + '"' + (isLast ? ' disabled' : '') + '><i class="fa-solid fa-arrow-down"></i><span>下移顺序</span></button>' +
              '<button type="button" class="aiw-regex-more-item" data-regex-export-one="' + escapeHtml(rule.id) + '"><i class="fa-solid fa-download"></i><span>导出此规则</span></button>' +
              '<button type="button" class="aiw-regex-more-item is-danger" data-regex-delete="' + escapeHtml(rule.id) + '"><i class="fa-regular fa-trash-can"></i><span>删除规则</span></button>' +
            '</div>';
        }

        var selectChkHtml = state.selectionMode
          ? (
            '<label class="aiw-regex-chk-wrap" data-regex-chk-ignore="true" aria-label="选择规则 ' + escapeHtml(rule.name) + '">' +
              '<input type="checkbox" class="aiw-regex-row-chk" data-regex-select-id="' + escapeHtml(rule.id) + '"' + (isSelected ? ' checked' : '') + (isBatchBusy ? ' disabled' : '') + '>' +
            '</label>'
          )
          : '';

        var rightControlsHtml = state.selectionMode
          ? (
            '<div class="aiw-regex-row-status-tags">' +
              '<span class="aiw-regex-import-tag' + (rule.enabled ? ' is-ok' : '') + '">' + (rule.enabled ? '已启用' : '已停用') + '</span>' +
            '</div>'
          )
          : (
            '<div class="aiw-regex-rule-right">' +
              '<button type="button" class="aiw-regex-icon-btn' + (!rule.userVisible ? ' is-muted' : '') + '" data-regex-visibility="' + escapeHtml(rule.id) + '" title="' + visTitle + '" aria-label="用户可见性">' +
                '<i class="' + visIcon + '"></i>' +
              '</button>' +
              '<label class="aiw-switch" title="' + enableTitle + '" style="margin:0 2px;">' +
                '<input type="checkbox" data-regex-enable="' + escapeHtml(rule.id) + '"' + (rule.enabled ? ' checked' : '') + '>' +
                '<span class="aiw-switch-track"></span>' +
              '</label>' +
              '<button type="button" class="aiw-regex-icon-btn" data-regex-more="' + escapeHtml(rule.id) + '" title="更多操作" aria-label="更多操作" aria-expanded="' + (isMenuOpen ? 'true' : 'false') + '">' +
                '<i class="fa-solid fa-ellipsis-vertical"></i>' +
              '</button>' +
            '</div>'
          );

        var rowCls = 'aiw-regex-rule-row' + (state.selectionMode ? ' aiw-regex-selectable-row' + (isSelected ? ' is-selected' : '') : '');
        var rowAttr = state.selectionMode ? (' data-regex-select-row="' + escapeHtml(rule.id) + '"') : '';

        return (
          '<div class="' + rowCls + '" style="' + (isBusy ? 'opacity:0.6;pointer-events:none;' : '') + '" data-regex-card-id="' + escapeHtml(rule.id) + '"' + rowAttr + '>' +
            '<div class="aiw-regex-rule-main">' +
              '<div class="aiw-regex-rule-left">' +
                selectChkHtml +
                '<div class="aiw-regex-rule-info"' + (state.selectionMode ? '' : (' data-regex-toggle="' + escapeHtml(rule.id) + '"')) + '>' +
                  '<div class="aiw-regex-rule-name" title="' + escapeHtml(rule.name) + '">' + escapeHtml(rule.name) + '</div>' +
                  '<div class="aiw-regex-rule-pattern" title="' + escapeHtml(summary) + '">' + escapeHtml(summary) + '</div>' +
                  '<div class="aiw-regex-rule-type">' + escapeHtml(typeLabel) + '</div>' +
                '</div>' +
              '</div>' +
              rightControlsHtml +
            '</div>' +
            moreMenuHtml +
            detailHtml +
          '</div>'
        );
      }).join('');

      containerEl.innerHTML = topBarHtml + batchBarHtml + '<div class="aiw-regex-list-card aiw-regex-list">' + cardsHtml + '</div></div>';
      var selectAllChk = containerEl.querySelector('[data-regex-select-all="true"]');
      if (selectAllChk) {
        selectAllChk.indeterminate = selectedCount > 0 && selectedCount < totalCount;
      }
      bindEvents();
    }

    function formatExportSuccessToast(res, isBatch) {
      var prefix = isBatch
        ? ('已触发下载所选 ' + res.ruleCount + ' 条规则')
        : ('已触发下载（共 ' + res.ruleCount + ' 条规则）');
      var notes = [];
      if (res && res.syntaxWarningCount > 0) {
        notes.push('含 ' + res.syntaxWarningCount + ' 条语法异常旧规则已原样保留');
      }
      if (res && res.compatWarningCount > 0) {
        notes.push(res.compatWarningCount + ' 条规则字段超出导入安全上限，重导时将被拦截');
      }
      if (res && res.usesGlobalCssCount > 0 && res.globalCssNotice) {
        notes.push(res.globalCssNotice);
      }
      if (notes.length > 0) {
        return prefix + '（' + notes.join('；') + '）：' + res.filename;
      }
      return prefix + '（请检查浏览器下载栏）：' + res.filename;
    }

    function bindEvents() {
      if (!containerEl) return;

      var selectModeBtn = containerEl.querySelector('[data-regex-action="toggle-select"]');
      if (selectModeBtn) {
        selectModeBtn.onclick = function() {
          if (state.batchExportBusy || state.batchDeleteBusy) return;
          if (!state.selectionMode) {
            if (!state.rules || state.rules.length === 0) {
              notifyToast('当前暂无可选择的正则规则');
              return;
            }
            state.selectionMode = true;
            state.selectedRuleIds.clear();
          } else {
            state.selectionMode = false;
            state.selectedRuleIds.clear();
          }
          render();
        };
      }

      var selectAllChk = containerEl.querySelector('[data-regex-select-all="true"]');
      if (selectAllChk) {
        selectAllChk.onchange = function() {
          if (!state.selectionMode || state.batchExportBusy || state.batchDeleteBusy) return;
          if (selectAllChk.checked) {
            state.rules.forEach(function(r) {
              if (r && r.id && (!r.scope || r.scope === cleanScope)) {
                state.selectedRuleIds.add(r.id);
              }
            });
          } else {
            state.selectedRuleIds.clear();
          }
          render();
        };
      }

      containerEl.querySelectorAll('[data-regex-select-id]').forEach(function(chk) {
        chk.onchange = function() {
          if (!state.selectionMode || state.batchExportBusy || state.batchDeleteBusy) return;
          var rid = chk.getAttribute('data-regex-select-id');
          if (!rid) return;
          if (chk.checked) {
            state.selectedRuleIds.add(rid);
          } else {
            state.selectedRuleIds.delete(rid);
          }
          render();
        };
      });

      containerEl.querySelectorAll('[data-regex-select-row]').forEach(function(rowEl) {
        rowEl.onclick = function(e) {
          if (!state.selectionMode || state.batchExportBusy || state.batchDeleteBusy) return;
          var tgt = e && e.target;
          if (tgt && tgt.closest && tgt.closest('[data-regex-chk-ignore="true"]')) return;
          if (tgt && (tgt.tagName === 'INPUT' || tgt.tagName === 'LABEL' || tgt.tagName === 'BUTTON')) return;
          var rid = rowEl.getAttribute('data-regex-select-row');
          if (!rid) return;
          if (state.selectedRuleIds.has(rid)) {
            state.selectedRuleIds.delete(rid);
          } else {
            state.selectedRuleIds.add(rid);
          }
          render();
        };
      });

      var batchExportBtn = containerEl.querySelector('[data-regex-batch-export="true"]');
      if (batchExportBtn) {
        batchExportBtn.onclick = async function() {
          if (state.batchExportBusy || state.batchDeleteBusy) return;
          if (!hasValidScope) {
            notifyToast('缺少明确的业务作用域，无法执行批量导出');
            return;
          }
          var selectedRules = getSelectedOrderedRules();
          if (selectedRules.length === 0) {
            notifyToast('请先选择要导出的正则规则');
            return;
          }
          var transferApi = global.AiWorkspaceRegexTransfer;
          if (!transferApi || typeof transferApi.exportSelectedRegexRules !== 'function') {
            notifyToast('正则导出模块尚未加载');
            return;
          }
          var taskMountToken = mountToken;
          var targetIdsSnapshot = selectedRules.map(function(r) { return r.id; });
          state.batchExportBusy = true;
          render();
          try {
            var res = await transferApi.exportSelectedRegexRules(explicitScope, targetIdsSnapshot);
            if (isMountStale() || taskMountToken !== containerEl._aiwRegexMountToken) return;
            if (res && res.filename) {
              notifyToast(formatExportSuccessToast(res, true));
            }
          } catch (err) {
            if (!isMountStale() && taskMountToken === containerEl._aiwRegexMountToken) {
              notifyToast((err && err.message) || '批量导出正则规则失败');
              if (err && (err.code === 'SELECTION_OUTDATED' || err.code === 'RULE_NOT_FOUND')) {
                loadRules();
                return;
              }
            }
          } finally {
            state.batchExportBusy = false;
            if (!isMountStale() && taskMountToken === containerEl._aiwRegexMountToken) {
              render();
            }
          }
        };
      }

      var batchDeleteBtn = containerEl.querySelector('[data-regex-batch-delete="true"]');
      if (batchDeleteBtn) {
        batchDeleteBtn.onclick = function() {
          if (state.batchDeleteBusy || state.batchExportBusy) return;
          if (!hasValidScope) {
            notifyToast('缺少明确的业务作用域，无法执行批量删除');
            return;
          }
          var selectedRules = getSelectedOrderedRules();
          if (selectedRules.length === 0) {
            notifyToast('请先选择要删除的正则规则');
            return;
          }
          var transferApi = global.AiWorkspaceRegexTransfer;
          if (!transferApi || typeof transferApi.batchDeleteRegexRules !== 'function') {
            notifyToast('正则批量处理模块尚未加载');
            return;
          }

          var snapshotById = {};
          var targetIds = [];
          for (var si = 0; si < selectedRules.length; si++) {
            var sr = selectedRules[si];
            targetIds.push(sr.id);
            snapshotById[sr.id] = {
              id: sr.id,
              name: sr.name,
              updatedAt: sr.updatedAt || '',
              pattern: sr.pattern || ''
            };
          }

          var modalState = {
            busy: false,
            closed: false,
            report: null
          };

          var listItemsHtml = selectedRules.map(function(sr, idx) {
            var patPreview = '/' + String(sr.pattern || '') + '/' + String(sr.flags || 'g');
            return (
              '<div class="aiw-regex-batch-del-item">' +
                '<div style="font-weight:600;color:var(--aiw-text);">' + (idx + 1) + '. ' + escapeHtml(sr.name) + '</div>' +
                '<div style="font-size:11.5px;color:var(--aiw-hint);font-family:monospace;margin-top:2px;">' + escapeHtml(patPreview.slice(0, 120)) + (patPreview.length > 120 ? ' …' : '') + '</div>' +
              '</div>'
            );
          }).join('');

          var modal = openRegexSharedModal({
            title: '确认批量删除正则规则 · ' + scopeLabel,
            bodyHtml:
              '<div data-bdel-body="true">' +
                '<p class="aiw-st-modal-msg" style="margin:0 0 8px;line-height:1.6;">确定要从「<strong>' + escapeHtml(scopeLabel) + '</strong>」删除以下 <strong>' + selectedRules.length + '</strong> 条正则规则吗？</p>' +
                '<div class="aiw-regex-import-banner is-warn" style="margin-bottom:8px;">' +
                  '删除后不可直接撤销，且会立即从当前业务规则库移除（不会影响另一业务的规则）。如需留存备份，建议先取消并在删除前使用「导出选中」。' +
                '</div>' +
                '<div class="aiw-regex-batch-del-list">' + listItemsHtml + '</div>' +
                '<div data-bdel-feedback="true" style="margin-top:10px;"></div>' +
              '</div>',
            footerHtml:
              '<button type="button" class="aiw-st-btn-secondary aiw-st-btn-sm" data-re-bdel-cancel="true">取消</button>' +
              '<button type="button" class="aiw-st-btn-danger aiw-st-btn-sm" data-re-bdel-confirm="true">确认删除 (' + selectedRules.length + ')</button>',
            onClose: function() {
              modalState.closed = true;
            }
          });

          if (!modal) return;

          var cancelBtn = modal.querySelector('[data-re-bdel-cancel="true"]');
          var confirmBtn = modal.querySelector('[data-re-bdel-confirm="true"]');
          var feedbackHost = modal.querySelector('[data-bdel-feedback="true"]');

          if (cancelBtn) {
            cancelBtn.onclick = function() {
              if (modalState.busy) return;
              closeRegexSharedModal(modal);
            };
          }

          if (confirmBtn) {
            confirmBtn.onclick = async function() {
              if (modalState.busy || modalState.closed) return;
              if (isMountStale()) {
                closeRegexSharedModal(modal);
                notifyToast('当前页面或业务已切换，已取消批量删除');
                return;
              }
              modalState.busy = true;
              state.batchDeleteBusy = true;
              confirmBtn.disabled = true;
              confirmBtn.style.opacity = '0.6';
              confirmBtn.textContent = '删除中...';
              if (cancelBtn) cancelBtn.disabled = true;

              var taskMountToken = mountToken;
              try {
                var remainingTargets = targetIds.filter(function(tid) {
                  return state.selectedRuleIds.has(tid);
                });
                if (remainingTargets.length === 0) {
                  remainingTargets = targetIds.slice();
                }

                var res = await transferApi.batchDeleteRegexRules(explicitScope, remainingTargets, {
                  snapshotById: snapshotById,
                  shouldAbort: function() {
                    return modalState.closed || isMountStale() || taskMountToken !== containerEl._aiwRegexMountToken;
                  }
                });

                if (isMountStale() || taskMountToken !== containerEl._aiwRegexMountToken) {
                  return;
                }

                if (Array.isArray(res.deletedIds)) {
                  res.deletedIds.forEach(function(did) {
                    state.selectedRuleIds.delete(did);
                  });
                }

                if (res.ok) {
                  closeRegexSharedModal(modal);
                  state.batchDeleteBusy = false;
                  state.selectionMode = false;
                  state.selectedRuleIds.clear();
                  notifyToast('批量删除完成：成功删除 ' + res.deletedCount + ' 条正则规则');
                  await loadRules();
                  return;
                }

                // 部分失败或部分中止：保留失败项勾选以便重试，不虚假宣称回滚，后台刷新列表
                modalState.busy = false;
                state.batchDeleteBusy = false;
                if (Array.isArray(res.failedIds)) {
                  res.failedIds.forEach(function(fid) {
                    state.selectedRuleIds.add(fid);
                  });
                }
                if (feedbackHost) {
                  var failListHtml = (res.failedItems || []).map(function(fi) {
                    return '<li>「' + escapeHtml(fi.name || fi.id) + '」：' + escapeHtml(fi.message || '删除失败') + '</li>';
                  }).join('');
                  feedbackHost.innerHTML =
                    '<div class="aiw-regex-import-banner is-danger">' +
                      '<div><strong>部分删除未完成：</strong>实际成功 ' + res.deletedCount + ' 条，失败 ' + res.failedCount + ' 条（浏览器端按条删除，失败规则已在列表中保留勾选，可直接重试）。</div>' +
                      (failListHtml ? '<ul style="margin:6px 0 0 18px;padding:0;">' + failListHtml + '</ul>' : '') +
                    '</div>';
                }
                if (res.failedIds && res.failedIds.length > 0) {
                  confirmBtn.disabled = false;
                  confirmBtn.style.opacity = '1';
                  confirmBtn.textContent = '重试失败项 (' + res.failedIds.length + ')';
                } else {
                  confirmBtn.style.display = 'none';
                }
                if (cancelBtn) {
                  cancelBtn.disabled = false;
                  cancelBtn.textContent = '关闭';
                }
                notifyToast('批量删除部分完成：成功 ' + res.deletedCount + ' 条，失败 ' + res.failedCount + ' 条');
                await loadRules();
              } catch (err) {
                modalState.busy = false;
                state.batchDeleteBusy = false;
                if (isMountStale() || taskMountToken !== containerEl._aiwRegexMountToken) return;
                if (err && err.code === 'DELETE_SELECTION_CHANGED') {
                  closeRegexSharedModal(modal);
                  notifyToast(err.message);
                  await loadRules();
                  return;
                }
                if (feedbackHost) {
                  feedbackHost.innerHTML = '<div class="aiw-regex-import-banner is-danger">' + escapeHtml((err && err.message) || '批量删除失败') + '</div>';
                }
                confirmBtn.disabled = false;
                confirmBtn.style.opacity = '1';
                confirmBtn.textContent = '确认删除';
                if (cancelBtn) cancelBtn.disabled = false;
                notifyToast((err && err.message) || '批量删除正则规则失败');
              }
            };
          }
        };
      }

      var exportBtn = containerEl.querySelector('[data-regex-action="export"]');
      if (exportBtn) {
        exportBtn.onclick = async function() {
          if (state.selectionMode || state.exportAllBusy || state.batchExportBusy || state.batchDeleteBusy) return;
          if (!hasValidScope) {
            notifyToast('缺少明确的业务作用域，无法执行导出');
            return;
          }
          var transferApi = global.AiWorkspaceRegexTransfer;
          if (!transferApi || typeof transferApi.exportAllRegexRules !== 'function') {
            notifyToast('正则导出模块尚未加载');
            return;
          }
          if (!state.loading && Array.isArray(state.rules) && state.rules.length === 0) {
            notifyToast('当前暂无可导出的正则规则');
            return;
          }
          var taskMountToken = mountToken;
          state.exportAllBusy = true;
          render();
          try {
            var res = await transferApi.exportAllRegexRules(explicitScope);
            if (isMountStale() || taskMountToken !== containerEl._aiwRegexMountToken) return;
            if (res && res.filename) {
              notifyToast(formatExportSuccessToast(res, false));
            }
          } catch (err) {
            if (!isMountStale() && taskMountToken === containerEl._aiwRegexMountToken) {
              notifyToast((err && err.message) || '导出正则规则失败');
            }
          } finally {
            state.exportAllBusy = false;
            if (!isMountStale() && taskMountToken === containerEl._aiwRegexMountToken) render();
          }
        };
      }

      containerEl.querySelectorAll('[data-regex-export-one]').forEach(function(btn) {
        btn.onclick = async function() {
          var id = btn.getAttribute('data-regex-export-one');
          if (!id || state.actionBusy[id]) return;
          if (!hasValidScope) {
            notifyToast('缺少明确的业务作用域，无法导出此规则');
            return;
          }
          var transferApi = global.AiWorkspaceRegexTransfer;
          if (!transferApi || typeof transferApi.exportRegexRule !== 'function') {
            notifyToast('正则导出模块尚未加载');
            return;
          }
          state.actionBusy[id] = true;
          btn.disabled = true;
          btn.style.opacity = '0.6';
          try {
            var res = await transferApi.exportRegexRule(explicitScope, id);
            if (res && res.filename) {
              var sNotes = [];
              if (res.syntaxWarningCount > 0) sNotes.push('该规则表达式语法存在异常，已按原样保留');
              if (res.compatWarningCount > 0) sNotes.push('存在超出导入安全上限的字段，重导时将被拦截');
              if (res.usesGlobalCssCount > 0 && res.globalCssNotice) sNotes.push(res.globalCssNotice);
              notifyToast(
                sNotes.length > 0
                  ? ('已触发下载（' + sNotes.join('；') + '）：' + res.filename)
                  : ('已触发文件下载（请检查浏览器下载栏）：' + res.filename)
              );
            }
          } catch (err) {
            notifyToast((err && err.message) || '导出此规则失败');
          } finally {
            state.actionBusy[id] = false;
            btn.disabled = false;
            btn.style.opacity = '1';
          }
        };
      });

      var importBtn = containerEl.querySelector('[data-regex-action="import"]');
      var importInput = containerEl.querySelector('[data-regex-import-input="true"]');
      if (importBtn) {
        importBtn.onclick = function() {
          if (state.importBusy) return;
          if (!hasValidScope) {
            notifyToast('缺少明确的业务作用域，无法执行导入');
            return;
          }
          var transferApi = global.AiWorkspaceRegexTransfer;
          if (
            !transferApi ||
            typeof transferApi.parseRegexImportFile !== 'function' ||
            typeof transferApi.validateRegexImportPayload !== 'function' ||
            typeof transferApi.detectRegexImportConflicts !== 'function'
          ) {
            notifyToast('正则导入模块尚未加载');
            return;
          }
          if (!importInput) {
            notifyToast('文件选择组件尚未就绪');
            return;
          }
          importInput.value = '';
          importInput.click();
        };
      }
      if (importInput) {
        importInput.onchange = async function() {
          var selectedFile = importInput.files && importInput.files[0];
          importInput.value = '';
          if (!selectedFile || state.importBusy) return;
          if (!hasValidScope) {
            notifyToast('缺少明确的业务作用域，无法执行导入');
            return;
          }
          var transferApi = global.AiWorkspaceRegexTransfer;
          if (!transferApi) {
            notifyToast('正则导入模块尚未加载');
            return;
          }
          state.importBusy = true;
          render();
          try {
            var parsed = await transferApi.parseRegexImportFile(selectedFile);
            if (isMountStale()) return;
            var validated = transferApi.validateRegexImportPayload(parsed.payload);
            var analysis = await transferApi.detectRegexImportConflicts(explicitScope, validated);
            if (isMountStale()) return;
            state.importBusy = false;
            render();
            openRegexImportConfirmModal({
              scope: explicitScope,
              fileName: parsed.fileName,
              byteLength: parsed.byteLength,
              analysis: analysis,
              sourcePayload: parsed.payload,
              isPageStale: isMountStale,
              onCommitted: async function() {
                if (!isMountStale()) {
                  await loadRules();
                }
              }
            });
          } catch (err) {
            state.importBusy = false;
            if (!isMountStale()) {
              render();
              notifyToast((err && err.message) || '导入文件解析失败');
            }
          }
        };
      }

      var globalCssEntryBtn = containerEl.querySelector('[data-regex-action="global-css"]');
      if (globalCssEntryBtn) {
        globalCssEntryBtn.onclick = function() {
          if (typeof openGlobalCssEditorModal === 'function') {
            openGlobalCssEditorModal({
              scope: cleanScope,
              onSaved: loadGlobalCssStatus
            });
          } else {
            notifyToast('全局 CSS 编辑器尚未加载');
          }
        };
      }

      var comboTestBtn = containerEl.querySelector('[data-regex-action="combined-test"]');
      if (comboTestBtn) {
        comboTestBtn.onclick = function() {
          if (state.selectionMode || state.batchExportBusy || state.batchDeleteBusy) return;
          if (typeof openCombinedRegexTestModal === 'function') {
            openCombinedRegexTestModal({ scope: cleanScope });
          } else {
            notifyToast('组合测试面板尚未加载');
          }
        };
      }

      var newBtn = containerEl.querySelector('[data-regex-action="new"]');
      if (newBtn) {
        newBtn.onclick = function() {
          if (typeof openSharedRegexEditor === 'function') {
            openSharedRegexEditor({
              scope: cleanScope,
              action: 'create',
              ruleId: null,
              onSaved: loadRules
            });
          } else {
            notifyToast('正则编辑器尚未加载');
          }
        };
      }

      var retryBtn = containerEl.querySelector('[data-regex-action="retry"]');
      if (retryBtn) retryBtn.onclick = function() { loadRules(); };

      containerEl.querySelectorAll('[data-regex-ao-view]').forEach(function(btn) {
        btn.onclick = function() {
          var id = btn.getAttribute('data-regex-ao-view');
          var targetRule = state.rules.find(function(r) { return r.id === id; });
          if (!targetRule || !targetRule.aiOutput) return;
          var aoModV = global.AiWorkspaceRegexAIOutput || null;
          var fullText = (aoModV && typeof aoModV.buildLocalInstruction === 'function')
            ? aoModV.buildLocalInstruction(targetRule, targetRule.aiOutput)
            : (targetRule.aiOutput.customInstruction || targetRule.aiOutput.template || '');
          var modalV = openRegexSharedModal({
            title: 'AI 输出指令 · ' + (targetRule.name || '未命名规则'),
            bodyHtml: '<textarea class="aiw-field-textarea aiw-mono-ta" rows="10" readonly style="width:100%;">' + escapeHtml(fullText) + '</textarea>',
            footerHtml: '<div class="aiw-regex-editor-foot-inner">' +
              '<button type="button" class="aiw-regex-foot-ghost" data-ao-v-close="1">关闭</button>' +
              '<button type="button" class="aiw-regex-foot-primary" data-ao-v-copy="1">复制指令</button>' +
            '</div>'
          });
          if (modalV) {
            var cBtn = modalV.querySelector('[data-ao-v-close="1"]');
            if (cBtn) cBtn.onclick = function() { closeRegexSharedModal(modalV); };
            var cpBtn = modalV.querySelector('[data-ao-v-copy="1"]');
            if (cpBtn) cpBtn.onclick = async function() {
              try {
                if (global.navigator && global.navigator.clipboard && typeof global.navigator.clipboard.writeText === 'function') {
                  await global.navigator.clipboard.writeText(fullText);
                  notifyToast('已复制输出指令');
                }
              } catch (_) { notifyToast('复制失败，请手动复制'); }
            };
          }
        };
      });

      containerEl.querySelectorAll('[data-regex-ao-copy]').forEach(function(btn) {
        btn.onclick = async function() {
          var id = btn.getAttribute('data-regex-ao-copy');
          var targetRule = state.rules.find(function(r) { return r.id === id; });
          if (!targetRule || !targetRule.aiOutput) return;
          var aoModC = global.AiWorkspaceRegexAIOutput || null;
          var fullText = (aoModC && typeof aoModC.buildLocalInstruction === 'function')
            ? aoModC.buildLocalInstruction(targetRule, targetRule.aiOutput)
            : (targetRule.aiOutput.customInstruction || targetRule.aiOutput.template || '');
          try {
            if (global.navigator && global.navigator.clipboard && typeof global.navigator.clipboard.writeText === 'function') {
              await global.navigator.clipboard.writeText(fullText);
              notifyToast('已复制输出指令');
            } else {
              notifyToast('当前环境不支持自动复制，请点「查看指令」手动复制');
            }
          } catch (_) {
            notifyToast('复制失败，请点「查看指令」手动复制');
          }
        };
      });

      containerEl.querySelectorAll('[data-regex-edit]').forEach(function(btn) {
        btn.onclick = function() {
          var id = btn.getAttribute('data-regex-edit');
          if (!id) return;
          state.openMenuId = null;
          if (typeof openSharedRegexEditor === 'function') {
            openSharedRegexEditor({
              scope: cleanScope,
              action: 'edit',
              ruleId: id,
              onSaved: loadRules
            });
          } else {
            notifyToast('正则编辑器尚未加载');
          }
        };
      });

      containerEl.querySelectorAll('[data-regex-more]').forEach(function(btn) {
        btn.onclick = function(e) {
          if (e && e.stopPropagation) e.stopPropagation();
          var id = btn.getAttribute('data-regex-more');
          state.openMenuId = (state.openMenuId === id) ? null : id;
          render();
        };
      });

      containerEl.querySelectorAll('[data-regex-toggle]').forEach(function(btn) {
        btn.onclick = function() {
          var id = btn.getAttribute('data-regex-toggle');
          if (id) {
            state.openMenuId = null;
            state.expanded[id] = !state.expanded[id];
            render();
          }
        };
      });

      containerEl.querySelectorAll('[data-regex-enable]').forEach(function(chk) {
        chk.onchange = async function() {
          var id = chk.getAttribute('data-regex-enable');
          var nextEnabled = chk.checked;
          if (!id) return;
          state.actionBusy[id] = true;
          render();
          try {
            await (global.AiWorkspaceStorage && typeof global.AiWorkspaceStorage.setRegexRuleEnabled === 'function'
              ? global.AiWorkspaceStorage.setRegexRuleEnabled(cleanScope, id, nextEnabled)
              : Promise.reject(new Error('存储服务未就绪')));
            notifyToast(nextEnabled ? '已启用正则规则' : '已禁用正则规则');
            await loadRules();
          } catch (err) {
            notifyToast((err && err.message) || '更新启用状态失败');
            state.actionBusy[id] = false;
            loadRules();
          }
        };
      });

      containerEl.querySelectorAll('[data-regex-visibility]').forEach(function(btn) {
        btn.onclick = async function() {
          var id = btn.getAttribute('data-regex-visibility');
          var rule = state.rules.find(function(r) { return r.id === id; });
          if (!rule) return;
          var nextVis = !rule.userVisible;
          state.actionBusy[id] = true;
          render();
          try {
            await (global.AiWorkspaceStorage && typeof global.AiWorkspaceStorage.setRegexRuleVisibility === 'function'
              ? global.AiWorkspaceStorage.setRegexRuleVisibility(cleanScope, id, nextVis)
              : Promise.reject(new Error('存储服务未就绪')));
            notifyToast(nextVis ? '已设为用户可见' : '已设为用户不可见');
            await loadRules();
          } catch (err) {
            notifyToast((err && err.message) || '更新可见性失败');
            state.actionBusy[id] = false;
            loadRules();
          }
        };
      });

      containerEl.querySelectorAll('[data-regex-move-up]').forEach(function(btn) {
        btn.onclick = async function() {
          var id = btn.getAttribute('data-regex-move-up');
          var idx = state.rules.findIndex(function(r) { return r.id === id; });
          if (idx <= 0) return;
          var ids = state.rules.map(function(r) { return r.id; });
          var tmp = ids[idx];
          ids[idx] = ids[idx - 1];
          ids[idx - 1] = tmp;

          state.actionBusy[id] = true;
          render();
          try {
            await (global.AiWorkspaceStorage && typeof global.AiWorkspaceStorage.reorderRegexRules === 'function'
              ? global.AiWorkspaceStorage.reorderRegexRules(cleanScope, ids)
              : Promise.reject(new Error('存储服务未就绪')));
            notifyToast('已调整规则执行顺序');
            await loadRules();
          } catch (err) {
            notifyToast((err && err.message) || '调整顺序失败');
            state.actionBusy[id] = false;
            loadRules();
          }
        };
      });

      containerEl.querySelectorAll('[data-regex-move-down]').forEach(function(btn) {
        btn.onclick = async function() {
          var id = btn.getAttribute('data-regex-move-down');
          var idx = state.rules.findIndex(function(r) { return r.id === id; });
          if (idx < 0 || idx >= state.rules.length - 1) return;
          var ids = state.rules.map(function(r) { return r.id; });
          var tmp = ids[idx];
          ids[idx] = ids[idx + 1];
          ids[idx + 1] = tmp;

          state.actionBusy[id] = true;
          render();
          try {
            await (global.AiWorkspaceStorage && typeof global.AiWorkspaceStorage.reorderRegexRules === 'function'
              ? global.AiWorkspaceStorage.reorderRegexRules(cleanScope, ids)
              : Promise.reject(new Error('存储服务未就绪')));
            notifyToast('已调整规则执行顺序');
            await loadRules();
          } catch (err) {
            notifyToast((err && err.message) || '调整顺序失败');
            state.actionBusy[id] = false;
            loadRules();
          }
        };
      });

      containerEl.querySelectorAll('[data-regex-delete]').forEach(function(btn) {
        btn.onclick = function() {
          var id = btn.getAttribute('data-regex-delete');
          state.openMenuId = null;
          var rule = state.rules.find(function(r) { return r.id === id; });
          if (!rule) return;

          var modal = openRegexSharedModal({
            title: '删除正则',
            bodyHtml: '<p class="aiw-st-modal-msg" style="margin:0;line-height:1.6;">确定删除「' + escapeHtml(rule.name) + '」吗？删除后无法恢复。</p>',
            footerHtml:
              '<button type="button" class="aiw-st-btn-secondary aiw-st-btn-sm" data-re-del-cancel="true">取消</button>' +
              '<button type="button" class="aiw-st-btn-danger aiw-st-btn-sm" data-re-del-confirm="true">删除</button>'
          });

          if (!modal) return;

          var cancelBtn = modal.querySelector('[data-re-del-cancel="true"]');
          if (cancelBtn) {
            cancelBtn.onclick = function() {
              closeRegexSharedModal(modal);
            };
          }

          var confirmBtn = modal.querySelector('[data-re-del-confirm="true"]');
          if (confirmBtn) {
            confirmBtn.onclick = async function() {
              closeRegexSharedModal(modal);

              state.actionBusy[id] = true;
              render();
              try {
                var ok = await (global.AiWorkspaceStorage && typeof global.AiWorkspaceStorage.deleteRegexRule === 'function'
                  ? global.AiWorkspaceStorage.deleteRegexRule(cleanScope, id)
                  : Promise.reject(new Error('存储服务未就绪')));
                if (ok) {
                  notifyToast('已删除正则规则「' + rule.name + '」');
                } else {
                  notifyToast('删除正则规则失败或规则不存在');
                }
                await loadRules();
              } catch (err) {
                notifyToast((err && err.message) || '删除正则规则失败');
                state.actionBusy[id] = false;
                loadRules();
              }
            };
          }
        };
      });
    }

    loadGlobalCssStatus();
    loadRules();
  }
  global.mountRegexManagementPage = mountRegexManagementPage;

  function renderSharedRegexManagementPageBodyHtml(scope, escapeHtmlFn) {
    return '<div class="aiw-regex-shared-root"></div>';
  }
  global.renderSharedRegexManagementPageBodyHtml = renderSharedRegexManagementPageBodyHtml;

  function renderCurrentView() {
    var layer = getLayer();
    if (!layer) return;
    runZhiyuEditorCleanup();
    var view = _ctx.viewStack[_ctx.viewStack.length - 1] || 'home';

    if (view === 'home') {
      layer.innerHTML = renderSettingsHomeHtml();
      bindSettingsHomeEvents(layer);
    } else if (view === 'custom-api') {
      layer.innerHTML = renderCustomApiHtml();
      bindCustomApiEvents(layer);
    } else if (view === 'personalization') {
      layer.innerHTML = renderPersonalizationHtml();
      bindPersonalizationEvents(layer);
    } else if (view === 'presets') {
      layer.innerHTML = renderPresetsListHtml();
      bindPresetsListEvents(layer);
    } else if (view === 'preset-editor') {
      layer.innerHTML = renderPresetEditorHtml();
      bindPresetEditorEvents(layer);
    } else if (view === 'worldbooks') {
      layer.innerHTML = renderWorldBooksHtml();
      bindWorldBooksEvents(layer);
    } else if (view === 'worldbook-entries') {
      layer.innerHTML = renderWorldBookEntriesHtml();
      bindWorldBookEntriesEvents(layer);
    } else if (view === 'zhiyu-presets') {
      layer.innerHTML = renderZhiyuPresetsCenterHtml();
      bindZhiyuPresetsCenterEvents(layer);
    } else if (view === 'regex') {
      layer.innerHTML = (
        '<div class="aiw-st-topbar">' +
          '<button type="button" class="aiw-circle-btn" id="aiw-st-sub-back" aria-label="返回设置">' +
            '<i class="fa-solid fa-arrow-left"></i>' +
          '</button>' +
          '<div class="aiw-st-topbar-title">正则</div>' +
          '<div class="aiw-st-topbar-spacer"></div>' +
        '</div>' +
        '<div class="aiw-st-scroll" id="aiw-regex-scroll-root"></div>'
      );
      var backBtn = layer.querySelector('#aiw-st-sub-back');
      if (backBtn) {
        backBtn.addEventListener('click', function() {
          _ctx.viewStack.pop();
          renderCurrentView();
        });
      }
      var rootEl = layer.querySelector('#aiw-regex-scroll-root');
      if (rootEl && typeof mountRegexManagementPage === 'function') {
        mountRegexManagementPage(rootEl, 'zhiyu');
      }
    } else if (view === 'zhiyu-preset-detail') {
      layer.innerHTML = renderZhiyuPresetDetailHtml();
      bindZhiyuPresetDetailEvents(layer);
    } else if (view === 'zhiyu-preset-create') {
      layer.innerHTML = renderZhiyuPresetCreateHtml();
      bindZhiyuPresetCreateEvents(layer);
    } else if (view === 'zhiyu-preset-edit-info') {
      layer.innerHTML = renderZhiyuPresetEditInfoHtml();
      bindZhiyuPresetEditInfoEvents(layer);
    } else if (view === 'zhiyu-preset-editor') {
      var zpe = ZPE();
      if (zpe && typeof zpe.renderEditorViewHtml === 'function' && typeof zpe.mountEditorView === 'function') {
        layer.innerHTML = zpe.renderEditorViewHtml({
          presetName: getZhiyuEditorSubtitleName(),
          escapeHtml: escapeHtml
        });
        zpe.mountEditorView(layer, createZhiyuPresetEditorBridge());
      } else {
        layer.innerHTML = renderZhiyuEditorMissingModuleHtml('编辑预设');
      }
    } else if (view === 'zhiyu-preset-module-create') {
      var zpeCreate = ZPE();
      if (zpeCreate && typeof zpeCreate.renderModuleCreateViewHtml === 'function' && typeof zpeCreate.mountModuleCreateView === 'function') {
        layer.innerHTML = zpeCreate.renderModuleCreateViewHtml({
          presetName: getZhiyuEditorSubtitleName(),
          escapeHtml: escapeHtml
        });
        zpeCreate.mountModuleCreateView(layer, createZhiyuPresetEditorBridge());
      } else {
        layer.innerHTML = renderZhiyuEditorMissingModuleHtml('新建提示词模块');
      }
    } else if (view === 'zhiyu-preset-module-edit') {
      var zpeEdit = ZPE();
      if (zpeEdit && typeof zpeEdit.renderModuleEditViewHtml === 'function' && typeof zpeEdit.mountModuleEditView === 'function') {
        layer.innerHTML = zpeEdit.renderModuleEditViewHtml({
          presetName: getZhiyuEditorSubtitleName(),
          escapeHtml: escapeHtml
        });
        zpeEdit.mountModuleEditView(layer, createZhiyuPresetEditorBridge());
      } else {
        layer.innerHTML = renderZhiyuEditorMissingModuleHtml('编辑提示词模块');
      }
    } else if (view === 'zhiyu-preset-module-detail') {
      var zpeModDetail = ZPE();
      if (zpeModDetail && typeof zpeModDetail.renderModuleDetailViewHtml === 'function' && typeof zpeModDetail.mountModuleDetailView === 'function') {
        layer.innerHTML = zpeModDetail.renderModuleDetailViewHtml({
          presetName: getZhiyuEditorSubtitleName(),
          escapeHtml: escapeHtml
        });
        zpeModDetail.mountModuleDetailView(layer, createZhiyuPresetEditorBridge());
      } else {
        layer.innerHTML = renderZhiyuEditorMissingModuleHtml('模块详情');
      }
    } else if (view === 'zhiyu-preset-module-entry-create') {
      var zpeEntryCreate = ZPE();
      if (zpeEntryCreate && typeof zpeEntryCreate.renderEntryCreateViewHtml === 'function' && typeof zpeEntryCreate.mountEntryCreateView === 'function') {
        layer.innerHTML = zpeEntryCreate.renderEntryCreateViewHtml({
          presetName: getZhiyuEditorSubtitleName(),
          escapeHtml: escapeHtml
        });
        zpeEntryCreate.mountEntryCreateView(layer, createZhiyuPresetEditorBridge());
      } else {
        layer.innerHTML = renderZhiyuEditorMissingModuleHtml('添加提示词');
      }
    } else if (view === 'zhiyu-preset-module-entry-detail') {
      var zpeEntryDetail = ZPE();
      if (zpeEntryDetail && typeof zpeEntryDetail.renderEntryDetailViewHtml === 'function' && typeof zpeEntryDetail.mountEntryDetailView === 'function') {
        layer.innerHTML = zpeEntryDetail.renderEntryDetailViewHtml({
          presetName: getZhiyuEditorSubtitleName(),
          escapeHtml: escapeHtml
        });
        zpeEntryDetail.mountEntryDetailView(layer, createZhiyuPresetEditorBridge());
      } else {
        layer.innerHTML = renderZhiyuEditorMissingModuleHtml('提示词详情');
      }
    } else if (view === 'zhiyu-preset-module-entry-edit') {
      var zpeEntryEdit = ZPE();
      if (zpeEntryEdit && typeof zpeEntryEdit.renderEntryEditViewHtml === 'function' && typeof zpeEntryEdit.mountEntryEditView === 'function') {
        layer.innerHTML = zpeEntryEdit.renderEntryEditViewHtml({
          presetName: getZhiyuEditorSubtitleName(),
          escapeHtml: escapeHtml
        });
        zpeEntryEdit.mountEntryEditView(layer, createZhiyuPresetEditorBridge());
      } else {
        layer.innerHTML = renderZhiyuEditorMissingModuleHtml('编辑提示词条目');
      }
    } else if (view === 'zhiyu-preset-module-entry-injection') {
      var zpeEntryInj = ZPE();
      if (zpeEntryInj && typeof zpeEntryInj.renderEntryInjectionViewHtml === 'function' && typeof zpeEntryInj.mountEntryInjectionView === 'function') {
        layer.innerHTML = zpeEntryInj.renderEntryInjectionViewHtml({
          presetName: getZhiyuEditorSubtitleName(),
          escapeHtml: escapeHtml
        });
        zpeEntryInj.mountEntryInjectionView(layer, createZhiyuPresetEditorBridge());
      } else {
        layer.innerHTML = renderZhiyuEditorMissingModuleHtml('注入位置');
      }
    } else if (view === 'zhiyu-preset-module-entry-priority') {
      var zpeEntryPrio = ZPE();
      if (zpeEntryPrio && typeof zpeEntryPrio.renderEntryPriorityViewHtml === 'function' && typeof zpeEntryPrio.mountEntryPriorityView === 'function') {
        layer.innerHTML = zpeEntryPrio.renderEntryPriorityViewHtml({
          presetName: getZhiyuEditorSubtitleName(),
          escapeHtml: escapeHtml
        });
        zpeEntryPrio.mountEntryPriorityView(layer, createZhiyuPresetEditorBridge());
      } else {
        layer.innerHTML = renderZhiyuEditorMissingModuleHtml('规则优先级');
      }
    } else if (view === 'zhiyu-preset-final-preview') {
      var zpeFinalPreview = ZPE();
      if (zpeFinalPreview && typeof zpeFinalPreview.renderFinalPreviewViewHtml === 'function' && typeof zpeFinalPreview.mountFinalPreviewView === 'function') {
        layer.innerHTML = zpeFinalPreview.renderFinalPreviewViewHtml({
          presetName: getZhiyuEditorSubtitleName(),
          escapeHtml: escapeHtml
        });
        zpeFinalPreview.mountFinalPreviewView(layer, createZhiyuPresetEditorBridge());
      } else {
        layer.innerHTML = renderZhiyuEditorMissingModuleHtml('提示词预览');
      }
    } else if (view === 'memory') {
      layer.innerHTML = renderMemoryPageHtml();
      bindMemoryPageEvents(layer);
    } else if (view === 'recent-memory') {
      layer.innerHTML = renderRecentMemoryHtml();
      bindRecentMemoryEvents(layer);
    } else if (view === 'short-summary') {
      layer.innerHTML = renderShortSummaryHtml();
      bindShortSummaryEvents(layer);
    } else if (view === 'long-memory') {
      layer.innerHTML = renderLongMemoryHtml();
      bindLongMemoryEvents(layer);
    } else if (view === 'memory-diagnostics') {
      layer.innerHTML = renderMemoryDiagnosticsHtml();
      bindMemoryDiagnosticsEvents(layer);
    } else if (view === 'favorites') {
      layer.innerHTML = renderFavoritesHtml();
      bindFavoritesEvents(layer);
    } else if (view === 'plugins') {
      layer.innerHTML = renderPluginsHtml();
      bindPluginsEvents(layer);
    } else if (view === 'general') {
      layer.innerHTML = renderGeneralHtml();
      bindGeneralEvents(layer);
    } else if (view === 'injection-panel') {
      renderZhiyuInjectionPanelView(layer);
      return;
    }

    var backHomeBtn = layer.querySelector('#aiw-st-back-home');
    if (backHomeBtn) backHomeBtn.addEventListener('click', closeLayer);

    var subBackBtn = layer.querySelector('#aiw-st-sub-back') || layer.querySelector('[data-st-back]');
    if (subBackBtn) subBackBtn.addEventListener('click', popView);
  }

  function bindSettingsHomeEvents(layer) {
    var editProfileBtn = layer.querySelector('#aiw-st-edit-profile');
    if (editProfileBtn) {
      editProfileBtn.addEventListener('click', openEditProfileModal);
      editProfileBtn.addEventListener('keydown', function(e) {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          openEditProfileModal();
        }
      });
    }

    layer.querySelectorAll('[data-st-nav]').forEach(function(btn) {
      btn.addEventListener('click', function() {
        var target = btn.getAttribute('data-st-nav');
        pushView(target);
      });
    });

    layer.querySelectorAll('[data-st-action]').forEach(function(btn) {
      btn.addEventListener('click', function() {
        var act = btn.getAttribute('data-st-action');
        if (act === 'plugins-entry') {
          if (typeof window.openCustomPluginsPage === 'function') {
            window.openCustomPluginsPage();
            return;
          }
          showCustomModal(
            '插件',
            '<p class="aiw-st-modal-msg">「插件」入口已预留，插件调用与扩展能力将在后续阶段正式接入。</p>',
            '<button type="button" class="aiw-st-btn-primary" id="aiw-placeholder-ok">我知道了</button>'
          );
        }
        var okBtn = layer.querySelector('#aiw-placeholder-ok');
        if (okBtn) okBtn.addEventListener('click', closeModalOverlay);
      });
    });

    var appRow = layer.querySelector('#aiw-st-appearance-row');
    if (appRow) appRow.addEventListener('click', openAppearancePickerModal);

    var accRow = layer.querySelector('#aiw-st-accent-row');
    if (accRow) accRow.addEventListener('click', openAccentPickerModal);
  }

  async function openSettingsCenter(pageEl, initialView, onStateChanged, options) {
    if (!pageEl || !S()) return;
    _ctx.page = pageEl;
    _ctx.onStateChanged = onStateChanged || null;
    _ctx.onNavigateToChatMessage = (options && typeof options.onNavigateToChatMessage === 'function')
      ? options.onNavigateToChatMessage
      : null;
    _ctx.activeChatId = (options && options.activeChatId) || '';
    _ctx.getInjectionPanelConfig = (options && typeof options.getInjectionPanelConfig === 'function')
      ? options.getInjectionPanelConfig
      : null;
    _ctx.injectionPanelTab = 'config';
    _ctx.recentSelectedChatId = _ctx.activeChatId || '';
    _ctx.summarySelectedChatId = _ctx.activeChatId || '';
    _ctx.summaryTimelineExpandedIds = {};
    _ctx.triggerSummaryInFlight = false;
    _ctx.favoritesSearchQuery = '';
    _ctx.favoritesRoleFilter = 'all';
    _ctx.summaryApiPanelOpen = false;
    _ctx.auxApiPanelOpen = false;
    _ctx.zhiyuPromptPresets = [];
    _ctx.zhiyuPromptPresetsStatus = 'idle';
    _ctx.zhiyuPromptPresetsError = '';
    _ctx.zhiyuPromptPresetsEpoch = (_ctx.zhiyuPromptPresetsEpoch || 0) + 1;
    _ctx.zhiyuSelectedPresetId = '';
    _ctx.zhiyuPresetDetail = null;
    _ctx.zhiyuPresetDetailStatus = 'idle';
    _ctx.zhiyuPresetDetailError = '';
    _ctx.zhiyuPresetDetailEpoch = (_ctx.zhiyuPresetDetailEpoch || 0) + 1;
    _ctx.zhiyuPresetActivating = false;
    _ctx.zhiyuPresetActivateError = '';
    _ctx.zhiyuPresetCreateDraft = { name: '', description: '' };
    _ctx.zhiyuPresetCreating = false;
    _ctx.zhiyuPresetCreateEpoch = (_ctx.zhiyuPresetCreateEpoch || 0) + 1;
    _ctx.zhiyuEditInfoPresetId = '';
    _ctx.zhiyuEditInfoPreset = null;
    _ctx.zhiyuEditInfoInitial = { name: '', description: '' };
    _ctx.zhiyuEditInfoDraft = { name: '', description: '' };
    _ctx.zhiyuEditInfoStatus = 'idle';
    _ctx.zhiyuEditInfoError = '';
    _ctx.zhiyuEditInfoSaving = false;
    _ctx.zhiyuEditInfoEpoch = (_ctx.zhiyuEditInfoEpoch || 0) + 1;
    runZhiyuEditorCleanup();
    _ctx.zhiyuEditorPresetId = '';
    _ctx.zhiyuEditorInitialMode = 'simple';
    _ctx.zhiyuEditorModuleId = '';
    _ctx.zhiyuEditorEntryId = '';
    _ctx.zhiyuEditorHighlightEntryId = '';
    _ctx.zhiyuEditorDeletedUndoPayload = null;
    _ctx.zhiyuEditorEpoch = (_ctx.zhiyuEditorEpoch || 0) + 1;
    clearExpiredArchivePreviewState();

    var layer = getLayer();
    if (!layer) {
      layer = document.createElement('div');
      layer.id = 'aiw-settings-layer';
      layer.className = 'aiw-settings-layer';
      pageEl.appendChild(layer);
    }
    layer.hidden = false;

    await refreshAllData();

    _ctx.viewStack = initialView && initialView !== 'home' ? ['home', initialView] : ['home'];
    if (initialView === 'zhiyu-presets') {
      loadZhiyuPromptPresets({ skipInitialRender: true });
    } else if (initialView === 'zhiyu-preset-detail') {
      loadZhiyuPresetDetail(_ctx.zhiyuSelectedPresetId, { skipInitialRender: true });
    }
    renderCurrentView();
    requestAnimationFrame(function() {
      layer.classList.add('open');
    });
  }

  async function refreshMemoryViewsIfOpen() {
    var layer = getLayer();
    if (!layer || !layer.classList.contains('open') || !S()) return;
    var view = _ctx.viewStack[_ctx.viewStack.length - 1] || '';
    var memoryRelatedViews = ['home', 'memory', 'recent-memory', 'short-summary', 'long-memory', 'memory-diagnostics'];
    if (memoryRelatedViews.indexOf(view) === -1) return;

    var results = await Promise.all([
      typeof S().listMemories === 'function' ? S().listMemories() : Promise.resolve([]),
      typeof S().listMemoryTasks === 'function' ? S().listMemoryTasks() : Promise.resolve([]),
      typeof S().listChats === 'function' ? S().listChats() : Promise.resolve([]),
      typeof S().getMemorySettings === 'function' ? S().getMemorySettings() : Promise.resolve(_ctx.memorySettings),
      typeof S().getSummaryApiConfig === 'function' ? S().getSummaryApiConfig() : Promise.resolve(_ctx.summaryApiConfig)
    ]);
    _ctx.memories = results[0] || [];
    _ctx.memoryTasks = results[1] || [];
    _ctx.chats = results[2] || [];
    _ctx.memorySettings = results[3] || _ctx.memorySettings;
    _ctx.summaryApiConfig = results[4] || _ctx.summaryApiConfig;

    if (layer.querySelector('.aiw-st-modal-backdrop')) return;
    if (view === 'short-summary' && _ctx.summaryApiPanelOpen) return;

    if (view === 'memory') {
      var recentBadge = layer.querySelector('#aiw-mem-badge-recent');
      var summaryBadge = layer.querySelector('#aiw-mem-badge-summary');
      var longBadge = layer.querySelector('#aiw-mem-badge-long');
      var diagBadgeEl = layer.querySelector('#aiw-mem-badge-diag');
      if (recentBadge) recentBadge.textContent = getRecentSummaryBadgeText();
      if (summaryBadge) summaryBadge.textContent = getShortSummaryEntryBadgeText();
      if (longBadge) longBadge.textContent = getLongMemoryEntryBadgeText();
      if (diagBadgeEl) {
        var diagInfo = getDiagnosticsEntryBadgeInfo();
        diagBadgeEl.textContent = diagInfo.text;
        diagBadgeEl.classList.toggle('is-warn', !!diagInfo.isWarn);
      }
    } else if (view === 'long-memory') {
      clearExpiredArchivePreviewState();
      var filtered = getFilteredMemories();
      var listEl = layer.querySelector('#aiw-mem-list');
      var countEl = layer.querySelector('#aiw-mem-count-text');
      var clearBtn = layer.querySelector('#aiw-mem-clear-all');
      var previewSlot = layer.querySelector('#aiw-expired-preview-slot');
      if (previewSlot) previewSlot.innerHTML = '';
      if (listEl) {
        listEl.innerHTML = renderMemoryCardsHtml(filtered);
        bindMemoryListItemEvents(layer);
      }
      if (countEl) {
        countEl.textContent = '共 ' + _ctx.memories.length + ' 条长期记忆' + (_ctx.memorySearchQuery ? ('（筛选出 ' + filtered.length + ' 条）') : '');
      }
      if (clearBtn) clearBtn.disabled = !_ctx.memories.length;
    } else {
      clearExpiredArchivePreviewState();
      renderCurrentView();
    }
  }

  global.AiWorkspaceSettings = {
    openSettingsCenter: openSettingsCenter,
    closeSettingsCenter: closeLayer,
    refreshMemoryViewsIfOpen: refreshMemoryViewsIfOpen,
    buildMemoryDecayDiagnostics: buildMemoryDecayDiagnostics,
    renderMemoryCardsHtml: renderMemoryCardsHtml,
    renderRecentRecallDiagnosticsHtml: renderRecentRecallDiagnosticsHtml,
    renderMemoryDiagnosticsHtml: renderMemoryDiagnosticsHtml,
    computeRestoredAutoImportance: computeRestoredAutoImportance,
    openMemoryEditorModal: openMemoryEditorModal
  };
})(window);