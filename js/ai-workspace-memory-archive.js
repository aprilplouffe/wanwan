// ai-workspace-memory-archive.js — 知屿/织梦公共记忆档案框架与双业务只读适配（第 10.6.5 / 10.6.6 / 10.6.7 阶段）
// 职责：
// - 10.6.5：公共记忆档案外壳、可信只读适配器注册表、动态一/二级标签页、搜索、全部展开/收起、
//           独立测试开关（默认双关闭）、独立悬浮入口配额、安全 textContent 展示与有界缓存。
// - 10.6.6：知屿内置只读适配器（长期记忆 7 分类 + 短期摘要，保留未知分类兼容展示）。
// - 10.6.7：织梦内置只读适配器（永久记忆 / 长期记忆分卷 / 短期记忆 / 约定，严格隔离剧情分支）。
// 严格约束：禁止写入/修改/删除原始记忆；禁止将真实记忆交给不可信正则/iframe；禁止 innerHTML 注入正文。
(function(global) {
  'use strict';

  var ARCHIVE_MODULE_VERSION = '10.6.5';

  var ZHIYU_LONG_TERM_CATEGORIES = Object.freeze([
    '偏好', '习惯', '长期计划', '项目', '决定', '备忘', '身份信息'
  ]);

  var ARCHIVE_TAB_SCHEMAS = Object.freeze({
    zhiyu: Object.freeze([
      Object.freeze({
        id: 'long_term',
        label: '长期记忆',
        subCategories: ZHIYU_LONG_TERM_CATEGORIES
      }),
      Object.freeze({
        id: 'short_term',
        label: '短期摘要',
        subCategories: Object.freeze([])
      })
    ]),
    dream: Object.freeze([
      Object.freeze({ id: 'permanent', label: '永久记忆', subCategories: Object.freeze([]) }),
      Object.freeze({ id: 'long_term', label: '长期记忆', subCategories: Object.freeze([]) }),
      Object.freeze({ id: 'short_term', label: '短期记忆', subCategories: Object.freeze([]) }),
      Object.freeze({ id: 'agreements', label: '约定', subCategories: Object.freeze([]) })
    ])
  });

  var ERROR_CODES = Object.freeze({
    INVALID_SCOPE: 'INVALID_SCOPE',
    FEATURE_DISABLED: 'FEATURE_DISABLED',
    ADAPTER_NOT_FOUND: 'ADAPTER_NOT_FOUND',
    INVALID_ADAPTER: 'INVALID_ADAPTER',
    STALE_REQUEST: 'STALE_REQUEST',
    HOST_CONTAINER_MISSING: 'HOST_CONTAINER_MISSING'
  });

  // 独立受控测试开关：默认双关闭，与正式聊天正则开关完全分离
  var _archiveTestSwitches = {
    zhiyu: false,
    dream: false
  };

  var _adapters = Object.create(null);
  var _cache = Object.create(null);
  var _cacheOrder = [];
  var MAX_CACHE_ENTRIES = 24;
  var _cacheHits = 0;
  var _cacheMisses = 0;
  var _requestSeq = 0;
  var _latestTokenByContext = Object.create(null);
  var _panelsByContext = Object.create(null);
  var _disposedContexts = Object.create(null);

  function normalizeScope(scope) {
    var s = String(scope || '').trim();
    return (s === 'zhiyu' || s === 'dream') ? s : null;
  }

  function safePlain(val, maxLen) {
    if (val === null || val === undefined) return '';
    var s = String(val).replace(/[\u0000-\u001F\u007F]/g, '').trim();
    if (maxLen && s.length > maxLen) s = s.slice(0, maxLen) + '…';
    return s;
  }

  function makeCacheKey(scope, ownerKey, conversationId, revision) {
    return [
      String(scope || ''),
      String(ownerKey || 'default'),
      String(conversationId || 'default'),
      String(revision || '0')
    ].join('::');
  }

  function putCache(key, data) {
    if (_cache[key]) {
      _cache[key] = data;
      return;
    }
    _cache[key] = data;
    _cacheOrder.push(key);
    while (_cacheOrder.length > MAX_CACHE_ENTRIES) {
      var oldest = _cacheOrder.shift();
      if (oldest) delete _cache[oldest];
    }
  }

  function invalidateScopeCache(scope) {
    var prefix = String(scope || '') + '::';
    var nextOrder = [];
    for (var i = 0; i < _cacheOrder.length; i++) {
      var k = _cacheOrder[i];
      if (k.indexOf(prefix) === 0) {
        delete _cache[k];
      } else {
        nextOrder.push(k);
      }
    }
    _cacheOrder = nextOrder;
  }

  function setArchiveTestSwitch(scope, enabled) {
    var s = normalizeScope(scope);
    if (!s) return false;
    _archiveTestSwitches[s] = Boolean(enabled);
    if (!enabled) {
      disposeByScope(s);
    }
    return true;
  }

  function getArchiveTestSwitches() {
    return Object.freeze({
      zhiyu: Boolean(_archiveTestSwitches.zhiyu),
      dream: Boolean(_archiveTestSwitches.dream)
    });
  }

  function isArchiveEnabled(scope) {
    var s = normalizeScope(scope);
    return s ? Boolean(_archiveTestSwitches[s]) : false;
  }

  function registerMemoryArchiveAdapter(scope, adapter) {
    var s = normalizeScope(scope);
    if (!s) return { ok: false, errorCode: ERROR_CODES.INVALID_SCOPE };
    if (!adapter || typeof adapter.load !== 'function') {
      return { ok: false, errorCode: ERROR_CODES.INVALID_ADAPTER };
    }
    _adapters[s] = adapter;
    invalidateScopeCache(s);
    return { ok: true, scope: s };
  }

  // ===== 10.6.6 知屿内置只读适配器 =====
  var builtinZhiyuAdapter = {
    load: async function(params) {
      var stg = global.AiWorkspaceStorage;
      var projectId = String(params.projectId || '').trim();
      var conversationId = String(params.conversationId || '').trim();
      var rawMems = [];
      if (stg && typeof stg.listMemories === 'function') {
        try {
          var fetched = await stg.listMemories({ projectId: projectId });
          rawMems = Array.isArray(fetched) ? fetched : [];
        } catch (_) {
          rawMems = [];
        }
      }

      var longTermByCategory = Object.create(null);
      for (var ci = 0; ci < ZHIYU_LONG_TERM_CATEGORIES.length; ci++) {
        longTermByCategory[ZHIYU_LONG_TERM_CATEGORIES[ci]] = [];
      }
      var unknownCategoryItems = [];

      for (var i = 0; i < rawMems.length; i++) {
        var m = rawMems[i];
        if (!m || typeof m !== 'object') continue;
        // 严格遵循真实项目/全局归属
        var mProj = String(m.projectId || '').trim();
        if (projectId !== mProj) continue;

        var cat = safePlain(m.category || '');
        var content = safePlain(m.content || m.text || '');
        var title = safePlain(m.title || '') || safePlain(content, 24) || '未命名记忆';
        var item = Object.freeze({
          id: safePlain(m.id || ('zy_' + i)),
          title: title,
          content: content,
          category: cat || '未分类',
          createdAt: m.createdAt ? String(m.createdAt) : '',
          updatedAt: m.updatedAt ? String(m.updatedAt) : ''
        });
        if (longTermByCategory[cat]) {
          longTermByCategory[cat].push(item);
        } else {
          unknownCategoryItems.push(item);
        }
      }

      var shortTermItems = [];
      if (conversationId && stg && typeof stg.getChat === 'function') {
        try {
          var chat = await stg.getChat(conversationId);
          if (chat && String(chat.id || conversationId) === conversationId) {
            if (Array.isArray(chat.summarySegments) && chat.summarySegments.length > 0) {
              for (var si = 0; si < chat.summarySegments.length; si++) {
                var seg = chat.summarySegments[si];
                if (!seg) continue;
                var segText = safePlain(seg.content || seg.summary || seg.text || '');
                if (!segText) continue;
                shortTermItems.push(Object.freeze({
                  id: safePlain(seg.id || ('seg_' + si)),
                  title: safePlain(seg.title || '') || ('对话摘要 #' + (si + 1)),
                  content: segText,
                  range: safePlain(seg.range || seg.messageRange || ''),
                  updatedAt: seg.updatedAt ? String(seg.updatedAt) : ''
                }));
              }
            } else if (typeof chat.summary === 'string' && chat.summary.trim()) {
              shortTermItems.push(Object.freeze({
                id: 'summary_current',
                title: '当前对话摘要',
                content: safePlain(chat.summary),
                range: '',
                updatedAt: chat.summaryUpdatedAt ? String(chat.summaryUpdatedAt) : ''
              }));
            }
          }
        } catch (_) {}
      }

      return Object.freeze({
        scope: 'zhiyu',
        ownerKey: projectId || 'global',
        conversationId: conversationId,
        longTermByCategory: longTermByCategory,
        unknownCategoryItems: unknownCategoryItems,
        shortTermItems: shortTermItems
      });
    }
  };

  // ===== 10.6.7 织梦内置只读适配器 =====
  var builtinDreamAdapter = {
    load: async function(params) {
      var stg = global.AiWorkspaceStorage;
      var storyId = String(params.conversationId || params.storyId || '').trim();
      var branchId = String(params.branchId || '').trim();
      var story = null;
      if (storyId && stg) {
        try {
          if (typeof stg.getDreamStory === 'function') {
            story = await stg.getDreamStory(storyId);
          } else if (typeof stg.getChat === 'function') {
            story = await stg.getChat(storyId);
          }
        } catch (_) {
          story = null;
        }
      }

      // 严格校验剧情与分支归属（不自动合并父剧情与分支）
      if (story && branchId && story.branchId && String(story.branchId) !== branchId) {
        story = null;
      }

      var permanentItems = [];
      var longTermVolumes = [];
      var shortTermItems = [];
      var agreementItems = [];

      if (story && typeof story === 'object') {
        var perms = Array.isArray(story.permanentMemories) ? story.permanentMemories : [];
        for (var pi = 0; pi < perms.length; pi++) {
          var pm = perms[pi];
          if (!pm) continue;
          var pContent = typeof pm === 'string' ? safePlain(pm) : safePlain(pm.content || pm.text || '');
          if (!pContent) continue;
          permanentItems.push(Object.freeze({
            id: safePlain((pm && pm.id) || ('perm_' + pi)),
            title: safePlain((pm && pm.title) || '') || safePlain(pContent, 24),
            content: pContent,
            category: safePlain((pm && pm.category) || ''),
            createdAt: (pm && pm.createdAt) ? String(pm.createdAt) : '',
            updatedAt: (pm && pm.updatedAt) ? String(pm.updatedAt) : ''
          }));
        }

        var longs = Array.isArray(story.longTermMemories) ? story.longTermMemories : [];
        for (var li = 0; li < longs.length; li++) {
          var vol = longs[li];
          if (!vol) continue;
          var vTitle = typeof vol === 'object'
            ? (safePlain(vol.title || vol.volumeTitle || '') || ('第 ' + (li + 1) + ' 卷'))
            : ('第 ' + (li + 1) + ' 卷');
          var vContent = typeof vol === 'string'
            ? safePlain(vol)
            : safePlain(vol.content || vol.summary || '');
          var vEntries = (typeof vol === 'object' && Array.isArray(vol.entries)) ? vol.entries : [];
          longTermVolumes.push(Object.freeze({
            id: safePlain((vol && vol.id) || ('vol_' + li)),
            title: vTitle,
            content: vContent,
            range: safePlain((vol && (vol.range || vol.timeRange || vol.roundRange)) || ''),
            entries: vEntries.map(function(e, ei) {
              var ec = typeof e === 'string' ? safePlain(e) : safePlain((e && (e.content || e.text)) || '');
              return Object.freeze({
                id: safePlain((e && e.id) || ('vol_' + li + '_e_' + ei)),
                title: safePlain((e && e.title) || '') || safePlain(ec, 24),
                content: ec
              });
            })
          }));
        }

        var shorts = Array.isArray(story.shortTermMemories) ? story.shortTermMemories : [];
        for (var si = 0; si < shorts.length; si++) {
          var sm = shorts[si];
          if (!sm) continue;
          var sContent = typeof sm === 'string' ? safePlain(sm) : safePlain(sm.content || sm.text || '');
          if (!sContent) continue;
          shortTermItems.push(Object.freeze({
            id: safePlain((sm && sm.id) || ('short_' + si)),
            title: safePlain((sm && sm.title) || '') || (String(si + 1).padStart(3, '0') + ' · ' + safePlain(sContent, 18)),
            content: sContent,
            range: safePlain((sm && (sm.range || sm.roundRange)) || ''),
            updatedAt: (sm && sm.updatedAt) ? String(sm.updatedAt) : ''
          }));
        }

        var rawAgrs = Array.isArray(story.promises) ? story.promises
          : (Array.isArray(story.agreements) ? story.agreements
          : (Array.isArray(story.plotThreads) ? story.plotThreads : []));
        for (var ai = 0; ai < rawAgrs.length; ai++) {
          var ag = rawAgrs[ai];
          if (!ag) continue;
          var aContent = typeof ag === 'string' ? safePlain(ag) : safePlain(ag.content || ag.text || ag.description || '');
          if (!aContent) continue;
          agreementItems.push(Object.freeze({
            id: safePlain((ag && ag.id) || ('agr_' + ai)),
            title: safePlain((ag && ag.title) || '') || safePlain(aContent, 24),
            content: aContent,
            status: (ag && ag.status) ? safePlain(ag.status) : '',
            time: (ag && (ag.time || ag.createdAt)) ? String(ag.time || ag.createdAt) : ''
          }));
        }
      }

      return Object.freeze({
        scope: 'dream',
        ownerKey: branchId ? (storyId + ':' + branchId) : (storyId || 'none'),
        conversationId: storyId,
        branchId: branchId,
        permanentItems: permanentItems,
        longTermVolumes: longTermVolumes,
        shortTermItems: shortTermItems,
        agreementItems: agreementItems
      });
    }
  };

  registerMemoryArchiveAdapter('zhiyu', builtinZhiyuAdapter);
  registerMemoryArchiveAdapter('dream', builtinDreamAdapter);

  async function loadMemoryArchive(params) {
    var p = params && typeof params === 'object' ? params : {};
    var scope = normalizeScope(p.scope);
    if (!scope) return { ok: false, errorCode: ERROR_CODES.INVALID_SCOPE };

    var adapter = _adapters[scope];
    if (!adapter) return { ok: false, errorCode: ERROR_CODES.ADAPTER_NOT_FOUND };

    var contextId = String(p.contextId || 'default');
    var conversationId = String(p.conversationId || '');
    var ownerKey = String(p.projectId || p.branchId || 'default');
    var revision = String(p.revision || '0');
    var cacheKey = makeCacheKey(scope, ownerKey, conversationId, revision);

    if (!p.forceRefresh && _cache[cacheKey]) {
      _cacheHits += 1;
      return { ok: true, fromCache: true, data: _cache[cacheKey] };
    }

    _cacheMisses += 1;
    _requestSeq += 1;
    var reqToken = 'mareq_' + _requestSeq;
    _latestTokenByContext[contextId] = reqToken;

    var data = await adapter.load({
      scope: scope,
      contextId: contextId,
      conversationId: conversationId,
      projectId: p.projectId,
      branchId: p.branchId,
      storyId: p.storyId
    });

    if (_disposedContexts[contextId] || _latestTokenByContext[contextId] !== reqToken) {
      return { ok: false, errorCode: ERROR_CODES.STALE_REQUEST };
    }

    putCache(cacheKey, data);
    return { ok: true, fromCache: false, data: data };
  }

  async function refreshMemoryArchive(params) {
    var p = Object.assign({}, params || {}, { forceRefresh: true });
    return loadMemoryArchive(p);
  }

  function filterItemsByQuery(items, query) {
    var q = String(query || '').trim().toLowerCase();
    if (!q) return items;
    return items.filter(function(it) {
      return (
        String(it.title || '').toLowerCase().indexOf(q) !== -1 ||
        String(it.content || '').toLowerCase().indexOf(q) !== -1 ||
        String(it.category || '').toLowerCase().indexOf(q) !== -1
      );
    });
  }

  function mountMemoryArchivePanel(options) {
    var opts = options && typeof options === 'object' ? options : {};
    var scope = normalizeScope(opts.scope);
    if (!scope) return { ok: false, errorCode: ERROR_CODES.INVALID_SCOPE };
    if (!opts.bypassSwitchCheck && !isArchiveEnabled(scope)) {
      return { ok: false, errorCode: ERROR_CODES.FEATURE_DISABLED };
    }
    var host = opts.hostContainer;
    if (!host || typeof host.appendChild !== 'function') {
      return { ok: false, errorCode: ERROR_CODES.HOST_CONTAINER_MISSING };
    }
    var contextId = String(opts.contextId || (scope + '_' + Date.now()));
    delete _disposedContexts[contextId];

    var state = {
      scope: scope,
      activeTab: ARCHIVE_TAB_SCHEMAS[scope][0].id,
      activeSubTab: scope === 'zhiyu' ? ZHIYU_LONG_TERM_CATEGORIES[0] : '',
      searchQuery: '',
      expandedIds: Object.create(null),
      data: opts.initialData || null,
      loading: false,
      error: null
    };

    var root = document.createElement('section');
    root.className = 'aiw-mem-archive is-scope-' + scope;
    root.setAttribute('role', 'region');
    root.setAttribute('aria-label', '记忆档案');
    root.setAttribute('data-aiw-memory-archive-scope', scope);

    function getVisibleItems() {
      if (!state.data) return [];
      var list = [];
      if (scope === 'zhiyu') {
        if (state.activeTab === 'long_term') {
          var byCat = state.data.longTermByCategory || {};
          list = (byCat[state.activeSubTab] || []).slice();
          if (state.activeSubTab === '备忘' && Array.isArray(state.data.unknownCategoryItems) && state.data.unknownCategoryItems.length > 0) {
            list = list.concat(state.data.unknownCategoryItems);
          }
        } else {
          list = (state.data.shortTermItems || []).slice();
        }
      } else {
        if (state.activeTab === 'permanent') list = (state.data.permanentItems || []).slice();
        else if (state.activeTab === 'long_term') list = (state.data.longTermVolumes || []).slice();
        else if (state.activeTab === 'short_term') list = (state.data.shortTermItems || []).slice();
        else if (state.activeTab === 'agreements') list = (state.data.agreementItems || []).slice();
      }
      return filterItemsByQuery(list, state.searchQuery);
    }

    function render() {
      root.innerHTML = '';

      // Header
      var head = document.createElement('div');
      head.className = 'aiw-ma-head';
      var headLeft = document.createElement('div');
      headLeft.className = 'aiw-ma-head-left';
      var icon = document.createElement('span');
      icon.className = 'aiw-ma-icon';
      icon.textContent = '📖';
      var titles = document.createElement('div');
      var titleEl = document.createElement('div');
      titleEl.className = 'aiw-ma-title';
      titleEl.textContent = '记忆档案';
      var subEl = document.createElement('div');
      subEl.className = 'aiw-ma-sub';
      subEl.textContent = scope === 'zhiyu' ? 'ZHIYU · MEMORY ARCHIVE' : 'DREAM · MEMORY ARCHIVE';
      titles.appendChild(titleEl);
      titles.appendChild(subEl);
      headLeft.appendChild(icon);
      headLeft.appendChild(titles);

      var headActions = document.createElement('div');
      headActions.className = 'aiw-ma-head-actions';
      var refBtn = document.createElement('button');
      refBtn.type = 'button';
      refBtn.className = 'aiw-ma-ctrl';
      refBtn.setAttribute('aria-label', '刷新');
      refBtn.textContent = '↻';
      refBtn.addEventListener('click', function() { reload(true); });
      var closeBtn = document.createElement('button');
      closeBtn.type = 'button';
      closeBtn.className = 'aiw-ma-ctrl';
      closeBtn.setAttribute('aria-label', '关闭');
      closeBtn.textContent = '×';
      closeBtn.addEventListener('click', function() {
        if (typeof opts.onClose === 'function') opts.onClose();
      });
      headActions.appendChild(refBtn);
      headActions.appendChild(closeBtn);
      head.appendChild(headLeft);
      head.appendChild(headActions);
      root.appendChild(head);

      // Level-1 tabs
      var tabsRow = document.createElement('div');
      tabsRow.className = 'aiw-ma-tabs';
      var schema = ARCHIVE_TAB_SCHEMAS[scope];
      for (var ti = 0; ti < schema.length; ti++) {
        (function(tabDef) {
          var btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'aiw-ma-tab' + (state.activeTab === tabDef.id ? ' is-active' : '');
          btn.textContent = tabDef.label;
          btn.addEventListener('click', function() {
            state.activeTab = tabDef.id;
            render();
          });
          tabsRow.appendChild(btn);
        })(schema[ti]);
      }
      root.appendChild(tabsRow);

      // Level-2 category pills (only for 知屿 long_term)
      var currentTabDef = schema.find(function(t) { return t.id === state.activeTab; });
      if (currentTabDef && currentTabDef.subCategories && currentTabDef.subCategories.length > 0) {
        var subRow = document.createElement('div');
        subRow.className = 'aiw-ma-subtabs';
        for (var si = 0; si < currentTabDef.subCategories.length; si++) {
          (function(cat) {
            var pill = document.createElement('button');
            pill.type = 'button';
            pill.className = 'aiw-ma-pill' + (state.activeSubTab === cat ? ' is-active' : '');
            pill.textContent = cat;
            pill.addEventListener('click', function() {
              state.activeSubTab = cat;
              render();
            });
            subRow.appendChild(pill);
          })(currentTabDef.subCategories[si]);
        }
        root.appendChild(subRow);
      }

      // Search & toolbar
      var items = getVisibleItems();
      var bar = document.createElement('div');
      bar.className = 'aiw-ma-toolbar';
      var countEl = document.createElement('span');
      countEl.className = 'aiw-ma-count';
      countEl.textContent = '档案记录 · ' + items.length + ' 条';
      var bulk = document.createElement('div');
      bulk.className = 'aiw-ma-bulk';
      var expAll = document.createElement('button');
      expAll.type = 'button';
      expAll.className = 'aiw-ma-link';
      expAll.textContent = '全部展开';
      expAll.addEventListener('click', function() {
        for (var i = 0; i < items.length; i++) state.expandedIds[items[i].id] = true;
        render();
      });
      var colAll = document.createElement('button');
      colAll.type = 'button';
      colAll.className = 'aiw-ma-link';
      colAll.textContent = '全部收起';
      colAll.addEventListener('click', function() {
        state.expandedIds = Object.create(null);
        render();
      });
      bulk.appendChild(expAll);
      bulk.appendChild(colAll);
      bar.appendChild(countEl);
      bar.appendChild(bulk);
      root.appendChild(bar);

      // List area (strict textContent binding — never innerHTML!)
      var listWrap = document.createElement('div');
      listWrap.className = 'aiw-ma-list';
      if (state.loading) {
        var ld = document.createElement('div');
        ld.className = 'aiw-ma-empty';
        ld.textContent = '正在读取记忆档案...';
        listWrap.appendChild(ld);
      } else if (state.error) {
        var er = document.createElement('div');
        er.className = 'aiw-ma-empty';
        er.textContent = state.error;
        listWrap.appendChild(er);
      } else if (items.length === 0) {
        var em = document.createElement('div');
        em.className = 'aiw-ma-empty';
        em.textContent = '当前分类暂无记录';
        listWrap.appendChild(em);
      } else {
        for (var ii = 0; ii < items.length; ii++) {
          (function(item) {
            var isOpen = Boolean(state.expandedIds[item.id]);
            var card = document.createElement('div');
            card.className = 'aiw-ma-card' + (isOpen ? ' is-open' : '');
            var cHead = document.createElement('button');
            cHead.type = 'button';
            cHead.className = 'aiw-ma-card-head';
            var cTitle = document.createElement('span');
            cTitle.className = 'aiw-ma-card-title';
            cTitle.textContent = item.title || '记录';
            var cArrow = document.createElement('span');
            cArrow.className = 'aiw-ma-card-arrow';
            cArrow.textContent = isOpen ? '⌃' : '⌄';
            cHead.appendChild(cTitle);
            cHead.appendChild(cArrow);
            cHead.addEventListener('click', function() {
              state.expandedIds[item.id] = !state.expandedIds[item.id];
              render();
            });
            card.appendChild(cHead);
            if (isOpen) {
              var cBody = document.createElement('div');
              cBody.className = 'aiw-ma-card-body';
              cBody.textContent = item.content || '';
              card.appendChild(cBody);
              if (item.range || item.updatedAt || item.createdAt || item.status) {
                var meta = document.createElement('div');
                meta.className = 'aiw-ma-card-meta';
                var parts = [];
                if (item.range) parts.push(item.range);
                if (item.status) parts.push(item.status);
                if (item.updatedAt || item.createdAt) parts.push(String(item.updatedAt || item.createdAt).slice(0, 16).replace('T', ' '));
                meta.textContent = parts.join(' · ');
                card.appendChild(meta);
              }
            }
            listWrap.appendChild(card);
          })(items[ii]);
        }
      }
      root.appendChild(listWrap);

      var foot = document.createElement('div');
      foot.className = 'aiw-ma-foot';
      foot.textContent = '每一段记忆，都有属于自己的位置。';
      root.appendChild(foot);
    }

    async function reload(force) {
      state.loading = true;
      state.error = null;
      render();
      var res = await loadMemoryArchive({
        scope: scope,
        contextId: contextId,
        conversationId: opts.conversationId,
        projectId: opts.projectId,
        branchId: opts.branchId,
        forceRefresh: Boolean(force)
      });
      if (_disposedContexts[contextId]) return;
      state.loading = false;
      if (res.ok) {
        state.data = res.data;
      } else if (res.errorCode !== ERROR_CODES.STALE_REQUEST) {
        state.error = '读取记忆档案失败';
      }
      render();
    }

    host.appendChild(root);
    _panelsByContext[contextId] = {
      scope: scope,
      root: root,
      host: host,
      destroy: function() {
        if (root.parentNode) { try { root.parentNode.removeChild(root); } catch (_) {} }
      }
    };

    render();
    if (!state.data && opts.autoLoad !== false) {
      reload(false);
    }

    return {
      ok: true,
      contextId: contextId,
      root: root,
      setSearchQuery: function(q) { state.searchQuery = String(q || ''); render(); },
      setActiveTab: function(tabId) { state.activeTab = String(tabId || ''); render(); },
      setActiveSubTab: function(cat) { state.activeSubTab = String(cat || ''); render(); },
      reload: reload,
      destroy: function() { disposeMemoryArchiveContext(contextId); }
    };
  }

  function disposeMemoryArchiveContext(contextId) {
    var id = String(contextId || '');
    if (!id) return false;
    _disposedContexts[id] = true;
    delete _latestTokenByContext[id];
    var rec = _panelsByContext[id];
    if (rec) {
      if (typeof rec.destroy === 'function') rec.destroy();
      delete _panelsByContext[id];
      return true;
    }
    return false;
  }

  function disposeByScope(scope) {
    var s = normalizeScope(scope);
    if (!s) return 0;
    var ks = Object.keys(_panelsByContext);
    var removed = 0;
    for (var i = 0; i < ks.length; i++) {
      if (_panelsByContext[ks[i]] && _panelsByContext[ks[i]].scope === s) {
        if (disposeMemoryArchiveContext(ks[i])) removed += 1;
      }
    }
    invalidateScopeCache(s);
    return removed;
  }

  function disposeAll() {
    var count = 0;
    count += disposeByScope('zhiyu');
    count += disposeByScope('dream');
    return count;
  }

  function getDiagnosticsSnapshot() {
    return Object.freeze({
      version: ARCHIVE_MODULE_VERSION,
      switches: getArchiveTestSwitches(),
      cacheEntries: _cacheOrder.length,
      cacheLimit: MAX_CACHE_ENTRIES,
      cacheHits: _cacheHits,
      cacheMisses: _cacheMisses,
      activePanels: Object.keys(_panelsByContext).length
    });
  }

  global.AiWorkspaceMemoryArchive = {
    ARCHIVE_MODULE_VERSION: ARCHIVE_MODULE_VERSION,
    ZHIYU_LONG_TERM_CATEGORIES: ZHIYU_LONG_TERM_CATEGORIES,
    ARCHIVE_TAB_SCHEMAS: ARCHIVE_TAB_SCHEMAS,
    ERROR_CODES: ERROR_CODES,
    setArchiveTestSwitch: setArchiveTestSwitch,
    getArchiveTestSwitches: getArchiveTestSwitches,
    isArchiveEnabled: isArchiveEnabled,
    registerMemoryArchiveAdapter: registerMemoryArchiveAdapter,
    loadMemoryArchive: loadMemoryArchive,
    refreshMemoryArchive: refreshMemoryArchive,
    mountMemoryArchivePanel: mountMemoryArchivePanel,
    disposeMemoryArchiveContext: disposeMemoryArchiveContext,
    disposeByScope: disposeByScope,
    disposeAll: disposeAll,
    invalidateScopeCache: invalidateScopeCache,
    getDiagnosticsSnapshot: getDiagnosticsSnapshot
  };
})(typeof window !== 'undefined' ? window : globalThis);
