// ai-workspace.js — 知屿 (弯弯机 AI 工作空间) 第四阶段：真实流式 AI 对话、历史持久化与预设/模型切换控制器
(function(global) {
  'use strict';

  var PAGE_ID = 'ai-workspace-page';

  // 最小化图标 SVG（极简黑灰线性风格）
  var SVG_MENU_LINES =
    '<svg viewBox="0 0 24 24" aria-hidden="true">' +
      '<line x1="4" y1="8.5" x2="20" y2="8.5"></line>' +
      '<line x1="4" y1="15.5" x2="14.5" y2="15.5"></line>' +
    '</svg>';

  var SVG_VOICE_WAVES =
    '<svg viewBox="0 0 24 24" aria-hidden="true">' +
      '<line x1="5" y1="10" x2="5" y2="14"></line>' +
      '<line x1="9.5" y1="6.5" x2="9.5" y2="17.5"></line>' +
      '<line x1="14.5" y1="8.5" x2="14.5" y2="15.5"></line>' +
      '<line x1="19" y1="10.5" x2="19" y2="13.5"></line>' +
    '</svg>';

  var SVG_ZHIYU_MARK =
    '<svg viewBox="0 0 24 24" aria-hidden="true">' +
      '<path d="M12 2.5C12.7 7.6 16.4 11.3 21.5 12C16.4 12.7 12.7 16.4 12 21.5C11.3 16.4 7.6 12.7 2.5 12C7.6 11.3 11.3 7.6 12 2.5Z"></path>' +
    '</svg>';

  var _state = {
    sidebarOpen: false,
    attachOpen: false,
    moreNavOpen: false,
    deepThinkEnabled: false,
    searchQuery: '',
    chats: [],
    projects: [],
    projectsSectionCollapsed: false,
    expandedProjects: {},
    projectVisibleLimit: {},
    activeProjectHomeId: null,
    activeProjectHomeTab: 'chats',
    activeProjectHomeDocSort: 'time_desc',
    activeChatId: null,
    activeChat: null,
    messages: [],
    selectedModel: '',
    activePreset: null,
    explicitNoPreset: false,
    presets: [],
    worldbooks: [],
    effectiveWorldBooks: [],
    effectiveWorldBooksInfo: null,
    personalization: null,
    effectiveApi: null,
    isStreaming: false,
    abortController: null,
    favorites: [],
    quotedMessage: null,
    pendingAttachments: [],
    translatingMap: {},
    activeTranslationLangMap: {},
    userProfile: {
      name: '我',
      avatar: 'img/ava-00.jpg',
      bio: '本地工作空间'
    },
    appearance: {
      mode: 'system',
      accent: 'pink'
    },
    general: {
      enterToSend: true,
      autoUseDefaultPreset: true,
      showCharCount: true
    },
    defaultPreset: null
  };


  var SIDEBAR_PROJ_UI_KEY = 'wanwan_aiw_sidebar_proj_ui_v1';
  var PROJ_HOME_UI_KEY = 'wanwan_aiw_project_home_ui_v1';

  function loadProjectHomeUiState() {
    try {
      var raw = global.localStorage ? global.localStorage.getItem(PROJ_HOME_UI_KEY) : null;
      if (!raw) return null;
      var parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        if (parsed.tab === 'chats' || parsed.tab === 'sources') {
          _state.activeProjectHomeTab = parsed.tab;
        }
        if (parsed.docSort) {
          _state.activeProjectHomeDocSort = String(parsed.docSort);
        }
        return parsed.projectId ? String(parsed.projectId) : '';
      }
    } catch (_) {}
    return null;
  }

  function saveProjectHomeUiState() {
    try {
      if (!global.localStorage) return;
      global.localStorage.setItem(PROJ_HOME_UI_KEY, JSON.stringify({
        projectId: _state.activeProjectHomeId || '',
        tab: _state.activeProjectHomeTab || 'chats',
        docSort: _state.activeProjectHomeDocSort || 'time_desc'
      }));
    } catch (_) {}
  }

  function loadSidebarProjUiState() {
    try {
      var raw = global.localStorage ? global.localStorage.getItem(SIDEBAR_PROJ_UI_KEY) : null;
      if (!raw) return;
      var parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        _state.projectsSectionCollapsed = !!parsed.collapsed;
        if (parsed.expanded && typeof parsed.expanded === 'object') {
          _state.expandedProjects = parsed.expanded;
        }
      }
    } catch (_) {}
  }

  function saveSidebarProjUiState() {
    try {
      if (!global.localStorage) return;
      global.localStorage.setItem(SIDEBAR_PROJ_UI_KEY, JSON.stringify({
        collapsed: !!_state.projectsSectionCollapsed,
        expanded: _state.expandedProjects || {}
      }));
    } catch (_) {}
  }

  var _mediaQuery = null;
  var _mediaListener = null;

  function S() {
    return global.AiWorkspaceStorage;
  }

  function AI() {
    return global.AiWorkspaceAI;
  }

  function M() {
    return global.AiWorkspaceMemory;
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

    notifyToast('复制失败，请手动长按选择复制');
    return false;
  }

  // ===== 安全 Markdown 与代码块渲染器（防 XSS，支持长文本与流式未闭合代码块） =====
  function sanitizeUrl(rawUrl) {
    var url = String(rawUrl || '').trim();
    if (/^https?:\/\//i.test(url)) return url;
    return '';
  }

  function renderInlineMarkdown(escapedText) {
    var codeTokens = [];
    var text = escapedText.replace(/`([^`\n]+)`/g, function(_, code) {
      var token = '@@AIW_INLINECODE_' + codeTokens.length + '@@';
      codeTokens.push('<code class="aiw-md-inline-code">' + code + '</code>');
      return token;
    });

    text = text.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, function(_, label, rawHref) {
      var unescapedHref = rawHref.replace(/&amp;/g, '&');
      var safeHref = sanitizeUrl(unescapedHref);
      if (!safeHref) return label;
      return '<a class="aiw-md-link" href="' + escapeHtml(safeHref) + '" target="_blank" rel="noopener noreferrer">' + label + '</a>';
    });

    text = text
      .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
      .replace(/__([^_]+)__/g, '<strong>$1</strong>')
      .replace(/~~([^~]+)~~/g, '<del>$1</del>')
      .replace(/(^|[^\*])\*([^*\n]+)\*(?!\*)/g, '$1<em>$2</em>');

    text = text.replace(/@@AIW_INLINECODE_(\d+)@@/g, function(_, idx) {
      return codeTokens[Number(idx)] || '';
    });
    return text;
  }

  function buildCodeBlockHtml(lang, rawCode, blockIndex) {
    var cleanLang = String(lang || '').trim() || 'code';
    var encodedCode = escapeHtml(rawCode);
    return (
      '<div class="aiw-code-block" data-code-idx="' + blockIndex + '">' +
        '<div class="aiw-code-head">' +
          '<span class="aiw-code-lang">' + escapeHtml(cleanLang) + '</span>' +
          '<button type="button" class="aiw-code-copy-btn" data-copy-code="' + escapeHtml(encodeURIComponent(rawCode)) + '">' +
            '<i class="fa-regular fa-copy"></i> 复制' +
          '</button>' +
        '</div>' +
        '<pre class="aiw-code-pre"><code>' + encodedCode + '</code></pre>' +
      '</div>'
    );
  }

  function renderPlainMarkdownBlock(textBlock) {
    var lines = String(textBlock || '').split(/\r?\n/);
    var out = [];
    var i = 0;

    function isTableSeparator(line) {
      return /^\s*\|?(?:\s*:?-+:?\s*\|)+\s*:?-+:?\s*\|?\s*$/.test(line);
    }

    function splitTableCells(line) {
      return line.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map(function(c) {
        return renderInlineMarkdown(escapeHtml(c.trim()));
      });
    }

    while (i < lines.length) {
      var line = lines[i];
      var trimmed = line.trim();

      if (!trimmed) {
        i++;
        continue;
      }

      if (/^(?:-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
        out.push('<hr class="aiw-md-hr">');
        i++;
        continue;
      }

      var hMatch = trimmed.match(/^(#{1,4})\s+(.+)$/);
      if (hMatch) {
        var lvl = hMatch[1].length;
        out.push('<h' + lvl + ' class="aiw-md-h' + lvl + '">' + renderInlineMarkdown(escapeHtml(hMatch[2])) + '</h' + lvl + '>');
        i++;
        continue;
      }

      if (trimmed.charAt(0) === '>' && (trimmed.length === 1 || trimmed.charAt(1) === ' ')) {
        var quoteLines = [];
        while (i < lines.length && lines[i].trim().charAt(0) === '>') {
          quoteLines.push(lines[i].trim().replace(/^>\s?/, ''));
          i++;
        }
        out.push('<blockquote class="aiw-md-quote">' + renderInlineMarkdown(escapeHtml(quoteLines.join('\n'))).replace(/\n/g, '<br>') + '</blockquote>');
        continue;
      }

      // GFM Table
      if (trimmed.indexOf('|') !== -1 && i + 1 < lines.length && isTableSeparator(lines[i + 1])) {
        var headers = splitTableCells(lines[i]);
        i += 2;
        var rowsHtml = [];
        while (i < lines.length && lines[i].trim().indexOf('|') !== -1) {
          var cells = splitTableCells(lines[i]);
          rowsHtml.push('<tr>' + cells.map(function(c) { return '<td>' + c + '</td>'; }).join('') + '</tr>');
          i++;
        }
        out.push(
          '<div class="aiw-md-table-wrap"><table class="aiw-md-table"><thead><tr>' +
          headers.map(function(h) { return '<th>' + h + '</th>'; }).join('') +
          '</tr></thead><tbody>' + rowsHtml.join('') + '</tbody></table></div>'
        );
        continue;
      }

      // Unordered list
      if (/^[-*+]\s+/.test(trimmed)) {
        var ulItems = [];
        while (i < lines.length && /^[-*+]\s+/.test(lines[i].trim())) {
          ulItems.push('<li>' + renderInlineMarkdown(escapeHtml(lines[i].trim().replace(/^[-*+]\s+/, ''))) + '</li>');
          i++;
        }
        out.push('<ul class="aiw-md-list">' + ulItems.join('') + '</ul>');
        continue;
      }

      // Ordered list
      if (/^\d+\.\s+/.test(trimmed)) {
        var olItems = [];
        while (i < lines.length && /^\d+\.\s+/.test(lines[i].trim())) {
          olItems.push('<li>' + renderInlineMarkdown(escapeHtml(lines[i].trim().replace(/^\d+\.\s+/, ''))) + '</li>');
          i++;
        }
        out.push('<ol class="aiw-md-list">' + olItems.join('') + '</ol>');
        continue;
      }

      // Paragraph
      var paraLines = [];
      while (i < lines.length) {
        var cur = lines[i];
        var ct = cur.trim();
        if (!ct || /^(#{1,4})\s+/.test(ct) || /^(?:-{3,}|\*{3,}|_{3,})$/.test(ct) || ct.charAt(0) === '>' || /^[-*+]\s+/.test(ct) || /^\d+\.\s+/.test(ct)) {
          break;
        }
        if (ct.indexOf('|') !== -1 && i + 1 < lines.length && isTableSeparator(lines[i + 1])) {
          break;
        }
        paraLines.push(cur);
        i++;
      }
      if (paraLines.length) {
        out.push('<p class="aiw-md-p">' + renderInlineMarkdown(escapeHtml(paraLines.join('\n'))).replace(/\n/g, '<br>') + '</p>');
      }
    }

    return out.join('');
  }

  function renderMarkdownHtml(markdown) {
    var src = String(markdown == null ? '' : markdown).replace(/\r\n/g, '\n');
    if (!src.trim()) return '';

    var parts = [];
    var codeIndex = 0;
    var fenceRegex = /```([a-zA-Z0-9_+#.-]*)\n([\s\S]*?)```/g;
    var lastIndex = 0;
    var match;

    while ((match = fenceRegex.exec(src)) !== null) {
      if (match.index > lastIndex) {
        parts.push(renderPlainMarkdownBlock(src.slice(lastIndex, match.index)));
      }
      parts.push(buildCodeBlockHtml(match[1], match[2].replace(/\n$/, ''), codeIndex++));
      lastIndex = fenceRegex.lastIndex;
    }

    var tail = src.slice(lastIndex);
    if (tail) {
      // 支持流式输出过程中尚未闭合的代码块
      var openFence = tail.match(/^([\s\S]*?)```([a-zA-Z0-9_+#.-]*)\n([\s\S]*)$/);
      if (openFence) {
        if (openFence[1]) parts.push(renderPlainMarkdownBlock(openFence[1]));
        parts.push(buildCodeBlockHtml(openFence[2], openFence[3], codeIndex++));
      } else {
        parts.push(renderPlainMarkdownBlock(tail));
      }
    }

    return '<div class="aiw-md">' + parts.join('') + '</div>';
  }

  // ===== 外观与主题兼容 =====
  function resolveEffectiveDarkMode(mode) {
    if (mode === 'dark') return true;
    if (mode === 'light') return false;
    var mediaDark = !!(global.matchMedia && global.matchMedia('(prefers-color-scheme: dark)').matches);
    var rootDark = !!(document.documentElement && document.documentElement.classList.contains('theme-dark'));
    return mediaDark || rootDark;
  }

  function applyWorkspaceAppearance(page, appearance) {
    if (!page) return;
    var cfg = appearance || _state.appearance || { mode: 'system', accent: 'pink' };
    var isDark = resolveEffectiveDarkMode(cfg.mode || 'system');
    page.classList.toggle('aiw-theme-dark', isDark);
    page.classList.toggle('aiw-theme-light', !isDark);
    page.setAttribute('data-aiw-mode', cfg.mode || 'system');
    page.setAttribute('data-aiw-accent', cfg.accent || 'pink');
  }

  function detachAppearanceMediaListener() {
    if (_mediaQuery && _mediaListener) {
      try {
        if (_mediaQuery.removeEventListener) _mediaQuery.removeEventListener('change', _mediaListener);
        else if (_mediaQuery.removeListener) _mediaQuery.removeListener(_mediaListener);
      } catch (_) {}
    }
    _mediaQuery = null;
    _mediaListener = null;
  }

  function attachAppearanceMediaListener(page) {
    detachAppearanceMediaListener();
    if (!global.matchMedia) return;
    _mediaQuery = global.matchMedia('(prefers-color-scheme: dark)');
    _mediaListener = function() {
      var curPage = document.getElementById(PAGE_ID);
      if (curPage && _state.appearance && _state.appearance.mode === 'system') {
        applyWorkspaceAppearance(curPage, _state.appearance);
      }
    };
    if (_mediaQuery.addEventListener) _mediaQuery.addEventListener('change', _mediaListener);
    else if (_mediaQuery.addListener) _mediaQuery.addListener(_mediaListener);
  }

  function resolveEffectivePresetForState() {
    if (_state.activeChat) {
      if (_state.activeChat.presetSnapshot) {
        return _state.activeChat.presetSnapshot;
      }
      if (_state.activeChat.presetId) {
        var matched = (_state.presets || []).find(function(p) { return p.id === _state.activeChat.presetId; });
        if (matched) return matched;
      }
      return null;
    }
    if (_state.explicitNoPreset) {
      return null;
    }
    if (_state.activePreset) return _state.activePreset;
    if (_state.general && _state.general.autoUseDefaultPreset === false) {
      return null;
    }
    return _state.defaultPreset || (_state.presets && _state.presets[0]) || null;
  }

  function resolveLatestPresetForWorldBooks() {
    var current = resolveEffectivePresetForState();
    if (!current) return null;
    if (current.id && Array.isArray(_state.presets) && _state.presets.length) {
      var latest = _state.presets.find(function(p) { return p && p.id === current.id; });
      if (latest) return latest;
    }
    return current;
  }

  function syncEffectiveWorldBooksForState() {
    var preset = resolveLatestPresetForWorldBooks();
    var allBooks = Array.isArray(_state.worldbooks) ? _state.worldbooks : [];
    var info;
    if (S() && typeof S().resolveEffectiveWorldBooksFromData === 'function') {
      info = S().resolveEffectiveWorldBooksFromData(preset, allBooks);
    } else {
      info = { books: [], globalBooks: [], presetBooks: [], globalCount: 0, presetCount: 0, effectiveCount: 0 };
    }
    _state.effectiveWorldBooksInfo = info;
    _state.effectiveWorldBooks = info.books || [];
    return info;
  }

  async function refreshEffectiveApi() {
    if (!AI() || typeof AI().resolveEffectiveApiConfig !== 'function') {
      _state.effectiveApi = null;
      return null;
    }
    var chatModel = _state.activeChat && _state.activeChat.model ? _state.activeChat.model : '';
    var resolved = await AI().resolveEffectiveApiConfig({
      overrideModel: _state.selectedModel || '',
      chatModel: chatModel
    });
    _state.effectiveApi = resolved;
    return resolved;
  }

  async function loadWorkspaceState() {
    if (S()) {
      try {
        var results = await Promise.all([
          S().getProfile(),
          S().getAppearance(),
          S().getGeneralSettings(),
          S().getPersonalization(),
          S().listPresets(),
          S().getSelectedModel(),
          S().listChats(),
          typeof S().listWorldBooks === 'function' ? S().listWorldBooks() : Promise.resolve([]),
          typeof S().listFavorites === 'function' ? S().listFavorites() : Promise.resolve([]),
          typeof S().listProjects === 'function' ? S().listProjects() : Promise.resolve([])
        ]);
        _state.userProfile = results[0];
        _state.appearance = results[1];
        _state.general = results[2];
        _state.personalization = results[3];
        _state.presets = results[4] || [];
        _state.selectedModel = results[5] || '';
        _state.chats = results[6] || [];
        _state.worldbooks = results[7] || [];
        _state.favorites = results[8] || [];
        _state.projects = results[9] || [];
        loadSidebarProjUiState();
        _state.defaultPreset = _state.presets.find(function(p) { return p.isDefault; }) || _state.presets[0] || null;
        if (!_state.activePreset && (!_state.general || _state.general.autoUseDefaultPreset !== false)) {
          _state.activePreset = _state.defaultPreset;
        }
        syncEffectiveWorldBooksForState();
        await refreshEffectiveApi();
        return;
      } catch (_) {}
    }
    try {
      if (!global.db || !global.db.characters) return;
      var op = function() {
        return global.db.characters.where('type').equals('user').first();
      };
      var user = typeof global.runWanWanDBRead === 'function'
        ? await global.runWanWanDBRead(op)
        : await op();
      if (user) {
        _state.userProfile = {
          name: String(user.name || user.nick || '我'),
          avatar: String(user.avatar || 'img/ava-00.jpg'),
          bio: '本地工作空间'
        };
      }
    } catch (_) {}
  }

  async function syncSidebarMemoryBadge(page) {
    if (!page || !S() || typeof S().listMemories !== 'function') return;
    var badgeEl = page.querySelector('#aiw-nav-memory-count');
    if (!badgeEl) return;
    try {
      var list = await S().listMemories();
      badgeEl.textContent = list.length ? (list.length + ' 条') : '';
    } catch (_) {}
  }

  function syncSidebarAccountDom(page) {
    if (!page) return;
    var avatarEl = page.querySelector('#aiw-account-avatar');
    var nameEl = page.querySelector('#aiw-account-name');
    var subEl = page.querySelector('#aiw-account-sub');
    if (avatarEl) avatarEl.src = _state.userProfile.avatar || 'img/ava-00.jpg';
    if (nameEl) nameEl.textContent = _state.userProfile.name || '我';
    if (subEl) subEl.textContent = (_state.userProfile.bio || '本地工作空间') + ' · 设置中心';
    syncSidebarMemoryBadge(page);
  }

  function buildPageHtml() {
    return (
      '<div class="aiw-topbar">' +
        '<div class="aiw-topbar-left">' +
          '<button type="button" class="aiw-circle-btn" id="aiw-sidebar-btn" title="打开侧边栏" aria-label="打开侧边栏">' +
            SVG_MENU_LINES +
          '</button>' +
          '<button type="button" class="aiw-circle-btn aiw-topbar-proj-btn" id="aiw-topbar-project-btn" title="返回项目主页" aria-label="返回项目主页" hidden></button>' +
        '</div>' +
        '<div class="aiw-topbar-center">' +
          '<span class="aiw-brand-pill" id="aiw-topbar-title">知屿</span>' +
        '</div>' +
        '<div class="aiw-topbar-right">' +
          '<button type="button" class="aiw-circle-btn" id="aiw-new-chat-btn" title="新对话" aria-label="新对话">' +
            '<i class="fa-regular fa-pen-to-square"></i>' +
          '</button>' +
          '<button type="button" class="aiw-circle-btn" id="aiw-close-btn" title="返回桌面" aria-label="返回桌面">' +
            '<i class="fa-solid fa-xmark"></i>' +
          '</button>' +
        '</div>' +
      '</div>' +

      '<div class="aiw-context-strip" id="aiw-context-strip">' +
        '<button type="button" class="aiw-ctx-pill" id="aiw-ctx-model-btn" title="切换模型">' +
          '<span class="aiw-ctx-dot" id="aiw-ctx-model-dot"></span>' +
          '<span class="aiw-ctx-label" id="aiw-ctx-model-label">加载模型...</span>' +
          '<i class="fa-solid fa-angle-down"></i>' +
        '</button>' +
        '<button type="button" class="aiw-ctx-pill" id="aiw-ctx-preset-btn" title="切换预设角色">' +
          '<i class="fa-solid fa-wand-magic-sparkles"></i>' +
          '<span class="aiw-ctx-label" id="aiw-ctx-preset-label">默认预设</span>' +
          '<i class="fa-solid fa-angle-down"></i>' +
        '</button>' +
      '</div>' +

      '<div class="aiw-library-stage" id="aiw-library-stage" hidden></div>' +
      '<div class="aiw-main" id="aiw-main-scroll">' +
        '<div class="aiw-empty-stage" id="aiw-empty-stage">' +
          '<div class="aiw-empty-mark">' + SVG_ZHIYU_MARK + '</div>' +
          '<div class="aiw-empty-title" id="aiw-empty-title">有什么可以帮你的？</div>' +
          '<div class="aiw-empty-sub" id="aiw-empty-sub"></div>' +
          '<button type="button" class="aiw-empty-api-cta" id="aiw-empty-api-cta" hidden>' +
            '<i class="fa-solid fa-plug"></i> 配置知屿专属 API' +
          '</button>' +
        '</div>' +
        '<div class="aiw-project-home-stage" id="aiw-project-home-stage" hidden></div>' +
        '<div class="aiw-message-list" id="aiw-message-list" hidden></div>' +
      '</div>' +

      '<div class="aiw-composer-wrap">' +
        '<input type="file" id="aiw-chat-attach-input" multiple style="display:none;">' +
        '<div class="aiw-attach-bar" id="aiw-attach-bar" hidden></div>' +
        '<div class="aiw-quote-bar" id="aiw-quote-bar" hidden>' +
          '<div class="aiw-quote-bar-body">' +
            '<div class="aiw-quote-bar-role" id="aiw-quote-bar-role">引用消息</div>' +
            '<div class="aiw-quote-bar-text" id="aiw-quote-bar-text"></div>' +
          '</div>' +
          '<button type="button" class="aiw-quote-bar-close" id="aiw-quote-clear" aria-label="取消引用" title="取消引用">' +
            '<i class="fa-solid fa-xmark"></i>' +
          '</button>' +
        '</div>' +
        '<div class="aiw-mode-chip-bar" id="aiw-mode-chip-bar" hidden>' +
          '<button type="button" class="aiw-mode-chip" id="aiw-chip-deep-think" title="点击取消深入思考">' +
            '<i class="fa-regular fa-lightbulb"></i>' +
            '<span>深入思考</span>' +
            '<i class="fa-solid fa-xmark"></i>' +
          '</button>' +
        '</div>' +
        '<div class="aiw-composer">' +
          '<button type="button" class="aiw-attach-btn" id="aiw-attach-btn" title="添加附件或能力" aria-label="打开附件菜单">' +
            '<i class="fa-solid fa-plus"></i>' +
          '</button>' +
          '<textarea class="aiw-input" id="aiw-input" rows="1" placeholder="问点什么..." aria-label="输入消息"></textarea>' +
          '<div class="aiw-composer-actions">' +
            '<button type="button" class="aiw-mic-btn" id="aiw-mic-btn" title="语音输入" aria-label="语音输入">' +
              '<i class="fa-solid fa-microphone"></i>' +
            '</button>' +
            '<button type="button" class="aiw-send-btn" id="aiw-send-btn" title="发送" aria-label="发送" hidden>' +
              '<i class="fa-solid fa-arrow-up"></i>' +
            '</button>' +
            '<button type="button" class="aiw-stop-btn" id="aiw-stop-btn" title="停止生成" aria-label="停止生成" hidden>' +
              '<i class="fa-solid fa-stop"></i>' +
            '</button>' +
            '<button type="button" class="aiw-voice-btn" id="aiw-voice-btn" title="语音通话" aria-label="语音对话">' +
              SVG_VOICE_WAVES +
            '</button>' +
          '</div>' +
        '</div>' +
      '</div>' +

      '<div class="aiw-sidebar-backdrop" id="aiw-sidebar-backdrop"></div>' +
      '<aside class="aiw-sidebar" id="aiw-sidebar" aria-label="工作空间侧边栏">' +
        '<div class="aiw-sidebar-head">' +
          '<div class="aiw-search-box">' +
            '<i class="fa-solid fa-magnifying-glass"></i>' +
            '<input type="search" class="aiw-search-input" id="aiw-search-input" placeholder="搜索聊天" aria-label="搜索聊天">' +
          '</div>' +
          '<button type="button" class="aiw-sidebar-close-btn" id="aiw-sidebar-close" title="关闭侧边栏" aria-label="关闭侧边栏">' +
            '<i class="fa-solid fa-xmark"></i>' +
          '</button>' +
        '</div>' +

        '<div class="aiw-sidebar-scroll" id="aiw-sidebar-scroll">' +
          '<div class="aiw-nav-group">' +
            '<button type="button" class="aiw-nav-item" data-nav="image">' +
              '<span class="aiw-nav-item-icon"><i class="fa-regular fa-image"></i></span>' +
              '<span class="aiw-nav-item-label">图像</span>' +
            '</button>' +
            '<button type="button" class="aiw-nav-item" data-nav="library">' +
              '<span class="aiw-nav-item-icon"><i class="fa-regular fa-folder-open"></i></span>' +
              '<span class="aiw-nav-item-label">资料库</span>' +
            '</button>' +

            '<button type="button" class="aiw-nav-item" data-nav="dream">' +
              '<span class="aiw-nav-item-icon"><i class="fa-solid fa-wand-magic-sparkles"></i></span>' +
              '<span class="aiw-nav-item-label">织梦</span>' +
            '</button>' +
            '<button type="button" class="aiw-nav-item" data-nav="tasks">' +
              '<span class="aiw-nav-item-icon"><i class="fa-regular fa-clock"></i></span>' +
              '<span class="aiw-nav-item-label">定时任务</span>' +
            '</button>' +
            '<button type="button" class="aiw-nav-item" id="aiw-nav-more-btn">' +
              '<span class="aiw-nav-item-icon"><i class="fa-solid fa-ellipsis"></i></span>' +
              '<span class="aiw-nav-item-label">查看更多</span>' +
              '<span class="aiw-nav-item-tag" id="aiw-nav-more-chevron"><i class="fa-solid fa-angle-down"></i></span>' +
            '</button>' +
            '<div class="aiw-more-panel" id="aiw-more-panel" hidden>' +
              '<button type="button" class="aiw-nav-item" data-nav="plugins">' +
                '<span class="aiw-nav-item-icon"><i class="fa-solid fa-puzzle-piece"></i></span>' +
                '<span class="aiw-nav-item-label">插件扩展</span>' +
              '</button>' +
              '<button type="button" class="aiw-nav-item" data-nav="memory">' +
                '<span class="aiw-nav-item-icon"><i class="fa-regular fa-bookmark"></i></span>' +
                '<span class="aiw-nav-item-label">记忆空间</span>' +
                '<span class="aiw-nav-item-tag" id="aiw-nav-memory-count"></span>' +
              '</button>' +
            '</div>' +
          '</div>' +

          '<div class="aiw-chat-section aiw-sb-projects-section" id="aiw-sb-projects-section">' +
            '<div class="aiw-sb-projects-header">' +
              '<button type="button" class="aiw-sb-projects-toggle" id="aiw-sb-projects-toggle" aria-expanded="true">' +
                '<span>项目</span>' +
                '<i class="fa-solid fa-angle-down aiw-sb-projects-chevron" id="aiw-sb-projects-chevron"></i>' +
              '</button>' +
              '<button type="button" class="aiw-sb-proj-head-btn" id="aiw-sb-projects-manage" title="我的项目 / 管理项目">' +
                '<i class="fa-solid fa-folder-plus"></i>' +
              '</button>' +
            '</div>' +
            '<div class="aiw-sb-projects-list" id="aiw-sb-projects-list"></div>' +
          '</div>' +

          '<div class="aiw-chat-section" id="aiw-pinned-section">' +
            '<div class="aiw-chat-section-title">置顶聊天</div>' +
            '<div class="aiw-chat-list" id="aiw-pinned-list"></div>' +
          '</div>' +

          '<div class="aiw-chat-section" id="aiw-recent-section">' +
            '<div class="aiw-chat-section-title">最近聊天</div>' +
            '<div class="aiw-chat-list" id="aiw-recent-list"></div>' +
          '</div>' +
        '</div>' +

        '<div class="aiw-sidebar-foot">' +
          '<button type="button" class="aiw-account-btn" id="aiw-account-btn">' +
            '<img class="aiw-account-avatar" id="aiw-account-avatar" src="' + escapeHtml(_state.userProfile.avatar) + '" alt="用户头像">' +
            '<div class="aiw-account-info">' +
              '<div class="aiw-account-name" id="aiw-account-name">' + escapeHtml(_state.userProfile.name) + '</div>' +
              '<div class="aiw-account-sub" id="aiw-account-sub">' + escapeHtml((_state.userProfile.bio || '本地工作空间') + ' · 设置中心') + '</div>' +
            '</div>' +
            '<span class="aiw-account-chevron"><i class="fa-solid fa-gear"></i></span>' +
          '</button>' +
        '</div>' +
      '</aside>' +

      '<div class="aiw-attach-backdrop" id="aiw-attach-backdrop"></div>' +
      '<div class="aiw-attach-sheet" id="aiw-attach-sheet" role="dialog" aria-modal="true" aria-label="附件与工具菜单">' +
        '<div class="aiw-sheet-handle"></div>' +
        '<div class="aiw-attach-grid">' +
          '<button type="button" class="aiw-attach-tile" data-attach="camera">' +
            '<i class="fa-solid fa-camera"></i>' +
            '<span>拍照</span>' +
          '</button>' +
          '<button type="button" class="aiw-attach-tile" data-attach="photos">' +
            '<i class="fa-regular fa-image"></i>' +
            '<span>照片</span>' +
          '</button>' +
          '<button type="button" class="aiw-attach-tile" data-attach="files">' +
            '<i class="fa-regular fa-file-lines"></i>' +
            '<span>文件</span>' +
          '</button>' +
        '</div>' +
        '<div class="aiw-attach-rows">' +
          '<button type="button" class="aiw-attach-row" data-attach="plugins">' +
            '<span class="aiw-attach-row-icon"><i class="fa-solid fa-puzzle-piece"></i></span>' +
            '<div class="aiw-attach-row-body">' +
              '<div class="aiw-attach-row-title">插件</div>' +
              '<div class="aiw-attach-row-desc">扩展工具与外部连接能力</div>' +
            '</div>' +
            '<span class="aiw-attach-row-state">未接入</span>' +
          '</button>' +
          '<button type="button" class="aiw-attach-row" id="aiw-attach-deep-think" data-attach="deepThink">' +
            '<span class="aiw-attach-row-icon"><i class="fa-regular fa-lightbulb"></i></span>' +
            '<div class="aiw-attach-row-body">' +
              '<div class="aiw-attach-row-title">深入思考</div>' +
              '<div class="aiw-attach-row-desc">在推理复杂问题时加强分步思考提示</div>' +
            '</div>' +
            '<span class="aiw-attach-row-state" id="aiw-deep-think-state">关闭</span>' +
          '</button>' +
        '</div>' +
      '</div>'
    );
  }

  function closeInlineModal(page) {
    if (!page) return;
    var existing = page.querySelector('.aiw-ws-modal-backdrop');
    if (existing) existing.remove();
  }

  function showInlineModal(page, title, bodyHtml, footerHtml) {
    if (!page) return null;
    closeInlineModal(page);
    var wrap = document.createElement('div');
    wrap.className = 'aiw-ws-modal-backdrop';
    wrap.innerHTML =
      '<div class="aiw-ws-modal" role="dialog" aria-modal="true">' +
        '<div class="aiw-ws-modal-head">' +
          '<div class="aiw-ws-modal-title">' + escapeHtml(title) + '</div>' +
          '<button type="button" class="aiw-ws-modal-close" aria-label="关闭"><i class="fa-solid fa-xmark"></i></button>' +
        '</div>' +
        '<div class="aiw-ws-modal-body">' + bodyHtml + '</div>' +
        (footerHtml ? '<div class="aiw-ws-modal-foot">' + footerHtml + '</div>' : '') +
      '</div>';
    page.appendChild(wrap);
    requestAnimationFrame(function() { wrap.classList.add('open'); });
    wrap.addEventListener('click', function(e) {
      if (e.target === wrap) closeInlineModal(page);
    });
    var closeBtn = wrap.querySelector('.aiw-ws-modal-close');
    if (closeBtn) closeBtn.addEventListener('click', function() { closeInlineModal(page); });
    return wrap;
  }

  var _dreamDraft = {
    selectedPresetId: '',
    ifStorySetting: ''
  };

  var _activeDreamSession = null;

  function abortDreamStreamIfRunning(session) {
    var target = session || _activeDreamSession;
    if (target && target.abortController) {
      try {
        target.abortController.abort();
      } catch (_) {}
      target.abortController = null;
      target.isStreaming = false;
    }
  }

  function closeDreamWeavePage(page) {
    if (!page) return;
    abortDreamStreamIfRunning();
    _activeDreamSession = null;
    var layer = page.querySelector('#aiw-dream-layer');
    if (!layer) return;
    layer.classList.remove('open');
    setTimeout(function() {
      if (layer && !layer.classList.contains('open')) {
        layer.innerHTML = '';
        layer.hidden = true;
      }
    }, 260);
  }

  function resolveDreamPresetRoleInfo(preset) {
    var p = preset && typeof preset === 'object' ? preset : {};
    var presetId = String(p.id || '').trim();
    var roleName = String(p.name || '未命名角色').trim() || '未命名角色';
    var avatarHtml = '<i class="fa-regular fa-face-smile"></i>';
    if (p.avatarType === 'image' && p.avatarValue) {
      avatarHtml = '<img class="aiw-picker-avatar-img" src="' + escapeHtml(p.avatarValue) + '" alt="' + escapeHtml(roleName) + '">';
    } else if (p.avatarValue) {
      avatarHtml = '<i class="' + escapeHtml(p.avatarValue) + '"></i>';
    }
    var rawDesc = String(p.description || '').trim();
    var rawPrompt = String(p.systemPrompt || '').trim();
    var replyStyle = String(p.replyStyle || '').trim();
    var detailLevel = String(p.detailLevel || '').trim();
    var desc = rawDesc;
    if (!desc && rawPrompt) {
      var promptFirstLine = rawPrompt.replace(/\s+/g, ' ').trim();
      desc = promptFirstLine.length > 64 ? (promptFirstLine.slice(0, 64) + '…') : promptFirstLine;
    }
    if (!desc) {
      var styleMeta = [replyStyle, detailLevel ? ('详略：' + detailLevel) : ''].filter(Boolean).join(' · ');
      desc = styleMeta || '知屿角色预设';
    }
    var snapshot = null;
    if (preset && typeof preset === 'object') {
      snapshot = JSON.parse(JSON.stringify(preset));
      snapshot.name = roleName;
    }
    return {
      presetId: presetId,
      title: roleName,
      roleName: roleName,
      avatarHtml: avatarHtml,
      desc: desc,
      description: rawDesc,
      systemPrompt: rawPrompt,
      replyStyle: replyStyle,
      detailLevel: detailLevel,
      isDefault: !!p.isDefault,
      preset: snapshot,
      presetSnapshot: snapshot
    };
  }

  function formatDreamStoryNumber(num) {
    var n = Number(num) || 1;
    var str = String(n);
    while (str.length < 4) {
      str = '0' + str;
    }
    return '#' + str;
  }

  function normalizeLocalDreamAppearanceConfig(raw) {
    if (S() && typeof S().normalizeLocalDreamAppearanceConfig === 'function') {
      return S().normalizeLocalDreamAppearanceConfig(raw);
    }
    var src = raw && typeof raw === 'object' ? raw : {};
    var userBubbleColor = String((src.userBubbleColor !== undefined ? src.userBubbleColor : src.bubbleBgUser) || '').trim();
    var userTextColor = String((src.userTextColor !== undefined ? src.userTextColor : src.bubbleColorUser) || '').trim();
    var aiBubbleColor = String((src.aiBubbleColor !== undefined ? src.aiBubbleColor : (src.bubbleBgAssistant !== undefined ? src.bubbleBgAssistant : src.bubbleBgAsst)) || '').trim();
    var aiTextColor = String((src.aiTextColor !== undefined ? src.aiTextColor : (src.bubbleColorAssistant !== undefined ? src.bubbleColorAssistant : src.bubbleColorAsst)) || '').trim();
    var rawFontSize = src.fontSize !== undefined && src.fontSize !== null ? String(src.fontSize).trim() : '';
    var fontSize = '';
    if (rawFontSize) {
      if (/^\d+(\.\d+)?$/.test(rawFontSize)) {
        var numFs = Math.max(12, Math.min(24, parseFloat(rawFontSize)));
        fontSize = numFs + 'px';
      } else {
        var pxMatch = rawFontSize.match(/^(\d+(?:\.\d+)?)px$/i);
        if (pxMatch) {
          var pxVal = Math.max(12, Math.min(24, parseFloat(pxMatch[1])));
          fontSize = pxVal + 'px';
        } else if (/^\d+(\.\d+)?(rem|em|%)$/i.test(rawFontSize)) {
          fontSize = rawFontSize;
        }
      }
    }
    var rawFontSourceType = String(src.fontSourceType || '').trim().toLowerCase();
    var fontSourceType = (rawFontSourceType === 'upload' || rawFontSourceType === 'url') ? rawFontSourceType : '';
    var fontName = String(src.fontName || '').trim();
    var fontAssetId = String(src.fontAssetId || '').trim();
    var fontUrl = String(src.fontUrl || '').trim();
    var fontFormat = String(src.fontFormat || '').trim().toLowerCase();
    if (['truetype', 'opentype', 'woff', 'woff2'].indexOf(fontFormat) === -1) {
      fontFormat = '';
    }
    var fontFamily = String(src.fontFamily || '').trim();
    if (!fontSourceType) {
      if (fontAssetId) fontSourceType = 'upload';
      else if (fontUrl) fontSourceType = 'url';
    }
    if (fontSourceType === 'upload' && !fontAssetId) {
      fontSourceType = '';
      fontName = '';
      fontFamily = '';
    } else if (fontSourceType === 'url' && !fontUrl) {
      fontSourceType = '';
      fontName = '';
      fontFamily = '';
    }
    var showAvatars = src.showAvatars === true;
    var rawUserAvatarSourceType = String(src.userAvatarSourceType || '').trim().toLowerCase();
    var userAvatarSourceType = (rawUserAvatarSourceType === 'upload' || rawUserAvatarSourceType === 'url') ? rawUserAvatarSourceType : '';
    var userAvatarAssetId = String(src.userAvatarAssetId || '').trim();
    var userAvatarUrl = String(src.userAvatarUrl || '').trim();
    var userAvatarName = String(src.userAvatarName || '').trim();
    if (!userAvatarSourceType) {
      if (userAvatarAssetId) userAvatarSourceType = 'upload';
      else if (userAvatarUrl) userAvatarSourceType = 'url';
    }
    if (userAvatarSourceType === 'upload' && !userAvatarAssetId) {
      userAvatarSourceType = '';
      userAvatarName = '';
    } else if (userAvatarSourceType === 'url' && !userAvatarUrl) {
      userAvatarSourceType = '';
      userAvatarName = '';
    }

    var rawAiAvatarSourceType = String(src.aiAvatarSourceType || '').trim().toLowerCase();
    var aiAvatarSourceType = (rawAiAvatarSourceType === 'upload' || rawAiAvatarSourceType === 'url') ? rawAiAvatarSourceType : '';
    var aiAvatarAssetId = String(src.aiAvatarAssetId || '').trim();
    var aiAvatarUrl = String(src.aiAvatarUrl || '').trim();
    var aiAvatarName = String(src.aiAvatarName || '').trim();
    if (!aiAvatarSourceType) {
      if (aiAvatarAssetId) aiAvatarSourceType = 'upload';
      else if (aiAvatarUrl) aiAvatarSourceType = 'url';
    }
    if (aiAvatarSourceType === 'upload' && !aiAvatarAssetId) {
      aiAvatarSourceType = '';
      aiAvatarName = '';
    } else if (aiAvatarSourceType === 'url' && !aiAvatarUrl) {
      aiAvatarSourceType = '';
      aiAvatarName = '';
    }

    var userBubbleAssetId = String(src.userBubbleAssetId || '').trim();
    var userBubbleAssetName = String(src.userBubbleAssetName || '').trim();
    var userBubbleAssetSize = Number(src.userBubbleAssetSize) || 0;
    var userBubbleAssetWidth = userBubbleAssetId ? Math.max(0, Math.round(Number(src.userBubbleAssetWidth) || 0)) : 0;
    var userBubbleAssetHeight = userBubbleAssetId ? Math.max(0, Math.round(Number(src.userBubbleAssetHeight) || 0)) : 0;
    var userBubbleOriginalAssetId = userBubbleAssetId
      ? (String(src.userBubbleOriginalAssetId || '').trim() || userBubbleAssetId)
      : '';
    var userBubbleOriginalWidth = userBubbleOriginalAssetId
      ? (Math.max(0, Math.round(Number(src.userBubbleOriginalWidth) || 0)) || userBubbleAssetWidth)
      : 0;
    var userBubbleOriginalHeight = userBubbleOriginalAssetId
      ? (Math.max(0, Math.round(Number(src.userBubbleOriginalHeight) || 0)) || userBubbleAssetHeight)
      : 0;
    var aiBubbleAssetId = String(src.aiBubbleAssetId || '').trim();
    var aiBubbleAssetName = String(src.aiBubbleAssetName || '').trim();
    var aiBubbleAssetSize = Number(src.aiBubbleAssetSize) || 0;
    var aiBubbleAssetWidth = aiBubbleAssetId ? Math.max(0, Math.round(Number(src.aiBubbleAssetWidth) || 0)) : 0;
    var aiBubbleAssetHeight = aiBubbleAssetId ? Math.max(0, Math.round(Number(src.aiBubbleAssetHeight) || 0)) : 0;
    var aiBubbleOriginalAssetId = aiBubbleAssetId
      ? (String(src.aiBubbleOriginalAssetId || '').trim() || aiBubbleAssetId)
      : '';
    var aiBubbleOriginalWidth = aiBubbleOriginalAssetId
      ? (Math.max(0, Math.round(Number(src.aiBubbleOriginalWidth) || 0)) || aiBubbleAssetWidth)
      : 0;
    var aiBubbleOriginalHeight = aiBubbleOriginalAssetId
      ? (Math.max(0, Math.round(Number(src.aiBubbleOriginalHeight) || 0)) || aiBubbleAssetHeight)
      : 0;

    return {
      themeId: String(src.themeId || 'default').trim(),
      themeName: String(src.themeName || '默认主题').trim(),
      backgroundColor: String(src.backgroundColor || '').trim(),
      backgroundImage: String(src.backgroundImage || '').trim(),
      backgroundImageAssetId: String(src.backgroundImageAssetId || '').trim(),
      backgroundImageName: String(src.backgroundImageName || '').trim(),
      bgOpacity: (src.bgOpacity !== undefined && src.bgOpacity !== null && src.bgOpacity !== '' && Number.isFinite(Number(src.bgOpacity)))
        ? Math.max(0, Math.min(1, Number(src.bgOpacity)))
        : 1,
      bgDisplayMode: (src.bgDisplayMode === 'contain' || src.bgDisplayMode === 'repeat' || src.bgDisplayMode === 'center')
        ? src.bgDisplayMode
        : 'cover',
      fontSourceType: fontSourceType,
      fontName: fontName,
      fontAssetId: fontAssetId,
      fontUrl: fontUrl,
      fontFormat: fontFormat,
      fontFamily: fontFamily,
      fontSize: fontSize,
      userBubbleColor: userBubbleColor,
      bubbleBgUser: userBubbleColor,
      userTextColor: userTextColor,
      bubbleColorUser: userTextColor,
      aiBubbleColor: aiBubbleColor,
      bubbleBgAssistant: aiBubbleColor,
      aiTextColor: aiTextColor,
      bubbleColorAssistant: aiTextColor,
      bubbleRadius: String(src.bubbleRadius || '14px').trim(),
      bubbleShape: String(src.bubbleShape || 'tail').trim(),
      bubblePadding: String(src.bubblePadding || '12px 15px').trim(),
      bubbleMaxWidth: String(src.bubbleMaxWidth || '86%').trim(),
      avatarShape: String(src.avatarShape || 'circle').trim(),
      avatarSize: String(src.avatarSize || '36px').trim(),
      showAvatars: showAvatars,
      userAvatarSourceType: userAvatarSourceType,
      userAvatarAssetId: userAvatarAssetId,
      userAvatarUrl: userAvatarUrl,
      userAvatarName: userAvatarName,
      aiAvatarSourceType: aiAvatarSourceType,
      aiAvatarAssetId: aiAvatarAssetId,
      aiAvatarUrl: aiAvatarUrl,
      aiAvatarName: aiAvatarName,
      messageSpacing: String(src.messageSpacing || '14px').trim(),
      layoutMode: String(src.layoutMode || 'standard').trim(),
      showStatusBar: src.showStatusBar !== false,
      showInfoCard: src.showInfoCard !== false,
      nineSliceEnabled: src.nineSliceEnabled === true || src.nineSliceEnabled === 'true',
      nineSliceActiveTab: String(src.nineSliceActiveTab || 'user').trim().toLowerCase() === 'ai' ? 'ai' : 'user',
      userBubbleAssetId: userBubbleAssetId,
      userBubbleAssetName: userBubbleAssetName,
      userBubbleAssetSize: userBubbleAssetSize,
      userBubbleAssetWidth: userBubbleAssetWidth,
      userBubbleAssetHeight: userBubbleAssetHeight,
      userBubbleOriginalAssetId: userBubbleOriginalAssetId,
      userBubbleOriginalWidth: userBubbleOriginalWidth,
      userBubbleOriginalHeight: userBubbleOriginalHeight,
      userBubbleCropRect: normalizeDreamBubbleCropRect(src.userBubbleCropRect, !!userBubbleAssetId, userBubbleOriginalWidth, userBubbleOriginalHeight),
      userBubbleSlice: normalizeDreamBubbleSlice(src.userBubbleSlice, !!userBubbleAssetId, userBubbleAssetWidth, userBubbleAssetHeight),
      userBubblePadding: normalizeDreamBubblePadding(src.userBubblePadding),
      aiBubbleAssetId: aiBubbleAssetId,
      aiBubbleAssetName: aiBubbleAssetName,
      aiBubbleAssetSize: aiBubbleAssetSize,
      aiBubbleAssetWidth: aiBubbleAssetWidth,
      aiBubbleAssetHeight: aiBubbleAssetHeight,
      aiBubbleOriginalAssetId: aiBubbleOriginalAssetId,
      aiBubbleOriginalWidth: aiBubbleOriginalWidth,
      aiBubbleOriginalHeight: aiBubbleOriginalHeight,
      aiBubbleCropRect: normalizeDreamBubbleCropRect(src.aiBubbleCropRect, !!aiBubbleAssetId, aiBubbleOriginalWidth, aiBubbleOriginalHeight),
      aiBubbleSlice: normalizeDreamBubbleSlice(src.aiBubbleSlice, !!aiBubbleAssetId, aiBubbleAssetWidth, aiBubbleAssetHeight),
      aiBubblePadding: normalizeDreamBubblePadding(src.aiBubblePadding),
      customCss: sanitizeDreamCustomCssText(src.customCss)
    };
  }

  function clampDreamNineSlice(rawSlice, width, height, changedEdge) {
    var w = Math.max(0, Math.round(Number(width) || 0));
    var h = Math.max(0, Math.round(Number(height) || 0));
    var src = rawSlice && typeof rawSlice === 'object' ? rawSlice : {};
    var left = Math.max(0, Math.round(Number(src.left) || 0));
    var right = Math.max(0, Math.round(Number(src.right) || 0));
    var top = Math.max(0, Math.round(Number(src.top) || 0));
    var bottom = Math.max(0, Math.round(Number(src.bottom) || 0));

    if (w > 0) {
      var maxH = Math.max(0, w - 1);
      if (changedEdge === 'left') {
        right = Math.min(right, maxH);
        left = Math.min(left, Math.max(0, maxH - right));
      } else if (changedEdge === 'right') {
        left = Math.min(left, maxH);
        right = Math.min(right, Math.max(0, maxH - left));
      } else {
        left = Math.min(left, maxH);
        right = Math.min(right, maxH);
        if (left + right > maxH) {
          var exX = left + right - maxH;
          var halfX = Math.floor(exX / 2);
          left = Math.max(0, left - halfX);
          right = Math.max(0, right - (exX - halfX));
          if (left + right > maxH) right = Math.max(0, maxH - left);
        }
      }
    }

    if (h > 0) {
      var maxV = Math.max(0, h - 1);
      if (changedEdge === 'top') {
        bottom = Math.min(bottom, maxV);
        top = Math.min(top, Math.max(0, maxV - bottom));
      } else if (changedEdge === 'bottom') {
        top = Math.min(top, maxV);
        bottom = Math.min(bottom, Math.max(0, maxV - top));
      } else {
        top = Math.min(top, maxV);
        bottom = Math.min(bottom, maxV);
        if (top + bottom > maxV) {
          var exY = top + bottom - maxV;
          var halfY = Math.floor(exY / 2);
          top = Math.max(0, top - halfY);
          bottom = Math.max(0, bottom - (exY - halfY));
          if (top + bottom > maxV) bottom = Math.max(0, maxV - top);
        }
      }
    }

    return { left: left, right: right, top: top, bottom: bottom };
  }

  function computeDefaultDreamNineSlice(width, height) {
    var w = Math.max(0, Math.round(Number(width) || 0));
    var h = Math.max(0, Math.round(Number(height) || 0));
    return clampDreamNineSlice({
      left: Math.round(w * 0.25),
      right: Math.round(w * 0.25),
      top: Math.round(h * 0.25),
      bottom: Math.round(h * 0.25)
    }, w, h);
  }

  function normalizeDreamBubbleSlice(rawSlice, hasAsset, width, height) {
    if (!hasAsset || !rawSlice || typeof rawSlice !== 'object') return null;
    var lRaw = Number(rawSlice.left);
    var rRaw = Number(rawSlice.right);
    var tRaw = Number(rawSlice.top);
    var bRaw = Number(rawSlice.bottom);
    if (!Number.isFinite(lRaw) || !Number.isFinite(rRaw) || !Number.isFinite(tRaw) || !Number.isFinite(bRaw)) {
      return null;
    }
    return clampDreamNineSlice({ left: lRaw, right: rRaw, top: tRaw, bottom: bRaw }, width, height);
  }

  var DREAM_BUBBLE_PADDING_DEFAULTS = { top: 16, bottom: 16, left: 20, right: 20 };
  var DREAM_BUBBLE_PADDING_MIN = 0;
  var DREAM_BUBBLE_PADDING_MAX = 80;
  var DREAM_BUBBLE_MIN_CROP_PX = 12;

  function normalizeDreamBubbleCropRect(rawRect, hasAsset, origW, origH) {
    if (!hasAsset || !rawRect || typeof rawRect !== 'object') return null;
    var xRaw = Number(rawRect.x);
    var yRaw = Number(rawRect.y);
    var wRaw = Number(rawRect.width);
    var hRaw = Number(rawRect.height);
    if (!Number.isFinite(xRaw) || !Number.isFinite(yRaw) || !Number.isFinite(wRaw) || !Number.isFinite(hRaw)) {
      return null;
    }
    var x = Math.max(0, Math.round(xRaw));
    var y = Math.max(0, Math.round(yRaw));
    var w = Math.round(wRaw);
    var h = Math.round(hRaw);
    if (w < 1 || h < 1) return null;
    var nw = Math.max(0, Math.round(Number(origW) || 0));
    var nh = Math.max(0, Math.round(Number(origH) || 0));
    if (nw > 0) {
      if (x >= nw) return null;
      w = Math.min(w, nw - x);
    }
    if (nh > 0) {
      if (y >= nh) return null;
      h = Math.min(h, nh - y);
    }
    if (w < 1 || h < 1) return null;
    return { x: x, y: y, width: w, height: h };
  }

  function isDreamCropFullOriginal(cropRect, origW, origH) {
    if (!cropRect || origW <= 0 || origH <= 0) return true;
    return cropRect.x === 0 && cropRect.y === 0 && cropRect.width >= origW && cropRect.height >= origH;
  }

  function areDreamCropRectsEqual(rectA, rectB, origW, origH) {
    var normA = isDreamCropFullOriginal(rectA, origW, origH) ? null : rectA;
    var normB = isDreamCropFullOriginal(rectB, origW, origH) ? null : rectB;
    if (!normA && !normB) return true;
    if (!normA || !normB) return false;
    return normA.x === normB.x && normA.y === normB.y && normA.width === normB.width && normA.height === normB.height;
  }

  function clampDreamBubblePaddingValue(rawVal, fallbackVal) {
    if (rawVal === undefined || rawVal === null || rawVal === '') return fallbackVal;
    var n = Number(rawVal);
    if (!Number.isFinite(n)) return fallbackVal;
    return Math.max(DREAM_BUBBLE_PADDING_MIN, Math.min(DREAM_BUBBLE_PADDING_MAX, Math.round(n)));
  }

  function normalizeDreamBubblePadding(rawPad) {
    if (!rawPad || typeof rawPad !== 'object') return null;
    var hasAnyFinite = false;
    var out = {};
    ['top', 'bottom', 'left', 'right'].forEach(function(k) {
      var v = rawPad[k];
      var n = Number(v);
      if (v !== undefined && v !== null && v !== '' && Number.isFinite(n)) {
        hasAnyFinite = true;
        out[k] = Math.max(DREAM_BUBBLE_PADDING_MIN, Math.min(DREAM_BUBBLE_PADDING_MAX, Math.round(n)));
      } else {
        out[k] = DREAM_BUBBLE_PADDING_DEFAULTS[k];
      }
    });
    return hasAnyFinite ? out : null;
  }

  function cropDreamBubbleImageToPng(originalDataUrl, cropRect) {
    return new Promise(function(resolve, reject) {
      var src = String(originalDataUrl || '').trim();
      if (!src) {
        reject(new Error('原始图片数据无效，无法执行裁剪。'));
        return;
      }
      var img = new Image();
      img.onload = function() {
        var natW = img.naturalWidth || img.width || 0;
        var natH = img.naturalHeight || img.height || 0;
        if (natW <= 0 || natH <= 0) {
          reject(new Error('原始图片尺寸异常，无法裁剪。'));
          return;
        }
        var rect = normalizeDreamBubbleCropRect(cropRect, true, natW, natH);
        if (!rect || rect.width < DREAM_BUBBLE_MIN_CROP_PX || rect.height < DREAM_BUBBLE_MIN_CROP_PX) {
          reject(new Error('裁剪区域尺寸过小（需至少 ' + DREAM_BUBBLE_MIN_CROP_PX + ' × ' + DREAM_BUBBLE_MIN_CROP_PX + ' px），无法形成有效的九宫格气泡。'));
          return;
        }
        try {
          var canvas = document.createElement('canvas');
          canvas.width = rect.width;
          canvas.height = rect.height;
          var ctx = canvas.getContext('2d', { alpha: true });
          if (!ctx) {
            reject(new Error('浏览器无法创建透明画布上下文，裁剪失败。'));
            return;
          }
          ctx.clearRect(0, 0, rect.width, rect.height);
          ctx.imageSmoothingEnabled = false;
          ctx.drawImage(img, rect.x, rect.y, rect.width, rect.height, 0, 0, rect.width, rect.height);
          var pngDataUrl = canvas.toDataURL('image/png');
          if (!pngDataUrl || pngDataUrl.indexOf('data:image/png') !== 0) {
            reject(new Error('裁剪结果导出 PNG 失败，请重试。'));
            return;
          }
          resolve({
            dataUrl: pngDataUrl,
            width: rect.width,
            height: rect.height,
            mimeType: 'image/png',
            cropRect: rect
          });
        } catch (err) {
          reject(new Error('画布裁剪导出失败：' + ((err && err.message) || '未知错误')));
        }
      };
      img.onerror = function() {
        reject(new Error('原始图片解码失败，无法裁剪。'));
      };
      img.src = src;
    });
  }

  function sanitizeDreamCustomCssText(rawCss) {
    if (rawCss === undefined || rawCss === null) return '';
    var str = String(rawCss);
    if (!str.trim() || str.trim() === 'undefined' || str.trim() === 'null' || str.trim() === '[object Object]') {
      return '';
    }
    str = str
      .replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, '')
      .replace(/<\/?(?:script|style|iframe|object|embed|svg|img|html|body|head|link|meta)[^>]*>/gi, '')
      .replace(/@import\s+[^;]+;?/gi, '')
      .replace(/expression\s*\([^)]*\)/gi, '')
      .replace(/(?:javascript|vbscript)\s*:/gi, '')
      .replace(/data\s*:\s*text\/html[^;)"']*/gi, '');
    return str.trim();
  }

  var DREAM_CHAT_SCOPE_STORY_ROOT = '#aiw-dream-layer#aiw-dream-layer #aiw-dream-story-main';
  var DREAM_CHAT_SCOPE_PREVIEW_ROOT = '#aiw-dream-layer#aiw-dream-layer #aiw-dream-app-preview-main';

  function splitTopLevelCssList(input, delimiterChar) {
    var s = String(input || '');
    var items = [];
    var current = '';
    var parenDepth = 0;
    var bracketDepth = 0;
    var quoteChar = '';
    for (var i = 0; i < s.length; i++) {
      var ch = s[i];
      var prev = i > 0 ? s[i - 1] : '';
      if (quoteChar) {
        current += ch;
        if (ch === quoteChar && prev !== '\\') {
          quoteChar = '';
        }
        continue;
      }
      if (ch === '"' || ch === '\'') {
        quoteChar = ch;
        current += ch;
        continue;
      }
      if (ch === '(') {
        parenDepth++;
        current += ch;
        continue;
      }
      if (ch === ')' && parenDepth > 0) {
        parenDepth--;
        current += ch;
        continue;
      }
      if (ch === '[') {
        bracketDepth++;
        current += ch;
        continue;
      }
      if (ch === ']' && bracketDepth > 0) {
        bracketDepth--;
        current += ch;
        continue;
      }
      if (ch === delimiterChar && parenDepth === 0 && bracketDepth === 0) {
        items.push(current);
        current = '';
        continue;
      }
      current += ch;
    }
    if (current.trim()) {
      items.push(current);
    }
    return items;
  }

  function scopeSingleDreamCustomCssSelector(rawSelector) {
    var sel = String(rawSelector || '').replace(/\s+/g, ' ').trim();
    if (!sel) return '';

    // 剥离用户或预设主题中已写的 #aiw-dream-layer / .aiw-dream-layer 前缀，统一重映射到真实聊天区与实时预览区
    var stripped = sel.replace(/^(?:(?:#aiw-dream-layer|\.aiw-dream-layer)+(?:\s+|(?=[>+~]))*)+/i, '').trim();

    if (
      !stripped ||
      /^(?::root|html|body|:scope|&|#aiw-dream-story-main|#aiw-dream-app-preview-main|\.aiw-dream-chat-scope|\.aiw-main)$/i.test(stripped)
    ) {
      return DREAM_CHAT_SCOPE_STORY_ROOT + ', ' + DREAM_CHAT_SCOPE_PREVIEW_ROOT;
    }

    var containerPrefixMatch = stripped.match(/^(?:#aiw-dream-story-main|#aiw-dream-app-preview-main|\.aiw-dream-chat-scope|\.aiw-main)([\s\S]*)$/i);
    if (containerPrefixMatch) {
      var rest = containerPrefixMatch[1] || '';
      if (!rest.trim()) {
        return DREAM_CHAT_SCOPE_STORY_ROOT + ', ' + DREAM_CHAT_SCOPE_PREVIEW_ROOT;
      }
      if (/^[:.\[]/.test(rest)) {
        return DREAM_CHAT_SCOPE_STORY_ROOT + rest + ', ' + DREAM_CHAT_SCOPE_PREVIEW_ROOT + rest;
      }
      var cleanRest = rest.trim();
      return DREAM_CHAT_SCOPE_STORY_ROOT + ' ' + cleanRest + ', ' + DREAM_CHAT_SCOPE_PREVIEW_ROOT + ' ' + cleanRest;
    }

    return DREAM_CHAT_SCOPE_STORY_ROOT + ' ' + stripped + ', ' + DREAM_CHAT_SCOPE_PREVIEW_ROOT + ' ' + stripped;
  }

  function normalizeDreamCustomCssDeclarations(rawDecls) {
    var parts = splitTopLevelCssList(rawDecls, ';');
    var out = [];
    for (var i = 0; i < parts.length; i++) {
      var decl = parts[i].trim();
      if (!decl) continue;
      var colonIdx = decl.indexOf(':');
      if (colonIdx <= 0) continue;
      var prop = decl.slice(0, colonIdx).trim();
      var val = decl.slice(colonIdx + 1).trim();
      if (!prop || !val) continue;
      if (!/!important\s*$/i.test(val)) {
        val = val + ' !important';
      }
      out.push(prop + ': ' + val + ';');
    }
    return out.join(' ');
  }

  function scopeDreamCustomCssRulesBlock(cssText) {
    var src = String(cssText || '');
    var n = src.length;
    var i = 0;
    var outRules = [];

    while (i < n) {
      while (i < n && /\s/.test(src[i])) i++;
      if (i >= n) break;

      var headerStart = i;
      var quoteChar = '';
      var parenDepth = 0;
      while (i < n) {
        var ch = src[i];
        var prev = i > 0 ? src[i - 1] : '';
        if (quoteChar) {
          if (ch === quoteChar && prev !== '\\') quoteChar = '';
          i++;
          continue;
        }
        if (ch === '"' || ch === '\'') {
          quoteChar = ch;
          i++;
          continue;
        }
        if (ch === '(') {
          parenDepth++;
          i++;
          continue;
        }
        if (ch === ')' && parenDepth > 0) {
          parenDepth--;
          i++;
          continue;
        }
        if (ch === '{' && parenDepth === 0) {
          break;
        }
        if (ch === ';' && parenDepth === 0) {
          break;
        }
        i++;
      }

      if (i < n && src[i] === ';') {
        // 跳过孤立的分号或顶层无块语句
        i++;
        continue;
      }

      var header = src.slice(headerStart, i).trim();
      if (i >= n || src[i] !== '{') {
        break;
      }

      // 读取匹配的大括号块内容（兼容用户正在输入尚未闭合末尾 '}' 的实时预览场景）
      i++; // skip '{'
      var bodyStart = i;
      var braceDepth = 1;
      quoteChar = '';
      while (i < n && braceDepth > 0) {
        var bch = src[i];
        var bprev = i > 0 ? src[i - 1] : '';
        if (quoteChar) {
          if (bch === quoteChar && bprev !== '\\') quoteChar = '';
          i++;
          continue;
        }
        if (bch === '"' || bch === '\'') {
          quoteChar = bch;
          i++;
          continue;
        }
        if (bch === '{') {
          braceDepth++;
        } else if (bch === '}') {
          braceDepth--;
          if (braceDepth === 0) break;
        }
        i++;
      }

      var body = src.slice(bodyStart, i).trim();
      if (i < n && src[i] === '}') {
        i++;
      }

      if (!header || !body) continue;

      if (header.charAt(0) === '@') {
        if (/^@(?:media|supports|container)\b/i.test(header)) {
          var nestedScoped = scopeDreamCustomCssRulesBlock(body);
          if (nestedScoped) {
            outRules.push(header + ' {\n' + nestedScoped + '\n}');
          }
        } else if (/^@(?:-webkit-)?keyframes\b/i.test(header) || /^@font-face\b/i.test(header)) {
          outRules.push(header + ' {\n' + body + '\n}');
        }
        continue;
      }

      var rawSelectors = splitTopLevelCssList(header, ',');
      var scopedSelectors = [];
      for (var sIdx = 0; sIdx < rawSelectors.length; sIdx++) {
        var scopedSel = scopeSingleDreamCustomCssSelector(rawSelectors[sIdx]);
        if (scopedSel) {
          scopedSelectors.push(scopedSel);
        }
      }
      if (!scopedSelectors.length) continue;

      var normalizedDecls = normalizeDreamCustomCssDeclarations(body);
      if (!normalizedDecls) continue;

      outRules.push(scopedSelectors.join(',\n') + ' {\n  ' + normalizedDecls + '\n}');
    }

    return outRules.join('\n');
  }

  function buildScopedDreamCustomCss(rawCss) {
    var clean = sanitizeDreamCustomCssText(rawCss);
    if (!clean) return '';
    var withoutComments = clean.replace(/\/\*[\s\S]*?\*\//g, '').trim();
    if (!withoutComments) return '';
    return scopeDreamCustomCssRulesBlock(withoutComments);
  }

  var DREAM_THEME_PRESETS = [
    {
      id: 'default',
      name: '默认现代',
      backgroundColor: '',
      backgroundImage: '',
      bgOpacity: 1,
      fontFamily: 'system-ui, sans-serif',
      fontSize: '',
      userBubbleColor: '',
      bubbleBgUser: '',
      userTextColor: '',
      bubbleColorUser: '',
      aiBubbleColor: '',
      bubbleBgAssistant: '',
      aiTextColor: '',
      bubbleColorAssistant: '',
      bubbleRadius: '14px',
      avatarShape: 'circle',
      avatarSize: '36px',
      showAvatars: false,
      messageSpacing: '14px',
      layoutMode: 'standard',
      showStatusBar: true,
      showInfoCard: true,
      customCss: ''
    },
    {
      id: 'classic_tavern',
      name: '经典酒馆木质',
      backgroundColor: '#1e1b29',
      backgroundImage: '',
      bgOpacity: 1,
      fontFamily: '"Georgia", "PingFang SC", serif',
      fontSize: '15.5px',
      userBubbleColor: '#342f49',
      bubbleBgUser: '#342f49',
      userTextColor: '#f3eefc',
      bubbleColorUser: '#f3eefc',
      aiBubbleColor: '#2a253b',
      bubbleBgAssistant: '#2a253b',
      aiTextColor: '#e2d8f8',
      bubbleColorAssistant: '#e2d8f8',
      bubbleRadius: '16px',
      avatarShape: 'rounded',
      avatarSize: '40px',
      showAvatars: false,
      messageSpacing: '16px',
      layoutMode: 'standard',
      showStatusBar: true,
      showInfoCard: true,
      customCss: '.aiw-dream-layer .aiw-msg-bubble { border: 1px solid rgba(177, 155, 228, 0.2); box-shadow: 0 4px 16px rgba(0,0,0,0.3); }'
    },
    {
      id: 'midnight_minimal',
      name: '极简夜色',
      backgroundColor: '#121214',
      backgroundImage: '',
      bgOpacity: 1,
      fontFamily: 'system-ui, sans-serif',
      fontSize: '15px',
      userBubbleColor: '#27272a',
      bubbleBgUser: '#27272a',
      userTextColor: '#fafafa',
      bubbleColorUser: '#fafafa',
      aiBubbleColor: '#18181b',
      bubbleBgAssistant: '#18181b',
      aiTextColor: '#e4e4e7',
      bubbleColorAssistant: '#e4e4e7',
      bubbleRadius: '10px',
      avatarShape: 'square',
      avatarSize: '34px',
      showAvatars: false,
      messageSpacing: '12px',
      layoutMode: 'standard',
      showStatusBar: true,
      showInfoCard: false,
      customCss: '.aiw-dream-layer .aiw-msg-bubble { border: 1px solid #27272a; }'
    },
    {
      id: 'cherry_blossom',
      name: '樱花流光',
      backgroundColor: '#1f1924',
      backgroundImage: '',
      bgOpacity: 1,
      fontFamily: 'system-ui, sans-serif',
      fontSize: '15px',
      userBubbleColor: '#4a2e45',
      bubbleBgUser: '#4a2e45',
      userTextColor: '#fcebf8',
      bubbleColorUser: '#fcebf8',
      aiBubbleColor: '#352132',
      bubbleBgAssistant: '#352132',
      aiTextColor: '#f7d6f0',
      bubbleColorAssistant: '#f7d6f0',
      bubbleRadius: '18px',
      avatarShape: 'circle',
      avatarSize: '38px',
      showAvatars: false,
      messageSpacing: '14px',
      layoutMode: 'standard',
      showStatusBar: true,
      showInfoCard: true,
      customCss: '.aiw-dream-layer .aiw-msg-bubble { box-shadow: 0 2px 12px rgba(236, 72, 153, 0.15); }'
    }
  ];

  var _dreamFontRuntimeCache = {};
  var _dreamFontLoadingPromises = {};
  var _dreamAvatarRuntimeCache = {};
  var _dreamAvatarLoadingPromises = {};
  var _dreamBubbleRuntimeCache = {};
  var _dreamBubbleLoadingPromises = {};
  var _dreamBgRuntimeCache = {};
  var _dreamBgLoadingPromises = {};

  function verifyDreamBubbleImageLoad(srcUrl) {
    return new Promise(function(resolve, reject) {
      var s = String(srcUrl || '').trim();
      if (!s) {
        reject(new Error('气泡图片数据为空'));
        return;
      }
      var img = new Image();
      img.onload = function() {
        var w = img.naturalWidth || img.width || 0;
        var h = img.naturalHeight || img.height || 0;
        if (!w || !h) {
          reject(new Error('无法读取有效的气泡图片尺寸'));
          return;
        }
        resolve({ width: w, height: h });
      };
      img.onerror = function() {
        reject(new Error('气泡图片加载失败，请选择有效的 PNG 或 WebP 图片文件'));
      };
      img.src = s;
    });
  }

  function notifyDreamBubbleAssetStateChanged(layerEl, bid, loadedOk) {
    if (!layerEl || !layerEl.isConnected) return;
    var latestCfg = layerEl._latestDreamAppearanceConfig || null;
    var hasPreview = !!layerEl.querySelector('#aiw-dream-app-preview-main');
    var hasStory = !!layerEl.querySelector('#aiw-dream-story-main');

    // 防止旧异步请求覆盖新故事配置：仅当当前配置仍引用该素材（或处于美化设置页）时刷新对应区域
    if (hasPreview && typeof layerEl._syncDreamNineSliceSettingUI === 'function') {
      try {
        layerEl._syncDreamNineSliceSettingUI();
      } catch (_) {}
    }

    if (!hasPreview && !hasStory) return;
    if (!latestCfg || (latestCfg.userBubbleAssetId !== bid && latestCfg.aiBubbleAssetId !== bid)) {
      return;
    }

    if (loadedOk) {
      applyDreamAppearanceStyles(layerEl, latestCfg);
    } else {
      applyDreamNineSliceStyles(layerEl, latestCfg);
    }
  }

  function ensureDreamBubbleAssetLoaded(bubbleAssetId, layerEl) {
    var bid = String(bubbleAssetId || '').trim();
    if (!bid) return Promise.resolve(null);
    if (_dreamBubbleRuntimeCache[bid]) {
      if (_dreamBubbleRuntimeCache[bid].loadedOk && _dreamBubbleRuntimeCache[bid].dataUrl) {
        return Promise.resolve(_dreamBubbleRuntimeCache[bid]);
      }
      if (_dreamBubbleRuntimeCache[bid].loadFailed) {
        return Promise.resolve(null);
      }
    }
    if (_dreamBubbleLoadingPromises[bid]) {
      var existingPromise = _dreamBubbleLoadingPromises[bid];
      if (layerEl && existingPromise._notifyLayers && existingPromise._notifyLayers.indexOf(layerEl) === -1) {
        existingPromise._notifyLayers.push(layerEl);
      }
      return existingPromise;
    }
    if (!S() || typeof S().getDreamBubbleAsset !== 'function') {
      return Promise.resolve(null);
    }
    var notifyLayers = layerEl ? [layerEl] : [];
    function notifyAllWaitingLayers(loadedOk) {
      notifyLayers.forEach(function(targetLayer) {
        notifyDreamBubbleAssetStateChanged(targetLayer, bid, loadedOk);
      });
    }
    var loadPromise = S().getDreamBubbleAsset(bid).then(async function(asset) {
      if (!asset || !asset.dataUrl) {
        _dreamBubbleRuntimeCache[bid] = { id: bid, loadedOk: false, loadFailed: true };
        delete _dreamBubbleLoadingPromises[bid];
        notifyAllWaitingLayers(false);
        return null;
      }
      var verifiedDims = null;
      try {
        verifiedDims = await verifyDreamBubbleImageLoad(asset.dataUrl);
      } catch (verifyErr) {
        console.warn('[DreamNineSlice] persisted bubble asset failed image verification:', bid, verifyErr);
        _dreamBubbleRuntimeCache[bid] = { id: bid, loadedOk: false, loadFailed: true };
        delete _dreamBubbleLoadingPromises[bid];
        notifyAllWaitingLayers(false);
        return null;
      }
      var entry = {
        id: bid,
        role: asset.role || 'user',
        fileName: asset.fileName || '九图气泡',
        mimeType: asset.mimeType || 'image/png',
        width: (verifiedDims && verifiedDims.width) || Number(asset.width) || 0,
        height: (verifiedDims && verifiedDims.height) || Number(asset.height) || 0,
        dataUrl: asset.dataUrl,
        loadedOk: true,
        loadFailed: false
      };
      _dreamBubbleRuntimeCache[bid] = entry;
      delete _dreamBubbleLoadingPromises[bid];
      notifyAllWaitingLayers(true);
      return entry;
    }).catch(function(err) {
      _dreamBubbleRuntimeCache[bid] = { id: bid, loadedOk: false, loadFailed: true };
      delete _dreamBubbleLoadingPromises[bid];
      console.warn('[DreamNineSlice] load persisted bubble asset failed:', bid, err);
      notifyAllWaitingLayers(false);
      return null;
    });
    loadPromise._notifyLayers = notifyLayers;
    _dreamBubbleLoadingPromises[bid] = loadPromise;
    return loadPromise;
  }

  function computeDreamNineSliceDisplayMetrics(natW, natH, rawSlice, availContainerWidth, rawPadding, maxBubbleRatio) {
    var w = Math.max(1, Math.round(Number(natW) || 0));
    var h = Math.max(1, Math.round(Number(natH) || 0));
    var slice = rawSlice ? clampDreamNineSlice(rawSlice, w, h) : computeDefaultDreamNineSlice(w, h);

    var availW = Math.max(200, Math.round(Number(availContainerWidth) || 320));
    var bubbleRatio = Number(maxBubbleRatio) > 0 ? Number(maxBubbleRatio) : 0.84;
    var maxBubbleW = Math.floor(availW * bubbleRatio);
    var minReadableTextW = Math.min(120, Math.floor(availW * 0.44));
    var maxFrameX = Math.max(24, Math.min(96, maxBubbleW - minReadableTextW));
    var maxFrameY = 76;

    // 统一比例缩放：确保四角保持原图原始长宽比不变形，同时限制高清大图与窄屏下边框不会挤占正文或重叠
    var baseScale = Math.min(1, 88 / h, 192 / w);
    var sumX = slice.left + slice.right;
    var sumY = slice.top + slice.bottom;
    var capScaleX = sumX > 0 ? (maxFrameX / sumX) : 1;
    var capScaleY = sumY > 0 ? (maxFrameY / sumY) : 1;
    var scale = Math.min(baseScale, capScaleX, capScaleY);

    var bwTop = Number((slice.top * scale).toFixed(2));
    var bwRight = Number((slice.right * scale).toFixed(2));
    var bwBottom = Number((slice.bottom * scale).toFixed(2));
    var bwLeft = Number((slice.left * scale).toFixed(2));

    var normPad = normalizeDreamBubblePadding(rawPadding);
    var padTop;
    var padRight;
    var padBottom;
    var padLeft;

    if (normPad) {
      // 用户显式配置的文字内边距：定义为文字相对于九图边框内侧的额外间距，与九宫格边框计算分离
      padTop = normPad.top;
      padBottom = normPad.bottom;
      padLeft = normPad.left;
      padRight = normPad.right;

      // 窄屏安全保护：优先保证正文具备最小可读宽度且不突破聊天气泡容器
      var minSafeTextW = Math.min(108, Math.floor(availW * 0.36));
      var maxPadX = Math.max(0, maxBubbleW - minSafeTextW - (bwLeft + bwRight));
      var sumPadX = padLeft + padRight;
      if (sumPadX > maxPadX && sumPadX > 0) {
        var padScaleX = maxPadX / sumPadX;
        padLeft = Number((padLeft * padScaleX).toFixed(2));
        padRight = Number((padRight * padScaleX).toFixed(2));
      }
    } else {
      // 旧存档无自定义文字内边距字段时，严格保持前四阶段原有实际渲染效果
      padTop = Number(Math.max(2, 8 - bwTop).toFixed(2));
      padRight = Number(Math.max(4, 10 - bwRight).toFixed(2));
      padBottom = Number(Math.max(2, 8 - bwBottom).toFixed(2));
      padLeft = Number(Math.max(4, 10 - bwLeft).toFixed(2));
    }

    return {
      slice: slice,
      scale: scale,
      bwTop: bwTop,
      bwRight: bwRight,
      bwBottom: bwBottom,
      bwLeft: bwLeft,
      padTop: padTop,
      padRight: padRight,
      padBottom: padBottom,
      padLeft: padLeft,
      borderWidthCss: bwTop + 'px ' + bwRight + 'px ' + bwBottom + 'px ' + bwLeft + 'px',
      sliceCss: slice.top + ' ' + slice.right + ' ' + slice.bottom + ' ' + slice.left + ' fill',
      paddingCss: padTop + 'px ' + padRight + 'px ' + padBottom + 'px ' + padLeft + 'px'
    };
  }

  function applyDreamNineSliceStyles(layerEl, appCfg) {
    if (!layerEl) return;
    var previewMainEl = layerEl.querySelector('#aiw-dream-app-preview-main');
    var storyMainEl = layerEl.querySelector('#aiw-dream-story-main');
    var nsStyleId = 'aiw-dream-nineslice-style';
    var nsStyleEl = layerEl.querySelector('#' + nsStyleId);
    var legacyPreviewStyleEl = layerEl.querySelector('#aiw-dream-preview-nineslice-style');
    if (legacyPreviewStyleEl) legacyPreviewStyleEl.remove();

    // 严格仅作用于织梦聊天预览区（#aiw-dream-app-preview-main）与真实织梦剧情聊天区（#aiw-dream-story-main）
    var targetContainers = [];
    if (previewMainEl) targetContainers.push(previewMainEl);
    if (storyMainEl) targetContainers.push(storyMainEl);
    if (targetContainers.length === 0) {
      if (nsStyleEl) nsStyleEl.remove();
      return;
    }

    var cfg = normalizeLocalDreamAppearanceConfig(appCfg);
    layerEl._latestDreamAppearanceConfig = cfg;
    var enabled = !!cfg.nineSliceEnabled;
    var anyActive = false;

    var roles = [
      {
        key: 'user',
        rowSel: '.is-user',
        assetId: cfg.userBubbleAssetId || '',
        width: cfg.userBubbleAssetWidth || 0,
        height: cfg.userBubbleAssetHeight || 0,
        slice: cfg.userBubbleSlice,
        padding: cfg.userBubblePadding,
        maxRatio: 0.84,
        fallbackBg: cfg.userBubbleColor || cfg.bubbleBgUser || '',
        cacheProp: '_nsUserAssetId',
        metricsProp: '_nsUserMetricsKey'
      },
      {
        key: 'ai',
        rowSel: '.is-assistant',
        assetId: cfg.aiBubbleAssetId || '',
        width: cfg.aiBubbleAssetWidth || 0,
        height: cfg.aiBubbleAssetHeight || 0,
        slice: cfg.aiBubbleSlice,
        padding: cfg.aiBubblePadding,
        maxRatio: 0.88,
        fallbackBg: cfg.aiBubbleColor || cfg.bubbleBgAssistant || '',
        cacheProp: '_nsAiAssetId',
        metricsProp: '_nsAiMetricsKey'
      }
    ];

    targetContainers.forEach(function(containerEl) {
      if (!containerEl._nsResizeObserved && typeof ResizeObserver !== 'undefined') {
        containerEl._nsResizeObserved = true;
        var containerRo = new ResizeObserver(function() {
          if (!layerEl.isConnected || !containerEl.isConnected) {
            containerRo.disconnect();
            return;
          }
          if (layerEl._latestDreamAppearanceConfig && layerEl._latestDreamAppearanceConfig.nineSliceEnabled) {
            applyDreamNineSliceStyles(layerEl, layerEl._latestDreamAppearanceConfig);
          }
        });
        containerRo.observe(containerEl);
      }

      var availW = containerEl.clientWidth || 320;

      roles.forEach(function(r) {
        var bubbleEls = containerEl.querySelectorAll('.aiw-msg-row' + r.rowSel + ' .aiw-msg-bubble');
        var varPrefix = '--aiw-ns-' + r.key;
        var isReady = false;
        var cached = null;

        if (enabled && r.assetId) {
          cached = _dreamBubbleRuntimeCache[r.assetId];
          if (cached && cached.loadedOk && !cached.loadFailed && cached.dataUrl) {
            isReady = true;
          } else if (!cached) {
            ensureDreamBubbleAssetLoaded(r.assetId, layerEl);
          }
        }

        if (isReady) {
          var natW = Number(cached.width) || Number(r.width) || 0;
          var natH = Number(cached.height) || Number(r.height) || 0;
          if (natW > 0 && natH > 0) {
            anyActive = true;
            var metrics = computeDreamNineSliceDisplayMetrics(natW, natH, r.slice, availW, r.padding, r.maxRatio);
            if (containerEl[r.cacheProp] !== r.assetId) {
              containerEl.style.setProperty(varPrefix + '-img', 'url("' + cached.dataUrl.replace(/"/g, '\\"') + '")');
              containerEl[r.cacheProp] = r.assetId;
            }
            var metricsKey = metrics.borderWidthCss + '|' + metrics.sliceCss + '|' + metrics.paddingCss;
            if (containerEl[r.metricsProp] !== metricsKey) {
              containerEl.style.setProperty(varPrefix + '-bw', metrics.borderWidthCss);
              containerEl.style.setProperty(varPrefix + '-slice', metrics.sliceCss);
              containerEl.style.setProperty(varPrefix + '-pad', metrics.paddingCss);
              containerEl[r.metricsProp] = metricsKey;
            }
            bubbleEls.forEach(function(el) {
              el.classList.add('is-dream-nineslice-bubble');
              el.style.backgroundColor = '';
            });
            return;
          }
        }

        // 回退：关闭开关、未导入素材或加载失败时彻底清除该方九图变量与类名，恢复普通气泡
        if (containerEl[r.cacheProp] || containerEl[r.metricsProp]) {
          containerEl[r.cacheProp] = '';
          containerEl[r.metricsProp] = '';
          containerEl.style.removeProperty(varPrefix + '-img');
          containerEl.style.removeProperty(varPrefix + '-bw');
          containerEl.style.removeProperty(varPrefix + '-slice');
          containerEl.style.removeProperty(varPrefix + '-pad');
        }
        bubbleEls.forEach(function(el) {
          el.classList.remove('is-dream-nineslice-bubble');
          el.style.backgroundColor = r.fallbackBg || '';
        });
      });
    });

    if (anyActive) {
      if (!nsStyleEl) {
        nsStyleEl = document.createElement('style');
        nsStyleEl.id = nsStyleId;
      }
      // 始终确保九图 <style> 标签位于基础美化 <style> 之后、自定义 CSS <style> 之前，避免重复创建或被覆盖
      var baseStyleEl = layerEl.querySelector('#aiw-dream-dynamic-theme-style');
      var customStyleEl = layerEl.querySelector('#aiw-dream-custom-css-style');
      if (customStyleEl && customStyleEl.parentNode === layerEl) {
        if (nsStyleEl.parentNode !== layerEl || nsStyleEl.nextSibling !== customStyleEl) {
          layerEl.insertBefore(nsStyleEl, customStyleEl);
        }
      } else if (baseStyleEl && baseStyleEl.parentNode === layerEl) {
        if (nsStyleEl.parentNode !== layerEl || baseStyleEl.nextSibling !== nsStyleEl) {
          if (baseStyleEl.nextSibling) {
            layerEl.insertBefore(nsStyleEl, baseStyleEl.nextSibling);
          } else {
            layerEl.appendChild(nsStyleEl);
          }
        }
      } else if (nsStyleEl.parentNode !== layerEl) {
        layerEl.appendChild(nsStyleEl);
      }

      if (!nsStyleEl.textContent) {
        nsStyleEl.textContent = [
          '#aiw-dream-layer #aiw-dream-app-preview-main .aiw-msg-row.is-user .aiw-msg-bubble.is-dream-nineslice-bubble,',
          '#aiw-dream-layer #aiw-dream-story-main .aiw-msg-row.is-user .aiw-msg-bubble.is-dream-nineslice-bubble {',
          '  background: transparent !important;',
          '  background-color: transparent !important;',
          '  border-radius: 0 !important;',
          '  box-shadow: none !important;',
          '  box-sizing: border-box !important;',
          '  width: fit-content !important;',
          '  max-width: 84% !important;',
          '  min-width: 0 !important;',
          '  overflow-wrap: anywhere !important;',
          '  word-break: break-word !important;',
          '  border-style: solid !important;',
          '  border-color: transparent !important;',
          '  border-width: var(--aiw-ns-user-bw, 0px) !important;',
          '  padding: var(--aiw-ns-user-pad, 6px 10px) !important;',
          '  border-image-source: var(--aiw-ns-user-img, none) !important;',
          '  border-image-slice: var(--aiw-ns-user-slice, 0 fill) !important;',
          '  border-image-width: var(--aiw-ns-user-bw, 0px) !important;',
          '  border-image-outset: 0 !important;',
          '  border-image-repeat: stretch !important;',
          '}',
          '#aiw-dream-layer #aiw-dream-app-preview-main .aiw-msg-row.is-assistant .aiw-msg-bubble.is-dream-nineslice-bubble,',
          '#aiw-dream-layer #aiw-dream-story-main .aiw-msg-row.is-assistant .aiw-msg-bubble.is-dream-nineslice-bubble {',
          '  background: transparent !important;',
          '  background-color: transparent !important;',
          '  border-radius: 0 !important;',
          '  box-shadow: none !important;',
          '  box-sizing: border-box !important;',
          '  width: fit-content !important;',
          '  max-width: 88% !important;',
          '  min-width: 0 !important;',
          '  overflow-wrap: anywhere !important;',
          '  word-break: break-word !important;',
          '  border-style: solid !important;',
          '  border-color: transparent !important;',
          '  border-width: var(--aiw-ns-ai-bw, 0px) !important;',
          '  padding: var(--aiw-ns-ai-pad, 6px 10px) !important;',
          '  border-image-source: var(--aiw-ns-ai-img, none) !important;',
          '  border-image-slice: var(--aiw-ns-ai-slice, 0 fill) !important;',
          '  border-image-width: var(--aiw-ns-ai-bw, 0px) !important;',
          '  border-image-outset: 0 !important;',
          '  border-image-repeat: stretch !important;',
          '}',
          '#aiw-dream-layer #aiw-dream-app-preview-main .aiw-msg-bubble.is-dream-nineslice-bubble .aiw-md,',
          '#aiw-dream-layer #aiw-dream-story-main .aiw-msg-bubble.is-dream-nineslice-bubble .aiw-md {',
          '  max-width: 100%;',
          '  min-width: 0;',
          '  overflow-wrap: anywhere;',
          '}',
          '#aiw-dream-layer #aiw-dream-app-preview-main .aiw-msg-bubble.is-dream-nineslice-bubble pre,',
          '#aiw-dream-layer #aiw-dream-story-main .aiw-msg-bubble.is-dream-nineslice-bubble pre,',
          '#aiw-dream-layer #aiw-dream-app-preview-main .aiw-msg-bubble.is-dream-nineslice-bubble .aiw-code-block,',
          '#aiw-dream-layer #aiw-dream-story-main .aiw-msg-bubble.is-dream-nineslice-bubble .aiw-code-block {',
          '  max-width: 100%;',
          '  overflow-x: auto;',
          '  box-sizing: border-box;',
          '}'
        ].join('\n');
      }
    } else if (nsStyleEl) {
      nsStyleEl.remove();
    }
  }

  function applyDreamPreviewNineSliceStyles(layerEl, appCfg) {
    return applyDreamNineSliceStyles(layerEl, appCfg);
  }

  function verifyDreamAvatarImageLoad(srcUrl) {
    return new Promise(function(resolve, reject) {
      var s = String(srcUrl || '').trim();
      if (!s) {
        reject(new Error('图片地址为空'));
        return;
      }
      var img = new Image();
      img.onload = function() {
        resolve(s);
      };
      img.onerror = function() {
        reject(new Error('图片加载失败，请检查图片文件或 URL 是否可正常访问'));
      };
      img.src = s;
    });
  }

  function ensureDreamAvatarAssetLoaded(avatarAssetId, layerEl, appCfg) {
    var aid = String(avatarAssetId || '').trim();
    if (!aid) return Promise.resolve(null);
    if (_dreamAvatarRuntimeCache[aid] && _dreamAvatarRuntimeCache[aid].dataUrl) {
      return Promise.resolve(_dreamAvatarRuntimeCache[aid]);
    }
    if (_dreamAvatarLoadingPromises[aid]) {
      return _dreamAvatarLoadingPromises[aid];
    }
    if (!S() || typeof S().getDreamAvatarAsset !== 'function') {
      return Promise.resolve(null);
    }
    _dreamAvatarLoadingPromises[aid] = S().getDreamAvatarAsset(aid).then(function(asset) {
      delete _dreamAvatarLoadingPromises[aid];
      if (!asset || !asset.dataUrl) return null;
      var entry = {
        id: aid,
        role: asset.role || 'user',
        fileName: asset.fileName || '自定义头像',
        mimeType: asset.mimeType || 'image/png',
        dataUrl: asset.dataUrl
      };
      _dreamAvatarRuntimeCache[aid] = entry;
      if (layerEl && layerEl.isConnected) {
        if (typeof layerEl._syncDreamAvatarSettingThumbs === 'function') {
          try {
            layerEl._syncDreamAvatarSettingThumbs();
          } catch (_) {}
        }
        applyDreamAppearanceStyles(layerEl, layerEl._latestDreamAppearanceConfig || appCfg);
      }
      return entry;
    }).catch(function(err) {
      delete _dreamAvatarLoadingPromises[aid];
      console.warn('[DreamAvatar] load persisted avatar failed:', aid, err);
      return null;
    });
    return _dreamAvatarLoadingPromises[aid];
  }

  function resolveDreamAvatarImageSrc(cfg, role, layerEl) {
    if (!cfg) return '';
    var isUser = role === 'user';
    var sourceType = isUser ? cfg.userAvatarSourceType : cfg.aiAvatarSourceType;
    var assetId = isUser ? cfg.userAvatarAssetId : cfg.aiAvatarAssetId;
    var url = isUser ? cfg.userAvatarUrl : cfg.aiAvatarUrl;

    if (sourceType === 'upload' && assetId) {
      var cached = _dreamAvatarRuntimeCache[assetId];
      if (cached && cached.dataUrl) {
        return cached.dataUrl;
      }
      ensureDreamAvatarAssetLoaded(assetId, layerEl, cfg);
      return '';
    }
    if (sourceType === 'url' && url) {
      return url;
    }
    return '';
  }

  function renderDreamAvatarInnerElement(containerEl, imgSrc, isUser) {
    if (!containerEl) return;
    var defaultIconClass = isUser ? 'fa-solid fa-user' : 'fa-solid fa-wand-magic-sparkles';
    var stateKey = (isUser ? 'user:' : 'ai:') + (imgSrc || '__placeholder__');
    if (containerEl.getAttribute('data-avatar-render-key') === stateKey) {
      return;
    }
    containerEl.setAttribute('data-avatar-render-key', stateKey);
    containerEl.innerHTML = '';

    if (imgSrc) {
      var imgEl = document.createElement('img');
      imgEl.className = 'aiw-msg-avatar-img';
      imgEl.alt = isUser ? '用户头像' : 'AI 头像';
      imgEl.src = imgSrc;
      imgEl.onerror = function() {
        containerEl.innerHTML = '<span class="aiw-msg-avatar-placeholder"><i class="' + defaultIconClass + '"></i></span>';
      };
      containerEl.appendChild(imgEl);
    } else {
      containerEl.innerHTML = '<span class="aiw-msg-avatar-placeholder"><i class="' + defaultIconClass + '"></i></span>';
    }
  }

  function syncDreamChatRowAvatarsDom(layerEl, cfg) {
    if (!layerEl) return;
    var rows = layerEl.querySelectorAll(
      '#aiw-dream-story-main .aiw-msg-row.is-user, ' +
      '#aiw-dream-story-main .aiw-msg-row.is-assistant, ' +
      '#aiw-dream-app-preview-main .aiw-msg-row.is-user, ' +
      '#aiw-dream-app-preview-main .aiw-msg-row.is-assistant'
    );
    var showAvatars = !!(cfg && cfg.showAvatars);
    if (!showAvatars) {
      rows.forEach(function(rowEl) {
        rowEl.classList.remove('has-dream-avatar');
        var existingAvatar = rowEl.querySelector(':scope > .aiw-msg-avatar');
        if (existingAvatar) {
          existingAvatar.remove();
        }
      });
      return;
    }

    var userImgSrc = resolveDreamAvatarImageSrc(cfg, 'user', layerEl);
    var aiImgSrc = resolveDreamAvatarImageSrc(cfg, 'assistant', layerEl);

    rows.forEach(function(rowEl) {
      var isUser = rowEl.classList.contains('is-user');
      rowEl.classList.add('has-dream-avatar');
      var avatarEl = rowEl.querySelector(':scope > .aiw-msg-avatar');
      if (!avatarEl) {
        avatarEl = document.createElement('div');
        rowEl.insertBefore(avatarEl, rowEl.firstElementChild);
      } else if (rowEl.firstElementChild !== avatarEl) {
        rowEl.insertBefore(avatarEl, rowEl.firstElementChild);
      }
      avatarEl.className = 'aiw-msg-avatar ' + (isUser ? 'is-user-avatar' : 'is-ai-avatar');
      renderDreamAvatarInnerElement(avatarEl, isUser ? userImgSrc : aiImgSrc, isUser);
    });
  }

  function computeDreamFontUrlHash(str) {
    var s = String(str || '');
    var h = 2166136261;
    for (var i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return (h >>> 0).toString(36);
  }

  function getDreamUrlFontFamilyName(url) {
    return 'AiwDreamUrlFont_' + computeDreamFontUrlHash(url);
  }

  function detectDreamFontFormatFromMeta(nameOrPath, arrayBuffer) {
    var magicFormat = null;
    if (arrayBuffer && arrayBuffer.byteLength >= 4) {
      var view = new DataView(arrayBuffer);
      var sig = view.getUint32(0, false);
      if (sig === 0x774F4632) {
        magicFormat = { format: 'woff2', mimeType: 'font/woff2', ext: 'woff2' };
      } else if (sig === 0x774F4646) {
        magicFormat = { format: 'woff', mimeType: 'font/woff', ext: 'woff' };
      } else if (sig === 0x4F54544F) {
        magicFormat = { format: 'opentype', mimeType: 'font/otf', ext: 'otf' };
      } else if (sig === 0x00010000 || sig === 0x74727565) {
        magicFormat = { format: 'truetype', mimeType: 'font/ttf', ext: 'ttf' };
      }
    }
    if (arrayBuffer && !magicFormat) {
      return null;
    }
    if (magicFormat) return magicFormat;

    var cleanPath = String(nameOrPath || '').split('?')[0].split('#')[0].trim().toLowerCase();
    if (/\.woff2$/i.test(cleanPath)) {
      return { format: 'woff2', mimeType: 'font/woff2', ext: 'woff2' };
    }
    if (/\.woff$/i.test(cleanPath)) {
      return { format: 'woff', mimeType: 'font/woff', ext: 'woff' };
    }
    if (/\.otf$/i.test(cleanPath)) {
      return { format: 'opentype', mimeType: 'font/otf', ext: 'otf' };
    }
    if (/\.ttf$/i.test(cleanPath)) {
      return { format: 'truetype', mimeType: 'font/ttf', ext: 'ttf' };
    }
    return null;
  }

  function readFileAsDataUrl(file) {
    return new Promise(function(resolve, reject) {
      var reader = new FileReader();
      reader.onload = function() {
        resolve(String(reader.result || ''));
      };
      reader.onerror = function() {
        reject(new Error('读取文件失败'));
      };
      reader.readAsDataURL(file);
    });
  }

  async function registerBrowserFontFace(familyName, sourceUrlOrBuffer, formatHint) {
    if (typeof global.FontFace !== 'function') {
      return null;
    }
    var face;
    if (typeof sourceUrlOrBuffer === 'string') {
      var safeUrl = sourceUrlOrBuffer.replace(/"/g, '\\"');
      var srcDescriptor = 'url("' + safeUrl + '")' + (formatHint ? (' format("' + formatHint + '")') : '');
      face = new global.FontFace(familyName, srcDescriptor);
    } else {
      face = new global.FontFace(familyName, sourceUrlOrBuffer);
    }
    var loaded = await face.load();
    if (document.fonts && typeof document.fonts.add === 'function') {
      document.fonts.add(loaded);
    }
    return loaded;
  }

  function ensureDreamFontAssetLoaded(fontAssetId, layerEl, appCfg) {
    var fid = String(fontAssetId || '').trim();
    if (!fid) return Promise.resolve(null);
    if (_dreamFontRuntimeCache[fid] && _dreamFontRuntimeCache[fid].dataUrl) {
      return Promise.resolve(_dreamFontRuntimeCache[fid]);
    }
    if (_dreamFontLoadingPromises[fid]) {
      return _dreamFontLoadingPromises[fid];
    }
    if (!S() || typeof S().getDreamFontAsset !== 'function') {
      return Promise.resolve(null);
    }
    _dreamFontLoadingPromises[fid] = S().getDreamFontAsset(fid).then(async function(asset) {
      delete _dreamFontLoadingPromises[fid];
      if (!asset || !asset.dataUrl) return null;
      var famName = asset.familyName || ('AiwDreamFont_' + fid.replace(/[^a-zA-Z0-9_-]/g, '_'));
      var entry = {
        id: fid,
        fontName: asset.fontName || '自定义字体',
        familyName: famName,
        format: asset.format || 'truetype',
        dataUrl: asset.dataUrl
      };
      _dreamFontRuntimeCache[fid] = entry;
      try {
        await registerBrowserFontFace(famName, asset.dataUrl, entry.format);
      } catch (_) {}
      if (layerEl && layerEl.isConnected) {
        applyDreamAppearanceStyles(layerEl, layerEl._latestDreamAppearanceConfig || appCfg);
      }
      return entry;
    }).catch(function(err) {
      delete _dreamFontLoadingPromises[fid];
      console.warn('[DreamFont] load persisted font failed:', fid, err);
      return null;
    });
    return _dreamFontLoadingPromises[fid];
  }

  function ensureDreamBgAssetLoaded(bgAssetId, layerEl, appCfg) {
    var bid = String(bgAssetId || '').trim();
    if (!bid) return Promise.resolve(null);
    if (_dreamBgRuntimeCache[bid] && _dreamBgRuntimeCache[bid].dataUrl) {
      return Promise.resolve(_dreamBgRuntimeCache[bid]);
    }
    if (_dreamBgLoadingPromises[bid]) {
      return _dreamBgLoadingPromises[bid];
    }
    if (!S() || typeof S().getDreamBgAsset !== 'function') {
      return Promise.resolve(null);
    }
    _dreamBgLoadingPromises[bid] = S().getDreamBgAsset(bid).then(function(asset) {
      delete _dreamBgLoadingPromises[bid];
      if (!asset || !asset.dataUrl) return null;
      var entry = {
        id: bid,
        fileName: asset.fileName || '本地背景图片',
        mimeType: asset.mimeType || 'image/png',
        dataUrl: asset.dataUrl
      };
      _dreamBgRuntimeCache[bid] = entry;
      if (layerEl && layerEl.isConnected) {
        applyDreamAppearanceStyles(layerEl, layerEl._latestDreamAppearanceConfig || appCfg);
      }
      return entry;
    }).catch(function(err) {
      delete _dreamBgLoadingPromises[bid];
      console.warn('[DreamBg] load persisted bg asset failed:', bid, err);
      return null;
    });
    return _dreamBgLoadingPromises[bid];
  }

  function applyDreamAppearanceStyles(layerEl, appCfg) {
    if (!layerEl) return;
    var styleId = 'aiw-dream-dynamic-theme-style';
    var customStyleId = 'aiw-dream-custom-css-style';
    var storyMainEl = layerEl.querySelector('#aiw-dream-story-main');
    var previewMainEl = layerEl.querySelector('#aiw-dream-app-preview-main');
    if (!storyMainEl && !previewMainEl) {
      var staleStyle = layerEl.querySelector('#' + styleId);
      if (staleStyle) staleStyle.remove();
      var staleNsStyle = layerEl.querySelector('#aiw-dream-nineslice-style');
      if (staleNsStyle) staleNsStyle.remove();
      var staleLegacyNsStyle = layerEl.querySelector('#aiw-dream-preview-nineslice-style');
      if (staleLegacyNsStyle) staleLegacyNsStyle.remove();
      var staleCustomStyle = layerEl.querySelector('#' + customStyleId);
      if (staleCustomStyle) staleCustomStyle.remove();
      return;
    }

    if (storyMainEl) storyMainEl.classList.add('aiw-dream-chat-scope');
    if (previewMainEl) previewMainEl.classList.add('aiw-dream-chat-scope');

    var cfg = normalizeLocalDreamAppearanceConfig(appCfg);
    layerEl._latestDreamAppearanceConfig = cfg;

    // 同步聊天预览与真实聊天区域中的消息头像 DOM（隐藏时移除头像且不留空白占位，显示时用户右侧、AI 左侧）
    syncDreamChatRowAvatarsDom(layerEl, cfg);

    var styleEl = layerEl.querySelector('#' + styleId);
    if (!styleEl) {
      styleEl = document.createElement('style');
      styleEl.id = styleId;
      layerEl.appendChild(styleEl);
    }

    var targetScope = '#aiw-dream-layer #aiw-dream-story-main, #aiw-dream-layer #aiw-dream-app-preview-main';
    var cssRules = [];
    if (cfg.backgroundColor) {
      if (storyMainEl) storyMainEl.style.backgroundColor = cfg.backgroundColor;
      if (previewMainEl) previewMainEl.style.backgroundColor = cfg.backgroundColor;
      cssRules.push(targetScope + ' { background-color: ' + cfg.backgroundColor + ' !important; }');
      cssRules.push('#aiw-dream-layer .aiw-dream-chat-composer { background: ' + cfg.backgroundColor + ' !important; }');
    } else {
      if (storyMainEl) storyMainEl.style.backgroundColor = '';
      if (previewMainEl) previewMainEl.style.backgroundColor = '';
    }

    var effectiveBgImage = '';
    if (cfg.backgroundImageAssetId) {
      var cachedBgAsset = _dreamBgRuntimeCache[cfg.backgroundImageAssetId];
      if (cachedBgAsset && cachedBgAsset.dataUrl) {
        effectiveBgImage = cachedBgAsset.dataUrl;
      } else {
        ensureDreamBgAssetLoaded(cfg.backgroundImageAssetId, layerEl, cfg);
      }
    } else if (cfg.backgroundImage) {
      effectiveBgImage = cfg.backgroundImage;
    }

    if (effectiveBgImage) {
      var bgMode = cfg.bgDisplayMode || 'cover';
      var bgSizeRule = bgMode === 'contain' ? 'contain' : (bgMode === 'repeat' || bgMode === 'center' ? 'auto' : 'cover');
      var bgRepeatRule = bgMode === 'repeat' ? 'repeat' : 'no-repeat';
      var bgPosRule = bgMode === 'repeat' ? 'top left' : 'center center';
      cssRules.push(
        targetScope + ' {' +
          'background-image: url("' + effectiveBgImage.replace(/"/g, '\\"') + '") !important;' +
          'background-size: ' + bgSizeRule + ' !important;' +
          'background-repeat: ' + bgRepeatRule + ' !important;' +
          'background-position: ' + bgPosRule + ' !important;' +
        '}'
      );
    }

    var allMsgBubbleEls = layerEl.querySelectorAll(
      '#aiw-dream-story-main .aiw-msg-row.is-user .aiw-msg-bubble, ' +
      '#aiw-dream-story-main .aiw-msg-row.is-assistant .aiw-msg-bubble, ' +
      '#aiw-dream-app-preview-main .aiw-msg-row.is-user .aiw-msg-bubble, ' +
      '#aiw-dream-app-preview-main .aiw-msg-row.is-assistant .aiw-msg-bubble'
    );

    var effectiveFontFamily = '';
    if (cfg.fontSourceType === 'upload' && cfg.fontAssetId) {
      var cachedFont = _dreamFontRuntimeCache[cfg.fontAssetId];
      if (cachedFont && cachedFont.dataUrl) {
        var uploadFam = cachedFont.familyName || ('AiwDreamFont_' + cfg.fontAssetId.replace(/[^a-zA-Z0-9_-]/g, '_'));
        var uploadFmt = cachedFont.format || cfg.fontFormat || 'truetype';
        cssRules.push(
          '@font-face {' +
            'font-family: "' + uploadFam.replace(/"/g, '\\"') + '";' +
            'src: url("' + cachedFont.dataUrl.replace(/"/g, '\\"') + '") format("' + uploadFmt + '");' +
            'font-display: swap;' +
          '}'
        );
        effectiveFontFamily = '"' + uploadFam.replace(/"/g, '\\"') + '", system-ui, sans-serif';
      } else {
        ensureDreamFontAssetLoaded(cfg.fontAssetId, layerEl, cfg);
        if (cfg.fontFamily) {
          effectiveFontFamily = cfg.fontFamily;
        }
      }
    } else if (cfg.fontSourceType === 'url' && cfg.fontUrl) {
      var urlFam = getDreamUrlFontFamilyName(cfg.fontUrl);
      var urlFmt = cfg.fontFormat || 'truetype';
      cssRules.push(
        '@font-face {' +
          'font-family: "' + urlFam + '";' +
          'src: url("' + cfg.fontUrl.replace(/"/g, '\\"') + '")' + (cfg.fontFormat ? (' format("' + urlFmt + '")') : '') + ';' +
          'font-display: swap;' +
        '}'
      );
      effectiveFontFamily = '"' + urlFam + '", system-ui, sans-serif';
    } else if (cfg.fontFamily && cfg.fontFamily !== 'system-ui, sans-serif') {
      effectiveFontFamily = cfg.fontFamily;
    }

    if (effectiveFontFamily) {
      allMsgBubbleEls.forEach(function(bubbleEl) {
        bubbleEl.style.fontFamily = effectiveFontFamily;
        var mdEl = bubbleEl.querySelector('.aiw-md');
        if (mdEl) mdEl.style.fontFamily = 'inherit';
      });
      cssRules.push(
        '#aiw-dream-layer #aiw-dream-story-main .aiw-msg-row.is-user .aiw-msg-bubble, ' +
        '#aiw-dream-layer #aiw-dream-story-main .aiw-msg-row.is-assistant .aiw-msg-bubble, ' +
        '#aiw-dream-layer #aiw-dream-app-preview-main .aiw-msg-row.is-user .aiw-msg-bubble, ' +
        '#aiw-dream-layer #aiw-dream-app-preview-main .aiw-msg-row.is-assistant .aiw-msg-bubble { font-family: ' + effectiveFontFamily + ' !important; }'
      );
      cssRules.push(
        '#aiw-dream-layer #aiw-dream-story-main .aiw-msg-row.is-assistant .aiw-msg-bubble .aiw-md, ' +
        '#aiw-dream-layer #aiw-dream-story-main .aiw-msg-row.is-assistant .aiw-msg-bubble .aiw-md-p, ' +
        '#aiw-dream-layer #aiw-dream-story-main .aiw-msg-row.is-assistant .aiw-msg-bubble .aiw-md-list, ' +
        '#aiw-dream-layer #aiw-dream-story-main .aiw-msg-row.is-assistant .aiw-msg-bubble .aiw-md-list li, ' +
        '#aiw-dream-layer #aiw-dream-story-main .aiw-msg-row.is-assistant .aiw-msg-bubble .aiw-md-quote, ' +
        '#aiw-dream-layer #aiw-dream-story-main .aiw-msg-row.is-assistant .aiw-msg-bubble .aiw-md-h1, ' +
        '#aiw-dream-layer #aiw-dream-story-main .aiw-msg-row.is-assistant .aiw-msg-bubble .aiw-md-h2, ' +
        '#aiw-dream-layer #aiw-dream-story-main .aiw-msg-row.is-assistant .aiw-msg-bubble .aiw-md-h3, ' +
        '#aiw-dream-layer #aiw-dream-story-main .aiw-msg-row.is-assistant .aiw-msg-bubble .aiw-md-h4, ' +
        '#aiw-dream-layer #aiw-dream-app-preview-main .aiw-msg-row.is-assistant .aiw-msg-bubble .aiw-md, ' +
        '#aiw-dream-layer #aiw-dream-app-preview-main .aiw-msg-row.is-assistant .aiw-msg-bubble .aiw-md-p, ' +
        '#aiw-dream-layer #aiw-dream-app-preview-main .aiw-msg-row.is-assistant .aiw-msg-bubble .aiw-md-list, ' +
        '#aiw-dream-layer #aiw-dream-app-preview-main .aiw-msg-row.is-assistant .aiw-msg-bubble .aiw-md-list li, ' +
        '#aiw-dream-layer #aiw-dream-app-preview-main .aiw-msg-row.is-assistant .aiw-msg-bubble .aiw-md-quote, ' +
        '#aiw-dream-layer #aiw-dream-app-preview-main .aiw-msg-row.is-assistant .aiw-msg-bubble .aiw-md-h1, ' +
        '#aiw-dream-layer #aiw-dream-app-preview-main .aiw-msg-row.is-assistant .aiw-msg-bubble .aiw-md-h2, ' +
        '#aiw-dream-layer #aiw-dream-app-preview-main .aiw-msg-row.is-assistant .aiw-msg-bubble .aiw-md-h3, ' +
        '#aiw-dream-layer #aiw-dream-app-preview-main .aiw-msg-row.is-assistant .aiw-msg-bubble .aiw-md-h4 { font-family: inherit !important; }'
      );
    } else {
      allMsgBubbleEls.forEach(function(bubbleEl) {
        bubbleEl.style.fontFamily = '';
        var mdEl = bubbleEl.querySelector('.aiw-md');
        if (mdEl) mdEl.style.fontFamily = '';
      });
    }
    if (cfg.fontSize) {
      allMsgBubbleEls.forEach(function(bubbleEl) {
        bubbleEl.style.fontSize = cfg.fontSize;
        var mdEl = bubbleEl.querySelector('.aiw-md');
        if (mdEl) mdEl.style.fontSize = 'inherit';
      });
      cssRules.push(
        '#aiw-dream-layer #aiw-dream-story-main .aiw-msg-row.is-user .aiw-msg-bubble, ' +
        '#aiw-dream-layer #aiw-dream-story-main .aiw-msg-row.is-assistant .aiw-msg-bubble, ' +
        '#aiw-dream-layer #aiw-dream-app-preview-main .aiw-msg-row.is-user .aiw-msg-bubble, ' +
        '#aiw-dream-layer #aiw-dream-app-preview-main .aiw-msg-row.is-assistant .aiw-msg-bubble { font-size: ' + cfg.fontSize + ' !important; }'
      );
      cssRules.push(
        '#aiw-dream-layer #aiw-dream-story-main .aiw-msg-row.is-assistant .aiw-msg-bubble .aiw-md, ' +
        '#aiw-dream-layer #aiw-dream-story-main .aiw-msg-row.is-assistant .aiw-msg-bubble .aiw-md-p, ' +
        '#aiw-dream-layer #aiw-dream-story-main .aiw-msg-row.is-assistant .aiw-msg-bubble .aiw-md-list, ' +
        '#aiw-dream-layer #aiw-dream-story-main .aiw-msg-row.is-assistant .aiw-msg-bubble .aiw-md-list li, ' +
        '#aiw-dream-layer #aiw-dream-story-main .aiw-msg-row.is-assistant .aiw-msg-bubble .aiw-md-quote, ' +
        '#aiw-dream-layer #aiw-dream-app-preview-main .aiw-msg-row.is-assistant .aiw-msg-bubble .aiw-md, ' +
        '#aiw-dream-layer #aiw-dream-app-preview-main .aiw-msg-row.is-assistant .aiw-msg-bubble .aiw-md-p, ' +
        '#aiw-dream-layer #aiw-dream-app-preview-main .aiw-msg-row.is-assistant .aiw-msg-bubble .aiw-md-list, ' +
        '#aiw-dream-layer #aiw-dream-app-preview-main .aiw-msg-row.is-assistant .aiw-msg-bubble .aiw-md-list li, ' +
        '#aiw-dream-layer #aiw-dream-app-preview-main .aiw-msg-row.is-assistant .aiw-msg-bubble .aiw-md-quote { font-size: inherit !important; }'
      );
    } else {
      allMsgBubbleEls.forEach(function(bubbleEl) {
        bubbleEl.style.fontSize = '';
        var mdEl = bubbleEl.querySelector('.aiw-md');
        if (mdEl) mdEl.style.fontSize = '';
      });
    }
    var userBubbleColorVal = cfg.userBubbleColor || cfg.bubbleBgUser || '';
    var userBubbleEls = layerEl.querySelectorAll(
      '#aiw-dream-story-main .aiw-msg-row.is-user .aiw-msg-bubble, ' +
      '#aiw-dream-app-preview-main .aiw-msg-row.is-user .aiw-msg-bubble'
    );
    if (userBubbleColorVal) {
      userBubbleEls.forEach(function(bubbleEl) {
        bubbleEl.style.backgroundColor = userBubbleColorVal;
      });
      cssRules.push(
        '#aiw-dream-layer #aiw-dream-story-main .aiw-msg-row.is-user .aiw-msg-bubble, ' +
        '#aiw-dream-layer #aiw-dream-app-preview-main .aiw-msg-row.is-user .aiw-msg-bubble { background-color: ' + userBubbleColorVal + ' !important; background: ' + userBubbleColorVal + ' !important; }'
      );
    } else {
      userBubbleEls.forEach(function(bubbleEl) {
        bubbleEl.style.backgroundColor = '';
      });
    }
    var userTextColorVal = cfg.userTextColor || cfg.bubbleColorUser || '';
    if (userTextColorVal) {
      userBubbleEls.forEach(function(bubbleEl) {
        bubbleEl.style.color = userTextColorVal;
      });
      cssRules.push(
        '#aiw-dream-layer #aiw-dream-story-main .aiw-msg-row.is-user .aiw-msg-bubble, ' +
        '#aiw-dream-layer #aiw-dream-app-preview-main .aiw-msg-row.is-user .aiw-msg-bubble { color: ' + userTextColorVal + ' !important; }'
      );
      cssRules.push(
        '#aiw-dream-layer #aiw-dream-story-main .aiw-msg-row.is-user .aiw-msg-bubble *, ' +
        '#aiw-dream-layer #aiw-dream-app-preview-main .aiw-msg-row.is-user .aiw-msg-bubble * { color: inherit !important; }'
      );
    } else {
      userBubbleEls.forEach(function(bubbleEl) {
        bubbleEl.style.color = '';
      });
    }
    var aiBubbleColorVal = cfg.aiBubbleColor || cfg.bubbleBgAssistant || '';
    var aiBubbleEls = layerEl.querySelectorAll(
      '#aiw-dream-story-main .aiw-msg-row.is-assistant .aiw-msg-bubble, ' +
      '#aiw-dream-app-preview-main .aiw-msg-row.is-assistant .aiw-msg-bubble'
    );
    if (aiBubbleColorVal) {
      aiBubbleEls.forEach(function(bubbleEl) {
        bubbleEl.style.backgroundColor = aiBubbleColorVal;
      });
      cssRules.push(
        '#aiw-dream-layer #aiw-dream-story-main .aiw-msg-row.is-assistant .aiw-msg-bubble, ' +
        '#aiw-dream-layer #aiw-dream-app-preview-main .aiw-msg-row.is-assistant .aiw-msg-bubble { background-color: ' + aiBubbleColorVal + ' !important; background: ' + aiBubbleColorVal + ' !important; }'
      );
    } else {
      aiBubbleEls.forEach(function(bubbleEl) {
        bubbleEl.style.backgroundColor = '';
      });
    }
    var aiTextColorVal = cfg.aiTextColor || cfg.bubbleColorAssistant || '';
    if (aiTextColorVal) {
      aiBubbleEls.forEach(function(bubbleEl) {
        bubbleEl.style.color = aiTextColorVal;
        var mdEl = bubbleEl.querySelector('.aiw-md');
        if (mdEl) mdEl.style.color = 'inherit';
      });
      var aiTextExclusions = ':not(.aiw-code-block):not(.aiw-code-head):not(.aiw-code-lang):not(.aiw-code-copy-btn):not(button):not(i.fa-solid):not(i.fa-regular):not(i.fa-brands)';
      cssRules.push(
        '#aiw-dream-layer #aiw-dream-story-main .aiw-msg-row.is-assistant .aiw-msg-bubble, ' +
        '#aiw-dream-layer #aiw-dream-app-preview-main .aiw-msg-row.is-assistant .aiw-msg-bubble { color: ' + aiTextColorVal + ' !important; }'
      );
      cssRules.push(
        '#aiw-dream-layer #aiw-dream-story-main .aiw-msg-row.is-assistant .aiw-msg-bubble .aiw-md, ' +
        '#aiw-dream-layer #aiw-dream-story-main .aiw-msg-row.is-assistant .aiw-msg-bubble ' + aiTextExclusions + ', ' +
        '#aiw-dream-layer #aiw-dream-app-preview-main .aiw-msg-row.is-assistant .aiw-msg-bubble .aiw-md, ' +
        '#aiw-dream-layer #aiw-dream-app-preview-main .aiw-msg-row.is-assistant .aiw-msg-bubble ' + aiTextExclusions + ' { color: inherit !important; }'
      );
    } else {
      aiBubbleEls.forEach(function(bubbleEl) {
        bubbleEl.style.color = '';
        var mdEl = bubbleEl.querySelector('.aiw-md');
        if (mdEl) mdEl.style.color = '';
      });
    }
    if (cfg.bubbleRadius) {
      cssRules.push(
        '#aiw-dream-layer #aiw-dream-story-main .aiw-msg-bubble, ' +
        '#aiw-dream-layer #aiw-dream-app-preview-main .aiw-msg-bubble { border-radius: ' + cfg.bubbleRadius + ' !important; }'
      );
    }
    if (cfg.avatarShape) {
      var radiusVal = cfg.avatarShape === 'circle' ? '50%' : (cfg.avatarShape === 'rounded' ? '12px' : '4px');
      cssRules.push(
        '#aiw-dream-layer #aiw-dream-story-main .aiw-msg-avatar, ' +
        '#aiw-dream-layer #aiw-dream-app-preview-main .aiw-msg-avatar { border-radius: ' + radiusVal + ' !important; }'
      );
    }
    if (cfg.avatarSize) {
      cssRules.push(
        '#aiw-dream-layer #aiw-dream-story-main .aiw-msg-avatar, ' +
        '#aiw-dream-layer #aiw-dream-app-preview-main .aiw-msg-avatar { width: ' + cfg.avatarSize + ' !important; height: ' + cfg.avatarSize + ' !important; }'
      );
    }
    if (cfg.messageSpacing) {
      cssRules.push(
        '#aiw-dream-layer #aiw-dream-story-main .aiw-message-list, ' +
        '#aiw-dream-layer #aiw-dream-app-preview-main .aiw-message-list { gap: ' + cfg.messageSpacing + ' !important; }'
      );
    }

    // 确保织梦聊天区气泡内部的 .aiw-md 容器继承气泡自身的颜色、字号与字体，使针对 .aiw-msg-bubble 的自定义 CSS 能同步作用于 Markdown 正文
    cssRules.push(
      '#aiw-dream-layer #aiw-dream-story-main .aiw-msg-bubble .aiw-md, ' +
      '#aiw-dream-layer #aiw-dream-app-preview-main .aiw-msg-bubble .aiw-md { color: inherit; font-size: inherit; font-family: inherit; }'
    );

    styleEl.textContent = cssRules.join('\n');

    // 在织梦聊天预览区（#aiw-dream-app-preview-main）与真实剧情聊天区（#aiw-dream-story-main）复用同一套九图气泡渲染逻辑
    applyDreamNineSliceStyles(layerEl, cfg);

    var scopedCustomCss = buildScopedDreamCustomCss(cfg.customCss);
    var customStyleEl = layerEl.querySelector('#' + customStyleId);
    if (scopedCustomCss) {
      if (!customStyleEl) {
        customStyleEl = document.createElement('style');
        customStyleEl.id = customStyleId;
      }
      // 始终确保自定义 CSS <style> 标签位于基础美化与九图预览 <style> 标签之后，且挂载在不会被消息区 innerHTML 刷新的 #aiw-dream-layer 根节点下
      if (customStyleEl.parentNode !== layerEl || layerEl.lastElementChild !== customStyleEl) {
        layerEl.appendChild(customStyleEl);
      }
      customStyleEl.textContent = '/* Scoped Dream Custom CSS Sandbox */\n' + scopedCustomCss;
    } else if (customStyleEl) {
      customStyleEl.remove();
    }
  }

  function normalizeLocalDreamShortTermMemories(rawList) {
    if (S() && typeof S().normalizeDreamShortTermMemories === 'function') {
      return S().normalizeDreamShortTermMemories(rawList);
    }
    if (!Array.isArray(rawList)) return [];
    var now = Date.now();
    var valid = [];
    for (var i = 0; i < rawList.length; i++) {
      var item = rawList[i];
      var text = typeof item === 'string'
        ? item.trim()
        : (item && typeof item === 'object' ? String(item.content || item.text || '').trim() : '');
      if (!text) continue;
      valid.push({
        id: (item && item.id) ? String(item.id) : ('dream_stm_' + now + '_' + i),
        content: text,
        createdAt: (item && Number(item.createdAt)) || now
      });
    }
    if (valid.length > 10) {
      valid = valid.slice(valid.length - 10);
    }
    return valid.map(function(entry, idx) {
      return {
        index: idx + 1,
        id: entry.id,
        content: entry.content,
        createdAt: entry.createdAt
      };
    });
  }

  function normalizeLocalDreamLongTermMemories(rawList) {
    if (S() && typeof S().normalizeDreamLongTermMemories === 'function') {
      return S().normalizeDreamLongTermMemories(rawList);
    }
    if (!Array.isArray(rawList)) return [];
    var now = Date.now();
    var valid = [];
    for (var i = 0; i < rawList.length; i++) {
      var item = rawList[i];
      var text = typeof item === 'string'
        ? item.trim()
        : (item && typeof item === 'object' ? String(item.content || item.text || item.summary || '').trim() : '');
      if (!text) continue;
      valid.push({
        id: (item && item.id) ? String(item.id) : ('dream_ltm_' + now + '_' + i),
        content: text,
        sourceCount: (item && Number(item.sourceCount)) || 10,
        archived: Boolean(item && item.archived),
        archivedGroupIndex: (item && Number(item.archivedGroupIndex)) || 0,
        archivedAt: (item && Number(item.archivedAt)) || 0,
        createdAt: (item && Number(item.createdAt)) || now
      });
    }
    return valid.map(function(entry, idx) {
      var volNum = idx + 1;
      return {
        volumeIndex: volNum,
        volumeLabel: '第' + volNum + '卷',
        id: entry.id,
        content: entry.content,
        sourceCount: entry.sourceCount,
        archived: Boolean(entry.archived),
        archivedGroupIndex: Number(entry.archivedGroupIndex) || 0,
        archivedAt: Number(entry.archivedAt) || 0,
        createdAt: entry.createdAt
      };
    });
  }

  function normalizeLocalDreamPermanentMemories(rawList) {
    if (S() && typeof S().normalizeDreamPermanentMemories === 'function') {
      return S().normalizeDreamPermanentMemories(rawList);
    }
    if (!Array.isArray(rawList)) return [];
    var now = Date.now();
    var valid = [];
    var seenKeys = {};
    for (var i = 0; i < rawList.length; i++) {
      var item = rawList[i];
      var text = typeof item === 'string'
        ? item.trim()
        : (item && typeof item === 'object' ? String(item.content || item.text || item.summary || '').trim() : '');
      if (!text) continue;
      var sourceVolumeIds = (item && Array.isArray(item.sourceVolumeIds))
        ? item.sourceVolumeIds.map(function(v) { return String(v || '').trim(); }).filter(Boolean)
        : [];
      var sourceVolumeIndices = (item && Array.isArray(item.sourceVolumeIndices))
        ? item.sourceVolumeIndices.map(function(n) { return Number(n) || 0; }).filter(function(n) { return n > 0; })
        : [];
      var dedupeKey = sourceVolumeIndices.length > 0
        ? ('idx:' + sourceVolumeIndices.join(','))
        : (sourceVolumeIds.length > 0 ? ('id:' + sourceVolumeIds.join(',')) : '');
      if (dedupeKey && seenKeys[dedupeKey]) continue;
      if (dedupeKey) seenKeys[dedupeKey] = true;
      valid.push({
        id: (item && item.id) ? String(item.id) : ('dream_pm_' + now + '_' + i),
        content: text,
        sourceCount: (item && Number(item.sourceCount)) || 10,
        sourceVolumeIds: sourceVolumeIds,
        sourceVolumeIndices: sourceVolumeIndices,
        createdAt: (item && Number(item.createdAt)) || now
      });
    }
    return valid.map(function(entry, idx) {
      var groupNum = idx + 1;
      return {
        groupIndex: groupNum,
        groupLabel: '第' + groupNum + '组',
        id: entry.id,
        content: entry.content,
        sourceCount: entry.sourceCount,
        sourceVolumeIds: entry.sourceVolumeIds,
        sourceVolumeIndices: entry.sourceVolumeIndices,
        createdAt: entry.createdAt
      };
    });
  }

  function normalizeLocalDreamReplyLengthConfig(raw) {
    if (S() && typeof S().normalizeDreamReplyLengthConfig === 'function') {
      return S().normalizeDreamReplyLengthConfig(raw);
    }
    var src = raw && typeof raw === 'object' ? raw : {};
    var mode = String(src.mode || 'medium-long').trim();
    if (mode !== 'medium' && mode !== 'medium-long' && mode !== 'long' && mode !== 'custom') {
      mode = 'medium-long';
    }
    var customMin = Math.round(Number(src.customMinChars != null ? src.customMinChars : src.minChars) || 800);
    var customMax = Math.round(Number(src.customMaxChars != null ? src.customMaxChars : src.maxChars) || 1500);
    customMin = Math.max(100, Math.min(5000, customMin));
    customMax = Math.max(customMin, Math.min(6000, customMax));

    var minChars = 1000;
    var maxChars = 1600;
    var label = '中长篇';
    if (mode === 'medium') {
      minChars = 600;
      maxChars = 1000;
      label = '中篇';
    } else if (mode === 'medium-long') {
      minChars = 1000;
      maxChars = 1600;
      label = '中长篇';
    } else if (mode === 'long') {
      minChars = 1600;
      maxChars = 2500;
      label = '长篇';
    } else if (mode === 'custom') {
      minChars = customMin;
      maxChars = customMax;
      label = '自定义';
    }

    return {
      mode: mode,
      minChars: minChars,
      maxChars: maxChars,
      customMinChars: customMin,
      customMaxChars: customMax,
      label: label,
      rangeText: minChars + '～' + maxChars + '字'
    };
  }

  function countDreamChineseChars(text) {
    var src = String(text || '');
    var matches = src.match(/[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff]/g);
    return matches ? matches.length : 0;
  }

  function computeDreamSafeMaxTokens(replyLengthCfg) {
    var cfg = normalizeLocalDreamReplyLengthConfig(replyLengthCfg);
    var maxChars = Number(cfg.maxChars) || 1600;
    return Math.min(4096, Math.max(2048, Math.ceil(maxChars * 1.8) + 400));
  }

  function enforceDreamPermanentMemoryCharRange(rawText, batchVolumes) {
    var cleaned = String(rawText || '')
      .replace(/^[\[【(（]?第\s*\d+\s*组(?:永久记忆)?[\]】)）]?[:：\-—\s]*/, '')
      .replace(/^[\[【(（]?永久记忆[\]】)）]?[:：\-—\s]*/, '')
      .trim();
    if (!cleaned) return '';

    if (cleaned.length > 500) {
      var slice500 = cleaned.slice(0, 500);
      var lastPunct = Math.max(
        slice500.lastIndexOf('。'),
        slice500.lastIndexOf('！'),
        slice500.lastIndexOf('？'),
        slice500.lastIndexOf('；')
      );
      if (lastPunct >= 200) {
        cleaned = slice500.slice(0, lastPunct + 1);
      } else {
        cleaned = cleaned.slice(0, 499) + '…';
      }
    }

    if (cleaned.length < 200 && Array.isArray(batchVolumes) && batchVolumes.length > 0) {
      var supplementParts = [];
      for (var i = 0; i < batchVolumes.length; i++) {
        var v = batchVolumes[i];
        var vLabel = (v && v.volumeLabel) || ('第' + (i + 1) + '卷');
        var vBody = String((v && v.content) || '').replace(/\s+/g, ' ').trim();
        if (!vBody) continue;
        var snippet = vBody.length > 42 ? (vBody.slice(0, 42) + '…') : vBody;
        supplementParts.push(vLabel + '记录了' + snippet);
      }
      if (supplementParts.length > 0) {
        var extraText = '此外，本阶段历卷脉络中，' + supplementParts.join('；') + '。上述重要剧情经历、人物关系演进与未解伏笔共同构成了当前平行世界阶段的核心记忆。';
        var combined = (cleaned.replace(/[。！？；]?$/, '。') + extraText).trim();
        if (combined.length > 500) {
          var sub500 = combined.slice(0, 500);
          var punctIdx = Math.max(sub500.lastIndexOf('。'), sub500.lastIndexOf('；'));
          cleaned = punctIdx >= 200 ? sub500.slice(0, punctIdx + 1) : (combined.slice(0, 499) + '…');
        } else {
          cleaned = combined;
        }
      }
    }

    if (cleaned.length < 200 || cleaned.length > 500) {
      return '';
    }
    return cleaned;
  }

  async function archiveDreamLongTermToPermanentMemory(storySession, effectiveApi) {
    if (!storySession) return false;
    if (storySession._isArchivingPermanentMemory) return false;

    var allVolumes = normalizeLocalDreamLongTermMemories(storySession.longTermMemories);
    var existingGroups = normalizeLocalDreamPermanentMemories(storySession.permanentMemories);

    var archivedVolIds = {};
    var archivedVolIndices = {};
    for (var p = 0; p < existingGroups.length; p++) {
      var grp = existingGroups[p];
      var gIds = Array.isArray(grp.sourceVolumeIds) ? grp.sourceVolumeIds : [];
      var gIndices = Array.isArray(grp.sourceVolumeIndices) ? grp.sourceVolumeIndices : [];
      for (var gi = 0; gi < gIds.length; gi++) archivedVolIds[gIds[gi]] = true;
      for (var gn = 0; gn < gIndices.length; gn++) archivedVolIndices[gIndices[gn]] = true;
    }

    var unarchivedVolumes = allVolumes.filter(function(vol) {
      if (!vol || vol.archived) return false;
      if (vol.id && archivedVolIds[vol.id]) return false;
      if (vol.volumeIndex && archivedVolIndices[vol.volumeIndex]) return false;
      return true;
    });

    if (unarchivedVolumes.length < 10) {
      return false;
    }

    if (!AI() || typeof AI().requestChatCompletion !== 'function' || !effectiveApi || !effectiveApi.configured) {
      return false;
    }

    storySession._isArchivingPermanentMemory = true;
    try {
      var batchVolumes = unarchivedVolumes.slice(0, 10);
      var batchVolumeIds = batchVolumes.map(function(v) { return String(v.id || ''); }).filter(Boolean);
      var batchVolumeIndices = batchVolumes.map(function(v) { return Number(v.volumeIndex) || 0; }).filter(function(n) { return n > 0; });

      var nextGroupNum = existingGroups.length + 1;
      var nextGroupLabel = '第' + nextGroupNum + '组';
      var roleDisplay = storySession.roleName || storySession.chatTitle || (storySession.preset && storySession.preset.name) || '角色';

      var formattedVolumesText = batchVolumes.map(function(vol, idx) {
        var label = vol.volumeLabel || ('第' + (vol.volumeIndex || (idx + 1)) + '卷');
        return '【' + label + '】\n' + String(vol.content || '').trim();
      }).join('\n\n');

      var pmPromptMessages = [
        {
          role: 'system',
          content:
            '你是「织梦」平行世界故事的独立永久记忆归档整理器。\n' +
            '请将当前故事累计满 10 卷的长期记忆整合成 1 组永久记忆（' + nextGroupLabel + '）。\n' +
            '严格要求：\n' +
            '1. 永久记忆正文字数必须严格控制在 200～500 字之间（不少于 200 字，不超过 500 字）。\n' +
            '2. 重点保留重要剧情经历、人物关系变化、重大事件、关键转折以及长期未解决的剧情伏笔。\n' +
            '3. 按照实际发生顺序凝练整合，严禁编造未发生的情节或设定。\n' +
            '4. 直接输出整理后的永久记忆正文，不要添加标题前缀或额外解释。'
        },
        {
          role: 'user',
          content:
            '【故事标题】' + String(storySession.storyTitle || '织梦故事') + '\n' +
            '【当前角色】' + String(roleDisplay) + '\n' +
            '【永久记忆编号】' + nextGroupLabel + '\n' +
            '【待整合的 10 卷长期记忆】\n' +
            formattedVolumesText + '\n\n' +
            '请将以上 10 卷长期记忆整合成「' + nextGroupLabel + '」永久记忆正文（严格控制在 200～500 字）：'
        }
      ];

      var res = await AI().requestChatCompletion({
        apiConfig: effectiveApi,
        model: effectiveApi.model,
        temperature: 0.2,
        messages: pmPromptMessages
      });

      var rawOut = (res && res.content) ? String(res.content).trim() : '';
      var finalPmContent = enforceDreamPermanentMemoryCharRange(rawOut, batchVolumes);
      if (!finalPmContent) {
        console.warn('[AiWorkspace] archiveDreamLongTermToPermanentMemory produced empty or out-of-range content; keeping original longTermMemories unarchived.');
        return false;
      }

      if (!S() || typeof S().saveDreamStory !== 'function') {
        return false;
      }

      var now = Date.now();
      var nextPermanentList = existingGroups.slice();
      nextPermanentList.push({
        groupIndex: nextGroupNum,
        groupLabel: nextGroupLabel,
        id: 'dream_pm_' + now + '_' + Math.random().toString(36).slice(2, 6),
        content: finalPmContent,
        sourceCount: batchVolumes.length,
        sourceVolumeIds: batchVolumeIds,
        sourceVolumeIndices: batchVolumeIndices,
        createdAt: now
      });

      var updatedLongTermList = allVolumes.map(function(vol) {
        var isTarget = (vol.id && batchVolumeIds.indexOf(vol.id) !== -1) ||
          (vol.volumeIndex && batchVolumeIndices.indexOf(vol.volumeIndex) !== -1);
        if (isTarget) {
          return Object.assign({}, vol, {
            archived: true,
            archivedGroupIndex: nextGroupNum,
            archivedAt: now
          });
        }
        return vol;
      });

      var rawMsgs = Array.isArray(storySession.messages) ? storySession.messages : [];
      var cleanMsgs = [];
      for (var i = 0; i < rawMsgs.length; i++) {
        var m = rawMsgs[i];
        if (!m || (m.role !== 'user' && m.role !== 'assistant')) continue;
        if (m.streaming && !String(m.content || '').trim() && !m.error) continue;
        cleanMsgs.push({
          id: m.id || ('dream_msg_' + now + '_' + i),
          role: m.role,
          content: String(m.content || ''),
          error: m.error ? String(m.error) : '',
          createdAt: Number(m.createdAt) || now
        });
      }

      var normalizedNextPm = normalizeLocalDreamPermanentMemories(nextPermanentList);
      var normalizedNextLtm = normalizeLocalDreamLongTermMemories(updatedLongTermList);
      var cleanStm = normalizeLocalDreamShortTermMemories(storySession.shortTermMemories);

      var saved = await S().saveDreamStory({
        id: storySession.id || '',
        sourceChatId: storySession.sourceChatId || storySession.chatId || '',
        chatTitle: storySession.chatTitle || '',
        roleName: storySession.roleName || '',
        presetSnapshot: storySession.presetSnapshot || storySession.preset || null,
        projectId: storySession.projectId || '',
        modelOverride: storySession.modelOverride || '',
        storyTitle: storySession.storyTitle || '',
        ifStorySetting: storySession.ifStorySetting || '',
        replyLengthConfig: normalizeLocalDreamReplyLengthConfig(storySession.replyLengthConfig),
        appearanceConfig: normalizeLocalDreamAppearanceConfig(storySession.appearanceConfig),
        messages: cleanMsgs,
        shortTermMemories: cleanStm,
        longTermMemories: normalizedNextLtm,
        permanentMemories: normalizedNextPm,
        createdAt: storySession.createdAt || now
      });

      if (!saved || !Array.isArray(saved.permanentMemories) || saved.permanentMemories.length < normalizedNextPm.length) {
        return false;
      }

      storySession.id = saved.id || storySession.id;
      storySession.createdAt = saved.createdAt || storySession.createdAt;
      storySession.updatedAt = saved.updatedAt || now;
      storySession.permanentMemories = normalizeLocalDreamPermanentMemories(saved.permanentMemories);
      storySession.longTermMemories = normalizeLocalDreamLongTermMemories(saved.longTermMemories);
      return true;
    } catch (pmErr) {
      console.warn('[AiWorkspace] archiveDreamLongTermToPermanentMemory failed; keeping original longTermMemories unarchived:', pmErr);
      return false;
    } finally {
      storySession._isArchivingPermanentMemory = false;
    }
  }

  function buildFallbackDreamTurnShortTermMemory(roleDisplay, userText, assistantText) {
    var roleLabel = String(roleDisplay || '角色').trim() || '角色';
    var uClean = String(userText || '').replace(/\s+/g, ' ').trim().slice(0, 60);
    var aClean = String(assistantText || '').replace(/\s+/g, ' ').trim().slice(0, 90);
    var fallback = '在本轮平行世界剧情中，用户提出或采取行动「' + uClean + '」，' + roleLabel + '对此作出回应「' + aClean + '」，推动了双方互动与关系进展。';
    return fallback;
  }

  async function archiveDreamShortTermToLongTermMemory(storySession, effectiveApi) {
    if (!storySession) return false;
    var stmList = normalizeLocalDreamShortTermMemories(storySession.shortTermMemories);
    if (stmList.length < 10) return false;

    if (!AI() || typeof AI().requestChatCompletion !== 'function' || !effectiveApi || !effectiveApi.configured) {
      return false;
    }

    var batchToArchive = stmList.slice(0, 10);
    var existingVolumes = normalizeLocalDreamLongTermMemories(storySession.longTermMemories);
    var nextVolumeNum = existingVolumes.length + 1;
    var nextVolumeLabel = '第' + nextVolumeNum + '卷';
    var roleDisplay = storySession.roleName || storySession.chatTitle || (storySession.preset && storySession.preset.name) || '角色';

    var formattedStmText = batchToArchive.map(function(entry, idx) {
      var num = entry.index || (idx + 1);
      return num + '. ' + String(entry.content || '').trim();
    }).join('\n');

    try {
      var archivePromptMessages = [
        {
          role: 'system',
          content:
            '你是「织梦」平行世界故事的独立长期记忆归档整理器。\n' +
            '请将当前故事累计满 10 条的短期记忆整合为 1 卷长期记忆（' + nextVolumeLabel + '）。\n' +
            '严格要求：\n' +
            '1. 必须忠实保留重要剧情事件、人物行为、关键对话、双方关系或情绪变化，以及尚未解决的剧情伏笔或悬念。\n' +
            '2. 必须严格按照这 10 条短期记忆的实际发生顺序（1～10）连贯整理，严禁编造未发生的情节、台词或设定。\n' +
            '3. 直接输出整理后的本卷长期记忆正文，不需要额外输出无关寒暄或解释。'
        },
        {
          role: 'user',
          content:
            '【故事标题】' + String(storySession.storyTitle || '织梦故事') + '\n' +
            '【当前角色】' + String(roleDisplay) + '\n' +
            '【归档卷号】' + nextVolumeLabel + '\n' +
            '【待归档的 10 条短期记忆（按实际发生顺序 1～10）】\n' +
            formattedStmText + '\n\n' +
            '请将以上 10 条短期记忆按实际发生顺序整合为「' + nextVolumeLabel + '」长期记忆正文：'
        }
      ];

      var res = await AI().requestChatCompletion({
        apiConfig: effectiveApi,
        model: effectiveApi.model,
        temperature: 0.2,
        messages: archivePromptMessages
      });

      var rawVolumeContent = (res && res.content) ? String(res.content).trim() : '';
      rawVolumeContent = rawVolumeContent
        .replace(/^[\[【(（]?第\s*\d+\s*卷[\]】)）]?[:：\-—\s]*/, '')
        .trim();

      if (!rawVolumeContent) {
        console.warn('[AiWorkspace] archiveDreamShortTermToLongTermMemory returned empty content; keeping original shortTermMemories.');
        return false;
      }

      var nextLongTermList = existingVolumes.slice();
      nextLongTermList.push({
        volumeIndex: nextVolumeNum,
        volumeLabel: nextVolumeLabel,
        id: 'dream_ltm_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
        content: rawVolumeContent,
        sourceCount: batchToArchive.length,
        archived: false,
        archivedGroupIndex: 0,
        archivedAt: 0,
        createdAt: Date.now()
      });

      if (!S() || typeof S().saveDreamStory !== 'function') {
        return false;
      }

      var rawMsgs = Array.isArray(storySession.messages) ? storySession.messages : [];
      var cleanMsgs = [];
      for (var i = 0; i < rawMsgs.length; i++) {
        var m = rawMsgs[i];
        if (!m || (m.role !== 'user' && m.role !== 'assistant')) continue;
        if (m.streaming && !String(m.content || '').trim() && !m.error) continue;
        cleanMsgs.push({
          id: m.id || ('dream_msg_' + Date.now() + '_' + i),
          role: m.role,
          content: String(m.content || ''),
          error: m.error ? String(m.error) : '',
          createdAt: Number(m.createdAt) || Date.now()
        });
      }

      var normalizedNextLtm = normalizeLocalDreamLongTermMemories(nextLongTermList);
      var cleanPm = normalizeLocalDreamPermanentMemories(storySession.permanentMemories);
      var saved = await S().saveDreamStory({
        id: storySession.id || '',
        sourceChatId: storySession.sourceChatId || storySession.chatId || '',
        chatTitle: storySession.chatTitle || '',
        roleName: storySession.roleName || '',
        presetSnapshot: storySession.presetSnapshot || storySession.preset || null,
        projectId: storySession.projectId || '',
        modelOverride: storySession.modelOverride || '',
        storyTitle: storySession.storyTitle || '',
        ifStorySetting: storySession.ifStorySetting || '',
        replyLengthConfig: normalizeLocalDreamReplyLengthConfig(storySession.replyLengthConfig),
        appearanceConfig: normalizeLocalDreamAppearanceConfig(storySession.appearanceConfig),
        messages: cleanMsgs,
        shortTermMemories: [],
        longTermMemories: normalizedNextLtm,
        permanentMemories: cleanPm,
        createdAt: storySession.createdAt || Date.now()
      });

      if (!saved || !Array.isArray(saved.longTermMemories) || saved.longTermMemories.length < normalizedNextLtm.length) {
        return false;
      }

      storySession.id = saved.id || storySession.id;
      storySession.createdAt = saved.createdAt || storySession.createdAt;
      storySession.updatedAt = saved.updatedAt || Date.now();
      storySession.longTermMemories = normalizeLocalDreamLongTermMemories(saved.longTermMemories);
      storySession.permanentMemories = normalizeLocalDreamPermanentMemories(saved.permanentMemories);
      storySession.shortTermMemories = [];
      return true;
    } catch (archiveErr) {
      console.warn('[AiWorkspace] archiveDreamShortTermToLongTermMemory failed; keeping original shortTermMemories:', archiveErr);
      return false;
    }
  }

  async function generateDreamTurnShortTermMemory(storySession, userText, assistantText, effectiveApi) {
    if (!storySession) return null;
    var uText = String(userText || '').trim();
    var aText = String(assistantText || '').trim();
    if (!uText || !aText) return null;

    // 若上一次达到10条短期记忆时因异常尚未归档成功，先尝试归档原有10条，防止新记忆挤掉未归档记忆
    var preExistingStm = normalizeLocalDreamShortTermMemories(storySession.shortTermMemories);
    if (preExistingStm.length >= 10) {
      var preArchived = await archiveDreamShortTermToLongTermMemory(storySession, effectiveApi);
      if (!preArchived) {
        // 整理失败时严格保留原有10条短期记忆，不覆盖或丢弃原有短期记忆
        return storySession.shortTermMemories;
      }
    }

    var roleDisplay = storySession.roleName || storySession.chatTitle || (storySession.preset && storySession.preset.name) || '角色';
    var memoryText = '';

    if (AI() && typeof AI().requestChatCompletion === 'function' && effectiveApi && effectiveApi.configured) {
      try {
        var stmPromptMessages = [
          {
            role: 'system',
            content:
              '你是「织梦」平行世界故事的独立短期记忆记录器。\n' +
              '请根据用户与角色在本轮实际发生的剧情对话，提炼生成 1 条短期记忆。\n' +
              '严格要求：\n' +
              '1. 不少于 20 个字（建议 25～90 字）。\n' +
              '2. 重点记录本轮实际发生的人物行为、关键对话、具体事件以及双方关系或情绪的变化。\n' +
              '3. 只输出这一条记忆正文，不要添加序号前缀（如“1.”）、标题或额外解释。'
          },
          {
            role: 'user',
            content:
              '【故事标题】' + String(storySession.storyTitle || '织梦故事') + '\n' +
              '【当前角色】' + String(roleDisplay) + '\n' +
              '【本轮用户行动/对话】\n' + uText + '\n\n' +
              '【本轮角色回应/剧情发展】\n' + aText + '\n\n' +
              '请生成本轮剧情的短期记忆（不少于20字）：'
          }
        ];
        var res = await AI().requestChatCompletion({
          apiConfig: effectiveApi,
          model: effectiveApi.model,
          temperature: 0.2,
          messages: stmPromptMessages
        });
        var rawOut = (res && res.content) ? String(res.content).trim() : '';
        rawOut = rawOut
          .replace(/^[\s\d一二三四五六七八九十]+[\.、．:：)\）\-]\s*/, '')
          .replace(/^[\[【(（]?短期记忆[\]】)）]?[:：]?\s*/, '')
          .replace(/\s+/g, ' ')
          .trim();
        if (rawOut.length >= 20) {
          memoryText = rawOut;
        }
      } catch (stmErr) {
        console.warn('[AiWorkspace] generateDreamTurnShortTermMemory fallback used:', stmErr);
      }
    }

    if (!memoryText || memoryText.length < 20) {
      memoryText = buildFallbackDreamTurnShortTermMemory(roleDisplay, uText, aText);
    }

    var currentList = normalizeLocalDreamShortTermMemories(storySession.shortTermMemories);
    currentList.push({
      id: 'dream_stm_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
      content: memoryText,
      createdAt: Date.now()
    });
    storySession.shortTermMemories = normalizeLocalDreamShortTermMemories(currentList);
    await persistDreamStorySession(storySession);
    return storySession.shortTermMemories;
  }

  var DREAM_LTM_CONTEXT_MAX_CHARS = 6000;
  var DREAM_LTM_RECENT_FULL_VOLUMES = 4;
  var DREAM_TOTAL_CONTEXT_BUDGET_CHARS = 18000;
  var DREAM_HISTORY_MAX_MESSAGES = 24;
  var DREAM_HISTORY_MIN_RECENT_MESSAGES = 6;

  async function syncDreamStoryMemoriesFromStorage(storySession) {
    if (!storySession) return { shortTermMemories: [], longTermMemories: [], permanentMemories: [] };
    var sid = String(storySession.id || '').trim();
    if (sid && S() && typeof S().getDreamStory === 'function') {
      try {
        var persistedStory = await S().getDreamStory(sid);
        if (persistedStory && persistedStory.id === sid) {
          storySession.shortTermMemories = normalizeLocalDreamShortTermMemories(persistedStory.shortTermMemories);
          storySession.longTermMemories = normalizeLocalDreamLongTermMemories(persistedStory.longTermMemories);
          storySession.permanentMemories = normalizeLocalDreamPermanentMemories(persistedStory.permanentMemories);
        }
      } catch (readErr) {
        console.warn('[AiWorkspace] syncDreamStoryMemoriesFromStorage fallback to session state:', readErr);
      }
    }
    storySession.shortTermMemories = normalizeLocalDreamShortTermMemories(storySession.shortTermMemories);
    storySession.longTermMemories = normalizeLocalDreamLongTermMemories(storySession.longTermMemories);
    storySession.permanentMemories = normalizeLocalDreamPermanentMemories(storySession.permanentMemories);
    return {
      shortTermMemories: storySession.shortTermMemories,
      longTermMemories: storySession.longTermMemories,
      permanentMemories: storySession.permanentMemories
    };
  }

  function filterUnarchivedDreamLongTermMemories(ltmList, pmList) {
    var volumes = normalizeLocalDreamLongTermMemories(ltmList);
    var groups = normalizeLocalDreamPermanentMemories(pmList);
    if (volumes.length === 0) return [];

    var consolidatedIds = {};
    var consolidatedIndices = {};
    for (var i = 0; i < groups.length; i++) {
      var grp = groups[i];
      var gIds = Array.isArray(grp.sourceVolumeIds) ? grp.sourceVolumeIds : [];
      var gIndices = Array.isArray(grp.sourceVolumeIndices) ? grp.sourceVolumeIndices : [];
      for (var j = 0; j < gIds.length; j++) {
        if (gIds[j]) consolidatedIds[gIds[j]] = true;
      }
      for (var k = 0; k < gIndices.length; k++) {
        if (gIndices[k] > 0) consolidatedIndices[gIndices[k]] = true;
      }
    }

    // 兼容历史数据：若永久记忆组未显式记录 sourceVolumeIndices，则前 (groups.length * 10) 卷视为已整合
    var fallbackArchivedCount = groups.length * 10;
    var hasExplicitMapping = Object.keys(consolidatedIds).length > 0 || Object.keys(consolidatedIndices).length > 0;

    return volumes.filter(function(vol, idx) {
      if (!vol) return false;
      if (vol.archived) return false;
      if (vol.id && consolidatedIds[vol.id]) return false;
      if (vol.volumeIndex && consolidatedIndices[vol.volumeIndex]) return false;
      if (!hasExplicitMapping && fallbackArchivedCount > 0 && (vol.volumeIndex || (idx + 1)) <= fallbackArchivedCount) {
        return false;
      }
      return true;
    });
  }

  function selectBoundedDreamHistoryMessages(historyBeforeTurn, systemPromptLength, userTextLength) {
    var list = Array.isArray(historyBeforeTurn) ? historyBeforeTurn : [];
    var validMsgs = [];
    for (var i = 0; i < list.length; i++) {
      var m = list[i];
      if (!m || (m.role !== 'user' && m.role !== 'assistant')) continue;
      if (m.error && !String(m.content || '').trim()) continue;
      var text = String(m.content || '').trim();
      if (!text) continue;
      validMsgs.push({ role: m.role, content: text });
    }
    if (validMsgs.length === 0) return [];

    // 优先保证包含永久记忆的系统上下文不被挤压，剩余容量分配给普通历史对话消息
    var reservedChars = (Number(systemPromptLength) || 0) + (Number(userTextLength) || 0);
    var historyCharBudget = Math.max(2400, DREAM_TOTAL_CONTEXT_BUDGET_CHARS - reservedChars);

    var selectedReversed = [];
    var usedChars = 0;
    var maxCount = Math.min(DREAM_HISTORY_MAX_MESSAGES, validMsgs.length);

    for (var idx = validMsgs.length - 1; idx >= 0 && selectedReversed.length < maxCount; idx--) {
      var msg = validMsgs[idx];
      var msgLen = msg.content.length;
      if (selectedReversed.length >= DREAM_HISTORY_MIN_RECENT_MESSAGES && (usedChars + msgLen > historyCharBudget)) {
        break;
      }
      selectedReversed.push(msg);
      usedChars += msgLen;
    }

    return selectedReversed.reverse();
  }

  function condenseHistoricalDreamVolumeContent(rawContent, maxChars) {
    var text = String(rawContent || '').trim();
    var limit = Math.max(120, Number(maxChars) || 360);
    if (text.length <= limit) return text;

    var sentences = text
      .split(/(?<=[。！？；!?;…\n])/)
      .map(function(s) { return s.trim(); })
      .filter(Boolean);

    if (sentences.length <= 2) {
      return text.slice(0, limit - 1) + '…';
    }

    var keyPattern = /伏笔|未解|悬念|秘密|线索|约定|承诺|誓言|转折|冲突|危机|决定|真相|关系|态度|信任|误会|发现|暴露|受伤|离开|重逢|关键/;
    var pickedIndices = {};
    pickedIndices[0] = true;
    pickedIndices[sentences.length - 1] = true;

    for (var i = 1; i < sentences.length - 1; i++) {
      if (keyPattern.test(sentences[i])) {
        pickedIndices[i] = true;
      }
    }

    var ordered = [];
    var currentLen = 0;
    for (var j = 0; j < sentences.length; j++) {
      if (!pickedIndices[j]) continue;
      var piece = sentences[j];
      if (currentLen + piece.length > limit && ordered.length > 0) {
        break;
      }
      ordered.push(piece);
      currentLen += piece.length;
    }

    if (ordered.length < sentences.length) {
      for (var k = 1; k < sentences.length - 1 && currentLen < limit * 0.85; k++) {
        if (pickedIndices[k]) continue;
        var extra = sentences[k];
        if (currentLen + extra.length <= limit) {
          pickedIndices[k] = true;
          currentLen += extra.length;
        }
      }
      ordered = [];
      for (var m = 0; m < sentences.length; m++) {
        if (pickedIndices[m]) ordered.push(sentences[m]);
      }
    }

    var joined = ordered.join('');
    if (joined.length > limit) {
      joined = joined.slice(0, limit - 1) + '…';
    }
    return joined;
  }

  function buildBoundedDreamLongTermMemoryLines(ltmList) {
    var volumes = normalizeLocalDreamLongTermMemories(ltmList).slice().sort(function(a, b) {
      return (Number(a.volumeIndex) || 0) - (Number(b.volumeIndex) || 0);
    });
    if (volumes.length === 0) return [];

    var fullEntries = volumes.map(function(vol, idx) {
      var label = vol.volumeLabel || ('第' + (vol.volumeIndex || (idx + 1)) + '卷');
      var body = String(vol.content || '').trim();
      return {
        label: label,
        body: body,
        formatted: '【' + label + '】\n' + body
      };
    });

    var totalChars = fullEntries.reduce(function(sum, item) {
      return sum + item.formatted.length;
    }, 0);

    if (totalChars <= DREAM_LTM_CONTEXT_MAX_CHARS) {
      return fullEntries.map(function(item) { return item.formatted; });
    }

    var recentCount = Math.min(DREAM_LTM_RECENT_FULL_VOLUMES, fullEntries.length);
    var splitIndex = fullEntries.length - recentCount;
    var recentEntries = fullEntries.slice(splitIndex);
    var earlierEntries = fullEntries.slice(0, splitIndex);

    var recentBudget = Math.floor(DREAM_LTM_CONTEXT_MAX_CHARS * 0.68);
    var perRecentCap = Math.max(450, Math.floor(recentBudget / Math.max(1, recentEntries.length)));
    var preparedRecent = recentEntries.map(function(item) {
      var body = item.body.length > perRecentCap
        ? condenseHistoricalDreamVolumeContent(item.body, perRecentCap)
        : item.body;
      return '【' + item.label + '（近期剧情卷宗）】\n' + body;
    });

    var usedRecentChars = preparedRecent.reduce(function(sum, s) { return sum + s.length; }, 0);
    var remainingHistoricalBudget = Math.max(800, DREAM_LTM_CONTEXT_MAX_CHARS - usedRecentChars);
    var perHistoricalCap = Math.max(140, Math.floor(remainingHistoricalBudget / Math.max(1, earlierEntries.length)));

    var preparedEarlier = earlierEntries.map(function(item) {
      var condensed = condenseHistoricalDreamVolumeContent(item.body, perHistoricalCap);
      return '【' + item.label + '（重要历史事件与伏笔摘要）】\n' + condensed;
    });

    return preparedEarlier.concat(preparedRecent);
  }

  function buildDreamStoryPromptMessages(storySession, historyBeforeTurn, userText, matchedWorldBookEntries, personalization, projectInstructions) {
    var preset = storySession.presetSnapshot || storySession.preset || null;
    var baseSystemPrompt = '';
    if (AI() && typeof AI().composeSystemPrompt === 'function') {
      baseSystemPrompt = AI().composeSystemPrompt({
        personalization: personalization,
        preset: preset,
        projectInstructions: projectInstructions || '',
        worldBookEntries: Array.isArray(matchedWorldBookEntries) ? matchedWorldBookEntries : [],
        shortTermSummary: '',
        memories: [],
        crossChatContexts: []
      });
    } else if (preset && preset.systemPrompt) {
      baseSystemPrompt = String(preset.systemPrompt).trim();
    }

    var roleLines = [];
    var roleDisplay = (preset && preset.name) || storySession.roleName || storySession.chatTitle || '当前角色';
    roleLines.push('- 你的角色名称/身份：' + roleDisplay);
    if (preset && preset.description) {
      roleLines.push('- 角色简介、性格与人物背景：' + String(preset.description).trim());
    }
    if (preset && preset.replyStyle) {
      roleLines.push('- 角色说话风格：' + String(preset.replyStyle).trim());
    }
    if (preset && preset.detailLevel) {
      roleLines.push('- 表达详略偏好：' + String(preset.detailLevel).trim());
    }
    if (preset && preset.systemPrompt) {
      roleLines.push('- 角色核心设定与相关提示词：\n' + String(preset.systemPrompt).trim());
    }

    var ifSettingText = String(storySession.ifStorySetting || '').trim();
    var replyLenCfg = normalizeLocalDreamReplyLengthConfig(storySession.replyLengthConfig);
    var dreamSection =
      '【织梦 · IF 平行世界剧情背景】\n' +
      '当前对话位于知屿「织梦」平行世界剧情空间（故事标题：' + String(storySession.storyTitle || '织梦故事') + '）。\n' +
      roleLines.join('\n') + '\n' +
      '- 平行世界 IF 故事设定：\n' +
      (ifSettingText || '（未额外指定特殊背景，请保持角色原有性格与身份在平行世界中自然展开剧情互动）') + '\n' +
      '- 请完整继承上述角色预设中的角色名称、性格、身份、人物背景与提示词，将其与平行世界 IF 故事设定结合作为剧情基础，自然推进织梦剧情互动。\n\n' +
      '【织梦 · 酒馆式沉浸剧情叙事与篇幅要求】\n' +
      '1. 叙事方式：你必须采用「酒馆式（Tavern Roleplay）沉浸剧情叙事」，严禁使用普通 AI 助手的简短问答、总结陈词或客服式回复。\n' +
      '2. 描写细腻度：请丰富铺陈当前场景的环境氛围（光影、声响、气息、空间细节）、人物的肢体动作、眼神与微表情神态、细腻的心理活动以及贴合人设语气的自然人物对话。\n' +
      '3. 剧情推进：根据剧情上下文与用户的最新发言/行动自然承接并向前推进故事，留下可供用户继续互动的剧情落点，不要替用户做决定或抢夺用户的台词。\n' +
      '4. 回复字数范围（严格执行）：本次回复的【实际中文字数】必须控制在 ' + replyLenCfg.minChars + '～' + replyLenCfg.maxChars + ' 字之间（当前设置：' + replyLenCfg.label + ' · ' + replyLenCfg.rangeText + '）。\n' +
      '5. 完整性与质量约束：请在上述字数范围内完整收束本轮场景与对话，避免在句子中途截断；严禁为了凑字数而原地重复内容、堆砌空洞辞藻或添加无意义的流水账描写。';

    var pmList = normalizeLocalDreamPermanentMemories(storySession.permanentMemories).slice().sort(function(a, b) {
      return (Number(a.groupIndex) || 0) - (Number(b.groupIndex) || 0);
    });
    var allLtmList = normalizeLocalDreamLongTermMemories(storySession.longTermMemories);
    // 已整合进永久记忆的长期记忆卷宗不再重复全文注入，仅注入尚未整合进永久记忆的长期记忆卷宗
    var activeLtmList = filterUnarchivedDreamLongTermMemories(allLtmList, pmList).sort(function(a, b) {
      return (Number(a.volumeIndex) || 0) - (Number(b.volumeIndex) || 0);
    });
    var stmList = normalizeLocalDreamShortTermMemories(storySession.shortTermMemories).slice().sort(function(a, b) {
      return (Number(a.index) || 0) - (Number(b.index) || 0);
    });

    var memorySections = [];
    if (pmList.length > 0 || activeLtmList.length > 0 || stmList.length > 0) {
      var memoryDirective =
        '【当前 IF 世界专属剧情记忆（按时间先后顺序排列）】\n' +
        '重要指令：以下永久记忆、长期记忆卷宗与短期记忆均仅属于当前 IF 平行世界故事。你必须结合永久记忆、长期记忆和短期记忆，参考其中已发生的重要经历、人物关系变化、关键对话与未解决的剧情伏笔，严格保持人物关系、重要经历与剧情发展的连续性，不得遗忘或违背已发生的事实，也不要将记忆条目直接复述为系统提示。';
      memorySections.push(memoryDirective);
    }

    if (pmList.length > 0) {
      var pmLines = pmList.map(function(grp, idx) {
        var gLabel = grp.groupLabel || ('第' + (grp.groupIndex || (idx + 1)) + '组');
        return '【' + gLabel + '】\n' + String(grp.content || '').trim();
      });
      memorySections.push(
        '【一、永久记忆（按时间顺序：第1组 → 第' + pmList.length + '组，核心剧情脉络最高优先级）】\n' +
        pmLines.join('\n\n')
      );
    }

    if (activeLtmList.length > 0) {
      var boundedLtmLines = buildBoundedDreamLongTermMemoryLines(activeLtmList);
      var firstVolLabel = activeLtmList[0].volumeLabel || ('第' + activeLtmList[0].volumeIndex + '卷');
      var lastVolLabel = activeLtmList[activeLtmList.length - 1].volumeLabel || ('第' + activeLtmList[activeLtmList.length - 1].volumeIndex + '卷');
      var volRangeText = activeLtmList.length === 1 ? firstVolLabel : (firstVolLabel + ' → ' + lastVolLabel);
      memorySections.push(
        '【二、未归档入永久记忆的长期记忆卷宗（按时间顺序：' + volRangeText + '）】\n' +
        boundedLtmLines.join('\n\n')
      );
    }

    if (stmList.length > 0) {
      var stmLines = stmList.map(function(item, idx) {
        var num = item.index || (idx + 1);
        return num + '. ' + String(item.content || '').trim();
      });
      memorySections.push(
        '【三、近期短期记忆（按时间顺序：1～' + stmList.length + '）】\n' +
        stmLines.join('\n')
      );
    }

    var fullSystemPrompt = baseSystemPrompt
      ? (baseSystemPrompt + '\n\n' + dreamSection)
      : dreamSection;
    if (memorySections.length > 0) {
      fullSystemPrompt += '\n\n' + memorySections.join('\n\n');
    }

    var currentUserText = String(userText || '');
    var boundedHistory = selectBoundedDreamHistoryMessages(
      historyBeforeTurn,
      fullSystemPrompt.length,
      currentUserText.length
    );

    var out = [{ role: 'system', content: fullSystemPrompt }];
    for (var i = 0; i < boundedHistory.length; i++) {
      out.push(boundedHistory[i]);
    }
    out.push({ role: 'user', content: currentUserText });
    return out;
  }

  async function openDreamCreateStoryPage(page) {
    if (!page) return;
    var layer = page.querySelector('#aiw-dream-layer');
    if (!layer) {
      layer = document.createElement('div');
      layer.id = 'aiw-dream-layer';
      layer.className = 'aiw-settings-layer aiw-dream-layer';
      page.appendChild(layer);
    }
    layer.hidden = false;

    var presets = [];
    try {
      if (S() && typeof S().listPresets === 'function') {
        presets = await S().listPresets();
        if (Array.isArray(presets)) {
          _state.presets = presets.slice();
        }
      } else if (Array.isArray(_state.presets)) {
        presets = _state.presets.slice();
      }
    } catch (_) {
      presets = Array.isArray(_state.presets) ? _state.presets.slice() : [];
    }

    if (_dreamDraft.selectedPresetId && !presets.some(function(p) { return p && p.id === _dreamDraft.selectedPresetId; })) {
      _dreamDraft.selectedPresetId = '';
    }
    if (!_dreamDraft.selectedPresetId && presets.length > 0) {
      var defaultMatch = presets.find(function(p) { return p && p.isDefault; })
        || (_state.activePreset && presets.find(function(p) { return p && p.id === _state.activePreset.id; }))
        || presets[0];
      _dreamDraft.selectedPresetId = defaultMatch ? defaultMatch.id : presets[0].id;
    }

    var presetListHtml = '';
    if (presets.length === 0) {
      presetListHtml = '<div class="aiw-picker-empty">暂无角色预设，请先在知屿「设置 → 预设」中创建角色预设</div>';
    } else {
      presetListHtml =
        '<div class="aiw-picker-list" id="aiw-dream-role-list" role="listbox" aria-label="选择角色预设">' +
          presets.map(function(preset) {
            var isSelected = preset.id === _dreamDraft.selectedPresetId;
            var info = resolveDreamPresetRoleInfo(preset);
            var badges = [];
            if (info.isDefault) {
              badges.push('<span class="aiw-mini-badge">默认</span>');
            }
            if (info.replyStyle) {
              badges.push('<span class="aiw-mini-badge">' + escapeHtml(info.replyStyle) + '</span>');
            }
            var badgesHtml = badges.length > 0 ? (' ' + badges.join(' ')) : '';
            return (
              '<button type="button" class="aiw-picker-item' + (isSelected ? ' is-selected' : '') + '" data-dream-preset-id="' + escapeHtml(preset.id) + '" role="option" aria-selected="' + (isSelected ? 'true' : 'false') + '">' +
                '<span class="aiw-picker-icon">' + info.avatarHtml + '</span>' +
                '<div class="aiw-picker-text">' +
                  '<div class="aiw-picker-title">' + escapeHtml(info.roleName) + badgesHtml + '</div>' +
                  '<div class="aiw-picker-desc">' + escapeHtml(info.desc) + '</div>' +
                '</div>' +
                '<span class="aiw-picker-check">' + (isSelected ? '<i class="fa-solid fa-check"></i>' : '') + '</span>' +
              '</button>'
            );
          }).join('') +
        '</div>';
    }

    layer.innerHTML =
      '<div class="aiw-st-topbar">' +
        '<button type="button" class="aiw-circle-btn" id="aiw-dream-create-back-btn" title="返回织梦" aria-label="返回织梦">' +
          '<i class="fa-solid fa-angle-left"></i>' +
        '</button>' +
        '<div class="aiw-st-topbar-title">开启新故事</div>' +
        '<div class="aiw-st-topbar-spacer"></div>' +
      '</div>' +
      '<div class="aiw-st-scroll">' +
        '<div class="aiw-st-group-title">1. 选择角色预设</div>' +
        '<div class="aiw-st-card aiw-st-pad">' +
          '<div class="aiw-field-head" style="margin-bottom:10px;">' +
            '<span class="aiw-field-label" style="margin-bottom:0;">从「预设」中选择角色预设</span>' +
            '<span class="aiw-char-meta">' + (presets.length ? ('共 ' + presets.length + ' 个角色预设') : '暂无预设') + '</span>' +
          '</div>' +
          presetListHtml +
        '</div>' +

        '<div class="aiw-st-group-title">2. IF 故事设定</div>' +
        '<div class="aiw-st-card aiw-st-pad">' +
          '<label class="aiw-field-label" for="aiw-dream-if-input">平行世界故事背景</label>' +
          '<textarea class="aiw-field-textarea" id="aiw-dream-if-input" rows="5" placeholder="自由填写平行世界的故事背景、世界观或开场情境设定...">' + escapeHtml(_dreamDraft.ifStorySetting || '') + '</textarea>' +
        '</div>' +

        '<div style="padding:20px 0 12px;">' +
          '<button type="button" class="aiw-st-btn-primary" id="aiw-dream-enter-btn" style="width:100%;height:44px;border-radius:14px;font-size:15px;font-weight:600;">进入织梦</button>' +
        '</div>' +
      '</div>';

    var backBtn = layer.querySelector('#aiw-dream-create-back-btn');
    if (backBtn) {
      backBtn.addEventListener('click', function() {
        var ta = layer.querySelector('#aiw-dream-if-input');
        if (ta) _dreamDraft.ifStorySetting = ta.value || '';
        openDreamWeavePage(page);
      });
    }

    var ifInput = layer.querySelector('#aiw-dream-if-input');
    if (ifInput) {
      ifInput.addEventListener('input', function() {
        _dreamDraft.ifStorySetting = ifInput.value || '';
      });
    }

    var roleButtons = layer.querySelectorAll('[data-dream-preset-id]');
    roleButtons.forEach(function(btn) {
      btn.addEventListener('click', function() {
        var pid = btn.getAttribute('data-dream-preset-id') || '';
        _dreamDraft.selectedPresetId = pid;
        roleButtons.forEach(function(itemBtn) {
          var matched = itemBtn.getAttribute('data-dream-preset-id') === pid;
          itemBtn.classList.toggle('is-selected', matched);
          itemBtn.setAttribute('aria-selected', matched ? 'true' : 'false');
          var checkEl = itemBtn.querySelector('.aiw-picker-check');
          if (checkEl) {
            checkEl.innerHTML = matched ? '<i class="fa-solid fa-check"></i>' : '';
          }
        });
      });
    });

    var enterBtn = layer.querySelector('#aiw-dream-enter-btn');
    if (enterBtn) {
      enterBtn.addEventListener('click', async function() {
        if (ifInput) _dreamDraft.ifStorySetting = ifInput.value || '';
        if (!_dreamDraft.selectedPresetId) {
          notifyToast('请先选择一个角色预设');
          return;
        }
        var chosenPreset = presets.find(function(p) { return p && p.id === _dreamDraft.selectedPresetId; });
        if (!chosenPreset) {
          notifyToast('请先选择一个有效的角色预设');
          return;
        }
        var info = resolveDreamPresetRoleInfo(chosenPreset);
        var rawIfText = String(_dreamDraft.ifStorySetting || '').trim();
        var firstLine = rawIfText.split(/\r?\n/)[0].trim();
        var storyTitle = firstLine
          ? (firstLine.length > 18 ? firstLine.slice(0, 18) + '…' : firstLine)
          : ('平行世界 · ' + info.roleName);
        var newSession = {
          id: '',
          sourcePresetId: info.presetId,
          presetId: info.presetId,
          sourceChatId: '',
          chatId: '',
          chatTitle: info.roleName,
          roleName: info.roleName,
          avatarHtml: info.avatarHtml,
          presetSnapshot: info.presetSnapshot,
          preset: info.presetSnapshot,
          projectId: '',
          modelOverride: '',
          storyTitle: storyTitle,
          ifStorySetting: rawIfText,
          replyLengthConfig: normalizeLocalDreamReplyLengthConfig({ mode: 'medium-long' }),
          appearanceConfig: normalizeLocalDreamAppearanceConfig(null),
          messages: [],
          shortTermMemories: [],
          longTermMemories: [],
          permanentMemories: [],
          createdAt: Date.now(),
          updatedAt: Date.now(),
          isStreaming: false,
          abortController: null
        };
        await persistDreamStorySession(newSession);
        _dreamDraft.ifStorySetting = '';
        openDreamStoryChatPage(page, newSession);
      });
    }

    requestAnimationFrame(function() {
      layer.classList.add('open');
    });
  }

  async function persistDreamStorySession(storySession) {
    if (!storySession || !S() || typeof S().saveDreamStory !== 'function') return storySession;
    try {
      var rawMsgs = Array.isArray(storySession.messages) ? storySession.messages : [];
      var cleanMsgs = [];
      for (var i = 0; i < rawMsgs.length; i++) {
        var m = rawMsgs[i];
        if (!m || (m.role !== 'user' && m.role !== 'assistant')) continue;
        if (m.streaming && !String(m.content || '').trim() && !m.error) continue;
        var cleanItem = {
          id: m.id || ('dream_msg_' + Date.now() + '_' + i),
          role: m.role,
          content: String(m.content || ''),
          model: m.model ? String(m.model) : '',
          error: m.error ? String(m.error) : '',
          aborted: !!m.aborted,
          createdAt: Number(m.createdAt) || Date.now()
        };
        if (m.editedAt) {
          cleanItem.editedAt = Number(m.editedAt) || Date.now();
        }
        if (m.quote && typeof m.quote === 'object' && m.quote.content) {
          cleanItem.quote = {
            id: String(m.quote.id || ''),
            role: m.quote.role === 'assistant' ? 'assistant' : 'user',
            content: String(m.quote.content || '')
          };
        }
        if (m.translations && typeof m.translations === 'object') {
          cleanItem.translations = JSON.parse(JSON.stringify(m.translations));
        }
        cleanMsgs.push(cleanItem);
      }
      var cleanReplyLengthConfig = normalizeLocalDreamReplyLengthConfig(storySession.replyLengthConfig);
      var cleanAppearanceConfig = normalizeLocalDreamAppearanceConfig(storySession.appearanceConfig);
      var cleanShortTermMemories = normalizeLocalDreamShortTermMemories(storySession.shortTermMemories);
      var cleanLongTermMemories = normalizeLocalDreamLongTermMemories(storySession.longTermMemories);
      var cleanPermanentMemories = normalizeLocalDreamPermanentMemories(storySession.permanentMemories);
      storySession.replyLengthConfig = cleanReplyLengthConfig;
      storySession.appearanceConfig = cleanAppearanceConfig;
      storySession.shortTermMemories = cleanShortTermMemories;
      storySession.longTermMemories = cleanLongTermMemories;
      storySession.permanentMemories = cleanPermanentMemories;
      var activePresetSnapshot = storySession.presetSnapshot || storySession.preset || null;
      var sourcePresetId = storySession.sourcePresetId || storySession.presetId || (activePresetSnapshot && activePresetSnapshot.id) || '';
      var roleName = storySession.roleName || (activePresetSnapshot && activePresetSnapshot.name) || storySession.chatTitle || '未命名角色';
      var saved = await S().saveDreamStory({
        id: storySession.id || '',
        sourcePresetId: sourcePresetId,
        presetId: sourcePresetId,
        sourceChatId: storySession.sourceChatId || storySession.chatId || '',
        chatTitle: storySession.chatTitle || roleName,
        roleName: roleName,
        presetSnapshot: activePresetSnapshot,
        projectId: storySession.projectId || '',
        modelOverride: storySession.modelOverride || '',
        storyTitle: storySession.storyTitle || '',
        ifStorySetting: storySession.ifStorySetting || '',
        replyLengthConfig: cleanReplyLengthConfig,
        promptConfig: storySession.promptConfig || null,
        writingStyleConfig: storySession.writingStyleConfig || null,
        appearanceConfig: cleanAppearanceConfig,
        messages: cleanMsgs,
        shortTermMemories: cleanShortTermMemories,
        longTermMemories: cleanLongTermMemories,
        permanentMemories: cleanPermanentMemories,
        createdAt: storySession.createdAt || Date.now()
      });
      if (saved && saved.id) {
        storySession.id = saved.id;
        storySession.createdAt = saved.createdAt;
        storySession.updatedAt = saved.updatedAt;
        storySession.replyLengthConfig = normalizeLocalDreamReplyLengthConfig(saved.replyLengthConfig);
        storySession.appearanceConfig = normalizeLocalDreamAppearanceConfig(saved.appearanceConfig || cleanAppearanceConfig);
        storySession.shortTermMemories = normalizeLocalDreamShortTermMemories(saved.shortTermMemories);
        storySession.longTermMemories = normalizeLocalDreamLongTermMemories(saved.longTermMemories);
        storySession.permanentMemories = normalizeLocalDreamPermanentMemories(saved.permanentMemories);
      }
    } catch (saveErr) {
      console.warn('[AiWorkspace] persistDreamStorySession failed:', saveErr);
    }
    return storySession;
  }

  async function hydrateDreamStorySessionRole(storySession) {
    if (!storySession) return storySession;
    storySession.replyLengthConfig = normalizeLocalDreamReplyLengthConfig(storySession.replyLengthConfig);
    storySession.appearanceConfig = normalizeLocalDreamAppearanceConfig(storySession.appearanceConfig);
    storySession.shortTermMemories = normalizeLocalDreamShortTermMemories(storySession.shortTermMemories);
    storySession.longTermMemories = normalizeLocalDreamLongTermMemories(storySession.longTermMemories);
    storySession.permanentMemories = normalizeLocalDreamPermanentMemories(storySession.permanentMemories);
    if (!storySession.preset && storySession.presetSnapshot) {
      storySession.preset = storySession.presetSnapshot;
    }
    if (!storySession.presetSnapshot && storySession.preset) {
      storySession.presetSnapshot = storySession.preset;
    }
    var pid = storySession.sourcePresetId || storySession.presetId || '';
    if (!storySession.presetSnapshot && pid && S() && typeof S().getPreset === 'function') {
      try {
        var foundPreset = await S().getPreset(pid);
        if (foundPreset) {
          var info = resolveDreamPresetRoleInfo(foundPreset);
          storySession.presetSnapshot = info.presetSnapshot;
          storySession.preset = info.presetSnapshot;
          if (!storySession.roleName) {
            storySession.roleName = info.roleName;
          }
        }
      } catch (_) {}
    }
    if (storySession.presetSnapshot && !storySession.roleName && storySession.presetSnapshot.name) {
      storySession.roleName = String(storySession.presetSnapshot.name).trim();
    }
    return storySession;
  }

  function renderDreamPermanentMemoryCardHtml(storySession) {
    var pmList = normalizeLocalDreamPermanentMemories(storySession && storySession.permanentMemories);
    var listInnerHtml = '';
    if (pmList.length === 0) {
      listInnerHtml =
        '<div style="font-size:12.5px;color:var(--aiw-hint);">暂无永久记忆，当长期记忆累计达到 10 卷时将自动整合并按第 1 组、第 2 组…保存（200～500 字）。</div>';
    } else {
      listInnerHtml =
        '<div style="display:flex;flex-direction:column;gap:8px;">' +
          pmList.map(function(entry, idx) {
            var grpLabel = entry.groupLabel || ('第' + (entry.groupIndex || (idx + 1)) + '组');
            return (
              '<div style="padding:8px 10px;border-radius:10px;background:rgba(255,255,255,0.62);border:1px solid var(--aiw-border);font-size:12.5px;line-height:1.6;color:var(--aiw-text);white-space:pre-wrap;word-break:break-word;">' +
                '<div style="font-weight:600;color:var(--aiw-pink-deep);margin-bottom:3px;">' + escapeHtml(grpLabel) + '</div>' +
                '<div>' + escapeHtml(entry.content || '') + '</div>' +
              '</div>'
            );
          }).join('') +
        '</div>';
    }
    return (
      '<div class="aiw-st-card aiw-st-pad" id="aiw-dream-pm-card" style="margin-bottom:12px;">' +
        '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:6px;">' +
          '<span class="aiw-msg-badge" style="margin-bottom:0;"><i class="fa-solid fa-gem"></i> 故事永久记忆</span>' +
          '<span class="aiw-char-meta">已生成 ' + pmList.length + ' 组</span>' +
        '</div>' +
        listInnerHtml +
      '</div>'
    );
  }

  function renderDreamLongTermMemoryCardHtml(storySession) {
    var ltmList = normalizeLocalDreamLongTermMemories(storySession && storySession.longTermMemories);
    var listInnerHtml = '';
    if (ltmList.length === 0) {
      listInnerHtml =
        '<div style="font-size:12.5px;color:var(--aiw-hint);">暂无长期记忆，当短期记忆累计达到 10 条时将自动整合并按第 1 卷、第 2 卷…归档保存。</div>';
    } else {
      listInnerHtml =
        '<div style="display:flex;flex-direction:column;gap:8px;">' +
          ltmList.map(function(entry, idx) {
            var volLabel = entry.volumeLabel || ('第' + (entry.volumeIndex || (idx + 1)) + '卷');
            var archivedBadgeHtml = entry.archived
              ? ('<span style="font-size:11px;font-weight:500;color:var(--aiw-hint);margin-left:6px;">（已归档' + (entry.archivedGroupIndex ? ('至第' + entry.archivedGroupIndex + '组') : '') + '）</span>')
              : '';
            return (
              '<div style="padding:8px 10px;border-radius:10px;background:rgba(255,255,255,0.55);border:1px solid var(--aiw-border);font-size:12.5px;line-height:1.6;color:var(--aiw-text);white-space:pre-wrap;word-break:break-word;">' +
                '<div style="font-weight:600;color:var(--aiw-pink-deep);margin-bottom:3px;">' + escapeHtml(volLabel) + archivedBadgeHtml + '</div>' +
                '<div>' + escapeHtml(entry.content || '') + '</div>' +
              '</div>'
            );
          }).join('') +
        '</div>';
    }
    return (
      '<div class="aiw-st-card aiw-st-pad" id="aiw-dream-ltm-card" style="margin-bottom:12px;">' +
        '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:6px;">' +
          '<span class="aiw-msg-badge" style="margin-bottom:0;"><i class="fa-solid fa-book-bookmark"></i> 故事长期记忆</span>' +
          '<span class="aiw-char-meta">已归档 ' + ltmList.length + ' 卷</span>' +
        '</div>' +
        listInnerHtml +
      '</div>'
    );
  }

  function renderDreamShortTermMemoryCardHtml(storySession) {
    var stmList = normalizeLocalDreamShortTermMemories(storySession && storySession.shortTermMemories);
    var listInnerHtml = '';
    if (stmList.length === 0) {
      listInnerHtml =
        '<div style="font-size:12.5px;color:var(--aiw-hint);">暂无短期记忆，每轮剧情对话结束后将自动生成并按 1～10 编号保留最近 10 条。</div>';
    } else {
      listInnerHtml =
        '<div style="display:flex;flex-direction:column;gap:6px;">' +
          stmList.map(function(entry, idx) {
            var num = entry.index || (idx + 1);
            return (
              '<div style="font-size:12.5px;line-height:1.55;color:var(--aiw-text);word-break:break-word;">' +
                '<strong style="color:var(--aiw-pink-deep);margin-right:4px;">' + num + '.</strong>' +
                escapeHtml(entry.content || '') +
              '</div>'
            );
          }).join('') +
        '</div>';
    }
    return (
      '<div class="aiw-st-card aiw-st-pad" id="aiw-dream-stm-card" style="margin-bottom:12px;">' +
        '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:6px;">' +
          '<span class="aiw-msg-badge" style="margin-bottom:0;"><i class="fa-regular fa-bookmark"></i> 故事短期记忆</span>' +
          '<span class="aiw-char-meta">' + stmList.length + ' / 10</span>' +
        '</div>' +
        listInnerHtml +
      '</div>'
    );
  }

  function refreshActiveDreamMemoryLayerCards(page, storySession) {
    if (!page || !storySession) return;
    var layer = page.querySelector('#aiw-dream-layer');
    if (!layer) return;
    var existingPmCard = layer.querySelector('#aiw-dream-pm-card');
    if (existingPmCard) {
      var tempPmWrap = document.createElement('div');
      tempPmWrap.innerHTML = renderDreamPermanentMemoryCardHtml(storySession);
      var nextPmCard = tempPmWrap.firstElementChild;
      if (nextPmCard) existingPmCard.replaceWith(nextPmCard);
    }
    var existingLtmCard = layer.querySelector('#aiw-dream-ltm-card');
    if (existingLtmCard) {
      var tempLtmWrap = document.createElement('div');
      tempLtmWrap.innerHTML = renderDreamLongTermMemoryCardHtml(storySession);
      var nextLtmCard = tempLtmWrap.firstElementChild;
      if (nextLtmCard) existingLtmCard.replaceWith(nextLtmCard);
    }
    var existingStmCard = layer.querySelector('#aiw-dream-stm-card');
    if (existingStmCard) {
      var tempStmWrap = document.createElement('div');
      tempStmWrap.innerHTML = renderDreamShortTermMemoryCardHtml(storySession);
      var nextStmCard = tempStmWrap.firstElementChild;
      if (nextStmCard) existingStmCard.replaceWith(nextStmCard);
    }
  }

  function openDreamStorySettingsPage(page, storySession) {
    if (!page || !storySession) return;
    _activeDreamSession = storySession;
    hydrateDreamStorySessionRole(storySession);

    var layer = page.querySelector('#aiw-dream-layer');
    if (!layer) {
      layer = document.createElement('div');
      layer.id = 'aiw-dream-layer';
      layer.className = 'aiw-settings-layer aiw-dream-layer';
      page.appendChild(layer);
    }
    layer.hidden = false;

    var storyTitle = storySession.storyTitle || '织梦故事';
    var roleName = storySession.roleName || storySession.chatTitle || '未命名角色';
    var stmCount = normalizeLocalDreamShortTermMemories(storySession.shortTermMemories).length;
    var ltmCount = normalizeLocalDreamLongTermMemories(storySession.longTermMemories).length;
    var pmCount = normalizeLocalDreamPermanentMemories(storySession.permanentMemories).length;
    var memorySummaryText = '短期 ' + stmCount + ' · 长期 ' + ltmCount + '卷 · 永久 ' + pmCount + '组';
    var curLenCfg = normalizeLocalDreamReplyLengthConfig(storySession.replyLengthConfig);
    var writingStyleBadgeText = curLenCfg.label + ' · ' + curLenCfg.rangeText;

    var entryCards = [
      {
        key: 'memory-bank',
        icon: 'fa-solid fa-book-bookmark',
        title: '记忆库',
        desc: '管理当前故事的短期记忆、长期记忆、永久记忆，以及后续剧情约定与未完成暗线',
        badge: memorySummaryText
      },
      {
        key: 'appearance',
        icon: 'fa-solid fa-palette',
        title: '界面美化',
        desc: '设置当前织梦故事专属主题、背景、字体和聊天气泡样式',
        badge: '故事专属'
      },
      {
        key: 'prompts',
        icon: 'fa-solid fa-wand-magic-sparkles',
        title: '预设',
        desc: '管理当前故事的织梦专属提示词、IF 世界背景与剧情推进规则',
        badge: '故事专属'
      },
      {
        key: 'writing-style',
        icon: 'fa-solid fa-feather-pointed',
        title: '文风设置',
        desc: '设置当前故事的酒馆式叙事风格、剧情回复长度（字数范围）与描写细腻程度',
        badge: writingStyleBadgeText
      }
    ];

    var cardsHtml = entryCards.map(function(item) {
      return (
        '<div class="aiw-st-card" style="margin-bottom:12px;">' +
          '<button type="button" class="aiw-st-row" data-dream-st-nav="' + escapeHtml(item.key) + '" style="padding:14px 16px;align-items:center;">' +
            '<span class="aiw-st-row-icon" style="width:38px;height:38px;border-radius:12px;display:inline-flex;align-items:center;justify-content:center;background:var(--aiw-pink-soft);color:var(--aiw-pink-deep);font-size:16px;flex-shrink:0;">' +
              '<i class="' + escapeHtml(item.icon) + '"></i>' +
            '</span>' +
            '<div style="flex:1;min-width:0;text-align:left;margin:0 10px;">' +
              '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">' +
                '<span class="aiw-st-row-label" style="font-size:15px;font-weight:600;color:var(--aiw-text);">' + escapeHtml(item.title) + '</span>' +
                '<span class="aiw-st-row-val" style="font-size:12px;color:var(--aiw-hint);white-space:nowrap;">' + escapeHtml(item.badge) + '</span>' +
              '</div>' +
              '<div class="aiw-st-row-desc" style="margin-top:4px;font-size:12.5px;line-height:1.45;color:var(--aiw-hint);">' + escapeHtml(item.desc) + '</div>' +
            '</div>' +
            '<span class="aiw-st-row-arrow"><i class="fa-solid fa-angle-right"></i></span>' +
          '</button>' +
        '</div>'
      );
    }).join('');

    var msgCount = Array.isArray(storySession.messages) ? storySession.messages.length : 0;

    layer.innerHTML =
      '<div class="aiw-st-topbar" style="border-bottom:1px solid var(--aiw-border);">' +
        '<button type="button" class="aiw-circle-btn" id="aiw-dream-settings-back-btn" title="返回剧情界面" aria-label="返回剧情界面">' +
          '<i class="fa-solid fa-angle-left"></i>' +
        '</button>' +
        '<div style="flex:1;min-width:0;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;">' +
          '<div class="aiw-st-topbar-title" style="flex:unset;width:100%;font-size:15.5px;">织梦设置</div>' +
          '<div style="font-size:11.5px;color:var(--aiw-hint);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:100%;margin-top:2px;">当前故事：' + escapeHtml(storyTitle) + ' · ' + escapeHtml(roleName) + '</div>' +
        '</div>' +
        '<div class="aiw-st-topbar-spacer"></div>' +
      '</div>' +
      '<div class="aiw-st-scroll">' +
        '<div class="aiw-st-card aiw-st-pad" style="margin-bottom:14px;">' +
          '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">' +
            '<div style="min-width:0;">' +
              '<div style="font-size:14px;font-weight:600;color:var(--aiw-text);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">' + escapeHtml(storyTitle) + '</div>' +
              '<div style="font-size:12px;color:var(--aiw-hint);margin-top:2px;">关联角色：' + escapeHtml(roleName) + ' · 共 ' + msgCount + ' 条剧情消息</div>' +
            '</div>' +
            '<span class="aiw-mini-badge">当前存档</span>' +
          '</div>' +
          '<div style="display:flex;align-items:center;gap:10px;margin-top:12px;padding-top:12px;border-top:1px solid var(--aiw-border);">' +
            '<button type="button" class="aiw-st-btn-secondary aiw-st-btn-sm" id="aiw-dream-story-export-btn" style="flex:1;display:inline-flex;align-items:center;justify-content:center;gap:6px;">' +
              '<i class="fa-solid fa-file-export"></i> 导出故事' +
            '</button>' +
            '<button type="button" class="aiw-st-btn-danger aiw-st-btn-sm" id="aiw-dream-story-delete-btn" style="flex:1;display:inline-flex;align-items:center;justify-content:center;gap:6px;">' +
              '<i class="fa-regular fa-trash-can"></i> 删除故事' +
            '</button>' +
          '</div>' +
        '</div>' +
        '<div class="aiw-st-group-title">故事配置与管理</div>' +
        cardsHtml +
      '</div>';

    var backBtn = layer.querySelector('#aiw-dream-settings-back-btn');
    if (backBtn) {
      backBtn.addEventListener('click', function() {
        openDreamStoryChatPage(page, storySession);
      });
    }

    var exportStoryBtn = layer.querySelector('#aiw-dream-story-export-btn');
    if (exportStoryBtn) {
      exportStoryBtn.addEventListener('click', async function() {
        try {
          await hydrateDreamStorySessionRole(storySession);
          var exportPayload = null;
          if (S() && typeof S().exportDreamStoryData === 'function') {
            exportPayload = await S().exportDreamStoryData(storySession);
          }
          if (!exportPayload) {
            var activePresetSnapshot = storySession.presetSnapshot || storySession.preset || null;
            var curReplyLen = normalizeLocalDreamReplyLengthConfig(storySession.replyLengthConfig);
            var exportedAt = Date.now();
            exportPayload = {
              exportType: 'wanwan_dream_weave_story',
              exportVersion: 1,
              exportedAt: exportedAt,
              exportedAtISO: new Date(exportedAt).toISOString(),
              storyInfo: {
                id: String(storySession.id || ''),
                storyTitle: storyTitle,
                roleName: roleName,
                chatTitle: storySession.chatTitle || roleName,
                sourcePresetId: storySession.sourcePresetId || storySession.presetId || (activePresetSnapshot && activePresetSnapshot.id) || '',
                projectId: storySession.projectId || '',
                modelOverride: storySession.modelOverride || '',
                createdAt: Number(storySession.createdAt) || exportedAt,
                updatedAt: Number(storySession.updatedAt) || exportedAt
              },
              id: String(storySession.id || ''),
              storyTitle: storyTitle,
              roleName: roleName,
              sourcePresetId: storySession.sourcePresetId || storySession.presetId || (activePresetSnapshot && activePresetSnapshot.id) || '',
              presetSnapshot: activePresetSnapshot ? JSON.parse(JSON.stringify(activePresetSnapshot)) : null,
              ifStorySetting: String(storySession.ifStorySetting || ''),
              messages: Array.isArray(storySession.messages) ? JSON.parse(JSON.stringify(storySession.messages)) : [],
              shortTermMemories: normalizeLocalDreamShortTermMemories(storySession.shortTermMemories),
              longTermMemories: normalizeLocalDreamLongTermMemories(storySession.longTermMemories),
              permanentMemories: normalizeLocalDreamPermanentMemories(storySession.permanentMemories),
              storySettings: {
                ifStorySetting: String(storySession.ifStorySetting || ''),
                replyLengthConfig: curReplyLen,
                writingStyleConfig: storySession.writingStyleConfig || {
                  narrativeMode: 'tavern-immersive',
                  replyLengthConfig: curReplyLen
                },
                promptConfig: storySession.promptConfig || {
                  ifStorySetting: String(storySession.ifStorySetting || '')
                },
                appearanceConfig: storySession.appearanceConfig || null
              },
              replyLengthConfig: curReplyLen,
              createdAt: Number(storySession.createdAt) || exportedAt,
              updatedAt: Number(storySession.updatedAt) || exportedAt
            };
          }

          var jsonText = JSON.stringify(exportPayload, null, 2);
          if (!jsonText) {
            throw new Error('生成导出文件内容为空');
          }

          var rawFileName = String(exportPayload.storyTitle || storyTitle || '织梦故事').trim();
          var safeFileName = rawFileName.replace(/[\\/:*?"<>|\r\n]+/g, '_').replace(/^\.+|\.+$/g, '').trim() || '织梦故事';
          if (!/\.json$/i.test(safeFileName)) {
            safeFileName += '.json';
          }

          var blob = new Blob([jsonText], { type: 'application/json;charset=utf-8' });
          var blobUrl = URL.createObjectURL(blob);
          var downloadLink = document.createElement('a');
          downloadLink.href = blobUrl;
          downloadLink.download = safeFileName;
          document.body.appendChild(downloadLink);
          downloadLink.click();
          document.body.removeChild(downloadLink);
          setTimeout(function() {
            try { URL.revokeObjectURL(blobUrl); } catch (_) {}
          }, 1500);

          notifyToast('已导出故事「' + (exportPayload.storyTitle || storyTitle) + '」');
        } catch (err) {
          var errMsg = (err && err.message) ? String(err.message) : '未知错误';
          notifyToast('导出故事失败：' + errMsg);
        }
      });
    }

    var deleteStoryBtn = layer.querySelector('#aiw-dream-story-delete-btn');
    if (deleteStoryBtn) {
      deleteStoryBtn.addEventListener('click', function() {
        var confirmBodyHtml =
          '<p class="aiw-st-modal-msg" style="margin:0 0 10px;line-height:1.6;">' +
            '确定要删除当前织梦故事「<strong>' + escapeHtml(storyTitle) + '</strong>」吗？' +
          '</p>' +
          '<div class="aiw-msg-delete-preview" style="line-height:1.55;font-size:12.5px;">' +
            '删除后，该故事的<strong>全部剧情记录</strong>（共 ' + msgCount + ' 条消息）和<strong>专属记忆</strong>（短期 ' + stmCount + ' 条、长期 ' + ltmCount + ' 卷、永久 ' + pmCount + ' 组）将被永久删除且无法恢复。<br>' +
            '<span style="color:var(--aiw-hint);">关联的原始角色预设、知屿普通聊天记录及其他织梦故事不会受到影响。</span>' +
          '</div>';
        var confirmFooterHtml =
          '<button type="button" class="aiw-st-btn-secondary aiw-st-btn-sm" id="aiw-dream-del-story-cancel">取消</button>' +
          '<button type="button" class="aiw-st-btn-danger aiw-st-btn-sm" id="aiw-dream-del-story-confirm">确认删除</button>';

        var modal = showInlineModal(page, '删除故事确认', confirmBodyHtml, confirmFooterHtml);
        if (!modal) return;

        var cancelBtn = modal.querySelector('#aiw-dream-del-story-cancel');
        if (cancelBtn) {
          cancelBtn.addEventListener('click', function() {
            closeInlineModal(page);
          });
        }

        var confirmBtn = modal.querySelector('#aiw-dream-del-story-confirm');
        if (confirmBtn) {
          confirmBtn.addEventListener('click', async function() {
            var targetId = String(storySession.id || '').trim();
            if (!targetId) {
              closeInlineModal(page);
              openDreamWeavePage(page);
              return;
            }
            if (!S() || typeof S().deleteDreamStory !== 'function') {
              notifyToast('存储模块尚未就绪，暂时无法删除');
              return;
            }
            try {
              abortDreamStreamIfRunning(storySession);
              var deletedOk = await S().deleteDreamStory(targetId);
              if (!deletedOk) {
                notifyToast('删除故事失败，请稍后重试');
                return;
              }
              closeInlineModal(page);
              notifyToast('已删除故事「' + storyTitle + '」');
              openDreamWeavePage(page);
            } catch (delErr) {
              notifyToast('删除故事失败：' + String((delErr && delErr.message) || '请稍后重试'));
            }
          });
        }
      });
    }

    var navBtns = layer.querySelectorAll('[data-dream-st-nav]');
    navBtns.forEach(function(btn) {
      btn.addEventListener('click', function() {
        var targetKey = btn.getAttribute('data-dream-st-nav') || '';
        if (targetKey) {
          openDreamSettingsSubPage(page, storySession, targetKey);
        }
      });
    });

    requestAnimationFrame(function() {
      layer.classList.add('open');
    });
  }

  function openDreamSettingsSubPage(page, storySession, subPageKey, subPageOptions) {
    if (!page || !storySession) return;
    var opts = subPageOptions && typeof subPageOptions === 'object' ? subPageOptions : {};
    _activeDreamSession = storySession;
    hydrateDreamStorySessionRole(storySession);

    var layer = page.querySelector('#aiw-dream-layer');
    if (!layer) {
      layer = document.createElement('div');
      layer.id = 'aiw-dream-layer';
      layer.className = 'aiw-settings-layer aiw-dream-layer';
      page.appendChild(layer);
    }
    layer.hidden = false;

    var storyTitle = storySession.storyTitle || '织梦故事';
    var roleName = storySession.roleName || storySession.chatTitle || '未命名角色';
    var ifSettingText = String(storySession.ifStorySetting || '').trim();
    var lenCfg = normalizeLocalDreamReplyLengthConfig(storySession.replyLengthConfig);

    var subTitle = '织梦设置';
    var bodyContentHtml = '';

    if (subPageKey === 'memory-bank') {
      subTitle = '记忆库';
      bodyContentHtml =
        '<div class="aiw-st-group-title">当前故事独立记忆库</div>' +
        renderDreamPermanentMemoryCardHtml(storySession) +
        renderDreamLongTermMemoryCardHtml(storySession) +
        renderDreamShortTermMemoryCardHtml(storySession) +
        '<div class="aiw-st-card aiw-st-pad" style="margin-bottom:12px;">' +
          '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:6px;">' +
            '<span class="aiw-msg-badge" style="margin-bottom:0;"><i class="fa-solid fa-compass-drafting"></i> 剧情约定与未完成暗线</span>' +
            '<span class="aiw-char-meta">待开放</span>' +
          '</div>' +
          '<div style="font-size:12.5px;line-height:1.55;color:var(--aiw-hint);">后续将在此处集中管理当前故事中的角色约定、长期目标与未回收暗线。</div>' +
        '</div>';
    } else if (subPageKey === 'appearance') {
      subTitle = '界面美化';
      var curApp = normalizeLocalDreamAppearanceConfig(storySession.appearanceConfig);
      var previewRoleInfo = resolveDreamPresetRoleInfo(storySession.presetSnapshot || storySession.preset || { name: roleName });
      var previewStoryNumStr = formatDreamStoryNumber(storySession.storyNumber);
      var initialPreviewBgStyle = curApp.backgroundColor ? ('background-color:' + escapeHtml(curApp.backgroundColor) + ';') : '';

      var resolveHexForColorPicker = function(rawVal, fallbackHex) {
        var s = String(rawVal || '').trim();
        if (/^#[0-9a-fA-F]{6}$/.test(s)) return s.toLowerCase();
        if (/^#[0-9a-fA-F]{3}$/.test(s)) {
          return ('#' + s[1] + s[1] + s[2] + s[2] + s[3] + s[3]).toLowerCase();
        }
        return fallbackHex || '#ffffff';
      };

      var renderDreamColorControlHtml = function(inputId, rawVal, placeholderText, fallbackHex) {
        var cleanVal = String(rawVal || '').trim();
        var fillStyle = cleanVal ? ('background-color:' + escapeHtml(cleanVal) + ';') : 'background-color:transparent;';
        var pickerHex = resolveHexForColorPicker(cleanVal, fallbackHex);
        return (
          '<div class="aiw-dream-color-control">' +
            '<label class="aiw-dream-color-swatch" title="点击选择颜色">' +
              '<span class="aiw-dream-color-swatch-fill" data-dream-color-swatch-for="' + escapeHtml(inputId) + '" style="' + fillStyle + '"></span>' +
              '<input type="color" class="aiw-dream-color-native" data-dream-color-picker-for="' + escapeHtml(inputId) + '" data-dream-color-fallback="' + escapeHtml(fallbackHex || '#ffffff') + '" value="' + escapeHtml(pickerHex) + '" aria-label="选择颜色">' +
            '</label>' +
            '<input type="text" class="aiw-field-input" id="' + escapeHtml(inputId) + '" value="' + escapeHtml(cleanVal) + '" placeholder="' + escapeHtml(placeholderText) + '">' +
          '</div>'
        );
      };

      var presetMetaMap = {
        default: { desc: '明亮清新 · 默认样式', swatches: ['#f8fafc', '#f472b6', '#ffffff'] },
        classic_tavern: { desc: '深邃羊皮纸 · 衬线沉浸', swatches: ['#1e1b29', '#342f49', '#2a253b'] },
        midnight_minimal: { desc: '纯粹暗夜 · 极简低噪', swatches: ['#121214', '#27272a', '#18181b'] },
        cherry_blossom: { desc: '柔粉夜色 · 浪漫微光', swatches: ['#1f1924', '#4a2e45', '#352132'] }
      };

      var presetsHtml = DREAM_THEME_PRESETS.map(function(p) {
        var isCurrent = curApp.themeId === p.id;
        var meta = presetMetaMap[p.id] || {
          desc: '内置视觉主题',
          swatches: [
            p.backgroundColor || '#f8fafc',
            p.userBubbleColor || p.bubbleBgUser || '#f472b6',
            p.aiBubbleColor || p.bubbleBgAssistant || '#ffffff'
          ]
        };
        var dotsHtml = meta.swatches.map(function(c) {
          return '<span class="aiw-dream-theme-swatch-dot" style="background:' + escapeHtml(c) + ';"></span>';
        }).join('');
        return (
          '<button type="button" class="aiw-dream-theme-card' + (isCurrent ? ' is-active' : '') + '" data-dream-preset-theme="' + escapeHtml(p.id) + '">' +
            '<div class="aiw-dream-theme-card-left">' +
              '<span class="aiw-dream-theme-swatches">' + dotsHtml + '</span>' +
              '<div class="aiw-dream-theme-info">' +
                '<div class="aiw-dream-theme-name">' + escapeHtml(p.name) + '</div>' +
                '<div class="aiw-dream-theme-meta">' + escapeHtml(meta.desc) + '</div>' +
              '</div>' +
            '</div>' +
            '<span class="aiw-dream-theme-check"><i class="fa-solid fa-check"></i></span>' +
          '</button>'
        );
      }).join('');

      var curUserBgVal = curApp.userBubbleColor || curApp.bubbleBgUser || '';
      var curUserColVal = curApp.userTextColor || curApp.bubbleColorUser || '';
      var curAiBgVal = curApp.aiBubbleColor || curApp.bubbleBgAssistant || '';
      var curAiColVal = curApp.aiTextColor || curApp.bubbleColorAssistant || '';

      bodyContentHtml =
        '<div class="aiw-st-group-title">整体主题方案</div>' +
        '<div class="aiw-st-card aiw-st-pad aiw-dream-full-theme-card" style="margin-bottom:12px;">' +
          '<div class="aiw-dream-full-theme-head">' +
            '<div class="aiw-dream-full-theme-head-main">' +
              '<span class="aiw-dream-app-section-icon"><i class="fa-solid fa-layer-group"></i></span>' +
              '<div class="aiw-dream-app-section-titles">' +
                '<div class="aiw-dream-app-section-title">整体主题方案</div>' +
                '<div class="aiw-dream-app-section-desc">完整保存当前故事六个美化分区（字体、背景、头像、普通气泡、九图气泡、自定义 CSS）的独立快照，跨故事共享</div>' +
              '</div>' +
            '</div>' +
          '</div>' +
          '<div class="aiw-dream-full-theme-preset-bar">' +
            '<div class="aiw-dream-full-theme-preset-select-wrap">' +
              '<label class="aiw-dream-full-theme-preset-label" for="aiw-dream-full-theme-preset-select"><i class="fa-solid fa-swatchbook"></i> 整体主题</label>' +
              '<select class="aiw-field-input aiw-dream-full-theme-preset-select" id="aiw-dream-full-theme-preset-select">' +
                '<option value="">-- 暂无已保存的整体主题 --</option>' +
              '</select>' +
            '</div>' +
            '<button type="button" class="aiw-st-btn-primary aiw-st-btn-sm aiw-dream-full-theme-preset-save-btn" id="aiw-dream-full-theme-preset-save-btn"><i class="fa-regular fa-bookmark"></i> 保存当前主题</button>' +
          '</div>' +
        '</div>' +

        '<div class="aiw-st-group-title">聊天实时预览</div>' +
        '<div class="aiw-st-card" style="margin-bottom:12px;overflow:hidden;border:1px solid var(--aiw-border);">' +
          '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding:10px 14px;border-bottom:1px solid var(--aiw-border);background:var(--aiw-surface);">' +
            '<div style="display:flex;align-items:center;gap:8px;min-width:0;">' +
              '<span class="aiw-picker-icon" style="width:28px;height:28px;font-size:13px;flex-shrink:0;">' + previewRoleInfo.avatarHtml + '</span>' +
              '<div style="min-width:0;">' +
                '<div style="font-size:13px;font-weight:600;color:var(--aiw-text);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">' +
                  '<span style="color:var(--aiw-pink-deep);margin-right:4px;">' + escapeHtml(previewStoryNumStr) + '</span>' + escapeHtml(storyTitle) +
                '</div>' +
                '<div style="font-size:11px;color:var(--aiw-hint);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">角色：' + escapeHtml(roleName) + ' · 实时预览（模拟消息）</div>' +
              '</div>' +
            '</div>' +
            '<span class="aiw-mini-badge" id="aiw-dream-app-preview-bg-badge">' + escapeHtml(curApp.backgroundColor ? ('背景：' + curApp.backgroundColor) : '默认背景') + '</span>' +
          '</div>' +
          '<div class="aiw-main aiw-dream-chat-scope" id="aiw-dream-app-preview-main" style="flex:unset;height:auto;max-height:280px;overflow-y:auto;padding:14px 16px;transition:background-color 0.15s ease;' + initialPreviewBgStyle + '">' +
            '<div class="aiw-message-list">' +
              '<div class="aiw-msg-row is-assistant">' +
                '<div class="aiw-msg-bubble aiw-md-body"' + (function() {
                  var parts = [];
                  if (curApp.aiBubbleColor || curApp.bubbleBgAssistant) parts.push('background-color:' + escapeHtml(curApp.aiBubbleColor || curApp.bubbleBgAssistant) + ';');
                  if (curApp.aiTextColor || curApp.bubbleColorAssistant) parts.push('color:' + escapeHtml(curApp.aiTextColor || curApp.bubbleColorAssistant) + ';');
                  if (curApp.fontSize) parts.push('font-size:' + escapeHtml(curApp.fontSize) + ';');
                  return parts.length ? (' style="' + parts.join('') + '"') : '';
                })() + '><div class="aiw-md"><p class="aiw-md-p">夜色渐深，窗外的风轻轻拂过檐角。' + escapeHtml(roleName) + '抬眼望向你：「准备好了吗？」</p><blockquote class="aiw-md-quote">微光在桌面摇曳，故事的新篇章正悄然展开。</blockquote><ul class="aiw-md-list"><li>观察四周线索与角色神态</li><li>随时推进下一段剧情对话</li></ul></div></div>' +
              '</div>' +
              '<div class="aiw-msg-row is-user">' +
                '<div class="aiw-msg-bubble"' + (function() {
                  var parts = [];
                  if (curApp.userBubbleColor || curApp.bubbleBgUser) parts.push('background-color:' + escapeHtml(curApp.userBubbleColor || curApp.bubbleBgUser) + ';');
                  if (curApp.userTextColor || curApp.bubbleColorUser) parts.push('color:' + escapeHtml(curApp.userTextColor || curApp.bubbleColorUser) + ';');
                  if (curApp.fontSize) parts.push('font-size:' + escapeHtml(curApp.fontSize) + ';');
                  return parts.length ? (' style="' + parts.join('') + '"') : '';
                })() + '>准备好了！</div>' +
              '</div>' +
              '<div class="aiw-msg-row is-assistant">' +
                '<div class="aiw-msg-bubble aiw-md-body"' + (function() {
                  var parts = [];
                  if (curApp.aiBubbleColor || curApp.bubbleBgAssistant) parts.push('background-color:' + escapeHtml(curApp.aiBubbleColor || curApp.bubbleBgAssistant) + ';');
                  if (curApp.aiTextColor || curApp.bubbleColorAssistant) parts.push('color:' + escapeHtml(curApp.aiTextColor || curApp.bubbleColorAssistant) + ';');
                  if (curApp.fontSize) parts.push('font-size:' + escapeHtml(curApp.fontSize) + ';');
                  return parts.length ? (' style="' + parts.join('') + '"') : '';
                })() + '><div class="aiw-md"><p class="aiw-md-p">那就出发吧。</p></div></div>' +
              '</div>' +
              '<div class="aiw-msg-row is-user">' +
                '<div class="aiw-msg-bubble"' + (function() {
                  var parts = [];
                  if (curApp.userBubbleColor || curApp.bubbleBgUser) parts.push('background-color:' + escapeHtml(curApp.userBubbleColor || curApp.bubbleBgUser) + ';');
                  if (curApp.userTextColor || curApp.bubbleColorUser) parts.push('color:' + escapeHtml(curApp.userTextColor || curApp.bubbleColorUser) + ';');
                  if (curApp.fontSize) parts.push('font-size:' + escapeHtml(curApp.fontSize) + ';');
                  return parts.length ? (' style="' + parts.join('') + '"') : '';
                })() + '>没问题，我们先沿着长廊往里走，顺便留意墙上的旧画与桌上的信笺，看看能不能找到新的线索。</div>' +
              '</div>' +
            '</div>' +
          '</div>' +
        '</div>' +

        '<div class="aiw-st-group-title">基础美化设置（独立保存在当前故事）</div>' +
        '<div class="aiw-dream-app-sections">' +

          /* 1. 主题方案 */
          '<div class="aiw-dream-app-section-card">' +
            '<div class="aiw-dream-app-section-head">' +
              '<div class="aiw-dream-app-section-head-main">' +
                '<span class="aiw-dream-app-section-icon"><i class="fa-solid fa-palette"></i></span>' +
                '<div class="aiw-dream-app-section-titles">' +
                  '<div class="aiw-dream-app-section-title">主题方案</div>' +
                  '<div class="aiw-dream-app-section-desc">一键切换内置视觉主题，或自定义当前故事专属方案名称</div>' +
                '</div>' +
              '</div>' +
            '</div>' +
            '<div class="aiw-dream-theme-grid">' + presetsHtml + '</div>' +
            '<div class="aiw-dream-app-field">' +
              '<label class="aiw-field-label" for="aiw-dream-app-name">当前主题方案名称</label>' +
              '<input type="text" class="aiw-field-input" id="aiw-dream-app-name" value="' + escapeHtml(curApp.themeName) + '" placeholder="例如：专属酒馆主题">' +
            '</div>' +
          '</div>' +

          /* 2. 聊天背景 */
          '<div class="aiw-dream-app-section-card">' +
            '<div class="aiw-dream-app-section-head">' +
              '<div class="aiw-dream-app-section-head-main">' +
                '<span class="aiw-dream-app-section-icon"><i class="fa-regular fa-image"></i></span>' +
                '<div class="aiw-dream-app-section-titles">' +
                  '<div class="aiw-dream-app-section-title">聊天背景</div>' +
                  '<div class="aiw-dream-app-section-desc">定制织梦剧情区域的背景底色、背景壁纸与透明度</div>' +
                '</div>' +
              '</div>' +
            '</div>' +
            '<div class="aiw-dream-bg-preset-bar">' +
              '<div class="aiw-dream-bg-preset-select-wrap">' +
                '<label class="aiw-dream-bg-preset-label" for="aiw-dream-bg-preset-select"><i class="fa-regular fa-image"></i> 背景预设</label>' +
                '<select class="aiw-field-input aiw-dream-bg-preset-select" id="aiw-dream-bg-preset-select">' +
                  '<option value="">-- 暂无已保存的背景预设 --</option>' +
                '</select>' +
              '</div>' +
              '<button type="button" class="aiw-st-btn-secondary aiw-st-btn-sm aiw-dream-bg-preset-save-btn" id="aiw-dream-bg-preset-save-btn"><i class="fa-regular fa-bookmark"></i> 保存预设</button>' +
            '</div>' +
            '<div class="aiw-dream-app-field">' +
              '<label class="aiw-field-label" for="aiw-dream-app-bg-color">聊天背景色</label>' +
              renderDreamColorControlHtml('aiw-dream-app-bg-color', curApp.backgroundColor, '例如：#1e1b29 或 transparent', '#1e1b29') +
            '</div>' +
            '<div class="aiw-dream-app-grid-bg">' +
              '<div class="aiw-dream-app-field" style="grid-column:1 / -1;">' +
                '<label class="aiw-field-label" for="aiw-dream-app-bg-img">背景图片 URL / 本地上传</label>' +
                '<div style="display:flex;gap:8px;align-items:center;">' +
                  '<input type="text" class="aiw-field-input" id="aiw-dream-app-bg-img" value="' + escapeHtml(curApp.backgroundImageAssetId ? '' : curApp.backgroundImage) + '" placeholder="' + escapeHtml(curApp.backgroundImageAssetId ? ('已选择本地图片：' + (curApp.backgroundImageName || '本地背景图片') + '（可输入远程 URL 覆盖）') : 'https://... 或点击右侧上传本地图片') + '" style="flex:1;">' +
                  '<button type="button" class="aiw-st-btn-secondary aiw-st-btn-sm" id="aiw-dream-app-bg-upload-btn" title="本地上传背景图" style="white-space:nowrap;"><i class="fa-solid fa-upload"></i> 本地上传</button>' +
                  '<button type="button" class="aiw-st-btn-secondary aiw-st-btn-sm" id="aiw-dream-app-bg-remove-btn" title="移除背景图" style="white-space:nowrap;color:#dc2626;"><i class="fa-solid fa-trash"></i> 移除</button>' +
                  '<input type="file" id="aiw-dream-app-bg-file" accept="image/png,image/jpeg,image/jpg,image/webp,image/gif" hidden>' +
                '</div>' +
              '</div>' +
              '<div class="aiw-dream-app-field">' +
                '<label class="aiw-field-label" for="aiw-dream-app-bg-op">背景图透明度 (0~1)</label>' +
                '<input type="number" class="aiw-field-input" id="aiw-dream-app-bg-op" min="0" max="1" step="0.05" value="' + escapeHtml(String(curApp.bgOpacity)) + '">' +
              '</div>' +
            '</div>' +
          '</div>' +

          /* 3. 消息气泡 */
          '<div class="aiw-dream-app-section-card">' +
            '<div class="aiw-dream-app-section-head">' +
              '<div class="aiw-dream-app-section-head-main">' +
                '<span class="aiw-dream-app-section-icon"><i class="fa-regular fa-comments"></i></span>' +
                '<div class="aiw-dream-app-section-titles">' +
                  '<div class="aiw-dream-app-section-title">消息气泡</div>' +
                  '<div class="aiw-dream-app-section-desc">分别设置用户与 AI 角色消息气泡的背景色及文字颜色</div>' +
                '</div>' +
              '</div>' +
            '</div>' +
            '<div class="aiw-dream-bubble-preset-bar">' +
              '<div class="aiw-dream-bubble-preset-select-wrap">' +
                '<label class="aiw-dream-bubble-preset-label" for="aiw-dream-bubble-preset-select"><i class="fa-solid fa-swatchbook"></i> 气泡预设</label>' +
                '<select class="aiw-field-input aiw-dream-bubble-preset-select" id="aiw-dream-bubble-preset-select">' +
                  '<option value="">-- 暂无已保存的气泡预设 --</option>' +
                '</select>' +
              '</div>' +
              '<button type="button" class="aiw-st-btn-secondary aiw-st-btn-sm aiw-dream-bubble-preset-save-btn" id="aiw-dream-bubble-preset-save-btn"><i class="fa-regular fa-bookmark"></i> 保存预设</button>' +
            '</div>' +
            '<div class="aiw-dream-bubble-group">' +
              '<div class="aiw-dream-bubble-group-title"><i class="fa-solid fa-user"></i> 用户消息气泡</div>' +
              '<div class="aiw-dream-app-grid-2">' +
                '<div class="aiw-dream-app-field">' +
                  '<label class="aiw-field-label" for="aiw-dream-app-bubble-bg-user">用户气泡背景色</label>' +
                  renderDreamColorControlHtml('aiw-dream-app-bubble-bg-user', curUserBgVal, '例如：#342f49', '#342f49') +
                '</div>' +
                '<div class="aiw-dream-app-field">' +
                  '<label class="aiw-field-label" for="aiw-dream-app-bubble-col-user">用户气泡文字颜色</label>' +
                  renderDreamColorControlHtml('aiw-dream-app-bubble-col-user', curUserColVal, '例如：#ffffff', '#ffffff') +
                '</div>' +
              '</div>' +
            '</div>' +
            '<div class="aiw-dream-bubble-group">' +
              '<div class="aiw-dream-bubble-group-title"><i class="fa-solid fa-wand-magic-sparkles"></i> AI 角色消息气泡</div>' +
              '<div class="aiw-dream-app-grid-2">' +
                '<div class="aiw-dream-app-field">' +
                  '<label class="aiw-field-label" for="aiw-dream-app-bubble-bg-asst">AI 气泡背景色</label>' +
                  renderDreamColorControlHtml('aiw-dream-app-bubble-bg-asst', curAiBgVal, '例如：#2a253b', '#2a253b') +
                '</div>' +
                '<div class="aiw-dream-app-field">' +
                  '<label class="aiw-field-label" for="aiw-dream-app-bubble-col-asst">AI 气泡文字颜色</label>' +
                  renderDreamColorControlHtml('aiw-dream-app-bubble-col-asst', curAiColVal, '例如：#e2d8f8', '#e2d8f8') +
                '</div>' +
              '</div>' +
            '</div>' +
          '</div>' +

          /* 4. 字体与排版 */
          '<div class="aiw-dream-app-section-card">' +
            '<div class="aiw-dream-app-section-head">' +
              '<div class="aiw-dream-app-section-head-main">' +
                '<span class="aiw-dream-app-section-icon"><i class="fa-solid fa-font"></i></span>' +
                '<div class="aiw-dream-app-section-titles">' +
                  '<div class="aiw-dream-app-section-title">字体与排版</div>' +
                  '<div class="aiw-dream-app-section-desc">导入自定义正文字体（本地文件或 URL），调整阅读字号与消息间距</div>' +
                '</div>' +
              '</div>' +
            '</div>' +
            '<div class="aiw-dream-font-preset-bar">' +
              '<div class="aiw-dream-font-preset-select-wrap">' +
                '<label class="aiw-dream-font-preset-label" for="aiw-dream-font-preset-select"><i class="fa-solid fa-swatchbook"></i> 字体预设</label>' +
                '<select class="aiw-field-input aiw-dream-font-preset-select" id="aiw-dream-font-preset-select">' +
                  '<option value="">-- 暂无已保存的字体预设 --</option>' +
                '</select>' +
              '</div>' +
              '<button type="button" class="aiw-st-btn-secondary aiw-st-btn-sm aiw-dream-font-preset-save-btn" id="aiw-dream-font-preset-save-btn"><i class="fa-regular fa-bookmark"></i> 保存预设</button>' +
            '</div>' +
            '<div class="aiw-dream-font-panel">' +
              '<div class="aiw-dream-font-status-bar">' +
                '<div class="aiw-dream-font-status-left">' +
                  '<span class="aiw-dream-font-status-label">当前正文字体：</span>' +
                  '<span class="aiw-dream-font-current-name" id="aiw-dream-app-font-current-name">' + escapeHtml(curApp.fontName || (curApp.fontSourceType ? '自定义字体' : '默认系统字体')) + '</span>' +
                  '<span class="aiw-dream-font-source-badge" id="aiw-dream-app-font-source-badge">' + escapeHtml(curApp.fontSourceType === 'upload' ? '本地上传' : (curApp.fontSourceType === 'url' ? 'URL 导入' : '默认')) + '</span>' +
                '</div>' +
                '<div class="aiw-dream-font-status-actions">' +
                  '<button type="button" class="aiw-st-btn-secondary aiw-st-btn-sm" id="aiw-dream-app-font-upload-btn"><i class="fa-solid fa-upload"></i> <span id="aiw-dream-app-font-upload-label">' + (curApp.fontSourceType ? '更换字体文件' : '上传字体文件') + '</span></button>' +
                  '<button type="button" class="aiw-st-btn-secondary aiw-st-btn-sm" id="aiw-dream-app-font-clear-btn"><i class="fa-solid fa-rotate-left"></i> 移除 / 恢复默认字体</button>' +
                  '<input type="file" id="aiw-dream-app-font-file" accept=".ttf,.otf,.woff,.woff2,font/ttf,font/otf,font/woff,font/woff2" hidden>' +
                  '<input type="hidden" id="aiw-dream-app-font" value="' + escapeHtml(curApp.fontFamily) + '">' +
                '</div>' +
              '</div>' +
              '<div class="aiw-dream-app-field">' +
                '<label class="aiw-field-label" for="aiw-dream-app-font-url">通过 URL 导入远程字体</label>' +
                '<div class="aiw-dream-font-url-row">' +
                  '<input type="url" class="aiw-field-input" id="aiw-dream-app-font-url" value="' + escapeHtml(curApp.fontUrl || '') + '" placeholder="粘贴字体文件直链地址（支持 .ttf / .otf / .woff / .woff2）">' +
                  '<button type="button" class="aiw-st-btn-secondary aiw-st-btn-sm" id="aiw-dream-app-font-url-btn" style="flex-shrink:0;"><i class="fa-solid fa-link"></i> 导入 URL 字体</button>' +
                '</div>' +
              '</div>' +
              '<div class="aiw-dream-font-hint">支持 TTF、OTF、WOFF、WOFF2 格式；导入后立即在上方预览生效，点击底部保存后持久绑定到当前故事存档。</div>' +
              '<div class="aiw-dream-font-feedback" id="aiw-dream-app-font-feedback" hidden></div>' +
            '</div>' +
            '<div class="aiw-dream-app-grid-2">' +
              '<div class="aiw-dream-app-field">' +
                '<label class="aiw-field-label" for="aiw-dream-app-fontsize">正文字号</label>' +
                '<select class="aiw-field-input" id="aiw-dream-app-fontsize">' +
                  '<option value=""' + (!curApp.fontSize ? ' selected' : '') + '>默认字号</option>' +
                  '<option value="12px"' + (curApp.fontSize === '12px' ? ' selected' : '') + '>12px（极小）</option>' +
                  '<option value="13px"' + (curApp.fontSize === '13px' ? ' selected' : '') + '>13px（较小）</option>' +
                  '<option value="13.5px"' + (curApp.fontSize === '13.5px' ? ' selected' : '') + '>13.5px（小）</option>' +
                  '<option value="14px"' + (curApp.fontSize === '14px' ? ' selected' : '') + '>14px（紧凑）</option>' +
                  '<option value="15px"' + (curApp.fontSize === '15px' ? ' selected' : '') + '>15px（标准）</option>' +
                  '<option value="15.5px"' + (curApp.fontSize === '15.5px' ? ' selected' : '') + '>15.5px（舒适）</option>' +
                  '<option value="16px"' + (curApp.fontSize === '16px' ? ' selected' : '') + '>16px（适中）</option>' +
                  '<option value="16.5px"' + (curApp.fontSize === '16.5px' ? ' selected' : '') + '>16.5px（偏大）</option>' +
                  '<option value="17px"' + (curApp.fontSize === '17px' ? ' selected' : '') + '>17px（大）</option>' +
                  '<option value="18px"' + (curApp.fontSize === '18px' ? ' selected' : '') + '>18px（较大）</option>' +
                  '<option value="19px"' + (curApp.fontSize === '19px' ? ' selected' : '') + '>19px</option>' +
                  '<option value="20px"' + (curApp.fontSize === '20px' ? ' selected' : '') + '>20px（特大）</option>' +
                  '<option value="21px"' + (curApp.fontSize === '21px' ? ' selected' : '') + '>21px</option>' +
                  '<option value="22px"' + (curApp.fontSize === '22px' ? ' selected' : '') + '>22px（超大）</option>' +
                  '<option value="23px"' + (curApp.fontSize === '23px' ? ' selected' : '') + '>23px</option>' +
                  '<option value="24px"' + (curApp.fontSize === '24px' ? ' selected' : '') + '>24px（最大）</option>' +
                '</select>' +
              '</div>' +
              '<div class="aiw-dream-app-field">' +
                '<label class="aiw-field-label" for="aiw-dream-app-msg-spacing">消息间距</label>' +
                '<input type="text" class="aiw-field-input" id="aiw-dream-app-msg-spacing" value="' + escapeHtml(curApp.messageSpacing) + '" placeholder="14px">' +
              '</div>' +
            '</div>' +
          '</div>' +

          /* 5. 头像与显示 */
          '<div class="aiw-dream-app-section-card">' +
            '<div class="aiw-dream-app-section-head">' +
              '<div class="aiw-dream-app-section-head-main">' +
                '<span class="aiw-dream-app-section-icon"><i class="fa-solid fa-sliders"></i></span>' +
                '<div class="aiw-dream-app-section-titles">' +
                  '<div class="aiw-dream-app-section-title">头像与显示</div>' +
                  '<div class="aiw-dream-app-section-desc">设置聊天头像显示开关、用户与 AI 头像图片、气泡圆角与界面信息栏</div>' +
                '</div>' +
              '</div>' +
            '</div>' +
            '<div class="aiw-dream-avatar-preset-bar">' +
              '<div class="aiw-dream-avatar-preset-select-wrap">' +
                '<label class="aiw-dream-avatar-preset-label" for="aiw-dream-avatar-preset-select"><i class="fa-regular fa-circle-user"></i> 头像预设</label>' +
                '<select class="aiw-field-input aiw-dream-avatar-preset-select" id="aiw-dream-avatar-preset-select">' +
                  '<option value="">-- 暂无已保存的头像预设 --</option>' +
                '</select>' +
              '</div>' +
              '<button type="button" class="aiw-st-btn-secondary aiw-st-btn-sm aiw-dream-avatar-preset-save-btn" id="aiw-dream-avatar-preset-save-btn"><i class="fa-regular fa-bookmark"></i> 保存预设</button>' +
            '</div>' +
            '<div class="aiw-dream-toggle-grid" style="margin-bottom:12px;">' +
              '<label class="aiw-dream-toggle-item" for="aiw-dream-app-show-avatars">' +
                '<span class="aiw-dream-toggle-label"><i class="fa-regular fa-circle-user"></i> 显示聊天头像（用户右侧 / AI 左侧）</span>' +
                '<input type="checkbox" id="aiw-dream-app-show-avatars"' + (curApp.showAvatars ? ' checked' : '') + '>' +
              '</label>' +
              '<label class="aiw-dream-toggle-item" for="aiw-dream-app-show-status">' +
                '<span class="aiw-dream-toggle-label"><i class="fa-regular fa-window-maximize"></i> 显示顶部状态栏</span>' +
                '<input type="checkbox" id="aiw-dream-app-show-status"' + (curApp.showStatusBar ? ' checked' : '') + '>' +
              '</label>' +
              '<label class="aiw-dream-toggle-item" for="aiw-dream-app-show-info">' +
                '<span class="aiw-dream-toggle-label"><i class="fa-regular fa-id-card"></i> 显示角色信息卡</span>' +
                '<input type="checkbox" id="aiw-dream-app-show-info"' + (curApp.showInfoCard ? ' checked' : '') + '>' +
              '</label>' +
            '</div>' +
            '<div class="aiw-dream-avatar-config-grid">' +
              /* 用户头像（右侧） */
              '<div class="aiw-dream-avatar-card">' +
                '<div class="aiw-dream-avatar-card-head">' +
                  '<div class="aiw-dream-avatar-thumb" id="aiw-dream-app-user-avatar-thumb">' +
                    '<i class="fa-solid fa-user"></i>' +
                  '</div>' +
                  '<div class="aiw-dream-avatar-meta">' +
                    '<div class="aiw-dream-avatar-role-line">' +
                      '<span class="aiw-dream-avatar-role-title">用户头像（右侧）</span>' +
                      '<span class="aiw-dream-avatar-source-badge" id="aiw-dream-app-user-avatar-badge">' +
                        escapeHtml(curApp.userAvatarSourceType === 'upload' ? '本地上传' : (curApp.userAvatarSourceType === 'url' ? 'URL 导入' : '默认占位')) +
                      '</span>' +
                    '</div>' +
                    '<div class="aiw-dream-avatar-name" id="aiw-dream-app-user-avatar-name">' +
                      escapeHtml((curApp.userAvatarSourceType && curApp.userAvatarName) ? curApp.userAvatarName : '未设置（使用默认占位头像）') +
                    '</div>' +
                  '</div>' +
                '</div>' +
                '<div class="aiw-dream-avatar-actions">' +
                  '<button type="button" class="aiw-st-btn-secondary aiw-st-btn-sm" id="aiw-dream-app-user-avatar-upload-btn">' +
                    '<i class="fa-solid fa-upload"></i> <span id="aiw-dream-app-user-avatar-upload-label">' + (curApp.userAvatarSourceType ? '更换本地图片' : '上传本地图片') + '</span>' +
                  '</button>' +
                  '<button type="button" class="aiw-st-btn-secondary aiw-st-btn-sm" id="aiw-dream-app-user-avatar-clear-btn">' +
                    '<i class="fa-solid fa-trash-can"></i> 移除图片' +
                  '</button>' +
                  '<input type="file" id="aiw-dream-app-user-avatar-file" accept="image/*" hidden>' +
                '</div>' +
                '<div class="aiw-dream-avatar-url-row">' +
                  '<input type="text" class="aiw-field-input" id="aiw-dream-app-user-avatar-url" value="' + escapeHtml(curApp.userAvatarSourceType === 'url' ? curApp.userAvatarUrl : '') + '" placeholder="粘贴用户头像图片 URL">' +
                  '<button type="button" class="aiw-st-btn-secondary aiw-st-btn-sm" id="aiw-dream-app-user-avatar-url-btn">URL 导入</button>' +
                '</div>' +
                '<div class="aiw-dream-font-feedback" id="aiw-dream-app-user-avatar-feedback" hidden></div>' +
              '</div>' +
              /* AI 头像（左侧） */
              '<div class="aiw-dream-avatar-card">' +
                '<div class="aiw-dream-avatar-card-head">' +
                  '<div class="aiw-dream-avatar-thumb" id="aiw-dream-app-ai-avatar-thumb">' +
                    '<i class="fa-solid fa-wand-magic-sparkles"></i>' +
                  '</div>' +
                  '<div class="aiw-dream-avatar-meta">' +
                    '<div class="aiw-dream-avatar-role-line">' +
                      '<span class="aiw-dream-avatar-role-title">AI 头像（左侧）</span>' +
                      '<span class="aiw-dream-avatar-source-badge" id="aiw-dream-app-ai-avatar-badge">' +
                        escapeHtml(curApp.aiAvatarSourceType === 'upload' ? '本地上传' : (curApp.aiAvatarSourceType === 'url' ? 'URL 导入' : '默认占位')) +
                      '</span>' +
                    '</div>' +
                    '<div class="aiw-dream-avatar-name" id="aiw-dream-app-ai-avatar-name">' +
                      escapeHtml((curApp.aiAvatarSourceType && curApp.aiAvatarName) ? curApp.aiAvatarName : '未设置（使用默认占位头像）') +
                    '</div>' +
                  '</div>' +
                '</div>' +
                '<div class="aiw-dream-avatar-actions">' +
                  '<button type="button" class="aiw-st-btn-secondary aiw-st-btn-sm" id="aiw-dream-app-ai-avatar-upload-btn">' +
                    '<i class="fa-solid fa-upload"></i> <span id="aiw-dream-app-ai-avatar-upload-label">' + (curApp.aiAvatarSourceType ? '更换本地图片' : '上传本地图片') + '</span>' +
                  '</button>' +
                  '<button type="button" class="aiw-st-btn-secondary aiw-st-btn-sm" id="aiw-dream-app-ai-avatar-clear-btn">' +
                    '<i class="fa-solid fa-trash-can"></i> 移除图片' +
                  '</button>' +
                  '<input type="file" id="aiw-dream-app-ai-avatar-file" accept="image/*" hidden>' +
                '</div>' +
                '<div class="aiw-dream-avatar-url-row">' +
                  '<input type="text" class="aiw-field-input" id="aiw-dream-app-ai-avatar-url" value="' + escapeHtml(curApp.aiAvatarSourceType === 'url' ? curApp.aiAvatarUrl : '') + '" placeholder="粘贴 AI 头像图片 URL">' +
                  '<button type="button" class="aiw-st-btn-secondary aiw-st-btn-sm" id="aiw-dream-app-ai-avatar-url-btn">URL 导入</button>' +
                '</div>' +
                '<div class="aiw-dream-font-feedback" id="aiw-dream-app-ai-avatar-feedback" hidden></div>' +
              '</div>' +
            '</div>' +
            '<div class="aiw-dream-app-grid-3">' +
              '<div class="aiw-dream-app-field">' +
                '<label class="aiw-field-label" for="aiw-dream-app-bubble-radius">气泡圆角</label>' +
                '<input type="text" class="aiw-field-input" id="aiw-dream-app-bubble-radius" value="' + escapeHtml(curApp.bubbleRadius) + '" placeholder="14px">' +
              '</div>' +
              '<div class="aiw-dream-app-field">' +
                '<label class="aiw-field-label" for="aiw-dream-app-avatar-shape">头像形状</label>' +
                '<select class="aiw-field-input" id="aiw-dream-app-avatar-shape">' +
                  '<option value="circle"' + (curApp.avatarShape === 'circle' ? ' selected' : '') + '>圆形</option>' +
                  '<option value="rounded"' + (curApp.avatarShape === 'rounded' ? ' selected' : '') + '>圆角矩形</option>' +
                  '<option value="square"' + (curApp.avatarShape === 'square' ? ' selected' : '') + '>方形</option>' +
                '</select>' +
              '</div>' +
              '<div class="aiw-dream-app-field">' +
                '<label class="aiw-field-label" for="aiw-dream-app-avatar-size">头像尺寸</label>' +
                '<input type="text" class="aiw-field-input" id="aiw-dream-app-avatar-size" value="' + escapeHtml(curApp.avatarSize) + '" placeholder="36px">' +
              '</div>' +
            '</div>' +
          '</div>' +

        '</div>' +

        '<div class="aiw-st-group-title">九图异形气泡编辑器</div>' +
        '<div class="aiw-st-card aiw-st-pad" style="margin-bottom:12px;">' +
          '<div class="aiw-dream-nineslice-preset-bar">' +
            '<div class="aiw-dream-nineslice-preset-select-wrap">' +
              '<label class="aiw-dream-nineslice-preset-label" for="aiw-dream-nineslice-preset-select"><i class="fa-solid fa-shapes"></i> 九图预设</label>' +
              '<select class="aiw-field-input aiw-dream-nineslice-preset-select" id="aiw-dream-nineslice-preset-select">' +
                '<option value="">-- 暂无已保存的九图预设 --</option>' +
              '</select>' +
            '</div>' +
            '<button type="button" class="aiw-st-btn-secondary aiw-st-btn-sm aiw-dream-nineslice-preset-save-btn" id="aiw-dream-nineslice-preset-save-btn"><i class="fa-regular fa-bookmark"></i> 保存预设</button>' +
          '</div>' +
          '<div class="aiw-dream-toggle-grid" style="margin-bottom:12px;">' +
            '<label class="aiw-dream-toggle-item" for="aiw-dream-app-nineslice-enabled">' +
              '<span class="aiw-dream-toggle-label"><i class="fa-solid fa-shapes"></i> 启用九图异形气泡样式（替代单色圆角气泡）</span>' +
              '<input type="checkbox" id="aiw-dream-app-nineslice-enabled"' + (curApp.nineSliceEnabled ? ' checked' : '') + '>' +
            '</label>' +
          '</div>' +
          '<div class="aiw-dream-nineslice-tabs" style="display:flex;gap:8px;margin-bottom:12px;">' +
            '<button type="button" class="aiw-st-btn-secondary aiw-st-btn-sm ' + (curApp.nineSliceActiveTab !== 'ai' ? 'is-active' : '') + '" id="aiw-dream-nineslice-tab-user"><i class="fa-solid fa-user"></i> 用户气泡素材</button>' +
            '<button type="button" class="aiw-st-btn-secondary aiw-st-btn-sm ' + (curApp.nineSliceActiveTab === 'ai' ? 'is-active' : '') + '" id="aiw-dream-nineslice-tab-ai"><i class="fa-solid fa-wand-magic-sparkles"></i> AI 气泡素材</button>' +
          '</div>' +
          '<div class="aiw-dream-nineslice-panel" id="aiw-dream-nineslice-panel-user" style="' + (curApp.nineSliceActiveTab === 'ai' ? 'display:none;' : '') + '">' +
            '<div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:8px;">' +
              '<span style="font-size:12.5px;font-weight:600;color:var(--aiw-text,#1e293b);">用户气泡图片（支持透明 PNG / WebP）</span>' +
              '<span class="aiw-dream-avatar-source-badge" id="aiw-dream-nineslice-user-badge">' + (curApp.userBubbleAssetId ? '已上传本地图片' : '未上传') + '</span>' +
            '</div>' +
            '<div class="aiw-dream-avatar-actions" style="margin-bottom:10px;">' +
              '<button type="button" class="aiw-st-btn-secondary aiw-st-btn-sm" id="aiw-dream-nineslice-user-crop-btn"' + (curApp.userBubbleAssetId ? '' : ' disabled') + '>' +
                '<i class="fa-solid fa-crop-simple"></i> 裁剪图片' +
              '</button>' +
              '<button type="button" class="aiw-st-btn-secondary aiw-st-btn-sm" id="aiw-dream-nineslice-user-upload-btn">' +
                '<i class="fa-solid fa-upload"></i> <span id="aiw-dream-nineslice-user-upload-label">' + (curApp.userBubbleAssetId ? '更换图片' : '选择本地图片') + '</span>' +
              '</button>' +
              '<button type="button" class="aiw-st-btn-secondary aiw-st-btn-sm" id="aiw-dream-nineslice-user-clear-btn">' +
                '<i class="fa-solid fa-trash-can"></i> 移除图片' +
              '</button>' +
              '<input type="file" id="aiw-dream-nineslice-user-file" accept="image/png,image/webp,image/*" hidden>' +
            '</div>' +
            '<div class="aiw-dream-nineslice-preview-inner" id="aiw-dream-nineslice-user-preview">' +
              '<span style="font-size:12px;color:var(--aiw-hint,#64748b);">暂无用户气泡图片，点击上方按钮选择本地 PNG/WebP 图片</span>' +
            '</div>' +
            '<div class="aiw-dream-nineslice-meta" id="aiw-dream-nineslice-user-meta" style="font-size:11.5px;color:var(--aiw-hint,#64748b);margin-top:6px;"></div>' +
            '<div class="aiw-dream-nineslice-slice-box" id="aiw-dream-nineslice-user-slice-box">' +
              '<div class="aiw-dream-nineslice-slice-head">' +
                '<span class="aiw-dream-nineslice-slice-title">九宫格切割参数（单位：原图像素 px）</span>' +
                '<span class="aiw-dream-nineslice-center-info" id="aiw-dream-nineslice-user-center-info"></span>' +
              '</div>' +
              '<div class="aiw-dream-nineslice-inputs-grid">' +
                '<div class="aiw-dream-nineslice-input-item">' +
                  '<label class="aiw-field-label" for="aiw-dream-nineslice-user-slice-left">左边距（px）</label>' +
                  '<input type="number" inputmode="numeric" step="1" min="0" class="aiw-field-input" id="aiw-dream-nineslice-user-slice-left" data-nineslice-input="1" data-nineslice-role="user" data-nineslice-edge="left" placeholder="—">' +
                '</div>' +
                '<div class="aiw-dream-nineslice-input-item">' +
                  '<label class="aiw-field-label" for="aiw-dream-nineslice-user-slice-right">右边距（px）</label>' +
                  '<input type="number" inputmode="numeric" step="1" min="0" class="aiw-field-input" id="aiw-dream-nineslice-user-slice-right" data-nineslice-input="1" data-nineslice-role="user" data-nineslice-edge="right" placeholder="—">' +
                '</div>' +
                '<div class="aiw-dream-nineslice-input-item">' +
                  '<label class="aiw-field-label" for="aiw-dream-nineslice-user-slice-top">上边距（px）</label>' +
                  '<input type="number" inputmode="numeric" step="1" min="0" class="aiw-field-input" id="aiw-dream-nineslice-user-slice-top" data-nineslice-input="1" data-nineslice-role="user" data-nineslice-edge="top" placeholder="—">' +
                '</div>' +
                '<div class="aiw-dream-nineslice-input-item">' +
                  '<label class="aiw-field-label" for="aiw-dream-nineslice-user-slice-bottom">下边距（px）</label>' +
                  '<input type="number" inputmode="numeric" step="1" min="0" class="aiw-field-input" id="aiw-dream-nineslice-user-slice-bottom" data-nineslice-input="1" data-nineslice-role="user" data-nineslice-edge="bottom" placeholder="—">' +
                '</div>' +
              '</div>' +
            '</div>' +
            '<div class="aiw-dream-nineslice-padding-box" id="aiw-dream-nineslice-user-padding-box">' +
              '<div class="aiw-dream-nineslice-padding-head">' +
                '<span class="aiw-dream-nineslice-slice-title">文字内边距（文字距九图边框内侧，0～80px）</span>' +
                '<div class="aiw-dream-nineslice-padding-head-right">' +
                  '<span class="aiw-dream-nineslice-center-info" id="aiw-dream-nineslice-user-pad-summary"></span>' +
                  '<button type="button" class="aiw-st-btn-secondary aiw-st-btn-sm" id="aiw-dream-nineslice-user-pad-reset" style="padding:3px 8px;font-size:11.5px;">恢复默认</button>' +
                '</div>' +
              '</div>' +
              '<div class="aiw-dream-nineslice-padding-grid">' +
                '<div class="aiw-dream-nineslice-pad-item">' +
                  '<div class="aiw-dream-nineslice-pad-label-row"><label class="aiw-field-label" for="aiw-dream-nineslice-user-pad-top-num">上边距</label><span class="aiw-dream-nineslice-pad-val" id="aiw-dream-nineslice-user-pad-top-val">16px</span></div>' +
                  '<div class="aiw-dream-nineslice-pad-controls">' +
                    '<input type="range" min="0" max="80" step="1" value="16" class="aiw-dream-nineslice-pad-range" id="aiw-dream-nineslice-user-pad-top-range" data-nineslice-pad-range="1" data-nineslice-role="user" data-nineslice-pad-edge="top">' +
                    '<input type="number" inputmode="numeric" min="0" max="80" step="1" value="16" class="aiw-field-input aiw-dream-nineslice-pad-num" id="aiw-dream-nineslice-user-pad-top-num" data-nineslice-pad-num="1" data-nineslice-role="user" data-nineslice-pad-edge="top">' +
                  '</div>' +
                '</div>' +
                '<div class="aiw-dream-nineslice-pad-item">' +
                  '<div class="aiw-dream-nineslice-pad-label-row"><label class="aiw-field-label" for="aiw-dream-nineslice-user-pad-bottom-num">下边距</label><span class="aiw-dream-nineslice-pad-val" id="aiw-dream-nineslice-user-pad-bottom-val">16px</span></div>' +
                  '<div class="aiw-dream-nineslice-pad-controls">' +
                    '<input type="range" min="0" max="80" step="1" value="16" class="aiw-dream-nineslice-pad-range" id="aiw-dream-nineslice-user-pad-bottom-range" data-nineslice-pad-range="1" data-nineslice-role="user" data-nineslice-pad-edge="bottom">' +
                    '<input type="number" inputmode="numeric" min="0" max="80" step="1" value="16" class="aiw-field-input aiw-dream-nineslice-pad-num" id="aiw-dream-nineslice-user-pad-bottom-num" data-nineslice-pad-num="1" data-nineslice-role="user" data-nineslice-pad-edge="bottom">' +
                  '</div>' +
                '</div>' +
                '<div class="aiw-dream-nineslice-pad-item">' +
                  '<div class="aiw-dream-nineslice-pad-label-row"><label class="aiw-field-label" for="aiw-dream-nineslice-user-pad-left-num">左边距</label><span class="aiw-dream-nineslice-pad-val" id="aiw-dream-nineslice-user-pad-left-val">20px</span></div>' +
                  '<div class="aiw-dream-nineslice-pad-controls">' +
                    '<input type="range" min="0" max="80" step="1" value="20" class="aiw-dream-nineslice-pad-range" id="aiw-dream-nineslice-user-pad-left-range" data-nineslice-pad-range="1" data-nineslice-role="user" data-nineslice-pad-edge="left">' +
                    '<input type="number" inputmode="numeric" min="0" max="80" step="1" value="20" class="aiw-field-input aiw-dream-nineslice-pad-num" id="aiw-dream-nineslice-user-pad-left-num" data-nineslice-pad-num="1" data-nineslice-role="user" data-nineslice-pad-edge="left">' +
                  '</div>' +
                '</div>' +
                '<div class="aiw-dream-nineslice-pad-item">' +
                  '<div class="aiw-dream-nineslice-pad-label-row"><label class="aiw-field-label" for="aiw-dream-nineslice-user-pad-right-num">右边距</label><span class="aiw-dream-nineslice-pad-val" id="aiw-dream-nineslice-user-pad-right-val">20px</span></div>' +
                  '<div class="aiw-dream-nineslice-pad-controls">' +
                    '<input type="range" min="0" max="80" step="1" value="20" class="aiw-dream-nineslice-pad-range" id="aiw-dream-nineslice-user-pad-right-range" data-nineslice-pad-range="1" data-nineslice-role="user" data-nineslice-pad-edge="right">' +
                    '<input type="number" inputmode="numeric" min="0" max="80" step="1" value="20" class="aiw-field-input aiw-dream-nineslice-pad-num" id="aiw-dream-nineslice-user-pad-right-num" data-nineslice-pad-num="1" data-nineslice-role="user" data-nineslice-pad-edge="right">' +
                  '</div>' +
                '</div>' +
              '</div>' +
            '</div>' +
            '<div class="aiw-dream-font-feedback" id="aiw-dream-nineslice-user-feedback" hidden></div>' +
          '</div>' +
          '<div class="aiw-dream-nineslice-panel" id="aiw-dream-nineslice-panel-ai" style="' + (curApp.nineSliceActiveTab !== 'ai' ? 'display:none;' : '') + '">' +
            '<div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:8px;">' +
              '<span style="font-size:12.5px;font-weight:600;color:var(--aiw-text,#1e293b);">AI 气泡图片（支持透明 PNG / WebP）</span>' +
              '<span class="aiw-dream-avatar-source-badge" id="aiw-dream-nineslice-ai-badge">' + (curApp.aiBubbleAssetId ? '已上传本地图片' : '未上传') + '</span>' +
            '</div>' +
            '<div class="aiw-dream-avatar-actions" style="margin-bottom:10px;">' +
              '<button type="button" class="aiw-st-btn-secondary aiw-st-btn-sm" id="aiw-dream-nineslice-ai-crop-btn"' + (curApp.aiBubbleAssetId ? '' : ' disabled') + '>' +
                '<i class="fa-solid fa-crop-simple"></i> 裁剪图片' +
              '</button>' +
              '<button type="button" class="aiw-st-btn-secondary aiw-st-btn-sm" id="aiw-dream-nineslice-ai-upload-btn">' +
                '<i class="fa-solid fa-upload"></i> <span id="aiw-dream-nineslice-ai-upload-label">' + (curApp.aiBubbleAssetId ? '更换图片' : '选择本地图片') + '</span>' +
              '</button>' +
              '<button type="button" class="aiw-st-btn-secondary aiw-st-btn-sm" id="aiw-dream-nineslice-ai-clear-btn">' +
                '<i class="fa-solid fa-trash-can"></i> 移除图片' +
              '</button>' +
              '<input type="file" id="aiw-dream-nineslice-ai-file" accept="image/png,image/webp,image/*" hidden>' +
            '</div>' +
            '<div class="aiw-dream-nineslice-preview-inner" id="aiw-dream-nineslice-ai-preview">' +
              '<span style="font-size:12px;color:var(--aiw-hint,#64748b);">暂无 AI 气泡图片，点击上方按钮选择本地 PNG/WebP 图片</span>' +
            '</div>' +
            '<div class="aiw-dream-nineslice-meta" id="aiw-dream-nineslice-ai-meta" style="font-size:11.5px;color:var(--aiw-hint,#64748b);margin-top:6px;"></div>' +
            '<div class="aiw-dream-nineslice-slice-box" id="aiw-dream-nineslice-ai-slice-box">' +
              '<div class="aiw-dream-nineslice-slice-head">' +
                '<span class="aiw-dream-nineslice-slice-title">九宫格切割参数（单位：原图像素 px）</span>' +
                '<span class="aiw-dream-nineslice-center-info" id="aiw-dream-nineslice-ai-center-info"></span>' +
              '</div>' +
              '<div class="aiw-dream-nineslice-inputs-grid">' +
                '<div class="aiw-dream-nineslice-input-item">' +
                  '<label class="aiw-field-label" for="aiw-dream-nineslice-ai-slice-left">左边距（px）</label>' +
                  '<input type="number" inputmode="numeric" step="1" min="0" class="aiw-field-input" id="aiw-dream-nineslice-ai-slice-left" data-nineslice-input="1" data-nineslice-role="ai" data-nineslice-edge="left" placeholder="—">' +
                '</div>' +
                '<div class="aiw-dream-nineslice-input-item">' +
                  '<label class="aiw-field-label" for="aiw-dream-nineslice-ai-slice-right">右边距（px）</label>' +
                  '<input type="number" inputmode="numeric" step="1" min="0" class="aiw-field-input" id="aiw-dream-nineslice-ai-slice-right" data-nineslice-input="1" data-nineslice-role="ai" data-nineslice-edge="right" placeholder="—">' +
                '</div>' +
                '<div class="aiw-dream-nineslice-input-item">' +
                  '<label class="aiw-field-label" for="aiw-dream-nineslice-ai-slice-top">上边距（px）</label>' +
                  '<input type="number" inputmode="numeric" step="1" min="0" class="aiw-field-input" id="aiw-dream-nineslice-ai-slice-top" data-nineslice-input="1" data-nineslice-role="ai" data-nineslice-edge="top" placeholder="—">' +
                '</div>' +
                '<div class="aiw-dream-nineslice-input-item">' +
                  '<label class="aiw-field-label" for="aiw-dream-nineslice-ai-slice-bottom">下边距（px）</label>' +
                  '<input type="number" inputmode="numeric" step="1" min="0" class="aiw-field-input" id="aiw-dream-nineslice-ai-slice-bottom" data-nineslice-input="1" data-nineslice-role="ai" data-nineslice-edge="bottom" placeholder="—">' +
                '</div>' +
              '</div>' +
            '</div>' +
            '<div class="aiw-dream-nineslice-padding-box" id="aiw-dream-nineslice-ai-padding-box">' +
              '<div class="aiw-dream-nineslice-padding-head">' +
                '<span class="aiw-dream-nineslice-slice-title">文字内边距（文字距九图边框内侧，0～80px）</span>' +
                '<div class="aiw-dream-nineslice-padding-head-right">' +
                  '<span class="aiw-dream-nineslice-center-info" id="aiw-dream-nineslice-ai-pad-summary"></span>' +
                  '<button type="button" class="aiw-st-btn-secondary aiw-st-btn-sm" id="aiw-dream-nineslice-ai-pad-reset" style="padding:3px 8px;font-size:11.5px;">恢复默认</button>' +
                '</div>' +
              '</div>' +
              '<div class="aiw-dream-nineslice-padding-grid">' +
                '<div class="aiw-dream-nineslice-pad-item">' +
                  '<div class="aiw-dream-nineslice-pad-label-row"><label class="aiw-field-label" for="aiw-dream-nineslice-ai-pad-top-num">上边距</label><span class="aiw-dream-nineslice-pad-val" id="aiw-dream-nineslice-ai-pad-top-val">16px</span></div>' +
                  '<div class="aiw-dream-nineslice-pad-controls">' +
                    '<input type="range" min="0" max="80" step="1" value="16" class="aiw-dream-nineslice-pad-range" id="aiw-dream-nineslice-ai-pad-top-range" data-nineslice-pad-range="1" data-nineslice-role="ai" data-nineslice-pad-edge="top">' +
                    '<input type="number" inputmode="numeric" min="0" max="80" step="1" value="16" class="aiw-field-input aiw-dream-nineslice-pad-num" id="aiw-dream-nineslice-ai-pad-top-num" data-nineslice-pad-num="1" data-nineslice-role="ai" data-nineslice-pad-edge="top">' +
                  '</div>' +
                '</div>' +
                '<div class="aiw-dream-nineslice-pad-item">' +
                  '<div class="aiw-dream-nineslice-pad-label-row"><label class="aiw-field-label" for="aiw-dream-nineslice-ai-pad-bottom-num">下边距</label><span class="aiw-dream-nineslice-pad-val" id="aiw-dream-nineslice-ai-pad-bottom-val">16px</span></div>' +
                  '<div class="aiw-dream-nineslice-pad-controls">' +
                    '<input type="range" min="0" max="80" step="1" value="16" class="aiw-dream-nineslice-pad-range" id="aiw-dream-nineslice-ai-pad-bottom-range" data-nineslice-pad-range="1" data-nineslice-role="ai" data-nineslice-pad-edge="bottom">' +
                    '<input type="number" inputmode="numeric" min="0" max="80" step="1" value="16" class="aiw-field-input aiw-dream-nineslice-pad-num" id="aiw-dream-nineslice-ai-pad-bottom-num" data-nineslice-pad-num="1" data-nineslice-role="ai" data-nineslice-pad-edge="bottom">' +
                  '</div>' +
                '</div>' +
                '<div class="aiw-dream-nineslice-pad-item">' +
                  '<div class="aiw-dream-nineslice-pad-label-row"><label class="aiw-field-label" for="aiw-dream-nineslice-ai-pad-left-num">左边距</label><span class="aiw-dream-nineslice-pad-val" id="aiw-dream-nineslice-ai-pad-left-val">20px</span></div>' +
                  '<div class="aiw-dream-nineslice-pad-controls">' +
                    '<input type="range" min="0" max="80" step="1" value="20" class="aiw-dream-nineslice-pad-range" id="aiw-dream-nineslice-ai-pad-left-range" data-nineslice-pad-range="1" data-nineslice-role="ai" data-nineslice-pad-edge="left">' +
                    '<input type="number" inputmode="numeric" min="0" max="80" step="1" value="20" class="aiw-field-input aiw-dream-nineslice-pad-num" id="aiw-dream-nineslice-ai-pad-left-num" data-nineslice-pad-num="1" data-nineslice-role="ai" data-nineslice-pad-edge="left">' +
                  '</div>' +
                '</div>' +
                '<div class="aiw-dream-nineslice-pad-item">' +
                  '<div class="aiw-dream-nineslice-pad-label-row"><label class="aiw-field-label" for="aiw-dream-nineslice-ai-pad-right-num">右边距</label><span class="aiw-dream-nineslice-pad-val" id="aiw-dream-nineslice-ai-pad-right-val">20px</span></div>' +
                  '<div class="aiw-dream-nineslice-pad-controls">' +
                    '<input type="range" min="0" max="80" step="1" value="20" class="aiw-dream-nineslice-pad-range" id="aiw-dream-nineslice-ai-pad-right-range" data-nineslice-pad-range="1" data-nineslice-role="ai" data-nineslice-pad-edge="right">' +
                    '<input type="number" inputmode="numeric" min="0" max="80" step="1" value="20" class="aiw-field-input aiw-dream-nineslice-pad-num" id="aiw-dream-nineslice-ai-pad-right-num" data-nineslice-pad-num="1" data-nineslice-role="ai" data-nineslice-pad-edge="right">' +
                  '</div>' +
                '</div>' +
              '</div>' +
            '</div>' +
            '<div class="aiw-dream-font-feedback" id="aiw-dream-nineslice-ai-feedback" hidden></div>' +
          '</div>' +
        '</div>' +

        '<div class="aiw-st-group-title">高级美化（自定义 CSS 沙箱）</div>' +
        '<div class="aiw-st-card aiw-st-pad" style="margin-bottom:12px;">' +
          '<div class="aiw-dream-css-preset-bar">' +
            '<div class="aiw-dream-css-preset-select-wrap">' +
              '<label class="aiw-dream-css-preset-label" for="aiw-dream-css-preset-select"><i class="fa-solid fa-code"></i> CSS 预设</label>' +
              '<select class="aiw-field-input aiw-dream-css-preset-select" id="aiw-dream-css-preset-select">' +
                '<option value="">-- 选择已保存的 CSS 预设 --</option>' +
              '</select>' +
            '</div>' +
            '<div class="aiw-dream-css-preset-actions">' +
              '<button type="button" class="aiw-st-btn-secondary aiw-st-btn-sm aiw-dream-css-preset-apply-btn" id="aiw-dream-css-preset-apply-btn"><i class="fa-solid fa-check"></i> 应用预设</button>' +
              '<button type="button" class="aiw-st-btn-secondary aiw-st-btn-sm aiw-dream-css-preset-save-btn" id="aiw-dream-css-preset-save-btn"><i class="fa-regular fa-bookmark"></i> 保存预设</button>' +
            '</div>' +
          '</div>' +
          '<label class="aiw-field-label" for="aiw-dream-app-custom-css" style="margin-bottom:4px;">自定义 CSS 样式（严格限制在织梦聊天区域内生效）</label>' +
          '<textarea class="aiw-field-textarea" id="aiw-dream-app-custom-css" rows="5" placeholder="例如：\n.aiw-dream-layer .aiw-msg-bubble { border: 1px solid #b19be4; }">' + escapeHtml(curApp.customCss) + '</textarea>' +
        '</div>' +

        '<div class="aiw-st-group-title">美化包管理与导入导出</div>' +
        '<div class="aiw-st-card aiw-st-pad" style="margin-bottom:16px;display:flex;flex-wrap:wrap;gap:10px;">' +
          '<button type="button" class="aiw-st-btn-secondary aiw-st-btn-sm" id="aiw-dream-app-export-btn"><i class="fa-solid fa-file-export"></i> 导出当前美化包</button>' +
          '<button type="button" class="aiw-st-btn-secondary aiw-st-btn-sm" id="aiw-dream-app-import-btn"><i class="fa-solid fa-file-import"></i> 导入美化包 JSON</button>' +
          '<button type="button" class="aiw-st-btn-secondary aiw-st-btn-sm" id="aiw-dream-app-reset-btn"><i class="fa-solid fa-rotate-left"></i> 恢复默认美化</button>' +
          '<input type="file" id="aiw-dream-app-file-input" accept=".json,application/json" hidden>' +
        '</div>' +

        '<div style="display:flex;justify-content:flex-end;margin-bottom:20px;">' +
          '<button type="button" class="aiw-st-btn-primary" id="aiw-dream-app-save-btn" style="padding:12px 28px;border-radius:12px;font-size:14.5px;font-weight:600;"><i class="fa-solid fa-floppy-disk"></i> 保存当前故事美化方案</button>' +
        '</div>';
    } else if (subPageKey === 'prompts') {
      subTitle = '预设';
      bodyContentHtml =
        '<div class="aiw-st-group-title">当前故事背景与提示词</div>' +
        '<div class="aiw-st-card aiw-st-pad" style="margin-bottom:12px;">' +
          '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:6px;">' +
            '<span class="aiw-msg-badge" style="margin-bottom:0;"><i class="fa-solid fa-wand-magic-sparkles"></i> IF 故事设定</span>' +
            '<span class="aiw-char-meta">角色：' + escapeHtml(roleName) + '</span>' +
          '</div>' +
          '<div style="font-size:13px;line-height:1.6;color:var(--aiw-text);white-space:pre-wrap;word-break:break-word;">' +
            escapeHtml(ifSettingText || '（未填写额外背景设定，按默认平行世界展开）') +
          '</div>' +
        '</div>' +
        '<div class="aiw-st-card aiw-st-pad" style="margin-bottom:12px;">' +
          '<div style="display:flex;align-items:center;gap:8px;margin-bottom:6px;">' +
            '<span class="aiw-msg-badge" style="margin-bottom:0;"><i class="fa-solid fa-scroll"></i> 织梦专属剧情规则</span>' +
          '</div>' +
          '<div style="font-size:12.5px;line-height:1.6;color:var(--aiw-hint);">后续可在此为当前故事配置专属剧情推进规则与世界观附加提示词。</div>' +
        '</div>' +
        '<div class="aiw-st-group-title">当前使用的预设</div>' +
        '<div class="aiw-st-card aiw-st-pad aiw-dream-active-preset-card" style="margin-bottom:12px;">' +
          '<div class="aiw-dream-active-preset-main">' +
            '<span class="aiw-dream-active-preset-icon" aria-hidden="true"><i class="fa-solid fa-sliders"></i></span>' +
            '<div class="aiw-dream-active-preset-info">' +
              '<div class="aiw-dream-active-preset-title-row">' +
                '<span class="aiw-dream-active-preset-name">默认织梦预设</span>' +
                '<span class="aiw-dream-active-preset-status">使用中</span>' +
              '</div>' +
              '<div class="aiw-dream-active-preset-desc">自然叙事 · 角色互动 · 剧情推进</div>' +
            '</div>' +
          '</div>' +
          '<div class="aiw-dream-active-preset-actions">' +
            '<button type="button" class="aiw-st-btn-secondary aiw-st-btn-sm aiw-dream-active-preset-manage-btn" id="aiw-dream-open-preset-center-btn">' +
              '<span>管理预设</span>' +
              '<i class="fa-solid fa-angle-right"></i>' +
            '</button>' +
          '</div>' +
        '</div>';
    } else if (subPageKey === 'preset-center') {
      subTitle = '预设中心';
      var initialBuiltinPreset = (S() && typeof S().getBuiltinDreamNarrativePreset === 'function')
        ? S().getBuiltinDreamNarrativePreset()
        : {
            id: 'builtin_default_dream_preset',
            name: '默认织梦预设',
            description: '自然叙事 · 角色互动 · 剧情推进',
            type: 'builtin',
            isBuiltin: true,
            isActive: true
          };
      bodyContentHtml =
        '<div class="aiw-dream-preset-center-intro">为每一场梦境，定制独一无二的叙事方式。</div>' +
        '<div class="aiw-st-group-title">我的预设</div>' +
        '<div class="aiw-dream-preset-list" id="aiw-dream-preset-list">' +
          '<button type="button" class="aiw-st-card aiw-st-pad aiw-dream-preset-item-card" data-dream-preset-id="' + escapeHtml(initialBuiltinPreset.id) + '">' +
            '<div class="aiw-dream-preset-item-main">' +
              '<span class="aiw-dream-active-preset-icon" aria-hidden="true"><i class="fa-solid fa-sliders"></i></span>' +
              '<div class="aiw-dream-preset-item-info">' +
                '<div class="aiw-dream-active-preset-title-row">' +
                  '<span class="aiw-dream-active-preset-name">' + escapeHtml(initialBuiltinPreset.name) + '</span>' +
                  '<span class="aiw-dream-active-preset-status">使用中</span>' +
                  '<span class="aiw-dream-preset-type-tag">内置预设</span>' +
                '</div>' +
                '<div class="aiw-dream-active-preset-desc">' + escapeHtml(initialBuiltinPreset.description) + '</div>' +
              '</div>' +
            '</div>' +
            '<span class="aiw-dream-preset-item-arrow" aria-hidden="true"><i class="fa-solid fa-angle-right"></i></span>' +
          '</button>' +
        '</div>' +
        '<div class="aiw-dream-preset-create-wrap">' +
          '<button type="button" class="aiw-dream-preset-create-btn" id="aiw-dream-preset-create-btn">' +
            '<span>＋ 创建新预设</span>' +
          '</button>' +
        '</div>';
    } else if (subPageKey === 'preset-detail') {
      subTitle = '预设详情';
      bodyContentHtml =
        '<div id="aiw-dream-preset-detail-wrap"></div>';
    } else if (subPageKey === 'preset-create') {
      subTitle = '创建预设';
      bodyContentHtml =
        '<form class="aiw-dream-preset-create-form" id="aiw-dream-preset-create-form" novalidate>' +
          '<div class="aiw-st-card aiw-st-pad aiw-dream-preset-form-card">' +
            '<div class="aiw-dream-preset-field">' +
              '<div class="aiw-dream-preset-label-row">' +
                '<label class="aiw-dream-preset-label" for="aiw-dream-preset-name-input">' +
                  '预设名称 <span class="aiw-dream-preset-required" aria-hidden="true">*</span>' +
                '</label>' +
                '<span class="aiw-dream-preset-counter" id="aiw-dream-preset-name-count">0 / 30</span>' +
              '</div>' +
              '<input type="text" class="aiw-field-input aiw-dream-preset-input" id="aiw-dream-preset-name-input" maxlength="30" autocomplete="off" placeholder="给你的预设起个名字" />' +
              '<div class="aiw-dream-preset-error" id="aiw-dream-preset-name-error" role="alert" hidden></div>' +
            '</div>' +
            '<div class="aiw-dream-preset-field">' +
              '<div class="aiw-dream-preset-label-row">' +
                '<label class="aiw-dream-preset-label" for="aiw-dream-preset-desc-input">' +
                  '预设简介 <span class="aiw-dream-preset-optional">选填</span>' +
                '</label>' +
                '<span class="aiw-dream-preset-counter" id="aiw-dream-preset-desc-count">0 / 200</span>' +
              '</div>' +
              '<textarea class="aiw-field-input aiw-dream-preset-textarea" id="aiw-dream-preset-desc-input" maxlength="200" rows="4" placeholder="简单介绍这个预设的风格与特色"></textarea>' +
            '</div>' +
          '</div>' +
          '<div class="aiw-dream-preset-submit-wrap">' +
            '<button type="submit" class="aiw-dream-preset-submit-btn" id="aiw-dream-preset-submit-btn">创建预设</button>' +
          '</div>' +
        '</form>';
    } else if (subPageKey === 'writing-style') {
      subTitle = '文风设置';
      var lengthOptions = [
        {
          mode: 'medium',
          title: '中篇：600～1000字',
          desc: '节奏轻快紧凑，兼顾场景氛围、人物神态动作与对话互动'
        },
        {
          mode: 'medium-long',
          title: '中长篇：1000～1600字',
          badge: '默认',
          desc: '酒馆式沉浸剧情标准篇幅，细腻呈现环境、动作、神态、心理与对话'
        },
        {
          mode: 'long',
          title: '长篇：1600～2500字',
          desc: '小说级深度铺陈，充分展开场景细节、情感张力与多层次剧情推进'
        },
        {
          mode: 'custom',
          title: '自定义：自由设置最少与最多字数',
          desc: '当前自定义范围：' + lenCfg.customMinChars + '～' + lenCfg.customMaxChars + '字'
        }
      ];

      var optionsHtml = lengthOptions.map(function(opt) {
        var isSelected = lenCfg.mode === opt.mode;
        var badgeHtml = opt.badge ? (' <span class="aiw-mini-badge">' + escapeHtml(opt.badge) + '</span>') : '';
        return (
          '<button type="button" class="aiw-picker-item' + (isSelected ? ' is-selected' : '') + '" data-dream-len-mode="' + escapeHtml(opt.mode) + '" role="option" aria-selected="' + (isSelected ? 'true' : 'false') + '">' +
            '<span class="aiw-picker-icon"><i class="fa-solid fa-pen-nib"></i></span>' +
            '<div class="aiw-picker-text">' +
              '<div class="aiw-picker-title">' + escapeHtml(opt.title) + badgeHtml + '</div>' +
              '<div class="aiw-picker-desc" data-dream-len-desc="' + escapeHtml(opt.mode) + '">' + escapeHtml(opt.desc) + '</div>' +
            '</div>' +
            '<span class="aiw-picker-check">' + (isSelected ? '<i class="fa-solid fa-check"></i>' : '') + '</span>' +
          '</button>'
        );
      }).join('');

      bodyContentHtml =
        '<div class="aiw-st-group-title">剧情回复长度（当前故事独立保存）</div>' +
        '<div class="aiw-st-card aiw-st-pad" style="margin-bottom:12px;">' +
          '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:10px;">' +
            '<span class="aiw-msg-badge" style="margin-bottom:0;"><i class="fa-solid fa-ruler-horizontal"></i> 剧情回复长度</span>' +
            '<span class="aiw-char-meta" id="aiw-dream-len-active-badge">当前：' + escapeHtml(lenCfg.label + '（' + lenCfg.rangeText + '）') + '</span>' +
          '</div>' +
          '<div class="aiw-picker-list" id="aiw-dream-len-option-list" role="listbox" aria-label="选择剧情回复长度">' +
            optionsHtml +
          '</div>' +
          '<div id="aiw-dream-len-custom-panel" style="margin-top:12px;padding-top:12px;border-top:1px solid var(--aiw-border);' + (lenCfg.mode === 'custom' ? '' : 'display:none;') + '">' +
            '<div style="font-size:12.5px;font-weight:600;color:var(--aiw-text);margin-bottom:8px;">自定义字数范围（实际中文字数）</div>' +
            '<div style="display:flex;align-items:center;gap:10px;">' +
              '<div style="flex:1;min-width:0;">' +
                '<label class="aiw-field-label" for="aiw-dream-len-min-input" style="font-size:12px;margin-bottom:4px;">最少字数</label>' +
                '<input type="number" class="aiw-field-input" id="aiw-dream-len-min-input" min="100" max="5000" step="50" value="' + escapeHtml(String(lenCfg.customMinChars)) + '" placeholder="例如 800">' +
              '</div>' +
              '<span style="margin-top:18px;color:var(--aiw-hint);font-weight:600;">～</span>' +
              '<div style="flex:1;min-width:0;">' +
                '<label class="aiw-field-label" for="aiw-dream-len-max-input" style="font-size:12px;margin-bottom:4px;">最多字数</label>' +
                '<input type="number" class="aiw-field-input" id="aiw-dream-len-max-input" min="100" max="6000" step="50" value="' + escapeHtml(String(lenCfg.customMaxChars)) + '" placeholder="例如 1500">' +
              '</div>' +
            '</div>' +
            '<div style="display:flex;align-items:center;justify-content:space-between;gap:10px;margin-top:10px;">' +
              '<span style="font-size:11.5px;color:var(--aiw-hint);">建议范围 200～3500 字，避免超出模型单次输出上限</span>' +
              '<button type="button" class="aiw-st-btn-primary aiw-st-btn-sm" id="aiw-dream-len-custom-save-btn">保存自定义字数</button>' +
            '</div>' +
          '</div>' +
        '</div>' +
        '<div class="aiw-st-group-title">叙事与回复风格说明</div>' +
        '<div class="aiw-st-card aiw-st-pad" style="margin-bottom:12px;">' +
          '<div style="display:flex;align-items:center;gap:8px;margin-bottom:6px;">' +
            '<span class="aiw-msg-badge" style="margin-bottom:0;"><i class="fa-solid fa-feather-pointed"></i> 酒馆式沉浸剧情叙事</span>' +
          '</div>' +
          '<div style="font-size:12.5px;line-height:1.65;color:var(--aiw-hint);">' +
            '1. 采用酒馆式沉浸剧情叙事，丰富环境、动作、神态、心理和人物对话描写，自然推进故事。<br>' +
            '2. 生成完成后自动统计实际中文字数，若低于最少字数或超出最多字数，将自动在不重复、不注水的前提下进行衔接补充或凝练精简。<br>' +
            '3. 当前字数配置仅保存在故事「<strong>' + escapeHtml(storyTitle) + '</strong>」的独立存档中。' +
          '</div>' +
        '</div>';
    }

    var backBtnLabel = '返回织梦设置';
    if (subPageKey === 'preset-center') {
      backBtnLabel = '返回预设设置';
    } else if (subPageKey === 'preset-detail' || subPageKey === 'preset-create') {
      backBtnLabel = '返回预设中心';
    }
    layer.innerHTML =
      '<div class="aiw-st-topbar" style="border-bottom:1px solid var(--aiw-border);">' +
        '<button type="button" class="aiw-circle-btn" id="aiw-dream-sub-back-btn" title="' + escapeHtml(backBtnLabel) + '" aria-label="' + escapeHtml(backBtnLabel) + '">' +
          '<i class="fa-solid fa-angle-left"></i>' +
        '</button>' +
        '<div style="flex:1;min-width:0;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;">' +
          '<div class="aiw-st-topbar-title" style="flex:unset;width:100%;font-size:15.5px;">' + escapeHtml(subTitle) + '</div>' +
          '<div style="font-size:11.5px;color:var(--aiw-hint);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:100%;margin-top:2px;">' + escapeHtml(storyTitle) + ' · ' + escapeHtml(roleName) + '</div>' +
        '</div>' +
        '<button type="button" class="aiw-circle-btn" id="aiw-dream-sub-return-chat-btn" title="返回剧情界面" aria-label="返回剧情界面">' +
          '<i class="fa-regular fa-comment-dots"></i>' +
        '</button>' +
      '</div>' +
      '<div class="aiw-st-scroll">' +
        bodyContentHtml +
      '</div>';

    var subBackBtn = layer.querySelector('#aiw-dream-sub-back-btn');
    if (subBackBtn) {
      subBackBtn.addEventListener('click', async function() {
        if (typeof layer._cleanupUnsavedAppearanceAssets === 'function') {
          try { await layer._cleanupUnsavedAppearanceAssets(); } catch (_) {}
        }
        if (subPageKey === 'preset-detail' || subPageKey === 'preset-create') {
          openDreamSettingsSubPage(page, storySession, 'preset-center');
        } else if (subPageKey === 'preset-center') {
          openDreamSettingsSubPage(page, storySession, 'prompts');
        } else {
          openDreamStorySettingsPage(page, storySession);
        }
      });
    }

    var returnChatBtn = layer.querySelector('#aiw-dream-sub-return-chat-btn');
    if (returnChatBtn) {
      returnChatBtn.addEventListener('click', async function() {
        if (typeof layer._cleanupUnsavedAppearanceAssets === 'function') {
          try { await layer._cleanupUnsavedAppearanceAssets(); } catch (_) {}
        }
        openDreamStoryChatPage(page, storySession);
      });
    }

    function renderDreamPresetListCardHtml(preset) {
      if (!preset) return '';
      var isBuiltin = preset.type === 'builtin' || preset.isBuiltin === true;
      var isActive = !!preset.isActive;
      var nameText = String(preset.name || (isBuiltin ? '默认织梦预设' : '未命名预设'));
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
        '<button type="button" class="aiw-st-card aiw-st-pad aiw-dream-preset-item-card" data-dream-preset-id="' + escapeHtml(String(preset.id || '')) + '">' +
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

    function renderDreamPresetDetailCardHtml(preset) {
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
      var nameText = String(preset.name || (isBuiltin ? '默认织梦预设' : '未命名预设'));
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
        '</div>'
      );
    }

    if (subPageKey === 'prompts') {
      var openPresetCenterBtn = layer.querySelector('#aiw-dream-open-preset-center-btn');
      if (openPresetCenterBtn) {
        openPresetCenterBtn.addEventListener('click', function() {
          openDreamSettingsSubPage(page, storySession, 'preset-center');
        });
      }
    }

    if (subPageKey === 'preset-center') {
      var presetListEl = layer.querySelector('#aiw-dream-preset-list');
      var loadedPresetsMap = {};
      if (S() && typeof S().getBuiltinDreamNarrativePreset === 'function') {
        var builtinObj = S().getBuiltinDreamNarrativePreset();
        loadedPresetsMap[builtinObj.id] = builtinObj;
      }

      if (presetListEl) {
        presetListEl.addEventListener('click', function(ev) {
          var cardBtn = ev.target && ev.target.closest ? ev.target.closest('[data-dream-preset-id]') : null;
          if (!cardBtn) return;
          var targetId = String(cardBtn.getAttribute('data-dream-preset-id') || '').trim();
          if (!targetId) return;
          openDreamSettingsSubPage(page, storySession, 'preset-detail', {
            presetId: targetId,
            preset: loadedPresetsMap[targetId] || null
          });
        });

        if (S() && typeof S().listDreamNarrativePresets === 'function') {
          S().listDreamNarrativePresets().then(function(list) {
            var liveListEl = layer.querySelector('#aiw-dream-preset-list');
            if (!liveListEl || !Array.isArray(list) || !list.length) return;
            loadedPresetsMap = {};
            for (var i = 0; i < list.length; i++) {
              if (list[i] && list[i].id) {
                loadedPresetsMap[list[i].id] = list[i];
              }
            }
            liveListEl.innerHTML = list.map(renderDreamPresetListCardHtml).join('');
          }).catch(function(err) {
            console.warn('[DreamPreset] load list failed:', err);
          });
        }
      }

      var createPresetBtn = layer.querySelector('#aiw-dream-preset-create-btn');
      if (createPresetBtn) {
        createPresetBtn.addEventListener('click', function() {
          openDreamSettingsSubPage(page, storySession, 'preset-create');
        });
      }
    }

    if (subPageKey === 'preset-detail') {
      var detailWrapEl = layer.querySelector('#aiw-dream-preset-detail-wrap');
      if (detailWrapEl) {
        var builtinId = (S() && S().BUILTIN_DREAM_NARRATIVE_PRESET_ID) || 'builtin_default_dream_preset';
        var targetDetailId = String(opts.presetId || builtinId).trim() || builtinId;
        var initialDetailPreset = opts.preset || (
          targetDetailId === builtinId && S() && typeof S().getBuiltinDreamNarrativePreset === 'function'
            ? S().getBuiltinDreamNarrativePreset()
            : null
        );
        if (initialDetailPreset) {
          detailWrapEl.innerHTML = renderDreamPresetDetailCardHtml(initialDetailPreset);
        }
        if (S() && typeof S().getDreamNarrativePreset === 'function') {
          S().getDreamNarrativePreset(targetDetailId).then(function(foundPreset) {
            var liveDetailWrap = layer.querySelector('#aiw-dream-preset-detail-wrap');
            if (!liveDetailWrap) return;
            liveDetailWrap.innerHTML = renderDreamPresetDetailCardHtml(foundPreset);
          }).catch(function(err) {
            console.warn('[DreamPreset] load detail failed:', err);
          });
        } else if (!initialDetailPreset) {
          detailWrapEl.innerHTML = renderDreamPresetDetailCardHtml(null);
        }
      }
    }

    if (subPageKey === 'preset-create') {
      var createForm = layer.querySelector('#aiw-dream-preset-create-form');
      var nameInput = layer.querySelector('#aiw-dream-preset-name-input');
      var descInput = layer.querySelector('#aiw-dream-preset-desc-input');
      var nameCountEl = layer.querySelector('#aiw-dream-preset-name-count');
      var descCountEl = layer.querySelector('#aiw-dream-preset-desc-count');
      var nameErrorEl = layer.querySelector('#aiw-dream-preset-name-error');
      var submitBtn = layer.querySelector('#aiw-dream-preset-submit-btn');
      var isCreatingPreset = false;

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
          try { nameInput.focus(); } catch (_) {}
        }
      }

      if (nameInput) {
        nameInput.addEventListener('input', function() {
          if (nameInput.value.length > 30) {
            nameInput.value = nameInput.value.slice(0, 30);
          }
          if (nameCountEl) {
            nameCountEl.textContent = nameInput.value.length + ' / 30';
          }
          if (String(nameInput.value || '').trim()) {
            clearNameError();
          }
        });
      }

      if (descInput) {
        descInput.addEventListener('input', function() {
          if (descInput.value.length > 200) {
            descInput.value = descInput.value.slice(0, 200);
          }
          if (descCountEl) {
            descCountEl.textContent = descInput.value.length + ' / 200';
          }
        });
      }

      if (createForm) {
        createForm.addEventListener('submit', async function(ev) {
          ev.preventDefault();
          if (isCreatingPreset) return;
          clearNameError();

          var rawName = nameInput ? String(nameInput.value || '') : '';
          var trimmedName = rawName.trim();
          if (!trimmedName) {
            showNameError('请输入预设名称，不能留空或仅填写空格');
            notifyToast('请先输入预设名称');
            return;
          }
          if (trimmedName.length > 30) {
            showNameError('预设名称最多 30 个字符');
            return;
          }

          var rawDesc = descInput ? String(descInput.value || '') : '';
          var trimmedDesc = rawDesc.trim();
          if (trimmedDesc.length > 200) {
            notifyToast('预设简介最多 200 个字符');
            return;
          }

          if (!S() || typeof S().createDreamNarrativePreset !== 'function') {
            notifyToast('本地存储模块尚未就绪，暂时无法创建预设');
            return;
          }

          isCreatingPreset = true;
          if (submitBtn) {
            submitBtn.disabled = true;
            submitBtn.textContent = '创建中…';
          }
          try {
            var created = await S().createDreamNarrativePreset({
              name: trimmedName,
              description: trimmedDesc
            });
            notifyToast('已创建预设「' + (created && created.name ? created.name : trimmedName) + '」');
            openDreamSettingsSubPage(page, storySession, 'preset-center');
          } catch (err) {
            isCreatingPreset = false;
            if (submitBtn) {
              submitBtn.disabled = false;
              submitBtn.textContent = '创建预设';
            }
            var errMsg = String((err && err.message) || '创建预设失败，请稍后重试');
            if (err && (err.code === 'EMPTY_NAME' || err.code === 'NAME_TOO_LONG')) {
              showNameError(errMsg);
            }
            notifyToast(errMsg);
          }
        });
      }
    }

    if (subPageKey === 'writing-style') {
      var modeBtns = layer.querySelectorAll('[data-dream-len-mode]');
      var customPanelEl = layer.querySelector('#aiw-dream-len-custom-panel');
      var minInputEl = layer.querySelector('#aiw-dream-len-min-input');
      var maxInputEl = layer.querySelector('#aiw-dream-len-max-input');
      var saveCustomBtn = layer.querySelector('#aiw-dream-len-custom-save-btn');
      var activeBadgeEl = layer.querySelector('#aiw-dream-len-active-badge');
      var customDescEl = layer.querySelector('[data-dream-len-desc="custom"]');

      function syncReplyLengthUI(cfg) {
        modeBtns.forEach(function(btn) {
          var m = btn.getAttribute('data-dream-len-mode');
          var matched = m === cfg.mode;
          btn.classList.toggle('is-selected', matched);
          btn.setAttribute('aria-selected', matched ? 'true' : 'false');
          var checkEl = btn.querySelector('.aiw-picker-check');
          if (checkEl) {
            checkEl.innerHTML = matched ? '<i class="fa-solid fa-check"></i>' : '';
          }
        });
        if (customPanelEl) {
          customPanelEl.style.display = cfg.mode === 'custom' ? '' : 'none';
        }
        if (activeBadgeEl) {
          activeBadgeEl.textContent = '当前：' + cfg.label + '（' + cfg.rangeText + '）';
        }
        if (customDescEl) {
          customDescEl.textContent = '当前自定义范围：' + cfg.customMinChars + '～' + cfg.customMaxChars + '字';
        }
      }

      modeBtns.forEach(function(btn) {
        btn.addEventListener('click', async function() {
          var nextMode = btn.getAttribute('data-dream-len-mode') || 'medium-long';
          var cur = normalizeLocalDreamReplyLengthConfig(storySession.replyLengthConfig);
          var rawMin = minInputEl ? Number(minInputEl.value) : cur.customMinChars;
          var rawMax = maxInputEl ? Number(maxInputEl.value) : cur.customMaxChars;
          var nextCfg = normalizeLocalDreamReplyLengthConfig({
            mode: nextMode,
            customMinChars: rawMin || cur.customMinChars,
            customMaxChars: rawMax || cur.customMaxChars
          });
          storySession.replyLengthConfig = nextCfg;
          syncReplyLengthUI(nextCfg);
          await persistDreamStorySession(storySession);
          notifyToast('已设置剧情回复长度：' + nextCfg.label + '（' + nextCfg.rangeText + '）');
        });
      });

      if (saveCustomBtn) {
        saveCustomBtn.addEventListener('click', async function() {
          var rawMin = Number(minInputEl ? minInputEl.value : 0);
          var rawMax = Number(maxInputEl ? maxInputEl.value : 0);
          if (!Number.isFinite(rawMin) || !Number.isFinite(rawMax) || rawMin < 100) {
            notifyToast('最少字数请填写不小于 100 的整数');
            return;
          }
          if (rawMax < rawMin) {
            notifyToast('最多字数不能小于最少字数');
            return;
          }
          var nextCfg = normalizeLocalDreamReplyLengthConfig({
            mode: 'custom',
            customMinChars: rawMin,
            customMaxChars: rawMax
          });
          if (minInputEl) minInputEl.value = String(nextCfg.customMinChars);
          if (maxInputEl) maxInputEl.value = String(nextCfg.customMaxChars);
          storySession.replyLengthConfig = nextCfg;
          syncReplyLengthUI(nextCfg);
          await persistDreamStorySession(storySession);
          notifyToast('已保存自定义回复字数：' + nextCfg.rangeText);
        });
      }
    }

    if (subPageKey === 'appearance') {
      var nameInput = layer.querySelector('#aiw-dream-app-name');
      var bgPresetSelect = layer.querySelector('#aiw-dream-bg-preset-select');
      var bgPresetSaveBtn = layer.querySelector('#aiw-dream-bg-preset-save-btn');
      var bgColorInput = layer.querySelector('#aiw-dream-app-bg-color');
      var bgImgInput = layer.querySelector('#aiw-dream-app-bg-img');
      var bgOpInput = layer.querySelector('#aiw-dream-app-bg-op');
      var bgUploadBtn = layer.querySelector('#aiw-dream-app-bg-upload-btn');
      var bgRemoveBtn = layer.querySelector('#aiw-dream-app-bg-remove-btn');
      var bgFileInput = layer.querySelector('#aiw-dream-app-bg-file');
      var fontInput = layer.querySelector('#aiw-dream-app-font');
      var fontPresetSelect = layer.querySelector('#aiw-dream-font-preset-select');
      var fontPresetSaveBtn = layer.querySelector('#aiw-dream-font-preset-save-btn');
      var fontUploadBtn = layer.querySelector('#aiw-dream-app-font-upload-btn');
      var fontUploadLabel = layer.querySelector('#aiw-dream-app-font-upload-label');
      var fontClearBtn = layer.querySelector('#aiw-dream-app-font-clear-btn');
      var fontFileInput = layer.querySelector('#aiw-dream-app-font-file');
      var fontUrlInput = layer.querySelector('#aiw-dream-app-font-url');
      var fontUrlBtn = layer.querySelector('#aiw-dream-app-font-url-btn');
      var fontCurrentNameEl = layer.querySelector('#aiw-dream-app-font-current-name');
      var fontSourceBadgeEl = layer.querySelector('#aiw-dream-app-font-source-badge');
      var fontFeedbackEl = layer.querySelector('#aiw-dream-app-font-feedback');
      var fontSizeSel = layer.querySelector('#aiw-dream-app-fontsize');
      var bubblePresetSelect = layer.querySelector('#aiw-dream-bubble-preset-select');
      var bubblePresetSaveBtn = layer.querySelector('#aiw-dream-bubble-preset-save-btn');
      var bubbleBgUserInput = layer.querySelector('#aiw-dream-app-bubble-bg-user');
      var bubbleColUserInput = layer.querySelector('#aiw-dream-app-bubble-col-user');
      var bubbleBgAsstInput = layer.querySelector('#aiw-dream-app-bubble-bg-asst');
      var bubbleColAsstInput = layer.querySelector('#aiw-dream-app-bubble-col-asst');
      var bubbleRadiusInput = layer.querySelector('#aiw-dream-app-bubble-radius');
      var avatarPresetSelect = layer.querySelector('#aiw-dream-avatar-preset-select');
      var avatarPresetSaveBtn = layer.querySelector('#aiw-dream-avatar-preset-save-btn');
      var avatarShapeSel = layer.querySelector('#aiw-dream-app-avatar-shape');
      var avatarSizeInput = layer.querySelector('#aiw-dream-app-avatar-size');
      var showAvatarsChk = layer.querySelector('#aiw-dream-app-show-avatars');
      var userAvatarThumbEl = layer.querySelector('#aiw-dream-app-user-avatar-thumb');
      var userAvatarBadgeEl = layer.querySelector('#aiw-dream-app-user-avatar-badge');
      var userAvatarNameEl = layer.querySelector('#aiw-dream-app-user-avatar-name');
      var userAvatarUploadBtn = layer.querySelector('#aiw-dream-app-user-avatar-upload-btn');
      var userAvatarUploadLabel = layer.querySelector('#aiw-dream-app-user-avatar-upload-label');
      var userAvatarClearBtn = layer.querySelector('#aiw-dream-app-user-avatar-clear-btn');
      var userAvatarFileInput = layer.querySelector('#aiw-dream-app-user-avatar-file');
      var userAvatarUrlInput = layer.querySelector('#aiw-dream-app-user-avatar-url');
      var userAvatarUrlBtn = layer.querySelector('#aiw-dream-app-user-avatar-url-btn');
      var userAvatarFeedbackEl = layer.querySelector('#aiw-dream-app-user-avatar-feedback');
      var aiAvatarThumbEl = layer.querySelector('#aiw-dream-app-ai-avatar-thumb');
      var aiAvatarBadgeEl = layer.querySelector('#aiw-dream-app-ai-avatar-badge');
      var aiAvatarNameEl = layer.querySelector('#aiw-dream-app-ai-avatar-name');
      var aiAvatarUploadBtn = layer.querySelector('#aiw-dream-app-ai-avatar-upload-btn');
      var aiAvatarUploadLabel = layer.querySelector('#aiw-dream-app-ai-avatar-upload-label');
      var aiAvatarClearBtn = layer.querySelector('#aiw-dream-app-ai-avatar-clear-btn');
      var aiAvatarFileInput = layer.querySelector('#aiw-dream-app-ai-avatar-file');
      var aiAvatarUrlInput = layer.querySelector('#aiw-dream-app-ai-avatar-url');
      var aiAvatarUrlBtn = layer.querySelector('#aiw-dream-app-ai-avatar-url-btn');
      var aiAvatarFeedbackEl = layer.querySelector('#aiw-dream-app-ai-avatar-feedback');
      var msgSpacingInput = layer.querySelector('#aiw-dream-app-msg-spacing');
      var showStatusChk = layer.querySelector('#aiw-dream-app-show-status');
      var showInfoChk = layer.querySelector('#aiw-dream-app-show-info');
      var customCssArea = layer.querySelector('#aiw-dream-app-custom-css');
      var saveBtn = layer.querySelector('#aiw-dream-app-save-btn');
      var exportBtn = layer.querySelector('#aiw-dream-app-export-btn');
      var importBtn = layer.querySelector('#aiw-dream-app-import-btn');
      var fileInput = layer.querySelector('#aiw-dream-app-file-input');
      var resetBtn = layer.querySelector('#aiw-dream-app-reset-btn');
      var presetBtns = layer.querySelectorAll('[data-dream-preset-theme]');
      var colorPickers = layer.querySelectorAll('[data-dream-color-picker-for]');

      var previewBgBadgeEl = layer.querySelector('#aiw-dream-app-preview-bg-badge');
      var initialNormApp = normalizeLocalDreamAppearanceConfig(storySession.appearanceConfig);
      var currentThemeId = initialNormApp.themeId || 'default';
      var formBubbleExtraState = {
        bubbleShape: initialNormApp.bubbleShape || 'tail',
        bubblePadding: initialNormApp.bubblePadding || '12px 15px',
        bubbleMaxWidth: initialNormApp.bubbleMaxWidth || '86%'
      };
      var loadedBubblePresets = [];
      var activeBubblePresetModalCleanup = null;
      var loadedFontPresets = [];
      var activeFontPresetModalCleanup = null;
      var loadedBgPresets = [];
      var activeBgPresetModalCleanup = null;
      var loadedAvatarPresets = [];
      var activeAvatarPresetModalCleanup = null;
      var loadedNineSlicePresets = [];
      var activeNineSlicePresetModalCleanup = null;
      var nineSlicePresetSelect = layer.querySelector('#aiw-dream-nineslice-preset-select');
      var nineSlicePresetSaveBtn = layer.querySelector('#aiw-dream-nineslice-preset-save-btn');
      var loadedCssPresets = [];
      var activeCssPresetModalCleanup = null;
      var cssPresetSelect = layer.querySelector('#aiw-dream-css-preset-select');
      var cssPresetApplyBtn = layer.querySelector('#aiw-dream-css-preset-apply-btn');
      var cssPresetSaveBtn = layer.querySelector('#aiw-dream-css-preset-save-btn');
      var loadedFullThemePresets = [];
      var activeFullThemePresetModalCleanup = null;
      var fullThemePresetSelect = layer.querySelector('#aiw-dream-full-theme-preset-select');
      var fullThemePresetSaveBtn = layer.querySelector('#aiw-dream-full-theme-preset-save-btn');
      var committedBgAssetId = initialNormApp.backgroundImageAssetId || '';
      var uncommittedBgAssetIds = [];
      var formBgAssetState = {
        backgroundImageAssetId: initialNormApp.backgroundImageAssetId || '',
        backgroundImageName: initialNormApp.backgroundImageName || '',
        bgDisplayMode: initialNormApp.bgDisplayMode || 'cover'
      };
      var committedFontAssetId = initialNormApp.fontAssetId || '';
      var uncommittedFontAssetIds = [];
      var committedUserAvatarAssetId = initialNormApp.userAvatarAssetId || '';
      var committedAiAvatarAssetId = initialNormApp.aiAvatarAssetId || '';
      var uncommittedAvatarAssetIds = [];
      var committedUserBubbleAssetId = initialNormApp.userBubbleAssetId || '';
      var committedUserBubbleOriginalAssetId = initialNormApp.userBubbleOriginalAssetId || committedUserBubbleAssetId || '';
      var committedAiBubbleAssetId = initialNormApp.aiBubbleAssetId || '';
      var committedAiBubbleOriginalAssetId = initialNormApp.aiBubbleOriginalAssetId || committedAiBubbleAssetId || '';
      var uncommittedBubbleAssetIds = [];
      var activeCropModalCleanup = null;

      var formFontState = {
        fontSourceType: initialNormApp.fontSourceType || '',
        fontName: initialNormApp.fontName || '',
        fontAssetId: initialNormApp.fontAssetId || '',
        fontUrl: initialNormApp.fontUrl || '',
        fontFormat: initialNormApp.fontFormat || '',
        fontFamily: initialNormApp.fontFamily || ''
      };

      var formAvatarState = {
        userAvatarSourceType: initialNormApp.userAvatarSourceType || '',
        userAvatarAssetId: initialNormApp.userAvatarAssetId || '',
        userAvatarUrl: initialNormApp.userAvatarUrl || '',
        userAvatarName: initialNormApp.userAvatarName || '',
        aiAvatarSourceType: initialNormApp.aiAvatarSourceType || '',
        aiAvatarAssetId: initialNormApp.aiAvatarAssetId || '',
        aiAvatarUrl: initialNormApp.aiAvatarUrl || '',
        aiAvatarName: initialNormApp.aiAvatarName || ''
      };

      var formNineSliceState = {
        nineSliceEnabled: !!initialNormApp.nineSliceEnabled,
        nineSliceActiveTab: initialNormApp.nineSliceActiveTab || 'user',
        userBubbleAssetId: initialNormApp.userBubbleAssetId || '',
        userBubbleAssetName: initialNormApp.userBubbleAssetName || '',
        userBubbleAssetSize: initialNormApp.userBubbleAssetSize || 0,
        userBubbleAssetWidth: initialNormApp.userBubbleAssetWidth || 0,
        userBubbleAssetHeight: initialNormApp.userBubbleAssetHeight || 0,
        userBubbleOriginalAssetId: initialNormApp.userBubbleOriginalAssetId || initialNormApp.userBubbleAssetId || '',
        userBubbleOriginalWidth: initialNormApp.userBubbleOriginalWidth || initialNormApp.userBubbleAssetWidth || 0,
        userBubbleOriginalHeight: initialNormApp.userBubbleOriginalHeight || initialNormApp.userBubbleAssetHeight || 0,
        userBubbleCropRect: initialNormApp.userBubbleCropRect ? Object.assign({}, initialNormApp.userBubbleCropRect) : null,
        userBubbleSlice: initialNormApp.userBubbleSlice ? Object.assign({}, initialNormApp.userBubbleSlice) : null,
        userBubblePadding: initialNormApp.userBubblePadding ? Object.assign({}, initialNormApp.userBubblePadding) : null,
        aiBubbleAssetId: initialNormApp.aiBubbleAssetId || '',
        aiBubbleAssetName: initialNormApp.aiBubbleAssetName || '',
        aiBubbleAssetSize: initialNormApp.aiBubbleAssetSize || 0,
        aiBubbleAssetWidth: initialNormApp.aiBubbleAssetWidth || 0,
        aiBubbleAssetHeight: initialNormApp.aiBubbleAssetHeight || 0,
        aiBubbleOriginalAssetId: initialNormApp.aiBubbleOriginalAssetId || initialNormApp.aiBubbleAssetId || '',
        aiBubbleOriginalWidth: initialNormApp.aiBubbleOriginalWidth || initialNormApp.aiBubbleAssetWidth || 0,
        aiBubbleOriginalHeight: initialNormApp.aiBubbleOriginalHeight || initialNormApp.aiBubbleAssetHeight || 0,
        aiBubbleCropRect: initialNormApp.aiBubbleCropRect ? Object.assign({}, initialNormApp.aiBubbleCropRect) : null,
        aiBubbleSlice: initialNormApp.aiBubbleSlice ? Object.assign({}, initialNormApp.aiBubbleSlice) : null,
        aiBubblePadding: initialNormApp.aiBubblePadding ? Object.assign({}, initialNormApp.aiBubblePadding) : null
      };

      function getNineSliceRoleKeys(role) {
        var isUser = role === 'user';
        return {
          isUser: isUser,
          assetIdKey: isUser ? 'userBubbleAssetId' : 'aiBubbleAssetId',
          assetNameKey: isUser ? 'userBubbleAssetName' : 'aiBubbleAssetName',
          assetSizeKey: isUser ? 'userBubbleAssetSize' : 'aiBubbleAssetSize',
          assetWidthKey: isUser ? 'userBubbleAssetWidth' : 'aiBubbleAssetWidth',
          assetHeightKey: isUser ? 'userBubbleAssetHeight' : 'aiBubbleAssetHeight',
          originalAssetIdKey: isUser ? 'userBubbleOriginalAssetId' : 'aiBubbleOriginalAssetId',
          originalWidthKey: isUser ? 'userBubbleOriginalWidth' : 'aiBubbleOriginalWidth',
          originalHeightKey: isUser ? 'userBubbleOriginalHeight' : 'aiBubbleOriginalHeight',
          cropRectKey: isUser ? 'userBubbleCropRect' : 'aiBubbleCropRect',
          sliceKey: isUser ? 'userBubbleSlice' : 'aiBubbleSlice',
          paddingKey: isUser ? 'userBubblePadding' : 'aiBubblePadding',
          label: isUser ? '用户气泡' : 'AI 气泡',
          defaultFile: isUser ? 'user_bubble.png' : 'ai_bubble.png'
        };
      }

      function getAllActiveFormBubbleAssetIds() {
        return [
          formNineSliceState.userBubbleAssetId,
          formNineSliceState.userBubbleOriginalAssetId,
          formNineSliceState.aiBubbleAssetId,
          formNineSliceState.aiBubbleOriginalAssetId
        ].filter(Boolean);
      }

      function getNineSliceRoleNaturalDims(role) {
        var keys = getNineSliceRoleKeys(role);
        var previewEl = layer.querySelector('#aiw-dream-nineslice-' + role + '-preview');
        var imgEl = previewEl ? previewEl.querySelector('.aiw-dream-nineslice-img') : null;
        var w = imgEl && imgEl.naturalWidth ? imgEl.naturalWidth : 0;
        var h = imgEl && imgEl.naturalHeight ? imgEl.naturalHeight : 0;
        var aid = formNineSliceState[keys.assetIdKey];
        var cached = aid ? _dreamBubbleRuntimeCache[aid] : null;
        if ((!w || !h) && cached) {
          w = w || Number(cached.width) || 0;
          h = h || Number(cached.height) || 0;
        }
        if (!w || !h) {
          w = w || Number(formNineSliceState[keys.assetWidthKey]) || 0;
          h = h || Number(formNineSliceState[keys.assetHeightKey]) || 0;
        }
        if (w > 0 && h > 0) {
          formNineSliceState[keys.assetWidthKey] = w;
          formNineSliceState[keys.assetHeightKey] = h;
          if (cached) {
            cached.width = cached.width || w;
            cached.height = cached.height || h;
          }
        }
        return { width: w, height: h };
      }

      function ensureNineSliceRoleSliceReady(role, width, height) {
        var keys = getNineSliceRoleKeys(role);
        if (!formNineSliceState[keys.assetIdKey]) {
          formNineSliceState[keys.sliceKey] = null;
          return null;
        }
        var existing = formNineSliceState[keys.sliceKey];
        if (!existing) {
          if (width > 0 && height > 0) {
            formNineSliceState[keys.sliceKey] = computeDefaultDreamNineSlice(width, height);
          }
          return formNineSliceState[keys.sliceKey];
        }
        if (width > 0 && height > 0) {
          formNineSliceState[keys.sliceKey] = clampDreamNineSlice(existing, width, height);
        }
        return formNineSliceState[keys.sliceKey];
      }

      function updateNineSliceOverlayAndInputs(role, opts) {
        var options = opts && typeof opts === 'object' ? opts : {};
        var keys = getNineSliceRoleKeys(role);
        var hasBubble = !!formNineSliceState[keys.assetIdKey];
        var previewEl = layer.querySelector('#aiw-dream-nineslice-' + role + '-preview');
        var sliceBoxEl = layer.querySelector('#aiw-dream-nineslice-' + role + '-slice-box');
        var centerInfoEl = layer.querySelector('#aiw-dream-nineslice-' + role + '-center-info');
        var metaEl = layer.querySelector('#aiw-dream-nineslice-' + role + '-meta');

        var inputLeft = layer.querySelector('#aiw-dream-nineslice-' + role + '-slice-left');
        var inputRight = layer.querySelector('#aiw-dream-nineslice-' + role + '-slice-right');
        var inputTop = layer.querySelector('#aiw-dream-nineslice-' + role + '-slice-top');
        var inputBottom = layer.querySelector('#aiw-dream-nineslice-' + role + '-slice-bottom');
        var inputs = [
          { edge: 'left', el: inputLeft },
          { edge: 'right', el: inputRight },
          { edge: 'top', el: inputTop },
          { edge: 'bottom', el: inputBottom }
        ];

        if (!hasBubble) {
          if (sliceBoxEl) sliceBoxEl.classList.add('is-disabled');
          if (centerInfoEl) centerInfoEl.textContent = '请先导入气泡图片';
          inputs.forEach(function(item) {
            if (!item.el) return;
            item.el.disabled = true;
            item.el.value = '';
            item.el.removeAttribute('max');
          });
          return;
        }

        var dims = getNineSliceRoleNaturalDims(role);
        var slice = ensureNineSliceRoleSliceReady(role, dims.width, dims.height);

        if (sliceBoxEl) sliceBoxEl.classList.toggle('is-disabled', !slice);

        if (dims.width > 0 && dims.height > 0 && metaEl) {
          var cachedMeta = _dreamBubbleRuntimeCache[formNineSliceState[keys.assetIdKey]];
          var fname = (cachedMeta && cachedMeta.fileName) || formNineSliceState[keys.assetNameKey] || keys.defaultFile;
          var hasCrop = !!(formNineSliceState[keys.cropRectKey] && formNineSliceState[keys.originalAssetIdKey] && formNineSliceState[keys.originalAssetIdKey] !== formNineSliceState[keys.assetIdKey]);
          var origW = Number(formNineSliceState[keys.originalWidthKey]) || dims.width;
          var origH = Number(formNineSliceState[keys.originalHeightKey]) || dims.height;
          metaEl.textContent = hasCrop
            ? ('文件名: ' + fname + ' | 已裁剪尺寸: ' + dims.width + ' × ' + dims.height + ' px（原图 ' + origW + ' × ' + origH + ' px）')
            : ('文件名: ' + fname + ' | 原始尺寸: ' + dims.width + ' × ' + dims.height + ' px');
        }

        if (slice) {
          var maxLeft = dims.width > 0 ? Math.max(0, dims.width - 1 - slice.right) : 0;
          var maxRight = dims.width > 0 ? Math.max(0, dims.width - 1 - slice.left) : 0;
          var maxTop = dims.height > 0 ? Math.max(0, dims.height - 1 - slice.bottom) : 0;
          var maxBottom = dims.height > 0 ? Math.max(0, dims.height - 1 - slice.top) : 0;
          var maxMap = { left: maxLeft, right: maxRight, top: maxTop, bottom: maxBottom };

          inputs.forEach(function(item) {
            if (!item.el) return;
            item.el.disabled = false;
            if (dims.width > 0 && dims.height > 0) {
              item.el.max = String(maxMap[item.edge]);
            }
            if (options.skipFocusedInput && options.skipFocusedInput === item.el) {
              return;
            }
            var strVal = String(slice[item.edge]);
            if (item.el.value !== strVal) {
              item.el.value = strVal;
            }
          });

          if (centerInfoEl) {
            if (dims.width > 0 && dims.height > 0) {
              var centerW = Math.max(1, dims.width - slice.left - slice.right);
              var centerH = Math.max(1, dims.height - slice.top - slice.bottom);
              centerInfoEl.textContent = '中心区域：' + centerW + ' × ' + centerH + ' px';
            } else {
              centerInfoEl.textContent = '';
            }
          }
        } else {
          inputs.forEach(function(item) {
            if (!item.el) return;
            item.el.disabled = true;
            item.el.value = '';
          });
          if (centerInfoEl) centerInfoEl.textContent = '加载图片尺寸中...';
        }

        if (!previewEl || !slice || dims.width <= 0 || dims.height <= 0) return;
        var imgEl = previewEl.querySelector('.aiw-dream-nineslice-img');
        var overlayEl = previewEl.querySelector('.aiw-dream-nineslice-overlay');
        if (!imgEl || !overlayEl) return;

        var displayW = imgEl.clientWidth;
        var displayH = imgEl.clientHeight;
        if (!displayW || !displayH) return;

        overlayEl.style.left = imgEl.offsetLeft + 'px';
        overlayEl.style.top = imgEl.offsetTop + 'px';
        overlayEl.style.width = displayW + 'px';
        overlayEl.style.height = displayH + 'px';
        overlayEl.hidden = false;

        var leftLine = overlayEl.querySelector('[data-slice-edge="left"]');
        var rightLine = overlayEl.querySelector('[data-slice-edge="right"]');
        var topLine = overlayEl.querySelector('[data-slice-edge="top"]');
        var bottomLine = overlayEl.querySelector('[data-slice-edge="bottom"]');

        var leftDisplayPx = (slice.left / dims.width) * displayW;
        var rightDisplayPx = ((dims.width - slice.right) / dims.width) * displayW;
        var topDisplayPx = (slice.top / dims.height) * displayH;
        var bottomDisplayPx = ((dims.height - slice.bottom) / dims.height) * displayH;

        if (leftLine) {
          leftLine.style.left = leftDisplayPx + 'px';
          leftLine.setAttribute('aria-valuenow', String(slice.left));
        }
        if (rightLine) {
          rightLine.style.left = rightDisplayPx + 'px';
          rightLine.setAttribute('aria-valuenow', String(slice.right));
        }
        if (topLine) {
          topLine.style.top = topDisplayPx + 'px';
          topLine.setAttribute('aria-valuenow', String(slice.top));
        }
        if (bottomLine) {
          bottomLine.style.top = bottomDisplayPx + 'px';
          bottomLine.setAttribute('aria-valuenow', String(slice.bottom));
        }
      }

      function teardownNineSlicePreviewObserver(previewEl) {
        if (!previewEl) return;
        if (previewEl._ninesliceResizeObserver) {
          try {
            previewEl._ninesliceResizeObserver.disconnect();
          } catch (_) {}
          previewEl._ninesliceResizeObserver = null;
        }
      }

      function mountNineSlicePreviewEditor(role, previewEl, cached) {
        if (!previewEl || !cached || !cached.dataUrl) return;
        var keys = getNineSliceRoleKeys(role);
        if (previewEl.dataset.renderedAssetId === cached.id && previewEl.querySelector('.aiw-dream-nineslice-img')) {
          updateNineSliceOverlayAndInputs(role);
          return;
        }

        teardownNineSlicePreviewObserver(previewEl);
        previewEl.dataset.renderedAssetId = cached.id;
        previewEl.innerHTML = '';

        var stage = document.createElement('div');
        stage.className = 'aiw-dream-nineslice-stage';
        stage.setAttribute('data-nineslice-stage', role);

        var img = document.createElement('img');
        img.className = 'aiw-dream-nineslice-img';
        img.alt = keys.isUser ? '用户九图气泡原图' : 'AI 九图气泡原图';
        img.draggable = false;
        img.src = cached.dataUrl;

        var overlay = document.createElement('div');
        overlay.className = 'aiw-dream-nineslice-overlay';
        overlay.setAttribute('data-nineslice-overlay', role);
        overlay.hidden = true;

        var edgeDefs = [
          { edge: 'left', orientation: 'is-vertical', cls: 'is-left', label: '左切割线' },
          { edge: 'right', orientation: 'is-vertical', cls: 'is-right', label: '右切割线' },
          { edge: 'top', orientation: 'is-horizontal', cls: 'is-top', label: '上切割线' },
          { edge: 'bottom', orientation: 'is-horizontal', cls: 'is-bottom', label: '下切割线' }
        ];

        var activeDrag = null;

        function applyDragPointerPosition(edge, clientX, clientY, grabOffset) {
          var dims = getNineSliceRoleNaturalDims(role);
          if (dims.width <= 0 || dims.height <= 0) return;
          var rect = img.getBoundingClientRect();
          if (!rect.width || !rect.height) return;

          var curSlice = ensureNineSliceRoleSliceReady(role, dims.width, dims.height) || computeDefaultDreamNineSlice(dims.width, dims.height);
          var nextSlice = Object.assign({}, curSlice);

          if (edge === 'left') {
            var effLeftX = clientX - grabOffset;
            nextSlice.left = Math.round(((effLeftX - rect.left) / rect.width) * dims.width);
          } else if (edge === 'right') {
            var effRightX = clientX - grabOffset;
            nextSlice.right = Math.round(((rect.right - effRightX) / rect.width) * dims.width);
          } else if (edge === 'top') {
            var effTopY = clientY - grabOffset;
            nextSlice.top = Math.round(((effTopY - rect.top) / rect.height) * dims.height);
          } else if (edge === 'bottom') {
            var effBottomY = clientY - grabOffset;
            nextSlice.bottom = Math.round(((rect.bottom - effBottomY) / rect.height) * dims.height);
          }

          formNineSliceState[keys.sliceKey] = clampDreamNineSlice(nextSlice, dims.width, dims.height, edge);
          updateNineSliceOverlayAndInputs(role);
          applyDreamPreviewNineSliceStyles(layer, getFormAppearanceConfig());
        }

        edgeDefs.forEach(function(def) {
          var lineEl = document.createElement('div');
          lineEl.className = 'aiw-dream-nineslice-line ' + def.orientation + ' ' + def.cls;
          lineEl.setAttribute('data-slice-edge', def.edge);
          lineEl.setAttribute('role', 'slider');
          lineEl.setAttribute('aria-label', def.label);
          lineEl.setAttribute('tabindex', '0');

          var dashEl = document.createElement('span');
          dashEl.className = 'aiw-dream-nineslice-line-bar';
          lineEl.appendChild(dashEl);

          var handleEl = document.createElement('span');
          handleEl.className = 'aiw-dream-nineslice-handle';
          handleEl.setAttribute('data-slice-edge', def.edge);
          handleEl.title = '拖动调整' + def.label;
          lineEl.appendChild(handleEl);

          lineEl.addEventListener('pointerdown', function(e) {
            if (e.pointerType === 'mouse' && e.button !== 0) return;
            e.preventDefault();
            e.stopPropagation();

            var rect = img.getBoundingClientRect();
            var dims = getNineSliceRoleNaturalDims(role);
            var curSlice = ensureNineSliceRoleSliceReady(role, dims.width, dims.height);
            var grabOffset = 0;
            if (curSlice && dims.width > 0 && dims.height > 0 && rect.width > 0 && rect.height > 0) {
              if (def.edge === 'left') {
                var lineScreenX = rect.left + (curSlice.left / dims.width) * rect.width;
                grabOffset = e.clientX - lineScreenX;
              } else if (def.edge === 'right') {
                var rLineScreenX = rect.left + ((dims.width - curSlice.right) / dims.width) * rect.width;
                grabOffset = e.clientX - rLineScreenX;
              } else if (def.edge === 'top') {
                var lineScreenY = rect.top + (curSlice.top / dims.height) * rect.height;
                grabOffset = e.clientY - lineScreenY;
              } else if (def.edge === 'bottom') {
                var bLineScreenY = rect.top + ((dims.height - curSlice.bottom) / dims.height) * rect.height;
                grabOffset = e.clientY - bLineScreenY;
              }
              grabOffset = Math.max(-14, Math.min(14, grabOffset));
            }

            activeDrag = {
              edge: def.edge,
              pointerId: e.pointerId,
              lineEl: lineEl,
              grabOffset: grabOffset
            };
            lineEl.classList.add('is-dragging');
            overlay.classList.add('is-dragging');
            try {
              lineEl.setPointerCapture(e.pointerId);
            } catch (_) {}
          });

          lineEl.addEventListener('pointermove', function(e) {
            if (!activeDrag || activeDrag.pointerId !== e.pointerId || activeDrag.lineEl !== lineEl) return;
            e.preventDefault();
            applyDragPointerPosition(activeDrag.edge, e.clientX, e.clientY, activeDrag.grabOffset);
          });

          function finishDrag(e) {
            if (!activeDrag || activeDrag.pointerId !== e.pointerId || activeDrag.lineEl !== lineEl) return;
            lineEl.classList.remove('is-dragging');
            overlay.classList.remove('is-dragging');
            try {
              if (lineEl.hasPointerCapture && lineEl.hasPointerCapture(e.pointerId)) {
                lineEl.releasePointerCapture(e.pointerId);
              }
            } catch (_) {}
            activeDrag = null;
          }

          lineEl.addEventListener('pointerup', finishDrag);
          lineEl.addEventListener('pointercancel', finishDrag);
          overlay.appendChild(lineEl);
        });

        stage.appendChild(img);
        stage.appendChild(overlay);
        previewEl.appendChild(stage);

        var handleImgReady = function() {
          if (!previewEl.isConnected) return;
          updateNineSliceOverlayAndInputs(role);
        };
        img.addEventListener('load', handleImgReady);
        if (img.complete && img.naturalWidth > 0) {
          requestAnimationFrame(handleImgReady);
        }

        if (typeof ResizeObserver !== 'undefined') {
          var ro = new ResizeObserver(function() {
            if (!layer.isConnected) {
              ro.disconnect();
              return;
            }
            updateNineSliceOverlayAndInputs(role);
          });
          ro.observe(img);
          ro.observe(previewEl);
          previewEl._ninesliceResizeObserver = ro;
        }
      }

      function syncNineSlicePaddingUI(role, opts) {
        var options = opts && typeof opts === 'object' ? opts : {};
        var keys = getNineSliceRoleKeys(role);
        var curPad = normalizeDreamBubblePadding(formNineSliceState[keys.paddingKey]);
        var displayPad = curPad || DREAM_BUBBLE_PADDING_DEFAULTS;
        var summaryEl = layer.querySelector('#aiw-dream-nineslice-' + role + '-pad-summary');
        if (summaryEl) {
          summaryEl.textContent = curPad
            ? ('上 ' + curPad.top + ' · 下 ' + curPad.bottom + ' · 左 ' + curPad.left + ' · 右 ' + curPad.right + ' px')
            : '沿用旧版默认（调整后启用自定义）';
        }
        ['top', 'bottom', 'left', 'right'].forEach(function(edge) {
          var v = displayPad[edge];
          var valEl = layer.querySelector('#aiw-dream-nineslice-' + role + '-pad-' + edge + '-val');
          var rangeEl = layer.querySelector('#aiw-dream-nineslice-' + role + '-pad-' + edge + '-range');
          var numEl = layer.querySelector('#aiw-dream-nineslice-' + role + '-pad-' + edge + '-num');
          if (valEl) valEl.textContent = v + 'px';
          if (rangeEl && rangeEl.value !== String(v)) rangeEl.value = String(v);
          if (numEl && options.skipFocusedInput !== numEl && numEl.value !== String(v)) {
            numEl.value = String(v);
          }
        });
      }

      function syncNineSliceRoleUI(role) {
        var keys = getNineSliceRoleKeys(role);
        var badge = layer.querySelector('#aiw-dream-nineslice-' + role + '-badge');
        var uploadLabel = layer.querySelector('#aiw-dream-nineslice-' + role + '-upload-label');
        var cropBtn = layer.querySelector('#aiw-dream-nineslice-' + role + '-crop-btn');
        var preview = layer.querySelector('#aiw-dream-nineslice-' + role + '-preview');
        var meta = layer.querySelector('#aiw-dream-nineslice-' + role + '-meta');

        var aid = formNineSliceState[keys.assetIdKey];
        var origAid = formNineSliceState[keys.originalAssetIdKey] || aid;
        var hasBubble = !!aid;
        var isCropped = !!(hasBubble && origAid && origAid !== aid && formNineSliceState[keys.cropRectKey]);
        if (badge) {
          badge.textContent = !hasBubble ? '未上传' : (isCropped ? '已裁剪' : '已上传本地图片');
        }
        if (uploadLabel) uploadLabel.textContent = hasBubble ? '更换图片' : '选择本地图片';
        if (cropBtn) cropBtn.disabled = !hasBubble;

        if (preview) {
          if (hasBubble) {
            var cached = _dreamBubbleRuntimeCache[aid];
            if (cached && cached.loadedOk && !cached.loadFailed && cached.dataUrl) {
              mountNineSlicePreviewEditor(role, preview, cached);
              if (meta) {
                var w = cached.width || formNineSliceState[keys.assetWidthKey] || '?';
                var h = cached.height || formNineSliceState[keys.assetHeightKey] || '?';
                var origW = formNineSliceState[keys.originalWidthKey] || w;
                var origH = formNineSliceState[keys.originalHeightKey] || h;
                var fname = cached.fileName || formNineSliceState[keys.assetNameKey] || keys.defaultFile;
                meta.textContent = isCropped
                  ? ('文件名: ' + fname + ' | 已裁剪尺寸: ' + w + ' × ' + h + ' px（原图 ' + origW + ' × ' + origH + ' px）')
                  : ('文件名: ' + fname + ' | 原始尺寸: ' + w + ' × ' + h + ' px');
              }
            } else if (cached && cached.loadFailed) {
              teardownNineSlicePreviewObserver(preview);
              preview.dataset.renderedAssetId = '';
              preview.innerHTML = '<span style="font-size:12px;color:#dc2626;">' + keys.label + '素材加载失败，已自动回退为普通气泡，请重新选择本地图片</span>';
              if (meta) meta.textContent = '';
            } else {
              teardownNineSlicePreviewObserver(preview);
              preview.dataset.renderedAssetId = '';
              preview.innerHTML = '<span style="font-size:12px;color:var(--aiw-hint,#64748b);">正在加载' + keys.label + '图片...</span>';
              ensureDreamBubbleAssetLoaded(aid, layer);
            }
          } else {
            teardownNineSlicePreviewObserver(preview);
            preview.dataset.renderedAssetId = '';
            preview.innerHTML = '<span style="font-size:12px;color:var(--aiw-hint,#64748b);">暂无' + keys.label + '图片，点击上方按钮选择本地 PNG/WebP 图片</span>';
            if (meta) meta.textContent = '';
          }
        }
        updateNineSliceOverlayAndInputs(role);
        syncNineSlicePaddingUI(role);
      }

      function syncNineSliceManagementUI() {
        var enabledChk = layer.querySelector('#aiw-dream-app-nineslice-enabled');
        if (enabledChk) enabledChk.checked = !!formNineSliceState.nineSliceEnabled;

        var tabUserBtn = layer.querySelector('#aiw-dream-nineslice-tab-user');
        var tabAiBtn = layer.querySelector('#aiw-dream-nineslice-tab-ai');
        var panelUser = layer.querySelector('#aiw-dream-nineslice-panel-user');
        var panelAi = layer.querySelector('#aiw-dream-nineslice-panel-ai');

        var isAiTab = formNineSliceState.nineSliceActiveTab === 'ai';
        if (tabUserBtn) tabUserBtn.classList.toggle('is-active', !isAiTab);
        if (tabAiBtn) tabAiBtn.classList.toggle('is-active', isAiTab);
        if (panelUser) panelUser.style.display = isAiTab ? 'none' : 'block';
        if (panelAi) panelAi.style.display = isAiTab ? 'block' : 'none';

        syncNineSliceRoleUI('user');
        syncNineSliceRoleUI('ai');

        requestAnimationFrame(function() {
          if (!layer.isConnected) return;
          updateNineSliceOverlayAndInputs(isAiTab ? 'ai' : 'user');
        });
      }

      var handleNineSliceWindowResize = function() {
        if (!layer.isConnected) {
          window.removeEventListener('resize', handleNineSliceWindowResize);
          return;
        }
        updateNineSliceOverlayAndInputs(formNineSliceState.nineSliceActiveTab === 'ai' ? 'ai' : 'user');
        if (formNineSliceState.nineSliceEnabled) {
          applyDreamPreviewNineSliceStyles(layer, getFormAppearanceConfig());
        }
      };
      window.addEventListener('resize', handleNineSliceWindowResize);

      layer._syncDreamNineSliceSettingUI = syncNineSliceManagementUI;

      async function cleanupDiscardedTempBubbleAssets(keepAssetIds) {
        if (!S()) return;
        var deleter = typeof S().deleteDreamBubbleAssetIfUnreferenced === 'function'
          ? function(bid) { return S().deleteDreamBubbleAssetIfUnreferenced(bid, storySession.id); }
          : (typeof S().deleteDreamBubbleAsset === 'function' ? S().deleteDreamBubbleAsset : null);
        if (!deleter) return;
        var keepSet = {};
        if (Array.isArray(keepAssetIds)) {
          keepAssetIds.forEach(function(id) {
            if (id) keepSet[id] = true;
          });
        }
        var committedSet = {};
        [
          committedUserBubbleAssetId,
          committedUserBubbleOriginalAssetId,
          committedAiBubbleAssetId,
          committedAiBubbleOriginalAssetId
        ].forEach(function(id) {
          if (id) committedSet[id] = true;
        });
        var nextList = [];
        for (var i = 0; i < uncommittedBubbleAssetIds.length; i++) {
          var bid = uncommittedBubbleAssetIds[i];
          if (!bid || keepSet[bid] || committedSet[bid]) {
            if (bid && keepSet[bid]) nextList.push(bid);
            continue;
          }
          try {
            var deleted = await deleter(bid);
            if (deleted) {
              delete _dreamBubbleRuntimeCache[bid];
            }
          } catch (_) {}
        }
        uncommittedBubbleAssetIds = nextList;
      }

      layer._cleanupUnsavedAppearanceAssets = async function() {
        if (typeof activeCropModalCleanup === 'function') {
          try { activeCropModalCleanup(); } catch (_) {}
          activeCropModalCleanup = null;
        }
        if (typeof activeBubblePresetModalCleanup === 'function') {
          try { activeBubblePresetModalCleanup(); } catch (_) {}
          activeBubblePresetModalCleanup = null;
        }
        if (typeof activeFontPresetModalCleanup === 'function') {
          try { activeFontPresetModalCleanup(); } catch (_) {}
          activeFontPresetModalCleanup = null;
        }
        if (typeof activeBgPresetModalCleanup === 'function') {
          try { activeBgPresetModalCleanup(); } catch (_) {}
          activeBgPresetModalCleanup = null;
        }
        if (typeof activeAvatarPresetModalCleanup === 'function') {
          try { activeAvatarPresetModalCleanup(); } catch (_) {}
          activeAvatarPresetModalCleanup = null;
        }
        if (typeof activeNineSlicePresetModalCleanup === 'function') {
          try { activeNineSlicePresetModalCleanup(); } catch (_) {}
          activeNineSlicePresetModalCleanup = null;
        }
        if (typeof activeCssPresetModalCleanup === 'function') {
          try { activeCssPresetModalCleanup(); } catch (_) {}
          activeCssPresetModalCleanup = null;
        }
        if (typeof activeFullThemePresetModalCleanup === 'function') {
          try { activeFullThemePresetModalCleanup(); } catch (_) {}
          activeFullThemePresetModalCleanup = null;
        }
        await cleanupDiscardedTempBgAssets(committedBgAssetId);
        await cleanupDiscardedTempFontAssets(committedFontAssetId);
        await cleanupDiscardedTempAvatarAssets([committedUserAvatarAssetId, committedAiAvatarAssetId]);
        await cleanupDiscardedTempBubbleAssets([]);
      };

      function setAvatarFeedbackMessage(role, type, text) {
        var el = role === 'user' ? userAvatarFeedbackEl : aiAvatarFeedbackEl;
        if (!el) return;
        if (!text) {
          el.hidden = true;
          el.textContent = '';
          el.className = 'aiw-dream-font-feedback';
          return;
        }
        el.hidden = false;
        el.className = 'aiw-dream-font-feedback is-' + (type || 'info');
        el.textContent = text;
      }

      function renderSettingAvatarThumb(thumbEl, sourceType, assetId, url, isUser) {
        if (!thumbEl) return;
        var defaultIcon = isUser ? 'fa-solid fa-user' : 'fa-solid fa-wand-magic-sparkles';
        var imgSrc = '';
        if (sourceType === 'upload' && assetId) {
          var cached = _dreamAvatarRuntimeCache[assetId];
          if (cached && cached.dataUrl) {
            imgSrc = cached.dataUrl;
          } else {
            ensureDreamAvatarAssetLoaded(assetId, layer, getFormAppearanceConfig());
          }
        } else if (sourceType === 'url' && url) {
          imgSrc = url;
        }
        if (imgSrc) {
          thumbEl.innerHTML = '';
          var img = document.createElement('img');
          img.alt = isUser ? '用户头像预览' : 'AI 头像预览';
          img.src = imgSrc;
          img.onerror = function() {
            thumbEl.innerHTML = '<i class="' + defaultIcon + '"></i>';
          };
          thumbEl.appendChild(img);
        } else {
          thumbEl.innerHTML = '<i class="' + defaultIcon + '"></i>';
        }
      }

      function syncAvatarManagementUI() {
        var hasUserAvatar = !!(formAvatarState.userAvatarSourceType === 'upload' && formAvatarState.userAvatarAssetId) ||
          !!(formAvatarState.userAvatarSourceType === 'url' && formAvatarState.userAvatarUrl);
        if (userAvatarBadgeEl) {
          userAvatarBadgeEl.textContent = formAvatarState.userAvatarSourceType === 'upload'
            ? '本地上传'
            : (formAvatarState.userAvatarSourceType === 'url' ? 'URL 导入' : '默认占位');
        }
        if (userAvatarNameEl) {
          userAvatarNameEl.textContent = hasUserAvatar
            ? (formAvatarState.userAvatarName || '自定义用户头像')
            : '未设置（使用默认占位头像）';
        }
        if (userAvatarUploadLabel) {
          userAvatarUploadLabel.textContent = hasUserAvatar ? '更换本地图片' : '上传本地图片';
        }
        if (userAvatarUrlInput && formAvatarState.userAvatarSourceType !== 'url') {
          userAvatarUrlInput.value = formAvatarState.userAvatarUrl || '';
        }
        renderSettingAvatarThumb(
          userAvatarThumbEl,
          formAvatarState.userAvatarSourceType,
          formAvatarState.userAvatarAssetId,
          formAvatarState.userAvatarUrl,
          true
        );

        var hasAiAvatar = !!(formAvatarState.aiAvatarSourceType === 'upload' && formAvatarState.aiAvatarAssetId) ||
          !!(formAvatarState.aiAvatarSourceType === 'url' && formAvatarState.aiAvatarUrl);
        if (aiAvatarBadgeEl) {
          aiAvatarBadgeEl.textContent = formAvatarState.aiAvatarSourceType === 'upload'
            ? '本地上传'
            : (formAvatarState.aiAvatarSourceType === 'url' ? 'URL 导入' : '默认占位');
        }
        if (aiAvatarNameEl) {
          aiAvatarNameEl.textContent = hasAiAvatar
            ? (formAvatarState.aiAvatarName || '自定义 AI 头像')
            : '未设置（使用默认占位头像）';
        }
        if (aiAvatarUploadLabel) {
          aiAvatarUploadLabel.textContent = hasAiAvatar ? '更换本地图片' : '上传本地图片';
        }
        if (aiAvatarUrlInput && formAvatarState.aiAvatarSourceType !== 'url') {
          aiAvatarUrlInput.value = formAvatarState.aiAvatarUrl || '';
        }
        renderSettingAvatarThumb(
          aiAvatarThumbEl,
          formAvatarState.aiAvatarSourceType,
          formAvatarState.aiAvatarAssetId,
          formAvatarState.aiAvatarUrl,
          false
        );
      }

      layer._syncDreamAvatarSettingThumbs = syncAvatarManagementUI;

      async function cleanupDiscardedTempAvatarAssets(keepAssetIds) {
        var deleter = (S() && typeof S().deleteDreamAvatarAssetIfUnreferenced === 'function')
          ? function(aid) { return S().deleteDreamAvatarAssetIfUnreferenced(aid, { excludeStoryId: '' }); }
          : (S() && typeof S().deleteDreamAvatarAsset === 'function' ? S().deleteDreamAvatarAsset : null);
        if (!deleter) return;
        var keepSet = {};
        if (Array.isArray(keepAssetIds)) {
          keepAssetIds.forEach(function(id) {
            if (id) keepSet[id] = true;
          });
        }
        var nextList = [];
        for (var i = 0; i < uncommittedAvatarAssetIds.length; i++) {
          var aid = uncommittedAvatarAssetIds[i];
          if (!aid || keepSet[aid] || aid === committedUserAvatarAssetId || aid === committedAiAvatarAssetId) {
            if (aid && keepSet[aid]) nextList.push(aid);
            continue;
          }
          try {
            var deleted = await deleter(aid);
            if (deleted) {
              delete _dreamAvatarRuntimeCache[aid];
            }
          } catch (_) {}
        }
        uncommittedAvatarAssetIds = nextList;
      }

      function setFontFeedbackMessage(type, text) {
        if (!fontFeedbackEl) return;
        if (!text) {
          fontFeedbackEl.hidden = true;
          fontFeedbackEl.textContent = '';
          fontFeedbackEl.className = 'aiw-dream-font-feedback';
          return;
        }
        fontFeedbackEl.hidden = false;
        fontFeedbackEl.className = 'aiw-dream-font-feedback is-' + (type || 'info');
        fontFeedbackEl.textContent = text;
      }

      function syncFontManagementUI() {
        var hasCustomFont = !!(formFontState.fontSourceType === 'upload' && formFontState.fontAssetId) ||
          !!(formFontState.fontSourceType === 'url' && formFontState.fontUrl);
        if (fontCurrentNameEl) {
          fontCurrentNameEl.textContent = hasCustomFont
            ? (formFontState.fontName || '自定义字体')
            : '默认系统字体';
        }
        if (fontSourceBadgeEl) {
          fontSourceBadgeEl.textContent = formFontState.fontSourceType === 'upload'
            ? '本地上传'
            : (formFontState.fontSourceType === 'url' ? 'URL 导入' : '默认');
        }
        if (fontUploadLabel) {
          fontUploadLabel.textContent = hasCustomFont ? '更换字体文件' : '上传字体文件';
        }
        if (fontInput) {
          fontInput.value = formFontState.fontFamily || '';
        }
        if (fontUrlInput && formFontState.fontSourceType !== 'url') {
          fontUrlInput.value = formFontState.fontUrl || '';
        }
      }

      async function cleanupDiscardedTempFontAssets(keepAssetId) {
        var deleter = (S() && typeof S().deleteDreamFontAssetIfUnreferenced === 'function')
          ? function(fid) { return S().deleteDreamFontAssetIfUnreferenced(fid, { excludeStoryId: '' }); }
          : (S() && typeof S().deleteDreamFontAsset === 'function' ? S().deleteDreamFontAsset : null);
        if (!deleter) return;
        var nextList = [];
        for (var i = 0; i < uncommittedFontAssetIds.length; i++) {
          var fid = uncommittedFontAssetIds[i];
          if (!fid || fid === keepAssetId || fid === committedFontAssetId) {
            if (fid && fid === keepAssetId) nextList.push(fid);
            continue;
          }
          try {
            var deleted = await deleter(fid);
            if (deleted) {
              delete _dreamFontRuntimeCache[fid];
            }
          } catch (_) {}
        }
        uncommittedFontAssetIds = nextList;
      }

      function syncBgInputPlaceholder() {
        if (!bgImgInput) return;
        if (formBgAssetState.backgroundImageAssetId) {
          bgImgInput.placeholder = '已选择本地图片：' + (formBgAssetState.backgroundImageName || '本地背景图片') + '（可输入远程 URL 覆盖）';
        } else {
          bgImgInput.placeholder = 'https://... 或点击右侧上传本地图片';
        }
      }

      async function cleanupDiscardedTempBgAssets(keepAssetId) {
        var deleter = (S() && typeof S().deleteDreamBgAssetIfUnreferenced === 'function')
          ? function(bid) { return S().deleteDreamBgAssetIfUnreferenced(bid, { excludeStoryId: '' }); }
          : (S() && typeof S().deleteDreamBgAsset === 'function' ? S().deleteDreamBgAsset : null);
        if (!deleter) return;
        var nextList = [];
        for (var i = 0; i < uncommittedBgAssetIds.length; i++) {
          var bid = uncommittedBgAssetIds[i];
          if (!bid || bid === keepAssetId || bid === committedBgAssetId) {
            if (bid && bid === keepAssetId) nextList.push(bid);
            continue;
          }
          try {
            var deleted = await deleter(bid);
            if (deleted) {
              delete _dreamBgRuntimeCache[bid];
            }
          } catch (_) {}
        }
        uncommittedBgAssetIds = nextList;
      }

      function parseHexForNativeInput(rawVal, fallbackHex) {
        var s = String(rawVal || '').trim();
        if (/^#[0-9a-fA-F]{6}$/.test(s)) return s.toLowerCase();
        if (/^#[0-9a-fA-F]{3}$/.test(s)) {
          return ('#' + s[1] + s[1] + s[2] + s[2] + s[3] + s[3]).toLowerCase();
        }
        return fallbackHex || '#ffffff';
      }

      function syncColorSwatchesAndPresetCards() {
        colorPickers.forEach(function(pickerEl) {
          var targetId = pickerEl.getAttribute('data-dream-color-picker-for');
          var fallbackHex = pickerEl.getAttribute('data-dream-color-fallback') || '#ffffff';
          var textEl = targetId ? layer.querySelector('#' + targetId) : null;
          var swatchFillEl = targetId ? layer.querySelector('[data-dream-color-swatch-for="' + targetId + '"]') : null;
          var val = textEl ? String(textEl.value || '').trim() : '';
          if (swatchFillEl) {
            swatchFillEl.style.backgroundColor = '';
            swatchFillEl.style.backgroundColor = val || 'transparent';
          }
          pickerEl.value = parseHexForNativeInput(val, fallbackHex);
        });
        presetBtns.forEach(function(btn) {
          var tId = btn.getAttribute('data-dream-preset-theme');
          btn.classList.toggle('is-active', tId === currentThemeId);
        });
      }

      function syncAppearancePreviewStyles(cfgToApply) {
        var normCfg = normalizeLocalDreamAppearanceConfig(cfgToApply);
        applyDreamAppearanceStyles(layer, normCfg);
        if (previewBgBadgeEl) {
          previewBgBadgeEl.textContent = normCfg.backgroundColor ? ('背景：' + normCfg.backgroundColor) : '默认背景';
        }
      }

      function getFormAppearanceConfig() {
        var userBubbleVal = bubbleBgUserInput ? bubbleBgUserInput.value : '';
        var userTextColVal = bubbleColUserInput ? bubbleColUserInput.value : '';
        var aiBubbleVal = bubbleBgAsstInput ? bubbleBgAsstInput.value : '';
        var aiTextColVal = bubbleColAsstInput ? bubbleColAsstInput.value : '';
        return normalizeLocalDreamAppearanceConfig({
          themeId: currentThemeId || 'custom',
          themeName: nameInput ? nameInput.value : '自定义美化方案',
          backgroundColor: bgColorInput ? bgColorInput.value : '',
          backgroundImage: formBgAssetState.backgroundImageAssetId ? '' : (bgImgInput ? bgImgInput.value : ''),
          backgroundImageAssetId: formBgAssetState.backgroundImageAssetId || '',
          backgroundImageName: formBgAssetState.backgroundImageName || '',
          bgOpacity: (bgOpInput && bgOpInput.value !== '') ? Number(bgOpInput.value) : 1,
          bgDisplayMode: formBgAssetState.bgDisplayMode || 'cover',
          fontSourceType: formFontState.fontSourceType || '',
          fontName: formFontState.fontName || '',
          fontAssetId: formFontState.fontAssetId || '',
          fontUrl: formFontState.fontUrl || '',
          fontFormat: formFontState.fontFormat || '',
          fontFamily: formFontState.fontFamily || '',
          fontSize: fontSizeSel ? fontSizeSel.value : '',
          userBubbleColor: userBubbleVal,
          bubbleBgUser: userBubbleVal,
          userTextColor: userTextColVal,
          bubbleColorUser: userTextColVal,
          aiBubbleColor: aiBubbleVal,
          bubbleBgAssistant: aiBubbleVal,
          aiTextColor: aiTextColVal,
          bubbleColorAssistant: aiTextColVal,
          bubbleRadius: bubbleRadiusInput ? bubbleRadiusInput.value : '14px',
          bubbleShape: formBubbleExtraState.bubbleShape || 'tail',
          bubblePadding: formBubbleExtraState.bubblePadding || '12px 15px',
          bubbleMaxWidth: formBubbleExtraState.bubbleMaxWidth || '86%',
          avatarShape: avatarShapeSel ? avatarShapeSel.value : 'circle',
          avatarSize: avatarSizeInput ? avatarSizeInput.value : '36px',
          showAvatars: showAvatarsChk ? showAvatarsChk.checked : false,
          userAvatarSourceType: formAvatarState.userAvatarSourceType || '',
          userAvatarAssetId: formAvatarState.userAvatarAssetId || '',
          userAvatarUrl: formAvatarState.userAvatarUrl || '',
          userAvatarName: formAvatarState.userAvatarName || '',
          aiAvatarSourceType: formAvatarState.aiAvatarSourceType || '',
          aiAvatarAssetId: formAvatarState.aiAvatarAssetId || '',
          aiAvatarUrl: formAvatarState.aiAvatarUrl || '',
          aiAvatarName: formAvatarState.aiAvatarName || '',
          messageSpacing: msgSpacingInput ? msgSpacingInput.value : '14px',
          layoutMode: 'standard',
          showStatusBar: showStatusChk ? showStatusChk.checked : true,
          showInfoCard: showInfoChk ? showInfoChk.checked : true,
          nineSliceEnabled: !!formNineSliceState.nineSliceEnabled,
          nineSliceActiveTab: formNineSliceState.nineSliceActiveTab || 'user',
          userBubbleAssetId: formNineSliceState.userBubbleAssetId || '',
          userBubbleAssetName: formNineSliceState.userBubbleAssetName || '',
          userBubbleAssetSize: formNineSliceState.userBubbleAssetSize || 0,
          userBubbleAssetWidth: formNineSliceState.userBubbleAssetWidth || 0,
          userBubbleAssetHeight: formNineSliceState.userBubbleAssetHeight || 0,
          userBubbleOriginalAssetId: formNineSliceState.userBubbleOriginalAssetId || formNineSliceState.userBubbleAssetId || '',
          userBubbleOriginalWidth: formNineSliceState.userBubbleOriginalWidth || formNineSliceState.userBubbleAssetWidth || 0,
          userBubbleOriginalHeight: formNineSliceState.userBubbleOriginalHeight || formNineSliceState.userBubbleAssetHeight || 0,
          userBubbleCropRect: formNineSliceState.userBubbleAssetId && formNineSliceState.userBubbleCropRect
            ? Object.assign({}, formNineSliceState.userBubbleCropRect)
            : null,
          userBubbleSlice: formNineSliceState.userBubbleAssetId && formNineSliceState.userBubbleSlice
            ? Object.assign({}, formNineSliceState.userBubbleSlice)
            : null,
          userBubblePadding: formNineSliceState.userBubblePadding
            ? Object.assign({}, formNineSliceState.userBubblePadding)
            : null,
          aiBubbleAssetId: formNineSliceState.aiBubbleAssetId || '',
          aiBubbleAssetName: formNineSliceState.aiBubbleAssetName || '',
          aiBubbleAssetSize: formNineSliceState.aiBubbleAssetSize || 0,
          aiBubbleAssetWidth: formNineSliceState.aiBubbleAssetWidth || 0,
          aiBubbleAssetHeight: formNineSliceState.aiBubbleAssetHeight || 0,
          aiBubbleOriginalAssetId: formNineSliceState.aiBubbleOriginalAssetId || formNineSliceState.aiBubbleAssetId || '',
          aiBubbleOriginalWidth: formNineSliceState.aiBubbleOriginalWidth || formNineSliceState.aiBubbleAssetWidth || 0,
          aiBubbleOriginalHeight: formNineSliceState.aiBubbleOriginalHeight || formNineSliceState.aiBubbleAssetHeight || 0,
          aiBubbleCropRect: formNineSliceState.aiBubbleAssetId && formNineSliceState.aiBubbleCropRect
            ? Object.assign({}, formNineSliceState.aiBubbleCropRect)
            : null,
          aiBubbleSlice: formNineSliceState.aiBubbleAssetId && formNineSliceState.aiBubbleSlice
            ? Object.assign({}, formNineSliceState.aiBubbleSlice)
            : null,
          aiBubblePadding: formNineSliceState.aiBubblePadding
            ? Object.assign({}, formNineSliceState.aiBubblePadding)
            : null,
          customCss: customCssArea ? customCssArea.value : ''
        });
      }

      function populateFormAppearanceConfig(cfg) {
        var norm = normalizeLocalDreamAppearanceConfig(cfg);
        currentThemeId = norm.themeId || 'custom';
        if (nameInput) nameInput.value = norm.themeName;
        if (bgColorInput) bgColorInput.value = norm.backgroundColor;
        formBgAssetState = {
          backgroundImageAssetId: norm.backgroundImageAssetId || '',
          backgroundImageName: norm.backgroundImageName || '',
          bgDisplayMode: norm.bgDisplayMode || 'cover'
        };
        if (bgImgInput) bgImgInput.value = norm.backgroundImageAssetId ? '' : norm.backgroundImage;
        if (bgOpInput) bgOpInput.value = norm.bgOpacity;
        if (bgPresetSelect) bgPresetSelect.value = '';
        syncBgInputPlaceholder();
        formFontState = {
          fontSourceType: norm.fontSourceType || '',
          fontName: norm.fontName || '',
          fontAssetId: norm.fontAssetId || '',
          fontUrl: norm.fontUrl || '',
          fontFormat: norm.fontFormat || '',
          fontFamily: norm.fontFamily || ''
        };
        if (fontUrlInput) fontUrlInput.value = norm.fontUrl || '';
        if (fontPresetSelect) fontPresetSelect.value = '';
        syncFontManagementUI();
        formAvatarState = {
          userAvatarSourceType: norm.userAvatarSourceType || '',
          userAvatarAssetId: norm.userAvatarAssetId || '',
          userAvatarUrl: norm.userAvatarUrl || '',
          userAvatarName: norm.userAvatarName || '',
          aiAvatarSourceType: norm.aiAvatarSourceType || '',
          aiAvatarAssetId: norm.aiAvatarAssetId || '',
          aiAvatarUrl: norm.aiAvatarUrl || '',
          aiAvatarName: norm.aiAvatarName || ''
        };
        if (showAvatarsChk) showAvatarsChk.checked = !!norm.showAvatars;
        if (userAvatarUrlInput) userAvatarUrlInput.value = norm.userAvatarSourceType === 'url' ? (norm.userAvatarUrl || '') : '';
        if (aiAvatarUrlInput) aiAvatarUrlInput.value = norm.aiAvatarSourceType === 'url' ? (norm.aiAvatarUrl || '') : '';
        if (avatarPresetSelect) avatarPresetSelect.value = '';
        syncAvatarManagementUI();
        formNineSliceState = {
          nineSliceEnabled: !!norm.nineSliceEnabled,
          nineSliceActiveTab: norm.nineSliceActiveTab || 'user',
          userBubbleAssetId: norm.userBubbleAssetId || '',
          userBubbleAssetName: norm.userBubbleAssetName || '',
          userBubbleAssetSize: norm.userBubbleAssetSize || 0,
          userBubbleAssetWidth: norm.userBubbleAssetWidth || 0,
          userBubbleAssetHeight: norm.userBubbleAssetHeight || 0,
          userBubbleOriginalAssetId: norm.userBubbleOriginalAssetId || norm.userBubbleAssetId || '',
          userBubbleOriginalWidth: norm.userBubbleOriginalWidth || norm.userBubbleAssetWidth || 0,
          userBubbleOriginalHeight: norm.userBubbleOriginalHeight || norm.userBubbleAssetHeight || 0,
          userBubbleCropRect: norm.userBubbleCropRect ? Object.assign({}, norm.userBubbleCropRect) : null,
          userBubbleSlice: norm.userBubbleSlice ? Object.assign({}, norm.userBubbleSlice) : null,
          userBubblePadding: norm.userBubblePadding ? Object.assign({}, norm.userBubblePadding) : null,
          aiBubbleAssetId: norm.aiBubbleAssetId || '',
          aiBubbleAssetName: norm.aiBubbleAssetName || '',
          aiBubbleAssetSize: norm.aiBubbleAssetSize || 0,
          aiBubbleAssetWidth: norm.aiBubbleAssetWidth || 0,
          aiBubbleAssetHeight: norm.aiBubbleAssetHeight || 0,
          aiBubbleOriginalAssetId: norm.aiBubbleOriginalAssetId || norm.aiBubbleAssetId || '',
          aiBubbleOriginalWidth: norm.aiBubbleOriginalWidth || norm.aiBubbleAssetWidth || 0,
          aiBubbleOriginalHeight: norm.aiBubbleOriginalHeight || norm.aiBubbleAssetHeight || 0,
          aiBubbleCropRect: norm.aiBubbleCropRect ? Object.assign({}, norm.aiBubbleCropRect) : null,
          aiBubbleSlice: norm.aiBubbleSlice ? Object.assign({}, norm.aiBubbleSlice) : null,
          aiBubblePadding: norm.aiBubblePadding ? Object.assign({}, norm.aiBubblePadding) : null
        };
        if (nineSlicePresetSelect) nineSlicePresetSelect.value = '';
        syncNineSliceManagementUI();
        if (fontSizeSel) {
          var targetFs = norm.fontSize || '';
          if (targetFs && !fontSizeSel.querySelector('option[value="' + targetFs.replace(/"/g, '\\"') + '"]')) {
            var dynOpt = document.createElement('option');
            dynOpt.value = targetFs;
            dynOpt.textContent = targetFs;
            fontSizeSel.appendChild(dynOpt);
          }
          fontSizeSel.value = targetFs;
        }
        if (bubbleBgUserInput) bubbleBgUserInput.value = norm.userBubbleColor || norm.bubbleBgUser || '';
        if (bubbleColUserInput) bubbleColUserInput.value = norm.userTextColor || norm.bubbleColorUser || '';
        if (bubbleBgAsstInput) bubbleBgAsstInput.value = norm.aiBubbleColor || norm.bubbleBgAssistant || '';
        if (bubbleColAsstInput) bubbleColAsstInput.value = norm.aiTextColor || norm.bubbleColorAssistant || '';
        if (bubbleRadiusInput) bubbleRadiusInput.value = norm.bubbleRadius;
        formBubbleExtraState = {
          bubbleShape: norm.bubbleShape || 'tail',
          bubblePadding: norm.bubblePadding || '12px 15px',
          bubbleMaxWidth: norm.bubbleMaxWidth || '86%'
        };
        if (bubblePresetSelect) bubblePresetSelect.value = '';
        if (avatarShapeSel) avatarShapeSel.value = norm.avatarShape;
        if (avatarSizeInput) avatarSizeInput.value = norm.avatarSize;
        if (msgSpacingInput) msgSpacingInput.value = norm.messageSpacing;
        if (showStatusChk) showStatusChk.checked = norm.showStatusBar;
        if (showInfoChk) showInfoChk.checked = norm.showInfoCard;
        if (customCssArea) customCssArea.value = norm.customCss;
        if (cssPresetSelect) cssPresetSelect.value = '';
        syncColorSwatchesAndPresetCards();
      }

      // ===== 普通消息气泡独立预设库（共享预设库，快照保存，独立复制到当前故事） =====
      function extractCurrentOrdinaryBubbleSnapshot() {
        var rawObj = {
          userBubbleColor: bubbleBgUserInput ? bubbleBgUserInput.value : '',
          userTextColor: bubbleColUserInput ? bubbleColUserInput.value : '',
          aiBubbleColor: bubbleBgAsstInput ? bubbleBgAsstInput.value : '',
          aiTextColor: bubbleColAsstInput ? bubbleColAsstInput.value : '',
          bubbleRadius: bubbleRadiusInput ? bubbleRadiusInput.value : '14px',
          bubbleShape: formBubbleExtraState.bubbleShape || 'tail',
          bubblePadding: formBubbleExtraState.bubblePadding || '12px 15px',
          bubbleMaxWidth: formBubbleExtraState.bubbleMaxWidth || '86%'
        };
        if (S() && typeof S().normalizeDreamBubblePresetConfig === 'function') {
          return S().normalizeDreamBubblePresetConfig(rawObj);
        }
        return {
          userBubbleColor: String(rawObj.userBubbleColor || '').trim(),
          userTextColor: String(rawObj.userTextColor || '').trim(),
          aiBubbleColor: String(rawObj.aiBubbleColor || '').trim(),
          aiTextColor: String(rawObj.aiTextColor || '').trim(),
          bubbleRadius: String(rawObj.bubbleRadius || '14px').trim() || '14px',
          bubbleShape: String(rawObj.bubbleShape || 'tail').trim() || 'tail',
          bubblePadding: String(rawObj.bubblePadding || '12px 15px').trim() || '12px 15px',
          bubbleMaxWidth: String(rawObj.bubbleMaxWidth || '86%').trim() || '86%'
        };
      }

      function renderBubblePresetSelectOptions(selectedId) {
        if (!bubblePresetSelect) return;
        bubblePresetSelect.innerHTML = '';
        var placeholderOpt = document.createElement('option');
        placeholderOpt.value = '';
        placeholderOpt.textContent = loadedBubblePresets.length > 0
          ? '-- 选择已保存的气泡预设（' + loadedBubblePresets.length + '）--'
          : '-- 暂无已保存的气泡预设 --';
        bubblePresetSelect.appendChild(placeholderOpt);
        loadedBubblePresets.forEach(function(preset) {
          if (!preset || !preset.id || !preset.name) return;
          var opt = document.createElement('option');
          opt.value = preset.id;
          opt.textContent = preset.name;
          bubblePresetSelect.appendChild(opt);
        });
        bubblePresetSelect.value = selectedId || '';
      }

      async function loadDreamBubblePresetLibrary(selectedId) {
        if (!bubblePresetSelect) return;
        try {
          var list = (S() && typeof S().listDreamBubblePresets === 'function')
            ? await S().listDreamBubblePresets()
            : [];
          if (!layer.isConnected) return;
          loadedBubblePresets = Array.isArray(list) ? list : [];
          renderBubblePresetSelectOptions(selectedId || '');
        } catch (err) {
          console.warn('[DreamBubblePreset] 加载气泡预设失败:', err);
          if (!layer.isConnected) return;
          loadedBubblePresets = [];
          renderBubblePresetSelectOptions('');
        }
      }

      function openSaveBubblePresetModal() {
        var snapshot = extractCurrentOrdinaryBubbleSnapshot();
        if (typeof activeBubblePresetModalCleanup === 'function') {
          try { activeBubblePresetModalCleanup(); } catch (_) {}
          activeBubblePresetModalCleanup = null;
        }

        var backdrop = document.createElement('div');
        backdrop.className = 'aiw-dream-bubble-preset-backdrop';
        backdrop.setAttribute('role', 'dialog');
        backdrop.setAttribute('aria-modal', 'true');
        backdrop.setAttribute('aria-label', '保存消息气泡预设');

        var userBgStyle = snapshot.userBubbleColor ? ('background-color:' + escapeHtml(snapshot.userBubbleColor) + ';') : 'background-color:#342f49;';
        var userColStyle = snapshot.userTextColor ? ('color:' + escapeHtml(snapshot.userTextColor) + ';') : 'color:#ffffff;';
        var aiBgStyle = snapshot.aiBubbleColor ? ('background-color:' + escapeHtml(snapshot.aiBubbleColor) + ';') : 'background-color:#2a253b;';
        var aiColStyle = snapshot.aiTextColor ? ('color:' + escapeHtml(snapshot.aiTextColor) + ';') : 'color:#e2d8f8;';
        var radiusStyle = 'border-radius:' + escapeHtml(snapshot.bubbleRadius || '14px') + ';';

        backdrop.innerHTML =
          '<div class="aiw-dream-bubble-preset-modal">' +
            '<div class="aiw-dream-bubble-preset-modal-head">' +
              '<div class="aiw-dream-bubble-preset-modal-title"><i class="fa-regular fa-bookmark"></i> 保存消息气泡预设</div>' +
              '<button type="button" class="aiw-circle-btn" data-bp-action="close" aria-label="关闭" style="width:30px;height:30px;"><i class="fa-solid fa-xmark"></i></button>' +
            '</div>' +
            '<div class="aiw-dream-bubble-preset-modal-body">' +
              '<div class="aiw-dream-bubble-preset-preview">' +
                '<div class="aiw-dream-bubble-preset-chip" style="' + aiBgStyle + aiColStyle + radiusStyle + '">AI 气泡效果</div>' +
                '<div class="aiw-dream-bubble-preset-chip" style="' + userBgStyle + userColStyle + radiusStyle + '">用户气泡效果</div>' +
              '</div>' +
              '<div class="aiw-dream-bubble-preset-meta">' +
                '<span>将保存当前普通消息气泡的颜色、圆角等样式快照</span>' +
                '<span>圆角：' + escapeHtml(snapshot.bubbleRadius || '14px') + '</span>' +
              '</div>' +
              '<div class="aiw-dream-app-field">' +
                '<label class="aiw-field-label" for="aiw-dream-bubble-preset-name-input">预设名称</label>' +
                '<input type="text" class="aiw-field-input" id="aiw-dream-bubble-preset-name-input" maxlength="40" placeholder="例如：焦糖暖光、夜色紫韵、奶油薄荷">' +
              '</div>' +
              '<div class="aiw-dream-bubble-preset-error" data-bp-error hidden></div>' +
            '</div>' +
            '<div class="aiw-dream-bubble-preset-modal-foot">' +
              '<button type="button" class="aiw-st-btn-secondary aiw-st-btn-sm" data-bp-action="cancel">取消</button>' +
              '<button type="button" class="aiw-st-btn-primary aiw-st-btn-sm" data-bp-action="confirm"><i class="fa-solid fa-check"></i> 确认保存</button>' +
            '</div>' +
          '</div>';

        layer.appendChild(backdrop);

        var nameField = backdrop.querySelector('#aiw-dream-bubble-preset-name-input');
        var errBox = backdrop.querySelector('[data-bp-error]');
        var confirmBtn = backdrop.querySelector('[data-bp-action="confirm"]');
        var isSaving = false;

        function showModalError(msg) {
          if (!errBox) return;
          if (!msg) {
            errBox.hidden = true;
            errBox.textContent = '';
            return;
          }
          errBox.hidden = false;
          errBox.textContent = msg;
        }

        function handleKeyDown(ev) {
          if (ev.key === 'Escape') {
            ev.preventDefault();
            closeModal();
          } else if (ev.key === 'Enter' && document.activeElement === nameField) {
            ev.preventDefault();
            handleConfirmSave();
          }
        }

        function closeModal() {
          document.removeEventListener('keydown', handleKeyDown);
          if (backdrop.parentNode) backdrop.remove();
          if (activeBubblePresetModalCleanup === closeModal) {
            activeBubblePresetModalCleanup = null;
          }
        }
        activeBubblePresetModalCleanup = closeModal;
        document.addEventListener('keydown', handleKeyDown);

        async function handleConfirmSave() {
          if (isSaving) return;
          var presetName = nameField ? String(nameField.value || '').trim() : '';
          if (!presetName) {
            showModalError('请输入预设名称');
            if (nameField) nameField.focus();
            return;
          }
          if (!S() || typeof S().saveDreamBubblePreset !== 'function') {
            showModalError('存储模块未就绪，无法保存气泡预设');
            return;
          }
          isSaving = true;
          showModalError('');
          if (confirmBtn) confirmBtn.disabled = true;
          try {
            var savedRecord = await S().saveDreamBubblePreset({
              name: presetName,
              config: Object.assign({}, snapshot)
            });
            closeModal();
            await loadDreamBubblePresetLibrary(savedRecord.id);
            notifyToast('已保存消息气泡预设「' + savedRecord.name + '」');
          } catch (savePresetErr) {
            showModalError(String((savePresetErr && savePresetErr.message) || '保存气泡预设失败，请重试'));
          } finally {
            isSaving = false;
            if (confirmBtn) confirmBtn.disabled = false;
          }
        }

        backdrop.addEventListener('click', function(ev) {
          if (ev.target === backdrop) {
            closeModal();
          }
        });
        backdrop.querySelectorAll('[data-bp-action]').forEach(function(btn) {
          btn.addEventListener('click', function() {
            var act = btn.getAttribute('data-bp-action');
            if (act === 'close' || act === 'cancel') {
              closeModal();
            } else if (act === 'confirm') {
              handleConfirmSave();
            }
          });
        });

        if (nameField) {
          setTimeout(function() {
            try { nameField.focus(); } catch (_) {}
          }, 0);
        }
      }

      if (bubblePresetSaveBtn) {
        bubblePresetSaveBtn.addEventListener('click', function() {
          openSaveBubblePresetModal();
        });
      }

      if (bubblePresetSelect) {
        bubblePresetSelect.addEventListener('change', async function() {
          var selectedId = String(bubblePresetSelect.value || '').trim();
          if (!selectedId) return;

          var presetRecord = null;
          if (S() && typeof S().getDreamBubblePreset === 'function') {
            try {
              presetRecord = await S().getDreamBubblePreset(selectedId);
            } catch (_) {}
          }
          if (!presetRecord) {
            var localHit = loadedBubblePresets.find(function(item) { return item && item.id === selectedId; });
            presetRecord = localHit ? JSON.parse(JSON.stringify(localHit)) : null;
          }
          if (!presetRecord || !presetRecord.config) {
            notifyToast('未找到对应的气泡预设数据');
            bubblePresetSelect.value = '';
            return;
          }

          var snap = (S() && typeof S().normalizeDreamBubblePresetConfig === 'function')
            ? S().normalizeDreamBubblePresetConfig(presetRecord.config)
            : Object.assign({}, presetRecord.config);

          // 1. 仅更新当前表单中的普通消息气泡字段，绝不改动背景、字体、头像、九图异形气泡与自定义 CSS
          if (bubbleBgUserInput) bubbleBgUserInput.value = snap.userBubbleColor || '';
          if (bubbleColUserInput) bubbleColUserInput.value = snap.userTextColor || '';
          if (bubbleBgAsstInput) bubbleBgAsstInput.value = snap.aiBubbleColor || '';
          if (bubbleColAsstInput) bubbleColAsstInput.value = snap.aiTextColor || '';
          if (bubbleRadiusInput) bubbleRadiusInput.value = snap.bubbleRadius || '14px';
          formBubbleExtraState = {
            bubbleShape: snap.bubbleShape || 'tail',
            bubblePadding: snap.bubblePadding || '12px 15px',
            bubbleMaxWidth: snap.bubbleMaxWidth || '86%'
          };

          syncColorSwatchesAndPresetCards();
          syncAppearancePreviewStyles(getFormAppearanceConfig());

          // 2. 将预设快照深拷贝合并到当前故事自己的 appearanceConfig 中（仅替换普通气泡字段），与预设库完全解耦
          var prevAppCfg = storySession.appearanceConfig;
          var nextStoryAppCfg;
          if (S() && typeof S().applyDreamBubblePresetToAppearanceConfig === 'function') {
            nextStoryAppCfg = S().applyDreamBubblePresetToAppearanceConfig(prevAppCfg, snap);
          } else {
            var clonedBase = normalizeLocalDreamAppearanceConfig(prevAppCfg);
            clonedBase.userBubbleColor = snap.userBubbleColor || '';
            clonedBase.bubbleBgUser = snap.userBubbleColor || '';
            clonedBase.userTextColor = snap.userTextColor || '';
            clonedBase.bubbleColorUser = snap.userTextColor || '';
            clonedBase.aiBubbleColor = snap.aiBubbleColor || '';
            clonedBase.bubbleBgAssistant = snap.aiBubbleColor || '';
            clonedBase.aiTextColor = snap.aiTextColor || '';
            clonedBase.bubbleColorAssistant = snap.aiTextColor || '';
            clonedBase.bubbleRadius = snap.bubbleRadius || '14px';
            clonedBase.bubbleShape = snap.bubbleShape || 'tail';
            clonedBase.bubblePadding = snap.bubblePadding || '12px 15px';
            clonedBase.bubbleMaxWidth = snap.bubbleMaxWidth || '86%';
            nextStoryAppCfg = normalizeLocalDreamAppearanceConfig(clonedBase);
          }

          storySession.appearanceConfig = nextStoryAppCfg;
          try {
            await persistDreamStorySession(storySession);
            var tipSuffix = formNineSliceState.nineSliceEnabled
              ? '（当前已启用九图气泡，关闭九图后可查看普通气泡背景）'
              : '';
            notifyToast('已应用气泡预设「' + presetRecord.name + '」到当前故事' + tipSuffix);
          } catch (applyErr) {
            storySession.appearanceConfig = prevAppCfg;
            notifyToast('应用气泡预设失败：' + ((applyErr && applyErr.message) || '未知错误'));
          }
        });
      }

      // ===== 织梦字体独立预设库（跨故事共享，快照保存，独立复制到当前故事） =====
      function extractCurrentFontPresetSnapshot() {
        var rawObj = {
          fontSourceType: formFontState.fontSourceType || '',
          fontName: formFontState.fontName || '',
          fontAssetId: formFontState.fontAssetId || '',
          fontUrl: formFontState.fontUrl || '',
          fontFormat: formFontState.fontFormat || '',
          fontFamily: formFontState.fontFamily || ''
        };
        if (S() && typeof S().normalizeDreamFontPresetConfig === 'function') {
          return S().normalizeDreamFontPresetConfig(rawObj);
        }
        return Object.assign({}, rawObj);
      }

      function renderFontPresetSelectOptions(selectedId) {
        if (!fontPresetSelect) return;
        fontPresetSelect.innerHTML = '';
        var placeholderOpt = document.createElement('option');
        placeholderOpt.value = '';
        placeholderOpt.textContent = loadedFontPresets.length > 0
          ? '-- 选择已保存的字体预设（' + loadedFontPresets.length + '）--'
          : '-- 暂无已保存的字体预设 --';
        fontPresetSelect.appendChild(placeholderOpt);
        loadedFontPresets.forEach(function(preset) {
          if (!preset || !preset.id || !preset.name) return;
          var opt = document.createElement('option');
          opt.value = preset.id;
          var srcTag = preset.config && preset.config.fontSourceType === 'upload'
            ? '（本地字体）'
            : (preset.config && preset.config.fontSourceType === 'url' ? '（远程 URL）' : '（默认字体）');
          opt.textContent = preset.name + ' ' + srcTag;
          fontPresetSelect.appendChild(opt);
        });
        fontPresetSelect.value = selectedId || '';
      }

      async function loadDreamFontPresetLibrary(selectedId) {
        if (!fontPresetSelect) return;
        try {
          var list = (S() && typeof S().listDreamFontPresets === 'function')
            ? await S().listDreamFontPresets()
            : [];
          if (!layer.isConnected) return;
          loadedFontPresets = Array.isArray(list) ? list : [];
          renderFontPresetSelectOptions(selectedId || '');
        } catch (err) {
          console.warn('[DreamFontPreset] 加载字体预设失败:', err);
          if (!layer.isConnected) return;
          loadedFontPresets = [];
          renderFontPresetSelectOptions('');
        }
      }

      function openSaveFontPresetModal() {
        var snapshot = extractCurrentFontPresetSnapshot();
        if (typeof activeFontPresetModalCleanup === 'function') {
          try { activeFontPresetModalCleanup(); } catch (_) {}
          activeFontPresetModalCleanup = null;
        }

        var backdrop = document.createElement('div');
        backdrop.className = 'aiw-dream-bubble-preset-backdrop';
        backdrop.setAttribute('role', 'dialog');
        backdrop.setAttribute('aria-modal', 'true');
        backdrop.setAttribute('aria-label', '保存字体预设');

        var sourceLabel = snapshot.fontSourceType === 'upload'
          ? '本地上传（IndexedDB 持久保存）'
          : (snapshot.fontSourceType === 'url' ? '远程 URL' : '默认系统字体');
        var displayFontName = snapshot.fontName || (snapshot.fontSourceType ? '自定义字体' : '默认系统字体');
        var sampleStyle = snapshot.fontFamily ? ('font-family:' + escapeHtml(snapshot.fontFamily) + ';') : '';
        var urlLineHtml = snapshot.fontSourceType === 'url' && snapshot.fontUrl
          ? ('<div class="aiw-dream-font-preset-summary-url">URL：' + escapeHtml(snapshot.fontUrl) + '</div>')
          : '';

        backdrop.innerHTML =
          '<div class="aiw-dream-bubble-preset-modal">' +
            '<div class="aiw-dream-bubble-preset-modal-head">' +
              '<div class="aiw-dream-bubble-preset-modal-title"><i class="fa-solid fa-font"></i> 保存字体预设</div>' +
              '<button type="button" class="aiw-circle-btn" data-fp-action="close" aria-label="关闭" style="width:30px;height:30px;"><i class="fa-solid fa-xmark"></i></button>' +
            '</div>' +
            '<div class="aiw-dream-bubble-preset-modal-body">' +
              '<div class="aiw-dream-font-preset-summary">' +
                '<div class="aiw-dream-font-preset-summary-top">' +
                  '<span class="aiw-dream-font-preset-summary-name">' + escapeHtml(displayFontName) + '</span>' +
                  '<span class="aiw-dream-font-source-badge">' + escapeHtml(sourceLabel) + '</span>' +
                '</div>' +
                '<div class="aiw-dream-font-preset-summary-sample" style="' + sampleStyle + '">清风拂过窗棂，字句在夜色中缓缓铺展。AaBbCc 123</div>' +
                urlLineHtml +
              '</div>' +
              '<div class="aiw-dream-bubble-preset-meta">' +
                '<span>仅保存正文字体配置，不影响字号、背景、头像、气泡与自定义 CSS</span>' +
              '</div>' +
              '<div class="aiw-dream-app-field">' +
                '<label class="aiw-field-label" for="aiw-dream-font-preset-name-input">字体预设名称</label>' +
                '<input type="text" class="aiw-field-input" id="aiw-dream-font-preset-name-input" maxlength="40" placeholder="例如：温润手写体、清雅宋体、现代无衬线">' +
              '</div>' +
              '<div class="aiw-dream-bubble-preset-error" data-fp-error hidden></div>' +
            '</div>' +
            '<div class="aiw-dream-bubble-preset-modal-foot">' +
              '<button type="button" class="aiw-st-btn-secondary aiw-st-btn-sm" data-fp-action="cancel">取消</button>' +
              '<button type="button" class="aiw-st-btn-primary aiw-st-btn-sm" data-fp-action="confirm"><i class="fa-solid fa-check"></i> 确认保存</button>' +
            '</div>' +
          '</div>';

        layer.appendChild(backdrop);

        var nameField = backdrop.querySelector('#aiw-dream-font-preset-name-input');
        var errBox = backdrop.querySelector('[data-fp-error]');
        var confirmBtn = backdrop.querySelector('[data-fp-action="confirm"]');
        var isSaving = false;

        function showModalError(msg) {
          if (!errBox) return;
          if (!msg) {
            errBox.hidden = true;
            errBox.textContent = '';
            return;
          }
          errBox.hidden = false;
          errBox.textContent = msg;
        }

        function handleKeyDown(ev) {
          if (ev.key === 'Escape') {
            ev.preventDefault();
            closeModal();
          } else if (ev.key === 'Enter' && document.activeElement === nameField) {
            ev.preventDefault();
            handleConfirmSave();
          }
        }

        function closeModal() {
          document.removeEventListener('keydown', handleKeyDown);
          if (backdrop.parentNode) backdrop.remove();
          if (activeFontPresetModalCleanup === closeModal) {
            activeFontPresetModalCleanup = null;
          }
        }
        activeFontPresetModalCleanup = closeModal;
        document.addEventListener('keydown', handleKeyDown);

        async function handleConfirmSave() {
          if (isSaving) return;
          var presetName = nameField ? String(nameField.value || '').trim() : '';
          if (!presetName) {
            showModalError('请输入字体预设名称');
            if (nameField) nameField.focus();
            return;
          }
          if (!S() || typeof S().saveDreamFontPreset !== 'function') {
            showModalError('存储模块未就绪，无法保存字体预设');
            return;
          }
          isSaving = true;
          showModalError('');
          if (confirmBtn) confirmBtn.disabled = true;
          try {
            var savedRecord = await S().saveDreamFontPreset({
              name: presetName,
              config: Object.assign({}, snapshot)
            });
            closeModal();
            await loadDreamFontPresetLibrary(savedRecord.id);
            setFontFeedbackMessage('success', '已保存字体预设「' + savedRecord.name + '」，可在任意织梦故事中选用。');
            notifyToast('已保存字体预设「' + savedRecord.name + '」');
          } catch (savePresetErr) {
            showModalError(String((savePresetErr && savePresetErr.message) || '保存字体预设失败，请重试'));
          } finally {
            isSaving = false;
            if (confirmBtn) confirmBtn.disabled = false;
          }
        }

        backdrop.addEventListener('click', function(ev) {
          if (ev.target === backdrop) {
            closeModal();
          }
        });
        backdrop.querySelectorAll('[data-fp-action]').forEach(function(btn) {
          btn.addEventListener('click', function() {
            var act = btn.getAttribute('data-fp-action');
            if (act === 'close' || act === 'cancel') {
              closeModal();
            } else if (act === 'confirm') {
              handleConfirmSave();
            }
          });
        });

        if (nameField) {
          setTimeout(function() {
            try { nameField.focus(); } catch (_) {}
          }, 0);
        }
      }

      if (fontPresetSaveBtn) {
        fontPresetSaveBtn.addEventListener('click', function() {
          openSaveFontPresetModal();
        });
      }

      if (fontPresetSelect) {
        fontPresetSelect.addEventListener('change', async function() {
          var selectedId = String(fontPresetSelect.value || '').trim();
          if (!selectedId) return;

          var presetRecord = null;
          if (S() && typeof S().getDreamFontPreset === 'function') {
            try {
              presetRecord = await S().getDreamFontPreset(selectedId);
            } catch (_) {}
          }
          if (!presetRecord) {
            var localHit = loadedFontPresets.find(function(item) { return item && item.id === selectedId; });
            presetRecord = localHit ? JSON.parse(JSON.stringify(localHit)) : null;
          }
          if (!presetRecord || !presetRecord.config) {
            notifyToast('未找到对应的字体预设数据');
            fontPresetSelect.value = '';
            return;
          }

          var snap = (S() && typeof S().normalizeDreamFontPresetConfig === 'function')
            ? S().normalizeDreamFontPresetConfig(presetRecord.config)
            : Object.assign({}, presetRecord.config);

          // 若为本地上传字体预设，优先验证并从 IndexedDB 预加载持久化的字体资源，确保立即可渲染
          if (snap.fontSourceType === 'upload' && snap.fontAssetId) {
            setFontFeedbackMessage('loading', '正在加载字体预设「' + presetRecord.name + '」的本地字体资源...');
            var loadedEntry = await ensureDreamFontAssetLoaded(snap.fontAssetId, layer, getFormAppearanceConfig());
            if (!layer.isConnected) return;
            if (!loadedEntry || !loadedEntry.dataUrl) {
              var missingMsg = '加载失败：字体预设「' + presetRecord.name + '」关联的本地字体资源已缺失，原有字体未受影响。';
              setFontFeedbackMessage('error', missingMsg);
              notifyToast(missingMsg);
              fontPresetSelect.value = '';
              return;
            }
            if (!snap.fontFamily && loadedEntry.familyName) {
              snap.fontFamily = '"' + loadedEntry.familyName + '", system-ui, sans-serif';
            }
            if (!snap.fontFormat && loadedEntry.format) {
              snap.fontFormat = loadedEntry.format;
            }
          } else if (snap.fontSourceType === 'url' && snap.fontUrl) {
            var resolvedUrlFam = getDreamUrlFontFamilyName(snap.fontUrl);
            if (!snap.fontFamily) {
              snap.fontFamily = '"' + resolvedUrlFam + '", system-ui, sans-serif';
            }
            try {
              await registerBrowserFontFace(resolvedUrlFam, snap.fontUrl, snap.fontFormat || 'truetype');
            } catch (_) {}
            if (!layer.isConnected) return;
          }

          // 1. 仅更新当前表单的正文字体字段，绝不改动字号、背景、头像、普通气泡、九图气泡与自定义 CSS
          formFontState = {
            fontSourceType: snap.fontSourceType || '',
            fontName: snap.fontSourceType ? (snap.fontName || '') : '',
            fontAssetId: snap.fontAssetId || '',
            fontUrl: snap.fontUrl || '',
            fontFormat: snap.fontFormat || '',
            fontFamily: snap.fontFamily || ''
          };
          if (fontUrlInput) {
            fontUrlInput.value = snap.fontSourceType === 'url' ? (snap.fontUrl || '') : '';
          }

          syncFontManagementUI();
          syncAppearancePreviewStyles(getFormAppearanceConfig());

          // 2. 将字体快照独立复制到当前故事自己的 appearanceConfig 中（仅替换正文字体字段），与预设库解耦
          var prevAppCfg = storySession.appearanceConfig;
          var nextStoryAppCfg;
          if (S() && typeof S().applyDreamFontPresetToAppearanceConfig === 'function') {
            nextStoryAppCfg = S().applyDreamFontPresetToAppearanceConfig(prevAppCfg, snap);
          } else {
            var clonedBase = normalizeLocalDreamAppearanceConfig(prevAppCfg);
            clonedBase.fontSourceType = formFontState.fontSourceType;
            clonedBase.fontName = formFontState.fontName;
            clonedBase.fontAssetId = formFontState.fontAssetId;
            clonedBase.fontUrl = formFontState.fontUrl;
            clonedBase.fontFormat = formFontState.fontFormat;
            clonedBase.fontFamily = formFontState.fontFamily;
            nextStoryAppCfg = normalizeLocalDreamAppearanceConfig(clonedBase);
          }

          storySession.appearanceConfig = nextStoryAppCfg;
          try {
            await persistDreamStorySession(storySession);
            committedFontAssetId = nextStoryAppCfg.fontAssetId || '';
            await cleanupDiscardedTempFontAssets(committedFontAssetId);
            setFontFeedbackMessage('success', '已应用字体预设「' + presetRecord.name + '」到当前故事。');
            notifyToast('已应用字体预设「' + presetRecord.name + '」');
          } catch (applyErr) {
            storySession.appearanceConfig = prevAppCfg;
            var errText = '应用字体预设失败：' + ((applyErr && applyErr.message) || '未知错误');
            setFontFeedbackMessage('error', errText);
            notifyToast(errText);
          }
        });
      }

      // ===== 聊天背景独立预设（跨故事共享，应用时仅更新背景字段并独立复制到当前故事） =====
      function extractCurrentBgPresetSnapshot() {
        var rawBgImgVal = bgImgInput ? String(bgImgInput.value || '').trim() : '';
        var rawBgColor = bgColorInput ? String(bgColorInput.value || '').trim() : '';
        var rawOpacity = (bgOpInput && bgOpInput.value !== '') ? Number(bgOpInput.value) : 1;
        var hasAsset = !!formBgAssetState.backgroundImageAssetId;
        var isLegacyDataUrl = !hasAsset && rawBgImgVal.indexOf('data:image/') === 0;
        var isInvalidTempUrl = !hasAsset && !isLegacyDataUrl && !!rawBgImgVal && !/^https?:\/\//i.test(rawBgImgVal);
        var rawObj = {
          backgroundColor: rawBgColor,
          backgroundImageSourceType: hasAsset ? 'upload' : ((/^https?:\/\//i.test(rawBgImgVal)) ? 'url' : ''),
          backgroundImageAssetId: hasAsset ? formBgAssetState.backgroundImageAssetId : '',
          backgroundImageName: hasAsset ? (formBgAssetState.backgroundImageName || '本地背景图片') : '',
          backgroundImageUrl: (!hasAsset && /^https?:\/\//i.test(rawBgImgVal)) ? rawBgImgVal : '',
          bgOpacity: Number.isFinite(rawOpacity) ? Math.max(0, Math.min(1, rawOpacity)) : 1,
          bgDisplayMode: formBgAssetState.bgDisplayMode || 'cover'
        };
        var normalized = (S() && typeof S().normalizeDreamBgPresetConfig === 'function')
          ? S().normalizeDreamBgPresetConfig(rawObj)
          : Object.assign({}, rawObj);
        return {
          snapshot: normalized,
          legacyDataUrl: isLegacyDataUrl ? rawBgImgVal : '',
          isInvalidTempUrl: isInvalidTempUrl,
          rawBgImgVal: rawBgImgVal
        };
      }

      function renderBgPresetSelectOptions(selectedId) {
        if (!bgPresetSelect) return;
        bgPresetSelect.innerHTML = '';
        var placeholderOpt = document.createElement('option');
        placeholderOpt.value = '';
        placeholderOpt.textContent = loadedBgPresets.length > 0
          ? '-- 选择已保存的背景预设（' + loadedBgPresets.length + '）--'
          : '-- 暂无已保存的背景预设 --';
        bgPresetSelect.appendChild(placeholderOpt);
        loadedBgPresets.forEach(function(preset) {
          if (!preset || !preset.id || !preset.name) return;
          var opt = document.createElement('option');
          opt.value = preset.id;
          var srcType = preset.config && preset.config.backgroundImageSourceType;
          var srcTag = srcType === 'upload'
            ? '（本地图片）'
            : (srcType === 'url' ? '（远程图片）' : '（纯色背景）');
          opt.textContent = preset.name + ' ' + srcTag;
          bgPresetSelect.appendChild(opt);
        });
        bgPresetSelect.value = selectedId || '';
      }

      async function loadDreamBgPresetLibrary(selectedId) {
        if (!bgPresetSelect) return;
        try {
          var list = (S() && typeof S().listDreamBgPresets === 'function')
            ? await S().listDreamBgPresets()
            : [];
          if (!layer.isConnected) return;
          loadedBgPresets = Array.isArray(list) ? list : [];
          renderBgPresetSelectOptions(selectedId || '');
        } catch (err) {
          console.warn('[DreamBgPreset] 加载背景预设失败:', err);
          if (!layer.isConnected) return;
          loadedBgPresets = [];
          renderBgPresetSelectOptions('');
        }
      }

      function openSaveBgPresetModal() {
        var extracted = extractCurrentBgPresetSnapshot();
        var snapshot = extracted.snapshot;
        var legacyDataUrl = extracted.legacyDataUrl;
        if (extracted.isInvalidTempUrl) {
          notifyToast('暂不支持将临时路径或非 http/https 链接保存为背景预设，请使用本地上传或有效的远程图片 URL');
          return;
        }
        if (typeof activeBgPresetModalCleanup === 'function') {
          try { activeBgPresetModalCleanup(); } catch (_) {}
          activeBgPresetModalCleanup = null;
        }

        var backdrop = document.createElement('div');
        backdrop.className = 'aiw-dream-bubble-preset-backdrop';
        backdrop.setAttribute('role', 'dialog');
        backdrop.setAttribute('aria-modal', 'true');
        backdrop.setAttribute('aria-label', '保存背景预设');

        var previewBgColor = snapshot.backgroundColor || '#1e1b29';
        var previewImgSrc = '';
        var sourceBadge = '纯色背景';
        if (snapshot.backgroundImageSourceType === 'upload' && snapshot.backgroundImageAssetId) {
          sourceBadge = '本地图片（持久保存）';
          var cachedBg = _dreamBgRuntimeCache[snapshot.backgroundImageAssetId];
          if (cachedBg && cachedBg.dataUrl) {
            previewImgSrc = cachedBg.dataUrl;
          }
        } else if (legacyDataUrl) {
          sourceBadge = '本地图片（将转存至持久资源库）';
          previewImgSrc = legacyDataUrl;
        } else if (snapshot.backgroundImageSourceType === 'url' && snapshot.backgroundImageUrl) {
          sourceBadge = '远程图片 URL';
          previewImgSrc = snapshot.backgroundImageUrl;
        }

        var opacityPct = Math.round((Number.isFinite(snapshot.bgOpacity) ? snapshot.bgOpacity : 1) * 100);
        var colorDesc = snapshot.backgroundColor ? snapshot.backgroundColor : '默认底色';
        var previewImgHtml = previewImgSrc
          ? '<img class="aiw-dream-bg-preset-preview-img" src="' + escapeHtml(previewImgSrc) + '" alt="背景预设预览" style="opacity:' + escapeHtml(String(snapshot.bgOpacity)) + ';">'
          : '';

        backdrop.innerHTML =
          '<div class="aiw-dream-bubble-preset-modal">' +
            '<div class="aiw-dream-bubble-preset-modal-head">' +
              '<div class="aiw-dream-bubble-preset-modal-title"><i class="fa-regular fa-image"></i> 保存背景预设</div>' +
              '<button type="button" class="aiw-circle-btn" data-bp-bg-action="close" aria-label="关闭" style="width:30px;height:30px;"><i class="fa-solid fa-xmark"></i></button>' +
            '</div>' +
            '<div class="aiw-dream-bubble-preset-modal-body">' +
              '<div class="aiw-dream-bg-preset-preview" style="background-color:' + escapeHtml(previewBgColor) + ';">' +
                previewImgHtml +
                '<div class="aiw-dream-bg-preset-preview-tag">' + escapeHtml(sourceBadge) + ' · 底色 ' + escapeHtml(colorDesc) + ' · 透明度 ' + opacityPct + '%</div>' +
              '</div>' +
              '<div class="aiw-dream-bubble-preset-meta">' +
                '<span>仅保存聊天背景色、背景图片与透明度，不影响字体、头像、气泡与自定义 CSS</span>' +
              '</div>' +
              '<div class="aiw-dream-app-field">' +
                '<label class="aiw-field-label" for="aiw-dream-bg-preset-name-input">背景预设名称</label>' +
                '<input type="text" class="aiw-field-input" id="aiw-dream-bg-preset-name-input" maxlength="40" placeholder="例如：雨夜酒馆、古风宣纸、霓虹都市">' +
              '</div>' +
              '<div class="aiw-dream-bubble-preset-error" data-bp-bg-error hidden></div>' +
            '</div>' +
            '<div class="aiw-dream-bubble-preset-modal-foot">' +
              '<button type="button" class="aiw-st-btn-secondary aiw-st-btn-sm" data-bp-bg-action="cancel">取消</button>' +
              '<button type="button" class="aiw-st-btn-primary aiw-st-btn-sm" data-bp-bg-action="confirm"><i class="fa-solid fa-check"></i> 确认保存</button>' +
            '</div>' +
          '</div>';

        layer.appendChild(backdrop);

        var nameField = backdrop.querySelector('#aiw-dream-bg-preset-name-input');
        var errBox = backdrop.querySelector('[data-bp-bg-error]');
        var confirmBtn = backdrop.querySelector('[data-bp-bg-action="confirm"]');
        var isSaving = false;

        // 若本地图片尚未进内存缓存，异步加载用于弹窗缩略图展示
        if (!previewImgSrc && snapshot.backgroundImageSourceType === 'upload' && snapshot.backgroundImageAssetId) {
          ensureDreamBgAssetLoaded(snapshot.backgroundImageAssetId, layer, getFormAppearanceConfig()).then(function(entry) {
            if (!backdrop.isConnected || !entry || !entry.dataUrl) return;
            var box = backdrop.querySelector('.aiw-dream-bg-preset-preview');
            if (!box || box.querySelector('.aiw-dream-bg-preset-preview-img')) return;
            var imgEl = document.createElement('img');
            imgEl.className = 'aiw-dream-bg-preset-preview-img';
            imgEl.alt = '背景预设预览';
            imgEl.src = entry.dataUrl;
            imgEl.style.opacity = String(snapshot.bgOpacity);
            box.insertBefore(imgEl, box.firstChild);
          });
        }

        function showModalError(msg) {
          if (!errBox) return;
          if (!msg) {
            errBox.hidden = true;
            errBox.textContent = '';
            return;
          }
          errBox.hidden = false;
          errBox.textContent = msg;
        }

        function handleKeyDown(ev) {
          if (ev.key === 'Escape') {
            ev.preventDefault();
            closeModal();
          } else if (ev.key === 'Enter' && document.activeElement === nameField) {
            ev.preventDefault();
            handleConfirmSave();
          }
        }

        function closeModal() {
          document.removeEventListener('keydown', handleKeyDown);
          if (backdrop.parentNode) backdrop.remove();
          if (activeBgPresetModalCleanup === closeModal) {
            activeBgPresetModalCleanup = null;
          }
        }
        activeBgPresetModalCleanup = closeModal;
        document.addEventListener('keydown', handleKeyDown);

        async function handleConfirmSave() {
          if (isSaving) return;
          var presetName = nameField ? String(nameField.value || '').trim() : '';
          if (!presetName) {
            showModalError('请输入背景预设名称');
            if (nameField) nameField.focus();
            return;
          }
          if (!S() || typeof S().saveDreamBgPreset !== 'function') {
            showModalError('存储模块未就绪，无法保存背景预设');
            return;
          }
          isSaving = true;
          showModalError('');
          if (confirmBtn) confirmBtn.disabled = true;
          try {
            var configToSave = Object.assign({}, snapshot);
            // 兼容旧版直接保存在 backgroundImage 中的本地 data:image/...：自动转存至 IndexedDB 资源库
            if (legacyDataUrl && typeof S().saveDreamBgAsset === 'function') {
              var savedLegacyAsset = await S().saveDreamBgAsset({
                storyId: storySession.id,
                fileName: presetName + '.png',
                mimeType: 'image/png',
                size: legacyDataUrl.length,
                dataUrl: legacyDataUrl
              });
              _dreamBgRuntimeCache[savedLegacyAsset.id] = {
                id: savedLegacyAsset.id,
                fileName: savedLegacyAsset.fileName,
                mimeType: savedLegacyAsset.mimeType,
                dataUrl: savedLegacyAsset.dataUrl
              };
              configToSave.backgroundImageSourceType = 'upload';
              configToSave.backgroundImageAssetId = savedLegacyAsset.id;
              configToSave.backgroundImageName = savedLegacyAsset.fileName;
              configToSave.backgroundImageUrl = '';
            }
            var savedRecord = await S().saveDreamBgPreset({
              name: presetName,
              config: configToSave
            });
            closeModal();
            await loadDreamBgPresetLibrary(savedRecord.id);
            notifyToast('已保存背景预设「' + savedRecord.name + '」');
          } catch (savePresetErr) {
            showModalError(String((savePresetErr && savePresetErr.message) || '保存背景预设失败，请重试'));
          } finally {
            isSaving = false;
            if (confirmBtn) confirmBtn.disabled = false;
          }
        }

        backdrop.addEventListener('click', function(ev) {
          if (ev.target === backdrop) {
            closeModal();
          }
        });
        backdrop.querySelectorAll('[data-bp-bg-action]').forEach(function(btn) {
          btn.addEventListener('click', function() {
            var act = btn.getAttribute('data-bp-bg-action');
            if (act === 'close' || act === 'cancel') {
              closeModal();
            } else if (act === 'confirm') {
              handleConfirmSave();
            }
          });
        });

        if (nameField) {
          setTimeout(function() {
            try { nameField.focus(); } catch (_) {}
          }, 0);
        }
      }

      if (bgPresetSaveBtn) {
        bgPresetSaveBtn.addEventListener('click', function() {
          openSaveBgPresetModal();
        });
      }

      if (bgPresetSelect) {
        bgPresetSelect.addEventListener('change', async function() {
          var selectedId = String(bgPresetSelect.value || '').trim();
          if (!selectedId) return;

          var presetRecord = null;
          if (S() && typeof S().getDreamBgPreset === 'function') {
            try {
              presetRecord = await S().getDreamBgPreset(selectedId);
            } catch (_) {}
          }
          if (!presetRecord) {
            var localHit = loadedBgPresets.find(function(item) { return item && item.id === selectedId; });
            presetRecord = localHit ? JSON.parse(JSON.stringify(localHit)) : null;
          }
          if (!presetRecord || !presetRecord.config) {
            notifyToast('未找到对应的背景预设数据');
            bgPresetSelect.value = '';
            return;
          }

          var snap = (S() && typeof S().normalizeDreamBgPresetConfig === 'function')
            ? S().normalizeDreamBgPresetConfig(presetRecord.config)
            : Object.assign({}, presetRecord.config);

          // 若为本地上传图片预设，先从 IndexedDB 加载并校验资源存在，缺失时不破坏原有背景
          if (snap.backgroundImageSourceType === 'upload' && snap.backgroundImageAssetId) {
            var loadedBgEntry = await ensureDreamBgAssetLoaded(snap.backgroundImageAssetId, layer, getFormAppearanceConfig());
            if (!layer.isConnected) return;
            if (!loadedBgEntry || !loadedBgEntry.dataUrl) {
              notifyToast('加载失败：背景预设「' + presetRecord.name + '」关联的本地图片资源已缺失，原有背景未受影响');
              bgPresetSelect.value = '';
              return;
            }
          }

          // 1. 仅更新当前表单的聊天背景字段，绝不改动字体、头像、普通气泡、九图气泡与自定义 CSS
          if (bgColorInput) bgColorInput.value = snap.backgroundColor || '';
          formBgAssetState = {
            backgroundImageAssetId: snap.backgroundImageSourceType === 'upload' ? (snap.backgroundImageAssetId || '') : '',
            backgroundImageName: snap.backgroundImageSourceType === 'upload' ? (snap.backgroundImageName || '本地背景图片') : '',
            bgDisplayMode: snap.bgDisplayMode || 'cover'
          };
          if (bgImgInput) {
            bgImgInput.value = snap.backgroundImageSourceType === 'url' ? (snap.backgroundImageUrl || '') : '';
          }
          if (bgOpInput) {
            bgOpInput.value = String(Number.isFinite(snap.bgOpacity) ? snap.bgOpacity : 1);
          }
          syncBgInputPlaceholder();
          syncColorSwatchesAndPresetCards();
          syncAppearancePreviewStyles(getFormAppearanceConfig());

          // 2. 将背景快照独立复制到当前故事自己的 appearanceConfig 中（仅替换背景字段），与预设库解耦
          var prevAppCfg = storySession.appearanceConfig;
          var nextStoryAppCfg;
          if (S() && typeof S().applyDreamBgPresetToAppearanceConfig === 'function') {
            nextStoryAppCfg = S().applyDreamBgPresetToAppearanceConfig(prevAppCfg, snap);
          } else {
            var clonedBase = normalizeLocalDreamAppearanceConfig(prevAppCfg);
            clonedBase.backgroundColor = snap.backgroundColor || '';
            clonedBase.backgroundImage = snap.backgroundImageSourceType === 'url' ? (snap.backgroundImageUrl || '') : '';
            clonedBase.backgroundImageAssetId = formBgAssetState.backgroundImageAssetId;
            clonedBase.backgroundImageName = formBgAssetState.backgroundImageName;
            clonedBase.bgOpacity = Number.isFinite(snap.bgOpacity) ? snap.bgOpacity : 1;
            clonedBase.bgDisplayMode = formBgAssetState.bgDisplayMode;
            nextStoryAppCfg = normalizeLocalDreamAppearanceConfig(clonedBase);
          }

          storySession.appearanceConfig = nextStoryAppCfg;
          try {
            await persistDreamStorySession(storySession);
            committedBgAssetId = nextStoryAppCfg.backgroundImageAssetId || '';
            await cleanupDiscardedTempBgAssets(committedBgAssetId);
            notifyToast('已应用背景预设「' + presetRecord.name + '」');
          } catch (applyErr) {
            storySession.appearanceConfig = prevAppCfg;
            notifyToast('应用背景预设失败：' + ((applyErr && applyErr.message) || '未知错误'));
          }
        });
      }

      // 进入界面美化设置页时，立即将当前故事已保存的 appearanceConfig 同步到上方聊天预览区域与色块，并加载共享预设库
      syncBgInputPlaceholder();
      syncFontManagementUI();
      syncAvatarManagementUI();
      syncNineSliceManagementUI();
      syncColorSwatchesAndPresetCards();
      syncAppearancePreviewStyles(storySession.appearanceConfig);
      loadDreamBgPresetLibrary('');
      loadDreamBubblePresetLibrary('');
      loadDreamFontPresetLibrary('');

      if (bgUploadBtn && bgFileInput) {
        bgUploadBtn.addEventListener('click', function() {
          bgFileInput.click();
        });
        bgFileInput.addEventListener('change', function() {
          var file = bgFileInput.files && bgFileInput.files[0];
          bgFileInput.value = '';
          if (!file) return;
          if (!file.type || !file.type.startsWith('image/')) {
            notifyToast('请选择有效的图片文件（PNG, JPG, WEBP, GIF）');
            return;
          }
          var reader = new FileReader();
          reader.onload = async function(e) {
            var dataUrl = e && e.target ? String(e.target.result || '') : '';
            if (!dataUrl || dataUrl.indexOf('data:image/') !== 0) {
              notifyToast('读取本地背景图片失败，请重试');
              return;
            }
            if (S() && typeof S().saveDreamBgAsset === 'function') {
              try {
                var savedBgAsset = await S().saveDreamBgAsset({
                  storyId: storySession.id,
                  fileName: file.name || '本地背景图片',
                  mimeType: file.type || 'image/png',
                  size: Number(file.size) || dataUrl.length,
                  dataUrl: dataUrl
                });
                if (!layer.isConnected) return;
                _dreamBgRuntimeCache[savedBgAsset.id] = {
                  id: savedBgAsset.id,
                  fileName: savedBgAsset.fileName,
                  mimeType: savedBgAsset.mimeType,
                  dataUrl: savedBgAsset.dataUrl
                };
                if (uncommittedBgAssetIds.indexOf(savedBgAsset.id) === -1) {
                  uncommittedBgAssetIds.push(savedBgAsset.id);
                }
                formBgAssetState.backgroundImageAssetId = savedBgAsset.id;
                formBgAssetState.backgroundImageName = savedBgAsset.fileName;
                if (bgImgInput) bgImgInput.value = '';
                if (bgPresetSelect) bgPresetSelect.value = '';
                syncBgInputPlaceholder();
                await cleanupDiscardedTempBgAssets(savedBgAsset.id);
                syncAppearancePreviewStyles(getFormAppearanceConfig());
                notifyToast('本地背景图片已上传并实时预览，点击保存后应用到当前故事');
                return;
              } catch (bgSaveErr) {
                notifyToast('本地背景图片保存失败：' + ((bgSaveErr && bgSaveErr.message) || '未知错误'));
                return;
              }
            }
            if (bgImgInput) {
              formBgAssetState.backgroundImageAssetId = '';
              formBgAssetState.backgroundImageName = '';
              bgImgInput.value = dataUrl;
              if (bgPresetSelect) bgPresetSelect.value = '';
              syncBgInputPlaceholder();
              syncAppearancePreviewStyles(getFormAppearanceConfig());
              notifyToast('本地背景图片已加载并实时预览');
            }
          };
          reader.onerror = function() {
            notifyToast('读取本地图片文件失败');
          };
          reader.readAsDataURL(file);
        });
      }

      if (bgRemoveBtn) {
        bgRemoveBtn.addEventListener('click', async function() {
          if (bgImgInput) bgImgInput.value = '';
          formBgAssetState.backgroundImageAssetId = '';
          formBgAssetState.backgroundImageName = '';
          if (bgPresetSelect) bgPresetSelect.value = '';
          syncBgInputPlaceholder();
          await cleanupDiscardedTempBgAssets('');
          var cfg = getFormAppearanceConfig();
          syncAppearancePreviewStyles(cfg);
          notifyToast('已移除背景图片，恢复纯背景色');
        });
      }

      // 绑定用户头像与 AI 头像的本地上传、URL 导入、更换与移除逻辑
      function bindRoleAvatarControls(role) {
        var isUser = role === 'user';
        var roleLabel = isUser ? '用户头像' : 'AI 头像';
        var uploadBtnEl = isUser ? userAvatarUploadBtn : aiAvatarUploadBtn;
        var fileInputEl = isUser ? userAvatarFileInput : aiAvatarFileInput;
        var clearBtnEl = isUser ? userAvatarClearBtn : aiAvatarClearBtn;
        var urlInputEl = isUser ? userAvatarUrlInput : aiAvatarUrlInput;
        var urlBtnEl = isUser ? userAvatarUrlBtn : aiAvatarUrlBtn;

        if (uploadBtnEl && fileInputEl) {
          uploadBtnEl.addEventListener('click', function() {
            fileInputEl.click();
          });

          fileInputEl.addEventListener('change', async function() {
            var file = fileInputEl.files && fileInputEl.files[0];
            fileInputEl.value = '';
            if (!file) return;

            var rawName = String(file.name || '').trim() || (roleLabel + '.png');
            var mime = String(file.type || '').toLowerCase();
            if (mime && mime.indexOf('image/') !== 0 && !/\.(png|jpe?g|gif|webp|svg|bmp|avif)$/i.test(rawName)) {
              var typeErr = '请选择有效的图片文件（支持 PNG、JPG、WEBP、GIF、SVG 等）。';
              setAvatarFeedbackMessage(role, 'error', typeErr);
              notifyToast(typeErr);
              return;
            }

            setAvatarFeedbackMessage(role, 'loading', '正在读取并验证本地' + roleLabel + '图片...');
            try {
              var dataUrl = await readFileAsDataUrl(file);
              await verifyDreamAvatarImageLoad(dataUrl);

              var savedAsset;
              if (S() && typeof S().saveDreamAvatarAsset === 'function') {
                savedAsset = await S().saveDreamAvatarAsset({
                  storyId: storySession.id,
                  role: isUser ? 'user' : 'assistant',
                  fileName: rawName,
                  mimeType: mime || 'image/png',
                  size: file.size || dataUrl.length,
                  dataUrl: dataUrl
                });
              } else {
                var fallbackId = 'dream_avatar_' + role + '_' + Date.now();
                savedAsset = {
                  id: fallbackId,
                  storyId: storySession.id,
                  role: isUser ? 'user' : 'assistant',
                  fileName: rawName,
                  mimeType: mime || 'image/png',
                  size: file.size || dataUrl.length,
                  dataUrl: dataUrl
                };
              }

              _dreamAvatarRuntimeCache[savedAsset.id] = {
                id: savedAsset.id,
                role: isUser ? 'user' : 'assistant',
                fileName: rawName,
                mimeType: mime || 'image/png',
                dataUrl: dataUrl
              };
              uncommittedAvatarAssetIds.push(savedAsset.id);

              if (isUser) {
                formAvatarState.userAvatarSourceType = 'upload';
                formAvatarState.userAvatarAssetId = savedAsset.id;
                formAvatarState.userAvatarUrl = '';
                formAvatarState.userAvatarName = rawName;
              } else {
                formAvatarState.aiAvatarSourceType = 'upload';
                formAvatarState.aiAvatarAssetId = savedAsset.id;
                formAvatarState.aiAvatarUrl = '';
                formAvatarState.aiAvatarName = rawName;
              }

              await cleanupDiscardedTempAvatarAssets([
                formAvatarState.userAvatarAssetId,
                formAvatarState.aiAvatarAssetId
              ]);

              if (avatarPresetSelect) avatarPresetSelect.value = '';
              syncAvatarManagementUI();
              syncAppearancePreviewStyles(getFormAppearanceConfig());
              var tipSuffix = (showAvatarsChk && !showAvatarsChk.checked)
                ? '（当前「显示聊天头像」开关为关闭状态，开启后即可在预览中看到头像）'
                : '，已在上方预览生效，点击底部保存后应用到故事。';
              setAvatarFeedbackMessage(role, 'success', '已上传' + roleLabel + '「' + rawName + '」' + tipSuffix);
              notifyToast('已上传' + roleLabel + '「' + rawName + '」');
            } catch (uploadErr) {
              var errMsg = String((uploadErr && uploadErr.message) || (roleLabel + '图片读取失败'));
              setAvatarFeedbackMessage(role, 'error', errMsg);
              notifyToast(errMsg);
            }
          });
        }

        if (urlBtnEl && urlInputEl) {
          urlBtnEl.addEventListener('click', async function() {
            var rawUrl = String(urlInputEl.value || '').trim();
            if (!rawUrl) {
              var emptyErr = '请先输入' + roleLabel + '的图片 URL 地址。';
              setAvatarFeedbackMessage(role, 'error', emptyErr);
              notifyToast(emptyErr);
              return;
            }

            var urlObj;
            try {
              urlObj = new URL(rawUrl);
            } catch (_) {
              var syntaxErr = 'URL 格式无效，请输入完整的 http:// 或 https:// 图片链接。';
              setAvatarFeedbackMessage(role, 'error', syntaxErr);
              notifyToast(syntaxErr);
              return;
            }

            if (urlObj.protocol !== 'http:' && urlObj.protocol !== 'https:') {
              var protoErr = '仅支持 http:// 或 https:// 协议的远程图片 URL。';
              setAvatarFeedbackMessage(role, 'error', protoErr);
              notifyToast(protoErr);
              return;
            }

            urlBtnEl.disabled = true;
            setAvatarFeedbackMessage(role, 'loading', '正在验证远程' + roleLabel + '图片链接...');
            try {
              await verifyDreamAvatarImageLoad(rawUrl);
              var pathname = urlObj.pathname || '';
              var rawFileName = decodeURIComponent((pathname.split('/').pop() || '').trim());
              var displayAvatarName = rawFileName || (urlObj.hostname + ' 远程图片');

              if (isUser) {
                formAvatarState.userAvatarSourceType = 'url';
                formAvatarState.userAvatarAssetId = '';
                formAvatarState.userAvatarUrl = rawUrl;
                formAvatarState.userAvatarName = displayAvatarName;
              } else {
                formAvatarState.aiAvatarSourceType = 'url';
                formAvatarState.aiAvatarAssetId = '';
                formAvatarState.aiAvatarUrl = rawUrl;
                formAvatarState.aiAvatarName = displayAvatarName;
              }

              await cleanupDiscardedTempAvatarAssets([
                formAvatarState.userAvatarAssetId,
                formAvatarState.aiAvatarAssetId
              ]);

              if (avatarPresetSelect) avatarPresetSelect.value = '';
              syncAvatarManagementUI();
              syncAppearancePreviewStyles(getFormAppearanceConfig());
              var urlTipSuffix = (showAvatarsChk && !showAvatarsChk.checked)
                ? '（当前「显示聊天头像」开关为关闭状态，开启后即可在预览中看到头像）'
                : '，已在上方预览生效，点击底部保存后应用到故事。';
              setAvatarFeedbackMessage(role, 'success', '已通过 URL 导入' + roleLabel + '「' + displayAvatarName + '」' + urlTipSuffix);
              notifyToast('已导入' + roleLabel);
            } catch (urlErr) {
              var urlErrMsg = String((urlErr && urlErr.message) || ('远程' + roleLabel + '加载失败'));
              setAvatarFeedbackMessage(role, 'error', urlErrMsg);
              notifyToast(urlErrMsg);
            } finally {
              urlBtnEl.disabled = false;
            }
          });
        }

        if (clearBtnEl) {
          clearBtnEl.addEventListener('click', async function() {
            var hadAvatar = isUser
              ? !!(formAvatarState.userAvatarSourceType || formAvatarState.userAvatarAssetId || formAvatarState.userAvatarUrl)
              : !!(formAvatarState.aiAvatarSourceType || formAvatarState.aiAvatarAssetId || formAvatarState.aiAvatarUrl);

            if (isUser) {
              formAvatarState.userAvatarSourceType = '';
              formAvatarState.userAvatarAssetId = '';
              formAvatarState.userAvatarUrl = '';
              formAvatarState.userAvatarName = '';
            } else {
              formAvatarState.aiAvatarSourceType = '';
              formAvatarState.aiAvatarAssetId = '';
              formAvatarState.aiAvatarUrl = '';
              formAvatarState.aiAvatarName = '';
            }
            if (urlInputEl) urlInputEl.value = '';

            await cleanupDiscardedTempAvatarAssets([
              formAvatarState.userAvatarAssetId,
              formAvatarState.aiAvatarAssetId
            ]);

            if (avatarPresetSelect) avatarPresetSelect.value = '';
            syncAvatarManagementUI();
            syncAppearancePreviewStyles(getFormAppearanceConfig());
            if (hadAvatar) {
              setAvatarFeedbackMessage(role, 'success', '已移除' + roleLabel + '图片，已恢复默认占位头像，点击底部保存后生效。');
              notifyToast('已移除' + roleLabel + '图片');
            } else {
              setAvatarFeedbackMessage(role, '', '');
              notifyToast('当前' + roleLabel + '已是默认占位头像');
            }
          });
        }
      }

      bindRoleAvatarControls('user');
      bindRoleAvatarControls('ai');

      // ===== 聊天头像独立预设（跨故事共享，应用时仅更新头像字段并独立复制到当前故事） =====
      function extractCurrentAvatarPresetSnapshot() {
        var rawObj = {
          showAvatars: showAvatarsChk ? !!showAvatarsChk.checked : false,
          avatarShape: avatarShapeSel ? avatarShapeSel.value : 'circle',
          avatarSize: avatarSizeInput ? avatarSizeInput.value : '36px',
          userAvatarSourceType: formAvatarState.userAvatarSourceType || '',
          userAvatarAssetId: formAvatarState.userAvatarAssetId || '',
          userAvatarUrl: formAvatarState.userAvatarUrl || '',
          userAvatarName: formAvatarState.userAvatarName || '',
          aiAvatarSourceType: formAvatarState.aiAvatarSourceType || '',
          aiAvatarAssetId: formAvatarState.aiAvatarAssetId || '',
          aiAvatarUrl: formAvatarState.aiAvatarUrl || '',
          aiAvatarName: formAvatarState.aiAvatarName || ''
        };
        if (S() && typeof S().normalizeDreamAvatarPresetConfig === 'function') {
          return S().normalizeDreamAvatarPresetConfig(rawObj);
        }
        return Object.assign({}, rawObj);
      }

      function renderAvatarPresetSelectOptions(selectedId) {
        if (!avatarPresetSelect) return;
        avatarPresetSelect.innerHTML = '';
        var placeholderOpt = document.createElement('option');
        placeholderOpt.value = '';
        placeholderOpt.textContent = loadedAvatarPresets.length > 0
          ? '-- 选择已保存的头像预设（' + loadedAvatarPresets.length + '）--'
          : '-- 暂无已保存的头像预设 --';
        avatarPresetSelect.appendChild(placeholderOpt);
        loadedAvatarPresets.forEach(function(preset) {
          if (!preset || !preset.id || !preset.name) return;
          var opt = document.createElement('option');
          opt.value = preset.id;
          var visTag = preset.config && preset.config.showAvatars ? '（显示头像）' : '（隐藏头像）';
          opt.textContent = preset.name + ' ' + visTag;
          avatarPresetSelect.appendChild(opt);
        });
        avatarPresetSelect.value = selectedId || '';
      }

      async function loadDreamAvatarPresetLibrary(selectedId) {
        if (!avatarPresetSelect) return;
        try {
          var list = (S() && typeof S().listDreamAvatarPresets === 'function')
            ? await S().listDreamAvatarPresets()
            : [];
          if (!layer.isConnected) return;
          loadedAvatarPresets = Array.isArray(list) ? list : [];
          renderAvatarPresetSelectOptions(selectedId || '');
        } catch (err) {
          console.warn('[DreamAvatarPreset] 加载头像预设失败:', err);
          if (!layer.isConnected) return;
          loadedAvatarPresets = [];
          renderAvatarPresetSelectOptions('');
        }
      }

      function openSaveAvatarPresetModal() {
        var snapshot = extractCurrentAvatarPresetSnapshot();
        if (typeof activeAvatarPresetModalCleanup === 'function') {
          try { activeAvatarPresetModalCleanup(); } catch (_) {}
          activeAvatarPresetModalCleanup = null;
        }

        var backdrop = document.createElement('div');
        backdrop.className = 'aiw-dream-bubble-preset-backdrop';
        backdrop.setAttribute('role', 'dialog');
        backdrop.setAttribute('aria-modal', 'true');
        backdrop.setAttribute('aria-label', '保存头像预设');

        var shapeClass = snapshot.avatarShape === 'rounded'
          ? 'shape-rounded'
          : (snapshot.avatarShape === 'square' ? 'shape-square' : 'shape-circle');
        var shapeLabel = snapshot.avatarShape === 'rounded'
          ? '圆角矩形'
          : (snapshot.avatarShape === 'square' ? '方形' : '圆形');
        var visLabel = snapshot.showAvatars ? '显示聊天头像' : '隐藏聊天头像';

        function resolveThumbInfo(sourceType, assetId, url, name, isUser) {
          var iconCls = isUser ? 'fa-solid fa-user' : 'fa-solid fa-wand-magic-sparkles';
          var imgSrc = '';
          var desc = '默认占位头像';
          if (sourceType === 'upload' && assetId) {
            desc = '本地上传 · ' + (name || (isUser ? '用户头像' : 'AI 头像'));
            var cached = _dreamAvatarRuntimeCache[assetId];
            if (cached && cached.dataUrl) imgSrc = cached.dataUrl;
          } else if (sourceType === 'url' && url) {
            desc = 'URL 导入 · ' + (name || '远程图片');
            imgSrc = url;
          }
          return { iconCls: iconCls, imgSrc: imgSrc, desc: desc };
        }

        var userThumbInfo = resolveThumbInfo(
          snapshot.userAvatarSourceType,
          snapshot.userAvatarAssetId,
          snapshot.userAvatarUrl,
          snapshot.userAvatarName,
          true
        );
        var aiThumbInfo = resolveThumbInfo(
          snapshot.aiAvatarSourceType,
          snapshot.aiAvatarAssetId,
          snapshot.aiAvatarUrl,
          snapshot.aiAvatarName,
          false
        );

        var userThumbInner = userThumbInfo.imgSrc
          ? '<img src="' + escapeHtml(userThumbInfo.imgSrc) + '" alt="用户头像预览">'
          : '<i class="' + userThumbInfo.iconCls + '"></i>';
        var aiThumbInner = aiThumbInfo.imgSrc
          ? '<img src="' + escapeHtml(aiThumbInfo.imgSrc) + '" alt="AI 头像预览">'
          : '<i class="' + aiThumbInfo.iconCls + '"></i>';

        backdrop.innerHTML =
          '<div class="aiw-dream-bubble-preset-modal">' +
            '<div class="aiw-dream-bubble-preset-modal-head">' +
              '<div class="aiw-dream-bubble-preset-modal-title"><i class="fa-regular fa-circle-user"></i> 保存头像预设</div>' +
              '<button type="button" class="aiw-circle-btn" data-ap-action="close" aria-label="关闭" style="width:30px;height:30px;"><i class="fa-solid fa-xmark"></i></button>' +
            '</div>' +
            '<div class="aiw-dream-bubble-preset-modal-body">' +
              '<div class="aiw-dream-avatar-preset-summary">' +
                '<div class="aiw-dream-avatar-preset-pair">' +
                  '<div class="aiw-dream-avatar-preset-item">' +
                    '<div class="aiw-dream-avatar-preset-thumb ' + shapeClass + '" data-ap-thumb="user">' + userThumbInner + '</div>' +
                    '<div class="aiw-dream-avatar-preset-info">' +
                      '<div class="aiw-dream-avatar-preset-role">用户头像（右侧）</div>' +
                      '<div class="aiw-dream-avatar-preset-sub">' + escapeHtml(userThumbInfo.desc) + '</div>' +
                    '</div>' +
                  '</div>' +
                  '<div class="aiw-dream-avatar-preset-item">' +
                    '<div class="aiw-dream-avatar-preset-thumb ' + shapeClass + '" data-ap-thumb="ai">' + aiThumbInner + '</div>' +
                    '<div class="aiw-dream-avatar-preset-info">' +
                      '<div class="aiw-dream-avatar-preset-role">AI 头像（左侧）</div>' +
                      '<div class="aiw-dream-avatar-preset-sub">' + escapeHtml(aiThumbInfo.desc) + '</div>' +
                    '</div>' +
                  '</div>' +
                '</div>' +
                '<div class="aiw-dream-avatar-preset-tags">' +
                  '<span class="aiw-dream-avatar-preset-tag">' + escapeHtml(visLabel) + '</span>' +
                  '<span class="aiw-dream-avatar-preset-tag">形状：' + escapeHtml(shapeLabel) + '</span>' +
                  '<span class="aiw-dream-avatar-preset-tag">尺寸：' + escapeHtml(snapshot.avatarSize) + '</span>' +
                '</div>' +
              '</div>' +
              '<div class="aiw-dream-bubble-preset-meta">' +
                '<span>仅保存头像显示开关、形状尺寸与用户/AI 头像资源，不影响背景、字体、气泡与自定义 CSS</span>' +
              '</div>' +
              '<div class="aiw-dream-app-field">' +
                '<label class="aiw-field-label" for="aiw-dream-avatar-preset-name-input">头像预设名称</label>' +
                '<input type="text" class="aiw-field-input" id="aiw-dream-avatar-preset-name-input" maxlength="40" placeholder="例如：古风双人立绘、极简圆头像、仅显示 AI 头像">' +
              '</div>' +
              '<div class="aiw-dream-bubble-preset-error" data-ap-error hidden></div>' +
            '</div>' +
            '<div class="aiw-dream-bubble-preset-modal-foot">' +
              '<button type="button" class="aiw-st-btn-secondary aiw-st-btn-sm" data-ap-action="cancel">取消</button>' +
              '<button type="button" class="aiw-st-btn-primary aiw-st-btn-sm" data-ap-action="confirm"><i class="fa-solid fa-check"></i> 确认保存</button>' +
            '</div>' +
          '</div>';

        layer.appendChild(backdrop);

        var nameField = backdrop.querySelector('#aiw-dream-avatar-preset-name-input');
        var errBox = backdrop.querySelector('[data-ap-error]');
        var confirmBtn = backdrop.querySelector('[data-ap-action="confirm"]');
        var isSaving = false;

        // 若本地头像未进内存缓存，异步加载以补全弹窗缩略图预览
        function hydrateModalThumb(roleKey, sourceType, assetId) {
          if (sourceType !== 'upload' || !assetId) return;
          if (_dreamAvatarRuntimeCache[assetId] && _dreamAvatarRuntimeCache[assetId].dataUrl) return;
          ensureDreamAvatarAssetLoaded(assetId, layer, getFormAppearanceConfig()).then(function(entry) {
            if (!backdrop.isConnected || !entry || !entry.dataUrl) return;
            var box = backdrop.querySelector('[data-ap-thumb="' + roleKey + '"]');
            if (!box) return;
            box.innerHTML = '';
            var img = document.createElement('img');
            img.alt = roleKey === 'user' ? '用户头像预览' : 'AI 头像预览';
            img.src = entry.dataUrl;
            box.appendChild(img);
          });
        }
        hydrateModalThumb('user', snapshot.userAvatarSourceType, snapshot.userAvatarAssetId);
        hydrateModalThumb('ai', snapshot.aiAvatarSourceType, snapshot.aiAvatarAssetId);

        function showModalError(msg) {
          if (!errBox) return;
          if (!msg) {
            errBox.hidden = true;
            errBox.textContent = '';
            return;
          }
          errBox.hidden = false;
          errBox.textContent = msg;
        }

        function handleKeyDown(ev) {
          if (ev.key === 'Escape') {
            ev.preventDefault();
            closeModal();
          } else if (ev.key === 'Enter' && document.activeElement === nameField) {
            ev.preventDefault();
            handleConfirmSave();
          }
        }

        function closeModal() {
          document.removeEventListener('keydown', handleKeyDown);
          if (backdrop.parentNode) backdrop.remove();
          if (activeAvatarPresetModalCleanup === closeModal) {
            activeAvatarPresetModalCleanup = null;
          }
        }
        activeAvatarPresetModalCleanup = closeModal;
        document.addEventListener('keydown', handleKeyDown);

        async function handleConfirmSave() {
          if (isSaving) return;
          var presetName = nameField ? String(nameField.value || '').trim() : '';
          if (!presetName) {
            showModalError('请输入头像预设名称');
            if (nameField) nameField.focus();
            return;
          }
          if (!S() || typeof S().saveDreamAvatarPreset !== 'function') {
            showModalError('存储模块未就绪，无法保存头像预设');
            return;
          }
          isSaving = true;
          showModalError('');
          if (confirmBtn) confirmBtn.disabled = true;
          try {
            var savedRecord = await S().saveDreamAvatarPreset({
              name: presetName,
              config: Object.assign({}, snapshot)
            });
            closeModal();
            await loadDreamAvatarPresetLibrary(savedRecord.id);
            notifyToast('已保存头像预设「' + savedRecord.name + '」');
          } catch (savePresetErr) {
            showModalError(String((savePresetErr && savePresetErr.message) || '保存头像预设失败，请重试'));
          } finally {
            isSaving = false;
            if (confirmBtn) confirmBtn.disabled = false;
          }
        }

        backdrop.addEventListener('click', function(ev) {
          if (ev.target === backdrop) {
            closeModal();
          }
        });
        backdrop.querySelectorAll('[data-ap-action]').forEach(function(btn) {
          btn.addEventListener('click', function() {
            var act = btn.getAttribute('data-ap-action');
            if (act === 'close' || act === 'cancel') {
              closeModal();
            } else if (act === 'confirm') {
              handleConfirmSave();
            }
          });
        });

        if (nameField) {
          setTimeout(function() {
            try { nameField.focus(); } catch (_) {}
          }, 0);
        }
      }

      if (avatarPresetSaveBtn) {
        avatarPresetSaveBtn.addEventListener('click', function() {
          openSaveAvatarPresetModal();
        });
      }

      if (avatarPresetSelect) {
        avatarPresetSelect.addEventListener('change', async function() {
          var selectedId = String(avatarPresetSelect.value || '').trim();
          if (!selectedId) return;

          var presetRecord = null;
          if (S() && typeof S().getDreamAvatarPreset === 'function') {
            try {
              presetRecord = await S().getDreamAvatarPreset(selectedId);
            } catch (_) {}
          }
          if (!presetRecord) {
            var localHit = loadedAvatarPresets.find(function(item) { return item && item.id === selectedId; });
            presetRecord = localHit ? JSON.parse(JSON.stringify(localHit)) : null;
          }
          if (!presetRecord || !presetRecord.config) {
            notifyToast('未找到对应的头像预设数据');
            avatarPresetSelect.value = '';
            return;
          }

          var snap = (S() && typeof S().normalizeDreamAvatarPresetConfig === 'function')
            ? S().normalizeDreamAvatarPresetConfig(presetRecord.config)
            : Object.assign({}, presetRecord.config);

          // 若用户头像或 AI 头像使用本地上传资源，先从 IndexedDB 加载并校验存在，缺失时不破坏原有头像
          if (snap.userAvatarSourceType === 'upload' && snap.userAvatarAssetId) {
            var loadedUserEntry = await ensureDreamAvatarAssetLoaded(snap.userAvatarAssetId, layer, getFormAppearanceConfig());
            if (!layer.isConnected) return;
            if (!loadedUserEntry || !loadedUserEntry.dataUrl) {
              notifyToast('加载失败：头像预设「' + presetRecord.name + '」关联的用户本地头像资源已缺失，原有头像未受影响');
              avatarPresetSelect.value = '';
              return;
            }
          }
          if (snap.aiAvatarSourceType === 'upload' && snap.aiAvatarAssetId) {
            var loadedAiEntry = await ensureDreamAvatarAssetLoaded(snap.aiAvatarAssetId, layer, getFormAppearanceConfig());
            if (!layer.isConnected) return;
            if (!loadedAiEntry || !loadedAiEntry.dataUrl) {
              notifyToast('加载失败：头像预设「' + presetRecord.name + '」关联的 AI 本地头像资源已缺失，原有头像未受影响');
              avatarPresetSelect.value = '';
              return;
            }
          }

          // 1. 仅更新当前表单中的头像配置，绝不改动背景、字体、普通气泡、气泡圆角、信息栏、九图气泡与自定义 CSS
          if (showAvatarsChk) showAvatarsChk.checked = !!snap.showAvatars;
          if (avatarShapeSel) avatarShapeSel.value = snap.avatarShape || 'circle';
          if (avatarSizeInput) avatarSizeInput.value = snap.avatarSize || '36px';
          formAvatarState = {
            userAvatarSourceType: snap.userAvatarSourceType || '',
            userAvatarAssetId: snap.userAvatarAssetId || '',
            userAvatarUrl: snap.userAvatarUrl || '',
            userAvatarName: snap.userAvatarName || '',
            aiAvatarSourceType: snap.aiAvatarSourceType || '',
            aiAvatarAssetId: snap.aiAvatarAssetId || '',
            aiAvatarUrl: snap.aiAvatarUrl || '',
            aiAvatarName: snap.aiAvatarName || ''
          };
          if (userAvatarUrlInput) {
            userAvatarUrlInput.value = snap.userAvatarSourceType === 'url' ? (snap.userAvatarUrl || '') : '';
          }
          if (aiAvatarUrlInput) {
            aiAvatarUrlInput.value = snap.aiAvatarSourceType === 'url' ? (snap.aiAvatarUrl || '') : '';
          }
          setAvatarFeedbackMessage('user', '', '');
          setAvatarFeedbackMessage('ai', '', '');
          syncAvatarManagementUI();
          syncAppearancePreviewStyles(getFormAppearanceConfig());

          // 2. 将头像快照独立复制到当前故事自己的 appearanceConfig 中（仅替换头像字段），与预设库解耦
          var prevAppCfg = storySession.appearanceConfig;
          var nextStoryAppCfg;
          if (S() && typeof S().applyDreamAvatarPresetToAppearanceConfig === 'function') {
            nextStoryAppCfg = S().applyDreamAvatarPresetToAppearanceConfig(prevAppCfg, snap);
          } else {
            var clonedBase = normalizeLocalDreamAppearanceConfig(prevAppCfg);
            clonedBase.showAvatars = !!snap.showAvatars;
            clonedBase.avatarShape = snap.avatarShape || 'circle';
            clonedBase.avatarSize = snap.avatarSize || '36px';
            clonedBase.userAvatarSourceType = formAvatarState.userAvatarSourceType;
            clonedBase.userAvatarAssetId = formAvatarState.userAvatarAssetId;
            clonedBase.userAvatarUrl = formAvatarState.userAvatarUrl;
            clonedBase.userAvatarName = formAvatarState.userAvatarName;
            clonedBase.aiAvatarSourceType = formAvatarState.aiAvatarSourceType;
            clonedBase.aiAvatarAssetId = formAvatarState.aiAvatarAssetId;
            clonedBase.aiAvatarUrl = formAvatarState.aiAvatarUrl;
            clonedBase.aiAvatarName = formAvatarState.aiAvatarName;
            nextStoryAppCfg = normalizeLocalDreamAppearanceConfig(clonedBase);
          }

          storySession.appearanceConfig = nextStoryAppCfg;
          try {
            await persistDreamStorySession(storySession);
            committedUserAvatarAssetId = nextStoryAppCfg.userAvatarAssetId || '';
            committedAiAvatarAssetId = nextStoryAppCfg.aiAvatarAssetId || '';
            await cleanupDiscardedTempAvatarAssets([committedUserAvatarAssetId, committedAiAvatarAssetId]);
            notifyToast('已应用头像预设「' + presetRecord.name + '」');
          } catch (applyErr) {
            storySession.appearanceConfig = prevAppCfg;
            notifyToast('应用头像预设失败：' + ((applyErr && applyErr.message) || '未知错误'));
          }
        });
      }

      loadDreamAvatarPresetLibrary('');

      var enabledChk = layer.querySelector('#aiw-dream-app-nineslice-enabled');
      var tabUserBtn = layer.querySelector('#aiw-dream-nineslice-tab-user');
      var tabAiBtn = layer.querySelector('#aiw-dream-nineslice-tab-ai');

      if (enabledChk) {
        enabledChk.addEventListener('change', function() {
          formNineSliceState.nineSliceEnabled = !!enabledChk.checked;
          if (nineSlicePresetSelect) nineSlicePresetSelect.value = '';
          syncAppearancePreviewStyles(getFormAppearanceConfig());
        });
      }

      if (tabUserBtn) {
        tabUserBtn.addEventListener('click', function() {
          formNineSliceState.nineSliceActiveTab = 'user';
          syncNineSliceManagementUI();
        });
      }
      if (tabAiBtn) {
        tabAiBtn.addEventListener('click', function() {
          formNineSliceState.nineSliceActiveTab = 'ai';
          syncNineSliceManagementUI();
        });
      }

      function bindNineSliceRoleControls(role) {
        var keys = getNineSliceRoleKeys(role);
        var isUser = keys.isUser;
        var roleLabel = keys.label;
        var cropBtn = layer.querySelector('#aiw-dream-nineslice-' + role + '-crop-btn');
        var uploadBtn = layer.querySelector('#aiw-dream-nineslice-' + role + '-upload-btn');
        var fileInput = layer.querySelector('#aiw-dream-nineslice-' + role + '-file');
        var clearBtn = layer.querySelector('#aiw-dream-nineslice-' + role + '-clear-btn');
        var feedbackEl = layer.querySelector('#aiw-dream-nineslice-' + role + '-feedback');
        var sliceInputs = layer.querySelectorAll('[data-nineslice-input="1"][data-nineslice-role="' + role + '"]');
        var padRanges = layer.querySelectorAll('[data-nineslice-pad-range="1"][data-nineslice-role="' + role + '"]');
        var padNums = layer.querySelectorAll('[data-nineslice-pad-num="1"][data-nineslice-role="' + role + '"]');
        var padResetBtn = layer.querySelector('#aiw-dream-nineslice-' + role + '-pad-reset');

        function setFeedback(type, text) {
          if (!feedbackEl) return;
          if (!text) {
            feedbackEl.hidden = true;
            feedbackEl.textContent = '';
            feedbackEl.className = 'aiw-dream-font-feedback';
            return;
          }
          feedbackEl.hidden = false;
          feedbackEl.className = 'aiw-dream-font-feedback is-' + (type || 'info');
          feedbackEl.textContent = text;
        }

        function updateRolePaddingEdge(edge, rawVal, opts) {
          var basePad = normalizeDreamBubblePadding(formNineSliceState[keys.paddingKey]) || Object.assign({}, DREAM_BUBBLE_PADDING_DEFAULTS);
          var clamped = clampDreamBubblePaddingValue(rawVal, basePad[edge]);
          var nextPad = Object.assign({}, basePad);
          nextPad[edge] = clamped;
          formNineSliceState[keys.paddingKey] = nextPad;
          if (nineSlicePresetSelect) nineSlicePresetSelect.value = '';
          syncNineSlicePaddingUI(role, opts);
          applyDreamNineSliceStyles(layer, getFormAppearanceConfig());
        }

        padRanges.forEach(function(rangeEl) {
          var edge = rangeEl.getAttribute('data-nineslice-pad-edge');
          if (!edge) return;
          rangeEl.addEventListener('input', function() {
            updateRolePaddingEdge(edge, rangeEl.value);
          });
        });

        padNums.forEach(function(numEl) {
          var edge = numEl.getAttribute('data-nineslice-pad-edge');
          if (!edge) return;
          numEl.addEventListener('input', function() {
            var rawStr = String(numEl.value || '').trim();
            if (rawStr === '') return;
            var parsed = Number(rawStr);
            if (!Number.isFinite(parsed)) return;
            updateRolePaddingEdge(edge, parsed, { skipFocusedInput: numEl });
          });
          function commitPadNum() {
            var basePad = normalizeDreamBubblePadding(formNineSliceState[keys.paddingKey]) || Object.assign({}, DREAM_BUBBLE_PADDING_DEFAULTS);
            var rawStr = String(numEl.value || '').trim();
            var parsed = rawStr === '' ? basePad[edge] : Number(rawStr);
            if (!Number.isFinite(parsed)) parsed = basePad[edge];
            updateRolePaddingEdge(edge, parsed);
          }
          numEl.addEventListener('change', commitPadNum);
          numEl.addEventListener('blur', commitPadNum);
        });

        if (padResetBtn) {
          padResetBtn.addEventListener('click', function() {
            formNineSliceState[keys.paddingKey] = Object.assign({}, DREAM_BUBBLE_PADDING_DEFAULTS);
            syncNineSlicePaddingUI(role);
            applyDreamNineSliceStyles(layer, getFormAppearanceConfig());
            notifyToast('已重置' + roleLabel + '文字内边距为默认值');
          });
        }

        var uploadReqSeq = 0;
        var cropOpenSeq = 0;

        async function openCropModalForRole() {
          var myCropOpenSeq = ++cropOpenSeq;
          var effectiveId = formNineSliceState[keys.assetIdKey];
          if (!effectiveId) {
            notifyToast('请先上传' + roleLabel + '图片');
            return;
          }
          var origId = formNineSliceState[keys.originalAssetIdKey] || effectiveId;
          setFeedback('loading', '正在准备' + roleLabel + '原图用于裁剪...');

          var origAsset = null;
          try {
            var cachedOrig = _dreamBubbleRuntimeCache[origId];
            if (cachedOrig && cachedOrig.loadedOk && cachedOrig.dataUrl) {
              origAsset = cachedOrig;
            } else {
              origAsset = await ensureDreamBubbleAssetLoaded(origId, layer);
            }
          } catch (_) {
            origAsset = null;
          }

          if (!layer.isConnected || myCropOpenSeq !== cropOpenSeq) return;

          if (!origAsset || !origAsset.dataUrl) {
            var missErr = '无法读取' + roleLabel + '原始图片素材，当前气泡保持不变，请重新上传图片。';
            setFeedback('error', missErr);
            notifyToast(missErr);
            return;
          }

          var origW = Number(origAsset.width) || Number(formNineSliceState[keys.originalWidthKey]) || 0;
          var origH = Number(origAsset.height) || Number(formNineSliceState[keys.originalHeightKey]) || 0;
          if (origW <= 0 || origH <= 0) {
            try {
              var verifiedOrig = await verifyDreamBubbleImageLoad(origAsset.dataUrl);
              origW = verifiedOrig.width;
              origH = verifiedOrig.height;
              origAsset.width = origW;
              origAsset.height = origH;
            } catch (vErr) {
              var badErr = '原始图片解码失败，无法打开裁剪界面。';
              setFeedback('error', badErr);
              notifyToast(badErr);
              return;
            }
          }

          if (!layer.isConnected || myCropOpenSeq !== cropOpenSeq) return;
          setFeedback('', '');

          formNineSliceState[keys.originalAssetIdKey] = origId;
          formNineSliceState[keys.originalWidthKey] = origW;
          formNineSliceState[keys.originalHeightKey] = origH;

          var prevEffectiveRect = normalizeDreamBubbleCropRect(formNineSliceState[keys.cropRectKey], true, origW, origH);
          var initialBox = prevEffectiveRect
            ? Object.assign({}, prevEffectiveRect)
            : { x: 0, y: 0, width: origW, height: origH };
          var curBox = Object.assign({}, initialBox);

          if (typeof activeCropModalCleanup === 'function') {
            try { activeCropModalCleanup(); } catch (_) {}
            activeCropModalCleanup = null;
          }

          var backdrop = document.createElement('div');
          backdrop.className = 'aiw-dream-crop-backdrop';
          backdrop.setAttribute('role', 'dialog');
          backdrop.setAttribute('aria-modal', 'true');
          backdrop.setAttribute('aria-label', '裁剪' + roleLabel + '图片');

          backdrop.innerHTML =
            '<div class="aiw-dream-crop-modal">' +
              '<div class="aiw-dream-crop-header">' +
                '<div class="aiw-dream-crop-title"><i class="fa-solid fa-crop-simple"></i> 裁剪' + roleLabel + '图片（保留原图与透明通道）</div>' +
                '<button type="button" class="aiw-circle-btn" data-crop-action="close" aria-label="关闭" style="width:30px;height:30px;"><i class="fa-solid fa-xmark"></i></button>' +
              '</div>' +
              '<div class="aiw-dream-crop-body">' +
                '<div class="aiw-dream-crop-stage-wrap">' +
                  '<div class="aiw-dream-crop-stage">' +
                    '<img class="aiw-dream-crop-img" alt="' + roleLabel + '裁剪预览" draggable="false">' +
                    '<div class="aiw-dream-crop-overlay" hidden>' +
                      '<div class="aiw-dream-crop-box" data-crop-drag="move">' +
                        '<span class="aiw-dream-crop-handle is-nw" data-crop-drag="nw" aria-label="左上角缩放"></span>' +
                        '<span class="aiw-dream-crop-handle is-ne" data-crop-drag="ne" aria-label="右上角缩放"></span>' +
                        '<span class="aiw-dream-crop-handle is-sw" data-crop-drag="sw" aria-label="左下角缩放"></span>' +
                        '<span class="aiw-dream-crop-handle is-se" data-crop-drag="se" aria-label="右下角缩放"></span>' +
                      '</div>' +
                    '</div>' +
                  '</div>' +
                '</div>' +
                '<div class="aiw-dream-crop-info-bar">' +
                  '<span>裁剪区域：<strong data-crop-size-text>—</strong></span>' +
                  '<span>原图：<strong data-crop-orig-text>' + origW + ' × ' + origH + ' px</strong></span>' +
                '</div>' +
                '<div class="aiw-dream-crop-error" data-crop-error hidden></div>' +
              '</div>' +
              '<div class="aiw-dream-crop-footer">' +
                '<div class="aiw-dream-crop-footer-left">' +
                  '<button type="button" class="aiw-st-btn-secondary aiw-st-btn-sm" data-crop-action="reset"><i class="fa-solid fa-rotate-left"></i> 重置裁剪</button>' +
                  '<button type="button" class="aiw-st-btn-secondary aiw-st-btn-sm" data-crop-action="restore"><i class="fa-solid fa-expand"></i> 恢复原图</button>' +
                '</div>' +
                '<div class="aiw-dream-crop-footer-right">' +
                  '<button type="button" class="aiw-st-btn-secondary aiw-st-btn-sm" data-crop-action="cancel">取消</button>' +
                  '<button type="button" class="aiw-st-btn-primary aiw-st-btn-sm" data-crop-action="confirm"><i class="fa-solid fa-check"></i> 确认裁剪</button>' +
                '</div>' +
              '</div>' +
            '</div>';

          layer.appendChild(backdrop);

          var cropImg = backdrop.querySelector('.aiw-dream-crop-img');
          var cropOverlay = backdrop.querySelector('.aiw-dream-crop-overlay');
          var cropBoxEl = backdrop.querySelector('.aiw-dream-crop-box');
          var sizeTextEl = backdrop.querySelector('[data-crop-size-text]');
          var errorEl = backdrop.querySelector('[data-crop-error]');
          var confirmBtn = backdrop.querySelector('[data-crop-action="confirm"]');
          var isConfirming = false;
          var cropRo = null;

          function showCropError(msg) {
            if (!errorEl) return;
            if (!msg) {
              errorEl.hidden = true;
              errorEl.textContent = '';
              return;
            }
            errorEl.hidden = false;
            errorEl.textContent = msg;
          }

          function clampCropBox(rect) {
            var minW = Math.min(DREAM_BUBBLE_MIN_CROP_PX, origW);
            var minH = Math.min(DREAM_BUBBLE_MIN_CROP_PX, origH);
            var w = Math.max(minW, Math.min(origW, Math.round(rect.width)));
            var h = Math.max(minH, Math.min(origH, Math.round(rect.height)));
            var x = Math.max(0, Math.min(origW - w, Math.round(rect.x)));
            var y = Math.max(0, Math.min(origH - h, Math.round(rect.y)));
            return { x: x, y: y, width: w, height: h };
          }

          function renderCropBoxUI() {
            curBox = clampCropBox(curBox);
            if (sizeTextEl) {
              sizeTextEl.textContent = curBox.width + ' × ' + curBox.height + ' px（X: ' + curBox.x + ', Y: ' + curBox.y + '）';
            }
            if (!cropImg || !cropOverlay || !cropBoxEl) return;
            var dispW = cropImg.clientWidth;
            var dispH = cropImg.clientHeight;
            if (!dispW || !dispH) return;
            cropOverlay.style.left = cropImg.offsetLeft + 'px';
            cropOverlay.style.top = cropImg.offsetTop + 'px';
            cropOverlay.style.width = dispW + 'px';
            cropOverlay.style.height = dispH + 'px';
            cropOverlay.hidden = false;

            var scaleX = dispW / origW;
            var scaleY = dispH / origH;
            cropBoxEl.style.left = (curBox.x * scaleX) + 'px';
            cropBoxEl.style.top = (curBox.y * scaleY) + 'px';
            cropBoxEl.style.width = (curBox.width * scaleX) + 'px';
            cropBoxEl.style.height = (curBox.height * scaleY) + 'px';
          }

          var dragState = null;

          function handleCropPointerDown(e) {
            if (e.pointerType === 'mouse' && e.button !== 0) return;
            var mode = e.currentTarget.getAttribute('data-crop-drag');
            if (!mode) return;
            e.preventDefault();
            e.stopPropagation();
            showCropError('');
            var imgRect = cropImg.getBoundingClientRect();
            if (!imgRect.width || !imgRect.height) return;
            dragState = {
              mode: mode,
              pointerId: e.pointerId,
              targetEl: e.currentTarget,
              startClientX: e.clientX,
              startClientY: e.clientY,
              startBox: Object.assign({}, curBox),
              imgW: imgRect.width,
              imgH: imgRect.height
            };
            try { e.currentTarget.setPointerCapture(e.pointerId); } catch (_) {}
          }

          function handleCropPointerMove(e) {
            if (!dragState || dragState.pointerId !== e.pointerId || dragState.targetEl !== e.currentTarget) return;
            e.preventDefault();
            var dx = Math.round(((e.clientX - dragState.startClientX) / dragState.imgW) * origW);
            var dy = Math.round(((e.clientY - dragState.startClientY) / dragState.imgH) * origH);
            var sb = dragState.startBox;
            var minW = Math.min(DREAM_BUBBLE_MIN_CROP_PX, origW);
            var minH = Math.min(DREAM_BUBBLE_MIN_CROP_PX, origH);

            if (dragState.mode === 'move') {
              curBox = {
                x: Math.max(0, Math.min(origW - sb.width, sb.x + dx)),
                y: Math.max(0, Math.min(origH - sb.height, sb.y + dy)),
                width: sb.width,
                height: sb.height
              };
            } else {
              var left = sb.x;
              var top = sb.y;
              var right = sb.x + sb.width;
              var bottom = sb.y + sb.height;

              if (dragState.mode === 'nw' || dragState.mode === 'sw') {
                left = Math.max(0, Math.min(right - minW, sb.x + dx));
              }
              if (dragState.mode === 'ne' || dragState.mode === 'se') {
                right = Math.min(origW, Math.max(left + minW, sb.x + sb.width + dx));
              }
              if (dragState.mode === 'nw' || dragState.mode === 'ne') {
                top = Math.max(0, Math.min(bottom - minH, sb.y + dy));
              }
              if (dragState.mode === 'sw' || dragState.mode === 'se') {
                bottom = Math.min(origH, Math.max(top + minH, sb.y + sb.height + dy));
              }
              curBox = {
                x: left,
                y: top,
                width: Math.max(minW, right - left),
                height: Math.max(minH, bottom - top)
              };
            }
            renderCropBoxUI();
          }

          function handleCropPointerEnd(e) {
            if (!dragState || dragState.pointerId !== e.pointerId || dragState.targetEl !== e.currentTarget) return;
            try {
              if (e.currentTarget.hasPointerCapture && e.currentTarget.hasPointerCapture(e.pointerId)) {
                e.currentTarget.releasePointerCapture(e.pointerId);
              }
            } catch (_) {}
            dragState = null;
          }

          var dragTargets = backdrop.querySelectorAll('[data-crop-drag]');
          dragTargets.forEach(function(el) {
            el.addEventListener('pointerdown', handleCropPointerDown);
            el.addEventListener('pointermove', handleCropPointerMove);
            el.addEventListener('pointerup', handleCropPointerEnd);
            el.addEventListener('pointercancel', handleCropPointerEnd);
          });

          function handleKeyDown(e) {
            if (e.key === 'Escape' && !isConfirming) {
              closeCropModal();
            }
          }
          document.addEventListener('keydown', handleKeyDown);

          function closeCropModal() {
            document.removeEventListener('keydown', handleKeyDown);
            if (cropRo) {
              try { cropRo.disconnect(); } catch (_) {}
              cropRo = null;
            }
            if (backdrop.parentNode) backdrop.remove();
            if (activeCropModalCleanup === closeCropModal) {
              activeCropModalCleanup = null;
            }
          }
          activeCropModalCleanup = closeCropModal;

          cropImg.addEventListener('load', function() {
            if (!backdrop.isConnected) return;
            renderCropBoxUI();
          });
          cropImg.src = origAsset.dataUrl;
          if (cropImg.complete && cropImg.naturalWidth > 0) {
            requestAnimationFrame(renderCropBoxUI);
          }

          if (typeof ResizeObserver !== 'undefined') {
            cropRo = new ResizeObserver(function() {
              if (!backdrop.isConnected) {
                cropRo.disconnect();
                return;
              }
              renderCropBoxUI();
            });
            cropRo.observe(cropImg);
            cropRo.observe(backdrop);
          }

          backdrop.addEventListener('click', function(e) {
            if (e.target === backdrop && !isConfirming) {
              closeCropModal();
            }
          });

          backdrop.querySelectorAll('[data-crop-action]').forEach(function(btn) {
            btn.addEventListener('click', async function() {
              var act = btn.getAttribute('data-crop-action');
              if (act === 'close' || act === 'cancel') {
                if (!isConfirming) closeCropModal();
                return;
              }
              if (act === 'reset') {
                if (isConfirming) return;
                showCropError('');
                curBox = Object.assign({}, initialBox);
                renderCropBoxUI();
                return;
              }
              if (act === 'restore') {
                if (isConfirming) return;
                showCropError('');
                curBox = { x: 0, y: 0, width: origW, height: origH };
                renderCropBoxUI();
                return;
              }
              if (act === 'confirm') {
                if (isConfirming) return;
                showCropError('');
                curBox = clampCropBox(curBox);
                if (curBox.width < DREAM_BUBBLE_MIN_CROP_PX || curBox.height < DREAM_BUBBLE_MIN_CROP_PX) {
                  showCropError('裁剪区域尺寸过小（需至少 ' + DREAM_BUBBLE_MIN_CROP_PX + ' × ' + DREAM_BUBBLE_MIN_CROP_PX + ' px），无法形成有效的九宫格气泡。');
                  return;
                }

                var targetIsFullOriginal = isDreamCropFullOriginal(curBox, origW, origH);
                var prevWasFullOriginal = (effectiveId === origId) && isDreamCropFullOriginal(prevEffectiveRect, origW, origH);

                if (
                  (targetIsFullOriginal && prevWasFullOriginal) ||
                  (!targetIsFullOriginal && !prevWasFullOriginal && areDreamCropRectsEqual(curBox, prevEffectiveRect, origW, origH))
                ) {
                  closeCropModal();
                  notifyToast('裁剪区域未变化，已保留当前切割参数');
                  return;
                }

                isConfirming = true;
                if (confirmBtn) confirmBtn.disabled = true;

                try {
                  if (targetIsFullOriginal) {
                    // 恢复完整原图：直接复用原图素材，零重编码，保留完整透明通道并重算九宫格切割线，保留文字内边距
                    formNineSliceState[keys.assetIdKey] = origId;
                    formNineSliceState[keys.assetWidthKey] = origW;
                    formNineSliceState[keys.assetHeightKey] = origH;
                    formNineSliceState[keys.assetSizeKey] = origAsset.size || origAsset.dataUrl.length;
                    formNineSliceState[keys.cropRectKey] = null;
                    formNineSliceState[keys.sliceKey] = computeDefaultDreamNineSlice(origW, origH);

                    await cleanupDiscardedTempBubbleAssets(getAllActiveFormBubbleAssetIds());
                    closeCropModal();
                    syncNineSliceManagementUI();
                    syncAppearancePreviewStyles(getFormAppearanceConfig());
                    setFeedback('success', '已恢复' + roleLabel + '原始图片（' + origW + ' × ' + origH + ' px）并重新初始化九宫格切割线，点击底部保存后生效。');
                    notifyToast('已恢复' + roleLabel + '原图');
                    return;
                  }

                  var croppedResult = await cropDreamBubbleImageToPng(origAsset.dataUrl, curBox);
                  var verifiedCropped = await verifyDreamBubbleImageLoad(croppedResult.dataUrl);
                  var outW = verifiedCropped.width || croppedResult.width;
                  var outH = verifiedCropped.height || croppedResult.height;

                  if (!layer.isConnected) {
                    closeCropModal();
                    return;
                  }

                  var baseName = formNineSliceState[keys.assetNameKey] || origAsset.fileName || keys.defaultFile;
                  var savedCropped;
                  if (S() && typeof S().saveDreamBubbleAsset === 'function') {
                    savedCropped = await S().saveDreamBubbleAsset({
                      storyId: storySession.id,
                      role: isUser ? 'user' : 'ai',
                      fileName: baseName,
                      mimeType: 'image/png',
                      size: croppedResult.dataUrl.length,
                      width: outW,
                      height: outH,
                      isCropped: true,
                      originalAssetId: origId,
                      dataUrl: croppedResult.dataUrl
                    });
                  } else {
                    savedCropped = {
                      id: 'dream_bubble_crop_' + role + '_' + Date.now(),
                      storyId: storySession.id,
                      role: isUser ? 'user' : 'ai',
                      fileName: baseName,
                      mimeType: 'image/png',
                      size: croppedResult.dataUrl.length,
                      width: outW,
                      height: outH,
                      isCropped: true,
                      originalAssetId: origId,
                      dataUrl: croppedResult.dataUrl
                    };
                  }

                  if (!layer.isConnected) {
                    if (S() && typeof S().deleteDreamBubbleAssetIfUnreferenced === 'function') {
                      try { await S().deleteDreamBubbleAssetIfUnreferenced(savedCropped.id, storySession.id); } catch (_) {}
                    }
                    closeCropModal();
                    return;
                  }

                  _dreamBubbleRuntimeCache[savedCropped.id] = {
                    id: savedCropped.id,
                    role: role,
                    fileName: baseName,
                    mimeType: 'image/png',
                    width: outW,
                    height: outH,
                    dataUrl: croppedResult.dataUrl,
                    loadedOk: true,
                    loadFailed: false
                  };
                  uncommittedBubbleAssetIds.push(savedCropped.id);

                  formNineSliceState[keys.assetIdKey] = savedCropped.id;
                  formNineSliceState[keys.assetSizeKey] = savedCropped.size;
                  formNineSliceState[keys.assetWidthKey] = outW;
                  formNineSliceState[keys.assetHeightKey] = outH;
                  formNineSliceState[keys.originalAssetIdKey] = origId;
                  formNineSliceState[keys.originalWidthKey] = origW;
                  formNineSliceState[keys.originalHeightKey] = origH;
                  formNineSliceState[keys.cropRectKey] = Object.assign({}, croppedResult.cropRect);
                  // 裁剪后按约 25% 比例重新初始化九宫格切割线，保留用户原有文字内边距
                  formNineSliceState[keys.sliceKey] = computeDefaultDreamNineSlice(outW, outH);

                  await cleanupDiscardedTempBubbleAssets(getAllActiveFormBubbleAssetIds());
                  closeCropModal();
                  syncNineSliceManagementUI();
                  syncAppearancePreviewStyles(getFormAppearanceConfig());
                  setFeedback('success', '已裁剪' + roleLabel + '至 ' + outW + ' × ' + outH + ' px 并重新初始化九宫格切割线（原图与文字内边距均已保留），点击底部保存后生效。');
                  notifyToast('已更新' + roleLabel + '裁剪结果');
                } catch (cropErr) {
                  showCropError(String((cropErr && cropErr.message) || '图片裁剪失败，原有素材未受影响。'));
                } finally {
                  isConfirming = false;
                  if (confirmBtn) confirmBtn.disabled = false;
                }
              }
            });
          });
        }

        if (cropBtn) {
          cropBtn.addEventListener('click', function() {
            openCropModalForRole();
          });
        }

        sliceInputs.forEach(function(inputEl) {
          var edge = inputEl.getAttribute('data-nineslice-edge');
          if (!edge) return;

          inputEl.addEventListener('input', function() {
            if (!formNineSliceState[keys.assetIdKey]) return;
            var rawStr = String(inputEl.value || '').trim();
            if (rawStr === '') return;
            var parsed = Number(rawStr);
            if (!Number.isFinite(parsed)) return;
            var dims = getNineSliceRoleNaturalDims(role);
            var curSlice = ensureNineSliceRoleSliceReady(role, dims.width, dims.height) || computeDefaultDreamNineSlice(dims.width, dims.height);
            var nextSlice = Object.assign({}, curSlice);
            nextSlice[edge] = Math.round(parsed);
            formNineSliceState[keys.sliceKey] = clampDreamNineSlice(nextSlice, dims.width, dims.height, edge);
            updateNineSliceOverlayAndInputs(role, { skipFocusedInput: inputEl });
            applyDreamPreviewNineSliceStyles(layer, getFormAppearanceConfig());
          });

          function commitClampedInputValue() {
            if (!formNineSliceState[keys.assetIdKey]) return;
            var dims = getNineSliceRoleNaturalDims(role);
            var curSlice = ensureNineSliceRoleSliceReady(role, dims.width, dims.height) || computeDefaultDreamNineSlice(dims.width, dims.height);
            var rawStr = String(inputEl.value || '').trim();
            var parsed = rawStr === '' ? curSlice[edge] : Number(rawStr);
            if (!Number.isFinite(parsed)) parsed = curSlice[edge];
            var nextSlice = Object.assign({}, curSlice);
            nextSlice[edge] = Math.round(parsed);
            formNineSliceState[keys.sliceKey] = clampDreamNineSlice(nextSlice, dims.width, dims.height, edge);
            updateNineSliceOverlayAndInputs(role);
            applyDreamPreviewNineSliceStyles(layer, getFormAppearanceConfig());
          }

          inputEl.addEventListener('change', commitClampedInputValue);
          inputEl.addEventListener('blur', commitClampedInputValue);
        });

        if (uploadBtn && fileInput) {
          uploadBtn.addEventListener('click', function() {
            fileInput.click();
          });

          fileInput.addEventListener('change', async function() {
            var file = fileInput.files && fileInput.files[0];
            fileInput.value = '';
            if (!file) return;

            var myUploadSeq = ++uploadReqSeq;
            var rawName = String(file.name || '').trim() || (role + '_bubble.png');
            var mime = String(file.type || '').toLowerCase();
            if (mime && mime.indexOf('image/') !== 0 && !/\.(png|webp|jpe?g)$/i.test(rawName)) {
              var err = '请选择有效的图片文件（建议使用 PNG 或 WebP 透明图片）。';
              setFeedback('error', err);
              notifyToast(err);
              return;
            }

            setFeedback('loading', '正在读取并验证本地' + roleLabel + '图片...');
            try {
              var dataUrl = await readFileAsDataUrl(file);
              if (!layer.isConnected || myUploadSeq !== uploadReqSeq) return;
              var dimensions = await verifyDreamBubbleImageLoad(dataUrl);
              if (!layer.isConnected || myUploadSeq !== uploadReqSeq) return;

              var savedAsset;
              if (S() && typeof S().saveDreamBubbleAsset === 'function') {
                savedAsset = await S().saveDreamBubbleAsset({
                  storyId: storySession.id,
                  role: isUser ? 'user' : 'ai',
                  fileName: rawName,
                  mimeType: mime || 'image/png',
                  size: file.size || dataUrl.length,
                  width: dimensions.width,
                  height: dimensions.height,
                  dataUrl: dataUrl
                });
              } else {
                savedAsset = {
                  id: 'dream_bubble_' + role + '_' + Date.now(),
                  storyId: storySession.id,
                  role: isUser ? 'user' : 'ai',
                  fileName: rawName,
                  mimeType: mime || 'image/png',
                  size: file.size || dataUrl.length,
                  width: dimensions.width,
                  height: dimensions.height,
                  dataUrl: dataUrl
                };
              }

              if (!layer.isConnected || myUploadSeq !== uploadReqSeq) {
                if (S() && typeof S().deleteDreamBubbleAssetIfUnreferenced === 'function') {
                  try { await S().deleteDreamBubbleAssetIfUnreferenced(savedAsset.id, storySession.id); } catch (_) {}
                }
                return;
              }

              _dreamBubbleRuntimeCache[savedAsset.id] = {
                id: savedAsset.id,
                role: role,
                fileName: rawName,
                mimeType: mime || 'image/png',
                width: dimensions.width,
                height: dimensions.height,
                dataUrl: dataUrl,
                loadedOk: true,
                loadFailed: false
              };
              uncommittedBubbleAssetIds.push(savedAsset.id);

              var defaultSlice = computeDefaultDreamNineSlice(dimensions.width, dimensions.height);
              formNineSliceState[keys.assetIdKey] = savedAsset.id;
              formNineSliceState[keys.assetNameKey] = rawName;
              formNineSliceState[keys.assetSizeKey] = savedAsset.size;
              formNineSliceState[keys.assetWidthKey] = dimensions.width;
              formNineSliceState[keys.assetHeightKey] = dimensions.height;
              formNineSliceState[keys.originalAssetIdKey] = savedAsset.id;
              formNineSliceState[keys.originalWidthKey] = dimensions.width;
              formNineSliceState[keys.originalHeightKey] = dimensions.height;
              formNineSliceState[keys.cropRectKey] = null;
              formNineSliceState[keys.sliceKey] = defaultSlice;
              if (!formNineSliceState[keys.paddingKey]) {
                formNineSliceState[keys.paddingKey] = Object.assign({}, DREAM_BUBBLE_PADDING_DEFAULTS);
              }

              await cleanupDiscardedTempBubbleAssets(getAllActiveFormBubbleAssetIds());

              if (nineSlicePresetSelect) nineSlicePresetSelect.value = '';
              syncNineSliceManagementUI();
              syncAppearancePreviewStyles(getFormAppearanceConfig());
              var nsTip = formNineSliceState.nineSliceEnabled
                ? '，已在上方聊天预览生效，点击底部保存后持久化。'
                : '，开启上方「启用九图异形气泡样式」即可在聊天预览中查看效果。';
              setFeedback('success', '已上传' + roleLabel + '「' + rawName + '」（原始尺寸: ' + dimensions.width + ' × ' + dimensions.height + ' px）' + nsTip);
              notifyToast('已上传' + roleLabel + '图片');
            } catch (ex) {
              if (myUploadSeq !== uploadReqSeq) return;
              var msg = String((ex && ex.message) || '图片读取验证失败');
              setFeedback('error', msg);
              notifyToast(msg);
            }
          });
        }

        if (clearBtn) {
          clearBtn.addEventListener('click', async function() {
            uploadReqSeq++;
            cropOpenSeq++;
            formNineSliceState[keys.assetIdKey] = '';
            formNineSliceState[keys.assetNameKey] = '';
            formNineSliceState[keys.assetSizeKey] = 0;
            formNineSliceState[keys.assetWidthKey] = 0;
            formNineSliceState[keys.assetHeightKey] = 0;
            formNineSliceState[keys.originalAssetIdKey] = '';
            formNineSliceState[keys.originalWidthKey] = 0;
            formNineSliceState[keys.originalHeightKey] = 0;
            formNineSliceState[keys.cropRectKey] = null;
            formNineSliceState[keys.sliceKey] = null;

            await cleanupDiscardedTempBubbleAssets(getAllActiveFormBubbleAssetIds());

            if (nineSlicePresetSelect) nineSlicePresetSelect.value = '';
            syncNineSliceManagementUI();
            syncAppearancePreviewStyles(getFormAppearanceConfig());
            setFeedback('success', '已移除' + roleLabel + '图片并恢复普通气泡，点击底部保存后生效。');
            notifyToast('已移除' + roleLabel + '图片');
          });
        }
      }

      bindNineSliceRoleControls('user');
      bindNineSliceRoleControls('ai');

      // ===== 九图异形气泡独立预设（跨故事共享，保存用户与 AI 双方完整配置与 IndexedDB 素材引用） =====
      function extractCurrentNineSlicePresetSnapshot() {
        var rawObj = {
          nineSliceEnabled: !!formNineSliceState.nineSliceEnabled,
          userBubbleAssetId: formNineSliceState.userBubbleAssetId || '',
          userBubbleAssetName: formNineSliceState.userBubbleAssetName || '',
          userBubbleAssetSize: formNineSliceState.userBubbleAssetSize || 0,
          userBubbleAssetWidth: formNineSliceState.userBubbleAssetWidth || 0,
          userBubbleAssetHeight: formNineSliceState.userBubbleAssetHeight || 0,
          userBubbleOriginalAssetId: formNineSliceState.userBubbleOriginalAssetId || formNineSliceState.userBubbleAssetId || '',
          userBubbleOriginalWidth: formNineSliceState.userBubbleOriginalWidth || formNineSliceState.userBubbleAssetWidth || 0,
          userBubbleOriginalHeight: formNineSliceState.userBubbleOriginalHeight || formNineSliceState.userBubbleAssetHeight || 0,
          userBubbleCropRect: formNineSliceState.userBubbleAssetId && formNineSliceState.userBubbleCropRect
            ? Object.assign({}, formNineSliceState.userBubbleCropRect)
            : null,
          userBubbleSlice: formNineSliceState.userBubbleAssetId && formNineSliceState.userBubbleSlice
            ? Object.assign({}, formNineSliceState.userBubbleSlice)
            : null,
          userBubblePadding: formNineSliceState.userBubblePadding
            ? Object.assign({}, formNineSliceState.userBubblePadding)
            : null,
          aiBubbleAssetId: formNineSliceState.aiBubbleAssetId || '',
          aiBubbleAssetName: formNineSliceState.aiBubbleAssetName || '',
          aiBubbleAssetSize: formNineSliceState.aiBubbleAssetSize || 0,
          aiBubbleAssetWidth: formNineSliceState.aiBubbleAssetWidth || 0,
          aiBubbleAssetHeight: formNineSliceState.aiBubbleAssetHeight || 0,
          aiBubbleOriginalAssetId: formNineSliceState.aiBubbleOriginalAssetId || formNineSliceState.aiBubbleAssetId || '',
          aiBubbleOriginalWidth: formNineSliceState.aiBubbleOriginalWidth || formNineSliceState.aiBubbleAssetWidth || 0,
          aiBubbleOriginalHeight: formNineSliceState.aiBubbleOriginalHeight || formNineSliceState.aiBubbleAssetHeight || 0,
          aiBubbleCropRect: formNineSliceState.aiBubbleAssetId && formNineSliceState.aiBubbleCropRect
            ? Object.assign({}, formNineSliceState.aiBubbleCropRect)
            : null,
          aiBubbleSlice: formNineSliceState.aiBubbleAssetId && formNineSliceState.aiBubbleSlice
            ? Object.assign({}, formNineSliceState.aiBubbleSlice)
            : null,
          aiBubblePadding: formNineSliceState.aiBubblePadding
            ? Object.assign({}, formNineSliceState.aiBubblePadding)
            : null
        };
        if (S() && typeof S().normalizeDreamNineSlicePresetConfig === 'function') {
          return S().normalizeDreamNineSlicePresetConfig(rawObj);
        }
        return Object.assign({}, rawObj);
      }

      function renderNineSlicePresetSelectOptions(selectedId) {
        if (!nineSlicePresetSelect) return;
        nineSlicePresetSelect.innerHTML = '';
        var placeholderOpt = document.createElement('option');
        placeholderOpt.value = '';
        placeholderOpt.textContent = loadedNineSlicePresets.length > 0
          ? '-- 选择已保存的九图预设（' + loadedNineSlicePresets.length + '）--'
          : '-- 暂无已保存的九图预设 --';
        nineSlicePresetSelect.appendChild(placeholderOpt);
        loadedNineSlicePresets.forEach(function(preset) {
          if (!preset || !preset.id || !preset.name) return;
          var opt = document.createElement('option');
          opt.value = preset.id;
          var cfg = preset.config || {};
          var statusTag = cfg.nineSliceEnabled ? '（已启用）' : '（未启用）';
          opt.textContent = preset.name + ' ' + statusTag;
          nineSlicePresetSelect.appendChild(opt);
        });
        nineSlicePresetSelect.value = selectedId || '';
      }

      async function loadDreamNineSlicePresetLibrary(selectedId) {
        if (!nineSlicePresetSelect) return;
        try {
          var list = (S() && typeof S().listDreamNineSlicePresets === 'function')
            ? await S().listDreamNineSlicePresets()
            : [];
          if (!layer.isConnected) return;
          loadedNineSlicePresets = Array.isArray(list) ? list : [];
          renderNineSlicePresetSelectOptions(selectedId || '');
        } catch (err) {
          console.warn('[DreamNineSlicePreset] 加载九图预设失败:', err);
          if (!layer.isConnected) return;
          loadedNineSlicePresets = [];
          renderNineSlicePresetSelectOptions('');
        }
      }

      function openSaveNineSlicePresetModal() {
        var snapshot = extractCurrentNineSlicePresetSnapshot();
        if (typeof activeNineSlicePresetModalCleanup === 'function') {
          try { activeNineSlicePresetModalCleanup(); } catch (_) {}
          activeNineSlicePresetModalCleanup = null;
        }

        var backdrop = document.createElement('div');
        backdrop.className = 'aiw-dream-bubble-preset-backdrop';
        backdrop.setAttribute('role', 'dialog');
        backdrop.setAttribute('aria-modal', 'true');
        backdrop.setAttribute('aria-label', '保存九图气泡预设');

        function buildRolePreviewMeta(roleKey) {
          var isUser = roleKey === 'user';
          var aid = isUser ? snapshot.userBubbleAssetId : snapshot.aiBubbleAssetId;
          var origAid = isUser ? snapshot.userBubbleOriginalAssetId : snapshot.aiBubbleOriginalAssetId;
          var name = isUser ? snapshot.userBubbleAssetName : snapshot.aiBubbleAssetName;
          var cropRect = isUser ? snapshot.userBubbleCropRect : snapshot.aiBubbleCropRect;
          var slice = isUser ? snapshot.userBubbleSlice : snapshot.aiBubbleSlice;
          var pad = isUser ? snapshot.userBubblePadding : snapshot.aiBubblePadding;
          var imgSrc = '';
          if (aid && _dreamBubbleRuntimeCache[aid] && _dreamBubbleRuntimeCache[aid].dataUrl) {
            imgSrc = _dreamBubbleRuntimeCache[aid].dataUrl;
          }
          var isCropped = !!(aid && origAid && origAid !== aid && cropRect);
          var desc = aid
            ? ((name || (isUser ? '用户气泡' : 'AI 气泡')) + (isCropped ? ' · 已裁剪' : ''))
            : '未设置素材';
          var detail = aid && slice
            ? ('切割 ' + slice.top + '/' + slice.right + '/' + slice.bottom + '/' + slice.left + 'px')
            : (pad ? ('内边距 ' + pad.top + '/' + pad.right + '/' + pad.bottom + '/' + pad.left + 'px') : '默认参数');
          return { aid: aid, imgSrc: imgSrc, desc: desc, detail: detail };
        }

        var userMeta = buildRolePreviewMeta('user');
        var aiMeta = buildRolePreviewMeta('ai');
        var userThumbInner = userMeta.imgSrc
          ? '<img src="' + escapeHtml(userMeta.imgSrc) + '" alt="用户九图气泡预览">'
          : '<i class="fa-solid fa-user"></i>';
        var aiThumbInner = aiMeta.imgSrc
          ? '<img src="' + escapeHtml(aiMeta.imgSrc) + '" alt="AI 九图气泡预览">'
          : '<i class="fa-solid fa-wand-magic-sparkles"></i>';
        var enabledTag = snapshot.nineSliceEnabled ? '九图气泡：已启用' : '九图气泡：未启用';

        backdrop.innerHTML =
          '<div class="aiw-dream-bubble-preset-modal">' +
            '<div class="aiw-dream-bubble-preset-modal-head">' +
              '<div class="aiw-dream-bubble-preset-modal-title"><i class="fa-solid fa-shapes"></i> 保存九图异形气泡预设</div>' +
              '<button type="button" class="aiw-circle-btn" data-nsp-action="close" aria-label="关闭" style="width:30px;height:30px;"><i class="fa-solid fa-xmark"></i></button>' +
            '</div>' +
            '<div class="aiw-dream-bubble-preset-modal-body">' +
              '<div class="aiw-dream-nineslice-preset-summary">' +
                '<div class="aiw-dream-nineslice-preset-pair">' +
                  '<div class="aiw-dream-nineslice-preset-item">' +
                    '<div class="aiw-dream-nineslice-preset-thumb" data-nsp-thumb="user">' + userThumbInner + '</div>' +
                    '<div class="aiw-dream-nineslice-preset-info">' +
                      '<div class="aiw-dream-nineslice-preset-role">用户九图气泡</div>' +
                      '<div class="aiw-dream-nineslice-preset-sub">' + escapeHtml(userMeta.desc) + '</div>' +
                      '<div class="aiw-dream-nineslice-preset-sub">' + escapeHtml(userMeta.detail) + '</div>' +
                    '</div>' +
                  '</div>' +
                  '<div class="aiw-dream-nineslice-preset-item">' +
                    '<div class="aiw-dream-nineslice-preset-thumb" data-nsp-thumb="ai">' + aiThumbInner + '</div>' +
                    '<div class="aiw-dream-nineslice-preset-info">' +
                      '<div class="aiw-dream-nineslice-preset-role">AI 九图气泡</div>' +
                      '<div class="aiw-dream-nineslice-preset-sub">' + escapeHtml(aiMeta.desc) + '</div>' +
                      '<div class="aiw-dream-nineslice-preset-sub">' + escapeHtml(aiMeta.detail) + '</div>' +
                    '</div>' +
                  '</div>' +
                '</div>' +
                '<div class="aiw-dream-avatar-preset-tags">' +
                  '<span class="aiw-dream-avatar-preset-tag">' + escapeHtml(enabledTag) + '</span>' +
                  '<span class="aiw-dream-avatar-preset-tag">包含原图、裁剪结果、切割线与内边距</span>' +
                '</div>' +
              '</div>' +
              '<div class="aiw-dream-bubble-preset-meta">' +
                '<span>仅保存用户与 AI 双方九图异形气泡配置与素材引用，不影响普通气泡、字体、背景、头像与自定义 CSS</span>' +
              '</div>' +
              '<div class="aiw-dream-app-field">' +
                '<label class="aiw-field-label" for="aiw-dream-nineslice-preset-name-input">九图气泡预设名称</label>' +
                '<input type="text" class="aiw-field-input" id="aiw-dream-nineslice-preset-name-input" maxlength="40" placeholder="例如：古风卷轴气泡、樱花异形框、星辰羊皮纸">' +
              '</div>' +
              '<div class="aiw-dream-bubble-preset-error" data-nsp-error hidden></div>' +
            '</div>' +
            '<div class="aiw-dream-bubble-preset-modal-foot">' +
              '<button type="button" class="aiw-st-btn-secondary aiw-st-btn-sm" data-nsp-action="cancel">取消</button>' +
              '<button type="button" class="aiw-st-btn-primary aiw-st-btn-sm" data-nsp-action="confirm"><i class="fa-solid fa-check"></i> 确认保存</button>' +
            '</div>' +
          '</div>';

        layer.appendChild(backdrop);

        var nameField = backdrop.querySelector('#aiw-dream-nineslice-preset-name-input');
        var errBox = backdrop.querySelector('[data-nsp-error]');
        var confirmBtn = backdrop.querySelector('[data-nsp-action="confirm"]');
        var isSaving = false;

        // 若本地素材尚未进内存缓存，异步补全弹窗缩略图预览
        function hydrateNineSliceModalThumb(roleKey, assetId) {
          if (!assetId) return;
          if (_dreamBubbleRuntimeCache[assetId] && _dreamBubbleRuntimeCache[assetId].dataUrl) return;
          ensureDreamBubbleAssetLoaded(assetId, layer).then(function(entry) {
            if (!backdrop.isConnected || !entry || !entry.dataUrl) return;
            var box = backdrop.querySelector('[data-nsp-thumb="' + roleKey + '"]');
            if (!box) return;
            box.innerHTML = '';
            var img = document.createElement('img');
            img.alt = roleKey === 'user' ? '用户九图气泡预览' : 'AI 九图气泡预览';
            img.src = entry.dataUrl;
            box.appendChild(img);
          });
        }
        hydrateNineSliceModalThumb('user', snapshot.userBubbleAssetId);
        hydrateNineSliceModalThumb('ai', snapshot.aiBubbleAssetId);

        function showModalError(msg) {
          if (!errBox) return;
          if (!msg) {
            errBox.hidden = true;
            errBox.textContent = '';
            return;
          }
          errBox.hidden = false;
          errBox.textContent = msg;
        }

        function handleKeyDown(ev) {
          if (ev.key === 'Escape') {
            ev.preventDefault();
            closeModal();
          } else if (ev.key === 'Enter' && document.activeElement === nameField) {
            ev.preventDefault();
            handleConfirmSave();
          }
        }

        function closeModal() {
          document.removeEventListener('keydown', handleKeyDown);
          if (backdrop.parentNode) backdrop.remove();
          if (activeNineSlicePresetModalCleanup === closeModal) {
            activeNineSlicePresetModalCleanup = null;
          }
        }
        activeNineSlicePresetModalCleanup = closeModal;
        document.addEventListener('keydown', handleKeyDown);

        async function handleConfirmSave() {
          if (isSaving) return;
          var presetName = nameField ? String(nameField.value || '').trim() : '';
          if (!presetName) {
            showModalError('请输入九图气泡预设名称');
            if (nameField) nameField.focus();
            return;
          }
          if (!S() || typeof S().saveDreamNineSlicePreset !== 'function') {
            showModalError('存储模块未就绪，无法保存九图气泡预设');
            return;
          }
          isSaving = true;
          showModalError('');
          if (confirmBtn) confirmBtn.disabled = true;
          try {
            var savedRecord = await S().saveDreamNineSlicePreset({
              name: presetName,
              config: Object.assign({}, snapshot)
            });
            closeModal();
            await loadDreamNineSlicePresetLibrary(savedRecord.id);
            notifyToast('已保存九图气泡预设「' + savedRecord.name + '」');
          } catch (savePresetErr) {
            showModalError(String((savePresetErr && savePresetErr.message) || '保存九图气泡预设失败，请重试'));
          } finally {
            isSaving = false;
            if (confirmBtn) confirmBtn.disabled = false;
          }
        }

        backdrop.addEventListener('click', function(ev) {
          if (ev.target === backdrop) {
            closeModal();
          }
        });
        backdrop.querySelectorAll('[data-nsp-action]').forEach(function(btn) {
          btn.addEventListener('click', function() {
            var act = btn.getAttribute('data-nsp-action');
            if (act === 'close' || act === 'cancel') {
              closeModal();
            } else if (act === 'confirm') {
              handleConfirmSave();
            }
          });
        });

        if (nameField) {
          setTimeout(function() {
            try { nameField.focus(); } catch (_) {}
          }, 0);
        }
      }

      if (nineSlicePresetSaveBtn) {
        nineSlicePresetSaveBtn.addEventListener('click', function() {
          openSaveNineSlicePresetModal();
        });
      }

      if (nineSlicePresetSelect) {
        nineSlicePresetSelect.addEventListener('change', async function() {
          var selectedId = String(nineSlicePresetSelect.value || '').trim();
          if (!selectedId) return;

          var presetRecord = null;
          if (S() && typeof S().getDreamNineSlicePreset === 'function') {
            try {
              presetRecord = await S().getDreamNineSlicePreset(selectedId);
            } catch (_) {}
          }
          if (!presetRecord) {
            var localHit = loadedNineSlicePresets.find(function(item) { return item && item.id === selectedId; });
            presetRecord = localHit ? JSON.parse(JSON.stringify(localHit)) : null;
          }
          if (!presetRecord || !presetRecord.config) {
            notifyToast('未找到对应的九图气泡预设数据');
            nineSlicePresetSelect.value = '';
            return;
          }

          var snap = (S() && typeof S().normalizeDreamNineSlicePresetConfig === 'function')
            ? S().normalizeDreamNineSlicePresetConfig(presetRecord.config)
            : Object.assign({}, presetRecord.config);

          // 预加载并验证所有关联的原图与裁剪结果素材，任一素材缺失时不破坏当前故事原有配置
          var requiredAssetIds = [];
          [
            snap.userBubbleAssetId,
            snap.userBubbleOriginalAssetId,
            snap.aiBubbleAssetId,
            snap.aiBubbleOriginalAssetId
          ].forEach(function(bid) {
            var cleanId = String(bid || '').trim();
            if (cleanId && requiredAssetIds.indexOf(cleanId) === -1) {
              requiredAssetIds.push(cleanId);
            }
          });
          for (var ri = 0; ri < requiredAssetIds.length; ri++) {
            var loadedBubbleEntry = await ensureDreamBubbleAssetLoaded(requiredAssetIds[ri], layer);
            if (!layer.isConnected) return;
            if (!loadedBubbleEntry || !loadedBubbleEntry.dataUrl) {
              notifyToast('加载失败：九图预设「' + presetRecord.name + '」关联的图片素材已缺失，原有气泡未受影响');
              nineSlicePresetSelect.value = '';
              return;
            }
          }

          if (typeof activeCropModalCleanup === 'function') {
            try { activeCropModalCleanup(); } catch (_) {}
            activeCropModalCleanup = null;
          }

          // 1. 仅更新当前表单中的九图异形气泡状态，绝不改动普通气泡、字体、背景、头像与自定义 CSS
          formNineSliceState = {
            nineSliceEnabled: !!snap.nineSliceEnabled,
            nineSliceActiveTab: formNineSliceState.nineSliceActiveTab || 'user',
            userBubbleAssetId: snap.userBubbleAssetId || '',
            userBubbleAssetName: snap.userBubbleAssetName || '',
            userBubbleAssetSize: snap.userBubbleAssetSize || 0,
            userBubbleAssetWidth: snap.userBubbleAssetWidth || 0,
            userBubbleAssetHeight: snap.userBubbleAssetHeight || 0,
            userBubbleOriginalAssetId: snap.userBubbleOriginalAssetId || snap.userBubbleAssetId || '',
            userBubbleOriginalWidth: snap.userBubbleOriginalWidth || snap.userBubbleAssetWidth || 0,
            userBubbleOriginalHeight: snap.userBubbleOriginalHeight || snap.userBubbleAssetHeight || 0,
            userBubbleCropRect: snap.userBubbleCropRect ? Object.assign({}, snap.userBubbleCropRect) : null,
            userBubbleSlice: snap.userBubbleSlice ? Object.assign({}, snap.userBubbleSlice) : null,
            userBubblePadding: snap.userBubblePadding ? Object.assign({}, snap.userBubblePadding) : null,
            aiBubbleAssetId: snap.aiBubbleAssetId || '',
            aiBubbleAssetName: snap.aiBubbleAssetName || '',
            aiBubbleAssetSize: snap.aiBubbleAssetSize || 0,
            aiBubbleAssetWidth: snap.aiBubbleAssetWidth || 0,
            aiBubbleAssetHeight: snap.aiBubbleAssetHeight || 0,
            aiBubbleOriginalAssetId: snap.aiBubbleOriginalAssetId || snap.aiBubbleAssetId || '',
            aiBubbleOriginalWidth: snap.aiBubbleOriginalWidth || snap.aiBubbleAssetWidth || 0,
            aiBubbleOriginalHeight: snap.aiBubbleOriginalHeight || snap.aiBubbleAssetHeight || 0,
            aiBubbleCropRect: snap.aiBubbleCropRect ? Object.assign({}, snap.aiBubbleCropRect) : null,
            aiBubbleSlice: snap.aiBubbleSlice ? Object.assign({}, snap.aiBubbleSlice) : null,
            aiBubblePadding: snap.aiBubblePadding ? Object.assign({}, snap.aiBubblePadding) : null
          };

          syncNineSliceManagementUI();
          syncAppearancePreviewStyles(getFormAppearanceConfig());

          // 2. 将九图配置独立复制到当前故事自己的 appearanceConfig 中（仅替换九图字段），与预设库解耦
          var prevAppCfg = storySession.appearanceConfig;
          var nextStoryAppCfg;
          if (S() && typeof S().applyDreamNineSlicePresetToAppearanceConfig === 'function') {
            nextStoryAppCfg = S().applyDreamNineSlicePresetToAppearanceConfig(prevAppCfg, snap);
          } else {
            var clonedBase = normalizeLocalDreamAppearanceConfig(prevAppCfg);
            clonedBase.nineSliceEnabled = formNineSliceState.nineSliceEnabled;
            clonedBase.userBubbleAssetId = formNineSliceState.userBubbleAssetId;
            clonedBase.userBubbleAssetName = formNineSliceState.userBubbleAssetName;
            clonedBase.userBubbleAssetSize = formNineSliceState.userBubbleAssetSize;
            clonedBase.userBubbleAssetWidth = formNineSliceState.userBubbleAssetWidth;
            clonedBase.userBubbleAssetHeight = formNineSliceState.userBubbleAssetHeight;
            clonedBase.userBubbleOriginalAssetId = formNineSliceState.userBubbleOriginalAssetId;
            clonedBase.userBubbleOriginalWidth = formNineSliceState.userBubbleOriginalWidth;
            clonedBase.userBubbleOriginalHeight = formNineSliceState.userBubbleOriginalHeight;
            clonedBase.userBubbleCropRect = formNineSliceState.userBubbleCropRect ? Object.assign({}, formNineSliceState.userBubbleCropRect) : null;
            clonedBase.userBubbleSlice = formNineSliceState.userBubbleSlice ? Object.assign({}, formNineSliceState.userBubbleSlice) : null;
            clonedBase.userBubblePadding = formNineSliceState.userBubblePadding ? Object.assign({}, formNineSliceState.userBubblePadding) : null;
            clonedBase.aiBubbleAssetId = formNineSliceState.aiBubbleAssetId;
            clonedBase.aiBubbleAssetName = formNineSliceState.aiBubbleAssetName;
            clonedBase.aiBubbleAssetSize = formNineSliceState.aiBubbleAssetSize;
            clonedBase.aiBubbleAssetWidth = formNineSliceState.aiBubbleAssetWidth;
            clonedBase.aiBubbleAssetHeight = formNineSliceState.aiBubbleAssetHeight;
            clonedBase.aiBubbleOriginalAssetId = formNineSliceState.aiBubbleOriginalAssetId;
            clonedBase.aiBubbleOriginalWidth = formNineSliceState.aiBubbleOriginalWidth;
            clonedBase.aiBubbleOriginalHeight = formNineSliceState.aiBubbleOriginalHeight;
            clonedBase.aiBubbleCropRect = formNineSliceState.aiBubbleCropRect ? Object.assign({}, formNineSliceState.aiBubbleCropRect) : null;
            clonedBase.aiBubbleSlice = formNineSliceState.aiBubbleSlice ? Object.assign({}, formNineSliceState.aiBubbleSlice) : null;
            clonedBase.aiBubblePadding = formNineSliceState.aiBubblePadding ? Object.assign({}, formNineSliceState.aiBubblePadding) : null;
            nextStoryAppCfg = normalizeLocalDreamAppearanceConfig(clonedBase);
          }

          storySession.appearanceConfig = nextStoryAppCfg;
          try {
            await persistDreamStorySession(storySession);
            committedUserBubbleAssetId = nextStoryAppCfg.userBubbleAssetId || '';
            committedUserBubbleOriginalAssetId = nextStoryAppCfg.userBubbleOriginalAssetId || committedUserBubbleAssetId || '';
            committedAiBubbleAssetId = nextStoryAppCfg.aiBubbleAssetId || '';
            committedAiBubbleOriginalAssetId = nextStoryAppCfg.aiBubbleOriginalAssetId || committedAiBubbleAssetId || '';
            await cleanupDiscardedTempBubbleAssets([
              committedUserBubbleAssetId,
              committedUserBubbleOriginalAssetId,
              committedAiBubbleAssetId,
              committedAiBubbleOriginalAssetId
            ]);
            notifyToast('已应用九图气泡预设「' + presetRecord.name + '」');
          } catch (applyErr) {
            storySession.appearanceConfig = prevAppCfg;
            notifyToast('应用九图气泡预设失败：' + ((applyErr && applyErr.message) || '未知错误'));
          }
        });
      }

      loadDreamNineSlicePresetLibrary('');

      // ===== 高级美化（自定义 CSS）独立预设库（跨故事共享，快照保存，仅覆盖 customCss） =====
      function extractCurrentCustomCssSnapshot() {
        var rawCss = customCssArea ? String(customCssArea.value || '') : '';
        if (S() && typeof S().normalizeDreamCssPresetConfig === 'function') {
          return String(S().normalizeDreamCssPresetConfig({ customCss: rawCss }).customCss || '');
        }
        return sanitizeDreamCustomCssText(rawCss);
      }

      function renderCssPresetSelectOptions(selectedId) {
        if (!cssPresetSelect) return;
        cssPresetSelect.innerHTML = '';
        var placeholderOpt = document.createElement('option');
        placeholderOpt.value = '';
        placeholderOpt.textContent = loadedCssPresets.length > 0
          ? '-- 选择已保存的 CSS 预设（' + loadedCssPresets.length + '）--'
          : '-- 暂无已保存的 CSS 预设 --';
        cssPresetSelect.appendChild(placeholderOpt);
        loadedCssPresets.forEach(function(preset) {
          if (!preset || !preset.id || !preset.name) return;
          var opt = document.createElement('option');
          opt.value = preset.id;
          opt.textContent = preset.name;
          cssPresetSelect.appendChild(opt);
        });
        cssPresetSelect.value = selectedId || '';
      }

      async function loadDreamCssPresetLibrary(selectedId) {
        if (!cssPresetSelect) return;
        try {
          var list = (S() && typeof S().listDreamCssPresets === 'function')
            ? await S().listDreamCssPresets()
            : [];
          if (!layer.isConnected) return;
          loadedCssPresets = Array.isArray(list) ? list : [];
          renderCssPresetSelectOptions(selectedId || '');
        } catch (err) {
          console.warn('[DreamCssPreset] 加载 CSS 预设失败:', err);
          if (!layer.isConnected) return;
          loadedCssPresets = [];
          renderCssPresetSelectOptions('');
        }
      }

      function openSaveCssPresetModal() {
        var rawAtOpen = customCssArea ? String(customCssArea.value || '') : '';
        if (!rawAtOpen.trim()) {
          notifyToast('当前自定义 CSS 为空，请先输入有效 CSS 后再保存预设');
          if (customCssArea) {
            try { customCssArea.focus(); } catch (_) {}
          }
          return;
        }
        // 在弹窗打开瞬间捕获独立不可变 CSS 快照，后续不直接引用编辑器内容
        var cssSnapshot = String(extractCurrentCustomCssSnapshot());
        if (!cssSnapshot) {
          notifyToast('当前自定义 CSS 内容无效或已被安全过滤为空，无法保存预设');
          if (customCssArea) {
            try { customCssArea.focus(); } catch (_) {}
          }
          return;
        }

        if (typeof activeCssPresetModalCleanup === 'function') {
          try { activeCssPresetModalCleanup(); } catch (_) {}
          activeCssPresetModalCleanup = null;
        }

        var lineCount = cssSnapshot.split('\n').length;
        var charCount = cssSnapshot.length;
        var previewSnippet = cssSnapshot.length > 360 ? (cssSnapshot.slice(0, 360) + '\n...') : cssSnapshot;

        var backdrop = document.createElement('div');
        backdrop.className = 'aiw-dream-bubble-preset-backdrop';
        backdrop.setAttribute('role', 'dialog');
        backdrop.setAttribute('aria-modal', 'true');
        backdrop.setAttribute('aria-label', '保存自定义 CSS 预设');

        backdrop.innerHTML =
          '<div class="aiw-dream-bubble-preset-modal">' +
            '<div class="aiw-dream-bubble-preset-modal-head">' +
              '<div class="aiw-dream-bubble-preset-modal-title"><i class="fa-solid fa-code"></i> 保存自定义 CSS 预设</div>' +
              '<button type="button" class="aiw-circle-btn" data-cp-action="close" aria-label="关闭" style="width:30px;height:30px;"><i class="fa-solid fa-xmark"></i></button>' +
            '</div>' +
            '<div class="aiw-dream-bubble-preset-modal-body">' +
              '<div class="aiw-dream-css-preset-summary">' +
                '<div class="aiw-dream-css-preset-meta">' +
                  '<span><i class="fa-regular fa-file-code"></i> 当前 CSS 快照预览</span>' +
                  '<span>' + lineCount + ' 行 · ' + charCount + ' 字符</span>' +
                '</div>' +
                '<pre class="aiw-dream-css-preset-code">' + escapeHtml(previewSnippet) + '</pre>' +
              '</div>' +
              '<div class="aiw-dream-bubble-preset-note">' +
                '<i class="fa-solid fa-circle-info"></i>' +
                '<span>仅保存自定义 CSS 文本独立快照，不影响字体、背景、头像、普通气泡与九图气泡</span>' +
              '</div>' +
              '<div class="aiw-field-group" style="margin-bottom:0;">' +
                '<label class="aiw-field-label" for="aiw-dream-css-preset-name-input">CSS 预设名称</label>' +
                '<input type="text" class="aiw-field-input" id="aiw-dream-css-preset-name-input" maxlength="40" placeholder="例如：暗夜星光边框、玻璃拟态排版、羊皮纸古风">' +
              '</div>' +
              '<div class="aiw-dream-bubble-preset-err" id="aiw-dream-css-preset-err" hidden></div>' +
            '</div>' +
            '<div class="aiw-dream-bubble-preset-modal-foot">' +
              '<button type="button" class="aiw-st-btn-secondary aiw-st-btn-sm" data-cp-action="cancel">取消</button>' +
              '<button type="button" class="aiw-st-btn-primary aiw-st-btn-sm" data-cp-action="confirm"><i class="fa-solid fa-check"></i> 确认保存</button>' +
            '</div>' +
          '</div>';

        document.body.appendChild(backdrop);

        var nameField = backdrop.querySelector('#aiw-dream-css-preset-name-input');
        var errBox = backdrop.querySelector('#aiw-dream-css-preset-err');
        var confirmBtn = backdrop.querySelector('[data-cp-action="confirm"]');
        var isSaving = false;

        function showModalError(msg) {
          if (!errBox) return;
          if (!msg) {
            errBox.hidden = true;
            errBox.textContent = '';
            return;
          }
          errBox.hidden = false;
          errBox.textContent = msg;
        }

        function handleKeyDown(ev) {
          if (ev.key === 'Escape') {
            ev.preventDefault();
            closeModal();
          } else if (ev.key === 'Enter' && document.activeElement === nameField) {
            ev.preventDefault();
            handleConfirmSave();
          }
        }

        function closeModal() {
          document.removeEventListener('keydown', handleKeyDown);
          if (backdrop.parentNode) backdrop.remove();
          if (activeCssPresetModalCleanup === closeModal) {
            activeCssPresetModalCleanup = null;
          }
        }
        activeCssPresetModalCleanup = closeModal;
        document.addEventListener('keydown', handleKeyDown);

        async function handleConfirmSave() {
          if (isSaving) return;
          var presetName = nameField ? String(nameField.value || '').trim() : '';
          if (!presetName) {
            showModalError('请输入 CSS 预设名称');
            if (nameField) nameField.focus();
            return;
          }
          var nameLower = presetName.toLowerCase();
          var dupHit = loadedCssPresets.find(function(item) {
            return item && String(item.name || '').trim().toLowerCase() === nameLower;
          });
          if (dupHit) {
            showModalError('已存在同名 CSS 预设「' + presetName + '」，请更换名称');
            if (nameField) {
              nameField.focus();
              try { nameField.select(); } catch (_) {}
            }
            return;
          }
          if (!S() || typeof S().saveDreamCssPreset !== 'function') {
            showModalError('存储模块未就绪，无法保存 CSS 预设');
            return;
          }
          isSaving = true;
          showModalError('');
          if (confirmBtn) confirmBtn.disabled = true;
          try {
            var savedRecord = await S().saveDreamCssPreset({
              name: presetName,
              customCss: cssSnapshot
            });
            closeModal();
            await loadDreamCssPresetLibrary(savedRecord.id);
            notifyToast('已保存 CSS 预设「' + savedRecord.name + '」');
          } catch (savePresetErr) {
            showModalError(String((savePresetErr && savePresetErr.message) || '保存 CSS 预设失败，请重试'));
            if (nameField) nameField.focus();
          } finally {
            isSaving = false;
            if (confirmBtn) confirmBtn.disabled = false;
          }
        }

        backdrop.addEventListener('click', function(ev) {
          if (ev.target === backdrop) {
            closeModal();
          }
        });
        backdrop.querySelectorAll('[data-cp-action]').forEach(function(btn) {
          btn.addEventListener('click', function() {
            var act = btn.getAttribute('data-cp-action');
            if (act === 'close' || act === 'cancel') {
              closeModal();
            } else if (act === 'confirm') {
              handleConfirmSave();
            }
          });
        });

        if (nameField) {
          setTimeout(function() {
            try { nameField.focus(); } catch (_) {}
          }, 0);
        }
      }

      async function applySelectedCssPreset(selectedId) {
        var pid = String(selectedId || '').trim();
        if (!pid) {
          notifyToast('请先在下拉列表中选择一个 CSS 预设');
          if (cssPresetSelect) {
            try { cssPresetSelect.focus(); } catch (_) {}
          }
          return;
        }

        var presetRecord = null;
        if (S() && typeof S().getDreamCssPreset === 'function') {
          try {
            presetRecord = await S().getDreamCssPreset(pid);
          } catch (_) {}
        }
        if (!presetRecord) {
          var localHit = loadedCssPresets.find(function(item) { return item && item.id === pid; });
          presetRecord = localHit ? JSON.parse(JSON.stringify(localHit)) : null;
        }
        if (!presetRecord || !presetRecord.config || !String(presetRecord.config.customCss || '').trim()) {
          notifyToast('未找到对应的 CSS 预设数据');
          if (cssPresetSelect) cssPresetSelect.value = '';
          return;
        }

        var snap = (S() && typeof S().normalizeDreamCssPresetConfig === 'function')
          ? S().normalizeDreamCssPresetConfig(presetRecord.config)
          : { customCss: sanitizeDreamCustomCssText(presetRecord.config.customCss) };

        if (!snap.customCss) {
          notifyToast('该 CSS 预设内容无效，原有样式未受影响');
          if (cssPresetSelect) cssPresetSelect.value = '';
          return;
        }

        // 1. 仅更新当前故事的自定义 CSS 编辑器，绝不改动字体、背景、头像、普通气泡与九图气泡
        if (customCssArea) {
          customCssArea.value = String(snap.customCss);
        }
        syncAppearancePreviewStyles(getFormAppearanceConfig());

        // 2. 将 CSS 文本独立复制到当前故事自己的 appearanceConfig 中（仅替换 customCss），与预设库完全解耦
        var prevAppCfg = storySession.appearanceConfig;
        var nextStoryAppCfg;
        if (S() && typeof S().applyDreamCssPresetToAppearanceConfig === 'function') {
          nextStoryAppCfg = S().applyDreamCssPresetToAppearanceConfig(prevAppCfg, snap);
        } else {
          var clonedBase = normalizeLocalDreamAppearanceConfig(prevAppCfg);
          clonedBase.customCss = String(snap.customCss);
          nextStoryAppCfg = normalizeLocalDreamAppearanceConfig(clonedBase);
        }

        storySession.appearanceConfig = nextStoryAppCfg;
        try {
          await persistDreamStorySession(storySession);
          if (cssPresetSelect) cssPresetSelect.value = pid;
          notifyToast('已应用 CSS 预设「' + presetRecord.name + '」到当前故事');
        } catch (applyErr) {
          storySession.appearanceConfig = prevAppCfg;
          notifyToast('应用 CSS 预设失败：' + ((applyErr && applyErr.message) || '未知错误'));
        }
      }

      if (cssPresetSaveBtn) {
        cssPresetSaveBtn.addEventListener('click', function() {
          openSaveCssPresetModal();
        });
      }

      if (cssPresetApplyBtn) {
        cssPresetApplyBtn.addEventListener('click', function() {
          applySelectedCssPreset(cssPresetSelect ? cssPresetSelect.value : '');
        });
      }

      if (cssPresetSelect) {
        cssPresetSelect.addEventListener('change', function() {
          var selectedId = String(cssPresetSelect.value || '').trim();
          if (!selectedId) return;
          applySelectedCssPreset(selectedId);
        });
      }

      loadDreamCssPresetLibrary('');

      // ===== 整体主题方案独立预设库（跨故事共享，保存六个美化分区完整快照与资源引用；本次仅包含保存与列表） =====
      function extractCurrentFullThemeSnapshotBundle() {
        var formCfg = getFormAppearanceConfig();
        var baseStoryNorm = normalizeLocalDreamAppearanceConfig(storySession.appearanceConfig);
        var rawBgUrl = (!formBgAssetState.backgroundImageAssetId && bgImgInput)
          ? String(bgImgInput.value || '').trim()
          : '';
        var legacyBgDataUrl = rawBgUrl.indexOf('data:image/') === 0 ? rawBgUrl : '';

        var combinedRaw = Object.assign({}, formCfg, {
          textColor: formCfg.textColor || baseStoryNorm.textColor || '',
          fontWeight: baseStoryNorm.fontWeight || formCfg.fontWeight || '400',
          lineHeight: baseStoryNorm.lineHeight || formCfg.lineHeight || '1.65',
          backgroundImageSourceType: formBgAssetState.backgroundImageAssetId
            ? 'upload'
            : (/^https?:\/\//i.test(rawBgUrl) ? 'url' : ''),
          backgroundImageAssetId: formBgAssetState.backgroundImageAssetId || '',
          backgroundImageName: formBgAssetState.backgroundImageAssetId
            ? (formBgAssetState.backgroundImageName || '本地背景图片')
            : '',
          backgroundImageUrl: (!formBgAssetState.backgroundImageAssetId && /^https?:\/\//i.test(rawBgUrl)) ? rawBgUrl : ''
        });

        var sectionsSnapshot = (S() && typeof S().normalizeDreamThemePresetSections === 'function')
          ? S().normalizeDreamThemePresetSections(combinedRaw)
          : {
              font: {
                fontSourceType: combinedRaw.fontSourceType || '',
                fontName: combinedRaw.fontName || '',
                fontAssetId: combinedRaw.fontAssetId || '',
                fontUrl: combinedRaw.fontUrl || '',
                fontFormat: combinedRaw.fontFormat || '',
                fontFamily: combinedRaw.fontFamily || '',
                fontSize: combinedRaw.fontSize || '',
                fontWeight: combinedRaw.fontWeight || '400',
                lineHeight: combinedRaw.lineHeight || '1.65',
                textColor: combinedRaw.textColor || '',
                messageSpacing: combinedRaw.messageSpacing || '14px'
              },
              background: {
                backgroundColor: combinedRaw.backgroundColor || '',
                backgroundImageSourceType: combinedRaw.backgroundImageSourceType || '',
                backgroundImageAssetId: combinedRaw.backgroundImageAssetId || '',
                backgroundImageName: combinedRaw.backgroundImageName || '',
                backgroundImageUrl: combinedRaw.backgroundImageUrl || '',
                bgOpacity: combinedRaw.bgOpacity,
                bgDisplayMode: combinedRaw.bgDisplayMode || 'cover'
              },
              avatar: {
                showAvatars: !!combinedRaw.showAvatars,
                avatarShape: combinedRaw.avatarShape || 'circle',
                avatarSize: combinedRaw.avatarSize || '36px',
                showStatusBar: combinedRaw.showStatusBar !== false,
                showInfoCard: combinedRaw.showInfoCard !== false,
                userAvatarSourceType: combinedRaw.userAvatarSourceType || '',
                userAvatarAssetId: combinedRaw.userAvatarAssetId || '',
                userAvatarUrl: combinedRaw.userAvatarUrl || '',
                userAvatarName: combinedRaw.userAvatarName || '',
                aiAvatarSourceType: combinedRaw.aiAvatarSourceType || '',
                aiAvatarAssetId: combinedRaw.aiAvatarAssetId || '',
                aiAvatarUrl: combinedRaw.aiAvatarUrl || '',
                aiAvatarName: combinedRaw.aiAvatarName || ''
              },
              bubble: {
                userBubbleColor: combinedRaw.userBubbleColor || '',
                userTextColor: combinedRaw.userTextColor || '',
                aiBubbleColor: combinedRaw.aiBubbleColor || '',
                aiTextColor: combinedRaw.aiTextColor || '',
                bubbleRadius: combinedRaw.bubbleRadius || '14px',
                bubbleShape: combinedRaw.bubbleShape || 'tail',
                bubblePadding: combinedRaw.bubblePadding || '12px 15px',
                bubbleMaxWidth: combinedRaw.bubbleMaxWidth || '86%'
              },
              nineSlice: {
                nineSliceEnabled: !!combinedRaw.nineSliceEnabled,
                nineSliceActiveTab: combinedRaw.nineSliceActiveTab || 'user',
                userBubbleAssetId: combinedRaw.userBubbleAssetId || '',
                userBubbleAssetName: combinedRaw.userBubbleAssetName || '',
                userBubbleAssetSize: combinedRaw.userBubbleAssetSize || 0,
                userBubbleAssetWidth: combinedRaw.userBubbleAssetWidth || 0,
                userBubbleAssetHeight: combinedRaw.userBubbleAssetHeight || 0,
                userBubbleOriginalAssetId: combinedRaw.userBubbleOriginalAssetId || '',
                userBubbleOriginalWidth: combinedRaw.userBubbleOriginalWidth || 0,
                userBubbleOriginalHeight: combinedRaw.userBubbleOriginalHeight || 0,
                userBubbleCropRect: combinedRaw.userBubbleCropRect ? Object.assign({}, combinedRaw.userBubbleCropRect) : null,
                userBubbleSlice: combinedRaw.userBubbleSlice ? Object.assign({}, combinedRaw.userBubbleSlice) : null,
                userBubblePadding: combinedRaw.userBubblePadding ? Object.assign({}, combinedRaw.userBubblePadding) : null,
                aiBubbleAssetId: combinedRaw.aiBubbleAssetId || '',
                aiBubbleAssetName: combinedRaw.aiBubbleAssetName || '',
                aiBubbleAssetSize: combinedRaw.aiBubbleAssetSize || 0,
                aiBubbleAssetWidth: combinedRaw.aiBubbleAssetWidth || 0,
                aiBubbleAssetHeight: combinedRaw.aiBubbleAssetHeight || 0,
                aiBubbleOriginalAssetId: combinedRaw.aiBubbleOriginalAssetId || '',
                aiBubbleOriginalWidth: combinedRaw.aiBubbleOriginalWidth || 0,
                aiBubbleOriginalHeight: combinedRaw.aiBubbleOriginalHeight || 0,
                aiBubbleCropRect: combinedRaw.aiBubbleCropRect ? Object.assign({}, combinedRaw.aiBubbleCropRect) : null,
                aiBubbleSlice: combinedRaw.aiBubbleSlice ? Object.assign({}, combinedRaw.aiBubbleSlice) : null,
                aiBubblePadding: combinedRaw.aiBubblePadding ? Object.assign({}, combinedRaw.aiBubblePadding) : null
              },
              customCss: {
                customCss: combinedRaw.customCss || ''
              }
            };

        return {
          sections: JSON.parse(JSON.stringify(sectionsSnapshot)),
          legacyBgDataUrl: legacyBgDataUrl
        };
      }

      function renderFullThemePresetSelectOptions(selectedId) {
        if (!fullThemePresetSelect) return;
        fullThemePresetSelect.innerHTML = '';
        var placeholderOpt = document.createElement('option');
        placeholderOpt.value = '';
        placeholderOpt.textContent = loadedFullThemePresets.length > 0
          ? '-- 已保存的整体主题（' + loadedFullThemePresets.length + '）--'
          : '-- 暂无已保存的整体主题 --';
        fullThemePresetSelect.appendChild(placeholderOpt);
        loadedFullThemePresets.forEach(function(preset) {
          if (!preset || !preset.id || !preset.name) return;
          var opt = document.createElement('option');
          opt.value = preset.id;
          opt.textContent = preset.name;
          fullThemePresetSelect.appendChild(opt);
        });
        fullThemePresetSelect.value = selectedId || '';
      }

      async function loadDreamFullThemePresetLibrary(selectedId) {
        if (!fullThemePresetSelect) return;
        try {
          var list = (S() && typeof S().listDreamThemePresets === 'function')
            ? await S().listDreamThemePresets()
            : [];
          if (!layer.isConnected) return;
          loadedFullThemePresets = Array.isArray(list) ? list : [];
          renderFullThemePresetSelectOptions(selectedId || '');
        } catch (err) {
          console.warn('[DreamFullThemePreset] 加载整体主题列表失败:', err);
          if (!layer.isConnected) return;
          loadedFullThemePresets = [];
          renderFullThemePresetSelectOptions('');
        }
      }

      function openSaveFullThemePresetModal() {
        // 在命名弹窗打开瞬间捕获六个分区的独立不可变快照
        var bundle = extractCurrentFullThemeSnapshotBundle();
        var sectionsSnap = bundle.sections;
        var legacyBgDataUrl = bundle.legacyBgDataUrl;

        if (typeof activeFullThemePresetModalCleanup === 'function') {
          try { activeFullThemePresetModalCleanup(); } catch (_) {}
          activeFullThemePresetModalCleanup = null;
        }

        var fontSec = sectionsSnap.font || {};
        var bgSec = sectionsSnap.background || {};
        var avatarSec = sectionsSnap.avatar || {};
        var bubbleSec = sectionsSnap.bubble || {};
        var nsSec = sectionsSnap.nineSlice || {};
        var cssSec = sectionsSnap.customCss || {};

        var fontSummary = fontSec.fontSourceType === 'upload'
          ? ('本地字体：' + (fontSec.fontName || '已上传'))
          : (fontSec.fontSourceType === 'url'
            ? ('远程字体：' + (fontSec.fontName || 'URL 字体'))
            : '默认系统字体');
        if (fontSec.fontSize) fontSummary += ' · ' + fontSec.fontSize;

        var bgSummary = bgSec.backgroundImageSourceType === 'upload'
          ? ('本地图片：' + (bgSec.backgroundImageName || '背景图'))
          : (bgSec.backgroundImageSourceType === 'url'
            ? '远程背景图 URL'
            : (legacyBgDataUrl ? '本地背景图（将自动转存至资源库）' : (bgSec.backgroundColor ? ('纯色 ' + bgSec.backgroundColor) : '默认背景')));

        var avaParts = [];
        avaParts.push(avatarSec.showAvatars ? '已开启' : '未开启');
        if (avatarSec.userAvatarSourceType === 'upload') avaParts.push('用户本地图');
        else if (avatarSec.userAvatarSourceType === 'url') avaParts.push('用户 URL');
        if (avatarSec.aiAvatarSourceType === 'upload') avaParts.push('AI 本地图');
        else if (avatarSec.aiAvatarSourceType === 'url') avaParts.push('AI URL');
        var avatarSummary = avaParts.join(' · ');

        var bubbleSummary = '圆角 ' + (bubbleSec.bubbleRadius || '14px') +
          (bubbleSec.userBubbleColor ? (' · 用户 ' + bubbleSec.userBubbleColor) : '') +
          (bubbleSec.aiBubbleColor ? (' · AI ' + bubbleSec.aiBubbleColor) : '');

        var nsParts = [];
        nsParts.push(nsSec.nineSliceEnabled ? '已启用' : '未启用');
        if (nsSec.userBubbleAssetId) nsParts.push('含用户九图');
        if (nsSec.aiBubbleAssetId) nsParts.push('含 AI 九图');
        var nineSliceSummary = nsParts.join(' · ');

        var cssLen = String(cssSec.customCss || '').length;
        var cssSummary = cssLen > 0 ? ('已配置（' + cssLen + ' 字符）') : '无自定义 CSS';

        var backdrop = document.createElement('div');
        backdrop.className = 'aiw-dream-bubble-preset-backdrop';
        backdrop.setAttribute('role', 'dialog');
        backdrop.setAttribute('aria-modal', 'true');
        backdrop.setAttribute('aria-label', '保存整体主题方案');

        backdrop.innerHTML =
          '<div class="aiw-dream-bubble-preset-modal aiw-dream-full-theme-modal">' +
            '<div class="aiw-dream-bubble-preset-modal-head">' +
              '<div class="aiw-dream-bubble-preset-modal-title"><i class="fa-solid fa-layer-group"></i> 保存当前整体主题</div>' +
              '<button type="button" class="aiw-circle-btn" data-ftp-action="close" aria-label="关闭" style="width:30px;height:30px;"><i class="fa-solid fa-xmark"></i></button>' +
            '</div>' +
            '<div class="aiw-dream-bubble-preset-modal-body">' +
              '<div class="aiw-dream-full-theme-summary">' +
                '<div class="aiw-dream-full-theme-summary-title"><i class="fa-solid fa-cubes"></i> 本次将保存六个美化分区的完整独立快照</div>' +
                '<div class="aiw-dream-full-theme-summary-grid">' +
                  '<div class="aiw-dream-full-theme-summary-item"><span class="aiw-dream-full-theme-summary-k">1. 字体</span><span class="aiw-dream-full-theme-summary-v">' + escapeHtml(fontSummary) + '</span></div>' +
                  '<div class="aiw-dream-full-theme-summary-item"><span class="aiw-dream-full-theme-summary-k">2. 背景</span><span class="aiw-dream-full-theme-summary-v">' + escapeHtml(bgSummary) + '</span></div>' +
                  '<div class="aiw-dream-full-theme-summary-item"><span class="aiw-dream-full-theme-summary-k">3. 头像</span><span class="aiw-dream-full-theme-summary-v">' + escapeHtml(avatarSummary) + '</span></div>' +
                  '<div class="aiw-dream-full-theme-summary-item"><span class="aiw-dream-full-theme-summary-k">4. 普通消息气泡</span><span class="aiw-dream-full-theme-summary-v">' + escapeHtml(bubbleSummary) + '</span></div>' +
                  '<div class="aiw-dream-full-theme-summary-item"><span class="aiw-dream-full-theme-summary-k">5. 九图异形气泡</span><span class="aiw-dream-full-theme-summary-v">' + escapeHtml(nineSliceSummary) + '</span></div>' +
                  '<div class="aiw-dream-full-theme-summary-item"><span class="aiw-dream-full-theme-summary-k">6. 高级美化 CSS</span><span class="aiw-dream-full-theme-summary-v">' + escapeHtml(cssSummary) + '</span></div>' +
                '</div>' +
              '</div>' +
              '<div class="aiw-dream-bubble-preset-meta">' +
                '<span>快照与当前故事解耦并跨故事共享；关联的图片与本地字体保留在 IndexedDB 资源库中受引用保护</span>' +
              '</div>' +
              '<div class="aiw-dream-app-field">' +
                '<label class="aiw-field-label" for="aiw-dream-full-theme-preset-name-input">整体主题名称</label>' +
                '<input type="text" class="aiw-field-input" id="aiw-dream-full-theme-preset-name-input" maxlength="40" placeholder="例如：暗夜古风酒馆、樱花恋歌、极简星河">' +
              '</div>' +
              '<div class="aiw-dream-bubble-preset-error" data-ftp-error hidden></div>' +
            '</div>' +
            '<div class="aiw-dream-bubble-preset-modal-foot">' +
              '<button type="button" class="aiw-st-btn-secondary aiw-st-btn-sm" data-ftp-action="cancel">取消</button>' +
              '<button type="button" class="aiw-st-btn-primary aiw-st-btn-sm" data-ftp-action="confirm"><i class="fa-solid fa-check"></i> 确认保存</button>' +
            '</div>' +
          '</div>';

        layer.appendChild(backdrop);

        var nameField = backdrop.querySelector('#aiw-dream-full-theme-preset-name-input');
        var errBox = backdrop.querySelector('[data-ftp-error]');
        var confirmBtn = backdrop.querySelector('[data-ftp-action="confirm"]');
        var isSaving = false;

        function showModalError(msg) {
          if (!errBox) return;
          if (!msg) {
            errBox.hidden = true;
            errBox.textContent = '';
            return;
          }
          errBox.hidden = false;
          errBox.textContent = msg;
        }

        function handleKeyDown(ev) {
          if (ev.key === 'Escape') {
            ev.preventDefault();
            closeModal();
          } else if (ev.key === 'Enter' && document.activeElement === nameField) {
            ev.preventDefault();
            handleConfirmSave();
          }
        }

        function closeModal() {
          document.removeEventListener('keydown', handleKeyDown);
          if (backdrop.parentNode) backdrop.remove();
          if (activeFullThemePresetModalCleanup === closeModal) {
            activeFullThemePresetModalCleanup = null;
          }
        }
        activeFullThemePresetModalCleanup = closeModal;
        document.addEventListener('keydown', handleKeyDown);

        async function handleConfirmSave() {
          if (isSaving) return;
          var themeName = nameField ? String(nameField.value || '').trim() : '';
          if (!themeName) {
            showModalError('请输入整体主题名称');
            if (nameField) nameField.focus();
            return;
          }
          var nameLower = themeName.toLowerCase();
          var dupHit = loadedFullThemePresets.find(function(item) {
            return item && String(item.name || '').trim().toLowerCase() === nameLower;
          });
          if (dupHit) {
            showModalError('已存在同名整体主题「' + themeName + '」，请更换其他名称（不允许静默覆盖）');
            if (nameField) {
              nameField.focus();
              try { nameField.select(); } catch (_) {}
            }
            return;
          }
          if (!S() || typeof S().saveDreamThemePreset !== 'function') {
            showModalError('存储模块未就绪，无法保存整体主题');
            return;
          }
          isSaving = true;
          showModalError('');
          if (confirmBtn) confirmBtn.disabled = true;
          try {
            var sectionsToSave = JSON.parse(JSON.stringify(sectionsSnap));
            // 兼容旧版直接保存在 backgroundImage 中的本地 data:image/...：自动转存至 IndexedDB 资源库
            if (legacyBgDataUrl && typeof S().saveDreamBgAsset === 'function') {
              var savedLegacyBg = await S().saveDreamBgAsset({
                storyId: storySession.id,
                fileName: themeName + '.png',
                mimeType: 'image/png',
                size: legacyBgDataUrl.length,
                dataUrl: legacyBgDataUrl
              });
              _dreamBgRuntimeCache[savedLegacyBg.id] = {
                id: savedLegacyBg.id,
                fileName: savedLegacyBg.fileName,
                mimeType: savedLegacyBg.mimeType,
                dataUrl: savedLegacyBg.dataUrl
              };
              sectionsToSave.background.backgroundImageSourceType = 'upload';
              sectionsToSave.background.backgroundImageAssetId = savedLegacyBg.id;
              sectionsToSave.background.backgroundImageName = savedLegacyBg.fileName;
              sectionsToSave.background.backgroundImageUrl = '';
            }
            var savedRecord = await S().saveDreamThemePreset({
              name: themeName,
              sections: sectionsToSave
            });
            closeModal();
            await loadDreamFullThemePresetLibrary(savedRecord.id);
            notifyToast('已保存整体主题「' + savedRecord.name + '」');
          } catch (saveThemeErr) {
            showModalError(String((saveThemeErr && saveThemeErr.message) || '保存整体主题失败，请重试'));
            if (nameField) {
              nameField.focus();
              try { nameField.select(); } catch (_) {}
            }
          } finally {
            isSaving = false;
            if (confirmBtn) confirmBtn.disabled = false;
          }
        }

        backdrop.addEventListener('click', function(ev) {
          if (ev.target === backdrop) {
            closeModal();
          }
        });
        backdrop.querySelectorAll('[data-ftp-action]').forEach(function(btn) {
          btn.addEventListener('click', function() {
            var act = btn.getAttribute('data-ftp-action');
            if (act === 'close' || act === 'cancel') {
              closeModal();
            } else if (act === 'confirm') {
              handleConfirmSave();
            }
          });
        });

        if (nameField) {
          setTimeout(function() {
            try { nameField.focus(); } catch (_) {}
          }, 0);
        }
      }

      if (fullThemePresetSaveBtn) {
        fullThemePresetSaveBtn.addEventListener('click', function() {
          openSaveFullThemePresetModal();
        });
      }

      loadDreamFullThemePresetLibrary('');

      // 一、上传本地字体文件
      if (fontUploadBtn && fontFileInput) {
        fontUploadBtn.addEventListener('click', function() {
          fontFileInput.click();
        });

        fontFileInput.addEventListener('change', async function() {
          var file = fontFileInput.files && fontFileInput.files[0];
          fontFileInput.value = '';
          if (!file) return;

          var rawName = String(file.name || '').trim();
          if (!/\.(ttf|otf|woff|woff2)$/i.test(rawName)) {
            var extErr = '不支持的字体格式：请选择 TTF、OTF、WOFF 或 WOFF2 格式的字体文件。';
            setFontFeedbackMessage('error', extErr);
            notifyToast(extErr);
            return;
          }

          setFontFeedbackMessage('loading', '正在读取并验证本地字体文件「' + rawName + '」...');
          try {
            var arrayBuffer = await file.arrayBuffer();
            var formatInfo = detectDreamFontFormatFromMeta(rawName, arrayBuffer);
            if (!formatInfo) {
              throw new Error('文件头签名校验失败：该文件不是有效的 TTF、OTF、WOFF 或 WOFF2 字体文件。');
            }

            var familyName = 'AiwDreamFont_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7);
            try {
              await registerBrowserFontFace(familyName, arrayBuffer, formatInfo.format);
            } catch (parseErr) {
              throw new Error('字体文件解析失败：请确认字体文件未损坏且格式受浏览器支持。');
            }

            var dataUrl = await readFileAsDataUrl(file);
            if (!dataUrl) {
              throw new Error('字体文件转换持久化数据失败。');
            }

            var savedAsset;
            if (S() && typeof S().saveDreamFontAsset === 'function') {
              savedAsset = await S().saveDreamFontAsset({
                storyId: storySession.id,
                fontName: rawName,
                familyName: familyName,
                format: formatInfo.format,
                mimeType: formatInfo.mimeType,
                size: file.size,
                dataUrl: dataUrl
              });
            } else {
              var fallbackId = 'dream_font_' + Date.now();
              savedAsset = {
                id: fallbackId,
                storyId: storySession.id,
                fontName: rawName,
                familyName: familyName,
                format: formatInfo.format,
                mimeType: formatInfo.mimeType,
                size: file.size,
                dataUrl: dataUrl
              };
            }

            _dreamFontRuntimeCache[savedAsset.id] = {
              id: savedAsset.id,
              fontName: rawName,
              familyName: familyName,
              format: formatInfo.format,
              dataUrl: dataUrl
            };
            uncommittedFontAssetIds.push(savedAsset.id);
            await cleanupDiscardedTempFontAssets(savedAsset.id);

            formFontState = {
              fontSourceType: 'upload',
              fontName: rawName,
              fontAssetId: savedAsset.id,
              fontUrl: '',
              fontFormat: formatInfo.format,
              fontFamily: '"' + familyName + '", system-ui, sans-serif'
            };
            if (fontPresetSelect) fontPresetSelect.value = '';

            syncFontManagementUI();
            syncAppearancePreviewStyles(getFormAppearanceConfig());
            setFontFeedbackMessage('success', '已成功导入本地字体「' + rawName + '」（' + formatInfo.ext.toUpperCase() + '），已在上方预览生效，点击底部保存后应用到当前故事。');
            notifyToast('已导入字体「' + rawName + '」');
          } catch (uploadErr) {
            var errMsg = String((uploadErr && uploadErr.message) || '字体文件读取失败');
            setFontFeedbackMessage('error', errMsg);
            notifyToast(errMsg);
          }
        });
      }

      // 二、通过 URL 导入远程字体
      if (fontUrlBtn && fontUrlInput) {
        fontUrlBtn.addEventListener('click', async function() {
          var rawUrl = String(fontUrlInput.value || '').trim();
          if (!rawUrl) {
            var emptyErr = '请先输入字体文件的直接访问 URL 地址。';
            setFontFeedbackMessage('error', emptyErr);
            notifyToast(emptyErr);
            return;
          }

          var urlObj;
          try {
            urlObj = new URL(rawUrl);
          } catch (_) {
            var syntaxErr = 'URL 格式无效，请输入完整的 http:// 或 https:// 字体文件直链。';
            setFontFeedbackMessage('error', syntaxErr);
            notifyToast(syntaxErr);
            return;
          }

          if (urlObj.protocol !== 'http:' && urlObj.protocol !== 'https:') {
            var protoErr = '仅支持 http:// 或 https:// 协议的远程字体 URL。';
            setFontFeedbackMessage('error', protoErr);
            notifyToast(protoErr);
            return;
          }

          var pathname = urlObj.pathname || '';
          var pathExtMatch = pathname.match(/\.([a-zA-Z0-9]+)$/);
          if (pathExtMatch && !/^(ttf|otf|woff|woff2)$/i.test(pathExtMatch[1])) {
            var unsupportedUrlExtErr = '不支持的字体格式（.' + pathExtMatch[1] + '）：仅支持 TTF、OTF、WOFF、WOFF2 字体直链。';
            setFontFeedbackMessage('error', unsupportedUrlExtErr);
            notifyToast(unsupportedUrlExtErr);
            return;
          }

          fontUrlBtn.disabled = true;
          setFontFeedbackMessage('loading', '正在检查字体 URL 可访问性、跨域权限与文件格式...');

          try {
            var response;
            try {
              response = await fetch(rawUrl, { method: 'GET', mode: 'cors' });
            } catch (networkOrCorsErr) {
              throw new Error('加载失败：该字体 URL 无法访问或存在跨域（CORS）限制，浏览器无法加载该远程字体。');
            }

            if (!response.ok) {
              throw new Error('加载失败：远程服务器返回 HTTP ' + response.status + '，请检查字体链接是否有效。');
            }

            var buffer = await response.arrayBuffer();
            if (!buffer || buffer.byteLength < 4) {
              throw new Error('加载失败：远程地址返回的文件内容为空或无效。');
            }

            var detectedInfo = detectDreamFontFormatFromMeta(pathname, buffer);
            if (!detectedInfo) {
              throw new Error('加载失败：该 URL 返回的内容不是受支持的 TTF、OTF、WOFF 或 WOFF2 字体文件。');
            }

            var urlFamilyName = getDreamUrlFontFamilyName(rawUrl);
            try {
              await registerBrowserFontFace(urlFamilyName, rawUrl, detectedInfo.format);
            } catch (fontLoadErr) {
              throw new Error('加载失败：CSS @font-face 无法解析或渲染该远程字体，请检查文件是否完整或存在跨域限制。');
            }

            await cleanupDiscardedTempFontAssets('');

            var rawFileName = decodeURIComponent((pathname.split('/').pop() || '').trim());
            var displayUrlFontName = rawFileName || (urlObj.hostname + ' 远程字体');

            formFontState = {
              fontSourceType: 'url',
              fontName: displayUrlFontName,
              fontAssetId: '',
              fontUrl: rawUrl,
              fontFormat: detectedInfo.format,
              fontFamily: '"' + urlFamilyName + '", system-ui, sans-serif'
            };
            if (fontPresetSelect) fontPresetSelect.value = '';

            syncFontManagementUI();
            syncAppearancePreviewStyles(getFormAppearanceConfig());
            setFontFeedbackMessage('success', '已成功验证并导入远程字体「' + displayUrlFontName + '」（' + detectedInfo.ext.toUpperCase() + '），已在上方预览生效，点击底部保存后应用到当前故事。');
            notifyToast('已导入远程字体「' + displayUrlFontName + '」');
          } catch (urlImportErr) {
            var urlErrMsg = String((urlImportErr && urlImportErr.message) || '远程字体导入失败');
            setFontFeedbackMessage('error', urlErrMsg);
            notifyToast(urlErrMsg);
          } finally {
            fontUrlBtn.disabled = false;
          }
        });
      }

      // 四、移除字体 / 恢复默认字体
      if (fontClearBtn) {
        fontClearBtn.addEventListener('click', async function() {
          var hadCustomFont = !!(formFontState.fontSourceType || formFontState.fontAssetId || formFontState.fontUrl || formFontState.fontFamily);
          await cleanupDiscardedTempFontAssets('');
          formFontState = {
            fontSourceType: '',
            fontName: '',
            fontAssetId: '',
            fontUrl: '',
            fontFormat: '',
            fontFamily: ''
          };
          if (fontUrlInput) fontUrlInput.value = '';
          if (fontPresetSelect) fontPresetSelect.value = '';
          syncFontManagementUI();
          syncAppearancePreviewStyles(getFormAppearanceConfig());
          if (hadCustomFont) {
            setFontFeedbackMessage('success', '已移除自定义字体并恢复默认系统字体，点击底部保存后永久生效。');
            notifyToast('已恢复默认系统字体预览');
          } else {
            setFontFeedbackMessage('', '');
            notifyToast('当前已是默认系统字体');
          }
        });
      }

      // 颜色选择器与对应的文本输入框双向同步，并立即刷新上方聊天预览
      var ordinaryBubbleFieldIds = {
        'aiw-dream-app-bubble-bg-user': true,
        'aiw-dream-app-bubble-col-user': true,
        'aiw-dream-app-bubble-bg-asst': true,
        'aiw-dream-app-bubble-col-asst': true,
        'aiw-dream-app-bubble-radius': true
      };
      var bgFieldIds = {
        'aiw-dream-app-bg-color': true,
        'aiw-dream-app-bg-img': true,
        'aiw-dream-app-bg-op': true
      };
      var avatarFieldIds = {
        'aiw-dream-app-show-avatars': true,
        'aiw-dream-app-avatar-shape': true,
        'aiw-dream-app-avatar-size': true
      };
      colorPickers.forEach(function(pickerEl) {
        var handleColorPick = function() {
          var targetId = pickerEl.getAttribute('data-dream-color-picker-for');
          var textEl = targetId ? layer.querySelector('#' + targetId) : null;
          if (textEl) {
            textEl.value = pickerEl.value;
          }
          if (bubblePresetSelect && targetId && ordinaryBubbleFieldIds[targetId]) {
            bubblePresetSelect.value = '';
          }
          if (bgPresetSelect && targetId && bgFieldIds[targetId]) {
            bgPresetSelect.value = '';
          }
          syncColorSwatchesAndPresetCards();
          syncAppearancePreviewStyles(getFormAppearanceConfig());
        };
        pickerEl.addEventListener('input', handleColorPick);
        pickerEl.addEventListener('change', handleColorPick);
      });

      // 修改「显示聊天头像」或其他外观输入框时，上方聊天预览区域与色块立即实时更新，无需点击保存
      var nineSliceUserFileInput = layer.querySelector('#aiw-dream-nineslice-user-file');
      var nineSliceAiFileInput = layer.querySelector('#aiw-dream-nineslice-ai-file');
      layer.querySelectorAll('input, select, textarea').forEach(function(el) {
        if (
          el === fileInput ||
          el === bgPresetSelect ||
          el === bgFileInput ||
          el === avatarPresetSelect ||
          el === nineSlicePresetSelect ||
          el === cssPresetSelect ||
          el === fullThemePresetSelect ||
          el === bubblePresetSelect ||
          el === fontPresetSelect ||
          el === fontFileInput ||
          el === fontUrlInput ||
          el === userAvatarFileInput ||
          el === userAvatarUrlInput ||
          el === aiAvatarFileInput ||
          el === aiAvatarUrlInput ||
          el === enabledChk ||
          el === nineSliceUserFileInput ||
          el === nineSliceAiFileInput ||
          el.hasAttribute('data-nineslice-input') ||
          el.hasAttribute('data-dream-color-picker-for')
        ) {
          return;
        }
        var handleLivePreviewUpdate = function() {
          if (el === bgImgInput && formBgAssetState.backgroundImageAssetId) {
            formBgAssetState.backgroundImageAssetId = '';
            formBgAssetState.backgroundImageName = '';
            syncBgInputPlaceholder();
          }
          if (bubblePresetSelect && el.id && ordinaryBubbleFieldIds[el.id]) {
            bubblePresetSelect.value = '';
          }
          if (bgPresetSelect && el.id && bgFieldIds[el.id]) {
            bgPresetSelect.value = '';
          }
          if (avatarPresetSelect && el.id && avatarFieldIds[el.id]) {
            avatarPresetSelect.value = '';
          }
          if (cssPresetSelect && el === customCssArea) {
            cssPresetSelect.value = '';
          }
          syncColorSwatchesAndPresetCards();
          syncAppearancePreviewStyles(getFormAppearanceConfig());
        };
        el.addEventListener('input', handleLivePreviewUpdate);
        el.addEventListener('change', handleLivePreviewUpdate);
      });

      presetBtns.forEach(function(btn) {
        btn.addEventListener('click', function() {
          var themeId = btn.getAttribute('data-dream-preset-theme');
          var matchedPreset = DREAM_THEME_PRESETS.find(function(p) { return p.id === themeId; });
          if (matchedPreset) {
            currentThemeId = matchedPreset.id;
            // 切换预设主题时保留当前故事已导入的自定义字体、聊天头像与九图气泡配置（除非用户主动移除）
            var preservedCustomAssets = Object.assign(
              {},
              formFontState,
              formAvatarState,
              formNineSliceState,
              {
                showAvatars: showAvatarsChk ? showAvatarsChk.checked : false
              }
            );
            populateFormAppearanceConfig(Object.assign({}, matchedPreset, preservedCustomAssets));
            syncAppearancePreviewStyles(getFormAppearanceConfig());
            notifyToast('已预览预设主题「' + matchedPreset.name + '」，点击保存后应用到故事');
          }
        });
      });

      if (saveBtn) {
        saveBtn.addEventListener('click', async function() {
          var finalCfg = getFormAppearanceConfig();
          var prevAppCfg = storySession.appearanceConfig;
          storySession.appearanceConfig = finalCfg;
          try {
            await persistDreamStorySession(storySession);
          } catch (saveErr) {
            storySession.appearanceConfig = prevAppCfg;
            notifyToast('保存失败，原有图片与配置已保留：' + ((saveErr && saveErr.message) || '未知错误'));
            return;
          }
          committedBgAssetId = finalCfg.backgroundImageAssetId || '';
          committedFontAssetId = finalCfg.fontAssetId || '';
          committedUserAvatarAssetId = finalCfg.userAvatarAssetId || '';
          committedAiAvatarAssetId = finalCfg.aiAvatarAssetId || '';
          committedUserBubbleAssetId = finalCfg.userBubbleAssetId || '';
          committedUserBubbleOriginalAssetId = finalCfg.userBubbleOriginalAssetId || committedUserBubbleAssetId || '';
          committedAiBubbleAssetId = finalCfg.aiBubbleAssetId || '';
          committedAiBubbleOriginalAssetId = finalCfg.aiBubbleOriginalAssetId || committedAiBubbleAssetId || '';
          await cleanupDiscardedTempBgAssets(committedBgAssetId);
          await cleanupDiscardedTempFontAssets(committedFontAssetId);
          await cleanupDiscardedTempAvatarAssets([committedUserAvatarAssetId, committedAiAvatarAssetId]);
          await cleanupDiscardedTempBubbleAssets([
            committedUserBubbleAssetId,
            committedUserBubbleOriginalAssetId,
            committedAiBubbleAssetId,
            committedAiBubbleOriginalAssetId
          ]);
          syncAppearancePreviewStyles(storySession.appearanceConfig);
          setFontFeedbackMessage('', '');
          setAvatarFeedbackMessage('user', '', '');
          setAvatarFeedbackMessage('ai', '', '');
          notifyToast('已成功保存当前故事美化方案');
        });
      }

      if (resetBtn) {
        resetBtn.addEventListener('click', async function() {
          var defCfg = DREAM_THEME_PRESETS[0];
          currentThemeId = defCfg.id;
          await cleanupDiscardedTempBgAssets('');
          await cleanupDiscardedTempFontAssets('');
          await cleanupDiscardedTempAvatarAssets([]);
          await cleanupDiscardedTempBubbleAssets([]);
          populateFormAppearanceConfig(defCfg);
          setFontFeedbackMessage('', '');
          setAvatarFeedbackMessage('user', '', '');
          setAvatarFeedbackMessage('ai', '', '');
          syncAppearancePreviewStyles(getFormAppearanceConfig());
          notifyToast('已恢复默认美化预览，点击保存后生效');
        });
      }

      if (exportBtn) {
        exportBtn.addEventListener('click', function() {
          var curCfg = getFormAppearanceConfig();
          var pkg = S().exportDreamThemePackage(curCfg);
          var jsonStr = JSON.stringify(pkg, null, 2);
          var blob = new Blob([jsonStr], { type: 'application/json;charset=utf-8' });
          var blobUrl = URL.createObjectURL(blob);
          var a = document.createElement('a');
          a.href = blobUrl;
          var safeName = (curCfg.themeName || '织梦美化方案').replace(/[\\/:*?"<>|\r\n]+/g, '_');
          a.download = safeName + '_theme.json';
          document.body.appendChild(a);
          a.click();
          a.remove();
          URL.revokeObjectURL(blobUrl);
          notifyToast('已成功导出美化包 JSON 文件');
        });
      }

      if (importBtn && fileInput) {
        importBtn.addEventListener('click', function() {
          fileInput.click();
        });
        fileInput.addEventListener('change', async function() {
          var file = fileInput.files && fileInput.files[0];
          fileInput.value = '';
          if (!file) return;
          try {
            var text = await file.text();
            var check = S().validateDreamThemeImportPayload(text);
            if (!check || !check.ok || !check.appearanceConfig) {
              throw new Error((check && check.error) || '美化包文件校验失败');
            }
            populateFormAppearanceConfig(check.appearanceConfig);
            storySession.appearanceConfig = normalizeLocalDreamAppearanceConfig(check.appearanceConfig);
            await persistDreamStorySession(storySession);
            syncAppearancePreviewStyles(storySession.appearanceConfig);
            notifyToast('已成功导入并保存美化包「' + check.themeName + '」');
          } catch (impErr) {
            notifyToast('导入美化包失败：' + (impErr && impErr.message ? impErr.message : '文件格式错误'));
          }
        });
      }
    }
  }

  function openDreamStoryChatPage(page, storySession) {
    if (!page || !storySession) return;
    abortDreamStreamIfRunning();
    _activeDreamSession = storySession;
    hydrateDreamStorySessionRole(storySession);

    var layer = page.querySelector('#aiw-dream-layer');
    if (!layer) {
      layer = document.createElement('div');
      layer.id = 'aiw-dream-layer';
      layer.className = 'aiw-settings-layer aiw-dream-layer';
      page.appendChild(layer);
    }
    layer.hidden = false;

    var storyTitle = storySession.storyTitle || '织梦故事';
    var roleName = storySession.roleName || storySession.chatTitle || '未命名角色';
    if (!Array.isArray(storySession.messages)) {
      storySession.messages = [];
    }
    if (!storySession.translatingMap || typeof storySession.translatingMap !== 'object') {
      storySession.translatingMap = {};
    }
    if (!storySession.activeTranslationLangMap || typeof storySession.activeTranslationLangMap !== 'object') {
      storySession.activeTranslationLangMap = {};
    }
    storySession.shortTermMemories = normalizeLocalDreamShortTermMemories(storySession.shortTermMemories);
    storySession.longTermMemories = normalizeLocalDreamLongTermMemories(storySession.longTermMemories);
    storySession.permanentMemories = normalizeLocalDreamPermanentMemories(storySession.permanentMemories);

    function getDreamFavoriteChatId() {
      return 'dream:' + String(storySession.id || 'draft');
    }

    function isDreamMessageFavorited(msgId) {
      if (!msgId) return false;
      var favChatId = getDreamFavoriteChatId();
      return (_state.favorites || []).some(function(fav) {
        if (!fav) return false;
        if (fav.chatId && fav.chatId === favChatId && fav.messageId === msgId) return true;
        return fav.messageId === msgId;
      });
    }

    function renderDreamTranslationPanelHtml(m) {
      if (!m || m.role !== 'assistant' || m.streaming) return '';
      var pending = storySession.translatingMap && storySession.translatingMap[m.id];
      if (pending) {
        return (
          '<div class="aiw-msg-trans-card is-loading">' +
            '<div class="aiw-msg-trans-head">' +
              '<span class="aiw-msg-trans-title"><i class="fa-solid fa-language"></i> 正在翻译为 ' + escapeHtml(pending.label) + '...</span>' +
            '</div>' +
            '<div class="aiw-msg-trans-loading"><span class="aiw-pulse-dot"></span><span>保持原文不变，正在生成译文</span></div>' +
          '</div>'
        );
      }

      var translations = m.translations && typeof m.translations === 'object' ? m.translations : null;
      if (!translations) return '';
      var langKeys = Object.keys(translations);
      if (!langKeys.length) return '';

      var activePref = storySession.activeTranslationLangMap && storySession.activeTranslationLangMap[m.id];
      if (activePref === '__hidden__') return '';

      var activeLang = activePref && translations[activePref] ? activePref : '';
      if (!activeLang) {
        langKeys.sort(function(a, b) {
          return (translations[b].updatedAt || 0) - (translations[a].updatedAt || 0);
        });
        activeLang = langKeys[0];
      }
      var item = translations[activeLang];
      if (!item || !item.text) return '';

      var langPills = langKeys.length > 1
        ? '<div class="aiw-msg-trans-langs">' + langKeys.map(function(lk) {
            var t = translations[lk];
            return '<button type="button" class="aiw-msg-trans-lang-pill' + (lk === activeLang ? ' is-active' : '') + '" data-dream-msg-act="switch-trans-lang" data-dream-msg-id="' + escapeHtml(m.id) + '" data-trans-lang="' + escapeHtml(lk) + '">' + escapeHtml((t && t.langLabel) || lk) + '</button>';
          }).join('') + '</div>'
        : '';

      return (
        '<div class="aiw-msg-trans-card">' +
          '<div class="aiw-msg-trans-head">' +
            '<span class="aiw-msg-trans-title"><i class="fa-solid fa-language"></i> 译文 · ' + escapeHtml(item.langLabel || activeLang) + '</span>' +
            '<div class="aiw-msg-trans-ops">' +
              '<button type="button" class="aiw-msg-trans-op" data-dream-msg-act="translate" data-dream-msg-id="' + escapeHtml(m.id) + '" title="选择目标语言或重新翻译">切换语言</button>' +
              '<button type="button" class="aiw-msg-trans-op" data-dream-msg-act="copy-trans" data-dream-msg-id="' + escapeHtml(m.id) + '" data-trans-lang="' + escapeHtml(activeLang) + '" title="复制译文">复制译文</button>' +
              '<button type="button" class="aiw-msg-trans-op" data-dream-msg-act="hide-trans" data-dream-msg-id="' + escapeHtml(m.id) + '" title="收起译文">收起</button>' +
            '</div>' +
          '</div>' +
          langPills +
          '<div class="aiw-msg-trans-body">' + (typeof renderMarkdownHtml === 'function' ? renderMarkdownHtml(item.text) : escapeHtml(item.text)) + '</div>' +
        '</div>'
      );
    }

    function renderSingleDreamMessageInnerHtml(m) {
      if (m.role === 'user') {
        return escapeHtml(m.content || '');
      }
      var text = String(m.content || '');
      if (m.streaming && !text) {
        return '<div class="aiw-streaming-placeholder"><span class="aiw-pulse-dot"></span><span>正在推演剧情…</span></div>';
      }
      if (!text && m.error) {
        return '<span style="color:#ef4444;">' + escapeHtml(m.error) + '</span>';
      }
      return typeof renderMarkdownHtml === 'function'
        ? renderMarkdownHtml(text)
        : escapeHtml(text);
    }

    function renderDreamMessageItemHtml(m, idx, totalCount) {
      var msgId = String(m.id || '');
      var activeAppCfg = normalizeLocalDreamAppearanceConfig(storySession.appearanceConfig);
      var savedUserBubbleBg = activeAppCfg.userBubbleColor || activeAppCfg.bubbleBgUser || '';
      var savedUserTextCol = activeAppCfg.userTextColor || activeAppCfg.bubbleColorUser || '';
      var savedAiBubbleBg = activeAppCfg.aiBubbleColor || activeAppCfg.bubbleBgAssistant || '';
      var savedAiTextCol = activeAppCfg.aiTextColor || activeAppCfg.bubbleColorAssistant || '';
      var savedFontSize = activeAppCfg.fontSize || '';
      if (m.role === 'user') {
        var quoteHtml = '';
        if (m.quote && m.quote.content) {
          var qRole = m.quote.role === 'assistant' ? '引用知屿回复' : '引用先前消息';
          var qText = m.quote.content.length > 90 ? (m.quote.content.slice(0, 90) + '…') : m.quote.content;
          quoteHtml =
            '<div class="aiw-msg-quote-ref">' +
              '<div class="aiw-msg-quote-ref-role"><i class="fa-solid fa-reply"></i> ' + escapeHtml(qRole) + '</div>' +
              '<div class="aiw-msg-quote-ref-text">' + escapeHtml(qText) + '</div>' +
            '</div>';
        }
        var userMetaHtml = m.editedAt ? '<span class="aiw-msg-edited-tag">已编辑</span>' : '';
        var userActionsHtml =
          '<div class="aiw-msg-actions is-user-actions">' +
            userMetaHtml +
            '<button type="button" class="aiw-msg-act-btn" data-dream-msg-act="copy" data-dream-msg-id="' + escapeHtml(msgId) + '" title="复制消息"><i class="fa-regular fa-copy"></i> 复制</button>' +
            '<button type="button" class="aiw-msg-act-btn" data-dream-msg-act="edit" data-dream-msg-id="' + escapeHtml(msgId) + '" title="编辑消息"><i class="fa-regular fa-pen-to-square"></i> 编辑</button>' +
            '<button type="button" class="aiw-msg-act-btn is-more-btn" data-dream-msg-act="more" data-dream-msg-id="' + escapeHtml(msgId) + '" title="更多消息操作" aria-label="更多消息操作"><i class="fa-solid fa-ellipsis"></i></button>' +
          '</div>';
        var userBubbleStyleParts = [];
        if (savedUserBubbleBg) userBubbleStyleParts.push('background-color:' + escapeHtml(savedUserBubbleBg) + ';');
        if (savedUserTextCol) userBubbleStyleParts.push('color:' + escapeHtml(savedUserTextCol) + ';');
        if (savedFontSize) userBubbleStyleParts.push('font-size:' + escapeHtml(savedFontSize) + ';');
        var userBubbleStyleAttr = userBubbleStyleParts.length ? (' style="' + userBubbleStyleParts.join('') + '"') : '';
        return (
          '<div class="aiw-msg-row is-user" data-dream-msg-id="' + escapeHtml(msgId) + '">' +
            quoteHtml +
            '<div class="aiw-msg-bubble"' + userBubbleStyleAttr + '>' + renderSingleDreamMessageInnerHtml(m) + '</div>' +
            userActionsHtml +
          '</div>'
        );
      }

      var statusLine = '';
      if (m.streaming && m.content) {
        statusLine = '<div class="aiw-msg-status"><span class="aiw-pulse-dot"></span><span>正在输出...</span></div>';
      } else if (m.aborted) {
        statusLine = '<div class="aiw-msg-status is-aborted"><i class="fa-regular fa-circle-stop"></i><span>已停止生成</span></div>';
      }

      var errorHtml = '';
      if (!m.streaming && m.error && String(m.content || '').trim()) {
        errorHtml =
          '<div class="aiw-msg-error-card">' +
            '<div class="aiw-msg-error-head"><i class="fa-solid fa-triangle-exclamation"></i><span>请求出错</span></div>' +
            '<div class="aiw-msg-error-text">' + escapeHtml(m.error) + '</div>' +
            '<button type="button" class="aiw-msg-retry-btn" data-dream-msg-act="regen" data-dream-msg-id="' + escapeHtml(msgId) + '">' +
              '<i class="fa-solid fa-rotate-right"></i> 重试生成' +
            '</button>' +
          '</div>';
      } else if (!m.streaming && m.error && !String(m.content || '').trim()) {
        errorHtml =
          '<div class="aiw-msg-error-card">' +
            '<div class="aiw-msg-error-head"><i class="fa-solid fa-triangle-exclamation"></i><span>请求出错</span></div>' +
            '<div class="aiw-msg-error-text">' + escapeHtml(m.error) + '</div>' +
            '<button type="button" class="aiw-msg-retry-btn" data-dream-msg-act="regen" data-dream-msg-id="' + escapeHtml(msgId) + '">' +
              '<i class="fa-solid fa-rotate-right"></i> 重试生成' +
            '</button>' +
          '</div>';
      }

      var translationHtml = renderDreamTranslationPanelHtml(m);
      var actionsHtml = '';
      if (!m.streaming) {
        var isLastAssistant = idx === totalCount - 1;
        var editedBadge = m.editedAt ? '<span class="aiw-msg-edited-tag">已编辑</span>' : '';
        var zhCharCount = countDreamChineseChars(m.content);
        var charCountTag = zhCharCount > 0
          ? '<span class="aiw-msg-model-tag" title="实际中文字数统计">' + zhCharCount + ' 字</span>'
          : '';
        actionsHtml =
          '<div class="aiw-msg-actions">' +
            '<button type="button" class="aiw-msg-act-btn" data-dream-msg-act="copy" data-dream-msg-id="' + escapeHtml(msgId) + '" title="复制回复"><i class="fa-regular fa-copy"></i> 复制</button>' +
            '<button type="button" class="aiw-msg-act-btn' + (isLastAssistant ? ' is-primary-act' : '') + '" data-dream-msg-act="regen" data-dream-msg-id="' + escapeHtml(msgId) + '" title="重新生成回答"><i class="fa-solid fa-rotate-right"></i> 重新生成</button>' +
            '<button type="button" class="aiw-msg-act-btn" data-dream-msg-act="translate" data-dream-msg-id="' + escapeHtml(msgId) + '" title="翻译此回复（保留原文）"><i class="fa-solid fa-language"></i> 翻译</button>' +
            '<button type="button" class="aiw-msg-act-btn is-more-btn" data-dream-msg-act="more" data-dream-msg-id="' + escapeHtml(msgId) + '" title="更多消息操作" aria-label="更多消息操作"><i class="fa-solid fa-ellipsis"></i></button>' +
            editedBadge +
            charCountTag +
            (m.model ? '<span class="aiw-msg-model-tag">' + escapeHtml(m.model) + '</span>' : '') +
          '</div>';
      }

      var aiBubbleStyleParts = [];
      if (savedAiBubbleBg) aiBubbleStyleParts.push('background-color:' + escapeHtml(savedAiBubbleBg) + ';');
      if (savedAiTextCol) aiBubbleStyleParts.push('color:' + escapeHtml(savedAiTextCol) + ';');
      if (savedFontSize) aiBubbleStyleParts.push('font-size:' + escapeHtml(savedFontSize) + ';');
      var aiBubbleStyleAttr = aiBubbleStyleParts.length ? (' style="' + aiBubbleStyleParts.join('') + '"') : '';
      return (
        '<div class="aiw-msg-row is-assistant" data-dream-msg-id="' + escapeHtml(msgId) + '">' +
          '<div class="aiw-msg-bubble aiw-md-body"' + aiBubbleStyleAttr + '>' + renderSingleDreamMessageInnerHtml(m) + '</div>' +
          statusLine +
          errorHtml +
          translationHtml +
          actionsHtml +
        '</div>'
      );
    }

    function renderStoryMessagesHtml() {
      if (storySession.messages.length === 0) {
        return (
          '<div class="aiw-picker-empty" id="aiw-dream-story-empty" style="margin-top:8px;">' +
            '独立剧情空间已就绪，在下方输入消息即可开始故事互动' +
          '</div>'
        );
      }

      var total = storySession.messages.length;
      var rowsHtml = storySession.messages.map(function(m, idx) {
        return renderDreamMessageItemHtml(m, idx, total);
      }).join('');

      return '<div class="aiw-message-list">' + rowsHtml + '</div>';
    }

    var storyNumStr = formatDreamStoryNumber(storySession.storyNumber);
    layer.innerHTML =
      '<div class="aiw-st-topbar" style="border-bottom:1px solid var(--aiw-border);">' +
        '<button type="button" class="aiw-circle-btn" id="aiw-dream-story-back-btn" title="返回织梦首页" aria-label="返回织梦首页">' +
          '<i class="fa-solid fa-angle-left"></i>' +
        '</button>' +
        '<div style="flex:1;min-width:0;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;">' +
          '<div class="aiw-st-topbar-title" style="flex:unset;width:100%;font-size:15.5px;"><span style="color:var(--aiw-pink-deep);margin-right:4px;">' + escapeHtml(storyNumStr) + '</span>' + escapeHtml(storyTitle) + '</div>' +
          '<div style="font-size:11.5px;color:var(--aiw-hint);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:100%;margin-top:2px;">角色：' + escapeHtml(roleName) + '</div>' +
        '</div>' +
        '<button type="button" class="aiw-circle-btn" id="aiw-dream-story-settings-btn" title="织梦设置" aria-label="织梦设置">' +
          '<i class="fa-solid fa-gear"></i>' +
        '</button>' +
      '</div>' +
      '<div class="aiw-main aiw-dream-chat-scope" id="aiw-dream-story-main">' +
        renderStoryMessagesHtml() +
      '</div>' +
      '<div class="aiw-composer-wrap aiw-dream-chat-composer">' +
        '<div class="aiw-quote-bar" id="aiw-dream-quote-bar" hidden>' +
          '<div class="aiw-quote-bar-body">' +
            '<div class="aiw-quote-bar-role" id="aiw-dream-quote-bar-role">引用消息</div>' +
            '<div class="aiw-quote-bar-text" id="aiw-dream-quote-bar-text"></div>' +
          '</div>' +
          '<button type="button" class="aiw-quote-bar-close" id="aiw-dream-quote-clear" aria-label="取消引用" title="取消引用">' +
            '<i class="fa-solid fa-xmark"></i>' +
          '</button>' +
        '</div>' +
        '<div class="aiw-composer">' +
          '<textarea class="aiw-input" id="aiw-dream-story-input" rows="1" placeholder="输入剧情对话或行动..." aria-label="输入剧情消息"></textarea>' +
          '<div class="aiw-composer-actions">' +
            '<button type="button" class="aiw-send-btn" id="aiw-dream-story-send-btn" title="发送" aria-label="发送">' +
              '<i class="fa-solid fa-arrow-up"></i>' +
            '</button>' +
          '</div>' +
        '</div>' +
      '</div>';

    applyDreamAppearanceStyles(layer, storySession.appearanceConfig);

    var backBtn = layer.querySelector('#aiw-dream-story-back-btn');
    if (backBtn) {
      backBtn.addEventListener('click', async function() {
        abortDreamStreamIfRunning(storySession);
        await persistDreamStorySession(storySession);
        openDreamWeavePage(page);
      });
    }

    var settingsBtn = layer.querySelector('#aiw-dream-story-settings-btn');
    if (settingsBtn) {
      settingsBtn.addEventListener('click', async function() {
        if (!storySession.isStreaming) {
          await persistDreamStorySession(storySession);
        }
        openDreamStorySettingsPage(page, storySession);
      });
    }

    var mainEl = layer.querySelector('#aiw-dream-story-main');
    var inputEl = layer.querySelector('#aiw-dream-story-input');
    var sendBtn = layer.querySelector('#aiw-dream-story-send-btn');
    var quoteBarEl = layer.querySelector('#aiw-dream-quote-bar');
    var quoteRoleEl = layer.querySelector('#aiw-dream-quote-bar-role');
    var quoteTextEl = layer.querySelector('#aiw-dream-quote-bar-text');
    var quoteClearBtn = layer.querySelector('#aiw-dream-quote-clear');

    function syncDreamQuoteBarUI() {
      if (!quoteBarEl) return;
      var q = storySession.quotedMessage;
      if (!q || !q.content) {
        quoteBarEl.hidden = true;
        if (quoteTextEl) quoteTextEl.textContent = '';
        return;
      }
      quoteBarEl.hidden = false;
      if (quoteRoleEl) quoteRoleEl.textContent = q.role === 'assistant' ? '引用知屿回复' : '引用我的消息';
      if (quoteTextEl) quoteTextEl.textContent = String(q.content).replace(/\s+/g, ' ').slice(0, 120);
    }

    if (quoteClearBtn) {
      quoteClearBtn.addEventListener('click', function() {
        storySession.quotedMessage = null;
        syncDreamQuoteBarUI();
      });
    }
    syncDreamQuoteBarUI();

    if (inputEl && storySession.pendingDraftInput) {
      inputEl.value = String(storySession.pendingDraftInput);
      storySession.pendingDraftInput = '';
      inputEl.style.height = 'auto';
      inputEl.style.height = Math.min(inputEl.scrollHeight, 116) + 'px';
    }

    if (mainEl && storySession.messages.length > 0) {
      requestAnimationFrame(function() {
        mainEl.scrollTop = mainEl.scrollHeight;
      });
    }

    function refreshDreamMessageListDom(preserveScroll) {
      if (!mainEl || !mainEl.isConnected) return;
      var prevScroll = mainEl.scrollTop;
      mainEl.innerHTML = renderStoryMessagesHtml();
      applyDreamAppearanceStyles(layer, storySession.appearanceConfig);
      if (preserveScroll) {
        mainEl.scrollTop = prevScroll;
      } else {
        mainEl.scrollTop = mainEl.scrollHeight;
      }
    }

    function updateStreamingDreamBubble(msgObj) {
      if (!mainEl || !msgObj || !mainEl.isConnected) return;
      if (!msgObj.streaming) {
        refreshDreamMessageListDom(false);
        return;
      }
      var rowEl = mainEl.querySelector('[data-dream-msg-id="' + msgObj.id + '"]');
      if (!rowEl) {
        mainEl.innerHTML = renderStoryMessagesHtml();
        applyDreamAppearanceStyles(layer, storySession.appearanceConfig);
        mainEl.scrollTop = mainEl.scrollHeight;
        return;
      }
      var bubbleEl = rowEl.querySelector('.aiw-msg-bubble');
      if (bubbleEl) {
        bubbleEl.innerHTML = renderSingleDreamMessageInnerHtml(msgObj);
        applyDreamAppearanceStyles(layer, storySession.appearanceConfig);
      }
      mainEl.scrollTop = mainEl.scrollHeight;
    }

    function refreshDreamMemoryCardsDom() {
      refreshActiveDreamMemoryLayerCards(page, storySession);
    }

    async function executeDreamStreamingTurn(historyBeforeTurn, userPromptText, rawUserTextForMemory, assistantMsg, skipAutoMemory) {
      if (!AI() || typeof AI().resolveEffectiveApiConfig !== 'function' || typeof AI().streamChatCompletion !== 'function') {
        assistantMsg.streaming = false;
        assistantMsg.error = 'AI 模块尚未就绪，请稍后重试。';
        updateStreamingDreamBubble(assistantMsg);
        await persistDreamStorySession(storySession);
        return;
      }

      var effectiveApi = null;
      try {
        effectiveApi = await AI().resolveEffectiveApiConfig({
          chatModel: storySession.modelOverride || ''
        });
      } catch (cfgErr) {
        effectiveApi = null;
      }

      if (!effectiveApi || !effectiveApi.configured) {
        assistantMsg.streaming = false;
        assistantMsg.error = '尚未完成模型 API 配置，请先在知屿设置中心配置 API Key 与模型。';
        updateStreamingDreamBubble(assistantMsg);
        await persistDreamStorySession(storySession);
        return;
      }

      assistantMsg.model = effectiveApi.model || '';

      await hydrateDreamStorySessionRole(storySession);
      await syncDreamStoryMemoriesFromStorage(storySession);

      var personalization = _state.personalization || null;
      if (!personalization && S() && typeof S().getPersonalization === 'function') {
        try {
          personalization = await S().getPersonalization();
        } catch (_) {}
      }

      var projectInstructions = '';
      if (storySession.projectId && S() && typeof S().getProject === 'function') {
        try {
          var projObj = await S().getProject(storySession.projectId);
          if (projObj && projObj.instructions) {
            projectInstructions = String(projObj.instructions).trim();
          }
        } catch (_) {}
      }

      var matchedWorldBookEntries = [];
      var activePreset = storySession.presetSnapshot || storySession.preset || null;
      if (activePreset && typeof AI().matchWorldBooksForReply === 'function') {
        try {
          var wbRes = await AI().matchWorldBooksForReply({
            preset: activePreset,
            messages: historyBeforeTurn,
            userInput: userPromptText
          });
          if (wbRes && Array.isArray(wbRes.matchedEntries)) {
            matchedWorldBookEntries = wbRes.matchedEntries;
          }
        } catch (_) {}
      }

      var promptMessages = buildDreamStoryPromptMessages(
        storySession,
        historyBeforeTurn,
        userPromptText,
        matchedWorldBookEntries,
        personalization,
        projectInstructions
      );

      var replyLenCfg = normalizeLocalDreamReplyLengthConfig(storySession.replyLengthConfig);
      var safeMaxTokens = computeDreamSafeMaxTokens(replyLenCfg);

      var controller = new AbortController();
      storySession.isStreaming = true;
      storySession.abortController = controller;
      if (sendBtn) sendBtn.disabled = true;
      var turnCompletedWithReply = false;

      try {
        var res = await AI().streamChatCompletion({
          apiConfig: effectiveApi,
          model: effectiveApi.model,
          temperature: effectiveApi.temperature,
          maxTokens: safeMaxTokens,
          messages: promptMessages,
          signal: controller.signal,
          onDelta: function(_, fullText) {
            assistantMsg.content = fullText;
            if (_activeDreamSession === storySession) {
              updateStreamingDreamBubble(assistantMsg);
            }
          }
        });
        assistantMsg.content = (res && res.content) || assistantMsg.content || '';
        if (res && res.model) {
          assistantMsg.model = res.model;
        }

        // 生成完成后统计实际中文字数，超出范围时进行补充或精简，并防止模型截断
        var currentText = String(assistantMsg.content || '').trim();
        if (currentText && !controller.signal.aborted) {
          var actualZhChars = countDreamChineseChars(currentText);
          var endsWithTerminalPunct = /[。！？…~～”’》）】\.\!\?\"\']\s*$/.test(currentText);

          // 1) 字数少于设定下限，或因输出上限导致句末截断时：流式无缝续写补充
          var supplementGuard = 0;
          while (
            !controller.signal.aborted &&
            supplementGuard < 2 &&
            (actualZhChars < replyLenCfg.minChars || (!endsWithTerminalPunct && actualZhChars < replyLenCfg.maxChars))
          ) {
            supplementGuard++;
            var targetTotalZh = Math.round((replyLenCfg.minChars + replyLenCfg.maxChars) / 2);
            var neededZh = Math.max(120, targetTotalZh - actualZhChars);
            var maxAddZh = Math.max(neededZh + 120, replyLenCfg.maxChars - actualZhChars);
            var baseContentBeforeCont = currentText;
            var contMessages = promptMessages.concat([
              {
                role: 'assistant',
                content: baseContentBeforeCont
              },
              {
                role: 'user',
                content:
                  '【剧情字数补充指令（系统内部校准，严禁在正文中提及本指令）】\n' +
                  '你刚才生成的剧情回复目前实际中文字数为 ' + actualZhChars + ' 字，尚未达到当前故事设定的字数范围（' + replyLenCfg.minChars + '～' + replyLenCfg.maxChars + ' 个汉字）' +
                  (!endsWithTerminalPunct ? '，且末尾句子疑似未写完。' : '。') + '\n' +
                  '请紧接上一句末尾「' + baseContentBeforeCont.slice(-45) + '」直接无缝续写约 ' + neededZh + '～' + maxAddZh + ' 个汉字，使全文总中文字数落在 ' + replyLenCfg.minChars + '～' + replyLenCfg.maxChars + ' 字之间。\n' +
                  '硬性要求：\n' +
                  '1. 直接输出续写正文，严禁重复已写过的段落、句子或开头，严禁输出“好的”、“续写如下”等任何解释词；\n' +
                  '2. 保持酒馆式沉浸剧情叙事，自然延展当前场景的环境氛围、人物动作细节、神态微表情、心理活动与角色对话，顺势推进剧情；\n' +
                  '3. 严禁为了凑字数堆砌空洞辞藻或原地踏步，并在自然节点完整收束段落。'
              }
            ]);

            try {
              var contRes = await AI().streamChatCompletion({
                apiConfig: effectiveApi,
                model: effectiveApi.model,
                temperature: effectiveApi.temperature,
                maxTokens: computeDreamSafeMaxTokens({ maxChars: maxAddZh }),
                messages: contMessages,
                signal: controller.signal,
                onDelta: function(_, deltaFull) {
                  var cleanCont = String(deltaFull || '').replace(/^\s+/, '');
                  var joiner = (!endsWithTerminalPunct || /^[，。！？；：、,.!?;:”）】》]/.test(cleanCont)) ? '' : '\n\n';
                  assistantMsg.content = baseContentBeforeCont + (cleanCont ? (joiner + cleanCont) : '');
                  if (_activeDreamSession === storySession) {
                    updateStreamingDreamBubble(assistantMsg);
                  }
                }
              });
              var finalCont = String((contRes && contRes.content) || '').replace(/^\s+/, '');
              if (finalCont) {
                var finalJoiner = (!endsWithTerminalPunct || /^[，。！？；：、,.!?;:”）】》]/.test(finalCont)) ? '' : '\n\n';
                currentText = baseContentBeforeCont + finalJoiner + finalCont;
                assistantMsg.content = currentText;
                actualZhChars = countDreamChineseChars(currentText);
                endsWithTerminalPunct = /[。！？…~～”’》）】\.\!\?\"\']\s*$/.test(currentText);
              } else {
                break;
              }
            } catch (contErr) {
              if (contErr && contErr.name === 'AbortError') throw contErr;
              break;
            }
          }

          // 2) 字数超出设定上限时：流式精简凝练，控制在 minChars～maxChars 范围内
          if (!controller.signal.aborted && actualZhChars > replyLenCfg.maxChars) {
            var draftToCondense = currentText;
            var condenseMessages = promptMessages.concat([
              {
                role: 'assistant',
                content: draftToCondense
              },
              {
                role: 'user',
                content:
                  '【剧情字数精简指令（系统内部校准，严禁在正文中提及本指令）】\n' +
                  '你刚才生成的剧情回复实际中文字数为 ' + actualZhChars + ' 字，超出了当前故事设定的字数上限（' + replyLenCfg.minChars + '～' + replyLenCfg.maxChars + ' 个汉字）。\n' +
                  '请将该回复精简凝练到 ' + replyLenCfg.minChars + '～' + replyLenCfg.maxChars + ' 个汉字之间。\n' +
                  '硬性要求：\n' +
                  '1. 完整保留原有的剧情推进节点、核心对话、人物关系互动以及关键的环境、动作、神态与心理描写，保持酒馆式沉浸叙事质感；\n' +
                  '2. 删减冗余重复的修饰或拖沓铺垫，确保语句自然流畅、完整收尾；\n' +
                  '3. 直接输出精简后的完整剧情正文，不要附加任何前缀、说明或字数备注。'
              }
            ]);

            try {
              var condRes = await AI().streamChatCompletion({
                apiConfig: effectiveApi,
                model: effectiveApi.model,
                temperature: effectiveApi.temperature,
                maxTokens: safeMaxTokens,
                messages: condenseMessages,
                signal: controller.signal,
                onDelta: function(_, condensedFull) {
                  if (String(condensedFull || '').trim()) {
                    assistantMsg.content = condensedFull;
                    if (_activeDreamSession === storySession) {
                      updateStreamingDreamBubble(assistantMsg);
                    }
                  }
                }
              });
              var condensedFinal = String((condRes && condRes.content) || '').trim();
              var condensedZh = countDreamChineseChars(condensedFinal);
              if (condensedFinal && condensedZh >= Math.floor(replyLenCfg.minChars * 0.75)) {
                assistantMsg.content = condensedFinal;
              } else {
                assistantMsg.content = draftToCondense;
              }
            } catch (condErr) {
              if (condErr && condErr.name === 'AbortError') throw condErr;
              assistantMsg.content = draftToCondense;
            }
          }
        }

        assistantMsg.streaming = false;
        if (!String(assistantMsg.content || '').trim()) {
          assistantMsg.error = '模型未返回任何文本内容，请检查模型配置或稍后重试。';
        } else {
          turnCompletedWithReply = true;
        }
      } catch (err) {
        assistantMsg.streaming = false;
        if (err && err.name === 'AbortError') {
          assistantMsg.aborted = true;
          if (!String(assistantMsg.content || '').trim()) {
            assistantMsg.error = '已中断生成';
          }
        } else {
          var errText = (err && err.message) ? String(err.message) : '请求失败，请检查网络或 API 配置';
          assistantMsg.error = sanitizeErrorText(errText);
        }
      } finally {
        storySession.isStreaming = false;
        storySession.abortController = null;
        if (sendBtn) sendBtn.disabled = false;
        await persistDreamStorySession(storySession);
        if (_activeDreamSession === storySession) {
          updateStreamingDreamBubble(assistantMsg);
        }
      }

      if (turnCompletedWithReply && !skipAutoMemory) {
        await generateDreamTurnShortTermMemory(storySession, rawUserTextForMemory, assistantMsg.content, effectiveApi);
        if (_activeDreamSession === storySession) {
          refreshDreamMemoryCardsDom();
        }
        if (Array.isArray(storySession.shortTermMemories) && storySession.shortTermMemories.length >= 10) {
          var archivedOk = await archiveDreamShortTermToLongTermMemory(storySession, effectiveApi);
          if (archivedOk && _activeDreamSession === storySession) {
            refreshDreamMemoryCardsDom();
          }
        }
        var currentUnarchivedLtmCount = normalizeLocalDreamLongTermMemories(storySession.longTermMemories).filter(function(v) {
          return v && !v.archived;
        }).length;
        if (currentUnarchivedLtmCount >= 10) {
          var pmArchivedOk = await archiveDreamLongTermToPermanentMemory(storySession, effectiveApi);
          if (pmArchivedOk && _activeDreamSession === storySession) {
            refreshDreamMemoryCardsDom();
          }
        }
      }
    }

    async function handleSendStoryMessage() {
      if (!inputEl) return;
      if (storySession.isStreaming) {
        notifyToast('正在生成剧情回复，请稍候');
        return;
      }
      var text = String(inputEl.value || '').trim();
      if (!text) return;

      var activeQuote = storySession.quotedMessage ? Object.assign({}, storySession.quotedMessage) : null;
      storySession.quotedMessage = null;
      syncDreamQuoteBarUI();

      var historyBeforeTurn = storySession.messages.slice();
      var now = Date.now();
      var userMsg = {
        id: 'dream_user_' + now,
        role: 'user',
        content: text,
        createdAt: now
      };
      if (activeQuote && activeQuote.content) {
        userMsg.quote = activeQuote;
      }
      var assistantMsg = {
        id: 'dream_ai_' + (now + 1),
        role: 'assistant',
        content: '',
        model: '',
        streaming: true,
        error: '',
        createdAt: now + 1
      };

      storySession.messages.push(userMsg);
      storySession.messages.push(assistantMsg);

      inputEl.value = '';
      inputEl.style.height = 'auto';
      refreshDreamMessageListDom(false);

      await persistDreamStorySession(storySession);

      var promptText = buildQuotedPromptText(text, activeQuote);
      await executeDreamStreamingTurn(historyBeforeTurn, promptText, text, assistantMsg, false);
    }

    async function regenerateDreamStoryAtMessage(msgId) {
      if (storySession.isStreaming) {
        notifyToast('正在生成剧情回复，请稍候');
        return;
      }
      var targetIdx = storySession.messages.findIndex(function(m) { return m && m.id === msgId; });
      if (targetIdx === -1) return;

      var targetMsg = storySession.messages[targetIdx];
      var userIdx = -1;
      if (targetMsg.role === 'user') {
        userIdx = targetIdx;
      } else {
        for (var i = targetIdx - 1; i >= 0; i--) {
          if (storySession.messages[i] && storySession.messages[i].role === 'user') {
            userIdx = i;
            break;
          }
        }
      }
      if (userIdx === -1) {
        notifyToast('未找到对应的用户消息，无法重新生成');
        return;
      }

      var userMsgObj = storySession.messages[userIdx];
      var userPrompt = buildQuotedPromptText(userMsgObj.content, userMsgObj.quote);
      var historyBeforeTurn = storySession.messages.slice(0, userIdx);
      var assistantMsg = {
        id: 'dream_ai_' + Date.now(),
        role: 'assistant',
        content: '',
        model: '',
        streaming: true,
        error: '',
        createdAt: Date.now()
      };

      storySession.messages = storySession.messages.slice(0, userIdx + 1);
      storySession.messages.push(assistantMsg);
      refreshDreamMessageListDom(false);
      await persistDreamStorySession(storySession);

      await executeDreamStreamingTurn(historyBeforeTurn, userPrompt, userMsgObj.content, assistantMsg, true);
    }

    function quoteDreamMessageAction(msg) {
      if (!msg) return;
      var text = String(msg.content || '').trim();
      if (!text) {
        notifyToast('该消息暂无可引用的正文内容');
        return;
      }
      storySession.quotedMessage = {
        id: msg.id,
        role: msg.role === 'assistant' ? 'assistant' : 'user',
        content: text.slice(0, 600)
      };
      syncDreamQuoteBarUI();
      if (inputEl) {
        try { inputEl.focus(); } catch (_) {}
      }
      notifyToast('已添加到引用栏');
    }

    async function translateDreamMessageToLanguage(msg, langCode, langLabel, langHint) {
      if (!msg) return;
      var text = String(msg.content || '').trim();
      if (!text) {
        notifyToast('该消息暂无可翻译的正文内容');
        return;
      }
      if (!AI() || typeof AI().requestChatCompletion !== 'function' || typeof AI().resolveEffectiveApiConfig !== 'function') {
        notifyToast('AI 引擎尚未就绪');
        return;
      }

      var effective = null;
      try {
        effective = await AI().resolveEffectiveApiConfig({
          chatModel: storySession.modelOverride || ''
        });
      } catch (_) {
        effective = null;
      }

      if (!effective || !effective.configured) {
        notifyToast('请先在知屿设置中心配置有效的 API Key 与模型');
        return;
      }

      storySession.translatingMap[msg.id] = { lang: langCode, label: langLabel };
      refreshDreamMessageListDom(true);

      try {
        var targetDesc = langHint ? (langLabel + ' (' + langHint + ')') : langLabel;
        var res = await AI().requestChatCompletion({
          apiConfig: effective,
          model: effective.model,
          temperature: 0.2,
          messages: [
            {
              role: 'system',
              content: '你是专业翻译助手。请将用户提供的全部文本准确、自然地翻译为「' + targetDesc + '」。要求：严格保留原有 Markdown 结构、代码块、列表和换行排版；只输出翻译结果本身，不要附带任何前言、解释或额外说明。'
            },
            {
              role: 'user',
              content: text
            }
          ]
        });
        var translatedText = String((res && res.content) || '').trim();
        if (!translatedText) {
          throw new Error('模型未返回有效译文');
        }
        var liveMsg = storySession.messages.find(function(m) { return m && m.id === msg.id; });
        if (liveMsg) {
          if (!liveMsg.translations || typeof liveMsg.translations !== 'object') {
            liveMsg.translations = {};
          }
          liveMsg.translations[langCode] = {
            lang: langCode,
            langLabel: langLabel,
            text: translatedText,
            model: (res && res.model) || effective.model || '',
            updatedAt: Date.now()
          };
          storySession.activeTranslationLangMap[liveMsg.id] = langCode;
          await persistDreamStorySession(storySession);
        }
        notifyToast('已翻译为' + langLabel + '（已保留原文）');
      } catch (err) {
        notifyToast('翻译失败：' + String((err && err.message) || '请稍后重试'));
      } finally {
        delete storySession.translatingMap[msg.id];
        refreshDreamMessageListDom(true);
      }
    }

    function openDreamTranslateTargetModal(msg) {
      if (!msg) return;
      if (!String(msg.content || '').trim()) {
        notifyToast('该消息暂无可翻译的正文内容');
        return;
      }
      var recommended = detectPreferredTranslationTarget(msg.content);
      var existingMap = (msg.translations && typeof msg.translations === 'object') ? msg.translations : {};

      var quickBtnsHtml = TRANSLATION_TARGETS.map(function(t) {
        var isRec = t.lang === recommended.lang;
        var hasCached = !!(existingMap[t.lang] && existingMap[t.lang].text);
        return (
          '<button type="button" class="aiw-picker-item' + (isRec ? ' is-selected' : '') + '" data-tr-lang="' + escapeHtml(t.lang) + '" data-tr-label="' + escapeHtml(t.label) + '" data-tr-hint="' + escapeHtml(t.hint) + '">' +
            '<span class="aiw-picker-icon"><i class="fa-solid fa-language"></i></span>' +
            '<div class="aiw-picker-text">' +
              '<div class="aiw-picker-title">' + escapeHtml(t.label) +
                (isRec ? ' <span class="aiw-mini-badge">推荐</span>' : '') +
                (hasCached ? ' <span class="aiw-mini-badge">已译</span>' : '') +
              '</div>' +
              '<div class="aiw-picker-desc">' + (hasCached ? '点击重新翻译或刷新译文' : '翻译为 ' + escapeHtml(t.hint) + '（不覆盖原文）') + '</div>' +
            '</div>' +
          '</button>'
        );
      }).join('');

      var bodyHtml =
        '<div class="aiw-msg-op-tip">选择目标语言，译文将在原回复下方独立展示，不会覆盖原文。</div>' +
        '<div class="aiw-model-manual-row">' +
          '<input type="text" class="aiw-field-input" id="aiw-tr-custom-input" placeholder="或输入其他目标语言（如：俄语 / 泰语）...">' +
          '<button type="button" class="aiw-st-btn-primary aiw-st-btn-sm" id="aiw-tr-custom-go">翻译</button>' +
        '</div>' +
        '<div class="aiw-picker-list aiw-model-picker-list">' + quickBtnsHtml + '</div>';

      var modal = showInlineModal(page, '翻译回复', bodyHtml, '');
      if (!modal) return;

      modal.querySelectorAll('[data-tr-lang]').forEach(function(btn) {
        btn.addEventListener('click', function() {
          var lang = btn.getAttribute('data-tr-lang');
          var label = btn.getAttribute('data-tr-label') || lang;
          var hint = btn.getAttribute('data-tr-hint') || label;
          closeInlineModal(page);
          translateDreamMessageToLanguage(msg, lang, label, hint);
        });
      });

      modal.querySelector('#aiw-tr-custom-go').addEventListener('click', function() {
        var customEl = modal.querySelector('#aiw-tr-custom-input');
        var customLang = String(customEl ? customEl.value : '').trim();
        if (!customLang) {
          notifyToast('请输入目标语言名称');
          return;
        }
        closeInlineModal(page);
        translateDreamMessageToLanguage(msg, 'custom:' + customLang, customLang, customLang);
      });
    }

    function openDreamEditMessageModal(msg) {
      if (!msg) return;
      if (storySession.isStreaming) {
        notifyToast('请先等待当前剧情回复生成完毕后再编辑');
        return;
      }
      var isUser = msg.role === 'user';
      var footer =
        '<button type="button" class="aiw-st-btn-secondary aiw-st-btn-sm" id="aiw-dream-ed-cancel">取消</button>' +
        (isUser ? '<button type="button" class="aiw-st-btn-secondary aiw-st-btn-sm" id="aiw-dream-ed-save-regen">保存并重新生成</button>' : '') +
        '<button type="button" class="aiw-st-btn-primary aiw-st-btn-sm" id="aiw-dream-ed-save">保存修改</button>';

      var modal = showInlineModal(
        page,
        isUser ? '编辑我的消息' : '编辑 AI 回复',
        '<textarea class="aiw-edit-textarea" id="aiw-dream-edit-ta" placeholder="输入消息内容...">' + escapeHtml(msg.content || '') + '</textarea>',
        footer
      );
      if (!modal) return;
      var footEl = modal.querySelector('.aiw-ws-modal-foot');
      if (footEl) footEl.classList.add('aiw-bk-modal-foot');

      var ta = modal.querySelector('#aiw-dream-edit-ta');
      setTimeout(function() {
        if (ta) {
          try {
            ta.focus();
            ta.setSelectionRange(ta.value.length, ta.value.length);
          } catch (_) {}
        }
      }, 50);

      async function saveEditedDreamContent(andRegen) {
        var nextText = String(ta ? ta.value : '').trim();
        if (!nextText) {
          notifyToast('消息内容不能为空');
          return;
        }
        var target = storySession.messages.find(function(m) { return m && m.id === msg.id; });
        if (!target) {
          closeInlineModal(page);
          return;
        }
        target.content = nextText;
        target.editedAt = Date.now();
        target.error = '';
        target.aborted = false;
        if (storySession.quotedMessage && storySession.quotedMessage.id === target.id) {
          storySession.quotedMessage.content = nextText.slice(0, 600);
          syncDreamQuoteBarUI();
        }
        await persistDreamStorySession(storySession);
        if (S() && typeof S().syncFavoriteMessageContent === 'function') {
          await S().syncFavoriteMessageContent(getDreamFavoriteChatId(), target.id, nextText, '织梦 · ' + storyTitle);
          if (typeof S().listFavorites === 'function') {
            _state.favorites = await S().listFavorites();
          }
        }
        closeInlineModal(page);
        refreshDreamMessageListDom(true);
        notifyToast('已更新消息内容');
        if (andRegen) {
          await regenerateDreamStoryAtMessage(target.id);
        }
      }

      modal.querySelector('#aiw-dream-ed-cancel').addEventListener('click', function() { closeInlineModal(page); });
      modal.querySelector('#aiw-dream-ed-save').addEventListener('click', function() { saveEditedDreamContent(false); });
      var regenBtn = modal.querySelector('#aiw-dream-ed-save-regen');
      if (regenBtn) {
        regenBtn.addEventListener('click', function() { saveEditedDreamContent(true); });
      }
    }

    function confirmDeleteDreamMessage(msg) {
      if (!msg) return;
      if (storySession.isStreaming) {
        notifyToast('请先等待当前剧情回复生成完毕后再删除');
        return;
      }
      var snippet = String(msg.content || msg.error || '').replace(/\s+/g, ' ').trim();
      if (snippet.length > 60) snippet = snippet.slice(0, 60) + '…';
      var modal = showInlineModal(
        page,
        '删除消息',
        '<p class="aiw-st-modal-msg">确定要删除这条' + (msg.role === 'user' ? '用户消息' : 'AI 回复') + '吗？删除后将从当前织梦故事存档中移除且无法恢复。</p>' +
        (snippet ? '<div class="aiw-msg-delete-preview">' + escapeHtml(snippet) + '</div>' : ''),
        '<button type="button" class="aiw-st-btn-secondary aiw-st-btn-sm" id="aiw-dream-mdel-cancel">取消</button>' +
        '<button type="button" class="aiw-st-btn-danger aiw-st-btn-sm" id="aiw-dream-mdel-ok">确认删除</button>'
      );
      if (!modal) return;
      modal.querySelector('#aiw-dream-mdel-cancel').addEventListener('click', function() { closeInlineModal(page); });
      modal.querySelector('#aiw-dream-mdel-ok').addEventListener('click', async function() {
        var idx = storySession.messages.findIndex(function(m) { return m && m.id === msg.id; });
        if (idx !== -1) {
          storySession.messages.splice(idx, 1);
        }
        if (storySession.quotedMessage && storySession.quotedMessage.id === msg.id) {
          storySession.quotedMessage = null;
          syncDreamQuoteBarUI();
        }
        if (storySession.translatingMap) delete storySession.translatingMap[msg.id];
        if (storySession.activeTranslationLangMap) delete storySession.activeTranslationLangMap[msg.id];
        await persistDreamStorySession(storySession);
        closeInlineModal(page);
        refreshDreamMessageListDom(true);
        notifyToast('已删除消息');
      });
    }

    async function toggleDreamFavoriteMessageAction(msg) {
      if (!msg || !S() || typeof S().toggleMessageFavorite !== 'function') return;
      var text = String(msg.content || '').trim();
      if (!text) {
        notifyToast('该消息暂无正文内容，无法收藏');
        return;
      }
      var res = await S().toggleMessageFavorite({
        chatId: getDreamFavoriteChatId(),
        chatTitle: '织梦 · ' + storyTitle,
        messageId: msg.id,
        role: msg.role === 'user' ? 'user' : 'assistant',
        content: text,
        model: msg.model || '',
        messageCreatedAt: msg.createdAt || Date.now()
      });
      _state.favorites = res.favorites || [];
      notifyToast(res.favorited ? '已添加到「我的收藏」' : '已取消收藏');
    }

    async function branchDreamStoryFromMessage(msg) {
      if (!msg || !S() || typeof S().saveDreamStory !== 'function') return;
      if (storySession.isStreaming) {
        notifyToast('请先等待当前剧情回复生成完毕后再创建分支');
        return;
      }
      var idx = storySession.messages.findIndex(function(m) { return m && m.id === msg.id; });
      if (idx === -1) return;

      var baseTitle = String(storySession.storyTitle || '织梦故事').trim();
      var branchTitle = baseTitle.replace(/\s*·\s*分支(?:\s*\d+)?$/, '') + ' · 分支';
      var now = Date.now();
      var clonedMessages = storySession.messages.slice(0, idx + 1).map(function(item, mIdx) {
        var cloned = {
          id: 'dream_msg_' + now + '_b' + mIdx,
          role: item.role,
          content: String(item.content || ''),
          createdAt: Number(item.createdAt) || now,
          model: item.model ? String(item.model) : '',
          error: item.error ? String(item.error) : '',
          aborted: !!item.aborted
        };
        if (item.quote) cloned.quote = Object.assign({}, item.quote);
        if (item.editedAt) cloned.editedAt = item.editedAt;
        if (item.translations) cloned.translations = JSON.parse(JSON.stringify(item.translations));
        return cloned;
      });

      var activePresetSnapshot = storySession.presetSnapshot || storySession.preset || null;
      var clonedPreset = activePresetSnapshot ? JSON.parse(JSON.stringify(activePresetSnapshot)) : null;
      var newBranchStory = await S().saveDreamStory({
        id: '',
        sourcePresetId: storySession.sourcePresetId || storySession.presetId || (clonedPreset && clonedPreset.id) || '',
        presetId: storySession.sourcePresetId || storySession.presetId || (clonedPreset && clonedPreset.id) || '',
        sourceChatId: '',
        chatTitle: storySession.chatTitle || roleName,
        roleName: roleName,
        presetSnapshot: clonedPreset,
        projectId: storySession.projectId || '',
        modelOverride: storySession.modelOverride || '',
        storyTitle: branchTitle,
        ifStorySetting: storySession.ifStorySetting || '',
        messages: clonedMessages,
        shortTermMemories: normalizeLocalDreamShortTermMemories(storySession.shortTermMemories),
        longTermMemories: normalizeLocalDreamLongTermMemories(storySession.longTermMemories),
        permanentMemories: normalizeLocalDreamPermanentMemories(storySession.permanentMemories),
        replyLengthConfig: normalizeLocalDreamReplyLengthConfig(storySession.replyLengthConfig),
        createdAt: now
      });

      if (newBranchStory) {
        notifyToast('已创建分支故事存档，原故事保持不变');
        openDreamStoryChatPage(page, newBranchStory);
      }
    }

    async function openDreamForwardMessageModal(msg) {
      if (!msg) return;
      var text = String(msg.content || msg.error || '').trim();
      if (!text) {
        notifyToast('该消息暂无可转发的内容');
        return;
      }
      var allStories = (S() && typeof S().listDreamStories === 'function')
        ? await S().listDreamStories()
        : [];
      var currentStoryId = storySession.id || '';

      function renderStoryTargetsHtml(filterText) {
        var q = String(filterText || '').trim().toLowerCase();
        var list = allStories.filter(function(st) {
          if (!st) return false;
          if (!q) return true;
          var haystack = (String(st.storyTitle || '') + ' ' + String(st.roleName || '')).toLowerCase();
          return haystack.indexOf(q) !== -1;
        });
        if (!list.length) {
          return '<div class="aiw-picker-empty">没有匹配的织梦故事存档，可直接点击下方「新建分支故事并转发」。</div>';
        }
        return list.map(function(st) {
          var isCurrent = st.id === currentStoryId;
          var msgCount = Array.isArray(st.messages) ? st.messages.length : 0;
          var numStr = formatDreamStoryNumber(st.storyNumber);
          return (
            '<button type="button" class="aiw-picker-item" data-fwd-dream-story="' + escapeHtml(st.id) + '">' +
              '<span class="aiw-picker-icon"><i class="fa-solid fa-wand-magic-sparkles" style="color:var(--aiw-pink-deep);"></i></span>' +
              '<div class="aiw-picker-text">' +
                '<div class="aiw-picker-title">' +
                  '<span style="color:var(--aiw-pink-deep);font-weight:600;margin-right:6px;">' + escapeHtml(numStr) + '</span>' +
                  escapeHtml(st.storyTitle || '织梦故事') +
                  ' <span class="aiw-mini-badge">' + escapeHtml(st.roleName || st.chatTitle || '角色') + '</span>' +
                  (isCurrent ? ' <span class="aiw-mini-badge">当前</span>' : '') +
                '</div>' +
                '<div class="aiw-picker-desc">共 ' + msgCount + ' 条剧情消息</div>' +
              '</div>' +
              '<span class="aiw-picker-check"><i class="fa-solid fa-paper-plane"></i></span>' +
            '</button>'
          );
        }).join('');
      }

      var snippet = text.length > 100 ? (text.slice(0, 100) + '…') : text;
      var bodyHtml =
        '<div class="aiw-msg-fwd-preview">' + escapeHtml(snippet) + '</div>' +
        '<div class="aiw-msg-fwd-mode-row">' +
          '<label class="aiw-msg-fwd-radio"><input type="radio" name="aiw-dream-fwd-mode" value="append" checked> 直接存入目标故事</label>' +
          '<label class="aiw-msg-fwd-radio"><input type="radio" name="aiw-dream-fwd-mode" value="draft"> 填入目标输入框</label>' +
        '</div>' +
        '<input type="search" class="aiw-field-input" id="aiw-dream-fwd-search" placeholder="搜索织梦故事存档...">' +
        '<div class="aiw-picker-list aiw-model-picker-list" id="aiw-dream-fwd-list" style="margin-top:8px">' +
          renderStoryTargetsHtml('') +
        '</div>';

      var footerHtml =
        '<button type="button" class="aiw-st-btn-secondary aiw-st-btn-sm" id="aiw-dream-fwd-copy">复制转发文本</button>' +
        '<button type="button" class="aiw-st-btn-primary aiw-st-btn-sm" id="aiw-dream-fwd-new-story">新建故事并转发</button>';

      var modal = showInlineModal(page, '转发消息', bodyHtml, footerHtml);
      if (!modal) return;
      var footEl = modal.querySelector('.aiw-ws-modal-foot');
      if (footEl) footEl.classList.add('aiw-bk-modal-foot');

      function getFwdMode() {
        var checked = modal.querySelector('input[name="aiw-dream-fwd-mode"]:checked');
        return checked ? checked.value : 'append';
      }

      async function forwardToDreamStory(targetStoryId) {
        if (storySession.isStreaming) {
          notifyToast('请先等待当前剧情回复生成完毕后再转发');
          return;
        }
        var mode = getFwdMode();
        var targetStory = null;
        if (targetStoryId && targetStoryId === currentStoryId) {
          targetStory = storySession;
        } else if (targetStoryId && S() && typeof S().getDreamStory === 'function') {
          targetStory = await S().getDreamStory(targetStoryId);
        }
        if (!targetStory) {
          var activePreset = storySession.presetSnapshot || storySession.preset || null;
          targetStory = await S().saveDreamStory({
            id: '',
            sourcePresetId: storySession.sourcePresetId || storySession.presetId || (activePreset && activePreset.id) || '',
            presetId: storySession.sourcePresetId || storySession.presetId || (activePreset && activePreset.id) || '',
            roleName: roleName,
            chatTitle: roleName,
            presetSnapshot: activePreset ? JSON.parse(JSON.stringify(activePreset)) : null,
            storyTitle: '转发 · ' + (text.replace(/\s+/g, ' ').slice(0, 14) || storyTitle),
            ifStorySetting: storySession.ifStorySetting || '',
            messages: [],
            shortTermMemories: [],
            longTermMemories: [],
            permanentMemories: [],
            replyLengthConfig: normalizeLocalDreamReplyLengthConfig(storySession.replyLengthConfig),
            createdAt: Date.now()
          });
        }
        if (mode === 'append') {
          var nextMsgs = Array.isArray(targetStory.messages) ? targetStory.messages.slice() : [];
          nextMsgs.push({
            id: 'dream_fwd_' + Date.now(),
            role: msg.role === 'assistant' ? 'assistant' : 'user',
            content: text,
            createdAt: Date.now(),
            model: msg.role === 'assistant' ? (msg.model || '') : '',
            quote: {
              id: msg.id,
              role: msg.role === 'assistant' ? 'assistant' : 'user',
              content: '转发自「' + storyTitle + '」'
            }
          });
          targetStory.messages = nextMsgs;
          await persistDreamStorySession(targetStory);
        } else {
          targetStory.pendingDraftInput = text;
        }
        closeInlineModal(page);
        openDreamStoryChatPage(page, targetStory);
        if (mode === 'draft') {
          notifyToast('已填入目标故事输入框');
        } else {
          notifyToast('已转发到「' + (targetStory.storyTitle || '织梦故事') + '」');
        }
      }

      function bindStoryClicks() {
        modal.querySelectorAll('[data-fwd-dream-story]').forEach(function(btn) {
          btn.addEventListener('click', function() {
            forwardToDreamStory(btn.getAttribute('data-fwd-dream-story'));
          });
        });
      }
      bindStoryClicks();

      var searchEl = modal.querySelector('#aiw-dream-fwd-search');
      if (searchEl) {
        searchEl.addEventListener('input', function() {
          var listEl = modal.querySelector('#aiw-dream-fwd-list');
          if (listEl) {
            listEl.innerHTML = renderStoryTargetsHtml(searchEl.value);
            bindStoryClicks();
          }
        });
      }

      modal.querySelector('#aiw-dream-fwd-new-story').addEventListener('click', function() {
        forwardToDreamStory('');
      });
      modal.querySelector('#aiw-dream-fwd-copy').addEventListener('click', async function() {
        var ok = await copyTextSafely(text);
        if (ok) closeInlineModal(page);
      });
    }

    function openDreamShareMessageModal(msg) {
      if (!msg) return;
      var text = String(msg.content || msg.error || '').trim();
      if (!text) {
        notifyToast('该消息暂无可分享的内容');
        return;
      }
      var headerTitle = '织梦 · ' + storyTitle + '（' + roleName + '）';
      var roleLabel = msg.role === 'user' ? '我的消息' : ('知屿回复' + (msg.model ? (' · ' + msg.model) : ''));
      var formattedText = '【' + headerTitle + '】\n' + roleLabel + '：\n\n' + text;
      var canNativeShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';

      var bodyHtml =
        '<div class="aiw-msg-share-card">' +
          '<div class="aiw-msg-share-meta">' + escapeHtml(headerTitle) + ' · ' + escapeHtml(roleLabel) + '</div>' +
          '<div class="aiw-msg-share-body">' + escapeHtml(text.length > 420 ? (text.slice(0, 420) + '…') : text) + '</div>' +
        '</div>' +
        '<div class="aiw-picker-list" style="margin-top:10px">' +
          '<button type="button" class="aiw-picker-item" id="aiw-dream-share-copy">' +
            '<span class="aiw-picker-icon"><i class="fa-regular fa-copy"></i></span>' +
            '<div class="aiw-picker-text"><div class="aiw-picker-title">复制带来源的分享文本</div><div class="aiw-picker-desc">适合粘贴到微信、备忘录或文档</div></div>' +
          '</button>' +
          '<button type="button" class="aiw-picker-item" id="aiw-dream-share-md">' +
            '<span class="aiw-picker-icon"><i class="fa-brands fa-markdown"></i></span>' +
            '<div class="aiw-picker-text"><div class="aiw-picker-title">导出为 Markdown (.md)</div><div class="aiw-picker-desc">保留完整排版与代码块格式</div></div>' +
          '</button>' +
          '<button type="button" class="aiw-picker-item" id="aiw-dream-share-txt">' +
            '<span class="aiw-picker-icon"><i class="fa-regular fa-file-lines"></i></span>' +
            '<div class="aiw-picker-text"><div class="aiw-picker-title">导出为纯文本 (.txt)</div><div class="aiw-picker-desc">通用纯文本归档文件</div></div>' +
          '</button>' +
          (canNativeShare
            ? '<button type="button" class="aiw-picker-item" id="aiw-dream-share-native">' +
                '<span class="aiw-picker-icon"><i class="fa-solid fa-share-nodes"></i></span>' +
                '<div class="aiw-picker-text"><div class="aiw-picker-title">调用系统分享</div><div class="aiw-picker-desc">通过设备系统分享面板发送</div></div>' +
              '</button>'
            : '') +
        '</div>';

      var modal = showInlineModal(page, '分享消息', bodyHtml, '');
      if (!modal) return;
      var safeSlug = storyTitle.replace(/[\\/:*?"<>|]/g, '_').slice(0, 24) || 'dream-story';

      modal.querySelector('#aiw-dream-share-copy').addEventListener('click', async function() {
        var ok = await copyTextSafely(formattedText);
        if (ok) closeInlineModal(page);
      });
      modal.querySelector('#aiw-dream-share-md').addEventListener('click', function() {
        var mdDoc = '# ' + headerTitle + '\n\n> ' + roleLabel + '\n\n' + text + '\n';
        downloadWorkspaceTextFile(safeSlug + '.md', mdDoc, 'text/markdown;charset=utf-8');
        closeInlineModal(page);
      });
      modal.querySelector('#aiw-dream-share-txt').addEventListener('click', function() {
        downloadWorkspaceTextFile(safeSlug + '.txt', formattedText, 'text/plain;charset=utf-8');
        closeInlineModal(page);
      });
      var nativeBtn = modal.querySelector('#aiw-dream-share-native');
      if (nativeBtn) {
        nativeBtn.addEventListener('click', async function() {
          try {
            await navigator.share({ title: headerTitle, text: formattedText });
            closeInlineModal(page);
          } catch (err) {
            if (!err || err.name !== 'AbortError') {
              notifyToast('系统分享不可用，已为您复制文本');
              await copyTextSafely(formattedText);
            }
          }
        });
      }
    }

    function openDreamMessageMoreMenu(msg) {
      if (!msg) return;
      var isFav = isDreamMessageFavorited(msg.id);
      var roleText = msg.role === 'user' ? '我的消息' : '知屿回复';
      var preview = String(msg.content || msg.error || '').replace(/\s+/g, ' ').trim();
      if (preview.length > 72) preview = preview.slice(0, 72) + '…';

      var menuItems = [
        { act: 'copy', icon: 'fa-regular fa-copy', label: '复制' },
        { act: 'quote', icon: 'fa-solid fa-reply', label: '引用' },
        { act: 'forward', icon: 'fa-solid fa-share', label: '转发' },
        { act: 'select-text', icon: 'fa-solid fa-i-cursor', label: '选择文本' },
        { act: 'edit', icon: 'fa-regular fa-pen-to-square', label: '编辑' },
        { act: 'delete', icon: 'fa-regular fa-trash-can', label: '删除', danger: true },
        { act: 'regen', icon: 'fa-solid fa-rotate-right', label: '重新生成' },
        { act: 'favorite', icon: isFav ? 'fa-solid fa-star' : 'fa-regular fa-star', label: isFav ? '取消收藏' : '添加收藏', active: isFav },
        { act: 'share', icon: 'fa-solid fa-arrow-up-from-bracket', label: '分享' },
        { act: 'branch', icon: 'fa-solid fa-code-branch', label: '创建分支' },
        { act: 'web-preview', icon: 'fa-solid fa-globe', label: '网页视图渲染' }
      ];

      var gridHtml = menuItems.map(function(item) {
        var cls = 'aiw-msg-menu-item' +
          (item.danger ? ' is-danger' : '') +
          (item.active ? ' is-active' : '');
        return (
          '<button type="button" class="' + cls + '" data-dream-menu-act="' + escapeHtml(item.act) + '">' +
            '<span class="aiw-msg-menu-icon"><i class="' + escapeHtml(item.icon) + '"></i></span>' +
            '<span class="aiw-msg-menu-label">' + escapeHtml(item.label) + '</span>' +
          '</button>'
        );
      }).join('');

      var bodyHtml =
        '<div class="aiw-msg-menu-preview">' +
          '<span class="aiw-msg-menu-role">' + escapeHtml(roleText) + '</span>' +
          '<div class="aiw-msg-menu-snippet">' + escapeHtml(preview || '（空白消息）') + '</div>' +
        '</div>' +
        '<div class="aiw-msg-menu-grid">' + gridHtml + '</div>';

      var modal = showInlineModal(page, '消息操作', bodyHtml, '');
      if (!modal) return;
      var dialog = modal.querySelector('.aiw-ws-modal');
      if (dialog) dialog.classList.add('aiw-msg-menu-dialog');

      modal.querySelectorAll('[data-dream-menu-act]').forEach(function(btn) {
        btn.addEventListener('click', async function() {
          var act = btn.getAttribute('data-dream-menu-act');
          closeInlineModal(page);
          if (act === 'copy') {
            await copyTextSafely(msg.content || msg.error || '');
          } else if (act === 'quote') {
            quoteDreamMessageAction(msg);
          } else if (act === 'forward') {
            await openDreamForwardMessageModal(msg);
          } else if (act === 'select-text') {
            openSelectTextModal(page, msg);
          } else if (act === 'edit') {
            openDreamEditMessageModal(msg);
          } else if (act === 'delete') {
            confirmDeleteDreamMessage(msg);
          } else if (act === 'regen') {
            await regenerateDreamStoryAtMessage(msg.id);
          } else if (act === 'favorite') {
            await toggleDreamFavoriteMessageAction(msg);
          } else if (act === 'share') {
            openDreamShareMessageModal(msg);
          } else if (act === 'branch') {
            await branchDreamStoryFromMessage(msg);
          } else if (act === 'web-preview') {
            openWebViewRenderModal(page, msg);
          }
        });
      });
    }

    if (mainEl) {
      mainEl.addEventListener('click', async function(e) {
        var copyCodeBtn = e.target.closest && e.target.closest('.aiw-code-copy-btn');
        if (copyCodeBtn) {
          var encoded = copyCodeBtn.getAttribute('data-copy-code') || '';
          try {
            await copyTextSafely(decodeURIComponent(encoded));
          } catch (_) {
            await copyTextSafely(encoded);
          }
          return;
        }

        var actBtn = e.target.closest && e.target.closest('[data-dream-msg-act]');
        if (!actBtn) return;
        var act = actBtn.getAttribute('data-dream-msg-act');
        var msgId = actBtn.getAttribute('data-dream-msg-id');
        if (!msgId) return;
        var msg = storySession.messages.find(function(m) { return m && m.id === msgId; });
        if (!msg) return;

        if (act === 'copy') {
          await copyTextSafely(msg.content || msg.error || '');
        } else if (act === 'regen') {
          await regenerateDreamStoryAtMessage(msg.id);
        } else if (act === 'translate') {
          openDreamTranslateTargetModal(msg);
        } else if (act === 'edit') {
          openDreamEditMessageModal(msg);
        } else if (act === 'more') {
          openDreamMessageMoreMenu(msg);
        } else if (act === 'switch-trans-lang') {
          var lang = actBtn.getAttribute('data-trans-lang');
          if (lang) {
            storySession.activeTranslationLangMap[msg.id] = lang;
            refreshDreamMessageListDom(true);
          }
        } else if (act === 'copy-trans') {
          var cLang = actBtn.getAttribute('data-trans-lang');
          var tObj = msg.translations && cLang ? msg.translations[cLang] : null;
          if (tObj && tObj.text) {
            await copyTextSafely(tObj.text);
          }
        } else if (act === 'hide-trans') {
          storySession.activeTranslationLangMap[msg.id] = '__hidden__';
          refreshDreamMessageListDom(true);
        }
      });
    }

    if (inputEl) {
      inputEl.addEventListener('input', function() {
        inputEl.style.height = 'auto';
        inputEl.style.height = Math.min(inputEl.scrollHeight, 116) + 'px';
      });
      inputEl.addEventListener('keydown', function(e) {
        if (e.key === 'Enter' && !e.shiftKey) {
          e.preventDefault();
          handleSendStoryMessage();
        }
      });
    }

    if (sendBtn) {
      sendBtn.addEventListener('click', handleSendStoryMessage);
    }

    requestAnimationFrame(function() {
      layer.classList.add('open');
    });
  }

  async function openDreamWeavePage(page) {
    if (!page) return;
    abortDreamStreamIfRunning();
    _activeDreamSession = null;

    var layer = page.querySelector('#aiw-dream-layer');
    if (!layer) {
      layer = document.createElement('div');
      layer.id = 'aiw-dream-layer';
      layer.className = 'aiw-settings-layer aiw-dream-layer';
      page.appendChild(layer);
    }
    layer.hidden = false;

    var savedStories = [];
    try {
      if (S() && typeof S().listDreamStories === 'function') {
        savedStories = await S().listDreamStories();
      }
    } catch (_) {
      savedStories = [];
    }

    var bodyHtml = '';
    if (savedStories.length === 0) {
      bodyHtml =
        '<div class="aiw-dream-stage" style="flex:1;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:20px;padding:24px;">' +
          '<h1 style="font-size:24px;font-weight:700;color:var(--aiw-text);margin:0;">织梦</h1>' +
          '<button type="button" class="aiw-st-btn-primary" id="aiw-dream-start-story-btn" style="padding:10px 24px;border-radius:999px;font-size:14px;">开启新故事</button>' +
        '</div>';
    } else {
      var storiesListHtml = savedStories.map(function(story) {
        var msgCount = Array.isArray(story.messages) ? story.messages.length : 0;
        var lastMsg = msgCount > 0 ? story.messages[msgCount - 1] : null;
        var numStr = formatDreamStoryNumber(story.storyNumber);
        var previewText = (lastMsg && String(lastMsg.content || '').trim())
          ? String(lastMsg.content).trim()
          : (String(story.ifStorySetting || '').trim() || '点击继续剧情对话');
        if (previewText.length > 56) {
          previewText = previewText.slice(0, 56) + '…';
        }
        return (
          '<button type="button" class="aiw-picker-item" data-dream-save-id="' + escapeHtml(story.id) + '">' +
            '<span class="aiw-picker-icon"><i class="fa-solid fa-wand-magic-sparkles" style="color:var(--aiw-pink-deep);"></i></span>' +
            '<div class="aiw-picker-text">' +
              '<div class="aiw-picker-title">' +
                '<span style="color:var(--aiw-pink-deep);font-weight:600;margin-right:6px;">' + escapeHtml(numStr) + '</span>' +
                escapeHtml(story.storyTitle || '织梦故事') +
                ' <span class="aiw-mini-badge">' + escapeHtml(story.roleName || story.chatTitle || '角色') + '</span>' +
              '</div>' +
              '<div class="aiw-picker-desc">' +
                escapeHtml(previewText) + ' · 共 ' + msgCount + ' 条消息' +
              '</div>' +
            '</div>' +
            '<span class="aiw-st-row-arrow"><i class="fa-solid fa-angle-right"></i></span>' +
          '</button>'
        );
      }).join('');

      bodyHtml =
        '<div class="aiw-st-scroll">' +
          '<div style="display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;padding:20px 16px 14px;">' +
            '<h1 style="font-size:24px;font-weight:700;color:var(--aiw-text);margin:0;">织梦</h1>' +
            '<button type="button" class="aiw-st-btn-primary" id="aiw-dream-start-story-btn" style="padding:10px 24px;border-radius:999px;font-size:14px;">开启新故事</button>' +
          '</div>' +
          '<div class="aiw-st-group-title">已有故事存档（' + savedStories.length + '）</div>' +
          '<div class="aiw-st-card aiw-st-pad">' +
            '<div class="aiw-picker-list">' +
              storiesListHtml +
            '</div>' +
          '</div>' +
        '</div>';
    }

    layer.innerHTML =
      '<div class="aiw-st-topbar">' +
        '<button type="button" class="aiw-circle-btn" id="aiw-dream-back-btn" title="返回" aria-label="返回">' +
          '<i class="fa-solid fa-angle-left"></i>' +
        '</button>' +
        '<div class="aiw-st-topbar-title">织梦</div>' +
        '<button type="button" class="aiw-circle-btn" id="aiw-dream-home-settings-btn" title="织梦全局设置" aria-label="织梦全局设置">' +
          '<i class="fa-solid fa-gear"></i>' +
        '</button>' +
      '</div>' +
      bodyHtml;

    var backBtn = layer.querySelector('#aiw-dream-back-btn');
    if (backBtn) {
      backBtn.addEventListener('click', function() {
        closeDreamWeavePage(page);
      });
    }

    var homeSettingsBtn = layer.querySelector('#aiw-dream-home-settings-btn');
    if (homeSettingsBtn) {
      homeSettingsBtn.addEventListener('click', function() {
        openDreamGlobalSettingsPage(page);
      });
    }

    var startStoryBtn = layer.querySelector('#aiw-dream-start-story-btn');
    if (startStoryBtn) {
      startStoryBtn.addEventListener('click', function() {
        openDreamCreateStoryPage(page);
      });
    }

    layer.querySelectorAll('[data-dream-save-id]').forEach(function(btn) {
      btn.addEventListener('click', async function() {
        var sid = btn.getAttribute('data-dream-save-id') || '';
        if (!sid) return;
        var loaded = (S() && typeof S().getDreamStory === 'function')
          ? await S().getDreamStory(sid)
          : savedStories.find(function(item) { return item && item.id === sid; });
        if (!loaded) {
          notifyToast('未找到该故事存档');
          return;
        }
        await hydrateDreamStorySessionRole(loaded);
        openDreamStoryChatPage(page, loaded);
      });
    });

    requestAnimationFrame(function() {
      layer.classList.add('open');
    });
  }

  function openDreamGlobalSettingsPage(page) {
    if (!page) return;
    abortDreamStreamIfRunning();
    _activeDreamSession = null;

    var layer = page.querySelector('#aiw-dream-layer');
    if (!layer) {
      layer = document.createElement('div');
      layer.id = 'aiw-dream-layer';
      layer.className = 'aiw-settings-layer aiw-dream-layer';
      page.appendChild(layer);
    }
    layer.hidden = false;

    var globalEntries = [
      {
        key: 'import-story',
        icon: 'fa-solid fa-file-import',
        title: '导入故事',
        badge: 'JSON 存档',
        desc: '选择通过织梦「导出故事」生成的 JSON 文件，完整恢复故事设定、角色预设快照、剧情消息、记忆库与专属设置（创建全新独立 ID，不覆盖已有存档）'
      },
      {
        key: 'global-preferences',
        icon: 'fa-solid fa-sliders',
        title: '全局偏好',
        badge: '全局管理',
        desc: '管理织梦全局通用偏好与默认体验配置'
      }
    ];

    var cardsHtml = globalEntries.map(function(item) {
      return (
        '<div class="aiw-st-card" style="margin-bottom:12px;">' +
          '<button type="button" class="aiw-st-row" data-dream-global-nav="' + escapeHtml(item.key) + '" style="padding:14px 16px;align-items:center;">' +
            '<span class="aiw-st-row-icon" style="width:38px;height:38px;border-radius:12px;display:inline-flex;align-items:center;justify-content:center;background:var(--aiw-pink-soft);color:var(--aiw-pink-deep);font-size:16px;flex-shrink:0;">' +
              '<i class="' + escapeHtml(item.icon) + '"></i>' +
            '</span>' +
            '<div style="flex:1;min-width:0;text-align:left;margin:0 10px;">' +
              '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">' +
                '<span class="aiw-st-row-label" style="font-size:15px;font-weight:600;color:var(--aiw-text);">' + escapeHtml(item.title) + '</span>' +
                '<span class="aiw-st-row-val" style="font-size:12px;color:var(--aiw-hint);white-space:nowrap;">' + escapeHtml(item.badge) + '</span>' +
              '</div>' +
              '<div class="aiw-st-row-desc" style="margin-top:4px;font-size:12.5px;line-height:1.45;color:var(--aiw-hint);">' + escapeHtml(item.desc) + '</div>' +
            '</div>' +
            '<span class="aiw-st-row-arrow"><i class="fa-solid fa-angle-right"></i></span>' +
          '</button>' +
        '</div>'
      );
    }).join('');

    layer.innerHTML =
      '<div class="aiw-st-topbar" style="border-bottom:1px solid var(--aiw-border);">' +
        '<button type="button" class="aiw-circle-btn" id="aiw-dream-global-st-back-btn" title="返回织梦首页" aria-label="返回织梦首页">' +
          '<i class="fa-solid fa-angle-left"></i>' +
        '</button>' +
        '<div style="flex:1;min-width:0;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;">' +
          '<div class="aiw-st-topbar-title" style="flex:unset;width:100%;font-size:15.5px;">织梦设置</div>' +
          '<div style="font-size:11.5px;color:var(--aiw-hint);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:100%;margin-top:2px;">织梦全局管理</div>' +
        '</div>' +
        '<div class="aiw-st-topbar-spacer"></div>' +
      '</div>' +
      '<div class="aiw-st-scroll">' +
        '<div class="aiw-st-card aiw-st-pad" style="margin-bottom:14px;">' +
          '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">' +
            '<div style="min-width:0;">' +
              '<div style="font-size:14px;font-weight:600;color:var(--aiw-text);">织梦全局管理中心</div>' +
              '<div style="font-size:12px;color:var(--aiw-hint);margin-top:2px;">管理故事存档导入与织梦全局偏好，与单条故事内部专属设置及知屿原聊天完全隔离</div>' +
            '</div>' +
            '<span class="aiw-mini-badge">全局设置</span>' +
          '</div>' +
        '</div>' +
        '<div class="aiw-st-group-title">全局功能入口</div>' +
        cardsHtml +
        '<input type="file" id="aiw-dream-import-file-input" accept=".json,application/json" hidden>' +
        '<div id="aiw-dream-import-feedback-wrap"></div>' +
      '</div>';

    var backBtn = layer.querySelector('#aiw-dream-global-st-back-btn');
    if (backBtn) {
      backBtn.addEventListener('click', function() {
        openDreamWeavePage(page);
      });
    }

    var fileInput = layer.querySelector('#aiw-dream-import-file-input');
    var feedbackWrap = layer.querySelector('#aiw-dream-import-feedback-wrap');

    function renderImportErrorFeedback(fileName, errorText) {
      if (!feedbackWrap) return;
      feedbackWrap.innerHTML =
        '<div class="aiw-st-card aiw-st-pad" style="margin-top:6px;border-color:rgba(239,68,68,0.38);background:rgba(254,242,242,0.72);">' +
          '<div style="display:flex;align-items:center;gap:8px;color:#dc2626;font-size:13.5px;font-weight:600;">' +
            '<i class="fa-solid fa-circle-exclamation"></i>' +
            '<span>导入失败' + (fileName ? '（' + escapeHtml(fileName) + '）' : '') + '</span>' +
          '</div>' +
          '<div style="margin-top:6px;font-size:12.5px;line-height:1.55;color:#b91c1c;">' +
            escapeHtml(errorText || '文件格式错误或数据不完整，未写入任何不完整存档。') +
          '</div>' +
        '</div>';
    }

    function renderImportSuccessFeedback(importedStory) {
      if (!feedbackWrap || !importedStory) return;
      var msgCount = Array.isArray(importedStory.messages) ? importedStory.messages.length : 0;
      var stmCount = Array.isArray(importedStory.shortTermMemories) ? importedStory.shortTermMemories.length : 0;
      var ltmCount = Array.isArray(importedStory.longTermMemories) ? importedStory.longTermMemories.length : 0;
      var pmCount = Array.isArray(importedStory.permanentMemories) ? importedStory.permanentMemories.length : 0;
      feedbackWrap.innerHTML =
        '<div class="aiw-st-card aiw-st-pad" style="margin-top:6px;">' +
          '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">' +
            '<div style="font-size:13.5px;font-weight:600;color:var(--aiw-pink-deep);">' +
              '<i class="fa-solid fa-circle-check"></i> 已成功导入故事「' + escapeHtml(importedStory.storyTitle || '织梦故事') + '」' +
            '</div>' +
            '<span class="aiw-mini-badge">新存档已就绪</span>' +
          '</div>' +
          '<div style="margin-top:6px;font-size:12px;line-height:1.55;color:var(--aiw-hint);">' +
            '新故事 ID：' + escapeHtml(importedStory.id) + ' · 角色：' + escapeHtml(importedStory.roleName || '未命名角色') +
            ' · 消息 ' + msgCount + ' 条 · 短期记忆 ' + stmCount + ' 条 · 长期记忆 ' + ltmCount + ' 卷 · 永久记忆 ' + pmCount + ' 组' +
          '</div>' +
          '<div style="display:flex;align-items:center;gap:10px;margin-top:10px;">' +
            '<button type="button" class="aiw-st-btn-secondary aiw-st-btn-sm" id="aiw-dream-imported-go-home" style="flex:1;">返回首页查看列表</button>' +
            '<button type="button" class="aiw-st-btn-primary aiw-st-btn-sm" id="aiw-dream-imported-open-now" style="flex:1;">立即打开故事游玩</button>' +
          '</div>' +
        '</div>';

      var goHomeBtn = feedbackWrap.querySelector('#aiw-dream-imported-go-home');
      if (goHomeBtn) {
        goHomeBtn.addEventListener('click', function() {
          openDreamWeavePage(page);
        });
      }
      var openNowBtn = feedbackWrap.querySelector('#aiw-dream-imported-open-now');
      if (openNowBtn) {
        openNowBtn.addEventListener('click', async function() {
          await hydrateDreamStorySessionRole(importedStory);
          openDreamStoryChatPage(page, importedStory);
        });
      }
    }

    async function commitValidatedStoryImport(validationResult) {
      if (!S() || typeof S().importDreamStoryData !== 'function') {
        var msg = '存储模块尚未就绪，暂时无法导入故事。';
        renderImportErrorFeedback('', msg);
        notifyToast(msg);
        return;
      }
      try {
        var importedStory = await S().importDreamStoryData(validationResult);
        if (!importedStory || !importedStory.id) {
          throw new Error('创建新故事存档失败');
        }
        renderImportSuccessFeedback(importedStory);
        notifyToast('已导入故事「' + (importedStory.storyTitle || '织梦故事') + '」');

        var msgCount = Array.isArray(importedStory.messages) ? importedStory.messages.length : 0;
        var stmCount = Array.isArray(importedStory.shortTermMemories) ? importedStory.shortTermMemories.length : 0;
        var ltmList = Array.isArray(importedStory.longTermMemories) ? importedStory.longTermMemories : [];
        var ltmArchivedCount = ltmList.filter(function(v) { return v && v.archived; }).length;
        var pmCount = Array.isArray(importedStory.permanentMemories) ? importedStory.permanentMemories.length : 0;
        var lenCfg = normalizeLocalDreamReplyLengthConfig(importedStory.replyLengthConfig);

        var successBodyHtml =
          '<p class="aiw-st-modal-msg" style="margin:0 0 10px;line-height:1.6;">' +
            '故事「<strong>' + escapeHtml(importedStory.storyTitle || '织梦故事') + '</strong>」已作为全新独立存档导入成功！' +
          '</p>' +
          '<div class="aiw-msg-delete-preview" style="line-height:1.6;font-size:12.5px;">' +
            '<div><strong>新故事 ID：</strong>' + escapeHtml(importedStory.id) + '</div>' +
            '<div><strong>关联角色快照：</strong>' + escapeHtml(importedStory.roleName || '未命名角色') + '</div>' +
            '<div><strong>剧情消息：</strong>共恢复 ' + msgCount + ' 条对话记录</div>' +
            '<div><strong>独立记忆库：</strong>短期 ' + stmCount + ' 条 · 长期 ' + ltmList.length + ' 卷（已归档 ' + ltmArchivedCount + ' 卷）· 永久 ' + pmCount + ' 组</div>' +
            '<div><strong>专属文风配置：</strong>' + escapeHtml(lenCfg.label + '（' + lenCfg.rangeText + '）') + '</div>' +
          '</div>';
        var successFooterHtml =
          '<button type="button" class="aiw-st-btn-secondary aiw-st-btn-sm" id="aiw-dream-imp-ok-home">返回织梦首页</button>' +
          '<button type="button" class="aiw-st-btn-primary aiw-st-btn-sm" id="aiw-dream-imp-ok-play">立即打开故事</button>';

        var okModal = showInlineModal(page, '导入故事成功', successBodyHtml, successFooterHtml);
        if (okModal) {
          var homeBtn = okModal.querySelector('#aiw-dream-imp-ok-home');
          if (homeBtn) {
            homeBtn.addEventListener('click', function() {
              closeInlineModal(page);
              openDreamWeavePage(page);
            });
          }
          var playBtn = okModal.querySelector('#aiw-dream-imp-ok-play');
          if (playBtn) {
            playBtn.addEventListener('click', async function() {
              closeInlineModal(page);
              await hydrateDreamStorySessionRole(importedStory);
              openDreamStoryChatPage(page, importedStory);
            });
          }
        }
      } catch (impErr) {
        var errText = (impErr && impErr.message) ? String(impErr.message) : '写入故事存档失败';
        renderImportErrorFeedback('', errText);
        notifyToast('导入故事失败：' + errText);
      }
    }

    if (fileInput) {
      fileInput.addEventListener('change', async function() {
        var file = fileInput.files && fileInput.files[0];
        fileInput.value = '';
        if (!file) return;

        var fileName = String(file.name || '未命名文件');
        var rawText = '';
        try {
          rawText = await file.text();
        } catch (readErr) {
          var readMsg = '读取文件失败，请确认文件可正常访问。';
          renderImportErrorFeedback(fileName, readMsg);
          notifyToast(readMsg);
          return;
        }

        if (!S() || typeof S().validateDreamStoryImportPayload !== 'function') {
          var noStorageMsg = '存储模块尚未就绪，暂时无法校验导入文件。';
          renderImportErrorFeedback(fileName, noStorageMsg);
          notifyToast(noStorageMsg);
          return;
        }

        var check = null;
        try {
          check = await S().validateDreamStoryImportPayload(rawText);
        } catch (valErr) {
          check = {
            ok: false,
            error: (valErr && valErr.message) ? String(valErr.message) : '文件格式校验未通过'
          };
        }

        if (!check || !check.ok || !check.candidateRecord) {
          var failReason = (check && check.error) ? String(check.error) : '文件格式错误或数据不完整，无法导入。';
          renderImportErrorFeedback(fileName, failReason);
          showInlineModal(
            page,
            '导入故事失败',
            '<p class="aiw-st-modal-msg" style="margin:0 0 10px;">无法导入文件「<strong>' + escapeHtml(fileName) + '</strong>」：</p>' +
            '<div class="aiw-msg-delete-preview" style="color:#dc2626;line-height:1.55;">' + escapeHtml(failReason) + '</div>' +
            '<div style="margin-top:8px;font-size:12px;color:var(--aiw-hint);">未创建或修改任何故事存档，现有数据保持原样。</div>',
            '<button type="button" class="aiw-st-btn-primary aiw-st-btn-sm" id="aiw-dream-imp-err-close">我知道了</button>'
          );
          var errModalBtn = page.querySelector('#aiw-dream-imp-err-close');
          if (errModalBtn) {
            errModalBtn.addEventListener('click', function() {
              closeInlineModal(page);
            });
          }
          return;
        }

        if (check.hasDuplicate && Array.isArray(check.duplicateStories) && check.duplicateStories.length > 0) {
          var dup = check.duplicateStories[0];
          var dupMsgCount = Array.isArray(dup.messages) ? dup.messages.length : 0;
          var dupBodyHtml =
            '<p class="aiw-st-modal-msg" style="margin:0 0 10px;line-height:1.6;">' +
              '检测到织梦存档列表中已存在相同或同名的故事存档：' +
            '</p>' +
            '<div class="aiw-msg-delete-preview" style="line-height:1.55;font-size:12.5px;">' +
              '<div><strong>已有故事：</strong>' + escapeHtml(dup.storyTitle || '织梦故事') + '（角色：' + escapeHtml(dup.roleName || '未命名角色') + ' · 共 ' + dupMsgCount + ' 条消息）</div>' +
              '<div style="margin-top:6px;color:var(--aiw-hint);">为保护现有存档安全，系统<strong>不会覆盖</strong>原有故事。是否将该文件作为一条全新的独立故事存档（分配新故事 ID）继续导入？</div>' +
            '</div>';
          var dupFooterHtml =
            '<button type="button" class="aiw-st-btn-secondary aiw-st-btn-sm" id="aiw-dream-dup-cancel">取消导入</button>' +
            '<button type="button" class="aiw-st-btn-primary aiw-st-btn-sm" id="aiw-dream-dup-confirm">作为新存档导入</button>';

          var dupModal = showInlineModal(page, '发现重复故事提醒', dupBodyHtml, dupFooterHtml);
          if (!dupModal) return;

          var dupCancelBtn = dupModal.querySelector('#aiw-dream-dup-cancel');
          if (dupCancelBtn) {
            dupCancelBtn.addEventListener('click', function() {
              closeInlineModal(page);
              notifyToast('已取消导入，未修改任何现有故事');
            });
          }
          var dupConfirmBtn = dupModal.querySelector('#aiw-dream-dup-confirm');
          if (dupConfirmBtn) {
            dupConfirmBtn.addEventListener('click', async function() {
              closeInlineModal(page);
              await commitValidatedStoryImport(check);
            });
          }
          return;
        }

        await commitValidatedStoryImport(check);
      });
    }

    layer.querySelectorAll('[data-dream-global-nav]').forEach(function(btn) {
      btn.addEventListener('click', function() {
        var navKey = btn.getAttribute('data-dream-global-nav') || '';
        if (navKey === 'import-story') {
          if (fileInput) {
            fileInput.click();
          }
        } else if (navKey === 'global-preferences') {
          openDreamGlobalPreferencesPage(page);
        }
      });
    });

    requestAnimationFrame(function() {
      layer.classList.add('open');
    });
  }

  function openDreamGlobalPreferencesPage(page) {
    if (!page) return;
    abortDreamStreamIfRunning();
    _activeDreamSession = null;

    var layer = page.querySelector('#aiw-dream-layer');
    if (!layer) {
      layer = document.createElement('div');
      layer.id = 'aiw-dream-layer';
      layer.className = 'aiw-settings-layer aiw-dream-layer';
      page.appendChild(layer);
    }
    layer.hidden = false;

    layer.innerHTML =
      '<div class="aiw-st-topbar" style="border-bottom:1px solid var(--aiw-border);">' +
        '<button type="button" class="aiw-circle-btn" id="aiw-dream-gpref-back-btn" title="返回织梦设置" aria-label="返回织梦设置">' +
          '<i class="fa-solid fa-angle-left"></i>' +
        '</button>' +
        '<div style="flex:1;min-width:0;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;">' +
          '<div class="aiw-st-topbar-title" style="flex:unset;width:100%;font-size:15.5px;">全局偏好</div>' +
          '<div style="font-size:11.5px;color:var(--aiw-hint);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:100%;margin-top:2px;">织梦全局设置</div>' +
        '</div>' +
        '<div class="aiw-st-topbar-spacer"></div>' +
      '</div>' +
      '<div class="aiw-st-scroll">' +
        '<div class="aiw-st-group-title">织梦全局偏好</div>' +
        '<div class="aiw-st-card aiw-st-pad">' +
          '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:8px;">' +
            '<span style="font-size:14.5px;font-weight:600;color:var(--aiw-text);"><i class="fa-solid fa-sliders" style="color:var(--aiw-pink-deep);margin-right:6px;"></i>全局偏好设置</span>' +
            '<span class="aiw-mini-badge">全局配置入口</span>' +
          '</div>' +
          '<div style="font-size:13px;line-height:1.6;color:var(--aiw-hint);">' +
            '此处用于管理织梦的全局默认偏好。具体全局配置项将在后续阶段开放，所有单条故事的专属配置与知屿原聊天保持相互独立。' +
          '</div>' +
        '</div>' +
      '</div>';

    var backBtn = layer.querySelector('#aiw-dream-gpref-back-btn');
    if (backBtn) {
      backBtn.addEventListener('click', function() {
        openDreamGlobalSettingsPage(page);
      });
    }

    requestAnimationFrame(function() {
      layer.classList.add('open');
    });
  }

  function openSettingsView(page, initialView) {
    if (!global.AiWorkspaceSettings || typeof global.AiWorkspaceSettings.openSettingsCenter !== 'function') {
      notifyToast('设置中心模块加载中');
      return;
    }
    global.AiWorkspaceSettings.openSettingsCenter(page, initialView || 'home', async function(nextState) {
      if (nextState) {
        if (nextState.profile) _state.userProfile = nextState.profile;
        if (nextState.appearance) _state.appearance = nextState.appearance;
        if (nextState.general) _state.general = nextState.general;
        if (nextState.personalization) _state.personalization = nextState.personalization;
        if (Array.isArray(nextState.presets)) {
          _state.presets = nextState.presets;
          _state.defaultPreset = nextState.presets.find(function(p) { return p.isDefault; }) || nextState.presets[0] || null;
          if (_state.activePreset && _state.activePreset.id) {
            var refreshedActive = nextState.presets.find(function(p) { return p && p.id === _state.activePreset.id; });
            _state.activePreset = refreshedActive || null;
          }
          if (!_state.activeChat && !_state.explicitNoPreset && !_state.activePreset) {
            _state.activePreset = (!_state.general || _state.general.autoUseDefaultPreset !== false)
              ? _state.defaultPreset
              : null;
          }
        }
        if (Array.isArray(nextState.worldbooks)) {
          _state.worldbooks = nextState.worldbooks;
        }
        if (Array.isArray(nextState.chats)) {
          _state.chats = nextState.chats;
        }
        if (Array.isArray(nextState.favorites)) {
          _state.favorites = nextState.favorites;
        }
      }
      if (S()) {
        _state.selectedModel = await S().getSelectedModel();
        if (!nextState || !Array.isArray(nextState.worldbooks)) {
          if (typeof S().listWorldBooks === 'function') {
            _state.worldbooks = await S().listWorldBooks();
          }
        }
        if (!nextState || !Array.isArray(nextState.chats)) {
          if (typeof S().listChats === 'function') {
            _state.chats = await S().listChats();
          }
        }
        if (!nextState || !Array.isArray(nextState.favorites)) {
          if (typeof S().listFavorites === 'function') {
            _state.favorites = await S().listFavorites();
          }
        }
        if (_state.activeChatId) {
          var refreshedActiveChat = typeof S().getChat === 'function' ? await S().getChat(_state.activeChatId) : null;
          if (refreshedActiveChat) {
            _state.activeChat = refreshedActiveChat;
            _state.messages = Array.isArray(refreshedActiveChat.messages) ? refreshedActiveChat.messages.slice() : [];
            if (refreshedActiveChat.presetId || refreshedActiveChat.presetSnapshot) {
              _state.explicitNoPreset = false;
              _state.activePreset = (_state.presets || []).find(function(p) { return p && p.id === refreshedActiveChat.presetId; }) || refreshedActiveChat.presetSnapshot || null;
            }
          } else {
            _state.activeChatId = null;
            _state.activeChat = null;
            _state.messages = [];
            _state.explicitNoPreset = false;
            _state.activePreset = (!_state.general || _state.general.autoUseDefaultPreset !== false)
              ? _state.defaultPreset
              : null;
          }
        }
      }
      await refreshEffectiveApi();
      applyWorkspaceAppearance(page, _state.appearance);
      syncSidebarAccountDom(page);
      syncSidebarMemoryBadge(page);
      renderSidebarProjects(page);
    renderSidebarChats(page);
      syncContextStrip(page);
      updateMainStage(page);
    }, {
      activeChatId: _state.activeChat ? _state.activeChat.id : '',
      onNavigateToChatMessage: async function(target) {
        await navigateToChatMessage(page, target);
      }
    });
  }

  async function navigateToChatMessage(page, target) {
    if (!page || !target || !S()) return;
    if (_state.isStreaming) {
      notifyToast('请先停止当前生成后再跳转');
      return;
    }
    var chatId = String(target.chatId || '').trim();
    var msgId = String(target.messageId || '').trim();
    if (!chatId) {
      notifyToast('该收藏缺少来源对话信息');
      return;
    }
    var loaded = typeof S().getChat === 'function' ? await S().getChat(chatId) : null;
    if (!loaded) {
      notifyToast('原对话已被删除，暂无法跳转定位');
      return;
    }

    if (global.AiWorkspaceSettings && typeof global.AiWorkspaceSettings.closeSettingsCenter === 'function') {
      global.AiWorkspaceSettings.closeSettingsCenter();
    }

    _state.activeChatId = loaded.id;
    _state.activeChat = loaded;
    _state.messages = Array.isArray(loaded.messages) ? loaded.messages.slice() : [];
    _state.quotedMessage = null;
    syncQuoteBarUI(page);
    if (loaded.presetId || loaded.presetSnapshot) {
      _state.explicitNoPreset = false;
      _state.activePreset = (_state.presets || []).find(function(p) { return p && p.id === loaded.presetId; }) || loaded.presetSnapshot || null;
    } else {
      _state.explicitNoPreset = true;
      _state.activePreset = null;
    }
    if (loaded.model) {
      _state.selectedModel = loaded.model;
      await S().saveSelectedModel(loaded.model);
    }
    await refreshEffectiveApi();
    setSidebarOpen(page, false);
    syncContextStrip(page);
    updateMainStage(page, { preserveScroll: true });
    renderSidebarProjects(page);
    renderSidebarChats(page);

    if (msgId) {
      var targetRow = Array.from(page.querySelectorAll('.aiw-msg-row')).find(function(el) {
        return el.getAttribute('data-msg-id') === msgId;
      });
      if (targetRow) {
        requestAnimationFrame(function() {
          try {
            targetRow.scrollIntoView({ behavior: 'smooth', block: 'center' });
          } catch (_) {
            targetRow.scrollIntoView(true);
          }
          targetRow.classList.remove('aiw-msg-highlight');
          void targetRow.offsetWidth;
          targetRow.classList.add('aiw-msg-highlight');
          setTimeout(function() {
            if (targetRow) targetRow.classList.remove('aiw-msg-highlight');
          }, 2400);
        });
      } else {
        notifyToast('原消息已从该对话中移除，已为您打开所在对话');
      }
    }
  }

  function syncContextStrip(page) {
    if (!page) return;
    var projBtn = page.querySelector('#aiw-topbar-project-btn');
    if (projBtn) {
      var chatProjId = (_state.activeChat && _state.activeChat.projectId) ? String(_state.activeChat.projectId).trim() : '';
      var activeProjId = chatProjId || (_state.activeProjectHomeId ? String(_state.activeProjectHomeId).trim() : '');
      if (activeProjId) {
        var matchedP = (_state.projects || []).find(function(p) { return p && p.id === activeProjId; });
        var iconRenderer = (global.AiWorkspaceProjects && typeof global.AiWorkspaceProjects.renderProjectIconHtml === 'function')
          ? global.AiWorkspaceProjects.renderProjectIconHtml
          : function(ic) { return '<i class="' + escapeHtml(ic || 'fa-regular fa-folder') + '"></i>'; };
        var pColor = (matchedP && matchedP.color) ? matchedP.color : '';
        var pName = (matchedP && matchedP.name) ? matchedP.name : '项目主页';
        projBtn.innerHTML = iconRenderer(matchedP ? matchedP.icon : '');
        projBtn.title = '返回项目：' + pName;
        projBtn.setAttribute('aria-label', '返回项目：' + pName);
        if (pColor) {
          projBtn.style.color = pColor;
          projBtn.style.background = pColor + '1a';
          projBtn.style.borderColor = pColor + '33';
        } else {
          projBtn.style.color = '';
          projBtn.style.background = '';
          projBtn.style.borderColor = '';
        }
        projBtn.hidden = false;
        projBtn.setAttribute('data-back-project-id', activeProjId);
      } else {
        projBtn.hidden = true;
        projBtn.innerHTML = '';
        projBtn.style.color = '';
        projBtn.style.background = '';
        projBtn.style.borderColor = '';
        projBtn.removeAttribute('data-back-project-id');
      }
    }

    var dotEl = page.querySelector('#aiw-ctx-model-dot');
    var modelLabel = page.querySelector('#aiw-ctx-model-label');
    var presetLabel = page.querySelector('#aiw-ctx-preset-label');

    var api = _state.effectiveApi;
    if (dotEl) {
      dotEl.className = 'aiw-ctx-dot ' + (!api || !api.configured ? 'is-unconfigured' : (api.source === 'custom' ? 'is-custom' : 'is-primary'));
    }
    if (modelLabel) {
      var mName = (api && api.model) || _state.selectedModel || '';
      if (!api || !api.configured) {
        modelLabel.textContent = mName ? (mName + ' (未配置API)') : '未配置模型/API';
      } else {
        modelLabel.textContent = mName;
      }
    }

    var preset = resolveEffectivePresetForState();
    var wbInfo = syncEffectiveWorldBooksForState();
    if (presetLabel) {
      var baseLabel = preset ? preset.name : '自由对话（无预设）';
      presetLabel.textContent = baseLabel;
      if (wbInfo && wbInfo.effectiveCount > 0) {
        presetLabel.title = baseLabel + '（当前生效世界书：' + wbInfo.effectiveCount + ' 本）';
      } else {
        presetLabel.title = baseLabel;
      }
    }
  }

  // ===== 模型切换弹窗 =====
  async function openModelPickerModal(page) {
    await refreshEffectiveApi();
    var api = _state.effectiveApi || { source: 'primary', sourceLabel: '弯弯机主 API', model: '', defaultModel: '', fetchedModels: [] };
    var currentModel = api.model || '';

    var candidates = [];
    var pushCandidate = function(m) {
      var clean = String(m || '').trim();
      if (clean && candidates.indexOf(clean) === -1) candidates.push(clean);
    };
    pushCandidate(currentModel);
    pushCandidate(api.defaultModel);
    (api.fetchedModels || []).forEach(pushCandidate);

    function renderCandidateButtons(list) {
      if (!list.length) {
        return '<div class="aiw-picker-empty">暂无缓存模型，可点击右上角「拉取列表」或在下方手动输入模型名。</div>';
      }
      return list.map(function(m) {
        var active = m === currentModel ? ' is-selected' : '';
        return (
          '<button type="button" class="aiw-picker-item' + active + '" data-pick-model="' + escapeHtml(m) + '">' +
            '<span class="aiw-picker-icon"><i class="fa-solid fa-microchip"></i></span>' +
            '<div class="aiw-picker-text">' +
              '<div class="aiw-picker-title">' + escapeHtml(m) + '</div>' +
            '</div>' +
            '<span class="aiw-picker-check">' + (m === currentModel ? '<i class="fa-solid fa-check"></i>' : '') + '</span>' +
          '</button>'
        );
      }).join('');
    }

    var bodyHtml =
      '<div class="aiw-model-picker-source">' +
        '<span>当前通道：<strong>' + escapeHtml(api.sourceLabel || '弯弯机主 API') + '</strong></span>' +
        '<button type="button" class="aiw-inline-link-btn" id="aiw-mp-goto-api">API 设置</button>' +
      '</div>' +
      '<div class="aiw-model-manual-row">' +
        '<input type="text" class="aiw-field-input" id="aiw-mp-manual-input" value="' + escapeHtml(currentModel) + '" placeholder="手动输入模型名称并应用...">' +
        '<button type="button" class="aiw-st-btn-primary aiw-st-btn-sm" id="aiw-mp-apply-manual">切换</button>' +
      '</div>' +
      '<div class="aiw-model-list-head">' +
        '<span>可选模型</span>' +
        '<button type="button" class="aiw-inline-link-btn" id="aiw-mp-refresh-models"><i class="fa-solid fa-arrows-rotate"></i> 拉取列表</button>' +
      '</div>' +
      '<div class="aiw-picker-list aiw-model-picker-list" id="aiw-mp-list">' + renderCandidateButtons(candidates) + '</div>';

    var modal = showInlineModal(page, '选择知屿模型', bodyHtml, '');
    if (!modal) return;

    async function applyChosenModel(modelName) {
      var clean = String(modelName || '').trim();
      if (!clean) {
        notifyToast('请输入或选择有效模型名称');
        return;
      }
      _state.selectedModel = clean;
      if (S()) await S().saveSelectedModel(clean);
      if (_state.activeChat) {
        _state.activeChat.model = clean;
        if (S()) {
          _state.activeChat = await S().saveChat({
            id: _state.activeChat.id,
            model: clean,
            updatedAt: Date.now()
          });
        }
      }
      await refreshEffectiveApi();
      syncContextStrip(page);
      closeInlineModal(page);
      notifyToast('已切换知屿模型：' + clean);
    }

    function bindListClicks() {
      modal.querySelectorAll('[data-pick-model]').forEach(function(btn) {
        btn.addEventListener('click', function() {
          applyChosenModel(btn.getAttribute('data-pick-model'));
        });
      });
    }
    bindListClicks();

    modal.querySelector('#aiw-mp-apply-manual').addEventListener('click', function() {
      applyChosenModel(modal.querySelector('#aiw-mp-manual-input').value);
    });

    modal.querySelector('#aiw-mp-goto-api').addEventListener('click', function() {
      closeInlineModal(page);
      openSettingsView(page, 'custom-api');
    });

    var refreshBtn = modal.querySelector('#aiw-mp-refresh-models');
    refreshBtn.addEventListener('click', async function() {
      if (!AI() || typeof AI().fetchModels !== 'function') return;
      if (!api.url || !api.key) {
        notifyToast('请先配置 API 的 Base URL 和 Key');
        return;
      }
      var oldHtml = refreshBtn.innerHTML;
      refreshBtn.disabled = true;
      refreshBtn.textContent = '拉取中...';
      try {
        var models = await AI().fetchModels({ url: api.url, key: api.key });
        if (api.source === 'custom' && S()) {
          await S().saveCustomApiConfig({ fetchedModels: models });
        }
        models.forEach(pushCandidate);
        modal.querySelector('#aiw-mp-list').innerHTML = renderCandidateButtons(candidates);
        bindListClicks();
        notifyToast('已加载 ' + models.length + ' 个模型');
      } catch (err) {
        notifyToast((err && err.message) || '拉取模型失败');
      } finally {
        refreshBtn.disabled = false;
        refreshBtn.innerHTML = oldHtml;
      }
    });
  }

  // ===== 预设切换弹窗（新建对话与聊天中均可切换） =====
  async function openPresetPickerModal(page) {
    if (S()) {
      _state.presets = await S().listPresets();
      _state.defaultPreset = _state.presets.find(function(p) { return p.isDefault; }) || _state.presets[0] || null;
      if (typeof S().listWorldBooks === 'function') {
        _state.worldbooks = await S().listWorldBooks();
      }
    }
    var currentPreset = resolveEffectivePresetForState();
    var currentId = currentPreset ? currentPreset.id : '';
    var list = _state.presets || [];

    var itemsHtml = list.map(function(p) {
      var active = p.id === currentId ? ' is-selected' : '';
      var wbInfo = (S() && typeof S().resolveEffectiveWorldBooksFromData === 'function')
        ? S().resolveEffectiveWorldBooksFromData(p, _state.worldbooks)
        : { presetCount: 0, effectiveCount: 0 };
      var wbBadge = wbInfo.presetCount > 0
        ? (' <span class="aiw-mini-badge">世界书 ' + wbInfo.presetCount + '</span>')
        : '';
      return (
        '<button type="button" class="aiw-picker-item' + active + '" data-pick-preset="' + escapeHtml(p.id) + '">' +
          '<span class="aiw-picker-icon">' +
            (p.avatarType === 'image' && p.avatarValue
              ? '<img class="aiw-picker-avatar-img" src="' + escapeHtml(p.avatarValue) + '" alt="预设">'
              : '<i class="' + escapeHtml(p.avatarValue || 'fa-solid fa-wand-magic-sparkles') + '"></i>') +
          '</span>' +
          '<div class="aiw-picker-text">' +
            '<div class="aiw-picker-title">' + escapeHtml(p.name) + (p.isDefault ? ' <span class="aiw-mini-badge">默认</span>' : '') + wbBadge + '</div>' +
            '<div class="aiw-picker-desc">' + escapeHtml(p.description || ('风格：' + (p.replyStyle || '温和自然'))) + '</div>' +
          '</div>' +
          '<span class="aiw-picker-check">' + (p.id === currentId ? '<i class="fa-solid fa-check"></i>' : '') + '</span>' +
        '</button>'
      );
    }).join('');

    var bodyHtml =
      '<div class="aiw-model-picker-source">' +
        '<span>选择当前对话使用的角色预设与系统提示词</span>' +
        '<button type="button" class="aiw-inline-link-btn" id="aiw-pp-manage">管理预设</button>' +
      '</div>' +
      '<div class="aiw-picker-list">' +
        itemsHtml +
        '<button type="button" class="aiw-picker-item' + (!currentPreset ? ' is-selected' : '') + '" data-pick-preset="__none__">' +
          '<span class="aiw-picker-icon"><i class="fa-regular fa-comment"></i></span>' +
          '<div class="aiw-picker-text">' +
            '<div class="aiw-picker-title">自由对话（不使用预设）</div>' +
            '<div class="aiw-picker-desc">仅保留基础规则与个性化设置</div>' +
          '</div>' +
          '<span class="aiw-picker-check">' + (!currentPreset ? '<i class="fa-solid fa-check"></i>' : '') + '</span>' +
        '</button>' +
      '</div>';

    var modal = showInlineModal(page, '切换角色预设', bodyHtml, '');
    if (!modal) return;

    modal.querySelector('#aiw-pp-manage').addEventListener('click', function() {
      closeInlineModal(page);
      openSettingsView(page, 'presets');
    });

    modal.querySelectorAll('[data-pick-preset]').forEach(function(btn) {
      btn.addEventListener('click', async function() {
        var pid = btn.getAttribute('data-pick-preset');
        var chosen = pid === '__none__' ? null : list.find(function(p) { return p.id === pid; }) || null;
        _state.activePreset = chosen;
        _state.explicitNoPreset = (pid === '__none__');

        if (_state.activeChat && S()) {
          _state.activeChat = await S().saveChat({
            id: _state.activeChat.id,
            presetId: chosen ? chosen.id : '',
            presetSnapshot: chosen ? S().buildPresetSnapshot(chosen) : null,
            updatedAt: Date.now()
          });
        }

        syncContextStrip(page);
        var wbInfo = _state.effectiveWorldBooksInfo;
        if (_state.messages.length === 0) updateMainStage(page);
        closeInlineModal(page);
        if (chosen) {
          var wbSuffix = wbInfo && wbInfo.effectiveCount > 0
            ? ('（已关联 ' + wbInfo.effectiveCount + ' 本世界书）')
            : '';
          notifyToast('已切换预设：' + chosen.name + wbSuffix);
        } else {
          notifyToast('已切换为自由对话');
        }
      });
    });
  }

  // ===== 侧边栏聊天历史列表渲染与管理 =====
  async function reloadChatList(page) {
    if (!S()) return;
    var q = String(_state.searchQuery || '').trim();
    _state.chats = q ? await S().searchChats(q) : await S().listChats();
    if (typeof S().listProjects === 'function') {
      _state.projects = await S().listProjects();
    }
    renderSidebarProjects(page);
    renderSidebarProjects(page);
    renderSidebarChats(page);
  }

  function openChatActionsModal(page, chat) {
    if (!chat) return;
    var bodyHtml =
      '<div class="aiw-picker-list">' +
        '<button type="button" class="aiw-picker-item" data-chat-op="rename">' +
          '<span class="aiw-picker-icon"><i class="fa-regular fa-pen-to-square"></i></span>' +
          '<div class="aiw-picker-text"><div class="aiw-picker-title">重命名标题</div></div>' +
        '</button>' +
        '<button type="button" class="aiw-picker-item" data-chat-op="pin">' +
          '<span class="aiw-picker-icon"><i class="fa-solid fa-thumbtack"></i></span>' +
          '<div class="aiw-picker-text"><div class="aiw-picker-title">' + (chat.pinned ? '取消置顶' : '置顶对话') + '</div></div>' +
        '</button>' +
        '<button type="button" class="aiw-picker-item" data-chat-op="project">' +
          '<span class="aiw-picker-icon"><i class="fa-regular fa-folder"></i></span>' +
          '<div class="aiw-picker-text"><div class="aiw-picker-title">' + (chat.projectId ? '变更所属项目 / 移出' : '移动到项目') + '</div></div>' +
        '</button>' +
        '<button type="button" class="aiw-picker-item" data-chat-op="toggle-global-lib">' +
          '<span class="aiw-picker-icon"><i class="fa-solid fa-book-open-reader"></i></span>' +
          '<div class="aiw-picker-text"><div class="aiw-picker-title">全局资料库访问：' + (chat.allowGlobalLibrary === false ? '已关闭（点击开启）' : '已开启（点击关闭）') + '</div></div>' +
        '</button>' +
        '<button type="button" class="aiw-picker-item is-danger-item" data-chat-op="delete">' +
          '<span class="aiw-picker-icon"><i class="fa-regular fa-trash-can"></i></span>' +
          '<div class="aiw-picker-text"><div class="aiw-picker-title">删除对话</div></div>' +
        '</button>' +
      '</div>';

    var modal = showInlineModal(page, chat.title || '对话操作', bodyHtml, '');
    if (!modal) return;

    modal.querySelector('[data-chat-op="rename"]').addEventListener('click', function() {
      var renameModal = showInlineModal(
        page,
        '重命名对话',
        '<label class="aiw-field-label" for="aiw-rename-input">对话标题</label>' +
        '<input type="text" class="aiw-field-input" id="aiw-rename-input" maxlength="80" value="' + escapeHtml(chat.title || '') + '" placeholder="输入新标题">',
        '<button type="button" class="aiw-st-btn-secondary" id="aiw-ren-cancel">取消</button>' +
        '<button type="button" class="aiw-st-btn-primary" id="aiw-ren-save">保存</button>'
      );
      if (!renameModal) return;
      var inputEl = renameModal.querySelector('#aiw-rename-input');
      setTimeout(function() { try { inputEl.focus(); inputEl.select(); } catch (_) {} }, 60);
      renameModal.querySelector('#aiw-ren-cancel').addEventListener('click', function() { closeInlineModal(page); });
      renameModal.querySelector('#aiw-ren-save').addEventListener('click', async function() {
        var nextTitle = inputEl.value.trim();
        if (!nextTitle) {
          notifyToast('标题不能为空');
          return;
        }
        var updated = await S().renameChat(chat.id, nextTitle);
        if (_state.activeChat && _state.activeChat.id === chat.id && updated) {
          _state.activeChat = updated;
          updateMainStage(page);
        }
        closeInlineModal(page);
        await reloadChatList(page);
        notifyToast('已重命名');
      });
    });

    modal.querySelector('[data-chat-op="pin"]').addEventListener('click', async function() {
      var updated = await S().togglePinChat(chat.id);
      if (_state.activeChat && _state.activeChat.id === chat.id && updated) {
        _state.activeChat = updated;
      }
      closeInlineModal(page);
      await reloadChatList(page);
      notifyToast(updated && updated.pinned ? '已置顶对话' : '已取消置顶');
    });

    var projOpBtn = modal.querySelector('[data-chat-op="project"]');
    if (projOpBtn) {
      projOpBtn.addEventListener('click', function() {
        closeInlineModal(page);
        if (global.AiWorkspaceProjects && typeof global.AiWorkspaceProjects.openChatAssignProjectModal === 'function') {
          global.AiWorkspaceProjects.openChatAssignProjectModal(page, chat, async function() {
            await reloadChatList(page);
          });
        } else {
          notifyToast('项目模块尚未加载');
        }
      });
    }

    var globalLibOpBtn = modal.querySelector('[data-chat-op="toggle-global-lib"]');
    if (globalLibOpBtn) {
      globalLibOpBtn.addEventListener('click', async function() {
        var nextAllow = chat.allowGlobalLibrary === false;
        chat.allowGlobalLibrary = nextAllow;
        if (S() && typeof S().saveChat === 'function') {
          var saved = await S().saveChat(chat);
          if (_state.activeChat && _state.activeChat.id === chat.id && saved) {
            _state.activeChat = saved;
          }
        }
        closeInlineModal(page);
        if (nextAllow && chat.projectId) {
          notifyToast('已开启本对话的全局资料库访问（仍需项目设置同时开启）');
        } else {
          notifyToast(nextAllow ? '已开启本对话的全局资料库访问' : '已关闭本对话的全局资料库访问');
        }
      });
    }

    modal.querySelector('[data-chat-op="delete"]').addEventListener('click', function() {
      var confirmModal = showInlineModal(
        page,
        '删除对话',
        '<p class="aiw-st-modal-msg">确定要删除「' + escapeHtml(chat.title || '该对话') + '」吗？删除后无法恢复，但不会影响弯弯机微信记录。</p>',
        '<button type="button" class="aiw-st-btn-secondary" id="aiw-del-cancel">取消</button>' +
        '<button type="button" class="aiw-st-btn-danger" id="aiw-del-ok">确认删除</button>'
      );
      if (!confirmModal) return;
      confirmModal.querySelector('#aiw-del-cancel').addEventListener('click', function() { closeInlineModal(page); });
      confirmModal.querySelector('#aiw-del-ok').addEventListener('click', async function() {
        await S().deleteChat(chat.id);
        if (_state.activeChatId === chat.id) {
          if (_state.isStreaming && _state.abortController) {
            try { _state.abortController.abort(); } catch (_) {}
          }
          _state.activeChatId = null;
          _state.activeChat = null;
          _state.messages = [];
          _state.explicitNoPreset = false;
          _state.activePreset = (!_state.general || _state.general.autoUseDefaultPreset !== false)
            ? _state.defaultPreset
            : null;
          await refreshEffectiveApi();
          syncContextStrip(page);
          updateMainStage(page);
        }
        closeInlineModal(page);
        await reloadChatList(page);
        notifyToast('对话已删除');
      });
    });
  }

  function renderSidebarProjects(page) {
    if (!page) return;
    var listEl = page.querySelector('#aiw-sb-projects-list');
    var toggleBtn = page.querySelector('#aiw-sb-projects-toggle');
    var chevEl = page.querySelector('#aiw-sb-projects-chevron');
    if (!listEl) return;

    var collapsed = !!_state.projectsSectionCollapsed;
    listEl.hidden = collapsed;
    if (toggleBtn) toggleBtn.setAttribute('aria-expanded', collapsed ? 'false' : 'true');
    if (chevEl) chevEl.className = 'fa-solid ' + (collapsed ? 'fa-angle-right' : 'fa-angle-down') + ' aiw-sb-projects-chevron';
    if (collapsed) return;

    var projects = Array.isArray(_state.projects) ? _state.projects : [];
    var allChats = Array.isArray(_state.chats) ? _state.chats : [];
    var q = String(_state.searchQuery || '').trim().toLowerCase();

    if (projects.length === 0) {
      listEl.innerHTML =
        '<button type="button" class="aiw-sb-proj-create-hint" id="aiw-sb-proj-empty-manage">' +
          '<i class="fa-solid fa-plus"></i> 创建第一个项目' +
        '</button>';
      var emptyBtn = listEl.querySelector('#aiw-sb-proj-empty-manage');
      if (emptyBtn) {
        emptyBtn.addEventListener('click', function() {
          setSidebarOpen(page, false);
          if (global.AiWorkspaceProjects && typeof global.AiWorkspaceProjects.openProjectsCenter === 'function') {
            global.AiWorkspaceProjects.openProjectsCenter(page);
          }
        });
      }
      return;
    }

    var iconRenderer = (global.AiWorkspaceProjects && typeof global.AiWorkspaceProjects.renderProjectIconHtml === 'function')
      ? global.AiWorkspaceProjects.renderProjectIconHtml
      : function(ic) { return '<i class="' + escapeHtml(ic || 'fa-solid fa-folder') + '"></i>'; };

    var html = projects.map(function(proj) {
      var projChats = allChats.filter(function(c) { return c && c.projectId === proj.id; });
      var isExpanded = !!_state.expandedProjects[proj.id] || (!!q && projChats.length > 0);
      var hasActive = (_state.activeProjectHomeId === proj.id) || projChats.some(function(c) { return c.id === _state.activeChatId; });
      var color = proj.color || '#ec4899';
      var limit = Number(_state.projectVisibleLimit[proj.id]) || 5;
      var visibleChats = projChats.slice(0, limit);
      var remaining = Math.max(0, projChats.length - visibleChats.length);

      var chatsHtml = '';
      if (isExpanded) {
        if (visibleChats.length === 0) {
          chatsHtml = '<div class="aiw-sb-proj-chats"><div class="aiw-sb-proj-empty">暂无聊天</div></div>';
        } else {
          chatsHtml =
            '<div class="aiw-sb-proj-chats">' +
              visibleChats.map(function(c) {
                var activeCls = _state.activeChatId === c.id ? ' active' : '';
                return (
                  '<div class="aiw-chat-row aiw-sb-proj-chat-row' + activeCls + '">' +
                    '<button type="button" class="aiw-chat-item' + activeCls + '" data-proj-chat-id="' + escapeHtml(c.id) + '">' +
                      '<span class="aiw-chat-item-title">' + escapeHtml(c.title || '新对话') + '</span>' +
                      (c.pinned ? '<span class="aiw-chat-item-pin" title="已置顶"><i class="fa-solid fa-thumbtack"></i></span>' : '') +
                    '</button>' +
                    '<button type="button" class="aiw-chat-more-btn" data-chat-more="' + escapeHtml(c.id) + '" aria-label="对话操作">' +
                      '<i class="fa-solid fa-ellipsis"></i>' +
                    '</button>' +
                  '</div>'
                );
              }).join('') +
              (remaining > 0
                ? '<button type="button" class="aiw-sb-proj-show-more" data-proj-show-more="' + escapeHtml(proj.id) + '">显示更多（还有 ' + remaining + ' 条）</button>'
                : '') +
            '</div>';
        }
      }

      return (
        '<div class="aiw-sb-proj-group' + (isExpanded ? ' is-expanded' : '') + (hasActive ? ' has-active' : '') + '" data-sb-proj-id="' + escapeHtml(proj.id) + '">' +
          '<div class="aiw-sb-proj-row' + (hasActive ? ' is-active' : '') + '">' +
            '<button type="button" class="aiw-sb-proj-main" data-proj-toggle="' + escapeHtml(proj.id) + '" aria-expanded="' + (isExpanded ? 'true' : 'false') + '">' +
              '<span class="aiw-sb-proj-icon" style="color:' + escapeHtml(color) + ';">' + iconRenderer(proj.icon) + '</span>' +
              '<span class="aiw-sb-proj-name">' + escapeHtml(proj.name) + '</span>' + (proj.pinned ? '<span class="aiw-sb-proj-pin" title="已置顶"><i class="fa-solid fa-thumbtack"></i></span>' : '') +
            '</button>' +
            '<div class="aiw-sb-proj-actions">' +
              '<button type="button" class="aiw-sb-proj-action-btn" data-proj-new-chat="' + escapeHtml(proj.id) + '" title="在项目中新建聊天"><i class="fa-regular fa-pen-to-square"></i></button>' +
              '<button type="button" class="aiw-sb-proj-action-btn" data-proj-more="' + escapeHtml(proj.id) + '" title="项目操作"><i class="fa-solid fa-ellipsis"></i></button>' +
            '</div>' +
          '</div>' +
          chatsHtml +
        '</div>'
      );
    }).join('');

    listEl.innerHTML = html;

    listEl.querySelectorAll('[data-proj-toggle]').forEach(function(btn) {
      btn.addEventListener('click', function() {
        var pid = btn.getAttribute('data-proj-toggle');
        _state.expandedProjects[pid] = !_state.expandedProjects[pid];
        saveSidebarProjUiState();
        renderSidebarProjects(page);
      });
    });

    listEl.querySelectorAll('[data-proj-new-chat]').forEach(function(btn) {
      btn.addEventListener('click', async function(e) {
        e.stopPropagation();
        var pid = btn.getAttribute('data-proj-new-chat');
        _state.expandedProjects[pid] = true;
        saveSidebarProjUiState();
        setSidebarOpen(page, false);
        await createNewChatInProject(page, pid);
      });
    });

    listEl.querySelectorAll('[data-proj-more]').forEach(function(btn) {
      btn.addEventListener('click', function(e) {
        e.stopPropagation();
        var pid = btn.getAttribute('data-proj-more');
        var proj = projects.find(function(p) { return p && p.id === pid; });
        if (!proj || !global.AiWorkspaceProjects) return;
        if (typeof global.AiWorkspaceProjects.openProjectPopoverMenu === 'function') {
          global.AiWorkspaceProjects.openProjectPopoverMenu(page, proj, btn, {
            onOpenHome: function(targetPid) {
              setSidebarOpen(page, false);
              openProjectHome(page, targetPid);
            },
            onDone: function() {
              reloadChatList(page);
              if (_state.activeProjectHomeId === proj.id) {
                renderProjectHomeStage(page);
              }
            },
            onDeleted: function() {
              if (_state.activeProjectHomeId === proj.id) {
                _state.activeProjectHomeId = null;
                startNewChat(page, true);
              }
              reloadChatList(page);
            }
          });
        } else if (typeof global.AiWorkspaceProjects.openProjectQuickActionsModal === 'function') {
          global.AiWorkspaceProjects.openProjectQuickActionsModal(page, proj, function() {
            reloadChatList(page);
          });
        }
      });
    });

    listEl.querySelectorAll('[data-proj-show-more]').forEach(function(btn) {
      btn.addEventListener('click', function(e) {
        e.stopPropagation();
        var pid = btn.getAttribute('data-proj-show-more');
        var cur = Number(_state.projectVisibleLimit[pid]) || 5;
        _state.projectVisibleLimit[pid] = cur + 10;
        renderSidebarProjects(page);
      });
    });

    listEl.querySelectorAll('[data-proj-chat-id]').forEach(function(btn) {
      btn.addEventListener('click', async function() {
        if (_state.isStreaming) {
          notifyToast('请先停止当前回答再切换对话');
          return;
        }
        var cid = btn.getAttribute('data-proj-chat-id');
        setSidebarOpen(page, false);
        await loadChatIntoState(page, cid);
      });
    });

    listEl.querySelectorAll('.aiw-chat-more-btn[data-chat-more]').forEach(function(btn) {
      btn.addEventListener('click', function(e) {
        e.stopPropagation();
        var cid = btn.getAttribute('data-chat-more');
        var target = allChats.find(function(c) { return c && c.id === cid; });
        if (target) openChatActionsModal(page, target);
      });
    });
  }

  function renderSidebarChats(page) {
    if (!page) return;
    var list = Array.isArray(_state.chats) ? _state.chats : [];
    // 项目聊天仅在所属项目下展示，不在普通聊天分区重复出现
    var normalList = list.filter(function(item) { return item && !item.projectId; });
    var pinned = normalList.filter(function(item) { return item.pinned; });
    var recent = normalList.filter(function(item) { return !item.pinned; });

    var pinnedList = page.querySelector('#aiw-pinned-list');
    var recentList = page.querySelector('#aiw-recent-list');
    var pinnedSec = page.querySelector('#aiw-pinned-section');
    var recentSec = page.querySelector('#aiw-recent-section');

    function renderItems(items) {
      return items.map(function(item) {
        var activeCls = _state.activeChatId === item.id ? ' active' : '';
        return (
          '<div class="aiw-chat-row' + activeCls + '">' +
            '<button type="button" class="aiw-chat-item' + activeCls + '" data-chat-id="' + escapeHtml(item.id) + '">' +
              '<span class="aiw-chat-item-title">' + escapeHtml(item.title || '新对话') + '</span>' +
              (item.pinned ? '<span class="aiw-chat-item-pin" title="已置顶"><i class="fa-solid fa-thumbtack"></i></span>' : '') +
            '</button>' +
            '<button type="button" class="aiw-chat-more-btn" data-chat-more="' + escapeHtml(item.id) + '" aria-label="对话操作">' +
              '<i class="fa-solid fa-ellipsis"></i>' +
            '</button>' +
          '</div>'
        );
      }).join('');
    }

    if (pinnedList) pinnedList.innerHTML = pinned.length ? renderItems(pinned) : '';
    if (pinnedSec) pinnedSec.hidden = pinned.length === 0;

    if (recentList) {
      if (recent.length) {
        recentList.innerHTML = renderItems(recent);
      } else if (!pinned.length) {
        recentList.innerHTML = '<div class="aiw-chat-empty">' + (_state.searchQuery.trim() ? '没有匹配的聊天记录' : '暂无历史对话，发送消息即自动保存') + '</div>';
      } else {
        recentList.innerHTML = '';
      }
    }
    if (recentSec) {
      recentSec.hidden = recent.length === 0 && pinned.length > 0;
    }

    page.querySelectorAll('.aiw-chat-item[data-chat-id]').forEach(function(btn) {
      btn.addEventListener('click', async function() {
        if (_state.isStreaming) {
          notifyToast('请先停止当前回答再切换对话');
          return;
        }
        var chatId = btn.getAttribute('data-chat-id');
        var loaded = S() ? await S().getChat(chatId) : null;
        if (!loaded) return;
        _state.activeProjectHomeId = null;
        _state.activeChatId = loaded.id;
        _state.activeChat = loaded;
        _state.messages = Array.isArray(loaded.messages) ? loaded.messages.slice() : [];
        _state.quotedMessage = null;
        syncQuoteBarUI(page);
        if (loaded.presetId || loaded.presetSnapshot) {
          _state.explicitNoPreset = false;
          _state.activePreset = (_state.presets || []).find(function(p) { return p && p.id === loaded.presetId; }) || loaded.presetSnapshot || null;
        } else {
          _state.explicitNoPreset = true;
          _state.activePreset = null;
        }
        if (loaded.model) {
          _state.selectedModel = loaded.model;
          if (S()) await S().saveSelectedModel(loaded.model);
        }
        await refreshEffectiveApi();
        setSidebarOpen(page, false);
        syncContextStrip(page);
        updateMainStage(page);
        renderSidebarProjects(page);
    renderSidebarChats(page);
      });
    });

    page.querySelectorAll('#aiw-pinned-list .aiw-chat-more-btn[data-chat-more], #aiw-recent-list .aiw-chat-more-btn[data-chat-more]').forEach(function(btn) {
      btn.addEventListener('click', function(e) {
        e.stopPropagation();
        var chatId = btn.getAttribute('data-chat-more');
        var target = list.find(function(c) { return c.id === chatId; });
        if (target) openChatActionsModal(page, target);
      });
    });
  }

  // ===== 主聊天区渲染与单条流式消息更新 =====
  var TRANSLATION_TARGETS = [
    { lang: 'zh-CN', label: '简体中文', hint: 'Chinese (Simplified)' },
    { lang: 'en', label: 'English（英文）', hint: 'English' },
    { lang: 'zh-TW', label: '繁體中文', hint: 'Chinese (Traditional)' },
    { lang: 'ja', label: '日本語（日语）', hint: 'Japanese' },
    { lang: 'ko', label: '한국어（韩语）', hint: 'Korean' },
    { lang: 'fr', label: 'Français（法语）', hint: 'French' },
    { lang: 'de', label: 'Deutsch（德语）', hint: 'German' },
    { lang: 'es', label: 'Español（西班牙语）', hint: 'Spanish' }
  ];

  function isMessageFavoritedInState(msgId) {
    if (!msgId) return false;
    var activeChatId = _state.activeChat ? _state.activeChat.id : '';
    return (_state.favorites || []).some(function(fav) {
      if (!fav) return false;
      if (activeChatId && fav.chatId) {
        return fav.chatId === activeChatId && fav.messageId === msgId;
      }
      return fav.messageId === msgId;
    });
  }

  function renderTranslationPanelHtml(m) {
    if (!m || m.role !== 'assistant' || m.streaming) return '';
    var pending = _state.translatingMap && _state.translatingMap[m.id];
    if (pending) {
      return (
        '<div class="aiw-msg-trans-card is-loading">' +
          '<div class="aiw-msg-trans-head">' +
            '<span class="aiw-msg-trans-title"><i class="fa-solid fa-language"></i> 正在翻译为 ' + escapeHtml(pending.label) + '...</span>' +
          '</div>' +
          '<div class="aiw-msg-trans-loading"><span class="aiw-pulse-dot"></span><span>保持原文不变，正在生成译文</span></div>' +
        '</div>'
      );
    }

    var translations = m.translations && typeof m.translations === 'object' ? m.translations : null;
    if (!translations) return '';
    var langKeys = Object.keys(translations);
    if (!langKeys.length) return '';

    var activePref = _state.activeTranslationLangMap && _state.activeTranslationLangMap[m.id];
    if (activePref === '__hidden__') return '';

    var activeLang = activePref && translations[activePref] ? activePref : '';
    if (!activeLang) {
      langKeys.sort(function(a, b) {
        return (translations[b].updatedAt || 0) - (translations[a].updatedAt || 0);
      });
      activeLang = langKeys[0];
    }
    var item = translations[activeLang];
    if (!item || !item.text) return '';

    var langPills = langKeys.length > 1
      ? '<div class="aiw-msg-trans-langs">' + langKeys.map(function(lk) {
          var t = translations[lk];
          return '<button type="button" class="aiw-msg-trans-lang-pill' + (lk === activeLang ? ' is-active' : '') + '" data-msg-act="switch-trans-lang" data-msg-id="' + escapeHtml(m.id) + '" data-trans-lang="' + escapeHtml(lk) + '">' + escapeHtml((t && t.langLabel) || lk) + '</button>';
        }).join('') + '</div>'
      : '';

    return (
      '<div class="aiw-msg-trans-card">' +
        '<div class="aiw-msg-trans-head">' +
          '<span class="aiw-msg-trans-title"><i class="fa-solid fa-language"></i> 译文 · ' + escapeHtml(item.langLabel || activeLang) + '</span>' +
          '<div class="aiw-msg-trans-ops">' +
            '<button type="button" class="aiw-msg-trans-op" data-msg-act="translate" data-msg-id="' + escapeHtml(m.id) + '" title="选择目标语言或重新翻译">切换语言</button>' +
            '<button type="button" class="aiw-msg-trans-op" data-msg-act="copy-trans" data-msg-id="' + escapeHtml(m.id) + '" data-trans-lang="' + escapeHtml(activeLang) + '" title="复制译文">复制译文</button>' +
            '<button type="button" class="aiw-msg-trans-op" data-msg-act="hide-trans" data-msg-id="' + escapeHtml(m.id) + '" title="收起译文">收起</button>' +
          '</div>' +
        '</div>' +
        langPills +
        '<div class="aiw-msg-trans-body">' + renderMarkdownHtml(item.text) + '</div>' +
      '</div>'
    );
  }

  function renderMessageItemHtml(m, idx, totalCount) {
    if (m.role === 'user') {
      var badge = m.deepThink
        ? '<div class="aiw-msg-badge"><i class="fa-regular fa-lightbulb"></i><span>深入思考</span></div>'
        : '';
      var quoteHtml = '';
      if (m.quote && m.quote.content) {
        var qRole = m.quote.role === 'assistant' ? '引用知屿回复' : '引用先前消息';
        var qText = m.quote.content.length > 90 ? (m.quote.content.slice(0, 90) + '…') : m.quote.content;
        quoteHtml =
          '<div class="aiw-msg-quote-ref">' +
            '<div class="aiw-msg-quote-ref-role"><i class="fa-solid fa-reply"></i> ' + escapeHtml(qRole) + '</div>' +
            '<div class="aiw-msg-quote-ref-text">' + escapeHtml(qText) + '</div>' +
          '</div>';
      }
      var attHtml = '';
      if (Array.isArray(m.attachments) && m.attachments.length > 0) {
        attHtml = '<div class="aiw-msg-att-list">' + m.attachments.map(function(att) {
          return '<span class="aiw-msg-att-chip"><i class="fa-regular fa-file"></i> ' + escapeHtml(att.name) + ' <small>(' + escapeHtml(att.category || '文件') + ')</small></span>';
        }).join('') + '</div>';
      }
      var userMetaHtml = m.editedAt ? '<span class="aiw-msg-edited-tag">已编辑</span>' : '';
      var userActionsHtml =
        '<div class="aiw-msg-actions is-user-actions">' +
          userMetaHtml +
          '<button type="button" class="aiw-msg-act-btn" data-msg-act="copy" data-msg-id="' + escapeHtml(m.id) + '" title="复制消息"><i class="fa-regular fa-copy"></i> 复制</button>' +
          '<button type="button" class="aiw-msg-act-btn" data-msg-act="edit" data-msg-id="' + escapeHtml(m.id) + '" title="编辑消息"><i class="fa-regular fa-pen-to-square"></i> 编辑</button>' +
          '<button type="button" class="aiw-msg-act-btn is-more-btn" data-msg-act="more" data-msg-id="' + escapeHtml(m.id) + '" title="更多消息操作" aria-label="更多消息操作"><i class="fa-solid fa-ellipsis"></i></button>' +
        '</div>';
      return (
        '<div class="aiw-msg-row is-user" data-msg-id="' + escapeHtml(m.id) + '">' +
          badge +
          quoteHtml +
          attHtml +
          '<div class="aiw-msg-bubble">' + escapeHtml(m.content) + '</div>' +
          userActionsHtml +
        '</div>'
      );
    }

    var bodyHtml = '';
    if (m.content) {
      bodyHtml = renderMarkdownHtml(m.content);
    } else if (m.streaming) {
      bodyHtml = '<div class="aiw-streaming-placeholder"><span class="aiw-pulse-dot"></span><span>正在思考并生成回答...</span></div>';
    }

    var statusLine = '';
    if (m.streaming && m.content) {
      statusLine = '<div class="aiw-msg-status"><span class="aiw-pulse-dot"></span><span>正在输出...</span></div>';
    } else if (m.aborted) {
      statusLine = '<div class="aiw-msg-status is-aborted"><i class="fa-regular fa-circle-stop"></i><span>已停止生成</span></div>';
    }

    var errorHtml = '';
    if (m.error) {
      errorHtml =
        '<div class="aiw-msg-error-card">' +
          '<div class="aiw-msg-error-head"><i class="fa-solid fa-triangle-exclamation"></i><span>请求出错</span></div>' +
          '<div class="aiw-msg-error-text">' + escapeHtml(m.error) + '</div>' +
          '<button type="button" class="aiw-msg-retry-btn" data-msg-act="regen" data-msg-id="' + escapeHtml(m.id) + '">' +
            '<i class="fa-solid fa-rotate-right"></i> 重试生成' +
          '</button>' +
        '</div>';
    }

    var toolCallsHtml = renderToolCallsHtml(m);
    var translationHtml = renderTranslationPanelHtml(m);
    var retrievalPillHtml = m.retrievalStatus
      ? '<div class="aiw-retrieval-pill"><i class="fa-solid fa-magnifying-glass"></i><span>' + escapeHtml(m.retrievalStatus) + '</span></div>'
      : '';
    var citationsHtml = '';
    if (!m.streaming && Array.isArray(m.sourceCitations) && m.sourceCitations.length > 0) {
      citationsHtml = '<div class="aiw-cite-list"><span class="aiw-cite-label"><i class="fa-solid fa-quote-left"></i> 参考来源</span>' +
        m.sourceCitations.map(function(ct) {
          var pageTag = ct.pageNumber ? (' · 第' + ct.pageNumber + '页') : '';
          var scopeBadge = ct.scope === 'project' ? '项目' : '资料库';
          return '<button type="button" class="aiw-cite-chip" data-cite-scope="' + escapeHtml(ct.scope || 'global') + '" data-cite-file-id="' + escapeHtml(ct.fileId || '') + '" data-cite-file-name="' + escapeHtml(ct.fileName || '') + '" data-cite-page="' + escapeHtml(ct.pageNumber ? String(ct.pageNumber) : '') + '" title="点击预览来源文件">' +
            '<span class="aiw-cite-scope">' + scopeBadge + '</span>' +
            '<span class="aiw-cite-name">' + escapeHtml(ct.fileName || '未命名文件') + escapeHtml(pageTag) + '</span>' +
          '</button>';
        }).join('') +
      '</div>';
    }

    var actionsHtml = '';
    if (!m.streaming) {
      var isLastAssistant = idx === totalCount - 1;
      var editedBadge = m.editedAt ? '<span class="aiw-msg-edited-tag">已编辑</span>' : '';
      actionsHtml =
        '<div class="aiw-msg-actions">' +
          '<button type="button" class="aiw-msg-act-btn" data-msg-act="copy" data-msg-id="' + escapeHtml(m.id) + '" title="复制回复"><i class="fa-regular fa-copy"></i> 复制</button>' +
          '<button type="button" class="aiw-msg-act-btn' + (isLastAssistant ? ' is-primary-act' : '') + '" data-msg-act="regen" data-msg-id="' + escapeHtml(m.id) + '" title="重新生成回答"><i class="fa-solid fa-rotate-right"></i> 重新生成</button>' +
          '<button type="button" class="aiw-msg-act-btn" data-msg-act="translate" data-msg-id="' + escapeHtml(m.id) + '" title="翻译此回复（保留原文）"><i class="fa-solid fa-language"></i> 翻译</button>' +
          '<button type="button" class="aiw-msg-act-btn is-more-btn" data-msg-act="more" data-msg-id="' + escapeHtml(m.id) + '" title="更多消息操作" aria-label="更多消息操作"><i class="fa-solid fa-ellipsis"></i></button>' +
          editedBadge +
          (m.model ? '<span class="aiw-msg-model-tag">' + escapeHtml(m.model) + '</span>' : '') +
        '</div>';
    }

    return (
      '<div class="aiw-msg-row is-assistant" data-msg-id="' + escapeHtml(m.id) + '">' +
        retrievalPillHtml +
        toolCallsHtml +
        '<div class="aiw-msg-bubble" id="aiw-msg-bubble-' + escapeHtml(m.id) + '">' + bodyHtml + '</div>' +
        citationsHtml +
        statusLine +
        errorHtml +
        translationHtml +
        actionsHtml +
      '</div>'
    );
  }

  function downloadWorkspaceTextFile(filename, text, mimeType) {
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
      }, 1200);
      notifyToast('已开始下载：' + filename);
      return true;
    } catch (_) {
      notifyToast('当前环境不支持下载，请使用复制功能');
      return false;
    }
  }


  function syncAttachBarUI(page) {
    if (!page) return;
    var bar = page.querySelector('#aiw-attach-bar');
    if (!bar) return;
    var list = Array.isArray(_state.pendingAttachments) ? _state.pendingAttachments : [];
    if (list.length === 0) {
      bar.hidden = true;
      bar.innerHTML = '';
      return;
    }
    bar.hidden = false;
    bar.innerHTML = list.map(function(att) {
      var statusBadge = '';
      if (att.archiveStatus === 'archiving') {
        statusBadge = '<span class="aiw-att-status is-ing">归档中…</span>';
      } else if (att.archiveStatus === 'archived') {
        statusBadge = '<span class="aiw-att-status is-ok" title="已自动归档至全局资料库">已归档</span>';
      } else if (att.archiveStatus === 'failed') {
        statusBadge = '<button type="button" class="aiw-att-retry-btn" data-att-retry="' + escapeHtml(att.localId) + '" title="' + escapeHtml(att.archiveError || '归档失败') + '">归档失败·重试</button>';
      }
      return (
        '<div class="aiw-att-chip" data-att-id="' + escapeHtml(att.localId) + '">' +
          '<i class="fa-regular fa-file-lines"></i>' +
          '<span class="aiw-att-name" title="' + escapeHtml(att.name) + '">' + escapeHtml(att.name) + '</span>' +
          statusBadge +
          '<button type="button" class="aiw-att-remove" data-att-remove="' + escapeHtml(att.localId) + '" aria-label="移除附件"><i class="fa-solid fa-xmark"></i></button>' +
        '</div>'
      );
    }).join('');

    bar.querySelectorAll('[data-att-remove]').forEach(function(btn) {
      btn.addEventListener('click', function() {
        var lid = btn.getAttribute('data-att-remove');
        removePendingAttachment(page, lid);
      });
    });

    bar.querySelectorAll('[data-att-retry]').forEach(function(btn) {
      btn.addEventListener('click', function() {
        var lid = btn.getAttribute('data-att-retry');
        var item = (_state.pendingAttachments || []).find(function(a) { return a && a.localId === lid; });
        if (item && item.fileObj) {
          runArchiveForAttachment(page, item);
        }
      });
    });
  }

  function removePendingAttachment(page, localId) {
    // 从聊天移除附件，绝不删除已归档到全局资料库的文件
    _state.pendingAttachments = (_state.pendingAttachments || []).filter(function(a) {
      return a && a.localId !== localId;
    });
    syncAttachBarUI(page);
    syncComposerButtons(page);
  }

  async function runArchiveForAttachment(page, attItem) {
    if (!attItem || !attItem.fileObj || !S() || typeof S().archiveChatFileToGlobalLibrary !== 'function') return;
    attItem.archiveStatus = 'archiving';
    attItem.archiveError = '';
    syncAttachBarUI(page);
    try {
      var archChatId = attItem.chatId || (_state.activeChat ? _state.activeChat.id : '') || '';
      var archProjId = attItem.projectId || (_state.activeChat ? _state.activeChat.projectId : '') || _state.activeProjectHomeId || '';
      var archProjObj = archProjId ? (_state.projects || []).find(function(p) { return p && p.id === archProjId; }) : null;
      var res = await S().archiveChatFileToGlobalLibrary(attItem.fileObj, {
        chatId: archChatId,
        chatTitle: (_state.activeChat && _state.activeChat.title) || '',
        projectId: archProjId,
        projectName: (archProjObj && archProjObj.name) || '',
        userId: 'local_user'
      });
      if (res && res.doc) {
        attItem.fileId = res.doc.fileId || '';
        attItem.globalDocId = res.doc.id || '';
        attItem.category = res.doc.category || '';
        attItem.mimeType = res.doc.mimeType || '';
        attItem.parseStatus = res.doc.parseStatus || 'parsed';
      }
      attItem.archiveStatus = 'archived';
      if (res && res.doc && res.doc.parseStatus === 'unsupported') {
        notifyToast('已归档至全局资料库（' + res.doc.category + '，该格式暂不支持文本解析）');
      }
    } catch (err) {
      attItem.archiveStatus = 'failed';
      attItem.archiveError = (err && err.message) ? err.message : '归档失败';
      notifyToast('附件「' + attItem.name + '」自动归档失败：' + attItem.archiveError);
    }
    syncAttachBarUI(page);
  }

  async function handleChatFilesSelected(page, fileList) {
    if (!fileList || !fileList.length) return;
    var curChatId = _state.activeChat ? _state.activeChat.id : '';
    var curProjId = (_state.activeChat && _state.activeChat.projectId) ? _state.activeChat.projectId : (_state.activeProjectHomeId || '');
    for (var i = 0; i < fileList.length; i++) {
      var f = fileList[i];
      if (!f) continue;
      var item = {
        localId: 'att_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
        name: f.name || '未命名文件',
        size: Number(f.size) || 0,
        fileObj: f,
        chatId: curChatId,
        projectId: curProjId,
        archiveStatus: 'archiving',
        archiveError: '',
        fileId: '',
        globalDocId: '',
        category: '',
        mimeType: f.type || '',
        parseStatus: ''
      };
      _state.pendingAttachments.push(item);
      syncAttachBarUI(page);
      syncComposerButtons(page);
      // 立即异步归档至全局资料库，无需等待发送消息，且不阻塞聊天界面
      runArchiveForAttachment(page, item);
    }
  }

  function syncQuoteBarUI(page) {
    if (!page) return;
    var bar = page.querySelector('#aiw-quote-bar');
    var roleEl = page.querySelector('#aiw-quote-bar-role');
    var textEl = page.querySelector('#aiw-quote-bar-text');
    if (!bar) return;
    var q = _state.quotedMessage;
    if (!q || !q.content) {
      bar.hidden = true;
      if (textEl) textEl.textContent = '';
      return;
    }
    bar.hidden = false;
    if (roleEl) roleEl.textContent = q.role === 'assistant' ? '引用知屿回复' : '引用我的消息';
    if (textEl) textEl.textContent = q.content.replace(/\s+/g, ' ').slice(0, 120);
  }

  function quoteMessageAction(page, msg) {
    if (!msg) return;
    var text = String(msg.content || '').trim();
    if (!text) {
      notifyToast('该消息暂无可引用的正文内容');
      return;
    }
    _state.quotedMessage = {
      id: msg.id,
      role: msg.role === 'assistant' ? 'assistant' : 'user',
      content: text.slice(0, 600)
    };
    syncQuoteBarUI(page);
    var input = page.querySelector('#aiw-input');
    if (input) {
      try { input.focus(); } catch (_) {}
    }
    notifyToast('已添加到引用栏');
  }

  function openSelectTextModal(page, msg) {
    if (!msg) return;
    var content = String(msg.content || msg.error || '');
    if (!content) {
      notifyToast('该消息暂无可选择的文本内容');
      return;
    }
    var modal = showInlineModal(
      page,
      '选择文本',
      '<div class="aiw-msg-op-tip">支持自由拖动或点击下方按钮选取所需片段并复制：</div>' +
      '<textarea class="aiw-select-textarea" id="aiw-select-ta" readonly>' + escapeHtml(content) + '</textarea>',
      '<button type="button" class="aiw-st-btn-secondary aiw-st-btn-sm" id="aiw-sel-all">全选</button>' +
      '<button type="button" class="aiw-st-btn-primary aiw-st-btn-sm" id="aiw-sel-copy">复制选中 / 全文</button>'
    );
    if (!modal) return;
    var ta = modal.querySelector('#aiw-select-ta');
    modal.querySelector('#aiw-sel-all').addEventListener('click', function() {
      if (!ta) return;
      ta.focus();
      ta.setSelectionRange(0, ta.value.length);
    });
    modal.querySelector('#aiw-sel-copy').addEventListener('click', async function() {
      if (!ta) return;
      var start = ta.selectionStart;
      var end = ta.selectionEnd;
      var slice = (typeof start === 'number' && typeof end === 'number' && end > start)
        ? ta.value.slice(start, end)
        : ta.value;
      await copyTextSafely(slice);
    });
  }

  function openEditMessageModal(page, msg) {
    if (!msg) return;
    if (_state.isStreaming) {
      notifyToast('请先停止当前回答后再编辑消息');
      return;
    }
    var isUser = msg.role === 'user';
    var footer =
      '<button type="button" class="aiw-st-btn-secondary aiw-st-btn-sm" id="aiw-ed-cancel">取消</button>' +
      (isUser ? '<button type="button" class="aiw-st-btn-secondary aiw-st-btn-sm" id="aiw-ed-save-regen">保存并重新生成</button>' : '') +
      '<button type="button" class="aiw-st-btn-primary aiw-st-btn-sm" id="aiw-ed-save">保存修改</button>';

    var modal = showInlineModal(
      page,
      isUser ? '编辑我的消息' : '编辑 AI 回复',
      '<textarea class="aiw-edit-textarea" id="aiw-edit-ta" placeholder="输入消息内容...">' + escapeHtml(msg.content || '') + '</textarea>',
      footer
    );
    if (!modal) return;
    var footEl = modal.querySelector('.aiw-ws-modal-foot');
    if (footEl) footEl.classList.add('aiw-bk-modal-foot');

    var ta = modal.querySelector('#aiw-edit-ta');
    setTimeout(function() {
      if (ta) {
        try {
          ta.focus();
          ta.setSelectionRange(ta.value.length, ta.value.length);
        } catch (_) {}
      }
    }, 50);

    async function saveEditedContent(andRegen) {
      var nextText = String(ta ? ta.value : '').trim();
      if (!nextText) {
        notifyToast('消息内容不能为空');
        return;
      }
      var target = _state.messages.find(function(m) { return m.id === msg.id; });
      if (!target) {
        closeInlineModal(page);
        return;
      }
      target.content = nextText;
      target.editedAt = Date.now();
      target.error = '';
      target.aborted = false;
      if (_state.quotedMessage && _state.quotedMessage.id === target.id) {
        _state.quotedMessage.content = nextText.slice(0, 600);
        syncQuoteBarUI(page);
      }
      await persistCurrentChatMessages();
      if (S() && typeof S().syncFavoriteMessageContent === 'function' && _state.activeChat) {
        await S().syncFavoriteMessageContent(_state.activeChat.id, target.id, nextText, _state.activeChat.title);
        if (typeof S().listFavorites === 'function') {
          _state.favorites = await S().listFavorites();
        }
      }
      closeInlineModal(page);
      updateMainStage(page, { preserveScroll: true });
      notifyToast('已更新消息内容');
      if (andRegen) {
        await regenerateAtMessage(page, target.id);
      }
    }

    modal.querySelector('#aiw-ed-cancel').addEventListener('click', function() { closeInlineModal(page); });
    modal.querySelector('#aiw-ed-save').addEventListener('click', function() { saveEditedContent(false); });
    var regenBtn = modal.querySelector('#aiw-ed-save-regen');
    if (regenBtn) {
      regenBtn.addEventListener('click', function() { saveEditedContent(true); });
    }
  }

  function confirmDeleteMessage(page, msg) {
    if (!msg) return;
    if (_state.isStreaming) {
      notifyToast('请先停止当前回答后再删除消息');
      return;
    }
    var snippet = String(msg.content || msg.error || '').replace(/\s+/g, ' ').trim();
    if (snippet.length > 60) snippet = snippet.slice(0, 60) + '…';
    var modal = showInlineModal(
      page,
      '删除消息',
      '<p class="aiw-st-modal-msg">确定要删除这条' + (msg.role === 'user' ? '用户消息' : 'AI 回复') + '吗？删除后将从当前聊天记录中移除且无法恢复。</p>' +
      (snippet ? '<div class="aiw-msg-delete-preview">' + escapeHtml(snippet) + '</div>' : ''),
      '<button type="button" class="aiw-st-btn-secondary aiw-st-btn-sm" id="aiw-mdel-cancel">取消</button>' +
      '<button type="button" class="aiw-st-btn-danger aiw-st-btn-sm" id="aiw-mdel-ok">确认删除</button>'
    );
    if (!modal) return;
    modal.querySelector('#aiw-mdel-cancel').addEventListener('click', function() { closeInlineModal(page); });
    modal.querySelector('#aiw-mdel-ok').addEventListener('click', async function() {
      var idx = _state.messages.findIndex(function(m) { return m.id === msg.id; });
      if (idx !== -1) {
        _state.messages.splice(idx, 1);
      }
      if (_state.quotedMessage && _state.quotedMessage.id === msg.id) {
        _state.quotedMessage = null;
        syncQuoteBarUI(page);
      }
      if (_state.translatingMap) delete _state.translatingMap[msg.id];
      if (_state.activeTranslationLangMap) delete _state.activeTranslationLangMap[msg.id];
      await persistCurrentChatMessages();
      closeInlineModal(page);
      updateMainStage(page, { preserveScroll: true });
      notifyToast('已删除消息');
    });
  }

  async function toggleFavoriteMessageAction(page, msg) {
    if (!msg || !S() || typeof S().toggleMessageFavorite !== 'function') return;
    var text = String(msg.content || '').trim();
    if (!text) {
      notifyToast('该消息暂无正文内容，无法收藏');
      return;
    }
    var chatId = _state.activeChat ? _state.activeChat.id : '';
    var chatTitle = (_state.activeChat && _state.activeChat.title) || '当前对话';
    var res = await S().toggleMessageFavorite({
      chatId: chatId,
      chatTitle: chatTitle,
      messageId: msg.id,
      role: msg.role === 'user' ? 'user' : 'assistant',
      content: text,
      model: msg.model || '',
      messageCreatedAt: msg.createdAt || Date.now()
    });
    _state.favorites = res.favorites || [];
    notifyToast(res.favorited ? '已添加到「我的收藏」' : '已取消收藏');
  }

  async function branchChatFromMessage(page, msg) {
    if (!msg || !S()) return;
    if (_state.isStreaming) {
      notifyToast('请先停止当前回答后再创建分支');
      return;
    }
    var idx = _state.messages.findIndex(function(m) { return m.id === msg.id; });
    if (idx === -1) return;

    var baseChat = _state.activeChat;
    var baseTitle = (baseChat && baseChat.title) ? baseChat.title : '新对话';
    var branchTitle = baseTitle.replace(/\s*·\s*分支(?:\s*\d+)?$/, '') + ' · 分支';
    var clonedMessages = _state.messages.slice(0, idx + 1).map(function(item, mIdx) {
      var cloned = {
        id: S().generateMessageId() + '_b' + mIdx,
        role: item.role,
        content: String(item.content || ''),
        createdAt: Number(item.createdAt) || Date.now(),
        model: item.model ? String(item.model) : '',
        error: item.error ? String(item.error) : '',
        aborted: !!item.aborted,
        deepThink: !!item.deepThink
      };
      if (item.quote) cloned.quote = Object.assign({}, item.quote);
      if (item.editedAt) cloned.editedAt = item.editedAt;
      if (item.translations) cloned.translations = JSON.parse(JSON.stringify(item.translations));
      return cloned;
    });

    var preset = resolveEffectivePresetForState();
    var newBranch = await S().createChat({
      title: branchTitle,
      model: (baseChat && baseChat.model) || _state.selectedModel || '',
      presetId: (baseChat && baseChat.presetId) || (preset ? preset.id : ''),
      presetSnapshot: (baseChat && baseChat.presetSnapshot)
        ? JSON.parse(JSON.stringify(baseChat.presetSnapshot))
        : (preset ? S().buildPresetSnapshot(preset) : null),
      projectId: (baseChat && baseChat.projectId) || '',
      branchedFromChatId: (baseChat && baseChat.id) || '',
      branchedFromMessageId: msg.id,
      messages: clonedMessages
    });

    _state.activeChatId = newBranch.id;
    _state.activeChat = newBranch;
    _state.messages = Array.isArray(newBranch.messages) ? newBranch.messages.slice() : [];
    _state.quotedMessage = null;
    syncQuoteBarUI(page);
    await reloadChatList(page);
    await refreshEffectiveApi();
    syncContextStrip(page);
    updateMainStage(page);
    notifyToast('已创建分支对话，原对话保持不变');
  }

  async function openForwardMessageModal(page, msg) {
    if (!msg) return;
    var text = String(msg.content || msg.error || '').trim();
    if (!text) {
      notifyToast('该消息暂无可转发的内容');
      return;
    }
    var allChats = S() && typeof S().listChats === 'function' ? await S().listChats() : (_state.chats || []);
    var currentChatId = _state.activeChat ? _state.activeChat.id : '';

    function renderChatTargetsHtml(filterText) {
      var q = String(filterText || '').trim().toLowerCase();
      var list = allChats.filter(function(c) {
        if (!c) return false;
        if (!q) return true;
        return String(c.title || '').toLowerCase().indexOf(q) !== -1;
      });
      if (!list.length) {
        return '<div class="aiw-picker-empty">没有匹配的对话，可直接点击下方「新建对话并转发」。</div>';
      }
      return list.map(function(c) {
        var isCurrent = c.id === currentChatId;
        var msgCount = Array.isArray(c.messages) ? c.messages.length : 0;
        return (
          '<button type="button" class="aiw-picker-item" data-fwd-chat="' + escapeHtml(c.id) + '">' +
            '<span class="aiw-picker-icon"><i class="fa-regular fa-comments"></i></span>' +
            '<div class="aiw-picker-text">' +
              '<div class="aiw-picker-title">' + escapeHtml(c.title || '新对话') + (isCurrent ? ' <span class="aiw-mini-badge">当前</span>' : '') + '</div>' +
              '<div class="aiw-picker-desc">共 ' + msgCount + ' 条消息</div>' +
            '</div>' +
            '<span class="aiw-picker-check"><i class="fa-solid fa-paper-plane"></i></span>' +
          '</button>'
        );
      }).join('');
    }

    var snippet = text.length > 100 ? (text.slice(0, 100) + '…') : text;
    var bodyHtml =
      '<div class="aiw-msg-fwd-preview">' + escapeHtml(snippet) + '</div>' +
      '<div class="aiw-msg-fwd-mode-row">' +
        '<label class="aiw-msg-fwd-radio"><input type="radio" name="aiw-fwd-mode" value="append" checked> 直接存入目标对话</label>' +
        '<label class="aiw-msg-fwd-radio"><input type="radio" name="aiw-fwd-mode" value="draft"> 填入目标输入框</label>' +
      '</div>' +
      '<input type="search" class="aiw-field-input" id="aiw-fwd-search" placeholder="搜索知屿对话...">' +
      '<div class="aiw-picker-list aiw-model-picker-list" id="aiw-fwd-list" style="margin-top:8px">' +
        renderChatTargetsHtml('') +
      '</div>';

    var footerHtml =
      '<button type="button" class="aiw-st-btn-secondary aiw-st-btn-sm" id="aiw-fwd-copy">复制转发文本</button>' +
      '<button type="button" class="aiw-st-btn-primary aiw-st-btn-sm" id="aiw-fwd-new-chat">新建对话并转发</button>';

    var modal = showInlineModal(page, '转发消息', bodyHtml, footerHtml);
    if (!modal) return;
    var footEl = modal.querySelector('.aiw-ws-modal-foot');
    if (footEl) footEl.classList.add('aiw-bk-modal-foot');

    function getFwdMode() {
      var checked = modal.querySelector('input[name="aiw-fwd-mode"]:checked');
      return checked ? checked.value : 'append';
    }

    async function forwardToChat(targetChatId) {
      if (_state.isStreaming) {
        notifyToast('请先停止当前回答后再切换对话');
        return;
      }
      var mode = getFwdMode();
      var targetChat = targetChatId ? await S().getChat(targetChatId) : null;
      if (!targetChat) {
        var preset = resolveEffectivePresetForState();
        targetChat = await S().createChat({
          title: '转发：' + (S().generateChatTitle(text)),
          model: _state.selectedModel || '',
          presetId: preset ? preset.id : '',
          presetSnapshot: preset ? S().buildPresetSnapshot(preset) : null,
          messages: []
        });
      }
      if (mode === 'append') {
        var nextMsgs = Array.isArray(targetChat.messages) ? targetChat.messages.slice() : [];
        nextMsgs.push({
          id: S().generateMessageId(),
          role: msg.role === 'assistant' ? 'assistant' : 'user',
          content: text,
          createdAt: Date.now(),
          model: msg.role === 'assistant' ? (msg.model || '') : '',
          quote: {
            id: msg.id,
            role: msg.role === 'assistant' ? 'assistant' : 'user',
            content: '转发自「' + ((_state.activeChat && _state.activeChat.title) || '原对话') + '」'
          }
        });
        targetChat = await S().saveChat({
          id: targetChat.id,
          messages: nextMsgs,
          updatedAt: Date.now()
        });
      }
      _state.activeChatId = targetChat.id;
      _state.activeChat = targetChat;
      _state.messages = Array.isArray(targetChat.messages) ? targetChat.messages.slice() : [];
      _state.quotedMessage = null;
      syncQuoteBarUI(page);
      closeInlineModal(page);
      await reloadChatList(page);
      await refreshEffectiveApi();
      syncContextStrip(page);
      updateMainStage(page);
      if (mode === 'draft') {
        var inputEl = page.querySelector('#aiw-input');
        if (inputEl) {
          inputEl.value = text;
          syncComposerButtons(page);
          try { inputEl.focus(); } catch (_) {}
        }
        notifyToast('已填入目标对话输入框');
      } else {
        notifyToast('已转发到「' + (targetChat.title || '新对话') + '」');
      }
    }

    function bindChatClicks() {
      modal.querySelectorAll('[data-fwd-chat]').forEach(function(btn) {
        btn.addEventListener('click', function() {
          forwardToChat(btn.getAttribute('data-fwd-chat'));
        });
      });
    }
    bindChatClicks();

    var searchEl = modal.querySelector('#aiw-fwd-search');
    if (searchEl) {
      searchEl.addEventListener('input', function() {
        var listEl = modal.querySelector('#aiw-fwd-list');
        if (listEl) {
          listEl.innerHTML = renderChatTargetsHtml(searchEl.value);
          bindChatClicks();
        }
      });
    }

    modal.querySelector('#aiw-fwd-new-chat').addEventListener('click', function() {
      forwardToChat('');
    });
    modal.querySelector('#aiw-fwd-copy').addEventListener('click', async function() {
      var ok = await copyTextSafely(text);
      if (ok) closeInlineModal(page);
    });
  }

  function openShareMessageModal(page, msg) {
    if (!msg) return;
    var text = String(msg.content || msg.error || '').trim();
    if (!text) {
      notifyToast('该消息暂无可分享的内容');
      return;
    }
    var chatTitle = (_state.activeChat && _state.activeChat.title) || '知屿对话';
    var roleLabel = msg.role === 'user' ? '我的提问' : ('知屿回复' + (msg.model ? (' · ' + msg.model) : ''));
    var formattedText = '【' + chatTitle + '】\n' + roleLabel + '：\n\n' + text;
    var canNativeShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';

    var bodyHtml =
      '<div class="aiw-msg-share-card">' +
        '<div class="aiw-msg-share-meta">' + escapeHtml(chatTitle) + ' · ' + escapeHtml(roleLabel) + '</div>' +
        '<div class="aiw-msg-share-body">' + escapeHtml(text.length > 420 ? (text.slice(0, 420) + '…') : text) + '</div>' +
      '</div>' +
      '<div class="aiw-picker-list" style="margin-top:10px">' +
        '<button type="button" class="aiw-picker-item" id="aiw-share-copy">' +
          '<span class="aiw-picker-icon"><i class="fa-regular fa-copy"></i></span>' +
          '<div class="aiw-picker-text"><div class="aiw-picker-title">复制带来源的分享文本</div><div class="aiw-picker-desc">适合粘贴到微信、备忘录或文档</div></div>' +
        '</button>' +
        '<button type="button" class="aiw-picker-item" id="aiw-share-md">' +
          '<span class="aiw-picker-icon"><i class="fa-brands fa-markdown"></i></span>' +
          '<div class="aiw-picker-text"><div class="aiw-picker-title">导出为 Markdown (.md)</div><div class="aiw-picker-desc">保留完整排版与代码块格式</div></div>' +
        '</button>' +
        '<button type="button" class="aiw-picker-item" id="aiw-share-txt">' +
          '<span class="aiw-picker-icon"><i class="fa-regular fa-file-lines"></i></span>' +
          '<div class="aiw-picker-text"><div class="aiw-picker-title">导出为纯文本 (.txt)</div><div class="aiw-picker-desc">通用纯文本归档文件</div></div>' +
        '</button>' +
        (canNativeShare
          ? '<button type="button" class="aiw-picker-item" id="aiw-share-native">' +
              '<span class="aiw-picker-icon"><i class="fa-solid fa-share-nodes"></i></span>' +
              '<div class="aiw-picker-text"><div class="aiw-picker-title">调用系统分享</div><div class="aiw-picker-desc">通过设备系统分享面板发送</div></div>' +
            '</button>'
          : '') +
      '</div>';

    var modal = showInlineModal(page, '分享消息', bodyHtml, '');
    if (!modal) return;
    var safeSlug = chatTitle.replace(/[\\/:*?"<>|]/g, '_').slice(0, 24) || 'zhiyu-message';

    modal.querySelector('#aiw-share-copy').addEventListener('click', async function() {
      var ok = await copyTextSafely(formattedText);
      if (ok) closeInlineModal(page);
    });
    modal.querySelector('#aiw-share-md').addEventListener('click', function() {
      var mdDoc = '# ' + chatTitle + '\n\n> ' + roleLabel + '\n\n' + text + '\n';
      downloadWorkspaceTextFile(safeSlug + '.md', mdDoc, 'text/markdown;charset=utf-8');
      closeInlineModal(page);
    });
    modal.querySelector('#aiw-share-txt').addEventListener('click', function() {
      downloadWorkspaceTextFile(safeSlug + '.txt', formattedText, 'text/plain;charset=utf-8');
      closeInlineModal(page);
    });
    var nativeBtn = modal.querySelector('#aiw-share-native');
    if (nativeBtn) {
      nativeBtn.addEventListener('click', async function() {
        try {
          await navigator.share({ title: chatTitle, text: formattedText });
          closeInlineModal(page);
        } catch (err) {
          if (!err || err.name !== 'AbortError') {
            notifyToast('系统分享不可用，已为您复制文本');
            await copyTextSafely(formattedText);
          }
        }
      });
    }
  }

  function extractWebPreviewPayload(rawContent, isDarkTheme) {
    var src = String(rawContent || '');
    var htmlBlocks = [];
    var fenceRe = /```(html|htm|svg)\s*\n([\s\S]*?)```/gi;
    var match;
    while ((match = fenceRe.exec(src)) !== null) {
      if (match[2] && match[2].trim()) {
        htmlBlocks.push(match[2].trim());
      }
    }

    var modeLabel = 'Markdown 安全排版视图';
    var rawSourceHtml = '';
    var extractedCode = '';
    if (htmlBlocks.length) {
      modeLabel = 'HTML / SVG 安全沙箱渲染（共 ' + htmlBlocks.length + ' 段）';
      extractedCode = htmlBlocks.join('\n\n');
    } else if (/^\s*(?:<!doctype\s+html|<html\b|<div\b|<section\b|<main\b|<article\b|<table\b|<svg\b|<style\b)/i.test(src)) {
      modeLabel = 'HTML 原文安全沙箱渲染';
      extractedCode = src.trim();
    }

    var cspMeta = '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'; script-src \'unsafe-inline\'; img-src data: blob:; font-src data:; connect-src \'none\'; form-action \'none\'; base-uri \'none\';">';
    var baseStyle =
      '<style>' +
        'html,body{margin:0;padding:14px;box-sizing:border-box;font-family:-apple-system,BlinkMacSystemFont,"PingFang SC","Microsoft YaHei",sans-serif;line-height:1.65;word-break:break-word;' +
        (isDarkTheme ? 'background:#16171a;color:#f2f2f3;' : 'background:#ffffff;color:#1f2328;') + '}' +
        'pre{overflow:auto;padding:10px 12px;border-radius:10px;background:' + (isDarkTheme ? '#222429' : '#f4f4f5') + ';}' +
        'code{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:12.5px;}' +
        'table{border-collapse:collapse;width:100%;margin:8px 0;}th,td{border:1px solid ' + (isDarkTheme ? 'rgba(255,255,255,.15)' : 'rgba(0,0,0,.12)') + ';padding:6px 10px;text-align:left;}' +
        'blockquote{margin:8px 0;padding:4px 12px;border-left:3px solid #ec4899;opacity:.9;}' +
        'img,svg{max-width:100%;height:auto;}' +
      '</style>';

    if (extractedCode) {
      rawSourceHtml = extractedCode;
      // 剥离原文档中可能削弱隔离策略的 meta CSP 或 base 标签
      var cleaned = extractedCode
        .replace(/<meta[^>]*http-equiv\s*=\s*['"]?Content-Security-Policy['"]?[^>]*>/gi, '')
        .replace(/<base\b[^>]*>/gi, '');
      var srcdoc = '';
      if (/<html[\s>]/i.test(cleaned)) {
        if (/<head[\s>]/i.test(cleaned)) {
          srcdoc = cleaned.replace(/<head([^>]*)>/i, '<head$1>' + cspMeta);
        } else {
          srcdoc = cleaned.replace(/<html([^>]*)>/i, '<html$1><head>' + cspMeta + '</head>');
        }
      } else {
        srcdoc = '<!DOCTYPE html><html><head><meta charset="utf-8">' + cspMeta + baseStyle + '</head><body>' + cleaned + '</body></html>';
      }
      return { modeLabel: modeLabel, srcdoc: srcdoc, sourceCode: rawSourceHtml };
    }

    var renderedMd = renderMarkdownHtml(src);
    rawSourceHtml = renderedMd;
    var mdDoc = '<!DOCTYPE html><html><head><meta charset="utf-8">' + cspMeta + baseStyle +
      '<style>.aiw-code-copy-btn{display:none;}.aiw-code-block{margin:10px 0;border:1px solid ' + (isDarkTheme ? 'rgba(255,255,255,.12)' : 'rgba(0,0,0,.09)') + ';border-radius:10px;overflow:hidden;}.aiw-code-head{padding:5px 10px;font-size:11px;opacity:.75;border-bottom:1px solid ' + (isDarkTheme ? 'rgba(255,255,255,.1)' : 'rgba(0,0,0,.07)') + ';}</style>' +
      '</head><body>' + renderedMd + '</body></html>';
    return { modeLabel: modeLabel, srcdoc: mdDoc, sourceCode: rawSourceHtml };
  }

  function openWebViewRenderModal(page, msg) {
    if (!msg) return;
    var content = String(msg.content || msg.error || '').trim();
    if (!content) {
      notifyToast('该消息暂无可渲染的内容');
      return;
    }
    var isDark = page.classList.contains('aiw-theme-dark');
    var payload = extractWebPreviewPayload(content, isDark);

    var bodyHtml =
      '<div class="aiw-webview-banner">' +
        '<i class="fa-solid fa-shield-halved"></i>' +
        '<span>' + escapeHtml(payload.modeLabel) + ' · 沙箱隔离（禁止访问本地数据与网络）</span>' +
      '</div>' +
      '<div class="aiw-webview-tabs">' +
        '<button type="button" class="aiw-webview-tab is-active" data-wv-tab="preview">渲染预览</button>' +
        '<button type="button" class="aiw-webview-tab" data-wv-tab="source">HTML 源码</button>' +
      '</div>' +
      '<div class="aiw-webview-stage" id="aiw-wv-preview-pane">' +
        '<iframe class="aiw-webview-iframe" id="aiw-wv-iframe" sandbox="allow-scripts" referrerpolicy="no-referrer" title="安全网页视图预览"></iframe>' +
      '</div>' +
      '<pre class="aiw-webview-source" id="aiw-wv-source-pane" hidden>' + escapeHtml(payload.sourceCode) + '</pre>';

    var footerHtml =
      '<button type="button" class="aiw-st-btn-secondary aiw-st-btn-sm" id="aiw-wv-copy-src">复制源码</button>' +
      '<button type="button" class="aiw-st-btn-primary aiw-st-btn-sm" id="aiw-wv-close">关闭</button>';

    var modal = showInlineModal(page, '网页视图渲染', bodyHtml, footerHtml);
    if (!modal) return;
    var dialogEl = modal.querySelector('.aiw-ws-modal');
    if (dialogEl) dialogEl.classList.add('aiw-webview-modal');

    var iframeEl = modal.querySelector('#aiw-wv-iframe');
    if (iframeEl) {
      iframeEl.srcdoc = payload.srcdoc;
    }

    var previewPane = modal.querySelector('#aiw-wv-preview-pane');
    var sourcePane = modal.querySelector('#aiw-wv-source-pane');
    modal.querySelectorAll('[data-wv-tab]').forEach(function(tabBtn) {
      tabBtn.addEventListener('click', function() {
        var tab = tabBtn.getAttribute('data-wv-tab');
        modal.querySelectorAll('[data-wv-tab]').forEach(function(b) {
          b.classList.toggle('is-active', b === tabBtn);
        });
        if (previewPane) previewPane.hidden = tab !== 'preview';
        if (sourcePane) sourcePane.hidden = tab !== 'source';
      });
    });

    modal.querySelector('#aiw-wv-copy-src').addEventListener('click', function() {
      copyTextSafely(payload.sourceCode);
    });
    modal.querySelector('#aiw-wv-close').addEventListener('click', function() {
      closeInlineModal(page);
    });
  }

  function detectPreferredTranslationTarget(text) {
    var src = String(text || '');
    var zhCount = (src.match(/[\u4e00-\u9fff]/g) || []).length;
    var enCount = (src.match(/[a-zA-Z]/g) || []).length;
    if (zhCount >= 4 && zhCount >= enCount * 0.25) {
      return TRANSLATION_TARGETS[1]; // 英文
    }
    return TRANSLATION_TARGETS[0]; // 简体中文
  }

  async function translateMessageToLanguage(page, msg, langCode, langLabel, langHint) {
    if (!msg) return;
    var text = String(msg.content || '').trim();
    if (!text) {
      notifyToast('该消息暂无可翻译的正文内容');
      return;
    }
    if (!AI() || typeof AI().requestChatCompletion !== 'function') {
      notifyToast('AI 引擎尚未就绪');
      return;
    }

    var effective = await refreshEffectiveApi();
    if (!effective || !effective.configured) {
      var warnModal = showInlineModal(
        page,
        '尚未配置可用的 AI API',
        '<p class="aiw-st-modal-msg">翻译功能需要调用模型接口，请先在弯弯机设置或「知屿专属 API」中完成配置。</p>',
        '<button type="button" class="aiw-st-btn-secondary aiw-st-btn-sm" id="aiw-tr-noapi-cancel">取消</button>' +
        '<button type="button" class="aiw-st-btn-primary aiw-st-btn-sm" id="aiw-tr-noapi-go">前往配置</button>'
      );
      if (warnModal) {
        warnModal.querySelector('#aiw-tr-noapi-cancel').addEventListener('click', function() { closeInlineModal(page); });
        warnModal.querySelector('#aiw-tr-noapi-go').addEventListener('click', function() {
          closeInlineModal(page);
          openSettingsView(page, 'custom-api');
        });
      }
      return;
    }

    _state.translatingMap[msg.id] = { lang: langCode, label: langLabel };
    updateMainStage(page, { preserveScroll: true });

    try {
      var targetDesc = langHint ? (langLabel + ' (' + langHint + ')') : langLabel;
      var res = await AI().requestChatCompletion({
        apiConfig: effective,
        model: effective.model,
        temperature: 0.2,
        messages: [
          {
            role: 'system',
            content: '你是专业翻译助手。请将用户提供的全部文本准确、自然地翻译为「' + targetDesc + '」。要求：严格保留原有 Markdown 结构、代码块（代码变量名与代码本身不要篡改）、列表和换行排版；只输出翻译结果本身，不要附带任何前言、解释或额外说明。'
          },
          {
            role: 'user',
            content: text
          }
        ]
      });
      var translatedText = String((res && res.content) || '').trim();
      if (!translatedText) {
        throw new Error('模型未返回有效译文');
      }
      var liveMsg = _state.messages.find(function(m) { return m.id === msg.id; });
      if (liveMsg) {
        if (!liveMsg.translations || typeof liveMsg.translations !== 'object') {
          liveMsg.translations = {};
        }
        liveMsg.translations[langCode] = {
          lang: langCode,
          langLabel: langLabel,
          text: translatedText,
          model: (res && res.model) || effective.model || '',
          updatedAt: Date.now()
        };
        _state.activeTranslationLangMap[liveMsg.id] = langCode;
        await persistCurrentChatMessages();
      }
      notifyToast('已翻译为' + langLabel + '（已保留原文）');
    } catch (err) {
      notifyToast('翻译失败：' + String((err && err.message) || '请稍后重试'));
    } finally {
      delete _state.translatingMap[msg.id];
      updateMainStage(page, { preserveScroll: true });
    }
  }

  function openTranslateTargetModal(page, msg) {
    if (!msg) return;
    if (!String(msg.content || '').trim()) {
      notifyToast('该消息暂无可翻译的正文内容');
      return;
    }
    var recommended = detectPreferredTranslationTarget(msg.content);
    var existingMap = (msg.translations && typeof msg.translations === 'object') ? msg.translations : {};

    var quickBtnsHtml = TRANSLATION_TARGETS.map(function(t) {
      var isRec = t.lang === recommended.lang;
      var hasCached = !!(existingMap[t.lang] && existingMap[t.lang].text);
      return (
        '<button type="button" class="aiw-picker-item' + (isRec ? ' is-selected' : '') + '" data-tr-lang="' + escapeHtml(t.lang) + '" data-tr-label="' + escapeHtml(t.label) + '" data-tr-hint="' + escapeHtml(t.hint) + '">' +
          '<span class="aiw-picker-icon"><i class="fa-solid fa-language"></i></span>' +
          '<div class="aiw-picker-text">' +
            '<div class="aiw-picker-title">' + escapeHtml(t.label) +
              (isRec ? ' <span class="aiw-mini-badge">推荐</span>' : '') +
              (hasCached ? ' <span class="aiw-mini-badge">已译</span>' : '') +
            '</div>' +
            '<div class="aiw-picker-desc">' + (hasCached ? '点击重新翻译或刷新译文' : '翻译为 ' + escapeHtml(t.hint) + '（不覆盖原文）') + '</div>' +
          '</div>' +
        '</button>'
      );
    }).join('');

    var bodyHtml =
      '<div class="aiw-msg-op-tip">选择目标语言，译文将在原回复下方独立展示，不会覆盖原文。</div>' +
      '<div class="aiw-model-manual-row">' +
        '<input type="text" class="aiw-field-input" id="aiw-tr-custom-input" placeholder="或输入其他目标语言（如：俄语 / 泰语）...">' +
        '<button type="button" class="aiw-st-btn-primary aiw-st-btn-sm" id="aiw-tr-custom-go">翻译</button>' +
      '</div>' +
      '<div class="aiw-picker-list aiw-model-picker-list">' + quickBtnsHtml + '</div>';

    var modal = showInlineModal(page, '翻译回复', bodyHtml, '');
    if (!modal) return;

    modal.querySelectorAll('[data-tr-lang]').forEach(function(btn) {
      btn.addEventListener('click', function() {
        var lang = btn.getAttribute('data-tr-lang');
        var label = btn.getAttribute('data-tr-label') || lang;
        var hint = btn.getAttribute('data-tr-hint') || label;
        closeInlineModal(page);
        translateMessageToLanguage(page, msg, lang, label, hint);
      });
    });

    modal.querySelector('#aiw-tr-custom-go').addEventListener('click', function() {
      var customEl = modal.querySelector('#aiw-tr-custom-input');
      var customLang = String(customEl ? customEl.value : '').trim();
      if (!customLang) {
        notifyToast('请输入目标语言名称');
        return;
      }
      closeInlineModal(page);
      translateMessageToLanguage(page, msg, 'custom:' + customLang, customLang, customLang);
    });
  }

  function openMessageMoreMenu(page, msg) {
    if (!page || !msg) return;
    var isFav = isMessageFavoritedInState(msg.id);
    var roleText = msg.role === 'user' ? '我的消息' : '知屿回复';
    var preview = String(msg.content || msg.error || '').replace(/\s+/g, ' ').trim();
    if (preview.length > 72) preview = preview.slice(0, 72) + '…';

    var menuItems = [
      { act: 'copy', icon: 'fa-regular fa-copy', label: '复制' },
      { act: 'quote', icon: 'fa-solid fa-reply', label: '引用' },
      { act: 'forward', icon: 'fa-solid fa-share', label: '转发' },
      { act: 'select-text', icon: 'fa-solid fa-i-cursor', label: '选择文本' },
      { act: 'edit', icon: 'fa-regular fa-pen-to-square', label: '编辑' },
      { act: 'delete', icon: 'fa-regular fa-trash-can', label: '删除', danger: true },
      { act: 'regen', icon: 'fa-solid fa-rotate-right', label: '重新生成' },
      { act: 'favorite', icon: isFav ? 'fa-solid fa-star' : 'fa-regular fa-star', label: isFav ? '取消收藏' : '添加收藏', active: isFav },
      { act: 'share', icon: 'fa-solid fa-arrow-up-from-bracket', label: '分享' },
      { act: 'branch', icon: 'fa-solid fa-code-branch', label: '创建分支' },
      { act: 'web-preview', icon: 'fa-solid fa-globe', label: '网页视图渲染' }
    ];

    var gridHtml = menuItems.map(function(item) {
      var cls = 'aiw-msg-menu-item' +
        (item.danger ? ' is-danger' : '') +
        (item.active ? ' is-active' : '');
      return (
        '<button type="button" class="' + cls + '" data-menu-act="' + escapeHtml(item.act) + '">' +
          '<span class="aiw-msg-menu-icon"><i class="' + escapeHtml(item.icon) + '"></i></span>' +
          '<span class="aiw-msg-menu-label">' + escapeHtml(item.label) + '</span>' +
        '</button>'
      );
    }).join('');

    var bodyHtml =
      '<div class="aiw-msg-menu-preview">' +
        '<span class="aiw-msg-menu-role">' + escapeHtml(roleText) + '</span>' +
        '<div class="aiw-msg-menu-snippet">' + escapeHtml(preview || '（空白消息）') + '</div>' +
      '</div>' +
      '<div class="aiw-msg-menu-grid">' + gridHtml + '</div>';

    var modal = showInlineModal(page, '消息操作', bodyHtml, '');
    if (!modal) return;
    var dialog = modal.querySelector('.aiw-ws-modal');
    if (dialog) dialog.classList.add('aiw-msg-menu-dialog');

    modal.querySelectorAll('[data-menu-act]').forEach(function(btn) {
      btn.addEventListener('click', async function() {
        var act = btn.getAttribute('data-menu-act');
        closeInlineModal(page);
        if (act === 'copy') {
          await copyTextSafely(msg.content || msg.error || '');
        } else if (act === 'quote') {
          quoteMessageAction(page, msg);
        } else if (act === 'forward') {
          await openForwardMessageModal(page, msg);
        } else if (act === 'select-text') {
          openSelectTextModal(page, msg);
        } else if (act === 'edit') {
          openEditMessageModal(page, msg);
        } else if (act === 'delete') {
          confirmDeleteMessage(page, msg);
        } else if (act === 'regen') {
          await regenerateAtMessage(page, msg.id);
        } else if (act === 'favorite') {
          await toggleFavoriteMessageAction(page, msg);
        } else if (act === 'share') {
          openShareMessageModal(page, msg);
        } else if (act === 'branch') {
          await branchChatFromMessage(page, msg);
        } else if (act === 'web-preview') {
          openWebViewRenderModal(page, msg);
        }
      });
    });
  }

  function bindMessageListDelegation(page) {
    var msgList = page.querySelector('#aiw-message-list');
    if (!msgList || msgList._aiwBound) return;
    msgList._aiwBound = true;

    msgList.addEventListener('click', async function(e) {
      var citeBtn = e.target.closest && e.target.closest('.aiw-cite-chip');
      if (citeBtn) {
        var cScope = citeBtn.getAttribute('data-cite-scope') || 'global';
        var cFileId = citeBtn.getAttribute('data-cite-file-id') || '';
        var cFileName = citeBtn.getAttribute('data-cite-file-name') || '';
        var cPage = citeBtn.getAttribute('data-cite-page') || '';
        if (cScope === 'global' && S()) {
          var gDoc = cFileId && typeof S().getGlobalDocument === 'function' ? await S().getGlobalDocument(cFileId) : null;
          if (!gDoc && cFileName && typeof S().listGlobalDocuments === 'function') {
            var allGDocs = await S().listGlobalDocuments('local_user');
            gDoc = allGDocs.find(function(d) { return d && d.name === cFileName; }) || null;
          }
          if (!gDoc) {
            notifyToast('该文件已从全局资料库移除');
            return;
          }
          if (global.AiWorkspaceLibrary && typeof global.AiWorkspaceLibrary.openGlobalDocPreviewModal === 'function') {
            if (cPage) notifyToast('正在打开《' + gDoc.name + '》（参考第 ' + cPage + ' 页）');
            global.AiWorkspaceLibrary.openGlobalDocPreviewModal(page, gDoc);
          }
        } else if (cScope === 'project' && S()) {
          var pidNow = (_state.activeChat && _state.activeChat.projectId) ? String(_state.activeChat.projectId).trim() : '';
          var pDocs = (pidNow && typeof S().listProjectDocuments === 'function') ? await S().listProjectDocuments(pidNow) : [];
          var pDoc = pDocs.find(function(d) { return (cFileId && d.id === cFileId) || (cFileName && d.name === cFileName); }) || null;
          if (!pDoc) {
            notifyToast('该文件已从当前项目来源移除');
            return;
          }
          if (global.AiWorkspaceProjects && typeof global.AiWorkspaceProjects.openDocPreviewModal === 'function') {
            global.AiWorkspaceProjects.openDocPreviewModal(page, pDoc);
          }
        }
        return;
      }
      var copyCodeBtn = e.target.closest && e.target.closest('.aiw-code-copy-btn');
      if (copyCodeBtn) {
        var encoded = copyCodeBtn.getAttribute('data-copy-code') || '';
        try {
          copyTextSafely(decodeURIComponent(encoded));
        } catch (_) {
          copyTextSafely(encoded);
        }
        return;
      }

      var retryBtn = e.target.closest && e.target.closest('.aiw-tool-retry-btn');
      if (retryBtn) {
        var msgId = retryBtn.getAttribute('data-msg-id');
        var toolId = retryBtn.getAttribute('data-tool-id');
        retryToolCall(page, msgId, toolId);
        return;
      }

      var actBtn = e.target.closest && e.target.closest('[data-msg-act]');
      if (!actBtn) return;
      var act = actBtn.getAttribute('data-msg-act');
      var msgId = actBtn.getAttribute('data-msg-id');
      var targetMsg = _state.messages.find(function(m) { return m.id === msgId; });
      if (!targetMsg) return;

      if (act === 'copy') {
        copyTextSafely(targetMsg.content || targetMsg.error || '');
      } else if (act === 'edit') {
        openEditMessageModal(page, targetMsg);
      } else if (act === 'regen') {
        regenerateAtMessage(page, msgId);
      } else if (act === 'translate') {
        openTranslateTargetModal(page, targetMsg);
      } else if (act === 'more') {
        openMessageMoreMenu(page, targetMsg);
      } else if (act === 'copy-trans') {
        var lang = actBtn.getAttribute('data-trans-lang') || '';
        var tObj = targetMsg.translations && targetMsg.translations[lang];
        if (tObj && tObj.text) copyTextSafely(tObj.text);
      } else if (act === 'hide-trans') {
        _state.activeTranslationLangMap[targetMsg.id] = '__hidden__';
        updateMainStage(page, { preserveScroll: true });
      } else if (act === 'switch-trans-lang') {
        var nextLang = actBtn.getAttribute('data-trans-lang') || '';
        if (nextLang) {
          _state.activeTranslationLangMap[targetMsg.id] = nextLang;
          updateMainStage(page, { preserveScroll: true });
        }
      }
    });
  }

  async function retryToolCall(page, msgId, toolId) {
    var targetMsg = _state.messages.find(function(m) { return m.id === msgId; });
    if (!targetMsg || !Array.isArray(targetMsg.toolCalls)) return;
    var tc = targetMsg.toolCalls.find(function(t) { return t.id === toolId; });
    if (!tc) return;

    var pluginApi = global.AiWorkspacePlugins || null;
    if (!pluginApi || typeof pluginApi.invokeTool !== 'function') {
      notifyToast('插件系统不可用');
      return;
    }

    tc.status = 'running';
    tc.summaryText = '正在重新使用 ' + (tc.toolLabel || tc.name || '工具') + '…';
    tc.error = '';
    updateMainStage(page, { preserveScroll: true });

    var activeChatId = _state.activeChat ? _state.activeChat.id : '';
    var parsedArgs = {};
    try {
      parsedArgs = tc.argumentsText ? JSON.parse(tc.argumentsText) : {};
    } catch (_) {}

    var startedAt = Date.now();
    try {
      var invokeRes = await pluginApi.invokeTool(tc.fullName || tc.name, parsedArgs, {
        chatId: activeChatId,
        source: 'user_retry'
      });
      var duration = Math.max(0, Date.now() - startedAt);
      tc.durationMs = duration;
      var resData = invokeRes ? (invokeRes.data !== undefined ? invokeRes.data : invokeRes.result) : null;
      if (invokeRes && invokeRes.ok) {
        tc.status = 'success';
        tc.error = '';
        try {
          tc.resultText = JSON.stringify(resData, null, 2);
        } catch (_) {
          tc.resultText = String(resData || '');
        }
        tc.summaryText = formatToolCallSummary(tc.fullName || tc.name, resData, '');
        notifyToast('工具重试成功');
      } else {
        tc.status = 'error';
        tc.error = (invokeRes && invokeRes.error) ? String(invokeRes.error) : '工具执行失败';
        tc.summaryText = tc.error;
        tc.resultText = JSON.stringify({ ok: false, error: tc.error });
        notifyToast('工具重试失败：' + tc.error);
      }
    } catch (err) {
      tc.status = 'error';
      tc.error = (err && err.message) ? err.message : '工具执行异常';
      tc.summaryText = tc.error;
      tc.resultText = JSON.stringify({ ok: false, error: tc.error });
      notifyToast('工具重试异常');
    }

    updateMainStage(page, { preserveScroll: true });
    await persistCurrentChatMessages();
  }

  function formatToolCallSummary(fullName, resData, errMsg) {
    if (errMsg) return String(errMsg);
    if (!resData || typeof resData !== 'object') return '已完成';
    if (fullName === 'builtin_time_utils.get_current_datetime') {
      return (resData.date || '') + ' ' + (resData.weekday || '') + ' ' + (resData.time || '') + (resData.utcOffset ? (' (' + resData.utcOffset + ')') : '');
    }
    if (fullName === 'builtin_dice_roller.roll_dice') {
      var rollsStr = Array.isArray(resData.rolls) ? ('[' + resData.rolls.join(', ') + ']') : '';
      return (resData.notation || '骰子') + ' → ' + rollsStr + ' = ' + (resData.total != null ? resData.total : '');
    }
    if (fullName === 'builtin_calculator.calculate_expression') {
      return (resData.expression || '') + ' = ' + (resData.result != null ? resData.result : '');
    }
    if (fullName === 'builtin_rp_random_event.generate_random_event') {
      return (resData.eventTitle ? ('[' + resData.eventTitle + '] ') : '') + (resData.eventSuggestion || '已生成随机事件建议');
    }
    if (fullName === 'builtin_rp_story_state.get_story_state') {
      var relN = Array.isArray(resData.relationships) ? resData.relationships.length : 0;
      var locN = Array.isArray(resData.locations) ? resData.locations.length : 0;
      var evtN = Array.isArray(resData.currentEvents) ? resData.currentEvents.length : 0;
      var unrN = Array.isArray(resData.unresolvedItems) ? resData.unresolvedItems.length : 0;
      return '人物关系 ' + relN + ' · 地点 ' + locN + ' · 事件 ' + evtN + ' · 待解决 ' + unrN;
    }
    if (resData.text) {
      var txt = String(resData.text).trim();
      return txt.length > 90 ? (txt.slice(0, 90) + '…') : txt;
    }
    return '已完成';
  }

  function renderToolCallsHtml(msg) {
    var list = msg && Array.isArray(msg.toolCalls) ? msg.toolCalls : [];
    if (!list.length) return '';
    var itemsHtml = list.map(function(tc) {
      var statusCls = tc.status === 'error' ? ' is-error' : (tc.status === 'running' ? ' is-running' : ' is-success');
      var statusText = tc.status === 'error' ? '失败' : (tc.status === 'running' ? '调用中' : '已完成');
      var titleText = tc.pluginName ? (tc.pluginName + ' · ' + (tc.toolLabel || tc.name)) : (tc.toolLabel || tc.name || '内置工具');
      var summary = tc.summaryText || statusText;
      var detailBody = '';
      if (tc.argumentsText || tc.resultText || tc.error) {
        detailBody =
          '<details class="aiw-tool-call-details">' +
            '<summary>查看详情' + (tc.durationMs ? (' (' + tc.durationMs + 'ms)') : '') + '</summary>' +
            (tc.argumentsText ? ('<div class="aiw-tool-call-kv"><span>参数：</span><code>' + escapeHtml(tc.argumentsText) + '</code></div>') : '') +
            (tc.resultText ? ('<div class="aiw-tool-call-kv"><span>结果：</span><pre>' + escapeHtml(tc.resultText) + '</pre></div>') : '') +
          '</details>';
      }
      var retryBtnHtml = '';
      if (tc.status === 'error') {
        retryBtnHtml = '<button type="button" class="aiw-tool-retry-btn" data-msg-id="' + escapeHtml(msg.id) + '" data-tool-id="' + escapeHtml(tc.id) + '"><i class="fa-solid fa-rotate-right"></i> 重试工具</button>';
      }
      return (
        '<div class="aiw-tool-call-item' + statusCls + '">' +
          '<div class="aiw-tool-call-head">' +
            '<span class="aiw-tool-call-name"><i class="fa-solid fa-puzzle-piece"></i> ' + escapeHtml(titleText) + '</span>' +
            '<span class="aiw-tool-call-badge' + statusCls + '">' + escapeHtml(statusText) + '</span>' +
          '</div>' +
          '<div class="aiw-tool-call-summary">' + escapeHtml(summary) + '</div>' +
          detailBody +
          retryBtnHtml +
        '</div>'
      );
    }).join('');
    return '<div class="aiw-tool-calls-wrap" aria-label="插件调用记录">' + itemsHtml + '</div>';
  }

  function updateStreamingBubbleDom(page, msg) {
    if (!page || !msg) return;
    var row = Array.from(page.querySelectorAll('.aiw-msg-row')).find(function(el) {
      return el.getAttribute('data-msg-id') === msg.id;
    });
    if (!row) {
      updateMainStage(page);
      return;
    }
    var existingToolWrap = row.querySelector('.aiw-tool-calls-wrap');
    var nextToolHtml = renderToolCallsHtml(msg);
    if (nextToolHtml) {
      var tempDiv = document.createElement('div');
      tempDiv.innerHTML = nextToolHtml;
      var nextToolEl = tempDiv.firstElementChild;
      if (existingToolWrap) {
        existingToolWrap.replaceWith(nextToolEl);
      } else {
        var bubbleRef = row.querySelector('.aiw-msg-bubble');
        if (bubbleRef) row.insertBefore(nextToolEl, bubbleRef);
      }
    } else if (existingToolWrap) {
      existingToolWrap.remove();
    }
    var bubble = row.querySelector('.aiw-msg-bubble');
    if (bubble) {
      bubble.innerHTML = msg.content
        ? renderMarkdownHtml(msg.content)
        : '<div class="aiw-streaming-placeholder"><span class="aiw-pulse-dot"></span><span>正在思考并生成回答...</span></div>';
    }
    var statusEl = row.querySelector('.aiw-msg-status');
    if (msg.content && !statusEl) {
      var st = document.createElement('div');
      st.className = 'aiw-msg-status';
      st.innerHTML = '<span class="aiw-pulse-dot"></span><span>正在输出...</span>';
      row.appendChild(st);
    }

    var scrollEl = page.querySelector('#aiw-main-scroll');
    if (scrollEl) {
      var distFromBottom = scrollEl.scrollHeight - scrollEl.scrollTop - scrollEl.clientHeight;
      if (distFromBottom < 120) {
        scrollEl.scrollTop = scrollEl.scrollHeight;
      }
    }
  }

  function syncComposerPlaceholder(page) {
    if (!page) return;
    var inputEl = page.querySelector('#aiw-input');
    if (!inputEl) return;
    if (_state.activeProjectHomeId && !_state.activeChat) {
      var proj = (_state.projects || []).find(function(p) { return p && p.id === _state.activeProjectHomeId; });
      inputEl.placeholder = proj ? ('在 ' + proj.name + ' 中开始新聊天') : '在项目中开始新聊天';
    } else {
      inputEl.placeholder = '问点什么...';
    }
  }

  function restoreComposerToBottom(page) {
    if (!page) return;
    var composerWrap = page.querySelector('.aiw-composer-wrap');
    var mainScroll = page.querySelector('#aiw-main-scroll');
    if (!composerWrap || !mainScroll || !mainScroll.parentNode) return;
    if (composerWrap.parentNode !== page) {
      mainScroll.insertAdjacentElement('afterend', composerWrap);
    }
    page.classList.remove('is-project-home');
  }

  async function renderProjectHomeStage(page) {
    if (!page || !_state.activeProjectHomeId) return;
    var host = page.querySelector('#aiw-project-home-stage');
    if (!host) return;
    var pid = _state.activeProjectHomeId;
    var proj = S() && typeof S().getProject === 'function'
      ? await S().getProject(pid)
      : ((_state.projects || []).find(function(p) { return p && p.id === pid; }) || null);

    // 异步校验：若在等待期间切换了项目或离开了项目主页，直接中止渲染
    if (_state.activeProjectHomeId !== pid) return;
    if (!proj) {
      _state.activeProjectHomeId = null;
      saveProjectHomeUiState();
      restoreComposerToBottom(page);
      syncComposerPlaceholder(page);
      updateMainStage(page);
      return;
    }

    var color = proj.color || '#ec4899';
    var iconRenderer = (global.AiWorkspaceProjects && typeof global.AiWorkspaceProjects.renderProjectIconHtml === 'function')
      ? global.AiWorkspaceProjects.renderProjectIconHtml
      : function(ic) { return '<i class="' + escapeHtml(ic || 'fa-solid fa-folder') + '"></i>'; };
    var formatTimeFn = (global.AiWorkspaceProjects && typeof global.AiWorkspaceProjects.formatTime === 'function')
      ? global.AiWorkspaceProjects.formatTime
      : function(ts) { return ts ? new Date(ts).toLocaleString() : ''; };
    var formatBytesFn = (global.AiWorkspaceProjects && typeof global.AiWorkspaceProjects.formatBytes === 'function')
      ? global.AiWorkspaceProjects.formatBytes
      : function(b) { return (b || 0) + ' B'; };

    var allChats = S() ? await S().listChats() : (_state.chats || []);
    var projDocs = (S() && typeof S().listProjectDocuments === 'function')
      ? await S().listProjectDocuments(pid)
      : [];

    if (_state.activeProjectHomeId !== pid) return;

    var projChats = allChats.filter(function(c) { return c && c.projectId === pid; })
      .sort(function(a, b) { return (b.updatedAt || b.createdAt || 0) - (a.updatedAt || a.createdAt || 0); });

    var docSort = _state.activeProjectHomeDocSort || 'time_desc';
    var sortedDocs = projDocs.slice().sort(function(a, b) {
      if (docSort === 'name_asc') {
        return String(a.name || '').localeCompare(String(b.name || ''), 'zh-CN');
      }
      if (docSort === 'size_desc') {
        return (Number(b.size) || 0) - (Number(a.size) || 0);
      }
      return (Number(b.createdAt || b.updatedAt) || 0) - (Number(a.createdAt || a.updatedAt) || 0);
    });

    var activeTab = _state.activeProjectHomeTab === 'sources' ? 'sources' : 'chats';

    var listBodyHtml = '';
    if (activeTab === 'chats') {
      if (projChats.length === 0) {
        listBodyHtml =
          '<div class="aiw-proj-home-empty">' +
            '<div class="aiw-proj-home-empty-icon"><i class="fa-regular fa-comments"></i></div>' +
            '<div class="aiw-proj-home-empty-title">暂无聊天记录</div>' +
            '<div class="aiw-proj-home-empty-text">在上方输入框发送消息，即可在本项目中开始新聊天。</div>' +
          '</div>';
      } else {
        listBodyHtml =
          '<div class="aiw-proj-home-list">' +
            projChats.map(function(c) {
              var msgCount = Array.isArray(c.messages) ? c.messages.length : 0;
              var timeStr = formatTimeFn(c.updatedAt || c.createdAt);
              return (
                '<div class="aiw-proj-home-row" data-ph-chat-id="' + escapeHtml(c.id) + '">' +
                  '<div class="aiw-proj-home-row-main">' +
                    '<div class="aiw-proj-home-row-title">' +
                      (c.pinned ? '<i class="fa-solid fa-thumbtack" style="color:var(--aiw-pink-deep); margin-right:5px;"></i>' : '') +
                      escapeHtml(c.title || '新对话') +
                    '</div>' +
                    '<div class="aiw-proj-home-row-sub">' + msgCount + ' 条消息 · ' + escapeHtml(timeStr) + '</div>' +
                  '</div>' +
                  '<div class="aiw-proj-home-row-actions">' +
                    '<button type="button" class="aiw-icon-btn" data-ph-chat-pin="' + escapeHtml(c.id) + '" title="' + (c.pinned ? '取消置顶' : '置顶聊天') + '"><i class="fa-solid fa-thumbtack' + (c.pinned ? ' is-pinned-ic' : '') + '"></i></button>' +
                    '<button type="button" class="aiw-icon-btn" data-ph-chat-rename="' + escapeHtml(c.id) + '" title="重命名"><i class="fa-solid fa-pen"></i></button>' +
                    '<button type="button" class="aiw-icon-btn" data-ph-chat-move="' + escapeHtml(c.id) + '" title="移动到其他项目 / 移出"><i class="fa-solid fa-share-from-square"></i></button>' +
                    '<button type="button" class="aiw-icon-btn is-danger" data-ph-chat-del="' + escapeHtml(c.id) + '" title="删除"><i class="fa-regular fa-trash-can"></i></button>' +
                  '</div>' +
                '</div>'
              );
            }).join('') +
          '</div>';
      }
    } else {
      listBodyHtml =
        '<input type="file" id="aiw-ph-doc-input" accept=".txt,.md,.markdown,.pdf,.docx" multiple style="display:none;">' +
        (sortedDocs.length === 0
          ? '<div class="aiw-proj-home-empty">' +
              '<div class="aiw-proj-home-empty-icon"><i class="fa-regular fa-file-lines"></i></div>' +
              '<div class="aiw-proj-home-empty-title">为项目添加资料</div>' +
              '<div class="aiw-proj-home-empty-text">上传文件，让项目中的 AI 聊天能够参考这些内容。</div>' +
              '<button type="button" class="aiw-primary-btn aiw-btn-sm" id="aiw-ph-doc-upload-empty" style="background-color:' + escapeHtml(color) + '; margin-top:4px;"><i class="fa-solid fa-plus"></i> 添加来源</button>' +
            '</div>'
          : '<div class="aiw-proj-home-sources-bar">' +
              '<select class="aiw-ph-sort-select" id="aiw-ph-doc-sort" aria-label="排序方式">' +
                '<option value="time_desc"' + (docSort === 'time_desc' ? ' selected' : '') + '>按上传时间（最新）</option>' +
                '<option value="name_asc"' + (docSort === 'name_asc' ? ' selected' : '') + '>按文件名称</option>' +
                '<option value="size_desc"' + (docSort === 'size_desc' ? ' selected' : '') + '>按文件大小</option>' +
              '</select>' +
              '<button type="button" class="aiw-primary-btn aiw-btn-sm" id="aiw-ph-doc-upload" style="background-color:' + escapeHtml(color) + ';"><i class="fa-solid fa-plus"></i> 添加来源</button>' +
            '</div>' +
            '<div class="aiw-proj-home-list">' +
              sortedDocs.map(function(doc) {
                var iconCls = 'fa-solid fa-file-lines';
                if (doc.type === 'pdf') iconCls = 'fa-solid fa-file-pdf';
                else if (doc.type === 'docx') iconCls = 'fa-solid fa-file-word';
                else if (doc.type === 'md' || doc.type === 'markdown') iconCls = 'fa-solid fa-file-code';
                return (
                  '<div class="aiw-proj-home-row" data-ph-doc-id="' + escapeHtml(doc.id) + '">' +
                    '<div class="aiw-proj-home-row-main aiw-proj-home-doc-main">' +
                      '<span class="aiw-proj-home-doc-ic" style="color:' + escapeHtml(color) + ';"><i class="' + iconCls + '"></i></span>' +
                      '<div style="min-width:0; flex:1;">' +
                        '<div class="aiw-proj-home-row-title">' + escapeHtml(doc.name) + '</div>' +
                        '<div class="aiw-proj-home-row-sub">' + escapeHtml((doc.type || 'txt').toUpperCase()) + ' · ' + escapeHtml(formatBytesFn(doc.size)) + ' · ' + escapeHtml(formatTimeFn(doc.createdAt)) + '</div>' +
                      '</div>' +
                    '</div>' +
                    '<div class="aiw-proj-home-row-actions">' +
                      '<button type="button" class="aiw-icon-btn" data-ph-doc-view="' + escapeHtml(doc.id) + '" title="预览"><i class="fa-solid fa-eye"></i></button>' +
                      '<button type="button" class="aiw-icon-btn" data-ph-doc-rename="' + escapeHtml(doc.id) + '" title="重命名"><i class="fa-solid fa-pen"></i></button>' +
                      '<button type="button" class="aiw-icon-btn is-danger" data-ph-doc-del="' + escapeHtml(doc.id) + '" title="删除"><i class="fa-regular fa-trash-can"></i></button>' +
                    '</div>' +
                  '</div>'
                );
              }).join('') +
            '</div>');
    }

    // 保留现有 .aiw-composer-wrap DOM 节点（不重新创建输入组件）
    var composerWrap = page.querySelector('.aiw-composer-wrap');
    if (composerWrap && composerWrap.parentNode === host) {
      page.appendChild(composerWrap);
    }

    host.innerHTML =
      '<div class="aiw-proj-home-wrap">' +
        '<div class="aiw-proj-home-head">' +
          '<div class="aiw-proj-home-title-row">' +
            '<div class="aiw-proj-home-icon" style="background:' + escapeHtml(color) + '1a; color:' + escapeHtml(color) + ';">' + iconRenderer(proj.icon) + '</div>' +
            '<div class="aiw-proj-home-title-meta">' +
              '<h2 class="aiw-proj-home-title">' + escapeHtml(proj.name) + '</h2>' +
              (proj.description ? '<div class="aiw-proj-home-desc">' + escapeHtml(proj.description) + '</div>' : '') +
            '</div>' +
          '</div>' +
          '<button type="button" class="aiw-icon-btn" id="aiw-proj-home-more-btn" title="更多操作"><i class="fa-solid fa-ellipsis"></i></button>' +
        '</div>' +
        '<div class="aiw-proj-home-composer-slot" id="aiw-proj-home-composer-slot"></div>' +
        '<div class="aiw-proj-home-tabs" role="tablist">' +
          '<button type="button" class="aiw-proj-home-tab' + (activeTab === 'chats' ? ' active' : '') + '" data-proj-home-tab="chats" role="tab">聊天 <span>' + projChats.length + '</span></button>' +
          '<button type="button" class="aiw-proj-home-tab' + (activeTab === 'sources' ? ' active' : '') + '" data-proj-home-tab="sources" role="tab">来源 <span>' + projDocs.length + '</span></button>' +
        '</div>' +
        '<div class="aiw-proj-home-body">' + listBodyHtml + '</div>' +
      '</div>';

    var slotEl = host.querySelector('#aiw-proj-home-composer-slot');
    if (composerWrap && slotEl) {
      slotEl.appendChild(composerWrap);
      page.classList.add('is-project-home');
    }

    var moreBtn = host.querySelector('#aiw-proj-home-more-btn');
    if (moreBtn && global.AiWorkspaceProjects && typeof global.AiWorkspaceProjects.openProjectPopoverMenu === 'function') {
      moreBtn.addEventListener('click', function(e) {
        e.stopPropagation();
        global.AiWorkspaceProjects.openProjectPopoverMenu(page, proj, moreBtn, {
          mode: 'home',
          onDone: function() {
            reloadChatList(page);
            renderProjectHomeStage(page);
          },
          onDeleted: function() {
            _state.activeProjectHomeId = null;
            saveProjectHomeUiState();
            startNewChat(page, true);
            reloadChatList(page);
          }
        });
      });
    }

    host.querySelectorAll('[data-proj-home-tab]').forEach(function(tabBtn) {
      tabBtn.addEventListener('click', function() {
        _state.activeProjectHomeTab = tabBtn.getAttribute('data-proj-home-tab') || 'chats';
        saveProjectHomeUiState();
        renderProjectHomeStage(page);
      });
    });

    host.querySelectorAll('[data-ph-chat-id]').forEach(function(row) {
      row.addEventListener('click', async function(e) {
        if (e.target.closest('.aiw-proj-home-row-actions')) return;
        var cid = row.getAttribute('data-ph-chat-id');
        await loadChatIntoState(page, cid);
      });
    });

    host.querySelectorAll('[data-ph-chat-pin]').forEach(function(btn) {
      btn.addEventListener('click', async function(e) {
        e.stopPropagation();
        var cid = btn.getAttribute('data-ph-chat-pin');
        if (S() && typeof S().togglePinChat === 'function') {
          var updated = await S().togglePinChat(cid);
          notifyToast(updated && updated.pinned ? '已置顶对话' : '已取消置顶');
          await reloadChatList(page);
          renderProjectHomeStage(page);
        }
      });
    });

    host.querySelectorAll('[data-ph-chat-rename]').forEach(function(btn) {
      btn.addEventListener('click', async function(e) {
        e.stopPropagation();
        var cid = btn.getAttribute('data-ph-chat-rename');
        var target = await S().getChat(cid);
        if (target && global.AiWorkspaceProjects && typeof global.AiWorkspaceProjects.openChatRenameModal === 'function') {
          global.AiWorkspaceProjects.openChatRenameModal(page, target, async function() {
            await reloadChatList(page);
            renderProjectHomeStage(page);
          });
        }
      });
    });

    host.querySelectorAll('[data-ph-chat-move]').forEach(function(btn) {
      btn.addEventListener('click', async function(e) {
        e.stopPropagation();
        var cid = btn.getAttribute('data-ph-chat-move');
        var target = await S().getChat(cid);
        if (target && global.AiWorkspaceProjects && typeof global.AiWorkspaceProjects.openChatAssignProjectModal === 'function') {
          global.AiWorkspaceProjects.openChatAssignProjectModal(page, target, async function() {
            await reloadChatList(page);
            renderProjectHomeStage(page);
          });
        }
      });
    });

    host.querySelectorAll('[data-ph-chat-del]').forEach(function(btn) {
      btn.addEventListener('click', async function(e) {
        e.stopPropagation();
        var cid = btn.getAttribute('data-ph-chat-del');
        var target = await S().getChat(cid);
        if (target && global.AiWorkspaceProjects && typeof global.AiWorkspaceProjects.openChatDeleteConfirmModal === 'function') {
          global.AiWorkspaceProjects.openChatDeleteConfirmModal(page, target, async function() {
            await reloadChatList(page);
            renderProjectHomeStage(page);
          });
        }
      });
    });

    var sortSel = host.querySelector('#aiw-ph-doc-sort');
    if (sortSel) {
      sortSel.addEventListener('change', function() {
        _state.activeProjectHomeDocSort = sortSel.value || 'time_desc';
        saveProjectHomeUiState();
        renderProjectHomeStage(page);
      });
    }

    var docUploadBtn = host.querySelector('#aiw-ph-doc-upload');
    var docUploadEmptyBtn = host.querySelector('#aiw-ph-doc-upload-empty');
    var docInput = host.querySelector('#aiw-ph-doc-input');
    if (docInput) {
      if (docUploadBtn) docUploadBtn.addEventListener('click', function() { docInput.click(); });
      if (docUploadEmptyBtn) docUploadEmptyBtn.addEventListener('click', function() { docInput.click(); });
      docInput.addEventListener('change', async function() {
        var files = docInput.files;
        if (!files || files.length === 0) return;
        var uploadTargetPid = pid;
        var okCount = 0;
        var errs = [];
        for (var i = 0; i < files.length; i++) {
          try {
            var parsed = await global.AiWorkspaceProjects.parseUploadedFile(files[i]);
            await S().saveProjectDocument({
              projectId: uploadTargetPid,
              name: parsed.name,
              type: parsed.type,
              size: parsed.size,
              content: parsed.content
            });
            okCount++;
          } catch (err) {
            errs.push((files[i] && files[i].name ? files[i].name : '文件') + '：' + (err && err.message ? err.message : '解析失败'));
          }
        }
        docInput.value = '';
        if (okCount > 0) notifyToast('成功上传并解析 ' + okCount + ' 份资料');
        if (errs.length > 0) notifyToast('部分文件未能导入：' + errs[0]);
        if (_state.activeProjectHomeId === uploadTargetPid) {
          renderProjectHomeStage(page);
        }
      });
    }

    host.querySelectorAll('[data-ph-doc-view]').forEach(function(btn) {
      btn.addEventListener('click', async function(e) {
        e.stopPropagation();
        var did = btn.getAttribute('data-ph-doc-view');
        var doc = await S().getProjectDocument(did, pid);
        if (doc && global.AiWorkspaceProjects && typeof global.AiWorkspaceProjects.openDocPreviewModal === 'function') {
          global.AiWorkspaceProjects.openDocPreviewModal(page, doc);
        }
      });
    });

    host.querySelectorAll('[data-ph-doc-rename]').forEach(function(btn) {
      btn.addEventListener('click', async function(e) {
        e.stopPropagation();
        var did = btn.getAttribute('data-ph-doc-rename');
        var doc = await S().getProjectDocument(did, pid);
        if (doc && global.AiWorkspaceProjects && typeof global.AiWorkspaceProjects.openDocRenameModal === 'function') {
          global.AiWorkspaceProjects.openDocRenameModal(page, proj, doc, function() {
            if (_state.activeProjectHomeId === pid) renderProjectHomeStage(page);
          });
        }
      });
    });

    host.querySelectorAll('[data-ph-doc-del]').forEach(function(btn) {
      btn.addEventListener('click', async function(e) {
        e.stopPropagation();
        var did = btn.getAttribute('data-ph-doc-del');
        var doc = await S().getProjectDocument(did, pid);
        if (doc && global.AiWorkspaceProjects && typeof global.AiWorkspaceProjects.openDocDeleteConfirmModal === 'function') {
          global.AiWorkspaceProjects.openDocDeleteConfirmModal(page, proj, doc, function() {
            if (_state.activeProjectHomeId === pid) renderProjectHomeStage(page);
          });
        }
      });
    });
  }

  async function openProjectHome(page, projectId, options) {
    if (!page || !projectId) return;
    if (_state.isStreaming) {
      notifyToast('请先停止当前回答再切换项目');
      return;
    }
    var proj = S() && typeof S().getProject === 'function' ? await S().getProject(projectId) : null;
    if (!proj) {
      notifyToast('项目不存在或已被删除');
      _state.activeProjectHomeId = null;
      saveProjectHomeUiState();
      return;
    }
    _state.activeProjectHomeId = projectId;
    if (options && options.tab) {
      _state.activeProjectHomeTab = options.tab;
    }
    saveProjectHomeUiState();
    _state.activeChatId = null;
    _state.activeChat = null;
    _state.messages = [];
    _state.quotedMessage = null;
    _state.explicitNoPreset = false;

    var preset = null;
    if (proj.defaultPresetId && S()) {
      var allPresets = await S().listPresets();
      preset = allPresets.find(function(p) { return p && p.id === proj.defaultPresetId; }) || null;
    }
    if (!preset) {
      preset = (!_state.general || _state.general.autoUseDefaultPreset !== false)
        ? _state.defaultPreset
        : null;
    }
    _state.activePreset = preset;

    syncQuoteBarUI(page);
    await refreshEffectiveApi();
    syncContextStrip(page);
    syncComposerPlaceholder(page);
    updateMainStage(page);
    renderSidebarProjects(page);
    renderSidebarChats(page);
  }

  function updateMainStage(page, options) {
    if (!page) return;
    var preserveScroll = !!(options && options.preserveScroll);
    var scrollEl = page.querySelector('#aiw-main-scroll');
    var prevScrollTop = scrollEl ? scrollEl.scrollTop : 0;

    var emptyStage = page.querySelector('#aiw-empty-stage');
    var projHomeStage = page.querySelector('#aiw-project-home-stage');
    var msgList = page.querySelector('#aiw-message-list');
    var emptyTitle = page.querySelector('#aiw-empty-title');
    var emptySub = page.querySelector('#aiw-empty-sub');
    var emptyCta = page.querySelector('#aiw-empty-api-cta');
    var topbarTitle = page.querySelector('#aiw-topbar-title');

    if (topbarTitle) {
      if (_state.activeChat && _state.activeChat.title) {
        topbarTitle.textContent = _state.activeChat.title;
      } else if (_state.activeProjectHomeId) {
        var homeProj = (_state.projects || []).find(function(p) { return p && p.id === _state.activeProjectHomeId; });
        topbarTitle.textContent = homeProj ? homeProj.name : '项目主页';
      } else {
        topbarTitle.textContent = '知屿';
      }
    }

    syncComposerPlaceholder(page);

    if (_state.messages.length === 0 && _state.activeProjectHomeId && !_state.activeChat) {
      if (emptyStage) emptyStage.hidden = true;
      if (msgList) {
        msgList.hidden = true;
        msgList.innerHTML = '';
      }
      if (projHomeStage) {
        projHomeStage.hidden = false;
        renderProjectHomeStage(page);
      }
      return;
    }

    restoreComposerToBottom(page);
    if (projHomeStage) {
      projHomeStage.hidden = true;
      projHomeStage.innerHTML = '';
    }

    if (_state.messages.length === 0) {
      if (emptyStage) emptyStage.hidden = false;
      if (msgList) {
        msgList.hidden = true;
        msgList.innerHTML = '';
      }
      if (emptyTitle) {
        emptyTitle.textContent = (_state.activeChat && _state.activeChat.title)
          ? _state.activeChat.title
          : '有什么可以帮你的？';
      }
      var api = _state.effectiveApi;
      var preset = resolveEffectivePresetForState();
      if (emptySub) {
        if (!api || !api.configured) {
          emptySub.textContent = '请先在弯弯机设置或「知屿专属 API」中配置接口与模型后开始对话。';
        } else {
          var subParts = [api.sourceLabel + ' · ' + api.model];
          if (preset) subParts.push('预设：' + preset.name);
          emptySub.textContent = subParts.join('  |  ');
        }
      }
      if (emptyCta) {
        emptyCta.hidden = !!(api && api.configured);
      }
      return;
    }

    if (emptyStage) emptyStage.hidden = true;
    if (msgList) {
      msgList.hidden = false;
      var total = _state.messages.length;
      msgList.innerHTML = _state.messages.map(function(m, idx) {
        return renderMessageItemHtml(m, idx, total);
      }).join('');
    }

    if (scrollEl) {
      scrollEl.scrollTop = preserveScroll ? prevScrollTop : scrollEl.scrollHeight;
    }
  }

  function setSidebarOpen(page, open) {
    if (!page) return;
    _state.sidebarOpen = !!open;
    var backdrop = page.querySelector('#aiw-sidebar-backdrop');
    var sidebar = page.querySelector('#aiw-sidebar');
    if (backdrop) backdrop.classList.toggle('open', _state.sidebarOpen);
    if (sidebar) sidebar.classList.toggle('open', _state.sidebarOpen);
    if (_state.sidebarOpen && _state.attachOpen) {
      setAttachOpen(page, false);
    }
  }

  function setAttachOpen(page, open) {
    if (!page) return;
    _state.attachOpen = !!open;
    var backdrop = page.querySelector('#aiw-attach-backdrop');
    var sheet = page.querySelector('#aiw-attach-sheet');
    if (backdrop) backdrop.classList.toggle('open', _state.attachOpen);
    if (sheet) sheet.classList.toggle('open', _state.attachOpen);
    if (_state.attachOpen && _state.sidebarOpen) {
      setSidebarOpen(page, false);
    }
  }

  function syncDeepThinkUI(page) {
    if (!page) return;
    var chipBar = page.querySelector('#aiw-mode-chip-bar');
    var row = page.querySelector('#aiw-attach-deep-think');
    var stateEl = page.querySelector('#aiw-deep-think-state');
    if (chipBar) chipBar.hidden = !_state.deepThinkEnabled;
    if (row) row.classList.toggle('is-active', _state.deepThinkEnabled);
    if (stateEl) stateEl.textContent = _state.deepThinkEnabled ? '已开启' : '关闭';
  }

  function syncComposerButtons(page) {
    if (!page) return;
    var input = page.querySelector('#aiw-input');
    var sendBtn = page.querySelector('#aiw-send-btn');
    var stopBtn = page.querySelector('#aiw-stop-btn');
    var voiceBtn = page.querySelector('#aiw-voice-btn');
    var micBtn = page.querySelector('#aiw-mic-btn');
    if (!input) return;

    input.style.height = 'auto';
    input.style.height = Math.min(116, Math.max(24, input.scrollHeight)) + 'px';

    if (_state.isStreaming) {
      if (stopBtn) stopBtn.hidden = false;
      if (sendBtn) sendBtn.hidden = true;
      if (voiceBtn) voiceBtn.hidden = true;
      if (micBtn) micBtn.hidden = true;
      return;
    }

    if (stopBtn) stopBtn.hidden = true;
    if (micBtn) micBtn.hidden = false;

    var hasText = input.value.trim().length > 0;
    if (sendBtn) sendBtn.hidden = !hasText;
    if (voiceBtn) voiceBtn.hidden = hasText;
  }

  // ===== 核心：真实流式发送与重新生成 =====
  function buildQuotedPromptText(userText, quoteObj) {
    if (!quoteObj || !quoteObj.content) return userText;
    var roleLabel = quoteObj.role === 'assistant' ? '知屿先前的回复' : '先前的消息';
    var quotedLines = String(quoteObj.content).replace(/\r?\n/g, '\n> ');
    return '【引用' + roleLabel + '】\n> ' + quotedLines + '\n\n' + userText;
  }

  async function persistCurrentChatMessages() {
    if (!S() || !_state.activeChat) return null;
    var cleanMessages = _state.messages.map(function(m) {
      var item = {
        id: m.id,
        role: m.role,
        content: m.content || '',
        createdAt: m.createdAt || Date.now(),
        model: m.model || '',
        error: m.error || '',
        aborted: !!m.aborted,
        deepThink: !!m.deepThink
      };
      if (m.quote && m.quote.content) item.quote = m.quote;
      if (m.editedAt) item.editedAt = m.editedAt;
      if (m.translations && typeof m.translations === 'object') item.translations = m.translations;
      if (Array.isArray(m.toolCalls) && m.toolCalls.length > 0) item.toolCalls = m.toolCalls;
      return item;
    });
    _state.activeChat = await S().saveChat({
      id: _state.activeChat.id,
      title: _state.activeChat.title,
      model: _state.activeChat.model,
      presetId: _state.activeChat.presetId,
      presetSnapshot: _state.activeChat.presetSnapshot,
      messages: cleanMessages,
      updatedAt: Date.now()
    });
    await reloadChatList(document.getElementById(PAGE_ID));
    return _state.activeChat;
  }

  function triggerBackgroundMemoryQueue(effectiveApi) {
    if (!M() || typeof M().processMemoryTaskQueue !== 'function') return;
    M().processMemoryTaskQueue(effectiveApi).then(function(qRes) {
      if (!qRes) return;
      if (Array.isArray(qRes.summarizedChats) && _state.activeChat) {
        var matchedSum = qRes.summarizedChats.find(function(c) { return c && c.id === _state.activeChat.id; });
        if (matchedSum) {
          _state.activeChat.summary = matchedSum.summary || '';
          _state.activeChat.summaryLegacyBase = matchedSum.summaryLegacyBase || '';
          _state.activeChat.summarySegments = Array.isArray(matchedSum.summarySegments) ? matchedSum.summarySegments.slice() : [];
          _state.activeChat.summaryUpToCount = matchedSum.summaryUpToCount || 0;
          _state.activeChat.summaryUpdatedAt = matchedSum.summaryUpdatedAt || 0;
        }
      }
      var addedCount = qRes.addedCount || 0;
      var updatedCount = qRes.updatedCount || 0;
      var deletedCount = qRes.deletedCount || 0;
      if (addedCount > 0 || updatedCount > 0 || deletedCount > 0) {
        syncSidebarMemoryBadge(document.getElementById(PAGE_ID));
        if (deletedCount > 0 && addedCount === 0 && updatedCount === 0) {
          notifyToast('已遗忘并删除 ' + deletedCount + ' 条长期记忆');
        } else {
          notifyToast('已自动记住 ' + (addedCount + updatedCount) + ' 条长期记忆');
        }
      }
      var shouldRefreshSettings = addedCount > 0 || updatedCount > 0 || deletedCount > 0 ||
        (qRes.processed || 0) > 0 ||
        (Array.isArray(qRes.summarizedChats) && qRes.summarizedChats.length > 0) ||
        (Array.isArray(qRes.failedTasks) && qRes.failedTasks.length > 0);
      if (shouldRefreshSettings && global.AiWorkspaceSettings && typeof global.AiWorkspaceSettings.refreshMemoryViewsIfOpen === 'function') {
        global.AiWorkspaceSettings.refreshMemoryViewsIfOpen();
      }
    }).catch(function(err) {
      console.warn('[AiWorkspace] background memory queue error:', err && err.message ? err.message : err);
    });
  }

  if (typeof global.addEventListener === 'function') {
    global.addEventListener('aiw:memory-queue-updated', function(ev) {
      var qRes = (ev && ev.detail) || {};
      if (Array.isArray(qRes.summarizedChats) && _state.activeChat) {
        var matchedRetrySum = qRes.summarizedChats.find(function(c) { return c && c.id === _state.activeChat.id; });
        if (matchedRetrySum) {
          _state.activeChat.summary = matchedRetrySum.summary || '';
          _state.activeChat.summaryLegacyBase = matchedRetrySum.summaryLegacyBase || '';
          _state.activeChat.summarySegments = Array.isArray(matchedRetrySum.summarySegments) ? matchedRetrySum.summarySegments.slice() : [];
          _state.activeChat.summaryUpToCount = matchedRetrySum.summaryUpToCount || 0;
          _state.activeChat.summaryUpdatedAt = matchedRetrySum.summaryUpdatedAt || 0;
        }
      }
      var addedCount = qRes.addedCount || 0;
      var updatedCount = qRes.updatedCount || 0;
      var deletedCount = qRes.deletedCount || 0;
      var page = document.getElementById(PAGE_ID);
      if (addedCount > 0 || updatedCount > 0 || deletedCount > 0) {
        if (page) syncSidebarMemoryBadge(page);
        if (deletedCount > 0 && addedCount === 0 && updatedCount === 0) {
          notifyToast('已遗忘并删除 ' + deletedCount + ' 条长期记忆');
        } else {
          notifyToast('后台重试后已自动记住 ' + (addedCount + updatedCount) + ' 条长期记忆');
        }
      }
      if (global.AiWorkspaceSettings && typeof global.AiWorkspaceSettings.refreshMemoryViewsIfOpen === 'function') {
        global.AiWorkspaceSettings.refreshMemoryViewsIfOpen();
      }
    });
  }

  function sanitizeErrorText(raw) {
    return String(raw || '')
      .replace(/\bsk-(?:proj-|live-|test-)?[A-Za-z0-9_-]{8,}\b/gi, 'sk-***')
      .replace(/\bBearer\s+[A-Za-z0-9._-]{8,}\b/gi, 'Bearer ***')
      .replace(/\bAIza[0-9A-Za-z_-]{10,}\b/g, 'AIza***');
  }


  function buildProjectSourceTools() {
    return [
      {
        type: 'function',
        function: {
          name: 'search_project_sources',
          description: '在当前项目的已上传来源文件中检索与问题相关的片段。仅限当前项目，无需也不可指定 projectId。',
          parameters: {
            type: 'object',
            properties: {
              query: { type: 'string', description: '检索关键词或自然语言问题' },
              limit: { type: 'number', description: '最多返回片段数（1-6，默认 4）' },
              fileName: { type: 'string', description: '可选：限定按指定文件名过滤检索' }
            },
            required: ['query']
          }
        }
      },
      {
        type: 'function',
        function: {
          name: 'list_project_sources',
          description: '列出当前项目已上传的所有来源文件元数据（文件名、类型、大小、总分段数）。',
          parameters: { type: 'object', properties: {} }
        }
      },
      {
        type: 'function',
        function: {
          name: 'read_project_source_segment',
          description: '分段读取当前项目中指定来源文件的内容（适合总结或跨文件对比）。',
          parameters: {
            type: 'object',
            properties: {
              fileName: { type: 'string', description: '来源文件名称' },
              startChunk: { type: 'number', description: '起始片段编号（从 1 开始，默认 1）' },
              count: { type: 'number', description: '连续读取片段数（1-3，默认 2）' }
            },
            required: ['fileName']
          }
        }
      }
    ];
  }

  async function executeBuiltInProjectSourceTool(toolName, rawArgs, trustedChatId, trustedProjectId, callState) {
    var pid = String(trustedProjectId || '').trim();
    if (!pid || !S()) {
      return { ok: false, fullName: toolName, pluginName: '项目来源', toolLabel: toolName, error: '当前对话未绑定项目，无权访问项目来源' };
    }

    // 每次工具调用实时校验当前对话与项目归属，严禁模型参数覆盖 projectId
    if (trustedChatId && typeof S().getChat === 'function') {
      var liveChat = await S().getChat(trustedChatId);
      if (!liveChat || String(liveChat.projectId || '').trim() !== pid) {
        return { ok: false, fullName: toolName, pluginName: '项目来源', toolLabel: toolName, error: '对话归属已变更，已拒绝跨项目来源访问' };
      }
    }
    if (typeof S().getProject === 'function') {
      var liveProj = await S().getProject(pid);
      if (!liveProj) {
        return { ok: false, fullName: toolName, pluginName: '项目来源', toolLabel: toolName, error: '所属项目不存在或已删除' };
      }
    }

    if (callState) {
      callState.count = (callState.count || 0) + 1;
      if (callState.count > 5) {
        return { ok: false, fullName: toolName, pluginName: '项目来源', toolLabel: toolName, error: '单轮来源检索已达次数上限（5 次），请基于已获取片段作答' };
      }
    }

    var args = rawArgs && typeof rawArgs === 'object' ? rawArgs : {};

    if (toolName === 'list_project_sources') {
      var manifest = typeof S().listProjectDocumentManifest === 'function'
        ? await S().listProjectDocumentManifest(pid)
        : [];
      var fileNames = manifest.map(function(d) { return d.name; });
      return {
        ok: true,
        fullName: toolName,
        pluginName: '项目来源',
        toolLabel: '查看项目来源列表',
        result: {
          found: manifest.length > 0,
          totalFiles: manifest.length,
          files: manifest.map(function(d) {
            return { name: d.name, type: d.type, size: d.size, totalChunks: d.totalChunks };
          })
        },
        summaryText: manifest.length ? ('已列出 ' + manifest.length + ' 份项目来源：' + fileNames.slice(0, 4).join('、')) : '当前项目暂无上传来源文件'
      };
    }

    if (toolName === 'read_project_source_segment') {
      var fileName = String(args.fileName || '').trim();
      var startChunk = Math.max(1, Number(args.startChunk) || 1);
      var count = Math.max(1, Math.min(3, Number(args.count) || 2));
      var segRes = typeof S().readProjectDocumentSegment === 'function'
        ? await S().readProjectDocumentSegment(pid, fileName, startChunk, count)
        : null;
      if (!segRes || !segRes.segments || segRes.segments.length === 0) {
        return {
          ok: true,
          fullName: toolName,
          pluginName: '项目来源',
          toolLabel: '分段读取来源',
          result: { found: false, message: '未在当前项目中找到指定文件或片段，请勿编造内容' },
          summaryText: '未找到指定来源文件'
        };
      }
      return {
        ok: true,
        fullName: toolName,
        pluginName: '项目来源',
        toolLabel: '分段读取来源',
        result: {
          found: true,
          fileName: segRes.docName,
          totalChunks: segRes.totalChunks,
          hasMore: segRes.hasMore,
          nextStartChunk: segRes.nextStartChunk,
          segments: segRes.segments
        },
        summaryText: '已读取《' + segRes.docName + '》' + segRes.segments.length + ' 个片段'
      };
    }

    // search_project_sources
    var query = String(args.query || '').trim();
    var limit = Math.max(1, Math.min(6, Number(args.limit) || 4));
    var fileFilter = String(args.fileName || '').trim();
    var hits = typeof S().searchProjectDocuments === 'function'
      ? await S().searchProjectDocuments(pid, query, { maxChunks: limit, maxTotalChars: 2000, fileName: fileFilter })
      : [];
    if (!hits.length) {
      return {
        ok: true,
        fullName: toolName,
        pluginName: '项目来源',
        toolLabel: '检索项目来源',
        result: { found: false, query: query, sources: [], message: '未找到相关来源内容，请如实告知用户，不得编造文件内容' },
        summaryText: '未检索到匹配来源片段'
      };
    }
    var hitNames = [];
    hits.forEach(function(h) { if (hitNames.indexOf(h.docName) === -1) hitNames.push(h.docName); });
    return {
      ok: true,
      fullName: toolName,
      pluginName: '项目来源',
      toolLabel: '检索项目来源',
      result: {
        found: true,
        query: query,
        sources: hits.map(function(h) {
          return {
            fileName: h.docName,
            chunkPosition: h.totalChunks > 1 ? ((h.chunkIndex + 1) + '/' + h.totalChunks) : '全文',
            content: h.snippet
          };
        })
      },
      summaryText: '已检索 ' + hits.length + ' 条来源片段（' + hitNames.slice(0, 3).join('、') + '）'
    };
  }

  function pushUniqueCitation(list, item) {
    if (!Array.isArray(list) || !item || (!item.fileId && !item.fileName)) return;
    var key = [item.scope || 'global', item.fileId || '', item.fileName || '', item.pageNumber || '', item.chunkIndex || 0].join('|');
    var exists = list.some(function(x) {
      return [x.scope || 'global', x.fileId || '', x.fileName || '', x.pageNumber || '', x.chunkIndex || 0].join('|') === key;
    });
    if (!exists) list.push(item);
  }

  function buildGlobalLibraryTools() {
    return [
      {
        type: 'function',
        function: {
          name: 'search_global_library',
          description: '在用户全局资料库中检索相关文档片段（支持按关键词、文件类型或文件名过滤）。仅返回已授权且已成功解析的文件片段。',
          parameters: {
            type: 'object',
            properties: {
              query: { type: 'string', description: '检索关键词或自然语言问题' },
              limit: { type: 'number', description: '最多返回片段数（1-6，默认 4）' },
              fileType: { type: 'string', description: '可选：按文件类型过滤，如 pdf、docx、txt、md' },
              fileName: { type: 'string', description: '可选：按文件名关键词过滤' }
            },
            required: ['query']
          }
        }
      },
      {
        type: 'function',
        function: {
          name: 'list_global_library_files',
          description: '列出用户全局资料库中的文件清单与元数据（文件 ID、名称、分类、解析状态、分段数及来源类型）。',
          parameters: {
            type: 'object',
            properties: {
              fileType: { type: 'string', description: '可选：按文件类型过滤，如 pdf、docx、txt、md' },
              limit: { type: 'number', description: '最多列出文件数（1-30，默认 20）' }
            }
          }
        }
      },
      {
        type: 'function',
        function: {
          name: 'read_global_library_file',
          description: '分段读取全局资料库中指定文件的内容（支持长文档翻页 batch 读取或按 query 定位片段）。不支持正文的格式会如实返回未解析状态。',
          parameters: {
            type: 'object',
            properties: {
              fileId: { type: 'string', description: '优先传入文件 ID（来自 list_global_library_files 或 search_global_library）' },
              fileName: { type: 'string', description: '文件名称（未传 fileId 时使用）' },
              startChunk: { type: 'number', description: '起始片段编号（从 1 开始，默认 1）' },
              count: { type: 'number', description: '连续读取片段数（1-4，默认 2）' },
              query: { type: 'string', description: '可选：在文件内按关键词定位最相关片段' }
            }
          }
        }
      }
    ];
  }

  async function executeBuiltInGlobalLibraryTool(toolName, rawArgs, trustedUserId, trustedChatId, trustedProjectId, callState, collectedCitations) {
    var uid = String(trustedUserId || 'local_user').trim() || 'local_user';
    if (!S() || typeof S().resolveGlobalLibraryAccess !== 'function') {
      return { ok: false, fullName: toolName, pluginName: '全局资料库', toolLabel: toolName, error: '全局资料库存储模块未就绪' };
    }

    var liveChat = (trustedChatId && typeof S().getChat === 'function') ? await S().getChat(trustedChatId) : null;
    var liveProj = (trustedProjectId && typeof S().getProject === 'function') ? await S().getProject(trustedProjectId) : null;
    var isGlobalAllowed = !!S().resolveGlobalLibraryAccess({
      chat: liveChat,
      project: liveProj,
      chatId: trustedChatId,
      projectId: trustedProjectId
    });
    if (!isGlobalAllowed) {
      return {
        ok: false,
        fullName: toolName,
        pluginName: '全局资料库',
        toolLabel: toolName,
        error: trustedProjectId ? '当前项目或对话未授权访问全局资料库（需在项目设置中开启）' : '当前对话已关闭全局资料库访问'
      };
    }

    if (callState) {
      callState.count = (callState.count || 0) + 1;
      if (callState.count > 6) {
        return { ok: false, fullName: toolName, pluginName: '全局资料库', toolLabel: toolName, error: '单轮全局资料库检索已达次数上限（6 次），请基于已获取片段作答' };
      }
    }

    var args = rawArgs && typeof rawArgs === 'object' ? rawArgs : {};

    if (toolName === 'list_global_library_files') {
      var listLimit = Math.max(1, Math.min(30, Number(args.limit) || 20));
      var manifest = typeof S().listGlobalDocumentManifest === 'function'
        ? await S().listGlobalDocumentManifest(uid, { fileType: args.fileType || '' })
        : [];
      var sliced = manifest.slice(0, listLimit);
      return {
        ok: true,
        fullName: toolName,
        pluginName: '全局资料库',
        toolLabel: '查看全局资料库清单',
        result: {
          found: sliced.length > 0,
          totalFiles: manifest.length,
          files: sliced
        },
        summaryText: manifest.length ? ('已列出 ' + sliced.length + '/' + manifest.length + ' 份全局资料') : '全局资料库暂无文件'
      };
    }

    if (toolName === 'read_global_library_file') {
      var idOrName = String(args.fileId || args.fileName || '').trim();
      if (!idOrName) {
        return { ok: false, fullName: toolName, pluginName: '全局资料库', toolLabel: '阅读资料库文件', error: '请提供 fileId 或 fileName' };
      }
      var segRes = typeof S().readGlobalDocumentSegment === 'function'
        ? await S().readGlobalDocumentSegment(uid, idOrName, {
          offset: args.startChunk,
          limit: args.count,
          query: args.query
        })
        : null;
      if (!segRes) {
        return {
          ok: true,
          fullName: toolName,
          pluginName: '全局资料库',
          toolLabel: '阅读资料库文件',
          result: { found: false, message: '未在当前用户全局资料库中找到指定文件，请勿编造内容' },
          summaryText: '未找到指定全局资料文件'
        };
      }
      var segFileName = segRes.docName || segRes.fileName || idOrName;
      if (segRes.unsupported) {
        return {
          ok: true,
          fullName: toolName,
          pluginName: '全局资料库',
          toolLabel: '阅读资料库文件',
          result: {
            found: true,
            unsupported: true,
            fileId: segRes.fileId,
            fileName: segFileName,
            docType: segRes.docType,
            parseStatus: segRes.parseStatus,
            message: segRes.message
          },
          summaryText: '《' + segFileName + '》暂不支持正文读取（' + segRes.parseStatus + '）'
        };
      }
      if (Array.isArray(segRes.segments)) {
        segRes.segments.forEach(function(seg) {
          pushUniqueCitation(collectedCitations, {
            scope: 'global',
            fileId: segRes.fileId,
            fileName: segFileName,
            pageNumber: seg.pageNumber || null,
            chunkIndex: Number.isFinite(Number(seg.chunkIndex)) ? Math.max(0, Number(seg.chunkIndex)) : 0,
            totalChunks: segRes.totalChunks || 1
          });
        });
      }
      return {
        ok: true,
        fullName: toolName,
        pluginName: '全局资料库',
        toolLabel: '阅读资料库文件',
        result: {
          found: true,
          fileId: segRes.fileId,
          fileName: segFileName,
          docType: segRes.docType,
          totalChunks: segRes.totalChunks,
          hasMore: segRes.hasMore,
          nextStartChunk: segRes.nextOffset,
          segments: segRes.segments
        },
        summaryText: '已读取《' + segFileName + '》' + (segRes.segments ? segRes.segments.length : 0) + ' 个片段'
      };
    }

    // search_global_library
    var query = String(args.query || '').trim();
    var limit = Math.max(1, Math.min(6, Number(args.limit) || 4));
    var hits = typeof S().searchGlobalDocuments === 'function'
      ? await S().searchGlobalDocuments(uid, query, {
        maxChunks: limit,
        maxTotalChars: 2000,
        fileType: args.fileType || '',
        fileName: args.fileName || ''
      })
      : [];
    if (!hits.length) {
      return {
        ok: true,
        fullName: toolName,
        pluginName: '全局资料库',
        toolLabel: '检索全局资料库',
        result: { found: false, query: query, sources: [], message: '未在全局资料库检索到匹配内容，请如实告知用户，不得编造文件内容' },
        summaryText: '未检索到匹配全局资料'
      };
    }
    var hitNames = [];
    hits.forEach(function(h) {
      if (hitNames.indexOf(h.docName) === -1) hitNames.push(h.docName);
      pushUniqueCitation(collectedCitations, {
        scope: 'global',
        fileId: h.docId,
        fileName: h.docName,
        pageNumber: h.pageNumber || null,
        chunkIndex: h.chunkIndex || 0,
        totalChunks: h.totalChunks || 1
      });
    });
    return {
      ok: true,
      fullName: toolName,
      pluginName: '全局资料库',
      toolLabel: '检索全局资料库',
      result: {
        found: true,
        query: query,
        sources: hits.map(function(h) {
          return {
            fileId: h.docId,
            fileName: h.docName,
            category: h.category,
            pageNumber: h.pageNumber || null,
            chunkPosition: h.totalChunks > 1 ? ((h.chunkIndex + 1) + '/' + h.totalChunks) : '全文',
            content: h.snippet
          };
        })
      },
      summaryText: '已检索 ' + hits.length + ' 条全局资料片段（' + hitNames.slice(0, 3).join('、') + '）'
    };
  }

  async function executeStreamingTurn(page, historyBeforeTurn, userText, assistantMsg, effectiveApi, turnOpts) {
    var turnChatId = _state.activeChat ? _state.activeChat.id : '';
    var turnProjectId = (_state.activeChat && _state.activeChat.projectId) ? String(_state.activeChat.projectId).trim() : '';
    var preset = resolveEffectivePresetForState();
    var personalization = _state.personalization || (S() ? await S().getPersonalization() : null);

    var memContext = {
      memories: [],
      crossChatContexts: [],
      shortTermSummary: '',
      summaryUpToCount: 0,
      useShortTermHistory: true,
      maxRecentMessages: 14
    };
    if (M() && typeof M().retrieveWorkspaceContext === 'function') {
      try {
        memContext = await M().retrieveWorkspaceContext({
          query: userText,
          historyMessages: historyBeforeTurn,
          activeChat: _state.activeChat,
          chatId: _state.activeChat ? _state.activeChat.id : '',
          projectId: (_state.activeChat && _state.activeChat.projectId) || '',
          apiConfig: effectiveApi,
          userId: 'local_user'
        });
      } catch (memErr) {
        console.warn('[AiWorkspace] workspace context retrieval skipped:', memErr);
      }
    } else if (M() && typeof M().retrieveRelevantMemories === 'function') {
      try {
        memContext.memories = await M().retrieveRelevantMemories({
          query: userText,
          historyMessages: historyBeforeTurn,
          chatId: _state.activeChat ? _state.activeChat.id : '',
          projectId: (_state.activeChat && _state.activeChat.projectId) || '',
          userId: 'local_user'
        });
      } catch (memErrFallback) {
        console.warn('[AiWorkspace] memory retrieval skipped:', memErrFallback);
      }
    }

    var matchedWorldBookEntries = [];
    if (AI() && typeof AI().matchWorldBooksForReply === 'function') {
      try {
        var presetForWorldBook = resolveLatestPresetForWorldBooks();
        var wbMatchRes = await AI().matchWorldBooksForReply({
          preset: presetForWorldBook,
          messages: memContext.useShortTermHistory ? historyBeforeTurn : [],
          userInput: userText
        });
        if (wbMatchRes && Array.isArray(wbMatchRes.matchedEntries)) {
          matchedWorldBookEntries = wbMatchRes.matchedEntries;
        }
      } catch (wbErr) {
        console.warn('[AiWorkspace] worldbook match skipped:', wbErr);
      }
    }

    var activeProjectInstructions = '';
    var activeProjectDocsSnippet = '';
    var activeProjectObj = null;
    var activeProjectId = (_state.activeChat && _state.activeChat.projectId) ? String(_state.activeChat.projectId).trim() : '';
    if (activeProjectId && S()) {
      if (typeof S().getProject === 'function') {
        try {
          var activeProj = await S().getProject(activeProjectId);
          activeProjectObj = activeProj || null;
          if (activeProj && activeProj.instructions) {
            activeProjectInstructions = String(activeProj.instructions).trim();
          }
        } catch (projErr) {
          console.warn('[AiWorkspace] load project instructions skipped:', projErr);
        }
      }
      if (typeof S().searchProjectDocuments === 'function' && userText) {
        try {
          var docSearchQuery = userText;
          if (docSearchQuery.length <= 18 && Array.isArray(historyBeforeTurn) && historyBeforeTurn.length > 0) {
            for (var dh = historyBeforeTurn.length - 1; dh >= 0; dh--) {
              if (historyBeforeTurn[dh] && historyBeforeTurn[dh].role === 'user' && historyBeforeTurn[dh].content) {
                docSearchQuery += ' ' + String(historyBeforeTurn[dh].content).slice(0, 80);
                break;
              }
            }
          }
          var docParts = [];
          var isSourceMetaQuery = /(?:资料|文件|来源|上传|总结|概括|比较|对比|区别|有哪些|文档)/.test(userText);
          if (isSourceMetaQuery && typeof S().listProjectDocumentManifest === 'function') {
            var manifest = await S().listProjectDocumentManifest(activeProjectId);
            if (Array.isArray(manifest) && manifest.length > 0) {
              var manifestLine = manifest.slice(0, 10).map(function(d) {
                return '《' + d.name + '》(' + (d.type || 'txt').toUpperCase() + ', ' + d.totalChunks + '段)';
              }).join('、');
              docParts.push('[当前项目已上传来源清单：' + manifestLine + ']');
            }
          }
          var docHits = await S().searchProjectDocuments(activeProjectId, docSearchQuery, {
            maxChunks: 4,
            maxTotalChars: 1700
          });
          if (Array.isArray(docHits) && docHits.length > 0) {
            docHits.forEach(function(hit) {
              var posTag = (hit.totalChunks > 1)
                ? ('片段 ' + (hit.chunkIndex + 1) + '/' + hit.totalChunks)
                : '全文';
              docParts.push('[来源：' + hit.docName + ' | ' + posTag + ']\n' + hit.snippet);
            });
          }
          if (docParts.length > 0) {
            activeProjectDocsSnippet = docParts.join('\n\n');
          }
        } catch (docErr) {
          console.warn('[AiWorkspace] search project documents skipped:', sanitizeErrorText(docErr && docErr.message || docErr));
        }
      }
    }

    var turnCitations = [];
    var activeGlobalDocsSnippet = '';
    var globalLibAllowed = false;
    if (S() && typeof S().resolveGlobalLibraryAccess === 'function') {
      try {
        globalLibAllowed = !!S().resolveGlobalLibraryAccess({
          chat: _state.activeChat,
          project: activeProjectObj,
          chatId: turnChatId,
          projectId: activeProjectId
        });
      } catch (accErr) {
        console.warn('[AiWorkspace] global library access check skipped:', accErr);
      }
    }

    if (globalLibAllowed && S() && userText) {
      try {
        var gSearchQuery = userText;
        if (gSearchQuery.length <= 18 && Array.isArray(historyBeforeTurn) && historyBeforeTurn.length > 0) {
          for (var gh = historyBeforeTurn.length - 1; gh >= 0; gh--) {
            if (historyBeforeTurn[gh] && historyBeforeTurn[gh].role === 'user' && historyBeforeTurn[gh].content) {
              gSearchQuery += ' ' + String(historyBeforeTurn[gh].content).slice(0, 80);
              break;
            }
          }
        }
        var gParts = [];
        var isGlobalMetaQuery = /(?:资料库|文件|文档|来源|上传|总结|概括|比较|对比|区别|有哪些|读一下|查一下|找一下|合同|报告|笔记|PDF|Word)/i.test(userText);
        if (isGlobalMetaQuery && typeof S().listGlobalDocumentManifest === 'function') {
          var gManifest = await S().listGlobalDocumentManifest('local_user');
          if (Array.isArray(gManifest) && gManifest.length > 0) {
            var gManifestLine = gManifest.slice(0, 12).map(function(d) {
              return '《' + d.name + '》(' + (d.category || d.type || 'txt') + ', ' + (d.parseStatus === 'parsed' ? (d.totalChunks + '段') : d.parseStatus) + ')';
            }).join('、');
            gParts.push('[当前全局资料库文件清单：' + gManifestLine + ']');
          }
        }
        if (typeof S().searchGlobalDocuments === 'function') {
          var gHits = await S().searchGlobalDocuments('local_user', gSearchQuery, {
            maxChunks: 4,
            maxTotalChars: 1700
          });
          if (Array.isArray(gHits) && gHits.length > 0) {
            gHits.forEach(function(hit) {
              var posTag = hit.pageNumber
                ? ('第' + hit.pageNumber + '页')
                : (hit.totalChunks > 1 ? ('片段 ' + (hit.chunkIndex + 1) + '/' + hit.totalChunks) : '全文');
              gParts.push('[全局资料：' + hit.docName + ' | ' + posTag + ']\n' + hit.snippet);
              pushUniqueCitation(turnCitations, {
                scope: 'global',
                fileId: hit.docId,
                fileName: hit.docName,
                pageNumber: hit.pageNumber || null,
                chunkIndex: hit.chunkIndex || 0,
                totalChunks: hit.totalChunks || 1
              });
            });
          }
        }
        if (gParts.length > 0) {
          activeGlobalDocsSnippet = gParts.join('\n\n');
        }
      } catch (gDocErr) {
        console.warn('[AiWorkspace] search global documents skipped:', sanitizeErrorText(gDocErr && gDocErr.message || gDocErr));
      }
    }

    if (activeGlobalDocsSnippet || activeProjectDocsSnippet) {
      assistantMsg.retrievalStatus = activeGlobalDocsSnippet && activeProjectDocsSnippet
        ? '已检索项目来源与全局资料库'
        : (activeGlobalDocsSnippet ? '已检索全局资料库' : '已检索当前项目来源');
    }

    var composed = AI().composeMessages({
      historyMessages: memContext.useShortTermHistory ? historyBeforeTurn : [],
      shortTermSummary: memContext.shortTermSummary || '',
      summaryUpToCount: memContext.summaryUpToCount || 0,
      maxRecentMessages: memContext.maxRecentMessages != null ? memContext.maxRecentMessages : 6,
      userContent: userText,
      personalization: personalization,
      preset: preset,
      projectInstructions: activeProjectInstructions,
      projectDocsSnippet: activeProjectDocsSnippet,
      globalDocsSnippet: activeGlobalDocsSnippet,
      worldBookEntries: matchedWorldBookEntries,
      memories: memContext.memories || [],
      crossChatContexts: memContext.crossChatContexts || [],
      deepThink: _state.deepThinkEnabled,
      memoryTurnNotice: (turnOpts && turnOpts.memoryTurnNotice) || '',
      strategy: (memContext.settings && memContext.settings.strategy) || 'natural'
    });

    var currentChatIdAfterPrep = _state.activeChat ? _state.activeChat.id : '';
    var currentProjectIdAfterPrep = (_state.activeChat && _state.activeChat.projectId) ? String(_state.activeChat.projectId).trim() : '';
    if (currentChatIdAfterPrep !== turnChatId || currentProjectIdAfterPrep !== turnProjectId) {
      assistantMsg.streaming = false;
      assistantMsg.aborted = true;
      return { completedNormally: false, aborted: true };
    }

    var controller = new AbortController();
    _state.isStreaming = true;
    _state.abortController = controller;
    syncComposerButtons(page);

    var completedNormally = false;
    var activeChatId = _state.activeChat ? _state.activeChat.id : '';
    var pluginApi = global.AiWorkspacePlugins || null;
    var enabledToolsRes = { tools: [], nameMap: {} };
    if (pluginApi && typeof pluginApi.getEnabledOpenAiTools === 'function') {
      try {
        enabledToolsRes = await pluginApi.getEnabledOpenAiTools({ chatId: activeChatId });
      } catch (plgLoadErr) {
        console.warn('[AiWorkspace] load enabled tools skipped:', plgLoadErr);
      }
    }

    var sourceToolCallState = { count: 0 };
    var builtInSourceTools = turnProjectId ? buildProjectSourceTools() : [];
    var builtInSourceToolNames = {
      search_project_sources: true,
      list_project_sources: true,
      read_project_source_segment: true
    };
    var globalToolCallState = { count: 0 };
    var builtInGlobalTools = globalLibAllowed ? buildGlobalLibraryTools() : [];
    var builtInGlobalToolNames = {
      search_global_library: true,
      list_global_library_files: true,
      read_global_library_file: true
    };
    var mergedTools = (enabledToolsRes.tools || []).concat(builtInSourceTools, builtInGlobalTools);

    try {
      var res;
      if (mergedTools.length > 0 && typeof AI().runChatCompletionWithTools === 'function') {
        res = await AI().runChatCompletionWithTools({
          apiConfig: effectiveApi,
          model: effectiveApi.model,
          temperature: effectiveApi.temperature,
          messages: composed,
          tools: mergedTools,
          allowToolFallback: true,
          signal: controller.signal,
          onDelta: function(_, fullText) {
            assistantMsg.content = fullText;
            if ((_state.activeChat ? _state.activeChat.id : '') === turnChatId) {
              updateStreamingBubbleDom(page, assistantMsg);
            }
          },
          onToolCallUpdate: function(records) {
            assistantMsg.toolCalls = records;
            if ((_state.activeChat ? _state.activeChat.id : '') === turnChatId) {
              updateStreamingBubbleDom(page, assistantMsg);
            }
          },
          executeTool: async function(tc, parsedArgs) {
            var rawName = (tc && tc.function && tc.function.name) || '';
            if (builtInSourceToolNames[rawName]) {
              return executeBuiltInProjectSourceTool(rawName, parsedArgs, turnChatId, turnProjectId, sourceToolCallState);
            }
            if (builtInGlobalToolNames[rawName]) {
              return executeBuiltInGlobalLibraryTool(rawName, parsedArgs, 'local_user', turnChatId, turnProjectId, globalToolCallState, turnCitations);
            }
            if (!pluginApi) {
              return { ok: false, fullName: rawName, pluginName: '插件系统', toolLabel: rawName, error: '插件系统不可用' };
            }
            var resolvedFullName = pluginApi.resolveToolFullName
              ? pluginApi.resolveToolFullName(rawName, enabledToolsRes.nameMap)
              : (enabledToolsRes.nameMap[rawName] || rawName);
            if (!resolvedFullName || (!enabledToolsRes.nameMap[rawName] && Object.values(enabledToolsRes.nameMap).indexOf(resolvedFullName) === -1)) {
              return {
                ok: false,
                fullName: resolvedFullName || rawName,
                pluginName: '插件系统',
                toolLabel: rawName,
                error: '该插件未启用或不可调用'
              };
            }
            var invokeRes = await pluginApi.invokeTool(resolvedFullName, parsedArgs, {
              chatId: activeChatId,
              source: 'ai_auto',
              requestConfirmation: function(req) {
                return new Promise(function(resolve) {
                  var settled = false;
                  function finish(val) {
                    if (settled) return;
                    settled = true;
                    closeInlineModal(page);
                    resolve(!!val);
                  }
                  var srvName = (req && req.server && req.server.name) || (req && req.plugin && req.plugin.name) || '外部 MCP 服务';
                  var srvOrigin = (req && req.server && req.server.origin) ? (' (' + req.server.origin + ')') : '';
                  var toolTitle = (req && req.title) || (req && req.toolName) || resolvedFullName;
                  var argsPretty = '{}';
                  try { argsPretty = JSON.stringify((req && req.params) || {}, null, 2); } catch (_) {}
                  var bodyHtml =
                    '<div class="aiw-mcp-confirm-box">' +
                      '<div class="aiw-mcp-confirm-warn"><i class="fa-solid fa-shield-halved"></i> 该外部工具可能涉及数据修改或外部操作，请确认后执行：</div>' +
                      '<div class="aiw-mcp-confirm-meta"><strong>服务：</strong>' + escapeHtml(srvName + srvOrigin) + '</div>' +
                      '<div class="aiw-mcp-confirm-meta"><strong>工具：</strong><code>' + escapeHtml(toolTitle) + '</code></div>' +
                      '<div class="aiw-mcp-confirm-meta"><strong>参数：</strong></div>' +
                      '<pre class="aiw-mcp-confirm-pre">' + escapeHtml(argsPretty) + '</pre>' +
                    '</div>';
                  var footerHtml =
                    '<button type="button" class="aiw-st-btn-secondary" id="aiw-mcp-confirm-deny">拒绝执行</button>' +
                    '<button type="button" class="aiw-st-btn-primary" id="aiw-mcp-confirm-allow">允许执行</button>';
                  var modal = showInlineModal(page, '外部工具执行确认', bodyHtml, footerHtml);
                  if (!modal) {
                    resolve(false);
                    return;
                  }
                  var allowBtn = modal.querySelector('#aiw-mcp-confirm-allow');
                  var denyBtn = modal.querySelector('#aiw-mcp-confirm-deny');
                  if (allowBtn) allowBtn.addEventListener('click', function() { finish(true); });
                  if (denyBtn) denyBtn.addEventListener('click', function() { finish(false); });
                  var closeBtn = modal.querySelector('.aiw-ws-modal-close');
                  if (closeBtn) closeBtn.addEventListener('click', function() { finish(false); });
                });
              }
            });
            var resData = invokeRes ? (invokeRes.data !== undefined ? invokeRes.data : invokeRes.result) : null;
            var plgMeta = (invokeRes && invokeRes.plugin) || (invokeRes && invokeRes.pluginId && pluginApi.getPlugin ? pluginApi.getPlugin(invokeRes.pluginId) : null);
            var toolMeta = (plgMeta && Array.isArray(plgMeta.tools))
              ? plgMeta.tools.find(function(t) { return t.fullName === resolvedFullName; })
              : null;
            return {
              ok: !!(invokeRes && invokeRes.ok),
              fullName: resolvedFullName,
              pluginName: (plgMeta && plgMeta.name) || '',
              toolLabel: (toolMeta && (toolMeta.title || toolMeta.name)) || resolvedFullName,
              result: resData,
              error: invokeRes ? invokeRes.error : '工具执行失败',
              summaryText: formatToolCallSummary(
                resolvedFullName,
                resData,
                (invokeRes && !invokeRes.ok) ? invokeRes.error : ''
              )
            };
          }
        });
        if (res && Array.isArray(res.toolCalls) && res.toolCalls.length > 0) {
          assistantMsg.toolCalls = res.toolCalls;
        }
      } else {
        res = await AI().streamChatCompletion({
          apiConfig: effectiveApi,
          model: effectiveApi.model,
          temperature: effectiveApi.temperature,
          messages: composed,
          signal: controller.signal,
          onDelta: function(_, fullText) {
            assistantMsg.content = fullText;
            updateStreamingBubbleDom(page, assistantMsg);
          }
        });
      }

      assistantMsg.streaming = false;
      assistantMsg.content = res.content || assistantMsg.content || '';
      assistantMsg.model = res.model || effectiveApi.model;
      if (turnCitations.length > 0) {
        assistantMsg.sourceCitations = turnCitations.slice(0, 12);
      }
      if (!assistantMsg.content.trim()) {
        assistantMsg.error = '模型未返回任何文本内容，请检查模型名称或稍后重试。';
      } else {
        completedNormally = true;
      }
    } catch (err) {
      assistantMsg.streaming = false;
      if (err && err.name === 'AbortError') {
        assistantMsg.aborted = true;
        if (err.partialContent && !assistantMsg.content) {
          assistantMsg.content = err.partialContent;
        }
      } else {
        assistantMsg.error = (err && err.message) ? sanitizeErrorText(err.message) : '请求失败，请检查网络连接与 API 配置';
      }
    } finally {
      if (Array.isArray(assistantMsg.toolCalls)) {
        assistantMsg.toolCalls.forEach(function(tc) {
          if (tc && tc.status === 'running') {
            tc.status = 'error';
            tc.error = assistantMsg.aborted ? '已中断' : '未完成';
            tc.summaryText = tc.error;
          }
        });
      }
      _state.isStreaming = false;
      _state.abortController = null;
      syncComposerButtons(page);
      updateMainStage(page);
      await persistCurrentChatMessages();
    }

    if (completedNormally && M()) {
      var turnChatId = _state.activeChat ? _state.activeChat.id : '';
      var turnChatTitle = _state.activeChat ? _state.activeChat.title : '';
      var turnProjectId = (_state.activeChat && _state.activeChat.projectId) || '';
      var skipAutoMem = !!(turnOpts && turnOpts.skipAutoMemory);

      if (typeof M().enqueueTurnMemoryTasks === 'function' && typeof M().processMemoryTaskQueue === 'function') {
        try {
          await M().enqueueTurnMemoryTasks({
            userMsgId: (turnOpts && turnOpts.userMsgId) || '',
            userText: userText,
            assistantText: assistantMsg.content,
            historyMessages: historyBeforeTurn,
            chatId: turnChatId,
            chatTitle: turnChatTitle,
            projectId: turnProjectId,
            userId: 'local_user',
            skipAutoMemory: skipAutoMem
          });
          triggerBackgroundMemoryQueue(effectiveApi);
        } catch (queueErr) {
          console.warn('[AiWorkspace] enqueue memory tasks failed:', queueErr);
        }
      } else if (!skipAutoMem && typeof M().extractAndSaveFromTurn === 'function') {
        M().extractAndSaveFromTurn({
          userText: userText,
          assistantText: assistantMsg.content,
          chatId: turnChatId,
          chatTitle: turnChatTitle,
          projectId: turnProjectId,
          apiConfig: effectiveApi,
          userId: 'local_user'
        }).then(function(memRes) {
          if (!memRes) return;
          var addedCount = memRes.added ? memRes.added.length : 0;
          var updatedCount = memRes.updated ? memRes.updated.length : 0;
          if (addedCount > 0 || updatedCount > 0) {
            syncSidebarMemoryBadge(document.getElementById(PAGE_ID));
            notifyToast('已自动记住 ' + (addedCount + updatedCount) + ' 条长期记忆');
          }
        }).catch(function() {});
      }
    }
  }

  async function handleSendMessage(page) {
    if (_state.isStreaming) {
      notifyToast('正在生成回答中，可点击停止按钮中断');
      return;
    }
    var input = page.querySelector('#aiw-input');
    if (!input) return;
    var text = input.value.trim();
    if (!text) return;

    var effective = await refreshEffectiveApi();
    syncContextStrip(page);

    if (!effective || !effective.configured) {
      var warnModal = showInlineModal(
        page,
        '尚未配置可用的 AI API',
        '<p class="aiw-st-modal-msg">当前知屿专属 API 与弯弯机主 API 均未完整配置，无法发起对话。你可以前往「知屿专属 API」进行配置。</p>',
        '<button type="button" class="aiw-st-btn-secondary" id="aiw-noapi-cancel">取消</button>' +
        '<button type="button" class="aiw-st-btn-primary" id="aiw-noapi-go">前往配置</button>'
      );
      if (warnModal) {
        warnModal.querySelector('#aiw-noapi-cancel').addEventListener('click', function() { closeInlineModal(page); });
        warnModal.querySelector('#aiw-noapi-go').addEventListener('click', function() {
          closeInlineModal(page);
          openSettingsView(page, 'custom-api');
        });
      }
      return;
    }

    var preset = resolveEffectivePresetForState();
    if (!_state.activeChat) {
      var pendingProjectId = _state.activeProjectHomeId ? String(_state.activeProjectHomeId).trim() : '';
      var autoTitle = S() ? S().generateChatTitle(text) : text.slice(0, 22);
      _state.activeChat = await S().createChat({
        title: autoTitle,
        projectId: pendingProjectId,
        model: effective.model,
        presetId: preset ? preset.id : '',
        presetSnapshot: preset ? S().buildPresetSnapshot(preset) : null,
        messages: []
      });
      _state.activeChatId = _state.activeChat.id;
      if (pendingProjectId) {
        _state.activeProjectHomeId = null;
        _state.expandedProjects[pendingProjectId] = true;
        saveSidebarProjUiState();
        syncComposerPlaceholder(page);
      }
    } else if (_state.messages.length === 0 && (!_state.activeChat.title || _state.activeChat.title === '新对话')) {
      _state.activeChat.title = S().generateChatTitle(text);
    }

    var historyBeforeTurn = _state.messages.slice();
    var activeQuote = _state.quotedMessage
      ? { id: _state.quotedMessage.id, role: _state.quotedMessage.role, content: _state.quotedMessage.content }
      : null;
    var promptForAI = buildQuotedPromptText(text, activeQuote);
    var pendingAtts = Array.isArray(_state.pendingAttachments) ? _state.pendingAttachments.slice() : [];
    var userMsg = {
      id: S() ? S().generateMessageId() : ('msg_' + Date.now() + '_u'),
      role: 'user',
      content: text,
      createdAt: Date.now(),
      deepThink: _state.deepThinkEnabled
    };
    if (activeQuote) userMsg.quote = activeQuote;
    if (pendingAtts.length > 0) {
      userMsg.attachments = pendingAtts.map(function(a) {
        return {
          fileId: a.fileId || '',
          globalDocId: a.globalDocId || '',
          name: a.name,
          category: a.category || '',
          mimeType: a.mimeType || '',
          size: a.size || 0,
          parseStatus: a.parseStatus || ''
        };
      });
      _state.pendingAttachments = [];
      syncAttachBarUI(page);
    }

    var assistantMsg = {
      id: S() ? S().generateMessageId() : ('msg_' + Date.now() + '_a'),
      role: 'assistant',
      content: '',
      createdAt: Date.now(),
      model: effective.model,
      streaming: true
    };

    _state.messages.push(userMsg);
    input.value = '';
    _state.quotedMessage = null;
    syncQuoteBarUI(page);
    await persistCurrentChatMessages();

    // 方式 A：智能语义记忆意图即时识别与落库（save / update / delete / clarify）
    var explicitRes = { isExplicit: false, intent: 'none', saved: false };
    var memoryTurnNotice = '';
    if (M() && typeof M().handleExplicitMemoryCommand === 'function') {
      try {
        explicitRes = await M().handleExplicitMemoryCommand({
          userText: text,
          userMsgId: userMsg.id,
          historyMessages: historyBeforeTurn,
          chatId: _state.activeChat ? _state.activeChat.id : '',
          chatTitle: _state.activeChat ? _state.activeChat.title : '',
          projectId: (_state.activeChat && _state.activeChat.projectId) || '',
          userId: 'local_user',
          apiConfig: effective
        });
        if (explicitRes && explicitRes.isExplicit) {
          if (explicitRes.needsClarification) {
            var clarText = explicitRes.clarificationMessage || '当前对话里还不够明确，请再说明具体想记住或修改的内容。';
            notifyToast(clarText);
            memoryTurnNotice = '记忆系统未自动保存：指代对象不明确，需要向用户确认。请礼貌追问用户具体想记住/修改/遗忘哪件事（参考提示：' + clarText + '），切勿凭空猜测或假装已经记住。';
          } else if (explicitRes.deletedCount > 0) {
            syncSidebarMemoryBadge(page);
            notifyToast('已遗忘并删除 ' + explicitRes.deletedCount + ' 条长期记忆');
            memoryTurnNotice = '记忆系统已真实从长期记忆库中删除并遗忘了 ' + explicitRes.deletedCount + ' 条相关记忆，可自然向用户确认已忘掉该信息。';
          } else if (explicitRes.saved) {
            syncSidebarMemoryBadge(page);
            if (explicitRes.intent === 'update' || (explicitRes.updated && explicitRes.updated.length > 0)) {
              notifyToast('已更新长期记忆');
              memoryTurnNotice = '记忆系统已真实更新用户的长期记忆。';
            } else {
              notifyToast('已记住（已写入长期记忆）');
              memoryTurnNotice = '记忆系统已真实将本条信息写入用户的长期记忆。';
            }
          } else if (explicitRes.blockedBySetting) {
            notifyToast('长期记忆已关闭，本次未保存');
            memoryTurnNotice = '注意：用户的「长期记忆」开关当前已关闭，系统并未保存任何长期记忆。请如实告知用户长期记忆已关闭、无法持久化保存，切勿假装已经记住。';
          } else if (explicitRes.blockedSecret) {
            notifyToast('检测到密码或密钥等敏感信息，已安全拦截');
            memoryTurnNotice = '注意：检测到敏感隐私信息（如密码/密钥/验证码），记忆系统已安全拦截且未保存。请提醒用户系统不会保存敏感凭证。';
          } else if (explicitRes.alreadyExists) {
            notifyToast('该内容已在长期记忆中');
          } else if (explicitRes.error) {
            notifyToast('记忆保存失败：' + explicitRes.error);
            memoryTurnNotice = '注意：本轮长期记忆写入失败（' + explicitRes.error + '），并未真正保存成功。请如实向用户说明未能写入记忆，切勿谎称已记住。';
          } else if (explicitRes.reason) {
            notifyToast(explicitRes.reason);
            if (explicitRes.intent === 'delete') {
              memoryTurnNotice = '记忆系统未在当前长期记忆库中找到可删除的匹配记录（' + explicitRes.reason + '），请如实告知用户，不要假装删除了不存在的记录。';
            }
          }
          if (global.AiWorkspaceSettings && typeof global.AiWorkspaceSettings.refreshMemoryViewsIfOpen === 'function') {
            global.AiWorkspaceSettings.refreshMemoryViewsIfOpen();
          }
        }
      } catch (expErr) {
        var expMsg = (expErr && expErr.message) || '未知错误';
        notifyToast('记忆保存失败：' + expMsg);
        memoryTurnNotice = '注意：本轮长期记忆处理发生异常（' + expMsg + '），未保存成功，请勿假装已经记住。';
      }
    }

    var capNotice = (explicitRes && explicitRes.capabilityNotice) || '';
    if (!capNotice && M() && typeof M().detectUnsupportedMonitoringOrReminderRequest === 'function') {
      var capProbe = M().detectUnsupportedMonitoringOrReminderRequest(text);
      if (capProbe && capProbe.needsCapabilityCheck) {
        capNotice = capProbe.capabilityNotice || '';
      }
    }
    if (capNotice) {
      memoryTurnNotice = memoryTurnNotice ? (memoryTurnNotice + '\n' + capNotice) : capNotice;
    }

    _state.messages.push(assistantMsg);
    syncComposerButtons(page);
    updateMainStage(page);

    await executeStreamingTurn(page, historyBeforeTurn, promptForAI, assistantMsg, effective, {
      userMsgId: userMsg.id,
      skipAutoMemory: !!(explicitRes && (explicitRes.isExplicit || explicitRes.intent === 'clarify')),
      memoryTurnNotice: memoryTurnNotice
    });
  }

  async function regenerateAtMessage(page, msgId) {
    if (_state.isStreaming) {
      notifyToast('正在生成回答，请稍候或先停止');
      return;
    }
    var targetIdx = _state.messages.findIndex(function(m) { return m.id === msgId; });
    if (targetIdx === -1) return;

    var targetMsg = _state.messages[targetIdx];
    var userIdx = -1;
    if (targetMsg.role === 'user') {
      userIdx = targetIdx;
    } else {
      for (var i = targetIdx - 1; i >= 0; i--) {
        if (_state.messages[i].role === 'user') {
          userIdx = i;
          break;
        }
      }
    }
    if (userIdx === -1) {
      notifyToast('未找到对应的用户提问，无法重新生成');
      return;
    }

    var effective = await refreshEffectiveApi();
    syncContextStrip(page);
    if (!effective || !effective.configured) {
      notifyToast('请先配置有效的 API 与模型');
      return;
    }

    var userMsgObj = _state.messages[userIdx];
    var userPrompt = buildQuotedPromptText(userMsgObj.content, userMsgObj.quote);
    var historyBeforeTurn = _state.messages.slice(0, userIdx);
    var assistantMsg = {
      id: S() ? S().generateMessageId() : ('msg_' + Date.now() + '_a'),
      role: 'assistant',
      content: '',
      createdAt: Date.now(),
      model: effective.model,
      streaming: true
    };

    _state.messages = _state.messages.slice(0, userIdx + 1);
    _state.messages.push(assistantMsg);
    updateMainStage(page);
    await persistCurrentChatMessages();

    await executeStreamingTurn(page, historyBeforeTurn, userPrompt, assistantMsg, effective, {
      userMsgId: userMsgObj.id,
      skipAutoMemory: true
    });
  }

  async function startNewChat(page, silent) {
    if (_state.isStreaming && _state.abortController) {
      try { _state.abortController.abort(); } catch (_) {}
    }
    _state.activeChatId = null;
    _state.activeChat = null;
    _state.messages = [];
    _state.quotedMessage = null;
    _state.explicitNoPreset = false;
    if (!_state.general || _state.general.autoUseDefaultPreset !== false) {
      _state.activePreset = _state.defaultPreset;
    } else {
      _state.activePreset = null;
    }
    syncQuoteBarUI(page);
    await refreshEffectiveApi();
    syncContextStrip(page);
    updateMainStage(page);
    renderSidebarProjects(page);
    renderSidebarChats(page);
    if (!silent) notifyToast('已开启新对话');
  }

  function bindEvents(page) {
    bindMessageListDelegation(page);

    page.querySelector('#aiw-sidebar-btn').addEventListener('click', function() {
      setSidebarOpen(page, true);
    });

    page.querySelector('#aiw-new-chat-btn').addEventListener('click', function() {
      startNewChat(page, false);
    });

    page.querySelector('#aiw-close-btn').addEventListener('click', function() {
      closeAiWorkspacePage();
    });

    var topbarProjBtn = page.querySelector('#aiw-topbar-project-btn');
    if (topbarProjBtn) {
      topbarProjBtn.addEventListener('click', function() {
        var pid = topbarProjBtn.getAttribute('data-back-project-id');
        if (pid) openProjectHome(page, pid);
      });
    }

    page.querySelector('#aiw-ctx-model-btn').addEventListener('click', function() {
      openModelPickerModal(page);
    });

    page.querySelector('#aiw-ctx-preset-btn').addEventListener('click', function() {
      openPresetPickerModal(page);
    });

    page.querySelector('#aiw-empty-api-cta').addEventListener('click', function() {
      openSettingsView(page, 'custom-api');
    });

    page.querySelector('#aiw-sidebar-backdrop').addEventListener('click', function() {
      setSidebarOpen(page, false);
    });

    page.querySelector('#aiw-sidebar-close').addEventListener('click', function() {
      setSidebarOpen(page, false);
    });

    var searchInput = page.querySelector('#aiw-search-input');
    searchInput.addEventListener('input', function() {
      _state.searchQuery = searchInput.value || '';
      reloadChatList(page);
    });

    // 侧边栏占位导航项（第五阶段起实现的能力诚实保留提示）
    var NAV_LABELS = {
      image: '图像',
      library: '资料库',
      projects: '项目',
      dream: '织梦',
      remote: '织梦',
      tasks: '定时任务',
      plugins: '插件扩展',
      memory: '记忆空间'
    };

    page.querySelectorAll('.aiw-nav-item[data-nav]').forEach(function(btn) {
      btn.addEventListener('click', function() {
        var key = btn.getAttribute('data-nav');
        if (key === 'dream' || key === 'remote') {
          setSidebarOpen(page, false);
          openDreamWeavePage(page);
          return;
        }
        if (key === 'memory') {
          setSidebarOpen(page, false);
          openSettingsView(page, 'memory');
          return;
        }
        if (key === 'plugins') {
          setSidebarOpen(page, false);
          openSettingsView(page, 'plugins');
          return;
        }
        if (key === 'library') {
          setSidebarOpen(page, false);
          if (global.AiWorkspaceLibrary && typeof global.AiWorkspaceLibrary.openLibraryPage === 'function') {
            global.AiWorkspaceLibrary.openLibraryPage(page);
          } else {
            notifyToast('资料库模块尚未加载');
          }
          return;
        }
        if (key === 'projects') {
          setSidebarOpen(page, false);
          if (global.AiWorkspaceProjects && typeof global.AiWorkspaceProjects.openProjectsCenter === 'function') {
            global.AiWorkspaceProjects.openProjectsCenter(page);
          } else {
            notifyToast('项目模块尚未加载');
          }
          return;
        }
        var label = NAV_LABELS[key] || '该功能';
        notifyToast('「' + label + '」将在后续阶段接入');
      });
    });

    var sbProjToggle = page.querySelector('#aiw-sb-projects-toggle');
    if (sbProjToggle) {
      sbProjToggle.addEventListener('click', function() {
        _state.projectsSectionCollapsed = !_state.projectsSectionCollapsed;
        saveSidebarProjUiState();
        renderSidebarProjects(page);
      });
    }

    var sbProjManage = page.querySelector('#aiw-sb-projects-manage');
    if (sbProjManage) {
      sbProjManage.addEventListener('click', function(e) {
        e.stopPropagation();
        setSidebarOpen(page, false);
        if (global.AiWorkspaceProjects && typeof global.AiWorkspaceProjects.openProjectsCenter === 'function') {
          global.AiWorkspaceProjects.openProjectsCenter(page, {
            onClose: function() { reloadChatList(page); }
          });
        } else {
          notifyToast('项目模块尚未加载');
        }
      });
    }

    page.querySelector('#aiw-nav-more-btn').addEventListener('click', function() {
      _state.moreNavOpen = !_state.moreNavOpen;
      var morePanel = page.querySelector('#aiw-more-panel');
      var chev = page.querySelector('#aiw-nav-more-chevron i');
      if (morePanel) morePanel.hidden = !_state.moreNavOpen;
      if (chev) {
        chev.className = _state.moreNavOpen ? 'fa-solid fa-angle-up' : 'fa-solid fa-angle-down';
      }
    });

    page.querySelector('#aiw-account-btn').addEventListener('click', function() {
      setSidebarOpen(page, false);
      openSettingsView(page, 'home');
    });

    var input = page.querySelector('#aiw-input');
    input.addEventListener('input', function() {
      syncComposerButtons(page);
    });
    input.addEventListener('keydown', function(e) {
      var enterSend = !_state.general || _state.general.enterToSend !== false;
      if (e.key === 'Enter' && !e.shiftKey && enterSend) {
        e.preventDefault();
        handleSendMessage(page);
      }
    });

    page.querySelector('#aiw-send-btn').addEventListener('click', function() {
      handleSendMessage(page);
    });

    page.querySelector('#aiw-stop-btn').addEventListener('click', function() {
      if (_state.isStreaming && _state.abortController) {
        _state.abortController.abort();
      }
    });

    page.querySelector('#aiw-mic-btn').addEventListener('click', function() {
      notifyToast('语音输入将在后续阶段接入');
    });

    page.querySelector('#aiw-voice-btn').addEventListener('click', function() {
      notifyToast('实时语音对话将在后续阶段接入');
    });

    page.querySelector('#aiw-attach-btn').addEventListener('click', function() {
      setAttachOpen(page, true);
    });

    page.querySelector('#aiw-attach-backdrop').addEventListener('click', function() {
      setAttachOpen(page, false);
    });

    page.querySelector('#aiw-chip-deep-think').addEventListener('click', function() {
      _state.deepThinkEnabled = false;
      syncDeepThinkUI(page);
    });

    var quoteClearBtn = page.querySelector('#aiw-quote-clear');
    if (quoteClearBtn) {
      quoteClearBtn.addEventListener('click', function() {
        _state.quotedMessage = null;
        syncQuoteBarUI(page);
      });
    }

    var ATTACH_LABELS = {
      camera: '拍照',
      photos: '照片',
      files: '文件',
      plugins: '插件'
    };

    var chatAttachInput = page.querySelector('#aiw-chat-attach-input');
    if (chatAttachInput) {
      chatAttachInput.addEventListener('change', function() {
        var files = chatAttachInput.files;
        if (files && files.length > 0) {
          handleChatFilesSelected(page, files);
        }
        chatAttachInput.value = '';
      });
    }

    page.querySelectorAll('[data-attach]').forEach(function(btn) {
      btn.addEventListener('click', function() {
        var type = btn.getAttribute('data-attach');
        if (type === 'deepThink') {
          _state.deepThinkEnabled = !_state.deepThinkEnabled;
          syncDeepThinkUI(page);
          setAttachOpen(page, false);
          notifyToast(_state.deepThinkEnabled ? '已开启深入思考提示' : '已关闭深入思考');
          return;
        }
        if (type === 'plugins') {
          setAttachOpen(page, false);
          openSettingsView(page, 'plugins');
          return;
        }
        if (type === 'files' || type === 'photos') {
          setAttachOpen(page, false);
          var chatFileInput = page.querySelector('#aiw-chat-attach-input');
          if (chatFileInput) {
            chatFileInput.accept = type === 'photos' ? 'image/*' : '';
            chatFileInput.click();
          }
          return;
        }
        setAttachOpen(page, false);
        notifyToast('「' + (ATTACH_LABELS[type] || '该附件功能') + '」将在后续阶段接入');
      });
    });
  }

  function closeAiWorkspacePage() {
    if (_state.isStreaming && _state.abortController) {
      try { _state.abortController.abort(); } catch (_) {}
      _state.isStreaming = false;
      _state.abortController = null;
    }
    detachAppearanceMediaListener();
    var page = document.getElementById(PAGE_ID);
    if (!page) return;
    if (typeof global.closePage === 'function') {
      global.closePage(PAGE_ID);
    } else {
      page.remove();
    }
  }

  async function showAiWorkspacePage() {
    var existing = document.getElementById(PAGE_ID);
    if (existing) existing.remove();

    _state.sidebarOpen = false;
    _state.attachOpen = false;
    _state.moreNavOpen = false;
    _state.searchQuery = '';
    _state.isStreaming = false;
    _state.abortController = null;

    await loadWorkspaceState();

    var savedProjHomePid = loadProjectHomeUiState();
    if (!_state.activeChatId && savedProjHomePid && S() && typeof S().getProject === 'function') {
      var restoredHomeProj = await S().getProject(savedProjHomePid);
      if (restoredHomeProj) {
        _state.activeProjectHomeId = restoredHomeProj.id;
      } else {
        _state.activeProjectHomeId = null;
        saveProjectHomeUiState();
      }
    }

    // 若之前正在查看某条历史对话，重新打开时从存储刷新该对话数据
    if (_state.activeChatId && S()) {
      var refreshedChat = await S().getChat(_state.activeChatId);
      if (refreshedChat) {
        _state.activeChat = refreshedChat;
        _state.messages = refreshedChat.messages.slice();
        if (refreshedChat.presetId || refreshedChat.presetSnapshot) {
          _state.explicitNoPreset = false;
          _state.activePreset = (_state.presets || []).find(function(p) { return p && p.id === refreshedChat.presetId; }) || refreshedChat.presetSnapshot || null;
        } else {
          _state.explicitNoPreset = true;
          _state.activePreset = null;
        }
      } else {
        _state.activeChatId = null;
        _state.activeChat = null;
        _state.messages = [];
        _state.explicitNoPreset = false;
      }
      await refreshEffectiveApi();
    }

    var page = document.createElement('div');
    page.id = PAGE_ID;
    page.className = 'full-page';
    applyWorkspaceAppearance(page, _state.appearance);
    page.innerHTML = buildPageHtml();

    if (typeof global.openPage === 'function') {
      global.openPage(page);
    } else {
      (document.getElementById('app') || document.body).appendChild(page);
    }

    attachAppearanceMediaListener(page);
    renderSidebarProjects(page);
    renderSidebarChats(page);
    syncDeepThinkUI(page);
    syncQuoteBarUI(page);
    syncComposerButtons(page);
    syncSidebarAccountDom(page);
    syncContextStrip(page);
    updateMainStage(page);
    bindEvents(page);
    if (global.AiWorkspaceLibrary && typeof global.AiWorkspaceLibrary.shouldRestoreOnLoad === 'function' && global.AiWorkspaceLibrary.shouldRestoreOnLoad()) {
      global.AiWorkspaceLibrary.openLibraryPage(page);
    }
    if (_state.effectiveApi && _state.effectiveApi.configured) {
      triggerBackgroundMemoryQueue(_state.effectiveApi);
    }
  }

  async function createNewChatInProject(page, projectId) {
    if (_state.isStreaming && _state.abortController) {
      try { _state.abortController.abort(); } catch (_) {}
    }
    var proj = S() ? await S().getProject(projectId) : null;
    var preset = null;
    if (proj && proj.defaultPresetId && S()) {
      var allPresets = await S().listPresets();
      preset = allPresets.find(function(p) { return p.id === proj.defaultPresetId; }) || null;
    }
    if (!preset) {
      preset = resolveEffectivePresetForState();
    }

    _state.activeProjectHomeId = null;
    saveProjectHomeUiState();
    _state.activeChatId = null;
    _state.activeChat = await S().createChat({
      title: '新对话' + (proj ? ('（' + proj.name + '）') : ''),
      projectId: projectId || '',
      presetId: preset ? preset.id : '',
      presetSnapshot: preset ? S().buildPresetSnapshot(preset) : null,
      messages: []
    });
    _state.activeChatId = _state.activeChat.id;
    _state.messages = [];
    _state.quotedMessage = null;
    _state.explicitNoPreset = false;
    _state.activePreset = preset;

    syncQuoteBarUI(page);
    await reloadChatList(page);
    await refreshEffectiveApi();
    syncContextStrip(page);
    updateMainStage(page);
    notifyToast(proj ? ('已在项目「' + proj.name + '」中创建新对话') : '已开启新对话');
  }

  async function loadChatIntoState(page, chatId) {
    if (_state.isStreaming && _state.abortController) {
      try { _state.abortController.abort(); } catch (_) {}
    }
    var chat = S() ? await S().getChat(chatId) : null;
    if (!chat) {
      notifyToast('未找到该对话记录');
      return;
    }
    _state.activeProjectHomeId = null;
    saveProjectHomeUiState();
    _state.activeChat = chat;
    _state.activeChatId = chat.id;
    _state.messages = Array.isArray(chat.messages) ? chat.messages.slice() : [];
    _state.quotedMessage = null;
    if (chat.presetId || chat.presetSnapshot) {
      _state.explicitNoPreset = false;
      _state.activePreset = (_state.presets || []).find(function(p) { return p && p.id === chat.presetId; }) || chat.presetSnapshot || null;
    } else {
      _state.explicitNoPreset = true;
      _state.activePreset = null;
    }
    await refreshEffectiveApi();
    syncQuoteBarUI(page);
    syncContextStrip(page);
    updateMainStage(page);
    renderSidebarProjects(page);
    renderSidebarChats(page);
    notifyToast('已打开对话：' + (chat.title || '新对话'));
  }

  async function syncAfterProjectChange() {
    var page = document.getElementById('ai-workspace-page');
    if (!page) return;
    if (_state.activeChatId && S()) {
      var latest = await S().getChat(_state.activeChatId);
      if (!latest) {
        if (_state.isStreaming && _state.abortController) {
          try { _state.abortController.abort(); } catch (_) {}
        }
        _state.activeChatId = null;
        _state.activeChat = null;
        _state.messages = [];
        _state.quotedMessage = null;
        _state.explicitNoPreset = false;
        _state.activePreset = (!_state.general || _state.general.autoUseDefaultPreset !== false)
          ? _state.defaultPreset
          : null;
        syncQuoteBarUI(page);
        await refreshEffectiveApi();
        syncContextStrip(page);
        updateMainStage(page);
      } else {
        _state.activeChat = latest;
        updateMainStage(page);
      }
    }
    await reloadChatList(page);
    if (_state.activeProjectHomeId) {
      await renderProjectHomeStage(page);
    }
  }

  global.showAiWorkspacePage = showAiWorkspacePage;
  global.showZhiyuPage = showAiWorkspacePage;
  global.AiWorkspace = {
    createNewChatInProject: createNewChatInProject,
    loadChatIntoState: loadChatIntoState,
    openProjectHome: openProjectHome,
    buildProjectSourceTools: buildProjectSourceTools,
    executeBuiltInProjectSourceTool: executeBuiltInProjectSourceTool,
    buildGlobalLibraryTools: buildGlobalLibraryTools,
    executeBuiltInGlobalLibraryTool: executeBuiltInGlobalLibraryTool,
    handleChatFilesSelected: handleChatFilesSelected,
    removePendingAttachment: removePendingAttachment,
    syncAfterProjectChange: syncAfterProjectChange,
    reloadChatList: reloadChatList
  };
})(typeof window !== 'undefined' ? window : globalThis);