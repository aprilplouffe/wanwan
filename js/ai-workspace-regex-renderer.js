// ai-workspace-regex-renderer.js — 知屿/织梦正式聊天 HTML/CSS 组件安全隔离渲染与生命周期控制模块（第 10.3 阶段）
(function(global) {
  'use strict';

  var RENDERER_VERSION = '1.0.0';

  // ===== 正式聊天正则渲染作用域控制（默认开启；用户在各业务设置中启用规则后自动生效，互不串通） =====
  var DEFAULT_TEST_FLAGS = Object.freeze({
    zhiyu: true,
    dream: true
  });

  var _devTestFlags = {
    zhiyu: true,
    dream: true
  };
  var _testFlagListeners = [];

  // ===== 正式聊天渲染安全与资源上限 =====
  var RENDER_LIMITS = Object.freeze({
    MAX_HTML_INPUT_LEN: 131072,
    MAX_COMPONENT_HTML_LEN: 65536,
    MAX_DOM_NODES: 2000,
    MAX_CSS_TOTAL_LEN: 32768,
    MAX_STYLE_ELEMENTS: 16,
    MAX_CSS_RULES: 400,
    MAX_COMPONENTS_PER_MESSAGE: 12,
    MAX_ACTIVE_IFRAMES: 24,
    MAX_CONCURRENT_RENDER_TASKS: 4,
    DEFAULT_IFRAME_HEIGHT_PX: 180,
    COMPACT_IFRAME_HEIGHT_PX: 64,
    EXPANDED_IFRAME_HEIGHT_PX: 380,
    MAX_HOST_ABS_PX: 4000
  });

  // 严格禁止的危险标签与事件/导航属性（用于 DOMPurify 后二阶 mXSS 复核校验）
  var STRICT_FORBIDDEN_TAG_SET = Object.freeze({
    script: true,
    iframe: true,
    frame: true,
    frameset: true,
    object: true,
    embed: true,
    applet: true,
    base: true,
    meta: true,
    link: true,
    svg: true,
    math: true,
    form: true,
    input: true,
    textarea: true,
    select: true,
    button: true,
    noscript: true,
    template: true,
    portal: true,
    audio: true,
    video: true,
    source: true,
    track: true,
    canvas: true,
    marquee: true,
    style: true
  });

  var BLOCK_COMPONENT_TAGS = Object.freeze({
    div: true,
    section: true,
    article: true,
    aside: true,
    header: true,
    footer: true,
    nav: true,
    main: true,
    details: true,
    table: true,
    figure: true,
    blockquote: true,
    ul: true,
    ol: true,
    dl: true,
    style: true,
    h1: true,
    h2: true,
    h3: true,
    h4: true,
    h5: true,
    h6: true,
    p: true
  });

  var INLINE_COMPONENT_TAGS = Object.freeze({
    span: true,
    mark: true,
    strong: true,
    em: true,
    small: true,
    q: true,
    cite: true,
    b: true,
    i: true,
    u: true,
    s: true,
    del: true,
    code: true,
    sub: true,
    sup: true,
    img: true
  });

  var HOST_SAFE_INLINE_TAGS = Object.freeze({
    span: true,
    mark: true,
    strong: true,
    em: true,
    small: true,
    q: true,
    cite: true,
    b: true,
    i: true,
    u: true,
    s: true,
    del: true,
    code: true,
    sub: true,
    sup: true
  });

  var HOST_SAFE_COLOR_KEYWORDS = Object.freeze({
    transparent: true, currentcolor: true, inherit: true,
    black: true, white: true, red: true, pink: true, purple: true,
    blue: true, green: true, yellow: true, orange: true, gray: true,
    grey: true, silver: true, gold: true, navy: true, teal: true,
    coral: true, crimson: true, indigo: true, violet: true, plum: true,
    salmon: true, tomato: true, lavender: true, rose: true, brown: true,
    maroon: true, olive: true, lime: true, aqua: true, cyan: true,
    magenta: true, fuchsia: true, beige: true, ivory: true, linen: true,
    wheat: true, tan: true, khaki: true
  });

  var _hostInlineTokenSeq = 0;

  function isSafeHostCssColor(rawVal) {
    var v = String(rawVal || '').trim();
    if (!v || v.length > 64) return false;
    if (/^#[0-9a-fA-F]{3,4}$/.test(v) || /^#[0-9a-fA-F]{6}$/.test(v) || /^#[0-9a-fA-F]{8}$/.test(v)) {
      return true;
    }
    if (/^(?:rgb|rgba|hsl|hsla)\(\s*[0-9.%\s,\/-]{3,48}\)$/i.test(v)) {
      return true;
    }
    if (HOST_SAFE_COLOR_KEYWORDS[v.toLowerCase()]) {
      return true;
    }
    return false;
  }

  function isSafeHostLength(rawVal, maxPx, maxEm, allowPercent, maxPct) {
    var v = String(rawVal || '').trim().toLowerCase();
    var m = v.match(/^([0-9]+(?:\.[0-9]+)?)(px|em|rem|%)$/);
    if (!m) {
      return v === '0';
    }
    var num = Number(m[1]);
    var unit = m[2];
    if (!isFinite(num) || num < 0) return false;
    if (unit === 'px') return num <= maxPx;
    if (unit === 'em' || unit === 'rem') return num <= maxEm;
    if (unit === '%') return !!allowPercent && num <= (maxPct || 200);
    return false;
  }

  function validateHostInlineDeclaration(rawProp, rawVal) {
    var prop = String(rawProp || '').trim().toLowerCase();
    var val = String(rawVal || '').trim();
    if (!prop || !val) return { ok: false, reason: 'EMPTY_DECL' };
    if (/!important|url\s*\(|image-set\s*\(|expression\s*\(|var\s*\(|javascript\s*:|@|<|>|\\|\/\*/i.test(val)) {
      return { ok: false, reason: 'FORBIDDEN_CSS_TOKEN:' + prop };
    }
    if (prop === 'color' || prop === 'background-color' || prop === 'text-decoration-color') {
      return isSafeHostCssColor(val) ? { ok: true, prop: prop, value: val } : { ok: false, reason: 'UNSAFE_COLOR:' + prop };
    }
    if (prop === 'background') {
      return isSafeHostCssColor(val) ? { ok: true, prop: 'background-color', value: val } : { ok: false, reason: 'COMPLEX_BACKGROUND' };
    }
    if (prop === 'font-size') {
      var mFs = val.toLowerCase().match(/^([0-9]+(?:\.[0-9]+)?)(px|em|rem|%)$/);
      if (!mFs) return { ok: false, reason: 'UNSAFE_FONT_SIZE' };
      var fn = Number(mFs[1]);
      var fu = mFs[2];
      var okFs = (fu === 'px' && fn >= 9 && fn <= 36) ||
        ((fu === 'em' || fu === 'rem') && fn >= 0.6 && fn <= 2.2) ||
        (fu === '%' && fn >= 60 && fn <= 220);
      return okFs ? { ok: true, prop: prop, value: val } : { ok: false, reason: 'FONT_SIZE_OUT_OF_RANGE' };
    }
    if (prop === 'font-weight') {
      return /^(?:normal|bold|bolder|lighter|[1-9]00)$/i.test(val)
        ? { ok: true, prop: prop, value: val.toLowerCase() }
        : { ok: false, reason: 'UNSAFE_FONT_WEIGHT' };
    }
    if (prop === 'font-style') {
      return /^(?:normal|italic|oblique)$/i.test(val)
        ? { ok: true, prop: prop, value: val.toLowerCase() }
        : { ok: false, reason: 'UNSAFE_FONT_STYLE' };
    }
    if (prop === 'text-decoration' || prop === 'text-decoration-line') {
      var tokens = val.toLowerCase().split(/\s+/);
      var okTd = tokens.length > 0 && tokens.length <= 3 && tokens.every(function(t) {
        return t === 'none' || t === 'underline' || t === 'line-through' || t === 'overline';
      });
      return okTd ? { ok: true, prop: prop, value: tokens.join(' ') } : { ok: false, reason: 'UNSAFE_TEXT_DECORATION' };
    }
    if (prop === 'text-decoration-style') {
      return /^(?:solid|dashed|dotted|double|wavy)$/i.test(val)
        ? { ok: true, prop: prop, value: val.toLowerCase() }
        : { ok: false, reason: 'UNSAFE_TEXT_DECORATION_STYLE' };
    }
    if (prop === 'line-height') {
      var lowLh = val.toLowerCase();
      if (lowLh === 'inherit' || lowLh === 'normal') return { ok: true, prop: prop, value: lowLh };
      if (/^[0-9]+(?:\.[0-9]+)?$/.test(lowLh)) {
        var lhNum = Number(lowLh);
        return (lhNum >= 0.8 && lhNum <= 3.0) ? { ok: true, prop: prop, value: lowLh } : { ok: false, reason: 'LINE_HEIGHT_OUT_OF_RANGE' };
      }
      return isSafeHostLength(lowLh, 48, 3, true, 300) ? { ok: true, prop: prop, value: lowLh } : { ok: false, reason: 'UNSAFE_LINE_HEIGHT' };
    }
    if (prop === 'border-radius') {
      var brParts = val.trim().split(/\s+/);
      var okBr = brParts.length >= 1 && brParts.length <= 4 && brParts.every(function(part) {
        return isSafeHostLength(part, 24, 2, true, 50);
      });
      return okBr ? { ok: true, prop: prop, value: brParts.join(' ') } : { ok: false, reason: 'UNSAFE_BORDER_RADIUS' };
    }
    if (prop === 'padding' || prop === 'padding-top' || prop === 'padding-bottom' || prop === 'padding-left' || prop === 'padding-right') {
      var pdParts = val.trim().split(/\s+/);
      var maxAllowed = (prop === 'padding-top' || prop === 'padding-bottom') ? 16 : 24;
      var okPd = pdParts.length >= 1 && pdParts.length <= 4 && pdParts.every(function(part) {
        return isSafeHostLength(part, maxAllowed, 1.5, false, 0);
      });
      return okPd ? { ok: true, prop: prop, value: pdParts.join(' ') } : { ok: false, reason: 'UNSAFE_PADDING' };
    }
    if (prop === 'border-bottom') {
      var bbParts = val.trim().split(/\s+/);
      if (bbParts.length === 3 && isSafeHostLength(bbParts[0], 3, 0.25, false, 0) && /^(?:solid|dashed|dotted|double)$/i.test(bbParts[1]) && isSafeHostCssColor(bbParts[2])) {
        return { ok: true, prop: prop, value: bbParts[0] + ' ' + bbParts[1].toLowerCase() + ' ' + bbParts[2] };
      }
      return { ok: false, reason: 'UNSAFE_BORDER_BOTTOM' };
    }
    return { ok: false, reason: 'DISALLOWED_PROP:' + prop };
  }

  function parseCssDeclarationsIntoList(rawStyle) {
    var out = [];
    var str = String(rawStyle || '').trim();
    if (!str) return out;
    var parts = str.split(';');
    for (var i = 0; i < parts.length; i++) {
      var seg = parts[i].trim();
      if (!seg) continue;
      var colonIdx = seg.indexOf(':');
      if (colonIdx === -1) return null;
      var prop = seg.slice(0, colonIdx).trim();
      var val = seg.slice(colonIdx + 1).trim();
      if (!prop || !val) return null;
      out.push({ prop: prop, value: val });
    }
    return out;
  }

  function extractSimpleGlobalClassRules(globalCssSpec) {
    var result = { simpleMap: Object.create(null), complexClasses: Object.create(null) };
    if (!globalCssSpec || !globalCssSpec.enabled || !globalCssSpec.sanitizedCss) {
      return result;
    }
    var css = String(globalCssSpec.sanitizedCss || '');
    css = css.replace(/\/\*[\s\S]*?\*\//g, '');
    var blockRe = /([^{}]+)\{([^{}]*)\}/g;
    var m;
    while ((m = blockRe.exec(css)) !== null) {
      var selRaw = m[1].trim();
      var bodyRaw = m[2].trim();
      if (!selRaw || selRaw.charAt(0) === '@') continue;
      var selectors = selRaw.split(',');
      for (var s = 0; s < selectors.length; s++) {
        var sel = selectors[s].trim();
        var singleClassM = sel.match(/^\.([a-zA-Z_-][a-zA-Z0-9_-]*)$/);
        if (singleClassM) {
          var clsName = singleClassM[1];
          var decls = parseCssDeclarationsIntoList(bodyRaw);
          if (!decls) {
            result.complexClasses[clsName] = true;
            continue;
          }
          if (!result.simpleMap[clsName]) result.simpleMap[clsName] = [];
          for (var d = 0; d < decls.length; d++) {
            result.simpleMap[clsName].push(decls[d]);
          }
        } else {
          var refClasses = sel.match(/\.[a-zA-Z_-][a-zA-Z0-9_-]*/g);
          if (refClasses) {
            for (var rc = 0; rc < refClasses.length; rc++) {
              result.complexClasses[refClasses[rc].slice(1)] = true;
            }
          }
        }
      }
    }
    return result;
  }

  function extractSafeHostInlineStyleMap(rawStyle, classNames, globalClassIndex) {
    var combinedDecls = [];
    if (Array.isArray(classNames) && classNames.length > 0) {
      if (!globalClassIndex) {
        return { ok: false, reason: 'NO_GLOBAL_CSS_INDEX' };
      }
      for (var c = 0; c < classNames.length; c++) {
        var cls = classNames[c];
        if (!/^[a-zA-Z_-][a-zA-Z0-9_-]*$/.test(cls)) {
          return { ok: false, reason: 'INVALID_CLASS_NAME' };
        }
        if (globalClassIndex.complexClasses && globalClassIndex.complexClasses[cls]) {
          return { ok: false, reason: 'COMPLEX_GLOBAL_CSS_RULE:' + cls };
        }
        var clsDecls = globalClassIndex.simpleMap && globalClassIndex.simpleMap[cls];
        if (!clsDecls || clsDecls.length === 0) {
          return { ok: false, reason: 'UNRESOLVED_CLASS:' + cls };
        }
        for (var cd = 0; cd < clsDecls.length; cd++) {
          combinedDecls.push(clsDecls[cd]);
        }
      }
    }
    if (rawStyle && String(rawStyle).trim()) {
      var inlineDecls = parseCssDeclarationsIntoList(rawStyle);
      if (!inlineDecls) {
        return { ok: false, reason: 'MALFORMED_INLINE_STYLE' };
      }
      for (var id = 0; id < inlineDecls.length; id++) {
        combinedDecls.push(inlineDecls[id]);
      }
    }
    var styleMap = Object.create(null);
    var styleCount = 0;
    for (var i = 0; i < combinedDecls.length; i++) {
      var checked = validateHostInlineDeclaration(combinedDecls[i].prop, combinedDecls[i].value);
      if (!checked.ok) {
        return { ok: false, reason: checked.reason };
      }
      if (!Object.prototype.hasOwnProperty.call(styleMap, checked.prop)) {
        styleCount += 1;
      }
      styleMap[checked.prop] = checked.value;
    }
    return { ok: true, styles: styleMap, styleCount: styleCount };
  }

  function parseAllowedHostInlineAttrs(attrRaw) {
    var raw = String(attrRaw || '').trim();
    if (!raw) return { ok: true, styleAttr: '', classNames: [] };
    var attrRe = /([a-zA-Z_:][a-zA-Z0-9_.:-]*)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>\`]+))/g;
    var cursor = 0;
    var m;
    var styleAttr = '';
    var classNames = [];
    while ((m = attrRe.exec(raw)) !== null) {
      var gap = raw.slice(cursor, m.index);
      if (gap.trim() !== '') return { ok: false, reason: 'UNSUPPORTED_ATTR_SYNTAX' };
      cursor = attrRe.lastIndex;
      var name = m[1].toLowerCase();
      var val = m[2] !== undefined ? m[2] : (m[3] !== undefined ? m[3] : (m[4] || ''));
      if (name === 'style') {
        styleAttr = styleAttr ? (styleAttr + ';' + val) : val;
      } else if (name === 'class') {
        var parts = val.trim().split(/\s+/).filter(Boolean);
        for (var p = 0; p < parts.length; p++) classNames.push(parts[p]);
      } else {
        return { ok: false, reason: 'DISALLOWED_HOST_ATTR:' + name };
      }
    }
    if (raw.slice(cursor).trim() !== '') {
      return { ok: false, reason: 'UNSUPPORTED_ATTR_SYNTAX' };
    }
    return { ok: true, styleAttr: styleAttr, classNames: classNames };
  }

  function decodeBasicHtmlEntities(str) {
    return String(str == null ? '' : str)
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'")
      .replace(/&apos;/g, "'")
      .replace(/&nbsp;/g, '\u00a0')
      .replace(/&amp;/g, '&');
  }

  function tokenizeHostSafeInlineHtml(rawText, globalCssSpec) {
    var text = String(rawText == null ? '' : rawText);
    if (text.indexOf('<') === -1) {
      return { ok: true, tokenizedText: text, tokens: [], nonce: '', hasTokens: false };
    }
    var protectedRanges = computeProtectedCodeRanges(text);
    var globalClassIndex = globalCssSpec ? extractSimpleGlobalClassRules(globalCssSpec) : null;
    _hostInlineTokenSeq += 1;
    var nonce = '__AIW_RXI_' + _hostInlineTokenSeq + '_' + Math.random().toString(36).slice(2, 10) + '_';
    var tokens = [];
    var outParts = [];
    var cursor = 0;
    var n = text.length;
    var i = 0;

    while (i < n) {
      var prot = findRangeContaining(protectedRanges, i);
      if (prot) {
        i = prot.end;
        continue;
      }
      var ltIdx = text.indexOf('<', i);
      if (ltIdx === -1) break;
      var ltProt = findRangeContaining(protectedRanges, ltIdx);
      if (ltProt) {
        i = ltProt.end;
        continue;
      }
      var tagInfo = parseOpenTagAt(text, ltIdx, n);
      if (tagInfo && INLINE_COMPONENT_TAGS[tagInfo.tagName]) {
        if (tagInfo.tagName === 'img') {
          return { ok: false, reason: 'IMG_REQUIRES_IFRAME', tokens: [], hasTokens: false };
        }
        if (hasInlineHtmlAttributes(tagInfo.attrRaw)) {
          var endPos = findBalancedElementEnd(text, tagInfo, n, protectedRanges);
          if (endPos === -1) {
            return { ok: false, reason: 'UNCLOSED_INLINE_TAG', tokens: [], hasTokens: false };
          }
          var openEndPos = tagInfo.tagEnd;
          var closeLtPos = text.lastIndexOf('<', endPos - 1);
          var innerRaw = closeLtPos >= openEndPos ? text.slice(openEndPos, closeLtPos) : '';
          if (innerRaw.indexOf('<') !== -1) {
            return { ok: false, reason: 'NESTED_INLINE_HTML', tokens: [], hasTokens: false };
          }
          if (!HOST_SAFE_INLINE_TAGS[tagInfo.tagName]) {
            return { ok: false, reason: 'TAG_REQUIRES_IFRAME:' + tagInfo.tagName, tokens: [], hasTokens: false };
          }
          var attrRes = parseAllowedHostInlineAttrs(tagInfo.attrRaw);
          if (!attrRes.ok) {
            return { ok: false, reason: attrRes.reason, tokens: [], hasTokens: false };
          }
          var styleRes = extractSafeHostInlineStyleMap(attrRes.styleAttr, attrRes.classNames, globalClassIndex);
          if (!styleRes.ok) {
            return { ok: false, reason: styleRes.reason, tokens: [], hasTokens: false };
          }
          var tokenStr = nonce + tokens.length + '__';
          tokens.push({
            token: tokenStr,
            tagName: tagInfo.tagName,
            styles: styleRes.styles,
            textContent: decodeBasicHtmlEntities(innerRaw)
          });
          outParts.push(text.slice(cursor, ltIdx));
          outParts.push(tokenStr);
          cursor = endPos;
          i = endPos;
          continue;
        }
      }
      i = ltIdx + 1;
    }

    if (tokens.length === 0) {
      return { ok: true, tokenizedText: text, tokens: [], nonce: nonce, hasTokens: false };
    }
    outParts.push(text.slice(cursor));
    return {
      ok: true,
      tokenizedText: outParts.join(''),
      tokens: tokens,
      nonce: nonce,
      hasTokens: true
    };
  }

  function applyHostInlineTokensToDom(targetEl, tokens, nonce) {
    if (!targetEl || !Array.isArray(tokens) || tokens.length === 0 || !nonce) return;
    var tokenMap = Object.create(null);
    for (var t = 0; t < tokens.length; t++) {
      tokenMap[tokens[t].token] = tokens[t];
    }
    var doc = targetEl.ownerDocument || (typeof document !== 'undefined' ? document : null);
    if (!doc || typeof doc.createElement !== 'function' || typeof doc.createTextNode !== 'function') return;

    function walkAndReplace(node) {
      if (!node || !node.childNodes) return;
      var children = Array.prototype.slice.call(node.childNodes);
      for (var ci = 0; ci < children.length; ci++) {
        var child = children[ci];
        if (child.nodeType === 3) {
          var val = child.nodeValue || '';
          if (val.indexOf(nonce) === -1) continue;
          var frag = doc.createDocumentFragment();
          var pos = 0;
          var hitIdx;
          var matchedAny = false;
          while ((hitIdx = val.indexOf(nonce, pos)) !== -1) {
            var endIdx = val.indexOf('__', hitIdx + nonce.length);
            if (endIdx === -1) break;
            var candidate = val.slice(hitIdx, endIdx + 2);
            var spec = tokenMap[candidate];
            if (!spec) {
              frag.appendChild(doc.createTextNode(val.slice(pos, endIdx + 2)));
              pos = endIdx + 2;
              continue;
            }
            matchedAny = true;
            if (hitIdx > pos) {
              frag.appendChild(doc.createTextNode(val.slice(pos, hitIdx)));
            }
            var el = doc.createElement(spec.tagName);
            el.setAttribute('data-aiw-inline', '1');
            var styleKeys = Object.keys(spec.styles || {});
            for (var sk = 0; sk < styleKeys.length; sk++) {
              var sProp = styleKeys[sk];
              if (el.style && typeof el.style.setProperty === 'function') {
                el.style.setProperty(sProp, spec.styles[sProp]);
              }
            }
            el.textContent = spec.textContent;
            frag.appendChild(el);
            pos = endIdx + 2;
          }
          if (matchedAny) {
            if (pos < val.length) {
              frag.appendChild(doc.createTextNode(val.slice(pos)));
            }
            node.replaceChild(frag, child);
          }
        } else if (child.nodeType === 1) {
          var cTag = String(child.tagName || '').toLowerCase();
          if (cTag !== 'pre') {
            walkAndReplace(child);
          }
        }
      }
    }

    walkAndReplace(targetEl);
  }

  function renderMarkdownWithHostInlineIntoElement(targetEl, rawText, renderFallbackMarkdown, globalCssSpec) {
    if (!targetEl) return { mode: 'empty', inlineTokenCount: 0 };
    var text = String(rawText == null ? '' : rawText);
    if (!text) {
      targetEl.innerHTML = '';
      return { mode: 'empty', inlineTokenCount: 0 };
    }
    var tokRes = tokenizeHostSafeInlineHtml(text, globalCssSpec);
    if (tokRes.ok && tokRes.hasTokens && renderFallbackMarkdown) {
      targetEl.innerHTML = renderFallbackMarkdown(tokRes.tokenizedText);
      applyHostInlineTokensToDom(targetEl, tokRes.tokens, tokRes.nonce);
      return { mode: 'markdown_inline', inlineTokenCount: tokRes.tokens.length };
    }
    if (renderFallbackMarkdown) {
      targetEl.innerHTML = renderFallbackMarkdown(text);
      return { mode: 'markdown', inlineTokenCount: 0 };
    }
    targetEl.textContent = text;
    return { mode: 'text', inlineTokenCount: 0 };
  }

  var VOID_HTML_TAGS = Object.freeze({
    area: true,
    base: true,
    br: true,
    col: true,
    embed: true,
    hr: true,
    img: true,
    input: true,
    link: true,
    meta: true,
    param: true,
    source: true,
    track: true,
    wbr: true
  });

  // 全局活跃受控 iframe 登记表（用于列表上限控制与旧组件淘汰）
  var _controllerSeq = 0;
  var _activeIframeRegistry = [];

  function normalizeStrictScope(scope) {
    if (typeof scope !== 'string') return '';
    var clean = scope.trim();
    return (clean === 'zhiyu' || clean === 'dream') ? clean : '';
  }

  function escapeHtml(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function isScopeRenderEnabled(scope) {
    var cleanScope = normalizeStrictScope(scope);
    if (!cleanScope) return false;
    var extFlags = global.__AIW_REGEX_CHAT_TEST_FLAGS__;
    if (extFlags && typeof extFlags === 'object' && typeof extFlags[cleanScope] === 'boolean') {
      return extFlags[cleanScope] === true;
    }
    return _devTestFlags[cleanScope] === true;
  }

  function getTestFlags() {
    return Object.freeze({
      zhiyu: isScopeRenderEnabled('zhiyu'),
      dream: isScopeRenderEnabled('dream')
    });
  }

  function setScopeRenderEnabled(scope, enabled) {
    var cleanScope = normalizeStrictScope(scope);
    if (!cleanScope) return false;
    var nextVal = enabled === true;
    var prevVal = isScopeRenderEnabled(cleanScope);
    _devTestFlags[cleanScope] = nextVal;
    if (global.__AIW_REGEX_CHAT_TEST_FLAGS__ && typeof global.__AIW_REGEX_CHAT_TEST_FLAGS__ === 'object') {
      global.__AIW_REGEX_CHAT_TEST_FLAGS__[cleanScope] = nextVal;
    }
    if (prevVal !== nextVal) {
      var listeners = _testFlagListeners.slice();
      for (var i = 0; i < listeners.length; i++) {
        try {
          listeners[i]({ scope: cleanScope, enabled: nextVal, flags: getTestFlags() });
        } catch (_) {}
      }
    }
    return nextVal;
  }

  function onTestFlagsChanged(fn) {
    if (typeof fn !== 'function') return function() {};
    if (_testFlagListeners.indexOf(fn) === -1) {
      _testFlagListeners.push(fn);
    }
    return function() {
      offTestFlagsChanged(fn);
    };
  }

  function offTestFlagsChanged(fn) {
    var idx = _testFlagListeners.indexOf(fn);
    if (idx !== -1) _testFlagListeners.splice(idx, 1);
  }

  function getPreviewModule() {
    if (
      global.AiWorkspaceRegexPreview &&
      typeof global.AiWorkspaceRegexPreview.sanitizeHtmlFragment === 'function' &&
      typeof global.AiWorkspaceRegexPreview.buildIsolatedPreviewSrcdoc === 'function'
    ) {
      return global.AiWorkspaceRegexPreview;
    }
    return null;
  }

  function getPipelineModule() {
    if (global.AiWorkspaceRegexMessagePipeline && typeof global.AiWorkspaceRegexMessagePipeline.isPresentationStale === 'function') {
      return global.AiWorkspaceRegexMessagePipeline;
    }
    return null;
  }

  function safeParseInertDocument(htmlStr) {
    if (typeof DOMParser === 'function') {
      try {
        return new DOMParser().parseFromString('<!DOCTYPE html><html><head></head><body>' + String(htmlStr || '') + '</body></html>', 'text/html');
      } catch (_) {}
    }
    if (typeof document !== 'undefined' && document.implementation && typeof document.implementation.createHTMLDocument === 'function') {
      try {
        var doc = document.implementation.createHTMLDocument('regex-verify-inert');
        if (doc && doc.body) {
          doc.body.innerHTML = String(htmlStr || '');
        }
        return doc;
      } catch (_) {}
    }
    return null;
  }

  // ===== 代码保护范围识别：隔离围栏代码块（```...```）与行内代码（`...`），防止将示例代码误判为组件 =====
  function computeProtectedCodeRanges(src) {
    var text = String(src || '');
    var ranges = [];
    var n = text.length;
    var i = 0;

    while (i < n) {
      // 行首允许至多 3 个空格的围栏代码块 ```
      var atLineStart = (i === 0 || text.charAt(i - 1) === '\n');
      if (atLineStart) {
        var ws = i;
        while (ws < n && text.charAt(ws) === ' ' && ws - i < 4) ws++;
        if (text.slice(ws, ws + 3) === '```') {
          var tickCount = 3;
          while (ws + tickCount < n && text.charAt(ws + tickCount) === '`') tickCount++;
          var lineEnd = text.indexOf('\n', ws + tickCount);
          var searchFrom = lineEnd === -1 ? n : lineEnd + 1;
          var closePos = -1;
          var pos = searchFrom;
          while (pos < n) {
            var nextNl = text.indexOf('\n', pos);
            var segEnd = nextNl === -1 ? n : nextNl;
            var lineStr = text.slice(pos, segEnd);
            var trimmedLine = lineStr.replace(/^\s{0,3}/, '').replace(/\s+$/, '');
            if (trimmedLine.length >= tickCount && /^[`]+$/.test(trimmedLine)) {
              closePos = nextNl === -1 ? n : nextNl + 1;
              break;
            }
            if (nextNl === -1) break;
            pos = nextNl + 1;
          }
          var fenceEnd = closePos !== -1 ? closePos : n;
          ranges.push({ start: i, end: fenceEnd, kind: 'fence' });
          i = fenceEnd;
          continue;
        }
      }

      // 行内代码 `...`
      if (text.charAt(i) === '`') {
        var run = 1;
        while (i + run < n && text.charAt(i + run) === '`') run++;
        var needle = '`'.repeat(run);
        var closeTick = text.indexOf(needle, i + run);
        // 避免匹配到更长的反引号序列或跨围栏
        while (closeTick !== -1) {
          var afterClose = closeTick + run;
          var exactLen = (afterClose >= n || text.charAt(afterClose) !== '`') &&
            (closeTick === 0 || text.charAt(closeTick - 1) !== '`');
          if (exactLen) break;
          closeTick = text.indexOf(needle, afterClose);
        }
        if (closeTick !== -1 && text.slice(i + run, closeTick).indexOf('\n') === -1) {
          ranges.push({ start: i, end: closeTick + run, kind: 'inline_code' });
          i = closeTick + run;
          continue;
        }
        i += run;
        continue;
      }

      i++;
    }

    return ranges;
  }

  function findRangeContaining(ranges, pos) {
    for (var i = 0; i < ranges.length; i++) {
      if (pos >= ranges[i].start && pos < ranges[i].end) {
        return ranges[i];
      }
      if (ranges[i].start > pos) break;
    }
    return null;
  }

  // 解析一个完整 HTML 开始标签（正确跳过属性值引号内的 >）
  function parseOpenTagAt(text, startIdx, maxEnd, verifiedTagMap) {
    if (startIdx >= maxEnd || text.charAt(startIdx) !== '<') return null;
    var rest = text.slice(startIdx + 1, Math.min(maxEnd, startIdx + 256));
    var nameM = rest.match(/^([a-zA-Z][a-zA-Z0-9-]*)(?=[\s\/>])/);
    if (!nameM && verifiedTagMap) {
      var xmlM = rest.match(/^([a-zA-Z\u4e00-\u9fa5_][a-zA-Z0-9_\u4e00-\u9fa5-]*)(?=[\s\/>])/);
      if (xmlM && verifiedTagMap[xmlM[1].toLowerCase()]) {
        nameM = xmlM;
      }
    }
    if (!nameM) return null;
    var tagName = nameM[1].toLowerCase();

    var cursor = startIdx + 1 + tagName.length;
    var inSingle = false;
    var inDouble = false;
    while (cursor < maxEnd) {
      var ch = text.charAt(cursor);
      if (!inDouble && ch === "'") inSingle = !inSingle;
      else if (!inSingle && ch === '"') inDouble = !inDouble;
      else if (!inSingle && !inDouble && ch === '>') {
        var rawAttrPart = text.slice(startIdx + 1 + tagName.length, cursor);
        var selfClosing = /\/\s*$/.test(rawAttrPart) || !!VOID_HTML_TAGS[tagName];
        return {
          tagName: tagName,
          start: startIdx,
          tagEnd: cursor + 1,
          attrRaw: rawAttrPart,
          selfClosing: selfClosing
        };
      }
      cursor++;
    }
    return null;
  }

  // 严格栈式平衡匹配块级/行内组件起止范围（拒绝未闭合或嵌套错乱标签，区分尾部未闭合等待与真正结构错乱）
  function traceBalancedElementEnd(text, openInfo, maxEnd, protectedRanges, verifiedTagMap) {
    if (!openInfo) return { endPos: -1, status: 'malformed' };
    if (openInfo.selfClosing) return { endPos: openInfo.tagEnd, status: 'closed' };

    var tag = openInfo.tagName;
    // <style> 按原生 rawtext 寻找 </style>
    if (tag === 'style') {
      var tail = text.slice(openInfo.tagEnd, maxEnd);
      var closeStyleM = tail.match(/<\/style\s*>/i);
      if (!closeStyleM) return { endPos: -1, status: 'unclosed_eof' };
      return { endPos: openInfo.tagEnd + closeStyleM.index + closeStyleM[0].length, status: 'closed' };
    }

    var tagStack = [tag];
    var pos = openInfo.tagEnd;
    while (pos < maxEnd) {
      var codeHit = findRangeContaining(protectedRanges, pos);
      if (codeHit) {
        pos = codeHit.end;
        continue;
      }
      var lt = text.indexOf('<', pos);
      if (lt === -1 || lt >= maxEnd) break;
      var codeAtLt = findRangeContaining(protectedRanges, lt);
      if (codeAtLt) {
        pos = codeAtLt.end;
        continue;
      }

      if (text.slice(lt, lt + 4) === '<!--') {
        var commentEnd = text.indexOf('-->', lt + 4);
        if (commentEnd === -1 || commentEnd >= maxEnd) {
          return { endPos: -1, status: 'unclosed_eof' };
        }
        pos = commentEnd + 3;
        continue;
      }

      if (text.charAt(lt + 1) === '/') {
        var closeSlice = text.slice(lt + 2, Math.min(maxEnd, lt + 128));
        var closeM = closeSlice.match(/^([a-zA-Z\u4e00-\u9fa5_][a-zA-Z0-9_\u4e00-\u9fa5-]*)\s*>/);
        if (closeM) {
          var closeName = closeM[1].toLowerCase();
          if (VOID_HTML_TAGS[closeName]) {
            pos = lt + 2 + closeM[0].length;
            continue;
          }
          if (tagStack.length === 0 || tagStack[tagStack.length - 1] !== closeName) {
            return { endPos: -1, status: 'malformed' };
          }
          tagStack.pop();
          if (tagStack.length === 0) {
            return { endPos: lt + 2 + closeM[0].length, status: 'closed' };
          }
          pos = lt + 2 + closeM[0].length;
          continue;
        }
        // EOF 处的残缺闭合标签如 "</div"
        if (lt + 128 >= maxEnd && /^([a-zA-Z\u4e00-\u9fa5_][a-zA-Z0-9_\u4e00-\u9fa5-]*)\s*$/.test(closeSlice)) {
          return { endPos: -1, status: 'unclosed_eof' };
        }
        pos = lt + 2;
        continue;
      }

      var nestedOpen = parseOpenTagAt(text, lt, maxEnd, verifiedTagMap);
      if (nestedOpen) {
        if (nestedOpen.tagName === 'style') {
          var nestedStyleTail = text.slice(nestedOpen.tagEnd, maxEnd);
          var nestedCloseStyle = nestedStyleTail.match(/<\/style\s*>/i);
          if (!nestedCloseStyle) return { endPos: -1, status: 'unclosed_eof' };
          pos = nestedOpen.tagEnd + nestedCloseStyle.index + nestedCloseStyle[0].length;
          continue;
        }
        if (!nestedOpen.selfClosing) {
          tagStack.push(nestedOpen.tagName);
        }
        pos = nestedOpen.tagEnd;
        continue;
      }

      // EOF 处的残缺开始标签如 "<div class=\"a\""
      if (maxEnd - lt <= 256 && /^<[a-zA-Z\u4e00-\u9fa5_][a-zA-Z0-9_\u4e00-\u9fa5-]*(?:[\s\/>][\s\S]*)?$/.test(text.slice(lt, maxEnd)) && text.indexOf('>', lt) === -1) {
        return { endPos: -1, status: 'unclosed_eof' };
      }

      pos = lt + 1;
    }

    return { endPos: -1, status: 'unclosed_eof' };
  }

  function findBalancedElementEnd(text, openInfo, maxEnd, protectedRanges) {
    var traced = traceBalancedElementEnd(text, openInfo, maxEnd, protectedRanges);
    return traced.status === 'closed' ? traced.endPos : -1;
  }

  function hasInlineHtmlAttributes(attrRaw) {
    return /[a-zA-Z][a-zA-Z0-9_:-]*\s*=/.test(String(attrRaw || ''));
  }

  // ===== 普通文本、Markdown 与 HTML 组件混排分段解析（保持原顺序与代码保护）=====
  function parseMixedContentSegments(rawDisplayText, optGlobalCssSpec) {
    var text = String(rawDisplayText == null ? '' : rawDisplayText);
    if (!text) return [];

    var protectedRanges = computeProtectedCodeRanges(text);
    var segments = [];
    var textStart = 0;
    var n = text.length;
    var i = 0;

    function pushMarkdownSlice(from, to) {
      if (to <= from) return;
      var chunk = text.slice(from, to);
      if (!chunk) return;
      // 仅检查非代码部分是否含有需要合并进独立紧凑组件的带属性行内 HTML（如 TextStyle/Symbol 生成的 <span style=...> / <img ...>）
      var inlineExpanded = splitInlineHtmlParagraphs(chunk);
      for (var k = 0; k < inlineExpanded.length; k++) {
        var seg = inlineExpanded[k];
        if (seg.type === 'markdown' && segments.length > 0 && segments[segments.length - 1].type === 'markdown') {
          segments[segments.length - 1].text += seg.text;
        } else {
          segments.push(seg);
        }
      }
    }

    // 处理不含顶层块组件但可能包含带属性行内组件标签（如 <span>/<mark>/<img>）的段落
    function splitInlineHtmlParagraphs(chunkText) {
      var subRanges = computeProtectedCodeRanges(chunkText);
      // 以双换行分隔段落，保证含行内 HTML 美化的段落整体进安全隔离区，纯 Markdown 段落仍走原生 Markdown
      var out = [];
      var paras = chunkText.split(/(\n\s*\n)/);
      var offset = 0;

      for (var p = 0; p < paras.length; p++) {
        var part = paras[p];
        var partStart = offset;
        offset += part.length;
        if (!part) continue;

        var hasInlineComponent = false;
        if (!/^\n\s*\n$/.test(part)) {
          var partCodeRanges = computeProtectedCodeRanges(part);
          var scan = 0;
          while (scan < part.length) {
            var absPos = partStart + scan;
            var hit = findRangeContaining(subRanges, absPos);
            if (hit) {
              scan = hit.end - partStart;
              continue;
            }
            var ltIdx = part.indexOf('<', scan);
            if (ltIdx === -1) break;
            var ltAbs = partStart + ltIdx;
            var ltCode = findRangeContaining(subRanges, ltAbs);
            if (ltCode) {
              scan = ltCode.end - partStart;
              continue;
            }
            var tagInfo = parseOpenTagAt(part, ltIdx, part.length);
            if (tagInfo && INLINE_COMPONENT_TAGS[tagInfo.tagName]) {
              if (tagInfo.tagName === 'img' || hasInlineHtmlAttributes(tagInfo.attrRaw)) {
                var endPos = findBalancedElementEnd(part, tagInfo, part.length, partCodeRanges);
                if (endPos !== -1) {
                  hasInlineComponent = true;
                  break;
                } else {
                  hasInlineComponent = false;
                  break;
                }
              }
            }
            scan = ltIdx + 1;
          }
        }

        if (hasInlineComponent) {
          var hostInlineCheck = tokenizeHostSafeInlineHtml(part, optGlobalCssSpec || null);
          if (hostInlineCheck.ok) {
            if (out.length > 0 && out[out.length - 1].type === 'markdown') {
              out[out.length - 1].text += part;
            } else {
              out.push({
                type: 'markdown',
                text: part,
                hasSafeInline: hostInlineCheck.hasTokens
              });
            }
          } else {
            out.push({
              type: 'component',
              rawHtml: part.trim(),
              inlineCompact: true
            });
          }
        } else {
          if (out.length > 0 && out[out.length - 1].type === 'markdown') {
            out[out.length - 1].text += part;
          } else {
            out.push({
              type: 'markdown',
              text: part
            });
          }
        }
      }
      return out;
    }

    var malformedStructureDetected = false;

    while (i < n) {
      var prot = findRangeContaining(protectedRanges, i);
      if (prot) {
        i = prot.end;
        continue;
      }

      if (text.charAt(i) === '<') {
        if (text.charAt(i + 1) === '/') {
          var strayClose = text.slice(i + 2, Math.min(n, i + 128)).match(/^([a-zA-Z][a-zA-Z0-9-]*)\s*>/);
          if (strayClose && BLOCK_COMPONENT_TAGS[strayClose[1].toLowerCase()]) {
            malformedStructureDetected = true;
          }
        }
        var openInfo = parseOpenTagAt(text, i, n);
        if (openInfo && BLOCK_COMPONENT_TAGS[openInfo.tagName]) {
          // 为保证无属性普通 <p> 不把无意中的片段当组件，只有含属性、或在块容器集合（非纯 p）内的元素才作候选组件
          var isExplicitCandidate = openInfo.tagName !== 'p' || hasInlineHtmlAttributes(openInfo.attrRaw);
          if (isExplicitCandidate) {
            var elemEnd = findBalancedElementEnd(text, openInfo, n, protectedRanges);
            if (elemEnd !== -1) {
              // 如果当前是 <style>...</style>，仅将其合并到紧跟在后的同组件块中，不做全局 CSS 扩散
              if (openInfo.tagName === 'style') {
                var wsAfterStyle = elemEnd;
                while (wsAfterStyle < n && /\s/.test(text.charAt(wsAfterStyle))) wsAfterStyle++;
                var nextTag = parseOpenTagAt(text, wsAfterStyle, n);
                if (nextTag && BLOCK_COMPONENT_TAGS[nextTag.tagName] && nextTag.tagName !== 'style') {
                  var nextEnd = findBalancedElementEnd(text, nextTag, n, protectedRanges);
                  if (nextEnd !== -1) {
                    pushMarkdownSlice(textStart, i);
                    segments.push({
                      type: 'component',
                      rawHtml: text.slice(i, nextEnd),
                      inlineCompact: false
                    });
                    i = nextEnd;
                    textStart = i;
                    continue;
                  }
                  malformedStructureDetected = true;
                }
                // 孤立 <style> 不作组件独立渲染，避免泄露样式或空框
                i = elemEnd;
                continue;
              }

              pushMarkdownSlice(textStart, i);
              segments.push({
                type: 'component',
                rawHtml: text.slice(i, elemEnd),
                inlineCompact: false
              });
              i = elemEnd;
              textStart = i;
              continue;
            } else {
              // 未闭合或嵌套错乱的组件容器标签：安全降级，防止吞并后续正文或依赖浏览器容错强拆内部残片
              malformedStructureDetected = true;
              break;
            }
          }
        }
      }

      i++;
    }

    if (malformedStructureDetected) {
      return [{ type: 'markdown', text: text }];
    }

    pushMarkdownSlice(textStart, n);
    return segments;
  }

  // ===== 流式阶段可确认组件边界识别（不猜测任意正则，仅识别安全闭合栈尾部未完成块与已验证动态工具标签） =====
  function analyzeStreamingContent(rawDisplayText, verifiedPendingTags, optGlobalCssSpec) {
    var text = String(rawDisplayText == null ? '' : rawDisplayText);
    if (!text) {
      return {
        status: 'complete',
        completedSegments: [],
        pendingComponent: null,
        malformed: false
      };
    }

    var verifiedTagMap = Object.create(null);
    if (Array.isArray(verifiedPendingTags)) {
      for (var vt = 0; vt < verifiedPendingTags.length; vt++) {
        var rawTag = String(verifiedPendingTags[vt] || '').trim().toLowerCase();
        if (rawTag) verifiedTagMap[rawTag] = true;
      }
    }

    var protectedRanges = computeProtectedCodeRanges(text);
    var n = text.length;
    var i = 0;

    while (i < n) {
      var prot = findRangeContaining(protectedRanges, i);
      if (prot) {
        i = prot.end;
        continue;
      }

      if (text.charAt(i) === '<') {
        if (text.charAt(i + 1) === '/') {
          var strayClose = text.slice(i + 2, Math.min(n, i + 128)).match(/^([a-zA-Z\u4e00-\u9fa5_][a-zA-Z0-9_\u4e00-\u9fa5-]*)\s*>/);
          if (strayClose && (BLOCK_COMPONENT_TAGS[strayClose[1].toLowerCase()] || verifiedTagMap[strayClose[1].toLowerCase()])) {
            return {
              status: 'malformed',
              completedSegments: [{ type: 'markdown', text: text }],
              pendingComponent: null,
              malformed: true
            };
          }
        }

        var openInfo = parseOpenTagAt(text, i, n, verifiedTagMap);
        if (openInfo) {
          var tName = openInfo.tagName;
          var isBlockCand = !!BLOCK_COMPONENT_TAGS[tName] && (tName !== 'p' || hasInlineHtmlAttributes(openInfo.attrRaw));
          var isVerifiedXmlCand = !!verifiedTagMap[tName];

          if (isBlockCand || isVerifiedXmlCand) {
            var traced = traceBalancedElementEnd(text, openInfo, n, protectedRanges, verifiedTagMap);
            if (traced.status === 'closed') {
              if (tName === 'style') {
                var wsAfter = traced.endPos;
                while (wsAfter < n && /\s/.test(text.charAt(wsAfter))) wsAfter++;
                var nextOpen = parseOpenTagAt(text, wsAfter, n, verifiedTagMap);
                if (nextOpen && BLOCK_COMPONENT_TAGS[nextOpen.tagName] && nextOpen.tagName !== 'style') {
                  var nextTraced = traceBalancedElementEnd(text, nextOpen, n, protectedRanges, verifiedTagMap);
                  if (nextTraced.status === 'closed') {
                    i = nextTraced.endPos;
                    continue;
                  }
                  if (nextTraced.status === 'unclosed_eof') {
                    return {
                      status: 'waiting_component',
                      completedSegments: parseMixedContentSegments(text.slice(0, i)),
                      pendingComponent: {
                        start: i,
                        tagName: nextOpen.tagName,
                        reason: 'UNCLOSED_HTML_COMPONENT'
                      },
                      malformed: false
                    };
                  }
                  return {
                    status: 'malformed',
                    completedSegments: [{ type: 'markdown', text: text }],
                    pendingComponent: null,
                    malformed: true
                  };
                }
              }
              i = traced.endPos;
              continue;
            }

            if (traced.status === 'unclosed_eof') {
              return {
                status: 'waiting_component',
                completedSegments: parseMixedContentSegments(text.slice(0, i)),
                pendingComponent: {
                  start: i,
                  tagName: tName,
                  reason: isVerifiedXmlCand ? 'UNCLOSED_XML_TOOL_COMPONENT' : 'UNCLOSED_HTML_COMPONENT'
                },
                malformed: false
              };
            }

            return {
              status: 'malformed',
              completedSegments: [{ type: 'markdown', text: text }],
              pendingComponent: null,
              malformed: true
            };
          }
        } else if (n - i <= 256) {
          // 末尾存在尚未收尾的已知组件/已验证工具标签前缀（如 "<div class=\"a\"" 或 "<StatusBar"）
          var partialTagM = text.slice(i, n).match(/^<([a-zA-Z\u4e00-\u9fa5_][a-zA-Z0-9_\u4e00-\u9fa5-]*)(?=[\s\/]|$)(?![\s\S]*>)/);
          if (partialTagM) {
            var pTagLower = partialTagM[1].toLowerCase();
            if ((BLOCK_COMPONENT_TAGS[pTagLower] && pTagLower !== 'p') || verifiedTagMap[pTagLower]) {
              return {
                status: 'waiting_component',
                completedSegments: parseMixedContentSegments(text.slice(0, i)),
                pendingComponent: {
                  start: i,
                  tagName: pTagLower,
                  reason: 'INCOMPLETE_OPEN_TAG'
                },
                malformed: false
              };
            }
          }
        }
      }

      i++;
    }

    return {
      status: 'complete',
      completedSegments: parseMixedContentSegments(text, optGlobalCssSpec || null),
      pendingComponent: null,
      malformed: false
    };
  }

  // ===== 对已清理的 CSS 追加深度上限加固与近距尺寸保护 =====
  function hardenSanitizedCssBlocks(cssList) {
    var arr = Array.isArray(cssList) ? cssList : [];
    var hardened = [];
    for (var i = 0; i < arr.length; i++) {
      var css = String(arr[i] || '');
      if (!css) continue;
      // 严禁残留闭合标签逃逸或外部调用关键字
      css = css.replace(/<\s*\/?/g, '').replace(/>/g, '');
      if (/(@import|@font-face|expression\s*\(|javascript\s*:)/i.test(css)) {
        return { ok: false, reason: 'CSS_POLICY_REJECTED', styles: [] };
      }
      if (/\b(?:url|image-set|-webkit-image-set|cross-fade|paint|element)\s*\(/i.test(css)) {
        return { ok: false, reason: 'CSS_URL_BLOCKED', styles: [] };
      }
      // 对 padding/margin/border-width/gap 等极高 px 值也进行保守限幅
      css = css.replace(/\b([0-9]{4,})(?:\.[0-9]+)?px\b/gi, function(m, numStr) {
        return Number(numStr) > RENDER_LIMITS.MAX_HOST_ABS_PX
          ? (RENDER_LIMITS.MAX_HOST_ABS_PX + 'px')
          : m;
      });
      hardened.push(css);
    }
    return { ok: true, styles: hardened };
  }

  var STRICT_ALLOWED_DATA_ATTRS = Object.freeze({
    'data-theme': true,
    'data-type': true,
    'data-variant': true,
    'data-size': true,
    'data-state': true,
    'data-aiw-action': true,
    'data-aiw-target': true,
    'data-aiw-component-id': true,
    'data-aiw-tab': true
  });

  function getInteractionModule() {
    var mod = global.AiWorkspaceRegexInteraction;
    if (
      mod &&
      typeof mod.registerComponentInstance === 'function' &&
      typeof mod.syncComponentInstance === 'function' &&
      typeof mod.unregisterComponentInstance === 'function'
    ) {
      return mod;
    }
    return null;
  }

  function getComponentsModule() {
    var mod = global.AiWorkspaceRegexComponents;
    if (
      mod &&
      typeof mod.createButton === 'function' &&
      typeof mod.createTabs === 'function' &&
      typeof mod.createCollapsible === 'function' &&
      typeof mod.mountDeclarativeControls === 'function'
    ) {
      return mod;
    }
    return null;
  }

  function computeComponentContentSignature(str) {
    var text = String(str == null ? '' : str);
    var hash = 2166136261;
    for (var i = 0; i < text.length; i++) {
      hash ^= text.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    return 'csig_' + (hash >>> 0).toString(36) + '_' + text.length;
  }

  // ===== mXSS 二次惰性解析复核守卫 =====
  function verifySanitizedBodyInert(sanitizedBodyHtml) {
    var html = String(sanitizedBodyHtml || '');
    if (!html) return { ok: true };

    var verifyDoc = safeParseInertDocument(html);
    if (!verifyDoc || !verifyDoc.body) {
      return { ok: false, reason: 'VERIFY_PARSER_UNAVAILABLE' };
    }

    var all = verifyDoc.body.querySelectorAll ? verifyDoc.body.querySelectorAll('*') : [];
    if (all.length > RENDER_LIMITS.MAX_DOM_NODES) {
      return { ok: false, reason: 'DOM_NODES_OVER_LIMIT' };
    }

    for (var i = 0; i < all.length; i++) {
      var el = all[i];
      var tag = String(el.tagName || '').toLowerCase();
      if (STRICT_FORBIDDEN_TAG_SET[tag]) {
        return { ok: false, reason: 'FORBIDDEN_TAG_DETECTED:' + tag };
      }
      if (el.namespaceURI && el.namespaceURI !== 'http://www.w3.org/1999/xhtml') {
        return { ok: false, reason: 'FORBIDDEN_NAMESPACE_DETECTED' };
      }
      var attrs = el.attributes;
      if (attrs) {
        for (var j = 0; j < attrs.length; j++) {
          var attrName = String(attrs[j].name || '').toLowerCase();
          var rawAttrVal = String(attrs[j].value != null ? attrs[j].value : '').trim();
          var attrVal = rawAttrVal.replace(/[\u0000-\u0020\u007F]+/g, '').toLowerCase();
          if (attrName.indexOf('on') === 0 || attrName === 'srcdoc' || attrName === 'formaction') {
            return { ok: false, reason: 'FORBIDDEN_ATTR_DETECTED:' + attrName };
          }
          if (attrName.indexOf('data-') === 0) {
            if (!STRICT_ALLOWED_DATA_ATTRS[attrName]) {
              return { ok: false, reason: 'FORBIDDEN_DATA_ATTR_DETECTED:' + attrName };
            }
            if (attrName === 'data-aiw-action' && !/^[a-z][a-z0-9-]{0,31}$/.test(rawAttrVal)) {
              return { ok: false, reason: 'INVALID_DECLARATIVE_ATTR_VALUE:' + attrName };
            }
            if (
              (attrName === 'data-aiw-target' || attrName === 'data-aiw-component-id' || attrName === 'data-aiw-tab') &&
              !/^[a-zA-Z0-9_-]{1,128}$/.test(rawAttrVal)
            ) {
              return { ok: false, reason: 'INVALID_DECLARATIVE_ATTR_VALUE:' + attrName };
            }
          }
          if (attrName === 'href' || attrName === 'src') {
            if (/^(javascript|vbscript|livescript|data|blob|file):/.test(attrVal)) {
              return { ok: false, reason: 'FORBIDDEN_PROTOCOL_DETECTED' };
            }
            if (tag === 'img' && attrName === 'src') {
              return { ok: false, reason: 'UNREPLACED_IMG_SRC' };
            }
          }
          if (attrName === 'style' && /(url|image-set|expression)\s*\(|javascript\s*:/i.test(attrVal)) {
            return { ok: false, reason: 'FORBIDDEN_INLINE_CSS' };
          }
        }
      }
    }
    return { ok: true };
  }

  function getScopedGlobalCssSpec(scope) {
    var cleanScope = normalizeStrictScope(scope);
    if (!cleanScope) {
      return { enabled: false, css: '', rawLen: 0, sanitizedCss: '', ruleCount: 0, revision: 0, valid: true };
    }
    var svc = global.AiWorkspaceRegex && typeof global.AiWorkspaceRegex.getRegexGlobalCssSync === 'function'
      ? global.AiWorkspaceRegex
      : (global.AiWorkspaceStorage && typeof global.AiWorkspaceStorage.getRegexGlobalCssSync === 'function'
        ? global.AiWorkspaceStorage
        : null);
    var rec = null;
    if (svc && typeof svc.getRegexGlobalCssSync === 'function') {
      try {
        rec = svc.getRegexGlobalCssSync(cleanScope);
      } catch (_) {
        rec = null;
      }
    }
    var rev = (rec && rec.scope === cleanScope) ? (Number(rec.revision) || 0) : 0;
    var baseEnabled = !!(rec && rec.scope === cleanScope && rec.enabled === true && rec.css && String(rec.css).trim());
    var combinedParts = [];
    if (baseEnabled) {
      combinedParts.push(String(rec.css));
    }
    var libraryEnabledCount = 0;
    var libraryConflicts = [];
    var presetApi = global.AiWorkspaceRegexCssPresets;
    if (presetApi && typeof presetApi.getEnabledLibraryCssSync === 'function') {
      try {
        var libRes = presetApi.getEnabledLibraryCssSync(cleanScope);
        if (libRes && libRes.enabledCount > 0 && libRes.css && String(libRes.css).trim()) {
          libraryEnabledCount = libRes.enabledCount;
          libraryConflicts = Array.isArray(libRes.conflicts) ? libRes.conflicts : [];
          combinedParts.push(String(libRes.css));
        }
      } catch (_) {}
    }
    var combinedCss = combinedParts.join('\n\n');
    if (!combinedCss.trim()) {
      return { enabled: false, css: '', rawLen: 0, sanitizedCss: '', ruleCount: 0, revision: rev, libraryEnabledCount: 0, conflicts: [], valid: true };
    }
    var previewMod = getPreviewModule();
    if (!previewMod || typeof previewMod.inspectGlobalCss !== 'function') {
      return { enabled: false, css: '', rawLen: combinedCss.length, sanitizedCss: '', ruleCount: 0, revision: rev, libraryEnabledCount: libraryEnabledCount, conflicts: libraryConflicts, valid: false, invalidReason: 'PREVIEW_MODULE_UNAVAILABLE' };
    }
    var insp = previewMod.inspectGlobalCss(combinedCss);
    if (!insp.valid || insp.overLimit) {
      return {
        enabled: false,
        css: '',
        rawLen: combinedCss.length,
        sanitizedCss: '',
        ruleCount: insp.ruleCount || 0,
        revision: rev,
        libraryEnabledCount: libraryEnabledCount,
        conflicts: libraryConflicts,
        valid: false,
        overLimit: !!insp.overLimit,
        invalidReason: insp.overLimit ? 'GLOBAL_CSS_OVER_LIMIT' : 'GLOBAL_CSS_INVALID'
      };
    }
    return {
      enabled: true,
      css: combinedCss,
      rawLen: combinedCss.length,
      sanitizedCss: insp.sanitizedCss || '',
      ruleCount: insp.ruleCount || 0,
      revision: rev,
      libraryEnabledCount: libraryEnabledCount,
      conflicts: libraryConflicts,
      valid: true
    };
  }

  // ===== 单组件安全净化与隔离文档生成 =====
  function sanitizeAndBuildComponentSpec(rawComponentHtml, hostContainerEl, options) {
    var previewMod = getPreviewModule();
    if (!previewMod) {
      return { ok: false, reason: 'PREVIEW_MODULE_UNAVAILABLE' };
    }
    if (!global.DOMPurify || typeof global.DOMPurify.sanitize !== 'function') {
      return { ok: false, reason: 'DOMPURIFY_UNAVAILABLE' };
    }

    var sandboxCheck = typeof previewMod.checkIframeSandboxSupport === 'function'
      ? previewMod.checkIframeSandboxSupport()
      : { supported: true };
    if (!sandboxCheck || !sandboxCheck.supported) {
      return { ok: false, reason: 'IFRAME_SANDBOX_UNSUPPORTED' };
    }

    var rawHtml = String(rawComponentHtml == null ? '' : rawComponentHtml);
    if (rawHtml.length > RENDER_LIMITS.MAX_COMPONENT_HTML_LEN) {
      return { ok: false, reason: 'COMPONENT_HTML_OVER_LIMIT' };
    }

    var opts = options && typeof options === 'object' ? options : {};
    var useGlobalCss = opts.useGlobalCss !== false;
    var globalCssSpec = useGlobalCss
      ? (opts.globalCssSpec || (opts.scope ? getScopedGlobalCssSpec(opts.scope) : null))
      : null;
    var sanitizeOpts = null;
    if (useGlobalCss && globalCssSpec && globalCssSpec.enabled !== false && globalCssSpec.sanitizedCss) {
      sanitizeOpts = {
        sanitizedGlobalCss: globalCssSpec.sanitizedCss,
        globalCssRuleCount: globalCssSpec.ruleCount || 0,
        globalCssRawLen: globalCssSpec.rawLen || globalCssSpec.totalChars || globalCssSpec.sanitizedCss.length
      };
    }
    var ruleExclusiveCss = '';
    var ruleExclusiveWarnings = [];
    if (opts.localCssEnabled === true && typeof opts.localCss === 'string' && opts.localCss.trim()) {
      if (typeof previewMod.inspectGlobalCss === 'function') {
        var ruleInsp = previewMod.inspectGlobalCss(opts.localCss);
        var usedLen = sanitizeOpts ? (sanitizeOpts.globalCssRawLen || 0) : 0;
        var usedRules = sanitizeOpts ? (sanitizeOpts.globalCssRuleCount || 0) : 0;
        if (!ruleInsp.valid) {
          ruleExclusiveWarnings.push('RULE_CSS_INVALID');
        } else if (usedLen + opts.localCss.length > RENDER_LIMITS.MAX_CSS_TOTAL_LEN || usedRules + (ruleInsp.ruleCount || 0) > RENDER_LIMITS.MAX_CSS_RULES) {
          ruleExclusiveWarnings.push('RULE_CSS_OVER_LIMIT');
        } else {
          ruleExclusiveCss = ruleInsp.sanitizedCss || '';
        }
      }
    }

    var cleanRes;
    try {
      cleanRes = previewMod.sanitizeHtmlFragment(rawHtml, sanitizeOpts);
    } catch (sanitizeErr) {
      return { ok: false, reason: 'SANITIZE_EXCEPTION', error: sanitizeErr };
    }

    if (!cleanRes || cleanRes.overLimit) {
      return {
        ok: false,
        reason: (cleanRes && cleanRes.limitType) ? ('OVER_LIMIT_' + cleanRes.limitType) : 'SANITIZE_OVER_LIMIT',
        warnings: (cleanRes && cleanRes.warnings) || []
      };
    }

    if (!cleanRes.ok) {
      return {
        ok: false,
        reason: cleanRes.unavailableSanitizer ? 'DOMPURIFY_UNAVAILABLE' : 'SANITIZE_FAILED',
        warnings: cleanRes.warnings || []
      };
    }

    if (cleanRes.empty) {
      return {
        ok: true,
        empty: true,
        srcdoc: '',
        domNodeCount: 0,
        cssTotalLen: 0,
        localCssLen: 0,
        warnings: cleanRes.warnings || []
      };
    }

    var cssGuard = hardenSanitizedCssBlocks(cleanRes.sanitizedStyles);
    if (!cssGuard.ok) {
      return { ok: false, reason: cssGuard.reason, warnings: cleanRes.warnings || [] };
    }

    var verifyRes = verifySanitizedBodyInert(cleanRes.sanitizedBodyHtml);
    if (!verifyRes.ok) {
      return { ok: false, reason: 'MXSS_GUARD_' + verifyRes.reason, warnings: cleanRes.warnings || [] };
    }

    var safeResForDoc = Object.assign({}, cleanRes, {
      sanitizedStyles: cssGuard.styles,
      sanitizedRuleCss: ruleExclusiveCss
    });
    var themeInfo = typeof previewMod.resolvePreviewTheme === 'function'
      ? previewMod.resolvePreviewTheme('follow', hostContainerEl)
      : { mode: 'follow', isDark: false };
    var srcdoc = previewMod.buildIsolatedPreviewSrcdoc(safeResForDoc, themeInfo, null, { seamless: true });

    var globalUsedLen = sanitizeOpts ? sanitizeOpts.globalCssRawLen : 0;
    var compTotalCssLen = cleanRes.cssTotalLen || 0;
    var compLocalCssLen = Math.max(0, compTotalCssLen - globalUsedLen);

    var compContentSignature = computeComponentContentSignature(cleanRes.sanitizedBodyHtml || '');

    return {
      ok: true,
      empty: false,
      srcdoc: srcdoc,
      safeDocSpec: safeResForDoc,
      themeInfo: themeInfo,
      sanitizedBodyHtml: cleanRes.sanitizedBodyHtml || '',
      contentSignature: compContentSignature,
      domNodeCount: cleanRes.domNodeCount || 0,
      cssTotalLen: compTotalCssLen,
      localCssLen: compLocalCssLen,
      cssRuleCount: cleanRes.cssRuleCount || 0,
      warnings: cleanRes.warnings || [],
      isDark: !!themeInfo.isDark
    };
  }


  // ===== 12-F5：受控静态 HTML 组件 Shadow DOM 混合渲染引擎（零 innerHTML / 零用户 JS / 自然文档流） =====
  var SHADOW_SAFE_TAGS = Object.freeze({
    div: true, section: true, article: true, aside: true, header: true, footer: true,
    nav: true, main: true, details: true, summary: true, p: true, span: true,
    mark: true, strong: true, em: true, small: true, q: true, cite: true,
    b: true, i: true, u: true, s: true, del: true, code: true, pre: true,
    sub: true, sup: true, br: true, hr: true, ul: true, ol: true, li: true,
    dl: true, dt: true, dd: true, table: true, thead: true, tbody: true,
    tfoot: true, tr: true, th: true, td: true, h1: true, h2: true, h3: true,
    h4: true, h5: true, h6: true, figure: true, figcaption: true, blockquote: true
  });

  var SHADOW_SAFE_ATTRS = Object.freeze({
    'class': true,
    title: true,
    role: true,
    'aria-label': true,
    'aria-hidden': true,
    'aria-expanded': true
  });

  var SHADOW_FORBIDDEN_CSS_RE = /@import|@font-face|@charset|@namespace|url\s*\(|image-set\s*\(|expression\s*\(|behavior\s*:|-moz-binding|javascript\s*:|vbscript\s*:|data\s*:|[<>]/i;

  function sanitizeShadowCssText(rawCss) {
    var css = String(rawCss || '');
    if (!css.trim()) return { ok: true, css: '' };
    if (SHADOW_FORBIDDEN_CSS_RE.test(css)) {
      return { ok: false, reason: 'SHADOW_CSS_FORBIDDEN_TOKEN' };
    }
    if (/position\s*:\s*(?:fixed|sticky)\b/i.test(css)) {
      return { ok: false, reason: 'SHADOW_CSS_FORBIDDEN_POSITION' };
    }
    // 将顶层 html / body / :root 选择器安全重写为 :host，防止越界
    var scoped = css
      .replace(/(^|[},\s])(:root|html|body)(?=[\s{,:.#\[])/gi, '$1:host')
      .replace(/z-index\s*:\s*(-?\d+)/gi, function(_m, numStr) {
        var z = parseInt(numStr, 10);
        if (!isFinite(z)) return 'z-index: 0';
        return 'z-index: ' + Math.max(-10, Math.min(10, z));
      });
    return { ok: true, css: scoped };
  }

  function validateShadowInlineDecl(rawProp, rawVal) {
    var prop = String(rawProp || '').trim().toLowerCase();
    var val = String(rawVal || '').trim();
    if (!prop || !val) return { ok: false };
    if (!/^[a-z-]+$/.test(prop)) return { ok: false };
    if (SHADOW_FORBIDDEN_CSS_RE.test(val) || /!important/i.test(val)) return { ok: false };
    if (prop === 'position' && /^(?:fixed|sticky)$/i.test(val)) return { ok: false };
    if (prop === 'z-index') {
      var z = parseInt(val, 10);
      if (!isFinite(z)) return { ok: false };
      return { ok: true, prop: prop, value: String(Math.max(-10, Math.min(10, z))) };
    }
    if (prop === 'behavior' || prop === '-moz-binding' || prop === 'content') return { ok: false };
    return { ok: true, prop: prop, value: val };
  }

  function buildShadowBaseThemeCss(isDark) {
    var text = isDark ? '#f4f4f5' : '#1f2328';
    var sub = isDark ? '#a1a1aa' : '#64748b';
    var surface = isDark ? '#27272a' : '#f8fafc';
    var border = isDark ? 'rgba(255,255,255,0.12)' : 'rgba(15,23,42,0.10)';
    var accent = isDark ? '#f472b6' : '#db2777';
    return [
      ':host {',
      '  display: block;',
      '  width: 100%;',
      '  max-width: 100%;',
      '  min-width: 0;',
      '  contain: layout style;',
      '  container-type: inline-size;',
      '  container-name: aiw-regex;',
      '  background: transparent;',
      '  color: ' + text + ';',
      '  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif;',
      '  font-size: 14px;',
      '  line-height: 1.55;',
      '  overflow-wrap: anywhere;',
      '  word-break: break-word;',
      '  --aiw-pv-bg: transparent;',
      '  --aiw-pv-surface: ' + surface + ';',
      '  --aiw-pv-text: ' + text + ';',
      '  --aiw-pv-sub: ' + sub + ';',
      '  --aiw-pv-border: ' + border + ';',
      '  --aiw-pv-accent: ' + accent + ';',
      '}',
      '.aiw-shadow-comp-root { display: block; width: 100%; max-width: 100%; min-width: 0; container-type: inline-size; container-name: aiw-regex; }',
      '*, *::before, *::after { box-sizing: border-box; }',
      'p { margin: 0 0 8px 0; }',
      'p:last-child { margin-bottom: 0; }',
      'details { border: 1px solid ' + border + '; border-radius: 8px; padding: 8px 12px; background: ' + surface + '; margin: 6px 0; }',
      'summary { cursor: pointer; font-weight: 600; }',
      'table { border-collapse: collapse; max-width: 100%; }',
      'th, td { border: 1px solid ' + border + '; padding: 6px 8px; text-align: left; }',
      'pre, code { font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace; font-size: 12.5px; }',
      '.aiw-rt-collapsed, .aiw-rt-tab-inactive { display: none !important; }'
    ].join('\n');
  }

  function cloneInertSubtreeToSafeNodes(sourceParent, targetParent, doc, state, maxNodes) {
    var children = sourceParent.childNodes || [];
    for (var i = 0; i < children.length; i++) {
      if (state.count >= maxNodes) {
        return { ok: false, reason: 'SHADOW_MAX_NODES_EXCEEDED' };
      }
      var node = children[i];
      if (!node) continue;
      if (node.nodeType === 3) {
        // 文本节点：严格使用 createTextNode
        targetParent.appendChild(doc.createTextNode(node.nodeValue || ''));
        continue;
      }
      if (node.nodeType === 8) {
        // 忽略注释节点
        continue;
      }
      if (node.nodeType !== 1) {
        return { ok: false, reason: 'SHADOW_UNSUPPORTED_NODE_TYPE' };
      }
      var tag = String(node.tagName || '').toLowerCase();
      if (!tag || tag.indexOf('-') !== -1 || !SHADOW_SAFE_TAGS[tag]) {
        return { ok: false, reason: 'SHADOW_DISALLOWED_TAG:' + tag };
      }
      // 严禁非 HTML 命名空间（防御 svg/math mXSS）
      if (node.namespaceURI && node.namespaceURI !== 'http://www.w3.org/1999/xhtml') {
        return { ok: false, reason: 'SHADOW_DISALLOWED_NS' };
      }
      state.count += 1;
      var el = doc.createElement(tag);

      var attrs = node.attributes || [];
      for (var ai = 0; ai < attrs.length; ai++) {
        var attr = attrs[ai];
        var aName = String(attr.name || '').toLowerCase();
        var aVal = String(attr.value == null ? '' : attr.value);
        if (!aName) continue;
        // 严禁事件处理器、导航/资源加载属性、以及 id/name（防 DOM Clobbering）
        if (aName.indexOf('on') === 0) {
          return { ok: false, reason: 'SHADOW_EVENT_ATTR:' + aName };
        }
        if (aName === 'id' || aName === 'name') {
          continue;
        }
        if (aName === 'style') {
          var decls = parseCssDeclarationsIntoList(aVal);
          for (var di = 0; di < decls.length; di++) {
            var vd = validateShadowInlineDecl(decls[di].prop, decls[di].value);
            if (!vd.ok) {
              return { ok: false, reason: 'SHADOW_UNSAFE_INLINE_STYLE:' + decls[di].prop };
            }
            el.style.setProperty(vd.prop, vd.value);
          }
          continue;
        }
        if (aName === 'open' && tag === 'details') {
          el.setAttribute('open', '');
          continue;
        }
        if ((aName === 'colspan' || aName === 'rowspan') && (tag === 'td' || tag === 'th')) {
          var spanNum = parseInt(aVal, 10);
          if (isFinite(spanNum) && spanNum >= 1 && spanNum <= 20) {
            el.setAttribute(aName, String(spanNum));
          }
          continue;
        }
        if (SHADOW_SAFE_ATTRS[aName]) {
          el.setAttribute(aName, aVal);
          continue;
        }
        if (aName.indexOf('data-') === 0 && aName.indexOf('data-aiw-') !== 0) {
          if (/javascript\s*:|url\s*\(|<script/i.test(aVal)) {
            return { ok: false, reason: 'SHADOW_UNSAFE_DATA_ATTR' };
          }
          el.setAttribute(aName, aVal);
          continue;
        }
        // 其他未知属性（如 href/src/formaction 等）直接回退 iframe
        return { ok: false, reason: 'SHADOW_DISALLOWED_ATTR:' + aName };
      }

      var subRes = cloneInertSubtreeToSafeNodes(node, el, doc, state, maxNodes);
      if (!subRes.ok) return subRes;
      targetParent.appendChild(el);
    }
    return { ok: true };
  }

  function tryRenderIntoShadowRoot(shadowRoot, spec, opts) {
    if (!shadowRoot || typeof document === 'undefined' || !spec) {
      return { ok: false, reason: 'SHADOW_UNAVAILABLE' };
    }
    var docSpec = spec.safeDocSpec || spec;
    var rawBodyHtml = String(docSpec.sanitizedBodyHtml || spec.sanitizedBodyHtml || '');
    if (!rawBodyHtml.trim()) {
      return { ok: false, reason: 'SHADOW_EMPTY_BODY' };
    }

    // 1. 先校验并净化全局 CSS 与局部 CSS
    var cssBlocks = [];
    if (typeof docSpec.sanitizedGlobalCss === 'string' && docSpec.sanitizedGlobalCss.trim()) {
      var gRes = sanitizeShadowCssText(docSpec.sanitizedGlobalCss);
      if (!gRes.ok) return gRes;
      cssBlocks.push({ attr: 'data-aiw-global-css', css: gRes.css });
    }
    if (typeof docSpec.sanitizedRuleCss === 'string' && docSpec.sanitizedRuleCss.trim()) {
      var rRes = sanitizeShadowCssText(docSpec.sanitizedRuleCss);
      if (!rRes.ok) return rRes;
      cssBlocks.push({ attr: 'data-aiw-rule-css', css: rRes.css });
    }
    var localStyles = Array.isArray(docSpec.sanitizedStyles) ? docSpec.sanitizedStyles : [];
    for (var si = 0; si < localStyles.length; si++) {
      var lRes = sanitizeShadowCssText(localStyles[si]);
      if (!lRes.ok) return lRes;
      if (lRes.css) cssBlocks.push({ attr: 'data-aiw-local-css', css: lRes.css });
    }

    // 2. 在惰性文档中解析净化后的 HTML，绝不把原始字符串赋值给宿主或 ShadowRoot 的 innerHTML
    var inertDoc;
    try {
      inertDoc = document.implementation.createHTMLDocument('');
    } catch (_) {
      return { ok: false, reason: 'SHADOW_NO_INERT_DOC' };
    }
    var inertContainer = inertDoc.createElement('div');
    inertContainer.innerHTML = rawBodyHtml;

    var frag = document.createDocumentFragment();
    var nodeState = { count: 0 };
    var cloneRes = cloneInertSubtreeToSafeNodes(inertContainer, frag, document, nodeState, RENDER_LIMITS.MAX_DOM_NODES);
    if (!cloneRes.ok) {
      return cloneRes;
    }

    // 3. 安全构建 ShadowRoot 内容（全走 createElement + textContent）
    while (shadowRoot.firstChild) {
      shadowRoot.removeChild(shadowRoot.firstChild);
    }
    var baseStyle = document.createElement('style');
    baseStyle.setAttribute('data-aiw-base-theme', 'true');
    baseStyle.textContent = buildShadowBaseThemeCss(!!(spec.themeInfo ? spec.themeInfo.isDark : spec.isDark));
    shadowRoot.appendChild(baseStyle);

    for (var bi = 0; bi < cssBlocks.length; bi++) {
      var stEl = document.createElement('style');
      stEl.setAttribute(cssBlocks[bi].attr, 'true');
      stEl.textContent = cssBlocks[bi].css;
      shadowRoot.appendChild(stEl);
    }

    var wrapEl = document.createElement('div');
    wrapEl.className = 'aiw-shadow-comp-root';
    wrapEl.appendChild(frag);
    shadowRoot.appendChild(wrapEl);

    return { ok: true, nodeCount: nodeState.count };
  }

  function tryBuildShadowStaticComponent(spec) {
    if (typeof document === 'undefined' || !spec) {
      return { ok: false, reason: 'NO_DOM' };
    }
    var hostEl = document.createElement('div');
    if (typeof hostEl.attachShadow !== 'function') {
      return { ok: false, reason: 'SHADOW_NOT_SUPPORTED' };
    }
    hostEl.className = 'aiw-regex-shadow-host';
    var shadowRoot;
    try {
      shadowRoot = hostEl.attachShadow({ mode: 'closed' });
    } catch (_) {
      return { ok: false, reason: 'SHADOW_ATTACH_FAILED' };
    }
    var renderRes = tryRenderIntoShadowRoot(shadowRoot, spec);
    if (!renderRes.ok) {
      return renderRes;
    }
    return {
      ok: true,
      hostEl: hostEl,
      shadowRoot: shadowRoot,
      nodeCount: renderRes.nodeCount
    };
  }

  // ===== 全局活跃 iframe 登记与上限控制 =====
  function unregisterIframeRecord(record) {
    if (!record) return;
    var idx = _activeIframeRegistry.indexOf(record);
    if (idx !== -1) {
      _activeIframeRegistry.splice(idx, 1);
    }
    if (record.iframeEl) {
      try {
        record.iframeEl.onload = null;
        record.iframeEl.onerror = null;
        record.iframeEl.removeAttribute('srcdoc');
        if (record.iframeEl.parentNode) {
          record.iframeEl.parentNode.removeChild(record.iframeEl);
        }
      } catch (_) {}
      record.iframeEl = null;
    }
  }

  function evictOldestActiveIframeIfNeeded(neededSlots) {
    var countNeeded = Number(neededSlots) || 1;
    while (_activeIframeRegistry.length + countNeeded > RENDER_LIMITS.MAX_ACTIVE_IFRAMES && _activeIframeRegistry.length > 0) {
      var oldest = _activeIframeRegistry[0];
      if (!oldest) {
        _activeIframeRegistry.shift();
        continue;
      }
      var ctrl = oldest.controller;
      if (ctrl && typeof ctrl._evictToFallback === 'function') {
        ctrl._evictToFallback('ACTIVE_IFRAME_BUDGET_EVICTED');
      } else {
        unregisterIframeRecord(oldest);
      }
    }
  }

  // ===== 公共消息渲染控制器（单条消息正文区域专属实例） =====
  function createMessageRenderController(options) {
    var opts = options && typeof options === 'object' ? options : {};
    _controllerSeq += 1;
    var controllerId = 'rc_' + _controllerSeq;
    var cleanScope = normalizeStrictScope(opts.scope);
    var contextId = String(opts.contextId || '').trim();
    var conversationId = String(opts.conversationId || '').trim();
    var messageId = String(opts.messageId || '').trim();
    var expectedRevision = opts.messageRevision != null ? String(opts.messageRevision) : '';
    var currentMessageRevision = expectedRevision;
    var currentRuleEpoch = Number(opts.ruleEpoch) || 0;
    var containerEl = opts.container || null;
    var renderFallbackMarkdown = typeof opts.renderFallbackMarkdown === 'function'
      ? opts.renderFallbackMarkdown
      : null;

    var disposed = false;
    var activeIframeRecords = [];
    var cleanupCallbacks = [];
    var renderedEntries = [];
    var waitingSlotEl = null;
    var tailChunkEl = null;
    var lastRawContent = opts.rawContent != null ? String(opts.rawContent) : '';
    var lastState = {
      controllerId: controllerId,
      scope: cleanScope || null,
      contextId: contextId,
      conversationId: conversationId,
      messageId: messageId,
      disposed: false,
      mode: 'idle',
      lastStatus: 'idle',
      fallbackReason: null,
      componentCount: 0,
      domNodeCount: 0,
      cssTotalLen: 0,
      styleRevision: 0,
      waitingComponent: false,
      iframeCreateCount: 0,
      iframeReuseCount: 0,
      interactionInstanceIds: [],
      warnings: []
    };

    function unregisterInteractionEntry(entry) {
      if (!entry || !entry.interactionInstanceId) return;
      var iMod = getInteractionModule();
      if (iMod) {
        try { iMod.unregisterComponentInstance(entry.interactionInstanceId); } catch (_) {}
      }
      entry.interactionInstanceId = null;
    }

    function clearControllerBindings() {
      for (var ei = 0; ei < renderedEntries.length; ei++) {
        unregisterInteractionEntry(renderedEntries[ei]);
      }
      for (var i = 0; i < cleanupCallbacks.length; i++) {
        try { cleanupCallbacks[i](); } catch (_) {}
      }
      cleanupCallbacks = [];
      for (var j = 0; j < activeIframeRecords.length; j++) {
        unregisterIframeRecord(activeIframeRecords[j]);
      }
      activeIframeRecords = [];
      renderedEntries = [];
      lastState.interactionInstanceIds = [];
      if (waitingSlotEl && waitingSlotEl.parentNode) {
        try { waitingSlotEl.parentNode.removeChild(waitingSlotEl); } catch (_) {}
      }
      waitingSlotEl = null;
      if (tailChunkEl && tailChunkEl.parentNode) {
        try { tailChunkEl.parentNode.removeChild(tailChunkEl); } catch (_) {}
      }
      tailChunkEl = null;
    }

    function writeSafeFallbackDom(rawText, reason) {
      if (disposed || !containerEl) return;
      clearControllerBindings();
      var safeStr = rawText == null ? '' : String(rawText);
      if (renderFallbackMarkdown) {
        containerEl.innerHTML = safeStr ? renderFallbackMarkdown(safeStr) : '';
      } else {
        containerEl.textContent = safeStr;
      }
      lastState.mode = 'fallback';
      lastState.fallbackReason = reason || null;
      lastState.componentCount = 0;
      lastState.domNodeCount = 0;
      lastState.cssTotalLen = 0;
      lastState.waitingComponent = false;
    }

    function renderSafeFallback(rawText, reason) {
      if (disposed) {
        return { rendered: false, reason: 'CONTROLLER_DISPOSED' };
      }
      if (rawText != null) {
        lastRawContent = String(rawText);
      }
      writeSafeFallbackDom(lastRawContent, reason || 'EXPLICIT_FALLBACK');
      lastState.lastStatus = 'fallback';
      return { rendered: true, mode: 'fallback', reason: lastState.fallbackReason };
    }

    function verifyPresentationMatchesController(pres) {
      if (!pres || typeof pres !== 'object') return 'INVALID_PRESENTATION';
      if (!cleanScope || pres.scope !== cleanScope) return 'SCOPE_MISMATCH';
      if (contextId && pres.contextId !== contextId) return 'CONTEXT_MISMATCH';
      if (conversationId && pres.conversationId !== conversationId) return 'CONVERSATION_MISMATCH';
      if (messageId && pres.messageId !== messageId) return 'MESSAGE_ID_MISMATCH';
      if (expectedRevision && pres.messageRevision && pres.messageRevision !== expectedRevision) {
        return 'REVISION_MISMATCH';
      }
      var pipe = getPipelineModule();
      if (pres.stale || pres.status === 'stale' || pres.status === 'cancelled') {
        return 'STALE_PRESENTATION';
      }
      if (pipe && pipe.isPresentationStale(pres)) {
        return 'STALE_PRESENTATION';
      }
      return null;
    }

    function buildComponentMatchIdentity(item, revNum) {
      return [
        cleanScope,
        contextId,
        conversationId,
        messageId,
        item && item.inlineCompact ? '1' : '0',
        String(Number(revNum) || 0),
        (item && item.spec && item.spec.srcdoc) ? item.spec.srcdoc : ''
      ].join('\u0000');
    }

    function buildComponentSlotKey(item, compOrdinal) {
      return [
        cleanScope,
        contextId,
        conversationId,
        messageId,
        String(compOrdinal || 0),
        item && item.inlineCompact ? '1' : '0'
      ].join('\u0000');
    }

    function estimateSafeComponentHeightPx(spec, isCompact) {
      var html = String((spec && spec.sanitizedBodyHtml) || '');
      var css = Array.isArray(spec && spec.sanitizedStyles) ? spec.sanitizedStyles.join('\n') : '';
      if (isCompact) {
        var cLines = (html.match(/<br\s*\/?>/gi) || []).length + 1;
        return Math.max(36, Math.min(120, Math.round(cLines * 26 + 10)));
      }
      var maxExplicitH = 0;
      var hRegex = /(?:min-height|height)\s*:\s*([0-9]+(?:\.[0-9]+)?)px/gi;
      var hm;
      while ((hm = hRegex.exec(css)) !== null) {
        var hv = Number(hm[1]);
        if (isFinite(hv) && hv > maxExplicitH && hv <= 900) maxExplicitH = hv;
      }
      var blockTags = (html.match(/<(?:div|section|article|header|footer|p|li|tr|details|blockquote|h[1-6])\b/gi) || []).length;
      var brTags = (html.match(/<br\s*\/?>/gi) || []).length;
      var plainText = html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
      var textRows = Math.ceil(plainText.length / 28);
      var est = Math.max(
        maxExplicitH ? Math.round(maxExplicitH + 20) : 0,
        Math.round(Math.max(blockTags * 28, textRows * 22) + brTags * 20 + 24)
      );
      return Math.max(56, Math.min(640, est));
    }

    function createComponentDomEntry(item, revNum, identityKey, slotKey, existingInstanceId, msgRevVal, ruleEpochVal) {
      var slot = document.createElement('div');
      slot.className = 'aiw-regex-comp-slot is-seamless' + (item.inlineCompact ? ' is-compact' : '');
      slot.setAttribute('data-regex-comp-scope', cleanScope);

      var interactionInstanceId = existingInstanceId || null;
      var iMod = getInteractionModule();
      var previewMod = getPreviewModule();
      var compMod = getComponentsModule();
      var preDescriptor = null;

      if (iMod && typeof iMod.parseDeclarativeDescriptor === 'function') {
        try {
          preDescriptor = iMod.parseDeclarativeDescriptor((item && item.spec && item.spec.sanitizedBodyHtml) || '');
        } catch (_) {
          preDescriptor = null;
        }
      }

      if (!interactionInstanceId && iMod && cleanScope && contextId && conversationId && messageId) {
        var defaultTab = (preDescriptor && preDescriptor.ok && Array.isArray(preDescriptor.tabs) && preDescriptor.tabs.length > 0)
          ? preDescriptor.tabs[0]
          : null;
        var regRes = iMod.registerComponentInstance({
          scope: cleanScope,
          contextId: contextId,
          conversationId: conversationId,
          messageId: messageId,
          messageRevision: msgRevVal || '',
          ruleEpoch: Number(ruleEpochVal) || 0,
          styleRevision: revNum,
          componentSlotKey: slotKey || '',
          contentSignature: (item && item.spec && item.spec.contentSignature) || '',
          descriptor: (preDescriptor && preDescriptor.ok) ? preDescriptor : undefined,
          sanitizedBodyHtml: (item && item.spec && item.spec.sanitizedBodyHtml) || '',
          initialActiveTab: defaultTab
        });
        if (regRes && regRes.ok && regRes.instanceId) {
          interactionInstanceId = regRes.instanceId;
        }
      }
      if (interactionInstanceId) {
        slot.setAttribute('data-regex-comp-instance-id', interactionInstanceId);
      }

      function getCurrentInstRecord() {
        if (!iMod || !interactionInstanceId || typeof iMod.getComponentInstance !== 'function') return null;
        return iMod.getComponentInstance(interactionInstanceId);
      }

      var initialInst = getCurrentInstRecord();
      var hasInteractiveDeclInitial = !!(
        ((initialInst && initialInst.descriptor) || preDescriptor) &&
        ((Array.isArray(((initialInst && initialInst.descriptor) || preDescriptor).controlledTargets) && ((initialInst && initialInst.descriptor) || preDescriptor).controlledTargets.length > 0) ||
         (Array.isArray(((initialInst && initialInst.descriptor) || preDescriptor).tabs) && ((initialInst && initialInst.descriptor) || preDescriptor).tabs.length > 0))
      );

      // 12-F5 混合渲染路径 C：纯静态安全 HTML 组件优先走受控 Shadow DOM（自然文档流、零滚动条、零固定高度）
      var shadowBuilt = (!hasInteractiveDeclInitial)
        ? tryBuildShadowStaticComponent(item && item.spec)
        : { ok: false, reason: 'INTERACTIVE_DECLARATIVE_USES_PROJECTION' };

      var iframe = null;
      var applyProjectedSrcdoc = function() {};
      var rec = null;

      if (shadowBuilt && shadowBuilt.ok) {
        slot.className = 'aiw-regex-comp-slot is-seamless is-shadow-static' + (item.inlineCompact ? ' is-compact' : '');
        slot.setAttribute('data-regex-render-path', 'shadow-static');
        slot.appendChild(shadowBuilt.hostEl);
      } else {
        // 兼容回退路径 D：复杂/声明式交互/不满足白名单的组件继续走严格 sandbox="" iframe
        slot.setAttribute('data-regex-render-path', 'iframe-sandbox');
        if (shadowBuilt && shadowBuilt.reason) {
          slot.setAttribute('data-regex-fallback-reason', shadowBuilt.reason);
        }

        var frameWrap = document.createElement('div');
        frameWrap.className = 'aiw-regex-comp-frame-wrap';

        iframe = document.createElement('iframe');
        // 严格安全顺序：挂载前先锁定空 sandbox 与 referrerpolicy，禁止 scripts/same-origin/popups/forms/downloads/top-navigation
        iframe.setAttribute('sandbox', '');
        iframe.setAttribute('referrerpolicy', 'no-referrer');
        iframe.setAttribute('loading', 'lazy');
        iframe.setAttribute('title', '消息美化组件展示区');
        iframe.className = 'aiw-regex-comp-iframe is-seamless' + (item.inlineCompact ? ' is-compact' : '');
        iframe.style.height = estimateSafeComponentHeightPx(item && item.spec, !!(item && item.inlineCompact)) + 'px';
        iframe.setAttribute('data-regex-scope', cleanScope);
        iframe.setAttribute('data-regex-msg-id', messageId);

        applyProjectedSrcdoc = function(liveState, liveDesc) {
          if (!previewMod || typeof previewMod.buildIsolatedPreviewSrcdoc !== 'function' || !item || !item.spec) {
            return;
          }
          var docSpec = item.spec.safeDocSpec || { sanitizedBodyHtml: item.spec.sanitizedBodyHtml || '', sanitizedStyles: [] };
          var themeInfo = item.spec.themeInfo || { mode: 'follow', isDark: !!item.spec.isDark };
          var desc = liveDesc || preDescriptor;
          var hasInteractiveDecl = !!(
            desc &&
            ((Array.isArray(desc.controlledTargets) && desc.controlledTargets.length > 0) ||
             (Array.isArray(desc.tabs) && desc.tabs.length > 0))
          );
          if (!hasInteractiveDecl || !liveState) {
            iframe.srcdoc = item.spec.srcdoc;
            return;
          }
          iframe.srcdoc = previewMod.buildIsolatedPreviewSrcdoc(docSpec, themeInfo, {
            controlledTargets: desc.controlledTargets || [],
            declaredTabs: desc.tabs || [],
            expandedTargets: Array.isArray(liveState.expandedTargets) ? liveState.expandedTargets : [],
            activeTab: liveState.activeTab || null
          }, { seamless: true });
        };

        if (initialInst && initialInst.state) {
          applyProjectedSrcdoc(initialInst.state, initialInst.descriptor || preDescriptor);
        } else {
          iframe.srcdoc = item.spec.srcdoc;
        }

        frameWrap.appendChild(iframe);
        slot.appendChild(frameWrap);
      }

      var controlsHandle = null;
      var activeDesc = (initialInst && initialInst.descriptor) || preDescriptor;
      if (
        !item.inlineCompact &&
        compMod &&
        iMod &&
        interactionInstanceId &&
        activeDesc &&
        ((Array.isArray(activeDesc.triggers) && activeDesc.triggers.length > 0) ||
         (Array.isArray(activeDesc.tabs) && activeDesc.tabs.length > 0))
      ) {
        controlsHandle = compMod.mountDeclarativeControls({
          container: slot,
          descriptor: activeDesc,
          initialActiveTab: initialInst && initialInst.state ? initialInst.state.activeTab : null,
          initialState: initialInst ? initialInst.state : null,
          interactionBinding: {
            interactionModule: iMod,
            getInstanceId: function() { return interactionInstanceId; },
            getComponentGeneration: function() {
              var cur = getCurrentInstRecord();
              return cur && cur.identity ? cur.identity.componentGeneration : 1;
            },
            getTrustedContext: function() {
              var cur = getCurrentInstRecord();
              if (cur && cur.identity) {
                return Object.freeze({
                  scope: cur.identity.scope,
                  contextId: cur.identity.contextId,
                  contextToken: cur.identity.contextToken,
                  conversationId: cur.identity.conversationId,
                  messageId: cur.identity.messageId,
                  messageRevision: cur.identity.messageRevision
                });
              }
              return {
                scope: cleanScope,
                contextId: contextId,
                conversationId: conversationId,
                messageId: messageId
              };
            },
            onStateChange: function(nextState) {
              var cur = getCurrentInstRecord();
              applyProjectedSrcdoc(nextState, cur ? cur.descriptor : activeDesc);
              if (controlsHandle) controlsHandle.syncFromState(nextState);
            }
          }
        });
      }

      // 12-F4：正式聊天采用无痕嵌入，不再渲染常驻「隔离组件 / 展开高度 / 收起高度」操作栏
      var barCleanupFn = null;

      var cleanupFn = function() {
        if (barCleanupFn) {
          try { barCleanupFn(); } catch (_) {}
        }
        if (controlsHandle && typeof controlsHandle.destroy === 'function') {
          try { controlsHandle.destroy(); } catch (_) {}
          controlsHandle = null;
        }
      };

      if (iframe) {
        rec = {
          controller: controllerApi,
          scope: cleanScope,
          messageId: messageId,
          iframeEl: iframe
        };
        lastState.iframeCreateCount += 1;
      }

      return {
        type: 'component',
        identityKey: identityKey,
        slotKey: slotKey || '',
        contentSignature: (item && item.spec && item.spec.contentSignature) || '',
        styleRevision: revNum,
        ruleEpoch: Number(ruleEpochVal) || 0,
        messageRevision: msgRevVal || '',
        interactionInstanceId: interactionInstanceId,
        el: slot,
        iframeRecord: rec,
        cleanupFn: cleanupFn,
        _refreshInteractionUi: function() {
          var cur = getCurrentInstRecord();
          if (cur && cur.state) {
            applyProjectedSrcdoc(cur.state, cur.descriptor || activeDesc);
            if (controlsHandle) controlsHandle.syncFromState(cur.state);
          }
        },
        createdNew: true
      };
    }

    function reconcileContainerNodes(desiredNodes) {
      if (!containerEl) return;
      var desiredSet = new Set(desiredNodes);
      var existingChildren = Array.prototype.slice.call(containerEl.children || []);
      // 先移除不在目标列表中的多余子节点（保证仍在目标列表中的 iframe 不被意外卸载）
      for (var r = 0; r < existingChildren.length; r++) {
        var child = existingChildren[r];
        if (!desiredSet.has(child) && child.parentNode === containerEl) {
          containerEl.removeChild(child);
        }
      }
      // 清除孤立文本节点（仅当先前整块 fallback markdown 直接写入 containerEl 时可能存在）
      var rawChildNodes = Array.prototype.slice.call(containerEl.childNodes || []);
      for (var t = 0; t < rawChildNodes.length; t++) {
        var cn = rawChildNodes[t];
        if (cn.nodeType !== 1 && cn.parentNode === containerEl) {
          containerEl.removeChild(cn);
        }
      }
      // 原地按目标顺序校验位置，若元素已在正确位置则绝不重新插入
      for (var idx = 0; idx < desiredNodes.length; idx++) {
        var wantEl = desiredNodes[idx];
        var curAtIdx = containerEl.children[idx] || null;
        if (curAtIdx !== wantEl) {
          containerEl.insertBefore(wantEl, curAtIdx);
        }
      }
    }

    function reconcileSegmentsIntoContainer(segments, rawContent, options) {
      var optsObj = options && typeof options === 'object' ? options : {};
      var waitingInfo = optsObj.pendingComponent || null;
      var tailText = typeof optsObj.streamingTailText === 'string' ? optsObj.streamingTailText : '';
      var isStreamingMode = !!optsObj.isStreamingMode;

      var componentSegments = segments.filter(function(s) { return s.type === 'component'; });

      // 若完全是普通文本 / Markdown / 安全行内样式 / 代码块且无等待提示，复用宿主安全渲染路径（零 iframe 配额占用、无多余边框）
      if (componentSegments.length === 0 && !waitingInfo && !tailText) {
        var plainText = segments.map(function(s) { return s.text || ''; }).join('');
        clearControllerBindings();
        if (plainText === '') {
          containerEl.innerHTML = '';
          lastState.mode = 'empty';
          lastState.lastStatus = 'ready';
          lastState.fallbackReason = null;
          lastState.componentCount = 0;
          lastState.domNodeCount = 0;
          lastState.cssTotalLen = 0;
          lastState.waitingComponent = false;
          lastState.warnings = [];
          return { rendered: true, mode: 'empty', waitingComponent: false };
        }
        var mdGlobalCssSpec = getScopedGlobalCssSpec(cleanScope);
        var hostRenderRes = renderMarkdownWithHostInlineIntoElement(containerEl, plainText, renderFallbackMarkdown, mdGlobalCssSpec);
        lastState.mode = hostRenderRes.inlineTokenCount > 0 ? 'markdown_inline' : 'markdown';
        lastState.lastStatus = 'ready';
        lastState.fallbackReason = null;
        lastState.componentCount = 0;
        lastState.domNodeCount = 0;
        lastState.cssTotalLen = 0;
        lastState.waitingComponent = false;
        lastState.warnings = [];
        return { rendered: true, mode: lastState.mode, waitingComponent: false, inlineTokenCount: hostRenderRes.inlineTokenCount };
      }

      if (componentSegments.length > RENDER_LIMITS.MAX_COMPONENTS_PER_MESSAGE) {
        writeSafeFallbackDom(rawContent, 'COMPONENT_COUNT_OVER_LIMIT');
        lastState.lastStatus = 'fallback';
        return { rendered: true, mode: 'fallback', reason: 'COMPONENT_COUNT_OVER_LIMIT' };
      }

      var activeGlobalCssSpec = getScopedGlobalCssSpec(cleanScope);
      var currentStyleRev = activeGlobalCssSpec ? activeGlobalCssSpec.revision : 0;
      lastState.styleRevision = currentStyleRev;

      // 预先全部完成所有组件的安全净化与 mXSS 复核；任意一处超出安全边界立即整条回退，绝不半截渲染
      var specs = [];
      var totalDomNodes = 0;
      var totalLocalCssLen = 0;
      var globalSharedCssLen = (activeGlobalCssSpec && activeGlobalCssSpec.enabled && activeGlobalCssSpec.sanitizedCss)
        ? (activeGlobalCssSpec.rawLen || activeGlobalCssSpec.sanitizedCss.length)
        : 0;
      var allWarnings = [];
      var neededCompCount = 0;

      for (var si = 0; si < segments.length; si++) {
        var seg = segments[si];
        if (seg.type !== 'component') {
          specs.push({ type: 'markdown', text: seg.text });
          continue;
        }
        var compSpec = sanitizeAndBuildComponentSpec(seg.rawHtml, containerEl, {
          scope: cleanScope,
          globalCssSpec: activeGlobalCssSpec
        });
        if (!compSpec.ok) {
          writeSafeFallbackDom(rawContent, compSpec.reason || 'COMPONENT_SANITIZE_FAILED');
          lastState.lastStatus = 'fallback';
          lastState.warnings = compSpec.warnings || [];
          return { rendered: true, mode: 'fallback', reason: lastState.fallbackReason };
        }
        totalDomNodes += compSpec.domNodeCount || 0;
        totalLocalCssLen += compSpec.localCssLen != null ? compSpec.localCssLen : (compSpec.cssTotalLen || 0);
        if (totalDomNodes > RENDER_LIMITS.MAX_DOM_NODES) {
          writeSafeFallbackDom(rawContent, 'MESSAGE_DOM_NODES_OVER_LIMIT');
          lastState.lastStatus = 'fallback';
          return { rendered: true, mode: 'fallback', reason: 'MESSAGE_DOM_NODES_OVER_LIMIT' };
        }
        if ((globalSharedCssLen + totalLocalCssLen) > RENDER_LIMITS.MAX_CSS_TOTAL_LEN) {
          writeSafeFallbackDom(rawContent, 'MESSAGE_CSS_OVER_LIMIT');
          lastState.lastStatus = 'fallback';
          return { rendered: true, mode: 'fallback', reason: 'MESSAGE_CSS_OVER_LIMIT' };
        }
        if (compSpec.warnings && compSpec.warnings.length) {
          for (var w = 0; w < compSpec.warnings.length; w++) {
            if (allWarnings.indexOf(compSpec.warnings[w]) === -1) {
              allWarnings.push(compSpec.warnings[w]);
            }
          }
        }
        if (!compSpec.empty) {
          neededCompCount += 1;
        }
        specs.push({
          type: 'component',
          inlineCompact: !!seg.inlineCompact,
          spec: compSpec
        });
      }

      var totalCssLen = neededCompCount > 0 ? (globalSharedCssLen + totalLocalCssLen) : 0;

      // 建立内容 + 样式版本 + 上下文身份严格匹配的现有组件与正文块复用池（绝不仅靠数组下标复用）
      var prevCompPool = Object.create(null);
      var prevSlotPool = Object.create(null);
      var prevMdEntries = [];
      for (var pe = 0; pe < renderedEntries.length; pe++) {
        var oldEntry = renderedEntries[pe];
        if (oldEntry.type === 'component' && oldEntry.el && oldEntry.iframeRecord && oldEntry.iframeRecord.iframeEl) {
          if (!prevCompPool[oldEntry.identityKey]) prevCompPool[oldEntry.identityKey] = [];
          prevCompPool[oldEntry.identityKey].push(oldEntry);
          if (oldEntry.slotKey) {
            if (!prevSlotPool[oldEntry.slotKey]) prevSlotPool[oldEntry.slotKey] = [];
            prevSlotPool[oldEntry.slotKey].push(oldEntry);
          }
        } else if (oldEntry.type === 'markdown' && oldEntry.el) {
          prevMdEntries.push(oldEntry);
        }
      }

      var nextEntries = [];
      var reusedEntrySet = new Set();
      var transferredInstanceSet = new Set();
      var newlyNeededIframeCount = 0;
      var plannedActions = [];
      var mdReuseCursor = 0;
      var compOrdinal = 0;
      var activeInteractionMod = getInteractionModule();
      var activeRuleEpochVal = optsObj.ruleEpoch != null ? Number(optsObj.ruleEpoch) || 0 : currentRuleEpoch;
      var activeMsgRevVal = optsObj.messageRevision != null ? String(optsObj.messageRevision) : currentMessageRevision;

      for (var k = 0; k < specs.length; k++) {
        var item = specs[k];
        if (item.type === 'markdown') {
          var mdText = String(item.text || '');
          if (!mdText.trim()) continue;
          var reusedMd = null;
          if (mdReuseCursor < prevMdEntries.length) {
            reusedMd = prevMdEntries[mdReuseCursor++];
          }
          plannedActions.push({ kind: 'markdown', text: mdText, reuse: reusedMd });
          continue;
        }

        if (item.spec.empty) continue;

        var idKey = buildComponentMatchIdentity(item, currentStyleRev);
        var slotKey = buildComponentSlotKey(item, compOrdinal++);
        var poolArr = prevCompPool[idKey];
        var matchedOld = (poolArr && poolArr.length > 0) ? poolArr.shift() : null;
        if (matchedOld) {
          reusedEntrySet.add(matchedOld);
          lastState.iframeReuseCount += 1;
          // 同步组件交互实例代次与权限（若规则或消息修订版本变更，将自动递增值代次并重置旧状态）
          if (activeInteractionMod && matchedOld.interactionInstanceId) {
            var reuseSyncRes = activeInteractionMod.syncComponentInstance(matchedOld.interactionInstanceId, {
              scope: cleanScope,
              styleRevision: currentStyleRev,
              ruleEpoch: activeRuleEpochVal,
              messageRevision: activeMsgRevVal,
              contentSignature: item.spec.contentSignature,
              sanitizedBodyHtml: item.spec.sanitizedBodyHtml
            });
            if (!reuseSyncRes || !reuseSyncRes.ok) {
              matchedOld.interactionInstanceId = null;
            }
          }
          matchedOld.ruleEpoch = activeRuleEpochVal;
          matchedOld.messageRevision = activeMsgRevVal;
          plannedActions.push({ kind: 'component_reuse', entry: matchedOld });
        } else {
          // 若仅 styleRevision 更新（全局 CSS 切换）且内容签名、规则代次与消息版本均未变化，迁移并保留原交互实例状态
          var carriedInstanceId = null;
          if (activeInteractionMod && slotKey && prevSlotPool[slotKey] && prevSlotPool[slotKey].length > 0) {
            var slotCandidates = prevSlotPool[slotKey];
            for (var sc = 0; sc < slotCandidates.length; sc++) {
              var cand = slotCandidates[sc];
              if (
                cand &&
                !reusedEntrySet.has(cand) &&
                cand.interactionInstanceId &&
                !transferredInstanceSet.has(cand.interactionInstanceId) &&
                cand.contentSignature === item.spec.contentSignature &&
                cand.ruleEpoch === activeRuleEpochVal &&
                cand.messageRevision === activeMsgRevVal
              ) {
                var styleOnlySyncRes = activeInteractionMod.syncComponentInstance(cand.interactionInstanceId, {
                  scope: cleanScope,
                  styleRevision: currentStyleRev,
                  ruleEpoch: activeRuleEpochVal,
                  messageRevision: activeMsgRevVal,
                  contentSignature: item.spec.contentSignature,
                  sanitizedBodyHtml: item.spec.sanitizedBodyHtml
                });
                if (styleOnlySyncRes && styleOnlySyncRes.ok) {
                  carriedInstanceId = cand.interactionInstanceId;
                  transferredInstanceSet.add(carriedInstanceId);
                  break;
                }
              }
            }
          }
          newlyNeededIframeCount += 1;
          plannedActions.push({
            kind: 'component_new',
            item: item,
            idKey: idKey,
            slotKey: slotKey,
            carriedInstanceId: carriedInstanceId
          });
        }
      }

      // 先淘汰并清理未被本轮复用的旧条目（释放多余 iframe 配额，以及释放未迁移的旧交互实例）
      for (var cl = 0; cl < renderedEntries.length; cl++) {
        var candidateOld = renderedEntries[cl];
        if (candidateOld.type === 'component' && !reusedEntrySet.has(candidateOld)) {
          if (candidateOld.interactionInstanceId && !transferredInstanceSet.has(candidateOld.interactionInstanceId)) {
            unregisterInteractionEntry(candidateOld);
          }
          if (typeof candidateOld.cleanupFn === 'function') {
            try { candidateOld.cleanupFn(); } catch (_) {}
          }
          if (candidateOld.iframeRecord) {
            var rIdx = activeIframeRecords.indexOf(candidateOld.iframeRecord);
            if (rIdx !== -1) activeIframeRecords.splice(rIdx, 1);
            unregisterIframeRecord(candidateOld.iframeRecord);
          }
        }
      }

      if (newlyNeededIframeCount > 0) {
        evictOldestActiveIframeIfNeeded(newlyNeededIframeCount);
      }

      var desiredDomNodes = [];
      var nextIframeRecords = [];
      var nextCleanupFns = [];
      var nextInteractionIds = [];

      for (var pIdx = 0; pIdx < plannedActions.length; pIdx++) {
        var act = plannedActions[pIdx];
        if (act.kind === 'markdown') {
          var mdEl = act.reuse ? act.reuse.el : document.createElement('div');
          if (!act.reuse || act.reuse.text !== act.text) {
            mdEl.className = 'aiw-regex-md-chunk';
            renderMarkdownWithHostInlineIntoElement(mdEl, act.text, renderFallbackMarkdown, activeGlobalCssSpec);
          }
          var mdEntry = { type: 'markdown', text: act.text, el: mdEl };
          nextEntries.push(mdEntry);
          desiredDomNodes.push(mdEl);
        } else if (act.kind === 'component_reuse') {
          var rEntry = act.entry;
          if (typeof rEntry._refreshInteractionUi === 'function') {
            try { rEntry._refreshInteractionUi(); } catch (_) {}
          }
          nextEntries.push(rEntry);
          desiredDomNodes.push(rEntry.el);
          if (rEntry.interactionInstanceId) nextInteractionIds.push(rEntry.interactionInstanceId);
          if (rEntry.iframeRecord) nextIframeRecords.push(rEntry.iframeRecord);
          if (typeof rEntry.cleanupFn === 'function') nextCleanupFns.push(rEntry.cleanupFn);
        } else if (act.kind === 'component_new') {
          var newEntry = createComponentDomEntry(
            act.item,
            currentStyleRev,
            act.idKey,
            act.slotKey,
            act.carriedInstanceId,
            activeMsgRevVal,
            activeRuleEpochVal
          );
          nextEntries.push(newEntry);
          desiredDomNodes.push(newEntry.el);
          if (newEntry.interactionInstanceId) nextInteractionIds.push(newEntry.interactionInstanceId);
          nextIframeRecords.push(newEntry.iframeRecord);
          _activeIframeRegistry.push(newEntry.iframeRecord);
          if (typeof newEntry.cleanupFn === 'function') nextCleanupFns.push(newEntry.cleanupFn);
        }
      }

      if (tailText && !waitingInfo) {
        if (!tailChunkEl) {
          tailChunkEl = document.createElement('div');
          tailChunkEl.className = 'aiw-regex-md-chunk aiw-regex-stream-tail';
        }
        if (tailChunkEl.getAttribute('data-tail-len') !== String(tailText.length) || tailChunkEl._lastTailText !== tailText) {
          renderMarkdownWithHostInlineIntoElement(tailChunkEl, tailText, renderFallbackMarkdown, activeGlobalCssSpec);
          tailChunkEl._lastTailText = tailText;
          tailChunkEl.setAttribute('data-tail-len', String(tailText.length));
        }
        desiredDomNodes.push(tailChunkEl);
      } else {
        tailChunkEl = null;
      }

      if (waitingInfo) {
        if (!waitingSlotEl) {
          waitingSlotEl = document.createElement('div');
          waitingSlotEl.className = 'aiw-regex-stream-waiting';
          waitingSlotEl.setAttribute('role', 'status');
          waitingSlotEl.innerHTML = '<span class="aiw-pulse-dot"></span><span>组件正在生成…</span>';
        }
        desiredDomNodes.push(waitingSlotEl);
      } else {
        waitingSlotEl = null;
      }

      reconcileContainerNodes(desiredDomNodes);

      renderedEntries = nextEntries;
      activeIframeRecords = nextIframeRecords;
      cleanupCallbacks = nextCleanupFns;
      lastState.interactionInstanceIds = nextInteractionIds;

      lastState.mode = neededCompCount > 0 ? 'mixed' : (waitingInfo ? 'waiting_component' : 'markdown');
      lastState.lastStatus = isStreamingMode ? (waitingInfo ? 'waiting_component' : 'streaming') : 'ready';
      lastState.fallbackReason = null;
      lastState.componentCount = neededCompCount;
      lastState.domNodeCount = totalDomNodes;
      lastState.cssTotalLen = totalCssLen;
      lastState.waitingComponent = !!waitingInfo;
      lastState.warnings = allWarnings;

      return {
        rendered: true,
        mode: lastState.mode,
        componentCount: neededCompCount,
        domNodeCount: totalDomNodes,
        cssTotalLen: totalCssLen,
        waitingComponent: !!waitingInfo,
        interactionInstanceIds: nextInteractionIds.slice(),
        warnings: allWarnings.slice()
      };
    }

    function renderMessagePresentation(presentation) {
      if (disposed) {
        return { rendered: false, reason: 'CONTROLLER_DISPOSED' };
      }
      if (!containerEl) {
        return { rendered: false, reason: 'MISSING_CONTAINER' };
      }
      // 严禁写入未挂载或已离线的旧 DOM 节点
      if (containerEl.isConnected === false) {
        return { rendered: false, reason: 'DETACHED_CONTAINER' };
      }

      var identityErr = verifyPresentationMatchesController(presentation);
      if (identityErr) {
        lastState.lastStatus = 'rejected_stale';
        lastState.fallbackReason = identityErr;
        return { rendered: false, reason: identityErr };
      }

      var rawContent = typeof presentation.rawContent === 'string' ? presentation.rawContent : '';
      lastRawContent = rawContent;
      var status = String(presentation.status || 'fallback');

      // 跳过或引擎异常回退：保证显示安全文本，绝不出现永久空白
      if (status !== 'ready' || presentation.isFallback) {
        writeSafeFallbackDom(rawContent, presentation.fallbackReason || status);
        lastState.lastStatus = 'fallback';
        return { rendered: true, mode: 'fallback', reason: lastState.fallbackReason };
      }

      var displayContent = typeof presentation.displayContent === 'string' ? presentation.displayContent : '';

      // 合法的空字符串过滤结果保持为空，不回填原文
      if (displayContent === '') {
        clearControllerBindings();
        containerEl.innerHTML = '';
        lastState.mode = 'empty';
        lastState.lastStatus = 'ready';
        lastState.fallbackReason = null;
        lastState.componentCount = 0;
        lastState.domNodeCount = 0;
        lastState.cssTotalLen = 0;
        lastState.waitingComponent = false;
        lastState.warnings = [];
        return { rendered: true, mode: 'empty' };
      }

      if (displayContent.length > RENDER_LIMITS.MAX_HTML_INPUT_LEN) {
        writeSafeFallbackDom(rawContent, 'DISPLAY_INPUT_OVER_LIMIT');
        lastState.lastStatus = 'fallback';
        return { rendered: true, mode: 'fallback', reason: 'DISPLAY_INPUT_OVER_LIMIT' };
      }

      if (presentation.ruleEpoch != null) {
        currentRuleEpoch = Number(presentation.ruleEpoch) || 0;
      } else {
        var epochSvc = (global.AiWorkspaceRegex && typeof global.AiWorkspaceRegex.getRegexRuleEpoch === 'function')
          ? global.AiWorkspaceRegex
          : ((global.AiWorkspaceStorage && typeof global.AiWorkspaceStorage.getRegexRuleEpoch === 'function') ? global.AiWorkspaceStorage : null);
        if (epochSvc) {
          currentRuleEpoch = Number(epochSvc.getRegexRuleEpoch(cleanScope)) || currentRuleEpoch;
        }
      }
      if (presentation.messageRevision != null) {
        currentMessageRevision = String(presentation.messageRevision);
      }

      var presGlobalCssSpec = getScopedGlobalCssSpec(cleanScope);
      var segments = parseMixedContentSegments(displayContent, presGlobalCssSpec);
      return reconcileSegmentsIntoContainer(segments, rawContent, {
        isStreamingMode: false,
        pendingComponent: null,
        streamingTailText: '',
        ruleEpoch: currentRuleEpoch,
        messageRevision: currentMessageRevision
      });
    }

    function renderStreamingSnapshotView(streamRenderOpts) {
      if (disposed) {
        return { rendered: false, reason: 'CONTROLLER_DISPOSED' };
      }
      if (!containerEl) {
        return { rendered: false, reason: 'MISSING_CONTAINER' };
      }
      if (containerEl.isConnected === false) {
        return { rendered: false, reason: 'DETACHED_CONTAINER' };
      }
      var sOpts = streamRenderOpts && typeof streamRenderOpts === 'object' ? streamRenderOpts : {};
      var rawContent = typeof sOpts.rawContent === 'string' ? sOpts.rawContent : '';
      lastRawContent = rawContent;
      var displayContent = typeof sOpts.displayContent === 'string' ? sOpts.displayContent : '';
      var tailText = typeof sOpts.streamingTailText === 'string' ? sOpts.streamingTailText : '';
      var verifiedPendingTags = Array.isArray(sOpts.verifiedPendingTags) ? sOpts.verifiedPendingTags : [];

      if (sOpts.ruleEpoch != null) {
        currentRuleEpoch = Number(sOpts.ruleEpoch) || 0;
      } else {
        var streamEpochSvc = (global.AiWorkspaceRegex && typeof global.AiWorkspaceRegex.getRegexRuleEpoch === 'function')
          ? global.AiWorkspaceRegex
          : ((global.AiWorkspaceStorage && typeof global.AiWorkspaceStorage.getRegexRuleEpoch === 'function') ? global.AiWorkspaceStorage : null);
        if (streamEpochSvc) {
          currentRuleEpoch = Number(streamEpochSvc.getRegexRuleEpoch(cleanScope)) || currentRuleEpoch;
        }
      }
      if (sOpts.messageRevision != null) {
        currentMessageRevision = String(sOpts.messageRevision);
      }

      if (displayContent === '' && !tailText) {
        clearControllerBindings();
        containerEl.innerHTML = '';
        lastState.mode = 'empty';
        lastState.lastStatus = 'streaming';
        lastState.waitingComponent = false;
        lastState.componentCount = 0;
        return { rendered: true, mode: 'empty', waitingComponent: false };
      }

      if (displayContent.length > RENDER_LIMITS.MAX_HTML_INPUT_LEN) {
        writeSafeFallbackDom(rawContent, 'DISPLAY_INPUT_OVER_LIMIT');
        lastState.lastStatus = 'fallback';
        return { rendered: true, mode: 'fallback', reason: 'DISPLAY_INPUT_OVER_LIMIT' };
      }

      var streamGlobalCssSpec = getScopedGlobalCssSpec(cleanScope);
      var analysis = analyzeStreamingContent(displayContent, verifiedPendingTags, streamGlobalCssSpec);
      if (analysis.malformed) {
        // 真正结构错乱时保守显示安全文本，不隐藏、不无限等待
        var conservativeText = tailText ? (rawContent || displayContent) : displayContent;
        writeSafeFallbackDom(conservativeText, 'STREAMING_MALFORMED_FALLBACK');
        lastState.lastStatus = 'fallback';
        return { rendered: true, mode: 'fallback', reason: 'STREAMING_MALFORMED_FALLBACK', waitingComponent: false };
      }

      return reconcileSegmentsIntoContainer(analysis.completedSegments, rawContent, {
        isStreamingMode: true,
        pendingComponent: analysis.pendingComponent,
        streamingTailText: analysis.pendingComponent ? '' : tailText,
        ruleEpoch: currentRuleEpoch,
        messageRevision: currentMessageRevision
      });
    }

    function updateContainer(nextContainer) {
      if (disposed) return;
      if (nextContainer !== containerEl) {
        clearControllerBindings();
        containerEl = nextContainer || null;
      }
    }

    function markStale() {
      if (disposed) return;
      lastState.lastStatus = 'stale';
    }

    function disposeMessageRenderer() {
      if (disposed) return;
      disposed = true;
      clearControllerBindings();
      containerEl = null;
      lastState.disposed = true;
      lastState.mode = 'disposed';
      lastState.componentCount = 0;
      lastState.waitingComponent = false;
    }

    function getState() {
      return Object.assign({}, lastState, {
        activeIframeCount: activeIframeRecords.length,
        interactionInstanceIds: lastState.interactionInstanceIds.slice(),
        warnings: lastState.warnings.slice()
      });
    }

    var controllerApi = {
      renderMessagePresentation: renderMessagePresentation,
      renderStreamingSnapshotView: renderStreamingSnapshotView,
      renderSafeFallback: renderSafeFallback,
      updateContainer: updateContainer,
      markStale: markStale,
      disposeMessageRenderer: disposeMessageRenderer,
      getState: getState,
      _evictToFallback: function(reason) {
        writeSafeFallbackDom(lastRawContent || '', reason || 'EVICTED');
        lastState.lastStatus = 'fallback';
      }
    };

    return controllerApi;
  }

  function getGlobalRuntimeMetrics() {
    return Object.freeze({
      version: RENDERER_VERSION,
      activeIframeCount: _activeIframeRegistry.length,
      maxActiveIframes: RENDER_LIMITS.MAX_ACTIVE_IFRAMES,
      testFlags: getTestFlags()
    });
  }

  global.AiWorkspaceRegexRenderer = {
    sanitizeShadowCssText: sanitizeShadowCssText,
    tryRenderIntoShadowRoot: tryRenderIntoShadowRoot,
    SHADOW_SAFE_TAGS: SHADOW_SAFE_TAGS,
    RENDERER_VERSION: RENDERER_VERSION,
    DEFAULT_TEST_FLAGS: DEFAULT_TEST_FLAGS,
    RENDER_LIMITS: RENDER_LIMITS,
    getTestFlags: getTestFlags,
    isScopeRenderEnabled: isScopeRenderEnabled,
    setScopeRenderEnabled: setScopeRenderEnabled,
    onTestFlagsChanged: onTestFlagsChanged,
    offTestFlagsChanged: offTestFlagsChanged,
    parseMixedContentSegments: parseMixedContentSegments,
    analyzeStreamingContent: analyzeStreamingContent,
    extractSafeHostInlineStyleMap: extractSafeHostInlineStyleMap,
    tokenizeHostSafeInlineHtml: tokenizeHostSafeInlineHtml,
    renderMarkdownWithHostInlineIntoElement: renderMarkdownWithHostInlineIntoElement,
    getScopedGlobalCssSpec: getScopedGlobalCssSpec,
    sanitizeAndBuildComponentSpec: sanitizeAndBuildComponentSpec,
    createMessageRenderController: createMessageRenderController,
    getGlobalRuntimeMetrics: getGlobalRuntimeMetrics
  };
})(typeof window !== 'undefined' ? window : globalThis);
