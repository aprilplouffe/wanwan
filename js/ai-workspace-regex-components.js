// ai-workspace-regex-components.js — 知屿/织梦通用隔离 UI 基础组件套件（第 10.6.2 阶段）
// 职责：提供通用按钮、动态层级标签页（支持可选二级子筛选）、展开收起面板/列表、空状态与受控交互协议绑定能力。
// 严格约束：不包含任何悬浮球、记忆档案界面或真实记忆数据读取；禁止硬编码任何业务分类名称或数量。
(function(global) {
  'use strict';

  var COMPONENT_KIT_VERSION = '10.6.2';

  var widgetSeq = 0;
  var eventSeq = 0;

  function nextWidgetId(prefix) {
    widgetSeq += 1;
    return (prefix || 'aiw_comp') + '_' + widgetSeq;
  }

  function nextHostEventId(prefix) {
    eventSeq += 1;
    return (prefix || 'aiw_ev') + '_' + eventSeq + '_' + Date.now().toString(36);
  }

  function safeText(val, fallback) {
    if (val === null || val === undefined) {
      return fallback !== undefined ? String(fallback) : '';
    }
    return String(val);
  }

  function resolveInteractionModule(explicitMod) {
    var mod = explicitMod || global.AiWorkspaceRegexInteraction;
    if (
      mod &&
      typeof mod.dispatchComponentAction === 'function' &&
      typeof mod.getComponentInstance === 'function'
    ) {
      return mod;
    }
    return null;
  }

  function resolveBindingTrustedContext(binding) {
    if (!binding || typeof binding !== 'object') return null;
    if (typeof binding.getTrustedContext === 'function') {
      return binding.getTrustedContext();
    }
    return binding.trustedContext || null;
  }

  function dispatchBoundAction(binding, action, target, payload) {
    if (!binding || typeof binding !== 'object') {
      return { handled: false, ok: false, reason: 'NO_BINDING' };
    }
    var iMod = resolveInteractionModule(binding.interactionModule);
    if (!iMod) {
      return { handled: false, ok: false, reason: 'INTERACTION_MODULE_UNAVAILABLE' };
    }
    var instId = typeof binding.getInstanceId === 'function'
      ? binding.getInstanceId()
      : binding.componentInstanceId;
    if (!instId) {
      return { handled: false, ok: false, reason: 'MISSING_INSTANCE_ID' };
    }

    var liveInst = iMod.getComponentInstance(instId);
    var generation = typeof binding.getComponentGeneration === 'function'
      ? binding.getComponentGeneration()
      : (liveInst && liveInst.identity ? liveInst.identity.componentGeneration : binding.componentGeneration || 1);

    var trustedCtx = resolveBindingTrustedContext(binding);
    var protocolVer = typeof iMod.PROTOCOL_VERSION === 'number' ? iMod.PROTOCOL_VERSION : 1;
    var res = iMod.dispatchComponentAction({
      protocolVersion: protocolVer,
      eventId: nextHostEventId('ui'),
      componentInstanceId: instId,
      componentGeneration: generation,
      action: action,
      target: target != null ? String(target) : null,
      payload: payload != null ? payload : null
    }, trustedCtx);

    if (res && res.ok) {
      if (typeof binding.onStateChange === 'function') {
        try { binding.onStateChange(res.state, res); } catch (_) {}
      }
    } else if (typeof binding.onError === 'function') {
      try { binding.onError(res); } catch (_) {}
    }

    return {
      handled: true,
      ok: !!(res && res.ok),
      result: res
    };
  }

  function applyThemeProps(el, opts) {
    if (!el || !opts || typeof opts !== 'object') return;
    if (opts.theme === 'light' || opts.theme === 'dark') {
      el.setAttribute('data-aiw-comp-theme', opts.theme);
    } else if (opts.theme === 'follow') {
      el.removeAttribute('data-aiw-comp-theme');
    }
    if (typeof opts.accent === 'string' && /^[a-z0-9_-]{1,24}$/i.test(opts.accent.trim())) {
      el.setAttribute('data-aiw-comp-accent', opts.accent.trim());
    }
  }

  function appendSafeClass(el, cls) {
    if (!el || !cls) return;
    var parts = String(cls).trim().split(/\s+/);
    for (var i = 0; i < parts.length; i++) {
      if (parts[i]) el.classList.add(parts[i]);
    }
  }

  function createSvgChevronIcon(className) {
    var span = document.createElement('span');
    span.className = className || 'aiw-comp-chevron';
    span.setAttribute('aria-hidden', 'true');
    if (typeof document.createElementNS === 'function') {
      try {
        var svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        svg.setAttribute('viewBox', '0 0 16 16');
        svg.setAttribute('width', '14');
        svg.setAttribute('height', '14');
        svg.setAttribute('fill', 'none');
        var path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
        path.setAttribute('d', 'M4 6l4 4 4-4');
        path.setAttribute('stroke', 'currentColor');
        path.setAttribute('stroke-width', '1.75');
        path.setAttribute('stroke-linecap', 'round');
        path.setAttribute('stroke-linejoin', 'round');
        svg.appendChild(path);
        span.appendChild(svg);
        return span;
      } catch (_) {}
    }
    span.textContent = '▾';
    return span;
  }

  // ===== 1. 通用空状态占位组件 =====
  function createEmptyState(options) {
    var opts = options && typeof options === 'object' ? options : {};
    var root = document.createElement('div');
    root.className = 'aiw-comp-empty';
    if (opts.compact) root.classList.add('is-compact');
    if (opts.className) appendSafeClass(root, opts.className);
    applyThemeProps(root, opts);
    root.setAttribute('role', 'status');

    var iconEl = null;
    if (opts.showIcon !== false) {
      iconEl = document.createElement('div');
      iconEl.className = 'aiw-comp-empty-icon';
      iconEl.setAttribute('aria-hidden', 'true');
      if (opts.iconClass && /^[a-z0-9\s_-]+$/i.test(opts.iconClass)) {
        var ic = document.createElement('i');
        ic.className = opts.iconClass;
        iconEl.appendChild(ic);
      } else {
        iconEl.textContent = '—';
      }
      root.appendChild(iconEl);
    }

    var titleEl = document.createElement('div');
    titleEl.className = 'aiw-comp-empty-title';
    titleEl.textContent = safeText(opts.title, '暂无内容');
    root.appendChild(titleEl);

    var descEl = document.createElement('div');
    descEl.className = 'aiw-comp-empty-desc';
    var hasDesc = opts.description != null && String(opts.description).trim() !== '';
    descEl.textContent = hasDesc ? String(opts.description) : '';
    descEl.hidden = !hasDesc;
    root.appendChild(descEl);

    var actionBtnCtrl = null;
    var actionWrap = document.createElement('div');
    actionWrap.className = 'aiw-comp-empty-action';
    actionWrap.hidden = true;
    root.appendChild(actionWrap);

    function syncAction(actionOpts) {
      if (actionBtnCtrl) {
        actionBtnCtrl.destroy();
        actionBtnCtrl = null;
      }
      actionWrap.innerHTML = '';
      if (actionOpts && typeof actionOpts === 'object' && actionOpts.label) {
        actionBtnCtrl = createButton(Object.assign({ size: 'sm', variant: 'subtle' }, actionOpts));
        actionWrap.appendChild(actionBtnCtrl.el);
        actionWrap.hidden = false;
      } else {
        actionWrap.hidden = true;
      }
    }

    if (opts.action) {
      syncAction(opts.action);
    }

    var destroyed = false;

    function update(nextOpts) {
      if (destroyed) return;
      var n = nextOpts && typeof nextOpts === 'object' ? nextOpts : {};
      if ('title' in n) {
        titleEl.textContent = safeText(n.title, '暂无内容');
      }
      if ('description' in n) {
        var nextHasDesc = n.description != null && String(n.description).trim() !== '';
        descEl.textContent = nextHasDesc ? String(n.description) : '';
        descEl.hidden = !nextHasDesc;
      }
      if ('compact' in n) {
        root.classList.toggle('is-compact', !!n.compact);
      }
      if ('action' in n) {
        syncAction(n.action);
      }
      applyThemeProps(root, n);
    }

    function destroy() {
      if (destroyed) return;
      destroyed = true;
      if (actionBtnCtrl) {
        actionBtnCtrl.destroy();
        actionBtnCtrl = null;
      }
      if (root.parentNode) {
        root.parentNode.removeChild(root);
      }
    }

    return {
      el: root,
      update: update,
      destroy: destroy
    };
  }

  // ===== 2. 通用按钮组件 =====
  var VALID_BUTTON_VARIANTS = {
    'default': true,
    primary: true,
    subtle: true,
    ghost: true,
    danger: true
  };

  function createButton(options) {
    var opts = options && typeof options === 'object' ? options : {};
    var id = safeText(opts.id, nextWidgetId('aiw_btn'));
    var variant = VALID_BUTTON_VARIANTS[opts.variant] ? opts.variant : 'default';
    var size = opts.size === 'sm' ? 'sm' : (opts.size === 'lg' ? 'lg' : 'md');
    var touchFriendly = !!opts.touchFriendly;
    var state = {
      id: id,
      label: safeText(opts.label, '操作'),
      variant: variant,
      size: size,
      disabled: !!opts.disabled,
      loading: !!opts.loading,
      active: !!opts.active,
      expanded: typeof opts.expanded === 'boolean' ? opts.expanded : null,
      selected: typeof opts.selected === 'boolean' ? opts.selected : null,
      badge: opts.badge !== undefined && opts.badge !== null ? String(opts.badge) : ''
    };

    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'aiw-comp-btn';
    if (opts.className) appendSafeClass(btn, opts.className);
    if (opts.dataAttrs && typeof opts.dataAttrs === 'object') {
      var dataKeys = Object.keys(opts.dataAttrs);
      for (var d = 0; d < dataKeys.length; d++) {
        var dk = dataKeys[d];
        if (/^data-[a-z0-9-]+$/i.test(dk)) {
          btn.setAttribute(dk, String(opts.dataAttrs[dk]));
        }
      }
    }
    applyThemeProps(btn, opts);

    var iconEl = null;
    if (opts.iconClass && /^[a-z0-9\s_-]+$/i.test(opts.iconClass)) {
      iconEl = document.createElement('i');
      iconEl.className = opts.iconClass + ' aiw-comp-btn-icon';
      iconEl.setAttribute('aria-hidden', 'true');
      btn.appendChild(iconEl);
    }

    var spinnerEl = document.createElement('span');
    spinnerEl.className = 'aiw-comp-btn-spinner';
    spinnerEl.setAttribute('aria-hidden', 'true');
    spinnerEl.hidden = !state.loading;
    btn.appendChild(spinnerEl);

    var labelEl = document.createElement('span');
    labelEl.className = 'aiw-comp-btn-label';
    btn.appendChild(labelEl);

    var badgeEl = document.createElement('span');
    badgeEl.className = 'aiw-comp-btn-badge';
    btn.appendChild(badgeEl);

    function syncVisualState() {
      btn.classList.remove('is-default', 'is-primary', 'is-subtle', 'is-ghost', 'is-danger');
      btn.classList.add('is-' + state.variant);
      btn.classList.remove('is-sm', 'is-md', 'is-lg');
      btn.classList.add('is-' + state.size);
      btn.classList.toggle('is-touch', touchFriendly);
      btn.classList.toggle('is-active', !!state.active);
      btn.classList.toggle('is-loading', !!state.loading);
      btn.classList.toggle('is-disabled', !!state.disabled);

      btn.disabled = !!(state.disabled || state.loading);
      btn.setAttribute('aria-busy', state.loading ? 'true' : 'false');
      if (state.expanded !== null) {
        btn.setAttribute('aria-expanded', state.expanded ? 'true' : 'false');
      } else {
        btn.removeAttribute('aria-expanded');
      }
      if (state.selected !== null) {
        btn.setAttribute('aria-pressed', state.selected ? 'true' : 'false');
      } else if (state.active) {
        btn.setAttribute('aria-pressed', 'true');
      } else if (opts.toggleable) {
        btn.setAttribute('aria-pressed', 'false');
      } else {
        btn.removeAttribute('aria-pressed');
      }

      if (opts.ariaLabel) {
        btn.setAttribute('aria-label', String(opts.ariaLabel));
      } else {
        btn.removeAttribute('aria-label');
      }
      if (opts.title) {
        btn.setAttribute('title', String(opts.title));
      }

      labelEl.textContent = state.loading && opts.loadingLabel ? String(opts.loadingLabel) : state.label;

      if (state.badge !== '') {
        badgeEl.textContent = state.badge;
        badgeEl.hidden = false;
      } else {
        badgeEl.textContent = '';
        badgeEl.hidden = true;
      }
      spinnerEl.hidden = !state.loading;
      if (iconEl) iconEl.hidden = !!state.loading;
    }

    syncVisualState();

    var onClickCb = typeof opts.onClick === 'function' ? opts.onClick : null;
    var destroyed = false;

    function handleClick(evt) {
      if (destroyed || state.disabled || state.loading) return;
      if (evt && opts.stopPropagation !== false && typeof evt.stopPropagation === 'function') {
        evt.stopPropagation();
      }
      var dispatchRes = null;
      if (opts.interactionBinding && opts.action) {
        dispatchRes = dispatchBoundAction(
          opts.interactionBinding,
          opts.action,
          opts.target !== undefined ? opts.target : null,
          opts.payload !== undefined ? opts.payload : { source: 'host-button' }
        );
      }
      if (onClickCb) {
        onClickCb({
          event: evt || null,
          button: api,
          state: Object.assign({}, state),
          interactionResult: dispatchRes
        });
      }
    }

    btn.addEventListener('click', handleClick);

    function setLabel(nextLabel) {
      if (destroyed) return;
      state.label = safeText(nextLabel, '');
      syncVisualState();
    }

    function setBadge(nextBadge) {
      if (destroyed) return;
      state.badge = nextBadge !== undefined && nextBadge !== null ? String(nextBadge) : '';
      syncVisualState();
    }

    function setDisabled(flag) {
      if (destroyed) return;
      state.disabled = !!flag;
      syncVisualState();
    }

    function setLoading(flag) {
      if (destroyed) return;
      state.loading = !!flag;
      syncVisualState();
    }

    function setActive(flag) {
      if (destroyed) return;
      state.active = !!flag;
      syncVisualState();
    }

    function setExpanded(flag) {
      if (destroyed) return;
      state.expanded = typeof flag === 'boolean' ? flag : null;
      syncVisualState();
    }

    function setVariant(nextVar) {
      if (destroyed) return;
      state.variant = VALID_BUTTON_VARIANTS[nextVar] ? nextVar : 'default';
      syncVisualState();
    }

    function update(patch) {
      if (destroyed || !patch || typeof patch !== 'object') return;
      if ('label' in patch) state.label = safeText(patch.label, '');
      if ('variant' in patch) state.variant = VALID_BUTTON_VARIANTS[patch.variant] ? patch.variant : state.variant;
      if ('size' in patch) state.size = patch.size === 'sm' ? 'sm' : (patch.size === 'lg' ? 'lg' : 'md');
      if ('disabled' in patch) state.disabled = !!patch.disabled;
      if ('loading' in patch) state.loading = !!patch.loading;
      if ('active' in patch) state.active = !!patch.active;
      if ('expanded' in patch) state.expanded = typeof patch.expanded === 'boolean' ? patch.expanded : null;
      if ('selected' in patch) state.selected = typeof patch.selected === 'boolean' ? patch.selected : null;
      if ('badge' in patch) state.badge = patch.badge !== undefined && patch.badge !== null ? String(patch.badge) : '';
      applyThemeProps(btn, patch);
      syncVisualState();
    }

    function triggerClick() {
      handleClick(null);
    }

    function getState() {
      return Object.assign({}, state, { destroyed: destroyed });
    }

    function destroy() {
      if (destroyed) return;
      destroyed = true;
      try { btn.removeEventListener('click', handleClick); } catch (_) {}
      onClickCb = null;
      if (btn.parentNode) {
        btn.parentNode.removeChild(btn);
      }
    }

    var api = {
      id: id,
      el: btn,
      setLabel: setLabel,
      setBadge: setBadge,
      setDisabled: setDisabled,
      setLoading: setLoading,
      setActive: setActive,
      setExpanded: setExpanded,
      setVariant: setVariant,
      update: update,
      triggerClick: triggerClick,
      getState: getState,
      destroy: destroy
    };

    return api;
  }

  // ===== 3. 通用动态层级标签页组件（支持 1 级平铺与 2 级主标签+动态子筛选结构）=====
  // 注意：绝不写死任何具体业务分类名称或数量，全部由调用方动态传入配置驱动
  function normalizeTabItems(rawTabs) {
    if (!Array.isArray(rawTabs)) return [];
    var seen = Object.create(null);
    var result = [];
    for (var i = 0; i < rawTabs.length; i++) {
      var t = rawTabs[i];
      if (!t || typeof t !== 'object') continue;
      var id = safeText(t.id, '').trim();
      if (!id || seen[id]) continue;
      seen[id] = true;

      var subList = [];
      if (Array.isArray(t.subCategories)) {
        var subSeen = Object.create(null);
        for (var j = 0; j < t.subCategories.length; j++) {
          var sub = t.subCategories[j];
          if (!sub || typeof sub !== 'object') continue;
          var sid = safeText(sub.id, '').trim();
          if (!sid || subSeen[sid]) continue;
          subSeen[sid] = true;
          subList.push({
            id: sid,
            label: safeText(sub.label, sid),
            count: sub.count !== undefined && sub.count !== null ? sub.count : null,
            badge: sub.badge !== undefined && sub.badge !== null ? String(sub.badge) : null,
            disabled: !!sub.disabled
          });
        }
      }

      result.push({
        id: id,
        label: safeText(t.label, id),
        count: t.count !== undefined && t.count !== null ? t.count : null,
        badge: t.badge !== undefined && t.badge !== null ? String(t.badge) : null,
        disabled: !!t.disabled,
        subCategories: subList,
        defaultSubCategoryId: t.defaultSubCategoryId != null ? String(t.defaultSubCategoryId).trim() : null,
        emptyTitle: t.emptyTitle,
        emptyDescription: t.emptyDescription,
        bodyText: t.bodyText,
        bodyNode: t.bodyNode,
        renderPanel: typeof t.renderPanel === 'function' ? t.renderPanel : null
      });
    }
    return result;
  }

  function resolveFirstEnabledTabId(tabList, preferredId) {
    if (!tabList || !tabList.length) return null;
    if (preferredId) {
      for (var i = 0; i < tabList.length; i++) {
        if (tabList[i].id === preferredId && !tabList[i].disabled) return tabList[i].id;
      }
    }
    for (var j = 0; j < tabList.length; j++) {
      if (!tabList[j].disabled) return tabList[j].id;
    }
    return tabList[0].id;
  }

  function resolveSubCategoryId(tabObj, preferredSubId, rememberedSubId) {
    if (!tabObj || !tabObj.subCategories || tabObj.subCategories.length === 0) return null;
    var candidates = [preferredSubId, rememberedSubId, tabObj.defaultSubCategoryId];
    for (var c = 0; c < candidates.length; c++) {
      var cand = candidates[c];
      if (!cand) continue;
      for (var i = 0; i < tabObj.subCategories.length; i++) {
        if (tabObj.subCategories[i].id === cand && !tabObj.subCategories[i].disabled) {
          return cand;
        }
      }
    }
    for (var k = 0; k < tabObj.subCategories.length; k++) {
      if (!tabObj.subCategories[k].disabled) return tabObj.subCategories[k].id;
    }
    return tabObj.subCategories[0].id;
  }

  function createTabs(options) {
    var opts = options && typeof options === 'object' ? options : {};
    var widgetId = safeText(opts.id, nextWidgetId('aiw_tabs'));
    var tabs = normalizeTabItems(opts.tabs);
    var rememberedSubByTab = Object.create(null);

    function findTabById(tabId) {
      if (!tabId) return null;
      for (var i = 0; i < tabs.length; i++) {
        if (tabs[i].id === tabId) return tabs[i];
      }
      return null;
    }

    var activeTabId = resolveFirstEnabledTabId(tabs, opts.activeTabId);
    var activeTabObj = findTabById(activeTabId);
    var activeSubCategoryId = resolveSubCategoryId(activeTabObj, opts.activeSubCategoryId, null);
    if (activeTabId && activeSubCategoryId) {
      rememberedSubByTab[activeTabId] = activeSubCategoryId;
    }

    var root = document.createElement('div');
    root.className = 'aiw-comp-tabs';
    if (opts.compact) root.classList.add('is-compact');
    if (opts.variant === 'pill' || opts.variant === 'segment') {
      root.classList.add('is-segment');
    } else {
      root.classList.add('is-underline');
    }
    if (opts.className) appendSafeClass(root, opts.className);
    root.setAttribute('data-aiw-widget-id', widgetId);
    applyThemeProps(root, opts);

    var primaryListEl = document.createElement('div');
    primaryListEl.className = 'aiw-comp-tablist';
    primaryListEl.setAttribute('role', 'tablist');
    primaryListEl.setAttribute('aria-label', safeText(opts.ariaLabel, '分类标签切换'));
    root.appendChild(primaryListEl);

    var subFilterEl = document.createElement('div');
    subFilterEl.className = 'aiw-comp-subtablist';
    subFilterEl.setAttribute('role', 'tablist');
    subFilterEl.setAttribute('aria-label', safeText(opts.subAriaLabel, '二级筛选标签'));
    subFilterEl.hidden = true;
    root.appendChild(subFilterEl);

    var panelEl = document.createElement('div');
    panelEl.className = 'aiw-comp-tabpanel';
    panelEl.setAttribute('role', 'tabpanel');
    panelEl.hidden = opts.hidePanel === true;
    root.appendChild(panelEl);

    var primaryButtons = [];
    var subButtons = [];
    var currentEmptyCtrl = null;
    var destroyed = false;

    function clearPrimaryListeners() {
      for (var i = 0; i < primaryButtons.length; i++) {
        try { primaryButtons[i].cleanup(); } catch (_) {}
      }
      primaryButtons = [];
      primaryListEl.innerHTML = '';
    }

    function clearSubListeners() {
      for (var i = 0; i < subButtons.length; i++) {
        try { subButtons[i].cleanup(); } catch (_) {}
      }
      subButtons = [];
      subFilterEl.innerHTML = '';
    }

    function clearEmptyPanelCtrl() {
      if (currentEmptyCtrl) {
        currentEmptyCtrl.destroy();
        currentEmptyCtrl = null;
      }
    }

    function renderPanelContent() {
      if (opts.hidePanel === true) {
        panelEl.hidden = true;
        return;
      }
      clearEmptyPanelCtrl();
      panelEl.innerHTML = '';

      var curTab = findTabById(activeTabId);
      if (!tabs.length || !curTab) {
        panelEl.hidden = false;
        panelEl.removeAttribute('aria-labelledby');
        currentEmptyCtrl = createEmptyState({
          compact: true,
          title: safeText(opts.emptyTitle, '暂无可用标签页'),
          description: opts.emptyDescription || ''
        });
        panelEl.appendChild(currentEmptyCtrl.el);
        return;
      }

      panelEl.hidden = false;
      panelEl.setAttribute('aria-labelledby', widgetId + '_tab_' + curTab.id);

      var curSub = null;
      if (curTab.subCategories && curTab.subCategories.length && activeSubCategoryId) {
        for (var s = 0; s < curTab.subCategories.length; s++) {
          if (curTab.subCategories[s].id === activeSubCategoryId) {
            curSub = curTab.subCategories[s];
            break;
          }
        }
      }

      var customRenderer = curTab.renderPanel || (typeof opts.renderPanel === 'function' ? opts.renderPanel : null);
      if (customRenderer) {
        var returned = customRenderer({
          tab: curTab,
          tabId: curTab.id,
          subCategory: curSub,
          subCategoryId: curSub ? curSub.id : null,
          panelEl: panelEl,
          tabsApi: api
        });
        if (returned && typeof returned === 'object' && returned.nodeType === 1 && returned.parentNode !== panelEl) {
          panelEl.appendChild(returned);
        } else if (typeof returned === 'string' && returned.trim()) {
          var pText = document.createElement('div');
          pText.className = 'aiw-comp-tabpanel-text';
          pText.textContent = returned;
          panelEl.appendChild(pText);
        }
      } else if (curTab.bodyNode && typeof curTab.bodyNode === 'object' && curTab.bodyNode.nodeType === 1) {
        panelEl.appendChild(curTab.bodyNode);
      } else if (curTab.bodyText != null && String(curTab.bodyText).trim() !== '') {
        var bodyTxtEl = document.createElement('div');
        bodyTxtEl.className = 'aiw-comp-tabpanel-text';
        bodyTxtEl.textContent = String(curTab.bodyText);
        panelEl.appendChild(bodyTxtEl);
      }

      if (panelEl.childNodes.length === 0 && opts.showEmptyWhenBlank !== false) {
        currentEmptyCtrl = createEmptyState({
          compact: true,
          title: safeText(curTab.emptyTitle || opts.emptyPanelTitle, '当前分组暂无记录'),
          description: curTab.emptyDescription || opts.emptyPanelDescription || ''
        });
        panelEl.appendChild(currentEmptyCtrl.el);
      }
    }

    function renderSubFilterBar() {
      clearSubListeners();
      var curTab = findTabById(activeTabId);
      var subList = (curTab && Array.isArray(curTab.subCategories)) ? curTab.subCategories : [];
      if (subList.length === 0) {
        subFilterEl.hidden = true;
        return;
      }

      subFilterEl.hidden = false;
      for (var i = 0; i < subList.length; i++) {
        (function(subItem, idx) {
          var btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'aiw-comp-subtab-btn';
          btn.setAttribute('role', 'tab');
          btn.id = widgetId + '_subtab_' + curTab.id + '_' + subItem.id;
          var isSelected = subItem.id === activeSubCategoryId;
          btn.setAttribute('aria-selected', isSelected ? 'true' : 'false');
          btn.setAttribute('tabindex', isSelected ? '0' : '-1');
          btn.classList.toggle('is-active', isSelected);
          if (subItem.disabled) {
            btn.disabled = true;
            btn.classList.add('is-disabled');
          }

          var lblSpan = document.createElement('span');
          lblSpan.className = 'aiw-comp-tab-label';
          lblSpan.textContent = subItem.label;
          btn.appendChild(lblSpan);

          if (subItem.count !== null && subItem.count !== undefined) {
            var cntSpan = document.createElement('span');
            cntSpan.className = 'aiw-comp-tab-count';
            cntSpan.textContent = String(subItem.count);
            btn.appendChild(cntSpan);
          } else if (subItem.badge !== null) {
            var bSpan = document.createElement('span');
            bSpan.className = 'aiw-comp-tab-badge';
            bSpan.textContent = subItem.badge;
            btn.appendChild(bSpan);
          }

          function onSubClick(evt) {
            if (evt && typeof evt.stopPropagation === 'function') evt.stopPropagation();
            if (!subItem.disabled) {
              selectTab(curTab.id, subItem.id, { fromUser: true });
            }
          }

          function onSubKeydown(evt) {
            if (!evt || !subButtons.length) return;
            var nextIdx = -1;
            if (evt.key === 'ArrowRight') nextIdx = (idx + 1) % subButtons.length;
            else if (evt.key === 'ArrowLeft') nextIdx = (idx - 1 + subButtons.length) % subButtons.length;
            else if (evt.key === 'Home') nextIdx = 0;
            else if (evt.key === 'End') nextIdx = subButtons.length - 1;
            if (nextIdx !== -1 && subButtons[nextIdx]) {
              evt.preventDefault();
              var nextItem = subButtons[nextIdx];
              if (!nextItem.item.disabled) {
                selectTab(curTab.id, nextItem.item.id, { fromUser: true });
                try { nextItem.el.focus(); } catch (_) {}
              }
            }
          }

          btn.addEventListener('click', onSubClick);
          btn.addEventListener('keydown', onSubKeydown);
          subFilterEl.appendChild(btn);
          subButtons.push({
            el: btn,
            item: subItem,
            cleanup: function() {
              try { btn.removeEventListener('click', onSubClick); } catch (_) {}
              try { btn.removeEventListener('keydown', onSubKeydown); } catch (_) {}
            }
          });
        })(subList[i], i);
      }
    }

    function renderPrimaryBar() {
      clearPrimaryListeners();
      if (!tabs.length) {
        primaryListEl.hidden = true;
        return;
      }
      primaryListEl.hidden = false;

      for (var i = 0; i < tabs.length; i++) {
        (function(tabItem, idx) {
          var btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'aiw-comp-tab-btn';
          btn.setAttribute('role', 'tab');
          btn.id = widgetId + '_tab_' + tabItem.id;
          var isSelected = tabItem.id === activeTabId;
          btn.setAttribute('aria-selected', isSelected ? 'true' : 'false');
          btn.setAttribute('tabindex', isSelected ? '0' : '-1');
          btn.classList.toggle('is-active', isSelected);
          if (tabItem.disabled) {
            btn.disabled = true;
            btn.classList.add('is-disabled');
          }

          var lblSpan = document.createElement('span');
          lblSpan.className = 'aiw-comp-tab-label';
          lblSpan.textContent = tabItem.label;
          btn.appendChild(lblSpan);

          if (tabItem.count !== null && tabItem.count !== undefined) {
            var cntSpan = document.createElement('span');
            cntSpan.className = 'aiw-comp-tab-count';
            cntSpan.textContent = String(tabItem.count);
            btn.appendChild(cntSpan);
          } else if (tabItem.badge !== null) {
            var bSpan = document.createElement('span');
            bSpan.className = 'aiw-comp-tab-badge';
            bSpan.textContent = tabItem.badge;
            btn.appendChild(bSpan);
          }

          function onTabClick(evt) {
            if (evt && typeof evt.stopPropagation === 'function') evt.stopPropagation();
            if (!tabItem.disabled) {
              selectTab(tabItem.id, undefined, { fromUser: true });
            }
          }

          function onTabKeydown(evt) {
            if (!evt || !primaryButtons.length) return;
            var nextIdx = -1;
            if (evt.key === 'ArrowRight') nextIdx = (idx + 1) % primaryButtons.length;
            else if (evt.key === 'ArrowLeft') nextIdx = (idx - 1 + primaryButtons.length) % primaryButtons.length;
            else if (evt.key === 'Home') nextIdx = 0;
            else if (evt.key === 'End') nextIdx = primaryButtons.length - 1;
            if (nextIdx !== -1 && primaryButtons[nextIdx]) {
              evt.preventDefault();
              var nextItem = primaryButtons[nextIdx];
              if (!nextItem.item.disabled) {
                selectTab(nextItem.item.id, undefined, { fromUser: true });
                try { nextItem.el.focus(); } catch (_) {}
              }
            }
          }

          btn.addEventListener('click', onTabClick);
          btn.addEventListener('keydown', onTabKeydown);
          primaryListEl.appendChild(btn);
          primaryButtons.push({
            el: btn,
            item: tabItem,
            cleanup: function() {
              try { btn.removeEventListener('click', onTabClick); } catch (_) {}
              try { btn.removeEventListener('keydown', onTabKeydown); } catch (_) {}
            }
          });
        })(tabs[i], i);
      }
    }

    function renderAll() {
      if (destroyed) return;
      renderPrimaryBar();
      renderSubFilterBar();
      renderPanelContent();
    }

    function selectTab(nextTabId, nextSubId, selectOpts) {
      if (destroyed) return false;
      var sOpts = selectOpts && typeof selectOpts === 'object' ? selectOpts : {};
      var targetTab = findTabById(nextTabId);
      if (!targetTab || targetTab.disabled) return false;

      var resolvedSub = resolveSubCategoryId(
        targetTab,
        nextSubId !== undefined ? nextSubId : undefined,
        rememberedSubByTab[targetTab.id] || null
      );

      var changed = (targetTab.id !== activeTabId) || (resolvedSub !== activeSubCategoryId);
      activeTabId = targetTab.id;
      activeSubCategoryId = resolvedSub;
      if (resolvedSub !== null) {
        rememberedSubByTab[targetTab.id] = resolvedSub;
      }

      renderAll();

      if (changed || sOpts.forceNotify) {
        var dispatchRes = null;
        if (!sOpts.silentProtocol && opts.interactionBinding) {
          var payloadObj = {
            tabId: activeTabId,
            source: 'host-tabs'
          };
          if (activeSubCategoryId !== null) {
            payloadObj.subTabId = activeSubCategoryId;
          }
          dispatchRes = dispatchBoundAction(opts.interactionBinding, 'select-tab', null, payloadObj);
        }
        if (!sOpts.silent && typeof opts.onChange === 'function') {
          try {
            opts.onChange({
              tabId: activeTabId,
              subCategoryId: activeSubCategoryId,
              tab: targetTab,
              interactionResult: dispatchRes
            });
          } catch (_) {}
        }
      }
      return true;
    }

    function selectSubCategory(nextSubId, selectOpts) {
      if (!activeTabId) return false;
      return selectTab(activeTabId, nextSubId, selectOpts);
    }

    function setTabs(nextTabs, nextOpts) {
      if (destroyed) return;
      var n = nextOpts && typeof nextOpts === 'object' ? nextOpts : {};
      tabs = normalizeTabItems(nextTabs);
      var preferredTab = 'activeTabId' in n ? n.activeTabId : activeTabId;
      activeTabId = resolveFirstEnabledTabId(tabs, preferredTab);
      var curTab = findTabById(activeTabId);
      var preferredSub = 'activeSubCategoryId' in n ? n.activeSubCategoryId : activeSubCategoryId;
      activeSubCategoryId = resolveSubCategoryId(curTab, preferredSub, activeTabId ? rememberedSubByTab[activeTabId] : null);
      if (activeTabId && activeSubCategoryId) {
        rememberedSubByTab[activeTabId] = activeSubCategoryId;
      }
      renderAll();
    }

    function syncFromInteractionState(interactionState) {
      if (destroyed || !interactionState || typeof interactionState !== 'object') return;
      var targetTabId = interactionState.activeTab || resolveFirstEnabledTabId(tabs, null);
      var targetSubId = interactionState.activeSubTab != null ? interactionState.activeSubTab : undefined;
      if (targetTabId && findTabById(targetTabId)) {
        selectTab(targetTabId, targetSubId, { silentProtocol: true, silent: false });
      }
    }

    function getState() {
      var curTab = findTabById(activeTabId);
      return {
        id: widgetId,
        activeTabId: activeTabId,
        activeSubCategoryId: activeSubCategoryId,
        tabCount: tabs.length,
        subCategoryCount: curTab && curTab.subCategories ? curTab.subCategories.length : 0,
        tabs: tabs.map(function(t) {
          return {
            id: t.id,
            label: t.label,
            subCategoryCount: t.subCategories.length
          };
        }),
        destroyed: destroyed
      };
    }

    function destroy() {
      if (destroyed) return;
      destroyed = true;
      clearPrimaryListeners();
      clearSubListeners();
      clearEmptyPanelCtrl();
      if (root.parentNode) {
        root.parentNode.removeChild(root);
      }
    }

    var api = {
      id: widgetId,
      el: root,
      primaryListEl: primaryListEl,
      subFilterEl: subFilterEl,
      panelEl: panelEl,
      selectTab: selectTab,
      selectSubCategory: selectSubCategory,
      setTabs: setTabs,
      syncFromInteractionState: syncFromInteractionState,
      getState: getState,
      destroy: destroy
    };

    renderAll();
    return api;
  }

  // ===== 4. 通用折叠展开面板与列表组件 =====
  function createCollapsible(options) {
    var opts = options && typeof options === 'object' ? options : {};
    var id = safeText(opts.id, nextWidgetId('aiw_col'));
    var targetId = opts.targetId ? String(opts.targetId).trim() : id;
    var panelDomId = id + '_panel';
    var expanded = !!opts.defaultExpanded;
    var disabled = !!opts.disabled;
    var destroyed = false;
    var emptyCtrl = null;

    var root = document.createElement('div');
    root.className = 'aiw-comp-collapsible';
    if (opts.compact) root.classList.add('is-compact');
    if (opts.className) appendSafeClass(root, opts.className);
    root.setAttribute('data-aiw-collapsible-id', id);
    applyThemeProps(root, opts);

    var headerBtn = document.createElement('button');
    headerBtn.type = 'button';
    headerBtn.className = 'aiw-comp-col-trigger';
    headerBtn.setAttribute('aria-expanded', expanded ? 'true' : 'false');
    headerBtn.setAttribute('aria-controls', panelDomId);
    if (disabled) {
      headerBtn.disabled = true;
      headerBtn.classList.add('is-disabled');
    }

    var headerMain = document.createElement('span');
    headerMain.className = 'aiw-comp-col-main';

    var titleEl = document.createElement('span');
    titleEl.className = 'aiw-comp-col-title';
    titleEl.textContent = safeText(opts.title, '展开详情');
    headerMain.appendChild(titleEl);

    var summaryEl = document.createElement('span');
    summaryEl.className = 'aiw-comp-col-summary';
    var hasSummary = opts.summary != null && String(opts.summary).trim() !== '';
    summaryEl.textContent = hasSummary ? String(opts.summary) : '';
    summaryEl.hidden = !hasSummary;
    headerMain.appendChild(summaryEl);

    headerBtn.appendChild(headerMain);

    var metaEl = document.createElement('span');
    metaEl.className = 'aiw-comp-col-meta';

    var badgeEl = document.createElement('span');
    badgeEl.className = 'aiw-comp-col-badge';
    var initialBadge = opts.badge != null ? String(opts.badge) : (opts.count != null ? String(opts.count) : '');
    badgeEl.textContent = initialBadge;
    badgeEl.hidden = initialBadge === '';
    metaEl.appendChild(badgeEl);

    var chevronEl = createSvgChevronIcon('aiw-comp-chevron');
    metaEl.appendChild(chevronEl);
    headerBtn.appendChild(metaEl);

    root.appendChild(headerBtn);

    var bodyEl = document.createElement('div');
    bodyEl.className = 'aiw-comp-col-body';
    bodyEl.id = panelDomId;
    bodyEl.hidden = !expanded;
    root.appendChild(bodyEl);

    function clearEmpty() {
      if (emptyCtrl) {
        emptyCtrl.destroy();
        emptyCtrl = null;
      }
    }

    function renderBodyContent() {
      if (destroyed) return;
      if (opts.lazy && !expanded && !bodyEl._hasRenderedLazy) {
        return;
      }
      clearEmpty();
      bodyEl.innerHTML = '';

      if (typeof opts.renderBody === 'function') {
        var ret = opts.renderBody(bodyEl, { id: id, expanded: expanded, collapsible: api });
        if (ret && typeof ret === 'object' && ret.nodeType === 1 && ret.parentNode !== bodyEl) {
          bodyEl.appendChild(ret);
        } else if (typeof ret === 'string' && ret.trim()) {
          var txtBox = document.createElement('div');
          txtBox.className = 'aiw-comp-col-text';
          txtBox.textContent = ret;
          bodyEl.appendChild(txtBox);
        }
      } else if (opts.bodyNode && typeof opts.bodyNode === 'object' && opts.bodyNode.nodeType === 1) {
        bodyEl.appendChild(opts.bodyNode);
      } else if (opts.bodyText != null && String(opts.bodyText) !== '') {
        var tEl = document.createElement('div');
        tEl.className = 'aiw-comp-col-text';
        tEl.textContent = String(opts.bodyText);
        bodyEl.appendChild(tEl);
      }

      if (bodyEl.childNodes.length === 0 && opts.showEmptyWhenBlank !== false) {
        emptyCtrl = createEmptyState({
          compact: true,
          showIcon: false,
          title: safeText(opts.emptyText, '暂无详情内容')
        });
        bodyEl.appendChild(emptyCtrl.el);
      }
      bodyEl._hasRenderedLazy = true;
    }

    function applyExpandedVisual() {
      root.classList.toggle('is-open', expanded);
      headerBtn.setAttribute('aria-expanded', expanded ? 'true' : 'false');
      bodyEl.hidden = !expanded;
      if (expanded && opts.lazy && !bodyEl._hasRenderedLazy) {
        renderBodyContent();
      }
    }

    function setExpanded(nextVal, setOpts) {
      if (destroyed || disabled) return false;
      var sOpts = setOpts && typeof setOpts === 'object' ? setOpts : {};
      var wantOpen = !!nextVal;
      var changed = wantOpen !== expanded;
      expanded = wantOpen;
      applyExpandedVisual();

      if (changed && !sOpts.silentProtocol && opts.interactionBinding && targetId) {
        dispatchBoundAction(
          opts.interactionBinding,
          wantOpen ? 'open' : 'close',
          targetId,
          { expanded: wantOpen, source: 'host-collapsible' }
        );
      }
      if (changed && !sOpts.silent && typeof opts.onToggle === 'function') {
        try {
          opts.onToggle({ id: id, targetId: targetId, expanded: expanded, collapsible: api });
        } catch (_) {}
      }
      return true;
    }

    function toggle(toggleOpts) {
      return setExpanded(!expanded, toggleOpts);
    }

    function handleTriggerClick(evt) {
      if (evt && typeof evt.stopPropagation === 'function') evt.stopPropagation();
      toggle({ fromUser: true });
    }

    headerBtn.addEventListener('click', handleTriggerClick);

    function syncFromInteractionState(interactionState) {
      if (destroyed || !interactionState || typeof interactionState !== 'object') return;
      var expandedList = Array.isArray(interactionState.expandedTargets) ? interactionState.expandedTargets : [];
      var shouldOpen = expandedList.indexOf(targetId) !== -1;
      setExpanded(shouldOpen, { silentProtocol: true, silent: false });
    }

    function updateMeta(patch) {
      if (destroyed || !patch || typeof patch !== 'object') return;
      if ('title' in patch) titleEl.textContent = safeText(patch.title, '');
      if ('summary' in patch) {
        var nextHasSum = patch.summary != null && String(patch.summary).trim() !== '';
        summaryEl.textContent = nextHasSum ? String(patch.summary) : '';
        summaryEl.hidden = !nextHasSum;
      }
      if ('badge' in patch || 'count' in patch) {
        var nextB = patch.badge != null ? String(patch.badge) : (patch.count != null ? String(patch.count) : '');
        badgeEl.textContent = nextB;
        badgeEl.hidden = nextB === '';
      }
      if ('disabled' in patch) {
        disabled = !!patch.disabled;
        headerBtn.disabled = disabled;
        headerBtn.classList.toggle('is-disabled', disabled);
      }
    }

    function destroy() {
      if (destroyed) return;
      destroyed = true;
      try { headerBtn.removeEventListener('click', handleTriggerClick); } catch (_) {}
      clearEmpty();
      if (root.parentNode) root.parentNode.removeChild(root);
    }

    var api = {
      id: id,
      targetId: targetId,
      el: root,
      triggerEl: headerBtn,
      bodyEl: bodyEl,
      isExpanded: function() { return expanded; },
      expand: function(o) { return setExpanded(true, o); },
      collapse: function(o) { return setExpanded(false, o); },
      toggle: toggle,
      setExpanded: setExpanded,
      updateMeta: updateMeta,
      refreshBody: function() {
        bodyEl._hasRenderedLazy = false;
        renderBodyContent();
      },
      syncFromInteractionState: syncFromInteractionState,
      destroy: destroy
    };

    renderBodyContent();
    applyExpandedVisual();
    return api;
  }

  function createCollapsibleList(options) {
    var opts = options && typeof options === 'object' ? options : {};
    var accordion = !!opts.accordion;
    var items = Array.isArray(opts.items) ? opts.items.slice() : [];
    var defaultExpandedSet = Object.create(null);
    if (Array.isArray(opts.defaultExpandedIds)) {
      for (var de = 0; de < opts.defaultExpandedIds.length; de++) {
        defaultExpandedSet[String(opts.defaultExpandedIds[de])] = true;
      }
    }

    var root = document.createElement('div');
    root.className = 'aiw-comp-col-list';
    if (accordion) root.classList.add('is-accordion');
    if (opts.compact) root.classList.add('is-compact');
    if (opts.className) appendSafeClass(root, opts.className);
    applyThemeProps(root, opts);

    var toolbarEl = document.createElement('div');
    toolbarEl.className = 'aiw-comp-col-list-toolbar';
    toolbarEl.hidden = true;
    root.appendChild(toolbarEl);

    var listWrap = document.createElement('div');
    listWrap.className = 'aiw-comp-col-list-items';
    root.appendChild(listWrap);

    var itemCtrls = [];
    var toolbarBtns = [];
    var emptyCtrl = null;
    var destroyed = false;

    function clearItems() {
      for (var i = 0; i < itemCtrls.length; i++) {
        try { itemCtrls[i].destroy(); } catch (_) {}
      }
      itemCtrls = [];
      if (emptyCtrl) {
        emptyCtrl.destroy();
        emptyCtrl = null;
      }
      listWrap.innerHTML = '';
    }

    function clearToolbar() {
      for (var i = 0; i < toolbarBtns.length; i++) {
        try { toolbarBtns[i].destroy(); } catch (_) {}
      }
      toolbarBtns = [];
      toolbarEl.innerHTML = '';
      toolbarEl.hidden = true;
    }

    function getExpandedIds() {
      var out = [];
      for (var i = 0; i < itemCtrls.length; i++) {
        if (itemCtrls[i].isExpanded()) out.push(itemCtrls[i].id);
      }
      return out;
    }

    function notifyListChange(triggerInfo) {
      if (typeof opts.onChange === 'function') {
        try {
          opts.onChange({
            expandedIds: getExpandedIds(),
            trigger: triggerInfo || null
          });
        } catch (_) {}
      }
    }

    function renderItems() {
      if (destroyed) return;
      clearItems();
      clearToolbar();

      if (!items.length) {
        var eOpts = opts.emptyState && typeof opts.emptyState === 'object' ? opts.emptyState : {};
        emptyCtrl = createEmptyState({
          compact: true,
          title: safeText(eOpts.title, '暂无可展开项'),
          description: eOpts.description || ''
        });
        listWrap.appendChild(emptyCtrl.el);
        return;
      }

      if (opts.showToolbar && !accordion) {
        toolbarEl.hidden = false;
        var expandAllBtn = createButton({
          label: safeText(opts.expandAllLabel, '全部展开'),
          variant: 'ghost',
          size: 'sm',
          onClick: function() { expandAll(); }
        });
        var collapseAllBtn = createButton({
          label: safeText(opts.collapseAllLabel, '全部收起'),
          variant: 'ghost',
          size: 'sm',
          onClick: function() { collapseAll(); }
        });
        toolbarEl.appendChild(expandAllBtn.el);
        toolbarEl.appendChild(collapseAllBtn.el);
        toolbarBtns.push(expandAllBtn, collapseAllBtn);
      }

      var hasAppliedFirstAccordionOpen = false;
      for (var i = 0; i < items.length; i++) {
        (function(rawItem, idx) {
          var itemObj = rawItem && typeof rawItem === 'object' ? rawItem : {};
          var itemId = safeText(itemObj.id, 'item_' + idx);
          var wantDefaultOpen = typeof itemObj.defaultExpanded === 'boolean'
            ? itemObj.defaultExpanded
            : !!defaultExpandedSet[itemId];

          if (accordion && wantDefaultOpen) {
            if (hasAppliedFirstAccordionOpen) wantDefaultOpen = false;
            else hasAppliedFirstAccordionOpen = true;
          }

          var ctrl = createCollapsible({
            id: itemId,
            targetId: itemObj.targetId || itemId,
            title: itemObj.title,
            summary: itemObj.summary,
            badge: itemObj.badge,
            count: itemObj.count,
            defaultExpanded: wantDefaultOpen,
            disabled: itemObj.disabled,
            lazy: itemObj.lazy !== undefined ? itemObj.lazy : opts.lazy,
            compact: opts.compact,
            emptyText: itemObj.emptyText || opts.itemEmptyText,
            showEmptyWhenBlank: itemObj.showEmptyWhenBlank,
            bodyText: itemObj.bodyText,
            bodyNode: itemObj.bodyNode,
            renderBody: itemObj.renderBody || (typeof opts.renderItemBody === 'function'
              ? function(bEl, ctx) { return opts.renderItemBody(itemObj, bEl, ctx); }
              : null),
            interactionBinding: itemObj.interactionBinding || opts.interactionBinding,
            onToggle: function(info) {
              if (accordion && info.expanded) {
                for (var k = 0; k < itemCtrls.length; k++) {
                  if (itemCtrls[k] !== ctrl && itemCtrls[k].isExpanded()) {
                    itemCtrls[k].collapse({ silent: true });
                  }
                }
              }
              notifyListChange(info);
            }
          });
          listWrap.appendChild(ctrl.el);
          itemCtrls.push(ctrl);
        })(items[i], i);
      }
    }

    function expandItem(id) {
      for (var i = 0; i < itemCtrls.length; i++) {
        if (itemCtrls[i].id === id) {
          return itemCtrls[i].expand();
        }
      }
      return false;
    }

    function collapseItem(id) {
      for (var i = 0; i < itemCtrls.length; i++) {
        if (itemCtrls[i].id === id) {
          return itemCtrls[i].collapse();
        }
      }
      return false;
    }

    function expandAll() {
      if (destroyed || accordion) return;
      for (var i = 0; i < itemCtrls.length; i++) {
        itemCtrls[i].expand({ silent: true });
      }
      notifyListChange({ action: 'expandAll' });
    }

    function collapseAll() {
      if (destroyed) return;
      for (var i = 0; i < itemCtrls.length; i++) {
        itemCtrls[i].collapse({ silent: true });
      }
      notifyListChange({ action: 'collapseAll' });
    }

    function setItems(nextItems) {
      if (destroyed) return;
      items = Array.isArray(nextItems) ? nextItems.slice() : [];
      renderItems();
    }

    function syncFromInteractionState(interactionState) {
      if (destroyed) return;
      for (var i = 0; i < itemCtrls.length; i++) {
        itemCtrls[i].syncFromInteractionState(interactionState);
      }
    }

    function destroy() {
      if (destroyed) return;
      destroyed = true;
      clearItems();
      clearToolbar();
      if (root.parentNode) root.parentNode.removeChild(root);
    }

    renderItems();

    return {
      el: root,
      getExpandedIds: getExpandedIds,
      getItemCount: function() { return itemCtrls.length; },
      expandItem: expandItem,
      collapseItem: collapseItem,
      expandAll: expandAll,
      collapseAll: collapseAll,
      setItems: setItems,
      syncFromInteractionState: syncFromInteractionState,
      destroy: destroy
    };
  }

  // ===== 5. 宿主安全控制条装配器：将声明式交互描述安全挂载到隔离容器外部宿主 DOM =====
  function mountDeclarativeControls(options) {
    var opts = options && typeof options === 'object' ? options : {};
    var hostEl = opts.container;
    var descriptor = opts.descriptor && typeof opts.descriptor === 'object' ? opts.descriptor : null;
    var binding = opts.interactionBinding || null;
    if (!hostEl || !descriptor) {
      return null;
    }

    var triggers = Array.isArray(descriptor.triggers) ? descriptor.triggers : [];
    var tabIds = Array.isArray(descriptor.tabs) ? descriptor.tabs : [];
    if (triggers.length === 0 && tabIds.length === 0) {
      return null;
    }

    var barEl = document.createElement('div');
    barEl.className = 'aiw-regex-comp-controls';
    applyThemeProps(barEl, opts);

    var widgets = [];
    var buttonByTarget = Object.create(null);
    var tabsCtrl = null;
    var resetBtn = null;
    var destroyed = false;

    if (tabIds.length > 0) {
      var tabConfigs = [];
      for (var ti = 0; ti < tabIds.length; ti++) {
        var tid = tabIds[ti];
        var tMeta = descriptor.tabsMap && descriptor.tabsMap[tid] ? descriptor.tabsMap[tid] : null;
        tabConfigs.push({
          id: tid,
          label: safeText(tMeta && tMeta.label, tid)
        });
      }
      tabsCtrl = createTabs({
        tabs: tabConfigs,
        activeTabId: opts.initialActiveTab || tabIds[0],
        hidePanel: true,
        compact: true,
        variant: 'segment',
        interactionBinding: binding
      });
      barEl.appendChild(tabsCtrl.el);
      widgets.push(tabsCtrl);
    }

    var actionTriggersWrap = document.createElement('div');
    actionTriggersWrap.className = 'aiw-regex-comp-control-btns';
    var addedActionBtns = 0;
    var seenTriggerKeys = Object.create(null);

    for (var i = 0; i < triggers.length; i++) {
      var tr = triggers[i];
      if (!tr || !tr.action) continue;
      if (tr.action === 'select-tab') continue;
      if (tr.action !== 'toggle' && tr.action !== 'open' && tr.action !== 'close' && tr.action !== 'reset') {
        continue;
      }

      var tKey = tr.action + ':' + (tr.target || '');
      if (seenTriggerKeys[tKey]) continue;
      seenTriggerKeys[tKey] = true;

      if (tr.action === 'reset') {
        var rBtn = createButton({
          label: safeText(tr.label, '重置'),
          variant: 'ghost',
          size: 'sm',
          action: 'reset',
          target: null,
          interactionBinding: binding
        });
        actionTriggersWrap.appendChild(rBtn.el);
        widgets.push(rBtn);
        addedActionBtns += 1;
        continue;
      }

      if (!tr.target) continue;
      var btnVariant = tr.action === 'open' ? 'subtle' : (tr.action === 'close' ? 'ghost' : 'default');
      var btnCtrl = createButton({
        label: safeText(tr.label, tr.target),
        variant: btnVariant,
        size: 'sm',
        toggleable: tr.action === 'toggle',
        expanded: tr.action === 'toggle' ? false : null,
        action: tr.action,
        target: tr.target,
        interactionBinding: binding
      });
      actionTriggersWrap.appendChild(btnCtrl.el);
      widgets.push(btnCtrl);
      if (!buttonByTarget[tr.target]) buttonByTarget[tr.target] = [];
      buttonByTarget[tr.target].push({ action: tr.action, ctrl: btnCtrl });
      addedActionBtns += 1;
    }

    if (addedActionBtns > 0 || tabIds.length > 0) {
      var hasExplicitReset = !!seenTriggerKeys['reset:'];
      if (!hasExplicitReset && (addedActionBtns > 0 || tabIds.length > 1)) {
        resetBtn = createButton({
          label: '重置',
          variant: 'ghost',
          size: 'sm',
          action: 'reset',
          target: null,
          interactionBinding: binding
        });
        actionTriggersWrap.appendChild(resetBtn.el);
        widgets.push(resetBtn);
        addedActionBtns += 1;
      }
    }

    if (addedActionBtns > 0) {
      barEl.appendChild(actionTriggersWrap);
    }

    if (barEl.childNodes.length === 0) {
      return null;
    }

    hostEl.appendChild(barEl);

    function syncFromState(interactionState) {
      if (destroyed) return;
      var st = interactionState && typeof interactionState === 'object' ? interactionState : {};
      var expArr = Array.isArray(st.expandedTargets) ? st.expandedTargets : [];
      var targetKeys = Object.keys(buttonByTarget);
      for (var k = 0; k < targetKeys.length; k++) {
        var tk = targetKeys[k];
        var isOpen = expArr.indexOf(tk) !== -1;
        var entries = buttonByTarget[tk];
        for (var j = 0; j < entries.length; j++) {
          var ent = entries[j];
          if (ent.action === 'toggle') {
            ent.ctrl.update({ active: isOpen, expanded: isOpen });
          } else if (ent.action === 'open') {
            ent.ctrl.setActive(isOpen);
          } else if (ent.action === 'close') {
            ent.ctrl.setDisabled(!isOpen);
          }
        }
      }
      if (tabsCtrl) {
        tabsCtrl.syncFromInteractionState(st);
      }
    }

    if (opts.initialState) {
      syncFromState(opts.initialState);
    }

    function destroy() {
      if (destroyed) return;
      destroyed = true;
      for (var w = 0; w < widgets.length; w++) {
        try { widgets[w].destroy(); } catch (_) {}
      }
      widgets = [];
      if (barEl.parentNode) {
        barEl.parentNode.removeChild(barEl);
      }
    }

    return {
      el: barEl,
      syncFromState: syncFromState,
      destroy: destroy
    };
  }

  global.AiWorkspaceRegexComponents = {
    COMPONENT_KIT_VERSION: COMPONENT_KIT_VERSION,
    createButton: createButton,
    createTabs: createTabs,
    createCollapsible: createCollapsible,
    createCollapsibleList: createCollapsibleList,
    createEmptyState: createEmptyState,
    mountDeclarativeControls: mountDeclarativeControls
  };
})(typeof window !== 'undefined' ? window : globalThis);
