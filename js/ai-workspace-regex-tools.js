// ai-workspace-regex-tools.js — 知屿/织梦工具模式公共生成架构与代码组件生成器
(function(global) {
  'use strict';

  var TOOL_CATEGORIES = ['component', 'symbol', 'textStyle', 'filter'];

  var toolGenerators = {
    component: null,
    symbol: null,
    textStyle: null,
    filter: null
  };

  function registerToolGenerator(category, generatorFn) {
    var cat = String(category || '').trim();
    if (TOOL_CATEGORIES.indexOf(cat) !== -1 && typeof generatorFn === 'function') {
      toolGenerators[cat] = generatorFn;
    }
  }

  function escapeRegexLiteral(text) {
    var str = String(text != null ? text : '');
    return str.replace(/[.*+?^${}()|[\]\/\\]/g, '\\$&');
  }

  // ===== 代码组件生成器 (Component Generator: Static & Dynamic) =====
  function parseXmlComponentTarget(targetStr) {
    var raw = String(targetStr != null ? targetStr : '').trim();
    if (!raw) {
      return { ok: false, error: { code: 'EMPTY_TARGET', message: '目标字符不能为空' } };
    }

    if (/<\?xml|<!DOCTYPE|<!ENTITY|<!--/i.test(raw)) {
      return { ok: false, error: { code: 'UNSUPPORTED_XML_FEATURE', message: '暂不支持 DOCTYPE、实体声明或注释' } };
    }

    if (/<[a-zA-Z\u4e00-\u9fa5_][a-zA-Z0-9_\u4e00-\u9fa5-]*\s+[^>]+>/i.test(raw)) {
      return { ok: false, error: { code: 'ATTRIBUTES_NOT_SUPPORTED', message: '暂不支持标签属性' } };
    }

    var rootMatch = raw.match(/^<([a-zA-Z\u4e00-\u9fa5_][a-zA-Z0-9_\u4e00-\u9fa5-]*)>([\s\S]*)<\/([a-zA-Z\u4e00-\u9fa5_][a-zA-Z0-9_\u4e00-\u9fa5-]*)>$/);
    if (!rootMatch) {
      return { ok: false, error: { code: 'INVALID_ROOT_TAG', message: '动态组件目标结构必须包含一个完整闭合的外层根标签（例如 <StatusBar>...</StatusBar>）' } };
    }

    var rootOpen = rootMatch[1];
    var innerContent = rootMatch[2];
    var rootClose = rootMatch[3];

    if (rootOpen !== rootClose) {
      return { ok: false, error: { code: 'TAG_MISMATCH', message: '外层根标签不匹配: <' + rootOpen + '> 与 </' + rootClose + '>' } };
    }

    var childRegex = /<([a-zA-Z\u4e00-\u9fa5_][a-zA-Z0-9_\u4e00-\u9fa5-]*)>([\s\S]*?)<\/([a-zA-Z\u4e00-\u9fa5_][a-zA-Z0-9_\u4e00-\u9fa5-]*)>/g;
    var matchesList = [];
    var match;
    while ((match = childRegex.exec(innerContent)) !== null) {
      matchesList.push({
        open: match[1],
        val: match[2],
        close: match[3],
        start: match.index,
        end: childRegex.lastIndex
      });
    }

    if (matchesList.length === 0) {
      return { ok: false, error: { code: 'NO_CHILD_FIELDS', message: '动态组件至少需要包含一个内部动态字段（例如 <Time>当前时间</Time>）' } };
    }

    var currentCursor = 0;
    var fields = [];
    var seenFields = {};

    for (var i = 0; i < matchesList.length; i++) {
      var item = matchesList[i];
      var prefix = innerContent.substring(currentCursor, item.start);
      if (prefix.trim() !== '') {
        return { ok: false, error: { code: 'INVALID_MIXED_CONTENT', message: '标签之间存在未声明的混合文本: "' + prefix.trim() + '"' } };
      }
      currentCursor = item.end;

      if (item.open !== item.close) {
        return { ok: false, error: { code: 'TAG_MISMATCH', message: '内部字段标签不匹配: <' + item.open + '> 与 </' + item.close + '>' } };
      }

      if (/<([a-zA-Z\u4e00-\u9fa5_][a-zA-Z0-9_\u4e00-\u9fa5-]*)[\s\>]/.test(item.val)) {
        return { ok: false, error: { code: 'NESTED_TAGS_NOT_SUPPORTED', message: '暂不支持多层动态字段嵌套（字段 ' + item.open + ' 内部包含嵌套标签）' } };
      }

      if (seenFields[item.open]) {
        return { ok: false, error: { code: 'DUPLICATE_FIELD', message: '暂不支持重复字段名称: ' + item.open } };
      }
      seenFields[item.open] = true;

      fields.push({
        fieldName: item.open,
        label: item.val.trim() || item.open
      });
    }

    var suffix = innerContent.substring(currentCursor);
    if (suffix.trim() !== '') {
      return { ok: false, error: { code: 'INVALID_MIXED_CONTENT', message: '根标签内包含未声明的后缀文本' } };
    }

    return {
      ok: true,
      rootTag: rootOpen,
      fields: fields
    };
  }

  function generateStaticComponent(target, options) {
    var t = String(target != null ? target : '').trim();
    if (!t) {
      return {
        ok: false,
        error: { code: 'EMPTY_TARGET', message: '静态组件的目标字符不能为空' }
      };
    }
    var pattern = escapeRegexLiteral(t);
    var flags = String((options && options.flags) || 'g').trim() || 'g';
    return {
      ok: true,
      pattern: pattern,
      flags: flags,
      replacement: null,
      captures: [],
      warnings: []
    };
  }

  function generateDynamicComponent(target, options) {
    var parseRes = parseXmlComponentTarget(target);
    if (!parseRes.ok) {
      return {
        ok: false,
        error: parseRes.error
      };
    }

    var rootTag = parseRes.rootTag;
    var fields = parseRes.fields;

    var patternParts = ['<' + escapeRegexLiteral(rootTag) + '>\\s*'];
    var captures = [];

    for (var i = 0; i < fields.length; i++) {
      var f = fields[i];
      var escapedFieldName = escapeRegexLiteral(f.fieldName);
      if (i > 0) {
        patternParts.push('\\s*');
      }
      patternParts.push('<' + escapedFieldName + '>([\\s\\S]*?)</' + escapedFieldName + '>');
      captures.push({
        index: i + 1,
        fieldName: f.fieldName,
        label: f.label
      });
    }

    patternParts.push('\\s*</' + escapeRegexLiteral(rootTag) + '>');
    var pattern = patternParts.join('');
    var flags = String((options && options.flags) || 'g').trim() || 'g';

    return {
      ok: true,
      pattern: pattern,
      flags: flags,
      replacement: null,
      captures: captures,
      warnings: []
    };
  }

  registerToolGenerator('component', function(target, options) {
    var opts = options && typeof options === 'object' ? options : {};
    var componentType = String(opts.componentType || 'static').trim().toLowerCase();
    if (componentType === 'dynamic') {
      return generateDynamicComponent(target, opts);
    }
    return generateStaticComponent(target, opts);
  });

  // ===== 符号匹配生成器 (Symbol Matching Generator) =====
  function generateSymbolMatching(target, options) {
    var opts = options && typeof options === 'object' ? options : {};
    var startSymbol = String(opts.startSymbol != null ? opts.startSymbol : (target || '“')).trim();
    var endSymbol = String(opts.endSymbol != null ? opts.endSymbol : '”').trim();
    var allowMultiline = opts.allowMultiline === true;

    if (!startSymbol) {
      return {
        ok: false,
        error: { code: 'EMPTY_START_SYMBOL', message: '开始符号不能为空' }
      };
    }
    if (!endSymbol) {
      return {
        ok: false,
        error: { code: 'EMPTY_END_SYMBOL', message: '结束符号不能为空' }
      };
    }

    if (startSymbol.length > 50 || endSymbol.length > 50) {
      return {
        ok: false,
        error: { code: 'SYMBOL_TOO_LONG', message: '符号长度不能超过 50 个字符' }
      };
    }

    var escS = escapeRegexLiteral(startSymbol);
    var escE = escapeRegexLiteral(endSymbol);

    var innerPattern = '';
    if (startSymbol === endSymbol) {
      var excludeChars = escS;
      if (!allowMultiline) {
        innerPattern = '[^' + excludeChars + '\\r\\n]*';
      } else {
        innerPattern = '[^' + excludeChars + ']*';
      }
    } else {
      var notEnd = '(?!' + escE + ')';
      if (!allowMultiline) {
        innerPattern = '(?:' + notEnd + '[^\\r\\n])*';
      } else {
        innerPattern = '(?:' + notEnd + '[\\s\\S])*';
      }
    }

    var pattern = escS + '(' + innerPattern + ')' + escE;
    var flags = String(opts.flags || 'g').trim() || 'g';

    return {
      ok: true,
      pattern: pattern,
      flags: flags,
      replacement: null,
      captures: [
        {
          index: 1,
          fieldName: 'content',
          label: '符号内部内容'
        }
      ],
      warnings: []
    };
  }

  registerToolGenerator('symbol', function(target, options) {
    return generateSymbolMatching(target, options);
  });

  // ===== 文本样式自动生成器 (Text Style Generator) =====
  function generateTextStyle(target, options) {
    var opts = options && typeof options === 'object' ? options : {};
    var styleType = String(opts.styleType || 'text').trim().toLowerCase();
    if (styleType !== 'text' && styleType !== 'emoji' && styleType !== 'image') {
      styleType = 'text';
    }

    var rawKeywords = opts.keywords;
    var list = [];
    if (Array.isArray(rawKeywords)) {
      list = rawKeywords;
    } else if (typeof rawKeywords === 'string' && rawKeywords.trim()) {
      list = rawKeywords.split(/[\r\n]+/);
    } else if (typeof target === 'string' && target.trim()) {
      list = target.split(/[\r\n]+/);
    }

    var cleanKeywords = [];
    var seen = {};
    for (var i = 0; i < list.length; i++) {
      var kw = String(list[i] || '').trim();
      if (kw && !seen[kw]) {
        seen[kw] = true;
        cleanKeywords.push(kw);
      }
    }

    if (cleanKeywords.length === 0) {
      return {
        ok: false,
        error: { code: 'EMPTY_KEYWORDS', message: '目标关键词不能为空' }
      };
    }

    // Sort descending by length to match longer keywords first
    cleanKeywords.sort(function(a, b) {
      return b.length - a.length;
    });

    var escapedKws = cleanKeywords.map(function(k) {
      return escapeRegexLiteral(k);
    });

    var pattern = '';
    if (escapedKws.length === 1) {
      pattern = escapedKws[0];
    } else {
      pattern = '(?:' + escapedKws.join('|') + ')';
    }

    var caseSensitive = opts.caseSensitive !== false;
    var flags = caseSensitive ? 'g' : 'gi';

    var replacement = '';
    if (styleType === 'text') {
      var ts = opts.textStyle && typeof opts.textStyle === 'object' ? opts.textStyle : {};
      var styleProps = [];
      if (ts.color && String(ts.color).trim()) {
        styleProps.push('color:' + String(ts.color).trim());
      }
      if (ts.backgroundColor && String(ts.backgroundColor).trim()) {
        styleProps.push('background-color:' + String(ts.backgroundColor).trim());
      }
      if (ts.fontSize && String(ts.fontSize).trim()) {
        styleProps.push('font-size:' + String(ts.fontSize).trim());
      }
      if (ts.bold) {
        styleProps.push('font-weight:600');
      }
      if (ts.italic) {
        styleProps.push('font-style:italic');
      }
      var textDecorations = [];
      if (ts.underline) textDecorations.push('underline');
      if (ts.strikeThrough) textDecorations.push('line-through');
      if (textDecorations.length > 0) {
        styleProps.push('text-decoration:' + textDecorations.join(' '));
      }
      if (ts.borderRadius && String(ts.borderRadius).trim()) {
        styleProps.push('border-radius:' + String(ts.borderRadius).trim());
      }
      if (ts.padding && String(ts.padding).trim()) {
        styleProps.push('padding:' + String(ts.padding).trim());
      }

      if (styleProps.length > 0) {
        replacement = '<span style="' + styleProps.join(';') + '">$&</span>';
      } else {
        replacement = '$&';
      }
    } else if (styleType === 'emoji') {
      var emojiContent = String(opts.emojiContent != null ? opts.emojiContent : '').trim();
      if (!emojiContent) {
        return {
          ok: false,
          error: { code: 'EMPTY_EMOJI', message: '表情替换内容不能为空' }
        };
      }
      replacement = emojiContent;
    } else if (styleType === 'image') {
      var img = opts.imageContent && typeof opts.imageContent === 'object' ? opts.imageContent : {};
      var src = String(img.src || '').trim();
      if (!src) {
        return {
          ok: false,
          error: { code: 'EMPTY_IMAGE_SRC', message: '图片地址不能为空' }
        };
      }
      var lowSrc = src.toLowerCase();
      if (/^(javascript|vbscript|data|blob):/i.test(lowSrc)) {
        return {
          ok: false,
          error: { code: 'UNSAFE_IMAGE_SRC', message: '不允许使用 javascript: 或其他危险协议的图片地址' }
        };
      }

      var alt = String(img.alt || cleanKeywords[0] || '').trim();
      var width = String(img.width || '').trim();
      var height = String(img.height || '').trim();
      var align = String(img.align || 'middle').trim();
      var borderRadius = String(img.borderRadius || '').trim();

      var imgAttrs = ['src="' + escapeHtmlAttr(src) + '"', 'alt="' + escapeHtmlAttr(alt) + '"'];
      if (width) imgAttrs.push('width="' + escapeHtmlAttr(width) + '"');
      if (height) imgAttrs.push('height="' + escapeHtmlAttr(height) + '"');

      var imgStyles = [];
      if (align) imgStyles.push('vertical-align:' + align);
      if (borderRadius) imgStyles.push('border-radius:' + borderRadius);
      if (imgStyles.length > 0) {
        imgAttrs.push('style="' + escapeHtmlAttr(imgStyles.join(';')) + '"');
      }

      replacement = '<img ' + imgAttrs.join(' ') + '>';
    }

    return {
      ok: true,
      pattern: pattern,
      flags: flags,
      replacement: replacement,
      captures: [],
      warnings: []
    };
  }

  function escapeHtmlAttr(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  registerToolGenerator('textStyle', function(target, options) {
    return generateTextStyle(target, options);
  });

  // ===== 内容过滤自动生成器 (Content Filter Generator) =====
  function generateContentFilter(target, options) {
    var opts = options && typeof options === 'object' ? options : {};
    var filterType = String(opts.filterType || 'literal').trim().toLowerCase();
    if (['literal', 'symbol', 'xml'].indexOf(filterType) === -1) {
      filterType = 'literal';
    }

    var pattern = '';
    var flags = String(opts.flags || 'g').trim() || 'g';

    if (filterType === 'literal') {
      var rawKeywords = opts.keywords;
      var list = [];
      if (Array.isArray(rawKeywords)) {
        list = rawKeywords;
      } else if (typeof rawKeywords === 'string' && rawKeywords.trim()) {
        list = rawKeywords.split(/[\r\n]+/);
      } else if (typeof target === 'string' && target.trim()) {
        list = target.split(/[\r\n]+/);
      }

      var cleanKeywords = [];
      var seen = {};
      for (var i = 0; i < list.length; i++) {
        var kw = String(list[i] || '').trim();
        if (kw && !seen[kw]) {
          seen[kw] = true;
          cleanKeywords.push(kw);
        }
      }

      if (cleanKeywords.length === 0) {
        return {
          ok: false,
          error: { code: 'EMPTY_KEYWORDS', message: '目标关键词不能为空' }
        };
      }

      // Sort descending by length to match longer keywords first
      cleanKeywords.sort(function(a, b) {
        return b.length - a.length;
      });

      var escapedKws = cleanKeywords.map(function(k) {
        return escapeRegexLiteral(k);
      });

      if (escapedKws.length === 1) {
        pattern = escapedKws[0];
      } else {
        pattern = '(?:' + escapedKws.join('|') + ')';
      }

      var caseSensitive = opts.caseSensitive !== false;
      flags = caseSensitive ? 'g' : 'gi';

    } else if (filterType === 'symbol') {
      var startSymbol = String(opts.startSymbol != null ? opts.startSymbol : (target || '[隐藏]')).trim();
      var endSymbol = String(opts.endSymbol != null ? opts.endSymbol : '[/隐藏]').trim();
      var allowMultiline = opts.allowMultiline !== false; // default true for filter

      if (!startSymbol) {
        return { ok: false, error: { code: 'EMPTY_START_SYMBOL', message: '开始符号不能为空' } };
      }
      if (!endSymbol) {
        return { ok: false, error: { code: 'EMPTY_END_SYMBOL', message: '结束符号不能为空' } };
      }

      var escS = escapeRegexLiteral(startSymbol);
      var escE = escapeRegexLiteral(endSymbol);

      var innerPattern = '';
      if (startSymbol === endSymbol) {
        var excludeChars = escS;
        if (!allowMultiline) {
          innerPattern = '[^' + excludeChars + '\\r\\n]*';
        } else {
          innerPattern = '[^' + excludeChars + ']*';
        }
      } else {
        var notEnd = '(?!' + escE + ')';
        if (!allowMultiline) {
          innerPattern = '(?:' + notEnd + '[^\\r\\n])*';
        } else {
          innerPattern = '(?:' + notEnd + '[\\s\\S])*';
        }
      }

      pattern = escS + innerPattern + escE;
      flags = String(opts.flags || 'g').trim() || 'g';

    } else if (filterType === 'xml') {
      var tagName = String(opts.tagName != null ? opts.tagName : (target || 'thoughts')).trim().replace(/^<\/?|\/?\s*$/g, '');
      if (!tagName) {
        return { ok: false, error: { code: 'EMPTY_TAG_NAME', message: 'XML 标签名称不能为空' } };
      }
      if (!/^[a-zA-Z\u4e00-\u9fa5_][a-zA-Z0-9_\u4e00-\u9fa5-]*$/.test(tagName)) {
        return { ok: false, error: { code: 'INVALID_TAG_NAME', message: '非法的 XML 标签名称格式' } };
      }

      var escTag = escapeRegexLiteral(tagName);
      var notClose = '(?!</\\s*' + escTag + '\\s*>)';
      pattern = '<\\s*' + escTag + '\\s*>(?:' + notClose + '[\\s\\S])*?</\\s*' + escTag + '\\s*>';
      flags = String(opts.flags || 'gis').trim() || 'gis';
    }

    return {
      ok: true,
      pattern: pattern,
      flags: flags,
      replacement: '',
      captures: [],
      warnings: []
    };
  }

  registerToolGenerator('filter', function(target, options) {
    return generateContentFilter(target, options);
  });

  function generateRegexFromTool(params) {
    var p = params && typeof params === 'object' ? params : {};
    var category = String(p.category || '').trim();

    if (TOOL_CATEGORIES.indexOf(category) === -1) {
      return {
        ok: false,
        category: category || 'unknown',
        error: {
          code: 'INVALID_CATEGORY',
          message: '非法的工具分类: ' + category
        },
        warnings: []
      };
    }

    var generator = toolGenerators[category];
    if (typeof generator !== 'function') {
      return {
        ok: false,
        category: category,
        error: {
          code: 'GENERATOR_NOT_IMPLEMENTED',
          message: '当前工具分类（' + category + '）的生成器尚未开放'
        },
        warnings: []
      };
    }

    try {
      var result = generator(p.target, p.options || {});
      if (!result || typeof result !== 'object') {
        return {
          ok: false,
          category: category,
          error: {
            code: 'INVALID_GENERATOR_OUTPUT',
            message: '生成器返回了无效的结构'
          },
          warnings: []
        };
      }
      return {
        ok: result.ok !== false,
        category: category,
        pattern: String(result.pattern || ''),
        flags: String(result.flags || 'g'),
        replacement: result.replacement !== undefined ? result.replacement : null,
        captures: Array.isArray(result.captures) ? result.captures : [],
        warnings: Array.isArray(result.warnings) ? result.warnings : [],
        error: result.error || null
      };
    } catch (err) {
      return {
        ok: false,
        category: category,
        error: {
          code: 'GENERATOR_EXCEPTION',
          message: String((err && err.message) || '生成过程中发生异常')
        },
        warnings: []
      };
    }
  }

  // ===== 公共捕获组解析模块 (Capture Groups Parser) =====
  function parseRegexCaptures(pattern, flags) {
    var rawPat = String(pattern != null ? pattern : '');
    var cleanFlags = String(flags != null ? flags : '').trim();
    if (!rawPat) {
      return { ok: true, captures: [], count: 0, error: null };
    }

    var validFlags = ['g', 'i', 'm', 's', 'u', 'y', 'd', 'v'];
    var seen = {};
    for (var fi = 0; fi < cleanFlags.length; fi++) {
      var fc = cleanFlags.charAt(fi);
      if (validFlags.indexOf(fc) === -1) {
        return {
          ok: false,
          captures: [],
          count: 0,
          error: { code: 'INVALID_FLAGS', message: '包含未知的修饰符: ' + fc }
        };
      }
      if (seen[fc]) {
        return {
          ok: false,
          captures: [],
          count: 0,
          error: { code: 'INVALID_FLAGS', message: '修饰符不能重复: ' + fc }
        };
      }
      seen[fc] = true;
    }
    if (seen.u && seen.v) {
      return {
        ok: false,
        captures: [],
        count: 0,
        error: { code: 'INVALID_FLAGS', message: '修饰符 u 和 v 不能同时启用' }
      };
    }

    try {
      new RegExp(rawPat, cleanFlags);
    } catch (err) {
      return {
        ok: false,
        captures: [],
        count: 0,
        error: { code: 'INVALID_REGEX', message: String((err && err.message) || '正则表达式语法错误') }
      };
    }

    var captures = [];
    var groupIndex = 0;
    var i = 0;
    var len = rawPat.length;
    var inCharClass = false;
    var escaped = false;

    while (i < len) {
      var ch = rawPat.charAt(i);

      if (escaped) {
        escaped = false;
        i++;
        continue;
      }

      if (ch === '\\') {
        escaped = true;
        i++;
        continue;
      }

      if (inCharClass) {
        if (ch === ']') {
          inCharClass = false;
        }
        i++;
        continue;
      }

      if (ch === '[') {
        inCharClass = true;
        i++;
        continue;
      }

      if (ch === '(') {
        if (i + 1 < len && rawPat.charAt(i + 1) === '?') {
          var next2 = i + 2 < len ? rawPat.charAt(i + 2) : '';
          var next3 = i + 3 < len ? rawPat.charAt(i + 3) : '';
          // (?<name>...) named capture (note: (?<= and (?<! are lookbehind assertions, not named captures)
          if (next2 === '<' && next3 !== '=' && next3 !== '!') {
            var nameEnd = rawPat.indexOf('>', i + 3);
            if (nameEnd !== -1) {
              var groupName = rawPat.substring(i + 3, nameEnd).trim();
              groupIndex++;
              captures.push({
                index: groupIndex,
                token: '$' + groupIndex,
                name: groupName,
                namedToken: '$<' + groupName + '>',
                fieldName: groupName,
                label: '命名捕获组 (' + groupName + ')',
                source: 'parser'
              });
              i = nameEnd + 1;
              continue;
            }
          }
          // All other valid (?...) constructs ((?:...), (?=...), (?!...), (?<=...), (?<!...), (?ims:...) ) are non-capturing
          if (next2 === '<' && (next3 === '=' || next3 === '!')) {
            i += 4;
          } else {
            i += 3;
          }
          continue;
        }

        groupIndex++;
        captures.push({
          index: groupIndex,
          token: '$' + groupIndex,
          name: null,
          namedToken: null,
          fieldName: null,
          label: '捕获组 #' + groupIndex,
          source: 'parser'
        });
      }

      i++;
    }

    return {
      ok: true,
      captures: captures,
      count: groupIndex,
      error: null
    };
  }

  var regexToolsApi = {
    TOOL_CATEGORIES: TOOL_CATEGORIES,
    registerToolGenerator: registerToolGenerator,
    escapeRegexLiteral: escapeRegexLiteral,
    parseXmlComponentTarget: parseXmlComponentTarget,
    generateRegexFromTool: generateRegexFromTool,
    parseRegexCaptures: parseRegexCaptures,
    toolGenerators: toolGenerators
  };

  global.AiWorkspaceRegexTools = regexToolsApi;
})(typeof window !== 'undefined' ? window : globalThis);
