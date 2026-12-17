// ai-workspace-regex-preview.js — 知屿/织梦公共正则 HTML/CSS 安全清理与隔离预览模块 (Phase 8.3)
(function(global) {
  'use strict';

  // ===== 资源与安全限制常量 (Resource & Complexity Limits) =====
  var LIMITS = {
    MAX_HTML_INPUT_LEN: 131072, // 128 Ki UTF-16 code units
    MAX_DOM_NODES: 2000,
    MAX_CSS_TOTAL_LEN: 32768,   // 32 Ki UTF-16 code units
    MAX_STYLE_ELEMENTS: 16,
    MAX_CSS_RULES: 400,
    MAX_ACTIVE_IFRAMES: 1,
    MAX_BLUR_PX: 24,
    MAX_ABS_DIMENSION_PX: 4000,
    MAX_ANIMATION_ITERATION_WARN: true
  };

  // ===== 预览状态枚举 =====
  var PREVIEW_STATUS = {
    IDLE: 'idle',                         // 尚未测试
    WAITING_TEST: 'waiting_test',         // 等待有效测试结果
    PREPARING: 'preparing',               // 正在准备预览
    SUCCESS: 'success',                   // 预览成功
    TEXT_MODE: 'text_mode',               // 纯文本预览
    EMPTY: 'empty',                       // 预览内容为空
    RESTRICTED: 'restricted',             // 部分内容受到安全限制
    OVER_LIMIT: 'over_limit',             // 预览内容超出限制
    UNAVAILABLE: 'unavailable',           // 预览环境不可用
    ERROR: 'error',                       // 预览失败
    STALE: 'stale'                        // 预览结果已过期
  };

  var PREVIEW_STATUS_LABELS = {
    idle: '尚未测试',
    waiting_test: '等待有效测试结果',
    preparing: '正在准备预览',
    success: '预览成功',
    text_mode: '纯文本预览',
    empty: '预览内容为空',
    restricted: '部分内容受到安全限制',
    over_limit: '预览内容超出限制',
    unavailable: '预览环境不可用',
    error: '预览失败',
    stale: '预览结果已过期'
  };

  // ===== 集中管理的 HTML 白名单与禁用清单 =====
  var ALLOWED_HTML_TAGS = [
    'div', 'span', 'p', 'section', 'article', 'aside', 'header', 'footer', 'main', 'nav',
    'strong', 'b', 'em', 'i', 'u', 's', 'del', 'ins', 'mark', 'small', 'sub', 'sup',
    'code', 'pre', 'kbd', 'samp', 'var', 'blockquote', 'q', 'cite', 'hr', 'br', 'wbr',
    'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
    'ul', 'ol', 'li', 'dl', 'dt', 'dd',
    'table', 'thead', 'tbody', 'tfoot', 'tr', 'th', 'td', 'caption', 'colgroup', 'col',
    'details', 'summary', 'figure', 'figcaption', 'abbr', 'time', 'ruby', 'rt', 'rp',
    'a', 'img', 'style'
  ];

  var ALLOWED_HTML_ATTRS = [
    'class', 'id', 'style', 'title', 'lang', 'dir', 'open', 'colspan', 'rowspan',
    'scope', 'headers', 'align', 'valign', 'alt', 'width', 'height', 'href', 'src',
    'datetime', 'cite', 'aria-label', 'aria-hidden', 'role', 'data-theme', 'data-type',
    'data-variant', 'data-size', 'data-state'
  ];

  var FORBIDDEN_HTML_TAGS = [
    'script', 'iframe', 'frame', 'frameset', 'object', 'embed', 'applet',
    'base', 'meta', 'link', 'svg', 'math', 'form', 'input', 'textarea',
    'select', 'option', 'optgroup', 'button', 'fieldset', 'legend', 'label',
    'noscript', 'template', 'slot', 'portal', 'audio', 'video', 'source',
    'track', 'canvas', 'picture', 'map', 'area', 'param', 'marquee'
  ];

  var FORBIDDEN_HTML_ATTRS = [
    'srcdoc', 'action', 'formaction', 'xlink:href', 'xmlns', 'ping',
    'download', 'srcset', 'poster', 'background', 'usemap', 'ismap',
    'autofocus', 'autoplay', 'controls', 'loop'
  ];

  // ===== 集中管理的 CSS 安全白名单 =====
  var BLOCKED_CSS_AT_RULES = {
    'import': true,
    'font-face': true,
    'namespace': true,
    'charset': true,
    'property': true,
    'page': true,
    'font-feature-values': true,
    'font-palette-values': true,
    'counter-style': true
  };

  var ALLOWED_CSS_AT_RULES = {
    'media': true,
    'supports': true,
    'keyframes': true,
    '-webkit-keyframes': true,
    'container': true
  };

  var ALLOWED_CSS_PROPERTIES = {
    // 布局与盒模型
    'display': true, 'position': true, 'top': true, 'right': true, 'bottom': true, 'left': true, 'inset': true,
    'float': true, 'clear': true, 'z-index': true, 'box-sizing': true,
    'width': true, 'min-width': true, 'max-width': true,
    'height': true, 'min-height': true, 'max-height': true,
    'aspect-ratio': true, 'overflow': true, 'overflow-x': true, 'overflow-y': true,
    'visibility': true, 'opacity': true, 'object-fit': true, 'object-position': true,
    // Flex & Grid
    'flex': true, 'flex-direction': true, 'flex-wrap': true, 'flex-flow': true,
    'flex-grow': true, 'flex-shrink': true, 'flex-basis': true, 'order': true,
    'grid': true, 'grid-template': true, 'grid-template-columns': true, 'grid-template-rows': true,
    'grid-template-areas': true, 'grid-auto-columns': true, 'grid-auto-rows': true, 'grid-auto-flow': true,
    'grid-column': true, 'grid-column-start': true, 'grid-column-end': true,
    'grid-row': true, 'grid-row-start': true, 'grid-row-end': true, 'grid-area': true,
    'gap': true, 'row-gap': true, 'column-gap': true,
    'justify-content': true, 'justify-items': true, 'justify-self': true,
    'align-content': true, 'align-items': true, 'align-self': true,
    'place-content': true, 'place-items': true, 'place-self': true,
    // 内外边距
    'margin': true, 'margin-top': true, 'margin-right': true, 'margin-bottom': true, 'margin-left': true,
    'margin-inline': true, 'margin-block': true,
    'padding': true, 'padding-top': true, 'padding-right': true, 'padding-bottom': true, 'padding-left': true,
    'padding-inline': true, 'padding-block': true,
    // 字体与文本
    'color': true, 'font': true, 'font-family': true, 'font-size': true, 'font-weight': true,
    'font-style': true, 'font-variant': true, 'font-variant-numeric': true,
    'line-height': true, 'letter-spacing': true, 'word-spacing': true,
    'text-align': true, 'text-decoration': true, 'text-decoration-line': true, 'text-decoration-color': true,
    'text-decoration-style': true, 'text-decoration-thickness': true, 'text-underline-offset': true,
    'text-transform': true, 'text-indent': true, 'text-overflow': true, 'text-shadow': true,
    'white-space': true, 'word-break': true, 'overflow-wrap': true, 'word-wrap': true,
    'vertical-align': true, 'direction': true,
    // 背景与渐变（不允许 url/image-set）
    'background': true, 'background-color': true, 'background-image': true,
    'background-size': true, 'background-position': true, 'background-repeat': true, 'background-clip': true,
    // 边框与圆角
    'border': true, 'border-width': true, 'border-style': true, 'border-color': true,
    'border-top': true, 'border-top-width': true, 'border-top-style': true, 'border-top-color': true,
    'border-right': true, 'border-right-width': true, 'border-right-style': true, 'border-right-color': true,
    'border-bottom': true, 'border-bottom-width': true, 'border-bottom-style': true, 'border-bottom-color': true,
    'border-left': true, 'border-left-width': true, 'border-left-style': true, 'border-left-color': true,
    'border-radius': true, 'border-top-left-radius': true, 'border-top-right-radius': true,
    'border-bottom-left-radius': true, 'border-bottom-right-radius': true,
    'outline': true, 'outline-width': true, 'outline-style': true, 'outline-color': true, 'outline-offset': true,
    'border-collapse': true, 'border-spacing': true,
    // 阴影与保守视觉
    'box-shadow': true, 'accent-color': true, 'caret-color': true,
    'list-style': true, 'list-style-type': true, 'list-style-position': true,
    'table-layout': true, 'caption-side': true, 'empty-cells': true,
    // 适度交互与动画（保守限制）
    'cursor': true, 'user-select': true, '-webkit-user-select': true, 'pointer-events': true,
    'transform': true, 'transform-origin': true,
    'transition': true, 'transition-property': true, 'transition-duration': true, 'transition-timing-function': true,
    'animation': true, 'animation-name': true, 'animation-duration': true, 'animation-timing-function': true,
    'animation-delay': true, 'animation-iteration-count': true, 'animation-direction': true, 'animation-fill-mode': true,
    'filter': true, 'backdrop-filter': true, '-webkit-backdrop-filter': true, 'content': true
  };

  var DANGEROUS_CSS_PROPERTIES = {
    'behavior': true,
    '-ms-behavior': true,
    '-moz-binding': true,
    'src': true
  };

  var BLOCKED_CSS_FUNCTIONS = {
    'url': true,
    'image-set': true,
    '-webkit-image-set': true,
    'cross-fade': true,
    'element': true,
    '-moz-element': true,
    'expression': true,
    'src': true,
    'paint': true
  };

  var ALLOWED_CSS_FUNCTIONS = {
    'rgb': true, 'rgba': true, 'hsl': true, 'hsla': true, 'hwb': true, 'lab': true, 'lch': true, 'oklab': true, 'oklch': true, 'color-mix': true,
    'linear-gradient': true, 'repeating-linear-gradient': true,
    'radial-gradient': true, 'repeating-radial-gradient': true,
    'conic-gradient': true, 'repeating-conic-gradient': true,
    'var': true, 'calc': true, 'min': true, 'max': true, 'clamp': true,
    'translate': true, 'translatex': true, 'translatey': true, 'translate3d': true,
    'scale': true, 'scalex': true, 'scaley': true, 'rotate': true, 'skew': true, 'skewx': true, 'skewy': true,
    'cubic-bezier': true, 'steps': true, 'repeat': true, 'minmax': true, 'fit-content': true,
    'attr': true, 'blur': true, 'brightness': true, 'contrast': true, 'saturate': true, 'grayscale': true, 'opacity': true, 'drop-shadow': true
  };

  function addUniqueWarning(warnings, msg) {
    if (!msg) return;
    if (warnings.indexOf(msg) === -1) {
      warnings.push(msg);
    }
  }

  function escapeHtml(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  // ===== CSS Syntax Level 3 词法解码与评论剥离 =====
  // 真实逐字符扫描 CSS，先解码所有 \hex 与转义字符、去除 /* */ 注释，
  // 确保 url() / @import / image-set() / expression() 的任意 CSS 转义变体（如 \75\72\6c()、@\69mport）无法逃逸。
  function stripCommentsAndDecodeCssEscapes(input) {
    var src = String(input || '');
    var len = src.length;
    var out = [];
    var i = 0;
    var inSingle = false;
    var inDouble = false;

    function isHex(c) {
      return (c >= '0' && c <= '9') || (c >= 'a' && c <= 'f') || (c >= 'A' && c <= 'F');
    }

    function isCssWhitespace(c) {
      return c === ' ' || c === '\t' || c === '\n' || c === '\r' || c === '\f';
    }

    while (i < len) {
      var ch = src.charAt(i);

      if (!inSingle && !inDouble && ch === '/' && i + 1 < len && src.charAt(i + 1) === '*') {
        // Skip comment
        i += 2;
        while (i < len) {
          if (src.charAt(i) === '*' && i + 1 < len && src.charAt(i + 1) === '/') {
            i += 2;
            break;
          }
          i++;
        }
        out.push(' ');
        continue;
      }

      if (ch === '\\') {
        if (i + 1 >= len) {
          i++;
          continue;
        }
        var next = src.charAt(i + 1);
        if (next === '\n' || next === '\r' || next === '\f') {
          if (inSingle || inDouble) {
            // Line continuation inside string
            if (next === '\r' && i + 2 < len && src.charAt(i + 2) === '\n') i += 3;
            else i += 2;
            continue;
          }
          out.push('\\');
          i++;
          continue;
        }
        if (isHex(next)) {
          var hexStart = i + 1;
          var hexEnd = hexStart;
          while (hexEnd < len && hexEnd - hexStart < 6 && isHex(src.charAt(hexEnd))) {
            hexEnd++;
          }
          var code = parseInt(src.slice(hexStart, hexEnd), 16);
          i = hexEnd;
          if (i < len && isCssWhitespace(src.charAt(i))) {
            if (src.charAt(i) === '\r' && i + 1 < len && src.charAt(i + 1) === '\n') i += 2;
            else i += 1;
          }
          var decoded = '\uFFFD';
          if (code > 0 && code <= 0x10FFFF && !(code >= 0xD800 && code <= 0xDFFF)) {
            try { decoded = String.fromCodePoint(code); } catch (_) { decoded = '\uFFFD'; }
          }
          out.push(decoded);
          continue;
        }
        // Single-char escape (e.g. \:, \(, \url -> keep literal char cleanly)
        out.push(next);
        i += 2;
        continue;
      }

      if (!inDouble && ch === "'") {
        inSingle = !inSingle;
        out.push(ch);
        i++;
        continue;
      }
      if (!inSingle && ch === '"') {
        inDouble = !inDouble;
        out.push(ch);
        i++;
        continue;
      }

      out.push(ch);
      i++;
    }

    return out.join('');
  }

  // 在保持引号和括号平衡的前提下分割列表（例如 `;` 分割声明，`,` 检查函数等）
  function splitCssTopLevel(str, delimiterChar) {
    var parts = [];
    var buf = [];
    var depthParen = 0;
    var depthBracket = 0;
    var inSingle = false;
    var inDouble = false;

    for (var i = 0; i < str.length; i++) {
      var ch = str.charAt(i);
      if (ch === '\\' && i + 1 < str.length) {
        buf.push(ch, str.charAt(i + 1));
        i++;
        continue;
      }
      if (!inDouble && ch === "'") {
        inSingle = !inSingle;
        buf.push(ch);
        continue;
      }
      if (!inSingle && ch === '"') {
        inDouble = !inDouble;
        buf.push(ch);
        continue;
      }
      if (!inSingle && !inDouble) {
        if (ch === '(') depthParen++;
        else if (ch === ')' && depthParen > 0) depthParen--;
        else if (ch === '[') depthBracket++;
        else if (ch === ']' && depthBracket > 0) depthBracket--;
        else if (ch === delimiterChar && depthParen === 0 && depthBracket === 0) {
          parts.push(buf.join(''));
          buf = [];
          continue;
        }
      }
      buf.push(ch);
    }
    if (buf.length > 0) {
      parts.push(buf.join(''));
    }
    return parts;
  }

  // 解析值中的所有 CSS 函数名并检查危险关键字 / 资源引用 / 性能限制
  function sanitizeCssPropertyAndValue(rawProp, rawVal, warnings) {
    var prop = String(rawProp || '').trim();
    var propLower = prop.toLowerCase();
    var isCustomProp = prop.indexOf('--') === 0 && /^--[a-zA-Z0-9_-]{1,80}$/.test(prop);

    if (!isCustomProp && DANGEROUS_CSS_PROPERTIES[propLower]) {
      addUniqueWarning(warnings, '已拦截危险的 CSS 属性: ' + propLower);
      return null;
    }

    if (!isCustomProp && !ALLOWED_CSS_PROPERTIES[propLower]) {
      addUniqueWarning(warnings, '已限制不受支持的 CSS 属性: ' + propLower);
      return null;
    }

    var val = String(rawVal || '').trim();
    if (!val) return null;

    // 检查控制字符或闭合标签注入（避免 </style> 逃出上下文）
    if (/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/.test(val) || /<\/\s*style/i.test(val)) {
      addUniqueWarning(warnings, '已拦截包含非法字符或标签逃逸尝试的 CSS 属性值');
      return null;
    }

    // 扫描值中的函数调用 ident(...) —— 因为已经过 escape 解码与注释剥离，所有真实函数名已暴露
    var fnScanRe = /([a-zA-Z_-][a-zA-Z0-9_-]*)\s*\(/g;
    var fnMatch;
    while ((fnMatch = fnScanRe.exec(val)) !== null) {
      var fnName = fnMatch[1].toLowerCase();
      if (BLOCKED_CSS_FUNCTIONS[fnName]) {
        addUniqueWarning(warnings, '已拦截 CSS 外部资源或脚本函数引用 (' + fnName + '())，预览不加载外部资源');
        return null;
      }
      if (!ALLOWED_CSS_FUNCTIONS[fnName]) {
        addUniqueWarning(warnings, '已限制非安全白名单 CSS 函数: ' + fnName + '()');
        return null;
      }
    }

    // 检查危险字面协议残留（例如字符串属性里的 javascript: / expression:）
    var valLower = val.toLowerCase();
    if (/(javascript|vbscript|livescript)\s*:/i.test(valLower)) {
      addUniqueWarning(warnings, '已拦截 CSS 值中的危险协议关键字');
      return null;
    }

    // 如果包含未声明的 @规则关键词
    if (/@import\b|@font-face\b/i.test(valLower)) {
      addUniqueWarning(warnings, '已拦截 CSS @import / @font-face 引用');
      return null;
    }

    // 保守性能限制：position: fixed 在预览内降级为 sticky/relative 防止脱离或遮盖（但允许 sticky/absolute/relative）
    if (propLower === 'position' && /^fixed\b/i.test(valLower)) {
      val = val.replace(/^fixed/i, 'sticky');
      addUniqueWarning(warnings, '预览已将 position:fixed 保守降级为 position:sticky，防止组件固定遮挡预览视图');
    }

    // 保守性能限制：超大 blur 滤镜限制
    if (propLower === 'filter' || propLower === 'backdrop-filter' || propLower === '-webkit-backdrop-filter') {
      var blurCapped = false;
      val = val.replace(/blur\s*\(\s*([0-9.]+)\s*px/gi, function(match, pxStr) {
        if (Number(pxStr) > LIMITS.MAX_BLUR_PX) {
          blurCapped = true;
          return 'blur(' + LIMITS.MAX_BLUR_PX + 'px';
        }
        return match;
      });
      if (blurCapped) {
        addUniqueWarning(warnings, '高模糊半径滤镜已保守限制为不超过 ' + LIMITS.MAX_BLUR_PX + 'px');
      }
    }

    // 保守性能限制：极端尺寸（px / vw / vh / rem / em）限制，防止渲染内存或排版异常
    if (
      propLower === 'width' || propLower === 'height' ||
      propLower === 'min-width' || propLower === 'min-height' ||
      propLower === 'max-width' || propLower === 'max-height' ||
      propLower === 'font-size'
    ) {
      var pxM = val.match(/^([0-9.]+)px(\s*!important)?$/i);
      if (pxM && Number(pxM[1]) > LIMITS.MAX_ABS_DIMENSION_PX) {
        addUniqueWarning(warnings, '已限制过大的 CSS 像素尺寸（上限 ' + LIMITS.MAX_ABS_DIMENSION_PX + 'px），避免渲染内存异常');
        val = LIMITS.MAX_ABS_DIMENSION_PX + 'px' + (pxM[2] || '');
      }
      var vpM = val.match(/^([0-9.]+)(vw|vh|dvw|dvh|svw|svh)(\s*!important)?$/i);
      if (vpM && Number(vpM[1]) > 200) {
        addUniqueWarning(warnings, '已限制过大的视口相对尺寸单位（上限 200' + vpM[2] + '）');
        val = '200' + vpM[2] + (vpM[3] || '');
      }
      var relM = val.match(/^([0-9.]+)(rem|em)(\s*!important)?$/i);
      if (relM && Number(relM[1]) > 100) {
        addUniqueWarning(warnings, '已限制过大的字体相对尺寸单位（上限 100' + relM[2] + '）');
        val = '100' + relM[2] + (relM[3] || '');
      }
    }

    // 保守限制：高频或无限重动画提醒
    if (propLower === 'animation-iteration-count' && /\binfinite\b/i.test(valLower)) {
      val = '3';
      addUniqueWarning(warnings, '无限循环 CSS 动画已在预览中保守限制为最多执行 3 次');
    } else if (propLower === 'animation' && /\binfinite\b/i.test(valLower)) {
      val = val.replace(/\binfinite\b/gi, '3');
      addUniqueWarning(warnings, '无限循环 CSS 动画已在预览中保守限制为最多执行 3 次');
    }

    return (isCustomProp ? prop : propLower) + ': ' + val;
  }

  function sanitizeCssDeclarations(declBlock, warnings) {
    var cleanParts = [];
    var items = splitCssTopLevel(declBlock, ';');
    for (var i = 0; i < items.length; i++) {
      var item = items[i].trim();
      if (!item) continue;
      var colonIdx = item.indexOf(':');
      if (colonIdx <= 0) continue;
      var prop = item.slice(0, colonIdx).trim();
      var val = item.slice(colonIdx + 1).trim();
      var sanitized = sanitizeCssPropertyAndValue(prop, val, warnings);
      if (sanitized) {
        cleanParts.push(sanitized);
      }
    }
    return cleanParts.join('; ');
  }

  function sanitizeInlineStyle(styleStr, warnings) {
    var raw = String(styleStr || '');
    if (!raw.trim()) return '';
    var decoded = stripCommentsAndDecodeCssEscapes(raw);
    return sanitizeCssDeclarations(decoded, warnings);
  }

  function isSafeCssSelector(sel) {
    var s = String(sel || '').trim();
    if (!s || s.length > 400) return false;
    if (/[<>\{\}]/.test(s)) return false;
    if (/expression\s*\(|javascript\s*:|vbscript\s*:|<\/\s*style/i.test(s)) return false;
    return true;
  }

  // 结构化 CSS 块解析器：处理普通规则与嵌套 @规则
  function parseCssStatements(cssStr, state, warnings, depth) {
    if (depth > 4) {
      addUniqueWarning(warnings, '已跳过嵌套层级过深的 CSS 规则块');
      return '';
    }
    var out = [];
    var i = 0;
    var len = cssStr.length;

    while (i < len) {
      // 跳过空白与多余分号
      while (i < len && (/\s/.test(cssStr.charAt(i)) || cssStr.charAt(i) === ';')) {
        i++;
      }
      if (i >= len) break;

      if (state.ruleCount >= LIMITS.MAX_CSS_RULES) {
        addUniqueWarning(warnings, 'CSS 规则数量超过上限 (' + LIMITS.MAX_CSS_RULES + ')，已截断多余样式规则');
        break;
      }

      // 扫描 prelude 直到 '{' 或 ';'（注意引号内部）
      var preludeStart = i;
      var inSingle = false;
      var inDouble = false;
      var depthParen = 0;
      var foundBrace = false;
      var foundSemi = false;

      while (i < len) {
        var c = cssStr.charAt(i);
        if (c === '\\' && i + 1 < len) {
          i += 2;
          continue;
        }
        if (!inDouble && c === "'") inSingle = !inSingle;
        else if (!inSingle && c === '"') inDouble = !inDouble;
        else if (!inSingle && !inDouble) {
          if (c === '(') depthParen++;
          else if (c === ')' && depthParen > 0) depthParen--;
          else if (depthParen === 0) {
            if (c === '{') { foundBrace = true; break; }
            if (c === ';') { foundSemi = true; break; }
            if (c === '}') { break; }
          }
        }
        i++;
      }

      var prelude = cssStr.slice(preludeStart, i).trim();

      if (foundSemi) {
        i++; // skip ';'
        if (prelude.charAt(0) === '@') {
          var atNameMatch = prelude.match(/^@([a-zA-Z_-][a-zA-Z0-9_-]*)/);
          var atName = atNameMatch ? atNameMatch[1].toLowerCase() : 'unknown';
          if (BLOCKED_CSS_AT_RULES[atName] || atName === 'import') {
            addUniqueWarning(warnings, '已拦截可能触发外部请求或不支持的 CSS @' + atName + ' 规则');
          } else {
            addUniqueWarning(warnings, '已忽略不支持的 CSS @' + atName + ' 语句');
          }
        }
        continue;
      }

      if (!foundBrace) {
        if (i < len && cssStr.charAt(i) === '}') i++;
        continue;
      }

      // 找到匹配的闭合 '}'
      i++; // skip '{'
      var blockStart = i;
      var braceDepth = 1;
      inSingle = false;
      inDouble = false;
      while (i < len && braceDepth > 0) {
        var bc = cssStr.charAt(i);
        if (bc === '\\' && i + 1 < len) {
          i += 2;
          continue;
        }
        if (!inDouble && bc === "'") inSingle = !inSingle;
        else if (!inSingle && bc === '"') inDouble = !inDouble;
        else if (!inSingle && !inDouble) {
          if (bc === '{') braceDepth++;
          else if (bc === '}') braceDepth--;
        }
        if (braceDepth > 0) i++;
      }
      var blockBody = cssStr.slice(blockStart, i);
      if (i < len && cssStr.charAt(i) === '}') i++;

      if (!prelude) continue;

      if (prelude.charAt(0) === '@') {
        var blkAtMatch = prelude.match(/^@([a-zA-Z_-][a-zA-Z0-9_-]*)/);
        var blkAtName = blkAtMatch ? blkAtMatch[1].toLowerCase() : 'unknown';
        if (BLOCKED_CSS_AT_RULES[blkAtName]) {
          addUniqueWarning(warnings, '已拦截危险或加载外部资源的 CSS @' + blkAtName + ' 规则块');
          continue;
        }
        if (!ALLOWED_CSS_AT_RULES[blkAtName]) {
          addUniqueWarning(warnings, '已忽略不受支持的 CSS @' + blkAtName + ' 规则块');
          continue;
        }
        if (/[<>]/.test(prelude) || /(url|image-set|expression|javascript)\s*\(/i.test(prelude)) {
          addUniqueWarning(warnings, '已拦截包含非法字符、外部资源或脚本的 @规则条件');
          continue;
        }
        var innerCss = parseCssStatements(blockBody, state, warnings, depth + 1);
        if (innerCss) {
          state.ruleCount++;
          out.push(prelude + ' {\n' + innerCss + '\n}');
        }
        continue;
      }

      // 普通选择器规则（或 keyframes 关键帧百分比如 from / to / 50%）
      var selectors = splitCssTopLevel(prelude, ',').filter(isSafeCssSelector);
      if (selectors.length === 0) {
        addUniqueWarning(warnings, '已忽略不合法或包含禁用字符的 CSS 选择器');
        continue;
      }

      var cleanDecls = sanitizeCssDeclarations(blockBody, warnings);
      if (cleanDecls) {
        state.ruleCount++;
        out.push(selectors.join(', ') + ' { ' + cleanDecls + ' }');
      }
    }

    return out.join('\n');
  }

  function sanitizeCssStylesheet(rawCss, warnings) {
    var src = String(rawCss || '');
    if (!src.trim()) return '';
    var decoded = stripCommentsAndDecodeCssEscapes(src);
    var state = { ruleCount: 0 };
    return parseCssStatements(decoded, state, warnings, 0);
  }

  // ===== URL 与协议检测 =====
  function hasDangerousProtocol(urlStr) {
    var cleaned = String(urlStr || '').replace(/[\u0000-\u0020\u007F]+/g, '').toLowerCase();
    return /^(javascript|vbscript|livescript|data|blob|file|filesystem):/.test(cleaned);
  }

  function isExternalOrAnyImageUrl(urlStr) {
    return String(urlStr || '').trim().length > 0;
  }

  // ===== HTML 安全清理（优先使用 DOMPurify，严格无宿主页 DOM 注入，无预请求）=====
  function createInertDocument() {
    if (typeof DOMParser === 'function') {
      try {
        return new DOMParser().parseFromString('<!DOCTYPE html><html><head></head><body></body></html>', 'text/html');
      } catch (_) {}
    }
    if (typeof document !== 'undefined' && document.implementation && typeof document.implementation.createHTMLDocument === 'function') {
      return document.implementation.createHTMLDocument('preview-inert');
    }
    return null;
  }

  function sanitizeHtmlFragment(rawHtml) {
    var warnings = [];
    var raw = String(rawHtml == null ? '' : rawHtml);

    if (!raw) {
      return {
        ok: true,
        empty: true,
        overLimit: false,
        sanitizedBodyHtml: '',
        sanitizedStyles: [],
        domNodeCount: 0,
        cssTotalLen: 0,
        warnings: warnings,
        hasMixedProse: false
      };
    }

    if (raw.length > LIMITS.MAX_HTML_INPUT_LEN) {
      return {
        ok: false,
        empty: false,
        overLimit: true,
        limitType: 'HTML_LENGTH',
        limitMessage: '替换结果长度 (' + raw.length + ' 字符) 超过预览安全上限 (' + LIMITS.MAX_HTML_INPUT_LEN + ' 字符)',
        sanitizedBodyHtml: '',
        sanitizedStyles: [],
        domNodeCount: 0,
        cssTotalLen: 0,
        warnings: ['HTML 预览内容长度超出安全上限，已阻止解析并保留原始输出代码'],
        hasMixedProse: false
      };
    }

    var purify = global.DOMPurify;
    if (!purify || typeof purify.sanitize !== 'function') {
      return {
        ok: false,
        empty: false,
        overLimit: false,
        unavailableSanitizer: true,
        limitMessage: 'HTML 安全清理器 (DOMPurify) 未就绪，已安全降级处理',
        sanitizedBodyHtml: '',
        sanitizedStyles: [],
        domNodeCount: 0,
        cssTotalLen: 0,
        warnings: ['HTML 安全清理器尚未就绪，仅允许纯文本展示'],
        hasMixedProse: false
      };
    }

    // 检查是否包含原始危险结构提示（仅做用户友好提示；真正的清除完全交由 DOMPurify DOM 树和 CSP 保证）
    var totalCssBudgetTracker = 0;
    var extractedStyles = [];
    var seenStyleCount = 0;

    // 注册隔离实例级别的临时钩子（兼容无全局状态污染）
    var instancePurify = typeof purify === 'function' ? purify : purify;
    var useDedicated = typeof purify.sanitize === 'function' && purify.version;

    // 为防止全局 hooks 串扰，使用 DOMPurify 支持的 removeAllHooks() 在 try/finally 中包裹
    if (typeof instancePurify.removeAllHooks === 'function') {
      instancePurify.removeAllHooks();
    }

    if (typeof instancePurify.addHook === 'function') {
      instancePurify.addHook('uponSanitizeElement', function(node, data) {
        if (!data || !data.tagName) return;
        var tagLower = String(data.tagName).toLowerCase();

        // 若节点不属于 HTML 命名空间（例如混入 SVG/MathML），一律拦截
        if (node && node.namespaceURI && node.namespaceURI !== 'http://www.w3.org/1999/xhtml') {
          if (tagLower !== 'body' && tagLower !== '#document-fragment') {
            addUniqueWarning(warnings, '已拦截非标准 HTML 命名空间元素 (<' + tagLower + '>)');
            if (node.parentNode) node.parentNode.removeChild(node);
            return;
          }
        }

        if (FORBIDDEN_HTML_TAGS.indexOf(tagLower) !== -1) {
          if (tagLower === 'script') addUniqueWarning(warnings, '已拦截 <script> 脚本标签：预览阶段不执行用户 JavaScript');
          else if (tagLower === 'iframe' || tagLower === 'frame' || tagLower === 'frameset' || tagLower === 'portal') addUniqueWarning(warnings, '已拦截嵌套框架元素 (<' + tagLower + '>)');
          else if (tagLower === 'meta' || tagLower === 'base' || tagLower === 'link') addUniqueWarning(warnings, '已拦截文档元信息/外链标签 (<' + tagLower + '>)');
          else if (tagLower === 'form' || tagLower === 'input' || tagLower === 'button') addUniqueWarning(warnings, '已拦截表单交互元素 (<' + tagLower + '>)');
          else addUniqueWarning(warnings, '已拦截受限元素 (<' + tagLower + '>)');
          return;
        }

        if (tagLower === 'style') {
          seenStyleCount++;
          if (seenStyleCount > LIMITS.MAX_STYLE_ELEMENTS) {
            addUniqueWarning(warnings, '<style> 块数量超过上限 (' + LIMITS.MAX_STYLE_ELEMENTS + ')，已忽略多余样式块');
            if (node.parentNode) node.parentNode.removeChild(node);
            return;
          }
          var styleRaw = node.textContent || '';
          totalCssBudgetTracker += styleRaw.length;
          if (totalCssBudgetTracker > LIMITS.MAX_CSS_TOTAL_LEN) {
            addUniqueWarning(warnings, 'CSS 样式总长度超过安全上限 (' + LIMITS.MAX_CSS_TOTAL_LEN + ' 字符)');
            if (node.parentNode) node.parentNode.removeChild(node);
            return;
          }
          var cleanStyleCss = sanitizeCssStylesheet(styleRaw, warnings);
          if (cleanStyleCss) {
            extractedStyles.push(cleanStyleCss);
          }
          // 从 body 中移除原始 <style>，由受控 <head> 统一写入在 app CSP 之后、渲染之前
          if (node.parentNode) node.parentNode.removeChild(node);
        }
      });

      instancePurify.addHook('uponSanitizeAttribute', function(node, data) {
        if (!data || !data.attrName) return;
        var attrLower = String(data.attrName).toLowerCase();
        var attrVal = String(data.attrValue != null ? data.attrValue : '');

        if (attrLower.indexOf('on') === 0) {
          addUniqueWarning(warnings, '已移除内联事件属性 (' + attrLower + ')：预览阶段禁止脚本事件');
          data.keepAttr = false;
          return;
        }

        if (FORBIDDEN_HTML_ATTRS.indexOf(attrLower) !== -1) {
          addUniqueWarning(warnings, '已移除受限属性 (' + attrLower + ')');
          data.keepAttr = false;
          return;
        }

        if (attrLower === 'href' || attrLower === 'cite') {
          if (hasDangerousProtocol(attrVal)) {
            addUniqueWarning(warnings, '已拦截危险 URL 协议 (' + attrLower + ')');
            data.keepAttr = false;
            return;
          }
        }

        if (attrLower === 'style') {
          totalCssBudgetTracker += attrVal.length;
          if (totalCssBudgetTracker > LIMITS.MAX_CSS_TOTAL_LEN) {
            addUniqueWarning(warnings, 'CSS 样式总长度超过安全上限 (' + LIMITS.MAX_CSS_TOTAL_LEN + ' 字符)');
            data.keepAttr = false;
            return;
          }
          var cleanedInline = sanitizeInlineStyle(attrVal, warnings);
          if (!cleanedInline) {
            data.keepAttr = false;
          } else {
            data.attrValue = cleanedInline;
          }
        }
      });
    }

    var cleanFragment = null;
    try {
      cleanFragment = instancePurify.sanitize(raw, {
        ALLOWED_TAGS: ALLOWED_HTML_TAGS,
        ALLOWED_ATTR: ALLOWED_HTML_ATTRS,
        FORBID_TAGS: FORBIDDEN_HTML_TAGS,
        FORBID_ATTR: FORBIDDEN_HTML_ATTRS,
        ALLOW_DATA_ATTR: false,
        ALLOW_ARIA_ATTR: true,
        ALLOW_UNKNOWN_PROTOCOLS: false,
        FORCE_BODY: true,
        RETURN_DOM_FRAGMENT: true
      });
    } finally {
      if (typeof instancePurify.removeAllHooks === 'function') {
        instancePurify.removeAllHooks();
      }
    }

    if (totalCssBudgetTracker > LIMITS.MAX_CSS_TOTAL_LEN) {
      return {
        ok: false,
        empty: false,
        overLimit: true,
        limitType: 'CSS_LENGTH',
        limitMessage: 'CSS 样式总长度 (' + totalCssBudgetTracker + ' 字符) 超过预览安全上限 (' + LIMITS.MAX_CSS_TOTAL_LEN + ' 字符)',
        sanitizedBodyHtml: '',
        sanitizedStyles: [],
        domNodeCount: 0,
        cssTotalLen: totalCssBudgetTracker,
        warnings: warnings,
        hasMixedProse: false
      };
    }

    // 在离屏/惰性文档中完成占位转换（<img> -> 安全占位、<a> -> 禁跳转样式、普通混排文本换行转换）与节点数量统计
    var inertDoc = createInertDocument();
    if (!inertDoc) {
      return {
        ok: false,
        empty: false,
        overLimit: false,
        limitMessage: '浏览器不支持惰性文档解析',
        sanitizedBodyHtml: '',
        sanitizedStyles: [],
        domNodeCount: 0,
        cssTotalLen: totalCssBudgetTracker,
        warnings: ['无法初始化安全预览文档解析器'],
        hasMixedProse: false
      };
    }

    var workBody = inertDoc.body;
    if (cleanFragment) {
      var imported = inertDoc.importNode ? inertDoc.importNode(cleanFragment, true) : cleanFragment;
      workBody.appendChild(imported);
    }

    // 1. 统计所有元素节点数量，禁止超出 2000 节点上限
    var allElements = workBody.querySelectorAll('*');
    var nodeCount = allElements ? allElements.length : 0;
    if (nodeCount > LIMITS.MAX_DOM_NODES) {
      return {
        ok: false,
        empty: false,
        overLimit: true,
        limitType: 'DOM_NODES',
        limitMessage: '预览 DOM 元素数量 (' + nodeCount + ') 超过安全上限 (' + LIMITS.MAX_DOM_NODES + ')',
        sanitizedBodyHtml: '',
        sanitizedStyles: [],
        domNodeCount: nodeCount,
        cssTotalLen: totalCssBudgetTracker,
        warnings: ['预览 DOM 元素数量超出安全上限，已阻止渲染并保留原始输出代码'],
        hasMixedProse: false
      };
    }

    // 2. 将所有 <img> 替换为纯 CSS 安全占位符，绝不保留 <img src>
    var imgs = Array.prototype.slice.call(workBody.querySelectorAll('img'));
    if (imgs.length > 0) {
      addUniqueWarning(warnings, '当前预览已禁止自动加载外部图片资源（共 ' + imgs.length + ' 处），仅展示安全占位符并完整保留原始代码');
      for (var im = 0; im < imgs.length; im++) {
        var imgEl = imgs[im];
        var altText = String(imgEl.getAttribute('alt') || '').trim();
        var srcHint = String(imgEl.getAttribute('src') || '').trim();
        var placeholder = inertDoc.createElement('span');
        placeholder.className = 'aiw-pv-img-placeholder';
        placeholder.setAttribute('role', 'img');
        placeholder.setAttribute('aria-label', altText || '已拦截的外部图片占位');
        if (srcHint && !hasDangerousProtocol(srcHint)) {
          placeholder.setAttribute('title', '外部图片资源未加载（安全占位）: ' + srcHint.slice(0, 120));
        } else {
          placeholder.setAttribute('title', '图片资源未在预览中加载');
        }
        var labelSpan = inertDoc.createElement('span');
        labelSpan.className = 'aiw-pv-img-label';
        labelSpan.textContent = altText ? ('图片未加载 · ' + altText) : '外部图片未加载（已安全占位）';
        placeholder.appendChild(labelSpan);
        if (imgEl.parentNode) {
          imgEl.parentNode.replaceChild(placeholder, imgEl);
        }
      }
    }

    // 3. 将所有 <a> 改为非跳转安全预览链接（防止任何外部/相对导航）
    var links = Array.prototype.slice.call(workBody.querySelectorAll('a'));
    if (links.length > 0) {
      var disabledNavCount = 0;
      for (var li = 0; li < links.length; li++) {
        var linkEl = links[li];
        var rawHref = linkEl.getAttribute('href');
        if (rawHref != null) {
          disabledNavCount++;
          linkEl.removeAttribute('href');
          linkEl.className = (linkEl.className ? linkEl.className + ' ' : '') + 'aiw-pv-inert-link';
          if (!hasDangerousProtocol(rawHref)) {
            linkEl.setAttribute('title', '链接跳转已在预览中禁用: ' + rawHref.slice(0, 120));
          } else {
            linkEl.setAttribute('title', '危险协议链接已被拦截');
          }
        }
      }
      if (disabledNavCount > 0) {
        addUniqueWarning(warnings, '预览环境已禁用页面链接跳转行为（共 ' + disabledNavCount + ' 处）');
      }
    }

    // 4. 混合文本处理：保留顶层普通聊天正文与 HTML 组件之间的原始顺序与换行展示，不影响组件内部布局 whitespace
    var hasBlockTags = false;
    var hasTextNodes = false;
    var childNodes = Array.prototype.slice.call(workBody.childNodes || []);
    for (var ci = 0; ci < childNodes.length; ci++) {
      var cn = childNodes[ci];
      if (cn.nodeType === 1) {
        hasBlockTags = true;
      } else if (cn.nodeType === 3 && cn.nodeValue) {
        if (cn.nodeValue.trim().length > 0) {
          hasTextNodes = true;
        }
      }
    }

    var hasMixedProse = hasBlockTags && hasTextNodes;
    // 对直接挂在 body 下的文本节点处理换行（若该文本节点只含块级标签间的单个缩进空行，适度清理；保留正文换行）
    for (var ti = 0; ti < childNodes.length; ti++) {
      var tNode = childNodes[ti];
      if (tNode.nodeType !== 3) continue;
      var txt = tNode.nodeValue || '';
      if (!txt) continue;
      // 如果只是纯空白且紧邻块元素且只有一个换行，避免凭空多出多余 br
      if (!txt.trim() && (ti === 0 || ti === childNodes.length - 1 || childNodes[ti - 1].nodeType === 1 || childNodes[ti + 1].nodeType === 1)) {
        continue;
      }
      if (txt.indexOf('\n') !== -1 || txt.indexOf('\r') !== -1) {
        var normTxt = txt.replace(/\r\n?/g, '\n');
        // 修剪紧挨块元素前后边界的单个换行，保留实际正文的段落空行
        if (ti > 0 && childNodes[ti - 1].nodeType === 1 && normTxt.charAt(0) === '\n') {
          normTxt = normTxt.slice(1);
        }
        if (ti < childNodes.length - 1 && childNodes[ti + 1].nodeType === 1 && normTxt.charAt(normTxt.length - 1) === '\n') {
          normTxt = normTxt.slice(0, -1);
        }
        var lines = normTxt.split('\n');
        var frag = inertDoc.createDocumentFragment();
        for (var k = 0; k < lines.length; k++) {
          if (k > 0) frag.appendChild(inertDoc.createElement('br'));
          if (lines[k]) frag.appendChild(inertDoc.createTextNode(lines[k]));
        }
        workBody.replaceChild(frag, tNode);
      }
    }

    var bodyHtml = workBody.innerHTML || '';
    var isEffectivelyEmpty = bodyHtml.trim() === '' && extractedStyles.length === 0;

    return {
      ok: true,
      empty: isEffectivelyEmpty,
      overLimit: false,
      sanitizedBodyHtml: bodyHtml,
      sanitizedStyles: extractedStyles,
      domNodeCount: nodeCount,
      cssTotalLen: totalCssBudgetTracker,
      warnings: warnings,
      hasMixedProse: hasMixedProse
    };
  }

  // ===== 预览主题解析 =====
  function resolveHostThemeIsDark(hostEl) {
    var page = hostEl && typeof hostEl.closest === 'function' ? hostEl.closest('#ai-workspace-page') : null;
    if (!page && typeof document !== 'undefined') {
      page = document.getElementById('ai-workspace-page');
    }
    if (page && page.classList) {
      if (page.classList.contains('aiw-theme-dark')) return true;
      if (page.classList.contains('aiw-theme-light')) return false;
    }
    if (typeof document !== 'undefined' && document.documentElement && document.documentElement.classList.contains('theme-dark')) {
      return true;
    }
    if (global.matchMedia && global.matchMedia('(prefers-color-scheme: dark)').matches) {
      return true;
    }
    return false;
  }

  function resolvePreviewTheme(themeMode, hostEl) {
    var cleanMode = themeMode === 'light' || themeMode === 'dark' ? themeMode : 'follow';
    var isDark = cleanMode === 'follow' ? resolveHostThemeIsDark(hostEl) : (cleanMode === 'dark');
    return {
      mode: cleanMode,
      isDark: isDark
    };
  }

  // ===== 构造隔离预览文档 (Strict CSP + Controlled Base Theme + Sanitized User Content) =====
  var PREVIEW_CSP =
    "default-src 'none'; " +
    "script-src 'none'; " +
    "style-src 'unsafe-inline'; " +
    "img-src 'none'; " +
    "font-src 'none'; " +
    "connect-src 'none'; " +
    "object-src 'none'; " +
    "frame-src 'none'; " +
    "media-src 'none'; " +
    "base-uri 'none'; " +
    "form-action 'none';";

  function buildBasePreviewCss(isDark) {
    var bg = isDark ? '#18181b' : '#ffffff';
    var surface = isDark ? '#27272a' : '#f8fafc';
    var text = isDark ? '#f4f4f5' : '#1f2328';
    var sub = isDark ? '#a1a1aa' : '#64748b';
    var border = isDark ? 'rgba(255,255,255,0.12)' : 'rgba(15,23,42,0.10)';
    var accent = isDark ? '#f472b6' : '#db2777';
    var imgBg = isDark ? 'rgba(245,158,11,0.12)' : 'rgba(245,158,11,0.10)';
    var imgText = isDark ? '#fbbf24' : '#b45309';

    return [
      ':root {',
      '  color-scheme: ' + (isDark ? 'dark' : 'light') + ';',
      '  --aiw-pv-bg: ' + bg + ';',
      '  --aiw-pv-surface: ' + surface + ';',
      '  --aiw-pv-text: ' + text + ';',
      '  --aiw-pv-sub: ' + sub + ';',
      '  --aiw-pv-border: ' + border + ';',
      '  --aiw-pv-accent: ' + accent + ';',
      '}',
      '*, *::before, *::after { box-sizing: border-box; }',
      'html, body {',
      '  margin: 0;',
      '  padding: 0;',
      '  background: ' + bg + ';',
      '  color: ' + text + ';',
      '  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif;',
      '  font-size: 14px;',
      '  line-height: 1.6;',
      '  word-break: break-word;',
      '  overflow-x: hidden;',
      '}',
      'body { padding: 12px 14px; }',
      'p { margin: 0 0 8px 0; }',
      'p:last-child { margin-bottom: 0; }',
      'details { border: 1px solid ' + border + '; border-radius: 8px; padding: 8px 12px; background: ' + surface + '; margin: 6px 0; }',
      'summary { cursor: pointer; font-weight: 600; }',
      'table { border-collapse: collapse; max-width: 100%; }',
      'th, td { border: 1px solid ' + border + '; padding: 6px 8px; text-align: left; }',
      'blockquote { margin: 6px 0; padding: 4px 10px; border: 1px solid ' + border + '; border-radius: 6px; color: ' + sub + '; }',
      'pre, code { font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace; font-size: 12.5px; }',
      '.aiw-pv-img-placeholder {',
      '  display: inline-flex; align-items: center; gap: 6px;',
      '  padding: 4px 10px; border-radius: 6px;',
      '  border: 1px dashed ' + border + ';',
      '  background: ' + imgBg + '; color: ' + imgText + ';',
      '  font-size: 12px; line-height: 1.4; vertical-align: middle;',
      '}',
      '.aiw-pv-inert-link {',
      '  color: ' + accent + '; text-decoration: underline dashed;',
      '  cursor: not-allowed;',
      '}'
    ].join('\n');
  }

  function buildIsolatedPreviewSrcdoc(sanitizedResult, themeInfo) {
    var baseCss = buildBasePreviewCss(!!(themeInfo && themeInfo.isDark));
    var userCssBlocks = (sanitizedResult.sanitizedStyles || []).map(function(cssText) {
      var safeCss = String(cssText || '').replace(/<\/\s*style/gi, '<\\/style');
      return '<style>\n' + safeCss + '\n</style>';
    }).join('\n');

    return (
      '<!DOCTYPE html>\n' +
      '<html lang="zh-CN" data-preview-theme="' + (themeInfo && themeInfo.isDark ? 'dark' : 'light') + '">\n' +
      '<head>\n' +
        '<meta charset="UTF-8">\n' +
        '<meta http-equiv="Content-Security-Policy" content="' + PREVIEW_CSP.replace(/"/g, '&quot;') + '">\n' +
        '<meta name="referrer" content="no-referrer">\n' +
        '<style data-aiw-base-theme="true">\n' + baseCss + '\n</style>\n' +
        userCssBlocks + '\n' +
      '</head>\n' +
      '<body>\n' +
        (sanitizedResult.sanitizedBodyHtml || '') + '\n' +
      '</body>\n' +
      '</html>'
    );
  }

  // ===== 推荐初始预览模式 =====
  function getRecommendedPreviewMode(ruleMeta) {
    var m = ruleMeta && typeof ruleMeta === 'object' ? ruleMeta : {};
    if (m.mode === 'tool') {
      if (m.category === 'component' || m.category === 'textStyle') {
        return 'html';
      }
      if (m.category === 'symbol' || m.category === 'filter') {
        return 'text';
      }
    }
    return 'text';
  }

  // ===== 检测 iframe sandbox 隔离能力 =====
  function checkIframeSandboxSupport() {
    if (typeof document === 'undefined' || typeof document.createElement !== 'function') {
      return { supported: false, reason: '当前运行环境不存在 DOM' };
    }
    try {
      var probe = document.createElement('iframe');
      var hasSandbox = ('sandbox' in probe) || typeof probe.setAttribute === 'function';
      var hasSrcdoc = ('srcdoc' in probe) || typeof probe.setAttribute === 'function';
      if (!hasSandbox || !hasSrcdoc) {
        return { supported: false, reason: '当前浏览器不支持 sandbox iframe 或 srcdoc 隔离属性' };
      }
      return { supported: true, reason: null };
    } catch (err) {
      return { supported: false, reason: String((err && err.message) || '检测 iframe 能力失败') };
    }
  }

  // ===== 独立预览控制器工厂（绑定到单编辑器实例与作用域，互不干扰）=====
  function createPreviewController(options) {
    var opts = options && typeof options === 'object' ? options : {};
    var scope = String(opts.scope || 'zhiyu').trim() === 'dream' ? 'dream' : 'zhiyu';
    var instanceId = String(opts.instanceId || ('pv_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6)));

    var activeIframe = null;
    var activeHostEl = null;
    var destroyed = false;
    var lastState = {
      scope: scope,
      instanceId: instanceId,
      status: PREVIEW_STATUS.IDLE,
      statusLabel: PREVIEW_STATUS_LABELS.idle,
      mode: opts.initialMode === 'html' ? 'html' : 'text',
      themeMode: opts.initialThemeMode || 'follow',
      effectiveTheme: 'light',
      rawOutput: null,
      sanitizedSrcdoc: null,
      warnings: [],
      domNodeCount: 0,
      cssTotalLen: 0,
      hasMixedProse: false,
      errorMessage: null,
      testResultSeq: 0
    };

    function destroyIframeOnly() {
      if (activeIframe) {
        try {
          activeIframe.onload = null;
          activeIframe.onerror = null;
          activeIframe.removeAttribute('srcdoc');
          if (activeIframe.parentNode) {
            activeIframe.parentNode.removeChild(activeIframe);
          }
        } catch (_) {}
        activeIframe = null;
      }
      if (activeHostEl) {
        try {
          var leftovers = activeHostEl.querySelectorAll('iframe');
          for (var i = 0; i < leftovers.length; i++) {
            if (leftovers[i].parentNode) leftovers[i].parentNode.removeChild(leftovers[i]);
          }
        } catch (_) {}
      }
    }

    function clearHostDisplay(hostEl) {
      destroyIframeOnly();
      if (hostEl) {
        hostEl.innerHTML = '';
      }
    }

    function render(params) {
      if (destroyed) {
        return Object.assign({}, lastState, { status: PREVIEW_STATUS.ERROR, statusLabel: PREVIEW_STATUS_LABELS.error, errorMessage: '预览实例已销毁' });
      }

      var p = params && typeof params === 'object' ? params : {};
      var hostEl = p.containerEl || activeHostEl;
      activeHostEl = hostEl || activeHostEl;

      var mode = p.previewMode === 'html' ? 'html' : 'text';
      var themeMode = p.themeMode === 'light' || p.themeMode === 'dark' ? p.themeMode : 'follow';
      var testResult = p.testResult || null;
      var testStatus = String(p.testStatus || 'idle');
      var isStale = !!p.isStale;
      var testSeq = Number(p.testSeq) || 0;

      lastState.mode = mode;
      lastState.themeMode = themeMode;
      var themeInfo = resolvePreviewTheme(themeMode, hostEl);
      lastState.effectiveTheme = themeInfo.isDark ? 'dark' : 'light';

      // 若测试正在运行中，等待有效测试结果
      if (testStatus === 'running') {
        destroyIframeOnly();
        lastState.status = PREVIEW_STATUS.WAITING_TEST;
        lastState.statusLabel = PREVIEW_STATUS_LABELS.waiting_test;
        lastState.warnings = [];
        lastState.sanitizedSrcdoc = null;
        lastState.errorMessage = null;
        return Object.assign({}, lastState);
      }

      // 尚未运行过有效测试，或当前测试失败/取消
      if (!testResult || !testResult.ok || testResult.status === 'cancelled') {
        destroyIframeOnly();
        lastState.status = (!testResult || testResult.status === 'idle') ? PREVIEW_STATUS.IDLE : PREVIEW_STATUS.WAITING_TEST;
        lastState.statusLabel = PREVIEW_STATUS_LABELS[lastState.status];
        lastState.rawOutput = null;
        lastState.sanitizedSrcdoc = null;
        lastState.warnings = [];
        lastState.errorMessage = null;
        if (hostEl) {
          hostEl.innerHTML = '<div class="aiw-regex-preview-empty">暂无可预览的测试结果，请先在上方点击「运行测试」。</div>';
        }
        return Object.assign({}, lastState);
      }

      // 仅消费 Worker 测试模块返回的原始 output，绝不重新运行用户正则
      var rawOutput = String(testResult.output != null ? testResult.output : '');
      lastState.rawOutput = rawOutput;
      lastState.testResultSeq = testSeq;

      // 输出为空（如内容过滤全删）属于正常空内容状态
      if (rawOutput === '') {
        destroyIframeOnly();
        lastState.status = isStale ? PREVIEW_STATUS.STALE : PREVIEW_STATUS.EMPTY;
        lastState.statusLabel = PREVIEW_STATUS_LABELS[lastState.status];
        lastState.sanitizedSrcdoc = null;
        lastState.warnings = [];
        lastState.domNodeCount = 0;
        lastState.cssTotalLen = 0;
        lastState.hasMixedProse = false;
        lastState.errorMessage = null;
        if (hostEl) {
          hostEl.innerHTML = '<div class="aiw-regex-preview-empty">替换输出为空（匹配内容已清除），无可视组件。</div>';
        }
        return Object.assign({}, lastState);
      }

      // 纯文本预览模式：直接使用安全 textContent，不解析任何 HTML 标签
      if (mode === 'text') {
        destroyIframeOnly();
        lastState.status = isStale ? PREVIEW_STATUS.STALE : PREVIEW_STATUS.TEXT_MODE;
        lastState.statusLabel = PREVIEW_STATUS_LABELS[lastState.status];
        lastState.sanitizedSrcdoc = null;
        lastState.warnings = [];
        lastState.domNodeCount = 0;
        lastState.cssTotalLen = 0;
        lastState.hasMixedProse = false;
        lastState.errorMessage = null;
        if (hostEl) {
          hostEl.innerHTML = '';
          var preBox = document.createElement('div');
          preBox.className = 'aiw-regex-preview-plain' + (themeInfo.isDark ? ' is-dark' : ' is-light');
          preBox.textContent = rawOutput;
          hostEl.appendChild(preBox);
        }
        return Object.assign({}, lastState);
      }

      // HTML 效果预览模式
      var sandboxSupport = checkIframeSandboxSupport();
      if (!sandboxSupport.supported) {
        destroyIframeOnly();
        lastState.status = PREVIEW_STATUS.UNAVAILABLE;
        lastState.statusLabel = PREVIEW_STATUS_LABELS.unavailable;
        lastState.sanitizedSrcdoc = null;
        lastState.warnings = [sandboxSupport.reason + '，已安全降级为纯文本预览'];
        lastState.errorMessage = sandboxSupport.reason;
        if (hostEl) {
          hostEl.innerHTML = '';
          var fallbackBox = document.createElement('div');
          fallbackBox.className = 'aiw-regex-preview-plain' + (themeInfo.isDark ? ' is-dark' : ' is-light');
          fallbackBox.textContent = rawOutput;
          hostEl.appendChild(fallbackBox);
        }
        return Object.assign({}, lastState);
      }

      // 执行安全清理（不会修改 rawOutput）
      var cleanRes = sanitizeHtmlFragment(rawOutput);

      if (cleanRes.overLimit) {
        destroyIframeOnly();
        lastState.status = PREVIEW_STATUS.OVER_LIMIT;
        lastState.statusLabel = PREVIEW_STATUS_LABELS.over_limit;
        lastState.sanitizedSrcdoc = null;
        lastState.warnings = cleanRes.warnings || [cleanRes.limitMessage];
        lastState.domNodeCount = cleanRes.domNodeCount || 0;
        lastState.cssTotalLen = cleanRes.cssTotalLen || 0;
        lastState.hasMixedProse = false;
        lastState.errorMessage = cleanRes.limitMessage || '超出预览资源限制';
        if (hostEl) {
          hostEl.innerHTML = '<div class="aiw-regex-preview-empty">' + escapeHtml(lastState.errorMessage) + '。可切换为纯文本预览或直接复制上方原始替换结果。</div>';
        }
        return Object.assign({}, lastState);
      }

      if (!cleanRes.ok) {
        destroyIframeOnly();
        lastState.status = cleanRes.unavailableSanitizer ? PREVIEW_STATUS.UNAVAILABLE : PREVIEW_STATUS.ERROR;
        lastState.statusLabel = PREVIEW_STATUS_LABELS[lastState.status];
        lastState.sanitizedSrcdoc = null;
        lastState.warnings = cleanRes.warnings || [];
        lastState.errorMessage = cleanRes.limitMessage || '预览预处理失败';
        if (hostEl) {
          hostEl.innerHTML = '';
          var safeFallback = document.createElement('div');
          safeFallback.className = 'aiw-regex-preview-plain' + (themeInfo.isDark ? ' is-dark' : ' is-light');
          safeFallback.textContent = rawOutput;
          hostEl.appendChild(safeFallback);
        }
        return Object.assign({}, lastState);
      }

      if (cleanRes.empty) {
        destroyIframeOnly();
        lastState.status = isStale ? PREVIEW_STATUS.STALE : (cleanRes.warnings.length > 0 ? PREVIEW_STATUS.RESTRICTED : PREVIEW_STATUS.EMPTY);
        lastState.statusLabel = PREVIEW_STATUS_LABELS[lastState.status];
        lastState.sanitizedSrcdoc = null;
        lastState.warnings = cleanRes.warnings || [];
        lastState.domNodeCount = 0;
        lastState.cssTotalLen = cleanRes.cssTotalLen || 0;
        lastState.hasMixedProse = false;
        lastState.errorMessage = null;
        if (hostEl) {
          hostEl.innerHTML = '<div class="aiw-regex-preview-empty">内容经安全处理后无可渲染元素（若仅含被拦截脚本/标签，可查看上方安全提示或纯文本模式）。</div>';
        }
        return Object.assign({}, lastState);
      }

      var srcdoc = buildIsolatedPreviewSrcdoc(cleanRes, themeInfo);

      // 销毁旧 iframe 后再创建严格受限的新 sandbox iframe
      if (hostEl) {
        clearHostDisplay(hostEl);
        var iframe = document.createElement('iframe');
        // 严格最小隔离配置：空 sandbox 禁用脚本、同源、弹窗、表单、导航与下载
        iframe.setAttribute('sandbox', '');
        iframe.setAttribute('referrerpolicy', 'no-referrer');
        iframe.setAttribute('title', '正则 HTML 组件安全预览');
        iframe.className = 'aiw-regex-preview-iframe';
        iframe.setAttribute('data-preview-scope', scope);
        iframe.setAttribute('data-preview-instance', instanceId);
        // 必须在挂载内容前设置好 sandbox 属性
        iframe.srcdoc = srcdoc;
        hostEl.appendChild(iframe);
        activeIframe = iframe;
      }

      var finalStatus = PREVIEW_STATUS.SUCCESS;
      if (isStale) finalStatus = PREVIEW_STATUS.STALE;
      else if (cleanRes.warnings.length > 0) finalStatus = PREVIEW_STATUS.RESTRICTED;

      lastState.status = finalStatus;
      lastState.statusLabel = PREVIEW_STATUS_LABELS[finalStatus];
      lastState.sanitizedSrcdoc = srcdoc;
      lastState.warnings = cleanRes.warnings.slice();
      lastState.domNodeCount = cleanRes.domNodeCount;
      lastState.cssTotalLen = cleanRes.cssTotalLen;
      lastState.hasMixedProse = cleanRes.hasMixedProse;
      lastState.errorMessage = null;

      return Object.assign({}, lastState);
    }

    function clear(hostEl) {
      var targetHost = hostEl || activeHostEl;
      destroyIframeOnly();
      lastState.status = PREVIEW_STATUS.IDLE;
      lastState.statusLabel = PREVIEW_STATUS_LABELS.idle;
      lastState.rawOutput = null;
      lastState.sanitizedSrcdoc = null;
      lastState.warnings = [];
      lastState.domNodeCount = 0;
      lastState.cssTotalLen = 0;
      lastState.hasMixedProse = false;
      lastState.errorMessage = null;
      if (targetHost) {
        targetHost.innerHTML = '<div class="aiw-regex-preview-empty">预览已清空。可点击「刷新预览」或重新运行测试。</div>';
      }
      return Object.assign({}, lastState);
    }

    function markStale() {
      if (
        lastState.status === PREVIEW_STATUS.SUCCESS ||
        lastState.status === PREVIEW_STATUS.RESTRICTED ||
        lastState.status === PREVIEW_STATUS.TEXT_MODE ||
        lastState.status === PREVIEW_STATUS.EMPTY
      ) {
        lastState.status = PREVIEW_STATUS.STALE;
        lastState.statusLabel = PREVIEW_STATUS_LABELS.stale;
      }
      return Object.assign({}, lastState);
    }

    function getState() {
      return Object.assign({}, lastState);
    }

    function destroy() {
      destroyed = true;
      clearHostDisplay(activeHostEl);
      activeHostEl = null;
      lastState.sanitizedSrcdoc = null;
      lastState.rawOutput = null;
      lastState.warnings = [];
    }

    return {
      render: render,
      clear: clear,
      markStale: markStale,
      getState: getState,
      destroy: destroy
    };
  }

  var api = {
    LIMITS: LIMITS,
    PREVIEW_STATUS: PREVIEW_STATUS,
    PREVIEW_STATUS_LABELS: PREVIEW_STATUS_LABELS,
    ALLOWED_HTML_TAGS: ALLOWED_HTML_TAGS.slice(),
    ALLOWED_CSS_PROPERTIES: Object.keys(ALLOWED_CSS_PROPERTIES),
    PREVIEW_CSP: PREVIEW_CSP,
    getRecommendedPreviewMode: getRecommendedPreviewMode,
    checkIframeSandboxSupport: checkIframeSandboxSupport,
    stripCommentsAndDecodeCssEscapes: stripCommentsAndDecodeCssEscapes,
    sanitizeInlineStyle: sanitizeInlineStyle,
    sanitizeCssStylesheet: sanitizeCssStylesheet,
    sanitizeHtmlFragment: sanitizeHtmlFragment,
    buildIsolatedPreviewSrcdoc: buildIsolatedPreviewSrcdoc,
    resolvePreviewTheme: resolvePreviewTheme,
    createPreviewController: createPreviewController
  };

  global.AiWorkspaceRegexPreview = api;
})(typeof window !== 'undefined' ? window : globalThis);
