// ai-workspace-regex-floating.js — 知屿/织梦通用悬浮球与独立悬浮面板模块（第 10.6.3 阶段）
// 职责：声明式悬浮协议解析、可信宿主悬浮球创建、独立悬浮面板管理、Pointer Events 拖动与边缘吸附、
//       双业务严格隔离、同槽位去重回退、流式/版本联动、安全沙箱隔离内容、完整生命周期清理。
// 严格约束：禁止用户 JS/eval/new Function、禁止放宽 iframe sandbox/CSP、禁止读取真实记忆数据、
//           禁止修改原始消息/AI 上下文、默认正式聊天开关保持双关闭。
(function(global) {
  'use strict';

  var FLOATING_MODULE_VERSION = '10.6.3';
  var PROTOCOL_VERSION = 1;

  var ERROR_CODES = Object.freeze({
    INVALID_SCOPE: 'INVALID_SCOPE',
    INVALID_DECLARATION: 'INVALID_DECLARATION',
    INVALID_APPEARANCE: 'INVALID_APPEARANCE',
    INCOMPLETE_COMPONENT: 'INCOMPLETE_COMPONENT',
    FEATURE_DISABLED: 'FEATURE_DISABLED',
    HOST_CONTAINER_MISSING: 'HOST_CONTAINER_MISSING',
    INSTANCE_NOT_FOUND: 'INSTANCE_NOT_FOUND',
    STALE_INSTANCE: 'STALE_INSTANCE',
    RESOURCE_LIMIT_EXCEEDED: 'RESOURCE_LIMIT_EXCEEDED',
    IFRAME_BUDGET_EXCEEDED: 'IFRAME_BUDGET_EXCEEDED',
    ACTION_NOT_ALLOWED: 'ACTION_NOT_ALLOWED',
    DISPOSED: 'DISPOSED',
    SANITIZE_FAILED: 'SANITIZE_FAILED',
    IFRAME_CREATE_FAILED: 'IFRAME_CREATE_FAILED'
  });

  var FLOATING_LIMITS = Object.freeze({
    MAX_ACTIVE_ENTRIES_PER_WORKSPACE: 4,
    MAX_OPEN_PANELS_PER_WORKSPACE: 1,
    DEFAULT_GLOBAL_IFRAME_BUDGET: 12,
    MAX_TITLE_LEN: 48,
    MAX_ID_LEN: 64,
    MAX_HTML_BYTES: 65536,
    MAX_CSS_BYTES: 32768,
    DRAG_THRESHOLD_PX: 6,
    MIN_VERTICAL_RATIO: 0.08,
    MAX_VERTICAL_RATIO: 0.92,
    DEFAULT_VERTICAL_RATIO: 0.65,
    EDGE_PADDING_PX: 10,
    TOP_SAFE_PX: 12,
    BOTTOM_SAFE_PX: 12
  });

  var ALLOWED_FLOATING_ATTRS = Object.freeze([
    'data-aiw-floating',
    'data-aiw-component-id',
    'data-aiw-title',
    'data-aiw-icon',
    'data-aiw-side',
    'data-aiw-size',
    'data-aiw-color',
    'data-aiw-slot',
    'data-aiw-collapsed'
  ]);

  var ALLOWED_FLOATING_TYPES = Object.freeze({
    panel: true,
    ball: true
  });

  var ALLOWED_SIDES = Object.freeze({
    left: true,
    right: true
  });

  var ALLOWED_SIZES = Object.freeze({
    sm: Object.freeze({ key: 'sm', px: 40, iconPx: 16 }),
    md: Object.freeze({ key: 'md', px: 48, iconPx: 20 }),
    lg: Object.freeze({ key: 'lg', px: 56, iconPx: 22 })
  });

  var ALLOWED_ICON_CLASSES = Object.freeze({
    sparkles: 'fa-solid fa-wand-magic-sparkles',
    heart: 'fa-solid fa-heart',
    star: 'fa-solid fa-star',
    book: 'fa-solid fa-book-open',
    user: 'fa-solid fa-user',
    sliders: 'fa-solid fa-sliders',
    info: 'fa-solid fa-circle-info',
    bell: 'fa-solid fa-bell',
    bookmark: 'fa-solid fa-bookmark',
    compass: 'fa-solid fa-compass',
    message: 'fa-regular fa-comment-dots',
    layers: 'fa-solid fa-layer-group',
    shield: 'fa-solid fa-shield-halved',
    clock: 'fa-regular fa-clock',
    flame: 'fa-solid fa-fire',
    moon: 'fa-solid fa-moon',
    sun: 'fa-solid fa-sun'
  });

  var COLOR_PRESETS = Object.freeze({
    primary: '#7c6fb0',
    purple: '#7c6fb0',
    pink: '#db2777',
    blue: '#3b82f6',
    green: '#10b981',
    amber: '#d97706',
    slate: '#475569'
  });

  var ALLOWED_FLOAT_ACTIONS = Object.freeze({
    open: true,
    close: true,
    toggle: true,
    minimize: true,
    restore: true,
    reset: true,
    'select-tab': true
  });

  var SAFE_ID_RE = /^[a-zA-Z0-9_-]{1,64}$/;
  var SAFE_HEX_RE = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;
  var DANGEROUS_VALUE_RE = /(?:javascript:|vbscript:|data:|expression\s*\(|url\s*\(|<|>|;|\{|\})/i;

  var PREVIEW_CSP = "default-src 'none'; script-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src 'none'; frame-src 'none'; connect-src 'none'; form-action 'none'; base-uri 'none';";

  // ===== 隔离状态存储 =====
  var _seq = 0;
  var _instancesByScope = {
    zhiyu: Object.create(null),
    dream: Object.create(null)
  };
  var _previewInstances = Object.create(null);
  var _slotSourcesByScope = {
    zhiyu: Object.create(null),
    dream: Object.create(null)
  };
  var _positionMemoryByScope = {
    zhiyu: Object.create(null),
    dream: Object.create(null)
  };
  var _globalIframeCounter = null;
  var _hostLayerByContainer = new WeakMap ? new WeakMap() : null;
  var _hostLayerFallback = [];
  var _activeResizeListeners = [];
  var _disposedIdTombstones = Object.create(null);

  function nextFloatingId(scope, isPreview) {
    _seq += 1;
    return (isPreview ? 'aiw_fpv_' : 'aiw_flt_') + String(scope || 'x') + '_' + _seq;
  }

  function normalizeScope(scope) {
    var s = String(scope || '').trim();
    return (s === 'zhiyu' || s === 'dream') ? s : null;
  }

  function sanitizePlainText(val, maxLen) {
    if (val === null || val === undefined) return '';
    var s = String(val)
      .replace(/[\u0000-\u001F\u007F]/g, '')
      .replace(/<[^>]*>/g, '')
      .trim();
    if (maxLen && s.length > maxLen) {
      s = s.slice(0, maxLen);
    }
    return s;
  }

  function validateIdentifier(val, maxLen) {
    if (typeof val !== 'string') return null;
    var s = val.trim();
    if (!s || s.length > (maxLen || FLOATING_LIMITS.MAX_ID_LEN)) return null;
    if (!SAFE_ID_RE.test(s)) return null;
    return s;
  }

  function validateAppearance(raw) {
    var input = raw && typeof raw === 'object' ? raw : {};
    var rejected = [];

    // icon
    var iconKey = 'sparkles';
    if (input.icon !== undefined && input.icon !== null && String(input.icon).trim() !== '') {
      var rawIcon = String(input.icon).trim();
      if (DANGEROUS_VALUE_RE.test(rawIcon) || !ALLOWED_ICON_CLASSES[rawIcon]) {
        rejected.push({ field: 'icon', value: rawIcon, reason: 'ICON_NOT_ALLOWED' });
      } else {
        iconKey = rawIcon;
      }
    }

    // side
    var side = 'right';
    if (input.side !== undefined && input.side !== null && String(input.side).trim() !== '') {
      var rawSide = String(input.side).trim().toLowerCase();
      if (!ALLOWED_SIDES[rawSide]) {
        rejected.push({ field: 'side', value: rawSide, reason: 'INVALID_SIDE' });
      } else {
        side = rawSide;
      }
    }

    // size
    var sizeKey = 'md';
    if (input.size !== undefined && input.size !== null && String(input.size).trim() !== '') {
      var rawSize = String(input.size).trim().toLowerCase();
      if (!ALLOWED_SIZES[rawSize]) {
        rejected.push({ field: 'size', value: rawSize, reason: 'INVALID_SIZE' });
      } else {
        sizeKey = rawSize;
      }
    }

    // color
    var color = COLOR_PRESETS.primary;
    if (input.color !== undefined && input.color !== null && String(input.color).trim() !== '') {
      var rawColor = String(input.color).trim();
      var lowerColor = rawColor.toLowerCase();
      if (DANGEROUS_VALUE_RE.test(rawColor)) {
        rejected.push({ field: 'color', value: rawColor, reason: 'DANGEROUS_COLOR' });
      } else if (COLOR_PRESETS[lowerColor]) {
        color = COLOR_PRESETS[lowerColor];
      } else if (SAFE_HEX_RE.test(rawColor)) {
        color = rawColor;
      } else {
        rejected.push({ field: 'color', value: rawColor, reason: 'INVALID_COLOR' });
      }
    }

    return {
      ok: rejected.length === 0,
      appearance: Object.freeze({
        icon: iconKey,
        iconClass: ALLOWED_ICON_CLASSES[iconKey],
        side: side,
        size: sizeKey,
        sizePx: ALLOWED_SIZES[sizeKey].px,
        iconPx: ALLOWED_SIZES[sizeKey].iconPx,
        color: color
      }),
      rejected: rejected
    };
  }

  function extractAttrMapFromHtmlTag(tagText) {
    var attrs = Object.create(null);
    var re = /([a-zA-Z0-9_-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/g;
    var m;
    while ((m = re.exec(tagText)) !== null) {
      var k = String(m[1] || '').toLowerCase();
      var v = m[2] !== undefined ? m[2] : (m[3] !== undefined ? m[3] : (m[4] || ''));
      attrs[k] = v;
    }
    return attrs;
  }

  function isHtmlTagBalanced(html, tagName) {
    if (!html || !tagName) return false;
    var openRe = new RegExp('<' + tagName + '(?:\\s|>)', 'gi');
    var closeRe = new RegExp('</' + tagName + '\\s*>', 'gi');
    var opens = html.match(openRe) || [];
    var closes = html.match(closeRe) || [];
    return opens.length > 0 && opens.length <= closes.length;
  }

  function parseFloatingDescriptor(inputHtml, opts) {
    var options = opts && typeof opts === 'object' ? opts : {};
    if (options.isComplete === false) {
      return { ok: false, errorCode: ERROR_CODES.INCOMPLETE_COMPONENT, message: '未闭合的流式悬浮组件快照不予注册' };
    }
    if (typeof inputHtml !== 'string' || !inputHtml.trim()) {
      return { ok: false, errorCode: ERROR_CODES.INVALID_DECLARATION, message: '悬浮组件声明为空' };
    }
    if (inputHtml.length > FLOATING_LIMITS.MAX_HTML_BYTES) {
      return { ok: false, errorCode: ERROR_CODES.RESOURCE_LIMIT_EXCEEDED, message: '悬浮组件内容超出大小限制' };
    }

    var openMatch = /<([a-zA-Z][a-zA-Z0-9-]*)\b[^>]*\bdata-aiw-floating\s*=[^>]*>/i.exec(inputHtml);
    if (!openMatch) {
      return { ok: false, errorCode: ERROR_CODES.INVALID_DECLARATION, message: '未检测到合法的 data-aiw-floating 声明' };
    }

    var tagName = openMatch[1].toLowerCase();
    if (tagName === 'script' || tagName === 'style' || tagName === 'iframe' || tagName === 'object' || tagName === 'embed' || tagName === 'svg') {
      return { ok: false, errorCode: ERROR_CODES.INVALID_DECLARATION, message: '悬浮组件宿主标签不被允许: ' + tagName };
    }

    if (!isHtmlTagBalanced(inputHtml, tagName)) {
      return { ok: false, errorCode: ERROR_CODES.INCOMPLETE_COMPONENT, message: '悬浮组件标签未闭合' };
    }

    var attrs = extractAttrMapFromHtmlTag(openMatch[0]);
    var floatingType = String(attrs['data-aiw-floating'] || '').trim().toLowerCase();
    if (!ALLOWED_FLOATING_TYPES[floatingType]) {
      return { ok: false, errorCode: ERROR_CODES.INVALID_DECLARATION, message: '非法 data-aiw-floating 值: ' + floatingType };
    }

    // 拦截内联事件或危险属性
    var attrKeys = Object.keys(attrs);
    var rejectedAttrs = [];
    for (var i = 0; i < attrKeys.length; i++) {
      var ak = attrKeys[i];
      if (/^on[a-z]+/i.test(ak)) {
        return { ok: false, errorCode: ERROR_CODES.INVALID_DECLARATION, message: '禁止内联事件属性: ' + ak };
      }
      if (ak.indexOf('data-aiw-') === 0 && ALLOWED_FLOATING_ATTRS.indexOf(ak) === -1) {
        rejectedAttrs.push({ attr: ak, reason: 'UNKNOWN_DECLARATIVE_ATTR' });
      }
    }

    var componentId = validateIdentifier(attrs['data-aiw-component-id'] || '', FLOATING_LIMITS.MAX_ID_LEN);
    if (!componentId) {
      return { ok: false, errorCode: ERROR_CODES.INVALID_DECLARATION, message: '缺少或非法的 data-aiw-component-id' };
    }

    var slotId = null;
    if (attrs['data-aiw-slot']) {
      slotId = validateIdentifier(attrs['data-aiw-slot'], FLOATING_LIMITS.MAX_ID_LEN);
      if (!slotId) {
        return { ok: false, errorCode: ERROR_CODES.INVALID_DECLARATION, message: '非法的 data-aiw-slot' };
      }
    }

    var title = sanitizePlainText(attrs['data-aiw-title'] || '信息面板', FLOATING_LIMITS.MAX_TITLE_LEN) || '信息面板';
    var appCheck = validateAppearance({
      icon: attrs['data-aiw-icon'],
      side: attrs['data-aiw-side'],
      size: attrs['data-aiw-size'],
      color: attrs['data-aiw-color']
    });

    // 安全提取内部 HTML（不含外层宿主声明标签）
    var innerStart = openMatch.index + openMatch[0].length;
    var closeRe = new RegExp('</' + tagName + '\\s*>', 'gi');
    var lastCloseIdx = -1;
    var cm;
    while ((cm = closeRe.exec(inputHtml)) !== null) {
      lastCloseIdx = cm.index;
    }
    var innerHtml = lastCloseIdx >= innerStart ? inputHtml.slice(innerStart, lastCloseIdx).trim() : '';

    return {
      ok: true,
      descriptor: Object.freeze({
        protocolVersion: PROTOCOL_VERSION,
        floatingType: floatingType,
        componentId: componentId,
        slotId: slotId,
        title: title,
        appearance: appCheck.appearance,
        appearanceValid: appCheck.ok,
        rejectedAppearance: appCheck.rejected,
        rejectedAttrs: rejectedAttrs,
        // 安全铁律：AI 输出和声明默认不得自动弹出面板
        defaultCollapsed: true,
        innerHtml: innerHtml
      })
    };
  }

  function sanitizeCssBasic(cssText) {
    if (typeof cssText !== 'string' || !cssText.trim()) return '';
    if (cssText.length > FLOATING_LIMITS.MAX_CSS_BYTES) {
      return '';
    }
    var cleaned = cssText
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/@import[^;]*;?/gi, '')
      .replace(/expression\s*\([^)]*\)/gi, '')
      .replace(/javascript\s*:/gi, '')
      .replace(/url\s*\(\s*(?!['"]?data:image\/)[^)]*\)/gi, 'none');
    return cleaned.trim();
  }

  function sanitizeInnerHtml(rawHtml) {
    var html = typeof rawHtml === 'string' ? rawHtml : '';
    if (!html) return { ok: true, html: '' };
    if (html.length > FLOATING_LIMITS.MAX_HTML_BYTES) {
      return { ok: false, errorCode: ERROR_CODES.RESOURCE_LIMIT_EXCEEDED, html: '' };
    }

    try {
      var purified = html;
      if (global.DOMPurify && typeof global.DOMPurify.sanitize === 'function') {
        purified = String(global.DOMPurify.sanitize(html, {
          USE_PROFILES: { html: true },
          FORBID_TAGS: ['script', 'iframe', 'object', 'embed', 'svg', 'math', 'form', 'input', 'textarea', 'select', 'base', 'link', 'meta', 'style'],
          FORBID_ATTR: ['onerror', 'onload', 'onclick', 'onmouseover', 'onfocus', 'onblur', 'onchange', 'onsubmit', 'formaction']
        }));
      } else {
        // 离线无 DOMPurify 时的严格降级剥离（测试/降级保护）
        purified = purified
          .replace(/<script[\s\S]*?<\/script>/gi, '')
          .replace(/<iframe[\s\S]*?<\/iframe>/gi, '')
          .replace(/<style[\s\S]*?<\/style>/gi, '')
          .replace(/<svg[\s\S]*?<\/svg>/gi, '')
          .replace(/<object[\s\S]*?<\/object>/gi, '')
          .replace(/<embed[^>]*>/gi, '')
          .replace(/\s+on[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
          .replace(/(href|src)\s*=\s*(?:"\s*javascript:[^"]*"|'\s*javascript:[^']*'|javascript:[^\s>]+)/gi, '$1=""');
      }

      // 二次复核：阻断残留 script / javascript: / event handlers
      if (/<script\b/i.test(purified) || /\bon[a-z]+\s*=/i.test(purified) || /javascript\s*:/i.test(purified)) {
        return { ok: false, errorCode: ERROR_CODES.SANITIZE_FAILED, html: '' };
      }
      return { ok: true, html: purified };
    } catch (_) {
      return { ok: false, errorCode: ERROR_CODES.SANITIZE_FAILED, html: '' };
    }
  }

  function buildIsolatedSrcDoc(sanitizedHtml, cssText, isDark) {
    var safeCss = sanitizeCssBasic(cssText || '');
    var bg = isDark ? '#18181b' : '#ffffff';
    var fg = isDark ? '#f4f4f5' : '#1f2328';
    var muted = isDark ? '#a1a1aa' : '#6b7280';
    var border = isDark ? 'rgba(255,255,255,0.1)' : 'rgba(15,23,42,0.08)';
    return (
      '<!DOCTYPE html><html lang="zh-CN"><head><meta charset="utf-8">' +
      '<meta http-equiv="Content-Security-Policy" content="' + PREVIEW_CSP + '">' +
      '<style>' +
        '*,*::before,*::after{box-sizing:border-box;}' +
        'html,body{margin:0;padding:12px;font-family:-apple-system,BlinkMacSystemFont,"PingFang SC","Microsoft YaHei",sans-serif;' +
        'font-size:13.5px;line-height:1.55;background:' + bg + ';color:' + fg + ';overflow-x:hidden;word-break:break-word;}' +
        'a{color:#7c6fb0;pointer-events:none;text-decoration:none;}' +
        'hr{border:none;border-top:1px solid ' + border + ';margin:10px 0;}' +
        '.status-content,.aiw-fp-muted{color:' + muted + ';}' +
        safeCss +
      '</style></head><body>' +
      sanitizedHtml +
      '</body></html>'
    );
  }

  function isScopeChatEnabled(scope) {
    var renderer = global.AiWorkspaceRegexRenderer;
    if (!renderer) return false;
    if (typeof renderer.isChatRegexEnabled === 'function') {
      return Boolean(renderer.isChatRegexEnabled(scope));
    }
    if (typeof renderer.getChatRegexFlags === 'function') {
      var flags = renderer.getChatRegexFlags();
      return Boolean(flags && flags[scope]);
    }
    return false;
  }

  function getRegistryFor(scope, isPreview) {
    if (isPreview) return _previewInstances;
    var s = normalizeScope(scope);
    return s ? _instancesByScope[s] : null;
  }

  function getActiveCountInWorkspace(registry, hostContainer, conversationId) {
    var count = 0;
    var keys = Object.keys(registry);
    for (var i = 0; i < keys.length; i++) {
      var r = registry[keys[i]];
      if (!r || r.disposed) continue;
      if (hostContainer && r.hostContainer !== hostContainer) continue;
      if (conversationId && r.identity.conversationId !== conversationId) continue;
      count += 1;
    }
    return count;
  }

  function countTotalIframes() {
    if (typeof _globalIframeCounter === 'function') {
      try { return Number(_globalIframeCounter()) || 0; } catch (_) {}
    }
    var total = 0;
    var scopes = ['zhiyu', 'dream'];
    for (var si = 0; si < scopes.length; si++) {
      var reg = _instancesByScope[scopes[si]];
      var ks = Object.keys(reg);
      for (var i = 0; i < ks.length; i++) {
        if (reg[ks[i]] && !reg[ks[i]].disposed && reg[ks[i]].iframeEl) total += 1;
      }
    }
    var pks = Object.keys(_previewInstances);
    for (var j = 0; j < pks.length; j++) {
      if (_previewInstances[pks[j]] && !_previewInstances[pks[j]].disposed && _previewInstances[pks[j]].iframeEl) total += 1;
    }
    return total;
  }

  function clampRatio(r) {
    var n = Number(r);
    if (!Number.isFinite(n)) return FLOATING_LIMITS.DEFAULT_VERTICAL_RATIO;
    if (n < FLOATING_LIMITS.MIN_VERTICAL_RATIO) return FLOATING_LIMITS.MIN_VERTICAL_RATIO;
    if (n > FLOATING_LIMITS.MAX_VERTICAL_RATIO) return FLOATING_LIMITS.MAX_VERTICAL_RATIO;
    return Math.round(n * 1000) / 1000;
  }

  function getOrCreatePositionState(scope, key, defaultSide, isPreview) {
    if (!isPreview && scope && _positionMemoryByScope[scope] && _positionMemoryByScope[scope][key]) {
      return _positionMemoryByScope[scope][key];
    }
    var init = {
      side: ALLOWED_SIDES[defaultSide] ? defaultSide : 'right',
      verticalRatio: FLOATING_LIMITS.DEFAULT_VERTICAL_RATIO,
      panelOpen: false,
      minimized: false
    };
    if (!isPreview && scope && _positionMemoryByScope[scope]) {
      _positionMemoryByScope[scope][key] = init;
    }
    return init;
  }

  function getPositionKey(identity, slotId) {
    var cid = String(identity.conversationId || 'default');
    return cid + '::' + String(slotId || identity.componentId || identity.componentInstanceId);
  }

  function getOrCreateHostLayer(hostContainer, scope, isPreview) {
    if (!hostContainer || typeof hostContainer.appendChild !== 'function') return null;
    if (_hostLayerByContainer && _hostLayerByContainer.has(hostContainer)) {
      var existing = _hostLayerByContainer.get(hostContainer);
      if (existing && existing.parentNode === hostContainer) return existing;
    } else {
      for (var i = 0; i < _hostLayerFallback.length; i++) {
        if (_hostLayerFallback[i].container === hostContainer && _hostLayerFallback[i].layer.parentNode === hostContainer) {
          return _hostLayerFallback[i].layer;
        }
      }
    }
    if (typeof document === 'undefined' || typeof document.createElement !== 'function') return null;
    var layer = document.createElement('div');
    layer.className = 'aiw-float-layer' + (isPreview ? ' is-preview' : '');
    layer.setAttribute('data-aiw-float-scope', String(scope || (isPreview ? 'preview' : '')));
    layer.setAttribute('data-aiw-float-layer', 'true');
    hostContainer.appendChild(layer);
    if (_hostLayerByContainer) {
      _hostLayerByContainer.set(hostContainer, layer);
    } else {
      _hostLayerFallback.push({ container: hostContainer, layer: layer });
    }
    return layer;
  }

  function getWorkspaceBounds(hostContainer) {
    var rect = (hostContainer && typeof hostContainer.getBoundingClientRect === 'function')
      ? hostContainer.getBoundingClientRect()
      : { left: 0, top: 0, width: 390, height: 640 };
    var w = Number(rect.width) || 390;
    var h = Number(rect.height) || 640;
    var vv = (global.visualViewport) ? global.visualViewport : null;
    var kbInset = 0;
    if (vv && typeof vv.height === 'number' && typeof global.innerHeight === 'number') {
      kbInset = Math.max(0, global.innerHeight - vv.height - (vv.offsetTop || 0));
    }
    return {
      left: Number(rect.left) || 0,
      top: Number(rect.top) || 0,
      width: w,
      height: Math.max(180, h - kbInset),
      keyboardInset: kbInset
    };
  }

  function applyBallGeometry(rec) {
    if (!rec || rec.disposed || !rec.ballEl) return;
    var bounds = getWorkspaceBounds(rec.hostContainer);
    var sizePx = rec.descriptor.appearance.sizePx;
    var topMin = FLOATING_LIMITS.TOP_SAFE_PX;
    var topMax = Math.max(topMin, bounds.height - sizePx - FLOATING_LIMITS.BOTTOM_SAFE_PX);

    // 同一侧多个悬浮球错开排列避免重叠
    var reg = getRegistryFor(rec.identity.scope, rec.isPreview);
    var sameSideIdx = 0;
    if (reg) {
      var ks = Object.keys(reg);
      for (var i = 0; i < ks.length; i++) {
        var other = reg[ks[i]];
        if (!other || other.disposed || other.hostContainer !== rec.hostContainer) continue;
        if (other.floatingId === rec.floatingId) break;
        if (other.state.side === rec.state.side && !other.hiddenBySlot) {
          sameSideIdx += 1;
        }
      }
    }

    var rawTop = bounds.height * rec.state.verticalRatio - sizePx / 2 - sameSideIdx * (sizePx + 10);
    var clampedTop = Math.max(topMin, Math.min(topMax, Math.round(rawTop)));

    rec.ballEl.style.width = sizePx + 'px';
    rec.ballEl.style.height = sizePx + 'px';
    rec.ballEl.style.backgroundColor = rec.descriptor.appearance.color;
    rec.ballEl.style.top = clampedTop + 'px';
    if (rec.state.side === 'left') {
      rec.ballEl.style.left = FLOATING_LIMITS.EDGE_PADDING_PX + 'px';
      rec.ballEl.style.right = 'auto';
    } else {
      rec.ballEl.style.right = FLOATING_LIMITS.EDGE_PADDING_PX + 'px';
      rec.ballEl.style.left = 'auto';
    }
    rec.ballEl.setAttribute('data-side', rec.state.side);
  }

  function createOrUpdateIframe(rec) {
    if (!rec || rec.disposed || !rec.panelBodyEl) return;
    if (!rec.iframeEl) {
      if (countTotalIframes() >= FLOATING_LIMITS.DEFAULT_GLOBAL_IFRAME_BUDGET) {
        return { ok: false, errorCode: ERROR_CODES.IFRAME_BUDGET_EXCEEDED };
      }
      try {
        var iframe = document.createElement('iframe');
        iframe.className = 'aiw-float-iframe';
        iframe.setAttribute('sandbox', '');
        iframe.setAttribute('referrerpolicy', 'no-referrer');
        iframe.setAttribute('title', rec.descriptor.title + '内容');
        iframe.setAttribute('aria-label', rec.descriptor.title + '内容');
        rec.panelBodyEl.appendChild(iframe);
        rec.iframeEl = iframe;
      } catch (_) {
        return { ok: false, errorCode: ERROR_CODES.IFRAME_CREATE_FAILED };
      }
    }
    var srcdoc = buildIsolatedSrcDoc(rec.sanitizedHtml, rec.styleCss, rec.isDark);
    rec.iframeEl.setAttribute('srcdoc', srcdoc);
    rec.iframeEl.srcdoc = srcdoc;
    return { ok: true };
  }

  function releaseIframe(rec) {
    if (!rec || !rec.iframeEl) return;
    if (rec.iframeEl.parentNode) {
      try { rec.iframeEl.parentNode.removeChild(rec.iframeEl); } catch (_) {}
    }
    rec.iframeEl = null;
  }

  function closeOtherOpenPanels(rec) {
    var reg = getRegistryFor(rec.identity.scope, rec.isPreview);
    if (!reg) return;
    var ks = Object.keys(reg);
    for (var i = 0; i < ks.length; i++) {
      var other = reg[ks[i]];
      if (!other || other.disposed || other.floatingId === rec.floatingId) continue;
      if (other.hostContainer === rec.hostContainer && other.state.panelOpen) {
        other.state.panelOpen = false;
        other.state.minimized = false;
        syncPanelDom(other, false);
      }
    }
  }

  function syncPanelDom(rec, focusBallOnClose) {
    if (!rec || rec.disposed) return;
    var isOpen = Boolean(rec.state.panelOpen && !rec.state.minimized);
    if (rec.ballEl) {
      rec.ballEl.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
      rec.ballEl.classList.toggle('is-open', isOpen);
      rec.ballEl.classList.toggle('is-minimized', Boolean(rec.state.minimized));
    }
    if (!rec.panelEl) return;
    if (isOpen) {
      rec.panelEl.hidden = false;
      rec.panelEl.classList.add('is-open');
      rec.panelEl.setAttribute('data-side', rec.state.side);
      createOrUpdateIframe(rec);
    } else {
      rec.panelEl.hidden = true;
      rec.panelEl.classList.remove('is-open');
      releaseIframe(rec);
      if (focusBallOnClose && rec.ballEl && typeof rec.ballEl.focus === 'function') {
        try { rec.ballEl.focus(); } catch (_) {}
      }
    }
  }

  function mountHostDom(rec) {
    if (typeof document === 'undefined' || typeof document.createElement !== 'function') return;
    var layer = getOrCreateHostLayer(rec.hostContainer, rec.identity.scope, rec.isPreview);
    if (!layer) return;
    rec.layerEl = layer;

    // 1. 可信宿主悬浮球
    var ball = document.createElement('button');
    ball.type = 'button';
    ball.className = 'aiw-float-ball is-size-' + rec.descriptor.appearance.size;
    ball.setAttribute('data-aiw-floating-id', rec.floatingId);
    ball.setAttribute('data-aiw-component-id', rec.descriptor.componentId);
    ball.setAttribute('aria-label', rec.descriptor.title);
    ball.setAttribute('aria-expanded', 'false');
    ball.setAttribute('title', rec.descriptor.title);

    var icon = document.createElement('i');
    icon.className = rec.descriptor.appearance.iconClass;
    icon.setAttribute('aria-hidden', 'true');
    icon.style.fontSize = rec.descriptor.appearance.iconPx + 'px';
    ball.appendChild(icon);

    layer.appendChild(ball);
    rec.ballEl = ball;

    // 2. 独立悬浮面板
    var panel = document.createElement('section');
    panel.className = 'aiw-float-panel' + (rec.isPreview ? ' is-preview' : '');
    panel.hidden = true;
    panel.setAttribute('role', 'region');
    panel.setAttribute('aria-label', rec.descriptor.title);
    panel.setAttribute('data-aiw-floating-panel', rec.floatingId);
    panel.setAttribute('data-side', rec.state.side);

    var head = document.createElement('div');
    head.className = 'aiw-float-panel-head';

    var headLeft = document.createElement('div');
    headLeft.className = 'aiw-float-panel-head-left';

    var headIcon = document.createElement('span');
    headIcon.className = 'aiw-float-panel-icon';
    headIcon.style.color = rec.descriptor.appearance.color;
    var hI = document.createElement('i');
    hI.className = rec.descriptor.appearance.iconClass;
    hI.setAttribute('aria-hidden', 'true');
    headIcon.appendChild(hI);

    var headTitle = document.createElement('div');
    headTitle.className = 'aiw-float-panel-title';
    headTitle.textContent = rec.descriptor.title;

    headLeft.appendChild(headIcon);
    headLeft.appendChild(headTitle);

    var headActions = document.createElement('div');
    headActions.className = 'aiw-float-panel-actions';

    var minBtn = document.createElement('button');
    minBtn.type = 'button';
    minBtn.className = 'aiw-float-panel-ctrl';
    minBtn.setAttribute('aria-label', '最小化');
    minBtn.setAttribute('title', '最小化');
    minBtn.textContent = '−';

    var closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'aiw-float-panel-ctrl';
    closeBtn.setAttribute('aria-label', '关闭');
    closeBtn.setAttribute('title', '关闭');
    closeBtn.textContent = '×';

    headActions.appendChild(minBtn);
    headActions.appendChild(closeBtn);
    head.appendChild(headLeft);
    head.appendChild(headActions);

    var body = document.createElement('div');
    body.className = 'aiw-float-panel-body';

    panel.appendChild(head);
    panel.appendChild(body);
    layer.appendChild(panel);

    rec.panelEl = panel;
    rec.panelBodyEl = body;
    rec.panelTitleEl = headTitle;

    // 绑定最小化 / 关闭按钮
    var onMinClick = function() { performFloatingAction(rec, 'minimize'); };
    var onCloseClick = function() { performFloatingAction(rec, 'close', { focusBall: true }); };
    minBtn.addEventListener('click', onMinClick);
    closeBtn.addEventListener('click', onCloseClick);

    // 绑定 Escape 关闭当前面板
    var onKeyDown = function(e) {
      if (!rec.disposed && e && e.key === 'Escape' && rec.state.panelOpen && !rec.state.minimized) {
        performFloatingAction(rec, 'close', { focusBall: true });
      }
    };
    if (typeof document.addEventListener === 'function') {
      document.addEventListener('keydown', onKeyDown);
    }

    // 绑定 Pointer Events 拖动与点击区分
    var drag = {
      active: false,
      moved: false,
      pointerId: null,
      startX: 0,
      startY: 0,
      startTop: 0
    };
    rec.dragState = drag;

    var releaseDrag = function(e, snapEdge) {
      if (!drag.active) return;
      if (e && drag.pointerId !== null && e.pointerId !== undefined && e.pointerId !== drag.pointerId) return;
      if (drag.pointerId !== null && ball.releasePointerCapture) {
        try { ball.releasePointerCapture(drag.pointerId); } catch (_) {}
      }
      var wasMoved = drag.moved;
      drag.active = false;
      drag.moved = false;
      drag.pointerId = null;
      ball.classList.remove('is-dragging');

      if (snapEdge && wasMoved && e) {
        var bounds = getWorkspaceBounds(rec.hostContainer);
        var relX = (Number(e.clientX) || 0) - bounds.left;
        rec.state.side = relX < bounds.width / 2 ? 'left' : 'right';
        var topNow = parseFloat(ball.style.top) || (bounds.height * rec.state.verticalRatio);
        rec.state.verticalRatio = clampRatio((topNow + rec.descriptor.appearance.sizePx / 2) / bounds.height);
        applyBallGeometry(rec);
        if (rec.state.panelOpen) syncPanelDom(rec, false);
      }
    };

    var onPointerDown = function(e) {
      if (rec.disposed || !e) return;
      drag.active = true;
      drag.moved = false;
      drag.pointerId = e.pointerId !== undefined ? e.pointerId : null;
      drag.startX = Number(e.clientX) || 0;
      drag.startY = Number(e.clientY) || 0;
      drag.startTop = parseFloat(ball.style.top) || (getWorkspaceBounds(rec.hostContainer).height * rec.state.verticalRatio);
      if (drag.pointerId !== null && ball.setPointerCapture) {
        try { ball.setPointerCapture(drag.pointerId); } catch (_) {}
      }
    };

    var onPointerMove = function(e) {
      if (!drag.active || rec.disposed || !e) return;
      if (drag.pointerId !== null && e.pointerId !== undefined && e.pointerId !== drag.pointerId) return;
      var dx = (Number(e.clientX) || 0) - drag.startX;
      var dy = (Number(e.clientY) || 0) - drag.startY;
      if (!drag.moved && Math.hypot(dx, dy) >= FLOATING_LIMITS.DRAG_THRESHOLD_PX) {
        drag.moved = true;
        ball.classList.add('is-dragging');
      }
      if (drag.moved) {
        var bounds = getWorkspaceBounds(rec.hostContainer);
        var sizePx = rec.descriptor.appearance.sizePx;
        var nextTop = Math.max(
          FLOATING_LIMITS.TOP_SAFE_PX,
          Math.min(bounds.height - sizePx - FLOATING_LIMITS.BOTTOM_SAFE_PX, Math.round(drag.startTop + dy))
        );
        var relX = (Number(e.clientX) || 0) - bounds.left - sizePx / 2;
        var nextLeft = Math.max(
          FLOATING_LIMITS.EDGE_PADDING_PX,
          Math.min(bounds.width - sizePx - FLOATING_LIMITS.EDGE_PADDING_PX, Math.round(relX))
        );
        ball.style.top = nextTop + 'px';
        ball.style.left = nextLeft + 'px';
        ball.style.right = 'auto';
        if (typeof e.preventDefault === 'function') e.preventDefault();
      }
    };

    var onPointerUp = function(e) {
      var wasMoved = drag.moved;
      releaseDrag(e, true);
      if (!wasMoved) {
        rec._suppressNextClick = true;
        performFloatingAction(rec, 'toggle');
        setTimeout(function() { if (rec) rec._suppressNextClick = false; }, 40);
      }
    };

    var onPointerCancel = function(e) {
      releaseDrag(e, false);
      applyBallGeometry(rec);
    };

    var onClick = function() {
      if (rec._suppressNextClick) {
        rec._suppressNextClick = false;
        return;
      }
      if (!drag.moved) {
        performFloatingAction(rec, 'toggle');
      }
    };

    ball.addEventListener('pointerdown', onPointerDown);
    ball.addEventListener('pointermove', onPointerMove);
    ball.addEventListener('pointerup', onPointerUp);
    ball.addEventListener('pointercancel', onPointerCancel);
    ball.addEventListener('click', onClick);

    var onResize = function() {
      if (!rec.disposed) {
        applyBallGeometry(rec);
        if (rec.state.panelOpen) syncPanelDom(rec, false);
      }
    };
    if (typeof global.addEventListener === 'function') {
      global.addEventListener('resize', onResize);
      global.addEventListener('orientationchange', onResize);
      _activeResizeListeners.push(onResize);
    }

    rec._cleanup = function() {
      releaseDrag(null, false);
      try { minBtn.removeEventListener('click', onMinClick); } catch (_) {}
      try { closeBtn.removeEventListener('click', onCloseClick); } catch (_) {}
      try { ball.removeEventListener('pointerdown', onPointerDown); } catch (_) {}
      try { ball.removeEventListener('pointermove', onPointerMove); } catch (_) {}
      try { ball.removeEventListener('pointerup', onPointerUp); } catch (_) {}
      try { ball.removeEventListener('pointercancel', onPointerCancel); } catch (_) {}
      try { ball.removeEventListener('click', onClick); } catch (_) {}
      if (typeof document.removeEventListener === 'function') {
        try { document.removeEventListener('keydown', onKeyDown); } catch (_) {}
      }
      if (typeof global.removeEventListener === 'function') {
        try { global.removeEventListener('resize', onResize); } catch (_) {}
        try { global.removeEventListener('orientationchange', onResize); } catch (_) {}
      }
      var rIdx = _activeResizeListeners.indexOf(onResize);
      if (rIdx !== -1) _activeResizeListeners.splice(rIdx, 1);
      releaseIframe(rec);
      if (panel.parentNode) { try { panel.parentNode.removeChild(panel); } catch (_) {} }
      if (ball.parentNode) { try { ball.parentNode.removeChild(ball); } catch (_) {} }
    };

    applyBallGeometry(rec);
    syncPanelDom(rec, false);
  }

  function performFloatingAction(rec, action, options) {
    if (!rec || rec.disposed) {
      return { ok: false, errorCode: ERROR_CODES.INSTANCE_NOT_FOUND };
    }
    var opts = options && typeof options === 'object' ? options : {};
    if (!ALLOWED_FLOAT_ACTIONS[action]) {
      return { ok: false, errorCode: ERROR_CODES.ACTION_NOT_ALLOWED };
    }

    if (action === 'open') {
      closeOtherOpenPanels(rec);
      rec.state.panelOpen = true;
      rec.state.minimized = false;
    } else if (action === 'close') {
      rec.state.panelOpen = false;
      rec.state.minimized = false;
    } else if (action === 'toggle') {
      if (rec.state.panelOpen && !rec.state.minimized) {
        rec.state.panelOpen = false;
        rec.state.minimized = false;
      } else {
        closeOtherOpenPanels(rec);
        rec.state.panelOpen = true;
        rec.state.minimized = false;
      }
    } else if (action === 'minimize') {
      if (rec.state.panelOpen) {
        rec.state.minimized = true;
      }
    } else if (action === 'restore') {
      closeOtherOpenPanels(rec);
      rec.state.panelOpen = true;
      rec.state.minimized = false;
    } else if (action === 'reset') {
      rec.state.panelOpen = false;
      rec.state.minimized = false;
      rec.state.side = rec.descriptor.appearance.side;
      rec.state.verticalRatio = FLOATING_LIMITS.DEFAULT_VERTICAL_RATIO;
      applyBallGeometry(rec);
    }

    syncPanelDom(rec, Boolean(opts.focusBall));
    return {
      ok: true,
      floatingId: rec.floatingId,
      state: Object.freeze({
        side: rec.state.side,
        verticalRatio: rec.state.verticalRatio,
        panelOpen: Boolean(rec.state.panelOpen),
        minimized: Boolean(rec.state.minimized)
      })
    };
  }

  function resolveSlotKey(scope, conversationId, slotId) {
    return String(scope) + '::' + String(conversationId || 'default') + '::' + String(slotId);
  }

  function applySlotWinner(scope, conversationId, slotId) {
    var slotKey = resolveSlotKey(scope, conversationId, slotId);
    var sources = _slotSourcesByScope[scope] && _slotSourcesByScope[scope][slotKey];
    if (!sources || sources.length === 0) return;

    // 选出消息顺序最新的有效来源
    var winner = sources[0];
    for (var i = 1; i < sources.length; i++) {
      var cand = sources[i];
      if ((cand.messageOrder || 0) >= (winner.messageOrder || 0)) {
        winner = cand;
      }
    }

    var reg = _instancesByScope[scope];
    for (var j = 0; j < sources.length; j++) {
      var rec = reg[sources[j].floatingId];
      if (!rec || rec.disposed) continue;
      var isWinner = rec.floatingId === winner.floatingId;
      rec.hiddenBySlot = !isWinner;
      if (rec.ballEl) rec.ballEl.hidden = !isWinner;
      if (!isWinner && rec.state.panelOpen) {
        rec.state.panelOpen = false;
        rec.state.minimized = false;
        syncPanelDom(rec, false);
      }
    }
  }

  function registerFloatingComponent(params) {
    var p = params && typeof params === 'object' ? params : {};
    var isPreview = Boolean(p.isPreview);
    var scope = normalizeScope(p.scope);

    if (!isPreview && !scope) {
      return { ok: false, errorCode: ERROR_CODES.INVALID_SCOPE, message: '非法的业务作用域 scope' };
    }
    if (!isPreview && !p.bypassSwitchCheck && !isScopeChatEnabled(scope)) {
      return { ok: false, errorCode: ERROR_CODES.FEATURE_DISABLED, message: '当前业务正式聊天正则开关已关闭' };
    }

    var hostContainer = p.hostContainer || null;
    if (!hostContainer) {
      return { ok: false, errorCode: ERROR_CODES.HOST_CONTAINER_MISSING, message: '缺少可信宿主工作区容器' };
    }

    var parsed = p.descriptor
      ? { ok: true, descriptor: p.descriptor }
      : parseFloatingDescriptor(p.html, { isComplete: p.isComplete !== false });
    if (!parsed.ok) {
      return { ok: false, errorCode: parsed.errorCode, message: parsed.message };
    }

    var desc = parsed.descriptor;
    var sanitized = sanitizeInnerHtml(desc.innerHtml);
    if (!sanitized.ok) {
      return { ok: false, errorCode: sanitized.errorCode, message: '内容安全净化失败' };
    }

    var reg = getRegistryFor(scope, isPreview);
    if (!reg) {
      return { ok: false, errorCode: ERROR_CODES.INVALID_SCOPE, message: '注册表不可用' };
    }

    var identity = {
      scope: isPreview ? (scope || 'preview') : scope,
      contextId: String(p.contextId || (isPreview ? 'preview' : 'default')),
      contextToken: String(p.contextToken || 'tok_0'),
      conversationId: String(p.conversationId || (isPreview ? 'preview_conv' : 'default_conv')),
      messageId: String(p.messageId || 'msg_0'),
      messageRevision: Number(p.messageRevision) || 1,
      componentInstanceId: String(p.componentInstanceId || desc.componentId),
      componentGeneration: Number(p.componentGeneration) || 1,
      ruleEpoch: Number(p.ruleEpoch) || 1,
      styleRevision: Number(p.styleRevision) || 1
    };

    // 检查是否同一实例重复渲染（更新而非重复创建）
    var existing = null;
    var keys = Object.keys(reg);
    for (var i = 0; i < keys.length; i++) {
      var cand = reg[keys[i]];
      if (
        cand && !cand.disposed &&
        cand.identity.componentInstanceId === identity.componentInstanceId &&
        cand.identity.conversationId === identity.conversationId &&
        cand.hostContainer === hostContainer
      ) {
        existing = cand;
        break;
      }
    }

    if (existing) {
      // 拒绝陈旧代次更新
      if (identity.componentGeneration < existing.identity.componentGeneration || identity.ruleEpoch < existing.identity.ruleEpoch) {
        return { ok: false, errorCode: ERROR_CODES.STALE_INSTANCE, message: '拒绝旧代次或旧 ruleEpoch 更新' };
      }
      existing.identity = identity;
      existing.descriptor = desc;
      existing.sanitizedHtml = sanitized.html;
      existing.styleCss = sanitizeCssBasic(p.globalCss || '');
      existing.isDark = Boolean(p.isDark);
      if (existing.panelTitleEl) existing.panelTitleEl.textContent = desc.title;
      // 更新内容不自动打开面板、不重置位置
      if (existing.state.panelOpen && !existing.state.minimized) {
        createOrUpdateIframe(existing);
      }
      return {
        ok: true,
        updated: true,
        floatingId: existing.floatingId,
        descriptor: desc,
        state: Object.freeze({
          side: existing.state.side,
          verticalRatio: existing.state.verticalRatio,
          panelOpen: Boolean(existing.state.panelOpen),
          minimized: Boolean(existing.state.minimized)
        })
      };
    }

    // 保留命名空间保护：用户正则不得使用 system_ 前缀槽位或覆盖系统组件
    var isSystemComp = Boolean(p.isSystem);
    if (!isSystemComp && desc.slotId && desc.slotId.indexOf('system_') === 0) {
      return {
        ok: false,
        errorCode: ERROR_CODES.ACTION_NOT_ALLOWED,
        message: 'system_ 为系统内置保留命名空间，用户正则不可使用'
      };
    }

    // 数量预算检查（系统组件使用独立配额，不被用户悬浮入口挤占）
    var activeCount = 0;
    var rk = Object.keys(reg);
    for (var ri = 0; ri < rk.length; ri++) {
      var rr = reg[rk[ri]];
      if (!rr || rr.disposed || rr.isSystem) continue;
      if (hostContainer && rr.hostContainer !== hostContainer) continue;
      if (!isPreview && identity.conversationId && rr.identity.conversationId !== identity.conversationId) continue;
      activeCount += 1;
    }
    if (!isSystemComp && !desc.slotId && activeCount >= FLOATING_LIMITS.MAX_ACTIVE_ENTRIES_PER_WORKSPACE) {
      return {
        ok: false,
        errorCode: ERROR_CODES.RESOURCE_LIMIT_EXCEEDED,
        fallbackMode: 'static',
        message: '当前工作区活动悬浮入口已达上限 (' + FLOATING_LIMITS.MAX_ACTIVE_ENTRIES_PER_WORKSPACE + ')'
      };
    }

    var floatingId = nextFloatingId(identity.scope, isPreview);
    var posKey = getPositionKey(identity, desc.slotId);
    var posState = getOrCreatePositionState(isPreview ? null : scope, posKey, desc.appearance.side, isPreview);
    // 安全铁律：注册时默认关闭面板
    posState.panelOpen = false;
    posState.minimized = false;

    var rec = {
      floatingId: floatingId,
      isPreview: isPreview,
      isSystem: isSystemComp,
      identity: identity,
      descriptor: desc,
      sanitizedHtml: sanitized.html,
      styleCss: sanitizeCssBasic(p.globalCss || ''),
      isDark: Boolean(p.isDark),
      hostContainer: hostContainer,
      layerEl: null,
      ballEl: null,
      panelEl: null,
      panelBodyEl: null,
      panelTitleEl: null,
      iframeEl: null,
      dragState: null,
      hiddenBySlot: false,
      state: posState,
      messageOrder: Number(p.messageOrder) || _seq,
      disposed: false,
      _cleanup: null
    };

    reg[floatingId] = rec;
    mountHostDom(rec);

    if (!isPreview && desc.slotId) {
      var slotKey = resolveSlotKey(scope, identity.conversationId, desc.slotId);
      if (!_slotSourcesByScope[scope][slotKey]) _slotSourcesByScope[scope][slotKey] = [];
      _slotSourcesByScope[scope][slotKey].push({
        floatingId: floatingId,
        messageId: identity.messageId,
        messageOrder: rec.messageOrder
      });
      applySlotWinner(scope, identity.conversationId, desc.slotId);
    }

    return {
      ok: true,
      updated: false,
      floatingId: floatingId,
      descriptor: desc,
      state: Object.freeze({
        side: rec.state.side,
        verticalRatio: rec.state.verticalRatio,
        panelOpen: Boolean(rec.state.panelOpen),
        minimized: Boolean(rec.state.minimized)
      })
    };
  }

  function findRecordById(floatingId) {
    if (!floatingId) return null;
    if (_previewInstances[floatingId]) return _previewInstances[floatingId];
    if (_instancesByScope.zhiyu[floatingId]) return _instancesByScope.zhiyu[floatingId];
    if (_instancesByScope.dream[floatingId]) return _instancesByScope.dream[floatingId];
    return null;
  }

  function unregisterFloatingComponent(floatingId) {
    var rec = findRecordById(floatingId);
    if (!rec || rec.disposed) return false;
    rec.disposed = true;
    _disposedIdTombstones[floatingId] = true;
    if (typeof rec._cleanup === 'function') {
      try { rec._cleanup(); } catch (_) {}
      rec._cleanup = null;
    }

    var reg = getRegistryFor(rec.identity.scope, rec.isPreview);
    if (reg) delete reg[floatingId];

    // 若为槽位组件，移除来源并重新选择剩余最新有效来源
    if (!rec.isPreview && rec.descriptor && rec.descriptor.slotId) {
      var sScope = normalizeScope(rec.identity.scope);
      if (sScope) {
        var slotKey = resolveSlotKey(sScope, rec.identity.conversationId, rec.descriptor.slotId);
        var list = _slotSourcesByScope[sScope][slotKey];
        if (list) {
          _slotSourcesByScope[sScope][slotKey] = list.filter(function(item) {
            return item.floatingId !== floatingId;
          });
          if (_slotSourcesByScope[sScope][slotKey].length > 0) {
            applySlotWinner(sScope, rec.identity.conversationId, rec.descriptor.slotId);
          } else {
            delete _slotSourcesByScope[sScope][slotKey];
          }
        }
      }
    }
    return true;
  }

  function dispatchFloatingAction(floatingId, action, options) {
    var rec = findRecordById(floatingId);
    if (!rec || rec.disposed) {
      return { ok: false, errorCode: ERROR_CODES.INSTANCE_NOT_FOUND, message: '悬浮实例不存在或已注销' };
    }
    var opts = options && typeof options === 'object' ? options : {};
    if (opts.scope && opts.scope !== rec.identity.scope) {
      return { ok: false, errorCode: ERROR_CODES.STALE_INSTANCE, message: '拒绝跨业务控制悬浮面板' };
    }
    if (opts.conversationId && opts.conversationId !== rec.identity.conversationId) {
      return { ok: false, errorCode: ERROR_CODES.STALE_INSTANCE, message: '拒绝跨会话控制悬浮面板' };
    }
    return performFloatingAction(rec, action, opts);
  }

  function syncStreamSnapshot(params) {
    var p = params && typeof params === 'object' ? params : {};
    if (!p.isComplete && !p.isFinal) {
      return { ok: false, skipped: true, errorCode: ERROR_CODES.INCOMPLETE_COMPONENT };
    }
    if (p.isFinal && !p.html) {
      // 最终结果不再包含该悬浮组件 -> 注销旧实例
      var disposed = disposeByMessage(p.scope, p.conversationId, p.messageId, p.isPreview);
      return { ok: true, removedCount: disposed };
    }
    return registerFloatingComponent(p);
  }

  function onRuleEpochChanged(scope, nextEpoch) {
    var s = normalizeScope(scope);
    if (!s) return 0;
    var reg = _instancesByScope[s];
    var ks = Object.keys(reg);
    var removed = 0;
    for (var i = 0; i < ks.length; i++) {
      var rec = reg[ks[i]];
      if (rec && !rec.disposed && rec.identity.ruleEpoch < Number(nextEpoch)) {
        if (unregisterFloatingComponent(rec.floatingId)) removed += 1;
      }
    }
    return removed;
  }

  function onStyleRevisionChanged(scope, nextRevision, cssText) {
    var s = normalizeScope(scope);
    if (!s) return 0;
    var safeCss = sanitizeCssBasic(cssText || '');
    var reg = _instancesByScope[s];
    var ks = Object.keys(reg);
    var updated = 0;
    for (var i = 0; i < ks.length; i++) {
      var rec = reg[ks[i]];
      if (rec && !rec.disposed) {
        rec.identity.styleRevision = Number(nextRevision) || rec.identity.styleRevision;
        rec.styleCss = safeCss;
        // 不自动打开面板、不重置位置，仅更新已打开面板的隔离样式
        if (rec.state.panelOpen && !rec.state.minimized) {
          createOrUpdateIframe(rec);
        }
        updated += 1;
      }
    }
    return updated;
  }

  function disposeByMessage(scope, conversationId, messageId, isPreview) {
    var reg = getRegistryFor(scope, isPreview);
    if (!reg) return 0;
    var ks = Object.keys(reg);
    var removed = 0;
    for (var i = 0; i < ks.length; i++) {
      var rec = reg[ks[i]];
      if (
        rec && !rec.disposed &&
        (!conversationId || rec.identity.conversationId === String(conversationId)) &&
        rec.identity.messageId === String(messageId)
      ) {
        if (unregisterFloatingComponent(rec.floatingId)) removed += 1;
      }
    }
    return removed;
  }

  function disposeByConversation(scope, conversationId) {
    var s = normalizeScope(scope);
    if (!s) return 0;
    var reg = _instancesByScope[s];
    var ks = Object.keys(reg);
    var removed = 0;
    for (var i = 0; i < ks.length; i++) {
      var rec = reg[ks[i]];
      if (rec && !rec.disposed && rec.identity.conversationId === String(conversationId)) {
        if (unregisterFloatingComponent(rec.floatingId)) removed += 1;
      }
    }
    return removed;
  }

  function disposeByContext(scope, contextId) {
    var s = normalizeScope(scope);
    if (!s) return 0;
    var reg = _instancesByScope[s];
    var ks = Object.keys(reg);
    var removed = 0;
    for (var i = 0; i < ks.length; i++) {
      var rec = reg[ks[i]];
      if (rec && !rec.disposed && rec.identity.contextId === String(contextId)) {
        if (unregisterFloatingComponent(rec.floatingId)) removed += 1;
      }
    }
    return removed;
  }

  function disposeByScope(scope) {
    var s = normalizeScope(scope);
    if (!s) return 0;
    var reg = _instancesByScope[s];
    var ks = Object.keys(reg);
    var removed = 0;
    for (var i = 0; i < ks.length; i++) {
      if (unregisterFloatingComponent(ks[i])) removed += 1;
    }
    _slotSourcesByScope[s] = Object.create(null);
    return removed;
  }

  function disposePreviewSession(hostContainer) {
    var ks = Object.keys(_previewInstances);
    var removed = 0;
    for (var i = 0; i < ks.length; i++) {
      var rec = _previewInstances[ks[i]];
      if (rec && (!hostContainer || rec.hostContainer === hostContainer)) {
        if (unregisterFloatingComponent(ks[i])) removed += 1;
      }
    }
    return removed;
  }

  function disposeAll() {
    var count = 0;
    count += disposeByScope('zhiyu');
    count += disposeByScope('dream');
    count += disposePreviewSession(null);
    return count;
  }

  function getFloatingState(floatingId) {
    var rec = findRecordById(floatingId);
    if (!rec || rec.disposed) return null;
    return Object.freeze({
      floatingId: rec.floatingId,
      scope: rec.identity.scope,
      conversationId: rec.identity.conversationId,
      messageId: rec.identity.messageId,
      componentId: rec.descriptor.componentId,
      slotId: rec.descriptor.slotId,
      side: rec.state.side,
      verticalRatio: rec.state.verticalRatio,
      panelOpen: Boolean(rec.state.panelOpen),
      minimized: Boolean(rec.state.minimized),
      hiddenBySlot: Boolean(rec.hiddenBySlot),
      hasIframe: Boolean(rec.iframeEl)
    });
  }

  function getRuntimeSnapshot() {
    var zCount = Object.keys(_instancesByScope.zhiyu).length;
    var dCount = Object.keys(_instancesByScope.dream).length;
    var pCount = Object.keys(_previewInstances).length;
    return Object.freeze({
      version: FLOATING_MODULE_VERSION,
      protocolVersion: PROTOCOL_VERSION,
      limits: FLOATING_LIMITS,
      counts: Object.freeze({
        zhiyu: zCount,
        dream: dCount,
        preview: pCount,
        totalIframes: countTotalIframes()
      })
    });
  }

  function setGlobalIframeCounter(fn) {
    _globalIframeCounter = typeof fn === 'function' ? fn : null;
  }

  global.AiWorkspaceRegexFloating = {
    FLOATING_MODULE_VERSION: FLOATING_MODULE_VERSION,
    PROTOCOL_VERSION: PROTOCOL_VERSION,
    ERROR_CODES: ERROR_CODES,
    FLOATING_LIMITS: FLOATING_LIMITS,
    ALLOWED_FLOATING_ATTRS: ALLOWED_FLOATING_ATTRS,
    ALLOWED_ICON_CLASSES: ALLOWED_ICON_CLASSES,
    ALLOWED_SIZES: ALLOWED_SIZES,
    COLOR_PRESETS: COLOR_PRESETS,
    parseFloatingDescriptor: parseFloatingDescriptor,
    validateAppearance: validateAppearance,
    sanitizeInnerHtml: sanitizeInnerHtml,
    buildIsolatedSrcDoc: buildIsolatedSrcDoc,
    registerFloatingComponent: registerFloatingComponent,
    unregisterFloatingComponent: unregisterFloatingComponent,
    dispatchFloatingAction: dispatchFloatingAction,
    syncStreamSnapshot: syncStreamSnapshot,
    onRuleEpochChanged: onRuleEpochChanged,
    onStyleRevisionChanged: onStyleRevisionChanged,
    disposeByMessage: disposeByMessage,
    disposeByConversation: disposeByConversation,
    disposeByContext: disposeByContext,
    disposeByScope: disposeByScope,
    disposePreviewSession: disposePreviewSession,
    disposeAll: disposeAll,
    getFloatingState: getFloatingState,
    getRuntimeSnapshot: getRuntimeSnapshot,
    setGlobalIframeCounter: setGlobalIframeCounter
  };
})(typeof window !== 'undefined' ? window : globalThis);
