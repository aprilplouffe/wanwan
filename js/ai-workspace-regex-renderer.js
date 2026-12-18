// ai-workspace-regex-renderer.js — 知屿/织梦正式聊天 HTML/CSS 组件安全隔离渲染与生命周期控制模块（第 10.3 阶段）
(function(global) {
  'use strict';

  var RENDERER_VERSION = '1.0.0';

  // ===== 默认关闭的内部开发测试开关（真机/真实浏览器安全验收前绝不默认启用） =====
  var DEFAULT_TEST_FLAGS = Object.freeze({
    zhiyu: false,
    dream: false
  });

  var _devTestFlags = {
    zhiyu: false,
    dream: false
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
    img: true
  });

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
  function parseOpenTagAt(text, startIdx, maxEnd) {
    if (startIdx >= maxEnd || text.charAt(startIdx) !== '<') return null;
    var rest = text.slice(startIdx + 1, Math.min(maxEnd, startIdx + 256));
    var nameM = rest.match(/^([a-zA-Z][a-zA-Z0-9-]*)(?=[\s\/>])/);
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

  // 平衡匹配块级/样式标签起止范围（拒绝未闭合畸形根标签把后续聊天正文吞掉）
  function findBalancedElementEnd(text, openInfo, maxEnd, protectedRanges) {
    if (!openInfo) return -1;
    if (openInfo.selfClosing) return openInfo.tagEnd;

    var tag = openInfo.tagName;
    // <style> 按原生 rawtext 寻找 </style>
    if (tag === 'style') {
      var tail = text.slice(openInfo.tagEnd, maxEnd);
      var closeStyleM = tail.match(/<\/style\s*>/i);
      if (!closeStyleM) return -1;
      return openInfo.tagEnd + closeStyleM.index + closeStyleM[0].length;
    }

    var depth = 1;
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
        pos = (commentEnd !== -1 && commentEnd < maxEnd) ? commentEnd + 3 : maxEnd;
        continue;
      }

      if (text.charAt(lt + 1) === '/') {
        var closeSlice = text.slice(lt + 2, Math.min(maxEnd, lt + 128));
        var closeM = closeSlice.match(/^([a-zA-Z][a-zA-Z0-9-]*)\s*>/);
        if (closeM) {
          if (closeM[1].toLowerCase() === tag) {
            depth -= 1;
            if (depth === 0) {
              return lt + 2 + closeM[0].length;
            }
          }
          pos = lt + 2 + closeM[0].length;
          continue;
        }
        pos = lt + 2;
        continue;
      }

      var nestedOpen = parseOpenTagAt(text, lt, maxEnd);
      if (nestedOpen) {
        if (nestedOpen.tagName === tag && !nestedOpen.selfClosing) {
          depth += 1;
        }
        pos = nestedOpen.tagEnd;
        continue;
      }

      pos = lt + 1;
    }

    return -1;
  }

  function hasInlineHtmlAttributes(attrRaw) {
    return /[a-zA-Z][a-zA-Z0-9_:-]*\s*=/.test(String(attrRaw || ''));
  }

  // ===== 普通文本、Markdown 与 HTML 组件混排分段解析（保持原顺序与代码保护）=====
  function parseMixedContentSegments(rawDisplayText) {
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
                }
              }
            }
            scan = ltIdx + 1;
          }
        }

        if (hasInlineComponent) {
          out.push({
            type: 'component',
            rawHtml: part.trim(),
            inlineCompact: true
          });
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

    while (i < n) {
      var prot = findRangeContaining(protectedRanges, i);
      if (prot) {
        i = prot.end;
        continue;
      }

      if (text.charAt(i) === '<') {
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
                }
                // 孤立 <style> 不作组件独立渲染，避免泄露样式或空框，交还保守文本流程（或跳过）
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
            }
          }
        }
      }

      i++;
    }

    pushMarkdownSlice(textStart, n);
    return segments;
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
          var attrVal = String(attrs[j].value || '').replace(/[\u0000-\u0020\u007F]+/g, '').toLowerCase();
          if (attrName.indexOf('on') === 0 || attrName === 'srcdoc' || attrName === 'formaction') {
            return { ok: false, reason: 'FORBIDDEN_ATTR_DETECTED:' + attrName };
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

  // ===== 单组件安全净化与隔离文档生成 =====
  function sanitizeAndBuildComponentSpec(rawComponentHtml, hostContainerEl) {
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

    var cleanRes;
    try {
      cleanRes = previewMod.sanitizeHtmlFragment(rawHtml);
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

    var safeResForDoc = Object.assign({}, cleanRes, { sanitizedStyles: cssGuard.styles });
    var themeInfo = typeof previewMod.resolvePreviewTheme === 'function'
      ? previewMod.resolvePreviewTheme('follow', hostContainerEl)
      : { mode: 'follow', isDark: false };
    var srcdoc = previewMod.buildIsolatedPreviewSrcdoc(safeResForDoc, themeInfo);

    return {
      ok: true,
      empty: false,
      srcdoc: srcdoc,
      domNodeCount: cleanRes.domNodeCount || 0,
      cssTotalLen: cleanRes.cssTotalLen || 0,
      warnings: cleanRes.warnings || [],
      isDark: !!themeInfo.isDark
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
    var containerEl = opts.container || null;
    var renderFallbackMarkdown = typeof opts.renderFallbackMarkdown === 'function'
      ? opts.renderFallbackMarkdown
      : null;

    var disposed = false;
    var activeIframeRecords = [];
    var cleanupCallbacks = [];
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
      warnings: []
    };

    function clearControllerBindings() {
      for (var i = 0; i < cleanupCallbacks.length; i++) {
        try { cleanupCallbacks[i](); } catch (_) {}
      }
      cleanupCallbacks = [];
      for (var j = 0; j < activeIframeRecords.length; j++) {
        unregisterIframeRecord(activeIframeRecords[j]);
      }
      activeIframeRecords = [];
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
        lastState.warnings = [];
        return { rendered: true, mode: 'empty' };
      }

      if (displayContent.length > RENDER_LIMITS.MAX_HTML_INPUT_LEN) {
        writeSafeFallbackDom(rawContent, 'DISPLAY_INPUT_OVER_LIMIT');
        lastState.lastStatus = 'fallback';
        return { rendered: true, mode: 'fallback', reason: 'DISPLAY_INPUT_OVER_LIMIT' };
      }

      var segments = parseMixedContentSegments(displayContent);
      var componentSegments = segments.filter(function(s) { return s.type === 'component'; });

      // 若完全是普通文本 / Markdown / 代码块，直接复用现有安全 Markdown 渲染
      if (componentSegments.length === 0) {
        clearControllerBindings();
        if (renderFallbackMarkdown) {
          containerEl.innerHTML = renderFallbackMarkdown(displayContent);
        } else {
          containerEl.textContent = displayContent;
        }
        lastState.mode = 'markdown';
        lastState.lastStatus = 'ready';
        lastState.fallbackReason = null;
        lastState.componentCount = 0;
        lastState.domNodeCount = 0;
        lastState.cssTotalLen = 0;
        lastState.warnings = [];
        return { rendered: true, mode: 'markdown' };
      }

      if (componentSegments.length > RENDER_LIMITS.MAX_COMPONENTS_PER_MESSAGE) {
        writeSafeFallbackDom(rawContent, 'COMPONENT_COUNT_OVER_LIMIT');
        lastState.lastStatus = 'fallback';
        return { rendered: true, mode: 'fallback', reason: 'COMPONENT_COUNT_OVER_LIMIT' };
      }

      // 预先全部完成所有组件的安全净化与 mXSS 复核；任意一处超出安全边界立即整条回退，绝不半截渲染
      var specs = [];
      var totalDomNodes = 0;
      var totalCssLen = 0;
      var allWarnings = [];
      var neededIframeCount = 0;

      for (var si = 0; si < segments.length; si++) {
        var seg = segments[si];
        if (seg.type !== 'component') {
          specs.push({ type: 'markdown', text: seg.text });
          continue;
        }
        var compSpec = sanitizeAndBuildComponentSpec(seg.rawHtml, containerEl);
        if (!compSpec.ok) {
          writeSafeFallbackDom(rawContent, compSpec.reason || 'COMPONENT_SANITIZE_FAILED');
          lastState.lastStatus = 'fallback';
          lastState.warnings = compSpec.warnings || [];
          return { rendered: true, mode: 'fallback', reason: lastState.fallbackReason };
        }
        totalDomNodes += compSpec.domNodeCount || 0;
        totalCssLen += compSpec.cssTotalLen || 0;
        if (totalDomNodes > RENDER_LIMITS.MAX_DOM_NODES) {
          writeSafeFallbackDom(rawContent, 'MESSAGE_DOM_NODES_OVER_LIMIT');
          lastState.lastStatus = 'fallback';
          return { rendered: true, mode: 'fallback', reason: 'MESSAGE_DOM_NODES_OVER_LIMIT' };
        }
        if (totalCssLen > RENDER_LIMITS.MAX_CSS_TOTAL_LEN) {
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
          neededIframeCount += 1;
        }
        specs.push({
          type: 'component',
          inlineCompact: !!seg.inlineCompact,
          spec: compSpec
        });
      }

      if (neededIframeCount > 0) {
        evictOldestActiveIframeIfNeeded(neededIframeCount);
      }

      var frag = document.createDocumentFragment();
      var newIframeRecords = [];
      var newCleanupFns = [];

      for (var k = 0; k < specs.length; k++) {
        var item = specs[k];
        if (item.type === 'markdown') {
          var mdText = String(item.text || '');
          if (!mdText.trim()) continue;
          var mdWrap = document.createElement('div');
          mdWrap.className = 'aiw-regex-md-chunk';
          if (renderFallbackMarkdown) {
            mdWrap.innerHTML = renderFallbackMarkdown(mdText);
          } else {
            mdWrap.textContent = mdText;
          }
          frag.appendChild(mdWrap);
          continue;
        }

        if (item.spec.empty) {
          continue;
        }

        var slot = document.createElement('div');
        slot.className = 'aiw-regex-comp-slot' + (item.inlineCompact ? ' is-compact' : '');
        slot.setAttribute('data-regex-comp-scope', cleanScope);

        var frameWrap = document.createElement('div');
        frameWrap.className = 'aiw-regex-comp-frame-wrap';

        var iframe = document.createElement('iframe');
        // 严格安全顺序：挂载前先锁定空 sandbox 与 referrerpolicy，禁止 scripts/same-origin/popups/forms/downloads/top-navigation
        iframe.setAttribute('sandbox', '');
        iframe.setAttribute('referrerpolicy', 'no-referrer');
        iframe.setAttribute('loading', 'lazy');
        iframe.setAttribute('title', '消息美化组件展示区');
        iframe.className = 'aiw-regex-comp-iframe' + (item.inlineCompact ? ' is-compact' : '');
        iframe.setAttribute('data-regex-scope', cleanScope);
        iframe.setAttribute('data-regex-msg-id', messageId);
        iframe.srcdoc = item.spec.srcdoc;

        frameWrap.appendChild(iframe);
        slot.appendChild(frameWrap);

        if (!item.inlineCompact) {
          var bar = document.createElement('div');
          bar.className = 'aiw-regex-comp-bar';
          var label = document.createElement('span');
          label.className = 'aiw-regex-comp-badge';
          label.textContent = '隔离组件';
          var toggleBtn = document.createElement('button');
          toggleBtn.type = 'button';
          toggleBtn.className = 'aiw-regex-comp-expand-btn';
          toggleBtn.textContent = '展开高度';
          toggleBtn.setAttribute('aria-expanded', 'false');

          (function(targetSlot, targetBtn) {
            function onToggleClick(evt) {
              if (evt && typeof evt.stopPropagation === 'function') evt.stopPropagation();
              var nextExpanded = !targetSlot.classList.contains('is-expanded');
              targetSlot.classList.toggle('is-expanded', nextExpanded);
              targetBtn.textContent = nextExpanded ? '收起高度' : '展开高度';
              targetBtn.setAttribute('aria-expanded', nextExpanded ? 'true' : 'false');
            }
            targetBtn.addEventListener('click', onToggleClick);
            newCleanupFns.push(function() {
              try { targetBtn.removeEventListener('click', onToggleClick); } catch (_) {}
            });
          })(slot, toggleBtn);

          bar.appendChild(label);
          bar.appendChild(toggleBtn);
          slot.appendChild(bar);
        }

        frag.appendChild(slot);

        newIframeRecords.push({
          controller: controllerApi,
          scope: cleanScope,
          messageId: messageId,
          iframeEl: iframe
        });
      }

      clearControllerBindings();
      containerEl.innerHTML = '';
      containerEl.appendChild(frag);

      for (var r = 0; r < newIframeRecords.length; r++) {
        activeIframeRecords.push(newIframeRecords[r]);
        _activeIframeRegistry.push(newIframeRecords[r]);
      }
      cleanupCallbacks = newCleanupFns;

      lastState.mode = neededIframeCount > 0 ? 'mixed' : 'empty';
      lastState.lastStatus = 'ready';
      lastState.fallbackReason = null;
      lastState.componentCount = neededIframeCount;
      lastState.domNodeCount = totalDomNodes;
      lastState.cssTotalLen = totalCssLen;
      lastState.warnings = allWarnings;

      return {
        rendered: true,
        mode: lastState.mode,
        componentCount: neededIframeCount,
        domNodeCount: totalDomNodes,
        cssTotalLen: totalCssLen,
        warnings: allWarnings.slice()
      };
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
    }

    function getState() {
      return Object.assign({}, lastState, {
        activeIframeCount: activeIframeRecords.length,
        warnings: lastState.warnings.slice()
      });
    }

    var controllerApi = {
      renderMessagePresentation: renderMessagePresentation,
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
    RENDERER_VERSION: RENDERER_VERSION,
    DEFAULT_TEST_FLAGS: DEFAULT_TEST_FLAGS,
    RENDER_LIMITS: RENDER_LIMITS,
    getTestFlags: getTestFlags,
    isScopeRenderEnabled: isScopeRenderEnabled,
    setScopeRenderEnabled: setScopeRenderEnabled,
    onTestFlagsChanged: onTestFlagsChanged,
    offTestFlagsChanged: offTestFlagsChanged,
    parseMixedContentSegments: parseMixedContentSegments,
    sanitizeAndBuildComponentSpec: sanitizeAndBuildComponentSpec,
    createMessageRenderController: createMessageRenderController,
    getGlobalRuntimeMetrics: getGlobalRuntimeMetrics
  };
})(typeof window !== 'undefined' ? window : globalThis);
